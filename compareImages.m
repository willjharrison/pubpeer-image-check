function results = compareImages(img1, img2, opts)
% COMPAREIMAGES Simplified structural & spatial-frequency similarity for two images.
%
% Designed for assessing potential image duplications where images may differ
% in resolution, exposure/contrast, noise level, shift, or aspect ratio.
%
% Uses shift-invariant peak normalized cross-correlation (globally and per SF band)
% so small spatial misalignments between crops do not require destructive warping.
%
% Relies on custom functions from Useful Functions:
%   normImRange, addSquarePadding, polarDistFun, createBandPassFilters, filtIm, findRMS
%
% Inputs:
%   img1, img2 - Grayscale or RGB image matrices, OR file paths (char/string).
%   opts       - Optional name-value pairs:
%     'TargetSize'    : [H, W] working size. Empty [] uses min(size) of both.
%     'AlignImages'   : Logical (default: false). Optional imregtform pre-alignment.
%     'TransformType' : 'affine' (default), 'similarity', or 'rigid' (if AlignImages=true).
%     'NFreqs'        : Number of log-spaced SF bands (default: 5).
%     'MaxShiftFrac'  : Max shift fraction for shift-invariant xcorr (default: 0.25).

    arguments
        img1
        img2
        opts.TargetSize (1,:) double = []
        opts.AlignImages (1,1) logical = false
        opts.TransformType (1,1) string {mustBeMember(opts.TransformType, ["affine", "similarity", "rigid"])} = "affine"
        opts.NFreqs (1,1) double {mustBeInteger, mustBeGreaterThanOrEqual(opts.NFreqs, 3)} = 5
        opts.MaxShiftFrac (1,1) double {mustBeGreaterThan(opts.MaxShiftFrac, 0), mustBeLessThanOrEqual(opts.MaxShiftFrac, 0.5)} = 0.25
    end

    setupPaths();

    %% 1. Load, Convert to Luminance, Resize to Common Grid, and Normalize Range
    I1 = loadAsLuminance(img1);
    I2 = loadAsLuminance(img2);

    results.OriginalSizes = [size(I1); size(I2)];

    if isempty(opts.TargetSize)
        targetSize = min(size(I1), size(I2));
    else
        targetSize = opts.TargetSize(1:2);
    end

    I1 = safeNormRange(imresize(I1, targetSize, 'bicubic'));
    I2 = safeNormRange(imresize(I2, targetSize, 'bicubic'));

    %% 2. Optional Registration (off by default; shift-invariant xcorr handles offsets)
    results.Transform = [];
    if opts.AlignImages
        [optimizer, metric] = imregconfig('multimodal');
        optimizer.MaximumIterations = 200;

        tform = imregtform(I2, I1, opts.TransformType, optimizer, metric);
        Rfixed = imref2d(targetSize);

        I2 = imwarp(I2, tform, 'OutputView', Rfixed, 'Interp', 'bicubic');
        validMask = imwarp(true(targetSize), tform, 'OutputView', Rfixed, 'Interp', 'nearest');
        results.Transform = tform;

        [I1, I2] = cropToValid(I1, I2, validMask);
        I1 = safeNormRange(I1);
        I2 = safeNormRange(I2);
    end

    %% 3. Global Structural & Shift-Invariant Metrics
    [results.PeakXCorr, results.BestShift] = peakNormXCorr(I1, I2, opts.MaxShiftFrac);
    [results.SSIM, results.SSIM_Map] = ssim(I1, I2, 'DynamicRange', 1);
    results.MS_SSIM = multissim(I1, I2, 'DynamicRange', 1);
    results.PearsonCorr = corr2(I1, I2);
    results.RMSContrast = [findRMS(I1 + eps), findRMS(I2 + eps)];

    %% 4. Multi-Scale Spatial Frequency Analysis (Custom Useful Functions)
    % Mean-center before addSquarePadding so zero padding = mean luminance
    [H, W] = size(I1);
    I1_pad = addSquarePadding(I1 - mean(I1(:)));
    I2_pad = addSquarePadding(I2 - mean(I2(:)));
    padSize = size(I1_pad, 1);

    padTop  = floor((padSize - H) / 2);
    padLeft = floor((padSize - W) / 2);
    rIdx = padTop  + (1:H);
    cIdx = padLeft + (1:W);

    [~, radDist] = polarDistFun(padSize);
    [sfFilts, filtSteps] = createBandPassFilters(radDist, opts.NFreqs, 'log');

    nBands = size(sfFilts, 3);
    bandIm1 = zeros(H, W, nBands);
    bandIm2 = zeros(H, W, nBands);
    bandPeakXCorr = zeros(nBands, 1);
    bandSSIM = zeros(nBands, 1);
    bandCorr = zeros(nBands, 1);
    energyRatio = zeros(nBands, 1);

    for k = 1:nBands
        b1Full = real(filtIm(I1_pad, sfFilts(:,:,k)));
        b2Full = real(filtIm(I2_pad, sfFilts(:,:,k)));

        B1 = b1Full(rIdx, cIdx);
        B2 = b2Full(rIdx, cIdx);

        bandIm1(:,:,k) = B1;
        bandIm2(:,:,k) = B2;

        bandPeakXCorr(k) = peakNormXCorr(B1, B2, opts.MaxShiftFrac);

        dynRange = max([abs(B1(:)); abs(B2(:)); eps]) * 2;
        bandSSIM(k) = ssim(B1, B2, 'Exponents', [0 1 1], 'DynamicRange', dynRange);
        bandCorr(k) = corr2(B1, B2);

        e1 = sum(B1(:).^2);
        e2 = sum(B2(:).^2);
        energyRatio(k) = min(e1, e2) / max([e1, e2, eps]);
    end

    bandLabels = compose("Band %d (%.1f cpi)", (1:nBands)', filtSteps(:));
    bandLabels(1) = sprintf("Low-pass (<=%.1f cpi)", filtSteps(1));
    bandLabels(end) = sprintf("High-pass (>=%.1f cpi)", filtSteps(end));

    results.BandTable = table( ...
        bandLabels, filtSteps(:), bandPeakXCorr, bandCorr, bandSSIM, energyRatio, ...
        'VariableNames', {'Band', 'CenterFreq_cpi', 'PeakXCorr', 'PearsonCorr', 'SSIM_Structural', 'EnergyRatio'});

    results.AlignedImages = {I1, I2};
    results.BandImages = {bandIm1, bandIm2};
    results.Options = opts;
end

%% --- Local Helpers ---

function L = loadAsLuminance(img)
    if ischar(img) || isstring(img)
        img = imread(img);
    end
    img = im2double(img);
    if size(img, 3) >= 3
        L = rgb2gray(img(:,:,1:3));
    else
        L = img(:,:,1);
    end
end

function out = safeNormRange(im)
    if max(im(:)) > min(im(:))
        out = normImRange(im);
    else
        out = zeros(size(im));
    end
end

function [peakR, bestShift] = peakNormXCorr(A, B, maxShiftFrac)
    % Shift-invariant peak normalized 2D cross-correlation within +/- maxShiftFrac
    [H, W] = size(A);
    if std(A(:)) < eps || std(B(:)) < eps
        peakR = 0;
        bestShift = [0, 0];
        return;
    end

    C = normxcorr2(B, A);
    % Center of C corresponds to zero shift: (H, W)
    maxDY = max(1, round(H * maxShiftFrac));
    maxDX = max(1, round(W * maxShiftFrac));

    rRange = max(1, H - maxDY) : min(size(C, 1), H + maxDY);
    cRange = max(1, W - maxDX) : min(size(C, 2), W + maxDX);
    Csub = C(rRange, cRange);

    [peakR, linIdx] = max(Csub(:));
    [rPeak, cPeak] = ind2sub(size(Csub), linIdx);
    bestShift = [rRange(rPeak) - H, cRange(cPeak) - W];
end

function [C1, C2] = cropToValid(I1, I2, mask)
    [rows, cols] = find(mask);
    if isempty(rows)
        C1 = I1; C2 = I2;
        return;
    end
    r1 = min(rows); r2 = max(rows);
    c1 = min(cols); c2 = max(cols);

    padR = round(0.02 * (r2 - r1));
    padC = round(0.02 * (c2 - c1));

    r1 = min(r1 + padR, r2); r2 = max(r2 - padR, r1);
    c1 = min(c1 + padC, c2); c2 = max(c2 - padC, c1);

    C1 = I1(r1:r2, c1:c2);
    C2 = I2(r1:r2, c1:c2);
end

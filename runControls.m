function controls = runControls(results, nIter)
% RUNCONTROLS Generates two benchmark controls (n=100 by default) for compareImages results:
%   1) Match Control (ceiling): ROI 1 with random contrast/gamma + high-pass noise.
%   2) Non-Match Control (floor): Low-pass filtered random blobs + high-pass noise.
%
% Precomputes ROI 1's spatial-frequency bands once so n=100 runs quickly.
% Uses Will's custom Useful Functions (addSquarePadding, polarDistFun,
% createBandPassFilters, filtIm, normImRange).

    if nargin < 2 || isempty(nIter)
        nIter = 100;
    end

    I1 = results.AlignedImages{1};
    opts = results.Options;
    [H, W] = size(I1);

    % Precompute filter bank and ROI 1's SF bands once
    I1_pad = addSquarePadding(I1 - mean(I1(:)));
    padSize = size(I1_pad, 1);
    padTop  = floor((padSize - H) / 2);
    padLeft = floor((padSize - W) / 2);
    rIdx = padTop  + (1:H);
    cIdx = padLeft + (1:W);

    [~, radDist] = polarDistFun(padSize);
    [sfFilts, ~] = createBandPassFilters(radDist, opts.NFreqs, 'log');
    nBands = size(sfFilts, 3);

    B1_bands = zeros(H, W, nBands);
    for k = 1:nBands
        b1Full = real(filtIm(I1_pad, sfFilts(:,:,k)));
        B1_bands(:,:,k) = b1Full(rIdx, cIdx);
    end

    lpMask = sfFilts(:,:,1) + sfFilts(:,:,2);  % Coarse blob frequencies
    hpMask = sfFilts(:,:,end);                 % High-pass noise band

    % Preallocate storage
    matchWhole    = zeros(nIter, 1);
    matchSSIM     = zeros(nIter, 1);
    matchBands    = zeros(nIter, nBands);

    nonMatchWhole = zeros(nIter, 1);
    nonMatchSSIM  = zeros(nIter, 1);
    nonMatchBands = zeros(nIter, nBands);

    matchExample = [];
    nonMatchExample = [];

    for i = 1:nIter
        % --- Control 1: Same image + random contrast/exposure + high-pass noise ---
        gammaVal = 0.65 + 0.9 * rand();
        hpNoiseWeight = 0.08 + 0.14 * rand();

        hpNoise = real(filtIm(randn(padSize), hpMask));
        hpNoise = hpNoise(rIdx, cIdx);
        hpNoise = hpNoise / max(std(hpNoise(:)), eps) * hpNoiseWeight;

        imMatch = safeNormRange(I1 .^ gammaVal + hpNoise);
        [matchWhole(i), matchSSIM(i), matchBands(i,:)] = ...
            evalControlFast(I1, B1_bands, imMatch, sfFilts, rIdx, cIdx, opts.MaxShiftFrac);

        % --- Control 2: Random low-pass blobs + high-pass noise ---
        lpBlobs = real(filtIm(randn(padSize), lpMask));
        lpBlobs = safeNormRange(lpBlobs(rIdx, cIdx));

        hpNoise2 = real(filtIm(randn(padSize), hpMask));
        hpNoise2 = hpNoise2(rIdx, cIdx);
        hpNoise2 = hpNoise2 / max(std(hpNoise2(:)), eps) * (0.08 + 0.14 * rand());

        imNonMatch = safeNormRange(lpBlobs + hpNoise2);
        [nonMatchWhole(i), nonMatchSSIM(i), nonMatchBands(i,:)] = ...
            evalControlFast(I1, B1_bands, imNonMatch, sfFilts, rIdx, cIdx, opts.MaxShiftFrac);

        if i == 1
            matchExample = imMatch;
            nonMatchExample = imNonMatch;
        end
    end

    controls.N = nIter;

    controls.Match.WholeMean = mean(matchWhole);
    controls.Match.WholeSD   = std(matchWhole);
    controls.Match.SSIMMean  = mean(matchSSIM);
    controls.Match.SSIMSD    = std(matchSSIM);
    controls.Match.BandMean  = mean(matchBands, 1)';
    controls.Match.BandSD    = std(matchBands, 0, 1)';
    controls.Match.Example   = matchExample;

    controls.NonMatch.WholeMean = mean(nonMatchWhole);
    controls.NonMatch.WholeSD   = std(nonMatchWhole);
    controls.NonMatch.SSIMMean  = mean(nonMatchSSIM);
    controls.NonMatch.SSIMSD    = std(nonMatchSSIM);
    controls.NonMatch.BandMean  = mean(nonMatchBands, 1)';
    controls.NonMatch.BandSD    = std(nonMatchBands, 0, 1)';
    controls.NonMatch.Example   = nonMatchExample;
end

%% --- Local Helpers ---

function [wholeR, wholeSSIM, bandR] = evalControlFast(I1, B1_bands, Ictrl, sfFilts, rIdx, cIdx, maxShiftFrac)
    wholeR = max(0, peakNormXCorr(I1, Ictrl, maxShiftFrac));
    wholeSSIM = ssim(I1, Ictrl, 'DynamicRange', 1);

    nBands = size(sfFilts, 3);
    bandR = zeros(1, nBands);
    Ictrl_pad = addSquarePadding(Ictrl - mean(Ictrl(:)));
    ctrlFFT = fftshift(fft2(Ictrl_pad));

    for k = 1:nBands
        b2Full = real(ifft2(fftshift(ctrlFFT .* sfFilts(:,:,k))));
        B2 = b2Full(rIdx, cIdx);
        bandR(k) = max(0, peakNormXCorr(B1_bands(:,:,k), B2, maxShiftFrac));
    end
end

function peakR = peakNormXCorr(A, B, maxShiftFrac)
    [H, W] = size(A);
    if std(A(:)) < eps || std(B(:)) < eps
        peakR = 0;
        return;
    end
    C = normxcorr2(B, A);
    maxDY = max(1, round(H * maxShiftFrac));
    maxDX = max(1, round(W * maxShiftFrac));
    rRange = max(1, H - maxDY) : min(size(C, 1), H + maxDY);
    cRange = max(1, W - maxDX) : min(size(C, 2), W + maxDX);
    peakR = max(C(rRange, cRange), [], 'all');
end

function out = safeNormRange(im)
    if max(im(:)) > min(im(:))
        out = normImRange(im);
    else
        out = zeros(size(im));
    end
end

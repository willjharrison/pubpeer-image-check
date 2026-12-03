function results = compareImagesAdvanced(img1, img2, opts)
% COMPAREIMAGESADVANCED Orientation x Spatial-Frequency sub-band structural similarity.
%
% Breaks image contrast into 4 orientations (0, 45, 90, 135 deg) x N log-spaced
% spatial frequency bands using Will's custom Useful Functions:
%   normImRange, addSquarePadding, polarDistFun, createBandPassFilters,
%   bipolarRaisedCos, filtIm
%
% Combines shift-invariant whole-image similarity with a mid-SF weighted
% orientation-SF structural similarity score so coarse low-SF blot overlap
% does not dominate fine shape/edge differences.

    arguments
        img1
        img2
        opts.NFreqs (1,1) double {mustBeInteger, mustBeGreaterThanOrEqual(opts.NFreqs, 3)} = 5
        opts.MaxShiftFrac (1,1) double {mustBeGreaterThan(opts.MaxShiftFrac, 0), mustBeLessThanOrEqual(opts.MaxShiftFrac, 0.5)} = 0.25
        opts.BandWeights (1,:) double = []
        opts.WholeWeight (1,1) double {mustBeGreaterThanOrEqual(opts.WholeWeight, 0), mustBeLessThanOrEqual(opts.WholeWeight, 1)} = 0.25
    end

    setupPaths();

    % 1. Base comparison (handles loading, resize, normImRange, whole-image xcorr)
    base = compareImages(img1, img2, 'AlignImages', false, ...
        'NFreqs', opts.NFreqs, 'MaxShiftFrac', opts.MaxShiftFrac);

    I1 = base.AlignedImages{1};
    I2 = base.AlignedImages{2};
    [H, W] = size(I1);

    % 2. Padded square grid + custom Orientation x SF filter bank
    I1_pad = addSquarePadding(I1 - mean(I1(:)));
    I2_pad = addSquarePadding(I2 - mean(I2(:)));
    padSize = size(I1_pad, 1);

    padTop  = floor((padSize - H) / 2);
    padLeft = floor((padSize - W) / 2);
    rIdx = padTop  + (1:H);
    cIdx = padLeft + (1:W);

    [angDist, radDist] = polarDistFun(padSize);
    [sfFilts, filtSteps] = createBandPassFilters(radDist, opts.NFreqs, 'log');

    allOris = [0, 45, 90, 135];
    oriBW = 45;
    nOris = numel(allOris);
    nSFs  = size(sfFilts, 3);

    oriFilts = zeros(padSize, padSize, nOris);
    for o = 1:nOris
        thisOri = allOris(o) - 90;
        oriFilts(:,:,o) = bipolarRaisedCos(angDist, thisOri, thisOri - oriBW, 'linear');
    end

    % 3. Evaluate shift-invariant similarity in every (ori, sf) sub-band
    oriSFMatrix = zeros(nOris, nSFs);
    oriEnergy   = zeros(nOris, nSFs);

    for s = 1:nSFs
        for o = 1:nOris
            subFilt = sfFilts(:,:,s) .* oriFilts(:,:,o);
            b1Full = real(filtIm(I1_pad, subFilt));
            b2Full = real(filtIm(I2_pad, subFilt));
            B1 = b1Full(rIdx, cIdx);
            B2 = b2Full(rIdx, cIdx);

            oriSFMatrix(o, s) = max(0, peakNormXCorrLocal(B1, B2, opts.MaxShiftFrac));
            oriEnergy(o, s) = sum(B1(:).^2) + sum(B2(:).^2);
        end
    end

    % 4. Energy-weighted orientation average within each SF band
    sfOriWeighted = zeros(1, nSFs);
    for s = 1:nSFs
        eSum = sum(oriEnergy(:, s));
        if eSum > eps
            wOri = oriEnergy(:, s) / eSum;
        else
            wOri = ones(nOris, 1) / nOris;
        end
        sfOriWeighted(s) = sum(wOri .* oriSFMatrix(:, s));
    end

    % 5. Band-weighted overall estimate (default peaks on mid-SF shape bands)
    if isempty(opts.BandWeights) || numel(opts.BandWeights) ~= nSFs
        if nSFs == 5
            sfWeights = [0.10, 0.25, 0.35, 0.22, 0.08];
        else
            sfWeights = ones(1, nSFs) / nSFs;
        end
    else
        sfWeights = opts.BandWeights / sum(opts.BandWeights);
    end

    oriSFScore = sum(sfWeights .* sfOriWeighted);
    wholeScore = max(0, base.PeakXCorr);
    weightedOverall = opts.WholeWeight * wholeScore + (1 - opts.WholeWeight) * oriSFScore;

    results = base;
    results.Orientations_deg = allOris;
    results.CenterFreqs_cpi  = filtSteps(:)';
    results.OriSFMatrix      = oriSFMatrix;       % [nOris x nSFs]
    results.SFOriWeighted    = sfOriWeighted;     % [1 x nSFs]
    results.SFBandWeights    = sfWeights;
    results.OriSFScore       = oriSFScore;
    results.WeightedOverall  = weightedOverall;
end

function peakR = peakNormXCorrLocal(A, B, maxShiftFrac)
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

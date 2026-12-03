function controls = runControls(results, nIter)
% RUNCONTROLS Generates two benchmark controls for compareImages results:
%   1) Match Control (ceiling): ROI 1 with random contrast/gamma + high-pass noise.
%   2) Non-Match Control (floor): Low-pass filtered random blobs + high-pass noise.
%
% Uses Will's custom Useful Functions (addSquarePadding, polarDistFun,
% createBandPassFilters, filtIm, normImRange).

    if nargin < 2 || isempty(nIter)
        nIter = 15;
    end

    I1 = results.AlignedImages{1};
    opts = results.Options;
    [H, W] = size(I1);

    % Build matching SF filter bank on padded square grid
    I1_pad = addSquarePadding(I1 - mean(I1(:)));
    padSize = size(I1_pad, 1);
    padTop  = floor((padSize - H) / 2);
    padLeft = floor((padSize - W) / 2);
    rIdx = padTop  + (1:H);
    cIdx = padLeft + (1:W);

    [~, radDist] = polarDistFun(padSize);
    [sfFilts, ~] = createBandPassFilters(radDist, opts.NFreqs, 'log');
    nBands = size(sfFilts, 3);

    lpMask = sfFilts(:,:,1) + sfFilts(:,:,2);  % Coarse blob frequencies
    hpMask = sfFilts(:,:,end);                 % High-pass noise band

    % Storage
    matchWhole   = zeros(nIter, 1);
    matchSSIM    = zeros(nIter, 1);
    matchBands   = zeros(nIter, nBands);

    nonMatchWhole = zeros(nIter, 1);
    nonMatchSSIM  = zeros(nIter, 1);
    nonMatchBands = zeros(nIter, nBands);

    matchExample = [];
    nonMatchExample = [];

    for i = 1:nIter
        % --- Control 1: Same image + random contrast/exposure + high-pass noise ---
        gammaVal = 0.65 + 0.9 * rand();          % Random exposure/nonlinearity
        hpNoiseWeight = 0.08 + 0.14 * rand();    % High-pass noise amplitude

        hpNoise = real(filtIm(randn(padSize), hpMask));
        hpNoise = hpNoise(rIdx, cIdx);
        hpNoise = hpNoise / max(std(hpNoise(:)), eps) * hpNoiseWeight;

        imMatch = safeNormRange(I1 .^ gammaVal + hpNoise);

        resM = compareImages(I1, imMatch, ...
            'AlignImages', false, 'NFreqs', opts.NFreqs, 'MaxShiftFrac', opts.MaxShiftFrac);
        matchWhole(i)   = max(0, resM.PeakXCorr);
        matchSSIM(i)    = resM.SSIM;
        matchBands(i,:) = max(0, resM.BandTable.PeakXCorr');

        % --- Control 2: Random low-pass blobs + high-pass noise ---
        lpBlobs = real(filtIm(randn(padSize), lpMask));
        lpBlobs = lpBlobs(rIdx, cIdx);
        lpBlobs = safeNormRange(lpBlobs);

        hpNoise2 = real(filtIm(randn(padSize), hpMask));
        hpNoise2 = hpNoise2(rIdx, cIdx);
        hpNoise2 = hpNoise2 / max(std(hpNoise2(:)), eps) * (0.08 + 0.14 * rand());

        imNonMatch = safeNormRange(lpBlobs + hpNoise2);

        resN = compareImages(I1, imNonMatch, ...
            'AlignImages', false, 'NFreqs', opts.NFreqs, 'MaxShiftFrac', opts.MaxShiftFrac);
        nonMatchWhole(i)   = max(0, resN.PeakXCorr);
        nonMatchSSIM(i)    = resN.SSIM;
        nonMatchBands(i,:) = max(0, resN.BandTable.PeakXCorr');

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

function out = safeNormRange(im)
    if max(im(:)) > min(im(:))
        out = normImRange(im);
    else
        out = zeros(size(im));
    end
end

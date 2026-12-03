function results = runImageCheck(varargin)
% RUNIMAGECHECK Compare two images or two clicked-and-dragged regions from a single figure.
%
% Default behavior (no arguments):
%   - If drop_images_here/ contains 1 image (e.g., exampleImage.png), opens it
%     and lets you click-and-drag 2 rectangular regions to compare.
%   - If drop_images_here/ contains 2 images, compares them directly.
%
% Also runs a 180-degree rotated control comparison automatically.
%
% Usage:
%   results = runImageCheck();                                  % Auto-detect 1 or 2 images in drop_images_here/
%   results = runImageCheck('figure.png');                      % Click-and-drag 2 ROIs on figure.png
%   results = runImageCheck('panelA.png', 'panelB.png');        % Compare two separate image files
%   results = runImageCheck('TransformType', 'similarity');     % Auto-detect + compareImages options
%   results = runImageCheck('figure.png', 'NFreqs', 6);         % Single image + options

    repoDir = fileparts(mfilename('fullpath'));
    dropDir = fullfile(repoDir, 'drop_images_here');
    setupPaths();

    % Parse optional positional image file path(s) vs. name-value options
    [imgPaths, opts] = parseInputs(varargin, dropDir);

    if numel(imgPaths) == 1
        % Single-image interactive ROI selection
        fullIm = imread(imgPaths{1});
        [~, baseName, ext] = fileparts(imgPaths{1});
        fprintf('\nLoaded %s%s — click and drag 2 rectangular regions to compare.\n', baseName, ext);

        [im1, im2, rois] = selectTwoRegions(fullIm, [baseName ext]);
        name1 = sprintf('%s (Region 1)', [baseName ext]);
        name2 = sprintf('%s (Region 2)', [baseName ext]);
    else
        % Two separate images
        im1 = imread(imgPaths{1});
        im2 = imread(imgPaths{2});
        rois = [];
        [~, n1, e1] = fileparts(imgPaths{1});
        [~, n2, e2] = fileparts(imgPaths{2});
        name1 = [n1 e1];
        name2 = [n2 e2];
        fprintf('\nComparing:\n  1) %s\n  2) %s\n', name1, name2);
    end

    % Main candidate comparison
    results = compareImages(im1, im2, opts{:});
    results.ROIs = rois;
    reportPaths = generateReport(results, name1, name2, fullfile(repoDir, 'reports'));
    results.ReportPaths = reportPaths;

    % Rotated control comparison (180-deg rotated Region/Image 2)
    im2Rot = rot90(im2, 2);
    control = compareImages(im1, im2Rot, opts{:}, 'AlignImages', false);
    results.RotatedControl = control;

    fprintf('\n--- Global Similarity (Candidate vs. 180-deg Rotated Control) ---\n');
    fprintf('  SSIM:      %.4f  (control: %.4f)\n', results.SSIM, control.SSIM);
    fprintf('  MS-SSIM:   %.4f  (control: %.4f)\n', results.MS_SSIM, control.MS_SSIM);
    fprintf('  Pearson r: %.4f  (control: %.4f)\n\n', results.PearsonCorr, control.PearsonCorr);

    summaryTable = results.BandTable;
    summaryTable.Control_PearsonCorr = control.BandTable.PearsonCorr;
    summaryTable.Control_SSIM = control.BandTable.SSIM_Structural;
    disp(summaryTable);

    fprintf('Saved report:\n  Figure:   %s\n  Markdown: %s\n\n', ...
        reportPaths.Figure, reportPaths.Markdown);
end

%% --- Local Helpers ---

function [imgPaths, opts] = parseInputs(args, dropDir)
    imgPaths = {};
    idx = 1;
    while idx <= numel(args) && numel(imgPaths) < 2 && isFileLike(args{idx})
        imgPaths{end+1} = char(args{idx}); %#ok<AGROW>
        idx = idx + 1;
    end
    opts = args(idx:end);

    if isempty(imgPaths)
        imgPaths = findDroppedImages(dropDir);
    end
end

function tf = isFileLike(x)
    tf = (ischar(x) || isstring(x)) && isfile(x);
end

function imgPaths = findDroppedImages(dropDir)
    exts = {'*.png', '*.jpg', '*.jpeg', '*.tif', '*.tiff', '*.bmp'};
    files = [];
    for k = 1:numel(exts)
        files = [files; dir(fullfile(dropDir, exts{k}))]; %#ok<AGROW>
    end

    files = files(~startsWith({files.name}, '.'));

    if isempty(files)
        error('runImageCheck:NoImages', ...
            'No images found in %s. Drop 1 image (to crop 2 regions) or 2 images.', dropDir);
    elseif numel(files) > 2
        error('runImageCheck:TooManyImages', ...
            'Expected 1 or 2 images in %s, but found %d.', dropDir, numel(files));
    end

    [~, order] = sort({files.name});
    files = files(order);
    imgPaths = arrayfun(@(f) fullfile(f.folder, f.name), files, 'UniformOutput', false);
end

function [crop1, crop2, rois] = selectTwoRegions(fullIm, imgLabel)
    fig = figure('Color', 'w', 'Name', sprintf('Select 2 Regions — %s', imgLabel));
    ax = axes(fig);
    imshow(fullIm, 'Parent', ax);

    title(ax, 'Click and drag Region 1', 'FontWeight', 'bold', 'Color', [0.1 0.45 0.85]);
    r1 = drawrectangle(ax, 'Color', [0.15 0.65 1], 'Label', 'Region 1');
    if ~isvalid(r1) || isempty(r1.Position) || any(r1.Position(3:4) < 4)
        if isvalid(fig), close(fig); end
        error('runImageCheck:InvalidROI', 'Region 1 selection was cancelled or too small.');
    end

    title(ax, 'Click and drag Region 2', 'FontWeight', 'bold', 'Color', [0.85 0.35 0.05]);
    r2 = drawrectangle(ax, 'Color', [1 0.45 0.15], 'Label', 'Region 2');
    if ~isvalid(r2) || isempty(r2.Position) || any(r2.Position(3:4) < 4)
        if isvalid(fig), close(fig); end
        error('runImageCheck:InvalidROI', 'Region 2 selection was cancelled or too small.');
    end

    rois = [r1.Position; r2.Position];
    crop1 = imcrop(fullIm, r1.Position);
    crop2 = imcrop(fullIm, r2.Position);
    close(fig);
end

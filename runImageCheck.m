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

    % Main candidate comparison + dual benchmark controls (n=100)
    results = compareImages(im1, im2, opts{:});
    results.ROIs = rois;

    controls = runControls(results, 100);
    results.Controls = controls;

    reportPaths = generateReport(results, controls, name1, name2, fullfile(repoDir, 'reports'));
    results.ReportPaths = reportPaths;

    fprintf('\n--- Whole-Image Similarity (0 to 1) ---\n');
    fprintf('  Candidate (ROI 1 vs 2):  %.4f  (SSIM: %.4f, shift: dy=%d, dx=%d px)\n', ...
        max(0, results.PeakXCorr), results.SSIM, results.BestShift(1), results.BestShift(2));
    fprintf('  Match Control (ceiling): %.4f +/- %.4f  (same + contrast + HP noise)\n', ...
        controls.Match.WholeMean, controls.Match.WholeSD);
    fprintf('  Non-Match Ctrl (floor):  %.4f +/- %.4f  (LP random blobs + HP noise)\n\n', ...
        controls.NonMatch.WholeMean, controls.NonMatch.WholeSD);

    summaryTable = table( ...
        results.BandTable.Band, ...
        results.BandTable.CenterFreq_cpi, ...
        max(0, results.BandTable.PeakXCorr), ...
        controls.Match.BandMean, ...
        controls.Match.BandSD, ...
        controls.NonMatch.BandMean, ...
        controls.NonMatch.BandSD, ...
        'VariableNames', {'Band', 'CenterFreq_cpi', 'Candidate', 'MatchMean', 'MatchSD', 'NonMatchMean', 'NonMatchSD'});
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
    fig = figure('Color', 'w', 'Position', [100 80 1200 820], ...
        'Name', sprintf('Select 2 Regions — %s', imgLabel));
    ax = axes(fig, 'Position', [0.04 0.11 0.92 0.82]);
    imshow(fullIm, 'Parent', ax);
    fullXLim = xlim(ax);
    fullYLim = ylim(ax);

    % Interactive zoom/pan and ROI trigger buttons
    btnDraw = uicontrol(fig, 'Style', 'pushbutton', ...
        'Units', 'normalized', 'Position', [0.22 0.02 0.24 0.06], ...
        'FontSize', 12, 'FontWeight', 'bold', ...
        'String', 'Draw Region 1', ...
        'Callback', @(~,~) uiresume(fig));

    uicontrol(fig, 'Style', 'pushbutton', ...
        'Units', 'normalized', 'Position', [0.49 0.02 0.14 0.06], ...
        'FontSize', 11, 'String', 'Pan / Zoom', ...
        'Callback', @(~,~) togglePanZoom(fig));

    uicontrol(fig, 'Style', 'pushbutton', ...
        'Units', 'normalized', 'Position', [0.65 0.02 0.13 0.06], ...
        'FontSize', 11, 'String', 'Reset Zoom', ...
        'Callback', @(~,~) resetView(ax, fullXLim, fullYLim));

    colors = {[0.15 0.65 1], [1 0.45 0.15]};
    titleColors = {[0.1 0.45 0.85], [0.85 0.35 0.05]};
    rois = zeros(2, 4);

    for k = 1:2
        if ~isvalid(fig)
            error('runImageCheck:Cancelled', 'ROI selection window was closed.');
        end

        % Let user zoom/pan freely before drawing
        zoom(fig, 'on');
        btnDraw.String = sprintf('Draw Region %d', k);
        btnDraw.Enable = 'on';
        title(ax, sprintf('Step %d/2: Zoom/pan to Region %d, then click "Draw Region %d"', k, k, k), ...
            'FontWeight', 'bold', 'Color', titleColors{k});

        uiwait(fig);
        if ~isvalid(fig)
            error('runImageCheck:Cancelled', 'ROI selection window was closed.');
        end

        % Switch to ROI drawing + fine handle adjustment
        zoom(fig, 'off');
        pan(fig, 'off');
        btnDraw.Enable = 'off';
        title(ax, sprintf('Drag Region %d (adjust handles if needed, then double-click box to confirm)', k), ...
            'FontWeight', 'bold', 'Color', titleColors{k});

        r = drawrectangle(ax, 'Color', colors{k}, 'Label', sprintf('Region %d', k));
        if ~isvalid(r) || isempty(r.Position) || any(r.Position(3:4) < 4)
            if isvalid(fig), close(fig); end
            error('runImageCheck:InvalidROI', 'Region %d selection was cancelled or too small.', k);
        end

        wait(r); % Double-click ROI to confirm after optional handle tweaks
        if ~isvalid(r) || any(r.Position(3:4) < 4)
            if isvalid(fig), close(fig); end
            error('runImageCheck:InvalidROI', 'Region %d selection was cancelled or too small.', k);
        end

        rois(k, :) = r.Position;
        r.InteractionsAllowed = 'none';

        if k == 1
            resetView(ax, fullXLim, fullYLim);
        end
    end

    crop1 = imcrop(fullIm, rois(1, :));
    crop2 = imcrop(fullIm, rois(2, :));
    if isvalid(fig), close(fig); end
end

function togglePanZoom(fig)
    z = zoom(fig);
    if strcmp(z.Enable, 'on')
        zoom(fig, 'off');
        pan(fig, 'on');
    else
        pan(fig, 'off');
        zoom(fig, 'on');
    end
end

function resetView(ax, xL, yL)
    if isvalid(ax)
        xlim(ax, xL);
        ylim(ax, yL);
    end
end

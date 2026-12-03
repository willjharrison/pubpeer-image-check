function results = runImageCheck(imgPath1, imgPath2, varargin)
% RUNIMAGECHECK Drop two images into drop_images_here/ and run to get a similarity report.
%
% Runs both the candidate comparison and a 180-degree rotated control comparison
% so you can directly benchmark structural similarity against an unaligned control.
%
% Usage:
%   results = runImageCheck();                                  % Auto-loads 2 images from drop_images_here/
%   results = runImageCheck('panelA.png', 'panelB.png');        % Explicit paths
%   results = runImageCheck('TransformType', 'similarity');     % Auto-load + options
%   results = runImageCheck('a.png', 'b.png', 'NFreqs', 6);     % Explicit paths + options

    repoDir = fileparts(mfilename('fullpath'));
    setupPaths();

    % Handle optional positional paths vs. name-value pairs
    if nargin == 0
        [imgPath1, imgPath2] = findDroppedImages(fullfile(repoDir, 'drop_images_here'));
        opts = {};
    elseif nargin >= 2 && isFileLike(imgPath1) && isFileLike(imgPath2)
        opts = varargin;
    else
        opts = [{imgPath1, imgPath2}, varargin];
        [imgPath1, imgPath2] = findDroppedImages(fullfile(repoDir, 'drop_images_here'));
    end

    [~, n1, e1] = fileparts(imgPath1);
    [~, n2, e2] = fileparts(imgPath2);
    name1 = [n1 e1];
    name2 = [n2 e2];

    fprintf('\nComparing:\n  1) %s\n  2) %s\n', name1, name2);

    % Main candidate comparison
    results = compareImages(imgPath1, imgPath2, opts{:});
    reportPaths = generateReport(results, name1, name2, fullfile(repoDir, 'reports'));
    results.ReportPaths = reportPaths;

    % Rotated control comparison (180-deg rotated Image 2, same size/contrast stats)
    im2Rot = rot90(imread(imgPath2), 2);
    control = compareImages(imgPath1, im2Rot, opts{:}, 'AlignImages', false);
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

function tf = isFileLike(x)
    tf = (ischar(x) || isstring(x)) && isfile(x);
end

function [p1, p2] = findDroppedImages(dropDir)
    exts = {'*.png', '*.jpg', '*.jpeg', '*.tif', '*.tiff', '*.bmp'};
    files = [];
    for k = 1:numel(exts)
        files = [files; dir(fullfile(dropDir, exts{k}))]; %#ok<AGROW>
    end

    files = files(~startsWith({files.name}, '.'));

    if numel(files) ~= 2
        error('runImageCheck:ExpectedTwoImages', ...
            'Expected exactly 2 images in %s, but found %d.', dropDir, numel(files));
    end

    [~, order] = sort({files.name});
    files = files(order);
    p1 = fullfile(files(1).folder, files(1).name);
    p2 = fullfile(files(2).folder, files(2).name);
end

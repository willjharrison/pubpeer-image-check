function results = runImageCheck(imgPath1, imgPath2, varargin)
% RUNIMAGECHECK Drop two images into drop_images_here/ and run to get a similarity report.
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
        % First argument is an option name (e.g., runImageCheck('AlignImages', false))
        opts = [{imgPath1, imgPath2}, varargin];
        [imgPath1, imgPath2] = findDroppedImages(fullfile(repoDir, 'drop_images_here'));
    end

    [~, n1, e1] = fileparts(imgPath1);
    [~, n2, e2] = fileparts(imgPath2);
    name1 = [n1 e1];
    name2 = [n2 e2];

    fprintf('\nComparing:\n  1) %s\n  2) %s\n', name1, name2);

    results = compareImages(imgPath1, imgPath2, opts{:});
    reportPaths = generateReport(results, name1, name2, fullfile(repoDir, 'reports'));
    results.ReportPaths = reportPaths;

    fprintf('\n--- Global Similarity ---\n');
    fprintf('  SSIM:      %.4f\n', results.SSIM);
    fprintf('  MS-SSIM:   %.4f\n', results.MS_SSIM);
    fprintf('  Pearson r: %.4f\n\n', results.PearsonCorr);
    disp(results.BandTable);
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

    % Ignore hidden macOS files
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

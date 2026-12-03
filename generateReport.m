function reportPaths = generateReport(results, name1, name2, outDir)
% GENERATEREPORT Saves a diagnostic figure and Markdown summary for compareImages results.

    if nargin < 2 || isempty(name1), name1 = 'Image 1'; end
    if nargin < 3 || isempty(name2), name2 = 'Image 2'; end
    if nargin < 4 || isempty(outDir)
        outDir = fullfile(fileparts(mfilename('fullpath')), 'reports');
    end
    if ~isfolder(outDir)
        mkdir(outDir);
    end

    stamp = char(datetime('now', 'Format', 'yyyyMMdd_HHmmss'));
    baseName = sprintf('report_%s', stamp);
    figPath = fullfile(outDir, [baseName '.png']);
    mdPath  = fullfile(outDir, [baseName '.md']);

    I1 = results.AlignedImages{1};
    I2 = results.AlignedImages{2};
    T  = results.BandTable;

    %% 1. Diagnostic Figure
    fig = figure('Color', 'w', 'Position', [80 80 1280 760], 'Name', 'PubPeer Image Similarity Report');
    tl = tiledlayout(2, 3, 'TileSpacing', 'compact', 'Padding', 'compact');
    title(tl, sprintf('%s  vs.  %s  |  SSIM = %.3f, MS-SSIM = %.3f, r = %.3f', ...
        name1, name2, results.SSIM, results.MS_SSIM, results.PearsonCorr), ...
        'Interpreter', 'none', 'FontWeight', 'bold');

    % Panel 1: Image 1 (aligned)
    nexttile;
    imshow(I1, [0 1]);
    title(sprintf('Image 1: %s', name1), 'Interpreter', 'none');

    % Panel 2: Image 2 (aligned)
    nexttile;
    imshow(I2, [0 1]);
    title(sprintf('Image 2 (aligned): %s', name2), 'Interpreter', 'none');

    % Panel 3: False-color overlay (matching structure appears gray/white)
    nexttile;
    imshow(imfuse(I1, I2, 'falsecolor', 'Scaling', 'independent', 'ColorChannels', [1 2 0]));
    title('Overlay (Red = Im1, Green = Im2, Yellow = Match)');

    % Panel 4: Local SSIM Map
    nexttile;
    imshow(results.SSIM_Map, [0 1]);
    colormap(gca, parula);
    colorbar;
    title('Local SSIM Map (brighter = more similar)');

    % Panel 5: Spatial Frequency Similarity Profile
    nexttile;
    x = 1:height(T);
    plot(x, T.PearsonCorr, '-o', 'LineWidth', 1.8, 'DisplayName', 'Pearson r');
    hold on;
    plot(x, T.SSIM_Structural, '-s', 'LineWidth', 1.8, 'DisplayName', 'Structural SSIM');
    yline(0, ':k', 'HandleVisibility', 'off');
    ylim([-0.2 1.05]);
    xlim([0.7 height(T) + 0.3]);
    xticks(x);
    xticklabels(compose('%.1f', T.CenterFreq_cpi));
    xlabel('Spatial Frequency Band (cycles / padded image)');
    ylabel('Similarity');
    title('Similarity Across Spatial Frequency Bands');
    legend('Location', 'southwest');
    grid on;

    % Panel 6: Band-filtered montage using Will's unpackIm
    nexttile;
    montage1 = unpackIm(results.BandImages{1}, 0, 1);
    montage2 = unpackIm(results.BandImages{2}, 0, 1);
    divider = ones(size(montage1, 1), max(4, round(size(montage1, 2) * 0.02)));
    imshow([montage1, divider, montage2], [0 1]);
    title('SF Bands Montage (Left: Im1, Right: Im2)');

    exportgraphics(fig, figPath, 'Resolution', 180);

    %% 2. Markdown Summary Report
    fid = fopen(mdPath, 'w');
    cleanupObj = onCleanup(@() fclose(fid));

    fprintf(fid, '# Image Structural Similarity Report\n\n');
    fprintf(fid, '- **Generated:** %s\n', char(datetime('now', 'Format', 'yyyy-MM-dd HH:mm:ss')));
    fprintf(fid, '- **Image 1:** `%s` (%d x %d px)\n', name1, results.OriginalSizes(1,1), results.OriginalSizes(1,2));
    fprintf(fid, '- **Image 2:** `%s` (%d x %d px)\n', name2, results.OriginalSizes(2,1), results.OriginalSizes(2,2));
    fprintf(fid, '- **Registration:** %s (`AlignImages = %d`)\n', results.Options.TransformType, results.Options.AlignImages);
    fprintf(fid, '- **Aligned comparison size:** %d x %d px\n\n', size(I1, 1), size(I1, 2));

    fprintf(fid, '## Global Metrics\n\n');
    fprintf(fid, '| Metric | Value |\n| --- | ---: |\n');
    fprintf(fid, '| Luminance SSIM | %.4f |\n', results.SSIM);
    fprintf(fid, '| Multi-Scale SSIM (MS-SSIM) | %.4f |\n', results.MS_SSIM);
    fprintf(fid, '| Pearson Correlation (r) | %.4f |\n', results.PearsonCorr);
    fprintf(fid, '| RMS Contrast (Im1 / Im2) | %.4f / %.4f |\n\n', results.RMSContrast(1), results.RMSContrast(2));

    fprintf(fid, '## Spatial Frequency Band Breakdown\n\n');
    fprintf(fid, '| Band | Center Freq (cpi) | Pearson r | Structural SSIM | Energy Ratio |\n');
    fprintf(fid, '| --- | ---: | ---: | ---: | ---: |\n');
    for k = 1:height(T)
        fprintf(fid, '| %s | %.2f | %.4f | %.4f | %.4f |\n', ...
            T.Band(k), T.CenterFreq_cpi(k), T.PearsonCorr(k), T.SSIM_Structural(k), T.EnergyRatio(k));
    end

    fprintf(fid, '\n![Diagnostic Figure](%s)\n', [baseName '.png']);

    reportPaths.Figure = figPath;
    reportPaths.Markdown = mdPath;
end

function reportPaths = generateReport(results, controls, name1, name2, outDir)
% GENERATEREPORT Saves a clean 4-part diagnostic figure and Markdown summary.
%
% Layout:
%   Row 1: ROI 1 | ROI 2 | Semantic Overlap (Yellow=both white, Purple=both dark,
%                                            Red=ROI 1 dark, Blue=ROI 2 dark)
%   Row 2: Whole-Image Similarity (0-1) | SF-Band Similarity (0-1) vs. Controls

    if nargin < 3 || isempty(name1), name1 = 'ROI 1'; end
    if nargin < 4 || isempty(name2), name2 = 'ROI 2'; end
    if nargin < 5 || isempty(outDir)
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

    candWhole = max(0, results.PeakXCorr);
    candBands = max(0, T.PeakXCorr);

    % Colors for Candidate vs. Controls
    colCand  = [0.05 0.05 0.05];   % Black (Candidate pair)
    colMatch = [0.12 0.62 0.32];   % Green (Same + contrast + HP noise)
    colNonM  = [0.80 0.22 0.22];   % Red   (Random LP blobs + HP noise)

    %% 1. Diagnostic Figure
    fig = figure('Color', 'w', 'Position', [80 80 1320 740], ...
        'Name', sprintf('PubPeer Report: %s vs %s', name1, name2));
    tl = tiledlayout(2, 3, 'TileSpacing', 'normal', 'Padding', 'compact');
    title(tl, sprintf('Structural Similarity Report  |  Candidate = %.3f  (Match Ctrl: %.3f, Non-Match Ctrl: %.3f)', ...
        candWhole, controls.Match.WholeMean, controls.NonMatch.WholeMean), ...
        'Interpreter', 'none', 'FontWeight', 'bold', 'FontSize', 12);

    % Panel 1: ROI 1
    nexttile(1);
    imshow(I1, [0 1]);
    title('ROI 1', 'FontWeight', 'bold');

    % Panel 2: ROI 2
    nexttile(2);
    imshow(I2, [0 1]);
    title('ROI 2', 'FontWeight', 'bold');

    % Panel 3: Semantic Overlap Map
    nexttile(3);
    overlapRGB = makeOverlapRGB(I1, I2);
    imshow(overlapRGB);
    title({'Overlap Map', 'Yellow=Both White | Purple=Both Dark | Red=ROI 1 | Blue=ROI 2'}, ...
        'FontSize', 9, 'FontWeight', 'bold');

    % Panel 4 (bottom-left, 1 col): Whole-Image Similarity (0 to 1)
    axWhole = nexttile(4);
    hold(axWhole, 'on');
    vals = [controls.NonMatch.WholeMean, candWhole, controls.Match.WholeMean];
    errs = [controls.NonMatch.WholeSD, 0, controls.Match.WholeSD];
    b = bar(axWhole, 1:3, vals, 0.55, 'FaceColor', 'flat', 'EdgeColor', 'none');
    b.CData = [colNonM; colCand; colMatch];
    errorbar(axWhole, [1 3], vals([1 3]), errs([1 3]), 'k', ...
        'LineStyle', 'none', 'LineWidth', 1.5, 'CapSize', 8);

    % Numeric labels above bars
    for k = 1:3
        text(axWhole, k, min(0.97, vals(k) + errs(k) + 0.04), sprintf('%.2f', vals(k)), ...
            'HorizontalAlignment', 'center', 'FontWeight', 'bold', 'FontSize', 10);
    end
    ylim(axWhole, [0 1.05]);
    xlim(axWhole, [0.4 3.6]);
    xticks(axWhole, 1:3);
    xticklabels(axWhole, {'Non-Match\newline(Blobs+Noise)', 'Candidate\newline(ROI 1 vs 2)', 'Match Ctrl\newline(Contrast+Noise)'});
    ylabel(axWhole, 'Shift-Invariant Similarity (0–1)');
    title(axWhole, 'Whole-Image Similarity', 'FontWeight', 'bold');
    grid(axWhole, 'on');
    box(axWhole, 'off');

    % Panel 5 (bottom-right, spanning 2 cols): SF-Band Similarity vs. Controls
    axSF = nexttile(5, [1 2]);
    hold(axSF, 'on');
    x = 1:height(T);

    % Shaded mean +/- SD bands for controls
    plotShadedBand(axSF, x, controls.Match.BandMean, controls.Match.BandSD, colMatch, 0.16);
    plotShadedBand(axSF, x, controls.NonMatch.BandMean, controls.NonMatch.BandSD, colNonM, 0.16);

    plot(axSF, x, controls.Match.BandMean, '--s', 'Color', colMatch, ...
        'LineWidth', 1.6, 'MarkerFaceColor', colMatch, ...
        'DisplayName', sprintf('Match Control (same + contrast + HP noise, n=%d)', controls.N));
    plot(axSF, x, controls.NonMatch.BandMean, ':^', 'Color', colNonM, ...
        'LineWidth', 1.6, 'MarkerFaceColor', colNonM, ...
        'DisplayName', sprintf('Non-Match Control (LP blobs + HP noise, n=%d)', controls.N));
    plot(axSF, x, candBands, '-o', 'Color', colCand, ...
        'LineWidth', 2.4, 'MarkerSize', 7, 'MarkerFaceColor', colCand, ...
        'DisplayName', 'Candidate Pair (ROI 1 vs ROI 2)');

    ylim(axSF, [0 1.05]);
    xlim(axSF, [0.7 height(T) + 0.3]);
    xticks(axSF, x);
    xticklabels(axSF, compose('%.1f', T.CenterFreq_cpi));
    xlabel(axSF, 'Spatial Frequency Band (cycles / padded image)');
    ylabel(axSF, 'Shift-Invariant Similarity (0–1)');
    title(axSF, 'Similarity by Spatial Frequency Band', 'FontWeight', 'bold');
    legend(axSF, 'Location', 'southwest');
    grid(axSF, 'on');
    box(axSF, 'off');

    exportgraphics(fig, figPath, 'Resolution', 180);

    %% 2. Markdown Summary Report
    fid = fopen(mdPath, 'w');
    cleanupObj = onCleanup(@() fclose(fid));

    fprintf(fid, '# Image Structural Similarity Report\n\n');
    fprintf(fid, '- **Generated:** %s\n', char(datetime('now', 'Format', 'yyyy-MM-dd HH:mm:ss')));
    fprintf(fid, '- **ROI 1:** `%s` (%d x %d px)\n', name1, results.OriginalSizes(1,1), results.OriginalSizes(1,2));
    fprintf(fid, '- **ROI 2:** `%s` (%d x %d px)\n', name2, results.OriginalSizes(2,1), results.OriginalSizes(2,2));
    fprintf(fid, '- **Comparison size:** %d x %d px (optimal shift: dy=%d, dx=%d px)\n\n', ...
        size(I1, 1), size(I1, 2), results.BestShift(1), results.BestShift(2));

    fprintf(fid, '## Whole-Image Similarity (0–1)\n\n');
    fprintf(fid, '| Condition | Shift-Invariant Similarity | Luminance SSIM |\n');
    fprintf(fid, '| --- | ---: | ---: |\n');
    fprintf(fid, '| **Candidate (ROI 1 vs ROI 2)** | **%.4f** | **%.4f** |\n', candWhole, results.SSIM);
    fprintf(fid, '| Match Control (same + contrast + HP noise, n=%d) | %.4f +/- %.4f | %.4f +/- %.4f |\n', ...
        controls.N, controls.Match.WholeMean, controls.Match.WholeSD, controls.Match.SSIMMean, controls.Match.SSIMSD);
    fprintf(fid, '| Non-Match Control (LP blobs + HP noise, n=%d) | %.4f +/- %.4f | %.4f +/- %.4f |\n\n', ...
        controls.N, controls.NonMatch.WholeMean, controls.NonMatch.WholeSD, controls.NonMatch.SSIMMean, controls.NonMatch.SSIMSD);

    fprintf(fid, '## Spatial Frequency Band Breakdown\n\n');
    fprintf(fid, '| Band | Center Freq (cpi) | Candidate | Match Ctrl (mean +/- SD) | Non-Match Ctrl (mean +/- SD) |\n');
    fprintf(fid, '| --- | ---: | ---: | ---: | ---: |\n');
    for k = 1:height(T)
        fprintf(fid, '| %s | %.2f | %.4f | %.4f +/- %.4f | %.4f +/- %.4f |\n', ...
            T.Band(k), T.CenterFreq_cpi(k), candBands(k), ...
            controls.Match.BandMean(k), controls.Match.BandSD(k), ...
            controls.NonMatch.BandMean(k), controls.NonMatch.BandSD(k));
    end

    fprintf(fid, '\n![Diagnostic Figure](%s)\n', [baseName '.png']);

    reportPaths.Figure = figPath;
    reportPaths.Markdown = mdPath;
end

%% --- Local Helpers ---

function rgb = makeOverlapRGB(I1, I2)
    % Bilinear semantic color map on (I1, I2) in [0, 1]^2:
    %   Both white (1,1) -> Yellow
    %   Both dark  (0,0) -> Purple
    %   ROI 1 dark (0,1) -> Red
    %   ROI 2 dark (1,0) -> Blue
    cBothWhite = [1.00, 0.95, 0.18]; % Yellow
    cBothDark  = [0.46, 0.06, 0.68]; % Purple
    cOnly1Dark = [0.90, 0.12, 0.12]; % Red
    cOnly2Dark = [0.10, 0.38, 0.95]; % Blue

    w11 = I1 .* I2;
    w00 = (1 - I1) .* (1 - I2);
    w01 = (1 - I1) .* I2;
    w10 = I1 .* (1 - I2);

    rgb = zeros(size(I1, 1), size(I1, 2), 3);
    for ch = 1:3
        rgb(:,:,ch) = w11 * cBothWhite(ch) + w00 * cBothDark(ch) + ...
                      w01 * cOnly1Dark(ch) + w10 * cOnly2Dark(ch);
    end
    rgb = min(max(rgb, 0), 1);
end

function plotShadedBand(ax, x, mu, sd, col, alphaVal)
    upper = min(1.0, mu(:)' + sd(:)');
    lower = max(0.0, mu(:)' - sd(:)');
    fill(ax, [x, fliplr(x)], [upper, fliplr(lower)], col, ...
        'FaceAlpha', alphaVal, 'EdgeColor', 'none', 'HandleVisibility', 'off');
end

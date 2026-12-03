function reportPaths = generateReport(results, controls, name1, name2, outDir)
% GENERATEREPORT Saves a clean, non-overlapping diagnostic figure and Markdown summary.
%
% Layout (explicit normalized axes so titles never collide):
%   Top Banner : Overall summary (Candidate vs. Match & Non-Match Controls with SDs)
%   Row 1      : ROI 1 | ROI 2 | Semantic Overlap Map
%   Row 2      : Example Control Blobs | Whole-Image Similarity (0-1) | SF-Band Similarity (0-1)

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

    %% 1. Diagnostic Figure (explicit normalized layout -> zero title overlap)
    fig = figure('Color', 'w', 'Position', [60 60 1380 780], ...
        'Name', sprintf('PubPeer Report: %s vs %s', name1, name2));

    % Dedicated top banner well above Row 1 titles
    bannerText = sprintf('Structural Similarity Report   |   Candidate = %.3f   |   Match Ctrl = %.3f %s %.3f   |   Non-Match Ctrl = %.3f %s %.3f   (n = %d)', ...
        candWhole, controls.Match.WholeMean, char(177), controls.Match.WholeSD, ...
        controls.NonMatch.WholeMean, char(177), controls.NonMatch.WholeSD, controls.N);
    annotation(fig, 'textbox', [0.02 0.935 0.96 0.05], ...
        'String', bannerText, 'EdgeColor', 'none', ...
        'HorizontalAlignment', 'center', 'VerticalAlignment', 'middle', ...
        'FontSize', 12, 'FontWeight', 'bold', 'Interpreter', 'none');

    % --- Row 1: ROI 1 | ROI 2 | Overlap Map ---
    ax1 = axes(fig, 'Position', [0.04 0.57 0.28 0.30]);
    imshow(I1, [0 1], 'Parent', ax1);
    title(ax1, 'ROI 1', 'FontWeight', 'bold', 'FontSize', 11);
    ax1.Toolbar = [];

    ax2 = axes(fig, 'Position', [0.36 0.57 0.28 0.30]);
    imshow(I2, [0 1], 'Parent', ax2);
    title(ax2, 'ROI 2', 'FontWeight', 'bold', 'FontSize', 11);
    ax2.Toolbar = [];

    ax3 = axes(fig, 'Position', [0.68 0.57 0.28 0.30]);
    overlapRGB = makeOverlapRGB(I1, I2);
    imshow(overlapRGB, 'Parent', ax3);
    title(ax3, 'Overlap Map', 'FontWeight', 'bold', 'FontSize', 11);
    xlabel(ax3, 'Yellow = Both White | Purple = Both Dark | Red = ROI 1 | Light Blue = ROI 2', ...
        'FontSize', 8.5, 'Visible', 'on');
    ax3.Toolbar = [];

    % --- Row 2 Left: Example Control Blobs (stacked vertically) ---
    axExM = axes(fig, 'Position', [0.04 0.28 0.23 0.16]);
    imshow(controls.Match.Example, [0 1], 'Parent', axExM);
    title(axExM, 'Example: Match Control', 'FontWeight', 'bold', 'FontSize', 10, 'Color', colMatch);
    axExM.Toolbar = [];

    axExN = axes(fig, 'Position', [0.04 0.08 0.23 0.16]);
    imshow(controls.NonMatch.Example, [0 1], 'Parent', axExN);
    title(axExN, 'Example: Non-Match Control', 'FontWeight', 'bold', 'FontSize', 10, 'Color', colNonM);
    axExN.Toolbar = [];

    % --- Row 2 Middle: Whole-Image Similarity (0 to 1) with mean +/- SD ---
    axWhole = axes(fig, 'Position', [0.33 0.10 0.22 0.36]);
    hold(axWhole, 'on');
    vals = [controls.NonMatch.WholeMean, candWhole, controls.Match.WholeMean];
    errs = [controls.NonMatch.WholeSD, 0, controls.Match.WholeSD];
    b = bar(axWhole, 1:3, vals, 0.55, 'FaceColor', 'flat', 'EdgeColor', 'none');
    b.CData = [colNonM; colCand; colMatch];
    errorbar(axWhole, [1 3], vals([1 3]), errs([1 3]), 'k', ...
        'LineStyle', 'none', 'LineWidth', 1.6, 'CapSize', 8);

    % Numeric labels including +/- SD for controls
    pm = char(177);
    barLabels = { ...
        sprintf('%.2f%s%.2f', vals(1), pm, errs(1)), ...
        sprintf('%.2f', vals(2)), ...
        sprintf('%.2f%s%.2f', vals(3), pm, errs(3))};
    for k = 1:3
        yPos = min(1.01, vals(k) + errs(k) + 0.04);
        text(axWhole, k, yPos, barLabels{k}, ...
            'HorizontalAlignment', 'center', 'FontWeight', 'bold', 'FontSize', 9.5);
    end
    ylim(axWhole, [0 1.08]);
    xlim(axWhole, [0.4 3.6]);
    xticks(axWhole, 1:3);
    xticklabels(axWhole, {'Non-Match\newline(Blobs+Noise)', 'Candidate\newline(ROI 1 vs 2)', 'Match Ctrl\newline(Contrast+Noise)'});
    ylabel(axWhole, 'Shift-Invariant Similarity (0–1)');
    title(axWhole, sprintf('Whole-Image Similarity (mean %s SD)', pm), 'FontWeight', 'bold', 'FontSize', 11);
    grid(axWhole, 'on');
    box(axWhole, 'off');
    axWhole.Toolbar = [];

    % --- Row 2 Right: SF-Band Similarity (0 to 1) with shaded +/- 1 SD ---
    axSF = axes(fig, 'Position', [0.61 0.10 0.35 0.36]);
    hold(axSF, 'on');
    x = 1:height(T);

    plotShadedBand(axSF, x, controls.Match.BandMean, controls.Match.BandSD, colMatch, 0.18);
    plotShadedBand(axSF, x, controls.NonMatch.BandMean, controls.NonMatch.BandSD, colNonM, 0.18);

    errorbar(axSF, x, controls.Match.BandMean, controls.Match.BandSD, '--s', ...
        'Color', colMatch, 'LineWidth', 1.5, 'MarkerFaceColor', colMatch, 'CapSize', 5, ...
        'DisplayName', sprintf('Match Ctrl (mean %s SD, n=%d)', pm, controls.N));
    errorbar(axSF, x, controls.NonMatch.BandMean, controls.NonMatch.BandSD, ':^', ...
        'Color', colNonM, 'LineWidth', 1.5, 'MarkerFaceColor', colNonM, 'CapSize', 5, ...
        'DisplayName', sprintf('Non-Match Ctrl (mean %s SD, n=%d)', pm, controls.N));
    plot(axSF, x, candBands, '-o', 'Color', colCand, ...
        'LineWidth', 2.4, 'MarkerSize', 7, 'MarkerFaceColor', colCand, ...
        'DisplayName', 'Candidate Pair (ROI 1 vs ROI 2)');

    ylim(axSF, [0 1.05]);
    xlim(axSF, [0.7 height(T) + 0.3]);
    xticks(axSF, x);
    xticklabels(axSF, compose('%.1f', T.CenterFreq_cpi));
    xlabel(axSF, 'Spatial Frequency Band (cycles / padded image)');
    ylabel(axSF, 'Shift-Invariant Similarity (0–1)');
    title(axSF, 'Similarity by Spatial Frequency Band', 'FontWeight', 'bold', 'FontSize', 11);
    legend(axSF, 'Location', 'southwest', 'FontSize', 8.5);
    grid(axSF, 'on');
    box(axSF, 'off');
    axSF.Toolbar = [];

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
    %   ROI 2 dark (1,0) -> Desaturated light blue (clearly distinct from purple)
    cBothWhite = [1.00, 0.95, 0.22]; % Yellow
    cBothDark  = [0.42, 0.05, 0.62]; % Deep purple
    cOnly1Dark = [0.88, 0.16, 0.16]; % Red
    cOnly2Dark = [0.50, 0.74, 0.90]; % Desaturated light blue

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

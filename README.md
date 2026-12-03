# PubPeer Image Duplication Checker

A lightweight MATLAB tool for assessing potential image duplication claims (e.g., immunoblots, microscopy, immunofluorescence panels) where two candidate regions may differ in **resolution, exposure/contrast, noise level, shift/rotation, or aspect ratio**.

Built to rely directly on custom vision-science functions in `Useful Functions` (`normImRange`, `addSquarePadding`, `polarDistFun`, `createBandPassFilters`, `filtIm`, `findRMS`, `unpackIm`).

## Quick Start

`drop_images_here/exampleImage.png` is included as the default example. In MATLAB, `cd` to this folder and run:

```matlab
results = runImageCheck();
```

- **1 image in `drop_images_here/`** (default): opens the image so you can **click and drag 2 rectangular regions** to compare.
- **2 images in `drop_images_here/`**: compares the two image files directly.

You can also pass explicit paths:

```matlab
results = runImageCheck('path/to/figure.png');                  % Interactive 2-ROI crop
results = runImageCheck('path/to/panelA.png', 'panelB.png');    % Direct 2-image comparison
results = runImageCheck('TransformType', 'similarity');         % Forward compareImages options
```

## Outputs

Each run automatically compares your candidate pair alongside a **180° rotated control** (`results.RotatedControl`), prints a summary table to the Command Window, and saves a diagnostic `.png` figure + `.md` report to `reports/`.

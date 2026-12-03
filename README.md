# PubPeer Image Structural Similarity Checker

A lightweight tool (MATLAB + public browser app) for assessing potential image duplication claims (e.g., immunoblots, microscopy, immunofluorescence panels) where two candidate regions may differ in **resolution, exposure/contrast, noise level, shift, or aspect ratio**.

- **Public Web App (`docs/`):** Ready for GitHub Pages (`Settings → Pages → Deploy from branch: main / docs`). Runs 100% client-side in the browser—images are never uploaded to a server.
- **MATLAB Source (repo root):** `runImageCheck.m`, `compareImages.m`, `runControls.m`, `generateReport.m`, `setupPaths.m`.

## Web App (`docs/`)

- **Single Figure mode**: loads `exampleImage.png` by default (or any uploaded figure), with scroll-wheel zoom, pan, and interactive 2-region rectangular cropping.
- **Upload 2 Separate Images mode**: drag-and-drop or upload two image files directly.
- Implements the exact same math as the MATLAB pipeline: ITU-R BT.601 luminance (`rgb2gray`), range normalization (`normImRange`), square zero-padding (`addSquarePadding`), log-spaced raised-cosine spatial-frequency filter bank (`polarDistFun` + `createBandPassFilters` + `filtIm`), shift-invariant peak normalized 2D cross-correlation, semantic overlap map (yellow/purple/red/light-blue), and $n = 100$ Match and Non-Match controls with a downloadable report PNG.

## Local MATLAB Usage

`drop_images_here/exampleImage.png` is included as the default example. In MATLAB, `cd` to this folder and run:

```matlab
results = runImageCheck();
```

- **1 image in `drop_images_here/`** (default): opens the figure with zoom/pan controls so you can draw and confirm 2 rectangular ROIs.
- **2 images in `drop_images_here/`**: compares the two image files directly.
- Explicit paths also work: `runImageCheck('figure.png')` or `runImageCheck('panelA.png', 'panelB.png')`.

The MATLAB scripts use custom filter helpers from `Useful Functions` (`normImRange`, `addSquarePadding`, `polarDistFun`, `createBandPassFilters`, `filtIm`, `findRMS`) configured in `setupPaths.m`.

# PubPeer Image Duplication Checker

A lightweight MATLAB tool for assessing potential image duplication claims (e.g., immunoblots, microscopy, immunofluorescence panels) where two candidate images may differ in **resolution, exposure/contrast, noise level, shift/rotation, or aspect ratio**.

Built to rely directly on custom vision-science functions in `Useful Functions` (`normImRange`, `addSquarePadding`, `polarDistFun`, `createBandPassFilters`, `filtIm`, `findRMS`, `unpackIm`).

## Quick Start

1. Drop **two images** (`.png`, `.jpg`, `.jpeg`, `.tif`, `.tiff`, `.bmp`) into `drop_images_here/`.
2. In MATLAB, `cd` to this folder and run:

```matlab
results = runImageCheck();
```

Or pass two image paths directly:

```matlab
results = runImageCheck('path/to/panelA.png', 'path/to/panelB.png');
```

## Optional Parameters

Any name-value pair supported by `compareImages` can be forwarded through `runImageCheck`:

```matlab
% Rigid or similarity registration instead of default affine (which allows aspect-ratio stretch)
results = runImageCheck('TransformType', 'similarity');

% Skip registration if images are already manually aligned
results = runImageCheck('AlignImages', false);

% Change number of log-spaced spatial frequency bands (default: 5)
results = runImageCheck('NFreqs', 6);
```

## Outputs

Each run prints a concise summary table to the MATLAB Command Window and saves two files to `reports/`:
- A diagnostic `.png` figure (aligned inputs, magenta/green `imfuse` overlay, local SSIM map, SF-band similarity curve, and `unpackIm` SF-band montage).
- A `.md` summary report with global and per-SF-band metrics.

## Interpreting Results for PubPeer Claims

- **Affine registration (`multimodal`)** handles exposure differences, shifts, rotations, and non-uniform x/y stretching (aspect-ratio changes).
- **SF-band breakdown** separates coarse layout (low SF), biological structure/contours (mid SF), and sensor/compression noise (high SF). True duplications with added noise or recompression typically retain high Pearson $r$ and structural SSIM in the low-to-mid SF bands even when high-SF similarity drops.

// Exact JavaScript port of the MATLAB structural & spatial-frequency similarity pipeline
// Matches: compareImages.m, runControls.m, createBandPassFilters.m, polarDistFun.m,
//          raisedCos.m, createLowPassFilter.m, filtIm.m, normImRange.m, addSquarePadding.m

export const OVERLAP_COLORS = {
  bothWhite: [1.00, 0.95, 0.22], // Yellow
  bothDark:  [0.42, 0.05, 0.62], // Deep purple
  only1Dark: [0.88, 0.16, 0.16], // Red
  only2Dark: [0.50, 0.74, 0.90], // Desaturated light blue
};

export function nextPow2(n) {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

// ITU-R BT.601 luminance (matches MATLAB rgb2gray)
export function imageDataToLuminance(imageData) {
  const { width: W, height: H, data } = imageData;
  const out = new Float64Array(W * H);
  for (let i = 0, j = 0; i < out.length; i++, j += 4) {
    out[i] = (0.2989 * data[j] + 0.5870 * data[j + 1] + 0.1140 * data[j + 2]) / 255;
  }
  return { data: out, W, H };
}

// Matches normImRange.m
export function normImRange(arr) {
  const out = new Float64Array(arr.length);
  let mn = Infinity, mx = -Infinity;
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    if (v < mn) mn = v;
    if (v > mx) mx = v;
  }
  const span = mx - mn;
  if (span <= 1e-12) return out;
  for (let i = 0; i < arr.length; i++) {
    out[i] = (arr[i] - mn) / span;
  }
  return out;
}

// Bilinear resize for Float64Array grayscale images
export function resizeGray(src, srcW, srcH, dstW, dstH) {
  if (srcW === dstW && srcH === dstH) return Float64Array.from(src);
  const dst = new Float64Array(dstW * dstH);
  const scaleX = srcW / dstW;
  const scaleY = srcH / dstH;
  for (let y = 0; y < dstH; y++) {
    const sy = Math.min(Math.max((y + 0.5) * scaleY - 0.5, 0), srcH - 1);
    const y0 = Math.floor(sy);
    const y1 = Math.min(y0 + 1, srcH - 1);
    const fy = sy - y0;
    const row0 = y0 * srcW;
    const row1 = y1 * srcW;
    const dRow = y * dstW;
    for (let x = 0; x < dstW; x++) {
      const sx = Math.min(Math.max((x + 0.5) * scaleX - 0.5, 0), srcW - 1);
      const x0 = Math.floor(sx);
      const x1 = Math.min(x0 + 1, srcW - 1);
      const fx = sx - x0;
      const top = src[row0 + x0] * (1 - fx) + src[row0 + x1] * fx;
      const bot = src[row1 + x0] * (1 - fx) + src[row1 + x1] * fx;
      dst[dRow + x] = top * (1 - fy) + bot * fy;
    }
  }
  return dst;
}

// Matches addSquarePadding.m (pads to target square padSize, centered)
export function addSquarePadding(arr, W, H, padSize) {
  const out = new Float64Array(padSize * padSize);
  const padTop = Math.floor((padSize - H) / 2);
  const padLeft = Math.floor((padSize - W) / 2);
  for (let r = 0; r < H; r++) {
    const srcOff = r * W;
    const dstOff = (padTop + r) * padSize + padLeft;
    for (let c = 0; c < W; c++) {
      out[dstOff + c] = arr[srcOff + c];
    }
  }
  return { padded: out, padTop, padLeft };
}

export function cropFromSquare(padded, padSize, padTop, padLeft, W, H) {
  const out = new Float64Array(W * H);
  for (let r = 0; r < H; r++) {
    const srcOff = (padTop + r) * padSize + padLeft;
    const dstOff = r * W;
    for (let c = 0; c < W; c++) {
      out[dstOff + c] = padded[srcOff + c];
    }
  }
  return out;
}

// --- Fast Radix-2 1D & 2D FFT ---

function fft1d(re, im, invert) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  const sign = invert ? 1 : -1;
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (sign * 2 * Math.PI) / len;
    const wlenRe = Math.cos(ang);
    const wlenIm = Math.sin(ang);
    const half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let wRe = 1, wIm = 0;
      for (let j = 0; j < half; j++) {
        const uRe = re[i + j], uIm = im[i + j];
        const vRe = re[i + j + half] * wRe - im[i + j + half] * wIm;
        const vIm = re[i + j + half] * wIm + im[i + j + half] * wRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe;
        im[i + j + half] = uIm - vIm;
        const nextWRe = wRe * wlenRe - wIm * wlenIm;
        wIm = wRe * wlenIm + wIm * wlenRe;
        wRe = nextWRe;
      }
    }
  }
  if (invert) {
    const invN = 1 / n;
    for (let i = 0; i < n; i++) {
      re[i] *= invN;
      im[i] *= invN;
    }
  }
}

export function fft2d(re, im, N, invert = false) {
  const rowRe = new Float64Array(N);
  const rowIm = new Float64Array(N);
  for (let r = 0; r < N; r++) {
    const off = r * N;
    for (let c = 0; c < N; c++) {
      rowRe[c] = re[off + c];
      rowIm[c] = im[off + c];
    }
    fft1d(rowRe, rowIm, invert);
    for (let c = 0; c < N; c++) {
      re[off + c] = rowRe[c];
      im[off + c] = rowIm[c];
    }
  }
  const colRe = new Float64Array(N);
  const colIm = new Float64Array(N);
  for (let c = 0; c < N; c++) {
    for (let r = 0; r < N; r++) {
      colRe[r] = re[r * N + c];
      colIm[r] = im[r * N + c];
    }
    fft1d(colRe, colIm, invert);
    for (let r = 0; r < N; r++) {
      re[r * N + c] = colRe[r];
      im[r * N + c] = colIm[r];
    }
  }
}

export function fftshift2d(arr, N) {
  const out = new Float64Array(N * N);
  const half = N >> 1;
  for (let r = 0; r < N; r++) {
    const nr = (r + half) % N;
    const srcOff = r * N;
    const dstOff = nr * N;
    for (let c = 0; c < N; c++) {
      out[dstOff + ((c + half) % N)] = arr[srcOff + c];
    }
  }
  return out;
}

// --- Exact port of polarDistFun.m, createLowPassFilter.m, raisedCos.m, createBandPassFilters.m ---

export function polarDistFun(N) {
  const radDist = new Float64Array(N * N);
  const half = N / 2;
  for (let r = 0; r < N; r++) {
    const y = -half + (r * (N - 1)) / (N - 1); // linspace(-N/2, N/2-1, N)
    const rowOff = r * N;
    for (let c = 0; c < N; c++) {
      const x = -half + c;
      radDist[rowOff + c] = Math.hypot(x, y);
    }
  }
  return radDist;
}

function createLowPassFilterLog(radDist, edgeLog, halfPeriodLog) {
  const out = new Float64Array(radDist.length);
  for (let i = 0; i < radDist.length; i++) {
    const r = radDist[i];
    if (r <= 0) {
      out[i] = 1;
      continue;
    }
    const lr = Math.log(r);
    if (lr < edgeLog) out[i] = 1;
    else if (lr > edgeLog + halfPeriodLog) out[i] = 0;
    else out[i] = 0.5 * (1 + Math.cos(Math.PI * ((lr - edgeLog) / halfPeriodLog)));
  }
  return out;
}

function raisedCosLog(radDist, ctr, cut) {
  const out = new Float64Array(radDist.length);
  const logCtr = Math.log(ctr);
  const logCut = Math.log(cut);
  const upper = (ctr * ctr) / cut;
  for (let i = 0; i < radDist.length; i++) {
    const r = radDist[i];
    if (r < cut || r > upper || r <= 0) {
      out[i] = 0;
    } else {
      out[i] = 0.5 * (1 + Math.cos(Math.PI * ((Math.log(r) - logCtr) / (logCut - logCtr))));
    }
  }
  return out;
}

export function createBandPassFilters(radDist, N, nFreqs = 5) {
  const highPassFreq = N / 2;
  const lowPassFreq = highPassFreq / Math.pow(2, nFreqs - 1);
  const filtSteps = [];
  for (let k = 0; k < nFreqs; k++) {
    const t = k / (nFreqs - 1);
    filtSteps.push(Math.pow(10, Math.log10(lowPassFreq) * (1 - t) + Math.log10(highPassFreq) * t));
  }

  // Low-pass filter with DC removed (matches createBandPassFilters.m)
  const lpFilter = createLowPassFilterLog(
    radDist,
    Math.log(filtSteps[0]),
    Math.log(filtSteps[1] / filtSteps[0])
  );
  const half = N >> 1;
  lpFilter[half * N + half] = 0; // Remove DC component

  // High-pass filter
  const hpBase = createLowPassFilterLog(
    radDist,
    Math.log(filtSteps[nFreqs - 2]),
    Math.log(filtSteps[nFreqs - 1] / filtSteps[nFreqs - 2])
  );
  const hpFilter = new Float64Array(hpBase.length);
  for (let i = 0; i < hpBase.length; i++) hpFilter[i] = 1 - hpBase[i];

  // Middle raised-cosine log bandpass filters
  const sfFilts = [lpFilter];
  for (let k = 0; k < nFreqs - 2; k++) {
    sfFilts.push(raisedCosLog(radDist, filtSteps[k + 1], filtSteps[k]));
  }
  sfFilts.push(hpFilter);

  // Pre-ifftshift each filter so it multiplies directly against unshifted fft2 output
  const sfFiltsUnshifted = sfFilts.map((f) => fftshift2d(f, N));

  return { sfFilts, sfFiltsUnshifted, filtSteps };
}

// Applies an unshifted frequency-domain filter to an already-computed FFT
export function applyFilterFromFFT(fftRe, fftIm, filterUnshifted, N) {
  const re = new Float64Array(N * N);
  const im = new Float64Array(N * N);
  for (let i = 0; i < re.length; i++) {
    const h = filterUnshifted[i];
    re[i] = fftRe[i] * h;
    im[i] = fftIm[i] * h;
  }
  fft2d(re, im, N, true);
  return re; // Real part
}

export function meanOf(arr) {
  let s = 0;
  for (let i = 0; i < arr.length; i++) s += arr[i];
  return s / arr.length;
}

// Fast FFT-based shift-invariant normalized 2D cross-correlation within +/- maxShiftFrac
export function peakNormXCorr(A, B, W, H, maxShiftFrac = 0.25) {
  const n = W * H;
  const muA = meanOf(A);
  const muB = meanOf(B);

  let energyA = 0, energyB = 0;
  for (let i = 0; i < n; i++) {
    const da = A[i] - muA;
    const db = B[i] - muB;
    energyA += da * da;
    energyB += db * db;
  }
  const denom = Math.sqrt(energyA * energyB);
  if (denom < 1e-12) return { peakR: 0, bestShift: [0, 0] };

  const fftN = nextPow2(Math.max(W, H) * 2);
  const aRe = new Float64Array(fftN * fftN);
  const aIm = new Float64Array(fftN * fftN);
  const bRe = new Float64Array(fftN * fftN);
  const bIm = new Float64Array(fftN * fftN);

  for (let r = 0; r < H; r++) {
    const srcOff = r * W;
    const dstOff = r * fftN;
    for (let c = 0; c < W; c++) {
      aRe[dstOff + c] = A[srcOff + c] - muA;
      bRe[dstOff + c] = B[srcOff + c] - muB;
    }
  }

  fft2d(aRe, aIm, fftN, false);
  fft2d(bRe, bIm, fftN, false);

  // Cross-correlation: IFFT(FFT(A) * conj(FFT(B)))
  for (let i = 0; i < aRe.length; i++) {
    const ar = aRe[i], ai = aIm[i];
    const br = bRe[i], bi = -bIm[i];
    aRe[i] = ar * br - ai * bi;
    aIm[i] = ar * bi + ai * br;
  }
  fft2d(aRe, aIm, fftN, true);

  const maxDY = Math.max(1, Math.round(H * maxShiftFrac));
  const maxDX = Math.max(1, Math.round(W * maxShiftFrac));

  let peakR = -Infinity;
  let bestDY = 0, bestDX = 0;

  for (let dy = -maxDY; dy <= maxDY; dy++) {
    const rr = (dy + fftN) % fftN;
    const rowOff = rr * fftN;
    for (let dx = -maxDX; dx <= maxDX; dx++) {
      const cc = (dx + fftN) % fftN;
      const val = aRe[rowOff + cc] / denom;
      if (val > peakR) {
        peakR = val;
        bestDY = dy;
        bestDX = dx;
      }
    }
  }

  return {
    peakR: Math.max(-1, Math.min(1, peakR)),
    bestShift: [bestDY, bestDX],
  };
}

// Bilinear semantic overlap RGB (matches generateReport.m)
export function makeOverlapRGB(I1, I2, W, H) {
  const out = new Uint8ClampedArray(W * H * 4);
  const { bothWhite, bothDark, only1Dark, only2Dark } = OVERLAP_COLORS;
  for (let i = 0, j = 0; i < W * H; i++, j += 4) {
    const a = I1[i];
    const b = I2[i];
    const w11 = a * b;
    const w00 = (1 - a) * (1 - b);
    const w01 = (1 - a) * b;
    const w10 = a * (1 - b);
    out[j]     = Math.round(Math.min(1, Math.max(0, w11 * bothWhite[0] + w00 * bothDark[0] + w01 * only1Dark[0] + w10 * only2Dark[0])) * 255);
    out[j + 1] = Math.round(Math.min(1, Math.max(0, w11 * bothWhite[1] + w00 * bothDark[1] + w01 * only1Dark[1] + w10 * only2Dark[1])) * 255);
    out[j + 2] = Math.round(Math.min(1, Math.max(0, w11 * bothWhite[2] + w00 * bothDark[2] + w01 * only1Dark[2] + w10 * only2Dark[2])) * 255);
    out[j + 3] = 255;
  }
  return out;
}

// Box-Muller standard normal random
function randn() {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

function makeGaussianNoiseFFT(padSize) {
  const re = new Float64Array(padSize * padSize);
  const im = new Float64Array(padSize * padSize);
  for (let i = 0; i < re.length; i++) re[i] = randn();
  fft2d(re, im, padSize, false);
  return { re, im };
}

function stdOf(arr) {
  const mu = meanOf(arr);
  let s = 0;
  for (let i = 0; i < arr.length; i++) {
    const d = arr[i] - mu;
    s += d * d;
  }
  return Math.sqrt(s / Math.max(1, arr.length - 1));
}

// Main comparison entry point (mirrors compareImages.m)
export function compareImagesJS(lum1, lum2, opts = {}) {
  const nFreqs = opts.nFreqs ?? 5;
  const maxShiftFrac = opts.maxShiftFrac ?? 0.25;
  const maxWorkDim = opts.maxWorkDim ?? 192;

  let targetW = Math.min(lum1.W, lum2.W);
  let targetH = Math.min(lum1.H, lum2.H);
  const maxSide = Math.max(targetW, targetH);
  if (maxSide > maxWorkDim) {
    const scale = maxWorkDim / maxSide;
    targetW = Math.max(16, Math.round(targetW * scale));
    targetH = Math.max(16, Math.round(targetH * scale));
  }

  const I1 = normImRange(resizeGray(lum1.data, lum1.W, lum1.H, targetW, targetH));
  const I2 = normImRange(resizeGray(lum2.data, lum2.W, lum2.H, targetW, targetH));

  const globalXC = peakNormXCorr(I1, I2, targetW, targetH, maxShiftFrac);

  // Pad mean-centered images to power-of-2 square for exact fast 2D FFT
  const padSize = nextPow2(Math.max(targetW, targetH));
  const mu1 = meanOf(I1), mu2 = meanOf(I2);
  const zm1 = new Float64Array(I1.length);
  const zm2 = new Float64Array(I2.length);
  for (let i = 0; i < I1.length; i++) {
    zm1[i] = I1[i] - mu1;
    zm2[i] = I2[i] - mu2;
  }

  const { padded: p1, padTop, padLeft } = addSquarePadding(zm1, targetW, targetH, padSize);
  const { padded: p2 } = addSquarePadding(zm2, targetW, targetH, padSize);

  const fft1Re = Float64Array.from(p1), fft1Im = new Float64Array(padSize * padSize);
  const fft2Re = Float64Array.from(p2), fft2Im = new Float64Array(padSize * padSize);
  fft2d(fft1Re, fft1Im, padSize, false);
  fft2d(fft2Re, fft2Im, padSize, false);

  const radDist = polarDistFun(padSize);
  const { sfFiltsUnshifted, filtSteps } = createBandPassFilters(radDist, padSize, nFreqs);

  const B1_bands = [];
  const bandResults = [];

  for (let k = 0; k < nFreqs; k++) {
    const b1Full = applyFilterFromFFT(fft1Re, fft1Im, sfFiltsUnshifted[k], padSize);
    const b2Full = applyFilterFromFFT(fft2Re, fft2Im, sfFiltsUnshifted[k], padSize);
    const B1 = cropFromSquare(b1Full, padSize, padTop, padLeft, targetW, targetH);
    const B2 = cropFromSquare(b2Full, padSize, padTop, padLeft, targetW, targetH);
    B1_bands.push(B1);

    const xc = peakNormXCorr(B1, B2, targetW, targetH, maxShiftFrac);
    const label =
      k === 0 ? `Low-pass (<=${filtSteps[k].toFixed(1)} cpi)` :
      k === nFreqs - 1 ? `High-pass (>=${filtSteps[k].toFixed(1)} cpi)` :
      `Band ${k + 1} (${filtSteps[k].toFixed(1)} cpi)`;

    bandResults.push({
      label,
      centerFreq: filtSteps[k],
      peakXCorr: Math.max(0, xc.peakR),
    });
  }

  return {
    I1, I2,
    W: targetW,
    H: targetH,
    origSizes: [[lum1.W, lum1.H], [lum2.W, lum2.H]],
    peakXCorr: Math.max(0, globalXC.peakR),
    bestShift: globalXC.bestShift,
    bandResults,
    // Precomputed state for fast n=100 controls
    _ctx: {
      padSize, padTop, padLeft, sfFiltsUnshifted, B1_bands, nFreqs, maxShiftFrac,
    },
  };
}

// Asynchronous chunked dual-control runner (mirrors runControls.m, n=100)
export async function runControlsJS(res, nIter = 100, onProgress = null) {
  const { I1, W, H, _ctx } = res;
  const { padSize, padTop, padLeft, sfFiltsUnshifted, B1_bands, nFreqs, maxShiftFrac } = _ctx;

  const lpMask = new Float64Array(padSize * padSize);
  for (let i = 0; i < lpMask.length; i++) {
    lpMask[i] = sfFiltsUnshifted[0][i] + sfFiltsUnshifted[1][i];
  }
  const hpMask = sfFiltsUnshifted[nFreqs - 1];

  const matchWhole = new Float64Array(nIter);
  const nonMatchWhole = new Float64Array(nIter);
  const matchBands = Array.from({ length: nFreqs }, () => new Float64Array(nIter));
  const nonMatchBands = Array.from({ length: nFreqs }, () => new Float64Array(nIter));

  let matchExample = null;
  let nonMatchExample = null;

  const evalControl = (Ictrl) => {
    const whole = Math.max(0, peakNormXCorr(I1, Ictrl, W, H, maxShiftFrac).peakR);
    const mu = meanOf(Ictrl);
    const zm = new Float64Array(Ictrl.length);
    for (let i = 0; i < Ictrl.length; i++) zm[i] = Ictrl[i] - mu;
    const { padded } = addSquarePadding(zm, W, H, padSize);
    const fRe = Float64Array.from(padded), fIm = new Float64Array(padSize * padSize);
    fft2d(fRe, fIm, padSize, false);
    const bands = new Float64Array(nFreqs);
    for (let k = 0; k < nFreqs; k++) {
      const bFull = applyFilterFromFFT(fRe, fIm, sfFiltsUnshifted[k], padSize);
      const B2 = cropFromSquare(bFull, padSize, padTop, padLeft, W, H);
      bands[k] = Math.max(0, peakNormXCorr(B1_bands[k], B2, W, H, maxShiftFrac).peakR);
    }
    return { whole, bands };
  };

  const chunkSize = 5;
  for (let i = 0; i < nIter; i++) {
    // Control 1: Match (ROI 1 ^ gamma + high-pass noise)
    const gammaVal = 0.65 + 0.9 * Math.random();
    const hpWeight = 0.08 + 0.14 * Math.random();
    const n1FFT = makeGaussianNoiseFFT(padSize);
    const hpFull = applyFilterFromFFT(n1FFT.re, n1FFT.im, hpMask, padSize);
    const hpCrop = cropFromSquare(hpFull, padSize, padTop, padLeft, W, H);
    const hpSD = Math.max(stdOf(hpCrop), 1e-12);
    const rawMatch = new Float64Array(W * H);
    for (let p = 0; p < rawMatch.length; p++) {
      rawMatch[p] = Math.pow(Math.max(0, I1[p]), gammaVal) + (hpCrop[p] / hpSD) * hpWeight;
    }
    const imMatch = normImRange(rawMatch);
    const mRes = evalControl(imMatch);
    matchWhole[i] = mRes.whole;
    for (let k = 0; k < nFreqs; k++) matchBands[k][i] = mRes.bands[k];

    // Control 2: Non-Match (LP random blobs + high-pass noise)
    const n2FFT = makeGaussianNoiseFFT(padSize);
    const lpFull = applyFilterFromFFT(n2FFT.re, n2FFT.im, lpMask, padSize);
    const lpCrop = normImRange(cropFromSquare(lpFull, padSize, padTop, padLeft, W, H));

    const n3FFT = makeGaussianNoiseFFT(padSize);
    const hpFull2 = applyFilterFromFFT(n3FFT.re, n3FFT.im, hpMask, padSize);
    const hpCrop2 = cropFromSquare(hpFull2, padSize, padTop, padLeft, W, H);
    const hpSD2 = Math.max(stdOf(hpCrop2), 1e-12);
    const hpWeight2 = 0.08 + 0.14 * Math.random();
    const rawNon = new Float64Array(W * H);
    for (let p = 0; p < rawNon.length; p++) {
      rawNon[p] = lpCrop[p] + (hpCrop2[p] / hpSD2) * hpWeight2;
    }
    const imNonMatch = normImRange(rawNon);
    const nRes = evalControl(imNonMatch);
    nonMatchWhole[i] = nRes.whole;
    for (let k = 0; k < nFreqs; k++) nonMatchBands[k][i] = nRes.bands[k];

    if (i === 0) {
      matchExample = imMatch;
      nonMatchExample = imNonMatch;
    }

    if ((i + 1) % chunkSize === 0 || i === nIter - 1) {
      if (onProgress) onProgress((i + 1) / nIter);
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  return {
    N: nIter,
    match: {
      wholeMean: meanOf(matchWhole),
      wholeSD: stdOf(matchWhole),
      bandMean: matchBands.map(meanOf),
      bandSD: matchBands.map(stdOf),
      example: matchExample,
    },
    nonMatch: {
      wholeMean: meanOf(nonMatchWhole),
      wholeSD: stdOf(nonMatchWhole),
      bandMean: nonMatchBands.map(meanOf),
      bandSD: nonMatchBands.map(stdOf),
      example: nonMatchExample,
    },
  };
}

// =========================================================================
// ADVANCED: Orientation x Spatial-Frequency Sub-Band Analysis
// Exact port of orientationAnalysis.m, bipolarRaisedCos.m, compareImagesAdvanced.m
// =========================================================================

export const ORIENTATIONS_DEG = [0, 45, 90, 135];

export const WEIGHT_PRESETS = {
  info: {
    label: 'Information-Weighted (Auto)',
    desc: 'Automatically weights each Ori × SF cell by control discriminability d′ × energy surprisal √(−log₂ p)',
    isAutoInfo: true,
    wholeWeight: 0.0,
    sfWeights: [0.20, 0.20, 0.20, 0.20, 0.20],
  },
  structure: {
    label: 'Structure-Weighted',
    desc: 'Emphasizes mid-SF contour/shape bands (25% whole + 75% Ori-SF)',
    wholeWeight: 0.25,
    sfWeights: [0.10, 0.25, 0.35, 0.22, 0.08],
  },
  midFocus: {
    label: 'Mid-SF Shape Focus',
    desc: 'Strongly de-weights coarse blot envelope & high-SF noise (15% whole + 85% Ori-SF)',
    wholeWeight: 0.15,
    sfWeights: [0.05, 0.25, 0.45, 0.20, 0.05],
  },
  uniform: {
    label: 'Equal SF Bands',
    desc: 'Equal weight across all 5 SF bands (25% whole + 75% Ori-SF)',
    wholeWeight: 0.25,
    sfWeights: [0.20, 0.20, 0.20, 0.20, 0.20],
  },
};

function wrapDeg180(deg) {
  let d = ((deg + 180) % 360 + 360) % 360 - 180;
  return d;
}

// Matches polarDistFun.m: returns both angDist (deg) and radDist
export function polarDistAndAngFun(N) {
  const radDist = new Float64Array(N * N);
  const angDist = new Float64Array(N * N);
  const half = N / 2;
  for (let r = 0; r < N; r++) {
    const y = -half + r;
    const rowOff = r * N;
    for (let c = 0; c < N; c++) {
      const x = -half + c;
      radDist[rowOff + c] = Math.hypot(x, y);
      angDist[rowOff + c] = (Math.atan2(-y, x) * 180) / Math.PI;
    }
  }
  return { angDist, radDist };
}

// Exact port of bipolarRaisedCos.m ('linear' mode)
export function bipolarRaisedCosLinear(angDist, ctr, cut) {
  const out = new Float64Array(angDist.length);
  const bw = Math.abs(cut - ctr);
  for (let i = 0; i < angDist.length; i++) {
    const d1 = wrapDeg180(angDist[i] - ctr);
    const h1 = Math.abs(d1) <= bw ? 0.5 * (1 + Math.cos((Math.PI * d1) / (cut - ctr))) : 0;
    const d2 = wrapDeg180(angDist[i] - (ctr + 180));
    const h2 = Math.abs(d2) <= bw ? 0.5 * (1 + Math.cos((Math.PI * d2) / (cut - ctr))) : 0;
    out[i] = h1 + h2;
  }
  return out;
}

// Single-lobe analytic version of bipolarRaisedCos -> IFFT gives complex quadrature signal
// whose magnitude |Z| = hypot(Re, Im) is the phase-invariant V1 complex-cell energy envelope
function analyticRaisedCosLinear(angDist, ctr, cut) {
  const out = new Float64Array(angDist.length);
  const bw = Math.abs(cut - ctr);
  for (let i = 0; i < angDist.length; i++) {
    const d1 = wrapDeg180(angDist[i] - ctr);
    out[i] = Math.abs(d1) <= bw ? (1 + Math.cos((Math.PI * d1) / (cut - ctr))) : 0;
  }
  return out;
}

function applyAnalyticEnergyFromFFT(fftRe, fftIm, filterUnshifted, N, padTop, padLeft, W, H) {
  const re = new Float64Array(N * N);
  const im = new Float64Array(N * N);
  for (let i = 0; i < re.length; i++) {
    const h = filterUnshifted[i];
    re[i] = fftRe[i] * h;
    im[i] = fftIm[i] * h;
  }
  fft2d(re, im, N, true);

  const env = new Float64Array(W * H);
  for (let r = 0; r < H; r++) {
    const srcOff = (padTop + r) * N + padLeft;
    const dstOff = r * W;
    for (let c = 0; c < W; c++) {
      env[dstOff + c] = Math.hypot(re[srcOff + c], im[srcOff + c]);
    }
  }
  return env;
}

// Simulates realistic small human ROI crop/aspect jitter (+/- up to maxFrac per edge)
function applyRandomCropJitter(I, W, H, maxFrac = 0.04) {
  const dxL = Math.random() * maxFrac * W;
  const dxR = Math.random() * maxFrac * W;
  const dyT = Math.random() * maxFrac * H;
  const dyB = Math.random() * maxFrac * H;
  const x0 = Math.floor(dxL);
  const y0 = Math.floor(dyT);
  const cw = Math.max(8, Math.round(W - dxL - dxR));
  const ch = Math.max(8, Math.round(H - dyT - dyB));
  const crop = new Float64Array(cw * ch);
  for (let r = 0; r < ch; r++) {
    const sr = Math.min(H - 1, y0 + r) * W;
    const dr = r * cw;
    for (let c = 0; c < cw; c++) {
      crop[dr + c] = I[sr + Math.min(W - 1, x0 + c)];
    }
  }
  return resizeGray(crop, cw, ch, W, H);
}

export function computeBandWeightedScore(wholeScore, sfOriWeighted, presetKey = 'structure') {
  const preset = WEIGHT_PRESETS[presetKey] || WEIGHT_PRESETS.structure;
  const w = preset.sfWeights;
  const n = sfOriWeighted.length;
  let oriSFScore = 0;
  let wSum = 0;
  for (let s = 0; s < n; s++) {
    const ws = s < w.length ? w[s] : 1 / n;
    oriSFScore += ws * sfOriWeighted[s];
    wSum += ws;
  }
  if (wSum > 0) oriSFScore /= wSum;
  const weightedOverall = preset.wholeWeight * wholeScore + (1 - preset.wholeWeight) * oriSFScore;
  return { oriSFScore, weightedOverall };
}

// Compute 4x5 automated information-theoretic weights: d'(o,s) * sqrt(-log2(p(o,s)))
export function computeInfoWeightMatrix(advRes, advCtrl) {
  const nOris = advRes.orientations.length;
  const nSFs = advRes.bandResults.length;
  const pMean = advRes.subBandProb; // [nOris][nSFs]
  const rawW = Array.from({ length: nOris }, () => new Float64Array(nSFs));
  const dPrimeMat = Array.from({ length: nOris }, () => new Float64Array(nSFs));
  let totalW = 0;

  for (let o = 0; o < nOris; o++) {
    for (let s = 0; s < nSFs; s++) {
      const mVals = advCtrl.matchSamples.map((smp) => smp.mat[o][s]);
      const nVals = advCtrl.nonMatchSamples.map((smp) => smp.mat[o][s]);
      const muM = meanOf(mVals);
      const sdM = stdOf(mVals);
      const muN = meanOf(nVals);
      const sdN = stdOf(nVals);

      // Capped Fisher d' with small variance floor (0.05^2) to prevent zero-SD blowup
      const pooledSD = Math.sqrt(0.5 * (sdM * sdM + sdN * sdN) + 0.0025);
      const dp = Math.max(0, (muM - muN) / pooledSD);
      dPrimeMat[o][s] = dp;

      // Energy surprisal: de-weights dominant generic low-SF cardinal bands
      const p = Math.max(pMean[o][s], 1e-4);
      const surprisal = Math.sqrt(-Math.log2(p));
      const w = dp * surprisal;
      rawW[o][s] = w;
      totalW += w;
    }
  }

  const normW = Array.from({ length: nOris }, () => new Float64Array(nSFs));
  const fallback = 1 / (nOris * nSFs);
  for (let o = 0; o < nOris; o++) {
    for (let s = 0; s < nSFs; s++) {
      normW[o][s] = totalW > 1e-12 ? rawW[o][s] / totalW : fallback;
    }
  }

  // Marginal SF weights (sum across orientations) for table display
  const sfMarginalWeights = new Float64Array(nSFs);
  for (let s = 0; s < nSFs; s++) {
    let acc = 0;
    for (let o = 0; o < nOris; o++) acc += normW[o][s];
    sfMarginalWeights[s] = acc;
  }

  return { weightMatrix: normW, dPrimeMat, sfMarginalWeights };
}

export function scoreMatrixWithWeights(mat, weightMatrix) {
  let acc = 0;
  for (let o = 0; o < mat.length; o++) {
    for (let s = 0; s < mat[o].length; s++) {
      acc += weightMatrix[o][s] * mat[o][s];
    }
  }
  return acc;
}

export function compareImagesAdvancedJS(lum1, lum2, opts = {}) {
  const nFreqs = opts.nFreqs ?? 5;
  const maxShiftFrac = opts.maxShiftFrac ?? 0.25;
  const maxWorkDim = opts.maxWorkDim ?? 160;

  const base = compareImagesJS(lum1, lum2, { nFreqs, maxShiftFrac, maxWorkDim });
  const { I1, I2, W, H, _ctx } = base;
  const { padSize, padTop, padLeft, sfFiltsUnshifted } = _ctx;

  const { angDist } = polarDistAndAngFun(padSize);
  const oriBW = 45;
  const nOris = ORIENTATIONS_DEG.length;

  // Analytic (single-lobe) Orientation x SF filters -> phase-invariant quadrature energy
  const subFiltsUnshifted = [];
  const oriFiltsUnshifted = ORIENTATIONS_DEG.map((deg) => {
    const ctr = deg - 90;
    const f = analyticRaisedCosLinear(angDist, ctr, ctr - oriBW);
    return fftshift2d(f, padSize);
  });

  for (let o = 0; o < nOris; o++) {
    const row = [];
    for (let s = 0; s < nFreqs; s++) {
      const prod = new Float64Array(padSize * padSize);
      const sfF = sfFiltsUnshifted[s];
      const oF = oriFiltsUnshifted[o];
      for (let i = 0; i < prod.length; i++) prod[i] = sfF[i] * oF[i];
      row.push(prod);
    }
    subFiltsUnshifted.push(row);
  }

  const mu1 = meanOf(I1), mu2 = meanOf(I2);
  const zm1 = new Float64Array(I1.length), zm2 = new Float64Array(I2.length);
  for (let i = 0; i < I1.length; i++) { zm1[i] = I1[i] - mu1; zm2[i] = I2[i] - mu2; }
  const p1 = addSquarePadding(zm1, W, H, padSize).padded;
  const p2 = addSquarePadding(zm2, W, H, padSize).padded;
  const f1Re = Float64Array.from(p1), f1Im = new Float64Array(padSize * padSize);
  const f2Re = Float64Array.from(p2), f2Im = new Float64Array(padSize * padSize);
  fft2d(f1Re, f1Im, padSize, false);
  fft2d(f2Re, f2Im, padSize, false);

  const B1_sub = Array.from({ length: nOris }, () => new Array(nFreqs));
  const B1_energy = Array.from({ length: nOris }, () => new Float64Array(nFreqs));
  const B2_energy = Array.from({ length: nOris }, () => new Float64Array(nFreqs));
  const oriSFMatrix = Array.from({ length: nOris }, () => new Float64Array(nFreqs));
  const oriEnergy = Array.from({ length: nOris }, () => new Float64Array(nFreqs));

  let totalE1 = 0, totalE2 = 0;
  for (let o = 0; o < nOris; o++) {
    for (let s = 0; s < nFreqs; s++) {
      const filt = subFiltsUnshifted[o][s];
      const env1 = applyAnalyticEnergyFromFFT(f1Re, f1Im, filt, padSize, padTop, padLeft, W, H);
      const env2 = applyAnalyticEnergyFromFFT(f2Re, f2Im, filt, padSize, padTop, padLeft, W, H);
      B1_sub[o][s] = env1;

      let e1 = 0, e2 = 0;
      for (let i = 0; i < env1.length; i++) { e1 += env1[i] * env1[i]; e2 += env2[i] * env2[i]; }
      B1_energy[o][s] = e1;
      B2_energy[o][s] = e2;
      totalE1 += e1;
      totalE2 += e2;
      oriEnergy[o][s] = e1 + e2;
      oriSFMatrix[o][s] = Math.max(0, peakNormXCorr(env1, env2, W, H, maxShiftFrac).peakR);
    }
  }

  // Information-theoretic stimulus uniqueness: Shannon entropy of Ori x SF energy distribution
  const subBandProb = Array.from({ length: nOris }, () => new Float64Array(nFreqs));
  let shannonBits = 0;
  const nTotalBands = nOris * nFreqs;
  for (let o = 0; o < nOris; o++) {
    for (let s = 0; s < nFreqs; s++) {
      const pA = totalE1 > 1e-12 ? B1_energy[o][s] / totalE1 : 1 / nTotalBands;
      const pB = totalE2 > 1e-12 ? B2_energy[o][s] / totalE2 : 1 / nTotalBands;
      const p = 0.5 * (pA + pB);
      subBandProb[o][s] = p;
      if (p > 1e-12) shannonBits -= p * Math.log2(p);
    }
  }
  const uniquenessNorm = shannonBits / Math.log2(nTotalBands); // [0, 1]
  const effectiveBands = Math.pow(2, shannonBits);             // [1, 20]

  // Energy-weighted orientation average within each SF band (for preset modes)
  const sfOriWeighted = new Float64Array(nFreqs);
  for (let s = 0; s < nFreqs; s++) {
    let eSum = 0;
    for (let o = 0; o < nOris; o++) eSum += oriEnergy[o][s];
    let acc = 0;
    for (let o = 0; o < nOris; o++) {
      const wO = eSum > 1e-12 ? oriEnergy[o][s] / eSum : 1 / nOris;
      acc += wO * oriSFMatrix[o][s];
    }
    sfOriWeighted[s] = acc;
  }

  const { oriSFScore, weightedOverall } = computeBandWeightedScore(base.peakXCorr, sfOriWeighted, 'structure');

  return {
    ...base,
    orientations: ORIENTATIONS_DEG,
    oriSFMatrix,
    sfOriWeighted,
    subBandProb,
    shannonBits,
    uniquenessNorm,
    effectiveBands,
    oriSFScore,
    weightedOverall,
    _advCtx: {
      subFiltsUnshifted,
      B1_sub,
      B1_energy,
      nOris,
    },
  };
}

export async function runAdvancedControlsJS(advRes, nIter = 50, onProgress = null) {
  const { I1, W, H, _ctx, _advCtx } = advRes;
  const { padSize, padTop, padLeft, sfFiltsUnshifted, nFreqs, maxShiftFrac } = _ctx;
  const { subFiltsUnshifted, B1_sub, B1_energy, nOris } = _advCtx;

  const lpMask = new Float64Array(padSize * padSize);
  for (let i = 0; i < lpMask.length; i++) {
    lpMask[i] = sfFiltsUnshifted[0][i] + sfFiltsUnshifted[1][i];
  }
  const hpMask = sfFiltsUnshifted[nFreqs - 1];

  const matchSamples = [];
  const nonMatchSamples = [];
  let matchExample = null;
  let nonMatchExample = null;

  const evalAdv = (Ictrl) => {
    const whole = Math.max(0, peakNormXCorr(I1, Ictrl, W, H, maxShiftFrac).peakR);
    const mu = meanOf(Ictrl);
    const zm = new Float64Array(Ictrl.length);
    for (let i = 0; i < Ictrl.length; i++) zm[i] = Ictrl[i] - mu;
    const p = addSquarePadding(zm, W, H, padSize).padded;
    const fRe = Float64Array.from(p), fIm = new Float64Array(padSize * padSize);
    fft2d(fRe, fIm, padSize, false);

    const sfOriW = new Float64Array(nFreqs);
    const mat = Array.from({ length: nOris }, () => new Float64Array(nFreqs));

    for (let s = 0; s < nFreqs; s++) {
      let eSum = 0;
      const eRow = new Float64Array(nOris);
      for (let o = 0; o < nOris; o++) {
        const env2 = applyAnalyticEnergyFromFFT(fRe, fIm, subFiltsUnshifted[o][s], padSize, padTop, padLeft, W, H);
        let e2 = 0;
        for (let i = 0; i < env2.length; i++) e2 += env2[i] * env2[i];
        const eTot = B1_energy[o][s] + e2;
        eRow[o] = eTot;
        eSum += eTot;
        mat[o][s] = Math.max(0, peakNormXCorr(B1_sub[o][s], env2, W, H, maxShiftFrac).peakR);
      }
      let acc = 0;
      for (let o = 0; o < nOris; o++) {
        const wO = eSum > 1e-12 ? eRow[o] / eSum : 1 / nOris;
        acc += wO * mat[o][s];
      }
      sfOriW[s] = acc;
    }

    return { whole, sfOriW, mat };
  };

  for (let i = 0; i < nIter; i++) {
    // Match Control: realistic small crop/scale jitter (+/-4%) + gamma/contrast + HP noise
    const jitteredI1 = applyRandomCropJitter(I1, W, H, 0.04);
    const gammaVal = 0.65 + 0.9 * Math.random();
    const hpWeight = 0.08 + 0.14 * Math.random();
    const n1FFT = makeGaussianNoiseFFT(padSize);
    const hpCrop = cropFromSquare(applyFilterFromFFT(n1FFT.re, n1FFT.im, hpMask, padSize), padSize, padTop, padLeft, W, H);
    const hpSD = Math.max(stdOf(hpCrop), 1e-12);
    const rawM = new Float64Array(W * H);
    for (let p = 0; p < rawM.length; p++) {
      rawM[p] = Math.pow(Math.max(0, jitteredI1[p]), gammaVal) + (hpCrop[p] / hpSD) * hpWeight;
    }
    const imMatch = normImRange(rawM);
    matchSamples.push(evalAdv(imMatch));

    // Non-Match Control
    const n2FFT = makeGaussianNoiseFFT(padSize);
    const lpCrop = normImRange(cropFromSquare(applyFilterFromFFT(n2FFT.re, n2FFT.im, lpMask, padSize), padSize, padTop, padLeft, W, H));
    const n3FFT = makeGaussianNoiseFFT(padSize);
    const hpCrop2 = cropFromSquare(applyFilterFromFFT(n3FFT.re, n3FFT.im, hpMask, padSize), padSize, padTop, padLeft, W, H);
    const hpSD2 = Math.max(stdOf(hpCrop2), 1e-12);
    const hpWeight2 = 0.08 + 0.14 * Math.random();
    const rawN = new Float64Array(W * H);
    for (let p = 0; p < rawN.length; p++) {
      rawN[p] = lpCrop[p] + (hpCrop2[p] / hpSD2) * hpWeight2;
    }
    const imNonMatch = normImRange(rawN);
    nonMatchSamples.push(evalAdv(imNonMatch));

    if (i === 0) {
      matchExample = imMatch;
      nonMatchExample = imNonMatch;
    }

    if ((i + 1) % 2 === 0 || i === nIter - 1) {
      if (onProgress) onProgress((i + 1) / nIter);
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  return {
    N: nIter,
    matchSamples,
    nonMatchSamples,
    matchExample,
    nonMatchExample,
  };
}

export function summarizeAdvancedControls(advRes, advCtrl, presetKey = 'info') {
  const preset = WEIGHT_PRESETS[presetKey] || WEIGHT_PRESETS.info;
  const infoInfo = computeInfoWeightMatrix(advRes, advCtrl);

  const scoreSample = (s) => {
    if (preset.isAutoInfo) {
      const sc = scoreMatrixWithWeights(s.mat, infoInfo.weightMatrix);
      return { oriSFScore: sc, weightedOverall: sc };
    }
    return computeBandWeightedScore(s.whole, s.sfOriW, presetKey);
  };

  const candScored = preset.isAutoInfo
    ? {
        oriSFScore: scoreMatrixWithWeights(advRes.oriSFMatrix, infoInfo.weightMatrix),
        weightedOverall: scoreMatrixWithWeights(advRes.oriSFMatrix, infoInfo.weightMatrix),
      }
    : computeBandWeightedScore(advRes.peakXCorr, advRes.sfOriWeighted, presetKey);

  const summarize = (samples) => {
    const nFreqs = samples[0].sfOriW.length;
    const wholeArr = samples.map((s) => s.whole);
    const scored = samples.map(scoreSample);
    const weightedArr = scored.map((x) => x.weightedOverall);
    const oriSFArr = scored.map((x) => x.oriSFScore);
    const sfMean = [];
    const sfSD = [];
    for (let k = 0; k < nFreqs; k++) {
      const col = samples.map((s) => s.sfOriW[k]);
      sfMean.push(meanOf(col));
      sfSD.push(stdOf(col));
    }
    return {
      wholeMean: meanOf(wholeArr),
      wholeSD: stdOf(wholeArr),
      weightedMean: meanOf(weightedArr),
      weightedSD: stdOf(weightedArr),
      oriSFMean: meanOf(oriSFArr),
      oriSFSD: stdOf(oriSFArr),
      sfMean,
      sfSD,
    };
  };

  return {
    N: advCtrl.N,
    candidate: candScored,
    infoWeights: infoInfo,
    match: summarize(advCtrl.matchSamples),
    nonMatch: summarize(advCtrl.nonMatchSamples),
    matchExample: advCtrl.matchExample,
    nonMatchExample: advCtrl.nonMatchExample,
  };
}

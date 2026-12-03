import {
  imageDataToLuminance,
  compareImagesAdvancedJS,
  runAdvancedControlsJS,
  summarizeAdvancedControls,
  computeBandWeightedScore,
  WEIGHT_PRESETS,
  makeOverlapRGB,
} from './math.js';

// --- DOM Elements ---
const tabSingle = document.getElementById('tabSingle');
const tabDual = document.getElementById('tabDual');
const singleMode = document.getElementById('singleMode');
const dualMode = document.getElementById('dualMode');

const singleFileInput = document.getElementById('singleFileInput');
const btnLoadDefault = document.getElementById('btnLoadDefault');
const btnDrawRoi1 = document.getElementById('btnDrawRoi1');
const btnDrawRoi2 = document.getElementById('btnDrawRoi2');
const btnPan = document.getElementById('btnPan');
const btnZoomIn = document.getElementById('btnZoomIn');
const btnZoomOut = document.getElementById('btnZoomOut');
const btnResetZoom = document.getElementById('btnResetZoom');

const roiCanvas = document.getElementById('roiCanvas');
const roiCtx = roiCanvas.getContext('2d');
const stageHint = document.getElementById('stageHint');
const roiStatus = document.getElementById('roiStatus');

const dualFile1 = document.getElementById('dualFile1');
const dualFile2 = document.getElementById('dualFile2');
const drop1 = document.getElementById('drop1');
const drop2 = document.getElementById('drop2');
const preview1 = document.getElementById('preview1');
const preview2 = document.getElementById('preview2');

const btnRun = document.getElementById('btnRun');
const ctrlCount = document.getElementById('ctrlCount');
const weightPreset = document.getElementById('weightPreset');
const weightExplain = document.getElementById('weightExplain');

const progressWrap = document.getElementById('progressWrap');
const progressFill = document.getElementById('progressFill');
const progressText = document.getElementById('progressText');

const reportSection = document.getElementById('reportSection');
const summaryPills = document.getElementById('summaryPills');
const btnDownloadPng = document.getElementById('btnDownloadPng');
const metricsBody = document.getElementById('metricsBody');

const cvRoi1 = document.getElementById('cvRoi1');
const cvRoi2 = document.getElementById('cvRoi2');
const cvOverlap = document.getElementById('cvOverlap');
const cvWeightedChart = document.getElementById('cvWeightedChart');
const cvHeatmap = document.getElementById('cvHeatmap');
const cvOriSfChart = document.getElementById('cvOriSfChart');

// --- State ---
let mode = 'single';
let tool = 'roi1';
let singleImg = null;
let view = { scale: 1, tx: 0, ty: 0 };
let rois = [null, null];
let drag = null;
let dualImgs = [null, null];
let lastState = null; // { advRes, advCtrl }

// --- Mode & Tool Switching ---
function setMode(next) {
  mode = next;
  tabSingle.classList.toggle('active', mode === 'single');
  tabDual.classList.toggle('active', mode === 'dual');
  singleMode.style.display = mode === 'single' ? '' : 'none';
  dualMode.style.display = mode === 'dual' ? '' : 'none';
  updateRunEnabled();
  if (mode === 'single') resizeStage();
}
tabSingle.addEventListener('click', () => setMode('single'));
tabDual.addEventListener('click', () => setMode('dual'));

function setTool(next) {
  tool = next;
  btnDrawRoi1.classList.toggle('roi1-active', tool === 'roi1');
  btnDrawRoi2.classList.toggle('roi2-active', tool === 'roi2');
  btnPan.classList.toggle('tool-active', tool === 'pan');
  roiCanvas.style.cursor = tool === 'pan' ? 'grab' : 'crosshair';
  stageHint.textContent =
    tool === 'pan'
      ? 'Click & drag to pan. Scroll wheel to zoom.'
      : `Scroll wheel to zoom. Click & drag to draw Region ${tool === 'roi1' ? '1 (blue)' : '2 (orange)'}.`;
}
btnDrawRoi1.addEventListener('click', () => setTool('roi1'));
btnDrawRoi2.addEventListener('click', () => setTool('roi2'));
btnPan.addEventListener('click', () => setTool('pan'));

ctrlCount.addEventListener('change', () => {
  btnRun.textContent = `Run Orientation × SF Analysis (n = ${ctrlCount.value} Controls)`;
});

function updateRunEnabled() {
  if (mode === 'single') {
    const ok = singleImg && rois[0] && rois[1] && rois[0].w >= 4 && rois[0].h >= 4 && rois[1].w >= 4 && rois[1].h >= 4;
    btnRun.disabled = !ok;
    const fmt = (r) => (r ? `${Math.round(r.w)}×${Math.round(r.h)} px` : 'not set');
    roiStatus.textContent = `Region 1: ${fmt(rois[0])} | Region 2: ${fmt(rois[1])}`;
  } else {
    btnRun.disabled = !(dualImgs[0] && dualImgs[1]);
  }
}

// --- Stage Sizing & Pan/Zoom ---
function resizeStage() {
  const rect = roiCanvas.parentElement.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  roiCanvas.width = Math.max(1, Math.round(rect.width * dpr));
  roiCanvas.height = Math.max(1, Math.round(rect.height * dpr));
  roiCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (singleImg && view.scale === 1 && view.tx === 0 && view.ty === 0) fitImageToStage();
  renderStage();
}

function fitImageToStage() {
  if (!singleImg) return;
  const rect = roiCanvas.parentElement.getBoundingClientRect();
  const pad = 16;
  const s = Math.min((rect.width - pad * 2) / singleImg.width, (rect.height - pad * 2) / singleImg.height);
  view.scale = s;
  view.tx = (rect.width - singleImg.width * s) / 2;
  view.ty = (rect.height - singleImg.height * s) / 2;
}

function screenToImage(sx, sy) {
  return { x: (sx - view.tx) / view.scale, y: (sy - view.ty) / view.scale };
}

function zoomAt(factor, cx, cy) {
  if (!singleImg) return;
  const nextScale = Math.min(20, Math.max(0.1, view.scale * factor));
  const ratio = nextScale / view.scale;
  view.tx = cx - (cx - view.tx) * ratio;
  view.ty = cy - (cy - view.ty) * ratio;
  view.scale = nextScale;
  renderStage();
}

btnZoomIn.addEventListener('click', () => {
  const r = roiCanvas.parentElement.getBoundingClientRect();
  zoomAt(1.35, r.width / 2, r.height / 2);
});
btnZoomOut.addEventListener('click', () => {
  const r = roiCanvas.parentElement.getBoundingClientRect();
  zoomAt(1 / 1.35, r.width / 2, r.height / 2);
});
btnResetZoom.addEventListener('click', () => { fitImageToStage(); renderStage(); });

roiCanvas.addEventListener('wheel', (e) => {
  if (!singleImg) return;
  e.preventDefault();
  const r = roiCanvas.getBoundingClientRect();
  zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - r.left, e.clientY - r.top);
}, { passive: false });

roiCanvas.addEventListener('pointerdown', (e) => {
  if (!singleImg) return;
  roiCanvas.setPointerCapture(e.pointerId);
  const r = roiCanvas.getBoundingClientRect();
  const sx = e.clientX - r.left, sy = e.clientY - r.top;

  if (tool === 'pan' || e.button === 1) {
    drag = { kind: 'pan', startX: sx, startY: sy, origTx: view.tx, origTy: view.ty };
    roiCanvas.style.cursor = 'grabbing';
    return;
  }
  const idx = tool === 'roi1' ? 0 : 1;
  const pt = screenToImage(sx, sy);
  const cx = Math.min(Math.max(pt.x, 0), singleImg.width);
  const cy = Math.min(Math.max(pt.y, 0), singleImg.height);
  drag = { kind: 'roi', idx, x0: cx, y0: cy };
  rois[idx] = { x: cx, y: cy, w: 0, h: 0 };
  renderStage();
});

roiCanvas.addEventListener('pointermove', (e) => {
  if (!drag || !singleImg) return;
  const r = roiCanvas.getBoundingClientRect();
  const sx = e.clientX - r.left, sy = e.clientY - r.top;
  if (drag.kind === 'pan') {
    view.tx = drag.origTx + (sx - drag.startX);
    view.ty = drag.origTy + (sy - drag.startY);
    renderStage();
    return;
  }
  const pt = screenToImage(sx, sy);
  const cx = Math.min(Math.max(pt.x, 0), singleImg.width);
  const cy = Math.min(Math.max(pt.y, 0), singleImg.height);
  rois[drag.idx] = {
    x: Math.min(drag.x0, cx),
    y: Math.min(drag.y0, cy),
    w: Math.abs(cx - drag.x0),
    h: Math.abs(cy - drag.y0),
  };
  renderStage();
  updateRunEnabled();
});

roiCanvas.addEventListener('pointerup', () => {
  if (!drag) return;
  const { kind, idx } = drag;
  drag = null;
  if (kind === 'pan') {
    roiCanvas.style.cursor = 'grab';
  } else if (kind === 'roi') {
    if (rois[idx] && (rois[idx].w < 4 || rois[idx].h < 4)) rois[idx] = null;
    else if (idx === 0 && !rois[1]) setTool('roi2');
    updateRunEnabled();
    renderStage();
  }
});

function renderStage() {
  const rect = roiCanvas.parentElement.getBoundingClientRect();
  roiCtx.clearRect(0, 0, rect.width, rect.height);
  if (!singleImg) return;

  roiCtx.save();
  roiCtx.translate(view.tx, view.ty);
  roiCtx.scale(view.scale, view.scale);
  roiCtx.imageSmoothingEnabled = view.scale < 2.5;
  roiCtx.drawImage(singleImg, 0, 0);

  const styles = [
    { stroke: '#0969da', fill: 'rgba(9,105,218,0.16)', label: 'Region 1' },
    { stroke: '#d95f02', fill: 'rgba(217,95,2,0.16)', label: 'Region 2' },
  ];
  rois.forEach((r, i) => {
    if (!r || r.w < 1 || r.h < 1) return;
    const st = styles[i];
    roiCtx.fillStyle = st.fill;
    roiCtx.fillRect(r.x, r.y, r.w, r.h);
    roiCtx.strokeStyle = st.stroke;
    roiCtx.lineWidth = 2 / view.scale;
    roiCtx.strokeRect(r.x, r.y, r.w, r.h);

    const fontPx = Math.max(10, 13 / view.scale);
    roiCtx.font = `bold ${fontPx}px -apple-system, sans-serif`;
    const tagH = fontPx + 6 / view.scale;
    const tagW = roiCtx.measureText(st.label).width + 10 / view.scale;
    const ty = r.y - tagH > 0 ? r.y - tagH : r.y;
    roiCtx.fillStyle = st.stroke;
    roiCtx.fillRect(r.x, ty, tagW, tagH);
    roiCtx.fillStyle = '#fff';
    roiCtx.fillText(st.label, r.x + 5 / view.scale, ty + fontPx + 1 / view.scale);
  });
  roiCtx.restore();
}

function loadSingleImageFromSrc(src) {
  const img = new Image();
  img.onload = () => {
    singleImg = img;
    rois = [null, null];
    setTool('roi1');
    fitImageToStage();
    renderStage();
    updateRunEnabled();
  };
  img.src = src;
}
singleFileInput.addEventListener('change', (e) => {
  const f = e.target.files?.[0];
  if (f) loadSingleImageFromSrc(URL.createObjectURL(f));
});
btnLoadDefault.addEventListener('click', () => loadSingleImageFromSrc('exampleImage.png'));

function setupDualDrop(dropEl, inputEl, previewEl, idx) {
  const handleFile = (file) => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      dualImgs[idx] = img;
      previewEl.src = url;
      previewEl.style.display = 'block';
      updateRunEnabled();
    };
    img.src = url;
  };
  inputEl.addEventListener('change', (e) => handleFile(e.target.files?.[0]));
  dropEl.addEventListener('dragover', (e) => { e.preventDefault(); dropEl.classList.add('dragover'); });
  dropEl.addEventListener('dragleave', () => dropEl.classList.remove('dragover'));
  dropEl.addEventListener('drop', (e) => { e.preventDefault(); dropEl.classList.remove('dragover'); handleFile(e.dataTransfer.files?.[0]); });
}
setupDualDrop(drop1, dualFile1, preview1, 0);
setupDualDrop(drop2, dualFile2, preview2, 1);

function extractImageData(img, crop = null) {
  const c = document.createElement('canvas');
  const sx = crop ? Math.round(crop.x) : 0;
  const sy = crop ? Math.round(crop.y) : 0;
  const sw = crop ? Math.max(4, Math.round(crop.w)) : img.width;
  const sh = crop ? Math.max(4, Math.round(crop.h)) : img.height;
  c.width = sw; c.height = sh;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
  return ctx.getImageData(0, 0, sw, sh);
}

// --- Canvas Drawing ---
function drawGrayToCanvas(canvas, arr, W, H) {
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const imgData = ctx.createImageData(W, H);
  const d = imgData.data;
  for (let i = 0, j = 0; i < arr.length; i++, j += 4) {
    const v = Math.round(Math.min(1, Math.max(0, arr[i])) * 255);
    d[j] = v; d[j + 1] = v; d[j + 2] = v; d[j + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);
}

function drawRGBAToCanvas(canvas, rgba, W, H) {
  canvas.width = W; canvas.height = H;
  canvas.getContext('2d').putImageData(new ImageData(rgba, W, H), 0, 0);
}

function prepChartCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(260, Math.round(rect.width));
  const h = Math.max(240, Math.round(rect.height));
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

function drawWeightedBarChart(canvas, candWeighted, summary) {
  const { ctx, w, h } = prepChartCanvas(canvas);
  const pad = { top: 24, right: 14, bottom: 44, left: 44 };
  const pw = w - pad.left - pad.right;
  const ph = h - pad.top - pad.bottom;
  const yMap = (v) => pad.top + ph * (1 - v / 1.08);

  ctx.strokeStyle = '#e5e7eb';
  ctx.fillStyle = '#59636e';
  ctx.font = '11px -apple-system, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let t = 0; t <= 1.001; t += 0.2) {
    const y = yMap(t);
    ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(w - pad.right, y); ctx.stroke();
    ctx.fillText(t.toFixed(1), pad.left - 6, y);
  }

  ctx.strokeStyle = '#1f2328';
  ctx.beginPath();
  ctx.moveTo(pad.left, pad.top); ctx.lineTo(pad.left, pad.top + ph); ctx.lineTo(w - pad.right, pad.top + ph);
  ctx.stroke();

  const items = [
    { label: 'Non-Match', val: summary.nonMatch.weightedMean, sd: summary.nonMatch.weightedSD, color: '#cc3838' },
    { label: 'Candidate', val: candWeighted, sd: 0, color: '#1f2328' },
    { label: 'Match Ctrl', val: summary.match.weightedMean, sd: summary.match.weightedSD, color: '#1f9e52' },
  ];

  const barW = Math.min(50, pw / 4.8);
  items.forEach((it, idx) => {
    const cx = pad.left + ((idx + 0.5) * pw) / 3;
    ctx.fillStyle = it.color;
    ctx.fillRect(cx - barW / 2, yMap(it.val), barW, yMap(0) - yMap(it.val));

    if (it.sd > 0) {
      const yHi = yMap(Math.min(1.05, it.val + it.sd));
      const yLo = yMap(Math.max(0, it.val - it.sd));
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.moveTo(cx, yHi); ctx.lineTo(cx, yLo);
      ctx.moveTo(cx - 6, yHi); ctx.lineTo(cx + 6, yHi);
      ctx.moveTo(cx - 6, yLo); ctx.lineTo(cx + 6, yLo);
      ctx.stroke();
    }

    ctx.fillStyle = '#1f2328';
    ctx.font = 'bold 10.5px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    const lbl = it.sd > 0 ? `${it.val.toFixed(2)}±${it.sd.toFixed(2)}` : it.val.toFixed(2);
    ctx.fillText(lbl, cx, yMap(Math.min(1.04, it.val + it.sd)) - 5);

    ctx.font = '11px -apple-system, sans-serif';
    ctx.textBaseline = 'top';
    ctx.fillText(it.label, cx, pad.top + ph + 8);
  });

  ctx.save();
  ctx.translate(13, pad.top + ph / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#1f2328';
  ctx.font = '11px -apple-system, sans-serif';
  ctx.fillText('Band-Weighted Similarity (0–1)', 0, 0);
  ctx.restore();
}

function heatColor(v) {
  // Perceptually clear blue -> teal -> yellow colormap (0 to 1)
  const stops = [
    [0.0, [242, 244, 248]],
    [0.35, [158, 202, 225]],
    [0.65, [49, 130, 189]],
    [0.85, [16, 128, 84]],
    [1.0, [250, 214, 48]],
  ];
  const x = Math.max(0, Math.min(1, v));
  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, c0] = stops[i];
    const [t1, c1] = stops[i + 1];
    if (x >= t0 && x <= t1) {
      const f = (x - t0) / (t1 - t0);
      const r = Math.round(c0[0] + f * (c1[0] - c0[0]));
      const g = Math.round(c0[1] + f * (c1[1] - c0[1]));
      const b = Math.round(c0[2] + f * (c1[2] - c0[2]));
      return `rgb(${r},${g},${b})`;
    }
  }
  return 'rgb(250,214,48)';
}

function drawHeatmap(canvas, advRes, weightMatrix = null) {
  const { ctx, w, h } = prepChartCanvas(canvas);
  const pad = { top: 18, right: 14, bottom: 44, left: 48 };
  const pw = w - pad.left - pad.right;
  const ph = h - pad.top - pad.bottom;

  const nOris = advRes.orientations.length;
  const nSFs = advRes.bandResults.length;
  const cellW = pw / nSFs;
  const cellH = ph / nOris;

  for (let o = 0; o < nOris; o++) {
    for (let s = 0; s < nSFs; s++) {
      const val = advRes.oriSFMatrix[o][s];
      const x = pad.left + s * cellW;
      const y = pad.top + o * cellH;
      ctx.fillStyle = heatColor(val);
      ctx.fillRect(x + 1, y + 1, cellW - 2, cellH - 2);

      const textCol = val > 0.52 && val < 0.88 ? '#ffffff' : '#1f2328';
      ctx.fillStyle = textCol;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (weightMatrix) {
        ctx.font = 'bold 11px -apple-system, sans-serif';
        ctx.fillText(val.toFixed(2), x + cellW / 2, y + cellH / 2 - 6);
        ctx.font = '9px -apple-system, sans-serif';
        ctx.globalAlpha = 0.82;
        ctx.fillText(`w=${Math.round(weightMatrix[o][s] * 100)}%`, x + cellW / 2, y + cellH / 2 + 8);
        ctx.globalAlpha = 1;
      } else {
        ctx.font = 'bold 11px -apple-system, sans-serif';
        ctx.fillText(val.toFixed(2), x + cellW / 2, y + cellH / 2);
      }
    }
  }

  // Row labels (orientations)
  ctx.fillStyle = '#1f2328';
  ctx.font = '11px -apple-system, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  advRes.orientations.forEach((deg, o) => {
    ctx.fillText(`${deg}°`, pad.left - 8, pad.top + (o + 0.5) * cellH);
  });

  // Col labels (SF bands)
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  advRes.bandResults.forEach((b, s) => {
    ctx.fillText(b.centerFreq.toFixed(1), pad.left + (s + 0.5) * cellW, pad.top + ph + 7);
  });
  ctx.fillText('Spatial Frequency (cpi)', pad.left + pw / 2, h - 14);
}

function drawOriSfChart(canvas, advRes, summary) {
  const { ctx, w, h } = prepChartCanvas(canvas);
  const pad = { top: 20, right: 16, bottom: 44, left: 44 };
  const pw = w - pad.left - pad.right;
  const ph = h - pad.top - pad.bottom;

  const n = advRes.bandResults.length;
  const xMap = (i) => pad.left + ((i + 0.3) / (n - 0.4)) * pw;
  const yMap = (v) => pad.top + ph * (1 - v / 1.05);

  ctx.strokeStyle = '#e5e7eb';
  ctx.fillStyle = '#59636e';
  ctx.font = '11px -apple-system, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let t = 0; t <= 1.001; t += 0.2) {
    const y = yMap(t);
    ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(w - pad.right, y); ctx.stroke();
    ctx.fillText(t.toFixed(1), pad.left - 6, y);
  }

  // Shaded control ribbons
  const drawRibbon = (mu, sd, rgba) => {
    ctx.fillStyle = rgba;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const x = xMap(i), y = yMap(Math.min(1, mu[i] + sd[i]));
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    for (let i = n - 1; i >= 0; i--) ctx.lineTo(xMap(i), yMap(Math.max(0, mu[i] - sd[i])));
    ctx.closePath();
    ctx.fill();
  };
  drawRibbon(summary.match.sfMean, summary.match.sfSD, 'rgba(31,158,82,0.16)');
  drawRibbon(summary.nonMatch.sfMean, summary.nonMatch.sfSD, 'rgba(204,56,56,0.16)');

  // Dashed control means
  const drawLine = (vals, color, dash, width) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.beginPath();
    vals.forEach((v, i) => {
      const x = xMap(i), y = yMap(v);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.restore();
  };

  drawLine(summary.match.sfMean, '#1f9e52', [5, 4], 1.7);
  drawLine(summary.nonMatch.sfMean, '#cc3838', [2, 3], 1.7);

  // 4 orientation curves
  const oriColors = ['#0969da', '#8250df', '#d95f02', '#0e8a8a'];
  advRes.orientations.forEach((deg, o) => {
    drawLine(Array.from(advRes.oriSFMatrix[o]), oriColors[o], [], 1.8);
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = oriColors[o];
      ctx.beginPath();
      ctx.arc(xMap(i), yMap(advRes.oriSFMatrix[o][i]), 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  // Bold black Ori-Weighted candidate mean
  drawLine(Array.from(advRes.sfOriWeighted), '#1f2328', [], 2.4);

  // Axes
  ctx.strokeStyle = '#1f2328';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad.left, pad.top); ctx.lineTo(pad.left, pad.top + ph); ctx.lineTo(w - pad.right, pad.top + ph);
  ctx.stroke();

  ctx.fillStyle = '#1f2328';
  ctx.font = '11px -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  advRes.bandResults.forEach((b, i) => ctx.fillText(b.centerFreq.toFixed(1), xMap(i), pad.top + ph + 7));
  ctx.fillText('Spatial Frequency Band (cpi)', pad.left + pw / 2, h - 14);

  // Compact top-right legend
  const leg = [
    { txt: '0° / 45° / 90° / 135°', col: '#0969da' },
    { txt: 'Ori-Weighted Cand.', col: '#1f2328' },
    { txt: `Match Ctrl (n=${summary.N})`, col: '#1f9e52' },
    { txt: `Non-Match (n=${summary.N})`, col: '#cc3838' },
  ];
  const lx = w - pad.right - 146, ly = pad.top + 4;
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.strokeStyle = '#d8dee4';
  ctx.fillRect(lx, ly, 142, 68);
  ctx.strokeRect(lx, ly, 142, 68);
  ctx.font = '10px -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  leg.forEach((item, idx) => {
    const yy = ly + 11 + idx * 15;
    ctx.fillStyle = item.col;
    ctx.fillRect(lx + 7, yy - 3, 11, 5);
    ctx.fillStyle = '#1f2328';
    ctx.fillText(item.txt, lx + 23, yy);
  });
}

// --- Run & Render ---
btnRun.addEventListener('click', async () => {
  btnRun.disabled = true;
  progressWrap.classList.add('visible');
  progressFill.style.width = '0%';
  const nIter = parseInt(ctrlCount.value, 10) || 50;
  progressText.textContent = `Running ${nIter} Ori × SF controls…`;

  try {
    const data1 = mode === 'single' ? extractImageData(singleImg, rois[0]) : extractImageData(dualImgs[0]);
    const data2 = mode === 'single' ? extractImageData(singleImg, rois[1]) : extractImageData(dualImgs[1]);
    const lum1 = imageDataToLuminance(data1);
    const lum2 = imageDataToLuminance(data2);

    const advRes = compareImagesAdvancedJS(lum1, lum2, { nFreqs: 5, maxShiftFrac: 0.25 });
    const advCtrl = await runAdvancedControlsJS(advRes, nIter, (frac) => {
      progressFill.style.width = `${Math.round(frac * 100)}%`;
      progressText.textContent = `Running controls… ${Math.round(frac * 100)}%`;
    });

    lastState = { advRes, advCtrl };
    renderAdvancedReport();
    reportSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } finally {
    progressWrap.classList.remove('visible');
    updateRunEnabled();
  }
});

weightPreset.addEventListener('change', () => {
  if (lastState) renderAdvancedReport();
});

function renderAdvancedReport() {
  const { advRes, advCtrl } = lastState;
  const key = weightPreset.value;
  const preset = WEIGHT_PRESETS[key];
  const summary = summarizeAdvancedControls(advRes, advCtrl, key);
  const { weightedOverall } = summary.candidate;
  const wMat = preset.isAutoInfo ? summary.infoWeights.weightMatrix : null;
  const sfWeightsToShow = preset.isAutoInfo
    ? Array.from(summary.infoWeights.sfMarginalWeights)
    : preset.sfWeights;

  reportSection.classList.add('visible');

  // Stimulus Uniqueness (Shannon entropy of Ori x SF contrast energy)
  const u = advRes.uniquenessNorm;
  const kEff = advRes.effectiveBands;
  const uTier = u < 0.45 ? 'Low — generic' : u < 0.70 ? 'Moderate' : 'High — distinctive';
  const uClass = u < 0.45 ? 'nonmatch' : u < 0.70 ? '' : 'match';

  summaryPills.innerHTML = `
    <span class="pill cand">${preset.isAutoInfo ? 'Info-Weighted' : 'Band-Weighted'}: ${weightedOverall.toFixed(3)}</span>
    <span class="pill">Whole-Image: ${advRes.peakXCorr.toFixed(3)}</span>
    <span class="pill match">Match Ctrl: ${summary.match.weightedMean.toFixed(3)} ± ${summary.match.weightedSD.toFixed(3)} (n=${summary.N})</span>
    <span class="pill nonmatch">Non-Match Ctrl: ${summary.nonMatch.weightedMean.toFixed(3)} ± ${summary.nonMatch.weightedSD.toFixed(3)} (n=${summary.N})</span>
    <span class="pill ${uClass}">Stimulus Uniqueness: ${u.toFixed(2)} (${uTier}, ${kEff.toFixed(1)}/20 active bands)</span>
  `;

  const uAdvice = u < 0.45
    ? ' Low Shannon entropy indicates energy is concentrated in a few coarse bands—even distinct blots can look broadly similar, so rely on the high-weight mid/oblique sub-bands.'
    : '';
  weightExplain.textContent = `${preset.label}: ${preset.desc}. Marginal SF weights = [${sfWeightsToShow.map((w) => w.toFixed(2)).join(', ')}].${uAdvice}`;

  drawGrayToCanvas(cvRoi1, advRes.I1, advRes.W, advRes.H);
  drawGrayToCanvas(cvRoi2, advRes.I2, advRes.W, advRes.H);
  drawRGBAToCanvas(cvOverlap, makeOverlapRGB(advRes.I1, advRes.I2, advRes.W, advRes.H), advRes.W, advRes.H);

  drawWeightedBarChart(cvWeightedChart, weightedOverall, summary);
  drawHeatmap(cvHeatmap, advRes, wMat);
  drawOriSfChart(cvOriSfChart, advRes, summary);

  metricsBody.innerHTML = advRes.bandResults.map((b, s) => `
    <tr>
      <td>${b.label}</td>
      <td>${sfWeightsToShow[s].toFixed(2)}</td>
      <td>${advRes.oriSFMatrix[0][s].toFixed(3)}</td>
      <td>${advRes.oriSFMatrix[1][s].toFixed(3)}</td>
      <td>${advRes.oriSFMatrix[2][s].toFixed(3)}</td>
      <td>${advRes.oriSFMatrix[3][s].toFixed(3)}</td>
      <td><strong>${advRes.sfOriWeighted[s].toFixed(3)}</strong></td>
      <td>${summary.match.sfMean[s].toFixed(3)} ± ${summary.match.sfSD[s].toFixed(3)}</td>
      <td>${summary.nonMatch.sfMean[s].toFixed(3)} ± ${summary.nonMatch.sfSD[s].toFixed(3)}</td>
    </tr>
  `).join('');
}

// --- Download Combined PNG ---
btnDownloadPng.addEventListener('click', () => {
  if (!lastState) return;
  const { advRes, advCtrl } = lastState;
  const key = weightPreset.value;
  const summary = summarizeAdvancedControls(advRes, advCtrl, key);
  const { weightedOverall } = summary.candidate;

  const out = document.createElement('canvas');
  out.width = 1440; out.height = 820;
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, out.width, out.height);

  ctx.fillStyle = '#1f2328';
  ctx.font = 'bold 18px -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    `Orientation × SF Similarity Report  |  Band-Weighted = ${weightedOverall.toFixed(3)} (Whole = ${advRes.peakXCorr.toFixed(3)})  |  Match = ${summary.match.weightedMean.toFixed(3)}±${summary.match.weightedSD.toFixed(3)}  |  Non-Match = ${summary.nonMatch.weightedMean.toFixed(3)}±${summary.nonMatch.weightedSD.toFixed(3)}`,
    720, 34
  );

  const drawContained = (src, x, y, bw, bh, title) => {
    ctx.fillStyle = '#1f2328';
    ctx.font = 'bold 14px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, x + bw / 2, y - 8);
    const s = Math.min(bw / src.width, bh / src.height);
    const dw = src.width * s, dh = src.height * s;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(src, x + (bw - dw) / 2, y + (bh - dh) / 2, dw, dh);
  };

  drawContained(cvRoi1, 40, 82, 420, 220, 'ROI 1');
  drawContained(cvRoi2, 510, 82, 420, 220, 'ROI 2');
  drawContained(cvOverlap, 980, 82, 420, 220, 'Overlap Map');

  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(cvWeightedChart, 40, 380, 380, 390);
  ctx.drawImage(cvHeatmap, 450, 380, 440, 390);
  ctx.drawImage(cvOriSfChart, 920, 380, 480, 390);

  const a = document.createElement('a');
  a.download = `pubpeer_advanced_orisf_report_${Date.now()}.png`;
  a.href = out.toDataURL('image/png');
  a.click();
});

// Resolve GitHub repository links on GitHub Pages
(function wireRepoLinks() {
  const host = window.location.hostname;
  if (host.endsWith('.github.io')) {
    const user = host.replace('.github.io', '');
    const repo = window.location.pathname.split('/').filter(Boolean)[0] || '';
    if (user && repo) {
      const url = `https://github.com/${user}/${repo}`;
      ['repoLink', 'footerRepoLink'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) { el.href = url; el.target = '_blank'; el.rel = 'noopener'; }
      });
    }
  }
})();

window.addEventListener('resize', () => {
  if (mode === 'single') resizeStage();
  if (lastState) renderAdvancedReport();
});

resizeStage();
loadSingleImageFromSrc('exampleImage.png');

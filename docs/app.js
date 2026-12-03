import {
  imageDataToLuminance,
  compareImagesJS,
  runControlsJS,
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
const cvExMatch = document.getElementById('cvExMatch');
const cvExNonMatch = document.getElementById('cvExNonMatch');
const cvWholeChart = document.getElementById('cvWholeChart');
const cvSfChart = document.getElementById('cvSfChart');

// --- State ---
let mode = 'single'; // 'single' | 'dual'
let tool = 'roi1';   // 'roi1' | 'roi2' | 'pan'

let singleImg = null;
let view = { scale: 1, tx: 0, ty: 0 };
let rois = [null, null]; // Each: { x, y, w, h } in image pixel coordinates
let drag = null;

let dualImgs = [null, null];
let lastReport = null;

// --- Mode Switching ---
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

// --- Stage Sizing & Coordinate Mapping ---
function resizeStage() {
  const rect = roiCanvas.parentElement.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  roiCanvas.width = Math.max(1, Math.round(rect.width * dpr));
  roiCanvas.height = Math.max(1, Math.round(rect.height * dpr));
  roiCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (singleImg && view.scale === 1 && view.tx === 0 && view.ty === 0) {
    fitImageToStage();
  }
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
  return {
    x: (sx - view.tx) / view.scale,
    y: (sy - view.ty) / view.scale,
  };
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
btnResetZoom.addEventListener('click', () => {
  fitImageToStage();
  renderStage();
});

roiCanvas.addEventListener('wheel', (e) => {
  if (!singleImg) return;
  e.preventDefault();
  const r = roiCanvas.getBoundingClientRect();
  const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
  zoomAt(factor, e.clientX - r.left, e.clientY - r.top);
}, { passive: false });

// --- Pointer Interaction for Panning & Drawing ROIs ---
roiCanvas.addEventListener('pointerdown', (e) => {
  if (!singleImg) return;
  roiCanvas.setPointerCapture(e.pointerId);
  const r = roiCanvas.getBoundingClientRect();
  const sx = e.clientX - r.left;
  const sy = e.clientY - r.top;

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
  const sx = e.clientX - r.left;
  const sy = e.clientY - r.top;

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

roiCanvas.addEventListener('pointerup', (e) => {
  if (!drag) return;
  const finishedKind = drag.kind;
  const finishedIdx = drag.idx;
  drag = null;
  if (finishedKind === 'pan') {
    roiCanvas.style.cursor = 'grab';
  } else if (finishedKind === 'roi') {
    if (rois[finishedIdx] && (rois[finishedIdx].w < 4 || rois[finishedIdx].h < 4)) {
      rois[finishedIdx] = null;
    } else if (finishedIdx === 0 && !rois[1]) {
      setTool('roi2'); // Smoothly advance to Region 2
    }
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

// --- Loading Images ---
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
  dropEl.addEventListener('drop', (e) => {
    e.preventDefault();
    dropEl.classList.remove('dragover');
    handleFile(e.dataTransfer.files?.[0]);
  });
}

setupDualDrop(drop1, dualFile1, preview1, 0);
setupDualDrop(drop2, dualFile2, preview2, 1);

function extractImageData(img, crop = null) {
  const c = document.createElement('canvas');
  const sx = crop ? Math.round(crop.x) : 0;
  const sy = crop ? Math.round(crop.y) : 0;
  const sw = crop ? Math.max(4, Math.round(crop.w)) : img.width;
  const sh = crop ? Math.max(4, Math.round(crop.h)) : img.height;
  c.width = sw;
  c.height = sh;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
  return ctx.getImageData(0, 0, sw, sh);
}

// --- Rendering Helpers ---
function drawGrayToCanvas(canvas, arr, W, H) {
  canvas.width = W;
  canvas.height = H;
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
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const imgData = new ImageData(rgba, W, H);
  ctx.putImageData(imgData, 0, 0);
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

function drawWholeChart(canvas, res, ctrl) {
  const { ctx, w, h } = prepChartCanvas(canvas);
  const pad = { top: 24, right: 16, bottom: 44, left: 46 };
  const pw = w - pad.left - pad.right;
  const ph = h - pad.top - pad.bottom;

  const yMap = (v) => pad.top + ph * (1 - v / 1.08);

  // Grid & y-axis
  ctx.strokeStyle = '#e5e7eb';
  ctx.lineWidth = 1;
  ctx.fillStyle = '#59636e';
  ctx.font = '11px -apple-system, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let t = 0; t <= 1.001; t += 0.2) {
    const y = yMap(t);
    ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(w - pad.right, y); ctx.stroke();
    ctx.fillText(t.toFixed(1), pad.left - 6, y);
  }

  // Axes
  ctx.strokeStyle = '#1f2328';
  ctx.beginPath();
  ctx.moveTo(pad.left, pad.top);
  ctx.lineTo(pad.left, pad.top + ph);
  ctx.lineTo(w - pad.right, pad.top + ph);
  ctx.stroke();

  const items = [
    { label: 'Non-Match', val: ctrl.nonMatch.wholeMean, sd: ctrl.nonMatch.wholeSD, color: '#cc3838' },
    { label: 'Candidate', val: res.peakXCorr, sd: 0, color: '#1f2328' },
    { label: 'Match Ctrl', val: ctrl.match.wholeMean, sd: ctrl.match.wholeSD, color: '#1f9e52' },
  ];

  const barW = Math.min(54, pw / 4.8);
  items.forEach((it, idx) => {
    const cx = pad.left + ((idx + 0.5) * pw) / 3;
    const yTop = yMap(it.val);
    const yZero = yMap(0);
    ctx.fillStyle = it.color;
    ctx.fillRect(cx - barW / 2, yTop, barW, yZero - yTop);

    if (it.sd > 0) {
      const yHi = yMap(Math.min(1.05, it.val + it.sd));
      const yLo = yMap(Math.max(0, it.val - it.sd));
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(cx, yHi); ctx.lineTo(cx, yLo);
      ctx.moveTo(cx - 7, yHi); ctx.lineTo(cx + 7, yHi);
      ctx.moveTo(cx - 7, yLo); ctx.lineTo(cx + 7, yLo);
      ctx.stroke();
    }

    ctx.fillStyle = '#1f2328';
    ctx.font = 'bold 11px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    const lbl = it.sd > 0 ? `${it.val.toFixed(2)}±${it.sd.toFixed(2)}` : it.val.toFixed(2);
    ctx.fillText(lbl, cx, yMap(Math.min(1.04, it.val + it.sd)) - 5);

    ctx.font = '11px -apple-system, sans-serif';
    ctx.textBaseline = 'top';
    ctx.fillText(it.label, cx, pad.top + ph + 8);
  });

  // Y label
  ctx.save();
  ctx.translate(13, pad.top + ph / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#1f2328';
  ctx.font = '11px -apple-system, sans-serif';
  ctx.fillText('Shift-Invariant Similarity (0–1)', 0, 0);
  ctx.restore();
}

function drawSfChart(canvas, res, ctrl) {
  const { ctx, w, h } = prepChartCanvas(canvas);
  const pad = { top: 20, right: 18, bottom: 44, left: 46 };
  const pw = w - pad.left - pad.right;
  const ph = h - pad.top - pad.bottom;

  const bands = res.bandResults;
  const n = bands.length;
  const xMap = (i) => pad.left + ((i + 0.3) / (n - 0.4)) * pw;
  const yMap = (v) => pad.top + ph * (1 - v / 1.05);

  // Grid
  ctx.strokeStyle = '#e5e7eb';
  ctx.lineWidth = 1;
  ctx.fillStyle = '#59636e';
  ctx.font = '11px -apple-system, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let t = 0; t <= 1.001; t += 0.2) {
    const y = yMap(t);
    ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(w - pad.right, y); ctx.stroke();
    ctx.fillText(t.toFixed(1), pad.left - 6, y);
  }
  for (let i = 0; i < n; i++) {
    const x = xMap(i);
    ctx.beginPath(); ctx.moveTo(x, pad.top); ctx.lineTo(x, pad.top + ph); ctx.stroke();
  }

  // Shaded SD ribbons
  const drawRibbon = (mu, sd, rgba) => {
    ctx.fillStyle = rgba;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const x = xMap(i), y = yMap(Math.min(1, mu[i] + sd[i]));
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    for (let i = n - 1; i >= 0; i--) {
      ctx.lineTo(xMap(i), yMap(Math.max(0, mu[i] - sd[i])));
    }
    ctx.closePath();
    ctx.fill();
  };

  drawRibbon(ctrl.match.bandMean, ctrl.match.bandSD, 'rgba(31,158,82,0.18)');
  drawRibbon(ctrl.nonMatch.bandMean, ctrl.nonMatch.bandSD, 'rgba(204,56,56,0.18)');

  // Series helper
  const drawSeries = (vals, sds, color, dash, shape) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = shape === 'circle' ? 2.4 : 1.7;
    ctx.setLineDash(dash);
    ctx.beginPath();
    vals.forEach((v, i) => {
      const x = xMap(i), y = yMap(v);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.setLineDash([]);

    vals.forEach((v, i) => {
      const x = xMap(i), y = yMap(v);
      if (sds && sds[i] > 0.002) {
        const yHi = yMap(Math.min(1, v + sds[i]));
        const yLo = yMap(Math.max(0, v - sds[i]));
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(x, yHi); ctx.lineTo(x, yLo);
        ctx.moveTo(x - 4, yHi); ctx.lineTo(x + 4, yHi);
        ctx.moveTo(x - 4, yLo); ctx.lineTo(x + 4, yLo);
        ctx.stroke();
      }
      if (shape === 'circle') {
        ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2); ctx.fill();
      } else if (shape === 'square') {
        ctx.fillRect(x - 3.5, y - 3.5, 7, 7);
      } else {
        ctx.beginPath(); ctx.moveTo(x, y - 4.5); ctx.lineTo(x - 4, y + 3.5); ctx.lineTo(x + 4, y + 3.5); ctx.closePath(); ctx.fill();
      }
    });
    ctx.restore();
  };

  drawSeries(ctrl.match.bandMean, ctrl.match.bandSD, '#1f9e52', [6, 4], 'square');
  drawSeries(ctrl.nonMatch.bandMean, ctrl.nonMatch.bandSD, '#cc3838', [2, 3], 'tri');
  drawSeries(bands.map((b) => b.peakXCorr), null, '#1f2328', [], 'circle');

  // Axes
  ctx.strokeStyle = '#1f2328';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad.left, pad.top);
  ctx.lineTo(pad.left, pad.top + ph);
  ctx.lineTo(w - pad.right, pad.top + ph);
  ctx.stroke();

  // X ticks
  ctx.fillStyle = '#1f2328';
  ctx.font = '11px -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  bands.forEach((b, i) => {
    ctx.fillText(b.centerFreq.toFixed(1), xMap(i), pad.top + ph + 7);
  });
  ctx.fillText('Spatial Frequency Band (cycles / padded image)', pad.left + pw / 2, h - 14);

  // Y label
  ctx.save();
  ctx.translate(13, pad.top + ph / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.fillText('Shift-Invariant Similarity (0–1)', 0, 0);
  ctx.restore();

  // Legend (top-right, off error bars)
  const leg = [
    { txt: `Match Ctrl (±SD, n=${ctrl.N})`, col: '#1f9e52' },
    { txt: `Non-Match Ctrl (±SD, n=${ctrl.N})`, col: '#cc3838' },
    { txt: 'Candidate Pair', col: '#1f2328' },
  ];
  const lx = w - pad.right - 168;
  const ly = pad.top + 6;
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.strokeStyle = '#d8dee4';
  ctx.fillRect(lx, ly, 162, 56);
  ctx.strokeRect(lx, ly, 162, 56);
  ctx.font = '10.5px -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  leg.forEach((item, idx) => {
    const yy = ly + 12 + idx * 16;
    ctx.fillStyle = item.col;
    ctx.fillRect(lx + 8, yy - 3, 12, 6);
    ctx.fillStyle = '#1f2328';
    ctx.fillText(item.txt, lx + 26, yy);
  });
}

// --- Run Analysis ---
btnRun.addEventListener('click', async () => {
  btnRun.disabled = true;
  progressWrap.classList.add('visible');
  progressFill.style.width = '0%';
  progressText.textContent = 'Running n = 100 controls…';

  try {
    let data1, data2;
    if (mode === 'single') {
      data1 = extractImageData(singleImg, rois[0]);
      data2 = extractImageData(singleImg, rois[1]);
    } else {
      data1 = extractImageData(dualImgs[0]);
      data2 = extractImageData(dualImgs[1]);
    }

    const lum1 = imageDataToLuminance(data1);
    const lum2 = imageDataToLuminance(data2);

    const res = compareImagesJS(lum1, lum2, { nFreqs: 5, maxShiftFrac: 0.25 });
    const ctrl = await runControlsJS(res, 100, (frac) => {
      progressFill.style.width = `${Math.round(frac * 100)}%`;
      progressText.textContent = `Running controls… ${Math.round(frac * 100)}%`;
    });

    lastReport = { res, ctrl };
    renderReport(res, ctrl);
  } finally {
    progressWrap.classList.remove('visible');
    updateRunEnabled();
  }
});

function renderReport(res, ctrl) {
  reportSection.classList.add('visible');

  summaryPills.innerHTML = `
    <span class="pill cand">Candidate: ${res.peakXCorr.toFixed(3)}</span>
    <span class="pill match">Match Ctrl: ${ctrl.match.wholeMean.toFixed(3)} ± ${ctrl.match.wholeSD.toFixed(3)} (n=${ctrl.N})</span>
    <span class="pill nonmatch">Non-Match Ctrl: ${ctrl.nonMatch.wholeMean.toFixed(3)} ± ${ctrl.nonMatch.wholeSD.toFixed(3)} (n=${ctrl.N})</span>
  `;

  drawGrayToCanvas(cvRoi1, res.I1, res.W, res.H);
  drawGrayToCanvas(cvRoi2, res.I2, res.W, res.H);
  drawRGBAToCanvas(cvOverlap, makeOverlapRGB(res.I1, res.I2, res.W, res.H), res.W, res.H);
  drawGrayToCanvas(cvExMatch, ctrl.match.example, res.W, res.H);
  drawGrayToCanvas(cvExNonMatch, ctrl.nonMatch.example, res.W, res.H);

  drawWholeChart(cvWholeChart, res, ctrl);
  drawSfChart(cvSfChart, res, ctrl);

  metricsBody.innerHTML = res.bandResults.map((b, k) => `
    <tr>
      <td>${b.label}</td>
      <td>${b.centerFreq.toFixed(2)}</td>
      <td><strong>${b.peakXCorr.toFixed(4)}</strong></td>
      <td>${ctrl.match.bandMean[k].toFixed(4)} ± ${ctrl.match.bandSD[k].toFixed(4)}</td>
      <td>${ctrl.nonMatch.bandMean[k].toFixed(4)} ± ${ctrl.nonMatch.bandSD[k].toFixed(4)}</td>
    </tr>
  `).join('');

  reportSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// --- Download Combined Report PNG ---
btnDownloadPng.addEventListener('click', () => {
  if (!lastReport) return;
  const { res, ctrl } = lastReport;
  const out = document.createElement('canvas');
  out.width = 1400;
  out.height = 820;
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, out.width, out.height);

  // Banner
  ctx.fillStyle = '#1f2328';
  ctx.font = 'bold 19px -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    `Structural Similarity Report  |  Candidate = ${res.peakXCorr.toFixed(3)}  |  Match Ctrl = ${ctrl.match.wholeMean.toFixed(3)} ± ${ctrl.match.wholeSD.toFixed(3)}  |  Non-Match Ctrl = ${ctrl.nonMatch.wholeMean.toFixed(3)} ± ${ctrl.nonMatch.wholeSD.toFixed(3)}  (n = ${ctrl.N})`,
    700, 34
  );

  const drawContained = (srcCanvas, x, y, boxW, boxH, title, color = '#1f2328') => {
    ctx.fillStyle = color;
    ctx.font = 'bold 14px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, x + boxW / 2, y - 8);
    const s = Math.min(boxW / srcCanvas.width, boxH / srcCanvas.height);
    const dw = srcCanvas.width * s, dh = srcCanvas.height * s;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(srcCanvas, x + (boxW - dw) / 2, y + (boxH - dh) / 2, dw, dh);
  };

  drawContained(cvRoi1, 40, 82, 410, 220, 'ROI 1');
  drawContained(cvRoi2, 495, 82, 410, 220, 'ROI 2');
  drawContained(cvOverlap, 950, 82, 410, 220, 'Overlap Map (Yellow=White, Purple=Dark, Red=ROI1, LightBlue=ROI2)');

  drawContained(cvExMatch, 40, 395, 310, 150, 'Example: Match Control', '#1f9e52');
  drawContained(cvExNonMatch, 40, 600, 310, 150, 'Example: Non-Match Control', '#cc3838');

  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(cvWholeChart, 385, 385, 360, 390);
  ctx.drawImage(cvSfChart, 775, 385, 585, 390);

  const a = document.createElement('a');
  a.download = `pubpeer_similarity_report_${Date.now()}.png`;
  a.href = out.toDataURL('image/png');
  a.click();
});

// --- Init ---
window.addEventListener('resize', () => {
  if (mode === 'single') resizeStage();
  if (lastReport) {
    drawWholeChart(cvWholeChart, lastReport.res, lastReport.ctrl);
    drawSfChart(cvSfChart, lastReport.res, lastReport.ctrl);
  }
});

// Resolve GitHub repository URL automatically when hosted on GitHub Pages
(function wireRepoLinks() {
  const host = window.location.hostname;
  if (host.endsWith('.github.io')) {
    const user = host.replace('.github.io', '');
    const repo = window.location.pathname.split('/').filter(Boolean)[0] || '';
    if (user && repo) {
      const url = `https://github.com/${user}/${repo}`;
      ['repoLink', 'footerRepoLink'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) {
          el.href = url;
          el.target = '_blank';
          el.rel = 'noopener';
        }
      });
    }
  }
})();

resizeStage();
loadSingleImageFromSrc('exampleImage.png');

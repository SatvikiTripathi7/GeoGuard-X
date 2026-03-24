// ─────────────────────────────────────────────────────────────
//  GeoGuard X — main.js
//  Handles: upload, tab switching, analysis simulation,
//           canvas drawing (damage map / overlay / post view),
//           metrics, report generation
// ─────────────────────────────────────────────────────────────

// ── State ─────────────────────────────────────────────────────
let uploadedImageSrc = null;   // base64 data URL of uploaded image
let lastResults      = null;   // last computed metrics
let lastDetections   = [];     // last simulated detection boxes

// ── File Upload ───────────────────────────────────────────────
document.getElementById('fileInput').addEventListener('change', function () {
  if (this.files && this.files[0]) handleFile(this.files[0]);
});

const uploadZone = document.getElementById('uploadZone');
uploadZone.addEventListener('dragover',  e => { e.preventDefault(); uploadZone.classList.add('drag-over'); });
uploadZone.addEventListener('dragleave', ()  => uploadZone.classList.remove('drag-over'));
uploadZone.addEventListener('drop', e => {
  e.preventDefault();
  uploadZone.classList.remove('drag-over');
  if (e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
});

function handleFile(file) {
  const reader = new FileReader();
  reader.onload = e => {
    uploadedImageSrc = e.target.result;

    // Show in PRE-DISASTER box
    const img = document.getElementById('preImg');
    img.src = uploadedImageSrc;
    img.style.display = 'block';
    document.getElementById('prePlaceholder').style.display = 'none';

    addLog('ok', `Loaded: ${file.name} (${(file.size / 1024).toFixed(0)} KB)`);
  };
  reader.readAsDataURL(file);
}

// ── Tab Switching ─────────────────────────────────────────────
function switchTab(el, id) {
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  el.classList.add('active');
  document.querySelectorAll('.view').forEach(v => {
    v.classList.remove('active-view');
    v.style.display = 'none';
  });
  const view = document.getElementById(id);
  view.style.display = 'flex';
  view.classList.add('active-view');
}

// ── Run Analysis ──────────────────────────────────────────────
function runAnalysis() {
  if (!uploadedImageSrc) {
    addLog('warn', 'No image uploaded. Please upload a satellite image first.');
    return;
  }

  setStatus('processing');
  showProgress(true);
  lastDetections = [];

  const disaster = document.getElementById('disasterType').value;
  addLog('info', `Starting YOLOv8 analysis — Disaster: ${disaster}`);

  // Simulate multi-step processing pipeline
  const steps = [
    { pct: 10,  label: 'Loading image into model...',              log: 'info', msg: 'Image loaded into YOLOv8 pipeline' },
    { pct: 25,  label: 'Applying water & vegetation mask...',      log: 'info', msg: 'Masking water and forest regions' },
    { pct: 42,  label: 'Running YOLOv8 segmentation...',           log: 'info', msg: 'YOLOv8-Seg running inference...' },
    { pct: 60,  label: 'Classifying damage severity...',           log: 'warn', msg: 'Classifying: critical / moderate / minor' },
    { pct: 75,  label: 'Filtering false positives...',             log: 'info', msg: 'Removing low-confidence detections' },
    { pct: 88,  label: 'Generating damage map...',                 log: 'info', msg: 'Rendering color-coded detection output' },
    { pct: 100, label: 'Analysis complete.',                       log: 'ok',   msg: '✓ Analysis complete' },
  ];

  let i = 0;
  function step() {
    if (i >= steps.length) { finishAnalysis(disaster); return; }
    const s = steps[i];
    setProgress(s.pct, s.label);
    addLog(s.log, s.msg);
    i++;
    setTimeout(step, 380 + Math.random() * 250);
  }
  step();
}

// ── Finish Analysis ───────────────────────────────────────────
function finishAnalysis(disaster) {
  // Generate simulated detection boxes relative to image size
  const img      = document.getElementById('preImg');
  const iw       = img.naturalWidth  || 640;
  const ih       = img.naturalHeight || 480;
  lastDetections = generateDetections(iw, ih, disaster);

  // Draw all three canvas views
  const image = new Image();
  image.onload = () => {
    drawPostCanvas(image, lastDetections);
    drawMapCanvas(image, lastDetections);
    drawOverlayCanvas(image, lastDetections);
  };
  image.src = uploadedImageSrc;

  // Compute metrics from detections
  const total    = lastDetections.length;
  const critical = lastDetections.filter(d => d.severity === 'critical').length;
  const moderate = lastDetections.filter(d => d.severity === 'moderate').length;
  const minor    = total - critical - moderate;

  const critPct = total ? Math.round(critical / total * 100) : 0;
  const modPct  = total ? Math.round(moderate / total * 100) : 0;
  const minPct  = 100 - critPct - modPct;
  const conf    = (85 + Math.random() * 10).toFixed(1);
  const area    = (2 + Math.random() * 18).toFixed(1);
  const roads   = (critical * 0.3 + moderate * 0.15).toFixed(1);
  const flooded = disaster === 'Flood' || disaster === 'Tsunami' ? critPct : Math.round(critPct * 0.5);

  lastResults = { disaster, total, critPct, modPct, minPct, conf, area, roads, flooded, critical, moderate, minor };

  // Update metric cards
  document.getElementById('metArea').textContent     = area + ' km²';
  document.getElementById('metCritical').textContent = critPct + '%';
  document.getElementById('metModerate').textContent = modPct + '%';
  document.getElementById('metMinor').textContent    = minPct + '%';
  document.getElementById('metBuildings').textContent = total;
  document.getElementById('metRoads').textContent    = roads;
  document.getElementById('metFlooded').textContent  = flooded + '%';
  document.getElementById('metConf').textContent     = conf + '%';

  // Animate distribution bars
  setTimeout(() => {
    document.getElementById('barCritical').style.width    = critPct + '%';
    document.getElementById('barCriticalPct').textContent = critPct + '%';
    document.getElementById('barModerate').style.width    = modPct + '%';
    document.getElementById('barModeratePct').textContent = modPct + '%';
    document.getElementById('barMinor').style.width       = minPct + '%';
    document.getElementById('barMinorPct').textContent    = minPct + '%';
  }, 150);

  addLog('ok', `${total} structures detected — ${critical} critical, ${moderate} moderate, ${minor} minor`);
  showProgress(false);
  setStatus('done');
}

// ── Detection Simulation ──────────────────────────────────────
// Generates realistic-looking bounding boxes spread across image.
// In the real version, these come from the YOLOv8 Python backend.
function generateDetections(iw, ih, disaster) {
  const count = 18 + Math.floor(Math.random() * 20);   // 18–37 detections
  const boxes = [];
  const minW  = Math.floor(iw * 0.04);
  const maxW  = Math.floor(iw * 0.12);
  const minH  = Math.floor(ih * 0.04);
  const maxH  = Math.floor(ih * 0.12);

  // Severity weights by disaster type
  const weights =
    disaster === 'Flood'              ? [0.35, 0.40, 0.25] :
    disaster === 'Earthquake'         ? [0.45, 0.35, 0.20] :
    disaster === 'Cyclone / Hurricane'? [0.30, 0.42, 0.28] :
    disaster === 'Wildfire'           ? [0.40, 0.38, 0.22] :
    disaster === 'Tsunami'            ? [0.50, 0.30, 0.20] :
                                        [0.30, 0.40, 0.30];
  // weights = [critical%, moderate%, minor%]

  for (let i = 0; i < count; i++) {
    const w  = minW + Math.floor(Math.random() * (maxW - minW));
    const h  = minH + Math.floor(Math.random() * (maxH - minH));
    const x1 = Math.floor(Math.random() * (iw - w));
    const y1 = Math.floor(Math.random() * (ih - h));

    const r = Math.random();
    const severity =
      r < weights[0]               ? 'critical' :
      r < weights[0] + weights[1]  ? 'moderate' : 'minor';

    const confidence = severity === 'critical'
      ? 0.72 + Math.random() * 0.25
      : severity === 'moderate'
      ? 0.55 + Math.random() * 0.30
      : 0.40 + Math.random() * 0.25;

    boxes.push({ x1, y1, x2: x1 + w, y2: y1 + h, severity, confidence });
  }
  return boxes;
}

// ── Canvas Drawing ────────────────────────────────────────────

// POST-DISASTER view: image + outline boxes only
function drawPostCanvas(img, detections) {
  const canvas = document.getElementById('postCanvas');
  canvas.width  = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0);
  detections.forEach(d => {
    ctx.strokeStyle = severityColor(d.severity);
    ctx.lineWidth   = 2;
    ctx.strokeRect(d.x1, d.y1, d.x2 - d.x1, d.y2 - d.y1);
  });
  canvas.style.display = 'block';
  document.getElementById('postPlaceholder').style.display = 'none';
}

// DAMAGE MAP: image + dark overlay + filled+outlined boxes + labels
function drawMapCanvas(img, detections) {
  const canvas = document.getElementById('mapCanvas');
  canvas.width  = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d');

  // Draw image with slight darkening
  ctx.drawImage(img, 0, 0);
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  detections.forEach(d => {
    const color = severityColor(d.severity);
    const w = d.x2 - d.x1;
    const h = d.y2 - d.y1;

    // Semi-transparent fill
    ctx.fillStyle = hexToRgba(color, 0.18);
    ctx.fillRect(d.x1, d.y1, w, h);

    // Colored outline
    ctx.strokeStyle = color;
    ctx.lineWidth   = 2.5;
    ctx.strokeRect(d.x1, d.y1, w, h);

    // Label background
    const labelW = 108;
    const labelH = 16;
    ctx.fillStyle = 'rgba(0,0,0,0.72)';
    ctx.fillRect(d.x1, d.y1 - labelH, labelW, labelH);

    // Label text
    ctx.fillStyle = color;
    ctx.font      = 'bold 10px "Space Mono", monospace';
    ctx.fillText(
      `${d.severity.toUpperCase()} ${(d.confidence * 100).toFixed(0)}%`,
      d.x1 + 4,
      d.y1 - 4
    );
  });

  canvas.style.display = 'block';
  document.getElementById('mapPlaceholder').style.display = 'none';
}

// OVERLAY view: clean image + outline boxes only (no fill, no labels)
function drawOverlayCanvas(img, detections) {
  const canvas = document.getElementById('overlayCanvas');
  canvas.width  = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0);
  detections.forEach(d => {
    const color = severityColor(d.severity);
    ctx.fillStyle   = hexToRgba(color, 0.10);
    ctx.fillRect(d.x1, d.y1, d.x2 - d.x1, d.y2 - d.y1);
    ctx.strokeStyle = color;
    ctx.lineWidth   = 1.8;
    ctx.strokeRect(d.x1, d.y1, d.x2 - d.x1, d.y2 - d.y1);
  });
  canvas.style.display = 'block';
  document.getElementById('overlayPlaceholder').style.display = 'none';
}

// ── Helpers ───────────────────────────────────────────────────
function severityColor(severity) {
  if (severity === 'critical') return '#ff2d55';
  if (severity === 'moderate') return '#ffeb3b';
  return '#00e676';
}

function hexToRgba(hex, alpha) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

// ── UI Helpers ────────────────────────────────────────────────
function setStatus(state) {
  const pill = document.getElementById('statusPill');
  if (state === 'processing') {
    pill.textContent = 'PROCESSING';
    pill.className   = 'status-pill processing';
  } else if (state === 'done') {
    pill.textContent = 'COMPLETE';
    pill.className   = 'status-pill';
  } else {
    pill.textContent = 'READY';
    pill.className   = 'status-pill';
  }
}

function showProgress(show) {
  document.getElementById('progressWrap').style.display = show ? 'block' : 'none';
  if (!show) {
    document.getElementById('progressFill').style.width = '0%';
  }
}

function setProgress(pct, label) {
  document.getElementById('progressFill').style.width  = pct + '%';
  document.getElementById('progressLabel').textContent = label;
}

// ── Log ───────────────────────────────────────────────────────
function addLog(type, msg) {
  const panel = document.getElementById('logPanel');
  const entry = document.createElement('div');
  entry.className = `log-entry ${type}`;
  const t  = new Date();
  const ts = [t.getHours(), t.getMinutes(), t.getSeconds()]
    .map(n => String(n).padStart(2, '0')).join(':');
  entry.innerHTML = `<span class="ts">${ts}</span><span>${msg}</span>`;
  panel.appendChild(entry);
  panel.scrollTop = panel.scrollHeight;
}

// ── Report ────────────────────────────────────────────────────
function showReport() {
  if (!lastResults) { alert('Run analysis first!'); return; }
  const r   = lastResults;
  const now = new Date().toLocaleString();
  document.getElementById('reportMeta').textContent =
    `Generated: ${now}  |  Disaster: ${r.disaster}`;

  const rows = [
    ['Area Analyzed',      r.area + ' km²'],
    ['Model Used',         'YOLOv8-Seg'],
    ['Total Detections',   r.total],
    ['Critical Damage',    r.critPct + '%  (' + r.critical + ' structures)'],
    ['Moderate Damage',    r.modPct  + '%  (' + r.moderate + ' structures)'],
    ['Minor / Intact',     r.minPct  + '%  (' + r.minor    + ' structures)'],
    ['Roads Damaged',      r.roads + ' km'],
    ['Flooded Area',       r.flooded + '%'],
    ['Avg Confidence',     r.conf + '%'],
    ['Priority',           r.critPct > 25 ? '🔴 CRITICAL — Immediate response' : '🟡 HIGH — Urgent attention'],
  ];

  document.getElementById('reportContent').innerHTML = rows
    .map(([k, v]) =>
      `<div class="report-row"><span class="key">${k}</span><span class="val">${v}</span></div>`)
    .join('');

  document.getElementById('reportModal').classList.add('show');
}

function downloadReport() {
  if (!lastResults) return;
  const r   = lastResults;
  const now = new Date().toLocaleString();
  const txt =
`GEOGUARD X — DAMAGE ASSESSMENT REPORT
========================================
Generated  : ${now}
Disaster   : ${r.disaster}
Model      : YOLOv8-Seg

DAMAGE SUMMARY
--------------
Total Detections : ${r.total}
Critical         : ${r.critPct}% (${r.critical} structures)
Moderate         : ${r.modPct}%  (${r.moderate} structures)
Minor / Intact   : ${r.minPct}%  (${r.minor} structures)

INFRASTRUCTURE
--------------
Area Analyzed : ${r.area} km²
Roads Damaged : ${r.roads} km
Flooded Area  : ${r.flooded}%
Confidence    : ${r.conf}%

RECOMMENDATION
--------------
${r.critPct > 25
  ? 'IMMEDIATE emergency response required. Deploy relief teams to critical zones.'
  : 'Urgent relief deployment recommended. Monitor critical structures closely.'}

--
GeoGuard X — AI/ML + IT + Civil Engineering Project
`;
  const a    = document.createElement('a');
  a.href     = 'data:text/plain;charset=utf-8,' + encodeURIComponent(txt);
  a.download = 'geoguardx_report.txt';
  a.click();
}

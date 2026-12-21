const SAMPLES = {
  alibi: "I don't really remember much, to be honest. I think I was maybe at home, or something like that. I never saw anyone. I didn't do anything. Trust me, I would never hurt anyone. It was just a normal night, you know?",
  honest: "On Friday the 14th I left the office at 6:40 p.m. and walked to the parking garage on Third Street. I saw my neighbor, Dana, near the elevator and we talked for about ten minutes. I remember because she was carrying a large blue box and it slipped. I got home around 7:15 and made pasta.",
  corporate: "The company has always acted with complete integrity. We never received any such instruction. To be clear, no funds were transferred, and nobody was aware of anything unusual. Trust me, we would never do anything like that.",
  neutral: "The meeting is scheduled for Tuesday at 10 a.m. in the north conference room. Please bring the quarterly report and a copy of the budget summary."
};

const COMPARE_SAMPLES = {
  diverging: [
    "On Friday I left the office at 6:40 p.m. and drove to the garage on Third Street. I saw Dana near the elevator and we spoke for ten minutes.",
    "I think it was Friday, maybe around seven. I walked to the parking garage and saw a man near the stairs. I didn't really talk to anyone."
  ],
  matching: [SAMPLES.honest, SAMPLES.honest]
};

const LABELS = {
  hedging: "Hedging",
  distancing: "Distancing",
  overclaim: "Credibility appeals",
  absolutes: "Absolutes",
  denial: "Negation",
  filler: "Filler",
  self_correction: "Memory repair",
  sensory: "Sensory detail",
  temporal: "Time anchors",
  detail: "Concrete detail",
  self_reference: "Self-reference",
  sentence_length: "Sentence length",
  lexical_diversity: "Lexical range",
  passive: "Passive framing"
};

const CUE_COLORS = {
  hedging: "amber",
  distancing: "violet",
  overclaim: "rose",
  absolutes: "orange",
  denial: "blue",
  filler: "slate",
  self_correction: "green",
  sensory: "teal",
  temporal: "cyan",
  detail: "lime",
  self_reference: "indigo",
  sentence_length: "pink",
  lexical_diversity: "mint",
  passive: "violet"
};

const LEVEL_COLORS = {
  low: "#5eead4",
  mid: "#fbbf24",
  high: "#fb923c",
  max: "#fb7185"
};

const $ = (id) => document.getElementById(id);

const statement = $("statement");
const analyzeBtn = $("analyzeBtn");
const analyzeError = $("analyzeError");
const resultPanel = $("resultPanel");
const resultEmpty = $("resultEmpty");
const resultBody = $("resultBody");
const cueList = $("cueList");
const annotated = $("annotated");
const legend = $("legend");
const metrics = $("metrics");

const accountA = $("accountA");
const accountB = $("accountB");
const compareBtn = $("compareBtn");
const compareError = $("compareError");
const comparePanel = $("comparePanel");
const compareEmpty = $("compareEmpty");
const compareBody = $("compareBody");

let analyzeBusy = false;
let compareBusy = false;
let toastTimer = 0;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function toast(message) {
  const node = $("toast");
  node.textContent = message;
  node.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove("is-visible"), 4200);
}

function countWords(text) {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

function updateCounts() {
  $("charCount").textContent = statement.value.length;
  $("wordCount").textContent = countWords(statement.value);
}

function buildTicks(groupId) {
  const group = $(groupId);
  if (!group) return;
  const ns = "http://www.w3.org/2000/svg";
  for (let i = 0; i <= 10; i += 1) {
    const angle = ((-180 + i * 18) * Math.PI) / 180;
    const line = document.createElementNS(ns, "line");
    line.setAttribute("x1", (130 + Math.cos(angle) * 93).toFixed(2));
    line.setAttribute("y1", (124 + Math.sin(angle) * 93).toFixed(2));
    line.setAttribute("x2", (130 + Math.cos(angle) * 100).toFixed(2));
    line.setAttribute("y2", (124 + Math.sin(angle) * 100).toFixed(2));
    if (i % 5 === 0) line.classList.add("major");
    group.appendChild(line);
  }
}

function renderGauge(score, level) {
  const color = LEVEL_COLORS[level] || LEVEL_COLORS.low;
  resultPanel.style.setProperty("--score-color", color);
  const length = Math.PI * 100;
  $("gaugeFill").style.strokeDashoffset = (length * (1 - score / 100)).toFixed(2);
  $("needle").style.transform = `rotate(${(-90 + score * 1.8).toFixed(2)}deg)`;
  $("gaugeScore").textContent = score;
}

function signed(value) {
  if (value > 0) return `+${value.toFixed(1)}`;
  if (value < 0) return `\u2212${Math.abs(value).toFixed(1)}`;
  return "0.0";
}

function renderCues(cues) {
  cueList.textContent = "";
  $("cueCount").textContent = `${cues.length} ACTIVE`;

  cues.forEach((cue) => {
    const card = el("div", `cue${cue.direction === "truth" ? " truth" : ""}`);
    const top = el("div", "cue-top");
    top.append(
      el("i", `dot-${CUE_COLORS[cue.key] || "slate"}`),
      el("span", "cue-name", cue.label),
      el("span", "cue-count", cue.count_label || `${cue.count} ${cue.count === 1 ? "hit" : "hits"}`),
      el("span", "cue-score", signed(cue.contribution))
    );

    const bar = el("div", "cue-bar");
    const fill = el("span");
    bar.appendChild(fill);
    card.append(top, bar, el("p", "cue-blurb", cue.blurb));

    if (cue.examples && cue.examples.length) {
      const examples = el("div", "cue-examples");
      cue.examples.forEach((example) => examples.appendChild(el("span", "", example)));
      card.appendChild(examples);
    }

    cueList.appendChild(card);
    requestAnimationFrame(() => {
      const width = Math.max(6, Math.min(100, (Math.abs(cue.contribution) / 15) * 100));
      fill.style.width = `${width}%`;
    });
  });
}

function renderAnnotated(text, highlights) {
  annotated.textContent = "";
  if (!highlights.length) {
    annotated.appendChild(el("span", "", "No cue phrases detected in this statement."));
    annotated.style.color = "var(--dim)";
    return;
  }
  annotated.style.color = "";

  const fragment = document.createDocumentFragment();
  let cursor = 0;
  highlights.forEach((hit) => {
    if (hit.start > cursor) {
      fragment.appendChild(document.createTextNode(text.slice(cursor, hit.start)));
    }
    const mark = el("mark", `hl-${hit.color}`, text.slice(hit.start, hit.end));
    mark.title = `${LABELS[hit.category] || hit.category}: ${hit.text}`;
    fragment.appendChild(mark);
    cursor = hit.end;
  });
  fragment.appendChild(document.createTextNode(text.slice(cursor)));
  annotated.appendChild(fragment);
}

function renderLegend(highlights) {
  legend.textContent = "";
  const seen = new Set();
  highlights.forEach((hit) => {
    if (seen.has(hit.category)) return;
    seen.add(hit.category);
    const item = el("span");
    item.append(el("i", `dot-${hit.color}`), document.createTextNode(LABELS[hit.category] || hit.category));
    legend.appendChild(item);
  });
}

function renderMetrics(data) {
  metrics.textContent = "";
  const items = [
    ["Words", data.metrics.words],
    ["Sentences", data.metrics.sentences],
    ["Avg length", data.metrics.avgSentence],
    ["First person", data.metrics.firstPerson],
    ["Numbers", data.metrics.numbers]
  ];
  items.forEach(([label, value]) => {
    const cell = el("div", "metric");
    cell.append(el("label", "", label), el("strong", "", String(value)));
    metrics.appendChild(cell);
  });
}

function renderResult(data) {
  renderGauge(data.score, data.level);

  const pill = $("verdictPill");
  pill.textContent = data.verdict.toUpperCase();
  $("verdictSummary").textContent = data.summary;
  $("confidenceValue").textContent = `${data.confidence}%`;
  $("confidenceBar").style.width = `${data.confidence}%`;
  $("confidenceNote").textContent =
    data.metrics.words < 30
      ? `Short statement: ${data.metrics.words} words. Confidence is limited by length.`
      : `Estimated from ${data.metrics.words} words across ${data.cues.length} active cue families.`;

  renderCues(data.cues);
  renderAnnotated(statement.value.trim(), data.highlights);
  renderLegend(data.highlights);
  renderMetrics(data);
}

async function runAnalyze() {
  const text = statement.value.trim();
  analyzeError.textContent = "";
  if (!text) {
    analyzeError.textContent = "Add a statement before analyzing.";
    statement.focus();
    return;
  }
  if (analyzeBusy) return;

  analyzeBusy = true;
  analyzeBtn.disabled = true;
  analyzeBtn.classList.add("is-loading");
  analyzeBtn.querySelector(".btn-label").textContent = "Reading signals";
  resultPanel.classList.add("scanning");
  const started = performance.now();

  try {
    if (!window.AstraAnalyzer) throw new Error("Analysis engine failed to load.");
    const data = window.AstraAnalyzer.analyze(text);

    await delay(Math.max(0, 620 - (performance.now() - started)));
    const firstResult = resultBody.hidden;
    renderResult(data);
    resultEmpty.hidden = true;
    resultBody.hidden = false;
    if (firstResult && window.innerWidth <= 1080) {
      resultPanel.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  } catch (error) {
    toast(error.message || "Could not reach the analysis engine.");
    analyzeError.textContent = error.message || "Could not reach the analysis engine.";
  } finally {
    analyzeBusy = false;
    analyzeBtn.disabled = false;
    analyzeBtn.classList.remove("is-loading");
    analyzeBtn.querySelector(".btn-label").textContent = "Analyze statement";
    resultPanel.classList.remove("scanning");
  }
}

function tokens(container, values, emptyLabel) {
  container.textContent = "";
  if (!values || !values.length) {
    container.appendChild(el("span", "token empty-token", emptyLabel));
    return;
  }
  values.forEach((value) => container.appendChild(el("span", "token", value)));
}

function renderCompare(data) {
  const color =
    data.divergence < 40 ? LEVEL_COLORS.low : data.divergence < 65 ? LEVEL_COLORS.mid : LEVEL_COLORS.max;
  comparePanel.style.setProperty("--score-color", color);

  $("divergenceValue").textContent = data.divergence;
  const pill = $("divergencePill");
  pill.textContent =
    data.divergence < 40 ? "ALIGNED ACCOUNTS" : data.divergence < 65 ? "PARTIAL DIVERGENCE" : "HIGH DIVERGENCE";

  const overlap = Math.round(data.jaccard * 100);
  $("divergenceSummary").textContent =
    data.divergence < 40
      ? `The accounts share ${overlap}% of their content vocabulary. Their versions track closely.`
      : data.divergence < 65
        ? `The accounts share ${overlap}% of their content vocabulary. Some details diverge.`
        : `The accounts share only ${overlap}% of their content vocabulary. Compare the exclusive details before drawing conclusions.`;

  const a = data.exclusiveCountA ?? data.exclusiveA.length;
  const shared = data.sharedCount ?? data.shared.length;
  const b = data.exclusiveCountB ?? data.exclusiveB.length;
  const total = Math.max(a + shared + b, 1);
  $("splitA").style.width = `${(a / total) * 100}%`;
  $("splitShared").style.width = `${(shared / total) * 100}%`;
  $("splitB").style.width = `${(b / total) * 100}%`;

  $("sharedCount").textContent = `${data.shared.length} TERMS`;
  tokens($("sharedCloud"), data.shared, "No shared content words.");
  tokens($("exclusiveA"), data.exclusiveA, "No unique terms.");
  tokens($("exclusiveB"), data.exclusiveB, "No unique terms.");

  const conflicts = $("numberConflicts");
  conflicts.textContent = "";
  const rows = [
    ["A only", data.numbersOnlyA],
    ["B only", data.numbersOnlyB]
  ].filter(([, values]) => values.length);

  if (!rows.length) {
    conflicts.appendChild(el("span", "token empty-token", "No numeric conflicts."));
  } else {
    rows.forEach(([label, values]) => {
      const row = el("div", "conflict-row");
      row.append(el("b", "", label), document.createTextNode(values.join(" · ")));
      conflicts.appendChild(row);
    });
  }

  tokens($("entitiesA"), data.entitiesA, "No named references.");
  tokens($("entitiesB"), data.entitiesB, "No named references.");
  $("compareNote").textContent = data.disclaimer;
}

async function runCompare() {
  const textA = accountA.value.trim();
  const textB = accountB.value.trim();
  compareError.textContent = "";
  if (!textA || !textB) {
    compareError.textContent = "Add both accounts before comparing.";
    (textA ? accountB : accountA).focus();
    return;
  }
  if (compareBusy) return;

  compareBusy = true;
  compareBtn.disabled = true;
  compareBtn.classList.add("is-loading");
  compareBtn.querySelector(".btn-label").textContent = "Comparing";
  comparePanel.classList.add("scanning");
  const started = performance.now();

  try {
    if (!window.AstraAnalyzer) throw new Error("Analysis engine failed to load.");
    const data = window.AstraAnalyzer.compare(textA, textB);

    await delay(Math.max(0, 620 - (performance.now() - started)));
    const firstResult = compareBody.hidden;
    renderCompare(data);
    compareEmpty.hidden = true;
    compareBody.hidden = false;
    if (firstResult && window.innerWidth <= 1080) {
      comparePanel.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  } catch (error) {
    toast(error.message || "Could not reach the analysis engine.");
    compareError.textContent = error.message || "Could not reach the analysis engine.";
  } finally {
    compareBusy = false;
    compareBtn.disabled = false;
    compareBtn.classList.remove("is-loading");
    compareBtn.querySelector(".btn-label").textContent = "Compare accounts";
    comparePanel.classList.remove("scanning");
  }
}

const VIEWS = ["statement", "compare", "face"];

function setView(view) {
  if (!VIEWS.includes(view)) view = "statement";
  if (view !== "face" && faceState.running) stopFaceScan();
  document.querySelectorAll(".tab").forEach((tab) => {
    const active = tab.dataset.view === view;
    tab.classList.toggle("is-active", active);
    tab.setAttribute("aria-selected", String(active));
  });
  document.querySelectorAll(".view").forEach((section) => {
    const active = section.id === `view-${view}`;
    section.hidden = !active;
    section.classList.toggle("is-active", active);
  });
  if (location.hash !== `#${view}`) history.replaceState(null, "", `#${view}`);
}

function bindEvents() {
  statement.addEventListener("input", updateCounts);

  document.querySelectorAll(".chip[data-sample]").forEach((chip) => {
    chip.addEventListener("click", () => {
      statement.value = SAMPLES[chip.dataset.sample] || "";
      updateCounts();
      runAnalyze();
    });
  });

  document.querySelectorAll(".chip[data-compare]").forEach((chip) => {
    chip.addEventListener("click", () => {
      const pair = COMPARE_SAMPLES[chip.dataset.compare];
      if (!pair) return;
      [accountA.value, accountB.value] = pair;
      runCompare();
    });
  });

  analyzeBtn.addEventListener("click", runAnalyze);
  compareBtn.addEventListener("click", runCompare);

  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => setView(tab.dataset.view));
  });

  [statement, accountA, accountB].forEach((field) => {
    field.addEventListener("keydown", (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
        event.preventDefault();
        if (field === statement) runAnalyze();
        else runCompare();
      }
    });
  });
}

function startStarfield() {
  const canvas = $("stars");
  const context = canvas.getContext("2d");
  if (!context) return;

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  let stars = [];
  let width = 0;
  let height = 0;

  function resize() {
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.min(180, Math.floor((width * height) / 12000));
    stars = Array.from({ length: count }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: Math.random() * 1.2 + 0.25,
      alpha: Math.random() * 0.45 + 0.08,
      speed: Math.random() * 0.045 + 0.006,
      phase: Math.random() * Math.PI * 2
    }));
  }

  function draw(time) {
    context.clearRect(0, 0, width, height);
    stars.forEach((star) => {
      const twinkle = Math.sin(time * 0.0007 + star.phase) * 0.12;
      context.beginPath();
      context.fillStyle = `rgba(196, 218, 245, ${Math.max(0.03, star.alpha + twinkle)})`;
      context.arc(star.x, star.y, star.r, 0, Math.PI * 2);
      context.fill();
      if (!reduceMotion) {
        star.y -= star.speed;
        if (star.y < -2) {
          star.y = height + 2;
          star.x = Math.random() * width;
        }
      }
    });
    if (!reduceMotion) requestAnimationFrame(draw);
  }

  resize();
  window.addEventListener("resize", resize);
  requestAnimationFrame(draw);
}

/* ---------- face scan ---------- */

const FACE_CDN = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";
const FACE_MODEL_URL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const FACE_MAX_POINTS = 120;
const FACE_BASELINE_MS = 4000;

const FACE_BANDS = {
  low: {
    label: "LOW SIGNAL",
    text: "Facial movement is close to your baseline. No strong incongruence markers."
  },
  mid: {
    label: "MIXED SIGNAL",
    text: "Some markers are drifting above baseline. Normal variation is common."
  },
  high: {
    label: "ELEVATED SIGNAL",
    text: "Several markers are elevated above baseline. Treat this as a prompt, not proof."
  },
  max: {
    label: "HIGH SIGNAL",
    text: "Multiple markers sit well above baseline. This still does not prove deception."
  }
};

const FACE_METRIC_DEFS = [
  { key: "gaze", label: "Gaze drift", risk: true },
  { key: "head", label: "Head stability", risk: false },
  { key: "blink", label: "Blink rate", risk: false },
  { key: "brow", label: "Brow tension", risk: true },
  { key: "mouth", label: "Mouth tension", risk: true },
  { key: "asym", label: "Asymmetry", risk: true }
];

const faceState = {
  running: false,
  raf: 0,
  stream: null,
  objectUrl: null,
  landmarker: null,
  connections: null,
  modelPromise: null,
  starting: false,
  startToken: 0,
  lastDetect: 0,
  sessionStart: 0,
  calibrationMs: 0,
  lastCalFrame: 0,
  calSamples: [],
  baseline: null,
  display: 0,
  target: 0,
  level: "low",
  history: [],
  lastHistory: 0,
  lastStats: 0,
  lastUi: 0,
  blinkCount: 0,
  blinkOn: false,
  blinkRate: 0,
  headWindow: [],
  microWindow: [],
  frameTimes: [],
  lastLandmarks: null,
  final: null
};

const faceMetricNodes = new Map();

function faceClamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function faceStd(values) {
  if (values.length < 2) return 0;
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

function hexToRgba(hex, alpha) {
  const value = parseInt(hex.slice(1), 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
}

function buildFaceMetrics() {
  const wrap = $("faceMetrics");
  if (!wrap || wrap.dataset.built) return;
  FACE_METRIC_DEFS.forEach((def) => {
    const card = el("div", "face-metric");
    card.dataset.metric = def.key;
    const top = el("div", "face-metric-top");
    const value = el("strong", "", "—");
    top.append(el("span", "", def.label), value);
    const bar = el("div", "face-metric-bar");
    const fill = el("span");
    bar.appendChild(fill);
    card.append(top, bar);
    wrap.appendChild(card);
    faceMetricNodes.set(def.key, { card, value, fill, risk: def.risk });
  });
  wrap.dataset.built = "1";
}

function updateFaceMetric(key, text, percent, risk) {
  const node = faceMetricNodes.get(key);
  if (!node) return;
  node.value.textContent = text;
  node.fill.style.width = `${faceClamp(percent, 0, 100).toFixed(1)}%`;
  node.card.classList.toggle("is-hot", Boolean(risk) && percent > 68);
  node.card.classList.toggle("is-max", Boolean(risk) && percent > 86);
}

function setFaceStatus(text, warn) {
  const node = $("faceStatus");
  if (!node) return;
  node.textContent = text;
  node.classList.toggle("is-warn", Boolean(warn));
}

function syncCameraAspect(video) {
  if (!video || !video.videoWidth || !video.videoHeight) return;
  const ratio = faceClamp(video.videoWidth / video.videoHeight, 0.95, 1.9);
  $("cameraFrame").style.aspectRatio = String(ratio);
}

function showFaceLoading(text) {
  const overlay = $("cameraLoading");
  if (!overlay) return;
  $("loadingText").textContent = text;
  overlay.hidden = false;
}

function hideFaceLoading() {
  const overlay = $("cameraLoading");
  if (overlay) overlay.hidden = true;
}

function explainFaceError(error) {
  const name = error && error.name;
  if (name === "NotAllowedError") {
    return "Camera permission was denied. Allow access in the browser, or upload a clip instead.";
  }
  if (name === "NotFoundError") {
    return "No camera was found. Upload a clip instead.";
  }
  if (name === "NotReadableError") {
    return "The camera is in use by another app. Close it and try again.";
  }
  if (/model|import|fetch|network|wasm/i.test(error && error.message ? error.message : "")) {
    return "The face model could not load. Check your connection and try again.";
  }
  return (error && error.message) || "The face scan could not start.";
}

async function ensureFaceModel() {
  if (faceState.landmarker) return faceState.landmarker;
  if (!faceState.modelPromise) {
    faceState.modelPromise = (async () => {
      const module = await import(`${FACE_CDN}/vision_bundle.mjs`);
      const fileset = await module.FilesetResolver.forVisionTasks(`${FACE_CDN}/wasm`);
      const baseOptions = { modelAssetPath: FACE_MODEL_URL, delegate: "GPU" };
      const options = {
        baseOptions,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: false,
        runningMode: "VIDEO",
        numFaces: 1
      };
      let landmarker;
      try {
        landmarker = await module.FaceLandmarker.createFromOptions(fileset, options);
      } catch (gpuError) {
        baseOptions.delegate = "CPU";
        landmarker = await module.FaceLandmarker.createFromOptions(fileset, options);
      }
      faceState.landmarker = landmarker;
      faceState.connections = {
        tess: module.FaceLandmarker.FACE_LANDMARKS_TESSELATION,
        oval: module.FaceLandmarker.FACE_LANDMARKS_FACE_OVAL,
        lips: module.FaceLandmarker.FACE_LANDMARKS_LIPS,
        leftEye: module.FaceLandmarker.FACE_LANDMARKS_LEFT_EYE,
        rightEye: module.FaceLandmarker.FACE_LANDMARKS_RIGHT_EYE,
        leftBrow: module.FaceLandmarker.FACE_LANDMARKS_LEFT_EYEBROW,
        rightBrow: module.FaceLandmarker.FACE_LANDMARKS_RIGHT_EYEBROW,
        leftIris: module.FaceLandmarker.FACE_LANDMARKS_LEFT_IRIS,
        rightIris: module.FaceLandmarker.FACE_LANDMARKS_RIGHT_IRIS
      };
      return landmarker;
    })().catch((error) => {
      faceState.modelPromise = null;
      throw error;
    });
  }
  return faceState.modelPromise;
}

function resetFaceSession() {
  buildFaceMetrics();
  Object.assign(faceState, {
    calibrationMs: 0,
    lastCalFrame: 0,
    calSamples: [],
    baseline: null,
    display: 0,
    target: 0,
    level: "low",
    history: [],
    lastHistory: 0,
    lastStats: 0,
    lastUi: 0,
    blinkCount: 0,
    blinkOn: false,
    blinkRate: 0,
    headWindow: [],
    microWindow: [],
    frameTimes: [],
    lastLandmarks: null,
    final: null
  });
  faceState.sessionStart = performance.now();
  faceState.lastDetect = 0;

  const panel = $("facePanel");
  if (panel) panel.style.setProperty("--score-color", LEVEL_COLORS.low);
  $("baselineValue").textContent = "0%";
  $("baselineBar").style.width = "0%";
  $("faceNote").textContent = "A 4-second neutral sample sets the reference point.";
  $("facePill").textContent = "CALIBRATING";
  $("faceSummary").textContent = "Hold a neutral expression while Astra learns your baseline.";
  $("faceGaugeScore").textContent = "—";
  $("faceGaugeFill").style.strokeDashoffset = (Math.PI * 100).toFixed(2);
  $("faceNeedle").style.transform = "rotate(-90deg)";
  $("faceFps").textContent = "—";
  $("statDuration").textContent = "0s";
  $("statAverage").textContent = "—";
  $("statPeak").textContent = "—";
  FACE_METRIC_DEFS.forEach((def) => updateFaceMetric(def.key, "—", 0, def.risk));
  drawTimeline();
}

function beginFaceScan(source) {
  resetFaceSession();
  faceState.running = true;
  $("cameraFrame").classList.add("is-active");
  $("cameraHud").hidden = false;
  $("liveText").textContent = source === "camera" ? "LIVE" : "CLIP";
  $("stopBtn").disabled = false;
  $("resetBtn").disabled = false;
  $("faceEmpty").hidden = true;
  $("faceBody").hidden = false;
  setFaceStatus(source === "camera" ? "Finding face" : "Reading clip");
  cancelAnimationFrame(faceState.raf);
  faceState.raf = requestAnimationFrame(scanLoop);
}

function stopFaceScan() {
  faceState.startToken += 1;
  faceState.starting = false;
  faceState.running = false;
  cancelAnimationFrame(faceState.raf);

  if (faceState.stream) {
    faceState.stream.getTracks().forEach((track) => track.stop());
    faceState.stream = null;
  }

  const video = $("faceVideo");
  if (video) {
    video.pause();
    video.srcObject = null;
    video.removeAttribute("src");
    video.load();
  }
  if (faceState.objectUrl) {
    URL.revokeObjectURL(faceState.objectUrl);
    faceState.objectUrl = null;
  }

  $("cameraFrame").classList.remove("is-active");
  $("cameraFrame").style.aspectRatio = "16 / 10";
  $("cameraHud").hidden = true;
  $("stopBtn").disabled = true;
  $("resetBtn").disabled = true;
  clearFaceOverlay();
  finalizeFaceStats();

  if (!$("faceBody").hidden) {
    $("faceNote").textContent = faceState.baseline
      ? "Scan stopped. Results are from the last session. Start again to recalibrate."
      : "Scan stopped before the baseline was captured.";
  }
}

function finalizeFaceStats() {
  if (!faceState.sessionStart) return;
  faceState.final = { end: performance.now() };
  updateSessionStats(performance.now());
}

async function startCameraScan() {
  if (faceState.starting) return;
  $("faceError").textContent = "";
  stopFaceScan();
  faceState.starting = true;
  const token = ++faceState.startToken;
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error("Camera access is not available in this browser.");
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false
    });
    faceState.stream = stream;

    const video = $("faceVideo");
    video.srcObject = stream;
    video.loop = false;
    video.muted = true;
    $("cameraMirror").classList.add("is-mirrored");
    await video.play();
    syncCameraAspect(video);

    $("cameraFrame").classList.add("is-active");
    $("stopBtn").disabled = false;
    showFaceLoading("Loading face model…");
    await ensureFaceModel();
    if (token !== faceState.startToken) return;
    hideFaceLoading();
    beginFaceScan("camera");
  } catch (error) {
    hideFaceLoading();
    stopFaceScan();
    const message = explainFaceError(error);
    $("faceError").textContent = message;
    toast(message);
  } finally {
    if (token === faceState.startToken) faceState.starting = false;
  }
}

async function startVideoScan(file) {
  if (faceState.starting) return;
  $("faceError").textContent = "";
  stopFaceScan();
  if (!file) return;
  faceState.starting = true;
  const token = ++faceState.startToken;
  try {
    const video = $("faceVideo");
    const url = URL.createObjectURL(file);
    faceState.objectUrl = url;
    video.srcObject = null;
    video.src = url;
    video.loop = true;
    video.muted = true;
    $("cameraMirror").classList.remove("is-mirrored");
    await video.play();
    syncCameraAspect(video);

    $("cameraFrame").classList.add("is-active");
    $("stopBtn").disabled = false;
    showFaceLoading("Loading face model…");
    await ensureFaceModel();
    if (token !== faceState.startToken) return;
    hideFaceLoading();
    beginFaceScan("video");
  } catch (error) {
    hideFaceLoading();
    stopFaceScan();
    const message = explainFaceError(error);
    $("faceError").textContent = message;
    toast(message);
  } finally {
    if (token === faceState.startToken) faceState.starting = false;
  }
}

function scanLoop(now) {
  if (!faceState.running) return;
  const video = $("faceVideo");
  if (video && video.readyState >= 2) {
    if (now - faceState.lastDetect > 55) {
      faceState.lastDetect = now;
      try {
        const result = faceState.landmarker.detectForVideo(video, now);
        faceState.lastLandmarks = (result.faceLandmarks && result.faceLandmarks[0]) || null;
        handleFaceFrame(result, now);
      } catch (error) {
        console.warn("Face frame failed", error);
      }
    }
    drawFaceCanvas(faceState.lastLandmarks, video, now);
  }
  faceState.raf = requestAnimationFrame(scanLoop);
}

function computeFaceFeatures(landmarks, blendshapes, now) {
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const leftEye = landmarks[33];
  const rightEye = landmarks[263];
  const nose = landmarks[1];
  const forehead = landmarks[10];
  const chin = landmarks[152];
  const eyeMid = { x: (leftEye.x + rightEye.x) / 2, y: (leftEye.y + rightEye.y) / 2 };
  const interocular = Math.max(distance(leftEye, rightEye), 1e-4);
  const yaw = (nose.x - eyeMid.x) / interocular;
  const pitch = (nose.y - eyeMid.y) / interocular;
  const roll = Math.atan2(rightEye.y - leftEye.y, rightEye.x - leftEye.x);
  const faceSize = distance(forehead, chin);

  const blink = ((blendshapes.eyeBlinkLeft || 0) + (blendshapes.eyeBlinkRight || 0)) / 2;
  const openness = Math.max(0.05, 1 - Math.min(1, blink * 1.25));
  const gaze =
    Math.max(
      blendshapes.eyeLookOutLeft || 0,
      blendshapes.eyeLookInLeft || 0,
      blendshapes.eyeLookOutRight || 0,
      blendshapes.eyeLookInRight || 0,
      (blendshapes.eyeLookUpLeft || 0) * 0.55,
      (blendshapes.eyeLookDownLeft || 0) * 0.55,
      (blendshapes.eyeLookUpRight || 0) * 0.55,
      (blendshapes.eyeLookDownRight || 0) * 0.55
    ) * openness;

  const brow =
    ((blendshapes.browDownLeft || 0) + (blendshapes.browDownRight || 0)) * 0.7 +
    (blendshapes.browInnerUp || 0) * 0.5;

  const mouth =
    ((blendshapes.mouthPressLeft || 0) + (blendshapes.mouthPressRight || 0)) * 0.6 +
    ((blendshapes.mouthFrownLeft || 0) + (blendshapes.mouthFrownRight || 0)) * 0.5;

  const asym =
    Math.abs((blendshapes.mouthSmileLeft || 0) - (blendshapes.mouthSmileRight || 0)) +
    Math.abs((blendshapes.browDownLeft || 0) - (blendshapes.browDownRight || 0)) * 0.7 +
    Math.abs((blendshapes.eyeSquintLeft || 0) - (blendshapes.eyeSquintRight || 0)) * 0.5;

  if (blink > 0.55 && !faceState.blinkOn) {
    faceState.blinkCount += 1;
    faceState.blinkOn = true;
  } else if (blink < 0.25) {
    faceState.blinkOn = false;
  }
  const elapsedSeconds = Math.max(1, (now - faceState.sessionStart) / 1000);
  faceState.blinkRate = faceState.blinkCount / (Math.max(6, elapsedSeconds) / 60);

  faceState.headWindow.push({ yaw, pitch, roll });
  if (faceState.headWindow.length > 30) faceState.headWindow.shift();
  const head =
    faceStd(faceState.headWindow.map((value) => value.yaw)) +
    faceStd(faceState.headWindow.map((value) => value.pitch)) +
    faceStd(faceState.headWindow.map((value) => value.roll)) * 0.8;

  const microValue =
    (blendshapes.browInnerUp || 0) * 0.7 +
    (blendshapes.jawOpen || 0) * 0.6 +
    Math.abs((blendshapes.mouthSmileLeft || 0) - (blendshapes.mouthSmileRight || 0)) * 0.4;
  faceState.microWindow.push(microValue);
  if (faceState.microWindow.length > 30) faceState.microWindow.shift();
  const micro = faceStd(faceState.microWindow);

  return {
    gaze,
    head,
    brow,
    mouth,
    asym,
    micro,
    faceSize,
    blinkRate: faceState.blinkRate,
    blink
  };
}

function handleFaceFrame(result, now) {
  const landmarks = result.faceLandmarks && result.faceLandmarks[0];
  if (!landmarks) {
    setFaceStatus("No face detected", true);
    faceState.lastCalFrame = now;
    return;
  }

  const blendshapes = {};
  if (result.faceBlendshapes && result.faceBlendshapes[0]) {
    result.faceBlendshapes[0].categories.forEach((category) => {
      blendshapes[category.categoryName] = category.score;
    });
  }

  const features = computeFaceFeatures(landmarks, blendshapes, now);

  faceState.frameTimes.push(now);
  if (faceState.frameTimes.length > 90) faceState.frameTimes.shift();

  if (features.faceSize < 0.1) {
    setFaceStatus("Move closer", true);
    faceState.lastCalFrame = now;
    updateFaceMetrics(features);
    return;
  }

  if (!faceState.baseline) {
    const delta = faceState.lastCalFrame ? Math.min(250, now - faceState.lastCalFrame) : 0;
    faceState.lastCalFrame = now;
    faceState.calibrationMs += delta;
    faceState.calSamples.push(features);
    if (faceState.calSamples.length > 300) faceState.calSamples.shift();

    const progress = Math.min(1, faceState.calibrationMs / FACE_BASELINE_MS);
    updateCalibrationUi(progress);
    updateFaceMetrics(features);

    if (progress >= 1 && faceState.calSamples.length >= 10) {
      faceState.baseline = buildFaceBaseline(faceState.calSamples);
      setFaceStatus("Tracking");
      $("facePill").textContent = "CALIBRATING";
      $("faceSummary").textContent = "Baseline locked. Watching for deviations.";
      $("faceNote").textContent = `Baseline captured from ${faceState.calSamples.length} frames. Signal is relative to this session.`;
    }
    if (now - faceState.lastUi > 120) {
      faceState.lastUi = now;
      $("faceFps").textContent = `${faceFps(now)} FPS`;
    }
    return;
  }

  setFaceStatus("Tracking");
  faceState.target = faceTargetScore(features, now);
  faceState.display += (faceState.target - faceState.display) * 0.12;
  faceState.display = faceClamp(faceState.display, 0, 100);
  faceState.level = faceLevel(faceState.display);

  if (now - faceState.lastUi > 100) {
    faceState.lastUi = now;
    renderFaceReadout(faceState.display, faceState.level);
    $("faceFps").textContent = `${faceFps(now)} FPS`;
  }
  updateFaceMetrics(features);

  if (now - faceState.lastHistory > 500) {
    faceState.lastHistory = now;
    faceState.history.push({ t: now, score: faceState.display });
    if (faceState.history.length > FACE_MAX_POINTS) faceState.history.shift();
    drawTimeline();
  }
  if (now - faceState.lastStats > 1000) {
    faceState.lastStats = now;
    updateSessionStats(now);
  }
}

function buildFaceBaseline(samples) {
  const keys = ["gaze", "head", "brow", "mouth", "asym", "micro"];
  const mean = {};
  const deviation = {};
  keys.forEach((key) => {
    const values = samples.map((sample) => sample[key]);
    mean[key] = values.reduce((sum, value) => sum + value, 0) / values.length;
    deviation[key] = faceStd(values);
  });
  return { mean, deviation, count: samples.length };
}

function faceTargetScore(features, now) {
  const baseline = faceState.baseline;
  const z = (key, floor) =>
    faceClamp((features[key] - baseline.mean[key]) / Math.max(baseline.deviation[key], floor), 0, 3);

  const elapsed = (now - faceState.sessionStart) / 1000;
  const blinkDeviation = elapsed > 8 ? Math.min(1.8, Math.abs(features.blinkRate - 17) / 16) : 0;
  const raw =
    z("gaze", 0.04) * 0.25 +
    z("head", 0.012) * 0.2 +
    z("brow", 0.03) * 0.18 +
    z("mouth", 0.025) * 0.15 +
    z("asym", 0.025) * 0.08 +
    z("micro", 0.02) * 0.06 +
    blinkDeviation * 0.08;

  return faceClamp(8 + raw * 30, 3, 96);
}

function faceLevel(score) {
  if (score < 35) return "low";
  if (score < 60) return "mid";
  if (score < 80) return "high";
  return "max";
}

function renderFaceReadout(score, level) {
  const color = LEVEL_COLORS[level] || LEVEL_COLORS.low;
  $("facePanel").style.setProperty("--score-color", color);
  $("faceGaugeFill").style.strokeDashoffset = (Math.PI * 100 * (1 - score / 100)).toFixed(2);
  $("faceNeedle").style.transform = `rotate(${(-90 + score * 1.8).toFixed(2)}deg)`;
  $("faceGaugeScore").textContent = Math.round(score);
  $("facePill").textContent = FACE_BANDS[level].label;
  $("faceSummary").textContent = FACE_BANDS[level].text;
}

function updateCalibrationUi(progress) {
  $("baselineValue").textContent = `${Math.round(progress * 100)}%`;
  $("baselineBar").style.width = `${progress * 100}%`;
  $("facePill").textContent = "CALIBRATING";
  $("faceSummary").textContent = "Hold a neutral expression while Astra learns your baseline.";
  $("faceNote").textContent =
    progress < 1
      ? `Hold still and neutral. ${Math.max(1, Math.ceil(FACE_BASELINE_MS / 1000 - progress * (FACE_BASELINE_MS / 1000)))}s remaining.`
      : "Baseline locked. Signal is relative to this session.";
}

function faceRelativeMetric(features, key, floor) {
  const baseline = faceState.baseline;
  if (!baseline) return null;
  const z = faceClamp((features[key] - baseline.mean[key]) / Math.max(baseline.deviation[key], floor), 0, 3);
  return faceClamp((z / 2) * 100, 0, 100);
}

function updateFaceMetrics(features) {
  const gazeRelative = faceRelativeMetric(features, "gaze", 0.04);
  const browRelative = faceRelativeMetric(features, "brow", 0.03);
  const mouthRelative = faceRelativeMetric(features, "mouth", 0.025);
  const asymRelative = faceRelativeMetric(features, "asym", 0.025);

  const gaze = gazeRelative === null ? faceClamp(features.gaze * 170, 0, 100) : gazeRelative;
  const head = faceClamp(100 - features.head * 900, 0, 100);
  const brow = browRelative === null ? faceClamp(features.brow * 120, 0, 100) : browRelative;
  const mouth = mouthRelative === null ? faceClamp(features.mouth * 150, 0, 100) : mouthRelative;
  const asym = asymRelative === null ? faceClamp(features.asym * 120, 0, 100) : asymRelative;
  const blink = faceClamp((Math.abs(features.blinkRate - 17) / 22) * 100, 0, 100);

  updateFaceMetric("gaze", `${Math.round(gaze)}%`, gaze, true);
  updateFaceMetric("head", `${Math.round(head)}%`, head, false);
  updateFaceMetric(
    "blink",
    features.blinkRate > 0 ? `${Math.round(features.blinkRate)}/min` : "—",
    blink,
    false
  );
  updateFaceMetric("brow", `${Math.round(brow)}%`, brow, true);
  updateFaceMetric("mouth", `${Math.round(mouth)}%`, mouth, true);
  updateFaceMetric("asym", `${Math.round(asym)}%`, asym, true);
}

function faceFps(now) {
  return faceState.frameTimes.filter((time) => now - time < 1000).length;
}

function drawFaceCanvas(landmarks, video, now) {
  const canvas = $("faceOverlay");
  if (!canvas || !video || !video.videoWidth) return;
  const rect = canvas.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.round(rect.width);
  const height = Math.round(rect.height);
  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  }

  const context = canvas.getContext("2d");
  context.setTransform(dpr, 0, 0, dpr, 0, 0);
  context.clearRect(0, 0, width, height);

  const scale = Math.min(width / video.videoWidth, height / video.videoHeight);
  const drawWidth = video.videoWidth * scale;
  const drawHeight = video.videoHeight * scale;
  const offsetX = (width - drawWidth) / 2;
  const offsetY = (height - drawHeight) / 2;
  context.drawImage(video, offsetX, offsetY, drawWidth, drawHeight);
  context.fillStyle = "rgba(4, 7, 12, 0.2)";
  context.fillRect(offsetX, offsetY, drawWidth, drawHeight);
  if (!landmarks) return;

  const x = (index) => offsetX + landmarks[index].x * drawWidth;
  const y = (index) => offsetY + landmarks[index].y * drawHeight;

  const connections = faceState.connections;
  if (connections) {
    const stroke = (edges, color, lineWidth) => {
      context.strokeStyle = color;
      context.lineWidth = lineWidth;
      context.beginPath();
      edges.forEach((edge) => {
        context.moveTo(x(edge.start), y(edge.start));
        context.lineTo(x(edge.end), y(edge.end));
      });
      context.stroke();
    };
    stroke(connections.tess, "rgba(94, 234, 212, 0.14)", 0.8);
    stroke(connections.oval, "rgba(94, 234, 212, 0.9)", 1.4);
    stroke(connections.lips, "rgba(167, 139, 250, 0.85)", 1.4);
    stroke(connections.leftEye, "rgba(94, 234, 212, 0.95)", 1.3);
    stroke(connections.rightEye, "rgba(94, 234, 212, 0.95)", 1.3);
    stroke(connections.leftBrow, "rgba(251, 191, 36, 0.8)", 1.2);
    stroke(connections.rightBrow, "rgba(251, 191, 36, 0.8)", 1.2);

    context.fillStyle = "rgba(103, 232, 249, 0.9)";
    const irisPoints = new Set([
      ...connections.leftIris.map((edge) => edge.start),
      ...connections.rightIris.map((edge) => edge.start)
    ]);
    irisPoints.forEach((index) => {
      context.beginPath();
      context.arc(x(index), y(index), 1.4, 0, Math.PI * 2);
      context.fill();
    });
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  landmarks.forEach((point, index) => {
    if (index > 467) return;
    const px = x(index);
    const py = y(index);
    if (px < minX) minX = px;
    if (py < minY) minY = py;
    if (px > maxX) maxX = px;
    if (py > maxY) maxY = py;
  });
  const bracket = 14;
  context.strokeStyle = "rgba(94, 234, 212, 0.9)";
  context.lineWidth = 1.4;
  context.beginPath();
  context.moveTo(minX, minY + bracket);
  context.lineTo(minX, minY);
  context.lineTo(minX + bracket, minY);
  context.moveTo(maxX - bracket, minY);
  context.lineTo(maxX, minY);
  context.lineTo(maxX, minY + bracket);
  context.moveTo(maxX, maxY - bracket);
  context.lineTo(maxX, maxY);
  context.lineTo(maxX - bracket, maxY);
  context.moveTo(minX + bracket, maxY);
  context.lineTo(minX, maxY);
  context.lineTo(minX, maxY - bracket);
  context.stroke();

  const scanY = offsetY + (((now || 0) % 3600) / 3600) * drawHeight;
  context.strokeStyle = "rgba(94, 234, 212, 0.28)";
  context.lineWidth = 1;
  context.beginPath();
  context.moveTo(offsetX, scanY);
  context.lineTo(offsetX + drawWidth, scanY);
  context.stroke();
}

function clearFaceOverlay() {
  const canvas = $("faceOverlay");
  if (!canvas) return;
  const context = canvas.getContext("2d");
  context.clearRect(0, 0, canvas.width, canvas.height);
}

function updateSessionStats(now) {
  const end = faceState.running ? now : faceState.final ? faceState.final.end : now;
  const duration = Math.max(0, (end - faceState.sessionStart) / 1000);
  $("statDuration").textContent = `${Math.round(duration)}s`;

  const scores = faceState.history.map((point) => point.score);
  if (!scores.length) {
    $("statAverage").textContent = "—";
    $("statPeak").textContent = "—";
    return;
  }
  const average = scores.reduce((sum, value) => sum + value, 0) / scores.length;
  $("statAverage").textContent = `${Math.round(average)}%`;
  $("statPeak").textContent = `${Math.round(Math.max(...scores))}%`;
}

function drawTimeline() {
  const canvas = $("timeline");
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(1, Math.round(rect.width));
  const height = 110;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  }
  const context = canvas.getContext("2d");
  context.setTransform(dpr, 0, 0, dpr, 0, 0);
  context.clearRect(0, 0, width, height);

  context.strokeStyle = "rgba(148, 163, 184, 0.10)";
  context.lineWidth = 1;
  [0.25, 0.5, 0.75].forEach((position) => {
    const y = 8 + (height - 16) * position;
    context.beginPath();
    context.moveTo(0, y);
    context.lineTo(width, y);
    context.stroke();
  });
  context.fillStyle = "rgba(100, 116, 139, 0.8)";
  context.font = "8px 'JetBrains Mono', monospace";
  context.fillText("100", 6, 12);
  context.fillText("0", 6, height - 5);

  const data = faceState.history;
  if (data.length < 2) {
    context.fillStyle = "#64748b";
    context.font = "10px 'JetBrains Mono', monospace";
    const label = faceState.baseline ? "Collecting signal…" : "Awaiting baseline…";
    context.fillText(label, width / 2 - 54, height / 2 + 3);
    return;
  }

  const color = LEVEL_COLORS[faceState.level] || LEVEL_COLORS.low;
  const step = width / (FACE_MAX_POINTS - 1);
  const px = (index) => width - (data.length - 1 - index) * step;
  const py = (value) => 8 + (height - 16) * (1 - value / 100);

  context.beginPath();
  context.moveTo(px(0), height - 8);
  data.forEach((point, index) => context.lineTo(px(index), py(point.score)));
  context.lineTo(px(data.length - 1), height - 8);
  context.closePath();
  const gradient = context.createLinearGradient(0, 8, 0, height - 8);
  gradient.addColorStop(0, hexToRgba(color, 0.28));
  gradient.addColorStop(1, hexToRgba(color, 0.02));
  context.fillStyle = gradient;
  context.fill();

  context.beginPath();
  data.forEach((point, index) => {
    const x = px(index);
    const y = py(point.score);
    if (index === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  });
  context.strokeStyle = color;
  context.lineWidth = 1.6;
  context.lineJoin = "round";
  context.stroke();
}

function bindFaceEvents() {
  $("startCameraBtn").addEventListener("click", startCameraScan);
  $("uploadBtn").addEventListener("click", () => $("videoFile").click());
  $("videoFile").addEventListener("change", (event) => {
    const file = event.target.files && event.target.files[0];
    event.target.value = "";
    if (file) startVideoScan(file);
  });
  $("stopBtn").addEventListener("click", stopFaceScan);
  $("resetBtn").addEventListener("click", () => {
    if (!faceState.running) return;
    resetFaceSession();
    setFaceStatus("Finding face");
  });
  window.addEventListener("resize", drawTimeline);
  window.addEventListener("beforeunload", () => {
    if (faceState.stream) faceState.stream.getTracks().forEach((track) => track.stop());
  });
}

buildTicks("gaugeTicks");
buildTicks("faceGaugeTicks");
bindEvents();
bindFaceEvents();
setView(VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : "statement");
buildFaceMetrics();
updateCounts();
startStarfield();

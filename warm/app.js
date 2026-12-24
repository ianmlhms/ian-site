import {
  STORAGE_NOTICE_KEY,
  cleanupLegacyStorage,
  computeWorkerCount,
  createInitialState,
  formatTime,
  getRemainingMs,
  setDurationMs,
  startSession,
  stopSession,
  tickSession,
} from './logic.js';

// DOM elements
const discBtn = document.getElementById('discBtn');
const statusText = document.getElementById('statusText');
const timerText = document.getElementById('timerText');
const hintText = document.getElementById('hintText');
const durationGroup = document.getElementById('durationGroup');
const infoBtn = document.getElementById('infoBtn');
const noticeModal = document.getElementById('noticeModal');
const noticeAcceptBtn = document.getElementById('noticeAcceptBtn');
const noticeCancelBtn = document.getElementById('noticeCancelBtn');
const gpuCanvas = document.getElementById('gpuCanvas');

let state = createInitialState();
let workers = [];
let tickIntervalId = null;
let pendingStartAfterNotice = false;

// --- Safe localStorage helpers ---
function getStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function readStorage(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key, value) {
  try {
    if (value === null) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage errors (e.g. private browsing)
  }
}

function hasAcknowledgedNotice() {
  return readStorage(STORAGE_NOTICE_KEY) === '1';
}

// --- Heavy off-screen WebGL load (always on while warming; graceful fallback & context-loss recovery) ---
const gpuLoader = (() => {
  const VS_SRC = `
    attribute vec2 aPos;
    varying vec2 vUv;
    void main() {
      vUv = aPos * 0.5 + 0.5;
      gl_Position = vec4(aPos, 0.0, 1.0);
    }
  `;

  const FS_SRC = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    varying vec2 vUv;
    uniform float uTime;
    void main() {
      vec2 p = vUv * 8.0 - 4.0;
      vec2 q = vec2(p.y * 1.13, -p.x * 0.89);
      float acc = 0.0;
      for (int i = 0; i < 96; i++) {
        float fi = float(i);
        float a = sin(p.x + uTime + fi * 0.29) * cos(p.y - uTime * 0.73 + fi * 0.41);
        float b = sqrt(abs(a * q.x) + 1.0001) + sin(q.y * 1.31 + fi * 0.17 - uTime * 0.5);
        acc += a * b;
        p = vec2(p.x * 0.96 - p.y * 0.28 + a * 0.05, p.x * 0.28 + p.y * 0.96 - a * 0.05);
        q = vec2(q.x * 0.94 + q.y * 0.34, -q.x * 0.34 + q.y * 0.94);
      }
      float v = fract(abs(acc) * 0.137);
      gl_FragColor = vec4(v, 1.0 - v, fract(v * 3.17), 1.0);
    }
  `;

  let gl = null;
  let program = null;
  let buffer = null;
  let uTimeLoc = null;
  let rafId = null;
  let active = false;
  let contextLost = false;
  let unavailable = false;
  let listenersBound = false;

  function clearHandles() {
    program = null;
    buffer = null;
    uTimeLoc = null;
  }

  function bindContextListeners() {
    if (listenersBound || !gpuCanvas) return;
    listenersBound = true;

    gpuCanvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      contextLost = true;
      clearHandles();
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    });

    gpuCanvas.addEventListener('webglcontextrestored', () => {
      contextLost = false;
      if (!active) return;
      if (setupResources()) {
        scheduleNextFrame();
      }
    });
  }

  function compileShader(ctx, type, src) {
    const shader = ctx.createShader(type);
    if (!shader) return null;
    ctx.shaderSource(shader, src);
    ctx.compileShader(shader);
    if (!ctx.getShaderParameter(shader, ctx.COMPILE_STATUS)) {
      ctx.deleteShader(shader);
      return null;
    }
    return shader;
  }

  function setupResources() {
    if (!gl || gl.isContextLost()) return false;
    try {
      const vs = compileShader(gl, gl.VERTEX_SHADER, VS_SRC);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FS_SRC);
      if (!vs || !fs) {
        if (vs) gl.deleteShader(vs);
        if (fs) gl.deleteShader(fs);
        return false;
      }

      const nextProgram = gl.createProgram();
      if (!nextProgram) {
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        return false;
      }

      gl.attachShader(nextProgram, vs);
      gl.attachShader(nextProgram, fs);
      gl.linkProgram(nextProgram);
      gl.deleteShader(vs);
      gl.deleteShader(fs);

      if (!gl.getProgramParameter(nextProgram, gl.LINK_STATUS)) {
        gl.deleteProgram(nextProgram);
        return false;
      }

      const nextBuffer = gl.createBuffer();
      if (!nextBuffer) {
        gl.deleteProgram(nextProgram);
        return false;
      }

      gl.bindBuffer(gl.ARRAY_BUFFER, nextBuffer);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
        gl.STATIC_DRAW
      );

      gl.useProgram(nextProgram);
      const posLoc = gl.getAttribLocation(nextProgram, 'aPos');
      if (posLoc < 0) {
        gl.deleteBuffer(nextBuffer);
        gl.deleteProgram(nextProgram);
        return false;
      }

      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);

      program = nextProgram;
      buffer = nextBuffer;
      uTimeLoc = gl.getUniformLocation(nextProgram, 'uTime');
      return true;
    } catch {
      clearHandles();
      return false;
    }
  }

  function ensureReady() {
    if (unavailable || !gpuCanvas) return false;
    bindContextListeners();

    if (contextLost) return false;

    if (!gl) {
      const opts = {
        antialias: false,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: false,
        powerPreference: 'high-performance',
      };
      try {
        gl = gpuCanvas.getContext('webgl', opts) || gpuCanvas.getContext('experimental-webgl', opts);
      } catch {
        gl = null;
      }
      if (!gl) {
        unavailable = true;
        return false;
      }
    }

    if (gl.isContextLost()) {
      contextLost = true;
      clearHandles();
      return false;
    }

    if (program && buffer) return true;

    if (!setupResources()) {
      unavailable = true;
      return false;
    }
    return true;
  }

  function scheduleNextFrame() {
    if (!active || rafId !== null) return;
    rafId = window.requestAnimationFrame(frame);
  }

  function frame(ts) {
    rafId = null;
    if (!active || !gl || contextLost || gl.isContextLost() || !program) return;
    try {
      gl.useProgram(program);
      if (uTimeLoc !== null) {
        gl.uniform1f(uTimeLoc, ts * 0.001);
      }
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.flush();
    } catch {
      // If WebGL fails unexpectedly, stop GPU loop and let CPU workers carry on
      return;
    }
    scheduleNextFrame();
  }

  return {
    start() {
      if (active) return;
      active = true;
      if (!ensureReady()) return;
      scheduleNextFrame();
    },
    stop() {
      active = false;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    },
  };
})();

// --- Worker pool management ---
function stopAllWork() {
  for (const w of workers) {
    try {
      w.postMessage({ type: 'stop' });
      w.terminate();
    } catch {
      // Ignore already-terminated worker errors
    }
  }
  workers = [];
  gpuLoader.stop();
}

function startWork() {
  stopAllWork();
  const count = computeWorkerCount(navigator.hardwareConcurrency);

  for (let i = 0; i < count; i++) {
    const worker = new Worker('./worker.js');
    worker.postMessage({ type: 'start' });
    workers.push(worker);
  }

  gpuLoader.start();
}

// --- Session & timer lifecycle ---
function clearTick() {
  if (tickIntervalId !== null) {
    clearInterval(tickIntervalId);
    tickIntervalId = null;
  }
}

function ensureTickRunning() {
  if (tickIntervalId !== null) return;
  tickIntervalId = window.setInterval(() => {
    const now = Date.now();
    const prevPhase = state.phase;
    state = tickSession(state, now);

    if (prevPhase === 'warming' && state.phase !== 'warming') {
      stopAllWork();
      clearTick();
    }

    render(now);
  }, 250);
}

function beginWarming() {
  const now = Date.now();
  const res = startSession(state, now);
  state = res.state;
  if (!res.started) {
    render(now);
    return;
  }
  startWork();
  ensureTickRunning();
  render(now);
}

function handleStop(reason) {
  const now = Date.now();
  stopAllWork();
  clearTick();
  state = stopSession(state, now, reason);
  render(now);
}

function handleBackgroundStop() {
  if (state.phase === 'warming') {
    handleStop('hidden');
  } else {
    // Guarantee zero background work even in edge transitions
    stopAllWork();
    clearTick();
  }
}

// --- Notice modal ---
function openNotice(forStart) {
  pendingStartAfterNotice = forStart;
  noticeAcceptBtn.textContent = forStart ? 'Verstanen, starten' : 'Alles kloer';
  noticeCancelBtn.hidden = !forStart;
  noticeModal.hidden = false;
  noticeAcceptBtn.focus();
}

function closeNotice(restoreFocus = false) {
  noticeModal.hidden = true;
  pendingStartAfterNotice = false;
  if (restoreFocus) {
    discBtn.focus();
  }
}

// --- UI rendering ---
function render(now = Date.now()) {
  document.body.dataset.phase = state.phase;

  const remainingMs = getRemainingMs(state, now);
  timerText.textContent = formatTime(remainingMs);
  discBtn.setAttribute('aria-pressed', String(state.phase === 'warming'));

  if (state.phase === 'warming') {
    statusText.textContent = 'Wiermt';
    discBtn.setAttribute('aria-label', 'Handwiermer stoppen');
    hintText.textContent = 'Tipp fir ze stoppen';
  } else {
    statusText.textContent = 'Bereet';
    discBtn.setAttribute('aria-label', 'Handwiermer starten');
    if (state.stopReason === 'timer') {
      hintText.textContent = 'Zäit eriwwer · Tipp fir nees ze starten';
    } else if (state.stopReason === 'hidden') {
      hintText.textContent = "Gestoppt, well d'Säit am Hannergrond war.";
    } else if (state.stopReason === 'user') {
      hintText.textContent = 'Gestoppt · Tipp fir nees ze starten';
    } else {
      hintText.textContent = 'Tipp op de Krees fir ze starten';
    }
  }

  const currentMinutes = Math.round(state.durationMs / 60000);
  for (const btn of durationGroup.querySelectorAll('.seg-btn')) {
    const mins = Number(btn.dataset.minutes);
    btn.setAttribute('aria-pressed', String(mins === currentMinutes));
  }
}

// --- Event bindings ---
discBtn.addEventListener('click', () => {
  const now = Date.now();
  const prevPhase = state.phase;
  state = tickSession(state, now);

  if (prevPhase === 'warming' && state.phase !== 'warming') {
    stopAllWork();
    clearTick();
    render(now);
    return;
  }

  if (state.phase === 'warming') {
    handleStop('user');
    return;
  }

  if (!hasAcknowledgedNotice()) {
    openNotice(true);
    return;
  }
  beginWarming();
});

durationGroup.addEventListener('click', (event) => {
  const btn = event.target.closest('.seg-btn[data-minutes]');
  if (!btn) return;
  const mins = Number(btn.dataset.minutes);
  if (!Number.isFinite(mins)) return;

  const now = Date.now();
  const prevPhase = state.phase;
  state = setDurationMs(state, mins * 60 * 1000, now);
  if (prevPhase === 'warming' && state.phase !== 'warming') {
    stopAllWork();
    clearTick();
  }
  render(now);
});

infoBtn.addEventListener('click', () => {
  openNotice(false);
});

noticeAcceptBtn.addEventListener('click', () => {
  const shouldStart = pendingStartAfterNotice;
  if (shouldStart) {
    writeStorage(STORAGE_NOTICE_KEY, '1');
  }
  closeNotice();
  if (shouldStart) {
    beginWarming();
  }
});

noticeCancelBtn.addEventListener('click', () => {
  closeNotice();
});

noticeModal.addEventListener('click', (event) => {
  if (event.target === noticeModal) {
    closeNotice();
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !noticeModal.hidden) {
    closeNotice(true);
  }
});

// Safety: stop at once when hidden, locked, or closed; never auto-restart
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    handleBackgroundStop();
  } else {
    render(Date.now());
  }
});
window.addEventListener('pagehide', handleBackgroundStop);
document.addEventListener('freeze', handleBackgroundStop);
window.addEventListener('beforeunload', handleBackgroundStop);

// Never auto-restart on BFCache restore
window.addEventListener('pageshow', (event) => {
  if (!event.persisted) return;
  stopAllWork();
  clearTick();
  if (state.phase === 'warming') {
    state = stopSession(state, Date.now(), 'hidden');
  }
  render(Date.now());
});

// --- Initial boot ---
function init() {
  cleanupLegacyStorage(getStorage());
  render(Date.now());
}

init();

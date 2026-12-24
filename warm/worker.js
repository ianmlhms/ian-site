'use strict';

/**
 * Handwiermer full-power CPU heat worker.
 * Runs continuous floating-point math off the main thread in long busy slices,
 * yielding only briefly between slices so stop messages still arrive.
 */

const BUSY_SLICE_MS = 120;
const BUFFER_SIZE = 2048;
const INNER_PASSES = 4;

const data = new Float64Array(BUFFER_SIZE);
for (let i = 0; i < BUFFER_SIZE; i++) {
  data[i] = (i + 1) * 0.001337 + 0.5;
}

let running = false;
let timerId = null;
let sink = 0.3141592653589793;

/**
 * Execute one heavy floating-point batch that JIT cannot eliminate.
 */
function runMathBatch() {
  let acc = sink;
  for (let p = 0; p < INNER_PASSES; p++) {
    for (let i = 0; i < BUFFER_SIZE; i++) {
      const x = data[i];
      const s = Math.sin(x + acc * 0.0001);
      const c = Math.cos(x * 1.137 - acc * 0.00007);
      const r = Math.sqrt(Math.abs(x * s) + 1.0001);
      const z = ((s * c + r) * 0.6180339887 + x * 0.3819660113) % 7.919;
      data[i] = z;
      acc = acc * 0.99991 + z;
    }
  }
  sink = Number.isFinite(acc) ? acc : 0.3141592653589793;
}

function runSlice() {
  timerId = null;
  if (!running) return;

  const sliceStart = performance.now();
  do {
    runMathBatch();
  } while (running && performance.now() - sliceStart < BUSY_SLICE_MS);

  if (!running) return;
  // Brief yield so incoming stop messages are processed without blocking termination
  timerId = setTimeout(runSlice, 0);
}

function start() {
  if (running) return;
  running = true;
  timerId = setTimeout(runSlice, 0);
}

function stop() {
  running = false;
  if (timerId !== null) {
    clearTimeout(timerId);
    timerId = null;
  }
}

self.addEventListener('message', (event) => {
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'start') {
    start();
  } else if (msg.type === 'stop') {
    stop();
  }
});

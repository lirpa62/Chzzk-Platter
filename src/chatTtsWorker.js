// AI 목소리(Supertonic 3, int8) 소리 만들기 — 리모컨 창이 띄우는 모듈 Worker.
// 모델은 리모컨 창이 Hugging Face 에서 받아 Cache Storage(CACHE)에 둔 것을 읽는다(밖으로 아무것도 보내지 않는다).
// WebGPU 가 되면 WebGPU, 아니면 WASM 1스레드(확장 페이지는 cross-origin 격리가 아니라 여러 스레드를 못 쓴다).
// 실측(M1 Pro, 2026-12-05): WebGPU 문장당 0.3~0.6초, WASM 1스레드 문장당 2~8초(말하는 길이와 비슷).
// ⚠ onnxruntime-web 1.20.1 의 WebGPU 는 짧은 문장 길이가 두 배로 깨졌다 → 1.31.1 을 쓴다.
import * as ort from "./vendor/onnxruntime-web/ort.webgpu.min.mjs";

const CACHE = "cheese-tts-supertonic3-int8-v1";
const MODEL_NAMES = ["duration-predictor", "text-encoder", "vector-estimator", "vocoder"];

let loading = null;
let model = null;
let queue = Promise.resolve();

function post(message, transfer) {
  self.postMessage(message, transfer || []);
}

async function readCached(base, name) {
  const cache = await caches.open(CACHE);
  const response = await cache.match(`${base}${name}`);
  if (!response) throw new Error(`missing ${name}`);
  return response;
}

async function hasWebGpu() {
  try {
    return !!(self.navigator?.gpu && (await self.navigator.gpu.requestAdapter()));
  } catch {
    return false;
  }
}

async function createSessions(base, ep) {
  const sessions = {};
  for (const name of MODEL_NAMES) {
    const buffer = await (await readCached(base, `supertonic3-int8-${name}.onnx`)).arrayBuffer();
    sessions[name] = await ort.InferenceSession.create(new Uint8Array(buffer), {
      executionProviders: [ep],
      graphOptimizationLevel: "all",
      // 경고는 남기지 않는다(3 = 오류만). ⚠ WebGPU 로 만들면 모양 계산 노드를 일부러 CPU 에 두면서 모델마다
      //   'Some nodes were not assigned to the preferred execution providers' 경고를 두 줄씩 낸다. 성능 문제가 아닌데
      //   console.error 로 찍혀 확장 프로그램 오류 목록에 쌓였다(불러올 때마다 8줄).
      logSeverityLevel: 3,
    });
  }
  return sessions;
}

async function load(base) {
  ort.env.wasm.wasmPaths = new URL("./vendor/onnxruntime-web/", import.meta.url).href;
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  ort.env.logLevel = "error";
  const voices = await (await readCached(base, "supertonic3-voices.json")).json();
  let backend = "wasm";
  let sessions = null;
  if (await hasWebGpu()) {
    try {
      sessions = await createSessions(base, "webgpu");
      backend = "webgpu";
    } catch {
      sessions = null;
    }
  }
  if (!sessions) sessions = await createSessions(base, "wasm");
  const styles = {};
  for (const [id, style] of Object.entries(voices.styles)) {
    styles[id] = {
      ttl: new ort.Tensor("float32", Float32Array.from(style.style_ttl.data), style.style_ttl.dims),
      dp: new ort.Tensor("float32", Float32Array.from(style.style_dp.data), style.style_dp.dims),
    };
  }
  return {
    backend,
    sessions,
    styles,
    indexer: voices.indexer,
    sampleRate: voices.sample_rate,
    chunkSize: voices.base_chunk_size * voices.chunk_compress_factor,
    latentDim: voices.latent_dim * voices.chunk_compress_factor,
    // WASM 은 느려서 단계를 줄인다(8 → 5).
    steps: backend === "webgpu" ? 8 : 5,
  };
}

// 원본 예제(web/helper.js)의 글자 정리와 같다. 글자표에 없는 글자(-1)는 뺀다(Gather 가 -1 을 마지막 줄로 읽는다).
const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{200D}]+/gu;
const REPLACE = [["–", "-"], ["‑", "-"], ["—", "-"], ["_", " "], ["“", '"'], ["”", '"'], ["‘", "'"], ["’", "'"], ["´", "'"], ["`", "'"], ["[", " "], ["]", " "], ["|", " "], ["/", " "], ["#", " "], ["→", " "], ["←", " "]];
function prepare(text) {
  let value = String(text || "").normalize("NFKD").replace(EMOJI, "");
  for (const [from, to] of REPLACE) value = value.split(from).join(to);
  value = value.replace(/[♥☆♡©\\]/g, "").replace(/@/g, " at ");
  value = value.replace(/ ([,.!?;:'])/g, "$1").replace(/""+/g, '"').replace(/''+/g, "'").replace(/\s+/g, " ").trim();
  if (!value) return "";
  if (!/[.!?;:,'")\]}…。」』】〉》›»]$/.test(value)) value += ".";
  return value;
}
function toIds(text, indexer) {
  const ids = [];
  for (const char of `<ko>${text}</ko>`) {
    const code = char.codePointAt(0);
    const id = code < indexer.length ? indexer[code] : -1;
    if (id >= 0) ids.push(id);
  }
  return ids;
}
// 한국어는 120자 넘으면 문장 끝에서 나눈다(원본 예제와 같은 길이).
function chunks(text, max = 120) {
  const parts = text.split(/(?<=[.!?…])\s+/);
  const out = [];
  let current = "";
  for (const part of parts) {
    if (current && current.length + part.length + 1 > max) {
      out.push(current);
      current = part;
    } else current = current ? `${current} ${part}` : part;
  }
  if (current) out.push(current);
  return out.flatMap((part) => (part.length > max ? part.match(new RegExp(`.{1,${max}}`, "gu")) : [part]));
}

function gaussian(size) {
  const out = new Float32Array(size);
  for (let i = 0; i < size; i += 2) {
    const u1 = Math.max(1e-4, Math.random());
    const u2 = Math.random();
    const r = Math.sqrt(-2 * Math.log(u1));
    out[i] = r * Math.cos(2 * Math.PI * u2);
    if (i + 1 < size) out[i + 1] = r * Math.sin(2 * Math.PI * u2);
  }
  return out;
}

// 짧은 문장은 예측 길이의 대부분이 앞뒤 빈 소리라 말이 0.5초 안팎에 눌려 끝 낱말을 빼먹는다
// ('사랑해요 하트' → 하트 없음, '박수 최고' → 최고 없음, '읭?' → 무작위 값에 따라 소리 없음).
// 실측(int8·fp32 길이 예측 같음): 길이에 0.3초를 더하면 세 가지 무작위 값 모두 끝 낱말까지 나오고, 긴 문장은 거의 그대로다.
const EXTRA_SECONDS = 0.3;
// 앞뒤 빈 소리(앞 약 0.35초·뒤 약 0.4초)는 잘라 바로 읽기 시작한다. 여린 첫소리(ㅎ·ㅅ)가 잘리지 않게 여유를 둔다.
const SILENCE_LEVEL = 0.006;
const SILENCE_KEEP_SECONDS = 0.08;

function trimSilence(wav, sampleRate) {
  const win = Math.max(1, Math.floor(sampleRate * 0.01));
  const loud = (start) => {
    let sum = 0;
    const end = Math.min(wav.length, start + win);
    for (let i = start; i < end; i += 1) sum += wav[i] * wav[i];
    return Math.sqrt(sum / Math.max(1, end - start)) > SILENCE_LEVEL;
  };
  let first = 0;
  while (first < wav.length && !loud(first)) first += win;
  if (first >= wav.length) return wav;
  let last = Math.floor((wav.length - 1) / win) * win;
  while (last > first && !loud(last)) last -= win;
  const keep = Math.floor(sampleRate * SILENCE_KEEP_SECONDS);
  return wav.slice(Math.max(0, first - keep), Math.min(wav.length, last + win + keep));
}

async function inferChunk(m, text, style, speed) {
  const ids = toIds(text, m.indexer);
  if (ids.length < 10) return new Float32Array(0); // <ko></ko> 만 남으면 읽을 것이 없다
  const textIds = new ort.Tensor("int64", BigInt64Array.from(ids, (id) => BigInt(id)), [1, ids.length]);
  const textMask = new ort.Tensor("float32", new Float32Array(ids.length).fill(1), [1, 1, ids.length]);
  const s = m.sessions;
  const dp = await s["duration-predictor"].run({ text_ids: textIds, style_dp: style.dp, text_mask: textMask });
  const duration = dp.duration.data[0] / speed + EXTRA_SECONDS;
  const enc = await s["text-encoder"].run({ text_ids: textIds, style_ttl: style.ttl, text_mask: textMask });
  const wavLen = Math.floor(duration * m.sampleRate);
  const latentLen = Math.max(1, Math.floor((wavLen + m.chunkSize - 1) / m.chunkSize));
  let xt = new ort.Tensor("float32", gaussian(m.latentDim * latentLen), [1, m.latentDim, latentLen]);
  const latentMask = new ort.Tensor("float32", new Float32Array(latentLen).fill(1), [1, 1, latentLen]);
  const total = new ort.Tensor("float32", new Float32Array([m.steps]), [1]);
  for (let step = 0; step < m.steps; step += 1) {
    const out = await s["vector-estimator"].run({
      noisy_latent: xt,
      text_emb: enc.text_emb,
      style_ttl: style.ttl,
      latent_mask: latentMask,
      text_mask: textMask,
      current_step: new ort.Tensor("float32", new Float32Array([step]), [1]),
      total_step: total,
    });
    xt = new ort.Tensor("float32", out.denoised_latent.data, out.denoised_latent.dims);
  }
  const voc = await s.vocoder.run({ latent: xt });
  const wav = voc.wav_tts.data;
  return trimSilence(wav.subarray ? wav.slice(0, Math.min(wav.length, wavLen)) : Float32Array.from(wav), m.sampleRate);
}

async function synth({ text, voice, speed }) {
  const m = model;
  const style = m.styles[voice] || m.styles.F1;
  const parts = chunks(prepare(text));
  const pieces = [];
  const gap = new Float32Array(Math.floor(0.25 * m.sampleRate));
  for (const part of parts) {
    const wav = await inferChunk(m, part, style, speed);
    if (!wav.length) continue;
    if (pieces.length) pieces.push(gap);
    pieces.push(wav);
  }
  const out = new Float32Array(pieces.reduce((sum, piece) => sum + piece.length, 0));
  let offset = 0;
  for (const piece of pieces) {
    out.set(piece, offset);
    offset += piece.length;
  }
  return out;
}

self.onmessage = (event) => {
  const data = event.data || {};
  if (data.type === "load") {
    loading ||= load(data.base).then(
      (m) => {
        model = m;
        post({ type: "ready", backend: m.backend });
      },
      (error) => {
        loading = null;
        post({ type: "failed", message: String(error?.message || error) });
      },
    );
    return;
  }
  if (data.type === "synth") {
    // 한 번에 하나씩(세션을 같이 돌리지 않는다).
    queue = queue.then(async () => {
      try {
        if (!model) throw new Error("not loaded");
        const started = performance.now();
        const wav = await synth(data);
        post({ type: "audio", id: data.id, wav, sampleRate: model.sampleRate, ms: Math.round(performance.now() - started), backend: model.backend }, [wav.buffer]);
      } catch (error) {
        post({ type: "error", id: data.id, message: String(error?.message || error) });
      }
    });
  }
};

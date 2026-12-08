// 읽어 주기 AI 목소리(Supertonic 3, int8 가중치) — 받기·지우기·소리 내기. 리모컨 창(chatPoll.html)에서 쓴다.
// - 모델(약 102MB)은 패키지에 넣지 않는다. 받기 전 동의 창에서 동의하면 한 번 Hugging Face 에서 받아 Cache Storage 에 둔다.
//   받은 파일은 크기·SHA-256 을 맞춰 본 뒤에만 둔다. 읽을 채팅 글자는 밖으로 나가지 않는다(소리는 Worker 에서 만든다).
// - Hugging Face 는 CORS 를 허용해(Access-Control-Allow-Origin) 호스트 권한 없이 받는다. 로그인 쿠키는 보내지 않는다.
// - 주소는 커밋 해시로 고정한다 → 저장소에 새로 올려도 이 주소의 파일은 바뀌지 않는다(바뀌어도 SHA-256 이 막는다).
// - 실행 코드(onnxruntime-web)는 패키지에 들어 있다(스토어 규칙: 밖에서 받은 코드를 돌리지 않는다). 받는 것은 데이터뿐.
(() => {
  const CACHE = "cheese-tts-supertonic3-int8-v1";
  // 받는 곳 이름은 동의 창에 그대로 보인다.
  const HOST = "Hugging Face";
  const BASE = "https://huggingface.co/lirpa62/Supertonic-3-int8_for_Chzzk-Platter/resolve/f612811e85c04eddb2256103c4ce3636ed2cf78a/";
  // 여러 리모컨 창이 같이 받지 않게 잠근다(잡은 창만 받는다).
  const LOCK = "cheese-tts-builtin-download";
  const FILES = [
    { name: "supertonic3-voices.json", size: 1555603, sha256: "2db51e1062896160bb36b9b521b143ccb8ff69285bd39dc66fadb754df0bc256" },
    { name: "supertonic3-int8-duration-predictor.onnx", size: 1203761, sha256: "af79dfcf2e1f0bf5494bbda76db121d0ab7f293e960aefbed0cd59a50856654d" },
    { name: "supertonic3-int8-text-encoder.onnx", size: 9697123, sha256: "176bf04e20f5e1de6351d7e804e8eeaf8a2b571dbd6c46c387733f18dfae167d" },
    { name: "supertonic3-int8-vector-estimator.onnx", size: 65657019, sha256: "ff734d7e042b5efd173fd2a20150576a86d84bca2dc0b02bb527d2ae5b62f1f0" },
    { name: "supertonic3-int8-vocoder.onnx", size: 25820968, sha256: "e16843dd55bbb05de44c20ef7c5c0c1f7dd93d477d4201d7236a62df74c3abe2" },
  ];
  const TOTAL = FILES.reduce((sum, file) => sum + file.size, 0);
  // 목소리 10개: 대화 상대에게 나눠 줄 때 여성·남성을 번갈아(서로 잘 구분되게).
  const VOICES = ["F1", "M1", "F2", "M2", "F3", "M3", "F4", "M4", "F5", "M5"];
  const IDLE_MS = 10 * 60 * 1000; // 10분 동안 읽지 않으면 Worker 를 닫아 메모리를 돌려준다
  const listeners = new Set();
  const state = { installed: null, downloading: false, progress: 0, error: "", backend: "", loading: false };
  let worker = null;
  let ready = null;
  let idleTimer = 0;
  let seq = 0;
  const pending = new Map();
  let audio = null;
  let gain = null;
  let current = null;

  function emit() {
    for (const listener of listeners) {
      try {
        listener({ ...state });
      } catch {}
    }
  }

  function voiceLabel(id) {
    const match = /^([FM])([1-5])$/.exec(id || "");
    return match ? `${match[1] === "F" ? "여성" : "남성"} ${match[2]}` : "";
  }

  async function refresh() {
    try {
      const cache = await caches.open(CACHE);
      const found = await Promise.all(FILES.map((file) => cache.match(BASE + file.name)));
      state.installed = found.every(Boolean);
    } catch {
      state.installed = false;
    }
    emit();
    return state.installed;
  }

  async function sha256(buffer) {
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", buffer));
    return [...hash].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  async function fetchFile(file, base, done) {
    const response = await fetch(base + file.name, { cache: "no-store", credentials: "omit" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const reader = response.body.getReader();
    const parts = [];
    let got = 0;
    for (;;) {
      const { value, done: end } = await reader.read();
      if (end) break;
      parts.push(value);
      got += value.length;
      state.progress = Math.min(0.99, (done + got) / TOTAL);
      emit();
    }
    const buffer = new Uint8Array(got);
    let offset = 0;
    for (const part of parts) {
      buffer.set(part, offset);
      offset += part.length;
    }
    if (got !== file.size || (await sha256(buffer)) !== file.sha256) throw new Error("파일이 맞지 않습니다");
    return buffer;
  }

  // 받기: 동의 창에서 동의한 뒤에만 부른다. 캐시 키는 늘 BASE 주소(받은 곳과 상관없이 같은 키).
  // base 는 시험에서 로컬 서버를 쓰려고 둔 값이다(기본은 Hugging Face).
  async function download(base = BASE) {
    if (state.downloading) return false;
    state.downloading = true;
    state.progress = 0;
    state.error = "";
    emit();
    try {
      const work = async (lock) => {
        if (lock === null) throw new Error("다른 리모컨 창에서 받는 중입니다");
        const cache = await caches.open(CACHE);
        let done = 0;
        for (const file of FILES) {
          const old = await cache.match(BASE + file.name);
          if (!old) {
            const buffer = await fetchFile(file, base, done);
            await cache.put(BASE + file.name, new Response(buffer, { headers: { "content-type": "application/octet-stream" } }));
          }
          done += file.size;
          state.progress = done / TOTAL;
          emit();
        }
      };
      if (navigator.locks?.request) await navigator.locks.request(LOCK, { ifAvailable: true }, work);
      else await work(true);
      state.installed = true;
      return true;
    } catch (error) {
      state.error = String(error?.message || error);
      return false;
    } finally {
      state.downloading = false;
      emit();
    }
  }

  async function remove() {
    stop();
    closeWorker();
    try {
      await caches.delete(CACHE);
    } catch {}
    state.installed = false;
    state.backend = "";
    emit();
  }

  function closeWorker() {
    clearTimeout(idleTimer);
    if (worker) worker.terminate();
    worker = null;
    ready = null;
    for (const { reject } of pending.values()) reject(new Error("closed"));
    pending.clear();
  }

  function ensureWorker() {
    if (ready) return ready;
    state.loading = true;
    emit();
    worker = new Worker(chrome.runtime.getURL("src/chatTtsWorker.js"), { type: "module" });
    ready = new Promise((resolve, reject) => {
      worker.onmessage = (event) => {
        const data = event.data || {};
        if (data.type === "ready") {
          state.backend = data.backend;
          state.loading = false;
          emit();
          resolve();
        } else if (data.type === "failed") {
          state.loading = false;
          state.error = data.message;
          emit();
          reject(new Error(data.message));
        } else if (data.type === "audio" || data.type === "error") {
          const job = pending.get(data.id);
          if (!job) return;
          pending.delete(data.id);
          if (data.type === "audio") job.resolve(data);
          else job.reject(new Error(data.message));
        }
      };
      worker.onerror = (event) => {
        state.loading = false;
        state.error = event.message || "Worker 오류";
        emit();
        reject(new Error(state.error));
      };
    });
    ready.catch(() => closeWorker());
    worker.postMessage({ type: "load", base: BASE });
    return ready;
  }

  function touch() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(closeWorker, IDLE_MS);
  }

  async function synth(text, voice, speed) {
    await ensureWorker();
    touch();
    const id = (seq += 1);
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      worker.postMessage({ type: "synth", id, text, voice, speed });
    });
  }

  // 일시 정지(직접 읽기 '읽는 중' 단추): 소리판을 멈춰 두고, 그동안 새로 만든 소리도 멈춘 채로 둔다.
  let paused = false;
  function audioContext() {
    if (!audio) {
      audio = new AudioContext();
      gain = audio.createGain();
      gain.connect(audio.destination);
    }
    if (audio.state === "suspended" && !paused) void audio.resume();
    return audio;
  }
  function pause() {
    paused = true;
    if (audio?.state === "running") void audio.suspend();
  }
  function resume() {
    paused = false;
    if (audio?.state === "suspended") void audio.resume();
  }

  // ── 괄호 속 말(속마음) 소리 ── tts-inner-start
  // 드라마의 속마음 목소리처럼: 원래 소리는 작고 조금 먹먹하게(높은 소리를 줄임), 짧은 울림(잔향)을 더하고 조금 느리게.
  // 울림은 소리가 끝난 뒤 TTS_INNER_TAIL 초 더 남는다(다음 차례가 울림을 덮지 않게 기다린다).
  const TTS_INNER_SPEED = 0.94;
  const TTS_INNER_TAIL = 0.6;
  const ttsInnerImpulses = new WeakMap();
  // 울림 모양: 1.2초 동안 줄어드는 잡음(왼쪽·오른쪽을 달리 해 넓게 들리게). 소리판(AudioContext)마다 한 번 만든다.
  function ttsInnerImpulse(ctx) {
    let ir = ttsInnerImpulses.get(ctx);
    if (ir) return ir;
    const length = Math.floor(ctx.sampleRate * 1.2);
    ir = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch += 1) {
      const data = ir.getChannelData(ch);
      for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
    }
    ttsInnerImpulses.set(ctx, ir);
    return ir;
  }
  // 소리 → [먹먹하게] → (원래 소리 작게) + (30ms 뒤 울림) → out. input 에 소리를 잇고, 다 쓰면 nodes 를 끊는다.
  function ttsInnerChain(ctx, out) {
    const input = ctx.createGain();
    const tone = ctx.createBiquadFilter();
    tone.type = "lowpass";
    tone.frequency.value = 3200;
    const dry = ctx.createGain();
    dry.gain.value = 0.6;
    const pre = ctx.createDelay(0.1);
    pre.delayTime.value = 0.03;
    const verb = ctx.createConvolver();
    verb.buffer = ttsInnerImpulse(ctx);
    const wet = ctx.createGain();
    wet.gain.value = 0.3;
    input.connect(tone);
    tone.connect(dry).connect(out);
    tone.connect(pre).connect(verb).connect(wet).connect(out);
    return { input, nodes: [input, tone, dry, pre, verb, wet] };
  }
  // tts-inner-end

  // 읽기: 소리가 끝나면(또는 멈추면) resolve. rate 는 0.5~2(읽어 주기 빠르기), volume 은 0~1.
  // inner: 괄호 속 말(속마음 소리).
  async function speak(text, voice, { rate = 1, volume = 1, inner = false } = {}) {
    stop();
    const token = {};
    current = token;
    // 만드는 중에 멈추면 바로 끝낸다(CPU 로 만들면 문장당 몇 초 — 다 만들 때까지 기다리지 않는다).
    const stopped = new Promise((resolve) => {
      token.finish = () => resolve({ stopped: true });
    });
    const result = await Promise.race([synth(text, voice, 1.05 * rate * (inner ? TTS_INNER_SPEED : 1)), stopped]);
    if (current !== token || result.stopped) return { stopped: true };
    if (!result.wav.length) return { empty: true };
    const ctx = audioContext();
    const buffer = ctx.createBuffer(1, result.wav.length, result.sampleRate);
    buffer.copyToChannel(result.wav, 0);
    gain.gain.value = volume;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    if (inner) {
      token.chain = ttsInnerChain(ctx, gain);
      source.connect(token.chain.input);
    } else source.connect(gain);
    token.source = source;
    return new Promise((resolve) => {
      token.finish = () => {
        unchain(token);
        resolve({ ms: result.ms, backend: result.backend, seconds: buffer.duration });
      };
      source.onended = () => (inner ? setTimeout(() => token.finish?.(), TTS_INNER_TAIL * 1000) : token.finish?.());
      source.start();
    });
  }

  function unchain(token) {
    for (const node of token.chain?.nodes || []) {
      try {
        node.disconnect();
      } catch {}
    }
    token.chain = null;
  }

  function stop() {
    const token = current;
    current = null;
    if (!token) return;
    try {
      token.source?.stop();
    } catch {}
    unchain(token);
    token.finish?.();
  }

  function setVolume(volume) {
    if (gain) gain.gain.value = volume;
  }

  globalThis.CheeseBuiltinTts = {
    VOICES,
    TOTAL,
    HOST,
    voiceLabel,
    state,
    refresh,
    download,
    remove,
    speak,
    stop,
    pause,
    resume,
    setVolume,
    preload: () => ensureWorker().catch(() => {}),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
})();

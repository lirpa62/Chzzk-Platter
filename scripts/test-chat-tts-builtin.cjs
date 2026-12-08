// 읽어 주기 AI 목소리(Supertonic 3, int8): 정적 검사 + (모델 파일이 있으면) 실제 확장을 헤드리스로 띄워
// 받기(로컬 서버) → 목소리 목록·나눠 주기 → 소리 만들기 → 지우기까지.
// CPU(WASM) 경로는 TTS_CHROME_FLAGS="--disable-features=WebGPU,WebGPUService --disable-gpu" 로 본다.
// 모델 파일 폴더는 TTS_MODEL_DIR 로 준다(Hugging Face lirpa62/Supertonic-3-int8_for_Chzzk-Platter 에 올린 것과 같은 파일). 없으면 e2e 는 건너뛴다.
const { spawn } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
let failed = 0;
const ok = (cond, label) => {
  console.log(`${cond ? "PASS" : "FAIL"} ${label}`);
  if (!cond) failed += 1;
};

// ── 정적 검사 ──
const manifest = JSON.parse(read("manifest.json"));
ok(/'wasm-unsafe-eval'/.test(manifest.content_security_policy?.extension_pages || ""), "확장 페이지 CSP 에 wasm-unsafe-eval(Chrome 기본값과 같게 적어 Firefox 에서도)");
ok(![...manifest.host_permissions, ...(manifest.optional_host_permissions || [])].some((o) => /github|huggingface|hf\.co/.test(o)), "모델 받는 곳에 호스트 권한을 두지 않는다(CORS 로 받는다)");
for (const f of ["ort.webgpu.min.mjs", "ort-wasm-simd-threaded.asyncify.mjs", "ort-wasm-simd-threaded.asyncify.wasm"]) {
  ok(fs.existsSync(path.join(ROOT, "src/vendor/onnxruntime-web", f)), `onnxruntime-web 파일을 패키지에 넣는다: ${f}`);
}
const notices = read("THIRD_PARTY_NOTICES.md");
ok(/ONNX Runtime Web/.test(notices) && fs.existsSync(path.join(ROOT, "LICENSES/onnxruntime-web.txt")), "ONNX Runtime Web 고지·라이선스");
ok(/Supertonic 3/.test(notices) && /Open RAIL-M License/.test(read("LICENSES/Supertonic3-OpenRAIL-M.txt")), "Supertonic 3 고지·라이선스(받아 쓰는 모델)");
const builtinJs = read("src/chatTtsBuiltin.js");
ok(/const BASE = "https:\/\/huggingface\.co\/[^"]+\/resolve\/[0-9a-f]{40}\/"/.test(builtinJs), "받는 주소는 Hugging Face 커밋 해시로 고정한다");
ok(!/chrome\.permissions/.test(builtinJs) && /credentials: "omit"/.test(builtinJs), "권한을 묻지 않고, 로그인 쿠키를 보내지 않는다");
ok(/sha256\(buffer\)\) !== file\.sha256/.test(builtinJs), "받은 파일은 SHA-256 을 맞춰 본 뒤에만 둔다");
ok(!/fetch\([^)]*(text|msg)/.test(builtinJs) && !/fetch\(/.test(read("src/chatTtsWorker.js")), "읽을 글자를 밖으로 보내지 않는다(Worker 는 fetch 하지 않음)");
const pageJs = read("src/chatPollPage.js");
ok(/#cpTtsBuiltinGet/.test(pageJs.match(/const TALK_CLICK_SELECTOR = "[^"]+"/)[0]), "받기 단추를 클릭 처리 목록에 넣는다");
ok(/function startTtsDownload\(\) \{\s*const after = [^\n]*\n\s*void BUILTIN\.download\(\)/.test(pageJs), "동의 창의 받기 단추에서 받기를 시작한다");
ok(/if \(target\.closest\("#cpTtsBuiltinGet"\) && BUILTIN\) \{\s*openTtsModal\(\);/.test(pageJs), "받기 단추는 바로 받지 않고 동의 창을 연다");
ok(/navigator\.locks\.request\(LOCK, \{ ifAvailable: true \}/.test(builtinJs), "여러 리모컨 창이 같이 받지 않는다");
const pollHtml = read("chatPoll.html");
ok(/id="cpTtsModal"/.test(pollHtml) && /id="cpTtsModalAgree"/.test(pollHtml) && /href="LICENSES\/Supertonic3-OpenRAIL-M\.txt"/.test(pollHtml), "동의 창: 동의 칸·패키지 안 라이선스 링크");
ok(!/<select\b/.test(pollHtml.slice(pollHtml.indexOf('id="cpTtsModal"'))), "동의 창에 기본 select 를 쓰지 않는다");
ok(/<script src="src\/chatTtsBuiltin\.js"><\/script>\s*<script src="src\/chatPollPage\.js">/.test(read("chatPoll.html")), "리모컨 페이지가 AI 목소리 모듈을 먼저 싣는다");

const MODEL_DIR = process.env.TTS_MODEL_DIR || "";
const files = [...builtinJs.matchAll(/\{ name: "([^"]+)", size: (\d+), sha256: "([0-9a-f]{64})" \}/g)].map((m) => ({ name: m[1], size: Number(m[2]), sha256: m[3] }));
ok(files.length === 5, "받을 파일 5개(목소리 묶음 + 모델 4개)");
if (!MODEL_DIR) {
  console.log("SKIP e2e: TTS_MODEL_DIR 없음");
  process.exit(failed ? 1 : 0);
}
for (const f of files) {
  const buf = fs.readFileSync(path.join(MODEL_DIR, f.name));
  ok(buf.length === f.size && crypto.createHash("sha256").update(buf).digest("hex") === f.sha256, `릴리스 파일 크기·SHA-256 이 코드와 같다: ${f.name}`);
}

// ── 헤드리스 ──
const server = http.createServer((req, res) => {
  const name = path.basename(decodeURIComponent(req.url.split("?")[0]));
  const file = path.join(MODEL_DIR, name);
  if (req.url.startsWith("/bad/")) {
    res.writeHead(200, { "access-control-allow-origin": "*" });
    return res.end("not a model");
  }
  if (!fs.existsSync(file)) {
    res.writeHead(404, { "access-control-allow-origin": "*" });
    return res.end();
  }
  res.writeHead(200, { "access-control-allow-origin": "*", "content-length": fs.statSync(file).size });
  fs.createReadStream(file).pipe(res);
});

const CHROME = process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const prof = fs.mkdtempSync(path.join(os.tmpdir(), "cheese-tts-"));
let b;
let buf = "";
let seq = 0;
const pend = new Map();
const call = (method, params = {}, sessionId) =>
  new Promise((resolve, reject) => {
    const id = ++seq;
    pend.set(id, { resolve, reject });
    b.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
  });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const cleanup = () => {
  try { b.kill(); } catch {}
  try { server.close(); } catch {}
  try { fs.rmSync(prof, { recursive: true, force: true, maxRetries: 3 }); } catch {}
};

server.listen(0, "127.0.0.1", async () => {
  const port = server.address().port;
  b = spawn(CHROME, ["--headless=new", "--remote-debugging-pipe", "--enable-unsafe-extension-debugging", `--user-data-dir=${prof}`, "--no-first-run", "--window-size=1200,900", "--autoplay-policy=no-user-gesture-required", "--enable-unsafe-webgpu", ...(process.env.TTS_CHROME_FLAGS || "").split(" ").filter(Boolean)], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
  b.stdio[4].on("data", (c) => {
    buf += c;
    for (let e; (e = buf.indexOf("\0")) >= 0; ) {
      const raw = buf.slice(0, e);
      buf = buf.slice(e + 1);
      if (!raw) continue;
      const m = JSON.parse(raw);
      if (m.id && pend.has(m.id)) {
        const j = pend.get(m.id);
        pend.delete(m.id);
        m.error ? j.reject(Error(JSON.stringify(m.error))) : j.resolve(m.result);
      }
    }
  });
  try {
    const { id: extId } = await call("Extensions.loadUnpacked", { path: ROOT });
    const { targetId } = await call("Target.createTarget", { url: "about:blank" });
    const { sessionId: s } = await call("Target.attachToTarget", { targetId, flatten: true });
    const ev = async (expression) => {
      const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, s);
      if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails).slice(0, 600));
      return r.result.value;
    };
    const until = async (expression, ms = 8000) => {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        if (await ev(expression).catch(() => false)) return true;
        await wait(100);
      }
      return false;
    };
    await call("Page.navigate", { url: `chrome-extension://${extId}/chatPoll.html?tab=0` }, s);
    await until("!!window.__cheeseChatPollPage && !!window.CheeseBuiltinTts");
    ok(await until("CheeseBuiltinTts.state.installed === false"), "처음에는 받지 않은 상태");
    ok(await ev(`!document.getElementById('cpTtsBuiltinGet').hidden && document.getElementById('cpTtsBuiltinRemove').hidden`), "받기 단추가 보이고 지우기는 숨는다");
    // 들어 보기 문장에 쓰는 목소리 목록(가짜 speechSynthesis 없이 → 컴퓨터 목소리 0개로 본다)
    await ev(`(() => { Object.defineProperty(window, 'speechSynthesis', { value: { getVoices: () => [], cancel() {}, speak() {}, addEventListener() {} }, configurable: true }); return true; })()`);

    // 동의 창: 받지 않은 채로 읽어 주기를 켜면 뜬다 → Esc(나중에) → 이 창에서는 켜기·들어 보기로 다시 뜨지 않는다 → [받기]로는 뜬다
    const modalOpen = `!document.getElementById('cpTtsModal').hidden`;
    await ev(`document.getElementById('cpTtsOn').click(), true`);
    ok(await until(modalOpen), "받지 않은 채로 읽어 주기를 켜면 동의 창이 뜬다");
    const facts = await ev(`[...document.querySelectorAll('.cp-tts-modal-facts dd')].map((d) => d.textContent.trim()).join('|')`);
    ok(facts.startsWith("Hugging Face|약 100MB|기기 내 처리|OpenRAIL-M"), `받는 곳·용량·처리 방식·라이선스: ${facts}`);
    ok(/IP 주소/.test(await ev(`document.getElementById('cpTtsModalPrivacy').textContent`)), "IP 같은 접속 정보가 받는 곳에 남는다고 알린다");
    ok(await ev(`(() => { const h = document.querySelector('[aria-label="AI 목소리 설명"]').dataset.help; return /Hugging Face 서버에 남을 수 있습니다/.test(h) && /채팅·계정 정보는 보내지 않습니다/.test(h) && !/받는 곳 서버/.test(h); })()`), "AI 목소리 '?': 접속 기록이 남는 곳(Hugging Face)을 밝히고 보내지 않는 것도 적는다");
    ok(await ev(`document.querySelector('[data-tts-modal="get"]').disabled`), "동의하기 전에는 받기 단추가 잠겨 있다");
    ok(/Open RAIL-M/.test(await ev(`fetch(document.querySelector('.cp-tts-modal-facts a').href).then((r) => r.text())`)), "라이선스 링크는 패키지 안 전문을 연다");
    await call("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }, s);
    await call("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }, s);
    ok(await until(`document.getElementById('cpTtsModal').hidden`), "Esc 는 '나중에'로 닫는다");
    await ev(`document.getElementById('cpTtsTest').click(), true`);
    await wait(300);
    ok(await ev(`document.getElementById('cpTtsModal').hidden`), "'나중에' 뒤에는 들어 보기로 다시 띄우지 않는다");
    await ev(`document.getElementById('cpTtsBuiltinGet').click(), true`);
    ok(await until(modalOpen), "[받기] 단추로는 언제든 뜬다");
    // 받는 주소만 로컬 서버로 바꿔 끼운다(창은 BUILTIN.download() 를 그대로 부른다)
    const useBase = (base) => ev(`(() => { window.__origDownload ||= CheeseBuiltinTts.download; CheeseBuiltinTts.download = () => window.__origDownload('${base}'); return true; })()`);
    await useBase(`http://127.0.0.1:${port}/bad/`);
    await ev(`document.getElementById('cpTtsModalAgree').click(), true`);
    ok(!(await ev(`document.querySelector('[data-tts-modal="get"]').disabled`)), "동의하면 받기 단추가 풀린다");
    await ev(`document.querySelector('[data-tts-modal="get"]').click(), true`);
    ok(await until(`!document.getElementById('cpTtsModalError').hidden && /맞지 않/.test(document.getElementById('cpTtsModalError').textContent)`) && (await ev(`CheeseBuiltinTts.state.installed === false && document.querySelector('[data-tts-modal="get"]').textContent === '다시 다운로드'`)), "SHA-256 이 다르면 두지 않고 창에 알린다");
    const progress = [];
    await ev(`(() => { window.__prog = []; window.__bar = false; CheeseBuiltinTts.subscribe((st) => { window.__prog.push(st.progress); if (st.downloading && !document.getElementById('cpTtsModalProgress').hidden && document.getElementById('cpTtsModalAgreeRow').hidden) window.__bar = true; }); return true; })()`);
    await useBase(`http://127.0.0.1:${port}/`);
    await ev(`document.querySelector('[data-tts-modal="get"]').click(), true`);
    ok(await until(`CheeseBuiltinTts.state.installed === true && !CheeseBuiltinTts.state.downloading`, 60000), "로컬 서버에서 받아 Cache Storage 에 둔다");
    progress.push(...(await ev("window.__prog")));
    ok(await ev("window.__bar"), "받는 동안 창에 진행 막대(동의 칸은 숨김)");
    ok(await until(`document.getElementById('cpTtsModal').hidden`), "다 받으면 창을 닫는다");
    await ev(`(CheeseBuiltinTts.download = window.__origDownload, true)`);
    ok(progress.some((p) => p > 0.1 && p < 0.9), "받는 동안 진행률을 알린다");
    ok(await ev(`caches.open('cheese-tts-supertonic3-int8-v1').then((c) => c.keys()).then((k) => k.length === 5 && k.every((r) => r.url.startsWith('https://huggingface.co/lirpa62/Supertonic-3-int8_for_Chzzk-Platter/resolve/')))`), "캐시 키는 Hugging Face 주소(어디서 받았든 같은 키)");
    ok(await until(`document.getElementById('cpTtsBuiltinGet').hidden && !document.getElementById('cpTtsBuiltinRemove').hidden`), "받으면 받기 단추를 숨기고 지우기를 보인다");

    // 목록·나눠 주기
    const menu = await ev(`[...document.querySelectorAll('#cpTtsVoice .cp-select-list li')].map((li) => li.classList.contains('cp-select-divider') ? '|' + li.textContent : li.textContent).join(',')`);
    ok(menu.startsWith("자동 (AI 여성 1),|AI 목소리,AI 여성 1,AI 여성 2") && /AI 남성 5$/.test(menu), `목록 맨 위에 AI 목소리 10개: ${menu.slice(0, 80)}`);
    const slots = await ev(`[...document.querySelectorAll('#cpTtsSlots .cp-tts-slot')].map((x) => x.textContent).join(',')`);
    ok(slots.startsWith("1. AI 여성 1,2. AI 남성 1,3. AI 여성 2,4. AI 남성 2") && slots.split(",").length === 10, `나눠 줄 목소리 10칸(여성·남성 번갈아): ${slots.slice(0, 60)}`);
    ok(/읽기 설정|AI 여성 1/.test(await ev(`document.getElementById('cpTtsSummary').textContent`)), "요약에 고른 목소리");

    // 소리 만들기(Worker)
    const first = await ev(`CheeseBuiltinTts.speak('오늘 방송 몇 시까지 해요?', 'F1', { rate: 1, volume: 0.5 })`);
    ok(first && first.seconds > 1 && first.seconds < 5 && first.ms > 0, `소리를 만들어 재생한다: ${JSON.stringify(first)}`);
    const backend = await ev("CheeseBuiltinTts.state.backend");
    ok(["webgpu", "wasm"].includes(backend), `만드는 곳: ${backend}`);
    const second = await ev(`CheeseBuiltinTts.speak('롤 티어 몇이에요? 저는 골드 3이에요.', 'M3', { rate: 1.5 })`);
    ok(second.seconds > 1 && second.seconds < first.seconds * 2.2, `빠르기·다른 목소리: ${JSON.stringify(second)}`);
    ok((await ev(`CheeseBuiltinTts.speak('ㅋㅋㅋㅋ 😀😀', 'F2')`)).seconds > 0.3, "초성·이모지 섞인 채팅도 읽는다(이모지는 뺌)");
    ok((await ev(`CheeseBuiltinTts.speak('😀😀♥', 'F2')`)).empty === true, "읽을 글자가 없으면 소리 없이 끝낸다");
    // 괄호 속 말(속마음): 조금 느리게 만들고 울림이 끝날 때까지 기다린 뒤 끝낸다
    const innerRun = await ev(`(async () => { const t = performance.now(); const r = await CheeseBuiltinTts.speak('쟤 뭐라는 거니?', 'F1', { inner: true }); return { ...r, wall: (performance.now() - t) / 1000 }; })()`);
    const plainRun = await ev(`CheeseBuiltinTts.speak('쟤 뭐라는 거니?', 'F1')`);
    ok(innerRun.seconds > plainRun.seconds && innerRun.wall >= innerRun.seconds + 0.5, `속마음 소리: 조금 길고 울림까지 기다린다(${JSON.stringify({ inner: innerRun.seconds, plain: plainRun.seconds, wall: innerRun.wall })})`);
    // 멈추기: 읽는 도중 stop → 곧 끝난다
    const stopped = await ev(`(async () => { const p = CheeseBuiltinTts.speak('아 그거 아니에요, 왼쪽 길로 가야 보스방이 나오고 오른쪽은 막혀 있어요.', 'F1'); await new Promise((r) => setTimeout(r, 1500)); const t = performance.now(); CheeseBuiltinTts.stop(); await p; return performance.now() - t; })()`);
    ok(stopped < 300, `멈추기 단추로 곧 멈춘다(${Math.round(stopped)}ms)`);
    // 들어 보기 단추 → AI 목소리로 읽는다(speak 를 감싸 본다)
    const viaButton = await ev(`(async () => { const orig = CheeseBuiltinTts.speak; let voice = ''; CheeseBuiltinTts.speak = (t, v, o) => { voice = v; return orig(t, v, o); }; document.getElementById('cpTtsTest').click(); for (let i = 0; i < 100 && !voice; i++) await new Promise((r) => setTimeout(r, 50)); CheeseBuiltinTts.speak = orig; return voice; })()`);
    ok(viaButton === "F1", `들어 보기는 고른(자동) AI 목소리로: ${viaButton}`);
    ok(await until(`/읽는 중|새 채팅|꺼짐|창을/.test(document.getElementById('cpTtsState').textContent)`), "상태 줄");

    // 지우기(두 번 누르기)
    await ev(`document.getElementById('cpTtsBuiltinRemove').click(), true`);
    ok(await until(`document.getElementById('cpTtsBuiltinRemove').textContent === '한 번 더 누르면 지웁니다' && CheeseBuiltinTts.state.installed === true`), "지우기는 한 번 더 물어본다");
    await ev(`document.getElementById('cpTtsBuiltinRemove').click(), true`);
    ok(await until(`CheeseBuiltinTts.state.installed === false && !document.getElementById('cpTtsBuiltinGet').hidden`), "두 번 누르면 지운다");
    ok(await ev(`caches.has('cheese-tts-supertonic3-int8-v1').then((x) => !x)`), "캐시를 비운다");
    ok(/AI 목소리를 받으면/.test(await ev(`document.getElementById('cpTtsState').textContent`)), "읽을 목소리가 없으면 AI 목소리를 받으라고 알린다");
  } catch (error) {
    console.log("FAIL", error.stack || error);
    failed += 1;
  } finally {
    cleanup();
    console.log(failed ? `${failed} FAILED` : "ALL PASS");
    process.exit(failed ? 1 : 0);
  }
});

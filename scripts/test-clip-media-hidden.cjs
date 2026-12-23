// 라이브·다시보기 플레이어의 오디오 믹서·비디오 필터 버튼을 숨겨도 클립의 믹서·필터는 그대로인지.
// 클립은 '클립·카페' 탭의 전용 스위치와 확장 전체 스위치만 따른다.
// 실제 확장을 헤드리스 Chrome 에 싣고, 가짜 클립 페이지(chzzk.naver.com/clips) 안 m.naver.com/shorts 프레임에서 본다.
"use strict";
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROOT = process.env.CHEESE_ROOT || path.join(__dirname, "..");
const CHROME = process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (ok, label) => {
  console.log(`  ${ok ? "PASS" : "FAIL"} ${label}`);
  if (!ok) failed += 1;
};

const TOP = `<!doctype html><meta charset="utf-8"><title>fake</title><body style="margin:0">
<iframe allow="autoplay" style="width:1000px;height:700px;border:0" src="https://m.naver.com/shorts/?serviceType=CHZZK&embed=true"></iframe>`;
const CLIP = `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#222"><video style="width:400px;height:600px" muted loop></video>
<div class="ToolWrapper-module__tool_top__x" style="position:absolute;left:420px;top:400px;display:flex;gap:16px"><div class="VolumeButtonView-module__group_sound__x">
<button class="VolumeButtonView-module__btn_sound__x" style="width:48px;height:48px">v</button></div></div><script>
const c=document.createElement("canvas");c.width=64;c.height=96;const g=c.getContext("2d");setInterval(()=>{g.fillStyle="hsl("+Date.now()%360+",80%,50%)";g.fillRect(0,0,64,96)},50);
const v=document.querySelector("video");v.srcObject=c.captureStream(20);v.play();</script>`;

(async () => {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), "cheese-clip-hidden-"));
  const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-pipe", "--enable-unsafe-extension-debugging", "--autoplay-policy=no-user-gesture-required",
    `--user-data-dir=${prof}`, "--no-first-run", "--window-size=1200,900"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
  const deadline = setTimeout(() => { console.error("시간 초과"); chrome.kill(); process.exit(1); }, 70000);
  let id = 0;
  let buf = Buffer.alloc(0);
  const pending = new Map();
  const handlers = [];
  chrome.stdio[4].on("data", (d) => {
    buf = Buffer.concat([buf, d]);
    for (let i; (i = buf.indexOf(0)) >= 0; ) {
      const m = JSON.parse(buf.subarray(0, i).toString());
      buf = buf.subarray(i + 1);
      const p = pending.get(m.id);
      if (m.id && p) {
        pending.delete(m.id);
        if (m.error) p.rej(new Error(JSON.stringify(m.error)));
        else p.res(m.result);
      } else handlers.forEach((h) => h(m));
    }
  });
  const call = (method, params = {}, sessionId) => new Promise((res, rej) => {
    pending.set(++id, { res, rej });
    chrome.stdio[3].write(`${JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })}\0`);
  });
  async function open(url, fake) {
    const { targetId } = await call("Target.createTarget", { url: "about:blank", newWindow: true });
    const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
    const s = (method, params) => call(method, params, sessionId);
    await s("Emulation.setFocusEmulationEnabled", { enabled: true });
    let clip = null; // m.naver.com 프레임의 페이지 월드
    if (fake) {
      await s("Fetch.enable", { patterns: [{ urlPattern: "http*" }] });
      handlers.push((m) => {
        if (m.sessionId !== sessionId) return;
        if (m.method === "Runtime.executionContextCreated" && m.params.context.origin === "https://m.naver.com" && m.params.context.auxData.isDefault) clip = m.params.context.id;
        if (m.method !== "Fetch.requestPaused") return;
        const { request, requestId, resourceType } = m.params;
        const doc = resourceType === "Document";
        const body = doc ? (new URL(request.url).hostname === "m.naver.com" ? CLIP : TOP) : "{}";
        void s("Fetch.fulfillRequest", { requestId, responseCode: 200, body: Buffer.from(body).toString("base64"),
          responseHeaders: [{ name: "Content-Type", value: doc ? "text/html; charset=utf-8" : "application/json" }] }).catch(() => {});
      });
    }
    await s("Runtime.enable");
    await s("Page.navigate", { url });
    const ev = async (expression) => {
      const r = await s("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true, ...(fake ? { contextId: clip } : {}) });
      if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400));
      return r.result.value;
    };
    const until = async (expression, ms = 8000) => {
      for (const t = Date.now(); Date.now() - t < ms; await wait(60)) if (await ev(expression).catch(() => false)) return true;
      return false;
    };
    return { ev, until };
  }
  try {
    const { id: ext } = await call("Extensions.loadUnpacked", { path: ROOT });
    const settings = await open(`chrome-extension://${ext}/settings.html?view=tab`);
    await settings.until("!!globalThis.chrome?.storage?.local");
    const set = (value) => settings.ev(`chrome.storage.local.set(${JSON.stringify(value)})`);
    const hide = async (value) => {
      await set({ cheeseFeatureHidden: { audioMixer: value, videoFilter: value } });
      await wait(700);
    };
    await set({
      cheeseFeatureHidden: { audioMixer: true, videoFilter: true },
      cheeseClipAudioMixerAlwaysOn: true, cheeseClipVideoFilterEnabled: true, cheeseClipVideoFilterAlwaysOn: true, cheeseVideoFilterHwNotice: false,
    });
    const MIXER = ".cheese-clip-audio-mixer-button";
    const FILTER = ".cheese-clip-video-filter-button";
    const shown = (sel) => `!!document.querySelector("${sel}")?.getClientRects().length`;
    const on = (sel) => `document.querySelector("${sel}")?.getAttribute("aria-pressed")==="true"`;
    const clip = await open("https://chzzk.naver.com/clips/fake", true);

    check(await clip.until(shown(MIXER)), "라이브·다시보기 믹서 버튼을 숨겨도 클립에 믹서 버튼이 있다");
    check(await clip.until(shown(FILTER)), "라이브·다시보기 필터 버튼을 숨겨도 클립에 필터 버튼이 있다");
    check(await clip.until(on(MIXER)) && await clip.until(on(FILTER)), "숨겨도 '항상 켜기'가 동작한다");

    await hide(false);
    await clip.ev(`document.querySelector("${MIXER}").dataset.same=document.querySelector("${FILTER}").dataset.same="1"`);
    await hide(true);
    const kept = (sel) => `document.querySelector("${sel}")?.dataset.same==="1"&&${on(sel)}`;
    check(await clip.ev(kept(MIXER)) && await clip.ev(kept(FILTER)), "클립을 보는 중에 숨겨도 효과와 버튼이 끊기지 않는다");

    await set({ cheeseClipAudioMixerEnabled: false });
    check(await clip.until(`!document.querySelector("${MIXER}")`) && await clip.ev(on(FILTER)), "클립 믹서 스위치를 끄면 믹서만 사라진다");
    await set({ cheeseClipVideoFilterEnabled: false });
    check(await clip.until(`!document.querySelector("${FILTER}")`), "클립 필터 스위치를 끄면 필터가 사라진다");
    await set({ cheeseClipAudioMixerEnabled: true, cheeseClipVideoFilterEnabled: true });
    check(await clip.until(`${shown(MIXER)}&&${shown(FILTER)}`), "다시 켜면 돌아온다");
    await set({ cheeseMasterEnabled: false });
    check(await clip.until(`!document.querySelector("${MIXER}")&&!document.querySelector("${FILTER}")`), "확장 전체를 끄면 둘 다 사라진다");
  } finally {
    clearTimeout(deadline);
    const closed = new Promise((r) => chrome.once("exit", r));
    chrome.kill();
    await Promise.race([closed, wait(3000)]);
    try { fs.rmSync(prof, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
  }
  console.log(failed ? `\n${failed}개 실패` : "\n전부 통과");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

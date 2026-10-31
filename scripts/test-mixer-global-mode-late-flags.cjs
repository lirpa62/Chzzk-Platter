// 전역 게인 '직접 조절 우선' 인데 채널에서 맞춘 게인 대신 전역 게인이 나오던 문제.
//
// 원인(실행으로 재현): 재방문 동작(global | channel)은 기능 설정 메시지로 오고,
//   믹서는 받기 전까지 global 로 둔다. 채널 저장값 응답이 그 메시지보다 먼저 오면
//   global 로 전역값을 덮고, 뒤늦게 channel 이 와도 다시 적용하지 않았다.
//
// 헤드리스 Chrome 에서 실제 audioMixer.js 를 돌린다. 저장소(content.js 브리지)와
// 영상 API 는 페이지 안에서 흉내 내고, 기능 설정 메시지만 늦게 보낸다.
const { spawn } = require("node:child_process");
const http = require("node:http");
const fs = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");

let src = fs.readFileSync(path.join(__dirname, "..", "src", "audioMixer.js"), "utf8");
const anchor = "  startMixerObserver();\n  // 휠 볼륨";
if (!src.includes(anchor)) throw Error("부트스트랩 위치를 찾지 못했다");
// 시험용 손잡이: 슬라이더와 같은 경로(handleSlider)로 게인을 바꾸고 상태를 읽는다.
src = src.replace(anchor, `  window.__mix = { setGain: (v) => handleSlider("gain", v), get gain() { return state.gain; }, get loaded() { return stateLoaded; } };\n` + anchor);

const CH = "a".repeat(32);
const page = (mode, flagDelay) => `<!doctype html><html data-cheese-platter-master-ready="1"><body>
<div class="pzp-pc"><video muted></video></div><script>
window.fetch = async () => new Response(JSON.stringify({ code: 200, content: { channel: { channelId: "${CH}" } } }), { status: 200 });
window.__loads = 0;
const S = { get: (k) => JSON.parse(localStorage.getItem(k) || "null"), set: (k, v) => localStorage.setItem(k, JSON.stringify(v)) };
if (!S.get("globalGain")) S.set("globalGain", { enabled: true, gain: 0.5 });
let flagsSent = false;
window.addEventListener("message", (e) => {
  const d = e.data;
  if (d?.source === "cheese-feature-flags-request") {
    if (flagsSent) return;
    flagsSent = true;
    setTimeout(() => window.postMessage({ source: "cheese-feature-flags", flags: {},
      mixerGlobalDefaultMode: "global", mixerGlobalGainDefaultMode: "${mode}",
      mixerGainRangeLoaded: true, mixerGainMin: 0.1, mixerGainMax: 2, mixerGainStep: 5 }, "*"), ${flagDelay});
    return;
  }
  if (d?.source !== "cheese-audio-mixer") return;
  const key = "audioMixer:" + d.channelId;
  if (d.type === "save") {
    const { customPresets, defaultCustomId, globalDefault, globalGainDefault, sharedSnapshot, ...perMedia } = d.state || {};
    S.set(key, perMedia);
  } else if (d.type === "load") {
    window.__loads += 1;
    const saved = S.get(key);
    window.postMessage({ source: "cheese-audio-mixer-content", type: "loaded", channelId: d.channelId,
      requestId: d.requestId, found: !!saved, shareAcrossChannels: false, sharedState: null,
      state: { ...(saved || {}), customPresets: [], defaultCustomId: "", globalDefault: null, globalGainDefault: S.get("globalGain") } }, "*");
  }
});
</script><script src="/am.js"></script></body></html>`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/am.js") {
    res.setHeader("content-type", "text/javascript");
    return res.end(src);
  }
  res.setHeader("content-type", "text/html");
  res.end(page(url.searchParams.get("mode"), Number(url.searchParams.get("delay") || 0)));
}).listen(0);

const dir = fs.mkdtempSync(path.join(tmpdir(), "cheese-mixer-late-flags-"));
const browser = spawn(process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", [
  "--headless=new", "--disable-gpu", "--no-first-run", "--remote-debugging-pipe", `--user-data-dir=${dir}`,
], { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
let buffer = "", seq = 0;
const pending = new Map();
browser.stdio[4].on("data", (chunk) => {
  buffer += chunk;
  for (let end; (end = buffer.indexOf("\0")) >= 0;) {
    const raw = buffer.slice(0, end);
    buffer = buffer.slice(end + 1);
    if (!raw) continue;
    const msg = JSON.parse(raw), job = pending.get(msg.id);
    if (!job) continue;
    pending.delete(msg.id);
    if (msg.error) job.reject(Error(JSON.stringify(msg.error))); else job.resolve(msg.result);
  }
});
const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const id = ++seq;
  pending.set(id, { resolve, reject });
  browser.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let failed = 0;
const ok = (cond, label) => {
  console.log((cond ? "  PASS " : "  FAIL ") + label);
  if (!cond) failed += 1;
};
const deadline = setTimeout(() => browser.kill("SIGTERM"), 60000);

(async () => {
  try {
    const { targetId } = await call("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
    const command = (m, p) => call(m, p, sessionId);
    const evaluate = async (expression) => {
      const r = await command("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails));
      return r.result.value;
    };
    await command("Page.enable");
    const port = server.address().port;
    const open = async (video, mode, delay) => {
      await command("Page.navigate", { url: `http://127.0.0.1:${port}/video/${video}?mode=${mode}&delay=${delay}` });
      await sleep(delay + 900);
      return evaluate("({ gain: window.__mix.gain, loaded: window.__mix.loaded, loads: window.__loads })");
    };

    // 직접 조절 우선 + 설정이 저장값보다 늦게 도착
    let s = await open(111, "channel", 600);
    ok(s.loaded && s.gain === 0.5, `처음 보는 채널은 전역 게인 50% (${s.gain})`);
    await evaluate("window.__mix.setGain(1)");
    await sleep(400);
    s = await open(111, "channel", 600);
    ok(s.gain === 1, `같은 다시보기 재방문: 직접 맞춘 100% 유지 (${s.gain})`);
    s = await open(222, "channel", 600);
    ok(s.gain === 1, `같은 채널의 다른 다시보기: 100% 유지 (${s.gain})`);
    await evaluate("window.__mix.setGain(1.2)");
    await sleep(400);
    s = await open(222, "channel", 600);
    ok(s.gain === 1.2, `120%로 다시 맞춘 뒤 재방문: 120% (${s.gain})`);

    // 전역값 우선: 늦게 와도 정책이 그대로라 다시 불러오지 않고 전역 게인
    s = await open(333, "global", 600);
    ok(s.gain === 0.5 && s.loads === 1, `전역값 우선: 50%, 저장값은 한 번만 불러온다 (${s.gain}, ${s.loads}회)`);
  } catch (error) {
    console.error(error);
    failed += 1;
  } finally {
    clearTimeout(deadline);
    const closed = new Promise((r) => browser.once("close", r));
    browser.kill();
    server.close();
    await closed; // 브라우저가 프로필을 다 쓰고 닫힌 뒤 지운다
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    if (failed) {
      console.log(`\n${failed} failed`);
      process.exit(1);
    }
    console.log("\nall passed");
  }
})();

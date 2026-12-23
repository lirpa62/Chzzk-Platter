// 17시간 넘는 방송의 나뉜 다시보기(2부)에서 찍은 스크린샷 이름의 {방송시각}.
// 실제 확장을 헤드리스 Chrome 에 싣고 가짜 다시보기 화면에서 버튼을 눌러 저장 이름을 본다.
//
// ⚠ 매니페스트에 적힌 순서만 봐서는 모자란다. 같은 파일을 격리 월드와 MAIN 월드에 같은 run_at 으로 올리면
//   Chrome 이 한쪽(격리)에만 넣어, vodStartTime.js 가 MAIN 에 없는데도 오류 없이 방송 시작 시각으로 떨어졌다.
"use strict";
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const CHROME = process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (ok, label) => {
  console.log(`  ${ok ? "PASS" : "FAIL"} ${label}`);
  if (!ok) failed += 1;
};

// 지어낸 방송: 1부 1001, 2부 1002(채팅 있음), 3부 1003(채팅 없음 → 앞 영상 사슬로 센다)
const OPEN_TEXT = "2026-12-10 10:00:00";
const OPEN = Date.parse("2026-12-10T10:00:00+09:00");
const PART_MS = 61200 * 1000;
const START = { 1001: OPEN + 4000, 1002: OPEN + PART_MS + 4000, 1003: OPEN + 2 * PART_MS };
const detail = (no) => ({
  videoNo: no, videoTitle: "가짜 방송", videoCategoryValue: "talk", liveOpenDate: OPEN_TEXT, livePv: 777, duration: 61200,
  channel: { channelId: "0123456789abcdef0123456789abcdef", channelName: "가짜채널" },
  nextVideo: no > 1001 ? { videoNo: no - 1, livePv: 777 } : null,
});
const PAGE = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>fake</title></head>
<body style="margin:0"><div id="layout-body"><section><div id="live_player_layout" style="width:900px;height:506px"><div class="pzp-pc pzp-pc--controls" style="position:relative;width:100%;height:100%">
<video class="webplayer-internal-video" muted autoplay playsinline style="width:100%;height:90%"></video>
<div class="pzp-pc__bottom-buttons" style="display:flex"><div class="pzp-pc__bottom-buttons-left"><button class="pzp-playback-switch">p</button></div><div class="pzp-pc__bottom-buttons-right"><button class="pzp-setting-button">s</button></div></div>
</div></div></section></div><script>
window.__names=[];
/* 이름만 받고 저장은 막는다(내려받은 파일을 남기지 않는다) */
addEventListener("message",(e)=>{if(e.data?.source==="cheese-screenshot-save"){e.stopImmediatePropagation();window.__names.push(e.data.filename)}},true);
const c=document.createElement("canvas");c.width=320;c.height=180;const x=c.getContext("2d");setInterval(()=>{x.fillStyle="#"+(Math.random()*4096|0).toString(16).padStart(3,"0");x.fillRect(0,0,320,180)},50);
const v=document.querySelector("video");v.srcObject=c.captureStream(20);v.play();</script></body></html>`;

function api(u) {
  let m = u.pathname.match(/^\/service\/v\d+\/videos\/(\d+)$/);
  if (m) return { code: 200, content: detail(Number(m[1])) };
  m = u.pathname.match(/^\/service\/v1\/videos\/(\d+)\/chats$/);
  if (m) {
    const no = Number(m[1]);
    return { code: 200, content: { nextPlayerMessageTime: null, previousVideoChats: [],
      videoChats: no === 1003 ? [] : [{ messageTime: START[no] + 30000, playerMessageTime: 30000, content: "가짜 채팅" }] } };
  }
  return {};
}

(async () => {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), "cheese-shot-name-"));
  const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-pipe", "--enable-unsafe-extension-debugging", `--user-data-dir=${prof}`, "--no-first-run"],
    { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"], env: { ...process.env, TZ: "Asia/Seoul" } });
  const deadline = setTimeout(() => { console.error("시간 초과"); chrome.kill(); process.exit(1); }, 50000);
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
    if (fake) {
      await s("Fetch.enable", { patterns: [{ urlPattern: "http*" }] });
      handlers.push((m) => {
        if (m.method !== "Fetch.requestPaused" || m.sessionId !== sessionId) return;
        const { request, requestId, resourceType } = m.params;
        const u = new URL(request.url);
        const doc = resourceType === "Document" && u.hostname === "chzzk.naver.com";
        void s("Fetch.fulfillRequest", {
          requestId, responseCode: 200, body: Buffer.from(doc ? PAGE : JSON.stringify(api(u))).toString("base64"),
          responseHeaders: [{ name: "Content-Type", value: doc ? "text/html; charset=utf-8" : "application/json" },
            { name: "Access-Control-Allow-Origin", value: "https://chzzk.naver.com" }, { name: "Access-Control-Allow-Credentials", value: "true" }],
        }).catch(() => {});
      });
    }
    await s("Page.navigate", { url });
    const ev = async (expression) => {
      const r = await s("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 300));
      return r.result.value;
    };
    const until = async (expression, ms = 8000) => {
      for (const t = Date.now(); Date.now() - t < ms; await wait(80)) if (await ev(expression).catch(() => false)) return true;
      return false;
    };
    return { ev, until };
  }
  try {
    await call("Browser.setDownloadBehavior", { behavior: "deny" });
    const { id: ext } = await call("Extensions.loadUnpacked", { path: ROOT });
    const settings = await open(`chrome-extension://${ext}/settings.html?view=tab`);
    await settings.until("!!globalThis.chrome?.storage?.local");
    await settings.ev(`chrome.storage.local.set({cheeseScreenshotNameFormat:"{제목}_{방송시각}"})`);
    const cases = [[1001, "1부"], [1002, "2부(채팅으로 잰 시작)"], [1003, "3부(채팅이 없어 앞 영상으로 센 시작)"]];
    await Promise.all(cases.map(async ([no, label]) => {
      const p = await open(`https://chzzk.naver.com/video/${no}`, true);
      const ready = await p.until(`!!document.querySelector(".cheese-screenshot-button")&&document.querySelector("video").videoWidth>0`, 15000);
      const main = await p.ev("typeof globalThis.CheeseVodStartTime");
      check(ready && main === "object", `${label}: 플레이어 스크립트(MAIN)에 시작 시각 모듈이 들어간다(${main})`);
      if (ready) await p.ev(`document.querySelector(".cheese-screenshot-button").click()`);
      await p.until("window.__names.length>0", 6000);
      const name = await p.ev("window.__names[0]||''");
      const position = await p.ev(`document.querySelector("video").currentTime`);
      const m = name.match(/_(\d{4})(\d\d)(\d\d)_(\d\d)(\d\d)(\d\d)\.png$/);
      const at = m ? Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}+09:00`) : NaN;
      const diff = (at - START[no]) / 1000;
      check(diff >= -1 && diff <= position + 1, `${label}: {방송시각}이 그 조각의 시작 + 재생 위치다(${name}, 시작에서 ${diff}초)`);
    }));
  } finally {
    clearTimeout(deadline);
    chrome.kill();
    await wait(200);
    try { fs.rmSync(prof, { recursive: true, force: true }); } catch {}
  }
  console.log(failed ? `\n${failed}개 실패` : "\n전부 통과");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

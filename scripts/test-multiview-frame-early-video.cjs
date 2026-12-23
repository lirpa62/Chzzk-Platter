// 멀티뷰 칸: content.js 가 실행될 때 영상이 이미 그려져 있어도 초기화가 끝까지 가는지.
// 실제 확장을 헤드리스 Chrome 에 싣고, 처음부터 영상이 있는 가짜 치지직 칸을 연다.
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

// 지어낸 채널·영상 번호
const LIVE = "0123456789abcdef0123456789abcdef";
const LIVE_AD = "1123456789abcdef0123456789abcdef";
const VOD = "123456";
const player = ({ ad = false, vod = false } = {}) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>fake</title></head>
<body style="margin:0"><div id="layout-body"><section><div id="live_player_layout" style="width:400px;height:225px"><div class="pzp-pc pzp-pc--controls">
<video class="webplayer-internal-video" muted playsinline style="width:100%;height:100%"></video>${ad ? '<div class="pzp-ad" style="width:50px;height:20px">ad</div>' : ""}
<div class="pzp-pc__bottom-buttons"><div class="pzp-pc__bottom-buttons-left"><button class="pzp-playback-switch">p</button></div><div class="pzp-pc__bottom-buttons-right"><button class="pzp-setting-button">s</button></div></div>
</div></div></section>${vod
    ? '<aside id="vod-aside" style="width:200px;height:200px"><button class="_close_button_x">x</button></aside>'
    : '<aside id="aside-chatting" style="width:200px;height:200px"><button aria-label="채팅 접기">x</button></aside>'}</div>
<script>window.__folds=0;const a=document.querySelector("aside");a.querySelector("button").addEventListener("click",()=>{window.__folds++;a.id==="vod-aside"?a.remove():a.classList.add("_is_folded_x")})</script></body></html>`;
const CELLS = [
  { id: "live", label: "라이브 칸", src: `/live/${LIVE}`, slot: LIVE, folds: true },
  { id: "vod", label: "다시보기 칸", src: `/video/${VOD}`, slot: `video:${VOD}`, folds: true },
  { id: "ad", label: "광고가 이미 떠 있는 라이브 칸", src: `/live/${LIVE_AD}`, slot: LIVE_AD, folds: false }, // 광고 중에는 접지 않고 기다린다
];
const HOST = `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0">
<script>window.__msgs=[];addEventListener("message",(e)=>{if(e.data?.source==="cheese-platter-multiview")window.__msgs.push({type:e.data.type,ch:e.data.channelId,ad:e.data.adPlaying})})</script>
${CELLS.map((c) => `<iframe id="${c.id}" name='cheese-multiview:${JSON.stringify({ cheeseMulti: "1", cheeseMultiChannelId: c.slot, cheeseMultiHost: "chzzk", cheeseMultiToken: "test-token-0123456789" })}' src="${c.src}" style="width:640px;height:300px"></iframe>`).join("\n")}</body></html>`;
const bodyFor = (pathname) => pathname === "/lives" ? HOST
  : player({ ad: pathname.endsWith(LIVE_AD), vod: pathname.startsWith("/video/") });

(async () => {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), "cheese-early-video-"));
  const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-pipe", "--enable-unsafe-extension-debugging", `--user-data-dir=${prof}`, "--no-first-run"],
    { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
  const deadline = setTimeout(() => { console.error("시간 초과"); chrome.kill(); process.exit(1); }, 40000);
  let id = 0;
  let buf = Buffer.alloc(0);
  const pending = new Map();
  let onEvent = () => {};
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
      } else onEvent(m);
    }
  });
  const call = (method, params = {}, sessionId) => new Promise((res, rej) => {
    pending.set(++id, { res, rej });
    chrome.stdio[3].write(`${JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })}\0`);
  });
  try {
    await call("Extensions.loadUnpacked", { path: ROOT });
    const { targetId } = await call("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
    const s = (method, params) => call(method, params, sessionId);
    const errors = [];
    onEvent = (m) => {
      if (m.sessionId !== sessionId) return;
      if (m.method === "Runtime.exceptionThrown") {
        const d = m.params.exceptionDetails;
        const text = d.exception?.description || d.text || "";
        if (/chrome-extension:/.test(`${d.url || ""}${text}`)) errors.push(text.split("\n").slice(0, 2).join(" ").slice(0, 200));
      }
      if (m.method !== "Fetch.requestPaused") return;
      const { request, requestId, resourceType } = m.params;
      const u = new URL(request.url);
      const doc = resourceType === "Document" && u.hostname === "chzzk.naver.com";
      void s("Fetch.fulfillRequest", {
        requestId, responseCode: 200, body: Buffer.from(doc ? bodyFor(u.pathname) : "{}").toString("base64"),
        responseHeaders: [{ name: "Content-Type", value: doc ? "text/html; charset=utf-8" : "application/json" }],
      }).catch(() => {});
    };
    await s("Runtime.enable");
    await s("Fetch.enable", { patterns: [{ urlPattern: "http*" }] });
    await s("Page.navigate", { url: "https://chzzk.naver.com/lives" });
    const ev = async (expression) => (await s("Runtime.evaluate", { expression, returnByValue: true })).result.value;
    const until = async (expression, ms = 4000) => {
      for (const t = Date.now(); Date.now() - t < ms; await wait(80)) if (await ev(expression).catch(() => false)) return true;
      return false;
    };
    for (const c of CELLS) {
      const got = (type) => `(window.__msgs||[]).some(m=>m.type==="${type}"&&m.ch==="${c.slot}")`;
      check(await until(got("FRAME_READY")), `${c.label}: 준비됐다고 부모에 알린다(초기화가 끝까지 갔다)`);
      check(await until(got("FRAME_AD_STATUS")), `${c.label}: 이미 있던 영상을 붙이고 광고 상태를 알린다`);
      const folds = `document.getElementById("${c.id}").contentWindow.__folds`;
      if (c.folds) check(await until(`${folds}===1`), `${c.label}: 채팅을 한 번 눌러 접는다`);
      else {
        check(await until(`(window.__msgs||[]).some(m=>m.ch==="${c.slot}"&&m.ad===true)`), `${c.label}: 광고 중이라고 알린다`);
        check((await ev(folds)) === 0, `${c.label}: 광고 중에는 채팅 접기를 기다린다`);
      }
    }
    await wait(500);
    check(errors.length === 0, `확장 스크립트 예외 없음${errors.length ? `(${errors.length}개): ${[...new Set(errors)].join(" / ")}` : ""}`);
  } finally {
    clearTimeout(deadline);
    chrome.kill();
    await wait(200);
    try { fs.rmSync(prof, { recursive: true, force: true }); } catch {}
  }
  console.log(failed ? `\n${failed}개 실패` : "\n전부 통과");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

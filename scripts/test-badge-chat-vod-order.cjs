// 배지 채팅 모아보기(다시보기): 채팅을 그 채팅의 재생 시점(MAIN 표식 data-cheese-chat-play-ms)으로 시간을 쓰고 순서대로
// 끼워 넣는다. 채팅창을 위로 스크롤해 불러온 지난 채팅도 제자리에 들어가고, 새 채팅처럼 알리지 않는다. 표식이 늦게
// 붙으면(어림한 시점) 나중에 고쳐 제자리로 옮긴다. 가짜 다시보기 채팅창·영상 위치로 헤드리스에서 확인한다.
"use strict";
const { spawn } = require("node:child_process");
const { mkdtempSync, rmSync, readFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");

const SRC = readFileSync(join(__dirname, "..", "src/multiviewBadgeChat.js"), "utf8");
const PAGE = `<!doctype html><html class="theme_dark"><head><meta charset="utf-8"><style>
  body { margin:0; background:#141517; color:#fff; font:13px sans-serif; }
  aside { width:340px; height:800px; }
  .h { height:44px; display:flex; justify-content:space-between; align-items:center; }
  .h h2 { margin:0; font-size:15px; }
</style></head><body>
<aside id="vod-aside"><div class="_container_vod" style="display:flex;flex-direction:column;height:100%">
  <div class="h"><h2>라이브 채팅 다시보기</h2><div class="_buttons_x"><button>더보기</button></div></div>
  <div class="_content_vod" style="flex:1 1 auto;min-height:0"><div class="_list_vod" style="height:100%;display:flex;flex-direction:column-reverse;overflow:auto"><div class="_list_bottom_v"></div></div></div>
</div></aside><video></video></body></html>`;

// 다시보기 채팅 줄. playMs 가 있으면 MAIN 표식처럼 재생 시점을 단다. top 이면 목록 위쪽(지난 채팅)에.
const ROW_FN = `(nick, text, playMs, top) => {
  const list = document.querySelector("._list_vod");
  const item = document.createElement("div");
  item.className = "_item_x";
  if (playMs !== null && playMs !== undefined) item.setAttribute("data-cheese-chat-play-ms", String(playMs));
  item.innerHTML = '<div class="_chatting_message_x"><button class="_nickname_btn _name_x"><img src="https://ssl.pstatic.net/static/nng/glive/icon/manager.png" alt="채널 관리자"><span class="_nickname_x"></span></button><span class="_text_x"></span></div>';
  item.querySelector("._nickname_x").textContent = nick;
  if (nick === "그냥시청자") item.querySelector("img").remove(); // 역할 없는 시청자
  item.querySelector("._text_x").textContent = text;
  if (top) list.append(item); else list.insertBefore(item, list.firstChild.nextSibling);
  return item;
}`;

const dir = mkdtempSync(join(tmpdir(), "cheese-badge-vod-order-"));
const chrome = spawn(
  process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ["--headless=new", "--disable-gpu", "--no-first-run", "--remote-debugging-pipe", `--user-data-dir=${dir}`],
  { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] },
);
let buf = "";
let seq = 0;
const pending = new Map();
chrome.stdio[4].on("data", (chunk) => {
  buf += chunk;
  for (let end; (end = buf.indexOf("\0")) >= 0;) {
    const raw = buf.slice(0, end);
    buf = buf.slice(end + 1);
    if (!raw) continue;
    const msg = JSON.parse(raw);
    const job = pending.get(msg.id);
    if (!job) continue;
    pending.delete(msg.id);
    msg.error ? job.reject(Error(JSON.stringify(msg.error))) : job.resolve(msg.result);
  }
});
const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const id = ++seq;
  pending.set(id, { resolve, reject });
  chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
});
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

(async () => {
  let failed = 0;
  const ok = (condition, label) => {
    console.log(`${condition ? "  PASS" : "  FAIL"} ${label}`);
    if (!condition) failed += 1;
  };
  try {
    const { targetId } = await call("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
    const ev = async (expression) => {
      const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId);
      if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails).slice(0, 800));
      return r.result.value;
    };
    await ev(`document.open(); document.write(${JSON.stringify(PAGE)}); document.close(); true`);
    await ev(`(() => {
      window.__t = 100;
      Object.defineProperty(document.querySelector("video"), "currentTime", { get: () => window.__t, set: (v) => { window.__t = v; }, configurable: true });
      window.__store = { cheeseBadgeChatToast: true };
      window.chrome = { storage: { local: { get: async (keys) => { const out = {}; [].concat(keys).forEach((k) => { if (k in window.__store) out[k] = window.__store[k]; }); return out; }, set: async () => {} },
        onChanged: { addListener() {}, removeListener() {} } } };
      const s = document.createElement("script"); s.textContent = ${JSON.stringify(SRC)}; document.head.append(s);
      window.addRow = ${ROW_FN};
      addRow("그냥시청자", "안녕", 90000);
      window.__dispose = CheeseMultiviewBadgeChat.createRoleHighlighter(window, { rootSelector: "aside#vod-aside", vod: true, pillPlacement: "buttons" });
      return true;
    })()`);
    await sleep(400);
    const list = () => ev(`(() => { const pop = document.querySelector(".cheese-mv-badge-chat-popover");
      return [...pop.querySelectorAll(".cheese-mv-badge-chat-item")].map((i) => i.querySelector(".cheese-mv-badge-chat-item-time")?.textContent + " " + i.querySelector(".cheese-mv-badge-chat-item-message").textContent); })()`);
    // 재생 중 지나간 채팅
    await ev(`addRow("매니저하나", "95초 공지", 95000); addRow("매니저하나", "99초 공지", 99000); true`);
    await sleep(300);
    const toastBefore = await ev(`document.querySelectorAll(".cheese-mv-badge-chat-toast").length`);
    // 채팅창을 위로 스크롤해 불러온 지난 채팅(목록 위쪽에 붙는다)
    await ev(`addRow("매니저둘", "60초 공지", 60000, true); addRow("매니저둘", "30초 공지", 30000, true); true`);
    await sleep(300);
    const toastAfter = await ev(`document.querySelectorAll(".cheese-mv-badge-chat-toast").length`);
    await ev(`document.querySelector(".cheese-mv-badge-chat-trigger").click(); true`);
    await sleep(250);
    let rows = await list();
    ok(JSON.stringify(rows) === JSON.stringify(["00:30 30초 공지", "01:00 60초 공지", "01:35 95초 공지", "01:39 99초 공지"]),
      `스크롤로 불러온 지난 채팅도 재생 시점 순서로 끼우고 그 시점을 시간으로 쓴다 ${JSON.stringify(rows)}`);
    ok(toastAfter === toastBefore, `스크롤로 불러온 지난 채팅은 새 채팅처럼 토스트로 알리지 않는다 ${toastBefore}→${toastAfter}`);
    // 표식이 늦게 붙는 줄: 먼저 지금 위치(2:00)로 어림했다가, 표식(1:50)이 붙으면 고쳐 제자리로
    await ev(`window.__t = 120; window.__late = addRow("매니저셋", "늦게 표시", null); true`);
    await sleep(300);
    rows = await list();
    ok(rows.at(-1) === "02:00 늦게 표시", `표식이 없으면 지금 위치로 어림한다 ${JSON.stringify(rows)}`);
    await ev(`window.__late.setAttribute("data-cheese-chat-play-ms", "50000"); true`);
    await sleep(300);
    rows = await list();
    ok(JSON.stringify(rows) === JSON.stringify(["00:30 30초 공지", "00:50 늦게 표시", "01:00 60초 공지", "01:35 95초 공지", "01:39 99초 공지"]),
      `표식이 붙으면 시간을 고치고 제자리로 옮긴다 ${JSON.stringify(rows)}`);
    // 같은 줄이 다시 그려져도(같은 시점) 한 번만
    await ev(`addRow("매니저하나", "95초 공지", 95000, true); true`);
    await sleep(300);
    rows = await list();
    ok(rows.length === 5, `같은 시점의 같은 채팅이 다시 그려져도 한 번만 ${JSON.stringify(rows)}`);
    await ev(`window.__dispose(); true`);
  } catch (error) {
    console.error(error);
    failed += 1;
  } finally {
    await new Promise((resolve) => {
      chrome.once("exit", resolve);
      chrome.kill();
    });
    rmSync(dir, { recursive: true, force: true });
  }
  console.log(failed ? `FAIL ${failed}` : "전부 통과");
  process.exit(failed ? 1 : 0);
})();

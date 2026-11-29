// 배지 채팅 모아보기 세션 캐시: 같은 탭에서 새로고침(·SPA 이동)해도 그 채널에서 모은 채팅을 다시 보여 주고,
// 채팅창에 이미 떠 있던 같은 채팅은 두 번 넣지 않으며, 날짜가 바뀌면 구분선을 넣는다. 끄면 되살리지 않고 지운다.
// 채널 ID 는 주소(/live/<id>)에서 읽으므로 작은 로컬 서버로 가짜 채팅창을 /live/<id> 에 띄운다. 닉네임은 지어낸 값이다.
"use strict";
const { spawn } = require("node:child_process");
const http = require("node:http");
const { mkdtempSync, rmSync, readFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");

const root = join(__dirname, "..");
const SRC = readFileSync(join(root, "src/multiviewBadgeChat.js"), "utf8");
const CHANNEL = "0123456789abcdef0123456789abcdef"; // 지어낸 채널 ID
const PAGE = `<!doctype html><html class="theme_dark"><head><meta charset="utf-8"><style>
  body { margin:0; background:#141517; color:#fff; font:13px sans-serif; }
  aside { display:flex; flex-direction:column; width:340px; height:800px; position:relative; }
  .h { height:44px; display:flex; justify-content:center; align-items:center; }
  .h h2 { margin:0; font-size:15px; }
  ._container_list { flex:1 1 auto; min-height:0; overflow:hidden; }
  ._wrapper_list { height:100%; display:flex; flex-direction:column-reverse; overflow:auto; }
</style></head><body>
<aside id="aside-chatting"><div class="h"><h2>채팅</h2></div>
<div class="_container_list"><div class="_wrapper_list"><div class="_list_bottom_x"></div></div></div></aside>
</body></html>`;

const ROW_FN = `(nick, text, role) => {
  const list = document.querySelector("#aside-chatting ._wrapper_list");
  const item = document.createElement("div");
  item.className = "_item_x";
  const msg = document.createElement("div");
  msg.className = "_chatting_message_x";
  const btn = document.createElement("button");
  btn.className = "_nickname_btn _name_x";
  btn.style.color = "rgb(120, 200, 255)";
  if (role === "manager") {
    const img = document.createElement("img");
    img.src = "https://ssl.pstatic.net/static/nng/glive/icon/manager.png";
    img.alt = "채널 관리자";
    btn.append(img);
  }
  const name = document.createElement("span");
  name.className = "_nickname_x";
  name.textContent = nick;
  btn.append(name);
  const body = document.createElement("span");
  body.className = "_text_x";
  body.textContent = text;
  msg.append(btn, body);
  item.append(msg);
  list.insertBefore(item, list.firstChild.nextSibling);
}`;

// chrome.storage 는 localStorage 에 흉내 낸다(새로고침해도 설정이 남게).
const SETUP = `(() => {
  const load = () => { try { return JSON.parse(localStorage.getItem("__store") || "{}"); } catch { return {}; } };
  window.chrome = { storage: {
    local: {
      get: async (keys) => { const store = load(); const out = {}; [].concat(keys).forEach((k) => { if (k in store) out[k] = store[k]; }); return out; },
      set: async (obj) => { localStorage.setItem("__store", JSON.stringify({ ...load(), ...obj })); },
    },
    onChanged: { addListener() {}, removeListener() {} },
  } };
  const s = document.createElement("script"); s.textContent = ${JSON.stringify(SRC)}; document.head.append(s);
  window.addRow = ${ROW_FN};
  return true;
})()`;
const START = `window.__dispose = CheeseMultiviewBadgeChat.createRoleHighlighter(window, { rootSelector: "aside#aside-chatting" }); true`;

const server = http.createServer((req, res) => {
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(PAGE);
});

const dir = mkdtempSync(join(tmpdir(), "cheese-badge-session-"));
let chrome = null;
let buf = "";
let seq = 0;
const pending = new Map();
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
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const url = `http://127.0.0.1:${server.address().port}/live/${CHANNEL}`;
    chrome = spawn(
      process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      ["--headless=new", "--disable-gpu", "--no-first-run", "--remote-debugging-pipe", `--user-data-dir=${dir}`],
      { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] },
    );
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
    const { targetId } = await call("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
    await call("Page.enable", {}, sessionId);
    const ev = async (expression) => {
      const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId);
      if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails).slice(0, 800));
      return r.result.value;
    };
    const open = async () => {
      await call("Page.navigate", { url }, sessionId);
      await sleep(500);
      await ev(SETUP);
    };
    const popover = () => ev(`(() => {
      const trigger = document.querySelector(".cheese-mv-badge-chat-trigger");
      const pop = document.querySelector(".cheese-mv-badge-chat-popover");
      return {
        count: trigger?.querySelector(".cheese-mv-badge-chat-count")?.hidden === false ? trigger.querySelector(".cheese-mv-badge-chat-count").textContent : "",
        rows: [...(pop?.querySelectorAll(".cheese-mv-badge-chat-list > *") || [])].map((el) =>
          el.classList.contains("cheese-mv-badge-chat-date-divider") ? "[" + el.textContent + "]" : el.querySelector(".cheese-mv-badge-chat-item-message")?.textContent),
      };
    })()`);
    const openPopover = async () => {
      await ev(`document.querySelector(".cheese-mv-badge-chat-trigger").click(); true`);
      await sleep(200);
    };

    // 1) 모으고 저장
    await open();
    await ev(`addRow("그냥시청자", "안녕하세요", ""); ${START}`);
    await sleep(300);
    await ev(`addRow("매니저하나", "첫 공지", "manager"); addRow("매니저둘", "두 번째 공지", "manager"); true`);
    await sleep(1300); // 저장은 0.8초 뒤에 몰아서
    const saved = await ev(`JSON.parse(sessionStorage.getItem("cheeseBadgeChatSession:${CHANNEL}") || "null")?.items?.map((i) => i.text + "|" + (Number.isFinite(i.capturedAt) ? "t" : "-"))`);
    ok(JSON.stringify(saved) === JSON.stringify(["첫 공지|t", "두 번째 공지|t"]), `모은 채팅을 탭 세션 저장소에 채널별로 둔다 ${JSON.stringify(saved)}`);

    // 2) 새로고침: 되살리고, 채팅창에 이미 떠 있던 같은 채팅은 두 번 넣지 않고, 읽은 것으로 친다
    await open();
    await ev(`addRow("그냥시청자", "안녕하세요", ""); addRow("매니저둘", "두 번째 공지", "manager"); ${START}`);
    await sleep(400);
    let st = await popover();
    ok(st.count === "", `되살린 채팅은 읽은 것으로 친다(알림 버튼 수 없음) ${JSON.stringify(st)}`);
    await openPopover();
    st = await popover();
    const todayLabel = (() => { const d = new Date(); return `[${d.getMonth() + 1}월 ${d.getDate()}일 ${"일월화수목금토"[d.getDay()]}요일]`; })();
    // 라이브는 첫 카드 위에 늘 그 날짜 구분선을 둔다(2026-11-30 사용자 결정).
    ok(JSON.stringify(st.rows) === JSON.stringify([todayLabel, "첫 공지", "두 번째 공지"]),
      `새로고침해도 모은 채팅이 남고, 채팅창에 떠 있던 같은 채팅은 한 번만 ${JSON.stringify(st.rows)}`);
    await ev(`addRow("매니저하나", "새로고침 뒤 공지", "manager"); true`);
    await sleep(300);
    st = await popover();
    ok(st.rows.at(-1) === "새로고침 뒤 공지" && st.rows.length === 4, `되살린 뒤 새 채팅은 이어서 붙는다 ${JSON.stringify(st.rows)}`);
    await sleep(1000);

    // 3) 날짜 구분선: 새로고침한 뒤(떠날 때 저장이 끝난 다음) 첫 채팅을 어제로 바꿔 두고 붙는다
    await open();
    await ev(`(() => { const key = "cheeseBadgeChatSession:${CHANNEL}"; const data = JSON.parse(sessionStorage.getItem(key));
      data.items[0].capturedAt = Date.now() - 86400000; sessionStorage.setItem(key, JSON.stringify(data)); return true; })()`);
    await ev(`addRow("그냥시청자", "안녕하세요", ""); ${START}`);
    await sleep(400);
    await openPopover();
    st = await popover();
    const yesterday = new Date(Date.now() - 86400000);
    const today = new Date();
    const label = (d) => `${d.getMonth() + 1}월 ${d.getDate()}일 ${"일월화수목금토"[d.getDay()]}요일`;
    ok(JSON.stringify(st.rows) === JSON.stringify([`[${label(yesterday)}]`, "첫 공지", `[${label(today)}]`, "두 번째 공지", "새로고침 뒤 공지"]),
      `맨 위에 첫 채팅 날짜, 날짜가 바뀌는 곳에 구분선 ${JSON.stringify(st.rows)}`);

    // 4) 끄면 되살리지 않고 지운다
    await ev(`chrome.storage.local.set({ cheeseBadgeChatKeepSession: false }); true`);
    await open();
    await ev(`addRow("그냥시청자", "안녕하세요", ""); ${START}`);
    await sleep(500);
    await openPopover();
    st = await popover();
    const left = await ev(`sessionStorage.getItem("cheeseBadgeChatSession:${CHANNEL}")`);
    ok(st.rows.length === 0 && left === null, `설정을 끄면 되살리지 않고 저장해 둔 것도 지운다 ${JSON.stringify({ rows: st.rows, left })}`);
  } catch (error) {
    console.error(error);
    failed += 1;
  } finally {
    if (chrome) {
      await new Promise((resolve) => {
        chrome.once("exit", resolve);
        chrome.kill();
      });
    }
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
  console.log(failed ? `FAIL ${failed}` : "전부 통과");
  process.exit(failed ? 1 : 0);
})();

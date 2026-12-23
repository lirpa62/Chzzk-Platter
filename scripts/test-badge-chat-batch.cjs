// 배지 채팅 모아보기: 채팅 줄이 한꺼번에 그려질 때의 비용과, 목록이 가득 찼을 때 읽던 자리.
// - 다른 탭에서 돌아오면 치지직이 밀린 줄을 한꺼번에 그린다. 배지 채팅 하나마다 목록·알림 버튼을 다시 맞추고, 다시보기는
//   변경 하나마다 채팅 목록 전체를 훑어 화면이 멈췄다.
// - 목록이 150개로 차면 새 채팅마다 맨 위 카드가 빠지는데, 앞 스크롤 값으로 되돌려 읽던 자리가 튀었다.
// 가짜 페이지에 multiviewAchievementBridge.js·multiviewBadgeChat.js 를 그대로 싣는다. 닉네임·채널은 지어낸 값이다.
"use strict";
const { spawn } = require("node:child_process");
const { mkdtempSync, rmSync, readFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");

const src = (name) => readFileSync(join(__dirname, "..", "src", name), "utf8");
const CH = "0123456789abcdef0123456789abcdef";
const PAGES = { live: `https://chzzk.naver.com/live/${CH}`, vod: "https://chzzk.naver.com/video/111" };
const CSS = `body{margin:0;background:#141517;color:#fff;font:13px sans-serif}aside{display:flex;flex-direction:column;width:360px;height:900px;position:relative}
.h{height:44px;display:flex;justify-content:center;align-items:center}.h h2{margin:0;font-size:15px}
._container_list{flex:1 1 auto;min-height:0;overflow:hidden}._wrapper_list{height:100%;display:flex;flex-direction:column-reverse;overflow:auto}`;

const HELPERS = `(() => {
  window.reads = 0;
  window.makeAside = (vod) => {
    const room = document.createElement("div");
    room.innerHTML = '<aside id="' + (vod ? "vod-aside" : "aside-chatting") + '"><div class="h"><h2>' + (vod ? "라이브 채팅 다시보기" : "채팅") +
      '</h2><div class="_buttons_x"><button>더보기</button></div></div><div class="_container_list"><div class="_wrapper_list"><div class="_list_bottom_x"></div></div></div></aside>';
    document.body.append(room);
  };
  window.count = 0;
  // 배지 채팅 n 개를 한 번에(같은 작업 안에서 줄마다 따로) 그린다.
  window.draw = (n, badge = true) => {
    const list = document.querySelector("aside ._wrapper_list");
    for (let i = 0; i < n; i += 1) {
      count += 1;
      const at = 1700000000000 + count * 1000;
      const message = { user: "u" + count, time: at, playerMessageTime: count * 1000, type: 1, status: "NORMAL", content: "글 " + count, extras: "{}",
        profile: JSON.stringify({ userIdHash: "u" + count, nickname: "가짜" + count, userRoleCode: badge ? "streaming_chat_manager" : "common_user" }) };
      const item = document.createElement("div");
      item.className = "_item_x";
      item.__reactProps$t = { children: { props: { get chatMessage() { reads += 1; return message; } } } };
      item.innerHTML = '<div class="_chatting_message_x"><button class="_nickname_btn _name_x">' +
        (badge ? '<img src="https://ssl.pstatic.net/static/nng/glive/icon/manager.png" alt="채널 관리자">' : "") +
        '<span class="_nickname_x">가짜' + count + '</span></button><span class="_text_x">글 ' + count + '</span></div>';
      list.insertBefore(item, list.firstChild.nextSibling);
    }
  };
  // 목록 높이를 읽은 횟수(강제 레이아웃이 일어나는 자리).
  window.heights = 0;
  const height = Object.getOwnPropertyDescriptor(Element.prototype, "scrollHeight");
  Object.defineProperty(Element.prototype, "scrollHeight", { configurable: true, get() {
    if (this.classList.contains("cheese-mv-badge-chat-list")) heights += 1;
    return height.get.call(this);
  } });
  const store = { cheeseBadgeChatLive: true, cheeseBadgeChatVod: true, cheeseBadgeChatKeepSession: false };
  window.chrome = { runtime: { id: "test" }, storage: { local: {
    get: async (keys) => Object.fromEntries([].concat(keys).filter((k) => k in store).map((k) => [k, store[k]])),
    set: async (o) => { Object.assign(store, o); } }, onChanged: { addListener() {}, removeListener() {} } } };
  document.documentElement.dataset.cheesePlatterMasterReady = "1";
  window.popList = () => document.querySelector(".cheese-mv-badge-chat-list");
  window.cards = () => [...document.querySelectorAll(".cheese-mv-badge-chat-item")];
  window.gap = () => { const l = popList(); return l.scrollHeight - l.scrollTop - l.clientHeight; };
  // 맨 위에 보이는 카드와 그 자리.
  window.topCard = () => { const l = popList().getBoundingClientRect(); const c = cards().find((x) => x.getBoundingClientRect().top >= l.top);
    return { c, y: c.getBoundingClientRect().top - l.top }; };
})()`;

const dir = mkdtempSync(join(tmpdir(), "cheese-badge-batch-"));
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
    chrome = spawn(
      process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      ["--headless=new", "--disable-gpu", "--no-first-run", "--remote-debugging-pipe", `--user-data-dir=${dir}`],
      { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] },
    );
    let session = "";
    chrome.stdio[4].on("data", (chunk) => {
      buf += chunk;
      for (let end; (end = buf.indexOf("\0")) >= 0;) {
        const msg = JSON.parse(buf.slice(0, end));
        buf = buf.slice(end + 1);
        if (msg.method === "Fetch.requestPaused") {
          const page = msg.params.resourceType === "Document";
          void call("Fetch.fulfillRequest", { requestId: msg.params.requestId, responseCode: page ? 200 : 404,
            responseHeaders: [{ name: "content-type", value: "text/html; charset=utf-8" }],
            body: Buffer.from(page ? `<!doctype html><html class="theme_dark"><head><meta charset="utf-8"><style>${CSS}</style></head><body></body></html>` : "").toString("base64") },
          session).catch(() => {});
          continue;
        }
        const job = pending.get(msg.id);
        if (!job) continue;
        pending.delete(msg.id);
        msg.error ? job.reject(Error(JSON.stringify(msg.error))) : job.resolve(msg.result);
      }
    });
    const { targetId } = await call("Target.createTarget", { url: "about:blank" });
    ({ sessionId: session } = await call("Target.attachToTarget", { targetId, flatten: true }));
    await call("Page.enable", {}, session);
    await call("Fetch.enable", { patterns: [{ urlPattern: "*" }] }, session);
    await call("Emulation.setDeviceMetricsOverride", { width: 900, height: 1000, deviceScaleFactor: 1, mobile: false }, session);
    const ev = async (expression) => {
      const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, session);
      if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails).slice(0, 800));
      return r.result.value;
    };
    const load = async (kind) => {
      await call("Page.navigate", { url: PAGES[kind] }, session);
      await sleep(400);
      await ev(HELPERS);
      await ev(`makeAside(${kind === "vod"}); true`);
      for (const name of ["transparentNick.js", "multiviewAchievementBridge.js", "chatRecapStore.js", "multiviewBadgeChat.js"]) await ev(src(name) + "\n;true");
      await sleep(500);
    };
    const open = async () => {
      await ev(`document.querySelector(".cheese-mv-badge-chat-trigger").click(); true`);
      await sleep(600);
    };
    const wheel = async (deltaY) => {
      const [x, y] = await ev(`(() => { const r = popList().getBoundingClientRect(); return [r.left + 60, r.top + r.height / 2]; })()`);
      await call("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY }, session);
    };

    for (const kind of ["live", "vod"]) {
      const name = kind === "vod" ? "다시보기" : "라이브";
      await load(kind);
      await ev(`draw(3); true`);
      await sleep(400);
      await open();
      await ev(`heights = 0; reads = 0; draw(40); true`);
      await sleep(500);
      ok(await ev(`cards().length`) === 43, `${name}: 한꺼번에 그려진 배지 채팅이 모두 모인다(${await ev("cards().length")})`);
      const heights = await ev("heights");
      ok(heights <= 12, `${name}: 줄 40개에 목록 높이를 줄마다 재지 않는다(${heights}번)`);
      await ev(`reads = 0; draw(200, false); true`);
      await sleep(500);
      const reads = await ev("reads");
      ok(reads <= 200 * 6, `${name}: 줄 200개가 한꺼번에 붙어도 줄마다 몇 번만 읽는다(${reads}번)`);
      ok(await ev(`[...document.querySelectorAll("aside ._item_x")].every((x) => x.hasAttribute("data-cheese-chat-msg-key"))`),
        `${name}: 줄마다 표식이 붙는다`);
    }

    // 목록이 가득 찬 뒤 올려 읽는 중
    await load("live");
    await ev(`draw(150); true`);
    await sleep(500);
    await open();
    ok(await ev("cards().length === 150 && gap() < 2"), "150개로 차고, 열면 맨 아래를 본다");
    await ev("draw(2); true");
    await sleep(500);
    ok(await ev("cards().length === 150 && gap() < 2"), "맨 아래를 보고 있으면 새 채팅을 따라간다");
    await wheel(-900);
    await sleep(700);
    await ev("window.before = topCard(); true");
    let worst = 0;
    for (let i = 0; i < 6; i += 1) {
      await ev(`draw(${i % 2 ? 1 : 3}); true`);
      await sleep(350);
      worst = Math.max(worst, await ev(`Math.abs(before.c.getBoundingClientRect().top - popList().getBoundingClientRect().top - before.y)`));
    }
    ok(await ev("cards().length") === 150 && worst < 2, `올려 읽는 동안 새 채팅이 와도 읽던 자리가 그대로다(가장 큰 차이 ${worst.toFixed(1)}px)`);

    // 막 올리기 시작했을 때
    await ev("popList().scrollTop = popList().scrollHeight; true");
    await sleep(500);
    await wheel(-15);
    await sleep(120);
    await ev("draw(1); true");
    await sleep(150);
    ok(await ev("gap()") > 5, "맨 아래에서 막 올리기 시작했으면 새 채팅이 도로 끌어내리지 않는다");
    await sleep(500);
    await ev("popList().scrollTop = popList().scrollHeight; draw(1); true");
    await sleep(400);
    ok(await ev("gap()") < 2, "다시 맨 아래로 오면 따라간다");

    // 닫힌 채 여러 개가 한꺼번에 와도 알림 버튼이 반짝인다
    await load("live");
    await sleep(300);
    await ev("draw(5); true");
    await sleep(400);
    ok(await ev(`document.querySelector(".cheese-mv-badge-chat-trigger").classList.contains("is-attention")`), "닫혀 있으면 새 채팅에 알림 버튼이 반짝인다");
  } catch (error) {
    failed += 1;
    console.error(error);
  } finally {
    const closed = chrome && new Promise((resolve) => chrome.once("exit", resolve));
    chrome?.kill();
    await closed;
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  console.log(failed ? `실패 ${failed}` : "모두 통과");
  process.exit(failed ? 1 : 0);
})();

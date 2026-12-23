// 배지 채팅 모아보기: 다시보기에서 탭이 숨은 동안 재생한 구간을 돌아왔을 때 채팅 API 로 채운다.
// 가짜 다시보기 페이지(요청을 가로채 채움)에 실제 스크립트를 그대로 싣고, 재생은 timeupdate 를 직접 보내 흉내 낸다.
// 채팅 API 도 치지직처럼 200개씩 돌려준다. 닉네임·채널·해시는 지어낸 값이다.
"use strict";
const { spawn } = require("node:child_process");
const { mkdtempSync, rmSync, readFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");

const root = join(__dirname, "..");
const src = (name) => readFileSync(join(root, "src", name), "utf8");
const CSS = `body{margin:0;background:#141517;color:#fff;font:13px sans-serif}aside{display:flex;flex-direction:column;width:360px;height:900px;position:relative}
.h{height:44px;display:flex;justify-content:center;align-items:center}.h h2{margin:0;font-size:15px;font-family:"Sandoll Nemony2",sans-serif}
._buttons_x{display:flex}._container_list{flex:1 1 auto;min-height:0;overflow:hidden}._wrapper_list{height:100%;display:flex;flex-direction:column-reverse;overflow:auto}`;

// 페이지 도우미: 채팅창·관리자·줄 그리기·소켓·보임/숨김.
const HELPERS = `(() => {
  let hidden = false;
  Object.defineProperty(document, "hidden", { get: () => hidden });
  Object.defineProperty(document, "visibilityState", { get: () => hidden ? "hidden" : "visible" });
  window.setHidden = (value) => { hidden = value; document.dispatchEvent(new Event("visibilitychange")); };
  window.toasts = 0;
  window.posted = 0;
  window.addEventListener("message", (e) => { if (e.data?.source === "cheese-badge-chat-main") { posted += 1; (window.sent ||= []).push(JSON.stringify(e.data)); } });
  let at = 0;
  window.makeVideo = () => {
    document.querySelector("video")?.remove();
    const v = document.createElement("video");
    v.className = "webplayer-internal-video";
    Object.defineProperty(v, "currentTime", { get: () => at });
    Object.defineProperty(v, "seeking", { get: () => false });
    document.body.append(v);
  };
  const fire = (type) => document.querySelector("video.webplayer-internal-video").dispatchEvent(new Event(type));
  window.play = (to) => { while (at < to) { at = Math.min(to, at + 1.5); fire("timeupdate"); } };
  window.seek = (to) => { fire("seeking"); at = to; fire("seeked"); fire("timeupdate"); };
  window.setAt = (to) => { at = to; };
  window.fire = fire;
  window.makeAside = () => {
    document.querySelector("#room")?.remove();
    const room = document.createElement("div");
    room.id = "room";
    room.innerHTML = '<aside id="vod-aside"><div class="h"><h2>라이브 채팅 다시보기</h2><div class="_buttons_x"><button>더보기</button></div></div><div class="_container_list"><div class="_wrapper_list"><div class="_list_bottom_x"></div></div></div></aside>';
    window.manager = { messageList: [], updatePlayerCurrentTime() { throw Error("부르면 안 됨"); }, hasAuthority: false, blockUserIdHashSet: new Set(["nativeblocked"]) };
    room.firstChild.__reactFiber$t = { memoizedState: { memoizedState: 1, next: { memoizedState: manager, next: null } }, return: null };
    document.body.append(room);
  };
  // 소켓 메시지를 치지직처럼 줄로 그린다.
  window.draw = (m) => {
    const p = JSON.parse(m.profile);
    const item = document.createElement("div");
    item.className = "_item_x";
    item.__reactProps$t = { children: { props: { chatMessage: { user: m.userIdHash, time: m.messageTime, playerMessageTime: m.playerMessageTime, type: m.messageTypeCode, status: "NORMAL", content: m.content, extras: m.extras, profile: m.profile } } } };
    const msg = document.createElement("div");
    msg.className = "_chatting_message_x";
    const btn = document.createElement("button");
    btn.className = "_nickname_btn _name_x";
    if (p.badge) { const img = document.createElement("img"); img.src = p.badge.imageUrl; img.alt = p.title.name; btn.append(img); }
    const name = document.createElement("span");
    name.className = "_nickname_x";
    name.textContent = p.nickname;
    btn.append(name);
    if (p.streamingProperty?.nicknameColor?.colorCode === "SS001" && !p.title) btn.style.color = name.style.color = "rgba(20, 21, 23, 0)";
    const body = document.createElement("span");
    body.className = "_text_x";
    body.textContent = m.content;
    msg.append(btn, body);
    item.append(msg);
    const list = document.querySelector("#vod-aside ._wrapper_list");
    list.insertBefore(item, list.firstChild.nextSibling);
  };
  const store = () => { try { return JSON.parse(localStorage.getItem("__store") || "{}"); } catch { return {}; } };
  window.chrome = { runtime: { id: "test" }, storage: { local: {
    get: async (keys) => { const s = store(); const out = {}; [].concat(keys).forEach((k) => { if (k in s) out[k] = s[k]; }); return out; },
    set: async (o) => { localStorage.setItem("__store", JSON.stringify({ ...store(), ...o })); } },
    onChanged: { addListener(f) { (window.changed ||= []).push(f); }, removeListener() {} } } };
  document.documentElement.dataset.cheesePlatterMasterReady = "1";
})()`;

const dir = mkdtempSync(join(tmpdir(), "cheese-badge-hidden-"));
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

const uidOf = (nick) => `u${Buffer.from(nick).toString("hex")}`;
const MANAGER = { badge: { imageUrl: "https://ssl.pstatic.net/static/nng/glive/icon/manager.png" }, title: { name: "채널 관리자", color: "#00d1a0" }, userRoleCode: "streaming_chat_manager" };
const OPEN = Date.now() - 86400000;
const chat = (at, nick, text, extra = {}) => ({
  userIdHash: extra.uid || uidOf(nick), content: text, messageTime: OPEN + at * 1000, playerMessageTime: at * 1000, messageTypeCode: extra.type || 1,
  messageStatusType: extra.status || "NORMAL", extras: JSON.stringify(extra.extras || {}),
  profile: JSON.stringify({ userIdHash: extra.uid || uidOf(nick), nickname: nick, userRoleCode: "common_user", ...(extra.profile || {}) }),
});
const manager = (at, text, extra = {}) => chat(at, extra.nick || "가짜매니저", text, { ...extra, profile: { ...MANAGER, ...(extra.profile || {}) } });
const PARTNER = { verifiedMark: true, verifiedMarkType: "PARTNER" };
const STEALTH = { streamingProperty: { nicknameColor: { colorCode: "SS001" } } };
// 영상 111: 1초마다 일반 채팅, 10초마다 매니저 채팅.
const videos = { 111: [], 222: [], 333: [] };
for (let s = 0; s < 4000; s += 1) {
  videos[111].push(chat(s + 0.2, "가짜시청자", `일반 ${s}`));
  if (s % 10 === 5) videos[111].push(manager(s + 0.5, `매니저 ${s}`));
  if (s % 10 === 5) videos[222].push(manager(s + 0.5, `둘째 ${s}`));
}
for (let s = 0; s < 40000; s += 1) videos[333].push(s % 2000 === 5 ? manager(s + 0.5, `긴 ${s}`) : chat(s + 0.2, "가짜시청자", "일반"));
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
    let asked = []; // 요청한 위치(초)
    let answer = () => 200;
    let apiDelay = 0;
    chrome.stdio[4].on("data", (chunk) => {
      buf += chunk;
      for (let end; (end = buf.indexOf("\0")) >= 0;) {
        const msg = JSON.parse(buf.slice(0, end));
        buf = buf.slice(end + 1);
        if (msg.method === "Fetch.requestPaused") {
          const page = msg.params.resourceType === "Document";
          const api = msg.params.request.url.match(/videos\/(\d+)\/chats\?playerMessageTime=(\d+)/);
          if (api) {
            const from = Number(api[2]);
            asked.push(from / 1000);
            const rest = videos[api[1]].filter((m) => m.playerMessageTime >= from);
            const list = rest.slice(0, 200);
            const status = answer(asked.length);
            const body = JSON.stringify({ content: { previousVideoChats: [], videoChats: list, nextPlayerMessageTime: rest[200]?.playerMessageTime ?? null } });
            const reply = () => void call("Fetch.fulfillRequest", { requestId: msg.params.requestId, responseCode: status,
              responseHeaders: [{ name: "content-type", value: "application/json" }, { name: "access-control-allow-origin", value: "https://chzzk.naver.com" },
                { name: "access-control-allow-credentials", value: "true" }], body: Buffer.from(body).toString("base64") }, session).catch(() => {});
            if (apiDelay) setTimeout(reply, apiDelay);
            else reply();
            continue;
          }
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
    const load = async (no = 111, settings = { cheeseBadgeChatVod: true, cheeseBadgeChatToast: true }) => {
      asked = [];
      answer = () => 200;
      apiDelay = 0;
      await call("Page.navigate", { url: `https://chzzk.naver.com/video/${no}` }, session);
      await sleep(300);
      await ev(HELPERS);
      await ev(`localStorage.setItem("__store", ${JSON.stringify(JSON.stringify(settings))}); makeAside(); makeVideo(); true`);
      for (const name of ["commentBlock.js", "transparentNick.js", "multiviewAchievementBridge.js", "badgeChatVodGap.js", "chatRecapStore.js", "multiviewBadgeChat.js"]) await ev(src(name) + "\n;true");
      await sleep(400);
    };
    const run = (code) => ev(`${code}; true`);
    const draw = (m) => run(`draw(${JSON.stringify(m)})`);
    // 돌아온 뒤 채우기가 끝날 때까지 기다린다(요청이 1.6초 동안 더 없으면 끝).
    const settle = async () => {
      await sleep(1200);
      for (let n = -1; n !== asked.length;) { n = asked.length; await sleep(1600); }
    };
    const open = async () => {
      await run(`document.querySelector('.cheese-mv-badge-chat-trigger[aria-expanded="false"]')?.click()`);
      await sleep(300);
      return ev(`[...document.querySelectorAll(".cheese-mv-badge-chat-list .cheese-mv-badge-chat-item")].map((n) => n.querySelector(".cheese-mv-badge-chat-item-message")?.textContent || n.textContent.replace(/\\s+/g, " ").trim())`);
    };
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const seq10 = (from, to, name = "매니저") => { const out = []; for (let s = from; s <= to; s += 10) out.push(`${name} ${s}`); return out; };
    const at111 = (s) => videos[111].find((m) => m.content === `매니저 ${s}`);
    const watchToast = () => ev(`toasts = 0; new MutationObserver((l) => l.forEach((m) => m.addedNodes.forEach((n) => { if (/toast/.test(n.className || "") || n.querySelector?.('[class*="toast"]')) toasts += 1; }))).observe(document.documentElement, { childList: true, subtree: true }); true`);

    // 0) 구간 재기(순수 함수)
    const { createPlayedTracker, mergeRanges } = require(join(root, "src/badgeChatVodGap.js"));
    {
      const t = createPlayedTracker();
      let wall = 0;
      const go = (from, to, rate = 1) => { for (let s = from; s <= to; s += 0.5 * rate) t.time(s, (wall += 500), rate); };
      go(100, 130);
      t.hide();
      ok(same(t.take(), []), "숨은 뒤 재생하지 않았으면(일시정지) 채울 것이 없다");
      t.hide();
      go(130, 160);
      t.cut();
      go(500, 520, 2);
      t.cut();
      go(150, 170);
      ok(same(t.take(), [{ from: 120, to: 170 }, { from: 500, to: 520 }]), "건너뛰기·되감기·배속: 실제로 재생한 구간만, 겹치면 합친다");
      go(170, 180);
      t.hide();
      go(180, 190);
      t.time(900, (wall += 500));
      go(900, 905);
      ok(same(t.take(), [{ from: 170, to: 190 }, { from: 900, to: 905 }]), "seek 이벤트 없이 위치가 튀어도 이어진 것으로 보지 않는다");
      ok(same(mergeRanges([{ from: 5, to: 6 }, { from: 1, to: 4 }]), [{ from: 1, to: 6 }]), "맞닿은 구간을 합친다");
    }

    // 1) 숨김 → 돌아옴
    await load();
    await run(`play(100)`);
    for (const s of [85, 95]) await draw(at111(s));
    await sleep(500);
    await watchToast();
    await run(`setHidden(true); play(400)`);
    await sleep(500);
    ok(asked.length === 0, "숨은 동안에는 요청하지 않는다");
    await run(`setHidden(false)`);
    for (const s of [385, 395]) await draw(at111(s)); // 치지직은 돌아오면 최근 것만 그린다
    await settle();
    ok(await ev("toasts") === 0, "놓친 채팅을 토스트로 쏟지 않는다");
    ok(asked.length === 2, `필요한 구간만 차례로 받는다(${asked.join(", ")})`);
    await sleep(1500); // 돌아온 지 5초가 지난 뒤
    await run(`play(405.6)`);
    await draw(at111(405));
    await sleep(500);
    ok(await ev("toasts") > 0, "보이는 동안의 새 채팅은 지금처럼 토스트로 알린다");
    let rows = await open();
    ok(same(rows, seq10(85, 405)), `숨은 동안 지나간 배지 채팅이 모두, 한 번씩, 재생 순서로 모인다(${rows.length}개)`);
    await run(`document.querySelector(".cheese-mv-badge-chat-trigger").click()`);
    // 그려진 뒤에도 한 번씩
    for (const s of [205, 215]) await draw(at111(s));
    await sleep(400);
    rows = await open();
    ok(same(rows, seq10(85, 405)), "되감아 다시 그려진 줄과도 합친다");

    // 2) 숨은 동안 건너뛰기·되감기
    await load();
    await run(`play(20); setHidden(true); play(50); seek(1000); play(1030); seek(2000); play(2020); seek(1010); play(1050); setHidden(false)`);
    await settle();
    rows = await open();
    ok(same(rows, [...seq10(15, 45), ...seq10(1005, 1045), ...seq10(2005, 2015)]), `실제로 재생한 구간만 채운다(${rows.join(", ")})`);

    // 3) 다음 영상으로 옮김
    await load();
    await run(`play(50); setHidden(true); play(200); history.pushState({}, "", "/video/222"); play(205)`);
    await run(`fire("emptied"); setAt(0); makeAside(); play(30); setHidden(false)`);
    await settle();
    rows = await open();
    ok(same(rows, seq10(5, 25, "둘째")), `옮긴 뒤에는 새 영상에서 재생한 구간만(${rows.join(", ")})`);
    // 받는 중에 옮김: 늦게 온 이전 영상 응답을 버린다.
    await load();
    apiDelay = 1500;
    await run(`play(50); setHidden(true); play(300); setHidden(false)`);
    await sleep(1700);
    const during = asked.length;
    await run(`history.pushState({}, "", "/video/222"); fire("emptied"); setAt(0); makeAside(); play(3)`);
    await sleep(3000);
    rows = await open();
    ok(during === 1 && asked.length === 1 && rows.length === 0, `받는 중에 영상을 옮기면 그만두고 늦은 응답을 버린다(${asked.length}번, ${rows.length}개)`);

    // 4) 멈추는 규칙
    await load();
    answer = (n) => (n >= 2 ? 500 : 200);
    await run(`play(50); setHidden(true); play(1000); setHidden(false)`);
    await settle();
    ok(asked.length === 3, `실패하면 한 번만 더 해 보고 그만둔다(${asked.length}번)`);
    rows = await open();
    ok(rows.length > 0 && rows.every((x) => Number(x.split(" ")[1]) > 690), `받은 것은 남긴다(${rows.length}개)`);
    await load();
    answer = () => 429;
    await run(`play(50); setHidden(true); play(200); setHidden(false)`);
    await settle();
    ok(asked.length === 1, "요청이 많다는 응답이면 바로 그만둔다");
    await load();
    await run(`play(50); setHidden(true); play(3900); setHidden(false)`);
    await settle();
    rows = await open();
    ok(rows.length === 150 && rows[149] === "매니저 3895" && asked.length < 15, `목록 한도(150개)만큼 모으면 멈추고 최근 것을 남긴다(${asked.length}번)`);
    const { fillRanges, MAX_PAGES } = require(join(root, "src/badgeChatVodGap.js"));
    const got = [];
    const capped = await fillRanges({
      ranges: [{ from: 0, to: 40000 }], alive: () => true, convert: (m) => (m.content.startsWith("긴") ? m : null), send: (l) => got.push(...l),
      page: async (ms) => { const rest = videos[333].filter((m) => m.playerMessageTime >= ms); return { list: rest.slice(0, 200), next: rest[200]?.playerMessageTime }; },
    });
    ok(capped.stop === "limit" && capped.pages === MAX_PAGES && got.some((m) => m.content === "긴 38005") && !got.some((m) => m.content === "긴 5"),
      `쪽수 상한에 닿으면 멈춘다: 최근 구간부터 채우고 오래된 쪽이 빠진다(${capped.pages}쪽)`);

    // 5) 빠져야 하는 것 · 투명 닉네임 · 선물
    const BOT = require(join(root, "src/chatRecapStore.js")).DEFAULT_VOD_ROLE_CHAT_BOTS?.[0] || "빵떡";
    const gift = (who, uid) => ({ giftType: "SUBSCRIPTION_GIFT_RECEIVER", giftTierNo: 1, giftTierName: "치즈", receiverNickname: who, receiverUserIdHash: uid, receiverVerifiedMarkType: "PARTNER", receiverVerifiedMark: true });
    videos[111] = [
      manager(60, "차단", { uid: "myblocked" }), manager(61, "차단2", { uid: "nativeblocked" }), manager(62, "가려진", { status: "HIDDEN" }),
      manager(63, "봇", { nick: BOT }), manager(64, "뺌", { nick: "뺄사람" }), manager(65, "남는 채팅"),
      chat(66, "비밀이름", "투명 채팅", { profile: { ...PARTNER, ...STEALTH } }),
      manager(67, "후원 글", { type: 10, extras: { donationType: "CHAT", payAmount: 20000 } }),
      chat(68, "일반선물이", "", { type: 12, extras: gift("숨은받는이", "hiddenuid") }),
      chat(69, "숨은받는이", "안녕", { uid: "hiddenuid", profile: { ...PARTNER, ...STEALTH } }),
    ];
    await load(111, { cheeseBadgeChatVod: true, cheeseBadgeChatExcludedUsers: ["뺄사람"] });
    await run(`window.postMessage({ source: "cheese-comment-block", type: "set-blocked", hashes: [], chatHashes: ["myblocked"] }, "*")`);
    await run(`play(50); setHidden(true); play(80); setHidden(false)`);
    await settle();
    rows = await open();
    ok(rows.length === 5 && rows[0] === "남는 채팅" && rows[1] === "투명 채팅" && rows[4] === "안녕", `차단·가려짐·봇·뺄 사람은 빠진다(${rows.join(" / ")})`);
    await draw(videos[111][6]);
    await sleep(500);
    const page = await ev(`(sent || []).join("") + [...document.querySelectorAll('[class*="cheese-mv-badge-chat"]')].map((n) => n.textContent + (n.getAttribute("aria-label") || "")).join("")`);
    const gifts = await ev(`JSON.stringify([...document.querySelectorAll(".cap-card.is-gift")].map((n) => n.outerHTML))`);
    ok(/선물하였습니다/.test(gifts) && !/숨은받는이/.test(gifts), "투명 닉네임이 받은 선물은 받는 사람 이름을 보이지 않는다(선물 뒤에 채팅했어도)");
    ok(/비밀이름/.test(page), "인증 마크가 있는 투명 닉네임은 실제 이름으로 모은다");
    ok(await ev(`document.querySelectorAll('.cap-card [class*="-spoiler"][role="button"]').length`) === 1, "일반 시청자 이름을 가린다");

    // 6) 꺼짐
    await load(111, { cheeseBadgeChatVod: false });
    await run(`play(50); setHidden(true); play(80); setHidden(false)`);
    await settle();
    ok(asked.length === 0, "모아보기가 꺼져 있으면 요청하지 않는다");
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

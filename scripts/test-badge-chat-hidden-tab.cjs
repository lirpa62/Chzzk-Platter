// 배지 채팅 모아보기: 숨은 탭에서 온 배지 채팅을 소켓 데이터로 모은다.
// 치지직은 탭이 숨으면 채팅 줄을 그리지 않아, 그려진 줄만 읽던 모아보기에 그동안의 채팅이 빠졌다.
// 가짜 라이브 페이지(요청을 가로채 채움)에 commentBlock.js·multiviewAchievementBridge.js·multiviewBadgeChat.js 를 그대로 싣고,
// 소켓 글자를 JSON.parse 해 채팅을 흉내 낸다. 닉네임·채널·해시는 지어낸 값이다.
"use strict";
const { spawn } = require("node:child_process");
const { mkdtempSync, rmSync, readFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");

const root = join(__dirname, "..");
const src = (name) => readFileSync(join(root, "src", name), "utf8");
const CH1 = "0123456789abcdef0123456789abcdef";
const CH2 = "fedcba9876543210fedcba9876543210";
const CSS = `body{margin:0;background:#141517;color:#fff;font:13px sans-serif}aside{display:flex;flex-direction:column;width:360px;height:900px;position:relative}
.h{height:44px;display:flex;justify-content:center;align-items:center}.h h2{margin:0;font-size:15px;font-family:"Sandoll Nemony2",sans-serif}
._container_list{flex:1 1 auto;min-height:0;overflow:hidden}._wrapper_list{height:100%;display:flex;flex-direction:column-reverse;overflow:auto}`;

// 페이지 도우미: 채팅창·관리자·줄 그리기·소켓·보임/숨김.
const HELPERS = `(() => {
  let hidden = false;
  Object.defineProperty(document, "hidden", { get: () => hidden });
  Object.defineProperty(document, "visibilityState", { get: () => hidden ? "hidden" : "visible" });
  window.setHidden = (value) => { hidden = value; document.dispatchEvent(new Event("visibilitychange")); };
  window.toasts = 0;
  window.posted = 0;
  window.addEventListener("message", (e) => { if (e.data?.source === "cheese-badge-chat-main") { posted += 1; (window.sent ||= []).push(JSON.stringify(e.data)); } });
  window.makeAside = (channelId, cid) => {
    document.querySelector("#room")?.remove();
    const room = document.createElement("div");
    room.id = "room";
    room.innerHTML = '<aside id="aside-chatting"><div class="h"><h2>채팅</h2></div><div class="_container_list"><div class="_wrapper_list"><div class="_list_bottom_x"></div></div></div></aside>';
    window.manager = { messageList: [], isSameConfig() { throw Error("부르면 안 됨"); }, connect() { throw Error("부르면 안 됨"); },
      hasAuthority: false, blockUserIdHashSet: new Set(["nativeblocked"]), config: { chatChannelId: cid, streamingChannelId: channelId } };
    room.firstChild.__reactFiber$t = { memoizedState: { memoizedState: 1, next: { memoizedState: manager, next: null } }, return: null };
    document.body.append(room);
  };
  window.sock = (cmd, bdy, cid) => { JSON.parse(JSON.stringify({ cmd, bdy, cid: cid || manager.config.chatChannelId })); };
  // 소켓 메시지를 치지직처럼 줄로 그린다.
  window.draw = (m) => {
    const p = JSON.parse(m.profile);
    const item = document.createElement("div");
    item.className = "_item_x";
    item.__reactProps$t = { children: { props: { chatMessage: { user: m.uid, time: m.msgTime, type: m.msgTypeCode, status: "NORMAL", content: m.msg, extras: m.extras, profile: m.profile } } } };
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
    body.textContent = m.msg;
    msg.append(btn, body);
    item.append(msg);
    const list = document.querySelector("#aside-chatting ._wrapper_list");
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

let clock = Date.now() - 600000;
const uidOf = (nick) => `u${Buffer.from(nick).toString("hex")}`;
const MANAGER = { badge: { imageUrl: "https://ssl.pstatic.net/static/nng/glive/icon/manager.png" }, title: { name: "채널 관리자", color: "#00d1a0" }, userRoleCode: "streaming_chat_manager" };
const chat = (nick, text, extra = {}) => ({
  uid: extra.uid || uidOf(nick), msg: text, msgTime: extra.at || (clock += 1000), msgTypeCode: extra.type || 1, msgStatusType: extra.status || "NORMAL",
  extras: JSON.stringify(extra.extras || {}),
  profile: extra.noProfile ? null : JSON.stringify({ userIdHash: extra.uid || uidOf(nick), nickname: nick, userRoleCode: "common_user", ...(extra.profile || {}) }),
});
const manager = (nick, text, extra = {}) => chat(nick, text, { ...extra, profile: { ...MANAGER, ...(extra.profile || {}) } });
const partner = (nick, text, extra = {}) => chat(nick, text, { ...extra, profile: { verifiedMark: true, verifiedMarkType: "PARTNER", ...(extra.profile || {}) } });
const STEALTH = { streamingProperty: { nicknameColor: { colorCode: "SS001" } } };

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
          if (process.env.SHOT && !page) { // 화면을 찍을 때만 실제 그림을 받는다
            void call("Fetch.continueRequest", { requestId: msg.params.requestId }, session).catch(() => {});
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
    const load = async (settings = { cheeseBadgeChatLive: true, cheeseBadgeChatToast: true }, keep = false) => {
      await call("Page.navigate", { url: `https://chzzk.naver.com/live/${CH1}` }, session);
      await sleep(400);
      if (!keep) await ev(`sessionStorage.clear(); true`);
      await ev(HELPERS);
      await ev(`localStorage.setItem("__store", ${JSON.stringify(JSON.stringify(settings))}); makeAside("${CH1}", "ROOM1"); true`);
      for (const name of ["commentBlock.js", "transparentNick.js", "multiviewAchievementBridge.js", "chatRecapStore.js", "multiviewBadgeChat.js"]) await ev(src(name) + "\n;true");
      await sleep(400);
    };
    const sock = (cmd, bdy, cid) => ev(`sock(${cmd}, ${JSON.stringify(bdy)}, ${JSON.stringify(cid || "")}); true`);
    const draw = (m) => ev(`draw(${JSON.stringify(m)}); true`);
    const hide = () => ev(`setHidden(true); true`);
    const show = () => ev(`setHidden(false); true`);
    // 저장된 세션 캐시로 모인 것을 본다(저장은 묶어서 하므로 잠깐 기다린다).
    const items = async (channel = CH1) => {
      await sleep(1600);
      return JSON.parse(await ev(`(() => { const k = Object.keys(sessionStorage).find((x) => x.endsWith("${channel}")); return JSON.stringify(k ? JSON.parse(sessionStorage.getItem(k)).items : []); })()`));
    };
    const texts = async (channel) => (await items(channel)).map((m) => m.text);
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    // 알림 버튼은 사람마다 번갈아 보인다. 한 바퀴 도는 동안 사람별 수를 모아 더한다.
    const unread = async () => {
      const seenActors = {};
      for (let i = 0; i < 40; i += 1) {
        const [, who, count] = (await ev(`document.querySelector(".cheese-mv-badge-chat-trigger").getAttribute("aria-label") || ""`)).match(/^(.*) 배지 채팅 (\d+)개/) || [];
        if (who) seenActors[who] = Number(count);
        await sleep(200);
      }
      return seenActors;
    };
    const watchToast = () => ev(`toasts = 0; new MutationObserver((l) => l.forEach((m) => m.addedNodes.forEach((n) => { if (/toast/.test(n.className || "") || n.querySelector?.('[class*="toast"]')) toasts += 1; }))).observe(document.documentElement, { childList: true, subtree: true }); true`);

    // 1) 보임 → 숨김 → 돌아옴
    await load();
    const seen = manager("가짜매니저", "보일 때 그려진 채팅");
    await sock(93101, [seen]);
    await draw(seen);
    const waiting = manager("가짜매니저", "숨는 순간 대기 중");
    await sock(93101, [chat("가짜시청자", "일반 채팅"), waiting]);
    await sleep(300);
    ok(await ev("posted") === 0, "보이는 동안에는 넘기지 않는다");
    await watchToast();
    await hide();
    const h = [manager("가짜매니저", "숨은 1"), partner("가짜파트너", "숨은 2"), manager("가짜매니저", "숨은 3")];
    for (const m of h) await sock(93101, [chat("가짜시청자", "일반"), m]);
    const list = ["보일 때 그려진 채팅", "숨는 순간 대기 중", "숨은 1", "숨은 2", "숨은 3"];
    ok(same(await texts(), list), `숨은 동안 온 것이 모두, 한 번씩, 시간 순서로 모인다(${(await texts()).join(" / ")})`);
    const counts = await unread();
    ok(same(Object.entries(counts).sort(), [["가짜매니저", 4], ["가짜파트너", 1]]), `읽지 않은 수에 더한다(${JSON.stringify(counts)})`);
    await show();
    const late = manager("가짜매니저", "돌아온 직후, 안 그려짐");
    await sock(93101, [late]);
    for (const m of [h[1], h[2]]) await draw(m);
    ok(same(await texts(), list), "돌아온 뒤 그려진 줄과 합친다(중복 없음)");
    ok(await ev("toasts") === 0, "놓친 채팅을 토스트로 쏟지 않는다");
    await sleep(2000);
    ok(same(await texts(), [...list, late.msg]), "돌아온 직후 그려지지 않은 채팅도 채운다");
    const drawn = (await items()).filter((m) => m.fedDrawn).map((m) => m.text);
    ok(same(drawn, ["숨은 2", "숨은 3"]), "그려진 줄이 있으면 줄에서 읽은 값으로 바꾼다");
    const fresh = manager("가짜매니저", "보일 때 새 채팅");
    await sock(93101, [fresh]);
    await draw(fresh);
    await sleep(300);
    ok(await ev("toasts") > 0, "보이는 동안의 새 채팅은 지금처럼 토스트로 알린다");
    // 숨김·돌아옴 반복
    for (let i = 0; i < 4; i += 1) {
      await hide();
      await sock(93101, [manager("가짜매니저", `반복 ${i}`)]);
      await show();
      await sleep(80);
    }
    const all = [...list, late.msg, fresh.msg, "반복 0", "반복 1", "반복 2", "반복 3"];
    ok(same(await texts(), all), "숨김·돌아옴을 되풀이해도 한 번씩만 모인다");
    // 다시 연결: 최근 채팅 묶음
    await hide();
    const recentOf = (m) => ({ userId: m.uid, messageTime: m.msgTime, messageTypeCode: m.msgTypeCode, messageStatusType: m.msgStatusType, content: m.msg, extras: m.extras, profile: m.profile });
    await sock(15101, { messageList: [recentOf(h[0]), recentOf(h[1]), recentOf(manager("가짜매니저", "끊긴 동안"))] });
    ok(same(await texts(), [...all, "끊긴 동안"]), "다시 연결될 때 받은 최근 채팅은 없는 것만 채운다");
    // 새로고침 뒤 복원
    await load(undefined, true);
    await draw(h[2]);
    ok(same(await texts(), [...all, "끊긴 동안"]), "새로고침 뒤 되살리고, 그려진 같은 줄은 또 넣지 않는다");

    // 2) 빠져야 하는 것
    await load({ cheeseBadgeChatLive: true, cheeseBadgeChatExcludedUsers: ["뺄사람"] });
    await ev(`window.postMessage({ source: "cheese-comment-block", type: "set-blocked", hashes: [], chatHashes: ["myblocked"] }, "*"); true`);
    await sleep(100);
    await hide();
    const blind = manager("가짜매니저", "곧 가려질 채팅");
    const BOT = require(join(root, "src/chatRecapStore.js"))?.DEFAULT_VOD_ROLE_CHAT_BOTS?.[0] ||
      await ev(`CheeseChatRecapStore.DEFAULT_VOD_ROLE_CHAT_BOTS[0]`);
    const stealth = partner("비밀이름", "투명 채팅", { profile: STEALTH });
    await sock(93101, [
      manager("차단한사람", "차단", { uid: "myblocked" }), manager("치지직차단", "차단2", { uid: "nativeblocked" }),
      manager("가짜매니저", "가려진", { status: "BLIND" }), manager(BOT, "봇"), manager("뺄사람", "뺌"), blind, stealth, manager("가짜매니저", "남는 채팅"),
    ]);
    await sock(93102, [manager("차단한사람", "차단 후원", { uid: "myblocked", type: 10, extras: { donationType: "CHAT", payAmount: 1000 } })]);
    await sock(94008, { messageTime: blind.msgTime, userId: blind.uid, blindType: "HIDDEN", message: null });
    await sock(93101, [manager("가짜매니저", "이전 방 채팅")], "OLDROOM");
    ok(same(await texts(), ["투명 채팅", "남는 채팅"]), `차단·가려짐·봇·뺄 사람·이전 방 채팅은 빠진다(${(await texts()).join(" / ")})`);
    await show();
    await draw(blind);
    await draw(stealth);
    await sleep(500);
    await ev(`(() => { const row = document.querySelector("#aside-chatting ._item_x"); row.setAttribute("title", "x"); return 1; })()`);
    ok(same(await texts(), ["투명 채팅", "남는 채팅"]), "돌아온 뒤에도 가려진 채팅은 넣지 않는다");
    ok((await ev(`Object.values(sessionStorage).join("")`)).includes("비밀이름"), "인증 마크가 있는 투명 닉네임은 그려진 줄에서 읽을 때처럼 실제 이름으로 모은다");

    // 3) 후원·구독·선물
    await load();
    await hide();
    const receiver = partner("받는파트너", "안녕");
    const hiddenReceiver = partner("숨은받는이", "안녕", { profile: STEALTH });
    await sock(93101, [receiver, hiddenReceiver]);
    const giftTo = (who) => ({ giftType: "SUBSCRIPTION_GIFT_RECEIVER", giftTierNo: 1, giftTierName: "치즈", receiverNickname: who.nick, receiverUserIdHash: who.uid, receiverVerifiedMarkType: "PARTNER", receiverVerifiedMark: true });
    await sock(93102, [
      manager("후원매니저", "후원 글 {:hi:} <b>x</b>", { type: 10, extras: { donationType: "CHAT", payAmount: 20000, continuousDonationDays: 3, emojis: { hi: "https://ssl.pstatic.net/static/nng/glive/fake/hi.png" } } }),
      manager("구독매니저", "구독 글", { type: 11, extras: { month: 12, tierNo: 2 } }),
      chat("일반선물이", "", { type: 12, extras: giftTo({ nick: "받는파트너", uid: receiver.uid }) }),
      chat("일반선물이", "", { type: 12, extras: giftTo({ nick: "숨은받는이", uid: hiddenReceiver.uid }) }),
      chat("", "", { uid: "anonymous", noProfile: true, type: 12, extras: giftTo({ nick: "받는파트너", uid: receiver.uid }) }),
      manager("선물매니저", "", { type: 12, extras: { giftType: "SUBSCRIPTION_GIFT", giftTierNo: 1, giftTierName: "치즈", quantity: 10 } }),
      manager("미션매니저", "미션 제목", { type: 10, extras: { donationType: "MISSION", payAmount: 5000, durationTime: 600 } }),
      manager("상금매니저", "상금 미션", { type: 10, extras: { donationType: "MISSION_PARTICIPATION", payAmount: 3000 } }),
      manager("파티매니저", "파티 글", { type: 10, extras: { donationType: "PARTY", payAmount: 700, partyName: "가짜파티" } }),
      manager("영상매니저", "영상", { type: 10, extras: { donationType: "VIDEO", payAmount: 700 } }),
      manager("숨길이름", "익명 후원", { type: 10, extras: { donationType: "CHAT", payAmount: 1000, isAnonymous: true } }),
      chat("일반후원", "일반", { type: 10, extras: { donationType: "CHAT", payAmount: 1000 } }),
    ]);
    const cards = (await items()).filter((m) => m.originalHtml);
    ok(same(cards.map((m) => m.specialKind), ["donation", ...Array(5).fill("subscription"), ...Array(3).fill("mission")]),
      `후원·구독·선물·미션을 카드로 모은다(${cards.map((m) => m.specialKind).join(",")})`);
    const [, , gift, giftHidden, giftAnon] = cards;
    ok(same(gift.spoil, ["sender"]) && gift.actorNickname === "받는파트너", "받는 사람 역할로 모은 선물: 일반 시청자 이름은 가리고 받는 사람 이름으로 알린다");
    ok(giftHidden.actorNickname === "구독권 선물" && !/숨은받는이/.test(JSON.stringify(cards)), "투명 닉네임이 받은 선물은 이름을 넘기지 않는다");
    const plainSender = await ev(`JSON.stringify(CheeseMultiviewAchievementBridge.feedItem(${JSON.stringify(chat("비밀보낸이", "", { type: 12, profile: STEALTH, extras: giftTo({ nick: "받는파트너", uid: receiver.uid }) }))}))`);
    ok(/받는파트너/.test(plainSender) && !/비밀보낸이/.test(plainSender), "배지 없는 투명 닉네임이 보낸 선물은 보낸 사람 이름을 넘기지 않는다");
    ok(giftAnon.nickname === "익명의 후원자" && giftAnon.actorNickname === "받는파트너", "익명 선물");
    ok(!/숨길이름/.test(await ev(`(window.sent || []).join("")`)), "익명 후원의 이름을 넘기지 않는다");
    await ev(`document.querySelector(".cheese-mv-badge-chat-trigger").click(); true`);
    await sleep(500);
    const view = await ev(`(() => { const all = [...document.querySelectorAll(".cap-card")]; return { n: all.length, text: all.map((c) => c.innerText.replace(/\\s+/g, " ").trim()), bold: !!document.querySelector(".cap-card b"), emote: all[0]?.querySelectorAll('img[src*="hi.png"]').length, bg: all.map((c) => getComputedStyle(c).backgroundColor), spoiler: document.querySelectorAll('.cap-card [class*="-spoiler"][role="button"]').length }; })()`);
    ok(view.n === cards.length && !view.bold && view.emote === 1, `카드를 그린다(HTML 은 글자로, 이모티콘은 그림으로)\n      ${view.text.join("\n      ")}`);
    ok(view.spoiler === 2, `일반 시청자 이름을 가린다(${view.spoiler})`);
    ok(view.bg[0] === "rgb(45, 123, 139)", `금액별 바탕색(${view.bg[0]})`);
    const lightBg = await ev(`(() => { document.documentElement.className = "theme_light"; const c = getComputedStyle(document.querySelector(".cap-card.is-donation")); const r = [c.backgroundColor, c.color]; document.documentElement.className = "theme_dark"; return r; })()`);
    ok(same(lightBg, ["rgb(45, 123, 139)", "rgb(255, 255, 255)"]), `라이트 테마에서도 후원 카드 색이 같다(${lightBg.join(" ")})`);
    const look = await ev(`(() => { const g = document.querySelector(".cap-card.is-channelGift"); const cs = (n) => getComputedStyle(n); const line = g.querySelector(".cap-line");
      return { fonts: [...document.querySelectorAll(".cap-card, .cap-card .cap-line, .cap-card .cap-name")].every((n) => cs(n).fontFamily === cs(document.querySelector("#aside-chatting h2")).fontFamily), line: cs(line).color, em: cs(line.querySelector("em")).color, head: cs(g.querySelector(".cap-head")).fontSize }; })()`);
    ok(look.fonts, "카드 글꼴은 채팅창 제목(치지직 글꼴)과 같다");
    ok(look.line === "rgba(255, 255, 255, 0.8)" && look.em === "rgb(0, 255, 163)" && look.head === "14px", `채널 선물 글자색·크기는 원본과 같다(${JSON.stringify(look)})`);
    if (process.env.SHOT) {
      for (const theme of ["dark", "light"]) {
        await ev(`document.documentElement.className = "theme_${theme}"; document.querySelector(".cheese-mv-badge-chat-popover").style.cssText += ";height:940px!important;max-height:none!important"; document.querySelector(".cheese-mv-badge-chat-list").style.cssText += ";height:880px!important;max-height:none!important"; true`);
        await sleep(1200);
        const { data } = await call("Page.captureScreenshot", { format: "png" }, session);
        require("node:fs").writeFileSync(`${process.env.SHOT}-${theme}.png`, Buffer.from(data, "base64"));
      }
    }

    // 4) 150개 한도 · 채널 이동 · 꺼짐
    await load();
    await hide();
    await sock(93101, Array.from({ length: 200 }, (_, i) => manager("가짜매니저", `많음 ${i}`)));
    const many = await texts();
    ok(many.length === 150 && many[0] === "많음 50" && many[149] === "많음 199", "최근 150개만 둔다");
    // 주소가 먼저 바뀌고 채팅창은 나중에 바뀐다.
    await ev(`history.pushState({}, "", "/live/${CH2}"); manager.config = { chatChannelId: "ROOM2", streamingChannelId: "${CH2}" }; true`);
    await sock(93101, [manager("가짜매니저", "새 채널 채팅")], "ROOM2");
    await sleep(100);
    await ev(`makeAside("${CH2}", "ROOM2"); true`);
    await sock(93101, [manager("가짜매니저", "늦게 온 이전 채널 채팅")], "ROOM1");
    await sleep(1300);
    ok(same(await texts(CH2), ["새 채널 채팅"]), `채널을 옮기면 새 채널 것만 모은다(${(await texts(CH2)).join(" / ")})`);
    ok((await texts(CH1)).length === 150 && !(await texts(CH1)).includes("새 채널 채팅"), "떠난 채널 기록에 새 채널 채팅이 섞이지 않는다");
    const before = await ev("posted");
    await ev(`changed.forEach((f) => f({ cheeseBadgeChatLive: { newValue: false } }, "local")); true`);
    await sleep(200);
    await sock(93101, [manager("가짜매니저", "끈 뒤")], "ROOM2");
    await sleep(200);
    ok(await ev("posted") === before, "모아보기를 끄면 넘기지 않는다");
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

// 배지 채팅 모아보기: 받는 사람이 방장·매니저·운영자인 구독권 선물도 모은다(라이브·다시보기 본 페이지, 멀티뷰 라이브 칸).
// - 구독권 선물(messageTypeCode 12) 데이터에는 받는 사람 해시·닉네임·인증 마크만 있고 역할이 없다(2026-12 실측).
//   익명 선물은 보낸 사람이 userIdHash "anonymous"·profile null 이라 보낸 사람 역할로도 모이지 않았다.
// - MAIN(multiviewAchievementBridge.js)이 일반 채팅의 userIdHash → 역할을 이 페이지 안에서만 기억하고, 선물 카드 줄에
//   받는 사람 역할(data-cheese-chat-receiver-role)을 단다. 하이라이터는 보낸 사람 역할·마크가 없을 때만 그것으로 모으고,
//   알림 버튼·토스트에는 받는 사람 이름을 쓴다.
// 닉네임·해시는 지어낸 값이다.
"use strict";
const { spawn } = require("node:child_process");
const { mkdtempSync, rmSync, readFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");

const root = join(__dirname, "..");
const SRC = readFileSync(join(root, "src/multiviewBadgeChat.js"), "utf8");
const RECAP = readFileSync(join(root, "src/chatRecapStore.js"), "utf8");
const BRIDGE = readFileSync(join(root, "src/multiviewAchievementBridge.js"), "utf8");

let failed = 0;
const ok = (condition, label) => {
  console.log(`${condition ? "  PASS" : "  FAIL"} ${label}`);
  if (!condition) failed += 1;
};

const MANAGER = "0123456789abcdef0123456789abcdef";
const OTHER = "fedcba9876543210fedcba9876543210";

// ── 1) MAIN 브리지(함수 단위) ──
{
  globalThis.location = { pathname: "/live/aaaa" };
  const bridge = require("../src/multiviewAchievementBridge.js");
  const row = (message) => {
    const attrs = new Map();
    return {
      "__reactProps$t": { children: { props: { chatMessage: message } } },
      getAttribute: (name) => (attrs.has(name) ? attrs.get(name) : null),
      setAttribute: (name, value) => attrs.set(name, String(value)),
      hasAttribute: (name) => attrs.has(name),
      removeAttribute: (name) => attrs.delete(name),
    };
  };
  const chat = (hash, roleCode) => ({ userIdHash: hash, profile: JSON.stringify({ userIdHash: hash, userRoleCode: roleCode }) });
  const gift = (to) => ({ messageTypeCode: 12, userIdHash: "anonymous", profile: null,
    extras: JSON.stringify({ receiverUserIdHash: to, receiverNickname: "가나다" }) });
  const A = bridge.RECEIVER_ROLE_ATTR;
  ok(A === "data-cheese-chat-receiver-role", "받는 사람 역할 표식 이름");
  const before = row(gift(MANAGER));
  bridge.stampSpecialRow(before);
  ok(before.getAttribute(A) === null, "받는 사람 채팅을 아직 못 봤으면 표식이 없다");
  bridge.rememberRole(chat(MANAGER, "streaming_chat_manager"));
  const giftRow = row(gift(MANAGER));
  bridge.stampSpecialRow(giftRow);
  ok(giftRow.getAttribute(A) === "manager" && giftRow.getAttribute(bridge.ROLE_ATTR) === null,
    "앞서 채팅한 매니저에게 간 익명 선물: 받는 사람 역할 manager, 보낸 사람 역할은 없다");
  bridge.rememberRole(chat("anonymous", "streaming_channel_manager"));
  ok(bridge.receiverRole(gift("anonymous")) === "", "익명(anonymous)은 기억하지 않는다");
  bridge.rememberRole(chat(OTHER, "streamer"));
  ok(bridge.receiverRole(gift(OTHER)) === "streamer", "스트리머도 기억한다");
  bridge.rememberRole(chat(OTHER, "common_user"));
  ok(bridge.receiverRole(gift(OTHER)) === "", "역할이 풀리면(프로필에 역할 없음) 지운다");
  bridge.rememberRole({ userIdHash: MANAGER, profile: null });
  ok(bridge.receiverRole(gift(MANAGER)) === "manager", "프로필 없는 줄은 기억을 바꾸지 않는다");
  bridge.rememberRole(chat(OTHER, "streaming_chat_manager"));
  ok(bridge.receiverRole({ extras: { receiverUserIdHash: OTHER.toUpperCase() } }) === "manager",
    "extras 가 객체여도·해시 대소문자가 달라도 찾는다");
  globalThis.location = { pathname: "/live/bbbb" };
  ok(bridge.receiverRole(gift(MANAGER)) === "", "주소(채널)가 바뀌면 기억을 비운다");
  delete globalThis.location;
  const src = BRIDGE;
  ok(/const observer = new win\.MutationObserver\(\(mutations\) => \{\s*for \(const mutation of mutations\) \{[\s\S]*?stampMessageTimeWithin\);\s*\}\s*mutation\.addedNodes\.forEach\(stampSpecialWithin\);/.test(src),
    "본 페이지: 채팅 줄(역할 기억)을 먼저 보고 선물 카드에 표식");
  ok(/mutation\.addedNodes\.forEach\(stampMessageTimeWithin\);\s*mutation\.addedNodes\.forEach\(stampSpecialWithin\);/.test(src) &&
    /stampMessageTimeWithin\(target\);\s*stampSpecialWithin\(target\);/.test(src),
    "멀티뷰 라이브 채팅 칸도 같은 순서로 후원·선물 카드에 표식");
}

// ── 2) 하이라이터(헤드리스) ──
const PAGE = `<!doctype html><html class="theme_dark"><head><style>
  body { margin:0; background:#141517; color:#fff; font:13px sans-serif; }
  aside { display:flex; flex-direction:column; width:340px; position:relative; height:800px; }
  .h { height:44px; display:flex; justify-content:center; align-items:center; }
  .h h2 { margin:0; font-size:15px; }
  ._container_list { flex:1 1 auto; min-height:0; overflow:hidden; }
  ._wrapper_list { height:100%; display:flex; flex-direction:column-reverse; overflow:auto; }
  ._area_input { height:100px; flex:none; }
</style></head><body>
<aside id="aside-chatting">
  <div class="h"><h2>채팅</h2></div>
  <div class="_container_list"><div class="_wrapper_list"><div class="_list_bottom_x"></div></div></div>
  <div class="_area_input"></div>
</aside></body></html>`;

// 일반 채팅 줄(역할 배지 그림 없음 — 역할은 메시지 데이터로만 안다)과 구독권 선물 카드(실측 사본 모양을 줄인 것).
const HELPERS = `
  window.addChat = (nick, text, hash, roleCode, extraProfile = {}) => {
    const list = document.querySelector("#aside-chatting ._wrapper_list");
    const item = document.createElement("div");
    item.className = "_item_x";
    item.innerHTML = '<div class="_chatting_message_x"><button class="_nickname_btn _name_x"><span class="_nickname_x"><span class="_text_n"></span></span></button><span class="_text_x"></span></div>';
    item.querySelector("._text_n").textContent = nick;
    item.querySelector("._text_x").textContent = text;
    item.__reactProps$t = { children: { props: { chatMessage: { userIdHash: hash, time: Date.now(),
      profile: JSON.stringify({ userIdHash: hash, userRoleCode: roleCode, ...extraProfile }) } } } };
    list.insertBefore(item, list.firstChild.nextSibling);
    return item;
  };
  window.addGift = (opts) => {
    const list = document.querySelector("#aside-chatting ._wrapper_list");
    const row = document.createElement("div");
    row.className = "_item_x";
    row.innerHTML = '<div class="_container_cd"><div class="_nickname_cd"><span class="_container_n _is_subscription_n"></span>' +
      '<span class="_text_cd"></span><span class="_word_cd">님이</span></div>' +
      '<p class="_text_cd5"><em><span class="_text_rv"></span></em>님에게 <em>시험 구독권</em>을 선물하였습니다.</p></div>';
    row.querySelector("._text_cd").textContent = opts.sender || "익명의 후원자";
    const name = row.querySelector("._text_rv");
    name.textContent = opts.receiver || "가나다";
    if (opts.transparent) name.style.color = "rgba(0, 0, 0, 0)";
    if (opts.receiverMark) {
      const mark = document.createElement("i");
      mark.className = "_icon_q _mark_q _is_" + opts.receiverMark + "_q";
      name.after(mark);
    }
    const sender = opts.senderRole || opts.senderHash
      ? { userIdHash: opts.senderHash || "1".repeat(32),
        profile: JSON.stringify({ userIdHash: opts.senderHash || "1".repeat(32), userRoleCode: opts.senderRole || "common_user" }) }
      : { userIdHash: "anonymous", profile: null };
    row.__reactProps$t = { children: { props: { chatMessage: { ...sender, messageTypeCode: 12, time: Date.now(),
      extras: JSON.stringify({ receiverUserIdHash: opts.to, receiverNickname: opts.receiver || "가나다",
        ...(opts.receiverVerified ? { receiverVerifiedMark: true } : {}) }) } } } };
    list.insertBefore(row, list.firstChild.nextSibling);
    return row;
  };
  // MAIN 감시자(맨 위 창) 순서와 같게: 채팅 줄(역할 기억) → 선물 카드 표식.
  window.stampAll = () => {
    const aside = document.querySelector("#aside-chatting");
    CheeseMultiviewAchievementBridge.stampMessageTimeWithin(aside);
    CheeseMultiviewAchievementBridge.stampSpecialWithin(aside);
  };
`;

const SETUP = `(() => {
  const listeners = [];
  window.__store = { cheeseBadgeChatToast: true };
  window.chrome = { storage: {
    local: {
      get: async (keys) => { const out = {}; [].concat(keys).forEach((k) => { if (k in window.__store) out[k] = window.__store[k]; }); return out; },
      set: async (obj) => { Object.assign(window.__store, obj); },
    },
    onChanged: { addListener(fn) { listeners.push(fn); }, removeListener() {} },
  } };
  for (const code of [${JSON.stringify(RECAP)}, ${JSON.stringify(BRIDGE)}, ${JSON.stringify(SRC)}]) {
    const s = document.createElement("script"); s.textContent = code; document.head.append(s);
  }
  ${HELPERS}
  window.__dispose = CheeseMultiviewBadgeChat.createRoleHighlighter(window, { rootSelector: "aside#aside-chatting", dockStorageKey: "cheeseBadgeChatPanel" });
  return Boolean(window.CheeseMultiviewBadgeChat && window.CheeseMultiviewAchievementBridge);
})()`;

const dir = mkdtempSync(join(tmpdir(), "cheese-gift-receiver-"));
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
  try {
    const { targetId } = await call("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
    await call("Emulation.setDeviceMetricsOverride", { width: 900, height: 900, deviceScaleFactor: 1, mobile: false }, sessionId);
    const ev = async (expression) => {
      const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId);
      if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails).slice(0, 800));
      return r.result.value;
    };
    const load = async () => {
      await ev(`window.__dispose?.(); document.open(); document.write(${JSON.stringify(PAGE)}); document.close(); true`);
      if (!(await ev(SETUP))) throw Error("모듈을 싣지 못했다");
      await sleep(200);
      // 붙을 때 이미 있던 채팅(첫 묶음)은 알리지 않는다. 실제 채팅창처럼 먼저 한 줄 둔다.
      await ev(`addChat("그냥시청자", "안녕하세요", "${"2".repeat(32)}", "common_user"); stampAll(); true`);
      await sleep(250);
    };
    const state = () => ev(`(() => {
      const gift = [...document.querySelectorAll("#aside-chatting ._wrapper_list > ._item_x")].find((row) => row.querySelector("._is_subscription_n"));
      const toast = document.querySelector(".cheese-mv-badge-chat-toast");
      return {
        receiverRole: gift?.getAttribute("data-cheese-chat-receiver-role") || "",
        role: gift?.getAttribute("data-cheese-mv-badge-role") || "",
        pill: document.querySelector(".cheese-mv-badge-chat-trigger")?.getAttribute("aria-label") || "",
        toast: toast ? toast.className : "",
        toastLabel: toast?.getAttribute("aria-label") || "",
      };
    })()`);

    // A) 앞서 채팅한 매니저에게 간 익명 선물(받는 사람 마크 없음)
    await load();
    await ev(`addChat("가나다", "곧 방송 시작해요", "${MANAGER}", "streaming_chat_manager"); stampAll();
      addGift({ to: "${MANAGER}" }); stampAll(); true`);
    await sleep(400);
    let s = await state();
    ok(s.receiverRole === "manager" && s.role === "manager", `받는 사람이 매니저인 익명 선물을 매니저로 모은다 ${JSON.stringify(s)}`);
    ok(s.pill.startsWith("가나다 배지 채팅 1개"), `알림 버튼에 받는 사람 이름 ${JSON.stringify(s.pill)}`);
    ok(/is-role-manager/.test(s.toast) && /is-original/.test(s.toast) && s.toastLabel.startsWith("가나다 "),
      `토스트: 매니저 색·카드 사본·받는 사람 이름 ${JSON.stringify(s)}`);

    // B) 채팅을 못 본 사람에게 간 선물은 모으지 않는다(미리 훑지 않는다)
    await load();
    await ev(`addGift({ to: "${OTHER}" }); stampAll(); true`);
    await sleep(400);
    s = await state();
    ok(!s.receiverRole && !s.role && !s.toast, `받는 사람 역할을 모르면 모으지 않는다 ${JSON.stringify(s)}`);

    // C) 보낸 사람이 매니저면 보낸 사람 기준(이름도 보낸 사람)
    await load();
    await ev(`addChat("가나다", "안녕", "${MANAGER}", "streaming_chat_manager"); stampAll();
      addGift({ to: "${MANAGER}", sender: "보낸매니저", senderRole: "streaming_channel_manager" }); stampAll(); true`);
    await sleep(400);
    s = await state();
    ok(s.role === "manager" && s.pill.startsWith("보낸매니저 배지 채팅"), `보낸 사람에게 역할이 있으면 보낸 사람 이름 ${JSON.stringify(s)}`);

    // D) 받는 사람 인증 마크로만 모은 익명 선물도 받는 사람 이름(멀티뷰 다시보기와 같다)
    await load();
    await ev(`addGift({ to: "${OTHER}", receiverMark: "partner" }); stampAll(); true`);
    await sleep(400);
    s = await state();
    ok(s.role === "partner" && s.pill.startsWith("가나다 배지 채팅"), `받는 사람 마크로만 모은 선물: 받는 사람 이름 ${JSON.stringify(s)}`);

    // E) 받는 사람 이름이 투명하게 그려졌으면 읽지 않는다(보낸 사람 이름 그대로)
    await load();
    await ev(`addChat("투명", "안녕", "${MANAGER}", "streaming_chat_manager"); stampAll();
      addGift({ to: "${MANAGER}", transparent: true }); stampAll(); true`);
    await sleep(400);
    s = await state();
    ok(s.role === "manager" && s.pill.startsWith("익명의 후원자 배지 채팅"), `투명 닉네임 받는 사람 이름은 쓰지 않는다 ${JSON.stringify(s)}`);

    // F) 표식이 늦게 붙어도(카드가 먼저 그려짐) 속성 변화를 보고 다시 읽어 모은다
    await load();
    await ev(`addChat("가나다", "안녕", "${MANAGER}", "streaming_chat_manager"); CheeseMultiviewAchievementBridge.stampMessageTimeWithin(document.querySelector("#aside-chatting"));
      window.__late = addGift({ to: "${MANAGER}" }); true`);
    await sleep(400);
    const early = await state();
    await ev(`stampAll(); true`);
    await sleep(400);
    s = await state();
    ok(!early.role && s.role === "manager" && s.pill.startsWith("가나다 배지 채팅"), `표식이 늦게 붙어도 모은다 ${JSON.stringify({ early, s })}`);

    // ── 배지 없는 쪽 이름 가리기(양쪽 방향, 누르면 보인다) ──
    const names = (scope) => ev(`(() => {
      const root = ${scope};
      const toast = document.querySelector(".cheese-mv-badge-chat-toast");
      const list = [...(root?.querySelectorAll("[data-cap-gift-name]") || [])].map((node) => {
        const inner = node.querySelector(".cheese-mv-badge-chat-spoiler-text");
        return { side: node.getAttribute("data-cap-gift-name"),
          hidden: node.classList.contains("cheese-mv-badge-chat-spoiler") && !node.classList.contains("is-revealed"),
          blur: inner ? getComputedStyle(inner).filter : "", pe: getComputedStyle(node).pointerEvents,
          role: node.getAttribute("role") || "" };
      });
      return { list, toast: Boolean(toast), label: toast?.getAttribute("aria-label") || "",
        pill: document.querySelector(".cheese-mv-badge-chat-trigger")?.getAttribute("aria-label") || "" };
    })()`);
    const TOAST = `document.querySelector(".cheese-mv-badge-chat-toast")`;
    const POPOVER = `document.querySelector(".cheese-mv-badge-chat-popover")`;
    const hiddenSides = (n) => n.list.filter((item) => item.hidden).map((item) => item.side).join(",");

    // G) 일반 시청자(이름 있음)가 매니저에게: 보낸 사람만 가린다
    await load();
    await ev(`addChat("가나다", "안녕", "${MANAGER}", "streaming_chat_manager"); stampAll();
      addGift({ to: "${MANAGER}", sender: "보낸시청자", senderHash: "${OTHER}" }); stampAll(); true`);
    await sleep(400);
    let n = await names(TOAST);
    ok(hiddenSides(n) === "sender" && n.list.find((item) => item.hidden)?.blur === "blur(5px)" &&
      n.list.find((item) => item.hidden)?.pe === "auto" && n.list.find((item) => item.hidden)?.role === "button",
      `일반 시청자가 매니저에게: 토스트에서 보낸 사람 이름만 흐리게 ${JSON.stringify(n.list)}`);
    ok(n.label.startsWith("가나다 가려진 닉네임님이 가나다님에게 ") && !/보낸시청자/.test(n.label),
      `토스트 이름표에 가린 이름이 나오지 않는다 ${JSON.stringify(n.label)}`);
    // 눌러 보기: 신뢰된 마우스 입력으로 가린 이름을 누른다. 토스트는 닫히지 않고(팝업도 열리지 않음) 그 이름만 보인다.
    const at = await ev(`(() => { const r = ${TOAST}.querySelector(".cheese-mv-badge-chat-spoiler").getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    for (const type of ["mousePressed", "mouseReleased"])
      await call("Input.dispatchMouseEvent", { type, x: at.x, y: at.y, button: "left", clickCount: 1 }, sessionId);
    await sleep(200);
    n = await names(TOAST);
    const popoverHidden = await ev(`${POPOVER}?.hidden !== false`);
    ok(n.toast && hiddenSides(n) === "" && popoverHidden, `누르면 그 이름이 보이고 토스트는 그대로 ${JSON.stringify({ n, popoverHidden })}`);
    await ev(`document.querySelector(".cheese-mv-badge-chat-trigger").click(); true`);
    await sleep(300);
    n = await names(POPOVER);
    ok(n.list.length === 2 && hiddenSides(n) === "", `본 이름은 모아보기 카드에서도 보인다 ${JSON.stringify(n.list)}`);
    // 팝업을 닫았다 다시 열면 다시 가린다.
    await ev(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); true`);
    await sleep(300);
    const closed = await ev(`!document.querySelector(".cheese-mv-badge-chat-trigger").matches('[aria-expanded="true"]')`);
    await ev(`document.querySelector(".cheese-mv-badge-chat-trigger").click(); true`);
    await sleep(300);
    n = await names(POPOVER);
    ok(closed && hiddenSides(n) === "sender", `팝업을 닫았다 열면 다시 가린다 ${JSON.stringify({ closed, list: n.list })}`);

    // H) 매니저가 채팅을 못 본 일반 시청자에게: 받는 사람만 가린다(모아보기 카드에서도)
    await load();
    await ev(`addGift({ to: "${OTHER}", sender: "보낸매니저", senderRole: "streaming_channel_manager", receiver: "라마바" }); stampAll(); true`);
    await sleep(400);
    n = await names(TOAST);
    ok(hiddenSides(n) === "receiver" && /가려진 닉네임/.test(n.label) && !/라마바/.test(n.label) && n.pill.startsWith("보낸매니저 "),
      `매니저가 일반 시청자에게: 받는 사람 이름만 가린다 ${JSON.stringify(n)}`);
    await ev(`document.querySelector(".cheese-mv-badge-chat-trigger").click(); true`);
    await sleep(300);
    n = await names(POPOVER);
    ok(hiddenSides(n) === "receiver", `모아보기 카드에서도 받는 사람을 가린다 ${JSON.stringify(n.list)}`);

    // H2) 모아보기 카드 안에서 눌러 본 뒤 팝업을 닫았다 열면 다시 가린다(카드 다시 쓰기에 속지 않는다)
    const spot = await ev(`(() => { const r = ${POPOVER}.querySelector(".cheese-mv-badge-chat-spoiler:not(.is-revealed)").getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    for (const type of ["mousePressed", "mouseReleased"])
      await call("Input.dispatchMouseEvent", { type, x: spot.x, y: spot.y, button: "left", clickCount: 1 }, sessionId);
    await sleep(200);
    const seen = hiddenSides(await names(POPOVER));
    await ev(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); true`);
    await sleep(300);
    await ev(`document.querySelector(".cheese-mv-badge-chat-trigger").click(); true`);
    await sleep(300);
    n = await names(POPOVER);
    ok(seen === "" && hiddenSides(n) === "receiver", `팝업 안에서 본 이름도 닫았다 열면 다시 가린다 ${JSON.stringify({ seen, list: n.list })}`);

    // I) 받는 사람 인증 마크가 있으면 가리지 않는다, 익명의 후원자도 가리지 않는다
    await load();
    await ev(`addGift({ to: "${OTHER}", receiverMark: "partner" }); stampAll(); true`);
    await sleep(400);
    n = await names(TOAST);
    ok(n.toast && hiddenSides(n) === "" && !n.list.some((item) => item.side === "sender"),
      `익명이 파트너에게: 가리지 않는다(익명은 표시도 안 함) ${JSON.stringify(n.list)}`);

    // J) 투명 닉네임 받는 사람은 표시하지 않는다(누르면 보이는 장치를 달지 않음)
    await load();
    await ev(`addGift({ to: "${OTHER}", sender: "보낸매니저", senderRole: "streaming_channel_manager", transparent: true }); stampAll(); true`);
    await sleep(400);
    n = await names(TOAST);
    ok(n.toast && !n.list.some((item) => item.side === "receiver"), `투명 닉네임 받는 사람은 가리기 장치를 달지 않는다 ${JSON.stringify(n.list)}`);

    // K) 일반 시청자가 투명 닉네임 매니저에게: 알림 버튼에 가린 보낸 사람 이름을 쓰지 않는다
    await load();
    await ev(`addChat("투명", "안녕", "${MANAGER}", "streaming_chat_manager"); stampAll();
      addGift({ to: "${MANAGER}", sender: "보낸시청자", senderHash: "${OTHER}", transparent: true }); stampAll(); true`);
    await sleep(400);
    n = await names(TOAST);
    ok(hiddenSides(n) === "sender" && n.pill.startsWith("구독권 선물 ") && !/보낸시청자/.test(n.pill + n.label),
      `받는 사람 이름이 투명하면 알림 버튼은 '구독권 선물' ${JSON.stringify(n)}`);
    // L) 종류 없는 예전 인증 마크(verifiedMark:true, verifiedMarkType:null): 치지직은 마크를 그리지 않는다. 데이터 표식으로 모은다.
    await load();
    await ev(`window.__legacy = addChat("예전파트너", "안녕하세요", "${MANAGER}", "common_user", { verifiedMark: true, verifiedMarkType: null });
      stampAll(); true`);
    await sleep(400);
    const legacy = await ev(`({ mark: __legacy.getAttribute("data-cheese-chat-mark"), role: __legacy.getAttribute("data-cheese-mv-badge-role"),
      pill: document.querySelector(".cheese-mv-badge-chat-trigger")?.getAttribute("aria-label") || "" })`);
    ok(legacy.mark === "partner" && legacy.role === "partner" && legacy.pill.startsWith("예전파트너 배지 채팅"),
      `종류 없는 예전 마크의 일반 채팅도 파트너로 모은다 ${JSON.stringify(legacy)}`);

    // 토스트 한 줄 모양: 이름 바로 뒤에 인증 마크(종류별 그림). 역할만 있는 사람은 마크 없음.
    const toastMark = () => ev(`(() => {
      const toast = document.querySelector(".cheese-mv-badge-chat-toast:not(.is-original)");
      const line = toast?.querySelector(".cheese-mv-badge-chat-toast-line");
      const mark = line?.querySelector(".cheese-mv-badge-chat-toast-mark");
      return { toast: Boolean(toast), src: mark?.getAttribute("src") || "", alt: mark?.alt || "",
        afterName: Boolean(mark && mark.previousElementSibling?.tagName === "STRONG"),
        w: mark ? Math.round(mark.getBoundingClientRect().width) : 0 };
    })()`);
    let tm = await toastMark();
    ok(tm.toast && /icon_partner_mark\.png$/.test(tm.src) && tm.alt === "파트너 인증 마크" && tm.afterName && tm.w === 14,
      `토스트 이름 뒤에 파트너 마크 ${JSON.stringify(tm)}`);
    await load();
    await ev(`addChat("챌린저님", "반가워요", "${"4".repeat(32)}", "common_user", { verifiedMark: true, verifiedMarkType: "CHALLENGER" }); stampAll(); true`);
    await sleep(400);
    tm = await toastMark();
    ok(tm.toast && /icon_challenger_mark\.png$/.test(tm.src) && tm.alt === "챌린저 인증 마크" && tm.afterName,
      `토스트 이름 뒤에 챌린저 마크 ${JSON.stringify(tm)}`);
    await load();
    // 일반 채팅의 역할은 배지 그림으로 안다(실제 채팅창처럼 매니저 배지 그림을 단다).
    await ev(`(() => { const row = addChat("가나다", "공지합니다", "${MANAGER}", "streaming_chat_manager");
      const img = document.createElement("img"); img.src = "https://ssl.pstatic.net/static/nng/glive/icon/manager.png"; img.alt = "채널 관리자";
      row.querySelector("._nickname_btn").prepend(img); stampAll(); return true; })()`);
    await sleep(400);
    tm = await toastMark();
    ok(tm.toast && !tm.src, `역할만 있는 매니저 토스트에는 마크가 없다 ${JSON.stringify(tm)}`);

    // M) 일반 시청자가 예전 마크 파트너(마크 그림 없음)에게 준 선물: 받는 사람 마크 표식으로 모으고, 보낸 사람만 가린다
    await load();
    await ev(`addGift({ to: "${OTHER}", sender: "보낸시청자", senderHash: "${"3".repeat(32)}", receiverVerified: true }); stampAll(); true`);
    await sleep(400);
    s = await state();
    n = await names(TOAST);
    const receiverMarkAttr = await ev(`[...document.querySelectorAll("#aside-chatting ._item_x")].find((row) => row.querySelector("._is_subscription_n"))?.getAttribute("data-cheese-chat-receiver-mark") || ""`);
    ok(receiverMarkAttr === "partner" && s.role === "partner" && s.pill.startsWith("가나다 배지 채팅") && hiddenSides(n) === "sender",
      `예전 마크 파트너에게 간 선물을 모으고 보낸 사람만 가린다 ${JSON.stringify({ receiverMarkAttr, s, list: n.list })}`);

    const src = SRC;
    ok(/function hideRevealedNames\(\) \{\s*if \(isViewing\(\)\) return;/.test(src) &&
      /dismissListenersAttached = false;\s*hideRevealedNames\(\);\s*\}\s*function handleOutsidePointer/.test(src) &&
      /hideRevealedNames\(\); \/\/ 패널을 접거나 풀었다/.test(src), "팝업을 닫거나 패널을 접거나 풀면 다시 가린다(본 페이지)");
  } catch (error) {
    console.error(error);
    failed += 1;
  } finally {
    chrome.kill("SIGKILL");
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {}
  }
  console.log(failed ? `실패 ${failed}개` : "전부 통과");
  process.exit(failed ? 1 : 0);
})();

// 배지 채팅 모아보기: 뺄 사람(채팅봇·직접 고른 닉네임·카드의 '이 사람 빼기'), 쌓이는 토스트(접힘 '외 N개'·
// 마우스를 올리면 모두 펼침·블록 모양), 치지직이 배경 그림으로 그린 업적 배지, 라이트 모드 카드 바탕.
// 가짜 치지직 채팅창을 헤드리스 Chrome 에 그리고 실제 배치로 잰다. 닉네임은 지어낸 값이다.
"use strict";
const { spawn } = require("node:child_process");
const { mkdtempSync, rmSync, readFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");

const root = join(__dirname, "..");
const SRC = readFileSync(join(root, "src/multiviewBadgeChat.js"), "utf8");
const RECAP = readFileSync(join(root, "src/chatRecapStore.js"), "utf8");
const settingsJs = readFileSync(join(root, "src/settings.js"), "utf8");
const settingsHtml = readFileSync(join(root, "settings.html"), "utf8");
const watchJs = readFileSync(join(root, "src/multiviewWatch.js"), "utf8");

const PAGE = (theme) => `<!doctype html><html class="${theme}"><head><style>
  body { margin:0; background:#141517; color:#fff; font:13px sans-serif; }
  aside { display:flex; flex-direction:column; width:340px; position:relative; }
  .h { height:44px; position:relative; display:flex; justify-content:center; align-items:center; }
  .h h2 { margin:0; font-size:15px; }
  ._container_list { flex:1 1 auto; min-height:0; overflow:hidden; }
  ._wrapper_list { height:100%; display:flex; flex-direction:column-reverse; overflow:auto; }
  ._area_input { height:100px; flex:none; }
  /* 치지직처럼 금액 글자색을 카드 바깥(채팅 목록)과 함께 보는 규칙으로 칠한다 — 사본에는 닿지 않는다(2026-12-09 실측 증상) */
  ._wrapper_list ._money_d { color: rgb(1, 2, 3); }
</style></head><body>
<aside id="aside-chatting" style="height:800px">
  <div class="h"><h2>채팅</h2></div>
  <div class="_container_list"><div class="_wrapper_list"><div class="_list_bottom_x"></div></div></div>
  <div class="_area_input"></div>
</aside>
</body></html>`;

// 채팅 줄. opts.achievement: 치지직처럼 닉네임 뒤에 배경 그림 <i> 로 업적 배지를 그린다.
// opts.transparent: 투명 닉네임(글자색 알파 0).
const ROW_FN = `(list, nick, text, role, opts = {}) => {
  if (opts.special) {
    // 치지직 후원 카드(2026-11 실측 구조를 줄인 것): 닉네임 버튼·역할 배지 그림이 없다. 역할은 MAIN 표식으로 온다.
    const row = document.createElement("div");
    row.className = "_item_x";
    if (opts.stampRole) row.setAttribute("data-cheese-chat-role", opts.stampRole);
    if (opts.stampMark) row.setAttribute("data-cheese-chat-mark", opts.stampMark);
    row.innerHTML = '<div class="_container_d _level0_d"><div class="_header_d"><div class="_profile_d">' +
      '<span class="_container_n _is_' + opts.special + '_n"><span class="_nickname_n"><span><span class="_text_n"></span></span></span></span></div></div>' +
      '<p class="_text_d"></p><div class="_bottom_d"><em class="_money_d">1,000<span class="blind">치즈</span></em></div>' +
      '<button type="button" class="_open_profile_button_d" onclick="window.__clicked=1"><span class="blind">프로필 보기</span></button></div>';
    row.querySelector("._text_n").textContent = nick;
    row.querySelector("p._text_d").textContent = text;
    list.insertBefore(row, list.firstChild.nextSibling);
    return;
  }
  const item = document.createElement("div");
  item.className = "_item_x";
  const msg = document.createElement("div");
  msg.className = "_chatting_message_x";
  const btn = document.createElement("button");
  btn.className = "_nickname_btn _name_x";
  if (role === "manager") {
    const img = document.createElement("img");
    img.src = "https://ssl.pstatic.net/static/nng/glive/icon/manager.png";
    img.alt = "채널 관리자";
    btn.append(img);
  }
  const name = document.createElement("span");
  name.className = "_nickname_x";
  if (opts.transparent) name.style.color = "rgba(0, 0, 0, 0)";
  const text1 = document.createElement("span");
  text1.className = "_text_n";
  text1.textContent = nick;
  name.append(text1);
  if (opts.mark) {
    const mark = document.createElement("i");
    mark.className = "_icon_q _mark_q _is_" + opts.mark + "_q";
    name.append(mark);
  }
  if (opts.achievement) {
    const mark = document.createElement("i");
    mark.className = "_icon_q _mark_q _is_partner_q";
    const badge = document.createElement("i");
    badge.className = "_icon_q";
    badge.style.cssText = "width:18px;height:18px;background-image:url(" + opts.achievement + ")";
    const blind = document.createElement("span");
    blind.className = "blind";
    blind.textContent = "지어낸 업적";
    badge.append(blind);
    name.append(mark, badge);
  }
  btn.append(name);
  const body = document.createElement("span");
  body.className = "_text_x";
  body.textContent = text;
  if (opts.emote) {
    // 치지직은 이모티콘을 채팅 글 안 <button><img> 로 그린다.
    const b = document.createElement("button");
    b.className = "_button_x";
    const img = document.createElement("img");
    img.src = opts.emote;
    img.alt = "";
    b.append(img);
    body.append(b, document.createTextNode(" 끝"));
  }
  msg.append(btn, body);
  item.append(msg);
  list.insertBefore(item, list.firstChild.nextSibling);
}`;

const STORE_SETUP = (store) => `(() => {
  window.__store = ${JSON.stringify(store)};
  const listeners = [];
  window.chrome = { storage: {
    local: {
      get: async (keys) => { const out = {}; [].concat(keys).forEach((k) => { if (k in window.__store) out[k] = window.__store[k]; }); return out; },
      set: async (obj) => {
        const changes = {};
        for (const [k, v] of Object.entries(obj)) { changes[k] = { oldValue: window.__store[k], newValue: v }; window.__store[k] = v; }
        setTimeout(() => listeners.forEach((fn) => fn(changes, "local")), 0);
      },
    },
    onChanged: { addListener(fn) { listeners.push(fn); }, removeListener(fn) { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); } },
  } };
  for (const code of [${JSON.stringify(RECAP)}, ${JSON.stringify(SRC)}]) {
    const s = document.createElement("script"); s.textContent = code; document.head.append(s);
  }
  window.addRow = ${ROW_FN};
  window.__dispose = CheeseMultiviewBadgeChat.createRoleHighlighter(window, { rootSelector: "aside#aside-chatting", dockStorageKey: "cheeseBadgeChatPanel" });
  return Boolean(window.CheeseMultiviewBadgeChat && window.CheeseChatRecapStore);
})()`;

const dir = mkdtempSync(join(tmpdir(), "cheese-badge-exclude-"));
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
    // 정적 검사: 설정 키·화면·멀티뷰 다시보기
    ok(["cheeseBadgeChatToastStyle", "cheeseBadgeChatExcludeBots", "cheeseBadgeChatExcludedUsers"]
      .every((key) => settingsJs.slice(0, settingsJs.indexOf("];", settingsJs.indexOf("const SETTINGS_STORAGE_KEYS"))).includes(`"${key}"`)),
    "새 설정 키를 내보내기·불러오기·백업 목록에 넣었다");
    ok(/key === "cheeseBadgeChatExcludedUsers"/.test(settingsJs) && /key === "cheeseBadgeChatToastStyle"/.test(settingsJs) &&
      /key === "cheeseBadgeChatExcludeBots"/.test(settingsJs), "불러올 때 값 모양을 검사한다");
    ok(/\["\[data-badge-chat-exclude-bots\]", "cheeseBadgeChatExcludeBots", true\]/.test(settingsJs), "채팅봇 빼기는 처음에 켜져 있다");
    ok(/data-badge-chat-exclude-list/.test(settingsHtml) && /data-badge-chat-toast-style/.test(settingsHtml) &&
      /data-new-feature="badge-chat-exclude-users"/.test(settingsHtml), "설정 화면: 뺄 사람 목록·토스트 모양");
    ok(/vodBadgeChatSenderFilter\?\.excludes\(message\)/.test(watchJs) && /"cheeseBadgeChatExcludedUsers"/.test(watchJs),
      "멀티뷰 다시보기도 같은 기준으로 뺀다");

    const { targetId } = await call("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
    await call("Emulation.setDeviceMetricsOverride", { width: 900, height: 900, deviceScaleFactor: 1, mobile: false }, sessionId);
    const ev = async (expression) => {
      const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId);
      if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails).slice(0, 800));
      return r.result.value;
    };
    const mouse = (type, x, y, extra = {}) => call("Input.dispatchMouseEvent", { type, x, y, ...extra }, sessionId);
    const center = (sel) => ev(`(() => { const el = ${sel}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    const click = async (sel) => {
      const p = await center(sel);
      if (!p) throw Error(`없음: ${sel}`);
      await mouse("mouseMoved", p.x, p.y);
      await sleep(60);
      await mouse("mousePressed", p.x, p.y, { button: "left", clickCount: 1 });
      await mouse("mouseReleased", p.x, p.y, { button: "left", clickCount: 1 });
      await sleep(150);
    };
    const list = `document.querySelector("#aside-chatting ._wrapper_list")`;
    const load = async (theme, store) => {
      await ev(`window.__dispose?.(); document.open(); document.write(${JSON.stringify(PAGE(theme))}); document.close(); true`);
      ok(await ev(STORE_SETUP(store)), "모듈을 실었다");
      await sleep(200);
      // 붙을 때 이미 있던 채팅(첫 묶음)은 토스트로 알리지 않는다. 실제 채팅창처럼 먼저 한 줄 둔다.
      await ev(`addRow(${list}, "그냥시청자", "안녕하세요", ""); true`);
      await sleep(200);
    };
    const toastInfo = () => ev(`(() => {
      const stack = document.querySelector(".cheese-mv-badge-chat-toast-stack");
      if (!stack) return null;
      const cards = [...stack.querySelectorAll(".cheese-mv-badge-chat-toast")].map((c) => {
        const r = c.getBoundingClientRect();
        const name = c.querySelector("strong").getBoundingClientRect();
        const text = c.querySelector(".cheese-mv-badge-chat-toast-text").getBoundingClientRect();
        return { top: Math.round(r.top), bottom: Math.round(r.bottom), behind: c.classList.contains("is-behind"), block: c.classList.contains("is-block"),
          name: c.querySelector("strong").textContent, text: c.querySelector(".cheese-mv-badge-chat-toast-text").textContent,
          more: c.querySelector("em").hidden ? "" : c.querySelector("em").textContent, vis: getComputedStyle(c).visibility,
          textBelow: text.top >= name.bottom - 1 };
      });
      const r = stack.getBoundingClientRect();
      return { expanded: stack.classList.contains("is-expanded"), h: Math.round(r.height), top: Math.round(r.top), cards };
    })()`);

    // 1) 쌓이는 토스트(한줄)
    await load("theme_dark", { cheeseBadgeChatToast: true });
    for (const [nick, text] of [["매니저하나", "첫 공지"], ["매니저둘", "두 번째 공지"], ["매니저셋", "세 번째 공지는 조금 길게 적어서 한 줄을 넘기게 만든 채팅입니다"]]) {
      await ev(`addRow(${list}, ${JSON.stringify(nick)}, ${JSON.stringify(text)}, "manager"); true`);
      await sleep(120);
    }
    await sleep(300);
    let t = await toastInfo();
    ok(t && t.cards.length === 3 && t.cards[0].name === "매니저셋" && t.cards[0].more === "외 2개" && !t.cards[0].behind,
      `떠 있는 동안 온 채팅은 쌓이고 맨 앞이 최신, '외 2개' ${JSON.stringify(t?.cards.map((c) => [c.name, c.more]))}`);
    ok(t && t.cards[1].behind && t.cards[2].behind && t.cards[1].top > t.cards[0].top && t.cards[2].top > t.cards[1].top &&
      t.cards[2].bottom - t.cards[0].bottom <= 12, `뒤 카드는 앞 카드 아래로 살짝만 보인다(수신함 토스트처럼) ${JSON.stringify(t?.cards.map((c) => [c.top, c.bottom]))}`);
    // 마우스를 올리면 모두 펼친다
    const front = await center(`document.querySelector(".cheese-mv-badge-chat-toast")`);
    await mouse("mouseMoved", front.x, front.y);
    await sleep(350);
    t = await toastInfo();
    const spread = t && t.cards.every((c, i) => i === 0 || c.top >= t.cards[i - 1].bottom);
    ok(t?.expanded && spread && t.cards.every((c) => !c.behind && !c.more) && t.h >= t.cards[2].bottom - t.cards[0].top - 1,
      `마우스를 올리면 쌓인 채팅을 모두 펼쳐 보여 준다 ${JSON.stringify(t)}`);
    await mouse("mouseMoved", 700, 850);
    await sleep(350);
    t = await toastInfo();
    ok(t && !t.expanded && t.cards[0].more === "외 2개", "벗어나면 다시 겹친다");
    // 블록 모양: 닉네임 아래에 채팅
    await ev(`chrome.storage.local.set({ cheeseBadgeChatToastStyle: "block" }); true`);
    await sleep(200);
    t = await toastInfo();
    ok(t && t.cards.every((c) => c.block) && t.cards[0].textBelow, `블록 모양은 닉네임 아래에 채팅을 둔다 ${JSON.stringify(t?.cards[0])}`);
    // 아무 카드나 누르면 모아보기를 연다
    await click(`document.querySelector(".cheese-mv-badge-chat-toast")`);
    await sleep(200);
    ok(await ev(`!document.querySelector(".cheese-mv-badge-chat-toast-stack") && !document.querySelector(".cheese-mv-badge-chat-popover").hidden`),
      "토스트를 누르면 모아보기가 열리고 토스트는 사라진다");

    // 2) 채팅봇 빼기(공용 봇 목록 기본값) · 업적 배지
    await load("theme_dark", {});
    await ev(`addRow(${list}, "뚜봇", "!명령어 안내", "manager"); addRow(${list}, "매니저넷", "사람 공지", "manager", { achievement: "https://example.invalid/badge/cup.png?type=f55_55" }); true`);
    await sleep(300);
    await click(`document.querySelector(".cheese-mv-badge-chat-trigger")`);
    await sleep(200);
    const names = () => ev(`[...document.querySelectorAll(".cheese-mv-badge-chat-item .cheese-mv-badge-chat-item-nickname")].map((n) => n.textContent).join("|")`);
    ok(await names() === "매니저넷", `기본 봇 목록에 있는 채팅봇은 모으지 않는다 ${await names()}`);
    const ach = await ev(`(() => { const item = [...document.querySelectorAll(".cheese-mv-badge-chat-item")].find((i) => /매니저넷/.test(i.textContent));
      const nick = item.querySelector(".cheese-mv-badge-chat-item-nickname");
      const img = [...item.querySelectorAll(".cheese-mv-badge-chat-mark-list img")].find((i) => /example\.invalid/.test(i.getAttribute("src")));
      return { src: img?.getAttribute("src"), after: Boolean(img && (nick.compareDocumentPosition(img) & 4)) }; })()`);
    ok(ach.src === "https://example.invalid/badge/cup.png?type=f55_55" && ach.after,
      `치지직이 닉네임 뒤에 배경 그림으로 그린 업적 배지를 모아보기에도 닉네임 뒤에 그린다 ${JSON.stringify(ach)}`);
    await ev(`chrome.storage.local.set({ cheeseBadgeChatExcludeBots: false }); true`);
    await sleep(100);
    await ev(`addRow(${list}, "뚜봇", "!다음 명령어", "manager"); true`);
    await sleep(300);
    ok(await names() === "매니저넷|뚜봇", "채팅봇 빼기를 끄면 봇 채팅도 모은다");
    await ev(`chrome.storage.local.set({ cheeseVodRoleChatBots: ["매니저넷"], cheeseBadgeChatExcludeBots: true }); true`);
    await sleep(200);
    ok(await names() === "뚜봇", "봇 목록을 바꾸면 이미 모은 채팅에서도 그 이름을 뺀다(목록에서 지운 뚜봇은 남는다)");

    // 3) 카드의 '이 사람 빼기' → 되돌리기, 투명 닉네임에는 버튼이 없다
    await load("theme_dark", {});
    await ev(`addRow(${list}, "매니저다섯", "공지 A", "manager"); addRow(${list}, "매니저여섯", "공지 B", "manager"); addRow(${list}, "매니저다섯", "공지 C", "manager");
      addRow(${list}, "가린매니저", "투명 공지", "manager", { transparent: true }); true`);
    await sleep(300);
    await click(`document.querySelector(".cheese-mv-badge-chat-trigger")`);
    await sleep(200);
    ok(await names() === "매니저다섯|매니저여섯|매니저다섯|가린매니저", `넷 다 모았다 ${await names()}`);
    const excludeButtons = await ev(`[...document.querySelectorAll(".cheese-mv-badge-chat-item")].map((i) => Boolean(i.querySelector(".cheese-mv-badge-chat-item-exclude"))).join()`);
    ok(excludeButtons === "true,true,true,false", `투명 닉네임 카드에는 '이 사람 빼기'가 없다 ${excludeButtons}`);
    const firstItem = `document.querySelector(".cheese-mv-badge-chat-item")`;
    const hidden = await ev(`getComputedStyle(${firstItem}.querySelector(".cheese-mv-badge-chat-item-exclude")).opacity`);
    const itemAt = await center(firstItem);
    await mouse("mouseMoved", itemAt.x, itemAt.y);
    await sleep(250);
    const shown = await ev(`getComputedStyle(${firstItem}.querySelector(".cheese-mv-badge-chat-item-exclude")).opacity`);
    ok(hidden === "0" && shown === "1", `'이 사람 빼기'는 카드에 마우스를 올릴 때만 보인다 ${hidden}→${shown}`);
    await click(`${firstItem}.querySelector(".cheese-mv-badge-chat-item-exclude")`);
    await sleep(200);
    let st = await ev(`({ names: [...document.querySelectorAll(".cheese-mv-badge-chat-item-nickname")].map((n) => n.textContent).join("|"),
      saved: window.__store.cheeseBadgeChatExcludedUsers, undo: document.querySelector(".cheese-mv-badge-chat-undo")?.textContent || "" })`);
    ok(st.names === "매니저여섯|가린매니저" && JSON.stringify(st.saved) === '["매니저다섯"]' && /매니저다섯 님을 모아보기에서 뺐습니다/.test(st.undo),
      `빼면 그 사람 채팅을 모두 지우고 저장하며 되돌리기를 띄운다 ${JSON.stringify(st)}`);

    await ev(`addRow(${list}, "매니저다섯", "같은 이름", "manager"); true`);
    await sleep(300);
    ok(await names() === "매니저여섯|가린매니저", "뺀 사람의 새 채팅도 모으지 않는다");
    await ev(`addRow(${list}, "매니저 다섯", "공백만 다른 이름", "manager"); true`);
    await sleep(300);
    ok(await names() === "매니저여섯|가린매니저|매니저 다섯", `공백만 다른 이름은 다른 사람이라 모은다 ${await names()}`);
    await click(`document.querySelector(".cheese-mv-badge-chat-undo button")`);
    await sleep(200);
    st = await ev(`({ names: [...document.querySelectorAll(".cheese-mv-badge-chat-item-nickname")].map((n) => n.textContent).join("|"),
      saved: window.__store.cheeseBadgeChatExcludedUsers, undo: Boolean(document.querySelector(".cheese-mv-badge-chat-undo")) })`);
    ok(st.names === "매니저다섯|매니저여섯|매니저다섯|가린매니저|매니저 다섯" && JSON.stringify(st.saved) === "[]" && !st.undo,
      `되돌리기는 뺀 채팅을 제자리에 돌려놓고 목록에서도 지운다 ${JSON.stringify(st)}`);
    await ev(`chrome.storage.local.set({ cheeseBadgeChatExcludedUsers: ["가린매니저"] }); true`);
    await sleep(200);
    ok(/가린매니저/.test(await names()), "투명 닉네임은 이름을 비교하지 않는다(목록에 있어도 빼지 않는다)");

    const blackNick = await ev(`({ black: CheeseMultiviewBadgeChat.createSenderFilter().excludes({ nickname: "x" }),
      tr: (() => { const f = CheeseMultiviewBadgeChat.createSenderFilter(); f.apply({ cheeseBadgeChatExcludedUsers: ["검은닉"] });
        return [f.excludes({ nickname: "검은닉", nicknameColor: "rgb(0, 0, 0)" }), f.excludes({ nickname: "검은닉", nicknameColor: "rgba(0, 0, 0, 0)" }),
          f.excludes({ nickname: "검은닉", nicknameColor: "rgb(0 0 0 / 0)" }), f.excludes({ nickname: "검은닉", transparentNick: true })].join(); })() })`);
    ok(blackNick.tr === "true,false,false,false", `알파 없는 검은 닉네임(rgb(0, 0, 0))은 투명으로 보지 않는다 ${blackNick.tr}`);
    const exactName = await ev(`(() => { const api = CheeseMultiviewBadgeChat;
      const f = api.createSenderFilter(); f.apply({ cheeseBadgeChatExcludedUsers: ["Abc Def"], cheeseBadgeChatExcludeBots: true });
      return { hits: ["Abc Def", " Abc Def ", "abc def", "AbcDef", "Abc  Def"].map((nickname) => f.excludes({ nickname })).join(),
        list: api.normalizeExcludedUsers(["Abc", "abc", "A bc", " Abc ", "Abc"]).join("|"),
        bot: f.excludes({ nickname: "나디아 봇" }) }; })()`);
    ok(exactName.hits === "true,true,false,false,false" && exactName.list === "Abc|abc|A bc",
      `뺄 사람은 공백·대소문자까지 같아야 같은 사람이다(앞뒤 공백만 무시) ${JSON.stringify(exactName)}`);

    // 3-1) 아래쪽 카드의 '이 사람 빼기'가 목록 이동 버튼('최신 채팅으로')과 겹치면 그 카드만 버튼 왼쪽으로 비켜 선다.
    {
      await ev(`(() => { for (let i = 0; i < 24; i++) addRow(${list}, "매니저일곱", "겹침 시험 공지 " + i, "manager"); return true; })()`);
      await sleep(400);
      const listAt = await center(`document.querySelector(".cheese-mv-badge-chat-list")`);
      await mouse("mouseWheel", listAt.x, listAt.y, { deltaX: 0, deltaY: -240 });
      await sleep(350);
      const target = await ev(`(() => { const fab = document.querySelector(".cheese-mv-badge-chat-to-bottom").getBoundingClientRect();
        const it = [...document.querySelectorAll(".cheese-mv-badge-chat-item")].find((i) => { const r = i.getBoundingClientRect(); return r.top + 4 < fab.bottom && r.top + 26 > fab.top; });
        if (!it) return null; it.id = "fab-overlap-item"; const r = it.getBoundingClientRect(); return { x: Math.round(r.right - 60), y: Math.round(r.top + 12) }; })()`);
      ok(Boolean(target), "'최신 채팅으로' 버튼 줄에 걸친 카드가 있다");
      if (target) {
        await mouse("mouseMoved", target.x, target.y);
        await sleep(300);
        const res = await ev(`(() => { const fabEl = document.querySelector(".cheese-mv-badge-chat-to-bottom"); const fab = fabEl.getBoundingClientRect();
          const ex = document.querySelector("#fab-overlap-item .cheese-mv-badge-chat-item-exclude"); const e = ex.getBoundingClientRect();
          const hit = document.elementFromPoint(e.left + e.width / 2, e.top + e.height / 2);
          return { fabShown: fabEl.classList.contains("is-visible"), exOpacity: getComputedStyle(ex).opacity,
            overlap: e.left < fab.right && e.right > fab.left && e.top < fab.bottom && e.bottom > fab.top, hitExclude: Boolean(hit?.closest(".cheese-mv-badge-chat-item-exclude")) }; })()`);
        ok(res.fabShown && res.exOpacity === "1" && !res.overlap && res.hitExclude,
          `이동 버튼이 떠 있어도 '이 사람 빼기'는 겹치지 않고 누를 수 있다 ${JSON.stringify(res)}`);
        await mouse("mouseMoved", 5, 5);
        await sleep(250);
        const cleared = await ev(`document.querySelector("#fab-overlap-item").style.getPropertyValue("--cheese-mv-badge-chat-exclude-right")`);
        ok(cleared === "", `카드에서 벗어나면 원래 자리로 ${JSON.stringify(cleared)}`);
      }
    }

    // 6) 챌린저·공식 인증 마크, 이모티콘, 후원 카드
    await load("theme_dark", { cheeseBadgeChatToast: true });
    await ev(`addRow(${list}, "챌린저하나", "챌린저 채팅", "", { mark: "challenger" });
      addRow(${list}, "공식하나", "공식 채팅", "", { mark: "official" });
      addRow(${list}, "그냥시청자둘", "마크 없음", "");
      addRow(${list}, "매니저열", "이모티콘", "manager", { emote: "https://example.invalid/emote/d_45.png" });
      addRow(${list}, "매니저열", "", "manager", { emote: "https://example.invalid/emote/d_46.png" });
      addRow(${list}, "매니저열", "", "manager", { emote: "https://example.invalid/emote/d_47.png" });
      addRow(${list}, "후원매니저", "후원 메시지입니다", "", { special: "donation", stampRole: "manager" });
      addRow(${list}, "그냥후원자", "역할 없는 후원", "", { special: "donation" });
      addRow(${list}, "구독챌린저", "구독 메시지", "", { special: "subscription", stampMark: "challenger" }); true`);
    await sleep(400);
    // 후원·구독·미션 토스트는 치지직 카드 사본 그대로(패널과 같다). 인증 마크 색 테두리는 그대로 단다.
    const toastMark = await ev(`(() => { const t = document.querySelector(".cheese-mv-badge-chat-toast"); return { cls: t?.className, name: t?.querySelector(".cheese-mv-badge-chat-original-chat ._text_n")?.textContent, money: (() => { const m = t?.querySelector(".cheese-mv-badge-chat-original-chat ._money_d"); return !!m && !m.hidden && m.textContent.startsWith("1,000") && getComputedStyle(m).display !== "none"; })(), moneyColor: (() => { const m = t?.querySelector(".cheese-mv-badge-chat-original-chat ._money_d"); const real = [...document.querySelectorAll("#aside-chatting ._money_d")].find((x) => !x.closest(".cheese-mv-badge-chat-toast-stack, .cheese-mv-badge-chat-popover")); return m && real ? getComputedStyle(m).color === getComputedStyle(real).color : false; })(), btn: t?.querySelector(".cheese-mv-badge-chat-original-chat button")?.getAttribute("aria-disabled") }; })()`);
    ok(/is-mark-challenger/.test(toastMark.cls) && /is-original/.test(toastMark.cls) && toastMark.name === "구독챌린저" && toastMark.money && toastMark.moneyColor && toastMark.btn === "true", `특수 채팅 토스트는 치지직 카드 사본(카드 안 단추는 잠금)·인증 마크 색 ${JSON.stringify(toastMark)}`);
    // 후원 카드에도 프로필 단추(_open_profile_button_, 안 글자는 화면 읽기용 blind 뿐)가 있다. 그래도 닉네임은 카드 머리에서 읽는다
    // (⚠ 예전에는 비어 알림 버튼·토스트에 '알 수 없음' — 2026-12-08 실측).
    const donationToast = await ev(`(() => ({ donation: [...document.querySelectorAll(".cheese-mv-badge-chat-toast.is-original")].some((t) => t.textContent.includes("후원매니저")), pill: document.querySelector(".cheese-mv-badge-chat-trigger")?.getAttribute("aria-label") || "" }))()`);
    ok(donationToast.donation && donationToast.pill.startsWith("구독챌린저 배지 채팅") && !donationToast.pill.includes("알 수 없음"), `후원·구독 카드 닉네임을 알림 버튼에('알 수 없음' 아님) ${JSON.stringify(donationToast)}`);
    await click(`document.querySelector(".cheese-mv-badge-chat-trigger")`);
    await sleep(250);
    const cards = await ev(`[...document.querySelectorAll(".cheese-mv-badge-chat-item")].map((item) => ({
      name: item.querySelector(".cheese-mv-badge-chat-item-nickname")?.textContent || item.querySelector("._text_n")?.textContent,
      cls: item.className.replace(/cheese-mv-badge-chat-/g, ""),
      bg: getComputedStyle(item).backgroundImage.slice(0, 60),
      color: getComputedStyle(item.querySelector(".cheese-mv-badge-chat-item-nickname") || item).color,
      mark: item.querySelector(".cheese-mv-badge-chat-mark-list img")?.getAttribute("src") || "",
      emotes: [...item.querySelectorAll(".cheese-mv-badge-chat-item-message img.is-emote")].map((i) => i.getAttribute("src").split("/").pop()),
      original: Boolean(item.querySelector(".cheese-mv-badge-chat-original-chat ._container_d")),
      cheeseAttrs: item.querySelectorAll(".cheese-mv-badge-chat-original-chat [data-cheese-chat-role], .cheese-mv-badge-chat-original-chat [onclick]").length
        + (item.querySelector(".cheese-mv-badge-chat-original-chat > [data-cheese-chat-role]") ? 1 : 0),
      btn: item.querySelector(".cheese-mv-badge-chat-original-chat button")?.getAttribute("aria-disabled") || "" }))`);
    const byName = Object.fromEntries(cards.map((c) => [c.name, c]));
    ok(byName["챌린저하나"] && /item-mark-challenger/.test(byName["챌린저하나"].cls) && /245, 158, 11/.test(byName["챌린저하나"].bg) &&
      /icon_challenger_mark/.test(byName["챌린저하나"].mark) && ["rgb(180, 83, 9)", "rgb(251, 191, 36)"].includes(byName["챌린저하나"].color), `챌린저 인증 마크 채팅도 모으고 금색(글자도 — 라이트 모드에서 파트너 초록에 덮이지 않음)으로 칠하며 챌린저 마크를 단다 ${JSON.stringify(byName["챌린저하나"])}`);
    // 라이트 모드에서도 챌린저 글자는 금색 계열(#b45309)이다(파트너 초록 #15803d 에 덮이지 않는다).
    const lightChallenger = await ev(`(() => { const h = document.documentElement; const had = h.className; h.classList.remove("theme_dark"); h.dataset.theme = "light"; const item = [...document.querySelectorAll(".cheese-mv-badge-chat-item")].find((i) => i.querySelector(".cheese-mv-badge-chat-item-nickname")?.textContent === "챌린저하나"); const c = getComputedStyle(item.querySelector(".cheese-mv-badge-chat-item-nickname")).color; h.className = had; delete h.dataset.theme; return c; })()`);
    ok(lightChallenger === "rgb(180, 83, 9)", `라이트 모드 챌린저 글자색(${lightChallenger})`);
    ok(byName["공식하나"] && /item-mark-official/.test(byName["공식하나"].cls) && /37, 99, 235/.test(byName["공식하나"].bg) &&
      /icon_official_mark/.test(byName["공식하나"].mark), `공식 인증 마크 채팅은 파랑 ${JSON.stringify(byName["공식하나"])}`);
    ok(!byName["그냥시청자둘"] && !byName["그냥후원자"], "역할·인증 마크가 없는 채팅·후원은 모으지 않는다");
    const emoteCards = cards.filter((c) => c.name === "매니저열");
    ok(emoteCards.length === 3 && emoteCards[0].emotes.join() === "d_45.png" && emoteCards[1].emotes.join() === "d_46.png",
      `이모티콘을 글 사이에 그리고, 이모티콘만 보낸 채팅끼리 하나로 합치지 않는다 ${JSON.stringify(emoteCards.map((c) => c.emotes))}`);
    ok(byName["후원매니저"]?.original && /item-original-chat/.test(byName["후원매니저"].cls) && byName["후원매니저"].cheeseAttrs === 0 &&
      byName["후원매니저"].btn === "true", `역할(MAIN 표식)이 있는 후원은 치지직 카드 사본으로 모은다(표식·onclick 빼고 버튼은 잠금) ${JSON.stringify(byName["후원매니저"])}`);
    ok(byName["구독챌린저"]?.original, "인증 마크가 있는 사람의 구독 카드도 모은다");
    ok(cards.filter((c) => c.name === "후원매니저").length === 1 && cards.filter((c) => c.name === "구독챌린저").length === 1,
      `토스트 안 카드 사본을 새 채팅으로 다시 모으지 않는다 ${JSON.stringify(cards.map((c) => c.name))}`);
    // 패널로 붙여도(채팅창 안) 카드 사본을 다시 모으지 않는다.
    await ev(`window.dispatchEvent(new CustomEvent(CheeseMultiviewBadgeChat.BADGE_CHAT_COMMAND_EVENT, { detail: { action: "view", view: "top" } })); true`);
    await ev(`window.__dispose?.(); window.__dispose = CheeseMultiviewBadgeChat.createRoleHighlighter(window, { rootSelector: "aside#aside-chatting", dockStorageKey: "cheeseBadgeChatPanel", commands: true }); true`);
    await sleep(300);
    await ev(`window.dispatchEvent(new CustomEvent(CheeseMultiviewBadgeChat.BADGE_CHAT_COMMAND_EVENT, { detail: { action: "view", view: "top" } })); true`);
    await sleep(300);
    await ev(`addRow(${list}, "후원매니저", "패널 상태 후원", "", { special: "donation", stampRole: "manager" }); true`);
    await sleep(600);
    const loop = await ev(`(() => { const pop = document.querySelector(".cheese-mv-badge-chat-popover"); return { docked: pop.classList.contains("cheese-mv-badge-chat-docked"),
      inAside: document.querySelector("#aside-chatting").contains(pop), n: pop.querySelectorAll(".cheese-mv-badge-chat-item-original-chat").length }; })()`);
    await sleep(600);
    const loop2 = await ev(`document.querySelector(".cheese-mv-badge-chat-popover").querySelectorAll(".cheese-mv-badge-chat-item-original-chat").length`);
    ok(loop.docked && loop.inAside && loop.n >= 1 && loop2 === loop.n, `채팅창 안 패널의 카드 사본은 다시 모으지 않는다 ${JSON.stringify(loop)} → ${loop2}`);

    // 4) 라이트 모드 카드 바탕: 치지직 변수(#f0f1f2)보다 연하게
    await load("light", {});
    await ev(`addRow(${list}, "매니저일곱", "라이트 공지", "manager"); true`);
    await sleep(300);
    await click(`document.querySelector(".cheese-mv-badge-chat-trigger")`);
    await sleep(200);
    const roleBg = await ev(`(() => { const cs = getComputedStyle(document.querySelector(".cheese-mv-badge-chat-item")); return cs.backgroundImage + " | " + cs.borderTopColor; })()`);
    ok(/rgba\(94, 157, 255, 0\.11\)/.test(roleBg) && /rgba\(94, 157, 255, 0\.34\)/.test(roleBg),
      `라이트 모드 매니저 카드는 역할색(파랑)을 다크(0.18)보다 연하게 ${roleBg}`);
    // 바탕색은 0.18초 동안 바뀌므로(transition) 기다린 뒤 읽는다.
    await ev(`document.querySelector(".cheese-mv-badge-chat-item").classList.remove("cheese-mv-badge-chat-item-highlight-manager"); true`);
    await sleep(400);
    const bg = await ev(`getComputedStyle(document.querySelector(".cheese-mv-badge-chat-item")).backgroundColor`);
    ok(bg === "rgb(246, 247, 248)", `역할색이 없는 카드 바탕은 #f6f7f8 ${bg}`);

    // 5) 배지 알림 버튼을 꺼 둔 채 토스트를 누르면: 팝업은 채팅창 머리줄 아래에 열리고, 새 채팅이 와도 닫히지 않는다.
    await load("theme_dark", { cheeseBadgeChatToast: true, cheeseMultiviewBadgeChatHidePillButton: true });
    await ev(`addRow(${list}, "매니저여덟", "버튼 없이 온 공지", "manager"); true`);
    await sleep(300);
    ok(await ev(`document.querySelector(".cheese-mv-badge-chat-trigger").hidden && Boolean(document.querySelector(".cheese-mv-badge-chat-toast"))`),
      "알림 버튼을 꺼 두어도 토스트는 뜬다");
    await click(`document.querySelector(".cheese-mv-badge-chat-toast")`);
    await sleep(300);
    const popAt = () => ev(`(() => { const pop = document.querySelector(".cheese-mv-badge-chat-popover"); const head = document.querySelector("#aside-chatting .h").getBoundingClientRect();
      const r = pop.getBoundingClientRect(); return { hidden: pop.hidden, top: Math.round(r.top), headBottom: Math.round(head.bottom), left: Math.round(r.left), rows: pop.querySelectorAll(".cheese-mv-badge-chat-item").length }; })()`);
    let pp = await popAt();
    ok(!pp.hidden && pp.top >= pp.headBottom && pp.top - pp.headBottom <= 10 && pp.rows === 1,
      `알림 버튼이 꺼져 있어도 토스트를 누르면 팝업이 머리줄 아래에 열린다 ${JSON.stringify(pp)}`);
    await ev(`addRow(${list}, "매니저여덟", "이어서 온 공지", "manager"); true`);
    await sleep(300);
    pp = await popAt();
    ok(!pp.hidden && pp.rows === 2, `연 팝업은 새 채팅이 와도 닫히지 않는다 ${JSON.stringify(pp)}`);
    // 패널로 고정해 접어 둔 경우: 토스트를 누르면 패널을 펼친다.
    await load("theme_dark", { cheeseBadgeChatToast: true, cheeseMultiviewBadgeChatHidePillButton: true,
      cheeseBadgeChatPanel: { docked: true, position: "top", height: 220, collapsed: true } });
    await ev(`addRow(${list}, "매니저아홉", "접힌 패널 공지", "manager"); true`);
    await sleep(300);
    await click(`document.querySelector(".cheese-mv-badge-chat-toast")`);
    await sleep(500);
    const dockSt = await ev(`(() => { const pop = document.querySelector(".cheese-mv-badge-chat-popover");
      return { docked: pop.classList.contains("cheese-mv-badge-chat-docked"), collapsed: pop.classList.contains("is-collapsed"), h: Math.round(pop.getBoundingClientRect().height) }; })()`);
    ok(dockSt.docked && !dockSt.collapsed && dockSt.h > 100, `알림 버튼이 꺼져 있어도 토스트를 누르면 접힌 패널을 펼친다 ${JSON.stringify(dockSt)}`);

    await ev(`window.__dispose?.(); true`);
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

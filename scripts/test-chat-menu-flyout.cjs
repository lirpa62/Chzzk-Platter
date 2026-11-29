// 채팅 더보기 메뉴 옆 패널: '채팅 하이라이트'·'배지 채팅 모아보기' 줄의 하위 옵션.
// - 하위 줄을 메뉴 안에 늘어놓지 않고, 줄에 마우스를 올리거나 › 를 누르면 메뉴 옆에 패널을 띄운다.
//   채팅창이 오른쪽이면 왼쪽(영상 쪽)에, 왼쪽이면 오른쪽에 연다.
// - 줄에서 패널로 옮기는 동안 닫히지 않고, 벗어나면 잠깐 뒤 닫힌다. 치지직 메뉴의 '바깥 누르면 닫기'에 걸리지 않는다.
// - 배지 채팅 '보기 위치'는 배지 알림 버튼을 숨겨 두어도 모아보기를 바로 위·아래 패널로 붙인다.
// - 키보드: 줄에서 → 로 열고 첫 항목으로, Esc 로 닫고 줄로 돌아온다.
// content.js 의 메뉴 줄·옆 패널 코드를 잘라 가짜 치지직 메뉴(헤드리스 Chrome)에 싣고 신뢰된 마우스 입력으로 잰다.
"use strict";
const { spawn } = require("node:child_process");
const { mkdtempSync, rmSync, readFileSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");

const root = join(__dirname, "..");
const content = readFileSync(join(root, "src/content.js"), "utf8");
const css = readFileSync(join(root, "src/content.css"), "utf8");
const BADGE_SRC = readFileSync(join(root, "src/multiviewBadgeChat.js"), "utf8");
const settingsHtml = readFileSync(join(root, "settings.html"), "utf8");
const slice = (from, to) => {
  const a = content.indexOf(from);
  const b = content.indexOf(to, a);
  if (a < 0 || b < 0) throw Error(`자르기 실패: ${from}`);
  return content.slice(a, b);
};
const HL_BLOCK = slice("  const CHAT_HL_ROW_ATTR = ", "  // ── 채팅 하이라이트 코치마크");
const BADGE_BLOCK = slice("  // ── 채팅 더보기 메뉴의 '배지 채팅 모아보기' 줄", "  if (IS_TOP_FRAME || IS_MULTIVIEW_CHAT_FRAME) {\n    try {\n      chrome.storage.local.get(BADGE_CHAT_STATE_KEYS)");

const PAGE = (asideLeft) => `<!doctype html><html class="theme_dark"><head><style>
  body { margin:0; background:#141517; color:#fff; font:13px sans-serif; }
  aside { display:flex; flex-direction:column; width:340px; position:fixed; top:0; left:${asideLeft}px; height:800px; }
  .h { height:44px; position:relative; display:flex; justify-content:center; align-items:center; }
  .h h2 { margin:0; font-size:15px; }
  ._container_list { flex:1 1 auto; min-height:0; overflow:hidden; }
  ._wrapper_list { height:100%; display:flex; flex-direction:column-reverse; overflow:auto; }
  ._area_input { height:100px; flex:none; }
  ._popup_x { position:absolute; top:40px; right:8px; width:260px; background:rgb(37, 39, 43); color:rgb(223, 226, 234);
    border-radius:12px; box-shadow:0 4px 12px rgba(0,0,0,.5); padding:6px 0; z-index:10; font-family:Arial, sans-serif; }
  ._wrapper_x { display:block; }
  ._button_x { display:flex; align-items:center; justify-content:space-between; height:40px; padding:0 14px; cursor:pointer; }
  ._contents_x { display:flex; align-items:center; gap:8px; }
  ._value_x strong { font-weight:400; }
  ${css}
</style></head><body>
<aside id="aside-chatting">
  <div class="h"><h2>채팅</h2><div class="_popup_x" id="menu">
    <div class="_wrapper_x" id="tpl"><div class="_button_x _is_static_x"><div class="_contents_x"><svg width="20" height="20"></svg><span>채팅 사이즈</span></div><div class="_value_x"><strong>100%</strong></div></div></div>
    <div class="_wrapper_x"><div class="_button_x"><div class="_contents_x"><svg width="20" height="20"></svg><span>클린봇</span></div><div class="_value_x"><strong>켜짐</strong></div></div></div>
  </div></div>
  <div class="_container_list"><div class="_wrapper_list"><div class="_list_bottom_x"></div></div></div>
  <div class="_area_input"></div>
</aside>
</body></html>`;

// 치지직 메뉴처럼 바깥을 누르면 메뉴를 닫는다(버블 단계 문서 click).
const SETUP = `(() => {
  window.__store = { cheeseBadgeChatLive: true, cheeseMultiviewBadgeChatHidePillButton: true };
  window.__menuClosed = 0;
  const listeners = [];
  window.chrome = { storage: {
    local: {
      get: async (keys) => { const out = {}; [].concat(keys).forEach((k) => { if (k in window.__store) out[k] = window.__store[k]; }); return out; },
      set: async (obj) => {
        const changes = {};
        for (const [k, v] of Object.entries(obj)) { changes[k] = { oldValue: window.__store[k], newValue: v }; window.__store[k] = v; }
        listeners.forEach((fn) => fn(changes, "local"));
      },
    },
    onChanged: { addListener(fn) { listeners.push(fn); }, removeListener(fn) { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); } },
  } };
  const s = document.createElement("script"); s.textContent = ${JSON.stringify(BADGE_SRC)}; document.head.append(s);
  document.addEventListener("click", (event) => {
    const menu = document.getElementById("menu");
    if (menu && !menu.contains(event.target)) { menu.remove(); window.__menuClosed += 1; }
  });
  const s2 = document.createElement("script");
  s2.textContent = "(() => {" +
    "const CHAT_SCALE_ROW_ATTR = 'data-cheese-chat-scale-row';" +
    "const IS_TOP_FRAME = true; const IS_MULTIVIEW_CHAT_FRAME = false;" +
    "const CHAT_HIGHLIGHT_API = {}; const CHAT_HIGHLIGHT_KEY = 'cheeseChatHighlight';" +
    "let chatHighlightConfig = { enabled: false, box: true, bar: false, dot: false, dotBlink: true, menu: true, roles: { streamer: true, manager: true, operator: true, mark: true } };" +
    "function setChatHighlightConfig(v) { chatHighlightConfig = v; renderChatHighlightMenuRows(); }" +
    "function markBadgeChatCoachSeen() {} function ensureBadgeChatCoach() {} function isStandaloneChatPopup() { return false; }" +
    "const featureFlags = { chatShowTime: false, chatLeftPosition: true, chatWidthResize: false }; const FEATURE_HIDDEN_KEY = 'cheeseFeatureHidden';" +
    "function moaHasChat(key) { return key === 'chatWidthResize' && window.__moaWidth === true; }" +
    ${JSON.stringify(HL_BLOCK)} + ${JSON.stringify(BADGE_BLOCK)} +
    "window.__m = { createChatHighlightMenuRow, createBadgeChatMenuRow, createChatLayoutMenuRow, placeChatLayoutMenuRow, placeBadgeChatMenuRows, featureFlags, applyBadgeChatState, badgeChatState," +
    " flyout: () => chatFlyout, hl: () => chatHighlightConfig };" +
    "})();";
  document.head.append(s2);
  const tpl = document.getElementById("tpl");
  const menu = document.getElementById("menu");
  window.__m.badgeChatState.loaded = true;
  window.__m.applyBadgeChatState({ cheeseBadgeChatLive: true, cheeseMultiviewBadgeChatHidePillButton: true });
  menu.append(window.__m.createChatHighlightMenuRow(tpl), window.__m.createBadgeChatMenuRow(tpl));
  window.__m.placeChatLayoutMenuRow(menu, tpl); // 하이라이트 줄 위로 들어간다
  window.__dispose = CheeseMultiviewBadgeChat.createRoleHighlighter(window,
    { rootSelector: "aside#aside-chatting", dockStorageKey: "cheeseBadgeChatPanel", commands: true });
  return true;
})()`;

const dir = mkdtempSync(join(tmpdir(), "cheese-chat-flyout-"));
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
    // 정적 검사: 메뉴 안 하위 줄은 없앴다.
    ok(!/CHAT_HL_STYLE_ATTR|BADGE_CHAT_SUB_ATTR|data-cheese-badge-chat-sub/.test(content + css),
      "메뉴 안에 늘어놓던 하위 줄(하이라이트 모양·새 채팅 토스트)은 옆 패널로 옮겼다");
    ok(/마우스를 올리거나 › 를 누르면 옆 패널/.test(settingsHtml), "설정 설명도 옆 패널로 바꿨다");

    const { targetId } = await call("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
    await call("Emulation.setDeviceMetricsOverride", { width: 1000, height: 820, deviceScaleFactor: 1, mobile: false }, sessionId);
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
      await mouse("mousePressed", p.x, p.y, { button: "left", clickCount: 1 });
      await mouse("mouseReleased", p.x, p.y, { button: "left", clickCount: 1 });
      await sleep(120);
    };
    const flyout = () => ev(`(() => {
      const el = document.getElementById("cheese-chat-menu-flyout");
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const menu = document.getElementById("menu")?.getBoundingClientRect();
      return { kind: el.dataset.kind, side: el.dataset.side, left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top),
        menuLeft: menu && Math.round(menu.left), menuRight: menu && Math.round(menu.right),
        bg: getComputedStyle(el).backgroundColor, font: getComputedStyle(el).fontFamily,
        note: !el.querySelector(".cheese-chat-flyout-note")?.hidden,
        disabled: [...el.querySelectorAll("button")].filter((b) => b.disabled).length,
        buttons: el.querySelectorAll("button").length };
    })()`);
    const BADGE_ROW = `document.querySelector("[data-cheese-badge-chat-row]")`;
    const HL_ROW = `document.querySelector("[data-cheese-chat-hl-row]")`;
    const FLY = `document.getElementById("cheese-chat-menu-flyout")`;

    await ev(`document.open(); document.write(${JSON.stringify(PAGE(640))}); document.close(); true`);
    await ev(SETUP);
    await sleep(400);
    const rows = await ev(`[...document.getElementById("menu").children].map((r) => r.querySelector('[class*="_contents_"] > span')?.textContent + ":" + (r.querySelector('[class*="_value_"] > strong')?.textContent || "")).join("|")`);
    ok(rows === "채팅 사이즈:100%|클린봇:켜짐|채팅창 설정:|채팅 하이라이트:꺼짐|배지 채팅 모아보기:켜짐",
      `메뉴에는 기능마다 한 줄만(하위 줄 없음) ${rows}`);
    const order2 = await ev(`(() => { const box = document.createElement("div"); const t = document.getElementById("tpl").cloneNode(true); t.id = "tpl2"; box.append(t);
      window.__m.placeChatLayoutMenuRow(box, t); window.__m.placeBadgeChatMenuRows(box, t);
      return [...box.children].map((r) => r.querySelector('[class*="_contents_"] > span')?.textContent).join("|"); })()`);
    ok(order2 === "채팅 사이즈|채팅창 설정|배지 채팅 모아보기", `하이라이트 줄이 없어도 배지 줄은 '채팅창 설정' 아래로 들어간다 ${order2}`);
    ok(await ev(`Boolean(${BADGE_ROW}.querySelector(".cheese-chat-flyout-chevron svg")) && ${BADGE_ROW}.querySelector('[role="switch"]').getAttribute("aria-haspopup") === "true"`),
      "우리 줄 값 옆에 › 를 단다");

    // 1) 배지 줄에 올리면 메뉴 왼쪽(채팅창이 오른쪽)에 연다. 치지직 메뉴의 바탕·글꼴을 따른다.
    const rowAt = await center(BADGE_ROW);
    await mouse("mouseMoved", rowAt.x, rowAt.y);
    await sleep(150);
    let f = await flyout();
    ok(f?.kind === "badge" && f.side === "left" && f.right <= f.menuLeft && f.menuLeft - f.right <= 8,
      `채팅창이 오른쪽이면 메뉴 왼쪽에 바로 붙여 연다 ${JSON.stringify(f)}`);
    ok(f?.bg === "rgb(37, 39, 43)" && /Arial/.test(f.font), `치지직 메뉴의 바탕색·글꼴을 따른다 ${JSON.stringify({ bg: f?.bg, font: f?.font })}`);
    // 토스트가 꺼져 있으면 '토스트 모양', 배지 알림 버튼을 숨겼으면 '알림 버튼 간단히 표시'만 잠근다.
    const locked = await ev(`[...${FLY}.querySelectorAll(".cheese-chat-flyout-row")].filter((r) => r.matches(":disabled, .is-disabled")).map((r) => r.textContent.replace(/\\s+/g, "")).join("|")`);
    ok(f && !f.note && f.disabled === 3 && locked === "토스트모양한줄블록|알림버튼간단히표시",
      `모아보기가 켜져 있으면 딸린 항목 말고는 모두 바꿀 수 있다 ${locked}`);
    // 보기 위치 고르기 칸은 패널 폭을 가득 채운다(이름은 위 줄).
    const wide = await ev(`(() => { const row = ${FLY}.querySelector(".cheese-chat-flyout-choice.is-wide"); const seg = row?.querySelector(".cheese-chat-flyout-seg");
      const r = row.getBoundingClientRect(); const g = seg.getBoundingClientRect(); const cs = getComputedStyle(row);
      return { label: row.querySelector(".cheese-chat-flyout-label").textContent, inner: Math.round(r.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)), seg: Math.round(g.width),
        widths: [...seg.querySelectorAll("button")].map((b) => Math.round(b.getBoundingClientRect().width)) }; })()`);
    ok(wide.label === "보기 위치" && Math.abs(wide.inner - wide.seg) <= 1 && Math.max(...wide.widths) - Math.min(...wide.widths) <= 1,
      `보기 위치 고르기 칸은 패널 폭을 가득 채우고 세 칸 폭이 같다 ${JSON.stringify(wide)}`);

    // 2) 줄에서 패널로 옮기는 동안(다른 곳을 잠깐 지나도) 닫히지 않는다.
    const flyAt = await center(FLY);
    await mouse("mouseMoved", (rowAt.x + flyAt.x) / 2, rowAt.y + 30);
    await mouse("mouseMoved", flyAt.x, flyAt.y);
    await sleep(350);
    f = await flyout();
    ok(f?.kind === "badge", "줄에서 패널로 옮기는 동안 닫히지 않는다");

    // 3) 배지 알림 버튼을 숨겨 두었어도 '위 패널'을 누르면 모아보기가 바로 위 패널로 붙는다. 메뉴는 닫히지 않는다.
    ok(await ev(`document.querySelector(".cheese-mv-badge-chat-trigger")?.hidden === true`), "배지 알림 버튼을 숨겨 두었다");
    await click(`${FLY}.querySelector('.cheese-chat-flyout-seg [data-value="top"]')`);
    await sleep(400);
    let st = await ev(`(() => { const pop = document.querySelector(".cheese-mv-badge-chat-popover");
      return { docked: pop?.classList.contains("cheese-mv-badge-chat-docked"), hidden: pop?.hidden, h: Math.round(pop?.getBoundingClientRect().height || 0),
        saved: window.__store.cheeseBadgeChatPanel, closed: window.__menuClosed,
        pressed: document.querySelector('#cheese-chat-menu-flyout .cheese-chat-flyout-seg [aria-checked="true"]')?.dataset.value }; })()`);
    ok(st.docked && !st.hidden && st.h > 100 && st.saved?.docked === true && st.saved.position === "top" && st.pressed === "top",
      `배지 알림 버튼 없이도 위 패널로 바로 붙고 펼친다 ${JSON.stringify(st)}`);
    ok(st.closed === 0, "옆 패널을 눌러도 치지직 메뉴가 닫히지 않는다");
    await click(`${FLY}.querySelector('.cheese-chat-flyout-seg [data-value="bottom"]')`);
    await sleep(400);
    st = await ev(`({ saved: window.__store.cheeseBadgeChatPanel, order: [...document.querySelector("#aside-chatting").children].map((c) => c.className.split(" ")[0]).join() })`);
    ok(st.saved?.position === "bottom" && /_container_list,cheese-mv-badge-chat-popover/.test(st.order), `'아래 패널'은 목록 아래로 옮긴다 ${JSON.stringify(st)}`);

    // 4) 보기 방식·새 채팅 토스트·별도 창
    await click(`${FLY}.querySelectorAll('.cheese-chat-flyout-seg')[1].querySelector('[data-value="block"]')`);
    await sleep(200);
    st = await ev(`({ style: window.__store.cheeseMultiviewBadgeChatDisplayStyle, block: document.querySelector(".cheese-mv-badge-chat-list")?.classList.contains("is-block") })`);
    ok(st.style === "block" && st.block, `보기 방식 '블록'을 저장하고 모아보기에 바로 적용한다 ${JSON.stringify(st)}`);
    const toastSwitch = `[...${FLY}.querySelectorAll(".cheese-chat-flyout-switch")].find((b) => /새 채팅 토스트/.test(b.textContent))`;
    await click(toastSwitch);
    st = await ev(`({ saved: window.__store.cheeseBadgeChatToast, aria: ${toastSwitch}.getAttribute("aria-checked") })`);
    ok(st.saved === true && st.aria === "true", `새 채팅 토스트 스위치 ${JSON.stringify(st)}`);
    // 토스트를 켜면 '토스트 모양'이 풀리고, 고르면 저장한다.
    const toastStyleSeg = `[...${FLY}.querySelectorAll(".cheese-chat-flyout-choice")].find((r) => /토스트 모양/.test(r.textContent))`;
    await click(`${toastStyleSeg}.querySelector('[data-value="block"]')`);
    st = await ev(`({ saved: window.__store.cheeseBadgeChatToastStyle, sub: ${toastStyleSeg}.classList.contains("is-sub"), on: ${toastStyleSeg}.querySelector('[aria-checked="true"]')?.dataset.value })`);
    ok(st.saved === "block" && st.sub && st.on === "block", `토스트 모양 '블록'을 저장한다 ${JSON.stringify(st)}`);
    // 배지 알림 버튼 표시: 저장은 숨김 키에 반대로. 켜면 알림 버튼이 바로 보이고 '간단히 표시'가 풀린다.
    const pillSwitch = `[...${FLY}.querySelectorAll(".cheese-chat-flyout-switch")].find((b) => /배지 알림 버튼 표시/.test(b.textContent))`;
    ok(await ev(`${pillSwitch}.getAttribute("aria-checked") === "false"`), "숨김 키가 켜져 있으면 '배지 알림 버튼 표시'는 꺼짐");
    await click(pillSwitch);
    await sleep(200);
    st = await ev(`({ hidden: window.__store.cheeseMultiviewBadgeChatHidePillButton, aria: ${pillSwitch}.getAttribute("aria-checked"),
      trigger: document.querySelector(".cheese-mv-badge-chat-trigger")?.hidden,
      compact: [...${FLY}.querySelectorAll(".cheese-chat-flyout-switch")].find((b) => /간단히 표시/.test(b.textContent)).disabled })`);
    ok(st.hidden === false && st.aria === "true" && st.trigger === false && st.compact === false,
      `배지 알림 버튼 표시를 켜면 숨김 키를 끄고 버튼이 바로 보인다 ${JSON.stringify(st)}`);
    const botSwitch = `[...${FLY}.querySelectorAll(".cheese-chat-flyout-switch")].find((b) => /채팅봇 빼기/.test(b.textContent))`;
    ok(await ev(`${botSwitch}.getAttribute("aria-checked") === "true"`), "채팅봇 빼기는 처음에 켜져 있다");
    await click(botSwitch);
    st = await ev(`({ saved: window.__store.cheeseBadgeChatExcludeBots, aria: ${botSwitch}.getAttribute("aria-checked") })`);
    ok(st.saved === false && st.aria === "false", `채팅봇 빼기를 끄면 저장한다 ${JSON.stringify(st)}`);
    // 모아보기 카드 배경·테두리 숨기기(설정 화면 '배지 채팅' 탭과 같은 저장값).
    for (const [label, key] of [["메시지 배경 숨기기", "cheeseMultiviewBadgeChatHidePopupBackground"], ["메시지 테두리 숨기기", "cheeseMultiviewBadgeChatHidePopupBorder"]]) {
      const sw = `[...${FLY}.querySelectorAll(".cheese-chat-flyout-switch")].find((b) => b.textContent.includes(${JSON.stringify(label)}))`;
      ok(await ev(`${sw}.getAttribute("aria-checked") === "false"`), `${label}는 처음에 꺼져 있다`);
      await click(sw);
      st = await ev(`({ saved: window.__store[${JSON.stringify(key)}], aria: ${sw}.getAttribute("aria-checked") })`);
      ok(st.saved === true && st.aria === "true", `${label}를 켜면 저장한다 ${JSON.stringify(st)}`);
    }
    ok(await ev(`[...${FLY}.querySelectorAll(".cheese-chat-flyout-action")].some((b) => /별도 창/.test(b.textContent) && !b.hidden)`),
      "라이브에서는 '별도 창으로 열기'도 있다");

    // 5) 벗어나면 잠깐 뒤 닫힌다
    await mouse("mouseMoved", 100, 700);
    await sleep(60);
    const stillOpen = Boolean(await flyout());
    await sleep(300);
    ok(stillOpen && !(await flyout()), "패널·줄에서 벗어나면 잠깐(0.18초) 뒤 닫힌다");

    // 6) 하이라이트 줄: 꺼져 있으면 안내와 함께 잠그고, 켜면 모양·대상을 바꾼다
    const hlAt = await center(HL_ROW);
    await mouse("mouseMoved", hlAt.x, hlAt.y);
    await sleep(150);
    f = await flyout();
    ok(f?.kind === "highlight" && f.note && f.disabled === f.buttons, `하이라이트가 꺼져 있으면 안내를 띄우고 항목을 잠근다 ${JSON.stringify(f)}`);
    await mouse("mousePressed", hlAt.x - 60, hlAt.y, { button: "left", clickCount: 1 });
    await mouse("mouseReleased", hlAt.x - 60, hlAt.y, { button: "left", clickCount: 1 });
    await sleep(150);
    f = await flyout();
    ok(f?.kind === "highlight" && !f.note && await ev(`window.__m.hl().enabled === true`) &&
      await ev(`${HL_ROW}.querySelector('[class*="_value_"] > strong').textContent === "켜짐"`),
      `줄을 누르면 지금처럼 켜고, 열린 패널도 바로 풀린다 ${JSON.stringify(f)}`);
    await click(`[...${FLY}.querySelectorAll(".cheese-chat-flyout-switch")].find((b) => /왼쪽 막대/.test(b.textContent))`);
    await click(`${FLY}.querySelector('.cheese-chat-flyout-chips [data-value="manager"]')`);
    st = await ev(`({ cfg: window.__m.hl(), blinkDisabled: [...${FLY}.querySelectorAll(".cheese-chat-flyout-switch")].find((b) => /점 깜빡임/.test(b.textContent)).disabled })`);
    ok(st.cfg.bar === true && st.cfg.roles.manager === false && st.cfg.roles.streamer === true && st.blinkDisabled,
      `모양(왼쪽 막대)·대상(매니저 빼기)을 바꾸고, 역할색 점이 꺼져 있으면 점 깜빡임은 잠근다 ${JSON.stringify(st)}`);

    // 7) › 를 누르면 켜고 끄기 없이 패널만 연다
    await mouse("mouseMoved", 100, 700);
    await sleep(300);
    await click(`${BADGE_ROW}.querySelector(".cheese-chat-flyout-chevron")`);
    f = await flyout();
    ok(f?.kind === "badge" && await ev(`window.__m.badgeChatState.live === true`), "› 를 누르면 켜고 끄기 없이 패널만 연다");

    // 7-0) '채팅창 설정': 패널만 여는 줄. 채팅 시간 표시·왼쪽 배치·너비 조절을 설정 화면과 같은 곳에 저장한다.
    const LAYOUT_ROW = `document.querySelector("[data-cheese-chat-layout-row]")`;
    await mouse("mouseMoved", 100, 700);
    await sleep(300);
    const layoutAt = await center(LAYOUT_ROW);
    await mouse("mouseMoved", layoutAt.x, layoutAt.y);
    await sleep(150);
    f = await flyout();
    const layoutSwitches = await ev(`[...${FLY}.querySelectorAll(".cheese-chat-flyout-switch")].map((b) => b.textContent.trim() + ":" + b.getAttribute("aria-checked")).join("|")`);
    ok(f?.kind === "layout" && layoutSwitches === "채팅 시간 표시:false|채팅창 왼쪽 배치:true|채팅창 너비 조절:false" &&
      await ev(`${LAYOUT_ROW}.querySelector('[role="button"]').getAttribute("aria-haspopup") === "true" && !${LAYOUT_ROW}.querySelector('[class*="_value_"] > strong')`),
      `'채팅창 설정' 줄에 올리면 세 스위치 패널이 열린다(줄에는 켜짐/꺼짐이 없다) ${layoutSwitches}`);
    await click(`[...${FLY}.querySelectorAll(".cheese-chat-flyout-switch")].find((b) => /채팅 시간 표시/.test(b.textContent))`);
    await sleep(150);
    st = await ev(`({ hidden: window.__store.cheeseFeatureHidden, userSet: window.__store.cheeseFeatureUserSet, flag: window.__m.featureFlags.chatShowTime,
      aria: [...${FLY}.querySelectorAll(".cheese-chat-flyout-switch")].find((b) => /채팅 시간 표시/.test(b.textContent)).getAttribute("aria-checked") })`);
    ok(st.hidden?.chatShowTime === true && st.userSet?.chatShowTime === true && st.flag === true && st.aria === "true",
      `채팅 시간 표시를 켜면 기능 스위치(cheeseFeatureHidden)와 직접 바꾼 기록에 저장한다 ${JSON.stringify(st)}`);
    await ev(`window.__moaWidth = true; true`);
    await click(`[...${FLY}.querySelectorAll(".cheese-chat-flyout-switch")].find((b) => /채팅 시간 표시/.test(b.textContent))`);
    ok(await ev(`[...${FLY}.querySelectorAll(".cheese-chat-flyout-switch")].find((b) => /너비 조절/.test(b.textContent)).disabled`),
      "배지 모아 챗이 너비 조절을 맡고 있으면 그 스위치는 잠근다");
    await ev(`window.__moaWidth = false; true`);
    await mouse("mouseMoved", 100, 700);
    await sleep(300);
    await click(`${BADGE_ROW}.querySelector(".cheese-chat-flyout-chevron")`);

    // 7-1) '모아보기 열기': 배지 알림 버튼을 꺼 두어도 팝업을 연다(메뉴 패널은 닫는다).
    await ev(`window.__store.cheeseMultiviewBadgeChatHidePillButton = true; true`);
    const openAction = `[...${FLY}.querySelectorAll(".cheese-chat-flyout-action")].find((b) => /모아보기 열기/.test(b.textContent))`;
    ok(await ev(`Boolean(${openAction}) && !${openAction}.hidden && !${openAction}.disabled && ${FLY}.querySelector(".cheese-chat-flyout-action") === ${openAction}`),
      "배지 패널 맨 위에 '모아보기 열기'가 있다");
    await click(openAction);
    await sleep(250);
    st = await ev(`({ open: document.querySelector(".cheese-mv-badge-chat-trigger")?.getAttribute("aria-expanded"),
      shown: !document.querySelector(".cheese-mv-badge-chat-popover")?.hidden, flyout: Boolean(document.querySelector(".cheese-chat-flyout")) })`);
    ok(st.open === "true" && st.shown && !st.flyout, `'모아보기 열기'를 누르면 팝업이 열리고 메뉴 패널은 닫힌다 ${JSON.stringify(st)}`);
    await ev(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); true`);
    await sleep(250);

    // 8) 키보드: → 로 열고 첫 항목으로, Esc 로 닫고 줄로
    await mouse("mouseMoved", 100, 700);
    await sleep(300);
    await ev(`(() => { const item = ${BADGE_ROW}.querySelector('[role="switch"]'); item.focus();
      item.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })); return true; })()`);
    st = await ev(`({ open: Boolean(${FLY}), focusIn: Boolean(${FLY}?.contains(document.activeElement)) })`);
    ok(st.open && st.focusIn, `→ 로 열고 패널 첫 항목에 초점 ${JSON.stringify(st)}`);
    await ev(`document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); true`);
    st = await ev(`({ open: Boolean(${FLY}), back: ${BADGE_ROW}.contains(document.activeElement) })`);
    ok(!st.open && st.back, `Esc 로 닫고 줄로 돌아온다 ${JSON.stringify(st)}`);

    // 9) 치지직 메뉴가 닫히면 패널도 닫는다
    const at = await center(BADGE_ROW);
    await mouse("mouseMoved", at.x, at.y);
    await sleep(150);
    await ev(`document.getElementById("menu").remove(); true`);
    await sleep(300);
    ok(!(await flyout()), "치지직 메뉴가 닫히면 옆 패널도 닫는다");
    if (process.env.CHEESE_SHOT) {
      await ev(`window.__dispose(); true`);
    }

    // 10) 채팅창이 왼쪽이면 메뉴 오른쪽에 연다
    await ev(`window.__dispose?.(); document.open(); document.write(${JSON.stringify(PAGE(0))}); document.close(); true`);
    await ev(SETUP);
    await sleep(300);
    const leftRow = await center(BADGE_ROW);
    await mouse("mouseMoved", leftRow.x, leftRow.y);
    await sleep(150);
    f = await flyout();
    ok(f?.side === "right" && f.left >= f.menuRight && f.left - f.menuRight <= 8, `채팅창이 왼쪽이면 메뉴 오른쪽에 연다 ${JSON.stringify(f)}`);
    if (process.env.CHEESE_SHOT) {
      const shot = await call("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: 700, height: 330, scale: 2 } }, sessionId);
      writeFileSync(process.env.CHEESE_SHOT, Buffer.from(shot.data, "base64"));
    }
    // 11) 좁은 창(멀티뷰 채팅 칸처럼 메뉴 양옆에 자리가 없음): 올리기로는 열지 않고, › 로 메뉴 위를 덮어 열며 '‹' 로 돌아간다.
    await ev(`window.__dispose?.(); true`);
    await call("Emulation.setDeviceMetricsOverride", { width: 380, height: 700, deviceScaleFactor: 1, mobile: false }, sessionId);
    await ev(`document.open(); document.write(${JSON.stringify(PAGE(20))}); document.close(); true`);
    await ev(SETUP);
    await sleep(300);
    const narrowRow = await center(BADGE_ROW);
    await mouse("mouseMoved", narrowRow.x, narrowRow.y);
    await sleep(200);
    ok(!(await flyout()), "좁은 창에서는 줄에 올리기만으로 열지 않는다(메뉴를 덮으므로)");
    // 줄을 누르면 켜고 끄지 않고 덮는 패널을 연다.
    const liveBefore = await ev(`window.__store.cheeseBadgeChatLive`);
    await click(`${BADGE_ROW}.querySelector('[role="switch"] [class*="_contents_"]')`);
    await sleep(200);
    ok(Boolean(await flyout()) && (await ev(`window.__store.cheeseBadgeChatLive`)) === liveBefore,
      "좁은 창에서 줄을 누르면 기능을 끄지 않고 패널을 연다");
    // 머리줄 스위치로 켜고 끈다.
    const power = `${FLY}.querySelector(".cheese-chat-flyout-head .cheese-chat-flyout-power")`;
    ok(await ev(`${power}?.getAttribute("aria-checked") === "true"`), "패널 머리줄 스위치는 지금 켜짐 상태를 보여 준다");
    await click(power);
    let powered = await ev(`({ saved: window.__store.cheeseBadgeChatLive, aria: ${power}.getAttribute("aria-checked"), note: !${FLY}.querySelector(".cheese-chat-flyout-note").hidden,
      row: ${BADGE_ROW}.querySelector('[class*="_value_"] strong').textContent })`);
    ok(powered.saved === false && powered.aria === "false" && powered.note && powered.row === "꺼짐",
      `머리줄 스위치로 끄면 저장하고, 패널 항목을 잠그며, 메뉴 줄 값도 바뀐다 ${JSON.stringify(powered)}`);
    await click(power);
    powered = await ev(`({ saved: window.__store.cheeseBadgeChatLive, aria: ${power}.getAttribute("aria-checked") })`);
    ok(powered.saved === true && powered.aria === "true", "다시 켠다");
    const coverInfo = await ev(`(() => { const f = ${FLY}; if (!f) return null; const r = f.getBoundingClientRect(); const m = document.getElementById("menu").getBoundingClientRect();
      return { mode: f.dataset.mode, back: f.querySelector(".cheese-chat-flyout-back")?.textContent, inView: r.left >= 0 && r.right <= innerWidth,
        coversMenu: r.left <= m.left + 1 && r.right >= m.right - 1, overlap: (() => { const rows = [...f.querySelectorAll(".cheese-chat-flyout-row")].map((e) => e.getBoundingClientRect());
          return rows.some((a, i) => i && a.top < rows[i - 1].bottom - 1); })() }; })()`);
    ok(coverInfo?.mode === "cover" && coverInfo.back === "배지 채팅 모아보기" && coverInfo.inView && coverInfo.coversMenu && !coverInfo.overlap,
      `› 를 누르면 메뉴 위를 덮어 열고, 줄이 겹치지 않는다 ${JSON.stringify(coverInfo)}`);
    await mouse("mouseMoved", 5, 690);
    await sleep(300);
    ok(Boolean(await flyout()), "덮는 패널은 마우스가 벗어나도 닫지 않는다");
    await click(`${FLY}.querySelector(".cheese-chat-flyout-back")`);
    await sleep(150);
    ok(!(await flyout()) && await ev(`document.activeElement === ${BADGE_ROW}.querySelector('[role="switch"]')`),
      "'‹ 배지 채팅 모아보기' 를 누르면 닫고 메뉴 줄로 돌아간다");
    await ev(`window.__dispose(); true`);
  } catch (error) {
    console.error(error);
    failed += 1;
  } finally {
    await new Promise((resolve) => {
      chrome.once("exit", resolve);
      chrome.kill();
    });
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
  if (failed) {
    console.log(`FAIL ${failed}`);
    process.exit(1);
  }
  console.log("전부 통과");
})();

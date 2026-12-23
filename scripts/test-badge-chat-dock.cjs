// 배지 채팅 모아보기: 라이브·다시보기 본 페이지와 채팅창 패널(위·아래)·새 채팅 토스트.
// - 모아보기 팝업을 '패널로 고정'하면 채팅창 세로 줄 안(채팅 목록 위·아래)에 붙어 채팅 목록이 줄어든다.
// - 가장자리 손잡이로 높이를 바꾸고(위 패널은 아래 가장자리, 아래 패널은 위 가장자리), 알림 버튼으로 접고 편다.
// - 채팅창이 낮으면(420px 미만, 멀티뷰 좁은 칸) 패널·토스트 없이 팝업만 쓴다.
// - 다시보기는 재생하며 지나간 배지 채팅만 모은다(되감으면 그 뒤 채팅을 빼고, 다시 그려진 같은 채팅은 한 번만).
// 가짜 치지직 채팅창(머리줄 h2 → 목록(_list_bottom_) → 입력창)을 헤드리스 Chrome 에 그려 실제 배치로 잰다.
// 닉네임은 지어낸 값이다.
"use strict";
const { spawn } = require("node:child_process");
const { mkdtempSync, rmSync, readFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");

const root = join(__dirname, "..");
const SRC = readFileSync(join(root, "src/multiviewBadgeChat.js"), "utf8");
const settingsJs = readFileSync(join(root, "src/settings.js"), "utf8");
const settingsHtml = readFileSync(join(root, "settings.html"), "utf8");
const watchJs = readFileSync(join(root, "src/multiviewWatch.js"), "utf8");

const PAGE = `<!doctype html><html class="theme_dark"><head><style>
  body { margin:0; background:#141517; color:#fff; font:13px sans-serif; }
  /* content.css 의 어두운 화면 대비 변수(말풍선 색). */
  :root { --cheese-platter-surface-neutral-base:#2e3033; --cheese-platter-content-neutral-cool-stronger:#dfe2ea; }
  aside { display:flex; flex-direction:column; width:340px; position:relative; }
  .h { height:44px; position:relative; display:flex; justify-content:center; align-items:center; }
  .h h2 { margin:0; font-size:15px; }
  .h ._buttons_x { display:flex; }
  ._container_list { flex:1 1 auto; min-height:0; overflow:hidden; }
  ._wrapper_list { height:100%; display:flex; flex-direction:column-reverse; overflow:auto; }
  ._area_input { height:100px; flex:none; }
  video { display:none; }
</style></head><body>
<aside id="aside-chatting" style="height:800px">
  <div class="h"><h2>채팅</h2></div>
  <div class="_container_list"><div class="_wrapper_list"><div class="_list_bottom_x"></div></div></div>
  <div class="_area_input"></div>
</aside>
<aside id="vod-aside" style="height:600px;display:none"><div class="_container_vod" style="display:flex;flex-direction:column;height:100%">
  <div class="h" style="justify-content:space-between"><h2>라이브 채팅 다시보기</h2><div class="_buttons_x"><button>더보기</button></div></div>
  <div class="_content_vod" style="flex:1 1 auto;min-height:0"><div class="_list_vod" style="height:100%;display:flex;flex-direction:column-reverse;overflow:auto"><div class="_list_bottom_v"></div></div></div>
</div></aside>
<video></video>
</body></html>`;

// 채팅 줄(치지직 모양을 줄인 것). manager 면 매니저 배지 그림을 단다.
const ROW_FN = `(list, nick, text, role) => {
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
  name.textContent = nick;
  btn.append(name);
  const body = document.createElement("span");
  body.className = "_text_x";
  body.textContent = text;
  msg.append(btn, body);
  item.append(msg);
  list.insertBefore(item, list.firstChild.nextSibling);
}`;

const dir = mkdtempSync(join(tmpdir(), "cheese-badge-dock-"));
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
    // 설정·표식(정적 검사)
    ok(["cheeseBadgeChatLive", "cheeseBadgeChatVod", "cheeseBadgeChatToast", "cheeseBadgeChatPanel", "cheeseMultiviewBadgeChatPanel"]
      .every((key) => settingsJs.includes(`"${key}",`)), "새 설정 키를 내보내기·불러오기·백업 목록에 넣었다");
    ok(/key === "cheeseBadgeChatPanel" \|\| key === "cheeseMultiviewBadgeChatPanel"/.test(settingsJs), "패널 저장값을 불러올 때 모양을 검사한다");
    ok(['data-badge-chat-live', 'data-badge-chat-vod', 'data-badge-chat-toast'].every((attr) =>
      settingsJs.includes(`[${attr}]`) && settingsHtml.includes(attr)), "설정 화면 스위치(라이브·다시보기·토스트)");
    ok(/\["\[data-badge-chat-live\]", "cheeseBadgeChatLive", false\]/.test(settingsJs) &&
      /\["\[data-badge-chat-toast\]", "cheeseBadgeChatToast", false\]/.test(settingsJs) &&
      /toast: false, \/\/ 새 배지 채팅 토스트/.test(SRC) && /badgeSettings\.toast = values\[TOAST_STORAGE_KEY\] === true;/.test(SRC),
      "라이브·다시보기·새 채팅 토스트는 기본 끔");
    ok(/data-tab="badgeChat"/.test(settingsHtml) && /data-panel="badgeChat"\s+aria-label="배지 채팅 모아보기"/.test(settingsHtml) &&
      /data-panel="badgeChat"\s+aria-label="모아보기 팝업·패널"/.test(settingsHtml), "배지 채팅 설정은 채팅 탭 아래 '배지 채팅' 탭(멀티뷰와 함께 씀)");
    ok(/BADGE_CHAT_API\.createBadgeDock\(/.test(watchJs) && /BADGE_CHAT_API\.createBadgeToast\(/.test(watchJs),
      "멀티뷰 다시보기도 같은 패널·토스트 코드를 쓴다");
    ok(SRC.includes('const BADGE_MOA_MARK_ATTR = "data-chzzk-badge-moa";') &&
      /const want = kind && \(kind === "window" \|\| enabled\[kind\]\) && !badgeMoaPresent\(\) \? kind : "";/.test(SRC),
      "본 페이지도 배지 모아 챗 표식이 있으면 켜지 않는다");

    const contentJs = readFileSync(join(root, "src/content.js"), "utf8");
    ok(/function placeBadgeChatMenuRows\(popup, template\)/.test(contentJs) &&
      /placeBadgeChatMenuRows\(popup, row\);/.test(contentJs) && /placeBadgeChatMenuRows\(popup, template\);/.test(contentJs),
      "채팅 더보기 메뉴(라이브·채팅 팝업)에 배지 채팅 줄을 넣는다");
    ok(/kind === "vod" \? "cheeseBadgeChatVod" : kind === "multiview" \? MULTIVIEW_BADGE_CHAT_KEY : "cheeseBadgeChatLive",/.test(contentJs) &&
      /if \(IS_MULTIVIEW_CHAT_FRAME\) return "multiview";/.test(contentJs),
      "메뉴 줄은 지금 화면(라이브·다시보기·멀티뷰 채팅 칸)의 스위치를 바꾼다");
    ok(/!chatHlCoachLoaded \|\| !chatHlCoachSeen \|\| document\.getElementById\(CHAT_HL_COACH_ID\)/.test(contentJs) &&
      /ensureBadgeChatCoach\(\); \/\/ 배지 채팅 모아보기 안내/.test(contentJs) && !settingsJs.includes("cheeseBadgeChatCoachSeen\","),
      "코치마크는 하이라이트 안내를 본 뒤에 한 번만, 확인 기록은 백업에 넣지 않는다");
    ok(/kind === "window" \|\| enabled\[kind\]/.test(SRC) && /cheeseBadgeOnly=1/.test(SRC) && /html\.cheese-badge-window/.test(SRC),
      "별도 창(/live/<id>/chat?cheeseBadgeOnly=1)은 스위치와 상관없이 모아보기만 창 가득");
    ok(SRC.includes('popoverList.setAttribute("role", "feed");') && !/popoverList\.setAttribute\("role", "log"\)/.test(SRC) &&
      /id="mvVodBadgeChatList" role="feed"/.test(readFileSync(join(root, "multiviewWatch.html"), "utf8")),
      "모아보기 목록은 role=log 를 쓰지 않는다(위 패널일 때 채팅 시간·기기 아이콘이 치지직 채팅 대신 이 목록을 잡았다)");
    ok(/popoverTrigger\.style\.fontFamily = win\.getComputedStyle\(heading\)\.fontFamily;/.test(SRC),
      "알림 버튼 글꼴은 채팅창 제목(h2) 글꼴");
    ok(/\.cheese-mv-badge-chat-vod-head > h2 \{ flex-shrink:0 !important; white-space:nowrap !important;\}/.test(SRC),
      "다시보기 제목은 알림 버튼에 밀려 줄바꿈하지 않는다");
    ok(!/@container|container-type/.test(SRC) && /headFitter = createHeadFitter\(\{ win, head: header \}\);/.test(SRC) &&
      /createHeadFitter\?\.\(\{ win: window, head: vodBadgeChatHeader \}\)/.test(readFileSync(join(root, "src/multiviewWatch.js"), "utf8")),
      "머리줄은 정해 둔 폭이 아니라 실제로 넘칠 때만 줄인다(머리줄을 자르지 않아 고정 메뉴가 보인다)");
    ok(/function openPopover\(\{ fromToast = false \} = \{\}\) \{\n(?:\s*\/\/[^\n]*\n|\s*if \(!popover[^\n]*\n)*\s*dock\?\.refresh\(\);\n\s*if \(dock\?\.isDocked\(\)\)/.test(SRC),
      "팝업을 열 때 패널로 쓸 수 있는지 다시 잰다(처음 잰 '쓸 수 없음'으로 굳어 '패널로 고정' 단추가 숨지 않게)");
    const { targetId } = await call("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
    await call("Emulation.setDeviceMetricsOverride", { width: 900, height: 900, deviceScaleFactor: 1, mobile: false }, sessionId);
    const ev = async (expression) => {
      const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId);
      if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails).slice(0, 800));
      return r.result.value;
    };
    await ev(`document.open(); document.write(${JSON.stringify(PAGE)}); document.close(); true`);
    // 가짜 chrome.storage(저장 기록) 위에 모듈을 싣는다. 출처가 치지직이 아니라 자동 실행 부분은 돌지 않는다.
    await ev(`(() => {
      window.__store = { cheeseBadgeChatToast: true };
      window.__saves = [];
      window.__localListeners = new Set();
      window.__fire = (obj) => { const changes = {}; for (const k of Object.keys(obj)) changes[k] = { newValue: obj[k] }; window.__localListeners.forEach((fn) => fn(changes)); };
      window.__otherTab = (obj) => { Object.assign(window.__store, obj); window.__fire(obj); };
      window.chrome = { storage: {
        local: {
          get: async (keys) => { if (window.__getDelay) await new Promise((r) => setTimeout(r, window.__getDelay)); const out = {}; [].concat(keys).forEach((k) => { if (k in window.__store) out[k] = window.__store[k]; }); return out; },
          set: async (obj) => { Object.assign(window.__store, obj); window.__saves.push(JSON.parse(JSON.stringify(obj))); setTimeout(() => window.__fire(obj), 0); },
          // 실제처럼 이 탭이 쓴 값도 알림으로 돌아온다. __otherTab 은 다른 탭이 쓴 것처럼 알린다.
          onChanged: { addListener(fn) { window.__localListeners.add(fn); }, removeListener(fn) { window.__localListeners.delete(fn); } },
        },
        // 영역 공용 알림(chrome.storage.onChanged). __areaChange 로 다른 기능이 저장한 것처럼 알린다.
        onChanged: { addListener(fn) { window.__areaListeners.add(fn); }, removeListener(fn) { window.__areaListeners.delete(fn); } },
      } };
      window.__areaListeners = new Set();
      window.__areaChange = (obj) => { const changes = {}; for (const k of Object.keys(obj)) changes[k] = { newValue: obj[k] }; window.__areaListeners.forEach((fn) => fn(changes, "local")); };
      const s = document.createElement("script"); s.textContent = ${JSON.stringify(SRC)}; document.head.append(s);
      window.addRow = ${ROW_FN};
      return Boolean(window.CheeseMultiviewBadgeChat);
    })()`);
    const live = `document.querySelector("#aside-chatting")`;
    const list = `${live}.querySelector("._wrapper_list")`;
    await ev(`(() => { addRow(${list}, "지난매니저", "들어오기 전 채팅", "manager"); return true; })()`);
    await ev(`window.__dispose = CheeseMultiviewBadgeChat.createRoleHighlighter(window, { rootSelector: "aside#aside-chatting", dockStorageKey: "cheeseBadgeChatPanel" }); true`);
    await sleep(300);
    const state = () => ev(`(() => {
      const aside = ${live};
      const pop = document.querySelector(".cheese-mv-badge-chat-popover");
      const listBox = aside.querySelector("._container_list").getBoundingClientRect();
      const kids = [...aside.children].map((el) => el.classList.contains("cheese-mv-badge-chat-popover") ? "panel" : el.className.replace(/^_/, "").split(" ")[0]);
      return {
        anchor: Boolean(aside.querySelector(".h .cheese-mv-badge-chat-anchor")),
        toast: document.querySelector(".cheese-mv-badge-chat-toast")?.textContent || "",
        docked: pop?.classList.contains("cheese-mv-badge-chat-docked") || false,
        collapsed: pop?.classList.contains("is-collapsed") || false,
        hidden: pop?.hidden,
        panelH: Math.round(pop?.getBoundingClientRect().height || 0),
        listH: Math.round(listBox.height),
        kids: kids.join(","),
        rows: pop?.querySelectorAll(".cheese-mv-badge-chat-item").length || 0,
        pin: !document.querySelector(".cheese-mv-badge-chat-dock-pin")?.hidden,
        handleFirst: pop?.querySelector(".cheese-mv-badge-chat-resize") === [...pop.children].find((c) => getComputedStyle(c).order === "-1"),
      };
    })()`);
    let s = await state();
    ok(s.anchor && !s.docked && s.hidden && s.listH === 656, `처음엔 알림 버튼만(팝업 닫힘, 목록 그대로) ${JSON.stringify(s)}`);
    ok(s.toast === "", "채팅창을 붙일 때 이미 있던 배지 채팅은 토스트로 알리지 않는다");

    await ev(`(() => { addRow(${list}, "매니저도토리", "공지: 룰렛은 10시에 열려요", "manager"); addRow(${list}, "그냥시청자", "ㅋㅋ", ""); return true; })()`);
    await sleep(200);
    s = await state();
    ok(/매니저도토리/.test(s.toast) && /룰렛/.test(s.toast), `새 배지 채팅은 토스트로 알린다 ${JSON.stringify(s.toast)}`);
    await ev(`(() => { addRow(${list}, "매니저도토리", "두 번째 공지", "manager"); return true; })()`);
    await sleep(200);
    s = await state();
    ok(/두 번째 공지/.test(s.toast) && /외 1개/.test(s.toast), `떠 있는 토스트는 최신으로 바꾸고 '외 N개'를 센다 ${JSON.stringify(s.toast)}`);

    // 팝업 → 패널로 고정(위)
    await ev(`document.querySelector(".cheese-mv-badge-chat-toast").click(); true`);
    await sleep(100);
    s = await state();
    ok(!s.hidden && !s.docked && s.toast === "" && s.rows === 3, `토스트를 누르면 모아보기 팝업이 열린다 ${JSON.stringify(s)}`);
    // 팝업 머리줄: 넉넉한 폭이면 줄이지 않고, 아이콘은 오른쪽에 모인다(사이가 벌어지지 않는다).
    const headInfo = () => ev(`(() => {
      const head = document.querySelector(".cheese-mv-badge-chat-popover-head");
      const hr = head.getBoundingClientRect();
      const kids = [...head.children].filter((c) => c.getBoundingClientRect().width > 0).map((c) => c.getBoundingClientRect());
      const gaps = kids.slice(1).map((r, i) => Math.round(r.left - kids[i].right));
      return { w: Math.round(hr.width), fit: [1, 2, 3, 4].filter((i) => head.classList.contains("is-fit-" + i)).length,
        inside: kids.every((r) => r.left >= hr.left - 0.5 && r.right <= hr.right + 0.5), gaps,
        labels: [...head.querySelectorAll(".cheese-mv-badge-chat-view-mode-label")].some((l) => l.getBoundingClientRect().width > 0) };
    })()`);
    let head = await headInfo();
    ok(head.fit === 0 && head.labels && head.inside, `넉넉한 팝업 머리줄은 줄이지 않는다 ${JSON.stringify(head)}`);
    // 머리줄 아이콘 말풍선: 기본 title 대신 우리 말풍선(아이콘 위, 화면 안), 벗어나면 사라진다.
    const tipOn = await ev(`(() => {
      const btn = document.querySelector('.cheese-mv-badge-chat-popover-head .cheese-mv-badge-chat-view-mode[data-mode="block"]');
      btn.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
      return new Promise((done) => setTimeout(() => {
        const tip = document.querySelector("body > .cheese-mv-badge-chat-tip");
        const t = tip?.getBoundingClientRect();
        const b = btn.getBoundingClientRect();
        done({ text: tip?.textContent, title: btn.hasAttribute("title"), above: t ? t.bottom <= b.top : null,
          inView: t ? t.left >= 0 && t.right <= innerWidth : null, bg: tip && getComputedStyle(tip).backgroundColor, fg: tip && getComputedStyle(tip).color });
      }, 250));
    })()`);
    ok(tipOn.text === "블록보기" && !tipOn.title && tipOn.above && tipOn.inView && tipOn.bg === "rgb(46, 48, 51)" && tipOn.fg === "rgb(223, 226, 234)",
      `머리줄 아이콘에 올리면 우리 말풍선을 띄우고 기본 title 말풍선은 막는다 ${JSON.stringify(tipOn)}`);
    const tipOff = await ev(`(() => {
      const btn = document.querySelector('.cheese-mv-badge-chat-popover-head .cheese-mv-badge-chat-view-mode[data-mode="block"]');
      btn.dispatchEvent(new PointerEvent("pointerout", { bubbles: true, relatedTarget: document.body }));
      return !document.querySelector(".cheese-mv-badge-chat-tip")?.isConnected;
    })()`);
    ok(tipOff, "아이콘에서 벗어나면 말풍선을 뗀다");
    await ev(`document.querySelector(".cheese-mv-badge-chat-dock-pin").click(); true`);
    await sleep(100);
    const menuSeen = await ev(`(() => {
      const item = document.querySelector('.cheese-mv-badge-chat-dock-menu [data-position="top"]');
      const r = item.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { w: Math.round(r.width), h: Math.round(r.height), hit: hit === item };
    })()`);
    ok(menuSeen.w > 0 && menuSeen.h > 0 && menuSeen.hit, `'패널로 고정'을 누르면 위·아래 고르는 메뉴가 보인다 ${JSON.stringify(menuSeen)}`);
    await ev(`document.querySelector('.cheese-mv-badge-chat-dock-menu [data-position="top"]').click(); true`);
    await sleep(400);
    s = await state();
    ok(s.docked && s.kids === "h,panel,container_list,area_input" && s.panelH === 220 && s.listH === 656 - 220,
      `위쪽 패널은 머리줄과 채팅 목록 사이에 붙고 목록이 그만큼 줄어든다 ${JSON.stringify(s)}`);
    let saved = await ev(`window.__store.cheeseBadgeChatPanel`);
    ok(saved?.docked === true && saved.position === "top", `고정 상태를 기억한다 ${JSON.stringify(saved)}`);

    // 패널 머리줄: 채팅창 폭을 줄이면 넘칠 때만 한 단계씩 줄이고, 아이콘은 오른쪽에 붙어 있다.
    const widths = {};
    for (const w of [340, 300, 260, 230, 200]) {
      await ev(`document.querySelector("#aside-chatting").style.width = "${w}px"; true`);
      await sleep(150);
      head = await headInfo();
      widths[w] = head.fit;
      ok(head.inside && head.gaps.slice(1).every((g) => g <= 6), `채팅창 ${w}px: 머리줄 칸이 넘치지 않고 오른쪽 아이콘 사이가 벌어지지 않는다 ${JSON.stringify(head)}`);
    }
    ok(widths[340] <= widths[300] && widths[300] <= widths[260] && widths[260] <= widths[230] && widths[230] <= widths[200] && widths[200] > widths[340], `폭이 좁아질수록 한 단계씩 줄인다 ${JSON.stringify(widths)}`);
    await ev(`document.querySelector("#aside-chatting").style.width = "340px"; true`);
    await sleep(150);

    // 손잡이(위 패널: 아래 가장자리)를 키보드로 키운다 → 저장
    await ev(`(() => { const h = document.querySelector(".cheese-mv-badge-chat-docked .cheese-mv-badge-chat-resize"); h.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })); return true; })()`);
    await sleep(300);
    s = await state();
    ok(s.panelH === 244 && s.listH === 656 - 244, `위 패널 손잡이: 아래로 키운다 ${JSON.stringify(s)}`);

    // 알림 버튼으로 접고 편다
    await ev(`document.querySelector(".cheese-mv-badge-chat-trigger").click(); true`);
    await sleep(400);
    s = await state();
    ok(s.docked && s.collapsed && s.panelH === 0 && s.listH === 656, `알림 버튼을 누르면 패널이 접히고 목록이 돌아온다 ${JSON.stringify(s)}`);
    await ev(`(() => { addRow(${list}, "매니저도토리", "접힌 동안 공지", "manager"); return true; })()`);
    await sleep(200);
    s = await state();
    ok(/접힌 동안 공지/.test(s.toast), "패널이 접혀 있으면 토스트로 알린다");
    await ev(`document.querySelector(".cheese-mv-badge-chat-trigger").click(); true`);
    await sleep(400);
    s = await state();
    ok(!s.collapsed && s.panelH === 244 && s.rows === 4 && s.toast === "", `다시 누르면 펼친다(새 채팅 포함) ${JSON.stringify(s)}`);
    await ev(`(() => { addRow(${list}, "매니저도토리", "펼친 동안 공지", "manager"); return true; })()`);
    await sleep(200);
    s = await state();
    ok(s.toast === "" && s.rows === 5, "펼친 패널이 보이는 동안은 토스트를 띄우지 않고 패널에 바로 넣는다");
    // 패널로 붙어 있으면 알림 버튼이 '새 채팅 없음'에 머물지 않는다: 펼침 '모아보기 N ▴'(모은 개수·접기), 접힘 새 채팅 ▾.
    const pillState = () => ev(`(() => { const t = document.querySelector(".cheese-mv-badge-chat-trigger");
      const chev = t.querySelector(".cheese-mv-badge-chat-pill-chevron path");
      return { name: t.querySelector(".cheese-mv-badge-chat-name")?.textContent || "", count: t.querySelector(".cheese-mv-badge-chat-count").hidden ? "" : t.querySelector(".cheese-mv-badge-chat-count").textContent,
        chevron: chev ? (chev.getAttribute("d") === "m6 15 6-6 6 6" ? "up" : "down") : "", open: t.classList.contains("is-panel-open"), label: t.getAttribute("aria-label") }; })()`);
    let pillNow = await pillState();
    ok(pillNow.name === "모아보기" && pillNow.count === "5" && pillNow.chevron === "up" && pillNow.open && /패널 접기/.test(pillNow.label),
      `펼친 패널: 알림 버튼은 '배지 채팅 5 ▴' ${JSON.stringify(pillNow)}`);
    // 패널일 때 알림 버튼 툴팁은 커스텀 말풍선(브라우저 title 아님). 마우스를 올리면 뜬다.
    {
      const at = await ev(`(() => { const r = document.querySelector(".cheese-mv-badge-chat-trigger").getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
      await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: at.x, y: at.y }, sessionId);
      await sleep(350);
      const tipNow = await ev(`(() => { const t = document.querySelector(".cheese-mv-badge-chat-trigger"); const tip = document.querySelector(".cheese-mv-badge-chat-tip");
        return { title: t.getAttribute("title"), attr: t.getAttribute("data-cheese-tip"), tip: tip?.isConnected ? tip.textContent : null }; })()`);
      ok(tipNow.title === null && tipNow.tip === "배지 채팅 5개 · 패널 접기", `패널: 알림 버튼에 커스텀 말풍선 ${JSON.stringify(tipNow)}`);
      await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: 880 }, sessionId);
      await sleep(200);
    }
    await ev(`document.querySelector(".cheese-mv-badge-chat-trigger").click(); true`);
    await sleep(400);
    pillNow = await pillState();
    ok(pillNow.chevron === "down" && !pillNow.open && pillNow.name === "새 채팅 없음" && /패널 펼치기/.test(pillNow.label),
      `접은 패널: 새 채팅(없으면 '새 채팅 없음') ▾ ${JSON.stringify(pillNow)}`);
    await ev(`(() => { addRow(${list}, "매니저도토리", "접힌 동안 또 공지", "manager"); return true; })()`);
    await sleep(300);
    pillNow = await pillState();
    ok(pillNow.name === "매니저도토리" && pillNow.count === "1" && pillNow.chevron === "down", `접힌 동안 온 채팅은 지금처럼 이름·개수 ${JSON.stringify(pillNow)}`);
    await ev(`document.querySelector(".cheese-mv-badge-chat-trigger").click(); true`);
    await sleep(400);

    // 목록 이동 버튼('맨 위로'·'최신 채팅으로'): 직접 스크롤할 때만 잠깐 보이고 사라지며, 자리 근처에 마우스를 가져가면
    // 다시 보인다. 새 채팅이 붙어 목록이 저절로 내려갈 때는 띄우지 않는다.
    {
      const fab = () => ev(`(() => { const pop = document.querySelector(".cheese-mv-badge-chat-docked"); const list = pop.querySelector(".cheese-mv-badge-chat-list");
        const l = list.getBoundingClientRect(); const out = { scroll: Math.round(list.scrollTop), max: Math.round(list.scrollHeight - list.clientHeight),
          list: { x: Math.round(l.left + l.width / 2), y: Math.round(l.top + l.height / 2) } };
        for (const dir of ["top", "bottom"]) { const b = pop.querySelector(".cheese-mv-badge-chat-to-" + dir); const r = b.getBoundingClientRect();
          out[dir] = { shown: b.classList.contains("is-visible"), inside: r.top >= l.top && r.bottom <= l.bottom && r.right <= l.right,
            x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; }
        return out; })()`);
      const move = (x, y) => call("Input.dispatchMouseEvent", { type: "mouseMoved", x, y }, sessionId);
      const click = async (x, y) => {
        await call("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 }, sessionId);
        await call("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 }, sessionId);
      };
      let f = await fab();
      ok(!f.top.shown && !f.bottom.shown, `처음에는 이동 버튼을 숨긴다 ${JSON.stringify(f)}`);
      await ev(`(() => { for (let i = 0; i < 24; i++) addRow(${list}, "매니저도토리", "스크롤용 공지 " + i, "manager"); return true; })()`);
      await sleep(500);
      f = await fab();
      ok(f.scroll > 0 && f.scroll >= f.max - 2 && !f.top.shown && !f.bottom.shown,
        `새 채팅으로 목록이 저절로 내려가면 버튼을 띄우지 않는다 ${JSON.stringify(f)}`);
      // 맨 위로 자리 근처에 마우스 → 보인다(자리는 '최신 채팅으로' 자리 바로 위).
      await move(f.top.x - 30, f.top.y + 20);
      await sleep(250);
      f = await fab();
      ok(f.top.shown && f.top.inside && !f.bottom.shown, `'맨 위로' 자리 근처에 마우스를 가져가면 보인다 ${JSON.stringify(f)}`);
      await move(f.list.x - 120, f.list.y);
      await sleep(250);
      f = await fab();
      ok(!f.top.shown, `멀어지면 다시 숨는다 ${JSON.stringify(f)}`);
      // 휠로 조금 올리면 '최신 채팅으로'가 잠깐 보였다가 사라진다.
      await call("Input.dispatchMouseEvent", { type: "mouseWheel", x: f.list.x - 120, y: f.list.y, deltaX: 0, deltaY: -400 }, sessionId);
      await sleep(350);
      f = await fab();
      ok(f.bottom.shown && f.bottom.inside, `직접 스크롤하면 '최신 채팅으로'가 보인다 ${JSON.stringify(f)}`);
      // 두 버튼은 아래 오른쪽에 모인다: '맨 위로'가 '최신 채팅으로' 바로 위(28px + 간격 6px).
      ok(f.top.shown && f.top.x === f.bottom.x && f.bottom.y - f.top.y === 34,
        `'맨 위로'는 '최신 채팅으로' 바로 위에 있다 ${JSON.stringify(f)}`);
      await sleep(1900);
      f = await fab();
      ok(!f.bottom.shown && !f.top.shown, `스크롤을 멈추고 잠시 뒤 사라진다 ${JSON.stringify(f)}`);
      // 근처로 가서 누르면 최신(맨 아래)으로.
      await move(f.bottom.x - 20, f.bottom.y - 20);
      await sleep(250);
      f = await fab();
      ok(f.bottom.shown, `'최신 채팅으로' 자리 근처에서 다시 보인다 ${JSON.stringify(f)}`);
      // 버튼 위에 올리면 기본 title 대신 우리 말풍선. 다른 칸(라이브 채팅 등)이 스크롤돼도 닫히지 않는다.
      await move(f.bottom.x, f.bottom.y);
      await sleep(300);
      const fabTip = () => ev(`(() => { const b = document.querySelector(".cheese-mv-badge-chat-to-bottom"); const r = b.getBoundingClientRect();
        const tips = [...document.querySelectorAll(".cheese-mv-badge-chat-tip")].filter((t) => t.isConnected);
        const t = tips[0]?.getBoundingClientRect();
        return { count: tips.length, text: tips[0]?.textContent || null, title: b.hasAttribute("title"),
          above: t ? t.bottom <= r.top : null, inView: t ? t.left >= 0 && t.right <= innerWidth : null }; })()`);
      let ft = await fabTip();
      ok(ft.count === 1 && ft.text === "최신 채팅으로" && !ft.title && ft.above && ft.inView,
        `이동 버튼에 올리면 커스텀 말풍선을 띄운다 ${JSON.stringify(ft)}`);
      await ev(`(() => { const s = document.createElement("div"); s.id = "fab-tip-other-scroller";
        s.style.cssText = "position:fixed;left:0;top:0;width:40px;height:40px;overflow:auto"; s.innerHTML = '<div style="height:400px"></div>';
        document.body.append(s); s.scrollTop = 100; return true; })()`);
      await sleep(150);
      ft = await fabTip();
      ok(ft.count === 1, `다른 칸이 스크롤돼도 말풍선을 닫지 않는다 ${JSON.stringify(ft)}`);
      await ev(`document.getElementById("fab-tip-other-scroller").remove()`);
      await click(f.bottom.x, f.bottom.y);
      await sleep(900);
      f = await fab();
      ok(f.scroll >= f.max - 2 && !f.bottom.shown, `누르면 최신 채팅(맨 아래)으로 간다 ${JSON.stringify(f)}`);
      ft = await fabTip();
      ok(ft.count === 0, `누르면 말풍선을 닫는다 ${JSON.stringify(ft)}`);
      await move(f.top.x - 20, f.top.y + 20);
      await sleep(250);
      f = await fab();
      await click(f.top.x, f.top.y);
      await sleep(900);
      f = await fab();
      ok(f.scroll === 0 && !f.top.shown, `'맨 위로'를 누르면 맨 위로 간다 ${JSON.stringify(f)}`);
      await move(5, 880);
    }

    // 채팅 팝업을 닫으면 치지직이 랭킹을 목록 앞에 다시 끼워 넣는다 → 위 패널은 랭킹 아래(목록 바로 앞)로 돌아간다.
    await ev(`(() => { const aside = ${live}; const r = document.createElement("div"); r.className = "_ranking_x"; r.style.height = "60px";
      aside.insertBefore(r, aside.querySelector("._container_list")); return true; })()`);
    await sleep(200);
    s = await state();
    ok(s.kids === "h,ranking_x,panel,container_list,area_input", `목록 앞에 다시 그려진 랭킹 아래로 위 패널을 옮긴다 ${JSON.stringify(s)}`);
    await ev(`${live}.querySelector("._ranking_x").remove(); true`);
    await sleep(200);

    // '채팅 이어보기'(content.js)의 '이전 채팅' 런처·패널도 목록 바로 앞에 붙는다(런처 → 패널 → 목록을 지킨다).
    // 위 패널은 그 묶음 앞에 서야 한다. 예전에는 둘이 '목록 바로 앞'을 서로 뺏어 패널이 흔들렸고, check 가 런처를
    // 어긋남으로 보고 refresh 를 끝없이 불러 페이지가 멈췄다(실제 치지직 팝업 채팅에서 재현).
    await sleep(1600); // 바로 앞 랭킹 시험의 순서 고치기(1.5초 안 두 번이면 포기)가 겹치지 않게
    await ev(`(() => { const aside = ${live}; const list = aside.querySelector("._container_list");
      const launcher = document.createElement("button"); launcher.className = "_history_launcher"; launcher.dataset.cheeseChatHistoryUi = "launcher";
      launcher.style.cssText = "flex:0 0 30px;margin:7px auto"; launcher.hidden = true;
      const hpanel = document.createElement("section"); hpanel.className = "_history_panel"; hpanel.dataset.cheeseChatHistoryUi = "panel";
      window.__histMoves = 0; const pop = document.querySelector(".cheese-mv-badge-chat-popover");
      // content.js attachChatHistoryInlineElements 와 같은 규칙으로 채팅창이 바뀔 때마다 다시 붙인다.
      const attach = () => { if (hpanel.nextElementSibling !== list) aside.insertBefore(hpanel, list);
        if (launcher.nextElementSibling !== hpanel) aside.insertBefore(launcher, hpanel); };
      attach();
      window.__histObs = new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n === pop) window.__histMoves++; attach(); });
      window.__histObs.observe(aside, { childList: true, subtree: true, attributes: true });
      window.__histLauncher = launcher; return true; })()`);
    await sleep(300);
    // 런처가 보였다 숨었다 해도 위 패널 자리는 그대로다.
    const panelTop = () => ev(`Math.round(document.querySelector(".cheese-mv-badge-chat-docked").getBoundingClientRect().top)`);
    const topBefore = await panelTop();
    await ev(`(window.__histLauncher.hidden = false, true)`);
    await sleep(150);
    const topShown = await panelTop();
    await ev(`(() => { for (let i = 0; i < 3; i++) addRow(${list}, "매니저도토리", "이어보기 공존 " + i, "manager"); return true; })()`);
    await sleep(300);
    s = await state();
    const histMoves = await ev(`window.__histMoves`);
    ok(s.kids === "h,panel,history_launcher,history_panel,container_list,area_input" && histMoves === 0 && topShown === topBefore,
      `'이전 채팅' 런처·패널은 목록 쪽, 위 패널은 그 앞에 서고 서로 옮기지 않는다 ${JSON.stringify({ kids: s.kids, histMoves, topBefore, topShown })}`);
    await ev(`(() => { window.__histObs.disconnect(); ${live}.querySelectorAll("[data-cheese-chat-history-ui]").forEach((n) => n.remove()); return true; })()`);
    await sleep(200);

    // 치지직이 목록 바로 앞에 요소를 계속 다시 끼우는 채팅창(실기기 기록: 0.27초마다 패널이 세 번 빠졌다 붙음).
    // 서로 자리를 뺏지 않고(패널을 거의 옮기지 않는다), 그동안 손잡이를 진짜 마우스로 끌어도 높이가 바뀌고 저장된다.
    await ev(`(() => { const aside = ${live}; const list = aside.querySelector("._container_list");
      const x = document.createElement("div"); x.className = "_churn_x"; x.style.height = "30px"; aside.insertBefore(x, list);
      window.__moves = 0; const pop = document.querySelector(".cheese-mv-badge-chat-popover");
      window.__churnObs = new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n === pop) window.__moves++; });
      window.__churnObs.observe(aside, { childList: true });
      window.__churn = setInterval(() => aside.insertBefore(x, list), 270); return true; })()`);
    await sleep(2500);
    const churnMoves = await ev(`window.__moves`);
    ok(churnMoves <= 2, `목록 앞에 요소가 계속 다시 끼워져도 패널을 거의 옮기지 않는다(2.5초에 ${churnMoves}번)`);
    const handleAt = await ev(`(() => { const r = document.querySelector(".cheese-mv-badge-chat-docked .cheese-mv-badge-chat-resize").getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
    const beforeDrag = await ev(`Math.round(document.querySelector(".cheese-mv-badge-chat-docked").getBoundingClientRect().height)`);
    const mouse = (type, x, y, extra = {}) => call("Input.dispatchMouseEvent", { type, x, y, ...extra }, sessionId);
    await mouse("mouseMoved", handleAt.x, handleAt.y);
    await mouse("mousePressed", handleAt.x, handleAt.y, { button: "left", clickCount: 1, buttons: 1 });
    for (let i = 1; i <= 6; i++) {
      await mouse("mouseMoved", handleAt.x, handleAt.y + i * 5, { button: "left", buttons: 1 });
      await sleep(60);
    }
    await mouse("mouseReleased", handleAt.x, handleAt.y + 30, { button: "left", clickCount: 1 });
    await sleep(400);
    const afterDrag = await ev(`Math.round(document.querySelector(".cheese-mv-badge-chat-docked").getBoundingClientRect().height)`);
    const savedAfterDrag = await ev(`window.__store.cheeseBadgeChatPanel.height`);
    ok(afterDrag === beforeDrag + 30 && savedAfterDrag === afterDrag, `그동안 손잡이를 끌면 높이가 바뀌고 저장된다 ${JSON.stringify({ beforeDrag, afterDrag, savedAfterDrag })}`);
    await mouse("mouseMoved", handleAt.x, handleAt.y + 90);
    await sleep(200);
    ok(await ev(`Math.round(document.querySelector(".cheese-mv-badge-chat-docked").getBoundingClientRect().height)`) === afterDrag,
      "손을 뗀 뒤에는 움직여도 높이가 그대로다");
    // 뒤 시험을 위해 끌어서 원래 높이로 되돌린다.
    const back = await ev(`(() => { const r = document.querySelector(".cheese-mv-badge-chat-docked .cheese-mv-badge-chat-resize").getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
    await mouse("mouseMoved", back.x, back.y);
    await mouse("mousePressed", back.x, back.y, { button: "left", clickCount: 1, buttons: 1 });
    await mouse("mouseMoved", back.x, back.y - 30, { button: "left", buttons: 1 });
    await mouse("mouseReleased", back.x, back.y - 30, { button: "left", clickCount: 1 });
    await sleep(300);
    await ev(`(() => { clearInterval(window.__churn); window.__churnObs.disconnect(); ${live}.querySelector("._churn_x").remove(); return true; })()`);
    await sleep(300);

    // 아래로 옮기기 → 손잡이는 위 가장자리
    await ev(`document.querySelector('.cheese-mv-badge-chat-dock-seg [data-position="bottom"]').click(); true`);
    await sleep(400);
    s = await state();
    ok(s.kids === "h,container_list,panel,area_input" && s.handleFirst, `아래쪽 패널은 목록과 입력창 사이, 손잡이는 위 가장자리 ${JSON.stringify(s)}`);
    await ev(`(() => { const h = document.querySelector(".cheese-mv-badge-chat-docked .cheese-mv-badge-chat-resize"); h.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true })); return true; })()`);
    await sleep(300);
    s = await state();
    ok(s.panelH === 268, `아래 패널 손잡이: 위로 키운다 ${JSON.stringify(s)}`);

    // 채팅창이 낮아지면 팝업만(패널·토스트 없음), 다시 높아지면 패널로 돌아온다
    await ev(`${live}.style.height = "380px"; true`);
    await sleep(300);
    s = await state();
    ok(!s.docked && s.hidden && !s.pin && s.kids === "h,container_list,area_input", `채팅창이 낮으면 패널을 떼고 '패널로 고정'도 숨긴다 ${JSON.stringify(s)}`);
    await ev(`(() => { addRow(${list}, "매니저도토리", "낮은 칸 공지", "manager"); return true; })()`);
    await sleep(200);
    s = await state();
    ok(s.toast === "", "낮은 채팅창에서는 토스트를 띄우지 않는다");
    await ev(`${live}.style.height = "800px"; true`);
    await sleep(300);
    s = await state();
    ok(s.docked && s.kids === "h,container_list,panel,area_input", `다시 높아지면 패널로 돌아온다 ${JSON.stringify(s)}`);

    // 닫기 → 팝업으로 되돌린다
    await ev(`document.querySelector(".cheese-mv-badge-chat-close").click(); true`);
    await sleep(200);
    s = await state();
    saved = await ev(`window.__store.cheeseBadgeChatPanel`);
    ok(!s.docked && s.hidden && s.kids === "h,container_list,area_input" && saved.docked === false && saved.position === "bottom",
      `패널 닫기는 팝업으로 되돌리고 위치는 기억한다 ${JSON.stringify(saved)}`);
    ok(await ev(`(() => { const t = document.querySelector(".cheese-mv-badge-chat-trigger"); return Boolean(t.getAttribute("title")) && !t.hasAttribute("data-cheese-tip"); })()`),
      "팝업일 때는 알림 버튼 툴팁이 지금처럼 기본(title)");

    // 다른 탭에서 보기 위치(팝업·위·아래)를 바꾸면 이 탭도 따라간다(높이·접힘은 탭마다 따로).
    await ev(`window.__otherTab({ cheeseBadgeChatPanel: { docked: true, position: "top", height: 300, collapsed: false } }); true`);
    await sleep(400);
    s = await state();
    ok(s.docked && s.kids === "h,panel,container_list,area_input" && s.panelH !== 300,
      `다른 탭에서 위로 고정하면 이 탭도 위 패널이 된다(높이는 이 탭 것) ${JSON.stringify(s)}`);
    await ev(`window.__otherTab({ cheeseBadgeChatPanel: { docked: true, position: "bottom", height: 300, collapsed: false } }); true`);
    await sleep(400);
    s = await state();
    ok(s.docked && s.kids === "h,container_list,panel,area_input", `다른 탭에서 아래로 옮기면 이 탭도 아래로 ${JSON.stringify(s)}`);
    await ev(`window.__otherTab({ cheeseBadgeChatPanel: { docked: false, position: "bottom", height: 300, collapsed: false } }); true`);
    await sleep(400);
    s = await state();
    ok(!s.docked && s.hidden && s.kids === "h,container_list,area_input", `다른 탭에서 팝업으로 바꾸면 이 탭도 패널을 뗀다 ${JSON.stringify(s)}`);
    // 이 탭에서 바꾼 직후(아직 쓰기 전)에 도착한 다른 값은 이 탭 것을 되돌리지 않는다.
    await ev(`(() => { document.querySelector(".cheese-mv-badge-chat-trigger").click(); return true; })()`);
    await sleep(200);
    const pinPos = await ev(`(() => { const b = document.querySelector('.cheese-mv-badge-chat-dock-pin'); if (!b || b.hidden) return "no-pin"; b.click();
      const item = document.querySelector('.cheese-mv-badge-chat-dock-menu [data-position="top"]'); item.click();
      window.__otherTab({ cheeseBadgeChatPanel: { docked: false, position: "bottom", height: 300, collapsed: false } }); return "ok"; })()`);
    await sleep(400);
    s = await state();
    saved = await ev(`window.__store.cheeseBadgeChatPanel`);
    ok(pinPos === "ok" && s.docked && s.kids === "h,panel,container_list,area_input" && saved.docked === true && saved.position === "top",
      `이 탭에서 방금 바꾼 위치는 늦게 온 알림에 되돌려지지 않는다 ${pinPos} ${JSON.stringify(s)} ${JSON.stringify(saved)}`);
    await ev(`document.querySelector(".cheese-mv-badge-chat-close").click(); true`); // 아래 시험은 팝업 상태에서 시작한다
    await sleep(300);
    await ev(`window.__dispose(); true`);

    // 알림 버튼 자리가 모자라면 글자를 자르지 않고 간단히 표시로(채팅창 폭이 바뀌어도 다시 맞춘다)
    await ev(`window.__dispose = CheeseMultiviewBadgeChat.createRoleHighlighter(window, { rootSelector: "aside#aside-chatting", dockStorageKey: "cheeseBadgeChatPanel" }); true`);
    await sleep(300);
    await ev(`(() => { document.querySelector("#aside-chatting").style.width = "150px"; return true; })()`);
    await sleep(400);
    const narrowPill = await ev(`(() => { const t = document.querySelector(".cheese-mv-badge-chat-trigger"); return { compact: t.classList.contains("is-compact"), w: Math.round(t.getBoundingClientRect().width) }; })()`);
    await ev(`(() => { document.querySelector("#aside-chatting").style.width = "340px"; return true; })()`);
    await sleep(400);
    const widePill = await ev(`document.querySelector(".cheese-mv-badge-chat-trigger").classList.contains("is-compact")`);
    ok(narrowPill.compact && !widePill, `채팅창이 좁아 글자가 안 들어가면 간단히 표시, 넓어지면 되돌린다 ${JSON.stringify(narrowPill)}`);
    // 닉네임이 조금 길면 말줄임(…)으로 버티고, 세 글자쯤도 안 보일 만큼 좁을 때만 간단히 표시로 간다.
    await ev(`(() => { addRow(document.querySelector("#aside-chatting ._list_bottom_x").parentElement, "아주아주긴닉네임매니저", "긴 이름 공지", "manager"); return true; })()`);
    await sleep(400);
    const pillAt = async (w) => {
      await ev(`document.querySelector("#aside-chatting").style.width = "${w}px"; true`);
      await sleep(400);
      return ev(`(() => { const t = document.querySelector(".cheese-mv-badge-chat-trigger"); const n = t.querySelector(".cheese-mv-badge-chat-name");
        return { w: ${w}, compact: t.classList.contains("is-compact"), shown: n ? n.clientWidth : 0, full: n ? n.scrollWidth : 0 }; })()`);
    };
    const longWide = await pillAt(300);
    const longTight = await pillAt(150);
    const longBack = await pillAt(300);
    ok(!longWide.compact && longWide.shown >= 30 && longWide.shown < longWide.full && longTight.compact && !longBack.compact,
      `긴 닉네임은 말줄임으로 버티다가 아주 좁을 때만 간단히 표시 ${JSON.stringify([longWide, longTight, longBack])}`);
    await ev(`window.__dispose(); true`);

    // 고정 메시지가 있는 방송(2026-12-23 실측 구조): 목록과 같은 상자(가로 flex) 안에 숨은 h2 가 든 _fixed_ 가 있다.
    // 그 h2 를 채팅창 제목으로 보면 패널이 목록 옆에 끼어 목록 폭이 거의 0 이 된다.
    const pinned = {};
    for (const position of ["top", "bottom"]) {
      await ev(`(() => { window.__store.cheeseBadgeChatPanel = { docked: true, position: "${position}", height: 220 };
        const box = document.querySelector("#aside-chatting > ._container_list");
        box.style.cssText = "display:flex;position:relative"; box.querySelector("._wrapper_list").style.flex = "1 1 auto";
        if (!box.querySelector("._fixed_x")) box.insertAdjacentHTML("afterbegin", '<div class="_fixed_x" style="position:absolute;inset:0 0 auto;height:42px"><section><h2 class="blind" style="position:absolute;width:1px;height:1px;overflow:hidden">고정 메시지</h2><button>가짜 공지</button></section></div>');
        window.__dispose = CheeseMultiviewBadgeChat.createRoleHighlighter(window, { rootSelector: "aside#aside-chatting", dockStorageKey: "cheeseBadgeChatPanel" }); return true; })()`);
      await sleep(400);
      pinned[position] = await ev(`(() => { const aside = document.querySelector("#aside-chatting"), pop = document.querySelector(".cheese-mv-badge-chat-popover");
        return { inAside: pop.parentElement === aside, list: aside.querySelector("._wrapper_list").offsetWidth, panel: pop.offsetWidth, aside: aside.clientWidth,
          pill: !!aside.querySelector(":scope > .h .cheese-mv-badge-chat-trigger") }; })()`);
      await ev(`window.__dispose(); true`);
    }
    await ev(`(() => { const box = document.querySelector("#aside-chatting > ._container_list"); box.querySelector("._fixed_x").remove();
      box.style.cssText = ""; box.querySelector("._wrapper_list").style.flex = ""; return true; })()`);
    ok(["top", "bottom"].every((k) => pinned[k].inAside && pinned[k].list === pinned[k].aside && pinned[k].panel === pinned[k].aside && pinned[k].pill),
      `고정 메시지가 있어도 패널은 위·아래에 붙고 채팅 폭이 그대로이며, 알림 버튼은 머리줄에 있다 ${JSON.stringify(pinned)}`);

    // 빈 상태·보기 전환·왼쪽 배치(2026-11-28 실기기 의견)
    await ev(`window.__dispose(); window.__store.cheeseBadgeChatPanel = { docked: false, position: "top", height: 220 };
      const aside = document.querySelector("#aside-chatting"); aside.style.position = "absolute"; aside.style.left = "0px"; aside.style.top = "0px";
      aside.querySelectorAll("._item_x").forEach((n) => n.remove());
      window.__dispose = CheeseMultiviewBadgeChat.createRoleHighlighter(window, { rootSelector: "aside#aside-chatting", dockStorageKey: "cheeseBadgeChatPanel" }); true`);
    await sleep(300);
    await ev(`document.querySelector(".cheese-mv-badge-chat-trigger").click(); true`);
    await sleep(450);
    const emptyState = await ev(`(() => {
      const pop = document.querySelector(".cheese-mv-badge-chat-popover");
      const empty = pop.querySelector(".cheese-mv-badge-chat-empty").getBoundingClientRect();
      const head = pop.querySelector(".cheese-mv-badge-chat-popover-head").getBoundingClientRect();
      const resize = pop.querySelector(".cheese-mv-badge-chat-resize").getBoundingClientRect();
      const aside = document.querySelector("#aside-chatting").getBoundingClientRect();
      const box = pop.getBoundingClientRect();
      return { listHidden: pop.querySelector(".cheese-mv-badge-chat-list").hidden,
        emptyMid: Math.round((empty.top + empty.bottom) / 2), areaMid: Math.round((head.bottom + resize.top) / 2),
        title: Boolean(pop.querySelector(".cheese-mv-badge-chat-popover-head strong")),
        modes: [...pop.querySelectorAll(".cheese-mv-badge-chat-view-mode")].map((b) => b.dataset.mode + ":" + b.classList.contains("is-active")).join(),
        detach: Boolean(pop.querySelector(".cheese-mv-badge-chat-detach")),
        inside: box.left >= aside.left - 0.5 && box.right <= aside.right + 0.5, box: [Math.round(box.left), Math.round(box.right)], aside: [aside.left, aside.right] };
    })()`);
    ok(emptyState.listHidden && Math.abs(emptyState.emptyMid - emptyState.areaMid) <= 1,
      `'배지 채팅 없음'은 팝업 가운데(목록 칸을 접는다) ${JSON.stringify(emptyState)}`);
    ok(!emptyState.title && emptyState.modes === "inline:true,block:false" && emptyState.detach,
      "머리줄: 제목 대신 한줄·블록 보기와 별도 창 버튼");
    ok(emptyState.inside, `채팅창이 화면 왼쪽 끝에 있어도 팝업이 채팅창 밖으로 나가지 않는다 ${JSON.stringify(emptyState)}`);
    await ev(`(() => { window.__store.cheeseBadgeChatHideEmptyText = true; return true; })()`);
    await ev(`document.querySelector('.cheese-mv-badge-chat-view-mode[data-mode="block"]').click(); true`);
    await sleep(200);
    ok(await ev(`window.__store.cheeseMultiviewBadgeChatDisplayStyle === "block" &&
      document.querySelector(".cheese-mv-badge-chat-list").classList.contains("is-block")`), "블록보기를 누르면 저장하고 바로 바뀐다");
    await ev(`(() => { addRow(${list}, "매니저도토리", "시간 확인", "manager"); return true; })()`);
    await sleep(200);
    const item = await ev(`(() => { const it = document.querySelector(".cheese-mv-badge-chat-item");
      return { head: it.querySelector(".cheese-mv-badge-chat-item-head-main").children.length,
        order: [...it.querySelector(".cheese-mv-badge-chat-item-head-main").children].map((c) => c.className.replace("cheese-mv-badge-chat-", "")).join(),
        time: it.querySelector(".cheese-mv-badge-chat-item-time")?.textContent || "", hl: it.className }; })()`);
    ok(/^\d\d:\d\d$/.test(item.time) && item.order === "item-user,item-time" && /item-highlight-manager/.test(item.hl),
      `블록보기 카드: 닉네임 왼쪽·시간 오른쪽, 채팅창에 시간이 없으면 모은 시각 ${JSON.stringify(item)}`);
    // 글자 크기: 누르면 저장하고, 다시 만들 때(새로고침) 이어 쓰고, 다른 탭에서 바꾸면 따라간다.
    const fontScale = () => ev(`(() => { const pop = document.querySelector(".cheese-mv-badge-chat-popover");
      return pop.querySelector(".cheese-mv-badge-chat-font-scale-value").textContent + " " +
        pop.style.getPropertyValue("--mv-badge-chat-font-scale") + " " + window.__store.cheeseBadgeChatFontScale; })()`);
    ok(await ev(`!("cheeseBadgeChatFontScale" in window.__store)`), "글자 크기: 누르기 전에는 저장하지 않는다");
    await ev(`document.querySelector(".cheese-mv-badge-chat-font-scale-up").click(); true`);
    await sleep(100);
    let scaleState = await fontScale();
    ok(scaleState === "125% 1.25 125", `글자 크기: 누르면 바뀌고 저장한다 ${scaleState}`);
    await ev(`window.__dispose();
      window.__dispose = CheeseMultiviewBadgeChat.createRoleHighlighter(window, { rootSelector: "aside#aside-chatting", dockStorageKey: "cheeseBadgeChatPanel" }); true`);
    await sleep(400);
    scaleState = await fontScale();
    ok(scaleState === "125% 1.25 125", `글자 크기: 새로 열어도 저장한 크기다 ${scaleState}`);
    await ev(`window.__store.cheeseBadgeChatFontScale = 100; window.__areaChange({ cheeseBadgeChatFontScale: 100 }); true`);
    await sleep(100);
    scaleState = await fontScale();
    ok(scaleState === "100% 1 100", `글자 크기: 다른 탭에서 바꾸면 따라간다 ${scaleState}`);
    // 새로고침 직후 설정을 읽는 사이 다른 기능이 저장소에 쓰면(시청 시간·채팅 기록 등 수시로 쓴다)
    // 처음 읽은 배지 설정을 버려 '배지 채팅 없음' 숨기기 같은 설정이 안 먹던 문제.
    await ev(`window.__dispose(); window.__store.cheeseBadgeChatHideEmptyText = true; window.__getDelay = 120;
      ${live}.querySelectorAll("._item_x").forEach((n) => n.remove());
      window.__dispose = CheeseMultiviewBadgeChat.createRoleHighlighter(window, { rootSelector: "aside#aside-chatting", dockStorageKey: "cheeseBadgeChatPanel" });
      setTimeout(() => window.__areaChange({ cheeseWatchTimeSomething: 1 }), 30); true`);
    await sleep(400);
    await ev(`window.__getDelay = 0; document.querySelector(".cheese-mv-badge-chat-trigger").click(); true`);
    await sleep(300);
    const emptyAfterRace = await ev(`document.querySelector(".cheese-mv-badge-chat-empty")?.textContent ?? "none"`);
    ok(emptyAfterRace === "", `설정을 읽는 사이 다른 저장값이 바뀌어도 '배지 채팅 없음' 숨기기가 적용된다 ${JSON.stringify(emptyAfterRace)}`);
    // 끝난 방송 채팅창: 지난 채팅이 먼저 그려지고 채팅 시간(.cheese-chat-time)은 뒤에 붙는다.
    // 패널로 보고 있어도 모은 시각 대신 채팅창의 시간으로 바꿔 그린다.
    await ev(`window.__otherTab({ cheeseBadgeChatPanel: { docked: true, position: "top", height: 220, collapsed: false } }); true`);
    await sleep(300);
    await ev(`(() => { addRow(${list}, "매니저도토리", "끝난 방송 지난 채팅", "manager"); return true; })()`);
    await sleep(200);
    await ev(`(() => { const msg = [...${live}.querySelectorAll("._chatting_message_x")].find((m) => m.textContent.includes("끝난 방송 지난 채팅"));
      const t = document.createElement("span"); t.className = "cheese-chat-time"; t.textContent = "01:49"; msg.prepend(t); return true; })()`);
    await sleep(300);
    const endedTime = await ev(`(() => { const it = [...document.querySelectorAll(".cheese-mv-badge-chat-docked .cheese-mv-badge-chat-item")].find((r) => r.textContent.includes("끝난 방송 지난 채팅"));
      return it?.querySelector(".cheese-mv-badge-chat-item-time")?.textContent || "none"; })()`);
    ok(endedTime === "01:49", `패널: 채팅 시간이 늦게 붙으면 모은 시각 대신 채팅 시간으로 바꾼다 ${endedTime}`);
    // 숨은 탭은 requestAnimationFrame 이 돌지 않는다 → 타이머로도 줄을 처리해 채팅이 모인다.
    await ev(`window.__raf = window.requestAnimationFrame; window.requestAnimationFrame = () => 0; true`);
    await ev(`(() => { addRow(${list}, "매니저도토리", "숨은 탭 채팅", "manager"); return true; })()`);
    await sleep(700);
    const hiddenCollected = await ev(`[...document.querySelectorAll(".cheese-mv-badge-chat-docked .cheese-mv-badge-chat-item")].some((r) => r.textContent.includes("숨은 탭 채팅"))`);
    await ev(`window.requestAnimationFrame = window.__raf; true`);
    ok(hiddenCollected, "탭을 보고 있지 않아도(그리기 콜백 없음) 배지 채팅이 모인다");
    // 라이브 채팅창을 위아래로 스크롤하면 치지직이 지난 채팅을 새 요소로 다시 그린다. 메시지 시각(MAIN 표식
    // data-cheese-chat-msg-ms)이 같으면 같은 채팅으로 보고, 지난 채팅은 시각 순서 자리에 넣는다.
    await ev(`(() => { window.addRowMs = (text, ms) => { addRow(${list}, "매니저도토리", text, "manager");
      ${list}.firstChild.nextSibling.setAttribute("data-cheese-chat-msg-ms", String(ms)); }; return true; })()`);
    await ev(`(() => { addRowMs("시각 채팅 A", 1795970000000); addRowMs("시각 채팅 B", 1795970060000); return true; })()`);
    await sleep(400);
    await ev(`(() => { [...${list}.querySelectorAll("._item_x")].filter((r) => /시각 채팅/.test(r.textContent)).forEach((r) => r.remove());
      addRowMs("시각 채팅 A", 1795970000000); addRowMs("시각 채팅 B", 1795970060000); addRowMs("시각 채팅 0", 1795969000000); return true; })()`);
    await sleep(500);
    const timed = await ev(`[...document.querySelectorAll(".cheese-mv-badge-chat-docked .cheese-mv-badge-chat-item")].map((r) => r.textContent.match(/시각 채팅 [0AB]/)?.[0]).filter(Boolean)`);
    ok(JSON.stringify(timed) === JSON.stringify(["시각 채팅 0", "시각 채팅 A", "시각 채팅 B"]),
      `다시 그려진 같은 채팅은 한 번만, 스크롤로 불려 온 지난 채팅은 시각 순서 자리에 ${JSON.stringify(timed)}`);
    await ev(`window.__otherTab({ cheeseBadgeChatPanel: { docked: false, position: "top", height: 220, collapsed: false } }); true`);
    await sleep(300);
    await ev(`window.__dispose(); true`);

    // 다시보기: 머리줄 버튼 묶음 맨 앞, 되감으면 그 뒤 채팅을 빼고, 다시 그려진 같은 채팅은 한 번만
    await ev(`(() => { document.querySelector("#aside-chatting").style.display = "none"; document.querySelector("#vod-aside").style.display = "block";
      const v = document.querySelector("video"); Object.defineProperty(v, "currentTime", { configurable: true, writable: true, value: 100 });
      window.__dispose = CheeseMultiviewBadgeChat.createRoleHighlighter(window, { rootSelector: "aside#vod-aside", vod: true, pillPlacement: "buttons", dockStorageKey: "cheeseBadgeChatPanel" });
      return true; })()`);
    await sleep(300);
    const vodList = `document.querySelector("#vod-aside ._list_vod")`;
    ok(await ev(`Boolean(document.querySelector("#vod-aside ._buttons_x > .cheese-mv-badge-chat-anchor.is-inline:first-child"))`),
      "다시보기: 알림 버튼은 머리줄 버튼 묶음 맨 앞(제목을 가리지 않음)");
    const vodRows = () => ev(`(() => { document.querySelector(".cheese-mv-badge-chat-trigger").click(); const n = [...document.querySelectorAll(".cheese-mv-badge-chat-item")].map((r) => r.textContent); document.querySelector(".cheese-mv-badge-chat-trigger").click(); return n; })()`);
    const setTime = (t) => ev(`(() => { const v = document.querySelector("video"); v.currentTime = ${t}; v.dispatchEvent(new Event("timeupdate")); return true; })()`);
    await setTime(100);
    await ev(`(() => { addRow(${vodList}, "매니저도토리", "100초 공지", "manager"); return true; })()`);
    await sleep(150);
    await setTime(200);
    await ev(`(() => { addRow(${vodList}, "매니저도토리", "200초 공지", "manager"); return true; })()`);
    await sleep(150);
    let rows = await vodRows();
    ok(rows.length === 2, `재생하며 지나간 배지 채팅을 모은다 ${JSON.stringify(rows)}`);
    // 150초로 되감기: 모은 채팅은 지우지 않고, 지금 위치보다 뒤(200초 공지)는 흐리게·'지금 위치' 선.
    // 치지직이 지나간 줄을 다시 그려도(100초 공지) 한 번만 남는다. 다시 지나가면 또렷해진다.
    await ev(`(() => { const v = document.querySelector("video"); v.currentTime = 150; v.dispatchEvent(new Event("seeking")); return true; })()`);
    await ev(`(() => { addRow(${vodList}, "매니저도토리", "100초 공지", "manager"); return true; })()`);
    await sleep(150);
    const aheadState = () => ev(`(() => { document.querySelector(".cheese-mv-badge-chat-trigger").click();
      const out = { items: [...document.querySelectorAll(".cheese-mv-badge-chat-item")].map((r) => (r.classList.contains("cheese-mv-badge-chat-item-ahead") ? "흐림:" : "") + (r.textContent.match(/[12]00초 공지/)?.[0] || "")),
        divider: [...document.querySelector(".cheese-mv-badge-chat-list").children].map((c) => c.classList.contains("cheese-mv-badge-chat-now-divider") ? "|" : "").join("") };
      document.querySelector(".cheese-mv-badge-chat-trigger").click(); return out; })()`);
    let ahead = await aheadState();
    ok(JSON.stringify(ahead.items) === JSON.stringify(["100초 공지", "흐림:200초 공지"]) && ahead.divider === "|",
      `되감아도 모은 채팅은 남고 지금 위치 뒤는 흐리게, 다시 그려진 같은 채팅은 한 번만 ${JSON.stringify(ahead)}`);
    await setTime(205);
    await sleep(100);
    ahead = await aheadState();
    ok(JSON.stringify(ahead.items) === JSON.stringify(["100초 공지", "200초 공지"]) && ahead.divider === "",
      `다시 지나가면 또렷해지고 '지금 위치' 선이 사라진다 ${JSON.stringify(ahead)}`);
    // 다시보기 머리줄: 알림 버튼 자리가 모자라 닉네임이 잘리면 먼저 치지직 제목을 '채팅 다시보기'로 줄이고, 넓어지면 되돌린다.
    await ev(`(() => { addRow(${vodList}, "지어낸매니저닉", "제목 줄이기 시험", "manager"); ${vodList}.firstChild.nextSibling.setAttribute("data-cheese-chat-play-ms", "206000"); return true; })()`);
    await setTime(207);
    await sleep(300);
    const vodHead = () => ev(`(() => { const t = document.querySelector(".cheese-mv-badge-chat-trigger"); return { title: document.querySelector("#vod-aside h2").textContent,
      compact: t.classList.contains("is-compact"), name: t.querySelector(".cheese-mv-badge-chat-name")?.textContent || "" }; })()`);
    await ev(`document.querySelector("#vod-aside").style.width = "250px"; true`);
    await sleep(400);
    let vh = await vodHead();
    ok(vh.title === "채팅 다시보기" && !vh.compact && vh.name === "지어낸매니저닉", `좁으면 제목을 줄여 알림 버튼 자리를 만든다 ${JSON.stringify(vh)}`);
    await ev(`document.querySelector("#vod-aside").style.width = "520px"; true`);
    await sleep(400);
    vh = await vodHead();
    ok(vh.title === "라이브 채팅 다시보기" && !vh.compact, `넓어지면 원래 제목으로 ${JSON.stringify(vh)}`);
    await ev(`document.querySelector("#vod-aside").style.width = ""; true`);
    await sleep(200);
    // 다시보기 채팅 시간(실제 시각)과 재생 시점 표식은 어느 쪽이 먼저 붙을지 모른다. 어느 순서든 채팅창 시간을 쓴다.
    const vodMsg = (text) => `[...${vodList}.querySelectorAll("._chatting_message_x")].find((m) => m.textContent.includes("${text}"))`;
    const stampTime = (text, clock) => ev(`(() => { const t = document.createElement("span"); t.className = "cheese-chat-time"; t.textContent = "${clock}"; ${vodMsg(text)}.prepend(t); return true; })()`);
    const stampPlay = (text, ms) => ev(`(() => { ${vodMsg(text)}.closest("._item_x").setAttribute("data-cheese-chat-play-ms", "${ms}"); return true; })()`);
    await setTime(300);
    await ev(`(() => { addRow(${vodList}, "매니저도토리", "시간 먼저", "manager"); addRow(${vodList}, "매니저도토리", "표식 먼저", "manager"); return true; })()`);
    await sleep(200);
    await stampTime("시간 먼저", "23:14");
    await stampPlay("표식 먼저", "295000");
    await sleep(200);
    await stampPlay("시간 먼저", "290000");
    await stampTime("표식 먼저", "23:15");
    await sleep(300);
    const vodTimes = await ev(`(() => { document.querySelector(".cheese-mv-badge-chat-trigger").click();
      const out = [...document.querySelectorAll(".cheese-mv-badge-chat-item")].map((r) => (r.querySelector(".cheese-mv-badge-chat-item-text, .cheese-mv-badge-chat-text")?.textContent || r.textContent).slice(-6) + "=" + (r.querySelector(".cheese-mv-badge-chat-item-time")?.textContent || ""));
      document.querySelector(".cheese-mv-badge-chat-trigger").click(); return out; })()`);
    ok(vodTimes.some((x) => /시간 먼저=23:14$/.test(x)) && vodTimes.some((x) => /표식 먼저=23:15$/.test(x)),
      `다시보기: 채팅 시간·재생 표식이 붙는 순서와 상관없이 채팅창 시간으로 보인다 ${JSON.stringify(vodTimes)}`);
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

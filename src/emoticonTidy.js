// 이모티콘 창 정리 (ISOLATED)
// 채팅 입력창의 이모티콘 창에서 '최근 사용한 이모티콘'을 정리한다.
// - 편집 모드: 하나씩·전체 지우기(15초 되돌리기, 하나씩 지운 것은 마지막 것부터 차례로), 크기·최대 개수 칸.
// - 최대 개수(3~100): 50 이하는 창을 열 때 저장값을 자르고, 50 초과는 emoticonRecentMax.js(MAIN)가
//   치지직의 저장을 감싼다.
// - 이모티콘 크기(20~56px), 창 높이 자동 맞춤·직접 끌기(두 번 누르면 자동).
// - 못 쓰는 이모티콘 자동 정리: 치지직이 최근 칸에서 숨기지만 자리(50칸)는 차지하는 항목.
// 실측(2026-12-20): 창은 `[role=alertdialog]._container_jao35_._emoticon_nu1j9_` 이고 열 때마다 새로
// 만든다. 구독권 관리 패널도 같은 공용 팝업(jao35)이라 `_emoticon_` 클래스와 #emoji_area 로 가린다.
// 저장값 `livechat-emoticon#<userStatus.idhash>` = [{emojiId,imageUrl}], 치지직은 그릴 때 팩 API 와
// emojiId·imageUrl 이 둘 다 맞는 것만 남긴다.
// '치모티콘 정리' 확장이 켜져 있으면(#cheemoticon-size-style) 이 기능은 쉰다.
(() => {
  "use strict";
  if (window.__cheeseEmoticonTidy) return;
  window.__cheeseEmoticonTidy = true;

  const MASTER_ENABLED_KEY = "cheeseMasterEnabled";
  const FEATURE_HIDDEN_KEY = "cheeseFeatureHidden";
  const MAX_KEY = "cheeseEmoticonRecentMax";
  const SIZE_KEY = "cheeseEmoticonSize";
  const HEIGHT_KEY = "cheeseEmoticonWindowHeight";
  const CHZZK_LIMIT = 50;
  const MAX_MIN = 3;
  const MAX_MAX = 100;
  const SIZE_DEFAULT = 32;
  const SIZE_MIN = 20;
  const SIZE_MAX = 56;
  const HEIGHT_MIN = 150;
  const HEIGHT_MAX = 1200;
  // 치지직이 이모티콘 창에 넣는 높이(실측). 자동 높이는 이보다 낮추지 않는다(팩 화면이 좁아진다).
  const CHZZK_WINDOW_HEIGHT = 298;
  // #emoji_area 안에서 최근 칸 아래에 남는 여백(실측 scrollHeight 234 − 무리 214).
  const AREA_BOTTOM_PAD = 20;
  const PACKS_TTL_MS = 5 * 60 * 1000;
  const CLEAN_TOAST_MS = 6000;
  const UNDO_MS = 15000;
  const DIALOG_SEL = '[role="alertdialog"][class*="_emoticon_"]';
  const STYLE_ID = "cheese-emo-tidy-size";

  const REASON_LABEL = {
    ended: "구독 끝남",
    image: "그림 바뀜",
    name: "이름 바뀜",
    gone: "팩에서 빠짐",
  };

  // lucide-static 1.94.0 아이콘(stroke 2, 24×24).
  const ICONS = {
    broom: '<path d="M11 2v2"/><path d="M12 3h-2"/><path d="M13.5 10.5 22 2"/><path d="M14.734 13.841a2 2 0 0 0-.314-2.42L12.58 9.58a2 2 0 0 0-2.421-.314l-7.657 4.461A1 1 0 0 0 2.3 15.3l6.403 6.403a1 1 0 0 0 1.571-.204z"/><path d="M20 15v4"/><path d="M22 17h-4"/><path d="M4 4v4"/><path d="m5 18 2-2"/><path d="M6 6H2"/><path d="m7.699 10.7 5.602 5.601"/>',
    pencil: '<path d="M13 21h8"/><path d="m15 5 4 4"/><path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/>',
    trash: '<path d="M10 11v6"/><path d="M14 11v6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    check: '<circle cx="12" cy="12" r="10"/><path d="m16 9-5.5 5.5L8 12"/>',
    rotate: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    sliders: '<path d="M10 5H3"/><path d="M12 19H3"/><path d="M14 3v4"/><path d="M16 17v4"/><path d="M21 12h-9"/><path d="M21 19h-5"/><path d="M21 5h-7"/><path d="M8 10v4"/><path d="M8 12H3"/>',
  };
  const PANEL_LABEL = "크기·최대 개수";
  const AUTO_CLEAN_TIP = "구독이 끝났거나 그림·이름이 바뀐 이모티콘을 창을 열 때 정리합니다";
  const GRIP_TIP = "끌어서 높이 조절 · 두 번 눌러 자동";

  function normalizeRecentMax(value) {
    if (value == null || value === "") return CHZZK_LIMIT;
    const n = Math.round(Number(value));
    return Number.isFinite(n) ? Math.min(MAX_MAX, Math.max(MAX_MIN, n)) : CHZZK_LIMIT;
  }

  function normalizeEmoticonSize(value) {
    if (value == null || value === "") return SIZE_DEFAULT;
    const n = Math.round(Number(value) / 2) * 2;
    return Number.isFinite(n) ? Math.min(SIZE_MAX, Math.max(SIZE_MIN, n)) : SIZE_DEFAULT;
  }

  function normalizeWindowHeight(value) {
    if (value == null || value === "") return null;
    const n = Math.round(Number(value));
    return Number.isFinite(n) ? Math.min(HEIGHT_MAX, Math.max(HEIGHT_MIN, n)) : null;
  }

  // 치지직은 구독 이모티콘 주소를 정규화해 비교한다. 프로토콜·쿼리(?type=f60_60)를 뗀다.
  function normEmojiUrl(url) {
    return String(url || "").trim().replace(/^https?:/i, "").split("?")[0];
  }

  // 최근 칸에서 숨은 항목 하나가 왜 숨었는지 판정한다. 지울 까닭이면 ended·image·name·gone,
  // 남길 까닭이면 tier(윗 등급 전용)·cheat(치트키)·usable(쓸 수 있는데 숨음)·unknown(모름).
  // content = 이모티콘 팩 API 의 content.
  function classifyHiddenEmoticon(entry, content) {
    const id = String(entry?.emojiId || "");
    const url = normEmojiUrl(entry?.imageUrl);
    const all = [];
    const add = (list, group, pack, tier) => {
      for (const e of Array.isArray(list) ? list : []) {
        const eid = String(e?.emojiId || "");
        if (!eid) continue;
        all.push({ id: eid, url: normEmojiUrl(e.imageUrl || e.emojiImageUrl), group, pack, tier });
      }
    };
    for (const pack of content?.emojiPacks || []) add(pack?.emojis, "basic", pack, 0);
    for (const pack of content?.cheatKeyEmojiPacks || []) add(pack?.emojis, "cheat", pack, 0);
    for (const pack of content?.subscriptionEmojiPacks || []) {
      const hasTiers = Array.isArray(pack?.tier1Emojis) || Array.isArray(pack?.tier2Emojis);
      if (hasTiers) {
        add(pack.tier1Emojis, "sub", pack, 1);
        add(pack.tier2Emojis, "sub", pack, 2);
      } else {
        add(pack?.emojis, "sub", pack, 1);
      }
    }
    const byId = all.filter((x) => x.id === id);
    const exact = byId.find((x) => x.url === url);
    if (exact) {
      if (exact.group === "cheat") return "cheat";
      if (exact.group === "sub") {
        if (exact.pack?.emojiPackLocked) return "ended";
        if (exact.tier === 2 && exact.pack?.emojiTier2Locked) return "tier";
      }
      return "usable";
    }
    // 그림은 그대로인데 이름(emojiId)이 바뀌었다.
    if (url && all.some((x) => x.url === url && x.id !== id)) return "name";
    if (byId.length) {
      const sub = byId.find((x) => x.group === "sub");
      if (sub?.pack?.emojiPackLocked) return "ended";
      if (byId.some((x) => x.group === "cheat")) return "cheat";
      return "image";
    }
    // 이름·그림 모두 팩에 없다. 구독 이모티콘이면 주소의 팩 id 로 팩을 찾는다.
    const packId = (url.match(/\/subscription\/emoji\/([0-9a-f]{32})\//i) || [])[1];
    if (packId) {
      const pack = (content?.subscriptionEmojiPacks || []).find(
        (p) => String(p?.emojiPackId || "").toLowerCase() === packId.toLowerCase(),
      );
      if (!pack || pack.emojiPackLocked) return "ended";
      return "gone";
    }
    // 기본 이모티콘 그림 주소인데 기본 팩에 없으면 빠진 것이다. 그 밖의 주소(치트키 등 우리가 받은
    // 팩 목록에 없을 수 있는 것)는 까닭을 모르므로 남긴다.
    if (/\/static\/nng\/glive\/icon\//.test(url)) return "gone";
    return "unknown";
  }

  // 되돌리기: 지우기 전 목록을 되살리되, 그사이 새로 쓴 이모티콘은 앞에 둔다.
  function mergeRestore(before, current, limit) {
    const beforeIds = new Set(before.map((e) => e?.emojiId));
    const added = current.filter((e) => !beforeIds.has(e?.emojiId));
    return added.concat(before).slice(0, limit);
  }

  // ── 상태 ────────────────────────────────────────────────────────────────
  let enabled = false;
  let autoHeight = true;
  let autoClean = true;
  let recentMax = CHZZK_LIMIT;
  let emoSize = SIZE_DEFAULT;
  let manualHeight = null;
  let packsCache = null; // { hash, at, content }
  // '이전값': 직전에 설정한 값(이 페이지에서 바꾼 것·설정 화면에서 바꾼 것 모두). 없으면 단추를 숨긴다.
  let prevSize = null;
  let prevMax = null;
  let settingsLoaded = false;
  const cleanedDialogs = new WeakSet();
  const dialogObservers = new WeakMap();
  let parentObserver = null;
  let observedParent = null;

  function cheemoPresent() {
    return Boolean(document.getElementById("cheemoticon-size-style"));
  }

  function active() {
    return enabled && !cheemoPresent();
  }

  function idHash() {
    try {
      const h = String(localStorage.getItem("userStatus.idhash") || "").trim();
      return /^[0-9a-f]{32}$/i.test(h) ? h : "";
    } catch {
      return "";
    }
  }

  function recentKey() {
    const h = idHash();
    return h ? `livechat-emoticon#${h}` : "";
  }

  function readRecent() {
    const key = recentKey();
    if (!key) return null;
    try {
      const v = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(v) ? v : null;
    } catch {
      return null;
    }
  }

  function writeRecent(list) {
    const key = recentKey();
    if (!key) return false;
    try {
      localStorage.setItem(key, JSON.stringify(list));
      return true;
    } catch {
      return false;
    }
  }

  function postMaxToMain() {
    window.postMessage(
      { source: "cheese-emoticon-recent-max", max: active() ? recentMax : CHZZK_LIMIT },
      "*",
    );
  }

  window.addEventListener("message", (e) => {
    if (e.source === window && e.data?.source === "cheese-emoticon-recent-max-request") postMaxToMain();
  });

  // ── 설정 ────────────────────────────────────────────────────────────────
  async function loadSettings() {
    let data = {};
    try {
      data = await chrome.storage.local.get([
        MASTER_ENABLED_KEY,
        FEATURE_HIDDEN_KEY,
        MAX_KEY,
        SIZE_KEY,
        HEIGHT_KEY,
      ]);
    } catch {
      return;
    }
    const flags = data?.[FEATURE_HIDDEN_KEY] || {};
    enabled = data?.[MASTER_ENABLED_KEY] !== false && flags.chatEmoticonTidy !== false;
    autoHeight = flags.chatEmoticonAutoHeight !== false;
    // 자동 정리는 기본 끔. 창의 '자동 정리' 칩을 눌러 켜고 끌 수 있다.
    autoClean = flags.chatEmoticonAutoClean === true;
    const nextMax = normalizeRecentMax(data?.[MAX_KEY]);
    const nextSize = normalizeEmoticonSize(data?.[SIZE_KEY]);
    // 이 페이지에서 바꾼 값은 먼저 반영돼 같다. 다르면 설정 화면 등 밖에서 바꾼 것이라 이전값으로 남긴다.
    if (settingsLoaded && nextMax !== recentMax) prevMax = recentMax;
    if (settingsLoaded && nextSize !== emoSize) prevSize = emoSize;
    settingsLoaded = true;
    recentMax = nextMax;
    emoSize = nextSize;
    manualHeight = normalizeWindowHeight(data?.[HEIGHT_KEY]);
    applyAll();
  }

  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (area !== "local") return;
    if (
      changes[MASTER_ENABLED_KEY] ||
      changes[FEATURE_HIDDEN_KEY] ||
      changes[MAX_KEY] ||
      changes[SIZE_KEY] ||
      changes[HEIGHT_KEY]
    ) {
      void loadSettings();
    }
  });

  function saveManualHeight(value) {
    try {
      if (value == null) void chrome.storage.local.remove(HEIGHT_KEY);
      else void chrome.storage.local.set({ [HEIGHT_KEY]: value });
    } catch {}
  }

  // ── 크기 ────────────────────────────────────────────────────────────────
  function applySizeStyle() {
    let style = document.getElementById(STYLE_ID);
    if (!active() || emoSize === SIZE_DEFAULT) {
      style?.remove();
      return;
    }
    if (!style) {
      style = document.createElement("style");
      style.id = STYLE_ID;
      (document.head || document.documentElement).appendChild(style);
    }
    const cell = emoSize + 8;
    const root = "[data-cheese-emo-tidy] #emoji_area";
    style.textContent = `
${root} ul[class*="_list_"] { grid-template-columns: repeat(auto-fill, ${cell}px) !important; }
${root} ul[class*="_list_"] > li, ${root} ul[class*="_list_"] > li > button { width: ${cell}px !important; height: ${cell}px !important; }
${root} ul[class*="_list_"] img { width: ${emoSize}px !important; height: ${emoSize}px !important; }`;
  }

  // ── 창 찾기 ─────────────────────────────────────────────────────────────
  function findDialogs() {
    return Array.from(document.querySelectorAll(DIALOG_SEL)).filter((d) =>
      d.querySelector("#emoji_area"),
    );
  }

  function applyAll() {
    postMaxToMain();
    applySizeStyle();
    for (const dialog of findDialogs()) {
      if (active()) enhance(dialog);
      else teardown(dialog);
    }
  }

  // 창은 열 때마다 새로 만든다. 처음 한 번은 클릭 뒤에 찾고, 찾은 뒤에는 부모의 자식 변화만 본다
  // (채팅 목록까지 보는 subtree 관찰은 하지 않는다).
  function scanSoon() {
    if (!enabled) return;
    for (const ms of [0, 60, 200, 600]) setTimeout(scan, ms);
  }

  function scan() {
    if (!active()) {
      for (const dialog of findDialogs()) teardown(dialog);
      postMaxToMain();
      return;
    }
    for (const dialog of findDialogs()) {
      watchParent(dialog.parentElement);
      enhance(dialog);
    }
  }

  function watchParent(parent) {
    if (!parent || parent === observedParent) return;
    parentObserver?.disconnect();
    observedParent = parent;
    parentObserver = new MutationObserver(() => scan());
    parentObserver.observe(parent, { childList: true });
  }

  document.addEventListener(
    "click",
    (e) => {
      const t = e.target instanceof Element ? e.target : null;
      if (!t) return;
      if (t.closest('[aria-haspopup="true"]') || t.closest(DIALOG_SEL)) scanSoon();
    },
    true,
  );

  // ── 창 꾸미기 ───────────────────────────────────────────────────────────
  function enhance(dialog) {
    if (!dialog.isConnected) return;
    if (dialog.dataset.cheeseEmoTidy !== "1") {
      dialog.dataset.cheeseEmoTidy = "1";
      addGrip(dialog);
      const mo = new MutationObserver(() => {
        if (dialog.isConnected && active()) refresh(dialog);
      });
      mo.observe(dialog, { childList: true, subtree: true });
      // 채팅창 너비를 바꾸면 한 줄 개수가 바뀌어 최근 칸 높이도 바뀐다. 너비가 바뀔 때만 다시 잰다
      // (높이 변화는 우리가 바꾼 것이라 다시 재면 같은 값이다).
      let lastWidth = 0;
      const ro = new ResizeObserver(() => {
        const w = Math.round(dialog.getBoundingClientRect().width);
        if (w === lastWidth) return;
        lastWidth = w;
        if (dialog.isConnected && active()) refresh(dialog);
      });
      ro.observe(dialog);
      dialogObservers.set(dialog, { disconnect: () => { mo.disconnect(); ro.disconnect(); } });
      // 최근 칸에 보일 게 하나도 없으면 치지직이 다른 탭을 먼저 보여 준다. 그때도 정리는 한다.
      setTimeout(() => {
        if (dialog.isConnected && active()) void runAutoClean(dialog, true);
      }, 1500);
    }
    trimToMax();
    refresh(dialog);
  }

  function teardown(dialog) {
    dialogObservers.get(dialog)?.disconnect();
    dialogObservers.delete(dialog);
    delete dialog.dataset.cheeseEmoTidy;
    delete dialog.dataset.cheeseEmoEditing;
    dialog.style.removeProperty("--cheese-emo-h");
    dialog.removeAttribute("data-cheese-emo-h");
    delete dialog.dataset.cheeseEmoPanel;
    dialog._cheeseEmoPendingMax = null;
    dialog.querySelectorAll(".cheese-emo-grip, .cheese-emo-tools, .cheese-emo-count, .cheese-emo-panel, .cheese-emo-empty, .cheese-emo-toast, .cheese-emo-tooltip")
      .forEach((el) => el.remove());
    dialog.querySelectorAll("[data-cheese-emo-hide], [data-cheese-emo-drop]").forEach((el) => {
      el.removeAttribute("data-cheese-emo-hide");
      el.removeAttribute("data-cheese-emo-drop");
    });
  }

  let refreshing = false;
  function refresh(dialog) {
    if (refreshing) return;
    refreshing = true;
    try {
      const group = dialog.querySelector("#recent_emoticon");
      if (group) {
        decorateRecent(dialog, group);
        void runAutoClean(dialog);
      }
      applyHeight(dialog, group);
      // 높이가 바뀌면 #emoji_area 스크롤바가 생기거나 없어져 제목 줄 너비가 달라진다. 그래서 높이 뒤에 맞춘다.
      const title = group?.querySelector(":scope > strong");
      const tools = title?.querySelector(":scope > .cheese-emo-tools");
      if (tools) fitTools(title, tools);
    } finally {
      refreshing = false;
    }
  }

  // 제목 줄 너비가 바뀌면(채팅창 너비·스크롤바) 단추 줄 모양만 다시 맞춘다.
  const watchedTitles = new WeakSet();
  const titleObserver = new ResizeObserver((entries) => {
    for (const entry of entries) {
      const title = entry.target;
      const w = Math.round(entry.contentRect.width);
      if (title._cheeseEmoW === w) continue;
      title._cheeseEmoW = w;
      const tools = title.querySelector(":scope > .cheese-emo-tools");
      if (tools && title.isConnected && active()) fitTools(title, tools);
      const panel = title.querySelector(":scope > .cheese-emo-panel");
      if (panel && title.isConnected) fitPanel(panel);
    }
  });
  function watchTitle(title) {
    if (watchedTitles.has(title)) return;
    watchedTitles.add(title);
    titleObserver.observe(title);
  }

  function trimToMax() {
    const list = readRecent();
    if (list && list.length > recentMax) writeRecent(list.slice(0, recentMax));
  }

  function liEmojiId(li) {
    return String(li.id || "").replace(/^emoji_/, "");
  }

  function recentItems(group) {
    return Array.from(group.querySelectorAll('ul[class*="_list_"] > li'));
  }

  function decorateRecent(dialog, group) {
    const list = readRecent() || [];
    const stored = new Set(list.map((e) => e?.emojiId));
    const storeIndex = new Map(list.map((e, i) => [e?.emojiId, i]));
    const pending = dialog._cheeseEmoPendingMax;
    let shown = 0;
    for (const li of recentItems(group)) {
      // 저장값에서 지운 것은 이번에 열린 창에도 숨긴다(치지직 화면 상태는 다음에 열 때 맞는다).
      let hide = !stored.has(liEmojiId(li));
      if (!hide) {
        shown += 1;
        if (shown > recentMax) hide = true;
      }
      if (hide) li.setAttribute("data-cheese-emo-hide", "");
      else li.removeAttribute("data-cheese-emo-hide");
      // 최대 개수를 낮추는 중이면 적용했을 때 지워질 칸(저장 순서가 새 개수 밖)을 표시한다.
      const drop = !hide && pending != null && storeIndex.get(liEmojiId(li)) >= pending;
      if (drop) li.setAttribute("data-cheese-emo-drop", "");
      else li.removeAttribute("data-cheese-emo-drop");
    }
    const visible = Math.min(shown, recentMax);
    const title = group.querySelector("strong");
    if (title) {
      let count = title.querySelector(".cheese-emo-count");
      if (!count) {
        count = document.createElement("span");
        count.className = "cheese-emo-count";
        count.dataset.cheeseEmoTip = "최대 개수 바꾸기";
        count.dataset.cheeseEmoTipAlways = "1";
        count.setAttribute("role", "button");
        count.tabIndex = 0;
        // 숫자를 누르면 편집 모드로 들어가며 크기·최대 개수 칸을 연다.
        count.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          hideTip();
          dialog.dataset.cheeseEmoEditing = "1";
          setPanel(dialog, true);
        });
        title.appendChild(count);
      }
      const text = `${visible}/${recentMax}`;
      if (count.textContent !== text) count.textContent = text;
    }
    renderTools(dialog, group, title);
    if (title) {
      watchTitle(title);
      renderPanel(dialog, title, group);
    }
    let empty = group.querySelector(".cheese-emo-empty");
    if (visible === 0) {
      if (!empty) {
        empty = document.createElement("div");
        empty.className = "cheese-emo-empty";
        empty.textContent = "최근 사용한 이모티콘이 없어요";
        group.appendChild(empty);
      }
    } else {
      empty?.remove();
    }
  }

  // 단추 줄은 제목(strong) 안 끝에 둔다. 제목을 줄바꿈 가능한 flex 로 바꿔, 채팅창이 좁으면
  // 제목 글자와 겹치지 않고 아래 줄로 내려간다(무리 위에 절대 위치로 두면 제목에 가려지고 겹쳤다).
  function renderTools(dialog, group, title) {
    const host = title || group;
    const editing = dialog.dataset.cheeseEmoEditing === "1";
    const panelOpen = dialog.dataset.cheeseEmoPanel === "1";
    const sig = `${editing ? 1 : 0}${autoClean ? 1 : 0}${panelOpen ? 1 : 0}`;
    let tools = host.querySelector(":scope > .cheese-emo-tools");
    if (tools?.dataset.sig === sig) return;
    if (!tools) {
      tools = document.createElement("span");
      tools.className = "cheese-emo-tools";
      host.appendChild(tools);
    }
    tools.dataset.sig = sig;
    tools.textContent = "";
    // 단추마다 아이콘과 글자를 함께 넣고, 좁을 때 하나씩 아이콘으로 바꾼다(fitTools).
    const mk = (label, icon, cls, tip, onClick) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `cheese-emo-btn ${cls}`;
      b.setAttribute("aria-label", label);
      b.dataset.cheeseEmoTip = tip || label;
      if (tip) b.dataset.cheeseEmoTipAlways = "1";
      b.innerHTML =
        `<svg class="cheese-emo-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[icon]}</svg>` +
        `<span class="cheese-emo-label"></span>`;
      b.querySelector(".cheese-emo-label").textContent = label;
      b.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        hideTip();
        onClick();
      });
      tools.appendChild(b);
    };
    // 자동 정리 칩: 눌러서 켜고 끈다(기본 끔이라 여기서 기능을 알아보고 켤 수 있게).
    mk(
      autoClean ? "자동 정리 중" : "자동 정리 꺼짐",
      "broom",
      `cheese-emo-chip${autoClean ? " is-on" : ""}`,
      AUTO_CLEAN_TIP,
      () => toggleAutoClean(dialog),
    );
    if (editing) {
      // 크기·최대 개수 칸 열기: 늘 아이콘이다(fitTools 가 글자로 되돌리지 않는다).
      mk(PANEL_LABEL, "sliders", `is-icon is-fixed-icon${panelOpen ? " is-on" : ""}`, PANEL_LABEL,
        () => setPanel(dialog, !panelOpen));
      tools.lastChild.setAttribute("aria-expanded", String(panelOpen));
      mk("전체 삭제", "trash", "is-danger", "", () => clearAll(dialog));
      mk("완료", "check", "is-primary", "", () => setEditing(dialog, false));
    } else {
      mk("편집", "pencil", "", "", () => setEditing(dialog, true));
    }
  }

  // 한 줄에 글자로 다 들어가면 글자. 넘치면 자동 정리 칩 → 전체 삭제 → 완료(편집) 차례로 하나씩
  // 아이콘으로 바꾸고, 모두 아이콘이어도 넘치면 다시 글자로 아랫줄에 둔다.
  function fitTools(title, tools) {
    const count = title.querySelector(".cheese-emo-count");
    const wrapped = () => {
      const a = (count || title).getBoundingClientRect();
      const b = tools.getBoundingClientRect();
      return b.top >= a.bottom - 2;
    };
    const btns = Array.from(tools.querySelectorAll(".cheese-emo-btn:not(.is-fixed-icon)"));
    const order = [
      btns.find((b) => b.classList.contains("cheese-emo-chip")),
      btns.find((b) => b.classList.contains("is-danger")),
      ...btns.filter((b) => !b.classList.contains("cheese-emo-chip") && !b.classList.contains("is-danger")),
    ].filter(Boolean);
    const setText = () => {
      for (const b of btns) b.classList.remove("is-icon");
      tools.dataset.mode = "text";
    };
    setText();
    if (!wrapped()) return;
    for (let i = 0; i < order.length; i += 1) {
      order[i].classList.add("is-icon");
      tools.dataset.mode = i === order.length - 1 ? "icon" : "partial";
      if (!wrapped()) return;
    }
    setText();
    // 아랫줄에 글자로 내려도 제목 폭을 넘으면(아주 좁은 채팅창) 같은 차례로 아이콘으로 바꾼다.
    const overflow = () => tools.getBoundingClientRect().right > title.getBoundingClientRect().right + 1;
    for (const b of order) {
      if (!overflow()) return;
      b.classList.add("is-icon");
    }
  }

  // 칸의 이름 줄(이름 · 이전값 · 치지직 기본값)이 한 줄에 안 들어가면 '이전값'을 아이콘으로 바꾼다.
  function fitPanel(panel) {
    for (const row of panel.querySelectorAll(".cheese-emo-plabel")) {
      const prev = row.querySelector(".cheese-emo-prev");
      if (!prev) continue;
      prev.classList.remove("is-icon");
      if (prev.hidden) continue;
      const name = row.querySelector(".cheese-emo-pname").getBoundingClientRect();
      const preset = row.querySelector(".cheese-emo-preset").getBoundingClientRect();
      const wrapped = preset.top >= name.bottom - 2 || prev.getBoundingClientRect().top >= name.bottom - 2;
      if (wrapped || row.scrollWidth > row.clientWidth + 1) prev.classList.add("is-icon");
    }
  }

  async function toggleAutoClean(dialog) {
    autoClean = !autoClean;
    refresh(dialog);
    try {
      const data = await chrome.storage.local.get(FEATURE_HIDDEN_KEY);
      const flags = { ...(data?.[FEATURE_HIDDEN_KEY] || {}) };
      flags.chatEmoticonAutoClean = autoClean;
      await chrome.storage.local.set({ [FEATURE_HIDDEN_KEY]: flags });
    } catch {}
  }

  // ── 툴팁(title 대신 직접 그린다) ────────────────────────────────────────
  // 창 안에 붙여 치지직 테마(.theme_dark) 범위 안에 있게 한다. ⚠ fixed 로 두면 안 된다 — 치지직 본문
  // section 에 transform 이 걸려 있어 fixed 의 기준이 그 section 이 되고, 툴팁이 그만큼 아래로 밀려
  // 단추를 가렸다. 창(position: absolute) 기준 absolute 로 놓는다.
  let tipEl = null;
  let tipTarget = null;
  function showTip(target) {
    const text = target.dataset.cheeseEmoTip;
    const dialog = target.closest(DIALOG_SEL);
    if (!text || !dialog) return;
    // 단추의 글자 말풍선은 그 단추가 아이콘으로 보일 때만 띄운다.
    if (!target.dataset.cheeseEmoTipAlways && target.classList.contains("cheese-emo-btn") &&
      !target.classList.contains("is-icon")) return;
    if (!tipEl) {
      tipEl = document.createElement("div");
      tipEl.className = "cheese-emo-tooltip";
      tipEl.setAttribute("role", "tooltip");
    }
    if (tipEl.parentElement !== dialog) dialog.appendChild(tipEl);
    tipEl.textContent = text;
    tipEl.hidden = false;
    tipTarget = target;
    const r = target.getBoundingClientRect();
    const t = tipEl.getBoundingClientRect();
    const d = dialog.getBoundingClientRect();
    let left = r.left + r.width / 2 - t.width / 2;
    left = Math.max(8, Math.min(window.innerWidth - t.width - 8, left));
    let top = r.top - t.height - 6;
    if (top < 8) top = r.bottom + 6;
    tipEl.style.left = `${Math.round(left - d.left - dialog.clientLeft)}px`;
    tipEl.style.top = `${Math.round(top - d.top - dialog.clientTop)}px`;
  }
  function hideTip() {
    if (tipEl) tipEl.hidden = true;
    tipTarget = null;
  }
  document.addEventListener("mouseover", (e) => {
    const t = e.target instanceof Element ? e.target.closest("[data-cheese-emo-tip]") : null;
    if (t === tipTarget) return;
    if (!t) {
      if (tipTarget) hideTip();
      return;
    }
    if (t.closest("[data-cheese-emo-dragging]")) return;
    showTip(t);
  }, true);

  function setEditing(dialog, on) {
    if (on) dialog.dataset.cheeseEmoEditing = "1";
    else {
      delete dialog.dataset.cheeseEmoEditing;
      delete dialog.dataset.cheeseEmoPanel;
      dialog._cheeseEmoPendingMax = null;
    }
    refresh(dialog);
  }

  // ── 크기·최대 개수 칸(편집 중 제목 아래에 펼친다) ────────────────────────
  // 크기는 움직이는 대로 바로 반영·저장한다. 최대 개수는 지금 보이는 것이 지워지지 않으면 바로
  // 저장하고, 지워지면 지워질 칸을 표시한 채 '적용'을 기다린다(닫으면 원래 값).
  function setPanel(dialog, open) {
    if (open) {
      dialog.dataset.cheeseEmoPanel = "1";
      const area = dialog.querySelector("#emoji_area");
      if (area) area.scrollTop = 0;
    } else delete dialog.dataset.cheeseEmoPanel;
    dialog._cheeseEmoPendingMax = null;
    refresh(dialog);
  }

  function saveSetting(key, value) {
    try {
      void chrome.storage.local.set({ [key]: value });
    } catch {}
  }

  function renderPanel(dialog, title, group) {
    let panel = title.querySelector(":scope > .cheese-emo-panel");
    if (dialog.dataset.cheeseEmoPanel !== "1" || dialog.dataset.cheeseEmoEditing !== "1") {
      panel?.remove();
      return;
    }
    if (!panel) {
      panel = document.createElement("span");
      panel.className = "cheese-emo-panel";
      const prevBtn = (k) =>
        `<button type="button" class="cheese-emo-prev" data-emo-prev="${k}" data-cheese-emo-tip-always="1">` +
        `<svg class="cheese-emo-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS.rotate}</svg>` +
        `<span class="cheese-emo-label">이전값</span></button>`;
      panel.innerHTML = `
        <span class="cheese-emo-prow"><span class="cheese-emo-plabel"><span class="cheese-emo-pname">이모티콘 크기</span>${prevBtn("size")}
            <button type="button" class="cheese-emo-preset" data-emo-reset="size">치지직 ${SIZE_DEFAULT}px</button></span>
          <span class="cheese-emo-pctrl"><input type="range" min="${SIZE_MIN}" max="${SIZE_MAX}" step="2" data-emo-size aria-label="이모티콘 크기"><b data-emo-size-val></b></span></span>
        <span class="cheese-emo-prow"><span class="cheese-emo-plabel"><span class="cheese-emo-pname">최근 이모티콘 최대 개수</span>${prevBtn("max")}
            <button type="button" class="cheese-emo-preset" data-emo-reset="max">치지직 ${CHZZK_LIMIT}개</button></span>
          <span class="cheese-emo-pctrl"><input type="range" min="${MAX_MIN}" max="${MAX_MAX}" step="1" data-emo-max aria-label="최근 이모티콘 최대 개수"><b data-emo-max-val></b></span>
          <span class="cheese-emo-phelp" data-emo-help>치지직 한도(50개)보다 많이 남깁니다</span>
          <span class="cheese-emo-pwarn" data-emo-warn><span data-emo-warn-text></span><button type="button" class="cheese-emo-papply" data-emo-apply>적용</button></span></span>`;
      // 방향키 등이 치지직 단축키로 새지 않게 칸 안의 입력은 여기서 멈춘다.
      for (const type of ["keydown", "keyup", "click", "pointerdown"]) {
        panel.addEventListener(type, (e) => e.stopPropagation());
      }
      // 슬라이더는 끄는 동안 값이 여러 번 바뀐다. 끌기 시작한 값을 잡아 두었다가 놓을 때(change) 이전값으로 남긴다.
      const sizeInput0 = panel.querySelector("[data-emo-size]");
      const maxInput0 = panel.querySelector("[data-emo-max]");
      let sizeStart = null;
      let maxStart = null;
      for (const type of ["pointerdown", "keydown"]) {
        sizeInput0.addEventListener(type, () => { sizeStart ??= emoSize; });
        maxInput0.addEventListener(type, () => { maxStart ??= recentMax; });
      }
      sizeInput0.addEventListener("input", (e) => setSizeLive(dialog, e.target.value));
      maxInput0.addEventListener("input", (e) => setMaxDraft(dialog, e.target.value));
      sizeInput0.addEventListener("change", () => {
        if (sizeStart != null && emoSize !== sizeStart) prevSize = sizeStart;
        sizeStart = null;
        refresh(dialog);
      });
      maxInput0.addEventListener("change", () => {
        if (maxStart != null && recentMax !== maxStart) prevMax = maxStart;
        maxStart = null;
        refresh(dialog);
      });
      panel.querySelector('[data-emo-reset="size"]').addEventListener("click", () => setSizeLive(dialog, SIZE_DEFAULT, true));
      panel.querySelector('[data-emo-reset="max"]').addEventListener("click", () => setMaxDraft(dialog, CHZZK_LIMIT, true));
      panel.querySelector('[data-emo-prev="size"]').addEventListener("click", () => {
        if (prevSize != null) setSizeLive(dialog, prevSize, true);
      });
      panel.querySelector('[data-emo-prev="max"]').addEventListener("click", () => {
        if (prevMax != null) setMaxDraft(dialog, prevMax, true);
      });
      panel.querySelector("[data-emo-apply]").addEventListener("click", () => applyPendingMax(dialog));
      title.appendChild(panel);
    }
    const sizeInput = panel.querySelector("[data-emo-size]");
    const maxInput = panel.querySelector("[data-emo-max]");
    const draft = dialog._cheeseEmoPendingMax ?? recentMax;
    if (document.activeElement !== sizeInput) sizeInput.value = String(emoSize);
    if (document.activeElement !== maxInput) maxInput.value = String(draft);
    // ⚠ 글자는 달라졌을 때만 넣는다. 같은 값이라도 넣으면 창 감시(MutationObserver)가 다시 깨어
    //   refresh → renderPanel 이 끝없이 돈다.
    const setText = (sel, text) => {
      const el = panel.querySelector(sel);
      if (el.textContent !== text) el.textContent = text;
    };
    setText("[data-emo-size-val]", `${emoSize}px`);
    setText("[data-emo-max-val]", `${draft}개`);
    const showPrev = (k, prev, cur, unit) => {
      const b = panel.querySelector(`[data-emo-prev="${k}"]`);
      const on = prev != null && prev !== cur;
      b.hidden = !on;
      const tip = on ? `이전값 ${prev}${unit}` : "";
      if (b.dataset.cheeseEmoTip !== tip) b.dataset.cheeseEmoTip = tip;
      b.setAttribute("aria-label", tip || "이전값");
    };
    showPrev("size", prevSize, emoSize, "px");
    showPrev("max", prevMax, draft, "개");
    fitPanel(panel);
    panel.querySelector("[data-emo-help]").hidden = draft <= CHZZK_LIMIT;
    const drops = group.querySelectorAll("li[data-cheese-emo-drop]").length;
    const warn = panel.querySelector("[data-emo-warn]");
    warn.hidden = !drops;
    if (drops) {
      const visible = recentItems(group).filter((li) => !li.hasAttribute("data-cheese-emo-hide")).length;
      const warnText = panel.querySelector("[data-emo-warn-text]");
      const html = `지금 ${visible}개 중 <b>${drops}개</b>가 지워집니다`;
      if (warnText.innerHTML !== html) warnText.innerHTML = html;
    }
  }

  let sizeSaveTimer = 0;
  function setSizeLive(dialog, value, record = false) {
    const v = normalizeEmoticonSize(value);
    if (record && v !== emoSize) prevSize = emoSize;
    emoSize = v;
    applySizeStyle();
    refresh(dialog);
    clearTimeout(sizeSaveTimer);
    sizeSaveTimer = setTimeout(() => saveSetting(SIZE_KEY, emoSize), 250);
  }

  function setMaxDraft(dialog, value, record = false) {
    const v = normalizeRecentMax(value);
    const list = readRecent() || [];
    const group = dialog.querySelector("#recent_emoticon");
    const visibleIds = new Set(group ? recentItems(group)
      .filter((li) => !li.hasAttribute("data-cheese-emo-hide")).map(liEmojiId) : []);
    // 새 개수 밖으로 밀려나는 것 중 지금 보이는 것이 있는지(숨은 못 쓰는 이모티콘만 밀리면 바로 저장).
    const dropsVisible = list.slice(v).some((e) => visibleIds.has(e?.emojiId));
    if (dropsVisible) {
      dialog._cheeseEmoPendingMax = v;
    } else {
      dialog._cheeseEmoPendingMax = null;
      commitMax(v, record);
    }
    refresh(dialog);
  }

  function commitMax(v, record = false) {
    if (record && v !== recentMax) prevMax = recentMax;
    recentMax = v;
    saveSetting(MAX_KEY, v);
    postMaxToMain();
    trimToMax();
  }

  function applyPendingMax(dialog) {
    const v = dialog._cheeseEmoPendingMax;
    if (v == null) return;
    const before = readRecent() || [];
    const prevMax = recentMax;
    dialog._cheeseEmoPendingMax = null;
    commitMax(v, true);
    const removed = before.length - (readRecent() || []).length;
    refresh(dialog);
    showToast(dialog, {
      html: `최대 개수를 <b>${v}개</b>로 줄여 <b>${removed}개</b>를 지웠어요`,
      undo: () => {
        recentMax = prevMax;
        saveSetting(MAX_KEY, prevMax);
        postMaxToMain();
        const cur = readRecent() || [];
        writeRecent(mergeRestore(before, cur, Math.max(prevMax, before.length)));
        if (dialog.isConnected) refresh(dialog);
      },
      ms: UNDO_MS,
      countdown: true,
    });
  }

  // 편집 중에는 이모티콘을 눌러도 채팅에 넣지 않고 최근 목록에서 지운다. 치지직은 루트 컨테이너에서
  // 클릭을 받으므로 document 캡처 단계에서 막으면 닿지 않는다.
  document.addEventListener(
    "click",
    (e) => {
      const t = e.target instanceof Element ? e.target : null;
      const li = t?.closest('#recent_emoticon ul[class*="_list_"] > li');
      if (!li) return;
      const dialog = li.closest(DIALOG_SEL);
      if (!dialog || dialog.dataset.cheeseEmoEditing !== "1" || !active()) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const id = liEmojiId(li);
      const list = readRecent();
      if (!list) return;
      const index = list.findIndex((x) => x?.emojiId === id);
      if (index < 0) return;
      const [entry] = list.splice(index, 1);
      writeRecent(list);
      deletedStack.push({ entry, index });
      refresh(dialog);
      showDeleteUndo(dialog);
    },
    true,
  );

  // 하나씩 지운 것은 지운 차례대로 쌓아, 마지막에 지운 것부터 하나씩 원래 자리에 되돌린다.
  // 알림 줄이 사라지면(15초·다른 알림·창 닫힘) 쌓인 것도 버린다.
  const deletedStack = [];
  function restoreDeleted({ entry, index }) {
    const cur = readRecent() || [];
    if (cur.some((e) => e?.emojiId === entry.emojiId)) return;
    cur.splice(Math.min(index, cur.length), 0, entry);
    writeRecent(cur);
  }

  function showDeleteUndo(dialog) {
    const top = deletedStack.at(-1);
    if (!top) return;
    const n = deletedStack.length;
    showToast(dialog, {
      html: `<img class="cheese-emo-toast-img" alt="">이모티콘을 지웠어요${n > 1 ? ` <small>되돌릴 수 있는 것 ${n}개 · 마지막에 지운 것부터</small>` : ""}`,
      img: top.entry.imageUrl,
      undo: () => {
        const item = deletedStack.pop();
        if (item) restoreDeleted(item);
        if (dialog.isConnected) refresh(dialog);
        if (deletedStack.length && dialog.isConnected) showDeleteUndo(dialog);
      },
      onClose: () => {
        deletedStack.length = 0;
      },
      keepStack: true,
      ms: UNDO_MS,
      countdown: true,
    });
  }

  function clearAll(dialog) {
    const before = readRecent();
    if (!before || !before.length) return;
    writeRecent([]);
    refresh(dialog);
    showToast(dialog, {
      html: `최근 이모티콘 <b>${before.length}개</b>를 지웠어요`,
      undo: () => {
        const cur = readRecent() || [];
        writeRecent(mergeRestore(before, cur, Math.max(recentMax, CHZZK_LIMIT)));
        if (dialog.isConnected) refresh(dialog);
      },
      ms: UNDO_MS,
      countdown: true,
    });
  }

  // ── 자동 정리 ───────────────────────────────────────────────────────────
  async function loadPacks() {
    const hash = idHash();
    if (!hash) return null;
    if (packsCache && packsCache.hash === hash && Date.now() - packsCache.at < PACKS_TTL_MS) {
      return packsCache.content;
    }
    try {
      const res = await fetch(`https://api.chzzk.naver.com/service/v1/channels/${hash}/emoji-packs`, {
        credentials: "include",
        headers: { accept: "application/json" },
      });
      if (!res.ok) return null;
      const content = (await res.json())?.content;
      if (!content || !Array.isArray(content.emojiPacks)) return null;
      packsCache = { hash, at: Date.now(), content };
      return content;
    } catch {
      return null;
    }
  }

  // late=true 는 창을 열고 1.5초 뒤의 호출이다. 그때까지 최근 칸이 없으면 보일 게 하나도 없다고 본다.
  async function runAutoClean(dialog, late = false) {
    if (!autoClean || cleanedDialogs.has(dialog)) return;
    const list = readRecent();
    if (!list || !list.length) return;
    const group = dialog.querySelector("#recent_emoticon");
    if (!group && !late) return;
    cleanedDialogs.add(dialog);
    const rendered = new Set(group ? recentItems(group).map(liEmojiId) : []);
    const hidden = list.filter((e) => !rendered.has(e?.emojiId));
    if (!hidden.length) return;
    const content = await loadPacks();
    if (!content) return;
    const drop = new Map();
    for (const entry of hidden) {
      const reason = classifyHiddenEmoticon(entry, content);
      if (REASON_LABEL[reason]) drop.set(entry.emojiId, reason);
    }
    if (!drop.size) return;
    const before = readRecent();
    if (!before) return;
    const next = before.filter((e) => !drop.has(e?.emojiId));
    if (next.length === before.length) return;
    writeRecent(next);
    const counts = {};
    for (const reason of drop.values()) counts[reason] = (counts[reason] || 0) + 1;
    const detail = Object.keys(REASON_LABEL)
      .filter((k) => counts[k])
      .map((k) => `${REASON_LABEL[k]} ${counts[k]}`)
      .join(" · ");
    if (dialog.isConnected) {
      showToast(dialog, {
        html: `못 쓰게 된 이모티콘 <b>${before.length - next.length}개</b>를 정리했어요<small>${detail}</small>`,
        undo: () => {
          const cur = readRecent() || [];
          writeRecent(mergeRestore(before, cur, Math.max(recentMax, CHZZK_LIMIT)));
        },
        ms: CLEAN_TOAST_MS,
      });
    }
  }

  // ── 알림 줄 ─────────────────────────────────────────────────────────────
  // onClose 는 알림이 사라질 때(시간·다른 알림·되돌리기 끝·창 닫힘) 한 번 부른다. keepStack 이면
  // 다음 알림이 같은 쌓인 되돌리기를 이어 보여 주므로, 바꿔 그릴 때는 onClose 를 부르지 않는다.
  function showToast(dialog, { html, img, undo, ms, countdown, onClose, keepStack }) {
    const prev = dialog.querySelector(".cheese-emo-toast");
    if (prev) prev._cheeseClose?.(keepStack && prev._cheeseKeepStack);
    const toast = document.createElement("div");
    toast.className = "cheese-emo-toast";
    toast._cheeseKeepStack = Boolean(keepStack);
    const text = document.createElement("span");
    text.innerHTML = html;
    const image = text.querySelector(".cheese-emo-toast-img");
    if (image) {
      if (img) image.src = img;
      else image.remove();
    }
    toast.appendChild(text);
    let left = Math.round(ms / 1000);
    let timer = 0;
    let closed = false;
    const close = (handover = false) => {
      if (closed) return;
      closed = true;
      clearInterval(timer);
      toast.remove();
      if (!handover) onClose?.();
    };
    toast._cheeseClose = close;
    if (undo) {
      // 되돌리기: 글자(좁으면 rotate-ccw 아이콘, CSS 컨테이너 쿼리) + 남은 초.
      const b = document.createElement("button");
      b.type = "button";
      b.className = "cheese-emo-undo";
      b.setAttribute("aria-label", "되돌리기");
      b.innerHTML =
        `<svg class="cheese-emo-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS.rotate}</svg>` +
        `<span class="cheese-emo-label">되돌리기</span><span class="cheese-emo-sec"></span>`;
      const sec = b.querySelector(".cheese-emo-sec");
      const label = () => {
        const t = countdown ? ` (${left})` : "";
        if (sec.textContent !== t) sec.textContent = t;
      };
      label();
      b.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        // 쌓인 되돌리기는 undo 가 다음 것을 다시 그리므로 넘겨준다(onClose 로 비우지 않게).
        close(Boolean(keepStack));
        undo();
        if (keepStack && !dialog.querySelector(".cheese-emo-toast")) onClose?.();
      });
      toast.appendChild(b);
      timer = setInterval(() => {
        left -= 1;
        if (left <= 0 || !toast.isConnected) close();
        else label();
      }, 1000);
    } else {
      timer = setTimeout(close, ms);
    }
    const x = document.createElement("button");
    x.type = "button";
    x.className = "cheese-emo-toast-x";
    x.setAttribute("aria-label", "닫기");
    x.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS.x}</svg>`;
    x.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      close();
    });
    toast.appendChild(x);
    dialog.appendChild(toast);
  }

  // ── 높이 ────────────────────────────────────────────────────────────────
  function setDialogHeight(dialog, px) {
    if (px == null) {
      dialog.style.removeProperty("--cheese-emo-h");
      dialog.removeAttribute("data-cheese-emo-h");
      return;
    }
    const v = `${Math.round(px)}px`;
    if (dialog.style.getPropertyValue("--cheese-emo-h") !== v) dialog.style.setProperty("--cheese-emo-h", v);
    if (!dialog.hasAttribute("data-cheese-emo-h")) dialog.setAttribute("data-cheese-emo-h", "");
  }

  // 크기·최대 개수 칸이 열려 있으면 칸 아래 끝까지 한 번에 보이는 높이(창 위 머리·카테고리 줄 포함).
  function panelNeed(dialog, group) {
    const panel = group?.querySelector(".cheese-emo-panel");
    const area = dialog.querySelector("#emoji_area");
    if (!panel || !area) return 0;
    const a = area.getBoundingClientRect();
    const overhead = dialog.getBoundingClientRect().height - a.height;
    return Math.ceil(overhead + panel.getBoundingClientRect().bottom - a.top + area.scrollTop + 12);
  }

  function applyHeight(dialog, group) {
    if (dialog.dataset.cheeseEmoDragging === "1") return;
    // 칸이 열려 있는 동안만 직접 정한 높이(또는 치지직 높이)보다 키운다. 닫으면 원래 높이로 돌아간다.
    const need = panelNeed(dialog, group);
    if (manualHeight != null) {
      setDialogHeight(dialog, Math.max(manualHeight, need));
      return;
    }
    if (!autoHeight) {
      setDialogHeight(dialog, need > CHZZK_WINDOW_HEIGHT ? need : null);
      return;
    }
    // 최근 칸이 보일 때만 다시 잰다. 팩 화면에서는 그 높이를 그대로 둔다(창이 들썩이지 않게).
    const area = dialog.querySelector("#emoji_area");
    if (!group || !area) return;
    const overhead = dialog.getBoundingClientRect().height - area.getBoundingClientRect().height;
    const want = Math.max(
      CHZZK_WINDOW_HEIGHT,
      need,
      Math.ceil(overhead + group.getBoundingClientRect().height + AREA_BOTTOM_PAD),
    );
    setDialogHeight(dialog, want);
  }

  function addGrip(dialog) {
    if (dialog.querySelector(":scope > .cheese-emo-grip")) return;
    const grip = document.createElement("div");
    grip.className = "cheese-emo-grip";
    grip.dataset.cheeseEmoTip = GRIP_TIP;
    grip.dataset.cheeseEmoTipAlways = "1";
    grip.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const startY = e.clientY;
      const startH = dialog.getBoundingClientRect().height;
      const maxH = parseFloat(getComputedStyle(dialog).maxHeight) || HEIGHT_MAX;
      let last = startH;
      dialog.dataset.cheeseEmoDragging = "1";
      hideTip();
      grip.setPointerCapture?.(e.pointerId);
      const move = (ev) => {
        last = Math.min(maxH, Math.max(HEIGHT_MIN, startH + (startY - ev.clientY)));
        setDialogHeight(dialog, last);
      };
      const up = () => {
        grip.removeEventListener("pointermove", move);
        grip.removeEventListener("pointerup", up);
        grip.removeEventListener("pointercancel", up);
        delete dialog.dataset.cheeseEmoDragging;
        if (Math.abs(last - startH) >= 2) {
          manualHeight = normalizeWindowHeight(last);
          saveManualHeight(manualHeight);
          refresh(dialog);
        }
      };
      grip.addEventListener("pointermove", move);
      grip.addEventListener("pointerup", up);
      grip.addEventListener("pointercancel", up);
    });
    grip.addEventListener("dblclick", (e) => {
      e.preventDefault();
      e.stopPropagation();
      manualHeight = null;
      saveManualHeight(null);
      refresh(dialog);
    });
    dialog.appendChild(grip);
  }

  void loadSettings();
})();

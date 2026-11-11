// 치즈 플래터 - 수신함 '알림' 탭 종류별 보기
// 치지직 기본 '알림' 탭 목록 위에 칩 줄(전체·라이브·동영상·구독권 선물·커뮤니티·드롭스)을 두고, 고른 종류만 보이게 한다.
// 목록은 치지직 것을 그대로 두고 CSS 로 숨기기만 한다(누르면 읽음·이동되는 기본 동작이 그대로 남는다).
//
// 항목의 종류는 MAIN world 의 inboxNotifyType.js 가 li 에 붙인 data-cheese-noti-type 으로 안다.
// ⚠ 더 불러오기: 치지직은 목록 끝의 빈 div 를 IntersectionObserver(threshold 0.5)로 보다가 보이면 10개씩 더 받고,
//   받은 뒤 다시 지켜본다(수신함 번들 실측). 거른 뒤 끝이 계속 보이면 치지직이 알아서 이어 받고, 고른 종류가 화면을
//   채우면 멈춘다. 그래서 이 파일은 요청을 보내지 않는다.
(() => {
  "use strict";

  if (location.hostname !== "game.naver.com" || location.pathname !== "/notify") return;

  const FEATURE_HIDDEN_KEY = "cheeseFeatureHidden";
  const MASTER_ENABLED_KEY = "cheeseMasterEnabled";
  const BAR_ID = "cheese-inbox-noti-filter";
  const ON_ATTR = "data-cheese-noti-filter"; // inboxNotifyType.js 가 이걸 보고 종류를 붙인다
  const SHOW_ATTR = "data-cheese-noti-show"; // 고른 칩(없으면 전체)
  const TYPE_ATTR = "data-cheese-noti-type";
  const EMPTY_ATTR = "data-cheese-noti-empty";
  // [칩 키, 이름, 알림 종류]. CSS(inboxNotifyFilter.css)의 칩별 규칙과 같게 둔다.
  const CHIPS = [
    ["live", "라이브", "GLIVE_LIVE_OPEN"],
    ["video", "동영상", "GLIVE_VIDEO_UPLOAD"],
    ["gift", "구독권 선물", "CHZZK_SUBSCRIPTION_GIFT"],
    ["post", "커뮤니티", "CHZZK_FOLLOWING_CHANNEL_POST_CREATED"],
    ["drops", "드롭스", "CHZZK_DROPS_REWARD"],
  ];

  const isDark = new URLSearchParams(location.search).get("theme") === "dark";

  let enabled = false;
  let show = ""; // "" = 전체
  let observer = null;
  let ensureTimer = 0;

  const chipOf = (key) => CHIPS.find(([k]) => k === key) || null;

  function getNativeNodes() {
    const tabList = document.querySelector("#root [role='tablist']");
    if (!tabList) return {};
    const nativeTabs = [...tabList.querySelectorAll("button[role='tab']")].filter(
      (btn) => !String(btn.id || "").startsWith("cheese-"),
    );
    // 확장 탭(커뮤니티 소식·통나무파워·드롭스)의 section 도 같은 부모 아래에 있다. 치지직이 목록 칸을 새로 그리면
    // 그 뒤에 붙을 수 있어 '탭 줄 바로 다음'이 아니라 확장 것이 아닌 section 을 고른다.
    const section =
      [...(tabList.parentElement?.querySelectorAll(":scope > section") || [])].find(
        (node) => !String(node.id || "").startsWith("cheese-"),
      ) || null;
    return { tabList, nativeTabs, section };
  }

  // 지금 보고 있는 치지직 기본 탭(0 = 알림, 1 = 게임사 메시지). 처음에는 aria-selected 로, 그 뒤로는 누른 탭으로 안다.
  // ⚠ 확장 탭은 열릴 때 치지직 탭의 aria-selected 를 직접 false 로 바꾼다. 돌아와서 '알림'을 다시 누르면 React 는
  //   이미 선택된 탭이라 aria-selected 를 되돌리지 않아, 그 값만 보면 칩 줄이 숨은 채 남았다.
  let nativeIndex = -1;

  document.addEventListener(
    "click",
    (event) => {
      const btn = event.target?.closest?.("#root [role='tablist'] button[role='tab']");
      if (!btn || String(btn.id || "").startsWith("cheese-")) return;
      const index = getNativeNodes().nativeTabs?.indexOf(btn) ?? -1;
      if (index >= 0) nativeIndex = index;
      scheduleEnsure();
    },
    true,
  );

  // 치지직 기본 첫 탭('알림')을 보고 있을 때만 칩 줄을 보인다(게임사 메시지·확장 탭에서는 숨김).
  function onAlarmTab(nativeTabs) {
    const anyOursActive = document.querySelector(
      "#root [role='tablist'] button[role='tab'][id^='cheese-'][aria-selected='true']",
    );
    if (nativeIndex < 0) {
      const selected = nativeTabs.findIndex((btn) => btn.getAttribute("aria-selected") === "true");
      if (selected >= 0) nativeIndex = selected;
    }
    return !anyOursActive && nativeIndex === 0;
  }

  // 드롭스 탭 칩과 같은 글꼴(치지직 탭 글꼴)을 쓴다.
  function harvestTabFont(bar) {
    const tab = document.querySelector("#root [role='tab']:not([id^='cheese-inbox-'])");
    const font = tab ? getComputedStyle(tab).fontFamily : "";
    if (font && bar.style.getPropertyValue("--cheese-inbox-tab-font") !== font) {
      bar.style.setProperty("--cheese-inbox-tab-font", font);
    }
  }

  function barHtml() {
    const chip = (key, label) =>
      `<button type="button" class="cheese-noti-filter-chip" data-noti-chip="${key}" aria-pressed="${show === key}">${label}</button>`;
    return (
      `<div class="cheese-noti-filter-chips" role="group" aria-label="알림 종류">` +
      chip("", "전체") +
      CHIPS.map(([key, label]) => chip(key, label)).join("") +
      `</div>` +
      `<p class="cheese-noti-filter-empty" hidden></p>`
    );
  }

  // 고른 종류가 하나도 없는 날짜 묶음(오늘·최근 일주일 …)은 머리째 숨기고, 전체가 비면 안내를 보인다.
  function updateEmpty() {
    const bar = document.getElementById(BAR_ID);
    const chip = chipOf(show);
    let visible = 0;
    for (const ul of new Set([...document.querySelectorAll(`li[${TYPE_ATTR}]`)].map((li) => li.parentElement))) {
      const box = ul?.parentElement;
      if (!box) continue;
      const count = chip ? ul.querySelectorAll(`:scope > li[${TYPE_ATTR}="${chip[2]}"]`).length : 1;
      visible += count;
      const empty = Boolean(chip) && count === 0;
      if (box.hasAttribute(EMPTY_ATTR) !== empty) box.toggleAttribute(EMPTY_ATTR, empty);
    }
    const note = bar?.querySelector(".cheese-noti-filter-empty");
    if (!note) return;
    const text = chip && visible === 0 ? `불러온 알림 중 '${chip[1]}' 알림이 없습니다.` : "";
    if (note.textContent !== text) note.textContent = text;
    note.hidden = !text;
  }

  function applyShow() {
    const root = document.documentElement;
    if (show) root.setAttribute(SHOW_ATTR, show);
    else root.removeAttribute(SHOW_ATTR);
    document.querySelectorAll(`#${BAR_ID} [data-noti-chip]`).forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.notiChip === show));
    });
    if (!show) {
      document.querySelectorAll(`[${EMPTY_ATTR}]`).forEach((el) => el.removeAttribute(EMPTY_ATTR));
    }
    updateEmpty();
  }

  function ensureUi() {
    if (!enabled) return;
    const { nativeTabs, section } = getNativeNodes();
    let bar = document.getElementById(BAR_ID);
    if (!section || !nativeTabs?.length) {
      bar?.remove();
      return;
    }
    if (!bar || bar.parentElement !== section) {
      bar?.remove();
      bar = document.createElement("div");
      bar.id = BAR_ID;
      bar.className = `cheese-noti-filter${isDark ? " is-dark" : ""}`;
      bar.innerHTML = barHtml();
      section.prepend(bar);
    }
    harvestTabFont(bar);
    // 머리·탭 줄은 화면 위에 고정이고, 목록 칸이 그 높이만큼 위 여백(89px)을 두고 스스로 스크롤한다(치지직 CSS 실측).
    // 칩 줄은 내려도 탭 줄 바로 아래에 남게 붙인다. 목록 칸이 스크롤 칸이면 sticky 기준이 이미 위 여백 아래라
    // top 0 이다(여백 높이를 주면 89px 더 내려가 첫 항목을 가렸다). 문서가 스크롤하면 탭 줄 아래 높이에 붙인다.
    const scrolls = /^(auto|scroll|hidden)$/.test(getComputedStyle(section).overflowY);
    const top = scrolls
      ? "0px"
      : `${Math.max(0, Math.round(getNativeNodes().tabList?.getBoundingClientRect().bottom || 0))}px`;
    if (bar.style.top !== top) bar.style.top = top;
    const visible = onAlarmTab(nativeTabs);
    if (bar.hidden === visible) bar.hidden = !visible;
    document.documentElement.classList.toggle("cheese-noti-filter-visible", visible);
    updateEmpty();
  }

  function scheduleEnsure() {
    if (ensureTimer) return;
    ensureTimer = window.setTimeout(() => {
      ensureTimer = 0;
      ensureUi();
    }, 80);
  }

  document.addEventListener("click", (event) => {
    const btn = event.target?.closest?.(`#${BAR_ID} [data-noti-chip]`);
    if (!btn) return;
    event.preventDefault();
    const next = btn.dataset.notiChip || "";
    if (next === show) return;
    show = next;
    applyShow();
    // 목록을 맨 위로 올려 고른 종류의 최신 알림부터 보이게 한다.
    getNativeNodes().section?.scrollTo?.({ top: 0 });
  });

  function setEnabled(next) {
    if (next === enabled) return;
    enabled = next;
    const root = document.documentElement;
    if (enabled) {
      root.setAttribute(ON_ATTR, "");
      applyShow();
      if (!observer && document.body) {
        // 항목이 늘거나 종류 표시가 붙을 때(MAIN), 탭을 바꿀 때 다시 맞춘다.
        observer = new MutationObserver((records) => {
          if (records.some((r) => r.type === "attributes" && r.attributeName === TYPE_ATTR)) updateEmpty();
          // 치지직(React)이 기본 탭을 선택으로 바꾼 것은 믿는다(확장이 남긴 false 만 믿지 않는다).
          for (const r of records) {
            if (r.attributeName !== "aria-selected" || r.target.getAttribute("aria-selected") !== "true") continue;
            const index = getNativeNodes().nativeTabs?.indexOf(r.target) ?? -1;
            if (index >= 0) nativeIndex = index;
          }
          scheduleEnsure();
        });
        observer.observe(document.body, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: [TYPE_ATTR, "aria-selected"],
        });
      }
      scheduleEnsure();
    } else {
      observer?.disconnect();
      observer = null;
      show = "";
      root.removeAttribute(ON_ATTR);
      root.removeAttribute(SHOW_ATTR);
      root.classList.remove("cheese-noti-filter-visible");
      document.getElementById(BAR_ID)?.remove();
      document.querySelectorAll(`[${EMPTY_ATTR}]`).forEach((el) => el.removeAttribute(EMPTY_ATTR));
    }
  }

  async function applyFlags() {
    let master = true;
    let hidden = null;
    try {
      const data = await chrome.storage.local.get([MASTER_ENABLED_KEY, FEATURE_HIDDEN_KEY]);
      master = data?.[MASTER_ENABLED_KEY] !== false;
      hidden = data?.[FEATURE_HIDDEN_KEY];
    } catch {}
    // 기본 켬(숨김 플래그가 true 일 때만 끈다).
    setEnabled(master && hidden?.inboxNotifyFilter !== true);
  }

  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (area === "local" && (changes[MASTER_ENABLED_KEY] || changes[FEATURE_HIDDEN_KEY])) {
      void applyFlags();
    }
  });

  void applyFlags();
})();

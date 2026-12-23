// 치즈 플래터 - 플레이어 버튼을 플레이어에서 바로 숨기기(공용 모듈).
//
// 처음부터 보이는 플레이어 버튼 8개를 우클릭으로 숨긴다. 버튼을 만드는 곳이 둘(MAIN: audioMixer.js·videoFilter.js,
// 격리 월드: content.js)이라 두 월드에 같은 파일을 싣는다. 여기에는 버튼 목록·문구·메뉴 줄·메뉴 조작만 두고,
// 저장과 숨긴 뒤 안내는 content.js 가 맡는다(MAIN 은 chrome.storage 를 쓸 수 없어 postMessage 로 부탁한다).
//
// ⚠ manifest 에서 격리 월드는 document_idle(content.js 앞), MAIN 은 document_start 에 싣는다. 둘을 같은 run_at 에 두면
//   Chrome 은 같은 파일을 한 번만 넣어 MAIN 에는 이 모듈이 없었다(실측: CheesePlayerButtonMenu 가 undefined).
//
// 멀티뷰 칸과 팝업 플레이어는 버튼 표시 설정이 따로라 메뉴·숨기기 줄·말풍선 안내를 모두 넣지 않는다.
// 둘 다 iframe 이므로 최상위 창인지로 가른다(주소의 표식은 프레임 안에서 이동하면 사라질 수 있다).
(() => {
  "use strict";

  const SOURCE = "cheese-player-button-menu";
  const CONTROLS_CLASS = "pzp-pc--controls";

  // 키는 cheeseFeatureHidden 의 키. tab 은 그 버튼의 '표시' 스위치가 실제로 있는 설정 탭이다.
  // effect 는 버튼을 기능까지 끌 때 함께 멈추는 것('적용 중'일 때만 알린다).
  const BUTTONS = Object.freeze({
    qualityButton: { name: "화질 바꾸기", tab: "player", tabName: "플레이어" },
    screenshotButton: { name: "스크린샷", tab: "player", tabName: "플레이어", shortcut: "Shift+S" },
    streamStats: { name: "스트림 정보", tab: "player", tabName: "플레이어", shortcut: "Shift+I" },
    tabMute: { name: "탭 음소거", tab: "player", tabName: "플레이어", shortcut: "Shift+M" },
    // 댓글 타임스탬프는 '끈 버튼은 단축키도 끄기'와 상관없이 재생바 마커까지 함께 사라진다.
    commentTimestamp: {
      name: "댓글 타임스탬프", tab: "vod", tabName: "다시보기", always: "재생바의 댓글 마커도 함께 숨겨집니다.",
    },
    liveSync: { name: "실시간 따라잡기", tab: "player", tabName: "플레이어", shortcut: "Shift+F", effect: "자동 따라잡기" },
    audioMixer: { name: "오디오 믹서", tab: "mixer", tabName: "오디오 믹서", shortcut: "Shift+A", effect: "적용 중인 소리 효과" },
    videoFilter: { name: "비디오 필터", tab: "filter", tabName: "비디오 필터", shortcut: "Shift+V", effect: "적용 중인 화면 필터" },
  });
  const isKey = (key) => typeof key === "string" && Object.prototype.hasOwnProperty.call(BUTTONS, key);

  const TOP_FRAME = window.top === window;
  // 일반 라이브·다시보기 플레이어인지.
  const allowed = () => TOP_FRAME && /^\/(?:live|video)\/[^/]+\/?$/.test(location.pathname);
  // 말풍선 안내. 상태에 따라 말풍선을 다시 쓰는 버튼도 늘 이 함수를 거쳐 안내가 사라지지 않게 한다.
  // ⚠ 주소는 보지 않는다. 미니 플레이어로 다른 화면에 있는 동안 다시 쓴 말풍선이 라이브로 돌아와도 남는다.
  // 안내는 둘째 줄에 둔다(audioMixer.css 가 줄바꿈을 살린다). 한 줄로 이으면 말풍선이 길어 플레이어 오른쪽 끝에서 잘렸다.
  const tip = (text) => (TOP_FRAME ? `${text}\n우클릭 메뉴` : text);

  // 오른쪽 묶음의 말풍선은 버튼 가운데에 맞춰 떠서, 전체 화면 버튼 앞처럼 끝에 가까우면 플레이어 밖으로 나가 잘린다
  // (실측 1440px 전체 화면: 스트림 정보 39px·화질 13px). 넘는 만큼만 안쪽으로 민다. 위치(transform)는 치지직 것이라
  // 따로 더해지는 translate 를 쓴다. 전체 화면에서는 버튼 묶음이 커져 있어 배율로 나눈다.
  const TIP_EDGE_PX = 8;
  function fitTip(btn) {
    const tooltip = btn.querySelector(".pzp-button__tooltip");
    const root = btn.closest(".pzp-pc");
    if (!tooltip || !root) return;
    const rect = tooltip.getBoundingClientRect();
    if (!rect.width) return; // 아직 안 보임
    const scale = rect.width / (tooltip.offsetWidth || rect.width) || 1;
    const now = parseFloat(tooltip.style.translate) || 0;
    const over = rect.right - now * scale - (root.getBoundingClientRect().right - TIP_EDGE_PX);
    const next = over > 0 ? `${-Math.ceil(over / scale)}px` : "";
    if (tooltip.style.translate !== next) tooltip.style.translate = next;
  }

  // 숨긴 뒤 안내 문구. disableHidden = 설정 '끈 버튼은 단축키도 끄기'.
  // - 켜짐: 믹서는 그래프를 떼고(teardownGraph), 필터는 화면 보정을 걷고(clearFilter), 따라잡기는 지연 감시를
  //   멈춰(stopSyncCheck) 자동 따라잡기도 멈춘다.
  // - 꺼짐: 버튼만 CSS 로 가려 기능·단축키는 그대로다. 버튼 없이 효과가 남으므로 적용 중이면 알려 준다.
  function noticeText(key, { active = false, disableHidden = true } = {}) {
    const info = BUTTONS[key];
    if (!info) return null;
    const effect = active ? info.effect || "" : "";
    let detail = info.always || "";
    if (info.shortcut && disableHidden) {
      detail = effect ? `단축키(${info.shortcut})와 ${effect}도 함께 꺼집니다.` : `단축키(${info.shortcut})도 함께 꺼집니다.`;
    } else if (info.shortcut && effect) {
      detail = `단축키(${info.shortcut})와 ${effect}는 그대로 동작합니다.`;
    }
    return {
      title: `${info.name} 버튼을 숨겼습니다.`,
      detail,
      where: `설정 > ${info.tabName}에서 다시 켤 수 있습니다.`,
    };
  }

  function post(type, key, extra = {}) {
    if (!isKey(key)) return;
    window.postMessage({ source: SOURCE, type, key, ...extra }, "*");
  }

  // ── 메뉴 줄 ─────────────────────────────────────────────────────────────
  const HIDE_ICON =
    `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.7 5.1A9.8 9.8 0 0 1 12 5c5 0 8.6 3.6 10 7a13 13 0 0 1-2.2 3.4M6.6 6.6A12.6 12.6 0 0 0 2 12c1.4 3.4 5 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18"/></svg>`;
  const SETTINGS_ICON =
    `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 7h-9M14 17H5"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/></svg>`;
  function rowsHtml({ settings = false } = {}) {
    const row = (attr, icon, label) =>
      `<button type="button" class="cheese-sync-menu-item cheese-button-hide-item" ${attr} role="menuitem">` +
      `<span class="cheese-sync-menu-check" aria-hidden="true">${icon}</span><span>${label}</span></button>`;
    return (
      row("data-cheese-button-hide", HIDE_ICON, "이 버튼 숨기기") +
      (settings ? row("data-cheese-button-settings", SETTINGS_ICON, "플레이어 버튼 설정…") : "")
    );
  }

  // 메뉴 위의 누름·우클릭이 플레이어로 번지지 않게 한다(재생/일시정지·전체 화면·치지직 우클릭 메뉴).
  // click 은 문서 위임으로 메뉴 항목을 처리하는 곳(따라잡기)이 있어 고를 수 있게 둔다.
  function shield(el, { click = true } = {}) {
    for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "dblclick", "touchstart"]) {
      el.addEventListener(type, (e) => e.stopPropagation());
    }
    if (click) el.addEventListener("click", (e) => e.stopPropagation());
    el.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
  }

  // 줄 누르기. close 를 먼저 불러 메뉴를 닫고 content.js 에 맡긴다.
  function bindRows(container, key, { active = () => false, close = () => {} } = {}) {
    // 조절 패널은 내용을 다시 그려도 패널 요소는 그대로라, 맨 아랫줄 위의 누름은 여기서 골라 막는다.
    for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "dblclick", "contextmenu"]) {
      container.addEventListener(type, (e) => {
        if (!e.target.closest?.(".cheese-button-hide-foot")) return;
        if (type === "contextmenu") e.preventDefault();
        e.stopPropagation();
      });
    }
    container.addEventListener("click", (e) => {
      const hide = e.target.closest?.("[data-cheese-button-hide]");
      const settings = hide ? null : e.target.closest?.("[data-cheese-button-settings]");
      if (!hide && !settings) return;
      e.preventDefault();
      e.stopPropagation();
      const on = hide ? active() === true : false;
      // 키보드로 누르면(detail 0) 되돌리기 단추로 초점을 옮긴다. 버튼이 사라져 초점을 잃기 때문이다.
      const keyboard = e.detail === 0;
      close();
      if (hide) post("hide", key, { active: on, keyboard });
      else post("settings", key);
    });
  }

  // ── 메뉴 조작(바깥 클릭·Esc·방향키·페이지 이동·컨트롤 바) ─────────────────
  // keep/release 는 그 월드의 '컨트롤 바 붙잡기'. 마우스가 메뉴 위에 있거나 키보드로 쓰는 동안만 붙잡고,
  // 그 밖에 컨트롤 바가 사라지면 닫는다. 돌려주는 함수를 부르면 리스너를 모두 푼다.
  function control(menu, { btn, root, keyboard = false, close, place, keep, release }) {
    const path = location.pathname;
    let holding = false;
    let disposed = false;
    const hold = (on) => {
      if (holding === on) return;
      holding = on;
      if (on) keep?.(root);
      else release?.();
    };
    const items = () => [...menu.querySelectorAll("button:not([disabled])")];
    const swallowKeyup = (code) => {
      const onUp = (e) => {
        if (e.code !== code) return;
        window.removeEventListener("keyup", onUp, true);
        e.preventDefault();
        e.stopImmediatePropagation();
      };
      window.addEventListener("keyup", onUp, true);
    };
    const onKey = (e) => {
      const inside = menu.contains(document.activeElement);
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        close();
        if (keyboard) btn.focus?.({ preventScroll: true });
        return;
      }
      if (!inside || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "Tab") {
        // 메뉴를 닫고 버튼에서부터 다음(이전) 요소로 옮긴다.
        close();
        btn.focus?.({ preventScroll: true });
        return;
      }
      const list = items();
      const at = list.indexOf(document.activeElement);
      let next = null;
      if (e.key === "ArrowDown") next = list[(at + 1) % list.length];
      else if (e.key === "ArrowUp") next = list[(at - 1 + list.length) % list.length];
      else if (e.key === "Home") next = list[0];
      else if (e.key === "End") next = list[list.length - 1];
      else if (e.key !== "Enter" && e.key !== " ") return;
      // 방향키·스페이스는 플레이어의 음량·탐색·재생 단축키라 여기서 끝낸다.
      e.preventDefault();
      e.stopImmediatePropagation();
      hold(true);
      if (next) next.focus({ preventScroll: true });
      else if (!e.repeat) {
        swallowKeyup(e.code);
        list[at]?.click();
      }
    };
    const onDown = (e) => {
      if (!menu.contains(e.target)) close();
    };
    const onResize = () => requestAnimationFrame(() => !disposed && place?.());
    menu.addEventListener("pointerenter", () => hold(true));
    menu.addEventListener("pointerleave", () => hold(keyboard));
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("resize", onResize);
    // 붙잡는 다른 창이 클래스를 되돌릴 수 있어 한 박자 뒤에 다시 본다.
    const observer = new MutationObserver(() => {
      if (holding || root.classList.contains(CONTROLS_CLASS)) return;
      setTimeout(() => {
        if (!disposed && !holding && !root.classList.contains(CONTROLS_CLASS)) close();
      }, 0);
    });
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    // 페이지 이동·버튼 교체(다시 그리기, 좁을 때 숨김, 설정에서 끔).
    const timer = setInterval(() => {
      if (!menu.isConnected || !btn.isConnected || !btn.getClientRects().length || location.pathname !== path) close();
    }, 250);
    btn.classList.add("cheese-button-menu-open"); // 여는 동안 버튼 말풍선을 감춘다(메뉴 뒤로 비어져 나온다)
    if (keyboard) hold(true);
    // 초점을 옮겨야 방향키를 쓸 수 있고, 우클릭이 버튼에 남긴 초점(말풍선 고정)도 풀린다.
    items()[0]?.focus({ preventScroll: true });
    return () => {
      if (disposed) return;
      disposed = true;
      btn.classList.remove("cheese-button-menu-open");
      clearInterval(timer);
      observer.disconnect();
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("resize", onResize);
      hold(false);
    };
  }

  // 버튼 위쪽 가운데에 두되 플레이어 밖으로 나가지 않게 민다.
  function place(menu, btn, root) {
    const rootRect = root.getBoundingClientRect();
    const btnRect = btn.getBoundingClientRect();
    const bottom = rootRect.bottom - btnRect.top + 14;
    menu.style.bottom = `${bottom}px`;
    menu.style.maxHeight = `${Math.max(120, root.clientHeight - bottom - 8)}px`;
    const center = rootRect.right - (btnRect.left + btnRect.right) / 2 - menu.offsetWidth / 2;
    menu.style.right = `${Math.max(8, Math.min(center, root.clientWidth - menu.offsetWidth - 8))}px`;
  }

  // 메뉴 키(또는 Shift+F10). 맥에는 메뉴 키가 없어 Shift+F10 을 직접 받는다.
  const isMenuKey = (e) => e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey);
  // 키보드로 연 우클릭인지(마우스 우클릭은 button 2, 맥의 Ctrl+클릭은 ctrlKey).
  const isKeyboardContextMenu = (e) => e.button !== 2 && !e.ctrlKey;

  globalThis.CheesePlayerButtonMenu = Object.freeze({
    SOURCE, BUTTONS, KEYS: Object.freeze(Object.keys(BUTTONS)), isKey, allowed, tip, fitTip, noticeText,
    post, rowsHtml, shield, bindRows, control, place, isMenuKey, isKeyboardContextMenu,
  });
})();

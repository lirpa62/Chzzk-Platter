// document_start 조기 실행(ISOLATED). 저장된 설정(cheeseFeatureHidden)을 즉시 읽어
// '사이드바 숨김' 핵심 CSS 를 최대한 일찍 <style> 로 주입한다. content.js 는 document_idle
// 에 도는데(약 0.5~0.8s 지연), 그 사이 사이드바가 먼저 렌더되면 숨겨야 할 메뉴·섹션·원본
// 팔로우 목록이 잠깐 보였다 사라지는 깜빡임이 났다. 이 스크립트가 그 지연 구간을 메운다.
// content.js 가 나중에 완전한 규칙으로 같은 <style> id 를 덮으므로 충돌하지 않는다.
// ── 팝업 플레이어 음소거 상태 선반영 ────────────────────────────────────────
// 치지직 플레이어는 localStorage 의 'player-volume-muted' 로 초기 음소거를 정한다.
// 팝업 iframe 에는 사용자 활성화가 없어 소리 있는 자동재생이 차단되는데, 이 값을
// 플레이어가 읽기 전(document_start)에 맞춰두면 클릭 없이도 의도한 상태로 시작한다.
//
// ⚠ localStorage 는 origin 전체가 공유한다. 팝업이 쓴 값을 그대로 두면 본창·다음 방문의
// 음소거 상태까지 바뀐다. 그래서 '원래 값을 기억했다가 곧바로 되돌리는' 방식으로,
// 플레이어가 읽는 그 순간에만 우리 값이 보이게 한다. await 앞에서 동기로 처리해야
// document_start 시점을 놓치지 않는다.
(() => {
  "use strict";
  const MUTED_KEY = "player-volume-muted";
  try {
    if (window.top === window) return; // 최상위 문서는 대상 아님
    const params = new URLSearchParams(location.search);
    if (params.get("cheesePopup") !== "1") return; // 우리 팝업 프레임만
    const wantMuted = params.get("cheesePopupMuted") === "1";
    const prev = localStorage.getItem(MUTED_KEY);
    const next = wantMuted ? "true" : "false";
    if (prev === next) return; // 이미 같은 값 — 건드릴 필요 없음
    localStorage.setItem(MUTED_KEY, next);
    // 플레이어가 초기값을 읽은 뒤 원복한다(다른 탭·다음 방문에 영향 남기지 않기).
    const restore = () => {
      try {
        if (localStorage.getItem(MUTED_KEY) !== next) return; // 사용자가 바꿨으면 존중
        if (prev === null) localStorage.removeItem(MUTED_KEY);
        else localStorage.setItem(MUTED_KEY, prev);
      } catch {}
    };
    window.addEventListener("pagehide", restore, { once: true });
    setTimeout(restore, 10000);
  } catch {}
})();

(async () => {
  "use strict";
  const isClipEditorUrl = (value) => {
    try {
      const url = new URL(value, location.href);
      return (
        url.origin === "https://chzzk.naver.com" &&
        url.pathname.startsWith("/clip-editor")
      );
    } catch {
      return false;
    }
  };
  if (isClipEditorUrl(location.href)) return;
  try {
    if (isClipEditorUrl(window.top.location.href)) return;
  } catch {}
  if (window.top !== window && isClipEditorUrl(document.referrer)) return;

  try {
    const data = await chrome.storage.local.get("cheeseMasterEnabled");
    if (data?.cheeseMasterEnabled === false) return;
  } catch {}
  // content.js 의 SIDEBAR_HIDE_STYLE_ID 와 동일해야 나중에 자연스럽게 대체된다.
  const STYLE_ID = "cheese-sidebar-hide-style";
  const MV_ONLY_CLASS = "cheese-sb-services-mv-only";
  const FEATURE_KEY = "cheeseFeatureHidden";
  // 맨 위 메뉴 순서·멀티뷰 위치 — content.js 의 sidebarTopMenuOrderRules 와 같은 규칙을 먼저 넣어 기본 순서로
  // 잠깐 그려졌다가 바뀌는 깜빡임을 막는다.
  const MV_POSITION_KEY = "cheeseSidebarMultiviewPosition";
  const LB_POSITION_KEY = "cheeseSidebarLeaderboardPosition";
  const SERVICES_MODE_KEY = "cheeseSidebarServicesMode";
  const FEVER_MENU_KEY = "cheeseSidebarFeverMenu";
  const TOP_MENU_ORDER_KEY = "cheeseSidebarTopMenuOrder";
  const TOP_MENU_IDS = ["lives", "clips", "category", "schedule", "following", "cheezefarm", "multiview", "leaderboard", "services", "fever"];
  function topMenuOrderRules(value, multiviewInTop, leaderboardInTop = false, servicesInTop = false, feverInTop = false) {
    const saved = Array.isArray(value)
      ? value.filter((id, index) => TOP_MENU_IDS.includes(id) && value.indexOf(id) === index)
      : [];
    // 저장한 적이 없으면 리더보드는 팔로잉 바로 아래, 피버타임은 치즈팜 바로 위(content.js normalizeSidebarTopMenuOrder 와 같다).
    const placed = (id) => id === "leaderboard" || id === "fever";
    const order = saved.concat(TOP_MENU_IDS.filter((id) => !saved.includes(id) && !placed(id)));
    if (!saved.includes("leaderboard")) order.splice(order.indexOf("following") + 1, 0, "leaderboard");
    if (!saved.includes("fever")) order.splice(order.indexOf("cheezefarm"), 0, "fever");
    const ours = { multiview: multiviewInTop, leaderboard: leaderboardInTop, services: servicesInTop, fever: feverInTop };
    const shown = (id) => ours[id] !== false;
    const ids = order.filter(shown);
    const base = TOP_MENU_IDS.filter(shown);
    if (ids.join() === base.join()) return [];
    const list = 'aside#sidebar ul:has(> li > a[href="/lives"])';
    const rules = [list + "{display:flex!important;flex-direction:column!important}", list + ">li{order:100}"];
    ids.forEach((id, index) => {
      // 확장 바로가기(#cheese-sidebar-shortcuts)는 멀티뷰와 한 칸(같은 order, DOM 에서 멀티뷰 바로 뒤).
      const item =
        id === "multiview"
          ? "li#cheese-sidebar-multiview," + list + ">li#cheese-sidebar-shortcuts"
          : id === "leaderboard" || id === "services" || id === "fever"
          ? "li#cheese-sidebar-" + id
          : 'li:has(> a[href="/' + id + '"])';
      rules.push(list + ">" + item + "{order:" + index + "!important}");
    });
    return rules;
  }
  // content.js featureFlags 기본값과 의미 일치(true=숨김). 조기 단계라 '명시적으로 숨김
  // (true)'인 것만 처리하고, 기본 표시 항목은 건드리지 않는다.
  const MENU_HREFS = {
    "/lives": "sbLives",
    "/clips": "sbClips",
    "/category": "sbCategory",
    "/schedule": "sbSchedule",
    "/following": "sbFollowing",
    "/cheezefarm": "sbCheezefarm",
    "/partner": "sbPartner",
  };

  function buildRules(f, data) {
    const rules = [];
    if (!f || typeof f !== "object") f = {};
    // 0) 라벨 기반 섹션 숨김 마커(cheese-sb-hide)의 display:none 규칙. 이 규칙은 content.js
    //    가 늦게 주입하므로, 조기 옵저버가 붙인 클래스가 바로 먹도록 여기서 함께 넣는다.
    rules.push(`aside#sidebar .cheese-sb-hide{display:none!important}`);
    // 서비스 바로가기 숨김 + 멀티뷰 바로가기 표시: 멀티뷰 항목이 든 갈래만 남긴다(content.js 와 같은 규칙).
    rules.push(
      `aside#sidebar nav.${MV_ONLY_CLASS}>:not(:has(#cheese-sidebar-multiview,#cheese-sidebar-shortcuts)),` +
        `aside#sidebar nav.${MV_ONLY_CLASS} [class*="_title_"],` +
        `aside#sidebar nav.${MV_ONLY_CLASS} li:not(#cheese-sidebar-multiview):not(#cheese-sidebar-shortcuts){display:none!important}`,
    );
    // 1) 사이드바 전체 숨김.
    if (f.sidebar === true) {
      rules.push(
        `aside#sidebar{display:none!important}div#layout-body{padding-left:0!important;padding-right:0!important}`,
        `header#header button[aria-controls="navigation"]{display:none!important}`,
      );
      return rules; // 전체 숨김이면 세부 규칙 불필요.
    }
    // 2) 메뉴 항목 숨김(href 기반). :has 로 즉시 가려 깜빡임 없음. 파트너 등은 li 가 아니라
    //    nav 섹션일 수 있어, li·nav 조상을 모두 대상으로 한다(구조와 무관하게 숨김).
    const sel = [];
    Object.entries(MENU_HREFS)
      .filter(([, flag]) => f[flag] === true)
      .forEach(([href]) => {
        sel.push(`aside#sidebar li:has(> a[href="${href}"])`);
        sel.push(`aside#sidebar nav:has(> a[href="${href}"])`);
        sel.push(`aside#sidebar nav[class*="_section_"]:has(a[href="${href}"])`);
      });
    if (sel.length) rules.push(`${sel.join(",")}{display:none!important}`);
    rules.push(
      ...topMenuOrderRules(
        data[TOP_MENU_ORDER_KEY],
        data[MV_POSITION_KEY] === "top" && (f.sbMultiview !== true || f.sbShortcuts !== true),
        data[LB_POSITION_KEY] !== "services",
        data[SERVICES_MODE_KEY] === "group" && f.sbServices !== true,
        data[FEVER_MENU_KEY] !== false,
      ),
    );
    // 맨 위 메뉴로 옮긴 리더보드: 서비스 바로가기의 원래 항목은 숨긴다(content.js applySidebarHidden 과 같은 규칙).
    if (data[LB_POSITION_KEY] !== "services") {
      rules.push(
        `aside#sidebar li:not(#cheese-sidebar-leaderboard):has(> a[href^="/leader-board"]){display:none!important}`,
      );
    }
    // 3) 전용 팔로잉 목록 ON 이면 원본 팔로우 목록(ul)/더보기를 즉시 숨김.
    //    (content.js 의 html.cheese-cf-on 규칙과 동일 효과를, 클래스 없이 nav 범위로.)
    if (f.sbFollowCustom === true) {
      rules.push(
        `#sidebar nav:has(#cheese-custom-follow) ul[class*="_list_"]:not(.cheese-cf-list){display:none!important}`,
      );
    }
    return rules;
  }

  function inject(css) {
    let style = document.getElementById(STYLE_ID);
    if (!style) {
      style = document.createElement("style");
      style.id = STYLE_ID;
      style.dataset.cheeseEarly = "1"; // content.js 가 덮기 전 임시본 표시
      (document.head || document.documentElement).appendChild(style);
    }
    // 이미 content.js 가 완전판을 넣었으면(early 마커 없음) 건드리지 않는다.
    if (style.dataset.cheeseEarly !== "1") return;
    style.textContent = css;
  }

  // ── 라벨 기반 섹션 숨김(인기카테고리/방송일정/서비스바로가기/파트너 등) ──────────
  // 이 섹션들은 고정 href 가 없어 CSS 로 못 잡고, content.js 는 제목 텍스트를 읽어
  // 'cheese-sb-hide'(content.css 에 display:none 정적 규칙 있음) 클래스를 붙인다. 그런데
  // content.js(document_idle)가 늦어 사이드바가 먼저 뜨면 잠깐 보인다. 여기서 사이드바
  // nav 가 나타나는 즉시 라벨을 검사해 같은 클래스를 조기 부여한다(정적 CSS 라 즉시 숨김).
  const HIDE_CLASS = "cheese-sb-hide";
  // [라벨 부분일치 키워드, featureFlag] — content.js applySidebarSections 와 동일 기준.
  const LABEL_RULES = [
    ["인기카테고리", "sbPopularCategory"],
    ["방송일정", "sbBroadcastSchedule"],
    ["파트너", "sbPartner"],
    ["서비스바로가기", "sbServices"],
  ];
  let labelFlags = null; // 숨겨야 할 키워드 목록(설정 로드 후 채움)
  // 서비스 바로가기를 숨겨도 멀티뷰 바로가기는 남기는지(멀티뷰 바로가기 숨김이 꺼져 있으면 남긴다).
  let keepMultiviewInServices = false;

  function navLabel(nav) {
    // 접힌 새 사이드바는 섹션 제목 대신 nav aria-label만 남긴다. content.js와
    // 같은 기준으로 읽어 document_start 단계의 숨김 처리도 접힘 상태에서 유지한다.
    const ariaLabel = nav.getAttribute("aria-label") || "";
    const title = nav.querySelector('[class*="_title_"]');
    const titleText = title ? title.textContent || "" : "";
    let blind = "";
    nav.querySelectorAll(".blind").forEach((el) => {
      blind += " " + (el.textContent || "");
    });
    return (ariaLabel + " " + titleText + " " + blind).replace(/\s+/g, "");
  }

  // 사이드바 nav 를 하나라도 처리했으면 true(→ 옵저버 조기 해제 신호).
  function applyLabelHide() {
    if (!labelFlags || !labelFlags.length) return false;
    const sb = document.getElementById("sidebar");
    if (!sb) return false;
    const navs = sb.querySelectorAll('nav[class*="_section_"]');
    navs.forEach((nav) => {
      const label = navLabel(nav);
      for (const kw of labelFlags) {
        if (label.includes(kw)) {
          nav.classList.add(
            kw === "서비스바로가기" && keepMultiviewInServices ? MV_ONLY_CLASS : HIDE_CLASS,
          );
          break;
        }
      }
    });
    return navs.length > 0; // 섹션이 실제로 존재하면 처리 완료로 간주
  }

  let labelObserver = null;
  let labelTimer = 0;
  function stopLabelObserver() {
    if (labelObserver) {
      labelObserver.disconnect();
      labelObserver = null;
    }
    if (labelTimer) {
      clearTimeout(labelTimer);
      labelTimer = 0;
    }
  }
  function startLabelObserver() {
    if (!labelFlags || !labelFlags.length) return;
    applyLabelHide(); // 이미 있으면 즉시 1회 적용
    // ⚠ 첫 처리 후 바로 해제하면 안 된다 — 치지직 SPA 가 사이드바 nav 를 '재렌더'하면 새
    // nav 엔 클래스가 없어 다시 깜빡인다. content.js(document_idle)가 관리를 넘겨받을 때까지
    // (넉넉히 8초) 옵저버를 유지해 재렌더도 계속 잡는다. 콜백은 nav 등장 시에만 도는 가벼운
    // 처리라 부담이 작다. 8초 뒤엔 content.js 의 옵저버가 이어받으므로 해제한다.
    labelObserver = new MutationObserver((muts) => {
      for (const m of muts) {
        for (const node of m.addedNodes) {
          if (node.nodeType !== 1) continue;
          if (
            node.matches?.('nav[class*="_section_"]') ||
            node.querySelector?.('nav[class*="_section_"]')
          ) {
            applyLabelHide(); // 재렌더 대응(해제하지 않고 계속 감시)
            return; // 이 batch 는 처리했으니 나머지 mutation 은 건너뜀
          }
        }
      }
    });
    labelObserver.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
    // content.js 가 이어받는 시점(넉넉히 8초) 뒤 해제(무한 관찰 방지). pagehide 로도 해제.
    labelTimer = setTimeout(stopLabelObserver, 8000);
  }
  // 탭이 로드 중 닫히거나 이탈해도 확실히 정리(누수 방지).
  window.addEventListener("pagehide", stopLabelObserver, { once: true });

  try {
    chrome.storage.local.get([FEATURE_KEY, MV_POSITION_KEY, LB_POSITION_KEY, SERVICES_MODE_KEY, FEVER_MENU_KEY, TOP_MENU_ORDER_KEY], (data) => {
      if (chrome.runtime && chrome.runtime.lastError) return;
      const groupServices = data?.[SERVICES_MODE_KEY] === "group";
      const saved = data && data[FEATURE_KEY];
      // 서비스 바로가기를 맨 위 메뉴에 묶었으면 기능 설정을 저장한 적이 없어도 원래 구역을 숨겨야 한다.
      const f = saved && typeof saved === "object" ? saved : groupServices ? {} : saved;
      const rules = buildRules(f, data || {});
      if (rules.length) inject(rules.join("\n"));
      // 라벨 기반 숨김 대상 키워드 수집 후 옵저버 시작.
      if (f && typeof f === "object") {
        labelFlags = LABEL_RULES.filter(
          ([, flag]) => f[flag] === true || (flag === "sbServices" && groupServices),
        ).map(([kw]) => kw);
        // 멀티뷰를 맨 위 메뉴로 옮겼으면 서비스 바로가기는 통째로 숨긴다(content.js applySidebarSections 와 같음).
        //   확장 바로가기도 같은 자리라 둘 중 하나라도 보이면 남긴다.
        keepMultiviewInServices =
          (f.sbMultiview !== true || f.sbShortcuts !== true) && data[MV_POSITION_KEY] !== "top";
        if (labelFlags.length) startLabelObserver();
      }
    });
  } catch {
    /* storage 접근 실패 시 조용히 포기(content.js 가 결국 처리) */
  }
})();

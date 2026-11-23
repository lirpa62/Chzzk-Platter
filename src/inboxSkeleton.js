// 치즈 플래터 - 수신함(game.naver.com/notify) 탭 줄 자리 지키기
// 커뮤니티 소식·방송 변경·통나무파워·드롭스 탭이 붙기 전까지 그 자리를 치지직 탭 줄 스켈레톤과 같은 막대로 채운다.
//
// 수신함을 열면 치지직은 iframe 을 불러오는 동안 바깥 페이지에 덮개 스켈레톤을 보이고(그 덮개의 막대는
// content.js patchInboxLayerSkeleton 이 붙인다), 덮개가 걷히면 iframe 안에 실제 탭 줄이 보인다. 그런데
// 우리 탭은 탭 스크립트(document_idle)가 돈 뒤에야, 통나무파워는 로그인 확인까지 마친 뒤에야 붙어 탭 줄이
// 뒤늦게 늘어났다. 이 파일만 document_start 로 먼저 돌며 실제 탭 줄에 막대를 두고, 탭 스크립트가 take() 로
// 그 자리를 넘겨받거나, 탭을 만들지 않게 되면 settle() 로 걷는다. 15초가 지나도 남으면 스스로 걷는다.
(() => {
  "use strict";
  if (globalThis.CheeseInboxSkeleton) return;
  const ATTR = "data-cheese-skeleton-tab";
  const ORDER = { community: 1, livechange: 2, logpower: 3, drops: 4 };
  const TAB_IDS = {
    community: "cheese-inbox-community-tab",
    logpower: "cheese-inbox-logpower-tab",
    drops: "cheese-inbox-drops-tab",
    livechange: "cheese-inbox-livechange-tab",
  };
  // 막대 폭 = 탭 이름 폭에 가깝게(치지직 '알림' 44px, '게임사 메시지' 110px).
  const LABEL_WIDTH = { community: 84, logpower: 66, drops: 50, livechange: 66 };
  const GIVE_UP_MS = 15000;
  const isDark = new URLSearchParams(location.search).get("theme") === "dark";
  const wanted = new Set(); // 막대를 둘 탭(설정에서 켜진 것)
  let ready = false; // 설정을 읽었는가
  const settled = new Set(); // 탭 스크립트가 이어받았거나 만들지 않기로 한 탭

  const orderOf = (el) =>
    ORDER[el.getAttribute(ATTR)] || ORDER[el.getAttribute(`${ATTR}-real`)] || 0;

  // 같은 부모 안에서 커뮤니티 소식 → 방송 변경 → 통나무파워 → 드롭스 순서를 지킨다.
  function insertOrdered(parent, node, key) {
    const next = [...parent.children].find((el) => el !== node && orderOf(el) > ORDER[key]);
    parent.insertBefore(node, next || null);
  }

  function placeholder(key) {
    const tabList = document.querySelector("#root [role='tablist']");
    const nativeTab = tabList?.querySelector("button[role='tab']");
    if (!tabList || !nativeTab || tabList.querySelector(`:scope > [${ATTR}="${key}"]`)) return;
    const item = document.createElement("li");
    item.className = `${nativeTab.parentElement?.className || ""} cheese-inbox-skeleton-tab${isDark ? " is-dark" : ""}`.trim();
    item.setAttribute("role", "presentation");
    item.setAttribute("aria-hidden", "true");
    item.setAttribute(ATTR, key);
    item.innerHTML = `<span class="cheese-inbox-skeleton-label" style="width:${LABEL_WIDTH[key]}px"></span>`;
    insertOrdered(tabList, item, key);
  }

  function clear(key) {
    document.querySelectorAll(`[${ATTR}="${key}"]`).forEach((el) => el.remove());
  }

  let observer = null;
  let giveUpTimer = 0;
  function paint() {
    for (const key of wanted) {
      if (settled.has(key) || document.getElementById(TAB_IDS[key])) continue;
      placeholder(key);
    }
    // ⚠ 설정을 읽기 전에는 끄지 않는다. 빈 목록은 '모두 처리됨' 으로 판정돼, 페이지 시작 직후의 문서
    //   변화 한 번에 감시가 꺼지고 그 뒤 그려진 탭 줄에 막대를 두지 못했다(실기기).
    if (ready && [...wanted].every((key) => settled.has(key))) stop();
  }
  function stop() {
    observer?.disconnect();
    observer = null;
    clearTimeout(giveUpTimer);
  }

  // 탭 스크립트가 실제 탭(li)을 붙인다. 막대가 있으면 그 자리, 없으면 순서에 맞는 자리.
  function take(key, tabList, item) {
    settled.add(key);
    item.setAttribute(`${ATTR}-real`, key);
    const spot = tabList.querySelector(`:scope > [${ATTR}="${key}"]`);
    if (spot) spot.replaceWith(item);
    else insertOrdered(tabList, item, key);
    clear(key);
  }

  // 탭을 만들지 않게 됐다(꺼짐·비로그인) → 막대를 걷고 다시 붙이지 않는다.
  function settle(key) {
    settled.add(key);
    clear(key);
  }

  globalThis.CheeseInboxSkeleton = { ATTR, take, settle };

  if (location.hostname !== "game.naver.com" || location.pathname !== "/notify") return;
  observer = new MutationObserver(paint);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  giveUpTimer = setTimeout(() => {
    stop();
    for (const key of Object.keys(ORDER)) if (!settled.has(key)) clear(key);
  }, GIVE_UP_MS);
  // 설정만 읽어 켜진 탭의 막대를 바로 둔다(로그인 확인은 통나무파워 스크립트가 한다).
  (async () => {
    try {
      const data = await chrome.storage.local.get(["cheeseMasterEnabled", "cheeseFeatureHidden"]);
      if (data?.cheeseMasterEnabled === false) return stop();
      const hidden = data?.cheeseFeatureHidden || {};
      // 커뮤니티 소식은 기본 숨김이라 명시적으로 켠(false) 경우만, 통나무파워는 기본 표시.
      if (hidden.inboxCommunityNews === false) wanted.add("community");
      if (hidden.inboxLogPower !== true) wanted.add("logpower");
      // 드롭스도 기본 숨김이라 직접 켠(false) 경우만.
      if (hidden.inboxDrops === false) wanted.add("drops");
      // 방송 변경도 기본 숨김.
      if (hidden.inboxLiveChange === false) wanted.add("livechange");
      ready = true;
      if (!wanted.size) return stop();
      paint();
    } catch {
      stop();
    }
  })();
})();

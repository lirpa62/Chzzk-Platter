// 치즈 플래터 - 수신함 '알림' 탭 항목에 알림 종류 붙이기 (MAIN world)
// 수신함(game.naver.com/notify) 알림 목록의 각 li 에 data-cheese-noti-type="GLIVE_LIVE_OPEN" 같은 속성만 붙인다.
// 칩으로 거르는 일은 ISOLATED 쪽 inboxNotifyFilter.js 가 한다(이 속성과 CSS 로).
//
// 실측(2026-11-12, 콘솔 스니펫): 항목은 ul._wrapper_… > li > div 이고, li 바로 위 컴포넌트 props 의
// item.type 에 종류가 있다(치지직 응답의 notificationType 을 옮긴 값). 화면 요소에는 종류가 없고,
// React 내부 값(__reactFiber$…)은 페이지 world 에서만 보여 이 파일만 MAIN 에서 돈다.
// ⚠ 읽기만 한다. 치지직 함수는 부르지 않고, React 가 다루지 않는 data 속성 하나만 쓴다.
(() => {
  "use strict";

  if (location.hostname !== "game.naver.com" || location.pathname !== "/notify") return;

  const ON_ATTR = "data-cheese-noti-filter"; // ISOLATED 쪽이 기능을 켰을 때 <html> 에 붙인다
  const TYPE_ATTR = "data-cheese-noti-type";
  const TYPE_RE = /^[A-Z][A-Z0-9_]{2,63}$/;
  let fiberKey = "";
  let observer = null;
  let frame = 0;

  function fiberOf(el) {
    if (fiberKey && el[fiberKey]) return el[fiberKey];
    fiberKey = Object.keys(el).find((key) => key.startsWith("__reactFiber$")) || "";
    return fiberKey ? el[fiberKey] : null;
  }

  // li 위 세 단계 안에서 props.item.type 을 찾는다(실측은 바로 위 한 단계).
  function typeOf(li) {
    let fiber = fiberOf(li);
    for (let depth = 0; fiber && depth < 4; depth += 1, fiber = fiber.return) {
      const type = fiber.memoizedProps?.item?.type;
      if (typeof type === "string" && TYPE_RE.test(type)) return type;
    }
    return "";
  }

  function tagAll() {
    frame = 0;
    // React 가 같은 li 를 다른 항목에 다시 쓸 수 있어 매번 다시 맞춘다(수백 개 안쪽이라 가볍다).
    for (const li of document.querySelectorAll("#root section li")) {
      if (li.closest("[id^='cheese-']")) continue;
      const type = typeOf(li);
      if (type) {
        if (li.getAttribute(TYPE_ATTR) !== type) li.setAttribute(TYPE_ATTR, type);
      } else if (li.hasAttribute(TYPE_ATTR)) {
        li.removeAttribute(TYPE_ATTR);
      }
    }
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(tagAll);
  }

  function sync() {
    const on = document.documentElement.hasAttribute(ON_ATTR);
    if (on && !observer && document.body) {
      observer = new MutationObserver(schedule);
      observer.observe(document.body, { childList: true, subtree: true });
      schedule();
    } else if (!on && observer) {
      observer.disconnect();
      observer = null;
      document.querySelectorAll(`[${TYPE_ATTR}]`).forEach((el) => el.removeAttribute(TYPE_ATTR));
    }
  }

  new MutationObserver(sync).observe(document.documentElement, {
    attributes: true,
    attributeFilter: [ON_ATTR],
  });
  sync();
})();

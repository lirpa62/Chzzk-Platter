// 치즈 플래터 - 수신함 '알림' 탭 항목에 알림 종류 붙이기 (MAIN world)
// 수신함(game.naver.com/notify) 알림 목록의 각 li 에 data-cheese-noti-type="GLIVE_LIVE_OPEN" 같은 속성만 붙인다.
// 칩으로 거르는 일은 ISOLATED 쪽 inboxNotifyFilter.js 가 한다(이 속성과 CSS 로).
// 커뮤니티 새 글 알림에는 data-cheese-noti-post="채널/글 번호" 도 붙인다(펼쳐 읽기: inboxPostExpand.js).
//
// 실측(2026-11-12, 콘솔 스니펫): 항목은 ul._wrapper_… > li > div 이고, li 바로 위 컴포넌트 props 의
// item.type 에 종류가 있다(치지직 응답의 notificationType 을 옮긴 값). 화면 요소에는 종류가 없고,
// React 내부 값(__reactFiber$…)은 페이지 world 에서만 보여 이 파일만 MAIN 에서 돈다.
// 글 주소는 item.link 다(2026-12-25 실측: 응답의 landingPcUrl 을 옮긴 전체 주소,
// https://chzzk.naver.com/{채널}/community/detail/{글 번호}).
// ⚠ 읽기만 한다. 치지직 함수는 부르지 않고, React 가 다루지 않는 data 속성만 쓴다.
(() => {
  "use strict";

  if (location.hostname !== "game.naver.com" || location.pathname !== "/notify") return;

  // ISOLATED 쪽이 기능을 켰을 때 <html> 에 붙인다(종류별 칩, 커뮤니티 글 펼치기). 하나라도 있으면 돈다.
  const ON_ATTRS = ["data-cheese-noti-filter", "data-cheese-noti-expand"];
  const TYPE_ATTR = "data-cheese-noti-type";
  const POST_ATTR = "data-cheese-noti-post";
  const TYPE_RE = /^[A-Z][A-Z0-9_]{2,63}$/;
  const POST_TYPE = "CHZZK_FOLLOWING_CHANNEL_POST_CREATED";
  const POST_LINK_RE = /^https:\/\/chzzk\.naver\.com\/([0-9a-f]{32})\/community\/detail\/(\d{1,20})(?:[?#].*)?$/;
  let fiberKey = "";
  let observer = null;
  let frame = 0;

  function fiberOf(el) {
    if (fiberKey && el[fiberKey]) return el[fiberKey];
    fiberKey = Object.keys(el).find((key) => key.startsWith("__reactFiber$")) || "";
    return fiberKey ? el[fiberKey] : null;
  }

  // li 위 세 단계 안에서 종류가 있는 props.item 을 찾는다(실측은 바로 위 한 단계).
  function itemOf(li) {
    let fiber = fiberOf(li);
    for (let depth = 0; fiber && depth < 4; depth += 1, fiber = fiber.return) {
      const item = fiber.memoizedProps?.item;
      if (typeof item?.type === "string" && TYPE_RE.test(item.type)) return item;
    }
    return null;
  }

  function postOf(item) {
    const match = item?.type === POST_TYPE ? POST_LINK_RE.exec(String(item.link || "")) : null;
    return match ? `${match[1]}/${match[2]}` : "";
  }

  function setAttr(el, name, value) {
    if (value) {
      if (el.getAttribute(name) !== value) el.setAttribute(name, value);
    } else if (el.hasAttribute(name)) {
      el.removeAttribute(name);
    }
  }

  function tagAll() {
    frame = 0;
    // React 가 같은 li 를 다른 항목에 다시 쓸 수 있어 매번 다시 맞춘다(수백 개 안쪽이라 가볍다).
    for (const li of document.querySelectorAll("#root section li")) {
      if (li.closest("[id^='cheese-']")) continue;
      const item = itemOf(li);
      setAttr(li, TYPE_ATTR, item?.type || "");
      setAttr(li, POST_ATTR, postOf(item));
    }
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(tagAll);
  }

  function sync() {
    const on = ON_ATTRS.some((name) => document.documentElement.hasAttribute(name));
    if (on && !observer && document.body) {
      observer = new MutationObserver(schedule);
      // href: 같은 li 를 다른 알림에 다시 쓰면 자식은 그대로이고 주소만 바뀔 수 있다.
      observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["href"] });
      schedule();
    } else if (!on && observer) {
      observer.disconnect();
      observer = null;
      for (const name of [TYPE_ATTR, POST_ATTR]) {
        document.querySelectorAll(`[${name}]`).forEach((el) => el.removeAttribute(name));
      }
    }
  }

  new MutationObserver(sync).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ON_ATTRS,
  });
  sync();
})();

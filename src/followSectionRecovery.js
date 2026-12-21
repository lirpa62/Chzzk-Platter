// 치지직 사이드바는 팔로잉 요청이 한 번만 실패해도 목록을 비우고 팔로우 구역을 그리지 않는다.
// 새로고침 버튼도 구역과 함께 사라지고, 다시 받는 때는 '주소가 바뀌고 직전 확인 뒤 60초가 지났을 때' 뿐이라
// 라이브를 보며 페이지를 옮기지 않으면 새로고침 전까지 돌아오지 않는다.
// 주소 끝에 / 를 잠깐 붙였다 되돌려 다시 받게 한다.
// 실측(라이브): 영상·채팅 요소 그대로, 재생 끊김 없음. 치지직의 페이지 기록(/n) 요청은 함께 나간다.
// ⚠ 치지직은 주소가 바뀌면 window·#layout-body 를 맨 위로 올린다. 화면에 그려지기 전에 되돌린다.
(() => {
  const CHECK_MS = 5000;
  const MISSING_GRACE_MS = 10000; // 실패 직후는 네트워크가 아직 나쁠 수 있어 잠시 기다린다
  const REFETCH_GATE_MS = 65000; // 치지직의 60초 제한 + 여유
  const MAX_DELAY_MS = 600000;
  const MAX_TRIES = 5; // 네트워크가 계속 나빠도 끝없이 시도하지 않는다
  // 구역을 본 적 없는 페이지는 팔로우가 하나도 없는 계정일 수도 있어 더 적게 시도한다.
  const MAX_UNSEEN_TRIES = 3;
  const MAX_LOGIN_CHECKS = 3;
  const RESTORE_MS = 400; // 실측: 요청은 주소를 바꾼 뒤 0.1초 안에 나간다
  const KEEP_SCROLL_MS = 1000;
  const USER_SCROLL_EVENTS = ["wheel", "touchstart", "keydown", "pointerdown"];

  const normalizePath = (pathname) => String(pathname || "").replace(/\/+$/, "") || "/";
  // 첫 화면(/)은 끝에 / 를 더 붙일 수 없다. 페이지를 옮기면 치지직이 직접 다시 받는다.
  const canNudgePath = (pathname) => normalizePath(pathname) === pathname && pathname !== "/";

  function createTracker() {
    let seen = false;
    let path = null;
    let missingSince = 0;
    let notBefore = 0;
    let tries = 0;
    return {
      hasSeen: () => seen,
      // 이번 확인에서 주소를 건드려야 하면 true.
      step({ now, present, pathname, allowed, loggedIn = false }) {
        const nextPath = normalizePath(pathname);
        if (nextPath !== path) {
          // 치지직도 주소 변화를 보고 스스로 확인하므로 제한 시간이 다시 시작된다.
          path = nextPath;
          notBefore = now + REFETCH_GATE_MS;
          if (seen) tries = 0;
        }
        if (present) {
          seen = true;
          missingSince = 0;
          tries = 0;
          return false;
        }
        // 구역을 봤거나 로그인한 경우에만 '사라진' 것이다(비로그인·로딩 중 제외).
        if (!seen && !loggedIn) return false;
        // 넓은 화면(T)에서는 #sidebar 가 통째로 빠져 allowed 가 거짓이다. 그 시간을 유예에 쌓으면
        // 사이드바가 돌아와 팔로우 구역을 그리기 전(약 0.2초)의 점검에서 곧바로 주소를 건드린다.
        if (!allowed) {
          missingSince = 0;
          return false;
        }
        if (!missingSince) missingSince = now;
        if (!canNudgePath(path) || tries >= (seen ? MAX_TRIES : MAX_UNSEEN_TRIES)) return false;
        if (now - missingSince < MISSING_GRACE_MS || now < notBefore) return false;
        notBefore = now + Math.min(REFETCH_GATE_MS * 2 ** tries, MAX_DELAY_MS);
        tries += 1;
        return true;
      },
    };
  }

  function keepScroll(win) {
    const doc = win.document;
    const saved = [doc.scrollingElement, doc.querySelector("#layout-body")]
      .filter(Boolean)
      .map((element) => [element, element.scrollTop])
      .filter(([, top]) => top > 0);
    if (!saved.length) return;
    // 스크롤 이벤트는 그리기 직전에 오므로 여기서 되돌리면 맨 위로 간 화면이 보이지 않는다.
    const restore = () => {
      saved.forEach(([element, top]) => {
        if (element.scrollTop !== top) element.scrollTop = top;
      });
    };
    const stop = () => {
      win.removeEventListener("scroll", restore, true);
      USER_SCROLL_EVENTS.forEach((name) => win.removeEventListener(name, stop, true));
    };
    win.addEventListener("scroll", restore, true);
    USER_SCROLL_EVENTS.forEach((name) => win.addEventListener(name, stop, true)); // 사용자가 직접 움직이면 따른다
    win.setTimeout(stop, KEEP_SCROLL_MS);
  }

  function nudgeRoute(win = window) {
    const pathname = win.location.pathname;
    if (!canNudgePath(pathname)) return false;
    const go = (next) => {
      win.history.replaceState(win.history.state, "", next + win.location.search + win.location.hash);
      win.dispatchEvent(new win.PopStateEvent("popstate", { state: win.history.state }));
    };
    keepScroll(win);
    go(`${pathname}/`);
    win.setTimeout(() => {
      // 그사이 다른 페이지로 옮겼으면 그대로 둔다.
      if (win.location.pathname === `${pathname}/`) go(pathname);
    }, RESTORE_MS);
    return true;
  }

  const api = Object.freeze({
    CHECK_MS, MISSING_GRACE_MS, REFETCH_GATE_MS, MAX_DELAY_MS, MAX_TRIES, MAX_UNSEEN_TRIES, MAX_LOGIN_CHECKS,
    RESTORE_MS, KEEP_SCROLL_MS,
    createTracker, nudgeRoute, canNudgePath,
  });
  if (typeof module === "object" && module.exports) module.exports = api;
  else globalThis.CheeseFollowSectionRecovery = api;
})();

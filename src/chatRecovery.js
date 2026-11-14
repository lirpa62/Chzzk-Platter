// 채팅 자동 복구: 라이브 채팅 연결이 죽은 채로 남으면 치지직 채팅 관리자로 다시 연결한다(MAIN world).
//
// 증상 ①: 채팅창에 '채팅을 사용할 수 없습니다.'가 뜨고, 네트워크가 돌아와도 새로고침 전까지 그대로다.
// 증상 ②: 오류 문구 없이 채팅이 멈춘다(새 채팅이 더 오지 않는다).
// 원인(치지직 번들·헤드리스 실측, 2026-11-14):
//   - 관리자 connect() 는 채팅 API(access-token 등)를 받은 뒤 채팅 서버에 붙는다. API 가 실패하면
//     상태를 ERROR 로 두고 오류 화면을 띄운다(①). 채팅 서버 연결이 처음부터 실패해도(SDK 가 한 번만
//     다시 시도) 오류 화면을 띄우지만 상태는 CONNECTED 로 남고 클라이언트만 closed 다.
//   - 방송 중에 소켓이 끊기면 SDK 가 스스로 다시 붙는데, 그것마저 실패하면 오류 화면도 없이
//     클라이언트가 closed 로 남는다(②).
//   - 치지직은 어느 경우에도 다시 시도하지 않는다. 채팅 접기·펴기는 CSS 로 숨기기만 해 다시 붙지 않는다.
// 복구: 관리자 close() → connect(설정). 치지직이 쓰는 경로 그대로라, 붙으면 치지직의 연결 성공 처리가
//   오류 화면을 걷고 최근 채팅 50개를 다시 불러온다. (오류 표시만 끄는 방식은 연결이 없어 새 채팅이 오지 않는다.)
// 관리자와 설정은 #aside-chatting 을 그리는 컴포넌트의 훅에서 '모양'으로 찾는다(훅 순서에 기대지 않는다).
// 모양이 바뀌어 못 찾으면 아무것도 하지 않는다.
(() => {
  if (window.__cheeseChatRecoveryLoaded) return;
  window.__cheeseChatRecoveryLoaded = true;

  const TICK_MS = 2000;
  const CONFIRM_TICKS = 2; // 죽은 상태가 이만큼 이어질 때만(SDK 재시도 사이의 잠깐 closed 를 건너뛴다)
  const RETRY_DELAYS_MS = [0, 15000, 60000]; // 같은 채널에서 이 간격으로 최대 세 번
  const PAGE_RECOVER_MAX = 10; // 페이지 하나에서 다시 붙이는 최대 횟수(끊김이 반복되는 상황의 반복 방지)
  const VERIFY_MS = 15000; // 다시 붙인 뒤 연결을 확인하는 시간
  const TOAST_MS = 7000;
  const TOAST_ID = "cheese-chat-recover-toast";

  let enabled = false; // content.js 의 기능 플래그를 받기 전에는 쉰다
  let noticeOn = true;
  let flagsReceived = false;
  let badTicks = 0;
  let configKey = "";
  let attempts = 0; // 이 채널에서 이어서 실패한 횟수
  let nextAt = 0;
  let pageRecovers = 0;
  let verifying = null; // { mgr, until }
  let pagePath = location.pathname;
  let toastTimer = 0;
  const managerCache = new WeakMap(); // aside → 관리자

  const isManager = (v) =>
    !!v && typeof v === "object" && typeof v.connect === "function" && typeof v.close === "function" &&
    typeof v.isSameConfig === "function" && typeof v.getChatConnectStatus === "function";
  const isConfig = (v) =>
    !!v && typeof v === "object" && !Array.isArray(v) && typeof v.streamingChannelId === "string" &&
    typeof v.chatChannelId === "string" && "userIdHash" in v;

  function fiberOf(el) {
    const key = Object.keys(el).find((k) => k.startsWith("__reactFiber$"));
    return key ? el[key] : null;
  }

  // aside 를 그리는 컴포넌트(실측: aside 바로 위)부터 몇 단계 올라가며 관리자·설정 훅을 찾는다.
  function findChat(aside) {
    let fiber = fiberOf(aside);
    for (let depth = 0; fiber && depth < 12; depth += 1, fiber = fiber.return) {
      let manager = null;
      let config = null;
      for (let hook = fiber.memoizedState, i = 0; hook && i < 600; hook = hook.next, i += 1) {
        const value = hook.memoizedState;
        if (isManager(value)) manager = value;
        else if (isConfig(value)) config = value;
      }
      if (manager) return { manager, config };
    }
    return null;
  }

  function chatAside() {
    const aside = document.getElementById("aside-chatting");
    if (!aside || !aside.isConnected) return null;
    // 접힌 채팅(멀티뷰 영상 칸 포함)은 보이지 않으니 건드리지 않는다. 펼치면 그때 살핀다.
    if (aside.offsetWidth === 0 && aside.offsetHeight === 0) return null;
    return aside;
  }

  function managerFor(aside) {
    const cached = managerCache.get(aside);
    if (cached) return cached;
    const found = findChat(aside);
    if (found) managerCache.set(aside, found.manager);
    return found?.manager || null;
  }

  // ERROR: 채팅 API 실패. CONNECTED + 클라이언트 closed: 채팅 서버 연결 실패·끊김 뒤 재연결 실패.
  // 숨은 탭에서 SDK 가 보일 때 다시 붙으려고 기다리는 중(_isReconnectPending)이면 그쪽에 맡긴다.
  function deadReason(manager) {
    let status = "";
    try {
      status = manager.getChatConnectStatus();
    } catch {
      return "";
    }
    if (status === "ERROR") return "api";
    const client = manager.chatClient;
    if (status === "CONNECTED" && client && client.state === "closed" && !client._isReconnectPending) return "socket";
    return "";
  }

  function isAlive(manager) {
    try {
      return manager.getChatConnectStatus() === "CONNECTED" && manager.chatClient?.state === "connected";
    } catch {
      return false;
    }
  }

  function keyOf(config) {
    return config ? `${config.streamingChannelId}|${config.chatChannelId}|${config.userIdHash || ""}` : "";
  }

  function reconnect(aside, manager) {
    const config = findChat(aside)?.config || manager.getConfig?.() || null;
    if (!isConfig(config)) return false;
    try {
      manager.close();
      manager.connect(config);
    } catch {
      return false;
    }
    return true;
  }

  function resetForPage() {
    badTicks = 0;
    configKey = "";
    attempts = 0;
    nextAt = 0;
    verifying = null;
  }

  function tick() {
    if (!enabled || document.hidden) return;
    if (location.pathname !== pagePath) {
      pagePath = location.pathname;
      pageRecovers = 0;
      resetForPage();
    }
    const aside = chatAside();
    if (!aside) {
      badTicks = 0;
      return;
    }
    const manager = managerFor(aside);
    if (!manager) return;
    const now = Date.now();

    if (verifying) {
      if (verifying.manager !== manager) {
        verifying = null;
      } else if (isAlive(manager)) {
        verifying = null;
        attempts = 0;
        badTicks = 0;
        showToast(aside);
        return;
      } else if (now < verifying.until && !deadReason(manager)) {
        return; // 아직 붙는 중
      } else {
        verifying = null; // 다시 실패 → 아래에서 다음 시도 시각을 기다린다
      }
    }

    const reason = deadReason(manager);
    if (!reason) {
      badTicks = 0;
      return;
    }
    const key = keyOf(manager.getConfig?.() || findChat(aside)?.config);
    if (key && key !== configKey) {
      configKey = key;
      attempts = 0;
      nextAt = 0;
    }
    badTicks += 1;
    if (badTicks < CONFIRM_TICKS) return;
    if (attempts >= RETRY_DELAYS_MS.length || pageRecovers >= PAGE_RECOVER_MAX) return;
    if (now < nextAt) return;
    if (!reconnect(aside, manager)) return;
    attempts += 1;
    pageRecovers += 1;
    nextAt = now + (RETRY_DELAYS_MS[attempts] ?? Infinity);
    verifying = { manager, until: now + VERIFY_MS };
  }

  // ── 복구 안내(치지직 채팅 토스트와 같은 모양) ─────────────────────────
  function hideToast() {
    clearTimeout(toastTimer);
    toastTimer = 0;
    document.getElementById(TOAST_ID)?.remove();
  }

  function placeToast(toast, aside) {
    const rect = aside.getBoundingClientRect();
    toast.style.left = `${Math.round(rect.left + rect.width / 2)}px`;
    // 채팅 입력칸(약 130px) 위.
    toast.style.bottom = `${Math.max(16, Math.round(window.innerHeight - rect.bottom + 150))}px`;
    toast.style.maxWidth = `${Math.max(240, Math.round(rect.width - 24))}px`;
  }

  function showToast(aside) {
    if (!noticeOn) return;
    hideToast();
    const toast = document.createElement("div");
    toast.id = TOAST_ID;
    toast.className = "cheese-chat-recover-toast";
    toast.setAttribute("role", "status");
    toast.innerHTML =
      '<strong class="cheese-chat-recover-toast-title">채팅 재연결</strong>' +
      '<span class="cheese-chat-recover-toast-text">채팅 연결 오류를 감지해 다시 연결했습니다.</span>' +
      '<button type="button" class="cheese-chat-recover-toast-never">다시 보지 않기</button>' +
      '<button type="button" class="cheese-chat-recover-toast-close" aria-label="닫기">' +
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" ' +
      'stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg></button>';
    placeToast(toast, aside);
    document.body.appendChild(toast);
    const arm = () => {
      clearTimeout(toastTimer);
      toastTimer = setTimeout(hideToast, TOAST_MS);
    };
    toast.addEventListener("mouseenter", () => clearTimeout(toastTimer));
    toast.addEventListener("mouseleave", arm);
    toast.querySelector(".cheese-chat-recover-toast-close").addEventListener("click", hideToast);
    toast.querySelector(".cheese-chat-recover-toast-never").addEventListener("click", () => {
      noticeOn = false;
      hideToast();
      window.postMessage({ source: "cheese-chat-recover", type: "notice-off" }, "*");
    });
    arm();
  }

  // ── content.js(격리) 기능 플래그 ───────────────────────────────────────
  window.addEventListener("message", (event) => {
    if (event.source !== window || event.data?.source !== "cheese-feature-flags") return;
    flagsReceived = true;
    const flags = event.data.flags || {};
    enabled = flags.chatAutoRecover !== false;
    noticeOn = flags.chatAutoRecoverNotice !== false;
    if (!enabled) {
      resetForPage();
      hideToast();
    }
  });
  let flagTries = 0;
  const flagTimer = setInterval(() => {
    flagTries += 1;
    if (flagsReceived || flagTries > 20) {
      clearInterval(flagTimer);
      return;
    }
    window.postMessage({ source: "cheese-feature-flags-request" }, "*");
  }, 300);
  window.postMessage({ source: "cheese-feature-flags-request" }, "*");

  setInterval(tick, TICK_MS);
})();

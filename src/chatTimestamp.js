// 채팅 강화 — 시간 표시 + 가려진 채팅 복원 (MAIN world)
// 배지 모아 챗(badge-moa-chat) 로직 이식. (1) 각 채팅 앞에 회색 시간 표시,
// (2) 클린봇/블라인드로 가려진 메시지를 원문으로 복원. 둘 다 치지직 React 내부
// 데이터(chatMessage)에서 읽으므로 MAIN world가 필요하다(__reactProps$/__reactFiber$는
// 격리 월드에서 안 보임). 마커는 우리 고유 클래스 — moa의 chzzk-badge-moa-* 와 분리.
// 설정은 content.js(격리)가 cheese-feature-flags postMessage로 전달한다.
(async () => {
  "use strict";

  function isClipEditorContext() {
    const isEditorUrl = (value) => {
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
    if (isEditorUrl(location.href)) return true;
    try {
      if (isEditorUrl(window.top.location.href)) return true;
    } catch {}
    return window.top !== window && isEditorUrl(document.referrer);
  }

  if (isClipEditorContext()) return;
  // 멀티뷰 영상 칸은 채팅을 접어 둔다. 접힌 채팅창에는 채팅 줄이 없어 목록을 찾는
  // 재시도(0.5초)가 끝없이 돈다. 채팅은 채팅 칸(cheeseMultiChat)에서 처리한다.
  // 멀티뷰 칸 설정. 치지직 페이지 위 멀티뷰는 같은 탭·같은 출처의 sessionStorage 에 칸 주소
  // 키로 넘긴다(⚠ window.name 은 치지직 스크립트가 비운다). 예전 방식(iframe 이름·주소 쿼리)도 읽는다.
  function multiviewFrameParams() {
    const params = new URLSearchParams(window.location.search);
    if (window.top === window) return params;
    const apply = (raw) => {
      if (typeof raw !== "string" || !raw) return;
      const data = JSON.parse(raw);
      for (const [key, value] of Object.entries(data || {})) {
        if (key.startsWith("cheeseMulti") && typeof value === "string") params.set(key, value);
      }
    };
    try {
      const name = String(window.name || "");
      if (name.startsWith("cheese-multiview:")) apply(name.slice("cheese-multiview:".length));
    } catch {}
    try {
      apply(window.sessionStorage.getItem(
        "cheese-multiview-frame:" + window.location.pathname.replace(/\/+$/, "")));
    } catch {}
    return params;
  }
  if (
    window.top !== window &&
    multiviewFrameParams().get("cheeseMulti") === "1"
  )
    return;

  // masterGate.js(ISOLATED, document_start)가 루트에 준비 표시를 세울 때까지 기다린다.
  // 예전의 10ms x 100회(=1초) 고정 폴링은 서비스워커 콜드 스타트가 느리거나 팝업
  // iframe 처럼 비활성 프레임이라 타이머가 clamp 되면 타임아웃됐다.
  // MutationObserver 로 즉시 깨어나게 하고 타임아웃도 10초로 늘린다.
  function masterEnabled() {
    const root = document.documentElement;
    if (!root) return Promise.resolve(true);
    const ready = () => root.dataset.cheesePlatterMasterReady === "1";
    const verdict = () => !root.hasAttribute("data-cheese-platter-disabled");
    if (ready()) return Promise.resolve(verdict());
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        observer.disconnect();
        resolve(verdict());
      };
      const observer = new MutationObserver(() => {
        if (ready()) finish();
      });
      observer.observe(root, {
        attributes: true,
        attributeFilter: [
          "data-cheese-platter-master-ready",
          "data-cheese-platter-disabled",
        ],
      });
      const timer = setTimeout(finish, 10000);
      if (ready()) finish(); // observe 등록 직전에 세팅됐을 수 있다
    });
  }
  if (!(await masterEnabled())) return;

  let showChatTimestamp = false;
  let chatTimestampFormat = "24h";
  let restoreBlindedChat = false;
  // 채팅 작성 기기(extras.osType: PC/AOS/IOS) 아이콘 표시. 기본 OFF —
  // 치지직이 모든 시청자에게 보내는 값이지만 치지직 UI 에는 없는 정보라, 시청자가
  // 노출을 예상하지 못한다. 원하는 사람만 켜도록 기본은 끈 채로 둔다.
  let showChatOsIcon = false;
  // 투명 닉네임 구분 표시. 기본 OFF.
  let showTransparentNickMark = false;
  let transparentNickPosition = "message"; // device | time | badge | nickname | message
  // 채팅 이어보기는 격리 world(content.js)에서 저장하지만, 안정적인 메시지 키는
  // React props를 볼 수 있는 MAIN world에서만 읽을 수 있다. 이어보기가 켜진 동안만
  // 각 행에 키를 남겨 DOM 재렌더/새로고침 뒤에도 같은 메시지를 정확히 식별한다.
  let chatHistoryCaptureOn = false;
  let chatOsCustomIconTemplates = {};
  let chatOsCustomIconSignature = "";
  let chatOsIconPosition = "after";
  let chatOsIconVersion = 0;
  let chatOsScaleObserver = null;
  let chatOsScaleObserverTargets = new Set();
  let chatOsScaleObserverTargetCount = 0;
  // 채팅 닉네임 숨김. 방장(스트리머)·매니저·파트너 채팅은 예외로 남긴다 —
  // 누가 말했는지가 중요한 역할들이라 숨기면 대화 맥락이 깨진다.
  let hideChatNickname = false;
  // 채팅 배지(등급·후원·구독 등) 숨김. 닉네임 숨김과 독립된 옵션이며, 역할 예외는
  // 닉네임 쪽과 동일하게 적용한다(방장·매니저·파트너는 배지도 남긴다).
  let hideChatBadge = false;
  // 채팅 이모티콘 숨김/차단.
  //  - hideChatEmoticon: 채팅 스트림의 이모티콘을 전부 숨긴다.
  //  - blockedEmoticons: 특정 이모티콘만 숨긴다(Alt+클릭으로 추가).
  // ⚠ 이모티콘 창이 아니라 '채팅 스트림'이 대상이다. 이모티콘 창(최근 이모티콘 정리)은
  //   emoticonTidy.js 가 맡고, 치모티콘 정리가 켜져 있으면 그쪽에 양보한다.
  let hideChatEmoticon = false;
  let blockedEmoticons = new Set();
  // Alt+클릭 차단 사용 여부(설정, 기본 꺼짐 — content.js FEATURE_DEFAULT_TRUE 에 없다).
  let emoticonAltClickOn = false;
  // ⚠ '치모티콘 정리'가 같은 조작(채팅 이모티콘 Alt+클릭)을 제공한다. 우리는
  //   document 에 캡처로 붙어 있어 항상 먼저 가로채는데, 그러면 그쪽을 쓰는 분은
  //   조작이 안 먹고 차단 목록이 두 군데로 갈린다. 감지되면 우리가 양보한다.
  //   판정은 그 확장이 로드 직후 head 에 넣는 <style> 로 한다(이모티콘 창을 열지
  //   않아도 존재한다). ISOLATED/MAIN world 가 달라도 DOM 은 공유된다.
  function cheemoticonCleanerPresent() {
    return Boolean(document.getElementById("cheemoticon-size-style"));
  }

  // 다시보기 채팅은 이미 블라인드 처리된 기록만 내려와 React props에도 원문이 없다.
  // 복원을 시도해도 성공할 수 없고, 빠른 탐색 중 재사용되는 행을 계속 분석하면 채팅
  // 로딩과 메인 스레드에 부담만 준다. 설정값은 유지하되 라이브에서만 유효하게 취급한다.
  // ⚠ 끝의 / 는 뺀다. 팔로우 구역 복구(followSectionRecovery.js)가 주소 끝에 / 를 잠깐 붙이는데,
  //   이를 페이지 이동으로 보면 채팅 시간 표시를 모두 지웠다가 다시 그린다.
  function getHostPagePathname() {
    return readHostPagePathname().replace(/\/+$/, "") || "/";
  }

  function readHostPagePathname() {
    try {
      if (window.top?.location?.origin === location.origin) {
        return window.top.location.pathname;
      }
    } catch {
      // 교차 출처 상위 프레임이면 현재 경로/리퍼러로 판정한다.
    }
    if (/^\/(?:live|video)\//.test(location.pathname)) {
      return location.pathname;
    }
    try {
      const referrer = new URL(document.referrer);
      if (referrer.origin === location.origin) return referrer.pathname;
    } catch {}
    return location.pathname;
  }

  function isVodChatPage(pathname = getHostPagePathname()) {
    if (/^\/video\/\d+(?:\/|$)/.test(pathname)) return true;
    if (/^\/live\/[0-9a-f]{32}(?:\/|$)/i.test(pathname)) return false;
    return Boolean(document.querySelector("aside#vod-aside"));
  }

  let currentHostPath = getHostPagePathname();
  let vodChatPage = isVodChatPage(currentHostPath);

  // ⚠ 예전에는 다시보기 채팅의 전송 시각으로 방송 시작 시각을 '보정'했다. 그런데
  //   videos API 의 liveOpenDate 가 라이브 당시의 실제 시작 시각임이 확인돼(실측),
  //   보정이 필요 없어졌다. 관련 수집·계산을 모두 걷어냈다.
  // 채팅 리캡: 본인 채팅만 모아 content.js(격리 월드)로 넘긴다. 저장은 그쪽이 한다.
  const CHAT_RECAP_SOURCE = "cheese-chat-recap-batch";

  function getVodVideoNo(pathname = getHostPagePathname()) {
    const match = String(pathname || "").match(/^\/video\/(\d+)(?:\/|$)/);
    return match ? match[1] : "";
  }

  // 라이브 채널 id. /live/<channelId> 경로에서만 나온다.
  function getLiveChannelId(pathname = getHostPagePathname()) {
    const match = String(pathname || "").match(
      /^\/live\/([0-9a-f]{32})(?:\/|$)/i,
    );
    return match ? match[1].toLowerCase() : "";
  }

  function isBlindRestoreActive() {
    // 다시보기에서도 동작시킨다. 블라인드 처리 메시지는 원문이 기록에 남지 않아 대부분
    // 복원되지 않지만, 클린봇 메시지는 원문이 그대로 내려와 복원이 가능하다.
    // 복원할 원문이 없는 행은 restoreUnavailableRows 로 한 번만 표시하고 재시도를
    // 멈추므로(무한 재처리 없음), 켜 두어도 부하가 늘지 않는다.
    //
    // ⚠ 관리자 전용 채팅에서는 복원만 끈다. 예전엔 이 상태에서 옵저버를 통째로
    // 멈췄는데, 오프라인 채널 입장 시에도 이 공지가 떠 있어 '시간 표시'까지 함께
    // 죽었다. 무한 재시도를 막으려던 목적은 복원 쪽에만 해당한다.
    return restoreBlindedChat && !isAdminOnlyChatActive();
  }

  let chatRowObserver = null;
  let observedChatContainers = []; // 현재 감시 중인 채팅 컨테이너(교체 감지용)
  let observedBlindInPlaceMutations = false;
  let retryTimer = 0;
  const rowRetryState = new WeakMap();
  const ROW_RETRY_DELAYS = [50, 150, 350, 700];
  const CHAT_ROW_SELECTOR =
    "[class*='live_chatting_list_item'], [class*='vod_chatting_item'], [class*='_item_']";
  const CHAT_MESSAGE_SELECTOR = "[class*='_chatting_message_']";
  const CHAT_HISTORY_ROW_ATTR = "data-cheese-chat-history";
  const CHAT_HISTORY_EPOCH_ATTR = "data-cheese-history-epoch-ms";
  const CHAT_HISTORY_OS_ATTR = "data-cheese-history-os";
  const CHAT_HISTORY_ID_ATTR = "data-cheese-history-id";
  const CHAT_HISTORY_PREVIOUS_ID_ATTR = "data-cheese-history-prev-id";
  const OWNED_CHAT_NODE_SELECTOR =
    ".cheese-chat-time, .cheese-chat-os, .cheese-tnick-mark, .cheese-blind-restored-text, .cheese-blind-emoji";
  const pendingChatRows = new Set();
  const pendingHiddenChatIdentityRows = new WeakSet();
  const PENDING_CHAT_ROW_MAX = 240;
  const ROW_BATCH_MAX = 40;
  const ROW_BATCH_BUDGET_MS = 6;
  const CHAT_SCROLL_SETTLE_MS = 180;
  const CHAT_SCROLL_INTENT_MS = 700;
  let rowBatchFrame = 0;
  let rowBatchResumeTimer = 0;
  let chatScrollActiveUntil = 0;
  let chatScrollIntentUntil = 0;

  // 가려진 채팅 복원용 상태.
  const BLIND_PLACEHOLDER_TEXTS = [
    "메시지가 블라인드 처리되었습니다.",
    "클린봇이 부적절한 표현을 감지했습니다.",
  ];
  const ADMIN_ONLY_CHAT_TITLE = "관리자 전용 채팅이 활성화 되었습니다.";
  // 관리자 전용 공지는 고정 배너가 아니라 채팅 리스트의 한 행(_item_)이라, 이후 채팅이
  // 쌓이거나 가상 스크롤이 돌면 리스트에서 밀려나 사라진다. 그때마다 감지가 풀려 복원
  // 재시도가 되살아나므로, 한 번 보이면 래치해 두고 경로 이동에서만 해제한다.
  let adminOnlyChatLatched = false;
  // 행 → { placeholder, nickname }: OFF 시 원래 가림 문구로 되돌리기 위함.
  const restoredRowInfo = new WeakMap();
  // 치지직 React가 같은 행을 원래 상태로 계속 되돌리는 경우 확장과 렌더러가 서로
  // DOM을 다시 쓰는 루프가 생기지 않도록, 같은 메시지에는 복원 쓰기를 제한한다.
  let restoreWriteState = new WeakMap();
  const RESTORE_WRITE_MAX = 3;
  // 치지직 가상 목록은 같은 행 DOM을 새 메시지에 재사용한다. 행 단위 실패/쓰기 제한을
  // 메시지 단위로 끊어 주지 않으면, 앞 메시지에서 원문을 못 찾은 기록 때문에 이후
  // 블라인드 메시지도 토글 전까지 영구적으로 건너뛰게 된다.
  let restoreRowMessageIdentity = new WeakMap();
  // 라이브에서도 진입 전에 이미 가려져 원문을 구할 수 없는 행이 있다. 이 행들을 표시해
  // 두지 않으면 processRow의 done 마커가 매 스윕 무효화되고(복원이 영영 pending),
  // 행마다 React fiber 탐색(최대 60단계)이 반복된다.
  let restoreUnavailableRows = new WeakSet();
  // 원문 캐시(uid|messageTime → {text, emojis}). 치지직이 블라인드 처리 시 그 행의
  // React chatMessage.content 를 비워버리면, 가려진 뒤 읽으면 원문이 없어 복원이 안 된다
  // (같은 유저의 여러 메시지 중 일부만 복원되던 문제). 그래서 행이 아직 안 가려진 동안
  // 미리 원문을 캐시해 두고, 복원 시 props 에 원문이 없으면 이 캐시에서 꺼낸다.
  const originalMsgCache = new Map();
  const ORIGINAL_CACHE_MAX = 800; // 오래된 항목은 순서대로 버려 메모리 상한 유지

  function chatCacheKey(chatMessage) {
    if (!chatMessage || typeof chatMessage !== "object") return "";
    const uid =
      chatMessage.userId ||
      chatMessage.uid ||
      chatMessage.userIdHash ||
      chatMessage.senderId ||
      "";
    const t = readChatEpochMs(chatMessage);
    if (!uid || !t) return "";
    return `${uid}|${t}`;
  }

  function getRestoreMessageIdentity(chatMessage) {
    if (!chatMessage || typeof chatMessage !== "object") return "";
    const explicitId =
      chatMessage.messageId ||
      chatMessage.messageNo ||
      chatMessage.msgId ||
      chatMessage.chatId ||
      "";
    if (explicitId) return `id:${explicitId}`;
    const cacheKey = chatCacheKey(chatMessage);
    if (cacheKey) return `time:${cacheKey}`;
    const uid =
      chatMessage.userId ||
      chatMessage.uid ||
      chatMessage.userIdHash ||
      chatMessage.senderId ||
      "";
    const playerMessageTime = readVodPlayerMessageTime(chatMessage);
    if (uid && playerMessageTime != null) {
      return `vod:${uid}|${playerMessageTime}`;
    }
    return "";
  }

  function getChatHistoryMessageId(chatMessage) {
    if (!chatMessage || typeof chatMessage !== "object") return "";
    // 치지직 라이브 채팅의 React key가 가장 안정적이다. 화면 가상화로 같은 DOM 행이
    // 다른 메시지에 재사용되어도 key가 바뀌므로, HTML/문구 비교보다 중복 판정에 적합하다.
    const key =
      chatMessage.key ||
      chatMessage.messageKey ||
      chatMessage.messageId ||
      chatMessage.messageNo ||
      chatMessage.msgId ||
      chatMessage.chatId ||
      "";
    if (key !== "") return `key:${String(key)}`;
    return getRestoreMessageIdentity(chatMessage);
  }

  function syncChatHistoryIdentity(row, chatMessage) {
    if (!chatHistoryCaptureOn || row.hasAttribute(CHAT_HISTORY_ROW_ATTR)) {
      return "";
    }
    const id = getChatHistoryMessageId(chatMessage);
    if (!id) {
      row.removeAttribute(CHAT_HISTORY_ID_ATTR);
      row.removeAttribute(CHAT_HISTORY_PREVIOUS_ID_ATTR);
      return "";
    }
    row.setAttribute(CHAT_HISTORY_ID_ATTR, id);
    const epochMs = readChatEpochMs(chatMessage);
    if (epochMs) {
      // 시간 표시 옵션과 무관하게 저장 순서의 기준은 남긴다. 사용자가 과거 채팅을
      // 스크롤해 다시 불러와도 content.js가 실제 시각으로 합칠 수 있다.
      row.setAttribute(CHAT_HISTORY_EPOCH_ATTR, String(epochMs));
    } else {
      // 가상 목록이 행을 재사용했는데 새 메시지에 실제 시각이 없다면 직전 메시지의
      // 시각을 물려주지 않는다. 시각 없는 항목은 최초 관측 순서로만 정렬한다.
      row.removeAttribute(CHAT_HISTORY_EPOCH_ATTR);
    }
    // 이전 메시지 연결은 content.js가 완성된 과거→최신 스냅샷에서 만든다. 여기서
    // DOM 형제를 사용하면 column-reverse 목록의 처리 순서에 따라 값이 비거나 반대로
    // 연결될 수 있다.
    row.removeAttribute(CHAT_HISTORY_PREVIOUS_ID_ATTR);
    return id;
  }

  function syncHiddenChatHistoryIdentity(row) {
    if (
      !chatHistoryCaptureOn ||
      !(row instanceof HTMLElement) ||
      !row.isConnected ||
      row.hasAttribute(CHAT_HISTORY_ROW_ATTR)
    ) {
      return;
    }
    const chatMessage = getChatMessage(row);
    if (chatMessage) {
      syncChatHistoryIdentity(row, chatMessage);
      return;
    }
    if (pendingHiddenChatIdentityRows.has(row)) return;
    pendingHiddenChatIdentityRows.add(row);
    queueMicrotask(() => {
      pendingHiddenChatIdentityRows.delete(row);
      if (!document.hidden || !row.isConnected || !chatHistoryCaptureOn) return;
      const retryMessage = getChatMessage(row);
      if (retryMessage) syncChatHistoryIdentity(row, retryMessage);
    });
  }

  function resetRestoreStateForReusedRow(row, chatMessage) {
    const identity = getRestoreMessageIdentity(chatMessage);
    if (!identity) return;
    const previous = restoreRowMessageIdentity.get(row);
    if (previous === identity) return;
    restoreRowMessageIdentity.set(row, identity);
    restoreUnavailableRows.delete(row);
    restoreWriteState.delete(row);
    restoredRowInfo.delete(row);
    getRowMessageSpan(row)?.classList.remove("cheese-blind-restored-text");
    clearRowRetry(row);
  }

  function cacheOriginalMessage(chatMessage) {
    const key = chatCacheKey(chatMessage);
    if (!key || originalMsgCache.has(key)) return;
    const original = readChatOriginal(chatMessage);
    if (!original || !original.text) return;
    originalMsgCache.set(key, original);
    if (originalMsgCache.size > ORIGINAL_CACHE_MAX) {
      // 가장 오래된 항목 하나 제거(Map 은 삽입 순서 유지).
      const firstKey = originalMsgCache.keys().next().value;
      if (firstKey !== undefined) originalMsgCache.delete(firstKey);
    }
  }

  // ── React 내부 접근 ──────────────────────────────────────────────────────
  function getReactProps(node) {
    if (node == null) return null;
    const key = Object.keys(node).find((k) => k.startsWith("__reactProps$"));
    return key ? node[key] : null;
  }

  function getReactFiber(node) {
    if (node == null) return null;
    const key = Object.keys(node).find((k) => k.startsWith("__reactFiber$"));
    return key ? node[key] : null;
  }

  // 채팅 행 노드에서 React props의 chatMessage 객체를 얻는다.
  function getChatMessage(row) {
    const props = getReactProps(row);
    const direct =
      props && props.children && props.children.props
        ? props.children.props.chatMessage
        : null;
    if (direct && typeof direct === "object") return direct;
    // 폴백: fiber 서브트리에서 chatMessage를 가진 props 탐색
    let fiber = getReactFiber(row);
    let guard = 0;
    while (fiber != null && guard < 60) {
      const mp = fiber.memoizedProps;
      if (mp) {
        if (mp.chatMessage && typeof mp.chatMessage === "object") {
          return mp.chatMessage;
        }
        if (
          mp.children &&
          mp.children.props &&
          mp.children.props.chatMessage &&
          typeof mp.children.props.chatMessage === "object"
        ) {
          return mp.children.props.chatMessage;
        }
      }
      fiber = fiber.child;
      guard += 1;
    }
    return null;
  }

  // 상위(return) 방향 탐색. 플로팅 '새 채팅' 버튼은 chatMessage 가 부모 컴포넌트에
  // 있어 자식 탐색만으로는 못 찾는다(실측 확인).
  // ⚠ 채팅 행에는 쓰지 않는다 — 행은 형제로 나열되므로, 자기 props 를 못 읽었을 때
  // 위로 올라가면 이웃/목록 단위의 다른 메시지를 잡을 위험이 있다. 행은 기존대로
  // 재시도(scheduleRowRetry)에 맡긴다.
  function getChatMessageFromAncestors(node) {
    let fiber = getReactFiber(node);
    let guard = 0;
    while (fiber != null && guard < 30) {
      const mp = fiber.memoizedProps;
      if (mp?.chatMessage && typeof mp.chatMessage === "object") {
        return mp.chatMessage;
      }
      fiber = fiber.return;
      guard += 1;
    }
    return null;
  }

  // 실제 전송 시각(epoch ms)을 찾는다. playerMessageTime(영상 경과)은 제외.
  function readChatEpochMs(chatMessage) {
    if (!chatMessage || typeof chatMessage !== "object") return null;
    const candidates = [
      chatMessage.time,
      chatMessage.messageTime,
      chatMessage.createTime,
      chatMessage.createDate,
      chatMessage.createdAt,
      chatMessage.createdDate,
      chatMessage.ctime,
      chatMessage.regTime,
      chatMessage.msgTime,
    ];
    for (const value of candidates) {
      const n = Number(value);
      // 2001년 이후(ms)만 타당한 실제 시각으로 인정
      if (Number.isFinite(n) && n > 1e12) return n;
      if (typeof value === "string") {
        const parsed = Date.parse(value);
        if (Number.isFinite(parsed) && parsed > 1e12) return parsed;
      }
    }
    return null;
  }

  function readVodPlayerMessageTime(chatMessage) {
    const value = Number(chatMessage?.playerMessageTime);
    if (!Number.isFinite(value) || value < 0 || value > 604800000) return null;
    return value;
  }

  // ── 채팅 리캡 수집 ────────────────────────────────────────────────────────
  // ⚠ 관찰자를 새로 만들지 않는다. 채팅은 초당 수십 건이 흐르는 경로라 MutationObserver
  //   를 하나 더 붙이면 그만큼 메인스레드 부하가 배가된다. 이미 도는 processRow 안에서
  //   내 메시지인지만 판정하고, 저장은 버퍼에 모아 묶어 보낸다.
  let chatRecapOn = false; // content.js 가 플래그로 켠다
  let chatRecapAccountId = ""; // 내 userIdHash (플래그로 받는다)
  // 다시보기 경로(/video/<no>)에는 채널 id 가 없다 → content.js 가 알려준다.
  let chatRecapChannelHint = "";
  const chatRecapBuffer = [];
  const chatRecapSeen = new Set(); // 같은 메시지 두 번 담지 않게
  const CHAT_RECAP_SEEN_MAX = 2000;
  const CHAT_RECAP_FLUSH_MS = 5000;
  const CHAT_RECAP_FLUSH_COUNT = 20;
  const CHAT_RECAP_BUFFER_MAX = 200;
  let chatRecapFlushTimer = 0;
  let chatRecapBufferAccountId = "";
  let chatRecapBufferChannelId = "";
  let chatRecapBufferVideoNo = "";

  function clearChatRecapBuffer() {
    if (chatRecapFlushTimer) {
      clearTimeout(chatRecapFlushTimer);
      chatRecapFlushTimer = 0;
    }
    chatRecapBuffer.length = 0;
    chatRecapBufferAccountId = "";
    chatRecapBufferChannelId = "";
    chatRecapBufferVideoNo = "";
    recapEmojiPending = Object.create(null);
  }

  function setChatRecap(on, accountId, channelId) {
    const nextAccount = String(accountId || "").toLowerCase();
    const nextOn = on === true && /^[0-9a-f]{32}$/.test(nextAccount);
    const nextChannel = String(channelId || "").toLowerCase();
    const accountChanged = nextAccount !== chatRecapAccountId;
    const channelChanged = nextChannel !== chatRecapChannelHint;
    const contextChanged = accountChanged || channelChanged;
    // 계정·채널이 바뀌었으면 아직 안 보낸 버퍼는 이전 문맥의 것이다. 새 힌트를
    // 덮어쓰기 전에 먼저 보내야 직전 채팅이 다음 채널 기록으로 섞이지 않는다.
    if (chatRecapReady() && (!nextOn || contextChanged)) {
      flushChatRecap();
      chatRecapSeen.clear();
      if (
        chatRecapBuffer.length &&
        !accountChanged &&
        !chatRecapChannelHint &&
        nextChannel
      ) {
        // 다시보기 메타 조회가 끝나 처음 채널 힌트가 생긴 경우다. 같은 계정의
        // 현재 영상이므로 새 힌트로 초기 버퍼를 안전하게 확정할 수 있다.
        chatRecapBufferChannelId = nextChannel;
        flushChatRecap();
      }
      // 계정·실제 채널이 바뀌었는데도 문맥을 특정하지 못한 버퍼는 다음 채널로
      // 넘기지 않는다. 잘못 귀속하는 것보다 이 드문 초기 몇 건을 버리는 편이 안전하다.
      if (chatRecapBuffer.length) clearChatRecapBuffer();
    }
    const was = chatRecapOn;
    chatRecapOn = nextOn;
    chatRecapAccountId = nextOn ? nextAccount : "";
    chatRecapChannelHint = nextOn ? nextChannel : "";
    if (!nextOn && chatRecapBuffer.length) {
      // 채널을 끝내 확인하지 못한 버퍼는 저장 대상이 없다. 기능을 끈 뒤에도 다음
      // 활성화까지 메모리에 남거나 다른 채널과 합쳐지지 않게 이때 정리한다.
      clearChatRecapBuffer();
    }
    // 리캡만 켠 경우에도 행 관찰이 돌아야 수집된다.
    if (nextOn && !was && !isChatObserverHealthy()) ensureChatRowObserver();
    if (!nextOn && was && !anyChatEnhanceOn()) stopChatRowObserver();
  }

  function chatRecapReady() {
    return chatRecapOn && !!chatRecapAccountId;
  }

  // 메시지 본문만 뽑는다(HTML 아님 — 저장 용량과 XSS 양쪽 이유).
  // ⚠ DOM 폴백은 쓰지 않는다. 후원·구독·시스템 행은 본문 구조가 달라, 거기서
  //   텍스트를 긁으면 닉네임이 본문으로 잡힌다.
  //   props 의 본문이 없으면 그냥 건너뛴다 — 잘못된 값을 넣는 것보다 낫다.
  // 본문을 문자열로 만든다.
  // ⚠ 이모티콘만 보낸 채팅은 content 가 문자열이 아니라 React 엘리먼트 배열이다
  //   (실측: [{type:'img', props:{src, title:'karinCheer2'}}, ...]).
  //   문자열만 받으면 빈 값이 되고, 예전엔 DOM 폴백이 돌아 닉네임이 본문으로
  //   저장될 수 있다. img의 title을 이모티콘 키로 사용해 {:키:} 형태로 복원한다.
  // 이모티콘 키→URL. 레코드에 URL 을 넣으면 용량이 크게 늘어(URL ~110자)
  // 채널 사전으로 따로 모아 보낸다. 같은 이모티콘을 수백 번 써도 한 줄이다.
  let recapEmojiMap = Object.create(null);
  let recapEmojiPending = Object.create(null);
  const recapEmojiOrder = [];
  const CHAT_RECAP_EMOJI_MAX = 3000;

  function noteRecapEmoji(key, url) {
    if (!key || typeof url !== "string" || !url) return;
    if (recapEmojiMap[key] === url) return;
    if (!(key in recapEmojiMap)) recapEmojiOrder.push(key);
    recapEmojiMap[key] = url;
    recapEmojiPending[key] = url;
    while (recapEmojiOrder.length > CHAT_RECAP_EMOJI_MAX) {
      const oldest = recapEmojiOrder.shift();
      if (oldest !== undefined) {
        delete recapEmojiMap[oldest];
        delete recapEmojiPending[oldest];
      }
    }
  }

  function recapSegmentToText(seg) {
    if (typeof seg === "string") return seg;
    if (!seg || typeof seg !== "object") return "";
    const title = seg.props?.title ?? seg.title;
    if (typeof title === "string" && title) {
      noteRecapEmoji(title, seg.props?.src ?? seg.src);
      return `{:${title}:}`;
    }
    const t = seg.text ?? seg.value ?? seg.content ?? seg.message ?? seg.msg;
    if (typeof t === "string") return t;
    // 중첩 children 도 한 단계 훑는다(문자열/배열 모두).
    const kids = seg.props?.children ?? seg.children;
    if (typeof kids === "string") return kids;
    if (Array.isArray(kids)) return kids.map(recapSegmentToText).join("");
    return "";
  }

  function readChatRecapText(chatMessage) {
    const direct =
      chatMessage?.message ??
      chatMessage?.content ??
      chatMessage?.msg ??
      chatMessage?.text;
    if (typeof direct === "string") return direct.trim();
    if (Array.isArray(direct)) {
      return direct.map(recapSegmentToText).join("").trim();
    }
    if (direct && typeof direct === "object") {
      return recapSegmentToText(direct).trim();
    }
    return "";
  }

  function flushChatRecap() {
    if (chatRecapFlushTimer) {
      clearTimeout(chatRecapFlushTimer);
      chatRecapFlushTimer = 0;
    }
    if (!chatRecapBuffer.length) return;
    const channelId =
      chatRecapBufferChannelId || getLiveChannelId() || chatRecapChannelHint;
    // 다시보기 메타 조회가 아직 끝나지 않았을 수 있다. 이때 먼저 splice 하면
    // 채널 힌트가 도착하기 직전에 모은 채팅을 영구히 잃으므로 버퍼를 유지한다.
    if (!channelId) {
      if (!chatRecapFlushTimer && chatRecapReady()) {
        chatRecapFlushTimer = window.setTimeout(
          flushChatRecap,
          CHAT_RECAP_FLUSH_MS,
        );
      }
      return;
    }
    const items = chatRecapBuffer.splice(0, chatRecapBuffer.length);
    const accountId = chatRecapBufferAccountId || chatRecapAccountId;
    const videoNo = chatRecapBufferVideoNo || getVodVideoNo() || 0;
    chatRecapBufferAccountId = "";
    chatRecapBufferChannelId = "";
    chatRecapBufferVideoNo = "";
    const pendingEmojis = recapEmojiPending;
    recapEmojiPending = Object.create(null);
    const payload = {
      source: CHAT_RECAP_SOURCE,
      accountId,
      channelId,
      videoNo,
      items,
      // 새로 보거나 URL이 바뀐 항목만 보낸다. 전체 사전을 매번 복사하면 오래 연
      // 탭에서 메시지 크기와 직렬화 비용이 계속 커진다.
      ...(Object.keys(pendingEmojis).length ? { emojis: pendingEmojis } : {}),
    };
    try {
      const target =
        window.top && window.top.location.origin === location.origin
          ? window.top
          : window;
      target.postMessage(payload, location.origin);
    } catch {
      try {
        window.postMessage(payload, "*"); // 같은 창 폴백(위 주석 참고)
      } catch {}
    }
  }

  function scheduleChatRecapFlush() {
    if (chatRecapBuffer.length >= CHAT_RECAP_FLUSH_COUNT) {
      flushChatRecap();
      return;
    }
    if (chatRecapFlushTimer) return;
    chatRecapFlushTimer = window.setTimeout(
      flushChatRecap,
      CHAT_RECAP_FLUSH_MS,
    );
  }

  // 채팅 메시지의 보낸 사람 해시. ⚠ 실측(commentBlock.js vodChatHash): 해시는
  //   최상위 userIdHash 가 아니라 profile(JSON 문자열) 안에 있는 경우가 많다.
  //   라이브 실시간 채팅은 uid 를 쓴다. 셋 다 확인해야 본인 판정이 걸린다.
  function readChatSenderHash(chatMessage) {
    const profile = chatMessage?.profile;
    if (profile) {
      try {
        const p = typeof profile === "string" ? JSON.parse(profile) : profile;
        if (p?.userIdHash) return String(p.userIdHash).toLowerCase();
      } catch {}
    }
    return String(
      chatMessage?.userIdHash || chatMessage?.uid || chatMessage?.userId || "",
    ).toLowerCase();
  }

  function collectChatRecap(row, chatMessage) {
    if (!chatRecapReady() || !chatMessage) return;
    const uid = readChatSenderHash(chatMessage);
    if (!uid || uid !== chatRecapAccountId) return; // 본인 채팅만
    const id = getChatHistoryMessageId(chatMessage);
    if (!id || chatRecapSeen.has(id)) return;
    const text = readChatRecapText(chatMessage);
    if (!text) return;
    // 문자열 본문에 토큰이 섞인 경우의 URL 은 extras.emojis 에 있다.
    if (text.includes("{:")) {
      try {
        const ex =
          typeof chatMessage.extras === "string"
            ? JSON.parse(chatMessage.extras)
            : chatMessage.extras;
        const map = ex?.emojis;
        if (map && typeof map === "object") {
          for (const [k, v] of Object.entries(map)) noteRecapEmoji(k, v);
        }
      } catch {}
    }
    chatRecapSeen.add(id);
    if (chatRecapSeen.size > CHAT_RECAP_SEEN_MAX) {
      const first = chatRecapSeen.values().next().value;
      if (first !== undefined) chatRecapSeen.delete(first);
    }
    const at = readChatEpochMs(chatMessage) || Date.now();
    const vodOffset = readVodPlayerMessageTime(chatMessage);
    if (!chatRecapBuffer.length) {
      chatRecapBufferAccountId = chatRecapAccountId;
      chatRecapBufferChannelId = getLiveChannelId() || chatRecapChannelHint;
      chatRecapBufferVideoNo = getVodVideoNo();
    }
    chatRecapBuffer.push({
      t: at,
      m: text.slice(0, 500),
      ...(vodOffset != null ? { v: Math.round(vodOffset / 1000) } : {}),
    });
    // 버퍼가 비정상적으로 불어나면(저장 쪽이 막힘) 오래된 것부터 버린다.
    if (chatRecapBuffer.length > CHAT_RECAP_BUFFER_MAX) {
      chatRecapBuffer.splice(0, chatRecapBuffer.length - CHAT_RECAP_BUFFER_MAX);
    }
    scheduleChatRecapFlush();
  }

  // 진단: 페이지 콘솔에서 MAIN 쪽 수집 상태를 확인한다.
  window.addEventListener("message", (e) => {
    if (e.source !== window) return;
    if (e.data?.source !== "cheese-chat-recap-debug") return;
    // 화면의 채팅 행에서 실제로 어떤 발신자 해시가 읽히는지 함께 찍는다
    // (본인 판정이 안 걸릴 때 어느 필드에 값이 있는지 바로 보이게).
    const samples = [];
    for (const row of document.querySelectorAll(CHAT_ROW_SELECTOR)) {
      if (samples.length >= 5) break;
      const m = getChatMessage(row);
      if (!m) continue;
      samples.push({
        hash: readChatSenderHash(m),
        mine: readChatSenderHash(m) === chatRecapAccountId,
        hasProfile: !!m.profile,
        profileType: typeof m.profile,
        topLevelKeys: Object.keys(m).slice(0, 15),
        text: String(readChatRecapText(m) || "").slice(0, 20),
        typeCode: Number(m?.msgTypeCode ?? m?.messageTypeCode ?? 1),
      });
    }
    console.log("[치즈 플래터] 리캡 수집(MAIN)", {
      on: chatRecapOn,
      accountId: chatRecapAccountId,
      channelHint: chatRecapChannelHint,
      liveChannel: getLiveChannelId(),
      buffered: chatRecapBuffer.length,
      seen: chatRecapSeen.size,
      observerOn: isChatObserverHealthy(),
      rows: document.querySelectorAll(CHAT_ROW_SELECTOR).length,
      samples,
    });
  });

  // 페이지를 떠날 때 남은 버퍼를 흘려보낸다(마지막 몇 건이 사라지지 않게).
  window.addEventListener("pagehide", flushChatRecap);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushChatRecap();
  });

  function parseJsonSafe(str) {
    try {
      return JSON.parse(str);
    } catch {
      return null;
    }
  }

  // chatMessage에서 원문 텍스트와 이모티콘 맵을 읽는다(객체/JSON 문자열 모두).
  // 채팅 content 를 문자열로 정규화한다. 보통 문자열이지만, 관리자 전용 전환 타이밍과의
  // 레이스 등으로 content 가 세그먼트 '객체 배열'로 올 때가 있다. 그대로 String() 하면
  // "[object Object],[object Object]..." 가 되므로, 배열이면 각 세그먼트에서 텍스트를
  // 뽑아 잇는다(객체는 text/value/content/message/msg 순, 문자열 요소는 그대로).
  function normalizeChatContent(content) {
    if (content == null) return "";
    if (typeof content === "string") return content;
    if (Array.isArray(content)) {
      return content
        .map((seg) => {
          if (typeof seg === "string") return seg;
          if (seg && typeof seg === "object") {
            const t =
              seg.text ?? seg.value ?? seg.content ?? seg.message ?? seg.msg;
            return typeof t === "string" ? t : "";
          }
          return "";
        })
        .join("");
    }
    if (typeof content === "object") {
      const t =
        content.text ??
        content.value ??
        content.content ??
        content.message ??
        content.msg;
      return typeof t === "string" ? t : "";
    }
    return String(content);
  }

  function isBlindPlaceholderText(value) {
    const text = String(value || "").trim();
    return BLIND_PLACEHOLDER_TEXTS.includes(text);
  }

  // 공지 행 구조: div._item_ > div._container_ > div._inner_ > p._title_ + p._description_
  // 제목 p 에만 클래스가 붙어 있어 p[class*='_title_'] 로 좁힌다(채팅 행 전체를 훑지 않음).
  const ADMIN_ONLY_TITLE_SELECTOR = "p[class*='_title_']";

  function containsAdminOnlyChatNotice(node) {
    const element =
      node instanceof Element
        ? node
        : node?.parentElement instanceof Element
          ? node.parentElement
          : null;
    if (!element) return false;
    const candidates = element.matches(ADMIN_ONLY_TITLE_SELECTOR)
      ? [element]
      : element.querySelectorAll(ADMIN_ONLY_TITLE_SELECTOR);
    return [...candidates].some(
      (candidate) =>
        String(candidate.textContent || "").trim() === ADMIN_ONLY_CHAT_TITLE,
    );
  }

  function isAdminOnlyChatActive() {
    // 한 번 감지되면 유지한다(공지 행이 스크롤로 사라져도 상태는 그대로이므로).
    if (adminOnlyChatLatched) return true;
    const aside =
      document.querySelector("aside#aside-chatting") ||
      document.querySelector("aside#vod-aside");
    if (aside && containsAdminOnlyChatNotice(aside)) {
      adminOnlyChatLatched = true;
    }
    return adminOnlyChatLatched;
  }

  function readChatOriginal(chatMessage) {
    if (!chatMessage || typeof chatMessage !== "object") return null;
    const msgTypeCode =
      chatMessage.msgTypeCode || chatMessage.messageTypeCode || 1;
    if (msgTypeCode === 30 || msgTypeCode === 11 || msgTypeCode === 12) {
      return null; // 시스템/구독 합성 메시지 제외
    }
    const text =
      normalizeChatContent(chatMessage.content) ||
      normalizeChatContent(chatMessage.msg);
    // React props 자체가 이미 가림 문구로 교체된 경우에는 원문으로 취급하지 않는다.
    // 이 값을 다시 DOM에 쓰면 치지직 렌더와 확장이 같은 문구를 반복 교체할 수 있다.
    if (!text || isBlindPlaceholderText(text)) return null;
    let extras = chatMessage.extras;
    if (typeof extras === "string") extras = parseJsonSafe(extras);
    const emojis =
      extras && typeof extras.emojis === "object" && extras.emojis
        ? extras.emojis
        : {};
    return { text, emojis };
  }

  // ── 시간 span 삽입/제거 ───────────────────────────────────────────────────
  function normalizeChatTimestampFormat(value) {
    return value === "12h-en" || value === "12h-ko" ? value : "24h";
  }

  function formatChatTimestamp(epochMs) {
    const date = new Date(epochMs);
    const hour24 = date.getHours();
    const minutes = String(date.getMinutes()).padStart(2, "0");
    if (chatTimestampFormat === "24h") {
      return `${String(hour24).padStart(2, "0")}:${minutes}`;
    }
    const hour12 = hour24 % 12 || 12;
    if (chatTimestampFormat === "12h-ko") {
      return `${hour24 < 12 ? "오전" : "오후"} ${hour12}:${minutes}`;
    }
    return `${hour24 < 12 ? "AM" : "PM"} ${hour12}:${minutes}`;
  }

  // ── 작성 기기(osType) 아이콘 ───────────────────────────────────────────────
  // extras 는 JSON 문자열로 오고 osType 은 "PC" | "AOS" | "IOS". 값이 없거나 모르는
  // 값이면 아무것도 표시하지 않는다(빈 자리로 두지 않고 아예 생략).
  function readChatOsType(chatMessage) {
    let extras = chatMessage?.extras;
    if (typeof extras === "string") extras = parseJsonSafe(extras);
    const os = extras?.osType;
    if (typeof os !== "string") return "";
    const upper = os.toUpperCase();
    return upper === "PC" || upper === "AOS" || upper === "IOS" ? upper : "";
  }

  // Lucide 아이콘(stroke 기반, currentColor, 24x24) — monitor/smartphone/apple.
  // 원본 path 를 그대로 옮겼다(ISC, THIRD_PARTY_NOTICES.md 참고).
  const OS_ICON_SVG = {
    PC: '<rect width="20" height="14" x="2" y="3" rx="2"/><line x1="8" x2="16" y1="21" y2="21"/><line x1="12" x2="12" y1="17" y2="21"/>',
    AOS: '<rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/>',
    IOS: '<path d="M12 6.528V3a1 1 0 0 1 1-1h0"/><path d="M18.237 21A15 15 0 0 0 22 11a6 6 0 0 0-10-4.472A6 6 0 0 0 2 11a15.1 15.1 0 0 0 3.763 10 3 3 0 0 0 3.648.648 5.5 5.5 0 0 1 5.178 0A3 3 0 0 0 18.237 21"/>',
  };
  const OS_ICON_LABEL = { PC: "PC", AOS: "안드로이드", IOS: "iOS" };
  const OS_ICON_TYPES = ["PC", "AOS", "IOS"];
  const OS_ICON_IMAGE_MAX_BYTES = 50 * 1024;
  const OS_ICON_SVG_TAGS = new Set([
    "circle",
    "ellipse",
    "g",
    "line",
    "path",
    "polygon",
    "polyline",
    "rect",
  ]);
  const OS_ICON_SVG_ATTRIBUTES = new Set([
    "clip-rule",
    "cx",
    "cy",
    "d",
    "fill",
    "fill-opacity",
    "fill-rule",
    "height",
    "opacity",
    "points",
    "r",
    "rx",
    "ry",
    "stroke",
    "stroke-dasharray",
    "stroke-dashoffset",
    "stroke-linecap",
    "stroke-linejoin",
    "stroke-miterlimit",
    "stroke-opacity",
    "stroke-width",
    "transform",
    "width",
    "x",
    "x1",
    "x2",
    "y",
    "y1",
    "y2",
  ]);
  const OS_ICON_SVG_ROOT_ATTRIBUTES = new Set([
    "clip-rule",
    "fill",
    "fill-opacity",
    "fill-rule",
    "opacity",
    "stroke",
    "stroke-dasharray",
    "stroke-dashoffset",
    "stroke-linecap",
    "stroke-linejoin",
    "stroke-miterlimit",
    "stroke-opacity",
    "stroke-width",
  ]);

  // 설정 파일은 사용자가 직접 편집할 수도 있고 페이지 스크립트가 postMessage를 보낼
  // 수도 있으므로 MAIN world에서도 다시 정제한다. 허용한 도형만 새 SVG 노드로 복사해
  // script/foreignObject/image/use/style/event/href/외부 URL이 DOM에 들어오지 못하게 한다.
  function sanitizeChatOsSvgTemplate(value) {
    const source = String(value || "").trim();
    if (!source || source.length > 12000) return null;
    try {
      const parsed = new DOMParser().parseFromString(source, "image/svg+xml");
      const root = parsed.documentElement;
      if (root?.localName !== "svg" || root.querySelector("parsererror")) {
        return null;
      }
      const viewBoxValues = String(root.getAttribute("viewBox") || "0 0 24 24")
        .trim()
        .split(/[\s,]+/)
        .map(Number);
      if (
        viewBoxValues.length !== 4 ||
        viewBoxValues.some((number) => !Number.isFinite(number)) ||
        viewBoxValues[2] <= 0 ||
        viewBoxValues[3] <= 0 ||
        viewBoxValues[2] > 10000 ||
        viewBoxValues[3] > 10000
      ) {
        return null;
      }
      const unsafeValue = (raw) =>
        /(?:javascript:|data:|url\s*\(|<|>)/i.test(raw);
      const clean = (node) => {
        for (const child of [...node.childNodes]) {
          if (child.nodeType !== Node.ELEMENT_NODE) {
            child.remove();
            continue;
          }
          const tag = child.localName?.toLowerCase();
          if (!OS_ICON_SVG_TAGS.has(tag)) {
            child.remove();
            continue;
          }
          for (const attribute of [...child.attributes]) {
            const name = attribute.name.toLowerCase();
            if (
              !OS_ICON_SVG_ATTRIBUTES.has(name) ||
              unsafeValue(attribute.value)
            ) {
              child.removeAttribute(attribute.name);
            }
          }
          clean(child);
        }
      };
      clean(root);
      if (!root.children.length) return null;
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", viewBoxValues.join(" "));
      [...root.attributes].forEach((attribute) => {
        const name = attribute.name.toLowerCase();
        if (
          name !== "viewbox" &&
          OS_ICON_SVG_ROOT_ATTRIBUTES.has(name) &&
          !unsafeValue(attribute.value)
        ) {
          svg.setAttribute(name, attribute.value);
        }
      });
      [...root.children].forEach((child) => {
        svg.appendChild(document.importNode(child, true));
      });
      svg.setAttribute("aria-hidden", "true");
      return svg;
    } catch {
      return null;
    }
  }

  function normalizeChatOsCustomIconTemplates(value) {
    const source = value && typeof value === "object" ? value : {};
    const templates = {};
    const signatures = {};
    OS_ICON_TYPES.forEach((type) => {
      const raw = source[type];
      const icon = typeof raw === "string" ? { type: "svg", data: raw } : raw;
      if (!icon || typeof icon !== "object") return;
      const template =
        icon.type === "image"
          ? createChatOsImageTemplate(icon.data)
          : sanitizeChatOsSvgTemplate(icon.data);
      if (!template) return;
      templates[type] = template;
      signatures[type] =
        `${icon.type === "image" ? "image" : "svg"}:${template.outerHTML}`;
    });
    return { templates, signature: JSON.stringify(signatures) };
  }

  function sanitizeChatOsImageData(value) {
    const source = String(value || "").trim();
    const match = source.match(
      /^data:image\/webp;base64,([a-z0-9+/]+={0,2})$/i,
    );
    if (!match) return null;
    const encoded = match[1];
    const padding = encoded.endsWith("==") ? 2 : encoded.endsWith("=") ? 1 : 0;
    const bytes = Math.floor((encoded.length * 3) / 4) - padding;
    return bytes > 0 && bytes <= OS_ICON_IMAGE_MAX_BYTES ? source : null;
  }

  function createChatOsImageTemplate(value) {
    const data = sanitizeChatOsImageData(value);
    if (!data) return null;
    const image = document.createElement("img");
    image.src = data;
    image.alt = "";
    image.draggable = false;
    image.decoding = "async";
    image.setAttribute("aria-hidden", "true");
    return image;
  }

  function createDefaultChatOsSvg(osType) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    svg.innerHTML = OS_ICON_SVG[osType];
    return svg;
  }

  function placeChatOsIcon(row, span, nicknameBtn) {
    const parent = nicknameBtn?.parentNode;
    if (!parent) return false;
    const timeSpan = row.querySelector(":scope .cheese-chat-time");
    if (timeSpan?.parentNode === parent) {
      if (chatOsIconPosition === "before") {
        if (span.parentNode === parent && siblingPastTnickMark(timeSpan, "previousSibling") === span) {
          return true;
        }
        parent.insertBefore(span, timeSpan);
      } else {
        if (span.parentNode === parent && siblingPastTnickMark(timeSpan, "nextSibling") === span) {
          return true;
        }
        timeSpan.insertAdjacentElement("afterend", span);
      }
    } else {
      if (span.parentNode === parent && siblingPastTnickMark(nicknameBtn, "previousSibling") === span) {
        return true;
      }
      parent.insertBefore(span, nicknameBtn);
    }
    return true;
  }

  // 투명 닉네임 표시는 자리를 고를 수 있어 아이콘과 시간 사이에도 온다. 그 표시는 건너뛰고 비교한다.
  function siblingPastTnickMark(node, direction) {
    const sibling = node[direction];
    return sibling?.classList?.contains("cheese-tnick-mark") ? sibling[direction] : sibling;
  }

  // 예전 치지직은 메시지 상자에 scale_NNN 클래스로 배율을 걸었다. 그 클래스가 없으면 null 을 돌려
  // 아이콘의 변수를 지운다 — 그러면 CSS 가 치지직 새 배율 변수(--chat-scale, 채팅 목록 상자에 걸림)를
  // 물려받아 쓴다(실측 2026-11-13: 100~170% 에서 글자는 커지는데 아이콘은 12.88px 그대로였다).
  function readChatOsNativeScale(element) {
    for (const className of element?.classList || []) {
      const match = className.match(/(?:^|_)scale_(\d+)(?:_|$)/);
      if (!match) continue;
      const percent = Number(match[1]);
      if (Number.isFinite(percent) && percent >= 50 && percent <= 300) {
        return String(percent / 100);
      }
    }
    return null;
  }

  function setChatOsNativeScale(icon, scale) {
    if (scale == null) {
      if (icon.style.getPropertyValue("--cheese-chat-os-native-scale")) {
        icon.style.removeProperty("--cheese-chat-os-native-scale");
      }
    } else if (icon.style.getPropertyValue("--cheese-chat-os-native-scale") !== scale) {
      icon.style.setProperty("--cheese-chat-os-native-scale", scale);
    }
  }

  function updateChatOsNativeScale(container) {
    const scale = readChatOsNativeScale(container);
    container.querySelectorAll(".cheese-chat-os, .cheese-tnick-mark").forEach((icon) => {
      setChatOsNativeScale(icon, scale);
    });
  }

  function observeChatOsNativeScale(container) {
    if (!container || chatOsScaleObserverTargets.has(container)) return;
    if (!chatOsScaleObserver) {
      chatOsScaleObserver = new MutationObserver((mutations) => {
        mutations.forEach((mutation) =>
          updateChatOsNativeScale(mutation.target),
        );
      });
    }
    chatOsScaleObserver.observe(container, {
      attributes: true,
      attributeFilter: ["class"],
    });
    chatOsScaleObserverTargets.add(container);
    chatOsScaleObserverTargetCount += 1;

    if (chatOsScaleObserverTargetCount % 32 === 0) {
      const connected = [...chatOsScaleObserverTargets].filter(
        (target) => target.isConnected,
      );
      if (connected.length !== chatOsScaleObserverTargets.size) {
        chatOsScaleObserver.disconnect();
        chatOsScaleObserverTargets = new Set(connected);
        chatOsScaleObserverTargets.forEach((target) =>
          chatOsScaleObserver.observe(target, {
            attributes: true,
            attributeFilter: ["class"],
          }),
        );
      }
    }
  }

  function clearChatOsNativeScaleObserver() {
    chatOsScaleObserver?.disconnect();
    chatOsScaleObserver = null;
    chatOsScaleObserverTargets.clear();
    chatOsScaleObserverTargetCount = 0;
  }

  function syncChatOsNativeScale(row, icon) {
    const message = row.querySelector(CHAT_MESSAGE_SELECTOR);
    const container = message?.parentElement;
    if (!container) return;
    setChatOsNativeScale(icon, readChatOsNativeScale(container));
    observeChatOsNativeScale(container);
  }

  function applyOsIcon(row, osType) {
    if (OS_ICON_SVG[osType]) {
      row.setAttribute(CHAT_HISTORY_OS_ATTR, osType);
    } else {
      row.removeAttribute(CHAT_HISTORY_OS_ATTR);
    }
    const existing = row.querySelector(":scope .cheese-chat-os");
    if (existing) {
      if (
        existing.dataset.os === osType &&
        existing.dataset.iconVersion === String(chatOsIconVersion)
      ) {
        const nicknameBtn =
          row.querySelector("button[class*='_nickname_']") ||
          row.querySelector("[class*='_nickname_']");
        syncChatOsNativeScale(row, existing);
        return placeChatOsIcon(row, existing, nicknameBtn);
      }
      existing.remove(); // 행 재사용 또는 사용자 아이콘 변경
    }
    if (!OS_ICON_SVG[osType]) return true;
    const nicknameBtn =
      row.querySelector("button[class*='_nickname_']") ||
      row.querySelector("[class*='_nickname_']");
    if (!nicknameBtn || !nicknameBtn.parentNode) return false;
    const span = document.createElement("span");
    span.className = "cheese-chat-os";
    span.dataset.os = osType;
    span.dataset.iconVersion = String(chatOsIconVersion);
    span.title = OS_ICON_LABEL[osType] || osType;
    span.setAttribute("aria-label", span.title);
    const customTemplate = chatOsCustomIconTemplates[osType];
    span.appendChild(
      customTemplate
        ? customTemplate.cloneNode(true)
        : createDefaultChatOsSvg(osType),
    );
    syncChatOsNativeScale(row, span);
    return placeChatOsIcon(row, span, nicknameBtn);
  }

  function removeAllOsIcons() {
    document.querySelectorAll(".cheese-chat-os").forEach((el) => el.remove());
    if (!showTransparentNickMark) clearChatOsNativeScaleObserver();
  }

  // ── 투명 닉네임 구분 표시(판별·배정은 transparentNick.js) ─────────────────
  function readTransparentNickCombo(chatMessage) {
    if (!globalThis.CheeseTransparentNick.isTransparent(chatMessage)) return -1;
    const userHash = readChatSenderHash(chatMessage);
    let extras = chatMessage?.extras;
    if (typeof extras === "string") extras = parseJsonSafe(extras);
    const videoNo = getVodVideoNo();
    const room = videoNo
      ? `video:${videoNo}`
      : getLiveChannelId() || String(extras?.streamingChannelId || "");
    return userHash && room
      ? globalThis.CheeseTransparentNick.comboFor(room, userHash)
      : -1;
  }

  // 고른 자리의 [부모, 바로 뒤 요소]. 기기·시간이 꺼져 있으면 채팅 줄 순서대로 다음 항목 앞이 된다.
  // 치지직 행 구조: 시간·기기, button._nickname_ > _container_ > (_wrapper_ 배지, _nickname_ 이름), 내용.
  function transparentNickSlot(row, nicknameBtn, span) {
    const parent = nicknameBtn.parentNode;
    if (transparentNickPosition === "nickname") {
      const name = nicknameBtn.querySelector(
        "[class*='_container_'] > [class*='_nickname_']",
      );
      return name ? [name.parentNode, name] : [parent, nicknameBtn];
    }
    if (transparentNickPosition === "message") {
      const text = getRowMessageSpan(row);
      if (text?.parentNode === parent) return [parent, text];
      const next = nicknameBtn.nextSibling;
      return [parent, next === span ? span.nextSibling : next];
    }
    const inParent = (selector) => {
      const element = row.querySelector(`:scope ${selector}`);
      return element?.parentNode === parent ? element : null;
    };
    const os = inParent(".cheese-chat-os");
    const time = inParent(".cheese-chat-time");
    const head = chatOsIconPosition === "before"
      ? [["device", os], ["time", time]]
      : [["time", time], ["device", os]];
    const from = head.findIndex(([key]) => key === transparentNickPosition);
    const anchor = from < 0 ? null : head.slice(from).find(([, element]) => element)?.[1];
    return [parent, anchor || nicknameBtn];
  }

  function applyTransparentNickMark(row, chatMessage) {
    const combo = readTransparentNickCombo(chatMessage);
    let span = row.querySelector(":scope .cheese-tnick-mark");
    if (combo < 0) {
      span?.remove(); // 행 재사용
      return true;
    }
    const nicknameBtn =
      row.querySelector("button[class*='_nickname_']") ||
      row.querySelector("[class*='_nickname_']");
    if (!nicknameBtn?.parentNode) return false;
    if (span?.dataset.tnickCombo !== String(combo)) {
      span?.remove();
      span = document.createElement("span");
      span.className = "cheese-tnick-mark";
      span.dataset.tnickCombo = String(combo);
      span.setAttribute("style", globalThis.CheeseTransparentNick.markStyle(combo));
      span.title = globalThis.CheeseTransparentNick.LABEL;
      span.setAttribute("aria-label", span.title);
      span.innerHTML = globalThis.CheeseTransparentNick.markSvg(combo);
    }
    syncChatOsNativeScale(row, span);
    const [parent, next] = transparentNickSlot(row, nicknameBtn, span);
    if (span.parentNode !== parent || span.nextSibling !== next) {
      parent.insertBefore(span, next);
    }
    return true;
  }

  function removeAllTransparentNickMarks() {
    document.querySelectorAll(".cheese-tnick-mark").forEach((el) => el.remove());
    if (!showChatOsIcon) clearChatOsNativeScaleObserver();
  }

  // ── 닉네임 숨김 ───────────────────────────────────────────────────────────
  // 예외(숨기지 않음): 방장·매니저 등 역할 보유자, 인증 마크(파트너·챌린저·공식) 채널.
  // ⚠ userRoleCode 문자열은 치지직이 바꿀 수 있어 '값 목록'으로 판정하지 않는다.
  // common_user 가 아니면 전부 역할자로 본다(모르는 역할이 생겨도 안전한 쪽으로).
  function isChatRoleExempt(row, chatMessage) {
    let profile = chatMessage?.profile;
    if (typeof profile === "string") profile = parseJsonSafe(profile);
    if (profile && typeof profile === "object") {
      // 인증 마크: 2026-11 부터 verifiedMarkType(PARTNER·CHALLENGER·OFFICIAL)로 온다
      if (profile.verifiedMark === true || /^(?:PARTNER|CHALLENGER|OFFICIAL)$/.test(String(profile.verifiedMarkType || ""))) return true;
      const role = String(profile.userRoleCode || "").toLowerCase();
      if (role) {
        // ⚠ 여기서 바로 반환한다. 아래 DOM 폴백까지 내려가면 '일반 시청자'(대다수)
        // 마다 서브트리 querySelector 가 돌아 폭주 채팅에서 부하가 누적된다.
        // 역할을 읽었으면 그 값이 결론이다.
        return role !== "common_user";
      }
    }
    // 여기까지 왔다 = profile 을 읽지 못했거나 userRoleCode 가 비어 있다(다시보기 등).
    // 그때만 DOM 에서 역할 배지를 찾는다. 치지직은 방장·매니저 배지를 닉네임 앞
    // _badge_ 컨테이너에 그린다.
    return !!row.querySelector(
      "[class*='_badge_'] img, [class*='_streamer_'], [class*='_manager_']",
    );
  }

  // ⚠ '숨길 행에 클래스를 붙이는' 방식이면, 행 처리가 rAF 배치(6ms 예산)로 밀리는
  // 동안 치지직이 먼저 렌더해 닉네임이 한 프레임 번쩍인다(플로팅 버튼 클릭 후 대량
  // 삽입 시 특히). 그래서 반대로 간다 — CSS 는 기능이 켜지면 전부 숨기고, 판정이
  // 끝난 예외 행에만 이 클래스를 붙여 되살린다.
  function applyNicknameHide(row, chatMessage) {
    const exempt = isChatRoleExempt(row, chatMessage);
    row.classList.toggle("cheese-chat-nick-shown", exempt);
    return true;
  }

  function removeAllNicknameHides() {
    document
      .querySelectorAll(".cheese-chat-nick-shown")
      .forEach((el) => el.classList.remove("cheese-chat-nick-shown"));
  }

  // 채팅창을 위로 스크롤하면 새 채팅이 하단 '플로팅 버튼'으로 미리 보인다. 이건 채팅
  // 행(_item_)이 아니라 별도 요소라 processRow 가 닿지 않는다. 여기서 따로 처리한다.
  // ⚠ 이 버튼 마크업에는 역할 정보가 없다(팬 배지만 있음). React props 에서
  // chatMessage 를 찾아 역할을 판정하고, 못 찾으면 숨기지 않는다(안전한 쪽).
  const FLOATING_CHAT_SELECTOR =
    "[class*='_floating_'] > button[class*='_button_chatting_']";
  function applyFloatingNicknameHide() {
    const buttons = document.querySelectorAll(FLOATING_CHAT_SELECTOR);
    buttons.forEach((btn) => {
      if (!hideChatNickname && !hideChatBadge) {
        btn.classList.remove("cheese-chat-nick-shown");
        delete btn.dataset.cheeseFloatSig;
        return;
      }
      // ⚠ 이 함수는 MutationObserver 콜백에서 매 변이마다 불린다(폭주 채팅에서 초당
      // 수십 회). 판정에는 fiber 탐색(최대 90단계)이 들어가므로, 표시 중인 메시지가
      // 그대로면 건너뛴다. 시그니처는 닉네임+본문 텍스트로 충분하다.
      const sig = btn.textContent || "";
      if (btn.dataset.cheeseFloatSig === sig) return;
      btn.dataset.cheeseFloatSig = sig;
      const msg = getChatMessage(btn) || getChatMessageFromAncestors(btn);
      // props 를 못 읽으면 역할을 확인할 수 없다 — 방장·매니저 채팅이 잘못 가려지지
      // 않도록 '표시'(예외) 쪽으로 둔다.
      const exempt = msg ? isChatRoleExempt(btn, msg) : true;
      btn.classList.toggle("cheese-chat-nick-shown", exempt);
    });
  }

  // 닉네임 앞에 회색 시간 span을 삽입한다. 이미 있으면 현재 설정 형식으로 갱신한다.
  // playerMs: 다시보기면 그 채팅을 쓴 영상 위치(ms). 시간을 누르면 그곳으로 옮긴다.
  function applyTimestamp(row, epochMs, playerMs = null) {
    row.setAttribute(CHAT_HISTORY_EPOCH_ATTR, String(epochMs));
    const existing = row.querySelector(":scope .cheese-chat-time");
    if (existing) {
      setChatTimePlayerMs(existing, playerMs);
      const epochText = String(epochMs);
      const formatted = formatChatTimestamp(epochMs);
      if (existing.dataset.chatEpochMs !== epochText) {
        existing.dataset.chatEpochMs = epochText;
      }
      if (existing.textContent !== formatted) {
        existing.textContent = formatted;
      }
      return true;
    }
    const nicknameBtn =
      row.querySelector("button[class*='_nickname_']") ||
      row.querySelector("[class*='_nickname_']");
    if (!nicknameBtn || !nicknameBtn.parentNode) return false;
    const span = document.createElement("span");
    span.className = "cheese-chat-time";
    span.dataset.chatEpochMs = String(epochMs);
    setChatTimePlayerMs(span, playerMs);
    span.textContent = formatChatTimestamp(epochMs);
    nicknameBtn.parentNode.insertBefore(span, nicknameBtn);
    return true;
  }

  function setChatTimePlayerMs(span, playerMs) {
    if (playerMs == null) {
      if (span.dataset.chatPlayerMs != null) delete span.dataset.chatPlayerMs;
    } else if (span.dataset.chatPlayerMs !== String(playerMs)) {
      span.dataset.chatPlayerMs = String(playerMs);
    }
  }

  // ── 다시보기 채팅 시간 클릭 이동(설정 - 채팅 시간 표시 > 시간을 누르면 그 장면으로 이동) ──
  // 시간 글자에 적어 둔 영상 위치(data-chat-player-ms)로 옮긴다. 내 다시보기 채팅 줄
  // (replayLocalChat.js)도 같은 속성을 단다. 채팅은 장면을 보고 몇 초 뒤에 쓰이므로
  // 고른 만큼 앞으로 옮긴다. 표시된 시간은 실제 시각이라 툴팁으로 영상 위치를 알린다.
  // ⚠ 감시자를 두지 않는다. 문서에서 클릭·마우스 올림 하나씩만 받는다(캡처 단계라 치지직
  //   행의 클릭 동작보다 먼저 받아 막는다).
  let chatTimeSeekOn = false;
  let chatTimeSeekOffset = 3;
  function chatTimeSeekTarget(node) {
    if (!chatTimeSeekOn || !location.pathname.startsWith("/video/")) return null;
    const span = node instanceof Element
      ? node.closest(".cheese-chat-time[data-chat-player-ms]")
      : null;
    if (!span || !span.closest("aside#vod-aside")) return null;
    const ms = Number(span.dataset.chatPlayerMs);
    if (!Number.isFinite(ms) || ms < 0) return null;
    return { span, seconds: Math.max(0, ms / 1000 - chatTimeSeekOffset) };
  }
  function formatVideoPosition(seconds) {
    const total = Math.floor(seconds);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const sec = String(total % 60).padStart(2, "0");
    return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
  }
  document.addEventListener("click", (event) => {
    const hit = chatTimeSeekTarget(event.target);
    if (!hit) return;
    event.preventDefault();
    event.stopPropagation();
    const video =
      document.querySelector("#player_layout video") || document.querySelector("video");
    if (!(video instanceof HTMLVideoElement)) return;
    video.currentTime = hit.seconds;
    video.play?.()?.catch?.(() => {});
  }, true);
  document.addEventListener("mouseover", (event) => {
    const hit = chatTimeSeekTarget(event.target);
    if (!hit) return;
    const title = `영상 ${formatVideoPosition(hit.seconds)}로 이동`;
    if (hit.span.title !== title) hit.span.title = title;
  }, true);
  function setChatTimeSeek(on, offset) {
    const next = on === true;
    chatTimeSeekOffset = [0, 3, 5, 10].includes(Number(offset)) ? Number(offset) : 3;
    if (chatTimeSeekOn && !next) {
      // 끄면 마우스를 올렸을 때 단 안내를 걷는다.
      document.querySelectorAll(".cheese-chat-time[data-chat-player-ms][title]")
        .forEach((span) => span.removeAttribute("title"));
    }
    chatTimeSeekOn = next;
  }

  function removeAllTimestamps() {
    document.querySelectorAll(".cheese-chat-time").forEach((el) => el.remove());
  }

  // 구버전 moa 호환 폴백. ⚠ 이 마커들은 '이미 렌더된 채팅 요소'에 박혀 있어서
  // 사용자가 moa 기능을 끈 뒤에도 스크롤백에 남는다. 그대로 믿으면 한 번 켰다 끈 것만으로
  // 우리 기능이 영영 잠긴다('가려진 채팅 표시'가 계속 비활성).
  // 신버전 moa 는 켤 때 <html>에 *-enabled 를 붙이므로, moa 클래스가 하나라도 보이면
  // 폴백을 쓰지 않고 enabled 판정만 따른다.
  function isModernMoaPresent() {
    for (const cls of document.documentElement.classList) {
      if (cls.startsWith("chzzk-badge-moa-")) return true;
    }
    return false;
  }

  function moaLegacyMark(selector) {
    if (isModernMoaPresent()) return false;
    return !!document.querySelector(selector);
  }

  // badge-moa-chat이 시간 표시 기능을 켰으면 우리는 양보(중복 방지).
  // 신버전 moa는 <html>에 enabled 클래스를 붙여 채팅이 없어도 즉시 감지된다.
  function moaShowingTime() {
    return (
      document.documentElement.classList.contains(
        "chzzk-badge-moa-chat-timestamp-enabled",
      ) || moaLegacyMark(".chzzk-badge-moa-chat-time")
    );
  }

  // ── 가려진 채팅 복원 ──────────────────────────────────────────────────────
  // badge-moa-chat이 복원 기능을 켰으면 양보. 신버전 moa는 <html>에 enabled
  // 클래스를 붙여 가려진 채팅이 올라오기 전에도 감지된다(구버전: 복원 마커 폴백).
  function moaRestoring() {
    return (
      document.documentElement.classList.contains(
        "chzzk-badge-moa-restore-blind-enabled",
      ) || moaLegacyMark(".chzzk-badge-moa-blind-restored-text")
    );
  }

  // 메시지 텍스트 span = _chatting_message_ 하위 _text_ 중 _nickname_ 버튼 밖의 것.
  function getRowMessageSpan(row) {
    const message = row.querySelector("[class*='_chatting_message_']") || row;
    const candidates = message.querySelectorAll("[class*='_text_']");
    for (const span of candidates) {
      if (!span.closest("[class*='_nickname_']")) return span;
    }
    return null;
  }

  function getRowNickname(row) {
    const node = row.querySelector("[class*='_nickname_'] [class*='_text_']");
    return node ? String(node.textContent || "").trim() : "";
  }

  function isHiddenRow(row) {
    return (
      row.matches("[class*='_is_hidden_']") ||
      !!row.querySelector("[class*='_is_hidden_']")
    );
  }

  function getRestorablePlaceholder(row) {
    if (!isHiddenRow(row)) return "";
    const span = getRowMessageSpan(row);
    if (!(span instanceof HTMLElement)) return "";
    const current = String(span.textContent || "").trim();
    if (isBlindPlaceholderText(current)) return current;
    const restored = restoredRowInfo.get(row);
    const originalPlaceholder = String(restored?.placeholder || "").trim();
    if (
      span.classList.contains("cheese-blind-restored-text") &&
      isBlindPlaceholderText(originalPlaceholder)
    ) {
      return originalPlaceholder;
    }
    return "";
  }

  function canWriteRestore(row, chatMessage, placeholder) {
    const signature = [
      chatCacheKey(chatMessage),
      getRowNickname(row),
      placeholder,
    ].join("|");
    const previous = restoreWriteState.get(row);
    const state =
      previous?.signature === signature ? previous : { signature, attempts: 0 };
    if (state.attempts >= RESTORE_WRITE_MAX) return false;
    state.attempts += 1;
    restoreWriteState.set(row, state);
    return true;
  }

  function getBlindRestoreLabel(placeholder) {
    const text = String(placeholder || "");
    if (text.includes("클린봇")) return "(클린봇)";
    if (text.includes("블라인드")) return "(블라인드)";
    return "";
  }

  // {:emojiKey:} 토큰을 텍스트 노드 + <img>로 조립.
  function buildRestoredMessageFragment(text, emojiMap) {
    const fragment = document.createDocumentFragment();
    // text 는 보통 문자열이지만, 방어적으로 정규화(배열/객체 → 텍스트)해 절대
    // "[object Object]" 가 표시되지 않게 한다.
    const messageText =
      typeof text === "string" ? text : normalizeChatContent(text);
    if (!messageText) return fragment;
    const hasEmojis =
      emojiMap &&
      typeof emojiMap === "object" &&
      Object.keys(emojiMap).length > 0;
    if (!hasEmojis) {
      fragment.appendChild(document.createTextNode(messageText));
      return fragment;
    }
    const tokenPattern = /\{:([^:}]+):\}/g;
    let lastIndex = 0;
    let match = null;
    while ((match = tokenPattern.exec(messageText)) !== null) {
      const key = String(match[1] || "").trim();
      const url = emojiMap[key];
      if (match.index > lastIndex) {
        fragment.appendChild(
          document.createTextNode(messageText.slice(lastIndex, match.index)),
        );
      }
      if (typeof url === "string" && url) {
        const img = document.createElement("img");
        img.src = url;
        img.alt = "";
        img.className = "cheese-blind-emoji";
        img.width = 24;
        img.height = 24;
        img.loading = "lazy";
        img.decoding = "async";
        img.draggable = false;
        fragment.appendChild(img);
      } else {
        fragment.appendChild(document.createTextNode(match[0]));
      }
      lastIndex = tokenPattern.lastIndex;
    }
    if (lastIndex < messageText.length) {
      fragment.appendChild(
        document.createTextNode(messageText.slice(lastIndex)),
      );
    }
    return fragment;
  }

  // 가려진 행을 원문(텍스트+이모티콘)으로 복원.
  function applyRestore(row, original) {
    const span = getRowMessageSpan(row);
    if (!(span instanceof HTMLElement)) return;
    if (!restoredRowInfo.has(row)) {
      restoredRowInfo.set(row, {
        placeholder: String(span.textContent || ""),
        nickname: getRowNickname(row),
      });
    }
    const info = restoredRowInfo.get(row);
    const label = getBlindRestoreLabel(info?.placeholder || span.textContent);
    const fragment = buildRestoredMessageFragment(
      original.text,
      original.emojis,
    );
    if (label) fragment.appendChild(document.createTextNode(` ${label}`));
    span.textContent = "";
    span.appendChild(fragment);
    span.classList.add("cheese-blind-restored-text");
  }

  // OFF: 복원된 행을 원래 가림 문구로 되돌린다.
  function revertAllRestores() {
    document.querySelectorAll(".cheese-blind-restored-text").forEach((span) => {
      const row = span.closest("[class*='_item_']");
      const info = row ? restoredRowInfo.get(row) : null;
      span.textContent = info ? info.placeholder : span.textContent;
      span.classList.remove("cheese-blind-restored-text");
      if (row) restoredRowInfo.delete(row);
    });
  }

  function findChatRowForNode(node) {
    const element =
      node instanceof Element
        ? node
        : node?.parentElement instanceof Element
          ? node.parentElement
          : null;
    if (!element) return null;
    if (element.closest("[data-cheese-replay-local-chat]")) return null;

    if (
      element.matches(CHAT_ROW_SELECTOR) &&
      element.querySelector(CHAT_MESSAGE_SELECTOR)
    ) {
      return element;
    }
    const message =
      (element.matches(CHAT_MESSAGE_SELECTOR) && element) ||
      element.closest(CHAT_MESSAGE_SELECTOR);
    const row = message?.closest(CHAT_ROW_SELECTOR);
    return row instanceof HTMLElement ? row : null;
  }

  function collectChatRows(root) {
    const rows = new Set();
    if (!(root instanceof Element)) return rows;
    if (root.closest("[data-cheese-replay-local-chat]")) return rows;
    const direct = findChatRowForNode(root);
    if (direct) rows.add(direct);
    root.querySelectorAll(CHAT_MESSAGE_SELECTOR).forEach((message) => {
      const row = message.closest(CHAT_ROW_SELECTOR);
      if (row instanceof HTMLElement) rows.add(row);
    });
    return rows;
  }

  function clearPendingChatRows() {
    pendingChatRows.clear();
    if (rowBatchFrame) {
      cancelAnimationFrame(rowBatchFrame);
      rowBatchFrame = 0;
    }
    if (rowBatchResumeTimer) {
      clearTimeout(rowBatchResumeTimer);
      rowBatchResumeTimer = 0;
    }
  }

  function schedulePendingChatRows() {
    if (
      pendingChatRows.size === 0 ||
      rowBatchFrame ||
      rowBatchResumeTimer ||
      document.hidden ||
      !anyChatEnhanceOn()
    ) {
      return;
    }

    const scrollWait = chatScrollActiveUntil - performance.now();
    if (scrollWait > 0) {
      rowBatchResumeTimer = window.setTimeout(() => {
        rowBatchResumeTimer = 0;
        schedulePendingChatRows();
      }, Math.ceil(scrollWait));
      return;
    }

    rowBatchFrame = requestAnimationFrame(flushPendingChatRows);
  }

  function flushPendingChatRows() {
    rowBatchFrame = 0;
    if (document.hidden || !anyChatEnhanceOn()) {
      pendingChatRows.clear();
      return;
    }
    if (performance.now() < chatScrollActiveUntil) {
      schedulePendingChatRows();
      return;
    }

    const startedAt = performance.now();
    const moaTimeActive = moaShowingTime();
    const moaRestoreActive = moaRestoring();
    let processed = 0;
    let scanned = 0;
    for (const row of pendingChatRows) {
      pendingChatRows.delete(row);
      scanned += 1;
      if (row.isConnected) {
        processRow(row, moaTimeActive, moaRestoreActive);
        processed += 1;
      }
      if (
        processed >= ROW_BATCH_MAX ||
        scanned >= ROW_BATCH_MAX * 4 ||
        performance.now() - startedAt >= ROW_BATCH_BUDGET_MS
      ) {
        break;
      }
    }
    if (pendingChatRows.size > 0) {
      schedulePendingChatRows();
    }
  }

  function queueChatRow(row, invalidate = false) {
    if (
      !(row instanceof HTMLElement) ||
      !row.isConnected ||
      !anyChatEnhanceOn()
    ) {
      return;
    }
    if (invalidate) {
      delete row.dataset.cheeseRowDone;
      // ⚠ 닉네임/배지 판정 마커도 함께 무효화한다. 치지직은 가상 스크롤로 행 DOM 을
      // 재사용하므로, 이걸 남겨두면 새 메시지가 들어와도 이전 사용자의 역할 판정
      // 결과(.cheese-chat-nick-shown)가 그대로 유지된다.
      delete row.dataset.cheeseNickDone;
      if (document.hidden && chatHistoryCaptureOn) {
        // 새 메시지 props를 아직 읽지 못하더라도 직전 메시지 ID로 새 HTML을 덮어쓰지
        // 않게 한다. 이후 props가 준비된 변이에서 새 ID와 시각을 다시 붙인다.
        row.removeAttribute(CHAT_HISTORY_ID_ATTR);
        row.removeAttribute(CHAT_HISTORY_PREVIOUS_ID_ATTR);
        row.removeAttribute(CHAT_HISTORY_EPOCH_ATTR);
      }
    }
    // 백그라운드 탭에서는 rAF 기반 채팅 꾸미기 작업을 쉬게 하되, 이어보기의 안정 ID와
    // 실제 시각은 즉시 남긴다. 이 단계마저 건너뛰면 가상 목록이 다음 메시지로 행을
    // 재사용한 뒤에야 탭이 깨어나 중간 구간을 영구히 놓친다.
    if (document.hidden) {
      syncHiddenChatHistoryIdentity(row);
      return;
    }
    pendingChatRows.add(row);
    // 긴 가상 스크롤 중 화면에서 이미 사라진 행을 계속 붙잡아 두지 않는다. 최신 행만
    // 남겨도 정지 후 현재 DOM을 처리하는 데 충분하며, 임시 메모리 증가도 제한된다.
    if (pendingChatRows.size > PENDING_CHAT_ROW_MAX) {
      pendingChatRows.delete(pendingChatRows.values().next().value);
    }
    schedulePendingChatRows();
  }

  function getChatAsideFromEvent(event) {
    const target =
      event.target instanceof Element
        ? event.target
        : document.activeElement instanceof Element
          ? document.activeElement
          : null;
    return target?.closest("aside#aside-chatting, aside#vod-aside") || null;
  }

  function deferChatRowProcessing() {
    chatScrollActiveUntil = performance.now() + CHAT_SCROLL_SETTLE_MS;
    if (rowBatchFrame) {
      cancelAnimationFrame(rowBatchFrame);
      rowBatchFrame = 0;
    }
    schedulePendingChatRows();
  }

  function markChatScrollIntent(event) {
    if (!getChatAsideFromEvent(event)) return;
    chatScrollIntentUntil = performance.now() + CHAT_SCROLL_INTENT_MS;
    deferChatRowProcessing();
  }

  // 과거 채팅을 탐색하면 치지직이 가상 목록의 행을 계속 교체한다. 이때 시간 표시와
  // 블라인드 복원을 매 프레임 실행하면 저사양 환경에서 영상 디코딩까지 밀릴 수 있다.
  // 휠·터치·스크롤바 입력 중에는 행을 큐에만 모으고, 입력이 잠시 멈춘 뒤 최신 DOM을
  // 묶어서 처리한다. 새 채팅 도착에 따른 자동 스크롤은 입력 의도가 없어 보류하지 않는다.
  ["wheel", "touchmove", "pointerdown"].forEach((type) => {
    document.addEventListener(type, markChatScrollIntent, {
      capture: true,
      passive: true,
    });
  });
  document.addEventListener(
    "keydown",
    (event) => {
      if (
        ["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"].includes(
          event.key,
        )
      ) {
        markChatScrollIntent(event);
      }
    },
    true,
  );
  document.addEventListener(
    "scroll",
    (event) => {
      if (
        performance.now() >= chatScrollIntentUntil ||
        !getChatAsideFromEvent(event)
      ) {
        return;
      }
      deferChatRowProcessing();
    },
    { capture: true, passive: true },
  );

  function isOwnedChatNode(node) {
    if (node instanceof Element) {
      return (
        node.matches(OWNED_CHAT_NODE_SELECTOR) ||
        !!node.closest(OWNED_CHAT_NODE_SELECTOR)
      );
    }
    return (
      node?.parentElement instanceof Element &&
      !!node.parentElement.closest(OWNED_CHAT_NODE_SELECTOR)
    );
  }

  function isExtensionOnlyMutation(mutation) {
    if (isOwnedChatNode(mutation.target)) return true;
    let changedCount = 0;
    for (const node of mutation.addedNodes) {
      changedCount += 1;
      if (!isOwnedChatNode(node)) return false;
    }
    for (const node of mutation.removedNodes) {
      changedCount += 1;
      if (!isOwnedChatNode(node)) return false;
    }
    return changedCount > 0;
  }

  // 채팅 행 하나 처리: 시간 삽입 + 가림 복원.
  function processRow(
    row,
    moaTimeActive = moaShowingTime(),
    moaRestoreActive = moaRestoring(),
  ) {
    if (!(row instanceof HTMLElement)) return false;
    const restoreActive = isBlindRestoreActive() && !moaRestoreActive;
    // 이어보기가 켜진 동안에는 React가 같은 DOM 행을 새 채팅에 재사용했는지도
    // 확인해야 한다. 시간/기기 표시와 달리 ID는 저장·중복 제거의 기준값이라, done
    // 마커가 남아 있어도 최신 props로 한 번 동기화한다.
    if (
      chatHistoryCaptureOn &&
      !row.hasAttribute(CHAT_HISTORY_ROW_ATTR) &&
      row.dataset.cheeseRowDone === "1"
    ) {
      const message = getChatMessage(row);
      if (message) syncChatHistoryIdentity(row, message);
    }
    // ⚠ 리캡 수집은 done 조기 반환보다 먼저 한다. 다른 채팅 기능이 모두 꺼져 있으면
    //   행이 곧바로 done 처리돼 아래 일반 경로까지 내려오지 않는다(저장이 전혀
    //   안 됨). 이미 수집한 메시지는 id 로 걸러지므로 중복되지 않는다.
    if (chatRecapReady()) {
      const recapMessage = getChatMessage(row);
      if (recapMessage) collectChatRecap(row, recapMessage);
    }
    // 스윕 재방문 최적화: 이미 처리 완료로 표시된 행은 React fiber/props 접근 없이 즉시
    // 반환한다. 예전엔 컨테이너 재부착(헬스체크) 때마다 전체 행을 fiber 접근 포함으로
    // 재처리해(수백 행 × 반복) 채팅 폭주 방송에서 큰 메인스레드 부하였다(프로파일 실측
    // ~500ms/스윕). 예외는 React 재렌더로 시간 요소가 사라졌거나, 처리 후 새로
    // 가려졌는데 아직 미복원인 행뿐이다. 해당 행만 아래 일반 경로로 재처리한다.
    if (row.dataset.cheeseRowDone === "1") {
      const restorablePlaceholder = restoreActive
        ? getRestorablePlaceholder(row)
        : "";
      const doneSpan = restoreActive ? getRowMessageSpan(row) : null;
      const restoredSpan =
        doneSpan?.classList.contains("cheese-blind-restored-text") === true;
      const restoredSpanStale =
        restoredSpan &&
        (!restorablePlaceholder ||
          BLIND_PLACEHOLDER_TEXTS.includes(
            String(doneSpan.textContent || "").trim(),
          ));
      const timestampMissing =
        showChatTimestamp &&
        !moaTimeActive &&
        !row.querySelector(":scope .cheese-chat-time");
      // OS 아이콘은 '없을 수도 있는' 표시라 단순 부재로는 미처리 판정을 할 수 없다
      // (osType 없는 메시지가 매 tick 재처리된다). 켜진 뒤 아직 한 번도 처리되지
      // 않은 행만 다시 본다 — data-cheese-os-done 로 1회 처리 여부를 표시한다.
      const osIconMissing = showChatOsIcon && !row.dataset.cheeseOsDone;
      const tnickMarkMissing =
        showTransparentNickMark && !row.dataset.cheeseTnickDone;
      // 닉네임 숨김은 클래스 유무로 판정할 수 없다(예외 행은 원래 클래스가 없음).
      // done 마킹된 행이라도 기능이 켜져 있으면 한 번 더 평가한다 — 비용은
      // classList.toggle 한 번이라 가볍다.
      // 닉네임/배지 숨김은 같은 예외 마커를 쓰므로 둘 중 하나라도 켜지면 판정한다.
      const nickHideNeedsCheck =
        (hideChatNickname || hideChatBadge) && !row.dataset.cheeseNickDone;
      // 원문을 구할 수 없다고 이미 판명된 행은 계속 pending 으로 두지 않는다(무한 재처리).
      const restorePending =
        Boolean(restorablePlaceholder) &&
        !restoredSpan &&
        !restoreUnavailableRows.has(row);
      if (
        !timestampMissing &&
        !osIconMissing &&
        !tnickMarkMissing &&
        !nickHideNeedsCheck &&
        !restorePending &&
        !restoredSpanStale
      ) {
        clearRowRetry(row);
        return true;
      }
      if (restoredSpanStale) {
        doneSpan.classList.remove("cheese-blind-restored-text");
        restoredRowInfo.delete(row);
      }
      delete row.dataset.cheeseRowDone;
    }
    // 이어보기로 복원한 행은 HTML 복제본이라 React fiber/props가 없다. 저장 시 남긴
    // 최소 메타데이터로 시간과 기기 아이콘을 현재 설정에 맞춰 다시 만들고, 원문 데이터가
    // 없는 복제 행을 React 탐색 재시도 큐에 반복해서 넣지 않는다. 가려진 채팅은 저장
    // 당시 이미 복원된 DOM(.cheese-blind-restored-text)을 그대로 보존한다.
    if (row.hasAttribute(CHAT_HISTORY_ROW_ATTR)) {
      let snapshotDone = true;
      if (showChatTimestamp && !moaTimeActive) {
        const epoch = Number(row.getAttribute(CHAT_HISTORY_EPOCH_ATTR));
        if (Number.isFinite(epoch) && epoch > 1e12) {
          snapshotDone = applyTimestamp(row, epoch) && snapshotDone;
        }
      }
      if (showChatOsIcon) {
        const osType = row.getAttribute(CHAT_HISTORY_OS_ATTR) || "";
        if (applyOsIcon(row, osType)) {
          row.dataset.cheeseOsDone = "1";
        } else {
          snapshotDone = false;
        }
      }
      if (snapshotDone) {
        row.dataset.cheeseRowDone = "1";
        clearRowRetry(row);
      }
      return snapshotDone;
    }
    // 후원·구독·시스템 행은 일반 채팅 본문 클래스가 없어서 아래 게이트에서 빠질 수
    // 있다. 이어보기 ID는 행 종류와 무관하게 먼저 기록해 저장 스냅샷이 비지 않게 한다.
    let historyChatMessage = null;
    if (chatHistoryCaptureOn) {
      historyChatMessage = getChatMessage(row);
      if (historyChatMessage) syncChatHistoryIdentity(row, historyChatMessage);
    }
    // ⚠ 닉네임/배지 숨김 판정은 아래 _chatting_message_ 게이트보다 먼저 한다.
    // 후원·구독·미션 메시지는 _chatting_message_ 가 없고 _container_gb6rb_ 등 다른
    // 구조라 게이트에서 걸러진다. 그러면 CSS 는 숨기는데 역할 판정이 영영 안 돌아
    // 방장·매니저의 후원 메시지까지 가려진다.
    // (상위 탐색은 쓰지 않는다 — 행은 형제로 나열돼 이웃 메시지를 잡을 수 있다.)
    if (hideChatNickname || hideChatBadge) {
      const msgForRole = historyChatMessage || getChatMessage(row);
      if (msgForRole) {
        applyNicknameHide(row, msgForRole);
        row.dataset.cheeseNickDone = "1";
      }
    }
    if (!row.querySelector("[class*='_chatting_message_']")) {
      scheduleRowRetry(row);
      return false;
    }
    const chatMessage = historyChatMessage || getChatMessage(row);
    if (!chatMessage) {
      scheduleRowRetry(row);
      return false;
    }

    syncChatHistoryIdentity(row, chatMessage);

    resetRestoreStateForReusedRow(row, chatMessage);

    const restoredInfo = restoredRowInfo.get(row);
    if (restoredInfo && getRowNickname(row) !== restoredInfo.nickname) {
      restoredRowInfo.delete(row);
      getRowMessageSpan(row)?.classList.remove("cheese-blind-restored-text");
    }

    let done = true;
    if (showChatTimestamp && !moaTimeActive) {
      const epoch = readChatEpochMs(chatMessage);
      const playerMs = location.pathname.startsWith("/video/")
        ? readVodPlayerMessageTime(chatMessage)
        : null;
      if (!epoch || !applyTimestamp(row, epoch, playerMs)) {
        done = false;
      }
    }
    if (showChatOsIcon) {
      // osType 이 없는 메시지(시스템 등)는 applyOsIcon 이 true 를 반환해 재시도하지 않는다.
      if (applyOsIcon(row, readChatOsType(chatMessage))) {
        row.dataset.cheeseOsDone = "1";
      } else {
        done = false;
      }
    }
    if (showTransparentNickMark) {
      if (applyTransparentNickMark(row, chatMessage)) {
        row.dataset.cheeseTnickDone = "1";
      } else {
        done = false;
      }
    }
    // (닉네임/배지 판정은 위쪽 게이트 이전에서 이미 처리했다.)

    const hidden = isHiddenRow(row);
    // 복원 기능이 켜져 있으면, 아직 안 가려진 행의 원문을 미리 캐시해 둔다(가려진 뒤엔
    // props 의 원문이 비워질 수 있어 늦다).
    if (restoreActive && !hidden) {
      cacheOriginalMessage(chatMessage);
    }

    const restorablePlaceholder = restoreActive
      ? getRestorablePlaceholder(row)
      : "";
    if (restorablePlaceholder && !restoreUnavailableRows.has(row)) {
      const span = getRowMessageSpan(row);
      if (span && !span.classList.contains("cheese-blind-restored-text")) {
        // props 에 원문이 있으면 그걸, 없으면(치지직이 비웠으면) 캐시에서 꺼낸다.
        const original =
          readChatOriginal(chatMessage) ||
          originalMsgCache.get(chatCacheKey(chatMessage)) ||
          null;
        if (!original) {
          // React props가 DOM보다 늦게 갱신되는 경우가 있으므로 짧게만 재시도한다.
          // 제한 횟수 뒤에도 없으면 행을 완료 처리해 채팅 폭주 시 반복 탐색을 막는다.
          const retryAttempt = rowRetryState.get(row)?.attempt || 0;
          if (retryAttempt < ROW_RETRY_DELAYS.length) {
            done = false;
          } else {
            restoreUnavailableRows.add(row);
          }
        } else if (canWriteRestore(row, chatMessage, restorablePlaceholder)) {
          applyRestore(row, original);
        } else {
          // React와의 반복 쓰기 제한을 모두 사용한 행도 더 이상 pending으로 두지 않는다.
          restoreUnavailableRows.add(row);
        }
      }
    }
    if (done) {
      row.dataset.cheeseRowDone = "1";
      clearRowRetry(row);
    } else {
      delete row.dataset.cheeseRowDone;
      scheduleRowRetry(row);
    }
    return done;
  }

  function scheduleRowRetry(row) {
    if (
      !(row instanceof HTMLElement) ||
      !row.isConnected ||
      !anyChatEnhanceOn()
    ) {
      return;
    }
    const state = rowRetryState.get(row) || { attempt: 0, timer: 0 };
    if (state.timer || state.attempt >= ROW_RETRY_DELAYS.length) return;
    const delay = ROW_RETRY_DELAYS[state.attempt];
    state.attempt += 1;
    state.timer = window.setTimeout(() => {
      state.timer = 0;
      if (!row.isConnected || !anyChatEnhanceOn()) {
        rowRetryState.delete(row);
        return;
      }
      queueChatRow(row, true);
    }, delay);
    rowRetryState.set(row, state);
  }

  function clearRowRetry(row) {
    const state = rowRetryState.get(row);
    if (state?.timer) clearTimeout(state.timer);
    rowRetryState.delete(row);
  }

  // 처리 완료 마커 일괄 해제: 기능이 (재)활성화될 때 호출해, 꺼진 동안 처리 없이
  // 마킹만 된 행들이 다음 스윕에서 다시 처리되게 한다.
  function clearRowDoneMarkers() {
    document
      .querySelectorAll("[data-cheese-row-done]")
      .forEach((el) => delete el.dataset.cheeseRowDone);
    document
      .querySelectorAll("[data-cheese-os-done]")
      .forEach((el) => delete el.dataset.cheeseOsDone);
    document
      .querySelectorAll("[data-cheese-tnick-done]")
      .forEach((el) => delete el.dataset.cheeseTnickDone);
    document
      .querySelectorAll("[data-cheese-nick-done]")
      .forEach((el) => delete el.dataset.cheeseNickDone);
  }

  // ── 채팅 리스트 감시 ──────────────────────────────────────────────────────
  function findChatListContainers() {
    const containers = [];
    const live = document.querySelector(
      "aside#aside-chatting [class*='live_chatting_list_container'], aside#aside-chatting [role='log']",
    );
    if (live) containers.push(live);
    const vod = document.querySelector(
      "aside#vod-aside [class*='vod_chatting_list_container'], aside#vod-aside [role='log']",
    );
    if (vod) containers.push(vod);
    if (containers.length === 0) {
      const aside =
        document.querySelector("aside#aside-chatting") ||
        document.querySelector("aside#vod-aside");
      if (aside) containers.push(aside);
    }
    return containers;
  }

  // 이미 떠 있는 행들을 한 번 훑어 시간 삽입.
  function sweepExistingRows(containers = findChatListContainers()) {
    containers.forEach((container) => {
      collectChatRows(container).forEach((row) => queueChatRow(row, true));
    });
  }

  function anyChatEnhanceOn() {
    return (
      showChatTimestamp ||
      showChatOsIcon ||
      showTransparentNickMark ||
      chatHistoryCaptureOn ||
      hideChatNickname ||
      hideChatBadge ||
      hideChatEmoticon ||
      blockedEmoticons.size > 0 ||
      isBlindRestoreActive() ||
      chatRecapReady()
    );
  }

  function ensureChatRowObserver() {
    // ⚠ 관리자 전용 채팅이어도 옵저버를 멈추지 않는다. 시간 표시는 계속 필요하고,
    // 복원만 isBlindRestoreActive() 에서 꺼진다(오프라인 채널에서 시간 표시가
    // 사라지던 원인).
    if (!anyChatEnhanceOn()) return;
    const containers = findChatListContainers();
    if (containers.length === 0) {
      if (chatRowObserver) {
        chatRowObserver.disconnect();
        chatRowObserver = null;
      }
      observedChatContainers = [];
      observedBlindInPlaceMutations = false;
      clearPendingChatRows();
      stopEmoticonBlockObserver();
      scheduleRetry();
      return;
    }
    clearRetry();
    if (chatRowObserver) chatRowObserver.disconnect();
    const watchBlindInPlaceMutations = isBlindRestoreActive();
    chatRowObserver = new MutationObserver((mutations) => {
      if (!anyChatEnhanceOn()) return;
      const captureOnly = document.hidden;
      if (captureOnly && !chatHistoryCaptureOn) return;
      // ⚠ 관리자 전용 공지 검사는 노드마다 querySelectorAll + textContent 를 돈다.
      // 과거 채팅 탐색 중에는 가상 목록이 행을 대량 교체하므로, 이 검사까지 매 변이마다
      // 돌리면 저사양에서 영상 디코딩을 밀어낸다. 공지는 '새 채팅으로 도착'하는 것이라
      // 스크롤 입력 중에는 건너뛰고, 입력이 멎은 뒤 처리 경로에서 다시 확인한다.
      if (
        !captureOnly &&
        performance.now() >= chatScrollActiveUntil &&
        mutations.some((mutation) =>
          [...mutation.addedNodes].some(containsAdminOnlyChatNotice),
        )
      ) {
        // 공지 행이 곧 스크롤로 밀려나도 상태가 풀리지 않게 래치만 한다.
        // ⚠ 여기서 옵저버를 멈추면 시간 표시까지 죽는다(오프라인 채널 문제의 원인).
        // 복원은 isBlindRestoreActive() 가 이 래치를 보고 알아서 꺼진다.
        adminOnlyChatLatched = true;
      }
      for (const mutation of mutations) {
        if (mutation.type === "childList") {
          const invalidate = !isExtensionOnlyMutation(mutation);
          const targetRow = findChatRowForNode(mutation.target);
          if (targetRow) queueChatRow(targetRow, invalidate);
          mutation.addedNodes.forEach((node) => {
            if (!(node instanceof Element)) return;
            collectChatRows(node).forEach((row) =>
              queueChatRow(row, invalidate),
            );
          });
          continue;
        }
        if (captureOnly) continue;
        // 블라인드 처리는 기존 행을 교체하지 않고 _is_hidden_ 클래스와 텍스트 노드만
        // 바꾸는 경우가 있다. childList만 보던 이전 감시기는 이 경로를 놓쳐 같은 방송
        // 안에서도 복구 여부가 달라졌다. 복원 기능이 켜졌을 때, 숨김 행의 native 변경만
        // 기존 제한 큐로 보낸다. 확장이 복원하며 만든 변경은 루프 방지를 위해 제외한다.
        if (!watchBlindInPlaceMutations || isOwnedChatNode(mutation.target)) {
          continue;
        }
        const targetRow = findChatRowForNode(mutation.target);
        if (
          targetRow &&
          (isHiddenRow(targetRow) || restoredRowInfo.has(targetRow))
        ) {
          queueChatRow(targetRow, true);
        }
      }
      // 플로팅 새 채팅 버튼은 채팅 행이 아니라 별도 요소라 위 경로에 안 잡힌다.
      // 내용이 계속 바뀌므로 변이가 있을 때마다 다시 판정한다(선택자 1회 조회라 가볍다).
      if (hideChatNickname || hideChatBadge) applyFloatingNicknameHide();
    });
    const observerOptions = watchBlindInPlaceMutations
      ? {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ["class"],
          characterData: true,
        }
      : { childList: true, subtree: true };
    containers.forEach((c) => chatRowObserver.observe(c, observerOptions));
    observedChatContainers = containers;
    observedBlindInPlaceMutations = watchBlindInPlaceMutations;
    sweepExistingRows();
    startEmoticonBlockObserver();
  }

  // 감시 중인 컨테이너가 모두 아직 문서에 연결돼 있는지(교체되지 않았는지).
  // 현재 찾아지는 컨테이너 집합과 달라졌으면(개수 변화 포함) 건강하지 않다고 본다.
  function isChatObserverHealthy() {
    if (!chatRowObserver || observedChatContainers.length === 0) return false;
    if (observedBlindInPlaceMutations !== isBlindRestoreActive()) return false;
    if (observedChatContainers.some((c) => !c.isConnected)) return false;
    const current = findChatListContainers();
    if (current.length !== observedChatContainers.length) return false;
    return current.every((c) => observedChatContainers.includes(c));
  }

  function scheduleRetry() {
    // 관리자 전용이어도 재시도를 막지 않는다(시간 표시는 계속 붙어야 한다).
    if (!anyChatEnhanceOn() || document.hidden || retryTimer) {
      return;
    }
    retryTimer = window.setTimeout(() => {
      retryTimer = 0;
      ensureChatRowObserver();
    }, 500);
  }

  function clearRetry() {
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = 0;
    }
  }

  function stopChatRowObserver() {
    if (chatRowObserver) {
      chatRowObserver.disconnect();
      chatRowObserver = null;
    }
    observedChatContainers = [];
    observedBlindInPlaceMutations = false;
    clearRetry();
    clearPendingChatRows();
    stopEmoticonBlockObserver();
  }

  // ── 설정 적용 ─────────────────────────────────────────────────────────────
  function setShowChatTimestamp(next) {
    next = next === true;
    if (next === showChatTimestamp) {
      if (next && !isChatObserverHealthy()) ensureChatRowObserver();
      return;
    }
    showChatTimestamp = next;
    if (next) {
      clearRowDoneMarkers(); // 꺼진 동안 done 마킹된 행들도 다시 처리(시간 부착)
      if (isChatObserverHealthy()) sweepExistingRows(observedChatContainers);
      else ensureChatRowObserver();
    } else {
      removeAllTimestamps();
      if (!anyChatEnhanceOn()) stopChatRowObserver();
    }
  }

  function setChatHistoryCapture(next) {
    next = next === true;
    if (next === chatHistoryCaptureOn) {
      if (next && !isChatObserverHealthy()) ensureChatRowObserver();
      return;
    }
    chatHistoryCaptureOn = next;
    if (next) {
      // 이미 완료된 행에도 ID를 한 번 부여한다. 이후에는 행 재사용 여부만 확인한다.
      clearRowDoneMarkers();
      if (isChatObserverHealthy()) sweepExistingRows(observedChatContainers);
      else ensureChatRowObserver();
    } else if (!anyChatEnhanceOn()) {
      stopChatRowObserver();
    }
  }

  // 이모티콘 창이 열리면 키↔URL 짝을 거둔다. 창은 클릭으로 열리므로 그때만 훑는다
  //   (상시 감시를 붙이지 않는다). 거둔 게 있으면 차단 규칙을 다시 만든다.
  document.addEventListener(
    "click",
    () => {
      // 창이 그려지는 데 한 프레임 걸린다.
      requestAnimationFrame(() => {
        if (!blockedEmoticons.size && !hideChatEmoticon) return;
        if (harvestEmoticonKeyUrls()) applyEmoticonBlockStyle();
      });
    },
    true,
  );

  // Alt + 클릭으로 그 이모티콘을 차단한다(치모티콘 정리와 같은 조작감).
  // ⚠ 이모티콘 창이 아니라 채팅 스트림의 이미지만 대상으로 한다.
  document.addEventListener(
    "click",
    (event) => {
      if (!event.altKey || !event.isTrusted) return;
      if (!emoticonAltClickOn || cheemoticonCleanerPresent()) return;
      const img = event.target;
      if (!(img instanceof HTMLImageElement)) return;
      if (!img.closest(CHAT_EMOTICON_SCOPE)) return;
      const found = chatEmoticonKeyOf(img);
      const key = found.key || (found.src ? `url:${found.src}` : "");
      if (!key) return;
      event.preventDefault();
      event.stopPropagation();
      // 저장은 content.js(격리 월드)가 한다 — 우리는 알리기만 한다.
      try {
        const target =
          window.top && window.top.location.origin === location.origin
            ? window.top
            : window;
        target.postMessage(
          { source: "cheese-chat-emoticon-block", key },
          location.origin,
        );
      } catch {
        try {
          window.postMessage(
            { source: "cheese-chat-emoticon-block", key },
            "*",
          );
        } catch {}
      }
      // 저장 왕복을 기다리지 않고 바로 숨긴다(응답감).
      if (!blockedEmoticons.has(key)) {
        blockedEmoticons.add(key);
        applyEmoticonBlockStyle();
      }
    },
    true,
  );

  // 차단 이모티콘 숨김: 채팅 이모티콘 이미지마다 주소(쿼리 뗀 것)·alt 키를 Set 에서 찾아 표시(data-cheese-emo-block)를 붙이고,
  //   CSS 규칙 하나로 숨긴다. 표시는 채팅 감시와 따로 도는 감시기가 이미지가 들어오거나 src 가 바뀌는 즉시(그리기 전) 붙인다.
  // ⚠ 예전에는 차단 항목마다 선택자 6개(범위 3 × 주소·alt)를 만들어 300개면 1,800개였다. 선택자 수만큼 채팅 이미지마다
  //   맞춰 봐야 해 차단을 늘릴수록 채팅이 무거워졌고, 그래서 300개로 막아 두었다. Set 조회는 개수와 상관없이 한 번이다.
  const EMOTICON_BLOCK_STYLE_ID = "cheese-chat-emoticon-block";
  const EMOTICON_BLOCK_ATTR = "data-cheese-emo-block";
  // 채팅 메시지 안의 이모티콘 이미지(치모티콘 정리와 같은 선택자 계열).
  const CHAT_EMOTICON_SCOPE =
    '[class*="live_chatting_message_text__"],' +
    '[class*="live_chatting_scroll_message__"],' +
    '[class*="_chatting_message_"]';
  // 숨길 이미지 주소(쿼리 뗀 것)와 alt 키("{:key:}" 안쪽). blockedEmoticons·키 사전이 바뀔 때 다시 만든다.
  let blockedEmoticonUrls = new Set();
  let blockedEmoticonAlts = new Set();
  let emoticonBlockObserver = null;

  function rebuildEmoticonBlockSets() {
    const urls = new Set();
    const alts = new Set();
    for (const entry of blockedEmoticons) {
      // ⚠ 채팅 스트림 img 에는 alt 가 없다. 키로 저장된 항목도 결국 주소로 찾아야 한다 — 사전에서 바꾼다.
      //   사전이 아직 없으면(이모티콘 창을 한 번도 열지 않음) alt 로도 찾는다(다시보기 등 alt 가 있는 곳 대비).
      if (entry.startsWith("url:")) {
        urls.add(entry.slice(4));
      } else {
        const url = emoticonKeyUrls.get(entry);
        if (url) urls.add(url);
        alts.add(entry);
      }
    }
    blockedEmoticonUrls = urls;
    blockedEmoticonAlts = alts;
  }

  function isBlockedEmoticonImg(img) {
    if (blockedEmoticonAlts.size) {
      const alt = (String(img.getAttribute("alt") || "").match(/^\{:([^:}]+):\}$/) || [])[1];
      if (alt && blockedEmoticonAlts.has(alt)) return true;
    }
    if (!blockedEmoticonUrls.size) return false;
    const src = img.getAttribute("src");
    return Boolean(src) && blockedEmoticonUrls.has(stripEmoticonUrlQuery(src));
  }

  // 이미지 하나에 표시를 맞춘다(차단이면 붙이고, 아니면 뗀다 — 가상 목록이 이미지를 다른 이모티콘으로 다시 쓴다).
  function markEmoticonImg(img) {
    const blocked = isBlockedEmoticonImg(img) && Boolean(img.closest(CHAT_EMOTICON_SCOPE));
    if (blocked) {
      if (!img.hasAttribute(EMOTICON_BLOCK_ATTR)) img.setAttribute(EMOTICON_BLOCK_ATTR, "");
    } else if (img.hasAttribute(EMOTICON_BLOCK_ATTR)) {
      img.removeAttribute(EMOTICON_BLOCK_ATTR);
    }
  }

  function markEmoticonsIn(node) {
    if (node instanceof HTMLImageElement) {
      markEmoticonImg(node);
      return;
    }
    if (!(node instanceof Element) || !node.firstElementChild) return;
    for (const img of node.getElementsByTagName("img")) markEmoticonImg(img);
  }

  // 감시할 곳: 채팅 칸(aside) 전체. 채팅 목록 밖(스크롤 중 새 채팅 미리보기 등)의 이모티콘도 같은 범위 선택자로 거른다.
  function emoticonBlockRoots() {
    const asides = [...document.querySelectorAll("aside#aside-chatting, aside#vod-aside")];
    return asides.length ? asides : findChatListContainers();
  }

  function stopEmoticonBlockObserver() {
    emoticonBlockObserver?.disconnect();
    emoticonBlockObserver = null;
  }

  function startEmoticonBlockObserver() {
    stopEmoticonBlockObserver();
    if (!blockedEmoticons.size) return;
    const roots = emoticonBlockRoots();
    if (!roots.length) return;
    emoticonBlockObserver = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === "attributes") {
          if (mutation.target instanceof HTMLImageElement) markEmoticonImg(mutation.target);
          continue;
        }
        for (const node of mutation.addedNodes) markEmoticonsIn(node);
      }
    });
    for (const root of roots) {
      emoticonBlockObserver.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["src", "alt"] });
      markEmoticonsIn(root);
    }
  }

  // 차단 목록·키 사전이 바뀌면: Set 을 다시 만들고, 숨김 규칙(하나)을 맞추고, 떠 있는 이미지 표시를 다시 맞춘다.
  function applyEmoticonBlockStyle() {
    rebuildEmoticonBlockSets();
    let el = document.getElementById(EMOTICON_BLOCK_STYLE_ID);
    if (!blockedEmoticons.size) {
      el?.remove();
      stopEmoticonBlockObserver();
      for (const img of document.querySelectorAll(`img[${EMOTICON_BLOCK_ATTR}]`)) img.removeAttribute(EMOTICON_BLOCK_ATTR);
      return;
    }
    const css = `img[${EMOTICON_BLOCK_ATTR}] { display: none !important; }`;
    if (!el) {
      el = document.createElement("style");
      el.id = EMOTICON_BLOCK_STYLE_ID;
      (document.head || document.documentElement).appendChild(el);
    }
    if (el.textContent !== css) el.textContent = css;
    if (emoticonBlockObserver) {
      for (const root of emoticonBlockRoots()) markEmoticonsIn(root);
    } else {
      startEmoticonBlockObserver();
    }
  }

  // 이모티콘 키는 영숫자·밑줄만 쓴다. 그 밖의 값은 버린다(선택자 안전).
  function sanitizeEmoticonKey(value) {
    const key = String(value || "").trim();
    return /^[A-Za-z0-9_]{1,64}$/.test(key) ? key : "";
  }

  // 채팅 스트림 이모티콘에서 키를 뽑는다.
  // ⚠ alt 가 "{:key:}" 인 건 '이모티콘 창' 쪽이고, 채팅 스트림 이미지에는 그 alt 가
  //   없을 수 있다(Alt+클릭이 안 먹힘). 그때는 이미지 URL 의 파일명을 쓴다 —
  //   같은 이모티콘은 URL 이 같으므로 안정적인 식별자가 된다.
  function chatEmoticonKeyOf(img) {
    const fromAlt = sanitizeEmoticonKey(
      (String(img?.alt || "").match(/^\{:([^:}]+):\}$/) || [])[1],
    );
    if (fromAlt) return { key: fromAlt, src: "" };
    // 파일명에서 확장자·타임스탬프를 떼어 낸 이름은 키와 다를 수 있다. 그래서
    //   키 대신 'URL 자체'를 식별자로 쓰고, 숨김도 src 기준으로 건다.
    const raw = stripEmoticonUrlQuery(
      String(img?.currentSrc || img?.src || ""),
    );
    if (!raw) return { key: "", src: "" };
    // 사전에 있으면 사람이 읽을 수 있는 키로 저장한다(설정 목록에 이름으로 뜬다).
    for (const [key, url] of emoticonKeyUrls) {
      if (url === raw) return { key, src: raw };
    }
    return { key: "", src: raw };
  }

  // 키(d_42) → 이미지 URL 사전.
  // ⚠ 채팅 스트림 img 에는 alt 가 없고, 파일명도 키와 다르다(d_42 → b_02.gif).
  //   그래서 설정에 키를 직접 적어도 채팅에서 찾을 수가 없었다.
  //   이모티콘 창에는 id="emoji_<키>" 와 src 가 함께 있으므로 거기서 짝을 거둔다.
  const emoticonKeyUrls = new Map();
  const EMOTICON_KEY_URL_CACHE_MAX = 4096;

  function cacheEmoticonKeyUrl(key, url) {
    emoticonKeyUrls.delete(key);
    emoticonKeyUrls.set(key, url);
    // 차단 규칙에서 참조하는 URL은 유지하고 일반 조회 사전만 제한한다.
    const limit = EMOTICON_KEY_URL_CACHE_MAX + blockedEmoticons.size;
    if (emoticonKeyUrls.size <= limit) return;
    for (const oldest of emoticonKeyUrls.keys()) {
      if (blockedEmoticons.has(oldest)) continue;
      emoticonKeyUrls.delete(oldest);
      if (emoticonKeyUrls.size <= limit) break;
    }
  }

  function harvestEmoticonKeyUrls(root = document) {
    const items = root.querySelectorAll?.('[id^="emoji_"] img[src]');
    if (!items?.length) return false;
    let added = false;
    for (const img of items) {
      const key = sanitizeEmoticonKey(
        img.closest('[id^="emoji_"]')?.id?.slice(6),
      );
      if (!key || emoticonKeyUrls.has(key)) continue;
      const url = stripEmoticonUrlQuery(img.getAttribute("src") || "");
      if (!url) continue;
      cacheEmoticonKeyUrl(key, url);
      added = true;
    }
    return added;
  }

  function stripEmoticonUrlQuery(raw) {
    if (!raw) return "";
    try {
      const url = new URL(raw, location.href);
      url.search = "";
      return url.href;
    } catch {
      return raw.split("?")[0];
    }
  }

  // 저장 형식: 영숫자 키는 그대로, URL 식별자는 "url:" 접두사를 붙인다.
  function normalizeEmoticonEntry(value) {
    const raw = String(value || "").trim();
    if (raw.startsWith("url:")) {
      const url = raw.slice(4);
      return /^https:\/\/[\w.-]+\/[^"'\s]*$/.test(url) ? raw : "";
    }
    return sanitizeEmoticonKey(raw);
  }

  function setHideChatEmoticon(next) {
    next = next === true;
    document.documentElement.classList.toggle(
      "cheese-chat-emoticon-hide-on",
      next,
    );
    if (next === hideChatEmoticon) return;
    hideChatEmoticon = next;
    if (!next && !anyChatEnhanceOn()) stopChatRowObserver();
    else if (next && !isChatObserverHealthy()) ensureChatRowObserver();
  }

  function setBlockedEmoticons(list) {
    const next = new Set(
      (Array.isArray(list) ? list : [])
        .map(normalizeEmoticonEntry)
        .filter(Boolean),
    );
    const changed =
      next.size !== blockedEmoticons.size ||
      [...next].some((key) => !blockedEmoticons.has(key));
    blockedEmoticons = next;
    applyEmoticonBlockStyle();
    if (!changed) return;
    if (!blockedEmoticons.size && !anyChatEnhanceOn()) stopChatRowObserver();
    else if (blockedEmoticons.size && !isChatObserverHealthy()) {
      ensureChatRowObserver();
    }
  }

  function setHideChatBadge(next) {
    next = next === true;
    // 게이트 클래스는 값이 같아도 항상 맞춰둔다(초기 로드 시 반영 누락 방지).
    document.documentElement.classList.toggle(
      "cheese-chat-badge-hide-on",
      next,
    );
    if (next === hideChatBadge) {
      if (next && !isChatObserverHealthy()) ensureChatRowObserver();
      return;
    }
    hideChatBadge = next;
    // 역할 예외 판정은 닉네임 숨김과 같은 마커(.cheese-chat-nick-shown)를 쓴다.
    // 켜질 때 아직 판정되지 않은 행이 있을 수 있어 다시 훑는다.
    if (next) {
      clearRowDoneMarkers();
      if (isChatObserverHealthy()) sweepExistingRows(observedChatContainers);
      else ensureChatRowObserver();
    } else if (!anyChatEnhanceOn()) {
      stopChatRowObserver();
    }
    applyFloatingNicknameHide();
  }

  function setHideChatNickname(next) {
    next = next === true;
    // 게이트 클래스는 값이 같아도 항상 맞춰둔다(초기 로드 시 반영 누락 방지).
    document.documentElement.classList.toggle("cheese-chat-nick-hide-on", next);
    if (next === hideChatNickname) {
      if (next && !isChatObserverHealthy()) ensureChatRowObserver();
      return;
    }
    hideChatNickname = next;
    if (next) {
      clearRowDoneMarkers();
      if (isChatObserverHealthy()) sweepExistingRows(observedChatContainers);
      else ensureChatRowObserver();
    } else {
      // ⚠ 예외 마커(.cheese-chat-nick-shown)는 배지 숨김도 함께 쓴다. 배지 숨김이
      // 켜져 있으면 지우지 않는다 — 지우면 방장·매니저 배지가 사라진다.
      if (!hideChatBadge) removeAllNicknameHides();
      if (!anyChatEnhanceOn()) stopChatRowObserver();
    }
    applyFloatingNicknameHide(); // 플로팅 버튼은 행 스윕 대상이 아니라 따로 반영
  }

  function setShowChatOsIcon(next) {
    next = next === true;
    if (next === showChatOsIcon) {
      if (next && !isChatObserverHealthy()) ensureChatRowObserver();
      return;
    }
    showChatOsIcon = next;
    if (next) {
      clearRowDoneMarkers();
      if (isChatObserverHealthy()) sweepExistingRows(observedChatContainers);
      else ensureChatRowObserver();
    } else {
      removeAllOsIcons();
      if (!anyChatEnhanceOn()) stopChatRowObserver();
    }
  }

  function setShowTransparentNickMark(next) {
    next = next === true;
    if (next === showTransparentNickMark) {
      if (next && !isChatObserverHealthy()) ensureChatRowObserver();
      return;
    }
    showTransparentNickMark = next;
    if (next) {
      clearRowDoneMarkers();
      if (isChatObserverHealthy()) sweepExistingRows(observedChatContainers);
      else ensureChatRowObserver();
    } else {
      removeAllTransparentNickMarks();
      if (!anyChatEnhanceOn()) stopChatRowObserver();
    }
  }

  function setTransparentNickPosition(value) {
    const next = globalThis.CheeseTransparentNick.POSITIONS.includes(value) ? value : "message";
    if (next === transparentNickPosition) return;
    transparentNickPosition = next;
    if (!showTransparentNickMark) return;
    document
      .querySelectorAll("[data-cheese-tnick-done]")
      .forEach((row) => delete row.dataset.cheeseTnickDone);
    if (isChatObserverHealthy()) sweepExistingRows(observedChatContainers);
    else ensureChatRowObserver();
  }

  function refreshChatOsIcons() {
    removeAllOsIcons();
    document
      .querySelectorAll("[data-cheese-os-done]")
      .forEach((row) => delete row.dataset.cheeseOsDone);
    if (!showChatOsIcon) return;
    if (isChatObserverHealthy()) sweepExistingRows(observedChatContainers);
    else ensureChatRowObserver();
  }

  function setChatOsCustomIcons(value) {
    const normalized = normalizeChatOsCustomIconTemplates(value);
    if (normalized.signature === chatOsCustomIconSignature) return;
    chatOsCustomIconTemplates = normalized.templates;
    chatOsCustomIconSignature = normalized.signature;
    chatOsIconVersion += 1;
    refreshChatOsIcons();
  }

  function setChatOsIconPosition(value) {
    const normalized = value === "before" ? "before" : "after";
    if (normalized === chatOsIconPosition) return;
    chatOsIconPosition = normalized;
    // SVG 자체는 그대로지만 기존 행도 즉시 새 순서로 이동하도록 다시 처리한다.
    refreshChatOsIcons();
  }

  function setChatTimestampFormat(next) {
    const normalized = normalizeChatTimestampFormat(next);
    if (normalized === chatTimestampFormat) return;
    chatTimestampFormat = normalized;
    let needsSweep = false;
    document.querySelectorAll(".cheese-chat-time").forEach((span) => {
      const epochMs = Number(span.dataset.chatEpochMs);
      if (Number.isFinite(epochMs) && epochMs > 1e12) {
        span.textContent = formatChatTimestamp(epochMs);
      } else {
        span.remove();
        needsSweep = true;
      }
    });
    if (needsSweep && showChatTimestamp && !moaShowingTime()) {
      clearRowDoneMarkers();
      if (isChatObserverHealthy()) sweepExistingRows(observedChatContainers);
      else ensureChatRowObserver();
    }
  }

  function setRestoreBlindedChat(next) {
    next = next === true;
    if (next === restoreBlindedChat) {
      if (isBlindRestoreActive() && !isChatObserverHealthy()) {
        ensureChatRowObserver();
      } else if (!anyChatEnhanceOn()) {
        stopChatRowObserver();
      }
      return;
    }
    restoreBlindedChat = next;
    if (isBlindRestoreActive()) {
      clearRowDoneMarkers(); // 꺼진 동안 done 마킹된 행들도 다시 처리(캐시/복원)
      restoreUnavailableRows = new WeakSet(); // 다시 켜면 한 번은 재시도
      if (isChatObserverHealthy()) sweepExistingRows(observedChatContainers);
      else ensureChatRowObserver();
    } else {
      revertAllRestores();
      originalMsgCache.clear();
      restoreWriteState = new WeakMap();
      restoreRowMessageIdentity = new WeakMap();
      restoreUnavailableRows = new WeakSet();
      if (!anyChatEnhanceOn()) stopChatRowObserver();
      else ensureChatRowObserver();
    }
  }

  // content.js(격리)가 보내는 기능 플래그 수신.
  let flagsReceived = false;
  window.addEventListener("message", (e) => {
    if (e.source !== window || e.data?.source !== "cheese-feature-flags")
      return;
    flagsReceived = true;
    stopFlagRequestRetry();
    const f = e.data.flags || {};
    setChatTimestampFormat(e.data.chatTimeFormat);
    setChatOsCustomIcons(e.data.chatOsCustomIcons);
    setChatOsIconPosition(e.data.chatOsIconPosition);
    // 체크=표시(true)면 각 기능 ON. (data-feature지만 '숨김'이 아니라 '켬' 의미)
    setShowChatTimestamp(f.chatShowTime === true);
    setChatTimeSeek(f.chatShowTime === true && f.chatTimeSeek === true, e.data.chatTimeSeekOffset);
    setShowChatOsIcon(f.chatShowOsIcon === true);
    setTransparentNickPosition(e.data.chatTnickPosition);
    setShowTransparentNickMark(f.chatTransparentNickMark === true);
    setHideChatNickname(f.chatHideNickname === true);
    setHideChatBadge(f.chatHideBadge === true);
    setHideChatEmoticon(f.chatHideEmoticon === true);
    emoticonAltClickOn = f.chatEmoticonAltClick === true;
    setBlockedEmoticons(e.data.chatBlockedEmoticons);
    setRestoreBlindedChat(f.chatRestoreBlind === true);
    setChatHistoryCapture(e.data.chatHistoryEnabled === true);
    // 채팅 리캡: 켜짐 여부 + 내 계정 + (다시보기용) 채널 힌트.
    setChatRecap(
      e.data.chatRecapEnabled === true,
      e.data.chatRecapAccountId,
      e.data.chatRecapChannelId,
    );
  });
  // 로드 직후 현재 플래그 요청. content.js(격리 월드)와 로드 순서가 보장되지 않아
  // 첫 요청이 유실될 수 있으므로, 플래그를 받을 때까지 짧게 재시도한다(서로의 첫
  // 메시지를 놓치는 경쟁 방지 — 설정이 켜져 있어도 가끔 적용 안 되던 원인).
  let flagRequestTimer = 0;
  let flagRequestTries = 0;
  function requestFlagsOnce() {
    // ⚠ targetOrigin 에 location.origin 을 쓰면 안 된다. 다른 확장이 프레임 document 를
    // 교체하거나 about:blank 를 경유하면 origin 이 "null" 이 되어 메시지가 조용히 버려진다.
    // 같은 창이고 수신부가 e.source !== window 로 검증하므로 "*" 로도 안전하다.
    window.postMessage({ source: "cheese-feature-flags-request" }, "*");
  }
  function stopFlagRequestRetry() {
    if (flagRequestTimer) {
      clearInterval(flagRequestTimer);
      flagRequestTimer = 0;
    }
  }
  requestFlagsOnce();
  flagRequestTimer = window.setInterval(() => {
    flagRequestTries += 1;
    if (flagsReceived || flagRequestTries > 20) {
      stopFlagRequestRetry();
      return;
    }
    requestFlagsOnce();
  }, 300);

  // moa의 enabled 클래스가 <html>에서 켜졌다/꺼졌다 하면 양보 상태를 재평가한다.
  // moa가 켜지면 우리가 적용한 시간/복원을 거두고, 꺼지면 다시 적용한다.
  let prevMoaTime = moaShowingTime();
  let prevMoaRestore = moaRestoring();
  const moaWatcher = new MutationObserver(() => {
    const nowTime = moaShowingTime();
    const nowRestore = moaRestoring();
    if (nowTime !== prevMoaTime) {
      prevMoaTime = nowTime;
      if (nowTime)
        removeAllTimestamps(); // moa가 시간 표시 시작 → 우리 것 제거(양보)
      else if (showChatTimestamp) ensureChatRowObserver(); // moa 꺼짐 → 우리가 다시
    }
    if (nowRestore !== prevMoaRestore) {
      prevMoaRestore = nowRestore;
      if (nowRestore)
        revertAllRestores(); // moa가 복원 시작 → 우리 복원 되돌림(양보)
      else if (isBlindRestoreActive()) ensureChatRowObserver(); // moa 꺼짐 → 우리가 다시
    }
  });
  moaWatcher.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class"],
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      clearPendingChatRows();
      return;
    }
    if (!anyChatEnhanceOn()) return;
    if (isChatObserverHealthy()) sweepExistingRows(observedChatContainers);
    else ensureChatRowObserver();
  });

  // SPA 네비게이션(라이브↔다시보기↔채널)으로 채팅 컨테이너가 바뀌면 재부착.
  // 추가로, 경로 변화 없이 React 재렌더로 채팅 컨테이너가 교체(detach)된 경우에도
  // 감시 컨테이너가 죽으면(observer가 죽은 노드를 봄) 재부착한다 — 설정이 켜져
  // 있어도 가끔 시간/복원이 안 나타나던 또 다른 원인.
  let lastPath = currentHostPath;
  // 2초 주기 + 백그라운드 탭 스킵. 재부착 시 스윕은 processRow 의 done 마커 덕에 이미
  // 처리된 행을 fiber 접근 없이 건너뛰므로(위 참조) 저렴하다.
  setInterval(() => {
    if (document.hidden) return; // 보이지 않는 탭은 다시 보일 때 다음 주기에 복구
    const nextPath = getHostPagePathname();
    const nextVodChatPage = isVodChatPage(nextPath);
    // ⚠ 경로 변화 검사가 관리자 전용 검사보다 먼저다. 순서가 반대면 래치가 걸린 뒤
    // 다른 방송으로 이동해도 아래 리셋에 도달하지 못해 복원이 영영 안 살아난다.
    if (nextPath !== lastPath || nextVodChatPage !== vodChatPage) {
      lastPath = nextPath;
      currentHostPath = nextPath;
      vodChatPage = nextVodChatPage;
      stopChatRowObserver();
      removeAllTimestamps();
      revertAllRestores();
      originalMsgCache.clear();
      restoreWriteState = new WeakMap();
      restoreRowMessageIdentity = new WeakMap();
      restoreUnavailableRows = new WeakSet();
      adminOnlyChatLatched = false; // 새 페이지에서는 다시 판정
      clearPendingChatRows();
      if (isBlindRestoreActive()) clearRowDoneMarkers();
      if (anyChatEnhanceOn()) ensureChatRowObserver();
      return;
    }
    if (!anyChatEnhanceOn()) return;
    // 감시 중인 컨테이너가 더 이상 문서에 없으면(교체됨) 새 컨테이너에 재부착.
    if (!isChatObserverHealthy()) ensureChatRowObserver();
  }, 2000);
})();

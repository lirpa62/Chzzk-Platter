// 치즈 플래터 - 채팅 투표·추첨 창(chatPoll.html)
// ?tab=<치지직 탭 번호>            조작 창: 투표 | 추첨 탭(만들기·진행·결과·항목별 투표자 / 모집·뽑기·당첨자 채팅)
// ?tab=<치지직 탭 번호>&view=obs   OBS 결과 창: 방송 화면에 창 캡처로 얹는다
// 정본은 치지직 탭(chatPoll.js)이다. 이 창은 그 탭이 보낸 상태만 그리고, 명령은 그 탭으로 보낸다.
(() => {
  "use strict";

  const ENGINE = globalThis.CheeseChatPollEngine;
  const RAFFLE = globalThis.CheeseChatRaffleEngine;
  const params = new URLSearchParams(location.search);
  const TAB_ID = Number(params.get("tab")) || 0;
  const VIEW = params.get("view") === "obs" ? "obs" : "control";
  // OBS 창 종류: poll(투표만) | raffle(추첨만) | ""(마지막에 시작한 쪽을 따라감 — 예전 창). 투표와 추첨을 동시에
  // 방송 화면에 올리려면 종류별로 창을 따로 띄워 각각 창 캡처한다.
  const OBS_KIND = ["poll", "raffle"].includes(params.get("kind")) ? params.get("kind") : "";
  // 결과 가리기(항목별 비율·표 수·막대 채움·투표자): OBS·조작 창·채팅창 카드 각각. 투표 전에도 진행 중에도 바꾼다.
  const OBS_HIDE_KEY = "cheeseChatPollObsHide";
  const HIDE_CONTROL_KEY = "cheeseChatPollHideControl";
  const HIDE_CARD_KEY = "cheeseChatPollHideCard";
  // 채팅창 위 진행 카드를 보일지(기본 보임).
  const CARD_SHOW_KEY = "cheeseChatPollCard";
  // 조작 창을 닫을 때(투표가 끝났거나 없을 때) OBS 창·채팅창 카드: ask | close. 묻는 상자는 치지직 탭(chatPoll.js)이 띄운다.
  const CLOSE_MODE_KEY = "cheeseChatPollCloseMode";
  // OBS 항목별 투표자에서 투명 닉네임을 실제 이름으로(기본 끔: 방송에 나가므로 번호 별칭).
  const OBS_TRANSPARENT_KEY = "cheeseChatPollObsShowTransparent";
  const OBS_LAYOUT_KEY = "cheeseChatPollObsLayout"; // bars | strip
  const OBS_BG_KEY = "cheeseChatPollObsBg"; // dark | chroma
  // 조작 창 투표자 목록에서 투명 닉네임을 실제 이름으로 보일지(기본 켬). 치지직도 닉네임을 누르면 보여 주는 이름이다.
  // OBS 창 항목별 투표자: off | recent(최근 6명) | all(모두, 항목마다 300명까지). 투명 닉네임은 OBS 에서 늘 번호 별칭이다.
  //   예전 값 true(켬)는 recent 로 읽는다.
  const OBS_VOTERS_KEY = "cheeseChatPollObsVoters";
  // OBS 투표 창 남은 시간 진행 바 끝에서 달리는 동물: cat | dog | off(동물 없이 바만).
  const OBS_RUNNER_KEY = "cheeseChatPollObsRunner";
  // OBS 창 맨 아래 조작 줄(투표 마감·룰렛·모집 마감·뽑기 등). 보이면 창이 줄 높이만큼 길어지고, OBS 에서 잘라 낸다.
  const OBS_CONTROLS_KEY = "cheeseChatPollObsControls";
  const OBS_CONTROLS_H = 52;
  // 참여자(추첨)·투표자(모두) 칩이 많을 때: shrink(창에 다 들어가게 내용 전체를 줄임) | scroll(목록 높이를 정해 두고 그 안에서 스크롤).
  const OBS_LIST_KEY = "cheeseChatPollObsListMode";
  // 조작 창 테마: auto(치지직 따라가기)·light·dark. 이 창에서만 쓰는 값이라 설정 백업에 넣지 않는다.
  const THEME_MODE_KEY = "cheeseChatPollTheme";
  const CUSTOM_MIN = 5;
  const CUSTOM_MAX = 3600;
  // 만들기 폼의 입력('만들던 것 이어서'). 브라우저를 닫기 전까지만 기억한다(chrome.storage.session, 백업 제외).
  //   예전에는 localStorage 에 두어 브라우저를 다시 열어도 남았다 → 처음 열 때 지운다.
  const DRAFT_KEY = "cheeseChatPollDraft";
  const RAFFLE_DRAFT_KEY = "cheeseChatRaffleDraft";
  // '투표 시작할 때 OBS 결과 창도 열기'(이 브라우저 편의값, 백업 제외). 예전에는 만들기 입력 안에 있었다.
  const OBS_ON_START_KEY = "cheeseChatPollObsOnStart";
  const TAB_KEY = "cheeseChatPollTab";
  // 시작한 투표·추첨 설정(최근 5개). 만들기 첫 질문에서 불러오고 지운다. 사용자가 쌓은 것이라
  // chrome.storage.local 에 두고 설정 백업에 넣는다(settings.js SETTINGS_FULL_DATA_KEYS). 예전에는 localStorage 였다.
  const RECENT_KEYS = { poll: "cheeseChatPollRecent", raffle: "cheeseChatRaffleRecent" };
  const RECENT_MAX = 5;
  // 추첨 대상 조건(칩) 줄과 이름: 첫 줄은 역할, 둘째 줄은 구독·당첨 이력.
  const RAFFLE_FILTER_ROWS = [
    [
      ["streamer", "스트리머 본인 포함"],
      ["managers", "매니저 포함"],
      ["bots", "채팅봇 포함"],
    ],
    [
      ["subscribersOnly", "구독자만"],
      ["excludeDrawn", "이미 뽑힌 사람 제외"],
      ["excludePrevious", "이전 추첨 당첨자 제외"],
    ],
  ];
  // OBS 추첨 연출(두 명 이상 뽑을 때): slot(한 명씩 슬롯) | instant(바로 발표).
  const RAFFLE_REVEAL_KEY = "cheeseChatRaffleReveal";
  const RAFFLE_WINNER_CHATS_KEY = "cheeseChatRaffleObsWinnerChats";
  // 닫은 당첨자 카드: hide(카드 숨김) | card(카드 보이기, 닉네임만) | chats(채팅도 같이 보이기).
  //   예전 값 true(카드를 닫아도 보이기 — 채팅까지 보였다)는 chats, false 는 hide 로 읽는다.
  function readClosedCards(value) {
    if (value === true) return "chats";
    return value === "card" || value === "chats" ? value : "hide";
  }
  // OBS 당첨자 카드 아래 채팅: true(기본) = 보이기, false = 카드만(크게 보기에서는 보인다).
  const RAFFLE_CARD_CHATS_KEY = "cheeseChatRaffleObsCardChats";
  // 추첨 OBS 창 목록: all(당첨자 카드 + 참여자 명단) | winners(당첨자만) | entrants(참여자만) | split(두 창으로 따로).
  // 주소에 &list=winners|entrants 를 붙여 연 창은 저장값과 상관없이 그 목록만 보인다(OBS 창 두 개로 따로 띄우기).
  // split 이면 'OBS 창 열기'·시작할 때 열기가 당첨자 창과 참여자 창을 연다(목록을 정하지 않은 창은 모두 보인다).
  const RAFFLE_LIST_KEY = "cheeseChatRaffleObsList";
  const RAFFLE_LIST_TEXT = { all: "모두", winners: "당첨자만", entrants: "참여자만", split: "두 창으로 따로" };
  function readRaffleList(value) {
    return value === "winners" || value === "entrants" || value === "split" ? value : "all";
  }
  const OBS_LIST_FIXED = params.get("view") === "obs" && ["winners", "entrants"].includes(params.get("list")) ? params.get("list") : "";
  function raffleListNow() {
    return OBS_LIST_FIXED || (state.raffleList === "split" ? "all" : state.raffleList);
  }
  // 당첨자 복사 양식(표시: number | dash | dot | custom, custom 글자). 이 브라우저 편의값이라 백업에 넣지 않는다.
  const COPY_KEY = "cheeseChatRaffleCopy";
  // lucide x(닫기·지우기 단추)
  const lucide = (paths) => `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  const ICONS = {
    pause: lucide('<rect x="14" y="4" width="4" height="16" rx="1"/><rect x="6" y="4" width="4" height="16" rx="1"/>'),
    play: lucide('<polygon points="6 3 20 12 6 21 6 3"/>'),
    timerOff: lucide('<path d="M10 2h4"/><path d="M4.6 11a8 8 0 0 0 1.7 8.7 8 8 0 0 0 8.7 1.7"/><path d="M7.4 7.4a8 8 0 0 1 10.3 1 8 8 0 0 1 .9 10.2"/><path d="m2 2 20 20"/><path d="M12 12v-2"/>'),
    userX: lucide('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="17" x2="22" y1="8" y2="13"/><line x1="22" x2="17" y1="8" y2="13"/>'),
  };
  const X_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
  // OBS 창 크기(%): 50~200, 10씩. 조작 창에서만 바꾼다(참여자가 많으면 줄여 한 화면에).
  const OBS_SCALE_KEY = "cheeseChatPollObsScale";
  const OBS_SCALE_MIN = 50;
  const OBS_SCALE_MAX = 200;
  function readObsScale(value) {
    const n = Math.round(Number(value) / 10) * 10;
    return Number.isFinite(n) && n >= OBS_SCALE_MIN && n <= OBS_SCALE_MAX ? n : 100;
  }
  // OBS 창 크기(작게·보통·크게): 창 너비와 내용 크기(OBS 크기 %)를 함께 바꾼다. 높이는 내용에 맞춘다.
  // 창을 열 때(background openChatPollWindow)도 같은 너비·높이로 연다.
  const OBS_SIZE_KEY = "cheeseChatPollObsSize";
  const OBS_SIZES = {
    small: { width: 480, scale: 80 },
    normal: { width: 600, scale: 100 },
    large: { width: 900, scale: 150 },
  };
  function readObsSize(value) {
    return value === "custom" || Object.hasOwn(OBS_SIZES, value) ? value : "normal";
  }
  // '직접' 크기: 방송에 잡히는 창 안쪽 크기(px).
  const OBS_CUSTOM_DEFAULT = { width: 600, height: 400 };
  function readObsCustom(value) {
    const width = Math.round(Number(value?.width));
    const height = Math.round(Number(value?.height));
    return {
      width: Number.isFinite(width) ? Math.min(3840, Math.max(240, width)) : OBS_CUSTOM_DEFAULT.width,
      height: Number.isFinite(height) ? Math.min(2160, Math.max(160, height)) : OBS_CUSTOM_DEFAULT.height,
    };
  }
  // OBS 결과 창 설정(배경·창 크기·내용 크기·투명 닉네임 보기)은 투표와 추첨이 따로 기억한다.
  // 투표 쪽은 예전 키 그대로, 추첨 쪽은 새 키(없으면 투표 쪽 값을 물려받는다).
  const OBS_OPT_KEYS = {
    poll: { bg: OBS_BG_KEY, scale: OBS_SCALE_KEY, size: OBS_SIZE_KEY, custom: "cheeseChatPollObsCustomSize", transparent: OBS_TRANSPARENT_KEY, tabs: "cheeseChatPollObsTabs" },
    raffle: { bg: "cheeseChatRaffleObsBg", scale: "cheeseChatRaffleObsScale", size: "cheeseChatRaffleObsSize", custom: "cheeseChatRaffleObsCustomSize", transparent: "cheeseChatRaffleObsShowTransparent", tabs: "cheeseChatRaffleObsTabs" },
  };
  function readObsBg(value) {
    return ["chroma", "light"].includes(value) ? value : "dark";
  }
  function readObsOpt(name, value) {
    if (name === "bg") return readObsBg(value);
    if (name === "scale") return readObsScale(value ?? 100);
    if (name === "size") return readObsSize(value);
    if (name === "custom") return readObsCustom(value);
    return value === true;
  }
  function defaultObsOpts() {
    return { bg: "dark", scale: 100, size: "normal", custom: { ...OBS_CUSTOM_DEFAULT }, transparent: false, tabs: false };
  }
  // OBS 슬롯 연출 시간은 엔진에 둔다(치지직 탭이 자동 다시 뽑기를 언제부터 셀지 같은 값으로 계산한다).
  const SLOT_MS = RAFFLE.REVEAL_TIMING.first; // 첫 슬롯이 돌다 멈추는 시간

  const $ = (id) => document.getElementById(id);
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  const state = {
    connected: false,
    allowed: false,
    enabled: false,
    snapshot: null,
    showForm: false,
    obsLayout: "bars",
    obsBg: "dark",
    showTransparent: true,
    obsVoters: "off",
    obsRunner: "cat",
    obsControls: true,
    obsListMode: "shrink",
    obsDrawCount: 1, // OBS 조작 줄 '뽑기' 인원
    obsMenuOpen: "", // OBS 조작 줄에서 펼친 고르는 칸(action)
    obsDrawFor: "", // 조작 줄 뽑을 인원을 맞춘 추첨 id
    obsHide: true,
    hideControl: false,
    hideCard: true,
    cardShow: true,
    closeMode: "ask",
    obsTransparent: true, // 투명 닉네임을 OBS 에도 늘 실제 닉네임으로(옵션 없음)
    obsSized: false, // OBS 창 높이를 내용에 맞췄는지(처음 결과를 그릴 때 한 번만)
    openVoters: new Set(),
    chzzkTheme: document.documentElement.dataset.theme === "dark" ? "dark" : "light",
    themeMode: (() => {
      try {
        const value = localStorage.getItem("cheeseChatPollTheme");
        return value === "light" || value === "dark" ? value : "auto";
      } catch {
        return "auto";
      }
    })(),
    draft: defaultDraft(), // 처음 열 때 chrome.storage.session 에서 읽는다
    // 추첨
    raffle: null,
    active: "poll", // 치지직 탭이 채팅창 카드·OBS 에 보이는 쪽
    tab: (() => {
      try {
        return localStorage.getItem(TAB_KEY) === "raffle" ? "raffle" : "poll";
      } catch {
        return "poll";
      }
    })(),
    showRaffleForm: false,
    raffleDraft: defaultRaffleDraft(),
    drawCountFor: "", // 결과 화면 '뽑을 인원'을 어느 추첨 기준으로 채웠는지
    drawWanted: 1, // 결과 화면에서 고른 뽑을 인원(보이는 값은 추첨 대상 수를 넘지 않게 줄인다)
    raffleReveal: "slot",
    // OBS: 추첨마다 마지막으로 연출한 뽑기 번호. 창을 연 뒤 처음 받은 추첨은 그때까지의 뽑기를 다시 돌리지 않고,
    // 창이 열려 있는 동안 시작된 추첨은 0부터 센다(⚠ 예전에는 OBS 가 추첨을 처음 그릴 때 세기 시작해, 투표를
    // 보이다가 뽑기로 추첨으로 넘어오면 그 뽑기를 이미 본 것으로 여겨 슬롯 없이 결과만 보였다).
    slotRaffleId: "",
    slotSeq: 0,
    gotFirst: false,
    slotUntil: 0,
    slotRun: 0, // 지금 돌고 있는 연출 번호(연출 안의 타이머가 자기 차례인지 확인)
    slotQueue: [], // 연출 중에 들어온 다음 뽑기들
    winnersShownSeq: {}, // 추첨 id → 나타나는 효과를 보인 뽑기 번호(지난 탭을 오가도 다시 돌지 않게)
    closedWinnerChats: new Set(), // 조작 창에서 채팅을 접은 당첨자(이름:뽑힌 시각)
    obsFocus: -1, // OBS 창에서 크게 보는 당첨자 번호
    obsScale: 100, // OBS 창 크기(%)
    obsSize: "normal", // OBS 창 크기 단계(작게·보통·크게·직접)
    obsTabs: false, // OBS 창 위쪽 '지난 것 탭'
    history: { poll: [], raffle: [] }, // 지난 투표·추첨 [{ id, title, at, summary }]
    obsShow: { poll: null, raffle: null }, // OBS 에 다시 띄운 지난 것(스냅숏)
    obsCustom: { width: 600, height: 400 }, // '직접' 창 크기
    obsOpts: { poll: null, raffle: null }, // 종류별 OBS 설정(아래 obsKindNow 쪽을 state.obsBg 등에 옮겨 쓴다)
    obsFit: 1, // 내용이 창보다 크면 OBS 크기에 곱해 줄이는 비율(≤ 1, 창 크기는 그대로)
    obsWinnerChats: "hide", // 닫은 당첨자 카드(readClosedCards)
    bots: [], // 봇으로 보는 닉네임(치지직 탭이 보내 줌)
    obsCardChats: true,
    raffleList: "all", // 추첨 OBS 창 목록(readRaffleList)
    copy: (() => {
      try {
        const raw = JSON.parse(localStorage.getItem("cheeseChatRaffleCopy") || "null");
        return { marker: ["number", "dash", "dot", "custom"].includes(raw?.marker) ? raw.marker : "number", custom: String(raw?.custom || "").slice(0, 4) };
      } catch {
        return { marker: "number", custom: "" };
      }
    })(),
    pollFocus: 0, // OBS 투표 창에서 크게 보는 투표자 번호
  };

  // ── 연결 ────────────────────────────────────────────────────────────────
  async function send(message) {
    if (!TAB_ID) return null;
    try {
      return await chrome.tabs.sendMessage(TAB_ID, message);
    } catch {
      return null;
    }
  }

  function accept(response) {
    if (!response) {
      state.connected = false;
      state.allowed = false;
      return;
    }
    state.connected = true;
    state.allowed = response.allowed === true;
    state.enabled = response.enabled === true;
    if (response.theme === "dark" || response.theme === "light") state.chzzkTheme = response.theme;
    const previous = state.snapshot;
    state.snapshot = response.snapshot || null;
    // 새 투표가 시작되면 폼을 닫는다.
    if (state.snapshot && state.snapshot.id !== previous?.id) state.showForm = false;
    const previousRaffle = state.raffle;
    state.raffle = response.raffle || null;
    if (state.raffle && state.raffle.id !== state.slotRaffleId) {
      state.slotRaffleId = state.raffle.id;
      state.slotQueue = [];
      state.slotRun += 1;
      if (VIEW === "obs") removeSlotOverlay();
      state.slotUntil = 0;
      state.slotSeq = state.gotFirst ? 0 : state.raffle.drawSeq;
    }
    state.gotFirst = true;
    if (state.raffle && state.raffle.id !== previousRaffle?.id) state.showRaffleForm = false;
    state.active = response.active === "raffle" ? "raffle" : "poll";
    if (Array.isArray(response.bots)) state.bots = response.bots;
    state.history = {
      poll: Array.isArray(response.history?.poll) ? response.history.poll : [],
      raffle: Array.isArray(response.history?.raffle) ? response.history.raffle : [],
    };
    state.obsShow = { poll: response.obsShow?.poll || null, raffle: response.obsShow?.raffle || null };
    state.previousCount = Number(response.previousCount) || 0;
  }

  async function refresh() {
    accept(await send({ type: "chatPoll:get" }));
    render();
  }

  // OBS 조작 줄 '새 투표·새 추첨'(form)·'리모컨': 열린 리모컨이 그 탭으로 옮겨(새로 만들기면 만들기 화면) 앞으로 나온다.
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type !== "chatPoll:remoteNew" || VIEW !== "control" || Number(message.tab) !== TAB_ID) return;
    const kind = message.kind === "raffle" ? "raffle" : "poll";
    if (message.form === false) void showRemote(kind);
    else void openNewForm(kind, true);
    sendResponse({ ok: true });
  });

  chrome.runtime.onMessage.addListener((message, sender) => {
    // 조작 창에서 'OBS 창 크기'를 고르면 OBS 창이 스스로 너비·높이를 맞춘다(조작 창은 OBS 창 내용 높이를 모른다).
    if (message?.type === "chatPoll:obsWindowSize" && VIEW === "obs" && Number(message.tab) === TAB_ID) {
      void resizeObsWindow(message);
      return;
    }
    if (message?.type !== "chatPoll:state" || sender?.tab?.id !== TAB_ID) return;
    accept(message);
    render();
  });

  // 연결된 탭이 닫히거나 다른 곳으로 가면 알린다.
  chrome.tabs?.onRemoved?.addListener((tabId) => {
    if (tabId !== TAB_ID) return;
    state.connected = false;
    state.allowed = false;
    render();
  });
  chrome.tabs?.onUpdated?.addListener((tabId, info) => {
    if (tabId === TAB_ID && info.url) void refresh();
  });

  // ── 만들기 폼 ───────────────────────────────────────────────────────────
  function defaultDraft() {
    return {
      title: "",
      mode: "number",
      match: "exact",
      command: ENGINE.DEFAULT_COMMAND,
      options: [
        { label: "", keyword: "!성공" },
        { label: "", keyword: "!실패" },
      ],
      duration: 60,
      customSeconds: 120,
      anonymous: false, // 익명 투표(누가 어디에 투표했는지 아무도 모름)
      // 투표 시작할 때 OBS 결과 창도 열기(기본 켬). 따로 기억한다(OBS_ON_START_KEY).
      obsOnStart: readObsOnStart(),
    };
  }

  function readObsOnStart() {
    try {
      return localStorage.getItem(OBS_ON_START_KEY) !== "false";
    } catch {
      return true;
    }
  }

  function loadDraft(raw) {
    if (raw && typeof raw === "object" && Array.isArray(raw.options) && raw.options.length) {
      const { openObsOnStart: _old, obsOnStart: _keep, ...rest } = raw;
      return { ...defaultDraft(), ...rest };
    }
    return defaultDraft();
  }

  function defaultRaffleDraft() {
    return {
      title: "",
      entry: "command",
      command: RAFFLE.DEFAULT_COMMAND,
      winners: 1,
      duration: 60,
      filters: { ...RAFFLE.DEFAULT_FILTERS },
      autoRedraw: 0,
      autoRedrawCustom: 45, // '직접' 시간(초)
      autoRedrawCustomOn: false, // '직접'을 골랐는지(직접 시간이 30초·1분·3분과 같아도 '직접'으로 보이게)
      sequential: "off", // 한 명씩 확인하며 뽑기: off | auto | manual
      redrawSkipEarly: false, // '채팅 없으면 다시 뽑기'를 켜기 전 당첨자: false 함께 세기 | true 빼기
    };
  }

  function loadRaffleDraft(raw) {
    try {
      if (raw && typeof raw === "object") {
        const out = { ...defaultRaffleDraft(), ...raw };
        out.filters = RAFFLE.normalizeFilters(raw.filters);
        out.winners = RAFFLE.clampWinners(raw.winners);
        out.autoRedraw = RAFFLE.normalizeAutoRedraw(raw.autoRedraw);
        out.autoRedrawCustom = RAFFLE.normalizeAutoRedraw(raw.autoRedrawCustom) || 45;
        out.autoRedrawCustomOn = raw.autoRedrawCustomOn === true;
        out.sequential = RAFFLE.SEQ_MODES.includes(raw.sequential) ? raw.sequential : "off";
        out.redrawSkipEarly = raw.redrawSkipEarly === true;
        return out;
      }
    } catch {}
    return defaultRaffleDraft();
  }

  function saveSession(key, value) {
    try {
      void chrome.storage.session?.set({ [key]: value }).catch(() => {});
    } catch {}
  }

  function saveRaffleDraft() {
    saveSession(RAFFLE_DRAFT_KEY, state.raffleDraft);
  }

  function saveDraft() {
    const { obsOnStart: _pref, ...draft } = state.draft;
    saveSession(DRAFT_KEY, draft);
  }

  // ── 지난 설정(시작한 투표·추첨) ──────────────────────────────────────────
  // 만들기 폼에서 다시 쓸 값만 남긴다(시작 시각 at 은 '3시간 전' 표시와 구분용).
  function recentEntry(kind) {
    if (kind === "poll") {
      const draft = state.draft;
      return {
        title: draft.title.trim(),
        mode: draft.mode === "keyword" ? "keyword" : "number",
        match: draft.match === "contains" ? "contains" : "exact",
        command: draft.command.trim(),
        options: draft.options.filter((option) => option.label.trim()).map((option) => ({ label: option.label.trim(), keyword: String(option.keyword || "").trim() })),
        duration: draft.duration,
        customSeconds: draft.customSeconds,
        anonymous: draft.anonymous === true,
      };
    }
    const draft = state.raffleDraft;
    return {
      title: draft.title.trim(),
      entry: draft.entry === "chat" ? "chat" : "command",
      command: draft.command.trim(),
      winners: draft.winners,
      duration: draft.duration,
      filters: { ...draft.filters },
      autoRedraw: draft.autoRedraw,
      autoRedrawCustom: draft.autoRedrawCustom,
      autoRedrawCustomOn: draft.autoRedrawCustomOn,
      sequential: draft.sequential,
      redrawSkipEarly: draft.redrawSkipEarly === true,
    };
  }

  function recentSame(a, b) {
    const { at: _a, ...left } = a;
    const { at: _b, ...right } = b;
    return JSON.stringify(left) === JSON.stringify(right);
  }

  // 저장된 값을 만들기 폼 값으로(모양이 틀린 것은 버린다).
  function normalizeRecent(kind, raw) {
    if (!raw || typeof raw !== "object" || !Number.isFinite(Number(raw.at))) return null;
    if (kind === "poll") {
      if (!Array.isArray(raw.options) || raw.options.length < 2) return null;
      const base = defaultDraft();
      const duration = raw.duration === "custom" ? "custom" : [0, 30, 60, 180].includes(Number(raw.duration)) ? Number(raw.duration) : base.duration;
      return {
        at: Number(raw.at),
        title: String(raw.title || "").slice(0, 60),
        mode: raw.mode === "keyword" ? "keyword" : "number",
        match: raw.match === "contains" ? "contains" : "exact",
        command: String(raw.command || "").slice(0, 20) || base.command,
        options: raw.options.slice(0, ENGINE.MAX_OPTIONS || 20).map((option) => ({ label: String(option?.label || "").slice(0, 60), keyword: String(option?.keyword || "").slice(0, 20) })),
        duration,
        customSeconds: Math.min(CUSTOM_MAX, Math.max(CUSTOM_MIN, Math.round(Number(raw.customSeconds) || base.customSeconds))),
        anonymous: raw.anonymous === true,
      };
    }
    const base = defaultRaffleDraft();
    return {
      at: Number(raw.at),
      title: String(raw.title || "").slice(0, 60),
      entry: raw.entry === "chat" ? "chat" : "command",
      command: String(raw.command || "").slice(0, 20) || base.command,
      winners: RAFFLE.clampWinners(raw.winners),
      duration: [0, 30, 60, 180, 300].includes(Number(raw.duration)) ? Number(raw.duration) : base.duration,
      filters: RAFFLE.normalizeFilters(raw.filters),
      autoRedraw: RAFFLE.normalizeAutoRedraw(raw.autoRedraw),
      autoRedrawCustom: RAFFLE.normalizeAutoRedraw(raw.autoRedrawCustom) || 45,
      autoRedrawCustomOn: raw.autoRedrawCustomOn === true,
      sequential: RAFFLE.SEQ_MODES.includes(raw.sequential) ? raw.sequential : "off",
      redrawSkipEarly: raw.redrawSkipEarly === true,
    };
  }

  // 처음 열 때(와 다른 창에서 바꿀 때) chrome.storage.local 에서 채운다.
  const recentCache = { poll: [], raffle: [] };
  function recentList(kind) {
    return recentCache[kind];
  }

  function readRecent(kind, raw) {
    return (Array.isArray(raw) ? raw : []).map((item) => normalizeRecent(kind, item)).filter(Boolean).slice(0, RECENT_MAX);
  }

  function saveRecent(kind) {
    void chrome.storage.local.set({ [RECENT_KEYS[kind]]: recentCache[kind] }).catch(() => {});
  }

  // 시작에 성공하면 맨 앞에(같은 설정은 하나만).
  function rememberRecent(kind) {
    const entry = { ...recentEntry(kind), at: Date.now() };
    recentCache[kind] = [entry, ...recentList(kind).filter((item) => !recentSame(item, entry))].slice(0, RECENT_MAX);
    saveRecent(kind);
  }

  function forgetRecent(kind, at) {
    const before = recentCache[kind].length;
    recentCache[kind] = recentCache[kind].filter((item) => item.at !== at);
    if (recentCache[kind].length === before) return;
    const w = WIZARDS[kind];
    if (w.loaded === `r:${at}`) w.loaded = "";
    saveRecent(kind);
  }

  function forgetAllRecent(kind) {
    if (!recentCache[kind].length) return;
    recentCache[kind] = [];
    const w = WIZARDS[kind];
    if (w.loaded.startsWith("r:")) w.loaded = "";
    saveRecent(kind);
  }

  // 두 번 눌러 지우는 단추: 처음 누르면 확인 모양(is-confirm, data-confirm-text 가 있으면 그 글자)으로 바꾸고 false,
  // 3초 안에 한 번 더 누르면 true. 3초가 지나면 원래대로.
  function confirmFirst(button) {
    if (button.classList.contains("is-confirm")) {
      confirmReset(button);
      return true;
    }
    button.classList.add("is-confirm");
    if (button.dataset.confirmText) {
      button.dataset.plainText = button.textContent;
      button.textContent = button.dataset.confirmText;
    }
    clearTimeout(button._resetTimer);
    button._resetTimer = setTimeout(() => confirmReset(button), 3000);
    return false;
  }

  function confirmReset(button) {
    clearTimeout(button._resetTimer);
    button.classList.remove("is-confirm");
    if (button.dataset.plainText) {
      button.textContent = button.dataset.plainText;
      delete button.dataset.plainText;
    }
  }

  function agoText(at) {
    const min = Math.floor((Date.now() - at) / 60000);
    if (min < 1) return "방금";
    if (min < 60) return `${min}분 전`;
    if (min < 60 * 24) return `${Math.floor(min / 60)}시간 전`;
    return `${Math.floor(min / (60 * 24))}일 전`;
  }

  function recentSummary(kind, item) {
    if (kind === "poll") {
      const how = item.mode === "keyword" ? "항목마다 명령어" : `${item.command} + 번호`;
      return [how, item.options.map((option) => option.label).join(" · "), durationText(item.duration, item.customSeconds), ...(item.anonymous ? ["익명"] : [])].join(" | ");
    }
    const entry = item.entry === "chat" ? "채팅한 사람 모두" : `${item.command} 치면 참여`;
    return [entry, `${item.winners}명`, Number(item.duration) ? secondsText(Number(item.duration)) : "직접 마감"].join(" | ");
  }

  function readForm() {
    const draft = state.draft;
    draft.title = $("cpTitle").value;
    draft.command = $("cpCommand").value;
    // 항목별 명령어 칸은 '항목마다 명령어' 방식에서만 있다. 칸이 없으면(명령어+번호) 적어 둔 명령어를 그대로 둔다.
    // ⚠ 예전에는 빈 값으로 덮어써, 방식을 바꿨다 돌아오면 적어 둔 명령어가 모두 지워졌다.
    const before = draft.options;
    draft.options = [...$("cpOptions").children].map((li, index) => {
      const keyword = li.querySelector("[data-option-keyword]");
      return {
        label: li.querySelector("[data-option-label]").value,
        keyword: keyword ? keyword.value : before[index]?.keyword || "",
      };
    });
    saveDraft();
  }

  function draftDefinition() {
    const draft = state.draft;
    return {
      title: draft.title,
      mode: draft.mode,
      match: draft.match === "contains" ? "contains" : "exact",
      command: draft.command,
      options: draft.options.map((option) => ({ label: option.label, keyword: option.keyword })),
      durationSec: draft.duration === "custom" ? draft.customSeconds : Number(draft.duration) || 0,
      anonymous: draft.anonymous === true,
    };
  }

  // ── 단계식 만들기(한 화면에 한 가지 질문) ──────────────────────────────
  // 지금 질문 하나만 크게 보이고, 답한 질문은 요약 줄(누르면 다시 고침)로 아래에 쌓인다(새 질문이 위 — 역순 확장).
  // Enter·'다음'으로 넘어가고, 고르면 답이 끝나는 질문([data-auto-next] 묶음)은 바로 넘어간다.
  // 마지막 질문의 '옵션 더 정하기'를 누르면 옵션 질문(more)을 하나씩 묻고 다시 마지막 질문으로 온다.
  // step·reached 는 질문 이름이다(추첨 '한 명씩'처럼 조건에 따라 빠지는 질문이 있어 번호로 두지 않는다).
  const WIZARDS = {
    // load: 지난 설정이 있을 때만 묻는 첫 질문(새로 만들기 | 만들던 것 이어서 | 지난 설정 불러오기). loaded 는 고른 것.
    poll: { base: ["load", "title", "how", "options", "time"], more: ["anon", "match", "hide", "card", "obsLayout", "obsVoters", "obsList", "obsSize", "obsBg"], step: "load", reached: "load", moreOn: false, loaded: "" },
    raffle: { base: ["load", "title", "entry", "count", "time"], more: ["filters", "redraw", "seq", "reveal", "obsShow", "cardChats", "closedCards", "obsList", "obsSize", "obsBg"], step: "load", reached: "load", moreOn: false, loaded: "" },
  };

  function resetWizard(kind) {
    const w = WIZARDS[kind];
    w.step = "load";
    w.reached = "load";
    w.moreOn = false;
    w.loaded = "";
  }

  function wizardOrder(kind) {
    const w = WIZARDS[kind];
    return [...w.base, ...w.more, "finish"];
  }

  // 지금 물어볼 질문인지: 옵션 질문은 '옵션 더 정하기'를 누른 뒤에만, 추첨 '한 명씩'은 다시 뽑기를 켰을 때만.
  function wizardActive(kind, key) {
    const w = WIZARDS[kind];
    if (key === "load") return recentList(kind).length > 0;
    if (!w.more.includes(key)) return true;
    if (!w.moreOn) return false;
    if (kind === "raffle" && key === "seq") return Number(state.raffleDraft.autoRedraw) > 0;
    // 추첨 '참여자가 많을 때'는 참여자 명단이 보일 때만 쓰인다(목록 '당첨자만'이면 명단이 없다).
    if (kind === "raffle" && key === "obsList") return state.raffleList !== "winners";
    if (kind === "poll" && key === "obsVoters") return !state.draft.anonymous;
    // 투표의 '참여자가 많을 때'는 투표자를 모두 보일 때만 쓰인다.
    if (kind === "poll" && key === "obsList") return !state.draft.anonymous && state.obsVoters === "all";
    return true;
  }

  function wizardFirst(kind) {
    return wizardActive(kind, "load") ? "load" : "title";
  }

  // 지금 질문 앞의 질문(없으면 ""). 숨은 질문(옵션 질문을 열지 않았을 때 등)은 건너뛴다.
  function wizardBefore(kind, key) {
    const order = wizardOrder(kind);
    for (let i = order.indexOf(key) - 1; i >= 0; i -= 1) {
      if (wizardActive(kind, order[i])) return order[i];
    }
    return "";
  }

  function wizardAfter(kind, key) {
    const order = wizardOrder(kind);
    for (let i = order.indexOf(key) + 1; i < order.length; i += 1) {
      if (wizardActive(kind, order[i])) return order[i];
    }
    return "finish";
  }

  function durationText(duration, customSeconds) {
    if (duration === "custom") return secondsText(customSeconds);
    return Number(duration) ? secondsText(Number(duration)) : "제한 없음";
  }

  const OBS_SIZE_TEXT = { small: "작게", normal: "보통", large: "크게" };
  const OBS_BG_TEXT = { dark: "어두운 카드", light: "밝은 카드", chroma: "크로마키(초록)" };
  const OBS_LAYOUT_TEXT = { bars: "막대", strip: "띠", pie: "파이" };

  function stepSummary(kind, key) {
    if (key === "load") {
      const w = WIZARDS[kind];
      if (w.loaded === "continue") return "만들던 것 이어서";
      const item = w.loaded.startsWith("r:") ? recentList(kind).find((entry) => `r:${entry.at}` === w.loaded) : null;
      return item ? `지난 설정: ${item.title || (kind === "poll" ? "채팅 투표" : "채팅 추첨")}` : "새로 만들기";
    }
    if (key === "obsSize") return state.obsSize === "custom" ? `직접 ${state.obsCustom.width}x${state.obsCustom.height}` : OBS_SIZE_TEXT[state.obsSize] || "보통";
    if (key === "obsBg") return OBS_BG_TEXT[state.obsBg] || "어두운 카드";
    if (kind === "poll") {
      const draft = state.draft;
      if (key === "title") return draft.title.trim() || "채팅 투표";
      if (key === "how") return draft.mode === "keyword" ? "항목마다 명령어" : `${draft.command.trim() || ENGINE.DEFAULT_COMMAND} + 번호`;
      if (key === "options") return draft.options.map((option) => option.label.trim()).filter(Boolean).join(" · ") || "-";
      if (key === "time") return durationText(draft.duration, draft.customSeconds);
      if (key === "match") return draft.match === "contains" ? "포함되면" : "정확히 일치";
      if (key === "anon") return draft.anonymous ? "익명 투표" : "공개 투표";
      if (key === "hide") {
        const hidden = [state.hideControl ? "리모컨" : "", state.hideCard ? "채팅창 카드" : "", state.obsHide ? "OBS" : ""].filter(Boolean);
        return hidden.length ? hidden.join(" · ") : "숨기지 않기";
      }
      if (key === "card") return state.cardShow ? "보이기" : "숨기기";
      if (key === "obsLayout") return OBS_LAYOUT_TEXT[state.obsLayout] || "막대";
      if (key === "obsVoters") return { recent: "최근 6명", all: "모두" }[state.obsVoters] || "숨기기";
      if (key === "obsList") return state.obsListMode === "scroll" ? "스크롤로 보기" : "작게 줄이기";
    }
    if (kind === "raffle") {
      const draft = state.raffleDraft;
      if (key === "title") return draft.title.trim() || "채팅 추첨";
      if (key === "entry") return draft.entry === "chat" ? "채팅한 사람 모두" : `${draft.command.trim() || RAFFLE.DEFAULT_COMMAND} 치면 참여`;
      if (key === "count") return `${draft.winners}명`;
      if (key === "time") return Number(draft.duration) ? secondsText(Number(draft.duration)) : "직접 마감";
      if (key === "filters") return raffleOptionChips(draft.filters).join(" · ");
      if (key === "redraw") return Number(draft.autoRedraw) > 0 ? `채팅 없으면 ${secondsText(Number(draft.autoRedraw))} 뒤` : "다시 뽑지 않기";
      if (key === "seq") return { auto: "자동으로 다음", manual: "직접 누르기" }[draft.sequential] || "한 번에 뽑기";
      if (key === "reveal") return state.raffleReveal === "instant" ? "바로 발표" : "한 명씩 슬롯";
      if (key === "obsShow") return RAFFLE_LIST_TEXT[state.raffleList];
      if (key === "cardChats") return state.obsCardChats ? "채팅도 보이기" : "카드만";
      if (key === "closedCards") return { card: "카드 보이기", chats: "채팅도 같이 보이기" }[state.obsWinnerChats] || "카드 숨김";
      if (key === "obsList") return state.obsListMode === "scroll" ? "스크롤로 보기" : "작게 줄이기";
    }
    return "";
  }

  function stepError(kind, key) {
    if (kind === "poll") {
      const draft = state.draft;
      if (key === "how" && draft.mode === "number" && !draft.command.trim()) return "시청자가 칠 명령어를 적어 주세요.";
      if (key === "options") {
        const filled = draft.options.filter((option) => option.label.trim());
        if (filled.length < 2) return "항목을 두 개 이상 적어 주세요.";
        if (draft.mode === "keyword" && filled.some((option) => !option.keyword.trim())) return "항목마다 칠 명령어를 적어 주세요.";
      }
    }
    if (kind === "raffle") {
      const draft = state.raffleDraft;
      if (key === "entry" && draft.entry === "command" && !draft.command.trim()) return "시청자가 칠 참여 명령어를 적어 주세요.";
    }
    return "";
  }

  // 만들던 것: 적어 둔 제목·항목이 있고 지난 설정 어느 것과도 같지 않을 때.
  function draftInProgress(kind) {
    const draft = kind === "poll" ? state.draft : state.raffleDraft;
    const filled = draft.title.trim() || (kind === "poll" && draft.options.some((option) => option.label.trim()));
    if (!filled) return false;
    const now = { ...recentEntry(kind), at: 0 };
    return !recentList(kind).some((item) => recentSame(item, now));
  }

  function choiceButton(value, title, sub) {
    const button = el("button");
    button.type = "button";
    button.dataset.loadChoice = value;
    button.append(el("b", "", title), el("small", "", sub));
    return button;
  }

  function renderLoadList(kind) {
    const list = document.querySelector(`[data-wizard="${kind}"] [data-load-list]`);
    if (!list) return;
    const w = WIZARDS[kind];
    const recent = recentList(kind);
    const progress = w.step === "load" ? draftInProgress(kind) : list.querySelector('[data-load-choice="continue"]') != null;
    const key = JSON.stringify([recent.map((item) => item.at), progress, Math.floor(Date.now() / 60000)]);
    if (list.dataset.key !== key) {
      list.dataset.key = key;
      const draft = kind === "poll" ? state.draft : state.raffleDraft;
      const nodes = [choiceButton("new", "새로 만들기", "빈 칸에서 처음부터 정해요")];
      if (progress) nodes.push(choiceButton("continue", "만들던 것 이어서", `${draft.title.trim() || "(제목 없음)"} — 적어 둔 그대로 이어서 정해요`));
      // 지난 설정 머리: 이름 + '모두 지우기'(두 번 눌러 지움)
      const subRow = el("div", "cp-load-subrow");
      const clear = el("button", "cp-load-clear", "모두 지우기");
      clear.type = "button";
      clear.dataset.loadClear = kind;
      clear.dataset.confirmText = "한 번 더 누르면 모두 지워요";
      subRow.append(el("p", "cp-load-sub", kind === "poll" ? "지난 투표" : "지난 추첨"), clear);
      nodes.push(subRow);
      for (const item of recent) {
        const row = el("div", "cp-load-row");
        const button = choiceButton(`r:${item.at}`, item.title || (kind === "poll" ? "채팅 투표" : "채팅 추첨"), `${recentSummary(kind, item)} · ${agoText(item.at)}`);
        button.classList.add("cp-load-recent");
        // 지우기: 두 번 눌러 지운다(한 번 누르면 '지우기' 확인으로 바뀌고 잠시 뒤 돌아온다).
        const del = el("button", "cp-load-del");
        del.type = "button";
        del.dataset.loadDel = String(item.at);
        del.setAttribute("aria-label", `지난 설정 지우기: ${item.title || "제목 없음"}`);
        del.innerHTML = X_ICON;
        del.append(el("span", "cp-load-del-text", "지우기"));
        row.append(button, del);
        nodes.push(row);
      }
      list.replaceChildren(...nodes);
    }
    for (const button of list.querySelectorAll("[data-load-choice]")) {
      button.setAttribute("aria-pressed", String(button.dataset.loadChoice === (w.loaded || "")));
    }
  }

  // 첫 질문에서 고른 대로 폼을 채운다. 새로 만들기·이어서는 제목 질문으로, 지난 설정은 바로 마지막 질문으로.
  function applyLoad(kind, choice) {
    const w = WIZARDS[kind];
    if (choice === "new") {
      if (kind === "poll") {
        state.draft = { ...defaultDraft(), obsOnStart: state.draft.obsOnStart };
        saveDraft();
      } else {
        state.raffleDraft = defaultRaffleDraft();
        saveRaffleDraft();
      }
    } else if (choice.startsWith("r:")) {
      const item = recentList(kind).find((entry) => `r:${entry.at}` === choice);
      if (!item) return;
      const { at: _at, ...values } = item;
      if (kind === "poll") {
        state.draft = { ...defaultDraft(), ...structuredClone(values), obsOnStart: state.draft.obsOnStart };
        saveDraft();
      } else {
        state.raffleDraft = { ...defaultRaffleDraft(), ...structuredClone(values) };
        saveRaffleDraft();
      }
    } else if (choice !== "continue") {
      return;
    }
    // 폼 칸은 포커스가 폼 안(고른 버튼)에 있으면 다시 채우지 않으므로 여기서 넣는다.
    if (kind === "poll") {
      $("cpTitle").value = state.draft.title;
      $("cpCommand").value = state.draft.command;
      $("cpOptions").replaceChildren();
    } else {
      $("crTitle").value = state.raffleDraft.title;
      $("crCommand").value = state.raffleDraft.command;
      $("crCount").value = String(state.raffleDraft.winners);
    }
    w.loaded = choice === "new" ? "" : choice;
    if (choice.startsWith("r:")) {
      // 기본값과 다른 옵션을 불러왔으면 옵션 요약 줄까지 보인다.
      const draft = kind === "poll" ? state.draft : state.raffleDraft;
      w.moreOn = kind === "poll"
        ? draft.match === "contains" || draft.anonymous === true
        : JSON.stringify(RAFFLE.normalizeFilters(draft.filters)) !== JSON.stringify(RAFFLE.normalizeFilters(RAFFLE.DEFAULT_FILTERS)) || Number(draft.autoRedraw) > 0;
      w.step = "finish";
      w.reached = "finish";
    } else {
      w.moreOn = false;
      w.step = wizardAfter(kind, "load");
      w.reached = w.step;
    }
    render();
    showStep(kind);
  }

  function renderWizard(kind) {
    const w = WIZARDS[kind];
    const box = document.querySelector(`[data-wizard="${kind}"]`);
    if (!box) return;
    const order = wizardOrder(kind);
    if (!wizardActive(kind, w.step)) w.step = wizardAfter(kind, w.step);
    if (!wizardActive(kind, w.reached)) w.reached = wizardAfter(kind, w.reached);
    const reachedAt = order.indexOf(w.reached);
    box.dataset.current = w.step; // ⚠ data-step 이라 하면 질문 칸([data-step])과 겹쳐 찾기가 헷갈린다
    for (const node of box.querySelectorAll(":scope > .cp-step")) {
      const key = node.dataset.step;
      const current = key === w.step;
      const shown = wizardActive(kind, key) && order.indexOf(key) <= reachedAt;
      if (node.hidden === shown) node.hidden = !shown;
      node.classList.toggle("is-current", current);
      node.classList.toggle("is-done", shown && !current);
      const body = node.querySelector(":scope > .cp-step-body");
      if (body.hidden === current) body.hidden = !current;
      const sum = node.querySelector(":scope > .cp-step-sum");
      if (sum) {
        sum.hidden = current;
        setText(sum.querySelector(".cp-step-sum-value"), stepSummary(kind, key));
      }
    }
    // 옵션 질문을 한 번 열면 '옵션 더 정하기'는 숨긴다(정한 옵션은 요약 줄로 고친다).
    const more = box.querySelector("[data-wizard-more]");
    if (more) more.hidden = w.moreOn;
    if (wizardActive(kind, "load")) renderLoadList(kind);
    else {
      // 지난 설정을 모두 지우면 첫 질문이 빠진다 → 남은 줄도 비운다.
      const list = box.querySelector("[data-load-list]");
      if (list?.childElementCount) {
        list.replaceChildren();
        delete list.dataset.key;
      }
    }
    // 위쪽 '이전 질문'·'처음으로': 첫 질문이 아니면 보인다. 지난 설정이 있으면 처음 질문에서 불러올 수 있다고 알린다.
    const nav = box.querySelector(".cp-wizard-nav");
    if (nav) {
      nav.hidden = w.step === wizardFirst(kind);
      setText(nav.querySelector("[data-wizard-home-label]"), wizardActive(kind, "load") ? "처음으로 · 불러오기" : "처음으로");
    }
  }

  function wizardNode(kind, key) {
    return document.querySelector(`[data-wizard="${kind}"] > [data-step="${key}"]`);
  }

  function focusStep(kind) {
    const node = wizardNode(kind, WIZARDS[kind].step);
    if (!node) return;
    const target = [...node.querySelectorAll("input[type='text'], input[type='number']")].find((input) => !input.closest("[hidden]"))
      || node.querySelector('.cp-choices [aria-pressed="true"], .cp-chips [aria-pressed="true"]')
      || node.querySelector(".cp-finish-actions .is-primary")
      || node.querySelector(".cp-choices button");
    target?.focus();
  }

  function readWizardForm(kind) {
    if (kind === "poll") readForm();
    else readRaffleForm();
  }

  function nextStep(kind) {
    readWizardForm(kind);
    const w = WIZARDS[kind];
    const node = wizardNode(kind, w.step);
    const error = stepError(kind, w.step);
    const errorBox = node?.querySelector(".cp-step-error");
    if (errorBox) {
      setText(errorBox, error);
      errorBox.hidden = !error;
    }
    if (error) return;
    // 앞 질문을 고치던 중이면 가장 멀리 간 질문으로 돌아간다.
    const order = wizardOrder(kind);
    w.step = order.indexOf(w.step) < order.indexOf(w.reached) ? w.reached : wizardAfter(kind, w.step);
    if (order.indexOf(w.step) > order.indexOf(w.reached)) w.reached = w.step;
    showStep(kind);
  }

  function showStep(kind) {
    renderWizard(kind);
    focusStep(kind);
    scheduleControlFit();
    if (kind === "poll" && WIZARDS.poll.step === "obsLayout") setLayoutPreview(state.obsLayout, true);
    setStepPreview(document.querySelector(`[data-wizard="${kind}"] .cp-step.is-current [data-step-opv]`));
  }

  // ── 옵션 질문 미리보기(투표: 투표자·참여자가 많을 때 / 추첨: 연출·당첨 카드 채팅·닫은 당첨자 카드·참여자가 많을 때) ──
  // 리모컨 'OBS 결과 창' 고르기 단추 미리보기(optionPreview)와 같은 그림을 질문 안에 크게 둔다. 지금 고른 값을 보이고,
  // 다른 답에 마우스를 올리거나 포커스하면 그 값의 움직임을 처음부터 다시 튼다.
  function stepPreviewValue(field) {
    if (field === "raffleReveal") return state.raffleReveal === "instant" ? "instant" : "slot";
    if (field === "raffleList") return readRaffleList(state.raffleList);
    if (field === "raffleSeq") return ["auto", "manual"].includes(state.raffleDraft.sequential) ? state.raffleDraft.sequential : "off";
    if (field === "obsVoters") return readObsVoters(state.obsVoters);
    if (field === "cardChats") return state.obsCardChats ? "on" : "off";
    if (field === "winnerChats") return readClosedCards(state.obsWinnerChats);
    if (field === "obsList") return state.obsListMode === "scroll" ? "scroll" : "shrink";
    return "";
  }

  function setStepPreview(box, value = "") {
    if (!box) return;
    const field = box.dataset.stepOpv;
    const shown = value || stepPreviewValue(field);
    if (!OPV_CAPTIONS[field]?.[shown] || box.dataset.value === shown) return;
    box.dataset.value = shown;
    box.replaceChildren(optionPreview(field, shown), el("p", "cp-opv-cap", OPV_CAPTIONS[field][shown]));
  }

  if (VIEW !== "obs") {
    const peekStep = (event) => {
      const group = event.target.closest?.(".cp-step.is-current [data-opv-choices]");
      if (!group) return;
      const button = event.target.closest("button");
      const box = group.closest(".cp-step-body")?.querySelector("[data-step-opv]");
      const value = button && box ? button.dataset[box.dataset.stepOpv] : "";
      if (value) setStepPreview(box, value);
    };
    const restStep = (group) => setStepPreview(group.closest(".cp-step-body")?.querySelector("[data-step-opv]"));
    document.addEventListener("mouseover", peekStep);
    document.addEventListener("focusin", peekStep);
    document.addEventListener("mouseout", (event) => {
      const group = event.target.closest?.("[data-opv-choices]");
      if (group && !group.contains(event.relatedTarget)) restStep(group);
    });
    document.addEventListener("focusout", (event) => {
      const group = event.target.closest?.("[data-opv-choices]");
      if (group && !group.contains(event.relatedTarget)) restStep(group);
    });
  }

  // ── OBS 그래프 모양 미리보기(옵션 질문) ─────────────────────────────────
  // 고른 모양(마우스를 올리거나 포커스한 모양)을 예시 값으로 그리고, 바뀔 때마다 채워지는 움직임을 처음부터 다시 튼다.
  function setLayoutPreview(layout, replay = false) {
    const box = document.querySelector("[data-layout-preview]");
    if (!box || !OBS_LAYOUT_TEXT[layout]) return;
    if (box.dataset.layoutPreview === layout && !replay) return;
    box.dataset.layoutPreview = layout;
    box.classList.remove("is-play");
    void box.offsetWidth; // 움직임을 처음부터 다시
    box.classList.add("is-play");
  }

  if (VIEW !== "obs") {
    const preview = document.querySelector("[data-layout-preview]");
    preview?.querySelectorAll(".cp-lp-row, .cp-lp-strip-bar > b, .cp-lp-legend li, .cp-lp-arc").forEach((node) => {
      node.style.setProperty("--c", ENGINE.optionColor(Number(node.style.getPropertyValue("--i")) || 0));
    });
    const choices = document.querySelector("[data-layout-choices]");
    const peek = (event) => {
      const button = event.target.closest?.("[data-obs-layout]");
      if (button) setLayoutPreview(button.dataset.obsLayout);
    };
    choices?.addEventListener("mouseover", peek);
    choices?.addEventListener("focusin", peek);
    choices?.addEventListener("mouseleave", () => setLayoutPreview(state.obsLayout));
    choices?.addEventListener("focusout", (event) => {
      if (!choices.contains(event.relatedTarget)) setLayoutPreview(state.obsLayout);
    });
  }

  function gotoStep(kind, key) {
    const w = WIZARDS[kind];
    const order = wizardOrder(kind);
    if (!order.includes(key) || order.indexOf(key) > order.indexOf(w.reached) || !wizardActive(kind, key)) return;
    readWizardForm(kind);
    w.step = key;
    showStep(kind);
  }

  // '처음으로'·'시작' 요약 줄: 첫 질문이 불러오기면 처음 연 모습(불러오기 질문 하나만)으로 되돌린다.
  // ⚠ 예전에는 첫 질문으로만 옮겨 답한 질문 요약 줄이 그대로 아래에 남았다. 적은 값은 남아 '만들던 것 이어서'로 고를 수 있다.
  function goWizardHome(kind) {
    readWizardForm(kind);
    const w = WIZARDS[kind];
    const first = wizardFirst(kind);
    if (first === "load") {
      w.step = "load";
      w.reached = "load";
      w.moreOn = false;
      w.loaded = "";
      showStep(kind);
      return;
    }
    gotoStep(kind, first);
  }

  // '옵션 더 정하기': 옵션 질문을 첫 것부터 하나씩.
  function startMoreSteps(kind) {
    readWizardForm(kind);
    const w = WIZARDS[kind];
    w.moreOn = true;
    w.step = w.more.find((key) => wizardActive(kind, key)) || "finish";
    w.reached = w.step;
    showStep(kind);
  }

  // '나머지는 그대로 두기': 남은 옵션 질문은 지금 값 그대로(요약 줄로 남아 고칠 수 있다) 마지막 질문으로.
  function skipToFinish(kind) {
    readWizardForm(kind);
    const w = WIZARDS[kind];
    w.step = "finish";
    w.reached = "finish";
    showStep(kind);
  }

  if (VIEW !== "obs") {
    document.addEventListener("click", (event) => {
      const box = event.target.closest?.("[data-wizard]");
      if (!box) return;
      const kind = box.dataset.wizard;
      if (event.target.closest(".cp-step-next")) {
        nextStep(kind);
        return;
      }
      if (event.target.closest("[data-wizard-more]")) {
        startMoreSteps(kind);
        return;
      }
      if (event.target.closest("[data-wizard-prev]")) {
        const prev = wizardBefore(kind, WIZARDS[kind].step);
        if (prev) gotoStep(kind, prev);
        return;
      }
      if (event.target.closest("[data-wizard-home]") || event.target.closest('[data-step-goto="load"]')) {
        goWizardHome(kind);
        return;
      }
      if (event.target.closest(".cp-step-skip")) {
        skipToFinish(kind);
        return;
      }
      const goto = event.target.closest("[data-step-goto]");
      if (goto) {
        gotoStep(kind, goto.dataset.stepGoto);
        return;
      }
      // 고르면 답이 끝나는 질문은 바로 넘어간다(다른 클릭 처리가 값을 바꾼 뒤). '직접'처럼 더 정할 것이 있는 칩은 빼고.
      // ⚠ 그사이 다른 질문으로 옮겼으면(숨은 창은 타이머가 늦게 온다) 넘기지 않는다 — 늦게 온 타이머가 옵션 질문을 건너뛰었다.
      const from = WIZARDS[kind].step;
      const later = (run, ms) => setTimeout(() => {
        if (WIZARDS[kind].step === from) run();
      }, ms);
      const clearAll = event.target.closest(".cp-step.is-current [data-load-clear]");
      if (clearAll) {
        if (!confirmFirst(clearAll)) return;
        forgetAllRecent(kind);
        render();
        showStep(kind);
        return;
      }
      const del = event.target.closest(".cp-step.is-current [data-load-del]");
      if (del) {
        if (!del.classList.contains("is-confirm")) {
          del.classList.add("is-confirm");
          clearTimeout(del._resetTimer);
          del._resetTimer = setTimeout(() => del.classList.remove("is-confirm"), 3000);
          return;
        }
        forgetRecent(kind, Number(del.dataset.loadDel));
        render();
        showStep(kind);
        return;
      }
      const load = event.target.closest(".cp-step.is-current [data-load-choice]");
      if (load) {
        for (const button of load.closest("[data-load-list]").querySelectorAll("[data-load-choice]")) button.setAttribute("aria-pressed", String(button === load));
        later(() => applyLoad(kind, load.dataset.loadChoice), 160);
        return;
      }
      const choice = event.target.closest(".cp-step.is-current [data-auto-next] button");
      if (choice && !choice.disabled && !choice.hasAttribute("data-no-auto")) {
        later(() => nextStep(kind), 220);
        return;
      }
      const mode = event.target.closest(".cp-step.is-current [data-mode]");
      if (mode) later(() => (mode.dataset.mode === "keyword" ? nextStep(kind) : $("cpCommand").focus()), 120);
      const entry = event.target.closest(".cp-step.is-current [data-entry]");
      if (entry) later(() => (entry.dataset.entry === "chat" ? nextStep(kind) : $("crCommand").focus()), 120);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.isComposing || event.shiftKey) return;
      const box = event.target.closest?.("[data-wizard]");
      if (!box || event.target.tagName !== "INPUT" || event.target.type === "checkbox" || event.target.closest(".cp-clock")) return;
      event.preventDefault();
      const kind = box.dataset.wizard;
      // 항목: 다음 칸으로, 마지막 칸이 차 있으면 항목을 하나 더, 비어 있으면 다음 질문으로.
      const li = event.target.closest("#cpOptions li");
      if (li) {
        if (event.target.matches("[data-option-keyword]")) {
          li.querySelector("[data-option-label]")?.focus();
          return;
        }
        const next = li.nextElementSibling;
        if (next) {
          next.querySelector("input")?.focus();
          return;
        }
        if (event.target.value.trim() && !$("cpAddOption").disabled) {
          $("cpAddOption").click();
          setTimeout(() => $("cpOptions").lastElementChild?.querySelector("input")?.focus(), 30);
          return;
        }
      }
      nextStep(kind);
    });
  }

  function renderForm() {
    renderWizard("poll");
    const draft = state.draft;
    if (document.activeElement?.closest?.("#cpForm") == null) {
      $("cpTitle").value = draft.title;
      $("cpCommand").value = draft.command;
    }
    renderClock();
    for (const button of document.querySelectorAll("[data-mode]")) {
      button.setAttribute("aria-pressed", String(button.dataset.mode === draft.mode));
    }
    $("cpCommandField").hidden = draft.mode !== "number";
    for (const button of document.querySelectorAll("[data-anon]")) {
      button.setAttribute("aria-pressed", String(button.dataset.anon === (draft.anonymous ? "on" : "off")));
    }
    for (const button of document.querySelectorAll("[data-match]")) {
      button.setAttribute("aria-pressed", String(button.dataset.match === (draft.match === "contains" ? "contains" : "exact")));
    }
    // 핵심어는 굵게([글자] = 굵게). 명령어는 사람이 적은 값이라 innerHTML 대신 글자 노드로 넣는다.
    setRichText($("cpModeHelp"),
      draft.mode === "number"
        ? ["채팅에 ", [`'${draft.command || ENGINE.DEFAULT_COMMAND} 1'`], "처럼 ", ["명령어와 번호"], "를 치면 표가 됩니다. 띄어쓰기는 상관없습니다."]
        : [["항목마다 명령어"], "를 정합니다(예: !성공, !실패). ", ["띄어쓰기 차이"], "(! 실패)는 같은 것으로 봅니다."]);
    for (const button of document.querySelectorAll("[data-duration]")) {
      button.setAttribute("aria-pressed", String(String(draft.duration) === button.dataset.duration));
    }
    $("cpCustomDuration").hidden = draft.duration !== "custom";
    const list = $("cpOptions");
    const focused = document.activeElement?.closest?.("#cpOptions li");
    if (!focused || list.children.length !== draft.options.length) {
      list.replaceChildren(
        ...draft.options.map((option, index) => {
          const li = el("li", "cp-option");
          if (draft.mode === "keyword") {
            const keyword = el("input", "cp-option-keyword");
            keyword.type = "text";
            keyword.maxLength = 20;
            keyword.placeholder = `!항목${index + 1}`;
            keyword.value = option.keyword;
            keyword.dataset.optionKeyword = "";
            keyword.setAttribute("aria-label", `${index + 1}번 항목 명령어`);
            li.append(keyword);
          } else {
            li.append(el("span", "cp-option-no", String(index + 1)));
          }
          const label = el("input", "cp-option-label");
          label.type = "text";
          label.maxLength = 40;
          label.placeholder = `${index + 1}번 항목 이름`;
          label.value = option.label;
          label.dataset.optionLabel = "";
          label.setAttribute("aria-label", `${index + 1}번 항목 이름`);
          const remove = el("button", "cp-option-remove");
          remove.innerHTML = X_ICON;
          remove.type = "button";
          remove.dataset.removeOption = String(index);
          remove.setAttribute("aria-label", `${index + 1}번 항목 지우기`);
          remove.disabled = draft.options.length <= 2;
          li.append(label, remove);
          return li;
        }),
      );
    }
    $("cpOptionCount").textContent = `${draft.options.length}/${ENGINE.MAX_OPTIONS}`;
    $("cpAddOption").disabled = draft.options.length >= ENGINE.MAX_OPTIONS;
  }

  // ── '직접' 시간 조절판(재생목록 시작 시간 조절판과 같은 조작) ──────────────
  // 분은 1분, 초는 5초 단위. 누르고 있으면 계속, 열 위에서 휠, Shift 는 10배.
  // 직접 적은 값은 5초 단위로 맞추지 않고 그대로 쓴다(▲▼만 5초씩). 투표 시간(5초~60분)과
  // 추첨 '채팅 없으면 다시 뽑기' 직접(10초~10분, 만들기·결과 두 곳)이 같은 조절판을 쓴다.
  const CUSTOM_DEFAULT = 120;
  function clampCustom(seconds) {
    const value = Math.round(Number(seconds));
    return Math.min(CUSTOM_MAX, Math.max(CUSTOM_MIN, Number.isFinite(value) ? value : CUSTOM_DEFAULT));
  }

  // panel: .cp-clock 요소. get() → 지금 초, set(초) → 저장·적용(범위 안으로 맞춘 값).
  function setupClock(panel, { get, set, min, max, def }) {
    const clamp = (seconds) => {
      const value = Math.round(Number(seconds));
      return Math.min(max, Math.max(min, Number.isFinite(value) ? value : def));
    };
    let editing = null; // { output, unit, input }
    let repeat = 0;
    let rolling = 0; // 숫자 굴리기가 끝날 때까지(그동안은 글자를 덮어쓰지 않는다)
    const render = () => {
      if (editing) return; // 적는 중에는 그 칸을 덮어쓰지 않는다
      const total = clamp(get());
      if (!rolling) {
        panel.querySelector('[data-clock-part="60"]').textContent = String(Math.floor(total / 60));
        panel.querySelector('[data-clock-part="1"]').textContent = String(total % 60).padStart(2, "0");
      }
      panel.querySelectorAll('[data-clock-step="1"]').forEach((button) => (button.disabled = total >= max));
      panel.querySelectorAll('[data-clock-step="-1"]').forEach((button) => (button.disabled = total <= min));
    };
    const stopRoll = () => {
      if (!rolling) return;
      clearTimeout(rolling);
      rolling = 0;
    };
    // '직접'을 고른 순간: 분·초 숫자를 휠처럼 굴려 지금 시간에 멈춘다(휠로 바꿀 수 있다는 것을 알아보게).
    // 자리마다 0~9 띠(.cp-roll)를 다른 숫자에서 출발시켜 조금씩 늦게 멈춘다.
    const roll = () => {
      if (editing) return;
      stopRoll();
      const total = clamp(get());
      const parts = { 60: String(Math.floor(total / 60)), 1: String(total % 60).padStart(2, "0") };
      const spans = [];
      let order = 0;
      for (const [unit, text] of Object.entries(parts)) {
        const output = panel.querySelector(`[data-clock-part="${unit}"]`);
        output.replaceChildren(
          ...[...text].map((digit) => {
            const span = el("span", "cp-roll cp-clock-roll", digit);
            span.style.setProperty("--d", String((Number(digit) + 6 + order * 3) % 10));
            span.style.setProperty("--roll-delay", `${order * 90}ms`);
            order += 1;
            spans.push(span);
            return span;
          }),
        );
      }
      void panel.offsetWidth; // 출발 자리를 먼저 그린 뒤 굴린다
      requestAnimationFrame(() => {
        for (const span of spans) span.style.setProperty("--d", span.textContent);
      });
      rolling = setTimeout(() => {
        rolling = 0;
        render();
      }, 1300);
      render();
    };
    const step = (unit, direction, big) => {
      stopRoll();
      set(clamp(clamp(get()) + direction * unit * (big ? 10 : 1)));
      render();
    };
    // 숫자를 누르면 그 자리를 입력 칸으로 바꿔 바로 적는다. Enter·칸 밖 = 적용, Esc = 취소, ↑↓ = 한 칸.
    const startEdit = (output) => {
      if (editing) return;
      if (rolling) {
        stopRoll();
        render();
      }
      const unit = Number(output.dataset.clockPart);
      const total = clamp(get());
      const input = document.createElement("input");
      input.type = "text";
      input.inputMode = "numeric";
      input.className = "cp-clock-input";
      input.maxLength = 2;
      input.value = unit === 60 ? String(Math.floor(total / 60)) : String(total % 60);
      input.setAttribute("aria-label", unit === 60 ? "분 바로 적기" : "초 바로 적기");
      editing = { output, unit, input };
      output.replaceChildren(input);
      input.focus();
      input.select();
      const finish = (apply) => {
        if (editing?.input !== input) return;
        editing = null;
        if (apply) {
          const digits = Number(String(input.value).replace(/\D/g, ""));
          if (input.value.trim() !== "" && Number.isFinite(digits)) {
            const current = clamp(get());
            const minutes = unit === 60 ? digits : Math.floor(current / 60);
            const seconds = unit === 60 ? current % 60 : Math.min(59, digits);
            set(clamp(minutes * 60 + seconds));
          }
        }
        render();
      };
      input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          finish(true);
          output.focus();
        } else if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          finish(false);
          output.focus();
        } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
          event.preventDefault();
          const top = unit === 60 ? Math.floor(max / 60) : 59;
          const next = Math.min(top, Math.max(0, (Number(input.value) || 0) + (event.key === "ArrowUp" ? 1 : -1)));
          input.value = String(next);
          input.select();
        }
      });
      input.addEventListener("blur", () => finish(true));
    };
    const stopRepeat = () => {
      clearTimeout(repeat);
      repeat = 0;
    };
    panel.addEventListener("pointerdown", (event) => {
      const button = event.target.closest("[data-clock-step]");
      if (!button || button.disabled || event.button !== 0) return;
      event.preventDefault();
      const unit = Number(button.closest("[data-clock-unit]").dataset.clockUnit);
      const direction = Number(button.dataset.clockStep);
      const big = event.shiftKey;
      stopRepeat();
      step(unit, direction, big);
      // 누르고 있으면 잠깐 뒤부터 빠르게 이어 간다.
      repeat = setTimeout(function again() {
        step(unit, direction, big);
        repeat = setTimeout(again, 70);
      }, 420);
      button.setPointerCapture?.(event.pointerId);
    });
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) panel.addEventListener(type, stopRepeat);
    panel.addEventListener("click", (event) => {
      if (event.target.closest("[data-clock-reset]")) {
        stopRoll();
        set(clamp(def));
        render();
        return;
      }
      const part = event.target.closest("[data-clock-part]");
      if (part && !event.target.closest(".cp-clock-input")) startEdit(part);
    });
    panel.addEventListener("keydown", (event) => {
      const part = event.target.closest?.("[data-clock-part]");
      if (part && event.target === part && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        startEdit(part);
      }
    });
    // 키보드(Enter·Space)로 누른 것은 pointerdown 이 없다 → click 의 detail 0 으로 받는다.
    panel.addEventListener("click", (event) => {
      const button = event.target.closest("[data-clock-step]");
      if (!button || event.detail !== 0) return;
      step(Number(button.closest("[data-clock-unit]").dataset.clockUnit), Number(button.dataset.clockStep), event.shiftKey);
    });
    panel.addEventListener(
      "wheel",
      (event) => {
        const col = event.target.closest("[data-clock-unit]");
        if (!col || !event.deltaY) return;
        event.preventDefault();
        step(Number(col.dataset.clockUnit), event.deltaY < 0 ? 1 : -1, event.shiftKey);
      },
      { passive: false },
    );
    return { render, roll, isEditing: () => Boolean(editing) };
  }

  // 투표 시간 '직접'
  const pollClock = setupClock($("cpCustomDuration"), {
    get: () => state.draft.customSeconds,
    set: (seconds) => {
      state.draft.customSeconds = seconds;
      saveDraft();
    },
    min: CUSTOM_MIN,
    max: CUSTOM_MAX,
    def: CUSTOM_DEFAULT,
  });
  function renderClock() {
    state.draft.customSeconds = clampCustom(state.draft.customSeconds);
    pollClock.render();
  }

  // ── 결과 ────────────────────────────────────────────────────────────────
  function isRunning(snap) {
    return snap?.status === "running" && (!snap.endsAt || Date.now() < snap.endsAt);
  }

  function leadVotes(snap) {
    return Math.max(0, ...snap.options.map((option) => option.votes));
  }

  function optionKey(snap, option, index) {
    return snap.mode === "keyword" ? option.keyword : String(index + 1);
  }

  // ── 룰렛(마감한 투표) ───────────────────────────────────────────────────
  // 표가 있는 항목만, 표 수에 비례한 칸. 바늘은 12시. 치지직 탭이 고른 칸(pick) 안 offset 자리가 바늘에 오도록
  // 6바퀴 + α 를 ROULETTE_MS 동안 돌린다(끝 모습은 rouletteFrames). 돌린 시각(at)부터 지난 만큼 앞당겨 시작해 중간에 연 창도 같은 자리에 멈춘다.
  const rouletteTimers = new Map();
  function rouletteSlices(snap, spin) {
    const total = spin.counts.reduce((sum, n) => sum + n, 0) || 1;
    const slices = [];
    let start = 0;
    spin.counts.forEach((n, index) => {
      if (!n) return;
      const sweep = (n / total) * 360;
      slices.push({ index, start, sweep });
      start += sweep;
    });
    return slices;
  }

  // 돌림판 칸 색: 어두운 모양(어두운 테마·OBS 어두운 카드·크로마키)은 흰 글자가 읽히는 진한 색, 밝은 모양(밝은 테마·
  // OBS 밝은 카드)은 막대·파이와 같은 항목 색에 진한 글자. 둘 다 칸에 넣어 두고 CSS 가 테마에 따라 고른다.
  // 같은 차례의 색상이며 크로마키는 초록 없이.
  const ROULETTE_COLORS = ["#2f9e6e", "#3b7ddd", "#f08c00", "#e64980", "#7048e8", "#e0a800", "#e03131", "#0c8fb0", "#ae3ec9", "#6c757d"];
  const ROULETTE_CHROMA_COLORS = ["#3b7ddd", "#e03131", "#e0a800", "#7048e8", "#f76707", "#d6336c", "#495057", "#4263eb", "#ae3ec9", "#6c757d"];
  function rouletteColor(index, chroma) {
    const palette = chroma ? ROULETTE_CHROMA_COLORS : ROULETTE_COLORS;
    return palette[index % palette.length];
  }

  function setRouletteColors(node, index, chroma) {
    node.style.setProperty("--c-dark", rouletteColor(index, chroma));
    node.style.setProperty("--c-light", ENGINE.optionColor(index));
  }

  function rouletteKey(snap, index) {
    const key = snap.mode === "keyword" ? snap.options[index].keyword : String(index + 1);
    return key.length > 4 ? `${key.slice(0, 3)}…` : key;
  }

  // 모양: 테두리(작은 전구)와 칸 원판이 함께 돌고(.cp-roulette-spinner), 12시 받침·핀 바늘과 가운데 단추는 그대로다.
  // 전구가 바늘을 지날 때마다 바늘이 튕긴다(runPointerTicks). legend: OBS 는 항목별 표 수·비율 목록도 함께.
  function rouletteNode(snap, spin, chroma, rot, legend) {
    const NS = "http://www.w3.org/2000/svg";
    const svgEl = (tag, attrs) => {
      const node = document.createElementNS(NS, tag);
      for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
      return node;
    };
    const root = el("div", `cp-roulette${legend ? " has-legend" : ""}`);
    const stage = el("div", "cp-roulette-stage");
    // 받침(돌지 않음): 테두리와 같은 원 + 12시 바늘 받침. 그림자는 여기에만(도는 쪽에 두면 그림자도 같이 돈다).
    const mount = svgEl("svg", { viewBox: "-50 -50 100 100", class: "cp-roulette-mount", "aria-hidden": "true" });
    mount.append(svgEl("circle", { r: "49.5", class: "cp-roulette-rim" }), svgEl("circle", { cy: "-50", r: "9.5", class: "cp-roulette-rim" }));
    const spinner = el("div", "cp-roulette-spinner");
    const rim = svgEl("svg", { viewBox: "-50 -50 100 100", class: "cp-roulette-frame", "aria-hidden": "true" });
    rim.append(svgEl("circle", { r: "49.5", class: "cp-roulette-rim" }));
    for (let i = 0; i < 12; i += 1) {
      const deg = i * 30;
      rim.append(svgEl("circle", { cx: (45.6 * Math.sin((deg * Math.PI) / 180)).toFixed(2), cy: (-45.6 * Math.cos((deg * Math.PI) / 180)).toFixed(2), r: "1.5", class: "cp-roulette-bulb" }));
    }
    const svg = svgEl("svg", { viewBox: "-50 -50 100 100", class: "cp-roulette-wheel", "aria-hidden": "true" });
    const point = (deg, r) => [r * Math.sin((deg * Math.PI) / 180), -r * Math.cos((deg * Math.PI) / 180)];
    for (const slice of rouletteSlices(snap, spin)) {
      let shape;
      if (slice.sweep >= 359.99) {
        shape = svgEl("circle", { r: "50" });
      } else {
        const [x0, y0] = point(slice.start, 50);
        const [x1, y1] = point(slice.start + slice.sweep, 50);
        shape = svgEl("path", { d: `M0 0L${x0.toFixed(3)} ${y0.toFixed(3)}A50 50 0 ${slice.sweep > 180 ? 1 : 0} 1 ${x1.toFixed(3)} ${y1.toFixed(3)}Z` });
      }
      shape.setAttribute("class", `cp-roulette-slice${slice.index === spin.pick ? " is-pick" : ""}`);
      setRouletteColors(shape, slice.index, chroma);
      svg.append(shape);
      // 칸 이름: 가운데 단추 밖에서 테두리 쪽으로 반지름 방향. 좁은 칸은 번호만, 아주 좁으면 비운다.
      if (slice.sweep < 9) continue;
      const option = snap.options[slice.index];
      const mid = slice.start + slice.sweep / 2;
      const name = option.label.length > 6 ? `${option.label.slice(0, 5)}…` : option.label;
      const text = svgEl("text", { class: "cp-roulette-label" });
      // 멈췄을 때 왼쪽 반(6시~12시)에 오는 글자는 뒤집어 거꾸로 읽히지 않게(멈춘 각도 = 칸 가운데 + 돌린 각도).
      const radius = slice.sweep < 20 ? 40 : 33;
      text.setAttribute("transform", (((mid + rot) % 360) + 360) % 360 > 180 ? `rotate(${(mid + 90).toFixed(2)}) translate(${-radius} 0)` : `rotate(${(mid - 90).toFixed(2)}) translate(${radius} 0)`);
      text.textContent = slice.sweep < 20 ? rouletteKey(snap, slice.index) : name;
      svg.append(text);
    }
    spinner.append(rim, svg);
    const pin = svgEl("svg", { viewBox: "0 0 20 28", class: "cp-roulette-pointer", "aria-hidden": "true" });
    pin.append(svgEl("path", { d: "M10 27C6.5 20.5 1.5 15.5 1.5 10A8.5 8.5 0 0 1 18.5 10C18.5 15.5 13.5 20.5 10 27Z" }), svgEl("circle", { cx: "10", cy: "10", r: "3.2" }));
    const hub = el("span", "cp-roulette-hub");
    hub.append(el("b", "cp-roulette-hub-text", "룰렛"));
    // 받침·바늘이 테두리 위로 나오므로 판(dial)은 조금 높은 무대 아래쪽에 둔다.
    const dial = el("div", "cp-roulette-dial");
    dial.append(mount, spinner, pin, hub);
    stage.append(dial);
    const result = el("p", "cp-roulette-result");
    result.append(el("small", "", "룰렛 결과"), el("b", "cp-roulette-key"), el("strong", "cp-roulette-name"));
    root.append(stage, result);
    if (legend) {
      // 항목별 표 수·비율(돌린 때의 표 = 칸 넓이). 표 없는 항목은 흐리게, 고른 항목은 멈춘 뒤에 강조.
      const total = spin.counts.reduce((sum, n) => sum + n, 0) || 1;
      const list = el("ol", "cp-roulette-legend");
      snap.options.forEach((option, index) => {
        const n = spin.counts[index] || 0;
        const item = el("li", `${n ? "" : "is-zero"}${index === spin.pick ? " is-pick" : ""}`.trim());
        setRouletteColors(item, index, chroma);
        const name = el("span", "cp-roulette-legend-name");
        name.append(el("em", "", optionCommand(snap, option, index)), el("span", "", option.label));
        item.append(el("i"), name, el("b", "", `${n}표 · ${Math.round((n / total) * 100)}%`));
        list.append(item);
      });
      root.append(list);
    }
    return root;
  }

  // ── 바늘과 전구 ──
  // 돌림판 단위(지름 100)로 그린 모양을 그대로 계산한다. 전구는 반지름 BULB_R 위 30°마다(반지름 1.5), 바늘은 12시 받침에
  // 매달려(축 PIN_PIVOT) 끝(반지름 0.6)이 전구 고리 바깥쪽에 걸친다. 다가오는 전구가 바늘 끝을 오른쪽(도는 쪽)으로 밀고,
  // 끝이 전구 꼭대기를 넘으면 튕겨 돌아온다(감쇠 진동). 바늘 머리는 전구 고리보다 위에 있어 전구가 닿지 않는다.
  // 멈출 때의 모습(어느 창에서나 같게 — 돌린 각도와 spin 값으로만 정한다):
  //   전구 사이(그냥 멈춤) | 전구에 걸쳐 바늘이 밀린 채 멈춤 | 아슬아슬하게 넘어간 직후 멈춤 |
  //   전구가 바늘을 넘기 직전까지 밀다가 못 넘고 되돌아와 사이에 멈춤(되감기).
  //   바늘 끝이 전구 꼭대기에 올라앉은 자리(넘기 직전)·넘어가며 전구에 다시 걸린 자리에서는 멈추지 않는다.
  const BULB_GAP = 30;
  const BULB_R = 45.6;
  const PIN_PIVOT = -53.6; // 바늘 머리 가운데(축)
  const PIN_DEPTH = 7.3; // 축 ~ 바늘 끝
  const PIN_TOUCH = 1.5 + 0.6; // 전구 반지름 + 바늘 끝 반지름

  // 각도 angle 만큼 돌았을 때 12시에 가장 가까운 전구의 위치(−15 ~ 15°, 음수 = 아직 다가오는 중).
  function bulbRel(angle) {
    return (((((angle % BULB_GAP) + BULB_GAP) % BULB_GAP) + BULB_GAP / 2) % BULB_GAP) - BULB_GAP / 2;
  }

  // 전구가 rel 에 있을 때 바늘이 비켜야 하는 각도(양수 = 끝이 오른쪽으로 밀림, 음수 = 지나간 전구에 걸려 왼쪽으로).
  function pinNeed(rel) {
    const bx = BULB_R * Math.sin((rel * Math.PI) / 180);
    const by = -BULB_R * Math.cos((rel * Math.PI) / 180);
    const clear = (deg) => {
      const tx = PIN_DEPTH * Math.sin((deg * Math.PI) / 180);
      const ty = PIN_PIVOT + PIN_DEPTH * Math.cos((deg * Math.PI) / 180);
      return Math.hypot(tx - bx, ty - by) >= PIN_TOUCH ? tx : null;
    };
    if (clear(0) !== null) return 0;
    for (let deg = 0.25; deg <= 60; deg += 0.25) {
      const tx = clear(deg);
      if (tx === null) continue;
      if (tx >= bx) return deg; // 전구 오른쪽에서 밀리는 중
      break; // 끝이 전구 꼭대기를 넘었다 → 왼쪽으로 비켜야 한다
    }
    for (let deg = -0.25; deg >= -60; deg -= 0.25) {
      if (clear(deg) !== null) return deg;
    }
    return 0;
  }

  // 넘기 직전 가장 많이 밀린 자리(전구 위치)와 그때 각도. 한 번만 잰다.
  const PIN_RELEASE = (() => {
    let last = { rel: 0, deg: 0 };
    for (let rel = -6; rel <= 12; rel += 0.05) {
      const deg = pinNeed(rel);
      if (deg < 0 || (last.deg > 0 && deg === 0)) return last;
      if (deg > 0) last = { rel, deg };
    }
    return last;
  })();

  // 멈춰 있어도 되는 자리인지: 전구에 걸린 채라면 전구가 아직 바늘 왼쪽에 있을 때(막 닿아 조금 밀린 때)만 된다.
  // 전구가 바늘 바로 아래(12시 ±1°)부터 넘기 직전까지와, 지나간 전구에 걸린 자리는 안 된다.
  // ⚠ 처음에는 넘기 직전만 막아, 전구가 바늘 바로 아래(전구 위치 −0.1°, 바늘 14° 밀림)에 멈추기도 했다(헤드리스 실측).
  function pinRestOk(rel) {
    const need = pinNeed(rel);
    if (need < 0) return false;
    return !(need > 0 && rel > -1);
  }

  // 멈출 자리(target, 칸 안 각도)가 안 되는 자리면 칸 안에서 가장 가까운 된 자리로 옮긴다(칸 끝 0.3°는 남긴다).
  function settleTarget(target, slice, rotOf) {
    if (pinRestOk(bulbRel(rotOf(target)))) return target;
    const edge = Math.min(0.3, slice.sweep * 0.1);
    const lo = slice.start + edge;
    const hi = slice.start + slice.sweep - edge;
    for (let step = 0.25; step <= 12; step += 0.25) {
      for (const value of [target - step, target + step]) {
        if (value >= lo && value <= hi && pinRestOk(bulbRel(rotOf(value)))) return value;
      }
    }
    return target;
  }

  // 돌리는 움직임(키프레임). 6바퀴 남짓을 ROULETTE_MS 동안 — 앞에서 빨리 돌고 느려지는 꼬리를 길게.
  //   보통: 한 번에 멈출 자리까지.
  //   되감기(rollback): 다음 전구에 닿기 직전(전구 위치 −4.5 ~ −2.6°)에 멈출 자리면, 남은 힘으로 조금 더 가서 전구가 바늘을
  //     반쯤 밀다가(밀림 ≈ 넘는 각도의 절반) 바늘에 밀려 살짝 되돌아온다. ⚠ 처음에는 멀리(최대 17°) 되돌아와 힘도 없는데
  //     억지로 튕기는 듯 보였다.
  //   아슬아슬(squeak): 막 넘어간 직후(넘는 자리 + 0 ~ 3°)에 멈출 자리면, 넘기 직전에 거의 멈췄다가 아주 천천히 넘는다.
  const ROULETTE_EASE = "cubic-bezier(0.1, 0.62, 0.05, 1)";
  function rouletteFrames(rot, spin) {
    const at = (deg) => ({ transform: `rotate(${deg.toFixed(2)}deg)` });
    const rel = bulbRel(rot);
    if (rel >= -4.5 && rel <= -2.6) {
      // 반쯤 밀린 자리까지(밀림이 넘는 각도의 절반이 되는 전구 위치)
      let half = -2.5;
      while (half < PIN_RELEASE.rel && pinNeed(half) < PIN_RELEASE.deg * 0.5) half += 0.05;
      return {
        kind: "rollback",
        frames: [
          { ...at(0), easing: ROULETTE_EASE },
          { ...at(rot + (half - rel)), offset: 0.9, easing: "cubic-bezier(0.3, 0, 0.3, 1)" },
          at(rot),
        ],
      };
    }
    if (rel > PIN_RELEASE.rel && rel < PIN_RELEASE.rel + 3) {
      const before = rot - (rel - (PIN_RELEASE.rel - 0.5));
      const over = rot - (rel - (PIN_RELEASE.rel + 0.12));
      return {
        kind: "squeak",
        frames: [
          { ...at(0), easing: ROULETTE_EASE },
          { ...at(before), offset: 0.8, easing: "cubic-bezier(0.4, 0, 0.75, 0.6)" },
          { ...at(over), offset: 0.93, easing: "cubic-bezier(0.3, 0.3, 0.3, 1)" },
          at(rot),
        ],
      };
    }
    return { kind: "plain", frames: [{ ...at(0), easing: ROULETTE_EASE }, at(rot)] };
  }

  function setPinAngle(pin, deg) {
    pin.style.transform = `translateX(-50%) rotate(${deg.toFixed(2)}deg)`;
  }

  // 도는 동안 바늘을 그린다(rAF). 화면 각도는 도는 요소의 계산된 회전으로 읽는다(창이 가려지면 rAF 도 멈추므로
  // 다시 그릴 때 이어 건다). 다 돈 뒤에도 튕김이 잦아들 때까지 그리고, 마지막은 멈춘 자리의 밀린 각도로 둔다.
  function runPointerTicks(node) {
    if (node._ticking) return;
    const spinner = node.querySelector(".cp-roulette-spinner");
    const pin = node.querySelector(".cp-roulette-pointer");
    if (!spinner || !pin) return;
    const finalRot = parseFloat(spinner.style.getPropertyValue("--rot")) || 0;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setPinAngle(pin, -pinNeed(bulbRel(finalRot)));
      return;
    }
    node._ticking = true;
    let lastDeg = null;
    let acc = 0;
    let releaseAt = -1e9;
    const step = (now) => {
      const spinning = spinner.getAnimations().some((anim) => anim.playState === "running");
      if (!node.isConnected || (!spinning && now - releaseAt > 700)) {
        node._ticking = false;
        setPinAngle(pin, -pinNeed(bulbRel(finalRot)));
        return;
      }
      const matrix = new DOMMatrixReadOnly(getComputedStyle(spinner).transform);
      const deg = ((Math.atan2(matrix.b, matrix.a) * 180) / Math.PI + 360) % 360;
      const shift = (value) => value - PIN_RELEASE.rel; // 넘는 자리를 칸 경계로
      if (lastDeg === null) acc = deg;
      else {
        const delta = ((deg - lastDeg + 540) % 360) - 180;
        const before = Math.floor(shift(acc) / BULB_GAP);
        acc += delta;
        // 앞으로 돌며 전구가 넘는 자리를 지났다 → 밀려 있던 바늘이 풀려 튕긴다(한 프레임에 여러 개를 지나도 한 번).
        if (delta > 0 && Math.floor(shift(acc) / BULB_GAP) > before) {
          releaseAt = now;
          node._kicks = (node._kicks || 0) + 1;
        }
      }
      lastDeg = deg;
      // 오른쪽으로 밀림(양수) | 튕김(감쇠 진동) | 지나간 전구에 걸려 왼쪽. 화면 회전은 반대 부호.
      const dt = now - releaseAt;
      const spring = PIN_RELEASE.deg * Math.exp(-dt / 110) * Math.cos(dt / 45);
      const need = pinNeed(bulbRel(acc));
      const right = need > 0 ? Math.max(need, spring) : need < 0 ? Math.min(need, spring) : spring;
      setPinAngle(pin, -right);
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // 룰렛 꽃가루: 돌림판 가운데에서 위로 터져 흩날린다(추첨 꽃가루와 같은 색, 크로마키에서도 초록 없음).
  // 창 전체 위 캔버스 한 장에 3초 동안(누르기는 막지 않는다). 도는 것을 본 뒤에만 부르므로 CONFETTI_COLORS 는 정해져 있다.
  function launchConfetti(origin, colors) {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const rect = origin.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const canvas = document.createElement("canvas");
    canvas.className = "cp-confetti";
    canvas.setAttribute("aria-hidden", "true");
    const W = window.innerWidth;
    const H = window.innerHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    document.body.append(canvas);
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      canvas.remove();
      return;
    }
    ctx.scale(dpr, dpr);
    const scale = Math.max(0.6, Math.min(1.6, rect.width / 360));
    const ox = rect.left + rect.width / 2;
    const oy = rect.top + rect.height * 0.42;
    const pieces = Array.from({ length: 150 }, (_, i) => {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.25;
      const speed = (5 + Math.random() * 10) * scale;
      return {
        x: ox + (Math.random() - 0.5) * rect.width * 0.2,
        y: oy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2 * scale,
        w: (5 + Math.random() * 6) * scale,
        h: (3 + Math.random() * 4) * scale,
        r: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 0.35,
        flip: Math.random() * Math.PI * 2,
        color: colors[i % colors.length],
        round: i % 5 === 0,
      };
    });
    const LIFE = 3200;
    const t0 = performance.now();
    let last = t0;
    const frame = (now) => {
      const age = now - t0;
      const step = Math.min(3, (now - last) / 16.7);
      last = now;
      ctx.clearRect(0, 0, W, H);
      ctx.globalAlpha = age > LIFE - 700 ? Math.max(0, (LIFE - age) / 700) : 1;
      for (const p of pieces) {
        p.vx *= 0.985 ** step;
        p.vy = p.vy * 0.985 ** step + 0.28 * scale * step;
        p.x += p.vx * step;
        p.y += p.vy * step;
        p.r += p.vr * step;
        p.flip += 0.18 * step;
        if (p.y > H + 20) continue;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.r);
        ctx.scale(1, Math.cos(p.flip));
        ctx.fillStyle = p.color;
        if (p.round) {
          ctx.beginPath();
          ctx.arc(0, 0, p.h * 0.6, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        }
        ctx.restore();
      }
      if (age < LIFE) requestAnimationFrame(frame);
      else canvas.remove();
    };
    requestAnimationFrame(frame);
  }

  // host 안에 이 룰렛(id)을 그리고, 돌고 있으면 남은 만큼 돌린 뒤 결과를 띄운다.
  // 도는 움직임은 Web Animations 로 걸고, 그릴 때마다 돌린 시각(at)부터 지난 만큼으로 다시 맞추며, 멈추면 지운다.
  // ⚠ 예전 CSS animation 은 숨겼다 보이거나(리모컨 투표↔추첨 탭) 떼었다 다시 붙이면(OBS 배경을 바꿨다 되돌리면
  //   보관한 카드를 다시 붙인다) 처음부터 다시 돌았다. 또 창이 가려져 있으면 애니메이션 시계가 멈춰(헤드리스 실측: 6초 뒤에도
  //   6ms) 다시 보일 때 그제야 돌았다.
  // 결과가 튀어나오는 움직임·꽃가루도 이 창에서 도는 것을 본 때 한 번만(is-reveal) — 다시 붙여도 되풀이하지 않는다.
  function renderRoulette(host, snap, chroma, legend = false) {
    const spin = snap?.roulette;
    if (!spin) {
      if (host.childElementCount) host.replaceChildren();
      host.dataset.rid = "";
      return false;
    }
    // ⚠ spin.id 는 룰렛을 닫으면 다시 1부터라 돌린 시각(at)까지 넣는다. 빼면 막대에서 돌리고 닫은 뒤 띠에서 다시 돌리고
    //   막대로 돌아왔을 때, 보관해 둔 막대 카드의 예전 돌림판(같은 id)이 그대로 남았다.
    const rid = `${snap.id}:${spin.id}:${spin.at}:${chroma ? 1 : 0}:${legend ? 1 : 0}`;
    const elapsed = Date.now() - spin.at;
    const done = elapsed >= ENGINE.ROULETTE_MS;
    if (host.dataset.rid !== rid) {
      host.dataset.rid = rid;
      const pick = rouletteSlices(snap, spin).find((slice) => slice.index === spin.pick);
      const rotOf = (value) => 360 * 6 - value;
      const target = pick ? settleTarget(pick.start + pick.sweep * spin.offset, pick, rotOf) : 0;
      const rot = rotOf(target);
      const node = rouletteNode(snap, spin, chroma, rot, legend);
      host.replaceChildren(node);
      const wheel = node.querySelector(".cp-roulette-spinner");
      wheel.style.setProperty("--rot", `${rot.toFixed(2)}deg`);
      wheel.style.transform = `rotate(${rot.toFixed(2)}deg)`;
      if (!done && typeof wheel.animate === "function") {
        const plan = rouletteFrames(rot, spin);
        node.dataset.ending = plan.kind;
        const frames = plan.frames;
        const anim = wheel.animate(frames, { duration: ENGINE.ROULETTE_MS });
        anim.currentTime = Math.max(0, elapsed);
        node.dataset.spun = "1";
      }
      const option = snap.options[spin.pick];
      setText(node.querySelector(".cp-roulette-key"), snap.mode === "keyword" ? option.keyword : `${snap.command} ${spin.pick + 1}`);
      setText(node.querySelector(".cp-roulette-name"), option.label);
      if (done) setPinAngle(node.querySelector(".cp-roulette-pointer"), -pinNeed(bulbRel(rot)));
      node.style.setProperty("--pick-dark", rouletteColor(spin.pick, chroma));
      node.style.setProperty("--pick-light", ENGINE.optionColor(spin.pick));
    }
    const node = host.firstElementChild;
    const wheel = node.querySelector(".cp-roulette-spinner");
    for (const anim of wheel.getAnimations?.() || []) {
      if (done) anim.cancel(); // 끝 자리는 style.transform 에 있다
      else anim.currentTime = Math.max(0, elapsed);
    }
    if (done && !node.classList.contains("is-done")) {
      node.classList.add("is-done");
      const hubText = node.querySelector(".cp-roulette-hub-text");
      setText(hubText, rouletteKey(snap, spin.pick));
      hubText.dataset.len = String(Math.min(4, rouletteKey(snap, spin.pick).length));
      // 이 창에서 도는 것을 봤고 방금 멈췄을 때만(늦게 연 창·숨은 탭은 결과만 조용히).
      if (node.dataset.spun === "1" && elapsed - ENGINE.ROULETTE_MS < 3000 && host.getClientRects().length) {
        node.classList.add("is-reveal");
        setTimeout(() => node.classList.remove("is-reveal"), 3000);
        const pick = getComputedStyle(node).getPropertyValue("--pick").trim() || rouletteColor(spin.pick, chroma);
        launchConfetti(node.querySelector(".cp-roulette-stage"), [pick, ...CONFETTI_COLORS]);
      }
    }
    if (!done) runPointerTicks(node);
    if (!done && !rouletteTimers.has(host)) {
      rouletteTimers.set(host, setTimeout(() => {
        rouletteTimers.delete(host);
        render();
      }, ENGINE.ROULETTE_MS - elapsed + 30));
    }
    return true;
  }

  // OBS 에 보이는 '칠 말': 번호 방식은 명령어 + 번호(!투표 1), 키워드 방식은 그 키워드.
  function optionCommand(snap, option, index) {
    return snap.mode === "keyword" ? option.keyword : `${snap.command} ${index + 1}`;
  }

  // OBS 투표 방법: 칠 명령어(번호 방식은 명령어, 키워드 방식은 키워드마다)를 추첨처럼 노란 강조 칩으로.
  function setPollHow(node, snap) {
    if (!node) return;
    const parts = snap.mode === "keyword"
      ? ["채팅에 ", ...snap.options.flatMap((option, index) => (index ? [" ", [option.keyword]] : [[option.keyword]]))]
      : ["채팅에 ", [snap.command], " 번호"];
    if (snap.match === "contains") parts.push(" 포함");
    // 익명 투표는 '·' 대신 추첨 조건처럼 칩으로.
    if (snap.anonymous) parts.push({ chip: "익명 투표" });
    const key = JSON.stringify(parts);
    if (node.dataset.key === key) return;
    node.dataset.key = key;
    node.replaceChildren(...parts.map((part) => {
      if (Array.isArray(part)) return el("strong", "cr-obs-cmd", part[0]);
      if (part?.chip) return el("span", "cr-obs-chip is-note cp-obs-how-chip", part.chip);
      return document.createTextNode(part);
    }));
  }

  function howText(snap) {
    const how = snap.mode === "keyword" ? snap.options.map((option) => option.keyword).join(" / ") : `${snap.command} 번호`;
    return `${how}${snap.match === "contains" ? " 포함" : ""}`;
  }

  // parts: 글자 또는 [굵게 할 글자]. 같은 내용이면 다시 만들지 않는다.
  function setRichText(node, parts) {
    const key = JSON.stringify(parts);
    if (node.dataset.richKey === key) return;
    node.dataset.richKey = key;
    node.replaceChildren(...parts.map((part) => (Array.isArray(part) ? el("strong", "", part[0]) : document.createTextNode(part))));
  }

  const setText = (node, text) => {
    if (node && node.textContent !== text) node.textContent = text;
  };

  // ── 숫자 굴리기(OBS): 글자 속 숫자 자리마다 0~9 띠를 굴려 바뀐 숫자로 옮긴다 ──────────────
  // 글자(textContent)는 그대로 두고(투명하게) 띠는 ::before 로 그려, 읽기·복사·시험이 같다. 숫자 자리 수나 다른
  // 글자가 바뀌면 새로 그리고 0에서부터 굴린다(처음 그릴 때는 굴리지 않는다).
  function setRolling(node, text) {
    if (!node) return;
    const value = String(text);
    const prev = node.dataset.roll;
    if (prev === value) return;
    node.dataset.roll = value;
    const isDigit = (c) => c >= "0" && c <= "9";
    const chars = [...value];
    const before = prev === undefined ? null : [...prev];
    const same = before && before.length === chars.length && before.every((c, i) => (isDigit(c) ? isDigit(chars[i]) : c === chars[i]));
    if (same && node.childNodes.length === chars.length) {
      chars.forEach((c, i) => {
        if (!isDigit(c)) return;
        const digit = node.childNodes[i];
        if (digit.textContent === c) return;
        digit.textContent = c;
        digit.style.setProperty("--d", c);
      });
      return;
    }
    const digits = [];
    node.replaceChildren(
      ...chars.map((c) => {
        if (!isDigit(c)) return document.createTextNode(c);
        const digit = document.createElement("span");
        digit.className = "cp-roll";
        digit.textContent = c;
        digit.style.setProperty("--d", before ? "0" : c);
        digits.push([digit, c]);
        return digit;
      }),
    );
    if (before && digits.length) {
      void node.offsetWidth; // 0 자리를 먼저 그리게 한 뒤 목표 숫자로 굴린다
      for (const [digit, c] of digits) digit.style.setProperty("--d", c);
    }
  }

  function setWidth(node, percent) {
    const width = `${percent}%`;
    if (node.style.width !== width) node.style.width = width;
  }

  // 남은 시간 글자에 색 단계(초록·주황·빨강)와 10초 이하 흔들림을 입힌다.
  function applyTimer(node, snap) {
    const timer = ENGINE.timerState(snap);
    setText(node, timer.text);
    node.dataset.tone = timer.tone;
    node.classList.toggle("is-shake", timer.shake);
    return timer;
  }

  // 배지 + 이름. 투명 닉네임은 조작 창에서만 실제 이름(+'투명'), OBS 에서는 늘 번호 별칭.
  // 투명 닉네임도 실제 닉네임 그대로, 투명인지 알 수 있는 표시(글자·모양·말풍선)를 붙이지 않는다(2026-12-03 사용자 결정).
  function voterNode(tag, voter, { allowReal }) {
    const real = !voter.transparent || allowReal;
    const item = el(tag, real ? "" : "is-transparent");
    for (const url of voter.badges || []) {
      const img = el("img", "cp-badge");
      img.src = url;
      img.alt = "";
      img.width = img.height = 16;
      img.loading = "lazy";
      img.referrerPolicy = "no-referrer";
      img.addEventListener("error", () => img.remove(), { once: true });
      item.append(img);
    }
    item.append(el("span", "", real ? voter.name : voter.alias));
    return item;
  }

  // 막대는 투표마다 한 번 만들고, 그 뒤로는 글자·폭만 바꾼다(폭이 부드럽게 바뀐다).
  function renderResult() {
    const snap = state.snapshot;
    const timer = applyTimer($("cpTime"), snap);
    $("cpDot").classList.toggle("is-live", timer.running);
    setText($("cpResultTitle"), snap.title);
    setText($("cpTotal"), `참여 ${snap.total}명 · 채팅 ${snap.chatCount}개 확인`);
    setText($("cpHow"), `${howText(snap)} · 마지막 표로${snap.anonymous ? " · 익명" : ""}`);
    const bars = $("cpBars");
    const key = `${snap.id}:${snap.options.length}`;
    if (bars.dataset.key !== key) {
      bars.dataset.key = key;
      bars.replaceChildren(
        ...snap.options.map((_, index) => {
          const row = el("div", "cp-bar");
          row.style.setProperty("--poll-color", ENGINE.optionColor(index));
          const track = el("span", "cp-bar-track");
          track.append(el("span", "cp-bar-fill"));
          row.append(el("span", "cp-bar-key"), el("span", "cp-bar-label"), el("span", "cp-bar-num"), track);
          return row;
        }),
      );
      state.openVoters.clear(); // 새 투표는 투표자 목록을 접은 채로
    }
    const lead = leadVotes(snap);
    const hide = state.hideControl;
    bars.classList.toggle("is-hidden-results", hide);
    // 끝나면 가장 많이 받은 항목(같으면 모두)을 따로 표시한다(OBS 의 1등 강조와 같이).
    bars.classList.toggle("is-ended", !timer.running);
    [...bars.children].forEach((row, index) => {
      const option = snap.options[index];
      row.classList.toggle("is-lead", !hide && Boolean(option.votes) && option.votes === lead);
      setText(row.querySelector(".cp-bar-key"), optionKey(snap, option, index));
      setText(row.querySelector(".cp-bar-label"), option.label);
      setText(row.querySelector(".cp-bar-num"), hide ? "?명 · ?%" : `${option.votes}표 · ${option.percent}%`);
      setWidth(row.querySelector(".cp-bar-fill"), hide ? 0 : option.percent);
    });
    $("cpRunningActions").hidden = !timer.running;
    // '제한 없음' 투표는 연장하면 그때부터 마감이 생겨 끝나 버리므로 연장 버튼을 숨긴다('지금 종료'만).
    for (const button of $("cpRunningActions").querySelectorAll("[data-extend]")) button.hidden = !snap.endsAt;
    $("cpEndedActions").hidden = timer.running;
    // 룰렛: 마감했고 표가 있으면 '룰렛 돌리기'. 돌린 뒤에는 돌림판과 '다시 돌리기'·'룰렛 닫기'(돌는 동안은 잠금).
    const spinning = Boolean(snap.roulette && Date.now() - snap.roulette.at < ENGINE.ROULETTE_MS);
    $("cpRoulette").hidden = timer.running || !snap.total || Boolean(snap.roulette);
    $("cpRouletteBox").hidden = timer.running || !snap.roulette;
    renderRoulette($("cpRouletteHost"), timer.running ? null : snap, false);
    $("cpRouletteAgain").disabled = spinning;
    $("cpRouletteClose").disabled = spinning; // 도는 동안에는 닫지 않는다(멈춘 뒤에)
    // 결과를 가리면 투표자 목록도 가린다(보이기는 renderControl 이 정한다).
    if (!hide) {
      renderVoters(snap);
      renderSpotlight(snap);
    }
  }

  // 항목별 투표자: 기본은 접힘. 펼침 상태는 기억하고(다시 그려도 그대로), 목록만 바꾼다.
  // ⚠ 예전에는 다시 그릴 때마다 펼쳐진 새 요소로 갈아 끼워, 접어도 곧바로 다시 펼쳐졌다(실기기).
  function renderVoters(snap) {
    const box = $("cpVoters");
    const key = `${snap.id}:${snap.options.length}`;
    if (box.dataset.key !== key) {
      box.dataset.key = key;
      box.replaceChildren(
        ...snap.options.map((_, index) => {
          const group = el("details", "cp-voter-group");
          group.dataset.index = String(index);
          group.style.setProperty("--poll-color", ENGINE.optionColor(index));
          group.append(el("summary"), el("ul"));
          group.addEventListener("toggle", () => {
            if (group.open) state.openVoters.add(index);
            else state.openVoters.delete(index);
            if (group.open) fillVoterList(group, state.snapshot.options[index]);
          });
          return group;
        }),
      );
    }
    const allOpen = snap.options.length > 0 && snap.options.every((_, index) => state.openVoters.has(index));
    setText($("cpVotersToggleAll"), allOpen ? "모두 접기" : "모두 펼치기");
    $("cpVotersToggleAll").setAttribute("aria-pressed", String(allOpen));
    [...box.children].forEach((group, index) => {
      const option = snap.options[index];
      const open = state.openVoters.has(index);
      if (group.open !== open) group.open = open;
      setText(group.querySelector("summary"), `${optionKey(snap, option, index)} ${option.label} · ${option.votes}명`);
      // 접힌 목록은 그리지 않는다(표가 몰릴 때 보이지 않는 이름 수백 개를 계속 다시 만들지 않게).
      if (open) fillVoterList(group, option);
    });
  }

  // 투표자 채팅 보기(조작 창): 고른 투표자마다 카드(항목·닉네임·채팅). 목록에서 닉네임을 누르거나 '항목마다 무작위'로 고른다.
  function renderSpotlight(snap) {
    // 무작위로 고를 항목: 모든 항목 · 항목 하나(직접 그린 펼침 메뉴).
    const select = $("cpSpotOption");
    const optionSig = `${snap.id}#${snap.options.map((option, index) => optionKey(snap, option, index) + option.label).join("|")}`;
    if (select.dataset.sig !== optionSig) {
      select.dataset.sig = optionSig;
      const choices = [{ value: "-1", key: "", label: "모든 항목", color: "" }].concat(
        snap.options.map((option, index) => ({ value: String(index), key: optionKey(snap, option, index), label: option.label, color: ENGINE.optionColor(index) })),
      );
      select.querySelector(".cp-select-list").replaceChildren(
        ...choices.map((choice) => {
          const item = el("li", "cp-select-item");
          item.setAttribute("role", "option");
          item.dataset.value = choice.value;
          if (choice.color) item.style.setProperty("--poll-color", choice.color);
          if (choice.key) item.append(el("b", "", choice.key));
          item.append(el("span", "", choice.label));
          return item;
        }),
      );
      if (!selectValues(select).every((value) => value < snap.options.length)) select.dataset.value = "-1";
    }
    // 투표한 사람이 없는 항목은 고를 수 없다(고른 것도 뺀다).
    for (const item of select.querySelectorAll(".cp-select-item")) {
      const index = Number(item.dataset.value);
      if (index < 0) continue;
      const empty = !(snap.options[index]?.votes > 0);
      if (item.getAttribute("aria-disabled") !== String(empty)) {
        item.setAttribute("aria-disabled", String(empty));
        item.title = empty ? "투표한 사람이 없습니다" : "";
      }
    }
    const usable = selectValues(select).filter((index) => snap.options[index]?.votes > 0);
    if (usable.length !== selectValues(select).length) select.dataset.value = usable.length ? usable.join(",") : "-1";
    syncSelect(select);
    const people = snap.spotlight || [];
    $("cpSpotClear").hidden = !people.length;
    const box = $("cpSpotlight");
    const sig = `${state.showTransparent}#${people.map((p) => `${p.vid}:${p.option}:${p.chats.length}`).join("|")}`;
    if (box.dataset.sig === sig) return;
    box.dataset.sig = sig;
    box.replaceChildren(
      ...people.map((person) => {
        const item = el("article", "cr-winner cp-spot-card");
        item.style.setProperty("--poll-color", person.option >= 0 ? ENGINE.optionColor(person.option) : "#adb5bd");
        const head = el("div", "cr-winner-head");
        const option = person.option >= 0 ? snap.options[person.option] : null;
        const chip = el("span", "cp-spot-option");
        if (option) chip.append(el("b", "", optionKey(snap, option, person.option)), el("span", "", option.label));
        else chip.append(el("span", "", "표 없음"));
        head.append(chip);
        const who = voterNode("span", person, { allowReal: state.showTransparent });
        who.classList.add("cr-winner-name");
        const remove = el("button", "cp-spot-remove");
        remove.type = "button";
        remove.innerHTML = X_ICON;
        remove.dataset.spotRemove = String(person.vid);
        remove.setAttribute("aria-label", "채팅 보기 닫기");
        head.append(who, remove);
        const chats = el("ul", "cr-winner-chats");
        if (person.chats.length) {
          for (const chat of person.chats) {
            const line = el("li");
            const text = el("span");
            text.append(...chatNodes(chat.msg, chat.emojis));
            line.append(el("time", "", clockText(chat.time)), text);
            chats.append(line);
          }
        } else chats.append(el("li", "is-empty", "아직 채팅이 없습니다"));
        item.append(head, chats);
        return item;
      }),
    );
    for (const list of box.querySelectorAll(".cr-winner-chats")) list.scrollTop = list.scrollHeight;
  }

  // 고른 항목 번호들(여러 개 고르는 메뉴는 "0,2" 꼴, -1 = 모든 항목 → 빈 배열).
  function selectValues(select) {
    return String(select.dataset.value || "-1").split(",").map(Number).filter((value) => Number.isInteger(value) && value >= 0);
  }

  // 직접 그린 펼침 메뉴: 고른 값(data-value)을 단추 글자·목록 표시에 맞춘다.
  // 여러 개 고르기(data-multiple): 둘 이상이면 '항목 2개: 1·3'.
  function syncSelect(select) {
    const value = select.dataset.value;
    const values = select.hasAttribute("data-multiple") ? selectValues(select) : null;
    for (const item of select.querySelectorAll(".cp-select-item")) {
      const on = values ? (values.length ? values.includes(Number(item.dataset.value)) : item.dataset.value === "-1") : item.dataset.value === value;
      item.setAttribute("aria-selected", String(on));
    }
    const textOf = (item) => [...item.children].map((node) => node.textContent).join(" ");
    let label = "모든 항목";
    if (values && values.length > 1) {
      const keys = values.map((index) => select.querySelector(`.cp-select-item[data-value="${index}"] b`)?.textContent || String(index + 1));
      label = `항목 ${values.length}개: ${keys.join("·")}`;
    } else {
      const chosen = select.querySelector(`.cp-select-item[data-value="${values ? (values[0] ?? -1) : value}"]`);
      if (chosen) label = textOf(chosen);
    }
    setText(select.querySelector(".cp-select-label"), label);
  }

  function openSelect(select, open) {
    const list = select.querySelector(".cp-select-list");
    list.hidden = !open;
    select.querySelector(".cp-select-button").setAttribute("aria-expanded", String(open));
    select.classList.toggle("is-open", open);
    if (open) (list.querySelector('[aria-selected="true"]') || list.firstElementChild)?.scrollIntoView({ block: "nearest" });
  }

  document.addEventListener("click", (event) => {
    const select = event.target.closest?.(".cp-select");
    for (const other of document.querySelectorAll(".cp-select.is-open")) if (other !== select) openSelect(other, false);
    if (!select) return;
    const item = event.target.closest(".cp-select-item");
    if (item) {
      if (item.getAttribute("aria-disabled") === "true") return;
      // 여러 개 고르기: 항목은 켜고 끄며 메뉴를 열어 둔다. '모든 항목'은 고른 것을 비우고 닫는다.
      if (select.hasAttribute("data-multiple") && item.dataset.value !== "-1") {
        const values = new Set(selectValues(select));
        const index = Number(item.dataset.value);
        if (values.has(index)) values.delete(index);
        else values.add(index);
        select.dataset.value = values.size ? [...values].sort((a, b) => a - b).join(",") : "-1";
        syncSelect(select);
        return;
      }
      select.dataset.value = item.dataset.value;
      syncSelect(select);
      openSelect(select, false);
      select.querySelector(".cp-select-button").focus();
      return;
    }
    if (event.target.closest(".cp-select-button")) openSelect(select, select.querySelector(".cp-select-list").hidden);
  });

  document.addEventListener("keydown", (event) => {
    const select = event.target.closest?.(".cp-select");
    if (!select) return;
    const items = [...select.querySelectorAll('.cp-select-item:not([aria-disabled="true"])')];
    const at = items.findIndex((item) => item.dataset.value === select.dataset.value);
    if (event.key === "Escape") {
      openSelect(select, false);
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const next = items[Math.max(0, Math.min(items.length - 1, at + (event.key === "ArrowDown" ? 1 : -1)))];
      if (next) {
        select.dataset.value = next.dataset.value;
        syncSelect(select);
      }
    }
  });

  function spotSet() {
    return new Set((state.snapshot?.spotlight || []).map((person) => person.vid));
  }

  function fillVoterList(group, option) {
    const list = group.querySelector("ul");
    const spot = spotSet();
    // 닉네임을 누르면 그 사람 채팅을 보인다(한 번 더 누르면 닫음).
    const items = option.voters.map((voter) => {
      const item = voterNode("li", voter, { allowReal: state.showTransparent });
      if (voter.vid) {
        item.dataset.vid = String(voter.vid);
        item.classList.toggle("is-spot", spot.has(voter.vid));
        item.title = spot.has(voter.vid) ? "채팅 보기 닫기" : "이 사람 채팅 보기";
      }
      return item;
    });
    if (option.votes > option.voters.length) items.push(el("li", "is-more", `외 ${option.votes - option.voters.length}명`));
    list.replaceChildren(...items);
  }

  // ── 추첨: 만들기 폼 ─────────────────────────────────────────────────────
  function readRaffleForm() {
    const draft = state.raffleDraft;
    draft.title = $("crTitle").value;
    draft.command = $("crCommand").value;
    draft.winners = RAFFLE.clampWinners($("crCount").value);
    saveRaffleDraft();
  }

  function raffleDefinition() {
    const draft = state.raffleDraft;
    return {
      title: draft.title,
      entry: draft.entry,
      command: draft.command,
      winners: draft.winners,
      durationSec: Number(draft.duration) || 0,
      filters: { ...draft.filters },
      autoRedrawSec: Number(draft.autoRedraw) || 0,
      sequential: draft.sequential || "off",
      redrawSkipEarly: draft.redrawSkipEarly === true,
    };
  }

  // 칩 말풍선('채팅봇 포함'은 봇 목록을 그때그때 넣는다).
  const FILTER_HELP = {
    excludeDrawn: "이미 뽑힌 사람 제외\n이번 추첨의 '더 뽑기'에서 앞서 뽑힌 사람을 뺍니다. 끄면 앞서 뽑힌 사람도 다시 뽑힐 수 있습니다('다시 뽑기'로 뺀 사람은 늘 빠짐).",
    excludePrevious: "이전 추첨 당첨자 제외\n이 치지직 탭에서 앞서 한 추첨의 당첨자를 뺍니다.\n- 탭을 닫거나 브라우저를 종료하면 기억이 초기화되어 적용되지 않습니다(새로고침은 유지).",
  };

  // 구독 개월 조건 글자(구독자만일 때). 상관없음이면 '구독자만'.
  const SUB_MONTH_MODES = [["any", "상관없음"], ["min", "이상"], ["max", "이하"], ["exact", "정확히"]];
  function subMonthText(filters) {
    const f = RAFFLE.normalizeFilters(filters);
    if (f.subMonthMode === "min") return `구독 ${f.subMonths}개월 이상`;
    if (f.subMonthMode === "max") return `구독 ${f.subMonths}개월 이하`;
    if (f.subMonthMode === "exact") return `구독 정확히 ${f.subMonths}개월`;
    return "구독자만";
  }

  // '구독자만' 아래 한 줄: 구독 개월 [상관없음 | 이상 | 이하 | 정확히] [− N개월 +]. 구독자만을 켰을 때만 보인다.
  function buildSubMonthRow(container) {
    const where = container.dataset.raffleFilters;
    const row = el("div", "cr-submonth");
    row.append(el("span", "cr-submonth-label", "구독 개월"));
    const chips = el("div", "cp-chips");
    chips.setAttribute("role", "group");
    chips.setAttribute("aria-label", "구독 개월 조건");
    for (const [mode, label] of SUB_MONTH_MODES) {
      const chip = el("button", "", label);
      chip.type = "button";
      chip.dataset.subMode = mode;
      chips.append(chip);
    }
    const stepper = el("div", "cp-stepper cr-sub-stepper");
    stepper.setAttribute("role", "group");
    stepper.setAttribute("aria-label", "구독 개월 수");
    const stepButton = (delta, label, path) => {
      const button = el("button");
      button.type = "button";
      button.dataset.subStep = String(delta);
      button.setAttribute("aria-label", label);
      button.title = label;
      button.innerHTML = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="${path}"/></svg>`;
      return button;
    };
    const value = el("label", "cp-stepper-value");
    const input = el("input", "cr-sub-input");
    input.type = "number";
    input.min = "1";
    input.max = String(RAFFLE.SUB_MONTHS_MAX);
    input.id = `crSubMonths-${where}`;
    input.setAttribute("aria-label", "구독 개월 수");
    value.append(input, el("span", "", "개월"));
    stepper.append(stepButton(-1, "한 달 줄이기", "M6 12h12"), value, stepButton(1, "한 달 늘리기", "M6 12h12M12 6v12"));
    row.append(chips, stepper);
    return row;
  }

  // 추첨 대상 칩(누르면 켜고 끔). 처음 한 번 만들고 그 뒤로는 눌림만 맞춘다.
  async function applySubMonths(where, patch) {
    state.raffleDraft.filters = RAFFLE.normalizeFilters({ ...state.raffleDraft.filters, ...patch });
    saveRaffleDraft();
    if (where === "result") accept(await send({ type: "chatPoll:cmd", cmd: "raffleFilters", filters: patch }));
    render();
  }

  function renderFilterBoxes(container, filters) {
    if (!container.childElementCount) {
      for (const row of RAFFLE_FILTER_ROWS) {
        const group = el("div", "cp-chips");
        for (const [key, label] of row) {
          const chip = el("button", "", label);
          chip.type = "button";
          chip.dataset.filter = key;
          if (FILTER_HELP[key]) chip.dataset.help = FILTER_HELP[key];
          group.append(chip);
        }
        container.append(group);
      }
      container.append(buildSubMonthRow(container));
    }
    for (const chip of container.querySelectorAll("[data-filter]")) {
      const on = String(filters?.[chip.dataset.filter] === true);
      if (chip.getAttribute("aria-pressed") !== on) chip.setAttribute("aria-pressed", on);
    }
    const f = RAFFLE.normalizeFilters(filters);
    const subRow = container.querySelector(".cr-submonth");
    if (subRow.hidden === f.subscribersOnly) subRow.hidden = !f.subscribersOnly;
    for (const chip of subRow.querySelectorAll("[data-sub-mode]")) {
      const on = String(chip.dataset.subMode === f.subMonthMode);
      if (chip.getAttribute("aria-pressed") !== on) chip.setAttribute("aria-pressed", on);
    }
    const stepper = subRow.querySelector(".cr-sub-stepper");
    if (stepper.hidden === (f.subMonthMode !== "any")) stepper.hidden = f.subMonthMode === "any";
    const input = subRow.querySelector(".cr-sub-input");
    if (document.activeElement !== input && input.value !== String(f.subMonths)) input.value = String(f.subMonths);
    // '채팅봇 포함' 말풍선: 채팅봇으로 보는 닉네임(설정 › 채팅의 봇 목록)과 이번 참여자 중 봇.
    const botChip = container.querySelector('[data-filter="bots"]');
    if (botChip) {
      const list = state.bots.length ? state.bots.join(", ") : "(목록이 비어 있음)";
      const found = container.dataset.raffleFilters === "result" && state.raffle
        ? state.raffle.entrants.filter((item) => item.x).map((item) => item.n)
        : [];
      const help = `채팅봇으로 보는 닉네임(설정 › 채팅의 봇 목록, 투명 닉네임은 비교하지 않음):\n${list}${container.dataset.raffleFilters === "result" ? `\n\n이번 참여자 중 채팅봇: ${found.length ? found.join(", ") : "없음"}` : ""}`;
      if (botChip.dataset.help !== help) botChip.dataset.help = help;
    }
  }

  // ── 추첨 대상 예시(만들기 '누구를 추첨 대상으로 할까요?') ───────────────────
  // 예시 참여자 8명을 엔진 판정(eligibleIds)에 그대로 넣어, 대상이면 '추첨 대상' 칸, 아니면 '빠짐' 칸에 둔다.
  // 칩을 바꿔 칸을 옮겨 가는 사람은 원래 자리에서 미끄러져 간다(FLIP). 이름은 지어낸 역할 이름이다.
  // 배지: 방장·매니저는 치지직 배지 그림, 구독자는 치즈 플래터 아이콘(예시 표시), 채팅봇·당첨자는 선 아이콘.
  const FP_BADGES = {
    streamer: '<img src="https://ssl.pstatic.net/static/nng/glive/icon/streamer.png" alt="">',
    manager: '<img src="https://ssl.pstatic.net/static/nng/glive/icon/manager.png" alt="">',
    sub: '<img src="icons/icon-32.png" alt="">',
    bot: lucide('<path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2"/><path d="M9 13v2"/>'),
    won: lucide('<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>'),
    previous: lucide('<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>'),
  };
  const FP_PEOPLE = [
    { id: "streamer", name: "스트리머", badge: "streamer", person: { role: "streamer" } },
    { id: "manager", name: "매니저", badge: "manager", person: { role: "manager" } },
    { id: "bot", name: "채팅봇", badge: "bot", person: { bot: true } },
    { id: "sub1", name: "구독 3개월", badge: "sub", person: { subscribed: true, subMonths: 3 } },
    { id: "sub2", name: "구독 14개월", badge: "sub", person: { subscribed: true, subMonths: 14 } },
    { id: "viewer", name: "시청자", badge: "", person: {} },
    { id: "won", name: "이번 당첨자", badge: "won", person: {} },
    { id: "previous", name: "지난 당첨자", badge: "previous", person: {} },
  ];

  function renderFilterPreview(filters) {
    const box = document.querySelector("[data-filter-preview]");
    if (!box) return;
    const lists = { in: box.querySelector('[data-fp-list="in"]'), out: box.querySelector('[data-fp-list="out"]') };
    if (!box.dataset.ready) {
      box.dataset.ready = "1";
      for (const item of FP_PEOPLE) {
        const chip = el("span", "cr-fp-person");
        chip.dataset.fpId = item.id;
        chip.dataset.fpBadge = item.badge || "none";
        if (item.badge) {
          const badge = el("i", "cr-fp-badge");
          badge.innerHTML = FP_BADGES[item.badge]; // 위 고정 그림만(사람이 적은 값 아님)
          chip.append(badge);
        }
        chip.append(el("span", "", item.name));
        lists.in.append(chip);
      }
    }
    const raffle = {
      def: { filters: RAFFLE.normalizeFilters(filters) },
      removed: new Set(),
      winners: [{ uid: "won" }],
      entrants: new Map(FP_PEOPLE.map((item) => [item.id, { role: "", bot: false, subscribed: false, subMonths: 0, ...item.person }])),
    };
    const eligible = new Set(RAFFLE.eligibleIds(raffle, new Set(["previous"])));
    const chips = [...box.querySelectorAll(".cr-fp-person")];
    const placeOf = (chip) => (chip.parentElement === lists.in ? "in" : "out");
    if (chips.every((chip) => placeOf(chip) === (eligible.has(chip.dataset.fpId) ? "in" : "out")) && box.dataset.counted) return;
    // 보이는 동안 바뀐 것만 움직인다(숨은 질문에서 값이 바뀌면 — 지난 설정 불러오기 등 — 제자리에). 질문은 render 없이
    // 열리기도 해서 '전에 보였는지' 기록 대신 지금 칩에 크기가 있는지로 본다.
    const animate = box.getClientRects().length > 0 && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    const before = new Map(chips.map((chip) => [chip, chip.getBoundingClientRect()]));
    const moved = new Set();
    for (const item of FP_PEOPLE) {
      const chip = box.querySelector(`[data-fp-id="${item.id}"]`);
      const where = eligible.has(item.id) ? "in" : "out";
      if (placeOf(chip) !== where) moved.add(chip);
      lists[where].append(chip); // 늘 같은 차례로
    }
    setText(box.querySelector('[data-fp-count="in"]'), `${lists.in.childElementCount}명`);
    setText(box.querySelector('[data-fp-count="out"]'), `${lists.out.childElementCount}명`);
    box.dataset.counted = "1";
    if (!animate) return;
    for (const chip of chips) {
      const from = before.get(chip);
      const to = chip.getBoundingClientRect();
      const dx = from.left - to.left;
      const dy = from.top - to.top;
      if (!dx && !dy) continue;
      const frames = moved.has(chip)
        ? [{ transform: `translate(${dx}px, ${dy}px) scale(1.08)`, zIndex: 1 }, { transform: "translate(0, 0) scale(1)", zIndex: 1 }]
        : [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "translate(0, 0)" }];
      chip.animate(frames, { duration: moved.has(chip) ? 520 : 360, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
    }
    for (const chip of moved) chip.animate([{ boxShadow: "0 0 0 4px rgb(0 199 60 / 35%)" }, { boxShadow: "0 0 0 0 transparent" }], { duration: 900, delay: 300 });
  }

  function renderRaffleForm() {
    renderWizard("raffle");
    const draft = state.raffleDraft;
    const active = document.activeElement;
    if (active !== $("crTitle")) $("crTitle").value = draft.title;
    if (active !== $("crCommand")) $("crCommand").value = draft.command;
    if (active !== $("crCount")) $("crCount").value = String(draft.winners);
    for (const button of document.querySelectorAll("[data-entry]")) {
      button.setAttribute("aria-pressed", String(button.dataset.entry === draft.entry));
    }
    $("crCommandField").hidden = draft.entry !== "command";
    setRichText($("crEntryHelp"),
      draft.entry === "command"
        ? ["모집 중에 ", [`'${draft.command || RAFFLE.DEFAULT_COMMAND}'`], "로 시작하는 채팅을 치면 참여합니다(뒤에 다른 말이 붙어도 됨). ", ["여러 번 쳐도 한 번"], "만 셉니다."]
        : ["모집 중에 ", ["아무 채팅이라도 친 사람"], "이 모두 참여합니다. ", ["여러 번 쳐도 한 번"], "만 셉니다."]);
    for (const button of document.querySelectorAll("[data-raffle-duration]")) {
      button.setAttribute("aria-pressed", String(String(draft.duration) === button.dataset.raffleDuration));
    }
    renderFilterBoxes(document.querySelector('[data-raffle-filters="form"]'), draft.filters);
    renderFilterPreview(draft.filters);
    setAutoRedrawChips("form", Number(draft.autoRedraw) || 0);
    setSeqChips("form", draft.sequential, Number(draft.autoRedraw) > 0);
    $("crOpenObsOnStart").checked = state.draft.obsOnStart !== false;
  }

  // '직접': 30초·1분·3분이 아닌 시간이거나, 직접을 골라 둔 채 그 시간이면. 직접이면 초 조절 묶음을 보인다.
  function setAutoRedrawChips(where, seconds) {
    const draft = state.raffleDraft;
    const custom = seconds > 0 && (!RAFFLE.AUTO_REDRAW_CHOICES.includes(seconds) || (draft.autoRedrawCustomOn && seconds === draft.autoRedrawCustom));
    for (const chip of document.querySelectorAll(`[data-auto-redraw-group="${where}"] [data-auto-redraw]`)) {
      const on = String(chip.dataset.autoRedraw === "custom" ? custom : !custom && Number(chip.dataset.autoRedraw) === seconds);
      if (chip.getAttribute("aria-pressed") !== on) chip.setAttribute("aria-pressed", on);
    }
    // '직접'이면 투표 시간 '직접'과 같은 분·초 조절판을 보인다.
    const box = document.querySelector(`[data-redraw-clock="${where}"]`);
    if (box) {
      box.hidden = !custom;
      // 결과 화면은 이 추첨의 시간을 보인다(다른 '직접' 시간으로 시작한 추첨이면 그 값으로 맞춘다).
      if (custom && where === "result" && seconds !== draft.autoRedrawCustom) draft.autoRedrawCustom = seconds;
      if (custom) redrawClocks[where]?.render();
    }
  }

  // '채팅 없으면 다시 뽑기' 직접: 분·초 조절판(10초~10분, 5초 단위로 맞춘다). 바꾸면 바로 적용한다.
  const redrawClocks = {};
  for (const where of ["form", "result"]) {
    const panel = document.querySelector(`[data-redraw-clock="${where}"]`);
    if (!panel) continue;
    redrawClocks[where] = setupClock(panel, {
      get: () => state.raffleDraft.autoRedrawCustom || 45,
      set: (seconds) => void applyAutoRedraw(where, RAFFLE.normalizeAutoRedraw(seconds) || RAFFLE.AUTO_REDRAW_MIN, true),
      min: RAFFLE.AUTO_REDRAW_MIN,
      max: RAFFLE.AUTO_REDRAW_MAX,
      def: 45,
    });
  }

  // 한 명씩 확인하며 뽑기 칩: '채팅 없으면 다시 뽑기'가 꺼져 있으면 잠그고 안내를 보인다.
  function setSeqChips(where, mode, enabled) {
    for (const chip of document.querySelectorAll(`[data-raffle-seq-group="${where}"] [data-raffle-seq]`)) {
      const on = String(chip.dataset.raffleSeq === (enabled ? mode : "off"));
      if (chip.getAttribute("aria-pressed") !== on) chip.setAttribute("aria-pressed", on);
      chip.disabled = !enabled && chip.dataset.raffleSeq !== "off";
    }
    const note = document.querySelector(`[data-seq-note="${where}"]`);
    if (note) note.hidden = enabled;
  }

  // 한 명씩 뽑는 중이면 남은 수와 지금 상태, '다음 한 명 뽑기'·'남은 뽑기 그만'.
  function renderSeqStatus(snap) {
    const seq = snap.seq || {};
    const show = Boolean(seq.active && seq.remaining > 0);
    $("crSeqStatus").hidden = !show;
    if (!show) return;
    const now = seq.confirmed
      ? seq.mode === "auto" ? "확정 — 곧 다음 한 명을 뽑습니다" : "확정 — '다음 한 명 뽑기'를 누르세요"
      : "지금 당첨자의 채팅을 기다리는 중";
    setRichText($("crSeqText"), ["한 명씩 뽑는 중 · 남은 ", [`${seq.remaining}명`], ` · ${now}`]);
    $("crSeqNext").classList.toggle("is-primary", seq.mode === "manual" && seq.confirmed);
  }

  // 자동 다시 뽑기 시간을 정한다: 다음 추첨 기본값으로 기억하고, 결과 화면이면 이 추첨에 바로 적용한다.
  async function applyAutoRedraw(where, seconds, custom) {
    const draft = state.raffleDraft;
    draft.autoRedraw = seconds;
    draft.autoRedrawCustomOn = custom;
    if (custom) draft.autoRedrawCustom = seconds;
    saveRaffleDraft();
    if (where === "result") accept(await send({ type: "chatPoll:cmd", cmd: "raffleAutoRedraw", seconds }));
    render();
  }

  // '켜기 전 당첨자': 당첨자가 있을 때만 보인다(켜기 전에 미리 고를 수도, 켠 뒤에 바꿀 수도 있다).
  function renderRedrawEarly(snap) {
    const box = document.querySelector("[data-redraw-early]");
    if (!box) return;
    box.hidden = !snap.winners.length;
    for (const chip of box.querySelectorAll("[data-redraw-early-skip]")) {
      chip.setAttribute("aria-pressed", String((chip.dataset.redrawEarlySkip === "1") === (snap.redrawSkipEarly === true)));
    }
    const count = snap.autoRedrawSec > 0 ? snap.earlyWaiting || 0 : 0;
    const note = box.querySelector("[data-redraw-early-count]");
    setText(note, count ? `켜기 전에 뽑혀 채팅이 없는 당첨자 ${count}명` : "");
    note.hidden = !count;
  }

  // ── 두 열일 때 돌림판·당첨자를 오른쪽 열 맨 위로 ─────────────────────────
  // 두 열(760~1179px)이면 왼쪽 열 결과 상자 아래에 있던 돌림판·당첨자가 기본 창 높이에서 화면 밖으로 밀려
  // 보이지 않았다. 보일 때는 오른쪽 열 맨 위('보기 설정' 위)로 옮긴다. 세 열은 CSS 가 가운데 열에 놓으므로
  // (왼쪽 열을 display: contents 로 풀어 칸마다 놓는다) 제자리로 되돌리고, 한 열도 제자리에 둔다.
  const FEATURED_IDS = ["cpRouletteBox", "crWinnersSection"];
  const featuredHome = new Map();
  const twoColumnQuery = window.matchMedia("(min-width: 760px) and (max-width: 1179.98px)");

  function placeFeatured() {
    if (VIEW !== "control") return;
    const side = document.querySelector(".cp-columns > .cp-col:last-child");
    if (!side) return;
    const two = twoColumnQuery.matches;
    let anchor = side.firstElementChild;
    for (const id of FEATURED_IDS) {
      const node = $(id);
      if (!node) continue;
      if (!featuredHome.has(id)) featuredHome.set(id, { parent: node.parentElement, next: node.nextElementSibling });
      // 결과 상자를 숨기면(다른 탭) 돌림판도 숨는다: 제자리에서는 CSS 형제 선택자가 맡던 일이다.
      const shown = !node.hidden && (id !== "cpRouletteBox" || !$("cpResult").hidden);
      // 옮겨도 돌던 돌림판(WAAPI)은 그대로 돈다(실측: 문서 안에서 옮기면 getAnimations 가 남는다).
      if (two && shown) {
        if (node.parentElement !== side || node !== anchor) side.insertBefore(node, anchor);
        anchor = node.nextElementSibling;
      } else if (node.parentElement === side) {
        const home = featuredHome.get(id);
        home.parent.insertBefore(node, home.next);
      }
    }
  }

  if (VIEW === "control") twoColumnQuery.addEventListener("change", placeFeatured);

  // 자동 다시 뽑기를 기다리는 당첨자의 남은 초(기다리지 않으면 -1).
  // 기다리기는 OBS 에 카드가 다 뜬 뒤(waitFrom)부터 센다. 그 전(슬롯이 도는 동안)에는 정한 시간 그대로 보인다.
  function redrawLeft(snap, winner) {
    if (!snap.autoRedrawSec || winner.chats.length || winner.autoStopped || winner.waitOff) return -1;
    const from = winner.waitFrom ?? winner.at;
    const now = winner.pausedAt || Date.now(); // 멈췄으면 멈춘 때의 남은 시간
    return Math.max(0, Math.min(snap.autoRedrawSec, Math.ceil((from + snap.autoRedrawSec * 1000 - now) / 1000)));
  }

  function waitText(left) {
    return `채팅 기다리는 중 ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  }

  // 기다리는 시간 글자는 다시 그리지 않고 글자만 바꾼다(매초 카드를 새로 만들면 채팅 목록 스크롤이 튄다).
  function waitNode(snap, winner, className) {
    const left = redrawLeft(snap, winner);
    if (left < 0) return winner.autoStopped ? el("span", `${className} is-stopped`, "다시 뽑을 사람이 없어 그대로 둠") : null;
    if (winner.pausedAt) return el("span", `${className} is-paused`, `${waitText(left)} · 멈춤`);
    const node = el("span", className, waitText(left));
    node.dataset.waitFrom = String(winner.waitFrom ?? winner.at);
    node.dataset.waitSec = String(snap.autoRedrawSec);
    return node;
  }

  function tickWaits(root = document) {
    let due = false;
    for (const node of root.querySelectorAll("[data-wait-from]")) {
      const sec = Number(node.dataset.waitSec) || 0;
      const from = Number(node.dataset.waitFrom) || 0;
      const left = Math.max(0, Math.min(sec, Math.ceil((from + sec * 1000 - Date.now()) / 1000)));
      setText(node, waitText(left));
      if (left === 0) due = true;
    }
    return due;
  }

  // ── 추첨: 모집·뽑기·당첨자 ─────────────────────────────────────────────
  function isCollecting(snap) {
    return snap?.status === "open" && (!snap.endsAt || Date.now() < snap.endsAt);
  }

  function applyRaffleTimer(node, snap) {
    const timer = RAFFLE.timerState(snap);
    setText(node, timer.text);
    node.dataset.tone = timer.tone;
    node.classList.toggle("is-shake", timer.shake);
    return timer;
  }

  const EXCLUDE_LABELS = { streamer: "스트리머", manager: "매니저", bot: "채팅봇", notSub: "구독 안 함", subMonths: "구독 개월 조건", removed: "다시 뽑기로 뺌", previous: "이전 추첨 당첨", won: "당첨" };

  function renderRaffleResult() {
    const snap = state.raffle;
    const timer = applyRaffleTimer($("crTime"), snap);
    $("crDot").classList.toggle("is-live", timer.running);
    setText($("crResultTitle"), snap.title);
    setRichText($("crTotal"), ["참여 ", [`${snap.total}명`], " · 추첨 대상 ", [`${snap.eligible}명`]]);
    setText($("crHow"), snap.entry === "chat" ? "모집 중 채팅한 사람 모두" : `채팅에 ${snap.command}`);
    const excludedParts = Object.entries(snap.excluded || {}).filter(([key, count]) => count > 0 && key !== "won");
    setRichText($("crExcluded"), excludedParts.length
      ? ["추첨 대상에서 빠짐: ", ...excludedParts.flatMap(([key, count], i) => [i ? " · " : "", `${EXCLUDE_LABELS[key]} `, [String(count)]])]
      : []);
    $("crExcluded").hidden = !excludedParts.length;
    renderFilterBoxes(document.querySelector('[data-raffle-filters="result"]'), snap.filters);
    setAutoRedrawChips("result", snap.autoRedrawSec || 0);
    setSeqChips("result", snap.seq?.mode || "off", snap.autoRedrawSec > 0);
    renderRedrawEarly(snap);
    renderSeqStatus(snap);
    $("crOpenActions").hidden = !timer.running;
    for (const button of $("crOpenActions").querySelectorAll("[data-raffle-extend]")) button.hidden = !snap.endsAt;
    if (state.drawCountFor !== snap.id) {
      state.drawCountFor = snap.id;
      state.drawWanted = snap.winnersWanted || 1;
    }
    // 뽑을 인원은 추첨 대상 수를 넘지 않게(대상이 없으면 1). 고른 수는 기억해 두어, 모집 초반 대상이 적을 때
    // 줄어 보였다가 참여자가 늘면 다시 고른 수로 돌아온다.
    const maxDraw = Math.max(1, Math.min(RAFFLE.MAX_WINNERS, snap.eligible));
    $("crDrawCount").max = String(maxDraw);
    const shown = String(Math.min(state.drawWanted, maxDraw));
    if (document.activeElement !== $("crDrawCount") && $("crDrawCount").value !== shown) $("crDrawCount").value = shown;
    // 한 명씩 확인하며 뽑기면 단추에 '(한 명씩)'을 붙인다(두 명 이상 뽑을 때).
    const oneByOne = snap.seq?.active && Number($("crDrawCount").value) > 1;
    // 모집 중에도 뽑을 수 있다(모집은 계속된다 — 마감은 '모집 마감'으로).
    setText($("crDraw"), `${snap.winners.length ? "더 뽑기" : "뽑기"}${oneByOne ? " (한 명씩)" : ""}`);
    // 모집 중이면 '마감하고 뽑기'(주)와 '뽑기'(모집은 계속) 둘 다 보인다.
    $("crDrawClose").hidden = !timer.running;
    $("crDraw").classList.toggle("is-primary", !timer.running);
    $("crDrawClose").disabled = !snap.eligible;
    setText($("crDrawClose"), `마감하고 ${snap.winners.length ? "더 뽑기" : "뽑기"}${oneByOne ? " (한 명씩)" : ""}`);
    $("crDraw").disabled = !snap.eligible;
    document.querySelector(".cr-end-row").hidden = timer.running;
    // 추가 모집 시간 고르기는 마감했을 때만(모집이 다시 시작되면 접는다)
    if (timer.running) {
      $("crReopenRow").hidden = true;
      $("crReopen").setAttribute("aria-expanded", "false");
    }
    renderWinners(snap);
    renderEntrants(snap);
  }

  function clockText(ms) {
    const d = new Date(ms);
    return [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, "0")).join(":");
  }

  // 채팅 한 줄: {:이름:} 이모티콘은 그림으로(주소는 commentBlock.js 가 치지직 이미지 주소만 넘긴다).
  function chatNodes(msg, emojis) {
    const out = [];
    const re = /\{:([^:{}\s]{1,40}):\}/g;
    let last = 0;
    let match;
    while ((match = re.exec(msg))) {
      const url = emojis?.[match[1]];
      if (!url) continue;
      if (match.index > last) out.push(document.createTextNode(msg.slice(last, match.index)));
      const img = el("img", "cr-emoji");
      img.src = url;
      img.alt = match[0];
      img.loading = "lazy";
      img.referrerPolicy = "no-referrer";
      out.push(img);
      last = re.lastIndex;
    }
    if (last < msg.length) out.push(document.createTextNode(msg.slice(last)));
    return out;
  }

  // ── 당첨자 복사: "추첨 제목" 다음 줄부터 "1. 닉네임" / "- 닉네임" / "· 닉네임" / "(직접 정한 표시) 닉네임" ──
  // 투명 닉네임도 실제 닉네임으로 복사한다(조작 창·OBS 창과 같이 늘 실제 닉네임).
  function saveCopy() {
    try {
      localStorage.setItem(COPY_KEY, JSON.stringify(state.copy));
    } catch {}
  }

  function copyText(snap) {
    const custom = state.copy.custom.trim() || "-";
    const mark = (index) =>
      state.copy.marker === "number" ? `${index + 1}.` : state.copy.marker === "dash" ? "-" : state.copy.marker === "dot" ? "·" : custom;
    const lines = snap.winners.map((winner, index) => `${mark(index)} ${winner.name}`);
    return [snap.title, ...lines].join("\n");
  }

  let copyDoneTimer = 0;
  async function copyWinners() {
    const snap = state.raffle;
    if (!snap?.winners.length) return;
    const text = copyText(snap);
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      // 창에 포커스가 없으면 clipboard API 가 거절할 수 있다 → 숨긴 글상자로 한 번 더.
      const area = el("textarea");
      area.value = text;
      area.style.cssText = "position:fixed;opacity:0;left:-9999px";
      document.body.append(area);
      area.select();
      try {
        ok = document.execCommand("copy");
      } catch {}
      area.remove();
    }
    setText($("crCopyDone"), ok ? "복사했습니다" : "복사하지 못했습니다");
    $("crCopyDone").hidden = false;
    clearTimeout(copyDoneTimer);
    copyDoneTimer = setTimeout(() => {
      $("crCopyDone").hidden = true;
    }, 2000);
    window.__cheeseChatPollPage.lastCopy = text;
  }

  function winnerKey(winner) {
    return `${winner.name}:${winner.at}`;
  }

  function renderWinners(snap) {
    const section = $("crWinnersSection");
    section.hidden = !snap.winners.length;
    // 채팅 모두 접기/펼치기: 하나라도 펼쳐져 있으면 '모두 접기'.
    const anyOpen = snap.winners.some((winner) => !state.closedWinnerChats.has(winnerKey(winner)));
    setText($("crWinnersToggle"), anyOpen ? "채팅 모두 접기" : "채팅 모두 펼치기");
    const box = $("crWinners");
    const anyCard = snap.winners.some((winner) => winner.card);
    setText($("crCardsToggle"), anyCard ? "OBS 카드 모두 닫기" : "OBS 카드 모두 띄우기");
    // 기다리는 시간(autoRedrawSec)도 넣는다: 빼면 3분 → 1분처럼 켠 채로 시간만 바꿀 때 남은 시간이 예전 값 그대로였다.
    const sig = `${state.showTransparent}#${snap.autoRedrawSec}#${[...state.closedWinnerChats].join(",")}#${snap.winners.map((w) => `${w.name}:${w.at}:${w.chats.length}:${w.card}:${redrawLeft(snap, w) >= 0}:${w.waitFrom}:${w.autoStopped}:${w.pausedAt}:${w.waitOff}`).join("|")}`;
    if (box.dataset.sig === sig) return;
    box.dataset.sig = sig;
    box.replaceChildren(
      ...snap.winners.map((winner, index) => {
        const item = el("article", `cr-winner${winner.fresh ? " is-fresh" : ""}`);
        const head = el("div", "cr-winner-head");
        const no = el("span", "cr-winner-no", String(index + 1));
        const who = voterNode("span", winner, { allowReal: state.showTransparent });
        who.classList.add("cr-winner-name");
        const key = winnerKey(winner);
        const open = !state.closedWinnerChats.has(key);
        const fold = el("button", "cr-winner-fold", `채팅 ${winner.chats.length}`);
        fold.type = "button";
        fold.dataset.winnerFold = key;
        fold.setAttribute("aria-expanded", String(open));
        const cardButton = el("button", "cr-winner-card", winner.card ? "OBS 카드 닫기" : "OBS 카드 띄우기");
        cardButton.type = "button";
        cardButton.dataset.winnerCard = String(index);
        cardButton.dataset.open = winner.card ? "1" : "";
        const redo = el("button", "cp-text-button", "다시 뽑기");
        redo.type = "button";
        redo.dataset.redraw = String(index);
        head.append(no, who, fold, cardButton, redo);
        // 닉네임 아래 줄: 당첨 시각 · 채팅 기다리는 시간
        const meta = el("div", "cr-winner-meta");
        meta.append(el("small", "", `${clockText(winner.at)} 당첨`));
        // 구독 개월은 리모컨에만(OBS·채팅창 카드에는 보이지 않는다).
        if (winner.subMonths > 0) meta.append(el("small", "cr-winner-sub", `구독 ${winner.subMonths}개월`));
        const wait = waitNode(snap, winner, "cr-winner-wait");
        if (wait) meta.append(wait);
        // 기다리는 중이면: 타이머 멈추기(이어서) · 타이머 지우기 · 당첨자 제외(아이콘, 말풍선으로 설명).
        if (redrawLeft(snap, winner) >= 0) {
          const tools = el("span", "cr-wait-tools");
          const make = (icon, help, attrs) => {
            const button = el("button", "cr-wait-tool");
            button.type = "button";
            button.innerHTML = icon;
            button.dataset.help = help;
            button.setAttribute("aria-label", help.split("\n")[0]);
            Object.assign(button.dataset, attrs);
            return button;
          };
          tools.append(
            winner.pausedAt
              ? make(ICONS.play, "타이머 이어서\n멈춘 곳부터 다시 셉니다.", { waitAction: "resume", waitIndex: String(index) })
              : make(ICONS.pause, "타이머 멈추기\n남은 시간을 멈춥니다(그동안 다시 뽑지 않음).", { waitAction: "pause", waitIndex: String(index) }),
            make(ICONS.timerOff, "타이머 지우기\n이 당첨자는 채팅이 없어도 자동으로 다시 뽑지 않습니다.", { waitAction: "clear", waitIndex: String(index) }),
            make(ICONS.userX, "당첨자 제외\n다시 뽑지 않고 당첨자에서 뺍니다(이번 추첨에서 다시 뽑히지 않음).", { removeWinner: String(index) }),
          );
          meta.append(tools);
        }
        item.append(head, meta);
        if (open) {
          const chats = el("ul", "cr-winner-chats");
          if (winner.chats.length) {
            for (const chat of winner.chats) {
              const line = el("li");
              const text = el("span");
              text.append(...chatNodes(chat.msg, chat.emojis));
              line.append(el("time", "", clockText(chat.time)), text);
              chats.append(line);
            }
          } else {
            chats.append(el("li", "is-empty", "아직 채팅이 없습니다"));
          }
          item.append(chats);
        }
        return item;
      }),
    );
    // 새 채팅이 오면 각 목록을 맨 아래(최근)로.
    for (const list of box.querySelectorAll(".cr-winner-chats")) list.scrollTop = list.scrollHeight;
  }

  const ROLE_TAGS = { streamer: "스트리머", manager: "매니저" };

  // 줄인 참여자 모양을 화면용으로 편다.
  function expandEntrant(snap, item) {
    return {
      name: item.n,
      alias: item.a || "",
      transparent: Boolean(item.t),
      badges: (item.b || []).map((index) => snap.badges?.[index]).filter(Boolean),
      role: item.r || "",
      bot: Boolean(item.x),
      subscribed: Boolean(item.s),
      subMonths: item.m || 0,
      out: item.o || "",
      won: Boolean(item.w),
    };
  }

  // 참여자 목록(참여 순서). 천 명이 넘을 수 있어 새로 들어온 사람만 붙이고, 빠진 이유·당첨 표시는 속성만 바꾼다.
  function syncEntrantList(list, snap, makeItem) {
    const key = `${snap.id}#${state.showTransparent}#${state.obsTransparent}`;
    if (list.dataset.key !== key) {
      list.dataset.key = key;
      list.replaceChildren();
    }
    const items = snap.entrants;
    for (let i = list.childElementCount; i < items.length; i += 1) list.append(makeItem(expandEntrant(snap, items[i])));
    const nodes = list.children;
    for (let i = 0; i < items.length && i < nodes.length; i += 1) {
      const out = items[i].o || "";
      const node = nodes[i];
      if ((node.dataset.out || "") !== out) {
        if (out) node.dataset.out = out;
        else delete node.dataset.out;
        node.dataset.outLabel = out && out !== "won" ? `빠짐: ${EXCLUDE_LABELS[out]}` : "";
      }
      const won = items[i].w ? String(items[i].w) : ""; // 당첨자 번호(1부터)
      if ((node.dataset.won || "") !== won) {
        if (won) node.dataset.won = won;
        else delete node.dataset.won;
      }
    }
  }

  function renderEntrants(snap) {
    $("crEntrantsSection").hidden = !snap.total;
    setText($("crEntrantsSummary"), `참여자 ${snap.total}명 보기 (추첨 대상 ${snap.eligible}명, 참여 순)`);
    if (!$("crEntrantsBox").open) return;
    const list = $("crEntrants");
    syncEntrantList(list, snap, (person) => {
      const item = voterNode("li", person, { allowReal: state.showTransparent });
      const tags = [];
      if (ROLE_TAGS[person.role]) tags.push(ROLE_TAGS[person.role]);
      if (person.bot) tags.push("채팅봇");
      if (person.subscribed) tags.push(person.subMonths ? `구독 ${person.subMonths}개월` : "구독");
      for (const tag of tags) item.append(el("span", "cr-tag", tag));
      return item;
    });
    const more = snap.total - snap.entrants.length;
    $("crEntrantsMore").hidden = more <= 0;
    setText($("crEntrantsMore"), more > 0 ? `외 ${more}명(목록은 ${snap.entrants.length}명까지)` : "");
  }

  // ── OBS: 추첨 ──────────────────────────────────────────────────────────
  // 모집 중: 참여 방법·참여 수·최근 참여자. 뽑으면 슬롯(이름이 돌다 느려지며 당첨자에서 멈춤) 뒤 당첨자와 그 채팅.
  function obsName(person) {
    return person.transparent && !state.obsTransparent ? person.alias : person.name;
  }

  function buildObsRaffle(card) {
    const top = el("div", "cp-obs-top");
    top.append(el("h1", "cp-obs-title"), el("span", "cp-obs-count"), el("span", "cp-obs-time"));
    const sub = el("div", "cp-obs-sub");
    sub.append(el("span", "cp-obs-how"));
    // 참여자 전체(참여 순서). 추첨 대상에서 빠진 사람은 흐리게, 당첨자는 노란 테두리.
    const entrants = el("div", "cr-obs-entrants");
    entrants.append(el("p", "cr-obs-empty", "아직 참여자가 없습니다"), el("div", "cr-obs-entrant-list"));
    card.replaceChildren(top, sub, el("div", "cr-obs-stage"), entrants);
  }

  function updateObsRaffle(card, snap) {
    setText(card.querySelector(".cp-obs-title"), snap.title);
    setRolling(card.querySelector(".cp-obs-count"), `${snap.total}명`);
    const timer = applyRaffleTimer(card.querySelector(".cp-obs-time"), snap);
    // 참여 방법 줄: [참여 방법] [조건 칩…] [추첨 대상 N명] [당첨 N명] [다시 뽑기로 제외 N명]…
    // '·'·괄호 대신 칩으로 나눈다. 칠 명령어(또는 '아무 채팅이나')는 노란 강조 칩.
    const how = snap.entry === "chat" ? ["", ["아무 채팅이나"], " 치면 참여"] : ["채팅에 ", [snap.command], " 치면 참여"];
    // 당첨 수는 당첨자 표시와 같은 노란 칩으로 강조하고, 바로 옆 남은 뽑기는 그보다 옅은 노란 테두리,
    // 나머지(제외)는 옅게.
    const drawnParts = [];
    if (snap.winners.length) drawnParts.push(["is-won", `당첨 ${snap.winners.length}명`]);
    if (snap.seq?.active && snap.seq.remaining > 0) drawnParts.push(["is-left", `남은 뽑기 ${snap.seq.remaining}명`]);
    if (snap.excluded?.removed) drawnParts.push(["is-drawn", `다시 뽑기로 제외 ${snap.excluded.removed}명`]);
    if (snap.excluded?.previous) drawnParts.push(["is-drawn", `이전 추첨 당첨 제외 ${snap.excluded.previous}명`]);
    // 조건 안내: 구독자만·이전 추첨 당첨자 제외면 모집 중에도 함께 보인다.
    const notes = [snap.filters?.subscribersOnly ? subMonthText(snap.filters) : "", snap.filters?.excludePrevious ? "이전 추첨 당첨자 제외" : ""].filter(Boolean);
    const howBox = card.querySelector(".cp-obs-how");
    if (!howBox.querySelector(".cr-obs-entry")) {
      howBox.replaceChildren(el("span", "cr-obs-entry"), el("span", "cr-obs-chips"));
    }
    const entry = howBox.querySelector(".cr-obs-entry");
    entry.hidden = !timer.running;
    // 숨긴 칸은 글자도 비운다(읽기·복사에 남지 않게).
    const entryKey = timer.running ? JSON.stringify(how) : "";
    if (entry.dataset.key !== entryKey) {
      entry.dataset.key = entryKey;
      entry.replaceChildren(...(timer.running ? how.map((part) => (Array.isArray(part) ? el("strong", "cr-obs-cmd", part[0]) : document.createTextNode(part))) : []));
    }
    // 대상 수는 마감 뒤, 조건 칩이 있을 때, 뽑은 뒤(모집 중에도 뽑을 수 있다)에 보인다. 숫자는 굴린다.
    const showTarget = !timer.running || notes.length > 0 || snap.winners.length > 0;
    const chips = showTarget
      ? [...notes.map((text) => ["is-note", text]), ["is-target", `추첨 대상 ${snap.eligible}명`], ...drawnParts]
      : [];
    const chipsBox = howBox.querySelector(".cr-obs-chips");
    while (chipsBox.children.length > chips.length) chipsBox.lastElementChild.remove();
    chips.forEach(([kind, text], index) => {
      let chip = chipsBox.children[index];
      if (!chip) {
        chip = el("span", "cr-obs-chip");
        chipsBox.append(chip);
      }
      const className = `cr-obs-chip ${kind}`;
      if (chip.className !== className) chip.className = className;
      setRolling(chip, text);
    });
    card.querySelector(".cr-obs-empty").hidden = snap.total > 0;
    const entrantList = card.querySelector(".cr-obs-entrant-list");
    syncEntrantList(entrantList, snap, (person) => voterNode("span", person, { allowReal: state.obsTransparent }));
    // 스크롤로 보기: 새 참여자(목록 끝)가 보이게 맨 아래를 따라간다. 위로 올려 보는 중이면 그대로 둔다.
    if (state.obsListMode === "scroll") {
      if (!entrantList.dataset.stickBound) {
        entrantList.dataset.stickBound = "1";
        entrantList.addEventListener("scroll", () => {
          entrantList.dataset.stick = entrantList.scrollHeight - entrantList.scrollTop - entrantList.clientHeight < 8 ? "" : "0";
          entrantList.classList.toggle("is-scrolled", entrantList.scrollTop > 2);
        }, { passive: true });
      }
      if (entrantList.dataset.stick !== "0") entrantList.scrollTop = entrantList.scrollHeight;
      entrantList.classList.toggle("is-scrolled", entrantList.scrollTop > 2);
    }
    const stage = card.querySelector(".cr-obs-stage");
    // 참여자만 따로 띄운 창(&list=entrants)은 뽑기 연출(슬롯·당첨자 카드·꽃가루)을 하지 않는다 — 당첨자 창이 맡는다.
    if (OBS_LIST_FIXED === "entrants") {
      state.slotSeq = Math.max(state.slotSeq, snap.drawSeq || 0);
      stage.replaceChildren();
      stage.dataset.sig = "";
      removeObsPopover();
      return;
    }
    // 새 뽑기: 한 명이면 슬롯, 두 명 이상이면 '추첨 연출' 옵션대로(한 명씩 슬롯 | 바로 발표).
    // 연출 중에 또 뽑으면(다시 뽑기를 연달아 누름) 줄을 세워 두고, 앞 연출이 끝난 뒤 차례로 돌린다.
    // ⚠ 예전에는 새 뽑기가 오면 돌던 슬롯을 끊고 새 슬롯으로 바꿨다(실기기).
    if (!snap.isHistory && snap.drawSeq > state.slotSeq) {
      state.slotSeq = snap.drawSeq;
      const fresh = snap.winners.filter((winner) => winner.fresh);
      if (fresh.length) {
        const job = { targets: fresh, pool: snap.pool, instant: (fresh.length > 1 && state.raffleReveal === "instant") || fresh.length > RAFFLE.SLOT_MAX, drawSeq: snap.drawSeq };
        if (Date.now() < state.slotUntil) {
          state.slotQueue.push(job);
          return;
        }
        runRevealJob(stage, snap, job);
        return;
      }
    }
    if (Date.now() < state.slotUntil) return;
    if (state.slotQueue.length) {
      runRevealJob(stage, snap, state.slotQueue.shift());
      return;
    }
    renderObsWinners(stage, snap);
  }

  function runRevealJob(stage, snap, job) {
    if (job.instant) {
      state.slotUntil = 0;
      stage.dataset.sig = "";
      renderObsWinners(stage, snap);
      burstConfetti();
      return;
    }
    removeObsPopover();
    runSlots(stage, { ...snap, pool: job.pool, drawSeq: job.drawSeq }, job.targets);
  }

  // 당첨자마다 차례로 슬롯을 돌린다(첫 번째는 길게, 다음부터는 조금 짧게). 멈출 때마다 꽃가루를 날리고,
  // 그때까지 나온 당첨자는 슬롯 아래에 쌓는다. 다 돌면 당첨자 카드로 바꾼다.
  // 슬롯은 당첨자 카드와 같은 자리(화면 앞 가운데, 어두운 막 위)에서 돌려, 멈춘 자리에서 그대로 카드로 이어진다.
  // ⚠ 예전에는 참여자 명단 위(카드 안)에서 돌아 눈에 덜 띄었고, 끝나면 카드가 화면 앞에 따로 떠 시선이 두 번 옮겨졌다.
  function slotOverlay() {
    let overlay = $("cpObs").querySelector(".cr-obs-slot-pop");
    if (!overlay) {
      overlay = el("div", "cr-obs-slot-pop");
      overlay.setAttribute("aria-live", "polite");
      $("cpObs").append(overlay);
    }
    unshrinkOverlay(overlay);
    return overlay;
  }

  function removeSlotOverlay() {
    $("cpObs")?.querySelector(".cr-obs-slot-pop")?.remove();
  }
  const SLOT_NEXT_MS = RAFFLE.REVEAL_TIMING.next;
  // 여러 명일 때 한 사람이 멈춘 뒤 다음 슬롯까지 쉬는 시간(당첨자 이름을 읽을 틈).
  const SLOT_GAP_MS = RAFFLE.REVEAL_TIMING.gap;
  function runSlots(stage, snap, targets) {
    const names = (snap.pool.length ? snap.pool : targets).map(obsName);
    const win = el("div", "cr-slot");
    const revealed = el("div", "cr-obs-revealed");
    // 창 안(참여자 명단 위)은 그대로 두고, 슬롯은 화면 앞 상자에서 돌린다. 다 돌면 창 안을 다시 그린다.
    stage.dataset.sig = `slot#${snap.drawSeq}`;
    const box = el("div", "cr-obs-slot-card");
    box.append(el("em", "", targets.length > 1 ? `추첨 중 · ${targets.length}명` : "추첨 중"), win, revealed);
    slotOverlay().replaceChildren(box);
    const run = (state.slotRun += 1);
    const total = SLOT_MS + (targets.length - 1) * (SLOT_NEXT_MS + SLOT_GAP_MS);
    state.slotUntil = Date.now() + total + 700;
    let at = 0;
    targets.forEach((target, index) => {
      const ms = index === 0 ? SLOT_MS : SLOT_NEXT_MS;
      setTimeout(() => {
        if (state.slotRun !== run) return; // 그 사이 다른 추첨으로 바뀌었다
        spinOnce(win, names, obsName(target), ms, index);
        setTimeout(() => {
          if (state.slotRun !== run) return;
          win.classList.add("is-stopped");
          burstConfetti();
          if (targets.length > 1) revealed.append(voterNode("span", target, { allowReal: state.obsTransparent }));
        }, ms);
      }, at);
      at += ms + SLOT_GAP_MS;
    });
    setTimeout(() => {
      if (state.slotRun !== run) return;
      // 다음 뽑기가 기다리면 멈춘 당첨자를 조금 더 보여 준 뒤 이어서 돌린다.
      if (state.slotQueue.length) {
        state.slotUntil = Date.now() + SLOT_GAP_MS;
        setTimeout(() => render(), SLOT_GAP_MS + 20);
      } else {
        // 슬롯 상자를 내리고 그 자리에 당첨자 카드를 띄운다.
        removeSlotOverlay();
        render();
      }
    }, total + 720);
  }

  function spinOnce(win, names, targetName, ms, round) {
    const reel = el("div", "cr-slot-reel");
    const STOP = round === 0 ? 30 : 22; // 당첨자가 멈출 칸(앞의 칸들이 빠르게 지나간다)
    for (let i = 0; i < STOP + 2; i += 1) {
      const name = i === STOP ? targetName : names[(i * 7 + 3 + round * 5) % names.length];
      reel.append(el("div", `cr-slot-item${i === STOP ? " is-target" : ""}`, name));
    }
    win.classList.remove("is-stopped");
    win.replaceChildren(reel);
    reel.style.transform = "translateY(0)";
    void reel.offsetHeight;
    reel.style.transition = `transform ${ms}ms cubic-bezier(0.1, 0.65, 0.15, 1)`;
    // 가운데 칸에 당첨자가 오게(창은 세 칸 높이). 칸 높이를 재지 않고 줄 전체 높이의 비율로 옮긴다.
    // ⚠ 예전에는 칸 높이를 getBoundingClientRect 로 쟀는데, OBS 크기(zoom)를 바꾸면 잰 값은 배율이 곱해지고
    //   transform 은 배율 전 단위라 엉뚱한 칸에서 멈췄다(실기기: 참여자가 많아 크기를 줄였을 때 슬롯 이름 ≠ 당첨자).
    const rows = reel.childElementCount;
    reel.style.transform = `translateY(${(-((STOP - 1) / rows) * 100).toFixed(4)}%)`;
  }

  // 꽃가루: 창 위쪽에서 조각을 흩뿌린다. 크로마키 배경에서는 초록 계열 색을 쓰지 않는다.
  const CONFETTI_COLORS = ["#ffd43b", "#ff6b6b", "#4dabf7", "#f783ac", "#b197fc", "#ff922b", "#ffffff"];
  function burstConfetti() {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const layer = el("div", "cr-confetti");
    layer.setAttribute("aria-hidden", "true");
    for (let i = 0; i < 70; i += 1) {
      const piece = el("i");
      const left = Math.random() * 100;
      piece.style.left = `${left}%`;
      piece.style.background = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
      piece.style.setProperty("--dx", `${Math.round((Math.random() - 0.5) * 160)}px`);
      piece.style.setProperty("--rot", `${Math.round(Math.random() * 720 - 360)}deg`);
      piece.style.animationDelay = `${Math.round(Math.random() * 250)}ms`;
      piece.style.animationDuration = `${1400 + Math.round(Math.random() * 900)}ms`;
      if (i % 3 === 0) piece.classList.add("is-round");
      layer.append(piece);
    }
    document.body.append(layer);
    setTimeout(() => layer.remove(), 2800);
  }

  // 한 줄에 놓는 카드 수: 창 폭(크기 비율을 뺀 실제 그리는 폭)에 카드 380px 이 몇 장 들어가는지. 창을 넓히거나
  // OBS 크기를 줄이면 더 놓는다. 배경(카드 여백)과 상관없이 창 폭으로만 정해 같은 창이면 같은 폭이다.
  const WINNER_CARD_MIN = 380;
  // OBS 창 실제 배율: 사용자가 고른 크기에 넘칠 때 줄이는 비율을 곱한 값.
  function obsZoom() {
    return (state.obsScale / 100) * state.obsFit;
  }

  // ── OBS 창 내용 자동 축소 ──────────────────────────────────────────────
  // 참여자·투표자가 늘어 내용이 창보다 커지면 창 크기는 그대로 두고 배율만 줄여 한 화면에 담는다(창을 키우면 OBS 창 캡처
  // 소스 크기가 바뀌어 장면 배치가 흔들린다). 줄어들면 고른 크기까지 다시 키운다. 내용 크기·창 크기·고른 크기가 바뀌었을
  // 때만 다시 잰다(매초 타이머 갱신마다 재지 않게). 30% 아래로는 줄이지 않는다(그래도 넘치면 아래가 잘린다).
  const OBS_FIT_FLOOR = 0.3;
  let obsFitFrame = 0;
  let obsFitKey = "";
  const obsFitBurst = { at: 0, count: 0 };
  // 흔들림을 막은 뒤의 상한: 같은 크기·같은 내용에서는 이 배율보다 키우지 않는다(줄이기는 한다).
  const obsFitCap = { sig: "", max: 1 };
  function scheduleObsFit() {
    if (VIEW !== "obs" || obsFitFrame) return;
    obsFitFrame = requestAnimationFrame(() => {
      obsFitFrame = 0;
      fitObsContent();
      for (const pop of $("cpObs")?.querySelectorAll(".cr-obs-pop") || []) fitObsPop(pop);
      unshrinkOverlay($("cpObs")?.querySelector(".cr-obs-slot-pop"));
    });
  }

  // ── OBS 카드 묶음(팝오버) 맞추기 ──────────────────────────────────────
  // 카드가 창보다 크면 묶음을 줄여 담는다. 줄인 만큼 한 줄에 카드를 더 놓고(칸 수), 그래도 넘치면 더 줄인다(40%까지).
  // ⚠ 예전에는 칸 수를 창 폭으로만 정해, 좁은 창(보통 600px)에서 여러 명을 뽑으면 카드가 한 줄에 하나씩 쌓여 아래가 잘렸다.
  // 내용이 바뀌었거나(ver) 창 크기·배율이 바뀌었을 때만 다시 잰다. 크게 보기는 원래대로(창 안 알맞은 크기).
  const POP_FIT_FLOOR = 0.4;
  const KEPT_COMPACT_MIN = 30;
  let obsPopVersion = 0;
  function markObsPopChanged(pop) {
    obsPopVersion += 1;
    pop.dataset.ver = String(obsPopVersion);
    fitObsPop(pop);
  }

  // 화면 앞 상자(당첨자 카드 묶음·슬롯)는 본문 자동 축소를 따라가지 않고 고른 '내용 크기'로 그린다.
  // ⚠ 예전에는 당첨자가 많아 본문이 크게 줄면 화면 앞 슬롯·카드까지 같이 작아졌다(창은 넉넉한데도).
  function unshrinkOverlay(node) {
    if (!node) return;
    const zoom = state.obsFit < 1 ? String(1 / state.obsFit) : "";
    if (node.style.zoom !== zoom) node.style.zoom = zoom;
    // 조작 줄 위까지만: 이 상자의 실제 배율은 고른 내용 크기(본문 배율에 되돌린 배율을 곱한 값)라 줄 높이를 그 배율로 나눈다.
    // ⚠ 본문 쪽 값(--obs-bar-in)을 물려받으면 되돌린 배율만큼 또 줄어 아래가 줄에 가렸다.
    const bar = `${(obsControlsHeight() / (state.obsScale / 100)).toFixed(2)}px`;
    if (node.style.getPropertyValue("--obs-bar-in") !== bar) node.style.setProperty("--obs-bar-in", bar);
  }

  const POP_GROW_MAX = 2.5; // 촘촘한 이름 칩은 창에 여유가 있으면 이만큼까지 키운다
  function fitObsPop(pop) {
    if (!pop?.isConnected) return;
    unshrinkOverlay(pop);
    const content = pop.firstElementChild;
    if (!content) return;
    const zoom = state.obsScale / 100; // 화면 앞 상자의 실제 배율(본문 자동 축소를 되돌린 값)
    const key = `${pop.dataset.ver || ""}|${window.innerWidth}x${window.innerHeight}|${zoom}|${state.obsFit}|${pop.classList.contains("is-focus")}|${obsControlsHeight()}`;
    if (pop.dataset.fitKey === key) return;
    pop.dataset.fitKey = key;
    content.style.zoom = "";
    const list = content.matches(".cr-obs-winners") ? content : content.querySelector(".cr-obs-winners");
    if (!list || pop.classList.contains("is-focus")) {
      pop.dataset.fit = "";
      return;
    }
    const count = list.childElementCount;
    const pad = 24 * zoom; // .cr-obs-pop 안쪽 여백(배율 적용)
    const availH = obsViewHeight() - pad * 2; // 조작 줄 위까지
    const tryFit = (f) => {
      content.style.zoom = f === 1 ? "" : String(f);
      const cols = Math.max(1, Math.min(count, Math.floor(window.innerWidth / (WINNER_CARD_MIN * zoom * f))));
      list.style.setProperty("--cols", String(cols));
      return content.getBoundingClientRect().height <= availH + 1;
    };
    let fit = 1;
    const compact = list.classList.contains("is-compact");
    if (!tryFit(1)) {
      let lo = POP_FIT_FLOOR;
      let hi = 1;
      if (tryFit(lo)) {
        for (let i = 0; i < 7; i += 1) {
          const mid = (lo + hi) / 2;
          if (tryFit(mid)) lo = mid;
          else hi = mid;
        }
      }
      fit = Math.floor(lo * 100) / 100;
      tryFit(fit);
    } else if (compact) {
      // 촘촘한 이름 칩은 위아래가 남으면 키워 창을 쓴다(⚠ 예전에는 가운데 가는 띠로만 보였다).
      let lo = 1;
      let hi = POP_GROW_MAX;
      if (tryFit(hi)) lo = hi;
      else {
        for (let i = 0; i < 7; i += 1) {
          const mid = (lo + hi) / 2;
          if (tryFit(mid)) lo = mid;
          else hi = mid;
        }
      }
      fit = Math.floor(lo * 100) / 100;
      tryFit(fit);
    }
    pop.dataset.fit = fit !== 1 ? String(fit) : "";
  }

  // 맞는지 판단에 쓰는 값(카드 크기·창 크기·고른 크기·가로 넘침)이 바뀌었을 때만 다시 잰다.
  // ⚠ 예전에는 가로 넘침(scrollWidth)을 빼 두어, 잠깐 가로로 넘쳐 줄인 배율이 넘침이 사라진 뒤에도 남았다
  //   (헤드리스 실측: 카드 139px·창 813px·넘침 없음인데 배율 0.89 에 멈춤).
  function obsFitMeasureKey() {
    const rect = $("cpObsCard").getBoundingClientRect();
    return `${state.obsScale}|${window.innerWidth}x${window.innerHeight}|${Math.round(rect.width)}x${Math.round(rect.height)}|${document.documentElement.scrollWidth}|${obsControlsHeight()}|${state.obsListMode}`;
  }

  // 같은 투표 다시: 끝난 투표와 같은 항목·방법·시간으로 새로.
  function pollAgainDef(snap) {
    return {
      title: snap.title,
      mode: snap.mode,
      match: snap.match,
      command: snap.command,
      options: snap.options.map((option) => ({ label: option.label, keyword: option.keyword })),
      durationSec: snap.durationSec,
      anonymous: snap.anonymous === true,
    };
  }

  // 리모컨: 그 탭으로 옮기고 이 창을 앞으로(OBS 조작 줄 '리모컨').
  async function showRemote(kind) {
    if (VIEW !== "control") return;
    if (state.tab !== kind) {
      state.tab = kind;
      try {
        localStorage.setItem(TAB_KEY, kind);
      } catch {}
      void send({ type: "chatPoll:cmd", cmd: "show", kind }).then(accept);
      render();
    }
    try {
      const win = await chrome.windows.getCurrent();
      await chrome.windows.update(win.id, { focused: true, ...(win.state === "minimized" ? { state: "normal" } : {}) });
    } catch {}
  }

  // 리모컨: 새 투표·새 추첨 만들기 화면을 연다(그 탭으로 옮기고, focus 면 이 창을 앞으로).
  async function openNewForm(kind, focus) {
    if (VIEW !== "control") return;
    if (state.tab !== kind) {
      state.tab = kind;
      try {
        localStorage.setItem(TAB_KEY, kind);
      } catch {}
      void send({ type: "chatPoll:cmd", cmd: "show", kind }).then(accept);
    }
    if (kind === "poll") {
      state.showForm = true;
      resetWizard("poll");
    } else {
      state.showRaffleForm = true;
      resetWizard("raffle");
    }
    render();
    if (focus) {
      try {
        const win = await chrome.windows.getCurrent();
        await chrome.windows.update(win.id, { focused: true, ...(win.state === "minimized" ? { state: "normal" } : {}) });
      } catch {}
    }
  }

  // ── OBS 조작 줄 ──────────────────────────────────────────────────────
  // OBS 창 맨 아래에 늘 둔다(내용 크기·자동 축소와 상관없이). 세부 설정이 아닌 것은 웬만하면 여기서 바로 바꾼다
  // (투표: 연장·마감·룰렛·그래프 모양·결과 가리기·투표자, 추첨: 모집·뽑기·대상·구독 개월·다시 뽑기·한 명씩·연출).
  // 나머지는 '리모컨' 단추로 리모컨을 불러 쓴다. 줄이 넘치면 두 줄이 되고, 그 높이를 재어 내용 칸과 창 높이에 쓴다.
  // 단추는 지금 것(지난 것을 띄워도)에 명령을 보낸다.
  function obsControlsHeight() {
    if (VIEW !== "obs" || !state.obsControls) return 0;
    const bar = $("cpObsControls");
    return bar && !bar.hidden ? Math.ceil(bar.getBoundingClientRect().height) : OBS_CONTROLS_H;
  }

  function obsViewHeight() {
    return window.innerHeight - obsControlsHeight();
  }

  // 이 OBS 창이 지금 보이는 종류(renderObs 와 같은 판단).
  function obsShownKind() {
    if (OBS_KIND) return OBS_KIND;
    const raffleNow = state.obsShow.raffle || state.raffle;
    const snap = state.obsShow.poll || state.snapshot;
    return raffleNow && (state.active === "raffle" || !snap) ? "raffle" : "poll";
  }

  const OBS_REDRAW_CHOICES = [[0, "끔"], [30, "30초"], [60, "1분"], [180, "3분"]];

  // 항목: button(action, label, tone, pressed, disabled) | count | menu(action, label, value, options) | seg(action, value, options) |
  // label | subpick(구독자만 + ▾ 구독 개월 팝오버) | wait | group(cls, name, items). 줄 하나에 묶음(group)들을 차례로 놓고,
  // 창이 좁으면 묶음째 다음 줄로 넘긴다(넓으면 뒤 묶음이 앞줄로 올라온다). 이름(name)이 있는 묶음은 옅은 상자 + 작은 이름.
  function obsControlSpec(kind) {
    const groups = [];
    const group = (cls, name, items) => groups.push({ type: "group", cls, name, items });
    const button = (action, label, extra = {}) => ({ type: "button", action, label, ...extra });
    if (kind === "poll") {
      const snap = state.snapshot;
      group("is-make", "", [button("new", "새 투표"), button("remote", "리모컨")]);
      if (snap) {
        const timer = ENGINE.timerState(snap);
        if (timer.running) {
          const actions = [];
          if (snap.endsAt) actions.push(button("extend30", "+30초"));
          actions.push(button("stop", "투표 마감", { tone: "danger" }));
          group("is-act", "진행", actions);
        } else {
          const actions = [];
          const spin = snap.roulette;
          if (spin) {
            // 도는 동안에는 다시 돌리기·닫기를 잠근다(멈춘 뒤에).
            const spinning = Date.now() - spin.at < ENGINE.ROULETTE_MS;
            actions.push(button("roulette", "다시 돌리기", { tone: "accent", disabled: spinning }), button("rouletteClose", "룰렛 닫기", { disabled: spinning }));
          } else if (snap.total) {
            actions.push(button("roulette", "룰렛 돌리기", { tone: "accent" }));
          }
          actions.push(button("again", "같은 투표 다시", { tone: "primary" }));
          group("is-act", "마감 뒤", actions);
        }
      }
      // 보기 옵션(모양·투표자·결과 가리기)은 룰렛을 띄운 동안에는 숨긴다(돌림판에는 쓰이지 않는다).
      if (!snap?.roulette) {
        const view = [{ type: "seg", action: "layout", value: state.obsLayout, options: Object.entries(OBS_LAYOUT_TEXT) }];
        if (!snap?.anonymous) view.push({ type: "menu", action: "voters", label: "투표자", value: state.obsVoters, options: [["off", "숨기기"], ["recent", "최근 6명"], ["all", "모두"]] });
        view.push(button("hide", "결과 가리기", { pressed: state.obsHide }));
        group("is-view", "보기", view);
      }
      return groups;
    }
    // 추첨: [새 추첨·리모컨] [모집] [대상: 구독자만 ▾·이미 뽑힌 사람 제외·이전 추첨 당첨자 제외] [뽑기] [한 명씩] [다시 뽑기 대기] [설정] [보기].
    // 구독 개월은 '구독자만' 옆 ▾ 팝오버에서 고른다(⚠ 예전에는 줄이 펼쳐지고 접혀, 좁은 창에서 줄이 바뀌며 깜빡였다).
    const raffle = state.raffle;
    group("is-make", "", [button("new", "새 추첨"), button("remote", "리모컨")]);
    if (!raffle) return groups;
    const collecting = RAFFLE.timerState(raffle).running;
    const f = RAFFLE.normalizeFilters(raffle.filters);
    group("is-collect", "모집", [collecting ? button("close", "모집 마감", { tone: "danger" }) : button("reopen", "추가 모집")]);
    group("is-target", "대상", [
      { type: "subpick", on: f.subscribersOnly, label: f.subscribersOnly ? subMonthText(f) : "구독자만", mode: f.subMonthMode, months: f.subMonths },
      button("filter:excludeDrawn", "이미 뽑힌 사람 제외", { pressed: f.excludeDrawn }),
      button("filter:excludePrevious", "이전 추첨 당첨자 제외", { pressed: f.excludePrevious }),
    ]);
    const draw = [{ type: "count", value: obsDrawShown(raffle) }, button("draw", "뽑기", { tone: "primary", disabled: !raffle.eligible })];
    if (raffle.winners.length) draw.push(button("redrawLast", "마지막 당첨자 다시 뽑기"));
    group("is-draw", "뽑기", draw);
    // 한 명씩 뽑는 중: 남은 수와 '남은 뽑기 그만'(리모컨과 같다). '직접 누르기'면 '다음 한 명 뽑기'를 늘 강조해 두고,
    // 지금 당첨자가 확정되면 채운 단추로 바꿔 누를 때임을 알린다.
    const seq = raffle.seq || {};
    if (seq.active && seq.remaining > 0) {
      const items = [{ type: "label", text: `남은 ${seq.remaining}명` }];
      if (seq.mode === "manual") items.push(button("seqNext", "다음 한 명 뽑기", { tone: "next", ready: Boolean(seq.confirmed) }));
      items.push(button("seqCancel", "남은 뽑기 그만"));
      group("is-seq", "한 명씩", items);
    }
    // 채팅 없으면 다시 뽑기를 기다리는 당첨자: 먼저 끝나는 한 명의 이름·남은 시간과 멈추기(이어서)·지우기·당첨자 제외.
    // 남은 시간 글자는 1초마다 tickWaits 가 바꾼다(줄을 매초 다시 그리지 않게 값에는 시작 시각만 넣는다).
    const waiting = raffle.winners
      .map((winner, index) => ({ winner, index }))
      .filter(({ winner }) => redrawLeft(raffle, winner) >= 0)
      .sort((x, y) => (x.winner.waitFrom ?? x.winner.at) - (y.winner.waitFrom ?? y.winner.at));
    if (waiting.length) {
      const { winner, index } = waiting[0];
      group("is-wait", "다시 뽑기 대기", [
        {
          type: "wait",
          name: obsName(winner),
          from: winner.waitFrom ?? winner.at,
          sec: raffle.autoRedrawSec,
          paused: winner.pausedAt ? redrawLeft(raffle, winner) : -1,
          more: waiting.length - 1,
        },
        button(`wait:${winner.pausedAt ? "resume" : "pause"}:${index}`, winner.pausedAt ? "타이머 이어서" : "타이머 멈추기", { tone: "warn" }),
        button(`wait:clear:${index}`, "타이머 지우기", { tone: "warn" }),
        button(`removeWinner:${index}`, "당첨자 제외", { tone: "danger" }),
      ]);
    }
    const redraw = Number(raffle.autoRedrawSec) || 0;
    const redrawOptions = OBS_REDRAW_CHOICES.map(([value, text]) => [String(value), text]);
    if (!OBS_REDRAW_CHOICES.some(([value]) => value === redraw)) redrawOptions.push([String(redraw), secondsText(redraw)]);
    group("is-settings", "설정", [
      { type: "menu", action: "autoRedraw", label: "채팅 없으면 다시 뽑기", value: String(redraw), options: redrawOptions },
      { type: "menu", action: "seq", label: "한 명씩", value: redraw > 0 ? raffle.seq?.mode || "off" : "off", options: [["off", "끔"], ["auto", "자동으로 다음"], ["manual", "직접 누르기"]], disabled: redraw <= 0 },
      { type: "menu", action: "reveal", label: "연출", value: state.raffleReveal, options: [["slot", "한 명씩 슬롯"], ["instant", "바로 발표"]] },
    ]);
    // 보기: 리모컨 'OBS 결과 창' 설정과 같은 저장값(이 브라우저의 모든 추첨 OBS 창에 적용).
    // 목록을 따로 띄운 창(&list=)은 목록을 바꾸지 않고 이 창이 무엇을 보이는지만 적는다.
    group("is-view", "보기", [
      OBS_LIST_FIXED
        ? { type: "label", text: `이 창: ${RAFFLE_LIST_TEXT[OBS_LIST_FIXED]}` }
        : { type: "seg", action: "raffleShow", value: raffleListNow(), options: [["all", "모두"], ["winners", "당첨자"], ["entrants", "참여자"]] },
      { type: "menu", action: "obsList", label: "참여자 많을 때", value: state.obsListMode, options: [["shrink", "작게 줄이기"], ["scroll", "스크롤"]] },
      { type: "menu", action: "winnerChats", label: "닫은 카드", value: state.obsWinnerChats, options: [["hide", "숨김"], ["card", "닉네임만"], ["chats", "채팅도"]] },
      { type: "menu", action: "cardChats", label: "카드 채팅", value: state.obsCardChats ? "on" : "off", options: [["on", "보이기"], ["off", "카드만"]] },
    ]);
    return groups;
  }

  // 조작 줄 뽑을 인원: 추첨마다 그 추첨의 뽑을 인원(만들 때 정한 N명)에서 시작하고, 추첨 대상 수를 넘지 않게 보인다(리모컨과 같다).
  // ⚠ 예전에는 늘 1명에서 시작해 N명으로 만든 추첨도 1명으로 보였다.
  function obsDrawShown(raffle) {
    if (state.obsDrawFor !== raffle.id) {
      state.obsDrawFor = raffle.id;
      state.obsDrawCount = RAFFLE.clampWinners(raffle.winnersWanted || 1);
    }
    return Math.min(state.obsDrawCount, Math.max(1, Math.min(RAFFLE.MAX_WINNERS, raffle.eligible || 0)));
  }

  function obsControlNode(item) {
    if (item.type === "gap") return el("span", "cp-obs-ctl-gap");
    if (item.type === "label") return el("span", "cp-obs-ctl-label", item.text);
    if (item.type === "wait") {
      const node = el("span", "cp-obs-ctl-wait");
      node.append(el("b", "", item.name));
      const time = el("span", "cp-obs-ctl-wait-time");
      if (item.paused >= 0) {
        time.classList.add("is-paused");
        setText(time, `${waitText(item.paused)} · 멈춤`);
      } else {
        time.dataset.waitFrom = String(item.from);
        time.dataset.waitSec = String(item.sec);
        setText(time, waitText(Math.max(0, Math.min(item.sec, Math.ceil((item.from + item.sec * 1000 - Date.now()) / 1000)))));
      }
      node.append(time);
      if (item.more > 0) node.append(el("small", "", `외 ${item.more}명 기다리는 중`));
      return node;
    }
    if (item.type === "count") {
      const action = item.action || "count";
      const unit = item.unit || "명";
      const group = el("div", "cp-obs-ctl-count");
      group.dataset.obsCount = action;
      group.title = action === "count" ? "뽑을 인원(휠로도 바꿈)" : "구독 개월(휠로도 바꿈)";
      const minus = el("button", "", "−");
      minus.type = "button";
      minus.dataset.obsCtl = `${action}-1`;
      minus.setAttribute("aria-label", unit === "명" ? "한 명 줄이기" : "한 달 줄이기");
      const plus = el("button", "", "+");
      plus.type = "button";
      plus.dataset.obsCtl = `${action}+1`;
      plus.setAttribute("aria-label", unit === "명" ? "한 명 늘리기" : "한 달 늘리기");
      group.append(minus, el("b", "", `${item.value}${unit}`), plus);
      return group;
    }
    if (item.type === "seg") {
      const group = el("div", "cp-obs-ctl-seg");
      group.setAttribute("role", "group");
      for (const [value, text] of item.options) {
        const node = el("button", "", text);
        node.type = "button";
        node.dataset.obsCtl = `${item.action}:${value}`;
        node.setAttribute("aria-pressed", String(value === item.value));
        group.append(node);
      }
      return group;
    }
    if (item.type === "group") {
      const group = el("div", `cp-obs-ctl-group ${item.cls || ""}${item.name ? " is-boxed" : ""}`.trim());
      if (item.name) group.append(el("span", "cp-obs-ctl-name", item.name));
      group.append(...item.items.map(obsControlNode));
      return group;
    }
    if (item.type === "subpick") {
      // '구독자만'(켜고 끔) + ▾(구독 개월 팝오버). 켜져 있으면 단추 글자에 지금 조건(구독 15개월 이상 등).
      const wrap = el("div", "cp-obs-ctl-split");
      const main = el("button", "cp-obs-ctl", item.label);
      main.type = "button";
      main.dataset.obsCtl = "filter:subscribersOnly";
      main.setAttribute("aria-pressed", String(item.on));
      const open = state.obsMenuOpen === "sub";
      const toggle = el("button", "cp-obs-ctl cp-obs-ctl-split-toggle");
      toggle.type = "button";
      toggle.dataset.obsMenu = "sub";
      toggle.setAttribute("aria-label", "구독 개월 조건");
      toggle.setAttribute("aria-haspopup", "dialog");
      toggle.setAttribute("aria-expanded", String(open));
      if (item.on) toggle.setAttribute("aria-pressed", "true");
      toggle.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg>';
      wrap.append(main, toggle);
      if (open) {
        const pop = el("div", "cp-obs-ctl-pop");
        pop.setAttribute("role", "dialog");
        pop.setAttribute("aria-label", "구독 개월 조건");
        pop.append(el("span", "cp-obs-ctl-label", "구독 개월"), obsControlNode({ type: "seg", action: "subMode", value: item.mode, options: SUB_MONTH_MODES }));
        if (item.mode !== "any") pop.append(obsControlNode({ type: "count", action: "subMonths", value: item.months, unit: "개월" }));
        if (!item.on) pop.append(el("small", "cp-obs-ctl-pop-note", "'구독자만'을 켜면 적용돼요"));
        wrap.append(pop);
      }
      return wrap;
    }
    if (item.type === "menu") {
      // 고르는 칸: 이름 + 지금 값 단추, 누르면 위로 목록이 펼쳐진다(OBS 창 맨 아래라 위로). 브라우저 기본 목록 대신 직접 그린다.
      const wrap = el("div", "cp-obs-ctl-menu");
      wrap.append(el("span", "cp-obs-ctl-menu-label", item.label));
      const open = state.obsMenuOpen === item.action && !item.disabled;
      const current = item.options.find(([value]) => value === item.value);
      const toggle = el("button", "cp-obs-ctl-menu-button");
      toggle.type = "button";
      toggle.dataset.obsMenu = item.action;
      toggle.disabled = Boolean(item.disabled);
      toggle.setAttribute("aria-haspopup", "listbox");
      toggle.setAttribute("aria-expanded", String(open));
      toggle.setAttribute("aria-label", `${item.label}: ${current ? current[1] : ""}`);
      toggle.append(el("span", "", current ? current[1] : ""));
      toggle.insertAdjacentHTML("beforeend", '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg>');
      wrap.append(toggle);
      if (open) {
        const list = el("div", "cp-obs-ctl-list");
        list.setAttribute("role", "listbox");
        list.setAttribute("aria-label", item.label);
        for (const [value, text] of item.options) {
          const option = el("button", "", text);
          option.type = "button";
          option.setAttribute("role", "option");
          option.setAttribute("aria-selected", String(value === item.value));
          option.dataset.obsCtl = `pick:${item.action}:${value}`;
          list.append(option);
        }
        wrap.append(list);
      }
      return wrap;
    }
    const node = el("button", `cp-obs-ctl${item.tone ? ` is-${item.tone}` : ""}${item.ready ? " is-ready" : ""}`, item.label);
    node.type = "button";
    node.dataset.obsCtl = item.action;
    if (item.pressed !== undefined) node.setAttribute("aria-pressed", String(item.pressed));
    if (item.disabled) node.disabled = true;
    return node;
  }

  function renderObsControls() {
    let bar = $("cpObsControls");
    // ⚠ body 에 data-obs-controls 를 달면 리모컨 스위치([data-obs-controls]) 클릭 처리가 OBS 창의 아무 클릭이나 body 로 잡아
    //   '숨기기'로 저장했다 → 이름을 따로 쓴다.
    document.body.dataset.obsBar = state.obsControls ? "1" : "";
    if (!state.obsControls) {
      if (bar) bar.hidden = true;
      document.body.style.removeProperty("--obs-bar-h");
      $("cpObs").style.removeProperty("--obs-bar-in");
      return;
    }
    if (!bar) {
      bar = el("div", "cp-obs-controls");
      bar.id = "cpObsControls";
      bar.setAttribute("role", "toolbar");
      bar.setAttribute("aria-label", "OBS 조작 줄");
      document.body.append(bar);
      // 줄 높이(한 줄·두 줄)를 내용 칸 아래 여백과 크게 보기 카드 자리에 쓰고, 바뀌면 자동 축소를 다시 잰다.
      new ResizeObserver(() => {
        syncObsBarVar();
        scheduleObsFit();
      }).observe(bar);
    }
    bar.hidden = false;
    const kind = obsShownKind();
    const groups = obsControlSpec(kind);
    const key = JSON.stringify([kind, groups, state.obsMenuOpen]);
    if (bar.dataset.key === key) return;
    bar.dataset.key = key;
    const line = el("div", "cp-obs-controls-row");
    line.append(...groups.map(obsControlNode));
    bar.replaceChildren(line);
    syncObsBarVar();
  }

  // 줄 높이: body 에는 그대로(--obs-bar-h: 내용 칸 아래 여백), 배율(zoom)이 걸린 내용 칸 안(투표자 채팅 크게 보기 등)에는
  // 그 배율로 나눈 값(--obs-bar-in). 본문 배율을 되돌린 상자(당첨자 카드 묶음·슬롯)는 unshrinkOverlay 가 따로 단다.
  // ⚠ 크게 보기 카드는 배율 걸린 칸 안의 fixed 라 52px 를 그대로 쓰면 배율만큼 줄어(0.89배 → 46px) 아래가 줄에 가렸다.
  function syncObsBarVar() {
    const height = obsControlsHeight();
    const zoom = Number($("cpObs").style.zoom) || 1;
    if (document.body.style.getPropertyValue("--obs-bar-h") !== `${height}px`) document.body.style.setProperty("--obs-bar-h", `${height}px`);
    $("cpObs").style.setProperty("--obs-bar-in", `${(height / zoom).toFixed(2)}px`);
  }

  async function runObsControl(action, value) {
    if (action.startsWith("pick:")) {
      // 고르는 칸에서 고른 값: pick:<action>:<value>
      const [, name, ...rest] = action.split(":");
      state.obsMenuOpen = "";
      await runObsControl(name, rest.join(":"));
      renderObsControls();
      return;
    }
    const kind = obsShownKind();
    const raffle = state.raffle;
    if (action === "count-1" || action === "count+1") {
      const max = Math.max(1, Math.min(RAFFLE.MAX_WINNERS, raffle?.eligible || 0));
      state.obsDrawCount = Math.min(max, RAFFLE.clampWinners(Math.min(state.obsDrawCount, max) + (action === "count+1" ? 1 : -1)));
      renderObsControls();
      return;
    }
    if (action === "new" || action === "remote") {
      // 리모컨이 열려 있으면 그 창을 앞으로(새로 만들기면 만들기 화면도), 없으면 리모컨을 새로 연다.
      const form = action === "new";
      const answered = await chrome.runtime.sendMessage({ type: "chatPoll:remoteNew", tab: TAB_ID, kind, form }).catch(() => null);
      if (!answered?.ok) void chrome.runtime.sendMessage({ type: "chatPoll:openControl", tab: TAB_ID, kind, form }).catch(() => {});
      return;
    }
    // 이 브라우저의 OBS 보기 설정(리모컨과 같은 저장값)
    if (action.startsWith("layout:")) {
      state.obsLayout = readObsLayout(action.slice(7));
      void chrome.storage.local.set({ [OBS_LAYOUT_KEY]: state.obsLayout });
      render();
      return;
    }
    if (action === "hide") {
      state.obsHide = !state.obsHide;
      void chrome.storage.local.set({ [OBS_HIDE_KEY]: state.obsHide });
      render();
      return;
    }
    if (action === "voters") {
      state.obsVoters = readObsVoters(value);
      void chrome.storage.local.set({ [OBS_VOTERS_KEY]: state.obsVoters });
      render();
      return;
    }
    if (action === "reveal") {
      state.raffleReveal = value === "instant" ? "instant" : "slot";
      void chrome.storage.local.set({ [RAFFLE_REVEAL_KEY]: state.raffleReveal });
      render();
      return;
    }
    // 추첨 보기(리모컨 'OBS 결과 창' 설정과 같은 저장값)
    if (action.startsWith("raffleShow:")) {
      state.raffleList = readRaffleList(action.slice(11));
      void chrome.storage.local.set({ [RAFFLE_LIST_KEY]: state.raffleList });
      render();
      return;
    }
    if (action === "obsList") {
      state.obsListMode = value === "scroll" ? "scroll" : "shrink";
      void chrome.storage.local.set({ [OBS_LIST_KEY]: state.obsListMode });
      render();
      return;
    }
    if (action === "winnerChats") {
      state.obsWinnerChats = readClosedCards(value);
      void chrome.storage.local.set({ [RAFFLE_WINNER_CHATS_KEY]: state.obsWinnerChats });
      render();
      return;
    }
    if (action === "cardChats") {
      state.obsCardChats = value !== "off";
      void chrome.storage.local.set({ [RAFFLE_CARD_CHATS_KEY]: state.obsCardChats });
      render();
      return;
    }
    let message = null;
    if (kind === "poll") {
      const snap = state.snapshot;
      if (action === "extend30") message = { cmd: "extend", seconds: 30 };
      else if (action === "stop") message = { cmd: "stop" };
      else if (action === "roulette") message = { cmd: "pollRoulette" };
      else if (action === "rouletteClose") message = { cmd: "pollRouletteClose" };
      else if (action === "again" && snap) message = { cmd: "start", def: pollAgainDef(snap) };
    } else if (raffle) {
      const f = RAFFLE.normalizeFilters(raffle.filters);
      if (action === "close") message = { cmd: "raffleClose" };
      else if (action === "reopen") message = { cmd: "raffleReopen", seconds: 0 };
      else if (action === "draw") message = { cmd: "raffleDraw", count: obsDrawShown(raffle), close: false };
      else if (action === "redrawLast" && raffle.winners.length) message = { cmd: "raffleRedraw", index: raffle.winners.length - 1 };
      else if (action === "seqNext") message = { cmd: "raffleSeqNext" };
      else if (action === "seqCancel") message = { cmd: "raffleSeqCancel" };
      else if (action.startsWith("wait:")) {
        const [, how, index] = action.split(":");
        message = { cmd: "raffleWait", index: Number(index), action: how };
      } else if (action.startsWith("removeWinner:")) message = { cmd: "raffleRemoveWinner", index: Number(action.split(":")[1]) };
      else if (action.startsWith("filter:")) message = { cmd: "raffleFilters", filters: { [action.slice(7)]: !f[action.slice(7)] } };
      else if (action.startsWith("subMode:")) message = { cmd: "raffleFilters", filters: { subMonthMode: action.slice(8) } };
      else if (action === "subMonths-1" || action === "subMonths+1") message = { cmd: "raffleFilters", filters: { subMonths: RAFFLE.clampSubMonths(f.subMonths + (action.endsWith("+1") ? 1 : -1)) } };
      else if (action === "autoRedraw") message = { cmd: "raffleAutoRedraw", seconds: Number(value) || 0 };
      else if (action === "seq") message = { cmd: "raffleSequential", mode: RAFFLE.SEQ_MODES.includes(value) ? value : "off" };
    }
    if (!message) return;
    const response = await send({ type: "chatPoll:cmd", ...message });
    accept(response);
    render();
  }

  function obsContentFits(zoom) {
    $("cpObs").style.zoom = String(zoom);
    const rect = $("cpObsCard").getBoundingClientRect();
    // 아래 여백(.cp-obs padding 16px)까지 창 안(조작 줄 위)에 들어오고, 가로로 넘치지 않으면 맞는다.
    return rect.bottom + 16 * zoom <= obsViewHeight() + 1 && document.documentElement.scrollWidth <= window.innerWidth + 1;
  }

  // '참여자가 많을 때 스크롤로 보기'의 추첨 참여자 목록 높이: 창(조작 줄 위)에 남는 만큼 목록을 늘린다.
  // 가장 작게 두고 카드 아래 남는 높이를 재어 그만큼 더한다(고른 내용 크기 기준). 남는 곳이 없으면 가장 작은 높이로 두고
  // 그래도 넘치면 자동 축소가 맡는다. 창 크기·카드 크기가 바뀔 때(fitObsContent 를 다시 잴 때)만 다시 정한다.
  // ⚠ 예전에는 다섯 줄쯤(176px)으로 고정해, 큰 창에서는 목록 아래가 많이 비었다.
  const ENTRANT_LIST_MIN = 88;
  function sizeObsEntrantList(main) {
    const list = $("cpObsCard")?.querySelector(".cr-obs-entrant-list");
    if (!list) return;
    if (state.obsListMode !== "scroll" || !list.getClientRects().length) {
      list.style.removeProperty("--cr-list-max");
      return;
    }
    const base = state.obsScale / 100;
    main.style.zoom = String(base);
    list.style.setProperty("--cr-list-max", `${ENTRANT_LIST_MIN}px`);
    const spare = obsViewHeight() - ($("cpObsCard").getBoundingClientRect().bottom + 16 * base);
    const max = ENTRANT_LIST_MIN + Math.max(0, Math.floor(spare / base));
    list.style.setProperty("--cr-list-max", `${max}px`);
    if (list.dataset.stick !== "0") list.scrollTop = list.scrollHeight;
    list.classList.toggle("is-scrolled", list.scrollTop > 2);
  }

  function fitObsContent() {
    const main = $("cpObs");
    if (!main || main.hidden || !window.innerHeight) return;
    const key = obsFitMeasureKey();
    if (key === obsFitKey) return;
    // 배율을 바꾸면 당첨자 카드 칸 수가 바뀌어 내용 높이가 다시 바뀐다 → 1초 안에 세 번 넘게 고치면 더 키우지는 않는다
    // (오가며 흔들리지 않게). 그래도 넘치면 줄이기는 한다.
    // ⚠ 예전에는 세 번 넘으면 그 자리를 '맞음'으로 적고 멈춰, 넘친 채 남았다(헤드리스 실측: 당첨자 카드 3장 + 참여자,
    //   600x500 에서 카드 아래 411px · 조작 줄 위 343px). 조작 줄이 생긴 뒤로 줄 높이 변화도 다시 재게 해 더 잘 걸렸다.
    sizeObsEntrantList(main);
    const now = Date.now();
    if (now - obsFitBurst.at > 1000) {
      obsFitBurst.at = now;
      obsFitBurst.count = 0;
    }
    const capSig = `${state.obsScale}|${window.innerWidth}x${window.innerHeight}|${obsControlsHeight()}|${state.raffle?.winners.length ?? ""}|${state.raffle?.total ?? ""}|${state.snapshot?.total ?? ""}`;
    if (obsFitCap.sig !== capSig) {
      obsFitCap.sig = capSig;
      obsFitCap.max = 1;
    }
    if (obsFitBurst.count >= 3) {
      obsFitCap.max = Math.min(obsFitCap.max, state.obsFit);
      if (obsContentFits(obsZoom())) {
        obsFitKey = key;
        return;
      }
    }
    const base = state.obsScale / 100;
    let fit = 1;
    if (!obsContentFits(base)) {
      let lo = Math.min(1, OBS_FIT_FLOOR / base);
      let hi = 1;
      if (obsContentFits(base * lo)) {
        for (let i = 0; i < 8; i += 1) {
          const mid = (lo + hi) / 2;
          if (obsContentFits(base * mid)) lo = mid;
          else hi = mid;
        }
      }
      fit = Math.floor(lo * 100) / 100;
    }
    fit = Math.min(fit, obsFitCap.max);
    const changed = Math.abs(fit - state.obsFit) > 0.001;
    if (changed) obsFitBurst.count += 1;
    state.obsFit = fit;
    main.style.zoom = String(obsZoom());
    if (state.obsControls) syncObsBarVar();
    main.dataset.fit = fit < 1 ? String(fit) : "";
    obsFitKey = obsFitMeasureKey();
    // 카드 칸 수(winnerColumns)가 배율을 따르므로 배율이 바뀌면 다시 그린다.
    if (changed) render();
  }
  function winnerColumns(count) {
    const width = window.innerWidth / obsZoom();
    const max = Math.max(1, Math.floor(width / WINNER_CARD_MIN));
    return Math.max(1, Math.min(count, max));
  }

  // 창 크기를 바꾸면 카드 수를 다시 정한다.
  let obsResizeTimer = 0;
  window.addEventListener("resize", () => {
    if (VIEW !== "obs") return;
    clearTimeout(obsResizeTimer);
    obsResizeTimer = setTimeout(() => render(), 150);
  });

  // 이미 그려 둔 카드 중 내용이 같은 것(data-wsig)은 새로 만들지 않고 옮겨 쓴다.
  function cardReuseMap(container) {
    return new Map([...(container?.querySelectorAll(".cr-obs-winner[data-wsig]") || [])].map((node) => [node.dataset.wsig, node]));
  }

  // reuse: cardReuseMap 결과. 같은 카드를 다시 만들면 배지·이모티콘 그림을 새로 읽느라 순간 깜빡였다
  // (⚠ 기다리는 중에 카드 하나를 닫으면 남은 카드가 두 번 다시 그려져 OBS 화면이 깜빡였다).
  function winnerCards(winners, { chats: chatLines, animate, all = false, closable = false, reuse = null }) {
    const many = winners.length > 2 && !all;
    // 칸 수는 당첨자 수로 정한다. ⚠ 예전에는 창 폭에 맞춰 칸을 채워(auto-fill) 배경(카드 여백)에 따라 카드 폭이
    //   달라지고 닉네임 줄바꿈이 어색해졌다(실기기: 크로마키에서 더 좁음).
    const list = el("div", `cr-obs-winners${winners.length === 1 ? " is-single" : ""}`);
    list.style.setProperty("--cols", String(winnerColumns(winners.length)));
    for (const winner of winners) {
      const wsig = [winner.index, obsName(winner), winner.chats.length, Boolean(winner.fresh && animate), winner.waitFrom, winner.autoStopped, winner.pausedAt, winner.waitOff, Boolean(chatLines), all, closable, many, state.obsTransparent, state.raffle?.autoRedrawSec || 0].join("|");
      const reused = reuse?.get(wsig);
      if (reused) {
        reuse.delete(wsig);
        // 옮겨 붙이면 CSS 애니메이션이 다시 돈다 → 나타나는 효과 표시는 뗀다.
        reused.classList.remove("is-fresh");
        list.append(reused);
        continue;
      }
      const item = el("div", `cr-obs-winner${winner.fresh && animate ? " is-fresh" : ""}`);
      item.dataset.wsig = wsig;
      if (winner.index !== undefined) item.dataset.index = String(winner.index);
      // 여러 장일 때도 카드마다 바로 닫는 단추(누르면 그 카드만 내린다).
      if (closable && winner.index !== undefined) {
        const close = el("button", "cr-obs-close is-small");
        close.type = "button";
        close.innerHTML = X_ICON;
        close.dataset.closeCard = String(winner.index);
        close.setAttribute("aria-label", "당첨자 카드 닫기");
        item.append(close);
      }
      const name = voterNode("div", winner, { allowReal: state.obsTransparent });
      name.classList.add("cr-obs-winner-name");
      item.append(el("em", "", "당첨"), name);
      // 닉네임 아래: 자동 다시 뽑기까지 채팅을 기다리는 시간(켜 두었을 때).
      const wait = state.raffle ? waitNode(state.raffle, winner, "cr-obs-wait") : null;
      if (wait) item.append(wait);
      if (chatLines) {
        // 당첨자 채팅: 둘까지는 최근 3줄, 더 많으면 최근 1줄. 크게 보기면 모두(창 높이만큼, 넘치면 스크롤).
        const chats = all ? winner.chats : winner.chats.slice(many ? -1 : -3);
        if (chats.length) {
          const lines = el("div", "cr-obs-chats");
          for (const chat of chats) {
            const line = el("p");
            line.append(...chatNodes(chat.msg, chat.emojis));
            lines.append(line);
          }
          item.append(lines);
        }
      }
      list.append(item);
    }
    return list;
  }

  // 당첨자: 당첨 순간 카드(팝오버)를 창 위에 띄우고 그 사람 채팅을 보인다. 조작 창에서 카드를 닫으면 내려가고,
  // '닫은 당첨자 카드'가 '카드 보이기'·'채팅도 같이 보이기'면 닫은 당첨자도 창 안(참여자 목록 위)에 남는다.
  function renderObsWinners(stage, snap) {
    const show = raffleListNow();
    const sig = `${show}#${state.obsTransparent}#${winnerColumns(snap.winners.length)}#${state.obsWinnerChats}#${state.obsCardChats}#${state.obsFocus}#${snap.autoRedrawSec}#${snap.winners.map((w) => `${obsName(w)}:${w.chats.length}:${w.fresh}:${w.card}:${w.waitFrom}:${w.autoStopped}:${w.pausedAt}:${w.waitOff}`).join("|")}`;
    if (stage.dataset.sig === sig) return;
    stage.dataset.sig = sig;
    // 나타나는 효과는 뽑기마다 한 번만(당첨자 채팅이 올 때마다 다시 그려도 반복하지 않게).
    const animate = state.winnersShownSeq[snap.id] !== snap.drawSeq;
    state.winnersShownSeq[snap.id] = snap.drawSeq;
    // 카드를 누르면 닫을 수 있게 당첨자 번호를 붙인다.
    const indexed = snap.winners.map((winner, index) => ({ ...winner, index }));
    const open = indexed.filter((winner) => winner.card);
    // 닫은 당첨자 카드(창 안에 남긴 것)도 누르면 크게 볼 수 있게 번호를 붙인다.
    // 닫은 당첨자 카드: 카드 숨김 | 카드 보이기(닉네임만) | 채팅도 같이 보이기.
    // 지난 추첨을 다시 띄우면 당첨자를 늘 창 안 카드로 보인다(그 추첨의 팝오버는 띄우지 않는다).
    // 목록 '당첨자만'이면 닫은 카드를 '카드 숨김'으로 두었어도 창 안에 남기고(당첨자 목록이 되게), '참여자만'이면 남기지 않는다.
    const keepClosed = show === "winners" || (show === "all" && (state.obsWinnerChats !== "hide" || snap.isHistory));
    const kept = keepClosed ? indexed.filter((winner) => !winner.card) : [];
    if (kept.length) {
      // 창 안에 남긴 당첨자가 많으면(30명 넘게) 카드 대신 이름 칩으로(본문이 너무 길어져 전체가 작게 줄지 않게).
      const many = kept.length > KEPT_COMPACT_MIN;
      const keptList = winnerCards(kept, { chats: state.obsWinnerChats === "chats" && !many, animate: false, reuse: cardReuseMap(stage) });
      keptList.classList.toggle("is-compact", many);
      stage.replaceChildren(keptList);
    }
    else if (show === "winners" && !snap.winners.length) stage.replaceChildren(el("p", "cr-obs-empty", "아직 당첨자가 없습니다"));
    else stage.replaceChildren();
    // 크게 보기는 닫은 당첨자도 된다(창 안 카드·참여자 칩을 눌렀을 때).
    const focusedAny = indexed.find((winner) => winner.index === state.obsFocus);
    if (!open.length && !focusedAny) {
      state.obsFocus = -1;
      removeObsPopover();
      return;
    }
    let pop = $("cpObs").querySelector(".cr-obs-pop");
    if (!pop) {
      const stashed = obsPopStash.get(snap.id);
      if (stashed) {
        obsPopStash.delete(snap.id);
        pop = stashed;
        pop.classList.add("no-rise");
      } else {
        pop = el("div", "cr-obs-pop");
        pop.setAttribute("aria-live", "polite");
      }
      pop.dataset.raffleId = snap.id;
      $("cpObs").append(pop);
    }
    // 크게 보기: 누른 카드 하나만 크게, 채팅은 모두(창 높이만큼, 넘치면 스크롤). 한 번 더 누르거나 바깥을 누르면 작게, 닫기 단추는 닫기.
    const focused = focusedAny;
    if (!focused) state.obsFocus = -1;
    pop.classList.toggle("is-focus", Boolean(focused));
    if (focused) {
      const list = winnerCards([focused], { chats: true, animate: false, all: true });
      const card = list.firstElementChild;
      card.classList.add("is-focus");
      const close = el("button", "cr-obs-close");
      close.innerHTML = X_ICON;
      close.type = "button";
      close.dataset.closeCard = String(focused.index);
      close.setAttribute("aria-label", "당첨자 카드 닫기");
      card.append(close);
      pop.replaceChildren(list);
      const chats = card.querySelector(".cr-obs-chats");
      if (chats) chats.scrollTop = chats.scrollHeight;
    } else {
      const cards = winnerCards(open, { chats: state.obsCardChats && open.length <= RAFFLE.SLOT_MAX, animate, closable: true, reuse: cardReuseMap(pop) });
      // 한 번에 아주 많이 뽑으면(50명 넘게) 카드 대신 촘촘한 이름 칩으로 보인다.
      cards.classList.toggle("is-compact", open.length > RAFFLE.SLOT_MAX);
      // 두 장 이상이면 한꺼번에 내리는 '모두 닫기'.
      if (open.length >= 2) {
        const all = el("button", "cr-obs-close-all");
        all.type = "button";
        all.dataset.closeAllCards = "1";
        all.innerHTML = `${X_ICON}<span>모두 닫기</span>`;
        // 카드 묶음 바로 위 오른쪽에 둔다(창 구석에 두면 OBS 제목 줄과 겹친다).
        const group = el("div", "cr-obs-pop-group");
        group.append(all, cards);
        pop.replaceChildren(group);
      } else {
        pop.replaceChildren(cards);
      }
    }
    markObsPopChanged(pop);
  }

  // OBS 창에서 당첨자 카드를 누르면 그 카드만 크게(채팅 모두) 보인다. 크게 본 카드는 한 번 더 누르거나 바깥을 누르면
  // 작게 돌아가고, 닫기 단추를 누르면 닫는다.
  if (VIEW === "obs") {
    document.addEventListener("click", async (event) => {
      // 조작 줄: 고르는 칸 열고 닫기, 바깥을 누르면 닫기
      const menu = event.target.closest?.("[data-obs-menu]");
      if (menu) {
        if (!menu.disabled) {
          state.obsMenuOpen = state.obsMenuOpen === menu.dataset.obsMenu ? "" : menu.dataset.obsMenu;
          renderObsControls();
        }
        return;
      }
      if (state.obsMenuOpen && !event.target.closest?.(".cp-obs-ctl-list, .cp-obs-ctl-pop")) {
        state.obsMenuOpen = "";
        renderObsControls();
      }
      const ctl = event.target.closest?.("[data-obs-ctl]");
      if (ctl) {
        if (!ctl.disabled) await runObsControl(ctl.dataset.obsCtl);
        return;
      }
      // 지난 것 탭
      const tab = event.target.closest?.("[data-obs-tab]");
      if (tab) {
        accept(await send({ type: "chatPoll:cmd", cmd: "obsShowHistory", kind: tab.dataset.obsTabKind, id: tab.dataset.obsTab }));
        render();
        return;
      }
      // 지난 것을 보이는 중에는 크게 보기(이 창 안)만 하고, 지금 투표·추첨을 바꾸는 명령은 보내지 않는다.
      if (obsViewingHistory() && event.target.closest?.(".cp-obs-voters > span[data-vid], [data-close-all-cards], [data-close-all-spots], [data-close-spot]")) return;
      // 당첨자 카드 모두 닫기
      if (event.target.closest?.("[data-close-all-cards]")) {
        state.obsFocus = -1;
        $("cpObs").querySelector(".cr-obs-pop:not(.is-poll)")?.remove();
        $("cpObs").querySelector(".cr-obs-stage")?.removeAttribute("data-sig");
        accept(await send({ type: "chatPoll:cmd", cmd: "raffleCard", index: -1, open: false }));
        render();
        return;
      }
      // 투표자 채팅 카드 모두 닫기
      if (event.target.closest?.("[data-close-all-spots]")) {
        state.pollFocus = 0;
        $("cpObs").querySelector(".cr-obs-pop.is-poll")?.remove();
        accept(await send({ type: "chatPoll:cmd", cmd: "pollSpotlightClear" }));
        render();
        return;
      }
      // 투표 채팅 카드가 한 장뿐이면(크게 보기 전) 카드 바깥을 누르면 닫는다(그 사람만 채팅 보기에서 뺀다).
      const pollPop = event.target.closest?.(".cr-obs-pop.is-poll:not(.is-focus)");
      if (pollPop && !event.target.closest(".cr-obs-winner, .cr-obs-close-all")) {
        const cards = pollPop.querySelectorAll(".cp-obs-spot[data-vid]");
        if (cards.length === 1) {
          state.pollFocus = 0;
          accept(await send({ type: "chatPoll:cmd", cmd: "pollSpotlightRemove", vid: Number(cards[0].dataset.vid) }));
          render();
        }
        return;
      }
      // 당첨자 카드가 한 장뿐이면(크게 보기 전) 카드 바깥을 누르면 그 카드를 내린다(투표 채팅 카드와 같이).
      const rafflePop = event.target.closest?.(".cr-obs-pop:not(.is-poll):not(.is-focus)");
      if (rafflePop && !event.target.closest(".cr-obs-winner, .cr-obs-close-all")) {
        const cards = rafflePop.querySelectorAll(".cr-obs-winner[data-index]");
        if (cards.length === 1) {
          state.obsFocus = -1;
          $("cpObs").querySelector(".cr-obs-stage")?.removeAttribute("data-sig");
          accept(await send({ type: "chatPoll:cmd", cmd: "raffleCard", index: Number(cards[0].dataset.index), open: false }));
          render();
        }
        return;
      }
      // 크게 보기에서 카드 바깥(어두운 막)을 누르면 크게 본 카드를 누른 것처럼 작게 돌린다.
      const pop = event.target.closest?.(".cr-obs-pop.is-focus");
      if (pop && !event.target.closest(".cr-obs-winner, .cr-obs-close-all")) {
        pop.querySelector(".cr-obs-winner.is-focus")?.click();
        return;
      }
      // 투표: 닉네임 칩 → 그 사람 채팅 카드 켜고 끄기, 카드 → 크게, 크게 본 카드·닫기 단추 → 닫기.
      const voterChip = event.target.closest?.(".cp-obs-voters > span[data-vid]");
      if (voterChip) {
        accept(await send({ type: "chatPoll:cmd", cmd: "pollSpotlight", vid: Number(voterChip.dataset.vid) }));
        render();
        return;
      }
      const spotClose = event.target.closest?.("[data-close-spot]");
      const spotCard = event.target.closest?.(".cr-obs-pop .cp-obs-spot[data-vid]");
      if (spotClose || spotCard) {
        const vid = Number(spotClose ? spotClose.dataset.closeSpot : spotCard.dataset.vid);
        if (!spotClose) {
          // 카드 누르기: 작은 카드면 크게, 크게 본 카드면 다시 작게(닫지 않는다 — 닫기는 닫기 단추).
          state.pollFocus = spotCard.classList.contains("is-focus") ? 0 : vid;
          render();
          return;
        }
        state.pollFocus = 0;
        accept(await send({ type: "chatPoll:cmd", cmd: "pollSpotlightRemove", vid }));
        render();
        return;
      }
      const closeButton = event.target.closest?.("[data-close-card]");
      // 당첨자 카드(팝오버·창 안에 남긴 카드) 또는 참여자 목록의 당첨자 칩
      const item = event.target.closest?.(".cr-obs-winner[data-index]");
      const wonChip = event.target.closest?.(".cr-obs-entrant-list > span[data-won]");
      if (!closeButton && !item && !wonChip) return;
      const stage = $("cpObs").querySelector(".cr-obs-stage");
      const index = closeButton ? Number(closeButton.dataset.closeCard) : item ? Number(item.dataset.index) : Number(wonChip.dataset.won) - 1;
      const focusedNow = Boolean(item?.classList.contains("is-focus") || (closeButton && closeButton.closest(".is-focus")));
      if (!closeButton && !focusedNow) {
        // 크게 보기
        state.obsFocus = index;
        stage?.removeAttribute("data-sig");
        render();
        return;
      }
      // 크게 보던 카드를 한 번 더 누르면 작게 돌린다(닫지 않는다).
      state.obsFocus = -1;
      stage?.removeAttribute("data-sig");
      if (!closeButton) {
        render();
        return;
      }
      // 닫기 단추: 띄워 둔 카드면 내리고, 이미 닫은 카드면 크게 보기만 끝낸다.
      // 지난 추첨을 보이는 중이면 크게 보기만 끝낸다(지금 추첨의 카드를 건드리지 않는다).
      const open = !obsViewingHistory() && state.raffle?.winners?.[index]?.card;
      if (open) {
        accept(await send({ type: "chatPoll:cmd", cmd: "raffleCard", index, open: false }));
      }
      render();
    });
  }

  // OBS 투표 창: 고른 투표자 채팅 카드(팝오버). 결과를 가리면 항목은 숨긴다. 카드를 누르면 크게(채팅 모두),
  // 크게 본 카드를 한 번 더 누르면 작게 돌아가고, 닫기 단추를 누르면 닫는다(그 사람만 채팅 보기에서 뺀다).
  function renderPollSpotlight(snap) {
    const people = snap.spotlight || [];
    let pop = $("cpObs").querySelector(".cr-obs-pop.is-poll");
    if (!people.length) {
      state.pollFocus = 0;
      pop?.remove();
      return;
    }
    const focused = people.find((person) => person.vid === state.pollFocus);
    if (!focused) state.pollFocus = 0;
    const shown = focused ? [focused] : people;
    const sig = `poll#${state.obsTransparent}#${state.obsHide}#${state.pollFocus}#${winnerColumns(shown.length)}#${shown.map((p) => `${p.vid}:${p.option}:${p.chats.length}`).join("|")}`;
    if (pop && pop.dataset.sig === sig) return;
    if (!pop) {
      pop = el("div", "cr-obs-pop is-poll");
      $("cpObs").append(pop);
    }
    pop.dataset.sig = sig;
    pop.classList.toggle("is-focus", Boolean(focused));
    const list = el("div", `cr-obs-winners${shown.length === 1 ? " is-single" : ""}`);
    list.style.setProperty("--cols", String(winnerColumns(shown.length)));
    for (const person of shown) {
      const item = el("div", `cr-obs-winner cp-obs-spot${focused ? " is-focus" : ""}`);
      item.dataset.vid = String(person.vid);
      const option = person.option >= 0 ? snap.options[person.option] : null;
      if (option && !state.obsHide) {
        const label = el("em", "", `${optionKey(snap, option, person.option)} ${option.label}`);
        label.style.color = ENGINE.optionColor(person.option, state.obsBg === "chroma");
        item.append(label);
      }
      const name = voterNode("div", person, { allowReal: state.obsTransparent });
      name.classList.add("cr-obs-winner-name");
      item.append(name);
      const chats = focused ? person.chats : person.chats.slice(shown.length > 2 ? -1 : -3);
      if (chats.length) {
        const lines = el("div", "cr-obs-chats");
        for (const chat of chats) {
          const line = el("p");
          line.append(...chatNodes(chat.msg, chat.emojis));
          lines.append(line);
        }
        item.append(lines);
      }
      // 카드마다 닫기 단추(여러 장일 때도 바로 닫는다).
      const close = el("button", `cr-obs-close${focused ? "" : " is-small"}`);
      close.type = "button";
      close.innerHTML = X_ICON;
      close.dataset.closeSpot = String(person.vid);
      close.setAttribute("aria-label", "채팅 카드 닫기");
      item.append(close);
      list.append(item);
    }
    // 두 장 이상이면 한꺼번에 닫는 '모두 닫기'(추첨 당첨자 카드와 같은 자리: 카드 묶음 위 오른쪽).
    if (!focused && shown.length >= 2) {
      const all = el("button", "cr-obs-close-all");
      all.type = "button";
      all.dataset.closeAllSpots = "1";
      all.innerHTML = `${X_ICON}<span>모두 닫기</span>`;
      const group = el("div", "cr-obs-pop-group");
      group.append(all, list);
      pop.replaceChildren(group);
    } else {
      pop.replaceChildren(list);
    }
    markObsPopChanged(pop);
    if (focused) {
      const chats = pop.querySelector(".cr-obs-chats");
      if (chats) chats.scrollTop = chats.scrollHeight;
    }
  }

  // 떼어 둔 당첨자 카드 묶음(추첨 id → 요소). 지난 탭과 지금 탭을 오갈 때 다시 만들지 않는다.
  const obsPopStash = new Map();
  function removeObsPopover() {
    const pop = $("cpObs")?.querySelector(".cr-obs-pop");
    if (!pop) return;
    pop.remove();
    if (pop.dataset.raffleId && !pop.classList.contains("is-poll")) {
      obsPopStash.set(pop.dataset.raffleId, pop);
      while (obsPopStash.size > 4) obsPopStash.delete(obsPopStash.keys().next().value);
    }
  }

  // ── 테마: 기본은 치지직 라이트·다크를 따른다. 머리의 버튼으로 라이트·다크를 정할 수도 있다. ──
  function applyTheme() {
    const mode = state.themeMode;
    const theme = mode === "auto" ? state.chzzkTheme : mode;
    if (document.documentElement.dataset.theme !== theme) document.documentElement.dataset.theme = theme;
    const button = $("cpTheme");
    if (!button) return;
    const label = mode === "auto" ? `테마: 치지직 따라가기(${theme === "dark" ? "다크" : "라이트"})` : `테마: ${mode === "dark" ? "다크" : "라이트"}`;
    // 말풍선은 직접 그린다(기본 title 말풍선 대신, chatPollPage.css [data-tip]).
    button.dataset.tip = `${label} · 눌러서 바꾸기`;
    button.removeAttribute("title");
    button.setAttribute("aria-label", label);
    button.dataset.themeMode = mode;
  }

  // ── 조작 창 그리기 ─────────────────────────────────────────────────────
  // ── 접기 묶음(자세한 설정·추첨 옵션·보기 설정·OBS 모양 설정): 펼침 상태는 이 브라우저에 기억 ──
  // 한 번 정해 두면 되는 설정은 접고, 켜진 것만 요약 칩으로 보인다(방송 중에 보는 화면을 단순하게).
  const FOLDS_KEY = "cheeseChatPollFolds";
  const foldOpen = (() => {
    try {
      const raw = JSON.parse(localStorage.getItem(FOLDS_KEY) || "{}");
      return raw && typeof raw === "object" ? raw : {};
    } catch {
      return {};
    }
  })();
  function syncFolds() {
    for (const fold of document.querySelectorAll("[data-fold]")) {
      const open = foldOpen[fold.dataset.fold] === true;
      fold.classList.toggle("is-open", open);
      const body = fold.querySelector(":scope > .cp-fold-body");
      if (body.hidden === open) body.hidden = !open;
      fold.querySelector(":scope > .cp-fold-toggle").setAttribute("aria-expanded", String(open));
    }
  }
  if (VIEW !== "obs") {
    document.addEventListener("click", (event) => {
      const toggle = event.target.closest?.(".cp-fold-toggle");
      if (!toggle) return;
      const key = toggle.closest("[data-fold]").dataset.fold;
      foldOpen[key] = !foldOpen[key];
      try {
        localStorage.setItem(FOLDS_KEY, JSON.stringify(foldOpen));
      } catch {}
      syncFolds();
      scheduleControlFit();
    });
  }

  // 요약 칩
  function setSummary(node, chips) {
    if (!node) return;
    const key = chips.join("|");
    if (node.dataset.key === key) return;
    node.dataset.key = key;
    node.replaceChildren(...chips.map((text) => el("span", "cp-fold-chip", text)));
  }

  function secondsText(sec) {
    if (sec % 60 === 0) return `${sec / 60}분`;
    return sec > 60 ? `${Math.floor(sec / 60)}분 ${sec % 60}초` : `${sec}초`;
  }

  // 추첨 옵션 요약: 기본값과 다른 것만(없으면 '기본').
  function raffleOptionChips(filters = {}, autoRedrawSec = 0, seqMode = "off", skipEarly = false) {
    const chips = [];
    if (filters.streamer) chips.push("스트리머 포함");
    if (filters.managers === false) chips.push("매니저 제외");
    if (filters.bots === false) chips.push("채팅봇 제외");
    if (filters.subscribersOnly) chips.push(subMonthText(filters));
    if (filters.excludeDrawn === false) chips.push("뽑힌 사람도 다시");
    if (filters.excludePrevious) chips.push("이전 당첨자 제외");
    if (autoRedrawSec > 0) chips.push(`채팅 없으면 ${secondsText(autoRedrawSec)} 뒤 다시 뽑기`);
    if (autoRedrawSec > 0 && skipEarly) chips.push("켜기 전 당첨자 빼기");
    if (autoRedrawSec > 0 && seqMode === "auto") chips.push("한 명씩(자동)");
    if (autoRedrawSec > 0 && seqMode === "manual") chips.push("한 명씩(직접)");
    return chips.length ? chips : ["기본"];
  }

  function renderFoldSummaries() {
    if (state.raffle) setSummary($("crOptionsSummary"), raffleOptionChips(state.raffle.filters, state.raffle.autoRedrawSec || 0, state.raffle.seq?.mode, state.raffle.redrawSkipEarly === true));
    setSummary($("cpViewSummary"), [`채팅창 카드 ${state.cardShow ? "보이기" : "숨기기"}`, state.closeMode === "close" ? "닫을 때 모두 닫기" : "닫을 때 물어보기"]);
    const size = state.obsSize === "custom" ? `${state.obsCustom.width}x${state.obsCustom.height}` : { small: "작게", normal: "보통", large: "크게" }[state.obsSize] || "보통";
    const bg = { dark: "어두운 카드", light: "밝은 카드", chroma: "크로마키" }[state.obsBg] || "어두운 카드";
    const obs = state.tab === "raffle"
      ? [size, bg, state.raffleReveal === "instant" ? "바로 발표" : "한 명씩 슬롯", { hide: "닫은 카드 숨김", card: "닫은 카드 보이기", chats: "닫은 카드·채팅 보이기" }[state.obsWinnerChats] || "닫은 카드 숨김"]
      : [{ bars: "막대", strip: "띠", pie: "파이" }[state.obsLayout] || "막대", size, bg, { off: "투표자 숨기기", recent: "투표자 최근 6명", all: "투표자 모두" }[state.obsVoters] || "투표자 숨기기"];
    setSummary($("cpObsSummary"), obs);
  }

  function renderControl() {
    syncFolds();
    renderFoldSummaries();
    $("cpControl").hidden = false;
    applyTheme();
    setText($("cpLink"), state.connected
      ? state.allowed
        ? "내 방송 연결됨"
        : "내 방송이 아님"
      : "치지직 탭 없음");
    $("cpLink").classList.toggle("is-ok", state.connected && state.allowed);
    let notice = "";
    if (!state.connected) {
      notice = "연결된 치지직 탭이 닫혔거나 다른 곳으로 옮겼습니다. 내 방송 라이브 화면(또는 팝업 채팅)의 '투표' 버튼으로 다시 열어 주세요.";
    } else if (!state.enabled) {
      notice = "설정 › 채팅 › 채팅 투표·추첨을 켜면 쓸 수 있습니다.";
    } else if (!state.allowed) {
      notice = "채팅 투표·추첨은 로그인한 계정의 방송(내 방송)에서만 쓸 수 있습니다.";
    }
    setText($("cpNotice"), notice);
    $("cpNotice").hidden = !notice;
    const usable = state.connected && state.allowed;
    // 투표 | 추첨 탭: 왼쪽 열만 바뀐다(보기 설정·OBS 는 같이 쓴다).
    const tab = state.tab;
    for (const button of document.querySelectorAll("[data-kind-tab]")) {
      const selected = button.dataset.kindTab === tab;
      button.setAttribute("aria-selected", String(selected));
      // 다른 탭에서 진행 중인 것이 있으면 점으로 알린다.
      const kind = button.dataset.kindTab;
      const live = kind === "poll" ? Boolean(state.snapshot && isRunning(state.snapshot)) : Boolean(state.raffle && isCollecting(state.raffle));
      button.classList.toggle("is-live", live);
    }
    const pollTab = tab === "poll";
    const showForm = pollTab && usable && (!state.snapshot || state.showForm);
    $("cpForm").hidden = !showForm;
    $("cpResult").hidden = !pollTab || !state.snapshot || showForm;
    if (showForm) renderForm();
    if (pollTab && state.snapshot && !showForm) renderResult();
    // 항목별 투표자 카드(넓으면 왼쪽 열 아래): 진행·결과 화면에서만, 조작 창 결과를 가리면 숨긴다.
    $("cpVotersSection").hidden = !pollTab || !state.snapshot || showForm || state.hideControl || Boolean(state.snapshot?.anonymous);
    const raffleTab = tab === "raffle";
    const showRaffleForm = raffleTab && usable && (!state.raffle || state.showRaffleForm);
    $("crForm").hidden = !showRaffleForm;
    $("crResult").hidden = !raffleTab || !state.raffle || showRaffleForm;
    if (showRaffleForm) renderRaffleForm();
    if (raffleTab && state.raffle && !showRaffleForm) renderRaffleResult();
    if (!raffleTab || !state.raffle || showRaffleForm) {
      $("crWinnersSection").hidden = true;
      $("crEntrantsSection").hidden = true;
    }
    // 진행·결과 화면이면 넓은 창에서 세 열(결과 | 투표자·당첨자 | 설정).
    // 만들기 화면은 만들기만 가운데에(머리줄 결과 가리기·보기 설정·OBS 결과 창·지난 기록은 숨긴다 — 옵션 질문에서 정한다).
    document.querySelector(".cp-columns")?.classList.toggle("is-result", !$("cpResult").hidden || !$("crResult").hidden);
    placeFeatured();
    $("cpControl").classList.toggle("is-create", !$("cpForm").hidden || !$("crForm").hidden);
    scheduleControlMinWidth();
    $("cpOpenObsOnStart").checked = state.draft.obsOnStart !== false;
    for (const button of document.querySelectorAll("[data-obs-layout]")) {
      button.setAttribute("aria-pressed", String(button.dataset.obsLayout === state.obsLayout));
    }
    for (const button of document.querySelectorAll("[data-obs-size]")) {
      button.setAttribute("aria-pressed", String(button.dataset.obsSize === state.obsSize));
    }
    // '직접' 창 크기 칸과 지금 다루는 종류(OBS 결과 창 설정은 투표·추첨이 따로).
    $("cpObsCustom").hidden = state.obsSize !== "custom";
    if (document.activeElement !== $("cpObsCustomW")) $("cpObsCustomW").value = String(state.obsCustom.width);
    if (document.activeElement !== $("cpObsCustomH")) $("cpObsCustomH").value = String(state.obsCustom.height);
    for (const input of [$("cpObsCustomW"), $("cpObsCustomH")]) syncSpinButtons(input);
    setText($("cpObsKind"), state.tab === "raffle" ? "추첨용" : "투표용");
    for (const button of document.querySelectorAll("[data-obs-bg]")) {
      button.setAttribute("aria-pressed", String(button.dataset.obsBg === state.obsBg));
    }
    const hideOf = { control: state.hideControl, card: state.hideCard, obs: state.obsHide };
    for (const button of document.querySelectorAll("[data-hide-target]")) {
      button.setAttribute("aria-pressed", String(hideOf[button.dataset.hideTarget] === true));
    }
    for (const button of document.querySelectorAll("[data-card-show]")) {
      button.setAttribute("aria-pressed", String((button.dataset.cardShow === "on") === state.cardShow));
    }
    for (const button of document.querySelectorAll("[data-obs-tabs]")) {
      button.setAttribute("aria-pressed", String((button.dataset.obsTabs === "on") === state.obsTabs));
    }
    renderHistory();
    setText($("cpObsTabsLabel"), state.tab === "raffle" ? "지난 추첨 탭" : "지난 투표 탭");
    // 이전 추첨 당첨자 기억 지우기: 기억해 둔 사람이 있을 때만. 한 번 누르면 '한 번 더 누르면 지웁니다'로 묻는다.
    for (const button of document.querySelectorAll("[data-prev-clear]")) {
      button.hidden = !state.previousCount;
      if (!button.dataset.armed) setText(button, `이전 추첨 당첨자 기억 지우기 (${state.previousCount}명)`);
    }
    for (const button of document.querySelectorAll("[data-close-mode]")) {
      button.setAttribute("aria-pressed", String(button.dataset.closeMode === state.closeMode));
    }
    for (const button of document.querySelectorAll("[data-obs-voters]")) {
      button.setAttribute("aria-pressed", String(button.dataset.obsVoters === state.obsVoters));
    }
    for (const button of document.querySelectorAll("[data-obs-runner]")) {
      button.setAttribute("aria-pressed", String(button.dataset.obsRunner === state.obsRunner));
    }
    for (const button of document.querySelectorAll("[data-obs-list]")) {
      button.setAttribute("aria-pressed", String(button.dataset.obsList === state.obsListMode));
    }
    for (const button of document.querySelectorAll("[data-obs-controls]")) {
      button.setAttribute("aria-pressed", String((button.dataset.obsControls === "on") === state.obsControls));
    }
    for (const button of document.querySelectorAll("[data-raffle-reveal]")) {
      button.setAttribute("aria-pressed", String(button.dataset.raffleReveal === state.raffleReveal));
    }
    for (const button of document.querySelectorAll("[data-card-chats]")) {
      button.setAttribute("aria-pressed", String((button.dataset.cardChats === "on") === state.obsCardChats));
    }
    for (const button of document.querySelectorAll("[data-copy-marker]")) {
      button.setAttribute("aria-pressed", String(button.dataset.copyMarker === state.copy.marker));
    }
    $("crCopyCustom").hidden = state.copy.marker !== "custom";
    if (document.activeElement !== $("crCopyCustom")) $("crCopyCustom").value = state.copy.custom;
    for (const button of document.querySelectorAll("[data-winner-chats]")) {
      button.setAttribute("aria-pressed", String(button.dataset.winnerChats === state.obsWinnerChats));
    }
    for (const button of document.querySelectorAll("[data-raffle-list]")) {
      button.setAttribute("aria-pressed", String(button.dataset.raffleList === state.raffleList));
    }
    $("cpObsSplit")?.classList.toggle("is-on", state.raffleList === "split");
    setText($("cpOpenObs"), state.tab === "raffle" ? state.raffleList === "split" ? "추첨 OBS 창 두 개 열기(당첨자·참여자)" : "추첨 OBS 창 열기" : "투표 OBS 창 열기");
    // 그 탭에서만 쓰는 설정(투표: 결과 가리기·OBS 모양·항목별 투표자 / 추첨: 추첨 연출).
    for (const field of document.querySelectorAll("[data-kind-only]")) field.hidden = field.dataset.kindOnly !== state.tab;
    setText($("cpObsScaleValue"), `${state.obsScale}%`);
    document.querySelector('[data-obs-scale="down"]').disabled = state.obsScale <= OBS_SCALE_MIN;
    document.querySelector('[data-obs-scale="up"]').disabled = state.obsScale >= OBS_SCALE_MAX;
    scheduleControlFit();
  }

  // ── 지난 투표·추첨(조작 창) ─────────────────────────────────────────────
  function renderHistory() {
    const kind = state.tab === "raffle" ? "raffle" : "poll";
    const items = state.history[kind] || [];
    const section = $("cpHistorySection");
    section.hidden = !items.length;
    if (!items.length) return;
    setText($("cpHistoryTitle"), kind === "raffle" ? "지난 추첨" : "지난 투표");
    const clearAll = document.querySelector("[data-history-clear]");
    if (clearAll.dataset.kind !== kind) {
      clearAll.dataset.kind = kind;
      confirmReset(clearAll);
    }
    const shownId = state.obsShow[kind]?.id || "";
    const list = $("cpHistoryList");
    const sig = `${kind}#${shownId}#${items.map((item) => `${item.id}:${item.summary}`).join("|")}`;
    if (list.dataset.sig === sig) return;
    list.dataset.sig = sig;
    list.replaceChildren(
      ...items.map((item) => {
        const li = el("li", "cp-history-item");
        li.classList.toggle("is-shown", item.id === shownId);
        const text = el("div", "cp-history-text");
        text.append(el("strong", "", item.title), el("small", "", `${clockText(item.at)} · ${item.summary}`));
        const button = el("button", `cp-button cp-history-show${item.id === shownId ? " is-on" : ""}`, item.id === shownId ? "OBS에서 내리기" : "OBS에 띄우기");
        button.type = "button";
        button.dataset.historyShow = item.id;
        button.setAttribute("aria-pressed", String(item.id === shownId));
        // 지우기: 두 번 눌러 지운다(만들기 첫 질문의 지난 설정 지우기와 같다).
        const del = el("button", "cp-history-del");
        del.type = "button";
        del.dataset.historyDel = item.id;
        del.setAttribute("aria-label", `지난 기록 지우기: ${item.title || "제목 없음"}`);
        del.innerHTML = X_ICON;
        del.append(el("span", "cp-history-del-text", "지우기"));
        li.append(text, button, del);
        return li;
      }),
    );
  }

  // ── 조작 창 높이 ─────────────────────────────────────────────────────────
  // 항목을 늘리거나 '직접' 시간 조절판을 펴면 아래 단추 줄(투표 시작·지금 종료 등)이 창 밖으로 밀려 스크롤해야 보였다.
  // 필요한 높이가 늘었을 때만 창을 그만큼 늘린다(줄이지 않는다 — 사람이 줄인 창을 매번 되돌리지 않게, 늘어난 때만 본다).
  // 화면 아래를 넘으면 창을 위로 올리고, 화면 높이보다 크게는 늘리지 않는다. 팝업 창일 때만.
  let controlFitTimer = 0;
  let controlFitNeed = 0;
  function scheduleControlFit() {
    if (VIEW === "obs") return;
    clearTimeout(controlFitTimer);
    controlFitTimer = setTimeout(() => void fitControlWindowHeight(), 80);
  }

  function controlActionRow() {
    // 단계식 만들기: 지금 질문의 '다음'(마지막이면 '투표 시작') 줄
    if (!$("cpForm").hidden) return $("cpForm").querySelector(".cp-step.is-current .cp-step-actions, .cp-step.is-current .cp-actions");
    if (!$("crForm").hidden) return $("crForm").querySelector(".cp-step.is-current .cp-step-actions, .cp-step.is-current .cp-actions");
    if (!$("crResult").hidden) return $("crDraw").closest(".cp-actions");
    if ($("cpResult").hidden) return null;
    return [$("cpRunningActions"), $("cpEndedActions")].find((row) => !row.hidden) || null;
  }

  async function fitControlWindowHeight() {
    const row = controlActionRow();
    if (!row) return;
    const need = Math.ceil(row.getBoundingClientRect().bottom + window.scrollY + 18);
    const grew = need > controlFitNeed + 2;
    controlFitNeed = need;
    if (!grew || need <= window.innerHeight) return;
    try {
      const win = await chrome.windows.getCurrent();
      if (!win || win.type !== "popup" || win.state !== "normal") return;
      const availTop = screen.availTop ?? 0;
      const height = Math.min(screen.availHeight, window.outerHeight + (need - window.innerHeight));
      if (height <= window.outerHeight + 2) return;
      const update = { height };
      if (typeof win.top === "number" && win.top + height > availTop + screen.availHeight) {
        update.top = Math.max(availTop, availTop + screen.availHeight - height);
      }
      await chrome.windows.update(win.id, update);
    } catch {}
  }

  // ── 리모컨 창 최소 너비 ─────────────────────────────────────────────────
  // 창을 좁히면 머리줄(제목·투표|추첨·결과 가리기·연결 상태·창 닫기·테마)이 눌려 글자가 두 줄로 꺾였다.
  // 머리줄은 줄바꿈하지 않게 두고(CSS), 창 안쪽 너비가 머리줄 너비 + 좌우 여백보다 좁아지면 창을 그 너비로 되돌린다.
  // 머리줄 너비는 그때 보이는 칸을 재서 정한다(글꼴이 다른 OS 에서도 맞게). 실측(macOS): 투표 탭 674px(결과 가리기 칩 포함),
  // 추첨 탭·만들기 화면 406px. 좁은 추첨 탭에서 투표 결과 화면으로 바뀌면 그만큼 넓힌다. 팝업 창일 때만.
  function controlMinWidth() {
    const header = document.querySelector(".cp-header");
    if (!header || $("cpControl").hidden) return 0;
    const kids = [...header.children].filter((kid) => kid.getClientRects().length);
    const gap = parseFloat(getComputedStyle(header).columnGap) || 0;
    const width = kids.reduce((sum, kid) => sum + kid.getBoundingClientRect().width, 0) + gap * Math.max(0, kids.length - 1);
    return Math.ceil(width + 32 + 8);
  }

  let controlMinTimer = 0;
  async function keepControlMinWidth() {
    const need = controlMinWidth();
    if (!need || window.innerWidth >= need) return;
    try {
      const win = await chrome.windows.getCurrent();
      if (!win || win.type !== "popup" || win.state !== "normal") return;
      await chrome.windows.update(win.id, { width: window.outerWidth + (need - window.innerWidth) });
    } catch {}
  }

  function scheduleControlMinWidth() {
    if (VIEW === "obs") return;
    clearTimeout(controlMinTimer);
    controlMinTimer = setTimeout(() => void keepControlMinWidth(), 250);
  }
  if (VIEW !== "obs") window.addEventListener("resize", scheduleControlMinWidth);

  if (VIEW !== "obs" && typeof ResizeObserver === "function") {
    const observer = new ResizeObserver(() => scheduleControlFit());
    observer.observe($("cpForm"));
    observer.observe($("cpResult"));
    observer.observe($("crForm"));
    observer.observe($("crResult"));
  }

  // ── 설명 말풍선: '?' 단추에 마우스를 올리거나 포커스하면 창 안에 들어오게 띄운다(누르면 고정·해제) ──
  const tooltip = el("div", "cp-tooltip");
  tooltip.id = "cpTooltip";
  tooltip.setAttribute("role", "tooltip");
  tooltip.hidden = true;
  document.body.append(tooltip);
  let tooltipFor = null;
  let tooltipPinned = false;

  function showHelp(button) {
    if (tooltipFor && tooltipFor !== button) tooltipFor.removeAttribute("aria-expanded");
    tooltipFor = button;
    tooltip.textContent = button.dataset.help || "";
    tooltip.hidden = false;
    button.setAttribute("aria-describedby", "cpTooltip");
    const r = button.getBoundingClientRect();
    const t = tooltip.getBoundingClientRect();
    const left = Math.min(Math.max(8, r.left + r.width / 2 - t.width / 2), Math.max(8, window.innerWidth - t.width - 8));
    let top = r.bottom + 6;
    if (top + t.height > window.innerHeight - 8) top = Math.max(8, r.top - 6 - t.height);
    tooltip.style.left = `${Math.round(left)}px`;
    tooltip.style.top = `${Math.round(top)}px`;
  }

  function hideHelp() {
    if (tooltipFor) {
      tooltipFor.removeAttribute("aria-describedby");
      tooltipFor.removeAttribute("aria-expanded");
    }
    tooltipFor = null;
    tooltipPinned = false;
    tooltip.hidden = true;
  }

  // 말풍선: '?' 단추와 설명(data-help)이 붙은 단추·칩 모두.
  document.addEventListener("mouseover", (event) => {
    const button = event.target.closest?.("[data-help]");
    if (button && button !== tooltipFor) {
      tooltipPinned = false;
      showHelp(button);
    }
  });
  document.addEventListener("mouseout", (event) => {
    const button = event.target.closest?.("[data-help]");
    if (!button || button !== tooltipFor || tooltipPinned) return;
    if (button.contains(event.relatedTarget)) return;
    if (document.activeElement === button && button.matches(":focus-visible")) return;
    hideHelp();
  });
  document.addEventListener("focusin", (event) => {
    if (event.target.dataset?.help) showHelp(event.target);
  });
  document.addEventListener("focusout", (event) => {
    if (event.target === tooltipFor && !tooltipPinned) hideHelp();
  });
  document.addEventListener("click", (event) => {
    const button = event.target.closest?.(".cp-info");
    if (!button) {
      // OBS 창: 카드·닫기 단추를 누르면 그 단추가 다시 그려지거나 사라진다 → 말풍선도 내린다.
      if (tooltipPinned || (VIEW === "obs" && !tooltip.hidden)) hideHelp();
      return;
    }
    event.preventDefault();
    if (tooltipPinned && tooltipFor === button) {
      hideHelp();
      return;
    }
    showHelp(button);
    tooltipPinned = true;
    button.setAttribute("aria-expanded", "true");
  });
  window.addEventListener("scroll", () => { if (!tooltip.hidden) hideHelp(); }, { passive: true, capture: true });

  // ── OBS 설정 고르기 단추 미리보기 ──────────────────────────────────────
  // 리모컨 'OBS 결과 창' 설정의 고르기 단추에 마우스를 올리거나 포커스하면, 그 값이면 OBS 창이 어떻게 보이는지
  // 작은 화면(예시 그림, 3초쯤 되풀이하는 움직임)과 한 줄 설명을 단추 곁에 띄운다. 그림은 이름 없는 예시 칩만 쓴다.
  const OPV_SELECTOR = [
    "[data-obs-voters]", "[data-obs-runner]", "[data-obs-list]", "[data-obs-controls]",
    "[data-obs-tabs]", "[data-raffle-reveal]", "[data-winner-chats]", "[data-card-chats]", "[data-raffle-list]",
  ].map((sel) => `.cp-obs-settings ${sel}`).join(", ");

  const OPV_CAPTIONS = {
    obsVoters: { off: "항목별 투표율·표 수만 보여요", recent: "항목마다 최근에 투표한 6명이 바뀌어 가며 보여요", all: "항목마다 투표한 사람을 모두 보여요" },
    obsRunner: { cat: "남은 시간 진행 바 끝에서 고양이가 달려요", dog: "남은 시간 진행 바 끝에서 강아지가 달려요", off: "진행 바만 차올라요" },
    obsList: { shrink: "사람이 늘면 창에 다 들어가게 전체가 작아져요", scroll: "크기는 그대로, 목록 안에서 새 사람 쪽으로 넘어가요" },
    obsControls: { on: "창 맨 아래에 조작 단추 줄이 있어요(OBS 에서 잘라 낼 수 있어요)", off: "조작 단추 줄 없이 결과만 보여요" },
    obsTabs: { on: "위쪽 탭으로 지금 것과 지난 것을 바꿔 보여요", off: "탭 없이 지금 것만 보여요" },
    raffleReveal: { slot: "슬롯이 돌다 한 명씩 멈춰요", instant: "슬롯 없이 당첨자 카드가 한 번에 떠요" },
    winnerChats: { hide: "카드를 닫으면 창에서 사라져요", card: "닫은 카드는 참여자 명단 위에 닉네임만 남아요", chats: "닫은 카드도 명단 위에 채팅과 함께 남아요" },
    cardChats: { on: "당첨 카드 아래에 당첨자 채팅이 올라와요", off: "당첨 카드에 닉네임만 보여요" },
    // 만들기 '한 명씩' 질문에만 쓴다(리모컨 OBS 설정에는 없다).
    raffleList: {
      all: "창 안에 당첨자 카드와 참여자 명단을 함께 보여요",
      winners: "참여자 명단 없이 당첨자만 카드로 남겨요",
      entrants: "참여자 명단만, 당첨자는 노란 테두리로 보여요",
      split: "당첨자 창과 참여자 창을 따로 열어 OBS에 두 소스로 놓아요",
    },
    raffleSeq: { off: "정한 인원을 한 번에 뽑아요", auto: "당첨자가 채팅해 확정되면 3초 뒤 다음 한 명을 뽑아요", manual: "확정되면 '다음 한 명 뽑기'를 눌러 다음 사람을 뽑아요" },
  };

  function opvNode(tag, cls, children = []) {
    const node = el(tag, cls);
    node.append(...children);
    return node;
  }

  function opvChips(count, cls = "") {
    return Array.from({ length: count }, (_, i) => {
      const chip = el("i", `opv-chip ${cls}`.trim());
      chip.style.setProperty("--i", String(i));
      return chip;
    });
  }

  // 막대 두 줄(항목 색), 그 아래 투표자 칩(voters: off | recent | all)
  function opvBars(voters = "off") {
    return [0, 1].map((index) => {
      const row = opvNode("div", "opv-row", [opvNode("div", "opv-track", [el("i", "opv-fill")])]);
      row.style.setProperty("--c", ENGINE.optionColor(index));
      row.style.setProperty("--w", index ? "38%" : "62%");
      if (voters !== "off") row.append(opvNode("div", `opv-chips is-${voters}`, opvChips(voters === "all" ? 9 : 5)));
      return row;
    });
  }

  function opvCard(children, cls = "") {
    return opvNode("div", `opv-card ${cls}`.trim(), [el("b", "opv-title"), ...children]);
  }

  function optionPreview(field, value) {
    const screen = el("div", `opv-screen is-${field}-${value}`);
    if (field === "obsVoters") screen.append(opvCard(opvBars(value)));
    if (field === "obsRunner") {
      const fill = opvNode("div", "opv-pfill");
      if (value !== "off") {
        const runner = el("span", "opv-runner");
        runner.innerHTML = runnerSvg(value); // 위에서 만든 고정 그림만
        fill.append(runner);
      }
      screen.append(opvCard([opvNode("div", "opv-progress", [fill]), ...opvBars("off")]));
    }
    if (field === "obsList") {
      const list = opvNode("div", "opv-list", [opvNode("div", "opv-list-inner", opvChips(value === "scroll" ? 36 : 18))]);
      screen.append(opvCard([list], value === "scroll" ? "is-scroll" : "is-shrink"));
    }
    if (field === "obsControls") {
      screen.append(opvCard(opvBars("off")));
      if (value === "on") screen.append(opvNode("div", "opv-bar", opvChips(5, "is-btn")));
    }
    if (field === "obsTabs") {
      if (value === "on") screen.append(opvNode("div", "opv-tabs", [el("i", "opv-tab"), el("i", "opv-tab"), el("i", "opv-tab"), el("i", "opv-tab-on")]));
      screen.append(opvCard(opvBars("off"), value === "on" ? "is-tabbed" : ""));
    }
    if (field === "raffleReveal") {
      if (value === "slot") {
        const reel = (n) => opvNode("div", `opv-slot is-${n}`, [opvNode("div", "opv-reel", opvChips(7, "is-name"))]);
        screen.append(opvCard([opvNode("div", "opv-slots", [reel(1), reel(2)])]));
      } else {
        screen.append(opvCard([opvNode("div", "opv-pops", [opvNode("div", "opv-win", [el("i", "opv-win-name")]), opvNode("div", "opv-win", [el("i", "opv-win-name")])]), opvNode("div", "opv-confetti", opvChips(8, "is-dot"))]));
      }
    }
    if (field === "winnerChats") {
      const stage = opvNode("div", "opv-stage", value === "hide" ? [] : [opvNode("div", "opv-closed", [el("i", "opv-win-name"), ...(value === "chats" ? [el("i", "opv-line"), el("i", "opv-line is-short")] : [])])]);
      const pop = opvNode("div", "opv-bigwin", [el("i", "opv-win-name"), el("i", "opv-line"), el("i", "opv-line is-short")]);
      screen.append(opvCard([stage, opvNode("div", "opv-names", opvChips(8))]), pop);
    }
    if (field === "raffleList") {
      // 창 안 당첨자 카드(노란 상자)와 참여자 명단(칩, 당첨자는 노란 테두리). 두 창이면 창 두 개를 나란히.
      const keep = (n) => opvNode("div", "opv-keep", Array.from({ length: n }, (_, i) => {
        const card = opvNode("div", "opv-closed", [el("i", "opv-win-name")]);
        card.style.setProperty("--i", String(i));
        return card;
      }));
      const names = (n) => opvNode("div", "opv-names", opvChips(n).map((chip, i) => {
        if (i === 2 || i === 7) chip.classList.add("is-won");
        return chip;
      }));
      if (value === "split") {
        screen.append(opvNode("div", "opv-split", [opvCard([keep(2)], "is-half"), opvCard([names(10)], "is-half")]));
      } else {
        const parts = [];
        if (value !== "entrants") parts.push(keep(value === "winners" ? 3 : 2));
        if (value !== "winners") parts.push(names(value === "entrants" ? 16 : 10));
        screen.append(opvCard(parts));
      }
    }
    if (field === "raffleSeq") {
      // 당첨 카드 셋: 한 번에는 함께 뜨고, 한 명씩은 채팅(초록 줄)으로 확정된 뒤 다음 카드가 뜬다.
      const cards = [0, 1, 2].map(() => opvNode("div", "opv-win", [el("i", "opv-win-name"), el("i", "opv-line")]));
      const parts = [opvNode("div", "opv-seq", cards)];
      if (value === "auto") parts.push(opvNode("div", "opv-seq-timer", [el("i")]));
      if (value === "manual") parts.push(el("i", "opv-seq-next"));
      screen.append(opvCard(parts));
    }
    if (field === "cardChats") {
      const card = opvNode("div", "opv-bigwin is-stay", [el("i", "opv-win-name")]);
      if (value === "on") card.append(el("i", "opv-line is-a"), el("i", "opv-line is-b is-short"), el("i", "opv-line is-c"));
      screen.append(opvCard([opvNode("div", "opv-names", opvChips(8))]), card);
    }
    return screen;
  }

  const optionTip = el("div", "cp-opv");
  optionTip.id = "cpOptionPreview";
  optionTip.setAttribute("role", "tooltip");
  optionTip.hidden = true;
  document.body.append(optionTip);
  let optionTipFor = null;

  function optionPreviewOf(button) {
    for (const [field, values] of Object.entries(OPV_CAPTIONS)) {
      const value = button.dataset[field];
      if (value !== undefined && values[value]) return { field, value };
    }
    return null;
  }

  function showOptionPreview(button) {
    const found = optionPreviewOf(button);
    if (!found) return;
    hideHelp();
    optionTipFor = button;
    optionTip.replaceChildren(optionPreview(found.field, found.value), el("p", "cp-opv-cap", OPV_CAPTIONS[found.field][found.value]));
    optionTip.dataset.field = found.field;
    optionTip.hidden = false;
    const r = button.getBoundingClientRect();
    const t = optionTip.getBoundingClientRect();
    const left = Math.min(Math.max(8, r.left + r.width / 2 - t.width / 2), Math.max(8, window.innerWidth - t.width - 8));
    let top = r.bottom + 8;
    if (top + t.height > window.innerHeight - 8) top = Math.max(8, r.top - 8 - t.height);
    optionTip.style.left = `${Math.round(left)}px`;
    optionTip.style.top = `${Math.round(top)}px`;
  }

  function hideOptionPreview() {
    optionTipFor = null;
    optionTip.hidden = true;
    optionTip.replaceChildren();
  }

  if (VIEW === "control") {
    document.addEventListener("mouseover", (event) => {
      const button = event.target.closest?.(OPV_SELECTOR);
      if (button && button !== optionTipFor) showOptionPreview(button);
    });
    document.addEventListener("mouseout", (event) => {
      if (!optionTipFor || optionTipFor.contains(event.relatedTarget)) return;
      if (event.target.closest?.(OPV_SELECTOR) === optionTipFor) hideOptionPreview();
    });
    document.addEventListener("focusin", (event) => {
      const button = event.target.closest?.(OPV_SELECTOR);
      if (button && event.target.matches(":focus-visible")) showOptionPreview(button);
    });
    document.addEventListener("focusout", (event) => {
      if (event.target === optionTipFor) hideOptionPreview();
    });
    window.addEventListener("scroll", () => { if (!optionTip.hidden) hideOptionPreview(); }, { passive: true, capture: true });
  }

  // ── OBS 창 그리기 ──────────────────────────────────────────────────────
  // 방송에 잡히는 창: 투표자 이름은 옵션으로만, 투명 닉네임은 늘 번호 별칭. 크로마키면 초록 계열 색을 쓰지 않는다.
  const OBS_VOTERS_RECENT = 6;
  // OBS 모양: bars(막대) | strip(띠) | pie(도넛)
  function readObsLayout(value) {
    return value === "strip" || value === "pie" ? value : "bars";
  }

  function readObsRunner(value) {
    return value === "dog" || value === "off" ? value : "cat";
  }

  // ── OBS 남은 시간 진행 바(투표) ─────────────────────────────────────────
  // 제목 줄 아래 카드 폭 전체. 시간이 지날수록 차오르고(끝은 띠처럼 물결), 색은 남은 시간 글자와 같은 단계(초록·주황·빨강).
  // 끝에는 실루엣 고양이·강아지가 달린다(남은 시간이 적을수록 빨리). 제한 없음·종료·지난 투표는 숨긴다.
  // 화면은 1초마다 그리므로, 1초 뒤 위치를 목표로 1초 동안 곧게 움직여 끊김 없이 흐르게 한다.
  // 동물은 맥 RunCat 처럼 한 가지 색 실루엣 4장을 차례로 바꿔 보인다(뻗기 → 앞발 닿기 → 모으기 → 박차기).
  // 몸은 타원, 다리·꼬리는 둥근 선. 색은 글자색(currentColor)이라 카드 배경마다 맞는다.
  const RUNNER_FRAMES = [
    { body: [19, 12, 10.5, 3.8, -4], head: [31.5, 8.5], legs: [[27, 13.5, 35, 15.5], [26, 14, 33.5, 17.5], [11.5, 13.5, 4, 17], [12.5, 14, 5.5, 19]], tail: "M9 11Q4 9 2.5 4" },
    { body: [19, 12.6, 9.8, 4.1, 2], head: [30.5, 9.6], legs: [[26, 14.5, 29, 21.5], [25, 15, 27, 21.5], [12, 14.5, 7, 19.5], [13, 15, 9.5, 21]], tail: "M9 11.5Q4 10.5 2.6 6" },
    { body: [19.5, 11.6, 8, 4.8, 0], head: [29, 10], legs: [[25, 14.5, 23.5, 21.2], [24, 15, 21.8, 20.8], [14, 14.5, 16.2, 21.2], [15, 15, 18.2, 20.6]], tail: "M11.5 10.5Q6 8 5 3.5" },
    { body: [19, 11.8, 9.6, 4.2, -6], head: [30.5, 8.2], legs: [[26, 13, 31, 18], [25, 13.5, 28.5, 19.5], [12.5, 14, 9, 21.5], [13.5, 14.5, 12, 21.5]], tail: "M9.5 10.5Q4.5 8 3 3" },
  ];

  function runnerSvg(kind) {
    const head = ([x, y]) => (kind === "dog"
      // 강아지: 둥근 머리 + 앞으로 나온 주둥이 + 뒤로 늘어진 귀
      ? `<circle cx="${x}" cy="${y}" r="3.9"/><ellipse cx="${x + 3.7}" cy="${y + 1.3}" rx="2.7" ry="1.9"/><path d="M${x - 1.6} ${y - 3.5}Q${x - 6} ${y - 2.8} ${x - 5} ${y + 3.6}Q${x - 3.4} ${y + 3.2} ${x - 2.4} ${y + 0.6}Z"/>`
      // 고양이: 둥근 머리 + 뾰족 귀 둘
      : `<circle cx="${x}" cy="${y}" r="4.2"/><path d="M${x - 3.4} ${y - 2}L${x - 2.5} ${y - 7}L${x + 0.2} ${y - 3.9}ZM${x + 0.4} ${y - 4}L${x + 3.4} ${y - 6.8}L${x + 3.8} ${y - 1.8}Z"/>`);
    const frames = RUNNER_FRAMES.map((frame) => {
      const [cx, cy, rx, ry, rot] = frame.body;
      // 강아지 꼬리는 짧게 위로 선다.
      const tail = kind === "dog" ? `M${cx - rx + 1.5} ${cy - 1.5}l-3.2 -5.2` : frame.tail;
      const legs = frame.legs.map(([x1, y1, x2, y2]) => `<path class="cp-run-leg" d="M${x1} ${y1}L${x2} ${y2}"/>`).join("");
      return `<g class="cp-run-f"><path class="cp-run-tail" d="${tail}"/><ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" transform="rotate(${rot} ${cx} ${cy})"/>${head(frame.head)}${legs}</g>`;
    });
    return `<svg viewBox="0 0 40 24" aria-hidden="true">${frames.join("")}</svg>`;
  }

  function updateObsProgress(card, snap) {
    // 막대·파이는 제목 줄(.cp-obs-top) 아래, 띠는 한 줄(제목·띠·남은 시간) 아래(줄을 꽉 채워 다음 줄로).
    const top = card.querySelector(":scope > .cp-obs-top") || card.querySelector(":scope > .cp-obs-strip-side");
    if (!top) return;
    let bar = card.querySelector(":scope > .cp-obs-progress");
    if (!bar) {
      bar = el("div", "cp-obs-progress");
      bar.setAttribute("aria-hidden", "true");
      const fill = el("div", "cp-obs-progress-fill");
      fill.append(el("span", "cp-obs-runner"));
      bar.append(fill);
      top.after(bar);
    }
    const timer = ENGINE.timerState(snap);
    const timed = Boolean(timer.running && snap.endsAt && !snap.isHistory);
    if (bar.hidden === timed) bar.hidden = !timed;
    if (!timed) {
      bar.dataset.at = "";
      return;
    }
    const fill = bar.firstElementChild;
    const total = Math.max(1, snap.endsAt - snap.startedAt);
    const ratioAt = (time) => Math.min(1, Math.max(0, (time - snap.startedAt) / total));
    // 처음 보일 때는 지금 자리에서 바로 시작(0 에서 미끄러져 오지 않게).
    if (bar.dataset.at !== String(snap.id)) {
      fill.style.transition = "none";
      fill.style.width = `${(ratioAt(Date.now()) * 100).toFixed(2)}%`;
      void fill.offsetWidth;
      fill.style.transition = "";
    }
    bar.dataset.at = String(snap.id);
    fill.style.width = `${(ratioAt(Date.now() + 1000) * 100).toFixed(2)}%`;
    if (fill.dataset.tone !== timer.tone) fill.dataset.tone = timer.tone;
    const runner = fill.firstElementChild;
    const kind = state.obsRunner;
    runner.hidden = kind === "off";
    if (kind !== "off" && runner.dataset.kind !== kind) {
      runner.dataset.kind = kind;
      runner.innerHTML = runnerSvg(kind); // 위에서 만든 고정 그림만
    }
  }

  // 익명 투표는 투표자가 없으므로 OBS 항목별 투표자를 늘 끈다('외 N명'도 보이지 않게).
  function obsVotersFor(snap) {
    return snap?.anonymous ? "off" : state.obsVoters;
  }

  function readObsVoters(value) {
    if (value === true || value === "recent") return "recent";
    return value === "all" ? "all" : "off";
  }

  // 머리: 제목 · 참여자 수(제목 옆) · 남은 시간(오른쪽). 그 아래 투표 방법.
  // ⚠ 예전에는 투표 방법·참여자 수·시간을 한 줄에 양끝 정렬해 참여자 수가 가운데에 떠 있었다(실기기).
  function buildObsBars(card, snap) {
    const top = el("div", "cp-obs-top");
    top.append(el("h1", "cp-obs-title"), el("span", "cp-obs-count"), el("span", "cp-obs-time"));
    const head = el("div", "cp-obs-sub");
    head.append(el("span", "cp-obs-how"));
    const rows = snap.options.map(() => {
      const row = el("div", "cp-obs-row");
      const top = el("div", "cp-obs-row-head");
      const name = el("span", "cp-obs-name");
      name.append(el("em", "cp-obs-cmd"), el("span"));
      top.append(name, el("span", "cp-obs-num"));
      const track = el("div", "cp-obs-track");
      track.append(el("div", "cp-obs-fill"));
      row.append(top, track, el("div", "cp-obs-voters"));
      return row;
    });
    card.replaceChildren(top, head, ...rows);
  }

  function updateObsBars(card, snap, chroma) {
    setText(card.querySelector(".cp-obs-title"), snap.title);
    setPollHow(card.querySelector(".cp-obs-how"), snap);
    setRolling(card.querySelector(".cp-obs-count"), `${snap.total}명`);
    applyTimer(card.querySelector(".cp-obs-time"), snap);
    const running = isRunning(snap);
    const lead = leadVotes(snap);
    card.querySelectorAll(".cp-obs-row").forEach((row, index) => {
      const option = snap.options[index];
      row.style.setProperty("--poll-color", ENGINE.optionColor(index, chroma));
      row.classList.toggle("is-lead", !state.obsHide && !running && Boolean(option.votes) && option.votes === lead);
      // 칠 말은 항목 색 테두리 칩으로 이름과 나눈다(⚠ 예전 '1 치킨'·'!치킨 치킨'은 어디까지가 명령어인지 헷갈렸다).
      setText(row.querySelector(".cp-obs-name em"), optionCommand(snap, option, index));
      setText(row.querySelector(".cp-obs-name span"), option.label);
      // 결과를 가리면 막대 틀은 남기고 채우지 않으며 수치는 ?로.
      setRolling(row.querySelector(".cp-obs-num"), state.obsHide ? "?% · ?명" : `${Math.round(option.percent)}% · ${option.votes}표`);
      setWidth(row.querySelector(".cp-obs-fill"), state.obsHide ? 0 : option.percent);
      renderObsVoterChips(row.querySelector(".cp-obs-voters"), option, obsVotersFor(snap));
    });
  }

  // 항목별 투표자 닉네임 칩(OBS): mode = off | recent(최근 6명) | all. 결과를 가리면 숨긴다.
  // 칩을 누르면 그 사람 채팅 카드를 띄운다(한 번 더 누르면 닫음).
  function renderObsVoterChips(voters, option, mode) {
    if (!voters) return;
    const show = mode !== "off" && !state.obsHide;
    voters.hidden = !show;
    if (!show) return;
    const shown = mode === "all" ? option.voters : option.voters.slice(0, OBS_VOTERS_RECENT);
    const spot = spotSet();
    const sig = `${mode}:${state.obsTransparent}:${shown.map((voter) => `${voter.alias || voter.name}${spot.has(voter.vid) ? "*" : ""}`).join("|")}#${option.votes}`;
    if (voters.dataset.sig === sig) return;
    voters.dataset.sig = sig;
    const items = shown.map((voter) => {
      const chip = voterNode("span", voter, { allowReal: state.obsTransparent });
      if (voter.vid) {
        chip.dataset.vid = String(voter.vid);
        chip.classList.toggle("is-spot", spot.has(voter.vid));
      }
      return chip;
    });
    if (option.votes > shown.length) items.push(el("span", "is-more", `외 ${option.votes - shown.length}명`));
    voters.replaceChildren(...items);
  }

  // 수치 글자: 결과를 가리면 ?.
  function obsNumText(option) {
    return state.obsHide ? "?% · ?표" : `${Math.round(option.percent)}% · ${option.votes}표`;
  }

  // 띠: 칸 위에 칠 말(칸 폭에 맞춰), 칸 안에 항목 이름, 칸 경계는 움직이는 물결.
  // 띠 아래에는 항목마다 투표율·표 수와 투표자 명단(항목별 투표자 설정을 따름).
  function buildObsStrip(card, snap) {
    const strip = el("div", "cp-obs-strip");
    const cmds = el("div", "cp-obs-cmds");
    snap.options.forEach((_, index) => {
      const seg = el("div", "cp-obs-seg");
      seg.style.zIndex = String(snap.options.length - index);
      seg.append(el("span", "cp-obs-seg-label"));
      strip.append(seg);
      cmds.append(el("span", "cp-obs-cmd-cell"));
    });
    const bar = el("div", "cp-obs-strip-wrap");
    bar.append(cmds, strip);
    const side = el("div", "cp-obs-strip-side");
    side.append(el("span", "cp-obs-time"), el("span", "cp-obs-count"));
    const details = el("div", "cp-obs-strip-details");
    snap.options.forEach(() => details.append(obsLegendItem()));
    card.replaceChildren(el("strong", "cp-obs-title"), bar, side, details);
  }

  // 범례 한 칸(띠 아래 항목별 정보·파이 범례 공용): [칠 말] 이름 · 수치, 그 아래 투표자 칩.
  function obsLegendItem() {
    const item = el("div", "cp-obs-legend-item");
    const head = el("div", "cp-obs-legend-head");
    const name = el("span", "cp-obs-name");
    name.append(el("em", "cp-obs-cmd"), el("span"));
    head.append(name, el("span", "cp-obs-num"));
    // 항목마다 얇은 막대: 범례 칸만 봐도 비율이 눈에 들어오게.
    const bar = el("div", "cp-obs-legend-bar");
    bar.append(el("i"));
    item.append(head, bar, el("div", "cp-obs-voters"));
    return item;
  }

  function updateObsLegendItem(item, snap, option, index, chroma, votersMode, lead, running) {
    item.style.setProperty("--poll-color", ENGINE.optionColor(index, chroma));
    item.classList.toggle("is-lead", !state.obsHide && !running && Boolean(option.votes) && option.votes === lead);
    setText(item.querySelector(".cp-obs-name em"), optionCommand(snap, option, index));
    setText(item.querySelector(".cp-obs-name span"), option.label);
    setRolling(item.querySelector(".cp-obs-num"), obsNumText(option));
    setWidth(item.querySelector(".cp-obs-legend-bar > i"), state.obsHide ? 0 : option.percent);
    renderObsVoterChips(item.querySelector(".cp-obs-voters"), option, votersMode);
  }

  function updateObsStrip(card, snap, chroma) {
    setText(card.querySelector(".cp-obs-title"), snap.title);
    applyTimer(card.querySelector(".cp-obs-time"), snap);
    setRolling(card.querySelector(".cp-obs-count"), `${snap.total}명`);
    const segs = card.querySelectorAll(".cp-obs-seg");
    const cmds = card.querySelectorAll(".cp-obs-cmd-cell");
    const items = card.querySelectorAll(".cp-obs-strip-details > .cp-obs-legend-item");
    const running = isRunning(snap);
    const lead = leadVotes(snap);
    // 표가 있으면 0표 항목은 폭 0(칸·비율 모두 숨김), 표가 없거나 결과를 가리면 똑같이 나눈다.
    const equal = !snap.total || state.obsHide;
    const visible = snap.options.map((option) => equal || option.votes > 0);
    const lastVisible = visible.lastIndexOf(true);
    const firstVisible = visible.indexOf(true);
    snap.options.forEach((option, index) => {
      const share = equal ? 100 / snap.options.length : option.percent;
      const color = ENGINE.optionColor(index, chroma);
      for (const node of [segs[index], cmds[index]]) {
        const basis = `${visible[index] ? share : 0}%`;
        if (node.style.flexBasis !== basis) node.style.flexBasis = basis;
        node.style.setProperty("--poll-color", color);
        node.classList.toggle("is-empty", !visible[index]);
      }
      segs[index].classList.toggle("is-last", index === lastVisible);
      segs[index].classList.toggle("is-first", index === firstVisible);
      setText(segs[index].querySelector(".cp-obs-seg-label"), share >= 10 ? option.label : "");
      segs[index].removeAttribute("title"); // 기본 말풍선 대신 직접 그린 말풍선(마우스를 올리면 범례)
      // 칸 위 칠 말: 칸이 좁으면(10% 미만) 이름처럼 숨긴다.
      setText(cmds[index], share >= 10 ? optionCommand(snap, option, index) : "");
      updateObsLegendItem(items[index], snap, option, index, chroma, obsVotersFor(snap), lead, running);
    });
  }

  // 파이 조각에 마우스를 올리면 그 항목 범례([칠 말] 이름 · 수치)를 마우스 옆 말풍선으로 보인다.
  let pieTip = null;
  function hidePieTip() {
    if (pieTip) pieTip.hidden = true;
  }
  if (VIEW === "obs") {
    document.addEventListener("mousemove", (event) => {
      // 파이 조각·띠 칸 위에서 그 항목 범례를 보인다(OBS 에 띄운 지난 투표면 그것).
      const slice = event.target.closest?.(".cp-obs-pie-slice, .cp-obs-seg");
      const snap = state.obsShow.poll || state.snapshot;
      if (!slice || !snap || slice.classList.contains("is-empty")) {
        hidePieTip();
        return;
      }
      const index = [...slice.parentNode.querySelectorAll(slice.classList.contains("cp-obs-seg") ? ".cp-obs-seg" : ".cp-obs-pie-slice")].indexOf(slice);
      const option = snap.options[index];
      if (!option) {
        hidePieTip();
        return;
      }
      if (!pieTip) {
        pieTip = el("div", "cp-obs-pie-tip");
        pieTip.setAttribute("role", "tooltip");
        document.body.append(pieTip);
      }
      const key = `${index}#${obsNumText(option)}#${option.label}`;
      if (pieTip.dataset.key !== key) {
        pieTip.dataset.key = key;
        const name = el("span", "cp-obs-name");
        name.append(el("em", "cp-obs-cmd", optionCommand(snap, option, index)), el("span", "", option.label));
        pieTip.replaceChildren(name, el("strong", "", obsNumText(option)));
      }
      pieTip.style.setProperty("--poll-color", ENGINE.optionColor(index, state.obsBg === "chroma"));
      pieTip.hidden = false;
      const t = pieTip.getBoundingClientRect();
      const left = Math.min(event.clientX + 14, window.innerWidth - t.width - 6);
      const top = event.clientY + 16 + t.height > window.innerHeight ? event.clientY - t.height - 10 : event.clientY + 16;
      pieTip.style.left = `${Math.max(6, Math.round(left))}px`;
      pieTip.style.top = `${Math.max(6, Math.round(top))}px`;
    });
    document.addEventListener("mouseleave", hidePieTip);
  }

  // ── 파이(도넛) ──────────────────────────────────────────────────────────
  // 가운데에 참여자 수, 옆에 범례([칠 말] 이름 · 수치). 항목이 많으면(5개부터) 도넛을 키우고 범례를 아래로.
  // 항목별 투표자: 최근 6명이면 범례 안, 모두면 도넛 아래 따로 항목별로. 조각은 SVG 원 둘레(pathLength 100)로 그려
  // 비율이 바뀌면 부드럽게 움직인다. 결과를 가리면 같은 크기의 회색 조각.
  const PIE_MANY = 5;
  function buildObsPie(card, snap) {
    const top = el("div", "cp-obs-top");
    top.append(el("h1", "cp-obs-title"), el("span", "cp-obs-count"), el("span", "cp-obs-time"));
    const head = el("div", "cp-obs-sub");
    head.append(el("span", "cp-obs-how"));
    const body = el("div", "cp-obs-pie-body");
    body.classList.toggle("is-many", snap.options.length >= PIE_MANY);
    const chart = el("div", "cp-obs-pie");
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 100 100");
    svg.setAttribute("aria-hidden", "true");
    const track = document.createElementNS(NS, "circle");
    track.setAttribute("class", "cp-obs-pie-track");
    for (const node of [track]) {
      node.setAttribute("cx", "50");
      node.setAttribute("cy", "50");
      node.setAttribute("r", "38");
    }
    svg.append(track);
    snap.options.forEach(() => {
      const slice = document.createElementNS(NS, "circle");
      slice.setAttribute("class", "cp-obs-pie-slice");
      slice.setAttribute("cx", "50");
      slice.setAttribute("cy", "50");
      slice.setAttribute("r", "38");
      slice.setAttribute("pathLength", "100");
      svg.append(slice);
    });
    const center = el("div", "cp-obs-pie-center");
    const total = el("strong", "cp-obs-pie-total");
    total.append(el("b", "cp-obs-pie-num"), el("small", "", "명"));
    center.append(total, el("span", "", "참여"));
    chart.append(svg, center);
    const legend = el("div", "cp-obs-legend");
    snap.options.forEach(() => legend.append(obsLegendItem()));
    body.append(chart, legend);
    const all = el("div", "cp-obs-pie-voters");
    snap.options.forEach(() => {
      const group = el("div", "cp-obs-pie-group");
      const name = el("div", "cp-obs-pie-group-name");
      name.append(el("i"), el("span"));
      group.append(name, el("div", "cp-obs-voters"));
      all.append(group);
    });
    card.replaceChildren(top, head, body, all);
  }

  function updateObsPie(card, snap, chroma) {
    setText(card.querySelector(".cp-obs-title"), snap.title);
    setPollHow(card.querySelector(".cp-obs-how"), snap);
    setRolling(card.querySelector(".cp-obs-count"), `${snap.total}명`);
    // 가운데: 참여자 수는 크게(숫자 굴림), '명'은 작게
    setRolling(card.querySelector(".cp-obs-pie-num"), state.obsHide ? "?" : String(snap.total));
    applyTimer(card.querySelector(".cp-obs-time"), snap);
    const running = isRunning(snap);
    const lead = leadVotes(snap);
    const equal = state.obsHide;
    const slices = card.querySelectorAll(".cp-obs-pie-slice");
    const shares = snap.options.map((option) => (equal ? 100 / snap.options.length : snap.total ? option.percent : 0));
    const drawn = shares.filter((share) => share > 0).length;
    card.querySelector(".cp-obs-pie svg")?.classList.toggle("has-slices", drawn > 0);
    // 조각 사이 틈(둘레 100 중). 조각이 하나뿐이면 틈 없이 한 바퀴.
    const gap = drawn > 1 ? 0.8 : 0;
    let start = 0;
    snap.options.forEach((option, index) => {
      const share = shares[index];
      const length = Math.max(0, share - (share > 0 ? gap : 0));
      const slice = slices[index];
      slice.style.setProperty("--poll-color", equal ? "" : ENGINE.optionColor(index, chroma));
      slice.style.strokeDasharray = `${length.toFixed(3)} ${(100 - length).toFixed(3)}`;
      slice.style.strokeDashoffset = String((-start).toFixed(3));
      slice.classList.toggle("is-hidden-result", equal);
      slice.classList.toggle("is-lead", !equal && !running && Boolean(option.votes) && option.votes === lead);
      start += share;
    });
    const many = obsVotersFor(snap) === "all";
    card.querySelectorAll(".cp-obs-legend > .cp-obs-legend-item").forEach((item, index) => {
      // 최근 6명은 범례 안, 모두는 도넛 아래 따로.
      updateObsLegendItem(item, snap, snap.options[index], index, chroma, obsVotersFor(snap) === "recent" ? "recent" : "off", lead, running);
    });
    const all = card.querySelector(".cp-obs-pie-voters");
    all.hidden = !many || state.obsHide;
    // '모두'는 투표자가 도넛 아래에 따로 있어 범례가 낮다 → 넓은 창이면 도넛을 키우고 범례는 늘 오른쪽(CSS .is-all).
    card.querySelector(".cp-obs-pie-body")?.classList.toggle("is-all", many && !state.obsHide);
    card.querySelectorAll(".cp-obs-pie-group").forEach((group, index) => {
      const option = snap.options[index];
      group.style.setProperty("--poll-color", ENGINE.optionColor(index, chroma));
      setText(group.querySelector(".cp-obs-pie-group-name span"), `${optionCommand(snap, option, index)} ${option.label}`);
      group.hidden = !option.votes;
      renderObsVoterChips(group.querySelector(".cp-obs-voters"), option, many ? "all" : "off");
    });
  }

  // OBS 본문(투표·추첨 카드)을 바꿀 때 앞 것을 떼어 두고, 돌아오면 다시 붙인다.
  // ⚠ 예전에는 지난 탭과 지금 탭을 오갈 때마다 참여자 칩·배지 그림을 모두 새로 만들어 버벅이며 깜빡였다.
  const obsCardCache = new Map(); // key → 자식 요소들
  function swapObsCard(card, key, build) {
    if (card.dataset.key === key) return;
    if (card.dataset.key) {
      obsCardCache.set(card.dataset.key, [...card.childNodes]);
      while (obsCardCache.size > 6) obsCardCache.delete(obsCardCache.keys().next().value);
    }
    card.dataset.key = key;
    const cached = obsCardCache.get(key);
    if (cached) {
      obsCardCache.delete(key);
      card.replaceChildren(...cached);
      // 당첨자 카드 묶음(팝오버)은 본문 밖이라 다시 정한다.
      card.querySelector(".cr-obs-stage")?.removeAttribute("data-sig");
      return;
    }
    build();
  }

  // OBS 창 위쪽 '지난 것 탭': 지금 것 + 지난 투표·추첨 제목. 누르면 그것을 OBS 에 띄운다(조작 창 목록과 같은 명령).
  function renderObsTabs(kind) {
    let bar = $("cpObsTabs");
    const items = state.history[kind] || [];
    const show = state.obsTabs && items.length > 0;
    if (!bar) {
      bar = el("div", "cp-obs-tabs");
      bar.id = "cpObsTabs";
      bar.setAttribute("role", "tablist");
      $("cpObsCard").before(bar);
    }
    bar.hidden = !show;
    if (!show) return;
    const current = kind === "raffle" ? state.raffle : state.snapshot;
    const shownId = state.obsShow[kind]?.id || "";
    const tabs = [...(current ? [{ id: "", title: current.title, now: true }] : []), ...items.map((item) => ({ id: item.id, title: item.title }))];
    const sig = `${kind}#${shownId}#${tabs.map((tab) => `${tab.id}:${tab.title}`).join("|")}`;
    if (bar.dataset.sig === sig) return;
    bar.dataset.sig = sig;
    bar.replaceChildren(
      ...tabs.map((tab) => {
        const button = el("button", "cp-obs-tab");
        button.type = "button";
        button.setAttribute("role", "tab");
        button.dataset.obsTab = tab.id;
        button.dataset.obsTabKind = kind;
        const active = tab.id === shownId || (!shownId && tab.now);
        button.setAttribute("aria-selected", String(active));
        if (tab.now) button.append(el("em", "", "지금"));
        button.append(el("span", "", tab.title));
        return button;
      }),
    );
  }

  // OBS 창이 지난 것을 보이는 중인지(그때는 지금 투표·추첨을 바꾸는 명령을 보내지 않는다).
  function obsViewingHistory() {
    return Boolean(state.obsShow[obsKindNow()]);
  }

  function renderObs() {
    $("cpObs").hidden = false;
    // 방송에 잡히는 창이라 스크롤 막대 자리를 남기지 않는다(popup.css 는 html 에 막대를 늘 둔다).
    document.documentElement.classList.add("cp-obs-html");
    document.body.classList.add("cp-obs-body");
    document.body.dataset.obsBg = state.obsBg;
    document.body.dataset.obsLayout = state.obsLayout;
    document.body.dataset.obsHide = state.obsHide ? "1" : "";
    // ⚠ 설정 단추 [data-obs-list] 와 다른 이름(같으면 리모컨 클릭 처리의 closest 가 body 를 잡는다).
    document.body.dataset.obsListScroll = state.obsListMode === "scroll" ? "1" : "";
    document.body.dataset.raffleShow = raffleListNow();
    const zoom = String(obsZoom());
    if ($("cpObs").style.zoom !== zoom) $("cpObs").style.zoom = zoom;
    scheduleObsFit();
    const card = $("cpObsCard");
    // 조작 창에서 지난 투표·추첨을 OBS 에 다시 띄웠으면 그것을, 아니면 지금 것을 보인다.
    const snap = state.obsShow.poll || state.snapshot;
    const raffleNow = state.obsShow.raffle || state.raffle;
    // 추첨 창이면 추첨만, 투표 창이면 투표만. 종류가 없는 창(예전)은 치지직 탭이 고른 쪽(또는 있는 쪽).
    const raffle = OBS_KIND === "raffle"
      ? raffleNow
      : OBS_KIND === "poll"
        ? null
        : raffleNow && (state.active === "raffle" || !snap) ? raffleNow : null;
    renderObsTabs(raffle || OBS_KIND === "raffle" ? "raffle" : "poll");
    const slotBox = $("cpObs").querySelector(".cr-obs-slot-pop");
    if (slotBox) slotBox.hidden = !raffle || Boolean(raffle.isHistory);
    if (OBS_KIND === "raffle" && !raffle) {
      removeObsPopover();
      card.dataset.key = "";
      card.replaceChildren(el("p", "cp-obs-idle", state.obsBg === "chroma" ? "" : "추첨을 시작하면 여기에 보입니다"));
      return;
    }
    document.body.dataset.obsKind = raffle ? "raffle" : "poll";
    // 모양(막대·띠)은 투표에만 쓴다 — 추첨은 띠의 가로 배치를 물려받지 않게 따로 둔다.
    if (raffle) document.body.dataset.obsLayout = "raffle";
    if (raffle) {
      $("cpObs").querySelector(".cr-obs-pop.is-poll")?.remove();
      swapObsCard(card, `raffle:${raffle.id}`, () => buildObsRaffle(card));
      updateObsRaffle(card, raffle);
      if (!state.obsSized && state.obsOptsLoaded) {
        state.obsSized = true;
        requestAnimationFrame(sizeObsWindowOnce);
      }
      return;
    }
    // 투표를 보이면 추첨 당첨자 카드는 내리고, 투표자 채팅 카드(.is-poll)는 그대로 둔다(매번 지우면 다시 그려 스크롤이 튄다).
    $("cpObs").querySelector(".cr-obs-pop:not(.is-poll)")?.remove();
    if (!snap) {
      $("cpObs").querySelector(".cr-obs-pop.is-poll")?.remove();
      card.dataset.key = "";
      card.replaceChildren(el("p", "cp-obs-idle", state.obsBg === "chroma" ? "" : OBS_KIND === "poll" ? "투표를 시작하면 여기에 보입니다" : "투표나 추첨을 시작하면 여기에 보입니다"));
      return;
    }
    const chroma = state.obsBg === "chroma";
    const key = `${state.obsLayout}:${state.obsBg}:${snap.id}:${snap.options.length}`;
    swapObsCard(card, key, () => {
      if (state.obsLayout === "strip") buildObsStrip(card, snap);
      else if (state.obsLayout === "pie") buildObsPie(card, snap);
      else buildObsBars(card, snap);
    });
    if (state.obsLayout === "strip") updateObsStrip(card, snap, chroma);
    else if (state.obsLayout === "pie") updateObsPie(card, snap, chroma);
    else updateObsBars(card, snap, chroma);
    updateObsProgress(card, snap);
    // 룰렛: 돌리는 동안·결과는 카드 본문 대신 큰 돌림판(제목 줄은 남긴다).
    let rouletteHost = card.querySelector(":scope > .cp-obs-roulette");
    if (snap.roulette && !rouletteHost) {
      rouletteHost = el("div", "cp-obs-roulette");
      card.append(rouletteHost);
    }
    const rouletteOn = rouletteHost ? renderRoulette(rouletteHost, snap, chroma, true) : false;
    card.classList.toggle("is-roulette", rouletteOn);
    renderPollSpotlight(snap);
    if (!state.obsSized && state.obsOptsLoaded) {
      state.obsSized = true;
      requestAnimationFrame(sizeObsWindowOnce);
    }
  }

  // OBS 창 높이를 내용(항목 수·투표자 옵션)에 맞춘다. 처음 결과를 그릴 때 한 번만 — 방송 중에 창 크기가 바뀌면 OBS
  // 캡처 범위가 흔들린다. 팝업 창일 때만(일반 탭이면 건드리지 않는다), 화면 높이의 90%를 넘지 않게.
  async function fitObsWindowHeight() {
    try {
      const win = await chrome.windows.getCurrent();
      if (!win || win.type !== "popup" || win.state !== "normal") return;
      // 자동 축소 전 크기(고른 크기)로 잰다 — 줄인 채로 재면 창이 작게 맞춰진다.
      // 카드 높이 + 위아래 여백(16px 두 번)으로 잰다. ⚠ .cp-obs 는 min-height 100vh 라 그 높이로 재면 창이 줄지 않는다
      //   ('크게'에서 '작게'로 바꿔도 높이가 그대로였다).
      const main = $("cpObs");
      const base = state.obsScale / 100;
      main.style.zoom = String(base);
      const content = Math.ceil($("cpObsCard").getBoundingClientRect().height + 32 * base);
      main.style.zoom = String(obsZoom());
      const frame = Math.max(0, window.outerHeight - window.innerHeight);
      const height = Math.max(160, Math.min(Math.round(screen.availHeight * 0.9), content + frame + obsControlsHeight()));
      if (Math.abs(height - window.outerHeight) > 4) await chrome.windows.update(win.id, { height });
    } catch {}
  }

  // 조작 창 → 열린 OBS 창(지금 탭 종류): 창 크기를 맞추라고 알린다. 값도 함께 보낸다(저장소 알림보다 먼저 올 수 있다).
  function sendObsWindowSize() {
    const kind = obsKindNow();
    const opts = obsOptsOf(kind);
    void chrome.runtime.sendMessage({ type: "chatPoll:obsWindowSize", tab: TAB_ID, kind, size: opts.size, scale: opts.scale, custom: opts.custom }).catch(() => {});
  }

  // 창을 화면 안에 두는 위치(넓히거나 늘려 화면 오른쪽·아래를 넘으면 당긴다).
  function keepOnScreen(win, update) {
    const availLeft = screen.availLeft ?? 0;
    const availTop = screen.availTop ?? 0;
    if (update.width && typeof win.left === "number" && win.left + update.width > availLeft + screen.availWidth) {
      update.left = Math.max(availLeft, availLeft + screen.availWidth - update.width);
    }
    if (update.height && typeof win.top === "number" && win.top + update.height > availTop + screen.availHeight) {
      update.top = Math.max(availTop, availTop + screen.availHeight - update.height);
    }
    return update;
  }

  // 'OBS 창 크기': 단계면 너비를 바꾸고 새 너비로 다시 그린 뒤 높이를 내용에 맞춘다.
  // '직접'이면 적어 둔 너비·높이가 방송에 잡히는 크기(창 안쪽)가 되게 창 테두리만큼 더해 맞춘다.
  async function resizeObsWindow(message) {
    // 목록을 따로 띄운 창(&list=)은 사람이 정한 크기를 그대로 둔다(OBS 장면에 따로 놓은 소스라 크기가 다르다).
    if (OBS_LIST_FIXED) return;
    const kind = obsKindNow();
    if (message.kind && message.kind !== kind) return;
    const opts = obsOptsOf(kind);
    opts.size = readObsSize(message.size);
    if (message.scale !== undefined) opts.scale = readObsScale(message.scale);
    if (message.custom) opts.custom = readObsCustom(message.custom);
    render();
    if (state.obsSize === "custom") {
      await applyCustomObsSize();
      return;
    }
    try {
      const win = await chrome.windows.getCurrent();
      if (!win || win.type !== "popup" || win.state !== "normal") return;
      await chrome.windows.update(win.id, keepOnScreen(win, { width: OBS_SIZES[state.obsSize].width }));
    } catch {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
    render();
    await fitObsWindowHeight();
  }

  async function applyCustomObsSize() {
    try {
      const win = await chrome.windows.getCurrent();
      if (!win || win.type !== "popup" || win.state !== "normal") return;
      // 창 테두리: 창 바깥 크기(windows API) − 안쪽 크기. 이상하게 크면(창이 막 바뀌는 중 등) 흔한 테두리 범위로 자른다.
      const frameW = Math.min(40, Math.max(0, (win.width || 0) - window.innerWidth));
      const frameH = Math.min(120, Math.max(0, (win.height || 0) - window.innerHeight));
      // 조작 줄은 OBS 에서 잘라 내므로 그만큼 더한다(방송에 잡히는 크기 = 적어 둔 크기).
      const update = { width: state.obsCustom.width + frameW, height: state.obsCustom.height + frameH + obsControlsHeight() };
      await chrome.windows.update(win.id, keepOnScreen(win, update));
    } catch {}
  }

  // 처음 그릴 때 창 크기: '직접'이면 적어 둔 크기, 아니면 높이를 내용에 맞춘다.
  function sizeObsWindowOnce() {
    if (state.obsSize === "custom") void applyCustomObsSize();
    else void fitObsWindowHeight();
  }

  // ── '창 닫기': 창 안에서 묻고 닫는다(X 로 닫으면 브라우저가 창 안 팝업을 허락하지 않아 치지직 채팅창 위에서 묻는다) ──
  function obsBaseUrl() {
    return chrome.runtime.getURL(`chatPoll.html?tab=${TAB_ID}&view=obs`);
  }

  async function obsWindowOpen() {
    const base = obsBaseUrl();
    const tabs = await chrome.tabs.query({ url: chrome.runtime.getURL("chatPoll.html*") }).catch(() => []);
    return tabs.some((tab) => tab.url === base || String(tab.url || "").startsWith(`${base}&kind=`));
  }

  // 진행 중인 쪽이 있으면 그쪽은 그대로 두고 끝난 쪽(poll | raffle)만 닫을 대상으로 본다.
  // 둘 다 진행 중이면 "busy", 둘 다 끝났거나 없으면 ""(모두 닫기 대상). 치지직 탭(chatPoll.js finishedKind)과 같다.
  function finishedKind() {
    const pollRunning = Boolean(state.snapshot && isRunning(state.snapshot));
    const raffleRunning = Boolean(state.raffle && isCollecting(state.raffle));
    if (pollRunning && raffleRunning) return "busy";
    if (pollRunning) return state.raffle ? "raffle" : "busy";
    if (raffleRunning) return state.snapshot ? "poll" : "busy";
    return "";
  }

  async function kindObsWindowOpen(kind) {
    const url = `${obsBaseUrl()}&kind=${kind}`;
    const tabs = await chrome.tabs.query({ url: chrome.runtime.getURL("chatPoll.html*") }).catch(() => []);
    return tabs.some((tab) => tab.url === url);
  }

  let closeFinishedKind = "";

  async function requestCloseWindow() {
    const snap = state.snapshot;
    const finished = finishedKind();
    // 둘 다 진행 중이면 그냥 닫는다(투표·모집은 치지직 탭에서 계속된다).
    if (finished === "busy") {
      window.close();
      return;
    }
    const obsOpen = finished ? await kindObsWindowOpen(finished) : await obsWindowOpen();
    // 채팅창 카드는 투표·추첨 카드가 따로 뜬다: 끝난 쪽만 닫을 때는 그쪽 카드를 센다.
    const cardOpen = finished ? Boolean(state.cardShow && (finished === "poll" ? snap : state.raffle)) : Boolean((snap || state.raffle) && state.cardShow);
    if (!state.connected || (!obsOpen && !cardOpen)) {
      window.close();
      return;
    }
    closeFinishedKind = finished;
    if (state.closeMode === "close") {
      await finishCloseWindow("all");
      return;
    }
    const what = obsOpen && cardOpen ? "OBS 결과 창과 채팅창 카드를" : obsOpen ? "OBS 결과 창을" : "채팅창 카드를";
    const done = finished === "poll" ? "투표" : "추첨";
    const running = finished === "poll" ? "추첨은" : "투표는";
    setText($("cpCloseModalText"), finished ? `${running} 아직 진행 중이라 그대로 둡니다. 끝난 ${done}의 ${what} 닫을까요?` : `${what} 함께 닫을까요?`);
    setText($("cpCloseModal").querySelector('[data-close-window-choice="all"]'), finished ? `끝난 ${done} 닫기` : "모두 닫기");
    setText($("cpCloseModal").querySelector('[data-close-window-choice="always"]'), finished ? "다음부터 묻지 않고 닫기" : "다음부터 묻지 않고 모두 닫기");
    $("cpCloseModal").hidden = false;
    $("cpCloseModal").querySelector('[data-close-window-choice="all"]').focus();
  }

  async function finishCloseWindow(choice) {
    $("cpCloseModal").hidden = true;
    if (choice === "cancel") return;
    // 치지직 탭이 끊김을 보고 다시 묻지 않게 먼저 알린다.
    await send({ type: "chatPoll:cmd", cmd: "skipClosePrompt" });
    if (choice === "always") {
      state.closeMode = "close";
      await chrome.storage.local.set({ [CLOSE_MODE_KEY]: "close" }).catch(() => {});
    }
    if (choice === "all" || choice === "always") {
      // 한쪽이 진행 중이면 끝난 쪽만 닫는다.
      await send(closeFinishedKind ? { type: "chatPoll:cmd", cmd: "closeFinished", kind: closeFinishedKind } : { type: "chatPoll:cmd", cmd: "closeAll" });
    }
    window.close();
  }

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !tooltip.hidden) hideHelp();
    if (event.key === "Escape" && !$("cpCloseModal").hidden) void finishCloseWindow("cancel");
  });

  // 지금 다루는 OBS 설정 종류: 조작 창은 보고 있는 탭, OBS 창은 그 창의 종류(종류 없는 예전 창은 보이는 쪽).
  function obsKindNow() {
    if (VIEW !== "obs") return state.tab === "raffle" ? "raffle" : "poll";
    if (OBS_KIND) return OBS_KIND;
    return state.raffle && (state.active === "raffle" || !state.snapshot) ? "raffle" : "poll";
  }

  function obsOptsOf(kind) {
    if (!state.obsOpts[kind]) state.obsOpts[kind] = defaultObsOpts();
    return state.obsOpts[kind];
  }

  // 종류별 설정을 지금 쓰는 값(state.obsBg·obsScale·obsSize·obsCustom·obsTransparent)으로 옮긴다.
  function syncObsOpts() {
    const opts = obsOptsOf(obsKindNow());
    state.obsBg = opts.bg;
    state.obsScale = opts.scale;
    state.obsSize = opts.size;
    state.obsCustom = opts.custom;
    // 투명 닉네임은 조작 창·OBS 창 모두 늘 실제 닉네임('투명' 표시와 함께) — 2026-12-03 사용자 결정, 옵션 없음.
    state.obsTransparent = true;
    state.obsTabs = opts.tabs;
  }

  // 지금 종류의 OBS 설정 하나를 바꾸고 기억한다.
  function setObsOpt(name, value, kind = obsKindNow()) {
    const next = readObsOpt(name, value);
    obsOptsOf(kind)[name] = next;
    void chrome.storage.local.set({ [OBS_OPT_KEYS[kind][name]]: next });
    syncObsOpts();
  }

  function render() {
    syncObsOpts();
    if (VIEW === "obs") {
      renderObs();
      renderObsControls();
      if (state.obsControls) syncObsBarVar();
    }
    else renderControl();
  }

  // ── 입력 ────────────────────────────────────────────────────────────────
  function showError(text) {
    $("cpError").textContent = text;
    $("cpError").hidden = !text;
  }

  // kind: poll | raffle — 그 종류만 보이는 OBS 창(이미 있으면 앞으로).
  // list: winners | entrants — 추첨의 당첨자만·참여자만 보이는 창을 따로(OBS 장면에 두 소스로 놓을 때).
  async function openObs(kind, list = "") {
    if (kind === "raffle" && !list && state.raffleList === "split") {
      await openObs("raffle", "winners");
      await openObs("raffle", "entrants");
      return;
    }
    const fixed = kind === "raffle" && (list === "winners" || list === "entrants") ? `&list=${list}` : "";
    const url = `${obsBaseUrl()}&kind=${kind === "raffle" ? "raffle" : "poll"}${fixed}`;
    const tabs = await chrome.tabs.query({ url: chrome.runtime.getURL("chatPoll.html*") }).catch(() => []);
    const open = tabs.find((tab) => tab.url === url);
    if (open) {
      await chrome.windows.update(open.windowId, { focused: true }).catch(() => {});
      return;
    }
    await chrome.windows.create({ url, type: "popup", width: 600, height: 380, focused: true }).catch(() => {});
  }

  document.addEventListener("change", async (event) => {
    if (event.target.id === "cpOpenObsOnStart" || event.target.id === "crOpenObsOnStart") {
      state.draft.obsOnStart = event.target.checked;
      try {
        localStorage.setItem(OBS_ON_START_KEY, String(event.target.checked));
      } catch {}
      return;
    }
    if (event.target.classList?.contains("cr-sub-input")) {
      const where = event.target.closest("[data-raffle-filters]")?.dataset.raffleFilters;
      const months = RAFFLE.clampSubMonths(event.target.value);
      event.target.value = String(months);
      await applySubMonths(where, { subMonths: months });
      return;
    }
    if (event.target.id === "crDrawCount") {
      const max = Number($("crDrawCount").max) || RAFFLE.MAX_WINNERS;
      state.drawWanted = Math.min(max, RAFFLE.clampWinners($("crDrawCount").value));
      $("crDrawCount").value = String(state.drawWanted);
      return;
    }
    if (event.target.id === "crCount") {
      readRaffleForm();
      return;
    }
    if (event.target.id === "cpObsCustomW" || event.target.id === "cpObsCustomH") {
      // '직접' 창 크기: 적으면 범위 안으로 맞추고 열린 OBS 창에 바로 적용한다.
      setObsOpt("custom", { width: $("cpObsCustomW").value, height: $("cpObsCustomH").value });
      $("cpObsCustomW").value = String(state.obsCustom.width);
      $("cpObsCustomH").value = String(state.obsCustom.height);
      sendObsWindowSize();
      render();
      return;
    }
    if (event.target.id === "crEntrantsBox") return;
  });

  document.addEventListener("input", (event) => {
    if (event.target.closest?.("#cpForm")) {
      readForm();
      if (event.target.id === "cpCommand") renderForm();
    }
    if (event.target.id === "crCopyCustom") {
      state.copy.custom = event.target.value.slice(0, 4);
      saveCopy();
      return;
    }
    if (event.target.closest?.("#crForm") && event.target.type !== "checkbox") {
      readRaffleForm();
      if (event.target.id === "crCommand") renderRaffleForm();
    }
  });

  // 참여자 목록은 펼칠 때 그린다.
  $("crEntrantsBox")?.addEventListener("toggle", () => render());

  document.addEventListener("click", async (event) => {
    const target = event.target;
    // 추첨 단추는 따로 처리한다. ⚠ 기다리지(await) 않고 먼저 가른다 — 기다리면 아래 투표 단추 처리까지 한 박자
    //   늦어져, 바로 이어서 DOM 을 보는 코드(항목 지우기 등)가 바뀌기 전 모습을 본다.
    if (target.closest?.(RAFFLE_CLICK_SELECTOR)) {
      void handleRaffleClick(target);
      return;
    }
    const mode = target.closest?.("[data-mode]");
    if (mode) {
      readForm();
      state.draft.mode = mode.dataset.mode;
      saveDraft();
      $("cpOptions").replaceChildren();
      renderForm();
      return;
    }
    const match = target.closest?.("[data-match]");
    if (match) {
      readForm();
      state.draft.match = match.dataset.match === "contains" ? "contains" : "exact";
      saveDraft();
      renderForm();
      return;
    }
    if (target.closest?.("#cpTheme")) {
      // 자동(치지직 따라가기) → 라이트 → 다크 → 자동.
      state.themeMode = state.themeMode === "auto" ? "light" : state.themeMode === "light" ? "dark" : "auto";
      try {
        localStorage.setItem(THEME_MODE_KEY, state.themeMode);
      } catch {}
      render();
      return;
    }
    const hideTarget = target.closest?.("[data-hide-target]");
    if (hideTarget) {
      const which = hideTarget.dataset.hideTarget;
      const key = which === "control" ? HIDE_CONTROL_KEY : which === "card" ? HIDE_CARD_KEY : OBS_HIDE_KEY;
      const prop = which === "control" ? "hideControl" : which === "card" ? "hideCard" : "obsHide";
      state[prop] = !state[prop];
      void chrome.storage.local.set({ [key]: state[prop] });
      render();
      return;
    }
    const voterItem = target.closest?.(".cp-voter-group li[data-vid]");
    if (voterItem) {
      accept(await send({ type: "chatPoll:cmd", cmd: "pollSpotlight", vid: Number(voterItem.dataset.vid) }));
      render();
      return;
    }
    if (target.closest?.("#cpSpotRandom")) {
      const options = selectValues($("cpSpotOption"));
      accept(await send({ type: "chatPoll:cmd", cmd: "pollSpotlightRandom", count: Math.min(12, RAFFLE.clampWinners($("cpSpotCount").value)), options }));
      render();
      return;
    }
    if (target.closest?.("#cpSpotClear")) {
      accept(await send({ type: "chatPoll:cmd", cmd: "pollSpotlightClear" }));
      render();
      return;
    }
    const spotRemove = target.closest?.("[data-spot-remove]");
    if (spotRemove) {
      accept(await send({ type: "chatPoll:cmd", cmd: "pollSpotlightRemove", vid: Number(spotRemove.dataset.spotRemove) }));
      render();
      return;
    }
    if (target.closest?.("#cpVotersToggleAll")) {
      const snap = state.snapshot;
      if (!snap) return;
      const allOpen = snap.options.every((_, index) => state.openVoters.has(index));
      state.openVoters = allOpen ? new Set() : new Set(snap.options.map((_, index) => index));
      render();
      return;
    }
    const obsTabs = target.closest?.("[data-obs-tabs]");
    if (obsTabs) {
      setObsOpt("tabs", obsTabs.dataset.obsTabs === "on");
      render();
      return;
    }
    // 지난 투표·추첨 지우기(하나 | 이 탭 종류 모두): 한 번 누르면 확인 모양, 3초 안에 한 번 더 누르면 지운다.
    const historyDel = target.closest?.("[data-history-del], [data-history-clear]");
    if (historyDel) {
      if (!confirmFirst(historyDel)) return;
      const kind = state.tab === "raffle" ? "raffle" : "poll";
      const all = historyDel.hasAttribute("data-history-clear");
      accept(await send({ type: "chatPoll:cmd", cmd: all ? "historyClear" : "historyDelete", kind, id: historyDel.dataset.historyDel }));
      render();
      return;
    }
    // 지난 투표·추첨을 OBS 에 띄우기(띄운 것을 한 번 더 누르면 지금 것으로).
    const historyShow = target.closest?.("[data-history-show]");
    if (historyShow) {
      const kind = state.tab === "raffle" ? "raffle" : "poll";
      const shown = state.obsShow[kind]?.id === historyShow.dataset.historyShow;
      accept(await send({ type: "chatPoll:cmd", cmd: "obsShowHistory", kind, id: shown ? "" : historyShow.dataset.historyShow }));
      render();
      return;
    }
    if (target.closest?.("#cpCloseWindow")) {
      void requestCloseWindow();
      return;
    }
    const closeChoice = target.closest?.("[data-close-window-choice]")?.dataset.closeWindowChoice;
    if (closeChoice) {
      void finishCloseWindow(closeChoice);
      return;
    }
    const closeMode = target.closest?.("[data-close-mode]");
    if (closeMode) {
      state.closeMode = closeMode.dataset.closeMode === "close" ? "close" : "ask";
      void chrome.storage.local.set({ [CLOSE_MODE_KEY]: state.closeMode });
      render();
      return;
    }
    const cardShow = target.closest?.("[data-card-show]");
    if (cardShow) {
      state.cardShow = cardShow.dataset.cardShow === "on";
      void chrome.storage.local.set({ [CARD_SHOW_KEY]: state.cardShow });
      render();
      return;
    }
    const obsList = target.closest?.("[data-obs-list]");
    if (obsList) {
      state.obsListMode = obsList.dataset.obsList === "scroll" ? "scroll" : "shrink";
      void chrome.storage.local.set({ [OBS_LIST_KEY]: state.obsListMode });
      render();
      return;
    }
    const obsControls = target.closest?.("[data-obs-controls]");
    if (obsControls) {
      state.obsControls = obsControls.dataset.obsControls === "on";
      void chrome.storage.local.set({ [OBS_CONTROLS_KEY]: state.obsControls });
      render();
      return;
    }
    const obsRunner = target.closest?.("[data-obs-runner]");
    if (obsRunner) {
      state.obsRunner = readObsRunner(obsRunner.dataset.obsRunner);
      void chrome.storage.local.set({ [OBS_RUNNER_KEY]: state.obsRunner });
      render();
      return;
    }
    const obsVoters = target.closest?.("[data-obs-voters]");
    if (obsVoters) {
      state.obsVoters = readObsVoters(obsVoters.dataset.obsVoters);
      void chrome.storage.local.set({ [OBS_VOTERS_KEY]: state.obsVoters });
      render();
      return;
    }
    const anon = target.closest?.("[data-anon]");
    if (anon) {
      readForm();
      state.draft.anonymous = anon.dataset.anon === "on";
      saveDraft();
      renderForm();
      return;
    }
    const duration = target.closest?.("[data-duration]");
    if (duration) {
      readForm();
      state.draft.duration = duration.dataset.duration === "custom" ? "custom" : Number(duration.dataset.duration);
      saveDraft();
      renderForm();
      if (state.draft.duration === "custom") pollClock.roll();
      return;
    }
    if (target.closest?.("#cpAddOption")) {
      readForm();
      if (state.draft.options.length < ENGINE.MAX_OPTIONS) {
        state.draft.options.push({ label: "", keyword: "" });
        saveDraft();
        $("cpOptions").replaceChildren();
        renderForm();
        $("cpOptions").lastElementChild?.querySelector("input")?.focus();
      }
      return;
    }
    const remove = target.closest?.("[data-remove-option]");
    if (remove) {
      readForm();
      state.draft.options.splice(Number(remove.dataset.removeOption), 1);
      saveDraft();
      $("cpOptions").replaceChildren();
      renderForm();
      return;
    }
    if (target.closest?.("#cpStart")) {
      readForm();
      const def = ENGINE.normalizeDefinition(draftDefinition());
      const error = ENGINE.definitionError(def);
      if (error) {
        showError(error);
        return;
      }
      showError("");
      const response = await send({ type: "chatPoll:cmd", cmd: "start", def: draftDefinition() });
      if (!response?.ok) {
        showError(response?.error || "치지직 탭에 보내지 못했습니다. 내 방송 화면이 열려 있는지 확인해 주세요.");
        return;
      }
      rememberRecent("poll");
      accept(response);
      render();
      if (state.draft.obsOnStart !== false) void openObs("poll");
      return;
    }
    if (target.closest?.("#cpStop")) {
      accept(await send({ type: "chatPoll:cmd", cmd: "stop" }));
      render();
      return;
    }
    const extend = target.closest?.("[data-extend]");
    if (extend) {
      accept(await send({ type: "chatPoll:cmd", cmd: "extend", seconds: Number(extend.dataset.extend) }));
      render();
      return;
    }
    if (target.closest?.("#cpNew")) {
      openNewForm("poll", false);
      return;
    }
    if (target.closest?.("#cpRoulette, #cpRouletteAgain")) {
      hideHelp();
      const response = await send({ type: "chatPoll:cmd", cmd: "pollRoulette" });
      if (response && !response.ok) showError(response.error || "");
      accept(response);
      render();
      return;
    }
    if (target.closest?.("#cpRouletteClose")) {
      accept(await send({ type: "chatPoll:cmd", cmd: "pollRouletteClose" }));
      render();
      return;
    }
    if (target.closest?.("#cpAgain")) {
      const snap = state.snapshot;
      if (!snap) return;
      const response = await send({ type: "chatPoll:cmd", cmd: "start", def: pollAgainDef(snap) });
      if (response?.ok) accept(response);
      render();
      return;
    }
    const layout = target.closest?.("[data-obs-layout]");
    if (layout) {
      state.obsLayout = readObsLayout(layout.dataset.obsLayout);
      void chrome.storage.local.set({ [OBS_LAYOUT_KEY]: state.obsLayout });
      setLayoutPreview(state.obsLayout);
      render();
      return;
    }
    const bg = target.closest?.("[data-obs-bg]");
    if (bg) {
      setObsOpt("bg", bg.dataset.obsBg);
      render();
      return;
    }
    if (target.closest?.("#cpOpenObs")) void openObs(state.tab);
  });

  function setObsScale(value) {
    const next = readObsScale(Math.min(OBS_SCALE_MAX, Math.max(OBS_SCALE_MIN, value)));
    if (next === state.obsScale) return;
    setObsOpt("scale", next);
    render();
  }


  // ── 숫자 칸 + 오른쪽 ▲▼(통나무파워 '직접 추가'의 획득량 칸과 같은 모양): OBS 창 크기 '직접' 너비·높이 ──
  // ▲▼ 는 data-spin-step 씩(Shift 10배), 칸 위에서 휠로도 바꾼다. 바꾸면 change 를 보내 적용한다.
  function spinRange(input) {
    return { min: Number(input.dataset.spinMin) || 0, max: Number(input.dataset.spinMax) || Infinity, step: Number(input.dataset.spinStep) || 1 };
  }
  function syncSpinButtons(input) {
    const { min, max } = spinRange(input);
    const value = Number(input.value);
    const wrap = input.closest(".cp-spin");
    const up = wrap?.querySelector('[data-spin="up"]');
    const down = wrap?.querySelector('[data-spin="down"]');
    if (up) up.disabled = Number.isFinite(value) && value >= max;
    if (down) down.disabled = Number.isFinite(value) && value <= min;
  }
  function stepSpin(input, direction, big) {
    const { min, max, step } = spinRange(input);
    const current = Number(String(input.value).replace(/\D/g, "")) || min;
    input.value = String(Math.min(max, Math.max(min, current + direction * step * (big ? 10 : 1))));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }
  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-spin]");
    if (!button || button.disabled) return;
    const input = $(button.dataset.spinFor);
    if (input) stepSpin(input, button.dataset.spin === "up" ? 1 : -1, event.shiftKey);
  });
  document.addEventListener(
    "wheel",
    (event) => {
      const wrap = event.target.closest?.(".cp-spin");
      if (!wrap || !event.deltaY) return;
      event.preventDefault();
      const input = wrap.querySelector("input");
      if (input) stepSpin(input, event.deltaY < 0 ? 1 : -1, event.shiftKey);
    },
    { passive: false },
  );

  // OBS 조작 줄: 뽑기 인원·구독 개월도 휠로.
  if (VIEW === "obs") {
    document.addEventListener("wheel", (event) => {
      const group = event.target.closest?.(".cp-obs-ctl-count");
      if (!group || !event.deltaY) return;
      event.preventDefault();
      void runObsControl(`${group.dataset.obsCount}${event.deltaY < 0 ? "+1" : "-1"}`);
    }, { passive: false });
    // 펼친 고르는 칸: Esc 로 닫는다(바깥을 누르면 아래 클릭 처리에서 닫는다).
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && state.obsMenuOpen) {
        state.obsMenuOpen = "";
        renderObsControls();
      }
    });
  }

  // 조절 묶음(뽑을 인원·OBS 크기) 위에서 휠을 돌려도 바꾼다(위로 = 크게). 트랙패드처럼 잘게 오는 휠은 모아서 한 칸씩.
  let stepperWheelAcc = 0;
  let stepperWheelAt = 0;
  document.addEventListener(
    "wheel",
    (event) => {
      const group = event.target.closest?.(".cp-stepper");
      if (!group) return;
      event.preventDefault();
      const now = performance.now();
      if (now - stepperWheelAt > 400) stepperWheelAcc = 0;
      stepperWheelAt = now;
      stepperWheelAcc += event.deltaMode === 1 ? event.deltaY * 40 : event.deltaY;
      if (Math.abs(stepperWheelAcc) < 40) return;
      const up = stepperWheelAcc < 0;
      stepperWheelAcc = 0;
      if (group.hasAttribute("data-obs-scale-group")) {
        setObsScale(state.obsScale + (up ? 10 : -10));
        return;
      }
      (group.querySelector(`[data-count-step="${up ? 1 : -1}"]`) || group.querySelector(`[data-sub-step="${up ? 1 : -1}"]`))?.click();
    },
    { passive: false },
  );

  const RAFFLE_CLICK_SELECTOR =
    "[data-kind-tab], [data-entry], [data-raffle-duration], [data-count-step], [data-filter], [data-sub-mode], [data-sub-step], [data-raffle-reveal], #crStart, #crClose, [data-raffle-extend], #crDraw, [data-redraw], #crNew, #crClear, #crWinnersToggle, [data-winner-fold], [data-obs-scale], [data-obs-size], [data-winner-card], #crCardsToggle, [data-winner-chats], [data-auto-redraw], [data-redraw-early-skip], [data-raffle-seq], #crSeqNext, #crSeqCancel, #crDrawClose, #crReopen, [data-prev-clear], [data-raffle-reopen], [data-card-chats], [data-copy-marker], #crCopyWinners, [data-wait-action], [data-remove-winner], [data-raffle-list], [data-open-obs-list]";

  // 추첨 탭의 단추들. 처리했으면 true.
  async function handleRaffleClick(target) {
    const tabButton = target.closest?.("[data-kind-tab]");
    if (tabButton) {
      state.tab = tabButton.dataset.kindTab === "raffle" ? "raffle" : "poll";
      try {
        localStorage.setItem(TAB_KEY, state.tab);
      } catch {}
      // 채팅창 카드·OBS 창도 이 탭 쪽을 보인다(그쪽이 있을 때만 — 치지직 탭이 정한다).
      accept(await send({ type: "chatPoll:cmd", cmd: "show", kind: state.tab }));
      render();
      return true;
    }
    const entry = target.closest?.("[data-entry]");
    if (entry) {
      readRaffleForm();
      state.raffleDraft.entry = entry.dataset.entry === "chat" ? "chat" : "command";
      saveRaffleDraft();
      renderRaffleForm();
      return true;
    }
    const duration = target.closest?.("[data-raffle-duration]");
    if (duration) {
      readRaffleForm();
      state.raffleDraft.duration = Number(duration.dataset.raffleDuration) || 0;
      saveRaffleDraft();
      renderRaffleForm();
      return true;
    }
    const step = target.closest?.("[data-count-step]");
    if (step) {
      const input = $(step.closest(".cr-count")?.dataset.countFor || "");
      if (!input) return true;
      const max = Number(input.max) || RAFFLE.MAX_WINNERS;
      input.value = String(Math.min(max, RAFFLE.clampWinners(Number(input.value) + Number(step.dataset.countStep))));
      if (input.id === "crCount") readRaffleForm();
      if (input.id === "crDrawCount") state.drawWanted = Number(input.value);
      return true;
    }
    // 구독 개월 조건: 만들기(form)는 다음 추첨 값, 결과 화면(result)은 이 추첨에도 바로.
    const subMode = target.closest?.("[data-sub-mode]");
    const subStep = target.closest?.("[data-sub-step]");
    if (subMode || subStep) {
      const where = (subMode || subStep).closest("[data-raffle-filters]")?.dataset.raffleFilters;
      const base = RAFFLE.normalizeFilters(where === "result" ? state.raffle?.filters : state.raffleDraft.filters);
      const patch = subMode
        ? { subMonthMode: subMode.dataset.subMode }
        : { subMonths: RAFFLE.clampSubMonths(base.subMonths + Number(subStep.dataset.subStep)) };
      await applySubMonths(where, patch);
      return true;
    }
    const filterChip = target.closest?.("[data-filter]");
    if (filterChip) {
      const key = filterChip.dataset.filter;
      const where = filterChip.closest("[data-raffle-filters]")?.dataset.raffleFilters;
      const on = filterChip.getAttribute("aria-pressed") !== "true";
      // 결과 화면에서 바꾸면 이 추첨에 바로 적용하고, 다음 추첨 기본값으로도 기억한다.
      state.raffleDraft.filters = RAFFLE.normalizeFilters({ ...state.raffleDraft.filters, [key]: on });
      saveRaffleDraft();
      if (where === "result") accept(await send({ type: "chatPoll:cmd", cmd: "raffleFilters", filters: { [key]: on } }));
      render();
      return true;
    }
    const reveal = target.closest?.("[data-raffle-reveal]");
    if (reveal) {
      state.raffleReveal = reveal.dataset.raffleReveal === "instant" ? "instant" : "slot";
      void chrome.storage.local.set({ [RAFFLE_REVEAL_KEY]: state.raffleReveal });
      render();
      return true;
    }
    if (target.closest?.("#crStart")) {
      readRaffleForm();
      const def = RAFFLE.normalizeDefinition(raffleDefinition());
      const error = RAFFLE.definitionError(def);
      $("crError").textContent = error;
      $("crError").hidden = !error;
      if (error) return true;
      const response = await send({ type: "chatPoll:cmd", cmd: "raffleStart", def: raffleDefinition() });
      if (!response?.ok) {
        $("crError").textContent = response?.error || "치지직 탭에 보내지 못했습니다. 내 방송 화면이 열려 있는지 확인해 주세요.";
        $("crError").hidden = false;
        return true;
      }
      rememberRecent("raffle");
      accept(response);
      render();
      if (state.draft.obsOnStart !== false) void openObs("raffle");
      return true;
    }
    if (target.closest?.("#crClose")) {
      accept(await send({ type: "chatPoll:cmd", cmd: "raffleClose" }));
      render();
      return true;
    }
    const extend = target.closest?.("[data-raffle-extend]");
    if (extend) {
      accept(await send({ type: "chatPoll:cmd", cmd: "raffleExtend", seconds: Number(extend.dataset.raffleExtend) }));
      render();
      return true;
    }
    if (target.closest?.("#crDraw, #crDrawClose")) {
      const response = await send({ type: "chatPoll:cmd", cmd: "raffleDraw", count: RAFFLE.clampWinners($("crDrawCount").value), close: Boolean(target.closest("#crDrawClose")) });
      $("crDrawError").textContent = response && !response.ok ? response.error || "" : "";
      $("crDrawError").hidden = !$("crDrawError").textContent;
      accept(response);
      render();
      return true;
    }
    const redo = target.closest?.("[data-redraw]");
    if (redo) {
      const response = await send({ type: "chatPoll:cmd", cmd: "raffleRedraw", index: Number(redo.dataset.redraw) });
      $("crDrawError").textContent = response && !response.ok ? response.error || "" : "";
      $("crDrawError").hidden = !$("crDrawError").textContent;
      accept(response);
      render();
      return true;
    }
    if (target.closest?.("#crWinnersToggle")) {
      const winners = state.raffle?.winners || [];
      const anyOpen = winners.some((winner) => !state.closedWinnerChats.has(winnerKey(winner)));
      state.closedWinnerChats = anyOpen ? new Set(winners.map(winnerKey)) : new Set();
      render();
      return true;
    }
    const fold = target.closest?.("[data-winner-fold]");
    if (fold) {
      const key = fold.dataset.winnerFold;
      if (state.closedWinnerChats.has(key)) state.closedWinnerChats.delete(key);
      else state.closedWinnerChats.add(key);
      render();
      return true;
    }
    const waitAction = target.closest?.("[data-wait-action]");
    if (waitAction) {
      hideHelp();
      accept(await send({ type: "chatPoll:cmd", cmd: "raffleWait", index: Number(waitAction.dataset.waitIndex), action: waitAction.dataset.waitAction }));
      render();
      return true;
    }
    const removeWinner = target.closest?.("[data-remove-winner]");
    if (removeWinner) {
      hideHelp();
      accept(await send({ type: "chatPoll:cmd", cmd: "raffleRemoveWinner", index: Number(removeWinner.dataset.removeWinner) }));
      render();
      return true;
    }
    const cardChats = target.closest?.("[data-card-chats]");
    if (cardChats) {
      state.obsCardChats = cardChats.dataset.cardChats === "on";
      void chrome.storage.local.set({ [RAFFLE_CARD_CHATS_KEY]: state.obsCardChats });
      render();
      return true;
    }
    const marker = target.closest?.("[data-copy-marker]");
    if (marker) {
      state.copy.marker = marker.dataset.copyMarker;
      saveCopy();
      render();
      if (state.copy.marker === "custom") $("crCopyCustom").focus();
      return true;
    }
    if (target.closest?.("#crCopyWinners")) {
      await copyWinners();
      return true;
    }
    const seqChip = target.closest?.("[data-raffle-seq]");
    if (seqChip) {
      // 결과 화면에서 바꾸면 이 추첨에 바로 적용하고, 다음 추첨 기본값으로도 기억한다.
      state.raffleDraft.sequential = RAFFLE.SEQ_MODES.includes(seqChip.dataset.raffleSeq) ? seqChip.dataset.raffleSeq : "off";
      saveRaffleDraft();
      if (seqChip.closest("[data-raffle-seq-group]")?.dataset.raffleSeqGroup === "result") {
        accept(await send({ type: "chatPoll:cmd", cmd: "raffleSequential", mode: state.raffleDraft.sequential }));
      }
      render();
      return true;
    }
    if (target.closest?.("#crSeqNext")) {
      const response = await send({ type: "chatPoll:cmd", cmd: "raffleSeqNext" });
      $("crDrawError").textContent = response && !response.ok ? response.error || "" : "";
      $("crDrawError").hidden = !$("crDrawError").textContent;
      accept(response);
      render();
      return true;
    }
    // 추가 모집: 시간을 고르면 바로 다시 모집한다(참여자·당첨자는 그대로).
    if (target.closest?.("#crReopen")) {
      const open = $("crReopenRow").hidden;
      $("crReopenRow").hidden = !open;
      $("crReopen").setAttribute("aria-expanded", String(open));
      return true;
    }
    const prevClear = target.closest?.("[data-prev-clear]");
    if (prevClear) {
      if (!prevClear.dataset.armed) {
        prevClear.dataset.armed = "1";
        setText(prevClear, "한 번 더 누르면 지웁니다");
        setTimeout(() => {
          delete prevClear.dataset.armed;
          render();
        }, 3000);
        return true;
      }
      delete prevClear.dataset.armed;
      accept(await send({ type: "chatPoll:cmd", cmd: "rafflePreviousClear" }));
      render();
      return true;
    }
    const reopen = target.closest?.("[data-raffle-reopen]");
    if (reopen) {
      accept(await send({ type: "chatPoll:cmd", cmd: "raffleReopen", seconds: Number(reopen.dataset.raffleReopen) || 0 }));
      $("crReopenRow").hidden = true;
      $("crReopen").setAttribute("aria-expanded", "false");
      render();
      return true;
    }
    if (target.closest?.("#crSeqCancel")) {
      accept(await send({ type: "chatPoll:cmd", cmd: "raffleSeqCancel" }));
      render();
      return true;
    }
    const earlyChip = target.closest?.("[data-redraw-early-skip]");
    if (earlyChip) {
      // 이 추첨에 바로 적용하고, 다음 추첨 기본값으로도 기억한다.
      state.raffleDraft.redrawSkipEarly = earlyChip.dataset.redrawEarlySkip === "1";
      saveRaffleDraft();
      accept(await send({ type: "chatPoll:cmd", cmd: "raffleRedrawEarly", skip: state.raffleDraft.redrawSkipEarly }));
      render();
      return true;
    }
    const autoRedraw = target.closest?.("[data-auto-redraw]");
    if (autoRedraw) {
      // 결과 화면에서 바꾸면 이 추첨에 바로 적용하고, 다음 추첨 기본값으로도 기억한다.
      const where = autoRedraw.closest("[data-auto-redraw-group]")?.dataset.autoRedrawGroup;
      const custom = autoRedraw.dataset.autoRedraw === "custom";
      const seconds = custom ? RAFFLE.normalizeAutoRedraw(state.raffleDraft.autoRedrawCustom) || 45 : Number(autoRedraw.dataset.autoRedraw) || 0;
      await applyAutoRedraw(where, seconds, custom);
      if (custom) redrawClocks[where]?.roll();
      return true;
    }

    const cardButton = target.closest?.("[data-winner-card]");
    if (cardButton) {
      accept(await send({ type: "chatPoll:cmd", cmd: "raffleCard", index: Number(cardButton.dataset.winnerCard), open: !cardButton.dataset.open }));
      render();
      return true;
    }
    if (target.closest?.("#crCardsToggle")) {
      const anyCard = (state.raffle?.winners || []).some((winner) => winner.card);
      accept(await send({ type: "chatPoll:cmd", cmd: "raffleCard", index: -1, open: !anyCard }));
      render();
      return true;
    }
    const raffleList = target.closest?.("[data-raffle-list]");
    if (raffleList) {
      state.raffleList = readRaffleList(raffleList.dataset.raffleList);
      void chrome.storage.local.set({ [RAFFLE_LIST_KEY]: state.raffleList });
      render();
      return true;
    }
    const listWindow = target.closest?.("[data-open-obs-list]");
    if (listWindow) {
      void openObs("raffle", listWindow.dataset.openObsList);
      return true;
    }
    const winnerChats = target.closest?.("[data-winner-chats]");
    if (winnerChats) {
      state.obsWinnerChats = readClosedCards(winnerChats.dataset.winnerChats);
      void chrome.storage.local.set({ [RAFFLE_WINNER_CHATS_KEY]: state.obsWinnerChats });
      render();
      return true;
    }
    const size = target.closest?.("[data-obs-size]");
    if (size) {
      // 창 크기 단계: 내용 크기를 그 단계 값으로 맞추고, 열린 OBS 창(투표·추첨)에 너비·높이를 맞추라고 알린다.
      // '직접'은 내용 크기를 그대로 두고 적어 둔 너비·높이로 바꾼다.
      setObsOpt("size", size.dataset.obsSize);
      if (state.obsSize !== "custom") setObsOpt("scale", OBS_SIZES[state.obsSize].scale);
      sendObsWindowSize();
      render();
      return true;
    }
    const scale = target.closest?.("[data-obs-scale]");
    if (scale) {
      setObsScale(scale.dataset.obsScale === "reset" ? 100 : state.obsScale + (scale.dataset.obsScale === "up" ? 10 : -10));
      return true;
    }
    if (target.closest?.("#crNew")) {
      openNewForm("raffle", false);
      return true;
    }
    if (target.closest?.("#crClear")) {
      accept(await send({ type: "chatPoll:cmd", cmd: "raffleClear" }));
      render();
      return true;
    }
    return false;
  }

  // OBS 모양·배경은 조작 창에서 바꾸면 OBS 창이 바로 따라간다.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes[OBS_LAYOUT_KEY]) state.obsLayout = readObsLayout(changes[OBS_LAYOUT_KEY].newValue);
    // 종류별 OBS 설정(배경·크기·투명 닉네임 보기)
    let obsOptChanged = false;
    for (const kind of ["poll", "raffle"]) {
      for (const [name, key] of Object.entries(OBS_OPT_KEYS[kind])) {
        if (!changes[key]) continue;
        obsOptsOf(kind)[name] = readObsOpt(name, changes[key].newValue);
        obsOptChanged = true;
      }
    }
    if (changes[OBS_VOTERS_KEY]) state.obsVoters = readObsVoters(changes[OBS_VOTERS_KEY].newValue);
    if (changes[OBS_RUNNER_KEY]) state.obsRunner = readObsRunner(changes[OBS_RUNNER_KEY].newValue);
    if (changes[OBS_LIST_KEY]) state.obsListMode = changes[OBS_LIST_KEY].newValue === "scroll" ? "scroll" : "shrink";
    if (changes[OBS_CONTROLS_KEY]) {
      state.obsControls = changes[OBS_CONTROLS_KEY].newValue !== false;
      // 줄을 켜고 끄면 OBS 창 높이도 줄만큼 바꿔 방송에 잡히는 크기를 그대로 둔다.
      if (VIEW === "obs") setTimeout(sizeObsWindowOnce, 50);
    }
    if (changes[OBS_HIDE_KEY]) state.obsHide = changes[OBS_HIDE_KEY].newValue !== false;
    if (changes[HIDE_CONTROL_KEY]) state.hideControl = changes[HIDE_CONTROL_KEY].newValue === true;
    if (changes[HIDE_CARD_KEY]) state.hideCard = changes[HIDE_CARD_KEY].newValue !== false;
    if (changes[CARD_SHOW_KEY]) state.cardShow = changes[CARD_SHOW_KEY].newValue !== false;
    if (changes[CLOSE_MODE_KEY]) state.closeMode = changes[CLOSE_MODE_KEY].newValue === "close" ? "close" : "ask";
    if (changes[RAFFLE_CARD_CHATS_KEY]) state.obsCardChats = changes[RAFFLE_CARD_CHATS_KEY].newValue !== false;
    if (changes[RAFFLE_WINNER_CHATS_KEY]) state.obsWinnerChats = readClosedCards(changes[RAFFLE_WINNER_CHATS_KEY].newValue);
    if (changes[RAFFLE_LIST_KEY]) state.raffleList = readRaffleList(changes[RAFFLE_LIST_KEY].newValue);
    if (changes[RAFFLE_REVEAL_KEY]) state.raffleReveal = changes[RAFFLE_REVEAL_KEY].newValue === "instant" ? "instant" : "slot";
    if (obsOptChanged || [OBS_LAYOUT_KEY, OBS_VOTERS_KEY, OBS_RUNNER_KEY, OBS_CONTROLS_KEY, OBS_LIST_KEY, OBS_HIDE_KEY, HIDE_CONTROL_KEY, HIDE_CARD_KEY, CARD_SHOW_KEY, CLOSE_MODE_KEY, RAFFLE_REVEAL_KEY, RAFFLE_WINNER_CHATS_KEY, RAFFLE_CARD_CHATS_KEY, RAFFLE_LIST_KEY].some((key) => changes[key])) render();
  });

  // 남은 시간은 1초마다 다시 그린다(같은 컴퓨터 시계라 탭과 어긋나지 않는다).
  setInterval(() => {
    if ((state.snapshot && isRunning(state.snapshot)) || (state.raffle && isCollecting(state.raffle))) render();
    // 자동 다시 뽑기 남은 시간: 글자만 바꾸고, 0초가 되면 치지직 탭에 알린다(숨은 탭은 타이머가 늦어진다).
    if (tickWaits() && VIEW === "control") void send({ type: "chatPoll:cmd", cmd: "raffleTick" });
  }, 1000);

  // 리모컨 추첨 참여자 목록 높이: 아래 손잡이를 끌어 정한다(최대 높이 — 사람이 적으면 그만큼만). 두 번 누르면 기본(220px),
  // 손잡이에 초점을 두고 ↑↓ 로 20px 씩. 백업에 들어가는 저장값(cheeseChatRaffleEntrantsHeight)으로 다른 리모컨 창과도 맞춘다.
  // ⚠ 예전에는 220px 고정이라, 넓은 창 세 열에서 당첨 전 참여자 목록이 가운데 열 위에 있으면 아래가 비어도 목록 안에서
  //   스크롤해야 했다.
  const ENTRANTS_HEIGHT_KEY = "cheeseChatRaffleEntrantsHeight";
  const ENTRANTS_HEIGHT = { min: 80, max: 1600, step: 20 };
  function initEntrantsResize() {
    const list = $("crEntrants");
    const grip = $("crEntrantsGrip");
    if (!list || !grip) return;
    const clamp = (value) => Math.round(Math.min(ENTRANTS_HEIGHT.max, Math.max(ENTRANTS_HEIGHT.min, value)));
    const apply = (value) => {
      const n = Number(value);
      if (Number.isFinite(n) && n > 0) list.style.setProperty("--cr-entrants-h", `${clamp(n)}px`);
      else list.style.removeProperty("--cr-entrants-h");
      grip.setAttribute("aria-valuenow", String(Math.round(maxHeight())));
    };
    const save = (value) => {
      if (value == null) void chrome.storage.local.remove(ENTRANTS_HEIGHT_KEY);
      else void chrome.storage.local.set({ [ENTRANTS_HEIGHT_KEY]: clamp(value) });
    };
    const maxHeight = () => parseFloat(getComputedStyle(list).maxHeight) || 220;
    // 끌기는 보이는 높이에서 시작하고, 끄는 동안에는 그 높이로 채워 보인다(사람이 적어 목록이 짧아도 손잡이가 따라오게).
    // 놓으면 최대 높이로만 남는다.
    let drag = null;
    grip.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      grip.setPointerCapture(event.pointerId);
      drag = { y: event.clientY, h: Math.max(ENTRANTS_HEIGHT.min, list.getBoundingClientRect().height), id: event.pointerId };
      document.body.classList.add("is-resizing-entrants");
    });
    grip.addEventListener("pointermove", (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      const next = clamp(drag.h + event.clientY - drag.y);
      apply(next);
      list.style.minHeight = `${next}px`;
    });
    const end = (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      drag = null;
      list.style.minHeight = "";
      document.body.classList.remove("is-resizing-entrants");
      save(parseFloat(list.style.getPropertyValue("--cr-entrants-h")) || null);
    };
    grip.addEventListener("pointerup", end);
    grip.addEventListener("pointercancel", end);
    grip.addEventListener("dblclick", () => {
      apply(null);
      save(null);
    });
    grip.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
      event.preventDefault();
      const next = clamp(maxHeight() + (event.key === "ArrowDown" ? ENTRANTS_HEIGHT.step : -ENTRANTS_HEIGHT.step));
      apply(next);
      save(next);
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes[ENTRANTS_HEIGHT_KEY] && !drag) apply(changes[ENTRANTS_HEIGHT_KEY].newValue);
    });
    void chrome.storage.local.get(ENTRANTS_HEIGHT_KEY).then((data) => apply(data?.[ENTRANTS_HEIGHT_KEY]), () => {});
  }
  if (VIEW === "control") initEntrantsResize();

  window.__cheeseChatPollPage = {
    state,
    accept(response) {
      accept(response);
      render();
    },
  };

  void (async () => {
    try {
      const optKeys = [...Object.values(OBS_OPT_KEYS.poll), ...Object.values(OBS_OPT_KEYS.raffle)];
      const data = await chrome.storage.local.get([OBS_LAYOUT_KEY, OBS_VOTERS_KEY, OBS_RUNNER_KEY, OBS_CONTROLS_KEY, OBS_LIST_KEY, OBS_HIDE_KEY, HIDE_CONTROL_KEY, HIDE_CARD_KEY, CARD_SHOW_KEY, CLOSE_MODE_KEY, RAFFLE_REVEAL_KEY, RAFFLE_WINNER_CHATS_KEY, RAFFLE_CARD_CHATS_KEY, RAFFLE_LIST_KEY, ...optKeys]);
      // 종류별 OBS 설정: 추첨 쪽 값이 아직 없으면 투표 쪽(예전에 함께 쓰던 값)을 물려받는다.
      for (const kind of ["poll", "raffle"]) {
        const opts = obsOptsOf(kind);
        for (const [name, key] of Object.entries(OBS_OPT_KEYS[kind])) {
          const value = data?.[key] !== undefined ? data[key] : data?.[OBS_OPT_KEYS.poll[name]];
          opts[name] = readObsOpt(name, value);
        }
      }
      state.obsCardChats = data?.[RAFFLE_CARD_CHATS_KEY] !== false;
      state.obsWinnerChats = readClosedCards(data?.[RAFFLE_WINNER_CHATS_KEY]);
      state.raffleList = readRaffleList(data?.[RAFFLE_LIST_KEY]);
      state.raffleReveal = data?.[RAFFLE_REVEAL_KEY] === "instant" ? "instant" : "slot";
      state.closeMode = data?.[CLOSE_MODE_KEY] === "close" ? "close" : "ask";
      // 결과 가리기 기본값: 조작 창은 보임, 채팅창 카드·OBS 는 가림(방송에 나가는 곳). 저장값이 있으면 그것.
      state.obsHide = data?.[OBS_HIDE_KEY] !== false;
      state.hideControl = data?.[HIDE_CONTROL_KEY] === true;
      state.hideCard = data?.[HIDE_CARD_KEY] !== false;
      state.cardShow = data?.[CARD_SHOW_KEY] !== false;
      state.obsVoters = readObsVoters(data?.[OBS_VOTERS_KEY]);
      state.obsRunner = readObsRunner(data?.[OBS_RUNNER_KEY]);
      state.obsControls = data?.[OBS_CONTROLS_KEY] !== false;
      state.obsListMode = data?.[OBS_LIST_KEY] === "scroll" ? "scroll" : "shrink";
      state.obsLayout = readObsLayout(data?.[OBS_LAYOUT_KEY]);
    } catch {}
    if (VIEW === "control" && ["poll", "raffle"].includes(params.get("new"))) {
      // OBS 조작 줄 '새 투표·새 추첨'으로 열린 리모컨: 그 만들기 화면부터. 주소에서 표시는 지운다(같은 창을 다시 찾게).
      openNewForm(params.get("new"), false);
      const url = new URL(location.href);
      url.searchParams.delete("new");
      history.replaceState(null, "", url.href);
    }
    if (VIEW !== "obs") await loadCreateData();
    // 저장된 창 크기('직접' 등)를 읽은 뒤에만 처음 창 크기를 맞춘다.
    state.obsOptsLoaded = true;
    // OBS 의 '창 캡처'에서 고를 때 구분되게 종류를 제목에 넣는다.
    document.title = VIEW === "obs"
      ? `치즈 플래터 - 채팅 ${OBS_KIND === "poll" ? "투표" : OBS_KIND === "raffle" ? "추첨" : "투표·추첨"} OBS${OBS_LIST_FIXED ? ` (${RAFFLE_LIST_TEXT[OBS_LIST_FIXED]})` : ""}`
      : "치즈 플래터 - 채팅 투표·추첨 리모컨";
    render();
    await refresh();
    connectControlPort();
  })();

  // 만들던 것(브라우저 세션)과 지난 설정(백업에 들어가는 저장소)을 읽는다. 예전 localStorage 값은 옮기거나 지운다.
  async function loadCreateData() {
    let legacy = {};
    try {
      legacy = {
        draft: JSON.parse(localStorage.getItem(DRAFT_KEY) || "null"),
        recent: { poll: JSON.parse(localStorage.getItem(RECENT_KEYS.poll) || "null"), raffle: JSON.parse(localStorage.getItem(RECENT_KEYS.raffle) || "null") },
      };
      // 예전 만들기 입력의 'OBS 결과 창도 열기'만 따로 옮긴다(입력 자체는 브라우저를 다시 열면 지워지는 값이 되었다).
      if (legacy.draft?.obsOnStart === false && localStorage.getItem(OBS_ON_START_KEY) == null) localStorage.setItem(OBS_ON_START_KEY, "false");
      for (const key of [DRAFT_KEY, RAFFLE_DRAFT_KEY, RECENT_KEYS.poll, RECENT_KEYS.raffle]) localStorage.removeItem(key);
    } catch {}
    try {
      const session = (await chrome.storage.session?.get([DRAFT_KEY, RAFFLE_DRAFT_KEY])) || {};
      state.draft = loadDraft(session[DRAFT_KEY]);
      state.raffleDraft = loadRaffleDraft(session[RAFFLE_DRAFT_KEY]);
    } catch {}
    try {
      const stored = await chrome.storage.local.get([RECENT_KEYS.poll, RECENT_KEYS.raffle]);
      for (const kind of ["poll", "raffle"]) {
        const raw = stored?.[RECENT_KEYS[kind]] ?? legacy.recent?.[kind];
        recentCache[kind] = readRecent(kind, raw);
        if (stored?.[RECENT_KEYS[kind]] === undefined && recentCache[kind].length) saveRecent(kind);
      }
    } catch {}
  }

  if (VIEW !== "obs") {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      let changed = false;
      for (const kind of ["poll", "raffle"]) {
        const change = changes[RECENT_KEYS[kind]];
        if (!change) continue;
        recentCache[kind] = readRecent(kind, change.newValue);
        changed = true;
      }
      if (changed) render();
    });
  }

  // 조작 창이 열려 있는 동안 치지직 탭과 연결을 유지한다. 창을 닫으면 끊기고, 탭(chatPoll.js)이 그걸 보고
  // (투표가 끝났거나 없으면) OBS 창·채팅창 카드를 함께 닫을지 묻는다. 탭이 새로 읽히면 다시 붙는다.
  function connectControlPort() {
    if (VIEW !== "control" || !TAB_ID) return;
    try {
      const port = chrome.tabs.connect(TAB_ID, { name: "chatPollControl" });
      port.onDisconnect.addListener(() => {
        void chrome.runtime.lastError;
        setTimeout(connectControlPort, 2000);
      });
    } catch {}
  }
})();

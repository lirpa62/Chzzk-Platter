// 치즈 플래터 - 채팅 투표·추첨 창(chatPoll.html)
// ?tab=<치지직 탭 번호>            조작 창: 투표 | 추첨 탭(만들기·진행·결과·항목별 투표자 / 모집·뽑기·당첨자 채팅)
// ?tab=<치지직 탭 번호>&view=obs   OBS 결과 창: 방송 화면에 창 캡처로 얹는다
// 정본은 치지직 탭(chatPoll.js)이다. 이 창은 그 탭이 보낸 상태만 그리고, 명령은 그 탭으로 보낸다.
(() => {
  "use strict";

  const ENGINE = globalThis.CheeseChatPollEngine;
  const RAFFLE = globalThis.CheeseChatRaffleEngine;
  const WHEEL = globalThis.CheeseChatWheelEngine;
  const LADDER = globalThis.CheeseChatLadderEngine;
  const TIMER = globalThis.CheeseChatTimerEngine;
  const params = new URLSearchParams(location.search);
  const TAB_ID = Number(params.get("tab")) || 0;
  const VIEW = params.get("view") === "obs" ? "obs" : "control";
  // 룰렛 후원 연동은 꺼 둔다(치지직 탭 chatPoll.js 의 같은 이름 값과 함께 바꾼다). 끄면 후원 연동·들어온 후원 칸,
  // 항목 표의 명령어 열(후원 메시지로 넓이를 더할 때만 쓴다)을 숨기고, 후원을 말하는 설명은 data-help-no-donation 글로 바꾼다.
  const WHEEL_DONATION_ENABLED = false;
  if (!WHEEL_DONATION_ENABLED) {
    document.documentElement.dataset.wheelDonation = "off";
    for (const node of document.querySelectorAll("[data-help-no-donation]")) node.dataset.help = node.dataset.helpNoDonation;
    const cmdNote = document.querySelector(".cw-cmd-note");
    if (cmdNote) cmdNote.textContent = "넓이 칸은 마우스 휠로도 바꿉니다.";
  }
  // OBS 창 종류: poll(투표만) | raffle(추첨만) | ""(마지막에 시작한 쪽을 따라감 — 예전 창). 투표와 추첨을 동시에
  // 방송 화면에 올리려면 종류별로 창을 따로 띄워 각각 창 캡처한다.
  // talk(대화 1:1·1:N)·wheel(항목 룰렛)은 늘 종류를 붙여 연다.
  const OBS_KIND = ["poll", "raffle", "talk", "wheel", "ladder", "timer"].includes(params.get("kind")) ? params.get("kind") : "";
  // 리모컨 없이 읽어 주기를 맡을 수 있는 OBS 창(대화·투표·추첨, 종류를 정하지 않은 예전 창). ⚠ 예전에는 대화 OBS 창만 읽었다.
  const OBS_TTS_READ = VIEW === "obs" && ["talk", "poll", "raffle", ""].includes(OBS_KIND);
  // 룰렛 OBS 창을 나눠 띄우기: part = wheel(돌림판만) | items(항목만) | results(최근 결과만). 빈 값이면 모두(나눠 띄운 것은 뺀다).
  const OBS_LADDER_PART = OBS_KIND === "ladder" && params.get("part") === "results" ? "results" : "";
  const OBS_WHEEL_PART = OBS_KIND === "wheel" && ["wheel", "items", "results"].includes(params.get("part")) ? params.get("part") : "";
  // 결과 가리기(항목별 비율·표 수·막대 채움·투표자): OBS·조작 창 각각. 투표 전에도 진행 중에도 바꾼다.
  // (채팅창 위 진행 카드는 뺐다 — 그 카드의 보이기·결과 가리기 값은 더 읽지 않는다.)
  const OBS_HIDE_KEY = "cheeseChatPollObsHide";
  const HIDE_CONTROL_KEY = "cheeseChatPollHideControl";
  // 조작 창을 닫을 때(투표가 끝났거나 없을 때) OBS 창: ask | close. 묻는 상자는 치지직 탭(chatPoll.js)이 띄운다.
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
  // 닫은 당첨자 카드는 늘 OBS 창 안(참여자 명단 위)에 닉네임만 남긴다(예전 '당첨자 닫은 카드' 숨김·닉네임만·채팅도 설정은 뺐다).
  // OBS 당첨자 카드 아래 채팅: true(기본) = 보이기, false = 카드만.
  const RAFFLE_CARD_CHATS_KEY = "cheeseChatRaffleObsCardChats";
  // 추첨 OBS 창 목록: all(당첨자 카드 + 참여자 명단) | winners(당첨자만) | entrants(참여자만). OBS 조작 줄 [보기]에서 바꾼다.
  // ⚠ 예전에는 만들기 질문에 '두 창으로 따로'(split)도 있었다. 고르면 'OBS 창 열기'가 두 창을 따로 열어, 한 창을 닫으면
  // 합쳐지지 않고 그 부분이 사라져 다루기 어려웠다 → 질문을 없애고 옛 split 은 all 로 읽는다. 따로 띄우기는 '따로 열기' 아이콘.
  // 주소에 &list=winners|entrants 를 붙여 연 창은 저장값과 상관없이 그 목록만 보인다(OBS 창 두 개로 따로 띄우기).
  // split 이면 'OBS 창 열기'·시작할 때 열기가 당첨자 창과 참여자 창을 연다(목록을 정하지 않은 창은 모두 보인다).
  const RAFFLE_LIST_KEY = "cheeseChatRaffleObsList";
  const RAFFLE_LIST_TEXT = { all: "모두", winners: "당첨자만", entrants: "참여자만" };
  function readRaffleList(value) {
    return value === "winners" || value === "entrants" ? value : "all";
  }
  const OBS_LIST_FIXED = params.get("view") === "obs" && ["winners", "entrants"].includes(params.get("list")) ? params.get("list") : "";
  function raffleListNow() {
    return OBS_LIST_FIXED || state.raffleList;
  }
  // 이 창에 실제로 보일 목록: 전체 추첨 OBS 창은 따로 연 창(&list=winners|entrants)이 열려 있는 동안 그 부분을 뺀다
  // (룰렛·사다리 '따로 띄우기'와 같다 — 그 창을 닫으면 다시 보인다). 둘 다 따로 열었으면 "none"(머리·참여 줄만).
  function raffleShowNow() {
    const base = raffleListNow();
    if (OBS_LIST_FIXED || VIEW !== "obs") return base;
    const winners = raffleListsOpen.has("winners");
    const entrants = raffleListsOpen.has("entrants");
    if (base === "all") return winners && entrants ? "none" : winners ? "entrants" : entrants ? "winners" : "all";
    if (base === "winners") return winners ? "none" : base;
    return entrants ? "none" : base;
  }
  // 당첨자 복사 양식(표시: number | dash | dot | custom, custom 글자). 이 브라우저 편의값이라 백업에 넣지 않는다.
  const COPY_KEY = "cheeseChatRaffleCopy";
  // lucide x(닫기·지우기 단추)
  const lucide = (paths) => `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  const ICONS = {
    pause: lucide('<rect x="14" y="4" width="4" height="16" rx="1"/><rect x="6" y="4" width="4" height="16" rx="1"/>'),
    play: lucide('<polygon points="6 3 20 12 6 21 6 3"/>'),
    // 당첨 확정(기다리던 당첨자를 다시 뽑지 않음): lucide circle-check
    circleCheck: lucide('<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>'),
    userX: lucide('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="17" x2="22" y1="8" y2="13"/><line x1="22" x2="17" y1="8" y2="13"/>'),
    // 다시 뽑기(기다리는 당첨자 자리를 새로 뽑기): lucide refresh-cw
    refreshCw: lucide('<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>'),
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
  // 창 크기 고르기(작게·크게·직접)는 리모컨에서 뺐다: 예전에 고른 값이 있어도 늘 '보통'으로 연다.
  function readObsSize() {
    return "normal";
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
    poll: { bg: OBS_BG_KEY, scale: OBS_SCALE_KEY, size: OBS_SIZE_KEY, custom: "cheeseChatPollObsCustomSize", transparent: OBS_TRANSPARENT_KEY },
    raffle: { bg: "cheeseChatRaffleObsBg", scale: "cheeseChatRaffleObsScale", size: "cheeseChatRaffleObsSize", custom: "cheeseChatRaffleObsCustomSize", transparent: "cheeseChatRaffleObsShowTransparent" },
    // 대화 OBS 창: 배경·크기만 따로(지난 것 탭·투명 닉네임 값은 쓰지 않는다)
    talk: { bg: "cheeseChatTalkObsBg", scale: "cheeseChatTalkObsScale", size: "cheeseChatTalkObsSize", custom: "cheeseChatTalkObsCustomSize" },
    // 항목 룰렛 OBS 창: 배경·크기만 따로
    wheel: { bg: "cheeseChatWheelObsBg", scale: "cheeseChatWheelObsScale", size: "cheeseChatWheelObsSize", custom: "cheeseChatWheelObsCustomSize" },
    ladder: { bg: "cheeseChatLadderObsBg", scale: "cheeseChatLadderObsScale", size: "cheeseChatLadderObsSize", custom: "cheeseChatLadderObsCustomSize" },
    timer: { bg: "cheeseChatTimerObsBg", scale: "cheeseChatTimerObsScale", size: "cheeseChatTimerObsSize", custom: "cheeseChatTimerObsCustomSize" },
  };
  const OBS_KINDS = ["poll", "raffle", "talk", "wheel", "ladder", "timer"];
  // 대화 OBS 모양: room(한 대화방 — 상대 왼쪽·스트리머 오른쪽) | cards(사람별 칸)
  const TALK_LAYOUT_KEY = "cheeseChatTalkObsLayout";
  function readTalkLayout(value) {
    return value === "cards" ? "cards" : "room";
  }
  // OBS 대화 창 단톡방 사람 줄 접기(위쪽 'N명'을 눌러 접고 편다).
  const TALK_PEOPLE_FOLD_KEY = "cheeseChatTalkObsPeopleFold";
  // 처음 대화 상대를 고를 때 대화 OBS 창도 열기(기본 켬, 이미 열려 있으면 그대로).
  const TALK_OBS_ON_PICK_KEY = "cheeseChatTalkObsOnPick";
  // 대화 중에 대화 OBS 창을 닫을 때: ask(묻기) | end(묻지 않고 대화 끝내기). chatPoll.js 와 같은 키.
  const TALK_OBS_CLOSE_MODE_KEY = "cheeseChatTalkObsCloseMode";
  // 대화 시작 안내 '다시 보지 않기'(채팅창 위 안내와 같은 키, 확인 기록이라 설정 내보내기에 넣지 않는다).
  const TALK_NOTICE_HIDDEN_KEY = "cheeseChatTalkNoticeHidden";
  // 리모컨 단톡방 사람 줄 접기(OBS 와 따로 기억한다).
  const TALK_REMOTE_PEOPLE_FOLD_KEY = "cheeseChatTalkRemotePeopleFold";
  // 리모컨 대화 칸 보기: cards(사람별 칸, 기본) | room(한 대화방). OBS 모양과 따로 기억한다.
  const TALK_VIEW_KEY = "cheeseChatTalkRemoteView";
  function readTalkView(value) {
    return value === "room" ? "room" : "cards";
  }
  // auto = 치지직 라이트·다크를 따라 라이트·다크 모드(저장값이 없으면 따라가기).
  function readObsBg(value) {
    return ["chroma", "light", "dark"].includes(value) ? value : "auto";
  }
  function readObsOpt(name, value) {
    if (name === "bg") return readObsBg(value);
    if (name === "scale") return readObsScale(value ?? 100);
    if (name === "size") return readObsSize(value);
    if (name === "custom") return readObsCustom(value);
    return value === true;
  }
  function defaultObsOpts() {
    return { bg: "dark", scale: 100, size: "normal", custom: { ...OBS_CUSTOM_DEFAULT }, transparent: false };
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
    // 결과 가리기: 리모컨·OBS 모두 처음에는 끔(만들기 '결과를 어디에서 숨길까요?'가 아무것도 고르지 않은 채로 보인다).
    obsHide: false,
    hideControl: false,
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
    active: "poll", // 치지직 탭이 OBS 에 보이는 쪽
    tab: (() => {
      try {
        const saved = localStorage.getItem(TAB_KEY);
        return ["raffle", "talk", "speak", "wheel", "ladder", "timer"].includes(saved) ? saved : "poll";
      } catch {
        return "poll";
      }
    })(),
    showRaffleForm: false,
    // 직접 읽기: 읽는 순서(now 바로 읽기 | queue 차례대로)·목소리(""=읽어 주기와 같게)·저장한 문장.
    speak: { order: "now", voice: "", phrases: [] },
    // 항목 룰렛: wheel = 치지직 탭이 보낸 상태(돌린 결과·뺀 항목·결과 기록), wheelEdit = 이 창에서 고치는 항목(저장값),
    // wheelLists = 저장한 목록.
    ladder: null,
    ladderEdit: { title: "", rows: [{ name: "", result: "" }, { name: "", result: "" }], list: "" },
    ladderLists: [],
    // 타이머: timer = 치지직 탭의 진행 상태(시작 시각·쌓인 시간), timerLook = 보기 설정(저장값, OBS 창도 읽는다).
    timer: null,
    timerLook: TIMER ? TIMER.normalizeSettings(null) : null,
    // 항목 룰렛: wheel = 치지직 탭의 결과, wheelEdit = 편집 중 항목, wheelLists = 저장한 목록.
    wheel: null,
    wheelEdit: { items: [], list: "" },
    wheelLists: [],
    raffleDraft: defaultRaffleDraft(),
    talk: null, // 대화(1:1·1:N) 스냅숏(치지직 탭이 보냄)
    talkSeen: "", // 리모컨에서 마지막으로 알아본 상대 고르기(pickSeq) — 새 상대 칸에 나타나는 효과를 한 번만
    talkCount: 1,
    talkError: "",
    talkLayout: "room", // 대화 OBS 모양(readTalkLayout)
    talkPeopleFold: false, // OBS 대화 창 단톡방 사람 줄 접기
    talkRemotePeopleFold: false, // 리모컨 단톡방 사람 줄 접기
    talkObsOnPick: true, // 처음 대화 상대를 고를 때 대화 OBS 창도 열기
    ttsReading: false, // OBS 창: 리모컨이 지금 대화 채팅을 읽는 중(BroadcastChannel 'speaking')
    talkView: "cards", // 리모컨 대화 칸 보기(readTalkView)
    recentPaused: false, // '최근 채팅한 사람' 위에 마우스가 있는 동안 순서를 멈춘다
    tts: readTts(null), // 읽어 주기 설정(저장값은 처음 읽을 때)
    drawCountFor: "", // 결과 화면 '뽑을 인원'을 어느 추첨 기준으로 채웠는지
    drawWanted: 1, // 결과 화면에서 고른 뽑을 인원(보이는 값은 추첨 대상 수를 넘지 않게 줄인다)
    // 구독자만이어도 뽑을 인원은 고른 그대로다(예전에는 '대상 전원'으로 맞췄다 — 확인 창·안내 줄로 알리는 것으로 바꿈).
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
    obsScale: 100, // OBS 창 크기(%)
    obsSize: "normal", // OBS 창 크기 단계(작게·보통·크게·직접)
    history: { poll: [], raffle: [] }, // 지난 투표·추첨 [{ id, title, at, summary }]
    obsShow: { poll: null, raffle: null }, // OBS 에 다시 띄운 지난 것(스냅숏)
    obsCustom: { width: 600, height: 400 }, // '직접' 창 크기
    obsOpts: { poll: null, raffle: null }, // 종류별 OBS 설정(아래 obsKindNow 쪽을 state.obsBg 등에 옮겨 쓴다)
    obsFit: 1, // 내용이 창보다 크면 OBS 크기에 곱해 줄이는 비율(≤ 1, 창 크기는 그대로)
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
    state.channelName = typeof response.channelName === "string" ? response.channelName.slice(0, 40) : "";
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
    state.talk = response.talk || null;
    state.ladder = response.ladder || null;
    watchLadderReveal(state.ladder);
    state.timer = response.timer || null;
    if (VIEW === "control") timerAdoptSaved();
    state.wheel = response.wheel || null;
    state.wheelArchive = Array.isArray(response.wheelArchive) ? response.wheelArchive : [];
    if (VIEW === "control") {
      adoptRegisteredItems();
      wheelSyncToTab();
    }
    // 읽기: 리모컨이 맡는다. 리모컨이 없으면 OBS 창(대화·투표·추첨) 하나가 '읽는 창' 잠금을 받아 리모컨처럼 읽는다
    // (아닐 때도 '본 것'으로 적어 두어, 넘겨받는 순간 지난 채팅을 몰아 읽지 않게).
    if (VIEW === "control") ttsHear(response);
    else if (OBS_TTS_READ) {
      if (obsTtsReader()) ttsHear(response);
      else ttsMarkSeen(response);
    }
  }

  async function refresh() {
    accept(await send({ type: "chatPoll:get" }));
    render();
  }

  // OBS 조작 줄 '새 투표·새 추첨'(form)·'리모컨': 열린 리모컨이 그 탭으로 옮겨(새로 만들기면 만들기 화면) 앞으로 나온다.
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type !== "chatPoll:remoteNew" || VIEW !== "control" || Number(message.tab) !== TAB_ID) return;
    const kind = ["raffle", "wheel", "ladder", "timer"].includes(message.kind) ? message.kind : "poll";
    if (message.form === false || kind === "wheel" || kind === "ladder" || kind === "timer") void showRemote(kind);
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

  // ── OBS 창 가려짐 경고 ──────────────────────────────────────────────────
  // OBS 창이 다른 창에 완전히 덮이거나 최소화되면 브라우저가 그 창을 숨은 창으로 보고 그리기를 멈춘다
  // (Mac Chrome 실측: visibilityState hidden, 프레임 0). 창 캡처는 마지막 화면에 멈추고 시간도 멈춰 보인다.
  // 페이지에서 막을 수 없어 OBS 창이 보임 상태를 알리고 리모컨이 경고한다(리모컨이 닫혀 있으면 치지직 채팅창 위 안내).
  const OBS_HIDDEN_KIND_TEXT = { poll: "투표", raffle: "추첨", talk: "대화", wheel: "룰렛", ladder: "사다리", timer: "타이머" };
  if (VIEW === "obs") {
    let obsTabId = null;
    const tellObsVisibility = (closing = false) => {
      const message = { type: "chatPoll:obsVisibility", tab: TAB_ID, obsTab: obsTabId, kind: OBS_KIND, hidden: !closing && document.visibilityState === "hidden" };
      void chrome.runtime.sendMessage(message).catch(() => {}); // 리모컨
      if (obsTabId != null) void send(message); // 치지직 탭
    };
    document.addEventListener("visibilitychange", () => tellObsVisibility());
    // 닫히는 창은 숨은 채로 남지 않게 '보임'으로 알린다.
    window.addEventListener("pagehide", () => tellObsVisibility(true));
    void chrome.tabs.getCurrent().then((tab) => {
      obsTabId = Number.isInteger(tab?.id) ? tab.id : null;
      tellObsVisibility();
    }).catch(() => {});
    chrome.runtime.onMessage.addListener((message) => {
      if (message?.type === "chatPoll:obsVisibilityAsk" && Number(message.tab) === TAB_ID) tellObsVisibility();
    });
  } else {
    const hiddenObs = new Map(); // OBS 창 탭 id → { kind, windowId }
    const renderObsHidden = () => {
      const box = $("cpObsHidden");
      if (!box) return;
      const list = [...hiddenObs.values()];
      box.hidden = !list.length;
      if (!list.length) return;
      const names = [...new Set(list.map((item) => OBS_HIDDEN_KIND_TEXT[item.kind] || "투표·추첨"))].join("·");
      $("cpObsHiddenText").textContent = `${names} OBS 창이 가려져 있어 방송 화면에 멈춰 보입니다. 다른 창으로 완전히 덮거나 최소화하지 말고 한쪽이라도 보이게 두세요.`;
    };
    chrome.runtime.onMessage.addListener((message, sender) => {
      if (message?.type !== "chatPoll:obsVisibility" || Number(message.tab) !== TAB_ID) return;
      const id = sender?.tab?.id;
      if (id == null) return;
      if (message.hidden) hiddenObs.set(id, { kind: String(message.kind || ""), windowId: sender.tab.windowId });
      else hiddenObs.delete(id);
      renderObsHidden();
    });
    chrome.tabs?.onRemoved?.addListener((tabId) => {
      if (hiddenObs.delete(tabId)) renderObsHidden();
    });
    $("cpObsHiddenShow")?.addEventListener("click", async () => {
      for (const windowId of new Set([...hiddenObs.values()].map((item) => item.windowId))) {
        const win = await chrome.windows?.get(windowId).catch(() => null);
        if (win) await chrome.windows.update(win.id, { focused: true, ...(win.state === "minimized" ? { state: "normal" } : {}) }).catch(() => {});
      }
    });
    // 리모컨을 나중에 열어도 이미 가려진 OBS 창을 알 수 있게 한 번 묻는다.
    void chrome.runtime.sendMessage({ type: "chatPoll:obsVisibilityAsk", tab: TAB_ID }).catch(() => {});
  }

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
      // 참여 방법 기본은 '채팅한 사람 모두'(명령어 안내 없이 바로 모을 수 있다).
      entry: "chat",
      command: RAFFLE.DEFAULT_COMMAND,
      winners: 1,
      duration: 60,
      filters: { ...RAFFLE.DEFAULT_FILTERS },
      autoRedraw: 0,
      autoRedrawCustom: 45, // '직접' 시간(초)
      autoRedrawCustomOn: false, // '직접'을 골랐는지(직접 시간이 30초·1분·3분과 같아도 '직접'으로 보이게)
      sequential: "off", // 한 명씩 확인하며 뽑기: off | auto | manual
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
      return [how, item.options.map((option) => option.label).join(", "), durationText(item.duration, item.customSeconds), ...(item.anonymous ? ["익명"] : [])].join(" | ");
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
    poll: { base: ["load", "title", "how", "options", "time"], more: ["anon", "match", "hide", "obsLayout", "obsVoters", "obsList", "obsBg"], step: "load", reached: "load", moreOn: false, loaded: "" },
    raffle: { base: ["load", "title", "entry", "count", "time"], more: ["filters", "redraw", "seq", "reveal", "cardChats", "obsList", "obsBg"], step: "load", reached: "load", moreOn: false, loaded: "" },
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
  const OBS_BG_TEXT = { auto: "치지직 따라가기", dark: "다크 모드", light: "라이트 모드", chroma: "크로마키(초록)" };
  const OBS_LAYOUT_TEXT = { bars: "막대", strip: "띠", pie: "파이" };

  function stepSummary(kind, key) {
    if (key === "load") {
      const w = WIZARDS[kind];
      if (w.loaded === "continue") return "만들던 것 이어서";
      const item = w.loaded.startsWith("r:") ? recentList(kind).find((entry) => `r:${entry.at}` === w.loaded) : null;
      return item ? `지난 설정: ${item.title || (kind === "poll" ? "채팅 투표" : "채팅 추첨")}` : "새로 만들기";
    }
    if (key === "obsSize") return state.obsSize === "custom" ? `직접 ${state.obsCustom.width}x${state.obsCustom.height}` : OBS_SIZE_TEXT[state.obsSize] || "보통";
    if (key === "obsBg") return OBS_BG_TEXT[state.obsBgSetting || state.obsBg] || "치지직 따라가기";
    if (kind === "poll") {
      const draft = state.draft;
      if (key === "title") return draft.title.trim() || "채팅 투표";
      if (key === "how") return draft.mode === "keyword" ? "항목마다 명령어" : `${draft.command.trim() || ENGINE.DEFAULT_COMMAND} + 번호`;
      if (key === "options") return draft.options.map((option) => option.label.trim()).filter(Boolean).join(", ") || "-";
      if (key === "time") return durationText(draft.duration, draft.customSeconds);
      if (key === "match") return draft.match === "contains" ? "포함되면" : "정확히 일치";
      if (key === "anon") return draft.anonymous ? "익명 투표" : "공개 투표";
      if (key === "hide") {
        const hidden = [state.hideControl ? "리모컨" : "", state.obsHide ? "OBS" : ""].filter(Boolean);
        return hidden.length ? hidden.join(", ") : "숨기지 않기";
      }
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
      if (key === "filters") return raffleOptionChips(draft.filters).join(", ");
      if (key === "redraw") return Number(draft.autoRedraw) > 0 ? `채팅 없으면 ${secondsText(Number(draft.autoRedraw))} 뒤` : "다시 뽑지 않기";
      if (key === "seq") return { auto: "자동으로 다음", manual: "직접 누르기" }[draft.sequential] || "한 번에 뽑기";
      if (key === "reveal") return state.raffleReveal === "instant" ? "바로 발표" : "한 명씩 슬롯";
      if (key === "cardChats") return state.obsCardChats ? "채팅도 보이기" : "카드만";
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
    // sub 가 배열이면 나눔 막대로 잇는다(' · ' 대신)
    const small = el("small");
    if (Array.isArray(sub)) setParts(small, sub);
    else small.textContent = sub;
    button.append(el("b", "", title), small);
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
        const button = choiceButton(`r:${item.at}`, item.title || (kind === "poll" ? "채팅 투표" : "채팅 추첨"), [recentSummary(kind, item), agoText(item.at)]);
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
        // 불러온 추첨이 구독자만이면 시작할 때 확인 창을 띄운다(칩을 눌러 켠 게 아니라 확인한 적이 없다).
        subConfirmedDraft = false;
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
      setText(nav.querySelector("[data-wizard-home-label]"), wizardActive(kind, "load") ? "처음으로(불러오기)" : "처음으로");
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
    if (field === "raffleSeq") return ["auto", "manual"].includes(state.raffleDraft.sequential) ? state.raffleDraft.sequential : "off";
    if (field === "obsVoters") return readObsVoters(state.obsVoters);
    if (field === "cardChats") return state.obsCardChats ? "on" : "off";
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
  // '시' 칸([data-clock-part="3600"])이 있으면 시·분·초(타이머), 없으면 분·초(분은 60 을 넘을 수 있다).
  function setupClock(panel, { get, set, min, max, def }) {
    const clamp = (seconds) => {
      const value = Math.round(Number(seconds));
      return Math.min(max, Math.max(min, Number.isFinite(value) ? value : def));
    };
    const hasHour = Boolean(panel.querySelector('[data-clock-part="3600"]'));
    const pad = (n) => String(n).padStart(2, "0");
    const partsOf = (total) => hasHour
      ? { 3600: String(Math.floor(total / 3600)), 60: pad(Math.floor(total / 60) % 60), 1: pad(total % 60) }
      : { 60: String(Math.floor(total / 60)), 1: pad(total % 60) };
    let editing = null; // { output, unit, input }
    let repeat = 0;
    let rolling = 0; // 숫자 굴리기가 끝날 때까지(그동안은 글자를 덮어쓰지 않는다)
    const render = () => {
      if (editing) return; // 적는 중에는 그 칸을 덮어쓰지 않는다
      const total = clamp(get());
      if (!rolling) {
        for (const [unit, text] of Object.entries(partsOf(total))) panel.querySelector(`[data-clock-part="${unit}"]`).textContent = text;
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
      const parts = partsOf(total);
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
      input.maxLength = unit === 3600 ? Math.max(2, String(Math.floor(max / 3600)).length) : 2; // 시는 9999까지(타이머)
      input.value = String(Number(partsOf(total)[unit]));
      input.setAttribute("aria-label", unit === 3600 ? "시 바로 적기" : unit === 60 ? "분 바로 적기" : "초 바로 적기");
      editing = { output, unit, input };
      output.replaceChildren(input);
      input.focus();
      input.select();
      const finish = (apply) => {
        if (editing?.input !== input) return;
        editing = null;
        if (apply) applyDigits(unit, input.value);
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
          const top = unit === 3600 ? Math.floor(max / 3600) : unit === 60 ? hasHour ? 59 : Math.floor(max / 60) : 59;
          const next = Math.min(top, Math.max(0, (Number(input.value) || 0) + (event.key === "ArrowUp" ? 1 : -1)));
          input.value = String(next);
          input.select();
        }
      });
      input.addEventListener("blur", () => finish(true));
    };
    // 적은 숫자를 그 자리(시·분·초)에 넣어 정한다. 다른 자리는 지금 값 그대로.
    const applyDigits = (unit, raw) => {
      const digits = Number(String(raw).replace(/\D/g, ""));
      if (String(raw).trim() === "" || !Number.isFinite(digits)) return;
      const current = clamp(get());
      if (hasHour) {
        const h = unit === 3600 ? digits : Math.floor(current / 3600);
        const m = unit === 60 ? Math.min(59, digits) : Math.floor(current / 60) % 60;
        const sec = unit === 1 ? Math.min(59, digits) : current % 60;
        set(clamp(h * 3600 + m * 60 + sec));
      } else {
        const minutes = unit === 60 ? digits : Math.floor(current / 60);
        const seconds = unit === 60 ? current % 60 : Math.min(59, digits);
        set(clamp(minutes * 60 + seconds));
      }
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
        const unit = Number(col.dataset.clockUnit);
        const direction = event.deltaY < 0 ? 1 : -1;
        // 숫자를 눌러 적는 중이면: 그 칸에서 굴리면 칸의 숫자를 바꿔 바로 정하고(칸은 열어 둔다), 다른 칸에서 굴리면
        // 적던 칸을 먼저 정한 뒤 굴린다.
        // ⚠ 예전에는 적는 중에도 값만 바꾸고 칸은 그대로 두어(render 가 적는 칸을 덮어쓰지 않음) 미리보기만 바뀌었고,
        //   칸을 벗어나면 칸에 남은 옛 숫자로 되돌아갔다.
        if (editing) {
          if (editing.unit === unit) {
            stopRoll();
            set(clamp(clamp(get()) + direction * unit * (event.shiftKey ? 10 : 1)));
            editing.input.value = String(Number(partsOf(clamp(get()))[unit]));
            editing.input.select();
            render();
            return;
          }
          editing.input.blur();
        }
        step(unit, direction, event.shiftKey);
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

  // snap.colors(항목 룰렛): 칸마다 정한 {dark, light}. 없으면 투표 항목 색 차례.
  function setRouletteColors(node, index, chroma, snap = null) {
    const own = snap?.colors?.[index];
    node.style.setProperty("--c-dark", own ? own.dark : rouletteColor(index, chroma));
    node.style.setProperty("--c-light", own ? own.light : ENGINE.optionColor(index));
  }

  // ── 항목 룰렛 칸 색: 이웃한 칸(마지막 칸과 첫 칸도 맞닿는다)이 비슷한 색이 되지 않게 ──
  // 색상(hue) 거리가 큰 차례로 늘어놓은 팔레트를 칸마다 돌려 쓴다. 마지막 칸이 첫 칸·앞 칸과 가까우면
  // 둘 모두와 가장 먼 색으로 바꾼다. ⚠ 투표 색 차례를 그대로 쓰면 칸이 11개일 때 마지막 칸과 첫 칸이 같은 색이었고,
  // 주황·노랑·빨강처럼 비슷한 색이 이웃하기도 했다.
  // 차례는 이웃한 두 색의 색상 거리 중 가장 작은 값이 가장 크도록 미리 골랐다(돌려 쓸 때 마지막 색 다음은 첫 색 — 원형으로
  // 따져 일반 116°·크로마키 110°).
  const WHEEL_PALETTE = ["#2f9e6e", "#e64980", "#0c8fb0", "#e8590c", "#7048e8", "#66a80f", "#ae3ec9", "#e0a800", "#3b7ddd", "#e03131"];
  // 크로마키(초록 배경)에는 초록·연두·청록을 쓰지 않는다.
  const WHEEL_CHROMA_PALETTE = ["#3b7ddd", "#e03131", "#4263eb", "#d6336c", "#495057", "#e8590c", "#7048e8", "#e0a800", "#ae3ec9", "#f59f00"];
  function hexHue(hex) {
    const n = parseInt(hex.slice(1), 16);
    const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    if (!d) return -1; // 무채색
    const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return (h * 60 + 360) % 360;
  }
  function hueGap(a, b) {
    const ha = hexHue(a), hb = hexHue(b);
    if (ha < 0 || hb < 0) return ha === hb ? 0 : 90; // 무채색은 어느 색과도 적당히 다르다
    const d = Math.abs(ha - hb) % 360;
    return Math.min(d, 360 - d);
  }
  function mixWhite(hex, amount) {
    const n = parseInt(hex.slice(1), 16);
    const mix = (c) => Math.round(c + (255 - c) * amount).toString(16).padStart(2, "0");
    return `#${mix(n >> 16)}${mix((n >> 8) & 255)}${mix(n & 255)}`;
  }
  function orderedWheelPalette(chroma) {
    return chroma ? WHEEL_CHROMA_PALETTE : WHEEL_PALETTE;
  }
  function wheelColors(count, chroma) {
    const palette = orderedWheelPalette(chroma);
    const out = Array.from({ length: count }, (_, i) => palette[i % palette.length]);
    if (count > 2) {
      const last = count - 1;
      const near = (a, b) => a === b || hueGap(a, b) < 50;
      if (near(out[last], out[0]) || near(out[last], out[last - 1])) {
        let best = out[last];
        let bestScore = -1;
        for (const color of palette) {
          const score = Math.min(hueGap(color, out[0]), hueGap(color, out[last - 1]));
          if (score > bestScore) {
            best = color;
            bestScore = score;
          }
        }
        out[last] = best;
      }
    }
    return out.map((dark) => ({ dark, light: mixWhite(dark, 0.3) }));
  }

  function rouletteKey(snap, index) {
    // 항목 룰렛은 명령어가 없을 수 있어 이름 앞부분을 쓴다.
    const key = snap.wheel ? snap.options[index]?.label || "" : snap.mode === "keyword" ? snap.options[index].keyword : String(index + 1);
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
    // 받침(돌지 않음): 테두리와 같은 원. 그림자는 여기에만(도는 쪽에 두면 그림자도 같이 돈다).
    // 바늘 위 둥근 받침은 두지 않는다(바늘이 테두리 위에 바로 걸린다).
    const mount = svgEl("svg", { viewBox: "-50 -50 100 100", class: "cp-roulette-mount", "aria-hidden": "true" });
    mount.append(svgEl("circle", { r: "49.5", class: "cp-roulette-rim" }));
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
      setRouletteColors(shape, slice.index, chroma, snap);
      // 칸에 마우스를 올리면 이름과 비율(투표는 표 수도)
      const sliceOption = snap.options[slice.index];
      const sliceTotal = spin.counts.reduce((sum, n) => sum + n, 0) || 1;
      const sliceN = spin.counts[slice.index] || 0;
      shape.setAttribute("data-help-pointer", "");
      shape.setAttribute("data-slice", String(slice.index));
      shape.setAttribute("data-help", snap.wheel
        ? `${sliceOption.label} · ${WHEEL.percentText(sliceN, sliceTotal)}`
        : `${sliceOption.label} · ${sliceN}표 (${Math.round((sliceN / sliceTotal) * 100)}%)`);
      svg.append(shape);
      // 칸 이름: 가운데 단추 밖에서 테두리 쪽으로 반지름 방향. 좁은 칸은 번호만, 아주 좁으면 비운다.
      if (slice.sweep < 9) continue;
      const option = snap.options[slice.index];
      const mid = slice.start + slice.sweep / 2;
      const name = option.label.length > 6 ? `${option.label.slice(0, 5)}…` : option.label;
      const text = svgEl("text", { class: "cp-roulette-label", "data-slice": String(slice.index) });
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
        setRouletteColors(item, index, chroma, snap);
        const name = el("span", "cp-roulette-legend-name");
        name.append(el("em", "", optionCommand(snap, option, index)), el("span", "", option.label));
        // 항목 룰렛은 표 대신 넓이 비율만(1% 미만은 소수 둘째 자리까지).
        item.append(el("i"), name, el("b", "", snap.wheel ? WHEEL.percentText(n, total) : `${n}표 (${Math.round((n / total) * 100)}%)`));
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
      node.style.setProperty("--pick-dark", snap.colors?.[spin.pick]?.dark || rouletteColor(spin.pick, chroma));
      node.style.setProperty("--pick-light", snap.colors?.[spin.pick]?.light || ENGINE.optionColor(spin.pick));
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
      // 항목 룰렛은 이름 전체(단추 안에 맞춰 글자를 줄이고, 그래도 넘치면 말줄임). 투표는 번호·키워드.
      const hubLabel = snap.wheel ? snap.options[spin.pick]?.label || "" : rouletteKey(snap, spin.pick);
      setText(hubText, hubLabel);
      hubText.title = hubLabel;
      hubText.dataset.len = String(Math.min(4, hubLabel.length));
      fitHubText(hubText);
      // 이 창에서 도는 것을 봤고 방금 멈췄을 때만(늦게 연 창·숨은 탭은 결과만 조용히).
      if (node.dataset.spun === "1" && elapsed - ENGINE.ROULETTE_MS < 3000 && host.getClientRects().length) {
        node.classList.add("is-reveal");
        setTimeout(() => node.classList.remove("is-reveal"), 3000);
        const pick = getComputedStyle(node).getPropertyValue("--pick").trim() || snap.colors?.[spin.pick]?.dark || rouletteColor(spin.pick, chroma);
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

  // 가운데 단추 글자: 세 줄까지 줄을 바꿔 단추 안(높이 72%)에 들어가게 글자 크기를 줄인다(돌림판 폭의 3.2% 까지).
  // 그래도 넘치면 CSS 말줄임(세 줄). ⚠ 처음에는 한 줄에 다 넣으려고 줄여, 단추가 넉넉한데도 긴 이름은 글자가 아주 작았다.
  // 화면에 보이지 않으면(숨은 탭) 재지 못하므로 다음에 보일 때 다시 잰다(ResizeObserver).
  function fitHubText(text) {
    const measure = () => {
      const hub = text.parentElement;
      if (!hub || !hub.clientWidth) return false;
      text.style.fontSize = "";
      const stage = text.closest(".cp-roulette-stage");
      const min = (stage?.clientWidth || 300) * 0.032;
      const roomH = hub.clientHeight * 0.72;
      let size = parseFloat(getComputedStyle(text).fontSize) || 12;
      // 한 낱말이 너비를 넘거나(줄바꿈으로도 안 됨) 세 줄을 넘으면 조금씩 줄인다.
      const fits = () => text.scrollHeight <= roomH + 1 && text.scrollWidth <= text.clientWidth + 1 && text.scrollHeight <= size * 1.12 * 3 + 2;
      for (let i = 0; i < 30 && size > min && !fits(); i += 1) {
        size = Math.max(min, size * 0.92);
        text.style.fontSize = `${size.toFixed(2)}px`;
      }
      return true;
    };
    if (measure()) return;
    if (typeof ResizeObserver !== "function") return;
    const observer = new ResizeObserver(() => {
      if (!text.isConnected) observer.disconnect();
      else if (measure()) observer.disconnect();
    });
    observer.observe(text.parentElement);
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
  // parts: 글자 | [굵게] | SEP(나눔 막대 — ' · ' 대신, 읽을 때는 빈칸 하나).
  const SEP = Object.freeze({ sep: true });
  function setRichText(node, parts) {
    const key = JSON.stringify(parts);
    if (node.dataset.richKey === key) return;
    node.dataset.richKey = key;
    node.replaceChildren(...parts.map((part) => (part?.sep ? sepNode() : Array.isArray(part) ? el("strong", "", part[0]) : document.createTextNode(part))));
  }
  function sepNode() {
    const sep = el("span", "cp-sep", " ");
    sep.setAttribute("aria-hidden", "true");
    return sep;
  }
  // 글자 조각들을 나눔 막대로 잇는다.
  function setParts(node, parts) {
    if (!node) return;
    setRichText(node, parts.flatMap((part, index) => (index ? [SEP, part] : [part])));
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
    setParts($("cpTotal"), [`참여 ${snap.total}명`, `채팅 ${snap.chatCount}개 확인`]);
    setParts($("cpHow"), [howText(snap), "마지막 표로", ...(snap.anonymous ? ["익명"] : [])]);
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
      setParts(row.querySelector(".cp-bar-num"), hide ? ["?명", "?%"] : [`${option.votes}표`, `${option.percent}%`]);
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
      setText(group.querySelector("summary"), `${optionKey(snap, option, index)} ${option.label} (${option.votes}명)`);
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
        if (empty) item.dataset.help = "투표한 사람이 없습니다";
        else delete item.dataset.help;
      }
    }
    const usable = selectValues(select).filter((index) => snap.options[index]?.votes > 0);
    if (usable.length !== selectValues(select).length) select.dataset.value = usable.length ? usable.join(",") : "-1";
    syncSelect(select);
    const people = snap.spotlight || [];
    $("cpSpotClear").hidden = !people.length;
    const box = $("cpSpotlight");
    const sig = `${state.showTransparent}#${people.map((p) => `${p.vid}:${p.option}:${chatsSig(p.chats)}`).join("|")}`;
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
        head.append(who, ttsPersonButton("poll", ttsPollPerson(snap, person.vid)), remove);
        const ttsWho = ttsPollPerson(snap, person.vid);
        item.append(head, personChatList("ul", "cr-winner-chats", `ctl|${ttsWho}`, person.chats, ttsWho, person.name || ""));
        return item;
      }),
    );
    restoreChatLists(box);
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
    // 덧붙임 글자(small: '온라인' 등)는 단추 글자에 넣지 않는다.
    const textOf = (item) => [...item.children].filter((node) => node.tagName !== "SMALL").map((node) => node.textContent).join(" ");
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
      const changed = select.dataset.value !== item.dataset.value;
      select.dataset.value = item.dataset.value;
      syncSelect(select);
      openSelect(select, false);
      select.querySelector(".cp-select-button").focus();
      if (changed) select.dispatchEvent(new CustomEvent("cp-select-change", { bubbles: true }));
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
      if (next && next.dataset.value !== select.dataset.value) {
        select.dataset.value = next.dataset.value;
        syncSelect(select);
        select.dispatchEvent(new CustomEvent("cp-select-change", { bubbles: true }));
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
        item.dataset.help = spot.has(voter.vid) ? "채팅 보기 닫기" : "이 사람 채팅 보기";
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
    };
  }

  // 칩 말풍선('채팅봇 포함'은 봇 목록을 그때그때 넣는다).
  const FILTER_HELP = {
    excludeDrawn: "이미 뽑힌 사람 제외\n이번 추첨의 '더 뽑기'에서 앞서 뽑힌 사람을 뺍니다. 끄면 앞서 뽑힌 사람도 다시 뽑힐 수 있습니다('다시 뽑기'로 뺀 사람은 늘 빠짐).",
    excludePrevious: "이전 추첨 당첨자 제외\n이 치지직 탭에서 앞서 한 추첨의 당첨자를 뺍니다.\n- 탭을 닫거나 브라우저를 종료하면 기억이 초기화되어 적용되지 않습니다(새로고침은 유지).",
  };

  // 구독 개월 조건 글자(구독자만일 때). 상관없음이면 '구독자만'.
  const SUB_MONTH_MODES = [["any", "상관없음"], ["min", "이상"], ["max", "이하"], ["exact", "정확히"]];
  // 구독 티어 조건(구독자만일 때): 상관없음 | 1티어 | 2티어
  const SUB_TIERS = [["any", "상관없음"], ["1", "1티어"], ["2", "2티어"]];
  function subMonthText(filters) {
    const f = RAFFLE.normalizeFilters(filters);
    const tier = f.subTier === "any" ? "" : ` · ${f.subTier}티어`;
    if (f.subMonthMode === "min") return `구독 ${f.subMonths}개월 이상${tier}`;
    if (f.subMonthMode === "max") return `구독 ${f.subMonths}개월 이하${tier}`;
    if (f.subMonthMode === "exact") return `구독 정확히 ${f.subMonths}개월${tier}`;
    return f.subTier === "any" ? "구독자만" : `구독자만(${f.subTier}티어)`;
  }

  // '구독 개월' 줄 아래 한 줄: 구독 티어 [상관없음 | 1티어 | 2티어]. 구독자만을 켰을 때만 보인다.
  // talk: 대화 탭(속성을 data-talk-sub-* 로 — 추첨 칩 처리와 섞이지 않게)
  function buildSubTierRow({ talk = false } = {}) {
    const row = el("div", "cr-submonth cr-subtier");
    row.append(el("span", "cr-submonth-label", "구독 티어"));
    const chips = el("div", "cp-chips");
    chips.setAttribute("role", "group");
    chips.setAttribute("aria-label", "구독 티어 조건");
    for (const [tier, label] of SUB_TIERS) {
      const chip = el("button", "", label);
      chip.type = "button";
      chip.dataset[talk ? "talkSubTier" : "subTier"] = tier;
      chips.append(chip);
    }
    row.append(chips);
    return row;
  }

  // '구독자만' 아래 한 줄: 구독 개월 [상관없음 | 이상 | 이하 | 정확히] [− N개월 +]. 구독자만을 켰을 때만 보인다.
  function buildSubMonthRow(container, { talk = false } = {}) {
    const where = talk ? "talk" : container.dataset.raffleFilters;
    const row = el("div", "cr-submonth");
    row.append(el("span", "cr-submonth-label", "구독 개월"));
    const chips = el("div", "cp-chips");
    chips.setAttribute("role", "group");
    chips.setAttribute("aria-label", "구독 개월 조건");
    for (const [mode, label] of SUB_MONTH_MODES) {
      const chip = el("button", "", label);
      chip.type = "button";
      chip.dataset[talk ? "talkSubMode" : "subMode"] = mode;
      chips.append(chip);
    }
    const stepper = el("div", "cp-stepper cr-sub-stepper");
    stepper.setAttribute("role", "group");
    stepper.setAttribute("aria-label", "구독 개월 수");
    const stepButton = (delta, label, path) => {
      const button = el("button");
      button.type = "button";
      button.dataset[talk ? "talkSubStep" : "subStep"] = String(delta);
      button.setAttribute("aria-label", label);
      button.dataset.help = label;
      button.innerHTML = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="${path}"/></svg>`;
      return button;
    };
    const value = el("label", "cp-stepper-value");
    const input = el("input", talk ? "ct-sub-input" : "cr-sub-input");
    input.type = "number";
    input.min = "1";
    input.max = String(RAFFLE.SUB_MONTHS_MAX);
    input.id = talk ? "ctSubMonths" : `crSubMonths-${where}`;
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

  // '구독자만'을 켜기 전 확인 창(리모컨·OBS 조작 줄 공용). '다시 보지 않기'는 이 브라우저에 기억한다(확인 기록이라 백업하지 않음).
  const RAFFLE_SUB_NOTICE_KEY = "cheeseChatRaffleSubNoticeOff";
  let subModalResolve = null;
  // 만들기 칩으로 구독자만을 켜며 확인했는지(그러면 시작할 때 다시 묻지 않는다). 불러오거나 끄면 다시 false.
  let subConfirmedDraft = false;
  // 돌려주는 값: true(구독자만 켜기) | false(취소) | "all"(구독자만 끄고 모두 대상으로 — 시작할 때만, offerAll).
  async function confirmSubscribersOnly({ offerAll = false } = {}) {
    try {
      if ((await chrome.storage.local.get(RAFFLE_SUB_NOTICE_KEY))?.[RAFFLE_SUB_NOTICE_KEY] === true) return true;
    } catch {}
    const modal = $("crSubModal");
    if (!modal) return true;
    subModalResolve?.(false);
    $("crSubModalSkip").checked = false;
    modal.querySelector('[data-sub-modal="all"]').hidden = !offerAll;
    setText(modal.querySelector('[data-sub-modal="ok"]'), offerAll ? "구독자만으로 시작" : "구독자만 켜기");
    modal.hidden = false;
    modal.querySelector('[data-sub-modal="ok"]').focus();
    return new Promise((resolve) => {
      subModalResolve = resolve;
    });
  }
  function closeSubModal(answer) {
    const modal = $("crSubModal");
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    if (answer === true && $("crSubModalSkip").checked) void chrome.storage.local.set({ [RAFFLE_SUB_NOTICE_KEY]: true });
    const resolve = subModalResolve;
    subModalResolve = null;
    resolve?.(answer);
  }
  document.addEventListener("click", (event) => {
    const choice = event.target.closest?.("[data-sub-modal]");
    if (choice) closeSubModal(choice.dataset.subModal === "ok" ? true : choice.dataset.subModal === "all" ? "all" : false);
    else if (event.target.id === "crSubModal") closeSubModal(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !$("crSubModal")?.hidden) closeSubModal(false);
  });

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
      container.append(buildSubMonthRow(container), buildSubTierRow());
      // 구독자만을 켠 동안 보이는 안내 줄(글자는 아래에서 티어에 맞춰 채운다)
      container.append(el("p", "cr-sub-note"));
    }
    for (const chip of container.querySelectorAll("[data-filter]")) {
      const on = String(filters?.[chip.dataset.filter] === true);
      if (chip.getAttribute("aria-pressed") !== on) chip.setAttribute("aria-pressed", on);
    }
    const f = RAFFLE.normalizeFilters(filters);
    const subRow = container.querySelector(".cr-submonth:not(.cr-subtier)");
    if (subRow.hidden === f.subscribersOnly) subRow.hidden = !f.subscribersOnly;
    const tierRow = container.querySelector(".cr-subtier");
    if (tierRow.hidden === f.subscribersOnly) tierRow.hidden = !f.subscribersOnly;
    for (const chip of tierRow.querySelectorAll("[data-sub-tier]")) {
      const on = String(chip.dataset.subTier === f.subTier);
      if (chip.getAttribute("aria-pressed") !== on) chip.setAttribute("aria-pressed", on);
    }
    const subNote = container.querySelector(".cr-sub-note");
    if (subNote && subNote.hidden === f.subscribersOnly) subNote.hidden = !f.subscribersOnly;
    // 안내: 치지직은 우연한 방법으로 현물을 주는 방송을 금액과 상관없이 제한할 수 있다고 공지했다(구독자만이어도 같다).
    // 2티어만이면 더 비싼 구독을 해야 응모할 수 있는 모양이 되므로 한 줄 더 알린다.
    if (subNote && subNote.dataset.tier !== f.subTier) {
      subNote.dataset.tier = f.subTier;
      subNote.replaceChildren(
        el("b", "", "구독자 전용 추첨"),
        document.createTextNode(" 우연한 방법으로 현물·기프티콘·굿즈를 주면 금액과 상관없이 치지직 이용 제한 대상이 될 수 있어요. '구독하면 당첨 기회'처럼 구독을 내세우지 마세요."),
      );
      if (f.subTier === "2") subNote.append(el("span", "cr-sub-note-tier", "2티어만 대상이면 더 비싼 구독을 해야 응모할 수 있는 모양이 되니 특히 조심해 주세요."));
    }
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
    setRichText($("crSeqText"), ["한 명씩 뽑는 중", SEP, "남은 ", [`${seq.remaining}명`], SEP, now]);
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
    if (winner.pausedAt) return el("span", `${className} is-paused`, `${waitText(left)} (멈춤)`);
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

  const EXCLUDE_LABELS = { streamer: "스트리머", manager: "매니저", bot: "채팅봇", notSub: "구독 안 함", subMonths: "구독 개월 조건", subTier: "구독 티어 조건", removed: "다시 뽑기로 뺌", previous: "이전 추첨 당첨", won: "당첨" };

  function renderRaffleResult() {
    const snap = state.raffle;
    const timer = applyRaffleTimer($("crTime"), snap);
    $("crDot").classList.toggle("is-live", timer.running);
    setText($("crResultTitle"), snap.title);
    setRichText($("crTotal"), ["참여 ", [`${snap.total}명`], SEP, "추첨 대상 ", [`${snap.eligible}명`]]);
    setText($("crHow"), snap.entry === "chat" ? "모집 중 채팅한 사람 모두" : `채팅에 ${snap.command}`);
    const excludedParts = Object.entries(snap.excluded || {}).filter(([key, count]) => count > 0 && key !== "won");
    setRichText($("crExcluded"), excludedParts.length
      ? ["추첨 대상에서 빠짐: ", ...excludedParts.flatMap(([key, count], i) => [...(i ? [SEP] : []), `${EXCLUDE_LABELS[key]} `, [String(count)]])]
      : []);
    $("crExcluded").hidden = !excludedParts.length;
    renderFilterBoxes(document.querySelector('[data-raffle-filters="result"]'), snap.filters);
    setAutoRedrawChips("result", snap.autoRedrawSec || 0);
    setSeqChips("result", snap.seq?.mode || "off", snap.autoRedrawSec > 0);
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

  // 추첨 도중 '구독자만'(개월·티어 조건 포함)을 바꿔 조건이 다른 뽑기가 섞이면, 뽑을 때 조건(winner.sub)으로 나눠 묶는다:
  //   제목 / [구독자만] 1. … / (빈 줄) / [구독 조건 없음] 1. …  — 번호는 묶음마다 1부터.
  // 조건이 하나뿐이면 한 목록이고, 그 조건이 구독자만이면 목록 위에 '[구독자만]'(개월·티어 조건 글자)을 붙인다.
  function copyText(snap) {
    const custom = state.copy.custom.trim() || "-";
    const mark = (index) =>
      state.copy.marker === "number" ? `${index + 1}.` : state.copy.marker === "dash" ? "-" : state.copy.marker === "dot" ? "·" : custom;
    const groups = new Map();
    for (const winner of snap.winners) {
      const label = winnerSubLabel(winner);
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label).push(winner.name);
    }
    const list = (names) => names.map((name, index) => `${mark(index)} ${name}`);
    if (groups.size <= 1) {
      const head = snap.winners.some((winner) => winner.sub) ? [`[${winnerSubLabel(snap.winners[0])}]`] : [];
      return [snap.title, ...head, ...list(snap.winners.map((winner) => winner.name))].join("\n");
    }
    const blocks = [...groups].map(([label, names]) => [`[${label}]`, ...list(names)].join("\n"));
    return [snap.title, blocks.join("\n\n")].join("\n");
  }

  // 당첨자를 뽑을 때의 구독 조건 글자(구독자만 · 구독 N개월 이상 · 2티어 등). 구독자만이 아니었으면 '구독 조건 없음'.
  function winnerSubLabel(winner) {
    const sub = winner?.sub;
    if (!sub) return "구독 조건 없음";
    return subMonthText({ subscribersOnly: true, subMonthMode: sub.mode, subMonths: sub.months, subTier: sub.tier });
  }

  // 글자를 클립보드에 넣고 옆 알림 칸(doneId)에 결과를 2초 보인다.
  const copyDoneTimers = new Map();
  async function copyToClipboard(text, doneId) {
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
    const done = $(doneId);
    if (done) {
      setText(done, ok ? "복사했습니다" : "복사하지 못했습니다");
      done.hidden = false;
      clearTimeout(copyDoneTimers.get(doneId));
      copyDoneTimers.set(doneId, setTimeout(() => {
        done.hidden = true;
      }, 2000));
    }
    window.__cheeseChatPollPage.lastCopy = text;
    return ok;
  }

  async function copyWinners() {
    const snap = state.raffle;
    if (!snap?.winners.length) return;
    await copyToClipboard(copyText(snap), "crCopyDone");
  }

  // 사다리 프리셋 결과 복사(공개된 사람만): 순서 = 한 줄에 한 명, 편 나누기 = 팀마다 한 줄, 당첨자·벌칙자 뽑기 = 뽑힌 사람 한 줄.
  const LADDER_PRESET_NAMES = { order: "순서 정하기", teams: "편 나누기", winner: "당첨자 뽑기", penalty: "벌칙자 뽑기" };
  function ladderCopyText(board, revealed) {
    const preset = board?.preset;
    if (!preset || !revealed.length) return "";
    const lines = [`${board.title || "사다리 타기"} · ${LADDER_PRESET_NAMES[preset.type] || ""}`];
    const groups = LADDER.resultGroups(board, revealed);
    if (preset.type === "order") {
      for (const index of groups[0].indices) lines.push(`${LADDER.resultFor(board, index)} ${LADDER.nameAt(board, index)}`);
    } else if (preset.type === "teams") {
      for (const group of groups) lines.push(`${group.label}: ${group.indices.map((index) => LADDER.nameAt(board, index)).join(", ")}`);
    } else {
      const mark = preset.type === "winner" ? "당첨" : "벌칙";
      const picked = groups[0].indices.filter((index) => LADDER.resultFor(board, index) === mark);
      lines.push(`${mark}: ${picked.length ? picked.map((index) => LADDER.nameAt(board, index)).join(", ") : "없음"}`);
    }
    if (revealed.length < board.rows.length) lines.push(`(공개 ${revealed.length}/${board.rows.length}명)`);
    return lines.join("\n");
  }

  // 결과 화면 뽑을 인원을 직접 바꿈
  function setDrawWanted(value) {
    state.drawWanted = value;
    render();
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
    const sig = `${state.showTransparent}#${snap.autoRedrawSec}#${[...state.closedWinnerChats].join(",")}#${snap.winners.map((w) => `${w.name}:${w.at}:${chatsSig(w.chats)}:${w.card}:${redrawLeft(snap, w) >= 0}:${w.waitFrom}:${w.autoStopped}:${w.pausedAt}:${w.waitOff}`).join("|")}`;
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
        head.append(no, who, ttsPersonButton("raffle", ttsRafflePerson(snap, winner)), fold, cardButton, redo);
        // 닉네임 아래 줄: 당첨 시각 · 채팅 기다리는 시간
        const meta = el("div", "cr-winner-meta");
        meta.append(el("small", "", `${clockText(winner.at)} 당첨`));
        // 구독 개월은 리모컨에만(OBS 에는 보이지 않는다).
        if (winner.subMonths > 0) meta.append(el("small", "cr-winner-sub", `구독 ${winner.subMonths}개월`));
        const wait = waitNode(snap, winner, "cr-winner-wait");
        if (wait) meta.append(wait);
        // 기다리는 중이면: 타이머 멈추기(이어서) · 당첨 확정(예전 '타이머 지우기') · 당첨 취소(예전 '당첨자 제외')(아이콘, 말풍선으로 설명).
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
            make(ICONS.circleCheck, "당첨 확정\n채팅을 기다리지 않고 이 사람을 당첨으로 정합니다(채팅이 없어도 자동으로 다시 뽑지 않음).", { waitAction: "clear", waitIndex: String(index) }),
            make(ICONS.userX, WAIT_TOOL_HELP.remove, { removeWinner: String(index) }),
          );
          meta.append(tools);
        }
        item.append(head, meta);
        if (open) {
          const ttsWho = ttsRafflePerson(snap, winner);
          item.append(personChatList("ul", "cr-winner-chats", `ctl|${ttsWho}`, winner.chats, ttsWho, winner.name || ""));
        }
        return item;
      }),
    );
    // 새 채팅이 오면 맨 아래(최근)를 보던 목록은 따라가고, 올려 보던 목록은 그 자리 + '최신으로' 단추.
    restoreChatLists(box);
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
    renderRafflePopouts(howBox);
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
    // 참여자만 따로 띄운 창(&list=entrants)과, 당첨자 창을 따로 열어 둔 전체 창은 뽑기 연출(슬롯·당첨자 카드·꽃가루)을
    // 하지 않는다 — 당첨자 창이 맡는다.
    const winnersElsewhere = !OBS_LIST_FIXED && VIEW === "obs" && raffleListsOpen.has("winners");
    if (OBS_LIST_FIXED === "entrants" || winnersElsewhere) {
      state.slotSeq = Math.max(state.slotSeq, snap.drawSeq || 0);
      stage.replaceChildren();
      stage.dataset.sig = "";
      removeObsPopover();
      return;
    }
    // 새 뽑기: '추첨 연출' 옵션대로(한 명씩 슬롯 | 바로 발표). 한 명(다시 뽑기 포함)도 같다. 50명을 넘으면 늘 바로 발표.
    // 연출 중에 또 뽑으면(다시 뽑기를 연달아 누름) 줄을 세워 두고, 앞 연출이 끝난 뒤 차례로 돌린다.
    // ⚠ 예전에는 새 뽑기가 오면 돌던 슬롯을 끊고 새 슬롯으로 바꿨다(실기기).
    if (!snap.isHistory && snap.drawSeq > state.slotSeq) {
      state.slotSeq = snap.drawSeq;
      const fresh = snap.winners.filter((winner) => winner.fresh);
      if (fresh.length) {
        const job = { targets: fresh, pool: snap.pool, instant: state.raffleReveal === "instant" || fresh.length > RAFFLE.SLOT_MAX, drawSeq: snap.drawSeq };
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
  // 본문(#cpObs) 배율을 바꾼다. 위쪽 탭 줄(탭·배경·창 닫기 단추)은 본문 안에 있어 함께 줄어드는데, 자동 축소로 아주 작아지면
  // 누르기 어렵고 알아보기 힘들었다 → 실제 배율이 OBS_TAB_MIN_ZOOM 아래로 내려가지 않게 탭 줄에만 되돌림 배율을 건다.
  const OBS_TAB_MIN_ZOOM = 0.9;
  function setObsMainZoom(value) {
    const main = $("cpObs");
    if (!main) return;
    const text = String(value);
    if (main.style.zoom !== text) main.style.zoom = text;
    const tabs = $("cpObsTabs");
    if (!tabs) return;
    const zoom = Number(value) || 1;
    const fix = zoom < OBS_TAB_MIN_ZOOM ? String(Math.round((OBS_TAB_MIN_ZOOM / zoom) * 1000) / 1000) : "";
    if (tabs.style.zoom !== fix) tabs.style.zoom = fix;
  }

  function obsZoom() {
    if (OBS_KIND === "ladder" || OBS_KIND === "timer") return 1; // 타이머는 카드 배율(fitObsTimerStage)이 내용 크기까지 맡는다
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
    if (VIEW !== "obs" || OBS_KIND === "ladder" || OBS_KIND === "timer" || obsFitFrame) return;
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
  // 내용이 바뀌었거나(ver) 창 크기·배율이 바뀌었을 때만 다시 잰다.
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
    const key = `${pop.dataset.ver || ""}|${window.innerWidth}x${window.innerHeight}|${zoom}|${state.obsFit}|${obsControlsHeight()}`;
    if (pop.dataset.fitKey === key) return;
    pop.dataset.fitKey = key;
    content.style.zoom = "";
    const list = content.matches(".cr-obs-winners") ? content : content.querySelector(".cr-obs-winners");
    if (!list) {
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
  // OBS 조작 줄 읽어 주기 빠르기 고르기(지금 값이 목록에 없으면 끼워 넣는다). 음량은 막대.
  const TTS_RATE_CHOICES = [0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.5, 1.7, 2];
  const ttsChoiceList = (choices, now) => [...new Set([...choices, now])].sort((a, b) => a - b);
  // OBS 조작 줄 아이콘 단추(멈추기 = 정지, 다음으로 = 다음 곡)
  const OBS_CTL_ICONS = {
    stop: '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2.5"/></svg>',
    skip: '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M5 5.5v13a1 1 0 0 0 1.55.83l9.5-6.5a1 1 0 0 0 0-1.66l-9.5-6.5A1 1 0 0 0 5 5.5Z"/><rect x="17" y="5" width="2.6" height="14" rx="1.1"/></svg>',
    // 다시 뽑기 대기 줄(사람마다 한 줄일 때): 리모컨 당첨자 카드와 같은 아이콘
    pause: ICONS.pause,
    play: ICONS.play,
    circleCheck: ICONS.circleCheck,
    userX: ICONS.userX,
    refreshCw: ICONS.refreshCw,
  };
  // 리모컨 단추: 창이 좁으면 글자 대신 아이콘(lucide sliders-vertical)만.
  const OBS_REMOTE_BUTTON = { compact: "remote", title: "리모컨 창 열기(열려 있으면 앞으로 가져옵니다)" };
  const OBS_COMPACT_ICONS = {
    remote: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="4" x2="4" y1="21" y2="14"/><line x1="4" x2="4" y1="10" y2="3"/><line x1="12" x2="12" y1="21" y2="12"/><line x1="12" x2="12" y1="8" y2="3"/><line x1="20" x2="20" y1="21" y2="16"/><line x1="20" x2="20" y1="12" y2="3"/><line x1="2" x2="6" y1="14" y2="14"/><line x1="10" x2="14" y1="8" y2="8"/><line x1="18" x2="22" y1="16" y2="16"/></svg>',
  };
  // 다시 뽑기를 기다리는 사람이 이만큼까지는 조작 줄에 한 사람씩 한 줄(아이콘 단추)로 보이고, 더 많으면
  // 사람 고르는 메뉴 + 단추 셋으로 접는다(줄이 방송 영역을 너무 많이 가리지 않게).
  const OBS_WAIT_ROWS_MAX = 3;
  const WAIT_TOOL_HELP = {
    pause: "타이머 멈추기\n남은 시간을 멈춥니다(그동안 다시 뽑지 않음).",
    resume: "타이머 이어서\n멈춘 곳부터 다시 셉니다.",
    clear: "당첨 확정\n채팅을 기다리지 않고 이 사람을 당첨으로 정합니다(채팅이 없어도 자동으로 다시 뽑지 않음).",
    redraw: "다시 뽑기\n이 사람의 당첨을 취소하고 그 자리를 바로 한 명 다시 뽑습니다(취소한 사람은 이번 추첨에서 다시 뽑히지 않음, 뽑을 사람이 없으면 취소만).",
    remove: "당첨 취소\n이 사람의 당첨만 취소합니다(다시 뽑지 않아 당첨 인원이 한 명 줄어듦).",
  };

  // 항목: button(action, label, tone, pressed, disabled) | count | menu(action, label, value, options) | seg(action, value, options) |
  // label | subpick(구독자만 + ▾ 구독 개월 팝오버) | wait | group(cls, name, items). 줄 하나에 묶음(group)들을 차례로 놓고,
  // 창이 좁으면 묶음째 다음 줄로 넘긴다(넓으면 뒤 묶음이 앞줄로 올라온다). 이름(name)이 있는 묶음은 옅은 상자 + 작은 이름.
  // ⚠ 내용 크기(50~200%)는 예전에 모든 종류의 조작 줄 끝 [−][100%][+]였다 → 리모컨 머리줄 'OBS 내용 크기'로 옮겼다.
  function obsControlSpec(kind) {
    return obsControlSpecOf(kind);
  }

  function obsControlSpecOf(kind) {
    const groups = [];
    const group = (cls, name, items) => groups.push({ type: "group", cls, name, items });
    const button = (action, label, extra = {}) => ({ type: "button", action, label, ...extra });
    // 대화 읽어 주기 켜고 끄기(리모컨 '읽어 주기' 대화 스위치와 같은 저장값 — 읽기는 리모컨 창, 없으면 OBS 창 하나가 맡는다).
    // 투표·추첨은 조작 줄 단추 대신 OBS 카드 닉네임 옆 스피커로 사람마다 켜고 끈다(obsTtsButton).
    // 말풍선: 무엇을 읽는지 + 리모컨이 닫혀 있으면 OBS 창이 대신 읽는다는 것.
    // ⚠ 예전 말풍선 '리모컨 창이 열려 있어야 읽습니다'는 OBS 창 혼자서도 읽게 된 뒤로 틀린 말이 됐다.
    const TTS_BUTTON_HELP = {
      talk: "대화 상대·스트리머 채팅 읽어 주기 켜고 끄기(리모컨 스위치와 같은 값)",
      raffle: "당첨자 카드 채팅 읽어 주기 켜고 끄기(리모컨 스위치와 같은 값)\n끄면 카드 스피커로 켠 당첨자만 읽습니다.",
      poll: "투표자 채팅 카드 읽어 주기 켜고 끄기(리모컨 스위치와 같은 값)\n끄면 카드 스피커로 켠 투표자만 읽습니다.",
    };
    // 리모컨 단추 바로 오른쪽에 둔다(창이 좁으면 스피커 아이콘만).
    const ttsButton = (source) => button("tts", "읽어 주기", {
      pressed: ttsSourceOn(source),
      tone: "tts",
      compact: "tts",
      help: `${TTS_BUTTON_HELP[source]}\n리모컨이 열려 있으면 리모컨이, 닫혀 있으면 열려 있는 OBS 창 하나가 읽습니다.`,
    });
    if (kind === "ladder") {
      ladderObsControls(group, button);
      return groups;
    }
    if (kind === "timer") {
      timerObsControls(group, button);
      return groups;
    }
    if (kind === "wheel") {
      wheelObsControls(group, button);
      return groups;
    }
    // 대화: [리모컨] [대화: 무작위 1명 · 대화 끝내기]
    if (kind === "talk") {
      group("is-make", "", [button("remote", "리모컨", OBS_REMOTE_BUTTON), ttsButton("talk")]);
      const partners = state.talk?.partners.length || 0;
      const items = [button("talkPick", partners ? "무작위 1명 더" : "무작위 1명", { tone: "primary", disabled: !state.talk?.eligible || partners >= (state.talk?.partnerMax || 10) })];
      if (partners) items.push(button("talkEnd", "대화 끝내기", { tone: "danger" }));
      group("is-talk", "대화", items);
      group("is-view", "보기", [{ type: "seg", action: "talkLayout", value: state.talkLayout, options: [["room", "단톡방"], ["cards", "1:1 칸"]] }]);
      // 읽어 주기를 켜면(켜고 끄는 단추는 리모컨 옆): 멈추기·다음으로(플레이어 단추처럼)·빠르기·음량.
      // 읽기는 리모컨 창이, 없으면 OBS 창 하나가 맡는다.
      if (state.tts.sources.talk) {
        group("is-tts", "", [
          button("ttsStop", "", { icon: "stop", title: "읽던 채팅 멈추기(기다리는 채팅도 비움)", soft: !state.ttsReading }),
          button("ttsSkip", "", { icon: "skip", title: "읽던 채팅을 넘기고 다음 채팅 읽기", soft: !state.ttsReading }),
          { type: "menu", action: "ttsRate", label: "빠르기", value: String(state.tts.rate), options: ttsChoiceList(TTS_RATE_CHOICES, state.tts.rate).map((v) => [String(v), `${v.toFixed(1)}배`]) },
          // 음량은 끌어서(5%씩, 리모컨 음량 막대·휠과 같은 단위)
          { type: "range", action: "ttsVolume", label: "음량", value: Math.round(state.tts.volume * 100), min: 0, max: 100, step: 5, unit: "%" },
        ]);
      }
      return groups;
    }
    if (kind === "poll") {
      const snap = state.snapshot;
      // 읽어 주기(투표자 채팅 카드): 리모컨 '읽어 주기' 스위치와 같은 값. 익명 투표·룰렛을 띄운 동안은 카드가 없어 두지 않는다.
      const make = [button("new", "새 투표"), button("remote", "리모컨", OBS_REMOTE_BUTTON)];
      if (!snap?.anonymous && !snap?.roulette) make.push(ttsButton("poll"));
      group("is-make", "", make);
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
        // 진행 바 동물(리모컨 'OBS 결과 창' 설정에서 옮김). 시간을 정한 투표에만.
        if (snap?.endsAt) view.push({ type: "menu", action: "runner", label: "진행 바", value: state.obsRunner, options: [["cat", "고양이"], ["dog", "강아지"], ["off", "없음"]] });
        group("is-view", "보기", view);
      }
      return groups;
    }
    // 추첨: [새 추첨·리모컨] [모집] [대상: 구독자만 ▾·이미 뽑힌 사람 제외·이전 추첨 당첨자 제외] [뽑기] [한 명씩] [다시 뽑기 대기] [설정] [보기].
    // 구독 개월은 '구독자만' 옆 ▾ 팝오버에서 고른다(⚠ 예전에는 줄이 펼쳐지고 접혀, 좁은 창에서 줄이 바뀌며 깜빡였다).
    const raffle = state.raffle;
    // 읽어 주기(당첨자 카드 채팅): 리모컨 '읽어 주기' 스위치와 같은 값(끄면 새 당첨자도 읽지 않는다).
    group("is-make", "", [button("new", "새 추첨"), button("remote", "리모컨", OBS_REMOTE_BUTTON), ...(raffle ? [ttsButton("raffle")] : [])]);
    if (!raffle) return groups;
    const collecting = RAFFLE.timerState(raffle).running;
    const f = RAFFLE.normalizeFilters(raffle.filters);
    group("is-collect", "모집", [collecting ? button("close", "모집 마감", { tone: "danger" }) : button("reopen", "추가 모집")]);
    group("is-target", "대상", [
      { type: "subpick", on: f.subscribersOnly, label: f.subscribersOnly ? subMonthText(f) : "구독자만", mode: f.subMonthMode, months: f.subMonths, tier: f.subTier },
      button("filter:excludeDrawn", "이미 뽑힌 사람 제외", { pressed: f.excludeDrawn }),
      button("filter:excludePrevious", "이전 추첨 당첨자 제외", { pressed: f.excludePrevious }),
    ]);
    const draw = [{ type: "count", value: obsDrawShown(raffle) }, button("draw", "뽑기", { tone: "primary", disabled: !raffle.eligible })];
    // 당첨자 복사(리모컨 '당첨자 복사'와 같은 양식). 누르면 2초 동안 결과를 단추 글자로 알린다.
    const copied = Date.now() - (state.obsCopied?.at || 0) < 2000 ? state.obsCopied.text : "";
    draw.push(button("copyWinners", copied || "당첨자 복사", { disabled: !raffle.winners.length }));
    // (예전 '마지막 당첨자 다시 뽑기'는 뺐다 — 누구를 다시 뽑는지 헷갈려, 다시 뽑기는 리모컨 당첨자 카드마다 있는 단추로 한다.)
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
    // 채팅 없으면 다시 뽑기를 기다리는 당첨자(먼저 끝나는 차례): 멈추기(이어서)·당첨 확정·당첨 취소.
    // - OBS_WAIT_ROWS_MAX 명까지: 한 사람씩 한 줄(이름·남은 시간·아이콘 단추 셋, 말풍선으로 설명).
    // - 더 많으면: 사람 고르는 메뉴(기본은 먼저 끝나는 사람) + 남은 시간 + 글자 단추 셋.
    // ⚠ 예전에는 먼저 끝나는 한 명만 보여, 여러 명이 기다리면 앞사람을 처리해야 다음 사람을 조작할 수 있었다.
    // 남은 시간 글자는 1초마다 tickWaits 가 바꾼다(줄을 매초 다시 그리지 않게 값에는 시작 시각만 넣는다).
    const waiting = raffle.winners
      .map((winner, index) => ({ winner, index }))
      .filter(({ winner }) => redrawLeft(raffle, winner) >= 0)
      .sort((x, y) => (x.winner.waitFrom ?? x.winner.at) - (y.winner.waitFrom ?? y.winner.at));
    const waitItem = ({ winner }, extra) => ({
      type: "wait",
      name: obsName(winner),
      from: winner.waitFrom ?? winner.at,
      sec: raffle.autoRedrawSec,
      paused: winner.pausedAt ? redrawLeft(raffle, winner) : -1,
      ...extra,
    });
    if (waiting.length && waiting.length <= OBS_WAIT_ROWS_MAX) {
      const rows = waiting.map((entry) => {
        const { winner, index } = entry;
        const how = winner.pausedAt ? "resume" : "pause";
        return {
          type: "row",
          items: [
            waitItem(entry),
            button(`wait:${how}:${index}`, "", { icon: winner.pausedAt ? "play" : "pause", title: WAIT_TOOL_HELP[how], tone: "warn" }),
            button(`wait:clear:${index}`, "", { icon: "circleCheck", title: WAIT_TOOL_HELP.clear, tone: "confirm" }),
            button(`redrawWait:${index}`, "", { icon: "refreshCw", title: WAIT_TOOL_HELP.redraw }),
            button(`removeWinner:${index}`, "", { icon: "userX", title: WAIT_TOOL_HELP.remove, tone: "danger" }),
          ],
        };
      });
      group("is-wait is-rows", "다시 뽑기 대기", rows);
    } else if (waiting.length) {
      const picked = waiting.find(({ winner }) => winnerKey(winner) === state.obsWaitPick) || waiting[0];
      const { winner, index } = picked;
      group("is-wait is-pick", "다시 뽑기 대기", [
        {
          type: "menu",
          action: "waitPick",
          label: "",
          aria: `기다리는 당첨자 ${waiting.length}명`,
          value: winnerKey(winner),
          options: waiting.map(({ winner: who }) => [winnerKey(who), `${obsName(who)}${who.pausedAt ? " (멈춤)" : ""}`]),
        },
        waitItem(picked, { name: "", more: waiting.length - 1 }),
        button(`wait:${winner.pausedAt ? "resume" : "pause"}:${index}`, winner.pausedAt ? "타이머 이어서" : "타이머 멈추기", { tone: "warn" }),
        button(`wait:clear:${index}`, "당첨 확정", { tone: "confirm", title: WAIT_TOOL_HELP.clear }),
        button(`redrawWait:${index}`, "다시 뽑기", { title: WAIT_TOOL_HELP.redraw }),
        button(`removeWinner:${index}`, "당첨 취소", { tone: "danger", title: WAIT_TOOL_HELP.remove }),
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
      { type: "menu", action: "cardChats", label: "당첨자 카드 채팅", value: state.obsCardChats ? "on" : "off", options: [["on", "보이기"], ["off", "카드만"]] },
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
    const max = Math.max(1, Math.min(RAFFLE.MAX_WINNERS, raffle.eligible || 0));
    return Math.min(state.obsDrawCount, max);
  }

  function obsControlNode(item) {
    if (item.type === "gap") return el("span", "cp-obs-ctl-gap");
    if (item.type === "label") return el("span", "cp-obs-ctl-label", item.text);
    if (item.type === "row") {
      const row = el("div", "cp-obs-ctl-wait-row");
      row.append(...item.items.map(obsControlNode));
      return row;
    }
    if (item.type === "wait") {
      const node = el("span", "cp-obs-ctl-wait");
      if (item.name) node.append(el("b", "", item.name));
      const time = el("span", "cp-obs-ctl-wait-time");
      if (item.paused >= 0) {
        time.classList.add("is-paused");
        setText(time, `${waitText(item.paused)} (멈춤)`);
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
      group.dataset.help = action === "count" ? "뽑을 인원(휠로도 바꿈)" : "구독 개월(휠로도 바꿈)";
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
        pop.append(el("span", "cp-obs-ctl-label", "구독 티어"), obsControlNode({ type: "seg", action: "subTier", value: item.tier, options: SUB_TIERS }));
        if (!item.on) pop.append(el("small", "cp-obs-ctl-pop-note", "'구독자만'을 켜면 적용돼요"));
        wrap.append(pop);
      }
      return wrap;
    }
    if (item.type === "range") {
      // 끌어서 고르는 막대(음량). 끄는 동안은 글자만 바꾸고, 놓으면 저장한다(끄는 중에 줄을 다시 그리지 않게).
      const wrap = el("label", "cp-obs-ctl-range");
      wrap.append(el("span", "cp-obs-ctl-menu-label", item.label));
      const input = el("input");
      input.type = "range";
      input.min = String(item.min);
      input.max = String(item.max);
      input.step = String(item.step);
      input.value = String(item.value);
      input.dataset.obsRange = item.action;
      input.setAttribute("aria-label", item.label);
      input.style.setProperty("--fill", `${((item.value - item.min) / (item.max - item.min)) * 100}%`);
      wrap.append(input, el("output", "", `${item.value}${item.unit || ""}`));
      return wrap;
    }
    if (item.type === "ask") {
      // 누르면 위로 고를 것을 펼치는 단추(룰렛 후원 모집 중 돌리기). 펼친 목록은 고르는 칸과 같은 모양.
      const wrap = el("div", "cp-obs-ctl-menu cp-obs-ctl-ask");
      const open = state.obsMenuOpen === item.action && !item.disabled;
      const toggle = el("button", `cp-obs-ctl${item.tone ? ` is-${item.tone}` : ""}`, item.label);
      toggle.type = "button";
      toggle.dataset.obsMenu = item.action;
      toggle.disabled = Boolean(item.disabled);
      toggle.setAttribute("aria-haspopup", "listbox");
      toggle.setAttribute("aria-expanded", String(open));
      wrap.append(toggle);
      if (open) {
        const list = el("div", "cp-obs-ctl-list");
        list.setAttribute("role", "listbox");
        list.setAttribute("aria-label", item.label);
        for (const [value, text] of item.options) {
          const option = el("button", "", text);
          option.type = "button";
          option.setAttribute("role", "option");
          option.dataset.obsCtl = `pick:${item.action}:${value}`;
          list.append(option);
        }
        wrap.append(list);
      }
      return wrap;
    }
    if (item.type === "menu") {
      // 고르는 칸: 이름 + 지금 값 단추, 누르면 위로 목록이 펼쳐진다(OBS 창 맨 아래라 위로). 브라우저 기본 목록 대신 직접 그린다.
      const wrap = el("div", "cp-obs-ctl-menu");
      // 이름 없는 칸(다시 뽑기 대기 사람 고르기)은 글자 이름 대신 aria 로만 알린다.
      if (item.label) wrap.append(el("span", "cp-obs-ctl-menu-label", item.label));
      const open = state.obsMenuOpen === item.action && !item.disabled;
      const current = item.options.find(([value]) => value === item.value);
      const toggle = el("button", "cp-obs-ctl-menu-button");
      toggle.type = "button";
      toggle.dataset.obsMenu = item.action;
      toggle.disabled = Boolean(item.disabled);
      toggle.setAttribute("aria-haspopup", "listbox");
      toggle.setAttribute("aria-expanded", String(open));
      toggle.setAttribute("aria-label", `${item.label || item.aria || ""}: ${current ? current[1] : item.placeholder || ""}`);
      toggle.append(el("span", "", current ? current[1] : item.placeholder || ""));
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
    // compact: 창이 좁으면(CSS) 글자를 숨기고 아이콘만 — 글자는 따로 감싸 둔다(리모컨은 그때만 아이콘이 보인다).
    const node = el("button", `cp-obs-ctl${item.tone ? ` is-${item.tone}` : ""}${item.ready ? " is-ready" : ""}${item.compact ? " is-compactable" : ""}`, item.compact ? "" : item.label);
    node.type = "button";
    if (item.compact) {
      node.append(el("span", "cp-obs-ctl-text", item.label));
      if (OBS_COMPACT_ICONS[item.compact]) node.insertAdjacentHTML("afterbegin", `<span class="cp-obs-ctl-compact-icon">${OBS_COMPACT_ICONS[item.compact]}</span>`);
      node.setAttribute("aria-label", item.label);
    }
    node.dataset.obsCtl = item.action;
    if (item.icon) {
      node.classList.add("is-icon");
      node.insertAdjacentHTML("afterbegin", OBS_CTL_ICONS[item.icon] || "");
      // 말풍선은 직접 그린 것(data-help). 잠겨도 말풍선이 뜨게 disabled 대신 aria-disabled.
      node.dataset.help = item.soft ? `${item.title} — 읽는 채팅이 있을 때 누를 수 있어요` : item.title || "";
      node.setAttribute("aria-label", (item.title || "").split("\n")[0]);
    }
    else if (item.title) node.dataset.help = item.title;
    if (item.soft) node.setAttribute("aria-disabled", "true");
    if (item.tone === "tts") {
      node.insertAdjacentHTML("afterbegin", '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/></svg>');
      if (item.help) node.dataset.help = item.help;
    }
    if (item.pressed !== undefined) node.setAttribute("aria-pressed", String(item.pressed));
    if (item.disabled) node.disabled = true;
    return node;
  }

  function renderObsControls() {
    let bar = $("cpObsControls");
    // ⚠ body 에 data-obs-controls 를 달면 리모컨 스위치([data-obs-controls]) 클릭 처리가 OBS 창의 아무 클릭이나 body 로 잡아
    //   '숨기기'로 저장했다 → 이름을 따로 쓴다.
    // 룰렛 항목·결과만 띄운 창에는 조작 줄을 두지 않는다(돌림판 창·전체 창에서 조작한다).
    const barOn = state.obsControls && OBS_WHEEL_PART !== "items" && OBS_WHEEL_PART !== "results" && !OBS_LADDER_PART;
    document.body.dataset.obsBar = barOn ? "1" : "";
    renderObsCornerButtons();
    if (!barOn) {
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
    // 타이머 창은 배경·창 닫기 단추가 조작 줄 오른쪽 끝에 있어 배경이 바뀌면 다시 그린다.
    const key = JSON.stringify([kind, groups, state.obsMenuOpen, kind === "timer" ? [state.obsBgSetting, state.obsBg] : ""]);
    if (bar.dataset.key === key) return;
    bar.dataset.key = key;
    const line = el("div", "cp-obs-controls-row");
    line.append(...groups.map(obsControlNode));
    // 오른쪽 끝: 조작 줄 접기(접으면 창 오른쪽 아래 작은 펼치기 단추만 남는다)
    // lucide list-chevrons-down-up. 줄 오른쪽 위에 둔다(줄이 두 줄이 되어도 같은 자리).
    const fold = el("button", "cp-obs-fold-button");
    fold.type = "button";
    fold.dataset.obsCtl = "foldBar";
    fold.dataset.help = "조작 줄 접기(창 오른쪽 아래 단추로 다시 펼칩니다)";
    fold.setAttribute("aria-label", "조작 줄 접기");
    fold.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 5h8"/><path d="M3 12h8"/><path d="M3 19h8"/><path d="m15 5 3 3 3-3"/><path d="m15 19 3-3 3 3"/></svg>';
    // 타이머 창: 창 위에 떠 있던 배경·창 닫기 단추를 조작 줄 오른쪽 끝(접기 단추 왼쪽)에 둔다.
    const helpOnBg = tooltipFor?.dataset?.obsCtl === "bgNext";
    if (kind === "timer") {
      const tools = el("span", "cp-obs-bar-tools");
      const bg = el("button", "cp-obs-bar-tool cp-obs-bar-bg");
      bg.type = "button";
      bg.dataset.obsCtl = "bgNext";
      const now = obsBgNow();
      bg.dataset.mode = now === "auto" ? `auto-${state.obsBg}` : now;
      bg.dataset.help = obsBgHelp();
      bg.setAttribute("aria-label", `배경 바꾸기(지금 ${OBS_BG_NAME[now]})`);
      bg.innerHTML = OBS_BG_ICONS[now];
      const close = el("button", "cp-obs-bar-tool cp-obs-bar-close");
      close.type = "button";
      close.dataset.obsCtl = "closeWindow";
      close.dataset.help = "창 닫기";
      close.setAttribute("aria-label", "창 닫기");
      close.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
      tools.append(bg, close, fold);
      line.classList.add("has-tools");
      bar.replaceChildren(line, tools);
    } else bar.replaceChildren(line, fold);
    // 말풍선이 떠 있던 단추가 다시 그려져 사라졌으면 말풍선도 내린다(배경 단추는 새 단추에 다시 띄운다).
    if (tooltipFor && !tooltipFor.isConnected) {
      const bg = helpOnBg && bar.querySelector('[data-obs-ctl="bgNext"]');
      if (bg) showHelp(bg);
      else hideHelp();
    }
    syncObsBarVar();
    fitObsCtlPopups(bar);
  }

  // 조작 줄 펼친 목록·팝오버가 창 밖으로 나가지 않게: 기본은 단추 오른쪽 끝에 맞춰 왼쪽으로 펼치고, 왼쪽이 모자라면
  // 단추 왼쪽 끝에 맞춘다(그래도 넘치면 창 안으로 민다). 위로 모자라면 그 높이까지만 보이고 스크롤.
  // ⚠ 줄 앞쪽 칸(다시 뽑기 대기 사람 고르기)은 목록이 단추보다 넓어 왼쪽 창 밖으로 나갔다.
  function fitObsCtlPopups(bar) {
    const margin = 6;
    for (const pop of bar.querySelectorAll(".cp-obs-ctl-list, .cp-obs-ctl-pop")) {
      pop.style.removeProperty("left");
      pop.style.removeProperty("right");
      pop.style.removeProperty("max-height");
      let rect = pop.getBoundingClientRect();
      if (rect.left < margin) {
        pop.style.left = "0";
        pop.style.right = "auto";
        rect = pop.getBoundingClientRect();
        if (rect.right > innerWidth - margin) pop.style.left = `${innerWidth - margin - rect.right}px`;
      }
      rect = pop.getBoundingClientRect();
      if (rect.left < margin) pop.style.left = `${parseFloat(getComputedStyle(pop).left) + margin - rect.left}px`;
      if (rect.top < margin) {
        pop.style.maxHeight = `${Math.max(80, rect.bottom - margin)}px`;
        pop.style.overflowY = "auto";
      }
    }
  }

  // OBS 창 모서리 단추: 오른쪽 위 '배경'(마우스를 올린 동안만 또렷, 누르면 어두운 → 밝은 → 크로마키),
  // 조작 줄을 접었으면 오른쪽 아래 '펼치기'. 둘 다 창 위에 떠 있다(배경·조작 줄 설정은 리모컨에서 뺐다).
  const OBS_BG_ORDER = ["auto", "dark", "light", "chroma"];
  const OBS_BG_NAME = { auto: "치지직 따라가기", dark: "다크 모드", light: "라이트 모드", chroma: "크로마키(초록)" };
  // 배경 단추 아이콘: 따라가기(반달) · 어두운(lucide moon) · 밝은(sun) · 크로마키(wand-sparkles)
  const OBS_BG_ICONS = {"auto": "<svg viewBox=\"0 0 24 24\" width=\"15\" height=\"15\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 3a9 9 0 0 1 0 18Z\" fill=\"currentColor\"/></svg>", "dark": "<svg viewBox=\"0 0 24 24\" width=\"15\" height=\"15\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z\"/></svg>", "light": "<svg viewBox=\"0 0 24 24\" width=\"15\" height=\"15\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"4\"/><path d=\"M12 2v2\"/><path d=\"M12 20v2\"/><path d=\"m4.93 4.93 1.41 1.41\"/><path d=\"m17.66 17.66 1.41 1.41\"/><path d=\"M2 12h2\"/><path d=\"M20 12h2\"/><path d=\"m6.34 17.66-1.41 1.41\"/><path d=\"m19.07 4.93-1.41 1.41\"/></svg>", "chroma": "<svg viewBox=\"0 0 24 24\" width=\"15\" height=\"15\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72\"/><path d=\"m14 7 3 3\"/><path d=\"M5 6v4\"/><path d=\"M19 14v4\"/><path d=\"M10 2v2\"/><path d=\"M7 8H3\"/><path d=\"M21 16h-4\"/><path d=\"M11 3H9\"/></svg>"};
  function obsBgNow() {
    return OBS_BG_ORDER.includes(state.obsBgSetting) ? state.obsBgSetting : "auto";
  }
  function obsBgHelp() {
    const now = obsBgNow();
    const next = OBS_BG_ORDER[(OBS_BG_ORDER.indexOf(now) + 1) % OBS_BG_ORDER.length];
    return `배경: ${OBS_BG_NAME[now]}${now === "auto" ? `(지금 ${OBS_BG_NAME[state.obsBg]})` : ""}\n누르면 ${OBS_BG_NAME[next]}`;
  }
  function renderObsCornerButtons() {
    if (VIEW !== "obs") return;
    // 타이머 창은 배경·창 닫기를 조작 줄에 둔다(창 위에 떠 있는 단추가 카드 위에 겹쳐 보였다). 펼치기 단추만 남긴다.
    const inBar = OBS_KIND === "timer";
    if (inBar) {
      $("cpObsBgButton")?.remove();
      $("cpObsClose")?.remove();
    }
    let bgButton = $("cpObsBgButton");
    if (!bgButton && !inBar) {
      bgButton = el("button", "cp-obs-corner cp-obs-bg-button");
      bgButton.id = "cpObsBgButton";
      bgButton.type = "button";
      bgButton.dataset.obsCtl = "bgNext";
      document.body.append(bgButton);
    }
    if (bgButton) {
      const now = obsBgNow();
      // 단추 색은 지금 모드에 맞춘다(따라가기는 실제로 그리는 쪽 색)
      bgButton.dataset.mode = now === "auto" ? `auto-${state.obsBg}` : now;
      if (bgButton.dataset.icon !== now) {
        bgButton.dataset.icon = now;
        bgButton.innerHTML = OBS_BG_ICONS[now];
      }
      const help = obsBgHelp();
      if (bgButton.dataset.help !== help) {
        bgButton.dataset.help = help;
        bgButton.setAttribute("aria-label", `배경 바꾸기(지금 ${OBS_BG_NAME[now]})`);
        if (tooltipFor === bgButton) showHelp(bgButton);
      }
      placeObsCornerButton(bgButton);
    }
    let unfold = $("cpObsUnfold");
    if (!unfold) {
      unfold = el("button", "cp-obs-corner cp-obs-unfold");
      unfold.id = "cpObsUnfold";
      unfold.type = "button";
      unfold.dataset.obsCtl = "unfoldBar";
      unfold.dataset.help = "조작 줄 펼치기";
      unfold.setAttribute("aria-label", "조작 줄 펼치기");
      // lucide list-chevrons-up-down
      unfold.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 5h8"/><path d="M3 12h8"/><path d="M3 19h8"/><path d="m15 8 3-3 3 3"/><path d="m15 16 3 3 3-3"/></svg>';
      document.body.append(unfold);
    }
    unfold.hidden = state.obsControls || Boolean(OBS_LADDER_PART);
    // 오른쪽 위 창 닫기(lucide x): 배경 단추처럼 마우스를 올린 동안만 보인다(방송에 잡히지 않게).
    // 대화 OBS 창이고 대화 중이면 창 안에서 대화도 끝낼지 묻는다(창 제목 줄 X 로 닫으면 치지직 채팅창 위에서 묻는다).
    if (inBar) return;
    if (!$("cpObsClose")) {
      const close = el("button", "cp-obs-corner cp-obs-close-button");
      close.id = "cpObsClose";
      close.type = "button";
      close.dataset.help = "창 닫기";
      close.setAttribute("aria-label", "창 닫기");
      close.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
      close.addEventListener("click", () => void requestCloseObsWindow());
      document.body.append(close);
    }
    placeObsCornerButton($("cpObsClose"));
  }

  // 배경·창 닫기 단추 자리: 탭 줄이 있는 창(투표·추첨)은 탭 줄 오른쪽 끝에 늘 보이게, 그 밖의 창(대화·룰렛·사다리)은
  // 예전처럼 창 오른쪽 위에 떠 있다가 마우스를 올린 동안만 보인다.
  function placeObsCornerButton(button) {
    if (!button) return;
    const tools = document.querySelector("#cpObsTabs:not([hidden]) .cp-obs-tab-tools");
    const parent = tools || document.body;
    if (button.parentElement !== parent) parent.append(button);
    button.classList.toggle("is-in-tabs", Boolean(tools));
  }

  // 추첨 OBS 창 '따로 열기': 탭 줄 오른쪽 배경 단추 왼쪽 아이콘 둘(당첨자 창 · 참여자 창, 탭 줄이 없으면 참여 줄 끝). 누르면 메뉴 없이 그 목록만 보이는
  // OBS 창을 바로 연다(룰렛·사다리 '따로 띄우기'와 같은 방식, 방송 화면에 다른 소스로 놓을 때). 따로 연 창이 열려 있는 동안
  // 이 창에서는 그 부분을 빼고(raffleShowNow) 그 아이콘도 숨긴다. 목록을 따로 띄운 창(&list=)에는 두지 않는다.
  // ⚠ 예전에는 창 오른쪽 위 아이콘(마우스를 올린 동안만) → 아래로 '당첨자 창 / 참여자 창' 메뉴였고, 그다음에는 참여 줄 끝이었다.
  const RAFFLE_POPOUT_ICONS = {
    // lucide trophy
    winners: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>',
    // lucide users
    entrants: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  };
  function renderRafflePopouts(howBox) {
    let box = document.querySelector(".cr-obs-popouts");
    if (VIEW !== "obs" || OBS_LIST_FIXED) {
      box?.remove();
      return;
    }
    if (!box) {
      box = el("span", "cr-obs-popouts");
      for (const [list, what] of [["winners", "당첨자"], ["entrants", "참여자"]]) {
        const button = el("button", "cr-obs-popout");
        button.type = "button";
        button.dataset.rafflePopout = list;
        button.setAttribute("aria-label", `${what}만 따로 OBS 창으로 열기`);
        button.dataset.help = `${what}만 따로 OBS 창으로 엽니다(그 창을 닫으면 여기에 다시 보입니다)`;
        button.innerHTML = RAFFLE_POPOUT_ICONS[list] + POPOUT_ICON;
        box.append(button);
      }
    }
    const tools = document.querySelector("#cpObsTabs:not([hidden]) .cp-obs-tab-tools");
    if (tools) {
      if (tools.firstElementChild !== box) tools.prepend(box);
    } else if (box.parentElement !== howBox) howBox.append(box);
    box.classList.toggle("is-in-tabs", Boolean(tools));
    for (const button of box.children) button.hidden = raffleListsOpen.has(button.dataset.rafflePopout);
    box.hidden = [...box.children].every((button) => button.hidden);
  }
  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-raffle-popout]");
    if (!button || VIEW !== "obs") return;
    void openObs("raffle", button.dataset.rafflePopout);
  });
  // 리모컨 당첨자 머리·참여자 줄의 '따로 열기'(참여자 줄은 <summary> 안이라 펼침·접힘은 막는다).
  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-raffle-popout-remote]");
    if (!button || VIEW === "obs") return;
    event.preventDefault();
    void openObs("raffle", button.dataset.rafflePopoutRemote);
  });

  // 전체 추첨 OBS 창: 따로 연 목록 창(같은 치지직 탭의 &kind=raffle&list=)이 열려 있는지 본다. 창을 열고 닫을 때마다 다시 본다.
  const raffleListsOpen = new Set();
  let raffleListsTimer = 0;
  async function refreshRaffleLists() {
    if (VIEW !== "obs" || OBS_LIST_FIXED || !["raffle", ""].includes(OBS_KIND)) return;
    const base = `${obsBaseUrl()}&kind=raffle&list=`;
    const tabs = await chrome.tabs.query({ url: chrome.runtime.getURL("chatPoll.html*") }).catch(() => []);
    const open = tabs.map((tab) => String(tab.url || "")).filter((url) => url.startsWith(base)).map((url) => url.slice(base.length));
    const before = [...raffleListsOpen].sort().join();
    raffleListsOpen.clear();
    for (const list of open) if (list === "winners" || list === "entrants") raffleListsOpen.add(list);
    if ([...raffleListsOpen].sort().join() !== before) {
      $("cpObs")?.querySelector(".cr-obs-stage")?.removeAttribute("data-sig");
      render();
    }
  }
  function scheduleRaffleLists() {
    clearTimeout(raffleListsTimer);
    raffleListsTimer = setTimeout(() => void refreshRaffleLists(), 150);
  }
  if (VIEW === "obs" && !OBS_LIST_FIXED && ["raffle", ""].includes(OBS_KIND)) {
    setTimeout(() => void refreshRaffleLists(), 0);
    chrome.tabs?.onCreated?.addListener(scheduleRaffleLists);
    chrome.tabs?.onRemoved?.addListener(scheduleRaffleLists);
    chrome.tabs?.onUpdated?.addListener((_id, info) => {
      if (info.url || info.status === "complete") scheduleRaffleLists();
    });
  }

  // OBS 창 X: 대화 중인 대화 OBS 창이면 묻고(또는 '묻지 않고 끝내기'면 바로 끝내고), 아니면 그냥 닫는다.
  async function requestCloseObsWindow() {
    const partners = OBS_KIND === "talk" ? state.talk?.partners?.length || 0 : 0;
    if (!partners || !state.connected) {
      window.close();
      return;
    }
    let mode = "ask";
    try {
      mode = (await chrome.storage.local.get(TALK_OBS_CLOSE_MODE_KEY))?.[TALK_OBS_CLOSE_MODE_KEY] === "end" ? "end" : "ask";
    } catch {}
    if (mode === "end") {
      await finishCloseObsWindow("end");
      return;
    }
    setText($("ctObsCloseModalText"), `대화는 아직 이어지고 있습니다(상대 ${partners}명). 대화도 끝낼까요?`);
    $("ctObsCloseModal").hidden = false;
    $("ctObsCloseModal").querySelector('[data-talk-obs-close="end"]').focus();
  }

  async function finishCloseObsWindow(choice) {
    $("ctObsCloseModal").hidden = true;
    if (choice === "cancel") return;
    if (choice === "always") await chrome.storage.local.set({ [TALK_OBS_CLOSE_MODE_KEY]: "end" }).catch(() => {});
    // 창만 닫기: 치지직 탭이 끊김을 보고 채팅창 위에서 다시 묻지 않게 먼저 알린다.
    // 끝내기: 치지직 탭이 대화를 끝낸다(채팅창 위 묻는 카드의 '대화 끝내기'와 같다 — 팝업이 연 리모컨도 닫는다).
    await send({ type: "chatPoll:cmd", cmd: choice === "keep" ? "talkObsKeep" : "talkObsEnd" });
    window.close();
  }

  $("ctObsCloseModal")?.addEventListener("click", (event) => {
    const choice = event.target.closest?.("[data-talk-obs-close]")?.dataset.talkObsClose;
    if (choice) void finishCloseObsWindow(choice);
    else if (event.target === $("ctObsCloseModal")) void finishCloseObsWindow("cancel");
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && $("ctObsCloseModal") && !$("ctObsCloseModal").hidden) void finishCloseObsWindow("cancel");
  });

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
    // 다시 뽑기 대기(여러 명): 조작할 사람 고르기(이 창에서만, 그 사람이 기다리지 않게 되면 먼저 끝나는 사람으로)
    if (action === "waitPick") {
      state.obsWaitPick = value;
      renderObsControls();
      return;
    }
    if (action === "count-1" || action === "count+1") {
      const max = Math.max(1, Math.min(RAFFLE.MAX_WINNERS, raffle?.eligible || 0));
      const next = Math.min(max, RAFFLE.clampWinners((raffle ? obsDrawShown(raffle) : state.obsDrawCount) + (action === "count+1" ? 1 : -1)));
      state.obsDrawCount = next;
      renderObsControls();
      return;
    }
    if (action === "copyWinners") {
      // 양식은 리모컨에서 바꿀 수 있어(같은 localStorage) 누를 때 다시 읽는다.
      try {
        const raw = JSON.parse(localStorage.getItem(COPY_KEY) || "null");
        if (raw) state.copy = { marker: ["number", "dash", "dot", "custom"].includes(raw.marker) ? raw.marker : "number", custom: String(raw.custom || "").slice(0, 4) };
      } catch {}
      if (!raffle?.winners.length) return;
      const done = await copyToClipboard(copyText(raffle), "");
      state.obsCopied = { at: Date.now(), text: done ? "복사했어요" : "복사하지 못했어요" };
      renderObsControls();
      setTimeout(renderObsControls, 2100);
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
    if (action === "tts") {
      const source = kind === "raffle" || kind === "talk" ? kind : "poll";
      setTtsSourceOn(source, !ttsSourceOn(source));
      saveTts();
      render();
      // 리모컨 없이 OBS 창이 읽을 때: AI 목소리를 받지 않았으면 받기 안내(리모컨 '읽어 주기' 켜기와 같다)
      if (ttsSourceOn(source) && obsTtsReader() && ttsNeedsBuiltin()) openTtsModal();
      return;
    }
    if (action === "foldBar" || action === "unfoldBar") {
      hideHelp();
      state.obsControls = action === "unfoldBar";
      void chrome.storage.local.set({ [OBS_CONTROLS_KEY]: state.obsControls });
      render();
      return;
    }
    if (action === "closeWindow") {
      void requestCloseObsWindow();
      return;
    }
    if (action === "bgNext") {
      const now = obsBgNow();
      setObsOpt("bg", OBS_BG_ORDER[(OBS_BG_ORDER.indexOf(now) + 1) % OBS_BG_ORDER.length]);
      render();
      return;
    }
    if (action === "ttsStop" || action === "ttsSkip") {
      // 이 창이 읽고 있으면 바로, 아니면 읽는 리모컨에 알린다.
      if (obsTtsReader()) {
        if (action === "ttsStop") ttsStop();
        else ttsSkip();
        return;
      }
      try {
        ttsChannel?.postMessage({ type: "control", tab: TAB_ID, action: action === "ttsStop" ? "stop" : "skip" });
      } catch {}
      return;
    }
    if (action === "ttsRate" || action === "ttsVolume") {
      const n = Number(value);
      if (!Number.isFinite(n)) return;
      if (action === "ttsRate") state.tts.rate = Math.min(2, Math.max(0.5, Math.round(n * 10) / 10));
      else state.tts.volume = Math.min(1, Math.max(0, Math.round(n) / 100));
      saveTts();
      render();
      return;
    }
    if (action === "talkPeopleFold") {
      state.talkPeopleFold = !state.talkPeopleFold;
      void chrome.storage.local.set({ [TALK_PEOPLE_FOLD_KEY]: state.talkPeopleFold });
      render();
      return;
    }
    if (action.startsWith("talkLayout:")) {
      state.talkLayout = readTalkLayout(action.slice(11));
      void chrome.storage.local.set({ [TALK_LAYOUT_KEY]: state.talkLayout });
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
    if (action === "runner") {
      state.obsRunner = readObsRunner(value);
      void chrome.storage.local.set({ [OBS_RUNNER_KEY]: state.obsRunner });
      render();
      return;
    }
    if (action === "cardChats") {
      state.obsCardChats = value !== "off";
      void chrome.storage.local.set({ [RAFFLE_CARD_CHATS_KEY]: state.obsCardChats });
      render();
      return;
    }
    if (action === "wheelSpinAsk" || action === "wheelSpinNextAsk") {
      if (value !== "close" && value !== "keep") return;
      if (value === "close") await send({ type: "chatPoll:cmd", cmd: "wheelRecruitStop" });
      const response = await send({ type: "chatPoll:cmd", cmd: action === "wheelSpinAsk" ? "wheelSpin" : "wheelSpinNext" });
      accept(response);
      render();
      return;
    }
    let message = null;
    if (kind === "timer") {
      message = timerObsAction(action);
    } else if (kind === "ladder") {
      if (["ladderNext", "ladderAll", "ladderShuffle"].includes(action)) message = { cmd: action };
    } else if (kind === "wheel") {
      if (
        ["wheelSpin", "wheelSpinNext", "wheelRestore", "wheelRerollNext", "wheelRerollConfirm", "wheelRerollPause", "wheelRerollResume", "wheelRecruitStart", "wheelRecruitStop"].includes(action)
      )
        message = { cmd: action };
    } else if (kind === "talk") {
      if (action === "talkPick") message = { cmd: "talkPick", count: 1 };
      else if (action === "talkEnd") message = { cmd: "talkEnd" };
    } else if (kind === "poll") {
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
      else if (action === "seqNext") message = { cmd: "raffleSeqNext" };
      else if (action === "seqCancel") message = { cmd: "raffleSeqCancel" };
      else if (action.startsWith("wait:")) {
        const [, how, index] = action.split(":");
        message = { cmd: "raffleWait", index: Number(index), action: how };
      } else if (action.startsWith("removeWinner:")) message = { cmd: "raffleRemoveWinner", index: Number(action.split(":")[1]) };
      else if (action.startsWith("redrawWait:")) message = { cmd: "raffleRemoveWinner", index: Number(action.split(":")[1]), redraw: true };
      else if (action.startsWith("filter:")) {
        const key = action.slice(7);
        if (key === "subscribersOnly" && !f.subscribersOnly && !(await confirmSubscribersOnly())) return;
        message = { cmd: "raffleFilters", filters: { [key]: !f[key] } };
      }
      else if (action.startsWith("subMode:")) message = { cmd: "raffleFilters", filters: { subMonthMode: action.slice(8) } };
      else if (action.startsWith("subTier:")) message = { cmd: "raffleFilters", filters: { subTier: action.slice(8) } };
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
    setObsMainZoom(zoom);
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
    setObsMainZoom(base);
    list.style.setProperty("--cr-list-max", `${ENTRANT_LIST_MIN}px`);
    const spare = obsViewHeight() - ($("cpObsCard").getBoundingClientRect().bottom + 16 * base);
    const max = ENTRANT_LIST_MIN + Math.max(0, Math.floor(spare / base));
    list.style.setProperty("--cr-list-max", `${max}px`);
    if (list.dataset.stick !== "0") list.scrollTop = list.scrollHeight;
    list.classList.toggle("is-scrolled", list.scrollTop > 2);
  }

  function fitObsContent() {
    // 타이머는 카드를 통째로 창에 맞춘다(fitObsTimerStage) → 내용 전체 축소는 쓰지 않는다.
    if (OBS_KIND === "ladder" || OBS_KIND === "timer") { state.obsFit = 1; return; }
    const main = $("cpObs");
    if (!main || main.hidden || !window.innerHeight) return;
    const key = obsFitMeasureKey();
    if (key === obsFitKey) return;
    // 배율을 바꾸면 당첨자 카드 칸 수가 바뀌어 내용 높이가 다시 바뀐다 → 1초 안에 세 번 넘게 고치면 더 키우지는 않는다
    // (오가며 흔들리지 않게). 그래도 넘치면 줄이기는 한다.
    // ⚠ 예전에는 세 번 넘으면 그 자리를 '맞음'으로 적고 멈춰, 넘친 채 남았다(헤드리스 실측: 당첨자 카드 3장 + 참여자,
    //   600x500 에서 카드 아래 411px · 조작 줄 위 343px). 조작 줄이 생긴 뒤로 줄 높이 변화도 다시 재게 해 더 잘 걸렸다.
    sizeObsEntrantList(main);
    sizeObsTalkLists(main);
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
    setObsMainZoom(obsZoom());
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
  function winnerCards(winners, { chats: chatLines, animate, closable = false, reuse = null, snap = null }) {
    const many = winners.length > 2;
    // 칸 수는 당첨자 수로 정한다. ⚠ 예전에는 창 폭에 맞춰 칸을 채워(auto-fill) 배경(카드 여백)에 따라 카드 폭이
    //   달라지고 닉네임 줄바꿈이 어색해졌다(실기기: 크로마키에서 더 좁음).
    const list = el("div", `cr-obs-winners${winners.length === 1 ? " is-single" : ""}`);
    list.style.setProperty("--cols", String(winnerColumns(winners.length)));
    for (const winner of winners) {
      const wsig = [winner.index, obsName(winner), chatsSig(winner.chats), Boolean(winner.fresh && animate), winner.waitFrom, winner.autoStopped, winner.pausedAt, winner.waitOff, Boolean(chatLines), closable, many, state.obsTransparent, state.raffle?.autoRedrawSec || 0, VIEW === "obs" && obsViewingHistory()].join("|");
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
      // 띄운 카드의 닉네임 옆: 이 사람 채팅 읽어 주기 켜고 끄기(기본 켬). 지난 추첨을 보이는 중에는 읽지 않아 달지 않는다.
      if (closable && snap && VIEW === "obs" && !obsViewingHistory()) name.append(obsTtsButton("raffle", ttsRafflePerson(snap, winner)));
      item.append(el("em", "", "당첨"), name);
      // 닉네임 아래: 자동 다시 뽑기까지 채팅을 기다리는 시간(켜 두었을 때).
      const wait = state.raffle ? waitNode(state.raffle, winner, "cr-obs-wait") : null;
      // 띄운 카드의 남은 시간을 누르면 타이머 멈추기(멈춰 있으면 이어서) — 조작 줄 '다시 뽑기 대기'의 ⏸·▶ 와 같다.
      // 말풍선은 달지 않는다(방송 화면에 잡힌다), 손가락 모양만.
      if (wait && closable && VIEW === "obs" && winner.index !== undefined && !obsViewingHistory() && redrawLeft(state.raffle, winner) >= 0) {
        wait.dataset.obsCtl = `wait:${winner.pausedAt ? "resume" : "pause"}:${winner.index}`;
        wait.classList.add("is-toggle");
      }
      if (wait) item.append(wait);
      if (chatLines) {
        // 당첨자 채팅: 대화 OBS 카드와 같은 말풍선. 모두 넣고 카드 안에서 일정 높이(둘까지는 약 4개, 더 많으면 약 2개)까지만
        // 보이고 넘치면 스크롤(맨 아래 = 최근, 위로 올려 보는 동안은 그 자리 + '최신으로' 단추). 채팅이 없으면 점 세 개.
        const who = snap ? ttsRafflePerson(snap, winner) : `w:${winnerKey(winner)}`;
        item.append(personChatList("div", `cr-obs-chats${many ? " is-short" : ""}`, `obs|${who}`, winner.chats, who, obsName(winner)));
      }
      list.append(item);
    }
    return list;
  }

  // 당첨자: 당첨 순간 카드(팝오버)를 창 위에 띄우고 그 사람 채팅을 보인다. 조작 창에서 카드를 닫으면 내려가고,
  // 닫은 당첨자는 창 안(참여자 목록 위)에 닉네임만 남는다(누르면 카드를 다시 띄운다).
  function renderObsWinners(stage, snap) {
    const show = raffleShowNow();
    const sig = `${show}#${state.obsTransparent}#${winnerColumns(snap.winners.length)}#${state.obsCardChats}#${snap.autoRedrawSec}#${snap.winners.map((w) => `${obsName(w)}:${chatsSig(w.chats)}:${w.fresh}:${w.card}:${w.waitFrom}:${w.autoStopped}:${w.pausedAt}:${w.waitOff}`).join("|")}`;
    if (stage.dataset.sig === sig) return;
    stage.dataset.sig = sig;
    // 나타나는 효과는 뽑기마다 한 번만(당첨자 채팅이 올 때마다 다시 그려도 반복하지 않게).
    const animate = state.winnersShownSeq[snap.id] !== snap.drawSeq;
    state.winnersShownSeq[snap.id] = snap.drawSeq;
    // 카드를 누르면 닫을 수 있게 당첨자 번호를 붙인다.
    const indexed = snap.winners.map((winner, index) => ({ ...winner, index }));
    const open = indexed.filter((winner) => winner.card);
    // 닫은 당첨자 카드는 창 안에 닉네임만 남긴다(목록 '모두'·'당첨자만'). '참여자만'이면 남기지 않는다.
    const keepClosed = show === "winners" || show === "all";
    const kept = keepClosed ? indexed.filter((winner) => !winner.card) : [];
    if (kept.length) {
      // 창 안에 남긴 당첨자가 많으면(30명 넘게) 카드 대신 이름 칩으로(본문이 너무 길어져 전체가 작게 줄지 않게).
      const many = kept.length > KEPT_COMPACT_MIN;
      const keptList = winnerCards(kept, { chats: false, animate: false, reuse: cardReuseMap(stage), snap });
      keptList.classList.toggle("is-compact", many);
      stage.replaceChildren(keptList);
    }
    else if (show === "winners" && !snap.winners.length) stage.replaceChildren(el("p", "cr-obs-empty", "아직 당첨자가 없습니다"));
    else stage.replaceChildren();
    if (!open.length) {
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
    const cards = winnerCards(open, { chats: state.obsCardChats && open.length <= RAFFLE.SLOT_MAX, animate, closable: true, reuse: cardReuseMap(pop), snap });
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
    restoreChatLists(pop);
    markObsPopChanged(pop);
  }

  // ── 투표자·당첨자 채팅 목록(리모컨 카드·OBS 카드) ─────────────────────────────
  // 대화 OBS 카드와 같은 말풍선·점 세 개·'최신으로' 단추. 카드는 채팅이 올 때마다 새로 그려지므로, 스크롤 상태는 사람마다
  // (data-chats-key) 따로 기억한다: 맨 아래를 보던 중이면 새 채팅을 따라가고, 위로 올려 보는 동안은 그 자리 + 단추가 새 채팅을 미리 보인다.
  // ⚠ 카드를 다시 그릴지 '채팅 수'로만 보면, 사람마다 최근 10개(추첨 당첨자는 WINNER_CHAT_MAX)까지만 남기는 탓에 꽉 찬 뒤
  //   새 채팅이 와도 다시 그리지 않았다(읽어 주기는 읽는데 카드에는 안 보임) → 마지막 채팅 시각도 함께 본다(chatsSig).
  function chatsSig(chats) {
    const last = chats?.at?.(-1);
    return `${chats?.length || 0}.${last ? last.time : 0}`;
  }
  // tag: "ul"(리모컨, 줄 = li > time + span) | "div"(OBS, 줄 = .ct-msg > .ct-bubble). person: 읽는 줄 표시 키(ttsPersonChatKey).
  function personChatList(tag, cls, key, chats, person, name) {
    const list = el(tag, cls);
    list.dataset.chatsKey = key;
    const rows = chats.map((chat) => {
      if (tag === "ul") {
        const line = el("li");
        ttsLineKey(line, person, chat);
        const text = el("span");
        text.append(...chatNodes(chat.msg, chat.emojis));
        line.append(el("time", "", clockText(chat.time)), text);
        return line;
      }
      const row = el("div", "ct-msg");
      const bubble = talkBubble(chat, ttsPersonChatKey(person, chat));
      if (tts.current === bubble.dataset.ttsKey) bubble.classList.add("is-speaking");
      row.append(bubble);
      return row;
    });
    if (!rows.length) rows.push(tag === "ul" ? el("li", "is-empty", "아직 채팅이 없습니다") : talkTyping());
    const last = chats.at(-1);
    list.dataset.latestKey = last ? String(last.time) : "";
    list._latest = last
      ? { key: String(last.time), name, text: String(last.msg || "").replace(/\{:[^:{}\s]{1,40}:\}/g, " (이모티콘) ").replace(/\s+/g, " ").trim(), partner: null, chat: last }
      : null;
    list.append(...rows);
    if (chats.length) list.append(talkJump(list));
    return list;
  }
  const chatListState = new Map(); // data-chats-key → { stick, top, latestKey, jumpNew }
  function restoreChatLists(root) {
    const lists = [...root.querySelectorAll("[data-chats-key]")];
    for (const list of lists) {
      let saved = chatListState.get(list.dataset.chatsKey);
      if (!saved) {
        saved = { stick: true, top: 0, latestKey: "", jumpNew: null };
        chatListState.set(list.dataset.chatsKey, saved);
      }
      const latestKey = list.dataset.latestKey || "";
      if (saved.stick) {
        saved.jumpNew = null;
        list.dataset.stick = "1";
        list.scrollTop = list.scrollHeight;
      } else {
        if (saved.latestKey && latestKey && latestKey !== saved.latestKey) saved.jumpNew = list._latest;
        list.dataset.stick = "0";
        list.scrollTop = saved.top;
      }
      list._jumpNew = saved.jumpNew;
      saved.latestKey = latestKey;
      syncTalkJump(list);
    }
    while (chatListState.size > 300) chatListState.delete(chatListState.keys().next().value);
    // 배율 맞추기·그림(이모티콘·배지)이 늦게 그려져 높이가 바뀐 뒤에도 맨 아래를 지킨다(⚠ 처음에 어중간한 자리에서 시작했다).
    const stickAgain = () => {
      for (const list of lists) if (list.isConnected && list.dataset.stick !== "0") list.scrollTop = list.scrollHeight;
    };
    requestAnimationFrame(stickAgain);
    setTimeout(stickAgain, 300);
  }
  document.addEventListener("load", (event) => {
    if (event.target?.tagName !== "IMG") return;
    const list = event.target.closest?.("[data-chats-key]");
    if (list && list.dataset.stick !== "0") list.scrollTop = list.scrollHeight;
  }, true);

  // OBS 창 누르기: 조작 줄 · 대화 말풍선 다시 읽기 · 지난 탭 · 카드 닫기(닫기 단추·한 장일 때 바깥) · 닫은 당첨자 다시 띄우기.
  // (예전 카드를 누르면 '크게 보기'로 키우던 것은 뺐다 — 채팅은 카드 안에서 스크롤한다.)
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
        if (!ctl.disabled && ctl.getAttribute("aria-disabled") !== "true") await runObsControl(ctl.dataset.obsCtl);
        return;
      }
      // 카드 닉네임 옆 스피커: 이 사람 채팅 읽어 주기 켜고 끄기(이 창 안에서만 — 지금 투표·추첨은 바꾸지 않는다)
      const obsTts = event.target.closest?.("[data-obs-tts]");
      if (obsTts) {
        const [kind, person] = obsTts.dataset.obsTts.split("|");
        obsTtsToggle(kind, person);
        return;
      }
      // 대화 말풍선을 누르면 리모컨이 그 채팅을 다시 읽는다(읽기는 리모컨 창이 맡는다).
      const bubble = event.target.closest?.(".ct-bubble[data-tts-key]");
      if (bubble && obsTtsReader()) {
        ttsReplay(bubble.dataset.ttsKey);
        return;
      }
      if (bubble) {
        try {
          ttsChannel?.postMessage({ type: "control", tab: TAB_ID, action: "replay", key: bubble.dataset.ttsKey });
        } catch {}
        return;
      }
      // 지난 것 탭 닫기: 그 기록도 지운다(리모컨 '지난 목록'의 지우기와 같다).
      const tabClose = event.target.closest?.("[data-obs-tab-close]");
      if (tabClose) {
        accept(await send({ type: "chatPoll:cmd", cmd: "historyDelete", kind: tabClose.dataset.obsTabKind, id: tabClose.dataset.obsTabClose }));
        render();
        return;
      }
      // 지난 것 탭
      const tab = event.target.closest?.("[data-obs-tab]");
      if (tab) {
        accept(await send({ type: "chatPoll:cmd", cmd: "obsShowHistory", kind: tab.dataset.obsTabKind, id: tab.dataset.obsTab }));
        render();
        return;
      }
      // 지난 것을 보이는 중에는 지금 투표·추첨을 바꾸는 명령은 보내지 않는다.
      if (obsViewingHistory() && event.target.closest?.(".cp-obs-voters > span[data-vid], [data-close-all-cards], [data-close-all-spots], [data-close-spot], [data-close-card], .cr-obs-winner[data-index], .cr-obs-entrant-list > span[data-won]")) return;
      // 당첨자 카드 모두 닫기
      if (event.target.closest?.("[data-close-all-cards]")) {
        $("cpObs").querySelector(".cr-obs-pop:not(.is-poll)")?.remove();
        $("cpObs").querySelector(".cr-obs-stage")?.removeAttribute("data-sig");
        accept(await send({ type: "chatPoll:cmd", cmd: "raffleCard", index: -1, open: false }));
        render();
        return;
      }
      // 투표자 채팅 카드 모두 닫기
      if (event.target.closest?.("[data-close-all-spots]")) {
        $("cpObs").querySelector(".cr-obs-pop.is-poll")?.remove();
        accept(await send({ type: "chatPoll:cmd", cmd: "pollSpotlightClear" }));
        render();
        return;
      }
      // 투표 채팅 카드가 한 장뿐이면 카드 바깥을 누르면 닫는다(그 사람만 채팅 보기에서 뺀다).
      const pollPop = event.target.closest?.(".cr-obs-pop.is-poll");
      if (pollPop && !event.target.closest(".cr-obs-winner, .cr-obs-close-all")) {
        const cards = pollPop.querySelectorAll(".cp-obs-spot[data-vid]");
        if (cards.length === 1) {
          accept(await send({ type: "chatPoll:cmd", cmd: "pollSpotlightRemove", vid: Number(cards[0].dataset.vid) }));
          render();
        }
        return;
      }
      // 당첨자 카드가 한 장뿐이면 카드 바깥을 누르면 그 카드를 내린다(투표 채팅 카드와 같이).
      const rafflePop = event.target.closest?.(".cr-obs-pop:not(.is-poll)");
      if (rafflePop && !event.target.closest(".cr-obs-winner, .cr-obs-close-all")) {
        const cards = rafflePop.querySelectorAll(".cr-obs-winner[data-index]");
        if (cards.length === 1) {
          $("cpObs").querySelector(".cr-obs-stage")?.removeAttribute("data-sig");
          accept(await send({ type: "chatPoll:cmd", cmd: "raffleCard", index: Number(cards[0].dataset.index), open: false }));
          render();
        }
        return;
      }
      // 투표: 닉네임 칩 → 그 사람 채팅 카드 켜고 끄기, 카드 닫기 단추 → 닫기(카드 자체를 눌러도 아무것도 하지 않는다).
      const voterChip = event.target.closest?.(".cp-obs-voters > span[data-vid]");
      if (voterChip) {
        accept(await send({ type: "chatPoll:cmd", cmd: "pollSpotlight", vid: Number(voterChip.dataset.vid) }));
        render();
        return;
      }
      const spotClose = event.target.closest?.("[data-close-spot]");
      if (spotClose) {
        accept(await send({ type: "chatPoll:cmd", cmd: "pollSpotlightRemove", vid: Number(spotClose.dataset.closeSpot) }));
        render();
        return;
      }
      // 당첨자: 닫기 단추 → 그 카드를 내린다. 창 안에 남은 닫은 당첨자(닉네임 카드)·참여자 목록의 당첨자 칩 → 카드를 다시 띄운다.
      const closeButton = event.target.closest?.("[data-close-card]");
      if (closeButton) {
        const index = Number(closeButton.dataset.closeCard);
        $("cpObs").querySelector(".cr-obs-stage")?.removeAttribute("data-sig");
        if (state.raffle?.winners?.[index]?.card) accept(await send({ type: "chatPoll:cmd", cmd: "raffleCard", index, open: false }));
        render();
        return;
      }
      const kept = event.target.closest?.(".cr-obs-stage .cr-obs-winner[data-index]");
      const wonChip = event.target.closest?.(".cr-obs-entrant-list > span[data-won]");
      if (kept || wonChip) {
        const index = kept ? Number(kept.dataset.index) : Number(wonChip.dataset.won) - 1;
        if (state.raffle?.winners?.[index] && !state.raffle.winners[index].card) {
          $("cpObs").querySelector(".cr-obs-stage")?.removeAttribute("data-sig");
          accept(await send({ type: "chatPoll:cmd", cmd: "raffleCard", index, open: true }));
          render();
        }
      }
    });
  }

  // OBS 투표 창: 고른 투표자 채팅 카드(팝오버). 결과를 가리면 항목은 숨긴다. 채팅은 카드 안에서 일정 높이까지만 보이고
  // 넘치면 스크롤한다(최근 채팅이 아래). 닫기 단추를 누르면 닫는다(그 사람만 채팅 보기에서 뺀다).
  function renderPollSpotlight(snap) {
    const people = snap.spotlight || [];
    let pop = $("cpObs").querySelector(".cr-obs-pop.is-poll");
    if (!people.length) {
      pop?.remove();
      return;
    }
    const shown = people;
    const sig = `poll#${state.obsTransparent}#${state.obsHide}#${obsViewingHistory()}#${winnerColumns(shown.length)}#${shown.map((p) => `${p.vid}:${p.option}:${chatsSig(p.chats)}`).join("|")}`;
    if (pop && pop.dataset.sig === sig) return;
    if (!pop) {
      pop = el("div", "cr-obs-pop is-poll");
      $("cpObs").append(pop);
    }
    pop.dataset.sig = sig;
    const list = el("div", `cr-obs-winners${shown.length === 1 ? " is-single" : ""}`);
    list.style.setProperty("--cols", String(winnerColumns(shown.length)));
    for (const person of shown) {
      const item = el("div", "cr-obs-winner cp-obs-spot");
      item.dataset.vid = String(person.vid);
      const option = person.option >= 0 ? snap.options[person.option] : null;
      if (option && !state.obsHide) {
        const label = el("em", "", `${optionKey(snap, option, person.option)} ${option.label}`);
        label.style.color = ENGINE.optionColor(person.option, state.obsBg === "chroma");
        item.append(label);
      }
      const name = voterNode("div", person, { allowReal: state.obsTransparent });
      name.classList.add("cr-obs-winner-name");
      const who = ttsPollPerson(snap, person.vid);
      // 닉네임 옆: 이 사람 채팅 읽어 주기 켜고 끄기(기본 켬)
      if (!obsViewingHistory()) name.append(obsTtsButton("poll", who));
      item.append(name);
      // 채팅: 대화 OBS 카드와 같은 말풍선(없으면 점 세 개), 일정 높이까지만 보이고 스크롤(restoreChatLists).
      item.append(personChatList("div", `cr-obs-chats${shown.length > 2 ? " is-short" : ""}`, `obs|${who}`, person.chats, who, obsName(person)));
      // 카드마다 닫기 단추(여러 장일 때도 바로 닫는다).
      const close = el("button", "cr-obs-close is-small");
      close.type = "button";
      close.innerHTML = X_ICON;
      close.dataset.closeSpot = String(person.vid);
      close.setAttribute("aria-label", "채팅 카드 닫기");
      item.append(close);
      list.append(item);
    }
    // 두 장 이상이면 한꺼번에 닫는 '모두 닫기'(추첨 당첨자 카드와 같은 자리: 카드 묶음 위 오른쪽).
    if (shown.length >= 2) {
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
    restoreChatLists(pop);
    markObsPopChanged(pop);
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
    button.dataset.tip = `${label} (눌러서 바꾸기)`;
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
  // 처음(펼침을 정한 적 없을 때) 펼쳐 둘 묶음: 읽어 주기 '읽기 설정'(AI 목소리가 있다는 것을 처음부터 보이게).
  const FOLD_DEFAULT_OPEN = new Set(["ttsSettings"]);
  const isFoldOpen = (key) => (Object.hasOwn(foldOpen, key) ? foldOpen[key] === true : FOLD_DEFAULT_OPEN.has(key));
  function syncFolds() {
    for (const fold of document.querySelectorAll("[data-fold]")) {
      const open = isFoldOpen(fold.dataset.fold);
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
      foldOpen[key] = !isFoldOpen(key);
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
  function raffleOptionChips(filters = {}, autoRedrawSec = 0, seqMode = "off") {
    const chips = [];
    if (filters.streamer) chips.push("스트리머 포함");
    if (filters.managers === false) chips.push("매니저 제외");
    if (filters.bots === false) chips.push("채팅봇 제외");
    if (filters.subscribersOnly) chips.push(subMonthText(filters));
    if (filters.excludeDrawn === false) chips.push("뽑힌 사람도 다시");
    if (filters.excludePrevious) chips.push("이전 당첨자 제외");
    if (autoRedrawSec > 0) chips.push(`채팅 없으면 ${secondsText(autoRedrawSec)} 뒤 다시 뽑기`);
    if (autoRedrawSec > 0 && seqMode === "auto") chips.push("한 명씩(자동)");
    if (autoRedrawSec > 0 && seqMode === "manual") chips.push("한 명씩(직접)");
    return chips.length ? chips : ["기본"];
  }

  // 접힌 묶음 요약 칩: 추첨 옵션. (OBS 결과 창 설정은 머리줄 팝오버로 옮겨 요약을 두지 않는다.)
  function renderFoldSummaries() {
    if (state.raffle) setSummary($("crOptionsSummary"), raffleOptionChips(state.raffle.filters, state.raffle.autoRedrawSec || 0, state.raffle.seq?.mode));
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
    }
    syncKindTabDots();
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
    const talkTab = tab === "talk";
    $("ctPick").hidden = !talkTab || !usable;
    $("ctTalkSection").hidden = !talkTab || !usable || !state.talk?.partners.length;
    $("ctRecentSection").hidden = !talkTab || !usable;
    if (talkTab && usable) renderTalk();
    // 직접 읽기는 치지직 탭 연결과 상관없이 쓴다(이 창에서 소리를 만든다).
    const speakTab = tab === "speak";
    $("csSpeak").hidden = !speakTab;
    $("csPhrasesSection").hidden = !speakTab;
    document.querySelector(".cp-columns")?.classList.toggle("is-speak", speakTab);
    placeSpeakTtsFields(speakTab);
    if (speakTab) renderSpeak();
    // 항목 룰렛: 돌림판·결과 기록은 왼쪽 열, 항목 표는 오른쪽 열 맨 위(그 아래 OBS 결과 창). 항목은 연결과 상관없이 고친다.
    const wheelTab = tab === "wheel";
    $("cwWheel").hidden = !wheelTab;
    $("cwHistorySection").hidden = !wheelTab;
    $("cwItemsSection").hidden = !wheelTab;
    $("cwDonationSection").hidden = !wheelTab || !WHEEL_DONATION_ENABLED;
    if (!wheelTab) {
      $("cwDonationLogSection").hidden = true;
      $("cwArchiveSection").hidden = true;
      document.querySelector(".cp-columns")?.classList.remove("is-wheel3", "is-wheel-pre", "is-log-folded", "is-donation-folded");
      placeWheelColumns();
    }
    if (wheelTab) renderWheel();
    const ladderTab = tab === "ladder";
    $("clGame").hidden = !ladderTab;
    $("clInputs").hidden = !ladderTab;
    if (ladderTab) renderLadder();
    else clearLadderNotice();
    const timerTab = tab === "timer";
    $("ckMain").hidden = !timerTab;
    $("ckLookSection").hidden = !timerTab;
    if (timerTab) renderTimerControl();
    else $("ckLapSection").hidden = true;
    // 진행·결과 화면이면 넓은 창에서 세 열(결과 | 투표자·당첨자 | 설정).
    // 만들기 화면은 만들기만 가운데에(머리줄 결과 가리기·보기 설정·OBS 결과 창·지난 기록은 숨긴다 — 옵션 질문에서 정한다).
    document.querySelector(".cp-columns")?.classList.toggle("is-result", !$("cpResult").hidden || !$("crResult").hidden || !$("ctPick").hidden);
    placeFeatured();
    $("cpControl").classList.toggle("is-create", !$("cpForm").hidden || !$("crForm").hidden);
    scheduleControlMinWidth();
    $("cpOpenObsOnStart").checked = state.draft.obsOnStart !== false;
    for (const button of document.querySelectorAll("[data-obs-layout]")) {
      button.setAttribute("aria-pressed", String(button.dataset.obsLayout === state.obsLayout));
    }
    for (const button of document.querySelectorAll("[data-obs-bg]")) {
      button.setAttribute("aria-pressed", String(button.dataset.obsBg === (state.obsBgSetting || state.obsBg)));
    }
    const hideOf = { control: state.hideControl, obs: state.obsHide };
    for (const button of document.querySelectorAll("[data-hide-target]")) {
      button.setAttribute("aria-pressed", String(hideOf[button.dataset.hideTarget] === true));
    }
    renderHistory();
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
    for (const button of document.querySelectorAll("[data-talk-layout]")) {
      button.setAttribute("aria-pressed", String(button.dataset.talkLayout === state.talkLayout));
    }
    $("cpOpenObs").setAttribute("aria-label", state.tab === "timer" ? "타이머 OBS 창 열기" : state.tab === "talk" ? "대화 OBS 창 열기" : state.tab === "raffle" ? "추첨 OBS 창 열기" : "투표 OBS 창 열기");
    // 그 탭에서만 쓰는 설정(투표: 결과 가리기·OBS 모양·항목별 투표자 / 추첨: 추첨 연출).
    for (const field of document.querySelectorAll("[data-kind-only]")) field.hidden = field.dataset.kindOnly !== state.tab;
    // data-kind-not 은 빈칸으로 여럿을 적을 수 있다("talk speak").
    for (const field of document.querySelectorAll("[data-kind-not]")) field.hidden = field.dataset.kindNot.split(" ").includes(state.tab);
    renderObsScaleSelect();
    // 머리 제목·창 제목도 탭을 따른다(대화 탭인데 '투표·추첨'으로 보였다).
    const headTitle = state.tab === "talk" ? "채팅 대화" : state.tab === "speak" ? "TTS 말하기" : state.tab === "wheel" ? "돌림판 룰렛" : state.tab === "ladder" ? "사다리 타기" : state.tab === "timer" ? "타이머" : "채팅 투표·추첨";
    setText(document.querySelector(".cp-header h1"), headTitle);
    if (VIEW !== "obs") {
      const pageTitle = `치즈 플래터 - ${headTitle} 리모컨`;
      if (document.title !== pageTitle) document.title = pageTitle;
    }
    renderTts();
    scheduleControlFit();
  }

  // ── 지난 투표·추첨(조작 창) ─────────────────────────────────────────────
  function renderHistory() {
    // 투표·추첨 탭에서만 보인다(대화·직접 읽기와는 상관없는 기록).
    if (state.tab === "talk" || state.tab === "speak" || state.tab === "wheel" || state.tab === "timer") {
      $("cpHistorySection").hidden = true;
      return;
    }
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
        const sub = el("small");
        setParts(sub, [clockText(item.at), item.summary]);
        text.append(el("strong", "", item.title), sub);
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
    return Math.ceil((state.tab === "ladder" ? Math.max(...kids.map((kid) => kid.getBoundingClientRect().width), 0) : width) + 32 + 8);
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

  // ── OBS 창 최소 너비 ────────────────────────────────────────────────────
  // 창을 끝까지 좁히면(브라우저 최소 너비) 카드·결과가 눌려 글자가 꺾이고 조작 줄 묶음이 창 밖으로 나가 제대로 보이지 않았다.
  // 종류마다 내용이 보이는 너비(100% 기준)를 정하고 내용 크기만큼 줄여 쓴다(50%면 절반, 240px 아래로는 내리지 않음).
  // 조작 줄이 있으면 가장 넓은 묶음 하나가 들어가는 너비도 지킨다. 그보다 좁아지면 창을 그 너비로 되돌린다(팝업 창일 때만).
  const OBS_MIN_WIDTH = { poll: 360, raffle: 360, talk: 320, wheel: 360, ladder: 400, timer: 280 };
  const OBS_MIN_WIDTH_PART = 240; // 따로 띄운 목록·결과 창(룰렛 항목·결과, 사다리 결과, 추첨 당첨자·참여자 목록)
  function obsMinWidth() {
    if (VIEW !== "obs") return 0;
    const part = OBS_LIST_FIXED || OBS_LADDER_PART || (OBS_WHEEL_PART && OBS_WHEEL_PART !== "wheel");
    const base = part ? OBS_MIN_WIDTH_PART : OBS_MIN_WIDTH[obsKindNow()] || 360;
    let need = Math.max(OBS_MIN_WIDTH_PART, Math.round((base * Math.min(100, state.obsScale)) / 100));
    const bar = $("cpObsControls");
    if (bar && !bar.hidden) {
      const pad = parseFloat(getComputedStyle(bar).paddingLeft) + parseFloat(getComputedStyle(bar).paddingRight);
      const widest = Math.max(0, ...[...bar.querySelectorAll(".cp-obs-ctl-group")].map((group) => group.scrollWidth));
      need = Math.max(need, Math.ceil(widest + pad + 4));
    }
    return need;
  }
  let obsMinTimer = 0;
  async function keepObsMinWidth() {
    const need = obsMinWidth();
    if (!need || window.innerWidth >= need || obsScaleResize.busy) return;
    try {
      const win = await chrome.windows.getCurrent();
      if (!win || win.type !== "popup" || win.state !== "normal") return;
      await chrome.windows.update(win.id, keepOnScreen(win, { width: window.outerWidth + (need - window.innerWidth) }));
    } catch {}
  }
  if (VIEW === "obs") {
    window.addEventListener("resize", () => {
      clearTimeout(obsMinTimer);
      obsMinTimer = setTimeout(() => void keepObsMinWidth(), 250);
    });
  }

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

  // 말풍선 글: 줄 머리의 '이름:'(예: '- 넓이:', '자동:')은 색을 바꿔 굵게, '…' 로 감싼 단추·설정 이름은 굵게.
  // 글은 data-help 그대로 글자 노드로만 넣는다(HTML 로 해석하지 않는다).
  const HELP_LABEL = /^(\s*-\s*)?([^:\n'()]{1,22}?):(?=\s)/;
  const HELP_QUOTE = /'[^'\n]{1,30}'/g;
  function fillHelp(text, plain = false) {
    if (plain) {
      tooltip.textContent = text;
      return;
    }
    const nodes = [];
    const pushQuoted = (part) => {
      let at = 0;
      for (const match of part.matchAll(HELP_QUOTE)) {
        if (match.index > at) nodes.push(document.createTextNode(part.slice(at, match.index)));
        nodes.push(el("b", "cp-tip-name", match[0]));
        at = match.index + match[0].length;
      }
      if (at < part.length) nodes.push(document.createTextNode(part.slice(at)));
    };
    text.split("\n").forEach((line, index) => {
      if (index) nodes.push(document.createTextNode("\n"));
      const label = line.match(HELP_LABEL);
      if (label) {
        if (label[1]) nodes.push(document.createTextNode(label[1]));
        nodes.push(el("b", "cp-tip-key", `${label[2]}:`));
        line = line.slice(label[0].length);
      }
      pushQuoted(line);
    });
    tooltip.replaceChildren(...nodes);
  }

  // point: 마우스 자리(돌림판 칸처럼 넓은 것은 칸 아래가 아니라 마우스 오른쪽 아래에 — data-help-pointer).
  function showHelp(button, point = null) {
    if (tooltipFor && tooltipFor !== button) tooltipFor.removeAttribute("aria-expanded");
    tooltipFor = button;
    fillHelp(button.dataset.help || "", button.classList?.contains("cp-roulette-slice"));
    tooltip.hidden = false;
    button.setAttribute("aria-describedby", "cpTooltip");
    // 돌림판 칸이면 칸 색 점과 배경에 맞춘 말풍선 색(is-slice)
    const slice = button.classList?.contains("cp-roulette-slice");
    tooltip.classList.toggle("is-slice", Boolean(slice));
    if (slice) tooltip.style.setProperty("--slice-color", getComputedStyle(button).fill);
    if (point) {
      placeHelpAt(point);
      return;
    }
    const r = button.getBoundingClientRect();
    const t = tooltip.getBoundingClientRect();
    // 오른쪽 끝은 세로 스크롤바를 뺀 폭으로 잰다(⚠ innerWidth 는 스크롤바를 포함해, 오른쪽 끝 단추의 말풍선이 스크롤바에 가려 잘렸다).
    const left = Math.min(Math.max(8, r.left + r.width / 2 - t.width / 2), Math.max(8, helpViewWidth() - t.width - 8));
    let top = r.bottom + 6;
    if (top + t.height > window.innerHeight - 8) top = Math.max(8, r.top - 6 - t.height);
    tooltip.style.left = `${Math.round(left)}px`;
    tooltip.style.top = `${Math.round(top)}px`;
  }

  function helpViewWidth() {
    return document.documentElement.clientWidth || window.innerWidth;
  }

  function placeHelpAt(point) {
    const t = tooltip.getBoundingClientRect();
    let left = point.x + 14;
    if (left + t.width > helpViewWidth() - 8) left = Math.max(8, point.x - 14 - t.width);
    let top = point.y + 18;
    if (top + t.height > window.innerHeight - 8) top = Math.max(8, point.y - 12 - t.height);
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
      showHelp(button, button.hasAttribute("data-help-pointer") ? { x: event.clientX, y: event.clientY } : null);
    }
  });
  // 마우스를 따라가는 말풍선(돌림판 칸)
  document.addEventListener("mousemove", (event) => {
    if (!tooltipFor || tooltip.hidden || !tooltipFor.hasAttribute("data-help-pointer")) return;
    if (event.target.closest?.("[data-help]") !== tooltipFor) return;
    placeHelpAt({ x: event.clientX, y: event.clientY });
  });
  document.addEventListener("mouseout", (event) => {
    const button = event.target.closest?.("[data-help]");
    if (!button || button !== tooltipFor || tooltipPinned) return;
    if (button.contains(event.relatedTarget)) return;
    if (document.activeElement === button && button.matches(":focus-visible")) return;
    hideHelp();
  });
  // 포커스로 띄우는 것은 키보드로 옮겨 온 때(:focus-visible)만. 마우스로 누른 단추는 mouseover 가 띄운다.
  // ⚠ 'OBS 창 열기'처럼 새 창을 여는 단추는 포커스가 남아, 리모컨 창으로 돌아오면 그 단추에 focusin 이 다시 와서
  //   마우스가 딴 데 있어도 말풍선이 떠 있었다(mouseout 도 오지 않는다).
  document.addEventListener("focusin", (event) => {
    if (event.target.dataset?.help && event.target.matches(":focus-visible")) showHelp(event.target);
  });
  // 다른 창으로 가면 내린다(창 밖으로 나간 마우스는 mouseout 을 남기지 않는다).
  window.addEventListener("blur", () => { if (!tooltip.hidden) hideHelp(); });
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
    "[data-raffle-reveal]", "[data-card-chats]", "[data-raffle-list]",
  ].map((sel) => `.cp-obs-settings ${sel}`).join(", ");

  const OPV_CAPTIONS = {
    obsVoters: { off: "항목별 투표율·표 수만 보여요", recent: "항목마다 최근에 투표한 6명이 바뀌어 가며 보여요", all: "항목마다 투표한 사람을 모두 보여요" },
    obsRunner: { cat: "남은 시간 진행 바 끝에서 고양이가 달려요", dog: "남은 시간 진행 바 끝에서 강아지가 달려요", off: "진행 바만 차올라요" },
    obsList: { shrink: "사람이 늘면 창에 다 들어가게 전체가 작아져요", scroll: "크기는 그대로, 목록 안에서 새 사람 쪽으로 넘어가요" },
    obsControls: { on: "창 맨 아래에 조작 단추 줄이 있어요(방송 프로그램에서 잘라 낼 수 있어요)", off: "조작 단추 줄 없이 결과만 보여요" },
    raffleReveal: { slot: "슬롯이 돌다 한 명씩 멈춰요", instant: "슬롯 없이 당첨자 카드가 한 번에 떠요" },
    cardChats: { on: "당첨 카드 아래에 당첨자 채팅이 올라와요", off: "당첨 카드에 닉네임만 보여요" },
    // 만들기 '한 명씩' 질문에만 쓴다(리모컨 OBS 설정에는 없다).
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
    if (field === "raffleReveal") {
      if (value === "slot") {
        const reel = (n) => opvNode("div", `opv-slot is-${n}`, [opvNode("div", "opv-reel", opvChips(7, "is-name"))]);
        screen.append(opvCard([opvNode("div", "opv-slots", [reel(1), reel(2)])]));
      } else {
        screen.append(opvCard([opvNode("div", "opv-pops", [opvNode("div", "opv-win", [el("i", "opv-win-name")]), opvNode("div", "opv-win", [el("i", "opv-win-name")])]), opvNode("div", "opv-confetti", opvChips(8, "is-dot"))]));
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
      // 문서에서 떼어 둔 요소는 스크롤 자리를 잃는다 → 대화 채팅 목록은 다시 맨 아래(최신)로.
      // ⚠ 대화방 → 사람별 칸 → 대화방 → 사람별 칸으로 오가면 칸이 위쪽(지난 채팅)에 멈춰 있었다(실측 134px·28px 위).
      for (const list of card.querySelectorAll(".ct-obs-scroll")) {
        list.dataset.stick = "1";
        list.scrollTop = list.scrollHeight;
      }
      return;
    }
    build();
  }

  // OBS 창(투표·추첨) 위쪽 탭 줄: 브라우저 탭처럼 아래 카드와 이어진 탭(지금 것 + 지난 투표·추첨 제목). 누르면 그것을 OBS 에
  // 띄운다(조작 창 목록과 같은 명령). 늘 보인다 — 지금 것이 없으면 '지금 · 대기 중' 탭 하나. 오른쪽 끝에는 배경·창 닫기 단추를
  // 늘 보이게 둔다(renderObsCornerButtons 가 이 줄로 옮긴다). 지난 탭은 X 로 닫고, 닫으면 그 기록도 지운다
  // (리모컨 '지난 투표·추첨' 목록의 지우기와 같다 — X 에 올리면 말풍선으로 알린다).
  // ⚠ 예전에는 지난 것이 있을 때만 알약 모양 탭을 카드 위에 띄웠고, 배경·닫기 단추는 마우스를 올린 동안만 창 오른쪽 위에 떴다.
  function renderObsTabs(kind) {
    let bar = $("cpObsTabs");
    const items = state.history[kind] || [];
    if (!bar) {
      bar = el("div", "cp-obs-tabs");
      bar.id = "cpObsTabs";
      const list = el("div", "cp-obs-tab-list");
      list.setAttribute("role", "tablist");
      bar.append(list, el("div", "cp-obs-tab-tools"));
      $("cpObsCard").before(bar);
      setObsMainZoom($("cpObs").style.zoom || 1);
    }
    bar.hidden = false;
    document.body.classList.add("has-obs-tabs");
    const popouts = bar.querySelector(".cr-obs-popouts");
    if (popouts && kind !== "raffle") popouts.hidden = true;
    const current = kind === "raffle" ? state.raffle : state.snapshot;
    const shownId = state.obsShow[kind]?.id || "";
    const now = current ? { id: "", title: current.title, now: true } : { id: "", title: "대기 중", now: true, idle: true };
    const tabs = [now, ...items.map((item) => ({ id: item.id, title: item.title }))];
    const sig = `${kind}#${shownId}#${tabs.map((tab) => `${tab.id}:${tab.title}`).join("|")}`;
    if (bar.dataset.sig === sig) return;
    bar.dataset.sig = sig;
    bar.querySelector(".cp-obs-tab-list").replaceChildren(
      ...tabs.map((tab) => {
        const wrap = el("div", "cp-obs-tab-wrap");
        const button = el("button", "cp-obs-tab");
        button.type = "button";
        button.setAttribute("role", "tab");
        button.dataset.obsTab = tab.id;
        button.dataset.obsTabKind = kind;
        // ⚠ Boolean 으로: 지난 탭은 tab.now 가 없어 undefined 가 되면, aria-selected="undefined" 가 되고
        //   classList.toggle("is-active", undefined) 는 강제값 없는 토글이라 클래스를 붙였다 → 고르지 않은 지난 탭이 '골라진' 모양
        //   (밝은 카드에서 흰 알약 위 흰 X 로 보이지 않았다).
        const active = tab.id === shownId || (!shownId && Boolean(tab.now));
        button.setAttribute("aria-selected", String(active));
        wrap.classList.toggle("is-active", active);
        wrap.classList.toggle("is-idle", Boolean(tab.idle));
        if (tab.now) button.append(el("em", "", "지금"));
        button.append(el("span", "", tab.title));
        wrap.append(button);
        if (!tab.now) {
          wrap.classList.add("has-close");
          const close = el("button", "cp-obs-tab-close");
          close.type = "button";
          close.dataset.obsTabClose = tab.id;
          close.dataset.obsTabKind = kind;
          close.setAttribute("aria-label", `${tab.title} 탭 닫기(기록도 지움)`);
          close.dataset.help = `탭 닫기\n이 지난 ${kind === "raffle" ? "추첨" : "투표"} 기록도 함께 지워집니다(리모컨 '지난 ${kind === "raffle" ? "추첨" : "투표"}' 목록에서도 사라짐).`;
          close.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
          wrap.append(close);
        }
        return wrap;
      }),
    );
  }

  // 리모컨 위쪽 종류 탭: 진행 중인 것이 있으면 빨간 점(투표 진행 · 추첨 모집 · 룰렛 돌림 또는 후원 모집).
  // ⚠ 예전에는 투표가 아닌 탭 모두에 추첨 모집 중 점을 찍어 대화·직접 읽기 탭에도 점이 보였다.
  // ⚠ 룰렛은 도는 동안만 찍어 후원 모집 중에는 점이 없었다. 모집이 시간으로 끝나면 1초 타이머(tickWheelTimers)가 다시 맞춘다.
  function syncKindTabDots() {
    for (const button of document.querySelectorAll("[data-kind-tab]")) {
      const kind = button.dataset.kindTab;
      const live = kind === "poll" ? Boolean(state.snapshot && isRunning(state.snapshot))
        : kind === "raffle" ? Boolean(state.raffle && isCollecting(state.raffle))
          : kind === "wheel" ? Boolean(state.wheel && (WHEEL.isSpinning(state.wheel) || wheelRecruiting()))
            : kind === "talk" ? Boolean(state.talk?.partners?.length) // 대화: 상대가 있는 동안(대화 끝내기 전)
              : kind === "timer" ? Boolean(state.timer?.running && state.timer.mode !== "clock") : false;
      button.classList.toggle("is-live", live);
    }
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
    document.body.dataset.raffleShow = raffleShowNow();
    const zoom = String(obsZoom());
    setObsMainZoom(zoom);
    scheduleObsFit();
    const card = $("cpObsCard");
    if (OBS_KIND === "talk") {
      renderObsTalk(card);
      return;
    }
    if (OBS_KIND === "ladder") {
      renderObsLadder(card);
      return;
    }
    if (OBS_KIND === "timer") {
      renderObsTimer(card);
      return;
    }
    if (OBS_KIND === "wheel") {
      renderObsWheel(card);
      return;
    }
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
    if (OBS_KIND === "ladder") return;
    try {
      const win = await chrome.windows.getCurrent();
      if (!win || win.type !== "popup" || win.state !== "normal") return;
      // 자동 축소 전 크기(고른 크기)로 잰다 — 줄인 채로 재면 창이 작게 맞춰진다.
      // 카드 높이 + 위아래 여백(16px 두 번)으로 잰다. ⚠ .cp-obs 는 min-height 100vh 라 그 높이로 재면 창이 줄지 않는다
      //   ('크게'에서 '작게'로 바꿔도 높이가 그대로였다).
      const main = $("cpObs");
      const base = state.obsScale / 100;
      setObsMainZoom(base);
      let content = Math.ceil($("cpObsCard").getBoundingClientRect().height + 32 * base);
      // 대화 창: 채팅 목록이 창 높이를 채우는 모양이라 처음에는 넉넉한 높이로 연다.
      if (OBS_KIND === "talk") content = Math.max(content, Math.round(520 * base));
      setObsMainZoom(obsZoom());
      const frame = Math.max(0, window.outerHeight - window.innerHeight);
      const height = Math.max(160, Math.min(Math.round(screen.availHeight * 0.9), content + frame + obsControlsHeight()));
      if (Math.abs(height - window.outerHeight) > 4) await chrome.windows.update(win.id, { height });
    } catch {}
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
    // 타이머는 카드가 창 너비를 다 쓸 만큼만 창을 늘린다(fitObsTimerWindow).
    else if (OBS_KIND === "timer") void fitObsTimerWindow();
    else if (OBS_KIND !== "ladder") void fitObsWindowHeight();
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

  // 추첨 당첨자 카드를 띄울 수 있는 OBS 창이 있는지(참여자만 따로 띄운 창은 카드를 띄우지 않는다).
  async function raffleCardWindowOpen() {
    const base = obsBaseUrl();
    const urls = [base, `${base}&kind=raffle`, `${base}&kind=raffle&list=winners`];
    const tabs = await chrome.tabs.query({ url: chrome.runtime.getURL("chatPoll.html*") }).catch(() => []);
    return tabs.some((tab) => urls.includes(tab.url));
  }

  async function kindObsWindowOpen(kind) {
    const url = `${obsBaseUrl()}&kind=${kind}`;
    const tabs = await chrome.tabs.query({ url: chrome.runtime.getURL("chatPoll.html*") }).catch(() => []);
    return tabs.some((tab) => tab.url === url);
  }

  let closeFinishedKind = "";

  async function requestCloseWindow() {
    const finished = finishedKind();
    // 둘 다 진행 중이면 그냥 닫는다(투표·모집은 치지직 탭에서 계속된다).
    if (finished === "busy") {
      window.close();
      return;
    }
    const obsOpen = finished ? await kindObsWindowOpen(finished) : await obsWindowOpen();
    if (!state.connected || !obsOpen) {
      window.close();
      return;
    }
    closeFinishedKind = finished;
    if (state.closeMode === "close") {
      await finishCloseWindow("all");
      return;
    }
    const what = "OBS 결과 창을";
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
    if (VIEW !== "obs") return ["raffle", "talk", "wheel", "ladder", "timer"].includes(state.tab) ? state.tab : "poll";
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
    // state.obsBg 는 실제로 그리는 배경(dark|light|chroma), obsBgSetting 은 고른 값(auto 포함).
    state.obsBgSetting = opts.bg;
    state.obsBg = opts.bg === "auto" ? (state.chzzkTheme === "dark" ? "dark" : "light") : opts.bg;
    state.obsScale = opts.scale;
    state.obsSize = opts.size;
    state.obsCustom = opts.custom;
    // 투명 닉네임은 조작 창·OBS 창 모두 늘 실제 닉네임('투명' 표시와 함께) — 2026-12-03 사용자 결정, 옵션 없음.
    state.obsTransparent = true;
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
      obsSendFocus();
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
  // 리모컨 창 크기·자리 기억: 다음에 열 때 이 크기·자리로 연다(background.js). 창 옮기기에는 알림이 없어
  // 2초마다 자리를 보고, 바뀌었을 때만 적는다. 보이지 않을 때(최소화)는 적지 않는다(자리 값이 화면 밖으로 나온다).
  const CONTROL_BOUNDS_KEY = "cheeseChatPollControlBounds";
  function watchControlBounds() {
    const read = () => ({ left: window.screenX, top: window.screenY, width: window.outerWidth, height: window.outerHeight });
    let last = JSON.stringify(read());
    let timer = 0;
    const save = () => {
      if (document.visibilityState !== "visible") return;
      const bounds = read();
      if (!(bounds.width >= 480 && bounds.height >= 360)) return;
      const key = JSON.stringify(bounds);
      if (key === last) return;
      last = key;
      void chrome.storage.local.set({ [CONTROL_BOUNDS_KEY]: bounds }).catch(() => {});
    };
    window.addEventListener("resize", () => {
      clearTimeout(timer);
      timer = setTimeout(save, 400);
    });
    setInterval(save, 2000);
  }

  async function openObs(kind, list = "", part = "") {
    const fixed = kind === "raffle" && (list === "winners" || list === "entrants") ? `&list=${list}` : kind === "wheel" && ["wheel", "items", "results"].includes(part) ? `&part=${part}` : kind === "ladder" && part === "results" ? "&part=results" : "";
    const url = `${obsBaseUrl()}&kind=${["raffle", "talk", "wheel", "ladder", "timer"].includes(kind) ? kind : "poll"}${fixed}`;
    const tabs = await chrome.tabs.query({ url: chrome.runtime.getURL("chatPoll.html*") }).catch(() => []);
    const open = tabs.find((tab) => tab.url === url);
    if (open) {
      await chrome.windows.update(open.windowId, { focused: true }).catch(() => {});
      return;
    }
    // 나눠 띄운 룰렛 창은 그 내용에 맞는 크기로(높이는 처음 그릴 때 내용에 맞춘다). 투표·룰렛 창은 720px, 추첨 창은 840px
    // 너비로 연다(⚠ 예전 600px 은 탭 줄·카드가 비좁았고, 추첨은 참여 줄·당첨자 카드·참여자 명단이 한 화면이라 720px 도 좁았다).
    // 추첨 목록만 따로 띄운 창은 600px 그대로.
    const size = { wheel: { width: 480, height: 540 }, items: { width: 320, height: 460 }, results: { width: 320, height: 360 } }[kind === "wheel" ? part : ""] || (kind === "timer" ? { width: 520, height: 300 } : kind === "ladder" ? part === "results" ? { width: 360, height: 620 } : { width: 600, height: 620 } : list ? { width: 600, height: 380 } : { width: kind === "raffle" ? 840 : 720, height: 380 });
    await chrome.windows.create({ url, type: "popup", ...size, focused: true }).catch(() => {});
  }

  document.addEventListener("change", async (event) => {
    if (event.target.id === "ctOpenObsOnPick") {
      state.talkObsOnPick = event.target.checked;
      void chrome.storage.local.set({ [TALK_OBS_ON_PICK_KEY]: state.talkObsOnPick });
      return;
    }
    if (event.target.id === "cpOpenObsOnStart" || event.target.id === "crOpenObsOnStart") {
      state.draft.obsOnStart = event.target.checked;
      try {
        localStorage.setItem(OBS_ON_START_KEY, String(event.target.checked));
      } catch {}
      return;
    }
    if (event.target.classList?.contains("ct-sub-input")) {
      const months = RAFFLE.clampSubMonths(event.target.value);
      event.target.value = String(months);
      await talkCommand({ cmd: "talkFilters", filters: { subMonths: months } });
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
      const wanted = Math.min(max, RAFFLE.clampWinners($("crDrawCount").value));
      setDrawWanted(wanted);
      $("crDrawCount").value = String(wanted);
      return;
    }
    if (event.target.id === "crCount") {
      readRaffleForm();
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
    if (target.closest?.(TALK_CLICK_SELECTOR)) {
      void handleTalkClick(target);
      return;
    }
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
      const key = which === "control" ? HIDE_CONTROL_KEY : OBS_HIDE_KEY;
      const prop = which === "control" ? "hideControl" : "obsHide";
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
    // 타이머: 'OBS 보기' 제목 옆 단추(머리줄 공통 단추는 타이머 탭에서 숨긴다)
    if (target.closest?.("#ckOpenObs")) void openObs("timer");
  });

  // 내용 크기(리모컨 머리줄 'OBS 내용 크기')가 바뀌면 이 OBS 창도 같은 비율로 늘리고 줄인다(조작 줄 높이는 그대로). 창이 그대로면
  // 내용이 창보다 커질 때 자동 축소가 다시 줄여 크기를 올려도 커지지 않았다. 화면보다 커지지는 않는다(그 뒤로는 자동 축소가 맡는다).
  // 기준은 '100%일 때 창 안쪽 크기'(base)다. 화면 끝에 막혀 덜 커진 뒤 되돌려도 원래 크기로 돌아오게 한다.
  // ⚠ 바로 앞 크기에 비율을 곱하면, 막힌 크기에서 되돌릴 때 처음보다 작아졌다(헤드리스 실측: 1200 → 140%에서 1600 막힘 → 100% 1143).
  // 사람이 창 크기를 직접 바꿨으면(우리가 맞춘 크기와 다르면) 그 크기에서 기준을 다시 잡는다. 창 왼쪽 위는 그대로 둔다(화면 밖으로 나가면 당김).
  // 따로 띄운 목록·부분 창(&list=·&part=)은 사람이 정한 크기를 그대로 두고 내용만 맞춘다(따로 놓은 방송 소스 크기를 지킨다).
  // frame: 창 테두리(바깥 − 안쪽). 바꾸기 시작할 때 한 번만 잰다.
  // ⚠ 빠르게 여러 번 바꾸는 동안 매번 재면, 안쪽 크기가 창 크기를 늦게 따라와 테두리가 틀려 높이가 더 커졌다(실측 1220 대신 1300).
  // ⚠ 예전에는 OBS 창 조작 줄 끝 [−][100%][+]로 바꾸고 그 묶음이 마우스 밑에 있게 창을 옮겼는데, 조작 줄 줄 수가 바뀌거나
  //   창이 화면 끝에 막히면 어긋났다(실기기 로그) → 리모컨으로 옮겼다.
  const obsScaleResize = { base: null, expect: null, frame: null, at: 0, busy: false, want: null };
  function resizeObsWindowForScale(prev, next) {
    if (VIEW !== "obs" || OBS_LIST_FIXED || OBS_WHEEL_PART || OBS_LADDER_PART || prev === next) return;
    const bar = obsControlsHeight();
    const cur = { width: window.innerWidth, height: Math.max(0, window.innerHeight - bar) };
    const expect = obsScaleResize.expect;
    const settled = !obsScaleResize.busy && Date.now() - obsScaleResize.at > 800;
    const moved = !expect || Math.abs(cur.width - expect.width) > 4 || Math.abs(cur.height - expect.height) > 4;
    if (!obsScaleResize.base || (settled && moved)) {
      obsScaleResize.base = { width: (cur.width * 100) / prev, height: (cur.height * 100) / prev };
    }
    if (settled) obsScaleResize.frame = null;
    obsScaleResize.at = Date.now();
    const base = obsScaleResize.base;
    obsScaleResize.want = { width: Math.round((base.width * next) / 100), height: Math.round((base.height * next) / 100), bar };
    void applyObsScaleResize();
  }
  async function applyObsScaleResize() {
    if (obsScaleResize.busy) return;
    obsScaleResize.busy = true;
    try {
      while (obsScaleResize.want) {
        const want = obsScaleResize.want;
        obsScaleResize.want = null;
        const win = await chrome.windows.getCurrent();
        if (!win || win.type !== "popup" || win.state !== "normal") break;
        // 창 테두리: 바깥 크기(windows API) − 안쪽 크기. 이상하게 크면 흔한 테두리 범위로 자른다.
        if (!obsScaleResize.frame) {
          obsScaleResize.frame = {
            width: Math.min(40, Math.max(0, (win.width || 0) - window.innerWidth)),
            height: Math.min(120, Math.max(0, (win.height || 0) - window.innerHeight)),
          };
        }
        const frameW = obsScaleResize.frame.width;
        const frameH = obsScaleResize.frame.height;
        const width = Math.max(Math.max(320, obsMinWidth()) + frameW, Math.min(screen.availWidth, want.width + frameW));
        const height = Math.max(160, Math.min(screen.availHeight, want.height + want.bar + frameH));
        obsScaleResize.expect = { width: width - frameW, height: height - frameH - want.bar };
        const update = keepOnScreen(win, { width, height });
        if (Math.abs(width - (win.width || 0)) <= 2 && Math.abs(height - (win.height || 0)) <= 2) continue;
        await chrome.windows.update(win.id, update);
      }
    } catch {}
    obsScaleResize.busy = false;
    obsScaleResize.at = Date.now();
  }

  // 리모컨 머리줄 'OBS 내용 크기': '뽑을 인원'과 같은 [−] 숫자 % [+] 칸. 지금 탭 종류의 OBS 내용 크기(50~200%, 10씩, 휠로도).
  // 직접 읽기 탭에는 없다. 숫자를 직접 치면 10 단위로 맞춘다.
  function renderObsScaleSelect() {
    const box = $("cpObsScale");
    if (!box || box.hidden) return;
    const value = obsOptsOf(obsKindNow()).scale;
    const input = $("cpObsScaleInput");
    if (document.activeElement !== input && input.value !== String(value)) input.value = String(value);
    box.querySelector('[data-obs-scale-step="-10"]').disabled = value <= OBS_SCALE_MIN;
    box.querySelector('[data-obs-scale-step="10"]').disabled = value >= OBS_SCALE_MAX;
  }
  function setRemoteObsScale(value) {
    const next = Math.min(OBS_SCALE_MAX, Math.max(OBS_SCALE_MIN, Math.round((Number(value) || 100) / 10) * 10));
    $("cpObsScaleInput").value = String(next);
    if (next !== obsOptsOf(obsKindNow()).scale) setObsOpt("scale", next, obsKindNow());
    renderObsScaleSelect();
  }
  if (VIEW !== "obs") {
    document.addEventListener("click", (event) => {
      const step = event.target.closest?.("[data-obs-scale-step]");
      if (step && !step.disabled) setRemoteObsScale(obsOptsOf(obsKindNow()).scale + Number(step.dataset.obsScaleStep));
    });
    $("cpObsScaleInput")?.addEventListener("change", (event) => setRemoteObsScale(event.target.value));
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

  // OBS 조작 줄 막대(읽어 주기 음량): 끄는 동안 글자·채움만, 놓으면(change) 저장. 휠은 한 칸(5%)씩.
  if (VIEW === "obs") {
    const rangeShow = (input) => {
      const unit = input.dataset.obsRange === "ttsVolume" ? "%" : "";
      setText(input.parentElement.querySelector("output"), `${input.value}${unit}`);
      input.style.setProperty("--fill", `${((input.value - input.min) / (input.max - input.min)) * 100}%`);
    };
    document.addEventListener("input", (event) => {
      if (event.target.matches?.("[data-obs-range]")) rangeShow(event.target);
    });
    document.addEventListener("change", (event) => {
      if (event.target.matches?.("[data-obs-range]")) void runObsControl(event.target.dataset.obsRange, event.target.value);
    });
    document.addEventListener("wheel", (event) => {
      const input = event.target.closest?.(".cp-obs-ctl-range")?.querySelector("[data-obs-range]");
      if (!input || !event.deltaY) return;
      event.preventDefault();
      const step = Number(input.step) || 1;
      input.value = String(Math.min(Number(input.max), Math.max(Number(input.min), Number(input.value) + (event.deltaY < 0 ? step : -step))));
      rangeShow(input);
      void runObsControl(input.dataset.obsRange, input.value);
    }, { passive: false });
  }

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
      (group.querySelector(`[data-count-step="${up ? 1 : -1}"]`) || group.querySelector(`[data-sub-step="${up ? 1 : -1}"]`) || group.querySelector(`[data-obs-scale-step="${up ? 10 : -10}"]`))?.click();
    },
    { passive: false },
  );

  const RAFFLE_CLICK_SELECTOR =
    "[data-kind-tab], [data-entry], [data-raffle-duration], [data-count-step], [data-filter], [data-sub-mode], [data-sub-step], [data-sub-tier], [data-raffle-reveal], #crStart, #crClose, [data-raffle-extend], #crDraw, [data-redraw], #crNew, #crClear, #crWinnersToggle, [data-winner-fold], [data-winner-card], #crCardsToggle, [data-auto-redraw], [data-raffle-seq], #crSeqNext, #crSeqCancel, #crDrawClose, #crReopen, [data-prev-clear], [data-raffle-reopen], [data-card-chats], [data-copy-marker], #crCopyWinners, [data-wait-action], [data-remove-winner]";

  // 추첨 탭의 단추들. 처리했으면 true.
  async function handleRaffleClick(target) {
    const tabButton = target.closest?.("[data-kind-tab]");
    if (tabButton) {
      state.tab = ["raffle", "talk", "speak", "wheel", "ladder", "timer"].includes(tabButton.dataset.kindTab) ? tabButton.dataset.kindTab : "poll";
      try {
        localStorage.setItem(TAB_KEY, state.tab);
      } catch {}
      // OBS 창도 이 탭 쪽을 보인다(그쪽이 있을 때만 — 치지직 탭이 정한다). 대화는 따로 창을 쓴다.
      if (state.tab === "poll" || state.tab === "raffle") accept(await send({ type: "chatPoll:cmd", cmd: "show", kind: state.tab }));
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
      if (input.id === "crDrawCount") setDrawWanted(Number(input.value));
      return true;
    }
    // 구독 개월 조건: 만들기(form)는 다음 추첨 값, 결과 화면(result)은 이 추첨에도 바로.
    const subTier = target.closest?.("[data-sub-tier]");
    if (subTier) {
      await applySubMonths(subTier.closest("[data-raffle-filters]")?.dataset.raffleFilters, { subTier: subTier.dataset.subTier });
      return true;
    }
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
      if (key === "subscribersOnly" && on && !(await confirmSubscribersOnly())) return true;
      if (key === "subscribersOnly" && where === "form") subConfirmedDraft = on;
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
      // 지난 추첨을 불러와 구독자만이 이미 켜져 있으면(칩으로 켜며 확인하지 않았으면) 시작 전에 확인 창. 취소하면 시작하지 않는다.
      // '구독자만 끄고 모두 대상으로 시작'을 고르면 구독자만을 끄고(다음 추첨 기본값에도) 그대로 시작한다.
      if (RAFFLE.normalizeFilters(def.filters).subscribersOnly && !subConfirmedDraft) {
        const answer = await confirmSubscribersOnly({ offerAll: true });
        if (!answer) return true;
        if (answer === "all") {
          state.raffleDraft.filters = RAFFLE.normalizeFilters({ ...state.raffleDraft.filters, subscribersOnly: false });
          saveRaffleDraft();
          renderRaffleForm();
        }
      }
      subConfirmedDraft = RAFFLE.normalizeFilters(state.raffleDraft.filters).subscribersOnly;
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
      const opening = !cardButton.dataset.open;
      accept(await send({ type: "chatPoll:cmd", cmd: "raffleCard", index: Number(cardButton.dataset.winnerCard), open: opening }));
      render();
      // 카드를 띄울 OBS 창(추첨 전체 창·당첨자 창·종류를 정하지 않은 창)이 없으면 추첨 OBS 창도 연다.
      // ⚠ 예전에는 창이 없으면 눌러도 아무 데도 뜨지 않아, 띄운 줄 모르고 지나갔다.
      if (opening && !(await raffleCardWindowOpen())) void openObs("raffle");
      return true;
    }
    if (target.closest?.("#crCardsToggle")) {
      const anyCard = (state.raffle?.winners || []).some((winner) => winner.card);
      accept(await send({ type: "chatPoll:cmd", cmd: "raffleCard", index: -1, open: !anyCard }));
      render();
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
    // 다른 OBS 창에서 끈 카드 스피커(같은 사람 카드를 띄운 창끼리 같게)
    if (area === "session" && changes[OBS_TTS_MUTE_KEY] && VIEW === "obs") {
      readObsTtsMute(changes[OBS_TTS_MUTE_KEY].newValue);
      syncObsTtsButtons();
      obsSendFocus();
      return;
    }
    if (area !== "local") return;
    if (changes[OBS_LAYOUT_KEY]) state.obsLayout = readObsLayout(changes[OBS_LAYOUT_KEY].newValue);
    // 종류별 OBS 설정(배경·크기·투명 닉네임 보기)
    let obsOptChanged = false;
    for (const kind of OBS_KINDS) {
      for (const [name, key] of Object.entries(OBS_OPT_KEYS[kind])) {
        if (!changes[key]) continue;
        const before = obsOptsOf(kind)[name];
        obsOptsOf(kind)[name] = readObsOpt(name, changes[key].newValue);
        obsOptChanged = true;
        // 리모컨에서 내용 크기를 바꾸면 이 종류 OBS 창도 같은 비율로(resizeObsWindowForScale)
        if (VIEW === "obs" && name === "scale" && kind === obsKindNow()) resizeObsWindowForScale(before, obsOptsOf(kind).scale);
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
    if (changes[OBS_HIDE_KEY]) state.obsHide = changes[OBS_HIDE_KEY].newValue === true;
    if (changes[HIDE_CONTROL_KEY]) state.hideControl = changes[HIDE_CONTROL_KEY].newValue === true;
    if (changes[CLOSE_MODE_KEY]) state.closeMode = changes[CLOSE_MODE_KEY].newValue === "close" ? "close" : "ask";
    if (changes[RAFFLE_CARD_CHATS_KEY]) state.obsCardChats = changes[RAFFLE_CARD_CHATS_KEY].newValue !== false;
    if (changes[RAFFLE_LIST_KEY]) state.raffleList = readRaffleList(changes[RAFFLE_LIST_KEY].newValue);
    if (changes[RAFFLE_REVEAL_KEY]) state.raffleReveal = changes[RAFFLE_REVEAL_KEY].newValue === "instant" ? "instant" : "slot";
    if (obsOptChanged || [OBS_LAYOUT_KEY, OBS_VOTERS_KEY, OBS_RUNNER_KEY, OBS_CONTROLS_KEY, OBS_LIST_KEY, OBS_HIDE_KEY, HIDE_CONTROL_KEY, CLOSE_MODE_KEY, RAFFLE_REVEAL_KEY, RAFFLE_CARD_CHATS_KEY, RAFFLE_LIST_KEY].some((key) => changes[key])) render();
    // 직접 읽기 설정·저장한 문장(다른 리모컨 창이나 설정 불러오기에서 바뀐 것)
    if (changes[SPEAK_KEY] || changes[SPEAK_PHRASES_KEY]) {
      if (changes[SPEAK_KEY]) Object.assign(state.speak, readSpeak(changes[SPEAK_KEY].newValue));
      if (changes[SPEAK_PHRASES_KEY]) state.speak.phrases = readSpeakPhrases(changes[SPEAK_PHRASES_KEY].newValue);
      if (state.tab === "speak") renderSpeak();
    }
    // 항목 룰렛 항목·저장한 목록(다른 리모컨 창이나 설정 불러오기에서 바뀐 것). 이 창이 저장한 것은 같으니 건너뛴다.
    if (VIEW === "control" && (changes[WHEEL_KEY] || changes[WHEEL_LISTS_KEY])) {
      if (changes[WHEEL_LISTS_KEY]) state.wheelLists = readWheelLists(changes[WHEEL_LISTS_KEY].newValue);
      if (changes[WHEEL_KEY]) {
        const next = readWheelEdit(changes[WHEEL_KEY].newValue);
        if (wheelItemsSig(next.items, next.title) !== wheelItemsSig(state.wheelEdit.items, state.wheelEdit.title) || next.list !== state.wheelEdit.list) {
          state.wheelEdit = next;
          wheelEditOwned = true;
          // 설정 불러오기처럼 리모컨이 아닌 곳에서 바꾼 항목도 치지직 탭에 보낸다(모든 창이 같은 저장값이라 서로 주고받지 않는다).
          // ⚠ 이 줄이 없을 때 저장값만 바뀌고 치지직 탭·OBS 창은 예전 항목 그대로였다.
          wheelAutoPushAt = 0;
          wheelSyncToTab();
        }
      }
      if (state.tab === "wheel") renderWheel();
    }
    if (VIEW === "control" && (changes[LADDER_KEY] || changes[LADDER_LISTS_KEY])) {
      if (changes[LADDER_KEY] && JSON.stringify(changes[LADDER_KEY].newValue) !== JSON.stringify(state.ladderEdit)) state.ladderEdit = readLadderEdit(changes[LADDER_KEY].newValue);
      if (changes[LADDER_LISTS_KEY]) state.ladderLists = LADDER.normalizeLists(changes[LADDER_LISTS_KEY].newValue);
      if (state.tab === "ladder") renderLadder();
    }
    if (changes[TIMER_KEY] && TIMER) {
      state.timerLook = TIMER.normalizeSettings(changes[TIMER_KEY].newValue);
      if (VIEW === "obs" ? OBS_KIND === "timer" : state.tab === "timer") render();
    }
    if (changes[LADDER_WIDTH_KEY]) {
      ladderResultsWidth = readLadderWidth(changes[LADDER_WIDTH_KEY].newValue ?? 24);
      if (VIEW === "obs" && OBS_KIND === "ladder") render();
    }
    // 후원 연동 설정(다른 리모컨 창이나 설정 불러오기에서 바뀐 것)
    if (VIEW === "control" && changes[WHEEL_DONATION_KEY]) {
      state.wheelDonation = WHEEL.normalizeDonationSettings(changes[WHEEL_DONATION_KEY].newValue);
      if (state.tab === "wheel") renderWheel();
    }
    if (changes[TTS_KEY]) {
      // OBS 조작 줄에서 켜고 끈 것도 여기로 온다(리모컨이 읽기를 맡는다). 모두 끄면 읽던 것도 멈춘다.
      const wasTalk = state.tts.sources.talk;
      state.tts = readTts(changes[TTS_KEY].newValue);
      if (ttsIsReader() && wasTalk && !state.tts.sources.talk && (tts.speaking || tts.queue.length)) ttsStop();
      // OBS 조작 줄에서 바꾼 음량을 읽던 AI 목소리에도 바로(컴퓨터 목소리는 다음 채팅부터).
      if (ttsIsReader()) BUILTIN?.setVolume(state.tts.volume);
      render();
      if (VIEW === "obs") {
        syncObsTtsButtons();
        obsSendFocus();
      }
    }
    if (changes[TALK_LAYOUT_KEY]) {
      state.talkLayout = readTalkLayout(changes[TALK_LAYOUT_KEY].newValue);
      render();
    }
    if (changes[TALK_PEOPLE_FOLD_KEY]) {
      state.talkPeopleFold = changes[TALK_PEOPLE_FOLD_KEY].newValue === true;
      render();
    }
    if (changes[TALK_REMOTE_PEOPLE_FOLD_KEY]) {
      state.talkRemotePeopleFold = changes[TALK_REMOTE_PEOPLE_FOLD_KEY].newValue === true;
      render();
    }
    if (changes[TALK_VIEW_KEY]) {
      state.talkView = readTalkView(changes[TALK_VIEW_KEY].newValue);
      render();
    }
  });

  // 남은 시간은 1초마다 다시 그린다(같은 컴퓨터 시계라 탭과 어긋나지 않는다).
  setInterval(() => {
    if ((state.snapshot && isRunning(state.snapshot)) || (state.raffle && isCollecting(state.raffle))) render();
    // 자동 다시 뽑기 남은 시간: 글자만 바꾸고, 0초가 되면 치지직 탭에 알린다(숨은 탭은 타이머가 늦어진다).
    if (tickWaits() && VIEW === "control") void send({ type: "chatPoll:cmd", cmd: "raffleTick" });
    tickWheelTimers();
    // 숨은 창은 프레임이 멈춰도 타이머로 도착을 반영한다. 실측: 엔진은 완료인데 목록 0명·단추 잠금이 남았다.
    // 공개된 사람이 바뀌었을 때만 그려, 전원 공개 뒤에는 반복해서 그리지 않는다.
    const ladderResults = VIEW === "obs" && OBS_KIND === "ladder" ? document.querySelector(".cl-obs-results") : VIEW === "control" && state.tab === "ladder" ? $("clResults") : null;
    if (ladderResults && (ladderResults.dataset.key !== ladderResultKey(state.ladder) || ladderNoticeUntil && Date.now() >= ladderNoticeUntil)) render();
  }, 1000);


  // ── 대화(1:1·1:N): 리모컨 ─────────────────────────────────────────────
  const TALK_CLICK_SELECTOR = "[data-talk-window], [data-talk-filter], [data-talk-sub-mode], [data-talk-sub-step], [data-talk-sub-tier], #ctTalkedClear, #ctPickButton, #ctEnd, [data-talk-remove], #ctRecent li[data-vid], [data-talk-layout], [data-talk-view], [data-tts-multi], [data-tts-beep], #cpTtsBeepAddButton, #cpTtsBeepFold, [data-beep-toggle], [data-beep-remove], [data-tts-slot], [data-tts-voice-of], [data-tts-adjust], #cpTtsTest, #cpTtsStop, #cpTtsSkip, #cpTtsBuiltinGet, #cpTtsBuiltinRemove, #ctVoiceShuffle, #ctPeopleFold, #ctPartners li[data-tts-key], #ctRoom [data-tts-key], [data-tts-person], #cpSpotlight .cr-winner-chats li[data-tts-key] > span, #crWinners .cr-winner-chats li[data-tts-key] > span";
  const TALK_REASON = { talked: "이미 대화함", manager: "매니저", bot: "채팅봇", notSub: "구독자 아님", subMonths: "구독 개월", subTier: "구독 티어" };

  // 대화 '구독자만'을 켠 동안 보이는 구독 개월·구독 티어 줄(추첨과 같은 모양·값).
  function renderTalkSubRows(filters) {
    const box = $("ctSubRows");
    if (!box) return;
    if (!box.childElementCount) box.append(buildSubMonthRow(box, { talk: true }), buildSubTierRow({ talk: true }));
    const f = RAFFLE.normalizeFilters(filters);
    box.hidden = !f.subscribersOnly;
    for (const chip of box.querySelectorAll("[data-talk-sub-mode]")) chip.setAttribute("aria-pressed", String(chip.dataset.talkSubMode === f.subMonthMode));
    for (const chip of box.querySelectorAll("[data-talk-sub-tier]")) chip.setAttribute("aria-pressed", String(chip.dataset.talkSubTier === f.subTier));
    const stepper = box.querySelector(".cr-sub-stepper");
    stepper.hidden = f.subMonthMode === "any";
    const input = $("ctSubMonths");
    if (document.activeElement !== input && input.value !== String(f.subMonths)) input.value = String(f.subMonths);
  }
  // 대화 상대 이름 색(OBS 대화방에서 누가 말했는지 구분). 상대를 정한 순서대로 비어 있는 가장 앞 색.
  const TALK_COLORS = ["#74c0fc", "#ffa94d", "#b197fc", "#63e6be", "#ff8787", "#ffd43b", "#f783ac", "#a9e34b", "#66d9e8", "#e599f7", "#ffc078", "#91a7ff"];
  const talkColorMap = { talkId: "", map: new Map() };
  function talkColor(talk, vid) {
    if (talkColorMap.talkId !== talk.id) {
      talkColorMap.talkId = talk.id;
      talkColorMap.map.clear();
    }
    const vids = new Set(talk.partners.map((partner) => partner.vid));
    for (const key of [...talkColorMap.map.keys()]) if (!vids.has(key)) talkColorMap.map.delete(key);
    for (const partner of talk.partners) {
      if (talkColorMap.map.has(partner.vid)) continue;
      const used = new Set(talkColorMap.map.values());
      let index = 0;
      while (used.has(index) && index < TALK_COLORS.length - 1) index += 1;
      talkColorMap.map.set(partner.vid, index);
    }
    return TALK_COLORS[(talkColorMap.map.get(vid) ?? 0) % TALK_COLORS.length];
  }

  // 대화 후보 수·무작위로 고를 수 있는 수: 왼쪽에 모은 알약 두 개(숫자 굵게). ⚠ 나눔 막대로 이은 글자를
  //   .cp-meta(양 끝 벌리기)에 넣으면 넓은 창에서 두 글자가 양 끝으로 멀어져 읽기 어려웠다.
  function renderTalkCounts(talk) {
    const node = $("ctCounts");
    if (!node) return;
    const key = talk ? `${talk.total}|${talk.windowMin}|${talk.eligible}` : "-";
    if (node.dataset.countKey === key) return;
    node.dataset.countKey = key;
    if (!talk) {
      node.replaceChildren(el("span", "ct-count is-wait", "치지직 탭을 기다리는 중"));
      return;
    }
    const pill = (className, label, count, tail) => {
      const item = el("span", `ct-count${className}`, label);
      item.append(el("strong", "", String(count)), "명");
      if (tail) item.append(el("small", "", tail));
      return item;
    };
    node.replaceChildren(
      pill("", "대화 후보 ", talk.total, talk.windowMin > 0 ? `(최근 ${talk.windowMin}분 채팅)` : "(시간 제한 없음)"),
      pill(talk.eligible ? " is-eligible" : " is-eligible is-zero", "무작위로 고를 수 있는 사람 ", talk.eligible, ""),
    );
  }

  function renderTalk() {
    const talk = state.talk;
    if ($("ctOpenObsOnPick")) $("ctOpenObsOnPick").checked = state.talkObsOnPick;
    $("ctDot").classList.toggle("is-live", Boolean(talk?.partners.length));
    renderTalkCounts(talk);
    for (const button of document.querySelectorAll("[data-talk-window]")) {
      button.setAttribute("aria-pressed", String(Number(button.dataset.talkWindow) === (talk?.windowMin ?? 5)));
    }
    for (const button of document.querySelectorAll("[data-talk-filter]")) {
      button.setAttribute("aria-pressed", String(talk?.filters?.[button.dataset.talkFilter] === true));
    }
    renderTalkSubRows(talk?.filters);
    // 이미 대화한 사람 기억 지우기: '이전 추첨 당첨자 기억 지우기'와 같은 붉은 테두리 단추, 한 번 누르면 묻는다.
    const talked = talk?.talkedCount || 0;
    const clear = $("ctTalkedClear");
    clear.hidden = !talked;
    if (!clear.dataset.armed) setText(clear, `이미 대화한 사람 기억 지우기 (${talked}명)`);
    const room = Math.max(0, (talk?.partnerMax || 10) - (talk?.partners.length || 0));
    const input = $("ctCount");
    input.max = String(Math.max(1, Math.min(room, talk?.eligible || 1)));
    if (document.activeElement !== input) input.value = String(Math.max(1, Math.min(Number(input.max), Number(input.value) || 1)));
    $("ctPickButton").disabled = !talk?.eligible || !room;
    setText($("ctPickButton"), talk?.partners.length ? "무작위로 더 고르기" : "무작위로 고르기");
    $("ctError").hidden = !state.talkError;
    setText($("ctError"), state.talkError);
    renderTalkPartners(talk);
    renderTalkRecent(talk);
  }

  // 상대마다 1:1 채팅창 같은 칸. 칸은 상대(vid)마다 한 번 만들고 새 채팅만 붙인다(읽던 자리가 튀지 않게).
  // 머리: 닉네임 · 목소리 칩(대화 읽어 주기를 켜고 '나눠 주기'일 때, 누르면 다음 목소리) · 시작 시각 · 빼기.
  function renderTalkPartners(talk) {
    const box = $("ctPartners");
    const partners = talk?.partners || [];
    setText($("ctTalkCount"), partners.length ? `${partners.length}명과 대화 중` : "");
    const fresh = talk && state.talkSeen !== `${talk.id}:${talk.pickSeq}`;
    if (talk) state.talkSeen = `${talk.id}:${talk.pickSeq}`;
    if (talk) ttsAssignPartners(talk);
    const showVoice = state.tts.sources.talk && state.tts.multi && ttsVoicePool().length > 1;
    for (const button of document.querySelectorAll("[data-talk-view]")) button.setAttribute("aria-pressed", String(button.dataset.talkView === state.talkView));
    const room = state.talkView === "room";
    box.hidden = room;
    // 단톡방 사람 줄 접기·펴기(상대가 있을 때만 단추)
    const fold = $("ctPeopleFold");
    const folded = room && state.talkRemotePeopleFold;
    fold.hidden = !room || !partners.length;
    fold.setAttribute("aria-expanded", String(!folded));
    setText(fold.querySelector("span"), folded ? "사람 펼치기" : "사람 접기");
    $("ctPeople").hidden = !room || folded;
    $("ctRoom").hidden = !room;
    $("ctRoomGrip").hidden = !room;
    // 목소리 섞기: 나눠 주기로 읽고 상대가 둘 이상일 때
    $("ctVoiceShuffle").hidden = !showVoice || partners.length < 2;
    renderTalkVoiceNote(partners.length);
    if (room) {
      renderTalkRoom(talk, showVoice, fresh);
      box.replaceChildren();
      return;
    }
    // ⚠ 사람 줄의 sig 도 지운다: 남겨 두면 단톡방으로 돌아올 때 같은 사람이라 다시 그리지 않아 사람 줄이 비어 있었다.
    $("ctPeople").replaceChildren();
    delete $("ctPeople").dataset.sig;
    $("ctRoom").replaceChildren();
    delete $("ctRoom").dataset.sig;
    const keep = new Map([...box.children].map((node) => [node.dataset.vid, node]));
    const order = [];
    for (const partner of partners) {
      const key = String(partner.vid);
      let node = keep.get(key);
      if (!node) {
        node = el("div", `ct-partner${fresh && partner.fresh ? " is-fresh" : ""}`);
        node.dataset.vid = key;
        const head = el("div", "ct-partner-head");
        const name = voterNode("span", partner, { allowReal: true });
        name.classList.add("ct-partner-name");
        const voice = el("button", "ct-partner-voice");
        voice.type = "button";
        voice.dataset.ttsVoiceOf = key;
        voice.dataset.help = "이 사람 목소리를 다음 것으로 바꾸고 들어 봅니다";
        const remove = el("button", "ct-partner-remove");
        remove.type = "button";
        remove.innerHTML = X_ICON;
        remove.dataset.talkRemove = key;
        remove.dataset.help = "이 사람과 대화 끝내기";
        remove.setAttribute("aria-label", "이 사람과 대화 끝내기");
        head.append(name, voice, el("span", "ct-partner-meta"), remove);
        node.append(head, el("ul", "ct-chats"));
      }
      keep.delete(key);
      node.style.setProperty("--talk-color", talkColor(talk, partner.vid));
      const voice = node.querySelector(".ct-partner-voice");
      voice.hidden = !showVoice;
      if (showVoice) setText(voice, ttsSlotOf(partner.vid).label);
      setParts(node.querySelector(".ct-partner-meta"), [`${clockText(partner.at).slice(0, 5)}부터`, `채팅 ${partner.chats.length}`]);
      const list = node.querySelector(".ct-chats");
      const shown = Number(list.dataset.count || 0);
      if (!partner.chats.length) {
        // 채팅이 아직 없으면 점 세 개 말풍선(글자 대신)
        if (!list.querySelector(".ct-typing")) {
          const waiting = talkTypingBubble("li");
          waiting.classList.add("is-empty");
          list.replaceChildren(waiting);
        }
        list.dataset.count = "0";
      } else if (partner.chats.length !== shown || !list.querySelector("li:not(.is-empty)")) {
        const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 24;
        // 엔진이 오래된 채팅을 덜어 낸 경우(200개 넘음)에는 새로 그린다.
        const from = partner.chats.length > shown && list.querySelector("li:not(.is-empty)") ? shown : 0;
        if (!from) list.replaceChildren();
        for (const chat of partner.chats.slice(from)) {
          const item = el("li");
          item.dataset.ttsKey = ttsChatKey(talk.id, partner.vid, chat.time);
          item.append(el("time", "", clockText(chat.time)), ...chatNodes(chat.msg, chat.emojis));
          list.append(item);
        }
        list.dataset.count = String(partner.chats.length);
        if (atBottom || !from) list.scrollTop = list.scrollHeight;
      }
      order.push(node);
    }
    for (const node of keep.values()) node.remove();
    order.forEach((node, index) => {
      if (box.children[index] !== node) box.insertBefore(node, box.children[index] || null);
    });
    markSpeaking();
  }

  // 사람 칩 옆 채팅 수(리모컨 단톡방·OBS 단톡방 사람 줄). 상대가 된 뒤 친 채팅 수.
  function talkCountNode() {
    const count = el("small", "ct-person-count");
    count.setAttribute("aria-hidden", "true");
    return count;
  }
  function setTalkCount(chip, count) {
    const node = chip?.querySelector(".ct-person-count");
    if (!node) return;
    setText(node, String(count));
    chip.dataset.help = `채팅 ${count}개`;
  }

  // 컴퓨터 목소리만 있을 때 대화 상대가 서로 다른 목소리 수보다 많으면 알린다(읽어 주기를 켜고 '나눠 주기'일 때).
  // 컴퓨터 목소리는 같은 목소리(유나·Heami)를 높낮이만 바꿔 나눠 주므로, 목소리 이름 수로 센다.
  function renderTalkVoiceNote(count) {
    const note = $("ctVoiceNote");
    if (!note) return;
    const pool = state.tts.sources.talk && state.tts.multi && !builtinOn() ? ttsVoicePool() : [];
    const distinct = new Set(pool.map((slot) => slot.voice?.name || "")).size;
    const show = pool.length > 0 && count > distinct;
    note.hidden = !show;
    if (!show) return;
    const ai = BUILTIN?.VOICES.length || 10;
    const now = count > pool.length ? `${count}명 중 일부는 같은 목소리로 읽습니다` : `컴퓨터 목소리 ${distinct}개를 높낮이만 바꿔 나눠 읽습니다`;
    setText(note, `${now}. 읽기 설정에서 AI 목소리를 받으면 ${ai}명까지 서로 다른 목소리로 읽습니다.`);
  }

  // 단톡방 한 목록(리모컨·OBS 같게): 상대·스트리머 채팅 + 대화 중에 나간 상대가 남긴 채팅 + '○○님이 들어왔습니다.'·
  // '○○님이 나갔습니다.' 줄(시간 순).
  // 나간 사람 채팅은 회색(사람 색은 지금 상대에게 다시 나눠 주므로).
  const TALK_LEFT_COLOR = "#868e96";
  function talkRoomItems(talk) {
    const items = [];
    for (const partner of talk?.partners || []) for (const chat of partner.chats) items.push({ partner, chat, time: chat.time });
    for (const chat of talk?.host || []) items.push({ partner: null, chat, time: chat.time });
    for (const gone of talk?.left || []) {
      for (const chat of gone.chats) items.push({ partner: gone, chat, time: chat.time, left: true });
    }
    for (const event of talk?.events || []) items.push({ event, time: event.at });
    items.sort((a, b) => a.time - b.time);
    return items;
  }
  function talkEventRow(tag, event) {
    const row = el(tag, `ct-msg-event is-${event.kind}`);
    row.append(el("span", "", `${event.name}님이 ${event.kind === "join" ? "들어왔습니다" : "나갔습니다"}.`));
    return row;
  }
  // OBS 창 제목: 한 명 'OO님과 대화', 두 명부터 '(스트리머)의 단톡방'(채널 이름을 모르면 '단톡방').
  function talkObsTitle(partners) {
    if (partners.length === 1) return `${partners[0].name}님과 대화`;
    return state.channelName ? `${state.channelName}의 단톡방` : "단톡방";
  }

  // 리모컨 '한 대화방' 보기: 위쪽 사람 칩(색 점·닉네임·목소리 칩·빼기) + 한 목록(상대 왼쪽·스트리머 오른쪽, 시간 순).
  // 맨 아래를 보던 중이면 새 채팅을 따라가고, 위를 보던 중이면 그 자리(OBS 대화방과 같다).
  function renderTalkRoom(talk, showVoice, fresh) {
    const partners = talk?.partners || [];
    const people = $("ctPeople");
    const peopleSig = `${showVoice}|${partners.map((p) => `${p.vid}:${p.name}:${showVoice ? ttsSlotOf(p.vid).label : ""}`).join(",")}`;
    if (people.dataset.sig !== peopleSig) {
      people.dataset.sig = peopleSig;
      people.replaceChildren(...partners.map((partner) => {
        const chip = el("span", `ct-person${fresh && partner.fresh ? " is-fresh" : ""}`);
        chip.dataset.vid = String(partner.vid);
        chip.style.setProperty("--talk-color", talkColor(talk, partner.vid));
        const name = voterNode("span", partner, { allowReal: true });
        name.classList.add("ct-person-name");
        chip.append(name, talkCountNode());
        if (showVoice) {
          const voice = el("button", "ct-partner-voice", ttsSlotOf(partner.vid).label);
          voice.type = "button";
          voice.dataset.ttsVoiceOf = String(partner.vid);
          voice.dataset.help = "이 사람 목소리를 다음 것으로 바꾸고 들어 봅니다";
          chip.append(voice);
        }
        const remove = el("button", "ct-partner-remove");
        remove.type = "button";
        remove.innerHTML = X_ICON;
        remove.dataset.talkRemove = String(partner.vid);
        remove.dataset.help = "이 사람과 대화 끝내기";
        remove.setAttribute("aria-label", `${partner.name}님과 대화 끝내기`);
        chip.append(remove);
        return chip;
      }));
    }
    // 채팅 수는 칩을 다시 만들지 않고 글자만 바꾼다(채팅마다 칩을 새로 만들면 누르던 단추가 바뀌어 클릭이 빠진다).
    for (const partner of partners) setTalkCount(people.querySelector(`.ct-person[data-vid="${CSS.escape(String(partner.vid))}"]`), partner.chats.length);
    const list = $("ctRoom");
    const items = talkRoomItems(talk);
    const shown = items.slice(-TALK_ROOM_MAX);
    const last = shown[shown.length - 1];
    const sig = `${talk?.id}|${partners.map((p) => p.vid).join(",")}|${items.length}|${last ? last.time : 0}`;
    if (list.dataset.sig !== sig) {
      list.dataset.sig = sig;
      const rows = [];
      let prev;
      for (const { partner, chat, left, event } of shown) {
        if (event) {
          rows.push(talkEventRow("li", event));
          prev = undefined;
          continue;
        }
        const row = el("li", `ct-msg${partner ? "" : " is-host"}${left ? " is-left" : ""}`);
        if (partner) {
          const who = left ? `left:${partner.vid}` : partner.vid;
          row.style.setProperty("--talk-color", left ? TALK_LEFT_COLOR : talkColor(talk, partner.vid));
          if (prev !== who) {
            const name = voterNode("div", partner, { allowReal: true });
            name.classList.add("ct-msg-name");
            row.append(name);
          }
          prev = who;
        } else prev = "host";
        const bubble = talkBubble(chat, ttsChatKey(talk.id, partner ? partner.vid : "host", chat.time));
        bubble.prepend(el("time", "", clockText(chat.time)));
        row.append(bubble);
        rows.push(row);
      }
      // 채팅이 아직 없으면 글자 대신 상대마다 닉네임 + 점 세 개 말풍선(OBS 대화방과 같다).
      if (!rows.length) {
        for (const partner of partners) {
          const row = el("li", "ct-msg is-waiting");
          row.style.setProperty("--talk-color", talkColor(talk, partner.vid));
          const name = voterNode("div", partner, { allowReal: true });
          name.classList.add("ct-msg-name");
          row.append(name, talkTypingBubble());
          rows.push(row);
        }
      }
      fillTalkList(list, rows, talkLatest(shown));
    } else syncTalkJump(list);
    markSpeaking();
  }

  // 최근 채팅한 사람: 최근 채팅 순 칩. 누르면 대화 상대(조건과 상관없이). 상대·빠진 사람은 표시만.
  // 마우스를 올린 동안은 순서를 멈춘다(새 채팅마다 칩이 움직여 누르기 어려웠다). 사람 상태(대화 중 등)는 제자리에서 바꾼다.
  function renderTalkRecent(talk) {
    const list = $("ctRecent");
    const recent = talk?.recent || [];
    $("ctRecentEmpty").hidden = recent.length > 0;
    const keep = new Map([...list.children].map((node) => [node.dataset.vid, node]));
    const query = $("ctSearch").value.trim().toLowerCase();
    recent.forEach((person, index) => {
      const key = String(person.v);
      // ⚠ 채팅 수는 넣지 않는다(채팅마다 칩을 새로 만들면 누르는 중인 칩이 바뀌어 클릭이 빠졌다).
      const sig = `${person.n}|${person.o || ""}`;
      let node = keep.get(key);
      if (!node || node.dataset.sig !== sig) {
        const view = { name: person.n, alias: person.a || "", transparent: Boolean(person.t), badges: person.b || [] };
        const fresh = voterNode("li", view, { allowReal: true });
        fresh.dataset.vid = key;
        fresh.dataset.sig = sig;
        fresh.dataset.name = person.n.toLowerCase();
        if (person.o) fresh.dataset.out = person.o;
        if (person.p) fresh.dataset.partner = "1";
        const note = person.p ? "대화 중" : TALK_REASON[person.o] || "";
        if (note) fresh.append(el("small", "", note));
        fresh.dataset.help = person.p ? "대화 중" : "눌러서 대화 상대로";
        if (node) node.replaceWith(fresh);
        node = fresh;
      }
      keep.delete(key);
      node.hidden = Boolean(query) && !node.dataset.name.includes(query);
      if (!state.recentPaused && list.children[index] !== node) list.insertBefore(node, list.children[index] || null);
      else if (state.recentPaused && !node.isConnected) list.append(node);
    });
    // 멈춘 동안 새로 온 사람은 맨 뒤에 붙여 두고(자리를 밀지 않게), 빠진 사람도 그대로 둔다.
    if (!state.recentPaused) for (const node of keep.values()) node.remove();
    // '순서 멈춤' 표시는 자리를 늘 잡아 두고 보이기만 바꾼다(⚠ 글자를 바꾸면 머리 높이가 바뀌어 목록이 밀리고,
    //   그 사이 마우스가 목록 밖으로 나간 것으로 잡혀 멈춤이 풀렸다).
    $("ctRecentNote").classList.toggle("is-paused", state.recentPaused);
  }

  async function talkCommand(message) {
    const before = state.talk?.partners.length || 0;
    const response = await send({ type: "chatPoll:cmd", ...message });
    state.talkError = response && response.ok === false ? response.error || "" : "";
    accept(response);
    render();
    // 처음 상대를 고르면(0명 → 1명 이상) 대화 OBS 창도 연다(이미 열려 있으면 그대로 — 리모컨 앞으로 가져오지 않는다).
    if (!before && state.talk?.partners.length && state.talkObsOnPick) void openTalkObsIfClosed();
    if (!before && state.talk?.partners.length && VIEW === "control") void maybeShowTalkNotice();
  }
  // 대화 시작 안내: 리모컨에서 처음 상대를 고르면 아래에 띄운다(1:1 대화로 오해하지 않게). '다시 보지 않기' 전까지.
  async function maybeShowTalkNotice() {
    const box = $("ctTalkNotice");
    if (!box) return;
    try {
      if ((await chrome.storage.local.get(TALK_NOTICE_HIDDEN_KEY))?.[TALK_NOTICE_HIDDEN_KEY]) return;
    } catch {
      return;
    }
    box.hidden = false;
  }
  $("ctTalkNotice")?.addEventListener("click", (event) => {
    const choice = event.target.closest?.("[data-talk-notice]")?.dataset.talkNotice;
    if (!choice) return;
    if (choice === "hide") void chrome.storage.local.set({ [TALK_NOTICE_HIDDEN_KEY]: true });
    $("ctTalkNotice").hidden = true;
  });
  async function openTalkObsIfClosed() {
    const url = `${obsBaseUrl()}&kind=talk`;
    const tabs = await chrome.tabs.query({ url: chrome.runtime.getURL("chatPoll.html*") }).catch(() => []);
    if (!tabs.some((tab) => tab.url === url)) void openObs("talk");
  }

  async function handleTalkClick(target) {
    if (await handleTtsClick(target)) return;
    if (target.closest("#ctVoiceShuffle")) {
      hideHelp();
      if (state.talk) ttsShuffleVoices(state.talk);
      render();
      return;
    }
    if (target.closest("#ctPeopleFold")) {
      state.talkRemotePeopleFold = !state.talkRemotePeopleFold;
      void chrome.storage.local.set({ [TALK_REMOTE_PEOPLE_FOLD_KEY]: state.talkRemotePeopleFold });
      render();
      return;
    }
    const view = target.closest("[data-talk-view]");
    if (view) {
      state.talkView = readTalkView(view.dataset.talkView);
      void chrome.storage.local.set({ [TALK_VIEW_KEY]: state.talkView });
      render();
      return;
    }
    const layout = target.closest("[data-talk-layout]");
    if (layout) {
      state.talkLayout = readTalkLayout(layout.dataset.talkLayout);
      void chrome.storage.local.set({ [TALK_LAYOUT_KEY]: state.talkLayout });
      render();
      return;
    }
    const windowButton = target.closest("[data-talk-window]");
    if (windowButton) return talkCommand({ cmd: "talkWindow", minutes: Number(windowButton.dataset.talkWindow) });
    const filter = target.closest("[data-talk-filter]");
    if (filter) {
      const key = filter.dataset.talkFilter;
      return talkCommand({ cmd: "talkFilters", filters: { [key]: state.talk?.filters?.[key] !== true } });
    }
    // 구독자만일 때 구독 개월·구독 티어(추첨과 같은 값)
    const subTier = target.closest("[data-talk-sub-tier]");
    if (subTier) return talkCommand({ cmd: "talkFilters", filters: { subTier: subTier.dataset.talkSubTier } });
    const subMode = target.closest("[data-talk-sub-mode]");
    if (subMode) return talkCommand({ cmd: "talkFilters", filters: { subMonthMode: subMode.dataset.talkSubMode } });
    const subStep = target.closest("[data-talk-sub-step]");
    if (subStep) {
      const base = RAFFLE.normalizeFilters(state.talk?.filters);
      return talkCommand({ cmd: "talkFilters", filters: { subMonths: RAFFLE.clampSubMonths(base.subMonths + Number(subStep.dataset.talkSubStep)) } });
    }
    const clear = target.closest("#ctTalkedClear");
    if (clear) {
      if (!clear.dataset.armed) {
        clear.dataset.armed = "1";
        setText(clear, "한 번 더 누르면 지웁니다");
        setTimeout(() => {
          delete clear.dataset.armed;
          render();
        }, 3000);
        return;
      }
      delete clear.dataset.armed;
      return talkCommand({ cmd: "talkClearTalked" });
    }
    if (target.closest("#ctPickButton")) return talkCommand({ cmd: "talkPick", count: Number($("ctCount").value) || 1 });
    const end = target.closest("#ctEnd");
    if (end) {
      if (!confirmFirst(end)) return;
      return talkCommand({ cmd: "talkEnd" });
    }
    const remove = target.closest("[data-talk-remove]");
    if (remove) {
      hideHelp();
      return talkCommand({ cmd: "talkRemove", vid: Number(remove.dataset.talkRemove) });
    }
    const person = target.closest("#ctRecent li[data-vid]");
    if (person && !person.dataset.partner) return talkCommand({ cmd: "talkAdd", vid: Number(person.dataset.vid) });
  }

  $("ctSearch")?.addEventListener("input", () => renderTalkRecent(state.talk));
  // 마우스가 잠깐 벗어났다 돌아오는 것(칩 사이 틈·목록이 다시 그려짐)에 풀리지 않게 나갈 때는 0.4초 기다린다.
  let recentResume = 0;
  $("ctRecent")?.addEventListener("pointerenter", () => {
    clearTimeout(recentResume);
    if (state.recentPaused) return;
    state.recentPaused = true;
    renderTalkRecent(state.talk);
  });
  $("ctRecent")?.addEventListener("pointerleave", () => {
    clearTimeout(recentResume);
    recentResume = setTimeout(() => {
      state.recentPaused = false;
      renderTalkRecent(state.talk);
    }, 400);
  });

  // 대화 채팅 목록(리모컨 칸·OBS)이 맨 아래에 있는지 적어 둔다: 맨 아래면 새 채팅을 따라가고, 위로 올려 보는 동안은 그대로.
  document.addEventListener("scroll", (event) => {
    const list = event.target;
    if (!(list instanceof Element) || !list.matches(".ct-obs-scroll, .ct-room, [data-chats-key]")) return;
    if (!list.clientHeight) return; // 숨은 목록(접힘·떼어 둔 카드)은 자리를 재지 않는다
    list.dataset.stick = list.scrollHeight - list.scrollTop - list.clientHeight < 24 ? "1" : "0";
    // 투표자·당첨자 채팅 목록: 다시 그려도 이어지게 사람마다 기억한다(restoreChatLists).
    const saved = list.dataset.chatsKey ? chatListState.get(list.dataset.chatsKey) : null;
    if (saved) {
      saved.stick = list.dataset.stick === "1";
      saved.top = list.scrollTop;
      if (saved.stick) saved.jumpNew = null;
    }
    syncTalkJump(list); // 단톡방 '최신으로' 단추
  }, true);

  // ── 대화: OBS 창 ──────────────────────────────────────────────────────
  // 한 대화방(room): 실제 채팅방처럼 상대 채팅은 왼쪽(사람이 바뀌면 말풍선 위에 닉네임), 스트리머 채팅은 오른쪽, 시간 순.
  // 사람별 칸(cards): 상대마다 칸(닉네임 + 말풍선), 상대가 한 명이면 스트리머 채팅도 오른쪽에.
  // 채팅 목록은 창 높이를 채우고 넘치면 그 안에서 스크롤한다(sizeObsTalkLists). 채팅이 아직 없으면 점 세 개가 깜빡인다.
  // 닫기 단추로 그 사람과 대화를 끝낸다. 읽어 주기가 읽는 말풍선은 빛이 번지며 깜빡인다(markSpeaking).
  const TALK_ROOM_MAX = 150; // 대화방에 그리는 채팅 수(최근 것만)
  // 점 세 개 말풍선(채팅을 기다리는 중). 리모컨 1:1 칸은 li 로.
  function talkTypingBubble(tag = "p") {
    const bubble = el(tag, "ct-bubble ct-typing");
    bubble.setAttribute("aria-label", "채팅을 기다리는 중");
    bubble.append(el("i"), el("i"), el("i"));
    return bubble;
  }
  function talkTyping() {
    const bubble = el("p", "ct-bubble ct-typing");
    bubble.setAttribute("aria-label", "채팅을 기다리는 중");
    bubble.append(el("i"), el("i"), el("i"));
    const row = el("div", "ct-msg");
    row.append(bubble);
    return row;
  }
  function talkCloseButton(vid, label) {
    const close = el("button", "cr-obs-close is-small ct-obs-close");
    close.type = "button";
    close.innerHTML = X_ICON;
    close.dataset.talkRemove = String(vid);
    close.setAttribute("aria-label", label);
    return close;
  }
  // 채팅 줄(말풍선 목록)을 다시 채운다. 맨 아래를 보던 중이면 다시 맨 아래로, 위를 보던 중이면 그 자리.
  // latest: 단톡방이면 맨 끝 채팅({ key, name, text }) — '최신으로' 단추(talkJump)를 붙인다. 위로 올려 보는 동안 새 채팅이
  // 오면 단추가 그 채팅을 미리 보여 준다.
  function fillTalkList(list, rows, latest = null) {
    const stick = list.dataset.stick !== "0";
    const top = list.scrollTop;
    if (!latest) {
      list.replaceChildren(...rows);
      list.scrollTop = stick ? list.scrollHeight : top;
      return;
    }
    const jump = talkJump(list);
    list.replaceChildren(...rows, jump);
    if (!stick && list.dataset.latestKey && latest.key !== list.dataset.latestKey) list._jumpNew = latest;
    list.dataset.latestKey = latest.key;
    list.scrollTop = stick ? list.scrollHeight : top;
    syncTalkJump(list);
  }

  // ── 단톡방 '최신으로' 단추 ───────────────────────────────────────────────
  // 위로 올려 보는 동안 오른쪽 아래에 둥근 아래 화살표(lucide chevron-down). 그사이 새 채팅이 오면 목록 폭만큼 넓어져
  // '닉네임 채팅'을 미리 보여 준다. 누르면 맨 아래(최신)로. 목록 맨 끝의 높이 0 sticky 칸에 띄워 자리를 차지하지 않는다.
  const TALK_JUMP_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  function talkLatest(shown) {
    for (let i = shown.length - 1; i >= 0; i -= 1) {
      const { partner, chat } = shown[i];
      if (!chat) continue;
      const name = partner ? partner.name : state.channelName || "스트리머";
      const text = String(chat.msg || "").replace(/\{:[^:{}\s]{1,40}:\}/g, " (이모티콘) ").replace(/\s+/g, " ").trim();
      return { key: `${chat.time}:${partner ? partner.vid : "host"}`, name, text, partner, chat };
    }
    return { key: "", name: "", text: "", partner: null, chat: null };
  }
  function talkJump(list) {
    let jump = list.querySelector(":scope > .ct-jump");
    if (jump) return jump;
    jump = el(list.tagName === "UL" ? "li" : "div", "ct-jump");
    jump.setAttribute("role", "presentation");
    jump.hidden = true;
    const button = el("button", "ct-jump-btn");
    button.type = "button";
    jump.append(button);
    return jump;
  }
  function syncTalkJump(list) {
    const jump = list.querySelector(":scope > .ct-jump");
    if (!jump) return;
    const up = list.dataset.stick === "0";
    if (!up) list._jumpNew = null;
    jump.hidden = !up;
    const button = jump.firstElementChild;
    const preview = up ? list._jumpNew : null;
    // 닉네임·배지는 지금 상대 정보로(새 채팅이 온 뒤 배지가 늦게 채워져도 따라간다)
    const current = preview?.partner ? (state.talk?.partners || []).find((p) => p.vid === preview.partner.vid) || preview.partner : null;
    const sig = preview ? `p|${preview.key}|${current?.name || ""}|${(current?.badges || []).join(",")}` : "c";
    if (button.dataset.sig === sig) return;
    button.dataset.sig = sig;
    button.classList.toggle("is-preview", Boolean(preview));
    if (preview) {
      // 닉네임은 배지와 함께(대화 칸과 같은 voterNode), 채팅은 이모티콘 그림 그대로
      const name = current ? voterNode("strong", current, { allowReal: true }) : el("strong", "", preview.name);
      name.classList.add("ct-jump-name");
      const text = el("span", "ct-jump-text");
      text.append(...chatNodes(preview.chat?.msg || "", preview.chat?.emojis));
      button.replaceChildren(name, text);
      button.insertAdjacentHTML("beforeend", TALK_JUMP_ICON);
      button.setAttribute("aria-label", `새 채팅: ${preview.name} ${preview.text}. 눌러서 최신 채팅으로`);
    } else {
      button.innerHTML = TALK_JUMP_ICON;
      button.setAttribute("aria-label", "최신 채팅으로");
    }
  }
  document.addEventListener("click", (event) => {
    const button = event.target.closest?.(".ct-jump-btn");
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    const list = button.closest(".ct-room, .ct-obs-room, [data-chats-key]");
    if (!list) return;
    list.dataset.stick = "1";
    list._jumpNew = null;
    const saved = list.dataset.chatsKey ? chatListState.get(list.dataset.chatsKey) : null;
    if (saved) Object.assign(saved, { stick: true, jumpNew: null });
    list.scrollTop = list.scrollHeight; // ⚠ 부드럽게 내리면 내려가는 동안 '위로 올려 봄'으로 읽혀 단추가 다시 깜빡였다
    syncTalkJump(list);
  }, true);
  function talkBubble(chat, key) {
    const bubble = el("p", "ct-bubble");
    if (key) bubble.dataset.ttsKey = key;
    bubble.append(...chatNodes(chat.msg, chat.emojis));
    return bubble;
  }

  function renderObsTalk(card) {
    document.body.dataset.obsKind = "talk";
    document.body.dataset.obsLayout = "raffle";
    // ⚠ 리모컨 단추 이름(data-talk-layout)과 다르게: 같으면 클릭 처리의 closest 가 body 를 잡아 OBS 창의 아무 클릭이나
    //   모양 바꾸기로 처리했다(닫기 단추가 듣지 않았다).
    document.body.dataset.obsTalkLayout = state.talkLayout;
    removeObsPopover();
    const talk = state.talk;
    const partners = talk?.partners || [];
    if (!partners.length) {
      card.dataset.key = "";
      card.replaceChildren(el("p", "cp-obs-idle", state.obsBg === "chroma" ? "" : "대화 상대를 고르면 여기에 보입니다"));
      return;
    }
    const layout = state.talkLayout;
    swapObsCard(card, `talk:${talk.id}:${layout}`, () => {
      const top = el("div", "cp-obs-top");
      // 'N명'은 단추(단톡방 사람 줄 접기·펴기)
      const count = el("button", "cp-obs-count");
      count.type = "button";
      top.append(el("h1", "cp-obs-title"), count);
      if (layout === "room") {
        const people = el("div", "ct-obs-people");
        const list = el("div", "ct-obs-room ct-obs-scroll");
        card.replaceChildren(top, people, list);
      } else card.replaceChildren(top, el("div", "ct-obs-partners"));
    });
    setText(card.querySelector(".cp-obs-title"), talkObsTitle(partners));
    const count = card.querySelector(".cp-obs-count");
    setRolling(count, `${partners.length}명`);
    count.hidden = partners.length === 1;
    // 단톡방: 'N명'을 누르면 사람 줄을 접고 편다(한 명이면 'N명'이 없으니 늘 편다).
    const foldable = layout === "room" && partners.length > 1;
    const folded = foldable && state.talkPeopleFold;
    count.classList.toggle("is-fold-toggle", foldable);
    count.disabled = !foldable;
    if (foldable) {
      count.dataset.obsCtl = "talkPeopleFold";
      count.setAttribute("aria-expanded", String(!folded));
      count.dataset.help = folded ? "눌러서 대화 상대 목록 펼치기" : "눌러서 대화 상대 목록 접기";
    } else {
      delete count.dataset.obsCtl;
      count.removeAttribute("aria-expanded");
      delete count.dataset.help;
    }
    const people = card.querySelector(".ct-obs-people");
    if (people) people.hidden = folded;
    const fresh = state.talkObsSeen !== `${talk.id}:${talk.pickSeq}`;
    state.talkObsSeen = `${talk.id}:${talk.pickSeq}`;
    if (layout === "room") renderObsTalkRoom(card, talk, fresh);
    else renderObsTalkCards(card, talk, fresh);
    markSpeaking();
    if (!state.obsSized && state.obsOptsLoaded) {
      state.obsSized = true;
      requestAnimationFrame(sizeObsWindowOnce);
    }
  }

  function renderObsTalkRoom(card, talk, fresh) {
    const partners = talk.partners;
    // 위쪽 사람 줄: 색 점 + 닉네임 + 닫기(그 사람과 대화 끝내기)
    const people = card.querySelector(".ct-obs-people");
    const peopleSig = `${state.obsBg}|${partners.map((p) => `${p.vid}:${p.name}`).join(",")}`;
    if (people.dataset.sig !== peopleSig) {
      people.dataset.sig = peopleSig;
      people.replaceChildren(...partners.map((partner) => {
        const chip = el("span", `ct-obs-person${fresh && partner.fresh ? " is-fresh" : ""}`);
        chip.dataset.vid = String(partner.vid);
        chip.style.setProperty("--talk-color", talkColor(talk, partner.vid));
        const name = voterNode("span", partner, { allowReal: true });
        name.classList.add("ct-obs-person-name");
        chip.append(name, talkCountNode(), talkCloseButton(partner.vid, `${partner.name}님과 대화 끝내기`));
        return chip;
      }));
    }
    for (const partner of partners) setTalkCount(people.querySelector(`.ct-obs-person[data-vid="${CSS.escape(String(partner.vid))}"]`), partner.chats.length);
    const list = card.querySelector(".ct-obs-room");
    const items = talkRoomItems(talk);
    const shown = items.slice(-TALK_ROOM_MAX);
    const last = shown[shown.length - 1];
    const sig = `${state.obsBg}|${partners.map((p) => p.vid).join(",")}|${items.length}|${last ? last.time : 0}`;
    if (list.dataset.sig === sig) {
      syncTalkJump(list);
      return;
    }
    list.dataset.sig = sig;
    if (!shown.length) {
      fillTalkList(list, [talkTyping()]);
      return;
    }
    const rows = [];
    let prev = undefined;
    for (const { partner, chat, left, event } of shown) {
      if (event) {
        rows.push(talkEventRow("div", event));
        prev = undefined;
        continue;
      }
      const row = el("div", `ct-msg${partner ? "" : " is-host"}${left ? " is-left" : ""}`);
      if (partner) {
        const who = left ? `left:${partner.vid}` : partner.vid;
        row.style.setProperty("--talk-color", left ? TALK_LEFT_COLOR : talkColor(talk, partner.vid));
        // 사람이 바뀔 때만 말풍선 위에 닉네임(같은 사람이 이어 말하면 말풍선만).
        if (prev !== who) {
          const name = voterNode("div", partner, { allowReal: true });
          name.classList.add("ct-msg-name");
          row.append(name);
        }
        row.append(talkBubble(chat, ttsChatKey(talk.id, partner.vid, chat.time)));
        prev = who;
      } else {
        row.append(talkBubble(chat, ttsChatKey(talk.id, "host", chat.time)));
        prev = "host";
      }
      rows.push(row);
    }
    fillTalkList(list, rows, talkLatest(shown));
  }

  function renderObsTalkCards(card, talk, fresh) {
    const partners = talk.partners;
    const box = card.querySelector(".ct-obs-partners");
    const single = partners.length === 1;
    // 칸 수: 사람 수(2명까지 2칸, 5명부터 3칸)와 창 폭(칸마다 220px 정도) 중 작은 것. ⚠ 좁은 창에서 두 칸이면 칸이 너무 좁아
    //   닉네임·말풍선이 한두 글자씩 줄바꿈되었다.
    const fitCols = Math.max(1, Math.floor(window.innerWidth / obsZoom() / 220));
    const cols = Math.max(1, Math.min(partners.length, partners.length > 4 ? 3 : 2, fitCols));
    const sig = `${state.obsBg}|${cols}|${partners.map((p) => `${p.vid}:${p.chats.length}`).join(",")}|${single ? (talk.host || []).length : ""}`;
    if (box.dataset.sig === sig) return;
    box.dataset.sig = sig;
    box.style.setProperty("--cols", String(cols));
    box.classList.toggle("is-single", single);
    // 칸은 상대마다 한 번 만들고 채팅 목록만 다시 채운다(스크롤 자리를 지키게).
    const keep = new Map([...box.children].map((node) => [node.dataset.vid, node]));
    const order = partners.map((partner) => {
      let node = keep.get(String(partner.vid));
      if (!node) {
        node = el("div", `ct-obs-partner${fresh && partner.fresh ? " is-fresh" : ""}`);
        node.dataset.vid = String(partner.vid);
        const name = voterNode("div", partner, { allowReal: true });
        name.classList.add("ct-obs-name");
        node.append(talkCloseButton(partner.vid, `${partner.name}님과 대화 끝내기`), name, el("div", "ct-obs-chats ct-obs-scroll"));
      }
      keep.delete(String(partner.vid));
      node.style.setProperty("--talk-color", talkColor(talk, partner.vid));
      const items = partner.chats.map((chat) => ({ host: false, chat }));
      if (single) for (const chat of talk.host || []) items.push({ host: true, chat });
      items.sort((a, b) => a.chat.time - b.chat.time);
      const rows = items.slice(-TALK_ROOM_MAX).map(({ host, chat }) => {
        const row = el("div", `ct-msg${host ? " is-host" : ""}`);
        row.append(talkBubble(chat, ttsChatKey(talk.id, host ? "host" : partner.vid, chat.time)));
        return row;
      });
      fillTalkList(node.querySelector(".ct-obs-chats"), rows.length ? rows : [talkTyping()]);
      return node;
    });
    for (const node of keep.values()) node.remove();
    order.forEach((node, index) => {
      if (box.children[index] !== node) box.insertBefore(node, box.children[index] || null);
    });
  }

  // 대화 채팅 목록 높이: 창(조작 줄 위)에 남는 높이를 목록에 나눠 준다(사람별 칸은 줄 수로 나눈다).
  // 가장 작게 두고 카드 아래 남는 높이를 재어 더한다. 값은 카드(#cpObsCard)에 달아 새로 생긴 칸도 같은 높이.
  const TALK_SCROLL_MIN = 96;
  function sizeObsTalkLists(main) {
    const card = $("cpObsCard");
    const lists = [...(card?.querySelectorAll(".ct-obs-scroll") || [])];
    if (!lists.length) {
      card?.style.removeProperty("--ct-scroll-h");
      return;
    }
    const base = state.obsScale / 100;
    setObsMainZoom(base);
    const box = card.querySelector(".ct-obs-partners");
    const cols = box ? Math.max(1, Number(box.style.getPropertyValue("--cols")) || 1) : 1;
    const rows = Math.ceil(lists.length / cols);
    card.style.setProperty("--ct-scroll-h", `${TALK_SCROLL_MIN}px`);
    const spare = obsViewHeight() - (card.getBoundingClientRect().bottom + 16 * base);
    card.style.setProperty("--ct-scroll-h", `${TALK_SCROLL_MIN + Math.max(0, Math.floor(spare / base / rows))}px`);
    for (const list of lists) if (list.dataset.stick !== "0") list.scrollTop = list.scrollHeight;
  }

  // ── 읽어 주기(TTS): 브라우저 내장 음성(speechSynthesis), 리모컨 창에서만 ──────────────
  // 켜고 끄기는 투표(투표자 채팅 카드)·추첨(당첨자)·대화(상대) 따로. 채팅만 읽고 닉네임은 읽지 않는다.
  // 대화는 처음부터 켬(저장값이 false 일 때만 끔), 투표·추첨은 처음에 끔.
  // 새로 들어온 채팅만 읽는다(지난 채팅은 읽지 않는다). 밀리면 오래된 것부터 버린다(5개까지 기다림).
  const TTS_KEY = "cheeseChatTts";
  const TTS_QUEUE_MAX = 5;
  const TTS_TEXT_MAX = 120;
  // 투표·추첨 스위치는 'OBS 창에 띄운 카드'의 채팅을 읽는다. 리모컨 카드의 🔊 로 켠 사람은 스위치와 상관없이 읽는다.
  const TTS_SOURCE_TEXT = { talk: "대화 상대 채팅", raffle: "OBS 에 띄운 당첨자 카드 채팅", poll: "OBS 에 띄운 투표자 채팅 카드" };
  function readTts(value) {
    const src = value && typeof value === "object" ? value : {};
    const sources = src.sources && typeof src.sources === "object" ? src.sources : {};
    const rate = Math.round(Number(src.rate) * 10) / 10;
    const volume = Math.round(Number(src.volume) * 100) / 100;
    // 예전 모양({ on, sources })에서 전체 스위치를 꺼 두었으면 모두 끈 것으로 읽는다.
    const off = src.on === false;
    return {
      sources: { talk: !off && sources.talk !== false, raffle: !off && sources.raffle === true, poll: !off && sources.poll === true },
      // 투표·추첨 탭 스위치: OBS 에 띄운 카드 채팅을 읽을지(기본 켬, 끄면 그 탭 자동 읽기를 모두 멈춘다 — 새 당첨자도).
      // ⚠ sources.raffle·poll 은 예전 스위치(기본 끔) 값이라 쓰지 않는다(저장값이 false 로 남아 있을 수 있다).
      cards: { raffle: src.cards?.raffle !== false, poll: src.cards?.poll !== false },
      voice: typeof src.voice === "string" ? src.voice.slice(0, 200) : "",
      multi: src.multi !== false,
      rate: Number.isFinite(rate) ? Math.min(2, Math.max(0.5, rate)) : 1,
      volume: Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : 1,
      // 욕설 '삐'(기본 켬), 스트리머가 직접 추가한 말(beepAdd), 그 가운데 끈 말(beepOff). 기본 목록은 늘 켬.
      beep: src.beep !== false,
      beepAdd: ttsBeepList(src.beepAdd),
      beepOff: ttsBeepList(src.beepOff),
    };
  }
  function ttsBeepRules() {
    // 끄기는 직접 추가한 말에만(기본 목록은 화면에 없어 끌 수 없다 — 예전에 끈 값이 남아 있어도 무시)
    return state.tts.beep ? { add: state.tts.beepAdd, off: state.tts.beepOff.filter((w) => state.tts.beepAdd.includes(w)) } : null;
  }
  // primed: 처음 받은 상태의 채팅은 읽지 않고 읽은 것으로 둔다(창을 열 때 지난 채팅을 몰아 읽지 않게).
  // people: 리모컨 당첨자·투표자 카드의 🔊 로 켠 사람(이 리모컨 창에서만, 저장하지 않음).
  // focus: OBS 창에 띄운 카드의 사람들(종류마다 줄바꿈으로 이은 키·받은 시각). OBS 창이 2초마다 알리고, 6초 넘게 없으면 닫힌 것으로 본다.
  const tts = { primed: false, seen: new Set(), queue: [], speaking: false, preview: false, slotsOpen: false, current: "", run: 0,
    people: { raffle: new Set(), poll: new Set() }, focus: { raffle: { key: "", at: 0 }, poll: { key: "", at: 0 } } };
  const TTS_FOCUS_STALE_MS = 6000;
  const ttsRafflePerson = (raffle, winner) => `${raffle.id}:${winnerKey(winner)}`;
  const ttsPollPerson = (snap, vid) => `${snap.id}:${vid}`;
  // 대화 상대마다 나눠 준 목소리 칸 번호(대화 id 가 바뀌면 새로). vid → 칸 번호
  const ttsAssign = { talkId: "", map: new Map() };

  function saveTts() {
    void chrome.storage.local.set({ [TTS_KEY]: state.tts });
  }
  // 탭(talk | raffle | poll) 읽어 주기 스위치 값. 대화는 sources.talk, 투표·추첨은 cards.
  function ttsSourceOn(source) {
    return source === "talk" ? state.tts.sources.talk === true : state.tts.cards?.[source] !== false;
  }
  function setTtsSourceOn(source, on) {
    if (source === "talk") state.tts.sources.talk = on;
    else state.tts.cards = { ...(state.tts.cards || {}), [source]: on };
  }

  // 이 컴퓨터 안의 목소리만(localService) 쓴다. ⚠ Google 한국의 같은 온라인 목소리는 읽을 글자를 서버로 보내 소리를 만든다
  //   → 채팅 글자가 밖으로 나가므로 목록·자동·나눠 주기에서 모두 뺀다(목소리를 정하지 않으면 브라우저가 온라인 목소리를
  //   고를 수 있어, 한국어 목소리가 없으면 읽지 않는다).
  // 발음이 나은 순서(실기기에서 들어 본 결과): 유나(macOS)·Heami(Windows) → Eddy·Flo·Reed·Rocko·Shelley. 나머지는 그 뒤.
  const TTS_VOICE_PREFS = [
    { re: /^(Yuna|유나)/i, label: "유나" },
    { re: /Heami/i, label: "Heami" },
    { re: /^Eddy/i, label: "Eddy" },
    { re: /^Flo\b/i, label: "Flo" },
    { re: /^Reed/i, label: "Reed" },
    { re: /^Rocko/i, label: "Rocko" },
    { re: /^Shelley/i, label: "Shelley" },
  ];
  const TTS_PRIMARY = 2; // 앞의 두 목소리(유나·Heami — 보통 운영 체제마다 하나)는 높낮이를 바꿔 여러 사람에 나눠 쓴다
  function ttsRank(voice) {
    const index = TTS_VOICE_PREFS.findIndex((pref) => pref.re.test(voice.name));
    return index < 0 ? TTS_VOICE_PREFS.length : index;
  }
  function ttsVoices() {
    const all = globalThis.speechSynthesis?.getVoices?.() || [];
    const list = all.filter((voice) => /^ko/i.test(voice.lang) && voice.localService !== false);
    // 같은 목소리의 고음질판(향상됨·Enhanced·Premium)을 앞에.
    const quality = (voice) => (/(enhanced|premium|향상|고급)/i.test(voice.name) ? 0 : 1);
    return list.sort((a, b) => ttsRank(a) - ttsRank(b) || quality(a) - quality(b) || a.name.localeCompare(b.name));
  }
  // AI 목소리(Supertonic 3, chatTtsBuiltin.js): 받아 두었으면 목록 맨 위·자동·나눠 주기 앞에 둔다. 저장값은 'st:F1' 꼴.
  const BUILTIN = globalThis.CheeseBuiltinTts || null;
  const BUILTIN_VOICES = new Map((BUILTIN?.VOICES || []).map((id) => [id, { builtin: id, name: id, voiceURI: `st:${id}`, lang: "ko-KR" }]));
  function builtinOn() {
    return BUILTIN?.state.installed === true;
  }
  function ttsHasVoice() {
    return builtinOn() || (!!globalThis.speechSynthesis && ttsVoices().length > 0);
  }
  function ttsVoiceLabel(voice) {
    if (!voice) return "기본";
    if (voice.builtin) return `AI ${BUILTIN.voiceLabel(voice.builtin)}`;
    const pref = TTS_VOICE_PREFS.find((item) => item.re.test(voice.name));
    return pref ? pref.label : voice.name.replace(/\s*\(.*\)\s*$/, "");
  }
  function ttsSystemBase() {
    const voices = ttsVoices();
    return voices.find((voice) => voice.voiceURI === state.tts.voice) || voices[0] || null;
  }
  function ttsBaseVoice() {
    if (builtinOn()) {
      const chosen = state.tts.voice;
      if (!chosen) return BUILTIN_VOICES.get("F1");
      if (chosen.startsWith("st:")) return BUILTIN_VOICES.get(chosen.slice(3)) || BUILTIN_VOICES.get("F1");
    }
    return ttsSystemBase();
  }

  // 대화 상대에게 나눠 줄 목소리 칸: 고른 목소리(보통 유나)를 높낮이만 바꿔(보통 → 높게 → 낮게) 먼저,
  // 모자라면 Eddy·Flo·Reed·Rocko·Shelley(보통 → 높게), 그다음 더 높게·더 낮게, 마지막에 그 밖의 한국어 목소리.
  const TTS_PITCH_TEXT = new Map([[1, ""], [1.3, " 높게"], [0.75, " 낮게"], [1.55, " 더 높게"], [0.6, " 더 낮게"]]);
  function ttsVoicePool() {
    const system = ttsSystemPool();
    if (!builtinOn()) return system;
    // AI 목소리 10개(고른 AI 목소리 먼저, 나머지는 여성·남성 번갈아). 컴퓨터 목소리를 골랐으면 컴퓨터 목소리 칸이 먼저.
    const chosen = ttsBaseVoice();
    const order = chosen?.builtin ? [chosen.builtin, ...BUILTIN.VOICES.filter((id) => id !== chosen.builtin)] : BUILTIN.VOICES;
    const builtin = order.map((id) => ({ voice: BUILTIN_VOICES.get(id), pitch: 1, label: ttsVoiceLabel(BUILTIN_VOICES.get(id)) }));
    return chosen?.builtin ? [...builtin, ...system] : [...system, ...builtin];
  }
  function ttsSystemPool() {
    const voices = ttsVoices();
    if (!voices.length) return [];
    const base = ttsSystemBase();
    const byRank = new Map();
    for (const voice of voices) {
      const rank = ttsRank(voice);
      if (rank < TTS_VOICE_PREFS.length && !byRank.has(rank)) byRank.set(rank, voice);
    }
    const primaries = [];
    if (base) primaries.push(base);
    for (let rank = 0; rank < TTS_PRIMARY; rank += 1) {
      const voice = byRank.get(rank);
      if (voice && !primaries.some((item) => ttsRank(item) === rank)) primaries.push(voice);
    }
    const secondaries = [...byRank.entries()].filter(([rank, voice]) => rank >= TTS_PRIMARY && !primaries.includes(voice)).map(([, voice]) => voice);
    const slots = [];
    const add = (voice, pitch) => slots.push({ voice, pitch, label: `${ttsVoiceLabel(voice)}${TTS_PITCH_TEXT.get(pitch) || ""}` });
    const firsts = primaries.length ? primaries : [null];
    for (const pitch of [1, 1.3, 0.75]) for (const voice of firsts) add(voice, pitch);
    for (const pitch of [1, 1.3]) for (const voice of secondaries) add(voice, pitch);
    for (const pitch of [1.55, 0.6]) for (const voice of firsts) add(voice, pitch);
    for (const voice of voices) if (ttsRank(voice) >= TTS_VOICE_PREFS.length && !primaries.includes(voice)) add(voice, 1);
    return slots;
  }

  // 지금 대화 상대에게 목소리 칸을 나눠 준다(정한 순서대로, 다른 상대가 쓰지 않는 가장 앞 칸). 빠진 상대 칸은 비운다.
  function ttsAssignPartners(talk) {
    if (!talk) return;
    if (ttsAssign.talkId !== talk.id) {
      ttsAssign.talkId = talk.id;
      ttsAssign.map.clear();
    }
    const vids = new Set(talk.partners.map((partner) => partner.vid));
    for (const vid of [...ttsAssign.map.keys()]) if (!vids.has(vid)) ttsAssign.map.delete(vid);
    const size = Math.max(1, ttsVoicePool().length);
    for (const partner of talk.partners) {
      if (ttsAssign.map.has(partner.vid)) continue;
      const used = new Set(ttsAssign.map.values());
      let slot = 0;
      while (used.has(slot) && slot < size - 1) slot += 1;
      ttsAssign.map.set(partner.vid, used.has(slot) ? ttsAssign.map.size % size : slot);
    }
  }
  function ttsSlotOf(vid) {
    const pool = ttsVoicePool();
    if (!state.tts.multi || !pool.length) return { voice: ttsBaseVoice(), pitch: 1, label: ttsVoiceLabel(ttsBaseVoice()) };
    return pool[(ttsAssign.map.get(vid) ?? 0) % pool.length];
  }
  // 목소리 섞기: 상대마다 서로 다른 칸을 무작위로 다시 나눠 준다(칸이 모자라면 겹친다). 지금과 같으면 몇 번 더 섞는다.
  function ttsShuffleVoices(talk) {
    const size = ttsVoicePool().length;
    const vids = talk.partners.map((partner) => partner.vid);
    if (size < 2 || vids.length < 1) return;
    const before = vids.map((vid) => ttsAssign.map.get(vid)).join();
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const order = [...Array(size).keys()];
      for (let i = order.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
      vids.forEach((vid, index) => ttsAssign.map.set(vid, order[index % size]));
      if (vids.map((vid) => ttsAssign.map.get(vid)).join() !== before) break;
    }
  }

  // 다시 듣기: 그 채팅을 바로 읽는다(읽던 것은 넘기고, 기다리던 채팅은 그대로 뒤에). 대화 상대 목소리 그대로.
  function ttsReplay(key) {
    const talk = state.talk;
    if (!key || !ttsHasVoice()) return false;
    // 투표자·당첨자 카드 말풍선(키 = 사람@시각): 리모컨·OBS 카드에서 눌러 다시 읽는다.
    const personChat = ttsFindPersonChat(key);
    if (personChat) return ttsSayAgain(key, personChat.msg);
    if (!talk) return false;
    const hostChat = (talk.host || []).find((item) => ttsChatKey(talk.id, "host", item.time) === key);
    if (hostChat) {
      const text = ttsCleanText(hostChat.msg, ttsBeepRules());
      if (!text) return false;
      tts.queue.unshift({ text, voice: ttsBaseVoice(), pitch: 1, key });
      if (tts.speaking) ttsSkip();
      else ttsNext();
      return true;
    }
    for (const partner of talk.partners) {
      const chat = partner.chats.find((item) => ttsChatKey(talk.id, partner.vid, item.time) === key);
      if (!chat) continue;
      const text = ttsCleanText(chat.msg, ttsBeepRules());
      if (!text) return false;
      const slot = ttsSlotOf(partner.vid);
      tts.queue.unshift({ text, voice: slot.voice, pitch: slot.pitch, key });
      if (tts.speaking) ttsSkip();
      else ttsNext();
      return true;
    }
    return false;
  }

  // 대화 칸 목소리 칩: 다음 칸으로(다른 상대가 쓰는 칸은 건너뛴다).
  function ttsNextSlot(vid) {
    const size = ttsVoicePool().length;
    if (size < 2) return;
    const used = new Set([...ttsAssign.map.entries()].filter(([key]) => key !== vid).map(([, slot]) => slot));
    let slot = ttsAssign.map.get(vid) ?? 0;
    for (let i = 0; i < size; i += 1) {
      slot = (slot + 1) % size;
      if (!used.has(slot)) break;
    }
    ttsAssign.map.set(vid, slot);
  }

  // ── 채팅 자음·모음 글자를 읽을 수 있는 소리로(컴퓨터 목소리·AI 목소리 공통) ── tts-jamo-start
  // 낱자(ㅋ·ㅑ 등)를 그대로 넘기면 목소리가 '키읔'처럼 이름으로 읽거나, AI 목소리는 낱자를 하나씩 끊어 읽는다.
  // - 자음 줄임말: 긴 것부터 맞춘다(ㄹㅇㅋㅋ → 레알 + 크크). 사전에 없는 자음은 이름으로 읽는다(ㅅㅂ → 시옷 비읍).
  // - 웃음·울음(ㅋ·ㅎ·ㅠ·ㅜ …)은 5개까지. ㅎ 은 '헤'(AI 목소리는 '흐'를 숨소리로만 내 거의 들리지 않는다).
  // - 늘인 글자: 앞 글자와 같은 소리의 모음이 이어지면 늘인 소리로. 한 글자 감탄(캬ㅑㅑㅑ)은 두 번(캬아아),
  //   모음 글자(아ㅏㅏㅏ)·낱말 끝(그렇지ㅣㅣㅣ)은 한 번 + 물결(아아~·그렇지이~). 물결은 컴퓨터 목소리가 읽지 않는다.
  //   소리가 다르면(배고파ㅠㅠ) 따로 읽는다(배고파 유유). 모음만 있으면 ㅔ → 네(ㅔㅔ → 네네), ㅖ → 예.
  const TTS_JAMO_WORDS = [
    ["ㅎㄷㄷ", "후덜덜"], ["ㄴㅇㅅ", "나이스"], ["ㅍㅇㅌ", "파이팅"], ["ㄱㅇㅇ", "귀여워"], ["ㅂㄷ", "부들"], ["ㅁㅇ", "모야"], ["ㄹㅇ", "레알"], ["ㅇㅋ", "오케이"], ["ㅇㅇ", "응응"],
    ["ㄱㄱ", "고고"], ["ㄴㄴ", "노노"], ["ㄷㄷ", "덜덜"], ["ㅇㅈ", "인정"], ["ㄱㅅ", "감사"], ["ㅈㅅ", "죄송"], ["ㅊㅋ", "축하"],
    ["ㅅㄱ", "수고"], ["ㅎㅇ", "하이"], ["ㅂㅂ", "바이바이"], ["ㅃㅇ", "빠이"], ["ㄱㅊ", "괜찮아"], ["ㅇㅎ", "아하"],
  ];
  const TTS_JAMO_ONE = { "ㅋ": "크", "ㅎ": "헤", "ㄷ": "덜", "ㅇ": "응", "ㅊ": "축" };
  // 자음 이름(겹받침 낱자 ㄳ·ㄺ … 는 읽지 않는다)
  const TTS_JAMO_NAME = {
    "ㄱ": "기역", "ㄲ": "쌍기역", "ㄴ": "니은", "ㄷ": "디귿", "ㄸ": "쌍디귿", "ㄹ": "리을", "ㅁ": "미음", "ㅂ": "비읍", "ㅃ": "쌍비읍",
    "ㅅ": "시옷", "ㅆ": "쌍시옷", "ㅈ": "지읒", "ㅉ": "쌍지읒", "ㅌ": "티읕", "ㅍ": "피읖",
  };
  const TTS_JAMO_MAX = 5;
  // 중성 21개(ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ) → 늘일 때 남는 소리(반모음을 뺀 모음, ㅐ·ㅔ 는 같은 소리로)
  const TTS_VOWEL_TAIL = [0, 5, 0, 5, 4, 5, 4, 5, 8, 0, 5, 5, 8, 13, 4, 5, 20, 13, 18, 20, 20];
  const ttsVowelSyllable = (vowel) => String.fromCharCode(0xac00 + 11 * 588 + vowel * 28); // ㅇ + 모음
  const ttsVowelAlone = (vowel) => (vowel === 5 ? "네" : ttsVowelSyllable(vowel));
  const TTS_HEART = /[♡♥❣❤\u{1F493}\u{1F495}-\u{1F49F}\u{1F5A4}\u{1F90D}\u{1F90E}\u{1F9E1}\u{1FA75}-\u{1FA77}]️?/gu;
  // 치지직 기본 이모티콘 {:d_N:} 읽는 말. <laugh> 는 Supertonic 3 표현 태그(웃음소리).
  // <tear> 는 공식 목록(laugh·breath·sigh)에 없지만 들어 보면 <sigh> 보다 울음소리에 가깝다.
  // 태그는 AI 목소리만 쓴다(컴퓨터 목소리는 ttsPlainText 로 뺀다).
  const TTS_EMOTICON = {
    d_53: "사랑해~!", d_54: "박수", d_108: "으흐흐,", d_109: "야호", d_57: "드가자아~!", d_56: "제바알~!", d_58: "<tear><tear><tear>..",
    d_42: "둠칫둠칫", d_43: "둠칫둠칫", d_59: "둠칫둠칫", d_44: "<laugh><laugh><laugh>~",
    d_75: "와~!", d_76: "캬~!", d_84: "그저... 빛..!",
  };
  // 채널 이모티콘은 이름에 clap·qkrtn(영문 자판으로 친 '박수')이 들어가면 박수, love·사랑이 들어가면 '사랑해~!'.
  // 나머지는 읽지 않는다.
  const ttsEmoticon = (name) => TTS_EMOTICON[name] || (/clap|qkrtn|박수/i.test(name) ? "박수" : /love|사랑/i.test(name) ? "사랑해~!" : "");
  // 이어 붙인 이모티콘은 같은 말이 이어지면 한 번만({:d_109:}{:d_109:} → 야호).
  function ttsEmoticonRun(run) {
    const words = [];
    for (const [, name] of run.matchAll(/\{:([^:{}\s]{1,40}):\}/g)) {
      const word = ttsEmoticon(name);
      if (word && word !== words[words.length - 1]) words.push(word);
    }
    return ` ${words.join(" ")} `;
  }
  // 컴퓨터 목소리용: 표현 태그를 빼고, 글자가 남지 않으면 읽지 않는다.
  function ttsPlainText(text) {
    const value = String(text || "").replace(/<[a-z]+>/g, " ").replace(/\s+/g, " ").trim();
    return /[\p{L}\p{N}]/u.test(value) ? value : "";
  }

  function ttsJamoConsonants(run) {
    const out = [];
    let laugh = 0;
    let names = 0;
    for (let i = 0; i < run.length; ) {
      const word = TTS_JAMO_WORDS.find(([jamo]) => run.startsWith(jamo, i));
      if (word) {
        out.push(word[1]);
        i += word[0].length;
        laugh = 0;
        continue;
      }
      const ch = run[i];
      i += 1;
      const one = TTS_JAMO_ONE[ch];
      if (one) {
        laugh = one === "크" || one === "헤" ? laugh + 1 : 0;
        if (laugh <= TTS_JAMO_MAX) out.push(one);
      } else if (TTS_JAMO_NAME[ch] && names < TTS_JAMO_MAX) {
        names += 1;
        laugh = 0;
        out.push(` ${TTS_JAMO_NAME[ch]} `);
      }
    }
    return out.join("");
  }

  function ttsSpeakableJamo(text) {
    return text.replace(/([가-힣]?)([ㄱ-ㅎ]+|[ㅏ-ㅣ]+)/g, (all, before, run, offset, whole) => {
      if (run.charCodeAt(0) <= 0x314e) return `${before}${before ? " " : ""}${ttsJamoConsonants(run)} `;
      const vowels = [...run].map((ch) => ch.charCodeAt(0) - 0x314f);
      if (before) {
        const code = before.charCodeAt(0) - 0xac00;
        const tail = TTS_VOWEL_TAIL[Math.floor(code / 28) % 21];
        if (code % 28 === 0 && vowels.every((vowel) => TTS_VOWEL_TAIL[vowel] === tail)) {
          const long = ttsVowelSyllable(tail);
          const alone = !/[가-힣]/.test(whole[offset - 1] || "");
          // 초성 ㅇ(아·와)이 아닌 한 글자 감탄만 두 번 늘인다.
          return alone && Math.floor(code / 588) !== 11 ? `${before}${long}${long}` : `${before}${long}~`;
        }
      }
      return `${before}${before ? " " : ""}${vowels.slice(0, TTS_JAMO_MAX).map(ttsVowelAlone).join("")} `;
    });
  }

  // ── 숫자·영문 약자를 한국어 읽기로 ──
  // - 정수는 한자어로(8185 → 팔천백팔십오, 10000 → 만, 100000000 → 일억). 쉼표 자리 구분(1,500)도.
  //   0 으로 시작(010)·같은 숫자만 셋 이상(777)·17자리 넘으면 한 자씩(영일영·칠칠칠).
  // - 소수 1.2 → 일점이, % → 퍼센트. 날짜 2026-05-28 → 이천이십육년 오월 이십팔일(6월 유월·10월 시월). 시각 12:30 → 열두 시 삼십분.
  // - 개·명·살·시·마리 같은 단위 앞 1~99 는 고유어(3개 → 세 개, 12시 → 열두 시). 3개월·10대처럼 한자어로 읽는 단위는 그대로.
  // - 영문 대문자 약자(2~4자, S&P 처럼 & 로 이은 것)는 글자 이름(MVP → 엠브이피, S&P → 에스앤피). LOL → 롤, OK → 오케이.
  //   소문자·섞인 영어 낱말은 그대로 둔다(영어 발음으로 읽는다). 다만 wwe·ufc 처럼 약자로만 쓰는 말은 소문자여도 약자로.
  const TTS_DIGIT = ["영", "일", "이", "삼", "사", "오", "육", "칠", "팔", "구"];
  const TTS_SMALL_UNIT = ["", "십", "백", "천"];
  const TTS_BIG_UNIT = ["", "만", "억", "조"];
  const TTS_NATIVE_ONES = ["", "한", "두", "세", "네", "다섯", "여섯", "일곱", "여덟", "아홉"];
  const TTS_NATIVE_TENS = ["", "열", "스물", "서른", "마흔", "쉰", "예순", "일흔", "여든", "아흔"];
  const TTS_NATIVE_COUNTER = /^\s?(?:개(?!월)|명(?!예|단|령)|살(?!짝)|마리|시간|시(?!즌|리즈|작|청|합|험|대|각|간|민|장|급)|잔(?!액)|병(?!원|맛)|권|장(?!면|난|르)|판(?!매|정)|곡|가지|군데|사람|송이|그루|켤레|배(?!달|송|경|추|구|틀|우|열|치|터|포|당|낭|신|려|출|심|럭|너|팅|급))/; // 5배 → 다섯 배(배달·배송 같은 낱말은 빼고)
  const TTS_LETTER = {
    A: "에이", B: "비", C: "씨", D: "디", E: "이", F: "에프", G: "지", H: "에이치", I: "아이", J: "제이", K: "케이", L: "엘", M: "엠",
    N: "엔", O: "오", P: "피", Q: "큐", R: "알", S: "에스", T: "티", U: "유", V: "브이", W: "더블유", X: "엑스", Y: "와이", Z: "지",
  };
  // 대문자로 친 낱말 중 글자 이름이 아니라 낱말로 읽는 것(GOAT → 고트, 글자 이름이면 지오에이티).
  const TTS_ABBR = {
    LOL: "롤", OK: "오케이", GOAT: "고트", NICE: "나이스", LOVE: "러브", COOL: "쿨", FOX: "폭스", BRO: "브로",
  };
  // 대소문자 상관없이 낱말로 읽는 약자(pubg → 펍지, Gen.G → 젠지).
  const TTS_WORD_ABBR = { pubg: "펍지", wow: "와우", gg: "지지", tvn: "티비엔", qna: "큐앤에이", nikke: "니케", geng: "젠지", "gen.g": "젠지", ayo: "에이요" };
  const TTS_WORD_ABBR_RE = /(?<![A-Za-z])(pubg|wow|gg|tvn|qna|nikke|gen\.?g|ayo)(?![A-Za-z])/gi;
  // 소문자로 쳐도 약자로 읽는 말(wwe → 더블유더블유이, ufc → 유에프씨, t1 → 티원). 영어 낱말과 겹치지 않는 것만.
  const TTS_LOWER_ABBR = new RegExp(`(?<![A-Za-z])(${[
    "wwe", "ufc", "nba", "nfl", "mlb", "kbo", "mvp", "npc", "fps", "rpg", "cpu", "gpu",
    "usb", "hdd", "ssd", "npu", "api", "ai", "t1(?!\\d)", "drx", "krx", "kt", "lck", "lpl", "lec", "msi", "pom",
    // e스포츠 대회·팀
    "lcs", "ewc", "vct", "gsl", "asl", "pcs", "hle", "dk", "ns", "bnk",
    // 게임 용어·이름
    "poe", "aos", "rts", "tps", "mmorpg", "mmo", "pvp", "pve", "dps", "kda", "afk", "dlc", "hp", "mp", "cc", "gta", "hsr", "tft", "ff(?=\\d)", "d4(?!\\d)",
    // 방송
    "bj", "pd", "mc", "dj", "vod", "obs", "tts", "asmr", "ost", "ott", "mr(?!\\.)", "irl", "dm",
    // 서브컬처
    "agf", "ova", "pv", "cv", "sd", "bl", "gl",
    // 기기
    "hdmi", "rtx", "gtx", "fhd", "qhd", "uhd", "pc", "ip", "url", "os", "vr",
    // 생활·방송사
    "tmi", "mbti", "mz", "sns", "kbs", "mbc", "sbs", "jtbc", "ktx", "srt", "kfc", "bhc", "cu",
  ].join("|")})(?![A-Za-z])`, "gi");
  // 4자 넘는 약자(mmorpg)는 대문자 약자 규칙(2~4자)에 걸리지 않아 여기서 바로 글자 이름으로 읽는다.
  const ttsSpellLetters = (word) => [...word.toUpperCase()].map((ch) => TTS_LETTER[ch] || ch).join("");
  const ttsDigitsEach = (digits) => [...digits].map((d) => TTS_DIGIT[d]).join("");
  function ttsSinoNumber(digits) {
    if (/^0\d/.test(digits) || digits.length > 16 || (digits.length >= 3 && /^(\d)\1+$/.test(digits))) return ttsDigitsEach(digits);
    if (/^0+$/.test(digits)) return "영";
    const groups = [];
    for (let end = digits.length; end > 0; end -= 4) groups.unshift(digits.slice(Math.max(0, end - 4), end));
    let out = "";
    groups.forEach((group, index) => {
      const big = groups.length - 1 - index;
      const value = Number(group);
      if (!value) return;
      const four = group.padStart(4, "0");
      let part = "";
      for (let i = 0; i < 4; i += 1) {
        const d = Number(four[i]);
        if (!d) continue;
        const unit = TTS_SMALL_UNIT[3 - i];
        part += (d === 1 && unit ? "" : TTS_DIGIT[d]) + unit;
      }
      if (big === 1 && value === 1) part = ""; // 10000 → 만(일만 대신)
      out += part + TTS_BIG_UNIT[big];
    });
    return out;
  }
  const ttsNativeNumber = (n) => (n === 20 ? "스무" : TTS_NATIVE_TENS[Math.floor(n / 10)] + TTS_NATIVE_ONES[n % 10]);

  // 영어 문장 안의 숫자는 영어로(line number 3 → three). 한국어로 바꾸면 '삼'으로 읽었다.
  // 영어로 보는 때: 바로 뒤 낱말이 영어 낱말이거나, 바로 앞 낱말이 영어 낱말이고 뒤에 한글이 붙지 않을 때.
  //   (영어 낱말 = 소문자가 든 라틴 낱말. 대문자 약자는 먼저 한글로 바뀌어 S&P 500 은 한국어로 읽는다.)
  const TTS_EN_ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
    "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
  const TTS_EN_TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
  const TTS_EN_BIG = ["", " thousand", " million", " billion", " trillion"];
  const ttsEnDigits = (digits) => [...digits].map((d) => TTS_EN_ONES[d]).join(" ");
  function ttsEnNumber(digits) {
    if (/^0\d/.test(digits) || digits.length > 15 || (digits.length >= 3 && /^(\d)\1+$/.test(digits))) return ttsEnDigits(digits);
    const below1000 = (n) => {
      const words = [];
      if (n >= 100) words.push(`${TTS_EN_ONES[Math.floor(n / 100)]} hundred`);
      const rest = n % 100;
      if (rest >= 20) words.push(TTS_EN_TENS[Math.floor(rest / 10)] + (rest % 10 ? ` ${TTS_EN_ONES[rest % 10]}` : ""));
      else if (rest || !words.length) words.push(TTS_EN_ONES[rest]);
      return words.join(" ");
    };
    const value = Number(digits);
    if (!value) return "zero";
    const groups = [];
    for (let end = digits.length; end > 0; end -= 3) groups.unshift(Number(digits.slice(Math.max(0, end - 3), end)));
    return groups.map((group, index) => (group ? below1000(group) + TTS_EN_BIG[groups.length - 1 - index] : "")).filter(Boolean).join(" ");
  }
  function ttsEnglishAround(whole, start, end) {
    const before = whole.slice(0, start).match(/([\p{L}]+)[^\p{L}\d]*$/u)?.[1] || "";
    const after = whole.slice(end).match(/^[^\p{L}\d]*([\p{L}]+)/u)?.[1] || "";
    const english = (word) => /^[A-Za-z]+$/.test(word) && /[a-z]/.test(word);
    const glued = /^\p{Script=Hangul}/u.test(whole.slice(end));
    return !glued && (english(after) || (english(before) && !/\p{Script=Hangul}/u.test(after)));
  }

  // 이름에 붙은 한 자리 숫자는 영어 이름으로(오메가3 → 오메가쓰리, 비타민B2 → 비타민비투, MP3 → 엠피쓰리, A4 → 에이포).
  // - 영어 대문자(1~4자) 바로 뒤에 붙은 한 자리 숫자, 또는 시즌·파트·레벨처럼 번호를 영어로 읽는 낱말 뒤 한 자리 숫자.
  // - 두 자리 넘는 숫자(S24·아이폰15)와 개수 단위가 붙은 것(레벨 3개)은 그대로 한국어로 읽는다.
  const TTS_EN_DIGIT_KO = ["제로", "원", "투", "쓰리", "포", "파이브", "식스", "세븐", "에잇", "나인"];
  const TTS_EN_NUMBERED_WORD = /(오메가|시즌|파트|레벨|스테이지|라운드|챕터|에피소드|페이즈|넘버)( ?)(\d)(?!\d|[.,:]\d)/g;
  function ttsNamedDigits(text) {
    return text
      .replace(/(?<![A-Za-z\d])([A-Z]{1,4})(\d)(?!\d|[.,:]\d|[A-Za-z])/g, (all, letters, d, offset, whole) => {
        if (ttsEnglishAround(whole, offset, offset + all.length)) return `${letters} ${TTS_EN_ONES[d]}`;
        return `${letters.length === 1 ? TTS_LETTER[letters] : letters}${TTS_EN_DIGIT_KO[d]}`;
      })
      .replace(TTS_EN_NUMBERED_WORD, (all, word, space, d, offset, whole) =>
        TTS_NATIVE_COUNTER.test(whole.slice(offset + all.length)) ? all : `${word}${space}${TTS_EN_DIGIT_KO[d]}`)
      // 영어 낱말(소문자가 든) 뒤 한 자리 숫자는 영어 낱말로(path of exile2 → path of exile two — 영어 발음으로 이어 읽는다).
      //   ⚠ 한국어 '이'로 바꾸면 'exile이'처럼 조사로 들렸고, '투'(한글)로 바꾸면 영어 사이에서 어색했다.
      //   3번·2개처럼 한글이 붙은 숫자는 그대로 둔다.
      .replace(/(?<![A-Za-z\d])([A-Za-z]*[a-z][A-Za-z]*)( ?)(\d)(?!\d|[.,:]\d|[A-Za-z가-힣])/g, (all, word, space, d) => `${word} ${TTS_EN_ONES[d]}`);
  }

  // 소리 나는 대로 적어 넘기는 말(목소리가 글자대로 읽으면 어색한 된소리). 급(級)은 낱말마다 달라(고급·초급은 [급]) 정한 말만.
  // 영문자 + 급(A급·b급·SSS급)은 [끕].
  const TTS_PRONOUNCE = [
    ["국보급", "국뽀끕"], ["비교급", "비교끕"], ["수준급", "수준끕"],
    ["역대급", "역때끕"], ["국가대표급", "국가대표끕"], ["연예인급", "연예인끕"], ["프로급", "프로끕"],
  ];
  // 호날두 세리머니 외침 SIUUU(siuuuuu) → 시우우우~! 첫 자음만 바꾼 말(ZIUUU·HIUUU)도 같은 꼴로(지우우우~!·히우우우~!).
  // u 가 둘 넘어야 한다(Siu 같은 이름은 그대로). 우는 5개까지.
  const TTS_SIU_ONSET = {
    b: "비", c: "시", d: "디", f: "피", g: "기", h: "히", j: "지", k: "키", l: "리", m: "미", n: "니",
    p: "피", q: "키", r: "리", s: "시", t: "티", v: "비", w: "위", x: "시", z: "지",
  };
  // 물결로 늘인 팀 이름 t~1·T~~1 → 티~원
  function ttsPronounce(text) {
    let value = text.replace(/(?<![A-Za-z])t[~～]+1(?!\d)/gi, "티~원");
    for (const [word, sound] of TTS_PRONOUNCE) if (value.includes(word)) value = value.split(word).join(sound);
    return value
      .replace(/(?<![A-Za-z])([A-Za-z]{1,3})급/g, (all, letters) => `${[...letters.toUpperCase()].map((ch) => TTS_LETTER[ch]).join("")}끕`)
      .replace(/(?<![A-Za-z])([b-df-hj-np-tv-z])i+(u{2,})(?![A-Za-z])/gi, (all, first, us) =>
        `${TTS_SIU_ONSET[first.toLowerCase()]}${"우".repeat(Math.min(5, us.length))}~!`);
  }

  function ttsSpokenNumbers(text) {
    return ttsNamedDigits(ttsPronounce(text)
      .replace(TTS_WORD_ABBR_RE, (word) => TTS_WORD_ABBR[word.toLowerCase()])
      .replace(TTS_LOWER_ABBR, (word) => (word.length > 4 ? ttsSpellLetters(word) : word.toUpperCase())))
      // 글자·숫자 바로 뒤 + 숫자(레벨+1·1+1) → 플러스. ⚠ 그대로 두면 목소리가 '+1'을 '프일'처럼 읽었다(띄운 '레벨 +1'은 아래 부호 규칙).
      .replace(/(?<=[\p{L}\p{N}])\s?[+＋]\s?(?=\d)/gu, (sign, offset, whole) => {
        const num = whole.slice(offset + sign.length).match(/^[\d.,]+/)[0];
        return ttsEnglishAround(whole, offset, offset + sign.length + num.length) ? " plus " : " 플러스 ";
      })
      // 부호: 앞에 글자·숫자가 붙지 않은 -70000·+70000 → 마이너스·플러스(날짜 2026-05-28·범위 3-5 의 - 는 그대로)
      .replace(/(?<![\p{L}\p{N}.,)\]])([-+−])(?=\d)/gu, (sign, _s, offset, whole) => {
        const num = whole.slice(offset + 1).match(/^[\d.,]+/)[0];
        const english = ttsEnglishAround(whole, offset, offset + 1 + num.length);
        return sign === "+" ? (english ? "plus " : "플러스 ") : (english ? "minus " : "마이너스 ");
      })
      .replace(/(?<!\d)(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?![\d.])/g, (all, y, m, d, offset, whole) =>
        !ttsEnglishAround(whole, offset, offset + all.length) && Number(m) >= 1 && Number(m) <= 12 && Number(d) >= 1 && Number(d) <= 31 ? `${y}년 ${Number(m)}월 ${Number(d)}일` : all)
      .replace(/(?<![\d:])(\d{1,2}):(\d{2})(?![\d:])/g, (all, h, m, offset, whole) => {
        if (Number(h) > 24 || Number(m) >= 60) return all;
        if (ttsEnglishAround(whole, offset, offset + all.length)) {
          // 9:00 → nine o'clock, 9:05 → nine oh five, 12:30 → twelve thirty
          const minute = m === "00" ? "o'clock" : m[0] === "0" ? `oh ${TTS_EN_ONES[m[1]]}` : ttsEnNumber(m);
          return `${ttsEnNumber(String(Number(h)))} ${minute}`;
        }
        return `${Number(h)}시${Number(m) ? ` ${Number(m)}분` : ""}`;
      })
      .replace(/(?<![A-Za-z])(?:[A-Z]{1,4}(?:&[A-Z]{1,4})+|[A-Z]{2,4})(?![A-Za-z])/g, (abbr) =>
        TTS_ABBR[abbr] || [...abbr].map((ch) => (ch === "&" ? "앤" : TTS_LETTER[ch])).join(""))
      .replace(/(?<![\d.,])(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?(?!\d|[.,]\d)(\s?[%％])?/g, (all, int, frac, percent, offset, whole) => {
        const digits = int.replace(/,/g, "");
        if (ttsEnglishAround(whole, offset, offset + all.length)) {
          const en = frac !== undefined ? `${ttsEnNumber(digits)} point ${ttsEnDigits(frac)}` : ttsEnNumber(digits);
          return percent ? `${en} percent` : en;
        }
        let word;
        if (frac !== undefined) word = `${ttsSinoNumber(digits)}점${ttsDigitsEach(frac)}`;
        else {
          const value = Number(digits);
          const rest = whole.slice(offset + all.length);
          if (!percent && value >= 1 && value <= 99 && !/^0/.test(digits) && TTS_NATIVE_COUNTER.test(rest)) return `${ttsNativeNumber(value)} `;
          word = (value === 6 || value === 10) && /^\s?월/.test(rest) ? (value === 6 ? "유" : "시") : ttsSinoNumber(digits);
        }
        return percent ? `${word} 퍼센트` : word;
      });
  }


  // ── 욕설 '삐' ─────────────────────────────────────────────────────────────
  // 읽어 준 소리는 방송에 그대로 나가므로 욕설 부분을 '삐' 소리로 바꾼다(state.tts.beep, 기본 켬). 글자 사이에 숫자·기호를
  // 3개까지 넣은 것(시1발, 씨-발)도 잡는다. 초성(ㅅㅂ)은 '시옷 비읍'으로 읽어 거르지 않는다.
  // 뜻이 다른 말(시발점·시발역)은 거르지 않는다. 스트리머가 '더 거를 말'을 칩으로 더하고, 목록의 칩을 눌러
  // 낱말마다 끌 수 있다(끈 말은 그대로 읽는다).
  // 결과 글자에는 TTS_BEEP 표시를 넣고, ttsSpeak 가 그 자리에서 글자를 끊어 '삐'를 낸다.
  const TTS_BEEP = "<beep>";
  const TTS_BEEP_WORDS = [
    "씨발", "시발", "씨빨", "씨팔", "시팔", "씨바", "씌발", "쓰발", "쒸발", "씨벌", "시벌", "씨이발", "십알", "씨부랄",
    "좆", "좃까", "좃같", "존나", "존니",
    "개새끼", "개새", "개색기", "개색히", "개세끼", "개쉐이", "개쌔끼", "씹새", "씹년", "씹놈", "씹할", "씹창", "미친새끼", "미친놈", "미친년",
    "병신", "븅신", "빙신", "병싄", "등신", "지랄", "염병", "썅", "쌍년", "쌍놈", "니미", "니애미", "느금마", "느그애미", "니애비", "엠창", "또라이",
    "fuck", "shit", "bitch", "asshole", "cunt",
  ];
  // ⚠ '졸라'는 넣지 않는다('엄마를 졸라서').
  const TTS_BEEP_SKIP = ["시발점", "시발역", "등신대"];
  // 글자 사이에 끼워 넣는 것(숫자·기호, 3개까지). ⚠ 띄어쓰기는 넣지 않는다 — '다시 발표'가 '시 발'로 잡혔다.
  const TTS_BEEP_NOISE = "[\\d._~!@#$%^&*+=|/\\\\,·ㆍ'\"`-]{0,3}";
  const ttsBeepCache = { key: "", re: null, skip: [] };
  function ttsBeepEscape(ch) {
    return ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
  // 낱말 하나 → 글자 사이 끼움을 허락하는 정규식 조각. 영어는 앞에 다른 영문자가 없고 뒤 영문자는 함께(fucking).
  function ttsBeepPattern(word) {
    const chars = [...String(word).toLowerCase()];
    const body = chars.map(ttsBeepEscape).join(TTS_BEEP_NOISE);
    return /^[a-z]+$/.test(word) ? `(?<![a-z])${body}[a-z]*` : body;
  }
  // rules: { add: [더한 말], off: [끈 말] } 또는 null(끔). 같은 규칙이면 만든 정규식을 다시 쓴다.
  function ttsBeepRegex(rules) {
    const key = JSON.stringify([rules.add || [], rules.off || []]);
    if (ttsBeepCache.key === key) return ttsBeepCache;
    const off = new Set((rules.off || []).map((w) => String(w).trim().toLowerCase()));
    const words = [...new Set([...TTS_BEEP_WORDS, ...(rules.add || [])].map((w) => String(w).trim().toLowerCase()))]
      .filter((w) => w && !off.has(w))
      .sort((a, b) => b.length - a.length);
    ttsBeepCache.key = key;
    ttsBeepCache.re = words.length ? new RegExp(words.map(ttsBeepPattern).join("|"), "giu") : null;
    ttsBeepCache.skip = TTS_BEEP_SKIP;
    return ttsBeepCache;
  }
  function ttsMaskProfanity(text, rules) {
    if (!rules) return text;
    const { re, skip } = ttsBeepRegex(rules);
    if (!re) return text;
    const lower = text.toLowerCase();
    // 거르지 않을 말이 차지한 자리(그 안에서 잡힌 것은 그대로 둔다)
    const keep = [];
    for (const word of skip) {
      for (let at = lower.indexOf(word); at >= 0; at = lower.indexOf(word, at + 1)) keep.push([at, at + word.length]);
    }
    return text
      .replace(re, (match, offset) => (keep.some(([a, b]) => offset >= a && offset < b) ? match : ` ${TTS_BEEP} `))
      .replace(/<beep>(?:\s*<beep>)+/g, TTS_BEEP);
  }
  // 저장값의 낱말 목록(배열 또는 쉼표·줄바꿈으로 나눈 글자) → 1~20자, 겹침 없이 100개까지.
  function ttsBeepList(value) {
    const raw = Array.isArray(value) ? value : typeof value === "string" ? value.split(/[,\n]/) : [];
    const out = [];
    for (const item of raw) {
      const word = String(item ?? "").replace(/\s+/g, " ").trim().slice(0, 20);
      if (word && !out.includes(word)) out.push(word);
      if (out.length >= 100) break;
    }
    return out;
  }

  // beep: 욕설 '삐' 규칙({ add, skip }) 또는 null(끔).
  function ttsCleanText(text, beep = null) {
    let value = ttsMaskProfanity(String(text || "")
      .replace(/<\/?[a-z]+>/gi, " "), beep) // 채팅에 직접 친 태그(<laugh>·</ko> 등)는 뺀다 — 이모티콘이 넣는 태그만 쓴다(그 뒤에 '삐' 표시)
      .replace(/(?:\{:[^:{}\s]{1,40}:\}\s*)+/g, ttsEmoticonRun) // 이모티콘 코드
      .replace(TTS_HEART, " 하트 ")
      .replace(/https?:\/\/\S+/gi, " 링크 ")
      .replace(/(?<![ㄱ-ㅣ])ㄱ[-ㅡ_]+(?![ㄱ-ㅣ])/g, " ") // 'ㄱ-'(못마땅한 얼굴)은 읽지 않는다(ㄱ-ㄱ 은 그대로)
      .replace(/[#＃]+(?=\p{L})/gu, " 해시태그 ") // #1 처럼 숫자 앞은 그대로
      .replace(/(?<![\p{L}\p{N}/:])[/／](?=\p{L})/gu, " 슬래시 ") // /제거 → 슬래시 제거(1/2·날짜의 / 는 그대로)
      // 괄호 속 말은 속마음 소리로(TTS_INNER 표시 → ttsSegments 가 나눈다). 글자가 든 괄호만.
      .replace(/[(（]([^()（）]*[가-힣ㄱ-ㅣA-Za-z][^()（）]*)[)）]/g, ` ${TTS_INNER} $1 ${TTS_INNER_END} `)
      .replace(/<outer>\s*<inner>/g, " ");
    // 중국어는 AI 목소리가 읽지 못한다(지원 언어가 아님) → 가나가 없으면 한자를 뺀다(가나와 섞인 한자는 일본어로 둔다).
    if (!/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(value)) value = value.replace(/\p{Script=Han}+/gu, " ");
    // 숫자·약자를 먼저 읽기로 바꾼다(⚠ 같은 글자 5개 줄이기보다 먼저 — 100000000 의 0 이 줄어 금액이 바뀌지 않게).
    value = ttsSpeakableJamo(ttsSpokenNumbers(value).replace(/(.)\1{5,}/gu, "$1$1$1$1$1")) // 같은 글자는 5개까지(ㅋㅋㅋㅋㅋㅋㅋ → ㅋㅋㅋㅋㅋ)
      .replace(/\s+/g, " ")
      .replace(/(박수|하트)(?: \1)+/g, "$1") // 이어진 박수·하트는 한 번
      .trim();
    if (/^[?？ ]+$/.test(value)) return "읭?";
    // 글자·숫자가 하나도 없으면(゜・。❆ 같은 기호만 늘어놓은 채팅) 읽지 않는다.
    // 길이를 자를 때 태그가 반쯤 남지 않게 한다.
    return /[\p{L}\p{N}]/u.test(value) ? value.slice(0, TTS_TEXT_MAX).replace(/<[a-z]*$/, "").trim() : "";
  }

  // ── 괄호 속 말(속마음) ──
  // "(쟤 뭐라는 거니?)" 처럼 괄호 안 글자는 TTS_INNER ~ TTS_INNER_END 로 감싼다. 읽을 때 따로 끊어
  // AI 목소리는 작고 먹먹한 소리 + 울림(CheeseBuiltinTts.speak 의 inner), 컴퓨터 목소리는 작고 낮고 조금 느리게 읽는다.
  const TTS_INNER = "<inner>";
  const TTS_INNER_END = "<outer>";
  // 읽을 차례로 나눈다: [{ beep: true } | { text, inner }]. 글자가 없는 조각은 뺀다.
  function ttsSegments(text) {
    const out = [];
    let inner = false;
    for (const piece of String(text || "").split(/(<beep>|<inner>|<outer>)/)) {
      if (piece === TTS_BEEP) out.push({ beep: true });
      else if (piece === TTS_INNER) inner = true;
      else if (piece === TTS_INNER_END) inner = false;
      else if (/[\p{L}\p{N}]/u.test(piece)) out.push({ text: piece.trim(), inner });
    }
    return out;
  }
  // tts-jamo-end

  // 읽는 말풍선 표시 키(리모컨 대화 칸·OBS 대화 창이 같은 키를 단다).
  function ttsChatKey(talkId, vid, time) {
    return `${talkId}:${vid}:${time}`;
  }

  // 치지직 탭이 보낸 상태에서 아직 못 본 채팅을 찾는다(대화 상대 · 추첨 당첨자 · 투표자 채팅 카드).
  // 읽을 채팅 종류와 상관없이 모두 '본 것'으로 적는다(꺼 둔 종류를 나중에 켜도 지난 채팅을 읽지 않게).
  function ttsUnseen(response) {
    const found = [];
    const take = (source, prefix, chats, extra) => {
      for (const chat of chats || []) {
        const key = `${prefix}:${chat.time}:${chat.msg}`;
        if (tts.seen.has(key)) continue;
        tts.seen.add(key);
        found.push({ source, time: chat.time, msg: chat.msg, ...extra(chat) });
      }
    };
    const talk = response.talk;
    for (const partner of talk?.partners || []) {
      take("talk", `t${talk.id}:${partner.vid}`, partner.chats, (chat) => ({ vid: partner.vid, key: ttsChatKey(talk.id, partner.vid, chat.time) }));
    }
    // 대화 중 스트리머 채팅도 읽는다(고른 기본 목소리, 말풍선은 주황 빛 번짐).
    if (talk?.partners?.length) take("talk", `t${talk.id}:host`, talk.host, (chat) => ({ vid: "host", host: true, key: ttsChatKey(talk.id, "host", chat.time) }));
    if (response.raffle) response.raffle.winners.forEach((winner) => {
      const who = ttsRafflePerson(response.raffle, winner);
      take("raffle", `r${response.raffle.id}:${winner.name}`, winner.chats, (chat) => ({ person: who, key: ttsPersonChatKey(who, chat) }));
    });
    if (response.snapshot) for (const person of response.snapshot.spotlight || []) {
      const who = ttsPollPerson(response.snapshot, person.vid);
      take("poll", `p${response.snapshot.id}:${person.vid}`, person.chats, (chat) => ({ person: who, key: ttsPersonChatKey(who, chat) }));
    }
    if (tts.seen.size > 4000) tts.seen = new Set([...tts.seen].slice(-2000));
    return found;
  }

  // 읽을 채팅인지: 대화는 스위치. 투표·추첨은 리모컨에서 🔊 로 켠 사람, 또는 OBS 창에 그 사람 카드를 띄워 두고 카드 스피커를
  // 끄지 않은 동안(기본 켬 — OBS 창을 열지 않았거나 카드를 닫으면 읽지 않는다). 끈 사람은 OBS 창이 focus 에서 뺀다.
  // ⚠ 예전에는 리모컨·OBS 조작 줄의 투표·추첨 스위치(기본 끔)를 켜야 읽었다(조작 줄 단추·리모컨 스위치는 뺐다).
  function ttsWants(item) {
    if (item.source === "talk") return state.tts.sources.talk === true;
    if (tts.people[item.source]?.has(item.person)) return true;
    // 탭 스위치를 끄면 OBS 창이 카드 목록(focus)에서 스피커가 꺼진 사람을 뺀다(카드 스피커로 켠 사람만 남는다).
    const focus = tts.focus[item.source];
    return Boolean(focus?.key) && focus.key.split("\n").includes(item.person) && Date.now() - focus.at < TTS_FOCUS_STALE_MS;
  }

  // 리모컨 당첨자·투표자 카드의 채팅 줄: 읽는 줄 표시 키(자동으로 읽을 때도 같은 키로 빛 번짐)와 다시 읽을 글.
  function ttsPersonChatKey(person, chat) {
    return `${person}@${chat.time}`;
  }
  function ttsLineKey(line, person, chat) {
    line.dataset.ttsKey = ttsPersonChatKey(person, chat);
    line.dataset.ttsMsg = chat.msg;
    line.classList.add("is-replayable");
    if (tts.current === line.dataset.ttsKey) line.classList.add("is-speaking");
  }
  function ttsFindPersonChat(key) {
    const raffle = state.raffle;
    for (const winner of raffle?.winners || []) {
      const who = ttsRafflePerson(raffle, winner);
      const chat = winner.chats.find((item) => ttsPersonChatKey(who, item) === key);
      if (chat) return chat;
    }
    const snap = state.snapshot;
    for (const person of snap?.spotlight || []) {
      const who = ttsPollPerson(snap, person.vid);
      const chat = person.chats.find((item) => ttsPersonChatKey(who, item) === key);
      if (chat) return chat;
    }
    return null;
  }
  // 채팅 줄을 누르면 그 채팅을 기본 목소리로 다시 읽는다(읽어 주기 스위치·🔊 와 상관없이 — 대화 말풍선 다시 읽기와 같다).
  function ttsSayAgain(key, msg) {
    if (!key || !ttsHasVoice()) return false;
    const text = ttsCleanText(msg || "", ttsBeepRules());
    if (!text) return false;
    tts.queue.unshift({ text, voice: ttsBaseVoice(), pitch: 1, key });
    if (tts.speaking) ttsSkip();
    else ttsNext();
    return true;
  }

  // 리모컨 당첨자·투표자 카드의 🔊 단추(이 사람 채팅 읽어 주기).
  function ttsPersonButton(source, person) {
    const button = el("button", "cr-tts-person");
    button.type = "button";
    button.dataset.ttsPerson = `${source}|${person}`;
    // 끄면 lucide volume-off, 켜면 volume-2(CSS 가 aria-pressed 로 하나만 보인다)
    button.innerHTML = TTS_PERSON_ICONS;
    syncTtsPersonButton(button);
    return button;
  }
  const TTS_PERSON_ICONS = '<svg class="is-off" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 9a5 5 0 0 1 .95 2.293"/><path d="M19.364 5.636a9 9 0 0 1 1.889 9.96"/><path d="m2 2 20 20"/><path d="m7 7-.587.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298V11"/><path d="M9.828 4.172A.686.686 0 0 1 11 4.657v.686"/></svg><svg class="is-on" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"/><path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.364 18.364a9 9 0 0 0 0-12.728"/></svg>';

  // ── OBS 카드 읽어 주기(닉네임 옆 스피커) ──
  // 스피커는 탭 '읽어 주기' 스위치를 따른다(켬이면 켜져 보이고, 끔이면 꺼져 보인다). 사람마다 반대로 바꿀 수 있다:
  // 스위치가 켜져 있을 때 끈 사람(mute) · 꺼져 있을 때 켠 사람(force — 그 카드는 읽는다).
  // ⚠ 예전에는 스위치를 꺼도 카드 스피커가 켜진 채로 보여 읽을 것처럼 보였다.
  // 꺼진(읽지 않을) 사람은 OBS 창이 읽는 창에 알리는 카드 목록(obsFocusKey)에서 뺀다. 같은 종류 OBS 창이 여럿이어도(추첨 당첨자
  // 목록 따로 띄우기) 같게 보이게 chrome.storage.session 에 둔다(브라우저를 닫으면 비워짐, 백업 제외). 사람 키에 투표·추첨 id 가
  // 들어 있어 다음 투표·추첨에는 넘어가지 않는다. { poll: [끈 사람], raffle: [끈 사람], pollOn: [켠 사람], raffleOn: [켠 사람] }
  const OBS_TTS_MUTE_KEY = "cheeseChatObsTtsMute";
  const OBS_TTS_MUTE_MAX = 200;
  const obsTtsMute = { poll: new Set(), raffle: new Set() };
  const obsTtsForce = { poll: new Set(), raffle: new Set() };
  function readObsTtsMute(value) {
    const list = (raw) => new Set((Array.isArray(raw) ? raw : []).filter((item) => typeof item === "string").slice(-OBS_TTS_MUTE_MAX));
    for (const kind of ["poll", "raffle"]) {
      obsTtsMute[kind] = list(value?.[kind]);
      obsTtsForce[kind] = list(value?.[`${kind}On`]);
    }
  }
  // 이 사람 OBS 카드 채팅을 읽는지(스피커가 켜져 보이는지).
  function obsTtsCardOn(kind, person) {
    return ttsSourceOn(kind) ? obsTtsMute[kind]?.has(person) !== true : obsTtsForce[kind]?.has(person) === true;
  }
  function obsTtsToggle(kind, person) {
    const set = ttsSourceOn(kind) ? obsTtsMute[kind] : obsTtsForce[kind];
    if (!set || !person) return;
    if (set.has(person)) set.delete(person);
    else set.add(person);
    syncObsTtsButtons();
    obsSendFocus();
    const keep = (set) => [...set].slice(-OBS_TTS_MUTE_MAX);
    void chrome.storage.session?.set({ [OBS_TTS_MUTE_KEY]: { poll: keep(obsTtsMute.poll), raffle: keep(obsTtsMute.raffle), pollOn: keep(obsTtsForce.poll), raffleOn: keep(obsTtsForce.raffle) } }).catch(() => {});
  }
  function obsTtsButton(kind, person) {
    const button = el("button", "cr-obs-tts");
    button.type = "button";
    button.dataset.obsTts = `${kind}|${person}`;
    button.innerHTML = TTS_PERSON_ICONS;
    syncObsTtsButton(button);
    return button;
  }
  function syncObsTtsButton(button) {
    const [kind, person] = button.dataset.obsTts.split("|");
    const on = obsTtsCardOn(kind, person);
    button.setAttribute("aria-pressed", String(on));
    button.setAttribute("aria-label", on ? "이 사람 채팅 읽어 주기 끄기" : "이 사람 채팅 읽어 주기 켜기");
  }
  function syncObsTtsButtons() {
    for (const button of document.querySelectorAll("[data-obs-tts]")) syncObsTtsButton(button);
  }
  function syncTtsPersonButton(button) {
    const [source, person] = button.dataset.ttsPerson.split("|");
    const on = tts.people[source]?.has(person) === true;
    button.setAttribute("aria-pressed", String(on));
    const help = on ? "이 사람 채팅 읽어 주기 끄기" : "이 사람 채팅 읽어 주기\n켜면 이 사람이 새로 보내는 채팅을 OBS 카드와 상관없이 읽습니다.";
    button.dataset.help = help;
    button.setAttribute("aria-label", help.split("\n")[0]);
  }

  // only: 이 종류 채팅만 읽는다(대화 OBS 창은 "talk").
  function ttsHear(response, only = "") {
    if (response?.talk) ttsAssignPartners(response.talk);
    if (!tts.primed) {
      ttsUnseen(response);
      tts.primed = true;
      return;
    }
    const found = ttsUnseen(response).filter((item) => (!only || item.source === only) && ttsWants(item));
    if (!found.length || !ttsHasVoice()) return;
    found.sort((a, b) => a.time - b.time);
    for (const item of found) {
      const text = ttsCleanText(item.msg, ttsBeepRules());
      if (!text) continue;
      const slot = item.source === "talk" && !item.host ? ttsSlotOf(item.vid) : { voice: ttsBaseVoice(), pitch: 1 };
      tts.queue.push({ text, voice: slot.voice, pitch: slot.pitch, key: item.key || "" });
    }
    ttsTrimQueue();
    ttsNext();
  }
  // 기다리는 채팅은 TTS_QUEUE_MAX 개까지(오래된 것부터 버림). 직접 읽기(self)는 버리지 않는다.
  function ttsTrimQueue() {
    let chats = tts.queue.filter((item) => !item.self).length;
    for (let i = 0; i < tts.queue.length && chats > TTS_QUEUE_MAX; ) {
      if (tts.queue[i].self) i += 1;
      else {
        tts.queue.splice(i, 1);
        chats -= 1;
      }
    }
  }

  function ttsMarkSeen(response) {
    if (response?.talk) ttsAssignPartners(response.talk);
    ttsUnseen(response);
    tts.primed = true;
  }

  // ── 리모컨 없이 OBS 창이 읽기 ────────────────────────────────────────────
  // 리모컨이 열려 있으면 리모컨이 읽고, 닫혀 있으면 OBS 창(대화·투표·추첨) 하나가 리모컨처럼 모든 종류를 읽는다(설정은 저장값 그대로).
  // 투표·추첨은 OBS 창들이 알리는 '띄운 카드'(focus)를 이 창도 받아 쓴다. 🔊 로 켠 사람(리모컨 메모리)은 리모컨이 없으면 없다.
  // 늘 한 창만 읽게 Web Locks 로 '읽는 창' 잠금 하나를 쓴다: 리모컨은 열리면 잠금을 빼앗아(steal) 쥐고, 대화 OBS 창은 잠금을
  // 기다렸다가 받으면 읽고, 빼앗기면 읽던 것을 멈추고 다시 기다린다. 창이 닫히면 브라우저가 잠금을 풀어 준다.
  // ⚠ 처음에는 리모컨이 1.5초마다 신호를 보내게 했는데, 가려진 창은 타이머가 1분에 한 번으로 늦춰져 두 창이 함께 읽었다.
  const TTS_READER_LOCK = `cheese-chat-tts-reader:${TAB_ID}`;
  const REMOTE_OPEN_LOCK = `cheese-chat-remote-open:${TAB_ID}`;
  async function remoteOpen() {
    try {
      return Boolean((await navigator.locks?.query?.())?.held?.some((lock) => lock.name === REMOTE_OPEN_LOCK));
    } catch {
      return false;
    }
  }
  // 리모컨 없이 읽을 수 있는 OBS 창: 대화·투표·추첨(종류를 정하지 않은 예전 창 포함). 룰렛·사다리는 읽을 채팅이 없다.
  const ttsObsLock = { reading: false };
  function obsTtsReader() {
    return OBS_TTS_READ && ttsObsLock.reading;
  }
  function claimObsTtsReader() {
    if (!navigator.locks) return;
    navigator.locks
      .request(TTS_READER_LOCK, () => {
        ttsObsLock.reading = true;
        return new Promise(() => {}); // 창이 닫히거나 리모컨이 빼앗을 때까지 쥔다
      })
      .catch(() => {})
      .finally(() => {
        ttsObsLock.reading = false;
        if (tts.speaking || tts.queue.length) ttsStop();
        setTimeout(claimObsTtsReader, 200);
      });
  }
  function ttsIsReader() {
    return VIEW === "control" || obsTtsReader();
  }

  // 읽는 말풍선 알리기: 같은 확장 페이지(OBS 대화 창)에 BroadcastChannel 로. 탭(TAB_ID)이 같은 창만 받는다.
  const ttsChannel = typeof BroadcastChannel === "function" ? new BroadcastChannel("cheese-chat-tts") : null;
  function ttsAnnounce(key) {
    if (tts.current === key) return;
    tts.current = key;
    try {
      ttsChannel?.postMessage({ type: "speaking", tab: TAB_ID, key });
    } catch {}
    markSpeaking(key);
    // 대화 OBS 창이 읽을 때: 조작 줄 멈추기·다음으로를 읽는 동안만 누를 수 있게
    if (VIEW === "obs" && state.ttsReading !== Boolean(key)) {
      state.ttsReading = Boolean(key);
      renderObsControls();
    }
  }
  // OBS 창: 띄운 카드의 사람들을 리모컨에 알린다(바뀔 때 바로, 그리고 2초마다 — 창이 열려 있다는 신호도 겸한다).
  // 띄운 카드의 사람들(줄바꿈으로 잇는다): 추첨 = 띄워 둔 당첨자 카드(지난 추첨을 보이는 중이면 없음), 투표 = 채팅 카드를 띄운 투표자.
  function obsFocusKey(kind) {
    if (kind === "raffle") {
      const raffle = state.raffle;
      if (!raffle || obsViewingHistory()) return "";
      return raffle.winners.filter((winner) => winner.card).map((winner) => ttsRafflePerson(raffle, winner)).filter((who) => obsTtsCardOn("raffle", who)).join("\n");
    }
    if (kind === "poll") {
      const snap = state.snapshot;
      if (!snap || obsViewingHistory()) return "";
      return (snap.spotlight || []).map((person) => ttsPollPerson(snap, person.vid)).filter((who) => obsTtsCardOn("poll", who)).join("\n");
    }
    return "";
  }
  let obsFocusSent = "";
  function obsSendFocus(force = false) {
    if (!ttsChannel || VIEW !== "obs") return;
    const kind = obsShownKind();
    if (kind !== "raffle" && kind !== "poll") return;
    const key = obsFocusKey(kind);
    if (!force && `${kind}|${key}` === obsFocusSent) return;
    obsFocusSent = `${kind}|${key}`;
    // 이 창이 읽는 창일 수도 있어 제 것도 적어 둔다(BroadcastChannel 은 보낸 창에는 오지 않는다).
    tts.focus[kind] = { key, at: Date.now() };
    try {
      ttsChannel.postMessage({ type: "focus", tab: TAB_ID, kind, key });
    } catch {}
  }
  if (ttsChannel && VIEW === "obs") {
    setInterval(() => obsSendFocus(true), 2000);
    ttsChannel.onmessage = (event) => {
      const data = event.data;
      if (String(data?.tab) !== String(TAB_ID)) return;
      // 다른 OBS 창이 띄운 카드(이 창이 읽는 창이면 그 카드 채팅도 읽는다)
      if (data.type === "focus" && (data.kind === "raffle" || data.kind === "poll")) {
        tts.focus[data.kind] = { key: String(data.key || ""), at: Date.now() };
        return;
      }
      // 다른 OBS 창의 멈추기·다음으로·다시 읽기: 이 창이 읽는 창일 때만
      if (data.type === "control") {
        if (!obsTtsReader()) return;
        if (data.action === "stop") ttsStop();
        else if (data.action === "skip") ttsSkip();
        else if (data.action === "replay") ttsReplay(String(data.key || ""));
        return;
      }
      if (data.type !== "speaking") return;
      tts.current = typeof data.key === "string" ? data.key : "";
      markSpeaking(tts.current);
      // 조작 줄 멈추기·다음으로는 읽는 동안만 누를 수 있다.
      if (state.ttsReading !== Boolean(tts.current)) {
        state.ttsReading = Boolean(tts.current);
        renderObsControls();
      }
    };
  }
  // 리모컨: OBS 조작 줄의 멈추기(기다리는 채팅까지 비움)·다음으로(읽던 것만 넘김).
  // 리모컨: '읽는 창' 잠금을 빼앗아 쥔다(대화 OBS 창은 읽기를 멈추고 기다린다). 창이 닫히면 브라우저가 풀어 준다.
  if (VIEW === "control" && TAB_ID) {
    navigator.locks?.request(TTS_READER_LOCK, { steal: true }, () => new Promise(() => {})).catch(() => {});
    // '리모컨이 열려 있다' 표시 잠금(읽는 창 잠금은 OBS 창이 쥘 수도 있어 따로 둔다). OBS 창의 AI 목소리 받기 안내가 본다.
    navigator.locks?.request(REMOTE_OPEN_LOCK, () => new Promise(() => {})).catch(() => {});
  }
  if (ttsChannel && VIEW === "control") {
    ttsChannel.onmessage = (event) => {
      const data = event.data;
      if (String(data?.tab) !== String(TAB_ID)) return;
      // OBS 창에 띄운 카드의 사람들(투표·추첨 종류마다)
      if (data.type === "focus" && (data.kind === "raffle" || data.kind === "poll")) {
        tts.focus[data.kind] = { key: String(data.key || ""), at: Date.now() };
        return;
      }
      if (data.type !== "control") return;
      if (data.action === "stop") ttsStop();
      else if (data.action === "skip") ttsSkip();
      else if (data.action === "replay") ttsReplay(String(data.key || ""));
    };
  }
  // 읽는 말풍선에 빛 번짐 깜빡임(is-speaking). 다시 그린 뒤에도 tts.current 로 다시 단다.
  function markSpeaking(key = tts.current) {
    for (const node of document.querySelectorAll("[data-tts-key].is-speaking")) {
      if (node.dataset.ttsKey !== key) node.classList.remove("is-speaking");
    }
    if (!key) return;
    for (const node of document.querySelectorAll(`[data-tts-key="${CSS.escape(key)}"]`)) node.classList.add("is-speaking");
  }

  // 욕설 '삐'·괄호 속 말 표시가 있으면 그 자리에서 끊어 '앞 글자 → 삐 → 속마음 → 뒤 글자' 차례로 낸다(컴퓨터·AI 목소리 같게).
  // 멈추기·다음으로는 tts.run 이 바뀌어 남은 차례가 이어지지 않는다(삐 소리도 끊는다).
  function ttsSpeak(item, onDone) {
    const parts = ttsSegments(item.text);
    let index = 0;
    const step = () => {
      if (index >= parts.length) return void onDone();
      const part = parts[index];
      index += 1;
      if (part.beep) ttsBeep(step);
      else ttsSpeakOne({ ...item, text: part.text, inner: part.inner }, step);
    };
    step();
  }

  // '삐': 1kHz 사인파(읽어 주기 음량의 15%, 빠르기에 맞춰 0.2~0.5초). 앞뒤를 짧게 줄여 '딱' 소리가 나지 않게.
  // ⚠ 30%일 때 읽는 목소리보다 조금 크게 들렸다(1kHz 순음은 같은 크기여도 귀에 더 크게 들린다).
  function ttsBeep(onDone) {
    const run = (tts.run += 1);
    const done = () => {
      if (run !== tts.run) return;
      tts.run += 1;
      tts.beep = null;
      onDone();
    };
    try {
      tts.beepCtx ||= new AudioContext();
      const ctx = tts.beepCtx;
      if (ctx.state === "suspended") void ctx.resume();
      const seconds = Math.min(0.5, Math.max(0.2, 0.4 / state.tts.rate));
      const peak = 0.15 * state.tts.volume;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const at = ctx.currentTime + 0.02;
      osc.type = "sine";
      osc.frequency.value = 1000;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(peak, at + 0.015);
      gain.gain.setValueAtTime(peak, at + seconds - 0.02);
      gain.gain.linearRampToValueAtTime(0, at + seconds);
      osc.connect(gain).connect(ctx.destination);
      osc.onended = done;
      osc.start(at);
      osc.stop(at + seconds);
      tts.beep = osc;
      setTimeout(done, seconds * 1000 + 600);
    } catch {
      done();
    }
  }
  function ttsBeepStop() {
    try {
      tts.beep?.stop();
    } catch {}
    tts.beep = null;
  }

  function ttsSpeakOne(item, onDone) {
    const voice = item.voice || ttsBaseVoice();
    if (voice?.builtin) {
      // AI 목소리를 지운 뒤 남은 차례는 컴퓨터 목소리로 읽는다.
      if (!builtinOn()) return ttsSpeakOne({ ...item, voice: ttsSystemBase() }, onDone);
      const run = (tts.run += 1);
      const done = () => {
        if (run !== tts.run) return;
        tts.run += 1;
        onDone();
      };
      BUILTIN.speak(item.text, voice.builtin, { rate: state.tts.rate, volume: state.tts.volume, inner: item.inner === true }).then(done, (error) => {
        tts.error = String(error?.message || error);
        done();
      });
      // 소리 만들기가 멈춰도 다음으로(CPU 로 만들면 문장당 몇 초 걸린다).
      ttsArmFallback(done, 60000);
      return;
    }
    if (!globalThis.speechSynthesis || !voice) return void onDone();
    const synth = globalThis.speechSynthesis;
    const plain = ttsPlainText(item.text);
    if (!plain) return void onDone();
    const utter = new SpeechSynthesisUtterance(plain);
    utter.lang = voice?.lang || "ko-KR";
    if (voice) utter.voice = voice;
    // 괄호 속 말(속마음): 컴퓨터 목소리는 소리를 따로 다룰 수 없어 작고(60%) 낮고 조금 느리게만 읽는다.
    const inner = item.inner === true;
    utter.pitch = (item.pitch || 1) * (inner ? 0.85 : 1);
    utter.rate = state.tts.rate * (inner ? 0.92 : 1);
    utter.volume = state.tts.volume * (inner ? 0.6 : 1);
    const run = (tts.run += 1);
    const done = () => {
      if (run !== tts.run) return;
      tts.run += 1;
      onDone();
    };
    utter.onend = done;
    utter.onerror = done;
    synth.speak(utter);
    // 일부 음성은 끝 이벤트를 보내지 않는다 → 글자 수로 넉넉히 잡은 시간 뒤 다음으로.
    ttsArmFallback(done, 4000 + item.text.length * 400 / state.tts.rate);
  }

  // 끝 알림이 오지 않을 때 다음으로 넘기는 대비 시계. 일시 정지 동안은 멈춰 두었다가 남은 시간만큼 다시 건다
  // (⚠ 멈춘 동안 시계가 돌면 멈춘 문장을 건너뛴다).
  function ttsArmFallback(done, ms) {
    clearTimeout(tts.fallback?.timer);
    tts.fallback = { done, left: ms, start: Date.now(), timer: tts.paused ? 0 : setTimeout(done, ms) };
  }
  // 일시 정지·이어 읽기(직접 읽기 '읽는 중' 단추). 읽던 소리만 멈추고 대기열은 그대로 둔다.
  function ttsPause() {
    if (!tts.speaking || tts.paused) return;
    tts.paused = true;
    globalThis.speechSynthesis?.pause?.();
    BUILTIN?.pause?.();
    void tts.beepCtx?.suspend?.();
    const f = tts.fallback;
    if (f?.timer) {
      clearTimeout(f.timer);
      f.timer = 0;
      f.left = Math.max(0, f.left - (Date.now() - f.start));
    }
    renderTtsState();
    speakSync();
  }
  function ttsResume() {
    if (!tts.paused) return;
    tts.paused = false;
    globalThis.speechSynthesis?.resume?.();
    BUILTIN?.resume?.();
    void tts.beepCtx?.resume?.();
    const f = tts.fallback;
    if (f && !f.timer) {
      f.start = Date.now();
      f.timer = setTimeout(f.done, f.left);
    }
    renderTtsState();
    speakSync();
  }
  // 멈추기·끊기 전에 일시 정지를 푼다(멈춘 채로 끊으면 다음 소리도 멈춘 채로 남는다).
  function ttsUnpauseQuiet() {
    if (!tts.paused) return;
    tts.paused = false;
    globalThis.speechSynthesis?.resume?.();
    BUILTIN?.resume?.();
    void tts.beepCtx?.resume?.();
  }

  function ttsNext() {
    // 한국어 목소리가 없으면 읽지 않는다(정하지 않고 읽으면 브라우저가 온라인 목소리를 고를 수 있다).
    if (!ttsHasVoice()) tts.queue = [];
    if (tts.speaking || !tts.queue.length) {
      if (!tts.speaking) {
        ttsAnnounce("");
        tts.item = null;
      }
      renderTtsState();
      speakSync();
      return;
    }
    const item = tts.queue.shift();
    tts.item = item;
    tts.speaking = true;
    tts.preview = item.preview === true;
    ttsAnnounce(item.key || "");
    ttsSpeak(item, () => {
      tts.speaking = false;
      tts.preview = false;
      tts.item = null;
      ttsNext();
    });
    renderTtsState();
    speakSync();
  }

  function ttsStop() {
    ttsUnpauseQuiet();
    tts.queue = [];
    tts.speaking = false;
    tts.preview = false;
    tts.item = null;
    tts.run += 1;
    globalThis.speechSynthesis?.cancel();
    BUILTIN?.stop();
    ttsBeepStop();
    ttsAnnounce("");
    renderTtsState();
    speakSync();
  }

  // 다음으로: 읽던 채팅만 끊고 기다리는 다음 채팅을 읽는다(끊긴 소리의 끝 알림은 run 이 바뀌어 무시된다).
  function ttsSkip() {
    if (!tts.speaking) return;
    ttsUnpauseQuiet();
    tts.run += 1;
    tts.speaking = false;
    tts.preview = false;
    tts.item = null;
    globalThis.speechSynthesis?.cancel();
    BUILTIN?.stop();
    ttsBeepStop();
    ttsNext();
  }

  // 들어 보기: 읽던 것을 멈추고 바로 읽는다.
  function ttsPreview(slot, text = "읽어 주기를 들어 봅니다.") {
    if (!ttsHasVoice()) return;
    ttsStop();
    tts.queue.push({ text, voice: slot?.voice || ttsBaseVoice(), pitch: slot?.pitch || 1, key: "", preview: true });
    ttsNext();
  }

  // ── 직접 읽기(스트리머가 적은 글) ───────────────────────────────────────────
  // 목소리를 내기 힘들 때·방송 연출에 쓴다. 읽어 주기와 같은 다듬기(발음·약어·욕설 '삐')를 거쳐 이 창에서 읽는다.
  // 글을 문장마다 나눠(입력칸 안 위치를 기억) 차례로 읽고, 읽는 문장을 입력칸 뒤 강조 층(csBackdrop)에 칠한다.
  // 읽는 동안 입력칸은 읽기 전용이 되고, 문장을 누르면 그 문장부터 다시 읽는다(이전·다음 단추도 같은 일).
  // 대기열의 직접 읽기 항목은 item.speak = { run, index } 로 표시한다(채팅 대기열 자르기에서 버리지 않는다).
  const SPEAK_KEY = "cheeseChatSpeak";
  const SPEAK_PHRASES_KEY = "cheeseChatSpeakPhrases";
  const SPEAK_TEXT_MAX = 1000;
  const SPEAK_PHRASE_MAX = 300;
  const SPEAK_PHRASES_LIMIT = 50;
  const SPEAK_CHUNK = 110; // 한 문장이 이보다 길면 띄어쓰기에서 나눈다(ttsCleanText 는 TTS_TEXT_MAX 자까지만 둔다)
  const SPEAK_EDITOR_MAX = 0.6; // 입력칸은 창 높이의 60% 까지(목소리 칸까지 한 화면에 들어오는 만큼) 글에 맞춰 커진다
  const speakRun = { id: 0, text: "", segments: [], inEditor: false };
  function readSpeak(value) {
    const src = value && typeof value === "object" ? value : {};
    return { order: src.order === "queue" ? "queue" : "now", voice: typeof src.voice === "string" ? src.voice.slice(0, 200) : "" };
  }
  function readSpeakPhrases(value) {
    const out = [];
    for (const item of Array.isArray(value) ? value : []) {
      const text = String(item ?? "").trim().slice(0, SPEAK_PHRASE_MAX);
      if (text && !out.includes(text)) out.push(text);
      if (out.length >= SPEAK_PHRASES_LIMIT) break;
    }
    return out;
  }
  function saveSpeak() {
    void chrome.storage.local.set({ [SPEAK_KEY]: { order: state.speak.order, voice: state.speak.voice } });
  }
  function saveSpeakPhrases() {
    void chrome.storage.local.set({ [SPEAK_PHRASES_KEY]: state.speak.phrases });
  }
  // 글 → 문장 구간 [{ start, end }](글 안 위치). 줄 바꿈과 문장 끝(. ! ? … 。 ！ ？ 뒤 띄어쓰기)에서 나누고,
  // SPEAK_CHUNK 자보다 긴 문장은 띄어쓰기에서(없으면 그 자리에서) 나눈다. 앞뒤 빈칸은 빼고 위치를 잡는다.
  function speakSegments(text) {
    const source = String(text || "").slice(0, SPEAK_TEXT_MAX);
    const out = [];
    const push = (start, end) => {
      while (start < end && /\s/.test(source[start])) start += 1;
      while (end > start && /\s/.test(source[end - 1])) end -= 1;
      while (end - start > SPEAK_CHUNK) {
        const space = source.lastIndexOf(" ", start + SPEAK_CHUNK);
        const cut = space > start + SPEAK_CHUNK / 2 ? space : start + SPEAK_CHUNK;
        out.push({ start, end: cut });
        start = cut;
        while (start < end && /\s/.test(source[start])) start += 1;
      }
      if (end > start) out.push({ start, end });
    };
    const boundary = /\n+|(?<=[.!?…。！？])[ \t]+/gu;
    let from = 0;
    for (let match = boundary.exec(source); match; match = boundary.exec(source)) {
      push(from, match.index);
      from = match.index + match[0].length;
    }
    push(from, source.length);
    return out;
  }
  // 예전 조각 나누기(저장한 문장 등 입력칸 밖 글): 문장 구간의 글만.
  function speakChunks(text) {
    const source = String(text || "").slice(0, SPEAK_TEXT_MAX);
    return speakSegments(source).map((seg) => source.slice(seg.start, seg.end));
  }
  // 직접 읽기 목소리: 고른 것이 없거나 이제 없으면 읽어 주기 목소리.
  function speakVoice() {
    const id = state.speak.voice;
    if (id.startsWith("st:") && builtinOn()) return BUILTIN_VOICES.get(id.slice(3)) || ttsBaseVoice();
    return (id && ttsVoices().find((voice) => voice.voiceURI === id)) || ttsBaseVoice();
  }
  // 지금 읽는(또는 읽을 차례인) 직접 읽기 문장 번호. 없으면 -1.
  function speakCurrentIndex() {
    if (tts.item?.speak?.run === speakRun.id) return tts.item.speak.index;
    const next = tts.queue.find((item) => item.speak?.run === speakRun.id);
    return next ? next.speak.index : -1;
  }
  const speakActive = () => speakRun.id > 0 && speakCurrentIndex() >= 0;
  // 읽던 것만 끊는다(대기열은 그대로).
  function ttsCutCurrent() {
    if (!tts.speaking) return;
    ttsUnpauseQuiet();
    tts.run += 1;
    tts.speaking = false;
    tts.preview = false;
    tts.item = null;
    globalThis.speechSynthesis?.cancel();
    BUILTIN?.stop();
    ttsBeepStop();
  }
  // 이 글(run)의 index 번째 문장부터 읽는다. jump: 읽던 것을 끊고 바로(문장 누르기·이전·다음).
  function speakFrom(index, { jump = false } = {}) {
    tts.queue = tts.queue.filter((item) => item.speak?.run !== speakRun.id);
    const voice = speakVoice();
    const source = speakRun.text;
    const items = speakRun.segments.slice(index).map((seg, k) => ({
      text: ttsCleanText(source.slice(seg.start, seg.end), ttsBeepRules()),
      voice,
      pitch: 1,
      key: "",
      self: true,
      speak: { run: speakRun.id, index: index + k },
    })).filter((item) => item.text);
    if (!items.length) {
      speakStatus("읽을 글자가 없습니다.");
      if (tts.item?.speak?.run === speakRun.id) ttsCutCurrent();
      ttsNext();
      return false;
    }
    if (jump || state.speak.order === "now") {
      // 읽던 것만 끊고(기다리던 채팅은 남겨 이어 읽는다) 맨 앞에 넣는다.
      ttsCutCurrent();
      tts.queue.unshift(...items);
    } else {
      tts.queue.push(...items);
    }
    ttsNext();
    return true;
  }
  // 새 글 읽기. inEditor: 입력칸의 글이면 읽는 문장을 입력칸 안에서 강조한다.
  function speakText(raw, { inEditor = false } = {}) {
    if (!ttsHasVoice()) {
      speakStatus("읽을 목소리가 없습니다. 아래 AI 목소리를 받아 주세요.");
      return false;
    }
    const text = String(raw || "").slice(0, SPEAK_TEXT_MAX);
    tts.queue = tts.queue.filter((item) => !item.speak);
    if (tts.item?.speak) ttsCutCurrent();
    speakRun.id += 1;
    speakRun.text = text;
    speakRun.segments = speakSegments(text);
    speakRun.inEditor = inEditor;
    speakStatus("");
    return speakFrom(0);
  }
  let speakStatusTimer = 0;
  function speakStatus(text) {
    const node = $("csStatus");
    if (!node) return;
    setText(node, text);
    clearTimeout(speakStatusTimer);
    if (text) speakStatusTimer = setTimeout(() => setText(node, ""), 4000);
  }
  // 입력칸 높이: 글에 맞춰 커지되, 맨 위에서 볼 때 '목소리' 칸까지 한 화면에 들어오는 만큼(창 높이의
  // SPEAK_EDITOR_MAX 를 넘지 않음)까지만. 넘으면 입력칸 안에서 스크롤한다.
  // ⚠ 높이를 'auto' 로 잠깐 접으면 문서가 짧아져 스크롤이 맨 위로 튄다(화면을 내려 두면 몇 초 뒤 다시 그릴 때
  //   위로 올라갔다) → 글·폭·창 높이가 바뀔 때만 다시 재고, 잰 뒤 스크롤 위치를 되돌린다.
  let speakFitSig = "";
  function fitSpeakEditor() {
    const text = $("csText");
    if (!text || text.offsetParent === null) return;
    const sig = `${text.clientWidth}|${window.innerHeight}|${text.value}`;
    if (sig === speakFitSig) {
      $("csBackdrop").scrollTop = text.scrollTop;
      return;
    }
    speakFitSig = sig;
    const scrollX = window.scrollX;
    const scrollY = window.scrollY;
    // 두 열이면 설정 칸 전체(음량까지), 한 열이면 '목소리' 칸까지 한 화면에 들어오게.
    const left = $("csSettingsLeft");
    const right = $("csTts");
    const twoCol = left && right && right.offsetLeft > left.offsetLeft && Math.abs(right.offsetTop - left.offsetTop) < 2;
    const voiceField = twoCol ? left.parentElement : $("csVoice").closest(".cp-field");
    const below = voiceField ? Math.max(0, voiceField.getBoundingClientRect().bottom - text.getBoundingClientRect().bottom) : 0;
    const top = text.getBoundingClientRect().top + scrollY;
    const max = Math.round(Math.max(84, Math.min(window.innerHeight * SPEAK_EDITOR_MAX, window.innerHeight - top - below - 20)));
    text.style.height = "auto";
    const height = Math.min(text.scrollHeight, max);
    text.style.height = `${height}px`;
    text.style.overflowY = text.scrollHeight > max ? "auto" : "hidden";
    if (window.scrollY !== scrollY) window.scrollTo(scrollX, scrollY);
    // 스크롤 막대가 생기면 글 폭이 줄어 줄바꿈이 달라진다 → 강조 층도 같은 폭으로.
    const backdrop = $("csBackdrop");
    backdrop.style.right = `${Math.max(0, text.offsetWidth - text.clientWidth)}px`;
    backdrop.scrollTop = text.scrollTop;
  }
  // 강조 층: 입력칸과 같은 글·같은 줄바꿈으로 그리고(글자는 투명) 읽는 문장 칸에만 바탕색을 칠한다.
  function renderSpeakBackdrop() {
    const backdrop = $("csBackdrop");
    const text = $("csText");
    if (!backdrop || !text) return;
    const index = speakRun.inEditor && text.value === speakRun.text ? speakCurrentIndex() : -1;
    const sig = `${speakRun.id}|${index}|${text.value.length}`;
    if (backdrop.dataset.sig !== sig) {
      backdrop.dataset.sig = sig;
      const value = text.value;
      if (index < 0) backdrop.replaceChildren(document.createTextNode(`${value}\n`));
      else {
        const nodes = [];
        let at = 0;
        speakRun.segments.forEach((seg, i) => {
          if (seg.start > at) nodes.push(document.createTextNode(value.slice(at, seg.start)));
          const mark = el("mark", i === index ? "cs-seg is-now" : "cs-seg", value.slice(seg.start, seg.end));
          nodes.push(mark);
          at = seg.end;
        });
        nodes.push(document.createTextNode(`${value.slice(at)}\n`));
        backdrop.replaceChildren(...nodes);
      }
    }
    backdrop.scrollTop = text.scrollTop;
  }
  // 읽는 문장·진행에 맞춰 단추·강조를 고친다(대기열이 바뀔 때마다 ttsNext·ttsStop 에서 부른다).
  function speakSync() {
    const box = $("csSpeak");
    if (!box || box.hidden) return;
    const text = $("csText");
    const index = speakCurrentIndex();
    const active = index >= 0;
    const total = speakRun.segments.length;
    // 읽는 동안 입력칸은 읽기 전용(문장을 누르면 그 문장부터 읽기).
    const editorRun = active && speakRun.inEditor && text.value === speakRun.text;
    text.readOnly = editorRun;
    $("csEditor").classList.toggle("is-reading", editorRun);
    // 읽기 단추: 읽기(▶) → 읽는 중이면 누르면 일시 정지(⏸) → 멈춘 동안 누르면 이어 읽기(▶).
    const read = $("csRead");
    const paused = active && tts.paused;
    read.disabled = !active && !text.value.trim();
    read.classList.toggle("is-reading", active);
    read.classList.toggle("is-paused", paused);
    read.setAttribute("aria-label", !active ? "읽기" : paused ? "이어 읽기" : "일시 정지");
    // 글자는 '읽는 중 ' + '2/5' 두 조각: 줄이 좁으면 앞 조각을 빼고 숫자만 둔다(fitSpeakActions).
    setText(read.querySelector(".cs-read-word"), !active ? "읽기" : `${paused ? "일시 정지" : "읽는 중"} `);
    setText(read.querySelector(".cs-read-num"), active ? `${index + 1}/${total}` : "");
    read.querySelector(".cs-read-fill").style.width = active ? `${Math.round(((index + 1) / Math.max(1, total)) * 100)}%` : "0%";
    $("csPrev").disabled = !active || index <= 0;
    $("csNext").disabled = !active || index >= total - 1;
    $("csStop").disabled = !tts.speaking && !tts.queue.length;
    $("csClear").disabled = editorRun || !text.value;
    renderSpeakBackdrop();
    fitSpeakActions();
  }
  // 단추 줄은 늘 한 줄(줄바꿈 없음). 읽기 단추가 남는 자리를 채우고, 그 안에 글자가 다 들어가지 않으면
  // ① 멈추기 글자를 빼고 stop 아이콘만 ② 그래도 모자라면 읽기 단추의 '읽는 중' 글자를 빼고 숫자(2/5)만 둔다.
  // 창이 좁을 때나 읽기 단추 글자가 '일시 정지 12/30'처럼 길어질 때. 늘 다 붙여 본 뒤 넘치면 하나씩 뺀다.
  function fitSpeakActions() {
    const stop = $("csStop");
    const read = $("csRead");
    if (!stop || !read || !read.offsetParent) return;
    const over = () => read.scrollWidth > read.clientWidth + 1;
    stop.classList.remove("is-icon");
    read.classList.remove("is-compact");
    if (over()) stop.classList.add("is-icon");
    if (over()) read.classList.add("is-compact");
    if (stop.classList.contains("is-icon")) stop.dataset.help = "멈추기";
    else delete stop.dataset.help;
  }
  // 읽어 주기의 AI 목소리·욕설·빠르기·음량 칸: 직접 읽기 탭에서는 직접 읽기 상자 안으로, 다른 탭에서는 제자리로.
  const speakTtsFields = [];
  // 욕설 입력칸 안내 글: 직접 읽기의 오른쪽 열은 좁아 원래 글이 잘린다 → 짧게(추가 단추가 바로 옆에 있다).
  const SPEAK_BEEP_PLACEHOLDER = "'삐'로 바꿀 말 (예: 바보)";
  let beepPlaceholderHome = null;
  function placeSpeakTtsFields(intoSpeak) {
    const host = $("csTts");
    const voiceHost = $("csTtsVoice");
    if (!host || !voiceHost) return;
    const beepInput = $("cpTtsBeepInput");
    if (beepInput) {
      if (beepPlaceholderHome === null) beepPlaceholderHome = beepInput.placeholder;
      beepInput.placeholder = intoSpeak ? SPEAK_BEEP_PLACEHOLDER : beepPlaceholderHome;
    }
    if (!speakTtsFields.length) {
      for (const selector of [".cp-tts-builtin", ".cp-tts-beep", ".cp-tts-rate-field", ".cp-tts-volume-field"]) {
        const node = document.querySelector(`.cp-tts-settings ${selector}`);
        if (!node) continue;
        const home = document.createComment(`읽어 주기 ${selector} 자리`);
        node.before(home);
        speakTtsFields.push({ node, home });
      }
    }
    for (const { node, home } of speakTtsFields) {
      if (intoSpeak) {
        // AI 목소리는 왼쪽 열(목소리 아래), 욕설·빠르기·음량은 오른쪽 열
        const target = node.classList.contains("cp-tts-builtin") ? voiceHost : host;
        if (node.parentElement !== target) target.append(node);
      } else if (node.previousSibling !== home) home.after(node);
    }
  }
  function renderSpeak() {
    const box = $("csSpeak");
    if (!box) return;
    for (const button of box.querySelectorAll("[data-speak-order]")) {
      button.setAttribute("aria-pressed", String(button.dataset.speakOrder === state.speak.order));
    }
    const select = $("csVoice");
    const base = ttsBaseVoice();
    fillTtsVoiceSelect(select, { value: "", label: `기본${base ? ` (${ttsVoiceLabel(base)})` : ""}`, note: "" });
    const voice = state.speak.voice;
    const known = !voice || [...select.querySelectorAll(".cp-select-item")].some((item) => item.dataset.value === voice);
    select.dataset.value = known ? voice : "";
    syncSelect(select);
    setText($("csVoiceTest").querySelector("span"), tts.preview ? "멈추기" : "들어 보기");
    const text = $("csText").value;
    setText($("csCount"), `${text.length}/${SPEAK_TEXT_MAX}`);
    $("csSave").disabled = !text.trim() || state.speak.phrases.includes(text.trim().slice(0, SPEAK_PHRASE_MAX)) ||
      state.speak.phrases.length >= SPEAK_PHRASES_LIMIT;
    const list = $("csPhrases");
    const sig = JSON.stringify(state.speak.phrases);
    if (list.dataset.sig !== sig) {
      list.dataset.sig = sig;
      list.replaceChildren(...state.speak.phrases.map((phrase, index) => {
        const row = el("li", "cs-phrase");
        const read = el("button", "cs-phrase-read", phrase);
        read.type = "button";
        read.dataset.speakPhrase = String(index);
        read.dataset.help = "눌러서 이 문장 읽기";
        const remove = el("button", "cs-phrase-remove");
        remove.type = "button";
        remove.dataset.speakRemove = String(index);
        remove.setAttribute("aria-label", "이 문장 지우기");
        remove.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
        row.append(read, remove);
        return row;
      }));
    }
    $("csPhrasesEmpty").hidden = state.speak.phrases.length > 0;
    setText($("csPhraseCount"), state.speak.phrases.length ? `${state.speak.phrases.length}/${SPEAK_PHRASES_LIMIT}` : "");
    fitSpeakEditor();
    speakSync();
  }
  // 입력칸 글자 위치 → 문장 번호(문장 사이 빈칸이면 다음 문장).
  function speakSegmentAt(pos) {
    const segments = speakRun.segments;
    const found = segments.findIndex((seg) => pos <= seg.end);
    return found >= 0 ? found : segments.length - 1;
  }
  function wireSpeak() {
    const box = $("csSpeak");
    if (!box) return;
    const text = $("csText");
    const read = () => {
      if (speakActive()) {
        if (tts.paused) ttsResume();
        else ttsPause();
        return;
      }
      if (text.value.trim()) speakText(text.value, { inEditor: true });
      renderSpeak();
    };
    const step = (delta) => {
      const index = speakCurrentIndex();
      if (index < 0) return;
      const next = Math.max(0, Math.min(speakRun.segments.length - 1, index + delta));
      if (next !== index) speakFrom(next, { jump: true });
    };
    const onClick = (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      if (target.closest("#csRead")) read();
      else if (target.closest("#csPrev")) step(-1);
      else if (target.closest("#csNext")) step(1);
      else if (target.closest("#csStop")) {
        ttsStop();
        renderSpeak();
      } else if (target.closest("#csClear")) {
        text.value = "";
        renderSpeak();
        text.focus();
      } else if (target.closest("#csVoiceTest")) {
        if (tts.preview) ttsStop();
        else ttsPreview({ voice: speakVoice(), pitch: 1 }, "직접 읽기 목소리를 들어 봅니다.");
        renderSpeak();
      } else if (target.closest("#csSave")) {
        const phrase = text.value.trim().slice(0, SPEAK_PHRASE_MAX);
        if (!phrase || state.speak.phrases.includes(phrase) || state.speak.phrases.length >= SPEAK_PHRASES_LIMIT) return;
        state.speak.phrases = [...state.speak.phrases, phrase];
        saveSpeakPhrases();
        renderSpeak();
      } else if (target.closest("[data-speak-phrase]")) {
        const phrase = state.speak.phrases[Number(target.closest("[data-speak-phrase]").dataset.speakPhrase)];
        if (phrase) speakText(phrase);
        renderSpeak();
      } else if (target.closest("[data-speak-remove]")) {
        const index = Number(target.closest("[data-speak-remove]").dataset.speakRemove);
        state.speak.phrases = state.speak.phrases.filter((_, i) => i !== index);
        saveSpeakPhrases();
        renderSpeak();
      } else if (target.closest("[data-speak-order]")) {
        state.speak.order = target.closest("[data-speak-order]").dataset.speakOrder === "queue" ? "queue" : "now";
        saveSpeak();
        renderSpeak();
      }
    };
    box.addEventListener("click", onClick);
    $("csPhrasesSection").addEventListener("click", onClick);
    text.addEventListener("input", () => renderSpeak());
    text.addEventListener("scroll", () => {
      $("csBackdrop").scrollTop = text.scrollTop;
    });
    // 읽는 동안(읽기 전용) 입력칸의 문장을 누르면 그 문장부터 읽는다.
    text.addEventListener("click", () => {
      if (!text.readOnly || !speakActive()) return;
      speakFrom(speakSegmentAt(text.selectionStart), { jump: true });
    });
    text.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
      event.preventDefault();
      if (!text.readOnly) read();
    });
    window.addEventListener("resize", () => {
      if (state.tab !== "speak") return;
      fitSpeakEditor();
      fitSpeakActions();
    });
    $("csVoice").addEventListener("cp-select-change", (event) => {
      state.speak.voice = event.currentTarget.dataset.value || "";
      saveSpeak();
      renderSpeak();
    });
  }

  // 들어 보기 단추: 들어 보는 동안 멈추기(정지 아이콘)로 바뀌고, 목소리 펼침 메뉴는 잠근다(멈춘 뒤에 바꾼다).
  // 들어 보기 단추: 대화 탭에서 '나눠 주기'면 누를 때 나눠 줄 목소리 칩을 펼치고(칩을 눌러 들어 본다), 아니면 바로 들어 본다.
  function ttsSlotMode() {
    return ttsTabSource() === "talk" && state.tts.multi && ttsHasVoice() && ttsVoicePool().length > 1;
  }
  function renderTtsPreview() {
    const button = $("cpTtsTest");
    if (!button) return;
    const on = tts.preview === true;
    const slots = ttsSlotMode();
    button.setAttribute("aria-pressed", String(on));
    button.classList.toggle("is-playing", on);
    button.classList.toggle("is-slots", slots && !on);
    if (slots) button.setAttribute("aria-expanded", String(tts.slotsOpen === true));
    else button.removeAttribute("aria-expanded");
    setText(button.querySelector("span"), on ? "멈추기" : "들어 보기");
    button.dataset.help = on ? "들어 보기를 멈춥니다. 멈춘 뒤에 목소리를 바꿀 수 있습니다" : slots ? "나눠 줄 목소리를 펼쳐 골라 들어 봅니다" : "고른 목소리로 들어 봅니다";
    const select = $("cpTtsVoice");
    select.classList.toggle("is-locked", on);
    const open = select.querySelector(".cp-select-button");
    open.disabled = on;
    if (on) {
      select.querySelector(".cp-select-list").hidden = true;
      open.setAttribute("aria-expanded", "false");
    }
  }

  function ttsTabSource() {
    return state.tab === "raffle" || state.tab === "talk" ? state.tab : "poll";
  }

  function renderTtsState() {
    const node = $("cpTtsState");
    if (!node) return;
    let text = "";
    if (!ttsHasVoice()) text = globalThis.speechSynthesis ? "이 컴퓨터에 한국어 목소리가 없습니다 — AI 목소리를 받으면 읽습니다" : "읽을 목소리가 없습니다 — AI 목소리를 받으면 읽습니다";
    else if (tts.speaking && ttsBaseVoice()?.builtin && BUILTIN.state.loading) text = "AI 목소리를 불러오는 중";
    else if (tts.speaking) text = tts.queue.length ? `읽는 중(기다리는 채팅 ${tts.queue.length}개)` : "읽는 중";
    else if (ttsTabSource() === "talk" && !state.tts.sources.talk) text = "꺼짐";
    else if (navigator.userActivation && !navigator.userActivation.hasBeenActive) text = "창을 한 번 눌러야 소리가 나요";
    else text = "새 채팅을 기다리는 중";
    setText(node, text);
    renderTtsPreview();
    const skip = $("cpTtsSkip");
    if (skip) skip.disabled = !tts.speaking || tts.preview;

  }

  // 목소리 펼침 메뉴 채우기(읽어 주기·직접 읽기 공용). first: 맨 위 항목(자동 / 읽어 주기와 같게).
  // AI 목소리(받았으면) → 이 컴퓨터 목소리(즐겨 쓰는 것 먼저) → 그 밖의 목소리. 목록이 같으면 다시 그리지 않는다.
  function fillTtsVoiceSelect(select, first) {
    const voices = ttsVoices();
    const withBuiltin = builtinOn();
    const sig = `${first.label}|${withBuiltin ? "st|" : ""}${voices.map((voice) => voice.voiceURI).join("|")}`;
    if (select.dataset.sig === sig) return;
    select.dataset.sig = sig;
    const items = [first];
    if (withBuiltin) {
      items.push({ divider: "AI 목소리" });
      // 목록은 여성 1~5, 남성 1~5 순서(나눠 주기만 여성·남성 번갈아).
      const sorted = [...BUILTIN_VOICES.values()].sort((a, b) => a.builtin.localeCompare(b.builtin));
      for (const voice of sorted) items.push({ value: voice.voiceURI, label: ttsVoiceLabel(voice), note: "" });
      if (voices.length) items.push({ divider: "이 컴퓨터 목소리" });
    }
    const head = items.length;
    let others = false;
    for (const voice of voices) {
      const preferred = ttsRank(voice) < TTS_VOICE_PREFS.length;
      if (!preferred && !others && items.length > head) {
        others = true;
        items.push({ divider: "그 밖의 목소리" });
      }
      items.push({ value: voice.voiceURI, label: voice.name, note: voice.localService ? "" : "온라인" });
    }
    select.querySelector(".cp-select-list").replaceChildren(
      ...items.map((item) => {
        if (item.divider) {
          const divider = el("li", "cp-select-divider", item.divider);
          divider.setAttribute("role", "presentation");
          return divider;
        }
        const node = el("li", "cp-select-item");
        node.setAttribute("role", "option");
        node.dataset.value = item.value;
        node.append(el("span", "", item.label));
        if (item.note) node.append(el("small", "", item.note));
        return node;
      }),
    );
  }

  function renderTts() {
    const t = state.tts;
    if (!$("cpTtsOn")) return;
    const source = ttsTabSource();
    // 익명 투표는 투표자 채팅 카드가 없어 읽을 것이 없다 → 읽어 주기 칸을 숨긴다.
    // 직접 읽기 탭: 채팅 읽기 스위치는 숨기고(직접 읽기는 늘 읽는다) 목소리·빠르기·음량·'삐' 설정만 쓴다.
    const speakTab = state.tab === "speak";
    const section = document.querySelector(".cp-tts-settings");
    // 항목 룰렛은 채팅을 받지 않아 읽을 것이 없다.
    if (section) section.hidden = speakTab || state.tab === "wheel" || state.tab === "ladder" || state.tab === "timer" || (source === "poll" && state.snapshot?.anonymous === true);
    const onSwitch = $("cpTtsOn").closest(".cp-tts-switch");
    // 켜고 끄는 스위치: 대화는 상대 채팅, 투표·추첨은 OBS 에 띄운 카드 채팅(기본 켬 — 끄면 새 당첨자·투표자도 읽지 않는다).
    // 사람마다는 OBS 카드 닉네임 옆 스피커로 끄고, 리모컨 카드 🔊 로 켠 사람은 스위치와 상관없이 읽는다.
    // ⚠ 예전에는 투표·추첨 스위치가 없어 '앞으로 계속 끄기'를 하려면 당첨자가 나올 때마다 카드 스피커를 눌러야 했다.
    if (onSwitch) onSwitch.hidden = speakTab;
    $("cpTtsOn").checked = ttsSourceOn(source);
    $("cpTtsOn").setAttribute("aria-label", `${TTS_SOURCE_TEXT[source]} 읽어 주기`);
    setText($("cpTtsFor"), speakTab ? "직접 쓴 글(목소리·빠르기·음량)" : TTS_SOURCE_TEXT[source]);
    $("cpTtsFor").hidden = false;
    for (const button of document.querySelectorAll("[data-tts-multi]")) button.setAttribute("aria-pressed", String((button.dataset.ttsMulti === "on") === t.multi));
    for (const button of document.querySelectorAll("[data-tts-beep]")) button.setAttribute("aria-pressed", String((button.dataset.ttsBeep === "on") === t.beep));
    if ($("cpTtsBeepWords")) $("cpTtsBeepWords").hidden = !t.beep;
    renderTtsBeepWords();
    setText($("cpTtsRate"), `${t.rate.toFixed(1)}배`);
    const rateRange = $("cpTtsRateRange");
    if (rateRange) {
      if (document.activeElement !== rateRange) rateRange.value = String(t.rate);
      rateRange.style.setProperty("--fill", `${((t.rate - 0.5) / 1.5) * 100}%`);
    }
    const volume = Math.round(t.volume * 100);
    if (document.activeElement !== $("cpTtsVolume")) $("cpTtsVolume").value = String(volume);
    $("cpTtsVolume").style.setProperty("--fill", `${volume}%`);
    setText($("cpTtsVolumeText"), `${volume}%`);
    // 목소리: 직접 그린 펼침 메뉴(자동 + 한국어 목소리, 발음이 나은 순서). 즐겨 쓰는 목소리와 나머지 사이에 구분 줄.
    const select = $("cpTtsVoice");
    const voices = ttsVoices();
    const withBuiltin = builtinOn();
    const auto = withBuiltin ? BUILTIN_VOICES.get("F1") : voices[0];
    fillTtsVoiceSelect(select, { value: "", label: `자동${auto ? ` (${ttsVoiceLabel(auto)})` : ""}`, note: "" });
    const known = voices.some((voice) => voice.voiceURI === t.voice) || (withBuiltin && BUILTIN_VOICES.has(t.voice.slice(3)) && t.voice.startsWith("st:"));
    select.dataset.value = known ? t.voice : "";
    syncSelect(select);
    renderTtsBuiltin();
    // 나눠 줄 목소리(앞에서 10개): 눌러서 들어 본다.
    // 나눠 줄 목소리 칩은 '들어 보기'를 누르면 펼친다(늘 펼쳐 두지 않는다).
    const slotsBox = $("cpTtsSlots");
    slotsBox.hidden = !ttsSlotMode() || !tts.slotsOpen;
    const pool = ttsVoicePool().slice(0, 10);
    if (!ttsHasVoice()) pool.length = 0;
    const slotSig = pool.map((slot) => slot.label).join("|");
    if (slotsBox.dataset.sig !== slotSig) {
      slotsBox.dataset.sig = slotSig;
      slotsBox.replaceChildren(
        ...pool.map((slot, index) => {
          const button = el("button", "cp-tts-slot", `${index + 1}. ${slot.label}`);
          button.type = "button";
          button.dataset.ttsSlot = String(index);
          button.dataset.help = "눌러서 이 목소리로 들어 보기";
          return button;
        }),
      );
    }
    // 투표·추첨은 OBS 카드 스피커로 켜고 끄므로(기본 켬) 요약에는 대화 스위치만 적는다.
    setSummary($("cpTtsSummary"), [t.sources.talk ? "대화 켬" : "대화 꺼짐", ttsVoiceLabel(ttsBaseVoice()), `${t.rate.toFixed(1)}배`, `${volume}%`]);
    renderTtsState();
  }

  // AI 목소리 줄: 받기(진행 막대) → 받음(WebGPU/CPU)·지우기(두 번 누르기).
  const ttsBuiltinArm = { armed: false, timer: 0 };
  function renderTtsBuiltin() {
    const get = $("cpTtsBuiltinGet");
    if (!get || !BUILTIN) return;
    const b = BUILTIN.state;
    const installed = b.installed === true;
    get.hidden = installed;
    get.disabled = b.downloading || b.installed === null;
    setText(get, b.downloading ? "받는 중…" : "받기 (약 100MB)");
    const bar = $("cpTtsBuiltinProgress");
    bar.hidden = !b.downloading;
    bar.firstElementChild.style.width = `${Math.round(b.progress * 100)}%`;
    const remove = $("cpTtsBuiltinRemove");
    remove.hidden = !installed;
    remove.classList.toggle("is-armed", ttsBuiltinArm.armed);
    setText(remove, ttsBuiltinArm.armed ? "한 번 더 누르면 지웁니다" : "지우기");
    // 받은 뒤 상태는 칩으로(받음 | 그래픽 가속(WebGPU)·CPU·불러오는 중). 받는 중·오류는 글자.
    const stateNode = $("cpTtsBuiltinState");
    let parts = [];
    let chips = false;
    if (b.downloading) parts = [`${Math.round(b.progress * 100)}%`];
    else if (b.error) parts = [`받지 못했습니다: ${b.error}`];
    else if (installed) {
      chips = true;
      parts = ["받음"];
      if (b.loading) parts.push("불러오는 중");
      else if (b.backend) parts.push(b.backend === "webgpu" ? "그래픽 가속(WebGPU)" : "CPU");
    }
    const key = `${chips}|${parts.join("|")}`;
    if (stateNode.dataset.key !== key) {
      stateNode.dataset.key = key;
      stateNode.classList.toggle("is-chips", chips);
      stateNode.replaceChildren(...(chips ? parts.map((part, index) => el("span", `cp-tts-state-chip${index ? "" : " is-ok"}`, part)) : [document.createTextNode(parts.join(""))]));
    }
  }

  // 받기 전 동의 창: [받기] 단추, 받지 않은 채로 '읽어 주기'를 켜거나 [들어 보기]를 누를 때 뜬다.
  // '나중에'를 누르면 이 창에서는 켜기·들어 보기로 다시 띄우지 않는다([받기] 단추로는 언제든).
  // after.later: '나중에'로 닫을 때(컴퓨터 목소리로 들어 보기 등), after.done: 다 받은 뒤.
  const ttsModal = { after: null, declined: false };
  function ttsNeedsBuiltin() {
    return !!BUILTIN && BUILTIN.state.installed === false && !BUILTIN.state.downloading && !ttsModal.declined && !!$("cpTtsModal");
  }

  function openTtsModal(after = {}) {
    const modal = $("cpTtsModal");
    if (!modal || !BUILTIN) return false;
    ttsModal.after = after;
    if (!BUILTIN.state.downloading) $("cpTtsModalAgree").checked = false;
    setText($("cpTtsModalHost"), BUILTIN.HOST);
    // 10MB 단위(104MB·99MiB 어느 쪽으로 보아도 '약 100MB' — 받기 단추 글자와 같게)
    setText($("cpTtsModalSize"), `약 ${Math.round(BUILTIN.TOTAL / 1e7) * 10}MB`);
    setText($("cpTtsModalPrivacy"), `음성 합성에 사용되는 텍스트와 생성된 음성은 외부 서버로 전송되지 않습니다. 모델 다운로드 과정에서 IP 주소 등 일반적인 네트워크 접속 정보가 ${BUILTIN.HOST}에 전달될 수 있습니다.`);
    modal.hidden = false;
    renderTtsModal();
    (BUILTIN.state.downloading ? modal.querySelector('[data-tts-modal="later"]') : $("cpTtsModalAgree")).focus();
    return true;
  }

  function closeTtsModal(reason) {
    const modal = $("cpTtsModal");
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    const after = ttsModal.after || {};
    ttsModal.after = null;
    if (reason === "later" && !BUILTIN.state.downloading && !BUILTIN.state.installed) {
      ttsModal.declined = true;
      after.later?.();
    }
  }

  function renderTtsModal() {
    const modal = $("cpTtsModal");
    if (!modal || modal.hidden || !BUILTIN) return;
    const b = BUILTIN.state;
    const percent = Math.round(b.progress * 100);
    $("cpTtsModalAgreeRow").hidden = b.downloading;
    $("cpTtsModalProgress").hidden = !b.downloading;
    $("cpTtsModalProgress").querySelector(".cp-tts-progress > span").style.width = `${percent}%`;
    setText($("cpTtsModalProgressText"), b.downloading ? `${percent}% (${Math.round((b.progress * BUILTIN.TOTAL) / 1e6)}MB 받음)` : "");
    const error = $("cpTtsModalError");
    error.hidden = b.downloading || !b.error;
    setText(error, b.error ? `받지 못했습니다: ${b.error}` : "");
    const later = modal.querySelector('[data-tts-modal="later"]');
    setText(later, b.downloading ? "닫기 (계속 받기)" : "나중에");
    const get = modal.querySelector('[data-tts-modal="get"]');
    get.disabled = b.downloading || !$("cpTtsModalAgree").checked;
    setText(get, b.downloading ? "다운로드 중…" : b.error ? "다시 다운로드" : "동의 및 다운로드");
  }

  function startTtsDownload() {
    const after = ttsModal.after || {};
    void BUILTIN.download().then((ok) => {
      if (ok) {
        ttsAssign.map.clear();
        BUILTIN.preload();
        if (!$("cpTtsModal").hidden) closeTtsModal("done");
        after.done?.();
      }
      render();
      renderTtsModal();
    });
    renderTtsModal();
  }

  function ttsAdjust(what, dir) {
    if (what === "rate") state.tts.rate = Math.min(2, Math.max(0.5, Math.round((state.tts.rate + dir * 0.1) * 10) / 10));
    else state.tts.volume = Math.min(1, Math.max(0, Math.round((state.tts.volume + dir * 0.05) * 100) / 100));
    saveTts();
    renderTts();
  }

  // 욕설 '삐' 직접 추가한 말: 칩을 누르면 켜고 끈다(끈 말은 그대로 읽음), 지우기 단추로 지운다. 기본 목록은 보이지 않는다
  // (늘 켬). 목록은 접고 펼친다(기본 접힘, 이 창에서만 기억). 말을 추가하면 펼쳐서 보이고, 추가한 말이 없으면 접기 단추도 숨긴다.
  function renderTtsBeepWords() {
    const box = $("cpTtsBeepList");
    if (!box) return;
    const t = state.tts;
    const added = t.beepAdd.filter((w) => !TTS_BEEP_WORDS.includes(w.toLowerCase()));
    const words = added.map((word) => ({ word, added: true }));
    const off = new Set(t.beepOff.map((w) => w.toLowerCase()));
    const offCount = words.filter(({ word }) => off.has(word.toLowerCase())).length;
    setText($("cpTtsBeepCount"), `${added.length}개${offCount ? ` · 끔 ${offCount}` : ""}`);
    $("cpTtsBeepFold").hidden = !added.length;
    $("cpTtsBeepFold").setAttribute("aria-expanded", String(Boolean(tts.beepOpen)));
    box.hidden = !tts.beepOpen || !added.length;
    const sig = JSON.stringify([added, t.beepOff]);
    if (box.dataset.sig === sig) return;
    box.dataset.sig = sig;
    box.replaceChildren(...words.map(({ word, added: mine }) => {
      const chip = el("span", `cp-tts-beep-chip${mine ? " is-added" : ""}`);
      const toggle = el("button", "cp-tts-beep-word", word);
      toggle.type = "button";
      toggle.dataset.beepToggle = word;
      toggle.setAttribute("aria-pressed", String(!off.has(word.toLowerCase())));
      toggle.dataset.help = off.has(word.toLowerCase()) ? "꺼짐: 그대로 읽습니다. 누르면 켭니다" : "'삐'로 바꿉니다. 누르면 끕니다";
      chip.append(toggle);
      if (mine) {
        const remove = el("button", "cp-tts-beep-remove");
        remove.type = "button";
        remove.innerHTML = X_ICON;
        remove.dataset.beepRemove = word;
        remove.setAttribute("aria-label", `${word} 지우기`);
        remove.dataset.help = "목록에서 지우기";
        chip.append(remove);
      }
      return chip;
    }));
  }
  // 입력칸의 말을 더한다(쉼표로 여럿). 기본 목록에 있는 말이면 켜기만 한다.
  function ttsBeepAddFromInput() {
    const input = $("cpTtsBeepInput");
    const words = ttsBeepList(input?.value || "");
    if (!words.length) return;
    const lower = words.map((w) => w.toLowerCase());
    state.tts.beepOff = state.tts.beepOff.filter((w) => !lower.includes(w.toLowerCase()));
    state.tts.beepAdd = ttsBeepList([...state.tts.beepAdd, ...words.filter((w) => !TTS_BEEP_WORDS.includes(w.toLowerCase()))]);
    input.value = "";
    tts.beepOpen = true;
    saveTts();
    renderTtsBeepWords();
  }
  $("cpTtsBeepInput")?.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.isComposing) return;
    event.preventDefault();
    ttsBeepAddFromInput();
  });

  async function handleTtsClick(target) {
    const beep = target.closest("[data-tts-beep]");
    if (beep) {
      state.tts.beep = beep.dataset.ttsBeep === "on";
      saveTts();
      render();
      return true;
    }
    if (target.closest("#cpTtsBeepAddButton")) {
      ttsBeepAddFromInput();
      return true;
    }
    if (target.closest("#cpTtsBeepFold")) {
      tts.beepOpen = !tts.beepOpen;
      renderTtsBeepWords();
      return true;
    }
    const remove = target.closest("[data-beep-remove]");
    if (remove) {
      const word = remove.dataset.beepRemove;
      state.tts.beepAdd = state.tts.beepAdd.filter((w) => w !== word);
      state.tts.beepOff = state.tts.beepOff.filter((w) => w !== word);
      saveTts();
      renderTtsBeepWords();
      return true;
    }
    const toggle = target.closest("[data-beep-toggle]");
    if (toggle) {
      const word = toggle.dataset.beepToggle;
      state.tts.beepOff = state.tts.beepOff.includes(word) ? state.tts.beepOff.filter((w) => w !== word) : ttsBeepList([...state.tts.beepOff, word]);
      saveTts();
      renderTtsBeepWords();
      return true;
    }
    const multi = target.closest("[data-tts-multi]");
    if (multi) {
      state.tts.multi = multi.dataset.ttsMulti === "on";
      saveTts();
      render();
      return true;
    }
    const slot = target.closest("[data-tts-slot]");
    if (slot) {
      ttsPreview(ttsVoicePool()[Number(slot.dataset.ttsSlot)]);
      return true;
    }
    const voiceChip = target.closest("[data-tts-voice-of]");
    if (voiceChip) {
      const vid = Number(voiceChip.dataset.ttsVoiceOf);
      ttsNextSlot(vid);
      ttsPreview(ttsSlotOf(vid), "이 목소리로 읽어요.");
      render();
      return true;
    }
    const adjust = target.closest("[data-tts-adjust]");
    if (adjust) {
      const [what, dir] = adjust.dataset.ttsAdjust.split(":");
      ttsAdjust(what, Number(dir));
      return true;
    }
    if (target.closest("#cpTtsTest")) {
      if (tts.preview) ttsStop();
      else if (ttsSlotMode()) {
        tts.slotsOpen = !tts.slotsOpen;
        renderTts();
      }
      else if (ttsNeedsBuiltin()) openTtsModal({ later: () => ttsPreview(null), done: () => ttsPreview(null) });
      else ttsPreview(null);
      return true;
    }
    if (target.closest("#cpTtsStop")) {
      ttsStop();
      return true;
    }
    if (target.closest("#cpTtsSkip")) {
      ttsSkip();
      return true;
    }
    const personButton = target.closest("[data-tts-person]");
    if (personButton) {
      const [source, person] = personButton.dataset.ttsPerson.split("|");
      const set = tts.people[source];
      if (set) {
        if (set.has(person)) set.delete(person);
        else set.add(person);
      }
      for (const button of document.querySelectorAll(`[data-tts-person="${CSS.escape(personButton.dataset.ttsPerson)}"]`)) syncTtsPersonButton(button);
      if (tooltipFor === personButton) showHelp(personButton);
      return true;
    }
    // 말풍선을 누르면 그 채팅을 다시 읽는다.
    const again = target.closest("#ctPartners li[data-tts-key], #ctRoom [data-tts-key]");
    if (again) {
      ttsReplay(again.dataset.ttsKey);
      return true;
    }
    // 투표자 채팅·추첨 당첨자 카드의 채팅 말풍선(줄 안 글자 칸 — 시각 칸은 빼고)을 누르면 다시 읽는다.
    const sayAgain = target.closest("#cpSpotlight .cr-winner-chats li[data-tts-key] > span, #crWinners .cr-winner-chats li[data-tts-key] > span")?.closest("li");
    if (sayAgain) {
      ttsSayAgain(sayAgain.dataset.ttsKey, sayAgain.dataset.ttsMsg);
      return true;
    }
    if (target.closest("#cpTtsBuiltinGet") && BUILTIN) {
      openTtsModal();
      return true;
    }
    if (target.closest("#cpTtsBuiltinRemove") && BUILTIN) {
      clearTimeout(ttsBuiltinArm.timer);
      if (!ttsBuiltinArm.armed) {
        ttsBuiltinArm.armed = true;
        ttsBuiltinArm.timer = setTimeout(() => {
          ttsBuiltinArm.armed = false;
          renderTtsBuiltin();
        }, 3000);
        renderTtsBuiltin();
        return true;
      }
      ttsBuiltinArm.armed = false;
      ttsStop();
      await BUILTIN.remove();
      ttsAssign.map.clear();
      render();
      return true;
    }
    return false;
  }

  // 받기 동의 창 단추(리모컨·대화 OBS 창)
  function wireTtsModal() {
    const ttsModalNode = $("cpTtsModal");
    ttsModalNode?.addEventListener("click", (event) => {
      const choice = event.target.closest("[data-tts-modal]")?.dataset.ttsModal;
      if (choice === "later") closeTtsModal("later");
      else if (choice === "get" && BUILTIN && !BUILTIN.state.downloading && $("cpTtsModalAgree").checked) startTtsDownload();
    });
    $("cpTtsModalAgree")?.addEventListener("change", () => renderTtsModal());
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && ttsModalNode && !ttsModalNode.hidden) closeTtsModal("later");
    });
  }

  // 대화 OBS 창(리모컨 없이 읽을 수 있다): AI 목소리 상태를 읽고, 리모컨 없이 열렸는데 AI 목소리를 받지 않았으면 받기 안내를
  // 한 번 띄운다(채팅 프로필 팝업 '대화하기'로 처음 연 경우 등). 다 받으면 대화 읽어 주기도 켠다. '나중에'를 누르면 하루 동안
  // 창을 열 때 다시 띄우지 않는다(조작 줄 '읽어 주기'를 켤 때는 띄운다).
  const TTS_OBS_OFFER_LATER_KEY = "cheeseChatTtsObsOfferLater";
  if (OBS_TTS_READ && TAB_ID) {
    claimObsTtsReader();
    wireTtsModal();
    globalThis.speechSynthesis?.getVoices?.();
    if (BUILTIN) {
      BUILTIN.subscribe(() => renderTtsModal());
      void BUILTIN.refresh().then(() => {
        // AI 목소리 받기 안내는 대화 OBS 창에서만(채팅 프로필 '대화하기'로 리모컨 없이 처음 여는 경우).
        if (OBS_KIND !== "talk") return;
        setTimeout(async () => {
          let laterAt = 0;
          try {
            laterAt = Number(localStorage.getItem(TTS_OBS_OFFER_LATER_KEY)) || 0;
          } catch {}
          // 리모컨 없이 열렸을 때만(읽는 창은 이 창이 아니라 먼저 열린 다른 OBS 창일 수도 있다 — AI 목소리는 함께 쓴다).
          if ((await remoteOpen()) || !ttsNeedsBuiltin() || Date.now() - laterAt < 86400000) return;
          openTtsModal({
            later: () => {
              try {
                localStorage.setItem(TTS_OBS_OFFER_LATER_KEY, String(Date.now()));
              } catch {}
            },
            done: () => {
              if (state.tts.sources.talk) return;
              state.tts.sources.talk = true;
              saveTts();
              render();
            },
          });
        }, 800);
      });
    }
    window.addEventListener("pagehide", () => {
      BUILTIN?.stop();
      globalThis.speechSynthesis?.cancel();
    });
  }

  // ── 사다리 타기 ───────────────────────────────────────────────────────
  const LADDER_KEY = "cheeseChatLadder";
  const LADDER_LISTS_KEY = "cheeseChatLadderLists";
  const LADDER_WIDTH_KEY = "cheeseChatLadderObsResultsWidth";
  let ladderResultsWidth = 24;
  let ladderResultsDetached = false;
  let ladderPartsTimer = 0;
  const readLadderWidth = (value) => Number.isFinite(Number(value)) ? Math.min(45, Math.max(15, Math.round(Number(value)))) : 24;
  let ladderBusy = "";
  let ladderLoaded = false;
  let ladderFrame = 0;

  function readLadderEdit(value) {
    const config = LADDER.normalizeConfig(value);
    if (config.rows.length < 2) config.rows = [{ name: "", result: "" }, { name: "", result: "" }];
    return { ...config, list: LADDER.cleanText(value?.list, 20) };
  }

  function saveLadderEdit() {
    void chrome.storage.local.set({ [LADDER_KEY]: state.ladderEdit }).catch(() => ladderStatus("입력을 저장하지 못했습니다. 저장 공간을 확인해 주세요."));
  }

  function ladderLocked() {
    // 생성·섞기는 진행 상태를 기다릴 뿐이라 입력 전체를 잠갔다 풀어 화면을 깜빡이게 하지 않는다.
    return Boolean(ladderBusy && !["ladderBuild", "ladderShuffle"].includes(ladderBusy) || LADDER.isRevealing(state.ladder));
  }

  function ladderStatus(message) {
    setText($("clStatus"), message);
  }

  async function ladderCommand(cmd) {
    if (ladderBusy) return;
    ladderBusy = cmd;
    renderLadder();
    try {
      const response = await send({ type: "chatPoll:cmd", cmd, ...(cmd === "ladderBuild" ? { config: LADDER.normalizeConfig(state.ladderEdit) } : {}) });
      if (response?.ok === false || !response) ladderStatus(response?.error || "치지직 탭에 연결하지 못했습니다.");
      else { accept(response); ladderStatus(""); }
    } finally {
      ladderBusy = "";
      renderLadder();
    }
  }

  function ladderSvg(tag, attrs = {}) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
    return node;
  }

  const LADDER_QUESTION_ICON = lucide('<path d="M12 15c0-2.48 5-2.99 5-6.5a5 4.5 0 0 0-10 0"/><path d="M12 20h.01"/>');
  let ladderResizeObserver = null;
  const ladderGeometry = new WeakMap();
  let ladderNoticeBoard = "";
  const ladderNoticed = new Set();
  let ladderNoticeTimer = 0;
  let ladderNoticeUntil = 0;

  function clearLadderNotice() {
    clearTimeout(ladderNoticeTimer);
    ladderNoticeUntil = 0;
    document.querySelector(".cl-celebration")?.remove();
    for (const canvas of document.querySelectorAll(".cp-confetti[data-ladder-confetti]")) canvas.remove();
  }

  function watchLadderReveal(ladder) {
    const board = ladder?.board;
    const key = board ? JSON.stringify([board.id, board.rows, board.rungs, board.order, board.resultOrder, board.slants]) : "";
    if (key !== ladderNoticeBoard) {
      ladderNoticeBoard = key;
      ladderNoticed.clear();
      clearLadderNotice();
      // 처음부터 완료된 상태로 받은 창에서는 지난 결과의 축하를 다시 띄우지 않는다.
      for (const run of ladder?.runs || []) if (Date.now() >= run.at + LADDER.REVEAL_MS) ladderNoticed.add(`${run.index}:${run.at}`);
    }
    if (LADDER.isRevealing(ladder)) clearLadderNotice();
  }

  function setLadderResultBackground(node, board, exit) {
    delete node.dataset.ladderTone; delete node.dataset.ladderTeam;
    node.style.removeProperty("--cl-team-hue");
    const preset = board?.preset;
    const index = board?.resultOrder?.[exit] ?? exit;
    if (preset?.type === "teams") {
      const team = index % preset.count;
      node.dataset.ladderTone = "team"; node.dataset.ladderTeam = String(team + 1);
      // 크로마키의 초록 계열을 피하고, 참가자 경로색과 독립적으로 같은 팀에 같은 배경을 쓴다.
      node.style.setProperty("--cl-team-hue", (((team * 137.508) % 220 + 200) % 360).toFixed(2));
    } else if (["winner", "penalty"].includes(preset?.type) && index < preset.count) node.dataset.ladderTone = preset.type;
  }

  function appendLadderPairs(host, board, indices, celebration = false) {
    host.replaceChildren(...LADDER.resultGroups(board, indices).map((group) => {
      const pairs = group.indices.map((index) => {
        const pair = el("li", celebration ? "cl-celebration-pair" : "cl-pair");
        setLadderPersonColor(pair, board, index);
        setLadderResultBackground(pair, board, board.exits[index]);
        pair.append(el("b", "", LADDER.nameAt(board, index)), el("span", "", "→"), el("strong", "", LADDER.resultFor(board, index)));
        return pair;
      });
      if (!group.label) return pairs;
      const team = el("li", "cl-team"), members = el("ol", "cl-team-members");
      setLadderResultBackground(team, board, board.exits[group.indices[0]]);
      members.append(...pairs);
      team.append(el("h4", "cl-team-title", group.label), members);
      return team;
    }).flat());
  }

  function showLadderNotice(ladder) {
    if (!ladder?.board) { clearLadderNotice(); return; }
    const now = Date.now();
    if (ladderNoticeUntil && now >= ladderNoticeUntil) clearLadderNotice();
    const fresh = [];
    for (const run of ladder.runs) {
      const key = `${run.index}:${run.at}`;
      if (now < run.at + LADDER.REVEAL_MS || ladderNoticed.has(key)) continue;
      ladderNoticed.add(key);
      if (now - run.at - LADDER.REVEAL_MS < 4000) fresh.push(run.index);
    }
    if (!fresh.length || OBS_LADDER_PART || VIEW === "control" && state.tab !== "ladder") return;
    clearLadderNotice();
    const overlay = el("div", "cl-celebration");
    overlay.setAttribute("role", "status");
    // 숨은 창에서 늦게 도착을 그려도 두 창의 축하 카드가 같은 시각에 끝난다.
    ladderNoticeUntil = Math.max(...ladder.runs.filter((run) => fresh.includes(run.index)).map((run) => run.at + LADDER.REVEAL_MS + 4000));
    overlay.dataset.until = String(ladderNoticeUntil);
    const card = el("div", "cl-celebration-card");
    card.append(el("h2", "", fresh.length === 1 ? "사다리 결과" : `${fresh.length}명의 사다리 결과`));
    const list = el("ol", "cl-celebration-list");
    appendLadderPairs(list, ladder.board, fresh, true);
    card.append(list); overlay.append(card);
    const host = VIEW === "control" ? $("clGame").querySelector(".cl-play-area") : document.body;
    host.append(overlay);
    const before = new Set(document.querySelectorAll(".cp-confetti"));
    launchConfetti(card, CONFETTI_COLORS);
    for (const canvas of document.querySelectorAll(".cp-confetti")) if (!before.has(canvas)) canvas.dataset.ladderConfetti = "1";
    ladderNoticeTimer = setTimeout(clearLadderNotice, Math.max(0, ladderNoticeUntil - Date.now()));
  }

  function ladderIsLight() {
    return VIEW === "obs" ? state.obsBg === "light" : document.documentElement.dataset.theme !== "dark";
  }

  function ladderColor(board, slot) {
    const identity = board?.order?.[slot] ?? slot;
    const hue = ((identity * 137.508) % 220 + 200) % 360;
    return `hsl(${hue.toFixed(2)} 72% ${ladderIsLight() ? 39 : 70}%)`;
  }

  function setLadderPersonColor(node, board, slot) {
    node.style.setProperty("--cl-person-color", ladderColor(board, slot));
    node.dataset.ladderPerson = String(slot);
  }

  function ladderNodes(label, board, panel, isResult) {
    const group = el("div", `cl-node-group ${isResult ? "cl-result-group" : "cl-name-group"}`);
    group.setAttribute("role", "group"); group.setAttribute("aria-label", label);
    group.append(el("span", "cl-group-label", label));
    for (let local = 0; local < panel.count; local += 1) {
      const index = panel.start + local;
      const node = el("div", `cl-node ${isResult ? "cl-result" : "cl-name"}`);
      if (isResult) {
        node.append(el("span", "cl-result-text", "?"));
        node.dataset.ladderExit = String(index);
      } else {
        const name = LADDER.nameAt(board, index);
        node.append(el("span", "cl-name-text", name)); node.dataset.help = name;
        setLadderPersonColor(node, board, index);
      }
      group.append(node);
    }
    return group;
  }

  function observeLadderStage(host, plot) {
    if (!ladderResizeObserver) ladderResizeObserver = new ResizeObserver((entries) => {
      const hosts = new Set(entries.map((entry) => entry.target.closest(".cl-stage")).filter(Boolean));
      for (const node of hosts) if (node.isConnected) renderLadderStage(node, state.ladder);
    });
    ladderResizeObserver.observe(host);
    if (plot) ladderResizeObserver.observe(plot);
  }

  function renderLadderStage(host, ladder) {
    const board = ladder?.board;
    if (!board) {
      if (host.dataset.key !== `empty:${state.obsBg}`) {
        for (const old of host.querySelectorAll(".cl-plot")) ladderResizeObserver?.unobserve(old);
        host.dataset.key = `empty:${state.obsBg}`;
        delete host.dataset.structure;
        host.classList.remove("has-board", "is-folded", "is-concealed");
        host.replaceChildren(el("p", "cl-empty", VIEW === "obs" && state.obsBg === "chroma" ? "" : "참가자와 결과를 정하고 사다리를 만들어 주세요."));
      }
      return;
    }
    const panels = board.panels || LADDER.panelsFor(board.rows.length);
    const key = JSON.stringify([board, ladder.runs, ladderIsLight()]);
    const structure = JSON.stringify(panels);
    if (host.dataset.structure !== structure) {
      for (const old of host.querySelectorAll(".cl-plot")) ladderResizeObserver?.unobserve(old);
      host.dataset.structure = structure;
      host.classList.add("has-board"); host.classList.toggle("is-folded", panels.length > 1);
      const nodes = panels.map((panel, index) => {
        const node = el("section", `cl-panel${panel.reverse ? " is-reversed" : ""}`);
        node.dataset.ladderPanel = String(index);
        node.style.setProperty("--cl-count", panel.count);
        const plot = el("div", "cl-plot");
        const cover = el("div", "cl-cover"), message = el("div", "cl-cover-panel"), icon = el("span", "cl-cover-icon");
        icon.innerHTML = LADDER_QUESTION_ICON;
        message.append(icon, el("p", "", "시작하기를 클릭하면 사다리가 공개돼요")); cover.append(message);
        plot.append(ladderSvg("svg", { class: "cl-svg", role: "img", "aria-label": "가로줄과 대각선 사다리 경로", preserveAspectRatio: "none" }), cover);
        const names = ladderNodes("참가자", board, panel, false), results = ladderNodes("결과", board, panel, true);
        node.append(...(panel.reverse ? [results, plot, names] : [names, plot, results]));
        return node;
      });
      host.replaceChildren(...nodes);
      ladderGeometry.set(host, new Map());
      nodes.forEach((node) => observeLadderStage(host, node.querySelector(".cl-plot")));
    }
    if (host.dataset.key !== key) {
      host.dataset.key = key;
      for (const name of host.querySelectorAll(".cl-name")) {
        const index = Number(name.dataset.ladderPerson), text = LADDER.nameAt(board, index);
        setText(name.querySelector(".cl-name-text"), text); name.dataset.help = text;
        setLadderPersonColor(name, board, index);
      }
      for (const result of host.querySelectorAll(".cl-result")) {
        setText(result.querySelector(".cl-result-text"), "?");
        result.classList.remove("is-revealed");
        delete result.dataset.revealed; delete result.dataset.help; delete result.dataset.ladderPerson;
        result.style.removeProperty("--cl-person-color");
        setLadderResultBackground(result, null, null);
      }
      for (const svg of host.querySelectorAll(".cl-svg")) svg.removeAttribute("data-geometry");
    }
    const geometries = ladderGeometry.get(host);
    for (const [panelIndex, panel] of panels.entries()) {
      const node = host.querySelector(`[data-ladder-panel="${panelIndex}"]`), plot = node.querySelector(".cl-plot");
      const width = plot.clientWidth;
      const panelFont = `${Math.max(10, Math.min(VIEW === "obs" ? Math.max(11, Math.min(28, window.innerWidth * .011)) : 12, width / panel.count * .32)).toFixed(2)}px`;
      if (node.style.getPropertyValue("--cl-panel-font") !== panelFont) node.style.setProperty("--cl-panel-font", panelFont);
      const font = parseFloat(getComputedStyle(node.querySelector(".cl-result")).fontSize) || 13;
      const chars = Math.max(1, Math.floor((width / panel.count - 18) / font));
      const lines = Math.max(1, ...Array.from({ length: panel.count }, (_, i) => Math.ceil(Array.from(LADDER.resultAt(board, panel.start + i)).length / chars)));
      const resultHeight = `${Math.ceil((panels.length > 1 ? Math.min(3, lines) : lines) * font * 1.25 + 16)}px`;
      if (node.style.getPropertyValue("--cl-result-height") !== resultHeight) node.style.setProperty("--cl-result-height", resultHeight);
      const height = plot.clientHeight;
      if (!width || !height) continue;
      const svg = plot.querySelector("svg"), geometryKey = `${width}:${height}`;
      if (svg.dataset.geometry !== geometryKey) {
        svg.dataset.geometry = geometryKey; svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
        const x = (lane) => (lane - panel.start + .5) * width / panel.count;
        const y = (row) => panel.reverse ? height - 8 - row * Math.max(1, height - 16) / (board.rungs.length + 1) : 8 + row * Math.max(1, height - 16) / (board.rungs.length + 1);
        const line = (x1, y1, x2, y2, cls = "") => ladderSvg("line", { x1: x(x1), x2: x(x2), y1: y(y1), y2: y(y2), class: `cl-rail ${cls}` });
        const straight = Array.from({ length: panel.count }, (_, local) => line(panel.start + local, 0, panel.start + local, board.rungs.length + 1, "cl-straight-rail"));
        const network = ladderSvg("g", { class: "cl-rungs" });
        for (let lane = panel.start; lane < panel.start + panel.count; lane += 1) network.append(line(lane, 0, lane, board.rungs.length + 1));
        for (const [row, edges] of board.rungs.entries()) for (const edge of edges) {
          if (edge < panel.start || edge + 1 >= panel.start + panel.count) continue;
          const [from, to] = LADDER.rungEndpoints(board, row, edge);
          network.append(line(from.x, from.y, to.x, to.y, board.slants?.[row]?.includes(edge) ? "cl-slant" : ""));
        }
        const paths = new Map();
        for (const run of ladder.runs) {
          if (run.index < panel.start || run.index >= panel.start + panel.count) continue;
          const path = ladderSvg("path", { class: "cl-path", "data-ladder-person": run.index });
          path.style.setProperty("--cl-color", ladderColor(board, run.index)); path.style.strokeDashoffset = "0";
          const marker = ladderSvg("circle", { r: 5, class: "cl-marker", "data-ladder-marker": run.index }); marker.style.setProperty("--cl-color", ladderColor(board, run.index));
          paths.set(run.index, { path, marker });
        }
        svg.replaceChildren(...straight, network, ...[...paths.values()].flatMap((item) => [item.path, item.marker]));
        geometries.set(panel.start, { x, y, paths });
      }
      const started = ladder.runs.length > 0;
      plot.querySelector(".cl-cover").hidden = started;
      plot.querySelector(".cl-rungs").style.visibility = started ? "visible" : "hidden";
      for (const rail of plot.querySelectorAll(".cl-straight-rail")) rail.style.visibility = started ? "hidden" : "visible";
    }
    host.classList.toggle("is-concealed", !ladder.runs.length);
    updateLadderStage(host, ladder);
    if (LADDER.isRevealing(ladder)) queueLadderFrame();
  }

  function updateLadderStage(host, ladder, now = Date.now()) {
    const board = ladder?.board, geometries = ladderGeometry.get(host);
    if (!board || !geometries) return;
    for (const run of ladder.runs) {
      const geometry = [...geometries.values()].find((value) => value.paths.has(run.index));
      if (!geometry) continue;
      const item = geometry.paths.get(run.index), progress = Math.max(0, Math.min(1, (now - run.at) / LADDER.REVEAL_MS));
      const points = LADDER.pathProgress(board, run.index, progress);
      item.path.setAttribute("d", points.map((point, i) => `${i ? "L" : "M"}${geometry.x(point.x)},${geometry.y(point.y)}`).join(" "));
      item.path.dataset.progress = String(progress); item.path.style.opacity = now >= run.at ? "1" : "0";
      const point = points.at(-1);
      item.marker.setAttribute("cx", geometry.x(point.x)); item.marker.setAttribute("cy", geometry.y(point.y)); item.marker.style.opacity = now >= run.at ? "1" : "0";
      if (progress >= 1) {
        const exit = board.exits[run.index], label = host.querySelector(`[data-ladder-exit="${exit}"]`);
        if (label && !label.dataset.revealed) {
          const text = LADDER.resultAt(board, exit);
          setText(label.querySelector(".cl-result-text"), text); label.dataset.help = text;
          setLadderPersonColor(label, board, run.index);
          setLadderResultBackground(label, board, exit);
          label.classList.add("is-revealed"); label.dataset.revealed = "1";
        }
      }
    }
  }

  // 각 창이 받은 시작 시각으로 위치를 계산해 숨겼다 돌아와도 같은 구간을 그린다.
  function queueLadderFrame() {
    if (ladderFrame) return;
    ladderFrame = requestAnimationFrame(() => {
      ladderFrame = 0;
      const host = VIEW === "obs" ? document.querySelector(".cl-obs-stage") : state.tab === "ladder" ? $("clStage") : null;
      if (!host || !state.ladder?.board) return;
      updateLadderStage(host, state.ladder);
      if (LADDER.isRevealing(state.ladder)) queueLadderFrame();
      else render();
    });
  }

  function ladderResultKey(ladder) {
    return JSON.stringify([ladder?.board?.id, LADDER.revealed(ladder), ladder?.board?.rows, ladder?.board?.order, ladder?.board?.resultOrder, ladderIsLight()]);
  }

  function renderLadderResults(host, ladder) {
    const done = LADDER.revealed(ladder);
    const key = ladderResultKey(ladder);
    if (host.dataset.key === key) return;
    host.dataset.key = key;
    appendLadderPairs(host, ladder?.board, done);
  }

  function renderLadder() {
    $("clGame").setAttribute("aria-busy", String(Boolean(ladderBusy)));
    const ladder = state.ladder;
    const locked = ladderLocked();
    const usable = state.connected && state.allowed;
    const board = ladder?.board;
    const edit = state.ladderEdit;
    const inputKey = JSON.stringify(edit.rows);
    const rows = $("clRows");
    if (rows.dataset.key !== inputKey) {
      rows.dataset.key = inputKey;
      rows.replaceChildren(...edit.rows.map((row, index) => {
        const li = el("li", "cl-row");
        li.append(el("span", "cl-number", String(index + 1)));
        for (const field of ["name", "result"]) {
          const input = el("input", "cp-step-input");
          input.type = "text"; input.maxLength = LADDER.TEXT_MAX;
          input.autocomplete = "off"; input.value = row[field];
          input.dataset.ladderField = field; input.dataset.ladderRow = String(index);
          if (field === "name") input.style.color = ladderColor(null, index);
          input.setAttribute("aria-label", `${index + 1}번 ${field === "name" ? "참가자" : "결과"}`);
          li.append(input);
        }
        const remove = el("button", "cp-button is-danger");
        remove.innerHTML = X_ICON;
        remove.type = "button"; remove.dataset.ladderRemove = String(index);
        remove.setAttribute("aria-label", `${index + 1}번 줄 지우기`);
        li.append(remove);
        return li;
      }));
    }
    for (const input of rows.querySelectorAll("input")) {
      input.disabled = locked;
      if (input.dataset.ladderField === "name") input.style.color = ladderColor(null, Number(input.dataset.ladderRow));
    }
    for (const button of rows.querySelectorAll("button")) button.disabled = locked || edit.rows.length <= 2;
    $("clAdd").disabled = locked || edit.rows.length >= LADDER.MAX_PLAYERS;
    $("clAddMany").disabled = locked || edit.rows.length >= LADDER.MAX_PLAYERS;
    $("clAddCount").disabled = locked;
    setText($("clAddMany"), `${Math.max(1, Math.min(LADDER.MAX_PLAYERS, Math.round(Number($("clAddCount").value)) || 1))}행 추가`);
    syncSpinButtons($("clAddCount"));
    for (const button of document.querySelectorAll('[data-spin-for="clAddCount"]')) button.disabled ||= locked;
    $("clShuffle").disabled = !usable || locked || !board || Boolean(ladder.runs.length);
    $("clTitle").disabled = locked;
    if (document.activeElement !== $("clTitle")) $("clTitle").value = edit.title;
    setText($("clCount"), `${edit.rows.length}/${LADDER.MAX_PLAYERS}명`);
    $("clBuild").disabled = !usable || locked || !ladderLoaded || Boolean(LADDER.configError(edit));
    setText($("clBuild"), board ? "새 사다리 만들기" : "사다리 만들기");
    const left = (board?.rows.length || 0) - (ladder?.runs.length || 0);
    $("clNext").disabled = !usable || locked || !left;
    $("clAll").disabled = !usable || locked || !left;
    setText($("clNext"), ladder?.runs.length ? "다음 한 명" : "시작하기");
    $("clReset").disabled = locked;
    setText($("clGameTitle"), board?.title || "사다리 타기");
    const changed = board && JSON.stringify(LADDER.normalizeConfig(board)) !== JSON.stringify(LADDER.normalizeConfig(edit));
    setText($("clHint"), locked ? "사다리를 내려가는 중입니다." : changed ? "입력이 바뀌었습니다. 새 사다리를 만들면 반영됩니다." : board ? `${LADDER.revealed(ladder).length}/${board.rows.length}명 공개` : LADDER.configError(edit) || "사다리를 만들 준비가 됐습니다.");
    renderLadderStage($("clStage"), ladder);
    renderLadderResults($("clResults"), ladder);
    $("clResultsEmpty").hidden = LADDER.revealed(ladder).length > 0;
    // 프리셋으로 정한 결과는 글자로 복사할 수 있다(공개된 사람이 있을 때).
    $("clCopyResults").hidden = !board?.preset || !LADDER.revealed(ladder).length;
    renderLadderPresets(locked);
    renderLadderLists(locked);
    showLadderNotice(ladder);
    for (const node of document.querySelectorAll(".cl-celebration [data-ladder-person]")) setLadderPersonColor(node, board, Number(node.dataset.ladderPerson));
  }

  function applyLadderPreset(type = state.ladderEdit.preset?.type, count = state.ladderEdit.preset?.count) {
    const preset = LADDER.normalizePreset({ type, count }, state.ladderEdit.rows.length);
    if (!preset) { delete state.ladderEdit.preset; return; }
    state.ladderEdit.preset = preset;
    const results = LADDER.presetResults(preset, state.ladderEdit.rows.length);
    state.ladderEdit.rows.forEach((row, i) => { row.result = results[i]; });
  }

  function renderLadderPresets(locked) {
    const preset = state.ladderEdit.preset;
    for (const button of document.querySelectorAll("[data-ladder-preset]")) {
      button.disabled = locked;
      button.setAttribute("aria-pressed", String(button.dataset.ladderPreset === preset?.type));
    }
    const options = $("clPresetOptions");
    options.hidden = !preset || preset.type === "order";
    if (options.hidden) return;
    setText($("clPresetCountLabel"), preset.type === "teams" ? "팀 수" : preset.type === "winner" ? "당첨 인원" : "벌칙 인원");
    const select = $("clPresetCount");
    const key = `${preset.type}:${state.ladderEdit.rows.length}`;
    if (select.dataset.key !== key) {
      select.dataset.key = key;
      const start = preset.type === "teams" ? 2 : 1;
      select.querySelector(".cp-select-list").replaceChildren(...Array.from({ length: state.ladderEdit.rows.length - start + 1 }, (_, i) => {
        const option = el("li", "cp-select-item");
        option.dataset.value = String(i + start); option.setAttribute("role", "option");
        option.append(el("span", "", `${i + start}${preset.type === "teams" ? "팀" : "명"}`));
        return option;
      }));
    }
    select.dataset.value = String(preset.count);
    select.querySelector("button").disabled = locked;
    if (locked) openSelect(select, false);
    syncSelect(select);
  }

  async function resetLadder() {
    if (ladderBusy || LADDER.isRevealing(state.ladder) || !confirmFirst($("clReset"))) return;
    ladderBusy = "ladderReset"; render();
    try {
      if (state.connected && state.allowed) {
        const response = await send({ type: "chatPoll:cmd", cmd: "ladderReset" });
        if (!response || response.ok === false) { ladderStatus(response?.error || "치지직 탭에 연결하지 못했습니다."); return; }
        accept(response);
      } else state.ladder = null;
      clearLadderNotice();
      state.ladderEdit = readLadderEdit(null);
      $("clListName").value = "";
      $("clAddCount").value = "5";
      setText($("clListStatus"), "");
      ladderStatus("");
      saveLadderEdit();
    } finally { ladderBusy = ""; render(); }
  }

  function renderLadderLists(locked) {
    const select = $("clListSelect");
    const key = JSON.stringify(state.ladderLists);
    if (select.dataset.key !== key) {
      select.dataset.key = key;
      const options = state.ladderLists.map((list, i) => {
        const option = el("li", "cp-select-item");
        option.setAttribute("role", "option"); option.dataset.value = String(i);
        option.append(el("span", "", list.name), el("small", "", `${list.rows.length}명`));
        return option;
      });
      if (!options.length) {
        const empty = el("li", "cp-select-item", "저장한 목록이 없습니다");
        empty.dataset.value = ""; empty.setAttribute("role", "option"); empty.setAttribute("aria-disabled", "true"); options.push(empty);
      }
      select.querySelector(".cp-select-list").replaceChildren(...options);
    }
    const current = state.ladderLists.findIndex((list) => list.name === state.ladderEdit.list);
    select.dataset.value = current >= 0 ? String(current) : "";
    syncSelect(select);
    if (current < 0) setText(select.querySelector(".cp-select-label"), "목록 불러오기");
    select.querySelector("button").disabled = locked;
    if (locked) openSelect(select, false);
    $("clListDelete").disabled = locked || current < 0;
    $("clListSave").disabled = locked || Boolean(LADDER.configError(state.ladderEdit));
    $("clListName").disabled = locked;
  }

  function wireLadderWidth(grip, layout) {
    let drag = false;
    const apply = (value) => {
      ladderResultsWidth = readLadderWidth(value);
      layout.style.setProperty("--cl-side-width", `${ladderResultsWidth}%`);
      grip.setAttribute("aria-valuenow", String(ladderResultsWidth));
    };
    const save = () => void chrome.storage.local.set({ [LADDER_WIDTH_KEY]: ladderResultsWidth }).catch(() => {});
    grip.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      drag = true; grip.setPointerCapture(event.pointerId); event.preventDefault();
    });
    grip.addEventListener("pointermove", (event) => {
      if (!drag) return;
      const rect = layout.getBoundingClientRect();
      if (rect.width) apply((rect.right - event.clientX) / rect.width * 100);
    });
    const finish = () => { if (drag) { drag = false; save(); } };
    grip.addEventListener("pointerup", finish); grip.addEventListener("lostpointercapture", finish);
    grip.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "Home"].includes(event.key)) return;
      event.preventDefault();
      apply(event.key === "Home" ? 24 : ladderResultsWidth + (event.key === "ArrowLeft" ? 1 : -1) * (event.shiftKey ? 5 : 1)); save();
    });
    grip.addEventListener("dblclick", () => { apply(24); save(); });
  }

  async function refreshLadderParts() {
    if (VIEW !== "obs" || OBS_KIND !== "ladder" || OBS_LADDER_PART) return;
    const tabs = await chrome.tabs.query({ url: chrome.runtime.getURL("chatPoll.html*") }).catch(() => []);
    const detached = tabs.some((tab) => {
      try {
        const url = new URL(tab.url || "");
        return Number(url.searchParams.get("tab")) === TAB_ID && url.searchParams.get("view") === "obs" && url.searchParams.get("kind") === "ladder" && url.searchParams.get("part") === "results";
      } catch { return false; }
    });
    if (detached !== ladderResultsDetached) { ladderResultsDetached = detached; render(); }
  }

  function scheduleLadderParts() {
    clearTimeout(ladderPartsTimer); ladderPartsTimer = setTimeout(() => void refreshLadderParts(), 100);
  }

  if (VIEW === "obs" && OBS_KIND === "ladder" && !OBS_LADDER_PART) {
    void refreshLadderParts();
    chrome.tabs?.onCreated?.addListener(scheduleLadderParts);
    chrome.tabs?.onRemoved?.addListener(scheduleLadderParts);
    chrome.tabs?.onUpdated?.addListener((_id, info) => { if (info.url || info.status === "complete") scheduleLadderParts(); });
  }

  function renderObsLadder(card) {
    document.body.dataset.obsKind = "ladder";
    document.body.dataset.ladderPart = OBS_LADDER_PART;
    document.body.style.setProperty("--cl-content-scale", state.obsScale / 100);
    if (card.dataset.key !== "ladder") {
      card.dataset.key = "ladder";
      const title = el("h1", "cp-obs-title cl-obs-title"), layout = el("div", "cl-play-area cl-obs-layout");
      const stage = el("div", "cl-stage cl-obs-stage"), side = el("section", "cl-result-side");
      const head = el("div", "cl-result-head"), popout = el("button", "cw-popout cl-results-popout");
      popout.type = "button"; popout.innerHTML = POPOUT_ICON;
      popout.setAttribute("aria-label", "공개된 결과만 별도 OBS 창으로 열기");
      popout.dataset.help = "공개된 결과만 따로 엽니다. 그 창을 닫으면 이 자리에 다시 보입니다.";
      popout.addEventListener("click", () => void openObs("ladder", "", "results"));
      popout.hidden = Boolean(OBS_LADDER_PART);
      head.append(el("h3", "", "공개된 결과"), popout);
      side.append(head, el("p", "cl-results-empty", "결과를 공개하면 여기에 쌓입니다."), el("ol", "cl-results cl-obs-results"));
      const grip = el("div", "cl-side-grip");
      grip.tabIndex = 0; grip.setAttribute("role", "separator"); grip.setAttribute("aria-orientation", "vertical");
      grip.setAttribute("aria-label", "공개된 결과 너비 조절"); grip.setAttribute("aria-valuemin", "15"); grip.setAttribute("aria-valuemax", "45");
      grip.dataset.help = "끌거나 좌우 방향키로 결과 너비를 바꿉니다. 두 번 누르면 원래 너비로 돌아갑니다.";
      grip.append(el("span", "", "⋮"));
      wireLadderWidth(grip, layout);
      layout.append(stage, grip, side); card.replaceChildren(title, layout);
    }
    const layout = card.querySelector(".cl-obs-layout"), stage = layout.querySelector(".cl-obs-stage"), side = layout.querySelector(".cl-result-side"), grip = layout.querySelector(".cl-side-grip");
    layout.style.setProperty("--cl-side-width", `${ladderResultsWidth}%`);
    grip.setAttribute("aria-valuenow", String(ladderResultsWidth));
    const resultsOnly = Boolean(OBS_LADDER_PART), detached = !resultsOnly && ladderResultsDetached;
    layout.classList.toggle("is-solo", resultsOnly || detached);
    stage.hidden = resultsOnly; side.hidden = detached; grip.hidden = resultsOnly || detached;
    setText(card.querySelector(".cl-obs-title"), state.ladder?.board?.title || "사다리 타기");
    if (!resultsOnly) renderLadderStage(stage, state.ladder);
    renderLadderResults(layout.querySelector(".cl-obs-results"), state.ladder);
    layout.querySelector(".cl-results-empty").hidden = LADDER.revealed(state.ladder).length > 0;
    showLadderNotice(state.ladder);
    for (const node of document.querySelectorAll(".cl-celebration [data-ladder-person]")) setLadderPersonColor(node, state.ladder?.board, Number(node.dataset.ladderPerson));
    if (!state.obsSized && state.obsOptsLoaded) {
      state.obsSized = true;
      if (state.obsSize === "custom" && !resultsOnly) requestAnimationFrame(sizeObsWindowOnce);
    }
  }

  function ladderObsControls(group, button) {
    group("is-make", "", [button("remote", "리모컨", OBS_REMOTE_BUTTON)]);
    const ladder = state.ladder;
    const left = (ladder?.board?.rows.length || 0) - (ladder?.runs.length || 0);
    const disabled = !state.allowed || !left || LADDER.isRevealing(ladder);
    group("is-act", "사다리", [button("ladderShuffle", "섞기", { disabled: !state.allowed || !ladder?.board || Boolean(ladder?.runs.length) }), button("ladderNext", ladder?.runs.length ? "다음 한 명" : "시작하기", { tone: "accent", disabled }), button("ladderAll", "모두 내려가기", { disabled })]);
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && (state.tab === "ladder" || OBS_KIND === "ladder")) render();
  });

  function wireLadder() {
    void chrome.storage.local.get([LADDER_KEY, LADDER_LISTS_KEY]).then((data) => {
      state.ladderEdit = readLadderEdit(data[LADDER_KEY]);
      state.ladderLists = LADDER.normalizeLists(data[LADDER_LISTS_KEY]);
    }).catch(() => {}).finally(() => { ladderLoaded = true; render(); });
    $("clRows").addEventListener("keydown", (event) => {
      const field = event.target.dataset.ladderField;
      if (!field || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
      const row = Number(event.target.dataset.ladderRow);
      let target = null;
      if (event.key === "Enter" && field === "name") {
        event.preventDefault();
        target = $("clRows").querySelector(`[data-ladder-row="${row + 1}"][data-ladder-field="name"]`);
      } else if (event.key === "Tab") {
        const fields = [...$("clRows").querySelectorAll("input:not(:disabled)")];
        target = fields[fields.indexOf(event.target) + (event.shiftKey ? -1 : 1)];
        if (target) event.preventDefault();
      }
      if (target) { target.focus(); target.scrollIntoView({ block: "nearest" }); }
    });
    const addCount = $("clAddCount");
    const syncAddCount = (commit = false) => {
      const count = Math.max(1, Math.min(LADDER.MAX_PLAYERS, Math.round(Number(addCount.value)) || 1));
      if (commit) addCount.value = String(count);
      setText($("clAddMany"), `${count}행 추가`); syncSpinButtons(addCount);
    };
    addCount.addEventListener("input", () => syncAddCount());
    addCount.addEventListener("change", () => syncAddCount(true));
    addCount.addEventListener("keydown", (event) => {
      if (!["ArrowUp", "ArrowDown"].includes(event.key)) return;
      event.preventDefault(); stepSpin(addCount, event.key === "ArrowUp" ? 1 : -1, event.shiftKey);
    });
    $("clRows").addEventListener("input", (event) => {
      if (ladderLocked()) return;
      const field = event.target.dataset.ladderField;
      const row = state.ladderEdit.rows[Number(event.target.dataset.ladderRow)];
      if (!row || !["name", "result"].includes(field)) return;
      row[field] = event.target.value.slice(0, LADDER.TEXT_MAX);
      if (field === "result") delete state.ladderEdit.preset;
      state.ladderEdit.list = "";
      // 입력 중인 줄을 다시 만들지 않아 초점과 선택 범위를 유지한다.
      $("clRows").dataset.key = JSON.stringify(state.ladderEdit.rows);
      saveLadderEdit(); renderLadder();
    });
    $("clTitle").addEventListener("input", (event) => {
      if (ladderLocked()) return;
      state.ladderEdit.title = event.target.value.slice(0, LADDER.TEXT_MAX);
      state.ladderEdit.list = "";
      saveLadderEdit(); renderLadder();
    });
    $("clInputs").addEventListener("click", (event) => {
      if (ladderLocked()) return;
      const remove = event.target.closest("[data-ladder-remove]");
      if (remove && state.ladderEdit.rows.length > 2) state.ladderEdit.rows.splice(Number(remove.dataset.ladderRemove), 1);
      else if (event.target.closest("#clAdd, #clAddMany") && state.ladderEdit.rows.length < LADDER.MAX_PLAYERS) {
        const count = event.target.closest("#clAddMany") ? Math.max(1, Math.min(48, Math.round(Number($("clAddCount").value)) || 1)) : 1;
        const add = Math.min(count, LADDER.MAX_PLAYERS - state.ladderEdit.rows.length);
        for (let i = 0; i < add; i += 1) state.ladderEdit.rows.push({ name: "", result: "" });
      }
      else return;
      applyLadderPreset();
      state.ladderEdit.list = "";
      saveLadderEdit(); renderLadder();
    });
    for (const [id, cmd] of [["clBuild", "ladderBuild"], ["clNext", "ladderNext"], ["clAll", "ladderAll"], ["clShuffle", "ladderShuffle"]]) {
      $(id).addEventListener("click", () => void ladderCommand(cmd));
    }
    $("clOpenObs").addEventListener("click", () => void openObs("ladder"));
    $("clReset").addEventListener("click", () => void resetLadder());
    $("clCopyResults")?.addEventListener("click", () => {
      const text = ladderCopyText(state.ladder?.board, LADDER.revealed(state.ladder));
      if (text) void copyToClipboard(text, "clCopyDone");
    });
    for (const button of document.querySelectorAll("[data-ladder-preset]")) button.addEventListener("click", () => {
      if (ladderBusy || LADDER.isRevealing(state.ladder)) return;
      applyLadderPreset(button.dataset.ladderPreset, button.dataset.ladderPreset === "teams" ? 2 : 1);
      state.ladderEdit.list = "";
      saveLadderEdit(); renderLadder();
    });
    $("clPresetCount").addEventListener("cp-select-change", () => {
      if (ladderBusy || LADDER.isRevealing(state.ladder)) return;
      applyLadderPreset(state.ladderEdit.preset?.type, Number($("clPresetCount").dataset.value));
      state.ladderEdit.list = "";
      saveLadderEdit(); renderLadder();
    });
    $("clListSelect").addEventListener("cp-select-change", () => {
      if (ladderBusy || LADDER.isRevealing(state.ladder)) return;
      const value = $("clListSelect").dataset.value;
      const list = value !== "" && state.ladderLists[Number(value)];
      if (!list) return;
      state.ladderEdit = { ...LADDER.normalizeConfig(list), list: list.name };
      $("clListName").value = list.name;
      saveLadderEdit(); renderLadder();
      setText($("clListStatus"), `'${list.name}' 목록을 불러왔습니다.`);
    });
    $("clListSave").addEventListener("click", async () => {
      if (ladderBusy || LADDER.isRevealing(state.ladder)) return;
      const name = LADDER.cleanText($("clListName").value, 20);
      if (!name) { setText($("clListStatus"), "목록 이름을 적어 주세요."); return; }
      if (LADDER.configError(state.ladderEdit)) return;
      const at = state.ladderLists.findIndex((list) => list.name === name);
      if (at < 0 && state.ladderLists.length >= 20) { setText($("clListStatus"), "목록은 20개까지 저장합니다."); return; }
      const lists = [...state.ladderLists];
      const entry = { name, ...LADDER.normalizeConfig(state.ladderEdit) };
      if (at >= 0) lists[at] = entry; else lists.push(entry);
      try {
        await chrome.storage.local.set({ [LADDER_LISTS_KEY]: lists });
        state.ladderLists = lists; state.ladderEdit.list = name;
        saveLadderEdit(); renderLadder();
        setText($("clListStatus"), `'${name}' 목록을 저장했습니다.`);
      } catch { setText($("clListStatus"), "목록을 저장하지 못했습니다. 저장 공간을 확인해 주세요."); }
    });
    $("clListDelete").addEventListener("click", async () => {
      if (ladderBusy || LADDER.isRevealing(state.ladder) || !state.ladderEdit.list || !confirmFirst($("clListDelete"))) return;
      const lists = state.ladderLists.filter((list) => list.name !== state.ladderEdit.list);
      try {
        await chrome.storage.local.set({ [LADDER_LISTS_KEY]: lists });
        state.ladderLists = lists; state.ladderEdit.list = "";
        saveLadderEdit(); renderLadder();
        setText($("clListStatus"), "목록을 지웠습니다. 지금 입력은 그대로 남습니다.");
      } catch { setText($("clListStatus"), "목록을 지우지 못했습니다."); }
    });
  }

  // ── 항목 룰렛 ─────────────────────────────────────────────────────────
  // 항목은 이 창이 고치고 저장한다(WHEEL_KEY). 고칠 때마다 치지직 탭에 보내고(wheelItems), 돌리기는 치지직 탭이 고른다
  // (리모컨·OBS 창이 같은 자리에 멈추게 — 투표 룰렛과 같은 그림·움직임을 쓴다). 돌린 때의 항목은 결과(spin)에 따로 있어
  // 돌린 뒤 항목을 고치면 돌림판은 새 항목으로 다시 그린다.
  const WHEEL_KEY = "cheeseChatWheel"; // { items, list, title } — 지금 고치는 항목·불러온 목록 이름·룰렛 제목
  const WHEEL_LISTS_KEY = "cheeseChatWheelLists"; // [{ name, items }] 저장한 목록(20개까지)
  const WHEEL_LIST_MAX = 20;
  const WHEEL_LIST_NAME_MAX = 20;

  function wheelBlankItems() {
    return [
      { id: WHEEL.newId(), label: "", command: "", weight: 1 },
      { id: WHEEL.newId(), label: "", command: "", weight: 1 },
    ];
  }

  function cleanWheelTitle(value) {
    return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, WHEEL.TITLE_MAX);
  }

  function readWheelEdit(value) {
    const items = WHEEL.normalizeItems(value?.items);
    return {
      items: items.length ? items : wheelBlankItems(),
      list: String(value?.list || "").slice(0, WHEEL_LIST_NAME_MAX),
      title: cleanWheelTitle(value?.title),
    };
  }

  function readWheelLists(value) {
    const out = [];
    const seen = new Set();
    for (const raw of Array.isArray(value) ? value : []) {
      if (out.length >= WHEEL_LIST_MAX) break;
      const name = String(raw?.name || "").replace(/\s+/g, " ").trim().slice(0, WHEEL_LIST_NAME_MAX);
      if (!name || seen.has(name)) continue;
      const items = WHEEL.normalizeItems(raw?.items).filter((item) => item.label);
      if (!items.length) continue;
      seen.add(name);
      const title = cleanWheelTitle(raw?.title);
      out.push({ name, items, ...(title ? { title } : {}) });
    }
    return out;
  }

  function saveWheelEdit() {
    wheelEditOwned = true;
    void chrome.storage.local
      .set({ [WHEEL_KEY]: { items: state.wheelEdit.items, list: state.wheelEdit.list, title: state.wheelEdit.title || "" } })
      .catch(() => {});
  }

  // 치지직 탭에 보낼 항목 모양(이름이 빈 줄도 보낸다 — 줄 id 를 맞춰 두려고. 돌릴 때는 이름 있는 줄만 쓴다).
  // 제목도 함께 보낸다(OBS 창 제목줄).
  function wheelItemsSig(items, title = "") {
    return JSON.stringify([cleanWheelTitle(title), WHEEL.normalizeItems(items).map((item) => [item.id, item.label, item.command, item.weight])]);
  }

  let wheelPushTimer = 0;
  let wheelPushing = null;
  // 고친 항목을 치지직 탭에 보낸다(입력 중에는 0.25초 묶음). 도는 중에도 보낸다(돌린 결과는 그대로다).
  function scheduleWheelPush(delay = 250) {
    clearTimeout(wheelPushTimer);
    wheelPushTimer = setTimeout(() => {
      wheelPushTimer = 0;
      void pushWheelItems();
    }, delay);
  }
  async function pushWheelItems() {
    clearTimeout(wheelPushTimer);
    wheelPushTimer = 0;
    if (!state.connected || !state.allowed) return null;
    const items = WHEEL.normalizeItems(state.wheelEdit.items);
    wheelPushing = send({ type: "chatPoll:cmd", cmd: "wheelItems", items, title: state.wheelEdit.title || "" });
    const response = await wheelPushing;
    wheelPushing = null;
    if (response) {
      accept(response);
      render();
    }
    return response;
  }
  // 연결되었거나 치지직 탭을 새로 고쳐 항목이 비었으면 이 창의 항목을 다시 보낸다.
  // ⚠ 저장값이 없을 때 창마다 만든 빈 줄(id 가 창마다 다름)은 보내지 않는다. 보내면 리모컨이 둘 열려 있을 때 서로 자기 빈 줄을
  //   보내며 끝없이 주고받아 창이 쉬지 않고 다시 그려졌다(창 높이 맞추기 타이머가 돌지 못해 '다음' 단추가 창 밖에 남음).
  //   저장값(모든 창이 같다)이나 이 창에서 고친 항목만 보내고, 저절로 다시 보내기는 1.5초에 한 번까지.
  let wheelAutoPushAt = 0;
  function wheelSyncToTab() {
    if (!state.connected || !state.allowed || !state.wheel || wheelPushTimer || wheelPushing || !wheelEditLoaded || !wheelEditOwned) return;
    if (wheelItemsSig(state.wheel.items, state.wheel.title) === wheelItemsSig(state.wheelEdit.items, state.wheelEdit.title)) return;
    if (Date.now() - wheelAutoPushAt < 1500) return;
    wheelAutoPushAt = Date.now();
    scheduleWheelPush(0);
  }

  // 후원으로 등록한 항목(치지직 탭 donation.registered)을 이 창 항목 표에 받아 저장하고 다시 보낸다(받았다는 표시).
  // 이 창에 없는 줄만 뒤에 붙인다(빈 줄이 있으면 그 자리를 쓴다).
  function adoptRegisteredItems() {
    const ids = state.wheel?.donation?.registered || [];
    if (!ids.length || !wheelEditLoaded) return;
    const have = new Set(state.wheelEdit.items.map((item) => item.id));
    const fresh = ids.map((id) => state.wheel.items.find((item) => item.id === id)).filter((item) => item && !have.has(item.id));
    if (!fresh.length) return;
    let items = state.wheelEdit.items.filter((item) => item.label || item.command); // 빈 줄은 빼고
    items = [...items, ...fresh.map((item) => ({ ...item }))].slice(0, WHEEL.ITEM_MAX);
    state.wheelEdit = { ...state.wheelEdit, items: WHEEL.normalizeItems(items) };
    saveWheelEdit();
    scheduleWheelPush(0);
  }

  // 돌림판에 오르는 항목(이름 있고 뺀 것 아님). 이 창에서 고치는 항목 + 치지직 탭의 '뺀 항목'.
  // 넓이는 후원으로 더한 것까지(치지직 탭의 donation.bonus).
  function wheelActiveLocal() {
    return WHEEL.activeItems({ items: WHEEL.normalizeItems(state.wheelEdit.items), removed: state.wheel?.removed || [], donation: state.wheel?.donation });
  }

  function wheelRouletteSnap(items, chroma = false) {
    return {
      id: "wheel",
      wheel: true,
      mode: "keyword",
      command: "",
      options: items.map((item) => ({ label: item.label, keyword: item.command || "" })),
      colors: wheelColors(items.length, chroma),
    };
  }

  // 돌림판에 지금 보이는 항목: 도는 중이거나 돌린 때와 항목이 같으면 돌린 때의 항목, 아니면 지금 항목(미리보기).
  function wheelShownItems(wheelState, items) {
    const spin = wheelState?.spin;
    const removed = wheelState?.removed || [];
    const donation = wheelState?.donation;
    const spinning = Boolean(spin && Date.now() - spin.at < WHEEL.SPIN_MS);
    if (spin && (spinning || WHEEL.spinMatchesItems({ items: WHEEL.normalizeItems(items), removed, spin, donation }))) return { spin, items: spin.items };
    return { spin: null, items: WHEEL.activeItems({ items: WHEEL.normalizeItems(items), removed, donation }) };
  }

  // 돌림판 그리기(리모컨·OBS 공용). 도는 중이거나 돌린 때와 항목이 같으면 결과(renderRoulette), 아니면 지금 항목으로
  // 그린 멈춘 돌림판(미리보기). 그릴 것이 있으면 true.
  function renderWheelStage(host, wheelState, items, chroma, legend) {
    const shown = wheelShownItems(wheelState, items);
    const spin = shown.spin;
    if (spin) {
      const snap = wheelRouletteSnap(spin.items, chroma);
      snap.id = `wheel:${spin.id}`;
      snap.roulette = spin; // renderRoulette 는 결과를 snap.roulette 에서 읽는다
      return renderRoulette(host, snap, chroma, legend);
    }
    const active = shown.items;
    if (!active.length) {
      if (host.childElementCount) host.replaceChildren();
      host.dataset.rid = "";
      return false;
    }
    const counts = active.map((item) => item.weight);
    const rid = `preview:${chroma ? 1 : 0}:${legend ? 1 : 0}:${JSON.stringify(active.map((item) => [item.label, item.command, item.weight]))}`;
    if (host.dataset.rid !== rid) {
      host.dataset.rid = rid;
      const node = rouletteNode(wheelRouletteSnap(active, chroma), { pick: -1, counts }, chroma, 0, legend);
      node.classList.add("is-preview");
      host.replaceChildren(node);
    }
    return true;
  }

  // ── 리모컨 ──
  function renderWheel() {
    const usable = state.connected && state.allowed;
    const wheelState = state.wheel;
    const spin = wheelState?.spin;
    const spinning = Boolean(wheelState && WHEEL.isSpinning(wheelState));
    const active = wheelActiveLocal();
    renderWheelStage($("cwStage"), wheelState, state.wheelEdit.items, false, false);
    $("cwStage").classList.toggle("is-empty", !$("cwStage").childElementCount);
    if (!$("cwStage").childElementCount) $("cwStage").replaceChildren(el("p", "cw-stage-empty", "항목 이름을 적으면 여기에 돌림판이 보입니다."));
    const spinButton = $("cwSpin");
    spinButton.disabled = !usable || spinning || active.length < 2;
    setText($("cwSpinLabel"), spin ? "다시 돌리기" : "룰렛 돌리기");
    // 빼고 다시: 멈춘 결과가 있고 그 항목이 아직 있으며, 빼고도 두 개 이상 남을 때
    const picked = spin?.items[spin.pick];
    const pickedActive = Boolean(picked && active.some((item) => item.id === picked.id));
    const nextButton = $("cwSpinNext");
    nextButton.hidden = !spin || !pickedActive;
    nextButton.disabled = !usable || spinning || active.length - 1 < 2;
    const removedCount = wheelState?.removed?.length || 0;
    const restore = $("cwRestore");
    restore.hidden = !removedCount;
    restore.disabled = !usable || spinning;
    setText(restore, `뺀 항목 되돌리기 (${removedCount})`);
    let status = "";
    if (!usable) status = "내 방송 라이브 화면에 연결되면 돌릴 수 있습니다(항목은 지금 적어 둘 수 있습니다).";
    else if (active.length < 2) status = "이름을 적은 항목이 두 개 이상이어야 돌릴 수 있습니다.";
    if (wheelStatusUntil > Date.now()) status = wheelStatusText;
    setText($("cwStatus"), status);
    syncFieldValue($("cwTitle"), state.wheelEdit.title || "");
    renderWheelReroll(usable, spinning, active.length);
    renderWheelDonation(usable);
    renderWheelItems(spinning);
    renderWheelHistory();
    renderDonationLog();
    renderWheelLists();
    $("cwItemsUndo").hidden = !itemsUndo;
    $("cwDonationLogUndo").hidden = !state.wheel?.donation?.logUndo;
    $("cwNewRound").disabled = !usable || spinning;
    renderWheelArchive();
  }

  // 지난 룰렛(새 룰렛으로 넘긴 것): 눌러 펼치면 항목(넓이·+후원)·결과·들어온 후원·후원 설정.
  function renderWheelArchive() {
    const list = state.wheelArchive || [];
    const section = $("cwArchiveSection");
    section.hidden = state.tab !== "wheel" || !list.length;
    if (section.hidden) return;
    const box = $("cwArchive");
    const sig = JSON.stringify(list.map((one) => one.at));
    if (box.dataset.sig === sig) return;
    box.dataset.sig = sig;
    box.replaceChildren(...list.map((one) => {
      const li = el("li", "cw-archive-item");
      const details = el("details");
      const summary = el("summary");
      summary.append(
        el("strong", "", one.title || "돌림판 룰렛"),
        el("small", "", `${clockText(one.at)} · 항목 ${one.items.length}개 · 결과 ${one.history.length}번${one.log.length ? ` · 후원 ${one.log.length}건` : ""}`),
      );
      const body = el("div", "cw-archive-body");
      const total = one.items.filter((item) => !item.removed).reduce((sum, item) => sum + item.weight + item.bonus, 0);
      const items = el("ol", "cw-archive-items");
      for (const item of one.items) {
        const row = el("li", item.removed ? "is-removed" : "");
        const width = Math.round((item.weight + item.bonus) * 100) / 100;
        row.append(el("span", "", item.label));
        if (item.command) row.append(el("em", "", item.command));
        row.append(el("b", "", item.removed ? "빠짐" : `${width}${item.bonus ? ` (+${item.bonus})` : ""} · ${WHEEL.percentText(item.weight + item.bonus, total)}`));
        items.append(row);
      }
      body.append(el("p", "cw-archive-label", "항목"), items);
      if (one.history.length) {
        body.append(el("p", "cw-archive-label", "결과"), el("p", "cw-archive-results", one.history.map((entry, index) => `${one.history.length - index}. ${entry.label}`).join("  ")));
      }
      if (one.log.length) {
        const log = el("ol", "cw-archive-log");
        for (const entry of one.log) {
          const row = el("li");
          row.append(el("time", "", clockText(entry.at)), el("span", "", entry.anon ? "익명" : entry.nick || "알 수 없음"), el("b", "", cheeseText(entry.amount)), el("em", "", donationLogTags(entry).map(([, text]) => text).join(" · ")));
          log.append(row);
        }
        body.append(el("p", "cw-archive-label", "들어온 후원"), log);
      }
      if (one.settings) {
        const set = one.settings;
        const parts = [`${cheeseText(set.unit)} = 넓이 1`, `모집 ${recruitSecText(set.recruitSec)}`];
        if (set.register?.on) parts.push(`등록 ${set.register.command} ${cheeseText(set.register.amount)}`);
        if (set.subtract?.on) parts.push(`빼기 ${set.subtract.command}`);
        if (set.reroll?.on) parts.push(rerollRuleText(set));
        body.append(el("p", "cw-archive-label", one.donationOn ? "후원 연동(켜짐)" : "후원 연동(꺼짐)"), el("p", "cw-archive-results", parts.join(" · ")));
      }
      details.append(summary, body);
      li.append(details);
      return li;
    }));
  }

  // ── 후원 연동 ──
  // 설정은 이 브라우저에 저장하고(치지직 탭이 저장값을 읽는다), 켜기·세기·리롤은 치지직 탭이 한다(snapshot.donation).
  const WHEEL_DONATION_KEY = "cheeseChatWheelDonation";
  let donationTurningOn = false; // 켜기를 보내고 답을 기다리는 중(후원 설정 확인)
  let donationOpen = false; // 후원 연동 칸 펼침
  let donationOpenFor = null; // 마지막으로 펼침을 맞춘 켜짐 상태(바뀌면 켜짐 = 펼침으로 맞춘다)
  // 들어온 후원 접기(접으면 최신 1개만). 이 브라우저에 기억한다.
  const WHEEL_FOLDS_KEY = "cheeseChatWheelFolds";
  let donationLogFolded = (() => {
    try {
      return JSON.parse(localStorage.getItem(WHEEL_FOLDS_KEY) || "{}").log === true;
    } catch {
      return false;
    }
  })();
  let donationError = "";

  function wheelDonationSettings() {
    if (!state.wheelDonation) state.wheelDonation = WHEEL.normalizeDonationSettings(null);
    return state.wheelDonation;
  }

  function saveWheelDonation(next) {
    state.wheelDonation = WHEEL.normalizeDonationSettings(next);
    void chrome.storage.local.set({ [WHEEL_DONATION_KEY]: state.wheelDonation }).catch(() => {});
    renderWheel();
  }

  function cheeseText(n) {
    return `${Math.round(Number(n) || 0).toLocaleString("ko-KR")}치즈`;
  }

  // 치즈 칸: 천 단위 쉼표(10,000). 적는 중에도 쉼표를 다시 넣고 커서는 같은 숫자 뒤에 둔다.
  function cheeseComma(value) {
    const digits = String(value ?? "").replace(/[^0-9]/g, "").replace(/^0+(?=\d)/, "");
    return digits ? Number(digits).toLocaleString("ko-KR") : "";
  }
  function formatCheeseInput(input) {
    const caret = input.selectionStart ?? input.value.length;
    const before = input.value.slice(0, caret).replace(/[^0-9]/g, "").length;
    const next = cheeseComma(input.value);
    if (next === input.value) return;
    input.value = next;
    let pos = 0;
    for (let seen = 0; pos < next.length && seen < before; pos += 1) if (/[0-9]/.test(next[pos])) seen += 1;
    try {
      input.setSelectionRange(pos, pos);
    } catch {}
  }

  // 위쪽 알림(몇 초 뒤 사라진다).
  let toastTimer = 0;
  function showToast(text, ms = 6000) {
    const toast = $("cpToast");
    if (!toast) return;
    setText(toast, text);
    toast.hidden = !text;
    clearTimeout(toastTimer);
    if (text) toastTimer = setTimeout(() => (toast.hidden = true), ms);
  }

  // 입력 중인 칸은 건드리지 않는다.
  function syncFieldValue(input, value) {
    if (document.activeElement === input) return;
    input.value = value;
    input.classList.remove("is-invalid");
  }

  function rerollRuleText(set) {
    const r = set.reroll;
    if (!r.on) return "";
    return `리롤 ${cheeseText(r.amount)}마다 1회${r.needCommand ? ` + ${r.command || "(명령어 없음)"}` : ""}`;
  }

  function clockLeft(ms) {
    const sec = Math.max(0, Math.ceil(ms / 1000));
    return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
  }

  function recruitSecText(sec) {
    return sec >= 60 ? `${sec / 60}분` : `${sec}초`;
  }

  // '?' 설명(지금 적은 금액·시간으로): 후원 연동(넓이·모집) · 후원으로 리롤(리롤 규칙). 각자 필요한 것만.
  function donationHelpText(set) {
    return [
      "채팅 후원으로 룰렛 항목의 넓이(당첨 확률)를 늘리거나 다시 돌립니다.",
      "",
      `- 넓이: '후원 모집'을 시작한 뒤 ${recruitSecText(set.recruitSec)} 동안 항목 명령어와 맞는 후원만 ${cheeseText(set.unit)}당 넓이 1을 더합니다(항목 표 '+후원').`,
      "- 모집이 끝나면 더하지 않습니다. 돌림판 위 '추가 모집'으로 다시 받습니다. 더한 넓이는 직접 비울 때까지 쌓입니다.",
      "- 채팅 후원만 셉니다(영상·미션 후원은 세지 않음). 같은 후원은 한 번만 셉니다.",
      "- 후원은 내 방송 라이브 화면(치지직 탭)이 열려 있는 동안만 셉니다.",
      "- 후원 금액 숨김 설정이면 금액을 알 수 없어 쓸 수 없습니다.",
    ].join("\n");
  }
  function registerHelpText(set) {
    const g = set.register;
    return [
      `채팅 후원 메시지가 '${g.command || "!등록"} 이름'이고 ${cheeseText(g.amount)} 이상이면 그 이름으로 새 항목을 더합니다.`,
      "",
      `- '후원 모집' 시간에만 등록합니다. 새 항목의 넓이는 1, 명령어는 '!이름'(띄어쓰기 없이)입니다.`,
      "- 같은 이름의 항목이 이미 있거나 항목이 30개면 등록하지 않습니다.",
      "- 등록한 항목은 항목 표에 들어가 저장됩니다(지우려면 항목 표에서 지웁니다).",
    ].join("\n");
  }
  function subtractHelpText(set) {
    return [
      `채팅 후원 메시지가 '${set.subtract.command || "!빼기"} 항목'이면 그 항목 넓이를 ${cheeseText(set.unit)}당 1씩 뺍니다.`,
      "",
      "- 항목은 명령어(!치킨)나 이름(치킨)으로 적습니다.",
      "- 후원으로 더한 넓이만 뺍니다. 스트리머가 적은 기본 넓이 아래로는 빼지 않습니다.",
      "- '후원 모집' 시간에만 뺍니다. 빼기 후원은 리롤로 세지 않습니다.",
    ].join("\n");
  }
  function rerollHelpText(set) {
    const r = set.reroll;
    return [
      `결과가 나온 뒤 ${r.windowSec >= 60 ? `${r.windowSec / 60}분` : `${r.windowSec}초`} 동안 조건에 맞는 후원이 오면 룰렛을 다시 돌립니다. 그동안 없으면 그 결과로 확정합니다.`,
      "",
      "- 첫 결과 전이나 확정 뒤에 들어온 리롤 후원은 세지 않습니다(후원 모집 시간과는 상관없음).",
      `- 금액: ${cheeseText(r.amount)}의 배수만 셉니다(${cheeseText(r.amount * 2)} = 2회, ${cheeseText(Math.round(r.amount * 1.5))} = 0회).`,
      r.needCommand
        ? `- 리롤 명령어: 메시지가 '${r.command || "(명령어 없음)"}'일 때만 셉니다.`
        : "- 상관없이: 메시지가 없거나 명령어가 맞지 않아도 금액만 맞으면 셉니다.",
      "- 항목 명령어와 맞는 후원은 항목에만 더하고 리롤로 세지 않습니다(모집 시간이 아니어도).",
    ].join("\n");
  }

  function renderWheelDonation(usable) {
    const set = wheelDonationSettings();
    const dn = state.wheel?.donation;
    const on = Boolean(dn?.on);
    const toggle = $("cwDonationOn");
    toggle.checked = on || donationTurningOn;
    toggle.disabled = !usable || donationTurningOn;
    // 접기·펼치기: 켜면 펼치고 끄면 접는다(켜기에 실패하면 접힌 채, 까닭은 위쪽 알림). 그 사이에는 누른 대로.
    if (donationOpenFor !== on) {
      donationOpenFor = on;
      donationOpen = on;
    }
    $("cwDonationBody").hidden = !donationOpen;
    const fold = $("cwDonationFold");
    fold.setAttribute("aria-expanded", String(donationOpen));
    fold.setAttribute("aria-label", donationOpen ? "후원 연동 설정 접기" : "후원 연동 설정 펼치기");
    $("cwDonationSection").classList.toggle("is-folded", !donationOpen);
    document.querySelector(".cp-columns")?.classList.toggle("is-donation-folded", !donationOpen);
    syncFieldValue($("cwDonationUnit"), cheeseComma(set.unit));
    for (const button of document.querySelectorAll("[data-donation-match]")) {
      button.setAttribute("aria-pressed", String(button.dataset.donationMatch === set.match));
    }
    for (const button of document.querySelectorAll("[data-recruit-sec]")) {
      button.setAttribute("aria-pressed", String(Number(button.dataset.recruitSec) === set.recruitSec));
    }
    const r = set.reroll;
    $("cwRerollOn").checked = r.on;
    const body = $("cwRerollBody");
    body.classList.toggle("is-off", !r.on);
    for (const node of body.querySelectorAll("button:not(.cp-info), input")) node.disabled = !r.on;
    syncFieldValue($("cwRerollAmount"), cheeseComma(r.amount));
    syncFieldValue($("cwRerollCommand"), r.command);
    $("cwRerollCommand").disabled = !r.on || !r.needCommand;
    syncFieldValue($("cwRerollLimit"), r.limit ? String(r.limit) : "");
    $("cwRerollLimitRow").hidden = r.mode !== "auto";
    for (const button of document.querySelectorAll("[data-reroll-need-command]")) {
      button.setAttribute("aria-pressed", String((button.dataset.rerollNeedCommand === "1") === r.needCommand));
    }
    for (const button of document.querySelectorAll("[data-reroll-mode]")) {
      button.setAttribute("aria-pressed", String(button.dataset.rerollMode === r.mode));
    }
    // '?' 설명은 지금 설정으로
    $("cwDonationHelp").dataset.help = donationHelpText(set);
    $("cwRerollHelp").dataset.help = rerollHelpText(set);
    $("cwRegisterHelp").dataset.help = registerHelpText(set);
    $("cwSubtractHelp").dataset.help = subtractHelpText(set);
    // 항목 등록·넓이 빼기
    for (const [key, onId, bodyId] of [["register", "cwRegisterOn", "cwRegisterBody"], ["subtract", "cwSubtractOn", "cwSubtractBody"]]) {
      const on = set[key].on;
      $(onId).checked = on;
      $(bodyId).classList.toggle("is-off", !on);
      for (const node of $(bodyId).querySelectorAll("input")) node.disabled = !on;
    }
    syncFieldValue($("cwRegisterCommand"), set.register.command);
    syncFieldValue($("cwRegisterAmount"), cheeseComma(set.register.amount));
    syncFieldValue($("cwSubtractCommand"), set.subtract.command);
    for (const button of document.querySelectorAll("[data-reroll-window]")) {
      button.setAttribute("aria-pressed", String(Number(button.dataset.rerollWindow) === r.windowSec));
    }
    // 겹치는 명령어 안내
    const items = WHEEL.normalizeItems(state.wheelEdit.items).filter((item) => item.label && item.command);
    const warns = [];
    if (r.on && r.needCommand && !WHEEL.compactText(r.command)) warns.push("리롤 명령어를 적어 주세요.");
    const keys = items.map((item) => WHEEL.compactText(item.command));
    if (keys.some((key, index) => keys.indexOf(key) !== index)) warns.push("명령어가 같은 항목이 있으면 위쪽 항목에만 더합니다.");
    if (on && !items.length) warns.push("명령어를 적은 항목이 없어 후원으로 넓이가 늘지 않습니다.");
    const special = [
      [set.register.on, set.register.command, "등록"],
      [set.subtract.on, set.subtract.command, "빼기"],
      [r.on && r.needCommand, r.command, "리롤"],
    ].filter(([enabled, command]) => enabled && WHEEL.compactText(command));
    for (const [, command, label] of special) {
      const clash = items.find((item) => WHEEL.compactText(item.command) === WHEEL.compactText(command));
      if (clash) warns.push(`${label} 명령어가 '${clash.label}' 항목 명령어와 같습니다.`);
    }
    const specialKeys = special.map(([, command]) => WHEEL.compactText(command));
    if (specialKeys.some((key, index) => specialKeys.indexOf(key) !== index)) warns.push("등록·빼기·리롤 명령어는 서로 달라야 합니다.");
    const warn = $("cwDonationWarn");
    warn.hidden = !warns.length;
    setText(warn, warns.join(" "));
    // 쌓인 후원 넓이
    const bonus = dn?.bonus || {};
    const ids = new Set(WHEEL.normalizeItems(state.wheelEdit.items).map((item) => item.id));
    const cheese = Object.entries(bonus).filter(([id]) => ids.has(id)).reduce((sum, [, n]) => sum + (Number(n) || 0), 0);
    setText($("cwBonusSummary"), cheese ? `후원으로 더한 넓이: ${cheeseText(cheese)}` : "후원으로 더한 넓이 없음");
    $("cwBonusClear").disabled = !usable || !Object.keys(bonus).length;
    $("cwItemsSection").classList.toggle("has-bonus", on || cheese > 0);
    // 돌림판 위 붉은 안내(켜 둔 동안 늘)
    const live = $("cwDonationLive");
    live.hidden = !on;
    if (on) {
      live.classList.toggle("is-blocked", Boolean(dn.blocked));
      setText($("cwDonationLiveTitle"), dn.blocked ? "후원 연동 멈춤" : "후원 연동 중");
      const rule = [`${cheeseText(set.unit)} = 넓이 1`, rerollRuleText(set)].filter(Boolean).join(" · ");
      setText($("cwDonationLiveText"), dn.blocked || `후원으로 당첨 확률이 바뀝니다. 금전적 가치가 있는 결과를 걸지 마세요. (${rule})`);
    }
    renderWheelRecruit(usable);
  }

  // 후원 모집 상자: 모집 전·중·끝. 모집 중이면 남은 시간(1초마다 글자만 바꾼다).
  function renderWheelRecruit(usable) {
    const dn = state.wheel?.donation;
    const box = $("cwRecruit");
    box.hidden = !dn?.on;
    if (box.hidden) return;
    const set = wheelDonationSettings();
    const left = (dn.recruitUntil || 0) - Date.now();
    const recruiting = left > 0;
    box.classList.toggle("is-on", recruiting);
    setText($("cwRecruitTitle"), recruiting ? "후원 모집 중" : dn.recruitUntil ? "후원 모집 끝" : "후원 모집 전");
    setText($("cwRecruitTime"), recruiting ? `${clockLeft(left)} 남음` : "항목 명령어 후원은 모집 중에만 넓이에 더합니다");
    const start = $("cwRecruitStart");
    // 모집이 한 번 끝났으면 '후원 추가 모집 시작'
    setText(start, `${recruiting ? "추가 모집" : dn.recruitUntil ? "후원 추가 모집 시작" : "후원 모집 시작"} (${recruitSecText(set.recruitSec)})`);
    start.dataset.help = recruiting ? `지금부터 ${recruitSecText(set.recruitSec)} 다시 셉니다` : `지금부터 ${recruitSecText(set.recruitSec)} 동안 항목 명령어 후원을 넓이에 더합니다`;
    start.disabled = !usable || Boolean(dn.blocked);
    const stop = $("cwRecruitStop");
    stop.hidden = !recruiting;
    stop.disabled = !usable;
  }

  // 남은 리롤: 자동이면 숫자 타이머, 멈췄거나 기다리면 그 상태.
  function rerollWaitText(dn, spinning) {
    const pending = dn?.pending || 0;
    if (!pending) {
      // 리롤 받는 시간 · 확정
      const wheelState = state.wheel;
      if (!wheelState || !dn?.on || !dn.settings?.reroll?.on || !wheelState.spin) return "";
      if (WHEEL.isRerollOpen(wheelState)) return `리롤 받는 중 ${clockLeft(WHEEL.rerollWindowEnd(wheelState) - Date.now())} · 리롤 후원이 없으면 확정`;
      if (WHEEL.isConfirmed(wheelState)) return "결과 확정";
      return "";
    }
    if (dn.paused) return `자동 리롤 일시정지 · 남은 리롤 ${pending}개`;
    if (dn.nextAt) {
      if (spinning) return `남은 리롤 ${pending}개 · 멈추면 ${Math.round(WHEEL.REROLL_DELAY_MS / 1000)}초 뒤 다시 돌립니다`;
      const left = Math.max(0, Math.ceil((dn.nextAt - Date.now()) / 1000));
      return `${left}초 뒤 리롤 · 남은 리롤 ${pending}개`;
    }
    return `남은 리롤 ${pending}개 · '리롤 돌리기' 또는 '확정'을 눌러 주세요`;
  }

  // 리롤 단추: 자동 타이머 중 = 일시정지·확정, 일시정지 = 재개·확정, 기다림(수동·연속 상한) = 리롤 돌리기·확정.
  function rerollButtons(dn) {
    const pending = dn?.pending || 0;
    // 리롤 받는 중이면 '확정'으로 바로 닫을 수 있다.
    if (!pending) return state.wheel && WHEEL.isRerollOpen(state.wheel) ? ["wheelRerollConfirm"] : [];
    if (dn.paused) return ["wheelRerollResume", "wheelRerollConfirm"];
    if (dn.nextAt) return ["wheelRerollPause", "wheelRerollConfirm"];
    return ["wheelRerollNext", "wheelRerollConfirm"];
  }

  function renderWheelReroll(usable, spinning, activeCount) {
    const dn = state.wheel?.donation;
    const pending = dn?.pending || 0;
    const text = rerollWaitText(dn, spinning);
    const wait = $("cwRerollWait");
    wait.hidden = !text;
    wait.classList.toggle("is-count", Boolean(dn?.pending && dn?.nextAt && !spinning && !dn.paused));
    wait.classList.toggle("is-paused", Boolean(dn?.pending && dn?.paused));
    wait.classList.toggle("is-window", Boolean(!dn?.pending && state.wheel && WHEEL.isRerollOpen(state.wheel)));
    wait.classList.toggle("is-confirmed", text === "결과 확정");
    setText(wait, text);
    const show = new Set(rerollButtons(dn));
    const next = $("cwRerollNext");
    next.hidden = !show.has("wheelRerollNext");
    next.disabled = !usable || spinning || activeCount < 2;
    setText(next, `리롤 돌리기 (${pending})`);
    $("cwRerollPause").hidden = !show.has("wheelRerollPause");
    $("cwRerollPause").disabled = !usable;
    $("cwRerollResume").hidden = !show.has("wheelRerollResume");
    $("cwRerollResume").disabled = !usable;
    const confirm = $("cwRerollConfirm");
    confirm.hidden = !show.has("wheelRerollConfirm");
    confirm.disabled = !usable;
  }

  // 들어온 후원: 시각 · 닉네임(익명) · 금액 · 어디에 더했는지/리롤 + 메시지.
  function renderDonationLog() {
    const dn = state.wheel?.donation;
    const log = dn?.log || [];
    const section = $("cwDonationLogSection");
    section.hidden = !WHEEL_DONATION_ENABLED || state.tab !== "wheel" || (!dn?.on && !log.length);
    // 넓은 창이면 세 열: 돌림판 | 들어온 후원 | 후원 연동·항목 표(접힌 칸은 가운데 열로 모아 두 열이 된다)
    const columns = document.querySelector(".cp-columns");
    columns?.classList.toggle("is-wheel3", !section.hidden);
    columns?.classList.toggle("is-log-folded", !section.hidden && donationLogFolded);
    // 후원 모집을 한 번도 시작하지 않았으면(켠 직후·룰렛 시작 전) 들어온 후원은 돌림판 아래(결과 기록 위), 후원 연동은 가운데 열.
    columns?.classList.toggle("is-wheel-pre", !section.hidden && Boolean(dn?.on) && !dn.recruitUntil);
    placeWheelColumns();
    if (section.hidden) return;
    section.classList.toggle("is-folded", donationLogFolded);
    const logFold = $("cwDonationLogFold");
    logFold.setAttribute("aria-expanded", String(!donationLogFolded));
    logFold.setAttribute("aria-label", donationLogFolded ? "들어온 후원 펼치기" : "들어온 후원 접기");
    const list = $("cwDonationLog");
    const sig = JSON.stringify(log.map((entry) => entry.id));
    if (list.dataset.sig !== sig) {
      list.dataset.sig = sig;
      list.replaceChildren(...log.map((entry) => {
        const li = el("li", "cw-donation-item");
        const head = el("div", "cw-donation-item-head");
        head.append(el("time", "", clockText(entry.at)), el("strong", entry.anon ? "is-anon" : "", entry.anon ? "익명" : entry.nick || "알 수 없음"), el("b", "", cheeseText(entry.amount)));
        const result = el("span", "cw-donation-result");
        for (const [cls, text] of donationLogTags(entry)) result.append(el("em", cls, text));
        head.append(result);
        li.append(head);
        if (entry.msg) {
          const msg = el("p", "cw-donation-msg", entry.msg);
          msg.title = entry.msg;
          li.append(msg);
        }
        return li;
      }));
    }
    $("cwDonationLogEmpty").hidden = log.length > 0;
    $("cwDonationLogClear").hidden = !log.length;
  }

  // 들어온 후원 한 줄의 꼬리표: [클래스, 글자]. 세지 않았으면 까닭.
  const DONATION_REASON_TEXT = {
    closed: "모집 시간 아님",
    low: "등록 금액 모자람",
    noname: "이름 없음",
    exists: "이미 있는 항목",
    full: "항목 30개 가득",
    notarget: "맞는 항목 없음",
    floor: "뺄 후원 넓이 없음",
    rerollClosed: "리롤 받는 시간 아님",
  };
  function donationLogTags(entry) {
    const label = entry.itemLabel || "";
    const why = DONATION_REASON_TEXT[entry.reason];
    const kind = entry.kind || (entry.reroll ? "reroll" : entry.itemLabel ? "add" : "none");
    if (kind === "register") return why ? [["is-none", `${label ? `${label} · ` : ""}등록 안 함 · ${why}`]] : [["is-item", `새 항목 ${label}`]];
    if (kind === "subtract") return why ? [["is-none", `${label ? `${label} · ` : ""}빼기 안 함 · ${why}`]] : [["is-sub", `${label} ${entry.add}`]];
    if (kind === "add") return why ? [["is-none", `${label} · ${why}`]] : [["is-item", `${label} +${entry.add}`]];
    if (kind === "reroll") return why ? [["is-none", `리롤 · ${why}`]] : [["is-reroll", entry.rerolls > 1 ? `리롤 ${entry.rerolls}회` : "리롤"]];
    return [["is-none", "맞는 명령어 없음"]];
  }

  // 룰렛 탭 넓은 창 세 열: 칸을 열 상자에 옮겨 쌓는다(열마다 따로 쌓여 접힌 칸 아래가 비지 않는다). 넓지 않거나 다른 탭이면
  // 제자리로 돌린다. 옮겨도 입력 중인 칸·도는 돌림판은 그대로다(같은 문서 안에서 옮김).
  const wheelColHome = new Map();
  const wideQuery = window.matchMedia?.("(min-width: 1180px)");
  function placeWheelColumns() {
    if (VIEW !== "control") return;
    const columns = document.querySelector(".cp-columns");
    const first = columns?.querySelector(":scope > .cp-col:first-child");
    const mid = $("cwMidCol");
    const right = columns?.querySelector(":scope > .cp-col:last-child");
    if (!columns || !first || !mid || !right) return;
    const ids = ["cwWheel", "cwDonationLogSection", "cwHistorySection", "cwDonationSection", "cwItemsSection"];
    for (const id of ids) {
      const node = $(id);
      if (node && !wheelColHome.has(id)) wheelColHome.set(id, { parent: node.parentElement, next: node.nextElementSibling });
    }
    // CSS 의 (min-width: 1180px) 와 같은 너비(창 너비 = 스크롤 막대 포함). ⚠ matchMedia.matches 는 창 크기가 바뀐 직후 늦게 바뀌었다.
    const wide = window.innerWidth >= 1180 && columns.classList.contains("is-wheel3");
    let plan = null;
    if (wide) {
      const pre = columns.classList.contains("is-wheel-pre");
      const logFolded = columns.classList.contains("is-log-folded");
      const donationFolded = columns.classList.contains("is-donation-folded");
      // 모집 전: 후원 연동이 접혀 있으면 그 아래에 항목 표(두 열), 펼치면 세 열
      if (pre && donationFolded) plan = [["cwWheel", "cwDonationLogSection", "cwHistorySection"], ["cwDonationSection", "cwItemsSection"], []];
      else if (pre) plan = [["cwWheel", "cwDonationLogSection", "cwHistorySection"], ["cwDonationSection"], ["cwItemsSection"]];
      else if (logFolded && donationFolded) plan = [["cwWheel", "cwHistorySection"], ["cwDonationLogSection", "cwDonationSection", "cwItemsSection"], []];
      else if (logFolded) plan = [["cwWheel", "cwHistorySection"], ["cwDonationLogSection", "cwItemsSection"], ["cwDonationSection"]];
      else plan = [["cwWheel", "cwHistorySection"], ["cwDonationLogSection"], ["cwDonationSection", "cwItemsSection"]];
      columns.classList.toggle("is-wheel-two", plan[2].length === 0);
      // 항목 표가 가운데 열이고 오른쪽 열에 후원 연동만 있으면: 가운데를 넓히고 오른쪽은 깨지지 않는 만큼만 좁힌다.
      columns.classList.toggle("is-items-mid", plan[1].includes("cwItemsSection") && plan[2].length > 0);
    } else columns.classList.remove("is-wheel-two", "is-items-mid");
    mid.hidden = !plan;
    if (plan) {
      // 각 열 맨 앞에 차례대로(오른쪽 열은 다른 칸이 뒤에 있어도 그 앞에)
      plan.forEach((list, index) => {
        const box = [first, mid, right][index];
        let anchor = box.firstElementChild;
        for (const id of list) {
          const node = $(id);
          if (node.parentElement !== box || node !== anchor) box.insertBefore(node, anchor);
          anchor = node.nextElementSibling;
        }
      });
      return;
    }
    // 제자리로(처음 자리 차례대로: 다음 형제가 다른 곳으로 옮겨졌으면 그 집의 맨 뒤 대신 원래 다음 칸 앞에)
    for (const id of [...ids].reverse()) {
      const node = $(id);
      const home = wheelColHome.get(id);
      if (!node || !home) continue;
      const next = home.next && home.next.parentElement === home.parent ? home.next : null;
      if (node.parentElement !== home.parent || node.nextElementSibling !== next) home.parent.insertBefore(node, next);
    }
  }
  if (VIEW === "control") {
    // ⚠ 너비 조건이 바뀔 때 matchMedia 'change' 만으로는 옮기지 않은 채 남는 경우가 있었다(헤드리스 실측) → 창 크기가 바뀔 때도 본다.
    wideQuery?.addEventListener?.("change", () => placeWheelColumns());
    let placeTimer = 0;
    window.addEventListener("resize", () => {
      clearTimeout(placeTimer);
      placeTimer = setTimeout(() => placeWheelColumns(), 100);
    });
  }

  // 후원 모집 중인가(모집 마감 시각 전)
  function wheelRecruiting() {
    const dn = state.wheel?.donation;
    return Boolean(dn?.on && (dn.recruitUntil || 0) > Date.now());
  }
  // 후원 모집 중에 돌리기·당첨 빼고 다시: 모집을 마감하고 돌릴지, 그대로 두고 돌릴지 묻는다.
  let spinAskResolve = null;
  function askSpinWhileRecruit() {
    const modal = $("cwSpinAskModal");
    if (!modal) return Promise.resolve("keep");
    spinAskResolve?.(false);
    modal.hidden = false;
    modal.querySelector('[data-spin-ask="close"]').focus();
    return new Promise((resolve) => {
      spinAskResolve = resolve;
    });
  }
  function closeSpinAsk(answer) {
    const modal = $("cwSpinAskModal");
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    const resolve = spinAskResolve;
    spinAskResolve = null;
    resolve?.(answer);
  }
  if (VIEW !== "obs") {
    document.addEventListener("click", (event) => {
      const choice = event.target.closest?.("[data-spin-ask]")?.dataset.spinAsk;
      if (choice) closeSpinAsk(choice === "cancel" ? false : choice);
      else if (event.target.id === "cwSpinAskModal") closeSpinAsk(false);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !$("cwSpinAskModal")?.hidden) closeSpinAsk(false);
    });
  }
  async function wheelSpinCommand(cmd) {
    if (wheelRecruiting()) {
      const answer = await askSpinWhileRecruit();
      if (!answer) return;
      if (answer === "close") await wheelCommand("wheelRecruitStop");
    }
    await wheelCommand(cmd);
  }

  // 켜기: 매번 안내 창을 보이고(다시 보지 않기 없음), 확인하면 치지직 탭이 후원 설정(금액 숨김)을 읽고 켠다.
  let donationModalResolve = null;
  function confirmDonationOn() {
    const modal = $("cwDonationModal");
    donationModalResolve?.(false);
    modal.hidden = false;
    modal.querySelector('[data-donation-modal="ok"]').focus();
    return new Promise((resolve) => {
      donationModalResolve = resolve;
    });
  }
  function closeDonationModal(answer) {
    const modal = $("cwDonationModal");
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    const resolve = donationModalResolve;
    donationModalResolve = null;
    resolve?.(answer);
  }

  async function setDonationOn(on) {
    donationError = "";
    if (on) {
      renderWheel();
      if (!(await confirmDonationOn())) {
        renderWheel();
        return;
      }
      // 항목을 먼저 보내 둔다(켠 뒤 첫 후원이 예전 항목으로 맞춰지지 않게).
      if (wheelPushTimer || wheelPushing) await (wheelPushing || pushWheelItems());
      donationTurningOn = true;
      renderWheel();
    }
    const response = await send({ type: "chatPoll:cmd", cmd: "wheelDonationOn", on });
    donationTurningOn = false;
    if (!response) donationError = "치지직 탭에 연결되지 않았습니다.";
    else if (response.ok === false) donationError = response.error || "켜지 못했습니다.";
    // 켜지 못한 까닭은 위쪽 알림으로(칸은 접힌 채)
    if (donationError) showToast(donationError);
    accept(response);
    render();
  }

  // 1초마다: 모집 남은 시간·자동 리롤 숫자 타이머를 다시 쓰고, 리롤 시각이 지났으면 치지직 탭을 깨운다(숨은 탭은 타이머가 늦어진다).
  let wheelTickAt = 0;
  function tickWheelTimers() {
    const wheelState = state.wheel;
    const dn = wheelState?.donation;
    if (!dn?.on && !dn?.pending) return;
    const now = Date.now();
    const spinning = Boolean(wheelState && WHEEL.isSpinning(wheelState));
    // 모집 중이거나 막 끝났으면(끝난 뒤 한 번 더 그려 '모집 끝'으로)
    const recruitLive = dn.recruitUntil && now < dn.recruitUntil + 1500;
    // 모집이 시간으로 끝나면 위쪽 룰렛 탭 빨간 점도 끈다.
    if (VIEW === "control" && recruitLive) syncKindTabDots();
    if (VIEW === "control" && state.tab === "wheel") {
      // 숫자 타이머·리롤 받는 시간(끝나면 '결과 확정'과 단추도 바뀐다)
      renderWheelReroll(state.connected && state.allowed, spinning, wheelActiveLocal().length);
      if (recruitLive) renderWheelRecruit(state.connected && state.allowed);
    }
    if (VIEW === "obs" && OBS_KIND === "wheel") {
      renderObsWheelPills(wheelState);
      // 모집이 막 끝났으면 조작 줄('추가 모집' → '후원 모집 시작')도
      if (dn.recruitUntil && now >= dn.recruitUntil && now < dn.recruitUntil + 1500) renderObsControls();
    }
    if (dn.pending && dn.nextAt && now >= dn.nextAt && state.connected && now - wheelTickAt >= 900) {
      wheelTickAt = now;
      void send({ type: "chatPoll:cmd", cmd: "wheelTick" }).then((response) => {
        if (!response) return;
        accept(response);
        render();
      });
    }
  }

  let wheelStatusText = "";
  let wheelStatusUntil = 0;
  function wheelStatus(text) {
    wheelStatusText = text;
    wheelStatusUntil = Date.now() + 5000;
    setText($("cwStatus"), text);
    setTimeout(() => {
      if (Date.now() >= wheelStatusUntil) render();
    }, 5100);
  }

  // 항목 표: 줄을 늘리거나 지우거나 뺀 항목이 바뀔 때만 다시 만든다(적는 중인 칸의 포커스를 지키려고).
  // 글자·넓이를 고치면 비율 칸만 다시 쓴다(updateWheelPercents).
  function renderWheelItems(spinning) {
    const list = $("cwItems");
    const items = state.wheelEdit.items;
    const removed = new Set(state.wheel?.removed || []);
    const sig = JSON.stringify([items.map((item) => item.id), [...removed]]);
    if (list.dataset.sig !== sig) {
      list.dataset.sig = sig;
      list.replaceChildren(...items.map((item, index) => wheelItemRow(item, index, removed.has(item.id))));
    }
    $("cwAdd").disabled = items.length >= WHEEL.ITEM_MAX;
    list.classList.toggle("is-spinning", Boolean(spinning));
    updateWheelPercents();
  }

  function wheelItemRow(item, index, isRemoved) {
    const row = el("li", `cw-item${isRemoved ? " is-removed" : ""}`);
    row.dataset.id = item.id;
    const dot = el("i", "cw-dot");
    const label = el("input", "cp-step-input cw-label");
    label.type = "text";
    label.maxLength = WHEEL.LABEL_MAX;
    label.placeholder = index === 0 ? "예: 점심 메뉴" : `항목 ${index + 1}`;
    label.value = item.label;
    label.dataset.wheelField = "label";
    label.setAttribute("aria-label", `항목 ${index + 1} 이름`);
    const command = el("input", "cp-step-input cw-command");
    command.type = "text";
    command.maxLength = WHEEL.COMMAND_MAX;
    command.placeholder = "!명령어";
    command.value = item.command;
    command.dataset.wheelField = "command";
    command.setAttribute("aria-label", `항목 ${index + 1} 명령어`);
    const weight = el("input", "cp-step-input cw-weight");
    weight.type = "text";
    weight.inputMode = "decimal";
    weight.autocomplete = "off";
    weight.value = String(item.weight);
    weight.dataset.wheelField = "weight";
    weight.setAttribute("aria-label", `항목 ${index + 1} 넓이`);
    weight.dataset.help = "넓이(숫자 비율). 휠로 1씩(1보다 작으면 0.1씩), Shift 를 누르고 돌리면 10배씩";
    const bonus = el("span", "cw-bonus");
    const pct = el("span", "cw-pct");
    const remove = el("button", "cw-remove");
    remove.type = "button";
    remove.dataset.wheelRemove = item.id;
    remove.setAttribute("aria-label", `항목 ${index + 1} 지우기`);
    remove.dataset.help = "이 항목 지우기";
    remove.innerHTML = X_ICON;
    row.append(dot, label, command, weight, bonus, pct, remove);
    return row;
  }

  // 비율 칸·색 점·항목 수 글자를 지금 값으로. 색은 돌림판 칸과 같은 차례(돌림판에 오르는 항목 순서).
  function updateWheelPercents() {
    const active = wheelActiveLocal();
    const total = active.reduce((sum, item) => sum + item.weight, 0);
    const order = new Map(active.map((item, index) => [item.id, index]));
    const colors = wheelColors(active.length, false);
    const items = WHEEL.normalizeItems(state.wheelEdit.items);
    for (const row of $("cwItems").children) {
      const item = items.find((one) => one.id === row.dataset.id);
      if (!item) continue;
      const at = order.get(item.id);
      const dot = row.querySelector(".cw-dot");
      if (at === undefined) delete row.dataset.slice;
      else row.dataset.slice = String(at);
      if (at === undefined) {
        dot.classList.add("is-off");
        setText(row.querySelector(".cw-pct"), row.classList.contains("is-removed") ? "빠짐" : "—");
      } else {
        dot.classList.remove("is-off");
        dot.style.setProperty("--c-dark", colors[at].dark);
        dot.style.setProperty("--c-light", colors[at].light);
        // 후원으로 더한 넓이까지(돌림판에 오른 항목의 넓이)
        setText(row.querySelector(".cw-pct"), WHEEL.percentText(active[at].weight, total));
      }
    }
    // +후원: 후원으로 더한 넓이(쌓인 치즈 ÷ 단위)
    const donation = state.wheel?.donation;
    for (const row of $("cwItems").children) {
      const cheese = Number(donation?.bonus?.[row.dataset.id]) || 0;
      const node = row.querySelector(".cw-bonus");
      if (!node) continue;
      setText(node, cheese ? `+${WHEEL.bonusWeight(cheese, donation.settings?.unit)}` : "");
      if (cheese) node.dataset.help = `후원 ${cheeseText(cheese)}`;
      else delete node.dataset.help;
    }
    const named = items.filter((item) => item.label).length;
    setText($("cwItemCount"), `${named}개${active.length !== named ? ` · 돌림판 ${active.length}개` : ""}`);
  }

  // 결과 기록: 다 돈 것만(도는 중인 결과는 멈춘 뒤에 보인다).
  function renderWheelHistory() {
    const now = Date.now();
    const entries = (state.wheel?.history || []).filter((entry) => now - entry.at >= WHEEL.SPIN_MS);
    const list = $("cwHistory");
    const sig = JSON.stringify(entries.map((entry) => entry.id));
    if (list.dataset.sig !== sig) {
      list.dataset.sig = sig;
      list.replaceChildren(...entries.map((entry, index) => {
        const li = el("li", "cw-history-item");
        li.append(el("b", "cw-history-no", String(entries.length - index)), el("strong", "", entry.label));
        if (entry.command) li.append(el("em", "", entry.command));
        li.append(el("time", "", clockText(entry.at)));
        return li;
      }));
    }
    $("cwHistoryEmpty").hidden = entries.length > 0;
    $("cwHistoryClear").hidden = !entries.length;
  }

  function renderWheelLists() {
    const select = $("cwListSelect");
    const lists = state.wheelLists;
    const sig = JSON.stringify(lists.map((list) => list.name));
    if (select.dataset.sig !== sig) {
      select.dataset.sig = sig;
      const ul = select.querySelector(".cp-select-list");
      if (!lists.length) {
        const empty = el("li", "cp-select-item", "저장한 목록이 없습니다");
        empty.setAttribute("role", "option");
        empty.setAttribute("aria-disabled", "true");
        empty.dataset.value = "";
        ul.replaceChildren(empty);
      } else {
        ul.replaceChildren(...lists.map((list) => {
          const node = el("li", "cp-select-item");
          node.setAttribute("role", "option");
          node.dataset.value = list.name;
          node.append(el("span", "", list.name), el("small", "", `${list.items.length}개`));
          return node;
        }));
      }
    }
    const current = lists.some((list) => list.name === state.wheelEdit.list) ? state.wheelEdit.list : "";
    select.dataset.value = current;
    syncSelect(select);
    if (!current) setText(select.querySelector(".cp-select-label"), lists.length ? "목록 고르기" : "저장한 목록 없음");
    $("cwListDelete").disabled = !current;
    // 목록 이름 칸: 불러온 목록 이름, 없으면 룰렛 제목을 미리 적어 둔다.
    const name = $("cwListName");
    if (document.activeElement !== name && !name.dataset.touched) name.value = state.wheelEdit.list || state.wheelEdit.title || "";
  }

  let wheelUndo = null; // 목록을 불러오기 전 항목(되돌리기)
  let itemsUndo = null; // '모두 지우기' 전 항목(머리 '되돌리기', 새 항목을 적기 전까지)
  function wheelListStatus(text, undo = false, where = "cwListStatus") {
    for (const id of ["cwListStatus", "cwItemsStatus"]) if (id !== where) $(id).replaceChildren();
    const node = $(where);
    node.replaceChildren(document.createTextNode(text));
    if (undo) {
      const button = el("button", "cp-text-button", "되돌리기");
      button.type = "button";
      button.dataset.wheelUndo = "1";
      node.append(" ", button);
    }
    clearTimeout(node._timer);
    node._timer = setTimeout(() => {
      node.replaceChildren();
      wheelUndo = null;
    }, undo ? 10000 : 4000);
  }

  function setWheelItems(items, list = state.wheelEdit.list, title = state.wheelEdit.title) {
    state.wheelEdit = { items: WHEEL.normalizeItems(items), list, title: cleanWheelTitle(title) };
    if (!state.wheelEdit.items.length) state.wheelEdit.items = wheelBlankItems();
    saveWheelEdit();
    scheduleWheelPush(0);
    render();
  }

  function saveWheelLists() {
    void chrome.storage.local.set({ [WHEEL_LISTS_KEY]: state.wheelLists }).catch(() => {});
  }

  async function wheelCommand(cmd) {
    // 고친 항목을 먼저 보내고 돌린다(보내기 전 항목으로 돌지 않게).
    if (wheelPushTimer || wheelPushing) await (wheelPushing || pushWheelItems());
    if (wheelItemsSig(state.wheel?.items || [], state.wheel?.title) !== wheelItemsSig(state.wheelEdit.items, state.wheelEdit.title)) await pushWheelItems();
    const response = await send({ type: "chatPoll:cmd", cmd });
    if (response?.ok === false && response.error) wheelStatus(response.error);
    accept(response);
    render();
  }

  // 넓이 칸 휠: 1씩(1보다 작으면 0.1씩), Shift 면 10배.
  function stepWheelWeight(input, delta, big) {
    const item = state.wheelEdit.items.find((one) => one.id === input.closest(".cw-item")?.dataset.id);
    if (!item) return;
    const unit = (item.weight < 1 || (item.weight === 1 && delta < 0) ? 0.1 : 1) * (big ? 10 : 1);
    item.weight = WHEEL.normalizeWeight(Math.round((item.weight + delta * unit) * 100) / 100);
    input.value = String(item.weight);
    input.classList.remove("is-invalid");
    saveWheelEdit();
    scheduleWheelPush();
    renderWheel();
  }

  let wheelEditLoaded = false;
  let wheelEditOwned = false; // 저장값에서 읽었거나 이 창에서 고친 항목인가(빈 기본 줄이면 치지직 탭에 보내지 않는다)
  async function loadWheel() {
    try {
      const data = await chrome.storage.local.get([WHEEL_KEY, WHEEL_LISTS_KEY, WHEEL_DONATION_KEY]);
      state.wheelDonation = WHEEL.normalizeDonationSettings(data?.[WHEEL_DONATION_KEY]);
      state.wheelEdit = readWheelEdit(data?.[WHEEL_KEY]);
      wheelEditOwned = Boolean(data?.[WHEEL_KEY]);
      state.wheelLists = readWheelLists(data?.[WHEEL_LISTS_KEY]);
    } catch {
      state.wheelEdit = readWheelEdit(null);
    }
    wheelEditLoaded = true;
    wheelSyncToTab();
    render();
  }

  function wireWheel() {
    // 항목 칸과 머리줄 '저장한 목록' 팝오버(목록 이름·저장·되돌리기)에 같은 처리를 건다.
    const box = { addEventListener: (type, fn, opts) => { for (const node of [$("cwItemsSection"), $("cwListsPop")]) node.addEventListener(type, fn, opts); } };
    if (!box) return;
    void loadWheel();
    // 이름·명령어·넓이 적기: 값만 고치고 비율 칸만 다시 쓴다(줄은 다시 만들지 않는다).
    box.addEventListener("input", (event) => {
      const input = event.target.closest?.("[data-wheel-field]");
      if (input) {
        const item = state.wheelEdit.items.find((one) => one.id === input.closest(".cw-item")?.dataset.id);
        if (!item) return;
        const field = input.dataset.wheelField;
        if (field === "weight") {
          const n = Number(input.value.replace(/,/g, "").trim());
          const ok = input.value.trim() !== "" && Number.isFinite(n) && n > 0;
          input.classList.toggle("is-invalid", !ok);
          if (!ok) return;
          item.weight = WHEEL.normalizeWeight(n);
        } else item[field] = input.value.slice(0, field === "label" ? WHEEL.LABEL_MAX : WHEEL.COMMAND_MAX);
        // 새 목록을 적기 시작하면 '모두 지우기' 되돌리기는 없앤다
        if (itemsUndo && input.value.trim()) itemsUndo = null;
        saveWheelEdit();
        scheduleWheelPush();
        updateWheelPercents();
        renderWheelStage($("cwStage"), state.wheel, state.wheelEdit.items, false, false);
        const stage = $("cwStage");
        if (!stage.childElementCount) stage.replaceChildren(el("p", "cw-stage-empty", "항목 이름을 적으면 여기에 돌림판이 보입니다."));
        stage.classList.toggle("is-empty", Boolean(stage.querySelector(".cw-stage-empty")));
        const active = wheelActiveLocal();
        $("cwSpin").disabled = !(state.connected && state.allowed) || Boolean(state.wheel && WHEEL.isSpinning(state.wheel)) || active.length < 2;
        return;
      }
      if (event.target.id === "cwListName") event.target.dataset.touched = "1";
    });
    // 칸을 떠나면 넓이 글자를 다듬은 값으로, 이름·명령어는 앞뒤 빈칸을 뺀다.
    box.addEventListener("focusout", (event) => {
      const input = event.target.closest?.("[data-wheel-field]");
      if (!input) return;
      const item = state.wheelEdit.items.find((one) => one.id === input.closest(".cw-item")?.dataset.id);
      if (!item) return;
      const field = input.dataset.wheelField;
      if (field === "weight") {
        input.value = String(item.weight);
        input.classList.remove("is-invalid");
      } else {
        item[field] = item[field].replace(/\s+/g, " ").trim();
        input.value = item[field];
        saveWheelEdit();
        scheduleWheelPush();
      }
    });
    box.addEventListener("keydown", (event) => {
      const input = event.target.closest?.("[data-wheel-field]");
      if (event.target.id === "cwListName" && event.key === "Enter" && !event.isComposing) {
        event.preventDefault();
        $("cwListSave").click();
        return;
      }
      if (!input || event.isComposing) return;
      // Enter: 다음 줄 같은 칸으로(마지막 줄 이름 칸이면 새 줄)
      if (event.key === "Enter") {
        event.preventDefault();
        const row = input.closest(".cw-item");
        const next = row.nextElementSibling;
        if (next) next.querySelector(`[data-wheel-field="${input.dataset.wheelField}"]`)?.focus();
        else if (input.dataset.wheelField === "label" && state.wheelEdit.items.length < WHEEL.ITEM_MAX) $("cwAdd").click();
        return;
      }
      if (input.dataset.wheelField === "weight" && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
        event.preventDefault();
        stepWheelWeight(input, event.key === "ArrowUp" ? 1 : -1, event.shiftKey);
      }
    });
    box.addEventListener(
      "wheel",
      (event) => {
        const input = event.target.closest?.('[data-wheel-field="weight"]');
        // ⚠ macOS 는 Shift 를 누른 채 휠을 돌리면 세로 움직임을 가로(deltaX)로 바꿔 보낸다 → deltaY 만 보면 Shift+휠(10배)이
        //   먹지 않았다.
        const delta = event.deltaY || event.deltaX;
        if (!input || !delta) return;
        event.preventDefault();
        stepWheelWeight(input, delta < 0 ? 1 : -1, event.shiftKey);
      },
      { passive: false },
    );
    box.addEventListener("click", (event) => {
      const removeButton = event.target.closest?.("[data-wheel-remove]");
      if (removeButton) {
        const items = state.wheelEdit.items.filter((item) => item.id !== removeButton.dataset.wheelRemove);
        setWheelItems(items.length ? items : wheelBlankItems().slice(0, 1));
        return;
      }
      if (event.target.closest?.("[data-wheel-undo]") && wheelUndo) {
        const undo = wheelUndo;
        wheelUndo = null;
        $("cwListStatus").replaceChildren();
        $("cwItemsStatus").replaceChildren();
        setWheelItems(undo.items, undo.list, undo.title);
        return;
      }
      const id = event.target.closest?.("button")?.id;
      if (id === "cwAdd") {
        if (state.wheelEdit.items.length >= WHEEL.ITEM_MAX) return;
        itemsUndo = null;
        const item = { id: WHEEL.newId(new Set(state.wheelEdit.items.map((one) => one.id))), label: "", command: "", weight: 1 };
        setWheelItems([...state.wheelEdit.items, item]);
        $("cwItems").querySelector(`.cw-item[data-id="${item.id}"] .cw-label`)?.focus();
      } else if (id === "cwListSave") {
        const name = $("cwListName").value.replace(/\s+/g, " ").trim().slice(0, WHEEL_LIST_NAME_MAX);
        const items = WHEEL.normalizeItems(state.wheelEdit.items).filter((item) => item.label);
        if (!name) {
          wheelListStatus("목록 이름을 적어 주세요.");
          $("cwListName").focus();
          return;
        }
        if (!items.length) {
          wheelListStatus("이름을 적은 항목이 있어야 저장합니다.");
          return;
        }
        const at = state.wheelLists.findIndex((list) => list.name === name);
        if (at < 0 && state.wheelLists.length >= WHEEL_LIST_MAX) {
          wheelListStatus(`목록은 ${WHEEL_LIST_MAX}개까지 저장합니다. 안 쓰는 목록을 지운 뒤 저장해 주세요.`);
          return;
        }
        const title = state.wheelEdit.title || "";
        const entry = { name, items, ...(title ? { title } : {}) };
        if (at >= 0) state.wheelLists[at] = entry;
        else state.wheelLists.push(entry);
        saveWheelLists();
        delete $("cwListName").dataset.touched;
        state.wheelEdit.list = name;
        saveWheelEdit();
        wheelListStatus(at >= 0 ? `'${name}' 목록에 덮어썼습니다.` : `'${name}' 목록을 저장했습니다.`);
        render();
      } else if (id === "cwListNew") {
        // 두 번 눌러 지운다. '되돌리기'는 왼쪽에, 새 항목을 적기 전까지 남는다.
        if (!confirmFirst(event.target.closest("button"))) return;
        itemsUndo = { items: state.wheelEdit.items, list: state.wheelEdit.list, title: state.wheelEdit.title };
        delete $("cwListName").dataset.touched;
        $("cwListName").value = "";
        setWheelItems(wheelBlankItems(), "");
        $("cwItems").querySelector(".cw-label")?.focus();
      } else if (id === "cwItemsUndo") {
        if (!itemsUndo) return;
        const undo = itemsUndo;
        itemsUndo = null;
        setWheelItems(undo.items, undo.list, undo.title);
      } else if (id === "cwListDelete") {
        const name = state.wheelEdit.list;
        if (!name || !state.wheelLists.some((list) => list.name === name)) return;
        if (!confirmFirst(event.target.closest("button"))) return;
        state.wheelLists = state.wheelLists.filter((list) => list.name !== name);
        saveWheelLists();
        state.wheelEdit.list = "";
        saveWheelEdit();
        wheelListStatus(`'${name}' 목록을 지웠습니다(지금 항목은 그대로입니다).`);
        render();
      }
    });
    $("cwListDelete").dataset.confirmText = "한 번 더 누르면 지워요";
    $("cwListSelect").addEventListener("cp-select-change", (event) => {
      const name = event.currentTarget.dataset.value;
      const list = state.wheelLists.find((one) => one.name === name);
      if (!list) return;
      // 되돌리기는 처음 불러오기 전 항목으로(방향키로 목록을 훑어 여러 번 불러와도).
      if (!wheelUndo) wheelUndo = { items: state.wheelEdit.items, list: state.wheelEdit.list, title: state.wheelEdit.title };
      itemsUndo = null;
      delete $("cwListName").dataset.touched;
      $("cwListName").value = name;
      // 불러온 항목은 새 줄 id 로(같은 목록을 두 번 불러도 결과 기록·뺀 항목과 섞이지 않게)
      const used = new Set();
      const items = list.items.map((item) => {
        const id = WHEEL.newId(used);
        used.add(id);
        return { ...item, id };
      });
      // 룰렛 제목은 목록에 저장한 제목(없으면 목록 이름)으로
      setWheelItems(items, name, list.title || name);
      wheelListStatus(`'${name}' 목록을 불러왔습니다.`, true);
    });
    $("cwWheel").addEventListener("click", (event) => {
      const id = event.target.closest?.("button")?.id;
      if (id === "cwSpin") void wheelSpinCommand("wheelSpin");
      else if (id === "cwSpinNext") void wheelSpinCommand("wheelSpinNext");
      else if (id === "cwRestore") void wheelCommand("wheelRestore");
      else if (id === "cwRerollNext") void wheelCommand("wheelRerollNext");
      else if (id === "cwRerollConfirm") void wheelCommand("wheelRerollConfirm");
      else if (id === "cwRerollPause") void wheelCommand("wheelRerollPause");
      else if (id === "cwRerollResume") void wheelCommand("wheelRerollResume");
      else if (id === "cwRecruitStart") void wheelCommand("wheelRecruitStart");
      else if (id === "cwRecruitStop") void wheelCommand("wheelRecruitStop");
    });
    // 룰렛 제목: 적는 대로 저장하고 치지직 탭(OBS 창 제목)에 보낸다. 목록 이름 칸 기본값도 바뀐다.
    $("cwTitle").addEventListener("input", (event) => {
      state.wheelEdit.title = cleanWheelTitle(event.target.value);
      saveWheelEdit();
      scheduleWheelPush();
      renderWheelLists();
    });
    $("cwTitle").addEventListener("focusout", (event) => {
      event.target.value = state.wheelEdit.title || "";
    });
    $("cwTitle").addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.isComposing) event.target.blur();
    });
    wireWheelDonation();
    $("cwHistoryClear").dataset.confirmText = "한 번 더 누르면 모두 지워요";
    $("cwHistoryClear").addEventListener("click", (event) => {
      if (!confirmFirst(event.currentTarget)) return;
      void wheelCommand("wheelHistoryClear");
    });
  }

  function wireWheelDonation() {
    const box = $("cwDonationSection");
    $("cwDonationFold").addEventListener("click", () => {
      donationOpen = !donationOpen;
      renderWheel();
    });
    $("cwDonationLogFold").addEventListener("click", () => {
      donationLogFolded = !donationLogFolded;
      try {
        localStorage.setItem(WHEEL_FOLDS_KEY, JSON.stringify({ log: donationLogFolded }));
      } catch {}
      renderWheel();
    });
    $("cwOpenObs").addEventListener("click", () => void openObs("wheel"));
    $("cwDonationLogUndo").addEventListener("click", () => void wheelCommand("wheelDonationLogUndo"));
    // 새 룰렛: 두 번 눌러. 치지직 탭이 지금 룰렛을 지난 기록으로 넘기고 비우면, 이 창 항목·제목도 비운다.
    $("cwNewRound").addEventListener("click", async (event) => {
      if (!confirmFirst(event.currentTarget)) return;
      if (wheelPushTimer || wheelPushing) await (wheelPushing || pushWheelItems());
      const response = await send({ type: "chatPoll:cmd", cmd: "wheelNew" });
      if (response?.ok === false) {
        if (response.error) wheelStatus(response.error);
        return;
      }
      accept(response);
      itemsUndo = null;
      wheelUndo = null;
      delete $("cwListName").dataset.touched;
      $("cwListName").value = "";
      setWheelItems(wheelBlankItems(), "", "");
    });
    $("cwDonationOn").addEventListener("change", (event) => {
      const want = event.target.checked;
      event.target.checked = Boolean(state.wheel?.donation?.on); // 답을 받은 뒤 그린다
      void setDonationOn(want);
    });
    for (const [id, key] of [["cwRegisterOn", "register"], ["cwSubtractOn", "subtract"]]) {
      $(id).addEventListener("change", (event) => {
        const set = wheelDonationSettings();
        saveWheelDonation({ ...set, [key]: { ...set[key], on: event.target.checked } });
      });
    }
    for (const [id, key] of [["cwRegisterCommand", "register"], ["cwSubtractCommand", "subtract"]]) {
      $(id).addEventListener("input", (event) => {
        const set = wheelDonationSettings();
        saveWheelDonation({ ...set, [key]: { ...set[key], command: event.target.value } });
      });
      $(id).addEventListener("focusout", () => renderWheel());
    }
    $("cwRerollOn").addEventListener("change", (event) => {
      const set = wheelDonationSettings();
      saveWheelDonation({ ...set, reroll: { ...set.reroll, on: event.target.checked } });
    });
    box.addEventListener("click", (event) => {
      const set = wheelDonationSettings();
      const button = event.target.closest?.("button");
      if (!button) return;
      if (button.dataset.donationMatch) saveWheelDonation({ ...set, match: button.dataset.donationMatch });
      else if (button.dataset.recruitSec) saveWheelDonation({ ...set, recruitSec: Number(button.dataset.recruitSec) });
      else if (button.dataset.rerollWindow) saveWheelDonation({ ...set, reroll: { ...set.reroll, windowSec: Number(button.dataset.rerollWindow) } });
      else if (button.dataset.rerollNeedCommand) {
        saveWheelDonation({ ...set, reroll: { ...set.reroll, needCommand: button.dataset.rerollNeedCommand === "1" } });
        if (button.dataset.rerollNeedCommand === "1") $("cwRerollCommand").focus();
      } else if (button.dataset.rerollMode) saveWheelDonation({ ...set, reroll: { ...set.reroll, mode: button.dataset.rerollMode } });
      else if (button.id === "cwBonusClear") {
        if (!confirmFirst(button)) return;
        void wheelCommand("wheelBonusClear");
      }
    });
    $("cwBonusClear").dataset.confirmText = "한 번 더 누르면 비워요";
    // 치즈 칸: 1,000 이상 정수(쉼표 허용, 치지직 채팅 후원 최소 금액). 틀리면 붉은 테두리, 칸을 떠나면 저장값으로 되돌린다.
    const cheeseField = (id, apply) => {
      const input = $(id);
      input.addEventListener("input", () => {
        formatCheeseInput(input);
        const n = Math.round(Number(input.value.replace(/,/g, "").trim()));
        const ok = input.value.trim() !== "" && Number.isFinite(n) && n >= WHEEL.CHEESE_MIN && n <= 10000000;
        input.classList.toggle("is-invalid", !ok);
        if (ok) saveWheelDonation(apply(wheelDonationSettings(), n));
      });
      input.addEventListener("focusout", () => renderWheel());
    };
    cheeseField("cwDonationUnit", (set, n) => ({ ...set, unit: n }));
    cheeseField("cwRerollAmount", (set, n) => ({ ...set, reroll: { ...set.reroll, amount: n } }));
    cheeseField("cwRegisterAmount", (set, n) => ({ ...set, register: { ...set.register, amount: n } }));
    $("cwRerollCommand").addEventListener("input", (event) => {
      const set = wheelDonationSettings();
      saveWheelDonation({ ...set, reroll: { ...set.reroll, command: event.target.value } });
    });
    $("cwRerollCommand").addEventListener("focusout", () => renderWheel());
    $("cwRerollLimit").addEventListener("input", (event) => {
      const raw = event.target.value.trim();
      const n = Math.round(Number(raw));
      const ok = raw === "" || (Number.isFinite(n) && n >= 0 && n <= WHEEL.REROLL_LIMIT_MAX);
      event.target.classList.toggle("is-invalid", !ok);
      if (!ok) return;
      const set = wheelDonationSettings();
      saveWheelDonation({ ...set, reroll: { ...set.reroll, limit: raw === "" ? 0 : n } });
    });
    $("cwRerollLimit").addEventListener("focusout", () => renderWheel());
    $("cwDonationLogClear").dataset.confirmText = "한 번 더 누르면 모두 지워요";
    $("cwDonationLogClear").addEventListener("click", (event) => {
      if (!confirmFirst(event.currentTarget)) return;
      void wheelCommand("wheelDonationLogClear");
    });
    document.addEventListener("click", (event) => {
      const choice = event.target.closest?.("[data-donation-modal]");
      if (choice) closeDonationModal(choice.dataset.donationModal === "ok");
      else if (event.target.id === "cwDonationModal") closeDonationModal(false);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !$("cwDonationModal")?.hidden) closeDonationModal(false);
    });
  }

  // 머리줄 '저장한 목록' 팝오버(룰렛·사다리): 단추로 열고 닫는다. 밖을 누르거나 Esc 면 닫는다(말풍선·펼친 메뉴는 팝오버 안으로 본다).
  const LISTS_POPS = [["cwListsButton", "cwListsPop"], ["clListsButton", "clListsPop"]];
  function setListsPop(buttonId, popId, open) {
    const pop = $(popId);
    if (!pop || pop.hidden === !open) return;
    pop.hidden = !open;
    $(buttonId).setAttribute("aria-expanded", String(open));
  }
  if (VIEW !== "obs") {
    for (const [buttonId, popId] of LISTS_POPS) {
      if (!$(buttonId)) continue;
      $(buttonId).addEventListener("click", () => setListsPop(buttonId, popId, $(popId).hidden));
      document.addEventListener("pointerdown", (event) => {
        if ($(popId).hidden || event.target.closest?.(`#${popId}, #${buttonId}, .cp-tooltip`)) return;
        setListsPop(buttonId, popId, false);
      });
      document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || $(popId).hidden) return;
        if ($(popId).querySelector(".cp-select-list:not([hidden])")) return; // 펼친 메뉴가 먼저 닫힌다
        setListsPop(buttonId, popId, false);
        $(buttonId).focus();
      });
    }
  }

  // OBS 창 리롤 알림(시청자에게도 보인다): 남은 리롤과 숫자 타이머.
  function obsRerollText(dn, spinning) {
    const pending = dn?.pending || 0;
    if (!pending) return "";
    const more = pending > 1 ? ` · 남은 리롤 ${pending}` : "";
    if (dn.paused) return `리롤 잠시 멈춤${more}`;
    if (dn.nextAt && !spinning) return `${Math.max(0, Math.ceil((dn.nextAt - Date.now()) / 1000))}초 뒤 리롤${more}`;
    return pending > 1 ? `리롤 ${pending}번 남음` : "리롤 대기";
  }

  // OBS 제목줄 아래 알약: 후원 모집 남은 시간 · 리롤. 1초마다 글자만 바꾼다.
  function renderObsWheelPills(wheelState) {
    const card = document.querySelector(".cp-obs-card");
    const recruitPill = card?.querySelector(".cw-obs-recruit");
    const rerollPill = card?.querySelector(".cw-obs-reroll");
    if (!recruitPill || !rerollPill) return;
    const dn = wheelState?.donation;
    const left = (dn?.recruitUntil || 0) - Date.now();
    recruitPill.hidden = !dn?.on || left <= 0;
    if (!recruitPill.hidden) {
      setText(recruitPill, `후원 모집 ${clockLeft(left)}`);
      // 남은 시간에 따라 색: 절반 넘게 초록 → 20% 넘게 노랑 → 그 아래 빨강(마지막 10초는 깜빡임)
      const total = (dn.settings?.recruitSec || 180) * 1000;
      const ratio = left / total;
      const tone = ratio > 0.5 ? "is-plenty" : ratio > 0.2 ? "is-half" : "is-low";
      for (const cls of ["is-plenty", "is-half", "is-low"]) recruitPill.classList.toggle(cls, cls === tone);
      recruitPill.classList.toggle("is-ending", left <= 10000);
    }
    const spinning = Boolean(wheelState && WHEEL.isSpinning(wheelState));
    // 숫자 타이머·일시정지는 창 가운데에 크게, 그 밖(도는 중에 쌓인 리롤·수동 기다림)은 제목줄 알약으로.
    const center = Boolean(wheelState && obsShowsWheelPart("wheel") && dn?.pending && !spinning && (dn.nextAt || dn.paused));
    renderObsRerollCenter(center ? dn : null);
    let text = wheelState && !center ? obsRerollText(dn, spinning) : "";
    let tone = dn?.paused ? "is-paused" : "";
    // 남은 리롤이 없으면 리롤 받는 시간(남은 초) · 결과 확정
    if (wheelState && !text && !dn?.pending) {
      if (WHEEL.isRerollOpen(wheelState)) {
        text = `리롤 받는 중 ${Math.max(0, Math.ceil((WHEEL.rerollWindowEnd(wheelState) - Date.now()) / 1000))}초`;
        tone = "is-window";
      } else if (WHEEL.isConfirmed(wheelState)) {
        text = "결과 확정";
        tone = "is-confirmed";
      }
    }
    rerollPill.hidden = !text;
    for (const cls of ["is-paused", "is-window", "is-confirmed"]) rerollPill.classList.toggle(cls, cls === tone);
    setText(rerollPill, text);
    recruitPill.parentElement.hidden = recruitPill.hidden && rerollPill.hidden;
  }

  // 창 가운데 리롤 타이머: '리롤' + 큰 숫자(남은 초) + 남은 리롤 수. 일시정지면 '잠시 멈춤'.
  function renderObsRerollCenter(dn) {
    let box = document.querySelector(".cw-obs-reroll-center");
    if (!dn) {
      if (box) box.hidden = true;
      return;
    }
    if (!box) {
      box = el("div", "cw-obs-reroll-center");
      box.setAttribute("role", "status");
      box.append(el("small"), el("b"), el("span"));
      document.body.append(box);
    }
    box.hidden = false;
    box.classList.toggle("is-paused", Boolean(dn.paused));
    const [label, big, more] = box.children;
    setText(label, "리롤");
    setText(big, dn.paused ? "잠시 멈춤" : String(Math.max(0, Math.ceil((dn.nextAt - Date.now()) / 1000))));
    setText(more, dn.pending > 1 ? `남은 리롤 ${dn.pending}개` : "");
    more.hidden = dn.pending <= 1;
  }

  // ── OBS 후원 알림: 후원으로 항목 넓이가 늘면 창 가운데에 '항목 +N개'와 이전 비율 → 새 비율(숫자가 늘어나는 움직임) ──
  // 들어온 후원 기록(donation.log)의 새 줄을 보고 안다. 처음 받은 상태의 기록은 지난 것이라 알리지 않는다.
  const wheelAnnounce = { lastId: -1, pct: new Map(), queue: [], showing: false };
  function wheelPercentMap(wheelState) {
    const active = WHEEL.activeItems({ items: WHEEL.normalizeItems(wheelState.items), removed: wheelState.removed || [], donation: wheelState.donation });
    const total = active.reduce((sum, item) => sum + item.weight, 0);
    const colors = wheelColors(active.length, state.obsBg === "chroma");
    return new Map(active.map((item, index) => [item.id, { pct: total ? (item.weight / total) * 100 : 0, color: colors[index] }]));
  }
  function collectWheelAnnounce(wheelState) {
    const log = wheelState?.donation?.log || [];
    const newest = log[0]?.id || 0;
    const now = wheelPercentMap(wheelState);
    if (wheelAnnounce.lastId < 0 || newest < wheelAnnounce.lastId) {
      wheelAnnounce.lastId = newest; // 처음이거나 치지직 탭을 새로 열어 번호가 처음부터
      wheelAnnounce.pct = now;
      return;
    }
    // 넓이가 바뀐 후원(더하기·빼기)과 새로 등록한 항목만. 같은 항목은 한 번에 묶는다.
    const fresh = log
      .filter((entry) => entry.id > wheelAnnounce.lastId && entry.itemId && !entry.reason && (entry.add || entry.kind === "register"))
      .reverse();
    wheelAnnounce.lastId = newest;
    const byItem = new Map();
    for (const entry of fresh) {
      const one = byItem.get(entry.itemId) || { label: entry.itemLabel, add: 0, register: false };
      one.add = Math.round((one.add + (entry.add || 0)) * 100) / 100;
      if (entry.kind === "register") one.register = true;
      byItem.set(entry.itemId, one);
    }
    // 나눠 띄운 창에서는 돌림판을 보이는 창만 알린다(항목·결과만 띄운 창은 알리지 않는다).
    if (!obsShowsWheelPart("wheel")) byItem.clear();
    for (const [id, one] of byItem) {
      const to = now.get(id);
      if (!to || (!one.add && !one.register)) continue; // 뺀 항목 등 돌림판에 없는 항목
      wheelAnnounce.queue.push({ ...one, from: one.register ? 0 : wheelAnnounce.pct.get(id)?.pct ?? 0, to: to.pct, color: to.color });
    }
    wheelAnnounce.pct = now;
    if (wheelAnnounce.queue.length > 6) wheelAnnounce.queue.splice(0, wheelAnnounce.queue.length - 6);
    if (!wheelAnnounce.showing) showNextWheelAnnounce();
  }
  function pctText(value) {
    return value > 0 && value < 1 ? `${value.toFixed(2)}%` : `${value.toFixed(1)}%`;
  }
  const ANNOUNCE_COUNT_MS = 1200;
  const ANNOUNCE_SHOW_MS = 3400;
  function showNextWheelAnnounce() {
    const item = wheelAnnounce.queue.shift();
    if (!item) {
      wheelAnnounce.showing = false;
      return;
    }
    wheelAnnounce.showing = true;
    document.querySelector(".cw-obs-announce")?.remove();
    const box = el("div", "cw-obs-announce");
    box.setAttribute("role", "status");
    box.style.setProperty("--c-dark", item.color.dark);
    box.style.setProperty("--c-light", item.color.light);
    const name = el("div", "cw-obs-announce-name");
    name.append(el("i"), el("span", "", item.label));
    const add = el("div", `cw-obs-announce-add${item.add < 0 ? " is-sub" : ""}`, item.register ? "새 항목 등록" : item.add < 0 ? `${item.add}개 빼기` : `+${item.add}개 추가`);
    const pct = el("div", "cw-obs-announce-pct");
    const from = el("small", "", pctText(item.from));
    const value = el("b", "", pctText(item.from));
    pct.append(from, el("span", "cw-obs-announce-arrow", "→"), value);
    box.append(name, add, pct);
    document.body.append(box);
    // 숫자 증감: 처음엔 빠르게, 끝에서 천천히(easeOutCubic). 가려진 창은 rAF 가 멈추므로 끝에서 최종 값을 꼭 적는다.
    const start = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - start) / ANNOUNCE_COUNT_MS);
      const eased = 1 - Math.pow(1 - k, 3);
      setText(value, pctText(item.from + (item.to - item.from) * eased));
      if (k < 1 && box.isConnected) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    setTimeout(() => setText(value, pctText(item.to)), ANNOUNCE_COUNT_MS + 50);
    setTimeout(() => box.classList.add("is-leaving"), ANNOUNCE_SHOW_MS - 300);
    setTimeout(() => {
      box.remove();
      showNextWheelAnnounce();
    }, ANNOUNCE_SHOW_MS);
  }

  // ── OBS 창 ──
  // 돌림판 | 옆 칸(최근 결과 3개 + 지난 결과 팝오버, 항목별 넓이 비율). 창이 좁으면 옆 칸은 돌림판 아래로 가고 항목은 2열 그리드.
  // ⚠ 예전에는 투표 룰렛의 목록(legend)을 돌림판 옆에 붙여 써서, 항목이 많으면 목록 줄 높이 가운데에 돌림판이 놓여 작은 창에서는
  //   창 아래로 밀려 보이지 않았다(창 높이를 늘려야 보임). 처음 창 높이도 상태를 받기 전(빈 카드)에 재어 작게 맞춰졌다.
  const WHEEL_OBS_RECENT = 3;
  function renderObsWheel(card) {
    document.body.dataset.obsKind = "wheel";
    const wheelState = state.wheel;
    const chroma = state.obsBg === "chroma";
    if (card.dataset.key !== "wheel") {
      card.dataset.key = "wheel";
      const wrap = el("div", "cw-obs");
      const host = el("div", "cp-obs-roulette cw-obs-roulette");
      // 제목줄: 투표·추첨 OBS 와 같은 머리(cp-obs-top · h1.cp-obs-title) + 오른쪽 알약(후원 모집 남은 시간 · 리롤)
      const top = el("div", "cp-obs-top cw-obs-top");
      const title = el("h1", "cp-obs-title cw-obs-title");
      const pills = el("div", "cw-obs-pills");
      const recruit = el("p", "cw-obs-recruit");
      const reroll = el("p", "cw-obs-reroll");
      recruit.hidden = true;
      reroll.hidden = true;
      pills.append(recruit, reroll);
      top.append(title, pills);
      const side = el("div", "cw-obs-side");
      // 넓을 때 옆 칸은 돌림판 칸 높이에 맞춘다(안쪽 상자를 그 높이에 붙이고 항목은 그 안에서 스크롤).
      const inner = el("div", "cw-obs-side-inner");
      inner.append(el("div", "cw-obs-recent"), el("ol", "cw-obs-items"));
      side.append(inner);
      wrap.append(host, side);
      card.replaceChildren(el("p", "cp-obs-idle"), top, wrap);
    }
    const wrap = card.querySelector(".cw-obs");
    const host = wrap.querySelector(".cw-obs-roulette");
    // 나눠 띄우기: 이 창에 보일 부분(돌림판·항목·결과). 전체 창은 따로 띄운 부분을 뺀다(따로 띄운 창을 닫으면 돌아온다).
    const showWheel = obsShowsWheelPart("wheel");
    const showItems = obsShowsWheelPart("items");
    const showResults = obsShowsWheelPart("results");
    document.body.dataset.obsPart = OBS_WHEEL_PART;
    const hasItems = Boolean(wheelState && WHEEL.activeItems(wheelState).length);
    const drawn = wheelState && showWheel ? renderWheelStage(host, wheelState, wheelState.items, chroma, false) : hasItems;
    host.hidden = !showWheel;
    const side = wrap.querySelector(".cw-obs-side");
    side.hidden = !showItems && !showResults;
    wrap.classList.toggle("is-solo", !showWheel || side.hidden);
    card.classList.toggle("is-wheel", drawn);
    const nothing = !showWheel && side.hidden;
    wrap.hidden = !drawn || nothing;
    const idle = card.querySelector(":scope > .cp-obs-idle");
    idle.hidden = drawn && !nothing;
    setText(idle, nothing ? "돌림판·항목·결과를 모두 따로 띄운 창에 보이고 있습니다" : chroma ? "" : "리모컨 '룰렛' 탭에 항목을 적으면 여기에 보입니다");
    const top = card.querySelector(":scope > .cw-obs-top");
    const titleNode = top.querySelector(".cw-obs-title");
    // 룰렛 제목은 나눠 띄운 창까지 모든 룰렛 OBS 창 머리에(비우면 '돌림판 룰렛'). 알약은 돌림판이 있는 창에만.
    setText(titleNode, wheelState?.title || "돌림판 룰렛");
    titleNode.hidden = !wheelState;
    renderObsWheelPills(drawn && showWheel ? wheelState : null);
    top.hidden = titleNode.hidden && top.querySelector(".cw-obs-pills").hidden;
    if (wheelState) collectWheelAnnounce(wheelState);
    const itemsList = wrap.querySelector(".cw-obs-items");
    const recentBox = wrap.querySelector(".cw-obs-recent");
    itemsList.hidden = !showItems;
    if (drawn && showItems) renderObsWheelItems(itemsList, wheelState, chroma);
    if (drawn && showResults) renderObsWheelRecent(recentBox, wheelState);
    else {
      recentBox.hidden = true;
      recentBox.dataset.sig = ""; // 다시 보일 때 새로 그린다
    }
    renderObsPopoutButtons(wrap);
    // 처음 창 높이는 돌림판을 그린 뒤에 맞춘다(빈 카드로 재면 창이 작게 맞춰졌다).
    if (drawn && !state.obsSized && state.obsOptsLoaded) {
      state.obsSized = true;
      requestAnimationFrame(sizeObsWindowOnce);
    }
  }

  // 돌림판 칸·항목 호버: 같은 번호(data-slice)의 칸을 키우고 항목을 강조한다(OBS 창은 그 창 안, 리모컨은 룰렛 탭 안).
  document.addEventListener("mouseover", (event) => {
    const hot = event.target.closest?.("[data-slice]");
    const key = hot ? hot.dataset.slice : "";
    for (const node of document.querySelectorAll("[data-slice].is-hot")) {
      if (node.dataset.slice !== key) node.classList.remove("is-hot");
    }
    if (!hot) return;
    const root = hot.closest(".cw-obs, .cp-obs-roulette, #cwWheel, #cwItemsSection");
    if (!root) return;
    const scope = root.matches("#cwWheel, #cwItemsSection") ? [$("cwStage"), $("cwItems")] : [root.closest(".cw-obs") || root];
    for (const box of scope) for (const node of box?.querySelectorAll(`[data-slice="${CSS.escape(key)}"]`) || []) node.classList.add("is-hot");
  });

  // 항목별 넓이 비율. 돌림판에 오른 항목은 칸 색·비율, 뺀 항목은 흐리게 '빠짐'(돌림판에서는 빠져 뽑히지 않는다).
  function renderObsWheelItems(list, wheelState, chroma) {
    const shown = wheelShownItems(wheelState, wheelState.items);
    const total = shown.items.reduce((sum, item) => sum + item.weight, 0);
    const colors = wheelColors(shown.items.length, chroma);
    const at = new Map(shown.items.map((item, index) => [item.id, index]));
    const removed = new Set(wheelState.removed || []);
    const done = Boolean(shown.spin && Date.now() - shown.spin.at >= WHEEL.SPIN_MS);
    const pickId = done ? shown.spin.items[shown.spin.pick]?.id : "";
    // 돌린 때 항목 + 지금 항목 중 빼 둔 것(이름 있는 것만, 지금 항목 차례)
    const rows = WHEEL.normalizeItems(wheelState.items).filter((item) => item.label && (at.has(item.id) || removed.has(item.id)));
    for (const item of shown.items) if (!rows.some((row) => row.id === item.id)) rows.push(item);
    const sig = JSON.stringify([rows.map((item) => [item.id, item.label, item.command, at.get(item.id) ?? -1, removed.has(item.id)]), total, pickId, chroma]);
    if (list.dataset.sig === sig) return;
    list.dataset.sig = sig;
    list.replaceChildren(...rows.map((item) => {
      const index = at.get(item.id);
      const li = el("li", `cw-obs-item${index === undefined ? " is-removed" : ""}${item.id === pickId ? " is-pick" : ""}`);
      if (index !== undefined) {
        li.style.setProperty("--c-dark", colors[index].dark);
        li.style.setProperty("--c-light", colors[index].light);
        li.dataset.slice = String(index);
      }
      const name = el("span", "cw-obs-item-name");
      if (item.command) name.append(el("em", "", item.command));
      name.append(el("span", "", item.label));
      // 비율은 돌림판에 오른 넓이(후원으로 더한 것까지)로. ⚠ 예전에는 기본 넓이로 나눠 후원 비율이 OBS 에 보이지 않았다.
      li.append(el("i"), name, el("b", "", index === undefined ? "빠짐" : WHEEL.percentText(shown.items[index].weight, total)));
      return li;
    }));
    // 항목이 많아 목록이 스크롤되면 당첨 항목이 보이게 목록 안에서만 옮긴다(페이지는 움직이지 않는다).
    const picked = list.querySelector(".is-pick");
    if (picked && list.scrollHeight > list.clientHeight) {
      const top = picked.offsetTop - list.offsetTop;
      if (top < list.scrollTop || top + picked.offsetHeight > list.scrollTop + list.clientHeight) {
        list.scrollTop = Math.max(0, top - (list.clientHeight - picked.offsetHeight) / 2);
      }
    }
  }

  // 이 창에 그 부분을 보이는가: 나눠 띄운 창은 그 부분만, 전체 창은 따로 띄운 부분을 뺀다.
  const wheelPartsOpen = new Set();
  function obsShowsWheelPart(part) {
    if (OBS_WHEEL_PART) return OBS_WHEEL_PART === part;
    return !wheelPartsOpen.has(part);
  }
  // 전체 룰렛 OBS 창: 따로 띄운 창(같은 치지직 탭의 &part=)이 열려 있는지 본다. 창을 열고 닫을 때마다 다시 본다.
  let wheelPartsTimer = 0;
  async function refreshWheelParts() {
    if (VIEW !== "obs" || OBS_KIND !== "wheel" || OBS_WHEEL_PART) return;
    const base = `${obsBaseUrl()}&kind=wheel&part=`;
    const tabs = await chrome.tabs.query({ url: chrome.runtime.getURL("chatPoll.html*") }).catch(() => []);
    const open = new Set(tabs.map((tab) => String(tab.url || "")).filter((url) => url.startsWith(base)).map((url) => url.slice(base.length)));
    const before = [...wheelPartsOpen].sort().join();
    wheelPartsOpen.clear();
    for (const part of open) if (["wheel", "items", "results"].includes(part)) wheelPartsOpen.add(part);
    if ([...wheelPartsOpen].sort().join() !== before) render();
  }
  function scheduleWheelParts() {
    clearTimeout(wheelPartsTimer);
    wheelPartsTimer = setTimeout(() => void refreshWheelParts(), 150);
  }
  if (VIEW === "obs" && OBS_KIND === "wheel" && !OBS_WHEEL_PART) {
    void refreshWheelParts();
    chrome.tabs?.onCreated?.addListener(scheduleWheelParts);
    chrome.tabs?.onRemoved?.addListener(scheduleWheelParts);
    chrome.tabs?.onUpdated?.addListener((_id, info) => {
      if (info.url || info.status === "complete") scheduleWheelParts();
    });
  }
  // 높이가 모자라면 최근 결과는 하나만 보이고 항목을 더 보인다(창 크기를 바꾸면 다시 그린다).
  const WHEEL_OBS_SHORT_HEIGHT = 600;
  if (VIEW === "obs" && OBS_KIND === "wheel") {
    let resizeTimer = 0;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => render(), 120);
    });
  }
  function wheelRecentCount() {
    if (OBS_WHEEL_PART === "results") return 10;
    return window.innerHeight < WHEEL_OBS_SHORT_HEIGHT ? 1 : WHEEL_OBS_RECENT;
  }

  // OBS 창 '따로 띄우기' 단추(최근 결과·항목 머리). 전체 창에서만, 마우스를 올리면 또렷하게.
  const POPOUT_ICON = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h6"/><path d="m21 3-9 9"/><path d="M15 3h6v6"/></svg>';
  function renderObsPopoutButtons(wrap) {
    for (const [part, holder] of [["results", wrap.querySelector(".cw-obs-recent-head")], ["items", wrap.querySelector(".cw-obs-side-inner")]]) {
      if (!holder) continue;
      let button = holder.querySelector(`:scope > [data-wheel-popout="${part}"]`);
      if (OBS_WHEEL_PART) {
        button?.remove();
        continue;
      }
      if (!button) {
        button = el("button", `cw-popout cw-obs-popout is-${part}`);
        button.type = "button";
        button.dataset.wheelPopout = part;
        const what = part === "items" ? "항목" : "최근 결과";
        button.setAttribute("aria-label", `${what}만 따로 OBS 창으로 열기`);
        button.dataset.help = `${what}만 따로 OBS 창으로 엽니다(그 창을 닫으면 여기에 다시 보입니다)`;
        button.innerHTML = POPOUT_ICON;
        // 결과는 머리 오른쪽, 항목은 목록 바로 위 오른쪽
        if (part === "items") holder.insertBefore(button, holder.querySelector(".cw-obs-items"));
        else holder.append(button);
      }
      button.hidden = part === "items" ? !obsShowsWheelPart("items") : false;
    }
  }
  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-wheel-popout]");
    if (!button) return;
    void openObs("wheel", "", button.dataset.wheelPopout);
  });

  // 최근 결과 3개(다 돈 것만, 최근 것부터, 높이가 모자라면 1개) + 그보다 많으면 '+N개' → 팝오버에 전체 기록.
  function renderObsWheelRecent(box, wheelState) {
    const now = Date.now();
    const entries = (wheelState.history || []).filter((entry) => now - entry.at >= WHEEL.SPIN_MS);
    const shown = wheelRecentCount();
    const sig = JSON.stringify([shown, entries.map((entry) => entry.id)]);
    if (box.dataset.sig === sig) return;
    box.dataset.sig = sig;
    box.hidden = !entries.length;
    const head = el("div", "cw-obs-recent-head");
    head.append(el("b", "", "최근 결과"));
    const list = el("ol", "cw-obs-recent-list");
    entries.slice(0, shown).forEach((entry, index) => {
      const li = el("li", index === 0 ? "is-latest" : "");
      li.append(el("small", "", `${entries.length - index}`), el("span", "", entry.label));
      list.append(li);
    });
    const parts = [head, list];
    const more = entries.length - shown;
    if (more > 0) {
      // 상자 아래쪽 오른편(⚠ 머리 오른쪽에 두었더니 창 오른쪽 위 배경·닫기 단추와 붙어 잘못 누르기 쉬웠다)
      const button = el("button", "cw-obs-more", `+${more}개`);
      button.type = "button";
      button.dataset.wheelHistoryPop = "1";
      button.dataset.help = "지난 결과 모두 보기";
      button.setAttribute("aria-expanded", "false");
      const row = el("div", "cw-obs-more-row");
      row.append(button);
      parts.push(row);
      const pop = el("div", "cw-obs-history-pop");
      pop.hidden = true;
      const all = el("ol", "");
      entries.forEach((entry, index) => {
        const li = el("li", "");
        li.append(el("small", "", `${entries.length - index}`), el("span", "", entry.label), el("time", "", clockText(entry.at)));
        all.append(li);
      });
      pop.append(el("b", "", `결과 기록 ${entries.length}개`), all);
      parts.push(pop);
    }
    box.replaceChildren(...parts);
  }

  if (VIEW === "obs") {
    // 지난 결과 팝오버: '+N개'로 열고 닫는다(밖을 누르면 닫힌다).
    document.addEventListener("click", (event) => {
      const button = event.target.closest?.("[data-wheel-history-pop]");
      for (const pop of document.querySelectorAll(".cw-obs-history-pop")) {
        if (button && pop.parentElement === button.closest(".cw-obs-recent")) {
          pop.hidden = !pop.hidden;
          button.setAttribute("aria-expanded", String(!pop.hidden));
        } else if (!pop.contains(event.target)) {
          pop.hidden = true;
          pop.parentElement.querySelector("[data-wheel-history-pop]")?.setAttribute("aria-expanded", "false");
        }
      }
    });
  }

  // OBS 조작 줄: [리모컨] [룰렛: 돌리기 · 당첨 빼고 다시 · 뺀 항목 되돌리기]
  function wheelObsControls(group, button) {
    group("is-make", "", [button("remote", "리모컨", OBS_REMOTE_BUTTON)]);
    const wheelState = state.wheel;
    const spinning = Boolean(wheelState && WHEEL.isSpinning(wheelState));
    const active = wheelState ? WHEEL.activeItems(wheelState) : [];
    const spin = wheelState?.spin;
    // 후원 모집 중이면 돌리기 단추가 위로 '모집 마감하고 돌리기 / 마감 없이 돌리기'를 펼친다(리모컨은 확인 창).
    const recruiting = Boolean(wheelState?.donation?.on && (wheelState.donation.recruitUntil || 0) > Date.now());
    const spinButton = (action, label, extra) =>
      recruiting
        ? { type: "ask", action: `${action}Ask`, label, ...extra, options: [["close", "모집 마감하고 돌리기"], ["keep", "마감 없이 돌리기"]] }
        : button(action, label, extra);
    const items = [spinButton("wheelSpin", spin ? "다시 돌리기" : "룰렛 돌리기", { tone: "accent", disabled: spinning || active.length < 2 })];
    const picked = spin?.items[spin.pick];
    if (picked && active.some((item) => item.id === picked.id)) {
      items.push(spinButton("wheelSpinNext", "당첨 빼고 다시", { disabled: spinning || active.length - 1 < 2 }));
    }
    if (wheelState?.removed?.length) items.push(button("wheelRestore", `뺀 항목 되돌리기(${wheelState.removed.length})`, { disabled: spinning }));
    group("is-act", "룰렛", items);
    // 후원: 모집 시작·추가 모집·마감, 리롤(자동 타이머 중 일시정지·확정 / 일시정지 중 재개·확정 / 기다림 리롤 돌리기·확정)
    const dn = wheelState?.donation;
    if (dn?.on) {
      const recruiting = (dn.recruitUntil || 0) > Date.now();
      const recruit = [button("wheelRecruitStart", recruiting ? "추가 모집" : dn.recruitUntil ? "후원 추가 모집 시작" : "후원 모집 시작", { tone: recruiting ? "" : "accent", disabled: Boolean(dn.blocked) })];
      if (recruiting) recruit.push(button("wheelRecruitStop", "모집 마감"));
      group("is-act", "후원 모집", recruit);
    }
    if (dn?.pending) {
      const labels = {
        wheelRerollNext: [`리롤 돌리기(${dn.pending})`, { tone: "accent", disabled: spinning || active.length < 2 }],
        wheelRerollPause: ["일시정지", {}],
        wheelRerollResume: ["재개", { tone: "accent" }],
        wheelRerollConfirm: ["확정", {}],
      };
      group("is-act", "후원 리롤", rerollButtons(dn).map((action) => button(action, labels[action][0], labels[action][1])));
    }
  }

  // ── 타이머 ─────────────────────────────────────────────────────────────
  // 진행 상태(state.timer)는 치지직 탭이 정하고, 보기 설정(state.timerLook = cheeseChatTimer)은 리모컨이 저장한다.
  // 글자는 매 프레임(가려진 창은 0.25초 타이머로) 시각으로 계산해 바뀐 칸만 고친다. render() 는 틀만 만든다.
  // 글자가 카드 밖으로 나가거나 줄이 바뀌지 않게: 줄바꿈 없이 두고, 숫자 모양(0:00 · 0:00:00.00 …)이나 칸 너비가
  // 바뀔 때만 칸에 맞게 글자 크기를 줄인다(숫자는 같은 너비라 모양이 같으면 너비도 같다).
  const TIMER_KEY = "cheeseChatTimer";
  const TIMER_MODE_NAMES = { down: "타이머", up: "스톱워치", clock: "지금 시각" };
  // 시간 고르기 칩(초): 타이머 = 정할 시간, 스톱워치 = 시작 시간
  const TIMER_PRESETS = { down: [60, 180, 300, 600, 1800, 3600], up: [0, 60, 300, 600, 1800, 3600] };
  // Coloris 견본: 흰·검정·치즈 노랑·치지직 민트와 OBS 남은 시간 색들
  const TIMER_SWATCHES = ["#ffffff", "#141517", "#ffd43b", "#00ffa3", "#69db7c", "#74c0fc", "#b197fc", "#f783ac", "#ffa94d", "#ff6b6b"];
  let timerLookReady = false; // 저장값을 읽은 뒤에만 치지직 탭에 기억해 둔 시간을 넣는다
  let timerAdopted = false;
  let timerClock = null;
  let timerFrame = 0;
  let timerPaintAt = 0;
  let timerActionsKey = "";
  let timerPresetKey = "";
  let timerLapsKey = "";
  let timerColorisTheme = "";
  const timerStages = new WeakMap(); // 무대 → { key, refs }

  function timerLook() {
    return state.timerLook || TIMER.normalizeSettings(null);
  }

  function timerActive() {
    return Boolean(TIMER) && (VIEW === "obs" ? OBS_KIND === "timer" : state.tab === "timer");
  }

  function saveTimerLook(patch) {
    state.timerLook = TIMER.normalizeSettings({ ...timerLook(), ...patch });
    void chrome.storage.local.set({ [TIMER_KEY]: state.timerLook }).catch(() => timerStatus("설정을 저장하지 못했습니다. 저장 공간을 확인해 주세요."));
    render();
  }

  function timerStatus(text) {
    const node = $("ckStatus");
    if (node) setText(node, text || "");
  }

  async function timerCommand(cmd, extra = {}) {
    const response = await send({ type: "chatPoll:cmd", cmd, ...extra });
    if (!response) timerStatus("치지직 탭에 연결하지 못했습니다.");
    else {
      timerStatus(response.ok === false ? response.error || "타이머 명령을 실행하지 못했습니다." : "");
      accept(response);
    }
    render();
  }

  // 치지직 탭에서 아직 아무도 정하지 않았으면 기억해 둔 방식·시간·끝 동작을 한 번 넣는다.
  function timerAdoptSaved() {
    if (!TIMER || timerAdopted || !timerLookReady || !state.allowed || !state.timer?.fresh) return;
    timerAdopted = true;
    const look = timerLook();
    void timerCommand("timerSetup", { setup: { mode: look.mode, total: look.downSec * 1000, start: look.upSec * 1000, end: look.end } });
  }

  // 그릴 상태: 치지직 탭 상태가 없으면(연결 전·미리보기) 기억해 둔 방식·시간으로 멈춰 있는 타이머.
  function timerShown() {
    if (state.timer) return state.timer;
    const look = timerLook();
    return TIMER.normalizeTimer({ mode: look.mode, total: look.downSec * 1000, start: look.upSec * 1000, end: look.end });
  }

  function timerSecondsLabel(seconds) {
    if (!seconds) return "0부터";
    if (seconds % 3600 === 0) return `${seconds / 3600}시간`;
    if (seconds % 60 === 0) return `${seconds / 60}분`;
    return `${seconds}초`;
  }

  // ── 디지털 시계 글자(7-세그먼트): 글꼴 파일 없이 SVG 로 그린다 ───────────────
  // 숫자 한 자 = 가로 60 · 세로 100 칸, 막대 7개(a 위 · b 오른쪽 위 · c 오른쪽 아래 · d 아래 · e 왼쪽 아래 · f 왼쪽 위 · g 가운데).
  // 켜진 막대는 CSS 가 숫자(data-d)로 정한다(chatPollPage.css .ck-g-d).
  // 막대 끝을 모서리에서 45°로 맞물린다(가운데는 화살촉). 빈틈은 막대 사이 가는 금만 남겨 굵고 또렷하게 보인다.
  // ⚠ 예전에는 막대마다 끝이 뾰족한 육각형이라 네 모서리에 빈 삼각형이 생겨 글자가 가늘고 흐려 보였다.
  // 꼭짓점은 SEG_ROUND 만큼 둥글리고 막대 사이 금도 조금 넓혀 전체가 둥근 LCD 글자처럼 보이게 한다
  // (⚠ 각진 끝은 날카로워 보였다. 금이 1.4 일 때는 둥글린 막대끼리 붙어 보였다).
  const SEG_T = 13; // 막대 두께
  const SEG_GAP = 2.2; // 막대 사이 금(45° 방향으로 이만큼씩 물린다)
  const SEG_ROUND = 3.5; // 꼭짓점 둥글림(꼭짓점에서 양쪽 변으로 이만큼 물러나 곡선으로 잇는다)
  // 볼록 다각형 꼭짓점을 둥글린 path. 짧은 변에서는 변 길이의 32%까지만 물러난다
  // (⚠ 45%면 막대 끝 45° 빗변이 다 깎여 가운데 막대가 타원처럼 보였다).
  function roundedPath(list, r = SEG_ROUND) {
    const n = list.length;
    const num = (v) => +v.toFixed(2);
    const toward = ([x1, y1], [x2, y2]) => {
      const len = Math.hypot(x2 - x1, y2 - y1);
      const k = Math.min(r, len * 0.32) / len;
      return [x1 + (x2 - x1) * k, y1 + (y2 - y1) * k];
    };
    const parts = list.map((v, i) => {
      const a = toward(v, list[(i + n - 1) % n]);
      const b = toward(v, list[(i + 1) % n]);
      return `${i ? "L" : "M"}${num(a[0])},${num(a[1])}Q${num(v[0])},${num(v[1])} ${num(b[0])},${num(b[1])}`;
    });
    return `${parts.join("")}Z`;
  }
  const SEG_DIGIT = (() => {
    const [L, R, TOP, BOT, MID, T, h, g] = [2, 58, 2, 98, 50, SEG_T, SEG_T / 2, SEG_GAP];
    // 왼쪽 세로 막대(f·e)를 좌우로 뒤집으면 오른쪽(b·c), 위아래로 뒤집으면 아래(e·c)
    const upperLeft = [[L, TOP + g], [L + T, TOP + T + g], [L + T, MID - h - g], [L + h, MID - g], [L, MID - h - g]];
    const flipX = (list) => list.map(([x, y]) => [60 - x, y]);
    const flipY = (list) => list.map(([x, y]) => [x, 100 - y]);
    const top = [[L + g, TOP], [R - g, TOP], [R - T - g, TOP + T], [L + T + g, TOP + T]];
    const mid = [[L + h + 2 * g, MID], [L + T + 2 * g, MID - h], [R - T - 2 * g, MID - h], [R - h - 2 * g, MID], [R - T - 2 * g, MID + h], [L + T + 2 * g, MID + h]];
    return [
      ["a", top], ["b", flipX(upperLeft)], ["c", flipY(flipX(upperLeft))], ["d", flipY(top)],
      ["e", flipY(upperLeft)], ["f", upperLeft], ["g", mid],
    ].map(([name, list]) => `<path class="s-${name}" d="${roundedPath(list)}"/>`).join("");
  })();
  // +·− 기호용 막대(끝이 뾰족한 육각형, 꼭짓점은 숫자와 같이 둥글린다)
  function segH(y, x1, x2) {
    const h = SEG_T / 2;
    return roundedPath([[x1, y], [x1 + h, y - h], [x2 - h, y - h], [x2, y], [x2 - h, y + h], [x1 + h, y + h]]);
  }
  function segV(x, y1, y2) {
    const h = SEG_T / 2;
    return roundedPath([[x, y1], [x + h, y1 + h], [x + h, y2 - h], [x, y2], [x - h, y2 - h], [x - h, y1 + h]]);
  }
  const SEG_GLYPHS = {
    ":": `<svg class="ck-g ck-g-colon" viewBox="0 0 20 100" aria-hidden="true"><rect x="3.5" y="27" width="13" height="13" rx="3"/><rect x="3.5" y="60" width="13" height="13" rx="3"/></svg>`,
    ".": `<svg class="ck-g ck-g-dot" viewBox="0 0 16 100" aria-hidden="true"><rect x="1.5" y="85" width="13" height="13" rx="3"/></svg>`,
    "+": `<svg class="ck-g ck-g-sign" viewBox="0 0 50 100" aria-hidden="true"><path d="${segH(50, 4, 46)}"/><path d="${segV(25, 29, 71)}"/></svg>`,
    "-": `<svg class="ck-g ck-g-sign" viewBox="0 0 50 100" aria-hidden="true"><path d="${segH(50, 4, 46)}"/></svg>`,
  };

  // 글자 칸 하나에 text 를 디지털 글자로. 모양(숫자 자리)이 같으면 숫자 칸의 data-d 만 바꾼다.
  function setDigital(node, text) {
    if (node.dataset.text === text) return;
    const pattern = text.replace(/\d/g, "0");
    if (node.dataset.pattern !== pattern) {
      node.innerHTML = [...text].map((ch) => /\d/.test(ch)
        ? `<svg class="ck-g ck-g-d" viewBox="0 0 60 100" data-d="${ch}" aria-hidden="true">${SEG_DIGIT}</svg>`
        : SEG_GLYPHS[ch] || `<span class="ck-g-text">${ch === " " ? "&nbsp;" : ch.replace(/[<>&]/g, "")}</span>`).join("");
      node.dataset.pattern = pattern;
    } else {
      const glyphs = node.children;
      for (let i = 0; i < text.length; i += 1) if (/\d/.test(text[i]) && glyphs[i].dataset.d !== text[i]) glyphs[i].dataset.d = text[i];
    }
    node.dataset.text = text;
    node.setAttribute("aria-label", text);
  }

  function setTimerText(node, text, digital) {
    if (!node) return;
    if (digital) setDigital(node, text);
    else if (node.textContent !== text) node.textContent = text;
  }

  // ── OBS 카드(OBS 창과 리모컨 미리보기가 같은 것을 그린다) ─────────────────────
  // 틀: 제목 · (링) · 숫자 칸 · 날짜 줄 · (진행 막대) · 구간 기록. 모양·글꼴·색·제목·방식이 바뀔 때만 다시 만든다.
  function buildTimerStage(stage, bg) {
    const look = timerLook();
    const mode = timerShown().mode;
    const shape = timerShape(look, mode);
    const key = JSON.stringify([shape, look.font, look.fontFamily, look.titleFont, look.titleFamily, look.neon, look.ambient, look.breathe, look.glowLevel, look.title, look.titleSize, look.titleAlign, look.titleColor, look.runner, look.color, look.cardColor, mode, bg]);
    const cached = timerStages.get(stage);
    if (cached?.key === key) return cached.refs;
    stage.dataset.shape = shape;
    stage.dataset.titleSize = look.titleSize;
    stage.dataset.titleAlign = look.titleAlign;
    stage.toggleAttribute("data-custom-title", Boolean(look.titleColor));
    stage.style.setProperty("--ck-title-custom", look.titleColor || "transparent");
    stage.dataset.font = look.font;
    // 이 컴퓨터 글꼴(숫자·제목 따로): 없는 글꼴이면 뒤의 기본 글꼴로 그린다.
    stage.style.setProperty("--ck-num-family", look.font === "system" ? timerFontStack(look.fontFamily) : "inherit");
    stage.dataset.titleFont = look.titleFont;
    stage.style.setProperty("--ck-title-family", look.titleFont === "system" ? timerFontStack(look.titleFamily) : "inherit");
    stage.dataset.mode = mode;
    stage.dataset.bg = bg;
    // 숫자 효과(네온·앰비언트·숨쉬기·세기). 크로마키(카드 없음)에서는 CSS 가 네온만 약하게 남긴다.
    stage.toggleAttribute("data-neon", look.neon);
    stage.toggleAttribute("data-ambient", look.ambient);
    stage.toggleAttribute("data-breathe", look.ambient && look.breathe);
    stage.dataset.glow = look.glowLevel;
    stage.toggleAttribute("data-custom-color", Boolean(look.color));
    stage.toggleAttribute("data-custom-card", Boolean(look.cardColor));
    stage.style.setProperty("--ck-custom", look.color || "transparent");
    stage.style.setProperty("--ck-card-custom", look.cardColor || "transparent");
    // 카드 색을 고르면 제목·날짜·남은 시간 색은 OBS 배경이 아니라 그 카드 밝기에 맞춘다(어두운 카드 = 밝은 글자).
    if (look.cardColor) stage.dataset.cardTone = hexIsDark(look.cardColor) ? "dark" : "light";
    else delete stage.dataset.cardTone;
    const card = el("div", "ck-card");
    const title = look.title ? el("p", "ck-title", look.title) : null;
    if (title) card.append(title);
    const box = el("div", "ck-num-box");
    const num = el("div", "ck-num");
    const ampm = el("span", "ck-ampm");
    const main = el("span", "ck-main");
    const cs = el("span", "ck-cs");
    num.append(ampm, main, cs);
    box.append(num);
    let fg = null;
    let ring = null;
    if (shape === "ring") {
      ring = el("div", "ck-ring");
      ring.innerHTML = '<svg viewBox="0 0 100 100" aria-hidden="true"><circle class="ck-ring-bg" cx="50" cy="50" r="45" pathLength="100"/><circle class="ck-ring-fg" cx="50" cy="50" r="45" pathLength="100" stroke-dasharray="100" stroke-dashoffset="0"/></svg>';
      ring.append(box);
      card.append(ring);
      fg = ring.querySelector(".ck-ring-fg");
    } else card.append(box);
    const sub = el("p", "ck-sub");
    card.append(sub);
    let bar = null;
    let fill = null;
    let runner = null;
    if (shape === "bar") {
      bar = el("div", "cp-obs-progress ck-progress");
      bar.setAttribute("aria-hidden", "true");
      fill = el("div", "cp-obs-progress-fill");
      runner = el("span", "cp-obs-runner");
      if (look.runner !== "off") runner.innerHTML = runnerSvg(look.runner); // 위에서 만든 고정 그림만
      fill.append(runner);
      bar.append(fill);
      card.append(bar);
    }
    const laps = el("ol", "ck-obs-laps");
    laps.hidden = true; // 구간 기록이 생길 때만(빈 목록 여백이 카드 높이에 들어가지 않게)
    card.append(laps);
    stage.replaceChildren(card);
    const refs = { card, title, ring, box, num, ampm, main, cs, sub, fg, bar, fill, runner, laps, fitKey: "", lapsKey: "", shown: {} };
    placeTimerFontBoxes(refs, look);
    timerStages.set(stage, { key, refs });
    // 칸 너비가 바뀌면(창 크기·내용 크기) 글자 크기를 다시 맞춘다.
    // OBS 창은 설계 너비로 그려 칸 너비가 바뀌지 않는다(창 크기는 fitKey 가 본다) → 리모컨 미리보기에서만.
    const observer = new ResizeObserver(() => {
      if (VIEW === "obs") return;
      refs.fitKey = "";
      paintTimerStage(stage, refs, timerViewNow());
    });
    observer.observe(box);
    refs.observer = observer;
    cached?.refs.observer?.disconnect();
    // 고른 글꼴을 처음 쓸 때는 글꼴을 읽어 온 뒤에야 글자 폭이 정해진다 → 읽은 뒤 크기를 다시 맞춘다.
    const families = [look.font === "system" && look.fontFamily, look.titleFont === "system" && look.titleFamily].filter(Boolean);
    if (families.length && document.fonts?.load) {
      void Promise.all(families.map((family) => document.fonts.load(`800 48px "${family}"`).catch(() => null))).then(() => {
        if (timerStages.get(stage)?.refs !== refs) return;
        placeTimerFontBoxes(refs, look);
        refs.fitKey = "";
        paintTimerStage(stage, refs, timerViewNow());
      });
    }
    return refs;
  }

  // ── 글꼴 고르기(숫자·제목 공용 펼침 목록) ─────────────────────────────────
  // 목록: Chrome 은 이 컴퓨터 글꼴 전체(queryLocalFonts, 처음 한 번 권한을 묻는다).
  // 그 기능이 없거나(Firefox) 권한을 거절하면 흔한 글꼴 가운데 이 컴퓨터에 있는 것만(글자 폭을 재어 판정).
  // 목록에 없는 글꼴은 찾기 칸에 이름을 적어 쓴다.
  const TIMER_FONT_GUESS = [
    "Pretendard", "Pretendard Variable", "Apple SD Gothic Neo", "AppleGothic", "AppleMyungjo", "Malgun Gothic", "맑은 고딕",
    "Gulim", "굴림", "Dotum", "돋움", "Batang", "바탕", "Gungsuh", "궁서", "NanumGothic", "나눔고딕", "NanumMyeongjo", "나눔명조",
    "NanumSquare", "NanumSquareRound", "NanumBarunGothic", "NanumGothicCoding", "Noto Sans KR", "Noto Serif KR",
    "Spoqa Han Sans Neo", "IBM Plex Sans KR", "SUIT", "Gmarket Sans", "GmarketSans", "Black Han Sans", "Do Hyeon", "Jua",
    "Arial", "Arial Black", "Helvetica", "Helvetica Neue", "Verdana", "Tahoma", "Trebuchet MS", "Segoe UI", "Bahnschrift",
    "Impact", "Georgia", "Times New Roman", "Courier New", "Consolas", "Lucida Console", "Menlo", "Monaco", "SF Mono",
    "Andale Mono", "Futura", "Avenir Next", "Avenir", "Gill Sans", "Optima", "DIN Alternate", "DIN Condensed",
    "Century Gothic", "Franklin Gothic Medium", "Rockwell", "Copperplate", "American Typewriter", "Chalkboard SE",
    "Comic Sans MS", "Roboto", "Roboto Mono", "Inter", "Montserrat", "Oswald", "JetBrains Mono", "Fira Code",
  ];
  const timerFonts = { list: null, source: "", loading: null, target: "", active: -1 };

  function timerFontInstalled(family) {
    const ctx = (timerFontInstalled.ctx ||= document.createElement("canvas").getContext("2d"));
    if (!ctx) return true;
    const text = "가나다라 mmmwwwlli 0123456789";
    return ["monospace", "serif", "sans-serif"].some((base) => {
      ctx.font = `72px ${base}`;
      const plain = ctx.measureText(text).width;
      ctx.font = `72px "${family}", ${base}`;
      return ctx.measureText(text).width !== plain;
    });
  }

  // ⚠ queryLocalFonts 는 누른 순간(사용자 동작)에 불러야 권한을 물을 수 있다 → 클릭 처리 안에서 바로 부른다.
  function loadTimerFonts() {
    if (timerFonts.list) return Promise.resolve();
    if (timerFonts.loading) return timerFonts.loading;
    const guess = (source) => {
      timerFonts.list = [...new Set(TIMER_FONT_GUESS.filter(timerFontInstalled))].sort((a, b) => a.localeCompare(b, "ko"));
      timerFonts.source = source;
    };
    if (typeof window.queryLocalFonts !== "function") {
      guess("unsupported");
      return Promise.resolve();
    }
    timerFonts.loading = window.queryLocalFonts().then((fonts) => {
      const families = [...new Set(fonts.map((font) => font.family).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ko"));
      if (families.length) {
        timerFonts.list = families;
        timerFonts.source = "local";
      } else guess("denied");
    }, () => guess("denied")).finally(() => {
      timerFonts.loading = null;
    });
    return timerFonts.loading;
  }

  function toggleTimerFontPop(button) {
    const pop = $("ckFontPop");
    const target = button.dataset.fontPick;
    if (!pop.hidden && timerFonts.target === target) {
      closeTimerFontPop();
      return;
    }
    closeTimerFontPop();
    timerFonts.target = target;
    button.setAttribute("aria-expanded", "true");
    pop.hidden = false;
    pop.dataset.target = target;
    $("ckFontSearch").value = "";
    timerFonts.active = -1;
    placeTimerFontPop(button);
    renderTimerFontList();
    $("ckFontSearch").focus({ preventScroll: true });
    void loadTimerFonts().then(() => {
      if (!pop.hidden) renderTimerFontList();
    });
  }

  function closeTimerFontPop() {
    const pop = $("ckFontPop");
    if (!pop || pop.hidden) return;
    pop.hidden = true;
    for (const button of document.querySelectorAll("[data-font-pick]")) button.setAttribute("aria-expanded", "false");
    timerFonts.target = "";
  }

  // 단추 아래(아래가 모자라면 위)에, 창 안으로. 섹션 기준 absolute.
  function placeTimerFontPop(button) {
    const pop = $("ckFontPop");
    const host = pop.offsetParent || pop.parentElement;
    const hostRect = host.getBoundingClientRect();
    const r = button.getBoundingClientRect();
    pop.style.left = "0px";
    pop.style.top = "0px";
    const width = pop.offsetWidth;
    const height = pop.offsetHeight;
    // ⚠ innerWidth 는 세로 스크롤바까지 넣은 폭이라 오른쪽 끝 목록이 스크롤바만큼 넘쳐 가로 스크롤이 생겼다 → clientWidth
    const viewW = document.documentElement.clientWidth || window.innerWidth;
    const viewH = document.documentElement.clientHeight || window.innerHeight;
    const left = Math.max(8, Math.min(r.left, viewW - width - 8));
    let top = r.bottom + 4;
    if (top + height > viewH - 8 && r.top - 4 - height > 8) top = r.top - 4 - height;
    pop.style.left = `${Math.round(left - hostRect.left)}px`;
    pop.style.top = `${Math.round(top - hostRect.top)}px`;
  }

  function timerFontChosen() {
    const look = timerLook();
    return timerFonts.target === "title" ? look.titleFamily : look.fontFamily;
  }

  function renderTimerFontList() {
    const list = $("ckFontList");
    const query = TIMER.fontFamilyName($("ckFontSearch").value);
    const lower = query.toLowerCase();
    const all = timerFonts.list || [];
    const chosen = timerFontChosen();
    let names = lower ? all.filter((name) => name.toLowerCase().includes(lower)) : all.slice();
    // 고른 글꼴은 맨 위에(목록에 없어도 — 직접 적은 글꼴)
    if (chosen && !lower) names = [chosen, ...names.filter((name) => name !== chosen)];
    const exact = lower && all.some((name) => name.toLowerCase() === lower);
    const items = [];
    if (query && !exact) items.push({ family: query, typed: true });
    for (const name of names.slice(0, 400)) items.push({ family: name });
    const sample = timerFonts.target === "title" ? "제목 Aa" : "12:34";
    list.replaceChildren(...items.map((item, index) => {
      const node = el("li", "ck-font-item");
      node.setAttribute("role", "option");
      node.id = `ckFontItem${index}`;
      node.dataset.family = item.family;
      node.setAttribute("aria-selected", String(item.family === chosen));
      const preview = el("span", "ck-font-sample", sample);
      preview.style.fontFamily = timerFontStack(item.family);
      const label = el("span", "ck-font-label", item.typed ? `'${item.family}' 쓰기` : item.family);
      node.append(preview, label);
      if (item.typed && !timerFontInstalled(item.family)) node.append(el("small", "ck-font-missing", "이 컴퓨터에 없음"));
      return node;
    }));
    timerFonts.active = Math.min(timerFonts.active, items.length - 1);
    markTimerFontActive();
    let note = "";
    if (timerFonts.loading) note = "이 컴퓨터 글꼴을 불러오는 중…";
    else if (timerFonts.source === "local") note = names.length ? `이 컴퓨터 글꼴 ${all.length}개` : "맞는 글꼴이 없습니다. 이름을 그대로 적어 쓸 수 있습니다.";
    else if (timerFonts.source === "denied") note = "글꼴 권한을 허락하지 않아 흔한 글꼴만 보입니다. 다른 글꼴은 이름을 적어 쓰세요.";
    else if (timerFonts.source === "unsupported") note = "이 브라우저는 글꼴 목록을 주지 않아 흔한 글꼴만 보입니다. 다른 글꼴은 이름을 적어 쓰세요.";
    setText($("ckFontNote"), note);
  }

  function markTimerFontActive() {
    const items = $("ckFontList").children;
    for (let i = 0; i < items.length; i += 1) items[i].classList.toggle("is-active", i === timerFonts.active);
    const active = items[timerFonts.active];
    if (active) {
      active.scrollIntoView({ block: "nearest" });
      $("ckFontSearch").setAttribute("aria-activedescendant", active.id);
    } else $("ckFontSearch").removeAttribute("aria-activedescendant");
  }

  function chooseTimerFont(family) {
    const name = TIMER.fontFamilyName(family);
    if (!name) return;
    const target = timerFonts.target;
    closeTimerFontPop();
    saveTimerLook(target === "title" ? { titleFont: "system", titleFamily: name } : { font: "system", fontFamily: name });
    document.querySelector(`[data-font-pick="${target}"]`)?.focus({ preventScroll: true });
  }

  function bindTimerFontPop() {
    const pop = $("ckFontPop");
    if (!pop) return;
    $("ckFontSearch").addEventListener("input", () => {
      timerFonts.active = $("ckFontSearch").value.trim() ? 0 : -1;
      renderTimerFontList();
    });
    $("ckFontSearch").addEventListener("keydown", (event) => {
      const count = $("ckFontList").children.length;
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        if (!count) return;
        const step = event.key === "ArrowDown" ? 1 : -1;
        timerFonts.active = timerFonts.active < 0 ? (step > 0 ? 0 : count - 1) : Math.max(0, Math.min(count - 1, timerFonts.active + step));
        markTimerFontActive();
      } else if (event.key === "Enter") {
        event.preventDefault();
        const active = $("ckFontList").children[timerFonts.active];
        const typed = TIMER.fontFamilyName($("ckFontSearch").value);
        if (active) chooseTimerFont(active.dataset.family);
        else if (typed) chooseTimerFont(typed);
      } else if (event.key === "Escape") {
        event.preventDefault();
        const target = timerFonts.target;
        closeTimerFontPop();
        document.querySelector(`[data-font-pick="${target}"]`)?.focus({ preventScroll: true });
      }
    });
    $("ckFontList").addEventListener("click", (event) => {
      const item = event.target.closest(".ck-font-item");
      if (item) chooseTimerFont(item.dataset.family);
    });
    // 바깥을 누르거나 창 크기가 바뀌면 닫는다(단추 클릭은 단추 처리에서 여닫는다)
    document.addEventListener("pointerdown", (event) => {
      if (pop.hidden || pop.contains(event.target) || event.target.closest?.("[data-font-pick]")) return;
      closeTimerFontPop();
    });
    window.addEventListener("resize", closeTimerFontPop);
  }

  // 이 컴퓨터 글꼴은 글꼴마다 위·아래 여백(글꼴 줄 높이)이 크게 달라, 같은 줄 높이면 글자가 칸 위·아래로 밀려 잘렸다
  // (실측 100px 기준 위·아래 여백: Arial 91·21, Noto Nastaliq Urdu 190·60 → 기준선이 숫자 칸(108) 아래로 내려가 숫자 아래가 잘림).
  // 실제 글자 높이(canvas)를 재어 글자가 들어갈 줄 높이를 정하고, 글자 가운데가 줄 가운데에 오게 옮긴다.
  function timerFontBox(family, text, minLine, pad) {
    const ctx = (timerFontBox.ctx ||= document.createElement("canvas").getContext("2d"));
    if (!ctx) return null;
    ctx.font = `800 100px ${timerFontStack(family)}`;
    const m = ctx.measureText(text || "0");
    const [a, d, A, D] = [m.actualBoundingBoxAscent, m.actualBoundingBoxDescent, m.fontBoundingBoxAscent, m.fontBoundingBoxDescent].map((value) => value / 100);
    if (![a, d, A, D].every(Number.isFinite) || A + D <= 0) return null;
    const line = Math.max(minLine, a + d + pad);
    const base = (line - (A + D)) / 2 + A; // 줄 위에서 기준선까지
    const shift = line / 2 - (base + (d - a) / 2);
    return { line: Number(line.toFixed(3)), shift: Number(shift.toFixed(3)) };
  }

  function placeTimerFontBoxes(refs, look) {
    const place = (node, box) => {
      if (!node) return;
      node.style.lineHeight = box ? String(box.line) : "";
      node.style.position = box ? "relative" : "";
      node.style.top = box ? `${box.shift}em` : "";
    };
    place(refs.num, look.font === "system" ? timerFontBox(look.fontFamily, "0123456789:", 1.08, 0.08) : null);
    place(refs.title, look.titleFont === "system" && look.title ? timerFontBox(look.titleFamily, look.title, 1.25, 0.12) : null);
  }

  function timerFontStack(family) {
    return `"${TIMER.fontFamilyName(family)}", "Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif`;
  }

  // 막대는 거꾸로 세기에서만 뜻이 있다(스톱워치·시각은 끝이 없다) → 그때는 큰 숫자로 그린다.
  function timerShape(look, mode) {
    return look.shape === "bar" && mode !== "down" ? "number" : look.shape;
  }

  function hexIsDark(hex) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.55;
  }

  function timerViewNow() {
    return TIMER.view(timerShown(), timerLook(), Date.now());
  }

  // 숫자 줄이 칸보다 넓으면 글자 크기를 줄인다(CSS 기본 크기에서 시작). 줄이 바뀌거나 카드 밖으로 나가지 않는다.
  function fitTimerNum(refs) {
    const { box, num } = refs;
    num.style.fontSize = "";
    const avail = box.clientWidth;
    const need = num.scrollWidth;
    if (!avail || !need || need <= avail) return;
    const base = parseFloat(getComputedStyle(num).fontSize) || 16;
    num.style.fontSize = `${Math.max(8, (base * avail * 0.97) / need).toFixed(2)}px`;
  }

  // OBS 창: 카드를 리모컨 미리보기와 같은 비율로 그린 뒤(너비 TIMER_OBS_DESIGN_W) 창 너비·높이 둘 다에 맞춰 통째로
  // 키우고 줄인다(zoom). 'OBS 내용 크기'가 100% 보다 작으면 그만큼 작게 둔다.
  // ⚠ 예전에는 ① 숫자만 너비로 줄고 늘지 않아 창을 키워도 카드가 옆으로만 늘었고, ② 그 뒤 남는 높이만 숫자가 채우게 했더니
  //   처음 연 낮은 창에서 제목·날짜는 크고 숫자는 작았다(미리보기와 비율이 달랐다).
  const TIMER_OBS_DESIGN_W = 480;
  function fitObsTimerStage(stage) {
    const r = stage.getBoundingClientRect(); // zoom 을 비운 뒤(배율 1) 잰 크기
    if (!r.width || !r.height) return;
    const availW = window.innerWidth - 32;
    const availH = obsViewHeight() - r.top - 16; // 아래 여백(.cp-obs padding 16px)까지 창 안
    const fit = Math.min(availW / r.width, availH / r.height) * Math.min(1, state.obsScale / 100);
    stage.style.zoom = String(Math.max(0.3, Math.floor(fit * 1000) / 1000));
  }

  // OBS 창 높이: 카드가 창 너비를 다 쓰는 배율일 때 높이가 모자라면 창을 늘린다(줄이지는 않는다).
  // 처음 열 때와 모양을 바꿀 때만. ⚠ 연 크기(600x380) 그대로면 정사각형에 가까운 링 카드는 높이에 막혀 작게 보였다.
  let obsTimerShapeSized = "";
  async function fitObsTimerWindow() {
    const stage = $("cpObsCard")?.querySelector(":scope > .ck-stage");
    if (!stage || VIEW !== "obs") return;
    obsTimerShapeSized = timerShape(timerLook(), timerShown().mode);
    const refs = timerStages.get(stage)?.refs;
    try {
      const win = await chrome.windows.getCurrent();
      if (!win || win.type !== "popup" || win.state !== "normal") return;
      stage.style.width = `${TIMER_OBS_DESIGN_W}px`;
      stage.style.zoom = "";
      const r = stage.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const zoom = ((window.innerWidth - 32) / r.width) * Math.min(1, state.obsScale / 100);
      const need = Math.ceil(r.top + r.height * zoom + 16 + obsControlsHeight());
      const frame = Math.max(0, window.outerHeight - window.innerHeight);
      const height = Math.min(Math.round(screen.availHeight * 0.9), need + frame);
      if (height > window.outerHeight + 4) await chrome.windows.update(win.id, keepOnScreen(win, { height }));
    } catch {
    } finally {
      if (refs) refs.fitKey = "";
      paintTimerNow();
    }
  }

  function paintTimerStage(stage, refs, v) {
    const look = timerLook();
    const t = timerShown();
    const digital = look.font === "digital";
    const s = refs.shown;
    if (s.tone !== v.tone) stage.dataset.tone = s.tone = v.tone;
    const blink = v.ended && look.blink && t.mode === "down";
    if (s.blink !== blink) stage.classList.toggle("is-blink", (s.blink = blink));
    setTimerText(refs.ampm, v.ampm, false);
    setTimerText(refs.main, `${v.sign}${v.main}`, digital);
    setTimerText(refs.cs, v.cs, digital);
    if (s.sub !== v.sub) {
      refs.sub.textContent = s.sub = v.sub;
      refs.sub.hidden = !v.sub;
    }
    // 링: 거꾸로 세기는 남은 만큼(넘은 시간은 가득 찬 빨강), 스톱워치·시각은 1분에 한 바퀴.
    if (refs.fg) {
      const offset = t.mode === "down" ? (v.over ? 0 : 100 - v.ratio * 100) : 100 - v.ratio * 100;
      const text = offset.toFixed(2);
      if (s.ring !== text) refs.fg.setAttribute("stroke-dashoffset", (s.ring = text));
    }
    // 막대: 투표 OBS 막대처럼 지난 만큼 차오른다(거꾸로 세기에서만, 끝나면 가득·동물은 멈춰 숨김).
    if (refs.bar) {
      const show = t.mode === "down";
      if (s.barShow !== show) refs.bar.hidden = !(s.barShow = show);
      const width = `${((v.ended ? 1 : 1 - v.ratio) * 100).toFixed(2)}%`;
      if (s.width !== width) refs.fill.style.width = s.width = width;
      const runnerHidden = look.runner === "off" || v.ended || !t.running;
      if (s.runnerHidden !== runnerHidden) refs.runner.hidden = s.runnerHidden = runnerHidden;
    }
    // 구간 기록(스톱워치): 최근 3개
    const lapsKey = t.mode === "up" ? `${t.id}:${t.laps.length}:${look.centis}` : "";
    if (refs.lapsKey !== lapsKey) {
      refs.lapsKey = lapsKey;
      const recent = t.mode === "up" ? t.laps.slice(-3).reverse() : [];
      refs.laps.replaceChildren(...recent.map((lap) => {
        const li = el("li");
        const f = TIMER.formatDuration(lap.split, look.centis);
        li.append(el("span", "", `구간 ${lap.n}`), el("b", "", `${f.main}${f.cs}`));
        return li;
      }));
      refs.laps.hidden = !recent.length;
    }
    // OBS 창은 창 크기·조작 줄·카드 안 다른 줄(날짜·구간 기록·막대)이 바뀌어도 다시 맞춘다.
    // OBS 창은 설계 너비로 그리므로 칸 너비 대신 창 크기·조작 줄·내용 크기·카드 안 다른 줄(날짜·구간 기록·막대)로 다시 맞춘다.
    const fitKey = VIEW === "obs"
      ? `${TIMER.shapeKey(v)}|${digital}|${window.innerWidth}x${obsViewHeight()}|${state.obsScale}|${refs.sub.hidden}|${refs.lapsKey}|${s.barShow}`
      : `${TIMER.shapeKey(v)}|${digital}|${refs.box.clientWidth}`;
    if (refs.fitKey !== fitKey) {
      refs.fitKey = fitKey;
      if (VIEW === "obs") {
        stage.style.width = `${TIMER_OBS_DESIGN_W}px`;
        stage.style.zoom = "";
      }
      fitTimerNum(refs);
      if (VIEW === "obs") fitObsTimerStage(stage);
    }
  }

  // ── 리모컨 큰 숫자·상태 글자 ───────────────────────────────────────────────
  function paintTimerRemote(v) {
    const t = timerShown();
    const big = $("ckBig");
    if (!big) return;
    const text = `${v.ampm ? `${v.ampm} ` : ""}${v.sign}${v.main}`;
    if (big.dataset.text !== `${text}${v.cs}`) {
      big.dataset.text = `${text}${v.cs}`;
      big.replaceChildren(document.createTextNode(text), ...(v.cs ? [el("small", "", v.cs)] : []), ...(v.sub ? [el("span", "ck-big-sub", v.sub)] : []));
    }
    big.classList.toggle("is-over", v.tone === "over");
    big.classList.toggle("is-blink", v.ended && timerLook().blink && t.mode === "down");
    big.dataset.tone = v.tone;
    const label = t.mode === "clock" ? "" : v.ended ? (v.over ? "넘은 시간" : "끝남") : t.running ? "세는 중" : TIMER.isIdle(t) ? "준비" : "멈춤";
    setText($("ckState"), label);
    $("ckDot").classList.toggle("is-live", Boolean(t.running && t.mode !== "clock"));
  }

  function paintTimer() {
    timerFrame = 0;
    if (!timerActive()) return;
    timerPaintAt = performance.now();
    const v = timerViewNow();
    const stages = VIEW === "obs" ? [$("cpObsCard")?.querySelector(":scope > .ck-stage")] : [$("ckPreview")?.querySelector(":scope > .ck-stage")];
    for (const stage of stages) {
      const refs = stage && timerStages.get(stage)?.refs;
      if (refs) paintTimerStage(stage, refs, v);
    }
    if (VIEW === "control") paintTimerRemote(v);
    // 세는 동안(링·막대·0.01초가 부드럽게)과 링 모양 시각은 매 프레임 비교해 바뀐 칸만 고친다. 멈춰 있으면 0.25초 타이머가 맡는다.
    const t = timerShown();
    if ((t.running && t.mode !== "clock") || (t.mode === "clock" && timerLook().shape === "ring")) timerFrame = requestAnimationFrame(paintTimer);
  }

  // 지금 바로 한 번 그리고(틀을 새로 만든 직후 빈 칸이 보이지 않게), 세는 중이면 프레임마다 이어 간다.
  function paintTimerNow() {
    cancelAnimationFrame(timerFrame);
    timerFrame = 0;
    paintTimer();
  }
  // 가려진 창은 프레임이 멈춘다(보이는 상태라도 프레임이 오지 않는 때가 있다) → 0.25초 넘게 못 그렸으면 타이머로 그린다.
  // 시간은 시각 기준이라 늦게 그려도 틀리지 않는다.
  setInterval(() => {
    if (timerActive() && performance.now() - timerPaintAt > 240) paintTimerNow();
  }, 250);

  function renderObsTimer(card) {
    if (!TIMER) return;
    card.classList.add("is-timer");
    let stage = card.querySelector(":scope > .ck-stage");
    if (!stage) {
      card.replaceChildren();
      stage = el("div", "ck-stage");
      card.append(stage);
    }
    buildTimerStage(stage, state.obsBg);
    paintTimerNow();
    if (!state.obsSized && state.obsOptsLoaded) {
      state.obsSized = true;
      requestAnimationFrame(sizeObsWindowOnce);
    } else if (state.obsSized && obsTimerShapeSized && obsTimerShapeSized !== timerShape(timerLook(), timerShown().mode)) {
      // 가려진 창은 프레임이 오지 않아(requestAnimationFrame 이 멈춘다) 타이머로 맞춘다.
      setTimeout(() => void fitObsTimerWindow(), 0);
    }
  }

  // ── 리모컨 타이머 탭 ─────────────────────────────────────────────────────
  function timerButton(label, act, extra = {}) {
    const button = el("button", `cp-button${extra.cls ? ` ${extra.cls}` : ""}`, label);
    button.type = "button";
    button.dataset.timerAct = act;
    if (extra.ms) button.dataset.ms = String(extra.ms);
    if (extra.disabled) button.disabled = true;
    return button;
  }

  // 방식 바꾸기 확인: 세는 중이거나 멈춰 둔 진행이 있으면 바꾸는 순간 처음으로 돌아간다(치지직 탭 setup → resetRun).
  let timerModeAsk = ""; // 바꾸려는 방식(확인 기다림)
  function renderTimerModeConfirm(t) {
    if (timerModeAsk && (timerModeAsk === t.mode || TIMER.isIdle(t))) timerModeAsk = "";
    $("ckModeConfirm").hidden = !timerModeAsk;
    if (!timerModeAsk) return;
    const name = TIMER_MODE_NAMES[t.mode];
    const to = { down: "타이머로", up: "스톱워치로", clock: "지금 시각으로" }[timerModeAsk];
    setText($("ckModeConfirmText"), `${t.running ? `진행 중인 ${name}가 멈추고` : `멈춰 둔 ${name}가`} 처음으로 돌아갑니다. ${to} 바꿀까요?`);
  }

  function changeTimerMode(mode) {
    timerModeAsk = "";
    saveTimerLook({ mode });
    void timerCommand("timerSetup", { setup: { mode } });
  }

  // 직접 더하기 칸(시간·분·초) → 초. 비었거나 0 이면 0.
  function timerCustomAddSec() {
    const num = (id) => {
      const n = Math.round(Number(String($(id).value).replace(/[,\s]/g, "")));
      return Number.isFinite(n) && n > 0 ? n : 0;
    };
    return Math.min(TIMER.MAX_MS / 1000, num("ckAddHour") * 3600 + num("ckAddMin") * 60 + num("ckAddSec"));
  }

  function renderTimerControl() {
    if (!TIMER) return;
    const t = timerShown();
    const look = timerLook();
    const usable = Boolean(state.connected && state.allowed && state.timer);
    const idle = TIMER.isIdle(t);
    for (const button of document.querySelectorAll("[data-timer-mode]")) {
      button.setAttribute("aria-pressed", String(button.dataset.timerMode === t.mode));
      button.disabled = !usable;
    }
    setText($("ckHeadTitle"), TIMER_MODE_NAMES[t.mode]);
    // 시간(거꾸로 세기) · 시작 시간(스톱워치): 칩과 시·분·초 조절판. 세는 중에는 잠근다(더하기는 +1분 등으로).
    $("ckTimeRow").hidden = t.mode === "clock";
    if (t.mode !== "clock") {
      setText($("ckTimeLabel"), t.mode === "down" ? "시간" : "시작 시간");
      const seconds = Math.round((t.mode === "down" ? t.total : t.start) / 1000);
      const presetKey = `${t.mode}`;
      if (timerPresetKey !== presetKey) {
        timerPresetKey = presetKey;
        $("ckPresets").replaceChildren(...TIMER_PRESETS[t.mode].map((sec) => {
          const chip = el("button", "", timerSecondsLabel(sec));
          chip.type = "button";
          chip.dataset.timerPreset = String(sec);
          return chip;
        }));
      }
      for (const chip of $("ckPresets").children) {
        chip.setAttribute("aria-pressed", String(Number(chip.dataset.timerPreset) === seconds));
        chip.disabled = !usable || !idle;
      }
      $("ckClock").setAttribute("aria-disabled", String(!usable || !idle));
      setText($("ckClockRange"), t.mode === "down" ? "1초 ~ 9999:59:59" : "0 ~ 9999:59:59");
      if (!timerClock?.isEditing()) timerClock?.render();
    }
    // 지금 시각 표시
    $("ckClockRow").hidden = t.mode !== "clock";
    for (const button of document.querySelectorAll("[data-timer-hour]")) button.setAttribute("aria-pressed", String(button.dataset.timerHour === look.hour));
    for (const button of document.querySelectorAll("[data-timer-toggle]")) button.setAttribute("aria-pressed", String(look[button.dataset.timerToggle] === true));
    $("ckEndRow").hidden = t.mode !== "down";
    for (const button of document.querySelectorAll("[data-timer-end]")) button.setAttribute("aria-pressed", String(button.dataset.timerEnd === t.end));
    $("ckCentisRow").hidden = t.mode === "clock";
    // 단추: 상태가 바뀔 때만 다시 만든다(누르는 도중에 단추가 바뀌지 않게).
    const ended = t.mode === "down" && !t.running && t.base >= t.total;
    const actionsKey = JSON.stringify([t.mode, t.running, idle, ended, usable]);
    if (timerActionsKey !== actionsKey) {
      timerActionsKey = actionsKey;
      const off = !usable;
      const buttons = [];
      if (t.mode === "down") {
        if (t.running) buttons.push(timerButton("멈춤", "pause", { cls: "is-primary", disabled: off }), timerButton("+10초", "add", { ms: 10000, disabled: off }), timerButton("+1분", "add", { ms: 60000, disabled: off }), timerButton("−1분", "add", { ms: -60000, disabled: off }));
        else if (idle) buttons.push(timerButton("시작", "start", { cls: "is-primary", disabled: off }));
        else if (ended) buttons.push(timerButton("다시 시작", "start", { cls: "is-primary", disabled: off }), timerButton("+1분", "add", { ms: 60000, disabled: off }));
        else buttons.push(timerButton("이어서", "start", { cls: "is-primary", disabled: off }), timerButton("+1분", "add", { ms: 60000, disabled: off }), timerButton("−1분", "add", { ms: -60000, disabled: off }));
      } else if (t.mode === "up") {
        if (t.running) buttons.push(timerButton("구간 기록", "lap", { cls: "is-primary", disabled: off }), timerButton("멈춤", "pause", { disabled: off }));
        else buttons.push(timerButton(idle ? "시작" : "이어서", "start", { cls: "is-primary", disabled: off }));
      }
      if (t.mode !== "clock" && !idle) buttons.push(timerButton("초기화", "reset", { cls: "is-danger", disabled: off }));
      if (t.mode === "clock") buttons.push(el("span", "cp-help", "OBS 창에 지금 시각을 보입니다. 시각은 이 컴퓨터 시계를 따릅니다."));
      $("ckActions").replaceChildren(...buttons);
    }
    renderTimerLaps(t);
    renderTimerModeConfirm(t);
    // 직접 더하기·빼기: 세기 시작한 뒤(타이머·스톱워치). 시작 전에는 위 조절판으로 정한다.
    $("ckCustomAdd").hidden = t.mode === "clock" || idle;
    if (!$("ckCustomAdd").hidden) {
      const add = look.addSec;
      const fill = (input, value) => {
        if (document.activeElement !== input && input.value !== value) input.value = value;
      };
      fill($("ckAddHour"), String(Math.floor(add / 3600)));
      fill($("ckAddMin"), String(Math.floor(add / 60) % 60));
      fill($("ckAddSec"), String(add % 60));
      for (const button of $("ckCustomAdd").querySelectorAll("[data-timer-act]")) button.disabled = !usable;
    }
    // OBS 보기
    // 막대는 거꾸로 세기에서만: 스톱워치·시각이면 칩을 끄고 큰 숫자로 그린다(고른 값은 기억해 둔다).
    const shape = timerShape(look, t.mode);
    for (const button of document.querySelectorAll("[data-timer-shape]")) {
      button.setAttribute("aria-pressed", String(button.dataset.timerShape === shape));
      if (button.dataset.timerShape === "bar") button.disabled = t.mode !== "down";
    }
    $("ckShapeNote").hidden = t.mode === "down";
    for (const button of document.querySelectorAll("[data-timer-runner]")) button.setAttribute("aria-pressed", String(button.dataset.timerRunner === look.runner));
    for (const button of document.querySelectorAll("[data-timer-font]")) button.setAttribute("aria-pressed", String(button.dataset.timerFont === look.font));
    for (const button of document.querySelectorAll("[data-timer-title-font]")) button.setAttribute("aria-pressed", String(button.dataset.timerTitleFont === look.titleFont));
    for (const button of document.querySelectorAll("[data-timer-glow-level]")) button.setAttribute("aria-pressed", String(button.dataset.timerGlowLevel === look.glowLevel));
    $("ckBreathe").hidden = !look.ambient;
    $("ckGlowLevelRow").hidden = !look.neon && !look.ambient;
    $("ckGlowNote").hidden = !(look.neon || look.ambient) || state.obsBg !== "chroma" || Boolean(look.cardColor);
    for (const button of document.querySelectorAll("[data-font-pick]")) {
      const family = button.dataset.fontPick === "title" ? look.titleFamily : look.fontFamily;
      setText(button.querySelector(".ck-font-pick-name"), family || "내 글꼴");
      // 긴 이름은 칩에서 말줄임 → 말풍선에 전체 이름
      const what = button.dataset.fontPick === "title" ? "제목" : "숫자";
      button.dataset.help = family ? `이 컴퓨터 글꼴로 ${what}를 그립니다\n고른 글꼴: ${family}` : `이 컴퓨터에 있는 글꼴로 ${what}를 그립니다`;
    }
    for (const button of document.querySelectorAll("[data-timer-title-size]")) button.setAttribute("aria-pressed", String(button.dataset.timerTitleSize === look.titleSize));
    for (const button of document.querySelectorAll("[data-timer-title-align]")) button.setAttribute("aria-pressed", String(button.dataset.timerTitleAlign === look.titleAlign));
    $("ckRunnerRow").hidden = shape !== "bar";
    for (const input of document.querySelectorAll("[data-timer-color]")) {
      const value = look[input.dataset.timerColor] || "";
      if (input.value !== value && document.activeElement !== input) {
        input.value = value;
        input.dispatchEvent(new Event("input", { bubbles: true })); // Coloris 견본 색도 맞춘다(아래 input 처리는 같은 값이면 건너뜀)
      }
    }
    for (const button of document.querySelectorAll("[data-timer-color-reset]")) button.disabled = !look[button.dataset.timerColorReset];
    if (document.activeElement !== $("ckTitleInput") && $("ckTitleInput").value !== look.title) $("ckTitleInput").value = look.title;
    // 미리보기: OBS 창과 같은 카드(배경은 OBS 배경 설정 — 바로 위 칩, OBS 창 오른쪽 위 단추와 같은 값)
    for (const button of document.querySelectorAll(".ck-bg-chips [data-obs-bg]")) button.setAttribute("aria-pressed", String(button.dataset.obsBg === state.obsBgSetting));
    const preview = $("ckPreview");
    preview.dataset.bg = state.obsBg;
    let stage = preview.querySelector(":scope > .ck-stage");
    if (!stage) {
      stage = el("div", "ck-stage");
      preview.replaceChildren(stage);
    }
    buildTimerStage(stage, state.obsBg);
    // 색 고르기 창도 리모컨 테마를 따른다(바뀔 때만)
    const theme = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
    if (timerColorisTheme !== theme) {
      timerColorisTheme = theme;
      try {
        window.Coloris?.set?.({ themeMode: theme });
      } catch {}
    }
    paintTimerNow();
  }

  // 구간 기록(리모컨): 최근부터, 0.01초까지. 가장 빠른·느린 구간은 색으로.
  function renderTimerLaps(t) {
    const show = t.mode === "up";
    $("ckLapSection").hidden = !show;
    if (!show) return;
    $("ckLapClear").disabled = !t.laps.length || !(state.connected && state.allowed && state.timer);
    const key = `${t.id}:${t.laps.length}`;
    if (timerLapsKey === key) return;
    timerLapsKey = key;
    const splits = t.laps.map((lap) => lap.split);
    const many = t.laps.length > 1;
    const best = many ? Math.min(...splits) : -1;
    const worst = many ? Math.max(...splits) : -1;
    $("ckLaps").replaceChildren(...t.laps.slice().reverse().map((lap) => {
      const split = TIMER.formatDuration(lap.split, true);
      const at = TIMER.formatDuration(lap.at, true);
      const li = el("li", lap.split === best ? "is-best" : lap.split === worst ? "is-worst" : "");
      li.append(el("span", "", `구간 ${lap.n}`), el("b", "", `${split.main}${split.cs}`), el("span", "", `${at.main}${at.cs}`));
      return li;
    }));
    $("ckLapsEmpty").hidden = t.laps.length > 0;
  }

  // OBS 조작 줄: [리모컨] [타이머: 시작·멈춤·이어서 · +1분 · 구간 기록 · 초기화]
  function timerObsControls(group, button) {
    group("is-make", "", [button("remote", "리모컨", OBS_REMOTE_BUTTON)]);
    const t = state.timer;
    if (!t || t.mode === "clock") return;
    const off = !state.allowed;
    const idle = TIMER.isIdle(t);
    const ended = t.mode === "down" && !t.running && t.base >= t.total;
    const items = [t.running
      ? button("timerPause", "멈춤", { tone: "accent", disabled: off })
      : button("timerStart", idle ? "시작" : ended ? "다시 시작" : "이어서", { tone: "accent", disabled: off })];
    if (t.mode === "down") items.push(button("timerAdd60", "+1분", { disabled: off }));
    if (t.mode === "up") items.push(button("timerLap", "구간 기록", { disabled: off || !t.running }));
    items.push(button("timerReset", "초기화", { disabled: off || idle }));
    group("is-act", "타이머", items);
  }

  function timerObsAction(action) {
    if (action === "timerAdd60") return { cmd: "timerAdjust", ms: 60000 };
    return ["timerStart", "timerPause", "timerReset", "timerLap"].includes(action) ? { cmd: action } : null;
  }

  function wireTimer() {
    if (!TIMER || !$("ckMain")) return;
    timerClock = setupClock($("ckClock"), {
      get: () => Math.round((timerShown().mode === "up" ? timerShown().start : timerShown().total) / 1000),
      set: (seconds) => setTimerSeconds(seconds),
      min: 0,
      max: TIMER.MAX_MS / 1000,
      def: 300,
    });
    document.addEventListener("click", (event) => {
      const target = event.target;
      if (!target.closest?.("#ckMain, #ckLookSection")) return;
      const mode = target.closest("[data-timer-mode]");
      if (mode && !mode.disabled) {
        const t = timerShown();
        const next = mode.dataset.timerMode;
        if (next === t.mode) {
          timerModeAsk = "";
          render();
        } else if (!TIMER.isIdle(t) && t.mode !== "clock") {
          timerModeAsk = next; // 먼저 묻는다
          render();
          $("ckModeConfirm").querySelector('[data-timer-mode-confirm="no"]')?.focus({ preventScroll: true });
        } else changeTimerMode(next);
        return;
      }
      const modeConfirm = target.closest("[data-timer-mode-confirm]");
      if (modeConfirm) {
        if (modeConfirm.dataset.timerModeConfirm === "yes" && timerModeAsk) changeTimerMode(timerModeAsk);
        else {
          timerModeAsk = "";
          render();
        }
        return;
      }
      const preset = target.closest("[data-timer-preset]");
      if (preset && !preset.disabled) {
        setTimerSeconds(Number(preset.dataset.timerPreset));
        timerClock.roll();
        return;
      }
      const act = target.closest("[data-timer-act]");
      if (act && !act.disabled && act.dataset.timerAct === "addCustom") {
        const sec = timerCustomAddSec();
        if (!sec) {
          timerStatus("더하거나 뺄 시간을 1초 이상 적어 주세요.");
          return;
        }
        saveTimerLook({ addSec: sec });
        void timerCommand("timerAdjust", { ms: Number(act.dataset.sign) < 0 ? -sec * 1000 : sec * 1000 });
        return;
      }
      if (act && !act.disabled) {
        const cmd = { start: "timerStart", pause: "timerPause", reset: "timerReset", lap: "timerLap", add: "timerAdjust" }[act.dataset.timerAct];
        if (cmd) void timerCommand(cmd, cmd === "timerAdjust" ? { ms: Number(act.dataset.ms) } : {});
        return;
      }
      const end = target.closest("[data-timer-end]");
      if (end) {
        saveTimerLook({ end: end.dataset.timerEnd });
        void timerCommand("timerSetup", { setup: { end: end.dataset.timerEnd } });
        return;
      }
      const toggle = target.closest("[data-timer-toggle]");
      if (toggle) {
        const name = toggle.dataset.timerToggle;
        saveTimerLook({ [name]: !timerLook()[name] });
        return;
      }
      const hour = target.closest("[data-timer-hour]");
      if (hour) {
        saveTimerLook({ hour: hour.dataset.timerHour });
        return;
      }
      const glowLevel = target.closest("[data-timer-glow-level]");
      if (glowLevel) {
        saveTimerLook({ glowLevel: glowLevel.dataset.timerGlowLevel });
        return;
      }
      const titleSize = target.closest("[data-timer-title-size]");
      if (titleSize) {
        saveTimerLook({ titleSize: titleSize.dataset.timerTitleSize });
        return;
      }
      const titleAlign = target.closest("[data-timer-title-align]");
      if (titleAlign) {
        saveTimerLook({ titleAlign: titleAlign.dataset.timerTitleAlign });
        return;
      }
      const shape = target.closest("[data-timer-shape]");
      if (shape && !shape.disabled) {
        saveTimerLook({ shape: shape.dataset.timerShape });
        return;
      }
      const runner = target.closest("[data-timer-runner]");
      if (runner) {
        saveTimerLook({ runner: runner.dataset.timerRunner });
        return;
      }
      // 내 글꼴: 고른 글꼴이 있으면 바로 바꾸고, 목록을 열어 다른 글꼴도 고르게 한다(다시 누르면 닫음).
      const pick = target.closest("[data-font-pick]");
      if (pick) {
        const forTitle = pick.dataset.fontPick === "title";
        const look = timerLook();
        if (forTitle ? look.titleFamily && look.titleFont !== "system" : look.fontFamily && look.font !== "system") {
          saveTimerLook(forTitle ? { titleFont: "system" } : { font: "system" });
        }
        toggleTimerFontPop(pick);
        return;
      }
      const font = target.closest("[data-timer-font]");
      if (font) {
        saveTimerLook({ font: font.dataset.timerFont });
        return;
      }
      const titleFont = target.closest("[data-timer-title-font]");
      if (titleFont) {
        saveTimerLook({ titleFont: titleFont.dataset.timerTitleFont });
        return;
      }
      const reset = target.closest("[data-timer-color-reset]");
      if (reset) saveTimerLook({ [reset.dataset.timerColorReset]: "" });
    });
    $("ckLapClear").addEventListener("click", () => void timerCommand("timerLapClear"));
    bindTimerFontPop();
    for (const id of ["ckAddHour", "ckAddMin", "ckAddSec"]) {
      $(id).addEventListener("change", () => {
        const sec = timerCustomAddSec();
        if (sec) saveTimerLook({ addSec: sec });
        else render();
      });
      $(id).addEventListener("keydown", (event) => {
        if (event.key === "Enter") event.target.blur();
      });
    }
    $("ckTitleInput").addEventListener("input", (event) => saveTimerLook({ title: event.target.value }));
    $("ckTitleInput").addEventListener("blur", () => render());
    // 색: 치즈 플래터 설정 화면과 같은 Coloris 색 고르기(견본 + 직접). 고르는 동안 input 이벤트로 바로 바뀐다.
    try {
      window.Coloris?.({
        el: "[data-timer-color]",
        parent: document.body,
        theme: "default",
        themeMode: document.documentElement.dataset.theme === "dark" ? "dark" : "light",
        margin: 6,
        format: "hex",
        alpha: false,
        forceAlpha: false,
        selectInput: true,
        swatches: TIMER_SWATCHES,
        clearButton: true,
        clearLabel: "초기화",
        closeButton: true,
        closeLabel: "색 고르기 완료",
        a11y: {
          open: "색상 선택기 열기",
          close: "색상 선택기 닫기",
          clear: "색상 지우기",
          marker: "채도: {s}. 밝기: {v}.",
          hueSlider: "색조",
          alphaSlider: "불투명도",
          input: "HEX 색상값",
          format: "색상 형식",
          swatch: "색상 견본",
          instruction: "방향키로 채도와 밝기를 조절하고 Enter 키로 선택합니다.",
        },
      });
    } catch {}
    for (const input of document.querySelectorAll("[data-timer-color]")) {
      // 색 고르기 창의 '초기화'는 칸을 비운다 → 자동·기본으로 되돌린다.
      input.addEventListener("input", () => {
        const raw = input.value.trim();
        const value = /^#[0-9a-f]{6}$/i.test(raw) ? raw.toLowerCase() : raw === "" ? "" : null;
        if (value !== null && value !== timerLook()[input.dataset.timerColor]) saveTimerLook({ [input.dataset.timerColor]: value });
      });
    }
  }

  // 시간 조절판·칩: 거꾸로 세기 = 정할 시간(1초 이상), 스톱워치 = 시작 시간. 기억하고 치지직 탭에도 넣는다.
  function setTimerSeconds(seconds) {
    const t = timerShown();
    if (!TIMER.isIdle(t) || t.mode === "clock") return;
    const max = TIMER.MAX_MS / 1000;
    if (t.mode === "down") {
      const sec = Math.min(max, Math.max(1, Math.round(seconds)));
      saveTimerLook({ downSec: sec });
      if (state.timer) state.timer.total = sec * 1000; // 답을 기다리는 동안에도 바로 보이게
      void timerCommand("timerSetup", { setup: { total: sec * 1000 } });
    } else {
      const sec = Math.min(max, Math.max(0, Math.round(seconds)));
      saveTimerLook({ upSec: sec });
      if (state.timer) state.timer.start = sec * 1000;
      void timerCommand("timerSetup", { setup: { start: sec * 1000 } });
    }
  }

  if (VIEW === "control") {
    $("cpTtsOn")?.addEventListener("change", (event) => {
      // 켠 순간부터 새로 들어온 채팅만 읽는다(지난 채팅은 이미 '본 것').
      setTtsSourceOn(ttsTabSource(), event.target.checked);
      if (!event.target.checked) ttsStop();
      saveTts();
      render();
      if (event.target.checked && ttsNeedsBuiltin()) openTtsModal();
    });
    wireTtsModal();
    wireSpeak();
    wireWheel();
    wireLadder();
    wireTimer();
    $("cpTtsVoice")?.addEventListener("cp-select-change", (event) => {
      state.tts.voice = event.currentTarget.dataset.value || "";
      saveTts();
      render();
    });
    $("cpTtsRateRange")?.addEventListener("input", (event) => {
      state.tts.rate = Math.min(2, Math.max(0.5, Math.round(Number(event.target.value) * 10) / 10));
      saveTts();
      renderTts();
    });
    $("cpTtsVolume")?.addEventListener("input", (event) => {
      state.tts.volume = Math.min(1, Math.max(0, Number(event.target.value) / 100));
      BUILTIN?.setVolume(state.tts.volume);
      saveTts();
      renderTts();
    });
    // 빠르기·음량은 휠로도(위로 = 늘리기).
    for (const [selector, what] of [["[data-tts-step=\"rate\"]", "rate"], [".cp-tts-volume", "volume"]]) {
      document.querySelector(selector)?.addEventListener("wheel", (event) => {
        if (!event.deltaY) return;
        event.preventDefault();
        ttsAdjust(what, event.deltaY < 0 ? 1 : -1);
      }, { passive: false });
    }
    globalThis.speechSynthesis?.addEventListener?.("voiceschanged", () => render());
    if (BUILTIN) {
      // 받기 진행·불러오기 상태는 AI 목소리 줄만 다시 그린다. 받음 여부가 바뀌면 목록·나눠 주기도 다시.
      let installed = BUILTIN.state.installed;
      BUILTIN.subscribe((b) => {
        if (b.installed !== installed) {
          installed = b.installed;
          render();
        } else {
          renderTtsBuiltin();
          renderTtsState();
        }
        renderTtsModal();
      });
      void BUILTIN.refresh();
    }
    // 리모컨을 닫으면 읽기도 멈춘다.
    window.addEventListener("pagehide", () => {
      BUILTIN?.stop();
      globalThis.speechSynthesis?.cancel();
      ttsAnnounce("");
    });
  }

  // 리모컨 추첨 참여자 목록 높이: 아래 손잡이를 끌어 정한다(최대 높이 — 사람이 적으면 그만큼만). 두 번 누르면 기본(220px),
  // 손잡이에 초점을 두고 ↑↓ 로 20px 씩. 백업에 들어가는 저장값(cheeseChatRaffleEntrantsHeight)으로 다른 리모컨 창과도 맞춘다.
  // ⚠ 예전에는 220px 고정이라, 넓은 창 세 열에서 당첨 전 참여자 목록이 가운데 열 위에 있으면 아래가 비어도 목록 안에서
  //   스크롤해야 했다.
  // 대화 탭 '대화 후보' 목록도 같은 손잡이(cheeseChatTalkRecentHeight, 기본 260px).
  // 대화 칸 '단톡방' 목록도(cheeseChatTalkRoomHeight, 기본 최대 320px — 정하면 그 높이로 고정).
  const ENTRANTS_HEIGHT_KEY = "cheeseChatRaffleEntrantsHeight";
  const TALK_RECENT_HEIGHT_KEY = "cheeseChatTalkRecentHeight";
  const TALK_ROOM_HEIGHT_KEY = "cheeseChatTalkRoomHeight";
  const ENTRANTS_HEIGHT = { min: 80, max: 1600, step: 20 };
  function initListResize(listId, gripId, heightKey, cssVar, fallback) {
    const list = $(listId);
    const grip = $(gripId);
    if (!list || !grip) return;
    const clamp = (value) => Math.round(Math.min(ENTRANTS_HEIGHT.max, Math.max(ENTRANTS_HEIGHT.min, value)));
    const apply = (value) => {
      const n = Number(value);
      if (Number.isFinite(n) && n > 0) list.style.setProperty(cssVar, `${clamp(n)}px`);
      else list.style.removeProperty(cssVar);
      grip.setAttribute("aria-valuenow", String(Math.round(maxHeight())));
    };
    const save = (value) => {
      if (value == null) void chrome.storage.local.remove(heightKey);
      else void chrome.storage.local.set({ [heightKey]: clamp(value) });
    };
    const maxHeight = () => parseFloat(getComputedStyle(list).maxHeight) || fallback;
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
      save(parseFloat(list.style.getPropertyValue(cssVar)) || null);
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
      if (area === "local" && changes[heightKey] && !drag) apply(changes[heightKey].newValue);
    });
    void chrome.storage.local.get(heightKey).then((data) => apply(data?.[heightKey]), () => {});
  }
  if (VIEW === "control") {
    initListResize("crEntrants", "crEntrantsGrip", ENTRANTS_HEIGHT_KEY, "--cr-entrants-h", 220);
    initListResize("ctRecent", "ctRecentGrip", TALK_RECENT_HEIGHT_KEY, "--ct-recent-h", 260);
    initListResize("ctRoom", "ctRoomGrip", TALK_ROOM_HEIGHT_KEY, "--ct-room-h", 320);
  }

  window.__cheeseChatPollPage = {
    state,
    accept(response) {
      accept(response);
      render();
    },
  };

  void (async () => {
    try {
      const optKeys = OBS_KINDS.flatMap((kind) => Object.values(OBS_OPT_KEYS[kind]));
      const data = await chrome.storage.local.get([OBS_LAYOUT_KEY, OBS_VOTERS_KEY, OBS_RUNNER_KEY, OBS_CONTROLS_KEY, OBS_LIST_KEY, OBS_HIDE_KEY, HIDE_CONTROL_KEY, CLOSE_MODE_KEY, RAFFLE_REVEAL_KEY, RAFFLE_CARD_CHATS_KEY, RAFFLE_LIST_KEY, TTS_KEY, SPEAK_KEY, SPEAK_PHRASES_KEY, TALK_LAYOUT_KEY, TALK_VIEW_KEY, TALK_PEOPLE_FOLD_KEY, TALK_REMOTE_PEOPLE_FOLD_KEY, TALK_OBS_ON_PICK_KEY, ...optKeys, LADDER_WIDTH_KEY, TIMER_KEY]);
      if (TIMER) state.timerLook = TIMER.normalizeSettings(data?.[TIMER_KEY]);
      timerLookReady = true;
      ladderResultsWidth = readLadderWidth(data?.[LADDER_WIDTH_KEY] ?? 24);
      // 종류별 OBS 설정: 추첨 쪽 값이 아직 없으면 투표 쪽(예전에 함께 쓰던 값)을 물려받는다.
      for (const kind of OBS_KINDS) {
        const opts = obsOptsOf(kind);
        for (const [name, key] of Object.entries(OBS_OPT_KEYS[kind])) {
          const value = data?.[key] !== undefined ? data[key] : data?.[OBS_OPT_KEYS.poll[name]];
          opts[name] = readObsOpt(name, value);
        }
        // 예전에 '작게·크게'를 골랐으면 그 단계가 정한 내용 크기(80·150%)도 '보통'의 100%로 되돌린다(한 번).
        const oldSize = data?.[OBS_OPT_KEYS[kind].size];
        if (VIEW !== "obs" && (oldSize === "small" || oldSize === "large" || oldSize === "custom")) {
          if (oldSize !== "custom") opts.scale = 100;
          void chrome.storage.local.set({ [OBS_OPT_KEYS[kind].size]: "normal", [OBS_OPT_KEYS[kind].scale]: opts.scale }).catch(() => {});
        }
      }
      state.obsCardChats = data?.[RAFFLE_CARD_CHATS_KEY] !== false;
      state.raffleList = readRaffleList(data?.[RAFFLE_LIST_KEY]);
      state.tts = readTts(data?.[TTS_KEY]);
      if (VIEW === "obs") readObsTtsMute((await chrome.storage.session?.get(OBS_TTS_MUTE_KEY).catch(() => null))?.[OBS_TTS_MUTE_KEY]);
      state.speak = { ...readSpeak(data?.[SPEAK_KEY]), phrases: readSpeakPhrases(data?.[SPEAK_PHRASES_KEY]) };
      state.talkLayout = readTalkLayout(data?.[TALK_LAYOUT_KEY]);
      state.talkView = readTalkView(data?.[TALK_VIEW_KEY]);
      state.talkPeopleFold = data?.[TALK_PEOPLE_FOLD_KEY] === true;
      state.talkRemotePeopleFold = data?.[TALK_REMOTE_PEOPLE_FOLD_KEY] === true;
      state.talkObsOnPick = data?.[TALK_OBS_ON_PICK_KEY] !== false;
      state.raffleReveal = data?.[RAFFLE_REVEAL_KEY] === "instant" ? "instant" : "slot";
      state.closeMode = data?.[CLOSE_MODE_KEY] === "close" ? "close" : "ask";
      // 결과 가리기 기본값: 리모컨·OBS 모두 보임(만들기에서 고른다). 저장값이 있으면 그것.
      state.obsHide = data?.[OBS_HIDE_KEY] === true;
      state.hideControl = data?.[HIDE_CONTROL_KEY] === true;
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
    if (VIEW === "control" && (params.get("new") === "ladder" || params.get("new") === "timer")) {
      state.tab = params.get("new");
      localStorage.setItem(TAB_KEY, state.tab);
      const url = new URL(location.href);
      url.searchParams.delete("new");
      history.replaceState(null, "", url.href);
    }
    if (VIEW !== "obs") await loadCreateData();
    if (VIEW !== "obs") watchControlBounds();
    // 저장된 창 크기('직접' 등)를 읽은 뒤에만 처음 창 크기를 맞춘다.
    state.obsOptsLoaded = true;
    // OBS 의 '창 캡처'에서 고를 때 구분되게 종류를 제목에 넣는다.
    document.title = VIEW === "obs"
      ? OBS_KIND === "wheel"
        ? `치즈 플래터 - 돌림판 룰렛 OBS${OBS_WHEEL_PART ? ` (${{ wheel: "돌림판", items: "항목", results: "결과" }[OBS_WHEEL_PART]})` : ""}`
        : OBS_KIND === "ladder" ? `치즈 플래터 - 사다리 타기 OBS${OBS_LADDER_PART ? " (공개된 결과)" : ""}`
        : OBS_KIND === "timer" ? "치즈 플래터 - 타이머 OBS"
        : `치즈 플래터 - 채팅 ${OBS_KIND === "poll" ? "투표" : OBS_KIND === "raffle" ? "추첨" : OBS_KIND === "talk" ? "대화" : "투표·추첨"} OBS${OBS_LIST_FIXED ? ` (${RAFFLE_LIST_TEXT[OBS_LIST_FIXED]})` : ""}`
      : `치즈 플래터 - ${state.tab === "talk" ? "채팅 대화" : "채팅 투표·추첨"} 리모컨`;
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
  // (투표가 끝났거나 없으면) OBS 창을 함께 닫을지 묻는다. 탭이 새로 읽히면 다시 붙는다.
  // 대화 OBS 창도 같은 식으로 붙는다: 대화 중에 닫으면 탭이 대화도 끝낼지 묻는다.
  function connectControlPort() {
    // 투표·추첨 OBS 창(종류를 정하지 않은 창 포함)도 붙는다: 리모컨을 닫아 둔 채 진행 중에 닫으면 탭이 마감할지 묻는다.
    const name = VIEW === "control" ? "chatPollControl"
      : VIEW === "obs" && OBS_KIND === "talk" ? "chatPollTalkObs"
      : VIEW === "obs" && ["poll", "raffle", ""].includes(OBS_KIND) ? `chatPollObs:${OBS_KIND}` : "";
    if (!name || !TAB_ID) return;
    try {
      const port = chrome.tabs.connect(TAB_ID, { name });
      port.onDisconnect.addListener(() => {
        void chrome.runtime.lastError;
        setTimeout(connectControlPort, 2000);
      });
    } catch {}
  }
})();

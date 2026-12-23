// 새 소식 토스트: 수신함(라이브 시작·다시보기·구독권 선물·커뮤니티 새 글 등)과 라운지의 새 소식을
// 치지직 페이지에 쌓이는 토스트로 보여 준다.
//
// 설정 정규화와 새 소식 고르기는 순수 함수이고(설정 화면도 쓴다), 화면은 create() 를 부른 페이지에만 생긴다.
// ⚠ 토스트를 띄우는 것만으로는 읽음 상태를 바꾸지 않는다. 수신함 목록은 GET 으로 읽어도 읽음 처리되지
//   않는다(실측: 읽기 전후 unReadCount 같음). notification/read 는 부르지 않는다.
//   라운지·수신함 커뮤니티 소식 탭의 빨간 점은 확장이 기록하는 값이라, 카드를 눌러 열면 onOpen 으로 읽음 처리한다.
// ⚠ 새 소식은 보고 있는 탭이 고르고(본 소식 기록은 저장소, Web Locks 로 한 번에 한 탭), 카드 목록도 저장소에 둔다.
//   모든 치지직 탭이 같은 목록을 그리므로 탭마다 카드가 따로 생기지 않는다.
(() => {
  if (globalThis.CheeseNewsToast) return;

  const SETTINGS_KEY = "cheeseNewsToast";
  const SEEN_KEY = "cheeseNewsToastSeen";
  const NOTIFIED_KEY = "cheeseLiveStartNotifyShown"; // 배경이 브라우저 알림으로 이미 알린 라이브 시작 알림 번호(background.js)
  const TEST_KEY = "cheeseNewsToastTest";
  const TEST_OPEN_KEY = "cheeseNewsToastTestOpen"; // 치지직 탭이 없어 새로 열 때, 열린 탭이 테스트를 시작하는 신호
  const TEST_PAGE_URL = "https://chzzk.naver.com/lives"; // 루트는 설정에 따라 다른 주소로 다시 넘어가 테스트 화면이 사라진다
  const CARDS_KEY = "cheeseNewsToastCards"; // 지금 떠 있는 카드 { items: [{ entry, sharedAt }], overflow }. 내보내지 않는다
  const SEEN_LIMIT = 500;
  const INBOX_API = "https://comm-api.game.naver.com/nng_main/v1/notification";
  const INBOX_LIMIT = 20; // 실측: limit=50 은 코드 30002 로 거부된다
  const INBOX_ORIGIN = "https://chzzk.naver.com";
  // 제목(customTitle)에 이미 '…님의 라이브 시작' 처럼 내용이 있어 이름표는 짧은 종류만 적는다.
  const INBOX_LABELS = Object.freeze({ live: "라이브", video: "동영상", gift: "구독권", post: "커뮤니티", dropsWon: "드롭스 획득" });
  // 상대 주소의 기준. 드롭스 획득 알림은 "/profile#drops" 처럼 네이버 게임 주소로 온다(2026-11-12 실측).
  const INBOX_ORIGINS = Object.freeze({ dropsWon: "https://game.naver.com" });
  // 커뮤니티 글 주소. 채널·글 번호를 꺼내 수신함 커뮤니티 소식 탭의 읽음 기록과 맞춘다.
  const POST_URL_RE = /^https:\/\/chzzk\.naver\.com\/([0-9a-f]{32})\/community\/detail\/([^/?#]+)/i;
  // 드롭스: 네이버 게임 프로필 드롭스 화면과 같은 GET 두 개만 쓴다(쿠폰 코드·신청 요청은 부르지 않는다 — inboxDrops.js).
  const DROPS_API = "https://api.chzzk.naver.com/commercial/v2/drops/rewards";
  const DROPS_URL = "https://game.naver.com/profile#drops";
  // 탭끼리 나눠 쓰는 마지막 확인 { at, active }. 보는 동안의 상태라 내보내지 않는다.
  const DROPS_CHECK_KEY = "cheeseNewsToastDropsCheck";
  const DROPS_WATCH_MS = 5 * 60000; // 보이는 탭에서 드롭스 방송을 보는 중(보상은 15분 단위로 쌓인다)
  const DROPS_ACTIVE_MS = 30 * 60000; // 도전 중인 드롭스는 있지만 그 방송을 보고 있지 않을 때(다른 기기·앱 시청)
  const DROPS_IDLE_MS = 60 * 60000; // 없을 때
  // 지금 보는 방송이 드롭스 방송인지는 live-detail 의 dropsCampaignNo 로 본다. 채팅창의 '드롭스 캠페인이 진행 중인
  // 방송입니다!' 줄은 클래스 해시가 배포마다 바뀌고 채팅창을 접으면 그려지지 않는다. 방송마다 한 번 받고 30분 쓴다.
  const LIVE_DETAIL_API = "https://api.chzzk.naver.com/service/v3/channels";
  const DROPS_LIVE_TTL_MS = 30 * 60000;
  const DROPS_LIVE_RETRY_MS = 5 * 60000;
  const DROPS_ENTRY_MS = 10 * 60000; // 페이지에 들어오거나 탭으로 돌아왔을 때는 이보다 오래됐으면 확인한다
  // 채널 기념일: 팔로잉 목록(channel.anniversary)을 30분마다 한 번(탭끼리 나눠) 확인한다. 날이 바뀌면 바로 확인한다.
  const ANNIVERSARY_CHECK_KEY = "cheeseNewsToastAnniversaryCheck";
  const ANNIVERSARY_PERIOD_MS = 30 * 60000;
  const ANNIVERSARY_TIMER_MS = 5 * 60000; // 이 간격으로 깨어나 받을 때가 됐는지 본다
  const KST_MS = 9 * 3600000;
  const DAY_MS = 86400000;
  const ANNIVERSARY_TYPE_LABELS = Object.freeze({ BIRTHDAY: "생일", FIRST_BROADCAST: "방송 기념일", CHALLENGER_UPGRADE: "챌린저 승급", PARTNER_UPGRADE: "파트너 승급" });
  const ANNIVERSARY_TARGETS = ["all", "notify", "favorite", "groups"];
  // 편성표 일정: 공개 편성표(program-schedules)에서 대상 채널(진행 채널·같이보기 채널)의 일정을 30분마다(탭끼리 나눠)
  // 받아 '새 일정'을 알리고, 받은 일정은 저장소에 두어 각 탭이 시작 N분 전에 '곧 시작'을 알린다.
  const SCHEDULE_CHECK_KEY = "cheeseNewsToastScheduleCheck";
  const SCHEDULE_CACHE_KEY = "cheeseNewsToastScheduleCache"; // 대상 채널의 다가오는 일정(탭 공유, 내보내지 않음)
  const SCHEDULE_PERIOD_MS = 30 * 60000;
  const CHECK_PENDING_MS = 60000; // 기념일·편성표: 받기 시작하고 끝내지 못한 확인을 이 시간까지만 '받는 중'으로 본다
  const SCHEDULE_SOON_TICK_MS = 30000;
  const SCHEDULE_TARGETS = ["favnotify", "all", "notify", "favorite", "groups"];
  const SCHEDULE_SOON_MINUTES = [5, 10, 15, 30];
  // 선물받은 구독권 만료: 구독 목록을 하루 한 번(탭끼리 나눠, 한국 날짜 기준) 받아 고른 시점(7·3·1일 전)에 알린다.
  //   치지직은 만료 알림을 따로 보내지 않는다. 확인 기록 { at, day, account, days, ok } 은 보는 동안의 상태라 내보내지 않고,
  //   구독 목록은 저장하지 않는다.
  const SUBSCRIPTION_API = "https://api.chzzk.naver.com/commercial/v1/subscribe/channels";
  const GIFT_EXPIRE_CHECK_KEY = "cheeseNewsToastGiftExpireCheck";
  const GIFT_EXPIRE_DAYS = Object.freeze([7, 3, 1]);
  const GIFT_EXPIRE_RETRY_MS = 30 * 60000; // 받지 못했을 때
  const GIFT_EXPIRE_TIMEOUT_MS = 15000; // 받는 동안 탭 사이 잠금을 쥐므로, 응답이 없으면 놓아준다
  const LIVE_CHANGE_TICK_MS = 15000; // 이 간격으로 깨어나 1분이 지났는지 본다(전용 팔로잉이 받아 둔 목록을 쓰기 쉽게)
  const RETURN_GRACE_MS = 60000; // 돌아온 직후 받아 오는 소식까지 '돌아왔을 때' 기준으로 본다
  const HIDDEN_POLL_MS = 5000; // visibilitychange 가 안 오는 페이지가 있어 함께 살핀다
  const TEST_OPEN_MAX_AGE_MS = 30000;
  const TEST_PENDING_MS = 60000; // 숨은 탭이 테스트 신호를 받았을 때, 이 시간 안에 돌아오면 테스트를 시작한다
  const TIME_REFRESH_MS = 20000; // 오래 떠 있는 카드의 '…분 전'이 도착 당시 값에 멈추지 않게 한다
  const SLIDE_X_PX = 120; // 카드 폭이 넓어 가로는 더 길게 움직여야 방향이 보인다
  const SLIDE_Y_PX = 70;
  const EASE_ENTER = "cubic-bezier(0.2, 0.7, 0.2, 1)";
  const EASE_EXIT = "cubic-bezier(0.5, 0, 0.8, 0.4)";
  const EFFECT_PRESETS = Object.freeze([200, 400, 600, 800, 1000]);
  const EFFECT_MIN_MS = 50;
  const EFFECT_MAX_MS = 1000;
  const EFFECT_STEP_MS = 50;
  // 1~1440분을 고르게 나누면 짧은 시간을 고르기 어려워, 슬라이더는 자주 쓰는 값들을 지난다.
  const RETURN_STOPS = Object.freeze([1, 2, 3, 5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 360, 480, 720, 1080, 1440]);
  const ENTER_KINDS = ["down", "up", "right", "left", "fade", "zoom", "pop", "unfold", "blur", "none"];
  const EXIT_KINDS = ENTER_KINDS;
  const OPPOSITE_DIRECTION = Object.freeze({ down: "up", up: "down", right: "left", left: "right" });
  // 움직임 말고 모양이 바뀌는 효과. 보이는 쪽과 숨은 쪽의 값이고, 사라질 때는 거꾸로 쓴다.
  const EFFECT_SHAPES = Object.freeze({
    zoom: { hidden: { scale: "0.8", transformOrigin: "center" }, shown: { scale: "1", transformOrigin: "center" } },
    pop: {
      hidden: { scale: "0.7", transformOrigin: "center" },
      shown: { scale: "1", transformOrigin: "center" },
      middle: { offset: 0.65, frame: { opacity: 1, scale: "1.06", transformOrigin: "center" } },
    },
    unfold: { hidden: { scale: "1 0.1" }, shown: { scale: "1 1" } },
    blur: { hidden: { filter: "blur(10px)" }, shown: { filter: "blur(0px)" } },
  });
  const LAB_STEP_GAP_MS = 300; // 차례로 보기에서 앞 카드의 효과가 끝난 뒤 다음 카드까지 쉬는 시간
  const PEEK_PX = 9;
  const GAP_PX = 8;
  const CARD_BORDER_PX = 2;
  const VIEWPORT_MARGIN_PX = 100;

  const ENTER_OFFSETS = Object.freeze({
    down: [0, -SLIDE_Y_PX],
    up: [0, SLIDE_Y_PX],
    right: [-SLIDE_X_PX, 0],
    left: [SLIDE_X_PX, 0],
  });
  const DEFAULTS = Object.freeze({
    enabled: false,
    lounge: true,
    live: true,
    video: true,
    gift: true,
    post: true, // 치지직 알림의 커뮤니티 새 글
    dropsWon: true, // 치지직 알림의 드롭스 획득
    dropsLost: true, // 드롭스 추첨 미당첨(치지직 알림이 없어 드롭스 API 로 확인)
    inboxMin: 2,
    vertical: "top",
    x: 100,
    duration: 5,
    click: "new",
    max: 3,
    fullscreen: "after",
    returnMin: 10,
    enter: "left",
    exit: "right",
    effectMs: 400,
    effectCustom: false,
    arrival: "sequence",
    arrivalGapMs: 300, // 한 번에 받은 소식을 차례로 띄울 때의 간격
    anniversaryToday: true, // 팔로잉 채널 기념일 당일
    anniversaryTomorrow: false, // 하루 전
    anniversaryView: "each", // each: 채널마다, bundle: 같은 날 기념일을 카드 하나로 묶음
    anniversaryTarget: "all", // all · notify(알림 켠 채널) · favorite(즐겨찾기) · groups(고른 전용 팔로잉 그룹)
    anniversaryGroups: [],
    giftExpireDays: Object.freeze([3]), // 선물받은 구독권 만료 며칠 전에 알릴지(7·3·1 중 여러 개). 빈 배열이면 알리지 않는다
    scheduleFound: true, // 대상 채널의 일정을 처음 발견했을 때
    scheduleSoon: true, // 시작 N분 전
    scheduleSoonMin: 10,
    scheduleTarget: "favnotify", // favnotify(즐겨찾기 + 알림 켠 채널) · all · notify · favorite · groups
    scheduleGroups: [],
    liveTitle: true, // 방송 중 방제가 바뀌었을 때(liveChangeStore.js)
    liveCategory: true, // 방송 중 카테고리가 바뀌었을 때
    liveChangeTarget: "favnotify", // 편성표와 같은 값. 수신함 '방송 변경' 탭 기록도 이 채널만 남긴다
    liveChangeGroups: [],
    feverStart: false, // 고른 채널에서 피버타임이 시작됐을 때(feverTime.js)
    feverOngoing: false, // 처음 확인했을 때 이미 진행 중이던 피버타임도 알리기(feverStart 의 하위)
    feverTarget: "favorite", // 피버타임을 확인할 채널(feverTime.js, 편성표와 같은 값). 전용 팔로잉 줄 표시도 이 채널만 본다
    feverGroups: [],
  });
  const LIMITS = Object.freeze({ maxMin: 1, maxMax: 10, returnMinMin: 1, returnMinMax: 1440 });

  const pick = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);
  const clampInt = (value, min, max, fallback) => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
  };

  function snapTimeMs(value, fallback) {
    const n = Number(value ?? fallback);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(EFFECT_MAX_MS, Math.max(EFFECT_MIN_MS, Math.round(n / EFFECT_STEP_MS) * EFFECT_STEP_MS));
  }

  // 증감 버튼 한 번의 결과. 범위 끝에서는 그대로다.
  function stepTimeMs(ms, direction) {
    return snapTimeMs(ms + direction * EFFECT_STEP_MS, ms);
  }

  function formatTimeMs(ms) {
    return `${(ms / 1000).toFixed(2)}초`;
  }

  // 슬라이더 자리. 직접 입력한 값은 가장 가까운 자리에 놓는다.
  function returnStopIndex(minutes) {
    let best = 0;
    RETURN_STOPS.forEach((stop, index) => {
      if (Math.abs(stop - minutes) < Math.abs(RETURN_STOPS[best] - minutes)) best = index;
    });
    return best;
  }

  function normalizeSettings(raw) {
    const s = raw && typeof raw === "object" ? raw : {};
    const effectMs = snapTimeMs(s.effectMs, DEFAULTS.effectMs);
    const enter = pick(s.enter, ENTER_KINDS, DEFAULTS.enter);
    // 예전 '드롭스 획득·미당첨' 스위치 하나(drops)는 두 스위치에 같은 값으로 옮긴다.
    const legacyDrops = s.drops !== false;
    return {
      enabled: s.enabled === true,
      lounge: s.lounge !== false,
      live: s.live !== false,
      video: s.video !== false,
      gift: s.gift !== false,
      post: s.post !== false,
      dropsWon: typeof s.dropsWon === "boolean" ? s.dropsWon : legacyDrops,
      dropsLost: typeof s.dropsLost === "boolean" ? s.dropsLost : legacyDrops,
      inboxMin: pick(Number(s.inboxMin), [1, 2, 3, 5, 10], DEFAULTS.inboxMin),
      vertical: pick(s.vertical, ["top", "bottom"], DEFAULTS.vertical),
      x: clampInt(s.x, 0, 100, DEFAULTS.x),
      duration: pick(Number(s.duration), [3, 5, 10, 15, 0], DEFAULTS.duration),
      click: pick(s.click, ["new", "current", "panel", "none"], DEFAULTS.click),
      // 0 은 제한 없음.
      max: s.max === 0 || s.max === "0" ? 0 : clampInt(s.max, LIMITS.maxMin, LIMITS.maxMax, DEFAULTS.max),
      fullscreen: pick(s.fullscreen, ["after", "inside"], DEFAULTS.fullscreen),
      returnMin: clampInt(s.returnMin, LIMITS.returnMinMin, LIMITS.returnMinMax, DEFAULTS.returnMin),
      enter,
      // 없어진 값 '반대 방향'은 나타나는 효과에 맞는 값으로 옮긴다.
      exit: s.exit === "reverse" ? (OPPOSITE_DIRECTION[enter] || enter) : pick(s.exit, EXIT_KINDS, DEFAULTS.exit),
      effectMs,
      effectCustom: s.effectCustom === true || !EFFECT_PRESETS.includes(effectMs),
      arrival: pick(s.arrival, ["sequence", "together"], DEFAULTS.arrival),
      arrivalGapMs: snapTimeMs(s.arrivalGapMs, DEFAULTS.arrivalGapMs),
      anniversaryToday: s.anniversaryToday !== false,
      anniversaryTomorrow: s.anniversaryTomorrow === true,
      anniversaryView: pick(s.anniversaryView, ["bundle", "each"], DEFAULTS.anniversaryView),
      anniversaryTarget: pick(s.anniversaryTarget, ANNIVERSARY_TARGETS, DEFAULTS.anniversaryTarget),
      anniversaryGroups: Array.isArray(s.anniversaryGroups)
        ? [...new Set(s.anniversaryGroups.filter((id) => typeof id === "string" && id && id.length <= 80))].slice(0, 100)
        : [],
      // 값이 없을 때만 처음 값을 쓴다. 빈 배열은 모두 끈 것이다.
      giftExpireDays: Array.isArray(s.giftExpireDays)
        ? GIFT_EXPIRE_DAYS.filter((day) => s.giftExpireDays.some((value) => Number(value) === day))
        : [...DEFAULTS.giftExpireDays],
      scheduleFound: s.scheduleFound !== false,
      scheduleSoon: s.scheduleSoon !== false,
      scheduleSoonMin: pick(Number(s.scheduleSoonMin), SCHEDULE_SOON_MINUTES, DEFAULTS.scheduleSoonMin),
      scheduleTarget: pick(s.scheduleTarget, SCHEDULE_TARGETS, DEFAULTS.scheduleTarget),
      scheduleGroups: Array.isArray(s.scheduleGroups)
        ? [...new Set(s.scheduleGroups.filter((id) => typeof id === "string" && id && id.length <= 80))].slice(0, 100)
        : [],
      liveTitle: s.liveTitle !== false,
      liveCategory: s.liveCategory !== false,
      liveChangeTarget: pick(s.liveChangeTarget, SCHEDULE_TARGETS, DEFAULTS.liveChangeTarget),
      liveChangeGroups: Array.isArray(s.liveChangeGroups)
        ? [...new Set(s.liveChangeGroups.filter((id) => typeof id === "string" && id && id.length <= 80))].slice(0, 100)
        : [],
      feverStart: s.feverStart === true,
      feverOngoing: s.feverOngoing === true,
      feverTarget: pick(s.feverTarget, SCHEDULE_TARGETS, DEFAULTS.feverTarget),
      feverGroups: Array.isArray(s.feverGroups)
        ? [...new Set(s.feverGroups.filter((id) => typeof id === "string" && id && id.length <= 80))].slice(0, 100)
        : [],
    };
  }

  // 돌아왔을 때는 설정한 시간 안의 소식만, 보고 있을 때는 확인 주기만큼 늦게 받아도 놓치지 않게 고른다.
  function maxAgeMs({ returnMin, periodMs = 0, returning }) {
    const windowMs = returnMin * 60000;
    return returning ? windowMs : Math.max(windowMs, periodMs + 5 * 60000);
  }

  // 처음 보는 소식을 고른다. 기록이 없으면(처음 켬) 지금 있는 소식을 기준선으로 삼아 아무것도 띄우지 않는다.
  function selectFresh({ entries, seenIds, now, maxAge }) {
    const ids = entries.map((entry) => entry.id);
    if (!Array.isArray(seenIds)) return { fresh: [], nextSeen: ids.slice(-SEEN_LIMIT) };
    const seen = new Set(seenIds);
    const unseen = entries.filter((entry) => !seen.has(entry.id));
    return {
      fresh: unseen.filter((entry) => !entry.at || now - entry.at <= maxAge),
      nextSeen: [...seenIds, ...unseen.map((entry) => entry.id)].slice(-SEEN_LIMIT),
    };
  }

  // 실측 종류: 라이브 시작, 다시보기·새 동영상(같은 종류), 구독권 선물, 팔로잉 채널 커뮤니티 새 글('…님의 새 글'),
  // 드롭스 획득('드롭스 획득! 게임 이름'). 나머지는 어떤 알림인지 몰라 띄우지 않는다.
  function inboxKind(type) {
    if (type === "GLIVE_LIVE_OPEN") return "live";
    if (type === "GLIVE_VIDEO_UPLOAD") return "video";
    if (type === "CHZZK_SUBSCRIPTION_GIFT") return "gift";
    if (type === "CHZZK_FOLLOWING_CHANNEL_POST_CREATED") return "post";
    if (type === "CHZZK_DROPS_REWARD") return "dropsWon";
    return "";
  }

  // 커뮤니티 글이면 "채널:글 번호", 아니면 "".
  function postKey(entry) {
    const m = POST_URL_RE.exec(String(entry?.url || ""));
    if (!m) return "";
    let id = m[2];
    try {
      id = decodeURIComponent(id);
    } catch {}
    return `${m[1].toLowerCase()}:${id}`;
  }

  // 응답 주소는 "/live/…" 처럼 상대 경로이거나 전체 주소로 온다. 현재 탭 이동에 쓰이므로 https 만 받는다.
  function inboxUrl(value, origin = INBOX_ORIGIN) {
    try {
      const url = new URL(String(value || ""), origin);
      return value && url.protocol === "https:" ? url.href : "";
    } catch {
      return "";
    }
  }

  // 응답의 createdDate 는 "2026-11-05T22:41:48.000+09" 라 분이 없는 시간대를 그대로 읽지 못한다.
  function inboxDate(value) {
    const at = Date.parse(String(value || "").replace(/([+-]\d{2})$/, "$1:00"));
    return Number.isFinite(at) ? at : 0;
  }

  // content.result 는 today·recentWeek·recentMonth·etc 묶음이다. 이미 읽은 알림과 끈 종류는 알리지 않는다.
  function inboxEntries(body, settings) {
    const groups = body?.content?.result;
    if (!groups || typeof groups !== "object") return [];
    return Object.values(groups)
      .flatMap((group) => (Array.isArray(group) ? group : []))
      .flatMap((item) => {
        const kind = inboxKind(item?.notificationType);
        if (!kind || !item?.notificationId || item.read === true || settings[kind] === false) return [];
        const url = inboxUrl(item.landingPcUrl || item.landingUrl, INBOX_ORIGINS[kind]);
        const entry = {
          id: String(item.notificationId),
          source: "inbox",
          kind,
          label: INBOX_LABELS[kind],
          title: String(item.customTitle || INBOX_LABELS[kind]),
          body: String(item.content || ""),
          image: String(item.mainImageUrl || ""),
          at: inboxDate(item.createdDate),
          url,
        };
        // 커뮤니티 글은 눌렀을 때 치즈 플래터 커뮤니티 소식에도 읽음을 남길 수 있게 채널·글 번호를 함께 둔다.
        const post = kind === "post" ? postKey(entry) : "";
        if (post) {
          const [channelId, commentId] = [post.slice(0, 32), post.slice(33)];
          Object.assign(entry, { channelId, commentId });
        }
        return [entry];
      });
  }

  let dropsClaimChain = Promise.resolve(null);

  // 도전 중인 드롭스가 있는가: 끝나지 않은 캠페인에서 진행·추첨 대기 중이거나, 시청 시간이 쌓이는 중.
  function dropsActive(challenges) {
    return (Array.isArray(challenges) ? challenges : []).some((item) => {
      if (!item || item.campaign?.state === "TERMINATED") return false;
      if (item.challengeStatus === "IN_PROGRESS" || item.challengeStatus === "DRAWING_WAITING") return true;
      const accum = Number(item.accumWatchMinutes) || 0;
      return !item.challengeStatus && accum > 0 && accum < (Number(item.conditionForMinutes) || 0);
    });
  }

  // 추첨 미당첨(도전 중 목록)을 소식으로 만든다. 미당첨에는 시각이 없어 확인한 때를 쓴다.
  // 드롭스 획득은 치지직 수신함 알림(CHZZK_DROPS_REWARD)으로 받는다(inboxEntries).
  function dropsEntries(challenges, now = Date.now()) {
    const text = (value) => String(value ?? "");
    const image = (value) => (/^https:\/\//.test(text(value)) ? text(value) : "");
    return (Array.isArray(challenges) ? challenges : []).flatMap((item) => {
      if (item?.rewardNo == null || item.challengeStatus !== "NOT_WON") return [];
      return [{
        id: `lost:${item.rewardNo}`,
        source: "drops",
        label: "드롭스 미당첨",
        title: text(item.title || "드롭스 보상"),
        body: [text(item.categoryValue), "추첨에 당첨되지 않았습니다"].filter(Boolean).join(" · "),
        image: image(item.imageUrl),
        at: now,
        url: DROPS_URL,
      }];
    });
  }

  // ── 채널 기념일 ──────────────────────────────────────────────────────────
  // 날짜 판정은 치지직 번들과 같다: 한국 시간 날짜가 오늘이면 'today', 내일이면 'tomorrow'.
  //   등급 승급(CHALLENGER_UPGRADE·PARTNER_UPGRADE)은 그 시각이 지나야 'today' 이고 '내일' 안내는 없다.
  //   anniversary = { type, at: "YYYY-MM-DD HH:MM:SS"(KST), label }(content.js normalizeChannelAnniversary)
  function kstDay(ms) {
    return new Date(ms + KST_MS).toISOString().slice(0, 10);
  }
  function anniversaryWhen(anniversary, now = Date.now()) {
    const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/.exec(String(anniversary?.at || ""));
    if (!m) return "";
    const [, y, mo, d, h, mi, sec] = m.map(Number);
    const at = Date.UTC(y, mo - 1, d, h, mi, sec) - KST_MS;
    const upgrade = anniversary.type === "CHALLENGER_UPGRADE" || anniversary.type === "PARTNER_UPGRADE";
    const day = kstDay(at);
    if (day === kstDay(now)) return upgrade && now < at ? "" : "today";
    if (!upgrade && day === kstDay(now + DAY_MS)) return "tomorrow";
    return "";
  }
  function anniversaryLabel(anniversary) {
    return String(anniversary?.label || ANNIVERSARY_TYPE_LABELS[anniversary?.type] || "기념일");
  }
  function anniversaryTargetIds(settings, { favorites = [], groups = [] } = {}) {
    if (settings.anniversaryTarget === "favorite") return new Set(favorites.map(String));
    if (settings.anniversaryTarget === "groups") {
      const picked = new Set(settings.anniversaryGroups);
      return new Set(groups.filter((group) => picked.has(group?.id)).flatMap((group) => group.channelIds || []).map(String));
    }
    return null;
  }
  // 제목의 이름은 치지직 수신함 알림('토키노 메...님의 라이브 시작')처럼 빈칸 포함 5자까지만 보인다.
  const ANNIVERSARY_NAME_MAX = 5;
  const ANNIVERSARY_BUNDLE_MAX = 5; // 묶음 본문에 다 보이는 채널 수. 넘으면 '...'
  function shortAnniversaryName(name, max = ANNIVERSARY_NAME_MAX) {
    const chars = Array.from(String(name || ""));
    return chars.length > max ? `${chars.slice(0, max).join("")}...` : chars.join("");
  }
  // 채널마다 하나. id 에 날짜·당일/전날을 넣어 하루에 한 번만 뜬다. 시각(at)은 비워 '…분 전'을 쓰지 않는다.
  //   이름표 '기념일 · 오늘', 제목 '🎉 이름(5자)님의 생일', 본문 '오늘은 이름님의 생일입니다!'(방송 중이면 '축하하러 가 볼까요?'를 붙인다).
  //   본문은 줄임 없이 모두 보인다(fullBody).
  function anniversaryEntries({ followings, settings, now = Date.now(), favorites, groups }) {
    const want = { today: settings.anniversaryToday, tomorrow: settings.anniversaryTomorrow };
    const only = anniversaryTargetIds(settings, { favorites, groups });
    const day = kstDay(now);
    // 카드는 나중에 넣은 것이 맨 앞에 온다 → 하루 전을 먼저, 당일을 뒤에 둬 당일이 앞에 보이게 한다.
    const rank = { tomorrow: 0, today: 1 };
    return (Array.isArray(followings) ? followings : []).flatMap((ch) => {
      const id = String(ch?.channelId || "");
      if (!/^[0-9a-f]{32}$/i.test(id)) return [];
      if (settings.anniversaryTarget === "notify" && ch.notification !== true) return [];
      if (only && !only.has(id)) return [];
      const when = anniversaryWhen(ch.anniversary, now);
      if (!when || !want[when]) return [];
      const name = String(ch.name || "채널");
      const label = anniversaryLabel(ch.anniversary);
      const image = /^https:\/\//.test(String(ch.imageUrl || "")) ? `${ch.imageUrl}${ch.imageUrl.includes("?") ? "&" : "?"}type=f120_120_na` : "";
      return [{
        id: `anniv:${id}:${day}:${when}`,
        source: "anniversary",
        kind: "anniversary",
        when,
        channelId: id,
        name,
        annLabel: label,
        label: `기념일 · ${when === "today" ? "오늘" : "내일"}`,
        title: `🎉 ${shortAnniversaryName(name)}님의 ${label}`,
        body: when === "today"
          ? `오늘은 ${name}님의 ${label}입니다!${ch.live ? " 축하하러 가 볼까요?" : ""}`
          : `내일은 ${name}님의 ${label}입니다!`,
        fullBody: true,
        image,
        at: 0,
        url: ch.live ? `https://chzzk.naver.com/live/${id}` : `https://chzzk.naver.com/${id}`,
      }];
    }).sort((x, y) => rank[x.when] - rank[y.when]);
  }
  // '묶어서 보기': 이번에 처음 알리는 기념일을 당일·전날별로 카드 하나에 모은다(한 채널뿐이면 그대로).
  //   누르면 맨 앞 채널로 간다. 본문은 '이름님의 생일 · 이름님의 방송 4주년', 5채널까지 다 보이고 넘으면 '...'.
  function bundleAnniversaryEntries(entries) {
    const out = [];
    for (const when of ["tomorrow", "today"]) {
      const list = entries.filter((entry) => entry.when === when);
      if (list.length < 2) {
        out.push(...list);
        continue;
      }
      const first = list[0];
      out.push({
        ...first,
        id: `anniv-bundle:${first.id.split(":")[2]}:${when}:${list.map((entry) => entry.channelId.slice(0, 8)).join(".")}`,
        title: `${when === "today" ? "오늘" : "내일"} 기념일 ${list.length}명`,
        body:
          list.slice(0, ANNIVERSARY_BUNDLE_MAX).map((entry) => `${entry.name}님의 ${entry.annLabel}`).join(" · ") +
          (list.length > ANNIVERSARY_BUNDLE_MAX ? " · ..." : ""),
        channelIds: list.map((entry) => entry.channelId),
      });
    }
    return out;
  }

  // ── 선물받은 구독권 만료 ─────────────────────────────────────────────────
  const GIFT_EXPIRE_NAME_MAX = 9; // 제목은 한 줄이라 이름이 더 길면 뒤의 '3일 전'이 잘린다
  // 응답은 content 가 배열이거나 content.data 가 배열이다. 받지 못했으면(로그인 안 함·오류) null.
  function subscriptionList(body) {
    if (body?.code !== 200) return null;
    if (Array.isArray(body.content)) return body.content;
    return Array.isArray(body.content?.data) ? body.content.data : null;
  }
  // 두 시각 사이의 한국 날짜 차이.
  function kstDaysBetween(from, to) {
    return Math.floor((to + KST_MS) / DAY_MS) - Math.floor((from + KST_MS) / DAY_MS);
  }
  // 구독 한 건이 지금 알릴 것이면 { left: 남은 날, step: 시점, until, lastDay }, 아니면 null.
  //   실측: 선물 구독은 isGift=true·CANCEL/NON_RENEWAL. 직접 결제(해지 예약 포함)는 isGift=false. isGift 여도
  //   COMPLETE·AUTO_RENEWAL 이면 정기 결제로 이어져 끝나지 않는다.
  //   쓸 수 있는 마지막 날은 만료 시각 바로 앞이 속한 날이다(23:59:59 면 그날, 00:00:00 이면 전날).
  //   지난 시점이 여럿이면 가장 가까운 것 하나만 고른다(그날 접속하지 않았으면 다음에 들어온 날 알린다).
  function giftExpireWhen(sub, days, now = Date.now()) {
    if (sub?.isGift !== true) return null;
    const upper = (value) => String(value || "").toUpperCase();
    if (upper(sub.status) === "COMPLETE" && upper(sub.renewalType) === "AUTO_RENEWAL") return null;
    const until = scheduleStartMs(sub.nextPublishYmdt);
    if (!Number.isFinite(until) || until <= now) return null;
    const lastDay = until - 1;
    const left = kstDaysBetween(now, lastDay);
    const passed = days.filter((day) => day >= left);
    return passed.length ? { left, step: Math.min(...passed), until, lastDay } : null;
  }
  // 채널마다 하나. id 에 만료일·시점을 넣어 시점마다 한 번만 뜨고, 새로 선물받아 만료일이 바뀌면 다시 뜬다.
  //   카드는 나중에 넣은 것이 맨 앞에 온다 → 먼저 끝나는 구독권을 뒤에 둔다.
  function giftExpireEntries({ subscriptions, days, now = Date.now() }) {
    return (Array.isArray(subscriptions) ? subscriptions : []).flatMap((sub) => {
      const id = String(sub?.channelId || "").toLowerCase();
      const when = /^[0-9a-f]{32}$/.test(id) ? giftExpireWhen(sub, days, now) : null;
      if (!when) return [];
      const day = kstDay(when.lastDay);
      const [, month, date] = day.split("-").map(Number);
      const tier = Number(sub.tierNo) || 0;
      const image = String(sub.channelImageUrl || "");
      return [{
        until: when.until,
        entry: {
          id: `gift-expire:${id}:${day}:${when.step}`,
          source: "giftExpire",
          kind: "giftExpire",
          channelId: id,
          label: "구독권 만료",
          title: `⏳ ${shortAnniversaryName(sub.channelName || "채널", GIFT_EXPIRE_NAME_MAX)} 구독권 ${when.left > 0 ? `만료 ${when.left}일 전` : "오늘 만료"}`,
          body: `선물받은 ${tier > 0 ? `${tier}티어 ` : ""}구독권을 ${month}월 ${date}일까지 쓸 수 있습니다`,
          fullBody: true, // 낱말 가운데서 줄이 끊기지 않게
          image: /^https:\/\//.test(image) ? `${image}${image.includes("?") ? "&" : "?"}type=f120_120_na` : "",
          at: 0,
          url: `https://chzzk.naver.com/${id}`,
        },
      }];
    }).sort((x, y) => y.until - x.until).map(({ entry }) => entry);
  }

  // ── 편성표 일정 ─────────────────────────────────────────────────────────
  // 편성표 일정 실측(program-schedules): { seq, scheduleDate: "2026-11-14 21:00:00"(KST), scheduleTitle,
  //   channel: { channelId, channelName, channelImageUrl, openLive }, watchParty: { watchPartyChannels: [] } }.
  function scheduleStartMs(text) {
    const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(String(text || ""));
    if (!m) return NaN;
    const [, y, mo, d, h, mi, sec] = m.map((v) => Number(v || 0));
    return Date.UTC(y, mo - 1, d, h, mi, sec) - KST_MS;
  }
  // 대상 채널 id 묶음. favnotify = 즐겨찾기 ∪ 치지직 알림 켠 팔로잉.
  function scheduleTargetIds(settings, { followings = [], favorites = [], groups = [] } = {}) {
    const fav = new Set(favorites.map(String));
    const notify = new Set(followings.filter((ch) => ch?.notification === true).map((ch) => String(ch.channelId)));
    switch (settings.scheduleTarget) {
      case "all":
        return new Set(followings.map((ch) => String(ch?.channelId || "")).filter(Boolean));
      case "notify":
        return notify;
      case "favorite":
        return fav;
      case "groups": {
        const picked = new Set(settings.scheduleGroups);
        return new Set(groups.filter((g) => picked.has(g?.id)).flatMap((g) => g.channelIds || []).map(String));
      }
      default:
        return new Set([...fav, ...notify]);
    }
  }
  // 일정 → 대상 채널과 맞는 것만. 진행 채널이 아니어도 같이보기 채널이면 그 채널로 알린다.
  //   지난 일정(시작 10분 지남)은 뺀다. 같은 일정이 여러 묶음에 겹쳐 와도 한 번만.
  function matchSchedules({ items, ids, now = Date.now() }) {
    const out = [];
    const seen = new Set();
    for (const item of Array.isArray(items) ? items : []) {
      const start = scheduleStartMs(item?.scheduleDate);
      if (!Number.isFinite(start) || start < now - 10 * 60000 || item?.seq == null) continue;
      const host = item.channel || {};
      const party = Array.isArray(item.watchParty?.watchPartyChannels) ? item.watchParty.watchPartyChannels : [];
      const candidates = [{ ch: host, party: false }, ...party.map((ch) => ({ ch, party: true }))];
      const hit = candidates.find(({ ch }) => /^[0-9a-f]{32}$/i.test(String(ch?.channelId || "")) && ids.has(String(ch.channelId)));
      if (!hit) continue;
      const key = `${item.seq}:${hit.ch.channelId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const image = String(hit.ch.channelImageUrl || "");
      out.push({
        seq: String(item.seq),
        start,
        channelId: String(hit.ch.channelId),
        name: String(hit.ch.channelName || "채널"),
        image: /^https:\/\//.test(image) ? `${image}${image.includes("?") ? "&" : "?"}type=f120_120_na` : "",
        title: String(item.scheduleTitle || ""),
        watchParty: hit.party,
      });
    }
    return out.sort((a, b) => a.start - b.start);
  }
  function scheduleWhenText(start, now = Date.now()) {
    const day = kstDay(start);
    const hm = new Date(start + KST_MS).toISOString().slice(11, 16);
    if (day === kstDay(now)) return `오늘 ${hm}`;
    if (day === kstDay(now + DAY_MS)) return `내일 ${hm}`;
    const d = new Date(start + KST_MS);
    return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${hm}`;
  }
  // 카드는 나중에 넣은 것이 맨 앞 → 늦게 시작하는 일정을 먼저 넣어 가장 가까운 일정이 앞에 보이게 한다.
  function scheduleFoundEntries(matched, now = Date.now()) {
    return [...matched].sort((a, b) => b.start - a.start).map((m) => ({
      id: `sched:${m.seq}:${m.channelId}:found`,
      source: "schedule",
      kind: "found",
      channelId: m.channelId,
      label: "편성표 · 새 일정",
      title: `📅 ${m.name} · ${scheduleWhenText(m.start, now)}`,
      body: m.watchParty ? `같이보기 · ${m.title}` : m.title,
      image: m.image,
      at: 0,
      url: `https://chzzk.naver.com/${m.channelId}`,
    }));
  }
  function scheduleSoonEntries(matched, minutes, now = Date.now()) {
    return [...matched]
      .filter((m) => m.start - now <= minutes * 60000 && m.start - now > -2 * 60000)
      .sort((a, b) => b.start - a.start)
      .map((m) => {
        const left = Math.ceil((m.start - now) / 60000);
        return {
          id: `sched:${m.seq}:${m.channelId}:soon`,
          source: "schedule",
          kind: "soon",
          channelId: m.channelId,
          label: "편성표 · 곧 시작",
          title: `⏰ ${m.name} · ${left > 0 ? `${left}분 뒤 시작` : "지금 시작"}`,
          body: m.watchParty ? `같이보기 · ${m.title}` : m.title,
          image: m.image,
          at: 0,
          url: `https://chzzk.naver.com/live/${m.channelId}`,
        };
      });
  }

  // ── 피버타임 시작 ───────────────────────────────────────────────────────
  // list = [{ id, roundId, item: 라이브 목록 항목 }](feverTime.js). 카드 id 에 회차를 넣어 레벨이 오르거나 다른 탭이
  //   다시 확인해도 한 번만 뜬다. 이미 진행 중이던 것(kind "ongoing")도 id 가 같아 한 회차에 카드는 하나다. 본문은 방송 제목이다.
  function feverEntries(list, now = Date.now(), kind = "start") {
    return list.map(({ id, roundId, item }) => {
      const image = String(item?.channelImageUrl || "");
      return {
        id: `fever:${id}:${roundId || now}`,
        source: "fever",
        kind,
        channelId: id,
        roundId: String(roundId || ""),
        label: "피버타임",
        title: `🔥 ${String(item?.channelName || "채널")} 피버타임 ${kind === "ongoing" ? "진행 중" : "시작"}`,
        body: String(item?.title || ""),
        image: /^https:\/\//.test(image) ? `${image}${image.includes("?") ? "&" : "?"}type=f120_120_na` : "",
        at: now,
        url: `https://chzzk.naver.com/live/${id}`,
      };
    });
  }

  // 방향 값은 나타날 때나 사라질 때나 움직이는 쪽을 뜻한다. 'down' 은 어느 쪽이든 위에서 아래로 움직인다.
  function animationFrames(enter, exit, phase) {
    const exiting = phase === "exit";
    const kind = exiting ? exit : enter;
    if (kind === "none") return null;
    const [x, y] = ENTER_OFFSETS[kind] || [0, 0];
    // 표는 나타날 때의 출발 위치라, 사라질 때의 도착 위치는 부호가 반대다.
    const sign = exiting ? -1 : 1;
    const shape = EFFECT_SHAPES[kind] || {};
    // 자리는 transform 이 맡고 있어 translate·scale 로 따로 움직인다. 보이는 쪽 투명도는 비워 두어
    // 겹친 뒤 카드의 현재 투명도에서 이어지게 한다.
    const hidden = { opacity: 0, translate: `${x * sign}px ${y * sign}px`, ...shape.hidden };
    const shown = { translate: "0px 0px", ...shape.shown };
    const middle = shape.middle
      ? [{ translate: "0px 0px", ...shape.middle.frame, offset: exiting ? 1 - shape.middle.offset : shape.middle.offset }]
      : [];
    return exiting ? [shown, ...middle, hidden] : [hidden, ...middle, shown];
  }

  // 겹친 카드(최신이 맨 앞)와 펼친 목록의 자리. 카드 높이만 받아 계산한다.
  function layoutStack({ heights, expanded, direction, availableHeight, clearHeight = 0 }) {
    if (!expanded) {
      const front = heights[0] || 0;
      return {
        cards: heights.map((_, depth) => ({
          y: direction * depth * PEEK_PX,
          scale: 1 - Math.min(depth, 3) * 0.05,
          opacity: depth > 2 ? 0 : 1 - depth * 0.15,
          height: front,
          visible: depth <= 2,
        })),
        height: front + Math.min(heights.length - 1, 2) * PEEK_PX,
        scroll: false,
        contentHeight: 0,
        viewHeight: 0,
        clearY: null,
      };
    }
    let used = 0;
    const cards = heights.map((height) => {
      const card = { y: direction * used, scale: 1, opacity: 1, height, visible: true };
      used += height + GAP_PX;
      return card;
    });
    const contentHeight = Math.max(0, used - GAP_PX);
    const clearSpace = clearHeight ? clearHeight + GAP_PX : 0;
    const viewHeight = availableHeight - clearSpace;
    if (contentHeight <= viewHeight) {
      return { cards, height: used + clearHeight, scroll: false, contentHeight, viewHeight: 0, clearY: clearHeight ? direction * used : null };
    }
    // 화면을 넘으면 카드만 스크롤하고 모두 지우기는 그 끝에 고정한다.
    return {
      cards,
      height: viewHeight + clearSpace,
      scroll: true,
      contentHeight,
      viewHeight,
      clearY: clearHeight ? direction * (viewHeight + GAP_PX) : null,
    };
  }

  function relativeTime(at, now) {
    if (!at) return "";
    const minutes = Math.floor((now - at) / 60000);
    if (minutes < 1) return "방금";
    if (minutes < 60) return `${minutes}분 전`;
    if (minutes < 1440) return `${Math.floor(minutes / 60)}시간 전`;
    return `${Math.floor(minutes / 1440)}일 전`;
  }

  const BELL_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/><path d="M3.3 15.3A1 1 0 0 0 4 17h16a1 1 0 0 0 .7-1.7C19.4 14 18 12.5 18 8A6 6 0 0 0 6 8c0 4.5-1.4 6-2.7 7.3"/></svg>';
  const CLOSE_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';
  const SAMPLES = [
    { title: "테스트 알림 3", body: "가장 최근 소식이 맨 앞에 옵니다. 마우스를 올리면 펼쳐집니다.", label: "테스트" },
    { title: "테스트 알림 2", body: "패널에서 위치와 효과를 바꾸면 바로 반영됩니다.", label: "테스트" },
    { title: "테스트 알림 1", body: "적용을 누르면 저장하고, 취소하면 되돌립니다.", label: "테스트" },
  ];
  // 테스트 패널에서 고르는 카드 종류. 채널 이름은 지어낸 값이다.
  const FEVER_SAMPLES = ["치즈냥이", "라쿤상점", "별빛우체국"].map((name) => ({ title: `🔥 ${name} 피버타임 시작`, body: "방송 제목이 여기에 보입니다.", label: "피버타임" }));
  const LAB_KINDS = [["basic", "기본"], ["fever", "피버타임"]];
  const LAB_CORNERS = [["top-left", "왼쪽 위"], ["top-right", "오른쪽 위"], ["bottom-left", "왼쪽 아래"], ["bottom-right", "오른쪽 아래"]];
  // 값, 버튼 글자, 전체 이름. 패널 폭에 다섯 칸으로 들어가도록 글자를 줄이고 전체 이름은 탭과 말풍선에 쓴다.
  const LAB_DIRECTIONS = [["down", "↓", "위 → 아래"], ["up", "↑", "아래 → 위"], ["right", "→", "왼쪽 → 오른쪽"], ["left", "←", "오른쪽 → 왼쪽"]];
  const LAB_ENTERS = [...LAB_DIRECTIONS, ["fade", "페이드", "페이드 인"], ["zoom", "확대", "확대"], ["pop", "튕김", "튕김"], ["unfold", "펼치기", "펼치기"], ["blur", "흐림", "흐림"], ["none", "없음", "효과 없음"]];
  const LAB_EXITS = [...LAB_DIRECTIONS, ["fade", "페이드", "페이드 아웃"], ["zoom", "축소", "축소"], ["pop", "튕김", "튕김"], ["unfold", "접기", "접기"], ["blur", "흐림", "흐림"], ["none", "없음", "효과 없음"]];
  const LAB_TIMES = [...EFFECT_PRESETS.map((ms) => [String(ms), `${ms / 1000}초`]), ["custom", "커스텀"]];
  const LAB_MODES = [["sequence", "차례로"], ["together", "한꺼번에"]];
  const LAB_VIEWS = [["real", "실제"], ["clear", "보기 쉽게"]];
  const LAB_VIEW_HINTS = Object.freeze({
    real: "실제 알림과 같은 순서와 간격입니다. 먼저 온 뒤쪽 카드부터 사라집니다.",
    clear: "효과가 끝난 뒤 다음 카드가 움직이고, 맨 앞 카드부터 사라집니다.",
  });

  // 탭끼리 차례를 지키는 Web Locks. 일은 잠금 콜백 안에서 시작하고, 결과는 바깥 변수로 넘긴다.
  // ⚠ Firefox 콘텐츠 스크립트: 확장 쪽 함수를 콜백으로 넘기면 페이지의 LockManager 가 그 결과를 열어 보지 못해
  //   'Permission denied to access property "then"' 으로 locks.request 가 실패했다(1 을 돌려줘도 같음). 그래서 고른
  //   소식을 카드 목록에 넣지 못해 실제 소식은 하나도 뜨지 않았다(테스트 카드는 이 경로를 거치지 않아 떴다).
  //   헤드리스 Firefox 실측: 콜백을 exportFunction 으로 페이지에 내보내고, 페이지 쪽 Promise 를 돌려주면 일이 끝날
  //   때까지 잠금을 쥔 채 성공한다. Chrome 에는 cloneInto·exportFunction 이 없어 예전처럼 그대로 넘긴다.
  function lockCallback(fn) {
    return typeof exportFunction === "function" ? exportFunction(fn, window) : fn;
  }

  function lockHold(promise) {
    const page = typeof exportFunction === "function" ? globalThis.window?.wrappedJSObject : null;
    if (typeof page?.Promise !== "function") return promise;
    return new page.Promise(exportFunction((resolve) => {
      promise.then(() => resolve(), () => resolve());
    }, window));
  }

  async function lockedRun(name, task) {
    const locks = globalThis.navigator?.locks;
    if (!locks) return task();
    let result;
    let failure = null;
    await locks.request(name, lockCallback(() => lockHold((async () => {
      try {
        result = await task();
      } catch (error) {
        failure = error ?? new Error("lock task failed");
      }
    })())));
    if (failure) throw failure;
    return result;
  }

  async function defaultFetchJson(url) {
    const response = await fetch(url, { credentials: "include" });
    return response.json();
  }

  // openPanel(entry): '소식 창 열기'를 고르면 부를 함수.
  // navigate(url): 페이지를 다시 읽지 않고 옮겼으면 true 를 돌려주는 함수(치지직 안 주소).
  // onOpen(entry): 카드를 눌러 소식을 열었을 때 부를 함수.
  // 방제·카테고리 변경(liveChangeStore.js): loadLiveList() → 팔로잉 라이브 목록(1분 안에 받은 것이면 그대로),
  //   loadLiveOpenDate(채널) → 방송 시작 시각(ms, 모르면 0), accountId() → 계정 해시, liveHistoryOn() → 수신함
  //   '방송 변경' 탭이 켜져 있는가(토스트를 꺼도 기록은 남긴다). 팔로잉 라이브 목록 한 번으로 모든 채널을 보므로
  //   멀티뷰 시청 화면에서도 같은 주기로 확인하고 토스트를 띄운다(칸마다 따로 묻지 않는다).
  // watchingChannels(): 이 탭에서 보고 있는 라이브 채널들. 그 채널의 피버타임은 치지직이 이미 화면에 알려 띄우지 않는다.
  function create({ openPanel, navigate, onOpen, loadFollowings = null, loadSchedules = null, loadLiveList = null, loadLiveOpenDate = null, accountId = null, liveHistoryOn = null, watchingChannels = null, storage = chrome.storage, fetchJson = defaultFetchJson, timeRefreshMs = TIME_REFRESH_MS, session, path = () => location.pathname }) {
    let savedSettings = normalizeSettings(null);
    let settings = savedSettings; // 테스트 패널을 쓰는 동안에는 저장값 위에 패널 값을 얹은 것
    let root = null;
    let scroller = null;
    let track = null;
    let clearButton = null;
    let lab = null;
    let labDraft = null;
    let labTimers = [];
    let arrivalQueue = []; // 차례로 띄울 차례를 기다리는 소식
    let arrivalTimer = 0;
    let labView = "real";
    let labKind = "basic";
    let labEffectTab = "enter";
    let clearing = false; // 모두 지우기를 차례로 재생하는 동안에는 남은 카드의 자리를 옮기지 않는다
    let pendingTestAt = 0;
    let items = []; // 최신이 앞
    let sharedOverflow = 0;
    let labOverflow = 0;
    let lastShared = null;
    const dismissed = new Set(); // 이 탭에서 닫은 카드. 늦게 도착한 저장소 신호로 되살아나지 않게 한다
    // 닫은 카드의 판(rev). 방송 변경 카드는 같은 id 로 고쳐 쓰므로, 닫은 뒤 다시 고쳐지면(rev 가 다르면) 다시 띄운다.
    const dismissedRev = new Map();
    let expanded = false;
    let timersPaused = false;
    let wasHidden = document.hidden;
    let returnedAt = Date.now();
    let timeTicker = 0;
    let inboxTimer = 0;
    let inboxBusy = false;
    let dropsBusy = false;

    const reducedMotion = () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

    function animate(element, phase, done) {
      const frames = reducedMotion() ? null : animationFrames(settings.enter, settings.exit, phase);
      if (!frames || !element.animate) {
        done?.();
        return;
      }
      const exiting = phase === "exit";
      // 끝난 모습을 유지해야 카드를 지우기 전 한순간 제자리로 돌아와 깜빡이지 않는다.
      const animation = element.animate(frames, {
        duration: settings.effectMs,
        easing: exiting ? EASE_EXIT : EASE_ENTER,
        fill: exiting ? "forwards" : "none",
      });
      animation.onfinish = () => done?.();
      animation.oncancel = () => done?.();
    }

    function fullscreenHost() {
      const element = document.fullscreenElement;
      return element && element.tagName !== "VIDEO" ? element : null;
    }

    function ensureRoot() {
      if (!root) {
        root = document.createElement("div");
        root.className = "cheese-news-toast-stack";
        root.setAttribute("role", "status");
        root.setAttribute("aria-label", "새 소식 알림");
        scroller = document.createElement("div");
        scroller.className = "cheese-news-toast-scroll";
        track = document.createElement("div");
        track.className = "cheese-news-toast-track";
        scroller.appendChild(track);
        root.appendChild(scroller);
        root.addEventListener("mouseenter", () => setExpanded(true));
        root.addEventListener("mouseleave", () => setExpanded(false));
        root.addEventListener("focusin", () => setExpanded(true));
        root.addEventListener("focusout", (event) => {
          if (root.contains(event.relatedTarget)) return;
          // 닫기(X)를 누르면 그 버튼에 포커스가 가고, 카드가 사라질 때 relatedTarget 없이 focusout 이 온다.
          // 마우스가 아직 스택 위에 있으면 펼친 채 둬야 이어서 하나씩 닫을 수 있다(접기는 mouseleave 가 맡는다).
          if (root.matches(":hover")) return;
          setExpanded(false);
        });
        clearButton = document.createElement("button");
        clearButton.type = "button";
        clearButton.className = "cheese-news-toast-clear";
        clearButton.textContent = "모두 지우기";
        clearButton.addEventListener("click", () => {
          const real = items.filter((item) => !item.entry.test);
          // 차례를 기다리는 소식도 함께 지운다. 남겨 두면 지운 뒤에 나타난다.
          const ids = new Set([...real.map((item) => item.entry.id), ...arrivalQueue.map((entry) => entry.id)]);
          ids.forEach((id) => dismissed.add(id));
          clearArrivals();
          if (settings.arrival === "sequence") clearInTurn();
          else [...items].forEach(dropCard);
          sharedOverflow = 0;
          labOverflow = 0;
          void mutateShared((shared) => {
            const rest = shared.items.filter((card) => !ids.has(card.entry.id));
            return rest.length === shared.items.length && !shared.overflow ? shared : { items: rest, overflow: 0 };
          });
        });
        root.appendChild(clearButton);
      }
      const host = fullscreenHost() || document.body;
      if (root.parentElement !== host) host.appendChild(root);
      root.classList.toggle("is-bottom", settings.vertical === "bottom");
      root.classList.toggle("is-left", settings.x < 50);
      root.classList.toggle("is-fullscreen", Boolean(fullscreenHost()));
      root.style.setProperty("--cheese-news-toast-x", String(settings.x / 100));
      return root;
    }

    function layout() {
      if (!root || clearing) return;
      const direction = settings.vertical === "bottom" ? -1 : 1;
      const showClear = expanded && items.length >= 2;
      const placed = layoutStack({
        // ⚠ 겹친 뒤 카드의 판은 앞 카드 높이로 늘어나 있어, 판이 아니라 내용으로 잰다.
        heights: items.map((item) => item.main.offsetHeight + CARD_BORDER_PX),
        expanded,
        direction,
        availableHeight: Math.max(120, window.innerHeight - VIEWPORT_MARGIN_PX),
        clearHeight: showClear ? 28 : 0,
      });
      items.forEach((item, index) => {
        const place = placed.cards[index];
        item.card.style.transform = `translateY(${place.y}px) scale(${place.scale})`;
        item.card.style.opacity = String(place.opacity);
        item.card.style.height = `${place.height}px`;
        item.card.style.zIndex = String(items.length - index);
        item.card.style.visibility = place.visible ? "" : "hidden";
        item.card.classList.toggle("is-behind", !expanded && index > 0);
      });
      root.style.height = `${placed.height}px`;
      const startsScrolling = placed.scroll && !root.classList.contains("is-scroll");
      root.classList.toggle("is-scroll", placed.scroll);
      scroller.style.height = placed.scroll ? `${placed.viewHeight}px` : "";
      track.style.height = placed.scroll ? `${placed.contentHeight}px` : "";
      // 가장 최근 소식(모서리 쪽 끝)부터 보이게 한다.
      if (startsScrolling) scroller.scrollTop = direction < 0 ? scroller.scrollHeight : 0;
      clearButton.hidden = !showClear;
      if (showClear) clearButton.style.transform = `translateY(${placed.clearY}px)`;
      const overflow = sharedOverflow + labOverflow;
      items.forEach((item, index) => {
        item.more.hidden = index !== 0 || !overflow;
        item.more.textContent = index === 0 && overflow ? `외 ${overflow}건` : "";
      });
    }

    function startTimer(item) {
      if (!item.remaining || timersPaused || item.timer) return;
      item.startedAt = Date.now();
      item.timer = setTimeout(() => {
        item.timer = 0;
        remove(item);
      }, item.remaining);
    }

    function stopTimer(item) {
      if (!item.timer) return;
      clearTimeout(item.timer);
      item.timer = 0;
      item.remaining = Math.max(500, item.remaining - (Date.now() - item.startedAt));
    }

    function syncTimers() {
      timersPaused = expanded || document.hidden;
      items.forEach(timersPaused ? stopTimer : startTimer);
    }

    function refreshTimes() {
      const now = Date.now();
      items.forEach((item) => {
        const text = relativeTime(item.entry.at, now);
        if (item.time.textContent !== text) item.time.textContent = text;
      });
    }

    // 카드가 있는 동안만 돈다. 숨은 탭은 돌아올 때 한 번에 맞춘다.
    function syncTimeTicker() {
      if (items.length && !timeTicker) {
        timeTicker = setInterval(() => {
          if (!document.hidden) refreshTimes();
        }, timeRefreshMs);
      } else if (!items.length && timeTicker) {
        clearInterval(timeTicker);
        timeTicker = 0;
      }
    }

    function setExpanded(next) {
      if (expanded === next) return;
      expanded = next;
      root?.classList.toggle("is-expanded", expanded);
      refreshTimes();
      layout();
      syncTimers();
    }

    function dropRoot() {
      root?.remove();
      root = null;
      scroller = null;
      track = null;
    }

    // 이 탭의 화면에서만 뺀다. 목록에서도 빼려면 remove 를 쓴다.
    function dropCard(item) {
      const index = items.indexOf(item);
      if (index < 0) return;
      items.splice(index, 1);
      stopTimer(item);
      // ⚠ 카드 틀은 overflow: hidden 이라 안쪽 판을 움직이면 틀 밖으로 나간 부분이 잘린다.
      animate(item.card, "exit", () => item.card.remove());
      syncTimeTicker();
      if (items.length === 0) {
        labOverflow = 0;
        setExpanded(false);
        // 사라지는 애니메이션이 끝난 뒤 비운다.
        setTimeout(() => {
          if (!items.length) {
            dropRoot();
          }
        }, settings.effectMs + 40);
      }
      layout();
    }

    // 모두 지우기(차례로): 오래된 카드부터 화면에 보이는 카드만 효과로 지운다. 스크롤 밖 카드까지 기다리면 오래 걸린다.
    // ⚠ 저장소 신호가 먼저 오면 카드가 한꺼번에 지워지므로 목록에서 먼저 빼고, 끝날 때까지 자리를 그대로 둔다.
    function clearInTurn() {
      const area = root?.classList.contains("is-scroll")
        ? scroller.getBoundingClientRect()
        : { top: 0, bottom: window.innerHeight };
      const inView = (item) => {
        const rect = item.card.getBoundingClientRect();
        return rect.bottom > area.top && rect.top < area.bottom;
      };
      const targets = [...items];
      const visible = targets.filter(inView).reverse();
      targets.forEach(stopTimer);
      targets.filter((item) => !visible.includes(item)).forEach((item) => item.card.remove());
      items = [];
      syncTimeTicker();
      clearing = true;
      clearButton.hidden = true;
      visible.forEach((item, index) => {
        setTimeout(() => animate(item.card, "exit", () => item.card.remove()), index * settings.arrivalGapMs);
      });
      const finishAt = Math.max(0, visible.length - 1) * settings.arrivalGapMs + settings.effectMs + 40;
      setTimeout(() => {
        clearing = false;
        if (items.length) {
          layout();
          syncTimers();
          return;
        }
        setExpanded(false);
        dropRoot();
      }, finishAt);
    }

    function remove(item) {
      dropCard(item);
      if (item.entry.test) return Promise.resolve();
      dismissed.add(item.entry.id);
      dismissedRev.set(item.entry.id, item.entry.rev);
      return dropShared(new Set([item.entry.id]));
    }

    function onActivate(item) {
      const { entry } = item;
      if (settings.click === "none" || entry.test) return;
      onOpen?.(entry); // 현재 탭 이동으로 페이지를 떠나기 전에 기록한다
      if (settings.click === "panel") openPanel?.(entry);
      else if (entry.url && settings.click === "current") {
        // 페이지를 떠나면 저장이 끊길 수 있어, 목록에서 뺀 뒤에 옮긴다. 돌아왔을 때 누른 카드가 되살아나지 않는다.
        if (navigate?.(entry.url) !== true) {
          void remove(item).finally(() => location.assign(entry.url));
          return;
        }
      } else if (entry.url) window.open(entry.url, "_blank", "noopener");
      remove(item);
    }

    function buildCard(entry, remaining) {
      const card = document.createElement("article");
      card.className = "cheese-news-toast-card";
      const inner = document.createElement("div");
      inner.className = "cheese-news-toast-inner";
      const main = document.createElement("button");
      main.type = "button";
      main.className = "cheese-news-toast-main";

      const icon = document.createElement("span");
      icon.className = "cheese-news-toast-icon";
      if (/^https:\/\//.test(entry.image || "")) {
        const image = document.createElement("img");
        image.src = entry.image;
        image.alt = "";
        image.addEventListener("error", () => {
          image.remove();
          icon.innerHTML = BELL_SVG;
        });
        icon.appendChild(image);
      } else {
        icon.innerHTML = BELL_SVG;
      }

      const text = document.createElement("span");
      text.className = "cheese-news-toast-text";
      const meta = document.createElement("span");
      meta.className = "cheese-news-toast-meta";
      const label = document.createElement("span");
      label.textContent = entry.label || "";
      const time = document.createElement("span");
      time.textContent = relativeTime(entry.at, Date.now());
      const more = document.createElement("span");
      more.className = "cheese-news-toast-more";
      more.hidden = true;
      meta.append(label, time, more);
      const title = document.createElement("strong");
      title.textContent = entry.title || "";
      const body = document.createElement("span");
      body.className = entry.fullBody ? "cheese-news-toast-body is-full" : "cheese-news-toast-body";
      body.textContent = entry.body || "";
      text.append(meta, title, body);
      main.append(icon, text);

      const close = document.createElement("button");
      close.type = "button";
      close.className = "cheese-news-toast-close";
      close.setAttribute("aria-label", "닫기");
      close.innerHTML = CLOSE_SVG;

      inner.append(main, close);
      card.appendChild(inner);

      // 테스트 카드는 패널에서 위치를 옮겨 보는 동안 사라지면 안 된다.
      const item = { entry, card, inner, main, more, time, label, title, body, remaining: entry.test ? 0 : remaining ?? settings.duration * 1000, timer: 0, startedAt: 0 };
      main.addEventListener("click", () => onActivate(item));
      close.addEventListener("click", () => remove(item));
      return item;
    }

    function show(entries, { remainingById = null, quiet = false } = {}) {
      if (!entries.length) return;
      ensureRoot();
      // 오래된 것부터 넣어 가장 최근 소식이 맨 앞에 오게 한다.
      [...entries].sort((a, b) => (a.at || 0) - (b.at || 0)).forEach((entry) => {
        const item = buildCard(entry, remainingById?.get(entry.id));
        track.appendChild(item.card);
        items.unshift(item);
        if (!quiet) animate(item.card, "enter");
      });
      // 실제 카드는 목록에 넣을 때 개수를 맞춘다. 여기서는 테스트 카드만 맞춘다.
      while (settings.max && items.length > settings.max) {
        const oldest = [...items].reverse().find((item) => item.entry.test);
        if (!oldest) break;
        items.splice(items.indexOf(oldest), 1);
        stopTimer(oldest);
        oldest.card.remove();
        labOverflow += 1;
      }
      syncTimeTicker();
      layout();
      syncTimers();
    }

    // 카드 목록은 저장소 한 곳에 두고 모든 치지직 탭이 같은 목록을 그린다. 한 탭에서 닫으면 모든 탭에서 사라지고,
    // 페이지를 옮기거나 뒤로 가도 저장소에 있는 대로 다시 그리므로 겹치거나 닫은 카드가 돌아오지 않는다.
    function normalizeShared(raw) {
      const list = Array.isArray(raw?.items) ? raw.items : [];
      return {
        items: list.filter((card) => typeof card?.entry?.id === "string" && (!card.entry.url || /^https:\/\//.test(card.entry.url))),
        overflow: Math.max(0, Number(raw?.overflow) || 0),
      };
    }

    // fn 은 지금 목록을 받아 새 목록을 돌려준다. 바뀌지 않았으면 받은 값을 그대로 돌려준다.
    function mutateShared(fn) {
      return Promise.resolve(withLock(async () => {
        const data = await storage.local.get(CARDS_KEY);
        const current = normalizeShared(data?.[CARDS_KEY]);
        const next = fn(current);
        if (next !== current) await storage.local.set({ [CARDS_KEY]: next });
        return next;
      })).catch(() => null);
    }

    function dropShared(ids) {
      return mutateShared((shared) => {
        const rest = shared.items.filter((card) => !ids.has(card.entry.id));
        if (rest.length === shared.items.length) return shared;
        return { items: rest, overflow: rest.length ? shared.overflow : 0 };
      });
    }

    const watchingIds = () => new Set((watchingChannels?.() || []).map((id) => String(id).toLowerCase()));

    const heldForFullscreen = () =>
      Boolean(document.fullscreenElement) && (settings.fullscreen === "after" || !fullscreenHost());

    // 저장된 목록에 맞춰 이 탭의 카드를 고친다. 보이지 않는 탭은 효과 없이 맞춰 두어, 돌아왔을 때 이미 떠 있다.
    function syncCards(raw, { quiet = false } = {}) {
      lastShared = normalizeShared(raw);
      sharedOverflow = lastShared.overflow;
      const ids = new Set(lastShared.items.map((card) => card.entry.id));
      items.filter((item) => !item.entry.test && !ids.has(item.entry.id)).forEach(dropCard);
      arrivalQueue = arrivalQueue.filter((entry) => ids.has(entry.id));
      if (!settings.enabled || heldForFullscreen()) {
        clearArrivals(); // 목록에는 남아 있어, 전체 화면이 끝나면 다시 고른다
        layout();
        return;
      }
      // 같은 id 로 고쳐 쓴 카드(방송 변경): 떠 있는 카드의 글을 바꾸고 표시 시간을 처음부터 다시 센다.
      const sharedById = new Map(lastShared.items.map((card) => [card.entry.id, card.entry]));
      let revised = false;
      for (const item of items) {
        const next = sharedById.get(item.entry.id);
        if (!next || item.entry.test || next.rev == null || next.rev === item.entry.rev) continue;
        reviseCard(item, next);
        revised = true;
      }
      arrivalQueue = arrivalQueue.map((entry) => sharedById.get(entry.id) || entry);
      const watching = watchingIds();
      for (const { entry } of lastShared.items) {
        // 다른 탭이 띄운 카드라도 이 탭에서 보고 있는 방송이면 띄우지 않는다. 다른 방송으로 옮긴 뒤에도 늦게 뜨지 않게 적어 둔다.
        if (entry.source === "fever" && watching.has(entry.channelId)) dismissed.add(entry.id);
      }
      const present = new Set([...items, ...arrivalQueue.map((entry) => ({ entry }))].map((item) => item.entry.id));
      const added = lastShared.items.map((card) => card.entry).filter((entry) =>
        !present.has(entry.id) &&
        (!dismissed.has(entry.id) || (entry.rev != null && dismissedRev.get(entry.id) !== entry.rev)));
      if (revised) syncTimers();
      if (!added.length) {
        layout();
        return;
      }
      if (quiet || document.hidden) {
        flushArrivals();
        show(added, { quiet: true });
      } else if (settings.arrival === "together") {
        show(added);
      } else {
        queueArrivals(added);
      }
    }

    function reviseCard(item, entry) {
      item.entry = entry;
      item.label.textContent = entry.label || "";
      item.title.textContent = entry.title || "";
      item.body.textContent = entry.body || "";
      item.time.textContent = relativeTime(entry.at, Date.now());
      if (item.timer) {
        clearTimeout(item.timer);
        item.timer = 0;
      }
      item.remaining = settings.duration * 1000;
    }

    // 한 번에 받은 소식을 간격을 두고 하나씩 띄운다. 오래된 소식부터 들어와 가장 최근 소식이 맨 앞에 쌓인다.
    function queueArrivals(entries) {
      const sorted = [...entries].sort((x, y) => (x.at || 0) - (y.at || 0));
      if (!arrivalTimer && !arrivalQueue.length) show([sorted.shift()]);
      arrivalQueue.push(...sorted);
      scheduleArrival();
    }

    function scheduleArrival() {
      if (arrivalTimer || !arrivalQueue.length) return;
      arrivalTimer = setTimeout(() => {
        arrivalTimer = 0;
        // 기다리는 사이 탭을 떠났으면 돌아왔을 때 이미 떠 있도록 한꺼번에 맞춘다.
        if (document.hidden) {
          flushArrivals();
          return;
        }
        show([arrivalQueue.shift()]);
        scheduleArrival();
      }, settings.arrivalGapMs);
    }

    function flushArrivals() {
      const waiting = arrivalQueue;
      clearArrivals();
      if (waiting.length) show(waiting, { quiet: true });
    }

    function clearArrivals() {
      clearTimeout(arrivalTimer);
      arrivalTimer = 0;
      arrivalQueue = [];
    }

    async function resyncFromStorage(options) {
      try {
        const data = await storage.local.get(CARDS_KEY);
        syncCards(data?.[CARDS_KEY], options);
      } catch {}
    }

    // 페이지를 새로 읽을 때 부른다. 모든 탭을 닫아 저장소에 남은 옛 카드는 '돌아왔을 때' 시간으로 거른다.
    // '계속'은 닫을 때까지 남는 설정이라 거르지 않는다.
    async function loadShared() {
      const now = Date.now();
      const windowMs = settings.returnMin * 60000;
      const next = await mutateShared((shared) => {
        if (!settings.enabled) return shared.items.length ? { items: [], overflow: 0 } : shared;
        if (settings.duration === 0) return shared;
        const rest = shared.items.filter((card) => now - (Number(card.sharedAt) || 0) <= windowMs);
        return rest.length === shared.items.length ? shared : { items: rest, overflow: rest.length ? shared.overflow : 0 };
      });
      if (next) syncCards(next, { quiet: true });
    }

    function onPageHide() {
      closeLab();
      clearArrivals(); // 뒤로-앞으로 캐시에서 돌아오면 저장소대로 다시 맞춘다
    }

    function sampleEntry(sample, index, now) {
      return { ...sample, test: true, id: `test:${now}:${index}`, at: now - index * 60000 };
    }

    function clearLabTimers() {
      labTimers.forEach(clearTimeout);
      labTimers = [];
    }

    // 테스트 카드를 지웠다가 다시 띄워 사라지는 효과와 나타나는 효과를 보여 준다.
    // 차례로는 소식이 하나씩 도착할 때, 한꺼번에는 여러 소식을 한 번에 받았을 때의 모습이다.
    function replaySamples(phase = "both") {
      clearLabTimers();
      const after = (ms, task) => labTimers.push(setTimeout(task, ms));
      const together = settings.arrival === "together";
      // 실제: 먼저 온 카드의 시간이 먼저 끝나 뒤쪽부터 도착 간격대로 사라진다.
      // 보기 쉽게: 앞 카드의 효과가 끝난 뒤 다음 카드가 움직이고, 맨 앞부터 사라져 효과가 가려지지 않는다.
      const clearView = labView === "clear";
      const clearStep = settings.effectMs + LAB_STEP_GAP_MS;
      const step = clearView ? clearStep : settings.arrivalGapMs;
      const cards = labKind === "fever" ? FEVER_SAMPLES : SAMPLES;
      const samples = (now = Date.now()) => cards.map((sample, index) => sampleEntry(sample, index, now));
      const placeAll = () => show(samples(), { quiet: true });

      // 떠 있는 테스트 카드를 효과와 함께 내보내고, 다 나간 시각을 돌려준다.
      const leave = () => {
        const shown = items.filter((item) => item.entry.test);
        if (!shown.length) return 0;
        if (together) {
          after(0, () => shown.forEach(remove));
          return settings.effectMs + 80;
        }
        (clearView ? shown : [...shown].reverse()).forEach((item, index) => after(index * step, () => remove(item)));
        return (shown.length - 1) * step + settings.effectMs + 80;
      };
      // 오래된 소식부터 도착해 가장 최근 소식이 맨 앞에 쌓인다.
      const arrive = (startAt) => {
        if (together) {
          after(startAt, () => show(samples()));
          return;
        }
        [...cards.keys()].reverse().forEach((sampleIndex, order) => {
          after(startAt + order * step, () => show([sampleEntry(cards[sampleIndex], sampleIndex, Date.now())]));
        });
      };

      if (phase === "enter") {
        clearSamplesAtOnce();
        arrive(0);
      } else if (phase === "exit") {
        // 세 장이 다 떠 있는 데서 시작해 사라지는 효과만 보이고, 끝나면 효과 없이 되돌려 둔다.
        clearSamplesAtOnce();
        placeAll();
        after(leave() + LAB_STEP_GAP_MS, placeAll);
      } else {
        arrive(leave());
      }
    }

    // 고른 효과만 보이도록, 떠 있거나 사라지는 중인 테스트 카드를 효과 없이 바로 치운다.
    function clearSamplesAtOnce() {
      items.filter((item) => item.entry.test).forEach((item) => {
        items.splice(items.indexOf(item), 1);
        stopTimer(item);
        item.card.remove();
      });
      [...(track?.children || [])].forEach((card) => {
        if (!items.some((item) => item.card === card)) card.remove();
      });
      labOverflow = 0;
      syncTimeTicker();
    }

    function setDraft(patch, { replay = "" } = {}) {
      labDraft = { ...labDraft, ...patch };
      settings = normalizeSettings({ ...savedSettings, ...labDraft });
      if (root) ensureRoot();
      layout();
      reflectLab();
      if (replay) replaySamples(replay);
    }

    function reflectLab() {
      if (!lab) return;
      const corner = `${settings.vertical}-${settings.x < 50 ? "left" : "right"}`;
      const current = {
        corner,
        enter: settings.enter,
        exit: settings.exit,
        effectMs: settings.effectCustom ? "custom" : String(settings.effectMs),
        arrival: settings.arrival,
        labView,
        labKind,
      };
      lab.querySelectorAll("[data-lab-key]").forEach((button) => {
        const active = current[button.dataset.labKey] === button.dataset.labValue;
        button.classList.toggle("is-active", active);
        button.setAttribute("aria-checked", String(active));
      });
      const slider = lab.querySelector("input[type=range]");
      if (slider) slider.value = String(settings.x);
      const hint = lab.querySelector(".cheese-news-toast-lab-hint");
      if (hint) hint.textContent = LAB_VIEW_HINTS[labView];
      const fullName = (list, value) => list.find(([key]) => key === value)?.[2] || "";
      const tabText = { enter: `나타남: ${fullName(LAB_ENTERS, settings.enter)}`, exit: `사라짐: ${fullName(LAB_EXITS, settings.exit)}` };
      lab.querySelectorAll("[data-lab-tab]").forEach((tab) => {
        const active = tab.dataset.labTab === labEffectTab;
        tab.textContent = tabText[tab.dataset.labTab];
        tab.classList.toggle("is-active", active);
        tab.setAttribute("aria-selected", String(active));
      });
      lab.querySelectorAll("[data-lab-effects]").forEach((box) => {
        box.hidden = box.dataset.labEffects !== labEffectTab;
      });
      lab.querySelectorAll(".cheese-news-toast-lab-stepper").forEach((stepper) => {
        const key = stepper.dataset.labStepper;
        const ms = settings[key];
        stepper.hidden = key === "effectMs" ? !settings.effectCustom : settings.arrival !== "sequence";
        stepper.querySelector("output").textContent = formatTimeMs(ms);
        stepper.querySelector("input").value = String(ms);
        stepper.querySelectorAll("button").forEach((button) => {
          button.disabled = stepTimeMs(ms, Number(button.dataset.step)) === ms;
        });
      });
    }

    // 증감 버튼과 슬라이더. 끄는 동안에는 값만 바꾸고, 놓았을 때 그 시간으로 보여 준다.
    function buildLabStepper(key, label, patch, replay) {
      const stepper = document.createElement("div");
      stepper.className = "cheese-news-toast-lab-stepper";
      stepper.dataset.labStepper = key;
      const stepButton = (direction, text, action) => {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.step = String(direction);
        button.textContent = text;
        button.setAttribute("aria-label", `${label} ${action}`);
        button.addEventListener("click", () => {
          setDraft({ ...patch, [key]: stepTimeMs(settings[key], direction) }, { replay });
        });
        return button;
      };
      const slider = document.createElement("input");
      slider.type = "range";
      slider.min = String(EFFECT_MIN_MS);
      slider.max = String(EFFECT_MAX_MS);
      slider.step = String(EFFECT_STEP_MS);
      slider.setAttribute("aria-label", label);
      slider.addEventListener("input", () => setDraft({ ...patch, [key]: Number(slider.value) }));
      slider.addEventListener("change", () => replaySamples(replay));
      stepper.append(stepButton(-1, "−", "줄이기"), document.createElement("output"), stepButton(1, "+", "늘리기"), slider);
      return stepper;
    }

    function buildLab() {
      const panel = document.createElement("div");
      panel.className = "cheese-news-toast-lab";
      panel.setAttribute("role", "dialog");
      panel.setAttribute("aria-label", "토스트 알림 테스트");
      // 슬라이더를 방향키로 옮길 때 플레이어 단축키가 함께 동작하지 않게 한다.
      panel.addEventListener("keydown", (event) => {
        event.stopPropagation();
        if (event.key === "Escape") closeLab();
      });
      const title = document.createElement("strong");
      title.textContent = "토스트 알림 테스트";
      const hint = document.createElement("p");
      hint.textContent = "바꾸면 바로 반영됩니다. 적용을 눌러야 저장됩니다.";
      panel.append(title, hint);

      // showLabel 이 false 면 이름표 없이 버튼 칸만 만든다(탭이 이름표를 대신한다).
      const group = (name, key, options, onPick, { columns = options.length, showLabel = true } = {}) => {
        const seg = document.createElement("div");
        seg.className = "cheese-news-toast-lab-seg";
        seg.style.setProperty("--cheese-news-toast-lab-cols", String(columns));
        seg.setAttribute("role", "radiogroup");
        seg.setAttribute("aria-label", name);
        options.forEach(([value, text, full]) => {
          const button = document.createElement("button");
          button.type = "button";
          button.setAttribute("role", "radio");
          button.dataset.labKey = key;
          button.dataset.labValue = value;
          button.textContent = text;
          if (full) {
            button.title = full;
            button.setAttribute("aria-label", full);
          }
          button.addEventListener("click", () => onPick(value));
          seg.appendChild(button);
        });
        if (showLabel) {
          const label = document.createElement("span");
          label.className = "cheese-news-toast-lab-label";
          label.textContent = name;
          panel.appendChild(label);
        }
        panel.appendChild(seg);
        return seg;
      };
      group("카드 종류", "labKind", LAB_KINDS, (value) => {
        labKind = value;
        reflectLab();
        replaySamples("enter");
      });
      group("위치", "corner", LAB_CORNERS, (value) => {
        const [vertical, side] = value.split("-");
        setDraft({ vertical, x: side === "left" ? 0 : 100 });
      });
      const sliderRow = document.createElement("div");
      sliderRow.className = "cheese-news-toast-lab-slider";
      const slider = document.createElement("input");
      slider.type = "range";
      slider.min = "0";
      slider.max = "100";
      slider.step = "1";
      slider.setAttribute("aria-label", "토스트 좌우 위치");
      slider.addEventListener("input", () => setDraft({ x: Number(slider.value) }));
      const axis = (text) => {
        const span = document.createElement("span");
        span.textContent = text;
        return span;
      };
      sliderRow.append(axis("왼쪽"), slider, axis("오른쪽"));
      panel.appendChild(sliderRow);
      group("효과 보기", "labView", LAB_VIEWS, (value) => {
        labView = value;
        reflectLab();
        replaySamples("both");
      });
      const viewHint = document.createElement("p");
      viewHint.className = "cheese-news-toast-lab-hint";
      panel.appendChild(viewHint);
      const effectTabs = document.createElement("div");
      effectTabs.className = "cheese-news-toast-lab-tabs";
      effectTabs.setAttribute("role", "tablist");
      ["enter", "exit"].forEach((side) => {
        const tab = document.createElement("button");
        tab.type = "button";
        tab.setAttribute("role", "tab");
        tab.dataset.labTab = side;
        // 탭을 바꾸는 것만으로는 재생하지 않는다.
        tab.addEventListener("click", () => {
          labEffectTab = side;
          reflectLab();
        });
        effectTabs.appendChild(tab);
      });
      panel.appendChild(effectTabs);
      group("나타나는 효과", "enter", LAB_ENTERS, (value) => setDraft({ enter: value }, { replay: "enter" }), { columns: 5, showLabel: false }).dataset.labEffects = "enter";
      group("사라지는 효과", "exit", LAB_EXITS, (value) => setDraft({ exit: value }, { replay: "exit" }), { columns: 5, showLabel: false }).dataset.labEffects = "exit";
      group("효과 시간", "effectMs", LAB_TIMES, (value) => {
        if (value === "custom") setDraft({ effectCustom: true });
        else setDraft({ effectMs: Number(value), effectCustom: false }, { replay: "both" });
      });
      panel.appendChild(buildLabStepper("effectMs", "효과 시간", { effectCustom: true }, "both"));
      group("여러 소식이 한 번에 올 때", "arrival", LAB_MODES, (value) => setDraft({ arrival: value }, { replay: "enter" }));
      panel.appendChild(buildLabStepper("arrivalGapMs", "차례로 들어오는 간격", {}, "enter"));

      const actions = document.createElement("div");
      actions.className = "cheese-news-toast-lab-actions";
      const action = (text, onClick, primary) => {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = text;
        button.classList.toggle("is-primary", Boolean(primary));
        button.addEventListener("click", onClick);
        actions.appendChild(button);
      };
      action("다시 보기", () => replaySamples("both"));
      action("취소", () => closeLab());
      action("적용", applyLab, true);
      panel.appendChild(actions);
      return panel;
    }

    function placeLab() {
      if (!lab) return;
      const host = fullscreenHost() || document.body;
      if (lab.parentElement !== host) host.appendChild(lab);
    }

    function closeLab() {
      clearLabTimers();
      if (!lab) return;
      lab.remove();
      lab = null;
      labDraft = null;
      settings = savedSettings;
      items.filter((item) => item.entry.test).forEach(remove);
      if (root) ensureRoot();
      layout();
    }

    function applyLab() {
      const next = normalizeSettings({ ...savedSettings, ...labDraft });
      savedSettings = next;
      closeLab();
      try {
        void Promise.resolve(storage.local.set({ [SETTINGS_KEY]: next })).catch(() => {});
      } catch {}
    }

    function runTest() {
      if (!settings.enabled) return;
      if (!lab) {
        lab = buildLab();
        placeLab();
        reflectLab();
      }
      replaySamples();
    }

    // 고른 소식을 목록에 넣는다. 넘치면 오래 있던 카드부터 뺀다. 화면은 저장소 변경 신호를 받아 그린다.
    function deliver(entries) {
      if (!entries.length) return Promise.resolve();
      const now = Date.now();
      const sorted = [...entries].sort((x, y) => (x.at || 0) - (y.at || 0));
      return mutateShared((shared) => {
        const known = new Set(shared.items.map((card) => card.entry.id));
        const list = [...shared.items, ...sorted.filter((entry) => !known.has(entry.id)).map((entry) => ({ entry, sharedAt: now }))];
        let overflow = shared.overflow;
        while (settings.max && list.length > settings.max) {
          list.shift();
          overflow += 1;
        }
        return { items: list, overflow };
      });
    }

    function onFullscreenChange() {
      if (root) ensureRoot();
      placeLab();
      layout();
      if (lastShared) syncCards(lastShared);
    }

    function withLock(task) {
      return lockedRun("cheese-news-toast", task);
    }

    // 지금 보이는 탭만 고른다. 숨은 탭에서 고르면 보지 못한 채 '본 소식'이 된다. 실제로 골라 넘겼으면 true.
    async function report(source, entries, { periodMs = 0, combine = null } = {}) {
      await ready; // 설정을 읽기 전에 온 소식을 '꺼짐'으로 버리지 않는다
      // ⚠ 빈 목록도 통과시킨다. 안 읽은 알림이 없을 때도 기준선을 잡아야 첫 알림을 놓치지 않는다.
      const sourceOn = source === "drops"
        ? settings.dropsLost
        : source === "anniversary"
          ? settings.anniversaryToday || settings.anniversaryTomorrow
          : source === "schedule"
            ? settings.scheduleFound || settings.scheduleSoon
            : source === "fever"
              ? settings.feverStart
              : source === "giftExpire"
                ? settings.giftExpireDays.length > 0
                : settings[source] !== false;
      if (!settings.enabled || !sourceOn || document.hidden) return false;
      const now = Date.now();
      const returning = now - returnedAt < RETURN_GRACE_MS;
      try {
        const fresh = await withLock(async () => {
          const data = await storage.local.get([SEEN_KEY, NOTIFIED_KEY]);
          const notified = new Set(source === "inbox" && Array.isArray(data?.[NOTIFIED_KEY]) ? data[NOTIFIED_KEY] : []);
          const seen = data?.[SEEN_KEY] && typeof data[SEEN_KEY] === "object" ? data[SEEN_KEY] : {};
          const picked = selectFresh({
            entries,
            // 기념일은 하루짜리라 기준선을 잡지 않는다 — 처음 켠 날에도 오늘 기념일을 알린다.
            // 피버타임은 새로 시작한 것만 넘어온다(기준은 feverTime.js 가 잡는다).
            // 구독권 만료도 처음 켠 날에 이미 다가온 것을 알린다.
            seenIds: ["anniversary", "schedule", "fever", "giftExpire"].includes(source) && !Array.isArray(seen[source]) ? [] : seen[source],
            now,
            maxAge: maxAgeMs({ returnMin: settings.returnMin, periodMs, returning }),
          });
          const fresh = picked.fresh.filter((entry) => !notified.has(entry.id));
          if (!Array.isArray(seen[source]) || picked.nextSeen.length !== seen[source].length || picked.fresh.length) {
            await storage.local.set({
              [SEEN_KEY]: { ...seen, [source]: picked.nextSeen },
            });
          }
          return fresh;
        });
        await deliver(typeof combine === "function" ? combine(fresh) : fresh);
        return true;
      } catch {
        return false;
      }
    }

    const inboxWanted = () =>
      settings.enabled && (settings.live || settings.video || settings.gift || settings.post || settings.dropsWon);
    const dropsWanted = () => settings.enabled && settings.dropsLost;

    // ⚠ 안 읽은 수(notification/new)로 목록 받기를 건너뛰지 않는다. 실측: 새 알림 8건이 오는 동안 수가 44 그대로라,
    //   보고 있는 탭은 다른 탭으로 옮겨 다시 확인할 때까지 2시간 넘게 토스트를 띄우지 못했다.
    async function pollInbox() {
      if (inboxBusy || !inboxWanted() || document.hidden) return;
      inboxBusy = true;
      try {
        const list = await fetchJson(`${INBOX_API}/?limit=${INBOX_LIMIT}`);
        if (list?.code !== 200) return; // 로그인 안 함 등
        await report("inbox", inboxEntries(list, settings), { periodMs: settings.inboxMin * 60000 });
      } catch {
      } finally {
        inboxBusy = false;
      }
    }

    // 이 탭에서 보는 라이브가 드롭스 방송이면 캠페인 번호, 아니면 null. 라이브 화면이 아니면 받지 않는다.
    let dropsLive = { channelId: "", campaignNo: null, until: 0 };
    async function watchingDropsCampaign() {
      const m = /^\/live\/([0-9a-f]{32})(?:\/|$)/i.exec(String(path() || ""));
      if (!m) return null;
      const channelId = m[1].toLowerCase();
      if (dropsLive.channelId === channelId && Date.now() < dropsLive.until) return dropsLive.campaignNo;
      let campaignNo = null;
      let known = false;
      try {
        const data = await fetchJson(`${LIVE_DETAIL_API}/${channelId}/live-detail`);
        if (data?.code === 200) {
          known = true;
          const no = Number(data.content?.dropsCampaignNo);
          if (data.content?.status === "OPEN" && Number.isInteger(no) && no > 0) campaignNo = no;
        }
      } catch {}
      dropsLive = { channelId, campaignNo, until: Date.now() + (known ? DROPS_LIVE_TTL_MS : DROPS_LIVE_RETRY_MS) };
      return campaignNo;
    }

    // 드롭스 미당첨은 수신함 확인 때 함께 보되, 받을 때가 됐을 때만 받는다(획득은 수신함 알림으로 온다). 보이는 탭에서 드롭스 방송을 보는 중이면 5분,
    // 도전 중인 드롭스만 있으면 30분, 없으면 1시간. 페이지에 들어오거나 탭으로 돌아왔을 때(entry)는 마지막 확인이
    // 10분 넘었으면 받는다. 마지막 확인은 탭끼리 나눠 써서 여러 탭이 열려 있어도 한 번만 받는다.
    async function pollDrops({ entry = false } = {}) {
      if (dropsBusy || !dropsWanted() || document.hidden) return;
      dropsBusy = true;
      try {
        const watching = (await watchingDropsCampaign()) != null;
        if (document.hidden || !dropsWanted()) return;
        const claim = async () => {
          const data = await storage.local.get(DROPS_CHECK_KEY);
          const last = data?.[DROPS_CHECK_KEY] && typeof data[DROPS_CHECK_KEY] === "object" ? data[DROPS_CHECK_KEY] : {};
          let period = watching ? DROPS_WATCH_MS : last.active === true ? DROPS_ACTIVE_MS : DROPS_IDLE_MS;
          if (entry) period = Math.min(period, DROPS_ENTRY_MS);
          const now = Date.now();
          if (now - (Number(last.at) || 0) < period) return null;
          await storage.local.set({ [DROPS_CHECK_KEY]: { at: now, active: last.active === true } });
          return { period };
        };
        // 탭끼리는 Web Locks 로 차례를 지킨다. 잠금이 없는 환경에서도 같은 문서 안에서는 차례로 돈다.
        const turn = globalThis.navigator?.locks
          ? await lockedRun("cheese-news-toast-drops", claim)
          : await (dropsClaimChain = dropsClaimChain.then(claim, claim));
        if (!turn) return;
        // 미당첨은 도전 중 목록에만 있다. 획득 목록(claims)은 받지 않는다.
        const challenges = await fetchJson(`${DROPS_API}/challenges`);
        if (challenges?.code !== 200) return; // 로그인 안 함 등
        const challengeList = challenges.content?.challengeList;
        if (!Array.isArray(challengeList)) return;
        await storage.local.set({ [DROPS_CHECK_KEY]: { at: Date.now(), active: dropsActive(challengeList) } });
        await report("drops", dropsEntries(challengeList), { periodMs: turn.period });
      } catch {
      } finally {
        dropsBusy = false;
      }
    }

    // 기념일·편성표의 확인 기록 { at, account, settings, ok }(기념일은 day 도). 계정이나 설정이 다르면 앞의 결과를 쓸 수
    //   없으므로 간격과 상관없이 받는다. 치지직 탭이 없는 동안 바뀐 것도 이것으로 안다. ok 는 끝까지 받아 넘겼다는 뜻이다.
    //   받는 도중 페이지를 새로 읽으면 ok 없이 남으므로 30분을 기다리지 않고 다시 받는다.
    const annKey = (x) => JSON.stringify([x.enabled, x.anniversaryToday, x.anniversaryTomorrow, x.anniversaryTarget, x.anniversaryGroups]);
    const schedKey = (x) => JSON.stringify([x.enabled, x.scheduleFound, x.scheduleSoon, x.scheduleTarget, x.scheduleGroups]);
    const checkOwner = (settingsKey) => ({ account: String(accountId?.() || "").toLowerCase(), settings: settingsKey(savedSettings) });
    const sameOwner = (record, owner) => record?.account === owner.account && record?.settings === owner.settings;
    // 컴퓨터 시계가 뒤로 맞춰지면 확인 시각이 앞날이 된다 → 차이의 크기로 본다.
    const checkedWithin = (record, periodMs, now) =>
      Math.abs(now - (Number(record?.at) || 0)) < (record?.ok === true ? periodMs : CHECK_PENDING_MS);

    // 기념일: 확인할 때가 됐으면(30분, 날이 바뀌었으면 바로) 팔로잉 목록을 받아 알린다. 여러 탭이 있어도 한 번만 받는다.
    const anniversaryWanted = () => settings.enabled && (settings.anniversaryToday || settings.anniversaryTomorrow) && typeof loadFollowings === "function";
    let anniversaryBusy = false;
    async function pollAnniversary() {
      if (anniversaryBusy || !anniversaryWanted() || document.hidden) return;
      anniversaryBusy = true;
      try {
        const claim = async () => {
          const data = await storage.local.get(ANNIVERSARY_CHECK_KEY);
          const last = data?.[ANNIVERSARY_CHECK_KEY];
          const owner = checkOwner(annKey);
          const now = Date.now();
          if (sameOwner(last, owner) && last.day === kstDay(now) && checkedWithin(last, ANNIVERSARY_PERIOD_MS, now)) return null;
          const record = { at: now, day: kstDay(now), ...owner };
          await storage.local.set({ [ANNIVERSARY_CHECK_KEY]: record });
          return record;
        };
        const turn = await lockedRun("cheese-news-toast-anniversary", claim);
        if (!turn) return;
        const got = await loadFollowings();
        if (!got || !Array.isArray(got.list)) {
          await storage.local.remove(ANNIVERSARY_CHECK_KEY); // 받지 못했으면 다음 기회에 다시
          return;
        }
        const entries = anniversaryEntries({ followings: got.list, settings, favorites: got.favorites, groups: got.groups });
        const reported = await report("anniversary", entries, {
          combine: settings.anniversaryView === "bundle" ? bundleAnniversaryEntries : null,
        });
        if (reported && sameOwner(turn, checkOwner(annKey))) await storage.local.set({ [ANNIVERSARY_CHECK_KEY]: { ...turn, ok: true } });
      } catch {
      } finally {
        anniversaryBusy = false;
      }
    }

    // 선물받은 구독권 만료: 계정·시점 설정마다 하루 한 번 구독 목록을 받아 알린다. 받는 동안에도 잠금을 쥐어 여러 탭이
    //   함께 받지 않는다. 기다리던 탭은 차례가 오면 기록을 보고 건너뛴다.
    // ⚠ 받는 사이 탭이 숨겨지면 report 가 아무것도 하지 않는다. 실제로 넘긴 뒤에만 오늘 확인한 것으로 남겨, 다시 보일 때
    //   (또는 기다리던 보이는 탭이) 받게 한다.
    const giftExpireWanted = () => settings.enabled && settings.giftExpireDays.length > 0 && typeof accountId === "function";
    const giftExpireNow = () => ({ account: String(accountId() || "").toLowerCase(), days: settings.giftExpireDays.join() });
    let giftExpireBusy = false;
    let giftExpireAgain = false; // 확인하는 사이 설정이 바뀌거나 탭이 돌아왔으면 끝난 뒤 한 번 더 본다
    async function pollGiftExpire() {
      if (!giftExpireWanted() || document.hidden) return;
      if (giftExpireBusy) {
        giftExpireAgain = true;
        return;
      }
      giftExpireBusy = true;
      try {
        await lockedRun("cheese-news-toast-gift-expire", async () => {
          if (!giftExpireWanted() || document.hidden) return;
          const { account, days } = giftExpireNow();
          if (!/^[0-9a-f]{32}$/.test(account)) return; // 로그인하면 다음 확인 때 받는다
          const data = await storage.local.get(GIFT_EXPIRE_CHECK_KEY);
          const last = data?.[GIFT_EXPIRE_CHECK_KEY];
          const now = Date.now();
          const day = kstDay(now);
          if (last && last.account === account && last.days === days) {
            if (last.ok === true ? last.day === day : Math.abs(now - (Number(last.at) || 0)) < GIFT_EXPIRE_RETRY_MS) return;
          }
          const mark = (ok) => storage.local.set({ [GIFT_EXPIRE_CHECK_KEY]: { at: Date.now(), day, account, days, ok } });
          let timer = 0;
          const list = await Promise.race([
            fetchJson(SUBSCRIPTION_API).then(subscriptionList),
            new Promise((resolve) => {
              timer = setTimeout(() => resolve(null), GIFT_EXPIRE_TIMEOUT_MS);
            }),
          ]).catch(() => null);
          clearTimeout(timer);
          if (!list) {
            await mark(false);
            return;
          }
          const current = giftExpireNow();
          if (current.account !== account || current.days !== days) return; // 바뀐 계정·설정으로 다시 받는다
          const entries = giftExpireEntries({ subscriptions: list, days: settings.giftExpireDays });
          if (await report("giftExpire", entries)) await mark(true);
        });
      } catch {
      } finally {
        giftExpireBusy = false;
        if (giftExpireAgain) {
          giftExpireAgain = false;
          void pollGiftExpire();
        }
      }
    }

    // 다시 켤 때 본 소식 기록을 지운다. 구독권 만료는 같은 시점을 두 번 알리지 않게 남긴다.
    async function resetSeen() {
      try {
        await withLock(async () => {
          const data = await storage.local.get(SEEN_KEY);
          const giftExpire = data?.[SEEN_KEY]?.giftExpire;
          if (Array.isArray(giftExpire)) await storage.local.set({ [SEEN_KEY]: { giftExpire } });
          else await storage.local.remove(SEEN_KEY);
        });
      } catch {}
    }

    // 편성표: 받을 때가 됐으면(30분, 탭끼리 나눠) 팔로잉·일정을 받아 대상 일정을 저장하고 '새 일정'을 알린다.
    const scheduleWanted = () => settings.enabled && (settings.scheduleFound || settings.scheduleSoon) &&
      typeof loadFollowings === "function" && typeof loadSchedules === "function";
    let scheduleBusy = false;
    async function pollSchedule() {
      if (scheduleBusy || !scheduleWanted() || document.hidden) return;
      scheduleBusy = true;
      try {
        const claim = async () => {
          const data = await storage.local.get(SCHEDULE_CHECK_KEY);
          const last = data?.[SCHEDULE_CHECK_KEY];
          const owner = checkOwner(schedKey);
          const now = Date.now();
          if (sameOwner(last, owner) && checkedWithin(last, SCHEDULE_PERIOD_MS, now)) return null;
          const record = { at: now, ...owner };
          await storage.local.set({ [SCHEDULE_CHECK_KEY]: record });
          return record;
        };
        const turn = await lockedRun("cheese-news-toast-schedule", claim);
        if (!turn) return;
        const [got, items] = await Promise.all([loadFollowings(), loadSchedules()]);
        if (!got || !Array.isArray(got.list) || !Array.isArray(items)) {
          await storage.local.remove(SCHEDULE_CHECK_KEY); // 받지 못했으면 다음 기회에 다시
          return;
        }
        const ids = scheduleTargetIds(settings, { followings: got.list, favorites: got.favorites, groups: got.groups });
        const matched = matchSchedules({ items, ids });
        await storage.local.set({ [SCHEDULE_CACHE_KEY]: { at: Date.now(), items: matched } });
        const reported = !settings.scheduleFound || (await report("schedule", scheduleFoundEntries(matched)));
        if (reported && sameOwner(turn, checkOwner(schedKey))) await storage.local.set({ [SCHEDULE_CHECK_KEY]: { ...turn, ok: true } });
        await tickScheduleSoon();
      } catch {
      } finally {
        scheduleBusy = false;
      }
    }
    // 시작 N분 전: 저장된 일정만 보고 알린다(요청 없음). 같은 일정은 탭이 여럿이어도 한 번만(본 소식 기록).
    async function tickScheduleSoon() {
      if (!settings.enabled || !settings.scheduleSoon || document.hidden) return;
      try {
        const data = await storage.local.get(SCHEDULE_CACHE_KEY);
        const matched = Array.isArray(data?.[SCHEDULE_CACHE_KEY]?.items) ? data[SCHEDULE_CACHE_KEY].items : [];
        const entries = scheduleSoonEntries(matched, settings.scheduleSoonMin);
        if (entries.length) await report("schedule", entries);
      } catch {}
    }

    // ── 방제·카테고리 변경 ─────────────────────────────────────────────────
    // 보이는 치지직 탭 하나가 1분마다(탭끼리 나눠) 팔로잉 라이브 목록을 지난번과 비교한다. 기록은 수신함 '방송 변경'
    //   탭이, 토스트는 이 파일이 맡는다. 같은 채널이 5분 안에 또 바꾸면 기록과 카드를 고쳐 쓴다(liveChangeStore.js).
    const LC = globalThis.CheeseLiveChange || null;
    const liveChangeToastOn = () => settings.enabled && (settings.liveTitle || settings.liveCategory);
    const liveChangeWanted = () =>
      !!LC && typeof loadLiveList === "function" && typeof loadFollowings === "function" &&
      (liveChangeToastOn() || liveHistoryOn?.() === true);
    let liveChangeBusy = false;

    // 같은 id 의 카드는 그 자리에서 바꾸고, 없으면(이미 닫았거나 시간이 다 됐으면) 새로 넣는다.
    function upsertShared(entries) {
      if (!entries.length) return Promise.resolve();
      return mutateShared((shared) => {
        const now = Date.now();
        const list = shared.items.slice();
        let overflow = shared.overflow;
        for (const entry of entries) {
          const index = list.findIndex((card) => card.entry.id === entry.id);
          if (index >= 0) list[index] = { entry, sharedAt: now };
          else list.push({ entry, sharedAt: now });
        }
        while (settings.max && list.length > settings.max) {
          list.shift();
          overflow += 1;
        }
        return { items: list, overflow };
      });
    }

    async function pollLiveChange({ force = false } = {}) {
      if (liveChangeBusy || !liveChangeWanted() || document.hidden) return;
      const account = String(accountId?.() || "").toLowerCase();
      if (!/^[0-9a-f]{32}$/.test(account)) return;
      liveChangeBusy = true;
      try {
        const claim = async () => {
          const data = await storage.local.get(LC.CHECK_KEY);
          const last = Number(data?.[LC.CHECK_KEY]?.at) || 0;
          const now = Date.now();
          // 다른 탭과 몇 초 어긋나도 한 주기에 한 번만 받게 조금 일찍 허락한다.
          if (!force && Math.abs(now - last) < LC.PERIOD_MS - 3000) return false;
          await storage.local.set({ [LC.CHECK_KEY]: { at: now } });
          return true;
        };
        if (!(await lockedRun("cheese-live-change-check", claim))) return;
        const [got, live] = await Promise.all([loadFollowings(), loadLiveList()]);
        if (!got || !Array.isArray(got.list) || !Array.isArray(live) || document.hidden) return;
        const ids = LC.targetIds(settings.liveChangeTarget, settings.liveChangeGroups, {
          followings: got.list,
          favorites: got.favorites,
          groups: got.groups,
        });
        const before = await storage.local.get(LC.STATE_KEY);
        const prevState = before?.[LC.STATE_KEY] || null;
        const now = Date.now();
        const { changes, state } = LC.diffLive({ state: prevState, live, ids, account, now });
        // 방송을 껐다 다시 켜며 바뀐 방제는 변경이 아니다: 방송 시작 시각이 지난번에 본 때보다 뒤면 뺀다.
        const real = [];
        for (const change of changes) {
          let openAt = 0;
          try {
            openAt = Number(await loadLiveOpenDate?.(change.c)) || 0;
          } catch {}
          if (openAt && change.prevSeenAt && openAt > change.prevSeenAt) continue;
          real.push(change);
        }
        const events = await lockedRun("cheese-live-change", async () => {
          const data = await storage.local.get([LC.LOG_KEY, LC.RETENTION_KEY]);
          const log = LC.normalizeLog(data?.[LC.LOG_KEY]);
          const kept = LC.pruneRecords(log.accounts[account] || [], data?.[LC.RETENTION_KEY], now);
          const applied = LC.applyChanges(kept, real, now);
          const patch = { [LC.STATE_KEY]: state };
          const pruned = kept.length !== (log.accounts[account] || []).length;
          if (applied.events.length || pruned) {
            if (applied.records.length) log.accounts[account] = applied.records;
            else delete log.accounts[account];
            patch[LC.LOG_KEY] = log;
          }
          await storage.local.set(patch);
          return applied.events;
        });
        if (!events?.length || !liveChangeToastOn()) return;
        // 치지직을 보지 않던 동안 바뀐 것(확인 시각만 앎)은 '돌아왔을 때' 시간 안이었을 때만 띄운다.
        const recentEnough = !prevState?.at || now - Number(prevState.at) <= Math.max(LC.GAP_MS, settings.returnMin * 60000);
        const kinds = { title: settings.liveTitle, category: settings.liveCategory };
        const upserts = [];
        const retracts = new Set();
        for (const event of events) {
          if (event.type === "retract") {
            retracts.add(`livechg:${event.id}`);
            continue;
          }
          const entry = LC.toastEntry(event.record, kinds);
          if (!entry) retracts.add(`livechg:${event.record.id}`);
          else if (!event.record.approx || recentEnough) upserts.push(entry);
        }
        if (retracts.size) await dropShared(retracts);
        await upsertShared(upserts);
      } catch {
      } finally {
        liveChangeBusy = false;
      }
    }

    // ── 피버타임 ───────────────────────────────────────────────────────────
    // 확인을 마칠 때마다 부른다: 끝났거나 회차가 바뀐 카드를 거두고, 새로 시작한 채널을 알린다.
    //   '이미 진행 중이던 피버타임도'를 켰으면 아직 알리지 않은 회차(본 소식 기록에 없는 id)도 알린다.
    async function reportFever({ starts = [], ongoing = [], running = new Map() } = {}) {
      await ready;
      if (!settings.enabled || !settings.feverStart) return;
      await dropFeverCards((entry) => running.get(entry.channelId) !== entry.roundId);
      const watching = watchingIds();
      const now = Date.now();
      // 회차를 모르면 이미 알렸는지 가릴 수 없어 확인할 때마다 뜬다 → '진행 중'으로는 알리지 않는다.
      const already = settings.feverOngoing ? ongoing.filter(({ roundId }) => roundId) : [];
      const entries = [...feverEntries(already, now, "ongoing"), ...feverEntries(starts, now)];
      // 보고 있는 방송도 본 소식으로 적은 뒤에 뺀다. 적지 않으면 다른 화면으로 옮긴 뒤에 '진행 중'으로 뜬다.
      if (entries.length) await report("fever", entries, { combine: (fresh) => fresh.filter((entry) => !watching.has(entry.channelId)) });
    }

    function dropFeverCards(match = () => true) {
      return mutateShared((shared) => {
        const rest = shared.items.filter(({ entry }) => entry.source !== "fever" || !match(entry));
        return rest.length === shared.items.length ? shared : { items: rest, overflow: rest.length ? shared.overflow : 0 };
      });
    }

    function syncInboxTimer() {
      clearInterval(inboxTimer);
      inboxTimer = 0;
      if (!inboxWanted() && !dropsWanted()) return;
      inboxTimer = setInterval(() => {
        void pollInbox();
        void pollDrops();
      }, settings.inboxMin * 60000);
    }

    function checkVisibility() {
      if (document.hidden) {
        wasHidden = true;
        syncTimers();
        return;
      }
      if (!wasHidden) return;
      wasHidden = false;
      returnedAt = Date.now();
      refreshTimes();
      syncTimers();
      // 숨은 탭은 멈춰 있는 동안 저장소 신호를 놓칠 수 있다.
      void resyncFromStorage({ quiet: true });
      void pollInbox();
      void pollDrops({ entry: true });
      void pollAnniversary();
      void pollGiftExpire();
      void pollSchedule();
      void tickScheduleSoon();
      void pollLiveChange();
      if (pendingTestAt && Date.now() - pendingTestAt < TEST_PENDING_MS) runTest();
      pendingTestAt = 0;
    }

    function applySettings(raw) {
      const previous = savedSettings;
      savedSettings = normalizeSettings(raw);
      settings = labDraft ? normalizeSettings({ ...savedSettings, ...labDraft }) : savedSettings;
      // 다시 켤 때는 꺼 둔 동안의 소식을 몰아 보여 주지 않도록 기준선을 새로 잡는다.
      if (settings.enabled && !previous.enabled && previous !== initialSettings) {
        void resetSeen();
      }
      syncInboxTimer();
      if (ready && inboxWanted()) void pollInbox();
      if (ready && dropsWanted()) void pollDrops({ entry: true });
      // 대상·당일/전날을 바꾸면 바로 다시 본다(이미 알린 채널은 다시 뜨지 않는다). 받을지는 확인 기록으로 가린다.
      // ⚠ 첫 설정 읽기도 처음 값과 달라 여기로 온다. 여기서 확인 기록을 지우면 새로 읽을 때마다 다시 받는다.
      if (ready && !labDraft && annKey(previous) !== annKey(savedSettings)) void pollAnniversary();
      // 시점을 바꾸면 바로 다시 본다(언제 받을지는 확인 기록의 계정·시점으로 가린다).
      const giftExpireKey = (x) => JSON.stringify([x.enabled, x.giftExpireDays]);
      if (ready && !labDraft && giftExpireKey(previous) !== giftExpireKey(savedSettings)) void pollGiftExpire();
      if (ready && !labDraft && schedKey(previous) !== schedKey(savedSettings)) void pollSchedule();
      // 꺼져 있으면 확인 기록을 버린다. 남겨 두면 껐다 켰을 때 같은 설정이라 최대 30분 동안 다시 받지 않는다.
      const unused = [!anniversaryWanted() && ANNIVERSARY_CHECK_KEY, !scheduleWanted() && SCHEDULE_CHECK_KEY].filter(Boolean);
      if (!labDraft && unused.length) void storage.local.remove(unused).catch(() => {});
      // 기록할 채널을 바꾸면 바로 기준을 다시 잡는다(새로 넣은 채널은 다음 확인부터 비교한다).
      // 첫 설정 읽기는 바꾼 것이 아니다 → 시작할 때의 확인이 1분 간격을 지켜 받는다.
      const liveKey = (x) => JSON.stringify([x.enabled, x.liveTitle, x.liveCategory, x.liveChangeTarget, x.liveChangeGroups]);
      if (ready && !labDraft && previous !== initialSettings && liveKey(previous) !== liveKey(savedSettings)) void pollLiveChange({ force: true });
      // 끄면 끝났는지 더 확인하지 않으므로 떠 있는 카드도 거둔다.
      if (settings.enabled && previous.feverStart && !savedSettings.feverStart) void dropFeverCards();
      if (!settings.enabled) {
        closeLab();
        clearArrivals();
        [...items].forEach(dropCard);
        void mutateShared((shared) => (shared.items.length || shared.overflow ? { items: [], overflow: 0 } : shared));
        return;
      }
      if (root) ensureRoot();
      layout();
      reflectLab();
    }

    const initialSettings = settings;
    let ready = null;
    ready = storage.local.get(SETTINGS_KEY).then((data) => {
      applySettings(data?.[SETTINGS_KEY]);
    }).catch(() => {});
    void ready.then(async () => {
      await loadShared();
      void pollInbox();
      void pollDrops({ entry: true });
      void pollAnniversary();
      setInterval(() => void pollAnniversary(), ANNIVERSARY_TIMER_MS);
      void pollGiftExpire();
      setInterval(() => void pollGiftExpire(), ANNIVERSARY_TIMER_MS);
      void pollSchedule();
      setInterval(() => void pollSchedule(), ANNIVERSARY_TIMER_MS);
      setInterval(() => void tickScheduleSoon(), SCHEDULE_SOON_TICK_MS);
      void pollLiveChange();
      setInterval(() => void pollLiveChange(), LIVE_CHANGE_TICK_MS);
      const data = await storage.local.get(TEST_OPEN_KEY);
      const askedAt = data?.[TEST_OPEN_KEY];
      if (!askedAt) return;
      await storage.local.remove(TEST_OPEN_KEY);
      if (Date.now() - askedAt < TEST_OPEN_MAX_AGE_MS && !document.hidden) runTest();
    }).catch(() => {});
    storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes[SETTINGS_KEY]) applySettings(changes[SETTINGS_KEY].newValue);
      if (changes[CARDS_KEY]) syncCards(changes[CARDS_KEY].newValue);
      if (changes[TEST_KEY]) {
        if (document.hidden) {
          pendingTestAt = Date.now();
          wasHidden = true; // 숨김을 아직 알아채기 전이어도 돌아올 때 테스트를 시작한다
        } else {
          runTest();
        }
      }
    });
    // 배경이 라이브 시작을 브라우저 알림으로 띄우기 전에, 이 탭이 토스트로 알리는 중인지 묻는다.
    try {
      chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
        if (message?.type !== "CHEESE_LIVE_NOTIFY_WATCHING") return;
        sendResponse({ watching: savedSettings.enabled && savedSettings.live && !document.hidden });
      });
    } catch {}
    document.addEventListener("visibilitychange", checkVisibility);
    window.addEventListener("focus", checkVisibility);
    document.addEventListener("fullscreenchange", onFullscreenChange);
    window.addEventListener("resize", layout);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", (event) => {
      // 뒤로-앞으로 캐시에서 되살아난 페이지는 얼어 있는 동안의 변경을 받지 못했다.
      if (event.persisted) void ready.then(() => resyncFromStorage({ quiet: true }));
    });
    setInterval(checkVisibility, HIDDEN_POLL_MS);
    // 멀티뷰 시청 화면은 /lives 페이지의 body 를 통째로 바꿔 세운다. 그 전부터 떠 있던 카드는 떼어 낸 옛 body 에
    // 남아 곧바로 사라졌다(다음 카드가 올 때까지) → body 가 바뀌면 지금 body 로 옮긴다.
    // ⚠ 옛 body 안에 남은 경우만 옮긴다(따로 떼어 낸 묶음은 되살리지 않는다).
    new MutationObserver((records) => {
      if (!root || root.isConnected || !document.body) return;
      const removedBodies = records.flatMap((record) => [...record.removedNodes]).filter((node) => node.nodeName === "BODY");
      if (!removedBodies.some((body) => body.contains(root))) return;
      ensureRoot();
      layout();
    }).observe(document.documentElement, { childList: true });

    return { report, reportFever, pollLiveChange };
  }

  globalThis.CheeseNewsToast = Object.freeze({
    SETTINGS_KEY,
    TEST_KEY,
    TEST_OPEN_KEY,
    TEST_PAGE_URL,
    EFFECT_PRESETS,
    stepTimeMs,
    formatTimeMs,
    RETURN_STOPS,
    returnStopIndex,
    DEFAULTS,
    LIMITS,
    normalizeSettings,
    maxAgeMs,
    selectFresh,
    inboxEntries,
    inboxDate,
    inboxUrl,
    postKey,
    dropsActive,
    dropsEntries,
    DROPS_CHECK_KEY,
    ANNIVERSARY_CHECK_KEY,
    anniversaryWhen,
    shortAnniversaryName,
    anniversaryEntries,
    bundleAnniversaryEntries,
    GIFT_EXPIRE_DAYS,
    GIFT_EXPIRE_CHECK_KEY,
    subscriptionList,
    giftExpireWhen,
    giftExpireEntries,
    SCHEDULE_CACHE_KEY,
    SCHEDULE_CHECK_KEY,
    scheduleStartMs,
    scheduleTargetIds,
    matchSchedules,
    scheduleFoundEntries,
    scheduleSoonEntries,
    feverEntries,
    animationFrames,
    layoutStack,
    relativeTime,
    lockedRun,
    create,
  });
})();

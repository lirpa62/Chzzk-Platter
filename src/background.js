const SERVICE_API_BASE = "https://api.chzzk.naver.com/service/v1";

// 채널 인증 마크: verifiedMark 와 함께 verifiedMarkType(2026-11 개편: PARTNER·CHALLENGER·OFFICIAL)을 그대로 옮긴다.
// 판단은 화면 쪽 src/verifiedMark.js(CheeseVerifiedMark.kind)가 한다. 배경은 그 파일을 불러오지 않으므로 같은 모양으로 둔다.
function verifiedMarkFields(...sources) {
  let type = null;
  for (const source of sources) {
    const t = source?.verifiedMarkType;
    if (typeof t === "string" && t) {
      type = t.slice(0, 40);
      break;
    }
  }
  // 치지직은 타입만 보고 마크를 그린다 → 아는 타입이면 마크가 있는 것으로.
  const verifiedMark = sources.some((source) => source?.verifiedMark === true ||
    /^(?:PARTNER|CHALLENGER|OFFICIAL)$/i.test(String(source?.verifiedMarkType || "")));
  // 타입은 있을 때만 붙인다(저장 기록이 줄마다 null 로 늘지 않게, 지금 저장 모양 그대로).
  return type ? { verifiedMark, verifiedMarkType: type } : { verifiedMark };
}
const API_BASE = `${SERVICE_API_BASE}/channels`;
const MANAGE_API_BASE = "https://api.chzzk.naver.com/manage/v1";
const CREATORHUB_API_BASE = "https://creatorhub-api.naver.com/api/v5.0";
const CREATORHUB_CLIP_CARD_API_BASE =
  "https://creatorhub-api.naver.com/api/v7.0";
const COMMENT_API_BASE = "https://apis.naver.com/nng_main/nng_comment_api/v1";
const CLIP_LIKE_API_BASE =
  "https://apis.naver.com/clip-viewer-web/like/v1/services/CHZZK/contents";
const CACHE_TTL_MS = 1 * 60 * 60 * 1000;
const COMMENT_TIMESTAMP_CACHE_TTL_MS = 30 * 60 * 1000;
// ⚠ 마커 생성·필터 규칙이 바뀌면 올린다. 안 올리면 이전 규칙의 결과가
//   TTL(30분) 동안 그대로 쓰인다.
const COMMENT_TIMESTAMP_CACHE_VERSION = 6;
const SORT_METRIC_CACHE_TTL_MS = 30 * 60 * 1000;
const PAGE_SIZE = 50;
const CLIP_PAGE_SIZE = 50;
const COMMENT_TIMESTAMP_PAGE_SIZE = 30;
const COMMENT_TIMESTAMP_MAX_PAGES = 5;
// 재생바에 찍을 마커 상한. 너무 많으면 재생바가 점으로 뒤덮여 못 쓴다.
// ⚠ 긴 방송(9시간+)은 80개로는 앞부분만 채우고 끝나 뒤가 잘린다 → 넉넉히 잡는다.
const COMMENT_TIMESTAMP_MAX_MARKERS = 300;
const COMMENT_TIMESTAMP_CLUSTER_RANGE_SECONDS = 3;
const SEARCH_CHANNEL_PAGE_SIZE = 33;
const MAX_CONCURRENT_PAGE_REQUESTS = 3;
const MAX_CONCURRENT_COLLECTION_TASKS = 2;
const MAKE_CLIP_PAGE_SIZE = 50;
const CHANNEL_SEARCH_COOLDOWN_MS = 900;
const FETCH_RETRY_DELAYS_MS = [500, 1200, 2500];
const CLIP_MISSING_CONFIRMATION_COUNT = 2;
const CLIP_PAGE_THROTTLE_MS = 50;
const SORT_METRIC_CONCURRENCY = 6;
const CLIP_REACTION_TIMEOUT_MS = 3500;
const CLIP_REACTION_FAILURE_LIMIT = 12;
const CLIP_TAG_ENRICH_LIMIT = 24;
const CLIP_TAG_FETCH_CONCURRENCY = 6;
const CLIP_TAG_FETCH_TIMEOUT_MS = 4000;
const CLIP_TAG_CACHE_TTL_MS = 30 * 60 * 1000;
const CLIP_TAG_FAILURE_CACHE_TTL_MS = 2 * 60 * 1000;
const CLIP_TAG_CACHE_MAX = 2000;
const CLIP_VAULT_METRIC_CACHE_TTL_MS = 30 * 60 * 1000;
const CLIP_VAULT_METRIC_FAILURE_CACHE_TTL_MS = 2 * 60 * 1000;
const CLIP_VAULT_METRIC_CACHE_MAX = 2000;
const CLIP_VAULT_METRIC_BATCH_MAX = 60;
const CLIP_VAULT_METRIC_CONCURRENCY = 4;
const CLIP_VAULT_METRIC_FETCH_TIMEOUT_MS = 8000;
const CLIP_VAULT_FOLLOWING_IMPORT_CHANNEL_BATCH = 5;
const CLIP_VAULT_FOLLOWING_IMPORT_CANDIDATE_MAX = 100;
const CLIP_VAULT_FOLLOWING_IMPORT_PAGE_BATCH_MAX = 4;
const CLIP_VAULT_FOLLOWING_IMPORT_REACTION_CONCURRENCY = 4;
const CLIP_VAULT_FOLLOWING_IMPORT_FETCH_TIMEOUT_MS = 10000;
const CLIP_VAULT_FOLLOWING_IMPORT_CHANNEL_CACHE_TTL_MS = 5 * 60 * 1000;

const CACHE_STORAGE_PREFIX = "cache:";
const CHANNEL_SEARCH_STORAGE_PREFIX = "channelSearch:";
const CACHE_CHUNK_SEPARATOR = "#chunk:";
const CACHE_CHUNK_SIZE = 1000;
const UPDATE_NOTICE_ENABLED_KEY = "cheeseUpdateNoticeEnabled";
const UPDATE_NOTICE_MODE_KEY = "cheeseUpdateNoticeMode";
const UPDATE_NOTICE_DURATION_KEY = "cheeseUpdateNoticeDurationSec";
const UPDATE_NOTICE_TOAST_POSITION_KEY = "cheeseUpdateNoticeToastPosition";
const UPDATE_NOTICE_THEME_KEY = "cheeseUpdateNoticeTheme";
const UPDATE_NOTICE_DEFAULT_MODE = "fixed";
const UPDATE_NOTICE_DEFAULT_DURATION_SEC = 3;
const UPDATE_NOTICE_DEFAULT_TOAST_POSITION = "top-center";
const CHAT_HISTORY_LEGACY_STORAGE_PREFIX = "cheeseChatHistory:";
const CHAT_HISTORY_SESSION_PREFIX = "cheeseChatHistoryV4:";
const CHAT_HISTORY_STORAGE_VERSION = 4;
const CHAT_HISTORY_LIMIT_MIN = 50;
const CHAT_HISTORY_LIMIT_MAX = 500;
const CHAT_HISTORY_LIMIT_DEFAULT = 200;
const CHAT_HISTORY_ROW_HTML_MAX = 64 * 1024;
const UPDATE_NOTICE_MODES = new Set(["fixed", "temporary", "toast"]);
const UPDATE_NOTICE_DURATIONS = new Set([3, 5, 10, 15]);
const UPDATE_NOTICE_TOAST_POSITIONS = new Set([
  "top-left",
  "top-center",
  "top-right",
  "middle-left",
  "middle-center",
  "middle-right",
  "bottom-left",
  "bottom-center",
  "bottom-right",
]);
const MASTER_ENABLED_KEY = "cheeseMasterEnabled";
const LIVE_TAG_FILTER_BUTTON_KEY = "cheeseLiveTagFilterButton";
const LIVE_SEEK_BAR_KEY = "cheeseLiveSeekBar";
// 1.52.0 에서 기본값을 OFF 로 바꾼 항목들. 기존 사용자는 종전(ON) 상태를 유지한다.
const DEFAULT_OFF_MIGRATION_KEYS = [
  "cheeseFollowCleanup", // 팔로잉 정리 버튼
  "cheeseFollowingLiveSortRemember", // 라이브 정렬 기억
  "cheeseClipVideoFilterEnabled", // 클립 비디오 필터 사용
];
// 위와 같은 취지지만 저장 형태가 다르다. 이 넷은 cheeseFeatureHidden 객체 안에
// 'true=숨김' 으로 들어간다(키가 없으면 코드의 기본값을 따른다).
const FEATURE_HIDDEN_KEY = "cheeseFeatureHidden";
// ⚠ 실시간 따라잡기(liveSync)는 2026-11-28 부터 기본 표시라 뺐다(새 설치에 숨김을 써 넣지 않는다).
const DEFAULT_HIDDEN_MIGRATION_KEYS = [
  "liveRewind", // 라이브 되감기
  "searchVideos", // 다시보기 검색
  "searchClips", // 클립 검색
];
const SETTINGS_NEW_FEATURE_BASELINE_KEY =
  "cheeseSettingsNewFeatureBaselinePending";
const SETTINGS_NEW_FEATURE_UPDATE_KEY = "cheeseSettingsNewFeatureUpdatePending";
const REFRESH_NOTICE_URLS = [
  "https://chzzk.naver.com/*",
  "https://studio.chzzk.naver.com/*",
  "https://m.naver.com/shorts/*",
  "https://cafe.naver.com/*",
  "https://*.cafe.naver.com/*",
  "https://game.naver.com/profile*",
];
let masterEnabled = true;

const masterStateReady = chrome.storage.local
  .get(MASTER_ENABLED_KEY)
  .then((data) => {
    masterEnabled = data?.[MASTER_ENABLED_KEY] !== false;
    return masterEnabled;
  })
  .catch(() => true);

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes[MASTER_ENABLED_KEY]) {
    masterEnabled = changes[MASTER_ENABLED_KEY].newValue !== false;
  }
});

// 안내 카드에 넣을 확장 아이콘. 페이지는 확장 파일을 직접 읽을 수 없어 data URL 로 넘긴다(실패하면 아이콘 없이 보인다).
let updateNoticeIconUrl = null;
async function getUpdateNoticeIconUrl() {
  if (updateNoticeIconUrl !== null) return updateNoticeIconUrl;
  try {
    const response = await fetch(chrome.runtime.getURL("icons/icon-128.png"));
    const bytes = new Uint8Array(await response.arrayBuffer());
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    updateNoticeIconUrl = `data:image/png;base64,${btoa(binary)}`;
  } catch {
    updateNoticeIconUrl = "";
  }
  return updateNoticeIconUrl;
}

async function showRefreshNoticeOnExtensionTabs(reason) {
  const preferences = await chrome.storage.local.get([
    UPDATE_NOTICE_MODE_KEY,
    UPDATE_NOTICE_DURATION_KEY,
    UPDATE_NOTICE_TOAST_POSITION_KEY,
    UPDATE_NOTICE_THEME_KEY,
  ]);
  const storedMode = preferences?.[UPDATE_NOTICE_MODE_KEY];
  const noticeMode = UPDATE_NOTICE_MODES.has(storedMode)
    ? storedMode
    : UPDATE_NOTICE_DEFAULT_MODE;
  const storedDuration = Number(preferences?.[UPDATE_NOTICE_DURATION_KEY]);
  const durationSec = UPDATE_NOTICE_DURATIONS.has(storedDuration)
    ? storedDuration
    : UPDATE_NOTICE_DEFAULT_DURATION_SEC;
  const storedToastPosition = preferences?.[UPDATE_NOTICE_TOAST_POSITION_KEY];
  const toastPosition = UPDATE_NOTICE_TOAST_POSITIONS.has(storedToastPosition)
    ? storedToastPosition
    : UPDATE_NOTICE_DEFAULT_TOAST_POSITION;
  const tabs = await chrome.tabs.query({ url: REFRESH_NOTICE_URLS });
  const version = chrome.runtime.getManifest().version;
  const iconUrl = await getUpdateNoticeIconUrl();
  await Promise.allSettled(
    tabs
      .filter((tab) => Number.isInteger(tab.id))
      .map((tab) =>
        chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: showUpdateNotificationBanner,
          args: [
            version, reason, noticeMode, toastPosition, durationSec,
            preferences?.[UPDATE_NOTICE_THEME_KEY] || "default", iconUrl,
          ],
        }),
      ),
  );
  return tabs.length;
}

const cache = new Map();
const inFlightFetches = new Map();
const channelSearchCache = new Map();
const categoryInfoCache = new Map();
const categoryInfoInFlight = new Map();
const commentTimestampCache = new Map();
const videoCommentCountCache = new Map();
const clipTagCache = new Map();
const clipTagInFlight = new Map();
const clipVaultFollowingImportControllers = new Map();
const collectionTaskQueue = [];
let activeCollectionTaskCount = 0;
let channelSearchQueue = Promise.resolve();
let lastChannelSearchStartedAt = 0;

const persistentStorage =
  chrome.storage && chrome.storage.local ? chrome.storage.local : null;

if (chrome.webRequest?.onCompleted) {
  chrome.webRequest.onCompleted.addListener(handleMakeClipDeleteCompleted, {
    urls: [`${MANAGE_API_BASE}/channels/*/clips/*`],
    types: ["xmlhttprequest"],
  });
}

// storage.session 을 사용하는 기능을 콘텐츠 스크립트에서도 읽고 쓸 수 있게 한다.
// 서비스 워커는 수시로 깨었다 죽으므로 최초 실행 시점에 매번 호출한다.
try {
  chrome.storage.session
    .setAccessLevel?.({ accessLevel: "TRUSTED_AND_UNTRUSTED_CONTEXTS" })
    .catch(() => {});
} catch {}

const LIVE_SEEK_BUTTONS_HIDDEN_ONCE_KEY = "cheeseLiveSeekButtonsHiddenOnce";
const FEATURE_HIDDEN_STORAGE_KEY = "cheeseFeatureHidden";
const PLAYER_BUTTON_SIDE_STORAGE_KEY = "cheesePlayerButtonSide";

async function hideLiveSeekButtonsOnce(reason) {
  const stored = await chrome.storage.local.get([
    LIVE_SEEK_BUTTONS_HIDDEN_ONCE_KEY,
    FEATURE_HIDDEN_STORAGE_KEY,
    PLAYER_BUTTON_SIDE_STORAGE_KEY,
  ]);
  if (stored?.[LIVE_SEEK_BUTTONS_HIDDEN_ONCE_KEY] === true) return;
  const update = { [LIVE_SEEK_BUTTONS_HIDDEN_ONCE_KEY]: true };
  if (reason === "update" && stored?.[PLAYER_BUTTON_SIDE_STORAGE_KEY] == null) {
    const flags = stored?.[FEATURE_HIDDEN_STORAGE_KEY];
    // 숨김 플래그(true=숨김). 되감기·앞으로는 liveRewind 하나가 함께 다룬다.
    update[FEATURE_HIDDEN_STORAGE_KEY] = {
      ...(flags && typeof flags === "object" ? flags : {}),
      liveSync: true,
      liveRewind: true,
    };
  }
  await chrome.storage.local.set(update);
}

// 오디오 믹서·외부 임베드 클립 믹서의 게인 슬라이더 최소 기본값을 50%에서 10%로 내렸다.
// 예전 기본값(50%)을 그대로 둔 이용자도 10%가 되도록 업데이트 때 한 번만 바꾼다(저장값이
// 없으면 코드 기본값 10%를 쓴다). 한 번만 한다 — 그 뒤에 직접 50%를 고르면 유지된다.
const MIXER_GAIN_MIN_STORAGE_KEYS = ["cheeseMixerGainMin", "cheeseEmbedClipGainMin"];
const MIXER_GAIN_MIN_DEFAULT_ONCE_KEY = "cheeseMixerGainMinDefault10Applied";
async function lowerMixerGainMinOnce(reason) {
  const stored = await chrome.storage.local.get([
    ...MIXER_GAIN_MIN_STORAGE_KEYS,
    MIXER_GAIN_MIN_DEFAULT_ONCE_KEY,
  ]);
  if (stored?.[MIXER_GAIN_MIN_DEFAULT_ONCE_KEY] === true) return;
  const update = { [MIXER_GAIN_MIN_DEFAULT_ONCE_KEY]: true };
  if (reason === "update") {
    for (const key of MIXER_GAIN_MIN_STORAGE_KEYS) {
      if (Number(stored?.[key]) === 0.5) update[key] = 0.1;
    }
  }
  await chrome.storage.local.set(update);
}

// '화질 바꾸기 버튼 표시'는 2026-11-24 부터 기본 켬이다. 예전 기본(숨김)이 저장된 기존 이용자도 업데이트 때
// 한 번 켠다. 예전에는 직접 끈 것과 기본값이 같이 저장된 것을 가릴 기록이 없어 모두 켠다. 이 뒤에 직접
// 끄면 cheeseFeatureUserSet 에 남아(설정 화면 기록) 다음에 기본값을 바꿔도 그 선택을 존중한다.
const QUALITY_BUTTON_SHOWN_ONCE_KEY = "cheeseQualityButtonShownOnce";
async function showQualityButtonOnce(reason) {
  const stored = await chrome.storage.local.get([
    QUALITY_BUTTON_SHOWN_ONCE_KEY,
    FEATURE_HIDDEN_STORAGE_KEY,
    "cheeseFeatureUserSet",
  ]);
  if (stored?.[QUALITY_BUTTON_SHOWN_ONCE_KEY] === true) return;
  const update = { [QUALITY_BUTTON_SHOWN_ONCE_KEY]: true };
  const flags = stored?.[FEATURE_HIDDEN_STORAGE_KEY];
  const userSet = stored?.cheeseFeatureUserSet?.qualityButton === true;
  if (reason === "update" && !userSet && flags && typeof flags === "object" && flags.qualityButton === true) {
    update[FEATURE_HIDDEN_STORAGE_KEY] = { ...flags, qualityButton: false };
  }
  await chrome.storage.local.set(update);
}

// 기본 봇 목록에 새로 넣은 봇(방장·매니저 채팅·채팅 하이라이트·배지 채팅 모아보기가 같이 쓴다). 목록을 한 번이라도
// 고친 이용자는 저장된 목록(cheeseVodRoleChatBots)을 써서 기본값이 바뀌어도 들어가지 않으므로, 업데이트 때 한 번만
// 더한다. 저장값이 없으면 기본 목록을 그대로 쓰니 손대지 않는다. 공백·대소문자만 다른 이름이 있으면 더하지 않는다.
const ROLE_BOTS_ADDED_KEY = "cheeseVodRoleChatBotsAdded";
const ROLE_BOTS_TO_ADD = Object.freeze(["아티 봇", "잼쿠봇", "프젝아봇"]);
async function addDefaultRoleBotsOnce() {
  const stored = await chrome.storage.local.get([ROLE_BOTS_ADDED_KEY, "cheeseVodRoleChatBots"]);
  const done = Array.isArray(stored?.[ROLE_BOTS_ADDED_KEY]) ? stored[ROLE_BOTS_ADDED_KEY] : [];
  const pending = ROLE_BOTS_TO_ADD.filter((name) => !done.includes(name));
  if (!pending.length) return;
  const update = { [ROLE_BOTS_ADDED_KEY]: [...done, ...pending] };
  const list = stored?.cheeseVodRoleChatBots;
  if (Array.isArray(list)) {
    const key = (name) => String(name || "").replace(/\s+/g, "").toLowerCase();
    const have = new Set(list.map(key));
    const add = pending.filter((name) => !have.has(key(name)));
    if (add.length) update.cheeseVodRoleChatBots = [...list, ...add];
  }
  await chrome.storage.local.set(update);
}

// 새로 생긴 플레이어 버튼의 '좁을 때 숨김' 기본(숨김). 눈 아이콘을 한 번이라도 눌러 목록을 저장한 이용자는 저장된
// 목록만 써서 새 버튼이 '좁을 때도 표시'로 들어간다. 업데이트 때 한 번만 목록에 더한다(저장값이 없으면 기본 규칙이
// 이미 숨김이라 손대지 않는다).
const PLAYER_COMPACT_ADDED_KEY = "cheesePlayerButtonCompactAdded";
// 라디오 모드(radio)는 2026-12-24 에 생겼다. 재생 속도(speed)는 새 버튼은 아니지만 2026-12-08 부터 '좁을 때 숨김'을 기본으로 한다(저장 목록에 한 번 더한다).
const PLAYER_COMPACT_TO_ADD = Object.freeze(["abLoop", "speed", "radio"]);
async function addPlayerCompactDefaultsOnce() {
  const stored = await chrome.storage.local.get([PLAYER_COMPACT_ADDED_KEY, "cheesePlayerButtonCompact"]);
  const done = Array.isArray(stored?.[PLAYER_COMPACT_ADDED_KEY]) ? stored[PLAYER_COMPACT_ADDED_KEY] : [];
  const pending = PLAYER_COMPACT_TO_ADD.filter((key) => !done.includes(key));
  if (!pending.length) return;
  const update = { [PLAYER_COMPACT_ADDED_KEY]: [...done, ...pending] };
  const list = stored?.cheesePlayerButtonCompact;
  if (Array.isArray(list)) {
    const add = pending.filter((key) => !list.includes(key));
    if (add.length) update.cheesePlayerButtonCompact = [...list, ...add];
  }
  await chrome.storage.local.set(update);
}

// 화질 바꾸기·라디오 모드·스트림 정보의 기본 자리를 설정 앞으로 옮겼다(2026-12-24). 저장값이 없으면 새 기본을 따르고
// 옮긴 적이 있으면 저장값을 쓴다. 다만 설정의 '위치 초기화'는 그때의 기본값을 저장해 왔기 때문에, 저장값이 옛 기본과
// 똑같으면 옮기지 않은 것으로 보고 한 번만 지운다(그 뒤에 직접 옛 배치로 옮긴 것은 그대로 둔다).
const PLAYER_BUTTON_OLD_DEFAULT_ONCE_KEY = "cheesePlayerButtonOldDefaultCleared";
const PLAYER_BUTTON_OLD_DEFAULT_ORDER = Object.freeze({
  left: ["rewind", "speed", "sync", "forward"],
  right: ["tabMute", "screenshot", "commentTs", "chatRecap", "chatGraph", "roleChat", "abLoop", "quality", "radio", "streamStats"],
});
function isOldDefaultPlayerButtonSide(value) {
  if (!value?.side || !value.order || !value.slot) return false;
  return ["left", "right"].every((grp) => {
    const order = value.order[grp];
    if (!Array.isArray(order)) return false;
    // 그 뒤에 생긴 버튼(구간 반복·라디오 모드)은 저장값에 없을 수 있다.
    const optional = ["abLoop", "radio"];
    const expected = PLAYER_BUTTON_OLD_DEFAULT_ORDER[grp].filter((key) => order.includes(key) || !optional.includes(key));
    const after = grp === "left" ? "pzp-playback-switch" : "custom__shop-button";
    return order.join() === expected.join() &&
      order.every((key) => value.side[key] === grp && value.slot[key]?.grp === grp && value.slot[key]?.after === after);
  });
}
async function clearOldDefaultPlayerButtonSideOnce(reason) {
  const stored = await chrome.storage.local.get([PLAYER_BUTTON_OLD_DEFAULT_ONCE_KEY, PLAYER_BUTTON_SIDE_STORAGE_KEY]);
  if (stored?.[PLAYER_BUTTON_OLD_DEFAULT_ONCE_KEY] === true) return;
  if (reason === "update" && isOldDefaultPlayerButtonSide(stored?.[PLAYER_BUTTON_SIDE_STORAGE_KEY])) {
    await chrome.storage.local.remove(PLAYER_BUTTON_SIDE_STORAGE_KEY);
  }
  await chrome.storage.local.set({ [PLAYER_BUTTON_OLD_DEFAULT_ONCE_KEY]: true });
}

// 타임라인 메모는 2026-12-24 부터 기본 끔이다. 메모를 남긴 적이 있는 이용자는 스위치를 만진 적이 없어도(저장값 없음)
// 업데이트 때 한 번 켬으로 적어 두어 버튼이 사라지지 않게 한다. 직접 켜거나 끈 값은 그대로 둔다.
// 메모 창만 열어 본 것은 쓴 것으로 보지 않는다(항목이 있거나 지운 메모가 남아 있어야 한다).
const TIMELINE_MEMO_ON_KEY = "cheeseTimelineMemoOn";
const TIMELINE_MEMO_DEFAULT_OFF_KEY = "cheeseTimelineMemoDefaultOffApplied";
async function keepTimelineMemoOnce(reason) {
  const stored = await chrome.storage.local.get([
    TIMELINE_MEMO_DEFAULT_OFF_KEY,
    TIMELINE_MEMO_ON_KEY,
    "cheeseTimelineMemoV1",
    "cheeseTimelineMemoTrash",
  ]);
  if (stored?.[TIMELINE_MEMO_DEFAULT_OFF_KEY] === true) return;
  const update = { [TIMELINE_MEMO_DEFAULT_OFF_KEY]: true };
  if (reason === "update" && typeof stored?.[TIMELINE_MEMO_ON_KEY] !== "boolean") {
    const list = (value) => (Array.isArray(value) ? value : []);
    const used =
      list(stored?.cheeseTimelineMemoV1).some((session) => list(session?.items).length > 0) ||
      list(stored?.cheeseTimelineMemoTrash).length > 0;
    if (used) update[TIMELINE_MEMO_ON_KEY] = true;
  }
  await chrome.storage.local.set(update);
}

// 사이드바 리더보드는 2026-12-24 부터 맨 위 메뉴가 기본 자리다. '서비스 바로가기'를 숨겨 리더보드도 보지 않던 이용자에게
// 업데이트 뒤 다시 나타나지 않게, 위치를 고른 적이 없으면 한 번 원래 자리(서비스 바로가기)로 적어 둔다.
const LEADERBOARD_POSITION_KEY = "cheeseSidebarLeaderboardPosition";
const LEADERBOARD_TOP_DEFAULT_KEY = "cheeseSidebarLeaderboardTopDefaultApplied";
async function keepLeaderboardHiddenOnce(reason) {
  const stored = await chrome.storage.local.get([LEADERBOARD_TOP_DEFAULT_KEY, LEADERBOARD_POSITION_KEY, "cheeseFeatureHidden"]);
  if (stored?.[LEADERBOARD_TOP_DEFAULT_KEY] === true) return;
  const update = { [LEADERBOARD_TOP_DEFAULT_KEY]: true };
  if (reason === "update" && !stored?.[LEADERBOARD_POSITION_KEY] && stored?.cheeseFeatureHidden?.sbServices === true) {
    update[LEADERBOARD_POSITION_KEY] = "services";
  }
  await chrome.storage.local.set(update);
}

// '실시간 따라잡기 버튼 표시'는 2026-11-28 부터 기본 켬이다. 예전 기본(숨김)이 저장된 기존 이용자도
// 업데이트 때 한 번 켠다(화질 바꾸기 버튼과 같은 방식). 설정에서 직접 끈 기록(cheeseFeatureUserSet)이
// 있으면 그대로 둔다. 2026-11-24 전에 직접 끈 것은 기본값과 가릴 기록이 없어 함께 켜진다.
const LIVE_SYNC_BUTTON_SHOWN_ONCE_KEY = "cheeseLiveSyncButtonShownOnce";
async function showLiveSyncButtonOnce(reason) {
  const stored = await chrome.storage.local.get([
    LIVE_SYNC_BUTTON_SHOWN_ONCE_KEY,
    FEATURE_HIDDEN_STORAGE_KEY,
    "cheeseFeatureUserSet",
  ]);
  if (stored?.[LIVE_SYNC_BUTTON_SHOWN_ONCE_KEY] === true) return;
  const update = { [LIVE_SYNC_BUTTON_SHOWN_ONCE_KEY]: true };
  const flags = stored?.[FEATURE_HIDDEN_STORAGE_KEY];
  const userSet = stored?.cheeseFeatureUserSet?.liveSync === true;
  if (reason === "update" && !userSet && flags && typeof flags === "object" && flags.liveSync === true) {
    update[FEATURE_HIDDEN_STORAGE_KEY] = { ...flags, liveSync: false };
  }
  await chrome.storage.local.set(update);
}

// 채팅 활성도·방장·매니저 채팅 버튼은 2026-11-28 부터 '좁을 때 숨김'을 받는다. 눈 아이콘을 한 번이라도
// 눌러 목록이 저장된 이용자는 새 버튼이 그 목록에 없어 좁아도 계속 보였다(저장값이 없으면 기본으로 숨김).
// 업데이트 때 한 번 두 버튼을 저장된 목록에 더한다. 그 뒤에 눈을 켜면 그대로 둔다.
const PLAYER_COMPACT_CHAT_BUTTONS_ONCE_KEY = "cheesePlayerCompactChatButtonsOnce";
async function addChatButtonsToPlayerCompactOnce(reason) {
  const stored = await chrome.storage.local.get([
    PLAYER_COMPACT_CHAT_BUTTONS_ONCE_KEY,
    "cheesePlayerButtonCompact",
  ]);
  if (stored?.[PLAYER_COMPACT_CHAT_BUTTONS_ONCE_KEY] === true) return;
  const update = { [PLAYER_COMPACT_CHAT_BUTTONS_ONCE_KEY]: true };
  const saved = stored?.cheesePlayerButtonCompact;
  if (reason === "update" && Array.isArray(saved)) {
    const next = [...saved];
    for (const key of ["chatGraph", "roleChat"]) if (!next.includes(key)) next.push(key);
    if (next.length !== saved.length) update.cheesePlayerButtonCompact = next;
  }
  await chrome.storage.local.set(update);
}

// 새 설치에서만 꺼 두는 옵션: 수신함 통나무파워 표시, 통나무파워 지우개, 헤더 바로가기
// 4개(전체 방송·인기 클립·카테고리·팔로잉). 이미 저장된 값(설정 불러오기 등)은 건드리지 않는다.
async function applyFreshInstallDefaults() {
  const stored = await chrome.storage.local.get([
    FEATURE_HIDDEN_STORAGE_KEY,
    "cheeseLogPowerEraser",
    "cheeseHeaderNav",
  ]);
  const update = {};
  const flags = stored?.[FEATURE_HIDDEN_STORAGE_KEY];
  const flagObject = flags && typeof flags === "object" ? flags : {};
  if (typeof flagObject.inboxLogPower !== "boolean") {
    // 숨김 플래그(true=숨김). 설정 화면에는 '수신함 통나무파워 표시' 로 뒤집어 보인다.
    update[FEATURE_HIDDEN_STORAGE_KEY] = { ...flagObject, inboxLogPower: true };
  }
  if (typeof stored?.cheeseLogPowerEraser !== "boolean") {
    update.cheeseLogPowerEraser = false;
  }
  const nav = stored?.cheeseHeaderNav;
  const navObject = nav && typeof nav === "object" ? nav : {};
  const navOff = {};
  for (const key of ["hdrLives", "hdrClips", "hdrCategory", "hdrFollowing"]) {
    if (typeof navObject[key] !== "boolean") navOff[key] = false;
  }
  if (Object.keys(navOff).length) update.cheeseHeaderNav = { ...navObject, ...navOff };
  if (Object.keys(update).length) await chrome.storage.local.set(update);
}

async function clearLegacyChatHistory() {
  try {
    const all = await chrome.storage.local.get(null);
    const keys = Object.keys(all || {}).filter((key) =>
      key.startsWith(CHAT_HISTORY_LEGACY_STORAGE_PREFIX),
    );
    if (keys.length) await chrome.storage.local.remove(keys);
  } catch {}
}

// 새 소식 토스트의 '커뮤니티 새 글 (치즈 플래터)'를 없앴다. 치지직이 같은 채널(알림 켠 팔로잉)의 커뮤니티 새 글을 수신함
// 알림으로 보내 두 스위치가 같은 글을 알렸다. 치지직 알림 쪽을 끄고 이것만 쓰던 이용자는 업데이트 때 치지직 알림 쪽을
// 켠다. 이것은 수신함 커뮤니티 소식 탭을 켜야 동작했으므로 탭이 켜져 있을 때만 옮긴다. 옮긴 뒤에는 옛 값이 없어 다시 하지 않는다.
async function moveCommunityToastToPost(reason) {
  if (reason !== "update") return;
  const stored = await chrome.storage.local.get(["cheeseNewsToast", FEATURE_HIDDEN_STORAGE_KEY]);
  const toast = stored?.cheeseNewsToast;
  if (!toast || typeof toast !== "object" || !("community" in toast)) return;
  const { community, ...next } = toast;
  if (community !== false && next.post === false && stored[FEATURE_HIDDEN_STORAGE_KEY]?.inboxCommunityNews === false) next.post = true;
  await chrome.storage.local.set({ cheeseNewsToast: next });
}

// 수신함 '커뮤니티 소식' 탭을 없앴다(치지직 알림 탭의 커뮤니티 새 글을 펼쳐 읽는다). 남은 저장값을 지운다.
// ⚠ moveCommunityToastToPost 가 inboxCommunityNews 를 읽으므로 반드시 그 뒤에 부른다.
const REMOVED_INBOX_COMMUNITY_KEYS = [
  "cheeseInboxCommunityCache",
  "cheeseInboxCommunityReadMap",
  "cheeseInboxCommunityOpenNewTab",
  "cheeseInboxCommunityRefreshMin",
];
const REMOVED_INBOX_COMMUNITY_FLAGS = ["inboxCommunityNews", "inboxCommunityNewsDot"];

async function removeInboxCommunityLeftovers(reason) {
  if (reason !== "update") return;
  await chrome.storage.local.remove(REMOVED_INBOX_COMMUNITY_KEYS);
  const mapKeys = [FEATURE_HIDDEN_STORAGE_KEY, "cheeseFeatureUserSet"];
  const stored = await chrome.storage.local.get(mapKeys);
  const update = {};
  for (const key of mapKeys) {
    const map = stored?.[key];
    if (!map || typeof map !== "object" || Array.isArray(map)) continue;
    if (!REMOVED_INBOX_COMMUNITY_FLAGS.some((flag) => flag in map)) continue;
    update[key] = { ...map };
    for (const flag of REMOVED_INBOX_COMMUNITY_FLAGS) delete update[key][flag];
  }
  if (Object.keys(update).length) await chrome.storage.local.set(update);
}

const REMOVED_SEARCH_RERANK_KEYS = [
  "cheeseSearchRerank",
  "cheeseSearchRerankPoolMax",
  "cheeseSearchRerankMoreStep",
  "cheeseSearchRerankWeights",
  "cheeseSearchRerankDefaultSort",
  "cheeseSearchLiveRerank",
  "cheeseSearchLiveRerankDefaultSort",
  "cheeseSearchLiveRerankWeights",
  "cheeseSearchClips",
  "cheeseSearchClipDirectPlay",
  "cheeseSearchClipWeights",
  "cheeseSearchClipSourcePreset",
  "cheeseSearchClipSourceWeights",
  "cheeseSearchClipSourceCustomWeights",
  "cheeseSearchClipMatchMode",
  "cheeseSearchClipDateFilter",
  "cheeseSearchClipDefaultSort",
  "cheeseSearchClipCandidateLimit",
  "cheeseSearchClipCategoryLimit",
  "cheeseSearchClipMoreStep",
];

chrome.runtime.onInstalled.addListener(async (details) => {
  // 설치 직후에는 항상, 업데이트 때는 사용자 설정에 따라 안내를 띄운다. 이미 열려 있던
  // 치지직 탭에는 새 콘텐츠 스크립트가 주입되지 않아 새로고침해야 최신 코드가 동작한다.
  if (details.reason !== "install" && details.reason !== "update") return;

  // v3까지는 치지직의 React 채팅 목록에 복제 행을 직접 넣었다. 새 구현은
  // storage.session의 방송별 버퍼만 쓰므로 업데이트 때 남은 로컬 복제본을 정리한다.
  await clearLegacyChatHistory();

  // 1.64.0: 치지직 검색이 탭·정렬·필터와 클립 검색을 직접 지원하게 되어 통합검색 재정렬(라이브·동영상·클립)
  // 기능을 지웠다. 그 설정값만 남지 않게 정리한다(멀티뷰·재생목록 다시보기 검색도 이제 서버 정렬을 쓴다).
  try {
    await chrome.storage.local.remove(REMOVED_SEARCH_RERANK_KEYS);
  } catch {}

  // 신규 설치에서는 현재 기능을 모두 기준점으로 삼아 NEW를 표시하지 않는다. 업데이트는
  // 설정 페이지가 data-new-feature로 선언한 기능 중 아직 확인하지 않은 항목만 표시한다.
  // 설치 직후 설정을 열지 않은 채 업데이트된 경우에도 신규 설치 기준점을 유지한다.
  try {
    if (details.reason === "install") {
      await chrome.storage.local.set({
        [SETTINGS_NEW_FEATURE_BASELINE_KEY]: true,
      });
      await chrome.storage.local.remove(SETTINGS_NEW_FEATURE_UPDATE_KEY);
    } else {
      const state = await chrome.storage.local.get(
        SETTINGS_NEW_FEATURE_BASELINE_KEY,
      );
      if (state?.[SETTINGS_NEW_FEATURE_BASELINE_KEY] !== true) {
        await chrome.storage.local.set({
          [SETTINGS_NEW_FEATURE_UPDATE_KEY]: true,
        });
      }
    }
  } catch (error) {
    console.warn("새 기능 표시 상태를 기록하지 못했습니다.", error);
  }

  // 실시간 따라잡기·라이브 되감기/앞으로 버튼은 지금 기본 숨김이지만, 예전 기본값(표시)이
  // 저장된 기존 이용자에게는 계속 보였다. 버튼 순서·위치를 바꾼 적이 없는(=이 버튼을 따로
  // 챙기지 않은) 이용자는 한 번 숨김으로 바꾼다. 한 번만 한다 — 그 뒤에 다시 켜면 유지된다.
  // 신규 설치는 이미 기본 숨김이라 표시만 남긴다(안 남기면 설치 후 켠 버튼을 다음
  // 업데이트에서 꺼 버린다).
  try {
    await hideLiveSeekButtonsOnce(details.reason);
  } catch (error) {
    console.warn("되감기·따라잡기 버튼 기본값을 바꾸지 못했습니다.", error);
  }

  try {
    await moveCommunityToastToPost(details.reason);
    // 옮기지 못했으면 옛 값을 남겨 다음 업데이트에서 다시 옮긴다.
    await removeInboxCommunityLeftovers(details.reason);
  } catch (error) {
    console.warn("커뮤니티 새 글 설정을 정리하지 못했습니다.", error);
  }

  try {
    await lowerMixerGainMinOnce(details.reason);
  } catch (error) {
    console.warn("게인 슬라이더 최소 기본값을 바꾸지 못했습니다.", error);
  }

  try {
    await showQualityButtonOnce(details.reason);
  } catch (error) {
    console.warn("화질 바꾸기 버튼 기본값을 바꾸지 못했습니다.", error);
  }

  try {
    await showLiveSyncButtonOnce(details.reason);
  } catch (error) {
    console.warn("실시간 따라잡기 버튼 기본값을 바꾸지 못했습니다.", error);
  }

  try {
    await keepLeaderboardHiddenOnce(details.reason);
  } catch (error) {
    console.warn("리더보드 위치 기본값을 바꾸지 못했습니다.", error);
  }

  // 위 hideLiveSeekButtonsOnce 가 저장값 유무를 보므로 그 뒤에 한다.
  try {
    await clearOldDefaultPlayerButtonSideOnce(details.reason);
  } catch (error) {
    console.warn("플레이어 버튼 기본 위치를 바꾸지 못했습니다.", error);
  }

  try {
    await keepTimelineMemoOnce(details.reason);
  } catch (error) {
    console.warn("타임라인 메모 기본값을 바꾸지 못했습니다.", error);
  }

  try {
    await addPlayerCompactDefaultsOnce();
  } catch (error) {
    console.warn("새 플레이어 버튼의 '좁을 때 숨김' 기본값을 더하지 못했습니다.", error);
  }

  try {
    await addDefaultRoleBotsOnce();
  } catch (error) {
    console.warn("기본 봇 목록에 새 봇을 더하지 못했습니다.", error);
  }

  try {
    await addChatButtonsToPlayerCompactOnce(details.reason);
  } catch (error) {
    console.warn("채팅 버튼 '좁을 때 숨김' 기본값을 더하지 못했습니다.", error);
  }

  // 새 설치만 꺼짐으로 시작하는 옵션. 코드의 미설정 기본값(켜짐)은 그대로 둬서, 저장값이
  // 없는 기존 이용자는 지금처럼 켜진 채 남는다.
  if (details.reason === "install") {
    try {
      await applyFreshInstallDefaults();
    } catch (error) {
      console.warn("새 설치 기본값을 기록하지 못했습니다.", error);
    }
  }

  // 예전 버전은 제외 필터 버튼의 미설정 기본값이 ON이었다. 저장값이 없는 기존 사용자는
  // 종전 상태를 유지하고, 신규 설치만 OFF로 시작한다. 명시된 사용자 값은 덮어쓰지 않는다.
  try {
    const stored = await chrome.storage.local.get(LIVE_TAG_FILTER_BUTTON_KEY);
    if (
      !Object.prototype.hasOwnProperty.call(
        stored || {},
        LIVE_TAG_FILTER_BUTTON_KEY,
      )
    ) {
      await chrome.storage.local.set({
        [LIVE_TAG_FILTER_BUTTON_KEY]: details.reason === "update",
      });
    }
  } catch (error) {
    console.warn("제외 필터 버튼 기본값을 초기화하지 못했습니다.", error);
  }

  // 되감기 바도 예전 기본값이 ON이었다. 같은 방식으로 기존 사용자는 종전 상태를
  // 유지하고(업데이트=ON), 신규 설치만 OFF로 시작한다.
  try {
    const stored = await chrome.storage.local.get(LIVE_SEEK_BAR_KEY);
    if (
      !Object.prototype.hasOwnProperty.call(stored || {}, LIVE_SEEK_BAR_KEY)
    ) {
      await chrome.storage.local.set({
        [LIVE_SEEK_BAR_KEY]: details.reason === "update",
      });
    }
  } catch (error) {
    console.warn("되감기 바 기본값을 초기화하지 못했습니다.", error);
  }

  // 기본값을 OFF 로 바꾼 항목들. 저장값이 없는 기존 사용자는 업데이트 시 종전
  // 동작(ON)을 명시 저장해 유지하고, 신규 설치만 새 기본값(OFF)으로 시작한다.
  try {
    const stored = await chrome.storage.local.get(DEFAULT_OFF_MIGRATION_KEYS);
    const patch = {};
    for (const key of DEFAULT_OFF_MIGRATION_KEYS) {
      if (!Object.prototype.hasOwnProperty.call(stored || {}, key)) {
        patch[key] = details.reason === "update";
      }
    }
    if (Object.keys(patch).length) await chrome.storage.local.set(patch);
  } catch (error) {
    console.warn("기본값 변경 항목을 초기화하지 못했습니다.", error);
  }

  // 기본 숨김으로 바꾼 기능들(cheeseFeatureHidden 안의 'true=숨김').
  // ⚠ 업데이트 사용자는 false(=보임)를 명시 저장해야 한다. 키가 없으면 새 기본값인
  //   '숨김'이 적용돼, 쓰던 버튼이 업데이트 후 갑자기 사라진다.
  try {
    const stored = await chrome.storage.local.get(FEATURE_HIDDEN_KEY);
    const current = stored?.[FEATURE_HIDDEN_KEY];
    const next = current && typeof current === "object" ? { ...current } : {};
    let changed = false;
    for (const key of DEFAULT_HIDDEN_MIGRATION_KEYS) {
      if (typeof next[key] !== "boolean") {
        next[key] = details.reason !== "update"; // 신규 설치만 숨김
        changed = true;
      }
    }
    if (changed) await chrome.storage.local.set({ [FEATURE_HIDDEN_KEY]: next });
  } catch (error) {
    console.warn("기본 숨김 기능을 초기화하지 못했습니다.", error);
  }

  try {
    if ((await masterStateReady) === false) return;
    let noticeMode = UPDATE_NOTICE_DEFAULT_MODE;
    let durationSec = UPDATE_NOTICE_DEFAULT_DURATION_SEC;
    let toastPosition = UPDATE_NOTICE_DEFAULT_TOAST_POSITION;
    let noticeTheme = "default";
    if (details.reason === "update") {
      const preferences = await chrome.storage.local.get([
        UPDATE_NOTICE_ENABLED_KEY,
        UPDATE_NOTICE_MODE_KEY,
        UPDATE_NOTICE_DURATION_KEY,
        UPDATE_NOTICE_TOAST_POSITION_KEY,
        UPDATE_NOTICE_THEME_KEY,
      ]);
      if (preferences?.[UPDATE_NOTICE_ENABLED_KEY] === false) return;
      const storedMode = preferences?.[UPDATE_NOTICE_MODE_KEY];
      if (UPDATE_NOTICE_MODES.has(storedMode)) noticeMode = storedMode;
      const storedDuration = Number(preferences?.[UPDATE_NOTICE_DURATION_KEY]);
      if (UPDATE_NOTICE_DURATIONS.has(storedDuration)) {
        durationSec = storedDuration;
      }
      const storedToastPosition =
        preferences?.[UPDATE_NOTICE_TOAST_POSITION_KEY];
      if (UPDATE_NOTICE_TOAST_POSITIONS.has(storedToastPosition)) {
        toastPosition = storedToastPosition;
      }
      noticeTheme = preferences?.[UPDATE_NOTICE_THEME_KEY] || "default";
    }

    const tabs = await chrome.tabs.query({
      url: ["https://chzzk.naver.com/*", "https://studio.chzzk.naver.com/*"],
    });
    const version = chrome.runtime.getManifest().version;
    const iconUrl = await getUpdateNoticeIconUrl();

    await Promise.allSettled(
      tabs
        .filter((tab) => Number.isInteger(tab.id))
        .map((tab) =>
          chrome.scripting.executeScript({
            target: { tabId: tab.id },
            func: showUpdateNotificationBanner,
            args: [
              version,
              details.reason,
              noticeMode,
              toastPosition,
              durationSec,
              noticeTheme,
              iconUrl,
            ],
          }),
        ),
    );
  } catch (error) {
    console.warn("안내 배너를 표시하지 못했습니다.", error);
  }
});

// 페이지에 주입해 실행한다(바깥 변수를 쓸 수 없다). 상단 고정·잠시 표시는 위쪽 가운데, 토스트는 고른 위치에 같은 카드를 띄운다.
function showUpdateNotificationBanner(
  version,
  reason,
  requestedMode,
  requestedToastPosition,
  requestedDurationSec,
  requestedTheme,
  iconUrl,
) {
  const bannerId = "cheese-search-ext-update-banner";
  document.getElementById(bannerId)?.remove();

  const requestedDuration = Number(requestedDurationSec);
  const durationMs = ([3, 5, 10, 15].includes(requestedDuration) ? requestedDuration : 3) * 1000;
  const mode =
    reason === "install" || !["fixed", "temporary", "toast"].includes(requestedMode)
      ? "fixed"
      : requestedMode;
  const isTransient = mode !== "fixed";
  const position =
    mode === "toast" && /^(top|middle|bottom)-(left|center|right)$/.test(requestedToastPosition)
      ? requestedToastPosition
      : "top-center";
  const [row, column] = position.split("-");
  const edge = mode === "toast" ? 20 : 10;

  // 기본 색은 페이지 밝기를 따른다. 치지직은 theme_dark, 그 밖의 페이지(스튜디오·카페 등)는 바탕색으로 판단한다.
  const isDarkPage = () => {
    if (document.querySelector(".theme_dark")) return true;
    for (const el of [document.body, document.documentElement]) {
      const parts = el && getComputedStyle(el).backgroundColor.match(/[\d.]+/g)?.map(Number);
      if (!parts || parts.length < 3 || parts[3] === 0) continue;
      return parts[0] * 0.299 + parts[1] * 0.587 + parts[2] * 0.114 < 128;
    }
    return false;
  };
  const theme = ["cheese", "mint"].includes(requestedTheme)
    ? requestedTheme
    : isDarkPage() ? "dark" : "light";

  // 숫자로 끝나는 버전을 읽은 소리에 맞춘다(0·3·6 은 '으로', 나머지는 '로').
  const versionTo = `v${version}${/[036]$/.test(String(version)) ? "으로" : "로"}`;
  const [title, detail] = {
    install: [`치즈 플래터 v${version} 설치를 마쳤습니다`, "새로고침하면 이 페이지에 적용됩니다"],
    update: [`치즈 플래터 ${versionTo} 업데이트했습니다`, "새로고침하면 이 페이지에 적용됩니다"],
    "master-enabled": ["치즈 플래터 사용을 켰습니다", "새로고침하면 이 페이지에 기능이 적용됩니다"],
    "master-disabled": ["치즈 플래터 사용을 중지했습니다", "새로고침하면 이 페이지에 남은 기능이 정리됩니다"],
    "settings-import": ["치즈 플래터 설정을 불러왔습니다", "새로고침하면 이 페이지에 새 설정이 적용됩니다"],
  }[reason] || ["치즈 플래터 설정이 바뀌었습니다", "새로고침하면 이 페이지에 적용됩니다"];
  const closeLabel =
    reason === "install" ? "설치 안내 닫기"
      : reason === "update" ? "업데이트 안내 닫기"
        : "설정 변경 안내 닫기";

  // 페이지의 button·span 규칙이 섞이지 않게 섀도 루트 안에 그린다.
  const banner = document.createElement("div");
  banner.id = bannerId;
  banner.style.cssText = [
    "all:initial",
    "position:fixed",
    "z-index:2147483647",
    row === "middle" ? "top:50%" : `${row}:${edge}px`,
    column === "center" ? "left:50%" : `${column}:20px`,
    `transform:translate(${column === "center" ? "-50%" : "0"},${row === "middle" ? "-50%" : "0"})`,
  ].join(";");
  const root = banner.attachShadow({ mode: "open" });
  root.innerHTML = `
    <style>
      .card { --text:#16181c; --sub:#6a717c; --button:#16181c; --button-text:#fff; --hover:rgba(0,0,0,.07);
        --line:#00c78a; --border:rgba(0,0,0,.08); --bg:#fff; --shadow:0 10px 30px rgba(0,0,0,.16),0 2px 6px rgba(0,0,0,.08);
        position:relative; display:flex; align-items:center; gap:12px; box-sizing:border-box; width:max-content;
        max-width:min(520px,calc(100vw - 24px)); padding:10px 10px 10px 14px; overflow:hidden;
        border:1px solid var(--border); border-radius:14px; background:var(--bg); box-shadow:var(--shadow); color:var(--text);
        font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;
        font-size:14px; font-weight:400; line-height:20px; text-align:left; word-break:keep-all;
        opacity:0; transform:translateY(${row === "bottom" ? "16px" : "-16px"});
        transition:opacity .24s ease,transform .32s cubic-bezier(.22,1,.36,1); }
      .card.is-shown { opacity:1; transform:none; }
      .card.is-dark { --text:#f4f5f7; --sub:#a5abb6; --button:#00ffa3; --button-text:#08110d; --hover:rgba(255,255,255,.1);
        --line:#00ffa3; --border:rgba(255,255,255,.1); --bg:#26292f; --shadow:0 12px 32px rgba(0,0,0,.5); }
      .card.is-cheese { --text:#2a1d00; --sub:#6b4a00; --button:#2a1d00; --button-text:#ffe28a; --hover:rgba(42,29,0,.12);
        --line:#2a1d00; --border:rgba(42,29,0,.14); --bg:#ffd257; }
      .card.is-mint { --text:#04261a; --sub:#0a5a3f; --button:#04261a; --button-text:#7dffcf; --hover:rgba(4,38,26,.12);
        --line:#04261a; --border:rgba(4,38,26,.14); --bg:#4df0b4; }
      img { display:block; flex:none; width:32px; height:32px; }
      .text { display:grid; flex:1 1 auto; min-width:0; }
      strong { font-weight:700; }
      .text span { color:var(--sub); }
      button { flex:none; margin:0; border:0; font:inherit; cursor:pointer; }
      button:focus-visible { outline:2px solid var(--button); outline-offset:2px; }
      .refresh { display:inline-flex; align-items:center; justify-content:center; gap:6px; box-sizing:border-box;
        height:32px; margin-left:8px; padding:0 14px; border-radius:8px; background:var(--button); color:var(--button-text);
        font-size:13px; font-weight:700; white-space:nowrap; }
      .refresh:hover { filter:brightness(.93); }
      .refresh:disabled { cursor:default; filter:none; opacity:.8; }
      .refresh svg { display:none; width:14px; height:14px; }
      .card.is-loading .refresh svg { display:block; animation:spin .8s linear infinite; }
      .close { display:grid; place-items:center; width:28px; height:28px; padding:0; border-radius:50%; background:none; color:var(--sub); }
      .close:hover { background:var(--hover); color:var(--text); }
      .card.is-loading .close { display:none; }
      .left { position:absolute; right:0; bottom:0; left:0; height:2px; background:var(--line); transform-origin:left; }
      .card.is-loading .left { display:none; }
      @keyframes spin { to { transform:rotate(360deg); } }
      @media (max-width:480px) { .card { gap:8px; } img { width:26px; height:26px; } .refresh { margin-left:0; } }
      @media (prefers-reduced-motion:reduce) { .card { transition:none; } .left { display:none; } .card.is-loading .refresh svg { animation-duration:2.4s; } }
    </style>
    <div class="card is-${theme}" role="status" aria-live="polite">
      <img alt="" width="32" height="32">
      <div class="text"><strong></strong><span></span></div>
      <button type="button" class="refresh" data-cheese-search-update-refresh>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-6.2-8.6"/></svg><b>새로고침</b>
      </button>
      <button type="button" class="close" data-cheese-search-update-close>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>
      ${isTransient ? '<i class="left"></i>' : ""}
    </div>`;

  const card = root.querySelector(".card");
  const icon = root.querySelector("img");
  const detailText = root.querySelector(".text span");
  const refreshButton = root.querySelector(".refresh");
  const refreshLabel = refreshButton.querySelector("b");
  const closeButton = root.querySelector(".close");
  root.querySelector("strong").textContent = title;
  detailText.textContent = detail;
  closeButton.setAttribute("aria-label", closeLabel);
  icon.addEventListener("error", () => icon.remove());
  if (iconUrl) icon.src = iconUrl;
  else icon.remove();

  (document.body || document.documentElement).appendChild(banner);
  requestAnimationFrame(() => requestAnimationFrame(() => card.classList.add("is-shown")));

  // 남은 시간: 마우스를 올리거나 안에 초점이 있는 동안 멈추고, 벗어나면 남은 만큼 이어서 줄어든다.
  let remaining = durationMs;
  let startedAt = 0;
  let dismissTimer = 0;
  let stopped = !isTransient;
  const line = root.querySelector(".left")?.animate?.(
    [{ transform: "scaleX(1)" }, { transform: "scaleX(0)" }],
    { duration: durationMs, fill: "forwards" },
  );
  line?.pause();

  function pauseDismiss() {
    if (!dismissTimer) return;
    clearTimeout(dismissTimer);
    dismissTimer = 0;
    remaining = Math.max(600, remaining - (Date.now() - startedAt));
    line?.pause();
  }

  function resumeDismiss() {
    if (stopped || dismissTimer || !banner.isConnected) return;
    startedAt = Date.now();
    dismissTimer = setTimeout(dismiss, remaining);
    line?.play();
  }

  function dismiss() {
    stopped = true;
    clearTimeout(dismissTimer);
    dismissTimer = 0;
    card.classList.remove("is-shown");
    setTimeout(() => banner.remove(), 320);
  }

  refreshButton.addEventListener("click", () => {
    stopped = true;
    clearTimeout(dismissTimer);
    dismissTimer = 0;
    // 폭을 붙잡아 카드가 튀지 않게 한다. 길어진 버튼은 닫기 버튼 자리를 쓴다.
    card.style.width = `${card.offsetWidth}px`;
    refreshButton.disabled = true;
    refreshLabel.textContent = "새로고침 중";
    detailText.textContent = "페이지를 다시 불러오는 중입니다";
    card.classList.add("is-loading");
    location.reload();
    // '사이트를 새로고침할까요?' 확인 창에서 취소하면 페이지가 그대로 남는다. 다시 누를 수 있게 되돌린다.
    setTimeout(() => {
      refreshButton.disabled = false;
      refreshLabel.textContent = "새로고침";
      detailText.textContent = detail;
      card.classList.remove("is-loading");
      card.style.width = "";
    }, 10000);
  });

  closeButton.addEventListener("click", dismiss);

  if (isTransient) {
    let hovered = false;
    const update = () => {
      if (hovered || root.activeElement) pauseDismiss();
      else resumeDismiss();
    };
    banner.addEventListener("mouseenter", () => { hovered = true; update(); });
    banner.addEventListener("mouseleave", () => { hovered = false; update(); });
    root.addEventListener("focusin", update);
    root.addEventListener("focusout", () => setTimeout(update, 0));
    resumeDismiss();
  }
}

const cacheHydration = hydrateCachesFromStorage();

async function hydrateCachesFromStorage() {
  if (!persistentStorage) return;
  try {
    const all = await persistentStorage.get(null);
    const now = Date.now();
    const chunks = new Map();
    const expiredKeysToRemove = [];

    for (const [storageKey, entry] of Object.entries(all || {})) {
      if (!entry || typeof entry !== "object") continue;
      if (storageKey.startsWith(CHANNEL_SEARCH_STORAGE_PREFIX)) {
        channelSearchCache.set(
          storageKey.slice(CHANNEL_SEARCH_STORAGE_PREFIX.length),
          entry,
        );
        continue;
      }
      if (!storageKey.startsWith(CACHE_STORAGE_PREFIX)) continue;
      const rawKey = storageKey.slice(CACHE_STORAGE_PREFIX.length);
      const separatorIndex = rawKey.indexOf(CACHE_CHUNK_SEPARATOR);
      if (separatorIndex < 0) {
        const createdAt = Number(entry?.createdAt || 0);
        if (createdAt && now - createdAt >= CACHE_TTL_MS) {
          expiredKeysToRemove.push(storageKey);
          continue;
        }
        cache.set(rawKey, entry);
        continue;
      }
      const baseKey = rawKey.slice(0, separatorIndex);
      const chunkIndex = Number(
        rawKey.slice(separatorIndex + CACHE_CHUNK_SEPARATOR.length),
      );
      if (!chunks.has(baseKey)) chunks.set(baseKey, []);
      chunks.get(baseKey).push({ chunkIndex, entry, storageKey });
    }

    for (const [baseKey, parts] of chunks.entries()) {
      const meta = cache.get(baseKey);
      const chunkStorageKeys = parts.map((p) => p.storageKey);
      if (!meta?.value || !Number.isInteger(meta.value.__chunkCount)) {
        expiredKeysToRemove.push(...chunkStorageKeys);
        continue;
      }
      parts.sort((a, b) => a.chunkIndex - b.chunkIndex);
      if (parts.length !== meta.value.__chunkCount) {
        cache.delete(baseKey);
        expiredKeysToRemove.push(
          `${CACHE_STORAGE_PREFIX}${baseKey}`,
          ...chunkStorageKeys,
        );
        continue;
      }
      const field = meta.value.__chunkField || "clips";
      const merged = [];
      for (const part of parts) {
        const chunk = part.entry?.value?.[field];
        if (Array.isArray(chunk)) merged.push(...chunk);
      }
      const { __chunkCount: _c, __chunkField: _f, ...rest } = meta.value;
      cache.set(baseKey, {
        ...meta,
        value: { ...rest, [field]: merged },
      });
    }

    if (expiredKeysToRemove.length) {
      try {
        await persistentStorage.remove(expiredKeysToRemove);
      } catch {
        // ignore
      }
    }
  } catch (error) {
    console.warn("[치즈 플래터] cache hydration failed", error);
  }
}

async function readCache(key) {
  const hit = cache.get(key);
  if (hit) return hit;
  await cacheHydration;
  return cache.get(key) || null;
}

const CLIP_PERSIST_FIELDS = [
  "clipUID",
  "clipTitle",
  "clipCategory",
  "clipCategoryValue",
  "categoryValue",
  "categoryType",
  "ownerChannelId",
  "thumbnailImageUrl",
  "readCount",
  "duration",
  "publishDateAt",
  "publishDate",
  "createdDate",
  "commentCount",
  "commentCountFetchedAt",
  "likeCount",
  "likeCountFetchedAt",
  "deletedAt",
  "missingCount",
];

const VIDEO_PERSIST_FIELDS = [
  "videoNo",
  "videoTitle",
  "videoCategory",
  "videoCategoryValue",
  "categoryType",
  "thumbnailImageUrl",
  "duration",
  "readCount",
  "viewCount",
  "commentCount",
  "commentCountFetchedAt",
  "livePv",
  "publishDateAt",
  "publishDate",
  "videoType",
  "adult",
  "tags",
  "watchTimeline",
];

function pickFields(item, fields) {
  if (!item || typeof item !== "object") return item;
  const result = {};
  for (const field of fields) {
    if (item[field] !== undefined) result[field] = item[field];
  }
  return result;
}

function slimEntryForPersist(entry) {
  if (!entry?.value) return entry;
  const value = entry.value;
  const slimValue = { ...value };
  if (Array.isArray(value.clips)) {
    slimValue.clips = value.clips.map((clip) =>
      pickFields(clip, CLIP_PERSIST_FIELDS),
    );
  }
  if (Array.isArray(value.allClips)) {
    slimValue.allClips = value.allClips.map((clip) =>
      pickFields(clip, CLIP_PERSIST_FIELDS),
    );
  }
  if (Array.isArray(value.videos)) {
    slimValue.videos = value.videos.map((video) => {
      const slim = pickFields(video, VIDEO_PERSIST_FIELDS);
      const channelObj = video?.channel;
      const channelMeta = channelObj?.channelName
        ? {
            channelId: channelObj.channelId,
            channelName: channelObj.channelName,
            channelImageUrl: channelObj.channelImageUrl,
            ...verifiedMarkFields(channelObj),
          }
        : null;
      if (channelMeta) slim.channel = channelMeta;
      return slim;
    });
  }
  return { ...entry, value: slimValue };
}

async function writeCache(key, entry) {
  cache.set(key, entry);
  if (!persistentStorage) return;
  await persistCacheEntry(key, entry);
}

async function persistCacheEntry(key, entry) {
  if (!persistentStorage) return;
  const slimEntry = slimEntryForPersist(entry);

  await removeChunkedStorageEntries(key);
  const writePlan = buildPersistWritePlan(key, slimEntry);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await writeStoragePlan(writePlan);
      return;
    } catch (error) {
      const message = String(error?.message || error || "");
      if (!/quota/i.test(message)) {
        console.warn("[치즈 플래터] cache persist failed", error);
        await removeChunkedStorageEntries(key);
        return;
      }
      const evicted = await evictOldestCacheEntry(key);
      if (!evicted) {
        console.info(
          "[치즈 플래터] storage quota exhausted — keeping cache in memory only",
        );
        await removeChunkedStorageEntries(key);
        try {
          await persistentStorage.remove(`${CACHE_STORAGE_PREFIX}${key}`);
        } catch {
          // ignore
        }
        return;
      }
    }
  }
}

function buildPersistWritePlan(key, slimEntry) {
  const baseStorageKey = `${CACHE_STORAGE_PREFIX}${key}`;
  const value = slimEntry?.value;
  if (!value) return [{ [baseStorageKey]: slimEntry }];

  const chunkField = Array.isArray(value.clips)
    ? "clips"
    : Array.isArray(value.videos)
      ? "videos"
      : null;
  const list = chunkField ? value[chunkField] : null;
  if (!chunkField || !list || list.length <= CACHE_CHUNK_SIZE) {
    return [{ [baseStorageKey]: slimEntry }];
  }

  const chunks = [];
  for (let i = 0; i < list.length; i += CACHE_CHUNK_SIZE) {
    chunks.push(list.slice(i, i + CACHE_CHUNK_SIZE));
  }
  const { allClips: _allClips, ...metaValueRest } = value;
  const metaValue = {
    ...metaValueRest,
    [chunkField]: [],
    __chunkCount: chunks.length,
    __chunkField: chunkField,
  };
  const writes = [{ [baseStorageKey]: { ...slimEntry, value: metaValue } }];
  chunks.forEach((chunk, index) => {
    const chunkKey = `${baseStorageKey}${CACHE_CHUNK_SEPARATOR}${index}`;
    writes.push({
      [chunkKey]: {
        createdAt: slimEntry.createdAt,
        value: { [chunkField]: chunk },
      },
    });
  });
  return writes;
}

async function writeStoragePlan(writes) {
  for (const write of writes) {
    await persistentStorage.set(write);
  }
}

async function removeChunkedStorageEntries(key) {
  if (!persistentStorage) return;
  const baseStorageKey = `${CACHE_STORAGE_PREFIX}${key}`;
  const prefix = `${baseStorageKey}${CACHE_CHUNK_SEPARATOR}`;
  let all;
  try {
    all = await persistentStorage.get(null);
  } catch {
    return;
  }
  const toRemove = Object.keys(all || {}).filter((storageKey) =>
    storageKey.startsWith(prefix),
  );
  if (!toRemove.length) return;
  try {
    await persistentStorage.remove(toRemove);
  } catch {
    // ignore
  }
}

async function evictOldestCacheEntry(skipKey) {
  if (!persistentStorage) return false;
  let all;
  try {
    all = await persistentStorage.get(null);
  } catch {
    return false;
  }
  let oldestBaseKey = null;
  let oldestCreatedAt = Infinity;
  for (const [storageKey, entry] of Object.entries(all || {})) {
    if (!storageKey.startsWith(CACHE_STORAGE_PREFIX)) continue;
    const rawKey = storageKey.slice(CACHE_STORAGE_PREFIX.length);
    const separatorIndex = rawKey.indexOf(CACHE_CHUNK_SEPARATOR);
    if (separatorIndex >= 0) continue;
    if (rawKey === skipKey) continue;
    const createdAt = Number(entry?.createdAt || 0);
    if (createdAt < oldestCreatedAt) {
      oldestCreatedAt = createdAt;
      oldestBaseKey = rawKey;
    }
  }
  if (!oldestBaseKey) return false;
  const baseStorageKey = `${CACHE_STORAGE_PREFIX}${oldestBaseKey}`;
  const chunkPrefix = `${baseStorageKey}${CACHE_CHUNK_SEPARATOR}`;
  const toRemove = [baseStorageKey];
  for (const storageKey of Object.keys(all)) {
    if (storageKey.startsWith(chunkPrefix)) toRemove.push(storageKey);
  }
  try {
    await persistentStorage.remove(toRemove);
    cache.delete(oldestBaseKey);
    return true;
  } catch {
    return false;
  }
}

async function readChannelSearchCache(key) {
  const hit = channelSearchCache.get(key);
  if (hit) return hit;
  await cacheHydration;
  return channelSearchCache.get(key) || null;
}

function writeChannelSearchCache(key, value) {
  channelSearchCache.set(key, value);
  if (!persistentStorage) return;
  persistentStorage
    .set({ [`${CHANNEL_SEARCH_STORAGE_PREFIX}${key}`]: value })
    .catch((error) => {
      console.warn("[치즈 플래터] channel cache persist failed", error);
    });
}

function cacheKey({ channelId, videoType = "", sortType = "LATEST" }) {
  return `${channelId}:${videoType}:${sortType}`;
}

function clipCacheKey({ channelId, filterType = "ALL", orderType = "RECENT" }) {
  return `clips:${channelId}:${filterType}:${orderType}`;
}

function inFlightKey(request) {
  const metricSort = getSortMetricType(request.sort);
  const metricSuffix = metricSort ? `:${metricSort}` : "";
  if (request.contentType === "clips") {
    return `${clipCacheKey(request)}${metricSuffix}:${request.forceRefresh ? "force" : "normal"}`;
  }
  return `videos:${cacheKey(request)}${metricSuffix}:${request.forceRefresh ? "force" : "normal"}`;
}

function normalizeError(error) {
  if (error instanceof Error) return error.message;
  return String(error);
}

function normalizeChannelName(value) {
  return String(value || "")
    .trim()
    .toLocaleLowerCase("ko-KR");
}

function createAbortError() {
  const error = new Error("검색이 중지되었습니다.");
  error.name = "AbortError";
  return error;
}

function isAbortError(error) {
  return error?.name === "AbortError";
}

function throwIfAborted(signal) {
  if (signal?.aborted) throw createAbortError();
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    throwIfAborted(signal);
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", handleAbort);
      resolve();
    }, ms);
    const handleAbort = () => {
      clearTimeout(timer);
      reject(createAbortError());
    };
    signal?.addEventListener("abort", handleAbort, { once: true });
  });
}

async function fetchVideoPage(request) {
  let lastError = null;

  for (let attempt = 0; attempt <= FETCH_RETRY_DELAYS_MS.length; attempt += 1) {
    try {
      throwIfAborted(request.signal);
      return await fetchVideoPageOnce(request);
    } catch (error) {
      if (isAbortError(error)) throw error;
      lastError = error;
      if (attempt >= FETCH_RETRY_DELAYS_MS.length) break;
      await sleep(FETCH_RETRY_DELAYS_MS[attempt], request.signal);
    }
  }

  throw lastError;
}

async function fetchVideoPageOnce({
  channelId,
  page,
  videoType = "",
  sortType = "LATEST",
  signal,
}) {
  const url = new URL(`${API_BASE}/${channelId}/videos`);
  url.searchParams.set("sortType", sortType);
  url.searchParams.set("pagingType", "PAGE");
  url.searchParams.set("page", String(page));
  url.searchParams.set("size", String(PAGE_SIZE));
  url.searchParams.set("publishDateAt", "");
  url.searchParams.set("videoType", videoType);

  const response = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    signal,
    headers: {
      accept: "application/json, text/plain, */*",
    },
  });

  if (!response.ok) {
    throw new Error(`CHZZK API 요청 실패: HTTP ${response.status}`);
  }

  const payload = await response.json();
  if (payload.code !== 200 || !payload.content) {
    throw new Error(payload.message || "CHZZK API 응답을 읽을 수 없습니다.");
  }

  return payload.content;
}

async function fetchClipPage(request) {
  let lastError = null;

  for (let attempt = 0; attempt <= FETCH_RETRY_DELAYS_MS.length; attempt += 1) {
    try {
      throwIfAborted(request.signal);
      return await fetchClipPageOnce(request);
    } catch (error) {
      if (isAbortError(error)) throw error;
      lastError = error;
      if (attempt >= FETCH_RETRY_DELAYS_MS.length) break;
      await sleep(FETCH_RETRY_DELAYS_MS[attempt], request.signal);
    }
  }

  throw lastError;
}

async function fetchClipPageOnce({
  channelId,
  cursor = {},
  filterType = "ALL",
  orderType = "RECENT",
  signal,
}) {
  const url = new URL(`${API_BASE}/${channelId}/clips`);
  url.searchParams.set("clipUID", String(cursor.clipUID || ""));
  url.searchParams.set("filterType", normalizeClipFilterType(filterType));
  url.searchParams.set("orderType", normalizeClipOrderType(orderType));
  url.searchParams.set("size", String(CLIP_PAGE_SIZE));
  url.searchParams.set("readCount", String(cursor.readCount ?? ""));

  const response = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    signal,
    headers: {
      accept: "application/json, text/plain, */*",
    },
  });

  if (!response.ok) {
    throw new Error(`CHZZK 클립 API 요청 실패: HTTP ${response.status}`);
  }

  const payload = await response.json();
  if (Number(payload?.code) !== 200 || !payload.content) {
    throw new Error(
      payload?.message || "CHZZK 클립 API 응답을 읽을 수 없습니다.",
    );
  }

  return payload.content;
}

async function fetchMakeClipPage({
  channelId,
  page,
  dateFilter = "ALL",
  orderFilter = "LATEST",
  signal,
}) {
  const url = new URL(
    `${MANAGE_API_BASE}/channels/${encodeURIComponent(channelId)}/clips/make-clips`,
  );
  url.searchParams.set("page", String(page));
  url.searchParams.set("size", String(MAKE_CLIP_PAGE_SIZE));
  url.searchParams.set("dateFilter", normalizeMakeClipDateFilter(dateFilter));
  url.searchParams.set(
    "orderFilter",
    normalizeMakeClipOrderFilter(orderFilter),
  );

  const response = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    signal,
    headers: {
      accept: "application/json, text/plain, */*",
    },
  });

  if (!response.ok) {
    throw new Error(
      `CHZZK 내가 만든 클립 API 요청 실패: HTTP ${response.status}`,
    );
  }

  const payload = await response.json();
  if (Number(payload?.code) !== 200 || !payload.content) {
    throw new Error(
      payload?.message || "CHZZK 내가 만든 클립 응답을 읽을 수 없습니다.",
    );
  }
  return payload.content;
}

async function deleteMakeClip({ channelId, clipUID }) {
  const normalizedChannelId = String(channelId || "").trim();
  const normalizedClipUID = String(clipUID || "").trim();
  if (!normalizedChannelId) throw new Error("채널 ID를 확인할 수 없습니다.");
  if (!normalizedClipUID) throw new Error("클립 ID를 확인할 수 없습니다.");

  const response = await fetch(
    `${MANAGE_API_BASE}/channels/${encodeURIComponent(normalizedChannelId)}/clips/${encodeURIComponent(normalizedClipUID)}`,
    {
      method: "DELETE",
      credentials: "include",
      headers: {
        accept: "application/json, text/plain, */*",
      },
    },
  );

  if (!response.ok) {
    throw new Error(`CHZZK 클립 삭제 요청 실패: HTTP ${response.status}`);
  }

  const text = await response.text();
  if (text) {
    const payload = JSON.parse(text);
    if (Number(payload?.code) !== 200) {
      throw new Error(
        payload?.message || "CHZZK 클립 삭제 응답을 읽을 수 없습니다.",
      );
    }
  }

  return { channelId: normalizedChannelId, clipUID: normalizedClipUID };
}

async function fetchAllMakeClips(request) {
  const channelId = String(request?.channelId || "").trim();
  if (!channelId) throw new Error("채널 ID를 확인할 수 없습니다.");

  const firstPage = await fetchMakeClipPage({
    ...request,
    channelId,
    page: 0,
  });
  const totalPages = Math.max(1, Number(firstPage.totalPages || 1));
  const firstData = Array.isArray(firstPage.data) ? firstPage.data : [];
  const pageNumbers = Array.from(
    { length: Math.max(0, totalPages - 1) },
    (_, index) => index + 1,
  );
  const pages = await mapWithConcurrency(
    pageNumbers,
    MAX_CONCURRENT_PAGE_REQUESTS,
    (page) => fetchMakeClipPage({ ...request, channelId, page }),
  );
  const clips = firstData.concat(
    pages.flatMap((page) => (Array.isArray(page.data) ? page.data : [])),
  );

  return {
    channelId,
    contentType: "makeClips",
    totalCount: Number(firstPage.totalCount || clips.length),
    totalPages,
    fetchedAt: Date.now(),
    clips,
  };
}

function hasResolvedClipCategoryValue(clip) {
  const categoryValue = String(
    clip?.clipCategoryValue || clip?.categoryValue || "",
  ).trim();
  const categoryId = String(clip?.clipCategory || "").trim();
  return Boolean(
    categoryValue && (!categoryId || categoryValue !== categoryId),
  );
}

async function enrichClipsWithCategoryValues(clips, signal) {
  if (!Array.isArray(clips) || !clips.length) return [];

  const uniqueCategoryKeys = new Set();
  clips.forEach((clip) => {
    if (hasResolvedClipCategoryValue(clip)) return;
    const key = getClipCategoryKey(clip);
    if (key && !categoryInfoCache.has(key)) uniqueCategoryKeys.add(key);
  });

  for (const key of uniqueCategoryKeys) {
    try {
      await fetchCategoryInfoByKey(key, signal);
    } catch (error) {
      if (isAbortError(error)) throw error;
    }
  }

  return clips.map((clip) => {
    if (hasResolvedClipCategoryValue(clip)) return clip;
    const key = getClipCategoryKey(clip);
    const categoryInfo = key ? categoryInfoCache.get(key) : null;
    const categoryValue = String(categoryInfo?.categoryValue || "").trim();
    if (!categoryValue) return clip;
    return {
      ...clip,
      clipCategoryValue: categoryValue,
      categoryValue,
    };
  });
}

async function enrichClipCategoryDescriptors(descriptors) {
  const unique = new Map();
  for (const descriptor of Array.isArray(descriptors) ? descriptors : []) {
    const categoryType = String(descriptor?.categoryType || "").trim();
    const clipCategory = String(descriptor?.clipCategory || "").trim();
    if (!categoryType || !clipCategory) continue;
    const key = `${categoryType}:${clipCategory}`;
    if (!unique.has(key)) {
      unique.set(key, { categoryType, clipCategory });
    }
    if (unique.size >= 500) break;
  }
  const enriched = await enrichClipsWithCategoryValues([...unique.values()]);
  return enriched
    .map((clip) => {
      const categoryValue = String(
        clip?.clipCategoryValue || clip?.categoryValue || "",
      ).trim();
      if (!categoryValue) return null;
      return {
        categoryType: String(clip.categoryType || "").trim(),
        clipCategory: String(clip.clipCategory || "").trim(),
        categoryValue,
      };
    })
    .filter(Boolean);
}

function extractCreatorHubClipTags(description) {
  const tags = [];
  const seen = new Set();
  for (const match of String(description || "").matchAll(
    /#([\p{L}\p{N}_]+)/gu,
  )) {
    const tag = String(match[1] || "").trim();
    const key = tag.toLocaleLowerCase("ko-KR");
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
  }
  return tags;
}

function setClipTagCache(key, value, ttlMs) {
  if (clipTagCache.has(key)) clipTagCache.delete(key);
  clipTagCache.set(key, {
    expiresAt: Date.now() + ttlMs,
    value,
  });
  while (clipTagCache.size > CLIP_TAG_CACHE_MAX) {
    const oldestKey = clipTagCache.keys().next().value;
    if (oldestKey === undefined) break;
    clipTagCache.delete(oldestKey);
  }
}

async function fetchCreatorHubClipTags(descriptor) {
  const clipUID = String(descriptor?.clipUID || "").trim();
  const videoId = String(descriptor?.videoId || "").trim();
  if (!clipUID || !videoId) return null;
  const cacheKey = `${clipUID}:${videoId}`;
  const cached = clipTagCache.get(cacheKey);
  if (cached && Number(cached.expiresAt || 0) > Date.now()) {
    return cached.value;
  }
  if (cached) clipTagCache.delete(cacheKey);

  const inFlight = clipTagInFlight.get(cacheKey);
  if (inFlight) return inFlight;

  const promise = (async () => {
    const url = new URL(`${CREATORHUB_API_BASE}/clipviewer/card`);
    url.searchParams.set("userInteraction", "false");
    url.searchParams.set("seedType", "SPECIFIC");
    url.searchParams.set("serviceType", "CHZZK");
    url.searchParams.set("seedMediaId", videoId);
    url.searchParams.set("mediaType", "SHORT_FORM");
    url.searchParams.set("panelType", "sdk_chzzk");
    url.searchParams.set(
      "referer",
      `https://chzzk.naver.com/clips/${encodeURIComponent(clipUID)}`,
    );
    url.searchParams.set("recType", "CHZZK");
    url.searchParams.set(
      "recId",
      JSON.stringify({
        seedClipUID: clipUID,
        fromType: "GLOBAL",
        listType: "RECOMMEND",
      }),
    );
    url.searchParams.set("enableReverse", "false");
    url.searchParams.set("adAllowed", "false");
    url.searchParams.set("clickNsc", "chzzk_url_clip");
    url.searchParams.set("clickArea", "clip_item");
    url.searchParams.set("deviceType", "html5_mo");
    url.searchParams.set("profileOverride", "false");

    const controller = new AbortController();
    const timeoutId = setTimeout(
      () => controller.abort(),
      CLIP_TAG_FETCH_TIMEOUT_MS,
    );
    try {
      const response = await fetch(url.toString(), {
        method: "GET",
        credentials: "include",
        signal: controller.signal,
        headers: { accept: "application/json, text/plain, */*" },
      });
      if (!response.ok) {
        throw new Error(`클립 태그 API 요청 실패: HTTP ${response.status}`);
      }
      const payload = await response.json();
      const content = payload?.body?.card?.content;
      if (
        Number(payload?.header?.code) !== 0 ||
        String(content?.contentId || "").trim() !== clipUID
      ) {
        throw new Error("클립 태그 API 응답을 확인할 수 없습니다.");
      }
      const value = {
        clipUID,
        tags: extractCreatorHubClipTags(content.description),
        resolved: true,
      };
      setClipTagCache(cacheKey, value, CLIP_TAG_CACHE_TTL_MS);
      return value;
    } catch {
      setClipTagCache(cacheKey, null, CLIP_TAG_FAILURE_CACHE_TTL_MS);
      return null;
    } finally {
      clearTimeout(timeoutId);
    }
  })().finally(() => {
    clipTagInFlight.delete(cacheKey);
  });
  clipTagInFlight.set(cacheKey, promise);
  return promise;
}

async function enrichClipTagDescriptors(descriptors) {
  const unique = new Map();
  for (const descriptor of Array.isArray(descriptors) ? descriptors : []) {
    const clipUID = String(descriptor?.clipUID || "").trim();
    const videoId = String(descriptor?.videoId || "").trim();
    if (!clipUID || !videoId || unique.has(clipUID)) continue;
    unique.set(clipUID, { clipUID, videoId });
    if (unique.size >= CLIP_TAG_ENRICH_LIMIT) break;
  }
  if (!unique.size) return [];
  const results = await mapWithConcurrency(
    [...unique.values()],
    CLIP_TAG_FETCH_CONCURRENCY,
    fetchCreatorHubClipTags,
  );
  return results.filter(Boolean);
}

function getClipCategoryKey(clip) {
  const categoryType = String(clip?.categoryType || "").trim();
  const categoryId = String(clip?.clipCategory || "").trim();
  if (!categoryType || !categoryId) return "";
  return `${categoryType}:${categoryId}`;
}

async function fetchCategoryInfoByKey(key, signal) {
  const cached = categoryInfoCache.get(key);
  if (cached !== undefined) return cached;

  const inFlight = categoryInfoInFlight.get(key);
  if (inFlight) return inFlight;

  const promise = fetchCategoryInfo(key, signal)
    .then((info) => {
      categoryInfoCache.set(key, info);
      return info;
    })
    .catch((error) => {
      if (isAbortError(error)) throw error;
      categoryInfoCache.set(key, null);
      return null;
    })
    .finally(() => {
      categoryInfoInFlight.delete(key);
    });
  categoryInfoInFlight.set(key, promise);
  return promise;
}

async function fetchCategoryInfo(key, signal) {
  const [categoryType, categoryId] = String(key || "").split(":");
  if (!categoryType || !categoryId) return null;

  throwIfAborted(signal);
  const url = new URL(
    `${SERVICE_API_BASE}/categories/${encodeURIComponent(categoryType)}/${encodeURIComponent(categoryId)}/info`,
  );
  const response = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    signal,
    headers: {
      accept: "application/json, text/plain, */*",
    },
  });
  if (!response.ok) return null;

  const payload = await response.json();
  if (Number(payload?.code) !== 200 || !payload.content) return null;
  return payload.content;
}

// options.fresh: 캐시를 건너뛰고 새로 받는다. content.js 는 영상에 들어올 때마다(새로고침·SPA 이동)
// fresh 로 불러, 고친 댓글이 바로 반영된다.
async function fetchCommentTimestamps(videoNo, options = {}) {
  const normalizedVideoNo = String(videoNo || "").trim();
  if (!/^\d+$/.test(normalizedVideoNo)) {
    throw new Error("동영상 번호를 확인할 수 없습니다.");
  }

  const cached = commentTimestampCache.get(normalizedVideoNo);
  if (
    options.fresh !== true &&
    cached &&
    cached.version === COMMENT_TIMESTAMP_CACHE_VERSION &&
    Date.now() - Number(cached.createdAt || 0) < COMMENT_TIMESTAMP_CACHE_TTL_MS
  ) {
    return cached.value;
  }

  const entries = [];
  let totalCount = 0;
  for (let page = 0; page < COMMENT_TIMESTAMP_MAX_PAGES; page += 1) {
    const offset = page * COMMENT_TIMESTAMP_PAGE_SIZE;
    const content = await fetchCommentPage(normalizedVideoNo, offset);
    if (!content) break;

    if (page === 0) {
      entries.push(...collectCommentEntries(content.bestComments, "best"));
    }
    entries.push(...collectCommentEntries(content.comments?.data, "comment"));
    totalCount = Number(content.comments?.totalCount || totalCount || 0);

    const fetchedCount = offset + COMMENT_TIMESTAMP_PAGE_SIZE;
    const hasNextPage =
      Array.isArray(content.comments?.data) &&
      content.comments.data.length >= COMMENT_TIMESTAMP_PAGE_SIZE &&
      (!totalCount || fetchedCount < totalCount);
    if (!hasNextPage) break;
  }

  const markers = buildTimestampMarkers(entries);
  const value = {
    videoNo: normalizedVideoNo,
    markers,
    scannedCommentCount: entries.length,
    fetchedAt: Date.now(),
  };
  commentTimestampCache.set(normalizedVideoNo, {
    createdAt: Date.now(),
    version: COMMENT_TIMESTAMP_CACHE_VERSION,
    value,
  });
  return value;
}

async function fetchCommentPage(videoNo, offset) {
  const url = new URL(
    `${COMMENT_API_BASE}/type/STREAMING_VIDEO/id/${encodeURIComponent(videoNo)}/comments`,
  );
  url.searchParams.set("limit", String(COMMENT_TIMESTAMP_PAGE_SIZE));
  url.searchParams.set("offset", String(offset));
  url.searchParams.set("orderType", "POPULAR");
  url.searchParams.set("pagingType", "PAGE");

  const response = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: {
      accept: "application/json, text/plain, */*",
    },
  });

  if (!response.ok) {
    throw new Error(`댓글 API 요청 실패: HTTP ${response.status}`);
  }

  const payload = await response.json();
  if (Number(payload?.code) !== 200 || !payload.content) {
    throw new Error(payload?.message || "댓글 API 응답을 읽을 수 없습니다.");
  }
  return payload.content;
}

function getSortMetricType(sort) {
  if (sort === "comments") return "comments";
  if (sort === "likes") return "likes";
  return "";
}

function hasOwnMetric(item, field) {
  return Object.prototype.hasOwnProperty.call(item || {}, field);
}

function hasMetricForEveryItem(items, field) {
  return (Array.isArray(items) ? items : []).every((item) =>
    hasOwnMetric(item, field),
  );
}

async function enrichVideosWithSortMetrics(videos, sort, signal) {
  if (getSortMetricType(sort) !== "comments") return videos;
  if (!Array.isArray(videos) || !videos.length) return [];

  return mapWithConcurrency(videos, SORT_METRIC_CONCURRENCY, async (video) => {
    throwIfAborted(signal);
    if (hasOwnMetric(video, "commentCount") && video?.commentCountFetchedAt) {
      return video;
    }
    const videoNo = String(video?.videoNo || "").trim();
    if (!videoNo) {
      return {
        ...video,
        commentCount: 0,
        commentCountFetchedAt: Date.now(),
      };
    }
    try {
      const commentCount = await fetchVideoCommentCount(videoNo, signal);
      return {
        ...video,
        commentCount,
        commentCountFetchedAt: Date.now(),
      };
    } catch {
      return {
        ...video,
        commentCount: 0,
        commentCountFetchedAt: Date.now(),
      };
    }
  });
}

async function fetchVideoCommentCount(videoNo, signal) {
  const cacheKey = String(videoNo || "").trim();
  const cached = videoCommentCountCache.get(cacheKey);
  if (
    cached &&
    Date.now() - Number(cached.createdAt || 0) < SORT_METRIC_CACHE_TTL_MS
  ) {
    return Number(cached.value || 0);
  }

  const url = new URL(
    `${COMMENT_API_BASE}/type/STREAMING_VIDEO/id/${encodeURIComponent(cacheKey)}/comments`,
  );
  url.searchParams.set("limit", "30");
  url.searchParams.set("offset", "0");
  url.searchParams.set("orderType", "POPULAR");
  url.searchParams.set("pagingType", "PAGE");

  const response = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    signal,
    headers: {
      accept: "application/json, text/plain, */*",
    },
  });
  if (!response.ok) {
    throw new Error(`댓글 API 요청 실패: HTTP ${response.status}`);
  }

  const payload = await response.json();
  if (Number(payload?.code) !== 200 || !payload.content) {
    throw new Error(payload?.message || "댓글 API 응답을 읽을 수 없습니다.");
  }

  const comments = payload.content.comments || {};
  const count = Number(comments.totalCount ?? comments.commentCount ?? 0);
  const value = Number.isFinite(count) ? count : 0;
  videoCommentCountCache.set(cacheKey, { createdAt: Date.now(), value });
  return value;
}

async function enrichClipsWithSortMetrics(clips, sort, signal) {
  return enrichClipsWithSortMetricsAndReport(clips, sort, signal);
}

function createClipLikeFetchState() {
  return { reactionFailureCount: 0, reactionDisabled: false };
}

async function enrichClipWithLikeCount(clip, signal, state) {
  throwIfAborted(signal);
  if (hasOwnMetric(clip, "likeCount") && clip?.likeCountFetchedAt) {
    return clip;
  }

  const clipUID = String(clip?.clipUID || "").trim();
  if (!clipUID || state.reactionDisabled) {
    return { ...clip, likeCount: 0, likeCountFetchedAt: Date.now() };
  }

  try {
    const likeCount = await fetchClipLikeCount(clip, signal);
    return { ...clip, likeCount, likeCountFetchedAt: Date.now() };
  } catch {
    if (signal?.aborted) throw createAbortError();
    state.reactionFailureCount += 1;
    if (state.reactionFailureCount >= CLIP_REACTION_FAILURE_LIMIT) {
      state.reactionDisabled = true;
    }
    return { ...clip, likeCount: 0, likeCountFetchedAt: Date.now() };
  }
}

async function enrichClipsWithSortMetricsAndReport(
  clips,
  sort,
  signal,
  onMetricClip,
) {
  if (getSortMetricType(sort) !== "likes") return clips;
  if (!Array.isArray(clips) || !clips.length) return [];

  const state = createClipLikeFetchState();

  return mapWithConcurrency(clips, SORT_METRIC_CONCURRENCY, async (clip) => {
    const enrichedClip = await enrichClipWithLikeCount(clip, signal, state);
    onMetricClip?.(enrichedClip);
    return enrichedClip;
  });
}

/**
 * 페이지 수집과 좋아요 수 조회를 겹쳐 처리하기 위한 스트리밍 풀.
 * 페이지가 도착하는 즉시 push로 클립을 넣으면, 전역 동시성 한도 내에서
 * 좋아요 조회를 곧바로 시작한다. drain()으로 모든 조회 완료를 기다린다.
 */
function createClipLikePipeline(signal, onMetricClip) {
  const state = createClipLikeFetchState();
  const enrichedByUID = new Map();
  const pending = new Set();
  let activeCount = 0;
  let pipelineError = null;
  const waiters = [];

  function releaseWaiters() {
    while (waiters.length) waiters.shift()();
  }

  function run(clip) {
    activeCount += 1;
    const task = (async () => {
      const enrichedClip = await enrichClipWithLikeCount(clip, signal, state);
      const uid = String(enrichedClip?.clipUID || "").trim();
      if (uid) enrichedByUID.set(uid, enrichedClip);
      onMetricClip?.(enrichedClip);
    })()
      .catch((error) => {
        pipelineError = pipelineError || error;
      })
      .finally(() => {
        activeCount -= 1;
        pending.delete(task);
        releaseWaiters();
      });
    pending.add(task);
  }

  async function push(clips) {
    if (!Array.isArray(clips)) return;
    for (const clip of clips) {
      if (pipelineError) return;
      while (activeCount >= SORT_METRIC_CONCURRENCY && !pipelineError) {
        await new Promise((resolve) => waiters.push(resolve));
      }
      if (pipelineError) return;
      run(clip);
    }
  }

  async function drain() {
    while (pending.size) {
      await Promise.race(pending);
    }
    if (pipelineError) throw pipelineError;
  }

  return { push, drain, enrichedByUID };
}

function applyLikePipelineResults(clips, enrichedByUID) {
  if (!Array.isArray(clips)) return clips;
  return clips.map((clip) => {
    const uid = String(clip?.clipUID || "").trim();
    const enriched = uid ? enrichedByUID.get(uid) : null;
    return enriched || clip;
  });
}

function handleMakeClipDeleteCompleted(details) {
  if (details.method !== "DELETE") return;
  if (!Number.isInteger(details.tabId) || details.tabId < 0) return;
  if (
    Number(details.statusCode || 0) < 200 ||
    Number(details.statusCode || 0) >= 300
  ) {
    return;
  }

  const parsed = parseMakeClipDeleteUrl(details.url);
  if (!parsed) return;

  chrome.tabs.sendMessage(
    details.tabId,
    {
      type: "CHEESE_SEARCH_STUDIO_MAKE_CLIP_DELETED",
      payload: parsed,
    },
    () => {
      void chrome.runtime.lastError;
    },
  );
}

function parseMakeClipDeleteUrl(url) {
  try {
    const parsedUrl = new URL(url);
    if (parsedUrl.origin !== "https://api.chzzk.naver.com") return null;
    const match = parsedUrl.pathname.match(
      /^\/manage\/v1\/channels\/([^/]+)\/clips\/([^/]+)$/i,
    );
    if (!match) return null;
    return {
      channelId: decodeURIComponent(match[1]),
      clipUID: decodeURIComponent(match[2]),
    };
  } catch {
    return null;
  }
}

async function fetchClipLikeCount(clip, signal) {
  const reaction = await fetchClipLikeReaction(clip, signal);
  return reaction.count;
}

async function fetchClipLikeReaction(clip, signal) {
  const clipUID = String(clip?.clipUID || "").trim();
  if (!clipUID) return { count: 0, isReacted: false, isLogin: null };

  // 좋아요 카운트만 주는 경량 엔드포인트. clipviewer/card는 VOD 매니페스트까지
  // 통째로 내려줘 요청당 페이로드가 수 KB였으나, 이 API는 수백 바이트뿐이다.
  const url = new URL(
    `${CLIP_LIKE_API_BASE}/${encodeURIComponent(`clip_${clipUID}`)}`,
  );
  url.searchParams.set("reactionType", "like");
  url.searchParams.set("categoryId", "clip");
  url.searchParams.set("displayId", "VIEWER_SHORTFORM");

  const response = await fetchWithTimeout(
    url.toString(),
    {
      method: "GET",
      credentials: "include",
      signal,
      headers: {
        accept: "application/json, text/plain, */*",
      },
    },
    CLIP_REACTION_TIMEOUT_MS,
  );
  if (!response.ok) {
    throw new Error(`클립 반응 API 요청 실패: HTTP ${response.status}`);
  }

  const payload = await response.json();
  return extractClipLikeReaction(payload);
}

function extractClipLikeReaction(payload) {
  const visited = new Set();
  const stack = [payload];
  let inspected = 0;
  let isLogin = null;

  while (stack.length && inspected < 500) {
    const value = stack.pop();
    if (!value || typeof value !== "object" || visited.has(value)) continue;
    visited.add(value);
    inspected += 1;
    if (typeof value.isLogin === "boolean") isLogin = value.isLogin;

    const reactions = value.reactions;
    if (Array.isArray(reactions)) {
      const likeReaction =
        reactions.find((item) => item?.reactionType === "like") ?? reactions[0];
      const reactionsCount = Number(
        likeReaction?.count ?? likeReaction?.reactionCount,
      );
      if (likeReaction) {
        return {
          count: Number.isFinite(reactionsCount) ? reactionsCount : 0,
          isReacted: likeReaction.isReacted === true,
          isLogin,
        };
      }
    }

    const reaction = value.reaction;
    if (reaction && typeof reaction === "object") {
      const reactionCount = Number(reaction.count ?? reaction.reactionCount);
      if (Number.isFinite(reactionCount)) {
        return {
          count: reactionCount,
          isReacted: reaction.isReacted === true,
          isLogin,
        };
      }
    }

    const directCount = Number(value.reactionCount ?? value.likeCount);
    if (Number.isFinite(directCount)) {
      return {
        count: directCount,
        isReacted: value.isReacted === true,
        isLogin,
      };
    }

    Object.values(value).forEach((child) => {
      if (child && typeof child === "object") stack.push(child);
    });
  }

  return { count: 0, isReacted: false, isLogin };
}

function extractClipLikeCount(payload) {
  return extractClipLikeReaction(payload).count;
}

let clipVaultFollowingChannelsCache = null;
async function fetchClipVaultFollowingChannels() {
  const now = Date.now();
  if (
    clipVaultFollowingChannelsCache?.channels?.length &&
    now - clipVaultFollowingChannelsCache.at <
      CLIP_VAULT_FOLLOWING_IMPORT_CHANNEL_CACHE_TTL_MS
  ) {
    return clipVaultFollowingChannelsCache.channels;
  }
  const pageSize = 505;
  const fetchPage = async (page) => {
    const url = new URL(
      "https://api.chzzk.naver.com/service/v1/channels/followings",
    );
    url.searchParams.set("page", String(page));
    url.searchParams.set("size", String(pageSize));
    url.searchParams.set("sortType", "FOLLOW");
    const response = await fetchWithTimeout(
      url.toString(),
      {
        credentials: "include",
        headers: { accept: "application/json, text/plain, */*" },
      },
      CLIP_VAULT_FOLLOWING_IMPORT_FETCH_TIMEOUT_MS,
    );
    if (!response.ok) {
      throw new Error(`팔로잉 채널 요청 실패: HTTP ${response.status}`);
    }
    const payload = await response.json();
    return {
      list: Array.isArray(payload?.content?.followingList)
        ? payload.content.followingList
        : [],
      totalPage: Number(payload?.content?.totalPage),
    };
  };

  const first = await fetchPage(0);
  const totalPage = Number.isFinite(first.totalPage)
    ? Math.max(1, Math.floor(first.totalPage))
    : 1;
  const pages =
    totalPage > 1
      ? await mapWithConcurrency(
          Array.from({ length: totalPage - 1 }, (_, index) => index + 1),
          3,
          fetchPage,
        )
      : [];
  const seen = new Set();
  const channels = [first, ...pages]
    .flatMap((page) => page.list)
    .map((item) => {
      const channel = item?.channel || item;
      const channelId = String(
        channel?.channelId || item?.channelId || "",
      ).trim();
      if (!channelId || seen.has(channelId)) return null;
      seen.add(channelId);
      return {
        channelId,
        channelName: String(channel?.channelName || "").trim(),
      };
    })
    .filter(Boolean);
  clipVaultFollowingChannelsCache = { at: now, channels };
  return channels;
}

function normalizeClipVaultFollowingImportCursor(raw) {
  const clipUID = String(raw?.clipUID || "").trim();
  return clipUID
    ? { clipUID, readCount: raw?.readCount ?? "" }
    : { clipUID: "", readCount: "" };
}

function clipVaultFollowingImportCursorKey(cursor) {
  return `${String(cursor?.clipUID || "").trim()}:${String(cursor?.readCount ?? "")}`;
}

function normalizeClipVaultFollowingClip(clip, channel) {
  const owner = clip?.ownerChannel || {};
  const playCount = Number(clip?.readCount ?? clip?.viewCount);
  return {
    uid: String(clip?.clipUID || "").trim(),
    title: String(clip?.clipTitle || clip?.contentTitle || "").trim(),
    thumb: String(clip?.thumbnailImageUrl || clip?.thumbnailUrl || "").trim(),
    channelName: String(
      owner?.channelName || clip?.ownerChannelName || channel.channelName,
    ).trim(),
    channelId: String(
      clip?.ownerChannelId || owner?.channelId || channel.channelId,
    ).trim(),
    videoId: String(clip?.videoId || "").trim(),
    adult:
      clip?.adult === true ||
      String(clip?.adult || "").toLowerCase() === "true",
    adultKnown: true,
    ...(Number.isFinite(playCount)
      ? {
          playCount: Math.max(0, Math.round(playCount)),
          playCountKnown: true,
          playCountFetchedAt: Date.now(),
        }
      : {}),
  };
}

async function fetchClipVaultFollowingChannelClipPageOnce(
  channel,
  cursor,
  signal,
) {
  const url = new URL(
    `https://api.chzzk.naver.com/service/v1/channels/${encodeURIComponent(channel.channelId)}/clips`,
  );
  url.searchParams.set("clipUID", String(cursor?.clipUID || ""));
  url.searchParams.set("filterType", "ALL");
  url.searchParams.set("orderType", "RECENT");
  url.searchParams.set("size", String(CLIP_PAGE_SIZE));
  url.searchParams.set("readCount", String(cursor?.readCount ?? ""));
  const response = await fetchWithTimeout(
    url.toString(),
    {
      credentials: "include",
      signal,
      headers: { accept: "application/json, text/plain, */*" },
    },
    CLIP_VAULT_FOLLOWING_IMPORT_FETCH_TIMEOUT_MS,
  );
  if (!response.ok) {
    throw new Error(`채널 클립 요청 실패: HTTP ${response.status}`);
  }
  const payload = await response.json();
  const clips = Array.isArray(payload?.content?.data)
    ? payload.content.data
    : [];
  const next = normalizeClipVaultFollowingImportCursor(
    payload?.content?.page?.next,
  );
  return {
    items: clips.map((clip) => normalizeClipVaultFollowingClip(clip, channel)),
    next: next.clipUID ? next : null,
  };
}

async function fetchClipVaultFollowingChannelClipPage(channel, cursor, signal) {
  let lastError = null;
  for (let attempt = 0; attempt <= FETCH_RETRY_DELAYS_MS.length; attempt += 1) {
    try {
      throwIfAborted(signal);
      return await fetchClipVaultFollowingChannelClipPageOnce(
        channel,
        cursor,
        signal,
      );
    } catch (error) {
      if (isAbortError(error)) throw error;
      lastError = error;
      if (attempt >= FETCH_RETRY_DELAYS_MS.length) break;
      await sleep(FETCH_RETRY_DELAYS_MS[attempt], signal);
    }
  }
  throw lastError;
}

async function checkClipVaultFollowingLikeCandidates(
  rawItems,
  maxAttempts = 3,
  signal,
) {
  let pending = (Array.isArray(rawItems) ? rawItems : [])
    .map((item) => {
      const uid = String(item?.uid || item?.clipUID || "").trim();
      return /^[\w-]{6,64}$/.test(uid) ? { ...item, uid } : null;
    })
    .filter(Boolean);
  const likedItems = [];
  let checkedCount = 0;
  let retryRequestCount = 0;
  let loginTrueCount = 0;
  let loginFalseCount = 0;
  const attempts = Math.max(1, Math.min(6, Math.floor(maxAttempts) || 1));

  for (let attempt = 0; attempt < attempts && pending.length; attempt += 1) {
    throwIfAborted(signal);
    if (attempt > 0) {
      retryRequestCount += pending.length;
      await sleep(
        FETCH_RETRY_DELAYS_MS[
          Math.min(attempt - 1, FETCH_RETRY_DELAYS_MS.length - 1)
        ],
        signal,
      );
    }
    const results = await mapWithConcurrency(
      pending,
      CLIP_VAULT_FOLLOWING_IMPORT_REACTION_CONCURRENCY,
      async (item) => {
        try {
          const reaction = await fetchClipLikeReaction(
            { clipUID: item.uid },
            signal,
          );
          return { item, reaction };
        } catch (error) {
          if (isAbortError(error)) throw error;
          return { item, reaction: null };
        }
      },
    );
    throwIfAborted(signal);
    const failed = [];
    for (const result of results) {
      if (!result.reaction) {
        failed.push(result.item);
        continue;
      }
      checkedCount += 1;
      if (result.reaction.isLogin === true) loginTrueCount += 1;
      if (result.reaction.isLogin === false) loginFalseCount += 1;
      if (!result.reaction.isReacted) continue;
      likedItems.push({
        ...result.item,
        likeCount: Math.max(0, Number(result.reaction.count) || 0),
        likeCountKnown: true,
        likeCountFetchedAt: Date.now(),
      });
    }
    pending = failed;
  }

  if (loginFalseCount > 0 && loginTrueCount === 0) {
    throw new Error(
      "치지직 로그인 상태를 확인할 수 없습니다. 로그인 후 다시 시도해 주세요.",
    );
  }
  return {
    items: likedItems,
    failedItems: pending,
    checkedCount,
    retryRequestCount,
  };
}

async function importClipVaultFollowingLikes(
  rawKnownUIDs,
  rawStartChannelIndex = 0,
  rawStartClipCursor = null,
  signal,
) {
  throwIfAborted(signal);
  const knownUIDs = new Set(
    (Array.isArray(rawKnownUIDs) ? rawKnownUIDs : [])
      .map((uid) => String(uid || "").trim())
      .filter((uid) => /^[\w-]{6,64}$/.test(uid))
      .slice(0, 100000),
  );
  const channels = await fetchClipVaultFollowingChannels();
  throwIfAborted(signal);
  if (!channels.length) {
    return {
      items: [],
      followedChannelCount: 0,
      scannedChannelCount: 0,
      startChannelIndex: 0,
      nextChannelIndex: 0,
      nextClipCursor: null,
      candidateCount: 0,
      checkedCount: 0,
      failedCount: 0,
      hasMoreChannels: false,
    };
  }

  const requestedStartIndex = Number(rawStartChannelIndex);
  const startIndex = Number.isFinite(requestedStartIndex)
    ? Math.min(channels.length, Math.max(0, Math.floor(requestedStartIndex)))
    : 0;
  let nextChannelIndex = startIndex;
  let nextClipCursor =
    normalizeClipVaultFollowingImportCursor(rawStartClipCursor);
  let scannedChannelCount = 0;
  let fetchedPageCount = 0;
  const candidates = [];
  const seenUIDs = new Set(knownUIDs);
  const requestedCursors = new Set();

  while (
    nextChannelIndex < channels.length &&
    scannedChannelCount < CLIP_VAULT_FOLLOWING_IMPORT_CHANNEL_BATCH &&
    fetchedPageCount < CLIP_VAULT_FOLLOWING_IMPORT_PAGE_BATCH_MAX &&
    candidates.length < CLIP_VAULT_FOLLOWING_IMPORT_CANDIDATE_MAX
  ) {
    throwIfAborted(signal);
    const channel = channels[nextChannelIndex];
    const positionKey = `${nextChannelIndex}:${clipVaultFollowingImportCursorKey(nextClipCursor)}`;
    if (requestedCursors.has(positionKey)) {
      throw new Error(
        `${channel.channelName || "팔로잉 채널"}의 클립 페이지 커서가 반복되었습니다.`,
      );
    }
    requestedCursors.add(positionKey);

    let page;
    try {
      page = await fetchClipVaultFollowingChannelClipPage(
        channel,
        nextClipCursor,
        signal,
      );
    } catch (error) {
      if (isAbortError(error)) throw error;
      throw new Error(
        `${channel.channelName || "팔로잉 채널"}의 전체 클립을 불러오지 못했습니다: ${normalizeError(error)}`,
      );
    }
    fetchedPageCount += 1;
    for (const item of page.items) {
      if (!item.uid || seenUIDs.has(item.uid)) continue;
      seenUIDs.add(item.uid);
      candidates.push(item);
    }

    if (page.next) {
      const currentCursorKey =
        clipVaultFollowingImportCursorKey(nextClipCursor);
      const nextCursorKey = clipVaultFollowingImportCursorKey(page.next);
      if (nextCursorKey === currentCursorKey) {
        throw new Error(
          `${channel.channelName || "팔로잉 채널"}의 다음 클립 페이지를 확인하지 못했습니다.`,
        );
      } else {
        nextClipCursor = page.next;
      }
    } else {
      nextChannelIndex += 1;
      nextClipCursor = { clipUID: "", readCount: "" };
      scannedChannelCount += 1;
    }
  }
  const now = Date.now();
  const checked = await checkClipVaultFollowingLikeCandidates(
    candidates,
    3,
    signal,
  );
  return {
    items: checked.items.map((item, index) => ({
      ...item,
      at: now - index,
    })),
    failedItems: checked.failedItems,
    followedChannelCount: channels.length,
    scannedChannelCount,
    startChannelIndex: startIndex,
    nextChannelIndex,
    nextClipCursor: nextClipCursor.clipUID ? nextClipCursor : null,
    candidateCount: candidates.length,
    fetchedPageCount,
    checkedCount: checked.checkedCount,
    retryRequestCount: checked.retryRequestCount,
    failedCount: checked.failedItems.length,
    hasMoreChannels: nextChannelIndex < channels.length,
  };
}

async function retryClipVaultFollowingLikes(rawItems, signal) {
  const now = Date.now();
  const checked = await checkClipVaultFollowingLikeCandidates(
    rawItems,
    3,
    signal,
  );
  return {
    items: checked.items.map((item, index) => ({
      ...item,
      at: now - index,
    })),
    failedItems: checked.failedItems,
    checkedCount: checked.checkedCount,
    retryRequestCount: checked.retryRequestCount,
    failedCount: checked.failedItems.length,
  };
}

function normalizeClipVaultFollowingImportJobId(value) {
  const jobId = String(value || "").trim();
  return /^[\w:.-]{8,120}$/.test(jobId) ? jobId : "";
}

function runClipVaultFollowingImportJob(rawJobId, task) {
  const jobId =
    normalizeClipVaultFollowingImportJobId(rawJobId) ||
    `legacy:${Date.now()}:${Math.random().toString(36).slice(2)}`;
  clipVaultFollowingImportControllers.get(jobId)?.abort();
  const controller = new AbortController();
  clipVaultFollowingImportControllers.set(jobId, controller);
  return Promise.resolve()
    .then(() => task(controller.signal))
    .finally(() => {
      if (clipVaultFollowingImportControllers.get(jobId) === controller) {
        clipVaultFollowingImportControllers.delete(jobId);
      }
    });
}

function cancelClipVaultFollowingImportJob(rawJobId) {
  const jobId = normalizeClipVaultFollowingImportJobId(rawJobId);
  if (!jobId) return false;
  const controller = clipVaultFollowingImportControllers.get(jobId);
  if (!controller) return false;
  controller.abort();
  clipVaultFollowingImportControllers.delete(jobId);
  return true;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 8000) {
  const parentSignal = options.signal;
  throwIfAborted(parentSignal);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const abort = () => controller.abort();
  parentSignal?.addEventListener?.("abort", abort, { once: true });

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
    parentSignal?.removeEventListener?.("abort", abort);
  }
}

function collectCommentEntries(items, sourceType = "comment") {
  if (!Array.isArray(items)) return [];
  const entries = [];
  items.forEach((item) => {
    // 치지직이 차단 안내로 대체하는 댓글은 원문을 볼 수 없으며, 원 댓글이 차단된
    // 경우 그 아래 답글도 화면에서 함께 사라진다. 타임스탬프 후보에서도 스레드째
    // 제외해 재생바 마커와 댓글 목록이 실제 표시 상태와 일치하게 한다.
    if (item?.user?.privateUserBlock === true) return;
    const entry = toCommentEntry(item, sourceType);
    if (entry) entries.push(entry);
    entries.push(...collectCommentEntries(item?.replyComments, "reply"));
  });
  return entries;
}

function toCommentEntry(item, sourceType = "comment") {
  const comment = item?.comment;
  if (!comment || comment.deleted || comment.hideByCleanBot) return null;
  const content = String(comment.content || "").trim();
  if (!content) return null;
  return {
    commentId: String(comment.commentId || ""),
    content,
    nickname: String(item?.user?.userNickname || "익명").trim() || "익명",
    buffCount: Number(item?.buffNerf?.buffCount || 0),
    createdDate: String(comment.createdDate || ""),
    sourceType,
  };
}

function buildTimestampMarkers(entries) {
  const candidates = [];
  entries.forEach((entry) => {
    extractTimestampDescriptions(entry.content).forEach((item) => {
      const seconds = item.seconds;
      if (!Number.isFinite(seconds) || seconds < 0) return;
      const description = normalizeTimestampDescription(item.description);
      candidates.push({
        seconds,
        description,
        nickname: entry.nickname,
        commentId: entry.commentId,
        buffCount: entry.buffCount,
        sourceType: entry.sourceType,
        hasDescription: Boolean(description),
      });
    });
  });

  const clusters = clusterTimestampCandidates(candidates);
  const markers = clusters
    .map(buildTimestampMarkerFromCluster)
    .sort((a, b) => a.seconds - b.seconds);
  if (markers.length <= COMMENT_TIMESTAMP_MAX_MARKERS) return markers;

  // ⚠ 예전에는 시간순 정렬 뒤 앞에서 잘라(slice(0, 80)) 영상 뒷부분 마커가 통째로
  //   사라졌다(9시간 영상에서 4:23:23 이후가 안 나옴 — 그 지점까지 80개가
  //   찼기 때문). 상한이 필요하면 앞이 아니라 '덜 중요한 것'부터 버려야 한다.
  //   댓글이 많이 달린 마커를 우선 남기고, 남긴 것을 다시 시간순으로 되돌린다.
  const weight = (marker) =>
    (Array.isArray(marker.comments) ? marker.comments.length : 0) +
    (Number(marker.buffCount) || 0) / 100;
  return markers
    .slice()
    .sort((a, b) => weight(b) - weight(a))
    .slice(0, COMMENT_TIMESTAMP_MAX_MARKERS)
    .sort((a, b) => a.seconds - b.seconds);
}

function clusterTimestampCandidates(candidates) {
  const sorted = candidates
    .filter((candidate) => Number.isFinite(candidate.seconds))
    .sort((a, b) => a.seconds - b.seconds);
  const clusters = [];
  sorted.forEach((candidate) => {
    const cluster = clusters.find((item) =>
      item.some(
        (existing) =>
          Math.abs(existing.seconds - candidate.seconds) <=
          COMMENT_TIMESTAMP_CLUSTER_RANGE_SECONDS,
      ),
    );
    if (cluster) {
      cluster.push(candidate);
      return;
    }
    clusters.push([candidate]);
  });
  return clusters;
}

function buildTimestampMarkerFromCluster(cluster) {
  const primarySorted = [...cluster].sort(compareTimestampCandidatePriority);
  const displaySorted = [...cluster].sort(compareTimestampCandidateDisplay);
  const primary = primarySorted[0];
  const descriptionKeys = new Set();
  const comments = [];
  displaySorted.forEach((candidate) => {
    const descriptionKey =
      normalizeSearchText(candidate.description) ||
      `__empty__:${candidate.sourceType}:${candidate.commentId}:${candidate.seconds}`;
    if (descriptionKeys.has(descriptionKey)) return;
    descriptionKeys.add(descriptionKey);
    comments.push({
      description: candidate.description,
      nickname: candidate.nickname,
      commentId: candidate.commentId,
      buffCount: candidate.buffCount,
      sourceType: candidate.sourceType,
    });
  });

  return {
    seconds: primary.seconds,
    timeLabel: formatTimestamp(primary.seconds),
    comments: comments.slice(0, 4),
    sourceCount: cluster.length,
    score: primarySorted.reduce(
      (total, candidate) =>
        total +
        getTimestampCandidatePriority(candidate) +
        Number(candidate.buffCount || 0),
      0,
    ),
  };
}

function compareTimestampCandidatePriority(a, b) {
  return (
    getTimestampCandidatePriority(b) - getTimestampCandidatePriority(a) ||
    Number(b.buffCount || 0) - Number(a.buffCount || 0) ||
    a.seconds - b.seconds
  );
}

function compareTimestampCandidateDisplay(a, b) {
  return (
    Number(Boolean(b.hasDescription)) - Number(Boolean(a.hasDescription)) ||
    getTimestampCandidatePriority(b) - getTimestampCandidatePriority(a) ||
    Number(b.buffCount || 0) - Number(a.buffCount || 0) ||
    a.seconds - b.seconds
  );
}

function getTimestampCandidatePriority(candidate) {
  const sourceScore =
    candidate.sourceType === "best"
      ? 100
      : candidate.sourceType === "comment"
        ? 40
        : 10;
  const descriptionScore = candidate.hasDescription ? 35 : 0;
  return sourceScore + descriptionScore;
}

function extractTimestampDescriptions(content) {
  const lines = String(content || "")
    .split(/\r?\n/)
    .map((line) => line.trim());
  const parsed = lines.map((line) => extractTimestampDescriptionsFromLine(line));
  const labels = findSeparateLineLabels(lines, parsed);
  const headers = findBlockHeaders(lines, parsed);
  return parsed.flatMap((items, index) => {
    const label = labels[index];
    const header = headers[index];
    return items.map((item) => {
      const description =
        normalizeTimestampDescription(item.description) ||
        normalizeTimestampDescription(label);
      if (!header || !description || description === header) {
        return { ...item, description };
      }
      return { ...item, description: `${header} · ${description}` };
    });
  });
}

// 빈 줄로 나눈 묶음마다 제목을 단 댓글("1경기\n00:37:17 - 00:45:57 노틸러스\n
// 01:25:14 결과")은 '결과'처럼 같은 설명이 여러 번 나와 구분이 안 되므로 묶음 제목을
// 앞에 붙인다. 묶음 첫 줄이 짧은 글이고 바로 다음 줄이 설명 달린 시간 줄일 때만
// 제목으로 보고, 그런 묶음이 2개 이상일 때만 쓴다('타임라인' 한 줄 머리말은 붙이지 않음).
const TIMESTAMP_BLOCK_HEADER_MAX_LENGTH = 20;

function findBlockHeaders(lines, parsed) {
  const kinds = getTimestampLineKinds(lines, parsed);
  const headers = lines.map(() => "");
  const blocks = [];
  let start = -1;
  kinds.concat("blank").forEach((kind, index) => {
    if (kind !== "blank" && start < 0) start = index;
    if (kind === "blank" && start >= 0) {
      blocks.push([start, index]);
      start = -1;
    }
  });
  const headed = blocks
    .map(([from, to]) => ({
      from,
      to,
      title: normalizeTimestampDescription(lines[from]),
    }))
    .filter(
      ({ from, to, title }) =>
        kinds[from] === "text" &&
        from + 1 < to &&
        kinds[from + 1] === "described" &&
        title &&
        [...title].length <= TIMESTAMP_BLOCK_HEADER_MAX_LENGTH,
    );
  if (headed.length < 2) return headers;
  headed.forEach(({ from, to, title }) => {
    for (let index = from + 1; index < to; index += 1) headers[index] = title;
  });
  return headers;
}

function getTimestampLineKinds(lines, parsed) {
  return lines.map((line, index) => {
    if (!line) return "blank";
    const items = parsed[index];
    if (!items.length) return "text";
    return items.every((item) => !normalizeTimestampDescription(item.description))
      ? "stamp"
      : "described";
  });
}

// 설명과 시간을 다른 줄에 쓴 댓글("엔더월드 입장\n6:50:52")은 줄 단위 판정으로는
// 설명이 비므로, 시간만 있는 줄에 바로 붙은 글 줄을 설명으로 쓴다. 설명이 위에
// 오는지 아래에 오는지는 댓글 전체 모양으로 정한다: 첫 줄이 시간만 있는 줄이고 마지막
// 줄이 글이면 아래("0:10\n오프닝"), 그 밖에는 위. 빈 줄을 사이에 두면 잇지 않는다.
function findSeparateLineLabels(lines, parsed) {
  const kinds = getTimestampLineKinds(lines, parsed);
  const filled = kinds.filter((kind) => kind !== "blank");
  const below = filled[0] === "stamp" && filled[filled.length - 1] === "text";
  return kinds.map((kind, index) => {
    if (kind !== "stamp") return "";
    const neighbor = below ? index + 1 : index - 1;
    return kinds[neighbor] === "text" ? lines[neighbor] : "";
  });
}

function extractTimestampDescriptionsFromLine(line) {
  const trimmedLine = String(line || "").trim();
  if (!trimmedLine) return [];

  const timestampMatches = Array.from(
    trimmedLine.matchAll(/(?:\d{1,2}:)?\d{1,2}:\d{2}/g),
  );
  if (!timestampMatches.length) return [];

  if (timestampMatches.length > 1 && isTimestampListLine(trimmedLine)) {
    return timestampMatches.map((match) => ({
      seconds: parseTimestamp(match[0]),
      description: "",
    }));
  }

  // 설명이 타임스탬프 '뒤'(02:22 오프닝)인지 '앞'(오프닝스킵 02:22)인지 줄 단위로
  // 판정한다. 첫 타임스탬프 앞에 텍스트가 있고 마지막 타임스탬프 뒤가 비어 있으면
  // '레이블 먼저' 형식으로 보고 각 타임스탬프의 앞 세그먼트를 레이블로 쓴다. 그 외엔
  // 기존대로 뒤 세그먼트를 쓴다(대부분의 "02:22 설명" 형식).
  const segmentBounds = timestampMatches.map((match, index) => {
    const start = Number(match.index || 0);
    const end = start + match[0].length;
    const prevEnd =
      index > 0
        ? Number(timestampMatches[index - 1].index || 0) +
          timestampMatches[index - 1][0].length
        : 0;
    const nextStart =
      index + 1 < timestampMatches.length
        ? Number(timestampMatches[index + 1].index || trimmedLine.length)
        : trimmedLine.length;
    return { start, end, prevEnd, nextStart };
  });

  const firstPrefix = trimTimestampPrefixDescription(
    trimmedLine,
    segmentBounds[0].prevEnd,
    segmentBounds[0].start,
  );
  const last = segmentBounds[segmentBounds.length - 1];
  const lastSuffix = trimTimestampSegmentDescription(
    trimmedLine,
    last.start,
    last.end - last.start,
    last.nextStart,
  );
  // "(질문 1:28:14)" 의 끝 ')' 처럼 괄호·구분자만 남은 뒤쪽은 설명이 없는 것으로 본다.
  const labelBefore =
    Boolean(normalizeTimestampDescription(firstPrefix)) &&
    !normalizeTimestampDescription(lastSuffix);

  const items = timestampMatches.map((match, index) => {
    const timestamp = match[0];
    const { start, end, prevEnd, nextStart } = segmentBounds[index];
    const description = labelBefore
      ? trimTimestampPrefixDescription(trimmedLine, prevEnd, start)
      : trimTimestampSegmentDescription(
          trimmedLine,
          start,
          end - start,
          nextStart,
        );

    return {
      seconds: parseTimestamp(timestamp),
      description,
    };
  });

  // "00:37:17 - 00:45:57 노틸러스"처럼 구간을 적으면 설명이 한쪽 끝에만 붙으므로
  // 두 시간이 같은 설명을 쓴다.
  if (
    items.length === 2 &&
    /^\s*[-–—~〜～]\s*$/u.test(
      trimmedLine.slice(segmentBounds[0].end, segmentBounds[1].start),
    )
  ) {
    const shared =
      items.find((item) => normalizeTimestampDescription(item.description))
        ?.description || "";
    return items.map((item) => ({ ...item, description: shared }));
  }
  return items;
}

// 타임스탬프 '앞'에 오는 레이블(오프닝스킵 02:22)을 추출한다. 이전 타임스탬프 끝
// (prevEnd)부터 이 타임스탬프 시작(timestampIndex)까지의 텍스트에서 앞뒤 구분자를
// 정리한다.
function trimTimestampPrefixDescription(line, prevEnd, timestampIndex) {
  const pairs = {
    "(": ")",
    "[": "]",
    "{": "}",
    "<": ">",
    "〈": "〉",
    "《": "》",
    "「": "」",
    "『": "』",
    "【": "】",
    "（": "）",
    "［": "］",
    "｛": "｝",
  };
  const openers = Object.fromEntries(
    Object.entries(pairs).map(([open, close]) => [close, open]),
  );
  const count = (text, char) => text.split(char).length - 1;
  let text = line.slice(prevEnd, timestampIndex);
  // 앞쪽 구분자·닫는 괄호와 뒤쪽 구분자·여는 괄호는 떼고, 앞의 여는 괄호와 뒤의 닫는
  // 괄호는 짝이 없을 때만 뗀다. "6번째판(막판) 6:12:41" 의 ')' 는 설명의 일부다.
  for (let guard = 0; guard < 8; guard += 1) {
    const before = text;
    text = text
      .replace(/^[\s\-–—_:|/.,~·▶▷)\]}>〉》」』】）］｝]+/u, "")
      .replace(/[\s\-–—_:|/.,~·([{<〈《「『【（［｛]+$/u, "");
    const head = text[0];
    const tail = text[text.length - 1];
    if (pairs[head] && count(text, pairs[head]) < count(text, head)) {
      text = text.slice(1);
    } else if (openers[tail] && count(text, openers[tail]) < count(text, tail)) {
      text = text.slice(0, -1);
    } else if (
      pairs[head] === tail &&
      text.length > 2 &&
      !/[([{<〈《「『【（［｛)\]}>〉》」』】）］｝]/u.test(text.slice(1, -1))
    ) {
      // "[오프닝] 02:22" 처럼 통째로 감싼 이름은 괄호를 벗긴다.
      text = text.slice(1, -1);
    }
    if (text === before) break;
  }
  return text;
}

function isTimestampListLine(line) {
  return !String(line || "")
    .replace(/(?:\d{1,2}:)?\d{1,2}:\d{2}/g, "")
    .replace(/[\s,/|·ㆍ・‧•\-–—_()[\]{}]+/g, "")
    .trim();
}

function trimTimestampSegmentDescription(
  line,
  timestampIndex,
  timestampLength,
  nextTimestampIndex,
) {
  const prefix = line.slice(0, timestampIndex).trimEnd();
  const opening = prefix[prefix.length - 1] || "";
  const closingMap = {
    "(": ")",
    "[": "]",
    "{": "}",
    "<": ">",
    "〈": "〉",
    "《": "》",
    "「": "」",
    "『": "』",
    "【": "】",
    "（": "）",
    "［": "］",
    "｛": "｝",
  };
  const closing = closingMap[opening];
  let description = line.slice(
    timestampIndex + timestampLength,
    nextTimestampIndex,
  );
  if (closing && description.trimEnd().endsWith(closing)) {
    description = description.trimEnd().slice(0, -closing.length);
  }
  return description.replace(/[\s\-–—_:|/.,~·▶▷([{<〈《「『【（［｛]+$/u, "");
}

function normalizeTimestampDescription(description) {
  const text = String(description || "")
    .replace(
      /^[\s\-–—_:|/.,~·▶▷*※•#└├┗┣\])}>\u3009\u300b\u300d\u300f\u3011\uff09\uff3d\uff5d]+/u,
      "",
    )
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return "";
  const withoutTimestamps = text
    .replace(/(?:\d{1,2}:)?\d{1,2}:\d{2}/g, "")
    .replace(/[\s\-–—_:|/.,~·()[\]{}<>〈〉《》「」『』【】（）［］｛｝]+/g, "")
    .trim();
  return withoutTimestamps ? text : "";
}

function parseTimestamp(timestamp) {
  const parts = String(timestamp || "")
    .split(":")
    .map((part) => Number(part));
  if (parts.some((part) => !Number.isFinite(part))) return NaN;
  if (parts.length === 2) {
    const [minutes, seconds] = parts;
    if (seconds > 59) return NaN;
    return minutes * 60 + seconds;
  }
  if (parts.length === 3) {
    const [hours, minutes, seconds] = parts;
    if (minutes > 59 || seconds > 59) return NaN;
    return hours * 3600 + minutes * 60 + seconds;
  }
  return NaN;
}

function formatTimestamp(totalSeconds) {
  const safeSeconds = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;
  const paddedMinutes = String(minutes).padStart(2, "0");
  const paddedSeconds = String(seconds).padStart(2, "0");
  if (hours > 0) {
    return `${hours}:${paddedMinutes}:${paddedSeconds}`;
  }
  return `${minutes}:${paddedSeconds}`;
}

function normalizeSearchText(text) {
  return String(text || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function createProgressReporter(sender, requestId) {
  if (!requestId) return () => {};

  return (progress) => {
    const message = {
      type: "CHEESE_SEARCH_FETCH_PROGRESS",
      requestId,
      progress,
    };

    if (sender?.tab?.id) {
      chrome.tabs.sendMessage(sender.tab.id, message, () => {
        void chrome.runtime.lastError;
      });
      return;
    }

    chrome.runtime.sendMessage(message, () => {
      void chrome.runtime.lastError;
    });
  };
}

function addProgressSubscriber(entry, requestId, progressReporter) {
  if (requestId) {
    const existing = entry.requestSubscribers.get(requestId);
    if (existing) {
      entry.progressReporters.delete(existing);
    }
    entry.requestSubscribers.set(requestId, progressReporter);
  }
  entry.progressReporters.add(progressReporter);
}

function removeProgressSubscriber(entry, requestId) {
  const progressReporter = entry.requestSubscribers.get(requestId);
  if (!progressReporter) return false;
  entry.requestSubscribers.delete(requestId);
  entry.progressReporters.delete(progressReporter);
  return true;
}

function mergeAccumulatedClips(entry, clips) {
  if (!Array.isArray(clips) || !clips.length) return;
  if (!entry.accumulatedClipIndexById) {
    entry.accumulatedClipIndexById = new Map();
  }
  clips.forEach((clip) => {
    const clipUID = String(clip?.clipUID || "").trim();
    if (!clipUID) {
      entry.accumulatedClips.push(clip);
      return;
    }
    const existingIndex = entry.accumulatedClipIndexById.get(clipUID);
    if (existingIndex === undefined) {
      entry.accumulatedClipIndexById.set(
        clipUID,
        entry.accumulatedClips.length,
      );
      entry.accumulatedClips.push(clip);
      return;
    }
    entry.accumulatedClips[existingIndex] = {
      ...entry.accumulatedClips[existingIndex],
      ...clip,
    };
  });
}

function subscribeToInFlightFetch(key, requestId, progressReporter) {
  const entry = inFlightFetches.get(key);
  if (!entry) return null;

  addProgressSubscriber(entry, requestId, progressReporter);
  if (entry.lastProgress) {
    progressReporter({
      ...entry.lastProgress,
      clips:
        entry.accumulatedClips.length &&
        entry.lastProgress.contentType === "clips"
          ? entry.accumulatedClips
          : entry.lastProgress.clips,
      shared: true,
    });
  }

  return entry.promise.finally(() => {
    removeProgressSubscriber(entry, requestId);
  });
}

function runFetchWithProgress(key, request, progressReporter) {
  const progressReporters = new Set([progressReporter]);
  const entry = {
    progressReporters,
    requestSubscribers: new Map(),
    accumulatedClips: [],
    accumulatedClipIndexById: new Map(),
    lastProgress: null,
    promise: null,
    channelId: request.channelId,
    contentType: request.contentType || "videos",
    abortController: new AbortController(),
  };
  if (request.requestId) {
    entry.requestSubscribers.set(request.requestId, progressReporter);
  }

  const reportProgress = (rawProgress) => {
    const progress = {
      ...rawProgress,
      channelId: request.channelId,
      contentType: rawProgress.contentType || entry.contentType,
    };
    if (progress.contentType === "clips" && Array.isArray(progress.clips)) {
      mergeAccumulatedClips(entry, progress.clips);
    }
    entry.lastProgress = progress;
    progressReporters.forEach((reporter) => reporter(progress));
  };

  const fetcher =
    request.contentType === "clips" ? fetchAllClips : fetchAllVideos;
  entry.promise = runCollectionTask(
    () =>
      fetcher(
        { ...request, signal: entry.abortController.signal },
        reportProgress,
      ),
    entry.abortController.signal,
    () =>
      reportProgress({
        phase: "queued",
        contentType: request.contentType || "videos",
      }),
  )
    .catch((error) => {
      reportProgress({
        phase: isAbortError(error) ? "cancelled" : "error",
        error: normalizeError(error),
        contentType: request.contentType || "videos",
      });
      throw error;
    })
    .finally(() => {
      if (inFlightFetches.get(key) === entry) {
        inFlightFetches.delete(key);
      }
    });
  inFlightFetches.set(key, entry);
  return entry.promise;
}

function fetchAllVideosShared(request, sender) {
  const key = inFlightKey(request);
  const progressReporter = createProgressReporter(sender, request.requestId);
  const inFlight = subscribeToInFlightFetch(
    key,
    request.requestId,
    progressReporter,
  );
  if (inFlight) return inFlight;
  return runFetchWithProgress(key, request, progressReporter);
}

function tryResubscribeInFlight(request, sender) {
  const key = inFlightKey({ ...request, forceRefresh: false });
  const entry = inFlightFetches.get(key);
  if (!entry) {
    const forceKey = inFlightKey({ ...request, forceRefresh: true });
    const forceEntry = inFlightFetches.get(forceKey);
    if (!forceEntry) return null;
    return attachReporter(forceEntry, request, sender);
  }
  return attachReporter(entry, request, sender);
}

function attachReporter(entry, request, sender) {
  const progressReporter = createProgressReporter(sender, request.requestId);
  addProgressSubscriber(entry, request.requestId, progressReporter);
  if (entry.lastProgress) {
    progressReporter({
      ...entry.lastProgress,
      clips:
        entry.accumulatedClips.length &&
        entry.lastProgress.contentType === "clips"
          ? entry.accumulatedClips
          : entry.lastProgress.clips,
      shared: true,
      resubscribed: true,
    });
  }
  entry.promise
    .finally(() => {
      removeProgressSubscriber(entry, request.requestId);
    })
    .catch(() => {});
  return {
    contentType: request.contentType || "videos",
    accumulatedCount: entry.accumulatedClips.length,
    lastPhase: entry.lastProgress?.phase || "fetching",
  };
}

function cancelFetchSubscription(requestId) {
  if (!requestId) return { matched: false, aborted: false };

  for (const entry of inFlightFetches.values()) {
    if (!removeProgressSubscriber(entry, requestId)) continue;
    const aborted = entry.progressReporters.size === 0;
    if (aborted) {
      console.debug(
        "[치즈 플래터] aborting fetch — last subscriber cancelled",
        requestId,
      );
      entry.abortController.abort();
      for (const [key, currentEntry] of inFlightFetches.entries()) {
        if (currentEntry === entry) {
          inFlightFetches.delete(key);
          break;
        }
      }
    }
    return { matched: true, aborted };
  }

  return { matched: false, aborted: false };
}

async function fetchAllVideos(request, reportProgress = () => {}) {
  const key = cacheKey(request);
  const cached = await readCache(key);
  const now = Date.now();
  reportProgress({
    phase: "start",
    fetchedPages: 0,
    totalPages: 0,
    totalCount: 0,
    pageSize: PAGE_SIZE,
  });

  if (
    cached &&
    now - cached.createdAt < CACHE_TTL_MS &&
    !request.forceRefresh
  ) {
    let firstPage;
    try {
      reportProgress({
        phase: "checking",
        fetchedPages: 0,
        totalPages: Math.max(1, Number(cached.value.totalPages || 1)),
        totalCount: Number(
          cached.value.totalCount || cached.value.videos?.length || 0,
        ),
        pageSize: PAGE_SIZE,
        fromCache: true,
      });
      firstPage = await fetchVideoPage({ ...request, page: 0 });
    } catch (error) {
      const value = await ensureVideoSortMetricsForValue(
        cached.value,
        request,
        cached.createdAt,
        key,
      );
      reportProgress({
        phase: "done",
        fetchedPages: Math.max(1, Number(cached.value.totalPages || 1)),
        totalPages: Math.max(1, Number(cached.value.totalPages || 1)),
        totalCount: Number(
          cached.value.totalCount || cached.value.videos?.length || 0,
        ),
        pageSize: PAGE_SIZE,
        fromCache: true,
      });
      return { ...value, fromCache: true, freshnessCheckFailed: true };
    }

    const firstData = Array.isArray(firstPage.data) ? firstPage.data : [];
    const latestCachedVideoNo = cached.value.videos?.[0]?.videoNo || null;
    const latestRemoteVideoNo = firstData[0]?.videoNo || null;
    const remoteTotalCount = Number(firstPage.totalCount || firstData.length);
    if (
      remoteTotalCount === cached.value.totalCount &&
      latestRemoteVideoNo === latestCachedVideoNo
    ) {
      reportProgress({
        phase: "done",
        fetchedPages: Math.max(1, Number(cached.value.totalPages || 1)),
        totalPages: Math.max(1, Number(cached.value.totalPages || 1)),
        totalCount: Number(
          cached.value.totalCount || cached.value.videos?.length || 0,
        ),
        pageSize: PAGE_SIZE,
        fromCache: true,
      });
      const value = await ensureVideoSortMetricsForValue(
        cached.value,
        request,
        cached.createdAt,
        key,
      );
      return { ...value, fromCache: true, checkedFresh: true };
    }

    return fetchAllVideos({ ...request, forceRefresh: true }, reportProgress);
  }

  const firstPage = await fetchVideoPage({ ...request, page: 0 });
  const totalPages = Number(firstPage.totalPages || 0);
  const firstData = Array.isArray(firstPage.data) ? firstPage.data : [];
  reportProgress({
    phase: "fetching",
    fetchedPages: Math.min(1, Math.max(1, totalPages)),
    totalPages: Math.max(1, totalPages),
    totalCount: Number(firstPage.totalCount || firstData.length),
    pageSize: PAGE_SIZE,
  });

  if (totalPages <= 1) {
    const videos = await enrichVideosWithSortMetrics(
      firstData,
      request.sort,
      request.signal,
    );
    const value = {
      channelId: request.channelId,
      videoType: request.videoType || "",
      sortType: request.sortType || "LATEST",
      totalCount: Number(firstPage.totalCount || videos.length),
      totalPages: Math.max(1, totalPages),
      fetchedAt: now,
      videos,
    };
    await writeCache(key, { createdAt: now, value });
    reportProgress({
      phase: "done",
      fetchedPages: 1,
      totalPages: 1,
      totalCount: value.totalCount,
      pageSize: PAGE_SIZE,
    });
    return { ...value, fromCache: false };
  }

  const pageNumbers = Array.from(
    { length: totalPages - 1 },
    (_, index) => index + 1,
  );
  let fetchedPages = 1;
  const pages = await mapWithConcurrency(
    pageNumbers,
    MAX_CONCURRENT_PAGE_REQUESTS,
    (page) =>
      fetchVideoPage({ ...request, page }).then((result) => {
        fetchedPages += 1;
        reportProgress({
          phase: "fetching",
          fetchedPages,
          totalPages,
          totalCount: Number(firstPage.totalCount || 0),
          pageSize: PAGE_SIZE,
        });
        return result;
      }),
  );
  const videos = await enrichVideosWithSortMetrics(
    firstData.concat(
      pages.flatMap((page) => (Array.isArray(page.data) ? page.data : [])),
    ),
    request.sort,
    request.signal,
  );

  const value = {
    channelId: request.channelId,
    videoType: request.videoType || "",
    sortType: request.sortType || "LATEST",
    totalCount: Number(firstPage.totalCount || videos.length),
    totalPages,
    fetchedAt: now,
    videos,
  };

  await writeCache(key, { createdAt: now, value });
  reportProgress({
    phase: "done",
    fetchedPages: totalPages,
    totalPages,
    totalCount: value.totalCount,
    pageSize: PAGE_SIZE,
  });
  return { ...value, fromCache: false };
}

async function ensureVideoSortMetricsForValue(value, request, createdAt, key) {
  if (getSortMetricType(request.sort) !== "comments") return value;
  const videos = await enrichVideosWithSortMetrics(
    Array.isArray(value?.videos) ? value.videos : [],
    request.sort,
    request.signal,
  );
  const nextValue = { ...value, videos };
  await writeCache(key, { createdAt, value: nextValue });
  return nextValue;
}

function createClipMetricProgressBatcher(reportProgress, getBaseProgress) {
  const pendingClips = [];
  const flush = () => {
    if (!pendingClips.length) return;
    const clips = pendingClips.splice(0);
    reportProgress({
      ...getBaseProgress(),
      clips,
    });
  };
  return {
    push(clip) {
      if (!clip) return;
      pendingClips.push(clip);
      if (pendingClips.length >= CLIP_PAGE_SIZE) {
        flush();
      }
    },
    flush,
  };
}

async function fetchAllClips(request, reportProgress = () => {}) {
  const normalizedRequest = {
    ...request,
    filterType: normalizeClipFilterType(request.filterType),
    orderType: normalizeClipOrderType(request.orderType),
  };
  const key = clipCacheKey(normalizedRequest);
  const cached = await readCache(key);
  const now = Date.now();

  reportProgress({
    phase: "start",
    fetchedPages: 0,
    totalPages: 0,
    totalCount: 0,
    pageSize: CLIP_PAGE_SIZE,
    contentType: "clips",
  });

  if (
    cached &&
    now - cached.createdAt < CACHE_TTL_MS &&
    !normalizedRequest.forceRefresh
  ) {
    const cachedTotalPages = Math.max(1, Number(cached.value.totalPages || 1));
    const cachedActiveClips = await enrichClipsWithCategoryValues(
      getActiveClips(cached.value.clips),
      normalizedRequest.signal,
    );
    const metricProgress = createClipMetricProgressBatcher(
      reportProgress,
      () => ({
        phase: "fetching",
        fetchedPages: cachedTotalPages,
        totalPages: cachedTotalPages,
        totalCount: cachedActiveClips.length,
        pageSize: CLIP_PAGE_SIZE,
        contentType: "clips",
        fromCache: true,
      }),
    );
    const activeClips = await enrichClipsWithSortMetricsAndReport(
      cachedActiveClips,
      normalizedRequest.sort,
      normalizedRequest.signal,
      metricProgress.push,
    );
    metricProgress.flush();
    if (getSortMetricType(normalizedRequest.sort) === "likes") {
      await writeCache(key, {
        createdAt: cached.createdAt,
        value: {
          ...cached.value,
          clips: activeClips,
          allClips: mergeClipMetricsIntoAllClips(
            cached.value.allClips || cached.value.clips,
            activeClips,
          ),
        },
      });
    }
    const { allClips: _allClips, ...publicValue } = cached.value;
    reportProgress({
      phase: "done",
      fetchedPages: cachedTotalPages,
      totalPages: cachedTotalPages,
      totalCount: activeClips.length,
      pageSize: CLIP_PAGE_SIZE,
      contentType: "clips",
      fromCache: true,
    });
    return {
      ...publicValue,
      clips: activeClips,
      totalCount: activeClips.length,
      fromCache: true,
    };
  }

  const remoteClips = [];
  const seenClipUIDs = new Set();
  const requestedCursors = new Set();
  let cursor = { clipUID: "", readCount: "" };
  let fetchedPages = 0;

  const wantsLikeMetric = getSortMetricType(normalizedRequest.sort) === "likes";
  const streamingMetricProgress = wantsLikeMetric
    ? createClipMetricProgressBatcher(reportProgress, () => ({
        phase: "fetching",
        fetchedPages: Math.max(1, fetchedPages),
        totalPages: 0,
        totalCount: remoteClips.length,
        pageSize: CLIP_PAGE_SIZE,
        contentType: "clips",
      }))
    : null;
  // 페이지 수집과 좋아요 수 조회를 겹쳐 처리한다: 새 페이지가 도착하는 즉시
  // 해당 클립들의 좋아요 조회를 시작하고, 루프 종료 후 drain으로 마무리한다.
  const likePipeline = wantsLikeMetric
    ? createClipLikePipeline(
        normalizedRequest.signal,
        streamingMetricProgress.push,
      )
    : null;

  // 이전 캐시에 이미 좋아요 수가 있으면 재조회를 건너뛰도록 UID로 미리 묶어둔다.
  const previousClips = Array.isArray(cached?.value?.allClips)
    ? cached.value.allClips
    : Array.isArray(cached?.value?.clips)
      ? cached.value.clips
      : [];
  const previousClipsByUID = new Map();
  if (wantsLikeMetric) {
    previousClips.forEach((clip) => {
      const uid = String(clip?.clipUID || "").trim();
      if (uid) previousClipsByUID.set(uid, clip);
    });
  }

  while (true) {
    const cursorKey = `${cursor.clipUID || ""}:${cursor.readCount ?? ""}`;
    if (requestedCursors.has(cursorKey)) {
      throw new Error("클립 페이지 커서가 반복되어 수집을 중단했습니다.");
    }
    requestedCursors.add(cursorKey);

    const page = await fetchClipPage({
      ...normalizedRequest,
      cursor,
    });
    const pageClips = await enrichClipsWithCategoryValues(
      Array.isArray(page.data) ? page.data : [],
      normalizedRequest.signal,
    );
    const newPageClips = [];

    pageClips.forEach((clip) => {
      const clipUID = String(clip?.clipUID || "").trim();
      if (!clipUID || seenClipUIDs.has(clipUID)) return;
      seenClipUIDs.add(clipUID);
      const normalizedClip = {
        ...clip,
        clipUID,
        deletedAt: null,
        missingCount: 0,
      };
      remoteClips.push(normalizedClip);
      newPageClips.push(normalizedClip);
    });

    fetchedPages += 1;
    reportProgress({
      phase: "fetching",
      fetchedPages,
      totalPages: 0,
      totalCount: remoteClips.length,
      pageSize: CLIP_PAGE_SIZE,
      contentType: "clips",
      clips: newPageClips,
    });

    if (likePipeline) {
      const clipsForLikes = newPageClips.map((clip) => {
        const previous = previousClipsByUID.get(clip.clipUID);
        if (
          previous &&
          hasOwnMetric(previous, "likeCount") &&
          previous.likeCountFetchedAt
        ) {
          return {
            ...clip,
            likeCount: previous.likeCount,
            likeCountFetchedAt: previous.likeCountFetchedAt,
          };
        }
        return clip;
      });
      await likePipeline.push(clipsForLikes);
    }

    const next = page?.page?.next;
    if (!next?.clipUID) break;
    cursor = {
      clipUID: String(next.clipUID || "").trim(),
      readCount: next.readCount ?? "",
    };
    if (CLIP_PAGE_THROTTLE_MS > 0) {
      await sleep(CLIP_PAGE_THROTTLE_MS, normalizedRequest.signal);
    }
  }

  const categorizedAll = await enrichClipsWithCategoryValues(
    reconcileClipCache(previousClips, remoteClips, now),
    normalizedRequest.signal,
  );

  let allClips;
  if (likePipeline) {
    // 페이지 수집과 겹쳐 진행한 좋아요 조회를 마무리하고, 그 결과를
    // 재조정된 전체 목록에 UID 기준으로 병합한다.
    await likePipeline.drain();
    streamingMetricProgress.flush();
    allClips = applyLikePipelineResults(
      categorizedAll,
      likePipeline.enrichedByUID,
    );
  } else {
    allClips = categorizedAll;
  }
  const activeClips = getActiveClips(allClips);
  const deletedCount = allClips.length - activeClips.length;
  const value = {
    channelId: normalizedRequest.channelId,
    contentType: "clips",
    filterType: normalizedRequest.filterType,
    orderType: normalizedRequest.orderType,
    totalCount: activeClips.length,
    totalPages: Math.max(1, fetchedPages),
    fetchedAt: now,
    clips: activeClips,
    allClips,
    deletedCount,
  };

  await writeCache(key, { createdAt: now, value });
  reportProgress({
    phase: "done",
    fetchedPages: Math.max(1, fetchedPages),
    totalPages: Math.max(1, fetchedPages),
    totalCount: activeClips.length,
    pageSize: CLIP_PAGE_SIZE,
    contentType: "clips",
    fetchedAt: value.fetchedAt,
  });

  const { allClips: _allClips, ...publicValue } = value;
  return { ...publicValue, fromCache: false };
}

function mergeClipMetricsIntoAllClips(allClips, enrichedClips) {
  if (!Array.isArray(allClips) || !Array.isArray(enrichedClips)) {
    return Array.isArray(allClips) ? allClips : [];
  }
  const enrichedById = new Map();
  enrichedClips.forEach((clip) => {
    const id = String(clip?.clipUID || "").trim();
    if (id) enrichedById.set(id, clip);
  });
  return allClips.map((clip) => {
    const id = String(clip?.clipUID || "").trim();
    const enriched = id ? enrichedById.get(id) : null;
    if (!enriched) return clip;
    return { ...clip, ...enriched };
  });
}

function reconcileClipCache(previousClips, remoteClips, now) {
  const previousById = new Map();
  previousClips.forEach((clip) => {
    const clipUID = String(clip?.clipUID || "").trim();
    if (clipUID) previousById.set(clipUID, clip);
  });

  const remoteIds = new Set(remoteClips.map((clip) => clip.clipUID));
  const mergedActive = remoteClips.map((clip) => ({
    ...previousById.get(clip.clipUID),
    ...clip,
    deletedAt: null,
    missingCount: 0,
  }));

  const missing = [];
  previousById.forEach((clip, clipUID) => {
    if (remoteIds.has(clipUID)) return;
    const missingCount = Number(clip.missingCount || 0) + 1;
    missing.push({
      ...clip,
      missingCount,
      deletedAt:
        missingCount >= CLIP_MISSING_CONFIRMATION_COUNT
          ? clip.deletedAt || now
          : clip.deletedAt || null,
    });
  });

  return mergedActive.concat(missing);
}

function getActiveClips(clips) {
  return (Array.isArray(clips) ? clips : []).filter((clip) => !clip.deletedAt);
}

function normalizeClipFilterType(value) {
  const normalized = String(value || "ALL").toUpperCase();
  const allowed = new Set([
    "ALL",
    "WITHIN_ONE_DAY",
    "WITHIN_SEVEN_DAYS",
    "WITHIN_THIRTY_DAYS",
  ]);
  return allowed.has(normalized) ? normalized : "ALL";
}

function normalizeClipOrderType(value) {
  const normalized = String(value || "RECENT").toUpperCase();
  return normalized === "POPULAR" ? "POPULAR" : "RECENT";
}

function normalizeMakeClipDateFilter(value) {
  const normalized = String(value || "ALL").toUpperCase();
  const allowed = new Set([
    "ALL",
    "WITHIN_ONE_DAY",
    "WITHIN_SEVEN_DAYS",
    "WITHIN_THIRTY_DAYS",
  ]);
  return allowed.has(normalized) ? normalized : "ALL";
}

function normalizeMakeClipOrderFilter(value) {
  const normalized = String(value || "LATEST").toUpperCase();
  return normalized === "POPULAR" ? "POPULAR" : "LATEST";
}

async function runCollectionTask(task, signal, reportQueued) {
  const release = await acquireCollectionTaskSlot(signal, reportQueued);
  try {
    throwIfAborted(signal);
    return await task();
  } finally {
    release();
  }
}

function acquireCollectionTaskSlot(signal, reportQueued) {
  return new Promise((resolve, reject) => {
    throwIfAborted(signal);

    const waiter = {
      signal,
      resolve,
      reject,
      handleAbort: null,
    };
    waiter.handleAbort = () => {
      const index = collectionTaskQueue.indexOf(waiter);
      if (index >= 0) collectionTaskQueue.splice(index, 1);
      reject(createAbortError());
    };

    if (activeCollectionTaskCount < MAX_CONCURRENT_COLLECTION_TASKS) {
      startCollectionTaskWaiter(waiter);
      return;
    }

    collectionTaskQueue.push(waiter);
    signal?.addEventListener("abort", waiter.handleAbort, { once: true });
    reportQueued?.();
  });
}

function startCollectionTaskWaiter(waiter) {
  if (waiter.signal?.aborted) {
    waiter.reject(createAbortError());
    return;
  }

  waiter.signal?.removeEventListener("abort", waiter.handleAbort);
  activeCollectionTaskCount += 1;
  let released = false;
  waiter.resolve(() => {
    if (released) return;
    released = true;
    activeCollectionTaskCount = Math.max(0, activeCollectionTaskCount - 1);
    drainCollectionTaskQueue();
  });
}

function drainCollectionTaskQueue() {
  while (
    activeCollectionTaskCount < MAX_CONCURRENT_COLLECTION_TASKS &&
    collectionTaskQueue.length
  ) {
    const waiter = collectionTaskQueue.shift();
    if (waiter.signal?.aborted) {
      waiter.reject(createAbortError());
      continue;
    }
    startCollectionTaskWaiter(waiter);
  }
}

async function mapWithConcurrency(items, concurrency, mapper) {
  const results = new Array(items.length);
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < items.length) {
      const currentIndex = nextIndex;
      nextIndex += 1;
      results[currentIndex] = await mapper(items[currentIndex], currentIndex);
    }
  }

  const workers = Array.from(
    { length: Math.min(concurrency, items.length) },
    () => worker(),
  );
  await Promise.all(workers);
  return results;
}

async function fetchExactChannelByNickname(nickname) {
  const keyword = String(nickname || "").trim();
  if (!keyword) {
    throw new Error("스트리머 닉네임을 입력해 주세요.");
  }

  const cachedExactChannel = await readChannelSearchCache(
    normalizeChannelName(keyword),
  );
  if (isExactCachedChannelMatch(cachedExactChannel, keyword)) {
    return cachedExactChannel;
  }

  const cachedChannel = await findCachedChannelByNickname(keyword);
  if (cachedChannel) {
    writeChannelSearchCache(
      normalizeChannelName(cachedChannel.channelName),
      cachedChannel,
    );
    return cachedChannel;
  }

  const url = new URL(
    `${API_BASE.replace("/service/v1/channels", "")}/service/v1/search/channels`,
  );
  url.searchParams.set("keyword", keyword);
  url.searchParams.set("offset", "0");
  url.searchParams.set("size", String(SEARCH_CHANNEL_PAGE_SIZE));
  url.searchParams.set("withFirstChannelContent", "true");

  const response = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: {
      accept: "application/json, text/plain, */*",
    },
  });
  if (!response.ok) {
    throw new Error(`채널 검색 실패: HTTP ${response.status}`);
  }

  const payload = await response.json();
  if (Number(payload?.code) !== 200) {
    throw new Error("채널 검색 응답을 읽을 수 없습니다.");
  }

  const data = Array.isArray(payload?.content?.data)
    ? payload.content.data
    : [];
  if (!data.length) {
    throw new Error("검색 결과가 없습니다. 닉네임을 다시 확인해 주세요.");
  }

  const candidates = data
    .map((item) =>
      item && typeof item.channel === "object" ? item.channel : null,
    )
    .filter((channel) => channel && String(channel.channelId || "").trim())
    .map(normalizeChannelCandidate);
  const target = normalizeChannelName(keyword);
  const exactMatches = candidates.filter(
    (candidate) => normalizeChannelName(candidate.channelName) === target,
  );

  if (exactMatches.length === 1) {
    return validateSearchedChannel(exactMatches[0], keyword);
  }

  if (candidates.length === 1) {
    return validateSearchedChannel(candidates[0], keyword);
  }

  return {
    needsSelection: true,
    keyword,
    candidates,
  };
}

async function fetchExactChannelByNicknameQueued(nickname) {
  const keyword = String(nickname || "").trim();
  if (!keyword) {
    throw new Error("스트리머 닉네임을 입력해 주세요.");
  }

  const cachedExactChannel = await readChannelSearchCache(
    normalizeChannelName(keyword),
  );
  if (isExactCachedChannelMatch(cachedExactChannel, keyword)) {
    return cachedExactChannel;
  }

  const cachedChannel = await findCachedChannelByNickname(keyword);
  if (cachedChannel) {
    writeChannelSearchCache(
      normalizeChannelName(cachedChannel.channelName),
      cachedChannel,
    );
    return cachedChannel;
  }

  const run = async () => {
    await waitForChannelSearchSlot();
    return fetchExactChannelByNickname(keyword);
  };
  const queued = channelSearchQueue.then(run, run);
  channelSearchQueue = queued.catch(() => {});
  return queued;
}

async function waitForChannelSearchSlot() {
  const elapsed = Date.now() - lastChannelSearchStartedAt;
  const delay = Math.max(0, CHANNEL_SEARCH_COOLDOWN_MS - elapsed);
  if (delay) {
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
  lastChannelSearchStartedAt = Date.now();
}

async function findCachedChannelByNickname(nickname) {
  await cacheHydration;
  const target = normalizeChannelName(nickname);
  for (const entry of cache.values()) {
    const videos = Array.isArray(entry?.value?.videos)
      ? entry.value.videos
      : [];
    const matched = videos.find((video) => {
      const channel =
        video && typeof video.channel === "object" ? video.channel : null;
      return channel && normalizeChannelName(channel.channelName) === target;
    });
    if (!matched?.channel?.channelId) continue;

    return {
      channelId: String(matched.channel.channelId || "").trim(),
      channelName: String(matched.channel.channelName || nickname).trim(),
      channelImageUrl: String(matched.channel.channelImageUrl || "").trim(),
      ...verifiedMarkFields(matched.channel),
    };
  }
  return null;
}

function normalizeChannelCandidate(channel) {
  return {
    channelId: String(channel?.channelId || "").trim(),
    channelName: String(channel?.channelName || "").trim(),
    channelImageUrl: String(channel?.channelImageUrl || "").trim(),
    ...verifiedMarkFields(channel),
  };
}

function isExactCachedChannelMatch(channel, keyword) {
  return (
    channel?.channelId &&
    normalizeChannelName(channel.channelName) === normalizeChannelName(keyword)
  );
}

async function validateSearchedChannel(candidate, keyword = "") {
  const normalizedCandidate = normalizeChannelCandidate(candidate);
  if (!normalizedCandidate.channelId) {
    throw new Error("선택한 채널 정보를 확인할 수 없습니다.");
  }

  const liveStatus = await fetchLiveStatusByChannelId(
    normalizedCandidate.channelId,
  );
  if (!liveStatus.hasStreamingHistory) {
    throw new Error("방송 이력이 있는 스트리머만 검색할 수 있습니다.");
  }

  const result = {
    ...normalizedCandidate,
    channelName:
      normalizedCandidate.channelName || String(keyword || "").trim(),
  };
  if (result.channelName) {
    writeChannelSearchCache(normalizeChannelName(result.channelName), result);
  }
  return result;
}

async function fetchLiveStatusByChannelId(channelId) {
  const normalizedChannelId = String(channelId || "").trim();
  if (!normalizedChannelId) {
    return { hasStreamingHistory: false };
  }

  const url = new URL(
    `${API_BASE}/${encodeURIComponent(normalizedChannelId)}/data`,
  );
  url.searchParams.set("fields", "channelHistory");

  const response = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: {
      accept: "application/json, text/plain, */*",
    },
  });
  if (!response.ok) {
    throw new Error(`스트리머 확인 실패: HTTP ${response.status}`);
  }

  const payload = await response.json();
  if (Number(payload?.code) !== 200) {
    throw new Error("스트리머 확인 응답을 읽을 수 없습니다.");
  }

  const history = payload?.content?.channelHistory;
  const firstLiveDate = String(history?.firstLiveDate || "").trim();
  const totalLiveHours = Number(history?.totalLiveHours || 0);
  return {
    hasStreamingHistory: Boolean(firstLiveDate) || totalLiveHours > 0,
  };
}

// ══ 통나무파워 시청 적립 추적(background, con-chzzk 이식) ══════════════════════
// content의 setInterval은 탭이 백그라운드(document.hidden)면 5분 체크가 멈추고 SPA
// 이동 시 상태가 휘발한다. chrome.alarms로 background에서 1분마다 보유량 delta를
// 비교해 '적립 중'을 판정하고, storage.session에 채널별 상태를 저장한다. 표시(배지
// progress 토글)는 content가 broadcast(LOG_POWER_WATCH_REWARD_STATUS)를 받아 한다.
const LP_WATCH_STATE_PREFIX = "logpower_watch_reward_state:";
const LP_WATCH_ALARM_PREFIX = "logpower:watch-reward:";
const LP_WATCH_INTERVAL_MIN = 1;
const LP_WATCH_ACTIVE_TTL_MS = 6 * 60 * 1000; // 적립 활성 6분
// 1시간 경계에서는 1시간 보상과 마지막 5분 보상의 반영 시점이 갈려, 마지막
// 5분 보상이 이전 적립보다 약 10분 뒤에 관측되기도 한다. 적립 중 UI는 기존처럼
// 6분 뒤 끄되, 내역 묶음은 조금 더 기다려 11회+1회로 갈라지지 않게 한다.
const LP_WATCH_RUN_IDLE_MS = 12 * 60 * 1000;
const LP_WATCH_CYCLE_TICKS = 12;
const LP_WATCH_MISS_LIMIT = Math.ceil(
  LP_WATCH_ACTIVE_TTL_MS / (LP_WATCH_INTERVAL_MIN * 60 * 1000),
);
const LP_WATCH_MAX_MS = 75 * 60 * 1000; // 최대 추적 75분
const LP_WATCH_AMOUNTS = [10, 12, 20]; // tier0/1/2 시청 보상액
// ⚠ 1시간을 채우는 순간 치지직은 5분 보상과 1시간 보상을 [함께] 준다.
//   그래서 그 주기의 delta 는 10+100=110 처럼 합쳐진 값으로 온다. 예전엔 이 값이
//   targets 에 없어 5분 보상으로 인식되지 않았고, 마지막 12회째가 통째로 누락됐다
//   (11회 110 만 기록되고 12회째가 사라짐).
//   합계값은 5분 단독(10/12/20)·1시간 단독(100/120/200) 어느 것과도 겹치지 않는다.
const LP_WATCH_COMBO = new Map([
  [110, 10],
  [132, 12],
  [220, 20],
]);
const LP_SUBSCRIBE_URL =
  "https://api.chzzk.naver.com/commercial/v1/subscribe/channels";
const LP_CHANNELS_PREFIX = "https://api.chzzk.naver.com/service/v1/channels";

// 응답 헤더뿐 아니라 JSON 본문 대기도 제한해 주기 검사 요청이 쌓이지 않게 한다.
async function lpFetchJson(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(url, {
      credentials: "include",
      signal: controller.signal,
    });
    return response.ok ? await response.json() : null;
  } finally {
    clearTimeout(timer);
  }
}

function lpWatchStateKey(channelId) {
  return `${LP_WATCH_STATE_PREFIX}${channelId}`;
}
function lpWatchAlarmName(channelId) {
  return `${LP_WATCH_ALARM_PREFIX}${channelId}`;
}
function lpChannelIdFromAlarm(name) {
  return String(name || "").startsWith(LP_WATCH_ALARM_PREFIX)
    ? name.slice(LP_WATCH_ALARM_PREFIX.length)
    : "";
}

async function lpGetWatchState(channelId) {
  try {
    const k = lpWatchStateKey(channelId);
    const store = await chrome.storage.session.get(k);
    return store[k] || null;
  } catch {
    return null;
  }
}
// ⚠ 저장 실패를 삼키면 lastAmount 가 안 올라가 다음 주기에 같은 차액을 또
//   적립으로 센다. 성공 여부를 돌려준다.
async function lpSetWatchState(channelId, state) {
  try {
    await chrome.storage.session.set({ [lpWatchStateKey(channelId)]: state });
    return true;
  } catch {
    return false;
  }
}
async function lpClearWatchState(channelId) {
  try {
    await chrome.storage.session.remove(lpWatchStateKey(channelId));
  } catch {}
  try {
    await chrome.alarms.clear(lpWatchAlarmName(channelId));
  } catch {}
}

// 적립 '표시'만 끄되 추적(state+알람)은 유지한다. 치지직 적립 채널은 동적으로 바뀌므로
// (탭 A=채널X 적립 → 판정이 탭 B=채널Y로 이동), 다른 채널을 완전 삭제하면 나중에 그
// 채널이 실제 적립 채널이 돼도 재추적되지 않아 적립 중이 영영 안 뜬다. 그래서 activeUntil
// 을 0으로(표시 끔), misses 를 리셋하고, lastAmount 는 최신값으로 재기준(다음 delta 가
// 이 채널로 옮겨온 적립을 정확히 잡게). 알람은 유지해 다음 주기에 계속 감지한다.
// broadcast 는 status(active:false)로 — '적립 중' 표시만 끄고 1시간 타이머는 건드리지
// 않는다(LOG_POWER_LIVE_ENDED 는 라이브 종료용이라 1시간 타이머까지 지운다).
async function lpDeactivateWatchState(channelId) {
  const state = await lpGetWatchState(channelId);
  if (!state) return;
  const fresh = await lpFetchAmount(channelId);
  const next = {
    ...state,
    activeUntil: 0,
    misses: 0,
    lastAmount: Number.isFinite(fresh) ? fresh : state.lastAmount,
  };
  await lpSetWatchState(channelId, next);
  try {
    chrome.alarms.create(lpWatchAlarmName(channelId), {
      delayInMinutes: LP_WATCH_INTERVAL_MIN,
      periodInMinutes: LP_WATCH_INTERVAL_MIN,
    });
  } catch {}
  lpBroadcast(lpStateToStatus(next, false)); // 적립 중 표시만 끔(타이머 유지)
}

function lpTierToAmount(tier) {
  const n = Number(tier);
  if (n === 2) return 20;
  if (n === 1) return 12;
  if (n === 0) return 10;
  return null;
}

// 구독 tier로 예상 시청 보상액(없으면 null → [10,12,20] 폴백).
async function lpFetchExpectedAmount(channelId) {
  try {
    const json = await lpFetchJson(LP_SUBSCRIBE_URL);
    const list = Array.isArray(json?.content) ? json.content : [];
    const item = list.find((x) => String(x?.channelId) === String(channelId));
    if (!item) return null;
    const tierNo = Number(item.tierNo);
    const tier = Number.isFinite(tierNo)
      ? tierNo
      : Number(String(item.tier || "").match(/TIER_(\d+)/i)?.[1] || 0);
    return lpTierToAmount(tier);
  } catch {
    return null;
  }
}

// 현재 보유량(raw). 못 찾으면 undefined(0과 구분 — 오탐 방지).
async function lpFetchAmount(channelId) {
  try {
    const json = await lpFetchJson(`${LP_CHANNELS_PREFIX}/${channelId}/log-power`);
    const amount = Number(json?.content?.amount);
    return Number.isFinite(amount) ? amount : undefined;
  } catch {
    return undefined;
  }
}

async function lpIsChannelLive(channelId) {
  try {
    // 채널 기본 정보 API 의 content.openLive 로 방송 여부 판단(가볍고 확실).
    // 과거 /live-status 경로는 Not Found 를 반환해 항상 null(불확실)이 나왔다.
    const json = await lpFetchJson(`${LP_CHANNELS_PREFIX}/${channelId}`);
    const c = json?.content;
    if (!c || typeof c.openLive !== "boolean") return null;
    return c.openLive;
  } catch {
    return null;
  }
}

// content로 적립 상태 broadcast(모든 치지직 탭에). content는 채널 일치 시 표시.
function lpStateToStatus(state, activeOverride) {
  const now = Date.now();
  const active =
    activeOverride != null
      ? activeOverride
      : Number(state?.activeUntil || 0) > now;
  return {
    type: "LOG_POWER_WATCH_REWARD_STATUS",
    channelId: state?.channelId || "",
    active,
    // 적립 활성 만료 시각(ms). content가 이 시각 이후엔 스스로 '적립 중'을 끈다
    // (자연 만료 시 background가 매번 broadcast하지 않으므로).
    activeUntil: active ? Number(state?.activeUntil || 0) : 0,
    expectedAmount: state?.expectedAmount || null,
  };
}
function lpBroadcast(message, exceptTabId) {
  try {
    chrome.tabs.query({ url: "https://chzzk.naver.com/*" }, (tabs) => {
      void chrome.runtime.lastError;
      for (const t of tabs || []) {
        // 시크릿 탭은 일반 창 계정의 통나무파워 상태를 받지 않는다(INCOGNITO_BLOCKED_MESSAGES 참고).
        if (t.id != null && t.id !== exceptTabId && !t.incognito) {
          chrome.tabs.sendMessage(t.id, message, () => {
            void chrome.runtime.lastError;
          });
        }
      }
    });
  } catch {}
}

// content 요청으로 적립 추적 시작(채널 진입). 이미 추적 중이면 baseline 유지.
async function lpStartTracking({ channelId, initialAmount, accountHint }) {
  if (!channelId) return null;
  const now = Date.now();
  // ⚠ 힌트가 캐시와 다르면 계정이 바뀐 것이다(캐시는 최대 5분 묵는다).
  const { accountId: me } = await lpAccountFor(accountHint);
  const existing = await lpGetWatchState(channelId);
  const existingOwner = String(existing?.accountId || "");
  // ⚠ 소유자가 분명한 상태가 있는데 지금 계정을 확인하지 못했다면 아무것도 하지
  //   않는다. 그대로 진행하면 accountId: null 로 덮어써 '누구 기준인지 모르는'
  //   상태가 되고, 이후 적립이 엉뚱한 계정에 귀속된다(모르면 미룬다).
  if (!me && LP_ACCOUNT_RE.test(existingOwner)) {
    return lpStateToStatus(existing);
  }
  // 다른 계정이 만든 상태는 재사용하지 않는다 — lastAmount·단가가 남의 기준이다.
  // ⚠ 계정 구분 전(업데이트 직후 남은 세션 상태)은 accountId 가 비어 있다. 누가
  //   만든 기준인지 알 수 없으므로, 지금 계정을 아는 경우엔 물려받지 말고 한 번
  //   다시 기준을 잡는다(남의 lastAmount 를 쓰면 차액이 통째로 어긋난다).
  const sameOwner = me ? existingOwner === me : !existingOwner;
  if (
    existing &&
    sameOwner &&
    now - Number(existing.startedAt || 0) <= LP_WATCH_MAX_MS
  ) {
    // 추적 유지(알람만 보장).
    chrome.alarms.create(lpWatchAlarmName(channelId), {
      delayInMinutes: LP_WATCH_INTERVAL_MIN,
      periodInMinutes: LP_WATCH_INTERVAL_MIN,
    });
    return lpStateToStatus(existing);
  }
  // ⚠ 계정을 모르면 새 상태도 만들지 않는다(accountId: null 상태가 남는다).
  //   기존 상태가 없으면 다음 시작 요청에서 다시 시도한다.
  if (!me) return existing ? lpStateToStatus(existing) : null;
  const expected = await lpFetchExpectedAmount(channelId);
  // baseline: content가 보낸 initialAmount 우선, 없으면 raw 조회.
  // ⚠ 재기준(소유자 불일치)인데 보유량을 못 읽으면 기존 상태를 그대로 둔다 —
  //   남의 기준을 지우기만 하고 새 기준을 못 세우면 판정이 통째로 어긋난다.
  let baseline = Number(initialAmount);
  if (!Number.isFinite(baseline)) baseline = await lpFetchAmount(channelId);
  if (!Number.isFinite(baseline)) {
    return existing ? lpStateToStatus(existing) : null;
  }
  const state = {
    channelId,
    startedAt: now,
    lastAmount: baseline,
    expectedAmount: expected,
    activeUntil: 0,
    misses: 0,
    // 추적을 시작한 계정. 로그인이 바뀌면 lastAmount·expectedAmount 가 남의
    // 계정 기준이 되어 적립 판정이 계속 어긋난다 → 불일치 시 폐기하고 재기준.
    accountId: me,
  };
  await lpSetWatchState(channelId, state);
  chrome.alarms.create(lpWatchAlarmName(channelId), {
    delayInMinutes: LP_WATCH_INTERVAL_MIN,
    periodInMinutes: LP_WATCH_INTERVAL_MIN,
  });
  return lpStateToStatus(state);
}

// 통나무파워 적립은 계정당 한 번에 '한 채널'에서만 가능하다. 그래서 어떤 채널에서
// 적립이 감지되면(활성 채널 확정), 다른 채널들의 적립 추적 state와 1시간 타이머를
// 모두 정리하고 각 탭에 LOG_POWER_LIVE_ENDED를 보내 표시를 지운다(다른 채널의
// 적립 중·1시간 타이머가 남아 사용자를 헷갈리게 하지 않도록).
// 채널 표시 정보(이름/프로필). 기록에 남겨야 통계에서 id 대신 이름이 보인다.
async function lpFetchChannelMeta(channelId) {
  try {
    const c = (await lpFetchJson(`${LP_CHANNELS_PREFIX}/${channelId}`))?.content;
    if (!c) return null;
    return {
      channelName: String(c.channelName || ""),
      channelImageUrl: String(c.channelImageUrl || ""),
      ...verifiedMarkFields(c),
    };
  } catch {
    return null;
  }
}

// content.js 의 appendLogPowerLog 와 같은 규칙으로 내역에 남긴다.
// ⚠ background 에서 직접 써야 한다. flush 시점(채널 이동·적립 중단)에 치지직 탭이
//   열려 있다는 보장이 없다.
const LP_LOG_KEY = "cheeseLogPowerLog";
const LP_LOG_DAYS_KEY = "cheeseLogPowerLogDays";
const LP_LOG_DAYS_DEFAULT = 90;
const LP_LOG_DAYS_MIN = 7;
const LP_LOG_DAYS_MAX = 3650;

// 내역 기록 켜기/끄기(설정 > 통나무파워 '내역 기록', 기본 켜짐). 끄면 새 기록을 남기지
// 않고 보유량 비교(자동 감지)도 멈춘다. 이미 있는 내역·직접 추가·삭제·불러오기는 그대로.
// ⚠ 다시 켜면 비교 기준(보유량 스냅샷)을 지운다. 그대로 두면 꺼 둔 동안 늘어난 보유량이
//   '설명되지 않는 변동'이 되어 기타 적립으로 한꺼번에 기록된다.
const LP_LOG_ENABLED_KEY = "cheeseLogPowerLogEnabled";
let lpLogEnabled = true;
// 서비스 워커가 메시지로 깨어난 직후에도 저장값을 읽은 뒤에 판단한다.
const lpLogEnabledReady = chrome.storage.local
  .get(LP_LOG_ENABLED_KEY)
  .then((data) => {
    lpLogEnabled = data?.[LP_LOG_ENABLED_KEY] !== false;
  })
  .catch(() => {});
async function lpLogRecordingOn() {
  await lpLogEnabledReady;
  return lpLogEnabled;
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || !changes[LP_LOG_ENABLED_KEY]) return;
  const was = lpLogEnabled;
  lpLogEnabled = changes[LP_LOG_ENABLED_KEY].newValue !== false;
  if (!was && lpLogEnabled) {
    void lpEnqueueWrite(() => chrome.storage.local.remove(LP_SNAP_KEY)).catch(() => {});
  }
});

function lpNormalizeLogDays(value) {
  if (value == null || value === "") return LP_LOG_DAYS_DEFAULT;
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return LP_LOG_DAYS_DEFAULT;
  if (n === 0) return 0; // 제한 없음
  return Math.min(LP_LOG_DAYS_MAX, Math.max(LP_LOG_DAYS_MIN, n));
}

// ── 통나무파워 내역: 단일 작성자 ────────────────────────────────────────────
// ⚠ 예전에는 content·prediction·stats·settings 가 각자 read-modify-write 로
//   같은 키를 고쳤다. 실행 컨텍스트가 달라 락이 없어 동시에 쓰면 나중 것이 앞의
//   것을 덮는다(lost update). 모든 변경을 여기 큐로 모아 직렬화한다.
let lpWriteTail = Promise.resolve();

// 로그 또는 예측 대기 목록이 바뀔 때마다 오른다. 보정(reconcile)은 보유량을 큐
// 밖에서 읽으므로, 읽은 뒤 판정 근거가 바뀌면 차액이 이중으로 계산될 수 있다.
// 세대가 달라졌으면 이번 보정을 건너뛰고 다음 주기에 다시 읽는다.
let lpLogGeneration = 0;

// ⚠ 세대만으로는 부족하다. LP_WRITE 가 도착해 계정을 확인하는 동안에는 아직
//   저장 전이라 세대가 안 오른다. 그런데 그 기록은 '이미 일어난 일'이라 보유량엔
//   벌써 반영돼 있다 → 그 틈에 보정하면 기타 적립으로 오검출된다.
//   요청을 받은 순간부터 저장이 끝날 때까지를 '처리 중'으로 센다.
let lpWriteInFlight = 0;

function lpBeginWrite() {
  lpWriteInFlight += 1;
}

function lpEndWrite() {
  if (lpWriteInFlight > 0) lpWriteInFlight -= 1;
}

// 보정이 보유량을 읽은 뒤 기록이 끼어들었는지 판단한다.
// ⚠ 처리 중 요청은 '늘었는지'가 아니라 '하나라도 있는지'로 봐야 한다. 보정보다
//   먼저 도착해 계정을 확인 중인 요청은 증가분으로는 안 잡히는데, 그 기록은
//   보유량엔 이미 반영돼 있어 그대로 두면 기타 적립으로 오검출된다.
function lpLogMoved(gen0) {
  return lpLogGeneration !== gen0 || lpWriteInFlight > 0;
}

function lpEnqueueWrite(task) {
  const result = lpWriteTail.then(task);
  // 꼬리는 항상 정상 상태로 되돌린다(한 번 실패해도 다음 작업이 막히지 않게).
  lpWriteTail = result.catch(() => {});
  // 호출자는 자기 작업의 실패를 그대로 받는다.
  return result;
}

// 계정 식별. 확인 실패면 null — 호출자가 힌트를 주면 그걸 검증해 쓴다.
const LP_ACCOUNT_RE = /^[0-9a-f]{32}$/i;
const LP_USER_STATUS_URL =
  "https://comm-api.game.naver.com/nng_main/v1/user/getUserStatus";

// ⚠ lpCheckProgress 가 채널마다 1분 주기로 부른다. 계정은 자주 바뀌지 않으므로
//   캐시한다(안 하면 추적 3채널 기준 4,320회/일).
let lpAccountCache = { id: null, at: 0 };
const LP_ACCOUNT_TTL_MS = 5 * 60 * 1000;
// 시청 판정은 보유량과 직접 대조하므로 더 신선한 계정 값이 필요하다.
// (전환 직후 A 로 판단하며 B 의 보유량을 읽는 창을 30초로 줄인다.)
const LP_ACCOUNT_WATCH_TTL_MS = 30 * 1000;

// ⚠ 채널마다 1분 알람이 동시에 깨면 각자 API 를 부른다. 진행 중인 요청을
//   공유해 한 번만 나가게 한다.
let lpAccountInFlight = null;
// ⚠ 공유 요청에는 세대를 붙인다. 요청이 나간 뒤 '계정이 바뀌었다'는 신호(다른
//   힌트)가 오면 그 요청의 결과는 이미 낡은 것이다. 세대가 밀린 응답은 캐시에
//   쓰지 않고 버려, A 요청 결과가 B 작업에 쓰이는 것을 막는다.
let lpAccountGen = 0;
// 콘텐츠가 마지막으로 알려 준 계정. 캐시가 비어 있어도 진행 중 요청보다 새로운
// 힌트가 들어왔는지 판별하는 데 쓴다.
let lpAccountHintSignal = "";
// ⚠ 로그아웃·API 장애 때는 캐시에 넣을 값이 없어 매분 재시도한다. 실패도 짧게
//   기억해 반복 호출을 막는다(짧게 두어 로그인 직후 복구가 늦지 않게).
let lpAccountFailAt = 0;
const LP_ACCOUNT_FAIL_TTL_MS = 30 * 1000;

// 캐시·진행 중 요청·실패 기록을 한꺼번에 무효화한다(계정이 바뀐 신호를 받았을 때).
function lpInvalidateAccount() {
  lpAccountCache = { id: null, at: 0 };
  lpAccountFailAt = 0;
  lpAccountGen += 1;
  lpAccountInFlight = null; // 진행 중 요청의 결과는 세대 검사로 버려진다
}

async function lpFetchAccountId() {
  const now = Date.now();
  if (lpAccountCache.id && now - lpAccountCache.at < LP_ACCOUNT_TTL_MS) {
    return lpAccountCache.id;
  }
  if (now - lpAccountFailAt < LP_ACCOUNT_FAIL_TTL_MS) return null;
  if (lpAccountInFlight) return lpAccountInFlight;
  const gen = lpAccountGen;
  lpAccountInFlight = (async () => {
    try {
      const json = await lpFetchJson(LP_USER_STATUS_URL);
      const hash = String(json?.content?.userIdHash || "").trim();
      if (!LP_ACCOUNT_RE.test(hash)) throw new Error("no-hash");
      // ⚠ 요청 도중 계정 전환 신호가 왔다 → 이 결과는 낡았다. 캐시에 넣지 않고
      //   버린다(호출부는 null 을 받아 '모르면 미룬다'로 처리한다).
      if (gen !== lpAccountGen) return null;
      lpAccountCache = { id: hash, at: Date.now() };
      lpAccountFailAt = 0;
      return hash;
    } catch {
      if (gen === lpAccountGen) lpAccountFailAt = Date.now();
      return null;
    } finally {
      if (gen === lpAccountGen) lpAccountInFlight = null;
    }
  })();
  return lpAccountInFlight;
}

// 계정을 정하지 못한 작업은 내역에 넣지 않고 보류한다.
// ⚠ accountId 없이 기록하면 나중에 스냅샷 비교가 그 기록을 '설명된 변동'으로
//   세지 못해 같은 적립이 기타로 한 번 더 기록된다(이중 계상).
const LP_PENDING_WRITES_KEY = "cheeseLogPowerPendingWrites";
// 대상을 못 찾은 보류 작업을 언제까지 다시 시도할지(예측 대기 TTL 과 맞춘다).
// 무한 재시도는 큐에 영영 남는 작업을 만든다.
const LP_PENDING_TTL_MS = 3 * 24 * 60 * 60 * 1000;
// 보류돼 있으면 보유량 비교를 막아야 하는 op — '내역에 아직 없는 금액'을 만드는
// 것들이다. MARK_PREDICTION_RESULT(종류만 변경)·DELETE_MANUAL_ENTRY 는 금액
// 합계를 바꾸지 않으므로, 이것 때문에 보정을 멈추면 이중 계상을 막기는커녕
// 자동 감지만 며칠 마비된다.
const LP_PENDING_BLOCKING_OPS = new Set([
  "APPEND_CLAIM",
  "UPSERT_PREDICTION_BET",
  "APPEND_PREDICTION_RESULT",
  "UPSERT_MANUAL_ENTRY",
  "APPEND_AUTO_BATCH",
]);

async function lpAccountFor(hint) {
  const h = String(hint || "")
    .trim()
    .toLowerCase();
  const hinted = LP_ACCOUNT_RE.test(h) ? h : "";
  if (hinted) {
    const hintChanged = !!lpAccountHintSignal && lpAccountHintSignal !== hinted;
    // 계정 정보 없이 시작한 요청이 도는 중 처음 힌트를 받았다면, 그 요청은 힌트
    // 이전 쿠키로 전송됐을 수 있다. 결과가 같을 가능성보다 계정 오귀속 방지가
    // 중요하므로 새 세대로 다시 확인한다.
    const unscopedRequest = !lpAccountHintSignal && !!lpAccountInFlight;
    const cacheMismatch = !!lpAccountCache.id && lpAccountCache.id !== hinted;
    lpAccountHintSignal = hinted;
    if (hintChanged || unscopedRequest || cacheMismatch) {
      lpInvalidateAccount();
    }
  }
  // ⚠ 힌트는 치지직 페이지가 방금 읽은 값이라 캐시보다 최신이다. 캐시가 다르면
  //   계정이 바뀐 것이므로 캐시·진행 중 요청을 모두 버리고 다시 확인한다
  //   (전환 직후 기록이 이전 계정으로 저장되던 문제).
  const requestGen = lpAccountGen;
  const id = await lpFetchAccountId();
  // 기다리는 동안 다른 계정 힌트가 들어왔다. 이미 받아 둔 id 도 새 호출에 쓰면
  // 안 된다. fetch 쪽 캐시 세대 검사와 별도로 각 대기자도 자기 세대를 확인한다.
  if (requestGen !== lpAccountGen) {
    return { accountId: null, verified: false, mismatch: !!hinted };
  }
  if (id) {
    // ⚠ API 결과와 힌트가 다르다 = 확인 도중 계정이 바뀌었거나 둘 중 하나가
    //   낡았다. 어느 쪽이 맞는지 알 수 없으므로 어느 계정으로도 쓰지 않는다.
    //   다음 확인을 위해 캐시를 버리고 보류로 답한다(모르면 미룬다).
    if (hinted && hinted !== id) {
      lpInvalidateAccount();
      // mismatch: 호출부가 사유를 구분하고 싶을 때 쓴다(현재는 accountId=null
      // 만으로 '보류'가 되므로 모든 호출부가 자동으로 안전하게 동작한다).
      return { accountId: null, verified: false, mismatch: true };
    }
    return { accountId: id, verified: true };
  }
  if (hinted) return { accountId: hinted, verified: false };
  return { accountId: null, verified: false };
}

// 큐 안에서 쓰는 공통 헬퍼: 목록 읽기 → 적용 → 보관기간 정리 → 한 번 저장.
// keepAll: 백업 불러오기처럼 보관기간 정리를 적용하면 안 되는 경우.
// ⚠ 1년 전 백업을 90일 설정으로 불러오면 저장 직후 절반이 지워진다.
async function lpMutateLog(apply, keepAll) {
  await lpLogEnabledReady; // 기록 꺼짐 판단(LP_RECORD_OPS)이 저장값을 본 뒤에 돈다
  const data = await chrome.storage.local.get([LP_LOG_KEY, LP_LOG_DAYS_KEY]);
  const days = keepAll ? 0 : lpNormalizeLogDays(data?.[LP_LOG_DAYS_KEY]);
  const cutoff = days ? Date.now() - days * 24 * 60 * 60 * 1000 : 0;
  const list = Array.isArray(data?.[LP_LOG_KEY]) ? [...data[LP_LOG_KEY]] : [];
  const changed = apply(list);
  if (!changed) return false;
  const next = list
    .filter((it) => (Number(it?.at) || 0) >= cutoff)
    .sort((a, b) => (Number(b?.at) || 0) - (Number(a?.at) || 0));
  await chrome.storage.local.set({ [LP_LOG_KEY]: next });
  lpLogGeneration += 1;
  return true;
}

// 같은 기록인지: 계정까지 봐야 다계정에서 섞이지 않는다.
function lpSameEntry(it, accountId, id) {
  return (
    it?.id === id && String(it?.accountId || "") === String(accountId || "")
  );
}

// 사용자가 직접 고치거나 지우는 경우에 쓴다.
// ⚠ 계정 도입 전 기록은 accountId 가 비어 있다. 엄격히 비교하면 못 찾아서
//   수정이 '새 항목 추가'가 된다(기타 적립과 5분 시청이 둘 다 남음).
//   같은 id 면 레거시도 같은 기록으로 보고, 수정하면서 현재 계정에 귀속시킨다.
function lpSameOrLegacy(it, accountId, id) {
  if (it?.id !== id) return false;
  const owner = String(it?.accountId || "");
  return owner === String(accountId || "") || owner === "";
}

// 계정을 못 정한 작업은 보류했다가 계정 확인이 복구되면 반영한다.
// ⚠ enqueue 와 drain 이 각자 읽고 덮으면 drain 중 추가된 작업이 사라진다.
//   보류 큐 조작도 직렬화한다.
// 같은 작업인지 판단하는 키. 기록 id 나 예측 총액으로 구분한다.
function lpPendingKey(op, payload, accountId) {
  if (!op) return "";
  const acc = String(accountId || "");
  const id = String(payload?.entry?.id || payload?.id || "");
  if (id) return `${op}:${acc}:${id}`;
  if (payload?.predictionId) {
    return `${op}:${acc}:${payload.predictionId}:${payload.totalBetAmount ?? ""}`;
  }
  return "";
}

let lpPendingTail = Promise.resolve();

function lpWithPendingLock(task) {
  const result = lpPendingTail.then(task);
  lpPendingTail = result.catch(() => {});
  return result;
}

async function lpQueuePending(op, payload, accountHint) {
  return lpWithPendingLock(async () => {
    try {
      const cur = (await chrome.storage.local.get(LP_PENDING_WRITES_KEY))?.[
        LP_PENDING_WRITES_KEY
      ];
      const list = Array.isArray(cur) ? cur : [];
      // ⚠ 계정을 함께 남긴다. 없으면 나중에 로그인한 계정으로 반영된다.
      //   힌트도 없으면 그때 확인되는 계정을 쓸 수밖에 없다.
      const h = String(accountHint || "").toLowerCase();
      const acc = LP_ACCOUNT_RE.test(h) ? h : "";
      // ⚠ 호출부가 최대 세 번 재시도하므로 같은 작업이 여러 번 들어온다.
      //   200개 상한에 걸리면 진짜 오래된 기록이 밀려나므로 중복을 없앤다.
      const key = lpPendingKey(op, payload, acc);
      const next = key
        ? list.filter(
            (j) => lpPendingKey(j?.op, j?.payload, j?.accountId) !== key,
          )
        : list;
      next.push({ op, payload, at: Date.now(), accountId: acc });
      const list2 = next;
      // 무한히 쌓이지 않게 상한을 둔다(오래된 것부터 버린다).
      await chrome.storage.local.set({
        [LP_PENDING_WRITES_KEY]: list2.slice(-200),
      });
    } catch {}
  });
}

// 보류된 작업을 계정이 확인되면 반영한다.
// ⚠ 이게 없으면 보류가 곧 영구 유실이다. 계정 확인 실패가 잠깐이어도
//   그 사이 기록이 영영 안 들어간다.
async function lpDrainPending() {
  return lpWithPendingLock(async () => {
    try {
      const cur = (await chrome.storage.local.get(LP_PENDING_WRITES_KEY))?.[
        LP_PENDING_WRITES_KEY
      ];
      const list = Array.isArray(cur) ? cur : [];
      if (!list.length) return { ok: true, applied: 0, left: 0 };
      const rest = [];
      let done = 0;
      // 소유자를 아는데 아직 못 넣은 작업 수. 보정을 막을지 판단하는 기준이다.
      // ⚠ 소유자 미상 작업은 세지 않는다. 그건 영영 반영되지 않으므로 세면
      //   보정이 TTL(3일) 내내 멈춘다 — 오히려 보유량 비교로 기타 적립에
      //   잡히는 것이 그 금액의 유일한 복구 경로다.
      let blocking = 0;
      for (const job of list) {
        const run = LP_WRITE_OPS[job?.op];
        if (!run) continue; // 모르는 op 는 버린다
        // ⚠ 저장된 계정으로만 반영한다. 소유자를 모르는 작업을 '지금 로그인한
        //   계정'에 넣으면, 그 사이 계정을 바꿨을 때 A 의 기록이 B 에 들어간다.
        //   경과 시간은 소유자를 증명하지 못하므로 시간으로 허용하지 않는다.
        //   (모르면 미룬다 — 다만 영원히 쌓이지 않게 TTL 이 지나면 버린다.)
        const acc = LP_ACCOUNT_RE.test(String(job.accountId || ""))
          ? String(job.accountId)
          : "";
        if (!acc) {
          // 소유자 미상. 되살아날 방법이 없으므로 TTL 이 지나면 폐기한다.
          if (Date.now() - Number(job.at || 0) < LP_PENDING_TTL_MS) {
            rest.push(job); // blocking 에는 세지 않는다
          }
          continue;
        }
        try {
          // ⚠ 정산(MARK_PREDICTION_RESULT)은 대상 BET 줄이 아직 안 들어왔으면
          //   아무것도 못 고치고 끝난다. 그걸 완료로 처리하면 정산 결과가 영영
          //   반영되지 않는다 → 대상을 못 찾았으면 다시 보류한다.
          const ctx = { matched: true };
          // eslint-disable-next-line no-await-in-loop
          await lpEnqueueWrite(() =>
            lpMutateLog((l) => run(l, job.payload || {}, acc, ctx)),
          );
          if (
            ctx.matched === false &&
            Date.now() - Number(job.at || 0) < LP_PENDING_TTL_MS
          ) {
            rest.push(job); // 베팅 기록이 늦게 붙는 중 → 다음 기회에
            if (LP_PENDING_BLOCKING_OPS.has(job.op)) blocking += 1;
            continue;
          }
          done += 1;
        } catch {
          rest.push(job); // 실패한 건 다음 기회에 다시
          if (LP_PENDING_BLOCKING_OPS.has(job.op)) blocking += 1;
        }
      }
      await chrome.storage.local.set({ [LP_PENDING_WRITES_KEY]: rest });
      // ⚠ 남은 작업 수를 함께 돌려준다. 실제 적립이 보류된 채로 보유량을 비교하면
      //   그 금액이 '설명되지 않는 변동'이 되어 기타 적립으로 이중 계상된다.
      return { ok: true, applied: done, left: blocking };
    } catch (error) {
      return {
        ok: false,
        applied: 0,
        left: -1,
        reason: String(error?.message || error),
      };
    }
  });
}

// 내역 항목 정규화. 저장 형태를 한 곳에서만 정한다.
function lpNormalizeEntry(entry, accountId) {
  const amount = Number(entry?.amount) || 0;
  return {
    id: String(entry?.id || "").trim(),
    accountId: String(accountId || ""),
    at: Number(entry?.at) || Date.now(),
    channelId: String(entry?.channelId || ""),
    channelName: String(entry?.channelName || "").slice(0, 100),
    channelImageUrl: String(entry?.channelImageUrl || "").slice(0, 300),
    ...verifiedMarkFields(entry),
    amount,
    fiveMinAmount: Number(entry?.fiveMinAmount) || 0,
    boost: Number(entry?.boost) || 1,
    claimType: String(entry?.claimType || "WATCH_1_HOUR").toUpperCase(),
    ...(Number(entry?.watchCount) > 0
      ? { watchCount: Number(entry.watchCount) }
      : {}),
    // ⚠ 5분 묶음은 at(시작)과 실제 적립 시점이 최대 1시간 벌어진다. 보정이
    //   기준 시각과 대조할 때 at 을 쓰면 '기준 이후에 들어온 기록'을 못 세어
    //   같은 금액을 기타 적립으로 다시 잡는다.
    //   묶음이 끝난 시각을 함께 남겨 그쪽으로 판정한다.
    ...(Number(entry?.endAt) > 0 ? { endAt: Number(entry.endAt) } : {}),
    // 보유량 비교로 찾아낸 기록. 실제 획득 시각이 아니라 '감지 시각'이라
    // 화면에서 구분해 보여 준다.
    ...(entry?.autoDetected === true ? { autoDetected: true } : {}),
  };
}

// op 별 실제 적용. 전부 큐 안에서 실행된다.
const LP_WRITE_OPS = {
  APPEND_CLAIM(list, p, accountId) {
    const e = lpNormalizeEntry(p.entry, accountId);
    if (!e.id || e.amount === 0) return false;
    if (list.some((it) => lpSameEntry(it, accountId, e.id))) return false;
    list.unshift(e);
    return true;
  },

  // 5분 누적 묶음. 총액(run.amount)을 그대로 반영한다 → 같은 묶음을 다시
  // 저장해도 두 줄이 되지 않고, 초기화 실패로 금액이 더 붙은 경우에도 그
  // 최종 금액으로 맞춰진다(APPEND 였다면 중복으로 무시돼 차액이 사라졌다).
  UPSERT_WATCH_RUN(list, p, accountId) {
    const e = lpNormalizeEntry(p.entry, accountId);
    if (!e.id || e.amount === 0) return false;
    const i = list.findIndex((it) => lpSameEntry(it, accountId, e.id));
    if (i < 0) {
      list.unshift(e);
      return true;
    }
    // 금액·회차가 그대로면 바꿀 것이 없다(불필요한 저장·렌더를 막는다).
    if (
      Number(list[i].amount) === e.amount &&
      Number(list[i].watchCount || 0) === Number(e.watchCount || 0)
    ) {
      return false;
    }
    list[i] = { ...list[i], ...e };
    return true;
  },

  // 총액을 받아 맞춘다 → 재시도해도 두 번 차감되지 않는다.
  UPSERT_PREDICTION_BET(list, p, accountId) {
    const id = `PREDICTION_BET-${p.predictionId}`;
    const total = Number(p.totalBetAmount) || 0;
    if (!p.predictionId || !(total > 0)) return false;
    const hit = list.find((it) => lpSameEntry(it, accountId, id));
    if (!hit) {
      const e = lpNormalizeEntry(
        { ...p.meta, id, amount: -total, at: p.observedAt },
        accountId,
      );
      e.betHistory = [{ at: e.at, amount: total }];
      list.unshift(e);
      return true;
    }
    const prev = Math.abs(Number(hit.amount) || 0);
    if (total <= prev) return false; // 재시도·순서 역전 → 무시
    hit.amount = -total;
    hit.at = Number(p.observedAt) || hit.at;
    hit.betHistory = [
      ...(Array.isArray(hit.betHistory) ? hit.betHistory : []),
      { at: hit.at, amount: total - prev },
    ];
    return true;
  },

  // 예측 결과(적중·취소) 한 건. id 로 멱등.
  APPEND_PREDICTION_RESULT(list, p, accountId) {
    const e = lpNormalizeEntry(p.entry, accountId);
    if (!e.id || e.amount === 0) return false;
    if (list.some((it) => lpSameEntry(it, accountId, e.id))) return false;
    // 예측 상세는 정규화 대상이 아니라 그대로 옮긴다.
    for (const k of [
      "optionStats",
      "selectedOptionNo",
      "winningOptionNo",
      "predictionTitle",
    ]) {
      if (p.entry?.[k] != null) e[k] = p.entry[k];
    }
    list.unshift(e);
    return true;
  },

  // ⚠ '대상을 찾았는지'(matched)는 ctx 로 돌려준다. 전역에 담으면 동시 요청이
  //   서로의 값을 덮어써, 대상 없는 정산이 성공으로 보고될 수 있다.
  MARK_PREDICTION_RESULT(list, p, accountId, ctx) {
    const prefix = `PREDICTION_BET-${p.predictionId}`;
    // ⚠ 계정 도입 전에 남은 베팅도 정산해야 한다(그때 기록은 accountId 가 없다).
    const mine = (it) => {
      const owner = String(it?.accountId || "");
      if (owner !== String(accountId || "") && owner !== "") return false;
      return (
        it?.id === prefix ||
        /^-\d+$/.test(String(it?.id || "").slice(prefix.length))
      );
    };
    // ⚠ 예전 버전은 패배 시 LOST 를 '새로 추가'해, 같은 예측에 BET 과 LOST 가
    //   함께 남은 기록이 있다(합계가 두 배). 변환 전에 그 짝을 정리한다.
    if (p.claimType === "PREDICTION_LOST") {
      const hasLegacy = list.some(
        (it) => it?.claimType === "PREDICTION_LOST" && mine(it),
      );
      if (hasLegacy) {
        const before = list.length;
        for (let i = list.length - 1; i >= 0; i -= 1) {
          if (list[i]?.claimType === "PREDICTION_BET" && mine(list[i])) {
            list.splice(i, 1);
          }
        }
        return list.length !== before; // 결과 줄은 이미 있으므로 변환은 생략
      }
    }
    // ⚠ 대상 베팅이 하나도 없으면 정산이 반영되지 않은 것이다. changed 만
    //   돌려주면 호출부가 성공으로 보고 대기 목록에서 지워, 미정산 BET 만 남는다.
    let matched = false;
    let changed = false;
    for (const it of list) {
      if (!mine(it)) continue;
      matched = true;
      if (it.claimType !== p.claimType) {
        it.claimType = p.claimType;
        changed = true;
      }
      if (!it.optionStats || Number(p.meta?.winningOptionNo) > 0) {
        Object.assign(it, p.meta);
        changed = true;
      }
    }
    if (ctx) ctx.matched = matched;
    return changed;
  },

  UPSERT_MANUAL_ENTRY(list, p, accountId) {
    const e = lpNormalizeEntry(p.entry, accountId);
    if (!e.id || e.amount === 0) return false;
    const i = list.findIndex((it) => lpSameOrLegacy(it, accountId, e.id));
    if (i >= 0) list[i] = { ...list[i], ...e };
    else list.unshift(e);
    return true;
  },

  // 보유량 맞추기가 찾은 '설명되지 않는 변동' 여러 건. 자동 감지라 실패해도
  // 다음 비교에서 다시 잡히므로 조용히 보류한다.
  APPEND_AUTO_BATCH(list, p, accountId) {
    const rows = Array.isArray(p.entries) ? p.entries : [];
    let changed = false;
    for (const raw of rows) {
      const e = lpNormalizeEntry(raw, accountId);
      if (!e.id || e.amount === 0) continue;
      if (list.some((it) => lpSameEntry(it, accountId, e.id))) continue;
      list.unshift(e);
      changed = true;
    }
    return changed;
  },

  // 백업 불러오기: 목록을 통째로 교체한다.
  // ⚠ 큐 밖에서 storage 를 직접 덮으면 진행 중인 쓰기를 날린다 → 여기로 모은다.
  //   불러온 기록의 계정 정보는 보존한다(다른 계정 백업일 수 있다).
  //   accountId 가 없는 항목은 '계정 구분 전' 레거시로 남긴다.
  IMPORT_LOG(list, p) {
    const rows = Array.isArray(p.entries) ? p.entries : [];
    list.length = 0;
    for (const raw of rows) {
      const e = lpNormalizeEntry(raw, String(raw?.accountId || ""));
      if (!e.id || e.amount === 0) continue;
      for (const k of [
        "optionStats",
        "selectedOptionNo",
        "winningOptionNo",
        "predictionTitle",
        "betHistory",
      ]) {
        if (raw?.[k] != null) e[k] = raw[k];
      }
      list.push(e);
    }
    return true;
  },

  DELETE_MANUAL_ENTRY(list, p, accountId) {
    const i = list.findIndex((it) => lpSameOrLegacy(it, accountId, p.id));
    if (i < 0) return false; // 이미 없다 → no-op 성공
    list.splice(i, 1);
    return true;
  },

  // 설정·내역 페이지의 '기록 관리': 채널별 선택 삭제 또는 전체 삭제(계정 무관).
  // channelIds 의 "" 는 채널 없는 기록(기타 적립 등)이다.
  DELETE_CHANNELS(list, p) {
    const all = p?.all === true;
    const ids = new Set((Array.isArray(p?.channelIds) ? p.channelIds : []).map((id) => String(id || "")));
    if (!all && !ids.size) return false;
    const before = list.length;
    for (let i = list.length - 1; i >= 0; i -= 1) {
      if (all || ids.has(String(list[i]?.channelId || ""))) list.splice(i, 1);
    }
    return list.length !== before;
  },
};

// 새 기록을 남기는 작업. 내역 기록이 꺼져 있으면 아무것도 바꾸지 않는다('변경 없음'이라
// 호출부는 완료로 처리하고 재시도·보류하지 않는다). 직접 추가·삭제·불러오기는 막지 않는다.
const LP_RECORD_OPS = [
  "APPEND_CLAIM",
  "UPSERT_WATCH_RUN",
  "UPSERT_PREDICTION_BET",
  "APPEND_PREDICTION_RESULT",
  "MARK_PREDICTION_RESULT",
  "APPEND_AUTO_BATCH",
];
for (const op of LP_RECORD_OPS) {
  const run = LP_WRITE_OPS[op];
  LP_WRITE_OPS[op] = (...args) => (lpLogEnabled ? run(...args) : false);
}

async function lpAppendLog(entry) {
  if (!(await lpLogRecordingOn())) return;
  const id = String(entry?.id || "").trim();
  const amount = Number(entry?.amount) || 0;
  if (!id || !Number.isFinite(amount) || amount === 0) return;
  try {
    const data = await chrome.storage.local.get([LP_LOG_KEY, LP_LOG_DAYS_KEY]);
    const days = lpNormalizeLogDays(data?.[LP_LOG_DAYS_KEY]);
    const cutoff = days ? Date.now() - days * 24 * 60 * 60 * 1000 : 0;
    const list = Array.isArray(data?.[LP_LOG_KEY]) ? data[LP_LOG_KEY] : [];
    // 같은 id 가 이미 있으면 중복 기록하지 않는다(재시도·다중 탭 대비).
    if (list.some((it) => it?.id === id)) return;
    const next = [
      {
        id,
        at: Number(entry?.at) || Date.now(),
        channelId: String(entry?.channelId || ""),
        channelName: String(entry?.channelName || "").slice(0, 100),
        channelImageUrl: String(entry?.channelImageUrl || "").slice(0, 300),
        ...verifiedMarkFields(entry),
        amount,
        fiveMinAmount: Number(entry?.fiveMinAmount) || 0,
        boost: Number(entry?.boost) || 1,
        claimType: String(entry?.claimType || "WATCH_1_HOUR").toUpperCase(),
        // 5분 묶음의 회차 수(있을 때만).
        ...(Number(entry?.watchCount) > 0
          ? { watchCount: Number(entry.watchCount) }
          : {}),
      },
      ...list.filter((it) => (Number(it?.at) || 0) >= cutoff),
    ];
    await chrome.storage.local.set({ [LP_LOG_KEY]: next });
  } catch {}
}

// ── 연속 5분 보상 묶기 ──────────────────────────────────────────────────────
// 1시간을 채우면 WATCH_1_HOUR 한 건(+fiveMinAmount 12회분)으로 기록되지만, 중간에
// 채널을 옮기거나 시청을 멈추면 그때까지 받은 5분 보상이 어디에도 안 남아 '기타
// 적립'으로 샜다. 그렇다고 5분마다 한 건씩 남기면 기록이 12배가 된다.
//
// 그래서 (prev, curr, cnt) 로 '같은 채널에서 연속으로 받은 횟수'만 세어 두고,
// 흐름이 끊길 때 한 건으로 묶어 기록한다.
//   (null,null,0) → (null,A,1) → (A,A,2) → (A,B,1) 이 순간 A×2 를 기록
//
// ⚠ local 에 둔다. session 은 브라우저 세션이 끝나면 비고, 그보다 먼저 서비스
//   워커가 잠들었다 깨는 사이에도 유실될 수 있다. session에 두면 워커 재시작마다
//   run이 초기화되어 보상이 낱개로 기록될 수 있다.
//   watch state 는 매 폴링마다 다시 쓰여서 티가 안 났지만, run 은 누적값이라
//   한 번만 사라져도 묶임이 깨진다.
const LP_RUN_KEY = "cheeseLogPowerFiveMinRun";

// ⚠ run 은 읽기 → (네트워크·저장) → 초기화 사이가 길어 그 틈에 새 적립이
//   더해지면 먼저 시작한 flush 가 그것까지 지운다. 조작 전체를 직렬화한다.
let lpRunTail = Promise.resolve();

function lpWithRunLock(task) {
  const result = lpRunTail.then(task);
  lpRunTail = result.catch(() => {});
  return result;
}

// 묶음 id 의 꼬리표. 같은 ms 에 새 묶음이 연달아 생겨도 id 가 겹치지 않게 한다.
let lpRunSeqN = 0;
function lpRunSeq() {
  lpRunSeqN = (lpRunSeqN + 1) % 100000;
  return lpRunSeqN;
}

async function lpGetRun() {
  try {
    const v = (await chrome.storage.local.get(LP_RUN_KEY))?.[LP_RUN_KEY];
    if (v && typeof v === "object") return v;
  } catch {}
  return {
    prev: null,
    curr: null,
    cnt: 0,
    amount: 0,
    at: 0,
    lastTickAt: 0,
    accountId: null,
  };
}

// ⚠ 저장 실패를 삼키면 호출부가 '누적됨'으로 보고 넘어가 그 회차가 사라진다.
//   성공 여부를 돌려준다.
async function lpSetRun(run) {
  try {
    await chrome.storage.local.set({ [LP_RUN_KEY]: run });
    return true;
  } catch {
    return false;
  }
}

// 쌓인 연속분을 WATCH_5_MIN 한 건으로 남긴다. 남길 게 없으면 아무것도 안 한다.
// onlyChannelId: 그 채널의 묶음일 때만 확정한다.
// 이전 채널의 알람이 새 채널의 묶음을 확정하지 않도록 채널을 확인한다.
async function lpFlushRun(onlyChannelId) {
  return lpWithRunLock(() => lpFlushRunLocked(onlyChannelId));
}

// 반환: 이 묶음이 '해소'됐는지(로그에 확정되고 run 이 비었거나, 애초에 비어 있음).
// ⚠ false 면 아직 기록되지 않은 금액이 run 에 남아 있다는 뜻이다. 호출부는 그
//   상태에서 새 묶음을 시작하면 안 된다(덮어쓰면 그 금액이 통째로 사라진다).
async function lpFlushRunLocked(onlyChannelId) {
  const run = await lpGetRun();
  // ⚠ 다른 채널의 묶음이면 이 채널 기준으로는 확정할 것이 없다 = 해소됨(true).
  //   false 로 돌리면 방송 종료 정리가 영영 막혀 알람이 무한히 남는다.
  //   (그 묶음은 자기 채널의 flush 가 따로 확정한다.)
  if (onlyChannelId && run?.curr && run.curr !== onlyChannelId) return true;
  // ⚠ 이미 로그에 확정됐고 초기화만 실패한 묶음이다. 다시 기록하면 같은 id 라
  //   무시되므로, 초기화만 다시 시도한다(성공하면 정상 상태로 돌아온다).
  if (run?.flushedId) {
    // 이미 로그에 있다 → 초기화만 성공하면 해소된다. 실패해도 금액은 안전하다.
    await lpSetRun({
      prev: run.curr || null,
      curr: null,
      cnt: 0,
      amount: 0,
      at: 0,
      lastTickAt: 0,
      accountId: run.accountId ?? null,
    });
    return true;
  }
  if (!run?.curr || !(run.cnt > 0) || !(run.amount > 0)) {
    if (run?.curr || run?.cnt) {
      // 기록할 금액이 없는 잔여 상태 → 비우기만 하면 해소다.
      return lpSetRun({
        prev: run?.curr || null,
        curr: null,
        cnt: 0,
        amount: 0,
        at: 0,
        lastTickAt: 0,
        accountId: run?.accountId ?? null,
      });
    }
    return true; // 비어 있음
  }
  const channelId = run.curr;
  const meta = await lpFetchChannelMeta(channelId);
  // 부스팅 배수 = 실제 단가 / 기본 단가(10). 통계에서 '1티어 구독 ×1.2' 로 쓴다.
  const unit = run.amount / run.cnt;
  // ⚠ 누적을 시작한 계정으로 기록해야 한다. lpAccountFor 는 '현재' 계정을
  //   우선하므로, A 계정 run 을 B 로 로그인한 뒤 flush 하면 B 것이 된다.
  //   run 에 담긴 계정이 있으면 그것을 그대로 쓴다.
  const owner = String(run.accountId || "");
  const accountId = LP_ACCOUNT_RE.test(owner)
    ? owner
    : (await lpAccountFor()).accountId;
  const entry = {
    // 같은 묶음을 두 번 저장하지 않도록 묶음 고유 id 로 고정한다(멱등).
    // ⚠ runId 가 없는 건 이 변경 이전에 시작된 묶음이다 → 예전 형식을 유지해야
    //   이미 저장된 기록과 중복되지 않는다.
    id: run.runId
      ? `WATCH5RUN-${run.runId}`
      : `WATCH5RUN-${channelId}-${run.at}`,
    at: run.at || Date.now(),
    channelId,
    channelName: meta?.channelName || "",
    channelImageUrl: meta?.channelImageUrl || "",
    ...verifiedMarkFields(meta),
    amount: run.amount,
    fiveMinAmount: 0,
    boost: Number((unit / 10).toFixed(2)) || 1,
    claimType: "WATCH_5_MIN",
    // 몇 회분이 묶였는지. 12회면 1시간을 채운 것, 그보다 적으면 중간에 끊긴 것.
    watchCount: run.cnt,
    // 묶음이 확정된 시각(마지막 적립 시점에 해당). 보정의 기준 비교에 쓴다.
    endAt: Date.now(),
  };
  if (!accountId) {
    // ⚠ 보류 큐에 넣으면서 run 도 남기면 나중에 둘 다 반영돼 이중 계상된다.
    //   run 은 그대로 두고 보류는 하지 않는다 — 계정이 확인되면 그때 flush 된다.
    return false; // 미해소: 금액이 아직 run 에만 있다
  }
  // ⚠ 저장이 끝난 뒤에 run 을 비운다. 먼저 비우면 저장 실패 시 묶음이 사라진다.
  //   UPSERT_WATCH_RUN 은 총액을 그대로 맞추므로(멱등) 재시도해도 두 줄이 되지
  //   않고, 초기화 실패로 금액이 더 붙은 경우에도 최종 금액으로 정정된다.
  try {
    await lpEnqueueWrite(() =>
      lpMutateLog((list) =>
        LP_WRITE_OPS.UPSERT_WATCH_RUN(list, { entry }, accountId),
      ),
    );
  } catch {
    return false; // 로그 저장 실패 → run 을 그대로 두고 다음 기회에 다시 flush
  }
  // 여기까지 왔으면 로그에는 이 묶음의 최종 금액이 들어 있다(새로 넣었든,
  // 이미 있던 줄을 맞췄든). 이제 run 을 비운다.
  const cleared = await lpSetRun({
    prev: channelId,
    curr: null,
    cnt: 0,
    amount: 0,
    at: 0,
    lastTickAt: 0,
    accountId,
  });
  if (cleared) return true;
  // ⚠ 초기화 저장이 실패했다. run 에는 아직 확정된 묶음이 남아 있어, 다음 5분
  //   보상이 이 묶음에 합쳐지면 회차·금액이 뒤섞인다. '확정됨' 표식을 남겨
  //   다음 누적이 이 묶음에 붙지 않고 새 run 으로 시작하게 한다.
  await lpSetRun({ ...run, flushedId: entry.id, flushedAt: Date.now() });
  // 로그에는 확정됐다 → 금액은 안전하다. 표식이 남았으면 다음 누적이 새 묶음으로
  // 시작하므로 해소로 본다(표식 저장까지 실패해도 upsert 가 총액을 맞춘다).
  return true;
}

// 5분 보상 1회 감지. 같은 채널이면 누적, 채널이 바뀌면 이전 채널을 먼저 확정한다.
async function lpNoteFiveMin(channelId, amount, accountHint, seen, count = 1) {
  return lpWithRunLock(() =>
    lpNoteFiveMinLocked(channelId, amount, accountHint, seen, count),
  );
}

// 적립 중 표시는 6분 뒤 꺼도 되지만, 내역까지 그때 확정하면 1시간 경계에서
// 늦게 반영된 마지막 5분 보상이 다음 묶음으로 갈라진다. 마지막 적립 이후의
// 실제 유휴 시간으로 판단하며, 확인과 확정을 같은 run 락에서 처리한다.
async function lpFlushIdleRun(channelId, now = Date.now()) {
  return lpWithRunLock(async () => {
    const run = await lpGetRun();
    if (run?.curr !== channelId || run?.flushedId) return true;
    if (!(Number(run?.cnt) > 0) || !(Number(run?.amount) > 0)) return true;
    // lastTickAt 도입 전에 시작된 묶음은 at을 폴백으로 사용한다.
    const lastTickAt = Number(run?.lastTickAt || run?.at || 0);
    if (!lastTickAt || now - lastTickAt < LP_WATCH_RUN_IDLE_MS) return true;
    return lpFlushRunLocked(channelId);
  });
}

// 시청 상태 저장이 확인됐다 → 임시 기준(seen)을 더 쓰지 않는다.
// 채널만 비교하면 먼저 시작한 주기가 뒤 주기의 최신 seen까지 승인할 수 있으므로,
// lpNoteFiveMin이 돌려준 묶음 id와 관측값이 모두 같을 때만 해제한다.
async function lpConfirmRunSeen(channelId, token) {
  if (!token) return false;
  return lpWithRunLock(async () => {
    const run = await lpGetRun();
    if (
      run.curr !== channelId ||
      run.seenPending !== true ||
      String(run.runId || "") !== String(token.runId || "") ||
      Number(run.seen) !== Number(token.seen)
    ) {
      return false;
    }
    return lpSetRun({ ...run, seenPending: false });
  });
}

// 반환: 저장한 묶음의 승인 토큰. 실패하면 null/false이며 호출부가 lastAmount를
// 올리면 안 된다.
async function lpNoteFiveMinLocked(
  channelId,
  amount,
  accountHint,
  seen,
  count = 1,
) {
  const run = await lpGetRun();
  // ⚠ 같은 보유량을 두 번 반영하지 않는다. 누적은 성공했는데 시청 상태 저장이
  //   실패하면 lastAmount 가 그대로라 다음 주기에 같은 delta 가 다시 들어온다.
  //   '어디까지 반영했는지'를 run 에 남겨 두면 그 재진입을 걸러낸다.
  if (
    Number.isFinite(seen) &&
    run.curr === channelId &&
    Number(run.seen) === seen &&
    run.seenPending === true
  ) {
    return {
      runId: String(run.runId || ""),
      seen,
      watchCount: Number(run.cnt || 0),
    };
  }
  // ⚠ 락 안이므로 lpFlushRun(락 획득)을 부르면 교착된다 → Locked 판을 부른다.
  // ⚠ 선행 flush 가 실패하면(계정 미확인·로그 저장 실패) 이전 묶음이 기록되지
  //   않은 채 run 에 남는다. 그 위에 새 묶음을 쓰면 그 금액이 통째로 사라진다
  //   → 해소되지 않았으면 이번 회차를 포기하고 다음 주기에 다시 시도한다.
  //   (호출부가 lastAmount 를 올리지 않으므로 차액은 그대로 보존된다.)
  if (run.curr && run.curr !== channelId) {
    if (!(await lpFlushRunLocked())) return false;
  }
  // ⚠ 계정이 바뀌면 이전 계정 묶음을 먼저 확정한다. 안 그러면 A 계정 분량이
  //   B 계정 기록으로 넘어간다.
  const { accountId } = await lpAccountFor(accountHint);
  const mid = await lpGetRun();
  if (mid.curr && accountId && mid.accountId && mid.accountId !== accountId) {
    if (!(await lpFlushRunLocked())) return false;
  }
  const cur = await lpGetRun();
  // ⚠ flushedId 가 있으면 이 묶음은 이미 로그에 확정됐고 초기화만 실패한 상태다.
  //   여기에 더하면 같은 id 로 다시 기록하려다 무시돼 금액이 사라진다.
  //   확정된 묶음은 이어받지 않고 새 묶음으로 시작한다.
  const same = cur.curr === channelId && !cur.flushedId;
  const at = same && cur.at ? cur.at : Date.now();
  const tickCount = Math.max(1, Math.floor(Number(count) || 1));
  const nextRun = {
    prev: cur.prev ?? null,
    curr: channelId,
    cnt: (same ? cur.cnt : 0) + tickCount,
    amount: (same ? cur.amount : 0) + amount,
    at,
    lastTickAt: Date.now(),
    // ⚠ 묶음 고유 id. 예전에는 flush 때 at 으로 만들었는데, 초기화가 실패해
    //   같은 at 이 재사용되면 id 가 겹쳐 뒤 금액이 통째로 무시됐다. 누적을
    //   시작할 때 한 번 정하고, 새 묶음이면 반드시 새 값을 쓴다.
    runId: same && cur.runId ? cur.runId : `${channelId}-${at}-${lpRunSeq()}`,
    // 이 묶음에 마지막으로 반영한 보유량(중복 반영 차단용).
    // seenPending: 시청 상태(lastAmount) 저장이 아직 확인되지 않았다는 표시.
    // 저장이 확인되면 lpConfirmRunSeen 이 꺼서, 이후에는 lastAmount 를 기준으로
    // 쓴다(잔액이 정상적으로 줄어도 판정이 막히지 않게).
    ...(Number.isFinite(seen) ? { seen, seenPending: true } : {}),
    // 누적 시작 시점의 계정. flush 때 이 값으로 기록한다.
    accountId: same && cur.accountId ? cur.accountId : accountId || null,
  };
  if (!(await lpSetRun(nextRun))) return null;
  return {
    runId: String(nextRun.runId || ""),
    seen: Number(nextRun.seen),
    watchCount: Number(nextRun.cnt || 0),
  };
}

// ── 예측 대기 목록: 단일 작성자 ──────────────────────────────────────────
// ⚠ 탭마다 전체 목록을 읽고 덮어써서, 두 탭이 동시에 베팅·정산하면 한쪽 항목이
//   유실되거나 되살아난다. 여기로 모아 직렬화한다.
const LP_AWAITING_KEY = "cheeseLogPowerPredictionAwaiting";
let lpAwaitingTail = Promise.resolve();

function lpWithAwaitingLock(task) {
  const result = lpAwaitingTail.then(task);
  lpAwaitingTail = result.catch(() => {});
  return result;
}

// ⚠ '바뀐 게 없음'과 '저장 실패'를 모두 false 로 돌려주면 호출부가 구분하지
//   못해 실패를 성공으로 응답한다(정산 추적 항목 유실). 둘을 나눠 돌려준다.
async function lpMutateAwaiting(apply) {
  return lpWithAwaitingLock(async () => {
    try {
      const cur = (await chrome.storage.local.get(LP_AWAITING_KEY))?.[
        LP_AWAITING_KEY
      ];
      const list = Array.isArray(cur) ? [...cur] : [];
      const changed = apply(list);
      if (!changed) return { ok: true, changed: false };
      await chrome.storage.local.set({ [LP_AWAITING_KEY]: list });
      // 자동 보정은 대기 목록도 판정 근거로 읽는다. 보유량을 읽는 사이 목록이
      // 바뀌었다면 같은 세대로 감지해 이번 비교를 다시 하게 한다.
      lpLogGeneration += 1;
      return { ok: true, changed: true };
    } catch (error) {
      return {
        ok: false,
        changed: false,
        reason: String(error?.message || error),
      };
    }
  });
}

// 대기 항목을 넣거나 고친다(계정 + predictionId 로 찾는다).
function lpUpsertAwaiting(list, p, accountId) {
  const i = list.findIndex((x) => {
    if (x?.predictionId !== p.predictionId) return false;
    const owner = String(x?.accountId || "");
    return owner === accountId || owner === "";
  });
  if (i >= 0) list[i] = { ...list[i], ...p, accountId };
  else list.push({ ...p, accountId });
  return true;
}

// 정산이 끝난 항목을 뺀다.
function lpRemoveAwaiting(list, predictionId, accountId) {
  const i = list.findIndex((x) => {
    if (x?.predictionId !== predictionId) return false;
    const owner = String(x?.accountId || "");
    return owner === accountId || owner === "";
  });
  if (i < 0) return false;
  list.splice(i, 1);
  return true;
}

// ── 보유량 맞추기(자동 조정) ────────────────────────────────────────────────
// ⚠ 통계 페이지에도 같은 로직이 있었다. 두 곳에 두면 이번 세션에만 네 번 고친
//   규칙(atMap, pendingRun, 유예, 계정 경계)이 갈라진다 → background 만 소유한다.
const LP_SNAP_KEY = "cheeseLogPowerBalanceSnapshotsV2";
const LP_SNAP_NOISE = 5;
const LP_SNAP_SETTLE_MS = 10 * 60 * 1000;
const LP_HOUR_AWAY_LIMIT_MS = 60 * 60 * 1000;
const LP_BALANCES_URL =
  "https://api.chzzk.naver.com/service/v1/log-power/balances";

async function lpFetchBalances() {
  try {
    const res = await fetch(LP_BALANCES_URL, { credentials: "include" });
    if (!res.ok) return null;
    const rows = (await res.json())?.content?.data;
    return Array.isArray(rows) ? rows : null;
  } catch {
    return null;
  }
}

async function lpLoadSnapshot(accountId) {
  try {
    const all = (await chrome.storage.local.get(LP_SNAP_KEY))?.[LP_SNAP_KEY];
    const v = all && typeof all === "object" ? all[accountId] : null;
    return v && typeof v === "object" ? v : null;
  } catch {
    return null;
  }
}

async function lpSaveSnapshot(accountId, snap) {
  try {
    const all = (await chrome.storage.local.get(LP_SNAP_KEY))?.[LP_SNAP_KEY];
    const next = all && typeof all === "object" ? { ...all } : {};
    next[accountId] = snap;
    await chrome.storage.local.set({ [LP_SNAP_KEY]: next });
    return true;
  } catch {
    return false;
  }
}

// 지금 적립 중이라 '곧 우리가 기록할' 채널. 기준을 찍거나 차액을 잡으면 안 된다.
async function lpActiveChannelIds(balances, log, accountId) {
  const now = Date.now();
  const ids = new Set();
  try {
    const sess = await chrome.storage.session.get(null);
    for (const [k, v] of Object.entries(sess || {})) {
      if (!k.startsWith(LP_WATCH_STATE_PREFIX)) continue;
      // ⚠ activeUntil 이 지나도 알람은 살아 있어 그 채널의 보상이 계속 들어올 수
      //   있다. 그런데 PC 가 다른 채널을 보고 있으면 delta 판정이 늦어, 그 사이
      //   보유량만 오른 상태를 설명되지 않은 변동으로 잡을 수 있다.
      //   추적 state 가 남아 있는 채널은 계정이 같으면 전부 제외한다.
      if (accountId && v?.accountId && v.accountId !== accountId) continue;
      ids.add(k.slice(LP_WATCH_STATE_PREFIX.length));
    }
  } catch {}
  try {
    const keys = (balances || [])
      .map((b) => `${LP_HOUR_TIMER_PREFIX}${String(b?.channelId || "")}`)
      .filter((k) => k.length > LP_HOUR_TIMER_PREFIX.length);
    const loc = keys.length ? await chrome.storage.local.get(keys) : {};
    for (const [k, v] of Object.entries(loc || {})) {
      const raw = v && typeof v === "object" ? v : { endsAt: Number(v) };
      const endsAt = Number(raw.endsAt) || 0;
      const leftAt = Number(raw.leftAt) || 0;
      if (leftAt > 0) {
        // 자리를 비운 지 오래면 복원 때 종료된다 → 더 이상 제외하지 않는다.
        if (now - leftAt > LP_HOUR_AWAY_LIMIT_MS) continue;
        if (endsAt - leftAt <= 0) continue;
      } else if (endsAt + LP_SNAP_SETTLE_MS <= now) {
        continue;
      }
      // 다른 계정 타이머 때문에 이 계정의 감지가 막히면 안 된다.
      if (accountId && raw.accountId && raw.accountId !== accountId) continue;
      ids.add(k.slice(LP_HOUR_TIMER_PREFIX.length));
    }
  } catch {}
  // 방금 시청 보상을 받은 채널은 키가 지워졌어도 잠깐 유예한다.
  for (const e of log) {
    const t = String(e?.claimType || "");
    if (!e?.channelId || !(!t || t.startsWith("WATCH_"))) continue;
    // ⚠ 묶음(WATCH_5_MIN)의 at 은 '시작' 시각이라 한 시간 전일 수 있다.
    //   끝난 시각으로 유예를 재야 방금 확정된 묶음이 제외 대상에 들어간다.
    const eAt = Number(e.endAt) || Number(e.at);
    if (eAt + LP_SNAP_SETTLE_MS > now) ids.add(e.channelId);
  }
  ids.delete("");
  return ids;
}

// 스냅샷과 현재 보유량을 비교해 설명되지 않는 변동을 기록한다.
// 반환: { ok, applied, reason }
// ⚠ 동시에 두 번 돌면 같은 차액을 두 번 기록한다(탭 진입 + 수동 버튼 + 알람).
let lpReconcileInFlight = null;

function lpReconcileOnce() {
  if (lpReconcileInFlight) return lpReconcileInFlight;
  lpReconcileInFlight = lpReconcile().finally(() => {
    lpReconcileInFlight = null;
  });
  return lpReconcileInFlight;
}

async function lpReconcile() {
  // ⚠ 캐시된 계정으로 비교하면 전환 직후 이전 계정 기준과 대조해 큰 허위 기록이
  //   생긴다. 보정 전에는 항상 새로 확인한다.
  // 수동 보정은 캐시와 실패 기록을 건너뛰고 새로 확인한다.
  // 내역 기록이 꺼져 있으면 비교하지 않는다(기준도 옮기지 않는다 — 다시 켤 때 새로 잡는다).
  if (!(await lpLogRecordingOn())) return { ok: false, reason: "recording-off" };
  lpInvalidateAccount();
  const accountId = await lpFetchAccountId();
  // 계정을 모르면 비교하지 않는다 — 남의 계정 기준과 대조하면 허위 기록이 된다.
  if (!accountId) return { ok: false, reason: "account-unknown" };

  // ⚠ 보류분을 먼저 내역에 넣는다. 안 그러면 그 적립이 '설명되지 않는 변동'으로
  //   기타 적립에 기록되고, 나중에 보류가 풀리면서 같은 금액이 한 번 더 들어온다.
  //   (예약 실행 경로에만 있던 처리 → 수동·페이지 진입도 같은 함수를 쓰므로
  //    여기로 옮겨 모든 진입점이 동일하게 동작하게 한다.)
  const drained = await lpDrainPending();
  // ⚠ 보류가 남아 있으면 비교하지 않는다. 그 기록은 보유량엔 이미 반영돼 있고
  //   내역엔 없으므로, 지금 비교하면 기타 적립으로 한 번 더 기록된다(이중 계상).
  if (!drained?.ok) return { ok: false, reason: "pending-failed" };
  if (drained.left > 0) return { ok: false, reason: "pending-left" };

  // ⚠ 보유량은 이 시점의 서버 상태다. 이 뒤로 로그가 바뀌면 둘의 기준 시각이
  //   어긋난다 — 큐 안에서 세대를 대조해 걸러낸다.
  const gen0 = lpLogGeneration;
  const balances = await lpFetchBalances();
  if (!balances) return { ok: false, reason: "balances-failed" };

  const snap = await lpLoadSnapshot(accountId);
  // 제외 판정은 로그와 무관한 상태(추적·타이머)만 본다 → 큐 밖에서 준비한다.
  const skip = await lpActiveChannelIds(balances, [], accountId);
  const run = await lpGetRun();
  // ⚠ 누적 중인 run 이 있는 채널은 기준을 갱신하면 안 된다. 차액 계산에서 빼도
  //   기준에는 run 이 포함된 보유량이 저장돼, 나중에 flush 로 내역에 들어오면
  //   같은 금액이 한 번 더 빠진다.
  // 다른 계정의 run 때문에 이 계정 감지가 막히면 안 된다.
  // ⚠ flushedId 가 있는 묶음은 이미 내역에 들어가 있다(초기화만 실패한 상태).
  //   그 채널까지 제외하면 실제 다른 기기 적립을 계속 못 잡는다 — 제외는
  //   '아직 기록되지 않은 금액'을 보호하기 위한 것이다.
  if (
    run?.curr &&
    Number(run.amount) > 0 &&
    !run.flushedId &&
    (!run.accountId || run.accountId === accountId)
  ) {
    skip.add(String(run.curr));
  }
  // ⚠ 예측 베팅은 보유량이 먼저 줄고 기록이 몇십 초 뒤에 붙는다. 그 틈에 비교하면
  //   베팅이 '기타 사용'으로 잡히고, 뒤이어 진짜 기록이 들어와 되돌리는 보정까지
  //   잘못된 차감과 되돌림 기록이 연이어 생긴다.
  //   정산 대기 중인 예측이 있는 채널은 건드리지 않는다.
  try {
    const aw = (
      await chrome.storage.local.get("cheeseLogPowerPredictionAwaiting")
    )?.cheeseLogPowerPredictionAwaiting;
    for (const p of Array.isArray(aw) ? aw : []) {
      // 현재 계정(또는 계정 도입 전) 대기 건만 제외 대상이다.
      const owner = String(p?.accountId || "");
      if (owner && owner !== accountId) continue;
      if (p?.channelId) skip.add(String(p.channelId));
    }
  } catch {}
  const now = Date.now();

  // 기준이 없으면(첫 실행·계정 추가) 기록 없이 기준만 남긴다.
  // ⚠ 기준을 만드는 동안 들어온 기록은 보유량에 이미 포함돼 기준으로 굳는다.
  //   큐 안에서 확인해 그런 경우 다음 주기로 미룬다.
  if (!snap?.map) {
    // ⚠ '세대 변경'과 '저장 실패'를 한 값으로 합치면 저장소 오류가 5분 재시도로
    //   분류돼 백오프가 안 걸리고 진단도 틀린다. 이유를 따로 돌려준다.
    let why = "";
    await lpEnqueueWrite(async () => {
      if (lpLogMoved(gen0)) {
        why = "log-changed";
        return false;
      }
      const ok = await lpWriteSnapshot(accountId, balances, skip, null, now);
      if (!ok) why = "snapshot-failed";
      return ok;
    });
    if (why) return { ok: false, reason: why };
    return { ok: true, applied: 0, reason: "baseline-created" };
  }

  // ⚠ 로그 읽기·차액 계산·기록을 한 큐 작업 안에서 한다. 밖에서 계산하면
  //   그 사이 들어온 실제 적립을 못 보고 같은 변동을 한 번 더 기록한다.
  let count = 0;
  let stale = false;
  let saved = false;
  let failed = "";
  // 기준 저장에서 제외할 채널(큐 안에서 계산한 유예 채널까지 합친다).
  const skipForSnapshot = new Set(skip);
  await lpEnqueueWrite(async () => {
    // 보유량을 읽은 뒤 로그가 바뀌었다 → 그 기록이 보유량에도 이미 반영돼 있어
    // 지금 빼면 이중 계산이 된다. 이번은 포기하고 다음 주기에 새로 읽는다.
    if (lpLogMoved(gen0)) {
      stale = true;
      return false;
    }
    const wrote = await lpMutateLog((list) => {
      // 차액 계산에는 현재 계정 기록만 센다(레거시를 섞으면 남의 기록을 차감).
      const mine = list.filter((e) => String(e?.accountId || "") === accountId);
      // 방금 시청 보상을 받은 채널은 키가 지워졌어도 잠깐 유예한다.
      const hot = new Set(skip);
      for (const e of mine) {
        const t = String(e?.claimType || "");
        if (!e?.channelId || !(!t || t.startsWith("WATCH_"))) continue;
        // 묶음은 끝난 시각 기준으로 유예를 준다(시작 시각은 한참 전일 수 있다).
        const eAt = Number(e.endAt) || Number(e.at);
        if (eAt + LP_SNAP_SETTLE_MS > now) hot.add(e.channelId);
      }
      const rows = [];
      for (const b of balances) {
        const id = String(b?.channelId || "");
        if (!id || hot.has(id) || !(id in snap.map)) continue;
        const since = Number(snap.atMap?.[id]) || Number(snap.at) || 0;
        let recorded = 0;
        for (const e of mine) {
          if (e.channelId !== id) continue;
          // ⚠ 묶음(WATCH_5_MIN)은 at 이 '시작' 시각이라 기준보다 이전일 수 있다.
          //   실제로는 기준 이후에 적립·기록된 금액이므로 endAt 으로 판정한다.
          const eAt = Number(e.endAt) || Number(e.at);
          if (eAt <= since) continue;
          recorded += (Number(e.amount) || 0) + (Number(e.fiveMinAmount) || 0);
        }
        const other =
          (Number(b.amount) || 0) - Number(snap.map[id] || 0) - recorded;
        if (Math.abs(other) <= LP_SNAP_NOISE) continue;
        rows.push({
          id: `OTHER-${id}-${now}`,
          at: now,
          channelId: id,
          channelName: b.channelName || "채널",
          channelImageUrl: b.channelImageUrl || "",
          ...verifiedMarkFields(b),
          amount: other,
          fiveMinAmount: 0,
          boost: 1,
          claimType: other < 0 ? "OTHER_LOSS" : "OTHER_GAIN",
          autoDetected: true, // 화면에서 '자동 감지'로 구분한다
        });
      }
      count = rows.length;
      // ⚠ 유예 중인 채널은 기준도 갱신하지 않는다. 갱신하면 묶음 도중의 보유량이
      //   기준으로 굳어, 나중에 그 묶음이 확정될 때 이미 기준에 포함된 몫이
      //   중복으로 계산된다.
      for (const id of hot) skipForSnapshot.add(id);
      if (!rows.length) return false;
      return LP_WRITE_OPS.APPEND_AUTO_BATCH(list, { entries: rows }, accountId);
    });
    // ⚠ 기준 저장까지 같은 큐 작업 안에서 끝낸다. 큐를 나온 뒤 저장하면 그 틈에
    //   들어온 기록이 기준에 흡수돼 다음 보정에서 영영 안 잡힌다(누락).
    if (count && !wrote) {
      failed = "write-failed"; // 기록 실패 → 기준을 옮기지 않는다
      return wrote;
    }
    saved = await lpWriteSnapshot(
      accountId,
      balances,
      skipForSnapshot,
      snap,
      now,
    );
    if (!saved) failed = "snapshot-failed";
    return wrote;
  });
  // 보유량이 낡았다 → 기준도 옮기지 않는다(옮기면 그 변동을 영영 놓친다).
  if (stale) return { ok: false, reason: "log-changed" };
  if (failed) return { ok: false, reason: failed, applied: count };
  return { ok: true, applied: count };
}

// 기준 저장. 적립 중인 채널은 이전 기준을 물려받는다(진행 중 보상이 섞이지 않게).
async function lpWriteSnapshot(accountId, balances, skip, prevSnap, now) {
  const prev = prevSnap?.map || {};
  const prevAt = prevSnap?.atMap || {};
  const map = {};
  const atMap = {};
  for (const b of balances) {
    const id = String(b?.channelId || "");
    if (!id) continue;
    if (skip.has(id)) {
      if (id in prev) {
        map[id] = Number(prev[id]) || 0;
        atMap[id] = Number(prevAt[id]) || Number(prevSnap?.at) || now;
      } else {
        map[id] = Number(b.amount) || 0;
        atMap[id] = now;
      }
      continue;
    }
    map[id] = Number(b.amount) || 0;
    atMap[id] = now;
  }
  return lpSaveSnapshot(accountId, { at: now, map, atMap });
}

const LP_HOUR_TIMER_PREFIX = "cheeseLogPowerHourTimer:";
async function lpClearOtherChannels(activeChannelId, ownerHint) {
  try {
    // 1) 다른 채널의 적립 '표시'만 끄고 추적은 유지한다(삭제하면 판정이 이 채널로
    //    옮겨와도 재추적되지 않음). LOG_POWER_LIVE_ENDED 로 현재 떠 있는 적립 중 표시를
    //    지우되, background 추적/알람은 살려 다음 주기에 이 채널의 적립을 계속 감지한다.
    // ⚠ 다른 계정의 추적 상태까지 비활성화하면 그 계정으로 돌아갔을 때 감지가
    //   끊긴다. 지금 계정 것만 정리한다.
    // ⚠ 계정을 모른 채 진행하면 필터가 풀려 다른 계정의 추적 상태까지 비활성화하고
    //   타이머를 일시정지한다. 호출부가 아는 소유자를 받아 쓰고, 그래도 모르면
    //   정리를 아예 하지 않는다(안 하는 쪽이 남의 기준을 망치는 것보다 낫다).
    const { accountId: me } = await lpAccountFor(ownerHint);
    if (!me) return;
    const sess = await chrome.storage.session.get(null);
    const others = [];
    for (const [key, v] of Object.entries(sess || {})) {
      if (!key.startsWith(LP_WATCH_STATE_PREFIX)) continue;
      const cid = key.slice(LP_WATCH_STATE_PREFIX.length);
      if (!cid || cid === activeChannelId) continue;
      if (v?.accountId && v.accountId !== me) continue;
      others.push(cid);
      await lpDeactivateWatchState(cid); // 내부에서 status(active:false) broadcast
    }
    // 2) 다른 채널의 1시간 타이머는 '일시정지'한다.
    //    ⚠ 예전엔 키를 지웠는데, 그러면 잠깐 다른 채널을 보고 돌아와도 타이머가
    //      처음부터 다시 시작됐다. 치지직은 시청 시간을 누적으로 세므로(실측: 채널을
    //      옮겼다 돌아오면 이어서 1시간이 찬다) 남은 시간을 보존해야 맞다.
    //      leftAt 을 찍어 두면 content 의 restoreWatchHourTimer 가 그 시점부터 재개한다.
    //    ⚠ 예전엔 storage.local 전체(get(null))를 읽었다. 이 함수는 5분 보상마다
    //      호출되는데 local 에는 통나무파워 내역이 통째로 들어 있어, 기록이 쌓일수록
    //      5분마다 수 MB 를 직렬화하게 된다. 추적 중인 채널의 키만 콕 집어 읽는다.
    //      (others 는 위에서 이미 activeChannelId 를 뺀 목록이다.)
    if (!others.length) return;
    const timerKeys = others.map((cid) => `${LP_HOUR_TIMER_PREFIX}${cid}`);
    const loc = await chrome.storage.local.get(timerKeys);
    const paused = {};
    const now = Date.now();
    for (const key of timerKeys) {
      const cur = loc?.[key];
      if (cur == null) continue;
      const cid = key.slice(LP_HOUR_TIMER_PREFIX.length);
      const obj =
        cur && typeof cur === "object" ? cur : { endsAt: Number(cur) };
      const endsAt = Number(obj.endsAt) || 0;
      // 이미 일시정지된 것은 leftAt 을 덮지 않는다(이탈 시간이 초기화된다).
      if (!endsAt || Number(obj.leftAt) > 0) continue;
      if (endsAt <= now) continue; // 만료된 키는 그대로 둔다(복원 때 정리)
      // 타이머의 소유 계정을 유지한다(누락하면 다른 계정이 이어받는다).
      paused[key] = {
        endsAt,
        leftAt: now,
        accountId: String(obj.accountId || ""),
      };
      lpBroadcast({ type: "LOG_POWER_LIVE_ENDED", channelId: cid });
    }
    if (Object.keys(paused).length) await chrome.storage.local.set(paused);
  } catch {}
}

// 주기 알람 — 보유량 delta로 적립 판정.
const lpProgressRequests = new Map();
function lpCheckProgress(channelId) {
  if (lpProgressRequests.has(channelId)) return lpProgressRequests.get(channelId);
  const request = lpCollectProgress(channelId)
    .catch(() => {}) // 실패한 검사는 다음 알람에서 재시도한다.
    .finally(() => lpProgressRequests.delete(channelId));
  lpProgressRequests.set(channelId, request);
  return request;
}

async function lpCollectProgress(channelId) {
  const state = await lpGetWatchState(channelId);
  if (!state) {
    try {
      await chrome.alarms.clear(lpWatchAlarmName(channelId));
    } catch {}
    return;
  }
  const now = Date.now();
  // 라이브 종료면 정리(null=불확실은 계속 진행).
  const live = await lpIsChannelLive(channelId);
  if (live === false) {
    // ⚠ 확정을 먼저 한다. state·알람을 먼저 지우면 flush 가 실패했을 때 다시
    //   시도할 알람이 없어 그 묶음이 영영 기록되지 않는다(자동 보정도 이 채널을
    //   run 때문에 계속 제외한다). 확정에 성공했을 때만 추적을 정리한다.
    const flushed = await lpFlushRun(channelId); // 쌓인 연속분 확정
    if (!flushed) {
      // 다음 알람에서 다시 시도한다 — 추적 상태·알람을 남겨 둔다.
      lpBroadcast({ type: "LOG_POWER_LIVE_ENDED", channelId });
      return;
    }
    await lpClearWatchState(channelId);
    lpBroadcast({ type: "LOG_POWER_LIVE_ENDED", channelId });
    return;
  }
  // 라이브가 살아있으면(true) 추적 상한(startedAt)을 리셋한다. LP_WATCH_MAX_MS 는
  // '라이브 종료를 못 감지한 채 무한 추적'을 막는 안전장치일 뿐인데, 라이브가 계속
  // 켜져 있으면 실제 시청 중이므로 끊으면 안 된다(75분 넘게 보면 적립 추적이 세션에서
  // 사라지던 원인). live===null(불확실)일 때만 상한을 유지해, 라이브 상태를 계속
  // 확인 못 하는 상황에서만 최대 75분 뒤 정리한다.
  if (live === true) {
    if (now - Number(state.startedAt || now) > LP_WATCH_MAX_MS / 2) {
      // 상한의 절반이 지나면 startedAt 을 당겨(리셋) 라이브 동안엔 안 끊기게.
      state.startedAt = now;
      await lpSetWatchState(channelId, state);
    }
  } else if (now - Number(state.startedAt || now) > LP_WATCH_MAX_MS) {
    // live 불확실(null)한 상태로 상한 초과 → 안전상 정리.
    // ⚠ 여기서도 확정이 먼저다(실패하면 알람을 남겨 다음 주기에 재시도).
    if (!(await lpFlushRun(channelId))) {
      lpBroadcast(lpStateToStatus(state, false));
      return;
    }
    await lpClearWatchState(channelId);
    lpBroadcast(lpStateToStatus(state, false));
    return;
  }
  // ⚠ 계정이 바뀌었으면 lastAmount·expectedAmount 가 이전 계정 기준이라
  //   delta 가 엉뚱하게 나온다(실측 추정: 25795 → 300 이면 -25495).
  //   그 상태로 두면 새 계정의 적립을 계속 놓치므로 기준을 다시 잡는다.
  // ⚠ 캐시(최대 5분)를 쓰면 전환 직후 A 를 현재 계정으로 판단하면서 보유량은
  //   B 것을 읽는다. 판정은 보유량과 직접 엮이므로 더 신선한 값이 필요하다.
  //   매번 무효화하면 이 함수가 채널마다 1분 주기라 하루 수천 회가 되므로
  //   (캐시를 넣은 이유가 그것이다) 이 경로에만 짧은 TTL 을 적용한다.
  // ⚠ 전환 '신호'가 아니라 단순 신선도 문제다 → 진행 중 요청까지 버리면 채널마다
  //   새 요청이 나간다. 캐시 나이만 비워 공유 요청은 그대로 쓴다.
  if (Date.now() - lpAccountCache.at > LP_ACCOUNT_WATCH_TTL_MS) {
    lpAccountCache = { id: null, at: 0 };
  }
  const { accountId: nowAccount } = await lpAccountFor();
  // ⚠ 계정을 확인하지 못하면 이번 주기는 판정하지 않는다.
  //   보유량(lpFetchAmount)은 '지금 로그인한 계정' 기준인데, 계정이 바뀌었는지
  //   모르는 상태다. state.accountId 를 소유자로 삼아 진행하면 B 의 보유량을
  //   A 의 기준과 비교하고 그 적립을 A 내역에 넣게 된다.
  //   추적 상태는 그대로 두므로 다음 주기(1분 뒤)에 복구되면 이어서 감지한다.
  if (!nowAccount) return;
  const owner = nowAccount; // 이 지점 이후 소유 계정은 항상 확정돼 있다
  // ⚠ 소유자가 비어 있는 상태(계정 미확인 중에 만들어진 것)도 재기준 대상이다.
  //   그냥 두면 누구 기준인지 모르는 lastAmount 로 계속 판정한다.
  if (state.accountId !== nowAccount) {
    // ⚠ 이전 계정 묶음이 확정되지 않았는데 기준을 새 계정으로 옮기면, 그 금액이
    //   기록되지 못한 채 남고 이후 판정에서 새 계정 차액과 섞인다.
    //   해소될 때까지 재기준을 미룬다(다음 주기에 다시 시도).
    if (!(await lpFlushRun(channelId))) return;
    const fresh = await lpFetchAmount(channelId);
    // ⚠ 새 보유량을 못 읽었으면 상태를 건드리지 않는다. 계정만 새 것으로 바꾸고
    //   lastAmount 는 이전 계정 값을 남기면, 다음 주기에 '계정 일치'로 판단해
    //   A 의 보유량과 B 의 보유량을 비교한다(허위 delta).
    if (!Number.isFinite(fresh)) return; // 다음 주기에 다시 시도
    await lpSetWatchState(channelId, {
      ...state,
      accountId: nowAccount,
      lastAmount: fresh,
      expectedAmount: await lpFetchExpectedAmount(channelId),
      activeUntil: 0,
      misses: 0,
    });
    return; // 이번 주기는 기준만 다시 잡고 끝낸다
  }
  // 계정 확인이 복구됐으면 보류분을 먼저 반영한다.
  void lpDrainPending();
  const amount = await lpFetchAmount(channelId);
  if (!Number.isFinite(amount)) return; // 누락 → 판정 스킵
  // ⚠ 시청 상태 저장이 실패하면 lastAmount 가 뒤처진 채 남는다. 그 값으로 차액을
  //   내면 이미 run 에 넣은 몫까지 다시 세게 된다.
  //   ⚠ 크기 비교(seen > lastAmount)로 판단하면 안 된다 — 예측 베팅 등으로 잔액이
  //     정상적으로 줄면 seen 이 계속 커 보여서 이후 적립을 전부 놓친다.
  //     '상태 저장이 아직 확인되지 않았다'는 사실만 토큰(seenPending)으로 본다.
  const runNow = await lpGetRun();
  const pendingSeenToken =
    runNow.curr === channelId &&
    runNow.seenPending === true &&
    Number.isFinite(Number(runNow.seen))
      ? {
          runId: String(runNow.runId || ""),
          seen: Number(runNow.seen),
        }
      : null;
  const baseline = pendingSeenToken
    ? pendingSeenToken.seen
    : Number(state.lastAmount || 0);
  const delta = amount - baseline;
  const targets = state.expectedAmount
    ? [state.expectedAmount]
    : LP_WATCH_AMOUNTS;
  const wasActive = Number(state.activeUntil || 0) > now;
  const next = { ...state, lastAmount: amount };
  // 1시간 달성 주기: 5분+1시간이 한꺼번에 들어온다. 5분분만 run 에 넣고,
  // 1시간 보상은 content.js 가 claims 로 따로 기록한다(여기서 세면 이중 계상).
  const comboFive = LP_WATCH_COMBO.get(delta);
  if (comboFive != null) {
    next.activeUntil = now + LP_WATCH_ACTIVE_TTL_MS;
    next.misses = 0;
    // ⚠ 누적 저장이 먼저다. lastAmount 를 올린 뒤 저장에 실패하면 그 회차의
    //   차액이 이미 소비돼 영영 사라진다. 실패하면 기준을 그대로 두고 다음
    //   주기에 같은 차액으로 다시 시도한다.
    const note = await lpNoteFiveMin(channelId, comboFive, owner, amount);
    if (!note) return;
    // ⚠ 상태 저장이 실패했는데 flush 하면 seen 도 run 과 함께 사라져, 다음
    //   알람이 같은 delta 를 또 처리한다(중복). 저장이 확인된 뒤에 확정한다.
    if (!(await lpSetWatchState(channelId, next))) return;
    await lpConfirmRunSeen(channelId, note);
    // 1시간이 찼으니 여기서 한 묶음이 끝난다 → 쌓인 5분분을 확정한다.
    await lpFlushRun(channelId);
    await lpClearOtherChannels(channelId, owner);
    lpBroadcast(lpStateToStatus(next, true));
    return;
  }
  if (targets.includes(delta)) {
    next.activeUntil = now + LP_WATCH_ACTIVE_TTL_MS;
    next.misses = 0;
    // 연속 5분 보상 누적. 채널이 바뀌면 여기서 이전 채널분이 확정된다.
    const note = await lpNoteFiveMin(channelId, delta, owner, amount);
    if (!note) return;
    // 저장이 확인돼야 임시 기준(seen)을 놓는다.
    if (await lpSetWatchState(channelId, next)) {
      await lpConfirmRunSeen(channelId, note);
      // 1시간 보상과 마지막 5분 보상이 따로 반영돼도 12회가 찬 시점에
      // 즉시 확정한다. 예전에는 6분 유휴 판정이 먼저 와 11회+1회로 갈렸다.
      if (Number(note.watchCount || 0) >= LP_WATCH_CYCLE_TICKS) {
        await lpFlushRun(channelId);
      }
    }
    // 이 채널이 활성 적립 채널로 확정됨 → 다른 채널의 적립·1시간 타이머 정리.
    await lpClearOtherChannels(channelId, owner);
    lpBroadcast(lpStateToStatus(next, true));
    return;
  }
  // ⚠ 절전·잠자기에서 깨면 그 사이 폴링이 멈춰 있어 보상이 여러 번 쌓인 채로
  //   온다. 단일 값과 고정 조합만 보면 누적 차액을 놓칠 수 있으므로 단가의
  //   배수면 그 횟수만큼 인정한다.
  //   ⚠ 콤보(132 등)는 위에서 이미 처리했다 — 순서를 바꾸면 안 된다.
  const unit = state.expectedAmount || 0;
  // 자는 동안 1시간이 차면 '1시간 보상 + 5분 n회'가 한꺼번에 온다.
  // 1시간분을 떼어내고 남는 게 단가의 배수면 그만큼을 5분 보상으로 인정한다
  // (1시간 보상 자체는 content.js 가 claims 로 따로 기록한다).
  const hourUnit = unit > 0 ? unit * 10 : 0;
  if (hourUnit > 0 && delta > hourUnit) {
    const rest = delta - hourUnit;
    if (rest > 0 && rest % unit === 0 && rest / unit <= 12) {
      next.activeUntil = now + LP_WATCH_ACTIVE_TTL_MS;
      next.misses = 0;
      const note = await lpNoteFiveMin(
        channelId,
        rest,
        owner,
        amount,
        rest / unit,
      );
      if (!note) return;
      // ⚠ 위와 같다 — 저장 확인 전에는 flush 하지 않는다.
      if (!(await lpSetWatchState(channelId, next))) return;
      await lpConfirmRunSeen(channelId, note);
      await lpFlushRun(channelId); // 1시간이 찼으니 한 묶음이 끝난다
      await lpClearOtherChannels(channelId, owner);
      lpBroadcast(lpStateToStatus(next, true));
      return;
    }
  }
  if (unit > 0 && delta > 0 && delta % unit === 0) {
    const ticks = delta / unit;
    // 1시간(12회)까지만 인정한다. 그 이상이면 다른 적립이 섞였다고 본다.
    // ⚠ 미구독(단가 10)에서는 후원 20·구독선물 50 도 배수라 시청 보상으로 보일 수
    //   있다. 다만 그 둘은 logPowerDonate.js 가 요청을 직접 잡아 따로 기록하므로
    //   여기서 겹쳐도 중복이 되지는 않는다(보유량 차액이 이미 설명된 상태).
    if (ticks <= 12) {
      next.activeUntil = now + LP_WATCH_ACTIVE_TTL_MS;
      next.misses = 0;
      const note = await lpNoteFiveMin(channelId, delta, owner, amount, ticks);
      if (!note) return;
      if (await lpSetWatchState(channelId, next)) {
        await lpConfirmRunSeen(channelId, note);
        if (Number(note.watchCount || 0) >= LP_WATCH_CYCLE_TICKS) {
          await lpFlushRun(channelId);
        }
      }
      await lpClearOtherChannels(channelId, owner);
      lpBroadcast(lpStateToStatus(next, true));
      return;
    }
  }
  next.misses = Number(state.misses || 0) + 1;
  if (next.misses >= LP_WATCH_MISS_LIMIT) next.activeUntil = 0;
  const stateSaved = await lpSetWatchState(channelId, next);
  // 앞 주기에서 run 저장만 성공하고 시청 상태 저장이 실패한 경우, 이번 주기의
  // 일반 경로에서 lastAmount가 복구돼도 pending을 놓지 않으면 과거 seen이 계속
  // 기준이 된다. 캡처한 토큰이 그대로일 때만 승인해 더 최신 관측은 건드리지 않는다.
  if (stateSaved && pendingSeenToken) {
    await lpConfirmRunSeen(channelId, pendingSeenToken);
  }
  const inactive = Number(next.activeUntil || 0) <= now;
  if (inactive) {
    // 적립 중 UI는 기존처럼 6분 뒤 끄되, 내역은 마지막 5분 적립 이후 12분을
    // 기다린다. 1시간 경계에서 마지막 회차가 늦게 도착하는 정상 흐름을
    // 시청 종료로 오인하지 않기 위함이다. 전환 순간 이후에도 매 알람에서
    // 확인해야 유예 시간이 지난 묶음이 결국 확정된다.
    await lpFlushIdleRun(channelId, now);
  }
  if (wasActive && inactive) {
    lpBroadcast(lpStateToStatus(next, false));
  }
}

// ── 다른 기기 적립 자동 감지(60분) ──────────────────────────────────────────
// 모바일 시청분은 PC 확장이 직접 감지할 수 없다. 내역 탭을
//   열 때만 맞추면 며칠치가 한 건으로 뭉치므로, 주기적으로 확인한다.
//   치지직 탭 유무는 보지 않는다 — 모바일로 볼 때 PC 탭이 열려 있을 이유가 없다.
const LP_RECONCILE_ALARM = "logpower:reconcile";
const LP_RECONCILE_PERIOD_MIN = 60;
const LP_RECONCILE_STATE_KEY = "cheeseLogPowerReconcileState";
// 실패가 이어지면(로그아웃·네트워크) 간격을 늘린다. 로그아웃은 오류가 아니다.
const LP_RECONCILE_BACKOFF_MIN = [60, 180, 360];
// 로그가 바뀌어 건너뛴 경우의 재시도 간격(고장이 아니므로 짧게).
const LP_RECONCILE_RETRY_MIN = 5;

async function lpReconcileState() {
  try {
    const v = (await chrome.storage.local.get(LP_RECONCILE_STATE_KEY))?.[
      LP_RECONCILE_STATE_KEY
    ];
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

async function lpEnsureReconcileAlarm(delayMin) {
  try {
    chrome.alarms.create(LP_RECONCILE_ALARM, {
      delayInMinutes: delayMin ?? LP_RECONCILE_PERIOD_MIN,
      periodInMinutes: LP_RECONCILE_PERIOD_MIN,
    });
  } catch {}
}

async function lpRunScheduledReconcile() {
  // 보류분 반영은 lpReconcile 안에서 한다(모든 진입점 공통).
  const state = await lpReconcileState();
  const res = await lpReconcileOnce();
  const now = Date.now();
  const next = { ...state, lastAttemptAt: now };
  if (res?.ok) {
    next.lastSuccessAt = now;
    next.consecutiveFailures = 0;
    delete next.reason;
  } else if (res?.reason === "account-unknown") {
    // 로그인 안 한 상태는 실패로 세지 않는다(경고를 띄우면 잘못된 신호다).
    next.reason = res.reason;
  } else if (res?.reason === "log-changed" || res?.reason === "pending-left") {
    // 고장이 아니라 '읽는 사이에 실제 기록이 들어왔다' 또는 '아직 넣지 못한
    // 기록이 남았다'는 뜻이다. 실패로 세면 정상 적립 중에 backoff 가 걸려
    // 보정 주기가 6시간까지 벌어진다 → 짧게 재시도한다.
    next.reason = res.reason;
    await lpEnsureReconcileAlarm(LP_RECONCILE_RETRY_MIN);
  } else {
    next.consecutiveFailures = Number(state.consecutiveFailures || 0) + 1;
    next.reason = res?.reason || "unknown";
    const i = Math.min(
      next.consecutiveFailures - 1,
      LP_RECONCILE_BACKOFF_MIN.length - 1,
    );
    await lpEnsureReconcileAlarm(LP_RECONCILE_BACKOFF_MIN[i]);
  }
  try {
    await chrome.storage.local.set({ [LP_RECONCILE_STATE_KEY]: next });
  } catch {}
  return res;
}

// 알람 등록 + 놓친 주기 보정.
// ⚠ 절전·브라우저 종료 중에는 알람이 안 돈다. 시작할 때 마지막 성공으로부터
//   한 주기가 지났으면 바로 한 번 맞춘다.
async function lpBootReconcile() {
  // ⚠ 전체 기능 OFF 면 아무것도 하지 않는다. 설정 로딩을 기다리지 않으면
  //   꺼 둔 상태에서도 API 호출과 자동 기록이 일어난다.
  await masterStateReady.catch(() => true);
  if (!masterEnabled) return;
  // ⚠ 이미 예약된 알람이 있으면 덮지 않는다. 덮으면 백오프가 60분으로 풀린다.
  let alarm = null;
  try {
    alarm = await chrome.alarms.get(LP_RECONCILE_ALARM);
  } catch {}
  if (!alarm) await lpEnsureReconcileAlarm();
  const state = await lpReconcileState();
  const now = Date.now();
  // ⚠ 워커가 깰 때마다 즉시 호출하면 백오프가 무의미해진다. 예약된 알람이
  //   아직 안 왔거나, 마지막 시도가 한 주기 안이면 기다린다.
  if (alarm && Number(alarm.scheduledTime) > now) return;
  const lastAttempt = Number(state.lastAttemptAt || 0);
  if (now - lastAttempt < LP_RECONCILE_PERIOD_MIN * 60 * 1000) return;
  const last = Number(state.lastSuccessAt || 0);
  if (now - last >= LP_RECONCILE_PERIOD_MIN * 60 * 1000) {
    void lpRunScheduledReconcile();
  }
}

void lpBootReconcile();
chrome.runtime.onStartup.addListener(() => {
  void lpBootReconcile();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (!masterEnabled) return;
  if (alarm?.name === LP_RECONCILE_ALARM) {
    void lpRunScheduledReconcile();
    return;
  }
  const channelId = lpChannelIdFromAlarm(alarm?.name);
  if (channelId) void lpCheckProgress(channelId);
});

// ── 라이브 시작 브라우저 알림 ────────────────────────────────────────────────
// 1분마다 치지직 수신함 목록을 한 번 받아(GET 이라 읽음 처리되지 않는다. notification/read 는 부르지 않는다)
// 새 라이브 시작 알림을 브라우저 알림으로 띄운다. 치지직 탭이 없어도 브라우저가 켜져 있으면 동작한다.
// - 알림 권한은 선택 권한이라 설정에서 스위치를 켤 때만 묻는다. 권한이 없으면 스위치를 끈 값으로 되돌린다.
// - 이미 처리한 알림 번호는 storage.session 에 둔다(서비스 워커가 다시 떠도 남고 브라우저를 껐다 켜면 비워진다)
//   → 브라우저를 켠 뒤 첫 확인은 기준만 잡는다. 로그아웃·요청 실패 때는 지난 기록을 그대로 둔다.
// - 보고 있는 치지직 탭이 새 소식 토스트로 라이브 시작을 알리면 맡기고 기다린다. 토스트가 확인하기 전에 탭을
//   떠나면 어느 쪽도 알리지 못하므로, 맡긴 알림은 토스트가 본 것이 확인될 때까지 처리한 것으로 적지 않는다.
const LIVE_NOTIFY_KEY = "cheeseLiveStartNotify";
const LIVE_NOTIFY_KNOWN_KEY = "cheeseLiveStartNotifyKnown";
// 브라우저 알림으로 띄운 알림 번호. newsToast.js 가 읽어 같은 방송을 토스트로 다시 띄우지 않는다(내보내지 않는다).
const LIVE_NOTIFY_SHOWN_KEY = "cheeseLiveStartNotifyShown";
// 설정 화면이 권한을 묻기 시작한 시각. 묻는 창 때문에 설정 팝업이 닫혀도 허용하면 여기서 마저 켠다.
const LIVE_NOTIFY_ASK_KEY = "cheeseLiveStartNotifyAsk";
const LIVE_NOTIFY_ASK_MAX_MS = 5 * 60000;
const LIVE_NOTIFY_TOAST_SEEN_KEY = "cheeseNewsToastSeen";
const LIVE_NOTIFY_ALARM = "cheese-live-start-notify";
const LIVE_NOTIFY_LIST_URL = "https://comm-api.game.naver.com/nng_main/v1/notification/?limit=20";
const LIVE_NOTIFY_ID_PREFIX = "cheese-live-start:";
const LIVE_NOTIFY_KEEP = 200;
// 절전에서 깨어난 뒤 몇 시간 전 방송이 몰려 뜨지 않게 한다. 토스트 확인 주기(최대 10분)보다는 길어야 맡긴 알림이 남는다.
const LIVE_NOTIFY_MAX_AGE_MS = 15 * 60000;
const LIVE_NOTIFY_ASK_TAB_MS = 2000;
const LIVE_NOTIFY_IMAGE_MS = 5000;

// 채널 프로필 사진. 원본은 1MB 를 넘기도 해 정사각형으로 줄인 것을 쓴다(크기 지정은 nng-phinf 만 받는다).
function liveNotifyImage(value) {
  const url = String(value || "");
  if (!/^https:\/\//.test(url)) return "";
  return /^https:\/\/nng-phinf\.pstatic\.net\/[^?]+$/.test(url) ? `${url}?type=f120_120_na` : url;
}

// 라이브 시작 알림만 { id, channelId, title, body, image, at, read } 로. 로그아웃 등 정상 응답이 아니면 null.
function parseLiveNotifyList(body) {
  const groups = body?.content?.result;
  if (body?.code !== 200 || !groups || typeof groups !== "object") return null;
  return Object.values(groups)
    .flatMap((group) => (Array.isArray(group) ? group : []))
    .filter((item) => item?.notificationType === "GLIVE_LIVE_OPEN" && item.notificationId)
    .map((item) => ({
      id: String(item.notificationId),
      channelId: (/[0-9a-f]{32}/i.exec(String(item.landingPcUrl || item.landingUrl || ""))?.[0] || "").toLowerCase(),
      title: String(item.customTitle || "라이브 시작"),
      body: String(item.content || ""),
      image: liveNotifyImage(item.mainImageUrl),
      // "…+09" 처럼 분이 없는 시간대는 그대로 읽지 못한다.
      at: Date.parse(String(item.createdDate || "").replace(/([+-]\d{2})$/, "$1:00")) || 0,
      read: item.read === true,
    }));
}

async function fetchLiveNotifyList() {
  try {
    const res = await fetch(LIVE_NOTIFY_LIST_URL, { credentials: "include", cache: "no-store" });
    return res.ok ? parseLiveNotifyList(await res.json()) : null;
  } catch {
    return null;
  }
}

// 보고 있는 치지직 탭 가운데 토스트로 라이브 시작을 알리는 탭이 있는가. 화면이 가려졌는지는 탭만 알아 직접 묻는다.
async function liveNotifyToastWatching() {
  try {
    const tabs = await chrome.tabs.query({ active: true, url: "https://chzzk.naver.com/*" });
    const answers = await Promise.all(tabs.map((tab) => Promise.race([
      chrome.tabs.sendMessage(tab.id, { type: "CHEESE_LIVE_NOTIFY_WATCHING" }, { frameId: 0 }).catch(() => null),
      new Promise((resolve) => setTimeout(resolve, LIVE_NOTIFY_ASK_TAB_MS, null)),
    ])));
    return answers.some((answer) => answer?.watching === true);
  } catch {
    return false;
  }
}

async function showLiveNotify(item) {
  const data = await chrome.storage.local.get(LIVE_NOTIFY_SHOWN_KEY);
  const shown = Array.isArray(data?.[LIVE_NOTIFY_SHOWN_KEY]) ? data[LIVE_NOTIFY_SHOWN_KEY] : [];
  // 띄우기 전에 적어야, 바로 그때 치지직으로 돌아온 탭이 같은 방송을 토스트로 또 띄우지 않는다.
  await chrome.storage.local.set({ [LIVE_NOTIFY_SHOWN_KEY]: [...shown, item.id].slice(-LIVE_NOTIFY_KEEP) });
  const create = (iconUrl) => chrome.notifications.create(`${LIVE_NOTIFY_ID_PREFIX}${item.channelId}:${item.id}`, {
    type: "basic",
    iconUrl,
    title: item.title,
    message: item.body || "방송을 시작했습니다.",
  });
  // Chrome 은 사진을 받지 못하면(이미지 주소 권한 없음 포함) 알림 자체를 만들지 않는다 → 치즈 플래터 아이콘으로 다시 띄운다.
  // 늦게 받아져도 알림 번호가 같아 두 번 뜨지 않고 사진만 바뀐다.
  if (item.image) {
    const made = await Promise.race([
      Promise.resolve().then(() => create(item.image)).then(() => true, () => false),
      new Promise((resolve) => setTimeout(resolve, LIVE_NOTIFY_IMAGE_MS, false)),
    ]);
    if (made) return;
  }
  try {
    await create(chrome.runtime.getURL("icons/icon-128.png"));
  } catch {
    await chrome.storage.local.set({ [LIVE_NOTIFY_SHOWN_KEY]: shown }); // 띄우지 못했으면 토스트가 알릴 수 있게 둔다
  }
}

let liveNotifyRunning = false;
async function checkLiveNotify() {
  if (liveNotifyRunning) return;
  liveNotifyRunning = true;
  try {
    await masterStateReady;
    if (!masterEnabled || (await chrome.storage.local.get(LIVE_NOTIFY_KEY))?.[LIVE_NOTIFY_KEY] !== true) return;
    const list = await fetchLiveNotifyList();
    if (!list) return;
    const known = (await chrome.storage.session.get(LIVE_NOTIFY_KNOWN_KEY))?.[LIVE_NOTIFY_KNOWN_KEY];
    if (!Array.isArray(known)) {
      await chrome.storage.session.set({ [LIVE_NOTIFY_KNOWN_KEY]: list.map((item) => item.id) });
      return;
    }
    const fresh = list.filter((item) => !known.includes(item.id));
    if (!fresh.length) return;
    const toastSeen = (await chrome.storage.local.get(LIVE_NOTIFY_TOAST_SEEN_KEY))?.[LIVE_NOTIFY_TOAST_SEEN_KEY]?.inbox;
    const now = Date.now();
    const targets = fresh.filter((item) =>
      !item.read && item.channelId &&
      (!item.at || now - item.at <= LIVE_NOTIFY_MAX_AGE_MS) &&
      !(Array.isArray(toastSeen) && toastSeen.includes(item.id)));
    const waiting = targets.length > 0 && (await liveNotifyToastWatching());
    const done = waiting ? fresh.filter((item) => !targets.includes(item)) : fresh;
    if (done.length) {
      await chrome.storage.session.set({
        [LIVE_NOTIFY_KNOWN_KEY]: [...known, ...done.map((item) => item.id)].slice(-LIVE_NOTIFY_KEEP),
      });
    }
    if (waiting) return;
    for (const item of targets.sort((a, b) => a.at - b.at)) await showLiveNotify(item);
  } catch {
  } finally {
    liveNotifyRunning = false;
  }
}

async function syncLiveNotify() {
  try {
    if ((await chrome.storage.local.get(LIVE_NOTIFY_KEY))?.[LIVE_NOTIFY_KEY] !== true) {
      await chrome.alarms.clear(LIVE_NOTIFY_ALARM);
      return;
    }
    // 설정 불러오기로 켜졌거나 브라우저에서 권한을 거둔 경우.
    if (!(await chrome.permissions.contains({ permissions: ["notifications"] }))) {
      await chrome.storage.local.set({ [LIVE_NOTIFY_KEY]: false });
      await chrome.alarms.clear(LIVE_NOTIFY_ALARM);
      return;
    }
    if (!(await chrome.alarms.get(LIVE_NOTIFY_ALARM))) {
      chrome.alarms.create(LIVE_NOTIFY_ALARM, { delayInMinutes: 1, periodInMinutes: 1 });
    }
  } catch {}
}

async function openLiveNotify(notificationId) {
  const channelId = String(notificationId || "").slice(LIVE_NOTIFY_ID_PREFIX.length).split(":")[0];
  if (!String(notificationId).startsWith(LIVE_NOTIFY_ID_PREFIX) || !/^[0-9a-f]{32}$/.test(channelId)) return;
  void Promise.resolve(chrome.notifications.clear(notificationId)).catch(() => {});
  const url = `https://chzzk.naver.com/live/${channelId}`;
  let tab = null;
  try {
    const [open] = await chrome.tabs.query({ url: `${url}*` });
    if (open) tab = (await chrome.tabs.update(open.id, { active: true })) || open;
  } catch {}
  try {
    if (!tab) tab = await chrome.tabs.create({ url, active: true });
  } catch {
    // 열린 일반 창이 없으면 새 창으로 연다.
    await chrome.windows.create({ url, focused: true }).catch(() => {});
    return;
  }
  await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
}

// 권한을 받기 전에는 chrome.notifications 가 없다. 받은 뒤 한 번만 단다.
let liveNotifyClickBound = false;
function bindLiveNotifyClick() {
  if (liveNotifyClickBound || !chrome.notifications?.onClicked) return;
  liveNotifyClickBound = true;
  chrome.notifications.onClicked.addListener((id) => void openLiveNotify(id));
}
bindLiveNotifyClick();

chrome.permissions.onAdded.addListener(() => {
  bindLiveNotifyClick();
  void (async () => {
    const askedAt = (await chrome.storage.session.get(LIVE_NOTIFY_ASK_KEY))?.[LIVE_NOTIFY_ASK_KEY];
    if (!askedAt || Date.now() - askedAt > LIVE_NOTIFY_ASK_MAX_MS) return;
    if (!(await chrome.permissions.contains({ permissions: ["notifications"] }))) return;
    await chrome.storage.session.remove(LIVE_NOTIFY_ASK_KEY);
    await chrome.storage.local.set({ [LIVE_NOTIFY_KEY]: true });
  })().catch(() => {});
});
chrome.permissions.onRemoved.addListener((removed) => {
  if (removed?.permissions?.includes("notifications")) void syncLiveNotify();
});
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm?.name === LIVE_NOTIFY_ALARM) void checkLiveNotify();
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || !changes[LIVE_NOTIFY_KEY]) return;
  void (async () => {
    // 다시 켤 때는 꺼 둔 동안의 방송을 몰아 알리지 않도록 기준을 새로 잡는다.
    await chrome.storage.session.remove(LIVE_NOTIFY_KNOWN_KEY);
    await syncLiveNotify();
    await checkLiveNotify();
  })().catch(() => {});
});
chrome.runtime.onStartup.addListener(() => void syncLiveNotify().then(checkLiveNotify));
chrome.runtime.onInstalled.addListener(() => void syncLiveNotify());
void syncLiveNotify();

// ── 방송 시작하면 탭 자동 열기 ───────────────────────────────────────────────
// 고른 채널(최대 20개)의 방송 상태를 1분마다 확인해, 꺼짐 → 켜짐으로 바뀐 순간 그 라이브를 뒤에서 새 탭으로 연다.
// - 치지직 탭이 없어도 브라우저가 켜져 있으면 동작한다(방송 변경 알림은 보이는 치지직 탭에서만 확인한다).
// - 브라우저를 켰을 때 이미 방송 중이면 열지 않는다: 지난 상태는 storage.session 에 두어(서비스 워커가 다시 떠도 남고
//   브라우저를 껐다 켜면 비워진다) 첫 확인은 기준만 잡는다. 확인에 실패한 채널은 지난 상태를 그대로 둔다.
// - 그 방송 탭이 이미 열려 있으면 새로 열지 않는다.
const LIVE_AUTO_OPEN_KEY = "cheeseLiveAutoOpen";
const LIVE_AUTO_OPEN_CHANNELS_KEY = "cheeseLiveAutoOpenChannels";
const LIVE_AUTO_OPEN_STATE_KEY = "cheeseLiveAutoOpenState";
// "focus" = 연 탭으로 바로 넘어간다(창은 앞으로 끌어오지 않음), 그 밖(미설정 포함) = 뒤에 열어 두기만 한다.
const LIVE_AUTO_OPEN_MODE_KEY = "cheeseLiveAutoOpenMode";
const LIVE_AUTO_OPEN_ALARM = "cheese-live-auto-open";
const LIVE_AUTO_OPEN_MAX = 20;

function liveAutoOpenChannelIds(list) {
  const ids = [];
  for (const item of Array.isArray(list) ? list : []) {
    const id = String(item?.id || "");
    if (/^[a-f0-9]{32}$/i.test(id) && !ids.includes(id)) ids.push(id);
    if (ids.length >= LIVE_AUTO_OPEN_MAX) break;
  }
  return ids;
}

async function syncLiveAutoOpenAlarm() {
  try {
    const data = await chrome.storage.local.get([LIVE_AUTO_OPEN_KEY, LIVE_AUTO_OPEN_CHANNELS_KEY]);
    const on = data?.[LIVE_AUTO_OPEN_KEY] === true && liveAutoOpenChannelIds(data?.[LIVE_AUTO_OPEN_CHANNELS_KEY]).length > 0;
    if (!on) {
      await chrome.alarms.clear(LIVE_AUTO_OPEN_ALARM);
      return;
    }
    if (!(await chrome.alarms.get(LIVE_AUTO_OPEN_ALARM))) {
      chrome.alarms.create(LIVE_AUTO_OPEN_ALARM, { delayInMinutes: 0.1, periodInMinutes: 1 });
    }
  } catch {}
}

// 방송 중이면 true, 아니면 false, 확인하지 못했으면 null.
async function fetchLiveAutoOpenStatus(channelId) {
  try {
    const res = await fetch(
      `https://api.chzzk.naver.com/polling/v3.1/channels/${encodeURIComponent(channelId)}/live-status`,
      { credentials: "include", cache: "no-store" },
    );
    if (!res.ok) return null;
    const json = await res.json();
    const status = json?.content?.status;
    return status === "OPEN" ? true : status ? false : null;
  } catch {
    return null;
  }
}

async function openLiveAutoOpenTab(channelId, focus = false) {
  const url = `https://chzzk.naver.com/live/${channelId}`;
  try {
    const open = await chrome.tabs.query({ url: `${url}*` });
    if (open.length) return;
  } catch {}
  try {
    await chrome.tabs.create({ url, active: focus });
  } catch {
    // 열린 일반 창이 없으면(창을 모두 닫고 브라우저만 켜 둔 macOS 등) 새 창으로 연다.
    try {
      await chrome.windows.create({ url, focused: false });
    } catch {}
  }
}

let liveAutoOpenRunning = false;
async function checkLiveAutoOpen() {
  if (liveAutoOpenRunning) return;
  liveAutoOpenRunning = true;
  try {
    const data = await chrome.storage.local.get([LIVE_AUTO_OPEN_KEY, LIVE_AUTO_OPEN_CHANNELS_KEY, LIVE_AUTO_OPEN_MODE_KEY]);
    const ids = data?.[LIVE_AUTO_OPEN_KEY] !== true ? [] : liveAutoOpenChannelIds(data?.[LIVE_AUTO_OPEN_CHANNELS_KEY]);
    if (!ids.length) {
      await syncLiveAutoOpenAlarm();
      return;
    }
    const prev = (await chrome.storage.session.get(LIVE_AUTO_OPEN_STATE_KEY))?.[LIVE_AUTO_OPEN_STATE_KEY] || {};
    const statuses = await Promise.all(ids.map((id) => fetchLiveAutoOpenStatus(id)));
    const next = {};
    const toOpen = [];
    ids.forEach((id, index) => {
      const live = statuses[index];
      if (live === null) {
        if (typeof prev[id] === "boolean") next[id] = prev[id];
        return;
      }
      if (live && prev[id] === false) toOpen.push(id);
      next[id] = live;
    });
    await chrome.storage.session.set({ [LIVE_AUTO_OPEN_STATE_KEY]: next });
    // 바로 보기여도 동시에 여럿 켜지면 마지막에 연 탭이 앞에 남는다.
    const focus = data?.[LIVE_AUTO_OPEN_MODE_KEY] === "focus";
    for (const id of toOpen) await openLiveAutoOpenTab(id, focus);
  } catch {
  } finally {
    liveAutoOpenRunning = false;
  }
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm?.name !== LIVE_AUTO_OPEN_ALARM || !masterEnabled) return;
  void checkLiveAutoOpen();
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes[LIVE_AUTO_OPEN_KEY] || changes[LIVE_AUTO_OPEN_CHANNELS_KEY]) void syncLiveAutoOpenAlarm();
});
chrome.runtime.onStartup.addListener(() => void syncLiveAutoOpenAlarm());
chrome.runtime.onInstalled.addListener(() => void syncLiveAutoOpenAlarm());
void syncLiveAutoOpenAlarm();

// ── 카페 나우: 치지직 클립 메타데이터(스트리머/제목/썸네일) ─────────────────────
// cafe.naver.com 게시글의 클립 링크를 인라인 재생할 때, 오글링크 제목/썸네일 보정용
// 메타를 받아온다(치즈 카페 나우 이식). content 는 확장 도메인이 달라 직접 fetch 대신
// background 로 요청한다.
const CAFE_CLIP_PLAY_INFO_PREFIX =
  "https://api.chzzk.naver.com/service/v1/play-info/clip/";
const CAFE_CLIP_DETAIL_PREFIX = "https://api.chzzk.naver.com/service/v1/clips/";
const clipVaultMetricCache = new Map();

function setClipVaultMetricCache(clipUID, value) {
  if (clipVaultMetricCache.has(clipUID)) {
    clipVaultMetricCache.delete(clipUID);
  }
  clipVaultMetricCache.set(clipUID, value);
  while (clipVaultMetricCache.size > CLIP_VAULT_METRIC_CACHE_MAX) {
    const oldest = clipVaultMetricCache.keys().next().value;
    if (oldest === undefined) break;
    clipVaultMetricCache.delete(oldest);
  }
}

async function fetchClipVaultPlayInfo(clipUID) {
  const response = await fetchWithTimeout(
    `${CAFE_CLIP_PLAY_INFO_PREFIX}${encodeURIComponent(clipUID)}`,
    {
      credentials: "include",
      headers: { accept: "application/json, text/plain, */*" },
    },
    CLIP_VAULT_METRIC_FETCH_TIMEOUT_MS,
  );
  if (!response.ok) {
    throw new Error(`클립 상세 API 요청 실패: HTTP ${response.status}`);
  }
  const payload = await response.json();
  const content = payload?.content;
  if (Number(payload?.code) !== 200 || !content) {
    throw new Error(payload?.message || "클립 상세 정보를 읽을 수 없습니다.");
  }
  const contentId = String(content.contentId || "").trim();
  if (contentId && contentId !== clipUID) {
    throw new Error("클립 재생 정보가 요청한 클립과 다릅니다.");
  }
  const videoId = String(content.videoId || "").trim();
  if (!/^[0-9a-f]{40}$/i.test(videoId)) {
    throw new Error("클립 미디어 ID를 읽을 수 없습니다.");
  }
  const playCount = Number(content.readCount ?? content.viewCount);
  return {
    videoId,
    ...(Number.isFinite(playCount)
      ? { playCount: Math.max(0, Math.round(playCount)) }
      : {}),
  };
}

async function fetchClipVaultCreatorMetric(clipUID, videoId) {
  const url = new URL(`${CREATORHUB_CLIP_CARD_API_BASE}/clipviewer/card`);
  url.searchParams.set("userInteraction", "false");
  url.searchParams.set("seedType", "SPECIFIC");
  url.searchParams.set("serviceType", "CHZZK");
  url.searchParams.set("seedMediaId", videoId);
  url.searchParams.set("mediaType", "SHORT_FORM");
  url.searchParams.set("panelType", "sdk_chzzk");
  url.searchParams.set(
    "referer",
    `https://chzzk.naver.com/clips/${encodeURIComponent(clipUID)}`,
  );
  url.searchParams.set("recType", "CHZZK");
  url.searchParams.set(
    "recId",
    JSON.stringify({
      seedClipUID: clipUID,
      fromType: "GLOBAL",
      listType: "RECOMMEND",
    }),
  );
  url.searchParams.set("enableReverse", "false");
  url.searchParams.set("adAllowed", "false");
  url.searchParams.set("clickNsc", "chzzk_url_clip");
  url.searchParams.set("clickArea", "clip_item");
  url.searchParams.set("deviceType", "html5_mo");
  url.searchParams.set("profileOverride", "false");

  const response = await fetchWithTimeout(
    url.toString(),
    {
      credentials: "include",
      headers: { accept: "application/json, text/plain, */*" },
    },
    CLIP_VAULT_METRIC_FETCH_TIMEOUT_MS,
  );
  if (!response.ok) {
    throw new Error(`CreatorHub 클립 요청 실패: HTTP ${response.status}`);
  }
  const payload = await response.json();
  const content = payload?.body?.card?.content;
  if (
    Number(payload?.header?.code) !== 0 ||
    String(content?.contentId || "").trim() !== clipUID
  ) {
    throw new Error("CreatorHub 클립 응답을 확인할 수 없습니다.");
  }
  const playCount = Number(content.count ?? content.vod?.count);
  if (!Number.isFinite(playCount)) {
    throw new Error("정확한 클립 재생 수를 읽을 수 없습니다.");
  }
  const likeReaction = Array.isArray(content?.interaction?.like?.reactions)
    ? content.interaction.like.reactions.find(
        (reaction) => reaction?.reactionType === "like",
      )
    : null;
  const likeCount = Number(likeReaction?.count);
  return {
    videoId,
    playCount: Math.max(0, Math.round(playCount)),
    ...(Number.isFinite(likeCount)
      ? { likeCount: Math.max(0, Math.round(likeCount)) }
      : {}),
  };
}

function normalizeClipVaultMetricDescriptor(raw) {
  const clipUID = String(
    typeof raw === "string" ? raw : raw?.clipUID || raw?.uid || "",
  ).trim();
  if (!/^[\w-]{6,64}$/.test(clipUID)) return null;
  const rawVideoId = String(
    typeof raw === "object" ? raw?.videoId || "" : "",
  ).trim();
  const rawPlayCount = Number(
    typeof raw === "object" ? raw?.apiPlayCount : NaN,
  );
  return {
    clipUID,
    videoId: /^[0-9a-f]{40}$/i.test(rawVideoId) ? rawVideoId : "",
    ...(Number.isFinite(rawPlayCount)
      ? { apiPlayCount: Math.max(0, Math.round(rawPlayCount)) }
      : {}),
  };
}

function clipVaultMetricResult(clipUID, cached, now) {
  return {
    clipUID,
    ...(/^[0-9a-f]{40}$/i.test(String(cached.videoId || ""))
      ? { videoId: cached.videoId }
      : {}),
    ...(Number.isFinite(cached.playCount)
      ? {
          playCount: cached.playCount,
          playCountFetchedAt: cached.playCountFetchedAt,
        }
      : {}),
    ...(Number.isFinite(cached.likeCount)
      ? {
          likeCount: cached.likeCount,
          likeCountFetchedAt: cached.likeCountFetchedAt,
        }
      : {}),
    nextRetryAt: Math.min(
      Number(cached.playExpiresAt || now),
      Number(cached.likeExpiresAt || now),
    ),
  };
}

async function fetchClipVaultMetric(descriptor, forceRefresh = false) {
  const clipUID = descriptor.clipUID;
  const now = Date.now();
  const cached = clipVaultMetricCache.get(clipUID) || {};
  if (descriptor.videoId) cached.videoId = descriptor.videoId;
  const playFresh = !forceRefresh && Number(cached.playExpiresAt || 0) > now;
  const likeFresh = !forceRefresh && Number(cached.likeExpiresAt || 0) > now;
  if (playFresh && likeFresh) {
    return clipVaultMetricResult(clipUID, cached, now);
  }

  const next = { ...cached };
  let playInfoMetric = null;
  let creatorMetric = null;
  try {
    if (!next.videoId) {
      playInfoMetric = await fetchClipVaultPlayInfo(clipUID);
      next.videoId = playInfoMetric.videoId;
    }
    creatorMetric = await fetchClipVaultCreatorMetric(clipUID, next.videoId);
  } catch {}

  const resolvedPlayCount = Number.isFinite(creatorMetric?.playCount)
    ? creatorMetric.playCount
    : Number.isFinite(playInfoMetric?.playCount)
      ? playInfoMetric.playCount
      : descriptor.apiPlayCount;
  if (Number.isFinite(resolvedPlayCount)) {
    next.playCount = resolvedPlayCount;
    next.playCountFetchedAt = now;
    next.playExpiresAt = now + CLIP_VAULT_METRIC_CACHE_TTL_MS;
  } else if (!playFresh) {
    next.playExpiresAt = now + CLIP_VAULT_METRIC_FAILURE_CACHE_TTL_MS;
  }

  if (Number.isFinite(creatorMetric?.likeCount)) {
    next.likeCount = creatorMetric.likeCount;
    next.likeCountFetchedAt = now;
    next.likeExpiresAt = now + CLIP_VAULT_METRIC_CACHE_TTL_MS;
  } else if (!likeFresh) {
    try {
      next.likeCount = await fetchClipLikeCount({ clipUID });
      next.likeCountFetchedAt = now;
      next.likeExpiresAt = now + CLIP_VAULT_METRIC_CACHE_TTL_MS;
    } catch {
      next.likeExpiresAt = now + CLIP_VAULT_METRIC_FAILURE_CACHE_TTL_MS;
    }
  }
  setClipVaultMetricCache(clipUID, next);
  return clipVaultMetricResult(clipUID, next, now);
}

async function fetchClipVaultMetrics(rawDescriptors, forceRefresh = false) {
  const descriptors = [];
  const seen = new Set();
  for (const raw of Array.isArray(rawDescriptors) ? rawDescriptors : []) {
    const descriptor = normalizeClipVaultMetricDescriptor(raw);
    if (!descriptor || seen.has(descriptor.clipUID)) continue;
    seen.add(descriptor.clipUID);
    descriptors.push(descriptor);
    if (descriptors.length >= CLIP_VAULT_METRIC_BATCH_MAX) break;
  }
  return mapWithConcurrency(
    descriptors,
    CLIP_VAULT_METRIC_CONCURRENCY,
    (descriptor) => fetchClipVaultMetric(descriptor, forceRefresh),
  );
}

function cafeNormalizeClipPlayInfo(payload) {
  const content = payload?.content;
  if (Number(payload?.code) !== 200 || !content) return null;
  const ownerChannel = content.ownerChannel || {};
  const channelName = String(ownerChannel.channelName || "").trim();
  return {
    streamerName: channelName,
    channelName,
    channelId: String(ownerChannel.channelId || "").trim(),
    title: String(content.contentTitle || "").trim(),
    adult:
      content.adult === true ||
      String(content.adult || "").toLowerCase() === "true",
    adultKnown: true,
  };
}
function cafeNormalizeClipDetail(payload) {
  const content = payload?.content;
  if (Number(payload?.code) !== 200 || !content) return null;
  return {
    thumbnailImageUrl: String(content.thumbnailImageUrl || "").trim(),
    title: String(content.clipTitle || "").trim(),
    adult:
      content.adult === true ||
      String(content.adult || "").toLowerCase() === "true",
    adultKnown: true,
  };
}

function isFirefoxDownloadRuntime() {
  return (
    typeof browser !== "undefined" &&
    typeof browser.downloads?.download === "function"
  );
}

function screenshotDataURLToBlob(dataURL) {
  if (typeof dataURL !== "string" || !dataURL.startsWith("data:image")) {
    return null;
  }
  try {
    const commaIndex = dataURL.indexOf(",");
    if (commaIndex < 0) return null;
    const header = dataURL.slice(0, commaIndex);
    const encoded = dataURL.slice(commaIndex + 1);
    const mime = /data:(.*?)(;base64)?$/.exec(header)?.[1] || "image/png";
    const binary = atob(encoded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

function startScreenshotDownload(options, done) {
  if (isFirefoxDownloadRuntime()) {
    try {
      Promise.resolve(browser.downloads.download(options)).then(
        (downloadId) => done(null, downloadId),
        (error) => done(error || new Error("download failed"), null),
      );
    } catch (error) {
      done(error, null);
    }
    return;
  }
  try {
    chrome.downloads.download(options, (downloadId) => {
      const detail = String(chrome.runtime.lastError?.message || "");
      done(detail ? new Error(detail) : null, downloadId);
    });
  } catch (error) {
    done(error, null);
  }
}

async function cafeFetchClipPlayInfo(clipId) {
  const res = await fetch(
    `${CAFE_CLIP_PLAY_INFO_PREFIX}${encodeURIComponent(clipId)}`,
    { credentials: "include", headers: { accept: "application/json" } },
  );
  if (!res.ok) throw new Error(`clip play-info HTTP ${res.status}`);
  return cafeNormalizeClipPlayInfo(await res.json());
}
async function cafeFetchClipDetail(clipId) {
  const res = await fetch(
    `${CAFE_CLIP_DETAIL_PREFIX}${encodeURIComponent(clipId)}/detail`,
    { credentials: "include", headers: { accept: "application/json" } },
  );
  if (!res.ok) throw new Error(`clip detail HTTP ${res.status}`);
  return cafeNormalizeClipDetail(await res.json());
}
async function cafeFetchClipMetadata(clipId) {
  const [playInfo, detail] = await Promise.allSettled([
    cafeFetchClipPlayInfo(clipId),
    cafeFetchClipDetail(clipId),
  ]);
  const p = playInfo.status === "fulfilled" ? playInfo.value : null;
  const d = detail.status === "fulfilled" ? detail.value : null;
  if (!p && !d) return null;
  return {
    streamerName: p?.streamerName || "",
    channelName: p?.channelName || p?.streamerName || "",
    channelId: p?.channelId || "",
    title: p?.title || d?.title || "",
    thumbnailImageUrl: d?.thumbnailImageUrl || "",
    adult: p?.adult === true || d?.adult === true,
    // 상세 정보 요청이 성공했다면 adult 필드가 생략된 응답도 일반 클립으로 취급한다.
    adultKnown: true,
  };
}

// 채팅 리캡은 채널·월별 키로 나뉜다. storage API에는 prefix 조회가 없어 리캡
// 페이지가 매번 get(null)로 클립 캐시까지 읽지 않도록 계정별 카탈로그를 둔다.
// content와 리캡 페이지가 동시에 쓰더라도 한 서비스 워커 큐에서 합쳐 유실을 막는다.
const CHAT_RECAP_CATALOG_PREFIX = "chatRecapCatalog:";
const CHAT_RECAP_ACCOUNT_RE = /^[0-9a-f]{32}$/i;
const CHAT_RECAP_MONTH_RE = /^\d{4}-\d{2}$/;
let chatRecapCatalogTail = Promise.resolve();

const chatHistoryWriteTails = new Map();

function normalizeChatHistoryLimit(value) {
  const number = Math.round(Number(value));
  if (!Number.isFinite(number)) return CHAT_HISTORY_LIMIT_DEFAULT;
  return Math.min(
    CHAT_HISTORY_LIMIT_MAX,
    Math.max(CHAT_HISTORY_LIMIT_MIN, number),
  );
}

function normalizeChatHistoryScope(value) {
  const scope = String(value || "").trim();
  return /^[0-9a-f]{32}:[0-9]+$/i.test(scope) ? scope.toLowerCase() : "";
}

function chatHistorySessionKey(scope) {
  return `${CHAT_HISTORY_SESSION_PREFIX}${scope}`;
}

function normalizeChatHistoryItem(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const id = String(value.id || "").trim();
  const html = typeof value.html === "string" ? value.html : "";
  if (!id || id.length > 512 || !html || html.length > CHAT_HISTORY_ROW_HTML_MAX) {
    return null;
  }
  const previousId = String(value.previousId || "").trim();
  const time = Number(value.time);
  return {
    id,
    previousId:
      previousId && previousId !== id && previousId.length <= 512
        ? previousId
        : "",
    html,
    time: Number.isFinite(time) && time > 0 ? Math.round(time) : 0,
  };
}

function mergeChatHistoryItems(storedItems, incomingItems, limit) {
  const orderedIds = [];
  const byId = new Map();
  const add = (raw) => {
    const item = normalizeChatHistoryItem(raw);
    if (!item) return;
    const current = byId.get(item.id);
    if (!current) orderedIds.push(item.id);
    byId.set(
      item.id,
      current
        ? {
            ...current,
            ...item,
            previousId: item.previousId || current.previousId || "",
            time: item.time || current.time || 0,
          }
        : item,
    );
  };
  (Array.isArray(storedItems) ? storedItems : []).forEach(add);
  (Array.isArray(incomingItems) ? incomingItems : []).forEach(add);

  const order = new Map(orderedIds.map((id, index) => [id, index]));
  const merged = [...byId.values()].sort((a, b) => {
    if (a.time && b.time && a.time !== b.time) return a.time - b.time;
    return (order.get(a.id) || 0) - (order.get(b.id) || 0);
  });
  const limited = merged.slice(-normalizeChatHistoryLimit(limit));
  return limited.map((item, index) => ({
    ...item,
    previousId: index ? limited[index - 1].id : "",
  }));
}

function enqueueChatHistory(scope, task) {
  const previous = chatHistoryWriteTails.get(scope) || Promise.resolve();
  const result = previous.catch(() => {}).then(task);
  const tail = result.catch(() => {});
  chatHistoryWriteTails.set(scope, tail);
  void tail.finally(() => {
    if (chatHistoryWriteTails.get(scope) === tail) {
      chatHistoryWriteTails.delete(scope);
    }
  });
  return result;
}

async function dropOldestChatHistorySession(keepKey) {
  const all = await chrome.storage.session.get(null);
  let oldestKey = "";
  let oldestAt = Infinity;
  for (const [key, value] of Object.entries(all || {})) {
    if (!key.startsWith(CHAT_HISTORY_SESSION_PREFIX) || key === keepKey) continue;
    const at = Number(value?.at) || 0;
    if (at < oldestAt) {
      oldestAt = at;
      oldestKey = key;
    }
  }
  if (!oldestKey) return false;
  await chrome.storage.session.remove(oldestKey);
  return true;
}

async function writeChatHistorySession(scope, incomingItems, limit) {
  const key = chatHistorySessionKey(scope);
  const stored = (await chrome.storage.session.get(key))?.[key];
  let items = mergeChatHistoryItems(stored?.items, incomingItems, limit);
  while (items.length) {
    try {
      await chrome.storage.session.set({
        [key]: {
          version: CHAT_HISTORY_STORAGE_VERSION,
          at: Date.now(),
          items,
        },
      });
      return items;
    } catch (error) {
      if (!/quota|exceed/i.test(String(error?.message || error))) throw error;
      if (await dropOldestChatHistorySession(key)) continue;
      items = items.slice(Math.max(1, Math.floor(items.length * 0.1)));
    }
  }
  await chrome.storage.session.remove(key);
  return [];
}

function normalizeChatRecapCatalog(value) {
  const channels = {};
  const raw = value?.channels;
  if (raw && typeof raw === "object") {
    for (const [channelId, months] of Object.entries(raw)) {
      if (!CHAT_RECAP_ACCOUNT_RE.test(channelId) || !Array.isArray(months)) {
        continue;
      }
      channels[channelId.toLowerCase()] = [
        ...new Set(
          months.map(String).filter((m) => CHAT_RECAP_MONTH_RE.test(m)),
        ),
      ].sort();
    }
  }
  return { v: 1, complete: value?.complete === true, channels };
}

function mutateChatRecapCatalog(accountId, apply) {
  const task = chatRecapCatalogTail
    .catch(() => {})
    .then(async () => {
      const key = `${CHAT_RECAP_CATALOG_PREFIX}${accountId}`;
      const stored = (await chrome.storage.local.get(key))?.[key];
      const catalog = normalizeChatRecapCatalog(stored);
      const changed = apply(catalog);
      if (changed === false) return catalog;
      await chrome.storage.local.set({ [key]: catalog });
      return catalog;
    });
  chatRecapCatalogTail = task.catch(() => {});
  return task;
}

// 멀티뷰(확장 페이지)에서 쓰는 치지직 목록 API 중계.
//
// ⚠ 확장 페이지에서 직접 fetch 하면 Origin 이 chrome-extension:// 으로 붙어
//   치지직이 403 "Invalid CORS request" 로 막는다(실측: 팔로잉·전체·검색 모두).
//   서비스 워커의 fetch 는 Origin 을 붙이지 않아 정상 응답을 받는다.
//   credentials:"include" 로 로그인 쿠키를 함께 보내야 팔로잉 목록이 내려온다.
//
// 임의 주소를 대신 받아 주는 통로가 되지 않도록 허용 경로를 고정한다.
const MULTIVIEW_API_ORIGIN = "https://api.chzzk.naver.com";
const MULTIVIEW_API_PATHS = new Set([
  // 팔로잉 목록. liveInfo 에 방송 썸네일까지 들어 있어 이걸 정본으로 쓴다.
  "/service/v1/channels/following-lives",
  "/service/v2/home/following/videos",
  "/service/v1/home/videos",
  "/service/v1/lives",
  "/service/v1/tag/lives",
  "/service/v2/nickname/color/codes",
  // ⚠ 채널 검색은 search/channels 를 쓴다. search/lives 는 방송 제목만 훑는지
  //   지금 방송 중인 채널 이름을 정확히 넣어도 0건이 온다(실측).
  "/service/v1/search/channels",
  // 다시보기 검색(멀티뷰·재생목록): 치지직 검색 화면과 같은 v2(서버 정렬·길이 필터).
  "/service/v2/search/videos",
  // 재생목록 '클립 검색'(치지직 검색 화면의 클립 탭과 같은 API).
  "/service/v1/search/clips",
  // 멀티뷰 '방제' 검색: 방송 제목으로 라이브를 찾는다.
  "/service/v1/search/lives",
  // 전용 팔로잉의 '구독' 자동 그룹을 멀티뷰에서도 보여 주려면 구독 목록이 필요하다.
  "/commercial/v1/subscribe/channels",
  // 멀티뷰 '카테고리' 검색: 이름이 맞는 카테고리 목록.
  "/manage/v1/auto-complete/categories",
  // 재생목록 '인기 클립'(치지직 /clips 의 실시간·주간 × 추천순·인기순).
  "/service/v1/home/recommended/clips",
]);

// 검색 결과 채널의 방송 정보는 live-detail 로 하나씩 받는다. 채널 id 가 경로에
// 들어가므로 고정 목록으로는 못 막고, 모양을 확인해 허용한다.
const MULTIVIEW_LIVE_DETAIL_RE =
  /^\/service\/v3\/channels\/[0-9a-f]{32}\/live-detail$/i;
const MULTIVIEW_CHANNEL_VIDEOS_RE =
  /^\/service\/v1\/channels\/[0-9a-f]{32}\/videos$/i;
// 재생목록 편집 화면: 보관함 항목에 빠진 채널 프로필·파트너 표시를 채널 정보로 채운다.
const MULTIVIEW_CHANNEL_INFO_RE =
  /^\/service\/v1\/channels\/[0-9a-f]{32}$/i;
// 재생목록 편집 화면의 '클립' 탭: 고른 채널의 클립 목록.
const MULTIVIEW_CHANNEL_CLIPS_RE =
  /^\/service\/v1\/channels\/[0-9a-f]{32}\/clips$/i;
// 멀티뷰: 카드의 카테고리 칩·카테고리 검색 → 그 카테고리의 라이브(시청자순).
const MULTIVIEW_CATEGORY_LIVES_RE =
  /^\/service\/v2\/categories\/(?:GAME|SPORTS|ETC)\/[A-Za-z0-9_.~%-]{1,180}\/lives$/;

function validMultiviewApiQuery(url) {
  const keys = [...url.searchParams.keys()];
  const only = (allowed) => keys.every((key) => allowed.has(key)) &&
    keys.every((key) => url.searchParams.getAll(key).length === 1);
  const uint = (key, min = 0, max = Number.MAX_SAFE_INTEGER) => {
    const raw = url.searchParams.get(key);
    if (raw === null) return true;
    if (!/^\d+$/.test(raw)) return false;
    const value = Number(raw);
    return Number.isSafeInteger(value) && value >= min && value <= max;
  };
  if (url.pathname === "/service/v1/lives") {
    if (!only(new Set(["size", "sortType", "concurrentUserCount", "liveId"]))) return false;
    const hasCount = url.searchParams.has("concurrentUserCount");
    const hasLiveId = url.searchParams.has("liveId");
    return hasCount === hasLiveId && uint("size", 1, 100) &&
      (!url.searchParams.has("sortType") ||
        ["POPULAR", "UNPOPULAR", "LATEST", "RECOMMEND"].includes(url.searchParams.get("sortType"))) &&
      uint("concurrentUserCount") && uint("liveId", 1);
  }
  // 다음 묶음은 concurrentUserCount·liveId 짝으로 잇는다(태그·카테고리 라이브 공통).
  const cursorPair = () => {
    const hasCount = url.searchParams.has("concurrentUserCount");
    return hasCount === url.searchParams.has("liveId") && uint("concurrentUserCount") && uint("liveId", 1);
  };
  if (url.pathname === "/service/v1/tag/lives") {
    if (!only(new Set(["size", "sortType", "tags", "concurrentUserCount", "liveId"]))) return false;
    const tag = url.searchParams.get("tags");
    return url.searchParams.has("size") && uint("size", 1, 100) &&
      url.searchParams.get("sortType") === "POPULAR" &&
      typeof tag === "string" && tag.trim().length > 0 && tag.length <= 80 && cursorPair();
  }
  if (MULTIVIEW_CATEGORY_LIVES_RE.test(url.pathname)) {
    return only(new Set(["size", "concurrentUserCount", "liveId"])) &&
      url.searchParams.has("size") && uint("size", 1, 50) && cursorPair();
  }
  if (url.pathname === "/manage/v1/auto-complete/categories") {
    const keyword = url.searchParams.get("keyword");
    return only(new Set(["keyword", "size"])) &&
      typeof keyword === "string" && keyword.trim().length > 0 && keyword.length <= 50 &&
      url.searchParams.has("size") && uint("size", 1, 50);
  }
  if (url.pathname === "/service/v2/nickname/color/codes") {
    return keys.length === 0;
  }
  if (url.pathname === "/service/v1/channels/following-lives") {
    return only(new Set(["sortType"])) &&
      (!url.searchParams.has("sortType") ||
        ["POPULAR", "UNPOPULAR", "LATEST", "OLDEST", "RECOMMEND"].includes(url.searchParams.get("sortType")));
  }
  if (url.pathname === "/service/v2/home/following/videos") {
    if (!only(new Set(["size", "nextNo"]))) return false;
    const nextNo = url.searchParams.get("nextNo");
    return url.searchParams.has("size") && uint("size", 1, 50) &&
      (nextNo === null || nextNo === "" || /^\d{1,20}$/.test(nextNo));
  }
  if (url.pathname === "/service/v1/home/videos") {
    const cursorKeys = new Set(["nextNo", "videoNo", "readCount", "livePv", "publishDateAt", "offset"]);
    if (!only(new Set(["size", "sortType", ...cursorKeys]))) return false;
    return url.searchParams.has("size") && uint("size", 1, 50) &&
      ["POPULAR", "LATEST"].includes(url.searchParams.get("sortType")) &&
      [...cursorKeys].every((key) => {
        const value = url.searchParams.get(key);
        if (value === null) return true;
        if (!/^\d{1,20}$/.test(value)) return false;
        if (key === "offset") return Number.isSafeInteger(Number(value)) && Number(value) <= 10000;
        try { return BigInt(value) <= 10000000000000000000n; } catch { return false; }
      });
  }
  if (MULTIVIEW_CHANNEL_VIDEOS_RE.test(url.pathname)) {
    return only(new Set(["sortType", "pagingType", "page", "size", "publishDateAt", "videoType"])) &&
      url.searchParams.get("sortType") === "LATEST" &&
      url.searchParams.get("pagingType") === "PAGE" &&
      url.searchParams.has("page") && uint("page", 0, 10000) &&
      url.searchParams.has("size") && uint("size", 1, 50) &&
      url.searchParams.get("publishDateAt") === "" &&
      url.searchParams.get("videoType") === "";
  }
  if (url.pathname === "/service/v1/search/channels") {
    return only(new Set(["keyword", "offset", "size"])) &&
      url.searchParams.has("keyword") && uint("offset", 0, 10000) && uint("size", 1, 100);
  }
  if (url.pathname === "/service/v1/search/lives") {
    const keyword = url.searchParams.get("keyword");
    return only(new Set(["keyword", "offset", "size"])) &&
      typeof keyword === "string" && keyword.trim().length > 0 && keyword.length <= 100 &&
      url.searchParams.has("offset") && uint("offset", 0, 10000) &&
      url.searchParams.has("size") && uint("size", 1, 50);
  }
  if (url.pathname === "/service/v2/search/videos") {
    const keyword = url.searchParams.get("keyword");
    const date = (key) => /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(url.searchParams.get(key) || "");
    const hasStart = url.searchParams.has("startDate");
    return only(new Set(["keyword", "offset", "size", "sort", "playTime", "startDate", "endDate"])) &&
      hasStart === url.searchParams.has("endDate") && (!hasStart || (date("startDate") && date("endDate"))) &&
      typeof keyword === "string" && keyword.trim().length > 0 && keyword.length <= 100 &&
      url.searchParams.has("offset") && uint("offset", 0, 10000) &&
      url.searchParams.has("size") && uint("size", 1, 50) &&
      ["RELEVANCE_DESC", "DATE_DESC", "PLAY_COUNT_DESC"].includes(url.searchParams.get("sort")) &&
      ["ALL", "UNDER_3_MINUTES", "MINUTES_3_TO_20", "MINUTES_20_TO_60", "HOURS_1_TO_3", "OVER_3_HOURS"]
        .includes(url.searchParams.get("playTime"));
  }
  if (url.pathname === "/service/v1/search/clips") {
    // 기간은 시작·끝을 함께(KST "YYYY-MM-DD HH:mm:ss"), 전체 기간이면 둘 다 뺀다. 치지직은 1,000개까지 준다.
    const keyword = url.searchParams.get("keyword");
    const date = (key) => /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(url.searchParams.get(key) || "");
    const hasStart = url.searchParams.has("startDate");
    return only(new Set(["keyword", "offset", "size", "sort", "startDate", "endDate"])) &&
      typeof keyword === "string" && keyword.trim().length > 0 && keyword.length <= 100 &&
      url.searchParams.has("offset") && uint("offset", 0, 1000) &&
      url.searchParams.has("size") && uint("size", 1, 50) &&
      ["RELEVANCE_DESC", "DATE_DESC", "PLAY_COUNT_DESC"].includes(url.searchParams.get("sort")) &&
      hasStart === url.searchParams.has("endDate") && (!hasStart || (date("startDate") && date("endDate")));
  }
  if (url.pathname === "/commercial/v1/subscribe/channels") {
    return only(new Set(["page", "size"])) && uint("page", 0, 10000) && uint("size", 1, 100);
  }
  if (MULTIVIEW_CHANNEL_CLIPS_RE.test(url.pathname)) {
    const clipUID = url.searchParams.get("clipUID");
    const readCount = url.searchParams.get("readCount");
    return only(new Set(["clipUID", "readCount", "filterType", "orderType", "size"])) &&
      (clipUID === null || /^[A-Za-z0-9_-]{0,64}$/.test(clipUID)) &&
      (readCount === null || /^\d{0,12}$/.test(readCount)) &&
      ["ALL", "WITHIN_SEVEN_DAYS", "WITHIN_THIRTY_DAYS"].includes(url.searchParams.get("filterType")) &&
      ["RECENT", "POPULAR"].includes(url.searchParams.get("orderType")) &&
      url.searchParams.has("size") && uint("size", 1, 50);
  }
  if (url.pathname === "/service/v1/home/recommended/clips") {
    // next 는 응답이 준 이어 받기 값(base64url, 쪽마다 약 350자씩 길어진다 → 약 50쪽까지).
    const next = url.searchParams.get("next");
    return only(new Set(["next", "filterType", "orderType"])) &&
      next !== null && /^[A-Za-z0-9_-]{0,20000}$/.test(next) &&
      ["WITHIN_1_DAY", "WITHIN_7_DAYS"].includes(url.searchParams.get("filterType")) &&
      ["RECOMMEND", "POPULAR"].includes(url.searchParams.get("orderType"));
  }
  if (MULTIVIEW_LIVE_DETAIL_RE.test(url.pathname)) return keys.length === 0;
  if (MULTIVIEW_CHANNEL_INFO_RE.test(url.pathname)) return keys.length === 0;
  return false;
}

// Following-video nextNo can exceed Number's exact integer range, so preserve its raw digits.
function preserveFollowingVideoNextNoPrecision(jsonText) {
  const source = String(jsonText);
  let result = "";
  let index = 0;
  while (index < source.length) {
    if (source[index] !== '"') {
      result += source[index];
      index += 1;
      continue;
    }

    const tokenStart = index;
    index += 1;
    let escaped = false;
    while (index < source.length) {
      const character = source[index];
      index += 1;
      if (escaped) {
        escaped = false;
      } else if (character === "\\") {
        escaped = true;
      } else if (character === '"') {
        break;
      }
    }

    const tokenEnd = index;
    let valueStart = tokenEnd;
    while (/\s/.test(source[valueStart] || "")) valueStart += 1;
    if (source[valueStart] !== ":") {
      result += source.slice(tokenStart, tokenEnd);
      continue;
    }

    let numberStart = valueStart + 1;
    while (/\s/.test(source[numberStart] || "")) numberStart += 1;
    if (source.slice(tokenStart, tokenEnd) !== '"nextNo"' || !/\d/.test(source[numberStart] || "")) {
      result += source.slice(tokenStart, tokenEnd);
      continue;
    }

    let numberEnd = numberStart;
    while (/\d/.test(source[numberEnd] || "")) numberEnd += 1;
    if (!/[\s,}]/.test(source[numberEnd] || "")) {
      result += source.slice(tokenStart, tokenEnd);
      continue;
    }
    result += source.slice(tokenStart, numberStart) + `"${source.slice(numberStart, numberEnd)}"`;
    index = numberEnd;
  }
  return result;
}

async function fetchMultiviewApi(rawUrl) {
  let url;
  try {
    url = new URL(String(rawUrl || ""));
  } catch {
    throw new Error("invalid-url");
  }
  if (
    url.origin !== MULTIVIEW_API_ORIGIN ||
    (!MULTIVIEW_API_PATHS.has(url.pathname) &&
      !MULTIVIEW_LIVE_DETAIL_RE.test(url.pathname) &&
      !MULTIVIEW_CHANNEL_VIDEOS_RE.test(url.pathname) &&
      !MULTIVIEW_CHANNEL_CLIPS_RE.test(url.pathname) &&
      !MULTIVIEW_CATEGORY_LIVES_RE.test(url.pathname) &&
      !MULTIVIEW_CHANNEL_INFO_RE.test(url.pathname)) ||
    !validMultiviewApiQuery(url)
  ) {
    throw new Error("not-allowed");
  }
  const response = await fetch(url.toString(), {
    credentials: "include",
    headers: { accept: "application/json" },
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  if (url.pathname === "/service/v2/home/following/videos") {
    const body = JSON.parse(preserveFollowingVideoNextNoPrecision(await response.text()));
    return body?.content ?? null;
  }
  return (await response.json())?.content ?? null;
}

// ── 멀티뷰(치지직 페이지 위) ────────────────────────────────────────────────
// 치지직이 응답 헤더 frame-ancestors 로 다른 출처(확장 페이지 포함)의 iframe 표시를 막았다.
// 같은 출처는 허용하므로 멀티뷰 전용 팝업 창에 치지직 라이브 탐색 페이지를 열고, 그 위에
// 시청 화면을 그린다(칸은 같은 출처 iframe). 헤더를 지우는 우회는 하지 않는다.
const MULTIVIEW_HOST_URL = "https://chzzk.naver.com/lives";
const MULTIVIEW_HOST_STORE = "cheeseMultiviewHostTabs";
const MULTIVIEW_SETUP_PAGE = "multiview.html";
// 시청 화면 스크립트. chatRecapStore·channelAffinity(Data)·multiviewSync·achievementBadgeMap·
// multiviewBadgeChat·vodChatRecentEmoji 는 치지직 페이지 content script 로 이미 들어 있어 넣지 않는다.
const MULTIVIEW_HOST_SCRIPTS = [
  "src/multiviewTheme.js",
  "src/followSectionOrder.js",
  "src/multiviewSources.js",
  "src/searchDateRange.js",
  "src/multiviewVideoSearchControls.js",
  "src/multiviewSort.js",
  "src/multiviewLayouts.js",
  "src/multiviewDiagnostics.js",
  "src/multiviewTooltip.js",
  "src/replayLocalChat.js",
  "src/transparentNick.js",
  "src/multiviewVodChat.js",
  "src/multiviewVodSync.js",
  "src/multiviewWatch.js",
];
const MULTIVIEW_SETUP_ID_RE = /^[A-Za-z0-9-]{1,64}$/;

// 시청 화면(content script)이 고르기 화면과 주고받는 구성(세션 저장소)을 읽게 한다.
try {
  chrome.storage.session.setAccessLevel?.({ accessLevel: "TRUSTED_AND_UNTRUSTED_CONTEXTS" });
} catch {}

async function readMultiviewHosts() {
  try {
    const data = await chrome.storage.session.get(MULTIVIEW_HOST_STORE);
    const hosts = data?.[MULTIVIEW_HOST_STORE];
    return hosts && typeof hosts === "object" ? hosts : {};
  } catch {
    return {};
  }
}

async function writeMultiviewHosts(hosts) {
  try {
    await chrome.storage.session.set({ [MULTIVIEW_HOST_STORE]: hosts });
  } catch {}
}

let multiviewWatchMarkupCache = "";
async function multiviewWatchMarkup() {
  if (!multiviewWatchMarkupCache) {
    const response = await fetch(chrome.runtime.getURL("multiviewWatch.html"));
    multiviewWatchMarkupCache = await response.text();
  }
  return multiviewWatchMarkupCache;
}

// 멀티뷰 탭이 받침 페이지(/lives)에 있는지. 일반 탭이라 사용자가 주소창으로 다른 곳에
// 갈 수 있다. 그때는 멀티뷰를 그 페이지 위에 세우지 않고 멀티뷰 탭 기록을 지운다.
function isMultiviewHostUrl(url) {
  try {
    const parsed = new URL(String(url || ""));
    return parsed.origin === "https://chzzk.naver.com" && parsed.pathname.replace(/\/+$/, "") === "/lives";
  } catch {
    return false;
  }
}

// 새 탭이 아직 처음 주소를 불러오기 전. 파이어폭스는 새 탭을 about:blank 로 먼저 '로드 완료'
// 라고 알린다. 이때 '다른 페이지로 떠났다' 고 보고 기록을 지우면 정작 /lives 로드가 끝났을 때
// 화면을 세우지 않았다(파이어폭스에서 /lives 가 그대로였다).
function isPendingHostTab(tab) {
  const url = String(tab?.url || "");
  return !!tab && (url === "" || url === "about:blank");
}

async function injectMultiviewHost(tabId, info) {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab) return false;
  if (isPendingHostTab(tab)) return false;
  if (!isMultiviewHostUrl(tab?.url)) {
    const hosts = await readMultiviewHosts();
    if (hosts[tabId]) {
      delete hosts[tabId];
      await writeMultiviewHosts(hosts);
    }
    return false;
  }
  const markup = await multiviewWatchMarkup();
  await chrome.scripting.executeScript({ target: { tabId }, files: ["src/multiviewHostBoot.js"] });
  const [mounted] = await chrome.scripting.executeScript({
    target: { tabId },
    func: (html, hostInfo) => globalThis.CheeseMultiviewHostBoot?.mount(html, hostInfo) === true,
    args: [markup, { setupId: info.setupId, theme: info.theme }],
  });
  // 이미 세운 문서면(같은 문서에 두 번 불림) 스크립트를 다시 넣지 않는다.
  if (mounted?.result !== true) return false;
  await chrome.scripting.executeScript({ target: { tabId }, files: MULTIVIEW_HOST_SCRIPTS });
  return true;
}

// ⚠ 팝업 창(type: popup)은 macOS 에서 화면 밖·뒤에 떠 보이지 않는 일이 있었다(소리만 났다).
//   고르기 화면 옆에 일반 새 탭으로 연다.
//
// 멀티뷰 탭은 여러 개 열 수 있다(2026-10-19, 탭마다 최대 9채널). 탭마다 구성 id 가 따로라 서로 덮어쓰지
// 않는다. 이미 열린 탭을 다시 쓰는 경우는 두 가지뿐이다:
//   - 같은 구성 id: 그 탭의 '고르기 화면 열기' 로 들어와 고친 구성 → 그 탭을 새 구성으로 다시 연다
//   - reuseTabId: 고르기 화면의 안내 창에서 '기존 멀티뷰 바꾸기' 를 골랐다
// 같은 채널이 두 탭에서 재생되는 것(소리 겹침·시청자 2명)은 고르기 화면·채널 관리가 미리 알린다.
const MULTIVIEW_SETUP_PREFIX = "cheeseMultiviewSetup:";

// 살아 있는 멀티뷰 탭들(닫혔거나 다른 페이지로 떠난 탭 기록은 hosts 에서 지운다).
async function liveMultiviewHostTabs(hosts) {
  const tabs = [];
  for (const id of Object.keys(hosts)) {
    const tab = await chrome.tabs.get(Number(id)).catch(() => null);
    if (tab && (isMultiviewHostUrl(tab.url) || isPendingHostTab(tab))) tabs.push(tab);
    else delete hosts[id];
  }
  return tabs;
}

async function reuseMultiviewHost(tab, hosts, setupId, theme) {
  const previous = hosts[tab.id] || {};
  // 예전 구성이 연 치지직 채팅 독립 창은 새 구성과 맞지 않는다.
  for (const windowId of Array.isArray(previous.children) ? previous.children : [])
    chrome.windows.remove(windowId).catch(() => {});
  hosts[tab.id] = { setupId, theme: theme === "dark" ? "dark" : "light", windowId: tab.windowId, children: [] };
  await writeMultiviewHosts(hosts);
  if (previous.setupId && previous.setupId !== setupId)
    chrome.storage.session.remove(MULTIVIEW_SETUP_PREFIX + previous.setupId).catch(() => {});
  await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
  await chrome.tabs.update(tab.id, { active: true });
  // about:blank 는 /lives 첫 이동 중이다. 여기서 reload 하면 이동을 취소할 수 있다.
  // 로드가 끝나면 onUpdated 가 최신 구성으로 화면을 세운다.
  if (!isPendingHostTab(tab)) await chrome.tabs.reload(tab.id);
  return { windowId: tab.windowId, tabId: tab.id, reused: true };
}

// 실행 중인 멀티뷰 탭들(고르기 화면이 같은 구성·겹치는 채널을 확인할 때 쓴다).
async function runningMultiviewHosts() {
  const hosts = await readMultiviewHosts();
  const tabs = await liveMultiviewHostTabs(hosts);
  await writeMultiviewHosts(hosts); // 닫혔거나 떠난 탭 기록은 지운다
  return tabs.map((tab) => ({
    tabId: tab.id,
    windowId: tab.windowId,
    setupId: hosts[tab.id]?.setupId || "",
    incognito: tab.incognito === true,
  }));
}

// 다른 멀티뷰 탭들이 보고 있는 채널(같은 채널을 또 넣으려 할 때 알린다). [{ channelId, channelName }]
async function otherMultiviewChannels(exceptTabId) {
  const hosts = await readMultiviewHosts();
  const tabs = await liveMultiviewHostTabs(hosts);
  const keys = tabs.filter((tab) => tab.id !== exceptTabId && hosts[tab.id]?.setupId)
    .map((tab) => MULTIVIEW_SETUP_PREFIX + hosts[tab.id].setupId);
  if (!keys.length) return [];
  const data = await chrome.storage.session.get(keys).catch(() => ({}));
  const seen = new Map();
  for (const key of keys) {
    for (const entry of Array.isArray(data?.[key]?.chosen) ? data[key].chosen : []) {
      const channelId = String(entry?.channelId || "").toLowerCase();
      if (channelId && !seen.has(channelId)) seen.set(channelId, String(entry?.channelName || "").slice(0, 100));
    }
  }
  return [...seen].map(([channelId, channelName]) => ({ channelId, channelName }));
}

// 다시 불러오지 않고 그 멀티뷰 탭으로 옮긴다.
async function focusMultiviewHost(tabId) {
  const hosts = await readMultiviewHosts();
  if (!hosts[tabId]) throw new Error("not-multiview-host");
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab || (!isMultiviewHostUrl(tab.url) && !isPendingHostTab(tab)))
    throw new Error("not-multiview-host");
  await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
  await chrome.tabs.update(tab.id, { active: true });
  return { tabId: tab.id, windowId: tab.windowId };
}

// 확장 페이지를 일반 창에 연다(없으면 새 일반 창). 시크릿 탭에서 확장 페이지로 가면 ERR_BLOCKED_BY_CLIENT.
// 채팅 투표 창(chatPoll.html). 탭·창 종류마다 하나. 서비스 워커가 잠들면 기록이 사라지므로
// 창 목록에서 주소로 다시 찾는다.
// OBS 창은 종류별로 따로 띄울 수 있다(&kind=poll|raffle, 없으면 마지막에 시작한 쪽을 따라감).
function chatPollObsBase(tabId) {
  return chrome.runtime.getURL(`chatPoll.html?tab=${tabId}&view=obs`);
}

function isChatPollObsUrl(url, tabId) {
  const base = chatPollObsBase(tabId);
  return url === base || String(url || "").startsWith(`${base}&kind=`);
}

// newKind: 리모컨을 새로 열 때 그 만들기 화면부터(OBS 조작 줄 '새 투표·새 추첨'). 리모컨은 열자마자 주소에서 지운다.
// focus: false 면 뒤쪽에 띄우고(치지직 탭의 포커스를 빼앗지 않게), 이미 열려 있으면 앞으로 가져오지도 않는다.
// 돌려주는 값: 새로 열었으면 true, 이미 열려 있었으면 false.
async function openChatPollWindow(tabId, view, kind = "", newKind = "", { focus = true } = {}) {
  const obsKind = kind === "poll" || kind === "raffle" || (kind === "talk" && view === "obs") ? `&kind=${kind}` : "";
  const path = `chatPoll.html?tab=${tabId}${view === "obs" ? `&view=obs${obsKind}` : ""}`;
  const url = chrome.runtime.getURL(path);
  const tabs = await chrome.tabs.query({ url: chrome.runtime.getURL("chatPoll.html*") }).catch(() => []);
  // 리모컨은 주소 끝에 &new= 가 붙었다가 지워지므로 앞부분으로도 찾는다.
  const open = tabs.find((tab) => tab.url === url || (view !== "obs" && String(tab.url || "").startsWith(`${url}&new=`)));
  if (open) {
    if (focus) await chrome.windows.update(open.windowId, { focused: true }).catch(() => {});
    return false;
  }
  const newParam = view !== "obs" && (newKind === "poll" || newKind === "raffle" || newKind === "ladder" || newKind === "timer") ? `&new=${newKind}` : "";
  // OBS 창 높이는 창이 처음 그릴 때 내용에 맞춘다.
  // 창 크기 고르기(작게·크게·직접)는 리모컨에서 뺐다: 늘 '보통' 너비로 열고, 내용 크기는 OBS 조작 줄에서 바꾼다.
  const obsSize = { width: 600, height: 380 };
  // 리모컨: 지난번에 닫을 때의 크기·자리(리모컨 창이 기록)로 연다. 화면 밖이면 브라우저가 화면 안으로 옮긴다.
  // 기록이 없으면 넉넉하게(1100×880 — 넓으면 세 열), 화면이 작으면 지금 브라우저 창 크기를 넘지 않게 줄인다.
  let controlBounds = { width: 1100, height: 880 };
  if (view !== "obs") {
    const saved = (await chrome.storage.local.get(CHAT_POLL_CONTROL_BOUNDS_KEY).catch(() => ({})))?.[CHAT_POLL_CONTROL_BOUNDS_KEY];
    const bounds = normalizeChatPollControlBounds(saved);
    if (bounds) controlBounds = bounds;
    else {
      const last = await chrome.windows.getLastFocused().catch(() => null);
      if (last?.width && last?.height) {
        controlBounds = { width: Math.max(760, Math.min(controlBounds.width, last.width)), height: Math.max(600, Math.min(controlBounds.height, last.height)) };
      }
    }
  }
  const createData = {
    url: newParam ? `${url}${newParam}` : url,
    type: "popup",
    focused: focus,
    ...(view === "obs" ? obsSize : controlBounds),
  };
  // focused:false 나 자리 값을 받지 않는 브라우저면 그 값을 빼고 다시 연다.
  try {
    await chrome.windows.create(createData);
  } catch {
    const { focused, ...noFocus } = createData;
    try {
      await chrome.windows.create(noFocus);
    } catch {
      const { left, top, ...plain } = noFocus;
      await chrome.windows.create(plain);
    }
  }
  return true;
}

// 리모컨 창 크기·자리(chatPollPage.js 가 기록). 보는 동안의 상태라 설정 내보내기에 넣지 않는다.
const CHAT_POLL_CONTROL_BOUNDS_KEY = "cheeseChatPollControlBounds";
function normalizeChatPollControlBounds(raw) {
  if (!raw || typeof raw !== "object") return null;
  const width = Math.round(Number(raw.width));
  const height = Math.round(Number(raw.height));
  if (!(width >= 480 && height >= 360)) return null;
  const out = { width: Math.min(3840, width), height: Math.min(2160, height) };
  const left = Math.round(Number(raw.left));
  const top = Math.round(Number(raw.top));
  if (Number.isFinite(left) && Number.isFinite(top) && Math.abs(left) < 20000 && Math.abs(top) < 20000) {
    out.left = left;
    out.top = top;
  }
  return out;
}

// 사이드바 '확장 바로가기'가 여는 페이지(content.js SIDEBAR_SHORTCUT_PAGES 와 같은 id, 멀티뷰 제외).
const SIDEBAR_SHORTCUT_PATHS = {
  playlist: "playlist.html",
  abLoop: "abLoop.html",
  chatRecap: "chatRecap.html",
  chatArchive: "chatArchive.html",
  chatBlock: "chatBlock.html",
  logPower: "logPowerStats.html",
  supportStats: "supportStats.html",
  watchTime: "watchTime.html",
  settings: "settings.html?view=tab",
};

async function openExtensionPageInNormalWindow(url) {
  const windows = await chrome.windows.getAll({ windowTypes: ["normal"] }).catch(() => []);
  const normal = windows.filter((win) => !win.incognito)
    .sort((a, b) => Number(b.focused) - Number(a.focused))[0];
  if (normal) {
    await chrome.tabs.create({ url, windowId: normal.id, active: true });
    await chrome.windows.update(normal.id, { focused: true }).catch(() => {});
    return;
  }
  await chrome.windows.create({ url, focused: true });
}

// 시청 화면을 시크릿 창에 연다. 시크릿에서 연 고르기 화면은 일반 창에 있다(시크릿 탭에서는 확장 페이지가
// 열리지 않는다) → 열린 시크릿 창(초점 있는 것 먼저)에 새 탭, 없으면 새 시크릿 창.
async function createIncognitoHostTab() {
  if (!(await chrome.extension.isAllowedIncognitoAccess())) throw new Error("incognito-not-allowed");
  const windows = await chrome.windows.getAll({ windowTypes: ["normal"] }).catch(() => []);
  const target = windows.filter((win) => win.incognito)
    .sort((a, b) => Number(b.focused) - Number(a.focused))[0];
  if (target) {
    const tab = await chrome.tabs.create({ url: MULTIVIEW_HOST_URL, active: true, windowId: target.id });
    await chrome.windows.update(target.id, { focused: true }).catch(() => {});
    return tab;
  }
  const win = await chrome.windows.create({ url: MULTIVIEW_HOST_URL, incognito: true, focused: true });
  return win?.tabs?.[0] || null;
}

async function openMultiviewHost(setupId, theme, openerTab, reuseTabId = null, incognito = false) {
  const existingHosts = await readMultiviewHosts();
  const live = await liveMultiviewHostTabs(existingHosts);
  // 같은 구성(그 탭에서 고치는 중)은 그 탭의 모드 그대로 다시 연다. '기존 멀티뷰 바꾸기' 는 같은 모드
  // (일반/시크릿)일 때만 — 다르면 새로 연다(시크릿 멀티뷰를 일반 창 구성으로 바꾸지 않는다).
  const existing = live.find((tab) => existingHosts[tab.id]?.setupId === setupId) ||
    (Number.isInteger(reuseTabId)
      ? live.find((tab) => tab.id === reuseTabId && !!tab.incognito === incognito)
      : null);
  if (existing) return reuseMultiviewHost(existing, existingHosts, setupId, theme);
  await writeMultiviewHosts(existingHosts); // 닫혔거나 떠난 탭 기록은 지운다
  // 고르기 화면 자체가 시크릿 창에 있으면(파이어폭스는 사설 창에 확장 페이지를 띄운다) 그 옆에 연다.
  const tab = incognito && !openerTab?.incognito
    ? await createIncognitoHostTab()
    : await chrome.tabs.create({
      url: MULTIVIEW_HOST_URL,
      active: true,
      ...(Number.isInteger(openerTab?.windowId) ? { windowId: openerTab.windowId } : {}),
      ...(Number.isInteger(openerTab?.index) ? { index: openerTab.index + 1 } : {}),
    });
  const tabId = tab?.id;
  if (!Number.isInteger(tabId)) throw new Error("no-tab");
  const hosts = await readMultiviewHosts();
  hosts[tabId] = { setupId, theme: theme === "dark" ? "dark" : "light", windowId: tab.windowId, children: [] };
  await writeMultiviewHosts(hosts);
  // 저장 전에 로드가 끝났을 수 있다(그 경우 onUpdated 를 놓친다).
  const loaded = await chrome.tabs.get(tabId).catch(() => null);
  if (loaded?.status === "complete") injectMultiviewHost(tabId, hosts[tabId]).catch(() => {});
  return { windowId: tab.windowId, tabId };
}

// 멀티뷰 탭의 탭 음소거가 바뀌면(브라우저 탭 스피커 아이콘·칸 플레이어 '탭 음소거' 버튼 포함)
// 시청 화면 볼륨 패널·헤더가 따라가게 알린다.
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (!changeInfo.mutedInfo) return;
  readMultiviewHosts().then((hosts) => {
    if (!hosts[tabId]) return;
    chrome.tabs.sendMessage(tabId, {
      type: "MULTIVIEW_HOST_TAB_MUTED",
      muted: changeInfo.mutedInfo.muted === true,
    }).catch(() => {});
  });
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status !== "complete") return;
  readMultiviewHosts().then((hosts) => {
    const info = hosts[tabId];
    if (info) injectMultiviewHost(tabId, info).catch(() => {});
  });
});

chrome.tabs.onRemoved.addListener((tabId) => {
  readMultiviewHosts().then((hosts) => {
    if (!hosts[tabId]) return;
    const setupId = hosts[tabId].setupId;
    delete hosts[tabId];
    // 닫힌 탭의 구성 저장값도 지운다(세션 저장소에 쌓이지 않게).
    if (setupId) chrome.storage.session.remove(MULTIVIEW_SETUP_PREFIX + setupId).catch(() => {});
    return writeMultiviewHosts(hosts);
  });
});

// 멀티뷰가 열어 둔 창(치지직 채팅 독립 창)이 닫히면 그 멀티뷰 탭에 알린다.
chrome.windows.onRemoved.addListener((windowId) => {
  readMultiviewHosts().then((hosts) => {
    let changed = false;
    for (const [tabId, info] of Object.entries(hosts)) {
      if (!info?.children?.includes(windowId)) continue;
      info.children = info.children.filter((id) => id !== windowId);
      changed = true;
      chrome.tabs.sendMessage(Number(tabId), { type: "MULTIVIEW_HOST_WINDOW_REMOVED", windowId })
        .catch(() => {});
    }
    if (changed) return writeMultiviewHosts(hosts);
  });
});

const clampWindowSize = (value, fallback) =>
  Number.isInteger(value) && value >= 200 && value <= 4000 ? value : fallback;

// 시청 화면(치지직 페이지의 content script)이 부탁하는 탭·창 조작. 그 멀티뷰 탭이 연 창과
// 치지직·고르기 화면 주소만 다룬다.
async function handleMultiviewHostApi(message, sender) {
  const hostTabId = sender?.tab?.id;
  const hosts = await readMultiviewHosts();
  const host = Number.isInteger(hostTabId) ? hosts[hostTabId] : null;
  if (!host) throw new Error("not-multiview-host");
  const args = message.args && typeof message.args === "object" ? message.args : {};
  const children = Array.isArray(host.children) ? host.children : [];
  const ownWindow = (windowId) => Number.isInteger(windowId) && children.includes(windowId);
  switch (message.op) {
    case "windows.create": {
      const url = String(args.url || "");
      if (!url.startsWith("https://chzzk.naver.com/")) throw new Error("invalid-url");
      const win = await chrome.windows.create({
        url,
        type: "popup",
        // 시크릿 창의 멀티뷰가 여는 채팅 창도 시크릿으로(아니면 일반 창 로그인으로 뜬다).
        ...(sender?.tab?.incognito ? { incognito: true } : {}),
        width: clampWindowSize(args.width, 420),
        height: clampWindowSize(args.height, 760),
      });
      host.children = [...children, win.id];
      await writeMultiviewHosts(hosts);
      return { id: win.id, tabs: (win.tabs || []).map((tab) => ({ id: tab.id })) };
    }
    case "windows.remove":
      if (!ownWindow(args.windowId)) throw new Error("not-owned");
      await chrome.windows.remove(args.windowId);
      return true;
    case "windows.focus":
      if (!ownWindow(args.windowId)) throw new Error("not-owned");
      await chrome.windows.update(args.windowId, { focused: true });
      return true;
    case "tabs.update": {
      const url = String(args.url || "");
      if (!url.startsWith("https://chzzk.naver.com/")) throw new Error("invalid-url");
      const tab = await chrome.tabs.get(args.tabId);
      if (!ownWindow(tab?.windowId)) throw new Error("not-owned");
      await chrome.tabs.update(args.tabId, { url });
      return true;
    }
    case "setup.open": {
      const base = chrome.runtime.getURL(MULTIVIEW_SETUP_PAGE);
      let href = String(args.href || "");
      if (!href.startsWith(base)) throw new Error("invalid-url");
      // 시크릿 창의 멀티뷰에서 고치러 가면 고르기 화면에도 시크릿에서 왔다고 남긴다.
      if (sender?.tab?.incognito) {
        const url = new URL(href);
        url.searchParams.set("incognito", "1");
        href = url.toString();
      }
      const tabs = await chrome.tabs.query({ url: `${base}*` });
      const found = tabs.find((tab) => Number.isInteger(tab.id));
      if (found) {
        await chrome.tabs.update(found.id, { url: href, active: true });
        if (Number.isInteger(found.windowId)) await chrome.windows.update(found.windowId, { focused: true });
        return true;
      }
      // 시크릿 탭에서는 확장 페이지가 열리지 않으므로(ERR_BLOCKED_BY_CLIENT) 일반 창에 연다.
      if (sender?.tab?.incognito) {
        await openExtensionPageInNormalWindow(href);
        return true;
      }
      await chrome.tabs.create({ url: href });
      return true;
    }
    // 탭 음소거(브라우저 탭 소리 출력). 이 멀티뷰 탭 자신만 다룬다.
    case "tab.mute": {
      if (args.action === "set") {
        const tab = await chrome.tabs.update(hostTabId, { muted: args.muted === true });
        return { muted: tab?.mutedInfo?.muted === true };
      }
      const tab = await chrome.tabs.get(hostTabId);
      return { muted: tab?.mutedInfo?.muted === true };
    }
    // 다른 멀티뷰 탭들이 보고 있는 채널(채널 관리에서 같은 채널을 넣으려 하면 알린다).
    case "others.channels":
      return otherMultiviewChannels(hostTabId);
    // 시청 화면(content script)의 구성 읽기·쓰기. 파이어폭스는 content script 가 세션 저장소를
    // 읽지 못한다(setAccessLevel 미지원). 이 탭 자신의 구성 id 만 다룬다.
    case "setup.get": {
      const key = MULTIVIEW_SETUP_PREFIX + host.setupId;
      return (await chrome.storage.session.get(key))?.[key] ?? null;
    }
    case "setup.set": {
      const setup = args.setup;
      if (!setup || typeof setup !== "object" || Array.isArray(setup) ||
          // 기본 배치는 9채널, 내 배치는 16채널까지.
          !Array.isArray(setup.chosen) || setup.chosen.length > 16 ||
          JSON.stringify(setup).length > 65536) throw new Error("invalid-setup");
      await chrome.storage.session.set({ [MULTIVIEW_SETUP_PREFIX + host.setupId]: setup });
      return true;
    }
    default:
      throw new Error("unknown-op");
  }
}

// ── 시청 시간 기록(src/watchTimeStore.js 형식) ──────────────────────────────
// 탭·멀티뷰 칸마다 내용 스크립트가 1분마다 모은 초를 보낸다. 여러 곳이 같은 날짜 키를
// 동시에 고치면 서로 덮어쓰므로 여기서 한 줄로 세워 더한다. 형식은 키 모양만 확인하고
// 초를 더하기만 한다(저장 형식은 watchTimeStore.js 가 정한다).
// 받은 것은 잠깐 모아 한 번에 쓴다 — 저장할 때마다 바뀐 값이 열린 탭마다 전달된다.
const WATCH_TIME_SHARD_RE = /^cheeseWatchTime:\d{4}-\d{2}-\d{2}$/;
const WATCH_TIME_KEY_RE = /^[0-9a-z-]{1,10}\|[0-9a-f]{32}\|[lvr]$/;
const WATCH_TIME_FLUSH_MS = 5000;
const WATCH_TIME_DAYS_KEY = "cheeseWatchTimeDays";
const watchTimePending = new Map(); // shard → Map(key → 초)
let watchTimeFlushTimer = 0;
let watchTimeWriting = Promise.resolve();

function flushWatchTime() {
  watchTimeFlushTimer = 0;
  if (!watchTimePending.size) return watchTimeWriting;
  const batch = new Map(watchTimePending);
  watchTimePending.clear();
  watchTimeWriting = watchTimeWriting.catch(() => {}).then(async () => {
    const shards = [...batch.keys()];
    const data = await chrome.storage.local.get([...shards, WATCH_TIME_DAYS_KEY]);
    const next = {};
    // 기록한 날짜 목록. 읽는 쪽이 저장소 전체(get(null))를 읽지 않게 한다.
    const days = new Set(Array.isArray(data[WATCH_TIME_DAYS_KEY]) ? data[WATCH_TIME_DAYS_KEY] : []);
    const dayCount = days.size;
    for (const shard of shards) days.add(shard.slice("cheeseWatchTime:".length));
    if (days.size !== dayCount) next[WATCH_TIME_DAYS_KEY] = [...days].sort();
    for (const [shard, entries] of batch) {
      const current = data[shard] && typeof data[shard] === "object" ? data[shard] : {};
      for (const [key, seconds] of entries) {
        current[key] = Math.round(((Number(current[key]) || 0) + seconds) * 10) / 10;
      }
      next[shard] = current;
    }
    await chrome.storage.local.set(next);
  });
  return watchTimeWriting;
}

// channelId 를 비우면 전부 지운다.
function deleteWatchTime(channelId) {
  // 아직 쓰지 않은 것 중 지울 대상만 버린다(다른 채널 것은 남긴다).
  for (const [shard, entries] of watchTimePending) {
    for (const key of entries.keys()) {
      if (!channelId || key.split("|")[1] === channelId) entries.delete(key);
    }
    if (!entries.size) watchTimePending.delete(shard);
  }
  watchTimeWriting = watchTimeWriting.catch(() => {}).then(async () => {
    const index = await chrome.storage.local.get(WATCH_TIME_DAYS_KEY);
    const days = Array.isArray(index[WATCH_TIME_DAYS_KEY]) ? index[WATCH_TIME_DAYS_KEY] : [];
    const shards = days.map((day) => `cheeseWatchTime:${day}`);
    if (!channelId) {
      await chrome.storage.local.remove([...shards, WATCH_TIME_DAYS_KEY]);
      return;
    }
    const data = await chrome.storage.local.get(shards);
    const next = {};
    const emptied = [];
    for (const shard of shards) {
      const current = data[shard];
      if (!current || typeof current !== "object") continue;
      const kept = Object.fromEntries(
        Object.entries(current).filter(([key]) => key.split("|")[1] !== channelId),
      );
      if (Object.keys(kept).length === Object.keys(current).length) continue;
      if (Object.keys(kept).length) next[shard] = kept;
      else emptied.push(shard);
    }
    if (emptied.length) {
      next[WATCH_TIME_DAYS_KEY] = days.filter((day) => !emptied.includes(`cheeseWatchTime:${day}`));
      await chrome.storage.local.remove(emptied);
    }
    if (Object.keys(next).length) await chrome.storage.local.set(next);
  });
  return watchTimeWriting;
}

function addWatchTime(entries) {
  let added = 0;
  for (const entry of Array.isArray(entries) ? entries : []) {
    const seconds = Number(entry?.seconds);
    if (!WATCH_TIME_SHARD_RE.test(entry?.shard) || !WATCH_TIME_KEY_RE.test(entry?.key) ||
        !(seconds > 0) || seconds > 3600) continue;
    let shard = watchTimePending.get(entry.shard);
    if (!shard) watchTimePending.set(entry.shard, (shard = new Map()));
    shard.set(entry.key, (shard.get(entry.key) || 0) + seconds);
    added++;
  }
  if (added && !watchTimeFlushTimer) {
    watchTimeFlushTimer = setTimeout(flushWatchTime, WATCH_TIME_FLUSH_MS);
  }
  return added;
}

// 배경의 fetch 는 일반 창 쿠키(일반 창 로그인 계정)로 나간다. 시크릿 탭이 부탁하면 시크릿 쪽 로그인과
// 상관없이 일반 계정으로 동작하므로, 일반 계정을 바꾸거나 일반 계정 것을 보여 주는 요청은 시크릿 탭에서
// 받지 않는다. 공개 정보(검색·클립·재생목록 정보)는 계정과 무관해 그대로 둔다.
//   - 통나무파워: 시크릿 탭에 일반 계정의 '적립 중' 이 뜨고(비로그인인데 '0 적립 중'), 시크릿 탭이 보낸
//     기준값으로 일반 계정 추적을 시작해 기록이 틀어질 수 있었다.
//   - 스튜디오 '내가 만든 클립' 목록·삭제(탭에서 실패하면 배경이 다시 시도): 일반 계정 클립을 보여 주고 지운다.
//   - 클립 보관함 '팔로잉 채널 좋아요 가져오기': 일반 계정 팔로잉으로 보관함에 기록한다.
const INCOGNITO_BLOCKED_MESSAGES = new Set([
  "START_LOG_POWER_WATCH_REWARD_TRACKING",
  "GET_LOG_POWER_WATCH_REWARD_STATUS",
  "CHEESE_LOG_POWER_CLAIMED",
  "GET_LOG_POWER_BALANCES",
  "LP_AWAITING",
  "LP_RECONCILE",
  "LP_WRITE",
  "CHEESE_SEARCH_FETCH_MAKE_CLIPS",
  "CHEESE_SEARCH_DELETE_MAKE_CLIP",
  "CHEESE_CLIP_VAULT_IMPORT_FOLLOWING_LIKES",
  "CHEESE_CLIP_VAULT_RETRY_FOLLOWING_LIKES",
]);
const INCOGNITO_BLOCKED_ERROR = "시크릿 창에서는 사용할 수 없는 기능입니다.";

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message) {
    return false;
  }

  if (sender?.tab?.incognito === true && INCOGNITO_BLOCKED_MESSAGES.has(message.type)) {
    sendResponse?.({
      ok: false,
      success: false,
      status: null,
      reason: "incognito",
      error: INCOGNITO_BLOCKED_ERROR,
    });
    return false;
  }

  // 채팅 투표: 치지직 탭(chatPoll.js)이 조작 창·OBS 창을 열어 달라고 한다. 창은 그 탭 번호를 들고
  // 상태를 받고 명령을 보낸다. 같은 탭·같은 창이 열려 있으면 새로 열지 않고 앞으로 가져온다.
  // 조작 창을 닫은 뒤 치지직 탭이 묻는다: 이 탭의 OBS 결과 창이 열려 있는지 / 닫아 달라.
  if (message.type === "chatPoll:obsOpen" || message.type === "chatPoll:closeObs") {
    if (!/^https:\/\/chzzk\.naver\.com\//.test(String(sender?.url || "")) || !sender?.tab?.id) return false;
    const tabId = sender.tab.id;
    void chrome.tabs
      .query({ url: chrome.runtime.getURL("chatPoll.html*") })
      .catch(() => [])
      .then(async (tabs) => {
        // 투표용·추첨용 OBS 창을 모두 센다(닫을 때도 모두). kind 를 주면 그 종류 창만(끝난 쪽만 닫기).
        const kind = message.kind === "poll" || message.kind === "raffle" ? message.kind : "";
        // 추첨은 따로 연 목록 창(&kind=raffle&list=…)도 그 종류로 센다(⚠ 예전에는 닫을 때 남았다).
        const kindUrl = `${chatPollObsBase(tabId)}&kind=${kind}`;
        const open = tabs.filter((tab) =>
          kind ? String(tab.url || "") === kindUrl || String(tab.url || "").startsWith(`${kindUrl}&`) : isChatPollObsUrl(tab.url, tabId));
        if (message.type === "chatPoll:closeObs") {
          await Promise.all(open.map((tab) => chrome.tabs.remove(tab.id).catch(() => {})));
        }
        sendResponse({ open: open.length > 0 });
      });
    return true;
  }

  // 채팅창 위 'OBS 창이 가려져 있습니다' 안내의 'OBS 창 앞으로': 그 치지직 탭의 OBS 창만 앞으로 가져온다.
  if (message.type === "chatPoll:focusObs") {
    if (!/^https:\/\/chzzk\.naver\.com\//.test(String(sender?.url || "")) || !sender?.tab?.id || !Array.isArray(message.tabs)) return false;
    const tabId = sender.tab.id;
    void (async () => {
      for (const id of message.tabs.filter(Number.isInteger).slice(0, 20)) {
        const tab = await chrome.tabs.get(id).catch(() => null);
        if (!tab || !isChatPollObsUrl(tab.url, tabId)) continue;
        const win = await chrome.windows.get(tab.windowId).catch(() => null);
        if (win) await chrome.windows.update(win.id, { focused: true, ...(win.state === "minimized" ? { state: "normal" } : {}) }).catch(() => {});
      }
    })();
    return false;
  }

  // OBS 창 가려짐 안내 전에 그 OBS 창들이 아직 있는지 본다(콘텐츠 스크립트는 탭 닫힘을 모른다).
  // 창을 닫으면 visibilitychange(숨김)가 먼저 오고, 닫히며 보내는 '보임' 알림은 치지직 탭까지 못 가는 때가 있다.
  if (message.type === "chatPoll:obsAlive") {
    if (!/^https:\/\/chzzk\.naver\.com\//.test(String(sender?.url || "")) || !sender?.tab?.id || !Array.isArray(message.tabs)) return false;
    const tabId = sender.tab.id;
    void (async () => {
      const alive = [];
      for (const id of message.tabs.filter(Number.isInteger).slice(0, 20)) {
        const tab = await chrome.tabs.get(id).catch(() => null);
        if (tab && isChatPollObsUrl(tab.url, tabId)) alive.push(id);
      }
      sendResponse({ ok: true, alive });
    })();
    return true;
  }

  // OBS 창 조작 줄 '새 투표·새 추첨'·'리모컨'인데 리모컨이 없을 때: 그 치지직 탭의 리모컨을 만들기 화면으로 연다(확장 페이지만).
  if (message.type === "chatPoll:openControl") {
    if (!String(sender?.url || "").startsWith(chrome.runtime.getURL("chatPoll.html")) || !Number.isInteger(message.tab)) return false;
    // form: 새 투표·새 추첨이면 그 만들기 화면부터, 아니면('리모컨' 단추) 그냥 연다.
    void openChatPollWindow(message.tab, "control", "", message.kind === "ladder" || message.kind === "timer" ? message.kind : message.form === false ? "" : message.kind === "raffle" ? "raffle" : "poll");
    return false;
  }

  // 채팅 프로필 팝업 '대화하기'·'대화에 넣기': 대화 OBS 창만 맨 앞으로 띄운다(열려 있으면 앞으로 가져온다 — 넣은 사람이
  // 바로 보이게). 리모컨은 열지 않는다(리모컨이 없으면 대화 OBS 창이 읽어 주기를 맡는다).
  if (message.type === "chatPoll:talkOpen") {
    if (!/^https:\/\/chzzk\.naver\.com\//.test(String(sender?.url || "")) || !sender?.tab?.id) return false;
    void openChatPollWindow(sender.tab.id, "obs", "talk").catch(() => {});
    return false;
  }

  if (message.type === "chatPoll:open") {
    if (!/^https:\/\/chzzk\.naver\.com\//.test(String(sender?.url || "")) || !sender?.tab?.id) return false;
    void openChatPollWindow(sender.tab.id, message.view === "obs" ? "obs" : "control", message.kind);
    return false;
  }

  // 사이드바 '확장 바로가기' 메뉴. 정해 둔 페이지만 연다(주소를 받지 않는다). 시크릿 탭에서는 확장 페이지가
  // 열리지 않으므로(ERR_BLOCKED_BY_CLIENT) 일반 창에 연다. 멀티뷰는 MULTIVIEW_OPEN_SETUP 을 쓴다.
  if (message.type === "SIDEBAR_SHORTCUT_OPEN") {
    if (!/^https:\/\/chzzk\.naver\.com\//.test(String(sender?.url || ""))) return false;
    const page = String(message.page || "");
    if (!Object.hasOwn(SIDEBAR_SHORTCUT_PATHS, page)) return false;
    const path = SIDEBAR_SHORTCUT_PATHS[page];
    const url = chrome.runtime.getURL(path);
    (sender?.tab?.incognito
      ? openExtensionPageInNormalWindow(url)
      : chrome.tabs.create({ url, active: true, ...(Number.isInteger(sender?.tab?.index) ? { index: sender.tab.index + 1 } : {}) }))
      .then(() => sendResponse?.({ ok: true }))
      .catch((error) => sendResponse?.({ ok: false, reason: String(error?.message || error) }));
    return true;
  }

  // 시크릿 탭의 사이드바 '멀티뷰'. 시크릿 탭에서 고르기 화면(확장 페이지)으로 바로 가면
  // ERR_BLOCKED_BY_CLIENT 라 일반 창에 열고, 시크릿에서 왔다고 표시한다(시청 화면은 시크릿 창).
  if (message.type === "MULTIVIEW_OPEN_SETUP") {
    if (!/^https:\/\/chzzk\.naver\.com\//.test(String(sender?.url || ""))) return false;
    const url = chrome.runtime.getURL(
      sender?.tab?.incognito ? `${MULTIVIEW_SETUP_PAGE}?incognito=1` : MULTIVIEW_SETUP_PAGE,
    );
    (sender?.tab?.incognito
      ? openExtensionPageInNormalWindow(url)
      : chrome.tabs.create({ url, active: true }))
      .then(() => sendResponse?.({ ok: true }))
      .catch((error) => sendResponse?.({ ok: false, reason: String(error?.message || error) }));
    return true;
  }

  if (message.type === "PLAYLIST_PLAY") {
    // 편집 페이지는 새 탭, 치지직 탭(패널·담기 팝오버)은 inTab 이면 자기 탭을 옮긴다.
    const tabId = message.inTab === true ? sender?.tab?.id : undefined;
    playPlaylist(message.listId, message.index, tabId, { shuffle: message.shuffle === true })
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => sendResponse({ ok: false, reason: String(error?.message || error) }));
    return true;
  }

  if (message.type === "PLAYLIST_SESSION") {
    // 치지직 탭의 content 만. 자기 탭 세션만 읽고 쓴다.
    const tabId = sender?.tab?.id;
    if (!Number.isInteger(tabId)) return false;
    const op = String(message.op || "get");
    mutatePlaylistSessions((sessions) => {
      if (op === "clear") {
        delete sessions[tabId];
        return null;
      }
      const current = sessions[tabId] || null;
      if (op === "set") {
        const patch = message.session && typeof message.session === "object" ? message.session : {};
        const next = { ...(current || {}) };
        if (typeof patch.listId === "string") next.listId = patch.listId;
        if (Number.isInteger(patch.index) && patch.index >= 0) next.index = patch.index;
        if (typeof patch.itemId === "string") next.itemId = patch.itemId;
        if (typeof patch.repeat === "boolean") next.repeat = patch.repeat;
        if (typeof patch.paused === "boolean") next.paused = patch.paused;
        if (typeof patch.collapsed === "boolean") next.collapsed = patch.collapsed;
        if (typeof patch.shuffle === "boolean") next.shuffle = patch.shuffle;
        if (typeof patch.minimized === "boolean") next.minimized = patch.minimized;
        // 섞어 재생 순서(항목 id). 목록 한도(1000)를 넘거나 모양이 다르면 받지 않는다.
        if (Array.isArray(patch.order) && patch.order.length <= 1000 &&
          patch.order.every((id) => typeof id === "string" && /^[a-z0-9]{6,32}$/.test(id))) next.order = patch.order;
        if (!next.listId) return current;
        sessions[tabId] = next;
        return next;
      }
      return current;
    })
      .then((session) => sendResponse({ ok: true, session }))
      .catch(() => sendResponse({ ok: false, session: null }));
    return true;
  }

  if (message.type === "PLAYLIST_META") {
    const items = (Array.isArray(message.items) ? message.items : []).slice(0, PLAYLIST_META_MAX);
    let cursor = 0;
    const results = new Array(items.length).fill(null);
    const worker = async () => {
      while (cursor < items.length) {
        const index = cursor++;
        try {
          results[index] = await playlistFetchMeta(items[index]);
        } catch {
          results[index] = null;
        }
      }
    };
    Promise.all([worker(), worker(), worker(), worker()])
      .then(() => sendResponse({ ok: true, results }))
      .catch(() => sendResponse({ ok: false, results }));
    return true;
  }

  if (message.type === "CHEESE_WATCH_TIME_DELETE") {
    // 시청 시간 화면(확장 페이지)에서만. 쓰기와 같은 줄에 세워 지운 뒤 되살아나지 않게 한다.
    if (!String(sender?.url || "").startsWith(chrome.runtime.getURL(""))) return false;
    const channelId = String(message.channelId || "").toLowerCase();
    if (channelId && !/^[0-9a-f]{32}$/.test(channelId)) return false;
    deleteWatchTime(channelId)
      .then(() => sendResponse({ ok: true }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message.type === "CHEESE_WATCH_TIME_ADD") {
    // 치지직 페이지(탭·멀티뷰 칸)에서만 받는다.
    if (!/^https:\/\/chzzk\.naver\.com\//.test(String(sender?.url || sender?.origin || ""))) return false;
    sendResponse?.({ ok: addWatchTime(message.entries) > 0 });
    return false;
  }

  if (message.type === "MULTIVIEW_OPEN_HOST") {
    // 우리 확장 페이지(고르기 화면)만 연다.
    if (!String(sender?.url || "").startsWith(chrome.runtime.getURL(""))) return false;
    const setupId = String(message.setupId || "");
    if (!MULTIVIEW_SETUP_ID_RE.test(setupId)) {
      sendResponse?.({ ok: false, reason: "invalid-setup" });
      return false;
    }
    const reuseTabId = Number.isInteger(message.reuseTabId) ? message.reuseTabId : null;
    const incognito = message.incognito === true || sender?.tab?.incognito === true;
    openMultiviewHost(setupId, message.theme, sender?.tab, reuseTabId, incognito)
      .then((result) => sendResponse?.({ ok: true, ...result }))
      .catch((error) => sendResponse?.({ ok: false, reason: String(error?.message || error) }));
    return true;
  }

  if (message.type === "MULTIVIEW_HOST_FIND" || message.type === "MULTIVIEW_HOST_FOCUS") {
    // 우리 확장 페이지(고르기 화면)만 부른다.
    if (!String(sender?.url || "").startsWith(chrome.runtime.getURL(""))) return false;
    const work = message.type === "MULTIVIEW_HOST_FIND"
      ? runningMultiviewHosts().then((hosts) => ({ hosts, host: hosts[0] || null }))
      : focusMultiviewHost(Number(message.tabId));
    work
      .then((result) => sendResponse?.({ ok: true, ...result }))
      .catch((error) => sendResponse?.({ ok: false, reason: String(error?.message || error) }));
    return true;
  }

  if (message.type === "MULTIVIEW_HOST_API") {
    handleMultiviewHostApi(message, sender)
      .then((value) => sendResponse?.({ ok: true, value }))
      .catch((error) => sendResponse?.({ ok: false, reason: String(error?.message || error) }));
    return true;
  }

  if (message.type === "MULTIVIEW_API") {
    fetchMultiviewApi(message.url)
      .then((content) => sendResponse?.({ ok: true, content }))
      .catch((error) =>
        sendResponse?.({ ok: false, reason: String(error?.message || error) }),
      );
    return true;
  }

  if (message.type === "CHAT_HISTORY_BUFFER") {
    const scope = normalizeChatHistoryScope(message.scope);
    if (!scope) {
      sendResponse?.({ ok: false, reason: "invalid-scope" });
      return false;
    }
    const op = String(message.op || "");
    if (op === "GET") {
      void enqueueChatHistory(scope, async () => {
        const key = chatHistorySessionKey(scope);
        const stored = (await chrome.storage.session.get(key))?.[key];
        return Number(stored?.version) === CHAT_HISTORY_STORAGE_VERSION
          ? mergeChatHistoryItems([], stored.items, message.limit)
          : [];
      })
        .then((items) => sendResponse?.({ ok: true, items }))
        .catch((error) =>
          sendResponse?.({ ok: false, reason: String(error?.message || error) }),
        );
      return true;
    }
    if (op === "UPSERT") {
      const incoming = Array.isArray(message.items)
        ? message.items.slice(-CHAT_HISTORY_LIMIT_MAX)
        : [];
      void enqueueChatHistory(scope, () =>
        writeChatHistorySession(scope, incoming, message.limit),
      )
        .then((items) => sendResponse?.({ ok: true, items }))
        .catch((error) =>
          sendResponse?.({ ok: false, reason: String(error?.message || error) }),
        );
      return true;
    }
    sendResponse?.({ ok: false, reason: "unknown-op" });
    return false;
  }

  if (message.type === "CHAT_RECAP_CATALOG") {
    const accountId = String(message.accountId || "").toLowerCase();
    if (!CHAT_RECAP_ACCOUNT_RE.test(accountId)) {
      sendResponse?.({ ok: false, reason: "invalid-account" });
      return false;
    }
    void mutateChatRecapCatalog(accountId, (catalog) => {
      if (message.op === "REBUILD") {
        const incoming = message.channels;
        if (incoming && typeof incoming === "object") {
          for (const [channelId, months] of Object.entries(incoming)) {
            if (
              !CHAT_RECAP_ACCOUNT_RE.test(channelId) ||
              !Array.isArray(months)
            ) {
              continue;
            }
            const current = catalog.channels[channelId.toLowerCase()] || [];
            catalog.channels[channelId.toLowerCase()] = [
              ...new Set([
                ...current,
                ...months
                  .map(String)
                  .filter((month) => CHAT_RECAP_MONTH_RE.test(month)),
              ]),
            ].sort();
          }
        }
        catalog.complete = true;
        return true;
      }
      if (message.op !== "ADD") throw new Error("unknown-op");
      const channelId = String(message.channelId || "").toLowerCase();
      if (!CHAT_RECAP_ACCOUNT_RE.test(channelId)) {
        throw new Error("invalid-channel");
      }
      const months = Array.isArray(message.months)
        ? message.months
            .map(String)
            .filter((month) => CHAT_RECAP_MONTH_RE.test(month))
        : [];
      const current = catalog.channels[channelId] || [];
      const next = [...new Set([...current, ...months])].sort();
      if (
        next.length === current.length &&
        next.every((month, index) => month === current[index])
      ) {
        return false;
      }
      catalog.channels[channelId] = next;
      return true;
    })
      .then(() => sendResponse?.({ ok: true }))
      .catch((error) =>
        sendResponse?.({ ok: false, reason: String(error?.message || error) }),
      );
    return true;
  }

  // 예측 대기 목록 변경(다중 탭 경합 방지).
  if (message.type === "LP_AWAITING") {
    // 베팅은 보유량에 먼저 반영되고 대기 목록·내역은 뒤따라 저장된다. 이 구간을
    // 자동 보정이 통과하면 같은 베팅을 '기타 사용'으로 먼저 기록할 수 있다.
    lpBeginWrite();
    void (async () => {
      try {
        const { accountId, mismatch } = await lpAccountFor(message.accountHint);
        if (!accountId) {
          // 불일치는 사유를 구분해 알린다(호출부는 둘 다 재시도한다).
          sendResponse?.({
            ok: false,
            reason: mismatch ? "account-mismatch" : "account-unknown",
          });
          return;
        }
        const p = message.payload || {};
        const res = await lpMutateAwaiting((list) =>
          message.op === "REMOVE"
            ? lpRemoveAwaiting(list, p.predictionId, accountId)
            : lpUpsertAwaiting(list, p.entry || {}, accountId),
        );
        sendResponse?.(
          res.ok
            ? { ok: true, changed: res.changed }
            : { ok: false, reason: res.reason || "awaiting-write-failed" },
        );
      } catch (error) {
        sendResponse?.({ ok: false, reason: String(error?.message || error) });
      } finally {
        lpEndWrite();
      }
    })();
    return true;
  }

  // 보유량 맞추기. 내역 페이지 진입·수동 버튼·알람이 모두 이 하나를 쓴다.
  if (message.type === "LP_RECONCILE") {
    void (async () => {
      try {
        sendResponse?.(await lpReconcileOnce());
      } catch (error) {
        sendResponse?.({ ok: false, reason: String(error?.message || error) });
      }
    })();
    return true;
  }

  // 통나무파워 내역 변경은 전부 여기로 모인다(단일 작성자).
  // ⚠ 계정을 정하지 못하면 기록하지 않고 보류한다 — accountId 없이 넣으면
  //   나중에 스냅샷 비교가 그 기록을 못 세어 같은 적립이 두 번 잡힌다.
  if (message.type === "LP_WRITE") {
    const op = String(message.op || "");
    const run = LP_WRITE_OPS[op];
    if (!run) {
      sendResponse?.({ ok: false, reason: "unknown-op" });
      return false;
    }
    // 계정 확인 전부터 '처리 중'으로 센다(보정이 이 틈에 끼어들지 않게).
    lpBeginWrite();
    void (async () => {
      try {
        const { accountId, verified, mismatch } = await lpAccountFor(
          message.accountHint,
        );
        // 기록 관리(채널별·전체 삭제)는 계정과 무관하게 지운다.
        // ⚠ 지운 뒤 비교 기준(보유량 스냅샷)도 지운다. 그대로 두면 다음 보유량 비교가
        //   지운 금액을 '설명되지 않는 변동'으로 보고 기타 적립으로 다시 채운다.
        if (op === "DELETE_CHANNELS") {
          const applied = await lpEnqueueWrite(async () => {
            const changed = await lpMutateLog((list) => run(list, message.payload || {}));
            if (changed) await chrome.storage.local.remove(LP_SNAP_KEY);
            return changed;
          });
          sendResponse?.({ ok: true, applied });
          return;
        }
        // 백업 불러오기는 파일에 담긴 계정 정보를 그대로 쓴다 → 계정 확인 불필요.
        if (op === "IMPORT_LOG") {
          const applied = await lpEnqueueWrite(() =>
            lpMutateLog((list) => run(list, message.payload || {}, ""), true),
          );
          sendResponse?.({ ok: true, applied });
          return;
        }
        if (!accountId) {
          // ⚠ 불일치는 '계정을 모른다'와 다르다. 힌트가 API 와 어긋났으므로 그
          //   힌트를 소유자로 박아 보류하면, 나중에 drain 이 검증 없이 그 계정에
          //   기록한다 — 어느 계정에도 저장하지 않는다는 방침이 깨진다.
          //   보류를 만들지 않고 호출부가 다시 시도하게 한다(재시도는 멱등).
          if (mismatch) {
            sendResponse?.({ ok: false, reason: "account-mismatch" });
            return;
          }
          // 수동 작업은 사용자가 다시 시도할 수 있으므로 실패를 알린다.
          if (op === "UPSERT_MANUAL_ENTRY" || op === "DELETE_MANUAL_ENTRY") {
            sendResponse?.({ ok: false, reason: "account-unknown" });
            return;
          }
          await lpQueuePending(op, message.payload, message.accountHint);
          // ⚠ 성공으로 답하면 안 된다. 호출부가 '기록됨'으로 확정해 버려서
          //   보류분이 영영 반영되지 않는다(예측 recorded, 스냅샷 이동).
          sendResponse?.({
            ok: false,
            reason: "account-pending",
            pending: true,
          });
          return;
        }
        // 이 요청 전용 컨텍스트. 동시 요청끼리 섞이지 않는다.
        const ctx = { matched: true };
        const applied = await lpEnqueueWrite(() =>
          lpMutateLog((list) =>
            run(list, message.payload || {}, accountId, ctx),
          ),
        );
        // matched=false 면 대상이 없었다는 뜻 → 호출부가 재시도해야 한다.
        sendResponse?.({
          ok: ctx.matched,
          applied,
          verified,
          matched: ctx.matched,
          ...(ctx.matched ? {} : { reason: "no-target" }),
        });
      } catch (error) {
        sendResponse?.({ ok: false, reason: String(error?.message || error) });
      } finally {
        lpEndWrite();
      }
    })();
    return true; // 비동기 응답
  }

  // chrome:// URL 은 페이지에서 열 수 없다(링크·window.open 모두 차단). 확장에서만
  // chrome.tabs.create 로 열 수 있어, 콘텐츠 스크립트의 요청을 여기서 대신 처리한다.
  // 안전을 위해 미리 허용한 설정 페이지만 연다(임의 URL 열기 방지).
  if (message.type === "CHEESE_OPEN_SETTINGS_PAGE") {
    // 진단 기록 완료 카드의 '설정에서 보기'(diagContent.js)와 플레이어 버튼 우클릭 메뉴의
    // '플레이어 버튼 설정…'(content.js)도 정해진 확장 주소만 연다.
    const ALLOWED = new Set([
      "chrome://settings/content/sound",
      ...["diagnostics", "player", "vod"].map((tab) =>
        chrome.runtime.getURL(`settings.html?view=tab&tab=${tab}`)),
    ]);
    const url = String(message.url || "");
    if (!ALLOWED.has(url)) {
      sendResponse?.({ ok: false });
      return false;
    }
    chrome.tabs.create({ url }).then(
      () => sendResponse?.({ ok: true }),
      () => sendResponse?.({ ok: false }),
    );
    return true; // 비동기 응답
  }

  if (message.type === "CHEESE_MASTER_SET") {
    masterEnabled = message.enabled !== false;
    // ⚠ 꺼진 상태로 워커가 시작했으면 자동 보정 알람이 아예 없다. 다시 켤 때
    //   복구하지 않으면 워커·브라우저를 재시작할 때까지 60분 감지가 멈춘다.
    if (masterEnabled) void lpBootReconcile().catch(() => {});
    chrome.storage.local
      .set({ [MASTER_ENABLED_KEY]: masterEnabled })
      .then(() =>
        showRefreshNoticeOnExtensionTabs(
          masterEnabled ? "master-enabled" : "master-disabled",
        ),
      )
      .then((notified) => sendResponse({ ok: true, notified }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message.type === "CHEESE_SHOW_REFRESH_NOTICE") {
    showRefreshNoticeOnExtensionTabs(message.reason || "settings")
      .then((notified) => sendResponse({ ok: true, notified }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (!masterEnabled) {
    sendResponse({ ok: false, disabled: true });
    return false;
  }

  // 팔로우 미리보기가 hls.js 를 처음 필요로 할 때 요청. 이 탭의 ISOLATED world 에
  // 지연 주입한다(상시 로드 안 해 모든 페이지 LCP 개선). content.js 스코프에 Hls 정의됨.
  if (message.type === "CHEESE_LOAD_HLS") {
    const tabId = sender?.tab?.id;
    if (tabId == null) {
      sendResponse({ ok: false });
      return false;
    }
    chrome.scripting
      .executeScript({
        target: { tabId },
        files: ["src/hls.min.js"],
        world: "ISOLATED",
      })
      .then(() => sendResponse({ ok: true }))
      .catch(() => sendResponse({ ok: false }));
    return true; // 비동기 응답
  }

  if (message.type === "CHZZK_CAFE_NOW_GET_CLIP_METADATA") {
    const clipId = message.clipId || message.mediaId || "";
    if (!clipId) {
      sendResponse({ metadata: null });
      return false;
    }
    cafeFetchClipMetadata(clipId)
      .then((metadata) => sendResponse({ metadata }))
      .catch(() => sendResponse({ metadata: null }));
    return true; // 비동기 응답
  }

  if (message.type === "CHEESE_CLIP_VAULT_GET_METADATA") {
    const clipUID = String(message.clipUID || "").trim();
    if (!/^[A-Za-z0-9_-]{6,64}$/.test(clipUID)) {
      sendResponse({ ok: false, error: "올바르지 않은 클립 ID입니다." });
      return false;
    }
    cafeFetchClipMetadata(clipUID)
      .then((metadata) => {
        if (!metadata) {
          sendResponse({ ok: false, error: "클립 정보를 찾지 못했습니다." });
          return;
        }
        sendResponse({ ok: true, result: metadata });
      })
      .catch((error) =>
        sendResponse({ ok: false, error: normalizeError(error) }),
      );
    return true;
  }

  if (message.type === "CHEESE_CLIP_VAULT_REFRESH_METRICS") {
    fetchClipVaultMetrics(
      message.clipItems || message.clipUIDs,
      message.forceRefresh === true,
    )
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error) =>
        sendResponse({ ok: false, error: normalizeError(error) }),
      );
    return true;
  }

  if (message.type === "CHEESE_CLIP_VAULT_IMPORT_FOLLOWING_LIKES") {
    runClipVaultFollowingImportJob(message.jobId, (signal) =>
      importClipVaultFollowingLikes(
        message.knownClipUIDs,
        message.startChannelIndex,
        message.startClipCursor,
        signal,
      ),
    )
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error) =>
        sendResponse({ ok: false, error: normalizeError(error) }),
      );
    return true;
  }

  if (message.type === "CHEESE_CLIP_VAULT_RETRY_FOLLOWING_LIKES") {
    runClipVaultFollowingImportJob(message.jobId, (signal) =>
      retryClipVaultFollowingLikes(message.clipItems, signal),
    )
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error) =>
        sendResponse({ ok: false, error: normalizeError(error) }),
      );
    return true;
  }

  if (message.type === "CHEESE_CLIP_VAULT_CANCEL_FOLLOWING_LIKES") {
    sendResponse({
      ok: true,
      result: {
        cancelled: cancelClipVaultFollowingImportJob(message.jobId),
      },
    });
    return false;
  }

  // 통나무 파워 지우개(game.naver.com/profile): 전체 보유 목록을 background 로 fetch.
  // content 는 game.naver.com 도메인이라 api.chzzk.naver.com 직접 fetch 대신 위임한다.
  if (message.type === "GET_LOG_POWER_BALANCES") {
    fetch("https://api.chzzk.naver.com/service/v1/log-power/balances", {
      method: "GET",
      credentials: "include",
      headers: { accept: "application/json" },
    })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => sendResponse({ success: true, data }))
      .catch((e) => sendResponse({ success: false, error: String(e) }));
    return true; // 비동기 응답
  }

  if (message.type === "START_LOG_POWER_WATCH_REWARD_TRACKING") {
    lpStartTracking({
      channelId: message.channelId,
      initialAmount: message.initialAmount,
      accountHint: message.accountHint,
    })
      .then((status) => sendResponse({ status }))
      .catch(() => sendResponse({ status: null }));
    return true;
  }

  if (message.type === "GET_LOG_POWER_WATCH_REWARD_STATUS") {
    lpGetWatchState(message.channelId)
      .then((state) =>
        sendResponse({ status: state ? lpStateToStatus(state) : null }),
      )
      .catch(() => sendResponse({ status: null }));
    return true;
  }

  // 통나무파워 1시간 획득을 다른 치지직 탭에도 알린다. 획득한 탭(sender)은 이미 자기
  // 토스트를 띄웠으므로 제외하고, 나머지 탭에 broadcast한다(수신 탭이 '보이는 탭 +
  // claimId 처음'일 때만 실제로 띄운다).
  if (message.type === "CHEESE_LOG_POWER_CLAIMED") {
    lpBroadcast(
      {
        type: "LOG_POWER_CLAIMED_TOAST",
        claimId: message.claimId,
        amount: message.amount,
        channelName: message.channelName,
      },
      sender?.tab?.id,
    );
    return false;
  }

  // 비디오 필터 가속 확인 카드의 '가속 설정 열기'. 페이지 쪽은 chrome:// 를 열 수 없다.
  // Firefox 는 about: 설정 페이지를 확장이 열 수 없어 카드가 주소 복사로 대신한다(여기 오지 않음).
  if (message.type === "CHEESE_OPEN_ACCEL_SETTINGS") {
    const tab = sender?.tab;
    const props = { url: "chrome://settings/system", active: true };
    if (tab?.index != null) props.index = tab.index + 1;
    if (tab?.id != null) props.openerTabId = tab.id;
    if (tab?.windowId != null) props.windowId = tab.windowId;
    try {
      chrome.tabs.create(props, (created) => {
        sendResponse({ ok: !chrome.runtime.lastError && Boolean(created) });
      });
    } catch {
      sendResponse({ ok: false });
    }
    return true; // 비동기 응답
  }

  // 탭 음소거 토글/조회 — 콘텐츠는 chrome.tabs.update를 못 쓰므로 background에서
  // sender.tab.id로 처리한다. action: "toggle" | "query". muted 상태를 응답.
  if (message.type === "CHEESE_TAB_MUTE") {
    const tabId = sender?.tab?.id;
    if (tabId == null) {
      sendResponse({ ok: false });
      return false;
    }
    chrome.tabs.get(tabId, (tab) => {
      if (chrome.runtime.lastError || !tab) {
        sendResponse({ ok: false });
        return;
      }
      const current = Boolean(tab.mutedInfo?.muted);
      if (message.action === "query") {
        sendResponse({ ok: true, muted: current });
        return;
      }
      const next = !current;
      chrome.tabs.update(tabId, { muted: next }, () => {
        sendResponse({ ok: !chrome.runtime.lastError, muted: next });
      });
    });
    return true; // 비동기 응답
  }

  // 스크린샷 저장 — 콘텐츠/MAIN은 chrome.downloads를 못 쓰므로 background에서 처리한다.
  // saveAs:false 로 브라우저 '저장 위치 확인' 설정과 무관하게 바로 저장하고, 실제
  // 완료/취소(state)를 downloads.onChanged로 감지해 정확히 응답한다.
  // 다시보기 '내 채팅 기록' PNG 캡처: html-to-image 를 쓸 때만 그 탭·프레임에 넣는다
  // (모든 치지직 페이지·멀티뷰 칸에 미리 싣지 않는다). 콘텐츠 스크립트와 같은 격리 세계.
  if (message.type === "CHEESE_LOAD_CAPTURE_LIB") {
    const tabId = sender?.tab?.id;
    if (typeof tabId !== "number") {
      sendResponse({ ok: false, reason: "no-tab" });
      return false;
    }
    chrome.scripting
      .executeScript({
        target: { tabId, frameIds: [Number(sender.frameId) || 0] },
        files: ["src/html-to-image.min.js"],
      })
      .then(
        () => sendResponse({ ok: true }),
        (error) => sendResponse({ ok: false, reason: String(error?.message || error) }),
      );
    return true;
  }

  if (message.type === "CHEESE_SCREENSHOT_SAVE") {
    const { url, filename } = message;
    const saveAs = message.saveAs === true; // 기본 false=바로 저장
    const firefox = isFirefoxDownloadRuntime();
    if (
      typeof url !== "string" ||
      !(url.startsWith("data:image") || (!firefox && url.startsWith("blob:")))
    ) {
      sendResponse({ ok: false, reason: "invalid" });
      return false;
    }
    const localBlob = firefox ? screenshotDataURLToBlob(url) : null;
    const localBlobURL = localBlob ? URL.createObjectURL(localBlob) : null;
    const downloadsApi = firefox ? browser.downloads : chrome.downloads;
    const releaseLocalBlob = () => {
      if (localBlobURL) URL.revokeObjectURL(localBlobURL);
    };
    try {
      const waitForResult = (downloadId) => {
        let settled = false;
        let completionTimer = 0;
        const finish = (result) => {
          if (settled) return;
          settled = true;
          clearTimeout(completionTimer);
          downloadsApi.onChanged.removeListener(onChanged);
          releaseLocalBlob();
          sendResponse(result);
        };
        const onChanged = (delta) => {
          if (delta.id !== downloadId || !delta.state) return;
          const state = delta.state.current;
          if (state === "complete") {
            finish({ ok: true, saved: true });
          } else if (state === "interrupted") {
            const detail = String(delta.error?.current || "");
            if (
              detail &&
              detail !== "USER_CANCELED" &&
              detail !== "USER_SHUTDOWN"
            ) {
              finish({ ok: false, reason: "interrupted", detail });
            } else {
              finish({ ok: true, saved: false });
            }
          }
        };
        downloadsApi.onChanged.addListener(onChanged);
        const timeoutMs = saveAs ? 300000 : 15000;
        completionTimer = setTimeout(
          () => finish({ ok: false, saved: false, reason: "timeout" }),
          timeoutMs,
        );
      };

      const start = (downloadURL, retryDataURL) => {
        startScreenshotDownload(
          { url: downloadURL, filename, saveAs },
          (error, downloadId) => {
            if (!error && downloadId != null) {
              waitForResult(downloadId);
              return;
            }
            if (retryDataURL && downloadURL !== url) {
              start(url, false);
              return;
            }
            releaseLocalBlob();
            sendResponse({
              ok: false,
              reason: "start-failed",
              detail: String(error?.message || error || ""),
            });
          },
        );
      };
      start(localBlobURL || url, Boolean(localBlobURL));
    } catch (error) {
      releaseLocalBlob();
      sendResponse({
        ok: false,
        reason: "exception",
        detail: String(error?.message || error || ""),
      });
    }
    return true; // 비동기 응답
  }

  if (message.type === "CHEESE_SEARCH_FETCH_VIDEOS") {
    fetchAllVideosShared(message.payload, sender)
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error) =>
        sendResponse({ ok: false, error: normalizeError(error) }),
      );
    return true;
  }

  if (message.type === "CHEESE_SEARCH_FETCH_CLIPS") {
    const request = { ...(message.payload || {}), contentType: "clips" };
    handleFetchClipsMessage(request, sender, sendResponse);
    return true;
  }

  if (message.type === "CHEESE_SEARCH_ENRICH_CLIP_CATEGORIES") {
    enrichClipCategoryDescriptors(message.payload?.categories)
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error) =>
        sendResponse({ ok: false, error: normalizeError(error) }),
      );
    return true;
  }

  if (message.type === "CHEESE_SEARCH_ENRICH_CLIP_TAGS") {
    enrichClipTagDescriptors(message.payload?.clips)
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error) =>
        sendResponse({ ok: false, error: normalizeError(error) }),
      );
    return true;
  }

  if (message.type === "CHEESE_SEARCH_FETCH_MAKE_CLIPS") {
    const abortController = new AbortController();
    fetchAllMakeClips({
      ...(message.payload || {}),
      signal: abortController.signal,
    })
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error) =>
        sendResponse({ ok: false, error: normalizeError(error) }),
      );
    return true;
  }

  if (message.type === "CHEESE_SEARCH_DELETE_MAKE_CLIP") {
    deleteMakeClip(message.payload || {})
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error) =>
        sendResponse({ ok: false, error: normalizeError(error) }),
      );
    return true;
  }

  if (message.type === "CHEESE_SEARCH_FIND_CHANNEL") {
    fetchExactChannelByNicknameQueued(message.payload?.nickname)
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error) =>
        sendResponse({ ok: false, error: normalizeError(error) }),
      );
    return true;
  }

  if (message.type === "CHEESE_SEARCH_VALIDATE_CHANNEL") {
    validateSearchedChannel(
      message.payload?.candidate,
      message.payload?.keyword,
    )
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error) =>
        sendResponse({ ok: false, error: normalizeError(error) }),
      );
    return true;
  }

  if (message.type === "CHEESE_SEARCH_RESUBSCRIBE") {
    const payload = message.payload || {};
    const request = {
      ...payload,
      contentType: payload.contentType || "videos",
    };
    const result = tryResubscribeInFlight(request, sender);
    sendResponse({ ok: true, result });
    return false;
  }

  if (message.type === "CHEESE_SEARCH_CANCEL_FETCH") {
    const result = cancelFetchSubscription(message.payload?.requestId);
    sendResponse({ ok: true, result });
    return false;
  }

  if (message.type === "CHEESE_SEARCH_PEEK_CACHE") {
    const payload = message.payload || {};
    peekCacheValue(payload)
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error) =>
        sendResponse({ ok: false, error: normalizeError(error) }),
      );
    return true;
  }

  if (message.type === "CHEESE_SEARCH_FETCH_COMMENT_TIMESTAMPS") {
    fetchCommentTimestamps(message.payload?.videoNo, {
      fresh: message.payload?.fresh === true,
    })
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error) =>
        sendResponse({ ok: false, error: normalizeError(error) }),
      );
    return true;
  }

  return false;
});

async function handleFetchClipsMessage(request, sender, sendResponse) {
  if (!request.forceRefresh) {
    try {
      const cachedResult = await peekCacheValue({
        contentType: "clips",
        channelId: request.channelId,
        filterType: request.filterType,
        orderType: request.orderType,
        sort: request.sort,
      });
      if (cachedResult) {
        sendResponse({ ok: true, result: cachedResult });
        return;
      }
    } catch {
      // fall through to async fetch
    }
  }
  fetchAllVideosShared(request, sender).catch(() => {});
  sendResponse({
    ok: true,
    result: {
      accepted: true,
      contentType: "clips",
      requestId: request.requestId || "",
    },
  });
}

async function peekCacheValue(payload) {
  const isClipSearch = payload.contentType === "clips";
  const key = isClipSearch
    ? clipCacheKey({
        channelId: payload.channelId,
        filterType: payload.filterType,
        orderType: payload.orderType,
      })
    : cacheKey({
        channelId: payload.channelId,
        contentType: payload.contentType,
        videoType: payload.videoType,
        sortType: payload.sortType,
      });
  const cached = await readCache(key);
  if (!cached?.value) return null;
  const now = Date.now();
  if (now - cached.createdAt >= CACHE_TTL_MS) return null;
  if (isClipSearch) {
    // peek must stay lightweight — category enrichment already happened at
    // fetch time and is persisted via CLIP_PERSIST_FIELDS, so we just read.
    const activeClips = getActiveClips(cached.value.clips);
    if (!activeClips.length) return null;
    if (
      getSortMetricType(payload.sort) === "likes" &&
      !hasMetricForEveryItem(activeClips, "likeCount")
    ) {
      return null;
    }
    const { allClips: _allClips, ...publicValue } = cached.value;
    return { ...publicValue, clips: activeClips, fromCache: true };
  }
  if (!Array.isArray(cached.value.videos) || !cached.value.videos.length) {
    return null;
  }
  if (
    getSortMetricType(payload.sort) === "comments" &&
    !hasMetricForEveryItem(cached.value.videos, "commentCount")
  ) {
    return null;
  }
  return { ...cached.value, fromCache: true };
}

// ── 나만의 재생목록(playlist.html·content.js) ─────────────────────────────────
// 재생은 치지직 페이지 그대로 한다. 어느 탭이 어느 목록의 몇 번째를 재생 중인지는 배경이 탭별로
// 들고 있는다(세션 저장소, 탭이 닫히면 지움). content 는 SPA 이동·새로고침 뒤에 묻기만 하면 된다.
// 저장 구조는 src/playlistStore.js 와 같다(여기서는 읽기만 한다). 메시지 처리(PLAYLIST_*)는 위 onMessage 안.
const PLAYLIST_KEY = "cheesePlaylists";
const PLAYLIST_SESSIONS_KEY = "cheesePlaylistSessions";
const PLAYLIST_META_MAX = 50;
let playlistSessionQueue = Promise.resolve();

async function readPlaylistSessions() {
  try {
    const data = await chrome.storage.session.get(PLAYLIST_SESSIONS_KEY);
    const sessions = data?.[PLAYLIST_SESSIONS_KEY];
    return sessions && typeof sessions === "object" ? sessions : {};
  } catch {
    return {};
  }
}

// 세션 쓰기는 한 줄로 세운다(다음 항목 이동과 패널 조작이 겹쳐도 서로 덮지 않게).
function mutatePlaylistSessions(change) {
  const run = playlistSessionQueue.then(async () => {
    const sessions = await readPlaylistSessions();
    const result = change(sessions);
    await chrome.storage.session.set({ [PLAYLIST_SESSIONS_KEY]: sessions });
    return result;
  });
  playlistSessionQueue = run.catch(() => {});
  return run;
}

function playlistItemUrl(item) {
  if (item?.type === "video" && /^\d{1,12}$/.test(String(item.videoNo || ""))) {
    const start = Math.max(0, Math.floor(Number(item.start) || 0));
    return `https://chzzk.naver.com/video/${item.videoNo}${start ? `?currentTime=${start}` : ""}`;
  }
  if (item?.type === "clip" && /^[A-Za-z0-9_-]{4,64}$/.test(String(item.clipUID || ""))) {
    // 새 탭 클립 자동재생 요청(content.js captureClipPageAutoplayRequest 가 읽고 지운다).
    return `https://chzzk.naver.com/clips/${item.clipUID}?cheesePlatterAutoplay=1`;
  }
  return "";
}

async function findPlaylist(listId) {
  const data = await chrome.storage.local.get(PLAYLIST_KEY);
  const lists = Array.isArray(data?.[PLAYLIST_KEY]?.lists) ? data[PLAYLIST_KEY].lists : [];
  return lists.find((list) => list?.id === listId) || null;
}

// 목록의 index 번째부터 재생한다. tabId 가 있으면 그 탭을 옮기고, 없으면 새 탭을 연다.
async function playPlaylist(listId, index, tabId, { shuffle = false } = {}) {
  const list = await findPlaylist(String(listId || ""));
  const items = Array.isArray(list?.items) ? list.items : [];
  if (!items.length) throw new Error("빈 재생목록입니다.");
  // 섞어 재생: 순서를 섞어 두고 그 첫 항목부터.
  const order = shuffle ? items.map((item) => String(item.id)) : [];
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const at = shuffle
    ? Math.max(0, items.findIndex((item) => item.id === order[0]))
    : Math.min(items.length - 1, Math.max(0, Math.floor(Number(index) || 0)));
  const url = playlistItemUrl(items[at]);
  if (!url) throw new Error("재생할 수 없는 항목입니다.");
  const tab = Number.isInteger(tabId) && tabId >= 0
    ? await chrome.tabs.update(tabId, { url, active: true })
    : await chrome.tabs.create({ url, active: true });
  await mutatePlaylistSessions((sessions) => {
    const previous = sessions[tab.id];
    sessions[tab.id] = {
      listId: list.id,
      index: at,
      itemId: items[at].id,
      repeat: previous?.listId === list.id && previous.repeat === true,
      shuffle,
      order,
      paused: false,
      startedAt: Date.now(),
    };
  });
  return { tabId: tab.id, url };
}

async function playlistFetchJson(url) {
  const response = await fetchWithTimeout(url, { credentials: "include", headers: { accept: "application/json" } }, 8000);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const body = await response.json();
  return body?.content ?? null;
}

async function playlistFetchMeta(item) {
  if (item?.type === "video" && /^\d{1,12}$/.test(String(item.videoNo || ""))) {
    const content = await playlistFetchJson(`https://api.chzzk.naver.com/service/v2/videos/${item.videoNo}`);
    if (!content) return null;
    const channel = content.channel || content.ownerChannel || {};
    return {
      title: String(content.videoTitle || "").trim(),
      thumb: String(content.thumbnailImageUrl || "").trim(),
      channelId: String(channel.channelId || "").trim(),
      channelName: String(channel.channelName || "").trim(),
      channelImageUrl: String(channel.channelImageUrl || "").trim(),
      ...verifiedMarkFields(channel),
      duration: Number(content.duration) || 0,
      adult: content.adult === true,
      views: Number(content.readCount) || 0,
      date: content.publishDateAt || content.publishDate || "",
    };
  }
  if (item?.type === "clip" && /^[A-Za-z0-9_-]{4,64}$/.test(String(item.clipUID || ""))) {
    const uid = encodeURIComponent(item.clipUID);
    const [detail, play] = await Promise.allSettled([
      playlistFetchJson(`https://api.chzzk.naver.com/service/v1/clips/${uid}/detail`),
      playlistFetchJson(`https://api.chzzk.naver.com/service/v1/play-info/clip/${uid}`),
    ]);
    const d = detail.status === "fulfilled" ? detail.value : null;
    const p = play.status === "fulfilled" ? play.value : null;
    if (!d && !p) return null;
    const owner = p?.ownerChannel || d?.ownerChannel || {};
    return {
      title: String(d?.clipTitle || p?.contentTitle || "").trim(),
      thumb: String(d?.thumbnailImageUrl || "").trim(),
      channelId: String(owner.channelId || d?.ownerChannelId || "").trim(),
      channelName: String(owner.channelName || "").trim(),
      channelImageUrl: String(owner.channelImageUrl || "").trim(),
      ...verifiedMarkFields(owner),
      duration: Number(d?.duration ?? p?.duration) || 0,
      adult: d?.adult === true || p?.adult === true,
      views: Number(d?.readCount) || 0,
      date: d?.createdDate || "",
    };
  }
  return null;
}

chrome.tabs.onRemoved.addListener((tabId) => {
  void mutatePlaylistSessions((sessions) => {
    delete sessions[tabId];
  }).catch(() => {});
});

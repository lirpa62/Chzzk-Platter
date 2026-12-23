// 치즈 플래터 - 비디오 필터 (MAIN world content script)
// 치지직 라이브/다시보기 <video>에 화면 보정 필터(밝기/노출/대비/채도/색온도/색조/
// 감마/선명도/그림자/하이라이트)를 적용한다. 오디오 믹서(src/audioMixer.js)와 동일한
// 구조로, 버튼은 오디오 믹서 버튼 옆에 두고 클릭하면 팝오버가 나타난다.
//
// 필터는 두 방식을 조합한다:
//  - CSS filter 함수(brightness/contrast/saturate): 단순 곱연산 보정
//  - SVG filter(feColorMatrix/feComponentTransfer/feConvolveMatrix): 색온도/색조/
//    감마/그림자/하이라이트/선명도처럼 CSS 함수로 표현할 수 없는 보정
// 두 결과를 `filter: <css funcs> url(#svgId)` 형태로 video에 함께 건다.
//
// 설정 저장은 MAIN world에서 chrome.storage 접근이 불가하므로 window.postMessage로
// 일반 content script(src/content.js)에 위임한다(오디오 믹서 브릿지와 동일 패턴).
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

  // masterGate.js(ISOLATED, document_start)가 루트에 준비 표시를 세울 때까지 기다린다.
  // 예전의 10ms × 100회(=1초) 고정 폴링은 서비스워커 콜드 스타트가 느리거나 팝업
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
  // ⚠ 중복 주입 가드는 await 앞에 둔다. await 뒤에 두면 같은 프레임에 스크립트가
  // 두 번 주입됐을 때 두 인스턴스가 모두 게이트를 통과한 뒤에야 가드에 닿아,
  // 그 사이 document 가 교체되면 잘못된 root 를 읽는 경쟁이 생긴다.
  if (window.__cheeseVideoFilterLoaded) return;
  window.__cheeseVideoFilterLoaded = true;

  if (!(await masterEnabled())) return;

  // 팝업 기능 표시/숨김 플래그(content.js가 chrome.storage에서 읽어 postMessage로 전달).
  const featureFlags = { videoFilter: false };
  // 패널 맨 아래 '이 버튼 숨기기'(playerButtonMenu.js — document_start 에 먼저 싣는다).
  const PlayerButtonMenu = globalThis.CheesePlayerButtonMenu;
  // 비디오 필터 항상 켜기(전역). 켜져 있으면 채널 설정 로드 후 자동 활성화한다.
  let videoFilterAlwaysOn = false;
  // 비디오 필터 '기본 켜짐'(전역). 들어올 때 켜 두되, 좌클릭으로 자유롭게 끌 수 있고
  // 끄더라도 그 채널을 제외 목록에 남기지 않는다 — '항상 켜기'와 다른 점이 이 둘이다.
  let videoFilterDefaultOn = false;
  // '기본 켜짐'에서 이번 페이지 동안 직접 껐는지. 저장하지 않는다 — 다음 방문에는
  // 다시 켜진 채로 시작하는 게 '기본값'이라는 말에 맞다.
  let videoFilterDefaultOffThisPage = false;
  // 하드웨어 가속 안내(전역, 설정·토스트 '그만 보기'로 끈다). maybeShowHwNotice 참고.
  let videoFilterHwNotice = true;
  // content.js 로부터 플래그를 한 번이라도 받았는지. 받기 전까지 재요청한다.
  let featureFlagsReceived = false;

  // 같은 창 안의 MAIN↔ISOLATED 브리지용 targetOrigin.
  // ⚠ location.origin 을 쓰면 안 된다. 다른 확장이 프레임 document 를 교체하거나
  // about:blank 를 경유하는 순간 origin 이 "null" 문자열이 되어, 브라우저가 메시지를
  // 에러 없이 조용히 폐기한다(팝업 프레임에서 버튼·기능·단축키가 통째로 죽던 원인).
  // 같은 창(window→window)이고 수신부가 모두 e.source !== window 로 검증하므로
  // "*" 로 보내도 외부에 노출되지 않는다.
  const BRIDGE_ORIGIN = "*";
  window.addEventListener("message", (e) => {
    if (e.source !== window || e.data?.source !== "cheese-feature-flags")
      return;
    featureFlagsReceived = true; // 재요청 루프 정지
    featureFlags.videoFilter = e.data.flags?.videoFilter === true;
    videoFilterAlwaysOn = e.data.videoFilterAlwaysOn === true;
    videoFilterDefaultOn = e.data.videoFilterDefaultOn === true;
    videoFilterHwNotice = e.data.videoFilterHwNotice !== false;
    globalDefaultMode =
      e.data.videoFilterGlobalDefaultMode === "channel" ? "channel" : "global";
    if (typeof tick === "function") tick();
    if (typeof maybeAutoEnableFilter === "function") maybeAutoEnableFilter();
  });
  // 플래그를 받을 때까지 재요청한다. content.js(ISOLATED)와 이 파일(MAIN)은 둘 다
  // document_idle 이지만 서로 다른 content_scripts 항목이라 주입 순서가 보장되지 않아,
  // 첫 요청이 content.js 의 리스너 등록보다 먼저 나가면 그대로 유실됐다.
  // (첫 요청은 즉시, 이후 200ms 간격으로 최대 약 10초)
  (function requestFeatureFlagsUntilReceived() {
    let tries = 0;
    const ask = () => {
      if (featureFlagsReceived) return;
      try {
        window.postMessage(
          { source: "cheese-feature-flags-request" },
          BRIDGE_ORIGIN,
        );
      } catch {}
      tries += 1;
      if (tries < 50) setTimeout(ask, 200);
    };
    ask();
  })();

  const PANEL_ID = "cheese-video-filter-panel";
  const BUTTON_CLASS = "cheese-video-filter-button";
  const CONTROL_CLASS = "cheese-video-filter-control";
  const SVG_FILTER_ID = "cheese-vf-svg";
  const STYLE_ID = "cheese-vf-applied-style";
  const PANEL_RIGHT_PX = 16;
  const PANEL_BOTTOM_PX = 64;
  const PANEL_TOP_GAP_PX = 12;
  const PANEL_MAX_HEIGHT_PX = 520;
  const PANEL_MIN_HEIGHT_PX = 160;
  const PANEL_ANCHOR_CHECK_MS = 250;
  const PANEL_AUTO_CLOSE_DELAY_MS = 4000;
  const CUSTOM_PRESET_NAME_MAX_LENGTH = 7;
  const PRESET_SHARE_TYPE = "cheese-video-filter-presets";
  const PRESET_SHARE_VERSION = 1;
  // 선명도가 이 값 이상이면 "무거울 수 있음"으로 보고 하드웨어 가속 안내 토스트를 띄운다.
  const SHARPEN_HEAVY_THRESHOLD = 30;
  const TOAST_ID = "cheese-vf-toast";
  const TOAST_DURATION_MS = 3500; // 프리셋 선택 시 짧게만 안내
  const TOAST_ACCEL_OFF_DURATION_MS = 7000; // 가속 꺼짐이 확인되면 읽을 시간을 더 준다
  // Firefox 는 설정 > 일반 > 성능의 '가능하면 하드웨어 가속 사용'이다.
  const SETTINGS_URL = /firefox/i.test(navigator.userAgent || "")
    ? "about:preferences#general"
    : "chrome://settings/system";
  // 선명도 자동 조절(전역 설정, localStorage). 미설정 환경은 성능 보호를 위해 기본 ON.
  const AUTO_SHARPEN_KEY = "cheeseVideoFilter.autoSharpen";
  // 프레임 드롭 감지 파라미터. 화면 rAF 주기는 모니터 주사율·채팅 렌더링에도 영향을
  // 받으므로 실제 video의 누적 재생/드롭 프레임 변화량을 2초 단위로 비교한다.
  const FRAME_SAMPLE_INTERVAL_MS = 2000;
  const FRAME_SAMPLE_MIN_TOTAL = 20;
  const FRAME_DROP_BAD_RATIO = 0.08;
  const FRAME_DROP_SEVERE_RATIO = 0.2;
  const FRAME_DROP_GOOD_RATIO = 0.02;
  const FRAME_BAD_SAMPLES_REQUIRED = 2;
  const FRAME_GOOD_SAMPLES_REQUIRED = 5; // 2초 × 5회 = 약 10초 안정 후 복구
  const AUTO_STEP = 0.25; // 한 번에 줄이거나 늘리는 effective 배율 폭
  const AUTO_MIN_SCALE = 0; // 최저(선명도 사실상 0까지 감소 허용)
  const AUTO_ADJUST_COOLDOWN_MS = 2500; // 강등 조절 간 최소 간격(진동 방지)

  // 필터 파라미터 정의. 각 항목은 슬라이더 범위와 기본값(중립). neutral은 "보정 없음".
  // 단위 설명:
  //  - brightness/exposure/contrast/saturation: 1.0 = 원본(배율)
  //  - temperature/tint: -100~100 (0 = 중립). 색온도는 따뜻함(+)/차가움(-)
  //  - gamma: 0.5~2.0 (1.0 = 중립). 낮으면 밝게, 높으면 어둡게(중간톤)
  //  - sharpness: 0~100 (0 = 없음)
  //  - shadows/highlights: -100~100 (0 = 중립). 어두운/밝은 영역을 올리고 내림
  const PARAMS = {
    brightness: { label: "밝기", min: 0.3, max: 1.7, step: 0.01, neutral: 1 },
    exposure: { label: "노출", min: 0.3, max: 1.7, step: 0.01, neutral: 1 },
    contrast: { label: "대비", min: 0.3, max: 1.7, step: 0.01, neutral: 1 },
    saturation: { label: "채도", min: 0, max: 2, step: 0.01, neutral: 1 },
    temperature: { label: "색온도", min: -100, max: 100, step: 1, neutral: 0 },
    tint: { label: "색조", min: -100, max: 100, step: 1, neutral: 0 },
    gamma: { label: "감마", min: 0.4, max: 2.2, step: 0.01, neutral: 1 },
    sharpness: { label: "선명도", min: 0, max: 100, step: 1, neutral: 0 },
    shadows: { label: "그림자", min: -100, max: 100, step: 1, neutral: 0 },
    highlights: {
      label: "하이라이트",
      min: -100,
      max: 100,
      step: 1,
      neutral: 0,
    },
  };
  const PARAM_KEYS = Object.keys(PARAMS);

  // 슬라이더 옆 info 아이콘에 띄울 항목 설명.
  const INFO_TEXT = {
    brightness:
      "화면 전체의 밝기입니다. 올리면 영상이 환해지고 내리면 어두워집니다. 너무 올리면 밝은 부분이 하얗게 날아갈 수 있어요.",
    exposure:
      "노출(빛의 양) 보정입니다. 밝기와 비슷하지만 전반적인 빛의 세기를 미세하게 더하거나 빼서 어두운 방송을 살릴 때 유용합니다.",
    contrast:
      "밝은 곳과 어두운 곳의 차이입니다. 올리면 또렷하고 강렬해지고, 내리면 부드럽고 평평해집니다.",
    saturation:
      "색의 진하기(채도)입니다. 올리면 색이 선명하고 화려해지고, 0으로 내리면 흑백이 됩니다.",
    temperature:
      "색온도입니다. 오른쪽(+)으로 갈수록 따뜻한 주황빛, 왼쪽(-)으로 갈수록 차가운 푸른빛이 됩니다. 화이트밸런스 보정에 쓰세요.",
    tint: "색조(틴트)입니다. 초록빛(-)과 자홍빛(+) 사이를 조절해 색온도로 잡히지 않는 색 치우침을 보정합니다.",
    gamma:
      "중간톤의 밝기 곡선입니다. 낮추면 중간 어두운 부분이 밝아지고, 올리면 어두워집니다. 밝기·대비를 건드리지 않고 톤만 조절합니다.",
    sharpness:
      "선명도(샤픈)입니다. 가장자리를 또렷하게 만들어 디테일을 살립니다. 과하면 노이즈와 경계선이 거칠어질 수 있어요. 켰을 때 영상이 버벅이면 브라우저 설정에서 '하드웨어 가속'을 켜 주세요(chrome://settings/system).",
    shadows:
      "어두운 영역의 밝기입니다. 올리면 그림자 속 디테일이 살아나고, 내리면 더 깊고 진한 그림자가 됩니다.",
    highlights:
      "밝은 영역의 밝기입니다. 내리면 하얗게 날아간 밝은 부분을 되살리고, 올리면 더 화사해집니다.",
    "auto-sharpen":
      "영상이 끊기는 게 감지되면 선명도를 자동으로 잠깐 낮추고, 부드러워지면 다시 원래대로 올립니다. 선명도가 높을 때만 동작하며, 끊김이 줄어드는 대신 선명도가 잠깐 약해질 수 있어요.",
  };

  // 아래 공간이 부족한(패널 하단 근처) 항목은 팝오버를 아이콘 위쪽에 띄운다.
  const INFO_ABOVE = new Set([
    "sharpness",
    "shadows",
    "highlights",
    "gamma",
    "auto-sharpen",
  ]);

  function infoIcon(key) {
    return `<button type="button" class="cheese-vf-info" data-info="${key}" aria-label="설명 보기" tabindex="0">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2"></circle>
        <path d="M12 11v5" stroke="currentColor" stroke-width="2" stroke-linecap="round"></path>
        <circle cx="12" cy="7.5" r="1.2" fill="currentColor"></circle>
      </svg>
    </button>`;
  }

  // 중립(보정 없음) 필터 값.
  function neutralFilters() {
    const out = {};
    for (const key of PARAM_KEYS) out[key] = PARAMS[key].neutral;
    return out;
  }

  // 프리셋 정의. 방송 장르별 화면 보정 위주로 구성한다. filters는 PARAMS 키의
  // 부분집합이며, 빠진 키는 중립값으로 채워진다.
  const PRESETS = {
    // 모든 값이 중립(보정 없음)인 원본 상태. 켜도 화면 변화가 없는 게 정상이며,
    // 다른 프리셋에서 보정 없는 상태로 되돌리는 기준점이다.
    default: { label: "원본", filters: {} },
    // 최초 사용 시의 기본 프리셋: 전반적 화질 향상(선명도·대비·채도·그림자 소폭↑). 장르 특화가
    // 아니라 어떤 방송에도 무난하게 또렷해지는 정도로 잡는다(game/sports 사이 수준). 이
    // 프리셋을 적용할 때 auto-sharpen 도 함께 켜 저사양에서 끊기면 선명도가 자동 저감된다.
    beginner: {
      label: "화질 향상",
      filters: {
        sharpness: 30,
        contrast: 1.06,
        saturation: 1.08,
        shadows: 15,
        brightness: 1.02,
      },
    },
    fps: {
      // FPS 게임: 어두운 구석의 적 식별이 핵심. 그림자를 끌어올리고 감마를 낮춰
      // 암부 디테일을 살리고, 선명도·대비로 윤곽을 또렷하게.
      label: "FPS 게임",
      filters: {
        shadows: 38,
        gamma: 0.8,
        contrast: 1.08,
        sharpness: 45,
        saturation: 1.05,
      },
    },
    moba: {
      // 롤·AOS: 화려한 스킬 이펙트와 UI. 채도·선명도로 색을 살리고 대비로
      // 미니맵·체력바 가독성을 높인다.
      label: "롤·AOS",
      filters: {
        saturation: 1.22,
        contrast: 1.08,
        sharpness: 35,
        brightness: 1.03,
      },
    },
    game: {
      // 일반 게임: 무난하게 생생한 화질. 채도·대비·선명도를 고르게 부스트.
      label: "게임 일반",
      filters: {
        saturation: 1.15,
        contrast: 1.06,
        sharpness: 28,
        brightness: 1.02,
      },
    },
    horror: {
      // 공포 게임: 어두운 화면에서 적·단서 식별이 핵심. 그림자를 강하게 끌어올리고
      // 감마를 낮춰 암부 디테일을 살리되, 분위기 유지를 위해 밝기는 과하지 않게.
      // 선명도로 디테일을, 약간의 대비로 평평해지는 것을 막는다.
      label: "공포 게임",
      filters: {
        shadows: 50,
        gamma: 0.7,
        brightness: 1.06,
        sharpness: 25,
        contrast: 1.05,
      },
    },
    outdoor: {
      // 야외방송: 역광·하늘 날아감 보정. 하이라이트를 내려 밝은 부분을 되살리고
      // 그림자를 올려 어두운 인물을 살린다. 채도로 풍경을 생생하게.
      label: "야외방송",
      filters: {
        highlights: -28,
        shadows: 26,
        saturation: 1.12,
        contrast: 1.04,
        sharpness: 20,
      },
    },
    sports: {
      // 스포츠 중계: 빠른 움직임 + 잔디·유니폼 색. 채도·선명도·대비로 또렷하게,
      // 색온도는 살짝 시원하게 잡아 중계 화면 느낌.
      label: "스포츠",
      filters: {
        saturation: 1.18,
        contrast: 1.1,
        sharpness: 40,
        temperature: -8,
      },
    },
    food: {
      // 먹방·쿡방: 음식이 먹음직스럽게. 따뜻한 색온도 + 채도로 식감을 살리고
      // 밝기를 살짝 올려 화사하게.
      label: "먹방·쿡방",
      filters: {
        temperature: 28,
        saturation: 1.2,
        brightness: 1.05,
        contrast: 1.04,
      },
    },
    cam: {
      // 캠방송(인물): 피부톤이 자연스럽게. 과한 채도·대비를 피하고 살짝 따뜻하게,
      // 그림자를 약간 띄워 얼굴이 부드럽게 보이도록.
      label: "캠방송",
      filters: {
        saturation: 1.06,
        contrast: 0.97,
        temperature: 12,
        shadows: 14,
        highlights: -8,
      },
    },
    vtuber: {
      // 버츄얼 방송: 라이브2D/3D 아바타 색을 자연스럽게 살리되, 쨍하고 밝은 느낌은
      // 피하고 차분하게. 채도·선명도를 과하지 않게 두고 밝기는 원본 유지, 대비를
      // 살짝 낮춰 부드러운 톤으로.
      label: "버츄얼",
      filters: {
        saturation: 1.06,
        sharpness: 12,
        temperature: 6,
        contrast: 0.99,
      },
    },
    anime: {
      // 애니·2D: 만화·애니메이션·일러스트. 이미 또렷한 라인아트라 채도·선명도를 강조해
      // 색을 화사하게, 선을 또렷하게. 대비를 살짝 올려 색면을 선명하게 구분한다.
      label: "애니·2D",
      filters: {
        saturation: 1.18,
        sharpness: 22,
        contrast: 1.05,
        brightness: 1.02,
      },
    },
    night: {
      // 야간 시청: 밝기·대비를 낮추고 색온도를 따뜻하게 해 눈 피로를 줄인다.
      label: "야간 시청",
      filters: {
        brightness: 0.85,
        contrast: 0.95,
        temperature: 28,
        highlights: -20,
      },
    },
    cinema: {
      // 시네마틱: 대비를 올리고 채도를 약간 낮춰 영화 같은 톤. 그림자를 진하게.
      label: "시네마틱",
      filters: {
        contrast: 1.18,
        saturation: 0.9,
        shadows: -18,
        highlights: -10,
        temperature: 12,
      },
    },
  };

  // ⚠ 초기 프리셋은 '원본'이 아니라 '화질 향상'이다. default 프리셋은 모든 값이
  //   중립이라 처음 좌클릭으로 켜면 화면이 그대로여서 "켜져도 아무 일이 없다"고
  //   느끼게 된다. 예전 초보자용 원클릭이 강제하던 값을 초기값으로 옮긴 것.
  const DEFAULT_STATE = () => ({
    enabled: false,
    preset: "beginner",
    // 프리셋 filters는 부분집합이라 빠진 키를 중립값으로 채워야 한다.
    filters: { ...neutralFilters(), ...PRESETS.beginner.filters },
    customPresets: [],
    userDisabled: false, // 이 채널에서 사용자가 직접 끔(항상 켜기 opt-out)
    userPickedPreset: false, // 이 채널에서 사용자가 프리셋을 직접 고름
  });

  let state = DEFAULT_STATE();
  let currentPageKey = null;
  let currentMediaId = null;
  let activeTab = "presets";
  let appliedVideo = null; // 현재 필터가 걸린 video(전환 감지용)

  // 선명도 자동 조절(전역, localStorage). 켜면 프레임 드롭 시 effectiveScale를 낮춘다.
  let autoSharpenEnabled = loadAutoSharpen();
  // 자동 조절이 곱하는 선명도 배율(1=원래대로, 0=선명도 없음). 사용자가 설정한
  // state.filters.sharpness는 건드리지 않고, 적용 단계에서만 이 배율을 곱한다.
  let autoSharpenScale = 1;
  // 실제 video 프레임 품질 측정 상태.
  let frameMon = {
    timer: 0,
    video: null,
    lastTotal: 0,
    lastDropped: 0,
    badSamples: 0,
    goodSamples: 0,
    lastAdjustAt: 0,
  };

  function loadAutoSharpen() {
    try {
      const saved = window.localStorage.getItem(AUTO_SHARPEN_KEY);
      // 미설정 환경은 성능 보호를 기본으로 켠다. 사용자가 명시적으로 끈 "0"은 유지.
      return saved == null ? true : saved === "1";
    } catch {
      return true;
    }
  }

  // ── 커스텀 프리셋/공유 상태 ────────────────────────────────────────────────
  // 바로 고치는 중인 내 프리셋 id(내장 프리셋 '복제'·이름 바꾸기 창의 '값 고치기'). 오디오 믹서와 같다.
  let liveEditId = "";
  let liveSaveTimer = 0;
  let customDialog = null; // { type:"edit"|"delete", id }
  let customExportOpen = false;
  let customImportOpen = false;
  let customExportSelected = new Set();
  let customImportText = "";
  let customShareMsg = null; // { kind, text }
  let globalDefaultPreset = { enabled: false, preset: "default" };
  // 전역 커스텀 프리셋을 storage 에서 한 번이라도 받아왔는지. 이 값이 false 인 채로
  // 저장하면(부팅 직후 로드 전 save 등) 아직 빈 state.customPresets 로 전역 프리셋을
  // 덮어써 전부 삭제될 수 있다(사용자 프리셋 자동 삭제 버그). 로드 전 저장에서는
  // customPresets 를 아예 보내지 않아, content.js 가 전역 프리셋을 유지하게 한다.
  let presetsLoaded = false;
  // 채널별 저장 설정을 받아오기 전에는 '항상 켜기'를 실행하지 않는다. 새 탭에서 video가
  // storage 응답보다 먼저 준비되면 기본 state를 켜고 저장해 기존 채널 프리셋을 덮을 수 있다.
  let stateLoaded = false;
  const STATE_LOAD_RETRY_MS = 400;
  const STATE_LOAD_MAX_ATTEMPTS = 4;
  let stateLoadRetryTimer = 0;
  let stateLoadAttempts = 0;
  // 전역 기본값 재방문 동작(global=전역값 우선 | channel=직접 선택 우선, 기본 global).
  let globalDefaultMode = "global";
  // 채널의 '원래 선택'(전역 적용 전) 스냅샷 — 전역값이 채널 저장을 덮어쓰지 않게.
  let channelBaseState = null;

  // 프리셋에서 벗어나 수정된 상태인지(head에 "프리셋 추가"/"초기화" 표시).
  let presetDirty = false;
  let dirtyFromName = "";
  let dirtyFromKey = "";
  let quickSaveOpen = false;
  let alwaysOnOffAsk = false; // '항상 켜기' 중 패널 전원 끄기 확인 모달

  // ── 페이지 식별 / 채널id 해석 (오디오 믹서와 동일) ────────────────────────
  function getPageKey() {
    const live = location.pathname.match(/^\/live\/([0-9a-f]{32})/i);
    if (live) return `live:${live[1]}`;
    const vod = location.pathname.match(/^\/video\/(\d+)/);
    if (vod) return `video:${vod[1]}`;
    return null;
  }

  const videoChannelCache = new Map();

  async function fetchChannelIdFromApi(videoNo) {
    try {
      const res = await fetch(
        `https://api.chzzk.naver.com/service/v2/videos/${videoNo}`,
        { credentials: "include", headers: { accept: "application/json" } },
      );
      if (!res.ok) return null;
      const json = await res.json();
      const id = json?.content?.channel?.channelId;
      return typeof id === "string" && /^[0-9a-f]{32}$/i.test(id) ? id : null;
    } catch {
      return null;
    }
  }

  async function resolveChannelId(pageKey) {
    if (!pageKey) return null;
    if (pageKey.startsWith("live:")) return pageKey.slice(5);
    if (pageKey.startsWith("video:")) {
      const videoNo = pageKey.slice(6);
      if (videoChannelCache.has(videoNo)) return videoChannelCache.get(videoNo);
      const fromApi = await fetchChannelIdFromApi(videoNo);
      if (fromApi) {
        videoChannelCache.set(videoNo, fromApi);
        // 오디오 믹서와 같은 탭 내 상한. 채널 설정 저장소는 변경하지 않는다.
        while (videoChannelCache.size > 300) {
          videoChannelCache.delete(videoChannelCache.keys().next().value);
        }
      }
      return fromApi;
    }
    return null;
  }

  function findPlayer() {
    return (
      document.querySelector(".pzp-pc") ||
      document.querySelector(".webplayer-internal-core") ||
      document
        .querySelector("video")
        ?.closest(".pzp-pc, .webplayer-internal-core, [class*='player']")
    );
  }

  function findVideo() {
    const player = findPlayer();
    return player?.querySelector("video") || document.querySelector("video");
  }

  // ── 필터 적용 ──────────────────────────────────────────────────────────────
  // 색온도/색조 → feColorMatrix의 RGB 채널 곱. 따뜻함은 R↑·B↓, 차가움은 반대.
  // 색조는 G(초록)↔R·B(자홍) 균형. 강도는 ±100을 약 ±0.3 배율 변화로 매핑.
  function temperatureMatrix(temp, tint) {
    const t = temp / 100; // -1..1
    const g = tint / 100; // -1..1
    const rMul = 1 + 0.3 * t - 0.1 * g;
    const gMul = 1 + 0.15 * g;
    const bMul = 1 - 0.3 * t - 0.1 * g;
    // feColorMatrix(type=matrix) 4x5 행렬. 대각선에 채널 배율만 둔다.
    return [
      rMul,
      0,
      0,
      0,
      0,
      0,
      gMul,
      0,
      0,
      0,
      0,
      0,
      bMul,
      0,
      0,
      0,
      0,
      0,
      1,
      0,
    ].join(" ");
  }

  // 그림자/하이라이트 → feComponentTransfer(type=table)의 톤 곡선 제어점.
  // shadows는 곡선의 하단(어두운 입력)을, highlights는 상단(밝은 입력)을 올리고 내린다.
  function toneTable(shadows, highlights) {
    const s = shadows / 100; // -1..1
    const h = highlights / 100; // -1..1
    // 5점 곡선(0, .25, .5, .75, 1)의 y값. 양 끝(0,1)은 고정, 중간을 보정.
    const p1 = clamp01(0.25 + 0.22 * s);
    const p2 = clamp01(0.5 + 0.12 * s + 0.12 * h);
    const p3 = clamp01(0.75 + 0.22 * h);
    return `0 ${round3(p1)} ${round3(p2)} ${round3(p3)} 1`;
  }

  function clamp01(n) {
    return Math.max(0, Math.min(1, n));
  }
  function round3(n) {
    return Math.round(n * 1000) / 1000;
  }

  // 선명도(언샤프) → feConvolveMatrix 3x3 커널. 강도에 따라 중심/주변 가중 조정.
  function sharpenKernel(amount) {
    const a = amount / 100; // 0..1
    const center = 1 + 4 * a;
    const side = -a;
    return `0 ${round3(side)} 0 ${round3(side)} ${round3(center)} ${round3(side)} 0 ${round3(side)} 0`;
  }

  // 실제 적용할 선명도 = 사용자 설정 × 자동 조절 배율. 자동 조절이 꺼져 있으면
  // autoSharpenScale가 1로 고정되어 사용자 설정 그대로다.
  function effectiveSharpness() {
    return state.filters.sharpness * autoSharpenScale;
  }

  function ensureSvgFilter() {
    let svg = document.getElementById(SVG_FILTER_ID + "-root");
    if (svg) return svg;
    svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.id = SVG_FILTER_ID + "-root";
    svg.setAttribute("width", "0");
    svg.setAttribute("height", "0");
    svg.style.position = "absolute";
    svg.style.width = "0";
    svg.style.height = "0";
    svg.style.pointerEvents = "none";
    // 필터 영역을 영상에 정확히 맞춘다(x/y=0, w/h=100%). 기본값(-10%~120%)은 영상보다
    // 넓은 영역을 처리해 가장자리에 여백 테두리가 보일 수 있다. filterUnits 는 기본
    // objectBoundingBox 라 %가 영상 크기 기준이다.
    svg.innerHTML = `<defs><filter id="${SVG_FILTER_ID}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"></filter></defs>`;
    document.body.appendChild(svg);
    return svg;
  }

  // 마지막으로 구성한 SVG 필터 내부 마크업(동일하면 재구성 생략 → 불필요한 리플로우 방지).
  let lastSvgInner = "";

  // SVG 필터를 "중립이 아닌 primitive만" 담아 구성한다(색온도/색조/감마/톤/선명도).
  // 선명도는 feConvolveMatrix로 처리한다 — 브라우저 하드웨어 가속이 켜져 있으면 GPU로
  // 돌아 충분히 빠르다(꺼져 있으면 무거우므로 패널에서 안내). canvas 오버레이는 전체화면
  // ·비율 문제를 일으켜 쓰지 않는다.
  function updateSvgFilter() {
    const filter = ensureSvgFilter().querySelector(`#${SVG_FILTER_ID}`);
    if (!filter) return;
    const f = state.filters;
    let inner = "";

    if (f.temperature !== 0 || f.tint !== 0) {
      inner += `<feColorMatrix type="matrix" values="${temperatureMatrix(f.temperature, f.tint)}"></feColorMatrix>`;
    }
    if (f.gamma !== 1) {
      const exp = round3(f.gamma);
      inner += `<feComponentTransfer><feFuncR type="gamma" exponent="${exp}"></feFuncR><feFuncG type="gamma" exponent="${exp}"></feFuncG><feFuncB type="gamma" exponent="${exp}"></feFuncB></feComponentTransfer>`;
    }
    if (f.shadows !== 0 || f.highlights !== 0) {
      const table = toneTable(f.shadows, f.highlights);
      inner += `<feComponentTransfer><feFuncR type="table" tableValues="${table}"></feFuncR><feFuncG type="table" tableValues="${table}"></feFuncG><feFuncB type="table" tableValues="${table}"></feFuncB></feComponentTransfer>`;
    }
    const sharp = effectiveSharpness();
    if (sharp > 0) {
      // edgeMode="duplicate": 가장자리 픽셀을 복제해 컨볼루션 샘플링한다. 지정하지 않으면
      // 일부 브라우저가 필터 영역 밖을 투명(none)으로 확장해, 영상 가장자리에 얇은 테두리
      // (검은/밝은 선)가 생긴다. duplicate 로 그 테두리를 없앤다.
      inner += `<feConvolveMatrix order="3" edgeMode="duplicate" preserveAlpha="true" kernelMatrix="${sharpenKernel(sharp)}"></feConvolveMatrix>`;
    }

    if (inner !== lastSvgInner) {
      filter.innerHTML = inner;
      lastSvgInner = inner;
    }
  }

  // CSS filter 함수 문자열. brightness는 밝기·노출을 곱해 합산한다. SVG 보정이
  // 필요하면 url() 필터를 덧붙인다.
  function buildCssFilter() {
    const f = state.filters;
    const brightness = round3(f.brightness * f.exposure);
    const parts = [
      `brightness(${brightness})`,
      `contrast(${round3(f.contrast)})`,
      `saturate(${round3(f.saturation)})`,
    ];
    if (needsSvgFilter()) parts.push(`url(#${SVG_FILTER_ID})`);
    return parts.join(" ");
  }

  // 색온도/색조/감마/톤/선명도 중 하나라도 중립이 아니면 SVG 필터가 필요하다.
  function needsSvgFilter() {
    const f = state.filters;
    return (
      f.temperature !== 0 ||
      f.tint !== 0 ||
      f.gamma !== 1 ||
      f.shadows !== 0 ||
      f.highlights !== 0 ||
      effectiveSharpness() > 0
    );
  }

  // 실제 화면 변화가 없는 중립 상태에는 filter 속성을 아예 걸지 않는다. CSS의
  // brightness(1) 같은 no-op도 video를 별도 합성 경로로 보낼 수 있어 RTX VSR 등
  // 브라우저/드라이버의 영상 향상 기능과 불필요하게 경합할 수 있다.
  function hasEffectiveFilter() {
    const f = state.filters;
    return (
      round3(f.brightness * f.exposure) !== 1 ||
      round3(f.contrast) !== 1 ||
      round3(f.saturation) !== 1 ||
      needsSvgFilter()
    );
  }

  // 필터를 video에 적용한다. 모든 보정을 video에 직접 CSS(밝기/대비/채도) + SVG
  // (색온도/색조/감마/톤/선명도)로 건다. canvas 오버레이를 쓰지 않으므로 전체화면·
  // 비율·컨트롤에 영향을 주지 않는다.
  function applyState() {
    const video = findVideo();
    if (!video) return;
    if (!state.enabled) {
      clearFilter(video);
      return;
    }
    if (!hasEffectiveFilter()) {
      clearFilter(video);
      return;
    }
    // SVG 보정(색온도/감마/톤/선명도)이 필요할 때만 필터를 구성한다(불필요하면 비움).
    if (needsSvgFilter()) updateSvgFilter();
    else clearSvgFilter();
    const css = buildCssFilter();
    video.style.setProperty("filter", css, "important");
    video.classList.add("cheese-vf-target");
    ensureStyleRule(css);
    appliedVideo = video;

    // 선명도가 무거울 수 있는 수준이면 자동 조절 모니터를 켠다. 하드웨어 가속 안내는
    // 더 이상 필터 적용마다 세션 1회로 띄우지 않고, 사용자가 선명한 프리셋을 직접
    // 선택할 때만(applyPreset의 userSelected) 짧게 띄운다.
    if (state.filters.sharpness >= SHARPEN_HEAVY_THRESHOLD) {
      if (autoSharpenEnabled) startFrameMonitor();
      else stopFrameMonitor();
    } else {
      stopFrameMonitor();
      autoSharpenScale = 1; // 무거운 설정이 아니면 자동 감소분 원복
    }
  }

  // SVG 필터 내부를 비운다(primitive 패스 제거 + 캐시 리셋).
  function clearSvgFilter() {
    if (lastSvgInner === "") return;
    const filter = document.querySelector(`#${SVG_FILTER_ID}`);
    if (filter) filter.innerHTML = "";
    lastSvgInner = "";
  }

  // 클래스 셀렉터 규칙으로도 video에 필터를 적용(인라인 style이 지워질 때 대비).
  // 내용이 같으면 textContent를 재대입하지 않는다 — 매 tick 재대입하면 그 DOM
  // 변경이 전역 MutationObserver를 깨워 tick 무한 루프가 된다.
  function ensureStyleRule(css) {
    let style = document.getElementById(STYLE_ID);
    if (!style) {
      style = document.createElement("style");
      style.id = STYLE_ID;
      document.head.appendChild(style);
    }
    const rule = `video.cheese-vf-target { filter: ${css} !important; }`;
    if (style.textContent !== rule) style.textContent = rule;
  }

  function clearFilter(video) {
    const v = video || appliedVideo || findVideo();
    if (v) {
      v.style.removeProperty("filter");
      v.classList.remove("cheese-vf-target");
    }
    const style = document.getElementById(STYLE_ID);
    if (style) style.textContent = "";
    clearSvgFilter();
    stopFrameMonitor();
    autoSharpenScale = 1;
    appliedVideo = null;
  }

  // ── 하드웨어(GPU) 가속 감지 ────────────────────────────────────────────────
  // chrome://gpu 상태를 읽는 확장 API 는 없으므로, WebGL 실제 렌더러 문자열로
  // 소프트웨어 렌더러(=가속 꺼짐) 여부를 판정한다. 세션 중 안 바뀌어 1회 캐시.
  // 반환: true(가속)/false(소프트웨어)/null(판정 불가).
  let gpuAcceleratedCache; // undefined=미조회
  function isGpuAccelerated() {
    if (gpuAcceleratedCache !== undefined) return gpuAcceleratedCache;
    let result = null;
    try {
      const canvas = document.createElement("canvas");
      const gl =
        canvas.getContext("webgl") || canvas.getContext("experimental-webgl");
      if (gl) {
        const dbg = gl.getExtension("WEBGL_debug_renderer_info");
        const renderer = dbg
          ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || "")
          : "";
        if (renderer) {
          result =
            !/swiftshader|llvmpipe|software|basic render|microsoft basic/i.test(
              renderer,
            );
        }
        gl.getExtension("WEBGL_lose_context")?.loseContext?.();
      } else {
        result = false; // WebGL 자체 불가 → 가속 꺼짐일 가능성 높음
      }
    } catch {
      result = null;
    }
    gpuAcceleratedCache = result;
    return result;
  }

  // ── 하드웨어 가속 안내 ─────────────────────────────────────────────────────
  // 가속이 꺼진 브라우저는 필터를 매 프레임 CPU 로 합성해 프레임이 크게 떨어진다(가속 끔 +
  // 필터 켬에서 드랍 52~69%). 예전에는 선명한 프리셋을 직접 고를 때만 안내해, 버튼·단축키로
  // 켠 필터(처음 기본 '화질 향상')가 원인인 줄 알 수 없었다.
  // - 가속 꺼짐(false): 보정이 걸린 필터가 켜질 때·프리셋을 고를 때마다 안내한다.
  // - 판정 불가(null): 선명도가 높을 때만 안내한다(가속이 켜져 있을 수도 있어 헛 안내를 줄인다).
  // - 가속 켜짐(true)이면 안내하지 않는다. 페이지 진입 자동 켜기는 이 탭에서 한 번만.
  let hwNoticeAutoShown = false;
  function maybeShowHwNotice({ auto = false } = {}) {
    if (!videoFilterHwNotice) return;
    if (!state.enabled || !hasEffectiveFilter()) return;
    const gpu = isGpuAccelerated();
    if (gpu === true) return;
    // 확인 카드에서 '그대로 켜기'를 고른 탭은 이미 알고 켠 것이라 다시 띄우지 않는다.
    if (gpu === false && accelContinuedThisTab) return;
    if (gpu === null && state.filters.sharpness < SHARPEN_HEAVY_THRESHOLD) return;
    if (auto) {
      if (hwNoticeAutoShown) return;
      hwNoticeAutoShown = true;
    }
    showHwToast(gpu === false);
  }

  // ── 가속 꺼짐 확인 카드 ─────────────────────────────────────────────────────
  // 가속이 꺼진 것이 확실하면(isGpuAccelerated false) 직접 켤 때 필터를 바로 켜지 않고 먼저 묻는다.
  // 켠 뒤에 뜨는 안내만으로는, 단축키를 잘못 눌러 켜진 필터가 끊김의 원인인 줄 알기 어려웠다.
  // - 판정 불가(null)면 묻지 않는다(가속이 켜진 사람까지 막을 수 있다). 켠 뒤 안내만 한다.
  // - 자동 켜기(항상 켜기·방문 시 켜기)는 묻지 않는다(탭에서 한 번 안내).
  // - '그대로 켜기'를 고르면 이 탭에서는 다시 묻지 않는다. '다음부터 묻지 않고 켜기'면 설정을 끈다.
  // - 가속 설정은 바꾼 뒤 브라우저를 다시 시작해야 적용된다(문구에 적는다).
  const ACCEL_CONFIRM_ID = "cheese-vf-accel-confirm";
  const IS_FIREFOX = /firefox/i.test(navigator.userAgent || "");
  let accelContinuedThisTab = false;
  let accelConfirmCleanup = null;

  function filtersHaveEffect(filters) {
    const prev = state.filters;
    state.filters = filters;
    try {
      return hasEffectiveFilter();
    } finally {
      state.filters = prev;
    }
  }

  function needsAccelConfirm(filters = state.filters) {
    if (!videoFilterHwNotice || accelContinuedThisTab) return false;
    if (!filtersHaveEffect(filters)) return false; // '원본'처럼 보정이 없으면 부담도 없다
    return isGpuAccelerated() === false;
  }

  function isAccelConfirmOpen() {
    return Boolean(document.getElementById(ACCEL_CONFIRM_ID));
  }

  function closeAccelConfirm() {
    accelConfirmCleanup?.();
    accelConfirmCleanup = null;
    document.getElementById(ACCEL_CONFIRM_ID)?.remove();
    releaseControlsVisible("vfaccel");
  }

  // 필터를 켜는 동작(run)을 가속 확인 뒤로 미룬다. 바로 실행했으면 true.
  function runAfterAccelConfirm(run, filters = state.filters) {
    if (!needsAccelConfirm(filters)) {
      run();
      return true;
    }
    showAccelConfirm(run);
    return false;
  }

  function showAccelConfirm(onContinue) {
    closeAccelConfirm();
    document.getElementById(TOAST_ID)?.remove();
    const button = document.querySelector(`.${BUTTON_CLASS}`);
    const root = getPanelRoot(button) || findPlayer();
    if (!root) {
      onContinue();
      return;
    }
    if (getComputedStyle(root).position === "static") {
      root.style.position = "relative";
    }
    const card = document.createElement("div");
    card.id = ACCEL_CONFIRM_ID;
    card.className = "cheese-vf-accel-confirm";
    card.setAttribute("role", "alertdialog");
    card.setAttribute("aria-label", "하드웨어 가속이 꺼져 있어요");
    const openLabel = IS_FIREFOX ? "주소 복사" : "가속 설정 열기";
    card.innerHTML = `
      <strong class="cheese-vf-accel-title">하드웨어 가속이 꺼져 있어요</strong>
      <p class="cheese-vf-accel-desc">가속이 꺼진 브라우저에서 비디오 필터를 켜면 영상이 끊길 수 있어요.</p>
      <p class="cheese-vf-accel-desc">브라우저 설정에서 <b>그래픽(하드웨어) 가속</b>을 켜고 <b>브라우저를 다시 시작</b>하면 끊김 없이 쓸 수 있어요.</p>
      <code class="cheese-vf-accel-url">${SETTINGS_URL}</code>
      <label class="cheese-vf-accel-remember"><input type="checkbox" data-vf-accel-remember> 다음부터 묻지 않고 켜기</label>
      <div class="cheese-vf-accel-actions">
        <button type="button" data-vf-accel-cancel>취소</button>
        <button type="button" data-vf-accel-continue>그대로 켜기</button>
        <button type="button" class="is-primary" data-vf-accel-open>${openLabel}</button>
      </div>`;
    root.appendChild(card);
    keepControlsVisible(root, "vfaccel");
    card.style.left = `${PANEL_RIGHT_PX}px`;
    card.style.bottom = `${PANEL_BOTTOM_PX}px`;

    card.querySelector("[data-vf-accel-cancel]").addEventListener("click", () => {
      closeAccelConfirm();
    });
    card.querySelector("[data-vf-accel-continue]").addEventListener("click", () => {
      accelContinuedThisTab = true;
      if (card.querySelector("[data-vf-accel-remember]")?.checked) {
        videoFilterHwNotice = false;
        window.postMessage(
          { source: "cheese-video-filter", type: "save-hw-notice", enabled: false },
          BRIDGE_ORIGIN,
        );
      }
      closeAccelConfirm();
      onContinue();
    });
    card.querySelector("[data-vf-accel-open]").addEventListener("click", (e) => {
      const btn = e.currentTarget;
      if (IS_FIREFOX) {
        // Firefox 확장은 about: 설정 페이지를 열 수 없다.
        copyText(SETTINGS_URL);
        btn.textContent = "복사됨! 주소창에 붙여 넣어 주세요";
        return;
      }
      window.postMessage(
        { source: "cheese-video-filter", type: "open-hw-settings" },
        BRIDGE_ORIGIN,
      );
      btn.textContent = "여는 중…";
    });
    // 배경이 설정 탭을 열었는지 알려 준다. 못 열면 주소를 복사한다.
    const onOpened = (e) => {
      if (e.source !== window || e.data?.source !== "cheese-video-filter-content") return;
      if (e.data.type !== "hw-settings-opened") return;
      const btn = card.querySelector("[data-vf-accel-open]");
      if (e.data.ok) {
        closeAccelConfirm();
        showPresetOsd("가속을 켠 뒤 브라우저를 다시 시작해 주세요", 4000);
      } else if (btn) {
        copyText(SETTINGS_URL);
        btn.textContent = "복사됨! 주소창에 붙여 넣어 주세요";
      }
    };
    // Esc·카드 밖 누르기 = 취소. 필터 버튼을 다시 누르면 handleButtonClick 이 닫는다.
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      closeAccelConfirm();
    };
    const onDown = (e) => {
      if (card.contains(e.target)) return;
      if (e.target?.closest?.(`.${BUTTON_CLASS}`)) return;
      closeAccelConfirm();
    };
    window.addEventListener("message", onOpened);
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onDown, true);
    accelConfirmCleanup = () => {
      window.removeEventListener("message", onOpened);
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onDown, true);
    };
  }

  function showHwToast(accelOff = false) {
    document.getElementById(TOAST_ID)?.remove();
    const toast = document.createElement("div");
    toast.id = TOAST_ID;
    toast.className = "cheese-vf-toast";
    toast.setAttribute("role", "status");
    const title = accelOff ? "하드웨어 가속이 꺼져 있어요" : "선명도가 높은 필터예요";
    const desc = accelOff
      ? "비디오 필터가 켜져 있으면 영상이 끊길 수 있어요. 브라우저 설정에서 하드웨어 가속을 켜 주세요."
      : "영상이 버벅이면 브라우저 하드웨어 가속을 켜 주세요.";
    toast.innerHTML = `
      <div class="cheese-vf-toast-body">
        <strong>${title}</strong>
        <span>${desc}<br><code>${SETTINGS_URL}</code></span>
      </div>
      <div class="cheese-vf-toast-actions">
        <button type="button" data-vf-toast-copy>주소 복사</button>
        <button type="button" data-vf-toast-mute title="설정 > 비디오 필터에서 다시 켤 수 있어요">그만 보기</button>
        <button type="button" data-vf-toast-close aria-label="닫기">✕</button>
      </div>`;
    const root = findPlayer() || document.body;
    if (getComputedStyle(root).position === "static") {
      root.style.position = "relative";
    }
    root.appendChild(toast);
    const remove = () => toast.remove();
    toast
      .querySelector("[data-vf-toast-close]")
      ?.addEventListener("click", remove);
    toast
      .querySelector("[data-vf-toast-copy]")
      ?.addEventListener("click", (e) => {
        copyText(SETTINGS_URL);
        const btn = e.currentTarget;
        btn.textContent = "복사됨!";
        setTimeout(remove, 800);
      });
    toast
      .querySelector("[data-vf-toast-mute]")
      ?.addEventListener("click", () => {
        videoFilterHwNotice = false;
        window.postMessage(
          { source: "cheese-video-filter", type: "save-hw-notice", enabled: false },
          BRIDGE_ORIGIN,
        );
        remove();
      });
    window.setTimeout(
      remove,
      accelOff ? TOAST_ACCEL_OFF_DURATION_MS : TOAST_DURATION_MS,
    );
  }

  function copyText(text) {
    try {
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
      } else {
        fallbackCopy(text);
      }
    } catch {
      fallbackCopy(text);
    }
  }

  function fallbackCopy(text) {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.top = "-9999px";
      document.body.append(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    } catch {}
  }

  // ── 선명도 자동 조절(프레임 드롭 감지) ──────────────────────────────────────
  // 브라우저 확장은 CPU/GPU 사용률을 직접 못 읽으므로, video의 실제 재생 프레임 대비
  // 드롭 프레임 비율로 버벅임을 추정한다. 느린 상태가 이어지면 autoSharpenScale을
  // 낮추고, 안정 상태가 충분히 유지되면 다시 올린다. 사용자 설정값 자체는 보존한다.
  function setAutoSharpen(enabled, options = {}) {
    autoSharpenEnabled = Boolean(enabled);
    try {
      window.localStorage.setItem(AUTO_SHARPEN_KEY, enabled ? "1" : "0");
    } catch {}
    if (options.syncStorage !== false) {
      window.postMessage(
        {
          source: "cheese-video-filter",
          type: "save-auto-sharpen",
          enabled: autoSharpenEnabled,
        },
        BRIDGE_ORIGIN,
      );
    }
    if (!autoSharpenEnabled) {
      autoSharpenScale = 1;
      stopFrameMonitor();
      applyState(); // 원래 선명도로 복원
    } else if (
      state.enabled &&
      state.filters.sharpness >= SHARPEN_HEAVY_THRESHOLD
    ) {
      startFrameMonitor();
    }
    syncUI();
  }

  function requestStoredAutoSharpen() {
    window.postMessage(
      {
        source: "cheese-video-filter",
        type: "load-auto-sharpen",
        fallback: autoSharpenEnabled,
      },
      BRIDGE_ORIGIN,
    );
  }

  window.setTimeout(requestStoredAutoSharpen, 250);
  window.setTimeout(requestStoredAutoSharpen, 1500);

  // getVideoPlaybackQuality는 Chromium/Firefox 모두 지원한다. 오래된 환경에서는 webkit
  // 누적 카운터를 폴백으로 사용하고, 둘 다 없으면 자동 강등을 하지 않는다.
  function readVideoFrameQuality(video) {
    try {
      const q = video?.getVideoPlaybackQuality?.();
      const total = Number(q?.totalVideoFrames);
      const dropped = Number(q?.droppedVideoFrames);
      if (Number.isFinite(total) && Number.isFinite(dropped)) {
        return { total, dropped };
      }
      const webkitTotal = Number(video?.webkitDecodedFrameCount);
      const webkitDropped = Number(video?.webkitDroppedFrameCount);
      if (Number.isFinite(webkitTotal) && Number.isFinite(webkitDropped)) {
        return { total: webkitTotal, dropped: webkitDropped };
      }
    } catch {}
    return null;
  }

  function resetFrameSample(video, quality = readVideoFrameQuality(video)) {
    frameMon.video = video || null;
    frameMon.lastTotal = quality?.total || 0;
    frameMon.lastDropped = quality?.dropped || 0;
    frameMon.badSamples = 0;
    frameMon.goodSamples = 0;
  }

  function scheduleNextFrameSample() {
    if (frameMon.timer) return;
    frameMon.timer = setTimeout(() => {
      frameMon.timer = 0;
      if (
        document.hidden ||
        !autoSharpenEnabled ||
        !state.enabled ||
        state.filters.sharpness < SHARPEN_HEAVY_THRESHOLD
      )
        return;
      sampleVideoFrameQuality();
    }, FRAME_SAMPLE_INTERVAL_MS);
  }

  function startFrameMonitor() {
    if (
      frameMon.timer ||
      document.hidden ||
      !autoSharpenEnabled ||
      !state.enabled
    )
      return;
    const video = appliedVideo || findVideo();
    if (!video?.isConnected) return;
    if (frameMon.video !== video) resetFrameSample(video);
    scheduleNextFrameSample();
  }

  function stopFrameMonitor() {
    if (frameMon.timer) {
      clearTimeout(frameMon.timer);
      frameMon.timer = 0;
    }
    resetFrameSample(null, null);
  }

  function sampleVideoFrameQuality() {
    const video = appliedVideo || findVideo();
    if (!video?.isConnected) {
      stopFrameMonitor();
      return;
    }
    if (video !== frameMon.video) {
      resetFrameSample(video);
      scheduleNextFrameSample();
      return;
    }

    const quality = readVideoFrameQuality(video);
    if (!quality) return;
    const deltaTotal = quality.total - frameMon.lastTotal;
    const deltaDropped = Math.max(0, quality.dropped - frameMon.lastDropped);
    frameMon.lastTotal = quality.total;
    frameMon.lastDropped = quality.dropped;

    // 일시정지·버퍼링·표본 부족은 필터 성능으로 판정하지 않는다.
    if (
      video.paused ||
      video.ended ||
      video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA ||
      deltaTotal < FRAME_SAMPLE_MIN_TOTAL
    ) {
      frameMon.badSamples = 0;
      frameMon.goodSamples = 0;
      scheduleNextFrameSample();
      return;
    }

    const dropRatio = deltaDropped / Math.max(1, deltaTotal);
    evaluateFrameDropRatio(dropRatio);
    scheduleNextFrameSample();
  }

  function evaluateFrameDropRatio(dropRatio) {
    const now = Date.now();
    const severe = dropRatio >= FRAME_DROP_SEVERE_RATIO;
    if (dropRatio >= FRAME_DROP_BAD_RATIO) {
      frameMon.badSamples += 1;
      frameMon.goodSamples = 0;
    } else if (dropRatio <= FRAME_DROP_GOOD_RATIO) {
      frameMon.goodSamples += 1;
      frameMon.badSamples = 0;
    } else {
      frameMon.badSamples = 0;
      frameMon.goodSamples = 0;
    }

    if (
      (severe || frameMon.badSamples >= FRAME_BAD_SAMPLES_REQUIRED) &&
      autoSharpenScale > AUTO_MIN_SCALE &&
      now - frameMon.lastAdjustAt >= AUTO_ADJUST_COOLDOWN_MS
    ) {
      const step = severe ? AUTO_STEP * 2 : AUTO_STEP;
      autoSharpenScale = Math.max(AUTO_MIN_SCALE, autoSharpenScale - step);
      frameMon.lastAdjustAt = now;
      frameMon.badSamples = 0;
      reapplySharpenOnly();
    } else if (
      frameMon.goodSamples >= FRAME_GOOD_SAMPLES_REQUIRED &&
      autoSharpenScale < 1
    ) {
      autoSharpenScale = Math.min(1, autoSharpenScale + AUTO_STEP);
      frameMon.lastAdjustAt = now;
      frameMon.goodSamples = 0;
      reapplySharpenOnly();
    }
  }

  // 자동 조절로 선명도만 바뀔 때 호출. 전체 applyState 대신 SVG/CSS만 갱신해 가볍게.
  function reapplySharpenOnly() {
    if (!state.enabled) return;
    const video = appliedVideo || findVideo();
    if (!video) return;
    if (!hasEffectiveFilter()) {
      clearFilter(video);
      syncAutoSharpenStatus();
      return;
    }
    if (needsSvgFilter()) updateSvgFilter();
    else clearSvgFilter();
    const css = buildCssFilter();
    video.style.setProperty("filter", css, "important");
    ensureStyleRule(css);
    syncAutoSharpenStatus();
  }

  function setEnabled(enabled) {
    state.enabled = enabled;
    if (enabled) applyState();
    else clearFilter();
    saveState();
    syncUI();
  }

  // 필터가 활성인데 video가 바뀌었으면(SPA 이동 등) 새 video에 다시 적용.
  function ensureAppliedFilter() {
    if (!state.enabled) return;
    const video = findVideo();
    if (!video) return;
    if (!hasEffectiveFilter()) {
      if (appliedVideo || video.classList.contains("cheese-vf-target")) {
        clearFilter(video);
      }
      return;
    }
    if (
      video !== appliedVideo ||
      !video.classList.contains("cheese-vf-target")
    ) {
      applyState();
    }
  }

  // 값 조정 시 꺼져 있으면 자동으로 켠다(오디오 믹서 ensureMixerEnabled와 동일 의도).
  function ensureFilterEnabled() {
    if (state.enabled) return;
    state.enabled = true;
    applyState();
  }

  // '항상 켜기'(전역) 자동 활성화. 채널 설정 로드 후/플래그 수신/페이지 전환 시 시도.
  // 사용자가 이 채널에서 직접 끈 경우(userDisabled)는 존중한다. 비디오 필터는
  // CSS/SVG 기반이라 오디오처럼 제스처/AudioContext 게이트가 필요 없다.
  function maybeAutoEnableFilter() {
    if (!videoFilterAlwaysOn && !videoFilterDefaultOn) return;
    if (!stateLoaded) return; // 채널 프리셋/직접 끔 상태를 먼저 복원
    if (featureFlags.videoFilter) return; // 기능 숨김 상태면 자동 활성 안 함
    // 이번 페이지에서 직접 껐으면 다시 켜지 않는다(세션 한정, 저장 안 함).
    if (videoFilterDefaultOffThisPage) return;
    // ⚠ 저장된 채널 제외(userDisabled)는 '항상 켜기'의 장치다. '기본 켜짐'만 켜진
    //   경우에는 매번 켜진 채로 시작해야 해서 예전 기록으로 막지 않는다. 둘 다
    //   켜져 있으면 더 엄격한 '항상 켜기' 규칙을 따른다.
    if (state.userDisabled && (videoFilterAlwaysOn || !videoFilterDefaultOn)) {
      return;
    }
    if (state.enabled) return; // 이미 켜짐
    if (!findVideo()) return; // video 준비 전이면 다음 기회
    setEnabled(true);
    maybeShowHwNotice({ auto: true });
  }

  // ── 프리셋 적용/dirty 관리 ─────────────────────────────────────────────────
  function presetSnapshot(p) {
    return { ...neutralFilters(), ...(p?.filters || {}) };
  }

  function applyPreset(key, userSelected = false) {
    const p = PRESETS[key];
    if (!p) return;
    stopLiveEdit();
    // 꺼진 필터를 프리셋으로 켜는 것도 켜기다(가속 확인).
    if (userSelected && !state.enabled && needsAccelConfirm(presetSnapshot(p))) {
      showAccelConfirm(() => applyPreset(key, userSelected));
      return;
    }
    ensureFilterEnabled();
    state.preset = key;
    state.filters = presetSnapshot(p);
    // 사용자가 직접 고른 프리셋 → 채널의 '원래 선택'으로 확정(전역값이 켜져 있어도
    // 이 선택이 채널 저장·'직접 선택 우선' 재방문의 기준이 된다).
    state.userPickedPreset = true;
    channelBaseState = snapshotChannelPreset();
    clearPresetDirty();
    applyState();
    saveState();
    syncUI();
    // 사용자가 직접 고른 프리셋이면 하드웨어 가속 안내 조건을 본다(maybeShowHwNotice).
    if (userSelected) maybeShowHwNotice();
  }

  function resetToBasePreset() {
    if (!presetDirty || !dirtyFromKey) return;
    const key = dirtyFromKey;
    if (PRESETS[key]) {
      applyPreset(key);
    } else if (isRealPreset(key)) {
      applyCustomPreset(key);
    } else {
      return;
    }
    refreshPanelContent();
  }

  function isRealPreset(key) {
    if (!key || key === "custom") return false;
    if (PRESETS[key]) return true;
    return normalizeCustomPresets(state.customPresets).some(
      (p) => p.id === key,
    );
  }

  function presetDisplayName(key) {
    if (!key || key === "custom") return "";
    if (PRESETS[key]) return PRESETS[key].label;
    const custom = normalizeCustomPresets(state.customPresets).find(
      (p) => p.id === key,
    );
    return custom ? custom.name : "";
  }

  function normalizeGlobalDefaultPreset(value) {
    const config = value && typeof value === "object" ? value : {};
    return {
      enabled: config.enabled === true,
      preset: String(config.preset || "default"),
    };
  }

  function snapshotForPresetKey(key) {
    if (!key || key === "custom") return null;
    if (PRESETS[key]) return presetSnapshot(PRESETS[key]);
    const custom = normalizeCustomPresets(state.customPresets).find(
      (preset) => preset.id === key,
    );
    return custom ? cloneFilters(custom.filters) : null;
  }

  // 현재 채널 선택(프리셋 + 필터값)의 스냅샷.
  function snapshotChannelPreset() {
    return { preset: state.preset, filters: cloneFilters(state.filters) };
  }

  function applyGlobalDefaultPreset() {
    if (!globalDefaultPreset.enabled) return false;
    const key = globalDefaultPreset.preset || "default";
    const snapshot = snapshotForPresetKey(key);
    if (!snapshot) return false;
    state.preset = key;
    state.filters = cloneFilters(snapshot);
    clearPresetDirty();
    return true;
  }

  function enterCustomFromEdit() {
    ensureFilterEnabled();
    // 바로 고치는 중인 내 프리셋이면 그 프리셋에 담고 끝(벗어난 상태로 만들지 않는다).
    if (writeLiveEdit()) return;
    if (isRealPreset(state.preset)) {
      presetDirty = true;
      dirtyFromKey = state.preset;
      dirtyFromName = presetDisplayName(state.preset);
    }
    state.preset = "custom";
  }

  function clearPresetDirty() {
    presetDirty = false;
    dirtyFromName = "";
    dirtyFromKey = "";
    quickSaveOpen = false;
  }

  function createFiltersSnapshot() {
    return { ...state.filters };
  }

  function baseSnapshotForDirty() {
    if (!dirtyFromKey) return null;
    if (PRESETS[dirtyFromKey]) return presetSnapshot(PRESETS[dirtyFromKey]);
    const custom = normalizeCustomPresets(state.customPresets).find(
      (p) => p.id === dirtyFromKey,
    );
    return custom ? cloneFilters(custom.filters) : null;
  }

  function filtersEqual(a, b) {
    if (!a || !b) return false;
    const EPS = 1e-4;
    for (const key of PARAM_KEYS) {
      if (Math.abs((a[key] ?? 0) - (b[key] ?? 0)) > EPS) return false;
    }
    return true;
  }

  // 수정 후 값이 베이스 프리셋과 같아지면 dirty 해제.
  function reconcileDirtyAgainstBase() {
    if (!presetDirty || !dirtyFromKey) return false;
    const base = baseSnapshotForDirty();
    if (!base || !filtersEqual(createFiltersSnapshot(), base)) return false;
    state.preset = dirtyFromKey;
    clearPresetDirty();
    return true;
  }

  function cloneFilters(filters) {
    const out = neutralFilters();
    for (const key of PARAM_KEYS) {
      const n = Number(filters?.[key]);
      if (Number.isFinite(n)) out[key] = clampParam(key, n);
    }
    return out;
  }

  function clampParam(key, value) {
    const p = PARAMS[key];
    if (!p) return value;
    return Math.max(p.min, Math.min(p.max, value));
  }

  // ── 커스텀 프리셋 ──────────────────────────────────────────────────────────
  function normalizeCustomPresets(value) {
    if (!Array.isArray(value)) return [];
    return value.map(normalizeCustomPreset).filter(Boolean);
  }

  function normalizeCustomPreset(preset) {
    if (!preset || typeof preset !== "object") return null;
    const name = normalizePresetName(preset.name);
    if (!name) return null;
    return {
      id: String(preset.id || createPresetId()),
      name,
      filters: cloneFilters(preset.filters || preset),
    };
  }

  function createPresetId() {
    return `vf-${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 8)}`;
  }

  function normalizePresetName(value) {
    return String(value || "")
      .trim()
      .slice(0, CUSTOM_PRESET_NAME_MAX_LENGTH);
  }

  // 이름은 7자까지라 붙이는 표시('+'·번호)가 잘리지 않게 앞 이름을 줄여 맞춘다.
  function fitPresetName(base, tail = "") {
    const room = Math.max(1, CUSTOM_PRESET_NAME_MAX_LENGTH - tail.length);
    return normalizePresetName(`${String(base || "").trim().slice(0, room).trimEnd()}${tail}`);
  }

  // 겹치지 않는 이름. tail 은 늘 붙이는 표시(복제·고친 값은 '+').
  function uniquePresetName(base, tail = "") {
    const names = new Set(normalizeCustomPresets(state.customPresets).map((item) => item.name));
    const first = fitPresetName(base, tail) || "내 프리셋";
    if (!names.has(first)) return first;
    for (let i = 2; i < 200; i += 1) {
      const name = fitPresetName(base, `${tail}${i}`);
      if (!names.has(name)) return name;
    }
    return first;
  }

  // 저장 창에 미리 넣는 이름: 프리셋을 고쳤으면 'OOO+', 아니면 '내 프리셋 N'.
  function suggestedPresetName() {
    if (presetDirty && dirtyFromName) return uniquePresetName(dirtyFromName, "+");
    const names = new Set(normalizeCustomPresets(state.customPresets).map((item) => item.name));
    for (let n = names.size + 1; n < 1000; n += 1) {
      const name = n < 100 ? `내 프리셋 ${n}` : `프리셋 ${n}`;
      if (!names.has(name)) return name;
    }
    return "내 프리셋";
  }

  // 고친 원본이 내 프리셋이면 저장 창에서 그 프리셋에 덮어쓰기를 고를 수 있다.
  function overwritableCustomPreset() {
    if (!presetDirty || !dirtyFromKey) return null;
    return normalizeCustomPresets(state.customPresets).find((p) => p.id === dirtyFromKey) || null;
  }

  function openQuickSaveModal() {
    quickSaveOpen = true;
    customDialog = null;
    refreshPanelContent();
    const input = ui?.panel?.querySelector("[data-quicksave-name]");
    input?.focus();
    input?.select();
  }

  function closeQuickSaveModal() {
    quickSaveOpen = false;
    refreshPanelContent();
  }

  // 지금 값을 그대로 내 프리셋으로 저장한다(헤드의 '+ 프리셋 추가'와 커스텀 탭의 '프리셋 추가'가 같은 창).
  // overwrite 면 고친 원본(내 프리셋)에 덮어쓴다. 이름을 비우면 제안한 이름.
  function confirmQuickSave(panel, { overwrite = false } = {}) {
    const target = overwrite ? overwritableCustomPreset() : null;
    const input = panel.querySelector("[data-quicksave-name]");
    const name = target ? target.name : normalizePresetName(input?.value) || suggestedPresetName();
    const nextPreset = {
      id: target?.id || createPresetId(),
      name,
      filters: createFiltersSnapshot(),
    };
    const presets = normalizeCustomPresets(state.customPresets);
    const index = presets.findIndex((p) => p.id === nextPreset.id);
    if (index >= 0) presets[index] = nextPreset;
    else presets.push(nextPreset);
    state.customPresets = presets;
    state.preset = nextPreset.id;
    quickSaveOpen = false;
    clearPresetDirty();
    saveState({ forcePresets: true }); // 커스텀 저장 → 반드시 저장
    refreshPanelContent();
  }

  // ── 바로 고치기 ──
  function liveEditPreset() {
    if (!liveEditId || state.preset !== liveEditId) return null;
    return normalizeCustomPresets(state.customPresets).find((p) => p.id === liveEditId) || null;
  }

  function flushLivePresetSave() {
    if (!liveSaveTimer) return;
    clearTimeout(liveSaveTimer);
    liveSaveTimer = 0;
    saveState({ forcePresets: true });
  }

  function stopLiveEdit() {
    if (!liveEditId) return;
    flushLivePresetSave();
    liveEditId = "";
  }

  // enterCustomFromEdit 에서 부른다. 고치는 중인 내 프리셋이면 방금 바꾼 값을 그 프리셋에 담고 true.
  // ⚠ 프리셋 목록 저장은 손을 뗀 뒤 한 번만 한다(슬라이더를 움직일 때마다 목록을 저장하지 않게).
  function writeLiveEdit() {
    const target = liveEditPreset();
    if (!target) return false;
    const presets = normalizeCustomPresets(state.customPresets);
    const index = presets.findIndex((p) => p.id === target.id);
    presets[index] = { ...presets[index], filters: createFiltersSnapshot() };
    state.customPresets = presets;
    clearTimeout(liveSaveTimer);
    liveSaveTimer = window.setTimeout(flushLivePresetSave, 600);
    return true;
  }

  // 내장 프리셋 '복제': 그 값을 '○○+'로 내 프리셋에 넣고 바로 고칠 수 있게 조정 탭을 연다.
  function duplicateBuiltInPreset(key) {
    const p = PRESETS[key];
    if (!p) return;
    const preset = { id: createPresetId(), name: uniquePresetName(p.label, "+"), filters: presetSnapshot(p) };
    stopLiveEdit();
    state.customPresets = [...normalizeCustomPresets(state.customPresets), preset];
    saveState({ forcePresets: true });
    liveEditId = preset.id;
    applyCustomPresetConfirmed(preset.id); // 꺼져 있으면 가속 확인을 거친다
    activeTab = "adjust";
    refreshPanelContent();
  }

  // 이름 바꾸기 창의 '값 고치기': 그 프리셋을 적용하고 바로 고치기를 시작한다.
  function startLiveEditOf(id) {
    if (!normalizeCustomPresets(state.customPresets).some((p) => p.id === id)) return;
    if (liveEditId !== id) stopLiveEdit();
    liveEditId = id;
    applyCustomPresetConfirmed(id);
    activeTab = "adjust";
    refreshPanelContent();
  }

  // 꺼진 필터를 커스텀 프리셋으로 켤 때도 가속 확인을 거친다(패널·휠).
  function applyCustomPresetConfirmed(id) {
    const saved = normalizeCustomPresets(state.customPresets).find(
      (p) => p.id === id,
    );
    if (saved && !state.enabled && needsAccelConfirm(cloneFilters(saved.filters))) {
      showAccelConfirm(() => applyCustomPreset(id));
      return;
    }
    applyCustomPreset(id);
  }

  function applyCustomPreset(id, options = {}) {
    const saved = normalizeCustomPresets(state.customPresets).find(
      (p) => p.id === id,
    );
    if (!saved) return;
    if (liveEditId && liveEditId !== id) stopLiveEdit();
    if (!options.keepDraft) ensureFilterEnabled();
    state.filters = cloneFilters(saved.filters);
    state.preset = saved.id;
    // 사용자가 직접 커스텀 프리셋을 확정 적용한 경우만 채널 원본으로 기록(드래프트
    // 미리보기 중(keepDraft)은 아직 확정 아님).
    if (!options.keepDraft) {
      state.userPickedPreset = true;
      channelBaseState = snapshotChannelPreset();
    }
    clearPresetDirty();
    applyState();
    if (!options.keepDraft) saveState();
    syncUI();
  }

  function deleteCustomPreset(id) {
    state.customPresets = normalizeCustomPresets(state.customPresets).filter(
      (p) => p.id !== id,
    );
    const wasActive = state.preset === id;
    if (liveEditId === id) {
      clearTimeout(liveSaveTimer);
      liveSaveTimer = 0;
      liveEditId = "";
    }
    if (wasActive) {
      // 적용 중이던 커스텀이 삭제됨 → '아무 프리셋도 아닌' 상태로 두면 값 조정 시
      // 추가/초기화 버튼이 안 뜬다. 기본 프리셋으로 되돌려 다시 dirty 추적이 되게 한다.
      applyPreset("default");
    }
    // 삭제는 항상 customPresets 를 저장해야 한다(applyPreset 의 저장은 forcePresets 가
    // 아니므로 로드 전이면 삭제가 반영 안 될 수 있어, 여기서 강제 저장으로 확정).
    saveState({ forcePresets: true });
    refreshPanelContent();
  }

  function openCustomDialog(type, id) {
    customDialog = { type, id };
    refreshPanelContent();
  }

  function closeCustomDialog() {
    customDialog = null;
    refreshPanelContent();
  }

  // 이름 바꾸기 창: 이름만 바꾼다. liveEdit 이면 이름을 바꾼 뒤 그 프리셋 값 고치기를 시작한다.
  function confirmCustomPresetEdit(panel, id, { liveEdit = false } = {}) {
    const presets = normalizeCustomPresets(state.customPresets);
    const index = presets.findIndex((item) => item.id === id);
    if (index < 0) return;
    const name = normalizePresetName(panel.querySelector("[data-custom-edit-name]")?.value);
    customDialog = null;
    if (name && name !== presets[index].name) {
      presets[index] = { ...presets[index], name };
      state.customPresets = presets;
      saveState({ forcePresets: true });
    }
    if (liveEdit) startLiveEditOf(id);
    else refreshPanelContent();
  }

  // ── 내보내기/불러오기 ──────────────────────────────────────────────────────
  function openCustomExport() {
    customImportOpen = false;
    customDialog = null;
    customShareMsg = null;
    customExportSelected = new Set(
      normalizeCustomPresets(state.customPresets).map((p) => p.id),
    );
    customExportOpen = true;
    refreshPanelContent();
  }

  function openCustomImport() {
    customExportOpen = false;
    customDialog = null;
    customShareMsg = null;
    customImportText = "";
    customImportOpen = true;
    refreshPanelContent();
  }

  function closeCustomShare() {
    customExportOpen = false;
    customImportOpen = false;
    customShareMsg = null;
    refreshPanelContent();
  }

  function toggleExportPick(id, picked) {
    if (picked) customExportSelected.add(id);
    else customExportSelected.delete(id);
    customShareMsg = null;
    refreshPanelContent();
  }

  function toggleExportSelectAll() {
    const presets = normalizeCustomPresets(state.customPresets);
    if (customExportSelected.size === presets.length) {
      customExportSelected = new Set();
    } else {
      customExportSelected = new Set(presets.map((p) => p.id));
    }
    customShareMsg = null;
    refreshPanelContent();
  }

  function buildExportJson() {
    const selected = normalizeCustomPresets(state.customPresets).filter((p) =>
      customExportSelected.has(p.id),
    );
    return JSON.stringify(
      {
        type: PRESET_SHARE_TYPE,
        version: PRESET_SHARE_VERSION,
        presets: selected.map((p) => ({ name: p.name, filters: p.filters })),
      },
      null,
      2,
    );
  }

  async function copyExportJson() {
    if (!customExportSelected.size) return;
    try {
      await copyShareText(buildExportJson());
      customShareMsg = {
        kind: "ok",
        text: `${customExportSelected.size}개 프리셋을 복사했어요. 공유할 곳에 붙여넣으세요.`,
      };
    } catch {
      customShareMsg = {
        kind: "error",
        text: "복사에 실패했어요. 다시 시도해 주세요.",
      };
    }
    refreshPanelContent();
  }

  async function copyShareText(text) {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-9999px";
    document.body.append(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    if (!copied) throw new Error("copy failed");
  }

  function confirmCustomImport(panel) {
    const raw = (
      panel.querySelector("[data-import-text]")?.value ?? customImportText
    ).trim();
    customImportText = raw;
    if (!raw) {
      customShareMsg = { kind: "error", text: "붙여넣은 JSON이 비어 있어요." };
      refreshPanelContent();
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      customShareMsg = { kind: "error", text: "JSON 형식이 올바르지 않아요." };
      refreshPanelContent();
      return;
    }
    let rawPresets;
    if (Array.isArray(parsed)) {
      rawPresets = parsed;
    } else if (parsed && Array.isArray(parsed.presets)) {
      if (parsed.type && parsed.type !== PRESET_SHARE_TYPE) {
        customShareMsg = {
          kind: "error",
          text: "비디오 필터 프리셋 형식이 아니에요.",
        };
        refreshPanelContent();
        return;
      }
      rawPresets = parsed.presets;
    } else if (parsed && typeof parsed === "object") {
      rawPresets = [parsed];
    } else {
      customShareMsg = { kind: "error", text: "프리셋을 찾을 수 없어요." };
      refreshPanelContent();
      return;
    }
    const valid = rawPresets
      .map((p) =>
        normalizeCustomPreset(
          p && typeof p === "object" ? { ...p, id: createPresetId() } : p,
        ),
      )
      .filter(Boolean);
    if (!valid.length) {
      customShareMsg = {
        kind: "error",
        text: "유효한 프리셋이 없어요. JSON을 다시 확인해 주세요.",
      };
      refreshPanelContent();
      return;
    }
    const existing = normalizeCustomPresets(state.customPresets);
    state.customPresets = [...existing, ...valid];
    saveState({ forcePresets: true }); // 커스텀 가져오기 → 반드시 저장
    customImportOpen = false;
    customImportText = "";
    customShareMsg = {
      kind: "ok",
      text: `${valid.length}개 프리셋을 추가했어요.`,
    };
    refreshPanelContent();
  }

  // ── 설정 저장/복원 (content script에 위임) ───────────────────────────────
  let pendingUserEdit = false;

  // forcePresets: 사용자가 커스텀 프리셋을 직접 추가/수정/삭제한 저장(반드시 customPresets
  // 를 함께 저장해야 함). 그 외 자동 저장(채널 전환 직후 등)은 로드 전이면 customPresets 를
  // 생략해 빈 배열로 전역 프리셋을 덮어쓰지 않는다.
  function saveState(opts) {
    if (!currentMediaId) {
      pendingUserEdit = true;
      return;
    }
    window.postMessage(
      {
        source: "cheese-video-filter",
        type: "save",
        channelId: currentMediaId,
        state: serializeState(opts),
      },
      BRIDGE_ORIGIN,
    );
  }

  function serializeState(opts) {
    // 전역 기본값이 켜져 있으면 현재 state.preset/filters는 '전역값'이므로, 채널
    // 저장엔 채널의 원래 선택(channelBaseState)을 쓴다(전역값이 채널 저장을 덮어쓰지
    // 않게). enabled/userDisabled/customPresets 등 나머지는 현재 state를 저장한다.
    const base =
      globalDefaultPreset.enabled && channelBaseState
        ? channelBaseState
        : snapshotChannelPreset();
    const out = {
      enabled: state.enabled,
      preset: base.preset,
      filters: { ...base.filters },
      userDisabled: state.userDisabled === true,
      userPickedPreset: state.userPickedPreset === true,
    };
    // customPresets 저장 조건: 사용자가 직접 커스텀을 변경(forcePresets)했거나, 전역
    // 프리셋을 이미 수신(presetsLoaded)한 뒤. 채널 전환 직후 로드 전 자동 저장에서만
    // 생략해, 빈 배열로 전역 프리셋(videoFilter:presets)을 지우는 것을 막는다.
    if (opts?.forcePresets || presetsLoaded) {
      out.customPresets = normalizeCustomPresets(state.customPresets);
    }
    return out;
  }

  function requestState(mediaId) {
    if (!mediaId) return;
    window.postMessage(
      { source: "cheese-video-filter", type: "load", channelId: mediaId },
      BRIDGE_ORIGIN,
    );
    // MAIN/격리 world가 document_idle에 각각 주입되므로 아주 느린 초기화에서는 첫 요청이
    // 브리지 리스너보다 먼저 나갈 수 있다. 응답 전일 때만 제한적으로 다시 요청한다.
    if (
      stateLoaded ||
      currentMediaId !== mediaId ||
      stateLoadAttempts >= STATE_LOAD_MAX_ATTEMPTS
    ) {
      return;
    }
    stateLoadAttempts += 1;
    clearTimeout(stateLoadRetryTimer);
    stateLoadRetryTimer = window.setTimeout(() => {
      stateLoadRetryTimer = 0;
      if (!stateLoaded && currentMediaId === mediaId) requestState(mediaId);
    }, STATE_LOAD_RETRY_MS);
  }

  function resetStateLoadRetry() {
    clearTimeout(stateLoadRetryTimer);
    stateLoadRetryTimer = 0;
    stateLoadAttempts = 0;
  }

  window.addEventListener("message", (e) => {
    if (e.source !== window || e.data?.source !== "cheese-video-filter-content")
      return;
    if (e.data.type === "auto-sharpen-loaded") {
      setAutoSharpen(e.data.enabled === true, { syncStorage: false });
      return;
    }
    if (e.data.type === "loaded" && e.data.channelId === currentMediaId) {
      resetStateLoadRetry();
      stateLoaded = true;
      const saved = e.data.state;
      if (saved && typeof saved === "object") {
        presetsLoaded = true; // 전역 프리셋 수신 완료 → 이후 저장은 customPresets 포함 가능
        // ⚠ 필터를 저장한 적 없는 채널은 content.js 가 filters 없이(전역 프리셋·기본값만) 보낸다.
        //   cloneFilters(undefined) 는 중립값이라, 프리셋 이름만 '화질 향상'이고 켜도 화면이
        //   그대로였다. 저장값이 없으면 초기 프리셋 값을 쓴다.
        const base = DEFAULT_STATE();
        state = {
          ...base,
          ...saved,
          filters: saved.filters ? cloneFilters(saved.filters) : base.filters,
          customPresets: normalizeCustomPresets(saved.customPresets),
        };
        globalDefaultPreset = normalizeGlobalDefaultPreset(saved.globalDefault);
        // 채널의 '원래 선택'(전역 적용 전)을 보관 — 전역 해제 시 이 값으로 복원.
        channelBaseState = snapshotChannelPreset();
        // 전역 기본값 적용 여부: 'channel'(직접 선택 우선) 모드이고 이 채널에서
        // 사용자가 프리셋을 직접 골랐으면(userPickedPreset) 채널값 유지, 그 외엔 전역값.
        const useChannelPick =
          globalDefaultMode === "channel" && state.userPickedPreset === true;
        if (!useChannelPick) applyGlobalDefaultPreset();
        if (state.enabled) applyState();
        else clearFilter();
        syncUI();
      }
      // 저장된 enabled가 false여도 '항상 켜기'면 자동 활성화(opt-out 채널 제외).
      maybeAutoEnableFilter();
    } else if (e.data.type === "globals-changed") {
      presetsLoaded = true; // 전역 프리셋 수신 완료
      const prevEnabled = globalDefaultPreset.enabled;
      const next = e.data.state || {};
      state.customPresets = normalizeCustomPresets(next.customPresets);
      globalDefaultPreset = normalizeGlobalDefaultPreset(next.globalDefault);
      if (!globalDefaultPreset.enabled) {
        if (prevEnabled && currentMediaId) requestState(currentMediaId);
        return;
      }
      if (applyGlobalDefaultPreset()) {
        if (state.enabled) applyState();
        else clearFilter();
        syncUI();
      }
    }
  });

  // ── UI ──────────────────────────────────────────────────────────────────
  let ui = null;
  let panelAnchorTimer = 0;
  let panelAnchorCloseTimer = 0;

  function closeIcon() {
    return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"></path></svg>`;
  }

  // 복제(겹친 두 장) 아이콘.
  function copyIcon() {
    return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/></svg>`;
  }

  function filterIcon() {
    return `
      <svg class="pzp-ui-icon__svg" focusable="false" xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <circle class="cheese-video-filter-active-dot" cx="28" cy="25" r="3.5"/>
        <g class="cheese-icon-state-on">
          <circle cx="15" cy="14" r="6" stroke="currentColor" stroke-width="2.2"/>
          <circle cx="22" cy="20" r="6" stroke="currentColor" stroke-width="2.2"/>
        </g>
        <g class="cheese-icon-state-off">
          <circle cx="13" cy="15" r="6" stroke="currentColor" stroke-width="2.2"/>
          <circle cx="24" cy="15" r="6" stroke="currentColor" stroke-width="2.2"/>
        </g>
        <path d="M9 26h12" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>
      </svg>`;
  }

  function createButtonControl() {
    // 오디오 믹서는 게인 슬라이더가 있어 native 볼륨 컨트롤(.pzp-pc__volume-control)
    // 구조를 쓰지만, 비디오 필터는 슬라이더가 없으므로 스트림 정보 버튼과 같은
    // 단순 설정 버튼(.pzp-pc__setting-button) 구조를 쓴다. 슬라이더 없이
    // volume-control 구조를 쓰면 native CSS가 폭을 0으로 만들어 버튼이 안 보인다.
    // CONTROL_CLASS와 BUTTON_CLASS를 한 요소에 함께 둬 기존 셀렉터들이 그대로
    // 동작하게 한다.
    const btn = document.createElement("button");
    btn.className = `${CONTROL_CLASS} ${BUTTON_CLASS} pzp-pc__setting-button pzp-button pzp-pc-ui-button`;
    btn.type = "button";
    btn.setAttribute("aria-label", "비디오 필터 (Shift+V)");
    btn.setAttribute("aria-expanded", "false");
    btn.innerHTML = `<span class="pzp-button__tooltip pzp-button__tooltip--top">비디오 필터 (Shift+V)</span><span class="pzp-ui-icon">${filterIcon()}</span>`;
    return btn;
  }

  function ensureButton() {
    const controls =
      document.querySelector(".pzp-pc__bottom-buttons-left") ||
      findPlayer()?.querySelector(".pzp-pc__bottom-buttons-left");
    if (!controls) return;
    let wrap = document.querySelector(`.${CONTROL_CLASS}`);
    // 오디오 믹서 버튼 바로 뒤(옆)에 둔다. 믹서가 아직 없으면 native 볼륨 뒤.
    const mixerControl = controls.querySelector(".cheese-audio-mixer-control");
    const anchor =
      mixerControl ||
      Array.from(controls.querySelectorAll(".pzp-pc__volume-control")).find(
        (el) =>
          !el.classList.contains(CONTROL_CLASS) &&
          !el.classList.contains("cheese-audio-mixer-control"),
      );
    // ⚠ 믹서도 볼륨도 없으면 '맨 앞'에 끼우지 말고 다음 tick 으로 미룬다. 예전엔
    // firstChild 앞에 넣었는데, 방송을 한 번에 여러 개 켜면 플레이어 UI 렌더가 밀려
    // 우리가 먼저 들어갔고, 필터 버튼이 스피커 '앞(오른쪽)'에 남았다.
    // 앵커 부재 = 플레이어 UI 미준비 이므로 배치를 확정할 수 없다.
    if (!anchor) {
      if (wrap) syncButton();
      return;
    }
    if (!wrap) wrap = createButtonControl();
    // DOM 변이 보정 때 패널 head를 재생성하는 syncUI 대신 버튼만 가볍게 갱신한다
    // (전원 토글 클릭이 삼켜지는 것 방지).
    if (wrap.previousElementSibling !== anchor) {
      anchor.insertAdjacentElement("afterend", wrap);
    }
    syncButton();
    // 버튼이 실제로 붙은 뒤에 조작 안내를 띄운다(최초 1회).
    maybeShowGestureHint(wrap.querySelector(`.${BUTTON_CLASS}`));
  }

  function removeButton() {
    document.querySelectorAll(`.${CONTROL_CLASS}`).forEach((el) => el.remove());
  }

  function togglePanel() {
    if (ui?.panel && document.body.contains(ui.panel)) {
      closePanel();
    } else {
      openPanel();
    }
  }

  // 필터 버튼 좌클릭: 패널 없이 바로 on/off(우클릭이 패널을 연다).
  // ⚠ 오디오 믹서와 마찬가지로 프리셋을 강제로 바꾸지 않는다. 예전 '초보자용
  //   원클릭'은 켤 때마다 applyPreset("beginner")로 사용자가 고른 프리셋을 지웠다.
  //   이제는 저장된 마지막 프리셋 그대로 켠다(최초 사용 시 기본값이 '화질 향상').
  function handleButtonClick() {
    if (state.enabled) {
      // '항상 켜기'는 말 그대로 항상 켜 두는 설정이므로 좌클릭으로 끄지 않는다.
      // 끄려면 설정에서 옵션을 해제하거나 패널의 전원 토글을 쓴다(채널별 opt-out).
      if (videoFilterAlwaysOn) {
        showPresetOsd(
          "'항상 켜기' 중 — 패널의 전원 버튼으로 끌 수 있습니다",
          3200,
        );
        return;
      }
      // '기본 켜짐'은 좌클릭으로 그냥 꺼진다. 이번 페이지 동안만 기억해 자동
      // 활성화가 곧바로 다시 켜지 않게 하고, 저장하지 않아 다음 방문엔 다시 켜진다.
      if (videoFilterDefaultOn) videoFilterDefaultOffThisPage = true;
      setEnabled(false);
      return;
    }
    // 가속 확인 카드가 떠 있을 때 다시 누르면(Shift+V 포함) 켜지 않고 닫는다.
    if (isAccelConfirmOpen()) {
      closeAccelConfirm();
      return;
    }
    runAfterAccelConfirm(() => {
      setEnabled(true);
      maybeShowHwNotice(); // 버튼·Shift+V 로 켤 때
    });
  }

  function openPanel() {
    closePanel();
    activeTab = "presets";
    customDialog = null;
    customExportOpen = false;
    customImportOpen = false;
    customShareMsg = null;
    quickSaveOpen = false;
    alwaysOnOffAsk = false;
    const button = document.querySelector(`.${BUTTON_CLASS}`);
    const root = getPanelRoot(button) || findPlayer();
    if (!root) {
      setTimeout(() => {
        if (!document.getElementById(PANEL_ID) && getPageKey()) openPanel();
      }, 200);
      return;
    }
    if (getComputedStyle(root).position === "static") {
      root.style.position = "relative";
    }
    root.style.overflow = "visible";
    const panel = document.createElement("div");
    panel.id = PANEL_ID;
    panel.className = "cheese-video-filter-panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "비디오 필터");
    panel.innerHTML = renderPanel();
    root.appendChild(panel);
    ui = { panel, root };
    keepControlsVisible(root, "vfilter");
    bindPanelEvents(panel);
    PlayerButtonMenu.bindRows(panel, "videoFilter", {
      active: () => state.enabled === true && hasEffectiveFilter(),
      close: closePanel,
    });
    positionPanel(panel, root);
    startPanelAnchorMonitor();
    button?.setAttribute("aria-expanded", "true");
    syncUI();
  }

  function closePanel() {
    stopLiveEdit();
    stopPanelAnchorMonitor();
    closeInfoPopover(ui?.panel);
    releaseControlsVisible("vfilter");
    document.getElementById(PANEL_ID)?.remove();
    document
      .querySelector(`.${BUTTON_CLASS}`)
      ?.setAttribute("aria-expanded", "false");
    ui = null;
  }

  // 컨트롤 자동 숨김 방지 — 오디오 믹서와 같은 클래스를 공유하면 충돌하므로
  // 우리 own observer를 둔다.
  const CONTROLS_CLASS = "pzp-pc--controls";
  let controlsObserver = null;
  let controlsRoot = null;
  const controlsHolders = new Set();

  function keepControlsVisible(root, reason = "panel") {
    controlsHolders.add(reason);
    if (controlsRoot !== root || !controlsObserver) {
      if (controlsObserver) controlsObserver.disconnect();
      controlsRoot = root;
      controlsObserver = new MutationObserver(() => {
        if (controlsRoot && !controlsRoot.classList.contains(CONTROLS_CLASS)) {
          controlsRoot.classList.add(CONTROLS_CLASS);
        }
      });
      controlsObserver.observe(root, {
        attributes: true,
        attributeFilter: ["class"],
      });
    }
    if (!root.classList.contains(CONTROLS_CLASS)) {
      root.classList.add(CONTROLS_CLASS);
    }
  }

  function releaseControlsVisible(reason = "panel") {
    controlsHolders.delete(reason);
    if (controlsHolders.size > 0) return;
    if (controlsObserver) {
      controlsObserver.disconnect();
      controlsObserver = null;
    }
    controlsRoot = null;
  }

  function refreshPanelContent() {
    const panel = ui?.panel;
    if (!panel) return;
    panel.innerHTML = renderPanel();
    syncUI();
    repositionOpenPanel();
  }

  function getPanelRoot(anchor) {
    return (
      anchor?.closest(".pzp-pc") ||
      anchor?.closest(".webplayer-internal-core") ||
      anchor?.closest("[class*='player']") ||
      findPlayer()
    );
  }

  function startPanelAnchorMonitor() {
    stopPanelAnchorMonitor();
    panelAnchorTimer = window.setInterval(() => {
      if (!isPanelAnchorAvailable()) {
        schedulePanelAnchorClose();
        return;
      }
      clearPanelAnchorCloseTimer();
      repositionOpenPanel();
    }, PANEL_ANCHOR_CHECK_MS);
  }

  function stopPanelAnchorMonitor() {
    if (!panelAnchorTimer) return;
    window.clearInterval(panelAnchorTimer);
    panelAnchorTimer = 0;
    clearPanelAnchorCloseTimer();
  }

  function schedulePanelAnchorClose() {
    if (panelAnchorCloseTimer) return;
    panelAnchorCloseTimer = window.setTimeout(() => {
      panelAnchorCloseTimer = 0;
      if (isPanelAnchorAvailable()) return;
      closePanel();
    }, PANEL_AUTO_CLOSE_DELAY_MS);
  }

  function clearPanelAnchorCloseTimer() {
    if (!panelAnchorCloseTimer) return;
    window.clearTimeout(panelAnchorCloseTimer);
    panelAnchorCloseTimer = 0;
  }

  function isPanelAnchorAvailable() {
    const panel = document.getElementById(PANEL_ID);
    const button = document.querySelector(`.${BUTTON_CLASS}`);
    // 영상이 DOM에 '붙어 있으면' 유지. 렌더 가시성(opacity/rect)까지 보면 컨트롤
    // 전환·전체화면 토글·버퍼링 등 일시적 비가시 상태에서 오탐으로 패널이 저절로
    // 닫혀버린다(가만둬도 사라지는 문제). 그래서 탈착(navigation)만 판정한다.
    return (
      Boolean(panel) &&
      button instanceof HTMLElement &&
      document.documentElement.contains(button) &&
      isVideoAttached()
    );
  }

  // 영상이 DOM에 붙어 있는지만 본다(가시성 무관). 페이지 이동으로 제거되면 false.
  function isVideoAttached() {
    const v = findVideo();
    return v instanceof HTMLElement && document.documentElement.contains(v);
  }

  function isElementRendered(element) {
    if (!(element instanceof HTMLElement)) return false;
    if (!document.documentElement.contains(element)) return false;
    const rect = element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    let current = element;
    while (current && current !== document.documentElement) {
      const style = getComputedStyle(current);
      if (
        style.display === "none" ||
        style.visibility === "hidden" ||
        Number(style.opacity) === 0
      ) {
        return false;
      }
      current = current.parentElement;
    }
    return true;
  }

  function positionPanel(panel, root) {
    if (!panel || !root) return;
    const rootRect = root.getBoundingClientRect();
    const viewportAvailableHeight =
      window.innerHeight -
      Math.max(PANEL_TOP_GAP_PX, rootRect.top) -
      PANEL_BOTTOM_PX -
      PANEL_TOP_GAP_PX;
    const rootAvailableHeight =
      rootRect.height - PANEL_BOTTOM_PX - PANEL_TOP_GAP_PX;
    const maxHeight = Math.max(
      PANEL_MIN_HEIGHT_PX,
      Math.min(
        PANEL_MAX_HEIGHT_PX,
        viewportAvailableHeight,
        rootAvailableHeight,
      ),
    );
    panel.style.left = `${PANEL_RIGHT_PX}px`;
    panel.style.bottom = `${PANEL_BOTTOM_PX}px`;
    panel.style.maxHeight = `${Math.floor(maxHeight)}px`;
  }

  function repositionOpenPanel() {
    const panel = document.getElementById(PANEL_ID);
    if (!panel) return;
    const root = getPanelRoot(document.querySelector(`.${BUTTON_CLASS}`));
    if (!root) return;
    positionPanel(panel, root);
  }

  function renderHeadInner() {
    const canReset = presetDirty && Boolean(dirtyFromKey);
    return `
      <strong>비디오 필터</strong>
      ${
        canReset
          ? `<button type="button" class="cheese-vf-reset-button" data-action="preset-reset" title="${escapeAttribute(presetDisplayName(dirtyFromKey))} 값으로 되돌리기">↺ 초기화</button>`
          : ""
      }
      ${
        presetDirty
          ? `<button type="button" class="cheese-vf-quicksave-button" data-action="quicksave-open">+ 프리셋 추가</button>`
          : ""
      }
      <label class="cheese-vf-power" data-tooltip="${state.enabled ? "끄기" : "켜기"}" aria-label="${state.enabled ? "끄기" : "켜기"}">
        <input type="checkbox" data-action="power" ${state.enabled ? "checked" : ""}>
        <i aria-hidden="true"></i>
      </label>
      <button type="button" class="cheese-vf-close" data-action="close" aria-label="닫기">${closeIcon()}</button>`;
  }

  function syncHead() {
    const head = ui?.panel?.querySelector(".cheese-vf-head");
    if (!head) return;
    head.innerHTML = renderHeadInner();
  }

  function renderPanel() {
    // 칸에 마우스를 올리면 오른쪽 위에 '복제'(사본을 내 프리셋으로 만들어 바로 고친다).
    const presetButtons = Object.entries(PRESETS)
      .map(
        ([key, p]) =>
          `<div class="cheese-vf-preset-cell">` +
          `<button type="button" class="cheese-vf-preset" data-preset="${key}">${p.label}</button>` +
          `<button type="button" class="cheese-vf-preset-copy" data-action="preset-duplicate" data-preset-key="${key}" ` +
          `aria-label="${escapeAttribute(`${p.label} 복제해서 고치기`)}" data-tooltip="복제해서 고치기">${copyIcon()}</button>` +
          `</div>`,
      )
      .join("");

    return `
      <div class="cheese-vf-head">
        ${renderHeadInner()}
      </div>
      <div class="cheese-vf-tabs" role="tablist">
        <button type="button" class="cheese-vf-tab ${activeTab === "presets" ? "is-active" : ""}" data-tab="presets">프리셋</button>
        <button type="button" class="cheese-vf-tab ${activeTab === "custom" ? "is-active" : ""}" data-tab="custom">커스텀</button>
        <button type="button" class="cheese-vf-tab ${activeTab === "adjust" ? "is-active" : ""}" data-tab="adjust">조정</button>
      </div>
      <div class="cheese-vf-body">
        <section class="cheese-vf-pane ${activeTab === "presets" ? "is-active" : ""}" data-pane="presets">
          <p class="cheese-vf-hint">화면 보정 프리셋을 선택하세요. 칸 오른쪽 위 복제 버튼으로 사본을 만들어 고칠 수 있습니다.</p>
          <div class="cheese-vf-presets">${presetButtons}</div>
        </section>
        <section class="cheese-vf-pane ${activeTab === "custom" ? "is-active" : ""}" data-pane="custom">
          ${renderCustomPresetPane()}
        </section>
        <section class="cheese-vf-pane ${activeTab === "adjust" ? "is-active" : ""}" data-pane="adjust">
          ${renderLiveEditBar()}
          ${PARAM_KEYS.map(renderParamRow).join("")}
          <div class="cheese-vf-auto-row">
            <span class="cheese-vf-auto-label">선명도 자동 조절${INFO_TEXT["auto-sharpen"] ? infoIcon("auto-sharpen") : ""}<em class="cheese-vf-auto-status" data-auto-sharpen-status hidden></em></span>
            <label class="cheese-vf-switch">
              <input type="checkbox" data-action="auto-sharpen-toggle" ${autoSharpenEnabled ? "checked" : ""}>
              <i aria-hidden="true"></i>
            </label>
          </div>
          <button type="button" class="cheese-vf-custom-button cheese-vf-reset-all" data-action="reset-all">모든 값 초기화</button>
        </section>
      </div>
      ${PlayerButtonMenu.allowed() ? `<div class="cheese-button-hide-foot cheese-vf-foot">${PlayerButtonMenu.rowsHtml()}</div>` : ""}
      ${renderQuickSaveModal()}
      ${renderAlwaysOnOffModal()}`;
  }

  function renderParamRow(key) {
    const p = PARAMS[key];
    const value = state.filters[key];
    const info = INFO_TEXT[key] ? infoIcon(key) : "";
    return `
      <div class="cheese-vf-row">
        <label class="cheese-vf-row-label">${p.label}${info}</label>
        <input type="range" min="${p.min}" max="${p.max}" step="${p.step}" value="${value}" data-slider="${key}">
        <output data-output="${key}">${fmtParam(key, value)}</output>
      </div>`;
  }

  // 배율형(1.0 중립)은 ×표기, ±형(0 중립)은 부호표기로 보여준다.
  function fmtParam(key, value) {
    const p = PARAMS[key];
    const n = Number(value);
    if (!Number.isFinite(n)) return "0";
    if (p.neutral === 1) {
      // 배율: 1.00 → "100%"
      return `${Math.round(n * 100)}%`;
    }
    if (p.neutral === 0) {
      const v = Math.round(n);
      return v > 0 ? `+${v}` : String(v);
    }
    return String(Math.round(n * 1000) / 1000);
  }

  // '항상 켜기'가 켜져 있는데 패널 전원을 끄려 할 때 뜨는 확인 모달.
  function renderAlwaysOnOffModal() {
    if (!alwaysOnOffAsk) return "";
    return `
      <div class="cheese-vf-modal-backdrop" data-action="alwayson-cancel">
        <div class="cheese-vf-modal" role="dialog" aria-label="비디오 필터 끄기" data-modal-stop>
          <strong>'항상 켜기'가 켜져 있습니다</strong>
          <p class="cheese-vf-modal-desc">그래도 비디오 필터를 끕니다.<br>이 채널은 앞으로 '항상 켜기' 대상에서 제외되어 자동으로 켜지지 않습니다.<br>다시 켜면 제외가 해제됩니다.</p>
          <div class="cheese-vf-modal-actions">
            <button type="button" class="cheese-vf-custom-button is-primary" data-action="alwayson-confirm">끄기</button>
            <button type="button" class="cheese-vf-custom-button" data-action="alwayson-cancel">취소</button>
          </div>
        </div>
      </div>`;
  }

  // 저장 창(헤드 '+ 프리셋 추가'·커스텀 탭 '프리셋 추가' 공용): 이름 한 칸. 지금 값을 그대로 저장한다.
  // 고친 원본이 내 프리셋이면 그 프리셋에 덮어쓰기도 고를 수 있다.
  function renderQuickSaveModal() {
    if (!quickSaveOpen) return "";
    const target = overwritableCustomPreset();
    return `
      <div class="cheese-vf-modal-backdrop" data-action="quicksave-cancel">
        <div class="cheese-vf-modal" role="dialog" aria-label="프리셋 저장" data-modal-stop>
          <strong>지금 화면을 프리셋으로 저장</strong>
          <input type="text" data-quicksave-name maxlength="${CUSTOM_PRESET_NAME_MAX_LENGTH}" value="${escapeAttribute(suggestedPresetName())}" placeholder="프리셋 이름" autocomplete="off" aria-label="프리셋 이름">
          ${
            target
              ? `<button type="button" class="cheese-vf-custom-button cheese-vf-modal-wide" data-action="quicksave-overwrite">'${escapeHtml(target.name)}'에 덮어쓰기</button>`
              : ""
          }
          <div class="cheese-vf-modal-actions">
            <button type="button" class="cheese-vf-custom-button is-primary" data-action="quicksave-confirm">${target ? "새로 저장" : "저장"}</button>
            <button type="button" class="cheese-vf-custom-button" data-action="quicksave-cancel">취소</button>
          </div>
        </div>
      </div>`;
  }

  function renderCustomPresetPane() {
    const presets = normalizeCustomPresets(state.customPresets);
    const list = presets.length
      ? presets.map(renderCustomPresetItem).join("")
      : `<p class="cheese-vf-empty">저장된 커스텀 프리셋이 없습니다.</p>`;
    const hasPresets = presets.length > 0;
    return `
      <div class="cheese-vf-custom-head">
        <button type="button" class="cheese-vf-custom-button is-primary" data-action="custom-new">프리셋 추가</button>
        <button type="button" class="cheese-vf-custom-button" data-action="custom-export-open" ${hasPresets ? "" : "disabled"} title="${hasPresets ? "선택한 프리셋을 JSON으로 복사" : "내보낼 프리셋이 없습니다"}">내보내기</button>
        <button type="button" class="cheese-vf-custom-button" data-action="custom-import-open" title="공유받은 JSON으로 프리셋 추가">불러오기</button>
      </div>
      ${customExportOpen ? renderCustomExport() : ""}
      ${customImportOpen ? renderCustomImport() : ""}
      ${customDialog ? renderCustomDialog() : ""}
      <div class="cheese-vf-custom-list">${list}</div>`;
  }

  function renderCustomExport() {
    const presets = normalizeCustomPresets(state.customPresets);
    const rows = presets
      .map((preset) => {
        const checked = customExportSelected.has(preset.id) ? "checked" : "";
        return `
          <label class="cheese-vf-share-row">
            <input type="checkbox" data-export-pick="${escapeAttribute(preset.id)}" ${checked}>
            <span class="cheese-vf-share-row-name">${escapeHtml(preset.name)}</span>
          </label>`;
      })
      .join("");
    const count = customExportSelected.size;
    return `
      <div class="cheese-vf-share" role="group" aria-label="프리셋 내보내기">
        <div class="cheese-vf-share-head">
          <strong>내보내기</strong>
          <button type="button" class="cheese-vf-share-selectall" data-action="custom-export-selectall">${count === presets.length ? "선택 해제" : "전체 선택"}</button>
        </div>
        <div class="cheese-vf-share-list">${rows}</div>
        ${customShareMsg ? renderShareMsg() : ""}
        <div class="cheese-vf-share-actions">
          <button type="button" class="cheese-vf-custom-button is-primary" data-action="custom-export-copy" ${count ? "" : "disabled"}>JSON 복사 (${count})</button>
          <button type="button" class="cheese-vf-custom-button" data-action="custom-share-close">닫기</button>
        </div>
      </div>`;
  }

  function renderCustomImport() {
    return `
      <div class="cheese-vf-share" role="group" aria-label="프리셋 불러오기">
        <div class="cheese-vf-share-head">
          <strong>불러오기</strong>
        </div>
        <textarea class="cheese-vf-share-input" data-import-text placeholder="공유받은 프리셋 JSON을 붙여넣으세요.">${escapeHtml(customImportText)}</textarea>
        ${customShareMsg ? renderShareMsg() : ""}
        <div class="cheese-vf-share-actions">
          <button type="button" class="cheese-vf-custom-button is-primary" data-action="custom-import-confirm">불러오기</button>
          <button type="button" class="cheese-vf-custom-button" data-action="custom-share-close">닫기</button>
        </div>
      </div>`;
  }

  function renderShareMsg() {
    if (!customShareMsg) return "";
    const cls = customShareMsg.kind === "error" ? "is-error" : "is-ok";
    return `<p class="cheese-vf-share-msg ${cls}">${escapeHtml(customShareMsg.text)}</p>`;
  }

  function renderCustomDialog() {
    const preset = normalizeCustomPresets(state.customPresets).find(
      (item) => item.id === customDialog.id,
    );
    if (!preset) return "";
    if (customDialog.type === "edit") {
      return `
        <div class="cheese-vf-custom-dialog">
          <strong>프리셋 고치기</strong>
          <input type="text" data-custom-edit-name maxlength="${CUSTOM_PRESET_NAME_MAX_LENGTH}" value="${escapeAttribute(preset.name)}" aria-label="프리셋 이름">
          <div class="cheese-vf-custom-dialog-actions">
            <button type="button" class="cheese-vf-custom-button is-primary" data-action="custom-edit-confirm" data-custom-id="${escapeAttribute(preset.id)}">이름 저장</button>
            <button type="button" class="cheese-vf-custom-button" data-action="custom-edit-live" data-custom-id="${escapeAttribute(preset.id)}" title="이 프리셋을 적용하고, 바꾸는 값을 바로 이 프리셋에 저장합니다">값 고치기</button>
            <button type="button" class="cheese-vf-custom-button" data-action="custom-dialog-cancel">취소</button>
          </div>
        </div>`;
    }
    return `
      <div class="cheese-vf-custom-dialog">
        <strong>프리셋 삭제</strong>
        <p>${escapeHtml(preset.name)} 프리셋을 삭제할까요?</p>
        <div class="cheese-vf-custom-dialog-actions">
          <button type="button" class="cheese-vf-custom-button is-danger" data-action="custom-delete-confirm" data-custom-id="${escapeAttribute(preset.id)}">삭제</button>
          <button type="button" class="cheese-vf-custom-button" data-action="custom-dialog-cancel">취소</button>
        </div>
      </div>`;
  }

  function renderCustomPresetItem(preset) {
    return `
      <div class="cheese-vf-custom-item">
        <div class="cheese-vf-custom-select ${state.preset === preset.id ? "is-active" : ""}">
          <button type="button" class="cheese-vf-custom-apply" data-action="custom-apply" data-custom-id="${escapeAttribute(preset.id)}">
            <strong>${escapeHtml(preset.name)}</strong>
          </button>
          <div class="cheese-vf-custom-actions">
            <button type="button" class="cheese-vf-custom-icon-button" data-action="custom-edit" data-custom-id="${escapeAttribute(preset.id)}" aria-label="수정">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M4 20h4.2L19 9.2 14.8 5 4 15.8V20Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
                <path d="m13.7 6.1 4.2 4.2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
              </svg>
            </button>
            <button type="button" class="cheese-vf-custom-icon-button is-danger" data-action="custom-delete" data-custom-id="${escapeAttribute(preset.id)}" aria-label="삭제">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M5 7h14M10 11v6M14 11v6M8 7l1-3h6l1 3M7 7l1 13h8l1-13" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
            </button>
          </div>
        </div>
      </div>`;
  }

  // 바로 고치는 중 표시(조정 탭 위). 따로 저장할 필요가 없어 '완료'만 둔다.
  function renderLiveEditBar() {
    const preset = liveEditPreset();
    if (!preset) return "";
    return `
      <div class="cheese-vf-draft-bar is-live">
        <div>
          <strong>${escapeHtml(preset.name)}</strong>
          <span>고치는 중 · 바꾼 값은 이 프리셋에 바로 저장됩니다</span>
        </div>
        <button type="button" class="cheese-vf-custom-button is-primary" data-action="live-edit-done">완료</button>
      </div>`;
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => {
      switch (char) {
        case "&":
          return "&amp;";
        case "<":
          return "&lt;";
        case ">":
          return "&gt;";
        case '"':
          return "&quot;";
        case "'":
          return "&#39;";
        default:
          return char;
      }
    });
  }

  function escapeAttribute(value) {
    return escapeHtml(value);
  }

  function bindPanelEvents(panel) {
    if (panel.dataset.eventsBound === "1") return;
    panel.dataset.eventsBound = "1";

    panel.addEventListener(
      "scroll",
      (e) => {
        if (e.target.classList?.contains("cheese-vf-body")) {
          closeInfoPopover(panel);
        }
      },
      { passive: true, capture: true },
    );

    panel.addEventListener(
      "keydown",
      (e) => {
        if (isEditableTarget(e.target)) e.stopPropagation();
        // 이름 칸의 Enter·Esc 는 handlePresetNameKey(창 단계)가 처리한다.
      },
      true,
    );
    panel.addEventListener(
      "keyup",
      (e) => {
        if (isEditableTarget(e.target)) e.stopPropagation();
      },
      true,
    );
    panel.addEventListener(
      "keypress",
      (e) => {
        if (isEditableTarget(e.target)) e.stopPropagation();
      },
      true,
    );

    panel.addEventListener("click", (e) => {
      const tab = e.target.closest(".cheese-vf-tab");
      if (tab) {
        switchTab(panel, tab.dataset.tab);
        return;
      }
      const presetBtn = e.target.closest(".cheese-vf-preset");
      if (presetBtn) {
        applyPreset(presetBtn.dataset.preset, true); // 사용자 직접 선택
        return;
      }
      const actionButton = e.target.closest(
        "[data-action]:not([type='checkbox'])",
      );
      if (actionButton) {
        const action = actionButton.dataset.action;
        if (
          (action === "quicksave-cancel" || action === "alwayson-cancel") &&
          actionButton.classList.contains("cheese-vf-modal-backdrop") &&
          e.target.closest("[data-modal-stop]")
        ) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        if (action === "close") {
          closePanel();
          return;
        }
        if (action === "preset-reset") {
          resetToBasePreset();
          return;
        }
        if (action === "reset-all") {
          resetAllParams();
          return;
        }
        if (action === "quicksave-open") {
          openQuickSaveModal();
          return;
        }
        if (action === "quicksave-confirm") {
          confirmQuickSave(panel);
          return;
        }
        if (action === "quicksave-overwrite") {
          confirmQuickSave(panel, { overwrite: true });
          return;
        }
        if (action === "preset-duplicate") {
          duplicateBuiltInPreset(actionButton.dataset.presetKey);
          return;
        }
        if (action === "live-edit-done") {
          stopLiveEdit();
          refreshPanelContent();
          return;
        }
        if (action === "quicksave-cancel") {
          closeQuickSaveModal();
          return;
        }
        if (action === "alwayson-confirm") {
          alwaysOnOffAsk = false;
          state.userDisabled = true;
          setEnabled(false);
          saveState(); // opt-out 은 확실히 남긴다(믹서와 동일)
          refreshPanelContent();
          return;
        }
        if (action === "alwayson-cancel") {
          alwaysOnOffAsk = false;
          refreshPanelContent();
          return;
        }
        if (handleCustomPresetAction(panel, actionButton)) {
          return;
        }
      }

      const info = e.target.closest(".cheese-vf-info");
      if (info) {
        e.preventDefault();
        e.stopPropagation();
        toggleInfoPopover(panel, info);
      } else if (!e.target.closest(".cheese-vf-info-popover")) {
        closeInfoPopover(panel);
      }
    });

    panel.addEventListener("input", (e) => {
      const t = e.target;
      if (t.dataset.importText != null) {
        customImportText = t.value;
      } else if (
        t.matches?.(
          "[data-custom-edit-name], [data-quicksave-name]",
        )
      ) {
        t.value = t.value.slice(0, CUSTOM_PRESET_NAME_MAX_LENGTH);
      } else if (t.dataset.slider) {
        handleSlider(t.dataset.slider, parseFloat(t.value));
        const out = t.closest(".cheese-vf-row")?.querySelector("[data-output]");
        if (out) out.textContent = fmtParam(t.dataset.slider, t.value);
      }
    });

    panel.addEventListener("change", (e) => {
      const t = e.target;
      if (t.dataset.exportPick) {
        toggleExportPick(t.dataset.exportPick, t.checked);
        return;
      }
      if (t.dataset.action === "power") {
        // '항상 켜기' 중 끄려 하면 먼저 확인받는다(체크박스는 되돌려 둔다).
        if (!t.checked && videoFilterAlwaysOn) {
          t.checked = true;
          alwaysOnOffAsk = true;
          refreshPanelContent();
          return;
        }
        // '기본 켜짐'(항상 켜기 아님)에서는 이번 페이지 동안만 기억하고, 저장되는
        // 채널 제외(userDisabled)는 건드리지 않는다 — 설정의 '항상 켜기 제외 채널'
        // 목록에 쌓이면 나중에 '항상 켜기'로 바꿨을 때 그 채널만 안 켜진다.
        const applyPower = (on) => {
          if (videoFilterDefaultOn && !videoFilterAlwaysOn) {
            videoFilterDefaultOffThisPage = !on;
            setEnabled(on);
            if (on) maybeShowHwNotice();
            return;
          }
          // 사용자가 직접 끄면 이 채널은 '항상 켜기'에서 opt-out(다시 안 켜짐).
          // 다시 켜면 opt-out 해제. setEnabled가 saveState로 함께 저장한다.
          state.userDisabled = !on;
          setEnabled(on);
          if (on) maybeShowHwNotice();
        };
        if (t.checked && needsAccelConfirm()) {
          t.checked = false; // 확인 전까지는 꺼진 채로 둔다
          showAccelConfirm(() => applyPower(true));
          return;
        }
        applyPower(t.checked);
      } else if (t.dataset.action === "auto-sharpen-toggle") {
        setAutoSharpen(t.checked);
      }
    });
  }

  function isEditableTarget(target) {
    return Boolean(
      target?.closest?.(
        ".cheese-video-filter-panel input, .cheese-video-filter-panel textarea, .cheese-video-filter-panel select",
      ),
    );
  }

  function stopEditableShortcutLeak(e) {
    if (!isEditableTarget(e.target)) return;
    e.stopPropagation();
    e.stopImmediatePropagation();
    if (e.type === "keydown") handlePresetNameKey(e);
  }

  // 이름 칸의 Enter(저장)·Esc(닫기). ⚠ 창(window) 단계에서 플레이어 단축키를 막느라 전파를 끊어, 패널에 단
  //   keydown 듣기까지는 닿지 않는다(그래서 예전에는 이름 칸에서 Enter 를 눌러도 저장되지 않았다). 여기서 처리한다.
  //   한글 조합 중의 Enter 는 글자 확정이라 저장하지 않는다.
  function handlePresetNameKey(e) {
    const panel = ui?.panel;
    if (!panel || e.isComposing || e.keyCode === 229) return;
    if (e.target.matches?.("[data-quicksave-name]")) {
      if (e.key === "Enter") {
        e.preventDefault();
        confirmQuickSave(panel);
      } else if (e.key === "Escape") {
        e.preventDefault();
        closeQuickSaveModal();
      }
    } else if (e.target.matches?.("[data-custom-edit-name]")) {
      const id = panel.querySelector('[data-action="custom-edit-confirm"]')?.dataset.customId;
      if (e.key === "Enter" && id) {
        e.preventDefault();
        confirmCustomPresetEdit(panel, id);
      } else if (e.key === "Escape") {
        e.preventDefault();
        closeCustomDialog();
      }
    }
  }


  function handleCustomPresetAction(panel, button) {
    const action = button.dataset.action;
    if (!action?.startsWith("custom-")) return false;
    const id = button.dataset.customId;
    if (action === "custom-new") {
      openQuickSaveModal();
      return true;
    }
    if (action === "custom-export-open") {
      openCustomExport();
      return true;
    }
    if (action === "custom-import-open") {
      openCustomImport();
      return true;
    }
    if (action === "custom-share-close") {
      closeCustomShare();
      return true;
    }
    if (action === "custom-export-selectall") {
      toggleExportSelectAll();
      return true;
    }
    if (action === "custom-export-copy") {
      copyExportJson();
      return true;
    }
    if (action === "custom-import-confirm") {
      confirmCustomImport(panel);
      return true;
    }
    if (action === "custom-apply" && id) {
      applyCustomPresetConfirmed(id);
      return true;
    }
    if (action === "custom-edit" && id) {
      openCustomDialog("edit", id);
      return true;
    }
    if (action === "custom-delete" && id) {
      openCustomDialog("delete", id);
      return true;
    }
    if (action === "custom-edit-confirm" && id) {
      confirmCustomPresetEdit(panel, id);
      return true;
    }
    if (action === "custom-edit-live" && id) {
      confirmCustomPresetEdit(panel, id, { liveEdit: true });
      return true;
    }
    if (action === "custom-delete-confirm" && id) {
      customDialog = null;
      deleteCustomPreset(id);
      return true;
    }
    if (action === "custom-dialog-cancel") {
      closeCustomDialog();
      return true;
    }
    return false;
  }

  // info 팝오버 ───────────────────────────────────────────────────────────────
  function toggleInfoPopover(panel, infoBtn) {
    const key = infoBtn.dataset.info;
    const existing = document.querySelector(".cheese-vf-info-popover");
    if (existing && existing.dataset.for === key) {
      closeInfoPopover(panel);
      return;
    }
    closeInfoPopover(panel);
    const text = INFO_TEXT[key];
    if (!text) return;

    const pop = document.createElement("div");
    pop.className = "cheese-vf-info-popover";
    pop.dataset.for = key;
    pop.textContent = text;
    document.body.appendChild(pop);

    const iconRect = infoBtn.getBoundingClientRect();
    let left = iconRect.left;
    const maxLeft = window.innerWidth - pop.offsetWidth - 12;
    left = Math.max(8, Math.min(left, Math.max(8, maxLeft)));
    pop.style.left = `${left}px`;

    const spaceBelow = window.innerHeight - iconRect.bottom;
    const above = INFO_ABOVE.has(key) || spaceBelow < pop.offsetHeight + 12;
    if (above) {
      pop.style.top = `${iconRect.top - pop.offsetHeight - 6}px`;
      pop.classList.add("is-above");
    } else {
      pop.style.top = `${iconRect.bottom + 6}px`;
    }
    infoBtn.setAttribute("aria-expanded", "true");
  }

  function closeInfoPopover(panel) {
    const pop = document.querySelector(".cheese-vf-info-popover");
    if (pop) {
      panel
        ?.querySelector(`.cheese-vf-info[data-info="${pop.dataset.for}"]`)
        ?.setAttribute("aria-expanded", "false");
      document
        .querySelector(`.cheese-vf-info[data-info="${pop.dataset.for}"]`)
        ?.setAttribute("aria-expanded", "false");
      pop.remove();
    }
  }

  function handleSlider(key, value) {
    if (!PARAMS[key] || !Number.isFinite(value)) return;
    state.filters[key] = clampParam(key, value);
    // 사용자가 선명도를 직접 조절하면 자동 감소분을 초기화해 설정값을 그대로 반영한다
    // (이후에도 느리면 자동 조절이 다시 줄인다).
    if (key === "sharpness") autoSharpenScale = 1;
    enterCustomFromEdit();
    reconcileDirtyAgainstBase();
    applyState();
    syncPresetSelection();
    syncHead();
    saveState();
  }

  function resetAllParams() {
    state.filters = neutralFilters();
    enterCustomFromEdit();
    reconcileDirtyAgainstBase();
    applyState();
    saveState();
    syncUI();
  }

  function switchTab(panel, name) {
    if (!panel || !name) return;
    activeTab = name;
    customDialog = null;
    customExportOpen = false;
    customImportOpen = false;
    customShareMsg = null;
    closeInfoPopover(panel);
    panel
      .querySelectorAll(".cheese-vf-tab")
      .forEach((t) => t.classList.toggle("is-active", t.dataset.tab === name));
    panel
      .querySelectorAll(".cheese-vf-pane")
      .forEach((p) => p.classList.toggle("is-active", p.dataset.pane === name));
    syncUI();
  }

  function syncPresetSelection() {
    const panel = ui?.panel;
    if (!panel) return;
    panel
      .querySelectorAll(".cheese-vf-preset")
      .forEach((b) =>
        b.classList.toggle("is-active", b.dataset.preset === state.preset),
      );
    panel.querySelectorAll(".cheese-vf-custom-select").forEach((el) => {
      const id = el.querySelector("[data-action='custom-apply']")?.dataset
        .customId;
      el.classList.toggle("is-active", Boolean(id) && id === state.preset);
    });
  }

  function filterButtonLabel() {
    const base = "비디오 필터";
    // 꺼짐 상태에는 단축키를 병기해 기능(과 토글 방법)이 있음을 알린다.
    if (!state.enabled) return `${base} (Shift+V)`;
    if (presetDirty) {
      return dirtyFromName
        ? `${base} (수정된 ${dirtyFromName})`
        : `${base} (사용자 설정)`;
    }
    const name = presetDisplayName(state.preset);
    if (name) return `${base} (${name})`;
    return `${base} (사용자 설정)`;
  }

  function syncButtonLabel() {
    const button = document.querySelector(`.${BUTTON_CLASS}`);
    if (!button) return;
    const label = filterButtonLabel();
    // 값이 같으면 쓰지 않는다. ensureButton이 매 프레임(tick) 부르는데, 동일 값을
    // 재대입하면 그 DOM 변경이 documentElement subtree를 보는 모든 MutationObserver
    // (이 확장 + 다른 확장)를 깨워 tick 자가발화 루프 → 재생 버벅임을 만든다.
    if (button.getAttribute("aria-label") !== label) {
      button.setAttribute("aria-label", label);
    }
    // 둘째 줄에 버튼 위 휠(꺼져 있어도 프리셋을 바꾼다), 셋째 줄에 우클릭 패널을 알린다.
    const text = `${label}\n휠: 프리셋 전환\n우클릭: 설정 패널 열기`;
    const tip = button.querySelector(".pzp-button__tooltip");
    if (tip && tip.textContent !== text) tip.textContent = text;
  }

  // 버튼(플레이어 하단)만 가볍게 동기화. ensureButton이 매 tick 호출하므로
  // 패널 head를 재생성하면(syncHead) 사용자의 전원 토글 클릭이 click→change
  // 2단계 사이에 head가 갈아엎히며 삼켜진다 → 끄기가 동작하지 않는다. 그래서
  // tick 경로에서는 이 함수만 부르고, 패널 갱신(syncUI)은 상태 변경 시에만 부른다.
  function syncButton() {
    const button = document.querySelector(`.${BUTTON_CLASS}`);
    if (!button) return;
    const active = String(state.enabled);
    // 동일 값 재대입 금지(멱등) — 매 tick 무조건 쓰면 옵저버가 깨어나 자가발화한다.
    if (button.classList.contains("is-active") !== state.enabled) {
      button.classList.toggle("is-active", state.enabled);
    }
    if (button.getAttribute("aria-pressed") !== active) {
      button.setAttribute("aria-pressed", active);
    }
    syncButtonLabel();
  }

  function syncUI() {
    syncButton();

    const panel = ui?.panel;
    if (!panel) return;

    syncHead();
    syncPresetSelection();

    panel.querySelectorAll("[data-slider]").forEach((input) => {
      const key = input.dataset.slider;
      const v = state.filters[key];
      if (v == null) return;
      input.value = v;
      const out = input
        .closest(".cheese-vf-row")
        ?.querySelector("[data-output]");
      if (out) out.textContent = fmtParam(key, v);
    });

    const autoToggle = panel.querySelector(
      "[data-action='auto-sharpen-toggle']",
    );
    if (autoToggle) autoToggle.checked = autoSharpenEnabled;
    syncAutoSharpenStatus();
  }

  function syncAutoSharpenStatus() {
    const status = ui?.panel?.querySelector("[data-auto-sharpen-status]");
    if (!status) return;
    const protectedNow = autoSharpenEnabled && autoSharpenScale < 1;
    status.hidden = !protectedNow;
    status.textContent = protectedNow
      ? `성능 보호 ${Math.round(autoSharpenScale * 100)}%`
      : "";
  }

  // ── 최초 1회 조작 안내 ───────────────────────────────────────────────────
  // 좌/우클릭 동작이 바뀌었으므로(예전에는 클릭 = 패널) 버튼 옆에 한 번만 알려 준다.
  const GESTURE_HINT_KEY = "cheeseVideoFilterGestureHintSeen";
  const GESTURE_HINT_CLASS = "cheese-gesture-hint";
  let gestureHintShown = false;
  function dismissGestureHint(persist = true) {
    const hint = document.querySelector(
      `.${GESTURE_HINT_CLASS}[data-for="video-filter"]`,
    );
    if (hint) hint.remove();
    if (!persist || gestureHintShown) return;
    gestureHintShown = true;
    try {
      localStorage.setItem(GESTURE_HINT_KEY, "1");
    } catch {}
  }

  function maybeShowGestureHint(btn) {
    if (gestureHintShown || !btn) return;
    try {
      if (localStorage.getItem(GESTURE_HINT_KEY) === "1") {
        gestureHintShown = true;
        return;
      }
    } catch {
      return; // localStorage를 못 쓰면 안내를 반복해 띄우지 않는다.
    }
    if (
      document.querySelector(`.${GESTURE_HINT_CLASS}[data-for="video-filter"]`)
    )
      return;
    // 필터는 버튼 자체가 컨트롤이라 부모(컨트롤 바)가 아닌 버튼 안에 붙인다.
    const host = btn;
    if (getComputedStyle(host).position === "static") {
      host.style.position = "relative";
    }
    const hint = document.createElement("div");
    hint.className = GESTURE_HINT_CLASS;
    hint.dataset.for = "video-filter";
    hint.innerHTML =
      "<b>비디오 필터</b>좌클릭 켜기·끄기 · 우클릭 설정 패널 · 휠 프리셋 전환";
    host.appendChild(hint);
    setTimeout(() => hint.remove(), 6000);
  }

  // ── 버튼 위 휠: 프리셋 빠른 전환 ─────────────────────────────────────────
  function presetCycleList() {
    return [
      ...Object.entries(PRESETS).map(([key, p]) => ({
        key,
        label: p.label,
        custom: false,
      })),
      ...normalizeCustomPresets(state.customPresets).map((p) => ({
        key: p.id,
        label: p.name,
        custom: true,
      })),
    ];
  }

  function cyclePreset(direction) {
    const list = presetCycleList();
    if (!list.length) return;
    const current = String(state.preset || "default");
    const at = list.findIndex((item) => item.key === current);
    const next =
      list[
        (((at < 0 ? 0 : at + direction) % list.length) + list.length) %
          list.length
      ];
    if (!next) return;
    if (!state.enabled) {
      const filters = next.custom
        ? cloneFilters(
            normalizeCustomPresets(state.customPresets).find((p) => p.id === next.key)?.filters,
          )
        : presetSnapshot(PRESETS[next.key]);
      if (needsAccelConfirm(filters)) {
        showAccelConfirm(() => cyclePreset(direction));
        return;
      }
    }
    if (next.custom) applyCustomPreset(next.key);
    else applyPreset(next.key);
    showPresetOsd(next.label);
  }

  // 프리셋 전환·안내 표시. 화면 가운데 OSD 대신 버튼 바로 위 말풍선으로 띄운다.
  const PRESET_TIP_CLASS = "cheese-button-tip";
  let presetTipTimer = 0;
  // ms: 프리셋 이름은 짧게, 설명 문구는 읽을 시간을 준다.
  function showPresetOsd(label, ms = 1200) {
    // ⚠ 필터는 오디오 믹서와 달리 래퍼 없이 버튼 자체가 CONTROL_CLASS다.
    //   parentElement(컨트롤 바)에 붙이면 위치 기준이 어긋나므로 버튼 안에 둔다.
    const host = document.querySelector(`.${BUTTON_CLASS}`);
    if (!host) return;
    if (getComputedStyle(host).position === "static") {
      host.style.position = "relative";
    }
    let tip = host.querySelector(`.${PRESET_TIP_CLASS}`);
    if (!tip) {
      tip = document.createElement("div");
      tip.className = PRESET_TIP_CLASS;
      host.appendChild(tip);
    }
    tip.textContent = label;
    tip.classList.add("is-on");
    keepControlsAlive(true);
    clearTimeout(presetTipTimer);
    presetTipTimer = setTimeout(() => {
      tip.classList.remove("is-on");
      keepControlsAlive(false);
    }, ms);
  }

  // 휠 조작 중 컨트롤 바가 숨겨지면 버튼이 사라져 연속 전환이 끊긴다.
  let controlsKeepAlive = false;
  let controlsKeepAliveObserver = null;
  function keepControlsAlive(on) {
    const player = findPlayer();
    if (!player) return;
    controlsKeepAlive = on;
    if (!on) {
      controlsKeepAliveObserver?.disconnect();
      controlsKeepAliveObserver = null;
      return;
    }
    if (!player.classList.contains(CONTROLS_CLASS)) {
      player.classList.add(CONTROLS_CLASS);
    }
    if (controlsKeepAliveObserver) return;
    controlsKeepAliveObserver = new MutationObserver(() => {
      if (!controlsKeepAlive) return;
      if (!player.classList.contains(CONTROLS_CLASS)) {
        player.classList.add(CONTROLS_CLASS);
      }
    });
    controlsKeepAliveObserver.observe(player, {
      attributes: true,
      attributeFilter: ["class"],
    });
  }

  document.addEventListener(
    "wheel",
    (e) => {
      const btn = e.target.closest?.(`.${BUTTON_CLASS}`);
      if (!btn) return;
      e.preventDefault();
      e.stopPropagation();
      dismissGestureHint();
      cyclePreset(e.deltaY < 0 ? -1 : 1);
    },
    { capture: true, passive: false },
  );

  // 필터 버튼 우클릭 → 패널 열기(좌클릭은 즉시 on/off).
  // capture 단계에서 native 플레이어 컨텍스트 메뉴를 먼저 차단한다.
  document.addEventListener(
    "contextmenu",
    (e) => {
      const btn = e.target.closest?.(`.${BUTTON_CLASS}`);
      if (!btn) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      dismissGestureHint();
      togglePanel();
    },
    true,
  );

  // 버튼 클릭 위임(document 레벨).
  document.addEventListener("click", (e) => {
    const btn = e.target.closest?.(`.${BUTTON_CLASS}`);
    if (btn) {
      e.preventDefault();
      e.stopPropagation();
      dismissGestureHint();
      handleButtonClick();
      return;
    }
    // 합성 클릭(isTrusted=false)은 무시 — 코드가 쏘는 .click()이 전파돼 패널이
    // 저절로 닫히던 문제 방지(사용자 바깥 클릭일 때만 닫는다).
    if (!e.isTrusted) return;
    const panel = ui?.panel;
    if (panel && !e.target.closest?.(`#${PANEL_ID}`)) {
      closePanel();
    }
  });

  window.addEventListener("keydown", stopEditableShortcutLeak, true);
  window.addEventListener("keyup", stopEditableShortcutLeak, true);
  window.addEventListener("keypress", stopEditableShortcutLeak, true);
  window.addEventListener("scroll", () => closeInfoPopover(ui?.panel), true);

  // 채팅/일반 입력창에 타이핑 중인지(단축키가 새지 않게). isEditableTarget 은 필터
  // 패널 내부 입력만 보므로, 단축키 게이트에는 페이지 전체 입력을 보는 이 판정을 쓴다.
  const isTypingAnywhere = (t) =>
    !!t &&
    (t.isContentEditable ||
      t.tagName === "INPUT" ||
      t.tagName === "TEXTAREA" ||
      t.tagName === "SELECT");

  // 비디오 필터 단축키(Shift+V). 필터 버튼이 표시된 상태에서 타이핑 중이 아닐 때만,
  // 버튼 클릭과 동일하게 동작(패널 토글 또는 즉시 활성화 옵션 반영).
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.repeat) return;
      if (e.ctrlKey || e.altKey || e.metaKey || !e.shiftKey) return;
      if (e.code !== "KeyV" && e.key !== "V" && e.key !== "v") return;
      if (featureFlags.videoFilter) return; // 필터 기능 숨김이면 끔
      if (
        isTypingAnywhere(e.target) ||
        isTypingAnywhere(document.activeElement)
      )
        return;
      if (!document.querySelector(".webplayer-internal-video")) return;
      e.preventDefault();
      e.stopPropagation();
      // ⚠ '항상 켜기'면 좌클릭과 같은 on/off 는 의미가 없다(끌 수 없다는 안내만 뜬다).
      //   그 상태에서 단축키는 패널을 연다 — 안 그러면 팝업 플레이어처럼 버튼을 누르기
      //   번거로운 곳에서 설정을 바꿀 방법이 없다(단축키가 안 먹는 것처럼 보임).
      //   마우스 클릭 동작은 기존 그대로 둔다.
      if (videoFilterAlwaysOn) togglePanel();
      else handleButtonClick();
    },
    true,
  );

  // ESC로 열린 비디오 필터 패널 닫기. 패널 내부 모달(빠른 저장/커스텀 편집·내보내기·
  // 불러오기)이 열려 있으면 그 모달만 취소되도록 여기선 건드리지 않는다(모달 취소는
  // 패널 내부 리스너/각 모달 로직이 처리).
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key !== "Escape") return;
      const panelOpen = !!(ui?.panel && document.body.contains(ui.panel));
      if (!panelOpen) return;
      const modalOpen =
        quickSaveOpen ||
        alwaysOnOffAsk ||
        customExportOpen ||
        customImportOpen ||
        !!customDialog;
      if (modalOpen) return; // 모달이 있으면 패널은 유지(모달만 닫힘)
      e.preventDefault();
      e.stopPropagation();
      closePanel();
    },
    true,
  );

  // ── 부트스트랩 ────────────────────────────────────────────────────────────
  function isTickStable(pageKey) {
    if (!pageKey || pageKey !== currentPageKey) return false;

    const button = document.querySelector(`.${CONTROL_CLASS}`);
    const panelOpen = Boolean(ui?.panel?.isConnected);
    if (featureFlags.videoFilter) {
      return (
        !button &&
        !panelOpen &&
        !appliedVideo &&
        !document.querySelector("video.cheese-vf-target")
      );
    }

    if (!button?.isConnected) return false;
    const controls =
      document.querySelector(".pzp-pc__bottom-buttons-left") ||
      findPlayer()?.querySelector(".pzp-pc__bottom-buttons-left");
    if (!controls || button.parentElement !== controls) return false;
    const mixerControl = controls.querySelector(".cheese-audio-mixer-control");
    if (mixerControl) {
      if (button.previousElementSibling !== mixerControl) return false;
    } else {
      const nativeVolume = Array.from(
        controls.querySelectorAll(".pzp-pc__volume-control"),
      ).find(
        (el) =>
          !el.classList.contains(CONTROL_CLASS) &&
          !el.classList.contains("cheese-audio-mixer-control"),
      );
      if (nativeVolume && button.previousElementSibling !== nativeVolume) {
        return false;
      }
    }
    // '항상 켜기'/'기본 켜짐'이 켜졌는데 아직 자동 활성화 전이면 full tick 필요.
    if (
      (videoFilterAlwaysOn || videoFilterDefaultOn) &&
      stateLoaded &&
      !state.enabled &&
      !videoFilterDefaultOffThisPage &&
      !(state.userDisabled && (videoFilterAlwaysOn || !videoFilterDefaultOn))
    ) {
      return false;
    }
    if (!state.enabled) {
      return !appliedVideo && !document.querySelector("video.cheese-vf-target");
    }

    if (!hasEffectiveFilter()) {
      return !appliedVideo && !document.querySelector("video.cheese-vf-target");
    }

    const video = findVideo();
    return Boolean(
      video &&
      video === appliedVideo &&
      video.classList.contains("cheese-vf-target"),
    );
  }

  function tick() {
    // 설정 메시지처럼 옵저버를 거치지 않는 직접 호출도 숨김 탭에서는 처리하지 않는다.
    // 복귀 시 visibilitychange에서 전체 상태를 한 번 보정한다.
    if (document.hidden) return;
    // SPA 경로 전환으로 스크립트가 남아 있어도 클립 에디터에서는 개입하지 않는다.
    if (isClipEditorContext()) return;
    const pageKey = getPageKey();
    if (!pageKey) {
      if (currentPageKey) {
        clearFilter();
        closePanel();
        removeButton();
        currentPageKey = null;
        currentMediaId = null;
        stateLoaded = false;
        resetStateLoadRetry();
      }
      return;
    }
    if (pageKey !== currentPageKey) {
      currentPageKey = pageKey;
      currentMediaId = null;
      pendingUserEdit = false;
      stateLoaded = false;
      resetStateLoadRetry();
      clearFilter();
      state = DEFAULT_STATE();
      // ⚠ state 를 리셋하면 state.customPresets 가 []가 된다. presetsLoaded 를 false 로
      // 되돌리지 않으면, 새 채널의 loaded 가 오기 전에 saveState 가 나갈 때 serializeState
      // 가 빈 customPresets 를 전역 프리셋(videoFilter:presets)에 저장해 통째로 지운다.
      // (채널 3~4번 이동 중 커스텀 프리셋이 사라지던 버그.) 새 loaded/globals-changed 가
      // 오면 다시 true 가 된다.
      presetsLoaded = false;
      // 미디어 전환 → 바로 고치기는 끝낸다.
      clearTimeout(liveSaveTimer);
      liveSaveTimer = 0;
      liveEditId = "";
      clearPresetDirty();
      resolveAndLoadChannel(pageKey);
    } else if (isTickStable(pageKey)) {
      return;
    }
    // 팝업 기능 숨김 플래그 반영. 숨김이면 버튼 제거 + 효과 off(state.enabled는 유지).
    if (featureFlags.videoFilter) {
      closePanel();
      removeButton();
      clearFilter();
    } else {
      ensureButton();
      ensureAppliedFilter();
      // video가 늦게 떠도 '항상 켜기'를 시도(채널 로드 후 한 번 + 매 tick 보강).
      maybeAutoEnableFilter();
    }
  }

  async function resolveAndLoadChannel(pageKey) {
    const channelId = await resolveChannelId(pageKey);
    if (currentPageKey !== pageKey) return;
    if (!channelId) {
      // 채널 ID를 확인하지 못했으면 불러올 저장값이 없다. stateLoaded 를 열어주지 않으면
      // maybeAutoEnableFilter 가 영구히 막혀 '항상 켜기'가 동작하지 않는다(오디오 믹서의
      // 동일 분기와 맞춘다). 저장은 saveState 의 !currentMediaId 가드가 막으므로, 기본
      // 프리셋이 채널값처럼 storage 에 기록될 위험은 없다.
      resetStateLoadRetry();
      stateLoaded = true;
      maybeAutoEnableFilter();
      return;
    }
    currentMediaId = channelId;
    // 채널 id 확보 전 대기 중이던 사용자 변경이 있으면 먼저 저장하되, 로드는 '항상' 한다.
    // (예전엔 pendingUserEdit 이면 저장만 하고 requestState 를 건너뛰어, 새 채널의 저장값·
    //  커스텀 프리셋·전역 기본값을 못 불러와 패널 커스텀 목록이 비고 전역값이 원본으로
    //  나타났다.) 저장과 로드는 별개다.
    if (pendingUserEdit) {
      pendingUserEdit = false;
      saveState();
    }
    requestState(channelId);
  }

  // 라이브 채팅과 플레이어 UI는 문서 전체에 DOM 변이를 계속 만든다. 프레임마다 tick을
  // 실행하면 필터가 안정된 뒤에도 querySelector와 버튼 보정이 반복되므로, 변이가 몰려도
  // 250ms에 한 번만 실행한다. 숨김 탭에서는 옵저버 자체를 끊고 복귀 시 전체 보정한다.
  const TICK_THROTTLE_MS = 250;
  const CHAT_STREAM_SELECTOR =
    "[role='log'], [class*='live_chatting_list_container'], [class*='vod_chatting_list_container']";
  let tickTimer = 0;
  let tickIdleHandle = 0;
  let observer = null;

  function isChatStreamOnlyMutation(mutation) {
    const target =
      mutation.target instanceof Element
        ? mutation.target
        : mutation.target?.parentElement;
    if (target?.closest?.(CHAT_STREAM_SELECTOR)) return true;
    const chatAside = target?.closest?.(
      "aside#aside-chatting, aside#vod-aside",
    );
    if (chatAside) {
      const row = target.closest("[class*='_item_']");
      if (row?.querySelector("[class*='_chatting_message_']")) return true;
    }
    const changedNodes = [...mutation.addedNodes, ...mutation.removedNodes];
    return (
      changedNodes.length > 0 &&
      changedNodes.every((node) => {
        const element =
          node instanceof Element ? node : node?.parentElement || null;
        return Boolean(
          element?.closest?.(CHAT_STREAM_SELECTOR) ||
          (chatAside &&
            (element?.matches?.("[class*='_chatting_message_']") ||
              element?.querySelector?.("[class*='_chatting_message_']"))),
        );
      })
    );
  }

  function scheduleTick(mutations) {
    // 플레이어 재렌더 자체의 DOM 변이는 별도로 감지되므로, 필터가 켜져 있어도 채팅
    // 행 변화만으로 플레이어와 canvas를 다시 탐색하지 않는다.
    if (mutations?.length && mutations.every(isChatStreamOnlyMutation)) {
      return;
    }
    if (document.hidden || tickTimer || tickIdleHandle) return;
    tickTimer = window.setTimeout(() => {
      tickTimer = 0;
      if (document.hidden) return;
      const run = () => {
        tickIdleHandle = 0;
        if (!document.hidden) tick();
      };
      if (typeof window.requestIdleCallback === "function") {
        tickIdleHandle = window.requestIdleCallback(run, { timeout: 500 });
      } else {
        run();
      }
    }, TICK_THROTTLE_MS);
  }

  function startObserver() {
    if (observer || document.hidden) return;
    observer = new MutationObserver(scheduleTick);
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
  }

  function stopObserver() {
    observer?.disconnect();
    observer = null;
    if (tickTimer) {
      clearTimeout(tickTimer);
      tickTimer = 0;
    }
    if (tickIdleHandle) {
      window.cancelIdleCallback?.(tickIdleHandle);
      tickIdleHandle = 0;
    }
  }

  function handleVisibilityChange() {
    if (document.hidden) {
      stopObserver();
      stopFrameMonitor();
      return;
    }
    startObserver();
    tick();
    if (
      state.enabled &&
      autoSharpenEnabled &&
      state.filters.sharpness >= SHARPEN_HEAVY_THRESHOLD
    ) {
      startFrameMonitor();
    }
  }

  document.addEventListener("visibilitychange", handleVisibilityChange);
  window.addEventListener("pageshow", handleVisibilityChange);
  window.addEventListener(
    "pagehide",
    () => {
      stopObserver();
      stopFrameMonitor();
    },
  );

  startObserver();
  if (!document.hidden) tick();
})();

// 치즈 플래터 - 오디오 믹서 (MAIN world content script)
// 치지직 라이브 <video>에 Web Audio 그래프를 연결해 컴프레서/노멀라이저/EQ를
// 적용한다. content script(격리 월드)에서는 페이지 <video>의
// MediaElementSource를 만들 수 없으므로 manifest에서 "world": "MAIN"으로 주입된다.
// 설정 저장은 MAIN world에서 chrome.storage 접근이 불가하므로 window.postMessage로
// 일반 content script(src/content.js)에 위임한다.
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

  // 팝업을 만든 부모 프레임은 저장값을 이미 알고 있으므로 URL로 넓은 화면 설정을
  // 넘긴다. ISOLATED world의 설정 브리지가 준비되기 전에도 이 값으로 바로 시작한다.
  const pageParams = new URLSearchParams(location.search);
  const popupWideParam = pageParams.get("cheesePopupWide");
  const popupWideParamKnown =
    pageParams.get("cheesePopup") === "1" &&
    (popupWideParam === "1" || popupWideParam === "0");

  // masterGate.js(ISOLATED, document_start)가 chrome.storage 를 읽고 루트에
  // data-cheese-platter-master-ready 를 세울 때까지 기다린다.
  // ⚠ 예전에는 10ms × 100회 = 1초 고정 폴링이었는데, 이 대기가 setTimeout 기반이라
  // (1) MV3 서비스워커 콜드 스타트가 느리거나 다른 확장이 많아 storage 응답이 늦고,
  // (2) 팝업 iframe 처럼 비활성/백그라운드 프레임이라 타이머가 1초 이상으로 clamp 되면
  // 1초를 넘겨 타임아웃됐다. 그 경우 아직 속성이 없어 '켜짐'으로 통과는 하지만,
  // 게이트가 실제로 꺼져 있었다면 뒤늦게 붙는 disabled 속성을 놓쳤다.
  // 그래서 MutationObserver 로 속성이 붙는 즉시 깨어나게 하고, 타임아웃도 10초로 늘린다.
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
  if (window.__cheeseAudioMixerLoaded) return;
  window.__cheeseAudioMixerLoaded = true;

  if (!(await masterEnabled())) return;

  // 플레이어 버튼 우클릭 '이 버튼 숨기기'(playerButtonMenu.js — document_start 에 먼저 싣는다).
  const PlayerButtonMenu = globalThis.CheesePlayerButtonMenu;

  // 팝업 기능 표시/숨김 플래그(content.js가 chrome.storage에서 읽어 postMessage로 전달).
  const featureFlags = {
    audioMixer: false,
    streamStats: false,
    liveSync: false,
    liveRewind: false,
    vodSeekButtons: false,
    vodGlobalArrowSeek: false,
    tabMute: false,
    screenshotButton: false, // 스크린샷 버튼 숨김(true=숨김, 기본 표시)
    speedButton: false, // 재생 속도 버튼 숨김(true=숨김, 기본 표시)
    abLoopButton: false, // 구간 반복 버튼 숨김(true=숨김)
    qualityButton: false, // 화질 바로 바꾸기 버튼 숨김(true=숨김, 기본 표시)
    radioModeButton: false, // 라디오 모드 버튼 표시(true=표시, 기본 숨김 — 위 값들과 뜻이 반대)
    networkLagNotice: false, // 네트워크 느림 안내 숨김(true=숨김, 기본 표시)
    syncControlsFree: false, // 따라잡는 동안 재생바를 계속 띄우지 않음(true=평소처럼 숨김, 기본 계속 표시)
  };
  // '항상 켜기'(전역) + 첫 사용자 제스처 감지. 제스처 전엔 자동 활성화하지 않는다
  // (AudioContext 자동재생 정책 + 타 확장과의 source 선점 경쟁 회피).
  let mixerAlwaysOn = false;
  // '기본 켜짐'(전역). 들어올 때 켜 두되, 좌클릭으로 자유롭게 끌 수 있고 끄더라도
  // 그 채널을 제외 목록에 남기지 않는다 — '항상 켜기'와 다른 점이 이 두 가지다.
  let mixerDefaultOn = false;
  // '기본 켜짐'에서 이번 페이지 동안 사용자가 직접 끈 적이 있는지. 저장하지 않는다 —
  // 다음 방문에는 다시 켜진 채로 시작하는 게 '기본값'이라는 말에 맞다.
  // (저장되는 state.userDisabled 는 '항상 켜기'의 채널 제외용이라 성격이 다르다.)
  let mixerDefaultOffThisPage = false;
  let wideScreenAuto = popupWideParamKnown && popupWideParam === "1";
  // 위 값이 content.js 의 저장값 로드를 거친 것인지(로드 전 false = '아직 모름').
  let wideScreenSettingsLoaded = popupWideParamKnown;
  let liveSeekBarOn = false; // 라이브 되감기 바(seekable 표시+드래그 seek) 표시(전역, 기본 OFF)
  // 이번 방송이 치지직 재생 정책상 되감기 제한 대상인지(방송별, 기본 false=제한 없음).
  // ⚠ 설정이 아니라 런타임 값이다. 저장하지 않고, 방송이 바뀌면 다시 내려온다.
  //   과거로 가는 우리 기능만 접는다 — 따라잡기·앞으로 이동은 그대로 둔다.
  let liveRewindRestricted = false;
  // 라이브 멈춤 자동 복구(전역, 기본 OFF). 원인이 확정되지 않아 켠 사용자에게만 동작한다.
  let liveStallRecoveryOn = false;
  let volumePctOn = true; // 볼륨 조절 시 % 표시(전역, 기본 ON)
  let wheelVolumeOn = false; // 영상 위 마우스 휠로 볼륨 조절(전역, 기본 OFF)
  let wheelVolumeRightClick = false; // 우클릭(오른쪽 버튼)을 누른 채 휠일 때만 조절(기본 OFF)
  let wheelVolumeScope = "video"; // 휠 범위: video | button | both (기본 video)
  // 믹서 버튼 위 휠이 무엇을 바꿀지: preset(프리셋 전환) | gain(게인 조절).
  // 기본 preset — 기존 동작 그대로.
  let mixerWheelAction = "preset";
  let wheelVolumeStep = 0.05; // 휠 한 틱당 볼륨 변화량(0.01~0.10, 기본 0.05=5%)
  let actionOverlayOn = true; // 조작(음량·게인 슬라이더/휠 볼륨/시크) 화면 피드백(전역, 기본 ON)
  // OSD(조작 오버레이) 종류별 표시 on/off + 위치(중심 기준 %). 볼륨은 전체 화면 기준,
  // 되감기는 왼쪽 절반 기준(x 0~100 → 실제 0~50%), 앞으로는 오른쪽 절반 기준(x 0~100 →
  // 실제 50~100%). y 는 셋 다 전체 화면 기준 0~100%. 기본값은 기존 위치(볼륨 중앙 등).
  const actionOverlayPos = {
    volume: { on: true, x: 50, y: 50 },
    rewind: { on: true, x: 30, y: 50 }, // 왼쪽 절반의 30% → 실제 left 15%
    forward: { on: true, x: 70, y: 50 }, // 오른쪽 절반의 70% → 실제 left 85%
  };
  let gainPctOn = true; // 게인 조절 시 % 표시(전역, 기본 ON)
  let screenshotPreviewOn = false; // 스크린샷 저장 전 미리보기(전역, 기본 OFF)
  let screenshotActionMode = "save"; // 스크린샷 버튼 동작: "save"=파일 저장(기본) | "copy"=클립보드 복사
  let screenshotNameFormat = ""; // 스크린샷 파일 이름 형식(비면 screenshotName.js 기본 형식)
  let maxQualityAuto = false; // 시청 시 최대 화질 자동 고정(전역, 기본 OFF)
  let maxQualityRespectManual = true; // 수동 화질 변경 시 존중(전역, 기본 ON)
  // 화질 상한(px height). 멀티뷰 프레임처럼 작은 칸에서 고화질이 낭비일 때 쓴다.
  // 0 이면 상한 없음. 상한이 있으면 '이하 중 가장 높은' 트랙을 고른다.
  let maxQualityCap = 0;
  let multiviewQualityPolicy = "none";
  let multiviewQualityReconcileToken = -1;
  let multiviewInitialQuality = "none";
  let multiviewInitialQualityApplied = false;
  let multiviewInitialGlobalPending = false;
  let multiviewQualityManualOverride = false;
  let multiviewQualityRoleToken = 0;
  // 플레이어 하단 버튼 좌/우 배치(전역). 버튼별 "left"|"right". 기본은 현재 배치(우측).
  // 오디오 믹서/비디오 필터는 볼륨 컨트롤로 감싸진 특수 배치라 이동 대상에서 제외한다.
  // 하단 버튼 배치: side=각 버튼 소속 그룹, order=그룹 내 순서. content.js 가 정규화해
  // { side, order, slot } 형태로 브로드캐스트한다. 되감기/앞으로는 각각 독립 이동.
  // 배열 순서 = 기본(초기화) 순서(content.js PLAYER_BUTTON_KEYS 참고).
  // ⚠ content.js PLAYER_BUTTON_KEYS 와 같은 목록이어야 한다. 여기 없는 key 는 설정이 보낸
  //   좌우·순서·자리를 모두 버린다. 화질 바꾸기(quality)가 빠져 있어 위치를 바꿔도 처음 넣은
  //   자리(클립 버튼 앞)에 고정됐다.
  const PLAYER_BTN_KEYS = [
    "rewind",
    "speed",
    "sync",
    "forward",
    "tabMute",
    "screenshot",
    "commentTs",
    "chatRecap",
    "chatGraph",
    "roleChat",
    "abLoop",
    "quality",
    "radio",
    "streamStats",
  ];
  // 기본값은 content.js PLAYER_BUTTON_SIDE_DEFAULT 와 같게 둔다(설정을 받기 전 첫 그리기).
  const playerButtonSide = {
    side: {
      streamStats: "right",
      tabMute: "right",
      screenshot: "right",
      rewind: "left",
      forward: "left",
      sync: "left",
      speed: "left",
      commentTs: "right",
      chatRecap: "right",
      roleChat: "right",
      chatGraph: "right",
      abLoop: "right",
      quality: "right",
      radio: "right",
    },
    order: {
      left: ["rewind", "speed", "sync", "forward"],
      right: [
        "tabMute",
        "screenshot",
        "commentTs",
        "chatRecap",
        "chatGraph",
        "roleChat",
        "abLoop",
        "quality",
        "radio",
        "streamStats",
      ],
    },
    // 각 우리 버튼이 붙는 네이티브 앵커(그 뒤에 배치). "START"=그룹 맨 앞. 기본은
    // 우측 샵 버튼 뒤(=클립 버튼 앞), 화질 바꾸기·라디오 모드·스트림 정보는 설정 앞(PIP 뒤).
    slot: {
      streamStats: { grp: "right", after: "pzp-pip-button" },
      tabMute: { grp: "right", after: "custom__shop-button" },
      screenshot: { grp: "right", after: "custom__shop-button" },
      rewind: { grp: "left", after: "pzp-playback-switch" },
      forward: { grp: "left", after: "pzp-playback-switch" },
      sync: { grp: "left", after: "pzp-playback-switch" },
      speed: { grp: "left", after: "pzp-playback-switch" },
      commentTs: { grp: "right", after: "custom__shop-button" },
      chatRecap: { grp: "right", after: "custom__shop-button" },
      roleChat: { grp: "right", after: "custom__shop-button" },
      chatGraph: { grp: "right", after: "custom__shop-button" },
      quality: { grp: "right", after: "pzp-pip-button" },
      radio: { grp: "right", after: "pzp-pip-button" },
    },
  };
  // 그룹별 네이티브 앵커 클래스(DOM 순서). arrangePlayerButtons 가 이 순서로 앵커를
  // 처리하고, 저장 slot 의 앵커가 현재 DOM 에 없으면 다음 존재하는 앵커로 폴백한다.
  // 오디오 믹서는 앵커 제외(믹서·필터 사이 배치 금지) — 필터만 앵커.
  const PLAYER_BTN_ANCHOR_ORDER = {
    left: [
      "pzp-playback-switch",
      "pzp-pc__volume-control",
      "cheese-video-filter-control",
      "live_time",
    ],
    right: [
      "custom__shop-button",
      "custom__clip-button",
      "pzp-pip-button",
      "pzp-setting-button",
      "pzp-viewmode-button",
      "pzp-pc__fullscreen-button",
    ],
  };
  let forceFullTick = false; // 다음 tick에서 fast-path를 건너뛰고 full로 돌린다(플래그 변경 등)
  let userGestureSeen = false;
  // content.js 로부터 플래그를 한 번이라도 받았는지. 받기 전까지 재요청한다.
  let featureFlagsReceived = false;

  // 같은 창 안의 MAIN↔ISOLATED 브리지용 targetOrigin.
  // ⚠ location.origin 을 쓰면 안 된다. 다른 확장이 프레임 document 를 교체하거나
  // about:blank 를 경유하는 순간 origin 이 "null" 문자열이 되어, 브라우저가 메시지를
  // 에러 없이 조용히 폐기한다(팝업 프레임에서 버튼·기능·단축키가 통째로 죽던 원인).
  // 같은 창(window→window)이고 수신부가 모두 e.source !== window 로 검증하므로
  // "*" 로 보내도 외부에 노출되지 않는다.
  const BRIDGE_ORIGIN = "*";

  // 플래그를 받을 때까지 재요청. content.js 의 리스너 등록보다 우리가 빨랐던 경우를
  // 복구한다(첫 요청은 즉시, 이후 200ms 간격으로 최대 약 10초).
  function requestFeatureFlagsUntilReceived() {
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
  }
  window.addEventListener("message", (e) => {
    if (e.source !== window || e.data?.source !== "cheese-feature-flags")
      return;
    featureFlagsReceived = true; // 재요청 루프 정지(아래 requestFeatureFlagsUntilReceived)
    const f = e.data.flags || {};
    featureFlags.audioMixer = f.audioMixer === true;
    featureFlags.streamStats = f.streamStats === true;
    featureFlags.liveSync = f.liveSync === true;
    featureFlags.liveRewind = f.liveRewind === true;
    // 이번 방송이 치지직 재생 정책상 되감기 제한 대상인지. 사용자 설정이 아니라
    // 방송별 값이라 featureFlags 와 따로 둔다(설정값을 덮어쓰지 않는다).
    // ⚠ 이 값은 flags 안이 아니라 메시지 최상위로 온다. f(=e.data.flags)에서
    //   읽으면 항상 undefined 라 제한이 걸리지 않는다.
    const previousLiveRewindRestricted = liveRewindRestricted;
    liveRewindRestricted = e.data.liveRewindRestricted === true;
    // 제한이 켜지거나 풀리면 이미 만들어 둔 버튼·바를 즉시 다시 맞춘다.
    if (previousLiveRewindRestricted !== liveRewindRestricted) {
      forceFullTick = true;
    }
    featureFlags.vodSeekButtons = f.vodSeekButtons === true;
    featureFlags.vodGlobalArrowSeek = f.vodGlobalArrowSeek === true;
    featureFlags.tabMute = f.tabMute === true;
    featureFlags.screenshotButton = f.screenshotButton === true;
    featureFlags.speedButton = f.speedButton === true;
    featureFlags.abLoopButton = f.abLoopButton === true;
    featureFlags.qualityButton = f.qualityButton === true;
    featureFlags.radioModeButton = f.radioModeButton === true;
    featureFlags.networkLagNotice = f.networkLagNotice === true;
    featureFlags.syncControlsFree = f.syncControlsFree === true;
    // 따라잡는 중에 끄면 바로 놓는다(켜면 다음 따라잡기부터 계속 띄운다).
    if (featureFlags.syncControlsFree && typeof releaseControlsVisible === "function") releaseControlsVisible("sync");
    ensureNetLagWatch();
    // 채팅 입력창 안내 문구 숨김 > 지연 시간 표시. 부모 옵션이 꺼져 있으면 쓰지 않는다.
    latencyPlaceholderOn =
      f.chatHideInputPlaceholder === true && f.chatInputLatencyPlaceholder === true;
    // └ 버퍼도 함께 표시(기본 켬). 값이 없을 때(예전 저장값)도 켬으로 본다.
    latencyPlaceholderBuffer = f.chatInputLatencyBuffer !== false;
    applyLatencyPlaceholder();
    // 오디오 믹서 '항상 켜기'(전역). 켜져 있으면 첫 사용자 제스처 이후 자동 활성화.
    const mixerAlwaysOnPrev = mixerAlwaysOn;
    mixerAlwaysOn = e.data.mixerAlwaysOn === true;
    // ⚠ 확장 업데이트로 스크립트가 '이미 재생 중인 페이지'에 다시 주입되면, video 의
    // playing 이벤트는 이미 지나가 다시 오지 않는다. 그래서 bindVideoAutoEnable 의
    // 리스너만으로는 자동 활성화가 걸리지 않아 '항상 켜기'인데도 믹서가 풀린 채 남았다.
    // 플래그를 받은 시점(= 값이 처음 도착하거나 켜진 순간)에 현재 재생 상태로 즉시
    // 한 번 시도한다.
    // '기본 켜짐'도 같은 자동 활성화 경로를 탄다(끄는 방식만 다르다).
    const mixerDefaultOnPrev = mixerDefaultOn;
    mixerDefaultOn = e.data.mixerDefaultOn === true;
    if (
      (mixerAlwaysOn && !mixerAlwaysOnPrev) ||
      (mixerDefaultOn && !mixerDefaultOnPrev)
    ) {
      if (typeof bindVideoAutoEnable === "function") bindVideoAutoEnable();
      if (typeof maybeAutoEnableMixer === "function") maybeAutoEnableMixer();
    }
    // 넓은 화면 자동 적용(전역). 팝업은 부모가 URL로 넘긴 확정값을 먼저 사용한다.
    // 설정 로드 전 브리지 응답(settingsLoaded=false)이 그 값을 기본값으로 덮지 않게 하고,
    // 실제 저장값을 읽은 응답부터는 열린 팝업에서도 변경 사항을 반영한다.
    const incomingWideSettingsLoaded = e.data.settingsLoaded === true;
    if (incomingWideSettingsLoaded || !popupWideParamKnown) {
      const previousWideScreenAuto = wideScreenAuto;
      const previousWideScreenSettingsLoaded = wideScreenSettingsLoaded;
      wideScreenAuto = e.data.wideScreenAuto === true;
      wideScreenSettingsLoaded = incomingWideSettingsLoaded;
      if (
        wideScreenAuto &&
        wideScreenSettingsLoaded &&
        (!previousWideScreenAuto || !previousWideScreenSettingsLoaded) &&
        currentPageKey
      ) {
        resetWideScreenAttempt();
      }
    }
    if (typeof maybeAutoWideScreen === "function") maybeAutoWideScreen();
    // 볼륨/게인 % 표시(전역, 미설정=기본 ON). 끄면 조절 시 % 툴팁을 띄우지 않는다.
    volumePctOn = e.data.volumePct !== false;
    // 볼륨 아이콘 말풍선에 붙인 % 도 설정에 맞춘다(끄면 바로 뗀다).
    document
      .querySelectorAll(`.pzp-pc__volume-control:not(.${CONTROL_CLASS})`)
      .forEach((wrap) => syncVolumeButtonTip(wrap));
    actionOverlayOn = e.data.actionOverlay !== false; // 기본 ON
    // OSD 종류별 표시/위치(있으면 반영). 값은 content.js 가 정규화해 넘긴다.
    if (
      e.data.actionOverlayPos &&
      typeof e.data.actionOverlayPos === "object"
    ) {
      for (const k of ["volume", "rewind", "forward"]) {
        const p = e.data.actionOverlayPos[k];
        if (p && typeof p === "object") {
          if (typeof p.on === "boolean") actionOverlayPos[k].on = p.on;
          if (Number.isFinite(p.x))
            actionOverlayPos[k].x = Math.min(100, Math.max(0, p.x));
          if (Number.isFinite(p.y))
            actionOverlayPos[k].y = Math.min(100, Math.max(0, p.y));
        }
      }
    }
    wheelVolumeOn = e.data.wheelVolume === true; // 기본 OFF
    wheelVolumeRightClick = e.data.wheelVolumeRightClick === true; // 기본 OFF
    // 휠이 먹히는 범위. 알 수 없는 값이면 기존 동작(영상 위)으로 둔다.
    wheelVolumeScope = ["video", "button", "both"].includes(
      e.data.wheelVolumeScope,
    )
      ? e.data.wheelVolumeScope
      : "video";
    mixerWheelAction = e.data.mixerWheelAction === "gain" ? "gain" : "preset";
    syncMixerButtonLabel();
    // 휠 볼륨 조절 간격(% 1~10 → 0.01~0.10). 범위 밖/미설정이면 5%.
    {
      const s = Number(e.data.wheelVolumeStep);
      wheelVolumeStep = Number.isFinite(s)
        ? Math.min(10, Math.max(1, Math.round(s))) / 100
        : 0.05;
    }
    gainPctOn = e.data.gainPct !== false;
    // 스크린샷 저장 전 미리보기(전역, 기본 OFF). 켜면 모달로 저장/취소 확인.
    screenshotPreviewOn = e.data.screenshotPreview === true;
    screenshotActionMode = e.data.screenshotAction === "copy" ? "copy" : "save";
    screenshotNameFormat = typeof e.data.screenshotNameFormat === "string" ? e.data.screenshotNameFormat : "";
    // 최대 화질 자동 고정(전역, 기본 OFF) + 수동 변경 존중(기본 ON). 켜지면 즉시 시도.
    const maxQualityAutoPrev = maxQualityAuto;
    maxQualityAuto = e.data.maxQualityAuto === true;
    maxQualityRespectManual = e.data.maxQualityRespectManual !== false;
    const nextMultiviewQualityPolicy = ["highest", "cap-480", "cap-720", "native"].includes(
      e.data.multiviewQualityPolicy,
    ) ? e.data.multiviewQualityPolicy : "none";
    const nextMultiviewInitialQuality = ["highest", "cap-480", "cap-720"].includes(
      e.data.multiviewInitialQuality,
    ) ? e.data.multiviewInitialQuality : "none";
    const nextReconcileToken = Number.isSafeInteger(e.data.multiviewQualityReconcileToken) &&
        e.data.multiviewQualityReconcileToken >= 0
      ? e.data.multiviewQualityReconcileToken : 0;
    const nextRoleToken = Number.isSafeInteger(e.data.multiviewQualityRoleToken) &&
        e.data.multiviewQualityRoleToken >= 0
      ? e.data.multiviewQualityRoleToken : 0;
    // 메인 변경으로 역할이 바뀌었다. 새 역할의 시작 화질을 한 번 다시 건다(같은 목표라도
    // 다시 건다). 단 이 칸에서 사용자가 직접 고른 화질이 있으면 그 선택을 지킨다.
    const multiviewRoleChanged = nextRoleToken > multiviewQualityRoleToken &&
      nextMultiviewInitialQuality !== "none";
    multiviewQualityRoleToken = Math.max(multiviewQualityRoleToken, nextRoleToken);
    const multiviewPolicyChanged = nextMultiviewQualityPolicy !== multiviewQualityPolicy;
    const multiviewInitialQualityChanged = nextMultiviewInitialQuality !== multiviewInitialQuality;
    const preserveInitialQualityUserChoice = multiviewInitialQuality !== "none" &&
      multiviewInitialQualityApplied && maxQualityUserTouchedPage === currentPageKey;
    const nextMaxQualityCap = Number(e.data.maxQualityCap) || 0;
    const preserveMultiviewQualityChoice = multiviewQualityManualOverride &&
      (["highest", "cap-480", "cap-720"].includes(nextMultiviewQualityPolicy) ||
        nextMaxQualityCap > 0 ||
        (maxQualityAuto && maxQualityRespectManual));
    const multiviewLifecycleChanged = ["highest", "cap-480", "cap-720"].includes(nextMultiviewQualityPolicy) &&
      nextReconcileToken !== multiviewQualityReconcileToken;
    multiviewQualityPolicy = nextMultiviewQualityPolicy;
    multiviewInitialQuality = nextMultiviewInitialQuality;
    if (multiviewInitialQualityChanged || multiviewRoleChanged) {
      multiviewInitialQualityApplied = multiviewInitialQuality === "none";
      multiviewInitialGlobalPending = false;
    }
    multiviewQualityReconcileToken = nextReconcileToken;
    const maxQualityCapPrev = maxQualityCap;
    maxQualityCap = nextMaxQualityCap;
    const globalQualityPolicyChanged = maxQualityAuto !== maxQualityAutoPrev ||
      maxQualityCap !== maxQualityCapPrev;
    if (multiviewInitialQuality !== "none" && multiviewInitialQualityApplied &&
        globalQualityPolicyChanged) {
      multiviewInitialGlobalPending = maxQualityAuto || maxQualityCap > 0;
    }
    if (!maxQualityAuto && !(maxQualityCap > 0))
      multiviewInitialGlobalPending = false;
    // 상한이 바뀌면(멀티뷰 메인 전환) 이전 상한으로 고정해 둔 기록을 지운다.
    // ⚠ 안 지우면 '수동 변경 존중' 이 우리가 건 480p 를 사용자 선택으로 오해해
    //   이후 화질 조정을 막는다.
    if (maxQualityCap !== maxQualityCapPrev || multiviewPolicyChanged ||
        multiviewInitialQualityChanged || multiviewLifecycleChanged || multiviewRoleChanged) {
      maxQualitySetHeight = 0;
      maxQualityRespectedPage = preserveMultiviewQualityChoice ? currentPageKey : null;
      maxQualityUserTouchedPage = preserveInitialQualityUserChoice ||
        preserveMultiviewQualityChoice ? currentPageKey : null;
      maxQualityMenuClickAt = 0;
    }
    if (
      (maxQualityAuto || maxQualityCap > 0 ||
        (multiviewInitialQuality !== "none" && !multiviewInitialQualityApplied) ||
        multiviewInitialGlobalPending) &&
      typeof applyMaxQuality === "function"
    ) {
      // 옵션을 방금 켠 경우 현재 video 에 이벤트를 바인딩해 두면, 다음 재생/전환에서
      // 곧바로 최고화질이 걸린다. 이미 재생 중이면 applyMaxQuality 가 즉시 처리.
      if (typeof bindMaxQualityEvents === "function") bindMaxQualityEvents();
      applyMaxQuality();
    }
    // 전역 기본값 재방문 동작(global | channel, 기본 global).
    const prevGlobalDefaultMode = globalDefaultMode;
    const prevGlobalGainDefaultMode = globalGainDefaultMode;
    globalDefaultMode =
      e.data.mixerGlobalDefaultMode === "channel" ? "channel" : "global";
    globalGainDefaultMode =
      e.data.mixerGlobalGainDefaultMode === "channel" ? "channel" : "global";
    // ⚠ 채널 저장값 응답이 이 메시지보다 먼저 오면, 그때는 기본값(global)으로 전역값을
    //   덮어 버린다. '직접 조절 우선'인데 채널에서 맞춘 게인 대신 전역 게인이 나오던
    //   원인이다. 이미 불러온 채널에서 정책이 바뀌었으면 저장값부터 다시 불러와
    //   새 정책으로 적용한다(설정 화면에서 바꿨을 때도 같다).
    if (
      stateLoaded &&
      currentMediaId &&
      shouldApplyConfiguredGlobals() &&
      ((prevGlobalDefaultMode !== globalDefaultMode && globalDefaultPreset.enabled) ||
        (prevGlobalGainDefaultMode !== globalGainDefaultMode && globalGainDefault.enabled))
    ) {
      flushPendingStateSave();
      beginStateLoad(currentMediaId);
    }
    // 게인 슬라이더 범위와 조절 간격(전역). 값이 바뀌면 현재 게인을 새 범위로
    // 클램프하고 플레이어/패널 슬라이더를 다시 그려 즉시 반영한다.
    applyLoadedGainRange(e.data);
    // 라이브 되감기 바 표시(전역, 미설정=기본 ON). 끄면 바 제거.
    liveSeekBarOn = e.data.liveSeekBar === true;
    const stallPrev = liveStallRecoveryOn;
    liveStallRecoveryOn = e.data.liveStallRecovery === true;
    if (liveStallRecoveryOn !== stallPrev) {
      if (typeof applyLiveStallRecovery === "function") applyLiveStallRecovery();
    }
    // 되감기 바 하단 여백(px). CSS 변수로 넘겨 위치만 바꾼다(치지직 DOM 은 안 건드림).
    const bottom = Math.round(Number(e.data.liveSeekBarBottom));
    if (Number.isFinite(bottom)) {
      document.documentElement.style.setProperty(
        "--cheese-live-seek-bar-bottom",
        `${bottom}px`,
      );
      // 전체 화면의 올림값은 설정한 거리에 따라 달라진다.
      if (typeof syncSeekBarRaise === "function") syncSeekBarRaise();
    }
    if (typeof applyLiveSeekBar === "function") applyLiveSeekBar();
    vodSpeedWheelStep = e.data.vodSpeedWheelStep === "fine" ? "fine" : "preset";
    vodSpeedPanel = e.data.vodSpeedPanel !== false;
    if (typeof syncSpeedButton === "function") syncSpeedButton();
    vodSpeedRemember = e.data.vodSpeedRemember === true;
    vodSpeedRate = typeof normalizeVodSpeedRate === "function" ? normalizeVodSpeedRate(e.data.vodSpeedRate) : null;
    // 따라잡기 민감도 프리셋(낮음/보통/높음/커스텀). content.js가 chrome.storage에서
    // 읽어 전달. custom이면 syncCustom={enable,target}을 함께 받는다.
    if (typeof applySyncPreset === "function")
      applySyncPreset(e.data.syncPreset, e.data.syncCustom);
    // 따라잡기 배속(1.2/1.5/2/3). 쿨다운 on/off + 커스텀 {base,max}(초).
    if (typeof applySyncTuning === "function")
      applySyncTuning(
        e.data.syncRate,
        e.data.syncCooldownEnabled,
        e.data.syncCooldownCustom,
        e.data.syncMode,
        e.data.syncAdaptive,
      );
    // 지연이 커도 배속으로(끔·버튼만·버튼과 자동) + 즉시 이동 기준(초).
    applySyncLongRate(e.data.syncLongRate, e.data.syncJumpLatency);
    syncMenuFold = normalizeSyncMenuFold(e.data.syncMenuFold);
    // EQ 대역 배치(전역). 바뀌면 값 보관함을 갈아 끼우고 패널을 다시 그린다.
    if (typeof e.data.eqBandMode === "string") {
      if (applyEqBandMode(e.data.eqBandMode)) {
        if (document.getElementById(PANEL_ID)) renderPanel();
        saveState();
      }
    }
    // 되감기 간격(3~60초). 바뀌면 이미 떠 있는 버튼 라벨/아이콘 갱신.
    const ns = Number(e.data.seekStepS);
    if (Number.isFinite(ns) && ns >= 3 && ns <= 60) {
      const changed = ns !== seekStepS;
      seekStepS = Math.round(ns);
      if (changed && typeof refreshSeekButtonLabels === "function")
        refreshSeekButtonLabels();
    }
    // 다시보기 되감기 간격(1~120초). 바뀌면 이미 떠 있는 다시보기 버튼 라벨/아이콘 갱신.
    const nv = Number(e.data.vodSeekStepS);
    if (Number.isFinite(nv) && nv >= 1 && nv <= 120) {
      const changed = Math.round(nv) !== vodSeekStepS;
      vodSeekStepS = Math.round(nv);
      if (changed && typeof refreshSeekButtonLabels === "function")
        refreshSeekButtonLabels();
    }
    // 하단 버튼 좌/우 배치 + 그룹 내 순서(전역). { side, order } 를 받아 반영하고, 값이
    // 바뀌면 버튼을 재배치한다.
    const pbs = e.data.playerButtonSide;
    if (pbs && typeof pbs === "object" && pbs.side && pbs.order) {
      const prev = JSON.stringify(playerButtonSide);
      for (const k of PLAYER_BTN_KEYS) {
        if (pbs.side[k] === "left" || pbs.side[k] === "right") {
          playerButtonSide.side[k] = pbs.side[k];
        }
      }
      for (const grp of ["left", "right"]) {
        if (Array.isArray(pbs.order[grp])) {
          playerButtonSide.order[grp] = pbs.order[grp].filter((k) =>
            PLAYER_BTN_KEYS.includes(k),
          );
        }
      }
      // 네이티브 앵커 슬롯 반영. grp 는 side 와 일치, after 는 그 그룹 허용 앵커거나 START.
      if (pbs.slot && typeof pbs.slot === "object") {
        for (const k of PLAYER_BTN_KEYS) {
          const sv = pbs.slot[k];
          if (!sv || typeof sv !== "object") continue;
          const grp = playerButtonSide.side[k] === "left" ? "left" : "right";
          let after = typeof sv.after === "string" ? sv.after : "START";
          if (
            after !== "START" &&
            !PLAYER_BTN_ANCHOR_ORDER[grp].includes(after)
          )
            after = "START";
          playerButtonSide.slot[k] = { grp, after };
        }
      }
      if (
        JSON.stringify(playerButtonSide) !== prev &&
        typeof relocatePlayerButtons === "function"
      ) {
        relocatePlayerButtons();
      }
    }
    // 플래그가 바뀌었으니 다음 tick은 fast-path를 건너뛰고 반드시 full로 돌려
    // 버튼 숨김/표시를 즉시 반영한다(안 그러면 컨트롤 재렌더가 있을 때까지 지연됨).
    forceFullTick = true;
    if (typeof tick === "function") tick();
    if (typeof maybeAutoEnableMixer === "function") maybeAutoEnableMixer();
  });
  // 로드 직후 현재 플래그를 요청한다(content.js의 초기 송신을 놓쳤을 수 있으므로).
  // ⚠ content.js(ISOLATED)와 이 파일(MAIN)은 둘 다 document_idle 이지만 서로 다른
  // content_scripts 항목이라 주입 순서가 보장되지 않는다. 요청이 content.js 의 리스너
  // 등록보다 먼저 날아가면 그 요청은 아무도 받지 못하고 사라져, 플래그가 초기값(전부
  // false=숨김 아님이지만 팝업 버튼 설정은 미반영)에 머문 채 버튼이 아예 안 생겼다.
  // 그래서 플래그를 실제로 받을 때까지 짧은 간격으로 재요청한다.
  requestFeatureFlagsUntilReceived();

  // content.js(격리 월드)가 background로부터 받은 탭 음소거 상태를 돌려준다.
  window.addEventListener("message", (e) => {
    if (e.source !== window || e.data?.source !== "cheese-tab-mute-content")
      return;
    tabMutedState = e.data.muted === true;
    if (typeof syncTabMuteButton === "function") syncTabMuteButton();
  });
  // 탭 음소거 토글/조회 요청을 content.js로 보낸다.
  function requestTabMuteToggle() {
    window.postMessage(
      { source: "cheese-tab-mute", type: "toggle" },
      BRIDGE_ORIGIN,
    );
  }
  function requestTabMuteQuery() {
    window.postMessage(
      { source: "cheese-tab-mute", type: "query" },
      BRIDGE_ORIGIN,
    );
  }

  const PANEL_ID = "cheese-audio-mixer-panel";
  const BUTTON_CLASS = "cheese-audio-mixer-button";
  const CONTROL_CLASS = "cheese-audio-mixer-control";
  const STATS_PANEL_ID = "cheese-stream-stats-panel";
  const STATS_BUTTON_CLASS = "cheese-stream-stats-button";
  // 0.5초마다 다시 잰다(치지직 재생 통계와 같은 간격). 라이브 버퍼는 조각이 약 1초마다 들어와
  // 1.2→2.3초 톱니 모양으로 움직인다(실측). 1초 간격이면 늘 톱니의 같은 자리만 재서 한 값에 멈춰 보였다.
  const STATS_REFRESH_MS = 500;
  // 탭 음소거 버튼(브라우저 탭 전체 음소거 토글, background 경유).
  const TAB_MUTE_BUTTON_CLASS = "cheese-tab-mute-button";
  let tabMutedState = false; // content.js 응답으로 동기화되는 현재 탭 음소거 상태
  // 스크린샷 버튼(현재 재생 프레임을 PNG로 저장). 표준 canvas.drawImage 기법.
  const SCREENSHOT_BUTTON_CLASS = "cheese-screenshot-button";
  // 다시보기 재생 속도 버튼(설정 메뉴를 거치지 않고 바로 전환).
  // ⚠ 단계는 치지직 네이티브 설정과 같게 둔다(0.25~2, 0.25 간격). 우리가 임의로
  //   더 넓히면 네이티브 메뉴에 없는 값이 걸려 두 UI 표시가 어긋난다.
  const SPEED_BUTTON_CLASS = "cheese-speed-button";
  const SPEED_CONTROL_CLASS = "cheese-speed-control";
  const AB_LOOP_BUTTON_CLASS = "cheese-ab-loop-button";
  const AB_LOOP_CONTROL_CLASS = "cheese-ab-loop-control";
  const QUALITY_BUTTON_CLASS = "cheese-quality-button";
  const RADIO_BUTTON_CLASS = "cheese-radio-mode-button";
  const QUALITY_MENU_ID = "cheese-quality-menu";
  // ⚠ 아래 둘은 content.js(ISOLATED)가 만드는 버튼이다. 우리가 만들지는 않지만
  //   arrangePlayerButtons 는 클래스로 찾아 옮기므로 배치 대상에 포함할 수 있다.
  const COMMENT_TS_BUTTON_CLASS = "cheese-search-comment-timestamp-button";
  const CHAT_RECAP_BUTTON_CLASS = "cheese-chat-recap-button";
  const SPEED_STEPS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
  const SPEED_DEFAULT = 1;
  const SPEED_FINE_STEP = 0.05;
  const SPEED_REAPPLY_WINDOW_MS = 3000;
  // 치지직 배속 단축키(Shift + > <)를 누른 뒤 이 시간 안의 속도 변화는 사용자가 고른 속도로 본다.
  const SPEED_NATIVE_KEY_WINDOW_MS = 400;
  const SPEED_MIN = SPEED_STEPS[0];
  const SPEED_MAX = SPEED_STEPS[SPEED_STEPS.length - 1];
  let vodSpeedWheelStep = "preset"; // 휠 단위: preset(치지직 단계, 기본) | fine(0.05)
  let vodSpeedPanel = true; // 호버 패널(기본 켬). 끄면 툴팁만 보인다.
  let speedControlHovered = false;
  let vodSpeedRemember = false; // 고른 속도를 다음 다시보기에도 적용(기본 끔)
  let vodSpeedRate = null; // 기억한 속도(없으면 null)
  let vodSpeedAppliedVideo = null;
  let vodSpeedAppliedPath = "";
  // 음량 슬라이더 조절 시 현재 % 값을 보여주는 툴팁.
  const VOLUME_TOOLTIP_CLASS = "cheese-volume-tooltip";
  const VOLUME_TOOLTIP_HIDE_MS = 700; // 조작 멈춘 뒤 이 시간 후 숨김
  // 라이브 되감기/앞으로(seekable 윈도우 내) 관련
  const REWIND_BUTTON_CLASS = "cheese-live-rewind-button";
  const FORWARD_BUTTON_CLASS = "cheese-live-forward-button";
  const VOD_SEEK_BUTTON_CLASS = "cheese-vod-seek-button";
  const SEEK_BAR_CLASS = "cheese-live-seek-bar"; // 되감기 가능 영역 표시 + 드래그 seek 바
  // 바가 떠 있음을 <html> 속성으로 표시(툴팁 층 올림). 플레이어 클래스는 치지직이 className 을
  // 통째로 다시 써서 지워진다.
  const SEEK_BAR_ROOT_ATTR = "data-cheese-live-seek-bar";
  let seekStepS = 10; // 한 번에 ±N초(settings에서 3~60 조절). content.js가 전달.
  // 다시보기 되감기·앞으로 간격(초, 1~120). 치지직 기본 방향키 이동은 5초다. content.js 가 전달.
  const VOD_NATIVE_SEEK_STEP_S = 5;
  let vodSeekStepS = VOD_NATIVE_SEEK_STEP_S;
  const SEEK_EDGE_PAD_S = 2; // 라이브 엣지에 이만큼 못 미치게(엣지 직전까지만 앞으로)

  // 라이브 싱크 따라잡기 관련
  const SYNC_BUTTON_CLASS = "cheese-live-sync-button";
  const SYNC_MENU_ID = "cheese-live-sync-menu";
  const SYNC_CHECK_MS = 1000; // 버튼 활성/비활성 갱신 주기
  const SYNC_CATCH_UP_CHECK_MS = 250;
  const SYNC_USER_RATE_EPS = 0.05; // 1배속에서 이만큼 넘게 벗어나면 사용자가 고른 배속(치지직 자체 따라잡기 1.03 은 제외)
  let SYNC_RATE = 1.5; // 따라잡기 배속(설정으로 변경 가능: 1.2/1.5/2/3)
  // 따라잡기 방식: "rate"=배속으로 서서히(기본) | "jump"=라이브 엣지로 즉시 점프.
  // 따라잡기 방식은 배속과 라이브 엣지 즉시 이동을 지원한다.
  let SYNC_MODE = "rate";
  // 따라잡는 동안 우리가 의도한 배속(0 = 따라잡기 아님).
  let syncIntendedRate = 0;
  const SYNC_MAX_DURATION_MS = 30000; // 안전: 최대 따라잡기 시간
  // '지연이 커도 배속으로'는 남은 지연을 그 배속으로 따라잡는 데 드는 시간에 이만큼 여유를 더한다.
  // ⚠ 30초 상한 그대로면 30초를 되감고 1.5배속일 때 절반(15초)만 따라잡고 멈춘다.
  const SYNC_LONG_RATE_TIME_MARGIN = 1.5;
  // 즉시 이동 기준 이상일 때도 배속으로 따라잡는 범위: "off" | "manual"(버튼·Shift+F) | "all"(자동 포함).
  let syncLongRate = "off";
  // 우클릭 메뉴 묶음을 펼쳐 둘지 { custom?: boolean, long?: boolean }. 없으면 플레이어 크기로 정한다.
  let syncMenuFold = {};
  const SYNC_NO_PROGRESS_MS = 4000; // 이 시간 동안 지연이 의미있게 안 줄면(스톨) 중단
  const SYNC_PROGRESS_EPS_S = 0.3; // '진전'으로 인정할 최소 지연 감소(초)
  // 이 지연(초) 이상이면 배속 대신 라이브로 즉시 점프(설정으로 6~60초, 시작 지연이 크면 늦춤)
  const SYNC_JUMP_LATENCY_DEFAULT_S = 12;
  const SYNC_JUMP_LATENCY_MIN_S = 6;
  const SYNC_JUMP_LATENCY_MAX_S = 60;
  const SYNC_JUMP_ADJUST_STEP_S = 1; // 우클릭 메뉴에서 즉시 이동 기준을 바꾸는 단위
  let syncJumpCfgS = SYNC_JUMP_LATENCY_DEFAULT_S;
  const SYNC_CUSTOM_TARGET_MAX_S = 20; // 커스텀 목표 지연 상한(설정 화면·우클릭 메뉴 공통)
  const SYNC_CUSTOM_ENABLE_MAX_S = 30;
  const SYNC_ADJUST_STEP_S = 0.5; // 우클릭 메뉴에서 시작·목표 지연을 바꾸는 단위
  // 따라잡기 민감도 프리셋(settings에서 선택). enable=발동/버튼활성 임계, target=목표 지연.
  // 값이 작을수록 라이브에 더 바짝 붙는다(자주 발동). 큰 값은 느슨하게(끊김 적게).
  const SYNC_PRESETS = {
    low: { enable: 5, target: 3 }, // 낮음: 느슨하게(끊김 최소)
    normal: { enable: 3, target: 2 }, // 보통(기본)
    high: { enable: 2, target: 1.5 }, // 높음: 라이브에 바짝
  };
  let syncPresetKey = "normal";
  // 현재 적용 중인 임계값. enable=수동/자동 발동 임계, target=따라잡기 목표 지연.
  let syncCfg = { ...SYNC_PRESETS.normal };
  // 자동 따라잡기 재발동 쿨다운(진동 방지). 지수 백오프로 늘었다 안정 시 리셋.
  // base/max 는 설정으로 변경 가능(let). 쿨다운을 끄면(syncCooldownOn=false) 백오프 없이
  // 항상 최소 간격(SYNC_COOLDOWN_OFF_MS)으로만 막아 지연이 밀리면 바로바로 따라잡는다.
  let SYNC_AUTO_COOLDOWN_BASE_MS = 15000; // 기본 쿨다운
  let SYNC_AUTO_COOLDOWN_MAX_MS = 120000; // 백오프 상한(2분)
  const SYNC_BACKOFF_RESET_MS = 120000; // 이 시간 동안 안정(임계 아래)이면 백오프 리셋
  const SYNC_COOLDOWN_OFF_MS = 3000; // 쿨다운 OFF 시 최소 간격(과도한 연속 발동만 방지)
  let syncCooldownOn = true; // 쿨다운 사용 여부(기본 ON)
  let syncAutoCooldownMs = SYNC_AUTO_COOLDOWN_BASE_MS; // 현재 쿨다운(백오프로 변동)
  let syncLastUnstableAt = 0; // 마지막으로 임계 이상이었던 시각(백오프 리셋 판단)
  const SYNC_USER_SEEK_PAUSE_MS = 60000; // 사용자가 과거로 seek하면 이 시간만큼 자동 따라잡기 중단
  // 되감기 버튼으로 10초 이내(±여유)만 되감았을 땐 60초나 멈출 필요 없이 짧게만
  // 멈췄다 다시 따라잡는다(잠깐 놓친 부분 확인용). 작은 되감기에 한해 적용.
  const SYNC_SHORT_REWIND_MAX_S = 10; // 이 이하의 되감기는 '짧은 되감기'로 간주
  const SYNC_SHORT_REWIND_PAUSE_MS = 10000; // 짧은 되감기 시 자동 따라잡기 중단 시간
  const SYNC_BACK_SEEK_MIN_S = 2; // 이 이상 지연이 늘어난 seek만 '과거 보기'로 간주(앞으로/라이브 복귀는 제외)
  const SYNC_FRESH_ENTRY_WINDOW_MS = 20000; // 라이브 최초 진입 후 이 시간 안에서만 1회 강제 따라잡기 시도
  const SYNC_AUTO_STORE_KEY = "cheeseAudioMixer.autoSync"; // 전역 저장 키
  // 따라잡기 직후 버퍼링이 나면 이 방송에서만 시작·목표 지연을 늦춘다(적응형).
  // 목표를 네트워크·송출이 버틸 수 있는 버퍼보다 바짝 잡으면 '따라잡기 → 버퍼링 → 지연
  // 증가 → 다시 따라잡기' 가 되풀이됐다. 방송(페이지)이 바뀌거나 민감도를 바꾸면 되돌린다.
  const SYNC_ADAPT_STEP_S = 0.5;
  const SYNC_ADAPT_MAX_S = 2;
  const SYNC_ADAPT_WATCH_MS = 10000; // 목표 도달 뒤 이 시간 안의 버퍼링만 따라잡기 탓으로 본다
  const SYNC_MIN_BUFFER_AHEAD_S = 0.5; // 앞쪽 버퍼가 이보다 적으면 목표 전이라도 멈춘다
  // 배속 중 멈춤(waiting)이 났을 때 앞쪽 버퍼가 이만큼 남아 있었으면 '버퍼 부족' 이 아니라 '배속을
  // 디코딩이 못 따라감' 으로 본다(실측: Windows 1080p60 1.5배속에서 버퍼 4초가 남았는데 멈추고, 플레이어가
  // 뒤로 옮겨 지연이 되돌아갔다). 그때는 기준을 늦추지 않고 이 방송은 '버퍼 안 건너뛰기' 로 따라잡는다.
  const SYNC_STARVED_AHEAD_S = 1;
  // 늦춘 기준을 되돌리는 간격: 이 시간 동안 버퍼가 바닥나지 않으면 0.5초씩 원래 기준으로(예전엔 방송을 바꿀 때까지 유지).
  const SYNC_ADAPT_DECAY_MS = 5 * 60 * 1000;
  // 사용자가 위치를 옮기려고 조작한 뒤 이 시간 안의 seek 만 '사용자 되감기'로 본다.
  const SYNC_SEEK_GESTURE_WINDOW_MS = 2500;
  const SYNC_PRE_SEEK_FRESH_MS = 1500; // 이보다 오래된 지연 기록은 '옮기기 전' 값으로 쓰지 않는다
  const SYNC_ONLIVE_RECENT_MS = 2500; // 라이브 지점 표시를 이만큼 안에 봤으면 '라이브에 있다가' 옮긴 것
  // 화질·설정 메뉴를 누른 뒤 이 시간 안의 버퍼링은 따라잡기 탓으로 보지 않는다(화질을 바꾸면 스트림을 다시 받는다).
  const SYNC_MENU_QUIET_MS = 8000;
  const SYNC_SKIP_KEEP_S = 1; // 건너뛴 뒤에도 남겨 둘 앞쪽 버퍼(초)
  const SYNC_SKIP_MIN_S = 0.3; // 이보다 적게 건너뛸 수 있으면 건너뛰지 않는다
  const PANEL_RIGHT_PX = 16;
  const PANEL_BOTTOM_PX = 64;
  const PANEL_TOP_GAP_PX = 12;
  const PANEL_MAX_HEIGHT_PX = 520;
  const PANEL_MIN_HEIGHT_PX = 160;
  const PANEL_ANCHOR_CHECK_MS = 250;
  const PANEL_AUTO_CLOSE_DELAY_MS = 4000;
  const CUSTOM_PRESET_NAME_MAX_LENGTH = 7;
  // 10밴드 EQ 의 주파수 배치. 두 가지 중 하나를 전역 설정으로 고른다.
  // - chzzk(기본): 예전부터 쓰던 배치. 이미 저장된 값·프리셋이 이 기준이라 기본이다.
  // - iso: 일반적인 10밴드 EQ(ISO 1옥타브 간격). 31.5Hz 까지 내려가고 간격이 고르다.
  // ⚠ 두 배치는 밴드 수만 같고 의미가 다르다. 같은 인덱스의 dB 값을 그대로 옮기면
  //   전혀 다른 소리가 나므로, 모드별로 값을 따로 보관한다(state.eqByMode).
  const EQ_BAND_SETS = {
    chzzk: [60, 170, 310, 600, 1000, 3000, 6000, 12000, 14000, 16000],
    iso: [31.5, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000],
  };
  const EQ_BAND_MODES = Object.keys(EQ_BAND_SETS);
  const EQ_BAND_MODE_LABELS = {
    chzzk: "치즈 플래터 기본",
    iso: "표준 10밴드 (ISO)",
  };
  let eqBandMode = "chzzk"; // content.js 가 전역 설정에서 전달한다.
  function normalizeEqBandMode(value) {
    return EQ_BAND_MODES.includes(value) ? value : "chzzk";
  }
  // 지금 모드의 주파수 목록. EQ_BANDS 를 쓰던 자리를 모두 이걸로 바꾼다.
  function currentEqBands() {
    return EQ_BAND_SETS[eqBandMode] || EQ_BAND_SETS.chzzk;
  }
  // 고급 슬라이더(저음/선명도/고음)가 함께 움직이는 EQ 밴드 그룹과 밴드별 가중치.
  // 단일 밴드만 움직이던 방식보다 자연스러운 쉘프 형태가 된다.
  // ⚠ 인덱스 기준이라 대역 배치가 바뀌면 가리키는 주파수도 바뀐다. ISO 배치에
  //   chzzk 용 인덱스를 그대로 쓰면 '선명도'가 250~1k(목소리 존재감 대역을 벗어남),
  //   '고음'이 2k 부터가 되어 의미가 어긋난다. 모드별로 따로 둔다.
  const EQ_GROUPS_BY_MODE = {
    // 60/170/310 · 600/1k/3k · 6k/12k/14k/16k
    chzzk: {
      bass: { bands: [0, 1, 2], weights: [1, 0.8, 0.5] },
      clarity: { bands: [3, 4, 5], weights: [0.6, 1, 0.7] },
      treble: { bands: [6, 7, 8, 9], weights: [0.5, 0.8, 1, 1] },
    },
    // 31.5/63/125 · 500/1k/2k · 4k/8k/16k. 250Hz 는 저음과 중음 사이라 어느 쪽에도
    // 넣지 않는다(올리면 먹먹해지는 대역이라 함께 움직이지 않는 편이 낫다).
    iso: {
      bass: { bands: [0, 1, 2], weights: [0.7, 1, 0.8] },
      clarity: { bands: [4, 5, 6], weights: [0.6, 1, 0.7] },
      treble: { bands: [7, 8, 9], weights: [0.7, 1, 0.9] },
    },
  };
  function currentEqGroups() {
    return EQ_GROUPS_BY_MODE[eqBandMode] || EQ_GROUPS_BY_MODE.chzzk;
  }
  // 주파수 표기(1000 → 1k, 31.5 → 31.5Hz).
  function fmtHz(freq) {
    return freq >= 1000 ? `${freq / 1000}kHz` : `${freq}Hz`;
  }
  // 정보 팝오버 문구. 대역에 따라 달라지는 것만 여기서 만들고 나머지는 그대로.
  function infoText(key) {
    if (key === "group-eq") {
      const bands = currentEqBands();
      return `이퀄라이저(EQ). 소리를 주파수 대역(저음~고음)으로 나눠 각 대역을 키우거나 줄여 음색을 조절합니다. 10개 밴드는 왼쪽이 저음(${fmtHz(bands[0])}), 오른쪽이 고음(${fmtHz(bands[bands.length - 1])})입니다. 지금 배치는 '${EQ_BAND_MODE_LABELS[eqBandMode]}'입니다.`;
    }
    return INFO_TEXT[key] || "";
  }
  // 그룹의 대표 밴드 인덱스 = 가중치가 가장 큰(1.0) 밴드. 표시값으로 쓴다.
  function eqGroupLeadBand(groupKey) {
    const g = currentEqGroups()[groupKey];
    if (!g) return 0;
    let best = 0;
    g.weights.forEach((w, i) => {
      if (w > g.weights[best]) best = i;
    });
    return g.bands[best];
  }

  // 고급 슬라이더·전문가 모드 각 항목의 역할/조절 효과 설명(info 아이콘 클릭 시 표시).
  const INFO_TEXT = {
    gain: "전체 음량(볼륨) 배율입니다. 1.0이 원음이며, 높이면 전체가 커지고 낮추면 작아집니다. 너무 높이면 소리가 찢어질 수 있어요.",
    bass: "저음(베이스) 대역을 올리거나 내립니다. 올리면 묵직하고 풍부해지고, 내리면 웅웅거림이 줄어 깔끔해집니다.",
    treble:
      "고음(트레블) 대역을 올리거나 내립니다. 올리면 선명하고 또렷해지지만 과하면 쉬익 소리가 거슬릴 수 있어요.",
    clarity:
      "사람 목소리 대역(중음)을 강조합니다. 올리면 말소리가 또렷하게 앞으로 나오고, 내리면 배경에 묻힙니다.",
    normalizer:
      "음량 균일화. 작은 소리는 키우고 큰 소리는 줄여 전체 음량을 일정하게 맞춥니다. 방송·구간마다 볼륨이 들쭉날쭉할 때 켜면 편합니다.",
    comp: "다이내믹 압축(컴프레서). 큰 소리를 눌러 작은 소리와의 차이를 줄입니다. 갑작스러운 큰 소리를 부드럽게 만들어 듣기 편해집니다.",
    limiter:
      "최대 음량 제한(리미터). 설정한 한계를 넘는 소리를 강하게 막아 갑작스러운 폭발음·고함으로부터 귀를 보호합니다.",
    "comp-threshold":
      "컴프레서가 작동하기 시작하는 음량 기준(dB)입니다. 낮출수록(왼쪽) 더 작은 소리부터 압축이 걸려 효과가 강해집니다.",
    "comp-knee":
      "임계점 부근에서 압축이 얼마나 부드럽게 시작되는지 결정합니다. 값이 클수록 자연스럽게, 작을수록 또렷하게 압축이 걸립니다.",
    "comp-ratio":
      "압축 비율입니다. 기준을 넘은 소리를 얼마나 줄일지 정합니다. 높일수록(예: 12:1) 큰 소리가 강하게 눌립니다.",
    "comp-attack":
      "큰 소리가 들어온 뒤 압축이 걸리기까지의 시간(초)입니다. 짧으면 즉각 반응해 강하게, 길면 초반 타격감을 살립니다.",
    "comp-release":
      "소리가 작아진 뒤 압축이 풀리기까지의 시간(초)입니다. 짧으면 빠르게 원래대로, 길면 부드럽게 돌아옵니다.",
    "comp-makeup":
      "메이크업 게인(dB)입니다. 컴프레서가 큰 소리를 눌러 전체 음량이 작아진 만큼을 다시 키워 원래 체감 음량으로 보정합니다. 컴프를 강하게 걸수록 올려주면 좋습니다.",
    "limiter-threshold":
      "리미터가 막기 시작하는 최대 음량(dB)입니다. 낮출수록 더 일찍 막아 전체 음량이 안정되지만 너무 낮추면 답답해질 수 있어요.",
    "normalizer-target":
      "음량 균일화의 목표 레벨입니다. 높일수록 전체 음량을 더 크게 끌어올려 평준화하고, 낮추면 더 조용한 기준으로 맞춥니다.",
    // EQ 설명은 현재 대역 배치의 양 끝 주파수를 기준으로 동적으로 만든다.
    "group-eq": "",
    "group-gain":
      "음량(게인). 모든 처리를 거치기 전 입력 신호의 전체 크기를 조절합니다. 기본 볼륨이 너무 작거나 클 때 여기서 맞춥니다.",
    "group-comp":
      "컴프레서. 큰 소리를 자동으로 눌러 작은 소리와의 음량 차이(다이내믹 레인지)를 줄입니다. 갑작스러운 큰 소리를 부드럽게 만들어 오래 들어도 편안합니다. 아래 값들로 작동 강도와 반응 속도를 세밀하게 조절합니다.",
    "group-limiter":
      "리미터. 설정한 한계를 넘는 소리를 강하게 막아 그 이상 커지지 않게 합니다. 컴프레서보다 더 강력한 '천장' 역할로, 폭발음·고함 같은 순간적인 큰 소리로부터 귀를 보호합니다.",
    "group-normalizer":
      "노멀라이저(음량 균일화). 실시간으로 소리 크기를 분석해 작은 소리는 키우고 큰 소리는 줄여, 방송이나 구간이 바뀌어도 체감 음량을 일정하게 유지합니다.",
  };

  // 아래 공간이 부족한(패널 하단 근처) 항목은 팝오버를 아이콘 위쪽에 띄운다.
  const INFO_ABOVE = new Set([
    "normalizer",
    "normalizer-target",
    "group-normalizer",
    "comp",
    "limiter",
    "comp-release",
    "limiter-threshold",
  ]);

  function infoIcon(key) {
    return `<button type="button" class="cheese-mixer-info" data-info="${key}" aria-label="설명 보기" tabindex="0">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2"></circle>
        <path d="M12 11v5" stroke="currentColor" stroke-width="2" stroke-linecap="round"></path>
        <circle cx="12" cy="7.5" r="1.2" fill="currentColor"></circle>
      </svg>
    </button>`;
  }

  // 스트리머별 프리셋 정의. 값 단위:
  // - gain: 배율(1 = 원음), eq: 밴드별 dB, comp: WebAudio DynamicsCompressor 파라미터
  // - targetLevel: 노멀라이저 목표 RMS, limiter: 리미터 threshold(dB)
  const PRESETS = {
    default: {
      // makeup 0 이라 컴프레서가 누른 만큼이 그대로 출력 음량 감소로 나타난다
      // (threshold -50 / ratio 12 는 상시 압축에 가깝다). 음량을 키우려면 makeup
      // 이나 플레이어 게인으로 따로 올린다.
      label: "기본",
      gain: 1,
      eq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      eqIso: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      normalizer: false,
      targetLevel: 0.12,
      comp: {
        enabled: true,
        threshold: -50,
        knee: 40,
        ratio: 12,
        attack: 0,
        release: 0.25,
        makeup: 0,
      },
      limiter: -1,
    },
    voice: {
      // 저챗·라디오: 말소리는 앞으로 두되, 배경음악이 너무 얇아지지 않게
      // 중고역을 완만하게 강조하고 노멀라이저로 방송별 음량 차이를 줄인다.
      label: "저챗·라디오",
      gain: 1,
      eq: [-2, -1.5, -0.5, 1.5, 2, 2.5, 2, 1, 0, -1],
      eqIso: [-2, -2, -1, 0, 0.5, 2, 2.5, 2, 1, 0],
      normalizer: true,
      targetLevel: 0.1,
      comp: {
        enabled: true,
        threshold: -22,
        knee: 30,
        ratio: 3,
        attack: 0.005,
        release: 0.2,
        makeup: 1.5,
      },
      limiter: -1,
    },
    game: {
      // 효과음/총성 다이내믹 압축 + 채팅·게임 음량차 평준화(노멀라이저).
      label: "게임 방송",
      gain: 1,
      eq: [2, 1.6, 1, 0, 1, 2, 2, 1.6, 1, 0.5],
      eqIso: [2, 2, 1.2, 0, 0.5, 1.5, 2, 2, 1.5, 0.5],
      normalizer: true,
      targetLevel: 0.11,
      comp: {
        enabled: true,
        threshold: -22,
        knee: 24,
        ratio: 6,
        attack: 0.003,
        release: 0.18,
        makeup: 4,
      },
      limiter: -1,
    },
    outdoor: {
      // 야외방송: 바람·잡음 환경 → 저역 컷(웅웅거림/바람소리), 음성 명료도 부스트,
      // 컴프로 음량 안정 + 노멀라이저 강하게.
      label: "야외방송",
      gain: 1.1,
      eq: [-4, -3, -1.5, 1, 3, 2.5, 1.5, 0.5, -0.5, -1],
      eqIso: [-5, -4, -2.5, -0.5, 1, 2.5, 3, 2, 0.5, -1],
      normalizer: true,
      targetLevel: 0.13,
      comp: {
        enabled: true,
        threshold: -28,
        knee: 28,
        ratio: 6,
        attack: 0.004,
        release: 0.22,
        makeup: 5,
      },
      limiter: -1,
    },
    music: {
      // 음악 다이내믹은 보존(컴프 약하게), 곡 간 음량차는 노멀라이저로 평준화.
      label: "노래 방송",
      gain: 1,
      eq: [3, 2.4, 1.5, -0.5, 0, 1, 2, 3, 2.4, 1.5],
      eqIso: [3, 2.5, 1.5, 0, -0.5, 0, 1, 2, 2.5, 1.5],
      normalizer: true,
      targetLevel: 0.09,
      comp: {
        enabled: false,
        threshold: -18,
        knee: 20,
        ratio: 3,
        attack: 0.01,
        release: 0.25,
        makeup: 0,
      },
      limiter: -0.8,
    },
    classical: {
      // 클래식·재즈: 자연스러운 음색과 다이내믹 보존(컴프 약하게), 저역 따뜻함과
      // 고역 공기감만 살짝. 악장·곡 간 음량차는 노멀라이저로 완화.
      label: "클래식·재즈",
      gain: 1,
      eq: [1.5, 1, 0.5, 0, 0, 0.5, 1, 2, 1.5, 1],
      eqIso: [1.5, 1.2, 0.6, 0, 0, 0, 0.5, 1, 1.5, 1],
      normalizer: true,
      targetLevel: 0.08,
      comp: {
        enabled: false,
        threshold: -18,
        knee: 24,
        ratio: 2,
        attack: 0.02,
        release: 0.4,
        makeup: 0,
      },
      limiter: -1.5,
    },
    movie: {
      // 대사 명료도 위해 중역 보강 + 컴프, 조용한 대사/큰 효과음 차이 완화(노멀라이저).
      label: "영화·드라마",
      gain: 1.1,
      eq: [3, 2, 1, 1.5, 2, 1.5, 1, 1.6, 1, 0.5],
      eqIso: [3, 2.5, 1.2, 0.5, 1.5, 2, 1.5, 1.2, 1, 0.5],
      normalizer: true,
      targetLevel: 0.12,
      comp: {
        enabled: true,
        threshold: -28,
        knee: 30,
        ratio: 6,
        attack: 0.004,
        release: 0.3,
        makeup: 4,
      },
      limiter: -1,
    },
    anime: {
      // 애니: 대사·효과음·BGM 균형. 중역 명료도 보강 + 가벼운 컴프, 노멀라이저로
      // 장면 전환 음량차 완화.
      label: "애니",
      gain: 1.05,
      eq: [1, 0.5, 0, 1, 2, 1.5, 1, 1.5, 1.5, 1],
      eqIso: [1, 0.8, 0.2, 0.5, 1.5, 2, 1.5, 1.2, 1.2, 1],
      normalizer: true,
      targetLevel: 0.11,
      comp: {
        enabled: true,
        threshold: -26,
        knee: 28,
        ratio: 4,
        attack: 0.005,
        release: 0.25,
        makeup: 3,
      },
      limiter: -1,
    },
    sports: {
      // 스포츠: 중계 음성 명료도 + 함성·효과음 다이내믹 압축. 노멀라이저로 평준화.
      label: "스포츠",
      gain: 1,
      eq: [0.5, 0, 0, 1.5, 2.5, 2, 1.5, 1, 0.5, 0],
      eqIso: [0.5, 0.3, 0, 0.5, 2, 2.5, 2, 1.2, 0.5, 0],
      normalizer: true,
      targetLevel: 0.12,
      comp: {
        enabled: true,
        threshold: -24,
        knee: 26,
        ratio: 6,
        attack: 0.003,
        release: 0.2,
        makeup: 4,
      },
      limiter: -1,
    },
    asmr: {
      // 작은 소리 증폭(노멀라이저 + 컴프), 고역 디테일 부스트.
      label: "ASMR",
      gain: 1.3,
      eq: [-3, -2.4, -1, 1, 2, 3, 4, 4.8, 4, 3],
      eqIso: [-3, -3, -1.5, 0, 1, 2.5, 3.5, 4.5, 4.5, 3],
      normalizer: true,
      targetLevel: 0.07,
      comp: {
        enabled: true,
        threshold: -36,
        knee: 36,
        ratio: 8,
        attack: 0.006,
        release: 0.25,
        makeup: 6,
      },
      limiter: -1.5,
    },
  };

  const DEFAULT_STATE = () => ({
    enabled: false,
    // 사용자가 이 채널에서 믹서를 직접 끔 → '항상 켜기' 자동 활성화 제외(opt-out).
    userDisabled: false,
    // 사용자가 이 채널에서 프리셋을 직접 골랐는지. '직접 선택 우선' 모드에서
    // true인 채널은 전역 기본값 대신 채널 저장값을 쓴다.
    userPickedPreset: false,
    // 이 채널에서 마스터 게인을 직접 조절했는지. 전역 게인의 '직접 조절 우선'
    // 모드에서만 사용하며, 프리셋 선택은 직접 게인 조절로 세지 않는다.
    userPickedGain: false,
    preset: "default",
    gain: 1,
    // 지금 모드의 값. 아래 eqByMode 의 현재 모드 항목과 같은 내용을 들고 있다
    // (기존 코드가 전부 state.eq 를 읽고 써서 그대로 둔다).
    eq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    // 모드별로 따로 보관한다. 대역이 다르면 같은 인덱스라도 다른 주파수라서,
    // 하나를 옮겨 쓰면 소리가 엉뚱해진다.
    eqByMode: {
      chzzk: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      iso: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    },
    comp: { ...PRESETS.default.comp },
    limiter: { enabled: true, threshold: -1 },
    // '기본' 프리셋(PRESETS.default.normalizer = false)과 같게 꺼 둔다. ⚠ 예전에는 true 라, 믹서를 한 번도 쓰지 않은
    // 채널에 처음 들어가면 이름은 '기본'인데 음량 균일화가 켜진 채 시작해 평소보다 크게 들렸다('기본'을 다시 누르면 꺼졌다).
    normalizer: { enabled: PRESETS.default.normalizer, target: PRESETS.default.targetLevel },
    customPresets: [],
    // '기본' 프리셋을 대체하는 커스텀 프리셋 id(전역). 빈 문자열이면 PRESETS.default.
    defaultCustomId: "",
  });

  // ── 오디오 그래프 ────────────────────────────────────────────────────────
  const audio = {
    ctx: null,
    source: null,
    masterGain: null, // 최종 음량(컴프레서·makeup 뒤)
    analyser: null, // 노멀라이저용 RMS 측정 탭
    normGain: null, // 노멀라이저가 조정하는 자동 게인
    eqFilters: [],
    comp: null,
    limiter: null,
    outputGain: null,
    muteGain: null, // video.muted/volume=0 을 출력에 반영하는 최종단
    muteMirrorVideo: null, // 위 반영을 위해 volumechange 를 듣고 있는 video
    video: null,
    connected: false,
    normTimer: 0, // 노멀라이저 분석 루프(setInterval) id
  };
  const mediaSourceCache = new WeakMap();

  let state = DEFAULT_STATE();
  let currentPageKey = null; // 현재 페이지 raw 키(live:<id>|video:<no>)
  let currentMediaId = null; // 해석된 채널id(설정 저장/복원 키)
  // 믹서의 켜짐 상태는 탭 안에서만 복원한다. 영구 저장된 enabled=true를 불러오면
  // 예전에 믹서를 켰던 채널이 여러 새 탭 중 하나에서 예고 없이 자동 활성화된다.
  // 같은 탭에서 다른 페이지로 갔다 돌아오는 사용성은 pageKey별 메모리 상태로 유지한다.
  const tabEnabledPageKeys = new Set();
  let wideScreenAppliedForPage = null; // 넓은 화면 자동 적용을 끝낸 pageKey(미디어당 1회)
  // 라이브/다시보기를 벗어나 플레이어가 PIP 로 남았다. PIP 를 눌러 같은 방송으로 돌아오면
  // pageKey 가 그대로라 '새 미디어' 리셋이 돌지 않는데, 치지직은 PIP 에서 돌아올 때 넓은 화면을
  // 풀어 둔다(PIP 를 닫고 다시 들어가면 새 미디어라 적용됐다). 돌아왔을 때 한 번 더 적용한다.
  let wideScreenPipReturnPending = false;
  let wideScreenRetryUntil = 0; // viewmode 버튼이 늦게 뜰 수 있어 잠깐 재시도하는 마감 시각
  // 느린 환경에서 플레이어 자체가 늦게 뜨는 동안은 마감을 연장한다. 그 연장의 상한과
  // 대기 시작 시각(미디어 전환 때 갱신) — 무한 대기 방지.
  let wideScreenWaitStartedAt = 0;
  const WIDE_SCREEN_RETRY_WINDOW_MS = 8000;
  const WIDE_SCREEN_CLICK_RETRY_MS = 1000;
  // 매우 느린 네트워크에서는 팝업 플레이어 컨트롤도 10초 뒤에 나타날 수 있다. 준비
  // 오버레이는 부모의 별도 상한으로 먼저 내려가되, 버튼 감시는 기존처럼 최대 60초 유지한다.
  const WIDE_SCREEN_MAX_WAIT_MS = 60000;
  let wideScreenLastClickAt = 0;
  let wideScreenClickAttempts = 0;
  // 넓은 화면 적용 대기 폴링. tick 은 DOM 변이가 있어야 도는데, 플레이어가 자리를 잡고
  // 조용해지면 변이가 멈춰 마감(8초)까지 재시도가 한 번도 안 일어날 수 있다(팝업에서
  // 적용이 1~2초 걸리기도 하고 10초 넘게 걸리기도 하던 원인). 적용 전까지만 짧게 돈다.
  let wideScreenPollTimer = 0;
  function stopWideScreenPolling() {
    if (!wideScreenPollTimer) return;
    clearInterval(wideScreenPollTimer);
    wideScreenPollTimer = 0;
  }
  function startWideScreenPolling() {
    if (wideScreenPollTimer) return;
    wideScreenPollTimer = window.setInterval(() => {
      if (document.hidden) return; // 숨은 탭에서는 의미 없음(보이면 다시 시도)
      // ⚠ 여기서 마감을 먼저 검사해 멈추면, maybeAutoWideScreen 안의 '플레이어가 아직
      // 안 떴으면 마감 연장' 로직에 도달하지 못한다(느린 환경에서 자동 적용 실패의
      // 직접 원인). 판정은 maybeAutoWideScreen 에 맡기고, 여기선 상한만 지킨다.
      if (Date.now() - wideScreenWaitStartedAt > WIDE_SCREEN_MAX_WAIT_MS) {
        settleWideScreenAttempt();
        return;
      }
      maybeAutoWideScreen();
    }, 100);
  }
  function resetWideScreenAttempt() {
    const now = Date.now();
    wideScreenAppliedForPage = null;
    wideScreenRetryUntil = now + WIDE_SCREEN_RETRY_WINDOW_MS;
    wideScreenWaitStartedAt = now;
    wideScreenLastClickAt = 0;
    wideScreenClickAttempts = 0;
    stopWideScreenPolling();
  }
  // 현재 미디어의 저장 설정(프리셋 등) 로드 완료 여부. '항상 켜기' 자동 활성화는
  // 이게 true일 때만 시도해, 저장된 프리셋이 적용되기 전에 기본 프리셋으로 켜지는
  // 레이스를 막는다.
  let stateLoaded = false;
  const STATE_LOAD_RETRY_MS = 400;
  const STATE_LOAD_MAX_ATTEMPTS = 4;
  let stateLoadRetryTimer = 0;
  let stateLoadAttempts = 0;
  let stateLoadRequestSeq = 0;
  let activeStateLoadRequestId = "";
  let activeTab = "presets";
  // 바로 고치는 중인 내 프리셋 id(내장 프리셋 '복제'·이름 바꾸기 창의 '값 고치기'). 이 프리셋이 적용된 동안
  // 슬라이더·EQ 를 만지면 따로 저장하지 않아도 그 프리셋에 바로 담긴다. 다른 프리셋을 고르거나 패널을 닫으면 끝난다.
  let liveEditId = "";
  let liveSaveTimer = 0;
  let customDialog = null;
  // 커스텀 프리셋 내보내기/불러오기 패널 상태.
  let customExportOpen = false; // 내보내기(선택→JSON 복사) UI 열림
  let customImportOpen = false; // 불러오기(JSON 붙여넣기→검증→추가) UI 열림
  let customExportSelected = new Set(); // 내보내기로 선택한 프리셋 id들
  let customImportText = ""; // 불러오기 textarea 내용(재렌더 간 유지)
  let customShareMsg = null; // { kind: "ok"|"error", text } 안내 메시지
  const PRESET_SHARE_TYPE = "cheese-audio-mixer-presets"; // 공유 JSON 식별자
  const PRESET_SHARE_VERSION = 1;
  // settings 플레이어 탭에서 지정하는 채널 무관 전역 기본 프리셋.
  let globalDefaultPreset = { enabled: false, preset: "default" };
  let globalGainDefault = { enabled: false, gain: 1 };
  // 전역 기본값 재방문 동작: "global"=재진입 시 항상 전역값, "channel"=채널에서 직접
  // 고른 게 있으면 그걸(없으면 전역값). settings에서 선택(기본 global).
  let globalDefaultMode = "global";
  let globalGainDefaultMode = "global";
  // 채널의 '원래 선택'(전역 기본값 적용 전) 스냅샷. 전역 기본값이 켜진 동안엔 이 값을
  // 채널 저장에 쓴다(전역값이 채널 저장을 덮어쓰지 않게). 전역 해제 시 이 값으로 복원.
  let channelBaseState = null;
  // ── 채널 간 믹서 설정 공유(opt-in, 기본 꺼짐) ────────────────────────────
  //
  // "저장된 설정이 없는 새 채널에만, 마지막으로 사용자가 조절한 값을 이어받는다."
  // ⚠ 이미 저장된 채널 설정은 절대 덮지 않는다. 적용 우선순위는
  //     채널 저장값 > 공유 스냅샷 > 전역 기본값 > DEFAULT_STATE
  //   공유를 켠 것은 '최근에 내가 맞춘 값을 쓰겠다'는 더 구체적인 의사라
  //   전역 기본값보다 앞에 둔다.
  let shareAcrossChannels = false;
  let lastSharedSnapshot = null;
  // 지금 화면의 DSP 값이 '어디서 온 것'인지. 전역 기본값을 덮어써도 되는지 판단한다.
  //   "saved"  이 채널에 저장된 값 → 기존 전역 global/channel 정책 그대로
  //   "shared" 다른 채널에서 물려받음 → 전역 기본값이 덮지 않는다
  //   "default" 저장값도 공유값도 없음 → 기존 전역 정책 그대로
  // ⚠ 런타임 전용이다. chrome.storage 에 저장하지 않는다.
  let mixerBaseSource = "default";

  // 무엇을 기준으로 삼을지 한 곳에서만 정한다(여러 곳에 흩어지면 어긋난다).
  function resolveMixerBaseSource({ foundSaved, shareEnabled, snapshot }) {
    if (foundSaved) return "saved";
    if (shareEnabled && snapshot) return "shared";
    return "default";
  }

  // 전역 기본값(프리셋·게인)을 지금 값 위에 덮어도 되는가.
  // ⚠ 물려받은 값일 때만 막는다. 저장된 채널의 기존 의미는 그대로 둔다.
  function shouldApplyConfiguredGlobals() {
    return mixerBaseSource !== "shared";
  }

  function setMixerBaseSource(next) {
    mixerBaseSource = next;
  }
  // 다음 saveState 가 '사용자 DSP 조절' 인지. commitUserEditToChannelBase 가 세운다.
  let nextSaveIsUserEdit = false;
  // 프리셋(내장/커스텀) 적용 후 값을 수정해 벗어난 상태인지. true면 head에
  // "프리셋 추가" 빠른 저장 버튼이 나타난다.
  let presetDirty = false;
  // dirty 진입 직전의 프리셋 이름(수정 전 기준). 버튼 툴팁에 "수정된 OOO"로 쓴다.
  // state.preset은 dirty 시 "custom"으로 덮여 원래 이름을 잃기 때문에 따로 보관한다.
  let dirtyFromName = "";
  // dirty 진입 직전의 프리셋 키(내장 키 또는 커스텀 id). head의 "초기화" 버튼이
  // 이 프리셋으로 되돌릴 때 쓴다.
  let dirtyFromKey = "";
  // 수정이 일어난 탭(advanced/expert). 빠른 저장 시 프리셋 mode로 쓴다.
  let dirtyMode = "advanced";
  // head의 인라인 이름 입력창 열림 여부.
  let quickSaveOpen = false;
  let alwaysOnOffAsk = false; // '항상 켜기' 중 패널 전원 끄기 확인 모달
  let graphRetryBlock = {
    video: null,
    pageKey: "",
    until: 0,
  };
  // 다른 확장이 같은 video로 MediaElementSource를 선점해 그래프 구성이 불가능한
  // 충돌 상태. true면 패널에 안내를 띄운다.
  let graphConflict = false;

  // ── 충돌 시 '새로고침 후 다시 시도' ──
  // createMediaElementSource 는 video 하나에 한 번만 되고 먼저 연결한 쪽이 이긴다. 충돌 안내의
  // 버튼을 누르면 새로고침하고, 새 페이지에서는 자동 활성화 설정과 관계없이 연결이 허용되는 가장
  // 이른 때(소리가 나는 재생이 시작됐을 때·첫 클릭/키 입력) 믹서를 먼저 연결한다.
  //   - 사용자가 누를 때만, 같은 탭·같은 영상에서는 한 번만(다시 충돌하면 원인 안내만) → 새로고침 반복 없음.
  //   - 제스처 전 연결은 하지 않는다: 멈춘 AudioContext 에 연결하면 영상 소리가 끊긴다.
  // 표시는 sessionStorage(탭 단위)에 둔다. 콘텐츠 스크립트(MAIN)라 치지직 페이지의 저장소다.
  const MIXER_PREEMPT_KEY = "cheeseMixerPreempt"; // { pageKey, at } — 새로고침 직후 먼저 연결할 영상
  const MIXER_RETRIED_KEY = "cheeseMixerConflictRetried"; // 이 탭에서 이미 다시 시도한 영상(pageKey)
  const MIXER_PREEMPT_TTL_MS = 60000;
  function readSessionJson(key) {
    try {
      return JSON.parse(sessionStorage.getItem(key) || "null");
    } catch {
      return null;
    }
  }
  let mixerPreemptPageKey = (() => {
    // 같은 탭의 치지직 iframe(멀티뷰 칸 등)도 이 저장소를 같이 쓴다 → 맨 위 화면만 읽고 지운다.
    if (window.top !== window) return "";
    const flag = readSessionJson(MIXER_PREEMPT_KEY);
    try {
      sessionStorage.removeItem(MIXER_PREEMPT_KEY);
    } catch {}
    const pageKey = getPageKey();
    if (!flag || !pageKey || flag.pageKey !== pageKey) return "";
    const age = Date.now() - Number(flag.at);
    return age >= 0 && age < MIXER_PREEMPT_TTL_MS ? pageKey : "";
  })();
  function mixerPreemptActive() {
    return Boolean(mixerPreemptPageKey) && mixerPreemptPageKey === (currentPageKey || getPageKey());
  }
  function mixerConflictRetried() {
    const pageKey = currentPageKey || getPageKey();
    return Boolean(pageKey) && readSessionJson(MIXER_RETRIED_KEY) === pageKey;
  }
  function reloadToPreemptMixer() {
    const pageKey = currentPageKey || getPageKey();
    if (!pageKey || mixerConflictRetried()) return;
    try {
      sessionStorage.setItem(MIXER_PREEMPT_KEY, JSON.stringify({ pageKey, at: Date.now() }));
      sessionStorage.setItem(MIXER_RETRIED_KEY, JSON.stringify(pageKey));
    } catch {
      return; // 표시를 못 남기면 새로고침해도 먼저 연결하지 못한다
    }
    // 다시보기는 보던 위치에서 다시 시작한다.
    const video = findVideo();
    if (pageKey.startsWith("video:") && video && Number(video.currentTime) > 5) {
      const url = new URL(location.href);
      url.searchParams.set("currentTime", String(Math.floor(video.currentTime)));
      location.replace(url.href);
      return;
    }
    location.reload();
  }

  // 페이지 식별: 라이브(/live/<channelId>)·다시보기(/video/<videoNo>)에서 URL로
  // 즉시 얻는 raw 키. 채널id 해석(resolveChannelId)의 입력으로 쓴다.
  function getPageKey() {
    const live = location.pathname.match(/^\/live\/([0-9a-f]{32})/i);
    if (live) return `live:${live[1]}`;
    const vod = location.pathname.match(/^\/video\/(\d+)/);
    if (vod) return `video:${vod[1]}`;
    return null;
  }

  // 라이브/다시보기 페이지를 벗어나(팔로잉·전체 방송 등으로 이동) 플레이어가 PIP
  // (미니플레이어)로 떠 있는 상태인지. 이때 video는 계속 재생 중이라 오디오 믹서
  // 그래프를 teardown하면 안 된다(PIP에서 믹서가 꺼지던 원인).
  // 라이브를 벗어난 뒤 body/html 에 치지직의 scroll lock(inline overflow:hidden)이
  // 남아 스크롤이 잠기는 경우가 있다. 우리 UI 는 이 값을 인라인으로 쓰지 않고
  // <html> 클래스로만 잠그므로, '인라인 overflow 만' 지우는 건 우리 기능과 충돌하지
  // 않는다. 단 진짜 모달이 열려 있을 때 풀면 안 되므로 그 경우는 건너뛴다.
  function clearStrayScrollLock() {
    if (getPageKey()) return; // 라이브/다시보기에서는 치지직이 정상적으로 관리한다
    // 열려 있는 모달·다이얼로그가 있으면 그 잠금은 정당하다.
    if (
      document.querySelector(
        "[role='dialog']:not([aria-hidden='true']), dialog[open], [class*='_modal_'], [class*='_layer_popup_']",
      )
    ) {
      return;
    }
    for (const el of [document.body, document.documentElement]) {
      if (!el) continue;
      if (el.style.overflow === "hidden") el.style.removeProperty("overflow");
      if (el.style.overflowY === "hidden") {
        el.style.removeProperty("overflow-y");
      }
    }
  }

  function isPipActive() {
    return !!document.querySelector(
      "[class*='_type_pip_'], .pzp-pc.pzp-pc--pip",
    );
  }

  // 설정은 채널id로 통일 저장한다(라이브·다시보기 공유). 다시보기 URL엔 채널id가
  // 없는데, 페이지 DOM엔 추천 채널 링크가 섞여 있어 DOM 추출은 신뢰할 수 없다.
  // 따라서 video API로 본 영상의 채널id를 확보한다(videoNo당 1회 캐시).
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

  // pageKey(live:<id> | video:<no>)를 실제 채널id로 해석한다. 라이브는 URL에서
  // 즉시, 다시보기는 video API로. 실패 시 null.
  async function resolveChannelId(pageKey) {
    if (!pageKey) return null;
    if (pageKey.startsWith("live:")) return pageKey.slice(5);
    if (pageKey.startsWith("video:")) {
      const videoNo = pageKey.slice(6);
      if (videoChannelCache.has(videoNo)) return videoChannelCache.get(videoNo);
      // 멀티뷰 다시보기 칸은 부모가 채널 id 를 주소로 넘긴다(이 영상의 칸일 때만).
      // 영상 API 를 기다리지 않고 바로 스트리머별 믹서 설정을 불러온다.
      if (multiviewSlotId === pageKey) {
        const owner = String(
          multiviewFrameParams().get("cheeseMultiOwnerChannelId") || "",
        ).toLowerCase();
        if (/^[0-9a-f]{32}$/.test(owner)) {
          videoChannelCache.set(videoNo, owner);
          return owner;
        }
      }
      const fromApi = await fetchChannelIdFromApi(videoNo);
      if (fromApi) {
        videoChannelCache.set(videoNo, fromApi);
        // 무한 증가 방지: 상한 초과 시 가장 오래된 항목부터 제거(FIFO). videoNo→channelId
        // 는 불변 매핑이라 순서 기반 제거로 충분(긴 시청 세션의 캐시 누적 방지).
        while (videoChannelCache.size > 300) {
          const oldest = videoChannelCache.keys().next().value;
          if (oldest === undefined) break;
          videoChannelCache.delete(oldest);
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

  // 그래프: source → normGain → [EQ peaking ×10] → comp → outputGain(makeup)
  //         → masterGain → limiter → muteGain → destination
  //         analyser는 normGain 입력(source 출력)에서 RMS를 측정해 normGain을 자동 조정한다.
  //         리미터는 makeup·마스터 게인 뒤(최종단)에 둬 키운 신호의 클리핑을 막는다.
  //
  // ⚠ 마스터 게인은 컴프레서 '뒤'에 둔다. 예전엔 맨 앞(inputGain)이었는데, 압축기
  //   앞에서 키우면 키운 만큼을 압축기가 도로 깎았다(ratio 12 기준 증폭분의 11/12).
  //   그래서 게인을 올려도 음량이 거의 안 커지고 압축만 깊어져 소리가 먹먹해졌다.
  //   압축 → 보정(makeup) → 최종 음량(마스터 게인) → 리미터 순이 의도한 신호 흐름이다.
  function buildGraph(video) {
    if (audio.connected && audio.video === video) return true;
    if (isGraphRetryBlocked(video)) return false;
    if (!canStartAudioContext()) return false;
    try {
      audio.ctx ||= createAudioContext();
      if (audio.ctx.state === "suspended") {
        audio.ctx.resume().catch(() => {});
      }

      teardownGraph();

      // createMediaElementSource는 video당 1회만 가능하다. SPA 이동 후 같은
      // video 엘리먼트가 재사용될 수 있으므로 WeakMap으로 source를 재사용한다.
      audio.source = getMediaElementSource(video);
      audio.video = video;

      audio.masterGain = audio.ctx.createGain();
      audio.normGain = audio.ctx.createGain();
      audio.analyser = audio.ctx.createAnalyser();
      audio.analyser.fftSize = 1024;
      audio.analyser.smoothingTimeConstant = 0.8;
      audio.eqFilters = currentEqBands().map((freq) => {
        const f = audio.ctx.createBiquadFilter();
        f.type = "peaking";
        f.frequency.value = freq;
        f.Q.value = 1.1;
        f.gain.value = 0;
        return f;
      });
      audio.comp = audio.ctx.createDynamicsCompressor();
      // 리미터도 DynamicsCompressor로 구현(높은 ratio + 빠른 attack)
      audio.limiter = audio.ctx.createDynamicsCompressor();
      audio.limiter.ratio.value = 20;
      audio.limiter.knee.value = 0;
      audio.limiter.attack.value = 0.001;
      audio.limiter.release.value = 0.1;
      audio.outputGain = audio.ctx.createGain();

      // 체인 연결
      let node = audio.source;
      node.disconnect();
      // ⚠ 노멀라이저 측정은 마스터 게인이 실리지 않은 '원본' 신호를 본다. 게인을 뒤로
      //   옮겼으므로 측정 지점도 source 출력이 된다(게인을 올릴 때마다 노멀라이저가
      //   되받아 깎는 되먹임을 피한다).
      node.connect(audio.normGain);
      node.connect(audio.analyser); // 측정 탭(소리 경로엔 영향 없음)
      node = audio.normGain;
      audio.eqFilters.forEach((f) => {
        node.connect(f);
        node = f;
      });
      node.connect(audio.comp);
      // 리미터를 makeup·마스터 게인 '뒤'에 둔다. 키운 최종 신호를 리미터가 제한해야
      // 클리핑(찢어짐)을 실제로 막는다. (예전엔 comp→limiter→outputGain 순이라
      // 리미터가 makeup 앞에 있어, makeup 배율이 리미터 뒤에서 곱해져 최종 출력이 리미터
      // threshold 를 넘어 찢어졌다 — 게인/​makeup 을 올릴수록 심해짐.)
      audio.comp.connect(audio.outputGain);
      audio.outputGain.connect(audio.masterGain);
      audio.masterGain.connect(audio.limiter);
      // ⚠ 음소거 반영용 최종단. createMediaElementSource 로 오디오를 가져오면 소리가
      //   video 가 아니라 AudioContext.destination 으로 나가므로 video.muted 가 더는
      //   출력을 막지 못한다. 그대로 두면 플레이어에서 음소거해도 소리가 계속 났다.
      //   여기서 muted/volume=0 을 게인 0 으로 반영해 '음소거는 음소거'가 되게 한다.
      audio.muteGain = audio.ctx.createGain();
      audio.limiter.connect(audio.muteGain);
      audio.muteGain.connect(audio.ctx.destination);
      bindMuteMirror(video);

      audio.connected = true;
      applyState();
      startNormalizerLoop();
      clearGraphRetryBlock(video);
      return true;
    } catch (err) {
      console.warn("[치즈 플래터 오디오 믹서] 그래프 구성 실패:", err);
      handleGraphBuildFailure(video, err);
      return false;
    }
  }

  function getMediaElementSource(video) {
    const cached = mediaSourceCache.get(video);
    if (cached) return cached;
    const source = audio.ctx.createMediaElementSource(video);
    mediaSourceCache.set(video, source);
    return source;
  }

  function canStartAudioContext() {
    if (audio.ctx && audio.ctx.state === "running") return true;
    return Boolean(navigator.userActivation?.isActive);
  }

  function isGraphRetryBlocked(video) {
    if (!video) return false;
    if (graphRetryBlock.video !== video) return false;
    if (graphRetryBlock.pageKey !== currentPageKey) return false;
    if (Date.now() < graphRetryBlock.until) return true;
    graphRetryBlock.video = null;
    graphRetryBlock.pageKey = "";
    graphRetryBlock.until = 0;
    return false;
  }

  function clearGraphRetryBlock(video = null) {
    if (video && graphRetryBlock.video !== video) return;
    graphRetryBlock.video = null;
    graphRetryBlock.pageKey = "";
    graphRetryBlock.until = 0;
  }

  function handleGraphBuildFailure(video, err) {
    teardownGraph();
    audio.video = video || null;
    state.enabled = false;
    if (currentPageKey) tabEnabledPageKeys.delete(currentPageKey);
    // 실패를 두 종류로 구분한다:
    //  1) 진짜 충돌(InvalidStateError): createMediaElementSource는 video당 1회만 가능.
    //     다른 확장이 이미 같은 video로 source를 만들었으면 우리는 절대 만들 수 없다
    //     → 영구 차단 + 충돌 안내(무한 재시도 방지).
    //  2) 일시적 실패(그 외): userActivation 창 놓침·video 미준비 등. 이땐 영구 차단하면
    //     재클릭해도 계속 실패("되다 안되다"의 원인)하므로, 짧게만 차단해 재시도를 허용한다.
    const isConflict =
      err &&
      (err.name === "InvalidStateError" ||
        // 일부 브라우저는 이름 대신 메시지로만 알린다.
        /already connected|InvalidStateError|createMediaElementSource/i.test(
          String(err && err.message),
        ));
    if (isConflict) {
      graphRetryBlock = {
        video,
        pageKey: currentPageKey || "",
        until: Number.POSITIVE_INFINITY,
      };
      graphConflict = true;
    } else {
      // 일시적 실패: 1.5초만 차단(연타 폭주 방지) 후 재시도 허용. 충돌 아님.
      graphRetryBlock = {
        video,
        pageKey: currentPageKey || "",
        until: Date.now() + 1500,
      };
      graphConflict = false;
    }
    saveState();
    if (ui?.panel) refreshPanelContent();
    else syncUI();
  }

  function teardownGraph() {
    // 리스너는 connected 여부와 무관하게 정리한다(video 교체 시 누수 방지).
    unbindMuteMirror();
    stopNormalizerLoop();
    if (audio.connected || audio.normGain || audio.masterGain || audio.eqFilters.length) {
      restoreSourceToDestination();
    }
    // 구성 도중 실패한 그래프도 정리한다. 소스와 컨텍스트는 원음 재생/재연결에 필요하다.
    for (const node of audio.eqFilters) {
      try { node.disconnect(); } catch {}
    }
    audio.eqFilters = [];
    for (const key of [
      "masterGain", "analyser", "normGain", "comp", "limiter", "outputGain", "muteGain",
    ]) {
      try { audio[key]?.disconnect(); } catch {}
      audio[key] = null;
    }
    audio.connected = false;
  }

  // 플레이어 음소거(또는 볼륨 0)를 그래프 출력에 반영한다.
  // Web Audio 로 라우팅된 뒤에는 video.muted 가 소리를 막지 못하므로 여기서 대신 끊는다.
  // ⚠ video.volume 은 그래프 입력 레벨에 이미 반영되므로 게인으로 또 곱하지 않는다.
  //   여기서는 '완전 무음(muted 또는 volume 0)' 여부만 0/1 로 반영한다.
  function syncMuteGain() {
    if (!audio.muteGain || !audio.ctx) return;
    const video = audio.muteMirrorVideo || audio.video;
    const silent = Boolean(video?.muted) || Number(video?.volume) === 0;
    const next = silent ? 0 : 1;
    if (audio.muteGain.gain.value === next) return;
    try {
      // 뚝 끊기는 소리를 막기 위해 아주 짧게 램프한다.
      const now = audio.ctx.currentTime;
      audio.muteGain.gain.setTargetAtTime(next, now, 0.01);
    } catch {
      audio.muteGain.gain.value = next;
    }
  }

  function bindMuteMirror(video) {
    if (audio.muteMirrorVideo === video) {
      syncMuteGain();
      return;
    }
    unbindMuteMirror();
    if (!(video instanceof HTMLMediaElement)) return;
    audio.muteMirrorVideo = video;
    video.addEventListener("volumechange", syncMuteGain);
    syncMuteGain(); // 현재 상태를 즉시 반영(음소거해 둔 채 그래프가 붙는 경우)
  }

  function unbindMuteMirror() {
    const previous = audio.muteMirrorVideo;
    audio.muteMirrorVideo = null;
    if (!previous) return;
    previous.removeEventListener("volumechange", syncMuteGain);
  }

  // AudioContext 생성. 반드시 이 함수를 쓴다(세 곳에서 만들어 옵션이 갈리지 않게).
  // ⚠ 옵션 없이 만들면 브라우저가 latencyHint "interactive" 로 아주 작은 버퍼를 잡는다.
  //   게임·녹화 등으로 CPU 가 바쁠 때 오디오 스레드가 버퍼를 제때 못 채우면 언더런이
  //   나고, 그게 "지직" 하는 노이즈·소리 튐으로 들린다(렉 걸릴 때 소리가 튄다).
  //   방송 시청은 실시간 상호작용이 필요 없으므로 "playback" 으로 버퍼를 키운다.
  //   지연이 수십 ms 늘지만 시청에는 체감되지 않고, 언더런은 크게 줄어든다.
  function createAudioContext() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) throw new Error("AudioContext unsupported");
    try {
      return new Ctx({ latencyHint: "playback" });
    } catch {
      // 옵션을 못 받는 구형 구현은 기본값으로 만든다.
      return new Ctx();
    }
  }

  function restoreSourceToDestination() {
    try {
      if (!audio.source || !audio.ctx) return;
      audio.source.disconnect();
      audio.source.connect(audio.ctx.destination); // 원음 복구
    } catch {}
  }

  // 노멀라이저: AnalyserNode로 입력 RMS를 측정해 목표 레벨에 맞도록 normGain을
  // 부드럽게(setTargetAtTime) 조정한다. 느린 스무딩으로 펌핑을 방지한다.
  const NORM_TARGET_RMS = 0.12; // 목표 RMS(대략 -18 dBFS 부근)
  const NORM_MAX_GAIN = 4; // 과증폭 방지 상한
  const NORM_MIN_GAIN = 0.25;
  const NORM_SMOOTH = 0.6; // setTargetAtTime 시간상수(초) — 클수록 더 천천히

  function startNormalizerLoop() {
    stopNormalizerLoop();
    // 노멀라이저가 꺼져 있으면 루프를 아예 돌리지 않는다(믹서만 켜도 노멀라이저 미사용
    // 프리셋에서 60fps rAF 가 헛돌며 메인스레드/영상 렌더와 경쟁하던 부하 제거).
    // 노멀라이저를 켜면 applyState 가 이 함수를 다시 불러 루프를 시작한다.
    if (!audio.connected || !state.normalizer?.enabled) return;
    const buf = new Float32Array(audio.analyser.fftSize);
    // 백그라운드 탭에선 requestAnimationFrame 이 완전히 멈춰(계측: 최대 19초 정지) 노멀라이저
    // 게인이 '멈추기 직전 낮은 값'에 얼어붙어 소리가 절반으로 줄었다(탭 전환 시 소리 작아짐
    // 의 실제 원인). setInterval 은 백그라운드에서도 계속 돌아 게인이 얼지 않는다. 노멀라이저
    // 는 느린 스무딩이라 100ms 간격으로 충분하다.
    const NORM_INTERVAL_MS = 100;
    const step = () => {
      if (!audio.connected || !state.normalizer?.enabled) {
        stopNormalizerLoop(); // 내부에서 게인 1 복귀 + 타이머 정리
        return;
      }
      if (
        !audio.video?.isConnected || audio.video.paused || audio.video.ended ||
        audio.ctx?.state !== "running"
      ) return;
      audio.analyser.getFloatTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
      const rms = Math.sqrt(sum / buf.length);
      if (rms > 0.0008) {
        // 무음 구간은 건드리지 않음(노이즈 과증폭 방지)
        const target = state.normalizer.target ?? NORM_TARGET_RMS;
        let desired = target / rms;
        desired = Math.min(NORM_MAX_GAIN, Math.max(NORM_MIN_GAIN, desired));
        audio.normGain.gain.setTargetAtTime(
          desired,
          audio.ctx.currentTime,
          NORM_SMOOTH,
        );
      }
    };
    audio.normTimer = setInterval(step, NORM_INTERVAL_MS);
  }

  function stopNormalizerLoop() {
    if (audio.normTimer) {
      clearInterval(audio.normTimer);
      audio.normTimer = 0;
    }
    // applyState 가 부를 때마다 오디오 파라미터 이벤트를 예약하지 않도록,
    // 이미 1배면 건너뛴다(멱등).
    if (audio.normGain && audio.ctx && audio.normGain.gain.value !== 1) {
      try {
        audio.normGain.gain.setTargetAtTime(1, audio.ctx.currentTime, 0.1);
      } catch {}
    }
  }

  // 탭이 백그라운드로 가거나(다른 탭/최소화) 창이 포커스를 잃으면(alt+tab) 브라우저가
  // requestAnimationFrame 을 throttle/정지시켜 노멀라이저 루프가 멈춘다. 이때 normGain 은
  // '멈추기 직전 마지막 보정값'에 고정되는데, 그 값은 그 순간 소리에 맞는 올바른 보정이라
  // 그대로 두면 소리 크기가 유지된다. (계측 결과: 조용한 구간이면 normGain 이 최대 4배까지
  // 증폭 중이었고, 이를 억지로 1로 되돌리면 오히려 소리가 확 작아졌다 — '소리 작아짐'의
  // 실제 원인은 백그라운드에서 normGain 을 1로 리셋하던 로직 자체였다.) 따라서 백그라운드/
  // blur 시엔 normGain 을 건드리지 않는다. 복귀 시엔 ctx 가 suspend 됐으면 재개만 하고,
  // 루프는 rAF 가 자연히 재개돼 이어서 조정한다.
  function resumeAudioForForeground() {
    if (!audio.connected || !audio.ctx) return;
    if (audio.ctx.state !== "running") {
      audio.ctx.resume().catch(() => {});
    }
  }
  function recoverMixerForForeground() {
    if (document.hidden) {
      stopMixerObserver();
      stopSeekBarRender();
      return;
    }
    startMixerObserver();
    resumeAudioForForeground();
    if (isClipEditorContext()) return;
    // 치즈나우 같은 외부 확장이 백그라운드 탭을 만든 경우, 숨겨진 동안 플레이어가
    // 완성돼도 MutationObserver tick은 건너뛴다. 가시화 시 전체 보정과 자동 활성화를
    // 즉시 다시 실행해 다음 DOM 변이를 기다리지 않게 한다.
    forceFullTick = true;
    tick();
    bindVideoAutoEnable();
    maybeAutoEnableMixer();
    startSeekBarRender();
  }
  document.addEventListener("visibilitychange", recoverMixerForForeground);
  window.addEventListener("pageshow", recoverMixerForForeground);
  window.addEventListener("focus", resumeAudioForForeground);

  // state.eqByMode 를 안전하게 읽는다(예전 저장값에는 없다).
  // EQ 10칸이 모두 숫자인가(저장값·불러온 값 검사).
  function validEqArray(values) {
    return Array.isArray(values) && values.length === 10 && values.every((v) => Number.isFinite(Number(v)));
  }

  function eqBucket(target, mode) {
    if (!target.eqByMode || typeof target.eqByMode !== "object") {
      target.eqByMode = {};
    }
    const key = normalizeEqBandMode(mode);
    // ⚠ 비었거나 길이가 틀린 칸도 기본값으로 바꾼다(빈 칸을 그대로 쓰면 EQ 가 NaN 으로 보였다).
    if (!validEqArray(target.eqByMode[key])) {
      target.eqByMode[key] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    }
    return target.eqByMode[key];
  }

  // 지금 EQ 가 '고른 프리셋 그대로'이면, 그 프리셋의 새 배치 값을 돌려준다.
  // 값을 직접 만진 상태(presetDirty)면 null — 사용자가 맞춘 값을 덮으면 안 된다.
  // ⚠ 커스텀 프리셋은 eqType 기준으로 변환한다(내장은 배치별 전용 값이 있다).
  function presetEqForMode(mode) {
    if (presetDirty) return null;
    const key = state.preset;
    if (!key || key === "custom") return null;
    const previous = eqBandMode;
    // '기본' 칩이 커스텀으로 대체돼 있으면 그 커스텀이 실제 출처다.
    const replaced = key === "default" ? effectiveDefaultCustom() : null;
    const builtIn = replaced ? null : PRESETS[key];
    if (builtIn) {
      // 지금 값이 이 프리셋 그대로일 때만 새 배치 값으로 갈아 끼운다.
      return sameEq(state.eq, builtInPresetEq(builtIn, previous))
        ? builtInPresetEq(builtIn, mode)
        : null;
    }
    const custom =
      replaced ||
      normalizeCustomPresets(state.customPresets).find((p) => p.id === key);
    if (!custom) return null;
    const base = cloneMixerSnapshot(custom.snapshot).eq;
    const here = convertEqBetweenModes(base, custom.eqType, previous);
    if (!sameEq(state.eq, here)) return null;
    return convertEqBetweenModes(base, custom.eqType, mode);
  }

  function sameEq(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b)) return false;
    return (
      a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 0.05)
    );
  }

  // EQ 대역 모드 변경. 지금 값을 원래 모드 칸에 넣어 두고 새 모드 값을 꺼내 쓴다.
  // ⚠ 필터의 frequency 는 생성 시점 값이라 그냥 두면 예전 주파수로 남는다. 이미
  //   연결돼 있으면 각 필터의 frequency 를 새 대역으로 다시 써 준다.
  function applyEqBandMode(next) {
    const mode = normalizeEqBandMode(next);
    if (mode === eqBandMode) return false;
    // 직접 조절한 값이 없으면 선택한 프리셋의 새 대역 값을 사용한다.
    const fromPreset = presetEqForMode(mode);
    eqBucket(state, eqBandMode).splice(0, 10, ...state.eq);
    eqBandMode = mode;
    state.eq = fromPreset || [...eqBucket(state, mode)];
    if (fromPreset) eqBucket(state, mode).splice(0, 10, ...fromPreset);
    const bands = currentEqBands();
    if (audio.connected) {
      audio.eqFilters.forEach((filter, i) => {
        if (filter && Number.isFinite(bands[i])) {
          filter.frequency.value = bands[i];
        }
      });
    }
    applyState();
    return true;
  }

  function applyState() {
    if (!audio.connected) return;
    audio.masterGain.gain.value = state.gain;
    state.eq.forEach((db, i) => {
      if (audio.eqFilters[i]) audio.eqFilters[i].gain.value = db;
    });
    const c = state.comp;
    // 컴프레서 OFF면 사실상 무압축(threshold 0, ratio 1)
    audio.comp.threshold.value = c.enabled ? c.threshold : 0;
    audio.comp.knee.value = c.knee;
    audio.comp.ratio.value = c.enabled ? c.ratio : 1;
    audio.comp.attack.value = c.attack;
    audio.comp.release.value = c.release;
    // Makeup gain: 컴프로 줄어든 음량을 컴프 뒤(outputGain)에서 보정. dB→배율.
    // 컴프 OFF면 보정하지 않는다(1배).
    const makeupDb = c.enabled ? (c.makeup ?? 0) : 0;
    audio.outputGain.gain.value = Math.pow(10, makeupDb / 20);
    audio.limiter.threshold.value = state.limiter.enabled
      ? state.limiter.threshold
      : 0;
    audio.limiter.ratio.value = state.limiter.enabled ? 20 : 1;
    // 노멀라이저 on/off 에 맞춰 분석 루프를 시작/정지(꺼지면 rAF 부하 0).
    // ⚠ 끌 때는 타이머 유무와 상관없이 정리한다. 예전엔 normTimer 가 있을 때만
    //   stopNormalizerLoop 을 불렀는데, 루프가 이미 멈춘 뒤(그래프 재구성·탭 전환 등)
    //   normGain 에는 마지막 보정값이 남아 있다. 그 상태로 노멀라이저를 끈 프리셋을
    //   적용하면 최대 -12dB(NORM_MIN_GAIN 0.25)가 계속 걸려 소리가 작게 들렸다.
    if (state.normalizer?.enabled) {
      if (!audio.normTimer) startNormalizerLoop();
    } else {
      stopNormalizerLoop();
    }
  }

  function setEnabled(enabled) {
    state.enabled = enabled;
    if (currentPageKey) {
      if (enabled) tabEnabledPageKeys.add(currentPageKey);
      else tabEnabledPageKeys.delete(currentPageKey);
    }
    if (enabled) {
      graphConflict = false;
      clearGraphRetryBlock();
      const video = findVideo();
      if (!video) {
        state.enabled = false;
        if (currentPageKey) tabEnabledPageKeys.delete(currentPageKey);
        syncUI();
        return;
      }
      // buildGraph 실패(충돌) 시 handleGraphBuildFailure가 enabled를 다시 false로
      // 되돌리고 graphConflict를 세운다.
      buildGraph(video);
    } else {
      teardownGraph();
    }
    saveState();
    syncUI();
  }

  function applyMixerPowerUserIntent(enabled, confirmed = false) {
    if (!stateLoaded) return "not-ready";
    if (!enabled && mixerAlwaysOn && !confirmed) return "confirmation-required";
    if (enabled && graphConflict) return "graph-conflict";
    if (enabled && !findVideo()) return "no-video";
    if (mixerDefaultOn && !mixerAlwaysOn) {
      mixerDefaultOffThisPage = !enabled;
    } else {
      state.userDisabled = !enabled;
    }
    setEnabled(enabled);
    saveState({ userIntent: true });
    if (enabled && (!state.enabled || !audio.connected || audio.ctx?.state === "suspended")) {
      return graphConflict ? "graph-conflict" : "interaction-required";
    }
    return null;
  }

  function ensureEnabledGraph() {
    if (!state.enabled) return;
    const video = findVideo();
    if (!video) return;
    // 이미 연결돼 있어도, 화면의 video가 우리가 연결한 video와 '다르면' 재연결한다.
    // PIP(미니플레이어) 전환·플레이어 재렌더로 video 요소가 교체되면 audio.connected는
    // true인데 그래프는 옛 video에 붙어 있어 소리에 효과가 안 걸린다(클릭해야 재적용
    // 되던 원인). video가 바뀌었으면 teardown 후 새 video로 다시 잇는다.
    if (audio.connected) {
      if (audio.video === video) {
        // 같은 video인데 컨텍스트가 멈춰 있으면(PIP 전환 등) 재개 시도.
        if (audio.ctx && audio.ctx.state !== "running") {
          audio.ctx.resume().catch(() => {});
        }
        return;
      }
      teardownGraph(); // 옛 video 그래프 정리 → 아래에서 새로 연결
    }
    // buildGraph가 성공했을 때만 syncUI한다. 실패(사용자 활성화 없음/재시도 차단/충돌)
    // 시 syncUI가 DOM을 건드리면 전역 MutationObserver→tick→ensureEnabledGraph가
    // 다시 돌며 무한루프가 된다(audio.connected는 계속 false이므로 매번 재진입).
    if (buildGraph(video)) syncUI();
  }

  // 프리셋 선택/값 조정 시 믹서가 꺼져 있어도 자동으로 켠다(꺼진 상태에선 applyState가
  // audio.connected=false라 값이 실제로 반영되지 않으므로). buildGraph가 충돌 등으로
  // 실패하면 setEnabled가 enabled를 다시 false로 되돌린다.
  function ensureMixerEnabled() {
    if (state.enabled && audio.connected) return;
    setEnabled(true);
  }

  // '항상 켜기'가 켜져 있고 첫 사용자 제스처가 있었으면 믹서를 자동 활성화한다.
  // 충돌(graphConflict)/믹서 숨김(featureFlags.audioMixer)/이미 켜짐/video 미준비
  // 시엔 시도하지 않는다. 충돌이면 setEnabled→buildGraph 실패가 graphConflict를
  // 세워 재시도가 멈추므로 무한 루프가 되지 않는다.
  function maybeAutoEnableMixer() {
    if (mixerPreemptActive()) {
      maybeEnableMixerPreempt();
      return;
    }
    if (!mixerAlwaysOn && !mixerDefaultOn) return;
    if (!userGestureSeen) return; // 제스처 전엔 대기
    if (!stateLoaded) return; // 저장 프리셋 로드 전엔 대기(기본 프리셋 오활성 방지)
    // 이번 페이지에서 직접 껐으면 다시 켜지 않는다(세션 한정, 저장 안 함).
    if (mixerDefaultOffThisPage) return;
    // ⚠ 저장된 채널 제외(userDisabled)는 '항상 켜기'의 장치다. '기본 켜짐'만
    //   켜진 경우에는 매번 켜진 채로 시작해야 해서 예전 기록으로 막지 않는다.
    //   둘 다 켜져 있으면 더 엄격한 '항상 켜기' 규칙을 따른다(제외를 존중).
    if (state.userDisabled && (mixerAlwaysOn || !mixerDefaultOn)) return;
    if (featureFlags.audioMixer) return; // 믹서 기능 숨김 상태면 자동 활성 안 함
    if (graphConflict) return; // 이미 충돌 판정 → 재시도 금지
    if (state.enabled && audio.connected) return; // 이미 동작 중
    if (!isElementRendered(findVideo())) return; // video 준비 전이면 다음 기회
    setEnabled(true);
  }

  // 충돌 뒤 새로고침한 페이지: 사용자가 켜려던 믹서이므로 자동 활성화 설정·채널 제외와 관계없이 켠다.
  // 연결됐거나 다시 충돌하면 한 번으로 끝낸다(일시 실패면 다음 제스처에 다시).
  function maybeEnableMixerPreempt() {
    if (!userGestureSeen || !stateLoaded) return;
    if (featureFlags.audioMixer) return;
    if (state.enabled && audio.connected) {
      mixerPreemptPageKey = "";
      return;
    }
    if (!isElementRendered(findVideo())) return;
    setEnabled(true);
    if (audio.connected || graphConflict) mixerPreemptPageKey = "";
  }

  // 충돌 안내: 처음이면 '새로고침 후 다시 시도'(멀티뷰 칸 안에서는 칸만 새로고침할 수 없어 빼고),
  // 이미 다시 시도했는데도 충돌이면 상대 확장이 페이지를 열 때 바로 연결하는 경우라 끄는 방법만 안내한다.
  function renderGraphConflictNotice() {
    if (mixerConflictRetried()) {
      return `<p class="cheese-mixer-conflict">새로고침해도 다른 확장 프로그램이 이 영상의 오디오를 먼저 연결했습니다. 그 확장은 페이지를 열 때 바로 오디오를 연결하는 것으로 보입니다. 치지직에서 그 확장을 끄거나(확장 프로그램 관리 → 사이트 액세스) 그 확장의 오디오 기능을 끈 뒤 새로고침해 주세요.</p>`;
    }
    const retry = multiviewSlotId ? "" :
      `<button type="button" class="cheese-mixer-conflict-retry" data-action="conflict-reload">새로고침 후 다시 시도</button>`;
    return `<div class="cheese-mixer-conflict"><p>다른 확장 프로그램이 이 영상의 오디오를 먼저 연결해 오디오 믹서를 켤 수 없습니다.${retry ? " 새로고침하면 믹서가 먼저 연결을 시도합니다(이 영상에서 한 번)." : " 그 확장을 끄거나 오디오 기능을 끈 뒤 새로고침해 주세요."}</p>${retry}</div>`;
  }

  function applyPreset(key) {
    const p = PRESETS[key];
    if (!p) return;
    stopLiveEdit();
    // '기본' 칩이 커스텀으로 대체돼 있으면(defaultCustomId), 그 커스텀 스냅샷을 적용한다.
    // preset 키는 "default"로 두어 칩 활성/라벨이 '기본'에 머물게 한다.
    if (key === "default") {
      const custom = effectiveDefaultCustom();
      if (custom) {
        ensureMixerEnabled();
        state.preset = "default";
        const snapshot = cloneMixerSnapshot(custom.snapshot);
        state.gain = snapshot.gain;
        state.eq =
          custom.eqType === eqBandMode
            ? snapshot.eq
            : convertEqBetweenModes(snapshot.eq, custom.eqType, eqBandMode);
        state.comp = snapshot.comp;
        state.limiter = snapshot.limiter;
        state.normalizer = snapshot.normalizer;
        clearPresetDirty();
        state.userPickedPreset = true; // 사용자가 직접 고름
        state.userPickedGain = false;
        channelBaseState = snapshotChannelPreset(); // 사용자 선택 → 채널 원본 갱신
        applyGlobalGainDefault(channelBaseState.gain);
        applyState();
        nextSaveIsUserEdit = true; // 커스텀 프리셋을 직접 고름
        saveState();
        syncUI();
        return;
      }
    }
    ensureMixerEnabled();
    state.preset = key;
    // builtInPresetSnapshot과 같은 정규화로 적용해 '동일여부 비교'와 어긋나지 않게 한다.
    const snapshot = builtInPresetSnapshot(p);
    state.gain = snapshot.gain;
    state.eq = snapshot.eq;
    state.comp = snapshot.comp;
    state.normalizer = snapshot.normalizer;
    state.limiter = snapshot.limiter;
    clearPresetDirty();
    // 사용자가 직접 프리셋을 골랐으므로 채널의 '원래 선택'을 이 값으로 갱신하고
    // userPickedPreset을 세운다(전역 기본값이 켜져 있어도, 이 선택이 채널 저장·전역
    // 해제 시 복원값이 되고, '직접 선택 우선' 모드에선 재진입 시 이 값이 적용되게).
    state.userPickedPreset = true;
    state.userPickedGain = false;
    channelBaseState = snapshotChannelPreset();
    applyGlobalGainDefault(channelBaseState.gain);
    applyState();
    // 프리셋을 직접 고른 것도 '사용자 조절' 이다(기본 프리셋으로 되돌린 것 포함).
    nextSaveIsUserEdit = true;
    saveState();
    syncUI();
  }

  // '기본' 칩을 대체하는 커스텀 프리셋 객체(유효할 때만). 없으면 null → PRESETS.default.
  function effectiveDefaultCustom() {
    const id = String(state.defaultCustomId || "");
    if (!id) return null;
    return (
      normalizeCustomPresets(state.customPresets).find((p) => p.id === id) ||
      null
    );
  }

  // '기본' 프리셋 칩에 표시할 라벨. 커스텀으로 대체됐으면 "기본 (이름)".
  function defaultPresetLabel() {
    const custom = effectiveDefaultCustom();
    return custom
      ? `${PRESETS.default.label} (${custom.name})`
      : PRESETS.default.label;
  }

  function normalizeGlobalDefaultPreset(value) {
    const config = value && typeof value === "object" ? value : {};
    return {
      enabled: config.enabled === true,
      preset: String(config.preset || "default"),
    };
  }

  function normalizeGlobalGainDefault(value) {
    const config = value && typeof value === "object" ? value : {};
    const gain = Number(config.gain);
    return {
      enabled: config.enabled === true,
      gain: Number.isFinite(gain) ? Math.min(3, Math.max(0, gain)) : 1,
    };
  }

  function customPresetById(id) {
    return (
      normalizeCustomPresets(state.customPresets).find((p) => p.id === id) ||
      null
    );
  }

  function snapshotForPresetKey(key) {
    if (!key || key === "custom") return null;
    if (PRESETS[key]) {
      if (key === "default") {
        const custom = effectiveDefaultCustom();
        if (custom) return cloneMixerSnapshot(custom.snapshot);
      }
      return builtInPresetSnapshot(PRESETS[key]);
    }
    const custom = customPresetById(key);
    return custom ? cloneMixerSnapshot(custom.snapshot) : null;
  }

  function applySnapshotToState(key, snapshot) {
    if (!snapshot) return false;
    state.preset = key;
    state.gain = snapshot.gain;
    state.eq = [...snapshot.eq];
    state.comp = { ...snapshot.comp };
    state.limiter = { ...snapshot.limiter };
    state.normalizer = { ...snapshot.normalizer };
    clearPresetDirty();
    return true;
  }

  function applyGlobalDefaultPreset() {
    if (!globalDefaultPreset.enabled) return false;
    const key = globalDefaultPreset.preset || "default";
    const snapshot = snapshotForPresetKey(key);
    if (!snapshot) return false;
    return applySnapshotToState(key, snapshot);
  }

  function applyGlobalGainDefault(channelGain = state.gain) {
    if (!globalGainDefault.enabled) return false;
    const useChannelGain =
      globalGainDefaultMode === "channel" && state.userPickedGain === true;
    const requestedGain = Number(
      useChannelGain ? channelGain : globalGainDefault.gain,
    );
    // feature-flags보다 저장 상태가 먼저 도착할 수 있다. 이때 기본 상한(200%)으로
    // 250~300% 값을 성급히 줄이지 않고, 실제 범위를 받은 updateGainRange가 정리한다.
    const nextGain = gainRangeReceived
      ? quantizeGain(requestedGain)
      : Math.round((Number.isFinite(requestedGain) ? requestedGain : 1) * 100) /
        100;
    if (state.gain === nextGain) return false;
    state.gain = nextGain;
    return true;
  }

  // 전역 프리셋과 전역 게인은 서로 독립된 설정이다. 프리셋 적용이 게인도 포함하므로
  // 프리셋을 먼저 적용한 뒤 게인 정책을 마지막에 적용한다. '직접 조절 우선'일 때는
  // 전역 프리셋 적용 전의 채널 게인을 복원한다.
  function applyConfiguredGlobalDefaults() {
    const channelGain = Number(channelBaseState?.gain ?? state.gain);
    let changed = false;
    const useChannelPreset =
      globalDefaultMode === "channel" && state.userPickedPreset === true;
    if (!useChannelPreset) changed = applyGlobalDefaultPreset() || changed;
    changed = applyGlobalGainDefault(channelGain) || changed;
    return changed;
  }

  // 기본값 등록/해제.
  function setDefaultCustomPreset(id) {
    const exists = normalizeCustomPresets(state.customPresets).some(
      (p) => p.id === id,
    );
    if (!exists) return;
    state.defaultCustomId = id;
    saveState({ forcePresets: true });
    refreshPanelContent();
  }

  function unsetDefaultCustomPreset() {
    if (!state.defaultCustomId) return;
    state.defaultCustomId = "";
    saveState({ forcePresets: true });
    refreshPanelContent();
  }

  // head의 "초기화": 값 조정 전에 적용돼 있던 프리셋 값으로 되돌린다.
  // dirtyFromKey가 내장 키면 applyPreset, 커스텀 id면 applyCustomPreset이
  // 스냅샷을 다시 적용하고 dirty를 해제한다.
  function resetToBasePreset() {
    if (!presetDirty || !dirtyFromKey) return;
    const key = dirtyFromKey;
    if (PRESETS[key]) {
      applyPreset(key);
    } else if (isRealPreset(key)) {
      applyCustomPreset(key);
    } else {
      return; // 원본 프리셋이 사라짐(삭제 등) → 아무 것도 하지 않음
    }
    // 현재 보고 있는 탭(고급/전문가)을 유지해 되돌려진 값이 슬라이더에 바로 보이게 한다.
    refreshPanelContent();
  }

  function readFiniteNumber(value, fallback) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }

  function normalizePresetLimiter(limiter, fallback) {
    if (limiter === false) {
      return { ...fallback, enabled: false };
    }
    if (typeof limiter === "number") {
      return {
        ...fallback,
        enabled: true,
        threshold: readFiniteNumber(limiter, fallback.threshold),
      };
    }
    if (limiter && typeof limiter === "object") {
      return {
        ...fallback,
        enabled:
          typeof limiter.enabled === "boolean"
            ? limiter.enabled
            : fallback.enabled,
        threshold: readFiniteNumber(limiter.threshold, fallback.threshold),
      };
    }
    return { ...fallback };
  }

  // state.preset이 실제 프리셋(내장 키 또는 커스텀 id)인지. "custom"/빈 값은
  // '아무 프리셋도 아님'을 뜻한다.
  function isRealPreset(key) {
    if (!key || key === "custom") return false;
    if (PRESETS[key]) return true;
    return normalizeCustomPresets(state.customPresets).some(
      (preset) => preset.id === key,
    );
  }

  // 프리셋 키(내장 라벨 또는 커스텀 id) → 표시 이름. 없으면 빈 문자열.
  function presetDisplayName(key) {
    if (!key || key === "custom") return "";
    if (PRESETS[key]) return PRESETS[key].label;
    const custom = normalizeCustomPresets(state.customPresets).find(
      (preset) => preset.id === key,
    );
    return custom ? custom.name : "";
  }

  // 슬라이더/EQ/토글 수정으로 프리셋에서 벗어날 때 호출. 직전이 실제 프리셋이면
  // dirty로 표시해 head에 "프리셋 추가" 버튼을 띄운다.
  function enterCustomFromEdit() {
    // 꺼진 상태에서 값을 조정하면 자동으로 켠다(꺼져 있으면 applyState가
    // audio.connected=false라 조정값이 실제로 반영되지 않으므로).
    ensureMixerEnabled();
    // 바로 고치는 중인 내 프리셋이면 그 프리셋에 담고 끝(벗어난 상태로 만들지 않는다).
    if (writeLiveEdit()) return;
    if (isRealPreset(state.preset)) {
      presetDirty = true;
      // 수정 전 프리셋 키/이름을 보관(state.preset이 곧 "custom"으로 덮인다).
      // 단, 이미 dirty라면 첫 수정 때 잡아둔 원본을 유지한다(state.preset은 이미
      // "custom"이라 여기 들어오지 않지만, 방어적으로).
      dirtyFromKey = state.preset;
      dirtyFromName = presetDisplayName(state.preset);
    }
    // 저장 mode 판정: 전문가 탭에서 수정한 적이 한 번이라도 있으면 expert로
    // 승격(sticky)하고, 그 외(고급에서만 수정)는 advanced로 둔다. dirtyMode는
    // 프리셋 적용/clear 시 advanced로 리셋된다.
    if (activeTab === "expert") dirtyMode = "expert";
    state.preset = "custom";
  }

  // 저장값의 dirtyFrom 으로 '수정된 프리셋' 상태를 복원한다.
  // 저장된 프리셋이 custom 이 아니거나 원본 키가 사라졌으면(커스텀 삭제 등) 복원하지
  // 않는다 — 그때는 종전대로 '사용자 설정'으로 보인다.
  function restoreDirtyFromSaved() {
    const from = String(state.dirtyFrom || "");
    delete state.dirtyFrom; // state 에 남겨 두면 스냅샷 비교에 섞인다
    if (state.preset !== "custom" || !from) {
      clearPresetDirty();
      return;
    }
    if (!isRealPreset(from)) {
      clearPresetDirty();
      return;
    }
    presetDirty = true;
    dirtyFromKey = from;
    dirtyFromName = presetDisplayName(from);
  }

  function clearPresetDirty() {
    presetDirty = false;
    dirtyFromName = "";
    dirtyFromKey = "";
    quickSaveOpen = false;
    dirtyMode = "advanced";
  }

  function createMixerSnapshot() {
    return {
      gain: state.gain,
      eq: [...state.eq],
      comp: { ...state.comp },
      limiter: { ...state.limiter },
      normalizer: { ...state.normalizer },
    };
  }

  // 내장 프리셋 정의(p) → 정규화된 믹서 스냅샷. applyPreset과 동일한 변환을 써서
  // '되돌리기/동일여부 비교'가 실제 적용값과 정확히 일치하게 한다.
  // 내장 프리셋은 배치별 값을 각각 손으로 맞춰 두었다(eq = chzzk, eqIso = ISO).
  // ⚠ 보간으로 옮기면 의도가 흐려진다. 예컨대 '노래 방송'은 보컬 자리(1k 부근)를
  //   비워 두는 게 핵심인데, 보간하면 저역 강조가 125Hz 까지 번져 먹먹해진다.
  //   '값이 프리셋과 같은가' 비교도 이 함수를 거치므로 dirty 판정과 어긋나지 않는다.
  // ⚠ eqIso 가 없는 프리셋(나중에 추가된 것 등)은 보간으로 대신한다.
  function builtInPresetEq(p, mode = eqBandMode) {
    if (mode !== "iso") return [...p.eq];
    if (Array.isArray(p.eqIso) && p.eqIso.length === 10) return [...p.eqIso];
    return convertEqBetweenModes(p.eq, "chzzk", "iso");
  }

  function builtInPresetSnapshot(p) {
    const defaultState = DEFAULT_STATE();
    return cloneMixerSnapshot({
      gain: p.gain,
      eq: builtInPresetEq(p),
      comp: { ...p.comp },
      limiter: normalizePresetLimiter(p.limiter, defaultState.limiter),
      normalizer: {
        ...defaultState.normalizer,
        enabled: Boolean(p.normalizer),
        target: readFiniteNumber(p.targetLevel, defaultState.normalizer.target),
      },
    });
  }

  // dirtyFromKey가 가리키는 '값 조정 전 프리셋'의 스냅샷. 없으면 null.
  function baseSnapshotForDirty() {
    if (!dirtyFromKey) return null;
    if (PRESETS[dirtyFromKey])
      return builtInPresetSnapshot(PRESETS[dirtyFromKey]);
    const custom = normalizeCustomPresets(state.customPresets).find(
      (preset) => preset.id === dirtyFromKey,
    );
    return custom ? cloneMixerSnapshot(custom.snapshot) : null;
  }

  // 두 스냅샷이 (부동소수 오차 허용) 같은지. EQ 배열 + 중첩 객체까지 비교.
  function snapshotsEqual(a, b) {
    if (!a || !b) return false;
    const EPS = 1e-4;
    const numEq = (x, y) => Math.abs((x ?? 0) - (y ?? 0)) <= EPS;
    if (!numEq(a.gain, b.gain)) return false;
    if (!Array.isArray(a.eq) || !Array.isArray(b.eq)) return false;
    if (a.eq.length !== b.eq.length) return false;
    for (let i = 0; i < a.eq.length; i++) {
      if (!numEq(a.eq[i], b.eq[i])) return false;
    }
    const objEq = (oa, ob) => {
      const keys = new Set([
        ...Object.keys(oa || {}),
        ...Object.keys(ob || {}),
      ]);
      for (const k of keys) {
        const va = oa?.[k];
        const vb = ob?.[k];
        if (typeof va === "boolean" || typeof vb === "boolean") {
          if (Boolean(va) !== Boolean(vb)) return false;
        } else if (!numEq(va, vb)) {
          return false;
        }
      }
      return true;
    };
    return (
      objEq(a.comp, b.comp) &&
      objEq(a.limiter, b.limiter) &&
      objEq(a.normalizer, b.normalizer)
    );
  }

  // 수정 후 호출: 현재 값이 '값 조정 전 프리셋'과 같아졌으면 dirty를 해제하고
  // state.preset을 그 프리셋으로 되돌린다(추가/초기화 버튼이 사라진다). 같지 않으면
  // 그대로 두고 false. 같아져서 정리했으면 true를 반환한다.
  // 원본 프리셋과 견줘 '게인만' 다른지. 게인을 원본 값으로 맞춘 사본과 비교해,
  // 나머지(EQ·컴프·리미터·노멀라이저)가 모두 같으면 게인만 바뀐 것이다.
  function isGainOnlyDirty() {
    if (!presetDirty || !dirtyFromKey) return false;
    const base = baseSnapshotForDirty();
    if (!base) return false;
    const current = createMixerSnapshot();
    if (current.gain === base.gain) return false; // 게인이 같으면 다른 곳이 바뀐 것
    return snapshotsEqual({ ...current, gain: base.gain }, base);
  }

  function reconcileDirtyAgainstBase() {
    if (!presetDirty || !dirtyFromKey) return false;
    const base = baseSnapshotForDirty();
    if (!base || !snapshotsEqual(createMixerSnapshot(), base)) return false;
    state.preset = dirtyFromKey;
    clearPresetDirty();
    return true;
  }

  function cloneMixerSnapshot(snapshot) {
    return {
      gain: Number.isFinite(snapshot?.gain) ? snapshot.gain : 1,
      eq: Array.isArray(snapshot?.eq)
        ? [...DEFAULT_STATE().eq].map((value, index) =>
            Number.isFinite(snapshot.eq[index]) ? snapshot.eq[index] : value,
          )
        : [...DEFAULT_STATE().eq],
      comp: { ...DEFAULT_STATE().comp, ...(snapshot?.comp || {}) },
      limiter: { ...DEFAULT_STATE().limiter, ...(snapshot?.limiter || {}) },
      normalizer: {
        ...DEFAULT_STATE().normalizer,
        ...(snapshot?.normalizer || {}),
      },
    };
  }

  function normalizeCustomPresets(value) {
    if (Array.isArray(value)) {
      return value.map(normalizeCustomPreset).filter(Boolean);
    }

    // 1.0.5 개발 중 잠깐 사용했던 advanced/expert 단일 슬롯 구조 마이그레이션.
    if (value && typeof value === "object") {
      return ["advanced", "expert"]
        .filter((mode) => value[mode])
        .map((mode) =>
          normalizeCustomPreset({
            id: createPresetId(),
            name: mode === "advanced" ? "고급 커스텀" : "전문가 커스텀",
            mode,
            snapshot: value[mode],
          }),
        )
        .filter(Boolean);
    }
    return [];
  }

  function normalizeCustomPreset(preset) {
    if (!preset || typeof preset !== "object") return null;
    const mode = preset.mode === "expert" ? "expert" : "advanced";
    const name = normalizePresetName(preset.name);
    if (!name) return null;
    return {
      id: String(preset.id || createPresetId()),
      name,
      mode,
      // 이 EQ 값이 어느 주파수 배치에서 만들어졌는지. 없으면 기존 배치로 본다
      // (이 필드가 생기기 전에 저장된 프리셋은 모두 chzzk 배치였다).
      eqType: normalizeEqBandMode(preset.eqType),
      snapshot: cloneMixerSnapshot(preset.snapshot || preset),
    };
  }

  // 다른 배치에서 만든 EQ 값을 지금 배치로 옮긴다. 주파수를 기준으로 삼아
  // 로그 주파수 축에서 선형 보간한다(사람이 듣는 간격에 가깝다).
  // ⚠ 값을 인덱스째로 옮기면 안 된다. 예컨대 8번은 chzzk 에서 14kHz(공기감)지만
  //   ISO 에서는 8kHz(치찰음)라 의도와 다른 대역이 올라간다.
  function convertEqBetweenModes(values, fromMode, toMode) {
    const from = EQ_BAND_SETS[normalizeEqBandMode(fromMode)];
    const to = EQ_BAND_SETS[normalizeEqBandMode(toMode)];
    const src = Array.isArray(values) ? values : [];
    if (from === to) return src.slice(0, 10);
    return to.map((freq) => {
      const x = Math.log2(freq);
      // 목표 주파수를 사이에 둔 두 원본 밴드를 찾는다.
      let hi = from.findIndex((f) => Math.log2(f) >= x);
      if (hi < 0) hi = from.length - 1; // 원본 최고음보다 위 → 마지막 값 유지
      if (hi === 0) return round1(Number(src[0]) || 0); // 최저음보다 아래
      const lo = hi - 1;
      const a = Math.log2(from[lo]);
      const b = Math.log2(from[hi]);
      const t = b === a ? 0 : (x - a) / (b - a);
      const va = Number(src[lo]) || 0;
      const vb = Number(src[hi]) || 0;
      return round1(va + (vb - va) * t);
    });
  }
  function round1(n) {
    return Math.round(n * 10) / 10;
  }

  function createPresetId() {
    return `custom-${Date.now().toString(36)}-${Math.random()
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
    return normalizeCustomPresets(state.customPresets).find((preset) => preset.id === dirtyFromKey) || null;
  }

  // 고급·전문가 표시는 고른 게 아니라 어디서 맞췄는지로 정한다(전문가 탭에서 만졌으면 전문가).
  function inferPresetMode(fallback = "advanced") {
    return dirtyMode === "expert" || activeTab === "expert" ? "expert" : fallback === "expert" ? "expert" : "advanced";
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
      mode: inferPresetMode(target?.mode),
      // 지금 배치를 함께 남긴다. 나중에 다른 배치에서 이 프리셋을 고르면
      // 주파수를 맞춰 옮겨 같은 음색으로 들리게 한다.
      eqType: eqBandMode,
      snapshot: createMixerSnapshot(),
    };
    const presets = normalizeCustomPresets(state.customPresets);
    const index = presets.findIndex((preset) => preset.id === nextPreset.id);
    if (index >= 0) presets[index] = nextPreset;
    else presets.push(nextPreset);
    state.customPresets = presets;
    state.preset = nextPreset.id;
    quickSaveOpen = false;
    clearPresetDirty();
    saveState({ forcePresets: true });
    // 저장된 프리셋이 적용된 상태로 표시 갱신(탭은 그대로 유지).
    refreshPanelContent();
  }

  // ── 바로 고치기 ──
  function liveEditPreset() {
    if (!liveEditId || state.preset !== liveEditId) return null;
    return normalizeCustomPresets(state.customPresets).find((preset) => preset.id === liveEditId) || null;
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
  // ⚠ 프리셋 목록 저장은 손을 뗀 뒤 한 번만 한다. 슬라이더를 움직일 때마다 목록을 저장하면 저장 알림이
  //   다시 들어와 값이 튈 수 있다(serializeState 의 forcePresets 주석과 같은 이유).
  function writeLiveEdit() {
    const target = liveEditPreset();
    if (!target) return false;
    const presets = normalizeCustomPresets(state.customPresets);
    const index = presets.findIndex((preset) => preset.id === target.id);
    presets[index] = {
      ...presets[index],
      mode: activeTab === "expert" ? "expert" : presets[index].mode,
      eqType: eqBandMode,
      snapshot: createMixerSnapshot(),
    };
    state.customPresets = presets;
    clearTimeout(liveSaveTimer);
    liveSaveTimer = window.setTimeout(flushLivePresetSave, 600);
    return true;
  }

  // 내장 프리셋 '복제': 그 값을 '○○+'로 내 프리셋에 넣고 바로 고칠 수 있게 고급 탭을 연다.
  function duplicateBuiltInPreset(key) {
    const p = PRESETS[key];
    if (!p) return;
    const custom = key === "default" ? effectiveDefaultCustom() : null;
    const label = key === "default" ? defaultPresetLabel() : p.label;
    const preset = {
      id: createPresetId(),
      name: uniquePresetName(label, "+"),
      mode: custom?.mode === "expert" ? "expert" : "advanced",
      eqType: custom ? custom.eqType : eqBandMode,
      snapshot: custom ? cloneMixerSnapshot(custom.snapshot) : builtInPresetSnapshot(p),
    };
    stopLiveEdit();
    state.customPresets = [...normalizeCustomPresets(state.customPresets), preset];
    applyCustomPreset(preset.id); // 적용·저장
    saveState({ forcePresets: true });
    liveEditId = preset.id;
    activeTab = "advanced";
    refreshPanelContent();
  }

  // 이름 바꾸기 창의 '값 고치기': 그 프리셋을 적용하고 바로 고치기를 시작한다.
  function startLiveEditOf(id) {
    const preset = normalizeCustomPresets(state.customPresets).find((item) => item.id === id);
    if (!preset) return;
    if (liveEditId !== id) stopLiveEdit();
    applyCustomPreset(id);
    liveEditId = id;
    activeTab = preset.mode === "expert" ? "expert" : "advanced";
    refreshPanelContent();
  }

  function applyCustomPreset(id, options = {}) {
    const saved = normalizeCustomPresets(state.customPresets).find(
      (preset) => preset.id === id,
    );
    if (!saved) return;
    if (liveEditId && liveEditId !== id) stopLiveEdit();
    // 편집 미리보기(keepDraft)가 아닌 실제 선택일 때만 자동으로 켠다.
    if (!options.keepDraft) ensureMixerEnabled();
    const snapshot = cloneMixerSnapshot(saved.snapshot);
    state.gain = snapshot.gain;
    // 다른 배치에서 만든 프리셋이면 주파수를 맞춰 옮긴다(같은 음색 의도 유지).
    state.eq =
      saved.eqType === eqBandMode
        ? snapshot.eq
        : convertEqBetweenModes(snapshot.eq, saved.eqType, eqBandMode);
    state.comp = snapshot.comp;
    state.limiter = snapshot.limiter;
    state.normalizer = snapshot.normalizer;
    state.preset = saved.id;
    clearPresetDirty();
    if (!options.keepDraft) {
      state.userPickedPreset = true;
      state.userPickedGain = false;
      channelBaseState = snapshotChannelPreset();
      applyGlobalGainDefault(channelBaseState.gain);
    }
    applyState();
    if (!options.keepDraft) {
      nextSaveIsUserEdit = true; // 저장해 둔 커스텀을 직접 적용함
      saveState();
    }
    syncUI();
  }

  function deleteCustomPreset(id) {
    state.customPresets = normalizeCustomPresets(state.customPresets).filter(
      (preset) => preset.id !== id,
    );
    const wasActive = state.preset === id;
    // 기본값으로 등록돼 있던 커스텀이 삭제되면 원래 기본(PRESETS.default)으로 복귀.
    const wasDefault = state.defaultCustomId === id;
    if (wasDefault) state.defaultCustomId = "";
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
    // 삭제는 항상 customPresets 를 저장(applyPreset 의 저장은 forcePresets 가 아니므로).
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

  // ── 커스텀 프리셋 내보내기/불러오기 ─────────────────────────────────────
  function openCustomExport() {
    customImportOpen = false;
    customDialog = null;
    customShareMsg = null;
    // 기본으로 전부 선택해 둔다(공유 흐름에서 흔한 케이스).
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
    // 안내 메시지는 선택이 바뀌면 지운다(복사 카운트만 갱신).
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

  // 선택한 프리셋을 공유용 JSON으로 직렬화. id는 빼고(불러올 때 새로 발급) name/mode/
  // snapshot만 담는다.
  function buildExportJson() {
    const selected = normalizeCustomPresets(state.customPresets).filter((p) =>
      customExportSelected.has(p.id),
    );
    return JSON.stringify(
      {
        type: PRESET_SHARE_TYPE,
        version: PRESET_SHARE_VERSION,
        presets: selected.map((p) => ({
          name: p.name,
          mode: p.mode,
          snapshot: p.snapshot,
        })),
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

  // 클립보드 복사(콘텐츠 스크립트 패턴과 동일: clipboard API → textarea+execCommand 폴백).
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

  // 붙여넣은 JSON을 검증해 유효한 프리셋만 커스텀에 추가한다.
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
    // 공유 봉투({type,version,presets}) 또는 프리셋 배열, 단일 프리셋 객체 모두 허용.
    let rawPresets;
    if (Array.isArray(parsed)) {
      rawPresets = parsed;
    } else if (parsed && Array.isArray(parsed.presets)) {
      if (parsed.type && parsed.type !== PRESET_SHARE_TYPE) {
        customShareMsg = {
          kind: "error",
          text: "오디오 믹서 프리셋 형식이 아니에요.",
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
    // normalizeCustomPreset이 검증·정규화·클램프까지 한다(유효치 않으면 null). id는
    // 충돌 방지를 위해 항상 새로 발급한다.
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

  // ── 설정 저장/복원 (content script에 위임) ───────────────────────────────
  // 채널id 확보 전에 사용자가 설정을 바꿨는지. true면 뒤늦게 도착한 저장 설정을
  // 로드해 현재 변경을 덮어쓰지 않는다.
  let pendingUserEdit = false;
  // 채널id는 확보됐지만 저장 설정을 아직 받기 전에 사용자가 값을 바꾼 경우. Firefox는
  // storage 응답이 상대적으로 늦을 수 있어, 뒤늦은 load 응답이 방금 조절한 게인/EQ를
  // 기본값으로 되돌리지 않도록 현재 값을 우선한다.
  let userEditedDuringLoad = false;
  const STATE_SAVE_DEBOUNCE_MS = 120;
  let stateSaveTimer = 0;
  let pendingStateSave = null;

  function flushPendingStateSave() {
    clearTimeout(stateSaveTimer);
    stateSaveTimer = 0;
    const packet = pendingStateSave;
    pendingStateSave = null;
    if (!packet) return;
    window.postMessage(packet, BRIDGE_ORIGIN);
  }

  // forcePresets: 사용자가 커스텀 프리셋을 직접 추가/수정/삭제한 저장(반드시 전역
  // customPresets/defaultCustomId를 함께 저장). 일반 채널 설정 저장에는 전역값을 싣지 않는다.
  function saveState(opts) {
    queueMultiviewMixerState();
    // ⚠ 판정을 '가장 먼저' 한다. 예전에는 함수 첫 줄에서 무조건
    //   pendingUserEdit / userEditedDuringLoad 를 세웠는데, 저장은 사용자 조작이
    //   아닌 경로에서도 불린다(EQ 대역 동기화·자동 켜기·그래프 실패 등).
    //   그 바람에 손댄 적 없는데도 '로드 중 사용자가 고쳤다' 로 잡혀, 늦게 도착한
    //   load 에서 전역 기본 프리셋이 통째로 건너뛰어졌다(실측으로 재현).
    //
    //   세 가지를 구분한다.
    //     userEdit   DSP 값을 직접 만졌다(프리셋 선택 포함)
    //     userIntent 값은 아니지만 남겨야 할 사용자 의사(opt-out·커스텀 편집)
    //     그 밖       시스템 동기화 — 어느 표시도 세우지 않는다
    //
    //   ⚠ 표시는 어느 경로로 빠져나가든 여기서 내린다(다음 저장에 샌다).
    const userEdit = nextSaveIsUserEdit || opts?.userEdit === true;
    nextSaveIsUserEdit = false;
    const userIntent =
      userEdit || opts?.userIntent === true || opts?.forcePresets === true;

    if (!currentMediaId) {
      // 채널id 확보 전 변경 — 확보되면 그때 저장한다.
      // ⚠ 시스템 동기화는 남기지 않는다. 남기면 채널이 잡힌 뒤 강제 저장이 돌아
      //   userEditedDuringLoad 까지 오염된다.
      if (userIntent) pendingUserEdit = true;
      return;
    }
    // 로드가 늦는 동안 '사용자가' 바꾼 것만 늦은 응답보다 우선한다.
    if (!stateLoaded && userIntent) userEditedDuringLoad = true;
    // ⚠ 채널 간 공유 스냅샷은 '사용자가 DSP 값을 실제로 조절했을 때' 만 갱신한다.
    //   저장 복원·전역 기본값 적용·EQ 모드 이행·켜기/끄기 같은 저장은 제외한다.
    //   자동 적용이 다시 스냅샷을 갱신하면 값이 순환하며 떠돈다.
    // ⚠ 물려받기만 한 채널에는 채널 저장값을 만들지 않는다. 켜기/끄기 같은 저장이
    //   audioMixer:<채널> 을 만들어 버리면, 다음 방문에 '저장값 있음' 으로 잡혀
    //   공유값 대신 전역 기본값이 적용된다(실제로 그래서 재방문이 깨졌다).
    //   DSP 를 직접 만진 경우에만 이 채널의 값으로 확정한다.
    // ⚠ 단 두 가지는 통과시킨다. 켜짐 여부와 무관하게 남겨야 하는 '의사'다.
    //    - userDisabled: 이 채널에서 믹서를 쓰지 않겠다는 opt-out
    //    - forcePresets: 커스텀 프리셋 추가/수정/삭제(전역 목록을 함께 저장)
    const mustSaveAnyway =
      opts?.forcePresets === true || state.userDisabled === true;
    if (mixerBaseSource === "shared" && !userEdit && !mustSaveAnyway) {
      return;
    }
    const packet = {
      source: "cheese-audio-mixer",
      type: "save",
      channelId: currentMediaId,
      state: serializeState(opts),
    };
    if (userEdit) {
      // ⚠ 직접 만진 순간부터 이 채널은 더 이상 '물려받은 채널' 이 아니다. 이 저장이
      //   곧 채널 저장값이 되므로, 이후 전역 기본값 정책도 기존 저장 채널과 똑같이
      //   동작해야 한다(공유 특례가 계속 붙어 있으면 안 된다).
      //   공유가 꺼져 있어도 이 전환은 해야 한다.
      setMixerBaseSource("saved");
      if (shareAcrossChannels) {
        packet.state.sharedSnapshot = buildSharedSnapshot();
        lastSharedSnapshot = packet.state.sharedSnapshot;
      }
    }
    pendingStateSave = packet;
    // 슬라이더 input마다 storage.set을 호출하면 Firefox에서 저장 알림과 IPC가 폭주한다.
    // 짧게 합쳐 마지막 값만 저장하되, 커스텀 프리셋 편집은 즉시 확정한다.
    if (opts?.forcePresets) {
      flushPendingStateSave();
      return;
    }
    clearTimeout(stateSaveTimer);
    stateSaveTimer = window.setTimeout(
      flushPendingStateSave,
      STATE_SAVE_DEBOUNCE_MS,
    );
  }

  // 현재 state에서 '채널이 저장할 프리셋/값' 부분만 스냅샷.
  function snapshotChannelPreset() {
    return {
      preset: state.preset,
      // ⚠ 값을 조금 만지면 state.preset 이 "custom" 으로 덮이는데, 예전엔 '무엇을
      //   수정한 것인지'를 메모리(dirtyFromKey)에만 두어 새로고침하면 사라졌다.
      //   그래서 게인만 바꿔도 다음 방문부터 툴팁이 '사용자 설정'으로만 나왔다.
      //   원본 프리셋 키를 함께 저장해 재방문에도 '수정된 노래 방송'을 유지한다.
      dirtyFrom: presetDirty ? dirtyFromKey || "" : "",
      gain: state.gain,
      eq: [...state.eq],
      comp: { ...state.comp },
      limiter: { ...state.limiter },
      normalizer: { ...state.normalizer },
    };
  }

  // 채널 간 공유용 스냅샷. 채널 저장 스냅샷에 '재현에 필요한 최소 metadata' 만 더한다.
  // ⚠ 켜짐 여부(enabled)·userDisabled·네이티브 볼륨은 담지 않는다. DSP 값만 옮긴다.
  function buildSharedSnapshot() {
    const base = snapshotChannelPreset();
    return {
      v: 1,
      preset: base.preset,
      dirtyFrom: String(base.dirtyFrom || ""),
      gain: base.gain,
      eq: [...base.eq],
      comp: { ...base.comp },
      limiter: { ...base.limiter },
      normalizer: { ...base.normalizer },
      // 저장 당시 대역 모드. 지금 모드가 다르면 주파수 기준으로 변환해 적용한다.
      eqBandMode,
    };
  }

  // 공유 스냅샷을 현재 state 에 적용한다. 적용했으면 true.
  function applySharedSnapshot(snapshot) {
    if (!snapshot || typeof snapshot !== "object") return false;
    const eqSource = Array.isArray(snapshot.eq) ? snapshot.eq : null;
    if (!eqSource) return false;
    // ⚠ 대역 모드가 다르면 인덱스를 그대로 쓰면 안 된다(같은 칸이라도 주파수가 다르다).
    //   커스텀 프리셋과 같은 변환 규칙을 쓴다.
    const eq = convertEqBetweenModes(
      eqSource,
      normalizeEqBandMode(snapshot.eqBandMode),
      eqBandMode,
    );
    const preset = String(snapshot.preset || "default");
    // ⚠ 커스텀 프리셋이 지워진 뒤라면 그 id 를 칩으로 세우지 않는다. 값은 그대로
    //   살리되 이름만 '사용자 설정' 으로 떨어뜨린다.
    const presetExists =
      preset === "default" ||
      preset === "custom" ||
      Object.prototype.hasOwnProperty.call(PRESETS, preset) ||
      normalizeCustomPresets(state.customPresets).some((p) => p.id === preset);
    state.preset = presetExists ? preset : "custom";
    state.gain = Number(snapshot.gain);
    state.eq = [...eq];
    state.comp = { ...DEFAULT_STATE().comp, ...(snapshot.comp || {}) };
    state.limiter = { ...DEFAULT_STATE().limiter, ...(snapshot.limiter || {}) };
    state.normalizer = {
      ...DEFAULT_STATE().normalizer,
      ...(snapshot.normalizer || {}),
    };
    state.eqByMode = { ...state.eqByMode, [eqBandMode]: [...eq] };
    // '수정된 OOO' 표시도 그대로 잇는다. 판정은 저장값 복원과 같은 규칙을 쓴다
    // (원본 프리셋이 사라졌으면 알아서 '사용자 설정'으로 떨어진다).
    state.dirtyFrom = presetExists ? String(snapshot.dirtyFrom || "") : "";
    restoreDirtyFromSaved();
    return true;
  }

  function serializeState(opts) {
    // 전역 프리셋 또는 전역 게인이 켜져 있으면 현재 state 값에는 전역값이 섞이므로,
    // 채널 저장엔 원래 선택(channelBaseState)을 쓴다(전역값이 채널 저장을 덮지 않게).
    // enabled/userDisabled/customPresets 등 나머지는 현재 state를 저장한다.
    const preset =
      (globalDefaultPreset.enabled || globalGainDefault.enabled) &&
      channelBaseState
        ? channelBaseState
        : snapshotChannelPreset();
    const out = {
      // 켜짐 상태는 현재 탭 안에서만 관리한다. false를 명시해 이전 버전에서 남은
      // 영구 enabled=true도 다음 저장 때 정리한다.
      enabled: false,
      userDisabled: state.userDisabled === true,
      userPickedPreset: state.userPickedPreset === true,
      userPickedGain: state.userPickedGain === true,
      preset: preset.preset,
      dirtyFrom: String(preset.dirtyFrom || ""), // 수정 전 프리셋 키(툴팁 표시용)
      gain: preset.gain,
      eq: [...preset.eq],
      comp: { ...preset.comp },
      limiter: { ...preset.limiter },
      normalizer: { ...preset.normalizer },
      // 대역 모드별 EQ. 위 eq 는 '지금 모드'의 값이고, 이건 반대쪽 모드까지 함께
      // 들고 있는다(모드를 오갈 때 예전에 맞춰 둔 값이 살아 있게).
      // ⚠ 지금 모드 칸은 현재 값으로 덮어써야 한다. state.eqByMode 는 모드를
      //   바꾸는 순간에만 갱신되므로 그대로 저장하면 방금 만진 값이 빠진다.
      eqByMode: {
        ...state.eqByMode,
        [eqBandMode]: [...preset.eq],
      },
      eqBandMode,
    };
    // 전역 데이터는 실제 커스텀 프리셋 추가/수정/삭제 때만 저장한다. 일반 게인/EQ 저장에
    // 같은 배열을 매번 포함하면 Firefox의 storage.onChanged가 이를 변경으로 알려 현재
    // 상태에 전역 기본 프리셋을 재적용하고, 슬라이더가 원래 값으로 튈 수 있다.
    if (opts?.forcePresets) {
      out.customPresets = normalizeCustomPresets(state.customPresets);
      out.defaultCustomId = String(state.defaultCustomId || "");
    }
    return out;
  }

  function requestState(mediaId, requestId = activeStateLoadRequestId) {
    if (!mediaId || !requestId) return;
    window.postMessage(
      {
        source: "cheese-audio-mixer",
        type: "load",
        channelId: mediaId,
        requestId,
      },
      BRIDGE_ORIGIN,
    );
    // MAIN/격리 world의 초기화 순서가 느린 환경에서는 첫 요청이 content 브리지보다 먼저
    // 나갈 수 있다. 저장 설정을 받기 전일 때만 최대 횟수까지 다시 요청한다.
    if (
      stateLoaded ||
      currentMediaId !== mediaId ||
      activeStateLoadRequestId !== requestId ||
      stateLoadAttempts >= STATE_LOAD_MAX_ATTEMPTS
    ) {
      return;
    }
    stateLoadAttempts += 1;
    clearTimeout(stateLoadRetryTimer);
    stateLoadRetryTimer = window.setTimeout(() => {
      stateLoadRetryTimer = 0;
      if (
        !stateLoaded &&
        currentMediaId === mediaId &&
        activeStateLoadRequestId === requestId
      ) {
        requestState(mediaId, requestId);
      }
    }, STATE_LOAD_RETRY_MS);
  }

  function beginStateLoad(mediaId) {
    resetStateLoadRetry();
    stateLoaded = false;
    activeStateLoadRequestId = `${++stateLoadRequestSeq}:${mediaId}`;
    requestState(mediaId, activeStateLoadRequestId);
  }

  function resetStateLoadRetry() {
    clearTimeout(stateLoadRetryTimer);
    stateLoadRetryTimer = 0;
    stateLoadAttempts = 0;
  }

  window.addEventListener("message", (e) => {
    if (e.source !== window || e.data?.source !== "cheese-audio-mixer-content")
      return;
    if (e.data.type === "auto-sync-loaded") {
      if ("channels" in e.data) applyAutoSyncChannels(e.data.channels);
      setAutoSync(e.data.enabled === true, { syncStorage: false });
      return;
    }
    if (e.data.type === "auto-sync-channels-loaded") {
      applyAutoSyncChannels(e.data.channels);
      return;
    }
    // 설정에서 채널 간 공유를 켜고 끈 경우. 지금 화면은 그대로 두고 '다음 새 채널'
    // 부터 달라진다(이미 적용된 값을 되돌리면 오히려 놀란다).
    if (e.data.type === "share-across-channels-changed") {
      const wasEnabled = shareAcrossChannels;
      shareAcrossChannels = e.data.enabled === true;
      // ⚠ 공유를 끄면 '물려받은 값' 은 더 이상 근거가 없다. 저장값이 없는 채널이니
      //   전역 기본값(또는 기본 상태)으로 돌려놓는다. 이건 전역값을 바꾸는 것과
      //   의미가 다르다 — 기준 자체가 사라진 경우다.
      //   반대로 켜는 쪽은 지금 화면을 건드리지 않는다. 다음 채널부터 적용된다
      //   (보고 있는 채널의 소리가 갑자기 바뀌면 놀란다).
      if (wasEnabled && !shareAcrossChannels && mixerBaseSource === "shared") {
        if (currentMediaId) beginStateLoad(currentMediaId);
      }
      return;
    }
    if (
      e.data.type === "loaded" &&
      e.data.channelId === currentMediaId &&
      e.data.requestId === activeStateLoadRequestId &&
      !stateLoaded
    ) {
      resetStateLoadRetry();
      // 채널 간 공유 설정은 채널마다 함께 실려 온다.
      shareAcrossChannels = e.data.shareAcrossChannels === true;
      lastSharedSnapshot =
        e.data.sharedState && typeof e.data.sharedState === "object"
          ? e.data.sharedState
          : null;
      // ⚠ '이 채널에 실제로 저장된 값이 있었는가'. state 만 보면 전역값 때문에 늘
      //   객체라 구분할 수 없어 브리지가 따로 알려 준다. 예전 브리지(플래그 없음)
      //   에서는 undefined 가 오는데, 그때는 공유를 적용하지 않는다(안전한 쪽).
      const hasChannelSaved = e.data.found === true;
      // 이전 채널의 판정이 다음 채널로 새지 않게 매 로드마다 초기화한다.
      setMixerBaseSource("default");
      const saved = e.data.state;
      if (saved && typeof saved === "object") {
        const locallyEditedState = userEditedDuringLoad
          ? {
              enabled: state.enabled,
              userDisabled: state.userDisabled,
              userPickedPreset: state.userPickedPreset,
              userPickedGain: state.userPickedGain,
              preset: state.preset,
              gain: state.gain,
              eq: [...state.eq],
              comp: { ...state.comp },
              limiter: { ...state.limiter },
              normalizer: { ...state.normalizer },
            }
          : null;
        state = {
          ...DEFAULT_STATE(),
          ...saved,
          comp: { ...DEFAULT_STATE().comp, ...(saved.comp || {}) },
          limiter: { ...DEFAULT_STATE().limiter, ...(saved.limiter || {}) },
          normalizer: {
            ...DEFAULT_STATE().normalizer,
            ...(saved.normalizer || {}),
          },
          customPresets: normalizeCustomPresets(saved.customPresets),
          defaultCustomId: String(saved.defaultCustomId || ""),
        };
        // 대역 모드별 EQ 복원. 저장된 eq 는 '저장 당시 모드'의 값이라, 지금 모드가
        // 그때와 다르면 그대로 쓰면 안 된다(같은 인덱스라도 주파수가 다르다).
        // ⚠ eqByMode 가 없는 예전 저장값은 저장 당시 모드 칸에만 넣는다. 반대쪽
        //   모드는 건드리지 않아야 '아직 안 만진 대역'이 0 으로 남는다.
        // ⚠ 저장값에 eq 가 없거나(전역 설정만 담긴 저장값) 길이가 틀리면 그 칸을 [] 로 채워, 켜기 전에 전문가 탭을
        //   열면 EQ 값이 모두 NaN 으로 보였다. 10칸 숫자가 아니면 기본값(0)을 쓴다.
        const savedMode = normalizeEqBandMode(saved.eqBandMode);
        const defaultsByMode = DEFAULT_STATE().eqByMode;
        const savedByMode = saved.eqByMode && typeof saved.eqByMode === "object"
          ? saved.eqByMode
          : validEqArray(saved.eq) ? { [savedMode]: saved.eq } : {};
        state.eqByMode = { ...defaultsByMode };
        for (const [mode, values] of Object.entries(savedByMode)) {
          if (validEqArray(values)) state.eqByMode[normalizeEqBandMode(mode)] = values.map(Number);
        }
        state.eq = [...eqBucket(state, eqBandMode)];
        // 영구 저장값의 enabled는 사용하지 않는다. 같은 탭에서 이 페이지를 켜 둔
        // 기록만 복원해 새 탭 여러 개 중 하나가 임의로 켜지는 현상을 막는다.
        state.enabled = tabEnabledPageKeys.has(currentPageKey);
        // '수정된 프리셋' 표시를 재방문에도 잇는다. preset 이 custom 인데 원본 키가
        // 남아 있으면 dirty 상태로 되살린다(툴팁: '수정된 노래 방송').
        restoreDirtyFromSaved();
        globalDefaultPreset = normalizeGlobalDefaultPreset(saved.globalDefault);
        globalGainDefault = normalizeGlobalGainDefault(
          saved.globalGainDefault,
        );
        // 기본값으로 등록된 커스텀이 더 이상 없으면(삭제됨) 등록 해제 → 원래 기본 복귀.
        if (
          state.defaultCustomId &&
          !state.customPresets.some((p) => p.id === state.defaultCustomId)
        ) {
          state.defaultCustomId = "";
        }
        // '기본' 칩이 활성(preset==="default")인 채널에 기본값 커스텀이 등록돼
        // 있으면, 그 커스텀 스냅샷을 기본값으로 반영한다(저장된 audio 값은 PRESETS.
        // default 기준이라 자동으로는 안 바뀌므로 여기서 덮어쓴다).
        if (state.preset === "default") {
          const custom = effectiveDefaultCustom();
          if (custom) {
            const snapshot = cloneMixerSnapshot(custom.snapshot);
            state.gain = snapshot.gain;
            state.eq = snapshot.eq;
            state.comp = snapshot.comp;
            state.limiter = snapshot.limiter;
            state.normalizer = snapshot.normalizer;
          }
        }
        // 로드 대기 중 사용자가 직접 조절한 채널 값은 늦게 도착한 저장값보다 우선한다.
        // 전역 공유 프리셋 목록은 load 응답에서 받아 초기 진입 시에도 빠뜨리지 않는다.
        if (locallyEditedState) {
          state = { ...state, ...locallyEditedState };
        }
        // ── 채널 간 공유 ──────────────────────────────────────────────────
        // 저장된 설정이 없는 채널에만, 마지막으로 조절한 값을 물려준다.
        // ⚠ 아래 세 가지 중 하나라도 걸리면 적용하지 않는다.
        //    - 이 채널에 저장값이 있다(사용자가 맞춰 둔 것을 덮으면 안 된다)
        //    - 로드를 기다리는 사이 사용자가 이미 만졌다(그 조작이 우선)
        //    - 공유가 꺼져 있거나 물려줄 값이 없다
        // 무엇을 기준으로 삼을지 여기서 한 번만 정한다.
        //   저장값 > 공유 스냅샷 > 전역 기본값 > 기본 상태
        // ⚠ '첫 진입에만' 물려받는 것이 아니다. 저장값이 없는 한 재방문에도 다시
        //   물려받는다(그 사이 공유값이 바뀌었으면 최신 값을 받는다). 예전에는
        //   재방문 때 전역 기본값이 공유값을 덮었다.
        const nextSource = resolveMixerBaseSource({
          foundSaved: hasChannelSaved,
          shareEnabled: shareAcrossChannels,
          snapshot: lastSharedSnapshot,
        });
        // 로드를 기다리는 사이 사용자가 이미 만졌으면 그 조작이 최우선이다.
        if (
          !locallyEditedState &&
          nextSource === "shared" &&
          applySharedSnapshot(lastSharedSnapshot)
        ) {
          // 물려받기만 한 상태다. 이 채널에서 '직접 골랐다'로 세우지 않는다
          // (전역 기본값의 '채널 우선' 정책과 엉키지 않게).
          state.userPickedPreset = false;
          state.userPickedGain = false;
          setMixerBaseSource("shared");
        } else {
          setMixerBaseSource(hasChannelSaved ? "saved" : "default");
        }
        // 채널의 '원래 선택'(전역 적용 전)을 보관 — 전역 기본값이 켜진 동안 채널
        // 저장이 전역값으로 덮어써지지 않게 하고, 전역 해제 시 이 값으로 복원한다.
        channelBaseState = snapshotChannelPreset();
        // 프리셋과 게인의 전역 정책을 각각 적용한다. 로드 응답을 기다리는 동안 사용자가
        // 값을 바꿨다면 그 조작이 우선이며, 저장 응답으로 다시 덮어쓰지 않는다.
        // ⚠ 공유값을 물려받았으면 전역 기본값으로 덮지 않는다(프리셋·게인 모두).
        if (!locallyEditedState && shouldApplyConfiguredGlobals()) {
          applyConfiguredGlobalDefaults();
        }
        // userDisabled 채널인데 로드 전 자동 활성화가 먼저 켰을 수 있다(레이스).
        // 저장된 의사를 존중해 확실히 끈다.
        if (state.userDisabled && audio.connected) {
          state.enabled = false;
          teardownGraph();
        }
        if (state.enabled) ensureEnabledGraph();
        else applyState();
        syncUI();
      }
      // 저장 설정 로드 완료 → 이제부터 '항상 켜기' 자동 활성화 허용(저장된 프리셋이
      // 이미 state에 반영돼 있으므로 자동으로 켜도 그 프리셋이 적용된다).
      stateLoaded = true;
      userEditedDuringLoad = false;
      maybeAutoEnableMixer();
      queueMultiviewMixerState();
      // 같은 탭에서 복원된 enabled 상태도 클릭 없이 이어지도록 재생 기반 resume을 시도한다.
      bindVideoAutoEnable();
    } else if (e.data.type === "globals-changed") {
      const prevPresetEnabled = globalDefaultPreset.enabled;
      const prevGainEnabled = globalGainDefault.enabled;
      const next = e.data.state || {};
      state.customPresets = normalizeCustomPresets(next.customPresets);
      queueMultiviewMixerState();
      state.defaultCustomId = String(next.defaultCustomId || "");
      if (
        state.defaultCustomId &&
        !state.customPresets.some((p) => p.id === state.defaultCustomId)
      ) {
        state.defaultCustomId = "";
      }
      globalDefaultPreset = normalizeGlobalDefaultPreset(next.globalDefault);
      globalGainDefault = normalizeGlobalGainDefault(next.globalGainDefault);
      // ⚠ 공유값을 물려받은 채널이면 전역값을 바꿔도 지금 소리를 건드리지 않는다.
      //   예전에는 전역 프리셋을 만질 때마다 공유값이 전역값으로 바뀌었다가, 전역을
      //   끄면 다시 공유값으로 돌아왔다(shared → global → shared 로 튐).
      //   설정값 자체는 위에서 이미 갱신했으니, 다음 채널부터 제대로 반영된다.
      if (!shouldApplyConfiguredGlobals()) return;
      // 전역값을 끄면 전역 적용 전 채널 저장값부터 다시 불러온 뒤, 아직 켜진 다른
      // 전역 설정만 재적용한다. 현재 화면의 전역값을 채널값으로 오인하는 것을 막는다.
      if (
        (prevPresetEnabled && !globalDefaultPreset.enabled) ||
        (prevGainEnabled && !globalGainDefault.enabled)
      ) {
        if (currentMediaId) beginStateLoad(currentMediaId);
        return;
      }
      if (
        (globalDefaultPreset.enabled || globalGainDefault.enabled) &&
        applyConfiguredGlobalDefaults()
      ) {
        if (state.enabled) ensureEnabledGraph();
        else applyState();
        syncUI();
      }
    }
  });

  // ── UI ──────────────────────────────────────────────────────────────────
  let ui = null;
  let panelAnchorTimer = 0;
  let panelAnchorCloseTimer = 0;

  // 닫기(X) 아이콘. 윈도우에서 ✕ 글리프가 OS마다 위치/크기가 달라지는 문제를
  // 피하려고 텍스트 대신 SVG를 쓴다(댓글 타임스탬프 패널과 동일 path).
  function closeIcon() {
    return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"></path></svg>`;
  }

  // 복제(겹친 두 장) 아이콘.
  function copyIcon() {
    return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/></svg>`;
  }

  function mixerIcon() {
    return `
      <svg class="pzp-ui-icon__svg" focusable="false" xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <circle class="cheese-audio-mixer-active-dot" cx="28" cy="25" r="3"/>
        <g class="cheese-icon-state-on">
          <path d="M12 9v8m0 4v6M18 9v13m0 4v1M24 9v4m0 4v10" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>
          <circle cx="12" cy="19" r="2.5" fill="currentColor"/>
          <circle cx="18" cy="24" r="2.5" fill="currentColor"/>
          <circle cx="24" cy="15" r="2.5" fill="currentColor"/>
        </g>
        <g class="cheese-icon-state-off">
          <path d="M12 9v7m0 4v7M18 9v7m0 4v7M24 9v7m0 4v7" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>
          <circle cx="12" cy="18" r="2.5" fill="currentColor"/>
          <circle cx="18" cy="18" r="2.5" fill="currentColor"/>
          <circle cx="24" cy="18" r="2.5" fill="currentColor"/>
        </g>
      </svg>`;
  }

  // 게인 범위와 조절 간격은 설정에서 조절 가능(전역). 기본 0.1~2(10%~200%),
  // 간격 0.05(5%). content.js가 feature-flags 브리지로 전달하면 갱신한다.
  let GAIN_MIN = 0.1;
  let GAIN_MAX = 2;
  let GAIN_STEP = 0.05;
  // ⚠ 레이스 방어: 사용자가 설정한 게인 범위(예: 최소 10%)를 아직 브리지로 못 받았는데
  // 그 전에 채널 상태가 로드되면, 로드된 저장 게인(예: 30%)이 '기본 하한 50%' 기준으로
  // 클램프돼 새로고침이나 방송 전환 시 50%로 바뀔 수 있다.
  // 실제 설정 범위를 받을 때까지 클램프를 보류하고, 범위 수신 뒤 한 번 정리한다.
  let gainRangeReceived = false;
  function clampGain(g) {
    // 범위 미수신 상태에선 저장값을 보존한다(기본 하한으로 성급히 깎지 않음).
    if (!gainRangeReceived) return g;
    return Math.max(GAIN_MIN, Math.min(GAIN_MAX, g));
  }
  function gainToNorm(g) {
    const n = (g - GAIN_MIN) / (GAIN_MAX - GAIN_MIN);
    return Math.max(0, Math.min(1, n));
  }
  // 포인터로 고른 연속값을 설정 간격에 맞춘다. 100%(원본 음량)를 기준점으로
  // 사용해 최소값이 25%이고 간격이 4%처럼 나누어떨어지지 않아도 100%를 정확히
  // 선택할 수 있다. 양 끝점은 범위 끝을 그대로 허용한다.
  function quantizeGain(g) {
    g = clampGain(Number(g));
    if (!Number.isFinite(g)) return clampGain(1);
    if (g <= GAIN_MIN) return GAIN_MIN;
    if (g >= GAIN_MAX) return GAIN_MAX;
    const quantized = 1 + Math.round((g - 1) / GAIN_STEP) * GAIN_STEP;
    return Math.round(clampGain(quantized) * 100) / 100;
  }

  // 멀티뷰 칸 id. 라이브는 채널 id, 다시보기는 부모가 붙인 'video:<번호>'(주소와 맞을 때만).
  // 부모·content.js 가 쓰는 칸 id(MULTIVIEW_CHANNEL_ID)와 같은 규칙이다.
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
  const multiviewSlotId = (() => {
    const params = multiviewFrameParams();
    if (params.get("cheeseMulti") !== "1") return "";
    const liveId = location.pathname.match(/^\/live\/([0-9a-f]{32})/i)?.[1]?.toLowerCase();
    if (liveId) return liveId;
    const videoNo = location.pathname.match(/^\/video\/(\d+)/i)?.[1] || "";
    const slotId = params.get("cheeseMultiChannelId") || "";
    return /^video:\d+$/.test(slotId) && videoNo === slotId.slice(6) ? slotId : "";
  })();
  // ⚠ 예전에는 믹서 칸 id 만 라이브 주소에서 따로 구해, 다시보기 칸에서는 빈 값이 됐다.
  //   그러면 믹서가 상태를 보내지 않고 명령도 무시해 볼륨 패널이 '상태 확인 중' 에 머물렀다.
  const multiviewMixerChannelId = multiviewSlotId;
  const multiviewQualityChannelId = multiviewSlotId;
  // 이 칸의 믹서 상태가 준비됐는지. 라이브 칸은 칸 id 가 곧 설정 키(채널 id)다.
  // ⚠ 다시보기 칸은 칸 id 가 'video:<번호>' 인데 설정 키는 그 다시보기의 채널 id 라
  //   둘이 같아질 수 없다. 예전에는 둘을 비교해 볼륨 패널이 늘 '상태 확인 중' 이었다.
  //   다시보기 칸은 이 프레임이 그 영상만 띄우므로 상태 로드만 끝나면 준비된 것이다.
  const multiviewMixerIsVideo = multiviewMixerChannelId.startsWith("video:");
  function multiviewMixerReady() {
    return stateLoaded &&
      (multiviewMixerIsVideo || currentMediaId === multiviewMixerChannelId);
  }
  let multiviewMixerRevision = 0;
  let multiviewMixerSignature = "";
  let multiviewMixerNotifyTimer = 0;

  function multiviewMixerSnapshot() {
    const custom = normalizeCustomPresets(state.customPresets);
    const presets = Object.entries(PRESETS).map(([id, preset]) => ({
      id, label: id === "default" ? defaultPresetLabel() : preset.label, kind: "builtin",
    }));
    for (const preset of custom) {
      presets.push({ id: preset.id, label: preset.name, kind: "custom" });
    }
    const selected = presets.find((preset) => preset.id === state.preset);
    return {
      ready: multiviewMixerReady(),
      enabled: state.enabled === true,
      graphConflict: graphConflict === true,
      preset: state.preset,
      presetLabel: selected?.label || "사용자 조정",
      presetDirty: presetDirty === true || state.preset === "custom",
      gain: state.gain,
      gainMin: GAIN_MIN,
      gainMax: GAIN_MAX,
      gainStep: GAIN_STEP,
      presets,
    };
  }

  function multiviewQualitySnapshot() {
    if (!multiviewQualityChannelId) return null;
    return playerQualitySnapshot();
  }

  // 지금 플레이어의 화질 목록·선택·고정 상태(멀티뷰 화질 패널·화질 버튼 공용).
  function playerQualitySnapshot() {
    const core = findCorePlayer();
    const tracks = Array.from(core?.videoTracks || []);
    const choicesByValue = new Map();
    for (const track of tracks) {
      if (trackIsAudioOnly(track)) continue;
      const automatic = trackIsAbr(track);
      // ⚠ 라이브는 트랙 목록에 ABR 이 있어도 치지직 해상도 메뉴에 '자동'이 없어 고를 수 없다
      //   (실측: 눌러도 선택되지 않고, 회선을 늦춰도 화질이 그대로). 다시보기는 메뉴에 있어 동작한다.
      if (automatic && isLiveSeekPage()) continue;
      const height = trackHeight(track);
      if (!automatic && (!Number.isInteger(height) || height < 1 || height > 4320))
        continue;
      const value = automatic ? "auto" : String(height);
      const choice = choicesByValue.get(value) || {
        value,
        label: automatic ? "자동" : `${height}p`,
        selected: false,
      };
      choice.selected ||= trackSelected(track);
      choicesByValue.set(value, choice);
    }
    const choices = [...choicesByValue.values()].sort((a, b) => {
      if (a.value === "auto") return -1;
      if (b.value === "auto") return 1;
      return Number(b.value) - Number(a.value);
    });
    const fixedChoices = choices.filter((choice) => choice.value !== "auto");
    let lockedQuality = "";
    if (maxQualityAuto && !maxQualityRespectManual && fixedChoices.length) {
      const allowed = maxQualityCap > 0
        ? fixedChoices.filter((choice) => Number(choice.value) <= maxQualityCap)
        : fixedChoices;
      const target = allowed[0] || fixedChoices.at(-1);
      lockedQuality = target?.value || "";
    }
    const selected = choices.find((choice) => choice.selected)?.value || "";
    const video = findVideo();
    const width = Number(video?.videoWidth) || 0;
    const height = Number(video?.videoHeight) || 0;
    return {
      ready: tracks.length > 0 && choices.length > 0,
      selected,
      output: width > 0 && height > 0 ? `${width}×${height}` : "",
      locked: Boolean(lockedQuality),
      lockedQuality,
      choices,
    };
  }

  function publishMultiviewQualityState(requestId) {
    if (!multiviewQualityChannelId) return;
    const state = multiviewQualitySnapshot();
    if (!state) return;
    window.postMessage({
      source: "cheese-multiview-quality-main",
      type: "state",
      channelId: multiviewQualityChannelId,
      requestId,
      state,
    }, location.origin);
  }

  function publishMultiviewMixerState(force = false) {
    if (!multiviewMixerChannelId) return null;
    const snapshot = multiviewMixerSnapshot();
    const signature = JSON.stringify(snapshot);
    if (signature !== multiviewMixerSignature) {
      multiviewMixerSignature = signature;
      multiviewMixerRevision += 1;
      force = true;
    }
    const stateForParent = { ...snapshot, revision: multiviewMixerRevision };
    if (force) {
      window.postMessage({ source: "cheese-multiview-mixer-main", type: "state",
        channelId: multiviewMixerChannelId, state: stateForParent }, location.origin);
    }
    return stateForParent;
  }

  function queueMultiviewMixerState() {
    if (!multiviewMixerChannelId || multiviewMixerNotifyTimer) return;
    multiviewMixerNotifyTimer = window.setTimeout(() => {
      multiviewMixerNotifyTimer = 0;
      publishMultiviewMixerState();
    }, 80);
  }

  window.addEventListener("message", (event) => {
    if (!multiviewMixerChannelId || event.source !== window || event.origin !== location.origin) return;
    const data = event.data;
    if (data?.source !== "cheese-multiview-mixer-content" ||
        data.channelId !== multiviewMixerChannelId) return;
    const commands = new Set(["MIXER_GET_STATE", "MIXER_SET_ENABLED", "MIXER_SET_GAIN",
      "MIXER_SET_PRESET", "MIXER_FLUSH_GAIN"]);
    if (!commands.has(data.type)) return;
    if (data.type === "MIXER_GET_STATE") {
      publishMultiviewMixerState(true);
      return;
    }
    if (!Number.isSafeInteger(data.commandId) || data.commandId <= 0) return;
    let reason = null;
    try {
      if (!multiviewMixerReady()) reason = "not-ready";
      else if (graphConflict && data.type !== "MIXER_SET_ENABLED" &&
          data.type !== "MIXER_FLUSH_GAIN") reason = "graph-conflict";
      else if (data.type === "MIXER_SET_ENABLED") {
        reason = typeof data.enabled === "boolean"
          ? applyMixerPowerUserIntent(data.enabled, data.confirmed === true) : "invalid-command";
      } else if (data.type === "MIXER_SET_GAIN") {
        if (typeof data.gain !== "number" || !Number.isFinite(data.gain) ||
            data.gain < GAIN_MIN || data.gain > GAIN_MAX) reason = "invalid-gain";
        else handleSlider("gain", data.gain);
      } else if (data.type === "MIXER_SET_PRESET") {
        const id = String(data.presetId || "");
        if (!findVideo()) reason = "no-video";
        else if (Object.hasOwn(PRESETS, id)) applyPreset(id);
        else if (normalizeCustomPresets(state.customPresets).some((preset) => preset.id === id)) {
          applyCustomPreset(id);
        } else reason = "invalid-preset";
        if (!reason && !state.enabled) reason = graphConflict ? "graph-conflict" : "interaction-required";
      } else if (data.type === "MIXER_FLUSH_GAIN") {
        flushPendingStateSave();
      }
    } catch {
      reason = "exception";
    }
    const stateForParent = publishMultiviewMixerState();
    window.postMessage({ source: "cheese-multiview-mixer-main", type: "result",
      channelId: multiviewMixerChannelId, commandId: data.commandId, command: data.type,
      applied: reason === null, reason, state: stateForParent }, location.origin);
  });

  window.addEventListener("message", (event) => {
    if (!multiviewQualityChannelId || event.source !== window || event.origin !== location.origin) return;
    const data = event.data;
    if (data?.source !== "cheese-multiview-quality-content" ||
        data.channelId !== multiviewQualityChannelId) return;
    if (data.type === "QUALITY_GET_STATE") {
      if (!Number.isSafeInteger(data.requestId) || data.requestId <= 0) return;
      publishMultiviewQualityState(data.requestId);
      return;
    }
    if (data.type !== "QUALITY_SET" ||
        !Number.isSafeInteger(data.commandId) || data.commandId <= 0 ||
        typeof data.quality !== "string") return;

    const reason = applyPlayerQualityChoice(data.quality, { multiview: true });
    window.postMessage({
      source: "cheese-multiview-quality-main",
      type: "result",
      channelId: multiviewQualityChannelId,
      commandId: data.commandId,
      quality: data.quality,
      applied: reason === null,
      reason,
    }, location.origin);
  });

  // 화질 하나를 고른다(멀티뷰 화질 패널·화질 버튼 공용). 성공이면 null, 아니면 사유.
  // ⚠ 사용자가 직접 고른 것으로 기록한다. '최대 화질 자동 고정' 의 '수동 변경 존중' 이
  //   이 선택을 덮어쓰지 않게 하려는 것이다(존중을 끈 고정 상태면 고정 화질만 고를 수 있다).
  function applyPlayerQualityChoice(value, { multiview = false } = {}) {
    const snapshot = playerQualitySnapshot();
    if (!snapshot?.ready || !findVideo()) return "not-ready";
    if (!snapshot.choices.some((choice) => choice.value === value)) return "unavailable";
    if (snapshot.locked && value !== snapshot.lockedQuality) return "quality-locked";
    if (!clickMultiviewQualityMenuItem(value)) return "menu-unavailable";
    maxQualityOwnClickUntil = Date.now() + 1500;
    maxQualityUserTouchedPage = currentPageKey;
    maxQualitySetHeight = value === "auto" ? 0 : Number(value);
    maxQualityMenuClickAt = Date.now();
    if (multiview) {
      multiviewQualityManualOverride = true;
      multiviewInitialQualityApplied = true;
      multiviewInitialGlobalPending = false;
    }
    if ((multiview && ["highest", "cap-480", "cap-720"].includes(multiviewQualityPolicy)) ||
        maxQualityCap > 0 || (maxQualityAuto && maxQualityRespectManual)) {
      maxQualityRespectedPage = currentPageKey;
    }
    return null;
  }

  // 멀티뷰 싱크 기준점: 지금 재생 중인 조각의 송출 시각(PROGRAM-DATE-TIME)과 미디어 시작 시각.
  // ⚠ 채널마다 seekable 끝(라이브 가장자리)이 송출 시각과 떨어진 정도가 달라, 가장자리 기준
  //   지연을 맞추면 지연이 짧게 나온 채널이 실제 장면은 더 뒤처질 수 있다. 두 값을 알면
  //   화면 장면의 송출 시각을 구할 수 있어 채널끼리 같은 시계로 비교된다.
  // 값만 읽는다(플레이어 내부 함수는 부르지 않는다). 라이브 칸만 해당한다.
  let multiviewSyncCore = null;
  const isMultiviewLiveSlot = () => !!multiviewSlotId && !multiviewSlotId.startsWith("video:");
  // 플레이어의 hls 매체 제어 객체(_lastFrag·_hls·_catchUpController 를 가진다).
  // 매 요청마다 fiber 를 훑지 않도록 코어를 붙들고, 값이 안 나올 때만 다시 찾는다.
  function multiviewMediaController(accept = (mc) => !!mc) {
    const read = (core) => {
      const mc = core?.srcObject?._player?.player?._mediaController;
      return mc && typeof mc === "object" && accept(mc) ? mc : null;
    };
    let mc = multiviewSyncCore ? read(multiviewSyncCore) : null;
    if (!mc) {
      multiviewSyncCore = findCorePlayer();
      mc = read(multiviewSyncCore);
    }
    return mc;
  }

  function multiviewSyncAnchor() {
    if (!isMultiviewLiveSlot()) return null;
    const readAnchor = (mc) => {
      const frag = mc?._lastFrag;
      const pdt = frag?._programDateTime;
      const start = frag?.start;
      if (typeof pdt !== "number" || !Number.isFinite(pdt) || pdt < 1e12 ||
          typeof start !== "number" || !Number.isFinite(start) || start < 0) return null;
      return { pdt, start, cc: Number.isFinite(frag.cc) ? frag.cc : null };
    };
    return readAnchor(multiviewMediaController((mc) => !!readAnchor(mc)));
  }

  // 자동 싱크 중인 칸은 치지직 플레이어의 자체 따라잡기(버퍼 4초 초과 → 1.03×, 2초 이하 →
  // 1×)를 멈춘다. ⚠ 싱크가 칸을 느린 채널에 맞추려고 뒤로 옮기면 버퍼가 늘어 플레이어가
  //   1.03× 로 다시 당겼고, 30초 뒤 싱크가 또 뒤로 옮기는 일이 반복됐다.
  // 플레이어가 매 틱 읽는 hls 설정 maxLiveSyncPlaybackRate 를 1 로 두면 따라잡기(와 hls.js
  // 자체 지연 보정)가 배속을 올리지 않는다. 자동 싱크가 풀리면 원래 값으로 돌린다.
  const PLAYER_CATCH_UP_RATE = 1.03;
  let multiviewCatchUpHold = false;
  let multiviewCatchUpTimer = 0;
  let multiviewCatchUpConfig = null;
  let multiviewCatchUpOriginal = null;
  function applyMultiviewCatchUpHold() {
    if (!isMultiviewLiveSlot()) return;
    const mc = multiviewMediaController((item) => !!item._hls?.config);
    const config = mc?._hls?.config;
    if (!multiviewCatchUpHold) {
      if (multiviewCatchUpConfig && multiviewCatchUpOriginal !== null)
        multiviewCatchUpConfig.maxLiveSyncPlaybackRate = multiviewCatchUpOriginal;
      multiviewCatchUpConfig = null;
      multiviewCatchUpOriginal = null;
      return;
    }
    if (!config || typeof config !== "object") return;
    // 재연결로 hls 가 새로 만들어지면 새 설정의 원래 값을 다시 잡는다.
    if (config !== multiviewCatchUpConfig) {
      multiviewCatchUpConfig = config;
      multiviewCatchUpOriginal = typeof config.maxLiveSyncPlaybackRate === "number"
        ? config.maxLiveSyncPlaybackRate : null;
    }
    if (config.maxLiveSyncPlaybackRate !== 1) config.maxLiveSyncPlaybackRate = 1;
    // 이미 플레이어가 따라잡기 중이면 그 배속만 1× 로 되돌린다(싱크 배속은 1.03 을 쓰지 않는다).
    const video = mc._video instanceof HTMLMediaElement ? mc._video : findVideo();
    if (video && mc._catchUpController?._isCatchUpMode === true &&
        Math.abs(video.playbackRate - PLAYER_CATCH_UP_RATE) < 0.001) {
      video.playbackRate = 1;
    }
  }

  function setMultiviewCatchUpHold(hold) {
    multiviewCatchUpHold = hold === true;
    if (multiviewCatchUpTimer) clearInterval(multiviewCatchUpTimer);
    multiviewCatchUpTimer = 0;
    try { applyMultiviewCatchUpHold(); } catch {}
    if (multiviewCatchUpHold) {
      multiviewCatchUpTimer = setInterval(() => {
        try { applyMultiviewCatchUpHold(); } catch {}
      }, 2000);
    }
  }

  window.addEventListener("message", (event) => {
    if (!isMultiviewLiveSlot() || event.source !== window || event.origin !== location.origin) return;
    const data = event.data;
    if (data?.source !== "cheese-multiview-catchup-hold" || data.channelId !== multiviewSlotId ||
        typeof data.hold !== "boolean") return;
    setMultiviewCatchUpHold(data.hold);
  });

  window.addEventListener("message", (event) => {
    if (!multiviewSlotId || event.source !== window || event.origin !== location.origin) return;
    const data = event.data;
    if (data?.source !== "cheese-multiview-sync-anchor-request" ||
        data.channelId !== multiviewSlotId) return;
    let anchor = null;
    try { anchor = multiviewSyncAnchor(); } catch {}
    window.postMessage({ source: "cheese-multiview-sync-anchor", channelId: multiviewSlotId,
      anchor }, location.origin);
  });
  // 키보드 한 단계 이동. 현재값이 새 간격 격자에 없으면 이동 방향에서 가장 가까운
  // 다음 격자로 붙이고, 이미 격자에 있으면 정확히 한 단계 이동한다.
  function gainByStep(g, direction) {
    const units = (Number(g) - 1) / GAIN_STEP;
    const index =
      direction > 0
        ? Math.floor(units + 1e-7) + 1
        : Math.ceil(units - 1e-7) - 1;
    return Math.round(clampGain(1 + index * GAIN_STEP) * 100) / 100;
  }
  function normToGain(n) {
    const g = GAIN_MIN + n * (GAIN_MAX - GAIN_MIN);
    return quantizeGain(g);
  }
  // 설정에서 받은 게인 범위와 간격을 반영한다. 유효값만 채택하고 실제로 바뀐
  // 경우에만 현재 게인을 새 범위로 클램프 후 슬라이더/패널을 갱신한다.
  function updateGainRange(rawMin, rawMax, rawStep) {
    let min = Number(rawMin);
    let max = Number(rawMax);
    let step = Math.round(Number(rawStep));
    if (!Number.isFinite(min) || min < 0 || min > 1) min = 0.1; // 0~100%
    if (!Number.isFinite(max) || max < 1 || max > 4) max = 2; // 100~400%
    if (!Number.isFinite(step) || step < 1 || step > 10) step = 5;
    if (max <= min) {
      min = 0.1;
      max = 2;
    } // 잘못된 조합이면 기본값
    const firstReceive = !gainRangeReceived;
    const normalizedStep = step / 100;
    const unchanged =
      min === GAIN_MIN && max === GAIN_MAX && normalizedStep === GAIN_STEP;
    gainRangeReceived = true; // 이제부터 클램프 유효(실제 범위 확정).
    // 범위가 그대로여도, '처음 수신'이면 그동안 보류했던 로드 게인 정리를 위해 계속 진행한다.
    if (unchanged && !firstReceive) return;
    GAIN_MIN = min;
    GAIN_MAX = max;
    GAIN_STEP = normalizedStep;
    // 현재 게인이 새 범위를 벗어나면 클램프하고 적용(그래프에도 반영).
    const clamped = clampGain(state.gain);
    if (clamped !== state.gain) {
      state.gain = clamped;
      if (typeof applyState === "function") applyState();
    }
    // 컴팩트 슬라이더 채움/툴팁 + 열려 있는 패널(고급 슬라이더 min/max)을 갱신.
    if (typeof syncMasterGain === "function") syncMasterGain();
    // 클램프로 게인이 바뀌었으면 버튼 툴팁의 % 표기도 함께 갱신한다.
    if (typeof syncMixerButtonLabel === "function") syncMixerButtonLabel();
    if (typeof refreshPanelContent === "function" && ui?.panel) {
      refreshPanelContent();
    }
  }
  function applyLoadedGainRange(message) {
    if (message?.mixerGainRangeLoaded !== true) return false;
    updateGainRange(
      message.mixerGainMin,
      message.mixerGainMax,
      message.mixerGainStep,
    );
    return true;
  }
  // 게인 슬라이더 마크업(치지직 native 볼륨 슬라이더 클래스 그대로 → native CSS
  // 적용). 게인 0.5~2를 0~1 정규화해 progress/handler에 반영.
  function gainSliderMarkup() {
    const n = gainToNorm(state.gain);
    const pct = Math.round(n * 1000) / 10;
    const gainPct = Math.round(state.gain * 100);
    return `<div role="slider" tabindex="0" data-master-gain style="display: none;" class="pzp-pc__volume-slider pzp-pc-volume-slider pzp-ui-slider--volume pzp-ui-slider" aria-label="게인" aria-live="polite" aria-valuemin="${Math.round(GAIN_MIN * 100)}" aria-valuenow="${gainPct}" aria-valuemax="${Math.round(GAIN_MAX * 100)}" aria-valuetext="${gainPct}%"><input type="range" max="1" tabindex="-1" class="pzp-ui-slider__aria-range"><div class="pzp-ui-slider__wrap"><div class="pzp-ui-progress__div pzp-ui-progress pzp-ui-progress__entire-background" style="--pzp-ui-progress__scale: 1;"></div><div class="pzp-ui-progress__div pzp-ui-progress pzp-ui-progress__volume" style="--pzp-ui-progress__scale: ${n};"></div><div class="pzp-ui-slider__handler-wrap" style="left: ${pct}%;"><span role="none presentation" class="pzp-ui-slider__handler"></span></div></div></div>`;
  }

  // 버튼 + 슬라이더를 native 볼륨 컨트롤(.pzp-pc__volume-control)로 감싼다.
  // 이렇게 하면 치지직 native CSS가 그대로 적용돼 버튼 옆에 가로 슬라이더가
  // 펼쳐진다. 별도 CSS 불필요.
  // 게인 툴팁은 슬라이더가 아니라 래퍼(.cheese-audio-mixer-control) 직속에 둔다 —
  // 슬라이더 안에 두면 믹서 버튼 native 툴팁이 뜰 때 슬라이더가 밀려 함께 출렁였다.
  // 래퍼는 하단 바 flex 아이템이라 세로 위치가 안정적이다(음량 툴팁과 동일 전략).
  function createButtonControl() {
    const wrap = document.createElement("div");
    wrap.className = `${CONTROL_CLASS} pzp-pc__volume-control`;
    const gainPct = Math.round(state.gain * 100);
    wrap.innerHTML = `<button class="${BUTTON_CLASS} pzp-pc__volume-button pzp-button pzp-pc-ui-button" type="button" aria-label="오디오 믹서 (Shift+A)" aria-expanded="false"><span class="pzp-button__tooltip pzp-button__tooltip--top">오디오 믹서 (Shift+A)</span><span class="pzp-ui-icon">${mixerIcon()}</span><span class="pzp-button__label">오디오 믹서</span></button>${gainSliderMarkup()}<span class="${VOLUME_TOOLTIP_CLASS} cheese-gain-tooltip" data-gain-tooltip>${gainPct}%</span>`;
    return wrap;
  }

  function ensureButton() {
    // native 왼쪽 컨트롤 그룹에 넣어 자동 숨김/표시에 함께 묶이도록 한다.
    const controls =
      document.querySelector(".pzp-pc__bottom-buttons-left") ||
      findPlayer()?.querySelector(".pzp-pc__bottom-buttons-left");
    if (!controls) return;
    let wrap = document.querySelector(`.${CONTROL_CLASS}`);
    // 이미 이 좌측 그룹 안에 있으면 위치를 강제하지 않는다. ⚠ 예전엔 '네이티브 볼륨
    // 바로 뒤' 불변식을 매 tick 강제했는데, 사용자가 볼륨과 믹서 사이에 되감기/앞으로를
    // 끼워 배치하면 arrangePlayerButtons(seek 을 볼륨 뒤로)와 여기(믹서를 볼륨 바로 뒤로)가
    // 서로 상대를 밀어내 무한 재삽입 → 호버 시 깜빡임·클릭 불가가 됐다. 믹서는 '존재'만
    // 보장하고, 그룹 내 상대 순서는 arrangePlayerButtons 의 앵커 체계에 맡긴다.
    if (wrap && wrap.parentElement === controls) return;
    // 최초 삽입 위치: 네이티브 볼륨(우리 것이 아닌) 바로 뒤.
    const nativeVolume = Array.from(
      controls.querySelectorAll(".pzp-pc__volume-control"),
    ).find((el) => !el.classList.contains(CONTROL_CLASS));
    // ⚠ 볼륨이 아직 없으면 '그룹 맨 앞'에 넣지 말고 다음 tick 으로 미룬다. 예전엔
    // firstChild 앞에 끼웠는데, 방송을 한 번에 여러 개 켜면 플레이어 UI 렌더가 밀려
    // 볼륨보다 우리가 먼저 들어가는 일이 잦았다. 그러면 믹서가 스피커 '앞(오른쪽)'에
    // 남고, 바로 위 재삽입 가드 때문에 그 세션 내내 교정되지 않았다.
    // 볼륨 부재 = 플레이어 UI 미준비 이므로, 버튼도 아직 만들 때가 아니다.
    // (요소 생성도 여기까지 미룬다 — 미부착 래퍼를 tick 마다 새로 만들어 버리는 낭비 방지)
    if (!nativeVolume) return;
    if (!wrap) wrap = createButtonControl();
    nativeVolume.insertAdjacentElement("afterend", wrap);
    syncUI();
    // 버튼이 실제로 붙은 뒤에 조작 안내를 띄운다(최초 1회).
    maybeShowGestureHint(wrap.querySelector(`.${BUTTON_CLASS}`));
  }

  function removeButton() {
    resetGainSliderInteraction();
    document.querySelectorAll(`.${CONTROL_CLASS}`).forEach((el) => el.remove());
  }

  function togglePanel() {
    if (ui?.panel && document.body.contains(ui.panel)) {
      closePanel();
    } else {
      openPanel();
    }
  }

  // 믹서 버튼 좌클릭: 패널 없이 바로 on/off.
  // (우클릭이 패널을 열므로 클릭 동작 관련 옵션은 두지 않는다. 처음 쓰는 사람도
  //  좌클릭 한 번으로 켜지고, 세부 조정은 우클릭으로 이어지게 하려는 것.)
  // ⚠ 프리셋은 강제로 바꾸지 않는다. 예전 '초보자용 원클릭'은 켤 때마다
  //   applyPreset("default")를 불러 사용자가 고른 프리셋을 지웠다. 이제는 채널별로
  //   저장된 마지막 프리셋 그대로 켠다(최초 사용 시에는 저장값이 기본 프리셋이다).
  function handleMixerButtonClick() {
    if (state.enabled && audio.connected) {
      // '항상 켜기'는 말 그대로 항상 켜 두는 설정이므로 좌클릭으로 끄지 않는다.
      // 끄려면 설정에서 옵션을 해제하거나 패널의 전원 토글을 쓰면 된다(그쪽은
      // 채널별 opt-out을 남긴다).
      if (mixerAlwaysOn) {
        showPresetOsd("'항상 켜기' 중 — 패널의 전원 버튼으로 끌 수 있습니다", 3200);
        return;
      }
      // '기본 켜짐'은 좌클릭으로 그냥 꺼진다(막지 않는다). 다만 이번 페이지 동안
      // 자동 활성화가 곧바로 다시 켜지 않도록 의사를 기억한다 — 저장은 하지 않아
      // 다음 방문에는 다시 켜진 채로 시작한다.
      if (mixerDefaultOn) mixerDefaultOffThisPage = true;
      setEnabled(false);
      return;
    }
    if (graphConflict) return;
    // 그래프를 클릭 직후에 켠다 — 사용자 활성화(userActivation)가 살아 있어야
    // buildGraph 성공률이 높다. 순서를 미루면 '되다 안 되다' 하는 문제가 생긴다.
    setEnabled(true);
  }

  function openPanel() {
    closePanel();
    activeTab = "presets";
    customDialog = null;
    // 이름 입력창은 닫힌 상태로 시작한다(dirty 상태/버튼 표시는 유지).
    quickSaveOpen = false;
    alwaysOnOffAsk = false;
    const button = document.querySelector(`.${BUTTON_CLASS}`);
    const root = getPanelRoot(button) || findPlayer();
    if (!root) {
      // 플레이어가 아직 준비되지 않았으면 잠시 후 한 번 더 시도한다.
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
    panel.className = "cheese-audio-mixer-panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "오디오 믹서");
    panel.innerHTML = renderPanel();
    // 패널을 플레이어 내부에 absolute로 마운트 → 페이지 스크롤과 무관하게
    // 플레이어 기준으로 고정되고, 전체화면에서도 함께 보인다.
    root.appendChild(panel);
    ui = { panel, root };
    // 패널이 열린 동안 native 컨트롤이 자동으로 숨겨지지 않도록 유지한다.
    keepControlsVisible(root, "mixer");
    bindPanelEvents(panel);
    PlayerButtonMenu.bindRows(panel, "audioMixer", { active: () => state.enabled === true, close: closePanel });
    positionPanel(panel, root);
    startPanelAnchorMonitor();
    button?.setAttribute("aria-expanded", "true");
    syncUI();
  }

  function closePanel() {
    stopLiveEdit();
    stopPanelAnchorMonitor();
    closeInfoPopover(ui?.panel);
    releaseControlsVisible("mixer");
    document.getElementById(PANEL_ID)?.remove();
    document
      .querySelector(`.${BUTTON_CLASS}`)
      ?.setAttribute("aria-expanded", "false");
    ui = null;
  }

  // 치지직은 마우스 비활성 시 플레이어 루트(.pzp-pc)에서 `pzp-pc--controls`
  // 클래스를 제거해 하단 컨트롤을 숨긴다. 패널이 열린 동안 이 클래스를 강제로
  // 유지하면 native 표시 로직을 그대로 활용해 어떤 숨김 방식이든 막을 수 있다.
  const CONTROLS_CLASS = "pzp-pc--controls";
  let controlsObserver = null;
  let controlsRoot = null;
  // 컨트롤 유지를 요청한 사유들(오디오 패널/스트림 패널/따라잡기 등). 하나라도
  // 있으면 유지하고, 모두 비워지면 해제한다(서로의 유지를 끊지 않도록).
  const controlsHolders = new Set();

  // 치지직이 컨트롤을 숨기려 했는데 우리가 되살린 적이 있는지(플레이어별).
  // ⚠ 이 표시가 있어야 '우리가 억지로 남긴 클래스' 와 '원래 켜져 있던 클래스' 를
  //   구분해 안전하게 정리할 수 있다. 전역 boolean 하나면 플레이어가 바뀔 때
  //   상태가 섞인다.
  const controlsRestoredByUs = new WeakMap(); // player -> 마지막으로 되살린 시각(performance.now)
  // 잡고 있는 동안 플레이어 위에서 포인터가 마지막으로 움직인 시각. 되살린 뒤 움직였다면
  // 치지직이 숨김 타이머를 다시 돌리고 있다.
  let controlsPointerMovedAt = 0;
  // 플레이어 위에서 포인터가 마지막으로 움직인 시각(말풍선 붙잡기용 — 패널 붙잡기와 달리 controlsRoot 가 없다).
  let playerPointerMovedAt = 0;
  document.addEventListener(
    "pointermove",
    (e) => {
      if (controlsRoot && controlsRoot.contains(e.target)) {
        controlsPointerMovedAt = performance.now();
      }
      if (e.target?.closest?.(".pzp-pc")) playerPointerMovedAt = performance.now();
    },
    { capture: true, passive: true },
  );

  function keepControlsVisible(root, reason = "panel") {
    controlsHolders.add(reason);
    // 루트가 바뀌었거나 observer가 없으면 (재)설정.
    if (controlsRoot !== root || !controlsObserver) {
      if (controlsObserver) controlsObserver.disconnect();
      controlsRoot = root;
      controlsObserver = new MutationObserver(() => {
        if (controlsRoot && !controlsRoot.classList.contains(CONTROLS_CLASS)) {
          // 치지직이 지운 것을 되돌린다 — 나중에 정리할 수 있게 표시해 둔다.
          controlsRestoredByUs.set(controlsRoot, performance.now());
          controlsRoot.classList.add(CONTROLS_CLASS);
        }
      });
      controlsObserver.observe(root, {
        attributes: true,
        attributeFilter: ["class"],
      });
    }
    if (!root.classList.contains(CONTROLS_CLASS)) {
      controlsRestoredByUs.set(root, performance.now());
      root.classList.add(CONTROLS_CLASS);
    }
  }

  // pointerLeft: 포인터가 플레이어를 벗어난 것을 확인한 호출(휠 볼륨 이탈).
  function releaseControlsVisible(reason = "panel", { pointerLeft = false } = {}) {
    controlsHolders.delete(reason);
    if (controlsHolders.size > 0) return; // 아직 유지를 원하는 사유가 남음
    const root = controlsRoot;
    if (controlsObserver) {
      controlsObserver.disconnect();
      controlsObserver = null;
    }
    controlsRoot = null;
    // 우리가 붙인(되살린) 클래스는 치지직이 다시 떼지 않는다. 치지직은 플레이어 위에서
    // 포인터가 움직일 때만 숨김 타이머를 돌리므로, 포인터가 밖에 있거나 가만히 있으면
    // 자동 따라잡기가 끝난 뒤에도 재생바가 계속 떠 있었다. 되살린 뒤 포인터가 움직이지
    // 않았다면 숨김까지 돌려준다. 움직였다면 치지직 타이머가 이어받는다.
    const restoredAt = root && controlsRestoredByUs.get(root);
    if (!restoredAt) return;
    if (!pointerLeft && controlsPointerMovedAt > restoredAt) return;
    // 되감기 바 호버·말풍선 유지 중이면 그쪽이 컨트롤을 원한다.
    if (seekBarHovered || seekBarDragging || controlsKeepAlive) return;
    controlsRestoredByUs.delete(root);
    root.classList.remove(CONTROLS_CLASS);
  }

  let refreshingPanel = false;
  function refreshPanelContent() {
    const panel = ui?.panel;
    if (!panel) return;
    // ⚠ innerHTML 교체는 포커스된 숫자 입력칸을 통째로 없앤다. 그 상태로 지우면 change 가
    // 영영 발생하지 않아(요소가 blur 전에 사라짐) 입력값이 조용히 버려진다. 실제로
    // 값 수정 → enterCustomFromEdit → ensureMixerEnabled → setEnabled → 여기로 오는
    // 경로가 있어, 헤더의 '초기화/프리셋 추가'가 나타나지 않는 원인이 됐다.
    // 지우기 전에 먼저 확정한다.
    // commitNumInput 은 handleSlider→setEnabled 를 거쳐 다시 여기로 올 수 있으므로
    // 재진입을 막는다(중첩 호출에서는 확정만 건너뛰고 재렌더는 정상 진행).
    if (!refreshingPanel) {
      refreshingPanel = true;
      try {
        const editing = panel.querySelector("[data-num-input]:focus");
        if (editing) commitNumInput(editing);
      } finally {
        refreshingPanel = false;
      }
    }
    panel.innerHTML = renderPanel();
    // 위임 리스너는 panel에 한 번만 붙어 있으므로 재바인딩하지 않는다(중복 누적 방지).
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
    // 버튼이 잠시 숨겨져도(컨트롤 자동 숨김) 패널은 닫지 않는다. 버튼이 DOM에
    // 존재하고 영상이 '있으면' 유지한다. 렌더 가시성(opacity/rect)까지 따지면
    // 컨트롤 전환·전체화면 토글·버퍼링 등 일시적 비가시 상태에서 오탐으로 패널이
    // 저절로 닫혀버린다(가만둬도 사라지는 문제). 그래서 '탈착(navigation)'만 본다.
    return (
      Boolean(panel) &&
      button instanceof HTMLElement &&
      document.documentElement.contains(button) &&
      isVideoAttached()
    );
  }

  // 영상이 DOM에 붙어 있는지만 본다(가시성 무관). 페이지 이동으로 플레이어/영상이
  // 제거되면 false → 그때만 패널을 자동으로 닫는다.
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

  // head 영역.
  // - "초기화": 되돌릴 원본 프리셋이 있을 때만(presetDirty + dirtyFromKey).
  // - "프리셋 추가": 현재 값이 저장된 프리셋과 다르면 언제나. ⚠ 예전엔 presetDirty 에만
  //   걸려 있었는데, state.preset 이 이미 "custom" 이면 enterCustomFromEdit 이
  //   isRealPreset("custom")=false 로 presetDirty 를 못 세워 버튼이 사라졌다. 커스텀
  //   상태에서 값을 더 다듬어 새 프리셋으로 저장하려는 게 자연스러운 흐름이라 분리한다.
  //   (confirmQuickSave 는 createMixerSnapshot() 현재값만 쓰므로 dirtyFromKey 가 없어도 된다.)
  function renderHeadInner() {
    const canReset = presetDirty && Boolean(dirtyFromKey);
    const canQuickSave = presetDirty || state.preset === "custom";
    return `
      <strong>오디오 믹서</strong>
      ${
        canReset
          ? `<button type="button" class="cheese-mixer-reset-button" data-action="preset-reset" title="${escapeAttribute(presetDisplayName(dirtyFromKey))} 값으로 되돌리기">↺ 초기화</button>`
          : ""
      }
      ${
        canQuickSave
          ? `<button type="button" class="cheese-mixer-quicksave-button" data-action="quicksave-open">+ 프리셋 추가</button>`
          : ""
      }
      <label class="cheese-mixer-power" data-tooltip="${state.enabled ? "끄기" : "켜기"}" aria-label="${state.enabled ? "끄기" : "켜기"}">
        <input type="checkbox" data-action="power" ${state.enabled ? "checked" : ""}>
        <i aria-hidden="true"></i>
      </label>
      <button type="button" class="cheese-mixer-close" data-action="close" aria-label="닫기">${closeIcon()}</button>`;
  }

  // head만 다시 그린다(슬라이더 드래그 중 전체 재렌더를 피하기 위함).
  function syncHead() {
    const head = ui?.panel?.querySelector(".cheese-mixer-head");
    if (!head) return;
    head.innerHTML = renderHeadInner();
  }

  function renderPanel() {
    const presetButtons = Object.entries(PRESETS)
      .map(([key, p]) => {
        const label = key === "default" ? escapeHtml(defaultPresetLabel()) : p.label;
        // 칸에 마우스를 올리면 오른쪽 위에 '복제'(사본을 내 프리셋으로 만들어 바로 고친다).
        return (
          `<div class="cheese-mixer-preset-cell">` +
          `<button type="button" class="cheese-mixer-preset" data-preset="${key}">${label}</button>` +
          `<button type="button" class="cheese-mixer-preset-copy" data-action="preset-duplicate" data-preset-key="${key}" ` +
          `aria-label="${escapeAttribute(`${key === "default" ? defaultPresetLabel() : p.label} 복제해서 고치기`)}" data-tooltip="복제해서 고치기">${copyIcon()}</button>` +
          `</div>`
        );
      })
      .join("");
    const eqSliders = currentEqBands().map(
      (freq, i) => `
      <div class="cheese-mixer-eq-band">
        <output class="cheese-mixer-eq-value" data-eq-output="${i}">${fmtDb(state.eq[i])}</output>
        <input type="range" min="-12" max="12" step="0.1" value="${state.eq[i]}" data-eq="${i}" orient="vertical">
        <span>${freq >= 1000 ? `${freq / 1000}k` : freq}</span>
      </div>`,
    ).join("");

    return `
      <div class="cheese-mixer-head">
        ${renderHeadInner()}
      </div>
      ${
        graphConflict
          ? renderGraphConflictNotice()
          : ""
      }
      <div class="cheese-mixer-tabs" role="tablist">
        <button type="button" class="cheese-mixer-tab ${activeTab === "presets" ? "is-active" : ""}" data-tab="presets">프리셋</button>
        <button type="button" class="cheese-mixer-tab ${activeTab === "custom" ? "is-active" : ""}" data-tab="custom">커스텀</button>
        <button type="button" class="cheese-mixer-tab ${activeTab === "advanced" ? "is-active" : ""}" data-tab="advanced">고급</button>
        <button type="button" class="cheese-mixer-tab ${activeTab === "expert" ? "is-active" : ""}" data-tab="expert">전문가</button>
      </div>
      <div class="cheese-mixer-body">
        <section class="cheese-mixer-pane ${activeTab === "presets" ? "is-active" : ""}" data-pane="presets">
          <p class="cheese-mixer-hint">방송 유형에 맞는 음향 프리셋을 선택하세요. 칸 오른쪽 위 복제 버튼으로 사본을 만들어 고칠 수 있습니다.</p>
          <div class="cheese-mixer-presets">${presetButtons}</div>
        </section>
        <section class="cheese-mixer-pane ${activeTab === "custom" ? "is-active" : ""}" data-pane="custom">
          ${renderCustomPresetPane()}
        </section>
        <section class="cheese-mixer-pane ${activeTab === "advanced" ? "is-active" : ""}" data-pane="advanced">
          ${renderLiveEditBar()}
          ${renderAdvancedRow("음량 (게인)", "gain", GAIN_MIN, GAIN_MAX, "any", state.gain)}
          ${renderAdvancedRow("저음", "bass", -12, 12, 0.1, state.eq[0])}
          ${renderAdvancedRow("고음", "treble", -12, 12, 0.1, state.eq[8])}
          ${renderAdvancedRow("음성 선명도", "clarity", -12, 12, 0.1, state.eq[4])}
          ${renderToggleRow("음량 균일화 (노멀라이저)", "normalizer", "normalizer-toggle", state.normalizer.enabled)}
          ${renderToggleRow("다이내믹 압축 (컴프레서)", "comp", "comp-toggle", state.comp.enabled)}
          ${renderToggleRow("최대 음량 제한 (리미터)", "limiter", "limiter-toggle", state.limiter.enabled)}
        </section>
        <section class="cheese-mixer-pane ${activeTab === "expert" ? "is-active" : ""}" data-pane="expert">
          ${renderLiveEditBar()}
          ${groupHeading("이퀄라이저 (10밴드)", "group-eq", eqBandModeToggle())}
          <div class="cheese-mixer-eq">${eqSliders}</div>

          ${groupHeading("음량", "group-gain")}
          <div class="cheese-mixer-expert-group">
            ${renderAdvancedRow("음량 (게인)", "gain", GAIN_MIN, GAIN_MAX, "any", state.gain, true)}
          </div>

          ${groupHeading("컴프레서", "group-comp")}
          <div class="cheese-mixer-expert-group">
            ${renderAdvancedRow("Threshold (dB)", "comp-threshold", -100, 0, 0.1, state.comp.threshold, true)}
            ${renderAdvancedRow("Knee (dB)", "comp-knee", 0, 40, 0.1, state.comp.knee, true)}
            ${renderAdvancedRow("Ratio", "comp-ratio", 1, 20, 0.1, state.comp.ratio, true)}
            ${renderAdvancedRow("Attack (s)", "comp-attack", 0, 1, 0.001, state.comp.attack, true)}
            ${renderAdvancedRow("Release (s)", "comp-release", 0, 1, 0.01, state.comp.release, true)}
            ${renderAdvancedRow("Makeup (dB)", "comp-makeup", 0, 24, 0.1, state.comp.makeup ?? 0, true)}
          </div>

          ${groupHeading("리미터", "group-limiter")}
          <div class="cheese-mixer-expert-group">
            ${renderAdvancedRow("Limiter (dB)", "limiter-threshold", -20, 0, 0.1, state.limiter.threshold, true)}
          </div>

          ${groupHeading("노멀라이저", "group-normalizer")}
          <div class="cheese-mixer-expert-group">
            ${renderAdvancedRow("목표 레벨", "normalizer-target", 0.04, 0.3, 0.002, state.normalizer.target, true)}
          </div>
        </section>
      </div>
      ${PlayerButtonMenu.allowed() ? `<div class="cheese-button-hide-foot cheese-mixer-foot">${PlayerButtonMenu.rowsHtml()}</div>` : ""}
      ${renderQuickSaveModal()}
      ${renderAlwaysOnOffModal()}`;
  }

  // '항상 켜기'가 켜져 있는데 패널 전원을 끄려 할 때 뜨는 확인 모달.
  // 좌클릭은 아예 끄지 못하게 막지만, 패널 토글은 '이 채널만 제외'라는 뜻이 있어
  // 막지 않는다. 대신 무슨 일이 벌어지는지 분명히 알리고 확인을 받는다.
  function renderAlwaysOnOffModal() {
    if (!alwaysOnOffAsk) return "";
    return `
      <div class="cheese-mixer-modal-backdrop" data-action="alwayson-cancel">
        <div class="cheese-mixer-modal" role="dialog" aria-label="오디오 믹서 끄기" data-modal-stop>
          <strong>'항상 켜기'가 켜져 있습니다</strong>
          <p class="cheese-mixer-modal-desc">그래도 오디오 믹서를 끕니다.<br>이 채널은 앞으로 '항상 켜기' 대상에서 제외되어 자동으로 켜지지 않습니다.<br>다시 켜면 제외가 해제됩니다.</p>
          <div class="cheese-mixer-modal-actions">
            <button type="button" class="cheese-mixer-custom-button is-primary" data-action="alwayson-confirm">끄기</button>
            <button type="button" class="cheese-mixer-custom-button" data-action="alwayson-cancel">취소</button>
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
      <div class="cheese-mixer-modal-backdrop" data-action="quicksave-cancel">
        <div class="cheese-mixer-modal" role="dialog" aria-label="프리셋 저장" data-modal-stop>
          <strong>지금 소리를 프리셋으로 저장</strong>
          <input type="text" data-quicksave-name maxlength="${CUSTOM_PRESET_NAME_MAX_LENGTH}" value="${escapeAttribute(suggestedPresetName())}" placeholder="프리셋 이름" autocomplete="off" aria-label="프리셋 이름">
          ${
            target
              ? `<button type="button" class="cheese-mixer-custom-button cheese-mixer-modal-wide" data-action="quicksave-overwrite">'${escapeHtml(target.name)}'에 덮어쓰기</button>`
              : ""
          }
          <div class="cheese-mixer-modal-actions">
            <button type="button" class="cheese-mixer-custom-button is-primary" data-action="quicksave-confirm">${target ? "새로 저장" : "저장"}</button>
            <button type="button" class="cheese-mixer-custom-button" data-action="quicksave-cancel">취소</button>
          </div>
        </div>
      </div>`;
  }

  function renderCustomPresetPane() {
    const presets = normalizeCustomPresets(state.customPresets);
    const list = presets.length
      ? presets.map(renderCustomPresetItem).join("")
      : `<p class="cheese-mixer-empty">저장된 커스텀 프리셋이 없습니다.</p>`;
    const hasPresets = presets.length > 0;
    return `
      <div class="cheese-mixer-custom-head">
        <button type="button" class="cheese-mixer-custom-button is-primary" data-action="custom-new">프리셋 추가</button>
        <button type="button" class="cheese-mixer-custom-button" data-action="custom-export-open" ${hasPresets ? "" : "disabled"} title="${hasPresets ? "선택한 프리셋을 JSON으로 복사" : "내보낼 프리셋이 없습니다"}">내보내기</button>
        <button type="button" class="cheese-mixer-custom-button" data-action="custom-import-open" title="공유받은 JSON으로 프리셋 추가">불러오기</button>
      </div>
      ${customExportOpen ? renderCustomExport() : ""}
      ${customImportOpen ? renderCustomImport() : ""}
      ${customDialog ? renderCustomDialog() : ""}
      <div class="cheese-mixer-custom-list">${list}</div>`;
  }

  // 내보내기 패널: 프리셋 목록을 체크박스로 선택 → "JSON 복사"로 클립보드 복사.
  function renderCustomExport() {
    const presets = normalizeCustomPresets(state.customPresets);
    const rows = presets
      .map((preset) => {
        const checked = customExportSelected.has(preset.id) ? "checked" : "";
        const modeLabel = preset.mode === "expert" ? "전문가" : "고급";
        return `
          <label class="cheese-mixer-share-row">
            <input type="checkbox" data-export-pick="${escapeAttribute(preset.id)}" ${checked}>
            <span class="cheese-mixer-share-row-name">${escapeHtml(preset.name)}</span>
            <span class="cheese-mixer-share-row-mode">${modeLabel}</span>
          </label>`;
      })
      .join("");
    const count = customExportSelected.size;
    return `
      <div class="cheese-mixer-share" role="group" aria-label="프리셋 내보내기">
        <div class="cheese-mixer-share-head">
          <strong>내보내기</strong>
          <button type="button" class="cheese-mixer-share-selectall" data-action="custom-export-selectall">${count === presets.length ? "선택 해제" : "전체 선택"}</button>
        </div>
        <div class="cheese-mixer-share-list">${rows}</div>
        ${customShareMsg ? renderShareMsg() : ""}
        <div class="cheese-mixer-share-actions">
          <button type="button" class="cheese-mixer-custom-button is-primary" data-action="custom-export-copy" ${count ? "" : "disabled"}>JSON 복사 (${count})</button>
          <button type="button" class="cheese-mixer-custom-button" data-action="custom-share-close">닫기</button>
        </div>
      </div>`;
  }

  // 불러오기 패널: JSON 붙여넣기 → 검증 → 유효 프리셋을 커스텀에 추가.
  function renderCustomImport() {
    return `
      <div class="cheese-mixer-share" role="group" aria-label="프리셋 불러오기">
        <div class="cheese-mixer-share-head">
          <strong>불러오기</strong>
        </div>
        <textarea class="cheese-mixer-share-input" data-import-text placeholder="공유받은 프리셋 JSON을 붙여넣으세요.">${escapeHtml(customImportText)}</textarea>
        ${customShareMsg ? renderShareMsg() : ""}
        <div class="cheese-mixer-share-actions">
          <button type="button" class="cheese-mixer-custom-button is-primary" data-action="custom-import-confirm">불러오기</button>
          <button type="button" class="cheese-mixer-custom-button" data-action="custom-share-close">닫기</button>
        </div>
      </div>`;
  }

  function renderShareMsg() {
    if (!customShareMsg) return "";
    const cls = customShareMsg.kind === "error" ? "is-error" : "is-ok";
    return `<p class="cheese-mixer-share-msg ${cls}">${escapeHtml(customShareMsg.text)}</p>`;
  }

  function renderCustomDialog() {
    const preset = normalizeCustomPresets(state.customPresets).find(
      (item) => item.id === customDialog.id,
    );
    if (!preset) return "";
    if (customDialog.type === "edit") {
      return `
        <div class="cheese-mixer-custom-dialog">
          <strong>프리셋 고치기</strong>
          <input type="text" data-custom-edit-name maxlength="${CUSTOM_PRESET_NAME_MAX_LENGTH}" value="${escapeAttribute(preset.name)}" aria-label="프리셋 이름">
          <div class="cheese-mixer-custom-dialog-actions">
            <button type="button" class="cheese-mixer-custom-button is-primary" data-action="custom-edit-confirm" data-custom-id="${escapeAttribute(preset.id)}">이름 저장</button>
            <button type="button" class="cheese-mixer-custom-button" data-action="custom-edit-live" data-custom-id="${escapeAttribute(preset.id)}" title="이 프리셋을 적용하고, 바꾸는 값을 바로 이 프리셋에 저장합니다">값 고치기</button>
            <button type="button" class="cheese-mixer-custom-button" data-action="custom-dialog-cancel">취소</button>
          </div>
        </div>`;
    }
    return `
      <div class="cheese-mixer-custom-dialog">
        <strong>프리셋 삭제</strong>
        <p>${escapeHtml(preset.name)} 프리셋을 삭제할까요?</p>
        <div class="cheese-mixer-custom-dialog-actions">
          <button type="button" class="cheese-mixer-custom-button is-danger" data-action="custom-delete-confirm" data-custom-id="${escapeAttribute(preset.id)}">삭제</button>
          <button type="button" class="cheese-mixer-custom-button" data-action="custom-dialog-cancel">취소</button>
        </div>
      </div>`;
  }

  function renderCustomPresetItem(preset) {
    const modeLabel = preset.mode === "expert" ? "전문가" : "고급";
    const isDefault = state.defaultCustomId === preset.id;
    // 별 아이콘: 채움=기본값으로 등록됨(클릭 시 해제), 비움=등록 가능(클릭 시 등록).
    const starIcon = isDefault
      ? `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m12 3 2.6 5.3 5.9.9-4.3 4.1 1 5.9L12 16.9 6.8 19.2l1-5.9L3.5 9.2l5.9-.9L12 3Z"/></svg>`
      : `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m12 3 2.6 5.3 5.9.9-4.3 4.1 1 5.9L12 16.9 6.8 19.2l1-5.9L3.5 9.2l5.9-.9L12 3Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>`;
    return `
      <div class="cheese-mixer-custom-item">
        <div class="cheese-mixer-custom-select ${state.preset === preset.id ? "is-active" : ""}">
          <button type="button" class="cheese-mixer-custom-apply" data-action="custom-apply" data-custom-id="${escapeAttribute(preset.id)}">
            <strong>${escapeHtml(preset.name)}</strong>
            <span>${modeLabel}</span>
          </button>
          <div class="cheese-mixer-custom-actions">
            <button type="button" class="cheese-mixer-custom-icon-button ${isDefault ? "is-default" : ""}" data-action="${isDefault ? "custom-unset-default" : "custom-set-default"}" data-custom-id="${escapeAttribute(preset.id)}" aria-label="${isDefault ? "기본값 해제" : "기본값으로 등록"}" title="${isDefault ? "기본값 해제" : "기본값으로 등록"}">
              ${starIcon}
            </button>
            <button type="button" class="cheese-mixer-custom-icon-button" data-action="custom-edit" data-custom-id="${escapeAttribute(preset.id)}" aria-label="수정">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M4 20h4.2L19 9.2 14.8 5 4 15.8V20Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
                <path d="m13.7 6.1 4.2 4.2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
              </svg>
            </button>
            <button type="button" class="cheese-mixer-custom-icon-button is-danger" data-action="custom-delete" data-custom-id="${escapeAttribute(preset.id)}" aria-label="삭제">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M5 7h14M10 11v6M14 11v6M8 7l1-3h6l1 3M7 7l1 13h8l1-13" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
            </button>
          </div>
        </div>
      </div>`;
  }

  // 바로 고치는 중 표시(고급·전문가 탭 위). 따로 저장할 필요가 없어 '완료'만 둔다.
  function renderLiveEditBar() {
    const preset = liveEditPreset();
    if (!preset) return "";
    return `
      <div class="cheese-mixer-draft-bar is-live">
        <div>
          <strong>${escapeHtml(preset.name)}</strong>
          <span>고치는 중 · 바꾼 값은 이 프리셋에 바로 저장됩니다</span>
        </div>
        <button type="button" class="cheese-mixer-custom-button is-primary" data-action="live-edit-done">완료</button>
      </div>`;
  }


  // numeric=true 면 값 표시를 <output> 대신 직접 입력 가능한 number 입력으로 낸다.
  // 전문가 탭에서만 쓴다 — 고급 탭의 저음/고음/선명도는 applyEqGroup 이 0.1 로 반올림해
  // 저장하므로 정밀 입력의 이득이 없다.
  function renderAdvancedRow(label, key, min, max, step, value, numeric) {
    const info = infoText(key) ? infoIcon(key) : "";
    // step="any"(게인)는 number 입력에도 그대로 넘긴다(브라우저가 임의 소수 허용).
    const out = numeric
      ? `<input type="number" class="cheese-mixer-row-num" min="${min}" max="${max}" step="${step}" value="${fmtNum(value)}" data-output="${key}" data-num-input="${key}" aria-label="${label} 값">`
      : `<output data-output="${key}">${fmtNum(value)}</output>`;
    return `
      <div class="cheese-mixer-row">
        <label class="cheese-mixer-row-label">${label}${info}</label>
        <input type="range" min="${min}" max="${max}" step="${step}" value="${value}" data-slider="${key}">
        ${out}
      </div>`;
  }

  // 숫자 입력 확정: 값 검증 → 짝 슬라이더의 min/max 로 clamp → 슬라이더와 동일 경로로 반영.
  // clamp 기준을 슬라이더 속성에서 읽어, 범위 정의가 renderAdvancedRow 한 곳에만 있게 한다
  // (Ratio<1, Attack<0 등 Web Audio 가 거부하는 값이 들어가는 것도 이걸로 막힌다).
  function commitNumInput(el) {
    const key = el.dataset.numInput;
    const row = el.closest(".cheese-mixer-row");
    const slider = row?.querySelector(`[data-slider="${key}"]`);
    if (!slider) return;
    const min = parseFloat(slider.min);
    const max = parseFloat(slider.max);
    let v = parseFloat(el.value);
    // 빈 칸이나 잘못된 입력 → 현재 값으로 되돌린다(무음/NaN 방지).
    if (!Number.isFinite(v)) {
      const cur = sliderValue(key);
      el.value = fmtNum(cur == null ? 0 : cur);
      return;
    }
    if (Number.isFinite(min)) v = Math.max(min, v);
    if (Number.isFinite(max)) v = Math.min(max, v);
    handleSlider(key, v);
    // gain 은 handleSlider 안에서 GAIN_STEP 으로 양자화되므로 실제 반영값을 다시 읽는다.
    const applied = sliderValue(key);
    const shown = applied == null ? v : applied;
    slider.value = shown;
    el.value = fmtNum(shown); // clamp/양자화 결과를 입력칸에도 되돌려 보여준다
  }

  // data-output 이 <output>일 수도 <input type=number>일 수도 있어 갱신을 한 곳으로 모은다.
  // ⚠ 사용자가 입력 중인(focus 된) number 칸은 덮어쓰지 않는다 — 타이핑이 잘린다.
  function setRowOutput(el, value) {
    if (!el) return;
    if (el.tagName === "INPUT") {
      if (document.activeElement === el) return;
      el.value = fmtNum(value);
    } else {
      el.textContent = fmtNum(value);
    }
  }

  // 슬라이더 표시값 정리: 0.1/0.001 step 등에서 생기는 부동소수점 오차를 없애고
  // 불필요한 끝자리 0을 제거한다(예: 0.30000004 → "0.3", 1.50 → "1.5").
  function fmtNum(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return "0";
    return String(Math.round(n * 1000) / 1000);
  }

  // 토글 행: info 아이콘을 label 바깥에 두어 체크박스 토글과 분리한다.
  function renderToggleRow(label, infoKey, action, checked) {
    const info = infoText(infoKey) ? infoIcon(infoKey) : "";
    return `
      <div class="cheese-mixer-toggle-row">
        <span class="cheese-mixer-toggle-label">${label}${info}</span>
        <label class="cheese-mixer-switch">
          <input type="checkbox" data-action="${action}" ${checked ? "checked" : ""}>
          <i aria-hidden="true"></i>
        </label>
      </div>`;
  }

  function groupHeading(label, infoKey, extra = "") {
    const info = infoKey && infoText(infoKey) ? infoIcon(infoKey) : "";
    return `<h4 class="cheese-mixer-group-heading">${label}${info}${extra}</h4>`;
  }

  // EQ 헤더의 대역 전환 버튼. 지금 배치를 보여 주고 누르면 반대쪽으로 바꾼다.
  // ⚠ 여기서 바꾸는 값은 전역 설정(cheeseMixerEqBandMode)이다. 패널에서만
  //   바꾸고 끝내면 설정 화면과 어긋나므로 content.js 로 저장을 요청한다.
  function eqBandModeToggle() {
    const next = eqBandMode === "iso" ? "chzzk" : "iso";
    const label = eqBandMode === "iso" ? "ISO" : "기본";
    const title = `이퀄라이저 대역: ${EQ_BAND_MODE_LABELS[eqBandMode]} → 눌러서 ${EQ_BAND_MODE_LABELS[next]}(으)로 전환`;
    return `<button type="button" class="cheese-mixer-eq-band-toggle" data-action="eq-band-mode" title="${escapeAttribute(title)}" aria-label="${escapeAttribute(title)}">${label}</button>`;
  }

  // EQ 값 표시: +가 붙는 부호 + 소수 한 자리(0은 "0")
  function fmtDb(db) {
    const v = Math.round(db * 10) / 10;
    if (v === 0) return "0";
    return `${v > 0 ? "+" : ""}${v}`;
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
    // 위임 리스너는 panel 엘리먼트(재렌더에도 그대로 유지)에 단 한 번만 붙인다.
    // refreshPanelContent가 innerHTML만 교체하므로, 매 렌더마다 다시 부르면 같은
    // 핸들러가 누적돼 이벤트가 N배로 실행되며 페이지가 버벅이다 멈춘다.
    if (panel.dataset.eventsBound === "1") return;
    panel.dataset.eventsBound = "1";

    // .cheese-mixer-body는 재렌더로 교체되므로 capture 단계로 panel에서 잡는다
    // (scroll은 버블링하지 않지만 capture로는 전파된다).
    panel.addEventListener(
      "scroll",
      (e) => {
        if (e.target.classList?.contains("cheese-mixer-body")) {
          closeInfoPopover(panel);
        }
      },
      { passive: true, capture: true },
    );

    panel.addEventListener(
      "keydown",
      (e) => {
        if (isEditableMixerTarget(e.target)) e.stopPropagation();
        // 전문가 탭 숫자 입력: Enter=확정, Esc=현재 값으로 되돌리기.
        // (Enter 는 브라우저가 change 도 함께 내지만, 여기서 직접 확정해 두면
        //  값이 그대로일 때 change 가 안 나는 경우에도 슬라이더 표시가 맞춰진다.)
        if (e.target.dataset?.numInput) {
          if (e.key === "Enter") {
            e.preventDefault();
            commitNumInput(e.target);
            e.target.blur();
          } else if (e.key === "Escape") {
            e.preventDefault();
            const cur = sliderValue(e.target.dataset.numInput);
            e.target.value = fmtNum(cur == null ? 0 : cur);
            e.target.blur();
          }
          return;
        }
        const gainInput = e.target.matches?.('[data-slider="gain"]')
          ? e.target
          : null;
        if (
          gainInput &&
          [
            "ArrowLeft",
            "ArrowDown",
            "ArrowRight",
            "ArrowUp",
            "Home",
            "End",
          ].includes(e.key)
        ) {
          e.preventDefault();
          e.stopImmediatePropagation();
          let next = state.gain;
          if (e.key === "Home") next = GAIN_MIN;
          else if (e.key === "End") next = GAIN_MAX;
          else {
            const direction =
              e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : -1;
            next = gainByStep(state.gain, direction);
          }
          handleSlider("gain", next);
          gainInput.value = String(state.gain);
          setRowOutput(
            gainInput
              .closest(".cheese-mixer-row")
              ?.querySelector("[data-output]"),
            state.gain,
          );
          return;
        }
        // 이름 칸의 Enter·Esc 는 handlePresetNameKey(창 단계)가 처리한다.
      },
      true,
    );
    panel.addEventListener(
      "keyup",
      (e) => {
        if (isEditableMixerTarget(e.target)) e.stopPropagation();
      },
      true,
    );
    panel.addEventListener(
      "keypress",
      (e) => {
        if (isEditableMixerTarget(e.target)) e.stopPropagation();
      },
      true,
    );

    // info 아이콘 클릭 → 설명 팝오버 토글
    panel.addEventListener("click", (e) => {
      // 탭 전환 / 내장 프리셋 적용도 위임으로 처리한다(재렌더로 버튼이 교체돼도
      // 핸들러가 패널에 한 번만 붙어 있으므로 중복 누적되지 않는다).
      const tab = e.target.closest(".cheese-mixer-tab");
      if (tab) {
        switchTab(panel, tab.dataset.tab);
        return;
      }
      const presetBtn = e.target.closest(".cheese-mixer-preset");
      if (presetBtn) {
        applyPreset(presetBtn.dataset.preset);
        return;
      }
      // 클릭으로 처리하는 버튼형 액션(체크박스 토글 power/*-toggle은 change에서
      // 처리하므로 제외). 매칭되면 항상 전파를 막아, 패널 재렌더로 e.target이
      // 분리돼 document 바깥클릭 닫기 핸들러가 패널을 닫는 문제를 방지한다.
      const actionButton = e.target.closest(
        "[data-action]:not([type='checkbox'])",
      );
      if (actionButton) {
        const action = actionButton.dataset.action;
        // backdrop의 quicksave-cancel은 모달 내부 클릭에는 적용하지 않는다.
        if (
          (action === "quicksave-cancel" || action === "alwayson-cancel") &&
          actionButton.classList.contains("cheese-mixer-modal-backdrop") &&
          e.target.closest("[data-modal-stop]")
        ) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        if (action === "conflict-reload") {
          reloadToPreemptMixer();
          return;
        }
        if (action === "close") {
          closePanel();
          return;
        }
        if (action === "preset-reset") {
          resetToBasePreset();
          return;
        }
        if (action === "eq-band-mode") {
          const next = eqBandMode === "iso" ? "chzzk" : "iso";
          if (applyEqBandMode(next)) {
            // 패널에서 직접 바꾼 것이다(설정에서 내려온 동기화와 다르다).
            saveState({ userIntent: true });
            refreshPanelContent();
          }
          // 전역 설정이라 설정 화면과 다른 탭에도 반영되도록 저장을 맡긴다.
          window.postMessage(
            {
              source: "cheese-audio-mixer",
              type: "set-eq-band-mode",
              mode: next,
            },
            location.origin,
          );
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
          applyMixerPowerUserIntent(false, true);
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

      const info = e.target.closest(".cheese-mixer-info");
      if (info) {
        e.preventDefault();
        e.stopPropagation();
        toggleInfoPopover(panel, info);
      } else if (!e.target.closest(".cheese-mixer-info-popover")) {
        closeInfoPopover(panel);
      }
    });

    panel.addEventListener("input", (e) => {
      const t = e.target;
      if (t.dataset.importText != null) {
        // 재렌더 간 내용 유지(재렌더는 일으키지 않음 — 커서/포커스 보존).
        customImportText = t.value;
      } else if (
        t.matches?.(
          "[data-custom-edit-name], [data-quicksave-name]",
        )
      ) {
        t.value = t.value.slice(0, CUSTOM_PRESET_NAME_MAX_LENGTH);
      } else if (t.dataset.slider) {
        const key = t.dataset.slider;
        handleSlider(key, parseFloat(t.value));
        const value = key === "gain" ? state.gain : parseFloat(t.value);
        if (key === "gain") t.value = String(value);
        // 같은 행의 output만 갱신한다. gain처럼 같은 key가 두 탭에 중복
        // 존재해도 querySelector가 엉뚱한(숨겨진) output을 잡지 않도록 한다.
        setRowOutput(
          t.closest(".cheese-mixer-row")?.querySelector("[data-output]"),
          value,
        );
      } else if (t.dataset.eq != null) {
        const idx = parseInt(t.dataset.eq, 10);
        handleEqBand(idx, parseFloat(t.value));
        const out = panel.querySelector(`[data-eq-output="${idx}"]`);
        if (out) out.textContent = fmtDb(parseFloat(t.value));
      }
    });
    panel.addEventListener("change", (e) => {
      const t = e.target;
      // 전문가 탭 숫자 입력 확정(Enter/포커스 이동). input 이벤트로는 반영하지 않는다 —
      // "-24" 를 치는 도중 "-" 나 "2" 가 즉시 적용돼 소리가 튀기 때문이다.
      if (t.dataset.numInput) {
        commitNumInput(t);
        flushPendingStateSave();
        return;
      }
      // range 슬라이더는 input 중 마지막 값만 모아 두었다가 조작 종료(change)에 확정한다.
      if (t.dataset.slider || t.dataset.eq != null) {
        flushPendingStateSave();
        return;
      }
      if (t.dataset.exportPick) {
        // 내보내기 선택 체크박스. (다른 토글 분기로 떨어지지 않도록 먼저 처리)
        toggleExportPick(t.dataset.exportPick, t.checked);
        return;
      }
      if (t.dataset.action === "power") {
        const reason = applyMixerPowerUserIntent(t.checked);
        if (reason === "confirmation-required") {
          t.checked = true;
          alwaysOnOffAsk = true;
          refreshPanelContent();
        } else if (reason) {
          t.checked = state.enabled;
          syncUI();
        }
      } else if (t.dataset.action === "comp-toggle") {
        state.comp.enabled = t.checked;
        enterCustomFromEdit();
        reconcileDirtyAgainstBase();
        applyState();
        commitUserEditToChannelBase();
        saveState();
        syncUI();
      } else if (t.dataset.action === "limiter-toggle") {
        state.limiter.enabled = t.checked;
        enterCustomFromEdit();
        reconcileDirtyAgainstBase();
        applyState();
        commitUserEditToChannelBase();
        saveState();
        syncUI();
      } else if (t.dataset.action === "normalizer-toggle") {
        state.normalizer.enabled = t.checked;
        enterCustomFromEdit();
        reconcileDirtyAgainstBase();
        // 노멀라이저는 rAF 루프가 normGain을 조정한다(applyState 불필요).
        commitUserEditToChannelBase();
        saveState();
        syncUI();
      }
    });
  }

  function isEditableMixerTarget(target) {
    return Boolean(
      target?.closest?.(
        ".cheese-audio-mixer-panel input, .cheese-audio-mixer-panel textarea, .cheese-audio-mixer-panel select",
      ),
    );
  }

  function stopMixerEditableShortcutLeak(e) {
    if (!isEditableMixerTarget(e.target)) return;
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
      applyCustomPreset(id);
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
    if (action === "custom-set-default" && id) {
      setDefaultCustomPreset(id);
      return true;
    }
    if (action === "custom-unset-default") {
      unsetDefaultCustomPreset();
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

  // info 아이콘 설명 팝오버 ───────────────────────────────────────────────
  // 팝오버는 body에 fixed로 띄워 패널 overflow에 잘리지 않게 한다.
  function toggleInfoPopover(panel, infoBtn) {
    const key = infoBtn.dataset.info;
    const existing = document.querySelector(".cheese-mixer-info-popover");
    // 같은 아이콘을 다시 누르면 닫기(토글)
    if (existing && existing.dataset.for === key) {
      closeInfoPopover(panel);
      return;
    }
    closeInfoPopover(panel);
    const text = infoText(key);
    if (!text) return;

    const pop = document.createElement("div");
    pop.className = "cheese-mixer-info-popover";
    pop.dataset.for = key;
    pop.textContent = text;
    document.body.appendChild(pop);

    // 플레이어 패널 overflow에 잘리지 않도록 body에 fixed로 띄운다.
    const iconRect = infoBtn.getBoundingClientRect();
    let left = iconRect.left;
    const maxLeft = window.innerWidth - pop.offsetWidth - 12;
    left = Math.max(8, Math.min(left, Math.max(8, maxLeft)));
    pop.style.left = `${left}px`;

    const spaceBelow = window.innerHeight - iconRect.bottom;
    const above = INFO_ABOVE.has(key) || spaceBelow < pop.offsetHeight + 12;
    if (above) {
      const top = iconRect.top - pop.offsetHeight - 6;
      pop.style.top = `${top}px`;
      pop.classList.add("is-above");
    } else {
      const top = iconRect.bottom + 6;
      pop.style.top = `${top}px`;
    }
    infoBtn.setAttribute("aria-expanded", "true");
  }

  function closeInfoPopover(panel) {
    const pop = document.querySelector(".cheese-mixer-info-popover");
    if (pop) {
      panel
        ?.querySelector(`.cheese-mixer-info[data-info="${pop.dataset.for}"]`)
        ?.setAttribute("aria-expanded", "false");
      document
        .querySelector(`.cheese-mixer-info[data-info="${pop.dataset.for}"]`)
        ?.setAttribute("aria-expanded", "false");
      pop.remove();
    }
  }

  // 고급 그룹 슬라이더 값을 밴드별 가중치로 EQ에 반영한다.
  function applyEqGroup(groupKey, value) {
    const g = currentEqGroups()[groupKey];
    if (!g) return;
    g.bands.forEach((band, i) => {
      state.eq[band] = Math.round(value * g.weights[i] * 10) / 10;
    });
  }

  function handleSlider(key, value) {
    switch (key) {
      case "gain":
        state.gain = quantizeGain(value);
        state.userPickedGain = true;
        break;
      case "bass":
        applyEqGroup("bass", value);
        break;
      case "treble":
        applyEqGroup("treble", value);
        break;
      case "clarity":
        applyEqGroup("clarity", value);
        break;
      case "comp-threshold":
        state.comp.threshold = value;
        break;
      case "comp-knee":
        state.comp.knee = value;
        break;
      case "comp-ratio":
        state.comp.ratio = value;
        break;
      case "comp-attack":
        state.comp.attack = value;
        break;
      case "comp-release":
        state.comp.release = value;
        break;
      case "comp-makeup":
        state.comp.makeup = value;
        break;
      case "limiter-threshold":
        state.limiter.threshold = value;
        break;
      case "normalizer-target":
        state.normalizer.target = value;
        break;
      default:
        return;
    }
    enterCustomFromEdit();
    reconcileDirtyAgainstBase(); // 값이 원래 프리셋과 같아지면 dirty 해제
    applyState();
    syncPresetSelection();
    syncHead();
    syncMasterGain();
    // ⚠ 툴팁에 게인 %를 병기하므로 값이 바뀔 때마다 라벨도 다시 만든다. 예전에는
    //   라벨이 프리셋 이름에만 의존해 조절 중에는 바뀔 일이 없었지만, 지금은
    //   갱신하지 않으면 이전 게인 값이 그대로 남는다.
    syncMixerButtonLabel();
    commitUserEditToChannelBase(); // 직접 조절 = 이 채널의 새 원본
    saveState();
  }

  // 사용자가 슬라이더/EQ를 직접 조절하면, 그 값이 '이 채널의 원본 선택'이 된다.
  // 전역 기본값이 켜져 있으면 serializeState가 channelBaseState를 저장하므로, 여기서
  // 갱신하지 않으면 직접 조절한 값이 저장되지 않고 유실된다(전역값/이전값으로 덮임).
  function commitUserEditToChannelBase() {
    channelBaseState = snapshotChannelPreset();
    state.userPickedPreset = true; // 이 채널은 사용자가 직접 정함(전역값에 안 덮이게)
    // ⚠ 여기가 'DSP 값을 사용자가 직접 만졌다'는 유일한 표시다. 바로 뒤따르는
    //   saveState() 가 이 표시를 보고 채널 간 공유 스냅샷을 갱신한다. 저장 복원·
    //   전역 기본값 적용·켜기/끄기 저장에는 이 함수가 끼지 않으므로 섞이지 않는다.
    nextSaveIsUserEdit = true;
  }

  function handleEqBand(index, value) {
    state.eq[index] = value;
    enterCustomFromEdit();
    reconcileDirtyAgainstBase(); // 값이 원래 프리셋과 같아지면 dirty 해제
    applyState();
    syncPresetSelection();
    syncHead();
    commitUserEditToChannelBase(); // 직접 조절 = 이 채널의 새 원본
    saveState();
  }

  function switchTab(panel, name) {
    if (!panel || !name) return;
    activeTab = name;
    customDialog = null;
    // 탭을 떠나면 내보내기/불러오기 UI도 닫는다(상태가 다른 탭으로 따라오지 않게).
    customExportOpen = false;
    customImportOpen = false;
    customShareMsg = null;
    closeInfoPopover(panel);
    panel
      .querySelectorAll(".cheese-mixer-tab")
      .forEach((t) => t.classList.toggle("is-active", t.dataset.tab === name));
    panel
      .querySelectorAll(".cheese-mixer-pane")
      .forEach((p) => p.classList.toggle("is-active", p.dataset.pane === name));
    syncUI();
  }

  // 슬라이더 key → 현재 state 값. handleSlider와 짝을 이룬다.
  function sliderValue(key) {
    switch (key) {
      case "gain":
        return state.gain;
      // 그룹의 대표 밴드(가중치 1.0)를 표시값으로 쓴다.
      // ⚠ 예전에는 0/8/4 로 박아 뒀는데 그건 chzzk 배치의 가중치 1.0 자리다.
      //   대역 모드가 바뀌면 대표 밴드도 달라져서 그룹 정의에서 찾아 쓴다.
      case "bass":
      case "treble":
      case "clarity":
        return state.eq[eqGroupLeadBand(key)];
      case "comp-threshold":
        return state.comp.threshold;
      case "comp-knee":
        return state.comp.knee;
      case "comp-ratio":
        return state.comp.ratio;
      case "comp-attack":
        return state.comp.attack;
      case "comp-release":
        return state.comp.release;
      case "comp-makeup":
        return state.comp.makeup ?? 0;
      case "limiter-threshold":
        return state.limiter.threshold;
      case "normalizer-target":
        return state.normalizer.target;
      default:
        return null;
    }
  }

  // 내장·커스텀 프리셋의 선택 표시만 가볍게 갱신한다. 슬라이더 드래그 중에도
  // 부를 수 있도록 슬라이더/EQ는 건드리지 않는다(값 튐 방지).
  function syncPresetSelection() {
    const panel = ui?.panel;
    if (!panel) return;
    panel
      .querySelectorAll(".cheese-mixer-preset")
      .forEach((b) =>
        b.classList.toggle("is-active", b.dataset.preset === state.preset),
      );
    // 커스텀 프리셋의 활성 표시는 .cheese-mixer-custom-select에 걸린다(CSS도
    // 이 요소를 스타일링). 내부 custom-apply 버튼의 custom-id로 현재 프리셋과
    // 비교한다.
    panel.querySelectorAll(".cheese-mixer-custom-select").forEach((el) => {
      const id = el.querySelector("[data-action='custom-apply']")?.dataset
        .customId;
      el.classList.toggle("is-active", Boolean(id) && id === state.preset);
    });
  }

  // 버튼의 마스터 음량 슬라이더를 현재 게인과 동기화(드래그 중이면 건드리지 않음).
  function syncMasterGain() {
    const slider = document.querySelector(
      `.${CONTROL_CLASS} [data-master-gain]`,
    );
    if (!slider) return;
    // 슬라이더는 믹서 활성화 시에만 노출(native는 display로 토글).
    slider.style.display = state.enabled ? "" : "none";
    if (!gainDragging) updateGainSliderVisual(slider);
  }

  // 버튼 툴팁/aria-label에 적용 중인 프리셋을 병기한다.
  //  - 꺼짐: "오디오 믹서"
  //  - 실제 프리셋 적용 중: "오디오 믹서 (OOO)"
  //  - 게인만 조절한 상태: "오디오 믹서 (OOO · 180%)"
  //  - 그 밖에 프리셋을 수정한 상태(저장 안 함): "오디오 믹서 (수정된 OOO)"
  //  - 베이스 프리셋 없이 직접 설정한 상태: "오디오 믹서 (사용자 설정)"
  // ⚠ '수정된 OOO' 표시는 채널 저장값의 dirtyFrom 으로 재방문에도 이어진다.
  function mixerButtonLabel() {
    const base = "오디오 믹서";
    // 꺼짐 상태에는 단축키를 병기해 기능(과 토글 방법)이 있음을 알린다.
    if (!state.enabled) return `${base} (Shift+A)`;
    if (presetDirty) {
      if (!dirtyFromName) return `${base} (사용자 설정)`;
      // 게인만 다르면 '수정된 X' 대신 'X · 180%'로 차이를 바로 보여 준다.
      if (isGainOnlyDirty()) {
        return `${base} (${dirtyFromName} · ${Math.round(state.gain * 100)}%)`;
      }
      return `${base} (수정된 ${dirtyFromName})`;
    }
    const name = presetDisplayName(state.preset);
    if (name) return `${base} (${name})`;
    return `${base} (사용자 설정)`;
  }

  function syncMixerButtonLabel() {
    const button = document.querySelector(`.${BUTTON_CLASS}`);
    if (!button) return;
    const label = mixerButtonLabel();
    if (button.getAttribute("aria-label") !== label) button.setAttribute("aria-label", label);
    // 둘째 줄에 버튼 위 휠이 하는 일(설정 '믹서 버튼 위 휠 동작'), 셋째 줄에 우클릭 패널을 알린다.
    // 프리셋 전환은 꺼져 있어도 동작하고, 게인 조절은 꺼져 있으면 켜라고 안내하며, 우클릭은
    // 클릭 관련 옵션과 상관없이 늘 패널을 여닫으므로 늘 보인다. 한 줄에 이으면 가로로 길어져 줄을 나눈다.
    const text =
      `${label}\n휠: ${mixerWheelAction === "gain" ? "게인 조절" : "프리셋 전환"}` +
      "\n우클릭: 설정 패널 열기";
    const tip = button.querySelector(".pzp-button__tooltip");
    if (tip && tip.textContent !== text) tip.textContent = text;
  }

  function syncUI() {
    queueMultiviewMixerState();
    const button = document.querySelector(`.${BUTTON_CLASS}`);
    button?.classList.toggle("is-active", state.enabled);
    button?.setAttribute("aria-pressed", String(state.enabled));
    syncMixerButtonLabel();
    syncMasterGain();

    const panel = ui?.panel;
    if (!panel) return;

    // head(프리셋 추가 버튼/전원 토글 포함)를 현재 상태로 갱신.
    syncHead();

    syncPresetSelection();

    // 고급/전문가 슬라이더와 output을 현재 state로 갱신(프리셋·복원 반영).
    // output은 같은 행에서만 찾는다(gain 등 중복 key가 두 탭에 있어도 안전).
    panel.querySelectorAll("[data-slider]").forEach((input) => {
      const v = sliderValue(input.dataset.slider);
      if (v == null) return;
      input.value = v;
      setRowOutput(
        input.closest(".cheese-mixer-row")?.querySelector("[data-output]"),
        v,
      );
    });

    // 전문가 EQ 슬라이더 + 값 표시 갱신
    panel.querySelectorAll("[data-eq]").forEach((input) => {
      const i = parseInt(input.dataset.eq, 10);
      if (Number.isInteger(i) && state.eq[i] != null) {
        input.value = state.eq[i];
        const out = panel.querySelector(`[data-eq-output="${i}"]`);
        if (out) out.textContent = fmtDb(state.eq[i]);
      }
    });

    // 노멀라이저/컴프레서/리미터 토글 갱신
    const normToggle = panel.querySelector('[data-action="normalizer-toggle"]');
    if (normToggle) normToggle.checked = state.normalizer.enabled;
    const compToggle = panel.querySelector('[data-action="comp-toggle"]');
    if (compToggle) compToggle.checked = state.comp.enabled;
    const limiterToggle = panel.querySelector('[data-action="limiter-toggle"]');
    if (limiterToggle) limiterToggle.checked = state.limiter.enabled;
  }

  // 믹서 버튼 클릭을 document 레벨 위임으로 처리한다. 라이브 플레이어가 컨트롤
  // DOM을 재렌더링하며 버튼을 옮기거나 복제해도(첫 로드 시 클릭이 안 먹던 원인)
  // 항상 토글이 동작한다.
  document.addEventListener("click", (e) => {
    // 마스터 음량 슬라이더 클릭은 패널 토글로 이어지지 않게 막는다.
    if (e.target.closest?.("[data-master-gain]")) {
      e.stopPropagation();
      return;
    }
    const btn = e.target.closest?.(`.${BUTTON_CLASS}`);
    if (btn) {
      e.preventDefault();
      e.stopPropagation();
      // ⚠ 마우스 클릭 후 버튼에 포커스가 남으면, 이후 스페이스(재생/일시정지 습관)가
      // 브라우저의 '포커스된 버튼 활성화'로 click을 합성해 믹서가 다시 켜질 수 있다.
      // 해당 키보드 합성 클릭만 무시한다.
      // ⚠ 예전엔 detail===0 만으로 걸렀는데, 스크린리더/음성제어/일부 트랙패드·펜 입력은
      // '진짜 클릭'인데도 detail===0 이라 클릭이 통째로 무시돼(패널이 안 열림) 버렸다.
      // 키보드 합성 클릭은 detail===0 '이면서' 좌표가 전부 0 이다(포인터 위치 없음).
      // 이 버튼은 컨트롤바 안에 있어 실제 클릭이 (0,0)일 수 없으므로 좌표까지 봐서 구분한다.
      const keyboardSynth =
        e.detail === 0 &&
        e.isTrusted &&
        e.screenX === 0 &&
        e.screenY === 0 &&
        e.clientX === 0 &&
        e.clientY === 0;
      if (keyboardSynth) {
        btn.blur();
        return;
      }
      dismissGestureHint();
      handleMixerButtonClick();
      btn.blur();
      return;
    }
    // 패널이 열려 있고, 버튼·패널 바깥을 '사용자가' 클릭하면 닫는다. 합성 클릭
    // (isTrusted=false)은 무시한다 — 팔로잉 자동 새로고침 등 코드가 쏘는 .click()이
    // document로 전파돼 패널이 저절로 닫히던 문제를 막는다.
    if (!e.isTrusted) return;
    const panel = ui?.panel;
    if (panel && !e.target.closest?.(`#${PANEL_ID}`)) {
      closePanel();
    }
  });

  // 마스터 음량 슬라이더(native div 구조) 드래그 처리. 가로 슬라이더이므로 오른쪽이
  // 큰 값이다. pointer 위치를 0~1로 정규화해 게인으로 변환한다.
  let gainDragging = false;
  let gainDragTarget = null;
  let gainDragPointerId = null;
  let gainControlsReleaseTimer = 0;
  function gainFromPointer(slider, clientX) {
    const wrap = slider.querySelector(".pzp-ui-slider__wrap") || slider;
    const rect = wrap.getBoundingClientRect();
    if (rect.width <= 0) return null;
    const n = (clientX - rect.left) / rect.width; // 왼=0, 오른=1
    return normToGain(Math.max(0, Math.min(1, n)));
  }
  function applyGainFromPointer(slider, clientX) {
    const g = gainFromPointer(slider, clientX);
    if (g == null) return;
    const previousGain = state.gain;
    handleSlider("gain", g);
    updateGainSliderVisual(slider);
    showGainActionOverlay(previousGain);
  }
  function showGainActionOverlay(previousGain) {
    const previousPct = Math.round(Number(previousGain) * 100);
    const currentPct = Math.round(state.gain * 100);
    if (!Number.isFinite(previousPct) || currentPct === previousPct) return;
    // 기존 볼륨 OSD의 표시 여부·위치 설정을 공유하되, 믹서 아이콘과 라벨로
    // 플레이어 음량이 아니라 마스터 게인을 조절하는 중임을 구분한다.
    showActionOverlay("gain", `게인 ${currentPct}%`, "volume");
  }
  function updateGainSliderVisual(slider) {
    const n = gainToNorm(state.gain);
    const gainPct = Math.round(state.gain * 100);
    const vol = slider.querySelector(".pzp-ui-progress__volume");
    if (vol) vol.style.setProperty("--pzp-ui-progress__scale", String(n));
    const handle = slider.querySelector(".pzp-ui-slider__handler-wrap");
    if (handle) handle.style.left = `${Math.round(n * 1000) / 10}%`;
    slider.setAttribute("aria-valuemin", String(Math.round(GAIN_MIN * 100)));
    slider.setAttribute("aria-valuenow", String(gainPct));
    slider.setAttribute("aria-valuemax", String(Math.round(GAIN_MAX * 100)));
    slider.setAttribute("aria-valuetext", `${gainPct}%`);
    // 게인 툴팁은 실제 게인(0.5~2.0)을 %로 표시(100%=원본). 텍스트만 갱신.
    // 툴팁은 슬라이더 형제(래퍼 직속)이므로 래퍼에서 찾는다.
    const tip = gainTooltipOf(slider);
    if (tip) {
      const next = `${gainPct}%`;
      if (tip.textContent !== next) tip.textContent = next;
    }
  }
  // 게인 슬라이더 툴팁 표시 제어. 음량 슬라이더와 동일 동작: 호버 중엔 계속 표시,
  // 벗어나면 잠시 뒤 숨김. 이미 보이는 중엔 is-visible을 다시 안 붙여 떨림 방지.
  let gainTooltipHideTimer = 0;
  let gainTooltipHovering = false;
  const GAIN_CONTROLS_HOLDER = "gain-slider";
  function keepGainControlsVisible(slider) {
    if (gainControlsReleaseTimer) {
      clearTimeout(gainControlsReleaseTimer);
      gainControlsReleaseTimer = 0;
    }
    const root = slider?.closest?.(".pzp-pc") || findPlayer();
    if (root) keepControlsVisible(root, GAIN_CONTROLS_HOLDER);
  }
  function releaseGainControlsWhenIdle(delay = 0) {
    if (gainControlsReleaseTimer) {
      clearTimeout(gainControlsReleaseTimer);
      gainControlsReleaseTimer = 0;
    }
    if (gainDragging || gainTooltipHovering) return;
    const release = () => {
      gainControlsReleaseTimer = 0;
      if (!gainDragging && !gainTooltipHovering) {
        releaseControlsVisible(GAIN_CONTROLS_HOLDER);
      }
    };
    if (delay > 0) {
      gainControlsReleaseTimer = window.setTimeout(release, delay);
    } else {
      release();
    }
  }
  function resetGainSliderInteraction() {
    if (gainControlsReleaseTimer) {
      clearTimeout(gainControlsReleaseTimer);
      gainControlsReleaseTimer = 0;
    }
    gainDragging = false;
    gainDragTarget = null;
    gainDragPointerId = null;
    gainTooltipHovering = false;
    releaseControlsVisible(GAIN_CONTROLS_HOLDER);
  }
  function gainTooltipOf(slider) {
    // 툴팁은 슬라이더 형제(래퍼 .cheese-audio-mixer-control 직속)에 있다.
    const wrap = slider?.closest?.(`.${CONTROL_CLASS}`);
    return wrap?.querySelector?.("[data-gain-tooltip]") || null;
  }
  function showGainTooltip(slider) {
    const tip = gainTooltipOf(slider);
    if (!tip) return;
    updateGainSliderVisual(slider); // 텍스트(슬라이더 채움 등) 최신화는 유지
    if (!gainPctOn) {
      // % 표시 끔 → 툴팁만 숨긴다(슬라이더 시각은 위에서 갱신됨).
      tip.classList.remove("is-visible");
      return;
    }
    if (!tip.classList.contains("is-visible")) tip.classList.add("is-visible");
    scheduleGainTooltipHide(tip);
  }
  function scheduleGainTooltipHide(tip) {
    if (gainTooltipHideTimer) {
      clearTimeout(gainTooltipHideTimer);
      gainTooltipHideTimer = 0;
    }
    if (gainTooltipHovering || gainDragging) return; // 호버/드래그 중엔 유지
    gainTooltipHideTimer = setTimeout(() => {
      tip.classList.remove("is-visible");
      gainTooltipHideTimer = 0;
    }, VOLUME_TOOLTIP_HIDE_MS);
  }

  document.addEventListener("pointerdown", (e) => {
    const slider = e.target.closest?.("[data-master-gain]");
    if (!slider) return;
    e.preventDefault();
    e.stopPropagation();
    gainDragging = true;
    gainDragTarget = slider;
    gainDragPointerId = e.pointerId;
    keepGainControlsVisible(slider);
    applyGainFromPointer(slider, e.clientX);
    showGainTooltip(slider);
  });
  document.addEventListener("pointermove", (e) => {
    if (
      !gainDragging ||
      !gainDragTarget ||
      (gainDragPointerId != null && e.pointerId !== gainDragPointerId)
    )
      return;
    applyGainFromPointer(gainDragTarget, e.clientX);
    showGainTooltip(gainDragTarget);
  });
  function finishGainDrag(e) {
    if (
      gainDragPointerId != null &&
      e?.pointerId != null &&
      e.pointerId !== gainDragPointerId
    )
      return;
    const target = gainDragTarget;
    gainDragging = false;
    gainDragTarget = null;
    gainDragPointerId = null;
    flushPendingStateSave();
    // 드래그 끝나면 호버 아닐 때 숨김 예약.
    const tip = gainTooltipOf(target);
    if (tip) scheduleGainTooltipHide(tip);
    releaseGainControlsWhenIdle();
  }
  document.addEventListener("pointerup", finishGainDrag, true);
  document.addEventListener("pointercancel", finishGainDrag, true);
  document.addEventListener(
    "keydown",
    (e) => {
      const slider = e.target.closest?.("[data-master-gain]");
      if (
        !slider ||
        ![
          "ArrowLeft",
          "ArrowDown",
          "ArrowRight",
          "ArrowUp",
          "Home",
          "End",
        ].includes(e.key)
      )
        return;
      e.preventDefault();
      e.stopImmediatePropagation();
      let next = state.gain;
      if (e.key === "Home") next = GAIN_MIN;
      else if (e.key === "End") next = GAIN_MAX;
      else {
        const direction =
          e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : -1;
        next = gainByStep(state.gain, direction);
      }
      const previousGain = state.gain;
      handleSlider("gain", next);
      updateGainSliderVisual(slider);
      showGainActionOverlay(previousGain);
      showGainTooltip(slider);
      keepGainControlsVisible(slider);
      releaseGainControlsWhenIdle(1200);
    },
    true,
  );
  // 호버 표시(delegation: 슬라이더가 버튼과 함께 재생성돼도 동작).
  document.addEventListener("mouseover", (e) => {
    const slider = e.target.closest?.("[data-master-gain]");
    if (!slider) return;
    gainTooltipHovering = true;
    keepGainControlsVisible(slider);
    showGainTooltip(slider);
  });
  document.addEventListener("mouseout", (e) => {
    const slider = e.target.closest?.("[data-master-gain]");
    if (!slider) return;
    // 슬라이더 내부 요소 간 이동은 무시(관련 타깃이 여전히 슬라이더 안).
    if (slider.contains(e.relatedTarget)) return;
    gainTooltipHovering = false;
    const tip = gainTooltipOf(slider);
    if (tip) scheduleGainTooltipHide(tip);
    releaseGainControlsWhenIdle();
  });
  window.addEventListener("blur", resetGainSliderInteraction);

  function handleUserGestureForAudioContext() {
    // 첫 제스처 기록 → '항상 켜기' 자동 활성화 조건 충족. 다음 틱에 시도(현재
    // 이벤트 디스패치를 막지 않도록 setTimeout 0).
    if (!userGestureSeen) {
      userGestureSeen = true;
      window.setTimeout(() => maybeAutoEnableMixer(), 0);
    }
    // Firefox는 사용자 활성화가 setTimeout 뒤에는 소진될 수 있다. 플래그가 첫 입력보다
    // 늦게 도착할 수도 있으므로 '최초 1회' 분기 밖에서 매 입력마다 필요한 경우만 준비한다.
    // AudioContext가 running이 되면 저장 설정 로드 시점과 관계없이 자동 활성화를 재시도한다.
    if (mixerAlwaysOn) {
      try {
        audio.ctx ||= createAudioContext();
        if (audio.ctx.state === "suspended") {
          audio.ctx
            .resume()
            .then(() => {
              maybeAutoEnableMixer();
              if (state.enabled && !audio.connected) ensureEnabledGraph();
            })
            .catch(() => {});
        } else {
          maybeAutoEnableMixer();
        }
      } catch {}
    }
    if (!state.enabled) return;
    // 제스처가 있는 지금이 AudioContext를 만들/재개할 유일한 기회다. 이미 연결돼
    // 있어도 컨텍스트가 멈췄으면 재개하고, 연결이 끊겼으면(재진입·PIP 등) 재연결한다.
    // (audio.connected면 조기 return하던 것을 완화 — 그래서 컨텍스트가 죽은 채로
    // 남아 음소거/해제를 한 번 더 해야 걸리던 문제를 줄인다.)
    if (audio.connected && audio.ctx && audio.ctx.state !== "running") {
      audio.ctx.resume().catch(() => {});
    }
    if (!audio.connected) {
      window.setTimeout(() => ensureEnabledGraph(), 0);
    }
  }

  document.addEventListener(
    "pointerdown",
    handleUserGestureForAudioContext,
    true,
  );
  document.addEventListener("keydown", handleUserGestureForAudioContext, true);

  // 클릭/키 제스처 없이 진입해도(직전 페이지 클릭으로 자동재생 허용된 경우 등) 방송이
  // 재생되면 AudioContext resume 을 시도한다. 자동재생 정책이 허용하면 resume 이 성공해
  // (state=running) 클릭 없이도 '항상 켜기' 믹서가 걸리고, 허용 안 되면 조용히 실패해
  // 기존처럼 첫 클릭을 기다린다(무해). SPA 로 video 가 교체돼도 매번 새로 바인딩한다.
  // 클릭 없이 자동 활성이 필요한 상황: '항상 켜기'(mixerAlwaysOn) 또는 같은 탭에서
  // 이 페이지를 켠 채 이동했다 돌아온 경우. 둘 다 저장 프리셋 로드 후 판단한다.
  function wantsAutoEnable() {
    if (userGestureSeen) return false;
    if (mixerPreemptActive()) return true; // 충돌 뒤 새로고침 — 먼저 연결해야 한다
    if (mixerDefaultOffThisPage) return false; // 이번 페이지에서 직접 끔
    // 저장된 채널 제외는 '항상 켜기'의 장치(위 maybeAutoEnableMixer 와 같은 규칙).
    if (state.userDisabled && (mixerAlwaysOn || !mixerDefaultOn)) return false;
    if (mixerAlwaysOn || mixerDefaultOn) return true;
    return stateLoaded && state.enabled === true; // 현재 탭에서 복원한 켠 상태
  }
  const boundAutoEnableVideos = new WeakSet();
  // 자동재생이 이미 허용됐는지 추정: video가 소리를 내며 재생 중이거나 navigator의
  // 사용자 활성화가 있으면 AudioContext가 running 으로 생성돼 콘솔 경고가 안 뜬다.
  function autoplayLikelyAllowed(video) {
    if (navigator.userActivation?.isActive) return true;
    return !!(video && !video.paused && !video.muted && video.volume > 0);
  }
  function tryAutoEnableFromPlayback(video) {
    if (!wantsAutoEnable()) return;
    if (state.enabled && audio.connected) return;
    // 제스처 없이 AudioContext를 '새로' 만들면 자동재생 정책 경고가 콘솔에 찍힌다.
    // 이미 컨텍스트가 있으면 resume만 시도하고, 없으면 '자동재생이 허용된 것으로
    // 보일 때'(소리 재생 중/사용자 활성화)만 생성한다 → 실패할 환경에선 만들지 않아
    // 경고가 안 남고, 첫 클릭의 handleUserGestureForAudioContext가 생성/resume한다.
    if (!audio.ctx) {
      if (!autoplayLikelyAllowed(video)) return;
      try {
        audio.ctx = createAudioContext();
      } catch {
        return;
      }
    }
    try {
      const proceed = () => {
        if (audio.ctx && audio.ctx.state === "running") {
          userGestureSeen = true; // resume 성공 = 오디오 시작 가능 상태
          // 항상 켜기면 maybeAutoEnableMixer, 탭 복원 상태면 그래프만 복원.
          if (mixerAlwaysOn || mixerPreemptActive()) maybeAutoEnableMixer();
          if (state.enabled && !audio.connected) ensureEnabledGraph();
        }
      };
      if (audio.ctx.state === "running") {
        proceed();
      } else {
        audio.ctx
          .resume()
          .then(proceed)
          .catch(() => {});
      }
    } catch {}
  }
  function bindVideoAutoEnable() {
    if (!wantsAutoEnable()) return;
    const video = findVideo();
    if (!(video instanceof HTMLVideoElement)) return;
    if (!boundAutoEnableVideos.has(video)) {
      boundAutoEnableVideos.add(video);
      video.addEventListener("playing", () => tryAutoEnableFromPlayback(video));
    }
    if (!video.paused && video.readyState >= 2)
      tryAutoEnableFromPlayback(video);
  }
  window.addEventListener("keydown", stopMixerEditableShortcutLeak, true);
  window.addEventListener("keyup", stopMixerEditableShortcutLeak, true);
  window.addEventListener("keypress", stopMixerEditableShortcutLeak, true);
  window.addEventListener("scroll", () => closeInfoPopover(ui?.panel), true);

  // ══ 스트림 정보 (비디오/오디오 통계) ═══════════════════════════════════════
  // 재생바 우측 버튼 앞에 정보 아이콘을 두고, 클릭 시 해상도/FPS/비트레이트/코덱/
  // 레이턴시(라이브)와 오디오 정보를 보여준다. 값은 치지직 내부 플레이어 객체
  // (React fiber의 _corePlayer)에서 얻는다.
  function getReactFiber(node) {
    if (!node) return null;
    const key = Object.keys(node).find((k) => k.startsWith("__reactFiber$"));
    return key ? node[key] : null;
  }

  function findCorePlayer() {
    const node =
      document.getElementById("live_player_layout") ||
      document.getElementById("player_layout") ||
      findPlayer();
    let fiber = getReactFiber(node);
    if (!fiber) return null;
    fiber = fiber.return;
    let guard = 0;
    while (fiber && guard++ < 2000) {
      let state = fiber.memoizedState;
      while (state) {
        let value = state.memoizedState;
        if (state.queue?.pending?.hasEagerState) {
          value = state.queue.pending.eagerState;
        } else if (state.baseQueue?.hasEagerState) {
          value = state.baseQueue.eagerState;
        }
        if (value && value._corePlayer) return value._corePlayer;
        state = state.next;
      }
      fiber = fiber.return;
    }
    return null;
  }

  // ── 최대 화질 자동 고정 ────────────────────────────────────────────────────
  // corePlayer.videoTracks 에서 고정 화질(abr/자동 제외) 중 가장 높은 height 트랙에
  // selected=true 를 직접 설정한다(공개 setQuality API 가 없어 이 방식이 유효함을 확인).
  // 이미 그 화질이 선택돼 있으면 아무것도 안 한다(멱등 → 불필요한 개입/재요청 방지).
  function trackHeight(t) {
    const h = Number(t?.height ?? t?._height);
    return Number.isFinite(h) ? h : 0;
  }
  function trackIsAbr(t) {
    const q = String(
      t?._videoQuality || t?.encodingOptionID || t?.label || "",
    ).toLowerCase();
    return q.includes("abr") || q.includes("auto") || q.includes("자동");
  }
  function trackSelected(t) {
    return !!(t?.selected || t?._selected);
  }
  function codecIsPresent(value) {
    const codec = String(value || "")
      .trim()
      .toLowerCase();
    return !!codec && !["unk", "unknown", "none", "null", "-"].includes(codec);
  }
  function trackIsAudioOnly(t) {
    if (!t) return false;
    if (
      t.audioOnly === true ||
      t._audioOnly === true ||
      t.isAudioOnly === true ||
      t._isAudioOnly === true
    ) {
      return true;
    }
    const marker = String(
      t.encodingTrackId ??
        t._encodingTrackId ??
        t.encodingOptionID ??
        t._videoQuality ??
        t.label ??
        t.id ??
        "",
    )
      .toLowerCase()
      .replace(/[\s_-]+/g, "");
    if (marker.includes("audioonly") || marker.includes("radio")) return true;

    const videoCodec = t.videoCodec ?? t._videoCodec ?? t.dataset?.videoCodec;
    const audioCodec = t.audioCodec ?? t._audioCodec ?? t.dataset?.audioCodec;
    const width = Number(t.width ?? t._width ?? t.dataset?.videoWidth);
    const height = trackHeight(t);
    return (
      codecIsPresent(audioCodec) &&
      !codecIsPresent(videoCodec) &&
      !(width > 0) &&
      !(height > 0)
    );
  }
  // 치지직 설정 메뉴의 '라디오 모드' 항목. 메뉴를 열지 않아도 DOM 에 있고 이름이 해시가 아니다(2026-12-24 실측).
  // 켜짐 여부는 안쪽 체크박스의 checked 에만 있다(aria-checked 는 없다). 방송에 들어온 뒤 조금 늦게 생긴다.
  function radioModeItem() {
    const item = findPlayer()?.querySelector(".setting-radio-mode");
    return item && item.style.display !== "none" ? item : null;
  }
  function radioModeOn() {
    return !!radioModeItem()?.querySelector('input[type="checkbox"]')?.checked;
  }
  function playerRadioModeIsActive() {
    const player = findPlayer();
    if (!player) return false;
    if (radioModeOn()) return true;
    const checkedItems = player.querySelectorAll(
      [
        ".pzp-ui-setting-pane-item--checked",
        "[role='menuitemradio'][aria-checked='true']",
        "[role='switch'][aria-checked='true']",
        "button[aria-pressed='true']",
      ].join(","),
    );
    return Array.from(checkedItems).some((item) =>
      /라디오\s*모드|audio\s*only/i.test(
        `${item.getAttribute("aria-label") || ""} ${item.textContent || ""}`,
      ),
    );
  }
  function coreIsAudioOnly(core, tracks) {
    if (playerRadioModeIsActive()) return true;
    const selected = tracks.find((t) => trackSelected(t));
    if (trackIsAudioOnly(selected)) return true;

    const codecs = core?._currentCodecs || core?.srcObject?._currentCodecs;
    return codecIsPresent(codecs?.audio) && !codecIsPresent(codecs?.video);
  }

  // 화질 메뉴 항목(li) prefix 텍스트에서 height 파싱("1080p(원본)"→1080, "자동"→0).
  function qualityItemHeight(li) {
    const txt = String(
      li?.querySelector?.(".pzp-ui-setting-quality-item__prefix")
        ?.textContent || "",
    );
    if (/auto|자동|abr/i.test(txt)) return 0;
    const m = txt.match(/(\d{3,4})\s*p/i);
    return m ? Number(m[1]) : 0;
  }
  function qualityItemIsAuto(li) {
    const txt = String(
      li?.querySelector?.(".pzp-ui-setting-quality-item__prefix")
        ?.textContent || li?.textContent || "",
    ).trim();
    return /^(auto|자동|abr)(?:\b|\s|$)/i.test(txt);
  }
  function findMultiviewQualityMenuItem(value) {
    const list = document.querySelector(
      ".pzp-setting-quality-pane__list-container",
    );
    if (!list) return null;
    if (value !== "auto" &&
        (!/^\d{3,4}$/.test(value) || Number(value) < 144 || Number(value) > 4320))
      return null;
    for (const li of list.querySelectorAll("li.pzp-ui-setting-quality-item")) {
      if (value === "auto" ? qualityItemIsAuto(li) : qualityItemHeight(li) === Number(value))
        return li;
    }
    return null;
  }
  // 화질 메뉴에서 목표 화질 항목(li)과 그 height 를 찾는다.
  // cap>0 이면 'cap 이하 중 가장 높은' 항목을 고른다.
  // cap 이하가 하나도 없으면 가장 낮은 항목으로 내린다. cap=0 이면 최고 화질.
  function findQualityMenuTarget(cap = 0) {
    const list = document.querySelector(
      ".pzp-setting-quality-pane__list-container",
    );
    if (!list) return null;
    let bestLi = null;
    let bestH = 0;
    let lowLi = null;
    let lowH = 0;
    for (const li of list.querySelectorAll("li.pzp-ui-setting-quality-item")) {
      const h = qualityItemHeight(li);
      if (h <= 0) continue;
      if (!lowLi || h < lowH) {
        lowH = h;
        lowLi = li;
      }
      if (cap > 0 && h > cap) continue;
      if (h > bestH) {
        bestH = h;
        bestLi = li;
      }
    }
    if (!bestLi && cap > 0 && lowLi) return { li: lowLi, height: lowH };
    return bestLi ? { li: bestLi, height: bestH } : null;
  }
  // 화질 메뉴에서 '목표 화질 항목이 이미 선택(--checked)돼 있는지'.
  function isMaxQualityMenuChecked(cap = 0) {
    const target = findQualityMenuTarget(cap);
    return (
      !!target &&
      target.li.classList.contains("pzp-ui-setting-pane-item--checked")
    );
  }
  let maxQualityMenuClickAt = 0; // 마지막 메뉴 클릭 시각(중복 클릭 억제)
  // 최고 화질 메뉴 항목(li)을 클릭해 치지직의 정상 화질 변경 경로를 태운다. 이 경로만이
  // 그리드(P2P) 초기화를 정상 실행한다(실측: selected=true 직접 설정은 그리드가 안 붙어
  // Windows 지연 8~10초, 클론 교체 클릭은 그리드 정상+화질 전환+컨트롤바 유지 모두 확인).
  //
  // 클론 교체 트릭: 원본 li 를 클론으로 잠깐 대체해 DOM 에서 빼고, DOM 밖 원본을 .click()
  // 한 뒤 다음 프레임에 원복한다. 이렇게 해야 (a) 치지직이 이 합성 클릭을 정상 화질 변경
  // 으로 처리하고(그리드 포함), (b) 화질 메뉴 UI 가 열리는 부작용을 감춘다. 메뉴를 열고
  // 붙어있는 li 를 그냥 .click() 하면 무반응이다(실측) — 클론 교체가 핵심.
  // 성공(클릭 실행/이미 최고) 시 true.
  function clickMaxQualityMenuItem(cap = 0) {
    const target = findQualityMenuTarget(cap);
    if (!target) return false;
    const bestLi = target.li;
    // 이미 최고 항목이 체크돼 있으면 클릭하지 않는다(멱등).
    if (bestLi.classList.contains("pzp-ui-setting-pane-item--checked"))
      return true;
    // 클릭 직후~--checked 반영 전 사이에 tick/이벤트가 또 클릭하지 않도록 짧게 억제.
    if (Date.now() - maxQualityMenuClickAt < 1500) return true;
    try {
      const parent = bestLi.parentElement;
      if (parent) {
        const clone = bestLi.cloneNode(true);
        parent.replaceChild(clone, bestLi); // 원본을 클론으로 대체(원본은 DOM 밖)
        bestLi.click(); // DOM 밖 원본 클릭 → 정상 화질 변경 경로(그리드 포함)
        requestAnimationFrame(() => {
          try {
            if (clone.parentElement === parent)
              parent.replaceChild(bestLi, clone); // 원복
          } catch {}
        });
      } else {
        bestLi.click();
      }
      maxQualityMenuClickAt = Date.now();
      return true;
    } catch {
      return false;
    }
  }

  // 수동 화질 존중: 사용자가 이 미디어에서 직접 낮은 고정 화질을 고르면 그 뒤론 다시
  // 최고로 올리지 않는다. 미디어(currentPageKey)가 바뀌면 리셋된다.
  let maxQualitySetHeight = 0; // 우리가 마지막으로 고정한 height
  let maxQualityRespectedPage = null; // 사용자 수동 선택을 존중하기로 한 미디어 키
  // 사용자가 '직접' 화질 메뉴를 만진 미디어 키.
  //
  // ⚠ selected 트랙이 우리가 고정한 값과 달라졌다는 것만으로 수동 변경으로 보면 안 된다.
  //   치지직은 ABR·재연결·광고 복귀·SPA 재렌더로도 트랙을 바꾼다. 그걸 수동으로 오판하면
  //   그 미디어 동안 상한 재적용이 영구히 멈춰, 멀티뷰 보조 칸이 1080p 로 남는다.
  //   그래서 '실제 신뢰된 조작' 이 있었을 때만 기록한다.
  let maxQualityUserTouchedPage = null;
  // 우리가 메뉴를 클릭한 직후의 이벤트는 우리 것이다(클론 교체 클릭은 isTrusted=false 지만
  // 그 여파로 뜨는 포인터 이벤트까지 섞이지 않게 짧은 창을 둔다).
  let maxQualityOwnClickUntil = 0;
  function clickMultiviewQualityMenuItem(value) {
    const item = findMultiviewQualityMenuItem(value);
    if (!item) return false;
    if (item.classList.contains("pzp-ui-setting-pane-item--checked")) return true;
    const parent = item.parentElement;
    if (!parent) return false;
    try {
      const clone = item.cloneNode(true);
      parent.replaceChild(clone, item);
      maxQualityOwnClickUntil = Date.now() + 1500;
      item.click();
      requestAnimationFrame(() => {
        try {
          if (clone.parentElement === parent) parent.replaceChild(item, clone);
        } catch {}
      });
      return true;
    } catch {
      return false;
    }
  }

  // 화질 메뉴 안에서 일어난 신뢰된 조작만 사용자 선택으로 친다.
  function watchTrustedQualityChoice(event) {
    if (!event?.isTrusted) return; // 스크립트가 만든 이벤트는 사용자 조작이 아니다
    if (Date.now() < maxQualityOwnClickUntil) return; // 우리 클릭의 여파
    const el = event.target instanceof Element ? event.target : null;
    if (!el) return;
    // 화질 메뉴(항목 또는 그 목록) 안에서 일어난 것만 본다.
    if (
      !el.closest?.(
        "li.pzp-ui-setting-quality-item, .pzp-setting-quality-pane__list-container",
      )
    ) {
      return;
    }
    maxQualityUserTouchedPage = currentPageKey;
  }
  document.addEventListener("pointerup", watchTrustedQualityChoice, true);
  document.addEventListener(
    "keydown",
    (event) => {
      // 키보드로 고르는 경우는 Enter/Space 로 확정된다.
      if (event.key !== "Enter" && event.key !== " ") return;
      watchTrustedQualityChoice(event);
    },
    true,
  );
  let maxQualityCatchupTimer = 0;
  let maxQualitySuspendedForAudioOnly = false;
  let maxQualityResumeAfterAudioOnlyAt = 0;
  const MAX_QUALITY_AUDIO_ONLY_RESUME_DELAY_MS = 2500;
  function suspendMaxQualityForAudioOnly() {
    maxQualitySuspendedForAudioOnly = true;
    maxQualityResumeAfterAudioOnlyAt =
      Date.now() + MAX_QUALITY_AUDIO_ONLY_RESUME_DELAY_MS;
    maxQualitySetHeight = 0;
    maxQualityMenuClickAt = 0;
    if (maxQualityCatchupTimer) {
      clearTimeout(maxQualityCatchupTimer);
      maxQualityCatchupTimer = 0;
    }
  }
  function applyMaxQuality() {
    let initialQualityPending = multiviewInitialQuality !== "none" &&
      !multiviewInitialQualityApplied;
    let initialGlobalPending = multiviewInitialGlobalPending;
    // 멀티뷰 보조 칸은 자동 최고 화질 없이 480p 상한만 적용한다.
    if (!maxQualityAuto && !(maxQualityCap > 0) && !initialQualityPending &&
        !initialGlobalPending) return;
    // 시작 목표보다 먼저 사용자가 화질 메뉴를 골랐다면 그 선택을 우선한다.
    if (initialQualityPending && maxQualityUserTouchedPage === currentPageKey) {
      multiviewInitialQualityApplied = true;
      initialQualityPending = false;
      multiviewInitialGlobalPending = maxQualityAuto || maxQualityCap > 0;
      initialGlobalPending = multiviewInitialGlobalPending;
      if (multiviewInitialGlobalPending && maxQualityRespectManual) {
        multiviewInitialGlobalPending = false;
        maxQualityRespectedPage = currentPageKey;
        return;
      }
      if (!multiviewInitialGlobalPending) return;
    }
    const initialQualityCap = multiviewInitialQuality === "cap-480" ? 480
      : multiviewInitialQuality === "cap-720" ? 720 : 0;
    const qualityTargetCap = initialQualityPending ? initialQualityCap : maxQualityCap;
    // 백그라운드(숨김) 탭에는 최대화질을 강제하지 않는다. 여러 방송 탭을 켜두는 사용자의
    // 경우, 모든 탭을 1080p60(≈8Mbps)으로 강제하면 대역폭·디코드·미디어 메모리가 탭 수만큼
    // 증폭돼 시스템 메모리 폭증 + 간헐적 수 초 버퍼링을 유발했다(실사용 계측: JS 힙/버퍼는
    // 정상인데 탭당 렌더러 1GB+ = 미디어 파이프라인 부하). 숨김 탭은 치지직 기본 ABR 에
    // 맡기고, 탭이 다시 보이면 timeupdate/tick 경로가 이 함수를 다시 불러 그때 최대화질을
    // 건다(가시 탭만 최대화질).
    // 멀티뷰의 역할 상한과 초기 480/720p 목표는 숨김 상태에서도 적용한다.
    if (document.hidden &&
        !["cap-480", "cap-720"].includes(multiviewQualityPolicy) &&
        !(initialQualityPending && initialQualityCap > 0)) return;
    if (
      maxQualitySuspendedForAudioOnly &&
      Date.now() < maxQualityResumeAfterAudioOnlyAt
    ) {
      return;
    }
    // 재생이 아직 시작되지 않았거나(자동재생 대기/사용자 제스처 전) 준비 전이면 개입하지
    // 않는다. 이 시점에 화질을 전환(스트림 재초기화)하면 플레이어 초기화가 깨진다.
    //
    // 안전 게이트: paused=false + readyState>=3 + currentTime>=안정시간 + 플레이어가
    // 'beforeplay/loading 국면이 아님'.
    //  1) currentTime=0(첫 playing 직후)에 전환하면 재생 파이프라인이 끊겨 video 가
    //     readyState=0 으로 죽는다.
    //  2) 결정적: 라이브 입장 시 치지직 플레이어는 재생이 진행돼도(currentTime≈28,
    //     readyState=4) 한동안 루트(.pzp-pc)에 `pzp-pc--beforeplay`/`--loading` 클래스를
    //     유지한다. 이 국면에서 화질을 전환하면(selected=true 든 메뉴 클릭이든) 플레이어가
    //     통째로 재초기화되며 video 가 죽고(readyState=0) 컨트롤바가 사라진다(후킹 로그로
    //     확정: 1080p selected=true 시점 before 가 beforeplay:true·loading:true, 100ms 뒤
    //     readyState=0). currentTime 임계만으론 이 국면을 못 걸러냈다 → beforeplay/loading
    //     클래스가 사라진(=플레이어가 재생 안정 상태) 뒤에만 전환한다.
    // 이벤트(timeupdate)로 계속 재시도하므로, 이 조건을 만족하는 첫 순간 바로 걸린다.
    const MAX_QUALITY_MIN_PLAYED = 1.5;
    const video = findVideo();
    if (
      !video ||
      video.paused ||
      video.readyState < 3 ||
      !(video.currentTime >= MAX_QUALITY_MIN_PLAYED)
    )
      return;
    // 플레이어가 아직 입장 로딩 국면(beforeplay/loading)이면 전환을 미룬다.
    const pzp = findPlayer();
    if (
      pzp &&
      (pzp.classList.contains("pzp-pc--beforeplay") ||
        pzp.classList.contains("pzp-pc--loading"))
    ) {
      return;
    }
    const core = findCorePlayer();
    if (!core) return;
    const tracks = Array.from(core.videoTracks || []);
    if (!tracks.length) return;
    // 라디오 모드도 corePlayer.videoTracks 안의 선택 트랙으로 표현된다. 이 상태에서
    // 최고 영상 트랙을 다시 선택하면 사용자가 라디오 모드를 해제하는 전환과 충돌해
    // 오디오 전용 스트림으로 되돌아갈 수 있으므로 영상 모드 복귀 전까지 개입을 멈춘다.
    if (coreIsAudioOnly(core, tracks)) {
      suspendMaxQualityForAudioOnly();
      return;
    }
    if (maxQualitySuspendedForAudioOnly) {
      // 라디오 해제 직후에는 선택 트랙만 먼저 영상으로 바뀌고 디코더/스트림 전환은
      // 아직 진행 중일 수 있다. 이 과도 상태에서 화질을 다시 바꾸면 라디오 해제와
      // 충돌하므로 실제 영상 프레임이 준비된 뒤 짧은 유예 시간을 두고 재개한다.
      if (
        Date.now() < maxQualityResumeAfterAudioOnlyAt ||
        !(video.videoWidth > 0) ||
        !(video.videoHeight > 0)
      ) {
        return;
      }
      maxQualitySuspendedForAudioOnly = false;
      maxQualityResumeAfterAudioOnlyAt = 0;
      maxQualitySetHeight = 0;
      maxQualityMenuClickAt = 0;
    }
    // 고정 화질(abr 제외) 중 최고 height. 없으면(전부 abr) 개입 안 함.
    const fixed = tracks.filter(
      (t) => !trackIsAbr(t) && !trackIsAudioOnly(t) && trackHeight(t) > 0,
    );
    if (!fixed.length) return;
    // 상한이 있으면 그 이하 중 가장 높은 트랙. 상한 이하가 없으면 가장 낮은 트랙.
    let best = null;
    for (const t of fixed) {
      const h = trackHeight(t);
      if (qualityTargetCap > 0 && h > qualityTargetCap) continue;
      if (!best || h > trackHeight(best)) best = t;
    }
    if (!best && qualityTargetCap > 0) {
      for (const t of fixed)
        if (!best || trackHeight(t) < trackHeight(best)) best = t;
    }
    if (!best) return;
    const bestH = trackHeight(best);
    const selected = tracks.find((t) => trackSelected(t));
    const selH = selected && !trackIsAbr(selected) ? trackHeight(selected) : 0;

    // 시작 목표가 끝난 뒤에는 전역 고정이 켜져 있어도 사용자가 직접 고른
    // 화질을 기본 설정(maxQualityRespectManual)에 맞춰 존중한다.
    if (
      multiviewInitialQuality !== "none" &&
      multiviewInitialQualityApplied &&
      multiviewInitialGlobalPending &&
      maxQualityAuto &&
      maxQualityRespectManual &&
      maxQualityUserTouchedPage === currentPageKey &&
      selected &&
      !trackIsAbr(selected) &&
      selH > 0
    ) {
      multiviewInitialGlobalPending = false;
      maxQualityRespectedPage = currentPageKey;
      return;
    }

    // '수동 변경 존중' 옵션: 우리가 올려둔 상태(maxQualitySetHeight)에서 선택이 바뀌었으면
    // 사용자가 직접 고른 것으로 보고 이 미디어 동안 존중한다.
    //
    // 상한이 없을 때는 더 낮아진 경우만, 상한이 있으면 목표와 달라진 경우를 본다.
    const deviated =
      qualityTargetCap > 0
        ? selH !== maxQualitySetHeight
        : selH < maxQualitySetHeight;
    // 상한이 있으면 플레이어가 자체적으로 화질을 바꿀 수도 있으므로
    // 신뢰된 메뉴 조작이 있었는지 확인한다.
    const multiviewPolicyActive = ["highest", "cap-480", "cap-720"].includes(multiviewQualityPolicy);
    const oneShotQualityActive = initialQualityPending;
    const userChose = multiviewPolicyActive || oneShotQualityActive || qualityTargetCap > 0
      ? maxQualityUserTouchedPage === currentPageKey : true;
    const respectManual = multiviewPolicyActive || oneShotQualityActive || maxQualityRespectManual;
    if (
      respectManual &&
      maxQualitySetHeight > 0 &&
      selected &&
      !trackIsAbr(selected) &&
      selH > 0 &&
      deviated &&
      userChose
    ) {
      maxQualityRespectedPage = currentPageKey;
    }
    if (respectManual && maxQualityRespectedPage === currentPageKey) {
      return; // 이 미디어는 사용자가 고른 화질을 존중
    }

    // 이미 최고 고정 화질이면 손대지 않는다(멱등). 트랙 selected 반영이 늦어도, 화질
    // 메뉴상 최고 항목이 이미 체크돼 있으면 전환된 것이니 중복 클릭하지 않는다.
    if (
      (qualityTargetCap > 0 ? selH === bestH : selH >= bestH) ||
      isMaxQualityMenuChecked(qualityTargetCap)
    ) {
      maxQualitySetHeight = bestH;
      if (initialQualityPending) {
        multiviewInitialQualityApplied = true;
        multiviewInitialGlobalPending = maxQualityAuto || maxQualityCap > 0;
        if (multiviewInitialGlobalPending)
          window.setTimeout(() => applyMaxQuality(), 1600);
      } else if (initialGlobalPending) {
        multiviewInitialGlobalPending = false;
      }
      return;
    }
    // 화질 전환: 화질 메뉴 최고 항목을 '클론 교체 트릭'으로 클릭한다.
    //
    // 검증 히스토리(모두 실측):
    //  - 클론 교체 .click(): 치지직의 정상 화질 변경 경로를 타 그리드(P2P)까지 초기화되고,
    //    화질 전환·컨트롤바 유지도 정상(수동 1회 실행으로 확인: 480p→1080p, beforeplay=false,
    //    controls=true, 그리드 실행). 1.18.0 에서 쓰던 방식.
    //  - 붙어있는 li 를 그냥 .click()(클론 교체 없이): 무반응(화질 안 바뀜). 클론 교체가 핵심.
    //  - selected=true 직접 설정: 화질은 바뀌지만 정상 경로를 우회해 그리드가 안 붙고 지연이
    //    8~10초 남는다 → 클릭 실패 시의 폴백으로만 쓴다.
    //
    // 과거 이 방식이 컨트롤바를 깼던 건 클론 교체 자체가 아니라, 재초기화 과도 상태
    // (beforeplay/loading)에서 클릭이 걸렸기 때문이다. 위 안전 게이트(beforeplay/loading
    // 없음 + currentTime>=1.5)가 그 타이밍을 막으므로 이제 안전하다.
    if ((multiviewPolicyActive || oneShotQualityActive) &&
        Date.now() - maxQualityMenuClickAt < 1500) return;
    maxQualityOwnClickUntil = Date.now() + 1500; // 이 사이의 이벤트는 우리 것이다
    if (!clickMaxQualityMenuItem(qualityTargetCap)) {
      if (multiviewPolicyActive || oneShotQualityActive) {
        // 멀티뷰에서는 치지직 메뉴 경로가 없을 때 내부 트랙을 직접 선택하지 않는다.
        maxQualityMenuClickAt = Date.now();
        return;
      }
      try { best.selected = true; } catch {}
    }
    maxQualitySetHeight = bestH; // 우리가 올린 기준값 기록
    if (initialQualityPending) {
      multiviewInitialQualityApplied = true;
      multiviewInitialGlobalPending = maxQualityAuto || maxQualityCap > 0;
      if (multiviewInitialGlobalPending)
        window.setTimeout(() => applyMaxQuality(), 1600);
    } else if (initialGlobalPending) {
      multiviewInitialGlobalPending = false;
    }
    // 화질 전환은 스트림을 재초기화한다. 입장 후 480p 로 재생되던 중 전환하면 재초기화가
    // 라이브 엣지가 아니라 과거 지점에서 재개돼 지연이 남을 수 있다(실측). 라이브 페이지에
    // 한해 전환 뒤 따라잡기로 엣지에 복귀시킨다.
    if (currentPageKey && currentPageKey.startsWith("live:")) {
      scheduleMaxQualityLiveEdgeCatchup();
    }
  }

  // 화질 전환 뒤 라이브 엣지 복귀.
  //
  // 계측 로그로 확인한 사실: 화질 전환(스트림 재초기화)은 새 타임라인을 currentTime≈0
  // 으로 다시 시작하는데, 그 시작점이 '현재 라이브 엣지'가 아니라 '수십 초 전 버퍼
  // 시작점'일 수 있다(비결정적: 5번 중 3번은 지연 ~30초, 2번은 3~4초).
  //
  // 처리: 재초기화가 안정돼 지연이 관측되기 시작하면, 기존 라이브 따라잡기(startSyncCatchUp)
  // 를 한 번 발동시킨다. 이 함수가 '큰 지연(즉시 이동 기준 이상)이면 라이브 엣지로
  // 즉시 점프, 그 미만이면 1.5배속으로 목표(syncCfg.target)까지 부드럽게 따라잡기'를 이미
  // 다 한다(스톨 감지·안전 시간·컨트롤 유지 포함). 직접 seek 을 만들지 않고 검증된 경로를
  // 재사용한다 → 큰 지연만 점프, 중간 지연은 배속으로 자연스럽게(화면 급전환 최소화).
  //
  // 주의: 전환 직후엔 재초기화 중이라 currentTime/seekable/_getLiveLatency 가 null·0·출렁이는
  // 과도 상태다. 이 구간에 개입하면 무의미/역효과이므로, '재생이 진행 중이고 지연이 실제로
  // 관측될 때'까지 기다렸다가 발동한다.
  function scheduleMaxQualityLiveEdgeCatchup() {
    if (maxQualityCatchupTimer) return; // 이미 진행 중
    const startedPageKey = currentPageKey;
    let tries = 0;
    const MAX_TRIES = 16; // 재초기화 안정까지 넉넉히(약 12초)
    const FIRST_DELAY = 1500; // 재초기화가 끝나 지연이 관측되기 시작할 시간
    const RETRY_INTERVAL = 700;
    const step = () => {
      maxQualityCatchupTimer = 0;
      // 페이지가 바뀌었거나 기능이 꺼졌으면 중단.
      if (!maxQualityAuto || currentPageKey !== startedPageKey) return;
      const core = findCorePlayer();
      const tracks = Array.from(core?.videoTracks || []);
      if (core && tracks.length && coreIsAudioOnly(core, tracks)) {
        suspendMaxQualityForAudioOnly();
        return;
      }
      const video = findVideo();
      const lat = getLiveLatencySeconds();
      // 아직 재초기화 과도 상태(지연 미관측/재생 정지/seekable 없음)면 기다린다.
      if (
        lat == null ||
        !video ||
        video.paused ||
        video.readyState < 3 ||
        !video.seekable?.length
      ) {
        if (++tries < MAX_TRIES) {
          maxQualityCatchupTimer = window.setTimeout(step, RETRY_INTERVAL);
        }
        return;
      }
      // 사용자가 되감기로 과거를 보는 중(hlsSeekLocked)이면 라이브로 끌어당기지 않는다
      // (화질 전환이 되감기 중에 트리거돼도 원점 복귀 방지).
      if (hlsSeekLocked) return;
      // 지연이 관측됨 → 따라잡기 발동(내부에서 점프/배속을 지연 크기에 따라 선택). 이미
      // 엣지 근처(lat < syncCfg.enable)면 startSyncCatchUp 이 스스로 no-op 한다.
      startSyncCatchUp();
      // 발동은 한 번이면 충분(startSyncCatchUp 이 목표까지 자체 루프로 따라잡는다).
    };
    maxQualityCatchupTimer = window.setTimeout(step, FIRST_DELAY);
  }

  // 최대 화질 고정을 '재생이 안정되는 즉시' 걸기 위해 video 이벤트에 바인딩한다.
  // 폴링 tick(주기적) 만 의존하면 최고화질 전환이 늦어 저화질 구간이 길어진다.
  // 핵심은 timeupdate — currentTime 이 0을 벗어나는 첫 순간(applyMaxQuality 의 안전
  // 게이트를 통과하는 가장 이른 시점)에 곧바로 호출돼 전환이 빨리 걸린다. playing/
  // loadeddata 는 게이트(currentTime>0)에 대부분 막히지만, 이미 진행 중인 영상에 늦게
  // 바인딩된 경우를 위한 보조 트리거로 함께 둔다. applyMaxQuality 는 멱등이라 이미
  // 최고화질이면 no-op(timeupdate 가 자주 와도 비용 미미).
  const boundMaxQualityVideos = new WeakSet();
  // 상한 모드에서 timeupdate 로 재시도한 마지막 시각(초당 한 번으로 제한).
  let lastCapProgressAt = 0;

  function bindMaxQualityEvents() {
    // ⚠ 상한만 걸린 경우(멀티뷰 보조 칸)에도 이벤트를 걸어야 한다. 예전에는
    //   maxQualityAuto 만 봤는데, 보조 칸은 그 값이 false 라(상한만 쓴다) 재시도
    //   리스너가 아예 붙지 않았다. 그래서 입장 로딩 국면(beforeplay/loading)에
    //   막힌 첫 시도가 실패하면 480p 를 다시 걸 기회가 없어 1080p 로 남았고,
    //   탭을 전환해야(visibilitychange 경로) 뒤늦게 정리됐다.
    //   applyMaxQuality 의 진입 조건과 같은 기준을 쓴다.
    if (!maxQualityAuto && !(maxQualityCap > 0) &&
        !(multiviewInitialQuality !== "none" && !multiviewInitialQualityApplied) &&
        !multiviewInitialGlobalPending) return;
    const video = findVideo();
    if (!(video instanceof HTMLVideoElement)) return;
    if (!boundMaxQualityVideos.has(video)) {
      boundMaxQualityVideos.add(video);
      // 이벤트 경로는 '진입 직후 최고화질을 빨리 걸기' 용도다. 한 번 걸고 나면
      // (maxQualitySetHeight>0) 이후 드리프트 보정은 tick 폴링이 담당하므로, timeupdate
      // (초당 여러 번)마다 applyMaxQuality 의 fiber 탐색(findCorePlayer)을 반복하지 않게
      // 조기 반환한다 — 여러 방송 탭을 켰을 때의 누적 CPU 부하를 줄인다.
      const onProgress = () => {
        if (maxQualityRespectedPage === currentPageKey) return;
        // 한 번 걸고 나면 드리프트 보정은 tick 폴링이 맡으므로 여기서 빠진다.
        // 멀티뷰 보조 칸은 tick 이 드물 수 있어 실제 480p가 적용될 때까지
        // timeupdate에서도 재시도한다.
        if ((["cap-480", "cap-720"].includes(multiviewQualityPolicy) && maxQualityCap > 0) ||
            (multiviewInitialQuality !== "none" && !multiviewInitialQualityApplied) ||
            multiviewInitialGlobalPending) {
          // ⚠ timeupdate 는 초당 여러 번 온다. applyMaxQuality 는 '이미 맞음' 을
          //   판정하기까지 fiber 탐색(findCorePlayer)을 하므로 그대로 두면 칸 수
          //   만큼 비용이 곱해진다. 초당 한 번으로 충분하다.
          const now = Date.now();
          if (now - lastCapProgressAt < 1000) return;
          lastCapProgressAt = now;
          applyMaxQuality();
          return;
        }
        if (maxQualitySetHeight > 0) return;
        applyMaxQuality();
      };
      video.addEventListener("timeupdate", onProgress);
      video.addEventListener("playing", onProgress);
      video.addEventListener("loadeddata", onProgress);
    }
    // 이미 안정 재생 중(이벤트를 놓친 뒤 바인딩됐을 수 있음)이면 즉시 1회 시도.
    // 실제 임계 판정은 applyMaxQuality 내부 게이트가 하므로 여기선 대략만 거른다.
    if (!video.paused && video.readyState >= 3 && video.currentTime > 0) {
      applyMaxQuality();
    }
  }

  // ── PC 시계 보정 ──────────────────────────────────────────────────────────
  // 치지직 _getLiveLatency() 는 'PC 시계(Date.now) − 수신 서버가 그 장면을 받은 서버 시각(ingest-utc)' 이다
  // (player-vendor 번들 확인). PC 시계가 서버보다 5초 빠르면 지연이 5초 크게 나온다. 그래서 날마다 숫자가
  // 9~12초 → 2~3초 → 6.5~7.5초로 바뀌는데 실제 화면·채팅 차이는 1.5~3초인 PC 가 있었고, 따라잡기 기준이
  // 통째로 밀려 목표에 닿지 못했다.
  // 같은 출처(chzzk.naver.com) HEAD 응답의 Date 헤더(서버 시각, 초 단위)로 PC 시계 차이를 잰다.
  // ⚠ api.chzzk.naver.com 은 다른 출처라 Date 헤더를 스크립트가 읽을 수 없다(CORS 노출 헤더 아님).
  // 한 번에 몇 번 재서 '서버 시각 ∈ [Date, Date+1초)' 구간을 겹쳐 오차를 줄인다.
  const CLOCK_SAMPLE_COUNT = 4;
  const CLOCK_SAMPLE_GAP_MS = 260; // 초 경계를 고르게 지나도록 1초를 나누어 잰다
  const CLOCK_REFRESH_MS = 30 * 60 * 1000;
  const CLOCK_RETRY_MS = 60 * 1000; // 재지 못했으면 1분 뒤 다시
  const CLOCK_APPLY_MIN_MS = 500; // 이보다 작은 차이는 보정하지 않는다(측정 오차 수준)
  const CLOCK_MAX_SPREAD_MS = 1500; // 구간이 이보다 넓으면(응답이 느렸다) 믿지 않는다
  let clockOffsetMs = 0; // PC 시계 − 서버 시계(+ 면 PC 가 빠르다). 보정에 쓰는 값
  let clockMeasuring = false;
  let clockNextAt = 0;
  async function measureClockOffset() {
    if (clockMeasuring) return;
    clockMeasuring = true;
    let lo = -Infinity;
    let hi = Infinity;
    try {
      for (let i = 0; i < CLOCK_SAMPLE_COUNT; i += 1) {
        if (i) await new Promise((r) => setTimeout(r, CLOCK_SAMPLE_GAP_MS));
        const sentAt = Date.now();
        const res = await fetch(`${location.origin}/`, {
          method: "HEAD",
          cache: "no-store",
          credentials: "same-origin",
        });
        const receivedAt = Date.now();
        const serverAt = Date.parse(res.headers.get("date") || "");
        if (!Number.isFinite(serverAt)) continue;
        // 응답을 만든 순간: 서버 시각 ∈ [serverAt, serverAt+1000), PC 시각 ∈ [sentAt, receivedAt]
        lo = Math.max(lo, sentAt - serverAt - 1000);
        hi = Math.min(hi, receivedAt - serverAt);
      }
      const known = Number.isFinite(lo) && Number.isFinite(hi) && hi >= lo && hi - lo <= CLOCK_MAX_SPREAD_MS;
      if (known) {
        const offset = (lo + hi) / 2;
        clockOffsetMs = Math.abs(offset) >= CLOCK_APPLY_MIN_MS ? Math.round(offset) : 0;
      }
      clockNextAt = Date.now() + (known ? CLOCK_REFRESH_MS : CLOCK_RETRY_MS);
    } catch {
      clockNextAt = Date.now() + CLOCK_RETRY_MS;
    } finally {
      clockMeasuring = false;
    }
  }
  // 치지직 지연(ms)에서 PC 시계 차이를 뺀다. 라이브에서 처음 읽을 때 재기 시작한다(다시보기는 재지 않음).
  function correctLiveLatencyMs(ms) {
    if (!Number.isFinite(ms)) return ms;
    if (!clockMeasuring && Date.now() >= clockNextAt) void measureClockOffset();
    return ms - clockOffsetMs;
  }

  // 라이브 지연(초). _getLiveLatency()는 ms를 반환한다(PC 시계 차이는 뺀다). core를 받으면 재사용.
  // 마지막으로 잰 값과 시각을 남긴다(채팅 입력창 지연 표시가 따라잡기 버튼이 막 잰 값을
  // 다시 쓴다 — findCorePlayer 의 React 트리 탐색을 1초에 두 번 하지 않게).
  let lastLiveLatencyValue = null;
  let lastLiveLatencyAt = 0;
  function getLiveLatencySeconds(core = null) {
    let value = null;
    try {
      const c = core || findCorePlayer();
      const ms = correctLiveLatencyMs(c?.srcObject?._getLiveLatency?.());
      value = Number.isFinite(ms) ? ms / 1000 : null;
    } catch {}
    lastLiveLatencyValue = value;
    lastLiveLatencyAt = Date.now();
    diagLatency(value);
    return value;
  }

  // ── 문제 진단 기록(diagContent.js) ───────────────────────────────────────────
  // 설정 > 문제 진단에서 기록 중일 때만 확장이 한 동작(따라잡기·즉시 이동·멈춤 복구 등)을 알린다.
  // ⚠ 진단을 위해 플레이어 함수를 새로 부르지 않는다. 지연도 다른 기능이 이미 잰 값만 넘긴다.
  const DIAG_LATENCY_MS = 2000;
  let diagOn = false;
  let diagLatencyAt = 0;
  window.addEventListener("message", (event) => {
    if (event.source === window && event.data?.source === "cheese-diag-state") diagOn = event.data.recording === true;
  });
  try {
    window.postMessage({ source: "cheese-diag-state-request" }, location.origin);
  } catch {}
  function diagEvent(kind, data = {}) {
    if (!diagOn) return;
    try {
      window.postMessage({ source: "cheese-diag-event", kind, data }, location.origin);
    } catch {}
  }
  function diagLatency(value) {
    if (!diagOn || !Number.isFinite(value)) return;
    const now = Date.now();
    if (now - diagLatencyAt < DIAG_LATENCY_MS) return;
    diagLatencyAt = now;
    diagEvent("latency", { v: value });
  }

  // ── 채팅 입력창 안내 문구 자리에 라이브 지연 ─────────────────────────────────
  // '채팅 입력창 안내 문구 숨김'의 하위 옵션. 숨긴 '채팅을 입력해주세요 (J)' 대신 지금 지연을
  // 안내 문구(placeholder)로 보인다. 값은 실시간 따라잡기 버튼과 같은 플레이어 지연이다.
  // 원래 문구는 속성에 보관했다가 끄면 되돌린다. 치지직은 입력창을 자주 새로 만들므로 1초
  // 마다 지금 입력창에 다시 건다. content.css 는 이 속성이 붙은 입력창의 문구는 숨기지 않고,
  // content.js 의 입력창 찾기는 이 속성으로도 입력창을 알아본다(문구에 '채팅'이 없다).
  const LATENCY_PLACEHOLDER_ATTR = "data-cheese-latency-placeholder";
  let latencyPlaceholderOn = false;
  let latencyPlaceholderBuffer = true; // 지연 옆에 버퍼도 붙인다(설정 '버퍼도 함께 표시')
  const LATENCY_PLACEHOLDER_REFRESH_MS = 500;
  let latencyPlaceholderTimer = 0;
  let latencyPlaceholderApplied = false; // 되돌릴 입력창이 있을 때만 문서를 찾는다

  function restoreLatencyPlaceholders() {
    if (!latencyPlaceholderApplied) return;
    latencyPlaceholderApplied = false;
    document.querySelectorAll(`textarea[${LATENCY_PLACEHOLDER_ATTR}]`).forEach((textarea) => {
      textarea.placeholder = textarea.getAttribute(LATENCY_PLACEHOLDER_ATTR) || "";
      textarea.removeAttribute(LATENCY_PLACEHOLDER_ATTR);
    });
  }

  // 이 페이지의 지연(초)과 버퍼(초). 따라잡기 버튼이 1.5초 안에 잰 지연이 있으면 그대로 쓴다.
  function measureLatencyAndBuffer(withBuffer) {
    const latency = Date.now() - lastLiveLatencyAt < 1500
      ? lastLiveLatencyValue
      : getLiveLatencySeconds();
    // '버퍼도 함께 표시'를 끄면 영상도 찾지 않는다.
    const ahead = withBuffer && Number.isFinite(latency) ? bufferAheadSeconds(findVideo()) : null;
    return { latency, ahead };
  }

  // 멀티뷰 채팅 칸(/live/<채널>/chat)은 영상이 없어 지연·버퍼를 잴 수 없다. 같은 채널의 영상 칸이
  // 같은 출처 iframe 이므로, 영상 칸은 창에 읽기 함수만 걸어 두고(스스로 주기 작업을 하지 않는다)
  // 채팅 칸이 문구를 고칠 때 그 함수를 부른다. 영상 칸이 없으면(채팅만 띄운 채널) 문구를 되돌린다.
  const LATENCY_PROBE_KEY = "__cheesePlatterLatencyProbe";
  if (multiviewSlotId && !multiviewMixerIsVideo) {
    try {
      Object.defineProperty(window, LATENCY_PROBE_KEY, {
        value: (withBuffer) => measureLatencyAndBuffer(withBuffer === true),
        configurable: true,
      });
    } catch {}
  }
  const multiviewChatChannelId = (() => {
    if (window.top === window) return "";
    if (multiviewFrameParams().get("cheeseMultiChat") !== "1") return "";
    return location.pathname.match(/^\/live\/([0-9a-f]{32})\/chat\/?$/i)?.[1]?.toLowerCase() || "";
  })();
  let multiviewChatProbeFrame = null;
  function readMultiviewChatLatency(withBuffer) {
    const probeOf = (frame) => {
      try {
        if (!frame || frame === window || frame.closed) return null;
        const id = frame.location.pathname.match(/^\/live\/([0-9a-f]{32})\/?$/i)?.[1]?.toLowerCase();
        const probe = id === multiviewChatChannelId ? frame[LATENCY_PROBE_KEY] : null;
        return typeof probe === "function" ? probe : null;
      } catch {
        return null; // 다른 출처이거나 이동 중
      }
    };
    let probe = probeOf(multiviewChatProbeFrame);
    if (!probe) {
      multiviewChatProbeFrame = null;
      try {
        const frames = window.parent.frames;
        for (let i = 0; i < frames.length && !probe; i += 1) {
          probe = probeOf(frames[i]);
          if (probe) multiviewChatProbeFrame = frames[i];
        }
      } catch {}
    }
    try {
      const value = probe?.(withBuffer);
      return { latency: Number(value?.latency), ahead: value?.ahead == null ? null : Number(value.ahead) };
    } catch {
      return { latency: null, ahead: null };
    }
  }

  function updateLatencyPlaceholder() {
    if (document.hidden) return;
    // 멀티뷰 영상 칸은 채팅을 접어 두므로 쓰지 않는다(칸마다 1초 작업이 곱해진다).
    const textarea = location.pathname.startsWith("/live/") && !multiviewSlotId
      ? document.querySelector("aside#aside-chatting textarea")
      : null;
    if (!(textarea instanceof HTMLTextAreaElement)) {
      restoreLatencyPlaceholders();
      return;
    }
    // 글을 쓰는 중이면 안내 문구가 안 보이므로 재지 않는다.
    if (textarea.value) return;
    // 멀티뷰 채팅 칸은 같은 채널 영상 칸에서 읽는다. 팝업 채팅은 영상이 없어 잴 수 없으므로 그대로 둔다.
    const { latency, ahead } = multiviewChatChannelId
      ? readMultiviewChatLatency(latencyPlaceholderBuffer)
      : measureLatencyAndBuffer(latencyPlaceholderBuffer);
    if (!Number.isFinite(latency)) {
      restoreLatencyPlaceholders();
      return;
    }
    latencyPlaceholderApplied = true;
    if (!textarea.hasAttribute(LATENCY_PLACEHOLDER_ATTR)) {
      textarea.setAttribute(LATENCY_PLACEHOLDER_ATTR, textarea.placeholder || "");
    }
    // 버퍼(재생 위치부터 받아 둔 초)를 함께 보인다. 지연이 커지는데 버퍼가 0 에 가까우면 회선 문제다.
    const text = `지연 ${formatLatency(Math.max(0, latency))}` +
      (Number.isFinite(ahead) ? ` · 버퍼 ${ahead.toFixed(1)}초` : "");
    if (textarea.placeholder !== text) textarea.placeholder = text;
  }

  function applyLatencyPlaceholder() {
    if (!latencyPlaceholderOn) {
      if (latencyPlaceholderTimer) {
        window.clearInterval(latencyPlaceholderTimer);
        latencyPlaceholderTimer = 0;
      }
      restoreLatencyPlaceholders();
      return;
    }
    // 0.5초마다 고친다. 라이브 버퍼는 약 1초 주기 톱니라 1초 간격이면 같은 자리만 재서
    // 문구가 몇 분씩 한 값에 멈춰 있었다(실측). 지연은 아래 1.5초 안 재사용으로 여전히 약 1초마다 잰다.
    latencyPlaceholderTimer ||= window.setInterval(updateLatencyPlaceholder, LATENCY_PLACEHOLDER_REFRESH_MS);
    updateLatencyPlaceholder();
  }

  // 라이브 엣지로 즉시 점프(타임머신으로 멀리 과거에 있을 때 1.5배속은 비현실적).
  // corePlayer API → video.seekable.end 순으로 시도. 성공 시 true.
  function jumpToLiveEdge(core = null, video = null) {
    const c = core || findCorePlayer();
    const v = video || findVideo();
    // 라이브 엣지로 복귀하므로 되감기 hls 락을 해제(강제 동기화·버퍼 설정 원복).
    unlockHlsForRewind();
    // corePlayer가 라이브 엣지 이동 API를 노출하면 그걸 우선 사용.
    try {
      if (c && typeof c.seekToLive === "function") {
        c.seekToLive();
        diagEvent("live-jump", { via: "seek-to-live" });
        return true;
      }
    } catch {}
    // 폴백: seekable 끝(라이브 엣지)에서 약간 뒤(목표 지연)로 seek.
    try {
      if (v?.seekable?.length) {
        const end = v.seekable.end(v.seekable.length - 1);
        if (Number.isFinite(end) && end > 0) {
          ourSeekUntil = Date.now() + 1500; // 곧 발생할 seeked는 우리 것 → 무시
          v.currentTime = Math.max(0, end - syncTargetS());
          diagEvent("live-jump", { via: "seekable" });
          return true;
        }
      }
    } catch {}
    return false;
  }

  // ── 되감기 중 hls.js 라이브 엣지 강제 동기화 방지 ─────────────────────────────
  // 치지직 라이브는 hls.js 로 재생되는데, 재생 지연이 hls 의 라이브 지연 상한
  // (liveMaxLatencyDuration/liveSyncDurationCount 기반)을 넘으면 streamController 의
  // synchronizeToLiveEdge 가 media.currentTime 을 라이브 엣지로 '강제 점프'시킨다. 그래서
  // 사용자가 되감기로 지연을 ~30초까지 키우면 원점(라이브)으로 튕겨 되감기가 무의미해진다
  // (실측: FWD 843→875 가 player-vendor 의 synchronizeToLiveEdge 에서 발생).
  //
  // 되감기(사용자가 과거를 보는 중)일 때만 그 강제 동기화를 무력화한다. 라이브 엣지로
  // 복귀하면 원복한다. hls 내부 API 접근은 방어적으로.
  //
  // ⚠ 지난 구간 보관(backBufferLength)은 늘리지 않는다. 과거 backBufferLength=Infinity + maxBufferLength=600
  // 으로 늘렸다가, 여러 방송 시청 시 재생 지난 미디어가 무한 보존돼(시간당 ~수 GB/탭) 메모리가 수십 GB 까지
  // 치솟고 SourceBuffer 비대화로 비주기적 수 초 멈춤이 생기는 심각한 문제가 있었다(실사용 재현).
  // ⚠ 우리 되감기는 서버 DVR 이 아니라 플레이어가 메모리에 남긴 지난 구간(backBufferLength 90초) 안에서 움직인다
  //   (실측 2026-12-08: 90초 되감은 직후 seekable [56,150] = buffered [56,149]). 그래서 되감기는 최대 약 90초다.
  //
  // ── 되감아 있는 동안 버퍼 한도(2026-12-08 사용자 결정, AGENTS.md 예외) ──
  // 실측(치지직 hls 설정): maxBufferLength 30 · maxMaxBufferLength 15 · maxBufferSize 60MB · backBufferLength 90,
  // 1080p 8.384Mbps. hls.js 앞쪽 목표 = min(max(maxBufferLength, maxBufferSize×8/비트레이트), maxMaxBufferLength) = 15초.
  // 90초 되감으면 앞쪽이 15초로 줄 때까지 조각을 받지 않는데, 그 사이 이어질 조각이 라이브 재생 목록(약 30초)에서
  // 빠져 빈틈이 생겼다(1.5배 따라잡기 실측 20~21초, 공식 (되감은 초 − 15)/배속 − 30 과 같다. 1.2배면 약 33초).
  // → 우리 되감기로 라이브에서 뒤에 있는 동안만: 앞쪽 목표를 올려(라이브 끝까지 이어 받게) 빈틈을 막고, 대신 지난
  //   구간 보관을 30초로 줄여 받아 두는 전체 양이 지금과 비슷하게 머물게 한다(크롬 영상 버퍼 한도 약 150MB 에서
  //   hls 가 버퍼를 비우고 한도를 반으로 줄이지 않게). 앞쪽 목표는 '전체 REWIND_BUFFER_BUDGET_BYTES − 지난 구간'을
  //   비트레이트로 나눈 초를 넘지 않는다. 라이브로 돌아오면 원래 값으로 되돌린다.
  //   (치지직 타임머신 재생 목록을 끌어 쓰는 방식은 유료·제한 기능 우회가 될 수 있어 쓰지 않는다.)
  const REWIND_BACK_BUFFER_S = 30;
  const REWIND_BUFFER_BUDGET_BYTES = 140 * 1000 * 1000;
  const REWIND_FORWARD_MAX_S = 150;
  const REWIND_FALLBACK_BITRATE = 10 * 1000 * 1000; // 비트레이트를 모르면 넉넉히 잡는다
  let hlsSeekLocked = false;
  let rewindBufferApplied = null; // { config, holds: [쥐고 있는 값마다 { writes, release }] }
  // Windows 그리드(P2P)로 받는 화질(720p·1080p)은 _mediaController 가 P2P 제어 객체라 hls.js 가 그 안의
  // _hlsController._hls 에 있다(hlsBandwidthBps 와 같다). ⚠ 예전에는 _mediaController._hls 만 봐서 그리드에서는
  // 되감기 보호(강제 동기화 막기)가 걸리지 않았다.
  function getLiveHls(core = null) {
    try {
      const c = core || findCorePlayer();
      const mc = c?.player?._mediaController;
      const hls = mc?._hls || mc?._hlsController?._hls;
      return hls && hls.config && hls.streamController ? hls : null;
    } catch {
      return null;
    }
  }
  // synchronizeToLiveEdge 를 no-op 으로 교체(원본 보관). 1회만 패치.
  function patchHlsSync(hls) {
    const sc = hls.streamController;
    if (sc.__cheeseSyncPatched) return;
    sc.__cheeseSyncOriginal = sc.synchronizeToLiveEdge;
    sc.synchronizeToLiveEdge = function () {}; // 되감기 중엔 아무것도 안 함
    sc.__cheeseSyncPatched = true;
  }
  function unpatchHlsSync(hls) {
    const sc = hls?.streamController;
    if (sc?.__cheeseSyncPatched && sc.__cheeseSyncOriginal) {
      sc.synchronizeToLiveEdge = sc.__cheeseSyncOriginal;
      sc.__cheeseSyncPatched = false;
      sc.__cheeseSyncOriginal = null;
    }
  }
  // 지금 화질 비트레이트(bps). 모르면 REWIND_FALLBACK_BITRATE.
  function rewindBitrate(hls) {
    try {
      const value = Number(hls.levels?.[hls.currentLevel]?.bitrate);
      return Number.isFinite(value) && value > 0 ? value : REWIND_FALLBACK_BITRATE;
    } catch {
      return REWIND_FALLBACK_BITRATE;
    }
  }
  // 되감아 있는 동안의 앞쪽 목표(초): 전체 예산에서 지난 구간 몫을 뺀 만큼, REWIND_FORWARD_MAX_S 까지.
  // 원래 앞쪽 목표보다 작아지지는 않는다.
  function rewindForwardTarget(bitrate, originalForward) {
    const budgetS = (REWIND_BUFFER_BUDGET_BYTES * 8) / bitrate - REWIND_BACK_BUFFER_S;
    return Math.max(originalForward, Math.min(REWIND_FORWARD_MAX_S, Math.floor(budgetS)));
  }
  // 되감아 있는 동안 쥐는 버퍼 값. ⚠ 실측(2026-12-08): 걸고 나서 maxBufferLength 103·backBufferLength 30 은
  //   남았는데 maxMaxBufferLength 만 15 로 되돌아가 있었다 — 치지직 쪽이 이 값을 다시 쓴다(hls.js 는 버퍼가 꽉 찼을
  //   때 반으로 줄일 뿐이라 15 가 나오지 않는다). hls.js 는 min(…, maxMaxBufferLength) 를 쓰므로 이 값이 실제 한도다.
  //   → 쥐는 동안은 값을 속성(getter/setter)으로 고정하고, 그사이 플레이어가 쓴 값은 기억해 두었다가 놓을 때 그
  //   값으로 돌린다(플레이어가 바라던 값을 잃지 않는다). 단 hls.js 가 버퍼가 꽉 차(QuotaExceeded) 한도를 반으로
  //   줄이는 쓰기는 받아들인다(메모리 안전).
  const REWIND_HOLD_KEYS = ["maxBufferLength", "maxMaxBufferLength", "backBufferLength"];
  function holdConfigValue(config, key, value) {
    let held = value;
    let outside = config[key]; // 쥐는 동안 플레이어가 마지막으로 쓴 값(놓을 때 이 값으로)
    let writes = 0;
    Object.defineProperty(config, key, {
      configurable: true,
      enumerable: true,
      get: () => held,
      set: (next) => {
        if (key === "maxMaxBufferLength" && Number.isFinite(next) && Math.abs(next - held / 2) < 0.01) {
          held = next; // hls.js 버퍼 꽉 참 → 반으로
          return;
        }
        outside = next;
        writes += 1;
      },
    });
    return {
      writes: () => writes,
      release() {
        try {
          delete config[key];
          config[key] = outside;
        } catch {}
      },
    };
  }
  // 되감아 있는 동안의 버퍼 한도를 건다(플레이어가 새로 만들어졌으면 새 설정에 다시 건다).
  function applyRewindBuffer(hls) {
    const config = hls?.config;
    if (!config || typeof config !== "object") return;
    if (rewindBufferApplied?.config === config) return;
    if (rewindBufferApplied) restoreRewindBuffer(); // 옛 플레이어 설정은 돌려 두고 새 설정에 건다
    const original = {
      maxBufferLength: config.maxBufferLength,
      maxMaxBufferLength: config.maxMaxBufferLength,
      backBufferLength: config.backBufferLength,
    };
    if (!REWIND_HOLD_KEYS.every((key) => Number.isFinite(original[key]))) return;
    const forward = rewindForwardTarget(rewindBitrate(hls), Math.min(original.maxBufferLength, original.maxMaxBufferLength));
    const want = {
      maxBufferLength: forward,
      maxMaxBufferLength: forward,
      // 지난 구간은 줄이기만 한다(원래 값보다 늘리지 않는다).
      backBufferLength: Math.min(original.backBufferLength, REWIND_BACK_BUFFER_S),
    };
    const holds = [];
    try {
      for (const key of REWIND_HOLD_KEYS) holds.push(holdConfigValue(config, key, want[key]));
    } catch {
      holds.forEach((hold) => hold.release());
      return;
    }
    rewindBufferApplied = { config, holds };
    diagEvent("rewind-buffer", { v: forward });
  }
  function restoreRewindBuffer() {
    const applied = rewindBufferApplied;
    rewindBufferApplied = null;
    if (!applied) return;
    const outsideWrites = applied.holds.reduce((sum, hold) => sum + hold.writes(), 0);
    applied.holds.forEach((hold) => hold.release());
    if (outsideWrites) diagEvent("rewind-buffer-held", { v: outsideWrites });
  }
  // 되감기 락 걸기: 라이브 엣지 강제 동기화를 무력화하고 되감아 있는 동안의 버퍼 한도를 건다.
  function lockHlsForRewind() {
    if (hlsSeekLocked) return;
    const hls = getLiveHls();
    if (!hls) return;
    patchHlsSync(hls);
    applyRewindBuffer(hls);
    hlsSeekLocked = true;
  }
  // 락 해제(라이브 엣지 복귀 시): 강제 동기화·버퍼 한도 원복.
  function unlockHlsForRewind() {
    if (!hlsSeekLocked) return;
    unpatchHlsSync(getLiveHls());
    restoreRewindBuffer();
    hlsSeekLocked = false;
  }
  // 1초마다: 되감아 있는 동안 플레이어가 새로 만들어졌으면(화질 전환 등) 다시 걸고, 라이브 끝 근처로 돌아왔으면
  // (치지직 라이브 단추·재생바로 돌아온 경우 포함) 푼다. 라이브가 아니면 푼다.
  function keepRewindBuffer() {
    if (!hlsSeekLocked) return;
    const video = location.pathname.startsWith("/live/") ? findVideo() : null;
    if (!video) {
      unlockHlsForRewind();
      return;
    }
    let behind = NaN;
    try {
      if (video.seekable.length) behind = video.seekable.end(video.seekable.length - 1) - video.currentTime;
    } catch {}
    if (Number.isFinite(behind) && behind < REWIND_LOCK_MIN_BEHIND_S) {
      unlockHlsForRewind();
      return;
    }
    const hls = getLiveHls();
    if (hls) {
      patchHlsSync(hls);
      applyRewindBuffer(hls);
    }
  }
  window.setInterval(keepRewindBuffer, 1000);

  // 코덱 문자열에서 사람이 읽기 쉬운 이름 추출(예: avc1.4d401f → H.264, mp4a.40.2 → AAC).
  function prettyCodec(codec) {
    if (!codec) return null;
    const c = String(codec).toLowerCase();
    // 치지직이 '알 수 없음'으로 넘기는 값(UNK 등)은 코덱 미상으로 취급 → null 반환해
    // 상위 폴백(오디오 프로파일/audioOnly 트랙/MPD)이 채우게 하고, 그래도 없으면 —(대시)로
    // 표시한다(사용자가 UNK 같은 원문 노출을 보지 않도록).
    if (c === "unk" || c === "unknown" || c === "none" || c === "-")
      return null;
    // 표준 코덱 문자열(avc1.xxx, mp4a.40.2 등)과 함께, 치지직이 720p/1080p(그리드 경유)에서
    // 주는 사람이 읽는 축약형("H264","h264" 등)도 인식한다.
    if (
      c.startsWith("avc1") ||
      c.startsWith("avc3") ||
      c === "h264" ||
      c === "avc"
    )
      return "H.264 (AVC)";
    if (
      c.startsWith("hev1") ||
      c.startsWith("hvc1") ||
      c === "h265" ||
      c === "hevc"
    )
      return "H.265 (HEVC)";
    if (c.startsWith("av01") || c === "av1") return "AV1";
    if (c.startsWith("vp9") || c.startsWith("vp09") || c === "vp9")
      return "VP9";
    if (c.startsWith("vp8") || c === "vp8") return "VP8";
    if (c.startsWith("mp4a") || c === "aac") return "AAC";
    if (c.startsWith("opus") || c === "opus") return "Opus";
    if (c.startsWith("ac-3") || c === "ac3") return "AC-3";
    return codec;
  }

  // 객체에서 여러 후보 키 중 첫 유효 값을 숫자로(문자열 "60"도 60으로) 반환.
  function pickNum(obj, ...keys) {
    if (!obj) return null;
    for (const k of keys) {
      const n = Number(obj[k]);
      if (Number.isFinite(n) && n > 0) return n;
    }
    return null;
  }

  function pickStr(obj, ...keys) {
    if (!obj) return null;
    for (const k of keys) {
      const v = obj[k];
      if (v != null && v !== "") return v;
    }
    return null;
  }

  // 비트레이트 값을 kbps로 정규화: 100000 이상이면 bps로 보고 1000으로 나눔.
  function toKbps(n) {
    if (!Number.isFinite(n) || n <= 0) return null;
    return n >= 100000 ? Math.round(n / 1000) : Math.round(n);
  }

  // DASH MPD(srcObject._mpd)에서 현재 재생 해상도(video.videoHeight)에 가장
  // 가까운 비디오 Representation을 찾는다. 다시보기 ABR의 비트레이트/FPS 보강용.
  function findMpdRepresentation(core, video) {
    try {
      const mpd = (core._srcObject || core.srcObject)?._mpd;
      if (!mpd) return null;
      const periods = Array.isArray(mpd.Period) ? mpd.Period : [mpd.Period];
      const reps = [];
      for (const period of periods) {
        if (!period) continue;
        const asets = Array.isArray(period.AdaptationSet)
          ? period.AdaptationSet
          : [period.AdaptationSet];
        for (const as of asets) {
          if (!as) continue;
          const list = Array.isArray(as.Representation)
            ? as.Representation
            : [as.Representation];
          for (const r of list) {
            if (!r || !r["@width"]) continue; // 비디오 표현만(@width 존재)
            reps.push({
              width: Number(r["@width"]),
              height: Number(r["@height"]),
              bandwidth: r["@bandwidth"],
              frameRate: r["@frameRate"],
              codecs: r["@codecs"],
            });
          }
        }
      }
      if (!reps.length) return null;
      const targetH = video?.videoHeight || 0;
      // 현재 해상도와 height 차이가 가장 작은 표현 선택.
      return reps.reduce((best, r) =>
        Math.abs(r.height - targetH) < Math.abs(best.height - targetH)
          ? r
          : best,
      );
    } catch {
      return null;
    }
  }

  // 라디오 모드(오디오 전용) 오디오 비트레이트(kbps). selected가 ABR이라 비면,
  // ① 실제 트랙들 중 audioBitrate 보유분 ② MPD 오디오 표현 순으로 찾는다.
  function findMpdAudioBitrate(core) {
    try {
      // ① videoTracks(=오디오 전용이어도 트랙 목록은 여기에 있음)에서 실제 값.
      const tracks = Array.from(core.videoTracks || []);
      for (const t of tracks) {
        const br =
          pickNum(t, "audioBitrate", "_audioBitrate") ||
          pickNum(t.dataset || {}, "audioBitRate");
        const k = toKbps(br);
        if (k) return k;
      }
      // ② MPD 오디오 AdaptationSet/Representation(@audioSamplingRate 또는 audio mime).
      const mpd = (core._srcObject || core.srcObject)?._mpd;
      if (mpd) {
        const periods = Array.isArray(mpd.Period) ? mpd.Period : [mpd.Period];
        for (const period of periods) {
          if (!period) continue;
          const asets = Array.isArray(period.AdaptationSet)
            ? period.AdaptationSet
            : [period.AdaptationSet];
          for (const as of asets) {
            if (!as) continue;
            const list = Array.isArray(as.Representation)
              ? as.Representation
              : [as.Representation];
            for (const r of list) {
              if (!r) continue;
              const isAudio =
                r["@audioSamplingRate"] ||
                /audio/i.test(r["@mimeType"] || as["@mimeType"] || "");
              if (!isAudio || r["@width"]) continue; // 비디오 표현 제외
              const k = toKbps(Number(r["@bandwidth"]));
              if (k) return k;
            }
          }
        }
      }
    } catch {}
    return null;
  }

  // 실제 height를 표준 화질 등급(예: 1080→"1080p")으로 매핑한다. 표준 등급에서
  // ±32px 이내면 그 등급으로 본다(인코딩 편차 흡수).
  function heightToGrade(h) {
    if (!Number.isFinite(h) || h <= 0) return null;
    const grades = [144, 240, 360, 480, 720, 1080, 1440, 2160];
    for (const g of grades) {
      if (Math.abs(h - g) <= 32) return `${g}p`;
    }
    return `${h}p`;
  }

  // 출력 장치 샘플레이트(Hz). 믹서 AudioContext가 없을 때 폴백용. 임시 컨텍스트로
  // 1회 읽고 닫은 뒤 캐싱한다(컨텍스트 남발 방지).
  let cachedOutputSampleRate = 0;
  function getOutputSampleRate() {
    if (cachedOutputSampleRate) return cachedOutputSampleRate;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return 0;
      const tmp = new Ctx();
      cachedOutputSampleRate = tmp.sampleRate || 0;
      tmp.close?.();
    } catch {}
    return cachedOutputSampleRate;
  }

  // 재생 위치부터 받아 둔 끝까지(초). 재생 위치가 든 구간만 본다(치지직 재생 통계의 Buffer 와 같은 값).
  // 받아 둔 구간이 하나도 없으면 null, 재생 위치가 구간 밖이면 0.
  function bufferAheadSeconds(video) {
    try {
      const ranges = video?.buffered;
      if (!ranges?.length) return null;
      const t = video.currentTime;
      for (let i = 0; i < ranges.length; i += 1) {
        if (ranges.start(i) <= t + 0.1 && t <= ranges.end(i)) return Math.max(0, ranges.end(i) - t);
      }
      return 0;
    } catch {
      return null;
    }
  }

  // hls.js 가 받은 조각으로 잰 회선 속도(bps). 치지직 재생 통계의 Bandwidth 와 같은 값(hlsjsBandwidthEstimate).
  // 읽기만 한다(플레이어 함수는 부르지 않는다). 못 읽으면 null.
  // Windows 그리드(P2P)로 받는 화질(720p·1080p)은 _mediaController 가 P2P 제어 객체라 _hls 가 없고,
  // hls.js 는 그 안의 _hlsController._hls 에 있다(치지직 플레이어 번들의 P2P 제어 객체 생성자). 그래서 그리드
  // 화질에서만 회선 속도가 비었다 — 치지직 재생 통계는 안쪽 HLS 제어 객체가 보내는 값이라 그대로 보였다.
  function hlsBandwidthBps(core) {
    try {
      const mc = core?.player?._mediaController;
      const value = Number((mc?._hls || mc?._hlsController?._hls)?.bandwidthEstimate);
      return Number.isFinite(value) && value > 0 ? value : null;
    } catch {
      return null;
    }
  }

  function collectStreamInfo() {
    const video = findVideo();
    const info = {
      resolution: null,
      fps: null,
      droppedFrames: null,
      videoBitrate: null,
      videoCodec: null,
      latency: null,
      buffer: null,
      bandwidth: null,
      audioBitrate: null,
      audioCodec: null,
      audioChannels: null,
      audioSampleRate: null,
      isLive: location.pathname.startsWith("/live/"),
      audioOnly: false, // 라디오 모드(오디오 전용)
      // 아래 _접두 필드는 내부 계산용 원시값(표시 안 함).
      _rawVideoCodec: null,
      _w: 0,
      _h: 0,
      _fpsNum: 0,
      _bitrateNum: 0,
    };

    // 0) <video> 표준 값: 프레임 드랍·버퍼
    try {
      const q = video?.getVideoPlaybackQuality?.();
      if (q && q.totalVideoFrames > 0) {
        const pct = (q.droppedVideoFrames / q.totalVideoFrames) * 100;
        info.droppedFrames = `${numberFormat(q.droppedVideoFrames)} / ${numberFormat(q.totalVideoFrames)}` +
          ` (${pct < 0.01 && q.droppedVideoFrames ? "0.01% 미만" : `${pct.toFixed(2)}%`})`;
      }
    } catch {}
    const ahead = bufferAheadSeconds(video);
    if (Number.isFinite(ahead)) info.buffer = `${ahead.toFixed(1)}초`;

    // 1) <video> 표준 API 폴백
    if (video?.videoWidth && video?.videoHeight) {
      info.resolution = `${video.videoWidth}×${video.videoHeight}`;
      info._w = video.videoWidth;
      info._h = video.videoHeight;
    }

    // 2) 치지직 내부 플레이어에서 상세 정보
    try {
      const core = findCorePlayer();
      if (core) {
        const bps = hlsBandwidthBps(core);
        if (bps) info.bandwidth = `${numberFormat(Math.round(bps / 1000))} kbps`;
        const selected =
          Array.from(core.videoTracks || []).find((t) => t.selected) ||
          Array.from(core.videoTracks || []).find((t) => t._selected);
        // 라이브는 selected.dataset에 정밀한 값들이 들어있다.
        const ds = selected?.dataset || {};

        if (selected) {
          // 해상도: width×height를 기본으로, 깨끗한 화질 등급(예: 1080p)을 병기.
          // label("1080pavc1.64002a")엔 코덱이 섞여 있으니 토큰만 추출하고,
          // 다시보기 ABR("Auto")처럼 등급을 못 얻으면 실제 height에서 도출한다.
          const w =
            pickNum(selected, "width", "_width") || pickNum(ds, "videoWidth");
          const h =
            pickNum(selected, "height", "_height") ||
            pickNum(ds, "videoHeight") ||
            video?.videoHeight ||
            null;
          // 화질 등급 원본(고정이면 "1080p", 자동이면 "Auto").
          const rawQuality =
            pickStr(selected, "_videoQuality", "encodingOptionID") ||
            pickStr(selected, "label") ||
            "";
          const isAbr = /^auto$|^abr$/i.test(rawQuality.trim());
          // 표시용 등급: 고정이면 그 등급, 자동이면 실제 height에서 도출.
          let grade = String(rawQuality).match(/\d{3,4}p/)?.[0] || null;
          if (!grade) grade = heightToGrade(h);
          // 자동이면 "자동 · 1080p", 고정이면 "1080p"로 병기.
          const tag = grade
            ? isAbr
              ? `자동 · ${grade}`
              : grade
            : isAbr
              ? "자동"
              : null;
          if (w && h) {
            info.resolution = tag ? `${w}×${h} (${tag})` : `${w}×${h}`;
          } else if (!info.resolution && tag) {
            info.resolution = tag;
          }
          if (w) info._w = w;
          if (h) info._h = h;

          // FPS: 문자열 "60"도 처리(언더스코어/dataset 포함)
          const fps =
            pickNum(selected, "videoFrameRate", "_videoFrameRate") ||
            pickNum(ds, "videoFrameRate");
          if (fps) {
            info.fps = `${Math.round(fps)} fps`;
            info._fpsNum = fps;
          }

          // 비디오 비트레이트(kbps 정규화)
          const vbr =
            pickNum(selected, "videoBitrate", "_videoBitrate") ||
            pickNum(ds, "videoBitRate");
          if (vbr) info._bitrateNum = vbr;
          info.videoBitrate = toKbps(vbr)
            ? `${numberFormat(toKbps(vbr))} kbps`
            : null;

          // 오디오 비트레이트
          const abr =
            pickNum(selected, "audioBitrate", "_audioBitrate") ||
            pickNum(ds, "audioBitRate");
          info.audioBitrate = toKbps(abr)
            ? `${numberFormat(toKbps(abr))} kbps`
            : null;

          // 오디오 채널/샘플속도: dataset 우선
          const ch = pickNum(ds, "audioChannel");
          if (ch) info.audioChannels = `${ch}ch`;
          const sr = pickNum(ds, "audioSamplingRate");
          if (sr) info.audioSampleRate = `${(sr / 1000).toFixed(1)} kHz`;

          // 코덱: track의 codec 필드 우선
          const rawVCodec = pickStr(selected, "videoCodec", "_videoCodec");
          if (rawVCodec) info._rawVideoCodec = rawVCodec;
          info.videoCodec = prettyCodec(rawVCodec) || info.videoCodec;
          info.audioCodec =
            prettyCodec(pickStr(selected, "audioCodec", "_audioCodec")) ||
            info.audioCodec;
          // 치지직이 720p/1080p(그리드 경유)에서 audioCodec 을 "UNK"로 주는 경우
          // prettyCodec 이 null 이 된다. 이때 audioProfile 로 코덱을 추론한다: "LC"/"HE"
          // 등은 AAC 프로파일이므로 AAC 로 표시(로그 확인: audioCodec=UNK 여도
          // audioProfile=LC, audioSamplingRate=48000, 같은 스트림 audioOnly 트랙=AAC).
          if (!info.audioCodec) {
            const ap = pickStr(selected, "audioProfile", "_audioProfile");
            if (ap && /^(lc|he|hev2|main|ltp|ld|eld|aac)/i.test(ap)) {
              info.audioCodec = "AAC";
            }
          }
        }

        // _currentCodecs 폴백 + 채널 보강.
        const codecs = core._currentCodecs;
        if (codecs) {
          if (!info._rawVideoCodec && codecs.video)
            info._rawVideoCodec = codecs.video;
          info.videoCodec = info.videoCodec || prettyCodec(codecs.video);
          info.audioCodec = info.audioCodec || prettyCodec(codecs.audio);
          const ch = pickNum(codecs, "audioChannel");
          if (!info.audioChannels && ch) info.audioChannels = `${ch}ch`;
        }

        // 오디오 코덱 폴백: 아직 못 얻었으면(선택 트랙·_currentCodecs 모두 UNK) 같은
        // 스트림의 audioOnly 트랙 코덱을 쓴다. 로그상 media[].encodingTrack 의
        // audioOnly 트랙은 실제 오디오 코덱(AAC)을 정상 값으로 담고 있다.
        if (!info.audioCodec) {
          try {
            const mediaList = core.srcObject?.data?.media;
            if (Array.isArray(mediaList)) {
              for (const m of mediaList) {
                const at = (m?.encodingTrack || []).find((t) =>
                  /audio/i.test(t?.encodingTrackId || ""),
                );
                const ac = prettyCodec(
                  pickStr(at, "audioCodec", "_audioCodec"),
                );
                if (ac) {
                  info.audioCodec = ac;
                  break;
                }
              }
            }
          } catch {}
        }

        // 라디오 모드(오디오 전용) 감지: 비디오 코덱이 없고 오디오만 있으며 실제
        // 영상 크기도 없는 경우. 이때 비디오 정보는 의미가 없으니 비운다.
        info.audioOnly =
          !!codecs?.audio &&
          !codecs?.video &&
          !info.videoCodec &&
          !(video?.videoWidth > 0);
        if (info.audioOnly) {
          info.resolution = null;
          info.fps = null;
          info.videoBitrate = null;
          info.videoCodec = null;
          // 오디오 비트레이트가 비면 MPD에서 오디오 표현을 찾아 보강.
          if (!info.audioBitrate) {
            const arep = findMpdAudioBitrate(core);
            if (arep) info.audioBitrate = `${numberFormat(arep)} kbps`;
          }
        }

        if (
          info.isLive &&
          typeof core.srcObject?._getLiveLatency === "function"
        ) {
          const lat = correctLiveLatencyMs(core.srcObject._getLiveLatency());
          if (Number.isFinite(lat)) {
            info.latency = `${numberFormat(Math.floor(lat))} ms`;
            // PC 시계를 보정했으면 얼마나 뺐는지 따로 한 줄로 보인다(치지직 원래 값과 다른 이유).
            // 예전에는 지연 값 뒤에 '(PC 시계 +N초 보정)'을 붙여 280px 패널에서 값이 어색하게 꺾였다.
            info.clockFix = clockOffsetMs
              ? `${clockOffsetMs > 0 ? "+" : "−"}${(Math.abs(clockOffsetMs) / 1000).toFixed(1)}초`
              : null;
          }
        }

        // 다시보기(ABR)는 트랙에 비트레이트/FPS가 없다 → DASH MPD에서 현재 재생
        // 해상도에 맞는 Representation을 찾아 채운다.
        if (!info.videoBitrate || !info.fps) {
          const rep = findMpdRepresentation(core, video);
          if (rep) {
            if (!info.fps && pickNum(rep, "frameRate"))
              info.fps = `${Math.round(pickNum(rep, "frameRate"))} fps`;
            const bw = pickNum(rep, "bandwidth");
            if (!info.videoBitrate && toKbps(bw))
              info.videoBitrate = `${numberFormat(toKbps(bw))} kbps`;
            // muxed Representation의 codecs는 "video,audio" 형태
            const repCodecs = String(rep.codecs || "").split(",");
            if (!info.videoCodec && repCodecs[0])
              info.videoCodec = prettyCodec(repCodecs[0].trim());
            if (!info.audioCodec && repCodecs[1])
              info.audioCodec = prettyCodec(repCodecs[1].trim());
          }
        }
      }
    } catch {}

    // 3) 폴백 — 샘플속도: 믹서 AudioContext가 없으면(믹서 미사용) 출력 장치
    // 샘플레이트를 가볍게 조회한다.
    if (!info.audioSampleRate) {
      const sr = audio.ctx?.sampleRate || getOutputSampleRate();
      if (sr) info.audioSampleRate = `${(sr / 1000).toFixed(1)} kHz`;
    }
    try {
      if (!info.audioChannels && audio.source?.channelCount)
        info.audioChannels = `${audio.source.channelCount}ch`;
    } catch {}

    return info;
  }

  // ── 하드웨어(GPU) 가속 감지 ────────────────────────────────────────────────
  // chrome://gpu 의 가속 상태를 읽는 확장 API 는 없다. 대신 WebGL 의 실제 렌더러
  // 문자열(WEBGL_debug_renderer_info)을 읽어 '소프트웨어 렌더러'인지로 가속 여부를
  // 판정한다(chrome://gpu 결론과 대부분 일치). 렌더러는 세션 중 안 바뀌므로 1회만
  // 조회해 캐시한다(작은 canvas 1개 생성 후 폐기 — 지속 부하 없음).
  let gpuAccelCache = null;
  function getGpuAccelInfo() {
    if (gpuAccelCache) return gpuAccelCache;
    let renderer = "";
    let accelerated = null; // true/false/null(판정 불가)
    try {
      const canvas = document.createElement("canvas");
      const gl =
        canvas.getContext("webgl") || canvas.getContext("experimental-webgl");
      if (gl) {
        const dbg = gl.getExtension("WEBGL_debug_renderer_info");
        renderer = dbg
          ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || "")
          : "";
        // 소프트웨어 렌더러 = 가속 꺼짐(거의 확정). 그 외 실제 GPU = 켜짐.
        const sw =
          /swiftshader|llvmpipe|software|basic render|microsoft basic/i.test(
            renderer,
          );
        if (renderer) accelerated = !sw;
        // 컨텍스트 즉시 정리(리소스 남기지 않음).
        gl.getExtension("WEBGL_lose_context")?.loseContext?.();
      } else {
        // WebGL 자체가 없으면 가속이 꺼졌을 가능성이 높지만 확정은 못 함.
        accelerated = false;
        renderer = "no-webgl";
      }
    } catch {
      accelerated = null;
    }
    gpuAccelCache = { accelerated, renderer };
    return gpuAccelCache;
  }
  // 스트림 정보 패널용 표시 문자열. 켜짐/꺼짐/불명.
  function gpuAccelLabel() {
    const { accelerated } = getGpuAccelInfo();
    if (accelerated === true) return "사용 중";
    if (accelerated === false) return "꺼짐";
    return null; // 불명 → 행에서 "—"
  }

  function numberFormat(n) {
    return Number(n).toLocaleString("ko-KR");
  }

  function statsIcon() {
    return `<svg class="pzp-ui-icon__svg" focusable="false" xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <circle cx="18" cy="18" r="9.5" stroke="currentColor" stroke-width="2"></circle>
      <path d="M18 16.4v6" stroke="currentColor" stroke-width="2" stroke-linecap="round"></path>
      <circle cx="18" cy="13" r="1.3" fill="currentColor"></circle>
    </svg>`;
  }

  function createStatsButton() {
    const btn = document.createElement("button");
    btn.className = `${STATS_BUTTON_CLASS} pzp-pc__setting-button pzp-button pzp-pc-ui-button`;
    btn.type = "button";
    btn.setAttribute("aria-label", "스트림 정보");
    btn.setAttribute("aria-expanded", "false");
    btn.innerHTML = `<span class="pzp-button__tooltip pzp-button__tooltip--top">${PlayerButtonMenu.tip("스트림 정보 (Shift+I)")}</span><span class="pzp-ui-icon">${statsIcon()}</span>`;
    return btn;
  }

  // 버튼 key 의 배치 설정("left"|"right")에 맞는 컨트롤 컨테이너를 반환.
  // 버튼 key → 그 key 를 이루는 버튼 클래스들. 되감기/앞으로는 각각 독립 key.
  const PLAYER_BTN_KEY_CLASSES = {
    streamStats: [STATS_BUTTON_CLASS],
    tabMute: [TAB_MUTE_BUTTON_CLASS],
    screenshot: [SCREENSHOT_BUTTON_CLASS],
    // 재생 속도는 말풍선 기준점 때문에 래퍼로 감싸므로 래퍼를 옮긴다.
    speed: [SPEED_CONTROL_CLASS],
    commentTs: [COMMENT_TS_BUTTON_CLASS],
    chatRecap: [CHAT_RECAP_BUTTON_CLASS],
    // 방장·매니저·파트너 채팅·채팅 활성도도 content.js 가 오른쪽 컨트롤에 만든다(클래스로 옮긴다).
    roleChat: ["cheese-role-chat-button"],
    // 구간 반복도 패널 기준점 때문에 래퍼로 감싸 래퍼를 옮긴다.
    abLoop: [AB_LOOP_CONTROL_CLASS],
    chatGraph: ["cheese-chat-graph-button"],
    rewind: [REWIND_BUTTON_CLASS],
    forward: [FORWARD_BUTTON_CLASS],
    sync: [SYNC_BUTTON_CLASS],
    quality: [QUALITY_BUTTON_CLASS],
    radio: [RADIO_BUTTON_CLASS],
  };

  // 네이티브 볼륨 컨트롤(우리 믹서/필터 래퍼가 아닌 것)만 반환. ⚠ 믹서 버튼 래퍼도
  // pzp-pc__volume-control 클래스를 달고 있어, 단순 :scope > .pzp-pc__volume-control 은
  // 믹서까지 매칭한다. seek '볼륨 뒤' 앵커가 믹서 래퍼를 잡아버리면 배치가 뒤엉켜
  // 무한 재삽입이 났다. 그래서 네이티브 볼륨만 콕 집어 앵커로 쓴다.
  function nativeVolumeControl(controls) {
    return (
      Array.from(
        controls.querySelectorAll(":scope > .pzp-pc__volume-control"),
      ).find(
        (el) =>
          !el.classList.contains(CONTROL_CLASS) &&
          !el.classList.contains("cheese-video-filter-control"),
      ) || null
    );
  }

  function sideControls(player, key) {
    const side = playerButtonSide.side[key] === "left" ? "left" : "right";
    return (
      player.querySelector(`.pzp-pc__bottom-buttons-${side}`) ||
      player.querySelector(".pzp-pc__bottom-buttons-right") ||
      player.querySelector(".pzp-pc__bottom-buttons-left")
    );
  }

  // 버튼이 왼쪽으로 배치될 때의 삽입 앵커: 우리 오디오 믹서/비디오 필터 컨트롤 '뒤'에
  // 넣는다(볼륨 컨트롤 다음). left 컨테이너가 아니거나 앵커 기준이 없으면 null(=맨 끝
  // append). 이렇게 하면 왼쪽으로 옮긴 버튼들이 믹서·필터 뒤에 순서대로 붙는다.
  function leftInsertAnchor(controls) {
    if (
      !controls ||
      !controls.classList.contains("pzp-pc__bottom-buttons-left")
    )
      return null;
    // 우리 컨트롤(믹서/필터) 중 DOM상 가장 뒤에 있는 것의 다음 형제를 앵커로.
    const ours = controls.querySelectorAll(
      ".cheese-audio-mixer-control, .cheese-video-filter-control",
    );
    const last = ours.length ? ours[ours.length - 1] : null;
    return last ? last.nextSibling : null;
  }

  // key 버튼의 최초 삽입 앵커(대략 위치). 정확한 그룹 내 순서는 arrangePlayerButtons 가
  // 마무리한다. left면 믹서/필터 뒤, right면 호출부가 준 rightAnchor.
  function insertAnchorFor(controls, key, rightAnchor) {
    if (playerButtonSide.side[key] === "left")
      return leftInsertAnchor(controls);
    return rightAnchor;
  }

  // grp 그룹에서 slot.after 앵커의 '기준 엘리먼트'를 반환한다(그 '뒤'에 우리 버튼을 붙인다).
  // - 네이티브 앵커: 그 엘리먼트. 현재 DOM 에 없으면 앵커 순서상 다음으로 존재하는 앵커로 폴백.
  //   (믹서/필터 앵커는 기능이 꺼져 있으면 DOM 에 없어 다음 앵커로 폴백.)
  // - START: 우측 그룹은 null(맨 앞). 좌측 그룹은 '재생 버튼 앞'에 끼우면 안 되므로(믹서
  //   슬라이더 호버 등으로 DOM 이 흔들려 우리 버튼이 매 tick 재삽입=무한 깜빡임) 볼륨/믹서/
  //   필터 등 좌측 네이티브 앵커 중 '실제 존재하는 마지막' 엘리먼트 뒤에 놓는다.
  function resolveAnchorEl(controls, grp, after) {
    const order = PLAYER_BTN_ANCHOR_ORDER[grp];
    if (after && after !== "START") {
      const startIdx = order.indexOf(after);
      const settingIdx = order.indexOf("pzp-setting-button");
      if (startIdx >= 0) {
        for (let i = startIdx; i < order.length; i++) {
          // 볼륨 앵커는 네이티브 볼륨만 겨냥(믹서 래퍼도 pzp-pc__volume-control 이라 제외).
          const el =
            order[i] === "pzp-pc__volume-control"
              ? nativeVolumeControl(controls)
              : controls.querySelector(`:scope > .${order[i]}`);
          // 설정 앞(샵·클립·PIP 뒤)에 두기로 한 버튼은 그 앵커가 없어도 설정 뒤로 넘기지 않는다. 앞쪽에서 가장
          // 가까운 앵커 뒤에 두고, 그것도 없으면 맨 앞에 둔다.
          if (el && grp === "right" && i >= settingIdx && startIdx < settingIdx) {
            for (let j = startIdx - 1; j >= 0; j--) {
              const before = controls.querySelector(`:scope > .${order[j]}`);
              if (before) return before;
            }
            return null;
          }
          if (el) return el; // 이 네이티브 뒤에 붙인다
        }
      }
    }
    // START. 우측은 맨 앞(null). 좌측은 '재생 버튼 앞'에 끼우면 안 되므로(무한 깜빡임)
    // 볼륨/믹서/필터 뒤에 놓는다. 믹서/필터가 있으면 그중 마지막 뒤, 없으면 볼륨 뒤,
    // 그것도 없으면 재생 버튼 뒤. (live_time '실시간' 배지는 START 기준에서 제외.)
    if (grp === "left") {
      const ours = controls.querySelectorAll(
        ".cheese-audio-mixer-control, .cheese-video-filter-control",
      );
      if (ours.length) return ours[ours.length - 1];
      return (
        nativeVolumeControl(controls) ||
        controls.querySelector(":scope > .pzp-playback-switch") ||
        null
      );
    }
    return null; // 우측 START(맨 앞) 또는 좌측에 기준 앵커가 없을 때
  }

  // slot(네이티브 앵커) + order(같은 앵커 내 상대순서)에 따라 각 그룹 내 '우리 버튼'을
  // 재배치한다. 네이티브 버튼은 절대 이동하지 않고(우리 버튼만 insertBefore) React 트리
  // 불변. 앵커는 DOM 순서로 처리하고, 같은 앵커에 매핑된 우리 버튼은 order 상대순서대로
  // 그 앵커 바로 뒤에 붙인다. seek 은 되감기→앞으로 쌍을 인접·순서 유지. 앵커가 없으면
  // 다음 앵커로 폴백. 이미 목표 배치면 DOM 변경 없이 반환(부하·옵저버 자가발화 억제).
  //
  // 핵심: 각 앵커의 '기준 네이티브 엘리먼트' 뒤에 nextSibling 을 삽입 커서로 삼아 순서대로
  // 넣는다. 커서를 매 삽입마다 그 엘리먼트의 nextSibling 으로 갱신하므로, 같은 앵커에
  // 여러 버튼이 있어도 '앵커→버튼1→버튼2→...' 안정적으로 정렬된다(무한 스왑 방지).
  function arrangePlayerButtons() {
    const player = findPlayer();
    if (!player) return;
    for (const grp of ["left", "right"]) {
      const controls = player.querySelector(`.pzp-pc__bottom-buttons-${grp}`);
      if (!controls) continue;
      // 이 그룹에 속한 우리 버튼 key 를 order(상대순서)대로 나열.
      const keys = playerButtonSide.order[grp].filter(
        (k) => playerButtonSide.side[k] === grp,
      );
      if (keys.length === 0) continue;
      // 앵커별 그룹핑: after 앵커 → 그 앵커에 붙을 key 목록(order 순서 유지).
      const byAnchor = new Map(); // after → [key...]
      for (const key of keys) {
        const slot = playerButtonSide.slot[key];
        const after = slot && slot.after ? slot.after : "START";
        if (!byAnchor.has(after)) byAnchor.set(after, []);
        byAnchor.get(after).push(key);
      }
      // 앵커 처리 순서: START 먼저, 그다음 네이티브 앵커 DOM 순서.
      const anchorSeq = ["START", ...PLAYER_BTN_ANCHOR_ORDER[grp]];
      for (const after of anchorSeq) {
        const anchorKeys = byAnchor.get(after);
        if (!anchorKeys || anchorKeys.length === 0) continue;
        // 이 앵커에 붙일 우리 버튼 엘리먼트(존재하는 것만, seek=되감기→앞으로 쌍 유지).
        const ordered = [];
        for (const key of anchorKeys) {
          for (const cls of PLAYER_BTN_KEY_CLASSES[key] || []) {
            const el = controls.querySelector(`:scope > .${cls}`);
            if (el) ordered.push(el);
          }
        }
        if (ordered.length === 0) continue;
        // 기준: 네이티브 앵커 엘리먼트(뒤에 붙임) / START 면 그룹 시작 지점(leftInsertAnchor).
        const anchorEl = resolveAnchorEl(controls, grp, after);
        // 목표 위치를 순서대로 확인·삽입. prev = 직전 형제(앵커 or 방금 배치한 우리 버튼).
        // el 이 이미 prev 바로 뒤면 건드리지 않고, 아니면 prev.nextSibling 앞에 삽입.
        let prev = anchorEl; // null 이면 그룹 맨 앞부터
        for (const el of ordered) {
          const shouldFollow = prev ? prev.nextSibling : controls.firstChild;
          if (el !== shouldFollow) {
            if (prev) controls.insertBefore(el, prev.nextSibling);
            else controls.insertBefore(el, controls.firstChild);
          }
          prev = el; // 다음 버튼은 이 버튼 뒤에
        }
      }
    }
  }

  // 배치 설정이 바뀌면 우리 하단 버튼 5종을 '전부 제거'하고 tick 으로 재생성한 뒤 order
  // 대로 정렬한다. (반대쪽만 골라 제거하면 순서가 어긋나므로 전부 새로 그린다. relocate 는
  // 설정 변경 시에만 드물게 일어나 잠깐의 재생성은 무해.)
  function relocatePlayerButtons() {
    [
      STATS_BUTTON_CLASS,
      TAB_MUTE_BUTTON_CLASS,
      SCREENSHOT_BUTTON_CLASS,
      REWIND_BUTTON_CLASS,
      FORWARD_BUTTON_CLASS,
      SYNC_BUTTON_CLASS,
      QUALITY_BUTTON_CLASS,
      RADIO_BUTTON_CLASS,
    ].forEach((cls) => {
      document.querySelectorAll(`.${cls}`).forEach((btn) => btn.remove());
    });
    if (typeof tick === "function") {
      forceFullTick = true;
      tick();
    }
    arrangePlayerButtons(); // tick 이 버튼을 다시 만들면 그 순서를 order 대로 정리
  }

  function ensureStatsButton() {
    const player = findPlayer();
    if (!player) return;
    const controls = sideControls(player, "streamStats");
    if (!controls || controls.querySelector(`.${STATS_BUTTON_CLASS}`)) return;
    const btn = createStatsButton();
    // 라이브: 클립 만들기 버튼 앞 / 다시보기: 댓글 타임스탬프 버튼 앞.
    // 둘 다 없으면 우측 컨트롤 그룹 맨 앞에 둔다. 왼쪽 배치면 믹서/필터 뒤.
    const rightAnchor =
      controls.querySelector(".custom__clip-button") ||
      controls.querySelector(".cheese-search-comment-timestamp-button") ||
      controls.firstChild;
    controls.insertBefore(
      btn,
      insertAnchorFor(controls, "streamStats", rightAnchor),
    );
  }

  function removeStatsButton() {
    document
      .querySelectorAll(`.${STATS_BUTTON_CLASS}`)
      .forEach((b) => b.remove());
  }

  // ── 탭 음소거 버튼 ─────────────────────────────────────────────────────────
  // 스피커 아이콘(음소거/해제). 치지직 음소거(영상)와 별개로 '브라우저 탭 전체'를
  // 음소거한다(background의 chrome.tabs.update 경유).
  function tabMuteIcon(muted) {
    return muted
      ? `<svg class="pzp-ui-icon__svg" width="36" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true"><path d="M19 11.5 14 15h-3.5a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1H14l5 3.5v-13Z" fill="currentColor"/><path d="m23 15 5 5m0-5-5 5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`
      : `<svg class="pzp-ui-icon__svg" width="36" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true"><path d="M19 11.5 14 15h-3.5a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1H14l5 3.5v-13Z" fill="currentColor"/><path d="M23 14.5a4.5 4.5 0 0 1 0 7M25.5 12a8 8 0 0 1 0 12" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/></svg>`;
  }

  function createTabMuteButton() {
    const btn = document.createElement("button");
    btn.className = `${TAB_MUTE_BUTTON_CLASS} pzp-pc__setting-button pzp-button pzp-pc-ui-button`;
    btn.type = "button";
    const label = tabMutedState ? "탭 음소거 해제" : "탭 음소거";
    btn.setAttribute("aria-label", label);
    btn.setAttribute("aria-pressed", String(tabMutedState));
    btn.innerHTML = `<span class="pzp-button__tooltip pzp-button__tooltip--top">${PlayerButtonMenu.tip(`${label} (Shift+M)`)}</span><span class="pzp-ui-icon">${tabMuteIcon(tabMutedState)}</span>`;
    return btn;
  }

  function ensureTabMuteButton() {
    const player = findPlayer();
    if (!player) return;
    const controls = sideControls(player, "tabMute");
    if (!controls) return;
    if (controls.querySelector(`.${TAB_MUTE_BUTTON_CLASS}`)) {
      syncTabMuteButton();
      return;
    }
    const btn = createTabMuteButton();
    // 스트림 정보 버튼 앞(있으면), 없으면 우측 그룹 맨 앞. 왼쪽 배치면 믹서/필터 뒤.
    const rightAnchor =
      controls.querySelector(`.${STATS_BUTTON_CLASS}`) ||
      controls.querySelector(".custom__clip-button") ||
      controls.querySelector(".cheese-search-comment-timestamp-button") ||
      controls.firstChild;
    controls.insertBefore(
      btn,
      insertAnchorFor(controls, "tabMute", rightAnchor),
    );
    requestTabMuteQuery(); // 현재 탭 음소거 상태를 받아 아이콘 동기화
  }

  function removeTabMuteButton() {
    document
      .querySelectorAll(`.${TAB_MUTE_BUTTON_CLASS}`)
      .forEach((b) => b.remove());
  }

  // ── 스크린샷 버튼 ──────────────────────────────────────────────────────────
  // 현재 재생 중인 프레임(.webplayer-internal-video)을 canvas에 그려 PNG로 저장한다.
  // 표준 canvas.drawImage/toDataURL 기법(브라우저·OS 캡처와 동등한 행위). DRM(EME)
  // 영상이면 canvas가 taint되어 실패할 수 있으나, 치지직 라이브/다시보기는 대상 아님.
  function screenshotIcon() {
    return `<svg class="pzp-ui-icon__svg" width="36" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true"><path d="M13 12l1.2-2h7.6l1.2 2H26a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2h3Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round" fill="none"/><circle cx="18" cy="18.5" r="3.5" stroke="currentColor" stroke-width="2" fill="none"/></svg>`;
  }

  function createScreenshotButton() {
    const btn = document.createElement("button");
    btn.className = `${SCREENSHOT_BUTTON_CLASS} pzp-pc__setting-button pzp-button pzp-pc-ui-button`;
    btn.type = "button";
    btn.setAttribute("aria-label", "스크린샷");
    btn.innerHTML = `<span class="pzp-button__tooltip pzp-button__tooltip--top">${PlayerButtonMenu.tip("스크린샷 (Shift+S)")}</span><span class="pzp-ui-icon">${screenshotIcon()}</span>`;
    return btn;
  }

  function ensureScreenshotButton() {
    const player = findPlayer();
    if (!player) return;
    const controls = sideControls(player, "screenshot");
    if (!controls || controls.querySelector(`.${SCREENSHOT_BUTTON_CLASS}`))
      return;
    const btn = createScreenshotButton();
    // 스트림 정보/탭 음소거 버튼 앞(같은 컨테이너에 있을 때만), 없으면 우측 그룹 맨 앞.
    // 왼쪽 배치면 믹서/필터 뒤.
    const rightAnchor =
      controls.querySelector(`.${STATS_BUTTON_CLASS}`) ||
      controls.querySelector(`.${TAB_MUTE_BUTTON_CLASS}`) ||
      controls.querySelector(".custom__clip-button") ||
      controls.querySelector(".cheese-search-comment-timestamp-button") ||
      controls.firstChild;
    controls.insertBefore(
      btn,
      insertAnchorFor(controls, "screenshot", rightAnchor),
    );
  }

  function removeScreenshotButton() {
    document
      .querySelectorAll(`.${SCREENSHOT_BUTTON_CLASS}`)
      .forEach((b) => b.remove());
  }

  // 파일명에 못 쓰는 문자 정리 + 길이 제한.
  // chrome.downloads는 일부 제어·서식 문자가 섞인 파일명을 거부하므로 금지문자
  // 치환과 함께 아래 항목도 제거한다.
  //     · 제어문자(방송 제목에 섞여 오는 경우가 있다)
  //     · 보이지 않는 서식문자(\p{Cf}) — ZWJ·방향지정 등
  //     · 짝이 깨진 서러게이트 — 길이를 자를 때 이모지가 반쪽으로 남는 경우
  //     · 앞뒤 점 — ".." 로 시작하면 상위 경로로 해석된다
  //     · 치환 결과가 비거나 점만 남는 경우
  //
  // ⚠ 이모지 자체는 지우지 않는다. 여러 글자를 ZWJ(U+200D)로 이어 만든
  //   이모지가 문제였다. ZWJ 는 눈에 보이지 않지만 서식문자라
  //   크롬이 파일명으로 거부한다. ZWJ 만 걷어내면 낱개 이모지로 풀려 보이긴
  //   하지만 저장은 된다 — 이모지를 통째로 지우는 것보다 낫다.
  function sanitizeScreenshotName(name) {
    const cleaned = String(name || "chzzk")
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001f\u007f]/g, "")
      // 보이지 않는 서식문자(ZWJ·방향지정 등). 크롬이 파일명에서 거부한다.
      .replace(/\p{Cf}/gu, "")
      .replace(/[\\/:*?"<>|]/g, "_")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/\.{2,}/g, ".") // 연속된 점은 하나로(".." 상위 경로 해석 방지)
      .replace(/^\.+/, "") // 앞의 점 제거(숨김파일)
      .replace(/\.+$/, "") // 뒤의 점 제거(윈도우가 거부)
      .trim()
      .slice(0, 120)
      // ⚠ slice 는 UTF-16 코드유닛 기준이라 이모지 한 자를 반으로 가를 수
      //   있다. 혼자 남은 서러게이트도 'Invalid filename' 이 된다.
      .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/g, "")
      .replace(/(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "")
      .trim()
      .replace(/\.+$/, ""); // 잘린 뒤 다시 점으로 끝날 수 있다
    return cleaned || "chzzk";
  }

  // ── 스크린샷 파일 이름 ──
  // 형식은 설정에서 정한다(screenshotName.js: {채널}{제목}{카테고리}{날짜}{시각}{방송시각}).
  // 채널·제목·카테고리·방송 시작 시각은 치지직 API 로 받아 1분 동안 다시 쓴다. 못 받거나
  // 늦으면(1.5초) 제목 자리에 페이지 제목을 넣는다(예전 이름과 같은 값).
  const SCREENSHOT_META_TTL_MS = 60000;
  const SCREENSHOT_META_TIMEOUT_MS = 1500;
  const screenshotMetaCache = new Map();

  function screenshotPageRef() {
    const match = /^\/(live|video)\/([^/?#]+)/.exec(location.pathname);
    return match ? { kind: match[1], id: decodeURIComponent(match[2]) } : null;
  }

  // 치지직 날짜 문자열("2026-10-04 20:00:20")은 한국 시각이다.
  function parseChzzkKstDate(value) {
    const text = String(value || "").trim();
    if (!text) return 0;
    const at = /T/.test(text)
      ? new Date(text.replace(/([+-]\d{2})(\d{2})$/, "$1:$2")).getTime()
      : new Date(`${text.replace(" ", "T")}+09:00`).getTime();
    return Number.isFinite(at) ? at : 0;
  }

  // DRM 이 걸린 영상·프라임 콘텐츠는 스크린샷 버튼과 단축키를 끈다. 판정은 치지직 번들과 같은 값을 쓴다.
  // - 프라임: 치지직은 카드·방송 정보에서 `prime:!!paidProductId||!!watchPartyPaidProductId` 로,
  //   라이브 상세에서는 paidProduct.paidProductId 로 유료(프라임) 여부를 정한다(같이보기 상품은
  //   watchPartyPaidProductId — 치지직 기록에서도 is_paid 로 센다). 셋 중 하나라도 있으면 프라임이다.
  // - DRM: 라이브 상세 drm 이 켜져 있으면 치지직이 DRM 제어기를 켜(enabled:!!drm) MediaKeys 를 붙인다.
  //   다시보기 DRM(urn:naver:vod:drm:2020)도 MediaKeys 를 붙이므로 video.mediaKeys 로 함께 잡는다.
  // - 보호로 치지 않는 것: encryptionType "AES"(HLS AES 라 캡처가 된다), paidPromotion('유료 광고 포함'),
  //   livePlaybackJson.meta.paidLive(치지직은 CDN 인증 방식을 고르는 데만 쓴다).
  function isProtectedContentMeta(c, live) {
    // Con-Chzzk(라이브 알림 확장)도 라이브 상세 paidProduct 가 있으면 [프라임] 으로 알린다(`!!liveDetail.paidProduct`).
    //   paidProduct 는 유료가 아니면 null 이라, 객체가 있기만 해도 프라임으로 본다.
    if (c?.paidProduct || c?.paidProductId || c?.watchPartyPaidProductId) {
      return true;
    }
    return live && c?.drm === true;
  }

  // 지금 페이지가 보호된 콘텐츠인지. 상세 정보를 받기 전에는 null(모름)이다.
  //   모르는 동안에는 버튼을 그리지 않는다(프라임 화면에서 버튼이 잠깐 보였다 사라지지 않게).
  //   받지 못하면(실패·3초 초과) 보호되지 않은 것으로 본다.
  const SCREENSHOT_PROTECT_WAIT_MS = 3000;
  let screenshotProtectKey = "";
  let screenshotProtectValue = null;
  function screenshotProtectedState() {
    const video = document.querySelector(".webplayer-internal-video");
    if (video?.mediaKeys) return true;
    const ref = screenshotPageRef();
    if (!ref) return false;
    const key = `${ref.kind}:${ref.id}`;
    if (screenshotProtectKey !== key) {
      screenshotProtectKey = key;
      screenshotProtectValue = null;
      const timeout = new Promise((resolve) =>
        window.setTimeout(() => resolve(null), SCREENSHOT_PROTECT_WAIT_MS),
      );
      Promise.race([fetchScreenshotMeta(ref), timeout]).then((meta) => {
        if (screenshotProtectKey !== key) return;
        screenshotProtectValue = meta?.protected === true;
        forceFullTick = true;
        if (typeof tick === "function") tick();
      });
    }
    return screenshotProtectValue;
  }
  // 스크린샷 버튼을 둘지: 설정에서 숨기지 않았고, 보호된 콘텐츠가 아님이 확인됐을 때만.
  function screenshotButtonWanted() {
    return !featureFlags.screenshotButton && screenshotProtectedState() === false;
  }

  function fetchScreenshotMeta(ref) {
    if (!ref) return Promise.resolve(null);
    const key = `${ref.kind}:${ref.id}`;
    const hit = screenshotMetaCache.get(key);
    if (hit && hit.expiresAt > Date.now()) return hit.promise;
    const live = ref.kind === "live";
    const url = live
      ? `https://api.chzzk.naver.com/service/v3/channels/${encodeURIComponent(ref.id)}/live-detail`
      : `https://api.chzzk.naver.com/service/v2/videos/${encodeURIComponent(ref.id)}`;
    const promise = fetch(url, { credentials: "include", headers: { accept: "application/json" } })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        const c = json?.content;
        if (!c) return null;
        // 다시보기 시작 시각을 잴 때 상세를 다시 받지 않게 넘겨 둔다(vodStartTime.js).
        if (!live) globalThis.CheeseVodStartTime?.noteDetail(ref.id, c);
        return {
          protected: isProtectedContentMeta(c, live),
          channel: String(c.channel?.channelName || ""),
          title: String((live ? c.liveTitle : c.videoTitle) || ""),
          category: String((live ? c.liveCategoryValue : c.videoCategoryValue) || ""),
          // 라이브는 방송 시작, 다시보기는 라이브 당시 실제 방송 시작(업로드 영상은 없다).
          openAt: parseChzzkKstDate(live ? c.openDate : c.liveOpenDate),
        };
      })
      .catch(() => null)
      .then((meta) => {
        if (!meta) screenshotMetaCache.delete(key); // 실패는 다음 스크린샷 때 다시 받는다
        return meta;
      });
    screenshotMetaCache.set(key, { promise, expiresAt: Date.now() + SCREENSHOT_META_TTL_MS });
    return promise;
  }

  // 찍는 순간의 값(시각·지연·재생 위치·페이지)을 바로 잡아 두고, 채널 정보만 기다려 이름을 만든다.
  // 반환: Promise<파일 이름(확장자 제외)>.
  function screenshotBaseName(video = null) {
    const at = Date.now();
    const ref = screenshotPageRef();
    const latency = ref?.kind === "live" ? getLiveLatencySeconds() : null;
    const position = ref?.kind === "video" && video ? Number(video.currentTime) : NaN;
    const pageTitle = (document.title || "").replace(/\s*-\s*치지직\s*$/, "").trim();
    const formatText = screenshotNameFormat;
    let timer = 0;
    const timeout = new Promise((resolve) => {
      timer = window.setTimeout(() => resolve(null), SCREENSHOT_META_TIMEOUT_MS);
    });
    // ⚠ 17시간 넘는 방송의 나뉜 다시보기는 모든 조각의 liveOpenDate 가 같다. 장면 시각은
    //   이 영상(조각)의 시작 시각 + 재생 위치로 낸다(공용 vodStartTime.js, 영상 번호별 기억).
    const metaPromise = fetchScreenshotMeta(ref);
    const startPromise = ref?.kind === "video" && globalThis.CheeseVodStartTime
      ? metaPromise.then(() => globalThis.CheeseVodStartTime.resolve(ref.id)).catch(() => null)
      : Promise.resolve(null);
    return Promise.all([
      Promise.race([metaPromise, timeout]),
      Promise.race([startPromise, timeout]),
    ]).then(([meta, start]) => {
      window.clearTimeout(timer);
      const videoStartAt = Number(start?.at) > 0 ? Number(start.at) : meta?.openAt || 0;
      const broadcastAt = ref?.kind === "live"
        ? at - (Number.isFinite(latency) ? latency * 1000 : 0)
        : videoStartAt && Number.isFinite(position) ? videoStartAt + position * 1000 : 0;
      const values = {
        channel: meta?.channel || "",
        title: meta?.title || pageTitle,
        category: meta?.category || "",
        at,
        broadcastAt,
      };
      const names = globalThis.CheeseScreenshotName;
      return sanitizeScreenshotName(
        names ? names.format(formatText, values) : `${values.title || "chzzk"}_${at}`,
      );
    });
  }

  // 저장 결과 콜백을 reqId로 매칭(content 브릿지 → background chrome.downloads).
  const screenshotSaveCallbacks = new Map();
  let screenshotReqSeq = 0;
  window.addEventListener("message", (e) => {
    if (e.source !== window) return;
    const d = e.data;
    if (!d || d.source !== "cheese-screenshot-save-result") return;
    const cb = screenshotSaveCallbacks.get(d.reqId);
    if (cb) {
      screenshotSaveCallbacks.delete(d.reqId);
      window.clearTimeout(cb.timer);
      cb.done({
        ok: d.ok === true,
        saved: d.saved === true,
        reason: String(d.reason || ""),
        detail: String(d.detail || ""),
      });
    }
  });

  // Blob을 파일로 저장한다. background의 chrome.downloads(saveAs:false)로 대화상자
  // 없이 바로 저장하고, 실제 완료/취소 결과를 done(result)로 알려준다. done은 선택.
  function downloadScreenshot(blob, name, done, options = {}) {
    const reqId = ++screenshotReqSeq;
    const forceSaveAs = options.forceSaveAs === true;
    if (typeof done === "function") {
      // 브릿지/응답이 유실될 경우 대비 타임아웃. 대화상자는 사용자가 오래 열어
      // 둘 수 있어 background의 대화상자 대기(5분)보다 넉넉히 잡는다.
      const timer = window.setTimeout(
        () => {
          if (screenshotSaveCallbacks.has(reqId)) {
            screenshotSaveCallbacks.delete(reqId);
            done({ ok: false, saved: false, timeout: true });
          }
        },
        360000, // 실제 저장 대화상자 여부는 content 설정이 결정한다.
      );
      screenshotSaveCallbacks.set(reqId, { done, timer });
    }
    window.postMessage(
      {
        source: "cheese-screenshot-save",
        reqId,
        blob,
        filename: `${name}.png`,
        forceSaveAs,
      },
      BRIDGE_ORIGIN,
    );
  }

  // 파일명 때문에 실패했는가. 크롬이 주는 문구가 버전·로캘에 따라 달라질 수 있어
  //   'Invalid filename' 뿐 아니라 파일명을 가리키는 다른 표현도 함께 본다.
  function isScreenshotFilenameError(result) {
    if (!result || result.ok === true) return false;
    const detail = String(result.detail || "");
    return /invalid.*filename|filename.*invalid|파일\s*이름|잘못된.*파일/i.test(
      detail,
    );
  }

  // ⚠ 안전장치: 정리 규칙으로도 못 거른 문자가 파일명에 남아 크롬이 거부하면,
  //   조용히 실패하지 말고 '다른 이름으로 저장' 대화상자를 띄워 사용자가 직접
  //   이름을 정하게 한다. 제목에서 딴 이름 대신 확실히 안전한 이름을 기본값으로
  //   넣어 준다(대화상자에서 그대로 저장해도 성공하도록).
  function retryScreenshotWithDialog(blob) {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const safe =
      `chzzk_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}` +
      `_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
    showScreenshotToast(false, "파일 이름 문제 · 이름을 정해 주세요");
    downloadScreenshot(blob, safe, onScreenshotSaved, { forceSaveAs: true });
  }

  function encodeScreenshotCanvas(canvas) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error("PNG encoding failed"));
      }, "image/png");
    }).finally(() => {
      canvas.width = 0;
      canvas.height = 0;
    });
  }

  let screenshotCaptureBusy = false;
  async function takeScreenshot() {
    if (screenshotCaptureBusy) return;
    const video = document.querySelector(".webplayer-internal-video");
    if (!(video instanceof HTMLVideoElement) || !video.videoWidth || !video.videoHeight) {
      showScreenshotToast(false, "재생 중인 화면이 없어요");
      return;
    }
    screenshotCaptureBusy = true;
    const preview = screenshotPreviewOn;
    // 이름은 누른 순간의 값으로 만든다(복사는 이름이 필요 없다).
    const namePromise = !preview && screenshotActionMode === "copy"
      ? null
      : Promise.resolve(screenshotBaseName(video));
    const canvas = document.createElement("canvas");
    try {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("no 2d context");
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      if (!preview && screenshotActionMode === "copy") {
        // 인코딩을 기다리기 전에 복사를 시작해야 클릭(사용자 조작) 판정이 살아 있다.
        await copyScreenshot(encodeScreenshotCanvas(canvas));
        return;
      }
      const blob = await encodeScreenshotCanvas(canvas);
      const name = await namePromise;
      if (preview) {
        openScreenshotPreview(blob, name);
      } else {
        downloadScreenshot(blob, name, (r) => onScreenshotSaved(r, blob));
      }
    } catch (err) {
      showScreenshotToast(false, "스크린샷을 만들 수 없어요");
    } finally {
      canvas.width = 0;
      canvas.height = 0;
      screenshotCaptureBusy = false;
    }
  }

  // 스크린샷을 클립보드에 PNG 로 복사한다. 브라우저는 클릭·키 입력 직후에만 허용한다.
  // ClipboardItem 에 인코딩 Promise 를 그대로 넘기면 기다리는 동안에도 그 판정이 유지된다.
  // Promise 를 받지 못하는 브라우저는 인코딩이 끝난 Blob 으로 다시 쓴다.
  async function copyScreenshot(blobPromise) {
    if (!navigator.clipboard?.write || typeof ClipboardItem !== "function") {
      showScreenshotToast(false, "이 브라우저는 이미지 복사를 지원하지 않아요");
      return false;
    }
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blobPromise })]);
    } catch {
      try {
        const blob = await blobPromise;
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      } catch {
        showScreenshotToast(false, "클립보드에 복사할 수 없어요");
        return false;
      }
    }
    showScreenshotToast(true, "클립보드에 복사했어요");
    return true;
  }

  // 실패 사유를 짧게 안내하되 알 수 없는 오류 코드는 진단을 위해 그대로 노출한다.
  function screenshotFailReason(result) {
    const detail = String(result?.detail || "");
    const reason = String(result?.reason || "");
    // 크롬이 파일명을 거부하는 경우가 가장 흔하다(방송 제목의 특수문자).
    if (/invalid.*filename|filename.*invalid/i.test(detail)) {
      return "파일 이름 문제";
    }
    if (result?.timeout) return "응답 없음";
    switch (reason) {
      case "timeout":
        return "저장 완료 확인 지연 · 다운로드 목록을 확인해 주세요";
      case "invalid":
        return "이미지 형식 문제";
      case "start-failed":
        return detail ? `저장 시작 실패 · ${detail}` : "저장 시작 실패";
      case "interrupted":
        // FILE_ACCESS_DENIED / FILE_NO_SPACE 같은 크롬 코드를 그대로 보여 준다.
        return `중단됨 · ${detail}`;
      case "disconnected":
        return "확장 연결 끊김 · 새로고침 필요";
      case "exception":
        return "내부 오류";
      default:
        return detail || reason || "";
    }
  }

  // 저장 결과에 따라 정확한 토스트. saved=true만 '저장했어요', 취소/실패는 그에 맞게.
  // retryData: 파일명 문제로 실패했을 때 다시 저장할 이미지. 넘기면 안전장치가
  //   동작한다(대화상자로 재시도). 재시도 자체의 결과에는 넘기지 않아 무한 반복을
  //   막는다.
  function onScreenshotSaved(result, retryData) {
    if (result.saved) {
      showScreenshotToast(true, "스크린샷을 저장했어요");
      return;
    }
    if (result.ok) {
      showScreenshotToast(false, "저장을 취소했어요"); // 다운로드 대화상자에서 취소 등
      return;
    }
    // 파일명 오류는 사용자가 이름을 직접 정할 수 있도록 저장 대화상자로 재시도한다.
    if (retryData && isScreenshotFilenameError(result)) {
      retryScreenshotWithDialog(retryData);
      return;
    }
    const why = screenshotFailReason(result);
    showScreenshotToast(
      false,
      why ? `저장하지 못했어요 (${why})` : "저장하지 못했어요",
    );
  }

  // ── 저장 전 미리보기 팝오버(드래그 이동 + 리사이즈, 위치·크기 기억) ───────────
  // 배경을 덮지 않는 플로팅 창이라 뒤 페이지와 계속 상호작용할 수 있다. 위치·크기는
  // 페이지 origin localStorage에 저장해 다음에 같은 자리·크기로 뜬다(MAIN world라 직접 접근).
  const SCREENSHOT_MODAL_ID = "cheese-screenshot-modal";
  const SCREENSHOT_RECT_KEY = "cheese-screenshot-preview-rect";

  function loadScreenshotRect() {
    try {
      const raw = window.localStorage.getItem(SCREENSHOT_RECT_KEY);
      const r = raw ? JSON.parse(raw) : null;
      if (r && Number.isFinite(r.w) && Number.isFinite(r.h)) return r;
    } catch {}
    return null;
  }
  function saveScreenshotRect(el) {
    try {
      const r = el.getBoundingClientRect();
      // 레이아웃이 아직 안 잡혔거나 제거 직후면 0이 나온다 — 그 값을 저장하면 다음에
      // 0px 창으로 뜨므로 유효한 크기일 때만 저장한다.
      if (!(r.width > 0) || !(r.height > 0)) return;
      window.localStorage.setItem(
        SCREENSHOT_RECT_KEY,
        JSON.stringify({
          left: Math.round(r.left),
          top: Math.round(r.top),
          w: Math.round(r.width),
          h: Math.round(r.height),
        }),
      );
    } catch {}
  }
  // 저장된 위치가 화면 밖이면 보이도록 되돌린다.
  function clampToViewport(left, top, w, h) {
    const maxLeft = Math.max(
      0,
      window.innerWidth - Math.min(w, window.innerWidth),
    );
    const maxTop = Math.max(0, window.innerHeight - 40);
    return {
      left: Math.min(Math.max(0, left), maxLeft),
      top: Math.min(Math.max(0, top), maxTop),
    };
  }

  // savedByUser=true(저장 버튼으로 닫음)면 취소 토스트를 띄우지 않는다. 그 외(취소 버튼/
  // ESC/X 닫기)엔 '저장을 취소했어요' 토스트를 띄운다.
  function closeScreenshotPreview(savedByUser) {
    const el = document.getElementById(SCREENSHOT_MODAL_ID);
    if (el) {
      saveScreenshotRect(el); // 닫을 때 마지막 위치·크기 보존
      el.__cheeseScreenshotCleanup?.();
      el.remove();
      if (!savedByUser) showScreenshotToast(false, "저장을 취소했어요");
    }
    document.removeEventListener("keydown", onScreenshotModalKey);
  }
  function onScreenshotModalKey(e) {
    if (e.key === "Escape") closeScreenshotPreview();
  }

  function closeIcon() {
    return `<svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path fill="currentColor" d="M16.6 4.933A1.083 1.083 0 1 0 15.066 3.4L10 8.468 4.933 3.4A1.083 1.083 0 0 0 3.4 4.933L8.468 10 3.4 15.067A1.083 1.083 0 1 0 4.933 16.6L10 11.532l5.067 5.067a1.083 1.083 0 1 0 1.532-1.532L11.532 10l5.067-5.067Z"></path></svg>`;
  }

  function screenshotCropIcon() {
    return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 2v14a2 2 0 0 0 2 2h14M18 22V8a2 2 0 0 0-2-2H2" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }

  function screenshotResetIcon() {
    return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M3 3v5h5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }

  function cropScreenshotBlob(image, crop) {
    const naturalWidth = image.naturalWidth;
    const naturalHeight = image.naturalHeight;
    if (!(naturalWidth > 0) || !(naturalHeight > 0)) {
      throw new Error("screenshot image is not ready");
    }
    const startX = Math.max(
      0,
      Math.min(naturalWidth - 1, Math.round(crop.x * naturalWidth)),
    );
    const startY = Math.max(
      0,
      Math.min(naturalHeight - 1, Math.round(crop.y * naturalHeight)),
    );
    const endX = Math.max(
      startX + 1,
      Math.min(naturalWidth, Math.round((crop.x + crop.w) * naturalWidth)),
    );
    const endY = Math.max(
      startY + 1,
      Math.min(naturalHeight, Math.round((crop.y + crop.h) * naturalHeight)),
    );
    const canvas = document.createElement("canvas");
    canvas.width = endX - startX;
    canvas.height = endY - startY;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("no 2d context");
    context.drawImage(
      image,
      startX,
      startY,
      canvas.width,
      canvas.height,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    return encodeScreenshotCanvas(canvas);
  }

  function openScreenshotPreview(blob, name) {
    closeScreenshotPreview(true); // 이전 미리보기 교체는 취소 아님 → 토스트 안 띄움
    const win = document.createElement("div");
    win.id = SCREENSHOT_MODAL_ID;
    win.className = "cheese-screenshot-win";
    win.setAttribute("role", "dialog");
    win.setAttribute("aria-label", "스크린샷 미리보기");
    win.innerHTML = `
      <div class="cheese-screenshot-win-header">
        <span class="cheese-screenshot-win-title">스크린샷 미리보기</span>
        <div class="cheese-screenshot-win-tools">
          <button type="button" class="cheese-screenshot-crop-toggle" aria-label="영역 자르기" title="영역 자르기" aria-pressed="false">${screenshotCropIcon()}</button>
          <button type="button" class="cheese-screenshot-crop-reset" aria-label="자르기 영역 초기화" title="자르기 영역 초기화" hidden>${screenshotResetIcon()}</button>
          <button type="button" class="cheese-screenshot-win-close" aria-label="닫기" title="닫기">${closeIcon()}</button>
        </div>
      </div>
      <div class="cheese-screenshot-win-body">
        <img class="cheese-screenshot-win-img" alt="스크린샷 미리보기" />
        <div class="cheese-screenshot-crop-selection" role="group" aria-label="저장할 스크린샷 영역" tabindex="0" hidden>
          <i data-crop-handle="nw"></i><i data-crop-handle="n"></i><i data-crop-handle="ne"></i>
          <i data-crop-handle="w"></i><i data-crop-handle="e"></i>
          <i data-crop-handle="sw"></i><i data-crop-handle="s"></i><i data-crop-handle="se"></i>
          <output class="cheese-screenshot-crop-size"></output>
        </div>
      </div>
      <div class="cheese-screenshot-win-actions">
        <span class="cheese-screenshot-output-size"></span>
        <div class="cheese-screenshot-action-buttons">
          <button type="button" class="cheese-screenshot-cancel">취소</button>
          <button type="button" class="cheese-screenshot-copy">복사</button>
          <button type="button" class="cheese-screenshot-save">저장</button>
        </div>
      </div>`;
    const body = win.querySelector(".cheese-screenshot-win-body");
    const image = win.querySelector(".cheese-screenshot-win-img");
    const cropSelection = win.querySelector(
      ".cheese-screenshot-crop-selection",
    );
    const cropToggle = win.querySelector(".cheese-screenshot-crop-toggle");
    const cropReset = win.querySelector(".cheese-screenshot-crop-reset");
    const cropSize = win.querySelector(".cheese-screenshot-crop-size");
    const outputSize = win.querySelector(".cheese-screenshot-output-size");
    const saveButton = win.querySelector(".cheese-screenshot-save");
    const copyButton = win.querySelector(".cheese-screenshot-copy");
    let cropEnabled = false;
    let crop = { x: 0.1, y: 0.1, w: 0.8, h: 0.8 };

    function renderCropSelection() {
      if (!image.complete || !image.naturalWidth || !body.isConnected) return;
      const naturalWidth = image.naturalWidth;
      const naturalHeight = image.naturalHeight;
      const selectedWidth = Math.max(1, Math.round(crop.w * naturalWidth));
      const selectedHeight = Math.max(1, Math.round(crop.h * naturalHeight));
      outputSize.textContent = cropEnabled
        ? `${selectedWidth} × ${selectedHeight}px`
        : `${naturalWidth} × ${naturalHeight}px`;
      if (!cropEnabled) return;
      const bodyRect = body.getBoundingClientRect();
      const imageRect = image.getBoundingClientRect();
      cropSelection.style.left = `${imageRect.left - bodyRect.left + crop.x * imageRect.width}px`;
      cropSelection.style.top = `${imageRect.top - bodyRect.top + crop.y * imageRect.height}px`;
      cropSelection.style.width = `${crop.w * imageRect.width}px`;
      cropSelection.style.height = `${crop.h * imageRect.height}px`;
      cropSize.textContent = `${selectedWidth} × ${selectedHeight}`;
    }

    function setCropEnabled(next) {
      cropEnabled = next;
      cropToggle.classList.toggle("is-active", cropEnabled);
      cropToggle.setAttribute("aria-pressed", String(cropEnabled));
      cropToggle.title = cropEnabled ? "영역 자르기 해제" : "영역 자르기";
      cropToggle.setAttribute("aria-label", cropToggle.title);
      cropReset.hidden = !cropEnabled;
      cropSelection.hidden = !cropEnabled;
      saveButton.textContent = cropEnabled ? "선택 영역 저장" : "저장";
      copyButton.textContent = cropEnabled ? "선택 영역 복사" : "복사";
      renderCropSelection();
      if (cropEnabled) cropSelection.focus({ preventScroll: true });
    }

    function resetCrop() {
      crop = { x: 0, y: 0, w: 1, h: 1 };
      renderCropSelection();
    }

    function startCropPointer(event) {
      if (!cropEnabled || event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      const handle =
        event.target.closest("[data-crop-handle]")?.dataset.cropHandle;
      const imageRect = image.getBoundingClientRect();
      if (!(imageRect.width > 0) || !(imageRect.height > 0)) return;
      const startX = event.clientX;
      const startY = event.clientY;
      const start = { ...crop };
      const minW = Math.min(1, 24 / imageRect.width);
      const minH = Math.min(1, 24 / imageRect.height);
      cropSelection.setPointerCapture(event.pointerId);

      const move = (moveEvent) => {
        const dx = (moveEvent.clientX - startX) / imageRect.width;
        const dy = (moveEvent.clientY - startY) / imageRect.height;
        if (!handle) {
          crop = {
            ...start,
            x: Math.max(0, Math.min(1 - start.w, start.x + dx)),
            y: Math.max(0, Math.min(1 - start.h, start.y + dy)),
          };
          renderCropSelection();
          return;
        }
        let left = start.x;
        let top = start.y;
        let right = start.x + start.w;
        let bottom = start.y + start.h;
        if (handle.includes("w")) {
          left = Math.max(0, Math.min(right - minW, start.x + dx));
        }
        if (handle.includes("e")) {
          right = Math.max(left + minW, Math.min(1, start.x + start.w + dx));
        }
        if (handle.includes("n")) {
          top = Math.max(0, Math.min(bottom - minH, start.y + dy));
        }
        if (handle.includes("s")) {
          bottom = Math.max(top + minH, Math.min(1, start.y + start.h + dy));
        }
        crop = {
          x: left,
          y: top,
          w: right - left,
          h: bottom - top,
        };
        renderCropSelection();
      };
      const end = () => {
        cropSelection.removeEventListener("pointermove", move);
        cropSelection.removeEventListener("pointerup", end);
        cropSelection.removeEventListener("pointercancel", end);
      };
      cropSelection.addEventListener("pointermove", move);
      cropSelection.addEventListener("pointerup", end);
      cropSelection.addEventListener("pointercancel", end);
    }

    function moveCropWithKeyboard(event) {
      if (
        !cropEnabled ||
        !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)
      ) {
        return;
      }
      event.preventDefault();
      const amount = event.shiftKey ? 0.05 : 0.01;
      if (event.key === "ArrowLeft") {
        crop.x = Math.max(0, crop.x - amount);
      } else if (event.key === "ArrowRight") {
        crop.x = Math.min(1 - crop.w, crop.x + amount);
      } else if (event.key === "ArrowUp") {
        crop.y = Math.max(0, crop.y - amount);
      } else {
        crop.y = Math.min(1 - crop.h, crop.y + amount);
      }
      renderCropSelection();
    }

    image.addEventListener("load", renderCropSelection);
    const previewURL = URL.createObjectURL(blob);
    image.src = previewURL;
    cropToggle.addEventListener("click", () => {
      setCropEnabled(!cropEnabled);
    });
    cropReset.addEventListener("click", resetCrop);
    cropSelection.addEventListener("pointerdown", startCropPointer);
    cropSelection.addEventListener("keydown", moveCropWithKeyboard);
    cropSelection.addEventListener("dblclick", resetCrop);

    // 위치·크기 복원(없으면 중앙 근처 기본).
    const saved = loadScreenshotRect();
    if (saved) {
      const { left, top } = clampToViewport(
        saved.left,
        saved.top,
        saved.w,
        saved.h,
      );
      win.style.left = `${left}px`;
      win.style.top = `${top}px`;
      win.style.width = `${saved.w}px`;
      win.style.height = `${saved.h}px`;
    } else {
      win.style.left = `${Math.round(window.innerWidth / 2 - 260)}px`;
      win.style.top = `${Math.round(window.innerHeight / 2 - 200)}px`;
    }

    win
      .querySelector(".cheese-screenshot-win-close")
      .addEventListener("click", () => closeScreenshotPreview());
    win
      .querySelector(".cheese-screenshot-cancel")
      .addEventListener("click", () => closeScreenshotPreview());
    // 복사: 잘라내기 중이면 선택 영역을 복사한다. 성공하면 저장처럼 창을 닫는다.
    copyButton.addEventListener("click", async () => {
      if (copyButton.disabled) return;
      copyButton.disabled = true;
      let output;
      try {
        output = cropEnabled ? cropScreenshotBlob(image, crop) : Promise.resolve(blob);
      } catch {
        showScreenshotToast(false, "선택 영역을 만들 수 없어요");
        copyButton.disabled = false;
        return;
      }
      const ok = await copyScreenshot(output);
      if (!win.isConnected) return;
      if (ok) closeScreenshotPreview(true);
      else copyButton.disabled = false;
    });
    saveButton.addEventListener("click", async () => {
      if (saveButton.disabled) return;
      saveButton.disabled = true;
      let output = blob;
      let outputName = name;
      if (cropEnabled) {
        try {
          output = await cropScreenshotBlob(image, crop);
          outputName = `${name}_crop`;
        } catch {
          if (win.isConnected) showScreenshotToast(false, "선택 영역을 만들 수 없어요");
          saveButton.disabled = false;
          return;
        }
      }
      if (!win.isConnected) return; // 인코딩 중 취소하거나 새 미리보기로 교체됨
      downloadScreenshot(output, outputName, (r) =>
        onScreenshotSaved(r, output),
      );
      closeScreenshotPreview(true); // 저장으로 닫음 → 취소 토스트 안 띄움
    });

    document.body.appendChild(win);
    const cropResizeObserver =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(renderCropSelection)
        : null;
    cropResizeObserver?.observe(body);
    cropResizeObserver?.observe(image);
    win.__cheeseScreenshotCleanup = () => {
      cropResizeObserver?.disconnect();
      image.removeAttribute("src");
      URL.revokeObjectURL(previewURL);
    };
    renderCropSelection();
    bindScreenshotDrag(win, win.querySelector(".cheese-screenshot-win-header"));
    // CSS resize:both 로 크기를 바꾼 뒤 마우스를 놓는 순간(pointerup) 크기 저장.
    // (ResizeObserver는 appendChild 직후 0 크기로 발화해 0px가 저장되던 문제가 있어 안 씀.)
    win.addEventListener("pointerup", () => saveScreenshotRect(win));
    document.addEventListener("keydown", onScreenshotModalKey);
  }

  // 헤더를 잡아 창을 이동. 이동 종료 시 위치 저장.
  function bindScreenshotDrag(win, handle) {
    handle.addEventListener("pointerdown", (e) => {
      // 도구 버튼 위에서 시작한 드래그는 무시(버튼 클릭 우선).
      if (e.target.closest("button")) return;
      if (e.button !== 0) return;
      e.preventDefault();
      const rect = win.getBoundingClientRect();
      const offX = e.clientX - rect.left;
      const offY = e.clientY - rect.top;
      handle.setPointerCapture(e.pointerId);
      const move = (ev) => {
        const { left, top } = clampToViewport(
          ev.clientX - offX,
          ev.clientY - offY,
          rect.width,
          rect.height,
        );
        win.style.left = `${left}px`;
        win.style.top = `${top}px`;
      };
      const up = () => {
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", up);
        saveScreenshotRect(win);
      };
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", up);
    });
  }

  // ── 결과 토스트(성공/실패를 화면에 명확히 표시) ──────────────────────────────
  const SCREENSHOT_TOAST_ID = "cheese-screenshot-toast";
  let screenshotToastTimer = 0;
  function showScreenshotToast(ok, message) {
    document.getElementById(SCREENSHOT_TOAST_ID)?.remove();
    if (screenshotToastTimer) {
      clearTimeout(screenshotToastTimer);
      screenshotToastTimer = 0;
    }
    const toast = document.createElement("div");
    toast.id = SCREENSHOT_TOAST_ID;
    toast.className = `cheese-screenshot-toast ${ok ? "is-ok" : "is-fail"}`;
    toast.setAttribute("role", "status");
    toast.textContent = `${ok ? "📸 " : "⚠️ "}${message}`;
    document.body.appendChild(toast);
    // 진입 애니메이션 트리거.
    requestAnimationFrame(() => toast.classList.add("is-shown"));
    screenshotToastTimer = window.setTimeout(() => {
      toast.classList.remove("is-shown");
      window.setTimeout(() => toast.remove(), 250);
      screenshotToastTimer = 0;
    }, 2200);
  }

  // 아이콘/라벨을 현재 상태로 맞춘다. 멱등(변경 시만 갱신, 옵저버 자가발화 방지).
  function syncTabMuteButton() {
    const btn = document.querySelector(`.${TAB_MUTE_BUTTON_CLASS}`);
    if (!btn) return;
    const pressed = String(tabMutedState);
    if (btn.getAttribute("aria-pressed") === pressed) return;
    const label = tabMutedState ? "탭 음소거 해제" : "탭 음소거";
    btn.setAttribute("aria-pressed", pressed);
    btn.setAttribute("aria-label", label);
    btn.classList.toggle("is-muted", tabMutedState);
    const tip = btn.querySelector(".pzp-button__tooltip");
    const tipText = PlayerButtonMenu.tip(`${label} (Shift+M)`); // 단축키·우클릭 안내 유지(생성 시와 동일)
    if (tip && tip.textContent !== tipText) tip.textContent = tipText;
    const icon = btn.querySelector(".pzp-ui-icon");
    if (icon) icon.innerHTML = tabMuteIcon(tabMutedState);
  }

  let statsTimer = 0;

  function toggleStatsPanel() {
    if (document.getElementById(STATS_PANEL_ID)) closeStatsPanel();
    else openStatsPanel();
  }

  function openStatsPanel() {
    closeStatsPanel();
    const button = document.querySelector(`.${STATS_BUTTON_CLASS}`);
    const root = getPanelRoot(button) || findPlayer();
    if (!root) return;
    if (getComputedStyle(root).position === "static") {
      root.style.position = "relative";
    }
    // 치지직 재생 통계처럼 플레이어 화면 위에 띄우는 반투명 창. 머리줄을 끌어 옮기고 오른쪽 아래 모서리로
    // 크기를 바꾼다(플레이어 밖으로는 나가지 않는다). 영상 위에 계속 두고 보는 창이라 바깥을 눌러도 닫지 않고,
    // 컨트롤 바도 붙잡아 두지 않는다.
    const panel = document.createElement("div");
    panel.id = STATS_PANEL_ID;
    panel.className = "cheese-stream-stats-panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "스트림 정보");
    panel.innerHTML =
      `<div class="cheese-stats-head" data-stats-drag>` +
      `<strong>스트림 정보</strong>` +
      `<button type="button" class="cheese-mixer-close" data-stats-close aria-label="닫기">${closeIcon()}</button>` +
      `</div>` +
      `<div class="cheese-stats-body"></div>` +
      `<div class="cheese-stats-resize" data-stats-resize aria-hidden="true">` +
      `<svg viewBox="0 0 12 12" width="12" height="12"><path d="M11 4.5A6.5 6.5 0 0 1 4.5 11" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>` +
      `</div>`;
    panel.querySelector("[data-stats-close]")?.addEventListener("click", (e) => {
      e.preventDefault();
      closeStatsPanel();
    });
    // 창 안 누름·두 번 누름은 플레이어로 보내지 않는다(재생/일시정지·전체 화면이 바뀌지 않게).
    for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click", "dblclick", "contextmenu"]) {
      panel.addEventListener(type, (e) => e.stopPropagation());
    }
    bindStatsDrag(panel);
    root.appendChild(panel);
    bindStatsTips(panel, root);
    renderStatsPanel(panel);
    button?.setAttribute("aria-expanded", "true");
    // 영상이 잠깐(재렌더로 교체되는 한두 틱) 안 잡혀도 바로 닫지 않는다. 연속으로
    // 확실히 사라졌을 때(=페이지 이동)만 닫아 '저절로 사라짐'을 막는다.
    let statsMissStreak = 0;
    statsTimer = window.setInterval(() => {
      const p = document.getElementById(STATS_PANEL_ID);
      if (!p) {
        closeStatsPanel();
        return;
      }
      if (!isVideoAttached()) {
        statsMissStreak += 1;
        if (statsMissStreak * STATS_REFRESH_MS >= 3000) closeStatsPanel(); // 약 3초 연속 부재 시에만
        return;
      }
      statsMissStreak = 0;
      // 플레이어가 다시 그려져 창이 떨어졌으면 지금 플레이어에 다시 붙인다.
      const liveRoot = getPanelRoot(document.querySelector(`.${STATS_BUTTON_CLASS}`)) || findPlayer();
      if (liveRoot && p.parentElement !== liveRoot) {
        if (getComputedStyle(liveRoot).position === "static") liveRoot.style.position = "relative";
        liveRoot.appendChild(p);
        hideStatsTip();
      }
      renderStatsPanel(p);
    }, STATS_REFRESH_MS);
  }

  function closeStatsPanel() {
    if (statsTimer) {
      window.clearInterval(statsTimer);
      statsTimer = 0;
    }
    releaseControlsVisible("stats");
    hideStatsTip();
    document.getElementById(STATS_PANEL_ID)?.remove();
    document
      .querySelector(`.${STATS_BUTTON_CLASS}`)
      ?.setAttribute("aria-expanded", "false");
  }

  // 창 자리·크기: 플레이어 왼쪽 위 기준 px. 높이 null = 내용만큼(플레이어 높이 안). 페이지 저장소에 하나만 둔다
  // (모든 채널 같음). 플레이어가 작아지면(전체 화면 해제 등) 그때그때 안쪽으로 맞추고, 저장값은 그대로 둔다.
  const STATS_RECT_KEY = "cheeseStreamStats.rect";
  const STATS_EDGE_PX = 8;
  const STATS_MIN_W = 200;
  const STATS_MIN_H = 120;
  const STATS_DEFAULT_RECT = Object.freeze({ left: 12, top: 12, width: 280, height: null });
  let statsRect = loadStatsRect();
  function loadStatsRect() {
    try {
      const raw = JSON.parse(window.localStorage.getItem(STATS_RECT_KEY) || "null");
      if (!raw || typeof raw !== "object") return { ...STATS_DEFAULT_RECT };
      const num = (v, min, max, fallback) => (Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Math.round(Number(v)))) : fallback);
      return {
        left: num(raw.left, 0, 10000, STATS_DEFAULT_RECT.left),
        top: num(raw.top, 0, 10000, STATS_DEFAULT_RECT.top),
        width: num(raw.width, STATS_MIN_W, 2000, STATS_DEFAULT_RECT.width),
        height: raw.height == null ? null : num(raw.height, STATS_MIN_H, 2000, null),
      };
    } catch {
      return { ...STATS_DEFAULT_RECT };
    }
  }
  function saveStatsRect() {
    try {
      window.localStorage.setItem(STATS_RECT_KEY, JSON.stringify(statsRect));
    } catch {}
  }
  // 끌기(머리줄)·크기 바꾸기(오른쪽 아래 모서리). 포인터를 붙잡아 플레이어 밖으로 나가도 이어서 받는다.
  function bindStatsDrag(panel) {
    let drag = null;
    let lastHeadDown = null;
    panel.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const resize = e.target.closest?.("[data-stats-resize]");
      const head = !resize && e.target.closest?.("[data-stats-drag]");
      if (!resize && (!head || e.target.closest?.("button"))) return;
      e.preventDefault();
      hideStatsTip();
      // 머리줄을 빠르게 두 번 누르면 처음 자리·크기로. ⚠ 포인터를 붙잡으면 dblclick 대상이 창 전체가 되어
      //    머리줄인지 알 수 없다 → 누르기 간격으로 판단한다.
      const now = Date.now();
      if (head && lastHeadDown && now - lastHeadDown.at < 400 &&
        Math.abs(e.clientX - lastHeadDown.x) < 6 && Math.abs(e.clientY - lastHeadDown.y) < 6) {
        lastHeadDown = null;
        statsRect = { ...STATS_DEFAULT_RECT };
        saveStatsRect();
        positionStatsPanel(panel);
        return;
      }
      lastHeadDown = head ? { at: now, x: e.clientX, y: e.clientY } : null;
      const box = panel.getBoundingClientRect();
      drag = {
        mode: resize ? "resize" : "move",
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        left: panel.offsetLeft,
        top: panel.offsetTop,
        width: box.width,
        height: box.height,
      };
      try {
        panel.setPointerCapture(e.pointerId);
      } catch {}
      panel.classList.add(resize ? "is-resizing" : "is-dragging");
    });
    panel.addEventListener("pointermove", (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (drag.mode === "move") {
        statsRect.left = Math.round(drag.left + dx);
        statsRect.top = Math.round(drag.top + dy);
      } else {
        statsRect.width = Math.round(drag.width + dx);
        statsRect.height = Math.round(drag.height + dy);
      }
      positionStatsPanel(panel, drag.mode);
    });
    const end = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      panel.classList.remove("is-dragging", "is-resizing");
      drag = null;
      // 맞춘 값(플레이어 안쪽)을 저장한다.
      statsRect.left = panel.offsetLeft;
      statsRect.top = panel.offsetTop;
      statsRect.width = Math.round(panel.offsetWidth);
      if (panel.style.height) statsRect.height = Math.round(panel.offsetHeight);
      saveStatsRect();
    };
    panel.addEventListener("pointerup", end);
    panel.addEventListener("pointercancel", end);
  }

  // 줄 이름에 마우스를 올리면 보이는 짧은 설명. 다른 패널 말풍선(.cheese-mixer-power)과 같은 모양.
  // ⚠ 패널은 폭 280px·세로 스크롤(overflow-y)이라 패널 안에 그린 말풍선은 가장자리에서 잘린다.
  //    패널과 같은 플레이어 영역(root)에 말풍선 하나를 따로 두고 줄 이름 위치에 맞춰 옮긴다.
  const STATS_TIPS = Object.freeze({
    latency: "실제 방송보다 화면이 늦게 보이는 시간입니다. 클수록 채팅·방송 소리보다 뒤처집니다.",
    clockFix: "PC 시계가 치지직 서버보다 빠르면 +, 느리면 −입니다. 치지직 재생 통계의 레이턴시는 PC 시계로 재서 +면 이만큼 크게, −면 이만큼 작게 나옵니다. 위 레이턴시는 +면 치지직 값에서 이만큼 뺀 값, −면 더한 값입니다.",
    buffer: "미리 받아 둔 영상 길이입니다. 0초에 가까우면 회선이 느려 곧 멈출 수 있습니다.",
    bandwidth: "영상 조각을 받는 속도로 추정한 내 회선 속도입니다. 비트레이트보다 넉넉해야 끊기지 않습니다.",
    resolution: "지금 그리는 영상 크기입니다. '자동'은 회선에 따라 화질이 바뀌는 상태입니다.",
    fps: "방송이 보내는 1초당 프레임 수(방송 설정 값)입니다.",
    dropped: "내 브라우저가 제때 그리지 못해 건너뛴 프레임 / 지금까지 그린 프레임입니다. 내 PC 부담 때문에 생기며, 방송하는 쪽에서 버린 프레임은 세지 않습니다.",
    videoBitrate: "1초에 받는 영상 데이터 양입니다. 클수록 화질이 좋고 회선이 더 필요합니다.",
    gpu: "영상 풀기를 그래픽 카드가 맡는지입니다. 꺼져 있으면 CPU 부담이 커져 프레임 드랍이 늘 수 있습니다.",
    sampleRate: "소리를 1초에 몇 번 담는지입니다. 48,000 Hz 가 보통입니다.",
  });

  // 0.5초마다 다시 부른다. 줄 구성(이름·묶음)이 그대로면 값 글자만 바꾼다 — 통째로 다시 그리면
  // 마우스를 올려 둔 설명이 사라지고 값을 끌어 고르던 선택도 풀린다.
  function renderStatsPanel(panel) {
    const i = collectStreamInfo();
    const groups = [];
    if (i.isLive) {
      groups.push(["라이브", [
        ["레이턴시", i.latency, STATS_TIPS.latency],
        ...(i.clockFix ? [["PC 시계 보정", i.clockFix, STATS_TIPS.clockFix]] : []),
      ]]);
    }
    groups.push(["네트워크", [
      ["버퍼", i.buffer, STATS_TIPS.buffer],
      ["회선 속도", i.bandwidth ? `${i.bandwidth} (추정)` : null, STATS_TIPS.bandwidth],
    ]]);
    groups.push(["비디오", i.audioOnly ? null : [
      ["해상도", i.resolution, STATS_TIPS.resolution],
      ["FPS", i.fps, STATS_TIPS.fps],
      ["프레임 드랍", i.droppedFrames, STATS_TIPS.dropped],
      ["비트레이트", i.videoBitrate, STATS_TIPS.videoBitrate],
      ["코덱", i.videoCodec, ""],
      ["하드웨어 가속", gpuAccelLabel(), STATS_TIPS.gpu],
    ]]);
    groups.push(["오디오", [
      ["비트레이트", i.audioBitrate, ""],
      ["코덱", i.audioCodec, ""],
      ["채널", i.audioChannels, ""],
      ["샘플 속도", i.audioSampleRate, STATS_TIPS.sampleRate],
    ]]);
    const values = groups.flatMap(([, rows]) => (rows || []).map((row) => String(row[1] ?? "—")));
    const layout = groups.map(([title, rows]) => `${title}:${rows ? rows.map((row) => row[0]).join(",") : "-"}`).join("|");
    if (panel.__cheeseStatsLayout !== layout) {
      panel.__cheeseStatsLayout = layout;
      const body = groups.map(([title, rows]) =>
        `<div class="cheese-stats-group-title">${title}</div>` +
        (rows
          ? rows.map(([label, , tip]) =>
            `<div class="cheese-stats-row"><span${tip ? ` class="cheese-stats-tip" data-stats-tip="${tip}"` : ""}>${label}</span><strong></strong></div>`).join("")
          : '<p class="cheese-stats-note">오디오 전용 (라디오 모드)</p>'),
      ).join("");
      const bodyEl = panel.querySelector(".cheese-stats-body");
      if (bodyEl) bodyEl.innerHTML = body;
    }
    panel.querySelectorAll(".cheese-stats-row > strong").forEach((cell, index) => {
      const text = values[index] ?? "—";
      if (cell.textContent !== text) cell.textContent = text;
    });
    positionStatsPanel(panel);
  }

  const STATS_TIP_ID = "cheese-stream-stats-tip";
  const STATS_TIP_GAP_PX = 6;
  function hideStatsTip() {
    document.getElementById(STATS_TIP_ID)?.remove();
  }
  function showStatsTip(label, root) {
    const text = label.getAttribute("data-stats-tip");
    if (!text || !root?.isConnected) return;
    let tip = document.getElementById(STATS_TIP_ID);
    if (!tip || tip.parentElement !== root) {
      tip?.remove();
      tip = document.createElement("div");
      tip.id = STATS_TIP_ID;
      tip.className = "cheese-stream-stats-tip";
      tip.setAttribute("role", "tooltip");
      root.appendChild(tip);
    }
    tip.textContent = text;
    tip.classList.remove("is-visible");
    // 말풍선 크기를 잰 뒤 줄 이름 위(모자라면 아래)에, 왼쪽 끝을 맞춰 놓는다. 플레이어 밖으로 나가지 않게 가둔다.
    const box = root.getBoundingClientRect();
    const at = label.getBoundingClientRect();
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    let left = at.left - box.left;
    left = Math.max(4, Math.min(left, box.width - w - 4));
    let top = at.top - box.top - h - STATS_TIP_GAP_PX;
    if (top < 4) top = at.bottom - box.top + STATS_TIP_GAP_PX;
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
    tip.classList.add("is-visible");
  }
  function bindStatsTips(panel, root) {
    panel.addEventListener("pointerover", (e) => {
      const label = e.target.closest?.("[data-stats-tip]");
      if (label) showStatsTip(label, root);
    });
    panel.addEventListener("pointerout", (e) => {
      const label = e.target.closest?.("[data-stats-tip]");
      if (label && !label.contains(e.relatedTarget)) hideStatsTip();
    });
    // 스크롤하면 줄 이름이 움직여 말풍선이 엉뚱한 곳에 남는다.
    // 스크롤은 안쪽 본문(.cheese-stats-body)에서 일어나 거품이 오르지 않는다 → 잡기 단계로 받는다.
    panel.addEventListener("scroll", hideStatsTip, { passive: true, capture: true });
  }

  // 저장한 자리·크기를 플레이어 안쪽에 맞춰 놓는다. 크기를 바꾸는 중이면 자리는 두고 크기만 줄이고,
  // 옮기는 중이면 크기는 두고 자리만 맞춘다.
  function positionStatsPanel(panel, mode = "") {
    const root = panel.offsetParent || panel.parentElement;
    if (!root) return;
    const rw = root.clientWidth;
    const rh = root.clientHeight;
    if (!rw || !rh) return;
    const edge = STATS_EDGE_PX;
    const maxW = Math.max(120, rw - edge * 2);
    const maxH = Math.max(80, rh - edge * 2);
    let width = Math.min(Math.max(statsRect.width, Math.min(STATS_MIN_W, maxW)), maxW);
    if (mode === "resize") width = Math.min(width, Math.max(Math.min(STATS_MIN_W, maxW), rw - edge - panel.offsetLeft));
    const w = `${Math.round(width)}px`;
    if (panel.style.width !== w) panel.style.width = w;
    const maxHeight = `${Math.round(maxH)}px`;
    if (panel.style.maxHeight !== maxHeight) panel.style.maxHeight = maxHeight;
    if (statsRect.height == null) {
      if (panel.style.height) panel.style.height = "";
    } else {
      let height = Math.min(Math.max(statsRect.height, Math.min(STATS_MIN_H, maxH)), maxH);
      if (mode === "resize") height = Math.min(height, Math.max(Math.min(STATS_MIN_H, maxH), rh - edge - panel.offsetTop));
      const h = `${Math.round(height)}px`;
      if (panel.style.height !== h) panel.style.height = h;
    }
    const pw = panel.offsetWidth;
    const ph = panel.offsetHeight;
    const left = Math.round(Math.min(Math.max(statsRect.left, edge), Math.max(edge, rw - pw - edge)));
    const top = Math.round(Math.min(Math.max(statsRect.top, edge), Math.max(edge, rh - ph - edge)));
    if (panel.style.left !== `${left}px`) panel.style.left = `${left}px`;
    if (panel.style.top !== `${top}px`) panel.style.top = `${top}px`;
    panel.style.right = "auto";
    panel.style.bottom = "auto";
  }

  // 스트림 정보 버튼/패널 클릭 위임(오디오 믹서와 동일하게 document 레벨).
  // 탭 음소거 버튼 클릭(document 위임 — 플레이어 재렌더로 버튼이 교체돼도 동작).
  document.addEventListener("click", (e) => {
    const muteBtn = e.target.closest?.(`.${TAB_MUTE_BUTTON_CLASS}`);
    if (!muteBtn) return;
    e.preventDefault();
    e.stopPropagation();
    requestTabMuteToggle(); // 응답(cheese-tab-mute-content)으로 상태/아이콘 갱신
  });

  // 스크린샷 버튼 클릭(document 위임 — 플레이어 재렌더로 버튼이 교체돼도 동작).
  document.addEventListener("click", (e) => {
    const shotBtn = e.target.closest?.(`.${SCREENSHOT_BUTTON_CLASS}`);
    if (!shotBtn) return;
    e.preventDefault();
    e.stopPropagation();
    takeScreenshot();
  });

  // 스크린샷 단축키(Shift+S). 스크린샷 버튼이 표시된 상태에서, 채팅/입력 타이핑 중이
  // 아닐 때만 동작한다(치지직 기본 단축키와 겹치지 않게 Shift 조합 사용).
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.repeat) return;
      // Shift+S 만(다른 조합키가 섞이면 무시 — Ctrl/Alt/Meta 조합은 브라우저/OS용).
      if (e.ctrlKey || e.altKey || e.metaKey || !e.shiftKey) return;
      if (e.code !== "KeyS" && e.key !== "S" && e.key !== "s") return;
      if (featureFlags.screenshotButton) return; // 버튼 숨김=기능 끔
      if (isTypingTarget(e.target) || isTypingTarget(document.activeElement))
        return;
      // 플레이어가 있어야(라이브/다시보기) 캡처할 영상이 있다.
      if (!document.querySelector(".webplayer-internal-video")) return;
      e.preventDefault();
      e.stopPropagation();
      // DRM·프라임 콘텐츠는 단축키도 끈다(버튼과 같은 판정). 왜 안 되는지는 알려 준다.
      const protectedNow = screenshotProtectedState();
      if (protectedNow !== false) {
        if (protectedNow === true) {
          showScreenshotToast(false, "DRM·프라임 콘텐츠는 스크린샷을 찍을 수 없어요");
        }
        return;
      }
      takeScreenshot();
    },
    true,
  );

  // 탭 음소거 단축키(Shift+M). 탭 음소거 버튼이 표시된 상태에서, 타이핑 중이 아닐 때만
  // 브라우저 탭 전체 음소거를 토글한다(스크린샷 Shift+S와 동일한 게이트).
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.repeat) return;
      if (e.ctrlKey || e.altKey || e.metaKey || !e.shiftKey) return;
      if (e.code !== "KeyM" && e.key !== "M" && e.key !== "m") return;
      if (featureFlags.tabMute) return; // 버튼 숨김=기능 끔
      if (isTypingTarget(e.target) || isTypingTarget(document.activeElement))
        return;
      // 플레이어(라이브/다시보기)가 있을 때만.
      if (!document.querySelector(".webplayer-internal-video")) return;
      e.preventDefault();
      e.stopPropagation();
      requestTabMuteToggle(); // 응답으로 상태/아이콘 갱신
    },
    true,
  );

  // 재생 속도 단축키(다시보기 전용). 유튜브와 같은 키를 쓴다.
  //   Shift + >  빠르게 / Shift + <  느리게 → 치지직이 처리한다(2026-12 추가. 단계와 계산이 우리와 같다).
  //   Shift + ?  1배속 복귀 → 치지직에 없어 우리가 처리한다.
  // ⚠ > < 를 우리가 가로채면 치지직의 배속 표시가 뜨지 않고, 치지직이 막아 둔 광고 중에도 속도를 바꾸려 든다.
  //   그래서 막지 않고, 바뀐 속도만 이어받는다(adoptNativeSpeedKey).
  // 조절 단위를 0.05배로 골랐으면 단축키도 0.05배씩 바꾼다. 치지직 단축키는 0.25배씩만 바꾸므로 이때는 우리가
  // 처리하고, 같은 모양의 배속 표시를 띄운다(showSpeedOsd). 광고 중에는 바꾸지 않는다.
  // ⚠ 자판 배열·조합에 따라 e.key 가 "?" 로 올 수도, "/" 로 올 수도 있어 둘 다 본다.
  document.addEventListener(
    "keydown",
    (e) => {
      if (speedOsdTimer && !["Shift", "<", ">", "?"].includes(e.key)) hideSpeedOsd();
      if (e.ctrlKey || e.altKey || e.metaKey || !e.shiftKey) return;
      if (!isVodSeekPage() || featureFlags.speedButton) return;
      if (isTypingTarget(e.target) || isTypingTarget(document.activeElement))
        return;
      if (!document.querySelector(".webplayer-internal-video")) return;
      const key = e.key;
      const direction = e.code === "Period" ? 1 : e.code === "Comma" ? -1 : 0;
      if (direction && vodSpeedWheelStep === "fine") {
        if (isSpeedAdVisible()) return;
        stepPlaybackSpeedFine(direction);
        showSpeedOsd();
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (direction) {
        vodSpeedNativeKeyUntil = performance.now() + SPEED_NATIVE_KEY_WINDOW_MS;
        return;
      }
      if (key !== "?" && key !== "/" && e.code !== "Slash") return;
      resetPlaybackSpeed();
      showSpeedOsd();
      e.preventDefault();
      e.stopPropagation();
    },
    true,
  );

  // 오디오 믹서 단축키(Shift+A). 믹서 버튼이 표시된 상태에서 타이핑 중이 아닐 때만,
  // 버튼 클릭과 동일하게 동작(패널 토글 또는 즉시 활성화 옵션 반영).
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.repeat) return;
      if (e.ctrlKey || e.altKey || e.metaKey || !e.shiftKey) return;
      if (e.code !== "KeyA" && e.key !== "A" && e.key !== "a") return;
      if (featureFlags.audioMixer) return; // 믹서 기능 숨김이면 끔
      if (isTypingTarget(e.target) || isTypingTarget(document.activeElement))
        return;
      if (!document.querySelector(".webplayer-internal-video")) return;
      e.preventDefault();
      e.stopPropagation();
      // ⚠ '항상 켜기'면 좌클릭과 같은 on/off 는 의미가 없다(끌 수 없다는 안내만 뜬다).
      //   그 상태에서 단축키는 패널을 연다 — 안 그러면 팝업 플레이어처럼 버튼을 누르기
      //   번거로운 곳에서 설정을 바꿀 방법이 없다(단축키가 안 먹는 것처럼 보임).
      //   마우스 클릭 동작은 기존 그대로 둔다.
      if (mixerAlwaysOn) togglePanel();
      else handleMixerButtonClick();
    },
    true,
  );

  // 스트림 정보 단축키(Shift+I). 스트림 정보 버튼이 표시된 상태에서 타이핑 중이
  // 아닐 때만 패널을 토글한다.
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.repeat) return;
      if (e.ctrlKey || e.altKey || e.metaKey || !e.shiftKey) return;
      if (e.code !== "KeyI" && e.key !== "I" && e.key !== "i") return;
      if (featureFlags.streamStats) return; // 스트림 정보 숨김이면 끔
      if (isTypingTarget(e.target) || isTypingTarget(document.activeElement))
        return;
      if (!document.querySelector(".webplayer-internal-video")) return;
      e.preventDefault();
      e.stopPropagation();
      toggleStatsPanel();
    },
    true,
  );

  // 실시간 따라잡기 단축키(Shift+F). 따라잡기 버튼이 표시된 상태에서 타이핑 중이
  // 아닐 때만, 버튼 클릭과 동일하게 동작한다(라이브 전용 — 버튼도 라이브에만 뜬다).
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.repeat) return;
      if (e.ctrlKey || e.altKey || e.metaKey || !e.shiftKey) return;
      if (e.code !== "KeyF" && e.key !== "F" && e.key !== "f") return;
      if (featureFlags.liveSync) return; // 따라잡기 숨김=기능 끔
      if (isTypingTarget(e.target) || isTypingTarget(document.activeElement))
        return;
      if (!document.querySelector(".webplayer-internal-video")) return;
      if (!location.pathname.startsWith("/live/")) return; // 라이브에서만
      e.preventDefault();
      e.stopPropagation();
      // 버튼 상태를 그대로 따른다(정지 모드면 자동 따라잡기 해제).
      const btn = document.querySelector(`.${SYNC_BUTTON_CLASS}`);
      if (isSyncButtonLocked(btn)) return;
      if (btn?.classList.contains("is-stop") && !syncCatchUp) {
        setAutoSync(false);
        closeSyncMenu();
        return;
      }
      toggleSyncCatchUp();
    },
    true,
  );

  // ESC로 열린 패널 닫기(오디오 믹서 패널 / 스트림 정보 패널). 믹서 패널 내부의 빠른
  // 저장 이름 입력 모달이 열려 있으면 그 모달만 취소되도록 여기선 건드리지 않는다
  // (모달 취소는 패널 내부 keydown 리스너가 처리). 타이핑 중에도 ESC는 허용해야
  // 하지만, 모달/편집 입력의 ESC와 겹치지 않게 아래 순서로 판정한다.
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key !== "Escape") return;
      const mixerPanelOpen = !!(ui?.panel && document.body.contains(ui.panel));
      const statsPanelOpen = !!document.getElementById(STATS_PANEL_ID);
      // 스트림 정보 패널이 열려 있으면 우선 닫는다.
      if (statsPanelOpen) {
        e.preventDefault();
        e.stopPropagation();
        closeStatsPanel();
        return;
      }
      if (mixerPanelOpen) {
        // 패널 내부 모달(빠른 저장/커스텀 편집·내보내기·불러오기)이 열려 있으면 그
        // 모달만 취소되도록 여기선 건드리지 않는다(모달 취소는 내부 리스너/모달 로직).
        const modalOpen =
          quickSaveOpen ||
          alwaysOnOffAsk ||
          customExportOpen ||
          customImportOpen ||
          !!customDialog;
        if (modalOpen) return;
        e.preventDefault();
        e.stopPropagation();
        closePanel();
      }
    },
    true,
  );

  document.addEventListener("click", (e) => {
    const btn = e.target.closest?.(`.${STATS_BUTTON_CLASS}`);
    if (btn) {
      e.preventDefault();
      e.stopPropagation();
      toggleStatsPanel();
      return;
    }
    // 스트림 정보 창은 영상 위에 띄워 두고 보는 창이라 바깥을 눌러도 닫지 않는다(× · 버튼 · Esc 로 닫는다).
  });

  // ══ 라이브 싱크 따라잡기 ════════════════════════════════════════════════════
  // 지연이 크면 버튼이 활성화되고, 클릭 시 2배속으로 라이브 엣지까지 따라잡은 뒤
  // 1배속으로 복귀한다. 라이브에서만 동작한다.
  let syncCheckTimer = 0;
  let seekCheckTimer = 0; // 되감기/앞으로 버튼 활성 갱신(따라잡기와 독립)
  let syncCatchUp = null; // { core, raf, startedAt, originalRate }
  // 자동 따라잡기: 전역 설정(localStorage, 모든 채널 공유). 직접 켠 게 아니므로
  // MAIN world에서 페이지 origin localStorage를 그대로 쓴다.
  let autoSyncEnabled = loadAutoSync();
  let lastAutoCatchUpAt = 0; // 자동 발동 쿨다운용
  let lastUserSeekAt = 0; // 사용자가 직접 seek한 시각(자동 따라잡기 일시 중단용)
  let autoCatchUpPauseUntil = 0; // 이 시각까지 자동 따라잡기 중단(seek 크기에 따라 길이 가변)
  // 사용자가 직접 과거로 옮겨 보고 있는가. 지연이 시작 기준 아래로 돌아오면(라이브로 복귀) 풀린다.
  // 즉시 이동 기준을 넘는 큰 지연도 이게 아니면 '저절로 밀린 것'으로 보고 자동으로 따라잡는다.
  let syncUserBehind = false;
  // 치지직이 '라이브 지점에 있다'고 표시한 마지막 시각(플레이어 pzp-pc--onlive). 과거로 옮기면 빠지고
  // 라이브 버튼을 누르면 붙는다(실측). 회선이 느려 20초 넘게 밀려도 빠지므로 이것만으로는 판단하지 않는다.
  let lastOnLiveSeenAt = 0;
  let rewindButtonSeekUntil = 0; // 되감기 버튼이 일으킨 seek의 seeked까지 유효(짧은 되감기 판별)
  let syncSeekVideo = null; // seeked 리스너를 건 video(중복 등록 방지)
  let ourSeekUntil = 0; // 이 시각 이전의 seeked는 우리(jumpToLiveEdge)가 일으킨 것 → 무시
  let preSeekLatency = NaN; // seek 직전 지연(초). seeked에서 방향 판별에 사용
  // 라이브 페이지 최초 진입 후 자동 따라잡기를 1회 시도해야 하는 상태. 진입 직후엔
  // 플레이어 초기화로 seeked가 튀어 lastUserSeekAt이 찍히거나 쿨다운이 남아 자동이
  // 막힐 수 있으므로, 이 1회는 그 차단을 무시하고 발동시킨다(지연이 임계 미만이면
  // 발동 없이 플래그만 소진). tick의 페이지 전환에서 true로 세팅.
  let syncFreshLiveEntry = false;
  let freshEntryDeadline = 0; // 이 시각까지만 최초-진입 강제 시도(무한 대기 방지)
  let syncAdaptBoost = 0; // 이 방송에서 늦춘 초(0~SYNC_ADAPT_MAX_S)
  let syncAdaptOn = true; // 설정 '버퍼링 시 기준 자동 늦추기'(기본 켬)
  let syncAdaptCalmSince = 0; // 마지막으로 늦춘(또는 되돌린) 시각 — 되돌림 간격 기준
  let lastSeekGestureAt = 0; // 재생바·되감기 바·되감기 버튼·방향키 등 위치를 옮기려는 조작 시각
  let lastPlayerMenuAt = 0; // 화질·설정 메뉴를 누른 시각
  let syncAdaptWatch = null; // { video, until } — 목표 도달 직후 버퍼링 감시
  // 채널별 자동 따라잡기: { [channelId]: true(항상 켜기) | false(항상 끄기) }. 없으면 전체 설정.
  let autoSyncChannels = {};

  const syncEnableS = () => syncCfg.enable + syncAdaptBoost;
  // 이 지연 이상이면 배속 대신 라이브로 바로 옮긴다. 시작 지연을 크게 잡은 사용자(커스텀 목표 20초까지)는
  // 그만큼 늦춘다 — 고정 12초면 시작 지연 12초 이상에서 자동이 영영 발동하지 않았다(지연 ≥ 시작 && < 12).
  const syncJumpLatencyS = () => Math.max(syncJumpCfgS, syncEnableS() + 4);
  // 이 경로(manual=버튼·Shift+F, auto=자동 따라잡기)가 즉시 이동 기준 이상에서도 배속을 쓰는가.
  // 라이브 첫 진입·화질 전환 직후 따라잡기는 밀린 장면을 볼 이유가 없어 늘 즉시 이동한다.
  const syncLongRateFor = (source) =>
    SYNC_MODE !== "jump" &&
    ((source === "manual" && syncLongRate !== "off") ||
      (source === "auto" && syncLongRate === "all"));
  // 배속 중 디코딩이 못 따라가 멈춘 방송: 배속 대신 받아 둔 구간 안에서 건너뛴다(새 방송에서 되돌림).
  let syncSkipMode = false;
  // ── 지연이 클 때 배속 따라잡기가 버퍼가 바닥나 멈추면 이어 하기 ─────────────────────
  // 실측(2026-12-08, 60초 넘게 되감은 뒤 따라잡기): 1.5배속 55초 동안 앞쪽 버퍼가 정확히 초당 1.5초씩 줄었다
  // (82→1초, 그동안 새로 받은 조각 없음). 버퍼가 바닥나 따라잡기가 멈췄고, 4초 뒤 빈틈 건너뛰기가 23초 앞 구간으로
  // 옮겨 지연 46초에서 1배속으로 이어졌다 — 사용자는 '40~45초에서 멈춤, 한 번 더 눌러야 끝까지'로 본다.
  // 멀리 뒤처진 자리에서 조각을 이어 받지 못한 까닭은 아직 모른다(치지직 플레이어 쪽).
  // → 지연이 클 때 배속(longRate)으로 따라잡다 버퍼가 바닥나면 기준을 늦추지 않고(가까운 지연에서의 버퍼 부족과
  //   다르다), 데이터가 다시 들어와 재생되면 같은 경로로 이어서 따라잡는다. 30초 안·3번까지.
  const SYNC_RESUME_WINDOW_MS = 30000;
  const SYNC_RESUME_MAX = 3;
  const SYNC_RESUME_MIN_AHEAD_S = 2;
  const SYNC_RESUME_MIN_LEFT_S = 3; // 목표까지 이만큼 넘게 남았을 때만 이어 한다
  let syncResume = null; // { source, until }
  let syncResumeTries = 0;
  // 따라잡는 중 받아 둔 구간 끝에 닿았는데 바로 앞(SYNC_GAP_JUMP_MAX_S 안)에 받아 둔 구간이 있으면 그리로 옮기고
  // 따라잡기를 이어 간다. 실측(2026-12-08, 89초 되감은 뒤 따라잡기): 되감은 순간 앞쪽에 91초가 받아져 있어
  // 플레이어가 약 50초 동안 조각을 받지 않았고, 다시 받을 때는 이어질 조각 10개(20초)가 라이브 재생 목록(최근 약
  // 30초만 싣는다)에서 이미 빠져 그다음 조각부터 받았다 → 21초 빈틈. 빈틈 자체는 플레이어 버퍼 설정을 바꾸지 않는 한
  // 막을 수 없다(바꾸지 않는다). 예전에는 빈틈 앞에서 따라잡기가 멈추고 4.7초 굳은 뒤 빈틈 건너뛰기가 옮겼다.
  // 라이브 쪽으로 옮기는 것이라 따라잡기의 뜻과 같다.
  const SYNC_GAP_JUMP_MAX_S = 60;
  const SYNC_GAP_JUMP_PER_SESSION = 3;
  function syncNextBufferedStart(video) {
    try {
      const t = video.currentTime;
      let next = NaN;
      for (let i = 0; i < video.buffered.length; i += 1) {
        const start = video.buffered.start(i);
        if (start > t + 0.05 && start - t <= SYNC_GAP_JUMP_MAX_S && !(start >= next)) next = start;
      }
      return next;
    } catch {
      return NaN;
    }
  }
  // 옮겼으면 true. 세션마다 SYNC_GAP_JUMP_PER_SESSION 번까지.
  function syncJumpGap(session, video) {
    if ((session.gapJumps || 0) >= SYNC_GAP_JUMP_PER_SESSION) return false;
    const next = syncNextBufferedStart(video);
    if (!Number.isFinite(next)) return false;
    const gap = next - video.currentTime;
    ourSeekUntil = Date.now() + 3000; // 우리가 일으킨 seek(사용자 되감기로 보지 않는다)
    session.ownSeekUntil = Date.now() + 3000;
    try {
      video.currentTime = next + 0.1;
    } catch {
      return false;
    }
    session.gapJumps = (session.gapJumps || 0) + 1;
    session.lastProgressAt = Date.now();
    diagEvent("gap-skip", { v: Number(gap.toFixed(1)), during: "catchup" });
    return true;
  }
  // 따라잡기 세션이 버퍼 부족으로 끝날 때: 이어 하기를 걸었으면 true(기준을 늦추지 않는다).
  function armSyncResume(session, cur) {
    if (!session?.longRate || !Number.isFinite(cur) || cur <= syncTargetS() + SYNC_RESUME_MIN_LEFT_S) return false;
    if (syncResumeTries >= SYNC_RESUME_MAX) return false;
    syncResume = { source: session.source, until: Date.now() + SYNC_RESUME_WINDOW_MS };
    return true;
  }
  // 1초마다(updateSyncButtonState): 데이터가 다시 들어와 재생 중이면 이어서 따라잡는다. 시작했으면 true.
  function trySyncResume(lat) {
    if (!syncResume) return false;
    if (Date.now() > syncResume.until || !Number.isFinite(lat) || lat < syncCfg.enable) {
      syncResume = null;
      return false;
    }
    const video = findVideo();
    if (!video || video.paused || video.seeking || video.readyState < 3) return false;
    const ahead = syncBufferAhead(video);
    if (!(ahead >= SYNC_RESUME_MIN_AHEAD_S)) return false;
    const { source } = syncResume;
    syncResume = null;
    syncResumeTries += 1;
    diagEvent("catchup-resume", { source, v: lat });
    startSyncCatchUp({ source, resume: true });
    return true;
  }
  const syncTargetS = () =>
    Math.min(syncCfg.target + syncAdaptBoost, syncEnableS() - 0.5);
  function resetSyncAdapt() {
    syncAdaptBoost = 0;
    syncAdaptWatch = null;
    syncAdaptCalmSince = 0;
  }
  function raiseSyncAdapt() {
    syncAdaptWatch = null;
    if (!syncAdaptOn || syncAdaptBoost >= SYNC_ADAPT_MAX_S) return;
    syncAdaptBoost = Math.min(SYNC_ADAPT_MAX_S, syncAdaptBoost + SYNC_ADAPT_STEP_S);
    syncAdaptCalmSince = Date.now();
  }
  // 늦춘 뒤 한동안(SYNC_ADAPT_DECAY_MS) 버퍼가 바닥나지 않았으면 0.5초씩 원래 기준으로 되돌린다.
  function decaySyncAdapt() {
    if (!syncAdaptBoost || !syncAdaptCalmSince) return;
    if (Date.now() - syncAdaptCalmSince < SYNC_ADAPT_DECAY_MS) return;
    syncAdaptBoost = Math.max(0, syncAdaptBoost - SYNC_ADAPT_STEP_S);
    syncAdaptCalmSince = syncAdaptBoost ? Date.now() : 0;
  }
  // 위치를 옮기려는 조작·화질/설정 메뉴 조작을 기록한다(되감기 판정·기준 늦추기에 쓴다).
  //  - 플레이어 안을 누름(재생바·되감기 바·되감기/앞으로 버튼 등). 화질·설정 메뉴, 음량·게인, 우리 메뉴는 빼고 메뉴는 따로 센다.
  //  - 방향키·Home/End(입력칸 밖)
  function onSyncGesturePointer(event) {
    const el = event.target instanceof Element ? event.target : null;
    if (!el?.closest(".pzp-pc")) return;
    if (el.closest('[class*="setting"], [class*="quality"], .cheese-quality-button, #cheese-quality-menu')) {
      lastPlayerMenuAt = Date.now();
      return;
    }
    if (el.closest('.pzp-pc__volume-control, .pzp-pc-volume-control, [data-master-gain], .cheese-sync-menu')) return;
    lastSeekGestureAt = Date.now();
    seekPointerHeld = true;
  }
  // 재생바·되감기 바를 오래 끌면 seek 는 손을 뗄 때 일어난다 → 플레이어에서 시작한 누름을 떼는 순간도 조작으로 센다.
  let seekPointerHeld = false;
  function onSyncGesturePointerUp() {
    if (!seekPointerHeld) return;
    seekPointerHeld = false;
    lastSeekGestureAt = Date.now();
  }
  function onSyncGestureKey(event) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const el = event.target instanceof Element ? event.target : null;
    if (el?.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]')) return;
    lastSeekGestureAt = Date.now();
  }
  let syncGestureBound = false;
  function bindSyncGestures() {
    if (syncGestureBound) return;
    syncGestureBound = true;
    document.addEventListener("pointerdown", onSyncGesturePointer, true);
    document.addEventListener("pointerup", onSyncGesturePointerUp, true);
    document.addEventListener("pointercancel", onSyncGesturePointerUp, true);
    document.addEventListener("keydown", onSyncGestureKey, true);
  }
  function onSyncWaiting(event) {
    const watch = syncAdaptWatch;
    if (!watch || event.currentTarget !== watch.video) return;
    if (Date.now() > watch.until) {
      syncAdaptWatch = null;
      return;
    }
    // 화질·설정 메뉴를 막 누른 뒤의 버퍼링은 스트림을 다시 받는 것이지 목표가 바짝이라서가 아니다.
    if (Date.now() - lastPlayerMenuAt < SYNC_MENU_QUIET_MS) {
      syncAdaptWatch = null;
      return;
    }
    // ⚠ 버퍼가 실제로 바닥났을 때만 기준을 늦춘다. 버퍼가 남아 있는데 멈췄다면 우리 목표가 너무
    //   바짝이라서가 아니다(디코딩 부담 등). 예전엔 이것까지 늦춰 몇 번 만에 시작 지연이 2초 커졌다.
    if (!isSyncBufferStarved(watch.video)) {
      syncAdaptWatch = null;
      return;
    }
    raiseSyncAdapt();
    updateSyncButtonState();
  }
  // 앞쪽 버퍼가 바닥났는가(모르면 바닥난 것으로 본다 — 예전 동작 유지).
  function isSyncBufferStarved(video) {
    const ahead = syncBufferAhead(video);
    return !Number.isFinite(ahead) || ahead < SYNC_STARVED_AHEAD_S;
  }
  // 받아 둔 구간 안에서 목표 지연만큼 앞으로 건너뛴다. 디코딩 부담·네트워크 요청 없이 한 번에 끝난다.
  // 남길 버퍼(SYNC_SKIP_KEEP_S)를 빼고 건너뛸 수 있는 만큼만 옮긴다.
  function skipWithinBuffer(video, lat) {
    const ahead = syncBufferAhead(video);
    if (!Number.isFinite(ahead) || !Number.isFinite(lat)) return false;
    const step = Math.min(lat - syncTargetS(), ahead - SYNC_SKIP_KEEP_S);
    if (!(step >= SYNC_SKIP_MIN_S)) return false;
    ourSeekUntil = Date.now() + 1500; // 곧 발생할 seeked 는 우리 것 → 사용자 seek 로 보지 않는다
    try {
      video.currentTime += step;
    } catch {
      return false;
    }
    updateSyncButtonState();
    return true;
  }
  // 재생 위치에서 앞쪽으로 받아 둔 버퍼(초). 모르면 NaN.
  function syncBufferAhead(video) {
    try {
      const ranges = video.buffered;
      const t = video.currentTime;
      for (let i = 0; i < ranges.length; i += 1) {
        if (ranges.start(i) <= t + 0.1 && ranges.end(i) >= t) return ranges.end(i) - t;
      }
    } catch {}
    return NaN;
  }

  // 라이브 페이지의 채널(채널별 자동 따라잡기 기준). 다시보기·팝업 밖은 "".
  function syncChannelId() {
    return currentPageKey?.startsWith("live:") ? currentPageKey.slice(5) : "";
  }
  function channelAutoSyncMode() {
    const id = syncChannelId();
    const value = id ? autoSyncChannels[id] : undefined;
    return value === true ? "on" : value === false ? "off" : "inherit";
  }
  // 지금 이 방송에서 자동 따라잡기가 켜져 있는가(채널 설정 → 전체 설정 순).
  function autoSyncActive() {
    const mode = channelAutoSyncMode();
    return mode === "inherit" ? autoSyncEnabled : mode === "on";
  }
  function applyAutoSyncChannels(raw) {
    const next = {};
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      for (const [id, value] of Object.entries(raw)) {
        if (/^[0-9a-f]{32}$/i.test(id) && typeof value === "boolean") next[id] = value;
      }
    }
    autoSyncChannels = next;
    updateSyncButtonState();
  }
  // mode: "on" | "off" | "inherit". 저장은 격리 월드가 맡는다(채널 이름과 함께).
  function setChannelAutoSync(mode) {
    const id = syncChannelId();
    if (!id) return;
    const next = { ...autoSyncChannels };
    if (mode === "on") next[id] = true;
    else if (mode === "off") next[id] = false;
    else delete next[id];
    autoSyncChannels = next;
    window.postMessage(
      {
        source: "cheese-audio-mixer",
        type: "save-auto-sync-channel",
        channelId: id,
        mode: mode === "on" || mode === "off" ? mode : "inherit",
      },
      BRIDGE_ORIGIN,
    );
    updateSyncButtonState();
  }

  function loadAutoSync() {
    try {
      return window.localStorage.getItem(SYNC_AUTO_STORE_KEY) === "1";
    } catch {
      return false;
    }
  }

  function setAutoSync(enabled, options = {}) {
    autoSyncEnabled = Boolean(enabled);
    try {
      window.localStorage.setItem(SYNC_AUTO_STORE_KEY, enabled ? "1" : "0");
    } catch {}
    if (options.syncStorage !== false) {
      window.postMessage(
        {
          source: "cheese-audio-mixer",
          type: "save-auto-sync",
          enabled: autoSyncEnabled,
        },
        BRIDGE_ORIGIN,
      );
    }
    updateSyncButtonState();
  }

  function requestStoredAutoSync() {
    window.postMessage(
      {
        source: "cheese-audio-mixer",
        type: "load-auto-sync",
        fallback: autoSyncEnabled,
      },
      BRIDGE_ORIGIN,
    );
  }

  window.setTimeout(requestStoredAutoSync, 250);
  window.setTimeout(requestStoredAutoSync, 1500);

  function syncIcon() {
    // 빨리감기(▷▷) 아이콘
    return `<svg class="pzp-ui-icon__svg" focusable="false" xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <path d="M11 12.5v11l8-5.5-8-5.5Z" fill="currentColor"></path>
      <path d="M19 12.5v11l8-5.5-8-5.5Z" fill="currentColor"></path>
    </svg>`;
  }

  function syncStopIcon() {
    // 정지(■) 아이콘 — 자동 따라잡기 해제용
    return `<svg class="pzp-ui-icon__svg" focusable="false" xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <rect x="12" y="12" width="12" height="12" rx="2" fill="currentColor"></rect>
    </svg>`;
  }

  // 버튼 아이콘을 빨리감기/정지 사이에서 교체(불필요한 재렌더 방지).
  function setSyncIcon(btn, stop) {
    const wantStop = Boolean(stop);
    if (btn.dataset.icon === (wantStop ? "stop" : "play")) return;
    const wrap = btn.querySelector(".pzp-ui-icon");
    if (wrap) wrap.innerHTML = wantStop ? syncStopIcon() : syncIcon();
    btn.dataset.icon = wantStop ? "stop" : "play";
  }

  // 누를 수 없는 상태(지연이 작음)는 disabled 속성 대신 aria-disabled 로 표시한다. disabled 버튼에는
  // 브라우저가 마우스 이벤트 일부를 보내지 않아(Windows 에서 우클릭 메뉴가 열리는 mouseup 포함)
  // 지연이 작을 때 우클릭으로 자동 따라잡기 메뉴를 열 수 없었다. 좌클릭·단축키는 JS 에서 막는다.
  function setSyncButtonLocked(btn, locked) {
    if (!btn) return;
    if (locked) {
      if (btn.getAttribute("aria-disabled") !== "true") btn.setAttribute("aria-disabled", "true");
    } else if (btn.hasAttribute("aria-disabled")) {
      btn.removeAttribute("aria-disabled");
    }
  }

  function isSyncButtonLocked(btn) {
    return btn?.getAttribute("aria-disabled") === "true";
  }

  function createSyncButton() {
    const btn = document.createElement("button");
    btn.className = `${SYNC_BUTTON_CLASS} pzp-pc__setting-button pzp-button pzp-pc-ui-button`;
    btn.type = "button";
    setSyncButtonLocked(btn, true);
    btn.setAttribute("aria-label", "실시간 따라잡기");
    btn.dataset.icon = "play";
    btn.innerHTML = `<span class="pzp-button__tooltip pzp-button__tooltip--top">실시간 따라잡기</span><span class="pzp-ui-icon">${syncIcon()}</span>`;
    bindSyncTooltipHover();
    return btn;
  }

  // 비활성 버튼 위의 툴팁.
  //
  // ⚠ 치지직 툴팁은 CSS :hover 로 뜬다. 그런데 disabled 버튼에는 :hover 가 아예
  //   걸리지 않는다(실측: mouseenter·pointerover 는 오는데 matches(':hover') 는
  //   false). 그래서 따라잡기를 끝내 버튼이 잠기면 지연을 보려고 올려도 툴팁이
  //   뜨지 않았다.
  //   JS 이벤트는 정상으로 오므로, 그것으로 우리 클래스를 켜고 그 클래스에
  //   툴팁을 띄운다. disabled 는 그대로 둔다 — 접근성 의미와 클릭 차단을 유지한다.
  //   ⚠ 버튼은 페이지 이동·컨트롤 재생성으로 없어졌다 다시 만들어진다. 그래서
  //   버튼마다 리스너를 붙이지 않고 document 에서 한 번만 위임받는다(이 파일의
  //   클릭 처리도 같은 방식이다). pointerenter 는 버블하지 않으므로
  //   pointerover/pointerout 을 쓰고, 버튼 안 아이콘 사이를 오갈 때 깜빡이지
  //   않도록 경계를 확인한다.
  const SYNC_TIP_OPEN_CLASS = "is-tip-open";

  // 마지막으로 관측한 포인터 좌표. 툴팁을 열지 말지는 '버튼이 이벤트를 줬는가' 가
  // 아니라 '지금 포인터가 버튼 위에 있는가' 로 정한다.
  //
  // ⚠ 왜 좌표로 보는가. 버튼이 disabled 로 바뀌는 순간 pointerout 은 오지 않는데
  //   (실측) 치지직 툴팁은 :hover 로 뜨므로 그 순간 :hover 가 끊기며 사라진다.
  //   버튼의 hover/pointer 이벤트를 아무리 보정해도 이 전환을 따라갈 수 없다.
  //   좌표는 disabled 여부와 무관하므로 전환이 일어나도 판정이 흔들리지 않는다.
  let syncPointerX = null;
  let syncPointerY = null;

  function isPointerInsideSyncButton(el) {
    if (!el || syncPointerX === null || syncPointerY === null) return false;
    const rect = el.getBoundingClientRect();
    // 컨트롤이 자동으로 숨으면 크기가 0 이 된다. 그때는 툴팁도 닫는다.
    if (!(rect.width > 0) || !(rect.height > 0)) return false;
    return (
      syncPointerX >= rect.left &&
      syncPointerX <= rect.right &&
      syncPointerY >= rect.top &&
      syncPointerY <= rect.bottom
    );
  }

  function setSyncTooltipOpen(btn, open) {
    if (!btn) return;
    btn.classList.toggle(SYNC_TIP_OPEN_CLASS, open === true);
  }

  function closeAllSyncTooltips() {
    for (const el of document.querySelectorAll(
      `.${SYNC_BUTTON_CLASS}.${SYNC_TIP_OPEN_CLASS}`,
    )) {
      el.classList.remove(SYNC_TIP_OPEN_CLASS);
    }
  }

  // 지금 포인터 위치로 툴팁 상태를 다시 판정한다.
  // ⚠ 포인터가 멈춰 있어도 상태는 바뀐다(지연이 목표에 닿아 버튼이 잠기는 등).
  //   그래서 포인터 이동뿐 아니라 상태 갱신 쪽에서도 이 함수를 부른다.
  function updateSyncTooltipFromPointer() {
    const btn = document.querySelector(`.${SYNC_BUTTON_CLASS}`);
    if (!btn) {
      // 버튼이 사라졌으면 남아 있을 표시를 정리한다.
      closeAllSyncTooltips();
      return;
    }
    setSyncTooltipOpen(btn, isPointerInsideSyncButton(btn));
  }

  let syncTooltipDelegated = false;
  let syncTooltipRaf = 0;
  function bindSyncTooltipHover() {
    if (syncTooltipDelegated) return;
    syncTooltipDelegated = true;
    // ⚠ pointermove 는 아주 자주 온다. 좌표만 적어 두고 실제 판정은 한 프레임에
    //   한 번만 한다(여기서 지연 계산·플레이어 조회 같은 무거운 일은 하지 않는다).
    document.addEventListener(
      "pointermove",
      (event) => {
        syncPointerX = event.clientX;
        syncPointerY = event.clientY;
        if (syncTooltipRaf) return;
        syncTooltipRaf = requestAnimationFrame(() => {
          syncTooltipRaf = 0;
          updateSyncTooltipFromPointer();
        });
      },
      true,
    );
    // 포인터가 창 밖으로 나가면 pointermove 가 더 오지 않는다. 좌표를 비워
    // 남은 표시를 정리한다(잔상 방지).
    const forget = () => {
      syncPointerX = null;
      syncPointerY = null;
      closeAllSyncTooltips();
    };
    window.addEventListener("blur", forget);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) forget();
    });
    // 창 밖으로 빠져나간 경우(relatedTarget 이 없다).
    document.addEventListener("pointerout", (event) => {
      if (!event.relatedTarget) forget();
    });
  }

  // ── 라이브·다시보기 되감기/앞으로 ─────────────────────────────────────────
  // 치지직 라이브는 seekable.start가 진입 시점에서 거의 고정이고 end만 전진하는
  // DVR 성격(측정 확인). 그래서 seekable.start ~ (라이브 엣지-여유) 안에서 ±10초
  // 이동을 제공한다. 과거로 가면 onUserSeeked가 lastUserSeekAt을 기록해 자동
  // 따라잡기가 잠시 멈춘다(우리가 ourSeekUntil을 설정하지 않으므로 '사용자 seek'로 인식).
  // 다시보기는 같은 버튼 위치·아이콘을 재사용하되 치지직 기본 간격인 ±5초만 적용한다.
  // 아이콘 안 숫자(N)는 step에 따라 1~2자리. font-size를 자릿수에 맞춰 줄인다.
  function isLiveSeekPage() {
    return location.pathname.startsWith("/live/");
  }

  // 치지직 타임머신이 제공되면 자체 재생바와 겹치지 않도록 되감기 바를 숨긴다.
  // 식별 클래스가 없을 때는 타임머신이 없는 방송으로 간주한다.
  function hasChzzkTimemachine() {
    if (!isLiveSeekPage()) return false;
    const player =
      document.querySelector(".pzp-pc--seekable") ||
      findPlayer()?.closest?.(".pzp-pc--seekable");
    return Boolean(player);
  }

  function isVodSeekPage() {
    return location.pathname.startsWith("/video/");
  }

  function currentSeekStep() {
    return isVodSeekPage() ? vodSeekStepS : seekStepS;
  }

  // 아이콘 원(반지름 7, 선 두께 2) 안쪽 폭은 약 12px 다. 세 자리(100~120초)는 6.5px 로 줄여도 굵은 글자 폭이
  // 약 11.7px 라 선에 닿았다 → 6px 로 줄이고 글자 폭을 9.6px 로 맞춘 뒤, 작아진 만큼 기준선을 올려 원 가운데에 둔다.
  function seekIconFontSize(n) {
    return n >= 100 ? 6 : n >= 10 ? 8 : 9;
  }
  function seekIconTextY(n) {
    return n >= 100 ? 20.2 : 21.5;
  }
  function seekIconTextFit(n) {
    return n >= 100 ? ' textLength="9.6" lengthAdjust="spacingAndGlyphs"' : "";
  }

  function rewindIcon(step = currentSeekStep()) {
    const n = step;
    const fs = seekIconFontSize(n);
    return `<svg class="pzp-ui-icon__svg" focusable="false" xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <path d="M18 11a7 7 0 1 1-6.7 9" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"></path>
      <path d="M18 7.5 14 11l4 3.5V7.5Z" fill="currentColor"></path>
      <text x="18" y="${seekIconTextY(n)}" text-anchor="middle" font-size="${fs}" font-weight="700" fill="currentColor"${seekIconTextFit(n)}>${n}</text>
    </svg>`;
  }

  function forwardIcon(step = currentSeekStep()) {
    const n = step;
    const fs = seekIconFontSize(n);
    return `<svg class="pzp-ui-icon__svg" focusable="false" xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <path d="M18 11a7 7 0 1 0 6.7 9" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"></path>
      <path d="M18 7.5 22 11l-4 3.5V7.5Z" fill="currentColor"></path>
      <text x="18" y="${seekIconTextY(n)}" text-anchor="middle" font-size="${fs}" font-weight="700" fill="currentColor"${seekIconTextFit(n)}>${n}</text>
    </svg>`;
  }

  function createSeekButton(forward) {
    const btn = document.createElement("button");
    const cls = forward ? FORWARD_BUTTON_CLASS : REWIND_BUTTON_CLASS;
    btn.className = `${cls} pzp-pc__setting-button pzp-button pzp-pc-ui-button`;
    const vod = isVodSeekPage();
    if (vod) btn.classList.add(VOD_SEEK_BUTTON_CLASS);
    btn.type = "button";
    btn.disabled = true;
    const step = vod ? vodSeekStepS : seekStepS;
    const label = forward ? `${step}초 앞으로` : `${step}초 되감기`;
    const tip = forward ? `${step}초 앞으로 (→)` : `${step}초 되감기 (←)`;
    btn.dataset.seekLabelSignature = `${forward ? "forward" : "rewind"}:${step}`;
    btn.setAttribute("aria-label", label);
    btn.innerHTML = `<span class="pzp-button__tooltip pzp-button__tooltip--top">${tip}</span><span class="pzp-ui-icon">${forward ? forwardIcon(step) : rewindIcon(step)}</span>`;
    return btn;
  }

  // step 변경 시 이미 떠 있는 버튼의 아이콘/라벨을 갱신(재생성 없이).
  function refreshSeekButtonLabels() {
    document
      .querySelectorAll(`.${REWIND_BUTTON_CLASS}, .${FORWARD_BUTTON_CLASS}`)
      .forEach((button) => {
        const forward = button.classList.contains(FORWARD_BUTTON_CLASS);
        const step = button.classList.contains(VOD_SEEK_BUTTON_CLASS)
          ? vodSeekStepS
          : seekStepS;
        const direction = forward ? "앞으로" : "되감기";
        const signature = `${forward ? "forward" : "rewind"}:${step}`;
        // ensure tick 때 같은 SVG를 계속 다시 쓰면 전역 MutationObserver를 한 번 더
        // 깨우고 기존 노드를 버리게 된다. 모드/간격이 실제로 바뀔 때만 갱신한다.
        if (button.dataset.seekLabelSignature === signature) return;
        button.dataset.seekLabelSignature = signature;
        button.setAttribute("aria-label", `${step}초 ${direction}`);
        button.innerHTML = `<span class="pzp-button__tooltip pzp-button__tooltip--top">${step}초 ${direction} (${forward ? "→" : "←"})</span><span class="pzp-ui-icon">${forward ? forwardIcon(step) : rewindIcon(step)}</span>`;
      });
  }

  // 현재 video의 이동 가능 범위를 반환. 라이브는 DVR seekable 범위, 다시보기는
  // 전체 재생 시간을 사용한다.
  function getSeekWindow() {
    const v = findVideo();
    if (!v) return null;
    if (isVodSeekPage()) {
      let end = Number(v.duration);
      if (
        (!Number.isFinite(end) || end <= 0) &&
        v.seekable &&
        v.seekable.length
      ) {
        end = v.seekable.end(v.seekable.length - 1);
      }
      if (!Number.isFinite(end) || end <= 0) return null;
      return { video: v, start: 0, end, cur: v.currentTime, mode: "vod" };
    }
    if (!isLiveSeekPage() || !v.seekable || !v.seekable.length) return null;
    const start = v.seekable.start(0);
    const end = v.seekable.end(v.seekable.length - 1);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start)
      return null;
    return { video: v, start, end, cur: v.currentTime, mode: "live" };
  }

  // 되감기/앞으로 오버레이 누적 표시용. 짧은 간격 내 같은 방향 연속이면 초를 합산.
  const SEEK_ACCUM_WINDOW_MS = 1200; // 이 간격 안의 같은 방향 조작은 누적(연타/홀드)
  let seekAccumSec = 0;
  let seekAccumForward = null;
  let seekAccumAt = 0;

  // ±step초 이동(seekable 윈도우로 클램프). forward=true면 앞으로.
  function seekBy(forward) {
    const w = getSeekWindow();
    if (!w) return;
    // 되감기 제한 방송에서는 우리 기능으로 과거로 가지 않는다(UI 를 숨겨도 단축키·
    // 꾹 누르기 같은 다른 진입점이 남아 있어 실행 지점에서도 막는다).
    // ⚠ 앞으로 이동은 막지 않는다. 이미 과거에 서 있는 사용자가 현재로 돌아올 수
    //   있어야 한다(강제로 엣지로 점프시키지도 않는다).
    if (!forward && w.mode === "live" && liveRewindRestricted) return;
    const amount = w.mode === "vod" ? vodSeekStepS : seekStepS;
    const step = forward ? amount : -amount;
    // 라이브는 엣지 직전까지만, 다시보기는 영상 끝까지 이동한다.
    const maxFwd =
      w.mode === "vod" ? w.end : Math.max(w.start, w.end - SEEK_EDGE_PAD_S);
    let target = w.cur + step;
    target = Math.max(w.start, Math.min(maxFwd, target));
    if (Math.abs(target - w.cur) < 0.05) return; // 이미 끝/시작
    // ourSeekUntil은 일부러 설정하지 않는다 → onUserSeeked가 '사용자 seek'로
    // 인식해 되감기 시 자동 따라잡기를 잠시 멈춘다(의도된 동작).
    // 되감기 버튼으로 10초 이내만 되감았으면 '짧은 되감기'로 표시해 onUserSeeked가
    // 60초 대신 짧은(10초) 일시정지를 적용하게 한다(잠깐 놓친 부분 확인용).
    if (
      w.mode === "live" &&
      !forward &&
      Math.abs(target - w.cur) <= SYNC_SHORT_REWIND_MAX_S + 0.5
    ) {
      rewindButtonSeekUntil = Date.now() + 3000; // seeked가 곧 도착(여유 3초)
    }
    const moved = Math.round(Math.abs(target - w.cur)); // 실제 이동한 초(클램프 반영)
    w.video.currentTime = target;
    // 조작 화면 피드백(전역 옵션): 방향 아이콘 + 누적 초. 버튼/홀드/단축키 공통 실행점.
    // 짧은 시간(SEEK_ACCUM_WINDOW_MS) 내 '같은 방향' 연속 조작이면 초를 누적해서 보여준다
    // (꾹 누르기/연타 대응). 방향이 바뀌거나 시간이 지나면 리셋한다.
    const now = Date.now();
    if (
      seekAccumForward === forward &&
      now - seekAccumAt < SEEK_ACCUM_WINDOW_MS
    ) {
      seekAccumSec += moved;
    } else {
      seekAccumSec = moved;
      seekAccumForward = forward;
    }
    seekAccumAt = now;
    showActionOverlay(
      forward ? "forward" : "rewind",
      `${seekAccumSec}초`,
      forward ? "forward" : "rewind",
    );
    // 되감기로 라이브 엣지에서 유의미하게 뒤(과거)에 서면 hls 강제 동기화를 무력화해
    // 지연이 커져도 원점으로 튕기지 않게 한다. 엣지 근처로 복귀하면 원복.
    if (w.mode === "live") updateHlsRewindLock(target, w.end);
  }

  // 현재 목표 위치가 라이브 엣지에서 얼마나 뒤인지에 따라 hls 되감기 락을 켜고 끈다.
  // 엣지에서 REWIND_LOCK_MIN_BEHIND_S 이상 뒤면 락(강제 동기화 방지), 엣지 근처면 언락.
  const REWIND_LOCK_MIN_BEHIND_S = 5;
  function updateHlsRewindLock(target, liveEnd) {
    const behind = liveEnd - target;
    if (behind >= REWIND_LOCK_MIN_BEHIND_S) lockHlsForRewind();
    else unlockHlsForRewind();
  }

  // 버튼 활성/비활성 갱신: 윈도우 양 끝이면 해당 방향 버튼 비활성.
  function updateSeekButtonsState() {
    const rew = document.querySelector(`.${REWIND_BUTTON_CLASS}`);
    const fwd = document.querySelector(`.${FORWARD_BUTTON_CLASS}`);
    // 치지직이 플레이어를 재렌더하며 버튼을 먼저 제거한 경우 타이머만 남기지 않는다.
    // 전역 옵저버의 다음 tick이 버튼을 복원하면 startSeekCheck도 다시 시작된다.
    if (!rew && !fwd) {
      stopSeekCheck();
      return;
    }
    if (document.hidden) return;
    const w = getSeekWindow();
    if (!w) {
      if (rew) rew.disabled = true;
      if (fwd) fwd.disabled = true;
      return;
    }
    const maxFwd =
      w.mode === "vod" ? w.end : Math.max(w.start, w.end - SEEK_EDGE_PAD_S);
    if (rew) rew.disabled = w.cur - w.start < 0.5; // 더 되감을 게 없으면 비활성
    if (fwd) fwd.disabled = maxFwd - w.cur < 0.5; // 라이브 엣지면 비활성
  }

  function ensureSeekButtons() {
    const live = isLiveSeekPage();
    const vod = isVodSeekPage();
    const shouldShow =
      (live && !featureFlags.liveRewind) ||
      (vod && featureFlags.vodSeekButtons);
    if (!shouldShow) {
      removeSeekButtons();
      return;
    }
    const player = findPlayer();
    if (!player) return;
    const controls = sideControls(player, "rewind");
    if (!controls) return;
    // 여기서는 '존재 보장'만 한다(초기 대략 위치). 최종 위치는 arrangePlayerButtons 가
    // rewind/forward 각각의 slot 대로 재배치한다.
    const syncBtn = controls.querySelector(`.${SYNC_BUTTON_CLASS}`);
    const rightAnchor =
      controls.querySelector(`.${STATS_BUTTON_CLASS}`) ||
      controls.querySelector(".custom__clip-button") ||
      controls.firstChild;
    const baseAnchor =
      syncBtn || insertAnchorFor(controls, "rewind", rightAnchor);
    // SPA 이동으로 라이브와 다시보기 사이를 오가면 같은 클래스의 이전 버튼이 남을 수
    // 있다. 모드가 달라졌을 때만 교체해 숫자와 동작 상태를 정확히 맞춘다.
    player
      .querySelectorAll(`.${REWIND_BUTTON_CLASS}, .${FORWARD_BUTTON_CLASS}`)
      .forEach((button) => {
        if (button.classList.contains(VOD_SEEK_BUTTON_CLASS) !== vod) {
          button.remove();
        }
      });
    // 되감기 제한 방송에서는 되감기 버튼만 뺀다. 앞으로/따라잡기는 현재 시점으로
    // 돌아오는 기능이라 그대로 둔다.
    const hideRewind = live && liveRewindRestricted;
    if (hideRewind) {
      player
        .querySelectorAll(`.${REWIND_BUTTON_CLASS}`)
        .forEach((button) => button.remove());
    } else if (!player.querySelector(`.${REWIND_BUTTON_CLASS}`)) {
      controls.insertBefore(createSeekButton(false), baseAnchor);
    }
    if (!player.querySelector(`.${FORWARD_BUTTON_CLASS}`)) {
      // 따라잡기가 앵커면 그 다음(되감기·따라잡기·앞으로). 아니면 되감기 바로 다음
      // (되감기·앞으로가 붙게).
      const rewindBtn = controls.querySelector(`.${REWIND_BUTTON_CLASS}`);
      const fwdAnchor = syncBtn
        ? syncBtn.nextSibling
        : rewindBtn
          ? rewindBtn.nextSibling
          : baseAnchor;
      controls.insertBefore(createSeekButton(true), fwdAnchor);
    }
    refreshSeekButtonLabels();
    startSeekCheck();
    updateSeekButtonsState();
  }

  // 되감기/앞으로 버튼 활성 상태를 1초 주기로 갱신(따라잡기 기능과 독립).
  function startSeekCheck() {
    if (seekCheckTimer || document.hidden) return;
    seekCheckTimer = window.setInterval(updateSeekButtonsState, SYNC_CHECK_MS);
  }

  function stopSeekCheck() {
    if (seekCheckTimer) {
      window.clearInterval(seekCheckTimer);
      seekCheckTimer = 0;
    }
  }

  function removeSeekButtons() {
    stopSeekCheck();
    document
      .querySelectorAll(`.${REWIND_BUTTON_CLASS}, .${FORWARD_BUTTON_CLASS}`)
      .forEach((b) => b.remove());
    // 되감기 바는 버튼과 독립(applyLiveSeekBar 가 관리) — 여기서 지우지 않는다. 예전엔
    // removeSeekBar() 를 불렀는데, 되감기 숨김 시 tick 이 removeSeekButtons(바 제거)→
    // applyLiveSeekBar(바 생성)를 반복해 전역 옵저버가 무한 발화하며 바가 진동했다.
  }

  // 숨겨진 탭에서는 버튼을 누를 수 없으므로 1초 상태 확인도 멈춘다. 복귀 시 버튼이
  // 남아 있으면 즉시 상태를 맞추고 타이머를 재개한다.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      stopSeekCheck();
      return;
    }
    // 탭이 다시 보이면 최대 화질 고정을 즉시 재시도한다. applyMaxQuality 는 백그라운드
    // 탭에서 개입하지 않으므로(대역폭·디코드 부하), 방송을 한 번에 여러 개 켜면 숨은 탭들이
    // 치지직 ABR 이 고른 낮은 화질(360p 등)로 시작한다. 그동안 timeupdate 이벤트 경로도
    // 같은 게이트에 막혀 maxQualitySetHeight 가 0 으로 남는다. 예전엔 복구를 tick 폴링에만
    // 맡겼는데, tick 은 MutationObserver 로만 깨어나므로 채팅이 조용하거나 다시보기면
    // 변이가 안 와서 낮은 화질이 그대로 굳었다. 가시화 시점에 직접 한 번 건다.
    applyMaxQuality();
    if (!isLiveSeekPage() && !isVodSeekPage()) {
      removeSeekButtons();
      return;
    }
    if (
      document.querySelector(
        `.${REWIND_BUTTON_CLASS}, .${FORWARD_BUTTON_CLASS}`,
      )
    ) {
      updateSeekButtonsState();
      startSeekCheck();
    }
  });

  // ── 라이브 되감기 바(seekable 구간 표시 + 드래그 seek) ──────────────────────
  // 치지직 라이브 프로그레스바는 현재를 항상 100%로 두고 되감기 가능 범위(seekable
  // 윈도우)를 시각적으로 보여주지 않으며, 그 슬라이더는 0x0로 접혀 실체가 없다.
  // 그래서 하단 컨트롤 바(.pzp-pc__bottom) 바로 위에 우리 바를 띄워 seekable 구간과
  // 현재 위치(playhead)를 표시하고, 드래그해 임의 지점으로 seek 한다. 컨트롤이
  // 보일 때만 나타난다. 자동 따라잡기 연동은 seekBy와 동일('사용자 seek' 인식).
  let seekBarRaf = 0;
  let seekBarDragging = false;
  let seekBarClsObs = null;
  let seekBarHovered = false; // 바 위에 마우스가 있는지(컨트롤 강제 유지용)
  // 라이브 엣지 근처에서는 seekable.end가 세그먼트 단위로 점프할 때 playhead가
  // 좌우로 왕복해 산만해진다. 충분히 라이브에 가까우면 시각 위치만 끝에 고정하고,
  // 임계 주변에서 깜빡이지 않도록 진입/이탈값에 작은 차이를 둔다.
  const SEEK_BAR_LIVE_SNAP_MIN_S = 3;
  const SEEK_BAR_LIVE_SNAP_MAX_S = 4.5;
  const SEEK_BAR_LIVE_SNAP_MARGIN_S = 1.5;
  const SEEK_BAR_LIVE_SNAP_HYSTERESIS_S = 0.5;
  let seekBarLiveEdgeVisual = false;
  let seekBarLastVisualP = NaN;

  function getSeekBarLiveSnapThresholds() {
    const target = Number(syncCfg?.target);
    const enter = Math.min(
      SEEK_BAR_LIVE_SNAP_MAX_S,
      Math.max(
        SEEK_BAR_LIVE_SNAP_MIN_S,
        (Number.isFinite(target) ? target : SYNC_PRESETS.normal.target) +
          SEEK_BAR_LIVE_SNAP_MARGIN_S,
      ),
    );
    return {
      enter,
      exit: enter + SEEK_BAR_LIVE_SNAP_HYSTERESIS_S,
    };
  }

  // 라이브 프로그레스 슬라이더(.pzp-pc__progress-slider)는 라이브에선 0x0로 접혀
  // 실체가 없다(현재를 항상 100%로 두는 구조). 그래서 실제 폭을 가진 하단 컨트롤
  // 바(.pzp-pc__bottom)를 앵커로 삼아 그 위에 오버레이를 띄운다.
  function findSeekBarAnchor() {
    const player = findPlayer();
    return player?.querySelector(".pzp-pc__bottom") || null;
  }

  // 큰 전체 화면에서 치지직이 버튼 묶음만 키운다(실측 1.3배, 버튼 윗부분 44px → 54.8px). 같은 거리의 바는 버튼과
  // 겹치고, 튀어나온 만큼만 올려도 간격이 그대로라 커진 버튼 옆에서 좁아 보인다(실측 13px → 13px).
  // 튀어나온 만큼 올린 뒤, 평소 막대(6px)와 버튼 사이 간격도 버튼과 같은 배율로 넓힌다.
  function syncSeekBarRaise() {
    const bar = document.querySelector(`.${SEEK_BAR_CLASS}`);
    const player = bar?.parentElement;
    const row = player?.querySelector(".pzp-pc__bottom-buttons");
    if (!row) return;
    const rowTop = row.getBoundingClientRect().top;
    let overhang = 0;
    let scale = 1;
    player.querySelectorAll(".pzp-pc__bottom-buttons-left, .pzp-pc__bottom-buttons-right").forEach((group) => {
      const rect = group.getBoundingClientRect();
      if (!rect.height) return;
      overhang = Math.max(overhang, rowTop - rect.top);
      if (group.offsetHeight) scale = Math.max(scale, rect.height / group.offsetHeight);
    });
    const TRACK_INSET = 5; // 바 16px 안에서 평소 막대 6px 아래쪽 여백
    const current = parseFloat(bar.style.getPropertyValue("--cheese-live-seek-bar-raise")) || 0;
    const trackAboveRow = rowTop - bar.getBoundingClientRect().bottom - current + TRACK_INSET;
    const raise = overhang + Math.max(0, trackAboveRow) * (scale - 1);
    const value = `${Math.round(raise * 10) / 10}px`;
    if (bar.style.getPropertyValue("--cheese-live-seek-bar-raise") !== value) {
      bar.style.setProperty("--cheese-live-seek-bar-raise", value);
    }
  }

  // 전체 화면을 오가거나 창 크기가 바뀌면 배율이 달라진다. 치지직이 클래스를 늦게 바꿀 때를 대비해 한 번 더 잰다.
  function resyncSeekBarRaise() {
    syncSeekBarRaise();
    setTimeout(syncSeekBarRaise, 300);
  }
  document.addEventListener("fullscreenchange", resyncSeekBarRaise);
  window.addEventListener("resize", resyncSeekBarRaise);

  function seekBarTimeAt(clientX, barEl, w) {
    const r = barEl.getBoundingClientRect();
    const frac = Math.min(1, Math.max(0, (clientX - r.left) / (r.width || 1)));
    // 앞으로는 라이브 엣지 직전(여유)까지만 허용.
    const maxT = Math.max(w.start, w.end - SEEK_EDGE_PAD_S);
    return Math.max(
      w.start,
      Math.min(maxT, w.start + frac * (w.end - w.start)),
    );
  }

  // 드래그/클릭으로 target 시각으로 seek. 되감기(과거로)면 자동 따라잡기 pause 표시.
  function seekBarSeekTo(target, w) {
    if (!w || !w.video) return;
    if (Math.abs(target - w.video.currentTime) < 0.05) return;
    const back = target < w.video.currentTime;
    // 제한 방송에서는 바를 통한 과거 이동도 막는다(바 자체는 이미 숨기지만,
    // 숨기기 전에 잡고 있던 드래그가 남아 있을 수 있다).
    if (back && w.mode === "live" && liveRewindRestricted) return;
    if (back && w.video.currentTime - target <= SYNC_SHORT_REWIND_MAX_S + 0.5) {
      rewindButtonSeekUntil = Date.now() + 3000; // 짧은 되감기 → 짧은 pause
    }
    try {
      w.video.currentTime = target;
    } catch {}
    // 되감기 바로 과거에 서면 hls 강제 동기화 무력화(엣지 복귀 시 원복).
    updateHlsRewindLock(target, w.end);
  }

  // 되감기 바를 지금 띄워야 하는가. 표시 판정과 안정 판정이 갈라지지 않도록
  // 한 곳에서만 정한다.
  //   - liveSeekBarOn: 사용자 설정(정책이 이 값을 덮어쓰지 않는다)
  //   - liveRewindRestricted: 이번 방송의 재생 정책(과거 이동 제한)
  //   - hasChzzkTimemachine: 치지직 재생바가 이미 있으면 우리 바는 접는다
  function shouldShowLiveSeekBar() {
    return (
      liveSeekBarOn &&
      isLiveSeekPage() &&
      !liveRewindRestricted &&
      !hasChzzkTimemachine()
    );
  }

  // 되감기 '버튼' 을 지금 띄워야 하는가. 앞으로 버튼은 이 판정을 쓰지 않는다
  // (정책은 과거 이동만 막는다).
  function shouldShowLiveRewindButton() {
    return !featureFlags.liveRewind && !liveRewindRestricted;
  }

  function ensureSeekBar() {
    // 되감기 바는 '되감기 바 표시' 토글(liveSeekBarOn)만 따른다. '라이브 되감기 숨김'
    // (featureFlags.liveRewind)은 플레이어의 되감기/앞으로 '버튼'만 숨기는 것이고, 바는
    // 별개다. 버튼을 숨겨도 탐색할 수 있도록 바는 유지한다.
    // ⚠ '바가 있어야 하는가' 를 한 곳에서만 판단한다. 예전에는 여기와
    //   isTickStable 이 서로 다른 조건을 썼다. 제한 방송에서 ensureSeekBar 는
    //   바를 지우는데 stable 판정은 '있어야 한다' 고 봐서, tick 이 영원히
    //   불안정으로 남았다.
    if (!shouldShowLiveSeekBar()) {
      removeSeekBar();
      return;
    }
    const player = findPlayer();
    if (!player) return;
    const anchor = findSeekBarAnchor();
    if (!anchor) return; // 컨트롤 바가 아직 없으면 다음 기회에
    if (!document.documentElement.hasAttribute(SEEK_BAR_ROOT_ATTR)) {
      document.documentElement.setAttribute(SEEK_BAR_ROOT_ATTR, "");
    }
    let bar = player.querySelector(`:scope > .${SEEK_BAR_CLASS}`);
    if (!bar) {
      // 오버레이는 player(.pzp-pc)에 붙이고, 위치는 컨트롤 바 바로 위로 CSS가 잡는다.
      if (getComputedStyle(player).position === "static") {
        player.style.position = "relative";
      }
      bar = document.createElement("div");
      bar.className = SEEK_BAR_CLASS;
      bar.innerHTML =
        `<div class="${SEEK_BAR_CLASS}__track">` +
        `<div class="${SEEK_BAR_CLASS}__range"></div>` +
        `<div class="${SEEK_BAR_CLASS}__playhead"></div>` +
        `<div class="${SEEK_BAR_CLASS}__tip" style="display:none"></div>` +
        `</div>`;
      const track = bar.querySelector(`.${SEEK_BAR_CLASS}__track`);
      const tip = bar.querySelector(`.${SEEK_BAR_CLASS}__tip`);

      const onMove = (e) => {
        if (!seekBarDragging) return;
        e.preventDefault();
        const w = getSeekWindow();
        if (!w) return;
        seekBarSeekTo(seekBarTimeAt(e.clientX, track, w), w);
      };
      const onUp = () => {
        if (!seekBarDragging) return;
        seekBarDragging = false;
        bar.classList.remove("is-dragging");
        document.removeEventListener("mousemove", onMove, true);
        document.removeEventListener("mouseup", onUp, true);
      };
      // 오버레이 자체에서 mousedown을 잡아 치지직 슬라이더로 이벤트가 새지 않게 한다.
      track.addEventListener("mousedown", (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        const w = getSeekWindow();
        if (!w) return;
        seekBarDragging = true;
        bar.classList.add("is-dragging");
        startSeekBarRender(); // 드래그 중 playhead 갱신 보장(중복 시작은 무시됨)
        seekBarSeekTo(seekBarTimeAt(e.clientX, track, w), w);
        document.addEventListener("mousemove", onMove, true);
        document.addEventListener("mouseup", onUp, true);
      });
      // 호버 툴팁: 라이브 엣지 대비 지연(-N초). 호버 지점이 현재 라이브보다 얼마나
      // 과거인지 보여준다(예 -1:20). 엣지 근처(여유 이내)면 'LIVE'.
      track.addEventListener("mousemove", (e) => {
        const w = getSeekWindow();
        if (!w) return;
        const r = track.getBoundingClientRect();
        const frac = Math.min(
          1,
          Math.max(0, (e.clientX - r.left) / (r.width || 1)),
        );
        const hoverT = w.start + frac * (w.end - w.start);
        const behind = w.end - hoverT; // 라이브 엣지 대비 지연(초)
        tip.textContent =
          behind <= SEEK_EDGE_PAD_S ? "LIVE" : `-${formatSeekBarTime(behind)}`;
        tip.style.left = `${frac * 100}%`;
        tip.style.display = "";
      });
      track.addEventListener("mouseleave", () => {
        tip.style.display = "none";
      });

      // 바 위에 마우스가 있는 동안 컨트롤이 자동 숨김되지 않게 유지한다. 치지직이
      // pzp-pc--controls를 떼려 하면(mousemove 합성으로는 안 먹었다) 아래 클래스
      // 옵저버가 즉시 다시 붙여 컨트롤을 강제로 유지한다. 나가면 해제한다.
      bar.addEventListener("mouseenter", () => {
        seekBarHovered = true;
        if (!player.classList.contains(CONTROLS_CLASS)) {
          player.classList.add(CONTROLS_CLASS);
        }
      });
      bar.addEventListener("mouseleave", () => {
        seekBarHovered = false;
      });

      player.appendChild(bar);

      // 컨트롤 표시(pzp-pc--controls)와 동기화. 바 호버 중엔 치지직이 클래스를 떼도
      // 즉시 다시 붙여 컨트롤을 유지한다(호버 keep-alive).
      const syncVisible = () => {
        if (seekBarHovered && !player.classList.contains(CONTROLS_CLASS)) {
          player.classList.add(CONTROLS_CLASS); // 옵저버 재진입 → 아래 on 계산
          return;
        }
        const on = seekBarDragging || player.classList.contains(CONTROLS_CLASS);
        bar.classList.toggle("is-visible", on);
        if (on) syncSeekBarRaise();
        // 바가 실제로 보일 때만 60fps 렌더 루프를 돌린다. 컨트롤이 숨겨진 대부분의
        // 시청 시간엔 rAF 를 아예 멈춰 메인스레드 부하를 없앤다(지연/버벅임 완화).
        if (on) startSeekBarRender();
        else stopSeekBarRender();
      };
      seekBarClsObs?.disconnect();
      seekBarClsObs = new MutationObserver(syncVisible);
      seekBarClsObs.observe(player, {
        attributes: true,
        attributeFilter: ["class"],
      });
      syncVisible();
    }
  }

  function formatSeekBarTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) sec = 0;
    sec = Math.floor(sec);
    const h = Math.floor(sec / 3600);
    const m = Math.floor(sec / 60) % 60;
    const s = sec % 60;
    const p = (n) => String(n).padStart(2, "0");
    return h ? `${h}:${p(m)}:${p(s)}` : `${m}:${p(s)}`;
  }

  function startSeekBarRender() {
    if (seekBarRaf || document.hidden) return;
    const loop = () => {
      seekBarRaf = 0;
      const bar = document.querySelector(`.${SEEK_BAR_CLASS}`);
      if (
        document.hidden || !liveSeekBarOn || !location.pathname.startsWith("/live/") ||
        !bar || (!bar.classList.contains("is-visible") && !seekBarDragging)
      ) return;
      renderSeekBar();
      seekBarRaf = requestAnimationFrame(loop);
    };
    seekBarRaf = requestAnimationFrame(loop);
  }

  function stopSeekBarRender() {
    if (seekBarRaf) {
      cancelAnimationFrame(seekBarRaf);
      seekBarRaf = 0;
    }
  }

  function renderSeekBar() {
    const bar = document.querySelector(`.${SEEK_BAR_CLASS}`);
    if (!bar) return;
    // 안 보이면(컨트롤 숨김·드래그 아님) 갱신 스킵(부담↓). 표시되면 다시 갱신.
    if (!bar.classList.contains("is-visible") && !seekBarDragging) return;
    const range = bar.querySelector(`.${SEEK_BAR_CLASS}__range`);
    const playhead = bar.querySelector(`.${SEEK_BAR_CLASS}__playhead`);
    const w = getSeekWindow();
    if (!w) {
      if (!bar.classList.contains("is-empty")) bar.classList.add("is-empty");
      if (bar.classList.contains("is-live-edge")) bar.classList.remove("is-live-edge");
      seekBarLiveEdgeVisual = false;
      seekBarLastVisualP = NaN;
      return;
    }
    // classList.remove도 같은 상태에서 MutationRecord를 만든다. 매 프레임
    // 상태가 같으면 DOM 쓰기를 생략한다(위치 값의 멱등 검사보다 먼저 실행되는 부분).
    if (bar.classList.contains("is-empty")) bar.classList.remove("is-empty");
    // 오버레이 폭 전체 = seekable(start~라이브 엣지). playhead는 현재 재생 위치 비율.
    const span = w.end - w.start || 1;
    const behind = Math.max(0, w.end - w.video.currentTime);
    const snapThresholds = getSeekBarLiveSnapThresholds();
    const snapToLiveEdge =
      !seekBarDragging &&
      (seekBarLiveEdgeVisual
        ? behind < snapThresholds.exit
        : behind <= snapThresholds.enter);
    if (seekBarLiveEdgeVisual !== snapToLiveEdge) {
      seekBarLiveEdgeVisual = snapToLiveEdge;
      seekBarLastVisualP = NaN;
      bar.classList.toggle("is-live-edge", snapToLiveEdge);
    }
    const p = snapToLiveEdge
      ? 1
      : Math.min(1, Math.max(0, (w.video.currentTime - w.start) / span));
    // 같은 위치를 매 rAF마다 style에 다시 쓰면 불필요한 style 변이와 옵저버 호출이
    // 생긴다. 라이브 고정 중에는 최초 한 번만, 되감기 중에도 실제 변화가 있을 때만 쓴다.
    if (Math.abs(p - seekBarLastVisualP) < 0.0001) return;
    seekBarLastVisualP = p;
    // __range: 되감기 가능 영역 중 '이미 지나온(현재 이전)' 부분을 채워 강조.
    if (range) range.style.width = `${p * 100}%`;
    if (playhead) playhead.style.left = `${p * 100}%`;
  }

  function removeSeekBar() {
    stopSeekBarRender();
    seekBarHovered = false;
    seekBarDragging = false;
    seekBarLiveEdgeVisual = false;
    seekBarLastVisualP = NaN;
    if (seekBarClsObs) {
      seekBarClsObs.disconnect();
      seekBarClsObs = null;
    }
    document.querySelectorAll(`.${SEEK_BAR_CLASS}`).forEach((b) => b.remove());
    document.documentElement.removeAttribute(SEEK_BAR_ROOT_ATTR);
  }

  // 토글 변경 시 즉시 반영: 켜졌고 라이브면 바 보장, 꺼졌으면 제거.
  function applyLiveSeekBar() {
    if (shouldShowLiveSeekBar()) ensureSeekBar();
    else removeSeekBar();
  }

  function ensureSyncButton() {
    // 라이브에서만 표시한다.
    if (!location.pathname.startsWith("/live/")) {
      removeSyncButton();
      return;
    }
    const player = findPlayer();
    if (!player) return;
    const controls = sideControls(player, "sync");
    const existing = controls?.querySelector(`.${SYNC_BUTTON_CLASS}`);
    if (!controls || existing) {
      // 이미 있는 버튼에도 툴팁 처리를 붙인다(안에서 한 번만 걸린다).
      bindSyncTooltipHover();
      startSyncCheck();
      return;
    }
    const btn = createSyncButton();
    // 스트림 정보 버튼 앞(클립 만들기 앞쪽)에 둔다. 왼쪽 배치면 믹서/필터 뒤.
    const rightAnchor =
      controls.querySelector(`.${STATS_BUTTON_CLASS}`) ||
      controls.querySelector(".custom__clip-button") ||
      controls.firstChild;
    controls.insertBefore(btn, insertAnchorFor(controls, "sync", rightAnchor));
    startSyncCheck();
  }

  function removeSyncButton() {
    stopSyncCheck();
    closeSyncMenu();
    document
      .querySelectorAll(`.${SYNC_BUTTON_CLASS}`)
      .forEach((b) => b.remove());
  }

  // 주기적으로 지연을 측정해 버튼 활성/비활성 + 툴팁 갱신.
  // 사용자가 과거로(뒤로) seek(타임머신 조작)할 때만 그 시각을 기록해 자동 따라잡기를
  // 잠시 멈춘다. 라이브 쪽(앞으로) seek나 우리가 jumpToLiveEdge로 일으킨
  // seek(ourSeekUntil)은 제외한다 — 그땐 다시 끌어당겨도 의도와 어긋나지 않는다.
  function onUserSeeking() {
    if (Date.now() < ourSeekUntil) return; // 우리가 일으킨 seek → 스냅샷 불필요
    // ⚠ seeking 이 올 때는 재생 위치가 이미 새 위치라 여기서 재면 '옮긴 뒤' 지연이 나온다(실측: 타임머신으로
    //   50분 뒤로 가도 전·후 지연이 같았다). 따라잡기 버튼이 1초마다 잰 마지막 값(옮기기 전)을 쓴다.
    preSeekLatency =
      Date.now() - lastLiveLatencyAt < SYNC_PRE_SEEK_FRESH_MS
        ? lastLiveLatencyValue
        : getLiveLatencySeconds();
  }

  function playerOnLive() {
    return findPlayer()?.classList.contains("pzp-pc--onlive") === true;
  }

  function onUserSeeked() {
    const shortRewind = Date.now() < rewindButtonSeekUntil;
    rewindButtonSeekUntil = 0; // 1회성 소비
    if (Date.now() < ourSeekUntil) return; // 우리가 일으킨 seek → 무시
    // ⚠ 사용자가 위치를 옮기려고 조작한 직후의 seek 만 본다. 화질을 바꾸면 플레이어가 스트림을 다시 받으며
    //   seek 가 생기고 그 사이 지연이 늘거나 잴 수 없어(NaN) '되감기'로 잡혀, 자동 따라잡기가 60초 동안
    //   쉬었다(시작 지연을 넘었는데도 작동하지 않음).
    const byUser = shortRewind || Date.now() - lastSeekGestureAt < SYNC_SEEK_GESTURE_WINDOW_MS;
    if (!byUser) {
      preSeekLatency = NaN;
      return;
    }
    const after = getLiveLatencySeconds();
    // 과거로(뒤로) seek = 지연이 의미있게 늘어남. 앞으로/라이브 복귀(지연 감소)는 무시.
    // 측정 불가(NaN)일 땐 보수적으로 차단해 의도치 않은 끌어당김을 막는다.
    // 치지직이 방금까지 라이브 지점이라고 표시하다가 이 조작으로 표시를 뗐다 = 타임머신으로 과거로 갔다.
    const leftLive =
      Date.now() - lastOnLiveSeenAt < SYNC_ONLIVE_RECENT_MS && !playerOnLive();
    const movedBack =
      leftLive ||
      !Number.isFinite(preSeekLatency) ||
      !Number.isFinite(after) ||
      after - preSeekLatency >= SYNC_BACK_SEEK_MIN_S;
    if (movedBack) {
      lastUserSeekAt = Date.now();
      syncUserBehind = true;
      syncResume = null; // 사용자가 다시 과거로 옮겼으면 이어 하지 않는다
      // 되감기 버튼으로 10초 이내만 되감았으면 짧게(10초)만 멈춘다. 그 외(재생바를
      // 크게 끌어 과거를 보는 등)는 기존대로 60초 멈춘다.
      autoCatchUpPauseUntil =
        Date.now() +
        (shortRewind ? SYNC_SHORT_REWIND_PAUSE_MS : SYNC_USER_SEEK_PAUSE_MS);
    }
    preSeekLatency = NaN;
  }

  // video는 채널 이동/재생성될 수 있으므로 매 체크마다 현재 video에 리스너를 보장한다.
  function ensureSeekListener() {
    bindSyncGestures();
    const video = findVideo();
    if (video === syncSeekVideo) return;
    if (syncSeekVideo) {
      syncSeekVideo.removeEventListener("seeking", onUserSeeking);
      syncSeekVideo.removeEventListener("seeked", onUserSeeked);
      syncSeekVideo.removeEventListener("waiting", onSyncWaiting);
    }
    syncSeekVideo = video || null;
    if (syncSeekVideo) {
      syncSeekVideo.addEventListener("seeking", onUserSeeking);
      syncSeekVideo.addEventListener("seeked", onUserSeeked);
      syncSeekVideo.addEventListener("waiting", onSyncWaiting);
    }
  }

  // ── 네트워크가 느릴 때 화질 낮추기 안내 ────────────────────────────────────
  // 치지직 라이브에는 '자동' 화질이 없어, 회선이 지금 화질을 받치지 못하면 버퍼가 바닥나고 지연이
  // 끝없이 쌓인다(실측: 720p 3.2Mbps 를 평균 3.9Mbps 로 받으며 1분에 17번 버퍼링, 재생 속도 0.79배 →
  // 480p 로 낮추니 멈춤). 받는 속도가 모자란 것이라 따라잡기로는 풀리지 않는다.
  // 버퍼가 바닥난 버퍼링이 1분에 3번 이상이면 한 단계 낮추기를 권한다. 화질은 버튼을 누를 때만 바꾼다.
  const NET_LAG_NOTICE_CLASS = "cheese-net-lag-notice";
  const NET_LAG_WINDOW_MS = 60000;
  const NET_LAG_MIN_STALLS = 3;
  // 화질을 바꾸면 스트림을 다시 받으며 버퍼링이 나므로 그동안은 세지 않는다.
  const NET_LAG_QUIET_AFTER_CHANGE_MS = 20000;
  // 이만큼 버퍼가 바닥나지 않으면 안내를 거둔다(회선이 회복됨).
  const NET_LAG_AUTO_HIDE_MS = 90000;
  let netLagStalls = [];
  let netLagLastStallAt = 0;
  let netLagQuietUntil = 0;
  let netLagVideo = null;
  let netLagTimer = 0;
  let netLagDismissedPage = null; // 닫으면 그 방송에서는 다시 띄우지 않는다
  let netLagLastSeekAt = 0;
  // seek 직후의 버퍼링은 그 지점을 새로 받는 것이다(실측: 타임머신에서 라이브로 돌아오며 플레이어가
  // 0.2초마다 seek 하고 버퍼링해 안내가 잘못 떴다). 회선이 느린 경우는 seek 없이 끊긴다.
  const NET_LAG_SEEK_QUIET_MS = 3000;
  function onNetLagSeeking() {
    netLagLastSeekAt = Date.now();
  }

  function netLagWatchWanted() {
    return (
      !featureFlags.networkLagNotice &&
      // 멀티뷰·팝업 칸(iframe)은 좁아 띄우지 않는다. 멀티뷰는 상단 화질 패널이 있다.
      window.top === window &&
      !multiviewSlotId &&
      location.pathname.startsWith("/live/")
    );
  }

  function ensureNetLagWatch() {
    if (!netLagWatchWanted()) {
      stopNetLagWatch();
      return;
    }
    // 메뉴·위치 조작 시각(lastPlayerMenuAt·lastSeekGestureAt)을 따라잡기와 같이 쓴다.
    bindSyncGestures();
    if (!netLagTimer) netLagTimer = window.setInterval(ensureNetLagWatch, 2000);
    const video = findVideo() || null;
    if (video !== netLagVideo) {
      netLagVideo?.removeEventListener("waiting", onNetLagWaiting);
      netLagVideo?.removeEventListener("seeking", onNetLagSeeking);
      netLagVideo = video;
      netLagVideo?.addEventListener("waiting", onNetLagWaiting);
      netLagVideo?.addEventListener("seeking", onNetLagSeeking);
    }
    if (Date.now() - netLagLastStallAt > NET_LAG_AUTO_HIDE_MS) removeNetLagNotice();
  }

  function stopNetLagWatch() {
    if (netLagTimer) window.clearInterval(netLagTimer);
    netLagTimer = 0;
    netLagVideo?.removeEventListener("waiting", onNetLagWaiting);
    netLagVideo?.removeEventListener("seeking", onNetLagSeeking);
    netLagVideo = null;
    netLagStalls = [];
    removeNetLagNotice();
  }

  function onNetLagWaiting(event) {
    const now = Date.now();
    if (now < netLagQuietUntil) return;
    // 화질·설정 메뉴를 누른 직후, 위치를 옮긴 직후의 버퍼링은 회선 탓이 아니다.
    if (now - lastPlayerMenuAt < SYNC_MENU_QUIET_MS) return;
    if (now < ourSeekUntil || now - lastSeekGestureAt < SYNC_SEEK_GESTURE_WINDOW_MS) return;
    if (event.currentTarget?.seeking || now - netLagLastSeekAt < NET_LAG_SEEK_QUIET_MS) return;
    // 버퍼가 남았는데 멈췄다면 받는 속도가 아니라 디코딩 부담이다.
    if (!isSyncBufferStarved(event.currentTarget)) return;
    netLagLastStallAt = now;
    netLagStalls = netLagStalls.filter((at) => now - at < NET_LAG_WINDOW_MS);
    netLagStalls.push(now);
    if (netLagStalls.length >= NET_LAG_MIN_STALLS) showNetLagNotice();
  }

  // 지금 화질과 한 단계 아래 화질. 고를 수 있는 화질을 모르거나 '자동'이면 null.
  function netLagQualityStep() {
    const snapshot = playerQualitySnapshot();
    if (!snapshot?.ready) return null;
    const fixed = snapshot.choices.filter((choice) => choice.value !== "auto");
    const index = fixed.findIndex((choice) => choice.selected);
    if (index < 0) return null;
    return { current: fixed[index], next: fixed[index + 1] || null, locked: snapshot.locked };
  }

  function showNetLagNotice() {
    if (netLagDismissedPage === currentPageKey) return;
    const player = findPlayer();
    const step = netLagQualityStep();
    // 이미 가장 낮은 화질이면 권할 것이 없다.
    if (!player || !step?.next) return;
    let box = player.querySelector(`.${NET_LAG_NOTICE_CLASS}`);
    if (!box) {
      box = document.createElement("div");
      box.className = NET_LAG_NOTICE_CLASS;
      box.setAttribute("role", "status");
      // 플레이어를 누르면 치지직이 일시정지한다 → 안내 안의 누름은 플레이어로 보내지 않는다.
      for (const type of ["pointerdown", "mousedown", "mouseup", "dblclick"]) {
        box.addEventListener(type, (event) => event.stopPropagation());
      }
      box.addEventListener("click", onNetLagNoticeClick);
      player.appendChild(box);
      diagEvent("netlag-notice");
    }
    // ⚠ '최대 화질 자동 고정'에서 '수동 변경 존중'을 끄면 고정 화질만 고를 수 있다.
    const action = step.locked
      ? `<span class="${NET_LAG_NOTICE_CLASS}-hint">'최대 화질 자동 고정'이 화질을 붙잡고 있습니다. 설정에서 '수동 화질 변경 존중'을 켜면 낮출 수 있습니다.</span>`
      : `<button type="button" class="${NET_LAG_NOTICE_CLASS}-lower" data-net-lag="lower">${step.next.label}로 낮추기</button>`;
    box.innerHTML =
      `<span class="${NET_LAG_NOTICE_CLASS}-text">네트워크가 느려 지연이 늘고 있습니다 (지금 ${step.current.label})</span>` +
      action +
      `<button type="button" class="${NET_LAG_NOTICE_CLASS}-close" data-net-lag="close" aria-label="안내 닫기">${closeIcon()}</button>`;
  }

  function removeNetLagNotice() {
    document.querySelectorAll(`.${NET_LAG_NOTICE_CLASS}`).forEach((box) => box.remove());
  }

  function onNetLagNoticeClick(event) {
    event.stopPropagation();
    const button = event.target instanceof Element ? event.target.closest("[data-net-lag]") : null;
    if (!button) return;
    if (button.dataset.netLag === "close") {
      netLagDismissedPage = currentPageKey;
      removeNetLagNotice();
      return;
    }
    const step = netLagQualityStep();
    if (!step?.next) {
      removeNetLagNotice();
      return;
    }
    // 화질 버튼과 같은 경로라 직접 고른 화질로 기록된다('최대 화질 자동 고정'이 다시 올리지 않는다).
    const reason = applyPlayerQualityChoice(step.next.value);
    if (reason) {
      const text = button.parentElement?.querySelector(`.${NET_LAG_NOTICE_CLASS}-text`);
      if (text) text.textContent = "화질을 바꾸지 못했습니다. 톱니바퀴 > 해상도에서 직접 낮춰 주세요.";
      return;
    }
    netLagStalls = [];
    netLagQuietUntil = Date.now() + NET_LAG_QUIET_AFTER_CHANGE_MS;
    removeNetLagNotice();
  }

  // ── 라이브 멈춤 자동 복구(옵션, 기본 OFF) ────────────────────────────────
  // 다른 탭에서 돌아온 뒤 재생 위치가 버퍼 끝을 벗어나 seeking 상태가 지속될 수 있다.
  // 관찰된 상태:
  //   DVR 시작 15984 / 버퍼 끝 16878.00 / 현재 위치 16880.64 / 라이브 엣지 16894.65
  //   readyState=1, seeking=true(22초 동안 안 풀림), hls=IDLE, bufferAhead=-2.64
  // → 재생 위치가 '버퍼 끝보다 앞'이라 그 지점 데이터가 없고, seek 이 완료되지
  //   못한 채 영원히 seeking 으로 남는다. 라이브 엣지(seekEnd)는 계속 흐르므로
  //   스트림 수신 자체는 살아 있다.
  //
  // ⚠ 라이브 엣지로 점프하면 안 된다. 실측 로그에서 그 점프가 한 번 일어났지만
  //   여전히 버퍼보다 앞이라 똑같이 다시 굳었다. 반드시 '버퍼 안쪽'으로 되돌린다
  //   (버퍼 안쪽으로 되감았을 때 복구되는 것과 같은 원리).
  // ⚠ 원인이 우리 코드인지 치지직 플레이어인지는 아직 확정되지 않았다. 그래서
  //   기본 OFF 옵션으로 두고, 켠 사용자에게만 동작한다.
  const STALL_CHECK_MS = 1000;
  const STALL_MIN_MS = 8000; // 이 시간 이상 지속돼야 '멈춤'으로 본다
  const STALL_BUFFER_BACK_S = 1.5; // 버퍼 끝에서 이만큼 안쪽으로 되돌린다
  const STALL_MAX_FIX = 3; // 같은 정체 구간에서 최대 시도 횟수
  let stallTimer = 0;
  let stallSince = 0; // 멈춤으로 보이기 시작한 시각
  let stallLastTime = -1; // 직전 관측한 currentTime
  let stallFixes = 0; // 이 정체에서 시도한 횟수
  let stallLastFixAt = 0;

  function resetStallWatch() {
    stallSince = 0;
    stallLastTime = -1;
    stallFixes = 0;
  }

  // 방송이 끝났을 때 치지직이 플레이어 자리에 띄우는 안내.
  // ⚠ content.js 의 RELIVE_END_TEXTS 와 같은 문구를 쓴다(그쪽은 격리 월드라
  //   여기서 직접 부를 수 없다). 문구가 바뀌면 두 곳을 함께 고쳐야 한다.
  const STALL_END_TEXTS = ["다음 라이브를 기대해주세요"];

  // 지금 방송 종료 화면이 떠 있는가.
  function liveEndScreenVisible() {
    try {
      const els = document.querySelectorAll(
        'main [class*="_player_"] p, #layout-body [class*="_player_"] p,' +
          ' main [class*="_player_"] [class*="_text_"],' +
          ' #layout-body [class*="_player_"] [class*="_text_"]',
      );
      for (const el of els) {
        if (!el.isConnected) continue;
        // 화면에 실제로 보이는 것만 본다(숨은 템플릿을 종료로 오해하지 않게).
        const rect = el.getBoundingClientRect?.();
        if (!rect || rect.width <= 0 || rect.height <= 0) continue;
        const text = String(el.textContent || "");
        if (STALL_END_TEXTS.some((m) => text.includes(m))) return true;
      }
    } catch {}
    return false;
  }

  // 방송이 끝난 것이 확실한가.
  //
  // ⚠ video.ended 하나만 보면 안 된다. 치지직 라이브는 방송이 끝나도 ended 가
  //   서지 않고, readyState 가 낮은 채 currentTime 이 버퍼 끝을 넘어선 상태로
  //   남는다 — 이것은 '멈춤' 과 신호가 똑같다. 그래서 종료 화면까지 함께 본다.
  //   반대로 잠깐의 네트워크 정체를 종료로 오해하면 안 되므로, 종료 화면이
  //   실제로 떠 있을 때만 종료로 본다.
  function liveLooksEnded(video) {
    if (video?.ended === true) return true;
    // ⚠ 소스가 통째로 사라진 상태(NETWORK_EMPTY). 실측한 종료 순서는 이렇다.
    //     waiting → pause → ended → abort/emptied → networkState=EMPTY
    //     종료 화면은 그보다 31초나 뒤에 떴다(끊김 기준 43초).
    //   ended 와 종료 화면 사이에는 8초(STALL_MIN_MS) 를 넘는 구간이 있어,
    //   그 사이에 멈춤으로 보이면 되돌리기가 나갈 수 있다. 소스가 없으면 애초에
    //   되돌릴 곳도 없으므로 종료로 본다.
    //   ⚠ 갓 만든 video 도 EMPTY 지만 그때는 buffered 가 비어 있어 '멈춤' 판정
    //     자체가 서지 않는다(looksStalled 는 buffered 가 있어야 참이 된다).
    if (video && video.networkState === 0) return true;
    return liveEndScreenVisible();
  }

  // 지금 '멈춤'인가. 재생 위치가 버퍼 밖이거나(데이터 없음), seek 이 안 끝나는 상태.
  function looksStalled(video) {
    if (!video || video.paused || video.ended) return false;
    if (video.readyState >= 3) return false; // 충분한 데이터가 있으면 멈춤 아님
    let end = null;
    try {
      if (video.buffered?.length) {
        end = video.buffered.end(video.buffered.length - 1);
      }
    } catch {
      return false;
    }
    if (!Number.isFinite(end)) return false;
    // 버퍼 끝보다 앞(=그 지점 데이터 없음) 이거나, seek 이 끝나지 않는 중.
    return video.currentTime > end || video.seeking === true;
  }

  // 버퍼 안쪽으로 되돌려 seek 을 끊어낸다. 성공하면 true.
  function recoverFromStall(video) {
    // ⚠ stallTick 에서 종료를 확인한 뒤에도 여기까지 오는 사이에 종료 화면이 뜰 수
    //   있다(판정과 실행 사이에 최대 한 틱이 있다). 되돌리기 직전에 한 번 더 본다.
    //   DOM 만 보는 값싼 판정이라 네트워크 요청이 늘지 않는다.
    if (liveLooksEnded(video)) return false;
    let end = null;
    let start = null;
    try {
      if (!video.buffered?.length) return false;
      end = video.buffered.end(video.buffered.length - 1);
      start = video.buffered.start(0);
    } catch {
      return false;
    }
    if (!Number.isFinite(end) || !Number.isFinite(start)) return false;
    const target = Math.max(start, end - STALL_BUFFER_BACK_S);
    if (!Number.isFinite(target) || target <= 0) return false;
    // ⚠ 우리가 일으킨 seek 임을 표시한다. 안 그러면 onUserSeeked 가 '사용자가
    //   되감았다'로 보고 자동 따라잡기를 한참 멈춰 세운다.
    ourSeekUntil = Date.now() + 3000;
    try {
      video.currentTime = target;
    } catch {
      return false;
    }
    stallFixes += 1;
    stallLastFixAt = Date.now();
    diagEvent("stall-fix");
    return true;
  }

  function stallTick() {
    if (!liveStallRecoveryOn) return;
    if (!location.pathname.startsWith("/live/")) {
      resetStallWatch();
      return;
    }
    const video = findVideo();
    if (!video) {
      resetStallWatch();
      return;
    }
    // ⚠ 방송이 끝났으면 되돌릴 곳이 없다. 예약해 둔 시도까지 비우고 손을 뗀다.
    //   다음 방송이 시작되면(종료 화면이 사라지면) 새 상태로 다시 센다.
    if (liveLooksEnded(video)) {
      resetStallWatch();
      return;
    }
    const now = Date.now();
    const ct = video.currentTime;
    // 재생이 진행 중이면(시간이 흐르면) 정상 — 상태를 비운다.
    if (stallLastTime >= 0 && Math.abs(ct - stallLastTime) > 0.05) {
      resetStallWatch();
      stallLastTime = ct;
      return;
    }
    stallLastTime = ct;
    if (!looksStalled(video)) {
      resetStallWatch();
      return;
    }
    if (!stallSince) stallSince = now;
    if (now - stallSince < STALL_MIN_MS) return; // 잠깐의 버퍼링은 그냥 둔다
    if (stallFixes >= STALL_MAX_FIX) return; // 반복 시도 방지
    if (now - stallLastFixAt < STALL_MIN_MS) return; // 시도 간 간격
    if (recoverFromStall(video)) {
      showPresetOsd("재생이 멈춰 있어 되돌렸습니다", 2200);
    }
  }

  // ── 받아 둔 구간 사이 빈틈에서 멈춤 → 다음 구간으로 건너뛴다(늘 켬) ─────────────
  // 실측(2026-12-08, Mac, 지연이 클 때 배속 따라잡기 뒤): 재생 위치가 첫 구간 끝(앞쪽 0초)에 서 있고 21초 앞에
  // 16초짜리 다음 구간이 이미 받아져 있었다. readyState 2·로딩 그림·재생 위치 2분 넘게 그대로. 그동안 요청은
  // 재생 목록(m3u8)뿐이고 영상 조각은 받지 않았다 — 플레이어는 재생 위치가 다음 구간에 닿기를, 재생 위치는
  // 빈틈 데이터를 기다리며 서로 멈춰 있었다. 자동 따라잡기는 readyState<3 이면 시작하지 않아 풀어 주지 못했다.
  // 위의 '멈춤 자동 복구'(옵션)는 마지막 구간 끝을 넘은 경우만 봐서 이 경우를 잡지 못한다.
  // → 재생 중인데 GAP_MIN_MS 동안 위치가 그대로이고, 지금 위치가 어느 구간에도 없으며 GAP_MAX_S 안쪽 앞에
  //   받아 둔 구간이 있으면 그 시작으로 옮긴다(이미 받은 데이터 안이라 새로 받을 것이 없다).
  //   ⚠ 빈틈이 생긴 까닭(우리 배속·건너뛰기인지 치지직 쪽인지)은 아직 모른다. 진단 기록에 gap-skip 으로 남긴다.
  const GAP_MIN_MS = 4000;
  const GAP_MAX_S = 60;
  const GAP_MAX_FIX = 2; // 같은 자리에서 시도 횟수
  let gapLastTime = -1;
  let gapSince = 0;
  let gapFixes = 0;

  // 지금 위치가 받아 둔 구간 밖이고 앞에 구간이 있으면 그 시작(초), 아니면 NaN.
  function bufferGapNextStart(video) {
    try {
      const ranges = video.buffered;
      const t = video.currentTime;
      let next = NaN;
      for (let i = 0; i < ranges.length; i += 1) {
        const start = ranges.start(i);
        const end = ranges.end(i);
        if (start <= t + 0.05 && end > t + 0.3) return NaN; // 구간 안(데이터 있음)
        if (start > t + 0.05 && !(start >= next)) next = start;
      }
      return next;
    } catch {
      return NaN;
    }
  }

  function gapTick() {
    const video = location.pathname.startsWith("/live/") ? findVideo() : null;
    if (!video || video.paused || video.ended || video.seeking || video.readyState >= 3 || liveLooksEnded(video)) {
      gapLastTime = -1;
      gapSince = 0;
      gapFixes = 0;
      return;
    }
    const ct = video.currentTime;
    if (Math.abs(ct - gapLastTime) > 0.05) {
      gapLastTime = ct;
      gapSince = Date.now();
      gapFixes = 0;
      return;
    }
    if (Date.now() - gapSince < GAP_MIN_MS || gapFixes >= GAP_MAX_FIX) return;
    const next = bufferGapNextStart(video);
    if (!Number.isFinite(next) || next - ct > GAP_MAX_S) return;
    ourSeekUntil = Date.now() + 3000; // 우리가 일으킨 seek(사용자 되감기로 보지 않는다)
    try {
      video.currentTime = next + 0.1;
    } catch {
      return;
    }
    gapFixes += 1;
    gapSince = Date.now();
    diagEvent("gap-skip", { v: Number((next - ct).toFixed(1)) });
  }
  window.setInterval(gapTick, 1000);

  function startStallWatch() {
    if (stallTimer || !liveStallRecoveryOn) return;
    stallTimer = window.setInterval(stallTick, STALL_CHECK_MS);
  }
  function stopStallWatch() {
    if (stallTimer) window.clearInterval(stallTimer);
    stallTimer = 0;
    resetStallWatch();
  }
  function applyLiveStallRecovery() {
    if (liveStallRecoveryOn) startStallWatch();
    else stopStallWatch();
  }

  function startSyncCheck() {
    if (syncCheckTimer) return;
    syncCheckTimer = window.setInterval(updateSyncButtonState, SYNC_CHECK_MS);
    updateSyncButtonState();
  }

  function stopSyncCheck() {
    if (syncCheckTimer) {
      window.clearInterval(syncCheckTimer);
      syncCheckTimer = 0;
    }
    if (syncSeekVideo) {
      syncSeekVideo.removeEventListener("seeking", onUserSeeking);
      syncSeekVideo.removeEventListener("seeked", onUserSeeked);
      syncSeekVideo = null;
    }
  }

  // 표시값이 같으면 텍스트 노드를 교체하지 않아 전역 DOM 옵저버를 깨우지 않는다.
  function setSyncTooltip(
    btn,
    lat,
    { catching = false, idle = false, autoStop = false } = {},
  ) {
    const tip = btn?.querySelector(".pzp-button__tooltip");
    if (!tip) return;
    let text;
    if (autoStop) {
      // 자동 따라잡기가 켜져 있고 지금은 지연이 작아 개입하지 않는 상태.
      // 버튼은 '해제' 로 동작하지만, 지금 지연도 함께 알려 준다.
      // ⚠ 지연을 아직 못 쟀으면 '지연 - ' 같은 어색한 문구 대신 기존 문구만 쓴다.
      text = Number.isFinite(lat)
        ? `지연 ${lat.toFixed(1)}초 · 자동 따라잡기 해제`
        : "자동 따라잡기 해제";
    } else if (catching) {
      // 자동으로 따라잡는 중이면 목표까지 함께 알린다.
      text = Number.isFinite(lat)
        ? `지연 ${lat.toFixed(1)}초 · ${syncTargetS()}초까지 따라잡는 중`
        : "따라잡는 중…";
    } else if (idle) {
      // 지연이 목표 이하라 누를 수 없는 상태. 그래도 지금 지연은 알려 준다.
      text = Number.isFinite(lat)
        ? `지연 ${lat.toFixed(1)}초 · 따라잡기 불필요`
        : "실시간 따라잡기";
    } else if (
      Number.isFinite(lat) &&
      (SYNC_MODE === "jump" || (lat >= syncJumpLatencyS() && !syncLongRateFor("manual")))
    ) {
      // 점프 모드는 항상 '이동'이라고 알린다(배속으로 서서히 줄지 않으므로).
      // '지연이 커도 배속으로'를 켜면 버튼은 배속으로 따라잡으므로 이동이라 하지 않는다.
      text = `라이브로 이동 (지연 ${formatLatency(lat)})`;
    } else {
      text = Number.isFinite(lat)
        ? `실시간 따라잡기 (지연 ${lat.toFixed(1)}초)`
        : "실시간 따라잡기";
    }
    // 자동 따라잡기는 우클릭 메뉴에서만 켤 수 있어 찾기 어렵다 — 꺼져 있을 때는 둘째 줄로 알린다.
    if (!autoStop && !catching && !autoSyncActive()) {
      text += "\n우클릭: 자동 따라잡기";
    }
    if (tip.textContent !== text) tip.textContent = text;
  }

  // 지연을 사람이 읽기 쉽게: 60초 미만은 초, 이상은 분:초.
  function formatLatency(s) {
    if (s < 60) return `${s.toFixed(1)}초`;
    const m = Math.floor(s / 60);
    const sec = Math.round(s % 60);
    return `${m}분 ${sec}초`;
  }

  function updateSyncButtonState() {
    const btn = document.querySelector(`.${SYNC_BUTTON_CLASS}`);
    if (!btn) return;
    ensureSeekListener();
    // 자동 모드 표시(우클릭 메뉴로 토글). 자동이면 버튼에 표식을 둔다.
    const autoOn = autoSyncActive();
    btn.classList.toggle("is-auto", autoOn);
    if (syncCatchUp) {
      // 따라잡는 중엔 항상 활성(클릭 시 중단). 툴팁은 따라잡기 타이머가 갱신한다.
      setSyncButtonLocked(btn, false);
      btn.classList.add("is-active");
      setSyncIcon(btn, false);
      btn.classList.remove("is-stop");
      return;
    }
    decaySyncAdapt();
    const lat = getLiveLatencySeconds();
    const overThreshold = Number.isFinite(lat) && lat >= syncCfg.enable;
    // 백오프 리셋 판단용: 임계 이상이면 '불안정' 시각을 갱신. 일정 시간 임계 아래로
    // 안정되면 canAutoCatchUp에서 쿨다운을 기본값으로 되돌린다.
    if (overThreshold) syncLastUnstableAt = Date.now();
    // 시작 기준 아래로 돌아왔거나 치지직이 라이브 지점이라고 표시하면 사용자가 라이브로 돌아온 것이다.
    if (playerOnLive()) {
      lastOnLiveSeenAt = Date.now();
      syncUserBehind = false;
    }
    if (Number.isFinite(lat) && lat < syncEnableS()) syncUserBehind = false;
    // 버퍼가 바닥나 멈춘 '지연이 클 때 배속' 따라잡기를 데이터가 다시 들어오면 이어 한다.
    if (trySyncResume(lat)) return;
    // 발동 임계 이상이면 자동 발동 대상. 점프 임계 이상은 사용자가 직접 과거로 옮겨 보는 중이면
    // 발동하지 않는다(라이브 복귀는 수동 버튼).
    // ⚠ 예전에는 점프 임계 이상을 모두 '과거를 보는 중'으로 봤다. 회선이 느려 버퍼링이 쌓이며
    //   지연이 12초를 넘으면 자동은 영영 발동하지 않고 버튼을 눌러야만 따라잡았다.
    // ⚠ 자동은 이 방송에서 늦춘 기준(syncEnableS)을 쓴다. 수동 버튼은 원래 기준 그대로.
    const autoEligible =
      Number.isFinite(lat) &&
      lat >= syncEnableS() &&
      (lat < syncJumpLatencyS() || !syncUserBehind);

    // 라이브 최초 진입 1회: 쿨다운/사용자 seek 차단을 무시하고 따라잡는다. 지연이
    // 측정되어 판단이 끝나면 플래그를 소진한다(임계 미만이면 발동 없이 소진). 평소
    // 자동 로직과 달리 점프 임계(syncJumpLatencyS) 이상도 발동시킨다 — 진입 직후
    // 큰 지연은 '과거를 보는 중'이 아니라 단순 진입 지연이므로 라이브로 끌어온다.
    if (autoOn && syncFreshLiveEntry) {
      if (Date.now() > freshEntryDeadline) {
        syncFreshLiveEntry = false; // 창 만료 → 강제 시도 종료, 평소 자동 로직으로
      } else if (Number.isFinite(lat) && canFreshEntryCatchUp()) {
        syncFreshLiveEntry = false; // 측정·판단 완료 → 1회 소진
        if (lat >= syncCfg.enable) {
          lastAutoCatchUpAt = Date.now();
          startSyncCatchUp(); // lat이 크면 내부에서 라이브 엣지로 점프
          return;
        }
        // 임계 미만: 따라잡을 것 없음. 아래 평소 로직으로 버튼 상태만 갱신.
      }
      // lat 측정 불가(NaN)이거나 아직 재생 전이면 소진하지 않고 다음 틱에 재시도.
    }

    // 자동 따라잡기: 임계 초과 + 점프 임계 미만 + 쿨다운 경과 + 안전조건이면 발동.
    if (autoOn && autoEligible && canAutoCatchUp()) {
      lastAutoCatchUpAt = Date.now();
      // 지수 백오프: 발동할 때마다 다음 쿨다운을 2배로(상한까지). 네트워크가 계속
      // 못 따라가 자주 발동하면 간격을 벌려 1.5배속 끊김 구간을 줄인다. 안정되면
      // canAutoCatchUp에서 기본값으로 리셋된다.
      syncAutoCooldownMs = Math.min(
        SYNC_AUTO_COOLDOWN_MAX_MS,
        syncAutoCooldownMs * 2,
      );
      startSyncCatchUp({ source: "auto" });
      return;
    }

    // 수동: 활성화(클릭 가능)면 민트색, 비활성화면 흐리게(클릭 불가).
    setSyncButtonLocked(btn, !overThreshold);
    btn.classList.toggle("is-active", overThreshold);

    // 자동 ON인데 지연이 작아 수동 버튼이 비활성일 때: 그대로 두면 자동을 끌 방법이
    // 눈에 띄지 않는다(우클릭 메뉴는 숨겨져 있음). 정지(■) 아이콘 + 활성 상태로 바꿔
    // 좌클릭으로 자동을 바로 해제할 수 있게 한다. 지연이 커서 수동이 활성일 땐 그
    // 본래 동작(따라잡기)을 유지한다.
    const showStop = autoOn && !overThreshold;
    btn.classList.toggle("is-stop", showStop);
    setSyncIcon(btn, showStop);
    if (showStop) {
      setSyncButtonLocked(btn, false);
      // 같은 헬퍼를 쓴다(지연 표기를 두 곳에 따로 만들지 않는다).
      setSyncTooltip(btn, lat, { autoStop: true });
    } else {
      // ⚠ 예전에는 임계 미만이면 null 을 넘겨 지연이 사라졌다. 버튼이 비활성일
      //   때야말로 '지금 얼마나 밀렸는지' 가 궁금하므로 그대로 넘긴다.
      setSyncTooltip(btn, lat, { idle: !overThreshold });
    }
    // ⚠ 여기서 disabled 가 바뀐다. 포인터가 버튼 위에 그대로 있어도 그 순간
    //   :hover 가 끊겨 툴팁이 사라지므로, 좌표로 다시 판정해 열린 상태를
    //   이어 준다(문구는 바로 위에서 이미 새 상태로 바뀌었다).
    updateSyncTooltipFromPointer();
  }

  // 따라잡기 민감도 프리셋 적용(자동·수동 임계/목표 지연 모두). 알 수 없는 값이면 보통.
  // 커스텀 입력값을 안전 범위로 정규화. 목표 1~20초, 시작 2~30초, 시작 > 목표 보장.
  // (목표 상한 10초였다. 치지직 지연 숫자가 실제보다 크게 나오는 날엔 10초 넘게 잡아야 했다.)
  function normalizeSyncCustom(custom) {
    const c = custom && typeof custom === "object" ? custom : {};
    let target = Number(c.target);
    let enable = Number(c.enable);
    if (!Number.isFinite(target)) target = SYNC_PRESETS.normal.target;
    if (!Number.isFinite(enable)) enable = SYNC_PRESETS.normal.enable;
    target = Math.min(SYNC_CUSTOM_TARGET_MAX_S, Math.max(1, target));
    enable = Math.min(30, Math.max(2, enable));
    // 시작 지연은 목표보다 최소 0.5초 커야 의미가 있다.
    if (enable <= target) enable = Math.min(30, target + 0.5);
    return { enable, target };
  }

  function applySyncPreset(key, custom) {
    const isCustom = key === "custom";
    const next = isCustom || SYNC_PRESETS[key] ? key : "normal";
    const nextCfg = isCustom
      ? normalizeSyncCustom(custom)
      : { ...SYNC_PRESETS[next] };
    // 키·값이 모두 그대로면 무시(커스텀은 값이 바뀔 수 있어 cfg까지 비교).
    if (
      next === syncPresetKey &&
      nextCfg.enable === syncCfg.enable &&
      nextCfg.target === syncCfg.target
    )
      return;
    syncPresetKey = next;
    syncCfg = nextCfg;
    // 프리셋이 바뀌면 백오프·이 방송에서 늦춘 기준도 초기화(새 기준으로 다시 판단).
    syncAutoCooldownMs = SYNC_AUTO_COOLDOWN_BASE_MS;
    resetSyncAdapt();
    updateSyncButtonState();
  }

  // 즉시 이동 기준은 정수 초(6~60). 이상한 값은 기본 12초.
  function normalizeSyncJumpLatency(value) {
    const n = Math.round(Number(value));
    if (!Number.isFinite(n)) return SYNC_JUMP_LATENCY_DEFAULT_S;
    return Math.min(SYNC_JUMP_LATENCY_MAX_S, Math.max(SYNC_JUMP_LATENCY_MIN_S, n));
  }

  function normalizeSyncMenuFold(value) {
    const out = {};
    for (const key of ["custom", "long"]) {
      if (typeof value?.[key] === "boolean") out[key] = value[key];
    }
    return out;
  }

  // '지연이 커도 배속으로' 범위 + 즉시 이동 기준. content.js 브리지·우클릭 메뉴에서 호출.
  function applySyncLongRate(mode, jumpLatency) {
    syncLongRate = mode === "manual" || mode === "all" ? mode : "off";
    syncJumpCfgS = normalizeSyncJumpLatency(jumpLatency);
  }

  // 따라잡기 배속 + 쿨다운 튜닝 적용. content.js 브리지에서 호출.
  //  rate: 1.2/1.5/2/3 (그 외 무시). cooldownEnabled: 쿨다운 사용 여부.
  //  cooldownCustom: {base,max}(초) 또는 null(기본 15~120초).
  function applySyncTuning(rate, cooldownEnabled, cooldownCustom, mode, adaptive) {
    // 버퍼링 시 기준 자동 늦추기(기본 켬). 끄면 지금 늦춘 값도 바로 되돌린다.
    const adaptOn = adaptive !== false;
    if (!adaptOn && syncAdaptOn) resetSyncAdapt();
    syncAdaptOn = adaptOn;
    const r = Number(rate);
    if ([1.2, 1.5, 2, 3].includes(r)) SYNC_RATE = r;
    if (mode === "rate" || mode === "jump") SYNC_MODE = mode;
    syncCooldownOn = cooldownEnabled !== false; // 기본 ON
    if (
      cooldownCustom &&
      typeof cooldownCustom === "object" &&
      Number.isFinite(Number(cooldownCustom.base)) &&
      Number.isFinite(Number(cooldownCustom.max))
    ) {
      const base = Math.min(
        120,
        Math.max(5, Math.round(Number(cooldownCustom.base))),
      );
      const max = Math.min(
        600,
        Math.max(base, Math.round(Number(cooldownCustom.max))),
      );
      SYNC_AUTO_COOLDOWN_BASE_MS = base * 1000;
      SYNC_AUTO_COOLDOWN_MAX_MS = max * 1000;
    } else {
      SYNC_AUTO_COOLDOWN_BASE_MS = 15000;
      SYNC_AUTO_COOLDOWN_MAX_MS = 120000;
    }
    // 새 기준으로 현재 쿨다운 재설정(백오프 초기화).
    syncAutoCooldownMs = SYNC_AUTO_COOLDOWN_BASE_MS;
  }

  // 라이브 최초 진입 후 1회 강제 따라잡기를 무장한다(tick의 페이지 전환에서 호출).
  function armFreshLiveEntry() {
    resetSyncAdapt();
    syncSkipMode = false;
    syncResume = null;
    syncResumeTries = 0;
    syncUserBehind = false;
    syncFreshLiveEntry = true;
    freshEntryDeadline = Date.now() + SYNC_FRESH_ENTRY_WINDOW_MS;
  }

  // 최초-진입 강제 시도 발동 가능 조건: 쿨다운/사용자 seek 차단은 무시하되,
  // 영상이 실제 재생 중이어야 한다(아직 버퍼링/일시정지면 다음 틱에 재시도).
  function canFreshEntryCatchUp() {
    const video = findVideo();
    if (!video) return false;
    if (video.paused || video.seeking || video.readyState < 3) return false;
    return true;
  }

  // 자동 따라잡기 발동 가능 조건: 쿨다운 경과 + 영상이 재생 중(일시정지/되감기
  // 중이 아님). 사용자가 의도적으로 멈추거나 되감을 땐 자동으로 끌어당기지 않는다.
  function canAutoCatchUp() {
    // 쿨다운 OFF: 백오프 없이 아주 짧은 최소 간격만 두고 바로 재발동(지연이 밀리면 즉시
    // 따라잡음). 대신 1.5배속 구간이 잦아질 수 있어 기본은 ON.
    if (!syncCooldownOn) {
      return Date.now() - lastAutoCatchUpAt >= SYNC_COOLDOWN_OFF_MS
        ? canAutoCatchUpBase()
        : false;
    }
    // 마지막 발동 이후 일정 시간 임계 아래로 안정됐으면 백오프를 기본값으로 리셋
    // (일시적 네트워크 저하가 끝나면 다시 민첩하게 따라잡도록).
    if (
      syncAutoCooldownMs > SYNC_AUTO_COOLDOWN_BASE_MS &&
      Date.now() - syncLastUnstableAt > SYNC_BACKOFF_RESET_MS
    ) {
      syncAutoCooldownMs = SYNC_AUTO_COOLDOWN_BASE_MS;
    }
    if (Date.now() - lastAutoCatchUpAt < syncAutoCooldownMs) return false;
    return canAutoCatchUpBase();
  }
  // 쿨다운 외 공통 안전조건(되감기/사용자 seek/재생상태 등). 위 canAutoCatchUp 에서 호출.
  function canAutoCatchUpBase() {
    // 사용자가 되감기로 라이브 엣지에서 유의미하게 뒤(과거)를 보는 중이면(hlsSeekLocked)
    // 자동으로 라이브로 끌어당기지 않는다. autoCatchUpPauseUntil(seek 후 일정 시간 정지)만
    // 으론 그 시간이 지나면 다시 발동해 원점으로 튕겼는데(자동 따라잡기 사용 시), 되감은
    // 상태를 유지하는 동안엔 계속 차단해야 한다. 락은 사용자가 앞으로/라이브 복귀할 때 풀린다.
    if (hlsSeekLocked) return false;
    // 사용자가 직접 과거로 seek했다면(타임머신) 일정 시간 자동 따라잡기를 멈춘다.
    // 의도적으로 과거를 보는 중인데 계속 라이브로 끌어당기지 않도록. 중단 길이는
    // seek 크기에 따라 가변(짧은 되감기=10초, 큰 seek=60초; onUserSeeked가 설정).
    if (Date.now() < autoCatchUpPauseUntil) return false;
    const video = findVideo();
    if (!video) return false;
    if (video.paused || video.seeking || video.readyState < 3) return false;
    // 사용자가 배속을 골라 보는 중이면 끌어당기지 않는다. ⚠ 치지직이 타임머신 라이브에 배속 단축키를 넣은 뒤로,
    // 0.5배속으로 보면 지연이 늘어 8초 만에 1.5배속으로 바뀌고 38초 뒤 라이브로 건너뛰었다(실측 2026-12-25).
    // 치지직 자체 따라잡기(1.03배)와 재생을 붙잡아 둔 상태(0)는 사용자가 고른 속도가 아니다.
    const rate = video.playbackRate;
    if (rate > 0 && Math.abs(rate - 1) > SYNC_USER_RATE_EPS) return false;
    return true;
  }

  // 버튼 클릭·Shift+F(수동)만 이 경로를 쓴다. 자동 따라잡기는 startSyncCatchUp({ source: "auto" }) 를 직접 부른다.
  function toggleSyncCatchUp() {
    if (syncCatchUp) {
      stopSyncCatchUp();
    } else {
      startSyncCatchUp({ source: "manual" });
    }
  }

  // 배속 설정: video와 corePlayer 둘 다 시도(LLHLS는 corePlayer.playbackRate를
  // 쓰는 경우가 있다). 적용된 배속을 반환.
  function setPlaybackRate(core, video, rate) {
    try {
      if (video) video.playbackRate = rate;
    } catch {}
    try {
      if (core && "playbackRate" in core) core.playbackRate = rate;
    } catch {}
    return video?.playbackRate ?? rate;
  }

  // ── 다시보기 재생 속도 ────────────────────────────────────────────────────
  // 설정 > 재생 속도를 두 단계 들어가야 하는 번거로움을 없앤다. 유튜브식
  // '꾹 눌러 2배속'은 만들지 않는다 — 치지직은 화면을 눌렀다 떼면 일시정지라
  // 기본 동작과 부딪친다.
  function currentPlaybackRate() {
    const rate = Number(findVideo()?.playbackRate);
    return Number.isFinite(rate) && rate > 0 ? rate : SPEED_DEFAULT;
  }

  // 소수 오차를 없앤다(1.1 + 0.05 = 1.1500000000000001).
  const roundSpeed = (rate) => Math.round(rate * 100) / 100;

  function normalizeVodSpeedRate(value) {
    const rate = Number(value);
    return Number.isFinite(rate) && rate >= SPEED_MIN && rate <= SPEED_MAX ? roundSpeed(rate) : null;
  }

  const formatSpeed = (rate) => `${roundSpeed(Number(rate))}x`;

  // 라이브 따라잡기가 배속을 쓰고 있으면 건드리지 않는다. 서로 덮어쓰면
  // 따라잡기가 끝나며 사용자가 고른 속도까지 1로 되돌린다.
  // (다시보기 전용 버튼이라 실제로 겹칠 일은 거의 없지만 방어해 둔다.)
  function applyPlaybackSpeed(rate) {
    const video = findVideo();
    if (!video) return null;
    if (syncCatchUp && syncCatchUp.video === video) return null;
    const applied = setPlaybackRate(findCorePlayer(), video, rate);
    diagEvent("vod-speed", { source: "control", rate: applied });
    syncSpeedButton();
    if (vodSpeedRemember) {
      vodSpeedRate = normalizeVodSpeedRate(rate);
      window.postMessage({ source: "cheese-vod-speed", type: "save", rate: vodSpeedRate }, BRIDGE_ORIGIN);
    }
    return applied;
  }

  // 치지직 배속 단축키로 바뀐 속도를 기억한다. 맞으면 true(되돌림으로 보고 다시 맞추지 않는다).
  let vodSpeedNativeKeyUntil = 0;
  function adoptNativeSpeedKey(video) {
    if (performance.now() > vodSpeedNativeKeyUntil || !(video.playbackRate > 0)) return false;
    if (vodSpeedRemember && normalizeVodSpeedRate(video.playbackRate) !== vodSpeedRate) {
      vodSpeedRate = normalizeVodSpeedRate(video.playbackRate);
      window.postMessage({ source: "cheese-vod-speed", type: "save", rate: vodSpeedRate }, BRIDGE_ORIGIN);
    }
    return true;
  }

  // ⚠ 가장 가까운 단계에서 출발하지 않는다. 0.05 단위로 맞춘 1.15 에서는 가까운 1.25 를 건너뛰어 1.5 로 갔다.
  //   지금 속도보다 큰(작은) 첫 단계로 간다.
  function nextPresetSpeed(rate, direction) {
    if (direction > 0) return SPEED_STEPS.find((step) => step > rate + 0.001) ?? SPEED_MAX;
    return [...SPEED_STEPS].reverse().find((step) => step < rate - 0.001) ?? SPEED_MIN;
  }

  // 0.05 칸에 맞춰 한 칸 움직인다(칸 사이 값은 가까운 칸이 아니라 움직이는 쪽 칸으로 간다).
  function nextFineSpeed(rate, direction) {
    const slot = rate / SPEED_FINE_STEP;
    const next = direction > 0 ? Math.floor(slot + 1e-6) + 1 : Math.ceil(slot - 1e-6) - 1;
    return roundSpeed(Math.min(SPEED_MAX, Math.max(SPEED_MIN, next * SPEED_FINE_STEP)));
  }

  // ⚠ 별도 말풍선(showPresetOsd)은 띄우지 않는다. 버튼 라벨에 현재 배속이 그대로
  //   보이고 호버 패널에도 값이 들어가 있어 중복이다. 게다가 말풍선은 떠 있는 동안
  //   keepControlsAlive 로 컨트롤 바를 붙잡는데, 우클릭처럼 포인터가 움직이지 않는
  //   조작에서는 그 사이 네이티브 툴팁이 그대로 고정돼 보였다.
  function stepPlaybackSpeed(direction) {
    applyPlaybackSpeed(nextPresetSpeed(currentPlaybackRate(), direction));
  }

  function stepPlaybackSpeedFine(direction) {
    applyPlaybackSpeed(nextFineSpeed(currentPlaybackRate(), direction));
  }

  function resetPlaybackSpeed() {
    applyPlaybackSpeed(SPEED_DEFAULT);
  }

  // 단축키로 바꾼 속도를 치지직 배속 표시와 같은 자리·모양으로 1.5초 보인다(실측: 위 40px 가운데, 96×40).
  // 바로 앞에 뜬 치지직 표시가 남아 있으면 옛 속도와 겹치므로 그동안 감춘다. 다른 키(음량 등)를 누르면 바로 치운다.
  const SPEED_OSD_CLASS = "cheese-speed-osd";
  let speedOsdTimer = 0;
  function showSpeedOsd() {
    const player = findPlayer();
    if (!player) return;
    let osd = player.querySelector(`:scope > .${SPEED_OSD_CLASS}`);
    if (!osd) {
      osd = document.createElement("div");
      osd.className = SPEED_OSD_CLASS;
      osd.setAttribute("aria-hidden", "true");
      player.appendChild(osd);
      void osd.offsetWidth; // 처음에도 나타나는 움직임이 보이게
    }
    osd.textContent = formatSpeed(currentPlaybackRate());
    osd.classList.add("is-on");
    clearTimeout(speedOsdTimer);
    speedOsdTimer = setTimeout(hideSpeedOsd, 1500);
  }
  function hideSpeedOsd() {
    clearTimeout(speedOsdTimer);
    speedOsdTimer = 0;
    document.querySelectorAll(`.${SPEED_OSD_CLASS}.is-on`).forEach((el) => el.classList.remove("is-on"));
  }

  // 버튼 클릭: 다음 단계로 순환(2배속 다음은 0.25 로 돌아온다).
  function cyclePlaybackSpeed() {
    const rate = currentPlaybackRate();
    applyPlaybackSpeed(SPEED_STEPS.find((step) => step > rate + 0.001) ?? SPEED_STEPS[0]);
  }

  function onSpeedWheel(e) {
    e.preventDefault();
    e.stopPropagation();
    const direction = e.deltaY < 0 ? 1 : -1;
    if (vodSpeedWheelStep === "fine") stepPlaybackSpeedFine(direction);
    else stepPlaybackSpeed(direction);
  }

  // 호버 패널: 0.05 단위 − / + . 치지직 단계는 버튼 클릭·휠로 그대로 쓴다.
  function createSpeedPanel() {
    const panel = document.createElement("div");
    panel.className = "cheese-speed-panel";
    panel.innerHTML =
      `<div class="cheese-speed-panel-box">` +
      `<div class="cheese-speed-panel-row">` +
      `<button type="button" data-speed-fine="-1" aria-label="0.05배 느리게">\u2212</button>` +
      `<span class="cheese-speed-panel-value"></span>` +
      `<button type="button" data-speed-fine="1" aria-label="0.05배 빠르게">+</button>` +
      `</div>` +
      `<div class="cheese-speed-panel-hint">클릭 전환 · 휠 조절 · 우클릭 1x</div>` +
      // 단축키(아래 keydown 처리와 같은 키). 패널을 열었을 때 바로 보이게 둔다.
      `<div class="cheese-speed-panel-keys" aria-label="재생 속도 단축키">` +
      `<kbd>Shift</kbd><span>+</span><kbd>&gt;</kbd><em>빠르게</em>` +
      `<kbd>Shift</kbd><span>+</span><kbd>&lt;</kbd><em>느리게</em>` +
      `<kbd>Shift</kbd><span>+</span><kbd>?</kbd><em>1x</em>` +
      `</div>` +
      `</div>`;
    panel.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const button = e.target.closest?.("[data-speed-fine]");
      if (!button) return;
      stepPlaybackSpeedFine(Number(button.dataset.speedFine));
      button.blur(); // 초점이 남으면 마우스를 치워도 패널이 닫히지 않는다.
    });
    panel.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      e.stopPropagation();
      resetPlaybackSpeed();
      // 우클릭도 초점을 남긴다. 남으면 마우스를 치워도 패널이 닫히지 않는다.
      if (panel.contains(document.activeElement)) document.activeElement.blur();
    });
    panel.addEventListener("wheel", onSpeedWheel, { passive: false });
    return panel;
  }

  // 패널이 플레이어 밖으로 나가지 않게 민다. 전체 화면에서는 버튼 묶음이 커져 있어 배율을 되돌려 계산한다.
  function positionSpeedPanel(wrap) {
    const panel = wrap.querySelector(".cheese-speed-panel");
    const box = panel?.firstElementChild;
    const player = findPlayer();
    if (!box || !player) return;
    panel.style.setProperty("--cheese-speed-panel-shift", "0px");
    const r = box.getBoundingClientRect();
    const p = player.getBoundingClientRect();
    const scale = box.offsetWidth ? r.width / box.offsetWidth : 1;
    const margin = 8;
    let shift = 0;
    if (r.left < p.left + margin) shift = p.left + margin - r.left;
    else if (r.right > p.right - margin) shift = p.right - margin - r.right;
    panel.style.setProperty("--cheese-speed-panel-shift", `${Math.round(shift / (scale || 1))}px`);
  }

  // 광고가 화면에 있는가(content.js isAdPlaying 과 같은 기준). 광고에는 기억한 속도를 적용하지 않는다.
  const SPEED_AD_MARKER_SEL =
    "[class*='pzp-ad'], .pzp-ad-click-through-button, [data-role='adVideoContainerEl'], .vod_player_wrap, [data-role='skipBtn'], .ad_info_area, [aria-label*='광고']";
  function isSpeedAdVisible() {
    for (const el of document.querySelectorAll(SPEED_AD_MARKER_SEL)) {
      if (el.closest("aside#aside-chatting, aside#vod-aside")) continue;
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      if (rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden") return true;
    }
    return false;
  }

  // ⚠ 플레이어 안에 영상이 여러 개 있다(실측: 페이지를 옮기면 대기 중인 빈 영상이 함께 생긴다). 첫 번째만 보면 빈 영상에
  //   걸려 적용되지 않는다. 화면에 보이고 불러온 영상 중 가장 큰 것을 고른다.
  function speedTargetVideo(player) {
    return [...player.querySelectorAll("video")]
      .filter((video) => {
        if (video.ended || video.readyState < 1) return false;
        const rect = video.getBoundingClientRect();
        const style = getComputedStyle(video);
        return rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden";
      })
      .sort((a, b) => {
        const ar = a.getBoundingClientRect();
        const br = b.getBoundingClientRect();
        return br.width * br.height - ar.width * ar.height;
      })[0] || null;
  }

  // 기억한 속도를 새 영상에 한 번 적용한다. 그 뒤 사용자가 바꾼 속도를 덮어쓰지 않는다.
  // 치지직이 재생 시작 직후 속도를 1로 되돌리므로(실측) 잠시 동안은 되돌림을 다시 맞춘다.
  function applyRememberedSpeed(player) {
    if (!vodSpeedRemember || vodSpeedRate == null || !player || isSpeedAdVisible()) return;
    const video = speedTargetVideo(player);
    // 속도 0 은 치지직이 재생을 붙잡아 둔 상태다(실측). 끝나면 다시 온다.
    if (!video || video.playbackRate === 0) return;
    if (vodSpeedAppliedVideo === video && vodSpeedAppliedPath === location.pathname) return;
    vodSpeedAppliedVideo = video;
    vodSpeedAppliedPath = location.pathname;
    if (Math.abs(video.playbackRate - vodSpeedRate) >= 0.001) {
      setPlaybackRate(findCorePlayer(), video, vodSpeedRate);
      diagEvent("vod-speed", { source: "remember", rate: vodSpeedRate });
    }
    const until = performance.now() + SPEED_REAPPLY_WINDOW_MS;
    const reapply = () => {
      if (performance.now() > until || vodSpeedAppliedVideo !== video) {
        video.removeEventListener("ratechange", reapply);
        return;
      }
      if (!vodSpeedRemember || vodSpeedRate == null || video.playbackRate === 0 || isSpeedAdVisible()) return;
      if (adoptNativeSpeedKey(video)) return;
      if (Math.abs(video.playbackRate - vodSpeedRate) >= 0.001) setPlaybackRate(findCorePlayer(), video, vodSpeedRate);
    };
    video.addEventListener("ratechange", reapply);
    syncSpeedButton();
  }

  // 영상을 불러오는 동안에는 DOM 이 바뀌지 않아 틱이 오지 않는다. 영상 쪽 이벤트로도 시도한다.
  const speedWatchedVideos = new WeakSet();
  function watchSpeedVideos(player) {
    for (const video of player.querySelectorAll("video")) {
      if (speedWatchedVideos.has(video)) continue;
      speedWatchedVideos.add(video);
      for (const type of ["loadedmetadata", "playing", "ratechange"]) {
        video.addEventListener(type, () => {
          if (isVodSeekPage() && !featureFlags.speedButton) {
            if (type === "ratechange" && !isSpeedAdVisible()) adoptNativeSpeedKey(video);
            applyRememberedSpeed(findPlayer());
          }
          if (type === "ratechange") syncSpeedButton();
        });
      }
    }
  }

  function createSpeedButton() {
    const btn = document.createElement("button");
    btn.className = `${SPEED_BUTTON_CLASS} pzp-pc__setting-button pzp-button pzp-pc-ui-button`;
    btn.type = "button";
    // ⚠ 라벨을 .pzp-ui-icon 으로 감싼다. 치지직 툴팁은 이 래퍼를 기준으로 위치가
    //   잡혀서, 맨 span 만 두면 툴팁이 버튼이 아닌 엉뚱한 곳에 뜬다.
    btn.innerHTML =
      `<span class="pzp-button__tooltip pzp-button__tooltip--top"></span>` +
      `<span class="pzp-ui-icon"><span class="cheese-speed-label" aria-hidden="true"></span></span>`;
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      cyclePlaybackSpeed();
      // 믹서 버튼과 같은 처리 — 포커스가 남으면 마우스를 떼도 강조가 유지된다.
      btn.blur();
    });
    // 우클릭 = 1배속으로 즉시 복귀. 네이티브 컨텍스트 메뉴는 막는다.
    // ⚠ 우클릭은 버튼에 포커스를 남긴다. 치지직은 :focus 를 호버와 같게 칠하고
    //   툴팁도 그대로 띄우므로, 마우스를 떼도 강조·툴팁이 고정돼 보인다.
    //   좌클릭은 뒤이어 다른 곳을 누르며 자연히 풀리지만 우클릭은 그럴 일이
    //   없어서, 동작을 마친 뒤 포커스를 직접 놓아 준다.
    btn.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      e.stopPropagation();
      resetPlaybackSpeed();
      btn.blur();
    });
    // 버튼 위 휠로도 조절(믹서 버튼과 같은 조작감). 단위는 설정을 따른다.
    btn.addEventListener("wheel", onSpeedWheel, { passive: false });
    return btn;
  }

  // 현재 속도를 버튼 라벨·툴팁에 반영. 1배속이면 눈에 띄지 않게 둔다.
  function syncSpeedButton() {
    const btn = document.querySelector(`.${SPEED_BUTTON_CLASS}`);
    if (!btn) return;
    const rate = currentPlaybackRate();
    const text = formatSpeed(rate);
    const label = btn.querySelector(".cheese-speed-label");
    if (label) label.textContent = text;
    const isDefault = Math.abs(rate - SPEED_DEFAULT) < 0.01;
    btn.classList.toggle("is-active", !isDefault);
    const tip = `재생 속도 ${text} · 클릭 전환 · 휠 조절 · 우클릭 1x`;
    btn.setAttribute("aria-label", tip);
    const tooltip = btn.querySelector(".pzp-button__tooltip");
    if (tooltip) tooltip.textContent = tip;
    btn.closest(`.${SPEED_CONTROL_CLASS}`)?.classList.toggle("has-panel", vodSpeedPanel);
    const value = document.querySelector(".cheese-speed-panel-value");
    if (value) value.textContent = text;
    document.querySelectorAll("[data-speed-fine]").forEach((button) => {
      button.disabled = Number(button.dataset.speedFine) > 0 ? rate >= SPEED_MAX - 0.001 : rate <= SPEED_MIN + 0.001;
    });
  }

  function ensureSpeedButton() {
    // 다시보기 전용 — 라이브는 배속 개념이 없고 따라잡기와 충돌한다.
    if (!isVodSeekPage() || featureFlags.speedButton) {
      removeSpeedButton();
      return;
    }
    const player = findPlayer();
    if (!player) return;
    const controls = sideControls(player, "speed");
    if (!controls) return;
    // ⚠ 존재 확인은 '이 그룹 안'이 아니라 플레이어 전체에서 한다. 예전에는 대상
    //   그룹만 봐서, 배치를 왼쪽으로 옮기면 오른쪽 원본은 그대로 둔 채 왼쪽에
    //   새 버튼을 하나 더 만들었다(옮긴 자리에 빈 아이콘이 생김).
    //   ⚠ 찾는 대상도 버튼이 아니라 '래퍼'여야 한다 — arrangePlayerButtons 가
    //   옮기는 단위가 래퍼라, 버튼만 보면 래퍼가 어디 있는지 알 수 없다.
    let wrap = player.querySelector(`.${SPEED_CONTROL_CLASS}`);
    if (!wrap) {
      // 말풍선은 없앴지만, 래퍼는 배치 이동 단위이자 세로 정렬 기준으로 남긴다.
      wrap = document.createElement("div");
      wrap.className = SPEED_CONTROL_CLASS;
      wrap.appendChild(createSpeedButton());
      wrap.appendChild(createSpeedPanel());
      // 버튼 위에 있는 동안 컨트롤 바가 숨지 않게 한다. 숨으면 패널과 버튼이 함께 사라져 조절이 끊긴다.
      wrap.addEventListener("mouseenter", () => {
        speedControlHovered = true;
        keepControlsAlive(true);
        positionSpeedPanel(wrap);
      });
      wrap.addEventListener("mouseleave", () => {
        speedControlHovered = false;
        keepControlsAlive(false);
      });
    }
    if (wrap.parentElement !== controls) {
      const anchor =
        controls.querySelector(`.${SCREENSHOT_BUTTON_CLASS}`) ||
        controls.querySelector(".custom__clip-button") ||
        controls.firstChild;
      controls.insertBefore(wrap, insertAnchorFor(controls, "speed", anchor));
    }
    watchSpeedVideos(player);
    applyRememberedSpeed(player);
    syncSpeedButton();
  }

  function removeSpeedButton() {
    if (speedControlHovered) {
      speedControlHovered = false;
      keepControlsAlive(false);
    }
    document
      .querySelectorAll(`.${SPEED_CONTROL_CLASS}`)
      .forEach((b) => b.remove());
    // 래퍼 없이 남은 예전 버튼도 정리한다.
    document
      .querySelectorAll(`.${SPEED_BUTTON_CLASS}`)
      .forEach((b) => b.remove());
  }

  // ── 구간 반복(다시보기) ─────────────────────────────────────────────────────
  // 시작점(A)과 끝점(B)을 정하면 재생 위치가 B 를 지날 때 A 로 되돌린다. 영상 요소의 재생 위치만 바꾼다(치지직
  // 플레이어 설정은 건드리지 않는다).
  //  - 버튼: 누르면 패널(A·B 지금 위치/직접 입력, 반복 켜기·풀기, 단축키). 패널은 재생 속도 패널과 같은 모양.
  //  - 단축키: [ = A, ] = B(둘 다 있으면 반복 시작), \ = 풀기.
  //  - timeupdate 는 0.25초쯤 간격이라 그대로 쓰면 B 를 지나쳐 돌아간다. 반복 중에만 0.05초마다 확인한다.
  //  - 사용자가 B 너머로 옮기면(재생바·방향키) 붙잡지 않는다 — A~B 안에서 B 를 지나칠 때만 되돌린다.
  //  - 너무 짧은 구간은 되돌릴 때마다 영상 조각을 다시 받아 끊겨 보여 1초보다 짧으면 반복하지 않는다.
  //  - 페이지(영상)를 옮기면 푼다. 재생바에 A~B 구간을 칠한다.
  const AB_LOOP_MIN_S = 1;
  const AB_LOOP_TICK_MS = 50;
  const abLoop = { a: null, b: null, on: false, path: "", timer: 0, last: null, hovered: false };

  function abLoopVideo() {
    const player = findPlayer();
    return (player && speedTargetVideo(player)) || player?.querySelector("video") || null;
  }

  function formatAbTime(seconds) {
    if (!Number.isFinite(seconds)) return "--:--";
    const total = Math.max(0, Math.floor(seconds));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const sec = total % 60;
    const two = (v) => String(v).padStart(2, "0");
    return h ? `${h}:${two(m)}:${two(sec)}` : `${two(m)}:${two(sec)}`;
  }

  // "1:02:03" · "62:03" · "3723" → 초. 못 읽으면 null.
  function parseAbTime(text) {
    const value = String(text || "").trim();
    if (!value) return null;
    if (/^\d+(\.\d+)?$/.test(value)) return Number(value);
    const parts = value.split(":").map((part) => part.trim());
    if (parts.length < 2 || parts.length > 3 || parts.some((part) => !/^\d+(\.\d+)?$/.test(part))) return null;
    return parts.map(Number).reduce((sum, part) => sum * 60 + part, 0);
  }

  function abLoopValid() {
    return abLoop.a != null && abLoop.b != null && abLoop.b - abLoop.a >= AB_LOOP_MIN_S;
  }

  function stopAbLoopTimer() {
    if (abLoop.timer) clearInterval(abLoop.timer);
    abLoop.timer = 0;
  }

  function abLoopTick() {
    if (!abLoop.on || !abLoopValid()) return stopAbLoopTimer();
    if (location.pathname !== abLoop.path) return clearAbLoop();
    const video = abLoopVideo();
    if (!video || video.paused && video.readyState < 2) return;
    const cur = Number(video.currentTime);
    if (!Number.isFinite(cur)) return;
    const last = abLoop.last;
    abLoop.last = cur;
    // A~B 안에서 재생하다 B 에 닿았을 때만 되돌린다(B 너머로 직접 옮긴 것은 그대로 둔다).
    const wasInside = last != null && last >= abLoop.a - 0.5 && last < abLoop.b;
    if (cur >= abLoop.b - 0.03 && (wasInside || cur - abLoop.b < 0.3)) {
      // 저장한 구간을 차례로·무작위로 재생 중이면 다음 구간으로 넘어갈 수 있다.
      if (abSegReachedEnd(video)) return;
      try {
        video.currentTime = abLoop.a;
        abLoop.last = abLoop.a;
        diagEvent("ab-loop", { a: abLoop.a, b: abLoop.b });
      } catch {}
    }
  }

  function syncAbLoopTimer() {
    if (abLoop.on && abLoopValid()) {
      if (!abLoop.timer) abLoop.timer = setInterval(abLoopTick, AB_LOOP_TICK_MS);
    } else {
      stopAbLoopTimer();
    }
  }

  function setAbLoopOn(on) {
    abLoop.on = on === true && abLoopValid();
    abLoop.last = null;
    syncAbLoopTimer();
    // 켜는 순간 A~B 밖에 있으면 A 로 간다(바로 반복이 보이게).
    if (abLoop.on) {
      const video = abLoopVideo();
      const cur = Number(video?.currentTime);
      if (video && Number.isFinite(cur) && (cur < abLoop.a - 0.5 || cur >= abLoop.b)) {
        try {
          video.currentTime = abLoop.a;
        } catch {}
      }
    }
    syncAbLoopUi();
  }

  // which: "a" | "b". time 을 안 주면 지금 재생 위치.
  function setAbPoint(which, time) {
    const video = abLoopVideo();
    let t = Number.isFinite(time) ? time : Number(video?.currentTime);
    if (!Number.isFinite(t)) return;
    const duration = Number(video?.duration);
    t = Math.max(0, Number.isFinite(duration) && duration > 0 ? Math.min(t, duration) : t);
    abLoop.path = location.pathname;
    abLoop[which] = Math.round(t * 10) / 10;
    abSegs.queue = null; // 손으로 고친 구간은 차례 재생에서 빠진다(한 구간 반복)
    // 순서가 뒤바뀌면 바꿔 끼운다(B 를 먼저 정해도 된다).
    if (abLoop.a != null && abLoop.b != null && abLoop.a > abLoop.b) [abLoop.a, abLoop.b] = [abLoop.b, abLoop.a];
    // B 를 정했고 구간이 맞으면 바로 반복한다. 구간이 짧아지면 멈춘다.
    if (which === "b" && abLoopValid()) setAbLoopOn(true);
    else {
      if (!abLoopValid()) abLoop.on = false;
      syncAbLoopTimer();
      syncAbLoopUi();
    }
  }

  function clearAbLoop() {
    abLoop.a = null;
    abLoop.b = null;
    abLoop.on = false;
    abLoop.last = null;
    abSegs.activeId = "";
    abSegs.queue = null;
    stopAbLoopTimer();
    syncAbLoopUi();
  }

  // 재생바에 A~B 구간(A 만 있으면 A 위치 선)을 칠한다.
  function syncAbLoopRange() {
    const player = findPlayer();
    const wrap = player?.querySelector(".pzp-pc__progress-slider .pzp-ui-slider__wrap");
    let range = player?.querySelector(".cheese-ab-loop-range");
    const video = abLoopVideo();
    const duration = Number(video?.duration);
    syncAbSegmentMarks(wrap, duration);
    if (!wrap || !(duration > 0) || abLoop.a == null || featureFlags.abLoopButton || !isVodSeekPage()) {
      range?.remove();
      return;
    }
    if (!range) {
      range = document.createElement("div");
      range.className = "cheese-ab-loop-range";
      range.setAttribute("aria-hidden", "true");
    }
    if (range.parentElement !== wrap) wrap.appendChild(range);
    const start = Math.min(100, (abLoop.a / duration) * 100);
    const end = abLoop.b != null ? Math.min(100, (abLoop.b / duration) * 100) : start;
    range.style.left = `${start}%`;
    range.style.width = `${Math.max(0, end - start)}%`;
    range.classList.toggle("is-point", abLoop.b == null);
    range.classList.toggle("is-on", abLoop.on);
  }

  function syncAbLoopUi() {
    const btn = document.querySelector(`.${AB_LOOP_BUTTON_CLASS}`);
    if (btn) {
      // 모양: 아무것도 안 정함 'A↔B' · A 만 정함 'A↔'(노랑) · 반복 중 반복 아이콘(초록). 반복 중인지 한눈에 보이게
      // 글자 대신 아이콘으로 바꾼다.
      const label = btn.querySelector(".cheese-ab-loop-label");
      const state = abLoop.on ? "on" : abLoop.a != null && abLoop.b == null ? "a" : "idle";
      if (label && label.dataset.state !== state) {
        label.dataset.state = state;
        if (state === "on") {
          label.innerHTML =
            '<svg class="cheese-ab-loop-icon" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" ' +
            'stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
            '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/>' +
            '<path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>';
        } else {
          label.textContent = state === "a" ? "A↔" : "A↔B";
        }
      }
      btn.classList.toggle("is-active", abLoop.on);
      btn.classList.toggle("is-pending", !abLoop.on && abLoop.a != null);
      const tip = abLoop.on
        ? `구간 반복 중 ${formatAbTime(abLoop.a)}~${formatAbTime(abLoop.b)} · [ A · ] B · \\ 풀기`
        : "구간 반복 · [ A · ] B · \\ 풀기";
      btn.setAttribute("aria-label", tip);
      btn.setAttribute("aria-pressed", String(abLoop.on));
      const tooltip = btn.querySelector(".pzp-button__tooltip");
      if (tooltip && tooltip.textContent !== tip) tooltip.textContent = tip;
    }
    document.querySelectorAll(".cheese-ab-loop-panel").forEach((panel) => {
      for (const which of ["a", "b"]) {
        const input = panel.querySelector(`[data-ab-input="${which}"]`);
        // 입력 중인 칸은 덮어쓰지 않는다.
        if (input && document.activeElement !== input) input.value = abLoop[which] == null ? "" : formatAbTime(abLoop[which]);
      }
      const toggle = panel.querySelector("[data-ab-toggle]");
      if (toggle) {
        toggle.textContent = abLoop.on ? "반복 끄기" : "반복 켜기";
        toggle.disabled = !abLoopValid();
        toggle.setAttribute("aria-pressed", String(abLoop.on));
      }
      const clear = panel.querySelector("[data-ab-clear]");
      if (clear) clear.disabled = abLoop.a == null && abLoop.b == null;
      const note = panel.querySelector(".cheese-ab-loop-note");
      if (note) {
        note.textContent = abLoop.a != null && abLoop.b != null && !abLoopValid()
          ? `구간이 너무 짧습니다(${AB_LOOP_MIN_S}초 이상)`
          : abLoop.on
            ? `${formatAbTime(abLoop.a)} ~ ${formatAbTime(abLoop.b)} 반복 중${abSegQueueText()}`
            : "";
        note.hidden = !note.textContent;
      }
      renderAbSegmentPanel(panel);
    });
    syncAbLoopRange();
  }

  // ── 구간 반복: 저장한 구간 ──────────────────────────────────────────────────
  // 다시보기마다 '이름 + A~B'를 저장해 두고 골라 반복한다. 저장은 content.js(abLoopStore.js)가 한다 — 여기는
  // 지금 보는 영상의 구간만 받아 보이고, 고친 것을 보낸다.
  //  - 재생 방식: 한 구간 반복 / 차례로 / 무작위. 차례·무작위는 구간마다 N번 돈 뒤 다음 구간으로 가고,
  //    목록 끝에서 처음부터(무작위는 다시 섞음) 또는 멈춤.
  //  - 손으로 A·B 를 바꾸면 차례 재생에서 빠지고(그 구간만 반복), 고른 구간이 남아 있으면 '구간 고치기'가 뜬다.
  //  - 재생바에 저장한 구간을 옅게 칠한다(지금 반복 중인 구간은 위 A~B 칠하기가 진하게 덮는다).
  const AB_SEG_OUT = "cheese-ab-segments";
  const AB_SEG_IN = "cheese-ab-segments-content";
  const AB_SEG_REPEATS = [1, 2, 3, 5];
  const abSegs = {
    videoNo: "",
    video: null,
    loaded: false,
    prefs: { mode: "one", repeat: 1, end: "restart" },
    activeId: "",
    queue: null, // { ids, index, count }
    naming: false,
    renamingId: "",
    importing: false,
    notice: null, // { text, undo? }
    noticeTimer: 0,
    pendingPlay: "",
    pendingUntil: 0,
    pendingTimer: 0,
    reqSeq: 0,
    waits: new Map(),
    metaAsked: "",
  };
  const abSegMetaCache = new Map();

  const abSegList = () => abSegs.video?.segments || [];
  const abSegById = (id) => abSegList().find((seg) => seg.id === id) || null;
  const abSegSameRange = (seg) => seg && abLoop.a != null && abLoop.b != null &&
    Math.abs(seg.a - abLoop.a) < 0.05 && Math.abs(seg.b - abLoop.b) < 0.05;
  const abSegDefaultName = (a, b) => `${formatAbTime(a)}–${formatAbTime(b)}`;

  function abSegVideoNo() {
    return location.pathname.match(/^\/video\/(\d{1,12})(?:\/|$)/)?.[1] || "";
  }

  function abSegPost(type, payload = {}) {
    window.postMessage({ source: AB_SEG_OUT, type, videoNo: abSegs.videoNo, ...payload }, BRIDGE_ORIGIN);
  }

  // 답이 필요한 요청. 8초 안에 답이 없으면 { ok: false }.
  function abSegRequest(type, payload = {}) {
    const reqId = `ab${Date.now().toString(36)}${(abSegs.reqSeq += 1)}`;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        abSegs.waits.delete(reqId);
        resolve({ ok: false, error: "timeout" });
      }, 8000);
      abSegs.waits.set(reqId, (result) => {
        clearTimeout(timer);
        resolve(result);
      });
      abSegPost(type, { ...payload, reqId });
    });
  }

  // 영상이 바뀌면 그 영상의 구간을 받는다.
  function abSegSync() {
    const videoNo = isVodSeekPage() && !featureFlags.abLoopButton ? abSegVideoNo() : "";
    if (videoNo === abSegs.videoNo) return;
    abSegs.videoNo = videoNo;
    abSegs.video = null;
    abSegs.loaded = false;
    abSegs.activeId = "";
    abSegs.queue = null;
    abSegs.naming = false;
    abSegs.renamingId = "";
    abSegs.importing = false;
    abSegs.pendingPlay = "";
    abSegSetNotice(null);
    if (videoNo) abSegPost("load");
  }

  async function fetchAbVideoMeta(videoNo) {
    if (abSegMetaCache.has(videoNo)) return abSegMetaCache.get(videoNo);
    try {
      const res = await fetch(`https://api.chzzk.naver.com/service/v2/videos/${videoNo}`, {
        credentials: "include",
        headers: { accept: "application/json" },
      });
      if (!res.ok) return null;
      const content = (await res.json())?.content;
      if (!content) return null;
      const meta = {
        channelId: content.channel?.channelId || "",
        channelName: content.channel?.channelName || "",
        title: content.videoTitle || "",
        thumb: content.thumbnailImageUrl || "",
        duration: Number(content.duration) || 0,
        date: Number(content.publishDateAt) || 0,
      };
      abSegMetaCache.set(videoNo, meta);
      return meta;
    } catch {
      return null;
    }
  }

  function abSegSetNotice(notice, ms = 6000) {
    clearTimeout(abSegs.noticeTimer);
    abSegs.notice = notice;
    if (notice) abSegs.noticeTimer = setTimeout(() => abSegSetNotice(null), ms);
    document.querySelectorAll(".cheese-ab-loop-panel").forEach(renderAbSegmentPanel);
  }

  function abSegQueueText() {
    const q = abSegs.queue;
    if (!q || !abSegSameRange(abSegById(abSegs.activeId))) return "";
    const turn = abSegs.prefs.repeat > 1 ? ` · ${Math.min(q.count + 1, abSegs.prefs.repeat)}/${abSegs.prefs.repeat}번` : "";
    return ` (${q.index + 1}/${q.ids.length}${turn})`;
  }

  function abSegBuildQueue(startId) {
    const segments = abSegList();
    if (abSegs.prefs.mode === "one" || !segments.length) return null;
    const ids = segments.map((seg) => seg.id);
    if (abSegs.prefs.mode === "shuffle") {
      const rest = ids.filter((id) => id !== startId);
      for (let i = rest.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [rest[i], rest[j]] = [rest[j], rest[i]];
      }
      return { ids: ids.includes(startId) ? [startId, ...rest] : rest, index: 0, count: 0 };
    }
    return { ids, index: Math.max(0, ids.indexOf(startId)), count: 0 };
  }

  // 저장한 구간 하나를 반복한다(처음부터 보이게 A 로 옮긴다). fromQueue 면 지금 차례 재생을 이어 간다.
  function playAbSegment(id, { fromQueue = false } = {}) {
    const seg = abSegById(id);
    if (!seg) return false;
    abLoop.path = location.pathname;
    abLoop.a = seg.a;
    abLoop.b = seg.b;
    abSegs.activeId = seg.id;
    if (!fromQueue) abSegs.queue = abSegBuildQueue(seg.id);
    abLoop.on = abLoopValid();
    abLoop.last = seg.a;
    syncAbLoopTimer();
    const video = abLoopVideo();
    if (video) {
      try {
        video.currentTime = seg.a;
      } catch {}
    }
    diagEvent("ab-segment", { a: seg.a, b: seg.b, mode: abSegs.prefs.mode });
    syncAbLoopUi();
    return true;
  }

  // B 에 닿았을 때. 차례 재생이면 횟수를 세고 다음 구간으로 넘긴다. 처리했으면 true(A 로 되돌리지 않는다).
  function abSegReachedEnd(video) {
    const q = abSegs.queue;
    if (!q || !abSegSameRange(abSegById(abSegs.activeId))) return false;
    q.count += 1;
    if (q.count < abSegs.prefs.repeat) {
      syncAbLoopUi();
      return false;
    }
    // 다음 구간(그새 지운 구간은 건너뛴다).
    let next = null;
    while (!next) {
      q.index += 1;
      if (q.index >= q.ids.length) {
        if (abSegs.prefs.end === "stop") {
          abSegs.queue = null;
          abLoop.on = false;
          syncAbLoopTimer();
          try {
            video.pause();
          } catch {}
          syncAbLoopUi();
          return true;
        }
        const segments = abSegList();
        if (!segments.length) return false;
        const first = abSegs.prefs.mode === "shuffle"
          ? segments[Math.floor(Math.random() * segments.length)].id
          : segments[0].id;
        abSegs.queue = abSegBuildQueue(first);
        if (!abSegs.queue) return false;
        abSegs.queue.index = 0;
        next = abSegById(abSegs.queue.ids[0]);
        break;
      }
      next = abSegById(q.ids[q.index]);
    }
    if (abSegs.queue) abSegs.queue.count = 0;
    return playAbSegment(next.id, { fromQueue: true });
  }

  function abSegSetPrefs(patch) {
    abSegs.prefs = { ...abSegs.prefs, ...patch };
    abSegPost("prefs", abSegs.prefs);
    // 반복 중인 저장 구간이 있으면 새 방식으로 다시 줄 세운다.
    if (abSegs.activeId && abLoop.on && abSegSameRange(abSegById(abSegs.activeId))) {
      const keep = abSegs.queue && abSegs.prefs.mode !== "one" ? abSegs.queue.count : 0;
      abSegs.queue = abSegBuildQueue(abSegs.activeId);
      if (abSegs.queue) abSegs.queue.count = Math.min(keep, abSegs.prefs.repeat - 1);
    }
    syncAbLoopUi();
  }

  async function abSegSaveCurrent(name) {
    if (!abLoopValid() || !abSegs.videoNo) return;
    const a = abLoop.a;
    const b = abLoop.b;
    const meta = await fetchAbVideoMeta(abSegs.videoNo);
    const result = await abSegRequest("add", { segment: { name, a, b }, meta });
    if (!result.ok) {
      abSegSetNotice({ text: result.error === "full" ? "이 다시보기에는 구간을 100개까지 저장합니다" : "저장하지 못했습니다" });
      return;
    }
    if (abLoop.a === a && abLoop.b === b) abSegs.activeId = result.id;
    abSegSetNotice({ text: result.duplicate ? "같은 구간이 이미 있습니다" : "구간을 저장했습니다" }, 2500);
  }

  async function abSegUpdateTimes() {
    const seg = abSegById(abSegs.activeId);
    if (!seg || !abLoopValid()) return;
    const result = await abSegRequest("update", { id: seg.id, patch: { a: abLoop.a, b: abLoop.b } });
    abSegSetNotice({ text: result.ok ? "구간 시간을 고쳤습니다" : "고치지 못했습니다" }, 2500);
  }

  async function abSegRemove(id) {
    const seg = abSegById(id);
    if (!seg) return;
    if (abSegs.activeId === id) {
      abSegs.activeId = "";
      abSegs.queue = null;
    }
    const result = await abSegRequest("remove", { ids: [id] });
    const removed = Array.isArray(result.removed) ? result.removed : [];
    if (!removed.length) return;
    abSegSetNotice({ text: `'${seg.name}' 구간을 지웠습니다`, undo: removed });
  }

  async function abSegImport(code) {
    const result = await abSegRequest("import", { code });
    if (!result.ok) {
      abSegSetNotice({ text: result.error && result.error !== "timeout" ? result.error : "넣지 못했습니다" }, 6000);
      return false;
    }
    const others = (result.videos || []).filter((no) => no !== abSegs.videoNo).length;
    const parts = [`구간 ${result.added}개를 넣었습니다`];
    if (result.skipped) parts.push(`같은 구간 ${result.skipped}개는 건너뜀`);
    if (others) parts.push(`다른 다시보기 ${others}개 포함`);
    abSegSetNotice({ text: parts.join(" · ") }, 6000);
    return true;
  }

  async function abSegCopyCode(panel) {
    const result = await abSegRequest("share");
    if (!result.ok || !result.code) {
      abSegSetNotice({ text: "공유할 구간이 없습니다" }, 3000);
      return;
    }
    try {
      await navigator.clipboard.writeText(result.code);
      abSegSetNotice({ text: "공유 코드를 복사했습니다. 다른 사용자가 '코드 넣기'로 넣으면 같은 구간이 생깁니다" }, 5000);
    } catch {
      // 복사가 막히면 칸에 보여 주고 직접 복사하게 한다.
      abSegs.importing = true;
      renderAbSegmentPanel(panel);
      const input = panel.querySelector("[data-ab-seg-import-input]");
      if (input) {
        input.value = result.code;
        input.focus();
        input.select();
      }
      abSegSetNotice({ text: "복사하지 못했습니다. 칸의 글자를 직접 복사하세요" }, 6000);
    }
  }

  // 관리 화면에서 '이 구간부터 열기'로 들어왔으면 광고가 끝나고 영상이 준비된 뒤 그 구간을 튼다.
  function abSegTryPendingPlay() {
    clearTimeout(abSegs.pendingTimer);
    if (!abSegs.pendingPlay) return;
    if (Date.now() > abSegs.pendingUntil) {
      abSegs.pendingPlay = "";
      return;
    }
    const video = abLoopVideo();
    const ready = abSegs.loaded && video && Number(video.duration) > 0 && video.readyState >= 1 && !isSpeedAdVisible();
    if (ready && abSegById(abSegs.pendingPlay)) {
      const id = abSegs.pendingPlay;
      abSegs.pendingPlay = "";
      playAbSegment(id);
      return;
    }
    if (abSegs.loaded && !abSegById(abSegs.pendingPlay)) {
      abSegs.pendingPlay = "";
      return;
    }
    abSegs.pendingTimer = setTimeout(abSegTryPendingPlay, 500);
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    const data = event.data;
    if (data?.source !== AB_SEG_IN) return;
    if (data.type === "result") {
      abSegs.waits.get(data.reqId)?.(data);
      abSegs.waits.delete(data.reqId);
      return;
    }
    if (String(data.videoNo || "") !== abSegs.videoNo || !abSegs.videoNo) return;
    if (data.type === "data") {
      abSegs.video = data.video && Array.isArray(data.video.segments) ? data.video : null;
      abSegs.loaded = true;
      if (data.prefs && typeof data.prefs === "object") {
        abSegs.prefs = {
          mode: ["one", "order", "shuffle"].includes(data.prefs.mode) ? data.prefs.mode : "one",
          repeat: AB_SEG_REPEATS.includes(Number(data.prefs.repeat)) ? Number(data.prefs.repeat) : 1,
          end: data.prefs.end === "stop" ? "stop" : "restart",
        };
      }
      if (abSegs.activeId && !abSegById(abSegs.activeId)) {
        abSegs.activeId = "";
        abSegs.queue = null;
      }
      if (abSegs.renamingId && !abSegById(abSegs.renamingId)) abSegs.renamingId = "";
      // 공유받은 구간은 제목이 비어 있다 → 이 영상의 제목·채널을 채운다(영상마다 한 번).
      if (abSegs.video && !abSegs.video.title && abSegs.metaAsked !== abSegs.videoNo) {
        abSegs.metaAsked = abSegs.videoNo;
        const videoNo = abSegs.videoNo;
        void fetchAbVideoMeta(videoNo).then((meta) => {
          if (meta && videoNo === abSegs.videoNo) abSegPost("meta", { meta });
        });
      }
      syncAbLoopUi();
      abSegTryPendingPlay();
    } else if (data.type === "play" && typeof data.id === "string") {
      abSegs.pendingPlay = data.id;
      abSegs.pendingUntil = Date.now() + 90000;
      abSegTryPendingPlay();
    }
  });

  // 재생바에 저장한 구간을 옅게 칠한다.
  function syncAbSegmentMarks(wrap, duration) {
    const segments = !featureFlags.abLoopButton && isVodSeekPage() && duration > 0 ? abSegList() : [];
    const old = wrap ? [...wrap.querySelectorAll(":scope > .cheese-ab-seg-mark")] : [];
    if (!wrap || !segments.length) {
      old.forEach((el) => el.remove());
      if (!wrap) document.querySelectorAll(".cheese-ab-seg-mark").forEach((el) => el.remove());
      return;
    }
    const sig = `${duration}|${segments.map((seg) => `${seg.id}:${seg.a}:${seg.b}`).join(",")}|${abSegs.activeId}`;
    if (wrap.dataset.cheeseAbSegSig === sig && old.length === segments.length) return;
    wrap.dataset.cheeseAbSegSig = sig;
    old.forEach((el) => el.remove());
    for (const seg of segments) {
      const mark = document.createElement("div");
      mark.className = "cheese-ab-seg-mark";
      mark.setAttribute("aria-hidden", "true");
      mark.classList.toggle("is-active", seg.id === abSegs.activeId);
      const start = Math.min(100, (seg.a / duration) * 100);
      const end = Math.min(100, (seg.b / duration) * 100);
      mark.style.left = `${start}%`;
      mark.style.width = `${Math.max(0, end - start)}%`;
      wrap.appendChild(mark);
    }
  }

  function abSegButton(attrs, text, title) {
    const button = document.createElement("button");
    button.type = "button";
    for (const [key, value] of Object.entries(attrs)) button.setAttribute(key, value);
    button.textContent = text;
    if (title) {
      button.title = title;
      button.setAttribute("aria-label", title);
    }
    return button;
  }

  // 패널의 저장 구간 부분을 그린다. 입력 중인 칸이 있으면 목록은 다시 만들지 않는다.
  function renderAbSegmentPanel(panel) {
    const box = panel.querySelector(".cheese-ab-seg");
    if (!box) return;
    const segments = abSegList();
    const active = abSegById(abSegs.activeId);
    const save = panel.querySelector("[data-ab-seg-save]");
    if (save) save.disabled = !abLoopValid() || !abSegs.videoNo;
    const fix = panel.querySelector("[data-ab-seg-fix]");
    if (fix) fix.hidden = !(active && abLoopValid() && !abSegSameRange(active));
    const nameRow = panel.querySelector(".cheese-ab-seg-name-row");
    if (nameRow) {
      const wasHidden = nameRow.hidden;
      nameRow.hidden = !abSegs.naming || !abLoopValid();
      const input = nameRow.querySelector("input");
      if (input && !nameRow.hidden) {
        input.placeholder = abSegDefaultName(abLoop.a, abLoop.b);
        if (wasHidden) {
          input.value = "";
          setTimeout(() => input.focus(), 0);
        }
      }
    }
    const importRow = panel.querySelector(".cheese-ab-seg-import-row");
    if (importRow) {
      const wasHidden = importRow.hidden;
      importRow.hidden = !abSegs.importing;
      if (wasHidden && !importRow.hidden) {
        const input = importRow.querySelector("input");
        input.value = "";
        setTimeout(() => input.focus(), 0);
      }
    }
    const notice = panel.querySelector(".cheese-ab-seg-notice");
    if (notice) {
      notice.hidden = !abSegs.notice;
      const sig = abSegs.notice ? `${abSegs.notice.text}|${Boolean(abSegs.notice.undo)}` : "";
      if (notice.dataset.sig !== sig) {
        notice.dataset.sig = sig;
        notice.replaceChildren();
        if (abSegs.notice) {
          const label = document.createElement("span");
          label.textContent = abSegs.notice.text;
          notice.append(label);
          if (abSegs.notice.undo) notice.append(abSegButton({ "data-ab-seg-undo": "" }, "되돌리기"));
        }
      }
    }
    const count = panel.querySelector(".cheese-ab-seg-count");
    if (count) count.textContent = segments.length ? String(segments.length) : "";
    const empty = panel.querySelector(".cheese-ab-seg-empty");
    if (empty) empty.hidden = segments.length > 0;
    const list = panel.querySelector(".cheese-ab-seg-list");
    if (list) {
      list.hidden = !segments.length;
      const playing = abLoop.on && active && abSegSameRange(active) ? active.id : "";
      const sig = JSON.stringify([segments.map((seg) => [seg.id, seg.name, seg.a, seg.b]), abSegs.activeId, playing, abSegs.renamingId]);
      const editing = list.contains(document.activeElement) && document.activeElement.matches("input");
      if (list.dataset.sig !== sig && !editing) {
        list.dataset.sig = sig;
        list.replaceChildren();
        for (const seg of segments) {
          const item = document.createElement("li");
          item.className = "cheese-ab-seg-item";
          item.classList.toggle("is-active", seg.id === abSegs.activeId);
          item.classList.toggle("is-playing", seg.id === playing);
          if (seg.id === abSegs.renamingId) {
            const input = document.createElement("input");
            input.type = "text";
            input.maxLength = 60;
            input.spellcheck = false;
            input.autocomplete = "off";
            input.value = seg.name;
            input.setAttribute("data-ab-seg-rename-input", seg.id);
            input.setAttribute("aria-label", "구간 이름");
            item.append(input);
            setTimeout(() => {
              input.focus();
              input.select();
            }, 0);
          } else {
            const play = abSegButton({ "data-ab-seg-play": seg.id, class: "cheese-ab-seg-play" }, "", `${seg.name} 반복`);
            const name = document.createElement("span");
            name.className = "cheese-ab-seg-name";
            name.textContent = seg.name;
            play.append(name);
            // 이름을 안 붙인 구간은 이름이 곧 시간이라 시간을 두 번 쓰지 않는다.
            if (seg.name !== abSegDefaultName(seg.a, seg.b)) {
              const range = document.createElement("span");
              range.className = "cheese-ab-seg-time";
              range.textContent = abSegDefaultName(seg.a, seg.b);
              play.append(range);
            } else {
              name.classList.add("cheese-ab-seg-time");
            }
            item.append(
              play,
              abSegButton({ "data-ab-seg-rename": seg.id, class: "cheese-ab-seg-icon" }, "✎", "이름 바꾸기"),
              abSegButton({ "data-ab-seg-remove": seg.id, class: "cheese-ab-seg-icon" }, "✕", "구간 지우기"),
            );
          }
          list.append(item);
        }
      }
    }
    for (const button of panel.querySelectorAll("[data-ab-seg-mode]")) {
      button.setAttribute("aria-checked", String(button.dataset.abSegMode === abSegs.prefs.mode));
    }
    for (const button of panel.querySelectorAll("[data-ab-seg-repeat]")) {
      button.setAttribute("aria-checked", String(Number(button.dataset.abSegRepeat) === abSegs.prefs.repeat));
    }
    for (const button of panel.querySelectorAll("[data-ab-seg-end]")) {
      button.setAttribute("aria-checked", String(button.dataset.abSegEnd === abSegs.prefs.end));
    }
    const opts = panel.querySelector(".cheese-ab-seg-opts");
    if (opts) opts.hidden = abSegs.prefs.mode === "one";
    const share = panel.querySelector("[data-ab-seg-share]");
    if (share) share.disabled = !segments.length;
  }

  function abSegPanelHtml() {
    const seg = (attr, value, label) =>
      `<button type="button" role="radio" aria-checked="false" ${attr}="${value}">${label}</button>`;
    return (
      `<div class="cheese-ab-seg">` +
      `<div class="cheese-ab-seg-save-row">` +
      `<button type="button" data-ab-seg-save>+ 구간 저장</button>` +
      `<button type="button" data-ab-seg-fix hidden>구간 고치기</button>` +
      `</div>` +
      `<div class="cheese-ab-seg-name-row" hidden>` +
      `<input type="text" maxlength="60" spellcheck="false" autocomplete="off" data-ab-seg-name-input aria-label="구간 이름">` +
      `<button type="button" data-ab-seg-name-ok>저장</button>` +
      `<button type="button" data-ab-seg-name-cancel>취소</button>` +
      `</div>` +
      `<div class="cheese-ab-seg-notice" role="status" hidden></div>` +
      `<div class="cheese-ab-seg-head">저장한 구간 <span class="cheese-ab-seg-count"></span></div>` +
      `<ol class="cheese-ab-seg-list" hidden></ol>` +
      `<p class="cheese-ab-seg-empty">A·B 를 정하고 '구간 저장'을 누르면 이 다시보기에 남습니다.</p>` +
      `<div class="cheese-ab-seg-choice" role="radiogroup" aria-label="재생 방식">` +
      seg("data-ab-seg-mode", "one", "한 구간") +
      seg("data-ab-seg-mode", "order", "차례로") +
      seg("data-ab-seg-mode", "shuffle", "무작위") +
      `</div>` +
      `<div class="cheese-ab-seg-opts" hidden>` +
      `<div class="cheese-ab-seg-opt"><span>구간마다</span><div class="cheese-ab-seg-choice" role="radiogroup" aria-label="구간마다 반복 횟수">` +
      AB_SEG_REPEATS.map((n) => seg("data-ab-seg-repeat", n, `${n}번`)).join("") +
      `</div></div>` +
      `<div class="cheese-ab-seg-opt"><span>끝나면</span><div class="cheese-ab-seg-choice" role="radiogroup" aria-label="목록이 끝나면">` +
      seg("data-ab-seg-end", "restart", "처음부터") +
      seg("data-ab-seg-end", "stop", "멈춤") +
      `</div></div>` +
      `</div>` +
      `<div class="cheese-ab-seg-tools">` +
      `<button type="button" data-ab-seg-share>코드 복사</button>` +
      `<button type="button" data-ab-seg-import>코드 넣기</button>` +
      `<button type="button" data-ab-seg-manage>관리</button>` +
      `</div>` +
      `<div class="cheese-ab-seg-import-row" hidden>` +
      `<input type="text" spellcheck="false" autocomplete="off" data-ab-seg-import-input placeholder="CAB1:…" aria-label="구간 공유 코드">` +
      `<button type="button" data-ab-seg-import-ok>넣기</button>` +
      `<button type="button" data-ab-seg-import-cancel>취소</button>` +
      `</div>` +
      `</div>`
    );
  }

  // 패널 안 저장 구간 부분의 누르기. 처리했으면 true.
  function handleAbSegmentClick(button, panel) {
    const data = button.dataset;
    if (data.abSegPlay) {
      playAbSegment(data.abSegPlay);
    } else if (data.abSegRename) {
      abSegs.renamingId = data.abSegRename;
      renderAbSegmentPanel(panel);
    } else if (data.abSegRemove) {
      void abSegRemove(data.abSegRemove);
    } else if (button.hasAttribute("data-ab-seg-save")) {
      abSegs.naming = true;
      renderAbSegmentPanel(panel);
    } else if (button.hasAttribute("data-ab-seg-name-ok")) {
      const input = panel.querySelector("[data-ab-seg-name-input]");
      abSegs.naming = false;
      void abSegSaveCurrent(input?.value || "");
      renderAbSegmentPanel(panel);
    } else if (button.hasAttribute("data-ab-seg-name-cancel")) {
      abSegs.naming = false;
      renderAbSegmentPanel(panel);
    } else if (button.hasAttribute("data-ab-seg-fix")) {
      void abSegUpdateTimes();
    } else if (button.hasAttribute("data-ab-seg-undo")) {
      const segments = abSegs.notice?.undo;
      abSegSetNotice(null);
      if (Array.isArray(segments)) abSegPost("restore", { segments, meta: abSegMetaCache.get(abSegs.videoNo) || null });
    } else if (data.abSegMode) {
      abSegSetPrefs({ mode: data.abSegMode });
    } else if (data.abSegRepeat) {
      abSegSetPrefs({ repeat: Number(data.abSegRepeat) });
    } else if (data.abSegEnd) {
      abSegSetPrefs({ end: data.abSegEnd });
    } else if (button.hasAttribute("data-ab-seg-share")) {
      void abSegCopyCode(panel);
    } else if (button.hasAttribute("data-ab-seg-import")) {
      abSegs.importing = !abSegs.importing;
      renderAbSegmentPanel(panel);
    } else if (button.hasAttribute("data-ab-seg-import-ok")) {
      const input = panel.querySelector("[data-ab-seg-import-input]");
      const code = input?.value || "";
      if (!code.trim()) return true;
      void abSegImport(code).then((ok) => {
        if (!ok) return;
        abSegs.importing = false;
        renderAbSegmentPanel(panel);
      });
    } else if (button.hasAttribute("data-ab-seg-import-cancel")) {
      abSegs.importing = false;
      renderAbSegmentPanel(panel);
    } else if (button.hasAttribute("data-ab-seg-manage")) {
      abSegPost("manage");
    } else {
      return false;
    }
    return true;
  }

  // 패널 안 글자 칸의 Enter·Esc.
  function handleAbSegmentKey(e, panel) {
    const input = e.target;
    if (input.matches("[data-ab-seg-name-input]")) {
      if (e.key === "Enter") panel.querySelector("[data-ab-seg-name-ok]")?.click();
      else if (e.key === "Escape") panel.querySelector("[data-ab-seg-name-cancel]")?.click();
      else return;
    } else if (input.matches("[data-ab-seg-import-input]")) {
      if (e.key === "Enter") panel.querySelector("[data-ab-seg-import-ok]")?.click();
      else if (e.key === "Escape") panel.querySelector("[data-ab-seg-import-cancel]")?.click();
      else return;
    } else if (input.matches("[data-ab-seg-rename-input]")) {
      if (e.key === "Enter") input.blur();
      else if (e.key === "Escape") {
        input.dataset.cancel = "1";
        input.blur();
      } else return;
    } else {
      return;
    }
    e.preventDefault();
  }

  // 이름 바꾸기 칸을 벗어나면 저장(Esc 면 취소).
  function handleAbSegmentRenameBlur(input, panel) {
    const id = input.dataset.abSegRenameInput;
    const cancel = input.dataset.cancel === "1";
    abSegs.renamingId = "";
    const seg = abSegById(id);
    const name = input.value.trim();
    if (!cancel && seg && name !== seg.name) {
      void abSegRequest("update", { id, patch: { name } });
    }
    const list = panel.querySelector(".cheese-ab-seg-list");
    if (list) delete list.dataset.sig;
    setTimeout(() => renderAbSegmentPanel(panel), 0);
  }

  // ── 구간 시간 조절판 ── 시간 칸(A·B)에 커서가 있으면 그 줄 아래에 시·분·초 ▲▼ 를 펼친다(나만의 재생목록
  // '시작 시간' 조절판과 같은 쓰임). 누르고 있으면 이어서, 열 위 휠은 그 단위로, Shift 는 10배. 버튼은 초점을 가져가지
  // 않아 칸에 커서가 남고, 칸을 벗어날 때(또는 Enter) 적용한다. 빈 칸을 누르면 지금 재생 위치를 넣어 둔다.
  // ⚠ 패널은 마우스를 올려야 뜨는 플레이어 컨트롤 위 패널이라 조절판을 바깥에 띄우면 패널이 닫히거나 전체 화면에서
  //   가려진다 → 패널 안 줄로 펼친다.
  const AB_CLOCK_UNITS = [["시", 3600], ["분", 60], ["초", 1]];
  const AB_CLOCK_CHEVRON = (up) =>
    `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${up ? "m6 15 6-6 6 6" : "m6 9 6 6 6-6"}"/></svg>`;
  let abClockRepeat = 0;
  function abClockMax() {
    const duration = Number(abLoopVideo()?.duration);
    return Number.isFinite(duration) && duration > 0 ? Math.floor(duration) : Infinity;
  }
  function abNowSeconds() {
    const t = Number(abLoopVideo()?.currentTime);
    return Number.isFinite(t) ? Math.floor(t) : 0;
  }
  // 칸의 커서가 있는 자리의 단위(초·분·시). "1:02:03" 의 마지막 자리 = 초.
  function abClockUnitAt(input) {
    const text = input.value;
    const pos = input.selectionStart ?? text.length;
    const before = text.slice(0, pos).split(":").length - 1;
    const total = text.split(":").length - 1;
    return [1, 60, 3600][Math.min(2, Math.max(0, total - before))];
  }
  function setAbClockValue(input, seconds) {
    const next = Math.max(0, Math.min(abClockMax(), Math.round(seconds)));
    const unit = abClockUnitAt(input);
    input.value = formatAbTime(next);
    // 고치던 자리에 커서를 둔다(자리 수가 바뀌어도 뒤에서 센다).
    const parts = input.value.split(":");
    const fromEnd = unit === 3600 ? 2 : unit === 60 ? 1 : 0;
    const index = Math.max(0, parts.length - 1 - fromEnd);
    const start = parts.slice(0, index).join(":").length + (index ? 1 : 0);
    input.setSelectionRange(start, start + parts[index].length);
    updateAbClock(input);
  }
  function stepAbClock(input, unit, direction) {
    const current = parseAbTime(input.value);
    setAbClockValue(input, (current ?? abNowSeconds()) + direction * unit);
  }
  function abClockEl(input) {
    return input.closest(".cheese-ab-loop-box")?.querySelector(".cheese-ab-clock") || null;
  }
  function ensureAbClock(panel) {
    let clock = panel.querySelector(".cheese-ab-clock");
    if (clock) return clock;
    clock = document.createElement("div");
    clock.className = "cheese-ab-clock";
    clock.hidden = true;
    clock.setAttribute("role", "group");
    clock.setAttribute("aria-label", "구간 시간 조절");
    clock.innerHTML =
      `<div class="cheese-ab-clock-cols">` +
      AB_CLOCK_UNITS.map(([label, unit], index) =>
        (index ? `<span class="cheese-ab-clock-sep" aria-hidden="true">:</span>` : "") +
        `<div class="cheese-ab-clock-col" data-ab-clock-unit="${unit}">` +
        `<button type="button" tabindex="-1" data-ab-clock-step="1" aria-label="${label} 올리기">${AB_CLOCK_CHEVRON(true)}</button>` +
        `<output data-ab-clock-part="${unit}">0</output><small>${label}</small>` +
        `<button type="button" tabindex="-1" data-ab-clock-step="-1" aria-label="${label} 내리기">${AB_CLOCK_CHEVRON(false)}</button>` +
        `</div>`).join("") +
      `</div>` +
      `<div class="cheese-ab-clock-foot"><button type="button" tabindex="-1" data-ab-clock-now>지금 위치</button><span data-ab-clock-length></span></div>`;
    // 눌러도 칸의 커서를 빼앗지 않는다.
    clock.addEventListener("mousedown", (e) => e.preventDefault());
    clock.addEventListener("pointerdown", (e) => {
      const button = e.target.closest?.("[data-ab-clock-step]");
      const input = clock.__input;
      if (!button || !input || e.button !== 0) return;
      e.preventDefault();
      const unit = Number(button.closest("[data-ab-clock-unit]").dataset.abClockUnit) * (e.shiftKey ? 10 : 1);
      const direction = Number(button.dataset.abClockStep);
      const run = () => (clock.__input ? stepAbClock(input, unit, direction) : stopAbClockRepeat());
      stopAbClockRepeat();
      run();
      abClockRepeat = setTimeout(function repeat() {
        run();
        abClockRepeat = setTimeout(repeat, 70);
      }, 420);
      button.setPointerCapture?.(e.pointerId);
    });
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) clock.addEventListener(type, stopAbClockRepeat);
    clock.addEventListener("wheel", (e) => {
      const col = e.target.closest?.("[data-ab-clock-unit]");
      const input = clock.__input;
      if (!col || !input || !e.deltaY) return;
      e.preventDefault();
      e.stopPropagation(); // 플레이어 휠(음량 등)로 가지 않게
      stepAbClock(input, Number(col.dataset.abClockUnit) * (e.shiftKey ? 10 : 1), e.deltaY < 0 ? 1 : -1);
    }, { passive: false });
    clock.addEventListener("click", (e) => {
      e.stopPropagation();
      const input = clock.__input;
      if (!input) return;
      if (e.target.closest?.("[data-ab-clock-now]")) setAbClockValue(input, abNowSeconds());
    });
    return clock;
  }
  function stopAbClockRepeat() {
    clearTimeout(abClockRepeat);
    abClockRepeat = 0;
  }
  function updateAbClock(input) {
    const clock = abClockEl(input);
    if (!clock || clock.__input !== input) return;
    const value = parseAbTime(input.value);
    const total = Math.floor(value ?? 0);
    const parts = { 3600: Math.floor(total / 3600), 60: Math.floor((total % 3600) / 60), 1: total % 60 };
    clock.classList.toggle("is-invalid", value == null);
    for (const output of clock.querySelectorAll("[data-ab-clock-part]")) {
      const unit = Number(output.dataset.abClockPart);
      output.textContent = value == null ? "--" : unit === 3600 ? String(parts[unit]) : String(parts[unit]).padStart(2, "0");
    }
    const max = abClockMax();
    clock.querySelector("[data-ab-clock-length]").textContent = Number.isFinite(max) ? `영상 길이 ${formatAbTime(max)}` : "";
    for (const button of clock.querySelectorAll("[data-ab-clock-step]")) {
      const up = button.dataset.abClockStep === "1";
      button.disabled = value != null && (up ? total >= max : total <= 0);
    }
  }
  function showAbClock(input) {
    const panel = input.closest(".cheese-ab-loop-panel");
    if (!panel) return;
    const clock = ensureAbClock(panel);
    input.closest(".cheese-ab-loop-row")?.after(clock);
    clock.__input = input;
    clock.hidden = false;
    updateAbClock(input);
  }
  function hideAbClock(input) {
    const clock = abClockEl(input);
    stopAbClockRepeat();
    if (!clock || clock.__input !== input) return;
    clock.__input = null;
    clock.hidden = true;
  }

  function createAbLoopPanel() {
    const panel = document.createElement("div");
    panel.className = "cheese-speed-panel cheese-ab-loop-panel";
    const row = (which) =>
      `<div class="cheese-ab-loop-row">` +
      `<span class="cheese-ab-loop-tag">${which.toUpperCase()}</span>` +
      `<input type="text" inputmode="numeric" spellcheck="false" autocomplete="off" data-ab-input="${which}" ` +
      `placeholder="--:--" aria-label="${which === "a" ? "시작점" : "끝점"} 시각(분:초)">` +
      `<button type="button" data-ab-now="${which}">지금</button>` +
      `</div>`;
    panel.innerHTML =
      `<div class="cheese-speed-panel-box cheese-ab-loop-box">` +
      row("a") + row("b") +
      `<div class="cheese-ab-loop-actions">` +
      `<button type="button" data-ab-toggle>반복 켜기</button>` +
      `<button type="button" data-ab-clear>풀기</button>` +
      `</div>` +
      `<div class="cheese-ab-loop-note" hidden></div>` +
      abSegPanelHtml() +
      `<div class="cheese-speed-panel-keys cheese-ab-loop-keys" aria-label="구간 반복 단축키">` +
      `<kbd>[</kbd><em>시작점(A)</em>` +
      `<kbd>]</kbd><em>끝점(B)·반복</em>` +
      `<kbd>\\</kbd><em>풀기</em>` +
      `</div>` +
      `</div>`;
    // 플레이어는 자기 위 누름 뒤에 초점을 플레이어(.pzp-pc)로 가져간다 → 패널 글자 칸을 눌러도 초점이 바로 빠져
    // 코드·이름을 칠 수 없었다(코드로 연 첫 초점만 됐다). 패널 안 누름은 플레이어로 보내지 않는다.
    for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup"]) {
      panel.addEventListener(type, (e) => e.stopPropagation());
    }
    panel.addEventListener("click", (e) => {
      e.stopPropagation();
      const button = e.target.closest?.("button");
      if (!button) return;
      e.preventDefault();
      if (button.dataset.abNow) setAbPoint(button.dataset.abNow);
      else if (button.hasAttribute("data-ab-toggle")) setAbLoopOn(!abLoop.on);
      else if (button.hasAttribute("data-ab-clear")) clearAbLoop();
      else handleAbSegmentClick(button, panel);
      // 초점이 남으면 마우스를 치워도 패널이 닫히지 않는다(글자 칸으로 옮긴 초점은 그대로 둔다).
      if (document.activeElement === button) button.blur();
    });
    // 직접 입력: Enter·칸을 벗어나면 적용. 못 읽으면 되돌린다. 입력 중 키는 플레이어로 보내지 않는다.
    panel.addEventListener("keydown", (e) => {
      if (e.target.matches?.("input") && !e.target.matches("[data-ab-input]")) {
        e.stopPropagation();
        handleAbSegmentKey(e, panel);
        return;
      }
      if (!e.target.matches?.("[data-ab-input]")) return;
      e.stopPropagation();
      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        // 커서가 있는 자리(시·분·초) 단위로, Shift 는 10배.
        e.preventDefault();
        stepAbClock(e.target, abClockUnitAt(e.target) * (e.shiftKey ? 10 : 1), e.key === "ArrowUp" ? 1 : -1);
      } else if (e.key === "Enter") {
        e.preventDefault();
        e.target.dataset.abAccept = "1"; // 넣어 둔 지금 위치를 그대로 쓰겠다는 뜻
        e.target.blur();
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.target.value = abLoop[e.target.dataset.abInput] == null ? "" : formatAbTime(abLoop[e.target.dataset.abInput]);
        e.target.dataset.abOriginal = e.target.value;
        e.target.blur();
      }
    });
    // 시간 칸에 들어가면 조절판을 펼친다. 빈 칸이면 지금 재생 위치를 넣어 둔다(그대로 벗어나면 넣지 않는다).
    panel.addEventListener("focusin", (e) => {
      const input = e.target.closest?.("[data-ab-input]");
      if (!input) return;
      input.dataset.abOriginal = input.value;
      delete input.dataset.abAccept;
      if (!input.value.trim()) {
        input.value = formatAbTime(abNowSeconds());
        input.dataset.abSuggested = input.value;
        requestAnimationFrame(() => input.select());
      } else {
        delete input.dataset.abSuggested;
      }
      showAbClock(input);
    });
    panel.addEventListener("input", (e) => {
      if (e.target.matches?.("[data-ab-input]")) updateAbClock(e.target);
    });
    panel.addEventListener("focusout", (e) => {
      if (e.target.matches?.("[data-ab-seg-rename-input]")) {
        handleAbSegmentRenameBlur(e.target, panel);
        return;
      }
      if (!e.target.matches?.("[data-ab-input]")) return;
      const input = e.target;
      hideAbClock(input);
      const accepted = input.dataset.abAccept === "1";
      delete input.dataset.abAccept;
      // 넣어 둔 지금 위치를 고치지 않고 벗어났으면 비워 둔다. 값을 바꾸지 않았으면 그대로 둔다
      // (⚠ 예전에는 그냥 들어갔다 나와도 다시 적용해 0.1초 단위 점이 초 단위로 깎였다).
      if (!accepted && input.dataset.abSuggested && input.value.trim() === input.dataset.abSuggested) {
        delete input.dataset.abSuggested;
        syncAbLoopUi();
        return;
      }
      delete input.dataset.abSuggested;
      if (!accepted && input.value.trim() === String(input.dataset.abOriginal ?? "").trim()) return;
      const which = input.dataset.abInput;
      const value = input.value.trim();
      if (!value) {
        if (abLoop[which] != null) {
          abLoop[which] = null;
          abLoop.on = false;
          abSegs.queue = null;
          syncAbLoopTimer();
        }
        syncAbLoopUi();
        return;
      }
      const t = parseAbTime(value);
      if (t == null) {
        syncAbLoopUi();
        return;
      }
      setAbPoint(which, t);
    });
    return panel;
  }

  function createAbLoopButton() {
    const btn = document.createElement("button");
    btn.className = `${AB_LOOP_BUTTON_CLASS} pzp-pc__setting-button pzp-button pzp-pc-ui-button`;
    btn.type = "button";
    // 라벨은 .pzp-ui-icon 으로 감싼다(재생 속도 버튼과 같은 이유: 툴팁 기준점).
    btn.innerHTML =
      `<span class="pzp-button__tooltip pzp-button__tooltip--top"></span>` +
      `<span class="pzp-ui-icon"><span class="cheese-ab-loop-label" aria-hidden="true">A↔B</span></span>`;
    // 누르기: 반복 중이면 끄고, 아니면 패널(마우스를 올리면 뜬다)을 키보드로도 열 수 있게 초점만 옮긴다.
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (abLoop.on) setAbLoopOn(false);
      else if (abLoopValid()) setAbLoopOn(true);
      btn.blur();
    });
    // 우클릭 = 풀기(재생 속도 버튼 우클릭 1x 와 같은 결).
    btn.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      e.stopPropagation();
      clearAbLoop();
      btn.blur();
    });
    return btn;
  }

  function ensureAbLoopButton() {
    if (!isVodSeekPage() || featureFlags.abLoopButton) {
      removeAbLoopButton();
      return;
    }
    // 다른 영상으로 옮기면 푼다.
    if ((abLoop.a != null || abLoop.b != null) && abLoop.path && abLoop.path !== location.pathname) clearAbLoop();
    abSegSync();
    const player = findPlayer();
    if (!player) return;
    const controls = sideControls(player, "abLoop");
    if (!controls) return;
    let wrap = player.querySelector(`.${AB_LOOP_CONTROL_CLASS}`);
    if (!wrap) {
      wrap = document.createElement("div");
      // ⚠ 재생 속도 래퍼 클래스(cheese-speed-control)는 쓰지 않는다 — 재생 속도 코드가 그 클래스로 자기 래퍼를 찾는다.
      wrap.className = AB_LOOP_CONTROL_CLASS;
      wrap.appendChild(createAbLoopButton());
      wrap.appendChild(createAbLoopPanel());
      // 버튼·패널 위에 있는 동안(입력 중 포함) 컨트롤 바가 숨지 않게 한다.
      const hold = (on) => {
        if (abLoop.hovered === on) return;
        abLoop.hovered = on;
        keepControlsAlive(on);
      };
      wrap.addEventListener("mouseenter", () => {
        hold(true);
        positionSpeedPanel(wrap);
        // 저장한 구간까지 넣으면 패널이 길다 → 작은 플레이어에서는 플레이어 위쪽을 넘지 않게 줄이고 안에서 스크롤한다.
        const box = wrap.querySelector(".cheese-ab-loop-box");
        const playerRect = findPlayer()?.getBoundingClientRect();
        if (box && playerRect) {
          const room = wrap.getBoundingClientRect().top - playerRect.top - 16;
          box.style.maxHeight = `${Math.max(180, Math.round(room))}px`;
        }
      });
      wrap.addEventListener("mouseleave", () => {
        if (!wrap.contains(document.activeElement)) hold(false);
      });
      wrap.addEventListener("focusout", () => {
        setTimeout(() => {
          if (!wrap.contains(document.activeElement) && !wrap.matches(":hover")) hold(false);
        }, 0);
      });
    }
    if (wrap.parentElement !== controls) {
      const anchor =
        controls.querySelector(`.${QUALITY_BUTTON_CLASS}`) ||
        controls.querySelector(".custom__clip-button") ||
        controls.firstChild;
      controls.insertBefore(wrap, insertAnchorFor(controls, "abLoop", anchor));
    }
    syncAbLoopUi();
  }

  function removeAbLoopButton() {
    if (abLoop.hovered) {
      abLoop.hovered = false;
      keepControlsAlive(false);
    }
    document.querySelectorAll(`.${AB_LOOP_CONTROL_CLASS}`).forEach((b) => b.remove());
    document.querySelectorAll(".cheese-ab-loop-range, .cheese-ab-seg-mark").forEach((b) => b.remove());
    if (abLoop.on || abLoop.a != null || abLoop.b != null) clearAbLoop();
    abSegSync();
  }

  // 구간 반복 단축키(다시보기, 버튼을 켠 때만): [ = A, ] = B(반복 시작), \ = 풀기. 수식 키와 함께면 쓰지 않는다.
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
      if (!isVodSeekPage() || featureFlags.abLoopButton) return;
      if (isTypingTarget(e.target) || isTypingTarget(document.activeElement)) return;
      if (!document.querySelector(".webplayer-internal-video")) return;
      let handled = true;
      if (e.code === "BracketLeft" || e.key === "[") setAbPoint("a");
      else if (e.code === "BracketRight" || e.key === "]") setAbPoint("b");
      else if (e.code === "Backslash" || e.key === "\\") clearAbLoop();
      else handled = false;
      if (!handled) return;
      e.preventDefault();
      e.stopPropagation();
    },
    true,
  );

  // ── 화질 바로 바꾸기 ───────────────────────────────────────────────────────
  // 톱니바퀴 > 해상도 > 화질 세 단계를 버튼 하나로 줄인다. 라벨에 지금 화질을 보이고,
  // 누르면 화질 목록이 바로 뜬다. 바꾸는 방법은 멀티뷰 화질 패널과 같다(치지직 화질 메뉴
  // 항목을 클론 교체로 눌러 치지직의 정상 화질 변경 경로를 태운다).
  function qualityButtonText(snapshot) {
    const selected = snapshot?.choices?.find((choice) => choice.selected);
    if (!selected) return "화질";
    return selected.value === "auto" ? "자동" : selected.label;
  }

  function createQualityButton() {
    const btn = document.createElement("button");
    btn.className = `${QUALITY_BUTTON_CLASS} pzp-pc__setting-button pzp-button pzp-pc-ui-button`;
    btn.type = "button";
    btn.setAttribute("aria-haspopup", "menu");
    btn.setAttribute("aria-expanded", "false");
    // ⚠ 라벨은 .pzp-ui-icon 으로 감싼다(재생 속도 버튼과 같은 이유: 툴팁 기준점).
    btn.innerHTML =
      `<span class="pzp-button__tooltip pzp-button__tooltip--top">${PlayerButtonMenu.tip("화질 바꾸기")}</span>` +
      `<span class="pzp-ui-icon"><span class="cheese-quality-label" aria-hidden="true">화질</span></span>`;
    return btn;
  }

  function syncQualityButton() {
    const btn = document.querySelector(`.${QUALITY_BUTTON_CLASS}`);
    if (!btn) return;
    const text = qualityButtonText(playerQualitySnapshot());
    const label = btn.querySelector(".cheese-quality-label");
    if (label && label.textContent !== text) label.textContent = text;
    const tip = `화질 ${text} · 클릭해서 바꾸기`;
    if (btn.getAttribute("aria-label") !== tip) btn.setAttribute("aria-label", tip);
    const tooltip = btn.querySelector(".pzp-button__tooltip");
    const tipText = PlayerButtonMenu.tip(tip); // 화질이 바뀌어 다시 써도 우클릭 안내를 남긴다
    if (tooltip && tooltip.textContent !== tipText) tooltip.textContent = tipText;
  }

  // 라디오 모드에서는 치지직도 '해상도' 메뉴를 숨기고, 화질을 골라도 바뀌지 않는다(2026-12-24 실측) → 버튼도 뺀다.
  function qualityButtonWanted() {
    return !featureFlags.qualityButton && !radioModeOn();
  }

  let qualityButtonTimer = 0;
  function ensureQualityButton() {
    if (!qualityButtonWanted() || !getPageKey()) {
      removeQualityButton();
      return;
    }
    const player = findPlayer();
    if (!player) return;
    const controls = sideControls(player, "quality");
    if (!controls) return;
    if (!player.querySelector(`.${QUALITY_BUTTON_CLASS}`)) {
      const rightAnchor =
        controls.querySelector(".custom__clip-button") ||
        controls.querySelector(".cheese-search-comment-timestamp-button") ||
        controls.firstChild;
      controls.insertBefore(
        createQualityButton(),
        insertAnchorFor(controls, "quality", rightAnchor),
      );
    }
    syncQualityButton();
    // ABR·치지직 메뉴로 바뀐 화질도 라벨에 따라오게 가볍게 다시 읽는다(트랙 목록만 본다).
    if (!qualityButtonTimer) {
      qualityButtonTimer = window.setInterval(() => {
        if (!document.querySelector(`.${QUALITY_BUTTON_CLASS}`)) {
          window.clearInterval(qualityButtonTimer);
          qualityButtonTimer = 0;
          return;
        }
        if (!document.hidden) syncQualityButton();
      }, 1500);
    }
  }

  function removeQualityButton() {
    closeQualityMenu();
    document
      .querySelectorAll(`.${QUALITY_BUTTON_CLASS}`)
      .forEach((b) => b.remove());
  }

  // ── 라디오 모드 바로 켜기 ──────────────────────────────────────────────────
  // 치지직 설정 메뉴의 '라디오 모드' 항목을 대신 눌러 준다. 전환은 치지직이 하고(실측: 0.5초 안에 바뀜), 여기서는
  // 플레이어를 건드리지 않는다. 광고 중에는 치지직 메뉴도 쓸 수 없으니 누르지 않는다.
  function radioButtonWanted() {
    return featureFlags.radioModeButton && !!getPageKey() && !!radioModeItem();
  }

  function radioButtonIcon() {
    return `<svg class="pzp-ui-icon__svg" focusable="false" width="36" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true"><rect x="8.5" y="14" width="19" height="12" rx="2.5" stroke="currentColor" stroke-width="2"/><path d="m12 14 11-5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="14" cy="20" r="2.4" stroke="currentColor" stroke-width="1.8"/><path d="M20 18.2h4M20 21.8h4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;
  }

  function syncRadioButton() {
    const btn = document.querySelector(`.${RADIO_BUTTON_CLASS}`);
    if (!btn) return;
    const on = radioModeOn();
    // ⚠ 같은 값이면 쓰지 않는다. tick 마다 불려서, 다시 쓰면 DOM 변경을 보는 옵저버가 계속 깨어난다.
    if (btn.getAttribute("aria-pressed") === String(on)) return;
    btn.setAttribute("aria-pressed", String(on));
    btn.classList.toggle("is-active", on);
    const tooltip = btn.querySelector(".pzp-button__tooltip");
    if (tooltip) tooltip.textContent = on ? "라디오 모드 끄기" : "라디오 모드 켜기";
  }

  let radioButtonTimer = 0;
  function ensureRadioButton() {
    if (!radioButtonWanted()) {
      document.querySelectorAll(`.${RADIO_BUTTON_CLASS}`).forEach((b) => b.remove());
      return;
    }
    const player = findPlayer();
    const controls = player && sideControls(player, "radio");
    if (!controls) return;
    if (!player.querySelector(`.${RADIO_BUTTON_CLASS}`)) {
      const btn = document.createElement("button");
      btn.className = `${RADIO_BUTTON_CLASS} pzp-pc__setting-button pzp-button pzp-pc-ui-button`;
      btn.type = "button";
      btn.setAttribute("aria-label", "라디오 모드");
      btn.innerHTML =
        `<span class="pzp-button__tooltip pzp-button__tooltip--top"></span>` +
        `<span class="pzp-ui-icon">${radioButtonIcon()}</span>`;
      const rightAnchor = controls.querySelector(".custom__clip-button") || controls.firstChild;
      controls.insertBefore(btn, insertAnchorFor(controls, "radio", rightAnchor));
    }
    syncRadioButton();
    // 치지직 메뉴에서 바꾸거나 방송이 바뀌어 풀린 것도 따라오게 가볍게 다시 읽는다(체크박스 하나만 본다).
    if (!radioButtonTimer) {
      radioButtonTimer = window.setInterval(() => {
        if (!document.querySelector(`.${RADIO_BUTTON_CLASS}`)) {
          window.clearInterval(radioButtonTimer);
          radioButtonTimer = 0;
          return;
        }
        if (!document.hidden) syncRadioButton();
      }, 1000);
    }
  }

  // 라디오 모드가 바뀐 뒤: 버튼 색을 맞추고, 화질 바꾸기 버튼을 빼거나 되돌린다.
  function onRadioModeChanged() {
    syncRadioButton();
    ensureQualityButton();
    arrangePlayerButtons();
  }

  document.addEventListener("click", (e) => {
    // 치지직 메뉴에서 직접 바꾼 것도 바로 버튼에 비친다(버튼이 대신 누른 것도 이 길로 온다).
    if (e.target.closest?.(".setting-radio-mode")) window.setTimeout(onRadioModeChanged, 50);
    const btn = e.target.closest?.(`.${RADIO_BUTTON_CLASS}`);
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    btn.blur();
    if (isSpeedAdVisible()) return;
    radioModeItem()?.click();
  }, true);

  function closeQualityMenu() {
    const menu = document.getElementById(QUALITY_MENU_ID);
    if (!menu) return;
    menu.remove();
    document
      .querySelector(`.${QUALITY_BUTTON_CLASS}`)
      ?.setAttribute("aria-expanded", "false");
    releaseControlsVisible("quality-menu");
  }

  function openQualityMenu(btn) {
    closeQualityMenu();
    const root = getPanelRoot(btn) || findPlayer();
    if (!root) return;
    if (getComputedStyle(root).position === "static") root.style.position = "relative";
    const snapshot = playerQualitySnapshot();
    const menu = document.createElement("div");
    menu.id = QUALITY_MENU_ID;
    menu.className = "cheese-sync-menu cheese-quality-menu";
    menu.setAttribute("role", "menu");
    const choices = snapshot?.ready ? snapshot.choices : [];
    menu.innerHTML = choices.length
      ? choices
          .map((choice) => {
            const locked = snapshot.locked && choice.value !== snapshot.lockedQuality;
            return (
              `<button type="button" class="cheese-sync-menu-item" data-quality-value="${choice.value}" role="menuitemradio" aria-checked="${choice.selected}"${locked ? " disabled" : ""}>` +
              `<span class="cheese-sync-menu-check" aria-hidden="true">${choice.selected ? "✓" : ""}</span>` +
              `<span>${choice.label}</span></button>`
            );
          })
          .join("") +
        (snapshot.locked
          ? `<p class="cheese-sync-menu-hint">최대 화질 자동 고정이 켜져 있어 다른 화질은 고를 수 없습니다.</p>`
          : "")
      : `<p class="cheese-sync-menu-hint">화질 목록을 아직 불러오지 못했습니다.</p>`;
    root.appendChild(menu);
    const rootRect = root.getBoundingClientRect();
    const btnRect = btn.getBoundingClientRect();
    menu.style.bottom = `${rootRect.bottom - btnRect.top + 14}px`;
    const right = Math.max(
      8,
      Math.min(rootRect.right - btnRect.right - 40, root.clientWidth - menu.offsetWidth - 8),
    );
    menu.style.right = `${right}px`;
    btn.setAttribute("aria-expanded", "true");
    keepControlsVisible(root, "quality-menu");
  }

  document.addEventListener("click", (e) => {
    const item = e.target.closest?.(`#${QUALITY_MENU_ID} [data-quality-value]`);
    if (item) {
      e.preventDefault();
      e.stopPropagation();
      if (!item.disabled) applyPlayerQualityChoice(item.dataset.qualityValue);
      closeQualityMenu();
      window.setTimeout(syncQualityButton, 300);
      return;
    }
    const btn = e.target.closest?.(`.${QUALITY_BUTTON_CLASS}`);
    if (btn) {
      e.preventDefault();
      e.stopPropagation();
      if (document.getElementById(QUALITY_MENU_ID)) closeQualityMenu();
      else openQualityMenu(btn);
      btn.blur();
      return;
    }
    if (
      document.getElementById(QUALITY_MENU_ID) &&
      !e.target.closest?.(`#${QUALITY_MENU_ID}`)
    ) {
      closeQualityMenu();
    }
  }, true);
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape" && document.getElementById(QUALITY_MENU_ID)) closeQualityMenu();
    },
    true,
  );

  function startSyncCatchUp({ source = "entry", resume = false } = {}) {
    if (syncCatchUp) return;
    if (!resume) syncResumeTries = 0; // 새로 누른 따라잡기는 이어 하기 횟수를 새로 센다
    const core = findCorePlayer();
    const video = findVideo();
    if (!core || !video || video.paused || video.seeking || video.readyState < 3) return;
    const lat = getLiveLatencySeconds(core);
    if (!Number.isFinite(lat) || lat < syncCfg.enable) return;

    // 설정이 '즉시 점프'면 지연 크기와 무관하게 바로 라이브 엣지로 당긴다.
    // 지연이 크면(타임머신 등) 배속 모드에서도 점프한다 — 오래 빨라지지 않게.
    // 단 '지연이 커도 배속으로'가 이 경로(버튼, 또는 자동까지)에 켜져 있으면 끝까지 배속으로 따라잡는다
    // (되감은 장면을 빠르게 다시 보며 돌아오는 쓰임). 진전·버퍼·배속 변경 안전장치는 그대로다.
    const longRate = syncLongRateFor(source) && lat >= syncJumpLatencyS();
    if (SYNC_MODE === "jump" || (lat >= syncJumpLatencyS() && !longRate)) {
      diagEvent("catchup-start", { source, mode: "jump", v: lat });
      jumpToLiveEdge(core, video);
      return;
    }
    // 배속을 디코딩이 못 따라가는 방송이면 받아 둔 구간 안에서 건너뛴다.
    if (syncSkipMode) {
      diagEvent("catchup-start", { source, mode: "skip", v: lat });
      skipWithinBuffer(video, lat);
      return;
    }

    // ⚠ 타임머신에서 이미 더 빠르게 보는 중이면 그 속도로 따라잡고, 닿으면 1배속으로 둔다. 예전에는 2배속에서 누르면
    //   1.5배속으로 내려간 뒤 '사용자가 느리게 돌림' 조건에 바로 걸려 1.5배속으로 남았다.
    const userRate = video.playbackRate || 1;
    const originalRate = Math.min(1, userRate);
    const rate = Math.max(SYNC_RATE, userRate);
    if (userRate !== rate) setPlaybackRate(core, video, rate);
    if (video.playbackRate !== rate) return; // 배속 적용 실패
    // 우리가 마지막으로 '의도한' 배속. 다른 확장(Video Speed Controller 등)이
    // playbackRate 를 덮어써도, 원복 여부를 이 값으로 판단하지 않기 위해 남긴다.
    syncIntendedRate = rate;
    diagEvent("catchup-start", { source, mode: "rate", v: lat, rate });
    const now = Date.now();
    syncCatchUp = {
      core,
      source,
      longRate,
      rate,
      originalRate,
      startedAt: now,
      video,
      bestLat: lat, // 지금까지 본 최저 지연
      lastProgressAt: now, // 최저 지연이 의미있게 갱신된 마지막 시각
      // 최대 따라잡기 시간. 큰 지연을 배속으로 따라잡을 때는 남은 지연에 맞춰 늘린다.
      maxDurationMs: longRate
        ? Math.max(
          SYNC_MAX_DURATION_MS,
          ((lat - syncTargetS()) / Math.max(0.1, rate - 1)) * 1000 * SYNC_LONG_RATE_TIME_MARGIN,
        )
        : SYNC_MAX_DURATION_MS,
    };
    // 따라잡는 동안 재생바가 사라지지 않게 유지(지연 숫자 호버 확인 가능). 설정 '따라잡는 동안 재생바 계속
    // 표시'를 끄면 평소처럼 둔다(syncControlsFree).
    const player = findPlayer();
    if (player && !featureFlags.syncControlsFree) keepControlsVisible(player, "sync");
    updateSyncButtonState();

    const session = syncCatchUp;
    // 배속 중 멈춤: 버퍼가 남아 있으면 디코딩이 배속을 못 따라간 것이다 → 이 방송은 건너뛰기로 바꾸고
    // 기준은 그대로 둔다. 버퍼가 바닥났으면 기준을 늦춘다.
    session.onWaiting = () => {
      if (syncCatchUp !== session) return;
      // ⚠ 우리가 빈틈을 건너뛰며 일으킨 seek 도 waiting 을 낸다. 그때 앞쪽 버퍼는 넉넉해 '디코딩이 배속을 못 따라감'
      //   (건너뛰기 모드)으로 잘못 볼 수 있다 → 우리 seek 중에는 보지 않는다.
      if (video.seeking || Date.now() < (session.ownSeekUntil || 0)) return;
      const starved = isSyncBufferStarved(video);
      // 받아 둔 구간 끝에서 멈췄고 바로 앞에 다음 구간이 있으면 건너뛰고 이어 간다.
      if (starved && syncJumpGap(session, video)) return;
      const cur = getLiveLatencySeconds(session.core);
      stopSyncCatchUp();
      if (starved) {
        if (!armSyncResume(session, cur)) raiseSyncAdapt();
      } else syncSkipMode = true;
    };
    video.addEventListener("waiting", session.onWaiting);
    const loop = () => {
      if (syncCatchUp !== session) return;
      // 우리가 빈틈을 건너뛴 직후(seek·데이터 채우는 중)는 기다린다.
      if (video.isConnected && !video.paused && Date.now() < (session.ownSeekUntil || 0) &&
          (video.seeking || video.readyState < 3)) {
        session.timer = window.setTimeout(loop, SYNC_CATCH_UP_CHECK_MS);
        return;
      }
      if (!video.isConnected || video.paused || video.seeking || video.readyState < 3) {
        stopSyncCatchUp();
        return;
      }
      // ⚠ 우리가 빈틈을 건너뛴 seek 도중 배속이 1로 돌아간다(실측 2026-12-08: seeking → waiting → ratechange 1 →
      //   seeked, 우리 코드는 라이브 seek 에서 배속을 바꾸지 않는다 — 치지직 플레이어 쪽). 예전에는 아래 '사용자가
      //   느리게 돌림' 조건에 걸려 따라잡기가 끝나고(이어 하기도 걸리지 않음) 지연 41초에서 1배속으로 남았다.
      //   → 우리 seek 직후에 내려간 배속은 다시 올린다.
      if (Date.now() < (session.ownSeekUntil || 0) && video.playbackRate > 0 &&
          video.playbackRate < session.rate - 0.01) {
        setPlaybackRate(session.core, video, session.rate);
        diagEvent("catchup-rate-restore", { rate: session.rate });
      }
      const cur = getLiveLatencySeconds(syncCatchUp.core);
      const tnow = Date.now();
      const elapsed = tnow - syncCatchUp.startedAt;
      // 진전 추적: 최저 지연이 EPS 이상 줄면 진전 시각 갱신. 일정 시간 진전이 없으면
      // 스톨/버퍼링으로 라이브 엣지가 같이 밀려 따라잡지 못하는 상태 → 중단한다.
      if (Number.isFinite(cur)) {
        if (cur < syncCatchUp.bestLat - SYNC_PROGRESS_EPS_S) {
          syncCatchUp.bestLat = cur;
          syncCatchUp.lastProgressAt = tnow;
        }
      }
      const stalled = tnow - syncCatchUp.lastProgressAt > SYNC_NO_PROGRESS_MS;
      // 앞쪽 버퍼가 바닥나면 목표 전이라도 멈춘다. 더 당기면 곧 버퍼링이 나서 지연이
      // 오히려 늘어난다. 이 방송은 기준을 늦춘다.
      const ahead = syncBufferAhead(video);
      if (Number.isFinite(ahead) && ahead < SYNC_MIN_BUFFER_AHEAD_S) {
        // 바로 앞에 받아 둔 구간이 있으면(받지 못한 빈틈) 건너뛰고 이어 간다.
        if (syncJumpGap(session, video)) {
          session.timer = window.setTimeout(loop, SYNC_CATCH_UP_CHECK_MS);
          return;
        }
        stopSyncCatchUp();
        // 지연이 클 때 배속이면 데이터가 다시 들어오면 이어 한다(기준은 늦추지 않는다).
        if (!armSyncResume(session, cur)) raiseSyncAdapt();
        return;
      }
      // 목표에 닿았으면 그 직후의 버퍼링을 지켜본다(나면 이 방송은 기준을 늦춘다).
      if (Number.isFinite(cur) && cur <= syncTargetS()) {
        syncAdaptWatch = { video, until: tnow + SYNC_ADAPT_WATCH_MS };
        // 되감은 뒤 배속으로 라이브에 닿았으면 되감기 보호(치지직 라이브 끝 강제 이동 막기)를 푼다.
        // 즉시 이동은 jumpToLiveEdge 가 푼다. 안 풀면 그 뒤 지연을 치지직이 바로잡지 못한다.
        unlockHlsForRewind();
        stopSyncCatchUp();
        return;
      }
      // 측정 불가 / 안전 시간 초과 / 진전 없음(스톨) / 사용자 속도 변경 시 종료.
      if (
        cur == null ||
        elapsed > syncCatchUp.maxDurationMs ||
        stalled ||
        // ⚠ '배속이 우리 값과 다르다'만 보면 다른 확장(VSC 등)이 값을 조금
        //    바꿔도 즉시 중단됐다. 사용자가 '느리게' 돌린 경우에만 중단하고,
        //    우리보다 빠르게 덮어쓴 경우는 따라잡기를 계속한다(어차피 목표에
        //    도달하면 아래 조건으로 끝난다).
        syncCatchUp.video.playbackRate < syncCatchUp.originalRate + 0.01
      ) {
        stopSyncCatchUp();
        return;
      }
      // 호버 중 실시간 지연을 보여줘 숫자가 줄어드는 게 보이게 한다.
      if (!document.hidden) {
        const btn = document.querySelector(`.${SYNC_BUTTON_CLASS}`);
        setSyncTooltip(btn, cur, { catching: true });
      }
      session.timer = window.setTimeout(loop, SYNC_CATCH_UP_CHECK_MS);
    };
    // 숨김 탭에서 멈추는 rAF에 배속 원복을 의존하지 않는다. 타이머가 지연돼도
    // 다음 실행에서 실제 경과 시간과 현재 지연으로 종료 여부를 판단한다.
    session.timer = window.setTimeout(loop, SYNC_CATCH_UP_CHECK_MS);
  }

  function stopSyncCatchUp() {
    syncResume = null; // 이어 하기는 버퍼 부족으로 멈춘 바로 그때만 다시 건다(armSyncResume)
    if (!syncCatchUp) return;
    diagEvent("catchup-stop");
    if (syncCatchUp.timer) window.clearTimeout(syncCatchUp.timer);
    if (syncCatchUp.onWaiting)
      syncCatchUp.video?.removeEventListener("waiting", syncCatchUp.onWaiting);
    // ⚠ 예전에는 '현재 배속 === SYNC_RATE' 일 때만 원복했다. 그런데 Video Speed
    //    Controller 같은 확장은 ratechange 를 듣고 값을 자기 것으로 덮어쓴다.
    //    그러면 이 조건이 거짓이 되어 원복을 건너뛰고 배속이 걸린 채 남았다.
    //    → '우리가 올린 배속보다 아직 빠른가'로 판단한다. 사용자가 우리보다 더
    //      느리게(또는 원래대로) 바꿨다면 그 의사를 존중해 건드리지 않는다.
    const cur = syncCatchUp.video.playbackRate;
    const back = syncCatchUp.originalRate || 1;
    if (Number.isFinite(cur) && cur > back + 0.01) {
      setPlaybackRate(syncCatchUp.core, syncCatchUp.video, back);
      // 다른 확장이 곧바로 되돌릴 수 있어 한 박자 뒤 한 번 더 시도한다.
      // (ratechange 핸들러가 우리 쓰기 이후에 도는 경우 대비)
      const core = syncCatchUp.core;
      const video = syncCatchUp.video;
      setTimeout(() => {
        if (syncCatchUp) return; // 그새 다시 따라잡기 시작했으면 손대지 않는다
        if (
          Number.isFinite(video.playbackRate) &&
          video.playbackRate > back + 0.01
        ) {
          setPlaybackRate(core, video, back);
        }
      }, 120);
    }
    syncIntendedRate = 0;
    syncCatchUp = null;
    releaseControlsVisible("sync"); // 따라잡기 끝 → 컨트롤 자동 숨김 복구
    updateSyncButtonState();
  }

  // 되감기/앞으로 버튼: 클릭 1회 + 꾹 누르면(pointerdown 유지) 연속 seek.
  let seekHoldTimer = 0;
  let seekHoldForward = false;
  function stopSeekHold() {
    if (seekHoldTimer) {
      // seekHoldTimer 는 처음엔 setTimeout(반복 시작 지연), 이후 setInterval 이다.
      // 둘 다 정리한다(브라우저 타이머 id 는 공유 공간이라 안전).
      clearTimeout(seekHoldTimer);
      clearInterval(seekHoldTimer);
      seekHoldTimer = 0;
    }
  }
  function doHeldSeek() {
    const btn = document.querySelector(
      `.${seekHoldForward ? FORWARD_BUTTON_CLASS : REWIND_BUTTON_CLASS}`,
    );
    // 해당 방향 끝(버튼 비활성)에 닿으면 반복 중단.
    if (!btn || btn.disabled) {
      stopSeekHold();
      updateSeekButtonsState();
      return;
    }
    seekBy(seekHoldForward);
    updateSeekButtonsState();
  }
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button !== 0) return; // 주 버튼만
      const rew = e.target.closest?.(`.${REWIND_BUTTON_CLASS}`);
      const fwd = e.target.closest?.(`.${FORWARD_BUTTON_CLASS}`);
      if (!rew && !fwd) return;
      const btn = rew || fwd;
      e.preventDefault();
      e.stopPropagation();
      if (btn.disabled) return;
      seekHoldForward = Boolean(fwd);
      stopSeekHold();
      doHeldSeek(); // 즉시 1회(누르는 즉시 반응)
      // 꾹 누르는 동안 반복. 첫 반복은 살짝 늦게(400ms) 시작해 단발 클릭과 구분,
      // 이후 SEEK_HOLD_INTERVAL_MS 간격.
      seekHoldTimer = window.setTimeout(() => {
        seekHoldTimer = window.setInterval(doHeldSeek, SEEK_HOLD_INTERVAL_MS);
      }, 400);
    },
    true,
  );
  // 버튼에서 손을 떼거나 벗어나면 반복 중단.
  document.addEventListener("pointerup", stopSeekHold, true);
  document.addEventListener("pointercancel", stopSeekHold, true);
  // 우리 버튼은 click 도 발생하지만, pointerdown 에서 이미 처리하므로 click 은 삼킨다
  // (중복 seek 방지). 치지직 기본 동작으로도 전파되지 않게 한다.
  document.addEventListener(
    "click",
    (e) => {
      const on =
        e.target.closest?.(`.${REWIND_BUTTON_CLASS}`) ||
        e.target.closest?.(`.${FORWARD_BUTTON_CLASS}`);
      if (!on) return;
      e.preventDefault();
      e.stopPropagation();
    },
    true,
  );

  // ── 방향키(←/→) = 라이브 설정 간격 / 다시보기 5초 이동 ────────────────────
  // 라이브는 되감기 바나 버튼이 보일 때, 다시보기는 전역 방향키 옵션이 켜졌을 때
  // 타이핑/방향키소비 UI(슬라이더 등)가 아니면 가로챈다. 플레이어에 포커스를 주려고
  // 영상을 클릭할 필요가 없으며, capture 단계에서 네이티브 seek 중복 발동을 막는다.

  // 입력/채팅/contentEditable에 포커스가 있으면 단축키 비활성.
  function isTypingTarget(t) {
    if (!t) return false;
    if (t.isContentEditable) return true;
    const tag = t.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
  }

  // 방향키를 '자체 조작'에 쓰는 요소에 포커스가 있으면 양보한다(슬라이더/라디오/탭 등).
  // 예: 볼륨/음량 슬라이더, 화질 라디오, 캐러셀 등. 이런 곳에선 우리가 가로채면 안 된다.
  function isArrowConsumingTarget(t) {
    if (!(t instanceof Element)) return false;
    const role = t.getAttribute?.("role");
    if (
      role === "slider" ||
      role === "radio" ||
      role === "radiogroup" ||
      role === "tab" ||
      role === "tablist" ||
      role === "listbox" ||
      role === "menu" ||
      role === "menubar" ||
      role === "spinbutton"
    )
      return true;
    // 치지직 자체 슬라이더/우리 슬라이더.
    if (t.closest?.("[class*='slider'], .pzp-ui-slider, [role='slider']"))
      return true;
    return false;
  }

  // 단축키를 받을 상황인가: 지원 페이지의 기능이 켜짐 + 타이핑/방향키소비 UI 아님.
  // 영상 아래·사이드바·헤더 등을 클릭해 포커스가 플레이어 밖으로 가도(마우스를 안
  // 움직여도) 방향키 seek 가 먹히도록, 포커스/포인터 위치 조건은 두지 않는다. 대신
  // 타이핑 중이거나 방향키를 자체로 쓰는 요소(슬라이더/라디오 등)일 때만 양보한다.
  function seekHotkeyAllowed(e) {
    const live = isLiveSeekPage();
    const vod = isVodSeekPage();
    if (!live && !vod) return false;
    if (live) {
      // 라이브는 되감기 바 또는 되감기·앞으로 버튼 중 하나라도 켜져 있으면 허용한다.
      const seekBarOn = liveSeekBarOn;
      const seekButtonsOn = !featureFlags.liveRewind;
      if (!seekBarOn && !seekButtonsOn) return false;
    } else if (!featureFlags.vodSeekButtons) {
      // '플레이어 포커스 없이 방향키 이동'·'이동 간격' 은 '되감기·앞으로 버튼' 의 하위 옵션이다. 상위를 끄면
      // 설정 화면에선 잠기지만 저장값은 켜진 채라, 상위를 함께 보지 않으면 계속 동작했다.
      return false;
    } else if (!featureFlags.vodGlobalArrowSeek) {
      // 치지직 방향키는 플레이어(.pzp-pc, tabindex 0)에 포커스가 있을 때만 5초 이동한다(2026-11-24 실측:
      // 포커스 없음·플레이어 밖 클릭·마우스만 올림은 이동 없음). 간격을 바꿨으면 그때만 가로채 같은 간격으로 맞춘다.
      if (vodSeekStepS === VOD_NATIVE_SEEK_STEP_S) return false;
      if (!document.activeElement?.closest?.(".pzp-pc")) return false;
    }
    if (isTypingTarget(e.target) || isTypingTarget(document.activeElement))
      return false;
    if (
      isArrowConsumingTarget(e.target) ||
      isArrowConsumingTarget(document.activeElement)
    )
      return false;
    if (!findPlayer()) return false; // 현재 페이지에 플레이어가 있을 때만
    return true;
  }

  // 방향키를 꾹 누르면(키 반복) 연속 되감기/앞으로. 다만 OS 키 반복 주기(수십 ms)마다
  // seek 하면 과도하니, SEEK_HOLD_INTERVAL_MS 간격으로 스로틀한다.
  const SEEK_HOLD_INTERVAL_MS = 130;
  let lastHeldSeekAt = 0;
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (!seekHotkeyAllowed(e)) return;
      // 키 반복(꾹 누름)이면 스로틀 간격을 지킨다. 첫 입력(repeat=false)은 항상 통과.
      if (e.repeat && Date.now() - lastHeldSeekAt < SEEK_HOLD_INTERVAL_MS) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      const w = getSeekWindow();
      if (!w) return;
      // 네이티브 seek와 중복되지 않도록 우리가 가로채 페이지별 간격으로 통일한다.
      e.preventDefault();
      e.stopImmediatePropagation();
      lastHeldSeekAt = Date.now();
      seekBy(e.key === "ArrowRight");
      updateSeekButtonsState();
    },
    true,
  );

  // 따라잡기 버튼 클릭 위임.
  document.addEventListener("click", (e) => {
    // 묶음 접기·펴기(메뉴는 닫지 않는다)
    const foldHead = e.target.closest?.(`#${SYNC_MENU_ID} [data-sync-fold]`);
    if (foldHead) {
      e.preventDefault();
      e.stopPropagation();
      toggleSyncMenuFold(foldHead);
      return;
    }
    // 시작·목표 지연 조절(메뉴는 닫지 않는다)
    const adjust = e.target.closest?.(`#${SYNC_MENU_ID} [data-sync-adjust]`);
    if (adjust) {
      e.preventDefault();
      e.stopPropagation();
      if (adjust.dataset.syncAdjust === "jump") adjustSyncJumpLatency(Number(adjust.dataset.delta));
      else adjustSyncCustom(adjust.dataset.syncAdjust, Number(adjust.dataset.delta));
      return;
    }
    // 지연이 클 때 배속 범위(메뉴는 닫지 않는다)
    const longRateItem = e.target.closest?.(`#${SYNC_MENU_ID} [data-sync-long-rate]`);
    if (longRateItem) {
      e.preventDefault();
      e.stopPropagation();
      setSyncLongRate(longRateItem.dataset.syncLongRate);
      return;
    }
    // 메뉴 항목 클릭(자동 토글)
    const menuItem = e.target.closest?.(`#${SYNC_MENU_ID} [data-sync-auto]`);
    if (menuItem) {
      e.preventDefault();
      e.stopPropagation();
      setAutoSync(!autoSyncEnabled);
      closeSyncMenu();
      return;
    }
    const channelItem = e.target.closest?.(
      `#${SYNC_MENU_ID} [data-sync-channel]`,
    );
    if (channelItem) {
      e.preventDefault();
      e.stopPropagation();
      setChannelAutoSync(channelItem.dataset.syncChannel);
      closeSyncMenu();
      return;
    }
    // 메뉴 바깥 클릭 → 닫기
    if (
      document.getElementById(SYNC_MENU_ID) &&
      !e.target.closest?.(`#${SYNC_MENU_ID}`)
    ) {
      closeSyncMenu();
    }
    const btn = e.target.closest?.(`.${SYNC_BUTTON_CLASS}`);
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    if (isSyncButtonLocked(btn)) return;
    // 정지(■) 모드: 자동 따라잡기 해제 전용(따라잡기 발동 아님).
    if (btn.classList.contains("is-stop") && !syncCatchUp) {
      // 이 채널만 켜 둔 경우는 이 채널 설정만 푼다(전체가 꺼져 있으면 '전체 따르기' 로 충분).
      if (channelAutoSyncMode() === "on") {
        setChannelAutoSync(autoSyncEnabled ? "off" : "inherit");
      } else {
        setAutoSync(false);
      }
      closeSyncMenu();
      return;
    }
    toggleSyncCatchUp();
  });

  // 우클릭 → 자동 따라잡기 토글 메뉴. 등록은 아래 ensureContextMenuHandlers 가
  // 믹서 버튼 것과 함께 처리한다(document 교체 시 재등록을 한곳에서 관리).

  // ── 최초 1회 조작 안내 ───────────────────────────────────────────────────
  // 좌/우클릭 동작이 바뀌었으므로(예전에는 클릭 = 패널) 버튼 옆에 한 번만 알려 준다.
  // 기존 사용자·신규 사용자 모두 대상이며, 한 번 보거나 버튼을 쓰면 다시 뜨지 않는다.
  const GESTURE_HINT_KEY = "cheeseMixerGestureHintSeen";
  const GESTURE_HINT_CLASS = "cheese-gesture-hint";
  let gestureHintShown = false;
  function dismissGestureHint(persist = true) {
    const hint = document.querySelector(
      `.${GESTURE_HINT_CLASS}[data-for="mixer"]`,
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
    if (document.querySelector(`.${GESTURE_HINT_CLASS}[data-for="mixer"]`))
      return;
    const host = btn.parentElement;
    if (!host) return;
    if (getComputedStyle(host).position === "static") {
      host.style.position = "relative";
    }
    const hint = document.createElement("div");
    hint.className = GESTURE_HINT_CLASS;
    hint.dataset.for = "mixer";
    hint.innerHTML =
      "<b>오디오 믹서</b>좌클릭 켜기·끄기 · 우클릭 설정 패널 · 휠 프리셋 전환";
    host.appendChild(hint);
    // 잠시 뒤 자동으로 사라진다(버튼을 쓰면 그때 바로 사라지고 다시 뜨지 않는다).
    setTimeout(() => hint.remove(), 6000);
  }

  // ── 버튼 위 휠: 프리셋 빠른 전환 ─────────────────────────────────────────
  // 내장 프리셋 + 커스텀 프리셋을 한 줄로 이어 휠로 넘긴다. 영상 위 휠 볼륨과는
  // 겹치지 않는다 — isOverVideoArea()가 button을 이미 제외하고 있다.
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
    // 목록에 없으면(삭제된 커스텀 등) 첫 항목부터 시작한다.
    const next =
      list[
        (((at < 0 ? 0 : at + direction) % list.length) + list.length) %
          list.length
      ];
    if (!next) return;
    if (next.custom) applyCustomPreset(next.key);
    else applyPreset(next.key);
    showPresetOsd(next.label);
  }

  // 버튼 위 휠로 게인만 조절(설정: 믹서 휠 동작 = gain). 슬라이더를 끌 때와 같은
  // 경로(handleSlider)를 타므로 저장·툴팁·패널 동기화가 모두 따라온다.
  // ⚠ 믹서가 꺼져 있으면 게인을 바꿔도 소리에 반영되지 않는다 → 안내만 띄운다.
  // quiet: 버튼 위 '게인 N%' 말풍선을 띄우지 않는다(게인 막대 위 % 툴팁이 같은 값을 보일 때).
  function nudgeGain(direction, { quiet = false } = {}) {
    if (!state.enabled) {
      showPresetOsd("믹서를 켜야 게인을 조절할 수 있습니다", 2000);
      return;
    }
    const next = quantizeGain(state.gain + direction * GAIN_STEP);
    if (next === state.gain) {
      // 이미 끝에 닿았으면 현재 값만 다시 보여 준다(무반응처럼 보이지 않게).
      if (!quiet) showPresetOsd(`게인 ${Math.round(state.gain * 100)}%`);
      return;
    }
    handleSlider("gain", next);
    if (!quiet) showPresetOsd(`게인 ${Math.round(next * 100)}%`);
  }

  // 프리셋 전환·안내 표시. 화면 가운데 OSD 대신 버튼 바로 위 말풍선으로 띄운다
  // (조작한 버튼 옆에 붙어야 무엇이 바뀌었는지 바로 읽힌다).
  const PRESET_TIP_CLASS = "cheese-button-tip";
  let presetTipTimer = 0;
  // ms: 프리셋 이름은 짧게, 설명 문구는 읽을 시간을 준다.
  function showPresetOsd(label, ms = 1200) {
    const btn = document.querySelector(`.${BUTTON_CLASS}`);
    const host = btn?.parentElement;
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
    // 말풍선이 떠 있는 동안에는 컨트롤 바가 자동 숨김되지 않게 잡아 둔다.
    keepControlsAlive(true);
    clearTimeout(presetTipTimer);
    presetTipTimer = setTimeout(() => {
      tip.classList.remove("is-on");
      keepControlsAlive(false);
    }, ms);
  }

  // 휠 조작 중 치지직이 컨트롤 바를 숨기면 버튼이 사라져 연속 전환이 끊긴다.
  // 재생바 호버 keep-alive와 같은 방식으로, 표시 중에는 클래스를 계속 붙여 둔다.
  let controlsKeepAlive = false;
  let controlsKeepAliveObserver = null;
  function keepControlsAlive(on) {
    // 말풍선 시간이 끝나도 재생 속도 버튼 위에 있으면 계속 붙잡는다.
    if (!on && speedControlHovered) return;
    const player = findPlayer();
    if (!player) return;
    controlsKeepAlive = on;
    if (!on) {
      controlsKeepAliveObserver?.disconnect();
      controlsKeepAliveObserver = null;
      // 붙잡는 동안 치지직이 숨기려던 것을 우리가 되살렸다면, 놓을 때 숨김까지 돌려준다.
      // 증상: 믹서 버튼 휠로 게인을 바꾼 직후('게인 n%' 말풍선이 떠 있는 동안) 마우스를 플레이어 밖으로 빼면
      //   재생바가 내려가지 않았다. 헤드리스 실측: 뺀 순간 치지직이 클래스를 떼고(823ms) 2ms 뒤 여기서 되붙였고,
      //   말풍선이 끝난 뒤 아무도 떼지 않았다. 치지직은 플레이어 위에서 포인터가 움직일 때만 숨김을 다시 돈다.
      //   (패널 붙잡기 releaseControlsVisible 과 같은 규칙: 되살린 뒤 플레이어 위에서 움직였으면 치지직에 맡긴다.)
      const restoredAt = controlsRestoredByUs.get(player);
      if (!restoredAt || playerPointerMovedAt > restoredAt) return;
      if (controlsHolders.size > 0 || seekBarHovered || seekBarDragging) return;
      controlsRestoredByUs.delete(player);
      player.classList.remove(CONTROLS_CLASS);
      return;
    }
    if (!player.classList.contains(CONTROLS_CLASS)) {
      controlsRestoredByUs.set(player, performance.now());
      player.classList.add(CONTROLS_CLASS);
    }
    if (controlsKeepAliveObserver) return;
    // 치지직이 클래스를 떼면 즉시 되붙인다(mousemove 합성으로는 먹지 않는다).
    controlsKeepAliveObserver = new MutationObserver(() => {
      if (!controlsKeepAlive) return;
      if (!player.classList.contains(CONTROLS_CLASS)) {
        controlsRestoredByUs.set(player, performance.now());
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
      // 게인 슬라이더 막대 위 휠은 '믹서 휠 동작' 설정과 상관없이 항상 게인(버튼 휠과 같은 단계).
      // 막대는 믹서를 켰을 때만 보이므로 꺼진 상태 안내는 뜨지 않는다.
      const gainBar = e.target.closest?.(`.${CONTROL_CLASS} [data-master-gain]`);
      const btn = gainBar ? null : e.target.closest?.(`.${BUTTON_CLASS}`);
      if (!gainBar && !btn) return;
      e.preventDefault();
      e.stopPropagation();
      // 네이티브 휠 볼륨도 document capture에 등록된다. stopPropagation만으로는 같은
      // 노드의 다음 리스너가 실행되므로, 믹서 버튼의 휠은 여기서 완전히 소비한다.
      e.stopImmediatePropagation();
      dismissGestureHint();
      const direction = e.deltaY < 0 ? 1 : -1; // 위로 = 올림
      if (gainBar) {
        // 게인 % 표시가 켜져 있으면 막대 위 % 툴팁이 같은 값을 보이므로 버튼 위 '게인 N%' 말풍선은 띄우지 않는다
        // (두 곳에 같은 값이 겹쳐 보였다). 꺼져 있으면 말풍선으로 알린다.
        const slider = gainBar.closest("[data-master-gain]") || gainBar;
        nudgeGain(direction, { quiet: gainPctOn });
        if (gainPctOn) showGainTooltip(slider);
      } else if (mixerWheelAction === "gain") nudgeGain(direction);
      else cyclePreset(-direction); // 프리셋은 위로 = 이전 항목(기존 동작)
    },
    { capture: true, passive: false },
  );

  // 믹서 버튼 우클릭 → 패널 열기(좌클릭은 즉시 on/off).
  // 실시간 따라잡기 버튼과 같은 방식: capture 단계에서 native 플레이어 컨텍스트
  // 메뉴를 먼저 차단한다.
  //
  // ⚠ 익명 함수로 한 번만 등록하지 않는다(등록 코드는 실행됐는데 실제 우클릭
  //   때 콜백이 돌지 않고, 활성 document 의 리스너 목록에도 없었다). 이 스크립트는
  //   masterEnabled() 의 await 뒤에 등록하므로, 그 사이 document 가 바뀌면(프레임
  //   재생성·bfcache 복원 등) 등록이 옛 document 에 남는다. 이름 있는 핸들러로 두고
  //   현재 document 에 없으면 다시 붙인다.
  function onMixerContextMenu(e) {
    const btn = e.target.closest?.(`.${BUTTON_CLASS}`);
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    dismissGestureHint();
    togglePanel();
  }
  function onSyncContextMenu(e) {
    const btn = e.target.closest?.(`.${SYNC_BUTTON_CLASS}`);
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    openSyncMenu(btn);
  }
  // ── 우클릭 동작이 없던 버튼(화질·스크린샷·스트림 정보·탭 음소거)의 작은 메뉴 ──
  // 버튼 이름 / 이 버튼 숨기기 / 플레이어 버튼 설정…. 일반 라이브·다시보기 플레이어에서만 연다.
  // 저장과 숨긴 뒤 안내는 content.js 가 맡는다. 댓글 타임스탬프는 content.js 가 만드는 버튼이라 그쪽에서 연다.
  const BUTTON_MENU_ID = "cheese-player-button-menu";
  const BUTTON_MENU_CLASS_KEYS = [
    [QUALITY_BUTTON_CLASS, "qualityButton"],
    [SCREENSHOT_BUTTON_CLASS, "screenshotButton"],
    [STATS_BUTTON_CLASS, "streamStats"],
    [TAB_MUTE_BUTTON_CLASS, "tabMute"],
  ];
  let disposeButtonMenu = null;
  function buttonMenuTarget(target) {
    for (const [cls, key] of BUTTON_MENU_CLASS_KEYS) {
      const btn = target?.closest?.(`.${cls}`);
      if (btn) return { btn, key };
    }
    return null;
  }
  function closeButtonMenu() {
    const dispose = disposeButtonMenu;
    disposeButtonMenu = null;
    document.getElementById(BUTTON_MENU_ID)?.remove();
    dispose?.();
  }
  function openButtonMenu(btn, key, keyboard = false) {
    closeButtonMenu();
    closeSyncMenu();
    closeQualityMenu();
    if (ui?.panel) closePanel();
    const root = getPanelRoot(btn) || findPlayer();
    if (!root) return;
    if (getComputedStyle(root).position === "static") root.style.position = "relative";
    const name = PlayerButtonMenu.BUTTONS[key].name;
    const menu = document.createElement("div");
    menu.id = BUTTON_MENU_ID;
    menu.className = "cheese-sync-menu cheese-button-menu";
    menu.setAttribute("role", "menu");
    menu.setAttribute("aria-label", `${name} 버튼`);
    menu.innerHTML =
      `<p class="cheese-sync-menu-label cheese-button-menu-name">${name}</p>` +
      PlayerButtonMenu.rowsHtml({ settings: true });
    PlayerButtonMenu.shield(menu);
    PlayerButtonMenu.bindRows(menu, key, { close: closeButtonMenu });
    root.appendChild(menu);
    const place = () => PlayerButtonMenu.place(menu, btn, root);
    place();
    disposeButtonMenu = PlayerButtonMenu.control(menu, {
      btn, root, keyboard, place,
      close: closeButtonMenu,
      keep: (el) => keepControlsVisible(el, "button-menu"),
      release: () => releaseControlsVisible("button-menu"),
    });
  }
  function onButtonMenuContextMenu(e) {
    const hit = PlayerButtonMenu.allowed() ? buttonMenuTarget(e.target) : null;
    if (!hit) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    openButtonMenu(hit.btn, hit.key, PlayerButtonMenu.isKeyboardContextMenu(e));
  }
  // 메뉴 키·Shift+F10: 초점이 버튼에 있을 때(맥에는 메뉴 키가 없어 브라우저가 우클릭 이벤트를 내지 않는다).
  function onButtonMenuKey(e) {
    if (e.repeat || !PlayerButtonMenu.isMenuKey(e) || !PlayerButtonMenu.allowed()) return;
    const hit = buttonMenuTarget(e.target);
    if (!hit) return;
    e.preventDefault();
    e.stopPropagation();
    openButtonMenu(hit.btn, hit.key, true);
  }

  // 같은 document 에 중복 등록되지 않도록 마지막으로 붙인 document 를 기억한다
  // (addEventListener 는 같은 함수+같은 옵션이면 무시하지만, document 가 바뀌었을
  //  때만 다시 붙이는 편이 의도가 분명하다).
  let ctxMenuBoundDoc = null;
  function ensureContextMenuHandlers() {
    if (ctxMenuBoundDoc === document) return;
    ctxMenuBoundDoc = document;
    document.addEventListener("contextmenu", onMixerContextMenu, true);
    document.addEventListener("contextmenu", onSyncContextMenu, true);
    document.addEventListener("contextmenu", onButtonMenuContextMenu, true);
    document.addEventListener("keydown", onButtonMenuKey, true);
  }
  ensureContextMenuHandlers();

  // 오른쪽 묶음에 놓인 우리 버튼의 말풍선이 플레이어 오른쪽 밖으로 잘리지 않게 한다(content.js 가 만든 버튼 포함).
  // 말풍선은 :hover 로 뜨므로 다음 프레임에 잰다.
  function onPlayerButtonTipShow(e) {
    const btn = e.target?.closest?.('.pzp-pc__bottom-buttons-right button[class*="cheese-"]');
    if (btn) requestAnimationFrame(() => PlayerButtonMenu.fitTip(btn));
  }
  document.addEventListener("pointerover", onPlayerButtonTipShow, { capture: true, passive: true });
  document.addEventListener("focusin", onPlayerButtonTipShow, true);

  // content.js 가 만드는 버튼(댓글 타임스탬프·내 채팅 기록·채팅 활성도·방장·매니저 채팅)은 클립 버튼 앞에 들어온다.
  // ⚠ 그때 이쪽 tick 은 이미 안정 상태라 정렬을 건너뛰어, 껐다 켠 버튼(숨기기 되돌리기 포함)이 설정한 자리로 가지 않고
  //   클립 버튼 앞에 남았다. 넣은 직후 알림을 받아 바로 정렬한다(같은 작업 안이라 자리가 튀어 보이지 않는다).
  document.addEventListener("cheese-player-button-inserted", () => arrangePlayerButtons());

  function openSyncMenu(btn) {
    closeSyncMenu();
    const root = getPanelRoot(btn) || findPlayer();
    if (!root) return;
    if (getComputedStyle(root).position === "static") {
      root.style.position = "relative";
    }
    const menu = document.createElement("div");
    menu.id = SYNC_MENU_ID;
    menu.className = "cheese-sync-menu";
    menu.setAttribute("role", "menu");
    // 전체 설정 + (라이브 채널이면) 이 채널만의 설정. 채널 설정이 전체보다 앞선다.
    const channelMode = channelAutoSyncMode();
    const channelItems = syncChannelId()
      ? `<p class="cheese-sync-menu-label">이 채널</p>` +
        [
          ["inherit", `전체 설정 따르기 (${autoSyncEnabled ? "켜짐" : "꺼짐"})`],
          ["on", "이 채널은 항상 켜기"],
          ["off", "이 채널은 항상 끄기"],
        ]
          .map(
            ([mode, label]) =>
              `<button type="button" class="cheese-sync-menu-item" data-sync-channel="${mode}" role="menuitemradio" aria-checked="${channelMode === mode}">` +
              `<span class="cheese-sync-menu-check" aria-hidden="true">${channelMode === mode ? "●" : ""}</span>` +
              `<span>${label}</span></button>`,
          )
          .join("")
      : "";
    const adaptNote = syncAdaptBoost
      ? `<br>버퍼링이 있어 이 방송은 ${syncAdaptBoost}초 늦춰 ${syncEnableS()}초 → ${syncTargetS()}초로 따라잡습니다. 5분 동안 버퍼링이 없으면 0.5초씩 되돌립니다.`
      : "";
    const skipNote = syncSkipMode
      ? "<br>배속 중 끊겨 이 방송은 받아 둔 구간 안에서 건너뛰어 따라잡습니다."
      : "";
    // 시작·목표 지연을 바로 바꾼다(설정 화면까지 가지 않게). 바꾸면 민감도가 '커스텀' 으로 저장된다.
    const presetName = { low: "낮음", normal: "보통", high: "높음", custom: "커스텀" }[syncPresetKey] || "";
    const adjustRow = (field, label, value, step = SYNC_ADJUST_STEP_S) =>
      `<div class="cheese-sync-adjust-row">` +
      `<span class="cheese-sync-adjust-name">${label}</span>` +
      `<button type="button" class="cheese-sync-adjust-btn" data-sync-adjust="${field}" data-delta="-${step}" aria-label="${label} ${step}초 줄이기">−</button>` +
      `<span class="cheese-sync-adjust-value" data-sync-adjust-value="${field}">${formatSyncSeconds(value)}</span>` +
      `<button type="button" class="cheese-sync-adjust-btn" data-sync-adjust="${field}" data-delta="${step}" aria-label="${label} ${step}초 늘리기">+</button>` +
      `</div>`;
    // 접는 묶음. 머리줄에 지금 값을 함께 보여 접어 두어도 상태를 안다. 저장한 적이 없으면 펼쳐 그린 뒤
    // 플레이어에 다 들어가지 않을 때 아래에서 접는다(applySyncMenuDefaultFold).
    const foldSection = (key, label, summary, body) => {
      const open = syncMenuFold[key] !== false;
      return (
        `<div class="cheese-sync-fold" data-sync-fold-section="${key}">` +
        `<button type="button" class="cheese-sync-fold-head" data-sync-fold="${key}" aria-expanded="${open}">` +
        `<svg class="cheese-sync-fold-chevron" viewBox="0 0 10 10" aria-hidden="true"><path d="M3.5 1.8 6.7 5 3.5 8.2"/></svg>` +
        `<span class="cheese-sync-fold-name">${label}</span>` +
        `<span class="cheese-sync-fold-summary">${summary}</span></button>` +
        `<div class="cheese-sync-fold-body"${open ? "" : " hidden"}>${body}</div></div>`
      );
    };
    const adjustItems = foldSection(
      "custom",
      "따라잡기 기준",
      `${presetName ? `${presetName} · ` : ""}${formatSyncSeconds(syncCfg.enable).replace("초", "")}→${formatSyncSeconds(syncCfg.target)}`,
      adjustRow("enable", "시작 지연", syncCfg.enable) +
        adjustRow("target", "목표 지연", syncCfg.target) +
        `<p class="cheese-sync-menu-hint cheese-sync-adjust-hint">바꾸면 민감도가 ‘커스텀’으로 저장됩니다.</p>`,
    );
    // 지연이 클 때(즉시 이동 기준 이상): 기준 조절 + 배속을 쓸 범위(한 줄 세 칸). 즉시 이동 방식이면 늘 이동이라 뺀다.
    const jumpFloored = syncJumpLatencyS() > syncJumpCfgS;
    const longRateModes = [
      ["off", "바로 이동", "라이브로 바로 이동"],
      ["manual", "버튼만 배속", "따라잡기 버튼·Shift+F 는 끝까지 배속으로"],
      ["all", "자동도 배속", "버튼과 자동 따라잡기 모두 끝까지 배속으로"],
    ];
    const longRateName = longRateModes.find(([mode]) => mode === syncLongRate)?.[1] || "";
    const longRateItems =
      SYNC_MODE === "jump"
        ? ""
        : foldSection(
          "long",
          "지연이 클 때",
          `${formatSyncSeconds(syncJumpLatencyS())} · ${longRateName}`,
          adjustRow("jump", "즉시 이동 기준", syncJumpCfgS, SYNC_JUMP_ADJUST_STEP_S) +
            (jumpFloored
              ? `<p class="cheese-sync-menu-hint cheese-sync-adjust-hint">시작 지연 + 4초인 ${formatSyncSeconds(syncJumpLatencyS())}가 적용됩니다.</p>`
              : "") +
            `<div class="cheese-sync-seg" role="radiogroup" aria-label="즉시 이동 기준 이상일 때">` +
            longRateModes
              .map(
                ([mode, label, title]) =>
                  `<button type="button" class="cheese-sync-seg-btn" data-sync-long-rate="${mode}" role="radio" aria-checked="${syncLongRate === mode}" title="${title}">${label}</button>`,
              )
              .join("") +
            `</div>`,
        );
    menu.innerHTML = `
      <button type="button" class="cheese-sync-menu-item" data-sync-auto role="menuitemcheckbox" aria-checked="${autoSyncEnabled}">
        <span class="cheese-sync-menu-check" aria-hidden="true">${autoSyncEnabled ? "✓" : ""}</span>
        <span>모든 방송 자동 따라잡기</span>
      </button>
      ${channelItems}
      ${adjustItems}
      ${longRateItems}
      <p class="cheese-sync-menu-hint">지연이 ${syncEnableS()}초를 넘으면 자동으로 따라잡습니다.<br>타임머신으로 과거를 볼 땐 자동 따라잡기를 멈춥니다.${adaptNote}${skipNote}</p>
      ${PlayerButtonMenu.allowed() ? `<div class="cheese-button-hide-foot">${PlayerButtonMenu.rowsHtml()}</div>` : ""}`;
    PlayerButtonMenu.shield(menu, { click: false }); // 항목 누르기는 문서 위임으로 처리한다
    PlayerButtonMenu.bindRows(menu, "liveSync", { active: autoSyncActive, close: closeSyncMenu });
    root.appendChild(menu);
    // 버튼 위쪽에 배치(재생바 위로 뜨도록). 아이콘 오른쪽 끝 기준에서 조금 더
    // 오른쪽(-12px)·살짝 더 위(+14px)로.
    const rootRect = root.getBoundingClientRect();
    const btnRect = btn.getBoundingClientRect();
    const bottom = rootRect.bottom - btnRect.top + 14;
    menu.style.bottom = `${bottom}px`;
    // 항목이 늘어 작은 플레이어에서는 위로 넘친다 → 플레이어 안에 맞추고 나머지는 스크롤.
    menu.style.maxHeight = `${Math.max(160, root.clientHeight - bottom - 8)}px`;
    applySyncMenuDefaultFold(menu);
    let right = rootRect.right - btnRect.right - 100;
    right = Math.max(
      8,
      Math.min(right, root.clientWidth - menu.offsetWidth - 8),
    );
    menu.style.right = `${right}px`;
    keepControlsVisible(root, "sync-menu");
  }

  function setSyncMenuFoldOpen(menu, key, open) {
    const head = menu.querySelector?.(`[data-sync-fold="${key}"]`);
    const body = head?.nextElementSibling;
    if (!head || !body) return;
    head.setAttribute("aria-expanded", String(open));
    body.hidden = !open;
  }

  // 접고 편 적이 없는 묶음은 메뉴가 플레이어에 다 들어가지 않을 때만 접는다(위 묶음부터).
  function applySyncMenuDefaultFold(menu) {
    for (const key of ["custom", "long"]) {
      if (!(menu.scrollHeight > menu.clientHeight)) return;
      if (typeof syncMenuFold[key] === "boolean") continue;
      setSyncMenuFoldOpen(menu, key, false);
    }
  }

  // 머리줄을 누르면 그 자리에서 접고 펴고(다시 그리지 않아 스크롤 위치 유지), 상태를 저장한다.
  function toggleSyncMenuFold(head) {
    const key = head.dataset.syncFold;
    if (key !== "custom" && key !== "long") return;
    const open = head.getAttribute("aria-expanded") !== "true";
    const menu = document.getElementById(SYNC_MENU_ID);
    if (menu) setSyncMenuFoldOpen(menu, key, open);
    syncMenuFold = { ...syncMenuFold, [key]: open };
    window.postMessage(
      { source: "cheese-audio-mixer", type: "save-sync-menu-fold", fold: syncMenuFold },
      BRIDGE_ORIGIN,
    );
  }

  function formatSyncSeconds(value) {
    return `${Number(value).toFixed(1).replace(/\.0$/, "")}초`;
  }

  // 우클릭 메뉴의 시작·목표 지연 조절. 지금 기준(이 방송에서 늦춘 값 제외)에서 한 단계 바꿔 커스텀으로
  // 적용·저장한다. 시작은 목표보다 0.5초 이상 크게 유지한다(줄이는 쪽이 상대를 함께 민다).
  function adjustSyncCustom(field, delta) {
    if (field !== "enable" && field !== "target") return;
    if (!Number.isFinite(delta) || delta === 0) return;
    const round = (v) => Math.round(v / SYNC_ADJUST_STEP_S) * SYNC_ADJUST_STEP_S;
    let enable = syncCfg.enable;
    let target = syncCfg.target;
    if (field === "enable") {
      enable = Math.min(SYNC_CUSTOM_ENABLE_MAX_S, Math.max(2, round(enable + delta)));
      if (enable - target < 0.5) target = Math.max(1, enable - 0.5);
    } else {
      target = Math.min(SYNC_CUSTOM_TARGET_MAX_S, Math.max(1, round(target + delta)));
      if (enable - target < 0.5) enable = Math.min(SYNC_CUSTOM_ENABLE_MAX_S, target + 0.5);
    }
    const next = normalizeSyncCustom({ enable, target });
    applySyncPreset("custom", next);
    window.postMessage(
      { source: "cheese-audio-mixer", type: "save-sync-custom", custom: next },
      BRIDGE_ORIGIN,
    );
    reopenSyncMenu();
  }

  // 우클릭 메뉴의 즉시 이동 기준 조절. 1초 단위로 바꿔 적용·저장한다.
  function adjustSyncJumpLatency(delta) {
    if (!Number.isFinite(delta) || delta === 0) return;
    const next = normalizeSyncJumpLatency(syncJumpCfgS + delta);
    if (next === syncJumpCfgS) return;
    applySyncLongRate(syncLongRate, next);
    window.postMessage(
      { source: "cheese-audio-mixer", type: "save-sync-long-rate", mode: syncLongRate, jumpLatency: next },
      BRIDGE_ORIGIN,
    );
    reopenSyncMenu();
  }

  function setSyncLongRate(mode) {
    applySyncLongRate(mode, syncJumpCfgS);
    window.postMessage(
      { source: "cheese-audio-mixer", type: "save-sync-long-rate", mode: syncLongRate, jumpLatency: syncJumpCfgS },
      BRIDGE_ORIGIN,
    );
    reopenSyncMenu();
  }

  // 값을 바꾼 뒤 메뉴를 같은 자리에 다시 그린다(열려 있을 때만). 스크롤 위치도 그대로 둔다.
  function reopenSyncMenu() {
    const btn = document.querySelector(`.${SYNC_BUTTON_CLASS}`);
    const menu = document.getElementById(SYNC_MENU_ID);
    if (!btn || !menu) return;
    const scrollTop = menu.scrollTop || 0;
    openSyncMenu(btn);
    const next = document.getElementById(SYNC_MENU_ID);
    if (next && scrollTop) next.scrollTop = scrollTop;
  }

  function closeSyncMenu() {
    document.getElementById(SYNC_MENU_ID)?.remove();
    releaseControlsVisible("sync-menu");
  }

  // ── 부트스트랩 ────────────────────────────────────────────────────────────
  // ── 음량 슬라이더 % 툴팁 ───────────────────────────────────────────────────
  // 치지직 native 볼륨 슬라이더에 현재 음량 %를 보여주는 툴팁을 얹는다. 슬라이더의
  // aria-valuenow가 드래그 중 갱신되므로 그 값을 읽어 표시한다(믹서 on/off 무관, 항상).
  let volumeTooltipHideTimer = 0;

  function findNativeVolumeSlider(player = findPlayer()) {
    if (!player) return null;
    // 우리 마스터 게인 슬라이더(data-master-gain)는 제외하고 native만 찾는다.
    const sliders = player.querySelectorAll(".pzp-pc__volume-slider");
    for (const s of sliders) {
      if (s.hasAttribute("data-master-gain")) continue;
      if (s.closest(`.${CONTROL_CLASS}`)) continue;
      return s;
    }
    return null;
  }

  function volumePercentOf(slider) {
    const video = videoOfEventTarget(slider) || findVideo();
    const pending = nativeWheelVolumeStateOf(video);
    // video.volume 반영 직후 native aria-valuenow는 한 프레임 이상 이전 값에 머물 수
    // 있다. 그 짧은 동안에는 휠 처리에서 확정한 표시값을 그대로 공유한다.
    if (pending) return pending.percent;
    if (video?.muted) return 0;
    const percent = nativeSliderPercent(slider);
    return Number.isFinite(percent) ? Math.round(percent) : 0;
  }

  // ── 볼륨 슬라이더 % 툴팁(위임 방식) ────────────────────────────────────────
  // native 볼륨 슬라이더는 평소 폭 0(접힘)이라 슬라이더에 직접 리스너를 붙이면
  // 마우스가 못 올라가 툴팁이 간헐적으로 안 떴다(버그). 그래서 **볼륨 컨트롤 래퍼
  // (.pzp-pc__volume-control, 음소거 버튼 포함이라 크기 안정)** 위 이벤트를
  // document 위임으로 받고, 툴팁/MutationObserver는 ensureVolumeTooltip이 래퍼에
  // 멱등 보장한다(슬라이더 재생성과 무관하게 항상 동작).
  let volumeTooltipHovering = false; // 마우스가 볼륨 컨트롤 위에 있는지
  let nativeVolumeOsdSlider = null;
  let nativeVolumeOsdPointerId = null;
  let nativeVolumeOsdUntil = 0;
  const NATIVE_WHEEL_CONTROLS_HOLDER = "native-wheel-volume";
  let nativeWheelControlsReleaseTimer = 0;
  // 휠 볼륨으로 컨트롤을 잡아 둔 플레이어(이탈 감시 대상). 하나만 추적한다.
  let nativeWheelControlsPlayer = null;

  function eventTargetElement(target) {
    return target instanceof Element
      ? target
      : target?.parentElement instanceof Element
        ? target.parentElement
        : null;
  }

  // 문서의 첫 플레이어가 아니라 이벤트가 실제로 발생한 플레이어를 찾는다. 광고·PIP·
  // 재생 준비용 플레이어가 함께 있으면 findPlayer()는 다른 루트를 반환할 수 있다.
  function playerOfEventTarget(target) {
    const el = eventTargetElement(target);
    if (!el) return null;
    const own = el.closest(".pzp-pc, .webplayer-internal-core");
    if (own) return own;
    const fallback = findPlayer();
    return fallback?.contains(el) ? fallback : null;
  }

  function videoOfEventTarget(target) {
    const el = eventTargetElement(target);
    if (el instanceof HTMLVideoElement) return el;
    const player = playerOfEventTarget(el);
    if (!player) return null;
    const videos = [...player.querySelectorAll("video")];
    if (!videos.length) return null;
    // 같은 플레이어 안에도 광고/교체 전 video가 잠깐 공존할 수 있다. 화면에 보이는
    // 영상 중 면적이 가장 큰 것을 현재 조작 대상으로 삼는다.
    const visible = videos
      .filter((video) => {
        if (!video.isConnected || video.ended) return false;
        const rect = video.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return false;
        const style = getComputedStyle(video);
        return style.display !== "none" && style.visibility !== "hidden";
      })
      .sort((a, b) => {
        const ar = a.getBoundingClientRect();
        const br = b.getBoundingClientRect();
        return br.width * br.height - ar.width * ar.height;
      });
    return visible[0] || videos.find((video) => !video.ended) || videos[0];
  }

  // 우리 게인 컨트롤이 아닌 native 볼륨 컨트롤 래퍼를 찾는다(이벤트 target 기준).
  function nativeVolumeWrapOf(target) {
    // document 위임(capture)으로 모든 pointer/wheel/key 이벤트에서 불린다. target이
    // Element가 아니거나(문서/텍스트노드) closest가 없을 수 있어 전부 방어한다 —
    // 여기서 throw하면 capture 리스너가 깨져 다른 동작까지 영향을 준다.
    const el = eventTargetElement(target);
    const wrap =
      el?.closest?.(".pzp-pc__volume-control, .pzp-pc-volume-control") || null;
    if (!wrap || wrap.classList?.contains?.(CONTROL_CLASS)) return null;
    const player = playerOfEventTarget(wrap);
    if (!player) return null;
    return wrap;
  }

  function volumeTipOf(wrap) {
    return (
      wrap?.querySelector?.(
        `.${VOLUME_TOOLTIP_CLASS}:not(.cheese-gain-tooltip)`,
      ) || null
    );
  }
  function sliderOf(wrap) {
    return (
      wrap?.querySelector?.(".pzp-pc__volume-slider:not([data-master-gain])") ||
      null
    );
  }

  function nativeVolumeSliderOfTarget(target) {
    const el = eventTargetElement(target);
    const slider = el?.closest?.(
      ".pzp-pc__volume-slider:not([data-master-gain])",
    );
    if (!slider || slider.closest(`.${CONTROL_CLASS}`)) return null;
    return playerOfEventTarget(slider) ? slider : null;
  }

  function armNativeVolumeOsd(slider, duration = Infinity) {
    if (!slider) return;
    nativeVolumeOsdSlider = slider;
    nativeVolumeOsdUntil =
      duration === Infinity ? Infinity : Date.now() + duration;
  }

  function disarmNativeVolumeOsd() {
    nativeVolumeOsdSlider = null;
    nativeVolumeOsdPointerId = null;
    nativeVolumeOsdUntil = 0;
  }

  function showNativeVolumeSliderOsd(slider, previousPct, currentPct) {
    if (
      slider !== nativeVolumeOsdSlider ||
      Date.now() > nativeVolumeOsdUntil ||
      currentPct === previousPct
    )
      return;
    const video = videoOfEventTarget(slider) || findVideo();
    const muted = Boolean(video?.muted) || currentPct === 0;
    showActionOverlay(
      muted ? "mute" : currentPct > previousPct ? "volUp" : "volDown",
      `${currentPct}%`,
      "volume",
    );
  }

  function setVolumeTooltipText(wrap, percent) {
    const tip = volumeTipOf(wrap);
    const slider = sliderOf(wrap);
    if (!tip || !slider) return;
    const value = Number.isFinite(percent)
      ? Math.min(100, Math.max(0, Math.round(percent)))
      : volumePercentOf(slider);
    const next = `${value}%`;
    if (tip.textContent !== next) tip.textContent = next;
  }

  // 볼륨 아이콘(음소거 버튼) 위에서는 치지직 말풍선('음소거 (m)')과 우리 % 툴팁이 겹쳤다(헤드리스 실측).
  // 아이콘 위에서는 우리 툴팁을 숨기고, 치지직 말풍선 뒤에 % 를 붙인다. 글자는 플레이어가 음소거 상태에 따라
  // 바꾸므로 건드리지 않고 속성 + CSS ::after(' · 30%')로만 붙인다.
  function isVolumeIconTarget(target) {
    return Boolean(eventTargetElement(target)?.closest?.(".pzp-pc__volume-button"));
  }
  function syncVolumeButtonTip(wrap) {
    const tip = wrap?.querySelector?.(".pzp-pc__volume-button .pzp-button__tooltip");
    const slider = sliderOf(wrap);
    if (!tip) return;
    if (!volumePctOn || !slider) {
      tip.removeAttribute("data-cheese-vol-pct");
      return;
    }
    const next = `${volumePercentOf(slider)}%`;
    if (tip.getAttribute("data-cheese-vol-pct") !== next) tip.setAttribute("data-cheese-vol-pct", next);
  }
  // '휠로 볼륨'으로 아이콘 위에서 조절하면 슬라이더 위 % 툴팁(flashVolumeTooltip)이 뜨는데, 아이콘 호버로 떠 있는
  // 치지직 말풍선('음소거 (m) · 30%')과 겹쳤다. 조절 중(우리 툴팁이 보이는 동안)에는 그 말풍선을 숨긴다.
  // 치지직 요소는 속성만 달고 CSS 로 숨긴다. 우리 툴팁이 사라질 때 같이 뗀다.
  let volumeButtonTipWheelHidden = null;
  function setVolumeButtonTipWheelHidden(wrap, on) {
    const tip = on ? wrap?.querySelector?.(".pzp-pc__volume-button .pzp-button__tooltip") || null : null;
    if (volumeButtonTipWheelHidden && volumeButtonTipWheelHidden !== tip) {
      volumeButtonTipWheelHidden.removeAttribute("data-cheese-vol-wheel");
    }
    volumeButtonTipWheelHidden = tip;
    if (tip && !tip.hasAttribute("data-cheese-vol-wheel")) tip.setAttribute("data-cheese-vol-wheel", "");
  }
  function hideVolumeTooltipNow(wrap) {
    const tip = volumeTipOf(wrap);
    if (volumeTooltipHideTimer) {
      clearTimeout(volumeTooltipHideTimer);
      volumeTooltipHideTimer = 0;
    }
    tip?.classList.remove("is-visible");
    setVolumeButtonTipWheelHidden(null, false);
  }

  // 이미 보이는 중이면 is-visible 재부여 안 함(transform transition 재시작 방지=떨림).
  function showVolumeTooltip(wrap, percent) {
    const tip = volumeTipOf(wrap);
    if (!tip) return;
    if (!volumePctOn) {
      // 표시 끔 → 떠 있으면 즉시 숨기고 종료.
      tip.classList.remove("is-visible");
      setVolumeButtonTipWheelHidden(null, false);
      return;
    }
    setVolumeTooltipText(wrap, percent);
    if (!tip.classList.contains("is-visible")) tip.classList.add("is-visible");
    scheduleVolumeTooltipHide(tip);
  }

  function scheduleVolumeTooltipHide(tip) {
    if (volumeTooltipHideTimer) {
      clearTimeout(volumeTooltipHideTimer);
      volumeTooltipHideTimer = 0;
    }
    if (volumeTooltipHovering) return; // 호버 중엔 숨기지 않음
    volumeTooltipHideTimer = setTimeout(() => {
      tip.classList.remove("is-visible");
      volumeTooltipHideTimer = 0;
      setVolumeButtonTipWheelHidden(null, false);
    }, VOLUME_TOOLTIP_HIDE_MS);
  }

  // 툴팁 span + aria-valuenow 옵저버를 native 볼륨 래퍼에 멱등 보장.
  function ensureVolumeTooltip(sliderHint) {
    const slider = sliderHint || findNativeVolumeSlider();
    if (!slider) return;
    const anchor = slider.closest(".pzp-pc__volume-control") || slider;
    if (anchor.dataset.cheeseVolTip === "1" && volumeTipOf(anchor)) return;
    anchor.dataset.cheeseVolTip = "1";
    // 래퍼에 절대배치(슬라이더는 폭 0이고 native 툴팁에 밀려 출렁이므로 래퍼 기준).
    if (getComputedStyle(anchor).position === "static") {
      anchor.style.position = "relative";
    }
    let tip = volumeTipOf(anchor);
    if (!tip) {
      tip = document.createElement("span");
      tip.className = VOLUME_TOOLTIP_CLASS;
      anchor.appendChild(tip);
    }
    // aria-valuenow가 바뀌는 동안 툴팁 텍스트를 갱신하고, 사용자가 슬라이더를
    // 조작 중인 경우에만 OSD를 표시한다.
    let previousPct = volumePercentOf(slider);
    const obs = new MutationObserver(() => {
      if (tip.classList.contains("is-visible")) setVolumeTooltipText(anchor);
      syncVolumeButtonTip(anchor);
      const currentPct = volumePercentOf(slider);
      showNativeVolumeSliderOsd(slider, previousPct, currentPct);
      previousPct = currentPct;
    });
    obs.observe(slider, {
      attributes: true,
      attributeFilter: ["aria-valuenow"],
    });
  }

  // ── document 위임 리스너(1회 등록) ──────────────────────────────────────────
  function onVolumePointerOver(e) {
    const wrap = nativeVolumeWrapOf(e.target);
    if (!wrap) return;
    ensureVolumeTooltip();
    if (isVolumeIconTarget(e.target)) {
      // 아이콘 위: 치지직 말풍선에 % 를 붙이고 우리 툴팁은 숨긴다(슬라이더로 옮기면 다시 보인다).
      volumeTooltipHovering = false;
      syncVolumeButtonTip(wrap);
      hideVolumeTooltipNow(wrap);
      return;
    }
    volumeTooltipHovering = true;
    showVolumeTooltip(wrap);
  }
  function onVolumePointerOut(e) {
    const wrap = nativeVolumeWrapOf(e.target);
    if (!wrap) return;
    // 같은 래퍼 안으로의 이동은 무시(여전히 호버 중).
    if (e.relatedTarget && wrap.contains(e.relatedTarget)) return;
    volumeTooltipHovering = false;
    scheduleVolumeTooltipHide(volumeTipOf(wrap));
  }
  function onVolumePointerMove(e) {
    if (!e.buttons) return; // 드래그 중에만 텍스트 갱신
    const wrap = nativeVolumeWrapOf(e.target);
    if (wrap) setVolumeTooltipText(wrap);
  }
  function onVolumePointerDown(e) {
    const slider = nativeVolumeSliderOfTarget(e.target);
    if (!slider) return;
    ensureVolumeTooltip(slider);
    nativeVolumeOsdPointerId = e.pointerId;
    armNativeVolumeOsd(slider);
  }
  function onVolumePointerEnd(e) {
    if (
      nativeVolumeOsdPointerId == null ||
      (e?.pointerId != null && e.pointerId !== nativeVolumeOsdPointerId)
    )
      return;
    nativeVolumeOsdPointerId = null;
    nativeVolumeOsdUntil = Date.now() + 250;
  }
  function onVolumeWheelOrKey(e) {
    const wrap = nativeVolumeWrapOf(e.target);
    if (!wrap) return;
    ensureVolumeTooltip();
    // 아이콘 위에서는 치지직 말풍선의 % 가 aria-valuenow 감시로 바뀐다.
    if (isVolumeIconTarget(e.target)) syncVolumeButtonTip(wrap);
    else showVolumeTooltip(wrap);
    const slider = nativeVolumeSliderOfTarget(e.target);
    if (slider) armNativeVolumeOsd(slider, 500);
  }

  // ── 영상 위 마우스 휠로 볼륨 조절(전역 옵션, 기본 OFF) ──────────────────────
  // 조절 간격(한 틱당 변화량)은 wheelVolumeStep(설정, 1~10% → 0.01~0.10).
  // 이벤트 target 이 플레이어 영상 영역 안인지(볼륨 컨트롤/설정 패널 등 UI 위는 제외).
  function isOverVideoArea(target) {
    const el = eventTargetElement(target);
    if (!el) return null;
    const player = playerOfEventTarget(el);
    if (!player) return null;
    // 컨트롤/설정/볼륨 등 상호작용 UI 위에서는 페이지 기본 동작을 방해하지 않는다.
    // [class*='pzp-pc__control']은 최근 플레이어에서 영상 위 전체 오버레이까지 잡을 수
    // 있어 제외한다. 실제 컨트롤 바와 상호작용 요소만 좁게 거른다.
    if (
      el.closest(
        ".pzp-pc__volume-control, .pzp-pc-volume-control, .pzp-pc__bottom, [class*='setting'], button, a, input, select, textarea, [role='slider'], [role='menu'], [role='dialog']",
      )
    ) {
      return null;
    }
    // 영상 영역(.pzp-pc__video) 우선, 없으면 플레이어 루트 안이면 허용.
    return el.closest(".pzp-pc__video") || player;
  }
  // 볼륨 버튼(스피커 아이콘)과 그 옆 슬라이더를 감싸는 영역. 여기 위에서의 휠은
  // 'button' 범위일 때만 볼륨 조절로 쓴다.
  // ⚠ isOverVideoArea 는 .pzp-pc__volume-control 을 일부러 제외하므로 그쪽과 겹치지
  //   않는다. 두 판정은 배타적이다.
  // ⚠ 직접 판정하지 않고 nativeVolumeWrapOf 를 그대로 쓴다. 우리 믹서 래퍼도
  //   native 와 같은 pzp-pc__volume-control 클래스를 달고 있어서(native CSS 재사용),
  //   클래스만 보면 믹서 버튼·게인 슬라이더까지 '볼륨 컨트롤'로 잡힌다. 그 구분은
  //   볼륨 툴팁이 이미 검증된 방식으로 하고 있으므로 같은 함수를 공유한다.
  function isOverVolumeControl(target) {
    const el = eventTargetElement(target);
    if (!el || !playerOfEventTarget(el)) return false;
    // 믹서 래퍼는 native CSS를 재사용하려고 동일한 volume-control/button 클래스를
    // 가진다. 보조 버튼 판정보다 먼저 제외하지 않으면 프리셋 전환과 native 볼륨이
    // 한 번의 휠 입력에 함께 실행된다.
    if (el.closest(`.${CONTROL_CLASS}`)) return false;
    if (nativeVolumeWrapOf(el)) return true;
    // 래퍼 클래스가 바뀐 배치에서도 스피커 버튼 자체는 안정 클래스/접근성 이름으로
    // 식별한다.
    return !!el.closest(
      ".pzp-pc__volume-button, .pzp-pc-volume-button, button[aria-label*='음소거'], button[aria-label*='볼륨'], button[aria-label*='소리']",
    );
  }
  // 지금 설정에서 이 지점의 휠을 볼륨 조절로 쓸지.
  function wheelVolumeTargetOk(target) {
    const overVideo = wheelVolumeScope !== "button" && isOverVideoArea(target);
    if (overVideo) return true;
    return wheelVolumeScope !== "video" && !!isOverVolumeControl(target);
  }
  // 휠 볼륨으로 잡아 둔 컨트롤을 놓는다. 포인터가 플레이어를 완전히 벗어났고
  // 다른 유지 사유가 없다면, 우리가 되살려 둔 컨트롤 클래스까지 정리한다.
  //
  // ⚠ 이게 없으면: 휠 직후 빠르게 플레이어 밖으로 나가면 치지직이 컨트롤을
  //   지우려 한 것을 우리 observer 가 되살리고, 850ms 뒤 holder 만 풀려
  //   클래스는 그대로 남는다. 그때는 포인터가 이미 밖이라 새 leave 가 오지
  //   않아 하단 컨트롤과 되감기 바가 계속 떠 있게 된다(실측으로 재현).
  // ⚠ 다른 holder(믹서·스트림 정보·따라잡기·바 호버)가 남아 있으면 클래스를
  //   건드리지 않는다. 그쪽이 계속 컨트롤을 원하고 있다.
  function releaseNativeWheelControls(player) {
    if (nativeWheelControlsReleaseTimer) {
      clearTimeout(nativeWheelControlsReleaseTimer);
      nativeWheelControlsReleaseTimer = 0;
    }
    if (!controlsHolders.has(NATIVE_WHEEL_CONTROLS_HOLDER)) return;
    releaseControlsVisible(NATIVE_WHEEL_CONTROLS_HOLDER, { pointerLeft: !!player });
  }

  // 포인터가 플레이어 밖으로 실제로 나갔을 때만 정리한다(자식 간 이동 제외).
  function onNativeWheelPointerOut(e) {
    const player = nativeWheelControlsPlayer;
    if (!player) return;
    const to = e.relatedTarget;
    if (to && player.contains(to)) return; // 플레이어 내부 이동
    nativeWheelControlsPlayer = null;
    player.removeEventListener("pointerout", onNativeWheelPointerOut);
    releaseNativeWheelControls(player);
  }

  function keepNativeWheelControlsVisible(target) {
    if (nativeWheelControlsReleaseTimer) {
      clearTimeout(nativeWheelControlsReleaseTimer);
      nativeWheelControlsReleaseTimer = 0;
    }
    const player = playerOfEventTarget(target);
    if (!player) return;
    // 이 플레이어의 이탈만 짧게 감시한다(document 전역 감시를 만들지 않는다).
    if (nativeWheelControlsPlayer !== player) {
      nativeWheelControlsPlayer?.removeEventListener(
        "pointerout",
        onNativeWheelPointerOut,
      );
      nativeWheelControlsPlayer = player;
      player.addEventListener("pointerout", onNativeWheelPointerOut);
    }
    keepControlsVisible(player, NATIVE_WHEEL_CONTROLS_HOLDER);
    // 연속 휠 입력마다 갱신한다. 마지막 입력의 툴팁이 사라진 뒤 native 자동 숨김으로
    // 돌아가게 해, 조절 중에는 볼륨 아이콘과 하단 컨트롤이 사라지지 않게 한다.
    nativeWheelControlsReleaseTimer = window.setTimeout(() => {
      nativeWheelControlsReleaseTimer = 0;
      // 포인터가 아직 플레이어 안이면 클래스는 건드리지 않는다. 치지직의
      // 자동 숨김이 정상적으로 이어받는다(기존 동작 그대로).
      if (nativeWheelControlsPlayer) {
        nativeWheelControlsPlayer.removeEventListener(
          "pointerout",
          onNativeWheelPointerOut,
        );
        nativeWheelControlsPlayer = null;
      }
      releaseControlsVisible(NATIVE_WHEEL_CONTROLS_HOLDER);
    }, VOLUME_TOOLTIP_HIDE_MS + 150);
  }
  // 조절 후 볼륨 % 툴팁을 잠깐 띄워 피드백(native 볼륨 컨트롤 위치에 표시).
  function flashVolumeTooltip(target, percent) {
    const targetWrap = nativeVolumeWrapOf(target);
    const player = playerOfEventTarget(target);
    const slider =
      sliderOf(targetWrap) || findNativeVolumeSlider(player || undefined);
    if (!slider) return;
    const wrap =
      targetWrap ||
      slider.closest(".pzp-pc__volume-control, .pzp-pc-volume-control");
    if (!wrap) return;
    ensureVolumeTooltip(slider);
    showVolumeTooltip(wrap, percent);
    // 아이콘 위 휠: 슬라이더 % 툴팁과 겹치는 치지직 버튼 말풍선을 조절하는 동안 숨긴다.
    if (volumePctOn && isVolumeIconTarget(target)) setVolumeButtonTipWheelHidden(wrap, true);
  }
  function onWheelVolumeContextMenu(e) {
    if (!wheelVolumeOn || !wheelVolumeRightClick) return;
    // 우클릭을 길게 누르면 wheel 이벤트보다 contextmenu가 먼저 발생할 수 있다.
    // 해당 옵션이 켜진 동안에는 설정한 휠 적용 영역을 우클릭+휠 제스처 영역으로
    // 예약한다. 플레이어 밖과 적용 영역 밖의 일반 우클릭 메뉴는 그대로 유지한다.
    if (!wheelVolumeTargetOk(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
  }

  // 이 플레이어에서 '슬라이더 100%' 에 해당하는 video.volume 상한.
  // ⚠ 다시보기는 video.volume 을 그대로 쓰지 않는다. 실측: volume 0.5 → 슬라이더 74,
  //   0.85 → 125 로 약 1.47 배를 곱해 표시한다(네이티브 드래그도 동일). 그래서 네이티브
  //   슬라이더는 volume 0.68(=1/1.47)에서 이미 100% 다.
  //   우리가 1.0 까지 올리면 슬라이더가 147% 가 되고 핸들이 라인 밖으로 나간다.
  //   라이브는 배율이 1 이라 증상이 없었다.
  //   슬라이더가 알려 주는 배율로 상한을 되돌려 계산한다.
  const nativeVolumeCalibrationByVideo = new WeakMap();
  const nativeWheelVolumeStateByVideo = new WeakMap();
  const NATIVE_WHEEL_VALUE_SYNC_MS = 1200;

  function nativeWheelVolumeStateOf(video) {
    if (!(video instanceof HTMLVideoElement)) return null;
    const state = nativeWheelVolumeStateByVideo.get(video);
    if (!state) return null;
    if (
      Date.now() > state.until ||
      Math.abs(Number(video.volume) - state.volume) > 0.005
    ) {
      nativeWheelVolumeStateByVideo.delete(video);
      return null;
    }
    return state;
  }

  function nativeSliderPercent(slider) {
    if (!slider) return NaN;
    const nowAttr = slider.getAttribute("aria-valuenow");
    const maxAttr = slider.getAttribute("aria-valuemax");
    const now = nowAttr == null ? NaN : Number(nowAttr);
    const max = maxAttr == null ? NaN : Number(maxAttr);
    if (Number.isFinite(now) && Number.isFinite(max) && max > 0) {
      return Math.min(100, Math.max(0, (now / max) * 100));
    }
    if (Number.isFinite(now)) return Math.min(100, Math.max(0, now));
    const prog = slider?.querySelector?.(".pzp-ui-progress__volume");
    const scale = Number(
      getComputedStyle(prog || slider).getPropertyValue(
        "--pzp-ui-progress__scale",
      ),
    );
    return Number.isFinite(scale)
      ? Math.min(100, Math.max(0, scale * 100))
      : NaN;
  }

  function playerVolumeCeiling(video, slider) {
    const pending = nativeWheelVolumeStateOf(video);
    if (pending) return pending.ceiling;
    const player = playerOfEventTarget(slider || video);
    const ownSlider = slider || findNativeVolumeSlider(player || undefined);
    const percent = nativeSliderPercent(ownSlider);
    const vol = Number(video?.volume);
    // 표시값/실제볼륨 = 배율. 볼륨이 0에 가까우면 반올림 오차가 커져 쓰지 않는다.
    if (
      Number.isFinite(percent) &&
      percent >= 1 &&
      Number.isFinite(vol) &&
      vol >= 0.01
    ) {
      const ceiling = Math.max(0.05, Math.min(1, vol / (percent / 100)));
      nativeVolumeCalibrationByVideo.set(video, ceiling);
      return ceiling;
    }
    return nativeVolumeCalibrationByVideo.get(video) || 1;
  }

  // 현재 값이 29%처럼 간격 밖에 있으면 휠 방향에서 가장 가까운 격자(30%/25%)로
  // 먼저 맞춘다. 이미 격자 위면 정확히 한 단계 이동한다.
  function nextWheelVolumePercent(current, step, direction) {
    const safeStep = Math.min(10, Math.max(1, Math.round(step)));
    const value = Math.min(100, Math.max(0, Number(current) || 0));
    const epsilon = 1e-7;
    const next =
      direction > 0
        ? (Math.floor(value / safeStep + epsilon) + 1) * safeStep
        : (Math.ceil(value / safeStep - epsilon) - 1) * safeStep;
    return Math.min(100, Math.max(0, next));
  }

  function onVideoWheelVolume(e) {
    if (!wheelVolumeOn) return;
    // '우클릭 중에만' 옵션: 오른쪽 버튼(buttons 비트 2)이 눌린 상태의 휠만 처리한다.
    // (옵션 OFF면 기존대로 버튼 무관하게 휠로 조절.)
    if (wheelVolumeRightClick && !(e.buttons & 2)) return;
    if (!wheelVolumeTargetOk(e.target)) return;
    const video = videoOfEventTarget(e.target);
    if (!(video instanceof HTMLVideoElement)) return;
    // 페이지 스크롤 대신 볼륨을 조절한다.
    e.preventDefault();
    // ⚠ 볼륨 컨트롤 위에서는 전파도 끊는다. 치지직이 슬라이더에 자체 휠 처리를
    //   두고 있으면 우리 조절과 겹쳐 한 틱에 두 번 움직인다(캡처 단계라
    //   preventDefault 만으로는 뒤따르는 리스너가 그대로 실행된다).
    //   영상 위에서는 기존 동작을 바꾸지 않으려고 전파를 끊지 않는다.
    if (isOverVolumeControl(e.target)) e.stopPropagation();
    // deltaY<0(위로) = 볼륨↑, deltaY>0(아래로) = 볼륨↓.
    const dir = e.deltaY < 0 ? 1 : -1;
    const player = playerOfEventTarget(e.target);
    const slider = findNativeVolumeSlider(player || undefined);
    const ceiling = playerVolumeCeiling(video, slider);
    const pending = nativeWheelVolumeStateOf(video);
    const sliderPct = nativeSliderPercent(slider);
    const currentPct = pending
      ? pending.percent
      : Number.isFinite(sliderPct)
        ? sliderPct
        : (video.volume / ceiling) * 100;
    const stepPct = Math.round(wheelVolumeStep * 100);
    const pct = nextWheelVolumePercent(currentPct, stepPct, dir);
    const v = Math.max(
      0,
      Math.min(ceiling, Math.round(ceiling * (pct / 100) * 10000) / 10000),
    );
    // 올릴 때 음소거 상태면 해제(직관적). 0으로 내려가면 자연히 무음.
    if (dir > 0 && video.muted) video.muted = false;
    video.volume = v; // UI 슬라이더(aria-valuenow)는 이 값으로 자동 동기화됨(실측)
    nativeWheelVolumeStateByVideo.set(video, {
      ceiling,
      percent: pct,
      volume: v,
      until: Date.now() + NATIVE_WHEEL_VALUE_SYNC_MS,
    });
    keepNativeWheelControlsVisible(e.target);
    flashVolumeTooltip(e.target, pct);
    const muted = video.muted || v === 0;
    // 툴팁과 OSD 모두 위에서 확정한 동일한 격자값을 쓴다. native aria-valuenow는
    // 비동기로 바뀌므로 조절 직후 다시 읽지 않는다.
    showActionOverlay(
      muted ? "mute" : dir > 0 ? "volUp" : "volDown",
      `${pct}%`,
      "volume",
    );
  }

  // ── 조작 화면 피드백 오버레이(전역 옵션, 기본 ON) ───────────────────────────
  // 음량·게인 슬라이더, 휠 볼륨, 되감기·앞으로(버튼·홀드·단축키) 조작 시
  // 플레이어에 반투명 아이콘+텍스트를 잠깐 띄운다.
  const ACTION_OVERLAY_ID = "cheese-action-overlay";
  let actionOverlayHideTimer = 0;
  const ACTION_OVERLAY_ICONS = {
    volUp: `<svg viewBox="0 0 24 24" width="34" height="34" fill="none" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4Z" fill="currentColor"/><path d="M16 8a5 5 0 0 1 0 8M18.5 5.5a8.5 8.5 0 0 1 0 13" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
    volDown: `<svg viewBox="0 0 24 24" width="34" height="34" fill="none" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4Z" fill="currentColor"/><path d="M16 9.5a4 4 0 0 1 0 5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
    mute: `<svg viewBox="0 0 24 24" width="34" height="34" fill="none" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4Z" fill="currentColor"/><path d="m16 9 5 6m0-6-5 6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
    gain: `<svg viewBox="0 0 24 24" width="34" height="34" fill="none" aria-hidden="true"><path d="M7 4v5m0 4v7M12 4v10m0 4v2M17 4v2m0 4v10" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="7" cy="11" r="2" fill="currentColor"/><circle cx="12" cy="16" r="2" fill="currentColor"/><circle cx="17" cy="8" r="2" fill="currentColor"/></svg>`,
    rewind: `<svg viewBox="0 0 24 24" width="34" height="34" fill="none" aria-hidden="true"><path d="M11 6 4 12l7 6V6ZM20 6l-7 6 7 6V6Z" fill="currentColor"/></svg>`,
    forward: `<svg viewBox="0 0 24 24" width="34" height="34" fill="none" aria-hidden="true"><path d="M13 6l7 6-7 6V6ZM4 6l7 6-7 6V6Z" fill="currentColor"/></svg>`,
  };
  function getActionOverlayEl() {
    const player = findPlayer();
    if (!player) return null;
    let el = player.querySelector(`#${ACTION_OVERLAY_ID}`);
    if (!el) {
      el = document.createElement("div");
      el.id = ACTION_OVERLAY_ID;
      el.setAttribute("aria-hidden", "true");
      el.innerHTML = `<span class="cheese-ao-icon"></span><span class="cheese-ao-text"></span>`;
      // 플레이어 안에 두면 전체화면에서도 함께 보인다. static 이면 relative 로.
      if (getComputedStyle(player).position === "static") {
        player.style.position = "relative";
      }
      player.appendChild(el);
    }
    return el;
  }
  // kind: "volume" | "rewind" | "forward" — 종류별 on/off + 위치(중심 기준 %)를 적용한다.
  // 좌표계: 볼륨=전체 화면(x 그대로), 되감기=왼쪽 절반(x→x/2), 앞으로=오른쪽 절반(x→50+x/2).
  // y 는 셋 다 전체 화면 기준. OSD 중심이 그 지점에 오도록 left/top + translate(-50%,-50%).
  function showActionOverlay(iconKey, text, kind = "volume") {
    if (!actionOverlayOn) return;
    const cfg = actionOverlayPos[kind] || actionOverlayPos.volume;
    if (!cfg.on) return; // 이 종류 OSD 표시 꺼짐
    const el = getActionOverlayEl();
    if (!el) return;
    const iconEl = el.querySelector(".cheese-ao-icon");
    const textEl = el.querySelector(".cheese-ao-text");
    if (iconEl) iconEl.innerHTML = ACTION_OVERLAY_ICONS[iconKey] || "";
    if (textEl) textEl.textContent = String(text || "");
    // 기준계별 실제 left% 환산.
    let leftPct = cfg.x;
    if (kind === "rewind")
      leftPct = cfg.x / 2; // 0~100 → 0~50
    else if (kind === "forward") leftPct = 50 + cfg.x / 2; // 0~100 → 50~100
    // ⚠ OSD 는 중심(translate -50%,-50%) 기준이라 0%/100% 근처에서 절반이 화면 밖으로
    // 나간다. OSD 실제 크기의 '절반'을 플레이어 크기 대비 %로 구해, left/top 을 그만큼
    // 안쪽으로 clamp 해 항상 화면 안에 완전히 들어오게 한다.
    const player = el.parentElement;
    const pw = player?.clientWidth || 0;
    const ph = player?.clientHeight || 0;
    const halfX = pw ? (el.offsetWidth / 2 / pw) * 100 : 0;
    const halfY = ph ? (el.offsetHeight / 2 / ph) * 100 : 0;
    const clampAxis = (v, half) => Math.min(100 - half, Math.max(half, v));
    el.style.left = `${clampAxis(leftPct, halfX)}%`;
    el.style.top = `${clampAxis(cfg.y, halfY)}%`;
    // 재트리거 시 애니메이션 리셋(빠른 연속 조작에도 매번 뜨게).
    el.classList.remove("is-show");
    void el.offsetWidth; // reflow 로 애니메이션 리셋
    el.classList.add("is-show");
    clearTimeout(actionOverlayHideTimer);
    actionOverlayHideTimer = window.setTimeout(() => {
      el.classList.remove("is-show");
    }, 700);
  }

  let volumeDelegationBound = false;
  function bindVolumeTooltipDelegation() {
    if (volumeDelegationBound) return;
    volumeDelegationBound = true;
    document.addEventListener("pointerover", onVolumePointerOver, true);
    document.addEventListener("pointerout", onVolumePointerOut, true);
    document.addEventListener("pointerdown", onVolumePointerDown, true);
    document.addEventListener("pointermove", onVolumePointerMove, true);
    document.addEventListener("pointerup", onVolumePointerEnd, true);
    document.addEventListener("pointercancel", onVolumePointerEnd, true);
    document.addEventListener("wheel", onVolumeWheelOrKey, {
      capture: true,
      passive: true,
    });
    document.addEventListener("keydown", onVolumeWheelOrKey, true);
    window.addEventListener("blur", disarmNativeVolumeOsd);
    // 영상 위 휠 볼륨 조절: preventDefault 가 필요하므로 non-passive 로 별도 등록.
    // wheelVolumeOn 게이트로 옵션이 꺼져 있으면 즉시 반환한다.
    document.addEventListener("wheel", onVideoWheelVolume, {
      capture: true,
      passive: false,
    });
    // 우클릭을 길게 누르면 wheel보다 contextmenu가 먼저 뜰 수 있으므로, 우클릭 전용
    // 옵션이 켜진 플레이어 영역에서는 메뉴를 선제적으로 억제한다.
    document.addEventListener("contextmenu", onWheelVolumeContextMenu, true);
  }

  // tick fast-path 판정: 같은 페이지에서 우리 버튼·효과가 이미 모두 안정 상태인가.
  // 안정이면 tick의 무거운 ensure들을 건너뛴다(라이브 채팅 변이로 자주 깨어나므로).
  // 하나라도 애매하면 false를 반환해 full tick으로 보정한다(버튼 누락 방지).
  function isTickStable() {
    // 휠 볼륨/볼륨 툴팁 위임은 UI 버튼 상태와 무관한 필수 바인딩이다. 확장 업데이트나
    // 빠른 SPA 전환에서 버튼들이 먼저 안정돼도 리스너가 빠진 상태를 안정으로 보지 않는다.
    if (!volumeDelegationBound) return false;
    const player = findPlayer();
    if (!player) return false; // 플레이어 없으면 full tick(자동활성화 등 처리 필요)
    const controls = player.querySelector(".pzp-pc__bottom-buttons-right");
    if (!controls) return false;
    const isLive = isLiveSeekPage();
    const isVod = isVodSeekPage();
    // 켜진 기능의 버튼이 컨트롤 바에 실제로 있어야 안정. (숨김이면 없어야 안정.)
    const has = (cls) => !!player.querySelector(`.${cls}`);
    // 오디오 믹서
    if (featureFlags.audioMixer) {
      if (document.getElementById(PANEL_ID) || has(BUTTON_CLASS)) return false;
    } else {
      if (!has(BUTTON_CLASS)) return false;
      // 믹서가 켜졌는데(state.enabled) 그래프가 안 붙었으면 보정 필요.
      if (state.enabled && !audio.connected) return false;
      if (!state.enabled && audio.connected) return false;
    }
    // 스트림 정보
    if (
      featureFlags.streamStats
        ? has(STATS_BUTTON_CLASS)
        : !has(STATS_BUTTON_CLASS)
    )
      return false;
    // 탭 음소거
    if (
      featureFlags.tabMute
        ? has(TAB_MUTE_BUTTON_CLASS)
        : !has(TAB_MUTE_BUTTON_CLASS)
    )
      return false;
    // 스크린샷
    if (
      screenshotButtonWanted()
        ? !has(SCREENSHOT_BUTTON_CLASS)
        : has(SCREENSHOT_BUTTON_CLASS)
    )
      return false;
    // 화질 바로 바꾸기
    if (
      qualityButtonWanted()
        ? !has(QUALITY_BUTTON_CLASS)
        : has(QUALITY_BUTTON_CLASS)
    )
      return false;
    // 라디오 모드(치지직 항목이 생기면 붙는다)
    if (radioButtonWanted() !== has(RADIO_BUTTON_CLASS)) return false;
    // 라이브 전용: 따라잡기 / 되감기 버튼
    if (isLive) {
      if (
        featureFlags.liveSync ? has(SYNC_BUTTON_CLASS) : !has(SYNC_BUTTON_CLASS)
      )
        return false;
      // ⚠ 되감기 버튼은 사용자 설정뿐 아니라 이번 방송의 정책도 본다. 정책으로
      //   버튼을 뺐는데 여기서 '있어야 한다' 고 보면 tick 이 영원히 불안정해진다.
      if (shouldShowLiveRewindButton() !== has(REWIND_BUTTON_CLASS)) {
        return false;
      }
      // 앞으로 버튼은 정책과 무관하다(현재로 돌아오는 기능).
      if (!featureFlags.liveRewind !== has(FORWARD_BUTTON_CLASS)) return false;
    }
    if (isVod) {
      const shouldHaveVodSeek = featureFlags.vodSeekButtons;
      const hasVodRewind = !!player.querySelector(
        `.${REWIND_BUTTON_CLASS}.${VOD_SEEK_BUTTON_CLASS}`,
      );
      const hasVodForward = !!player.querySelector(
        `.${FORWARD_BUTTON_CLASS}.${VOD_SEEK_BUTTON_CLASS}`,
      );
      if (
        shouldHaveVodSeek
          ? !hasVodRewind || !hasVodForward
          : hasVodRewind || hasVodForward
      ) {
        return false;
      }
    }
    // 자동 넓은 화면 적용이 아직 남아 있으면(이 미디어에 미적용) full tick 필요.
    if (wideScreenAuto && wideScreenAppliedForPage !== currentPageKey)
      return false;
    if (wideScreenPipReturnPending) return false;
    // '항상 켜기'/'기본 켜짐'이 켜졌는데 아직 자동 활성화 전이면 full tick.
    if (
      (mixerAlwaysOn || mixerDefaultOn) &&
      userGestureSeen &&
      stateLoaded &&
      !audio.connected &&
      !mixerDefaultOffThisPage &&
      !(state.userDisabled && (mixerAlwaysOn || !mixerDefaultOn)) &&
      !featureFlags.audioMixer &&
      !graphConflict
    ) {
      return false;
    }
    // 되감기 바: '있어야 할 상태'와 실제가 다르면 안정이 아니다.
    // ⚠ 타임머신 여부(pzp-pc--seekable)는 재생 중에 붙거나 떨어질 수 있다. 여기서
    //   보지 않으면 이미 안정된 tick 이 early return 해서 바가 그대로 남는다.
    if (isLive) {
      if (shouldShowLiveSeekBar() !== has(SEEK_BAR_CLASS)) return false;
    }
    return true;
  }

  function tick() {
    // document 가 바뀌었으면 우클릭 핸들러를 다시 붙인다(같은 document 면 즉시 반환
    // 하므로 비용은 참조 비교 한 번). 등록은 됐는데 실제로는 리스너가 없었음.
    ensureContextMenuHandlers();
    // 클립 만들기(클립 에디터)에선 오디오 믹서를 개입시키지 않는다. seeker 드래그로
    // DOM 이 매 프레임 바뀌는데 여기서 video 탐색/그래프 판정을 돌리면 영상이 버벅인다.
    if (isClipEditorContext()) {
      if (seekCheckTimer) removeSeekButtons();
      removeSeekBar();
      return;
    }
    const pageKey = getPageKey();
    if (!pageKey) {
      // 라이브/다시보기 URL을 벗어남. 단, 플레이어가 PIP(미니플레이어)로 떠 계속
      // 재생 중이면 오디오 믹서 그래프를 유지해야 한다(teardown하면 PIP 소리에
      // 효과가 빠졌다가 클릭해야 복구되던 문제).
      //
      // 핵심: MediaElementSourceNode는 video 요소에 '영구 바인딩'된다.
      // 한 번 연결하면 PIP·페이지 이동으로 video가 DOM에서 옮겨져도
      // 연결이 안 끊긴다. 그러니 이미 그래프가 붙어 있고(audio.connected) 그 video가
      // 아직 살아 있으면 절대 teardown하지 않는다 — 재연결(제스처 필요)을 아예
      // 없애 PIP·재진입에서 소리가 원음으로 새는 문제를 막는다.
      const liveVideo = audio.video || findVideo();
      const videoAlive =
        liveVideo instanceof HTMLVideoElement &&
        liveVideo.isConnected &&
        !liveVideo.ended;
      const keepGraph =
        currentPageKey &&
        (isPipActive() || (audio.connected && videoAlive) || videoAlive);
      // ⚠ 넓은 화면 폴링은 '오디오 그래프 유지'와 생명주기가 다르다. PIP 로 남아
      // keepGraph 로 조기 반환하면 currentPageKey 가 그대로 남아, 200ms 폴링이 메인
      // 페이지에서도 계속 돌며 viewmode 버튼을 클릭한다. 그 클릭이 치지직의 넓은 화면
      // 핸들러를 깨워 body 에 overflow:hidden 을 남기는데, 라이브 페이지를 이미
      // 벗어난 뒤라 치지직의 해제 로직이 돌지 않아 스크롤이 잠긴다(재현 경로).
      // 라이브 URL 을 벗어난 순간 폴링은 무조건 멈춘다 — 그래프 유지와 무관하다.
      stopWideScreenPolling();
      removeSeekBar();
      clearStrayScrollLock(); // 치지직이 남긴 inline overflow:hidden 회수
      if (keepGraph) {
        wideScreenPipReturnPending = true;
        if (!featureFlags.audioMixer) ensureEnabledGraph();
        return;
      }
      if (currentPageKey) {
        teardownGraph();
        closePanel();
        removeButton();
        closeStatsPanel();
        removeStatsButton();
        stopSyncCatchUp();
        removeSyncButton();
        removeSeekButtons();
        clearGraphRetryBlock();
        currentPageKey = null;
        currentMediaId = null;
        stateLoaded = false;
        resetStateLoadRetry();
      }
      wideScreenPipReturnPending = false;
      return;
    }
    if (wideScreenPipReturnPending) {
      wideScreenPipReturnPending = false;
      // 다른 방송으로 갔으면 아래 '새 미디어' 리셋이 같은 일을 한다.
      if (pageKey === currentPageKey) resetWideScreenAttempt();
    }
    if (pageKey !== currentPageKey) {
      // 이전 채널에서 마지막으로 조절한 값이 debounce 대기 중이면, currentMediaId/state를
      // 새 채널 값으로 바꾸기 전에 확정한다.
      flushPendingStateSave();
      currentPageKey = pageKey;
      currentMediaId = null; // 채널id는 아래에서 비동기로 해석
      // 플레이어가 다른 방송/다시보기로 이동한 경우에만 시작 목표를 새 미디어에 적용한다.
      if (multiviewInitialQuality !== "none") {
        multiviewInitialQualityApplied = false;
        multiviewInitialGlobalPending = false;
      }
      // 새 미디어 → 넓은 화면 자동 적용을 다시 1회 허용(버튼이 늦게 떠도 잠깐 재시도).
      resetWideScreenAttempt();

      // 새 미디어 → 최대 화질 자동 고정 상태 리셋(이전 영상의 수동 존중을 새 영상까지
      // 끌고 가지 않는다).
      maxQualitySetHeight = 0;
      maxQualityRespectedPage = null;
      maxQualityUserTouchedPage = null;
      multiviewQualityManualOverride = false;
      maxQualityMenuClickAt = 0;
      maxQualitySuspendedForAudioOnly = false;
      maxQualityResumeAfterAudioOnlyAt = 0;
      if (maxQualityCatchupTimer) {
        clearTimeout(maxQualityCatchupTimer);
        maxQualityCatchupTimer = 0;
      }
      pendingUserEdit = false;
      userEditedDuringLoad = false;
      // 새 방송 → 버퍼링 횟수·닫은 안내를 새로 센다.
      netLagStalls = [];
      netLagQuietUntil = 0;
      removeNetLagNotice();
      ensureNetLagWatch();
      stateLoaded = false; // 새 미디어 → 저장 설정 로드 전(자동 활성화 대기)
      resetStateLoadRetry();
      // 커스텀 프리셋과 '기본' 대체값은 채널별 값이 아니라 전역 공유 데이터다.
      // 채널 전환 때 함께 빈 값으로 초기화하면 비동기 로드가 끝날 때까지 패널에서
      // 프리셋이 삭제된 것처럼 보이고, 로드 실패 시에는 그 상태가 계속 남는다.
      const sharedCustomPresets = normalizeCustomPresets(state.customPresets);
      const sharedDefaultCustomId = String(state.defaultCustomId || "");
      state = {
        ...DEFAULT_STATE(),
        customPresets: sharedCustomPresets,
        defaultCustomId: sharedDefaultCustomId,
      };
      // 미디어 전환 → 바로 고치기는 끝낸다(남은 저장은 앞 채널이 아니라 전역 목록이라 그대로 보낸다).
      clearTimeout(liveSaveTimer);
      liveSaveTimer = 0;
      liveEditId = "";
      clearPresetDirty();
      teardownGraph();
      stopSyncCatchUp(); // 미디어 전환 시 따라잡기 중단
      // 미디어 전환 → 옛 hls 인스턴스는 사라지므로 되감기 락 상태만 리셋(원복 대상 없음).
      hlsSeekLocked = false;
      // 새 페이지 진입 → 라이브면 최초 1회 강제 따라잡기를 무장한다(라이브가 아니면
      // 따라잡기 버튼이 없어 자연 소진). 진입 직후 seeked/쿨다운 차단을 무시한다.
      armFreshLiveEntry();
      audio.source = null; // 미디어 전환 시 새 video
      audio.video = null;
      graphConflict = false; // 충돌은 video별 조건 → 새 영상에선 다시 시도 가능
      clearGraphRetryBlock();
      resolveAndLoadChannel(pageKey);
    } else if (forceFullTick) {
      // 플래그 변경 직후 등 — 이번엔 fast-path를 건너뛰고 full로 처리한다.
      forceFullTick = false;
    } else if (isTickStable()) {
      // 미디어 전환이 아니고, 우리 버튼·효과가 모두 이미 안정 상태면 무거운 ensure
      // 들(findPlayer/querySelector 반복)을 건너뛴다. '할 일이 있을 때만' 일한다.
      // 라이브 채팅 변이로 tick이 자주 깨어나도 대부분 여기서 빠진다.
      return;
    }
    // 팝업 기능 숨김 플래그 반영. 숨김이면 버튼 제거 + 효과 off(믹서/따라잡기).
    if (featureFlags.audioMixer) {
      closePanel();
      removeButton();
      teardownGraph();
    } else {
      ensureButton();
      ensureEnabledGraph();
    }
    if (featureFlags.streamStats) {
      closeStatsPanel();
      removeStatsButton();
    } else {
      ensureStatsButton();
    }
    if (featureFlags.liveSync) {
      stopSyncCatchUp();
      removeSyncButton();
    } else {
      ensureSyncButton();
    }
    // 라이브 숨김 설정과 다시보기 표시 설정을 ensureSeekButtons 내부에서 페이지별로
    // 판정한다. 같은 버튼 위치·순서를 공유하므로 여기서는 항상 한 번 재평가한다.
    ensureSeekButtons();
    // 되감기 바는 되감기/앞으로 '버튼'(liveRewind)과 독립 — 버튼을 숨겨도 바는 유지한다.
    // 그래서 버튼 분기 밖에서 항상 재평가한다(내부는 liveSeekBarOn 만 따름).
    applyLiveSeekBar();
    // 멈춤 복구 감시도 버튼과 무관하다(따라잡기 버튼을 숨겨도 동작해야 한다).
    applyLiveStallRecovery();
    if (featureFlags.tabMute) {
      removeTabMuteButton();
    } else {
      ensureTabMuteButton();
    }
    if (screenshotButtonWanted()) {
      ensureScreenshotButton();
    } else {
      removeScreenshotButton();
    }
    // 재생 속도 버튼(다시보기 전용). 내부에서 페이지·설정을 판정한다.
    ensureSpeedButton();
    // 구간 반복(다시보기 전용). 내부에서 페이지·설정을 판정한다.
    ensureAbLoopButton();
    // 화질 바로 바꾸기(라이브·다시보기). 내부에서 설정을 판정한다.
    ensureQualityButton();
    // 라디오 모드(라이브·다시보기). 내부에서 설정과 치지직 항목 유무를 판정한다.
    ensureRadioButton();
    // 우리 버튼들을 order 대로 정렬(순서 이미 맞으면 no-op). 재렌더로 순서가 흐트러져도
    // 다음 tick 에서 복구된다.
    arrangePlayerButtons();
    // 음량 % 툴팁은 믹서 on/off와 무관하게 항상 부착(기본 볼륨 조작 보조).
    bindVolumeTooltipDelegation(); // 위임 리스너 1회 등록
    ensureVolumeTooltip();
    // 제스처 없이 진입해도 방송 재생 시 resume 을 시도하도록 video 에 바인딩(자동재생
    // 허용 환경에서 클릭 없이 믹서가 걸리게).
    bindVideoAutoEnable();
    // '항상 켜기' 자동 활성화(첫 제스처 이후, 미디어 준비되면). 미디어 전환 시
    // graphConflict는 tick의 페이지 전환 분기에서 초기화되므로 새 영상엔 다시 시도.
    maybeAutoEnableMixer();
    // 넓은 화면 자동 적용(미디어당 1회). viewmode 버튼이 늦게 떠도 잠깐 재시도.
    maybeAutoWideScreen();
    // 최대 화질 자동 고정(켜져 있으면). 이벤트 바인딩으로 재생 시작 즉시 걸고, tick 에서도
    // 멱등 재확인(이미 최고면 no-op, 사용자 하락 존중 등 상태 추적).
    bindMaxQualityEvents();
    applyMaxQuality();
  }

  // 치지직 플레이어의 '넓은 화면'(viewmode) 버튼. 라이브/다시보기 공통.
  // (aria-label은 상태에 따라 '넓은 화면'/'좁은 화면'으로 바뀌므로 클래스로 찾는다.)
  function findViewModeButton() {
    const player = findPlayer();
    const root = player || document;
    return (
      root.querySelector(".pzp-pc__viewmode-button") ||
      root.querySelector(".pzp-pc-viewmode-button") ||
      root.querySelector(".pzp-viewmode-button") ||
      root.querySelector(
        "button[aria-label='넓은 화면'], button[aria-label='좁은 화면']",
      )
    );
  }

  // 넓은 화면이 이미 켜져 있는지 판정. pzp-button--clicked는 두 상태 모두 붙어 있어
  // 쓸 수 없다. 켜지면 checked 속성이 붙고 aria-label이 '좁은 화면'(누르면 좁아짐)
  // 으로 바뀐다. 최근 UI는 이 둘보다 레이아웃의 _is_large_ 클래스가 먼저 바뀌므로
  // 함께 판정해야 상태 반영 중 버튼을 다시 눌러 좁은 화면으로 돌아가는 일을 막을 수 있다.
  // 넓은 화면은 플레이어가 아니라 치지직 '페이지' 상태라, 플레이어 영역 조상에 _is_large_
  // 가 붙는다. 광고 중에는 #live_player_layout 이 아직 없고 광고 플레이어만 있으므로
  // 광고 래퍼도 기준으로 삼는다(실측: T 적용 후 광고 래퍼를 감싼 main._container_ 에
  // _is_large_ 가 붙고, 적용 전에는 어디에도 없다).
  const WIDE_LAYOUT_ANCHOR_SELECTOR =
    "div#layout-body #live_player_layout, div#layout-body #player_layout, " +
    "div#layout-body .vod_player_wrap, div#layout-body [data-role='adVideoContainerEl']";
  function isWideLayoutOn() {
    return Array.from(document.querySelectorAll(WIDE_LAYOUT_ANCHOR_SELECTOR)).some(
      (el) => !!el.closest('[class*="_is_large_"]'),
    );
  }

  function isWideScreenOn(btn) {
    if (isWideLayoutOn()) return true;
    if (!btn) return false;
    return (
      btn.hasAttribute("checked") ||
      btn.getAttribute("aria-label") === "좁은 화면"
    );
  }

  // 컨트롤 바는 마우스가 빠지면 opacity:0이 되지만, React 버튼과 클릭 핸들러는 이미
  // 준비된 상태다. 팝업의 준비 오버레이가 포인터를 가리는 동안에도 클릭할 수 있도록
  // 가시성 대신 DOM 연결·상태 라벨만 확인한다.
  function isViewModeButtonReady(btn) {
    if (!(btn instanceof HTMLElement)) return false;
    if (!document.documentElement.contains(btn) || btn.disabled) return false;
    const label = btn.getAttribute("aria-label");
    return (
      btn.hasAttribute("checked") ||
      label === "넓은 화면" ||
      label === "좁은 화면"
    );
  }

  // '넓은 화면 자동 적용'이 켜져 있으면 플레이어 진입 시 viewmode를 1회 켠다. 이미
  // 켜져 있으면 클릭하지 않는다(토글 무한루프 방지). 버튼이 아직 없으면 재시도
  // 마감 시각까지 다음 tick에서 다시 시도한다. 미디어당 1회만 적용한다.
  // 팝업 '준비 중' 오버레이를 내리기 위한 신호. 넓은 화면 자동 적용이 끝났거나(적용/
  // 이미 켜짐) 더 시도하지 않기로 한 순간(마감·비대상 페이지) 한 번만 알린다.
  // content.js(격리 월드)가 받아 부모 창으로 중계한다.
  let wideScreenNotified = false;
  // 팝업 플레이어의 '준비 중' 오버레이를 내리는 신호. 멀티뷰는 이 신호를 쓰지 않고
  // 스스로 목표 상태로 수렴한다(ensureMultiviewWide 참고).
  function notifyWideScreenSettled() {
    if (wideScreenNotified) return;
    wideScreenNotified = true;
    try {
      window.postMessage(
        { source: "cheese-wide-screen-settled" },
        BRIDGE_ORIGIN,
      );
    } catch {}
  }

  // 멀티뷰 전용: 넓은 화면을 다시 한 번 적용해 본다.
  //
  // ⚠ 6개 프레임은 플레이어 DOM 이 뜨는 시각이 제각각이라, 처음 시도 때 viewmode
  //   버튼이 없어 놓치는 칸이 생긴다. 부모가 이 명령으로 다시 시키게 한다.
  // ⚠ 이미 넓은 화면이면 아무것도 하지 않는다(다시 누르면 좁은 화면으로 돌아간다).
  // ── 멀티뷰 넓은 화면 유지 ────────────────────────────────────────────────
  // ⚠ '한 번 적용하고 끝' 이 아니라 '확인해서 아니면 맞춘다' 로 다룬다. 치지직은
  //   플레이어를 여러 번 다시 만들고 viewmode 버튼도 늦게 붙는다. 언제 끝났는지
  //   판정하려 들면 늦게 뜬 것까지 실패가 된다.
  // ⚠ viewmode 는 토글이다. 이미 넓은 화면이면 절대 다시 누르지 않는다.
  const MULTIVIEW_WIDE_CLICK_COOLDOWN_MS = 1200;
  let lastMultiviewWideClickAt = 0;
  let lastMultiviewWideShortcutAt = 0;

  // 광고 중 수동 '다시 적용' 전용: 치지직 단축키 T 로 페이지 넓은 화면을 켠다.
  //
  // 광고 중에는 치지직 플레이어(.pzp-pc)와 viewmode 버튼이 아직 없어 누를 것이 없다.
  // 치지직의 T 처리기(window keydown)는 플레이어 UI 와 무관하게 페이지 상태를 토글하고
  // isTrusted 를 보지 않는다(실측: 광고 중 합성 keydown 으로 넓은 화면 적용 확인).
  // ⚠ 처리기가 document.hasFocus() 를 요구한다. 부모가 버튼 클릭 직후 이 프레임에
  //   포커스를 넘기므로 수동 요청일 때만 성립한다 → 자동 경로에서는 쓰지 않는다.
  // ⚠ 토글이다. 판정 기준(광고 래퍼)이 없으면 켜졌는지 알 수 없으므로 보내지 않고,
  //   상태 반영(~0.6초) 전 중복 입력으로 되돌아가지 않게 강제 요청에도 쿨다운을 건다.
  function applyWideByShortcut() {
    if (isWideLayoutOn()) return true;
    if (!document.querySelector(WIDE_LAYOUT_ANCHOR_SELECTOR)) return false;
    if (!document.hasFocus()) return false;
    const now = Date.now();
    if (now - lastMultiviewWideShortcutAt < MULTIVIEW_WIDE_CLICK_COOLDOWN_MS) return false;
    lastMultiviewWideShortcutAt = now;
    try {
      (document.body || document.documentElement).dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "t",
          code: "KeyT",
          bubbles: true,
          cancelable: true,
        }),
      );
    } catch {}
    return false; // 보냈다. 반영됐는지는 다음 확인에서 본다
  }

  // 돌려주는 값은 '지금 목표 상태인가'. false 는 실패가 아니라 '아직' 이다.
  function ensureMultiviewWide(force = false) {
    if (!wideScreenAuto && !force) return true; // 자동 적용이 꺼져 있고 수동 요청도 없다
    const button = findViewModeButton();
    if (!isViewModeButtonReady(button)) {
      // 버튼이 아직 없다(대개 광고 중). 수동 요청이면 단축키 경로로 켠다.
      return force ? applyWideByShortcut() : false;
    }
    if (isWideScreenOn(button)) return true; // 이미 목표 상태 — 누르지 않는다
    const now = Date.now();
    if (!force && now - lastMultiviewWideClickAt < MULTIVIEW_WIDE_CLICK_COOLDOWN_MS) {
      return false;
    }
    try {
      button.click();
    } catch {}
    lastMultiviewWideClickAt = now;
    return false; // 눌렀다. 반영됐는지는 다음 확인에서 본다
  }

  // 초기에는 잠깐 자주 확인하고, 목표에 닿으면 멈춘다(영구 폴링을 두지 않는다).
  const MULTIVIEW_WIDE_INTERVAL_MS = 400;
  const MULTIVIEW_WIDE_MAX_MS = 20000;
  let multiviewWideTimer = 0;
  let multiviewWideStartedAt = 0;

  function startMultiviewWideReconcile(force = false) {
    if (force && ensureMultiviewWide(true)) return;
    if (multiviewWideTimer) return;
    if (!force && ensureMultiviewWide()) return; // 이미 됐으면 돌릴 필요가 없다
    multiviewWideStartedAt = Date.now();
    multiviewWideTimer = window.setInterval(() => {
      if (
        ensureMultiviewWide() ||
        Date.now() - multiviewWideStartedAt > MULTIVIEW_WIDE_MAX_MS
      ) {
        clearInterval(multiviewWideTimer);
        multiviewWideTimer = 0;
      }
    }, MULTIVIEW_WIDE_INTERVAL_MS);
  }

  // 격리 월드가 '확인해 봐라' 고 보낸다. 답은 돌려주지 않는다(기다리는 쪽이 없다).
  window.addEventListener("message", (e) => {
    if (e.source !== window) return;
    if (e.data?.source !== "cheese-reconcile-multiview-wide") return;
    startMultiviewWideReconcile();
  });
  window.addEventListener("message", (e) => {
    if (e.source !== window) return;
    if (e.data?.source !== "cheese-apply-multiview-wide") return;
    startMultiviewWideReconcile(true);
  });

  // ── 멀티뷰 통합 스트림 정보용 스냅샷 ────────────────────────────────────
  // ⚠ 측정 방법을 새로 만들지 않는다. 스트림 정보 패널이 쓰는 collectStreamInfo()
  //   와 getLiveLatencySeconds() 를 그대로 재사용한다. 지연의 뜻도 그쪽과 같다
  //   (플레이어의 _getLiveLatency()). 못 구하는 값은 추정하지 않고 null 로 둔다.
  // 라이브 selected 트랙에 비트레이트가 없을 때, 이미 다른 용도로 읽고 있는
  // core.srcObject.data.media[].encodingTrack 에서 같은 트랙을 찾아 본다.
  // ⚠ 없으면 null 로 둔다. 네트워크 다운로드 속도로 추정하지 않는다 —
  //   그리드(P2P)·ABR 환경에서 전송량과 인코딩 비트레이트는 같은 값이 아니다.
  function findEncodingTrackBitrate(core, selected, height) {
    try {
      const media = core?.srcObject?.data?.media;
      if (!Array.isArray(media)) return null;
      const wantId = String(
        selected?.encodingTrackId ??
          selected?._encodingTrackId ??
          selected?.encodingOptionID ??
          "",
      ).toLowerCase();
      for (const m of media) {
        for (const t of m?.encodingTrack || []) {
          const id = String(t?.encodingTrackId ?? "").toLowerCase();
          const h = Number(t?.height ?? t?._height);
          // 아이디가 맞거나, 아이디를 모를 때는 높이가 같은 트랙을 쓴다.
          const match = wantId ? id === wantId : height && h === height;
          if (!match) continue;
          const bps = pickNum(
            t,
            "videoBitRate",
            "videoBitrate",
            "_videoBitrate",
          );
          if (bps) return bps;
        }
      }
    } catch {}
    return null;
  }

  // ── 멀티뷰 통합 스트림 정보용 스냅샷 ────────────────────────────────────
  // ⚠ 측정 방법을 새로 만들지 않는다. 스트림 정보 패널이 쓰는 collectStreamInfo()
  //   와 getLiveLatencySeconds() 를 그대로 재사용한다. 지연의 뜻도 그쪽과 같다
  //   (플레이어의 _getLiveLatency()). 못 구하는 값은 추정하지 않고 null 로 둔다.
  function getStreamStatsSnapshot() {
    const video = findVideo();
    let info = null;
    try {
      info = collectStreamInfo();
    } catch {
      info = null;
    }
    const num = (v) => (Number.isFinite(v) && v > 0 ? v : null);
    const height = num(info?._h) || num(video?.videoHeight);

    // ⚠ 비트레이트 단위. 치지직은 bps 로 줄 때도 kbps 로 줄 때도 있어서, 그 판정을
    //   이미 하고 있는 toKbps() 를 반드시 거친다. 여기서 /1000 을 직접 하면 값이
    //   이미 kbps 일 때 1000배 작아져 화면에 0.0 Mbps 로 보인다.
    let bitrateKbps = toKbps(info?._bitrateNum);
    try {
      const core = findCorePlayer();
      // ⚠ 트랙 목록은 core.videoTracks 다(이 파일의 다른 곳도 모두 이것을 쓴다).
      const tracks = Array.from(core?.videoTracks || []);
      const selected = tracks.find((t) => trackSelected(t));
      // ⚠ 선택 트랙 높이는 밖으로 보내지 않는다. 비트레이트를 찾을 때 어느 트랙인지
      //   맞추는 데만 쓴다(해상도는 width/height 로 이미 보인다).
      const selectedHeight = (selected && trackHeight(selected)) || height;
      if (!bitrateKbps) {
        bitrateKbps = toKbps(
          findEncodingTrackBitrate(core, selected, selectedHeight),
        );
      }
    } catch {}

    // 버퍼(재생 위치부터 받아 둔 초)는 스트림 정보 패널·치지직 재생 통계의 Buffer 와 같은 값. 0 도 뜻이 있다.
    const bufferSec = bufferAheadSeconds(video);
    return {
      latencySec: getLiveLatencySeconds(),
      bufferSec: Number.isFinite(bufferSec) ? bufferSec : null,
      width: num(info?._w) || num(video?.videoWidth),
      height,
      fps: num(info?._fpsNum),
      bitrateKbps: bitrateKbps || null,
    };
  }

  // 격리 월드가 통계를 물어 오면 같은 창으로 답한다(부모에게는 격리 월드가 넘긴다).
  window.addEventListener("message", (e) => {
    if (e.source !== window) return;
    if (e.data?.source !== "cheese-multiview-stats-request") return;
    let stats = null;
    try {
      stats = getStreamStatsSnapshot();
    } catch {
      stats = null;
    }
    window.postMessage(
      { source: "cheese-multiview-stats-reply", stats },
      location.origin,
    );
  });

  function settleWideScreenAttempt(waitForLayout = false) {
    const settledPageKey = currentPageKey;
    wideScreenAppliedForPage = settledPageKey;
    wideScreenLastClickAt = 0;
    wideScreenClickAttempts = 0;
    stopWideScreenPolling();
    const notify = () => {
      if (currentPageKey === settledPageKey) notifyWideScreenSettled();
    };
    if (!waitForLayout) {
      notify();
      return;
    }
    requestAnimationFrame(() => requestAnimationFrame(notify));
  }

  function maybeAutoWideScreen() {
    // ⚠ 자동 적용이 꺼져 있으면 '기다릴 것이 없다'고 즉시 알린다. 알리지 않으면 부모의
    // '준비 중' 오버레이가 올 리 없는 신호를 타임아웃까지 기다린다.
    // 단 저장값 로드 전의 false 는 '꺼짐'이 아니라 '아직 모름'이다. 그걸로 알려버리면
    // 로드가 끝나기도 전에 오버레이가 걷혀, 켜 둔 사람에게도 오버레이가 순간 번쩍이고
    // 사라진다(해당 증상). 로드가 끝난 뒤의 false 만 '꺼짐'으로 확정한다.
    if (!wideScreenSettingsLoaded) return;
    if (!wideScreenAuto) {
      stopWideScreenPolling();
      notifyWideScreenSettled();
      return;
    }
    if (!currentPageKey) return; // 라이브/다시보기 페이지에서만
    // ⚠ currentPageKey 는 PIP 유지 경로에서 남아 있을 수 있다. 현재 URL 이 실제로
    // 라이브/다시보기가 아니면 클릭하지 않는다 — 메인에서 viewmode 를 눌러 치지직이
    // body 에 overflow:hidden 을 남기는 것을 막는다(2중 안전장치).
    if (!getPageKey()) {
      stopWideScreenPolling();
      notifyWideScreenSettled(); // 대상 페이지가 아님 — 오버레이를 붙잡지 않는다
      return;
    }
    if (wideScreenAppliedForPage === currentPageKey) {
      stopWideScreenPolling();
      return; // 이미 이 미디어에 적용함
    }
    const now = Date.now();
    if (!wideScreenWaitStartedAt) resetWideScreenAttempt();
    const btn = findViewModeButton();
    // PIP 에서 막 돌아오는 중이면 버튼이 아직 PIP 플레이어 안에 있다. 거기서 누르지 않고
    // 플레이어가 제자리로 돌아올 때까지 '아직 준비 안 됨' 으로 기다린다.
    if (!isViewModeButtonReady(btn) || btn.closest("[class*='_type_pip_'], .pzp-pc--pip")) {
      // ⚠ 마감(8초)은 '페이지 전환 시점' 기준이라, 사양·네트워크가 느려 플레이어가
      // 늦게 뜨면 버튼이 나타나기도 전에 만료돼 자동 적용이 통째로 취소됐다.
      // 아직 viewmode 버튼이 없다는 건 컨트롤 UI 가 덜 준비됐다는 뜻이므로 '늦은' 게
      // 아니다. 상한(WIDE_SCREEN_MAX_WAIT_MS)까지만 연장해 무한 대기는 막는다.
      //
      // ⚠ 예전엔 여기 조건이 '<video> 가 아직 없을 때'였다. 그런데 팝업 iframe 처럼
      // 스크립트가 늦게 시작하는 경로에서는 첫 tick 시점에 video 는 이미 붙어 있고
      // 컨트롤(viewmode 버튼)만 늦게 붙는 구간이 흔하다. 그 구간에서는 연장이 한 번도
      // 걸리지 않아, 페이지 전환 기준 8초가 그대로 만료돼 자동 적용이 취소됐다
      // (팝업 넓은 화면이 간헐적으로만 먹던 원인). 판정 기준을 '버튼 유무'로 맞춘다.
      if (now - wideScreenWaitStartedAt < WIDE_SCREEN_MAX_WAIT_MS) {
        wideScreenRetryUntil = now + WIDE_SCREEN_RETRY_WINDOW_MS;
      }
      // 버튼이 아직 없음 — 재시도 마감 전이면 다시 시도한다.
      if (
        now - wideScreenWaitStartedAt >= WIDE_SCREEN_MAX_WAIT_MS ||
        now > wideScreenRetryUntil
      ) {
        settleWideScreenAttempt(); // 끝내 못 찾음 — 오버레이는 내려준다
      } else {
        // ⚠ tick 은 DOM 변이가 있어야 돌아간다. 플레이어가 자리를 잡고 조용해지면
        // 변이가 멈춰, 마감(8초)까지 재시도가 '한 번도' 일어나지 않을 수 있다.
        // 그래서 적용 전까지는 짧은 주기로 직접 폴링한다(적용되면 즉시 해제).
        startWideScreenPolling();
      }
      return;
    }
    const alreadyOn = isWideScreenOn(btn);
    if (alreadyOn) {
      settleWideScreenAttempt(wideScreenClickAttempts > 0);
      return;
    }

    // 설정 브리지가 늦게 확정된 경우에는 페이지 진입 때 만든 8초 창이 이미 지났을 수
    // 있다. 첫 클릭 기회는 항상 보장하고, 그 뒤 제한 시간 안에서만 재시도한다.
    if (!wideScreenClickAttempts && now > wideScreenRetryUntil) {
      wideScreenRetryUntil = now + WIDE_SCREEN_RETRY_WINDOW_MS;
      wideScreenWaitStartedAt = now;
    }
    if (now > wideScreenRetryUntil) {
      settleWideScreenAttempt();
      return;
    }
    if (now - wideScreenLastClickAt >= WIDE_SCREEN_CLICK_RETRY_MS) {
      try {
        btn.click();
        wideScreenClickAttempts += 1;
        wideScreenLastClickAt = now;
      } catch {}
    }
    // 클릭 직후 완료로 간주하지 않는다. React가 상태를 반영해 aria-label이
    // '좁은 화면'으로 바뀔 때까지 확인하며, 첫 클릭이 유실되면 제한적으로 다시 누른다.
    startWideScreenPolling();
  }

  // 페이지의 채널id를 비동기로 확보한 뒤 해당 채널 설정을 로드한다. 해석 도중
  // 페이지가 바뀌면(currentPageKey 변경) 결과를 버린다(race 방지).
  async function resolveAndLoadChannel(pageKey) {
    const channelId = await resolveChannelId(pageKey);
    if (currentPageKey !== pageKey) return; // 그새 페이지가 바뀜
    if (!channelId) {
      // 채널id 확보 실패 — 기본 설정으로 동작. 로드할 게 없으니 자동 활성화 허용.
      resetStateLoadRetry();
      stateLoaded = true;
      maybeAutoEnableMixer();
      return;
    }
    currentMediaId = channelId;
    // 채널id 확보 전 대기 중이던 사용자 변경이 있으면 먼저 저장(그 값이 storage 에 반영)
    // 하되, 로드는 '항상' 한다. 저장 직후 loaded 로 그 값(+전역 커스텀/기본값)을 다시
    // 받으므로 덮어쓰기 문제 없이 커스텀 프리셋·전역 기본값을 정상 복원한다. (예전엔
    // pendingUserEdit 이면 로드를 건너뛰어, 새 채널에서 커스텀 목록이 비고 전역값이
    // 원본으로 나타났다.)
    if (pendingUserEdit) {
      pendingUserEdit = false;
      saveState({ forcePresets: true }); // 대기 변경엔 커스텀 편집도 있을 수 있어 강제 저장
    }
    beginStateLoad(channelId); // loaded 수신 시 stateLoaded=true
  }

  // documentElement 전체(subtree childList)를 감시하므로 라이브 채팅·재생 UI 변이가
  // 초당 수십~수백 번 콜백을 부른다. tick은 findPlayer/querySelector를 여러 번 도는
  // 무거운 작업이라, 매 변이마다 실행하면 페이지가 버벅인다. 디바운스로 변이가 몰려도
  // '250ms에 1회'만 tick을 돌린다(우리 버튼 주입이 유발한 변이도 같은 창에 흡수돼
  // 재진입 폭주가 없다). 예전 80ms 때는 채팅 폭주 방송에서 tick이 초당 ~12회 돌아
  // 메인스레드의 ~58%를 차지했고(프로파일 실측), 미디어 파이프라인을 굶겨 간헐 버퍼링과
  // 렌더러 메모리 증가의 주 원인이 됐다. 버튼/효과 보정은 4회/초로 충분하다.
  const CHAT_STREAM_SELECTOR =
    "[role='log'], [class*='live_chatting_list_container'], [class*='vod_chatting_list_container']";
  let tickTimer = 0;
  let tickIdleHandle = 0;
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
    if (document.hidden) return;
    // 플레이어 재렌더는 플레이어 쪽 DOM 변이로 별도 감지된다. 믹서가 켜져 있어도
    // 채팅 행 변화만으로 플레이어 탐색과 그래프 점검을 반복하지 않는다.
    if (mutations?.length && mutations.every(isChatStreamOnlyMutation)) {
      return;
    }
    if (tickTimer || tickIdleHandle) return;
    tickTimer = window.setTimeout(() => {
      tickTimer = 0;
      // 백그라운드 탭에선 UI 보정이 무의미하다. 복귀 시 visibilitychange 경로가 현재
      // 플레이어 상태를 한 번 전부 보정한다.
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
    }, 250);
  }
  let observer = null;
  function startMixerObserver() {
    if (observer || document.hidden) return;
    observer = new MutationObserver(scheduleTick);
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }
  function stopMixerObserver() {
    observer?.disconnect();
    observer = null;
    if (tickTimer) clearTimeout(tickTimer);
    tickTimer = 0;
    if (tickIdleHandle) window.cancelIdleCallback?.(tickIdleHandle);
    tickIdleHandle = 0;
  }
  window.addEventListener("pagehide", () => {
    flushPendingStateSave();
    stopMixerObserver();
    stopSeekBarRender();
  });
  startMixerObserver();
  // 휠 볼륨은 플레이어 버튼 생성 여부와 독립된 document 위임 기능이다. tick이 클립
  // 에디터/비플레이어 경로에서 일찍 끝나거나 UI를 이미 안정 상태로 판단해도 빠지지 않게
  // 부트스트랩에서 먼저 등록한다(함수 내부 멱등 가드로 중복 등록되지 않음).
  bindVolumeTooltipDelegation();
  tick();
})();

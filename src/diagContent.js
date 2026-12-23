// 치즈 플래터 - 문제 진단 기록(치지직 페이지, ISOLATED, 최상위 문서만)
//
// 설정 > 문제 진단에서 기록을 시작하면(cheeseDiagState) 이 탭이 정해진 시간 동안 아래를 기록한다.
//   env  환경(브라우저·OS·화면·확장 버전·숨긴 기능)     nav  페이지 이동(가린 경로)
//   vis  탭 숨김·표시                                  lt   긴 작업(50ms 이상)
//   err  확장 스크립트 오류(가린 글)                    mark 사용자가 누른 '문제 발생' 표시
//   v    video 이벤트(waiting·playing·seeking·ratechange·resize 등, kind live|video)
//   s    표본(2초): 앞쪽 버퍼·라이브 끝까지(라이브)·배속·멈춤 여부·광고 중·프레임 드랍
//   ad   광고가 나타나고 사라진 때(본 영상의 멈춤·버퍼와 구분한다)
//   view 화면 모드(좁은·넓은·전체 화면)와 플레이어가 그려지는 크기
//   m    MAIN world(audioMixer.js)가 알린 확장 동작: 따라잡기·즉시 이동·멈춤 복구·지연(이미 잰 값)·
//        다시보기 속도 조절·속도 기억
// 기록은 탭마다 200개 덩어리로 chrome.storage.local(cheeseDiagLog:*)에 쓰고, 설정 화면이 모아 요약한다.
//
// ⚠ 읽기 전용: 이벤트·DOM·URL·video 요소 속성만 읽는다. 치지직 플레이어 함수는 부르지 않는다.
// ⚠ 개인정보: 채팅·닉네임·사용자 ID·쿠키·영상 주소 토큰은 남기지 않는다. 경로의 채널·번호는 가린다.
(() => {
  "use strict";
  const D = globalThis.CheeseDiagnostics;
  if (!D || window.top !== window || globalThis.__cheeseDiagContent) return;
  globalThis.__cheeseDiagContent = true;

  const SAMPLE_MS = 2000;
  const FLUSH_MS = 4000;
  const NAV_POLL_MS = 500;
  const VIDEO_EVENTS = ["waiting", "stalled", "playing", "pause", "play", "seeking", "seeked", "ratechange", "resize", "error", "emptied", "ended"];
  const MAIN_EVENTS = new Set(["catchup-start", "catchup-stop", "live-jump", "stall-fix", "gap-skip", "catchup-resume", "catchup-rate-restore", "rewind-buffer", "rewind-buffer-held", "netlag-notice", "latency", "vod-speed"]);
  const MAIN_FIELDS = ["source", "mode", "via", "rate", "v", "target"];
  const PILL_ID = "cheese-diag-pill";
  // 설정 '영상 화면에서만 알약 보기'(기본 꺼짐). 켜면 라이브·다시보기 화면에만 알약을 띄우고, 다른 탭은 알약 없이 기록만 한다.
  const PILL_VIDEO_ONLY_KEY = "cheeseDiagPillVideoOnly";
  const PILL_PAGES = new Set(["live", "video"]);
  let pillVideoOnly = false;
  const pillAllowed = () => !pillVideoOnly || PILL_PAGES.has(D.pageKind(location.pathname));

  const storage = chrome.storage.local;
  const TAB = D.randomHex(4); // 이 문서
  let BROWSER_TAB = TAB; // 같은 브라우저 탭(새로고침해도 같다) — 탭 수를 셀 때 쓴다
  try {
    BROWSER_TAB = sessionStorage.getItem("cheeseDiagTab") || TAB;
    sessionStorage.setItem("cheeseDiagTab", BROWSER_TAB);
  } catch {}

  let state = null;
  let active = false;
  let chunk = 0;
  let current = [];
  let total = 0;
  let marks = 0;
  let dirty = false;
  let flushTimer = 0;
  let sampleTimer = 0;
  let navTimer = 0;
  let stopTimer = 0;
  let tickTimer = 0;
  let longTaskObserver = null;
  let lastPath = "";
  let video = null;
  let videoKind = "";
  let lastFrames = null;
  let lastTime = 0; // 탐색 직전 재생 위치(seeking 때는 currentTime 이 이미 옮겨 간 자리다)
  let adOn = false;

  const round = (v, digits = 2) => (Number.isFinite(v) ? Number(v.toFixed(digits)) : null);

  function push(record) {
    if (!active) return;
    // 넘치면 표본(s)부터 버린다. 사건 기록은 끝까지 남긴다.
    if (total >= D.MAX_RECORDS_PER_TAB && (record.k === "s" || total >= D.MAX_RECORDS_PER_TAB * 1.2)) return;
    record.t ??= Date.now();
    record.tab = TAB;
    record.bt = BROWSER_TAB;
    current.push(record);
    total += 1;
    dirty = true;
    if (current.length >= D.CHUNK_SIZE) void flush();
  }

  async function flush() {
    if (!state || !dirty) return;
    dirty = false;
    const key = D.logKey(state.id, TAB, chunk);
    const records = current.slice();
    if (current.length >= D.CHUNK_SIZE) {
      chunk += 1;
      current = [];
    }
    try {
      await storage.set({ [key]: records });
    } catch {}
  }

  // ── 환경 ──
  function browserInfo() {
    const ua = navigator.userAgent || "";
    const brands = navigator.userAgentData?.brands || [];
    const known = brands.find((b) => /Edge|Whale|Opera|Brave|Vivaldi/i.test(b.brand))
      || brands.find((b) => /Chrome/i.test(b.brand));
    let browser = known ? `${known.brand.replace("Google ", "")} ${known.version}` : "";
    if (!browser) {
      const m = /(Firefox|Edg|Whale|OPR|Chrome)\/(\d+)/.exec(ua);
      browser = m ? `${{ Edg: "Edge", OPR: "Opera" }[m[1]] || m[1]} ${m[2]}` : "알 수 없음";
    }
    const platform = navigator.userAgentData?.platform
      || (/Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "");
    return { browser, os: platform };
  }

  async function recordEnv() {
    let hidden = {};
    try {
      hidden = (await storage.get("cheeseFeatureHidden"))?.cheeseFeatureHidden || {};
    } catch {}
    // 저장값(true·false)만 남긴다. 키마다 뜻이 달라(켬·숨김) 켜고 끔은 설정 화면이 이름을 붙이며 푼다.
    const stored = (value) =>
      Object.keys(hidden).filter((key) => hidden[key] === value && /^[A-Za-z0-9]+$/.test(key)).sort();
    push({
      k: "env",
      ...browserInfo(),
      cpu: navigator.hardwareConcurrency || null,
      mem: navigator.deviceMemory || null,
      screen: `${screen.width}×${screen.height}@${round(devicePixelRatio, 2)}x`,
      viewport: `${innerWidth}×${innerHeight}`,
      ext: chrome.runtime.getManifest?.().version || "",
      features: stored(true),
      featuresOff: stored(false),
    });
  }

  // ── 페이지 ──
  function checkNav() {
    const path = location.pathname;
    if (path === lastPath) return;
    const first = !lastPath;
    lastPath = path;
    const record = { k: "nav", path: D.sanitizePath(path, state.salt), kind: D.pageKind(path) };
    // 기록을 시작한 첫 이동이 막 연 문서면 연 지 얼마나 됐는지 남긴다('처음 재생까지'를 문서를 연 때부터 잰다).
    const ago = Math.round(performance.now());
    if (first && ago < 30000) record.ago = ago;
    push(record);
    lastFrames = null;
    // 영상 화면에서만 보기면 페이지를 옮길 때 알약을 띄우거나 내린다.
    if (pillVideoOnly) renderPill();
  }

  function onVisibility() {
    push({ k: "vis", hidden: document.hidden ? 1 : 0 });
    if (document.hidden) void flush();
  }

  function onError(event) {
    const file = String(event.filename || "");
    if (!file.includes(chrome.runtime.id)) return; // 확장 스크립트 오류만
    push({
      k: "err",
      src: `${file.split("/").pop()}:${event.lineno || 0}`,
      msg: D.sanitizeText(event.message, state.salt),
    });
  }

  function startLongTasks() {
    try {
      longTaskObserver = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) push({ k: "lt", t: Math.round(performance.timeOrigin + entry.startTime), d: Math.round(entry.duration) });
      });
      longTaskObserver.observe({ type: "longtask", buffered: false });
    } catch {
      longTaskObserver = null;
    }
  }

  // ── video ──
  function findLiveVideo() {
    return document.querySelector(".pzp-pc video") || document.querySelector(".webplayer-internal-core video") || null;
  }

  const AD_CONTAINER_SEL = "[data-role='adVideoContainerEl'], .vod_player_wrap";
  function visible(el) {
    const box = el.getBoundingClientRect();
    if (!box.width || !box.height) return false;
    const style = getComputedStyle(el);
    return style.display !== "none" && style.visibility !== "hidden";
  }

  // ⚠ 다시보기는 플레이어 안에 영상이 여럿이다(실측: 페이지를 옮기면 대기 중인 빈 영상이 함께 생긴다). 첫 번째만 보면
  //   빈 영상에 붙는다. 광고 영상을 빼고, 보이고 불러온 것 중 가장 큰 것을 고른다. 광고 동안 본 영상이 가려지면
  //   붙여 둔 영상을 그대로 둔다(다시 붙이면 '처음 재생까지'가 새로 시작된다).
  function findVodVideo() {
    const all = [...document.querySelectorAll(".pzp-pc video, .webplayer-internal-core video")]
      .filter((v) => !v.closest(AD_CONTAINER_SEL) && v.title !== "Advertisement");
    const best = all
      .filter((v) => v.readyState >= 1 && !v.ended && visible(v))
      .map((v) => ({ v, area: v.getBoundingClientRect().width * v.getBoundingClientRect().height }))
      .sort((a, b) => b.area - a.area)[0]?.v;
    if (best) return best;
    if (video && video.isConnected && videoKind === "video" && all.includes(video)) return video;
    return all[0] || null;
  }

  // 광고가 화면에 있는가(content.js isAdPlaying 과 같은 기준: 채팅 안 배너는 빼고, 실제로 그려진 것만).
  const AD_MARKER_SEL =
    "[class*='pzp-ad'], .pzp-ad-click-through-button, [data-role='adVideoContainerEl'], .vod_player_wrap, [data-role='skipBtn'], .ad_info_area, [aria-label*='광고']";
  function adVisible() {
    for (const el of document.querySelectorAll(AD_MARKER_SEL)) {
      if (el.closest("aside#aside-chatting, aside#vod-aside, #cheese-diag-pill")) continue;
      if (visible(el)) return true;
    }
    return false;
  }

  function checkAd() {
    const on = Boolean(video) && adVisible();
    if (on !== adOn) {
      adOn = on;
      push({ k: "ad", kind: videoKind, on: on ? 1 : 0 });
    }
    return on;
  }

  function bufferAhead(v) {
    try {
      const t = v.currentTime;
      for (let i = 0; i < v.buffered.length; i += 1) {
        if (v.buffered.start(i) <= t + 0.1 && t <= v.buffered.end(i)) return v.buffered.end(i) - t;
      }
      return 0;
    } catch {
      return null;
    }
  }

  function edgeGap(v) {
    try {
      if (!v.seekable?.length) return null;
      const end = v.seekable.end(v.seekable.length - 1);
      return Number.isFinite(end) ? end - v.currentTime : null;
    } catch {
      return null;
    }
  }

  function onVideoEvent(event) {
    const v = event.currentTarget;
    const record = { k: "v", kind: videoKind, e: event.type, ba: round(bufferAhead(v)) };
    if (event.type === "seeking") {
      record.from = round(lastTime, 1);
      record.ct = round(v.currentTime, 1);
      record.p = v.paused ? 1 : 0;
    }
    if (event.type === "seeked") record.ct = round(v.currentTime, 1);
    if (event.type === "seeked" || event.type === "playing") lastTime = v.currentTime;
    if (event.type === "ratechange") record.rate = round(v.playbackRate, 3);
    if (event.type === "resize") record.size = `${v.videoWidth}×${v.videoHeight}`;
    if (event.type === "error") record.code = v.error?.code || 0;
    push(record);
  }

  function onTimeUpdate(event) {
    if (!event.currentTarget.seeking) lastTime = event.currentTarget.currentTime;
  }

  function attachVideo(next, kind = "") {
    if (video === next && videoKind === kind) return;
    if (video) {
      VIDEO_EVENTS.forEach((type) => video.removeEventListener(type, onVideoEvent));
      video.removeEventListener("timeupdate", onTimeUpdate);
    }
    video = next;
    videoKind = next ? kind : "";
    lastFrames = null;
    if (!video) {
      adOn = false;
      return;
    }
    lastTime = video.currentTime || 0;
    VIDEO_EVENTS.forEach((type) => video.addEventListener(type, onVideoEvent));
    video.addEventListener("timeupdate", onTimeUpdate, { passive: true });
    push({
      k: "v",
      kind,
      e: "attach",
      size: `${video.videoWidth}×${video.videoHeight}`,
      rate: round(video.playbackRate, 3),
      p: video.paused ? 1 : 0,
      rs: video.readyState,
    });
  }

  // ── 화면 모드 ──
  // 좁은·넓은 화면은 플레이어 버튼 이름으로 안다(실측: 넓은 화면이면 버튼 이름이 '좁은 화면'으로 바뀐다).
  // 전체 화면은 document.fullscreenElement. 모드나 플레이어가 그려지는 크기가 바뀌면 view 로 남긴다.
  let lastView = "";
  let lastMode = "";
  // ⚠ 광고 중에는 이 버튼이 없다(실측) → 모드를 모르면 직전 모드를 그대로 둔다.
  function viewMode() {
    if (document.fullscreenElement) return "full";
    const button = document.querySelector(".pzp-viewmode-button")
      || document.querySelector('button[aria-label="좁은 화면"], button[aria-label="넓은 화면"]');
    const label = button?.getAttribute("aria-label") || "";
    if (label.startsWith("좁은 화면")) return "wide";
    if (label.startsWith("넓은 화면")) return "narrow";
    return lastMode;
  }

  function playerSize() {
    const box = video?.getBoundingClientRect?.();
    return box && box.width ? `${Math.round(box.width)}×${Math.round(box.height)}` : "";
  }

  function checkView() {
    if (!video) {
      lastView = "";
      return "";
    }
    const mode = viewMode();
    lastMode = mode;
    const size = playerSize();
    const key = `${mode}:${size}`;
    if (key !== lastView) {
      lastView = key;
      push({ k: "view", kind: videoKind, mode, size, dpr: round(devicePixelRatio, 2) });
    }
    return mode;
  }

  function onFullscreenChange() {
    checkView();
    movePill();
  }

  function sample() {
    checkNav();
    const page = D.pageKind(location.pathname);
    if (page === "live" && state.areas.includes("live")) attachVideo(findLiveVideo(), "live");
    else if (page === "video" && state.areas.includes("vod")) attachVideo(findVodVideo(), "video");
    else attachVideo(null);
    if (!video) return;
    const ad = checkAd();
    let df = null;
    let tf = null;
    try {
      const q = video.getVideoPlaybackQuality?.();
      if (q) {
        if (lastFrames) {
          df = Math.max(0, q.droppedVideoFrames - lastFrames.dropped);
          tf = Math.max(0, q.totalVideoFrames - lastFrames.total);
        }
        lastFrames = { dropped: q.droppedVideoFrames, total: q.totalVideoFrames };
      }
    } catch {}
    const vm = checkView();
    push({
      k: "s",
      kind: videoKind,
      vm,
      ba: round(bufferAhead(video)),
      le: videoKind === "live" ? round(edgeGap(video)) : null,
      ad: ad ? 1 : 0,
      rate: round(video.playbackRate, 3),
      rs: video.readyState,
      p: video.paused ? 1 : 0,
      hidden: document.hidden ? 1 : 0,
      df,
      tf,
    });
  }

  // ── MAIN world 다리 ──
  function tellMain() {
    try {
      window.postMessage({ source: "cheese-diag-state", recording: active }, location.origin);
    } catch {}
  }

  function onMessage(event) {
    if (event.source !== window) return;
    const data = event.data;
    if (data?.source === "cheese-diag-state-request") {
      tellMain();
      return;
    }
    if (!active || data?.source !== "cheese-diag-event" || !MAIN_EVENTS.has(data.kind)) return;
    const record = { k: "m", e: data.kind };
    for (const field of MAIN_FIELDS) {
      const value = data.data?.[field];
      if (typeof value === "number" && Number.isFinite(value)) record[field] = round(value, 3);
      else if (typeof value === "string" && /^[a-z-]{1,20}$/.test(value)) record[field] = value;
    }
    push(record);
  }

  // ── 알약(기록 중 표시) ──
  // 기본 자리는 채팅 쪽 위(채팅 머리 바로 아래, 채팅 메뉴 버튼은 피한다). 넓은 화면에서 왼쪽 아래는 영상의
  // 자막·조작 줄을 가렸다. 끌어 옮긴 자리는 storage.session 에 남겨 탭끼리 함께 쓰고, 브라우저를 닫으면 잊는다.
  // 메뉴는 올리면(호버) 열린다. 누르기도 그대로 둔다(키보드·터치).
  const POS_KEY = "cheeseDiagPillPos";
  const EDGE = 12;
  const CHAT_HEADER_PX = 44; // 채팅 머리 높이(실측 42~44px)
  const DRAG_PX = 4;
  const HOVER_CLOSE_MS = 280;
  const DONE_HIDE_MS = 90000;
  const COMPACT_MS = 5000; // 손대지 않으면 이만큼 뒤 빨간 점·시간만 남긴다
  const COPIED_HIDE_MS = 900; // 완료 카드에서 복사한 뒤 체크를 보여 주고 닫는 시간
  const CHECK_SVG = `<svg class="cheese-diag-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;
  const sessionStore = chrome.storage.session || null;
  let pillPos = null; // 끌어 놓은 자리 {left|right, top}
  let fullPos = null; // 전체 화면에서 끌어 놓은 자리(이 페이지에서만, 일반 화면 자리는 그대로 둔다)
  let finished = null; // 완료 카드 {total, marks, stateId}
  let finishTimer = 0;
  let hoverTimer = 0;
  let compactTimer = 0;
  let drag = null;
  let suppressClick = false;

  async function loadPillPos() {
    try {
      const value = sessionStore
        ? (await sessionStore.get(POS_KEY))?.[POS_KEY]
        : JSON.parse(sessionStorage.getItem(POS_KEY) || "null");
      pillPos = validPos(value);
    } catch {
      pillPos = null;
    }
    placePill();
  }

  function savePillPos() {
    try {
      if (sessionStore) void sessionStore.set({ [POS_KEY]: pillPos });
      else sessionStorage.setItem(POS_KEY, JSON.stringify(pillPos));
    } catch {}
  }

  // 자리는 {right, top}(오른쪽 끝 기준) 또는 {left, top}. 오른쪽 절반의 알약은 오른쪽 끝을 기준으로 붙여,
  // 줄어들거나(작게 보기) 늘어나도 채팅 쪽 끝이 움직이지 않게 한다.
  function defaultPillPos() {
    const chat = [...document.querySelectorAll("aside#aside-chatting, aside#vod-aside")]
      .map((el) => el.getBoundingClientRect())
      .find((box) => box.width > 120 && box.height > 200);
    if (chat) {
      const top = Math.max(0, chat.top) + CHAT_HEADER_PX + 6;
      const chatOnRight = chat.left + chat.width / 2 > innerWidth / 2;
      return chatOnRight
        ? { right: innerWidth - Math.min(chat.right, innerWidth) + EDGE, top }
        : { left: Math.max(0, chat.left) + EDGE, top };
    }
    const header = document.querySelector("header")?.getBoundingClientRect();
    const top = header && header.bottom > 0 && header.bottom < 160 ? header.bottom + EDGE : EDGE;
    return { right: EDGE + 4, top };
  }

  function validPos(value) {
    return value && Number.isFinite(value.top) && (Number.isFinite(value.left) || Number.isFinite(value.right)) ? value : null;
  }

  // 전체 화면이면 전체 화면 요소 안에 둔다(밖에 두면 그려지지 않는다). 나오면 본문으로 되돌린다.
  function pillHost() {
    const full = document.fullscreenElement;
    return full && full.tagName !== "VIDEO" ? full : document.body || document.documentElement;
  }

  function movePill() {
    const pill = document.getElementById(PILL_ID);
    if (!pill) return;
    const host = pillHost();
    if (pill.parentNode !== host) host.append(pill);
    placePill();
  }

  function placePill() {
    const pill = document.getElementById(PILL_ID);
    if (!pill || drag) return;
    const pos = document.fullscreenElement
      ? fullPos || { right: EDGE + 4, top: EDGE + 4 } // 전체 화면: 오른쪽 위(채팅이 없다)
      : pillPos || defaultPillPos();
    const width = pill.offsetWidth || 160;
    const height = pill.querySelector(".cheese-diag-pill-main")?.offsetHeight || 32;
    const top = Math.round(Math.min(Math.max(4, pos.top), innerHeight - height - 4));
    const end = Number.isFinite(pos.right);
    if (end) {
      pill.style.left = "auto";
      pill.style.right = `${Math.round(Math.min(Math.max(4, pos.right), innerWidth - width - 4))}px`;
    } else {
      pill.style.right = "auto";
      pill.style.left = `${Math.round(Math.min(Math.max(4, pos.left), innerWidth - width - 4))}px`;
    }
    pill.style.top = `${top}px`;
    // 화면 위쪽이면 메뉴·카드를 아래로, 아래쪽이면 위로 연다. 오른쪽 기준이면 오른쪽 끝에 맞춘다.
    pill.classList.toggle("is-upward", top > innerHeight / 2);
    pill.classList.toggle("is-end", end);
  }

  // 작게 보기: 기록 중 알약에 5초 동안 손대지 않으면(호버·초점 없음) 빨간 점과 시간만 남긴다.
  function setCompact(on) {
    document.getElementById(PILL_ID)?.classList.toggle("is-compact", Boolean(on && active && !finished));
  }

  function scheduleCompact() {
    clearTimeout(compactTimer);
    compactTimer = setTimeout(() => {
      const pill = document.getElementById(PILL_ID);
      if (!pill || drag || pill.matches(":hover, :focus-within")) return;
      setCompact(true);
    }, COMPACT_MS);
  }

  function setMenuOpen(open) {
    const pill = document.getElementById(PILL_ID);
    const menu = pill?.querySelector(".cheese-diag-pill-menu");
    if (!menu || (open && finished)) return;
    menu.hidden = !open;
    pill.querySelector(".cheese-diag-pill-main").setAttribute("aria-expanded", String(open));
    if (open) updatePillText();
  }

  function clockText(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  }

  function createPill() {
    const pill = document.createElement("div");
    pill.id = PILL_ID;
    pill.className = "cheese-diag-pill";
    pill.innerHTML =
      `<button type="button" class="cheese-diag-pill-main" aria-expanded="false" aria-haspopup="true" title="끌어서 옮길 수 있습니다">` +
      `<span class="cheese-diag-pill-dot" aria-hidden="true"></span>${CHECK_SVG}` +
      `<span class="cheese-diag-pill-label">진단 기록 중</span>` +
      `<time class="cheese-diag-pill-time"></time></button>` +
      // 메뉴·완료 카드·안내는 알약 기준으로 띄운다(열어도 알약 크기·자리가 그대로다).
      `<div class="cheese-diag-pill-pop">` +
      `<div class="cheese-diag-pill-menu" role="menu" hidden>` +
      `<button type="button" role="menuitem" data-diag-action="mark">⚑ 지금 문제 발생 표시</button>` +
      `<button type="button" role="menuitem" data-diag-action="stop">■ 기록 멈춤</button>` +
      `<p class="cheese-diag-pill-info"></p></div>` +
      `<div class="cheese-diag-done" role="status" hidden>` +
      `<p class="cheese-diag-done-title">진단이 완료되었습니다</p>` +
      `<p class="cheese-diag-done-info"></p>` +
      `<div class="cheese-diag-done-actions">` +
      `<button type="button" class="is-primary" data-diag-action="copy"><span>요약 복사</span>${CHECK_SVG}</button>` +
      `<button type="button" data-diag-action="open">설정에서 보기</button></div>` +
      `<button type="button" class="cheese-diag-done-close" data-diag-action="close" aria-label="닫기">✕</button></div>` +
      `<p class="cheese-diag-pill-toast" role="status" hidden></p></div>`;
    pill.addEventListener("click", onPillClick);
    pill.addEventListener("pointerenter", () => {
      clearTimeout(hoverTimer);
      clearTimeout(compactTimer);
      setCompact(false);
      if (!drag) setMenuOpen(true);
    });
    pill.addEventListener("pointerleave", () => {
      clearTimeout(hoverTimer);
      hoverTimer = setTimeout(() => setMenuOpen(false), HOVER_CLOSE_MS);
      scheduleCompact();
    });
    pill.addEventListener("focusin", () => {
      clearTimeout(compactTimer);
      setCompact(false);
    });
    pill.addEventListener("focusout", scheduleCompact);
    pill.addEventListener("keydown", (event) => {
      if (event.key === "Escape") setMenuOpen(false);
    });
    pill.querySelector(".cheese-diag-pill-main").addEventListener("pointerdown", onDragStart);
    // 전체 화면에서는 알약이 플레이어 안에 있다. 치지직은 플레이어를 누르면 일시정지하고 키로 조작하므로
    // 알약 안의 누름·키는 플레이어로 보내지 않는다(우리 처리는 위에서 이미 끝났다).
    for (const type of ["pointerdown", "mousedown", "mouseup", "click", "dblclick", "contextmenu", "wheel", "keydown", "keyup"]) {
      pill.addEventListener(type, (event) => event.stopPropagation());
    }
    pillHost().append(pill);
    return pill;
  }

  function updatePillText() {
    const pill = document.getElementById(PILL_ID);
    if (!pill || !state || finished) return;
    const now = Date.now();
    pill.querySelector(".cheese-diag-pill-time").textContent = clockText(now - state.startedAt);
    pill.querySelector(".cheese-diag-pill-info").textContent =
      `이 탭 기록 ${total.toLocaleString("ko-KR")}개 · 표시 ${marks}번 · ${clockText(state.until - now)} 뒤 자동으로 멈춥니다`;
  }

  function renderPill() {
    let pill = document.getElementById(PILL_ID);
    if ((!active && !finished) || !pillAllowed()) {
      pill?.remove();
      return;
    }
    if (!pill) pill = createPill();
    pill.classList.toggle("is-done", Boolean(finished));
    if (finished) setCompact(false);
    pill.querySelector(".cheese-diag-pill-label").textContent = finished ? "진단 완료" : "진단 기록 중";
    pill.querySelector(".cheese-diag-done").hidden = !finished;
    if (finished) {
      setMenuOpen(false);
      pill.querySelector(".cheese-diag-pill-time").textContent = "";
      pill.querySelector(".cheese-diag-done-info").textContent =
        `이 탭 기록 ${finished.total.toLocaleString("ko-KR")}개 · 문제 표시 ${finished.marks}번`;
    }
    updatePillText();
    placePill();
  }

  // 완료: 알약이 체크로 바뀌고 카드가 붙는다(이 탭에서 기록한 것이 있을 때만).
  function showFinished(record) {
    if (!record.total) return;
    finished = record;
    clearTimeout(finishTimer);
    finishTimer = setTimeout(hideFinished, DONE_HIDE_MS);
    renderPill();
  }

  function hideFinished() {
    finished = null;
    clearTimeout(finishTimer);
    renderPill();
  }

  function onDragStart(event) {
    if (event.button !== 0) return;
    const pill = document.getElementById(PILL_ID);
    const box = pill.getBoundingClientRect();
    drag = { x: event.clientX, y: event.clientY, left: box.left, top: box.top, moved: false, pointerId: event.pointerId };
    addEventListener("pointermove", onDragMove, true);
    addEventListener("pointerup", onDragEnd, true);
    addEventListener("pointercancel", onDragEnd, true);
  }

  function onDragMove(event) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < DRAG_PX) return;
    const pill = document.getElementById(PILL_ID);
    if (!drag.moved) {
      drag.moved = true;
      pill.classList.add("is-dragging");
      setMenuOpen(false);
    }
    event.preventDefault();
    const width = pill.offsetWidth || 160;
    const height = pill.querySelector(".cheese-diag-pill-main")?.offsetHeight || 32;
    pill.style.right = "auto";
    pill.style.left = `${Math.round(Math.min(Math.max(4, drag.left + dx), innerWidth - width - 4))}px`;
    pill.style.top = `${Math.round(Math.min(Math.max(4, drag.top + dy), innerHeight - height - 4))}px`;
  }

  function onDragEnd(event) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    removeEventListener("pointermove", onDragMove, true);
    removeEventListener("pointerup", onDragEnd, true);
    removeEventListener("pointercancel", onDragEnd, true);
    const pill = document.getElementById(PILL_ID);
    const moved = drag.moved;
    drag = null;
    if (!moved || !pill) return;
    pill.classList.remove("is-dragging");
    suppressClick = true; // 끈 뒤 따라오는 click 은 메뉴를 열지 않는다
    setTimeout(() => { suppressClick = false; }, 0);
    const box = pill.getBoundingClientRect();
    const pos = box.left + box.width / 2 > innerWidth / 2
      ? { right: Math.round(innerWidth - box.right), top: Math.round(box.top) }
      : { left: Math.round(box.left), top: Math.round(box.top) };
    if (document.fullscreenElement) {
      fullPos = pos;
    } else {
      pillPos = pos;
      savePillPos();
    }
    placePill();
  }

  function toast(text) {
    const box = document.querySelector(`#${PILL_ID} .cheese-diag-pill-toast`);
    if (!box) return;
    box.textContent = text;
    box.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { box.hidden = true; }, 1800);
  }

  async function copySummary(button) {
    let text = "";
    try {
      const saved = D.normalizeState((await storage.get(D.STATE_KEY))?.[D.STATE_KEY]);
      const keys = (await storage.getKeys?.() || Object.keys(await storage.get(null)))
        .filter((key) => D.parseLogKey(key)?.id === saved?.id);
      const data = keys.length ? await storage.get(keys) : {};
      const records = keys.flatMap((key) => (Array.isArray(data[key]) ? data[key] : []));
      if (saved && records.length) {
        text = D.createExport({ state: saved, records, version: chrome.runtime.getManifest?.().version || "" }).summaryText;
      }
    } catch {}
    let ok = false;
    if (text) {
      try {
        await navigator.clipboard.writeText(text);
        ok = true;
      } catch {}
    }
    if (ok) {
      button.classList.remove("is-copied");
      void button.offsetWidth; // 체크 애니메이션을 다시 시작한다
      button.classList.add("is-copied");
      button.querySelector("span").textContent = "복사됨";
      // 체크를 잠깐 보여 준 뒤 알약과 카드를 함께 닫는다.
      setTimeout(hideFinished, COPIED_HIDE_MS);
    } else {
      toast(text ? "복사하지 못했습니다. 설정에서 복사해 주세요." : "요약을 만들 기록이 없습니다.");
    }
  }

  function onPillClick(event) {
    if (suppressClick) return;
    const action = event.target.closest("[data-diag-action]")?.dataset.diagAction;
    // 알약을 누르면 연다(닫지 않는다). 올려서 이미 열린 메뉴가 이어진 누름에 닫히면 헷갈렸다.
    // 닫기는 벗어나기 또는 Esc.
    if (event.target.closest(".cheese-diag-pill-main")) {
      if (!finished) setMenuOpen(true);
      return;
    }
    if (action === "mark" && active) {
      marks += 1;
      push({ k: "mark", kind: D.pageKind(location.pathname) });
      void flush();
      setMenuOpen(false);
      toast(`문제 발생을 표시했습니다 (${marks}번째)`);
      updatePillText();
      scheduleCompact();
      return;
    }
    if (action === "stop" && active) {
      void storage.set({ [D.STATE_KEY]: { ...state, stoppedAt: Date.now() } });
      return;
    }
    if (action === "copy") {
      void copySummary(event.target.closest("button"));
      return;
    }
    if (action === "open") {
      try {
        chrome.runtime.sendMessage({ type: "CHEESE_OPEN_SETTINGS_PAGE", url: chrome.runtime.getURL("settings.html?view=tab&tab=diagnostics") });
      } catch {}
      hideFinished(); // 설정을 열었으면 알약과 카드는 할 일을 다 했다
      return;
    }
    if (action === "close") hideFinished();
  }

  addEventListener("resize", placePill);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "session" && changes[POS_KEY]) {
      pillPos = validPos(changes[POS_KEY].newValue);
      placePill();
    }
  });

  // ── 시작·멈춤 ──
  function start(next) {
    if (active && state?.id === next.id) {
      state = next;
      return;
    }
    if (active) stop();
    state = next;
    active = true;
    finished = null;
    clearTimeout(finishTimer);
    chunk = 0;
    current = [];
    total = 0;
    marks = 0;
    lastPath = "";
    lastView = "";
    lastMode = "";
    adOn = false;
    void recordEnv();
    checkNav();
    push({ k: "vis", hidden: document.hidden ? 1 : 0 });
    startLongTasks();
    addEventListener("error", onError, true);
    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("fullscreenchange", onFullscreenChange);
    addEventListener("pagehide", flush);
    flushTimer = setInterval(() => void flush(), FLUSH_MS);
    sampleTimer = setInterval(sample, SAMPLE_MS);
    navTimer = setInterval(checkNav, NAV_POLL_MS);
    tickTimer = setInterval(() => {
      updatePillText();
      placePill(); // 넓은 화면 전환 등으로 채팅 자리가 바뀌면 따라간다
    }, 1000);
    stopTimer = setTimeout(() => stop(), Math.max(0, state.until - Date.now()));
    sample();
    tellMain();
    renderPill();
    void loadPillPos();
    scheduleCompact();
  }

  function stop() {
    if (!active) return;
    push({ k: "end" });
    void flush();
    active = false;
    clearInterval(flushTimer);
    clearInterval(sampleTimer);
    clearInterval(navTimer);
    clearInterval(tickTimer);
    clearTimeout(stopTimer);
    longTaskObserver?.disconnect();
    longTaskObserver = null;
    removeEventListener("error", onError, true);
    document.removeEventListener("visibilitychange", onVisibility);
    document.removeEventListener("fullscreenchange", onFullscreenChange);
    removeEventListener("pagehide", flush);
    attachVideo(null);
    tellMain();
    showFinished({ total, marks, stateId: state?.id || "" });
    renderPill();
  }

  function apply(raw) {
    const next = D.normalizeState(raw);
    if (next && D.isRecording(next)) start(next);
    else stop();
  }

  addEventListener("message", onMessage);
  storage.get([D.STATE_KEY, PILL_VIDEO_ONLY_KEY]).then((data) => {
    pillVideoOnly = data?.[PILL_VIDEO_ONLY_KEY] === true;
    apply(data?.[D.STATE_KEY]);
  }).catch(() => {});
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes[PILL_VIDEO_ONLY_KEY]) {
      pillVideoOnly = changes[PILL_VIDEO_ONLY_KEY].newValue === true;
      renderPill();
    }
    if (changes[D.STATE_KEY]) apply(changes[D.STATE_KEY].newValue);
  });
})();

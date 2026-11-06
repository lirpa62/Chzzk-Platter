// 멀티뷰 선택 화면: 라이브 카드에 마우스를 올리면 썸네일 자리에서 음소거 영상을 보여 준다.
//
// 사이드바 미리보기와 같은 조건을 지킨다. 소리 없이 짧게 확인하는 용도라, 재생 시간은 같은 설정
// (cheeseFollowPreviewMaxLifeSec)을 따르고 시간이 다 되면 마우스가 카드를 벗어날 때까지 다시 열지 않는다.
// 19세 방송은 치지직이 볼 수 있다고 답한 계정에서만 연다(실측: 비로그인이면 재생 정보 자체가 없다).
(() => {
  const ENABLED_KEY = "cheeseMultiviewSetupPreview";
  const MAX_LIFE_KEY = "cheeseFollowPreviewMaxLifeSec";
  const MAX_LIFE_ALLOWED = new Set([30, 60, 120, 180, 300]);
  const HOVER_DELAY_MS = 350;
  const DETAIL_CACHE_MS = 30000; // 재생 주소의 토큰이 만료되므로 오래 들고 있지 않는다.
  const MAX_SOFT_ERRORS = 5;
  const HASH_RE = /^[0-9a-f]{32}$/i;

  function playbackUrl(detail) {
    if (detail?.status !== "OPEN") return "";
    const adult = detail.adult === true || String(detail.adult).toLowerCase() === "true";
    if (adult && detail.userAdultStatus !== "ADULT") return "";
    try {
      const media = JSON.parse(detail.livePlaybackJson || "{}").media;
      return (Array.isArray(media) ? media : []).find((m) => m?.protocol === "HLS" && m.path)?.path || "";
    } catch {
      return "";
    }
  }

  // 칸을 채우는 가장 낮은 화질. 작은 썸네일에 1080p 를 받을 이유가 없다. 없으면 가장 높은 화질.
  function levelFor(levels, height) {
    const order = levels.map((level, index) => ({ index, height: Number(level?.height) || 0 }))
      .sort((a, b) => a.height - b.height);
    return (order.find((level) => level.height >= height) || order[order.length - 1])?.index ?? -1;
  }

  let hlsLoading = null;
  function loadHls() {
    if (typeof Hls !== "undefined") return Promise.resolve(true);
    hlsLoading ||= new Promise((resolve) => {
      const script = document.createElement("script");
      script.src = chrome.runtime.getURL("src/hls.min.js");
      script.onload = () => resolve(typeof Hls !== "undefined");
      script.onerror = () => {
        hlsLoading = null;
        resolve(false);
      };
      document.head.appendChild(script);
    });
    return hlsLoading;
  }

  function create({ root, getJson, rowFor }) {
    let enabled = true;
    let maxLifeSec = 120;
    let hoverCard = null;
    let hoverTimer = 0;
    let lifeTimer = 0;
    let current = null; // { card, video, hls }
    let suppressedCard = null; // 시간이 다 됐거나 재생에 실패한 카드. 벗어나기 전까지 다시 열지 않는다.
    let generation = 0;
    const detailCache = new Map();

    function close() {
      generation += 1;
      clearTimeout(lifeTimer);
      lifeTimer = 0;
      if (!current) return;
      const { video, hls } = current;
      current = null;
      video.parentElement?.classList.remove("is-previewing");
      try { hls?.destroy(); } catch {}
      video.removeAttribute("src");
      try { video.load(); } catch {}
      video.remove();
    }

    function giveUp(card) {
      suppressedCard = card;
      close();
    }

    async function fetchPlayback(channelId) {
      const cached = detailCache.get(channelId);
      if (cached && cached.expiresAt > Date.now()) return cached.url;
      const url = playbackUrl(await getJson(`https://api.chzzk.naver.com/service/v3/channels/${channelId}/live-detail`));
      detailCache.set(channelId, { url, expiresAt: Date.now() + DETAIL_CACHE_MS });
      return url;
    }

    async function open(card) {
      const channelId = String(card.dataset.mvPick || "").toLowerCase();
      const thumb = card.querySelector(".mv-card-thumb");
      if (!thumb || !HASH_RE.test(channelId)) return;
      const row = rowFor(card.dataset.mvPick);
      if (!row || row.mediaType === "video") return;
      close();
      const mine = generation;
      let url = "";
      try {
        url = await fetchPlayback(channelId);
      } catch {}
      if (mine !== generation || hoverCard !== card || !card.isConnected || !url) return;
      if (!await loadHls() || mine !== generation || hoverCard !== card) return;
      if (!Hls.isSupported()) return;

      const video = document.createElement("video");
      video.className = "mv-card-preview";
      video.muted = true;
      video.playsInline = true;
      video.disablePictureInPicture = true;
      video.setAttribute("aria-hidden", "true");
      video.addEventListener("playing", () => {
        video.classList.add("is-playing");
        thumb.classList.add("is-previewing"); // 19세 카드의 연령 제한 덮개를 걷는다.
      }, { once: true });
      // 표시 조각(LIVE·시청자 수·선택됨)보다 아래에 깔리도록 맨 앞쪽에 넣는다.
      thumb.prepend(video);

      // ⚠ 확장 페이지 CSP 는 blob 워커를 막는다.
      const hls = new Hls({
        enableWorker: false,
        backBufferLength: 30,
        capLevelToPlayerSize: false,
        liveSyncDurationCount: 1,
        liveMaxLatencyDurationCount: 4,
        liveDurationInfinity: true,
      });
      current = { card, video, hls };
      let softErrors = 0;
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (current?.hls !== hls) return;
        const key = String(data?.details || "").includes("KEY") || String(data?.details || "").includes("keyLoad");
        if (key || data?.fatal || ++softErrors >= MAX_SOFT_ERRORS) {
          detailCache.delete(channelId);
          giveUp(card);
        }
      });
      hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
        if (current?.hls !== hls) return;
        const levels = data?.levels || hls.levels || [];
        if (levels.length) {
          const height = Math.ceil(thumb.getBoundingClientRect().height * (window.devicePixelRatio || 1));
          const level = levelFor(levels, height);
          hls.startLevel = level;
          hls.currentLevel = level;
        }
        video.play?.().catch(() => {});
      });
      hls.loadSource(url);
      hls.attachMedia(video);
      lifeTimer = setTimeout(() => giveUp(card), maxLifeSec * 1000);
    }

    function cancelHover() {
      clearTimeout(hoverTimer);
      hoverTimer = 0;
      hoverCard = null;
    }

    root.addEventListener("mouseover", (event) => {
      if (!enabled) return;
      const card = event.target.closest?.(".mv-card[data-mv-pick]");
      if (!card || card === hoverCard || card === suppressedCard) return;
      if (current && current.card !== card) close();
      clearTimeout(hoverTimer);
      hoverCard = card;
      hoverTimer = setTimeout(() => {
        hoverTimer = 0;
        if (hoverCard === card && !document.hidden) void open(card);
      }, HOVER_DELAY_MS);
    });

    root.addEventListener("mouseout", (event) => {
      const card = event.target.closest?.(".mv-card[data-mv-pick]");
      if (!card || card.contains(event.relatedTarget)) return;
      if (suppressedCard === card) suppressedCard = null;
      if (hoverCard === card) cancelHover();
      if (current?.card === card) close();
    });

    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) return;
      cancelHover();
      close();
    });

    function applyMaxLife(value) {
      const sec = Number(value);
      maxLifeSec = MAX_LIFE_ALLOWED.has(sec) ? sec : 120;
    }
    function applyEnabled(value) {
      enabled = value !== false;
      if (enabled) return;
      cancelHover();
      close();
    }
    void chrome.storage?.local?.get([ENABLED_KEY, MAX_LIFE_KEY]).then((saved) => {
      applyEnabled(saved?.[ENABLED_KEY]);
      applyMaxLife(saved?.[MAX_LIFE_KEY]);
    }).catch(() => {});
    chrome.storage?.onChanged?.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes[ENABLED_KEY]) applyEnabled(changes[ENABLED_KEY].newValue);
      if (changes[MAX_LIFE_KEY]) applyMaxLife(changes[MAX_LIFE_KEY].newValue);
    });

    return {
      // 목록을 통째로 다시 그리면 카드가 사라지므로 그 전에 닫는다.
      close() {
        cancelHover();
        close();
      },
    };
  }

  globalThis.CheeseMultiviewCardPreview = { create, playbackUrl, levelFor };
})();

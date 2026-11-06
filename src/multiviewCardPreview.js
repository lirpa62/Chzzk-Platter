// 멀티뷰 선택 화면: 라이브 카드에 마우스를 올리면 썸네일 자리에서 음소거 영상을 보여 준다.
//
// 사이드바 미리보기와 같은 조건을 지킨다. 소리 없이 짧게 확인하는 용도라, 재생 시간은 같은 설정
// (cheeseFollowPreviewMaxLifeSec)을 따르고 시간이 다 되면 마우스가 카드를 벗어날 때까지 다시 열지 않는다.
// 19세 방송은 치지직이 볼 수 있다고 답한 계정에서만 연다(실측: 비로그인이면 재생 정보 자체가 없다).
// 소리는 치지직 카드 미리보기와 같은 설정·조작(음량 버튼·슬라이더, 우클릭 음소거, 휠 음량)을 쓰고, 늘 음소거로 시작한다.
// 방송이 끝난 채널은 카드를 지우지 않고 표시만 한다. 지우면 다음 카드가 마우스 아래로 밀려와 잘못 고를 수 있다.
(() => {
  const ENABLED_KEY = "cheeseMultiviewSetupPreview";
  const MAX_LIFE_KEY = "cheeseFollowPreviewMaxLifeSec";
  const MAX_LIFE_ALLOWED = new Set([30, 60, 120, 180, 300]);
  const HOVER_DELAY_MS = 350;
  const DETAIL_CACHE_MS = 30000; // 재생 주소의 토큰이 만료되므로 오래 들고 있지 않는다.
  const MAX_SOFT_ERRORS = 5;
  const HASH_RE = /^[0-9a-f]{32}$/i;
  const AUDIO_KEY = "cheeseCardPreviewAudio";
  const DEFAULT_VOLUME_KEY = "cheeseCardPreviewDefaultVolume";
  const WHEEL_DELAY_KEY = "cheeseCardPreviewWheelDelaySec";
  const WHEEL_MODE_KEY = "cheeseCardPreviewWheelMode";
  const WHEEL_STEP = 0.05;
  const DISMISS_DELAY_MS = 1000; // 음량을 정한 뒤 컨트롤을 치우기까지. 바로 치우면 손을 떼자마자 사라져 놀란다.
  const REVEAL_MOVE_PX = 16; // 치운 뒤 이만큼 움직여야 다시 보인다. 손떨림으로 되살아나지 않게 한다.
  const ENDED_TEXT = "다음 라이브를 기대해주세요!";
  const VOLUME_ICON = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4.7a.7.7 0 0 0-1.2-.5L6.4 7.6A1.4 1.4 0 0 1 5.4 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.4a1.4 1.4 0 0 1 1 .4l3.4 3.4a.7.7 0 0 0 1.2-.5z"></path><path d="M16 9a5 5 0 0 1 0 6"></path><path d="M19.4 18.4a9 9 0 0 0 0-12.8"></path></svg>`;
  const MUTED_ICON = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4.7a.7.7 0 0 0-1.2-.5L6.4 7.6A1.4 1.4 0 0 1 5.4 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.4a1.4 1.4 0 0 1 1 .4l3.4 3.4a.7.7 0 0 0 1.2-.5z"></path><path d="m22 9-6 6"></path><path d="m16 9 6 6"></path></svg>`;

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

  function create({ root, getJson, rowFor, profileHtml }) {
    let enabled = true;
    let maxLifeSec = 120;
    let hoverCard = null;
    let hoverTimer = 0;
    let lifeTimer = 0;
    let current = null; // { card, video, hls }
    let suppressedCard = null; // 시간이 다 됐거나 재생에 실패한 카드. 벗어나기 전까지 다시 열지 않는다.
    let generation = 0;
    const detailCache = new Map();
    const audio = { on: true, defaultVolume: 0.5, wheelDelaySec: 1, wheelMode: "wheel" };
    let hoverEnteredAt = 0;
    let control = null;
    let sliderDragging = false;
    let rightWheelUsedAt = 0;
    let dismissTimer = 0;
    let revealFrom = null;

    function setDismissed(dismissed) {
      clearTimeout(dismissTimer);
      dismissTimer = 0;
      revealFrom = null;
      control?.classList.toggle("is-dismissed", dismissed);
    }

    // 마우스로 조작한 뒤에만 치운다. 키보드로 옮긴 초점은 그대로 둔다.
    function settleAfterAdjust(target) {
      if (target.matches(":focus-visible")) return;
      target.blur();
      clearTimeout(dismissTimer);
      dismissTimer = setTimeout(() => setDismissed(true), DISMISS_DELAY_MS);
    }

    function removeControl() {
      clearTimeout(dismissTimer);
      dismissTimer = 0;
      control?.remove();
      control = null;
      sliderDragging = false;
    }

    function close() {
      generation += 1;
      clearTimeout(lifeTimer);
      lifeTimer = 0;
      removeControl();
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
      if (cached && cached.expiresAt > Date.now()) return cached;
      const detail = await getJson(`https://api.chzzk.naver.com/service/v3/channels/${channelId}/live-detail`);
      const entry = {
        url: playbackUrl(detail),
        // ⚠ 받지 못한 경우(네트워크 오류)는 여기 오지 않는다. 치지직이 끝났다고 답할 때만 표시한다.
        ended: detail?.status === "CLOSE",
        expiresAt: Date.now() + DETAIL_CACHE_MS,
      };
      detailCache.set(channelId, entry);
      return entry;
    }

    function setEnded(card, row, ended) {
      const thumb = card.querySelector(".mv-card-thumb");
      card.classList.toggle("is-ended", ended);
      const mark = thumb?.querySelector(".mv-card-ended");
      if (!ended) {
        mark?.remove();
        return;
      }
      if (mark || !thumb) return;
      const el = document.createElement("span");
      el.className = "mv-card-ended";
      el.innerHTML = profileHtml?.(row) || "";
      const text = document.createElement("span");
      text.textContent = ENDED_TEXT;
      el.append(text);
      thumb.append(el);
    }

    function isMuted(video) {
      return Boolean(video.muted || video.volume === 0);
    }

    function syncControl() {
      if (!control || !current) return;
      const muted = isMuted(current.video);
      const volume = muted ? 0 : Math.round(current.video.volume * 100);
      const button = control.querySelector("button");
      const slider = control.querySelector("input");
      if (button.dataset.muted !== String(muted)) {
        button.dataset.muted = String(muted);
        button.innerHTML = muted ? MUTED_ICON : VOLUME_ICON;
      }
      const label = muted ? "미리보기 음소거 해제" : "미리보기 음소거";
      button.setAttribute("aria-label", label);
      button.dataset.tooltip = label;
      slider.value = String(volume);
      slider.style.setProperty("--mv-card-preview-volume", `${volume}%`);
    }

    // ⚠ 페이지를 조작한 적이 없으면 브라우저가 소리 있는 재생을 멈춘다. 그때는 음소거로 되돌려 영상을 잇는다.
    function setSound(video, volume, muted) {
      video.volume = Math.max(0, Math.min(1, volume));
      video.muted = muted;
      if (!muted) {
        video.play?.()?.catch?.(() => {
          video.muted = true;
          syncControl();
          video.play?.()?.catch?.(() => {});
        });
      }
      syncControl();
    }

    function toggleMute(video) {
      if (isMuted(video)) setSound(video, audio.defaultVolume, false);
      else setSound(video, video.volume, true);
    }

    function positionControl() {
      if (!control || !current) return;
      const thumb = current.video.parentElement;
      const r = thumb.getBoundingClientRect();
      const box = root.getBoundingClientRect();
      // 카드가 목록 밖으로 완전히 나가면 볼 수 없으니 닫는다.
      if (r.bottom <= box.top || r.top >= box.bottom) {
        cancelHover();
        close();
        return;
      }
      control.style.top = `${Math.round(r.top + 8)}px`;
      control.style.left = `${Math.round(r.right - 8 - control.offsetWidth)}px`;
      control.style.visibility = r.top + 8 < box.top ? "hidden" : "";
    }

    function mountAudio() {
      if (!audio.on || !current) return;
      // ⚠ 카드가 <button> 이라 버튼·슬라이더를 안에 넣을 수 없다(Firefox 는 안쪽 입력을 받지 않는다). 화면에 띄워 위치만 맞춘다.
      control = document.createElement("div");
      control.className = "mv-card-preview-volume";
      control.innerHTML = '<button type="button"></button><input type="range" min="0" max="100" step="1" aria-label="미리보기 음량">';
      const button = control.querySelector("button");
      const slider = control.querySelector("input");
      button.className = "mv-custom-tooltip";
      button.dataset.tooltipSide = "left";
      button.addEventListener("click", () => {
        if (!current) return;
        toggleMute(current.video);
        settleAfterAdjust(button);
      });
      slider.addEventListener("input", () => {
        if (!current) return;
        const volume = Math.max(0, Math.min(100, Number(slider.value) || 0));
        setSound(current.video, volume / 100, volume === 0);
      });
      slider.addEventListener("pointerdown", () => {
        sliderDragging = true;
        setDismissed(false);
      });
      button.addEventListener("pointerdown", () => setDismissed(false));
      // 치지직 카드 미리보기처럼, 음량을 정하면 컨트롤을 치워 영상을 가리지 않는다. 다시 올리면 나타난다.
      slider.addEventListener("change", () => settleAfterAdjust(slider));
      control.addEventListener("mouseenter", () => setDismissed(false));
      control.addEventListener("pointermove", (event) => {
        if (!control?.classList.contains("is-dismissed")) return;
        revealFrom ||= { x: event.clientX, y: event.clientY };
        if (Math.abs(event.clientX - revealFrom.x) + Math.abs(event.clientY - revealFrom.y) >= REVEAL_MOVE_PX) setDismissed(false);
      });
      control.addEventListener("mouseleave", (event) => {
        if (sliderDragging || current?.card.contains(event.relatedTarget)) return;
        cancelHover();
        close();
      });
      document.body.append(control);
      syncControl();
      positionControl();
    }

    function videoAtEvent(event) {
      if (!current) return null;
      return current.card.contains(event.target) || control?.contains(event.target) ? current.video : null;
    }

    document.addEventListener("contextmenu", (event) => {
      if (!audio.on) return;
      const video = videoAtEvent(event);
      if (!video) return;
      event.preventDefault();
      event.stopPropagation();
      // 방금 우클릭+휠로 음량을 조절했다면 이번 우클릭은 그 동작의 일부다.
      if (audio.wheelMode === "rightclick" && Date.now() - rightWheelUsedAt < 700) {
        rightWheelUsedAt = 0;
        return;
      }
      toggleMute(video);
    }, true);

    document.addEventListener("wheel", (event) => {
      if (!audio.on || audio.wheelMode === "off") return;
      const video = videoAtEvent(event);
      if (!video) return;
      if (audio.wheelMode === "rightclick") {
        if (!(event.buttons & 2)) return;
        rightWheelUsedAt = Date.now();
      } else if (Date.now() - hoverEnteredAt < Math.max(0, audio.wheelDelaySec) * 1000) {
        // 카드에 충분히 머문 뒤에만 음량으로 본다. 그 전에는 목록 스크롤이다.
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      const up = event.deltaY < 0;
      const next = up && isMuted(video) ? audio.defaultVolume : video.volume + (up ? WHEEL_STEP : -WHEEL_STEP);
      const volume = Math.max(0, Math.min(1, Math.round(next * 100) / 100));
      setSound(video, volume, up ? false : volume === 0 || video.muted);
    }, { capture: true, passive: false });

    // 슬라이더를 끌다가 컨트롤 밖에서 놓아도 받는다.
    document.addEventListener("pointerup", () => {
      if (!sliderDragging) return;
      sliderDragging = false;
      if (control && !control.matches(":hover") && !current?.card.matches(":hover")) {
        cancelHover();
        close();
      }
    }, true);

    root.addEventListener("scroll", positionControl, { passive: true });
    window.addEventListener("resize", positionControl);

    async function open(card) {
      const channelId = String(card.dataset.mvPick || "").toLowerCase();
      const thumb = card.querySelector(".mv-card-thumb");
      if (!thumb || !HASH_RE.test(channelId)) return;
      const row = rowFor(card.dataset.mvPick);
      if (!row || row.mediaType === "video") return;
      close();
      const mine = generation;
      let playback = null;
      try {
        playback = await fetchPlayback(channelId);
      } catch {}
      if (mine !== generation || hoverCard !== card || !card.isConnected || !playback) return;
      setEnded(card, row, playback.ended);
      const url = playback.url;
      if (!url) return;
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
      mountAudio();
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
      hoverEnteredAt = Date.now();
      hoverTimer = setTimeout(() => {
        hoverTimer = 0;
        if (hoverCard === card && !document.hidden) void open(card);
      }, HOVER_DELAY_MS);
    });

    root.addEventListener("mouseout", (event) => {
      const card = event.target.closest?.(".mv-card[data-mv-pick]");
      if (!card || card.contains(event.relatedTarget) || control?.contains(event.relatedTarget)) return;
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
    function applyAudio(read) {
      audio.on = read(AUDIO_KEY) !== false;
      const volume = Number(read(DEFAULT_VOLUME_KEY));
      audio.defaultVolume = Number.isFinite(volume) ? Math.min(1, Math.max(0.01, volume)) : 0.5;
      const delay = Number(read(WHEEL_DELAY_KEY));
      audio.wheelDelaySec = Number.isFinite(delay) ? Math.max(0, delay) : 1;
      const mode = read(WHEEL_MODE_KEY);
      audio.wheelMode = mode === "rightclick" || mode === "off" ? mode : "wheel";
      if (!audio.on && current) {
        current.video.muted = true;
        removeControl();
      }
    }
    const AUDIO_KEYS = [AUDIO_KEY, DEFAULT_VOLUME_KEY, WHEEL_DELAY_KEY, WHEEL_MODE_KEY];
    void chrome.storage?.local?.get([ENABLED_KEY, MAX_LIFE_KEY, ...AUDIO_KEYS]).then((saved) => {
      applyEnabled(saved?.[ENABLED_KEY]);
      applyMaxLife(saved?.[MAX_LIFE_KEY]);
      applyAudio((key) => saved?.[key]);
    }).catch(() => {});
    chrome.storage?.onChanged?.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes[ENABLED_KEY]) applyEnabled(changes[ENABLED_KEY].newValue);
      if (changes[MAX_LIFE_KEY]) applyMaxLife(changes[MAX_LIFE_KEY].newValue);
      if (AUDIO_KEYS.some((key) => changes[key])) {
        void chrome.storage.local.get(AUDIO_KEYS).then((saved) => applyAudio((key) => saved?.[key])).catch(() => {});
      }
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

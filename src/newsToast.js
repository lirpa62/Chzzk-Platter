// 새 소식 토스트: 수신함(라이브 시작·다시보기·구독권 선물 등)과 커뮤니티·라운지의 새 소식을
// 치지직 페이지에 쌓이는 토스트로 보여 준다.
//
// 설정 정규화와 새 소식 고르기는 순수 함수이고(설정 화면도 쓴다), 화면은 create() 를 부른 페이지에만 생긴다.
// ⚠ 토스트를 띄워도 수신함·라운지의 읽음 상태는 바꾸지 않는다. 수신함 목록은 GET 으로 읽어도 읽음 처리되지
//   않는다(실측: 읽기 전후 unReadCount 같음). notification/read 는 부르지 않는다.
// ⚠ 같은 소식을 탭마다 띄우지 않도록, 본 소식 기록을 저장소에 두고 Web Locks 로 한 번에 한 탭만 고른다.
(() => {
  if (globalThis.CheeseNewsToast) return;

  const SETTINGS_KEY = "cheeseNewsToast";
  const SEEN_KEY = "cheeseNewsToastSeen";
  const TEST_KEY = "cheeseNewsToastTest";
  const SEEN_LIMIT = 500;
  const INBOX_API = "https://comm-api.game.naver.com/nng_main/v1/notification";
  const INBOX_LIMIT = 20; // 실측: limit=50 은 코드 30002 로 거부된다
  const INBOX_ORIGIN = "https://chzzk.naver.com";
  // 제목(customTitle)에 이미 '…님의 라이브 시작' 처럼 내용이 있어 이름표는 짧은 종류만 적는다.
  const INBOX_LABELS = Object.freeze({ live: "라이브", video: "동영상", gift: "구독권" });
  const RETURN_GRACE_MS = 60000; // 돌아온 직후 받아 오는 소식까지 '돌아왔을 때' 기준으로 본다
  const HIDDEN_POLL_MS = 5000; // visibilitychange 가 안 오는 페이지가 있어 함께 살핀다
  const TIME_REFRESH_MS = 20000; // 오래 떠 있는 카드의 '…분 전'이 도착 당시 값에 멈추지 않게 한다
  const ANIMATION_MS = 240;
  const ANIMATION_OFFSET_PX = 40;
  const PEEK_PX = 9;
  const GAP_PX = 8;
  const CARD_BORDER_PX = 2;
  const VIEWPORT_MARGIN_PX = 100;

  const ENTER_OFFSETS = Object.freeze({
    down: [0, -ANIMATION_OFFSET_PX],
    up: [0, ANIMATION_OFFSET_PX],
    right: [-ANIMATION_OFFSET_PX, 0],
    left: [ANIMATION_OFFSET_PX, 0],
  });
  const DEFAULTS = Object.freeze({
    enabled: false,
    community: true,
    lounge: true,
    live: true,
    video: true,
    gift: true,
    inboxMin: 2,
    vertical: "top",
    x: 100,
    duration: 5,
    click: "new",
    max: 3,
    fullscreen: "after",
    returnMin: 10,
    enter: "left",
    exit: "reverse",
  });
  const LIMITS = Object.freeze({ maxMin: 1, maxMax: 10, returnMinMin: 1, returnMinMax: 1440 });

  const pick = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);
  const clampInt = (value, min, max, fallback) => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
  };

  function normalizeSettings(raw) {
    const s = raw && typeof raw === "object" ? raw : {};
    return {
      enabled: s.enabled === true,
      community: s.community !== false,
      lounge: s.lounge !== false,
      live: s.live !== false,
      video: s.video !== false,
      gift: s.gift !== false,
      inboxMin: pick(Number(s.inboxMin), [1, 2, 3, 5, 10], DEFAULTS.inboxMin),
      vertical: pick(s.vertical, ["top", "bottom"], DEFAULTS.vertical),
      x: clampInt(s.x, 0, 100, DEFAULTS.x),
      duration: pick(Number(s.duration), [3, 5, 10, 15, 0], DEFAULTS.duration),
      click: pick(s.click, ["new", "current", "panel", "none"], DEFAULTS.click),
      max: clampInt(s.max, LIMITS.maxMin, LIMITS.maxMax, DEFAULTS.max),
      fullscreen: pick(s.fullscreen, ["after", "inside"], DEFAULTS.fullscreen),
      returnMin: clampInt(s.returnMin, LIMITS.returnMinMin, LIMITS.returnMinMax, DEFAULTS.returnMin),
      enter: pick(s.enter, ["down", "up", "right", "left", "fade", "none"], DEFAULTS.enter),
      exit: pick(s.exit, ["reverse", "fade", "none"], DEFAULTS.exit),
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

  // 실측 종류: 라이브 시작, 다시보기·새 동영상(같은 종류), 구독권 선물. 나머지는 어떤 알림인지 몰라 띄우지 않는다.
  function inboxKind(type) {
    if (type === "GLIVE_LIVE_OPEN") return "live";
    if (type === "GLIVE_VIDEO_UPLOAD") return "video";
    if (type === "CHZZK_SUBSCRIPTION_GIFT") return "gift";
    return "";
  }

  // 응답 주소는 "/live/…" 처럼 상대 경로이거나 전체 주소로 온다. 현재 탭 이동에 쓰이므로 https 만 받는다.
  function inboxUrl(value) {
    try {
      const url = new URL(String(value || ""), INBOX_ORIGIN);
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
        return [{
          id: String(item.notificationId),
          source: "inbox",
          label: INBOX_LABELS[kind],
          title: String(item.customTitle || INBOX_LABELS[kind]),
          body: String(item.content || ""),
          image: String(item.mainImageUrl || ""),
          at: inboxDate(item.createdDate),
          url: inboxUrl(item.landingPcUrl || item.landingUrl),
        }];
      });
  }

  // 사라지는 방향은 나타난 방향의 반대다. 페이드·없음으로 나타나면 그 모양을 그대로 쓴다.
  function animationFrames(enter, exit, phase) {
    const kind = phase === "exit" && exit !== "reverse" ? exit : enter;
    if (kind === "none") return null;
    const [x, y] = ENTER_OFFSETS[kind] || [0, 0];
    const hidden = { opacity: 0, transform: `translate(${x}px, ${y}px)` };
    const shown = { opacity: 1, transform: "translate(0, 0)" };
    return phase === "exit" ? [shown, hidden] : [hidden, shown];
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
        hiddenCount: 0,
        clearY: null,
      };
    }
    let used = 0;
    let hiddenCount = 0;
    const cards = heights.map((height, index) => {
      const fits = index === 0 || used + height + clearHeight <= availableHeight;
      if (!fits) {
        hiddenCount += 1;
        return { y: direction * used, scale: 1, opacity: 0, height, visible: false };
      }
      const card = { y: direction * used, scale: 1, opacity: 1, height, visible: true };
      used += height + GAP_PX;
      return card;
    });
    return {
      cards,
      height: used + clearHeight,
      hiddenCount,
      clearY: clearHeight ? direction * used : null,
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
    { title: "시험 알림 3", body: "가장 최근 소식이 맨 앞에 옵니다. 마우스를 올리면 펼쳐집니다.", label: "시험" },
    { title: "시험 알림 2", body: "표시 시간이 지나면 차례로 사라집니다.", label: "시험" },
    { title: "시험 알림 1", body: "설정의 위치와 애니메이션이 그대로 적용됩니다.", label: "시험" },
  ];

  async function defaultFetchJson(url) {
    const response = await fetch(url, { credentials: "include" });
    return response.json();
  }

  // openPanel(entry): '소식 창 열기'를 고르면 부를 함수. onReturn(): 탭으로 돌아왔을 때 부를 함수.
  function create({ openPanel, onReturn, storage = chrome.storage, fetchJson = defaultFetchJson, timeRefreshMs = TIME_REFRESH_MS }) {
    let settings = normalizeSettings(null);
    let root = null;
    let clearButton = null;
    let items = []; // 최신이 앞
    let overflow = 0;
    let expanded = false;
    let timersPaused = false;
    let wasHidden = document.hidden;
    let returnedAt = Date.now();
    let waitingForFullscreenExit = [];
    let timeTicker = 0;
    let inboxTimer = 0;
    let inboxBusy = false;
    let inboxBaselineDone = false;
    let lastUnread = -1;

    const reducedMotion = () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

    function animate(element, phase, done) {
      const frames = reducedMotion() ? null : animationFrames(settings.enter, settings.exit, phase);
      if (!frames || !element.animate) {
        done?.();
        return;
      }
      const animation = element.animate(frames, { duration: ANIMATION_MS, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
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
        root.addEventListener("mouseenter", () => setExpanded(true));
        root.addEventListener("mouseleave", () => setExpanded(false));
        root.addEventListener("focusin", () => setExpanded(true));
        root.addEventListener("focusout", (event) => {
          if (!root.contains(event.relatedTarget)) setExpanded(false);
        });
        clearButton = document.createElement("button");
        clearButton.type = "button";
        clearButton.className = "cheese-news-toast-clear";
        clearButton.textContent = "모두 지우기";
        clearButton.addEventListener("click", () => {
          [...items].forEach(remove);
          overflow = 0;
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
      if (!root) return;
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
      clearButton.hidden = !showClear;
      if (showClear) clearButton.style.transform = `translateY(${placed.clearY}px)`;
      const more = overflow + placed.hiddenCount;
      items.forEach((item, index) => {
        item.more.hidden = index !== 0 || !more;
        item.more.textContent = index === 0 && more ? `외 ${more}건` : "";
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

    function remove(item) {
      const index = items.indexOf(item);
      if (index < 0) return;
      items.splice(index, 1);
      stopTimer(item);
      animate(item.inner, "exit", () => item.card.remove());
      syncTimeTicker();
      if (items.length === 0) {
        overflow = 0;
        setExpanded(false);
        // 사라지는 애니메이션이 끝난 뒤 비운다.
        setTimeout(() => {
          if (!items.length) {
            root?.remove();
            root = null;
          }
        }, ANIMATION_MS + 40);
      }
      layout();
    }

    function onActivate(item) {
      if (settings.click === "none") return;
      const { entry } = item;
      if (settings.click === "panel") openPanel?.(entry);
      else if (entry.url && settings.click === "current") location.assign(entry.url);
      else if (entry.url) window.open(entry.url, "_blank", "noopener");
      remove(item);
    }

    function buildCard(entry) {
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
      body.className = "cheese-news-toast-body";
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

      const item = { entry, card, inner, main, more, time, remaining: settings.duration * 1000, timer: 0, startedAt: 0 };
      main.addEventListener("click", () => onActivate(item));
      close.addEventListener("click", () => remove(item));
      return item;
    }

    function show(entries) {
      if (!entries.length) return;
      const host = ensureRoot();
      // 오래된 것부터 넣어 가장 최근 소식이 맨 앞에 오게 한다.
      [...entries].sort((a, b) => (a.at || 0) - (b.at || 0)).forEach((entry) => {
        const item = buildCard(entry);
        host.appendChild(item.card);
        items.unshift(item);
        animate(item.inner, "enter");
      });
      while (items.length > settings.max) {
        const oldest = items.pop();
        stopTimer(oldest);
        oldest.card.remove();
        overflow += 1;
      }
      syncTimeTicker();
      layout();
      syncTimers();
    }

    function deliver(entries) {
      if (!entries.length) return;
      const inFullscreen = Boolean(document.fullscreenElement);
      if (inFullscreen && (settings.fullscreen === "after" || !fullscreenHost())) {
        waitingForFullscreenExit.push(...entries);
        return;
      }
      show(entries);
    }

    function onFullscreenChange() {
      if (root) ensureRoot();
      layout();
      if (!document.fullscreenElement && waitingForFullscreenExit.length) {
        const waiting = waitingForFullscreenExit;
        waitingForFullscreenExit = [];
        show(waiting);
      }
    }

    function withLock(task) {
      const locks = globalThis.navigator?.locks;
      return locks ? locks.request("cheese-news-toast", task) : task();
    }

    // 지금 보이는 탭만 고른다. 숨은 탭에서 고르면 보지 못한 채 '본 소식'이 된다.
    async function report(source, entries, { periodMs = 0 } = {}) {
      await ready; // 설정을 읽기 전에 온 소식을 '꺼짐'으로 버리지 않는다
      // ⚠ 빈 목록도 통과시킨다. 안 읽은 알림이 없을 때도 기준선을 잡아야 첫 알림을 놓치지 않는다.
      if (!settings.enabled || settings[source] === false || document.hidden) return;
      const now = Date.now();
      const returning = now - returnedAt < RETURN_GRACE_MS;
      try {
        const fresh = await withLock(async () => {
          const data = await storage.local.get(SEEN_KEY);
          const seen = data?.[SEEN_KEY] && typeof data[SEEN_KEY] === "object" ? data[SEEN_KEY] : {};
          const picked = selectFresh({
            entries,
            seenIds: seen[source],
            now,
            maxAge: maxAgeMs({ returnMin: settings.returnMin, periodMs, returning }),
          });
          if (!Array.isArray(seen[source]) || picked.nextSeen.length !== seen[source].length || picked.fresh.length) {
            await storage.local.set({ [SEEN_KEY]: { ...seen, [source]: picked.nextSeen } });
          }
          return picked.fresh;
        });
        deliver(fresh);
      } catch {}
    }

    const inboxWanted = () => settings.enabled && (settings.live || settings.video || settings.gift);

    // 안 읽은 개수는 가벼운 요청이라 먼저 보고, 달라졌을 때만 목록을 받는다.
    async function pollInbox({ force = false } = {}) {
      if (inboxBusy || !inboxWanted() || document.hidden) return;
      inboxBusy = true;
      try {
        const status = await fetchJson(`${INBOX_API}/new`);
        if (status?.code !== 200) return; // 로그인 안 함 등
        const unread = Number(status.content?.unReadCount) || 0;
        const changed = unread !== lastUnread;
        lastUnread = unread;
        if (inboxBaselineDone && (unread === 0 || (!changed && !force))) return;
        const list = await fetchJson(`${INBOX_API}/?limit=${INBOX_LIMIT}`);
        if (list?.code !== 200) return;
        await report("inbox", inboxEntries(list, settings), { periodMs: settings.inboxMin * 60000 });
        inboxBaselineDone = true;
      } catch {
      } finally {
        inboxBusy = false;
      }
    }

    function syncInboxTimer() {
      clearInterval(inboxTimer);
      inboxTimer = 0;
      if (!inboxWanted()) return;
      inboxTimer = setInterval(() => void pollInbox(), settings.inboxMin * 60000);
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
      onReturn?.();
      void pollInbox({ force: true });
    }

    function applySettings(raw) {
      const previous = settings;
      settings = normalizeSettings(raw);
      // 다시 켤 때는 꺼 둔 동안의 소식을 몰아 보여 주지 않도록 기준선을 새로 잡는다.
      if (settings.enabled && !previous.enabled && previous !== initialSettings) {
        void storage.local.remove(SEEN_KEY);
        inboxBaselineDone = false;
      }
      syncInboxTimer();
      if (ready && inboxWanted()) void pollInbox();
      if (!settings.enabled) {
        [...items].forEach(remove);
        overflow = 0;
        waitingForFullscreenExit = [];
        return;
      }
      if (root) ensureRoot();
      layout();
    }

    const initialSettings = settings;
    let ready = null;
    ready = storage.local.get(SETTINGS_KEY).then((data) => {
      applySettings(data?.[SETTINGS_KEY]);
    }).catch(() => {});
    void ready.then(() => {
      onReturn?.();
      return pollInbox();
    });
    storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes[SETTINGS_KEY]) applySettings(changes[SETTINGS_KEY].newValue);
      if (changes[TEST_KEY] && !document.hidden) {
        const now = Date.now();
        deliver(SAMPLES.map((sample, index) => ({ ...sample, id: `test:${now}:${index}`, at: now - index * 60000 })));
      }
    });
    document.addEventListener("visibilitychange", checkVisibility);
    window.addEventListener("focus", checkVisibility);
    document.addEventListener("fullscreenchange", onFullscreenChange);
    window.addEventListener("resize", layout);
    setInterval(checkVisibility, HIDDEN_POLL_MS);

    return { report };
  }

  globalThis.CheeseNewsToast = Object.freeze({
    SETTINGS_KEY,
    TEST_KEY,
    DEFAULTS,
    LIMITS,
    normalizeSettings,
    maxAgeMs,
    selectFresh,
    inboxEntries,
    inboxDate,
    inboxUrl,
    animationFrames,
    layoutStack,
    relativeTime,
    create,
  });
})();

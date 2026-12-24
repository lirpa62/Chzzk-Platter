// 치즈 플래터 - 피버타임 확인(공용)
// 치지직 '피버타임 모아보기'(/fever-now)가 쓰는 목록을 1분마다 한 번 받아, '알릴 채널' 설정에 드는 곳만 남긴다.
// 결과를 저장소에 두어 전용 팔로잉 줄 표시와 새 소식 토스트가 함께 쓴다.
// 사이드바 '피버타임' 미리보기(content.js)는 고르지 않은 채널까지 보이므로 loadList 로 목록을 바로 받아 메모리에만 둔다.
//
// 실측(2026-12-24) GET api.chzzk.naver.com/service/v1/fevertime-lives (로그인 없이 200, 압축 없이 약 223KB·0.14초,
//   Access-Control-Allow-Origin: https://chzzk.naver.com 이라 콘텐츠 스크립트에서 바로 받는다. 매개변수는 듣지 않는다)
//   content.data[] { liveInfo: { liveTitle, concurrentUserCount, channel: { channelId, channelName, channelImageUrl } }, fevertime }
//   fevertime.state  RUNNING 진행 중 / COLLECTING 시작 인원 모으는 중. 끝났거나 대기 중인 채널은 오지 않는다.
//   RUNNING          채널마다 따로 물은 값과 33곳 모두 같았고 5초 안에 바뀐다.
//   COLLECTING       마감이 가까운 100곳에서 잘린다(132곳 중 42곳이 빠졌다) → 쓰지 않는다.
//   roundId, currentLevel = 달성을 마친 레벨(시작 직후 0). 치지직 채팅창 배너의 'LV.'은 도전 중인 레벨
//                    (nextLevel ?? currentLevel + 1)이다(번들 확인) → 우리도 그 값을 쓴다.
//                    레벨이 오르면 시간이 다시 늘어나 끝나는 시각은 알 수 없다 → 남은 시간은 미리보기에만 보인다.
//   nextLevelFilledPoints / nextLevelTargetPoints  이번 레벨에 모인 값과 목표 → 비율만 쓰고 금액은 보이지 않는다.
//
// 저장소(둘 다 보는 동안의 상태라 백업·내보내기에 넣지 않는다)
//   cheeseFeverTimeState { v: 2, at, channels: { <채널>: { roundId, level } }, rounds: { <회차>: 마지막으로 본 때 } }
//                          channels = 고른 채널 가운데 진행 중인 곳. rounds = 진행 중이던 모든 회차의 번호(시작 판정용,
//                          채널은 적지 않는다). 고르지 않은 채널의 회차도 알아야 방금 고른 채널을 '시작'으로 잘못 알리지 않는다.
//   cheeseFeverTimeCheck { at, key, fails, restUntil } — 탭끼리 나눠 쓰는 확인 차례
(() => {
  "use strict";
  if (globalThis.CheeseFeverTime) return;

  const LIST_API = "https://api.chzzk.naver.com/service/v1/fevertime-lives";
  const STATE_KEY = "cheeseFeverTimeState";
  const CHECK_KEY = "cheeseFeverTimeCheck";
  const PERIOD_MS = 60000; // 확인 주기
  const TICK_MS = 15000; // 이 간격으로 깨어나 확인할 때가 됐는지 본다
  const STALE_MS = 5 * 60000; // 이보다 오래 확인하지 못한 값은 보이지 않는다
  const REST_MS = 10 * 60000; // 429 를 받았을 때 쉬는 시간
  // 이어서 실패한 횟수마다 다음 확인까지 쉬는 시간. 그 뒤로는 마지막 값이다. 한 번 받으면 처음으로 돌아간다.
  const FAIL_REST_MS = [1, 2, 3, 5].map((min) => min * 60000);
  const TIMEOUT_MS = 8000;
  const SETTINGS_DELAY_MS = 800; // 설정을 잇달아 바꾸는 동안에는 묻지 않는다
  const START_GAP_MS = 10 * 60000; // 지난 확인이 이보다 오래됐으면 언제 시작했는지 몰라 알리지 않는다
  const ROUND_KEEP_MS = 60 * 60000; // 목록에서 잠깐 빠졌다 돌아온 회차를 새로 시작한 것으로 보지 않는다
  const HASH_RE = /^[0-9a-f]{32}$/i;

  const lower = (value) => String(value || "").toLowerCase();
  const isObject = (value) => !!value && typeof value === "object" && !Array.isArray(value);
  const count = (value) => {
    const n = Math.floor(Number(value));
    return Number.isFinite(n) && n > 0 ? Math.min(n, 9999) : 0;
  };
  const roundText = (value) => (typeof value === "string" || typeof value === "number" ? String(value).slice(0, 80) : "");

  const percent = (filled, target) => {
    const n = Math.floor((Number(filled) / Number(target)) * 100);
    return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0;
  };

  // 지금 도전 중인 레벨. 값이 이상하면 0(불꽃만 보인다).
  function challengeLevel({ nextLevel, currentLevel }) {
    if (count(nextLevel)) return count(nextLevel);
    const done = currentLevel === null || currentLevel === "" ? NaN : Number(currentLevel);
    return done >= 0 ? count(done + 1) : 0;
  }

  // 응답 → 진행 중인 채널 [{ id, roundId, level, viewers, remainMs, progress: 0~100, item: 카드에 쓸 이름·그림·방제 }].
  //   모르는 모양이면 null(실패로 센다). 진행 중인 곳이 없으면 빈 목록이다.
  function parseList(body) {
    if (!isObject(body) || (body.code !== undefined && body.code !== 200)) return null;
    const data = body.content?.data;
    if (!Array.isArray(data)) return null;
    let known = 0;
    const rows = new Map();
    for (const entry of data) {
      const channel = entry?.liveInfo?.channel;
      const fever = entry?.fevertime;
      const id = lower(channel?.channelId);
      if (!HASH_RE.test(id) || !isObject(fever) || typeof fever.state !== "string") continue;
      known += 1;
      if (fever.state !== "RUNNING" || rows.has(id)) continue;
      rows.set(id, {
        id,
        roundId: roundText(fever.roundId),
        level: challengeLevel(fever),
        viewers: Number(entry.liveInfo.concurrentUserCount) || 0,
        remainMs: Math.max(0, Number(fever.remainingDurationMilli) || 0),
        progress: percent(fever.nextLevelFilledPoints, fever.nextLevelTargetPoints),
        item: {
          channelName: String(channel.channelName || ""),
          channelImageUrl: String(channel.channelImageUrl || ""),
          title: String(entry.liveInfo.liveTitle || ""),
          verifiedMark: channel.verifiedMark === true,
          verifiedMarkType: channel.verifiedMarkType || null,
        },
      });
    }
    return data.length && !known ? null : [...rows.values()];
  }

  function normalizeStore(raw) {
    const store = { v: 2, at: 0, channels: {}, rounds: {} };
    if (raw?.v !== 2) return store;
    store.at = Number(raw.at) || 0;
    for (const [id, value] of Object.entries(isObject(raw.channels) ? raw.channels : {})) {
      if (HASH_RE.test(id) && isObject(value)) store.channels[id.toLowerCase()] = { roundId: roundText(value.roundId), level: count(value.level) };
    }
    for (const [round, at] of Object.entries(isObject(raw.rounds) ? raw.rounds : {})) {
      if (round && Number(at) > 0) store.rounds[round] = Number(at);
    }
    return store;
  }

  function normalizeCheck(raw, now = Date.now()) {
    const restUntil = Number(raw?.restUntil) || 0;
    return {
      at: Number(raw?.at) || 0,
      key: typeof raw?.key === "string" ? raw.key : "",
      fails: count(raw?.fails),
      // 시계가 뒤로 바뀌어 지나치게 먼 값은 믿지 않는다.
      restUntil: restUntil > now && restUntil - now <= REST_MS ? restUntil : 0,
    };
  }

  // 지금 확인할 차례인가. key 는 계정과 '알릴 채널' 설정이다 — 바뀌었으면 기다리지 않는다.
  function checkDue(check, key, now = Date.now()) {
    if (check.restUntil > now) return false;
    const elapsed = now - check.at;
    // 다른 탭과 몇 초 어긋나도 한 주기에 한 번만 받게 조금 일찍 허락한다. 음수(시계가 뒤로 감)면 새로 확인한다.
    return check.key !== key || elapsed < 0 || elapsed >= PERIOD_MS - 3000;
  }

  // 고른 채널만 남겨 즐겨찾기 → 치지직 알림을 켠 채널 → 시청자가 많은 곳 순서로 줄 세운다.
  function pickRows({ rows, ids, favorites = [], followings = [] }) {
    const fav = new Set(favorites.map(lower));
    const notify = new Set(followings.filter((ch) => ch?.notification === true).map((ch) => lower(ch.channelId)));
    return rows
      .filter(({ id }) => ids.has(id))
      .sort((a, b) => fav.has(b.id) - fav.has(a.id) || notify.has(b.id) - notify.has(a.id) || b.viewers - a.viewers);
  }

  // 지금 보여도 되는 진행 중 채널 → 레벨. 5분 넘게 확인하지 못했으면 비운다.
  function runningLevels(store, now = Date.now()) {
    if (!(store?.at > 0) || now - store.at > STALE_MS) return new Map();
    return new Map(Object.entries(store.channels).map(([id, { level }]) => [id, level]));
  }

  // 지난 확인 뒤에 시작한 채널. 처음이거나 지난 확인이 10분보다 오래됐으면 이미 진행 중이던 것일 수 있어 기준만 잡는다.
  //   회차 번호를 모르면 새로 시작했는지 가릴 수 없어 뺀다.
  function startedRows({ before, picked, now = Date.now() }) {
    if (!(before.at > 0) || now - before.at > START_GAP_MS) return [];
    return picked.filter(({ roundId }) => roundId && !before.rounds[roundId]);
  }

  // missed: 시작했지만 보여 주지 못한 채널. 회차를 적지 않아 다음 확인 때 다시 시작으로 본다.
  function nextStore({ before, rows, picked, missed = [], now = Date.now() }) {
    const rounds = {};
    for (const [round, at] of Object.entries(before.rounds)) if (now - at <= ROUND_KEEP_MS) rounds[round] = at;
    for (const { roundId } of rows) if (roundId) rounds[roundId] = now;
    for (const { roundId } of missed) delete rounds[roundId];
    return { v: 2, at: now, channels: Object.fromEntries(picked.map(({ id, roundId, level }) => [id, { roundId, level }])), rounds };
  }

  // 목록을 받는다. { rows: 실패면 null, fails, restMs: 쉴 시간 }
  async function askList({ fails = 0, fetchList }) {
    let reply = null;
    try {
      reply = await fetchList();
    } catch {}
    const rows = reply?.status === 200 ? parseList(reply.body) : null;
    if (rows) return { rows, fails: 0, restMs: 0 };
    const restMs = reply?.status === 429 ? REST_MS : FAIL_REST_MS[Math.min(fails, FAIL_REST_MS.length - 1)];
    return { rows: null, fails: fails + 1, restMs };
  }

  async function defaultFetchList() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      // 누구에게나 같은 공개 목록이라 쿠키를 보내지 않는다.
      const response = await fetch(LIST_API, {
        credentials: "omit",
        headers: { accept: "application/json" },
        signal: controller.signal,
      });
      return { status: response.status, body: response.ok ? await response.json() : null };
    } finally {
      clearTimeout(timer);
    }
  }

  // 이 탭이 마지막으로 받은 목록 { at, rows }. 주기 확인과 미리보기가 나눠 쓴다.
  let latest = null;
  let loading = null;
  // 사이드바 미리보기용. maxAgeMs 안에 받은 것이 있으면 그것을, 없으면 새로 받는다. 받지 못하면 null.
  function loadList({ maxAgeMs = PERIOD_MS, fetchList = defaultFetchList } = {}) {
    if (latest && Date.now() - latest.at >= 0 && Date.now() - latest.at < maxAgeMs) return Promise.resolve(latest);
    loading ||= askList({ fetchList })
      .then(({ rows }) => (rows ? (latest = { at: Date.now(), rows }) : null))
      .finally(() => {
        loading = null;
      });
    return loading;
  }

  // wanted(): 줄 표시에 확인이 필요한가. 시작 토스트가 켜져 있으면 이 값과 상관없이 확인하고, 둘 다 아니면 묻지 않는다.
  // shown(): 줄 표시를 켰는가. 아니면 onLevels 로 넘기는 값이 빈다.
  // loadTargets(target): { list: 팔로잉, favorites, groups } 또는 null.
  // onLevels(Map): 보여 줄 값이 달라졌을 때(다른 탭이 확인한 결과 포함).
  // onChecked({ starts, ongoing, running }): 시작 토스트를 켰을 때, 이 탭이 확인을 마칠 때마다.
  //   starts·ongoing [{ id, roundId, level, item }](중요한 채널이 뒤), running Map(진행 중 채널 → roundId).
  //   ongoing 은 진행 중이지만 starts 가 아닌 곳이다. 이미 알린 회차인지는 받는 쪽이 가린다.
  function create({ wanted, shown, loadTargets, accountId, onLevels, onChecked, storage = chrome.storage, fetchList = defaultFetchList }) {
    const { SETTINGS_KEY, normalizeSettings, lockedRun } = globalThis.CheeseNewsToast;
    const { targetIds } = globalThis.CheeseLiveChange;
    let settings = normalizeSettings(null);
    let store = normalizeStore(null);
    let levels = new Map();
    let busy = false;
    let settingsTimer = 0;

    const toastOn = () => settings.enabled && settings.feverStart;

    // 보여 줄 값을 다시 셈한다. 시간이 지나 숨길 값이 생겼을 때도 여기서 걸러진다.
    function refresh() {
      const next = shown() ? runningLevels(store) : new Map();
      if (next.size === levels.size && [...next].every(([id, level]) => levels.get(id) === level)) return;
      levels = next;
      onLevels?.(levels);
    }

    async function poll() {
      const account = lower(accountId());
      if (busy || !(wanted() || toastOn()) || document.hidden || !HASH_RE.test(account)) return;
      busy = true;
      try {
        const target = settings.feverTarget;
        const groups = target === "groups" ? settings.feverGroups : [];
        const key = JSON.stringify([account, target, groups]);
        const turn = await lockedRun("cheese-fever-time-check", async () => {
          const now = Date.now();
          const last = normalizeCheck((await storage.local.get(CHECK_KEY))?.[CHECK_KEY], now);
          if (!checkDue(last, key, now)) return null;
          await storage.local.set({ [CHECK_KEY]: { ...last, at: now, key } });
          return last;
        });
        if (!turn) return;
        const got = await loadTargets(target);
        if (!got) return;
        const ids = targetIds(target, groups, { followings: got.list, favorites: got.favorites, groups: got.groups });
        // 고른 채널이 없으면 묻지 않는다.
        const asked = ids.size ? await askList({ fails: turn.fails, fetchList }) : { rows: [], fails: turn.fails, restMs: 0 };
        const now = Date.now();
        if (ids.size && asked.rows) latest = { at: now, rows: asked.rows };
        const before = normalizeStore((await storage.local.get(STATE_KEY))?.[STATE_KEY]);
        const picked = asked.rows ? pickRows({ rows: asked.rows, ids, favorites: got.favorites, followings: got.list }) : [];
        const starts = toastOn() ? startedRows({ before, picked, now }) : [];
        // 묻는 사이 탭을 떠났으면 토스트를 볼 수 없다. 시작한 채널은 다음 확인 때 알린다.
        const missed = document.hidden ? starts : [];
        await lockedRun("cheese-fever-time-check", async () => {
          const last = normalizeCheck((await storage.local.get(CHECK_KEY))?.[CHECK_KEY], now);
          await storage.local.set({
            // 묻지 않았으면 확인한 때와 회차를 그대로 둔다(그 사이 시작한 것을 알 수 없다).
            ...(!asked.rows ? {} : { [STATE_KEY]: ids.size ? nextStore({ before, rows: asked.rows, picked, missed, now }) : { ...before, channels: {} } }),
            [CHECK_KEY]: { ...last, fails: asked.fails, restUntil: asked.restMs ? now + asked.restMs : 0 },
          });
        });
        if (!asked.rows || !toastOn()) return;
        const started = new Set(starts.map(({ id }) => id));
        // 카드는 나중에 넣은 것이 맨 앞에 오고, 넘치면 먼저 넣은 것부터 빠진다 → 중요한 채널(즐겨찾기 등)을 뒤에 둔다.
        const found = document.hidden ? [] : [...picked].reverse();
        await onChecked?.({
          starts: missed.length ? [] : found.filter(({ id }) => started.has(id)),
          ongoing: found.filter(({ id }) => !started.has(id)),
          running: new Map(picked.map(({ id, roundId }) => [id, roundId])),
        });
      } catch {
      } finally {
        busy = false;
      }
    }

    // 스위치를 켜고 끄거나 탭으로 돌아왔을 때.
    function sync() {
      refresh();
      void poll();
    }

    const ready = storage.local.get([SETTINGS_KEY, STATE_KEY]).then((data) => {
      settings = normalizeSettings(data?.[SETTINGS_KEY]);
      store = normalizeStore(data?.[STATE_KEY]);
      sync();
      setInterval(sync, TICK_MS);
      document.addEventListener("visibilitychange", () => {
        if (!document.hidden) sync();
      });
    }).catch(() => {});
    storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes[STATE_KEY]) {
        store = normalizeStore(changes[STATE_KEY].newValue);
        refresh();
      }
      if (changes[SETTINGS_KEY]) {
        const keyOf = () => JSON.stringify([toastOn(), settings.feverTarget, settings.feverGroups]);
        const before = keyOf();
        settings = normalizeSettings(changes[SETTINGS_KEY].newValue);
        if (keyOf() === before) return;
        clearTimeout(settingsTimer);
        settingsTimer = setTimeout(() => void ready.then(poll), SETTINGS_DELAY_MS);
      }
    });

    return {
      sync: () => void ready.then(sync),
      levels: () => levels,
    };
  }

  globalThis.CheeseFeverTime = Object.freeze({
    STATE_KEY,
    CHECK_KEY,
    PERIOD_MS,
    STALE_MS,
    REST_MS,
    FAIL_REST_MS,
    parseList,
    normalizeStore,
    normalizeCheck,
    checkDue,
    pickRows,
    runningLevels,
    startedRows,
    nextStore,
    askList,
    loadList,
    create,
  });
})();

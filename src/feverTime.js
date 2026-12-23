// 치즈 플래터 - 피버타임 확인(공용)
// 치지직 피버타임은 채널마다 따로 물어야 한다. 라이브 목록·방송 상태 응답에는 값이 없고, 여러 채널을 한 번에 묻는
// 주소도 없다(2026-12-23 실측). 그래서 고른 채널 가운데 방송 중인 곳만 조금씩 묻고, 결과를 저장소에 두어 전용
// 팔로잉 줄 표시와 새 소식 토스트가 함께 쓴다.
//
// 실측 GET api.chzzk.naver.com/commercial/v1/channels/<채널>/fevertime/state (로그인 없이 200, 약 0.7KB,
//   Access-Control-Allow-Origin: https://chzzk.naver.com 이라 콘텐츠 스크립트에서 바로 받는다)
//   content.state  IDLE 없음 / COLLECTING 시작 인원 모으는 중 / RUNNING 진행 중 / IN_COOLTIME 끝나고 대기 중
//   RUNNING        roundId, currentLevel = 달성을 마친 레벨(시작 직후 0), remainingDurationMilli = 이번 레벨의 남은 시간
//                  치지직 채팅창 배너의 'LV.'은 도전 중인 레벨(nextLevel ?? currentLevel + 1)이다(번들 확인) → 우리도 그 값을 쓴다.
//                  레벨이 오르면 시간이 다시 늘어나 끝나는 시각은 알 수 없다 → 남은 시간은 쓰지 않는다.
//   IN_COOLTIME    remainingDurationMilli = 남은 대기 시간(표본에서 최대 약 60분) → 그때까지 묻지 않는다.
//   ⚠ 응답에는 후원·구독 1위의 해시와 금액도 들어 있다. parseState 가 고르는 네 값 말고는 읽지 않는다.
//
// 저장소(둘 다 보는 동안의 상태라 백업·내보내기에 넣지 않는다)
//   cheeseFeverTimeState { v: 1, at, channels: { <채널>: { state, roundId, level, at, until? } } }
//                          until = 대기가 끝나는 시각(IN_COOLTIME 만). 시작 판정에서 마지막으로 아는 때로 쓴다.
//   cheeseFeverTimeCheck { at, key, fails, restUntil, cool: { <채널>: 이때까지 묻지 않는다 } } — 탭끼리 나눠 쓰는 확인 차례
//
// 확인 주기: 방송 중인 채널을 중요한 순서로 줄 세워 50곳마다 1분, 1분 30초, 2분, 2분 30초, 3분으로 나눈다(251위부터도 3분).
//   30초마다 차례가 된 채널만 묻고, 한 번에 75곳을 넘으면 다음 차례로 미룬다 → 요청은 1분에 많아도 150번이다.
(() => {
  "use strict";
  if (globalThis.CheeseFeverTime) return;

  const API = "https://api.chzzk.naver.com/commercial/v1/channels";
  const STATE_KEY = "cheeseFeverTimeState";
  const CHECK_KEY = "cheeseFeverTimeCheck";
  const ROUND_MS = 30000; // 이 간격으로 차례가 된 채널을 묻는다
  const TIER_SIZE = 50; // 순위를 이만큼씩 묶는다
  const TIER_MS = [60000, 90000, 120000, 150000, 180000]; // 묶음마다 다시 묻는 간격. 넘는 순위는 마지막 값
  // 물은 시각은 답을 받은 때라 차례 시작보다 몇 초 늦다. 그만큼 일찍 허락하지 않으면 매번 한 차례(30초)씩 밀린다.
  const DUE_SLACK_MS = 10000;
  const RETRY_MS = 60000; // 받지 못했거나 모르는 모양으로 온 채널을 다시 묻기까지
  const TICK_MS = 15000; // 이 간격으로 깨어나 확인할 때가 됐는지 본다
  const STALE_MS = 5 * 60000; // 이보다 오래 확인하지 못한 값은 보이지 않는다
  const REST_MS = 10 * 60000; // 실패가 이어질 때 쉬는 시간
  const FAIL_LIMIT = 3; // 이어서 이만큼 실패하면 쉰다(429 는 바로 쉰다)
  const MAX_CHANNELS = 75; // 한 차례에 묻는 채널 수(실측: 100곳 약 0.8초·70KB)
  const CONCURRENCY = 3;
  const COOL_MAX_MS = 2 * 3600000; // 대기 시간이 이상하게 길게 와도 이만큼만 믿는다
  const TIMEOUT_MS = 8000;
  const SETTINGS_DELAY_MS = 800; // 설정을 잇달아 바꾸는 동안에는 묻지 않는다
  const STATES = ["IDLE", "COLLECTING", "RUNNING", "IN_COOLTIME"];
  const START_GAP_MS = 10 * 60000; // 지난 확인이 이보다 오래됐으면 언제 시작했는지 몰라 알리지 않는다
  const HASH_RE = /^[0-9a-f]{32}$/i;

  const lower = (value) => String(value || "").toLowerCase();
  const isObject = (value) => !!value && typeof value === "object" && !Array.isArray(value);
  const count = (value) => {
    const n = Math.floor(Number(value));
    return Number.isFinite(n) && n > 0 ? Math.min(n, 9999) : 0;
  };

  // 지금 도전 중인 레벨. 값이 이상하면 0(불꽃만 보인다).
  function challengeLevel({ nextLevel, currentLevel }) {
    if (count(nextLevel)) return count(nextLevel);
    const done = currentLevel === null || currentLevel === "" ? NaN : Number(currentLevel);
    return done >= 0 ? count(done + 1) : 0;
  }

  // 응답 → { state, roundId, level, coolMs }. 모르는 상태나 빈 content 면 null(보이지 않는다).
  function parseState(body) {
    const content = isObject(body) ? body.content : null;
    if (!isObject(content) || !STATES.includes(content.state)) return null;
    const { state } = content;
    const roundId = typeof content.roundId === "string" || typeof content.roundId === "number" ? String(content.roundId).slice(0, 80) : "";
    const left = Number(content.remainingDurationMilli);
    return {
      state,
      roundId,
      level: state === "RUNNING" ? challengeLevel(content) : 0,
      coolMs: state === "IN_COOLTIME" && left > 0 ? Math.min(left, COOL_MAX_MS) : 0,
    };
  }

  function normalizeStore(raw) {
    const channels = {};
    for (const [id, value] of Object.entries(isObject(raw?.channels) ? raw.channels : {})) {
      if (!HASH_RE.test(id) || !isObject(value) || !STATES.includes(value.state) || !(Number(value.at) > 0)) continue;
      channels[id.toLowerCase()] = { state: value.state, roundId: String(value.roundId || ""), level: count(value.level), at: Number(value.at) };
      if (value.state === "IN_COOLTIME" && Number(value.until) > 0) channels[id.toLowerCase()].until = Number(value.until);
    }
    return { v: 1, at: Number(raw?.at) || 0, channels };
  }

  function normalizeCheck(raw, now = Date.now()) {
    const cool = {};
    for (const [id, until] of Object.entries(isObject(raw?.cool) ? raw.cool : {})) {
      // 끝난 대기는 버린다. 시계가 뒤로 바뀌어 지나치게 먼 값도 믿지 않는다.
      if (HASH_RE.test(id) && Number(until) > now && Number(until) - now <= COOL_MAX_MS) cool[id.toLowerCase()] = Number(until);
    }
    const restUntil = Number(raw?.restUntil) || 0;
    return {
      at: Number(raw?.at) || 0,
      key: typeof raw?.key === "string" ? raw.key : "",
      fails: count(raw?.fails),
      restUntil: restUntil > now && restUntil - now <= REST_MS ? restUntil : 0,
      cool,
    };
  }

  // 지금 확인할 차례인가. key 는 계정과 '알릴 채널' 설정이다 — 바뀌었으면 기다리지 않는다.
  function checkDue(check, key, now = Date.now()) {
    if (check.restUntil > now) return false;
    const elapsed = now - check.at;
    // 다른 탭과 몇 초 어긋나도 한 차례에 한 번만 받게 조금 일찍 허락한다. 음수(시계가 뒤로 감)면 새로 확인한다.
    return check.key !== key || elapsed < 0 || elapsed >= ROUND_MS - 3000;
  }

  // 순위(0부터)에 맞는 확인 간격.
  const tierMs = (index) => TIER_MS[Math.min(Math.floor(index / TIER_SIZE), TIER_MS.length - 1)];

  // 확인할 채널: 고른 채널 가운데 방송 중인 곳. 대기 중인 곳은 끝날 때까지 빼고, 남은 곳을
  //   진행 중인 곳 → 즐겨찾기 → 치지직 알림을 켠 채널 → 시청자가 많은 곳 순서로 줄 세워 순위마다 간격을 정한다.
  //   차례가 된 채널이 한도를 넘으면 첫 묶음을 먼저, 나머지는 간격에 견주어 많이 늦은 곳부터 고른다. 순위로만
  //   고르면 뒤쪽 채널은 한 번도 확인하지 못한다.
  //   돌려주는 live 는 고른 채널 가운데 방송 중인 곳 전부, ask 는 이번에 물을 곳(중요한 순서)이다.
  function pickTargets({ live = [], ids = new Set(), favorites = [], followings = [], cool = {}, known = {}, now = Date.now(), max = MAX_CHANNELS } = {}) {
    const fav = new Set(favorites.map(lower));
    const notify = new Set(followings.filter((ch) => ch?.notification === true).map((ch) => lower(ch.channelId)));
    const rank = (id) => [known[id]?.state === "RUNNING" ? 0 : 1, fav.has(id) ? 0 : 1, notify.has(id) ? 0 : 1];
    // 간격의 몇 배만큼 지났는가. 물은 적이 없거나 시계가 뒤로 갔으면 가장 크다.
    const late = (id, every) => {
      const elapsed = now - (known[id]?.at || 0);
      return known[id]?.at > 0 && elapsed >= 0 ? elapsed / every : Infinity;
    };
    const seen = new Map();
    for (const item of live) {
      const id = lower(item?.channelId);
      if (HASH_RE.test(id) && ids.has(id) && !seen.has(id)) seen.set(id, Number(item.countRaw) || 0);
    }
    const ranked = [...seen]
      .filter(([id]) => !(cool[id] > now))
      .map(([id, viewers]) => ({ id, order: [...rank(id), -viewers] }))
      .sort((a, b) => a.order.reduce((diff, value, i) => diff || value - b.order[i], 0))
      .map(({ id }, index) => {
        const every = tierMs(index);
        const passed = late(id, every);
        return { id, index, every, late: passed, due: passed >= 1 - DUE_SLACK_MS / every };
      });
    const picked = ranked.filter((x) => x.due);
    // 처음에 한꺼번에 물은 채널은 그 뒤로도 같은 차례에 몰려 한도를 넘기고, 그때마다 뒤쪽이 30초씩 밀린다. 채널이
    // 많으면 간격마다 한 차례 몫(1분이면 절반)을 채우도록 곧 차례가 될 곳을 당겨 묻는다. 한 번 펴지면 더 당기지 않는다.
    if (ranked.length > max) {
      for (const every of TIER_MS) {
        const tier = ranked.filter((x) => x.every === every);
        const room = Math.floor((tier.length * ROUND_MS) / every) - tier.filter((x) => x.due).length;
        const soon = tier.filter((x) => !x.due && x.late * every >= ROUND_MS - DUE_SLACK_MS).sort((a, b) => b.late - a.late);
        if (room > 0) picked.push(...soon.slice(0, room));
      }
    }
    const first = (x) => x.due && x.index < TIER_SIZE;
    const ask = picked
      .sort((a, b) => first(b) - first(a) || b.due - a.due || (first(a) || a.late === b.late ? a.index - b.index : b.late - a.late))
      .slice(0, max)
      .sort((a, b) => a.index - b.index)
      .map(({ id }) => id);
    return { live: new Set(seen.keys()), ask };
  }

  // 지금 보여도 되는 진행 중 채널 → 레벨. 5분 넘게 확인하지 못한 값은 뺀다.
  function runningLevels(store, now = Date.now()) {
    const out = new Map();
    for (const [id, value] of Object.entries(store?.channels || {})) {
      if (value.state === "RUNNING" && now - value.at <= STALE_MS) out.set(id, value.level);
    }
    return out;
  }

  // 채널들을 동시에 3곳까지만 묻는다. 429 이거나 실패가 이어지면 남은 채널은 묻지 않고 stopped 로 알린다.
  //   results: Map(채널 → 읽은 값, 모르는 모양이면 null). 받지 못한 채널은 없다.
  async function askChannels({ ask, fails = 0, fetchState, now = Date.now }) {
    const results = new Map();
    const queue = [...ask];
    let failed = fails;
    let stopped = false;
    const worker = async () => {
      while (queue.length && !stopped) {
        const id = queue.shift();
        let reply = null;
        try {
          reply = await fetchState(id);
        } catch {}
        if (reply?.status === 200 && isObject(reply.body) && (reply.body.code === undefined || reply.body.code === 200)) {
          failed = 0;
          const parsed = parseState(reply.body);
          results.set(id, parsed && { ...parsed, at: now() });
          continue;
        }
        failed += 1;
        if (reply?.status === 429 || failed >= FAIL_LIMIT) stopped = true;
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));
    return { results, fails: stopped ? 0 : failed, stopped };
  }

  // 이번 결과를 지난 값에 얹는다. 방송이 끝났거나 고르지 않은 채널은 지우고, 묻지 않았거나 받지 못한 채널은
  //   지난 값을 그대로 둔다(5분이 지나면 runningLevels 가 뺀다). 모르는 모양으로 온 채널은 지운다.
  //   retry: 값을 얻지 못한 채널. 확인 시각이 그대로라 두면 차례마다 다시 묻게 되므로 1분 동안 뺀다.
  function mergeResults({ store, live, results, retry = [], cool = {}, now = Date.now() }) {
    const channels = {};
    const nextCool = { ...cool };
    for (const id of live) {
      if (!results.has(id)) {
        if (store.channels[id]) channels[id] = store.channels[id];
        continue;
      }
      delete nextCool[id];
      const got = results.get(id);
      if (!got) continue;
      channels[id] = { state: got.state, roundId: got.roundId, level: got.level, at: got.at };
      if (got.coolMs) nextCool[id] = channels[id].until = got.at + got.coolMs;
    }
    for (const id of retry) nextCool[id] = now + RETRY_MS - DUE_SLACK_MS;
    return { store: { v: 1, at: now, channels }, cool: nextCool };
  }

  // 이번 확인에서 새로 시작한 채널 [{ id, roundId, level }].
  //   처음 확인한 채널과 마지막으로 안 때가 10분보다 오래된 채널은 이미 진행 중이던 것일 수 있어 기준만 잡는다.
  //   ⚠ 대기 중이라 건너뛴 채널은 마지막 확인이 최대 60분 전이다. 대기가 끝날 때까지는 시작할 수 없으므로 그 끝
  //     시각을 마지막으로 안 때로 친다. 확인 시각으로 재면 대기 뒤에 시작한 피버타임을 모두 놓친다.
  function startedChannels({ before, results, now = Date.now() }) {
    const out = [];
    for (const [id, got] of results) {
      if (got?.state !== "RUNNING") continue;
      const last = before.channels[id];
      if (!last || now - Math.max(last.at, last.until || 0) > START_GAP_MS) continue;
      if (last.state === "RUNNING" && last.roundId === got.roundId) continue;
      out.push({ id, roundId: got.roundId, level: got.level });
    }
    return out;
  }

  async function defaultFetchState(id) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      // 누구에게나 같은 공개 값이라 쿠키를 보내지 않는다.
      const response = await fetch(`${API}/${encodeURIComponent(id)}/fevertime/state`, {
        credentials: "omit",
        headers: { accept: "application/json" },
        signal: controller.signal,
      });
      return { status: response.status, body: response.ok ? await response.json() : null };
    } finally {
      clearTimeout(timer);
    }
  }

  // wanted(): 줄 표시에 확인이 필요한가. 시작 토스트가 켜져 있으면 이 값과 상관없이 확인하고, 둘 다 아니면 묻지 않는다.
  // shown(): 줄 표시를 켰는가. 아니면 onLevels 로 넘기는 값이 빈다.
  // loadTargets(target): { list: 팔로잉, favorites, groups } 또는 null. loadLive(): 팔로잉 라이브 목록 또는 null.
  // onLevels(Map): 보여 줄 값이 달라졌을 때(다른 탭이 확인한 결과 포함).
  // onChecked({ starts, ongoing, running }): 시작 토스트를 켰을 때, 이 탭이 확인을 마칠 때마다.
  //   starts·ongoing [{ id, roundId, level, item: 라이브 목록 항목 }](중요한 채널이 뒤), running Map(진행 중 채널 → roundId).
  //   ongoing 은 이번에 물은 진행 중 채널 가운데 starts 가 아닌 곳이다. 이미 알린 회차인지는 받는 쪽이 가린다.
  function create({ wanted, shown, loadTargets, loadLive, accountId, onLevels, onChecked, storage = chrome.storage, fetchState = defaultFetchState }) {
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
        const [got, live] = await Promise.all([loadTargets(target), loadLive()]);
        if (!got || !Array.isArray(live)) return;
        const before = normalizeStore((await storage.local.get(STATE_KEY))?.[STATE_KEY]);
        const { live: onAir, ask } = pickTargets({
          live,
          ids: targetIds(target, groups, { followings: got.list, favorites: got.favorites, groups: got.groups }),
          favorites: got.favorites,
          followings: got.list,
          cool: turn.cool,
          known: before.channels,
        });
        // 차례가 된 채널도, 방송이 끝나 지울 채널도 없으면 저장소를 쓰지 않는다.
        if (!ask.length && Object.keys(before.channels).every((id) => onAir.has(id))) return;
        const asked = await askChannels({ ask, fails: turn.fails, fetchState });
        const now = Date.now();
        // 멈췄으면 10분을 쉬므로 따로 미룰 것이 없다(묻지도 못한 채널이 섞여 있다).
        const retry = asked.stopped ? [] : ask.filter((id) => !asked.results.get(id));
        let starts = toastOn() ? startedChannels({ before, results: asked.results, now }) : [];
        if (document.hidden) {
          // 묻는 사이 탭을 떠났으면 토스트를 볼 수 없다. 시작한 채널은 받지 않은 것으로 두어 다음 확인 때 알린다.
          for (const { id } of starts) asked.results.delete(id);
          starts = [];
        }
        const merged = mergeResults({ store: before, live: onAir, results: asked.results, retry, cool: turn.cool, now });
        await lockedRun("cheese-fever-time-check", async () => {
          const last = normalizeCheck((await storage.local.get(CHECK_KEY))?.[CHECK_KEY], now);
          await storage.local.set({
            [STATE_KEY]: merged.store,
            [CHECK_KEY]: { ...last, fails: asked.fails, restUntil: asked.stopped ? now + REST_MS : 0, cool: merged.cool },
          });
        });
        if (!toastOn()) return;
        const items = new Map(live.map((item) => [lower(item?.channelId), item]));
        const started = new Set(starts.map(({ id }) => id));
        // 카드는 나중에 넣은 것이 맨 앞에 오고, 넘치면 먼저 넣은 것부터 빠진다 → 먼저 고른 채널(즐겨찾기 등)을 뒤에 둔다.
        const found = [...ask].reverse().flatMap((id) => {
          const got = asked.results.get(id);
          return got?.state === "RUNNING" ? [{ id, roundId: got.roundId, level: got.level, item: items.get(id) }] : [];
        });
        await onChecked?.({
          starts: found.filter(({ id }) => started.has(id)),
          ongoing: document.hidden ? [] : found.filter(({ id }) => !started.has(id)),
          running: new Map(Object.entries(merged.store.channels).filter(([, value]) => value.state === "RUNNING").map(([id, value]) => [id, value.roundId])),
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
    ROUND_MS,
    STALE_MS,
    REST_MS,
    FAIL_LIMIT,
    MAX_CHANNELS,
    CONCURRENCY,
    parseState,
    normalizeStore,
    normalizeCheck,
    checkDue,
    tierMs,
    pickTargets,
    runningLevels,
    askChannels,
    mergeResults,
    startedChannels,
    create,
  });
})();

// 치즈 플래터 - 방제·카테고리 변경 기록(공용, DOM 없음)
// 치지직 페이지(newsToast.js 가 1분마다 감지)·수신함 '방송 변경' 탭(inboxLiveChange.js)·설정 화면이 함께 쓴다.
//
// 저장소
//   cheeseLiveChangeLog   { v: 1, accounts: { <계정 해시>: [기록] } }  — 전체 백업에 넣는다(사용자 기록)
//   cheeseLiveChangeState { account, at, channels: { <채널>: { title, category, seenAt } } } — 보는 동안의 상태(내보내지 않음)
//   cheeseLiveChangeCheck { at } — 탭끼리 나눠 쓰는 마지막 확인 시각(내보내지 않음)
//   cheeseLiveChangeRetentionDays — 보관 일수(1~365, 기본 30, 설정 내보내기 포함)
// 기록 { id, c: 채널, n: 이름, img, at: 처음 바뀐 시각, u: 마지막 바뀐 시각, approx?,
//        title?: { from, to }, category?: { from, to }, steps: [{ at, title?, category? }] }
//   같은 채널이 5분 안에 또 바꾸면 한 기록으로 묶는다(잘못 입력했다가 고치는 경우). 처음 값으로 돌아온 항목은
//   지우고, 남은 항목이 없으면 기록 자체를 지운다. steps 는 바뀔 때마다의 새 값이다(펼쳐 보기).
(() => {
  "use strict";
  if (globalThis.CheeseLiveChange) return;

  const LOG_KEY = "cheeseLiveChangeLog";
  const STATE_KEY = "cheeseLiveChangeState";
  const CHECK_KEY = "cheeseLiveChangeCheck";
  const RETENTION_KEY = "cheeseLiveChangeRetentionDays";
  const RETENTION_DEFAULT = 30;
  const RETENTION_MIN = 1;
  const RETENTION_MAX = 365;
  const MERGE_MS = 5 * 60000;
  const PERIOD_MS = 60000; // 확인 주기
  const GAP_MS = 3 * PERIOD_MS; // 마지막 확인이 이보다 오래면 치지직을 보지 않던 동안 바뀐 것(확인 시각만 안다)
  const PER_ACCOUNT_MAX = 3000;
  const STEP_MAX = 20;
  const TEXT_MAX = 200;
  const DAY_MS = 86400000;
  const FIELDS = ["title", "category"];
  const HASH_RE = /^[0-9a-f]{32}$/i;

  const text = (value) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, TEXT_MAX);

  // ⚠ 칸을 비우고 나가면 Number("") 가 0 이라 최소값(1일)이 되어 기록이 대량으로 지워진다 → 기본값.
  function normalizeRetentionDays(value) {
    if (value == null || String(value).trim() === "") return RETENTION_DEFAULT;
    const n = Number(value);
    if (!Number.isFinite(n)) return RETENTION_DEFAULT;
    return Math.min(RETENTION_MAX, Math.max(RETENTION_MIN, Math.round(n)));
  }

  function normalizeRecord(raw) {
    if (!raw || typeof raw !== "object" || !HASH_RE.test(String(raw.c || ""))) return null;
    const at = Number(raw.at) || 0;
    const u = Number(raw.u) || at;
    if (!at) return null;
    const out = { id: String(raw.id || `c:${raw.c}:${at}`), c: String(raw.c).toLowerCase(), n: text(raw.n) || "채널", img: /^https:\/\//.test(String(raw.img || "")) ? String(raw.img) : "", at, u };
    if (raw.approx === true) out.approx = true;
    let any = false;
    for (const f of FIELDS) {
      const v = raw[f];
      if (v && typeof v === "object" && typeof v.to === "string") {
        out[f] = { from: text(v.from), to: text(v.to) };
        any = true;
      }
    }
    if (!any) return null;
    out.steps = (Array.isArray(raw.steps) ? raw.steps : [])
      .filter((s) => s && Number(s.at))
      .slice(-STEP_MAX)
      .map((s) => {
        const step = { at: Number(s.at) };
        for (const f of FIELDS) if (typeof s[f] === "string") step[f] = text(s[f]);
        return step;
      });
    return out;
  }

  function normalizeLog(raw) {
    const accounts = {};
    const source = raw && typeof raw === "object" && raw.accounts && typeof raw.accounts === "object" ? raw.accounts : {};
    for (const [account, list] of Object.entries(source)) {
      if (!HASH_RE.test(account) || !Array.isArray(list)) continue;
      const records = list.map(normalizeRecord).filter(Boolean);
      if (records.length) accounts[account.toLowerCase()] = records;
    }
    return { v: 1, accounts };
  }

  // 보관 기간이 지난 기록(마지막으로 바뀐 시각 기준)을 뺀다. 계정마다 최대 개수도 지킨다.
  function pruneRecords(records, days, now = Date.now()) {
    const cutoff = now - normalizeRetentionDays(days) * DAY_MS;
    return records.filter((r) => r.u >= cutoff).slice(-PER_ACCOUNT_MAX);
  }

  // 지난번 상태와 지금 라이브 목록을 비교한다.
  //   live: [{ channelId, channelName, channelImageUrl, title, category }] (팔로잉 라이브 목록)
  //   ids: 기록할 채널(Set). 처음 보는 채널·다시 켠 방송은 기준만 잡는다(바뀐 것으로 보지 않는다).
  //   ⚠ 이 목록에는 방송 번호·시작 시각이 없다. 껐다 다시 켜며 바꾼 방제와 가르려고, 바뀐 채널마다
  //     prevSeenAt(지난번에 방송 중으로 본 시각)을 넘겨 부르는 쪽이 방송 시작 시각과 비교한다.
  function diffLive({ state, live, ids, account, now = Date.now() }) {
    const prev = state && state.account === account && state.channels && typeof state.channels === "object" ? state.channels : null;
    const approx = !!prev && now - (Number(state.at) || 0) > GAP_MS;
    const channels = {};
    const changes = [];
    for (const item of Array.isArray(live) ? live : []) {
      const id = String(item?.channelId || "").toLowerCase();
      if (!HASH_RE.test(id) || !ids.has(id)) continue;
      const cur = { title: text(item.title), category: text(item.category) };
      channels[id] = { ...cur, seenAt: now };
      const before = prev?.[id];
      if (!before) continue;
      const change = {};
      for (const f of FIELDS) {
        // 새 값이 비어 있으면(응답이 덜 온 경우 등) 바뀐 것으로 보지 않고 예전 값을 둔다.
        if (f === "title" && !cur.title) {
          channels[id].title = text(before.title);
          continue;
        }
        if (text(before[f]) !== cur[f]) change[f] = { from: text(before[f]), to: cur[f] };
      }
      if (!Object.keys(change).length) continue;
      changes.push({
        c: id,
        n: text(item.channelName) || "채널",
        img: /^https:\/\//.test(String(item.channelImageUrl || "")) ? String(item.channelImageUrl) : "",
        prevSeenAt: Number(before.seenAt) || 0,
        approx,
        ...change,
      });
    }
    return { changes, state: { account, at: now, channels } };
  }

  // 바뀐 것들을 기록에 넣는다. 돌려주는 events: { type: "upsert", record } | { type: "retract", id }
  function applyChanges(records, changes, now = Date.now()) {
    const list = records.slice();
    const events = [];
    for (const change of changes) {
      // 같은 채널의 가장 최근 기록이 5분 안이면 거기에 묶는다.
      let index = -1;
      for (let i = list.length - 1; i >= 0; i--) {
        if (list[i].c === change.c) {
          if (now - list[i].u <= MERGE_MS) index = i;
          break;
        }
      }
      const step = { at: now };
      for (const f of FIELDS) if (change[f]) step[f] = change[f].to;
      if (index < 0) {
        const record = { id: `c:${change.c}:${now}`, c: change.c, n: change.n, img: change.img, at: now, u: now, steps: [step] };
        if (change.approx) record.approx = true;
        for (const f of FIELDS) if (change[f]) record[f] = { from: change[f].from, to: change[f].to };
        list.push(record);
        events.push({ type: "upsert", record });
        continue;
      }
      const record = { ...list[index], steps: [...list[index].steps, step].slice(-STEP_MAX), u: now, n: change.n || list[index].n };
      if (change.img) record.img = change.img;
      for (const f of FIELDS) {
        if (!change[f]) continue;
        record[f] = record[f] ? { from: record[f].from, to: change[f].to } : { from: change[f].from, to: change[f].to };
        // 처음 값으로 돌아왔다 → 이 항목은 바뀌지 않은 것이다.
        if (record[f].from === record[f].to) delete record[f];
      }
      if (!FIELDS.some((f) => record[f])) {
        list.splice(index, 1);
        events.push({ type: "retract", id: record.id });
        continue;
      }
      list[index] = record;
      events.push({ type: "upsert", record });
    }
    return { records: list, events };
  }

  const clip = (value, max) => {
    const chars = Array.from(String(value || ""));
    return chars.length > max ? `${chars.slice(0, max).join("")}…` : chars.join("");
  };

  // 토스트 카드. kinds = { title, category } 중 켠 것만 싣는다. 실을 것이 없으면 null.
  //   같은 기록은 같은 id 라 고쳐 쓰면 떠 있는 카드가 바뀐다(rev = 바뀐 횟수).
  function toastEntry(record, kinds) {
    const fields = FIELDS.filter((f) => record[f] && kinds[f]);
    if (!fields.length) return null;
    const name = record.n || "채널";
    const word = { title: "방제", category: "카테고리" };
    const icon = { title: "✏️", category: "🏷️" };
    const show = (value, f) => (value ? clip(value, 60) : f === "category" ? "카테고리 없음" : "(빈 방제)");
    // 본문은 늘 [방제]·[카테고리] 꼬리표로 시작한다. 방제 글자에 카테고리 이름이 섞여 있으면 어느 쪽인지 헷갈렸다.
    const line = (f) => `[${word[f]}] ${show(record[f].from, f)} → ${show(record[f].to, f)}`;
    const image = record.img ? `${record.img}${record.img.includes("?") ? "&" : "?"}type=f120_120_na` : "";
    return {
      id: `livechg:${record.id}`,
      rev: record.steps.length,
      source: "liveChange",
      kind: fields.join("+"),
      channelId: record.c,
      label: fields.length > 1 ? "방송 변경" : `방송 변경 · ${word[fields[0]]}`,
      // 다른 소식(기념일 🎉)처럼 제목 앞에 종류 그림 글자를 붙인다. 방제 ✏️, 카테고리 🏷️, 둘 다 🔄.
      title: fields.length > 1 ? `🔄 ${name} · 방제·카테고리 변경` : `${icon[fields[0]]} ${name} · ${word[fields[0]]} 변경`,
      body: fields.map(line).join("\n"),
      fullBody: true,
      image,
      at: record.u,
      url: `https://chzzk.naver.com/live/${record.c}`,
    };
  }

  // 기록할 채널. favnotify = 전용 팔로잉 즐겨찾기 ∪ 치지직 알림 켠 팔로잉(편성표 일정과 같다).
  function targetIds(target, groupIds, { followings = [], favorites = [], groups = [] } = {}) {
    const lower = (v) => String(v || "").toLowerCase();
    const fav = new Set(favorites.map(lower));
    const notify = new Set(followings.filter((ch) => ch?.notification === true).map((ch) => lower(ch.channelId)));
    switch (target) {
      case "all":
        return new Set(followings.map((ch) => lower(ch?.channelId)).filter(Boolean));
      case "notify":
        return notify;
      case "favorite":
        return fav;
      case "groups": {
        const picked = new Set(groupIds || []);
        return new Set(groups.filter((g) => picked.has(g?.id)).flatMap((g) => g.channelIds || []).map(lower));
      }
      default:
        return new Set([...fav, ...notify]);
    }
  }

  globalThis.CheeseLiveChange = Object.freeze({
    LOG_KEY,
    STATE_KEY,
    CHECK_KEY,
    RETENTION_KEY,
    RETENTION_DEFAULT,
    RETENTION_MIN,
    RETENTION_MAX,
    MERGE_MS,
    PERIOD_MS,
    GAP_MS,
    normalizeRetentionDays,
    normalizeRecord,
    normalizeLog,
    pruneRecords,
    diffLive,
    applyChanges,
    toastEntry,
    targetIds,
  });
})();

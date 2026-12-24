// 치즈 플래터 - 후원·구독 통계(supportStats.html)
// 채팅 리캡이 모은 후원·구독 기록(chatRecap:<계정>:<채널>:<월> 의 d 가 있는 행)을 기간별로 모아 본다.
// 저장은 하지 않는다(읽기만). 가져오기는 채팅 리캡의 가져오기 모달을 창으로 띄워 쓴다.
// 치즈·금액은 누를 때만 진짜 값을 넣는다. 흐림만 주면 값이 DOM 에 남아 복사·화면 읽기로 드러나고,
//   자릿수로 크기도 짐작된다 → 가린 동안에는 같은 길이의 자리표시 글자만 둔다.
(() => {
  "use strict";

  const STORE_API = globalThis.CheeseChatRecapStore;
  const STORE_PREFIX = "chatRecap:";
  const CATALOG_PREFIX = "chatRecapCatalog:";
  const EMOJI_KEY = "chatRecapEmojis";
  const LOCKED_EMOJI_KEY = "chatRecapLockedEmojis";
  // 보기 방식(카드/기간 표)은 이 브라우저에서만 기억한다(설정 백업 대상 아님).
  const VIEW_KEY = "cheeseSupportStatsView";
  const USER_STATUS_URL = "https://comm-api.game.naver.com/nng_main/v1/user/getUserStatus";
  const API_BASE = "https://api.chzzk.naver.com";
  const HASH_RE = /^[0-9a-f]{32}$/i;
  const EMOJI_HOST_RE = /^https:\/\/(?:[a-z0-9-]+\.)*(?:pstatic\.net|naver\.net|navercdn\.com)\//i;
  const CHEESE_ICON = "https://ssl.pstatic.net/static/nng/glive/icon/cheese01.png";
  // PC 가격. 모바일 앱 결제는 더 비싸지만 어느 쪽으로 결제했는지 알 수 없다.
  const TIER_PRICE = { 1: 4900, 2: 14900 };
  const MASK = "●●●,●●●";
  const RANK_PREVIEW = 10;
  const DAY_MS = 24 * 60 * 60 * 1000;
  const PERIODS = ["week", "month", "year", "all"];
  const PERIOD_LABEL = { week: "이번 주", month: "이번 달", year: "올해", all: "누적" };
  const TYPES = ["CHAT", "VIDEO", "MISSION", "PARTY", "OTHER"];
  const TYPE_LABEL = {
    CHAT: "채팅 후원",
    VIDEO: "영상 후원",
    MISSION: "미션 후원",
    PARTY: "파티 후원",
    OTHER: "기타 후원",
  };
  const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];

  const $ = (id) => document.getElementById(id);
  const fmt = (n) => (Number(n) || 0).toLocaleString("ko-KR");
  const pad = (n) => String(n).padStart(2, "0");

  const state = {
    accountId: "",
    rows: [], // { id, t, m, c, d }
    subs: [], // 채널별 구독(현재 + 만료)
    subsOk: true,
    subscribedNow: new Set(),
    meta: new Map(), // 채널 → { name, imageUrl, verifiedMark… }
    emojiMap: Object.create(null),
    lockedEmojis: Object.create(null),
    agg: null, // 기간 → 집계
    regular: { months: 0, cost: 0, unknownTier: 0 },
    other: { months: 0, channels: 0 },
    giftRecvByChannel: new Map(),
    imported: false,
    period: "all",
    view: "cards",
    revealAll: false,
    // 목록 창의 '모두 보기'는 그 창 안에만 적용한다. 창을 열 때 페이지 상태로 시작한다.
    modalRevealAll: false,
    // ?channel=<id>: 한 채널만 본다(채팅 프로필 팝업 '이 채널 후원·구독'에서 연다).
    channel: (() => {
      const id = String(new URLSearchParams(location.search).get("channel") || "").toLowerCase();
      return /^[0-9a-f]{32}$/.test(id) ? id : "";
    })(),
    donType: "all", // 채널 순위의 후원 종류 칩
    subFilter: "all", // 채널별 구독 칩: all | regular | gift | other
    revealed: new Set(),
    expanded: new Set(),
    showMore: new Set(),
    loadRevision: 0,
  };

  // ── 공용 ─────────────────────────────────────────────────────────────────
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function dateTimeLabel(t) {
    const d = new Date(t);
    return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}. ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function dateLabel(t) {
    const d = new Date(t);
    return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}.`;
  }

  // 치지직 응답 시각("2027-01-01 23:59:59")은 한국 시각이다.
  function parseKst(text) {
    const m = String(text || "").match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
    if (!m) return 0;
    return Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}+09:00`) || 0;
  }

  function profileThumb(url) {
    const value = String(url || "");
    if (!value) return "";
    return /[?&]type=/.test(value) ? value : `${value}${value.includes("?") ? "&" : "?"}type=f120_120_na`;
  }

  function channelName(id) {
    return state.meta.get(id)?.name || `${id.slice(0, 8)}…`;
  }

  function tierPrice(tier) {
    return TIER_PRICE[Number(tier)] ?? null;
  }

  function donationType(d) {
    const t = String(d?.type || "").toUpperCase();
    if (!t || t === "CHAT") return "CHAT";
    if (t === "VIDEO") return "VIDEO";
    if (t.startsWith("MISSION")) return "MISSION";
    if (t === "PARTY") return "PARTY";
    return "OTHER";
  }

  function donationDetailLabel(d) {
    const t = String(d?.type || "").toUpperCase();
    if (t === "MISSION_PARTICIPATION") return "미션 상금 쌓기";
    return TYPE_LABEL[donationType(d)];
  }

  const partyHolding = (d) =>
    String(d?.type || "").toUpperCase() === "PARTY" && String(d?.status || "").toUpperCase() === "HOLDING";

  // ── 기간 ─────────────────────────────────────────────────────────────────
  // 브라우저 시각 기준(한국이면 KST). 주는 월요일에 시작한다.
  function periodBounds(now = new Date()) {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const week = new Date(today);
    week.setDate(today.getDate() - ((today.getDay() + 6) % 7));
    const weekEnd = new Date(week);
    weekEnd.setDate(week.getDate() + 7);
    const month = new Date(now.getFullYear(), now.getMonth(), 1);
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const year = new Date(now.getFullYear(), 0, 1);
    const yearEnd = new Date(now.getFullYear() + 1, 0, 1);
    return {
      week: { from: week.getTime(), to: weekEnd.getTime() },
      month: { from: month.getTime(), to: monthEnd.getTime() },
      year: { from: year.getTime(), to: yearEnd.getTime() },
      all: { from: 0, to: Infinity },
    };
  }

  function rangeText(period, bounds) {
    const b = bounds[period];
    if (period === "all") return "가져온 전체 기간";
    const from = new Date(b.from);
    const last = new Date(b.to - DAY_MS / 2);
    const day = (d) => `${d.getMonth() + 1}.${d.getDate()}.(${WEEKDAY[d.getDay()]})`;
    if (period === "week") return `${day(from)} ~ ${day(last)}`;
    if (period === "month") return `${from.getFullYear()}.${from.getMonth() + 1}.1. ~ ${last.getMonth() + 1}.${last.getDate()}.`;
    return `${from.getFullYear()}.1.1. ~ 12.31.`;
  }

  // ── 읽기 ─────────────────────────────────────────────────────────────────
  async function currentAccount() {
    try {
      const res = await fetch(USER_STATUS_URL, { credentials: "include" });
      if (!res.ok) {
        return { accountId: "", status: res.status === 401 || res.status === 403 ? "logged-out" : "unavailable" };
      }
      const hash = String((await res.json())?.content?.userIdHash || "").trim();
      return HASH_RE.test(hash) ? { accountId: hash.toLowerCase(), status: "ok" } : { accountId: "", status: "logged-out" };
    } catch {
      return { accountId: "", status: "unavailable" };
    }
  }

  // 카탈로그(채널 → 월 목록). 없거나 완성 전이면 리캡 키만 훑는다(읽기만, 저장은 리캡 화면이 한다).
  async function loadCatalog(accountId) {
    const key = `${CATALOG_PREFIX}${accountId}`;
    const stored = (await chrome.storage.local.get(key))?.[key];
    const channels = {};
    if (stored?.complete === true && stored.channels) {
      for (const [channelId, months] of Object.entries(stored.channels)) {
        if (!HASH_RE.test(channelId) || !Array.isArray(months)) continue;
        const valid = months.map(String).filter((m) => /^\d{4}-\d{2}$/.test(m));
        if (valid.length) channels[channelId.toLowerCase()] = [...new Set(valid)].sort();
      }
      return channels;
    }
    let keys = [];
    try {
      keys =
        typeof chrome.storage.local.getKeys === "function"
          ? await chrome.storage.local.getKeys()
          : Object.keys((await chrome.storage.local.get(null)) || {});
    } catch {
      keys = [];
    }
    for (const k of keys) {
      const parsed = STORE_API.parseKey(k, STORE_PREFIX);
      if (!parsed || parsed.accountId !== accountId) continue;
      (channels[parsed.channelId] ||= []).push(parsed.month);
    }
    for (const id of Object.keys(channels)) channels[id] = [...new Set(channels[id])].sort();
    return channels;
  }

  // 리캡(appendRecapChunk)과 같은 규칙으로 다시보기에서 두 번 모인 행을 한 번만 센다.
  async function loadRecords(accountId) {
    const catalog = await loadCatalog(accountId);
    const rows = [];
    const seen = new Set();
    for (const [channelId, months] of Object.entries(catalog)) {
      const keys = months.map((month) => `${STORE_PREFIX}${accountId}:${channelId}:${month}`);
      const values = await STORE_API.loadMonths(chrome.storage.local, keys, 12);
      for (const key of keys) {
        for (const it of values.get(key) || []) {
          const d = it?.d;
          const t = Number(it?.t) || 0;
          if (!t || !d || typeof d !== "object") continue;
          const vodKey = STORE_API.vodIdentityKey(it) || STORE_API.vodFallbackKey(it);
          if (vodKey) {
            const scoped = `${channelId}|${vodKey}`;
            if (seen.has(scoped)) continue;
            seen.add(scoped);
          }
          if (d.kind !== "DONATION" && d.kind !== "GIFT_SENT" && d.kind !== "GIFT_RECEIVED") continue;
          rows.push({ t, m: String(it?.m || ""), c: channelId, d });
        }
      }
    }
    rows.sort((a, b) => b.t - a.t);
    const deduped = dropRepeatedGiftReceived(rows);
    deduped.forEach((row, index) => {
      row.id = index;
    });
    return deduped;
  }

  // 같은 선물받은 구독권이 여러 줄로 남은 경우 한 번만 센다(채팅 리캡·보관함과 같은 규칙, chatRecapStore 설명 참고).
  const dropRepeatedGiftReceived = (rows) => STORE_API.collapseRepeatedGiftReceived(rows, (row) => row.c);

  // getChannelId: 치트키 이용 여부를 물을, 후원·구독한 적이 있는 채널.
  async function loadEmojiMaps(accountId, getChannelId) {
    try {
      const stored = await chrome.storage.local.get([EMOJI_KEY, LOCKED_EMOJI_KEY]);
      const mine = stored?.[EMOJI_KEY]?.[accountId];
      state.emojiMap = mine && typeof mine === "object" ? mine : Object.create(null);
      const locked = Object.create(null);
      for (const [key, channelId] of Object.entries(stored?.[LOCKED_EMOJI_KEY]?.[accountId] || {})) {
        if (key && HASH_RE.test(String(channelId || ""))) locked[key] = String(channelId).toLowerCase();
      }
      state.lockedEmojis = locked;
    } catch {
      state.emojiMap = Object.create(null);
      state.lockedEmojis = Object.create(null);
    }
    // 저장된 사전은 예전 권한이다. 구독 등급이 낮아졌거나 치트키가 끝났으면 이름만 보이게 지금 권한으로 맞춘다(권한을 못 받으면 기본 이모티콘만 그림이다).
    const access = await CheeseEmojiAccess.load(accountId, getChannelId);
    Object.assign(state, CheeseEmojiAccess.apply(state, access));
  }

  async function fetchSubscriptionList(path) {
    try {
      const res = await fetch(`${API_BASE}/commercial/v1/subscribe/channels${path}`, {
        credentials: "include",
        headers: { accept: "application/json" },
      });
      if (!res.ok) return null;
      const rows = (await res.json())?.content;
      return Array.isArray(rows) ? rows : null;
    } catch {
      return null;
    }
  }

  // 실측(2026-12-01): status COMPLETE=정기 결제 중, CANCEL=해지했지만 nextPublishYmdt 까지 유효
  //   (renewalType 은 AUTO_RENEWAL 그대로). 선물로 구독 중이면 isGift=true(CANCEL/NON_RENEWAL).
  function normalizeSubscription(r, expired) {
    const channelId = String(r?.channelId || "").toLowerCase();
    if (!HASH_RE.test(channelId)) return null;
    const tierNo = Number(r?.tierNo) || Number(String(r?.tier || "").match(/(\d+)/)?.[1]) || 0;
    return {
      channelId,
      name: String(r?.channelName || ""),
      imageUrl: String(r?.channelImageUrl || ""),
      mark: globalThis.CheeseVerifiedMark.fields(r),
      tierNo,
      tierName: String(r?.tierName || ""),
      status: String(r?.status || "").toUpperCase(),
      total: Math.max(0, Number(r?.totalMonth) || 0),
      other: Math.max(0, Number(r?.twitchMonth) || 0) + Math.max(0, Number(r?.otherPlatformMonth) || 0),
      until: parseKst(r?.nextPublishYmdt),
      isGift: r?.isGift === true,
      expired,
    };
  }

  async function loadSubscriptions() {
    const [current, expired] = await Promise.all([fetchSubscriptionList(""), fetchSubscriptionList("/expired")]);
    if (!current && !expired) return { ok: false, rows: [] };
    const now = Date.now();
    const byChannel = new Map();
    for (const raw of current || []) {
      const row = normalizeSubscription(raw, false);
      if (!row) continue;
      if (row.until && row.until < now) row.expired = true;
      byChannel.set(row.channelId, row);
    }
    // 재구독 등으로 두 목록에 같은 채널이 있으면 현재 항목을 쓰고 개월 수는 큰 값을 쓴다.
    for (const raw of expired || []) {
      const row = normalizeSubscription(raw, true);
      if (!row) continue;
      const have = byChannel.get(row.channelId);
      if (have) {
        have.total = Math.max(have.total, row.total);
        have.other = Math.max(have.other, row.other);
      } else {
        byChannel.set(row.channelId, row);
      }
    }
    return { ok: Boolean(current), rows: [...byChannel.values()] };
  }

  async function fetchChannelMeta(id) {
    try {
      const res = await fetch(`${API_BASE}/service/v1/channels/${id}`, { credentials: "include" });
      if (!res.ok) return null;
      const c = (await res.json())?.content || {};
      const name = String(c.channelName || "").trim();
      if (!name) return null;
      return { name, imageUrl: String(c.channelImageUrl || ""), ...globalThis.CheeseVerifiedMark.fields(c) };
    } catch {
      return null;
    }
  }

  async function fillChannelMeta(ids, revision) {
    const queue = ids.filter((id) => !state.meta.has(id));
    for (let i = 0; i < queue.length; i += 4) {
      const batch = queue.slice(i, i + 4);
      const results = await Promise.all(batch.map(fetchChannelMeta));
      if (revision !== state.loadRevision) return;
      batch.forEach((id, index) => {
        if (results[index]) state.meta.set(id, results[index]);
      });
    }
  }

  // ── 집계 ─────────────────────────────────────────────────────────────────
  function emptyAggregate() {
    const types = {};
    for (const type of TYPES) types[type] = { n: 0, c: 0 };
    return {
      don: { n: 0, c: 0, pending: 0, types, channels: new Map() },
      gs: { n: 0, times: 0, c: 0, unknown: 0, channels: new Map() },
      gr: { n: 0, c: 0, t1: 0, t2: 0, unknown: 0, channels: new Map() },
    };
  }

  function bumpChannel(map, id, n, amount, row) {
    const entry = map.get(id) || { id, n: 0, amount: 0, rows: [] };
    entry.n += n;
    entry.amount += amount;
    entry.rows.push(row);
    map.set(id, entry);
  }

  function aggregate(bounds) {
    const out = {};
    for (const period of PERIODS) {
      const { from, to } = bounds[period];
      const agg = emptyAggregate();
      for (const row of state.rows) {
        if (row.t < from || row.t >= to) continue;
        const d = row.d;
        if (d.kind === "DONATION") {
          const amount = Math.max(0, Number(d.amount) || 0);
          const type = donationType(d);
          agg.don.n += 1;
          agg.don.c += amount;
          agg.don.types[type].n += 1;
          agg.don.types[type].c += amount;
          if (partyHolding(d)) agg.don.pending += 1;
          bumpChannel(agg.don.channels, row.c, 1, amount, row);
        } else if (d.kind === "GIFT_SENT") {
          const q = Math.max(1, Number(d.quantity) || 1);
          const price = tierPrice(d.tier);
          agg.gs.n += q;
          agg.gs.times += 1;
          if (price === null) agg.gs.unknown += q;
          else agg.gs.c += price * q;
          bumpChannel(agg.gs.channels, row.c, q, price === null ? 0 : price * q, row);
        } else if (d.kind === "GIFT_RECEIVED") {
          const price = tierPrice(d.tier);
          agg.gr.n += 1;
          if (Number(d.tier) === 1) agg.gr.t1 += 1;
          else if (Number(d.tier) === 2) agg.gr.t2 += 1;
          if (price === null) agg.gr.unknown += 1;
          else agg.gr.c += price;
          bumpChannel(agg.gr.channels, row.c, 1, price ?? 0, row);
        }
      }
      out[period] = agg;
    }
    return out;
  }

  // 정기 구독 개월 = 총 구독 개월 − 선물받은 구독권 − 다른 플랫폼 개월.
  // 치지직은 구독 중(정기·선물)에는 선물을 받을 수 없고, 선물로 구독 중에 정기 결제를 신청하면
  //   선물 만료일부터 결제가 시작된다 → 선물 개월과 정기 개월은 겹치지 않는다.
  // 다른 플랫폼 개월은 totalMonth 에 들어 있다(치지직 구독 화면: 111개월 구독 중 · 구독 이어가기 +79개월).
  // ⚠ 선물받은 수가 (총 − 다른 플랫폼)보다 많은 채널이 있다(실측 13 > 8). 원인 확인 전이라 0 으로 막고 표시만 한다.
  function computeRegular() {
    const giftRecv = new Map();
    const giftRecvRows = new Map();
    for (const row of state.rows) {
      if (row.d.kind !== "GIFT_RECEIVED") continue;
      giftRecv.set(row.c, (giftRecv.get(row.c) || 0) + 1);
      (giftRecvRows.get(row.c) || giftRecvRows.set(row.c, []).get(row.c)).push(row);
    }
    state.giftRecvRowsByChannel = giftRecvRows;
    state.giftRecvByChannel = giftRecv;
    const regular = { months: 0, cost: 0, unknownTier: 0 };
    const other = { months: 0, channels: 0 };
    for (const sub of state.subs) {
      sub.gift = giftRecv.get(sub.channelId) || 0;
      sub.regular = Math.max(0, sub.total - sub.gift - sub.other);
      sub.giftOver = sub.gift > Math.max(0, sub.total - sub.other);
      const price = tierPrice(sub.tierNo);
      sub.cost = price === null ? null : sub.regular * price;
      regular.months += sub.regular;
      if (sub.cost === null) regular.unknownTier += sub.regular;
      else regular.cost += sub.cost;
      if (sub.other) {
        other.months += sub.other;
        other.channels += 1;
      }
    }
    state.regular = regular;
    state.other = other;
  }

  // ── 가린 값 ──────────────────────────────────────────────────────────────
  function cheeseIcon() {
    const img = el("img", "ss-cheese");
    img.src = CHEESE_ICON;
    img.alt = "치즈";
    img.width = img.height = 16;
    img.decoding = "async";
    img.referrerPolicy = "no-referrer";
    img.addEventListener("error", () => img.replaceWith(el("span", "ss-unit", "치즈")), { once: true });
    return img;
  }

  function secret(value, kind, sid) {
    if (value === null || value === undefined) return el("span", "ss-na", "–");
    const button = el("button", "ss-secret");
    button.type = "button";
    button.dataset.sid = sid;
    button.dataset.value = String(value);
    button.dataset.kind = kind;
    if (kind === "cheese") button.append(cheeseIcon());
    button.append(el("span", "ss-num"));
    if (kind === "won") button.append(el("span", "ss-unit", "원"));
    applySecret(button);
    return button;
  }

  const isModalSecret = (button) => Boolean(button.closest("#ssModal"));
  function applySecret(button) {
    const all = isModalSecret(button) ? state.modalRevealAll : state.revealAll;
    const on = all || state.revealed.has(button.dataset.sid);
    const value = fmt(button.dataset.value);
    const word = button.dataset.kind === "cheese" ? "치즈" : "금액";
    button.classList.toggle("is-shown", on);
    button.setAttribute("aria-pressed", String(on));
    button.setAttribute("aria-label", on ? `${value}${button.dataset.kind === "cheese" ? " 치즈" : "원"}, 눌러서 가리기` : `${word} 보기`);
    button.querySelector(".ss-num").textContent = on ? value : MASK;
  }

  function applyAllSecrets() {
    for (const button of document.querySelectorAll(".ss-secret")) applySecret(button);
    for (const reveal of document.querySelectorAll("#ssRevealAll, #ssRevealAllBar, #ssRevealAllModal")) {
      const all = reveal.id === "ssRevealAllModal" ? state.modalRevealAll : state.revealAll;
      reveal.setAttribute("aria-pressed", String(all));
      reveal.querySelector("span").textContent = all ? "모두 가리기" : "모두 보기";
    }
  }

  function countNode(n, unit) {
    const frag = document.createDocumentFragment();
    frag.append(fmt(n), el("span", "ss-unit", unit));
    return frag;
  }

  function fillSlot(name, ...nodes) {
    for (const slot of document.querySelectorAll(`[data-slot="${name}"]`)) {
      slot.replaceChildren(...nodes.map((node) => (typeof node === "string" ? document.createTextNode(node) : node)));
    }
  }

  // ── 채널 표시 ────────────────────────────────────────────────────────────
  function avatarEl(id, size) {
    const meta = state.meta.get(id);
    const wrap = el("span", "ss-avatar");
    wrap.style.width = wrap.style.height = `${size}px`;
    if (meta?.imageUrl) {
      const img = document.createElement("img");
      img.src = profileThumb(meta.imageUrl);
      img.alt = "";
      img.width = img.height = size;
      img.loading = "lazy";
      img.decoding = "async";
      wrap.append(img);
    }
    return wrap;
  }

  function nameEl(id) {
    const name = el("span", "ss-ch-name");
    name.append(el("span", "ss-ch-name-text", channelName(id)));
    const kind = globalThis.CheeseVerifiedMark.kind(state.meta.get(id));
    if (kind) {
      const mark = el("i", "ss-mark");
      mark.dataset.cheeseMark = kind;
      mark.setAttribute("aria-label", `${globalThis.CheeseVerifiedMark.label(kind)} 채널`);
      name.append(mark);
    }
    return name;
  }

  // 채팅 글자: {:키:} 는 이모티콘. 잠겼거나 지금 구독하지 않은 채널의 구독 이모티콘은 이름만 보인다.
  const subscriptionEmojiChannel = CheeseEmojiAccess.channelFromUrl;

  function appendMessage(target, text) {
    const raw = String(text || "");
    const pattern = /\{:([^:}]+):\}/g;
    let last = 0;
    let match = null;
    while ((match = pattern.exec(raw)) !== null) {
      if (match.index > last) target.append(raw.slice(last, match.index));
      const key = String(match[1] || "").trim();
      const url = state.emojiMap[key];
      const subChannel = subscriptionEmojiChannel(url);
      const usable =
        typeof url === "string" &&
        EMOJI_HOST_RE.test(url) &&
        !(key in state.lockedEmojis) &&
        (!subChannel || state.subscribedNow.has(subChannel));
      if (usable) {
        const img = el("img", "ss-emoji");
        img.src = url;
        img.alt = key;
        img.width = img.height = 20;
        img.loading = "lazy";
        img.decoding = "async";
        img.addEventListener("error", () => img.replaceWith(el("span", "ss-emoji-text", `{${key}}`)), { once: true });
        target.append(img);
      } else {
        target.append(el("span", "ss-emoji-text", `{${key}}`));
      }
      last = pattern.lastIndex;
    }
    if (last < raw.length) target.append(raw.slice(last));
  }

  // ── 채널 순위 ────────────────────────────────────────────────────────────
  const RANKS = {
    don: { section: "don", unit: "회", kind: "cheese", title: "채널 순위", sort: "치즈 많은 순", empty: "이 기간에 후원 기록이 없습니다." },
    giftSent: { section: "gs", unit: "개", kind: "won", title: "선물한 채널", sort: "금액 많은 순", empty: "이 기간에 선물한 구독권이 없습니다." },
    giftRecv: { section: "gr", unit: "개", kind: "won", title: "선물받은 채널", sort: "금액 많은 순", empty: "이 기간에 선물받은 구독권이 없습니다." },
  };

  // 선물 줄들의 티어별 개수: "1티어 2 · 2티어 1"(없는 티어는 뺀다). 선물한 것은 개수(quantity)로 센다.
  function tierBreakdown(rows) {
    const counts = new Map();
    for (const row of rows) {
      const tier = Number(row.d.tier) || 0;
      const n = row.d.kind === "GIFT_SENT" ? Math.max(1, Number(row.d.quantity) || 1) : 1;
      counts.set(tier, (counts.get(tier) || 0) + n);
    }
    return [...counts.entries()]
      .sort((a, b) => (a[0] || 99) - (b[0] || 99))
      .map(([tier, n]) => `${tier ? `${tier}티어` : "티어 모름"} ${fmt(n)}`)
      .join(" · ");
  }

  function tierText(d) {
    const name = String(d?.tierName || "").trim();
    const no = Number(d?.tier) || 0;
    return name || (no ? `${no}티어` : "티어 모름");
  }

  // ── 영상 후원 썸네일 ─────────────────────────────────────────────────────
  // YouTube 는 영상 ID 로 썸네일 주소를 만든다. 치지직 클립은 clips/<uid>/detail 의 thumbnailImageUrl
  //   (재생목록이 쓰는 것과 같은 API). 목록을 펼칠 때만 받고, 연령 제한 클립은 그림을 보이지 않는다.
  const clipInfoCache = new Map();
  function youtubeId(url) {
    return String(url).match(/(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/|\/live\/)([A-Za-z0-9_-]{11})/)?.[1] || "";
  }
  function clipUid(url) {
    return String(url).match(/\/clips?\/([A-Za-z0-9_-]{4,64})/)?.[1] || "";
  }
  function fetchClipInfo(uid) {
    if (!clipInfoCache.has(uid)) {
      clipInfoCache.set(
        uid,
        fetch(`${API_BASE}/service/v1/clips/${encodeURIComponent(uid)}/detail`, { credentials: "include" })
          .then((res) => (res.ok ? res.json() : null))
          .then((json) => {
            const c = json?.content;
            if (!c) return null;
            return { thumb: String(c.thumbnailImageUrl || ""), title: String(c.clipTitle || ""), adult: c.adult === true };
          })
          .catch(() => null),
      );
    }
    return clipInfoCache.get(uid);
  }

  function videoBlock(d, url) {
    const link = el("a", "ss-video");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    const thumb = el("span", "ss-video-thumb");
    const text = el("span", "ss-video-text");
    const label = el("strong", "", d.videoType === "YOUTUBE" ? "YouTube 영상" : d.videoType === "CHZZK_CLIP" ? "치지직 클립" : "영상");
    const title = el("small", "", "새 탭에서 보기");
    text.append(label, title);
    link.append(thumb, text);
    const setImage = (src) => {
      if (!/^https:\/\//i.test(src)) return;
      const img = document.createElement("img");
      img.src = src;
      img.alt = "";
      img.loading = "lazy";
      img.decoding = "async";
      img.referrerPolicy = "no-referrer";
      img.addEventListener("error", () => img.remove(), { once: true });
      thumb.append(img);
    };
    const yt = d.videoType === "YOUTUBE" || /youtu\.?be/i.test(url) ? youtubeId(url) : "";
    const uid = !yt ? clipUid(url) : "";
    if (yt) {
      setImage(`https://i.ytimg.com/vi/${yt}/mqdefault.jpg`);
    } else if (uid) {
      void fetchClipInfo(uid).then((info) => {
        if (!info) return;
        if (info.title) title.textContent = info.title;
        if (info.adult) thumb.classList.add("is-adult");
        else setImage(info.thumb);
      });
    }
    return link;
  }

  function detailRow(rankKey, row) {
    const d = row.d;
    const item = el("li", "ss-detail-row");
    item.append(el("time", "ss-detail-time", dateTimeLabel(row.t)));
    const main = el("div", "ss-detail-main");
    const head = el("div", "ss-detail-head");
    let amount = null;
    if (rankKey === "don") {
      const type = donationType(d);
      const badge = el("b", `ss-badge is-${type.toLowerCase()}`, donationDetailLabel(d));
      head.append(badge);
      amount = Math.max(0, Number(d.amount) || 0);
      if (partyHolding(d)) head.append(el("span", "ss-pending", "대기"));
      if (d.anonymous) head.append(el("span", "ss-tag", "익명"));
      if (type === "PARTY" && d.partyName) head.append(el("span", "ss-tag", `파티: ${d.partyName}`));
    } else if (rankKey === "giftSent") {
      const q = Math.max(1, Number(d.quantity) || 1);
      head.append(el("b", "ss-badge is-gift", `${tierText(d)} 선물${q > 1 ? ` ×${q}` : ""}`));
      const price = tierPrice(d.tier);
      amount = price === null ? null : price * q;
      if (d.who) head.append(el("span", "ss-tag", q > 1 ? `${d.who} 외` : `받은 사람: ${d.who}`));
    } else {
      head.append(el("b", "ss-badge is-gift", `${tierText(d)} 받음`));
      amount = tierPrice(d.tier);
      head.append(el("span", "ss-tag", d.anonymous ? "익명으로 받음" : d.who ? `보낸 사람: ${d.who}` : "보낸 사람 모름"));
    }
    const value = secret(amount, rankKey === "don" ? "cheese" : "won", `row|${rankKey}|${row.id}`);
    value.classList?.add("ss-detail-amount");
    head.append(value);
    main.append(head);
    if (rankKey === "don" && row.m) {
      const message = el("p", "ss-detail-message");
      appendMessage(message, row.m);
      main.append(message);
    }
    const videoUrl = String(d.videoUrl || "");
    if (rankKey === "don" && /^https:\/\//i.test(videoUrl)) {
      main.append(videoBlock(d, videoUrl));
    } else if (rankKey === "don" && donationType(d) === "VIDEO") {
      main.append(el("span", "ss-detail-note", "영상 주소는 후원·구독 내역을 가져오면 보입니다."));
    }
    item.append(main);
    return item;
  }

  function renderRank(rankKey) {
    const box = document.querySelector(`[data-rank="${rankKey}"]`);
    if (!box || !state.agg) return;
    const conf = RANKS[rankKey];
    const agg = state.agg[state.period][conf.section];
    const entries = rankEntries(rankKey).sort((a, b) => b.amount - a.amount || b.n - a.n);
    const head = el("div", "ss-rank-title");
    head.append(el("h3", "", conf.title), el("small", "", `${PERIOD_LABEL[state.period]} · ${conf.sort}`));
    const nodes = [head];
    if (rankKey === "don" && agg.n) nodes.push(donTypeChips());
    if (!entries.length) {
      const empty =
        rankKey === "don" && state.donType !== "all" && agg.n
          ? `이 기간에 ${TYPE_LABEL[state.donType]} 기록이 없습니다.`
          : conf.empty;
      nodes.push(el("p", "ss-rank-empty", empty));
      box.replaceChildren(...nodes);
      syncExpandAllButton();
      return;
    }
    const fullyOpen = rankFullyOpen(rankKey, entries);
    const toggle = el("button", "ss-rank-toggle", fullyOpen ? "모두 접기" : "모두 펼치기");
    toggle.type = "button";
    toggle.dataset.rankAll = rankKey;
    toggle.setAttribute("aria-pressed", String(fullyOpen));
    head.append(toggle);
    const all = state.showMore.has(rankKey);
    const list = el("ol", "ss-rank-list");
    entries.slice(0, all ? entries.length : RANK_PREVIEW).forEach((entry, index) => {
      const key = `${rankKey}|${entry.id}`;
      const open = state.expanded.has(key);
      const item = el("li", `ss-rank-row${open ? " is-open" : ""}`);
      const row = el("div", "ss-rank-head");
      row.dataset.expand = key;
      row.tabIndex = 0;
      row.setAttribute("role", "button");
      row.setAttribute("aria-expanded", String(open));
      row.append(el("span", `ss-rank-no${index < 3 ? ` is-top${index + 1}` : ""}`, String(index + 1)), avatarEl(entry.id, 28));
      const text = el("span", "ss-rank-text");
      text.append(nameEl(entry.id));
      let sub = `${fmt(entry.n)}${conf.unit}`;
      if (rankKey !== "don") sub += ` (${tierBreakdown(entry.rows)})`;
      if (rankKey === "don") {
        const pending = entry.rows.filter((r) => partyHolding(r.d)).length;
        if (pending) sub += ` · 대기 ${pending}`;
      }
      text.append(el("small", "", sub));
      row.append(text, secret(entry.amount, conf.kind, `rank|${state.period}|${key}`));
      row.insertAdjacentHTML(
        "beforeend",
        '<svg class="ss-chevron" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
      );
      item.append(row);
      if (open) {
        const detail = el("ul", "ss-detail");
        for (const r of entry.rows) detail.append(detailRow(rankKey, r));
        item.append(detail);
      }
      list.append(item);
    });
    nodes.push(list);
    if (entries.length > RANK_PREVIEW) {
      const more = el("button", "ss-more", all ? "접기" : `모두 보기 (${fmt(entries.length)}개 채널)`);
      more.type = "button";
      more.dataset.more = rankKey;
      nodes.push(more);
    }
    box.replaceChildren(...nodes);
    syncExpandAllButton();
  }

  // 순위 줄. 후원 순위는 종류 칩으로 고른 종류의 후원만 모아 다시 센다(횟수·치즈·펼친 목록 모두).
  function rankEntries(rankKey) {
    const agg = state.agg?.[state.period]?.[RANKS[rankKey].section];
    if (!agg) return [];
    const entries = [...agg.channels.values()];
    if (rankKey !== "don" || state.donType === "all") return entries;
    const out = [];
    for (const entry of entries) {
      const rows = entry.rows.filter((row) => donationType(row.d) === state.donType);
      if (!rows.length) continue;
      const amount = rows.reduce((sum, row) => sum + Math.max(0, Number(row.d.amount) || 0), 0);
      out.push({ id: entry.id, n: rows.length, amount, rows });
    }
    return out;
  }

  function donTypeChips() {
    const types = state.agg[state.period].don.types;
    const total = state.agg[state.period].don.n;
    const box = el("div", "ss-filter-chips");
    box.setAttribute("role", "group");
    box.setAttribute("aria-label", "후원 종류");
    const chip = (value, label, n) => {
      const button = el("button", "", "");
      button.type = "button";
      button.dataset.donType = value;
      button.setAttribute("aria-pressed", String(state.donType === value));
      if (value !== "all") button.append(el("i", `ss-type-dot is-${value.toLowerCase()}`));
      button.append(label, el("span", "ss-chip-count", fmt(n)));
      return button;
    };
    box.append(chip("all", "전체", total));
    for (const type of TYPES) {
      const n = types[type].n;
      // 기타는 있을 때만. 고른 종류는 이 기간에 0이어도 남겨 둔다(칩이 사라지면 어디를 골랐는지 모른다).
      if (type === "OTHER" && !n && state.donType !== "OTHER") continue;
      box.append(chip(type, TYPE_LABEL[type].replace(" 후원", ""), n));
    }
    return box;
  }

  // '모두 펼침' = 채널을 전부 보이고(10개 넘어도) 모든 채널의 목록을 연 상태.
  function rankFullyOpen(rankKey, entries = rankEntries(rankKey)) {
    if (!entries.length) return false;
    if (entries.length > RANK_PREVIEW && !state.showMore.has(rankKey)) return false;
    return entries.every((entry) => state.expanded.has(`${rankKey}|${entry.id}`));
  }

  function setRankOpen(rankKey, open) {
    for (const key of [...state.expanded]) if (key.startsWith(`${rankKey}|`)) state.expanded.delete(key);
    if (open) {
      state.showMore.add(rankKey);
      for (const entry of rankEntries(rankKey)) state.expanded.add(`${rankKey}|${entry.id}`);
    } else {
      state.showMore.delete(rankKey);
    }
  }

  function syncExpandAllButton() {
    const button = $("ssExpandAll");
    if (!button) return;
    const keys = Object.keys(RANKS).filter((key) => rankEntries(key).length);
    const open = keys.length > 0 && keys.every((key) => rankFullyOpen(key));
    button.disabled = !keys.length;
    button.setAttribute("aria-pressed", String(open));
    button.querySelector("span").textContent = open ? "순위 모두 접기" : "순위 모두 펼치기";
  }

  // ── 카드 보기 ────────────────────────────────────────────────────────────
  function renderCards() {
    const period = state.period;
    const agg = state.agg[period];
    const isAll = period === "all";
    for (const button of document.querySelectorAll("[data-period]")) {
      button.setAttribute("aria-pressed", String(button.dataset.period === period));
    }
    $("ssRange").textContent = rangeText(period, periodBounds());
    for (const label of document.querySelectorAll("[data-period-label]")) label.textContent = PERIOD_LABEL[period];

    // 후원
    fillSlot("don.total", secret(agg.don.c, "cheese", `don.total|${period}`));
    const donSub = [`${fmt(agg.don.n)}회`, `${fmt(agg.don.channels.size)}개 채널`];
    if (agg.don.pending) donSub.push(`대기 ${fmt(agg.don.pending)}`);
    fillSlot("don.sub", donSub.join(" · "));
    for (const type of TYPES) {
      const t = agg.don.types[type];
      fillSlot(`don.${type}.n`, countNode(t.n, "회"));
      const nodes = [secret(t.c, "cheese", `don.${type}|${period}`)];
      if (type === "PARTY" && agg.don.pending) nodes.push(el("span", "ss-pending", `대기 ${fmt(agg.don.pending)}`));
      fillSlot(`don.${type}.c`, ...nodes);
    }
    const otherCard = document.querySelector('[data-type-card="OTHER"]');
    if (otherCard) otherCard.hidden = !state.agg.all.don.types.OTHER.n;

    // 구독에 쓴 비용
    const regularKnown = state.subsOk;
    const spend = agg.gs.c + (isAll && regularKnown ? state.regular.cost : 0);
    fillSlot("spend.total", secret(spend, "won", `spend.total|${period}`));
    fillSlot(
      "spend.sub",
      isAll
        ? regularKnown
          ? "정기 구독(추정) + 선물한 구독권"
          : "선물한 구독권만 · 구독 정보를 불러오지 못했습니다"
        : "선물한 구독권만 · 정기 구독은 누적에서만",
    );
    const regularCard = document.querySelector("[data-regular-card]");
    regularCard.classList.toggle("is-muted", !isAll || !regularKnown);
    if (!regularKnown) {
      fillSlot("reg.months", "불러오지 못함");
      fillSlot("reg.cost", "");
    } else if (!isAll) {
      fillSlot("reg.months", "누적에서만");
      fillSlot("reg.cost", "결제 날짜가 없어 기간별로 나눌 수 없습니다");
    } else {
      fillSlot("reg.months", countNode(state.regular.months, "개월"));
      const costNodes = [secret(state.regular.cost, "won", "reg.cost"), " · 추정"];
      if (state.regular.unknownTier) costNodes.push(` · 티어 모름 ${fmt(state.regular.unknownTier)}개월 제외`);
      fillSlot("reg.cost", ...costNodes);
    }
    fillSlot("gs.n", countNode(agg.gs.n, "개"));
    const gsNodes = [secret(agg.gs.c, "won", `gs.c|${period}`), ` · ${fmt(agg.gs.times)}번 선물`];
    if (agg.gs.unknown) gsNodes.push(` · 티어 모름 ${fmt(agg.gs.unknown)}개 제외`);
    fillSlot("gs.c", ...gsNodes);
    const otherSubCard = document.querySelector("[data-other-card]");
    otherSubCard.hidden = !state.other.months;
    fillSlot("other.months", countNode(state.other.months, "개월"));
    fillSlot("other.sub", `누적 · 비용 제외 · ${fmt(state.other.channels)}개 채널`);

    // 구독권으로 받은 금액
    fillSlot("gr.n", countNode(agg.gr.n, "개"));
    const tiers = [`1티어 ${fmt(agg.gr.t1)}`, `2티어 ${fmt(agg.gr.t2)}`];
    if (agg.gr.unknown) tiers.push(`티어 모름 ${fmt(agg.gr.unknown)}`);
    fillSlot("gr.tiers", tiers.join(" · "));
    fillSlot("gr.c", secret(agg.gr.c, "won", `gr.c|${period}`));

    for (const key of Object.keys(RANKS)) renderRank(key);
  }

  // ── 기간 표 보기 ─────────────────────────────────────────────────────────
  function tableEl(table, title, rows) {
    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    const bounds = periodBounds();
    headRow.append(el("th", "", title));
    for (const period of PERIODS) {
      const th = el("th", "", PERIOD_LABEL[period]);
      if (period !== "all") th.append(el("span", "ss-sub", rangeText(period, bounds)));
      headRow.append(th);
    }
    thead.append(headRow);
    const tbody = document.createElement("tbody");
    for (const row of rows) {
      const tr = document.createElement("tr");
      if (row.total) tr.className = "ss-row-total";
      const label = el("td", "", row.label);
      if (row.note) label.append(el("span", "ss-sub", row.note));
      tr.append(label);
      for (const period of PERIODS) {
        const td = document.createElement("td");
        const nodes = row.cell(period);
        td.append(...nodes.map((node) => (typeof node === "string" ? document.createTextNode(node) : node)));
        tr.append(td);
      }
      tbody.append(tr);
    }
    table.replaceChildren(thead, tbody);
  }

  function subLine(...nodes) {
    const span = el("span", "ss-sub");
    span.append(...nodes);
    return span;
  }

  function renderTables() {
    const A = state.agg;
    const donRows = TYPES.filter((type) => type !== "OTHER" || A.all.don.types.OTHER.n).map((type) => ({
      label: TYPE_LABEL[type],
      cell: (p) => {
        const t = A[p].don.types[type];
        const nodes = [`${fmt(t.n)}회`];
        if (type === "PARTY" && A[p].don.pending) nodes.push(" ", el("span", "ss-pending", `대기 ${fmt(A[p].don.pending)}`));
        nodes.push(subLine(secret(t.c, "cheese", `tbl.don.${type}|${p}`)));
        return nodes;
      },
    }));
    donRows.push({
      label: "합계",
      total: true,
      cell: (p) => [secret(A[p].don.c, "cheese", `tbl.don.total|${p}`), subLine(`${fmt(A[p].don.n)}회`)],
    });
    tableEl(document.querySelector('[data-table="don"]'), "후원", donRows);

    const na = () => el("span", "ss-na", "–");
    tableEl(document.querySelector('[data-table="spend"]'), "구독에 쓴 비용", [
      {
        label: "정기 구독",
        note: state.subsOk ? `추정 · ${fmt(state.regular.months)}개월` : "불러오지 못함",
        cell: (p) => (p === "all" && state.subsOk ? [secret(state.regular.cost, "won", "tbl.reg")] : [na()]),
      },
      {
        label: "선물한 구독권",
        cell: (p) => [`${fmt(A[p].gs.n)}개`, subLine(secret(A[p].gs.c, "won", `tbl.gs|${p}`))],
      },
      {
        label: "합계",
        total: true,
        cell: (p) => {
          const withRegular = p === "all" && state.subsOk;
          const nodes = [secret(A[p].gs.c + (withRegular ? state.regular.cost : 0), "won", `tbl.spend|${p}`)];
          if (!withRegular) nodes.push(subLine("선물만"));
          return nodes;
        },
      },
    ]);
    tableEl(document.querySelector('[data-table="recv"]'), "구독권으로 받은 금액", [
      {
        label: "선물받은 구독권",
        cell: (p) => [`${fmt(A[p].gr.n)}개`, subLine(`1티어 ${fmt(A[p].gr.t1)} · 2티어 ${fmt(A[p].gr.t2)}`)],
      },
      { label: "받은 금액", total: true, cell: (p) => [secret(A[p].gr.c, "won", `tbl.gr|${p}`)] },
    ]);
  }

  // ── 채널별 구독 ──────────────────────────────────────────────────────────
  function subscriptionStatus(sub) {
    if (sub.expired) return { label: "만료", cls: "is-expired", when: sub.until ? `${dateLabel(sub.until)} 만료` : "" };
    if (sub.isGift) return { label: "선물로 구독 중", cls: "is-gift", when: sub.until ? `${dateLabel(sub.until)}까지` : "" };
    if (sub.status === "CANCEL") return { label: "해지 예약", cls: "is-cancel", when: sub.until ? `${dateLabel(sub.until)}까지` : "" };
    return { label: "정기 결제 중", cls: "is-active", when: sub.until ? `다음 결제 ${dateLabel(sub.until)}` : "" };
  }

  function renderSubscriptions() {
    const box = $("ssSubChannels");
    $("ssSubError").hidden = state.subsOk;
    const all = [...state.subs].sort((a, b) => Number(a.expired) - Number(b.expired) || b.total - a.total);
    const FILTERS = [
      ["all", "전체", () => true],
      ["regular", "정기 구독", (sub) => sub.regular > 0],
      ["gift", "선물받은 구독", (sub) => sub.gift > 0],
      ["other", "다른 플랫폼", (sub) => sub.other > 0],
    ];
    if (!FILTERS.some(([key]) => key === state.subFilter)) state.subFilter = "all";
    const chips = $("ssSubFilter");
    chips.replaceChildren(
      ...FILTERS.filter(([key, , test]) => key !== "other" || all.some(test) || state.subFilter === "other").map(([key, label, test]) => {
        const button = el("button", "", label);
        button.type = "button";
        button.dataset.subFilter = key;
        button.setAttribute("aria-pressed", String(state.subFilter === key));
        button.append(el("span", "ss-chip-count", fmt(all.filter(test).length)));
        return button;
      }),
    );
    chips.hidden = !state.subsOk || !all.length;
    const test = FILTERS.find(([key]) => key === state.subFilter)[2];
    const subs = all.filter(test);
    $("ssSubEmpty").hidden = !state.subsOk || subs.length > 0;
    $("ssSubEmpty").textContent = all.length ? "해당하는 채널이 없습니다." : "구독했던 채널이 없습니다.";
    box.replaceChildren(
      ...subs.map((sub) => {
        const status = subscriptionStatus(sub);
        const card = el("article", "ss-ch");
        const head = el("div", "ss-ch-head");
        const text = el("div", "ss-ch-text");
        text.append(nameEl(sub.channelId));
        const tier = sub.tierNo ? `${sub.tierNo}티어` : "티어 모름";
        text.append(el("small", "", [tier, sub.tierName, status.when].filter(Boolean).join(" · ")));
        head.append(avatarEl(sub.channelId, 36), text, el("span", `ss-status ${status.cls}`, status.label));
        const dl = el("dl", "ss-kv");
        const add = (term, ...value) => {
          const dd = document.createElement("dd");
          dd.append(...value);
          dl.append(el("dt", "", term), dd);
        };
        add("정기 구독", `${fmt(sub.regular)}개월 · `, secret(sub.cost, "won", `sub|${sub.channelId}`));
        const giftRows = state.giftRecvRowsByChannel?.get(sub.channelId) || [];
        add("선물받은 구독권", `${fmt(sub.gift)}개${giftRows.length ? ` (${tierBreakdown(giftRows)})` : ""}`);
        if (sub.other) add("다른 플랫폼 개월", `${fmt(sub.other)}개월`);
        const formula = el(
          "p",
          "ss-formula",
          `총 ${fmt(sub.total)}개월 − 선물 ${fmt(sub.gift)}${sub.other ? ` − 다른 플랫폼 ${fmt(sub.other)}` : ""} = 정기 ${fmt(sub.regular)}개월`,
        );
        card.dataset.subChannel = sub.channelId;
        card.append(head, dl, formula);
        if (sub.giftOver) {
          card.append(
            el("p", "ss-formula-warn", "선물받은 구독권이 총 구독 개월보다 많아 정기 구독을 0개월로 계산했습니다."),
          );
        }
        return card;
      }),
    );
  }

  // ── 카드 → 채널 목록 창 ──────────────────────────────────────────────────
  // 항목: { id, sub, amount(null 이면 금액 없음), kind, goto("rank:<순위>" | "sub") }
  function cardChannels(card) {
    const period = state.period;
    const agg = state.agg[period];
    const label = PERIOD_LABEL[period];
    const byAmount = (a, b) => (b.amount ?? -1) - (a.amount ?? -1) || (b.n || 0) - (a.n || 0);
    const fromRank = (map, unit, rankKey) =>
      [...map.values()].map((e) => ({ id: e.id, n: e.n, sub: `${fmt(e.n)}${unit}`, amount: e.amount, goto: `rank:${rankKey}` }));
    if (card === "don.total") {
      return { title: "후원한 채널", sub: `${label} · 치즈 많은 순`, kind: "cheese", items: fromRank(agg.don.channels, "회", "don").sort(byAmount) };
    }
    if (card.startsWith("don.")) {
      const type = card.slice(4);
      const items = [];
      for (const entry of agg.don.channels.values()) {
        const rows = entry.rows.filter((r) => donationType(r.d) === type);
        if (!rows.length) continue;
        const amount = rows.reduce((sum, r) => sum + Math.max(0, Number(r.d.amount) || 0), 0);
        items.push({ id: entry.id, n: rows.length, sub: `${fmt(rows.length)}회`, amount, goto: `rank:don:${type}` });
      }
      return { title: `${TYPE_LABEL[type]} 채널`, sub: `${label} · 치즈 많은 순`, kind: "cheese", items: items.sort(byAmount) };
    }
    if (card === "giftSent") {
      const items = fromRank(agg.gs.channels, "개", "giftSent").map((item) => ({
        ...item,
        sub: `${item.sub} (${tierBreakdown(agg.gs.channels.get(item.id).rows)})`,
      }));
      return { title: "구독권을 선물한 채널", sub: `${label} · 금액 많은 순`, kind: "won", items: items.sort(byAmount) };
    }
    if (card === "giftRecv") {
      const items = fromRank(agg.gr.channels, "개", "giftRecv").map((item) => ({
        ...item,
        sub: `${item.sub} (${tierBreakdown(agg.gr.channels.get(item.id).rows)})`,
      }));
      return { title: "구독권을 선물받은 채널", sub: `${label} · 금액 많은 순`, kind: "won", items: items.sort(byAmount) };
    }
    const tierLabel = (sub) => (sub.tierNo ? `${sub.tierNo}티어` : "티어 모름");
    if (card === "regular") {
      const items = state.subs
        .filter((sub) => sub.regular > 0)
        .map((sub) => ({ id: sub.channelId, n: sub.regular, sub: `${fmt(sub.regular)}개월 · ${tierLabel(sub)} · 추정`, amount: sub.cost, goto: "sub" }));
      return { title: "정기 구독한 채널", sub: "누적 · 금액 많은 순", kind: "won", items: items.sort(byAmount) };
    }
    if (card === "other") {
      const items = state.subs
        .filter((sub) => sub.other > 0)
        .map((sub) => ({ id: sub.channelId, n: sub.other, sub: `다른 플랫폼 ${fmt(sub.other)}개월`, amount: null, goto: "sub" }));
      return { title: "다른 플랫폼 개월이 있는 채널", sub: "누적 · 개월 많은 순", kind: "won", items: items.sort((a, b) => b.n - a.n) };
    }
    // spend: 선물한 구독권(기간) + 정기 구독(누적일 때만)
    const map = new Map();
    for (const entry of agg.gs.channels.values()) {
      map.set(entry.id, { id: entry.id, amount: entry.amount, parts: [`선물 ${fmt(entry.n)}개`], goto: "rank:giftSent" });
    }
    if (period === "all" && state.subsOk) {
      for (const sub of state.subs) {
        if (!sub.regular) continue;
        const item = map.get(sub.channelId) || { id: sub.channelId, amount: 0, parts: [], goto: "sub" };
        item.parts.unshift(`정기 ${fmt(sub.regular)}개월(추정)`);
        item.amount += sub.cost || 0;
        map.set(sub.channelId, item);
      }
    }
    const items = [...map.values()].map((item) => ({ ...item, sub: item.parts.join(" · ") }));
    return {
      title: "구독에 쓴 채널",
      sub: period === "all" ? "누적 · 금액 많은 순" : `${label} · 선물한 구독권만 · 금액 많은 순`,
      kind: "won",
      items: items.sort(byAmount),
    };
  }

  function clearModalReveals() {
    for (const key of [...state.revealed]) if (key.startsWith("modal|")) state.revealed.delete(key);
  }

  let modalReturnFocus = null;
  function openChannelModal(card, opener, fromKeyboard = false) {
    if (!state.agg) return;
    const data = cardChannels(card);
    modalReturnFocus = opener || null;
    $("ssModalTitle").textContent = data.title;
    $("ssModalSub").textContent = `${data.sub} · ${fmt(data.items.length)}개 채널`;
    const list = $("ssModalList");
    if (!data.items.length) {
      list.replaceChildren(el("li", "ss-modal-empty", "해당하는 채널이 없습니다."));
    } else {
      list.replaceChildren(
        ...data.items.map((item, index) => {
          const li = el("li", "ss-modal-item");
          const row = el("div", "ss-modal-row");
          row.tabIndex = 0;
          row.setAttribute("role", "button");
          row.dataset.goto = `${item.goto}|${item.id}`;
          const text = el("span", "ss-rank-text");
          text.append(nameEl(item.id), el("small", "", item.sub));
          row.append(el("span", "ss-rank-no", String(index + 1)), avatarEl(item.id, 28), text);
          if (item.amount !== null && item.amount !== undefined) {
            row.append(secret(item.amount, data.kind, `modal|${card}|${state.period}|${item.id}`));
          }
          li.append(row);
          return li;
        }),
      );
    }
    state.modalRevealAll = state.revealAll;
    clearModalReveals();
    $("ssModal").hidden = false;
    applyAllSecrets();
    document.body.classList.add("ss-modal-open");
    // 마우스로 열었으면 닫기 버튼에 포커스 테두리를 띄우지 않는다(키보드로 열면 띄운다).
    $("ssModalClose").focus({ focusVisible: fromKeyboard });
  }

  function closeChannelModal() {
    if ($("ssModal").hidden) return;
    $("ssModal").hidden = true;
    state.modalRevealAll = false;
    clearModalReveals();
    document.body.classList.remove("ss-modal-open");
    modalReturnFocus?.focus?.();
    modalReturnFocus = null;
  }

  function flash(node) {
    if (!node) return;
    node.classList.remove("is-flash");
    void node.offsetWidth;
    node.classList.add("is-flash");
    setTimeout(() => node.classList.remove("is-flash"), 1600);
  }

  // 목록 창에서 채널을 고르면 그 순위 줄을 펼치거나 채널별 구독 카드로 간다.
  function goToChannel(target) {
    const [where, id] = target.split("|");
    const [, rankName, typeHint] = where.split(":");
    modalReturnFocus = null;
    closeChannelModal();
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (where.startsWith("rank:")) {
      const rankKey = rankName;
      if (state.view !== "cards") setView("cards");
      // 종류 카드에서 고른 채널이면 그 종류 칩으로, 아니면 지금 칩에 그 채널이 없을 때 전체로 돌린다.
      if (rankKey === "don") {
        if (typeHint) state.donType = typeHint;
        else if (!rankEntries("don").some((entry) => entry.id === id)) state.donType = "all";
      }
      const entries = rankEntries(rankKey).sort((a, b) => b.amount - a.amount || b.n - a.n);
      if (entries.findIndex((e) => e.id === id) >= RANK_PREVIEW) state.showMore.add(rankKey);
      state.expanded.add(`${rankKey}|${id}`);
      renderRank(rankKey);
      applyAllSecrets();
      const row = document.querySelector(`[data-expand="${CSS.escape(`${rankKey}|${id}`)}"]`);
      row?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
      flash(row?.closest(".ss-rank-row"));
      row?.focus({ preventScroll: true });
      return;
    }
    if (!document.querySelector(`[data-sub-channel="${CSS.escape(id)}"]`) && state.subFilter !== "all") {
      state.subFilter = "all";
      renderSubscriptions();
      applyAllSecrets();
    }
    const card = document.querySelector(`[data-sub-channel="${CSS.escape(id)}"]`);
    card?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
    flash(card);
  }

  // ── 섹션 바로가기·맨 위로 ────────────────────────────────────────────────
  let sectionNavObserver = null;
  function setupSectionNav() {
    const nav = $("ssSectionNav");
    const items =
      state.view === "table"
        ? [["ssTables", "기간 표"], ["ssSecSubs", "채널별 구독"]]
        : [["ssSecDon", "후원"], ["ssSecSpend", "구독에 쓴 비용"], ["ssSecRecv", "받은 구독권"], ["ssSecSubs", "채널별 구독"]];
    const rows = items.map(([id, label]) => ({ id, label, el: $(id) })).filter((row) => row.el && !$("ssBody").hidden);
    sectionNavObserver?.disconnect();
    if (rows.length < 2) {
      nav.hidden = true;
      return;
    }
    nav.replaceChildren(
      ...rows.map((row) => {
        const button = el("button");
        button.type = "button";
        button.dataset.navFor = row.id;
        button.dataset.tip = row.label;
        button.setAttribute("aria-label", row.label);
        button.append(el("i"), el("span", "", row.label));
        button.addEventListener("click", () => {
          const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
          row.el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
        });
        return button;
      }),
    );
    for (const button of nav.querySelectorAll("button")) button.firstChild.setAttribute("aria-hidden", "true");
    nav.hidden = false;
    const visible = new Set();
    sectionNavObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        }
        const current = rows.find((row) => visible.has(row.id))?.id || "";
        for (const button of nav.querySelectorAll("[data-nav-for]")) {
          button.setAttribute("aria-current", String(button.dataset.navFor === current));
        }
      },
      { rootMargin: "-20% 0px -60% 0px" },
    );
    for (const row of rows) sectionNavObserver.observe(row.el);
  }

  const topFab = $("ssFabTop");
  let topFabFrame = 0;
  function updateTopFab() {
    const shown = (window.scrollY || document.documentElement.scrollTop || 0) >= 400;
    topFab.hidden = false;
    topFab.classList.toggle("is-shown", shown);
    if (shown) topFab.removeAttribute("inert");
    else topFab.setAttribute("inert", "");
    if (!shown && document.activeElement === topFab) topFab.blur();
    topFab.tabIndex = shown ? 0 : -1;
  }
  window.addEventListener(
    "scroll",
    () => {
      if (topFabFrame) return;
      topFabFrame = requestAnimationFrame(() => {
        topFabFrame = 0;
        updateTopFab();
      });
    },
    { passive: true },
  );
  topFab.addEventListener("click", () => {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
  });
  updateTopFab();

  // 기간 막대가 위에 붙었는지(그림자 표시용). 막대 바로 위의 빈 표식이 화면 밖으로 나가면 붙은 것이다.
  new IntersectionObserver(([entry]) => {
    $("ssPeriodBar").classList.toggle("is-stuck", !entry.isIntersecting && entry.boundingClientRect.top < 0);
  }).observe($("ssStickySentinel"));

  // ── 전체 그리기 ──────────────────────────────────────────────────────────
  function applyView() {
    for (const button of document.querySelectorAll("[data-ss-view]")) {
      button.setAttribute("aria-pressed", String(button.dataset.ssView === state.view));
    }
    $("ssCards").hidden = state.view !== "cards";
    $("ssPeriodBar").hidden = state.view !== "cards";
    $("ssTables").hidden = state.view !== "table";
    setupSectionNav();
  }

  function setView(view) {
    state.view = view === "table" ? "table" : "cards";
    try {
      localStorage.setItem(VIEW_KEY, state.view);
    } catch {}
    applyView();
  }

  // 한 채널만 보는 중이면 머리 아래에 그 채널과 '전체 채널 보기'를 둔다.
  function renderChannelBar() {
    const bar = $("ssChannelBar");
    bar.hidden = !state.channel;
    if (!state.channel) return;
    const text = el("span", "ss-channel-bar-text");
    text.append(nameEl(state.channel), el("span", "", " 채널만 보는 중"));
    const clear = el("button", "ss-button", "전체 채널 보기");
    clear.type = "button";
    clear.dataset.clearChannel = "";
    bar.replaceChildren(avatarEl(state.channel, 28), text, clear);
    document.title = `치즈 플래터 - 후원·구독 통계 · ${channelName(state.channel)}`;
  }

  function renderAll() {
    if (!state.agg) return;
    renderChannelBar();
    $("ssImportNotice").hidden = state.imported;
    applyView();
    renderCards();
    renderTables();
    renderSubscriptions();
    applyAllSecrets();
    setupSectionNav();
  }

  function setState(message) {
    $("ssState").textContent = message;
    $("ssState").hidden = !message;
    $("ssBody").hidden = Boolean(message);
  }

  async function load() {
    const revision = ++state.loadRevision;
    setState("기록을 불러오는 중입니다.");
    const account = await currentAccount();
    if (revision !== state.loadRevision) return;
    if (!account.accountId) {
      setState(
        account.status === "logged-out"
          ? "치지직에 로그인하면 볼 수 있습니다. 로그인한 뒤 새로고침해 주세요."
          : "로그인 상태를 확인하지 못했습니다. 잠시 뒤 새로고침해 주세요.",
      );
      return;
    }
    state.accountId = account.accountId;
    let rows = [];
    let subs = { ok: false, rows: [] };
    try {
      const records = loadRecords(account.accountId);
      [rows, subs] = await Promise.all([
        records, loadSubscriptions(),
        loadEmojiMaps(account.accountId, async () => state.channel || (await records)[0]?.c),
      ]);
    } catch {
      if (revision === state.loadRevision) setState("기록을 읽지 못했습니다. 새로고침해 주세요.");
      return;
    }
    if (revision !== state.loadRevision) return;
    // src:"history" 는 내역 가져오기로만 생긴다(라이브 채팅은 src:"chat"). 가져왔는지는 채널과 상관없이 본다.
    state.imported = rows.some((row) => row.d.src === "history");
    if (state.channel) {
      rows = rows.filter((row) => row.c === state.channel);
      subs = { ...subs, rows: subs.rows.filter((sub) => sub.channelId === state.channel) };
    }
    state.rows = rows;
    state.subs = subs.rows;
    state.subsOk = subs.ok;
    state.subscribedNow = new Set(subs.rows.filter((s) => !s.expired).map((s) => s.channelId));
    for (const sub of subs.rows) {
      if (sub.name) state.meta.set(sub.channelId, { name: sub.name, imageUrl: sub.imageUrl, ...sub.mark });
    }
    state.agg = aggregate(periodBounds());
    computeRegular();
    setState("");
    renderAll();
    const ids = [...new Set([...rows.map((row) => row.c), ...(state.channel ? [state.channel] : [])])];
    await fillChannelMeta(ids, revision);
    if (revision === state.loadRevision) renderAll();
  }

  // ── 가져오기(채팅 리캡의 가져오기 모달을 이 화면 위 창으로 띄운다) ─────────
  function openImport() {
    if (document.querySelector(".ss-embed")) return;
    const frame = document.createElement("iframe");
    frame.className = "ss-embed";
    frame.title = "후원·구독 내역 가져오기";
    frame.src = chrome.runtime.getURL("chatRecap.html?embed=donation");
    document.body.append(frame);
    frame.addEventListener("load", () => frame.focus(), { once: true });
  }

  window.addEventListener("message", (event) => {
    if (event.origin !== location.origin || event.data?.source !== "cheese-chat-recap-embed") return;
    if (event.data.type !== "close") return;
    document.querySelector(".ss-embed")?.remove();
    void load();
  });

  // ── 입력 ─────────────────────────────────────────────────────────────────
  // 줄을 다시 그리므로 키보드로 연 경우에만 포커스를 되돌린다(마우스로 열었는데 테두리가 남지 않게).
  function toggleExpand(key, fromKeyboard = false) {
    if (state.expanded.has(key)) state.expanded.delete(key);
    else state.expanded.add(key);
    renderRank(key.split("|")[0]);
    applyAllSecrets();
    if (fromKeyboard) document.querySelector(`[data-expand="${CSS.escape(key)}"]`)?.focus();
  }

  document.addEventListener("click", (event) => {
    const target = event.target;
    const secretButton = target.closest?.(".ss-secret");
    if (secretButton) {
      const sid = secretButton.dataset.sid;
      // '모두 보기' 중에 하나를 누르면 그것만 가리는 게 아니라 전체 보기를 끈다(하나만 다시 보이게 되면 헷갈린다).
      //   창 안 값은 창의 '모두 보기'만, 페이지 값은 페이지의 '모두 보기'만 끈다.
      if (isModalSecret(secretButton)) {
        if (state.modalRevealAll) {
          state.modalRevealAll = false;
          clearModalReveals();
        } else if (state.revealed.has(sid)) state.revealed.delete(sid);
        else state.revealed.add(sid);
      } else if (state.revealAll) {
        state.revealAll = false;
        for (const key of [...state.revealed]) if (!key.startsWith("modal|")) state.revealed.delete(key);
      } else if (state.revealed.has(sid)) state.revealed.delete(sid);
      else state.revealed.add(sid);
      applyAllSecrets();
      return;
    }
    if (target.closest?.("a")) return;
    const expand = target.closest?.("[data-expand]");
    if (expand) {
      toggleExpand(expand.dataset.expand);
      return;
    }
    const more = target.closest?.("[data-more]");
    if (more) {
      const key = more.dataset.more;
      if (state.showMore.has(key)) state.showMore.delete(key);
      else state.showMore.add(key);
      renderRank(key);
      applyAllSecrets();
      return;
    }
    const periodButton = target.closest?.("[data-period]");
    if (periodButton) {
      state.period = periodButton.dataset.period;
      renderCards();
      applyAllSecrets();
      return;
    }
    const viewButton = target.closest?.("[data-ss-view]");
    if (viewButton) {
      setView(viewButton.dataset.ssView);
      return;
    }
    const donTypeButton = target.closest?.("[data-don-type]");
    if (donTypeButton) {
      state.donType = donTypeButton.dataset.donType;
      renderRank("don");
      applyAllSecrets();
      return;
    }
    const subFilterButton = target.closest?.("[data-sub-filter]");
    if (subFilterButton) {
      state.subFilter = subFilterButton.dataset.subFilter;
      renderSubscriptions();
      applyAllSecrets();
      return;
    }
    const rankAll = target.closest?.("[data-rank-all]");
    if (rankAll) {
      const key = rankAll.dataset.rankAll;
      setRankOpen(key, !rankFullyOpen(key));
      renderRank(key);
      applyAllSecrets();
      return;
    }
    if (target.closest?.("#ssExpandAll")) {
      const keys = Object.keys(RANKS).filter((key) => rankEntries(key).length);
      const open = !keys.every((key) => rankFullyOpen(key));
      for (const key of keys) {
        setRankOpen(key, open);
        renderRank(key);
      }
      applyAllSecrets();
      return;
    }
    const goto = target.closest?.("[data-goto]");
    if (goto) {
      goToChannel(goto.dataset.goto);
      return;
    }
    if (target.closest?.("#ssModalClose") || target === $("ssModal")) {
      closeChannelModal();
      return;
    }
    const card = target.closest?.("[data-card]");
    if (card) {
      openChannelModal(card.dataset.card, card);
      return;
    }
    if (target.closest?.("#ssRevealAllModal")) {
      state.modalRevealAll = !state.modalRevealAll;
      clearModalReveals();
      applyAllSecrets();
      return;
    }
    if (target.closest?.("#ssRevealAll, #ssRevealAllBar")) {
      state.revealAll = !state.revealAll;
      for (const key of [...state.revealed]) if (!key.startsWith("modal|")) state.revealed.delete(key);
      applyAllSecrets();
      return;
    }
    if (target.closest?.("[data-clear-channel]")) {
      state.channel = "";
      try {
        history.replaceState(null, "", location.pathname);
      } catch {}
      document.title = "치즈 플래터 - 후원·구독 통계";
      void load();
      return;
    }
    if (target.closest?.("#ssImport, [data-ss-import]")) {
      openImport();
      return;
    }
    if (target.closest?.("#ssRefresh")) void load();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !$("ssModal").hidden) {
      closeChannelModal();
      return;
    }
    if (event.key !== "Enter" && event.key !== " ") return;
    const node = event.target;
    if (node.matches?.("[data-expand]")) {
      event.preventDefault();
      toggleExpand(node.dataset.expand, true);
    } else if (node.matches?.("[data-goto]")) {
      event.preventDefault();
      goToChannel(node.dataset.goto);
    } else if (node.matches?.("[data-card]")) {
      event.preventDefault();
      openChannelModal(node.dataset.card, node, true);
    }
  });

  // 카드는 눌러서 채널 목록을 연다(키보드로도).
  for (const card of document.querySelectorAll("[data-card]")) {
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.setAttribute("aria-haspopup", "dialog");
  }

  // 다른 탭에 다녀오면 다시 가린다(화면 공유 중 실수로 드러난 채로 남지 않게).
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) return;
    state.revealAll = false;
    state.modalRevealAll = false;
    state.revealed.clear();
    applyAllSecrets();
  });

  // ── 테마 ─────────────────────────────────────────────────────────────────
  // 설정·채팅 리캡과 같은 값(localStorage cheeseSearchTheme, themeInit.js 가 첫 페인트 전에 적용)을 쓴다.
  const THEME_KEY = "cheeseSearchTheme";
  function reflectTheme() {
    const button = $("ssTheme");
    const dark = document.documentElement.dataset.theme === "dark";
    button.innerHTML = dark
      ? '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4"/></svg>'
      : '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';
    button.title = dark ? "라이트 모드로 전환" : "다크 모드로 전환";
    button.setAttribute("aria-label", button.title);
    button.setAttribute("aria-pressed", String(dark));
  }
  $("ssTheme").addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {}
    reflectTheme();
  });
  // 다른 확장 페이지(설정·채팅 리캡)에서 바꾸면 열린 이 화면도 따라간다.
  window.addEventListener("storage", (event) => {
    if (event.key !== THEME_KEY) return;
    document.documentElement.dataset.theme = event.newValue === "dark" ? "dark" : "light";
    reflectTheme();
  });
  reflectTheme();

  try {
    state.view = localStorage.getItem(VIEW_KEY) === "table" ? "table" : "cards";
  } catch {}
  applyView();
  void load();
})();

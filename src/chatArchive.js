// 치즈 플래터 - 내 채팅 보관함(chatArchive.html)
// 채팅 리캡이 모은 '내 채팅'(라이브·다시보기·후원·구독)을 채널 목록 + 시간순 목록으로 본다.
// 기록 읽기는 채팅 리캡과 같은 저장소(chatRecap:<계정>:<채널>:<월>, 카탈로그 chatRecapCatalog:<계정>)를 쓴다.
// 즐겨찾기는 cheeseChatArchiveStars 에 계정별로 두고, 기록이 지워져도 남도록 내용을 함께 담는다.
(() => {
  "use strict";

  const STORE_API = globalThis.CheeseChatRecapStore;
  const STORE_PREFIX = "chatRecap:";
  const CATALOG_PREFIX = "chatRecapCatalog:";
  const STARS_KEY = "cheeseChatArchiveStars";
  const EMOJI_KEY = "chatRecapEmojis";
  const LOCKED_EMOJI_KEY = "chatRecapLockedEmojis";
  const THEME_KEY = "cheeseSearchTheme";
  const USER_STATUS_URL = "https://comm-api.game.naver.com/nng_main/v1/user/getUserStatus";
  const API_BASE = "https://api.chzzk.naver.com";
  const HASH_RE = /^[0-9a-f]{32}$/i;
  const EMOJI_HOST_RE = /^https:\/\/(?:[a-z0-9-]+\.)*(?:pstatic\.net|naver\.net|navercdn\.com)\//i;
  const PAGE_SIZE = 200;
  const CAPTURE_CHUNK = 20;
  const CAPTURE_HINT = "이미지로 저장할 채팅을 눌러 고르세요.\n여러 줄을 한 번에 고르려면 첫 줄을 누르고, Shift 키를 누른 채 마지막 줄을 누르세요.";
  const TRANSPARENT_PNG =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkAAIAAAoAAv/lxKUAAAAASUVORK5CYII=";
  const DONATION_TYPE_LABEL = {
    CHAT: "채팅 후원",
    VIDEO: "영상 후원",
    MISSION_ALONE: "미션 후원",
    MISSION_PARTICIPATION: "미션 상금 쌓기",
    MISSION: "미션 후원",
    PARTY: "파티 후원",
  };

  const $ = (id) => document.getElementById(id);
  const state = {
    accountId: "",
    rows: [], // { t, m, c, d?, key }
    channels: new Map(), // id → { count, last }
    meta: new Map(), // id → { name, imageUrl, verifiedMark, verifiedMarkType }
    stars: new Map(), // key → { c, t, m, d?, at }
    emojiMap: Object.create(null),
    lockedEmojis: Object.create(null),
    selected: "all", // "all" | "star" | channelId
    kind: "all",
    from: "",
    to: "",
    keyword: "",
    channelFilter: "",
    filtered: [],
    dayCounts: new Map(),
    visible: 0,
    lastDateKey: "",
    loadRevision: 0,
    capture: { on: false, selected: new Set(), last: null },
  };

  // ── 공용 ─────────────────────────────────────────────────────────────────
  const pad = (n) => String(n).padStart(2, "0");
  const dayKey = (t) => {
    const d = new Date(t);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];
  const dayLabel = (t) => {
    const d = new Date(t);
    return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}. (${WEEKDAY[d.getDay()]})`;
  };
  const timeLabel = (t) => {
    const d = new Date(t);
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  const shortDate = (t) => {
    if (!t) return "";
    const d = new Date(t);
    const now = new Date();
    return d.getFullYear() === now.getFullYear()
      ? `${d.getMonth() + 1}.${d.getDate()}.`
      : `${String(d.getFullYear()).slice(2)}.${d.getMonth() + 1}.${d.getDate()}.`;
  };
  // 같은 채널·시각에 같은 내용이 둘 있을 수 있어(연속 채팅) 내용까지 섞어 고유 값을 만든다.
  function hashText(text) {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(36);
  }
  const rowKey = (row) => `${row.c}:${row.t}:${hashText(`${row.m}|${row.d ? JSON.stringify(row.d) : ""}`)}`;

  function channelName(id) {
    return state.meta.get(id)?.name || id.slice(0, 8);
  }

  function showToast(message, error = false) {
    let toast = document.querySelector(".ca-toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.className = "ca-toast";
      toast.setAttribute("role", "status");
      document.body.append(toast);
    }
    toast.textContent = message;
    toast.classList.toggle("is-error", error);
    toast.classList.add("is-show");
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(() => toast.classList.remove("is-show"), 3200);
  }

  function setBusy(button, busy) {
    if (!button) return;
    if (busy) {
      if (button.dataset.busy) return;
      button.dataset.busy = "1";
      button.dataset.label = button.innerHTML;
      button.style.minWidth = `${button.offsetWidth}px`;
      button.innerHTML = '<span class="ca-dots" aria-hidden="true"><i></i><i></i><i></i></span>';
      button.setAttribute("aria-busy", "true");
      button.disabled = true;
    } else if (button.dataset.busy) {
      button.innerHTML = button.dataset.label || "";
      button.style.minWidth = "";
      button.removeAttribute("aria-busy");
      button.disabled = false;
      delete button.dataset.busy;
      delete button.dataset.label;
    }
  }

  // ── 계정·기록 읽기 ───────────────────────────────────────────────────────
  async function currentAccount() {
    try {
      const res = await fetch(USER_STATUS_URL, { credentials: "include" });
      if (!res.ok) return { accountId: "", status: res.status === 401 || res.status === 403 ? "logged-out" : "unavailable" };
      const hash = String((await res.json())?.content?.userIdHash || "").trim();
      return HASH_RE.test(hash)
        ? { accountId: hash.toLowerCase(), status: "ok" }
        : { accountId: "", status: "logged-out" };
    } catch {
      return { accountId: "", status: "unavailable" };
    }
  }

  // 카탈로그(채널 → 월 목록). 없거나 완성 전이면 리캡 키만 훑어 만든다(읽기만, 저장은 리캡 화면이 한다).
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
      keys = typeof chrome.storage.local.getKeys === "function"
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

  async function loadEmojiMaps(accountId) {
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
    await applyEmojiPackAccess(accountId);
  }

  const subscriptionEmojiChannel = (url) => {
    const match = String(url || "").match(/\/subscription\/(?:emoji|emoticon)\/([0-9a-f]{32})(?:\/|$)/i);
    return match ? match[1].toLowerCase() : "";
  };

  // 지금 쓸 수 있는 이모티콘인지는 내 이모티콘 팩으로 다시 정한다(프로필 '내 채팅 기록'과 같은 규칙).
  // ⚠ 저장된 잠금 목록만 믿으면, 예전에 구독이 끊겨 잠겼다가 다시 구독한 채널의 이모티콘이 이름으로만
  //   보였다. 반대로 사전에 URL 이 남아 있어도 지금 구독하지 않은 채널의 구독 이모티콘은 이름만 보인다.
  async function applyEmojiPackAccess(accountId) {
    try {
      const res = await fetch(`${API_BASE}/service/v1/channels/${accountId}/emoji-packs`, {
        credentials: "include",
        headers: { accept: "application/json" },
      });
      if (!res.ok) return;
      const content = (await res.json())?.content;
      const locked = Object.create(null);
      const allowedSubscription = new Set();
      const subscribedChannels = new Set();
      for (const group of ["emojiPacks", "cheatKeyEmojiPacks", "subscriptionEmojiPacks"]) {
        for (const pack of Array.isArray(content?.[group]) ? content[group] : []) {
          const emojis = Array.isArray(pack?.emojis) ? pack.emojis : [];
          let ch = [pack?.channelId, pack?.channel?.channelId, pack?.ownerChannelId, pack?.creatorChannelId, pack?.emojiPackId]
            .map((value) => String(value || "").toLowerCase())
            .find((value) => HASH_RE.test(value));
          if (!ch) {
            ch = emojis
              .map((emoji) => subscriptionEmojiChannel(emoji?.emojiImageUrl || emoji?.imageUrl || emoji?.emojiUrl || ""))
              .find(Boolean);
          }
          if (group === "subscriptionEmojiPacks" && pack?.emojiPackLocked !== true && ch) subscribedChannels.add(ch);
          for (const emoji of emojis) {
            const key = String(emoji?.emojiId || "");
            if (!key) continue;
            const url = emoji?.emojiImageUrl || emoji?.imageUrl || emoji?.emojiUrl || "";
            if (pack?.emojiPackLocked === true) {
              const channelId = ch || subscriptionEmojiChannel(url);
              if (channelId) locked[key] = channelId;
            } else {
              if (group === "subscriptionEmojiPacks") allowedSubscription.add(key);
              // 사전에 아직 없는 쓸 수 있는 이모티콘은 팩의 주소로 채운다(보기 전용, 저장하지 않는다).
              if (url && EMOJI_HOST_RE.test(url) && !state.emojiMap[key]) state.emojiMap[key] = url;
            }
          }
        }
      }
      for (const [key, channelId] of Object.entries(state.lockedEmojis)) {
        if (allowedSubscription.has(key) || key in locked) continue;
        if (channelId && subscribedChannels.has(channelId)) continue;
        locked[key] = channelId;
      }
      const map = { ...state.emojiMap };
      for (const [key, url] of Object.entries(map)) {
        const channelId = subscriptionEmojiChannel(url);
        if (channelId && !allowedSubscription.has(key)) {
          delete map[key];
          if (!subscribedChannels.has(channelId)) locked[key] = channelId;
        }
      }
      state.emojiMap = map;
      state.lockedEmojis = locked;
    } catch {}
  }

  async function loadStars(accountId) {
    state.stars = new Map();
    try {
      const all = (await chrome.storage.local.get(STARS_KEY))?.[STARS_KEY];
      const mine = all?.accounts?.[accountId];
      if (mine && typeof mine === "object") {
        for (const [key, value] of Object.entries(mine)) {
          const t = Number(value?.t) || 0;
          const c = String(value?.c || "").toLowerCase();
          if (!t || !HASH_RE.test(c)) continue;
          state.stars.set(key, {
            c,
            t,
            m: String(value?.m || "").slice(0, 500),
            ...(value?.d && typeof value.d === "object" ? { d: value.d } : {}),
            at: Number(value?.at) || 0,
          });
        }
      }
    } catch {}
  }

  // 즐겨찾기 저장은 다른 탭과 겹쳐도 지워지지 않게 매번 다시 읽어 이 계정 몫만 바꾼다.
  async function saveStar(key, value) {
    const accountId = state.accountId;
    const all = (await chrome.storage.local.get(STARS_KEY))?.[STARS_KEY];
    const next = all && typeof all === "object" && all.accounts ? all : { v: 1, accounts: {} };
    const mine = { ...(next.accounts[accountId] || {}) };
    if (value) mine[key] = value;
    else delete mine[key];
    next.accounts = { ...next.accounts, [accountId]: mine };
    if (!Object.keys(mine).length) delete next.accounts[accountId];
    await chrome.storage.local.set({ [STARS_KEY]: { v: 1, accounts: next.accounts } });
  }

  async function loadRows(accountId, catalog, revision) {
    const rows = [];
    const channels = new Map();
    const entries = Object.entries(catalog);
    let done = 0;
    for (const [channelId, months] of entries) {
      const keys = months.map((month) => `${STORE_PREFIX}${accountId}:${channelId}:${month}`);
      const values = await STORE_API.loadMonths(chrome.storage.local, keys, 12);
      if (revision !== state.loadRevision) return null;
      let count = 0;
      let last = 0;
      const channelRows = [];
      for (const key of keys) {
        for (const item of values.get(key) || []) {
          const t = Number(item?.t) || 0;
          const m = String(item?.m || "");
          const d = item?.d && typeof item.d === "object" ? item.d : null;
          if (!t || (!m && !d)) continue;
          channelRows.push({ t, m, c: channelId, ...(d ? { d } : {}) });
        }
      }
      // 같은 선물받은 구독권이 여러 줄로 남은 경우 한 줄만 보인다(채팅 리캡과 같은 규칙, chatRecapStore 설명 참고).
      for (const row of STORE_API.collapseRepeatedGiftReceived(channelRows, () => channelId)) {
        row.key = rowKey(row);
        rows.push(row);
        count += 1;
        if (row.t > last) last = row.t;
      }
      if (count) channels.set(channelId, { count, last });
      done += 1;
      setStatus(`기록을 불러오는 중입니다. (${done}/${entries.length})`);
    }
    rows.sort((a, b) => b.t - a.t);
    return { rows, channels };
  }

  async function fetchChannelMeta(id) {
    try {
      const res = await fetch(`${API_BASE}/service/v1/channels/${id}`, { credentials: "include" });
      if (!res.ok) return null;
      const c = (await res.json())?.content || {};
      const name = String(c.channelName || "").trim();
      if (!name) return null;
      return {
        name,
        imageUrl: String(c.channelImageUrl || ""),
        ...globalThis.CheeseVerifiedMark.fields(c),
      };
    } catch {
      return null;
    }
  }

  async function fillChannelMeta(ids) {
    const queue = ids.filter((id) => !state.meta.has(id));
    for (let i = 0; i < queue.length; i += 4) {
      const batch = queue.slice(i, i + 4);
      const results = await Promise.all(batch.map(fetchChannelMeta));
      batch.forEach((id, index) => {
        if (results[index]) state.meta.set(id, results[index]);
      });
      renderChannels();
      refreshChannelLabels();
    }
  }

  // ── 그리기: 채널 목록 ─────────────────────────────────────────────────────
  function profileThumb(url) {
    const value = String(url || "");
    if (!value) return "";
    return /[?&]type=/.test(value) ? value : `${value}${value.includes("?") ? "&" : "?"}type=f120_120_na`;
  }

  function avatarEl(id, size) {
    const meta = state.meta.get(id);
    const wrap = document.createElement("span");
    wrap.className = "ca-avatar";
    wrap.style.width = wrap.style.height = `${size}px`;
    if (meta?.imageUrl) {
      const img = document.createElement("img");
      img.src = profileThumb(meta.imageUrl);
      img.alt = "";
      img.width = img.height = size;
      img.loading = "lazy";
      img.decoding = "async";
      wrap.append(img);
    } else {
      wrap.classList.add("is-default");
    }
    return wrap;
  }

  function markEl(id) {
    const meta = state.meta.get(id);
    const kind = meta ? globalThis.CheeseVerifiedMark.kind(meta) : "";
    if (!kind) return null;
    const mark = document.createElement("i");
    mark.className = "ca-mark";
    mark.dataset.cheeseMark = kind;
    mark.setAttribute("aria-label", `${globalThis.CheeseVerifiedMark.label(kind)} 채널`);
    return mark;
  }

  function channelItem(value, label, count, sub, icon) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ca-channel";
    button.setAttribute("role", "option");
    button.dataset.channel = value;
    button.setAttribute("aria-selected", String(state.selected === value));
    if (icon) button.append(icon);
    const text = document.createElement("span");
    text.className = "ca-channel-text";
    const name = document.createElement("strong");
    name.className = "ca-channel-name";
    const nameText = document.createElement("span");
    nameText.textContent = label;
    name.append(nameText);
    if (HASH_RE.test(value)) {
      const mark = markEl(value);
      if (mark) name.append(mark);
    }
    text.append(name);
    if (sub) {
      const small = document.createElement("small");
      small.textContent = sub;
      text.append(small);
    }
    const num = document.createElement("span");
    num.className = "ca-channel-count";
    num.textContent = count.toLocaleString("ko-KR");
    button.append(text, num);
    return button;
  }

  function renderChannels() {
    const box = $("caChannels");
    const filter = state.channelFilter.trim().toLocaleLowerCase("ko-KR");
    const fragment = document.createDocumentFragment();
    if (!filter) {
      const all = document.createElement("span");
      all.className = "ca-channel-icon is-all";
      all.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';
      fragment.append(channelItem("all", "전체", state.rows.length, `${state.channels.size.toLocaleString("ko-KR")}개 채널`, all));
      const star = document.createElement("span");
      star.className = "ca-channel-icon is-star";
      star.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M12 2.5l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5L2.6 9.3l6.5-.9z"/></svg>';
      fragment.append(channelItem("star", "즐겨찾기", state.stars.size, "", star));
      const divider = document.createElement("hr");
      divider.className = "ca-channel-divider";
      fragment.append(divider);
    }
    const ids = [...state.channels.entries()]
      .sort((a, b) => b[1].last - a[1].last)
      .map(([id]) => id)
      .filter((id) => !filter || channelName(id).toLocaleLowerCase("ko-KR").includes(filter));
    for (const id of ids) {
      const info = state.channels.get(id);
      fragment.append(channelItem(id, channelName(id), info.count, `마지막 ${shortDate(info.last)}`, avatarEl(id, 30)));
    }
    if (filter && !ids.length) {
      const empty = document.createElement("p");
      empty.className = "ca-channel-empty";
      empty.textContent = "맞는 채널이 없습니다.";
      fragment.append(empty);
    }
    box.replaceChildren(fragment);
  }

  // ── 그리기: 채팅 목록 ─────────────────────────────────────────────────────
  function donationTone(amount) {
    const v = Number(amount) || 0;
    if (v >= 1000000) return "brick";
    if (v >= 500000) return "camel";
    if (v >= 100000) return "green";
    if (v >= 10000) return "cyan";
    if (v > 0) return "violet";
    return "neutral";
  }
  function tierText(d) {
    const name = String(d?.tierName || "").trim();
    if (name) return name;
    const no = Number(d?.tier) || 0;
    return no ? `${no}티어` : "";
  }
  const partyHolding = (d) => String(d?.status || "").toUpperCase() === "HOLDING";
  function partyDonationTitle(d) {
    return [
      d.partyName ? `파티: ${d.partyName}` : "",
      partyHolding(d) ? "대기 중: 호스트가 결과를 확정하면 사용 처리됩니다" : d.status ? "확정됨" : "",
      d.hostOnly ? "후원한 채널을 몰라 호스트 채널에 기록했습니다" : d.hostChannelName ? `호스트: ${d.hostChannelName}` : "",
      d.anonymous ? "익명으로 후원" : "",
    ].filter(Boolean).join("\n");
  }
  function donationLabel(d) {
    if (!d || typeof d !== "object") return null;
    if (d.kind === "DONATION") {
      const label = DONATION_TYPE_LABEL[d.type] || "후원";
      const text = d.amount ? `${label} ${Number(d.amount).toLocaleString()}` : label;
      if (d.type === "PARTY") {
        // 파티 후원은 호스트가 결과를 확정할 때까지 대기(HOLDING)다.
        return { tone: donationTone(d.amount), text: partyHolding(d) ? `${text} · 대기` : text, title: partyDonationTitle(d) };
      }
      return {
        tone: donationTone(d.amount),
        text,
        title: d.anonymous ? "익명으로 후원" : d.videoType ? (d.videoType === "YOUTUBE" ? "YouTube" : "클립") : "",
      };
    }
    if (d.kind === "SUBSCRIPTION") {
      return { tone: "subscription", text: ["구독", tierText(d), d.month ? `${d.month}개월` : ""].filter(Boolean).join(" "), title: "" };
    }
    if (d.kind === "GIFT_RECEIVED") {
      return { tone: "gift", text: [tierText(d), "구독권 받음"].filter(Boolean).join(" "), title: d.anonymous ? "익명" : d.who || "" };
    }
    if (d.kind === "GIFT_SENT") {
      return { tone: "gift", text: [tierText(d), "구독권 선물", d.quantity > 1 ? `${d.quantity}개` : ""].filter(Boolean).join(" "), title: d.who || "" };
    }
    return null;
  }
  const isDonationRow = (row) => Boolean(donationLabel(row.d));

  // 채팅 글자: {:키:} 는 이모티콘. 잠긴(구독하지 않은) 이모티콘은 이미지 대신 이름만 보인다.
  function appendMessage(target, text) {
    const raw = String(text || "");
    const pattern = /\{:([^:}]+):\}/g;
    let last = 0;
    let match = null;
    while ((match = pattern.exec(raw)) !== null) {
      if (match.index > last) target.append(document.createTextNode(raw.slice(last, match.index)));
      const key = String(match[1] || "").trim();
      const url = state.emojiMap[key];
      if (!(key in state.lockedEmojis) && typeof url === "string" && EMOJI_HOST_RE.test(url)) {
        const img = document.createElement("img");
        img.src = url;
        img.alt = key;
        img.className = "ca-emoji";
        img.width = img.height = 22;
        img.loading = "lazy";
        img.decoding = "async";
        img.draggable = false;
        // 이미지를 못 받으면 한 번 더 받아 보고, 그래도 안 되면(지워진 이모티콘 등) 깨진 그림 대신
        //   이름을 보인다. 한꺼번에 많이 받을 때 잠깐 실패한 것까지 이름으로 굳히지 않게 한다.
        let retried = false;
        img.addEventListener("error", () => {
          if (!retried) {
            retried = true;
            setTimeout(() => {
              img.src = `${url}${url.includes("?") ? "&" : "?"}r=1`;
            }, 1200);
            return;
          }
          img.replaceWith(emojiText(key, "error"));
        });
        target.append(img);
      } else {
        target.append(emojiText(key, key in state.lockedEmojis ? "locked" : "missing"));
      }
      last = pattern.lastIndex;
    }
    if (last < raw.length) target.append(document.createTextNode(raw.slice(last)));
  }
  // 이미지로 못 보이는 이모티콘. 왜 글자인지(잠김·사전에 없음·받기 실패) 남겨 둔다(진단용).
  function emojiText(key, reason) {
    const span = document.createElement("span");
    span.className = "ca-emoji-text";
    span.dataset.emojiFallback = reason;
    span.textContent = `{${key}}`;
    return span;
  }
  // 내보내기용 글자(이모티콘은 {이름}).
  const plainMessage = (text) => String(text || "").replace(/\{:([^:}]+):\}/g, (_, key) => `{${String(key).trim()}}`);

  function messageSearchText(row) {
    return `${donationLabel(row.d)?.text || ""} ${plainMessage(row.m)}`.toLocaleLowerCase("ko-KR");
  }

  const STAR_SVG_EMPTY = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.5l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5L2.6 9.3l6.5-.9z"/></svg>';
  const STAR_SVG_FILL = '<svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.5l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5L2.6 9.3l6.5-.9z"/></svg>';
  const DOWNLOAD_SVG = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/></svg>';
  const OPEN_SVG = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>';
  const TRASH_SVG = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg>';
  const PLAY_SVG = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="3"/><path d="m10 9 5 3-5 3z" fill="currentColor"/></svg>';

  function appendChipName(chip, id) {
    const name = document.createElement("span");
    name.className = "ca-row-channel-name";
    name.textContent = channelName(id);
    chip.append(name);
    const mark = markEl(id);
    if (mark) chip.append(mark);
  }

  function rowEl(row) {
    const el = document.createElement("div");
    el.className = "ca-row";
    el.dataset.key = row.key;
    if (state.capture.selected.has(row.key)) el.classList.add("is-capture-selected");
    const time = document.createElement("time");
    time.className = "ca-time";
    time.dateTime = new Date(row.t).toISOString();
    time.textContent = timeLabel(row.t);
    el.append(time);
    if (state.selected === "all" || state.selected === "star") {
      const chip = document.createElement("span");
      chip.className = "ca-row-channel";
      chip.dataset.channelLabel = row.c;
      chip.append(avatarEl(row.c, 18));
      appendChipName(chip, row.c);
      el.append(chip);
    }
    const message = document.createElement("span");
    message.className = "ca-message";
    const badge = donationLabel(row.d);
    if (badge) {
      const b = document.createElement("b");
      b.className = `ca-donation is-${badge.tone}`;
      b.textContent = badge.text;
      if (badge.title) b.title = badge.title;
      message.append(b);
    }
    appendMessage(message, row.m);
    el.append(message);
    const actions = document.createElement("span");
    actions.className = "ca-actions";
    const starred = state.stars.has(row.key);
    actions.innerHTML =
      `<button type="button" class="ca-action is-star${starred ? " is-on" : ""}" data-action="star" aria-pressed="${starred}" aria-label="${starred ? "즐겨찾기 해제" : "즐겨찾기"}" title="${starred ? "즐겨찾기 해제" : "즐겨찾기"}">${starred ? STAR_SVG_FILL : STAR_SVG_EMPTY}</button>` +
      `<button type="button" class="ca-action" data-action="vod" aria-label="다시보기에서 이 시점 보기" title="다시보기에서 이 시점 보기">${PLAY_SVG}</button>`;
    el.append(actions);
    return el;
  }

  function scopeRows() {
    if (state.selected === "star") {
      return [...state.stars.entries()]
        .map(([key, value]) => ({ ...value, key }))
        .sort((a, b) => b.t - a.t);
    }
    if (state.selected === "all") return state.rows;
    return state.rows.filter((row) => row.c === state.selected);
  }

  function applyFilters() {
    const from = state.from ? new Date(`${state.from}T00:00:00`).getTime() : 0;
    const to = state.to ? new Date(`${state.to}T23:59:59.999`).getTime() : Infinity;
    const keyword = state.keyword.trim().toLocaleLowerCase("ko-KR");
    state.filtered = scopeRows().filter((row) => {
      if (row.t < from || row.t > to) return false;
      if (state.kind === "chat" && isDonationRow(row)) return false;
      if (state.kind === "donation" && !isDonationRow(row)) return false;
      return !keyword || messageSearchText(row).includes(keyword);
    });
    state.dayCounts = new Map();
    for (const row of state.filtered) {
      const key = dayKey(row.t);
      state.dayCounts.set(key, (state.dayCounts.get(key) || 0) + 1);
    }
    state.visible = 0;
    state.lastDateKey = "";
    $("caList").replaceChildren();
    appendMore();
    renderScope();
    const total = state.filtered.length;
    if (!state.accountId) return;
    setStatus(
      total
        ? `${total.toLocaleString("ko-KR")}개`
        : state.selected === "star" && !state.stars.size
          ? "즐겨찾기한 채팅이 없습니다. 채팅에 마우스를 올려 별 버튼을 누르면 여기에 모입니다."
          : "조건에 맞는 기록이 없습니다.",
    );
  }

  // 날짜 머리: 날짜와 그날 채팅 개수(지금 거른 조건 기준).
  function dateHeadEl(t, count) {
    const head = document.createElement("div");
    head.className = "ca-date-head";
    head.dataset.day = dayKey(t);
    const label = document.createElement("span");
    label.textContent = dayLabel(t);
    head.append(label);
    if (count) {
      const num = document.createElement("small");
      num.className = "ca-date-count";
      num.textContent = `${count.toLocaleString("ko-KR")}개`;
      head.append(num);
    }
    return head;
  }

  function appendMore() {
    const next = state.filtered.slice(state.visible, state.visible + PAGE_SIZE);
    if (!next.length) return;
    const fragment = document.createDocumentFragment();
    for (const row of next) {
      const key = dayKey(row.t);
      if (key !== state.lastDateKey) {
        state.lastDateKey = key;
        fragment.append(dateHeadEl(row.t, state.dayCounts.get(key) || 0));
      }
      fragment.append(rowEl(row));
    }
    $("caList").append(fragment);
    state.visible += next.length;
  }

  function renderScope() {
    const box = $("caScope");
    box.replaceChildren();
    if (!HASH_RE.test(state.selected)) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    box.append(avatarEl(state.selected, 32));
    const title = document.createElement("span");
    title.className = "ca-scope-title";
    const name = document.createElement("strong");
    name.textContent = channelName(state.selected);
    title.append(name);
    const mark = markEl(state.selected);
    if (mark) title.append(mark);
    box.append(title);
    // 오른쪽 끝: 가져오기 · 채널 열기 · 삭제
    const actions = document.createElement("span");
    actions.className = "ca-scope-actions";
    const importButton = document.createElement("button");
    importButton.type = "button";
    importButton.className = "ca-button ca-text-button";
    importButton.dataset.channelImport = state.selected;
    importButton.title = "이 채널의 다시보기 채팅·후원·구독 내역 가져오기";
    importButton.innerHTML = `${DOWNLOAD_SVG}<span>가져오기</span>`;
    const link = document.createElement("a");
    link.href = `https://chzzk.naver.com/${state.selected}`;
    link.target = "_blank";
    link.rel = "noopener";
    link.className = "ca-button ca-text-button";
    link.title = "치지직에서 이 채널 열기";
    link.innerHTML = `${OPEN_SVG}<span>채널 열기</span>`;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "ca-button ca-text-button ca-danger";
    remove.dataset.channelDelete = state.selected;
    remove.title = "이 채널의 내 채팅 기록 지우기";
    remove.innerHTML = `${TRASH_SVG}<span>삭제</span>`;
    actions.append(importButton, link, remove);
    box.append(actions);
  }

  // 채널 이름이 늦게 오면 이미 그린 줄의 이름·사진만 바꾼다(목록을 다시 그리지 않는다).
  function refreshChannelLabels() {
    for (const chip of document.querySelectorAll("[data-channel-label]")) {
      const id = chip.dataset.channelLabel;
      if (!state.meta.has(id) || chip.dataset.filled) continue;
      chip.dataset.filled = "1";
      chip.replaceChildren(avatarEl(id, 18));
      appendChipName(chip, id);
    }
    if (HASH_RE.test(state.selected)) renderScope();
  }

  function setStatus(text) {
    $("caStatus").textContent = text;
  }

  // ── 다시보기 그 시점 ───────────────────────────────────────────────────────
  // 다시보기 목록의 publishDateAt 은 방송이 끝나 올라온 시각, duration 은 길이다. 채팅 뒤에 올라온
  // 영상을 가까운 것부터 보며, 상세의 liveOpenDate 가 채팅보다 늦은 영상은 건너뛰고, 그 밖에는
  // 영상 시작 시각(vodStartTime.js)으로 정확한 위치를 잰다. 치지직은 /video/<번호>?currentTime=<초> 를
  // 그대로 받는다.
  // ⚠ 17시간 넘는 방송은 61200초마다 나뉘고, 모든 조각이 같은 liveOpenDate 를 가진다. 조각의
  //   duration 은 그 조각 길이뿐이고 등록도 늦다(실측: 2부가 방송 끝난 뒤 33시간). 그래서 예전처럼
  //   '올린 시각 − 길이 − 1시간' 안에 채팅이 드는 영상만 고르면 나뉜 방송의 조각을 놓쳤다. 채팅 뒤
  //   REPLAY_WINDOW_MS 안에 올라온 영상을 모두 후보로 보고, 위치는 조각 시작 시각으로 잰다.
  const replayCache = new Map(); // channelId → { videos: [], page, done }
  const replayDetailCache = new Map(); // videoNo → { open, duration } | null
  const REPLAY_WINDOW_MS = 8 * 24 * 60 * 60 * 1000;
  // 조각 1부는 liveOpenDate 보다 몇 초 늦게 시작한다. 그 사이 채팅은 0초로 연다.
  const REPLAY_EARLY_SLACK_SEC = 15;
  const REPLAY_MAX_PAGES = 20;

  async function replayPage(channelId) {
    const entry = replayCache.get(channelId) || { videos: [], page: 0, done: false };
    replayCache.set(channelId, entry);
    if (entry.done) return false;
    const res = await fetch(
      `${API_BASE}/service/v1/channels/${channelId}/videos?sortType=LATEST&pagingType=PAGE&page=${entry.page}&size=50&publishDateAt=&videoType=REPLAY`,
      { credentials: "include" },
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const content = (await res.json())?.content || {};
    const list = Array.isArray(content.data) ? content.data : [];
    for (const v of list) {
      const no = Number(v?.videoNo) || 0;
      const at = Number(v?.publishDateAt) || 0;
      if (no && at) entry.videos.push({ no, at, duration: Number(v?.duration) || 0 });
    }
    entry.page += 1;
    const totalPages = Number(content.totalPages) || 0;
    if (!list.length || (totalPages && entry.page >= totalPages) || entry.page >= REPLAY_MAX_PAGES) entry.done = true;
    return true;
  }

  const parseKst = (value) => {
    const m = String(value || "").match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})/);
    return m ? Date.parse(`${m[1]}T${m[2]}+09:00`) : NaN;
  };

  async function replayDetail(no) {
    if (replayDetailCache.has(no)) return replayDetailCache.get(no);
    let detail = null;
    try {
      const res = await fetch(`${API_BASE}/service/v2/videos/${no}`, { credentials: "include" });
      if (res.ok) {
        const c = (await res.json())?.content || {};
        const open = parseKst(c.liveOpenDate);
        if (Number.isFinite(open)) {
          detail = { open, duration: Number(c.duration) || 0 };
          // 시작 시각을 잴 때 상세를 다시 받지 않게 넘겨 둔다.
          globalThis.CheeseVodStartTime?.noteDetail(no, c);
        }
      }
    } catch {}
    replayDetailCache.set(no, detail);
    return detail;
  }

  // 이 영상 0초의 실제 시각. 공용 모듈이 없으면 liveOpenDate.
  async function replayStartAt(no, detail) {
    try {
      const start = await globalThis.CheeseVodStartTime?.resolve(no);
      if (Number(start?.at) > 0) return Number(start.at);
    } catch {}
    return detail.open;
  }

  async function findReplay(channelId, t) {
    // 목록은 최신순이다. 채팅보다 먼저 올라온 영상이 보일 때까지 받아 후보를 모두 모은 뒤,
    // 채팅에 가까운(먼저 올라온) 영상부터 본다. 대개 첫 후보가 그 방송이다.
    for (let guard = 0; guard <= REPLAY_MAX_PAGES; guard++) {
      const entry = replayCache.get(channelId);
      const oldest = entry?.videos.at(-1);
      if (entry?.done || (oldest && oldest.at < t)) break;
      if (!(await replayPage(channelId))) break;
    }
    const candidates = (replayCache.get(channelId)?.videos || [])
      .filter((v) => v.at >= t && v.at - t <= REPLAY_WINDOW_MS)
      .sort((a, b) => a.at - b.at);
    for (const video of candidates) {
      const detail = await replayDetail(video.no);
      // 채팅보다 늦게 시작한 방송이면 시작 시각을 재지 않는다(채팅 요청을 아낀다).
      if (!detail || detail.open > t + REPLAY_EARLY_SLACK_SEC * 1000) continue;
      const start = await replayStartAt(video.no, detail);
      const offset = (t - start) / 1000;
      if (offset >= -REPLAY_EARLY_SLACK_SEC && offset <= (detail.duration || video.duration) + 5) {
        return { videoNo: video.no, offset: Math.max(0, offset) };
      }
    }
    return null;
  }

  async function openReplayAt(row, button) {
    setBusy(button, true);
    try {
      const found = await findReplay(row.c, row.t);
      if (!found) {
        showToast("이 채팅이 있는 다시보기를 찾지 못했습니다. 지워졌거나 공개되지 않았을 수 있습니다.", true);
        return;
      }
      // 채팅을 친 순간보다 조금 앞에서 시작해 앞뒤 흐름을 볼 수 있게 한다.
      const sec = Math.max(0, Math.floor(found.offset) - 5);
      window.open(`https://chzzk.naver.com/video/${found.videoNo}?currentTime=${sec}`, "_blank", "noopener");
    } catch {
      showToast("다시보기 목록을 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.", true);
    } finally {
      setBusy(button, false);
    }
  }

  // ── 즐겨찾기 ─────────────────────────────────────────────────────────────────
  async function toggleStar(row, button) {
    const on = !state.stars.has(row.key);
    const value = on ? { c: row.c, t: row.t, m: row.m, ...(row.d ? { d: row.d } : {}), at: Date.now() } : null;
    if (on) state.stars.set(row.key, value);
    else state.stars.delete(row.key);
    paintStar(button, on);
    try {
      await saveStar(row.key, value);
    } catch {
      if (on) state.stars.delete(row.key);
      else state.stars.set(row.key, { ...row });
      paintStar(button, !on);
      showToast("즐겨찾기를 저장하지 못했습니다.", true);
      return;
    }
    // 즐겨찾기 보기에서 빼면 그 줄을 목록에서 걷는다.
    if (!on && state.selected === "star") {
      const rowNode = button.closest(".ca-row");
      rowNode?.remove();
      state.filtered = state.filtered.filter((item) => item.key !== row.key);
      state.visible = Math.max(0, state.visible - 1);
      const day = dayKey(row.t);
      const left = Math.max(0, (state.dayCounts.get(day) || 1) - 1);
      state.dayCounts.set(day, left);
      const countEl = $("caList").querySelector(`.ca-date-head[data-day="${day}"] .ca-date-count`);
      if (countEl) countEl.textContent = `${left.toLocaleString("ko-KR")}개`;
      setStatus(state.filtered.length ? `${state.filtered.length.toLocaleString("ko-KR")}개` : "즐겨찾기한 채팅이 없습니다. 채팅에 마우스를 올려 별 버튼을 누르면 여기에 모입니다.");
      cleanupDateHeads();
    }
    const starOption = document.querySelector('.ca-channel[data-channel="star"] .ca-channel-count');
    if (starOption) starOption.textContent = state.stars.size.toLocaleString("ko-KR");
  }

  function paintStar(button, on) {
    if (!button) return;
    button.classList.toggle("is-on", on);
    button.setAttribute("aria-pressed", String(on));
    button.setAttribute("aria-label", on ? "즐겨찾기 해제" : "즐겨찾기");
    button.title = on ? "즐겨찾기 해제" : "즐겨찾기";
    button.innerHTML = on ? STAR_SVG_FILL : STAR_SVG_EMPTY;
  }

  function cleanupDateHeads() {
    for (const head of $("caList").querySelectorAll(".ca-date-head")) {
      const next = head.nextElementSibling;
      if (!next || next.classList.contains("ca-date-head")) head.remove();
    }
  }

  // ── 내보내기 ───────────────────────────────────────────────────────────────
  function scopeTitle() {
    if (state.selected === "all") return "전체";
    if (state.selected === "star") return "즐겨찾기";
    return channelName(state.selected);
  }

  function fileSafe(text) {
    return (
      String(text || "")
        .trim()
        // eslint-disable-next-line no-control-regex
        .replace(/[\u0000-\u001f\u007f]/g, "")
        .replace(/\p{Cf}/gu, "")
        .replace(/[\\/:*?"<>|]+/g, "-")
        .replace(/\s+/g, "-")
        .slice(0, 60)
        .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/g, "")
        .replace(/(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "") || "chat-archive"
    );
  }

  async function download(blob, name, ext) {
    const url = URL.createObjectURL(blob);
    const day = dayKey(Date.now());
    const start = (filename, saveAs) =>
      new Promise((resolve, reject) => {
        chrome.downloads.download({ url, filename, saveAs }, (id) => {
          const error = chrome.runtime.lastError;
          if (error || id == null) reject(new Error(error?.message || "download-failed"));
          else resolve(id);
        });
      });
    try {
      try {
        await start(`Cheese-Platter/chat-archive/${day}-${fileSafe(name)}.${ext}`, false);
      } catch (error) {
        if (!/invalid.*filename|filename.*invalid|파일\s*이름|잘못된.*파일/i.test(String(error?.message || ""))) throw error;
        await start(`Cheese-Platter/chat-archive/${day}-chat-archive.${ext}`, true);
      }
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
  }

  const csvCell = (value) => {
    const text = String(value ?? "");
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };

  function exportRows(format) {
    const rows = state.filtered;
    if (!rows.length) {
      showToast("내보낼 기록이 없습니다.", true);
      return;
    }
    const sorted = rows.slice().sort((a, b) => a.t - b.t);
    let text = "";
    if (format === "csv") {
      const lines = [["날짜", "시각", "채널", "채널 ID", "종류", "금액", "내용"].join(",")];
      for (const row of sorted) {
        const d = new Date(row.t);
        const badge = donationLabel(row.d);
        lines.push(
          [
            dayKey(row.t),
            `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`,
            channelName(row.c),
            row.c,
            badge ? badge.text : "채팅",
            row.d?.kind === "DONATION" ? Number(row.d.amount) || "" : "",
            plainMessage(row.m),
          ].map(csvCell).join(","),
        );
      }
      // 엑셀이 한글을 깨뜨리지 않게 BOM 을 붙인다.
      text = `﻿${lines.join("\r\n")}\r\n`;
    } else {
      const lines = [`내 채팅 보관함 · ${scopeTitle()} · ${sorted.length}개`, ""];
      let lastDay = "";
      for (const row of sorted) {
        const key = dayKey(row.t);
        if (key !== lastDay) {
          if (lastDay) lines.push("");
          lines.push(`[${dayLabel(row.t)}]`);
          lastDay = key;
        }
        const badge = donationLabel(row.d);
        const channel = state.selected === "all" || state.selected === "star" ? `${channelName(row.c)}  ` : "";
        lines.push(`${timeLabel(row.t)}  ${channel}${badge ? `[${badge.text}] ` : ""}${plainMessage(row.m)}`);
      }
      text = `${lines.join("\n")}\n`;
    }
    const type = format === "csv" ? "text/csv;charset=utf-8" : "text/plain;charset=utf-8";
    download(new Blob([text], { type }), `내채팅-${scopeTitle()}`, format)
      .then(() => showToast(`${sorted.length.toLocaleString("ko-KR")}개를 저장했습니다.`))
      .catch(() => showToast("파일을 저장하지 못했습니다.", true));
  }

  // ── PNG 저장(채팅 골라서) ───────────────────────────────────────────────────
  function setCapture(on) {
    state.capture.on = on;
    state.capture.last = null;
    if (!on) state.capture.selected.clear();
    document.body.classList.toggle("is-capturing", on);
    $("caCapture").setAttribute("aria-pressed", String(on));
    $("caCaptureBar").hidden = !on;
    for (const row of $("caList").querySelectorAll(".ca-row.is-capture-selected")) {
      if (!state.capture.selected.has(row.dataset.key)) row.classList.remove("is-capture-selected");
    }
    paintCaptureBar();
  }

  function paintCaptureBar() {
    const count = state.capture.selected.size;
    $("caCaptureSave").disabled = !count;
    $("caCaptureText").textContent = count
      ? `${count.toLocaleString("ko-KR")}개 골랐습니다.${count > CAPTURE_CHUNK ? ` ${CAPTURE_CHUNK}개씩 ${Math.ceil(count / CAPTURE_CHUNK)}장으로 저장합니다.` : ""}`
      : CAPTURE_HINT;
  }

  function toggleCaptureRow(rowNode, range) {
    const key = rowNode.dataset.key;
    const rows = [...$("caList").querySelectorAll(".ca-row")];
    if (range && state.capture.last) {
      const a = rows.findIndex((row) => row.dataset.key === state.capture.last);
      const b = rows.indexOf(rowNode);
      if (a >= 0 && b >= 0) {
        const [s, e] = a < b ? [a, b] : [b, a];
        for (let i = s; i <= e; i++) {
          state.capture.selected.add(rows[i].dataset.key);
          rows[i].classList.add("is-capture-selected");
        }
        state.capture.last = key;
        paintCaptureBar();
        return;
      }
    }
    if (state.capture.selected.has(key)) {
      state.capture.selected.delete(key);
      rowNode.classList.remove("is-capture-selected");
    } else {
      state.capture.selected.add(key);
      rowNode.classList.add("is-capture-selected");
    }
    state.capture.last = key;
    paintCaptureBar();
  }

  function requestImagePermission() {
    if (!chrome.permissions?.request) return Promise.resolve(false);
    return new Promise((resolve) => {
      chrome.permissions.request(
        { origins: ["https://nng-phinf.pstatic.net/*", "https://ssl.pstatic.net/*"] },
        (granted) => {
          void chrome.runtime.lastError;
          resolve(granted === true);
        },
      );
    });
  }

  async function inlineImages(root) {
    await Promise.all(
      [...root.querySelectorAll("img")].map(async (img) => {
        const src = img.getAttribute("src") || "";
        if (!src || src.startsWith("data:")) return;
        try {
          const res = await fetch(src);
          if (!res.ok) throw new Error("image");
          const blob = await res.blob();
          img.src = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ""));
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(blob);
          });
        } catch {
          img.src = TRANSPARENT_PNG;
        }
      }),
    );
  }

  async function saveCapture() {
    const button = $("caCaptureSave");
    // ⚠ 권한 요청은 누른 직후(사용자 동작 안)에 불러야 한다.
    const permission = requestImagePermission();
    setBusy(button, true);
    try {
      await permission;
      if (!globalThis.htmlToImage?.toBlob) throw new Error("이미지 캡처 모듈을 불러오지 못했습니다.");
      const keys = state.capture.selected;
      const rows = state.filtered.filter((row) => keys.has(row.key));
      if (!rows.length) return;
      const pages = Math.ceil(rows.length / CAPTURE_CHUNK);
      const background = getComputedStyle(document.body).backgroundColor || "#ffffff";
      const width = Math.max(420, Math.min(760, Math.round($("caList").getBoundingClientRect().width)));
      const times = rows.map((row) => row.t);
      const range = `${dayLabel(Math.min(...times))} ~ ${dayLabel(Math.max(...times))}`;
      for (let page = 0; page < pages; page++) {
        const chunk = rows.slice(page * CAPTURE_CHUNK, (page + 1) * CAPTURE_CHUNK);
        const sheet = document.createElement("div");
        sheet.className = "ca-capture-sheet";
        sheet.style.width = `${width}px`;
        sheet.style.background = background;
        const head = document.createElement("header");
        head.className = "ca-capture-head";
        const title = document.createElement("strong");
        title.textContent = "내 채팅 보관함";
        const accent = document.createElement("span");
        accent.textContent = scopeTitle();
        const note = document.createElement("small");
        note.textContent = pages > 1 ? `${range} · ${page + 1}/${pages}` : range;
        head.append(title, accent, note);
        const list = document.createElement("div");
        list.className = "ca-list";
        let lastDay = "";
        for (const row of chunk) {
          const key = dayKey(row.t);
          if (key !== lastDay) {
            lastDay = key;
            const dateHead = document.createElement("div");
            dateHead.className = "ca-date-head";
            dateHead.textContent = dayLabel(row.t);
            list.append(dateHead);
          }
          const node = rowEl(row);
          node.classList.remove("is-capture-selected");
          node.querySelector(".ca-actions")?.remove();
          list.append(node);
        }
        sheet.append(head, list);
        const stage = document.createElement("div");
        stage.className = "ca-capture-stage";
        stage.append(sheet);
        document.body.append(stage);
        try {
          await inlineImages(sheet);
          await document.fonts?.ready;
          const rect = sheet.getBoundingClientRect();
          const blob = await globalThis.htmlToImage.toBlob(sheet, {
            backgroundColor: background,
            cacheBust: false,
            imagePlaceholder: TRANSPARENT_PNG,
            pixelRatio: 2,
            skipFonts: true,
            width: Math.ceil(rect.width),
            height: Math.ceil(rect.height),
          });
          if (!blob) throw new Error("이미지를 만들지 못했습니다.");
          await download(blob, `내채팅-${scopeTitle()}${pages > 1 ? `-${page + 1}` : ""}`, "png");
        } finally {
          stage.remove();
        }
      }
      showToast(pages > 1 ? `${pages}장으로 저장했습니다.` : "이미지를 저장했습니다.");
      setCapture(false);
    } catch (error) {
      showToast(error?.message && /[가-힣]/.test(error.message) ? error.message : "이미지를 저장하지 못했습니다.", true);
    } finally {
      setBusy(button, false);
    }
  }

  // ── 불러오기 ─────────────────────────────────────────────────────────────
  async function load() {
    const revision = ++state.loadRevision;
    setStatus("기록을 불러오는 중입니다.");
    const account = await currentAccount();
    if (revision !== state.loadRevision) return;
    if (!account.accountId) {
      state.accountId = "";
      state.rows = [];
      state.channels = new Map();
      renderChannels();
      $("caList").replaceChildren();
      setStatus(
        account.status === "logged-out"
          ? "치지직에 로그인하면 그 계정으로 남긴 채팅 기록을 볼 수 있습니다."
          : "로그인 상태를 확인하지 못했습니다. 잠시 뒤 새로고침해 주세요.",
      );
      return;
    }
    if (account.accountId !== state.accountId) {
      state.selected = readSelectedFromUrl() || "all";
      state.meta = new Map();
    }
    state.accountId = account.accountId;
    await Promise.all([loadEmojiMaps(account.accountId), loadStars(account.accountId)]);
    const catalog = await loadCatalog(account.accountId);
    const loaded = await loadRows(account.accountId, catalog, revision);
    if (!loaded || revision !== state.loadRevision) return;
    state.rows = loaded.rows;
    state.channels = loaded.channels;
    if (HASH_RE.test(state.selected) && !state.channels.has(state.selected)) state.selected = "all";
    renderChannels();
    applyFilters();
    if (!state.rows.length && !state.stars.size) {
      setStatus("아직 저장된 채팅 기록이 없습니다. 설정 > 채팅에서 '채팅 리캡'을 켜면 라이브에서 보낸 채팅이 쌓입니다.");
    }
    const ids = [...state.channels.entries()].sort((a, b) => b[1].last - a[1].last).map(([id]) => id);
    for (const star of state.stars.values()) if (!ids.includes(star.c)) ids.push(star.c);
    void fillChannelMeta(ids);
  }

  function readSelectedFromUrl() {
    const value = new URLSearchParams(location.search).get("channel") || "";
    return HASH_RE.test(value) ? value.toLowerCase() : value === "star" ? "star" : "";
  }

  function selectChannel(value) {
    if (state.selected === value) return;
    state.selected = value;
    for (const option of $("caChannels").querySelectorAll(".ca-channel")) {
      option.setAttribute("aria-selected", String(option.dataset.channel === value));
    }
    state.capture.selected.clear();
    state.capture.last = null;
    paintCaptureBar();
    try {
      const url = new URL(location.href);
      if (value === "all") url.searchParams.delete("channel");
      else url.searchParams.set("channel", value);
      history.replaceState(null, "", url);
    } catch {}
    applyFilters();
    $("caScroll").scrollTo({ top: 0 });
    window.scrollTo({ top: 0 });
  }

  // ── 기간 고르기(통나무파워 내역과 같은 달력) ─────────────────────────────────────
  const pickerMonths = { from: null, to: null };
  const monthStart = (d) => new Date(d.getFullYear(), d.getMonth(), 1);
  const ARROW = (d) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="${d}" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"></path></svg>`;

  function datePickerHtml(key) {
    const label = key === "from" ? "시작일" : "종료일";
    return (
      `<button type="button" class="popup-date-trigger" data-action="date-toggle" aria-haspopup="dialog" aria-expanded="false"><span data-date-label="${key}">${label}</span></button>` +
      `<div class="popup-calendar" role="dialog" aria-label="${label} 선택" hidden>` +
      `<div class="popup-calendar-head"><button type="button" class="popup-calendar-nav" data-calendar-action="prev" aria-label="이전 달">${ARROW("M15 5l-6 7 6 7")}</button>` +
      `<strong data-calendar-title></strong><button type="button" class="popup-calendar-nav" data-calendar-action="next" aria-label="다음 달">${ARROW("M9 5l6 7-6 7")}</button></div>` +
      `<div class="popup-calendar-presets" aria-label="빠른 기간 선택"><button type="button" data-range-preset="week">최근 1주일</button><button type="button" data-range-preset="month1">1개월</button><button type="button" data-range-preset="month3">3개월</button><button type="button" data-range-preset="month6">6개월</button><button type="button" data-range-preset="year1">1년</button></div>` +
      `<div class="popup-calendar-weekdays" aria-hidden="true"><span>일</span><span>월</span><span>화</span><span>수</span><span>목</span><span>금</span><span>토</span></div>` +
      `<div class="popup-calendar-grid" data-calendar-grid></div>` +
      `<div class="popup-calendar-actions"><button type="button" data-calendar-action="yesterday">어제</button><button type="button" data-calendar-action="today">오늘</button><button type="button" data-calendar-action="clear">초기화</button><button type="button" data-calendar-action="close">닫기</button></div>` +
      `</div>`
    );
  }

  function renderPicker(key) {
    const root = document.querySelector(`[data-date-picker="${key}"]`);
    if (!root) return;
    const value = state[key];
    const month = pickerMonths[key] || monthStart(value ? new Date(`${value}T00:00:00`) : new Date());
    pickerMonths[key] = month;
    const label = root.querySelector(`[data-date-label="${key}"]`);
    if (label) label.textContent = value || (key === "from" ? "시작일" : "종료일");
    root.classList.toggle("has-value", Boolean(value));
    // 년월 제목을 누르면 년·월을 바로 고르는 칸이 열린다(채널 동영상 검색 달력과 같다).
    const title = root.querySelector("[data-calendar-title]");
    if (title) {
      const open = root.querySelector("[data-calendar-month-popover]")?.hidden === false;
      title.innerHTML = `<button type="button" class="popup-calendar-title-button" data-calendar-action="month-popover" aria-haspopup="dialog" aria-expanded="${open}">${new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "long" }).format(month)}</button>`;
    }
    renderMonthPopover(root, month);
    const grid = root.querySelector("[data-calendar-grid]");
    if (!grid) return;
    const first = monthStart(month);
    const start = new Date(first);
    start.setDate(first.getDate() - first.getDay());
    const today = dayKey(Date.now());
    let html = "";
    for (let i = 0; i < 42; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const k = dayKey(d.getTime());
      const cls = [
        "popup-calendar-day",
        d.getMonth() !== month.getMonth() ? "is-outside" : "",
        k === today ? "is-today" : "",
        k === value ? "is-selected" : "",
        state.from && state.to && k > state.from && k < state.to ? "is-range" : "",
      ].filter(Boolean).join(" ");
      html += `<button type="button" class="${cls}" data-date="${k}">${d.getDate()}</button>`;
    }
    grid.innerHTML = html;
  }

  function renderMonthPopover(root, month) {
    let popover = root.querySelector("[data-calendar-month-popover]");
    if (!popover) {
      popover = document.createElement("div");
      popover.className = "popup-calendar-month-popover";
      popover.dataset.calendarMonthPopover = "1";
      popover.hidden = true;
      root.querySelector(".popup-calendar-head")?.after(popover);
    }
    // 치지직은 2023년에 열었다. 그 해부터 올해까지.
    const thisYear = new Date().getFullYear();
    const years = Array.from({ length: Math.max(1, thisYear - 2023 + 1) }, (_, i) => 2023 + i);
    popover.innerHTML =
      `<div class="popup-calendar-picker-years" aria-label="년도 선택">${years.map((y) => `<button type="button" data-calendar-year="${y}" aria-selected="${y === month.getFullYear()}">${y}년</button>`).join("")}</div>` +
      `<div class="popup-calendar-picker-months" aria-label="월 선택">${Array.from({ length: 12 }, (_, i) => `<button type="button" data-calendar-month="${i + 1}" aria-selected="${i === month.getMonth()}">${i + 1}월</button>`).join("")}</div>`;
  }

  function setMonthPopover(root, open) {
    const popover = root.querySelector("[data-calendar-month-popover]");
    if (popover) popover.hidden = !open;
    root.querySelector("[data-calendar-action='month-popover']")?.setAttribute("aria-expanded", String(open));
  }

  function closePickers(except) {
    for (const root of document.querySelectorAll("[data-date-picker]")) {
      if (root === except) continue;
      setMonthPopover(root, false);
      root.querySelector(".popup-calendar")?.setAttribute("hidden", "");
      root.querySelector("[data-action='date-toggle']")?.setAttribute("aria-expanded", "false");
    }
  }

  // 시작 > 종료가 되면 결과가 늘 0건이라 반대쪽을 맞춘다.
  function commitRange(changedKey) {
    if (state.from && state.to && state.from > state.to) {
      if (changedKey === "from") state.to = state.from;
      else state.from = state.to;
    }
    closePickers(null);
    renderPicker("from");
    renderPicker("to");
    applyFilters();
  }

  function bindDatePickers() {
    for (const root of document.querySelectorAll("[data-date-picker]")) {
      root.innerHTML = datePickerHtml(root.dataset.datePicker);
      renderPicker(root.dataset.datePicker);
    }
    document.addEventListener("click", (event) => {
      const root = event.target.closest?.("[data-date-picker]");
      if (!root) {
        closePickers(null);
        return;
      }
      const key = root.dataset.datePicker;
      const toggle = event.target.closest("[data-action='date-toggle']");
      if (toggle) {
        const calendar = root.querySelector(".popup-calendar");
        const open = calendar.hidden;
        closePickers(root);
        calendar.hidden = !open;
        toggle.setAttribute("aria-expanded", String(open));
        if (open) renderPicker(key);
        return;
      }
      const preset = event.target.closest("[data-range-preset]");
      if (preset) {
        const today = new Date();
        const from = new Date(today);
        const p = preset.dataset.rangePreset;
        if (p === "week") from.setDate(today.getDate() - 7);
        else if (p === "month1") from.setMonth(today.getMonth() - 1);
        else if (p === "month3") from.setMonth(today.getMonth() - 3);
        else if (p === "month6") from.setMonth(today.getMonth() - 6);
        else if (p === "year1") from.setFullYear(today.getFullYear() - 1);
        state.from = dayKey(from.getTime());
        state.to = dayKey(today.getTime());
        pickerMonths.from = monthStart(from);
        pickerMonths.to = monthStart(today);
        commitRange(key);
        return;
      }
      const yearButton = event.target.closest("[data-calendar-year]");
      const monthButton = event.target.closest("[data-calendar-month]");
      if (yearButton || monthButton) {
        const m = pickerMonths[key];
        pickerMonths[key] = yearButton
          ? new Date(Number(yearButton.dataset.calendarYear), m.getMonth(), 1)
          : new Date(m.getFullYear(), Number(monthButton.dataset.calendarMonth) - 1, 1);
        setMonthPopover(root, false);
        renderPicker(key);
        return;
      }
      const action = event.target.closest("[data-calendar-action]")?.dataset.calendarAction;
      if (action === "month-popover") {
        setMonthPopover(root, root.querySelector("[data-calendar-month-popover]")?.hidden !== false);
        return;
      }
      if (action === "prev" || action === "next") {
        const m = pickerMonths[key];
        pickerMonths[key] = new Date(m.getFullYear(), m.getMonth() + (action === "prev" ? -1 : 1), 1);
        renderPicker(key);
        return;
      }
      if (action === "today" || action === "yesterday") {
        const d = new Date();
        if (action === "yesterday") d.setDate(d.getDate() - 1);
        state[key] = dayKey(d.getTime());
        pickerMonths[key] = monthStart(d);
        commitRange(key);
        return;
      }
      if (action === "clear") {
        state[key] = "";
        commitRange(key);
        return;
      }
      if (action === "close") {
        closePickers(null);
        return;
      }
      const day = event.target.closest(".popup-calendar-day");
      if (day) {
        state[key] = day.dataset.date || "";
        commitRange(key);
      }
    });
  }

  // ── 가져오기(채팅 리캡의 가져오기 모달을 이 화면 위 창으로 띄운다) ─────────────────
  // 가져오기 코드는 채팅 리캡에만 있다. chatRecap.html?embed= 는 모달만 보이는 화면이라, 탭을 옮기지 않고
  // 여기서 가져온다. 모달을 닫으면 리캡이 알려 오고, 창을 걷은 뒤 새 기록을 다시 읽는다.
  function openImport(kind, channelId = "") {
    if (document.querySelector(".ca-embed")) return;
    const frame = document.createElement("iframe");
    frame.className = "ca-embed";
    frame.title = kind === "donation" ? "후원·구독 내역 가져오기" : "다시보기에서 채팅 가져오기";
    const params = new URLSearchParams({ embed: kind });
    if (HASH_RE.test(channelId)) params.set("channel", channelId);
    frame.src = chrome.runtime.getURL(`chatRecap.html?${params}`);
    document.body.append(frame);
    document.body.classList.add("is-importing");
    frame.addEventListener("load", () => frame.focus(), { once: true });
  }
  window.addEventListener("message", (event) => {
    if (event.origin !== location.origin || event.data?.source !== "cheese-chat-recap-embed") return;
    if (importState.worker && event.source === importState.worker.contentWindow) {
      onWorkerMessage(event.data);
      return;
    }
    if (event.data.type !== "close") return;
    document.querySelector(".ca-embed")?.remove();
    document.body.classList.remove("is-importing");
    void load();
  });
  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-import]");
    if (button) openImport(button.dataset.import, button.dataset.importChannel || "");
    const channelButton = event.target.closest?.("[data-channel-import]");
    if (channelButton) openChannelImport(channelButton.dataset.channelImport);
  });

  // ── 채팅 글자 크기(목록·이모티콘·PNG 에 함께 적용, 설정 백업에 포함) ─────────────
  const FONT_KEY = "cheeseChatArchiveFontScale";
  const FONT_MIN = 0.8;
  const FONT_MAX = 1.6;
  let fontScale = 1;
  const normalizeFontScale = (value) => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.round(Math.min(FONT_MAX, Math.max(FONT_MIN, n)) * 10) / 10 : 1;
  };
  function applyFontScale(value) {
    fontScale = normalizeFontScale(value);
    document.documentElement.style.setProperty("--ca-font-scale", String(fontScale));
    $("caFontValue").textContent = `${Math.round(fontScale * 100)}%`;
    document.querySelector('[data-font="down"]').disabled = fontScale <= FONT_MIN;
    document.querySelector('[data-font="up"]').disabled = fontScale >= FONT_MAX;
  }
  document.querySelector(".ca-font").addEventListener("click", (event) => {
    const button = event.target.closest("[data-font]");
    if (!button) return;
    const next =
      button.dataset.font === "reset" ? 1 : fontScale + (button.dataset.font === "up" ? 0.1 : -0.1);
    applyFontScale(next);
    try {
      void chrome.storage.local.set({ [FONT_KEY]: fontScale });
    } catch {}
  });
  // 글자 크기 묶음 위에서 휠을 돌려도 바꾼다(위로 = 크게). 트랙패드처럼 잘게 오는 휠은 모아서 한 칸씩.
  let fontWheelAcc = 0;
  let fontWheelAt = 0;
  document.querySelector(".ca-font").addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      const now = performance.now();
      if (now - fontWheelAt > 400) fontWheelAcc = 0;
      fontWheelAt = now;
      fontWheelAcc += event.deltaMode === 1 ? event.deltaY * 40 : event.deltaY;
      if (Math.abs(fontWheelAcc) < 40) return;
      const step = fontWheelAcc < 0 ? 0.1 : -0.1;
      fontWheelAcc = 0;
      const before = fontScale;
      applyFontScale(fontScale + step);
      if (fontScale === before) return;
      try {
        void chrome.storage.local.set({ [FONT_KEY]: fontScale });
      } catch {}
    },
    { passive: false },
  );
  void chrome.storage.local
    .get(FONT_KEY)
    .then((data) => applyFontScale(data?.[FONT_KEY] ?? 1))
    .catch(() => applyFontScale(1));

  // ── 채널 전용 가져오기 모달 ─────────────────────────────────────────────────
  // 모달은 여기서 그리고, 실제 가져오기는 채팅 리캡 코드를 보이지 않는 창(chatRecap.html?embed=worker)에서
  // 돌려 진행만 받는다(가져오기 로직은 리캡 한 곳에만 둔다). 후원·구독은 결제 내역에 채널별 조회가 없어
  // 전체를 읽되 이 채널 것만 저장한다.
  const IMPORT_LIMITS = [
    [3, "최근 3개"],
    [5, "최근 5개"],
    [10, "최근 10개"],
    [20, "최근 20개"],
    [0, "전체"],
    ["custom", "직접 고르기"],
  ];
  const importState = { running: false, ran: false, channelId: "", worker: null, ready: null, picker: null };

  // 이 계정이 이미 가져온 다시보기(채팅 리캡 가져오기와 같은 기록).
  async function importedVideos() {
    try {
      const all = (await chrome.storage.local.get("chatRecapImportedVideos"))?.chatRecapImportedVideos;
      const mine = all && typeof all === "object" ? all[state.accountId] : null;
      return new Set(Array.isArray(mine) ? mine.map(String) : []);
    } catch {
      return new Set();
    }
  }

  function closeChannelImport() {
    const modal = document.querySelector(".ca-modal");
    if (!modal) return;
    if (importState.running) {
      setImportText("가져오는 중에는 닫을 수 없습니다. 중단을 누른 뒤 닫아 주세요.");
      return;
    }
    modal.remove();
    importState.picker?.destroy();
    importState.picker = null;
    importState.worker?.remove();
    importState.worker = null;
    importState.ready = null;
    document.body.classList.remove("is-importing");
    if (importState.ran) {
      importState.ran = false;
      void load();
    }
  }

  function setImportText(text) {
    const el = document.querySelector("[data-ci-progress-text]");
    if (el) el.textContent = text;
  }
  function setImportRatio(ratio) {
    const bar = document.querySelector("[data-ci-progress]");
    if (!bar) return;
    bar.hidden = ratio == null;
    if (ratio == null) return;
    // 채팅 리캡 가져오기와 같은 막대: 핸들에 지금 가져오는 채널 프로필을 띄운다.
    const pct = `${Math.max(0, Math.min(1, ratio)) * 100}%`;
    bar.querySelector(".ca-ci-fill").style.width = pct;
    const handle = bar.querySelector(".ca-ci-handle");
    const image = state.meta.get(importState.channelId)?.imageUrl;
    if (image) {
      const src = profileThumb(image);
      if (handle.getAttribute("src") !== src) handle.src = src;
      handle.style.left = pct;
      handle.hidden = false;
    } else {
      handle.hidden = true;
    }
  }

  function openChannelImport(channelId) {
    if (document.querySelector(".ca-modal") || !HASH_RE.test(channelId)) return;
    importState.channelId = channelId;
    let savedLimit = 5;
    try {
      // ⚠ 저장된 값이 없으면 null → Number(null) 이 0(전체)이 된다. 값이 있을 때만 읽는다.
      const raw = localStorage.getItem("cheeseChatArchiveImportLimit");
      const v = raw === "custom" ? "custom" : raw === null || raw === "" ? NaN : Number(raw);
      if (IMPORT_LIMITS.some(([n]) => n === v)) savedLimit = v;
    } catch {}
    const modal = document.createElement("div");
    modal.className = "ca-modal";
    modal.innerHTML = `
      <div class="ca-modal-box" role="dialog" aria-modal="true" aria-labelledby="caImportTitle">
        <header class="ca-modal-head">
          <strong id="caImportTitle">기록 가져오기</strong>
          <button type="button" class="ca-modal-close" data-ci-close aria-label="닫기">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
          </button>
        </header>
        <div class="ca-modal-channel" data-ci-channel></div>
        <div class="ca-ci-option">
          <label class="ca-ci-check"><input type="checkbox" data-ci-vod checked /><span><b>다시보기 채팅</b><small>이 채널의 다시보기에서 내가 남긴 채팅을 찾습니다. 이미 가져온 다시보기는 건너뜁니다.</small></span></label>
          <div class="ca-select" data-ci-limit-wrap>
            <button type="button" class="ca-select-button" data-ci-limit data-value="${savedLimit}" aria-haspopup="listbox" aria-expanded="false" aria-label="가져올 다시보기 수">
              <span data-ci-limit-label>${IMPORT_LIMITS.find(([n]) => n === savedLimit)[1]}</span>
            </button>
            <ul class="ca-select-list" role="listbox" aria-label="가져올 다시보기 수" hidden>${IMPORT_LIMITS.map(([n, label]) => `<li role="option" tabindex="-1" data-value="${n}" aria-selected="${n === savedLimit}">${label}</li>`).join("")}</ul>
          </div>
        </div>
        <div class="ca-ci-picker" data-ci-picker hidden></div>
        <div class="ca-ci-option">
          <label class="ca-ci-check"><input type="checkbox" data-ci-donation checked /><span><b>후원·구독 내역</b><small>내 결제 내역 전체를 확인하고 이 채널 것만 저장합니다.</small></span></label>
        </div>
        <p class="ca-ci-progress-text" data-ci-progress-text role="status" aria-live="polite"></p>
        <div class="ca-ci-progress" data-ci-progress hidden>
          <div class="ca-ci-track"><div class="ca-ci-fill"></div><img class="ca-ci-handle" alt="" decoding="async" hidden /></div>
        </div>
        <footer class="ca-modal-foot">
          <button type="button" class="ca-button" data-ci-cancel hidden>중단</button>
          <button type="button" class="ca-button ca-primary" data-ci-start>가져오기</button>
        </footer>
      </div>`;
    const channelBox = modal.querySelector("[data-ci-channel]");
    channelBox.append(avatarEl(channelId, 36));
    const name = document.createElement("strong");
    name.textContent = channelName(channelId);
    channelBox.append(name);
    const mark = markEl(channelId);
    if (mark) channelBox.append(mark);
    document.body.append(modal);
    document.body.classList.add("is-importing");
    modal.addEventListener("click", (event) => {
      if (event.target === modal || event.target.closest("[data-ci-close]")) closeChannelImport();
    });
    const start = modal.querySelector("[data-ci-start]");
    const cancel = modal.querySelector("[data-ci-cancel]");
    const vod = modal.querySelector("[data-ci-vod]");
    const donation = modal.querySelector("[data-ci-donation]");
    const limit = modal.querySelector("[data-ci-limit]");
    const limitList = modal.querySelector(".ca-select-list");
    const closeLimit = () => {
      limitList.hidden = true;
      limit.setAttribute("aria-expanded", "false");
    };
    const pickLimit = (item) => {
      limit.dataset.value = item.dataset.value;
      modal.querySelector("[data-ci-limit-label]").textContent = item.textContent;
      for (const option of limitList.children) option.setAttribute("aria-selected", String(option === item));
      closeLimit();
      limit.focus();
      try {
        localStorage.setItem("cheeseChatArchiveImportLimit", item.dataset.value);
      } catch {}
      syncPicker();
    };
    // 직접 고르기: 모달을 넓히고 아래에 이 채널의 다시보기 목록을 연다(공용 replayPicker.js).
    const pickerBox = modal.querySelector("[data-ci-picker]");
    const isCustom = () => limit.dataset.value === "custom";
    const syncPicker = () => {
      const on = isCustom() && vod.checked;
      pickerBox.hidden = !on;
      modal.querySelector(".ca-modal-box").classList.toggle("is-wide", isCustom());
      if (on && !importState.picker && globalThis.CheeseReplayPicker) {
        const meta = state.meta.get(channelId);
        importState.picker = globalThis.CheeseReplayPicker.mount(pickerBox, {
          channels: [{ channelId, name: channelName(channelId), imageUrl: meta?.imageUrl ? profileThumb(meta.imageUrl) : "" }],
          onChange: () => syncStart(),
        });
        void importedVideos().then((set) => importState.picker?.setImported(set));
      }
      syncStart();
    };
    limit.addEventListener("click", () => {
      if (limit.disabled) return;
      const open = limitList.hidden;
      limitList.hidden = !open;
      limit.setAttribute("aria-expanded", String(open));
      if (open) limitList.querySelector('[aria-selected="true"]')?.focus();
    });
    limit.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      limit.click();
    });
    limitList.addEventListener("click", (event) => {
      const item = event.target.closest("[data-value]");
      if (item) pickLimit(item);
    });
    limitList.addEventListener("keydown", (event) => {
      const items = [...limitList.children];
      const index = items.indexOf(document.activeElement);
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        items[(index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
      } else if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        if (items[index]) pickLimit(items[index]);
      } else if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeLimit();
        limit.focus();
      }
    });
    modal.addEventListener("pointerdown", (event) => {
      if (!event.target.closest("[data-ci-limit-wrap]")) closeLimit();
    });
    const syncStart = () => {
      const picked = isCustom() && vod.checked ? importState.picker?.count() || 0 : 0;
      if (start.dataset.mode !== "done") {
        // 직접 고르기인데 하나도 고르지 않았으면 다시보기 쪽은 할 일이 없다.
        const vodReady = vod.checked && (!isCustom() || picked > 0);
        start.disabled = importState.running || (!vodReady && !donation.checked);
        start.textContent = picked ? `가져오기 (${picked.toLocaleString("ko-KR")}개)` : "가져오기";
      }
      limit.disabled = !vod.checked || importState.running;
    };
    vod.addEventListener("change", syncPicker);
    donation.addEventListener("change", syncStart);
    cancel.addEventListener("click", () => {
      importState.worker?.contentWindow?.postMessage({ source: "cheese-chat-archive", type: "cancel" }, location.origin);
      cancel.disabled = true;
      setImportText("중단하는 중입니다…");
    });
    start.addEventListener("click", async () => {
      if (start.dataset.mode === "done") {
        closeChannelImport();
        return;
      }
      if (importState.running) return;
      // 직접 고르기에서 아무것도 고르지 않았으면 다시보기는 건너뛴다(후원·구독만).
      const videos = isCustom() ? importState.picker?.selection().get(channelId) || [] : [];
      const doVod = vod.checked && (!isCustom() || videos.length > 0);
      importState.running = true;
      importState.ran = true;
      importState.plan = { vod: doVod, donation: donation.checked };
      for (const input of [vod, donation, limit]) input.disabled = true;
      start.disabled = true;
      cancel.hidden = false;
      cancel.disabled = false;
      setImportText("준비하는 중입니다…");
      setImportRatio(0);
      try {
        await ensureImportWorker();
      } catch {
        importState.running = false;
        setImportText("가져오기를 준비하지 못했습니다. 잠시 뒤 다시 시도해 주세요.");
        start.disabled = false;
        cancel.hidden = true;
        for (const input of [vod, donation]) input.disabled = false;
        syncStart();
        return;
      }
      importState.worker.contentWindow.postMessage(
        {
          source: "cheese-chat-archive",
          type: "start",
          channel: channelId,
          vod: doVod,
          donation: donation.checked,
          limit: isCustom() ? 5 : Number(limit.dataset.value),
          ...(isCustom() ? { videos } : {}),
        },
        location.origin,
      );
    });
    syncPicker();
    start.focus();
  }

  function ensureImportWorker() {
    if (importState.ready) return importState.ready;
    const frame = document.createElement("iframe");
    frame.className = "ca-worker";
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    frame.src = chrome.runtime.getURL("chatRecap.html?embed=worker");
    importState.worker = frame;
    importState.ready = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("worker-timeout")), 20000);
      importState.resolveReady = () => {
        clearTimeout(timer);
        resolve();
      };
    });
    document.body.append(frame);
    return importState.ready;
  }

  // 진행: 다시보기와 후원·구독을 함께 하면 앞 60%·뒤 40% 로 나눠 막대를 채운다.
  function importProgressRange(phase) {
    const plan = importState.plan || {};
    if (plan.vod && plan.donation) return phase === "vod" ? [0, 0.6] : [0.6, 1];
    return [0, 1];
  }

  function onWorkerMessage(data) {
    if (data.type === "ready") {
      importState.resolveReady?.();
      return;
    }
    if (!document.querySelector(".ca-modal")) return;
    if (data.type === "progress") {
      const [from, to] = importProgressRange(data.phase);
      if (Number.isFinite(data.ratio)) setImportRatio(from + (to - from) * data.ratio);
      if (data.text) setImportText(data.text);
      return;
    }
    if (data.type === "done") {
      importState.running = false;
      // 직접 고르기 목록: 방금 가져온 다시보기를 '가져옴'으로 바꾼다.
      if (importState.picker) void importedVideos().then((set) => importState.picker?.setImported(set));
      const start = document.querySelector("[data-ci-start]");
      const cancel = document.querySelector("[data-ci-cancel]");
      cancel.hidden = true;
      // 리캡의 완료 문구에서 '팔로잉이 아닌 채널은 건너뛰었습니다' 같은 다른 범위 안내는 빼고 보인다.
      // 두 결과가 모두 '완료했습니다.' 로 시작해 겹쳐 보인다 → 앞말을 떼고 무엇의 결과인지 붙인다.
      const tidy = (text) =>
        String(text || "")
          .replace(/\s*팔로잉이 아닌[^.]*\./, "")
          .replace(/^(완료했습니다|중단했습니다)\.\s*/, "")
          .replace(/\n/g, " ")
          .trim();
      const lines = [
        data.vod ? `다시보기: ${tidy(data.vod)}` : "",
        data.donation ? `후원·구독: ${tidy(data.donation)}` : "",
      ].filter(Boolean);
      const head = data.cancelled ? "중단했습니다." : "완료했습니다.";
      setImportText([head, ...lines].join("\n"));
      setImportRatio(data.cancelled ? null : 1);
      if (data.cancelled) {
        start.disabled = false;
        start.textContent = "다시 가져오기";
        for (const input of document.querySelectorAll("[data-ci-vod], [data-ci-donation], [data-ci-limit]")) input.disabled = false;
      } else {
        start.dataset.mode = "done";
        start.disabled = false;
        start.textContent = "완료";
      }
    }
  }

  // ── 기록 지우기(설정·채팅 리캡과 같은 공용 '기록 관리') ──────────────────────────────
  // ⚠ 공용 목록은 모든 계정의 기록을 모은다. 보관함은 지금 계정 것만 보이고 지운다.
  async function accountRecapGroups() {
    const manage = globalThis.CheeseRecordManage;
    return (await manage.chatRecap.collect()).filter((group) => group.accountId === state.accountId);
  }

  $("caManage").addEventListener("click", () => {
    const manage = globalThis.CheeseRecordManage;
    if (!manage || !state.accountId) return;
    manage.openManager({
      title: "채팅 기록 관리",
      description: "채널을 골라 이 계정에 저장된 채팅 기록을 지우거나 전체를 비웁니다. 지운 기록은 되돌릴 수 없으며, 다시보기에서 다시 가져올 수 있습니다.",
      noun: "채팅 기록",
      emptyText: "저장된 채팅 기록이 없습니다.",
      load: accountRecapGroups,
      remove: (groups) => manage.chatRecap.remove(groups),
      removeAll: async () => manage.chatRecap.remove(await accountRecapGroups()),
      enrich: async (group) => {
        const meta = state.meta.get(group.channelId) || (await fetchChannelMeta(group.channelId));
        return meta ? { name: meta.name, image: meta.imageUrl ? profileThumb(meta.imageUrl) : "" } : null;
      },
      onChanged: () => void load(),
    });
  });

  async function deleteChannelRecords(channelId, button) {
    const manage = globalThis.CheeseRecordManage;
    if (!manage || !HASH_RE.test(channelId)) return;
    const count = state.channels.get(channelId)?.count || 0;
    const ok = await manage.confirm({
      title: "채팅 기록 삭제",
      message: `${channelName(channelId)} 채널에 저장된 내 채팅 기록 ${count.toLocaleString("ko-KR")}개를 지웁니다.\n지운 기록은 되돌릴 수 없으며, 다시보기에서 다시 가져올 수 있습니다.`,
    });
    if (!ok) return;
    setBusy(button, true);
    try {
      const groups = (await accountRecapGroups()).filter((group) => group.channelId === channelId);
      await manage.chatRecap.remove(groups);
      showToast(`${channelName(channelId)} 채널의 채팅 기록을 지웠습니다.`);
      state.selected = "all";
      try {
        const url = new URL(location.href);
        url.searchParams.delete("channel");
        history.replaceState(null, "", url);
      } catch {}
      await load();
    } catch {
      showToast("채팅 기록을 지우지 못했습니다.", true);
    } finally {
      setBusy(button, false);
    }
  }
  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-channel-delete]");
    if (button) void deleteChannelRecords(button.dataset.channelDelete, button);
  });

  // ── 테마 ───────────────────────────────────────────────────────────────────
  function paintThemeButton() {
    const dark = document.documentElement.dataset.theme === "dark";
    $("caTheme").innerHTML = dark
      ? '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4"/></svg>'
      : '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';
    $("caTheme").title = dark ? "라이트 모드로 전환" : "다크 모드로 전환";
  }

  // ── 이벤트 ─────────────────────────────────────────────────────────────────
  $("caChannels").addEventListener("click", (event) => {
    const option = event.target.closest(".ca-channel");
    if (option) selectChannel(option.dataset.channel);
  });
  $("caChannelFilter").addEventListener("input", (event) => {
    state.channelFilter = event.target.value || "";
    renderChannels();
  });
  $("caKind").addEventListener("click", (event) => {
    const button = event.target.closest("[data-kind]");
    if (!button || state.kind === button.dataset.kind) return;
    state.kind = button.dataset.kind;
    for (const item of $("caKind").querySelectorAll("[data-kind]")) {
      item.setAttribute("aria-checked", String(item === button));
    }
    applyFilters();
  });
  bindDatePickers();
  let keywordTimer = 0;
  $("caKeyword").addEventListener("input", (event) => {
    clearTimeout(keywordTimer);
    keywordTimer = setTimeout(() => {
      state.keyword = event.target.value || "";
      applyFilters();
    }, 200);
  });
  $("caList").addEventListener("click", (event) => {
    const rowNode = event.target.closest(".ca-row");
    if (!rowNode) return;
    if (state.capture.on) {
      event.preventDefault();
      toggleCaptureRow(rowNode, event.shiftKey);
      return;
    }
    const action = event.target.closest("[data-action]");
    if (!action) return;
    const row = state.filtered.find((item) => item.key === rowNode.dataset.key);
    if (!row) return;
    if (action.dataset.action === "star") void toggleStar(row, action);
    else if (action.dataset.action === "vod") void openReplayAt(row, action);
  });
  $("caCapture").addEventListener("click", () => setCapture(!state.capture.on));
  $("caCaptureCancel").addEventListener("click", () => setCapture(false));
  $("caCaptureClear").addEventListener("click", () => {
    state.capture.selected.clear();
    state.capture.last = null;
    for (const row of $("caList").querySelectorAll(".ca-row.is-capture-selected")) row.classList.remove("is-capture-selected");
    paintCaptureBar();
  });
  $("caCaptureSave").addEventListener("click", () => void saveCapture());
  const exportMenu = $("caExportMenu");
  const closeExportMenu = () => {
    exportMenu.hidden = true;
    $("caExport").setAttribute("aria-expanded", "false");
  };
  $("caExport").addEventListener("click", () => {
    const open = exportMenu.hidden;
    exportMenu.hidden = !open;
    $("caExport").setAttribute("aria-expanded", String(open));
  });
  exportMenu.addEventListener("click", (event) => {
    const item = event.target.closest("[data-export]");
    if (!item) return;
    closeExportMenu();
    exportRows(item.dataset.export);
  });
  document.addEventListener("pointerdown", (event) => {
    if (!event.target.closest(".ca-menu-wrap")) closeExportMenu();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (document.querySelector(".ca-modal")) closeChannelImport();
    else if (!exportMenu.hidden) closeExportMenu();
    else if (state.capture.on) setCapture(false);
  });
  $("caRecap").addEventListener("click", () => {
    window.open(chrome.runtime.getURL("chatRecap.html"), "_blank", "noopener");
  });
  $("caRefresh").addEventListener("click", async () => {
    setBusy($("caRefresh"), true);
    try {
      await load();
    } finally {
      setBusy($("caRefresh"), false);
    }
  });
  $("caTheme").addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {}
    paintThemeButton();
  });
  // 넓은 화면은 목록 칸(caScroll) 안에서, 좁은 화면은 페이지 전체가 스크롤한다.
  const listScrolled = () => Math.max($("caScroll").scrollTop, window.scrollY);
  const paintTop = () => {
    $("caTop").hidden = listScrolled() < 400;
  };
  $("caTop").addEventListener("click", () => {
    $("caScroll").scrollTo({ top: 0, behavior: "smooth" });
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
  $("caScroll").addEventListener("scroll", paintTop, { passive: true });
  window.addEventListener("scroll", paintTop, { passive: true });
  new IntersectionObserver(
    (entries) => {
      if (entries.some((entry) => entry.isIntersecting)) appendMore();
    },
    { rootMargin: "600px 0px" },
  ).observe($("caSentinel"));
  // 다른 탭에서 즐겨찾기를 바꾸면 따라간다.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes[STARS_KEY] || !state.accountId) return;
    void loadStars(state.accountId).then(() => {
      const starOption = document.querySelector('.ca-channel[data-channel="star"] .ca-channel-count');
      if (starOption) starOption.textContent = state.stars.size.toLocaleString("ko-KR");
      for (const button of $("caList").querySelectorAll('[data-action="star"]')) {
        paintStar(button, state.stars.has(button.closest(".ca-row")?.dataset.key));
      }
    });
  });

  state.selected = readSelectedFromUrl() || "all";
  paintThemeButton();
  void load();

  // 시험용(함수 단위 확인).
  globalThis.__cheeseChatArchive = { rowKey, findReplay, replayCache, replayDetailCache, plainMessage, donationLabel, csvCell, state };
})();

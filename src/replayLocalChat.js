(() => {
  "use strict";

  const MAX_MESSAGE_LENGTH = 300;
  const MAX_MESSAGES = 200;
  const LOCAL_ROW_ATTR = "data-cheese-replay-local-chat";
  const ROW_SELECTOR = "[class*='_item_']";
  const COMPOSER_DISPOSE = Symbol("replayLocalChatDispose");
  // 입력 잠금(광고·채팅 불러오는 중). form[COMPOSER_SET_BLOCKED](true|false, 입력칸에 적을 까닭)
  const COMPOSER_SET_BLOCKED = Symbol("replayLocalChatSetBlocked");
  const BLOCKED_PLACEHOLDER = "채팅을 불러오는 동안에는 입력할 수 없습니다";
  const CHANNEL_ID_RE = /^[0-9a-f]{32}$/i;
  const SAFE_IMAGE_HOST_RE = /(?:^|\.)pstatic\.net$/i;
  const USER_STATUS_URL = "https://comm-api.game.naver.com/nng_main/v1/user/getUserStatus";
  const VIDEO_API_BASE = "https://api.chzzk.naver.com/service/v2/videos/";
  const SUBSCRIBE_API_BASE = "https://api.chzzk.naver.com/commercial/v1/subscribe/channels/";
  const CHANNEL_API_BASE = "https://api.chzzk.naver.com/service/v1/channels/";
  const MY_INFO_API_BASE = "https://api.chzzk.naver.com/service/v1.1/channels/";
  const EMOJI_LOAD_TIMEOUT_MS = 12000;
  const EMOJI_RETRY_MS = 30 * 1000; // 받지 못했을 때 입력하는 동안 저절로 다시 받아 보는 간격
  const EMOJI_FRESH_MS = 10 * 60 * 1000; // 구독이 끝나거나 등급이 바뀔 수 있어 이보다 오래된 목록은 다시 받는다
  const RECENT_PACK_ID = "cheese:recent";
  const FEVER_PACK_ID = "cheese:fever";
  // 채팅 글 안의 이모티콘 표기 {:emojiId:}.
  const EMOJI_TOKEN_RE = /\{:([^:{}]+):\}/g;
  let userStatusRequest = null;
  let userStatusAccount = "";
  let userStatusAt = 0;
  // 다시보기 번호 → { at, triedAt, account, accountId, ready, request, packs, urls, known }. urls 는 마지막으로 받은 목록에서 쓸 수 있는
  // emojiId → 그림 주소이고, 받은 지 10분이 지나거나 계정이 바뀌면(emojiPacksUsable) 그림으로 쓰지 않는다.
  // ⚠ 영상끼리 섞지 않는다. 한데 쌓아 두면 다른 영상의 목록에서 잠긴 이모티콘도 글자로 쓰면 그림이 된다.
  const emojiPacksByVideo = new Map();
  const RECENT_EMOJI_MAX = 50;
  const RECENT_REPLY_TIMEOUT_MS = 2000;
  // 이 계정이 다시보기 채팅에서 최근에 쓴 이모티콘(최근 것이 앞). unsaved 는 아직 저장됐다는 답을 받지 못한 것이다.
  let recentEmojis = { accountId: "", ids: [], unsaved: [] };
  let recentRequestId = 0;
  const videoChannelRequests = new Map();
  const subscriptionRequests = new Map();

  function safeImageUrl(value, addProfileSize = false) {
    try {
      const url = new URL(String(value || ""));
      if (url.protocol !== "https:" || !SAFE_IMAGE_HOST_RE.test(url.hostname) ||
          url.username || url.password || (url.port && url.port !== "443")) return "";
      if (addProfileSize && !url.searchParams.has("type"))
        url.searchParams.set("type", "f160_160_na");
      return url.href;
    } catch {
      return "";
    }
  }

  function normalizeIdentity(value = {}) {
    const nickname = String(value?.nickname || "").trim().slice(0, 80) || "나";
    const subscribing = value?.subscribing === true;
    return Object.freeze({
      nickname,
      // 이 정보의 계정. null 이면 아직 모름(받기 전·받지 못함), "" 이면 로그인하지 않음.
      accountId: typeof value?.accountId === "string" ? value.accountId : null,
      profileImageUrl: safeImageUrl(value?.profileImageUrl, true),
      loggedIn: value?.loggedIn === true,
      subscribing,
      subscriptionBadgeUrl: subscribing
        ? safeImageUrl(value?.subscriptionBadgeUrl || value?.lastBadgeImageUrl)
        : "",
    });
  }

  async function requestJson(url) {
    try {
      if (typeof fetch !== "function") return null;
      const response = await fetch(url, {
        credentials: "include",
        headers: { accept: "application/json" },
      });
      if (!response.ok) return null;
      const payload = await response.json();
      return payload?.content && typeof payload.content === "object" ? payload : null;
    } catch {
      return null;
    }
  }

  // 치지직이 로그인·로그아웃 때 바꿔 두는 계정 표시(읽기만 한다). 다른 탭에서 계정을 바꿔도 요청 없이 안다.
  function accountHint() {
    try {
      return String(globalThis.localStorage?.getItem("userStatus.idhash") || "");
    } catch {
      return "";
    }
  }

  // 계정이 바뀌면 앞 계정으로 받아 둔 것을 버리고 알린다. 다른 탭에서 바꾸면 storage 이벤트로 바로 알고,
  // 놓친 때를 위해 창으로 돌아올 때와 채팅을 보내기 직전에도 확인한다.
  const accountWatchers = new Set();
  let seenAccount = accountHint();
  function checkAccount() {
    const next = accountHint();
    if (next === seenAccount) return;
    seenAccount = next;
    userStatusRequest = null;
    subscriptionRequests.clear();
    for (const watcher of [...accountWatchers]) watcher(next);
  }
  function watchAccount(watcher) {
    if (!accountWatchers.size && typeof window !== "undefined") {
      window.addEventListener?.("storage", checkAccount);
      window.addEventListener?.("focus", checkAccount);
    }
    accountWatchers.add(watcher);
    return () => accountWatchers.delete(watcher);
  }

  function loadUserStatus() {
    if (userStatusAccount !== accountHint() || Date.now() - userStatusAt >= EMOJI_FRESH_MS) userStatusRequest = null;
    if (!userStatusRequest) {
      userStatusAccount = accountHint();
      userStatusAt = Date.now();
      userStatusRequest = requestJson(USER_STATUS_URL).then((payload) => {
        if (!payload) userStatusRequest = null;
        return payload?.content || null;
      });
    }
    return userStatusRequest;
  }

  function resolveVideoChannelId(videoNo) {
    const video = String(videoNo || "");
    if (!/^\d+$/.test(video)) return Promise.resolve("");
    if (!videoChannelRequests.has(video)) {
      const request = requestJson(`${VIDEO_API_BASE}${encodeURIComponent(video)}`)
        .then((payload) => {
          const channelId = String(payload?.content?.channel?.channelId || "").toLowerCase();
          if (!CHANNEL_ID_RE.test(channelId)) {
            videoChannelRequests.delete(video);
            return "";
          }
          return channelId;
        });
      videoChannelRequests.set(video, request);
    }
    return videoChannelRequests.get(video);
  }

  // 구독 정보는 계정마다 다르다. 채널만으로 기억하면 계정을 바꿔도 앞 계정의 구독 배지가 붙는다.
  function loadSubscription(channelId, accountId) {
    const channel = String(channelId || "").toLowerCase();
    if (!CHANNEL_ID_RE.test(channel)) return Promise.resolve(null);
    const id = `${accountId}:${channel}`;
    if (!subscriptionRequests.has(id)) {
      const request = requestJson(`${SUBSCRIBE_API_BASE}${encodeURIComponent(channel)}`)
        .then((payload) => {
          if (!payload) subscriptionRequests.delete(id);
          return payload?.content || null;
        });
      subscriptionRequests.set(id, request);
    }
    return subscriptionRequests.get(id);
  }

  async function loadIdentity(videoNo, knownChannelId = "") {
    const known = String(knownChannelId || "").toLowerCase();
    // 이미 아는 채널이면 이모티콘 목록을 받을 때도 다시 묻지 않는다.
    if (CHANNEL_ID_RE.test(known) && /^\d+$/.test(String(videoNo || "")))
      videoChannelRequests.set(String(videoNo), Promise.resolve(known));
    const [profile, resolvedChannelId] = await Promise.all([
      loadUserStatus(),
      CHANNEL_ID_RE.test(known) ? Promise.resolve(known) : resolveVideoChannelId(videoNo),
    ]);
    if (!profile) return normalizeIdentity();
    let subscription = null;
    const accountId = profile.loggedIn === true ? String(profile.userIdHash || "").toLowerCase() : "";
    if (profile.loggedIn === true && resolvedChannelId)
      subscription = await loadSubscription(resolvedChannelId, accountId);
    return normalizeIdentity({
      accountId,
      nickname: profile.nickname,
      profileImageUrl: profile.profileImageUrl,
      loggedIn: profile.loggedIn,
      subscribing: subscription?.subscribing === true,
      lastBadgeImageUrl: subscription?.info?.lastBadgeImageUrl,
    });
  }

  // ── 이모티콘 ────────────────────────────────────────────────────────────
  // 이모티콘 팩 API 의 content 에서 지금 쓸 수 있는 것만 팩별로 뽑는다. 판정은 치지직 이모티콘 창과 같다
  // (번들 실측): 구독 팩은 잠긴 팩(emojiPackLocked)과 잠긴 2티어(emojiTier2Locked)를 빼고, 구독자 공통
  // 팩(SUBSCRIBER_DEFAULT)은 등급 없이 emojis 를 쓴다. 구독 팩은 열렸다고 분명히 온 것만 넣고(값이 없으면 잠김),
  // 등급별 목록 없이 emojis 만 온 채널 팩은 어느 것이 2티어인지 알 수 없어 2티어까지 열렸을 때만 넣는다. 치트키 팩은 쓸 수 있다고 확인했을 때만 넣는다.
  // 차례는 피버타임 보상 → 지금 채널 팩(팩 ID = 채널 ID, 쓸 수 있을 때만) → 기본·치트키 → 다른 구독 팩이다.
  function normalizeEmojiPacks(content, { cheatKey = false, channelId = "" } = {}) {
    const packs = [];
    const seen = new Set();
    const list = (value) => (Array.isArray(value) ? value : []);
    const pick = (emojis) => list(emojis).flatMap((emoji) => {
      const id = String(emoji?.emojiId || "").trim();
      const url = safeImageUrl(emoji?.imageUrl);
      return url && id.length <= 120 && /^[^:{}]+$/.test(id) ? [{ id, url }] : [];
    });
    const add = (pack, group, sections) => {
      const id = String(pack?.emojiPackId || "");
      const filled = sections.filter((section) => section.emojis.length);
      if (!id || seen.has(id) || !filled.length) return;
      seen.add(id);
      packs.push({
        id,
        name: String(pack.emojiPackName || "").trim() || "이모티콘",
        imageUrl: safeImageUrl(pack.emojiPackImageUrl) || filled[0].emojis[0].url,
        group: channelId && id === channelId ? "channel" : group,
        sections: filled,
      });
    };
    const plain = (pack, group) => {
      if (!pack || pack.emojiPackLocked) return;
      add(pack, group, [{ title: String(pack.emojiPackName || "이모티콘"), emojis: pick(pack.emojis) }]);
    };
    list(content?.emojiPacks).forEach((pack) => plain(pack, "base"));
    if (cheatKey) list(content?.cheatKeyEmojiPacks).forEach((pack) => plain(pack, "base"));
    for (const pack of list(content?.subscriptionEmojiPacks)) {
      if (pack?.emojiPackLocked !== false) continue;
      const common = pack.emojiType === "SUBSCRIBER_DEFAULT";
      if (common || (!list(pack.tier1Emojis).length && !list(pack.tier2Emojis).length)) {
        if (common || pack.emojiTier2Locked === false) plain(pack, "subscription");
        continue;
      }
      const name = String(pack.emojiPackName || "이모티콘");
      add(pack, "subscription", [
        { title: `${name} · ${String(pack.tier2BrandName || "2티어")} 전용`, emojis: pack.emojiTier2Locked === false ? pick(pack.tier2Emojis) : [] },
        { title: name, emojis: pick(pack.tier1Emojis) },
      ]);
    }
    // 피버타임 보상은 여러 팩으로 와도 한 묶음으로 보인다.
    const fever = new Map(list(content?.fevertimeEmojiPacks)
      .filter((pack) => pack && !pack.emojiPackLocked)
      .flatMap((pack) => pick(pack.emojis)).map((emoji) => [emoji.id, emoji]));
    if (fever.size) packs.push(feverPack([...fever.values()]));
    const order = ["fever", "channel", "base", "subscription"];
    return packs.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
  }

  function feverPack(emojis) {
    return {
      id: FEVER_PACK_ID, name: "피버타임 보상 이모티콘", group: "fever",
      sections: [{ title: "피버타임 보상 이모티콘", emojis, empty: "아직 받은 피버타임 이모티콘이 없습니다." }],
    };
  }

  // 치지직처럼 보고 있는 다시보기의 채널로 받는다(지금 채널 팩이 함께 온다). 채널을 모르면 내 userIdHash 로 받는다.
  // 돌려주는 값: { state: "ready", packs } | { state: "login" } | { state: "error" }
  async function fetchEmojiPacks(videoNo) {
    const [status, videoChannelId] = await Promise.all([loadUserStatus(), resolveVideoChannelId(videoNo)]);
    if (!status) return { state: "error" };
    const accountId = String(status.userIdHash || "").toLowerCase();
    if (status.loggedIn !== true || !CHANNEL_ID_RE.test(accountId)) return { state: "login" };
    const channelId = videoChannelId || accountId;
    const content = (await requestJson(`${CHANNEL_API_BASE}${channelId}/emoji-packs`))?.content;
    if (!Array.isArray(content?.emojiPacks)) return { state: "error" };
    let cheatKey = false;
    if (content.cheatKeyEmojiPacks?.length) {
      const info = await requestJson(`${MY_INFO_API_BASE}${channelId}/my-info`);
      cheatKey = info?.content?.cheatKey === true;
    }
    return { state: "ready", accountId, packs: normalizeEmojiPacks(content, { cheatKey, channelId }) };
  }

  const emojiPacksOf = (videoNo) => emojiPacksByVideo.get(String(videoNo || ""));
  const isFresh = (entry) => Boolean(entry) &&
    Date.now() - entry.at < EMOJI_FRESH_MS && entry.account === accountHint();
  // 지금 이 목록으로 그림을 보여도 되는지. 다시 받는 중이거나 오래됐거나 계정이 바뀌었으면 안 된다.
  const emojiPacksUsable = (videoNo) => {
    const entry = emojiPacksOf(videoNo);
    return isFresh(entry) && entry.ready;
  };

  // 받은 목록은 같은 계정에서 10분 동안 다시 쓴다. 받지 못한 뒤에는 로그인부터 다시 본다.
  function loadEmojiPacks(videoNo) {
    const key = String(videoNo || "");
    const saved = emojiPacksByVideo.get(key);
    if (isFresh(saved)) return saved.request;
    let timer = 0;
    const timeout = new Promise((resolve) => {
      timer = setTimeout(() => resolve({ state: "error" }), EMOJI_LOAD_TIMEOUT_MS);
    });
    // 앞에서 받은 키(known)는 쓰던 글의 길이를 세는 데만 남긴다. 그림으로 쓰는 것은 새로 받은 목록(urls)뿐이다.
    const entry = {
      at: Date.now(), triedAt: Date.now(), account: accountHint(), accountId: "",
      ready: false, packs: null, urls: new Map(), known: new Map(saved?.known),
    };
    entry.request = Promise.race([
      fetchEmojiPacks(key).catch(() => ({ state: "error" })), timeout,
    ]).then((result) => {
      clearTimeout(timer);
      if (result.state === "ready") {
        entry.ready = true;
        entry.accountId = result.accountId;
        entry.packs = result.packs;
        entry.urls = new Map(result.packs.flatMap((pack) =>
          pack.sections.flatMap((section) => section.emojis.map(({ id, url }) => [id, url]))));
        for (const [id, url] of entry.urls) entry.known.set(id, url);
      } else {
        entry.at = -Infinity;
        userStatusRequest = null;
      }
      return result;
    });
    emojiPacksByVideo.set(key, entry);
    return entry.request;
  }

  // usable: 지금 그림으로 쓸 수 있는 이모티콘의 주소. known: 이 영상에서 한 번이라도 받은 이모티콘(글자 수 세기·통째로 지우기).
  // ⚠ 길이를 usable 로 세면, 목록이 오래되거나 잠긴 순간 이모티콘 하나가 6자로 늘어 쓰던 글의 끝이 잘린다.
  const emojiUrlFinders = (getVideoNo) => ({
    usable: (id) => {
      const videoNo = getVideoNo?.();
      return emojiPacksUsable(videoNo) ? emojiPacksOf(videoNo).urls.get(id) || "" : "";
    },
    known: (id) => emojiPacksOf(getVideoNo?.())?.known.get(id) || "",
  });

  // 이 계정이 최근에 쓴 이모티콘(vodChatRecentEmoji.js)을 읽는다. added 가 있으면 맨 앞에 더한다.
  // ⚠ 저장소는 늦거나 실패할 수 있다(확장을 다시 불러온 뒤 새로 고치지 않은 페이지에서는 늘 실패한다). 답을 기다리지
  //   않고 먼저 더해 두고, 실패하면 알던 목록을 지우지 않으며, 저장하지 못한 것은 다음 요청에 함께 보낸다.
  async function syncRecentEmojis(accountId, added = []) {
    if (!accountId) return;
    if (recentEmojis.accountId !== accountId) recentEmojis = { accountId, ids: [], unsaved: [] };
    const recent = recentEmojis;
    const merge = (first, rest) => [...new Set([...first, ...rest])].slice(0, RECENT_EMOJI_MAX);
    recent.unsaved = merge(added, recent.unsaved);
    recent.ids = merge(recent.unsaved, recent.ids);
    const sent = recent.unsaved;
    const apply = (ids) => {
      if (!Array.isArray(ids)) return;
      recent.unsaved = recent.unsaved.filter((id) => !sent.includes(id));
      recent.ids = merge(recent.unsaved, ids.filter((id) => typeof id === "string"));
    };
    const store = globalThis.CheeseVodChatRecentEmoji;
    if (store) {
      apply(await store.add(accountId, sent));
      return;
    }
    // 이 스크립트가 MAIN world 이면 확장 저장소가 없어 postMessage 로 묻는다. 기다리는 시간이 지난 뒤에 온 답도 반영한다.
    await new Promise((resolve) => {
      const requestId = ++recentRequestId;
      const timer = setTimeout(resolve, RECENT_REPLY_TIMEOUT_MS);
      window.addEventListener("message", function onMessage(event) {
        if (event.source !== window || event.data?.source !== "cheese-vod-recent-emoji" ||
            event.data.requestId !== requestId) return;
        window.removeEventListener("message", onMessage);
        clearTimeout(timer);
        apply(event.data.ids);
        resolve();
      });
      window.postMessage({ source: "cheese-vod-recent-emoji-request", requestId, accountId, add: sent }, "*");
    });
  }

  // 글을 글자 조각과 이모티콘 조각으로 나눈다. urlOf 가 모르는 키는 글자 그대로 둔다.
  function splitMessage(text, urlOf = () => "") {
    const raw = String(text ?? "");
    const parts = [];
    let last = 0;
    for (const match of raw.matchAll(EMOJI_TOKEN_RE)) {
      const url = urlOf(match[1]);
      if (!url) continue;
      if (match.index > last) parts.push({ text: raw.slice(last, match.index) });
      parts.push({ text: match[0], id: match[1], url });
      last = match.index + match[0].length;
    }
    if (last < raw.length) parts.push({ text: raw.slice(last) });
    return parts;
  }

  // 길이는 치지직처럼 이모티콘 하나를 한 글자로 센다(치지직 번들 실측).
  function messageLength(text, urlOf) {
    return splitMessage(text, urlOf).reduce((sum, part) => sum + (part.id ? 1 : part.text.length), 0);
  }

  // 글 앞에서부터 limit 글자까지만 남긴다. 이모티콘 표기와 서로게이트 쌍은 쪼개지 않는다.
  function truncateMessage(text, limit, urlOf) {
    let room = Math.max(0, limit);
    let output = "";
    for (const part of splitMessage(text, urlOf)) {
      if (!part.id && part.text.length <= room) {
        output += part.text;
        room -= part.text.length;
        continue;
      }
      if (part.id) {
        if (room < 1) return output;
        output += part.text;
        room -= 1;
        continue;
      }
      for (const char of part.text) {
        if (char.length > room) return output;
        output += char;
        room -= char.length;
      }
    }
    return output;
  }

  // ⚠ innerHTML 을 쓰지 않는다(입력한 글이 그대로 들어온다).
  function appendMessageParts(target, text, urlOf) {
    let count = 0;
    for (const part of splitMessage(text, urlOf)) {
      if (!part.id) {
        target.append(document.createTextNode(part.text));
        continue;
      }
      const image = document.createElement("img");
      image.className = "cheese-replay-local-chat-emoji";
      image.src = part.url;
      image.alt = part.text;
      image.decoding = "async";
      image.draggable = false;
      target.append(image);
      count += 1;
    }
    return count;
  }

  // 입력창의 [start, end) 를 text 로 바꾼다. 되돌리기(Ctrl+Z)가 끊기지 않게 브라우저의 편집 명령을 쓴다.
  function replaceInputRange(input, start, end, text) {
    input.focus({ preventScroll: true });
    input.setSelectionRange(start, end);
    let done = false;
    try {
      done = document.execCommand(text ? "insertText" : "delete", false, text);
    } catch {}
    if (done) return;
    input.setRangeText(text, start, end, "end");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function svgIcon(viewBox, size, paths) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", viewBox);
    svg.setAttribute("width", size);
    svg.setAttribute("height", size);
    svg.setAttribute("aria-hidden", "true");
    for (const attributes of paths) {
      const path = document.createElementNS(ns, "path");
      for (const [name, value] of Object.entries(attributes)) path.setAttribute(name, value);
      svg.append(path);
    }
    return svg;
  }

  function emojiElement(tag, name, text) {
    const element = document.createElement(tag);
    element.className = `cheese-replay-local-chat-emoji-${name}`;
    if (tag === "button") element.type = "button";
    if (text) element.textContent = text;
    return element;
  }

  // 입력창 오른쪽의 이모티콘 버튼, 입력 중인 이모티콘 미리보기 줄, 고르는 패널.
  // ⚠ 치지직 이모티콘 창(role=alertdialog · _emoticon_ · #emoji_area)의 표지를 쓰지 않는다. 그 표지로 창을
  //   찾는 이모티콘 창 정리(emoticonTidy.js)가 이 패널을 치지직 창으로 보고 고치지 않게 하려는 것이다.
  const PREVIEW_ROW_HEIGHT = 34;
  const PANEL_MAX_HEIGHT = 298 + PREVIEW_ROW_HEIGHT; // 치지직 이모티콘 창 높이(실측) + 아래 미리보기 줄
  // 치지직 이모티콘 창의 최근·피버타임 탭 아이콘.
  const TAB_ICONS = {
    recent: () => svgIcon("0 0 32 32", 28, [
      { d: "M16 8a8 8 0 1 0 0 16a8 8 0 0 0 0-16Z", fill: "none", stroke: "currentColor", "stroke-width": "2" },
      { d: "M16 13v3.4h2.3", fill: "none", stroke: "currentColor", "stroke-width": "1.6", "stroke-linecap": "round", "stroke-linejoin": "round" },
    ]),
    fever: () => svgIcon("0 0 24 24", 24, [
      { fill: "none", stroke: "currentColor", "stroke-width": "1.611", d: "M9.676 8.202h4.727c.833 0 1.508.675 1.508 1.507v4.728c0 .832-.675 1.507-1.508 1.507H9.676a1.507 1.507 0 0 1-1.508-1.507V9.709c0-.832.675-1.507 1.508-1.507Z" },
      { fill: "currentColor", d: "M12.046 12.581c.646 0 1.17-.505 1.17-1.128s-.524-1.128-1.17-1.128-1.169.505-1.169 1.128.523 1.128 1.169 1.128" },
      { fill: "currentColor", d: "M12.074 11.463h-.062a.71.71 0 0 0-.707.708v.954c0 .39.316.707.707.707h.062c.39 0 .707-.317.707-.707v-.954a.71.71 0 0 0-.707-.708" },
      { fill: "none", stroke: "currentColor", "stroke-width": "1.611", "stroke-linecap": "round", d: "M2.05 12.63h6.118M15.91 12.63h6.118" },
      { fill: "none", stroke: "currentColor", "stroke-width": "1.611", d: "M2.054 11.516V8.074A4.615 4.615 0 0 1 6.67 3.459h10.767a4.615 4.615 0 0 1 4.615 4.615v3.442M2.054 11.352v5.886A3.46 3.46 0 0 0 5.515 20.7H18.59a3.46 3.46 0 0 0 3.461-3.46v-5.887" },
    ]),
  };
  // getVideoNo: 지금 보는 다시보기 번호(그 채널의 이모티콘을 받는다). onToggle: 패널이 열리고 닫힌 뒤.
  function createEmojiPicker({ form, container, input, isBlocked, isComposing, getVideoNo, finders, onToggle }) {
    const button = emojiElement("button", "button");
    button.setAttribute("aria-label", "이모티콘");
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("aria-expanded", "false");
    // 치지직 채팅 입력창의 이모티콘 아이콘.
    button.append(svgIcon("0 0 19 19", 19, [
      { fill: "currentColor", d: "M12.2598 10.2808C12.5026 10.5529 12.4788 10.9703 12.2068 11.2131C10.7551 12.5085 9.282 12.5272 8.18617 12.1905C7.65422 12.0271 7.2197 11.7842 6.91996 11.5849C6.76905 11.4846 6.64936 11.3934 6.56536 11.3254C6.52329 11.2913 6.48994 11.2629 6.46589 11.2418L6.42184 11.2022C6.15579 10.9528 6.14228 10.5349 6.39166 10.2689C6.64043 10.0035 7.05682 9.9894 7.32296 10.2369L7.39631 10.299C7.45263 10.3446 7.53898 10.4107 7.65099 10.4852C7.8771 10.6355 8.19594 10.812 8.57404 10.9282C9.29832 11.1508 10.2721 11.1696 11.3276 10.2278C11.5996 9.98501 12.017 10.0088 12.2598 10.2808Z" },
      { fill: "currentColor", d: "M6.87339 7.50543C6.87339 7.15726 7.15563 6.87501 7.50381 6.87501H7.64119C7.98936 6.87501 8.27161 7.15726 8.27161 7.50543V8.34192C8.27161 8.69009 7.98936 8.97233 7.64119 8.97233H7.50381C7.15563 8.97233 6.87339 8.69009 6.87339 8.34192V7.50543Z" },
      { fill: "currentColor", d: "M10.3688 7.50543C10.3688 7.15726 10.6511 6.87501 10.9993 6.87501H11.1366C11.4848 6.87501 11.7671 7.15726 11.7671 7.50543V8.34192C11.7671 8.69009 11.4848 8.97233 11.1366 8.97233H10.9993C10.6511 8.97233 10.3688 8.69009 10.3688 8.34192V7.50543Z" },
      { fill: "currentColor", "fill-rule": "evenodd", "clip-rule": "evenodd", d: "M9.32063 17.0897C13.6107 17.0897 17.0885 13.6119 17.0885 9.32181C17.0885 5.03174 13.6107 1.55396 9.32063 1.55396C5.03054 1.55396 1.55273 5.03174 1.55273 9.32181C1.55273 13.6119 5.03054 17.0897 9.32063 17.0897ZM9.32063 15.7691C12.8814 15.7691 15.768 12.8826 15.768 9.32181C15.768 5.76107 12.8814 2.87449 9.32063 2.87449C5.75983 2.87449 2.87326 5.76107 2.87326 9.32181C2.87326 12.8826 5.75983 15.7691 9.32063 15.7691Z" },
    ]));
    container.append(button);

    const preview = emojiElement("div", "preview");
    preview.hidden = true;
    const previewText = emojiElement("span", "preview-text");
    preview.append(emojiElement("span", "preview-label", "미리보기"), previewText);
    container.before(preview);

    let panel = null;
    let tabs = null;
    let tabList = null;
    let body = null;
    let note = null;
    let noteTimer = 0;
    let packs = []; // 그려 둔 탭(최근·피버타임 포함)
    let source = null; // 지금 그린 목록의 출처. 그대로면 다시 그리지 않는다.
    let chosenId = ""; // 이번에 연 뒤 직접 고른 탭
    let opened = false;
    let request = 0;
    let sizeObserver = null;

    // 닫혀 있으면 입력칸 위에, 열려 있으면 패널 맨 아래의 한 줄에 보인다.
    // ⚠ 열린 동안 입력칸 위에 두면 입력창이 높아져 패널이 밀려 올라가고, 이어서 누르던 이모티콘이 자리를 옮긴다.
    function updatePreview() {
      const value = input.value;
      const hasEmoji = splitMessage(value, finders.usable).some((part) => part.id);
      const show = opened ? !tabs.hidden : hasEmoji;
      if (show) {
        previewText.replaceChildren();
        appendMessageParts(previewText, value, finders.usable);
        previewText.classList.toggle("is-empty", opened && !value);
        if (opened) {
          // 커서 쪽이 보이게 민다(글 끝이면 맨 끝).
          const caret = Number.isInteger(input.selectionEnd) ? input.selectionEnd : value.length;
          const ratio = messageLength(value.slice(0, caret), finders.usable) / Math.max(1, messageLength(value, finders.usable));
          previewText.scrollLeft = ratio * previewText.scrollWidth - previewText.clientWidth * (ratio < 1 ? 0.5 : 0);
        }
      }
      if (preview.hidden === show) preview.hidden = !show;
    }

    function showNote(text) {
      clearTimeout(noteTimer);
      note.textContent = text;
      note.hidden = false;
      noteTimer = setTimeout(() => { note.hidden = true; }, 2500);
    }

    function insertEmoji(id) {
      if (isBlocked()) return;
      // 창을 오래 열어 뒀거나 계정이 바뀌었으면 목록을 다시 받고, 여전히 쓸 수 있을 때만 넣는다.
      if (!emojiPacksUsable(getVideoNo?.())) {
        void load().then(() => { if (opened && finders.usable(id)) insertEmoji(id); });
        return;
      }
      // 화면에 남은 칸이라도 지금 목록에 없는 이모티콘이면 넣지 않고 창을 지금 목록으로 맞춘다.
      if (!finders.usable(id)) {
        void load();
        return;
      }
      // 한글을 조합하던 중이면 글자를 먼저 확정한다(조합 중에 끼우면 글자가 겹치거나 사라진다).
      if (isComposing()) input.blur();
      const start = input.selectionStart;
      const end = input.selectionEnd;
      const token = `{:${id}:}`;
      const value = input.value;
      if (messageLength(value.slice(0, start) + token + value.slice(end), finders.known) > MAX_MESSAGE_LENGTH) {
        showNote(`${MAX_MESSAGE_LENGTH}자까지 입력할 수 있습니다`);
        return;
      }
      replaceInputRange(input, start, end, token);
      // 치지직처럼 누르는 순간 최근 목록에 넣는다. 열린 창은 다시 그리지 않아 이어서 누르던 칸이 자리를 옮기지 않는다.
      const { accountId } = emojiPacksOf(getVideoNo?.());
      if (recentEmojis.accountId !== accountId || recentEmojis.ids[0] !== id) void syncRecentEmojis(accountId, [id]);
      // 스크립트로 넣은 글은 브라우저가 커서까지 스크롤해 주지 않는다. 글 안의 비율로 줄을 어림한다.
      const lines = Math.round(input.scrollHeight / 20);
      const line = Math.ceil((input.selectionEnd / Math.max(1, input.value.length)) * lines);
      input.scrollTop = line * 20 - input.clientHeight;
    }

    function showStatus(text, onRetry) {
      source = null;
      tabs.hidden = true;
      updatePreview();
      const status = emojiElement("div", "status");
      status.setAttribute("role", "status");
      status.append(emojiElement("p", "status-text", text));
      if (onRetry) {
        const retry = emojiElement("button", "retry", "다시 시도");
        retry.addEventListener("click", onRetry);
        status.append(retry);
      }
      body.replaceChildren(status);
    }

    function selectPack(id) {
      const pack = packs.find((item) => item.id === id) || packs[0];
      const packId = pack.id;
      for (const tab of tabList.children) {
        const current = tab.dataset.packId === packId;
        tab.setAttribute("aria-pressed", String(current));
        if (!current) continue;
        // 화면 밖에 걸친 팩은 보이는 곳까지 민다(scrollIntoView 는 페이지까지 움직인다).
        const left = tab.offsetLeft - tabList.offsetLeft;
        if (left < tabList.scrollLeft) tabList.scrollLeft = left;
        else if (left + tab.offsetWidth > tabList.scrollLeft + tabList.clientWidth)
          tabList.scrollLeft = left + tab.offsetWidth - tabList.clientWidth;
      }
      body.replaceChildren(...pack.sections.map((section) => {
        const group = emojiElement("section", "group");
        group.append(emojiElement("strong", "title", section.title));
        if (!section.emojis.length) {
          group.append(emojiElement("p", "empty", section.empty));
          return group;
        }
        const grid = emojiElement("div", "grid");
        for (const { id: emojiId, url } of section.emojis) {
          const cell = emojiElement("button", "cell");
          cell.dataset.emojiId = emojiId;
          cell.setAttribute("aria-label", emojiId);
          const image = document.createElement("img");
          image.src = url;
          image.alt = "";
          image.width = 32;
          image.height = 32;
          image.loading = "lazy";
          image.decoding = "async";
          image.draggable = false;
          cell.append(image);
          grid.append(cell);
        }
        group.append(grid);
        return group;
      }));
      body.scrollTop = 0;
    }

    function syncTabArrows() {
      const max = tabList.scrollWidth - tabList.clientWidth;
      const [prev, next] = tabs.querySelectorAll(".cheese-replay-local-chat-emoji-arrow");
      prev.hidden = next.hidden = max <= 1;
      prev.disabled = tabList.scrollLeft <= 1;
      next.disabled = tabList.scrollLeft >= max - 1;
    }

    // 맨 앞은 늘 최근 → 피버타임 탭이다. 둘은 비어 있어도 보여 다른 탭의 자리가 바뀌지 않는다.
    // 창을 열면 늘 최근 탭부터 보인다(비었으면 안내).
    function renderPacks(nextPacks, accountId) {
      const recentIds = recentEmojis.accountId === accountId ? recentEmojis.ids : [];
      const recentKey = recentIds.join("\n");
      if (source?.packs === nextPacks && source.recentKey === recentKey) return;
      if (!nextPacks.length) {
        showStatus("쓸 수 있는 이모티콘이 없습니다.");
        return;
      }
      source = { packs: nextPacks, recentKey, accountId };
      const usable = new Map(nextPacks.flatMap((pack) =>
        pack.sections.flatMap((section) => section.emojis.map((emoji) => [emoji.id, emoji]))));
      const recent = recentIds.flatMap((id) => usable.get(id) || []);
      packs = [{
        id: RECENT_PACK_ID, name: "최근 사용한 이모티콘", group: "recent",
        sections: [{ title: "최근 사용한 이모티콘", emojis: recent, empty: "다시보기 채팅에서 최근 사용한 이모티콘이 없습니다." }],
      }, ...nextPacks];
      if (!packs.some((pack) => pack.group === "fever"))
        packs.splice(1, 0, feverPack([]));
      tabList.replaceChildren(...packs.map((pack) => {
        const tab = emojiElement("button", "tab");
        tab.classList.toggle("is-rounded", pack.group === "channel" || pack.group === "subscription");
        tab.dataset.packId = pack.id;
        tab.setAttribute("aria-label", pack.name);
        if (TAB_ICONS[pack.group]) {
          tab.append(TAB_ICONS[pack.group]());
          return tab;
        }
        const image = document.createElement("img");
        image.src = pack.imageUrl;
        image.alt = "";
        image.width = 28;
        image.height = 28;
        image.draggable = false;
        tab.append(image);
        return tab;
      }));
      tabs.hidden = false;
      showFirst();
      updatePreview();
      syncTabArrows();
    }

    // 직접 고른 탭이 없으면 첫 탭·맨 위로 되돌린다.
    function showFirst() {
      if (!chosenId) tabList.scrollLeft = 0;
      selectPack(chosenId || RECENT_PACK_ID);
    }

    function load() {
      const current = ++request;
      const videoNo = String(getVideoNo?.() || "");
      // ⚠ 창 밖(입력·전송)에서 목록을 새로 받았을 수 있다. 권한이 유효한지만 보면 창이 기억한 앞 계정의 목록이
      //   최근 목록을 읽는 동안 잠깐 보인다. 지금 쓰는 바로 그 목록일 때만 먼저 그린다.
      if (source && emojiPacksUsable(videoNo) && source.packs === emojiPacksOf(videoNo).packs) {
        renderPacks(source.packs, source.accountId);
        showFirst();
      } else showStatus("이모티콘을 불러오는 중입니다…");
      return loadEmojiPacks(videoNo).then(async (result) => {
        if (result.state === "ready") await syncRecentEmojis(result.accountId);
        if (current !== request || !opened) return;
        // 기다리는 동안 영상이나 계정이 바뀌었으면(알림 없이 바뀐 때도) 받은 목록을 그리지 않고 다시 받는다.
        if (videoNo !== String(getVideoNo?.() || "") || (result.state === "ready" &&
            !(emojiPacksUsable(videoNo) && emojiPacksOf(videoNo).packs === result.packs))) return load();
        if (result.state === "ready") {
          renderPacks(result.packs, result.accountId);
        } else if (result.state === "login") {
          showStatus("치지직에 로그인하면 이모티콘을 쓸 수 있습니다.", load);
        } else {
          showStatus("이모티콘을 불러오지 못했습니다. 글자는 그대로 입력할 수 있습니다.", load);
        }
      });
    }

    function buildPanel() {
      panel = emojiElement("div", "panel");
      panel.setAttribute("role", "dialog");
      panel.setAttribute("aria-label", "이모티콘");
      panel.hidden = true;
      const head = emojiElement("div", "head");
      const closeButton = emojiElement("button", "close");
      closeButton.setAttribute("aria-label", "이모티콘 닫기");
      closeButton.append(svgIcon("0 0 20 20", 20, [
        { d: "M5 5l10 10M15 5L5 15", fill: "none", stroke: "currentColor", "stroke-width": "1.6", "stroke-linecap": "round" },
      ]));
      closeButton.addEventListener("click", close);
      head.append(emojiElement("strong", "head-title", "이모티콘"), closeButton);

      tabs = emojiElement("div", "tabs");
      tabs.hidden = true;
      tabList = emojiElement("div", "tab-list");
      const arrow = (label, direction) => {
        const element = emojiElement("button", "arrow");
        element.setAttribute("aria-label", label);
        element.append(svgIcon("0 0 12 12", 12, [
          { d: direction < 0 ? "M7.5 2.5L4 6l3.5 3.5" : "M4.5 2.5L8 6l-3.5 3.5", fill: "none", stroke: "currentColor", "stroke-width": "1.6", "stroke-linecap": "round", "stroke-linejoin": "round" },
        ]));
        element.addEventListener("click", () => {
          tabList.scrollLeft += direction * Math.max(40, tabList.clientWidth - 40);
        });
        return element;
      };
      tabs.append(arrow("이전 이모티콘 묶음", -1), tabList, arrow("다음 이모티콘 묶음", 1));
      tabList.addEventListener("scroll", syncTabArrows, { passive: true });
      tabList.addEventListener("wheel", (event) => {
        if (event.ctrlKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX) ||
            tabList.scrollWidth <= tabList.clientWidth) return;
        event.preventDefault();
        tabList.scrollLeft += event.deltaY;
      }, { passive: false });
      tabList.addEventListener("click", (event) => {
        const tab = event.target.closest("[data-pack-id]");
        if (!tab) return;
        chosenId = tab.dataset.packId;
        selectPack(chosenId);
      });

      body = emojiElement("div", "body");
      body.addEventListener("click", (event) => {
        const cell = event.target.closest("[data-emoji-id]");
        if (!cell) return;
        insertEmoji(cell.dataset.emojiId);
        // 키보드로 고르면 이어서 고를 수 있게 그 칸에 머문다.
        if (event.detail === 0) cell.focus({ preventScroll: true });
      });
      note = emojiElement("div", "note");
      note.setAttribute("role", "status");
      note.hidden = true;
      panel.append(head, tabs, body, note);
      panel.addEventListener("mousedown", keepFocus);
      panel.addEventListener("keydown", keepKeys);
      container.after(panel);
    }

    // 눌러도 입력창의 포커스·커서 자리가 그대로 남는다.
    function keepFocus(event) {
      event.preventDefault();
    }

    // 패널 안의 Enter·스페이스·방향키가 플레이어 단축키(재생·이동)로 가지 않게 한다.
    function keepKeys(event) {
      if (["Enter", " ", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key))
        event.stopPropagation();
    }

    // 채팅창이 낮으면 위가 잘리지 않게 줄인다.
    function fitHeight() {
      const host = form.parentElement;
      if (!host) return;
      const room = form.getBoundingClientRect().top - host.getBoundingClientRect().top - 8;
      const height = Math.round(Math.max(96, Math.min(PANEL_MAX_HEIGHT, room)));
      panel.style.height = `${height}px`;
      panel.classList.toggle("is-low", height < 200);
      if (!tabs.hidden) syncTabArrows();
    }

    const visible = () => form.isConnected && !form.closest("[hidden]");
    const onPointerDown = (event) => {
      if (!form.contains(event.target)) close();
    };
    // 멀티뷰의 영상 칸(iframe)을 누르면 이 문서에는 누름이 오지 않고 창이 포커스를 잃는다.
    const onWindowBlur = () => setTimeout(() => {
      if (document.activeElement?.tagName === "IFRAME") close();
    }, 0);
    // Esc 는 패널만 닫는다. 치지직·멀티뷰의 Esc 처리(넓은 화면·크게 보기 풀기)보다 먼저 받아 멈춘다.
    const onEscape = (event) => {
      if (event.key !== "Escape" || event.isComposing) return;
      const wasVisible = visible();
      const inside = panel.contains(document.activeElement);
      close();
      if (!wasVisible) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (inside) input.focus({ preventScroll: true });
    };

    function open() {
      if (opened || isBlocked()) return;
      if (!panel) buildPanel();
      opened = true;
      chosenId = "";
      panel.hidden = false;
      note.before(preview);
      form.classList.add("is-emoji-open");
      button.setAttribute("aria-expanded", "true");
      window.addEventListener("keydown", onEscape, true);
      window.addEventListener("blur", onWindowBlur);
      document.addEventListener("pointerdown", onPointerDown, true);
      if (typeof ResizeObserver === "function") {
        sizeObserver = new ResizeObserver(fitHeight);
        sizeObserver.observe(form);
        if (form.parentElement) sizeObserver.observe(form.parentElement);
      }
      load();
      updatePreview();
      fitHeight();
      onToggle?.();
      input.focus({ preventScroll: true });
    }

    function close() {
      if (!opened) return;
      opened = false;
      panel.hidden = true;
      form.classList.remove("is-emoji-open");
      button.setAttribute("aria-expanded", "false");
      window.removeEventListener("keydown", onEscape, true);
      window.removeEventListener("blur", onWindowBlur);
      document.removeEventListener("pointerdown", onPointerDown, true);
      sizeObserver?.disconnect();
      sizeObserver = null;
      note.hidden = true;
      container.before(preview);
      updatePreview();
      onToggle?.();
    }

    button.addEventListener("mousedown", keepFocus);
    button.addEventListener("keydown", keepKeys);
    button.addEventListener("click", () => (opened ? close() : open()));
    updatePreview();

    return {
      open,
      close,
      isOpen: () => opened,
      // 창 밖에서 목록을 다시 받았으면 열려 있는 창도 그 목록으로 맞춘다.
      refresh() {
        if (opened) void load();
      },
      updatePreview,
      setBlocked(blocked) {
        button.disabled = blocked;
        if (blocked) close();
      },
      dispose() {
        close();
        request += 1;
        clearTimeout(noteTimer);
        button.remove();
        preview.remove();
        panel?.remove();
      },
    };
  }

  function applyAvatar(element, value) {
    if (!element) return;
    const identity = normalizeIdentity(value);
    const url = identity.profileImageUrl;
    let image = element.querySelector("img");
    if (!url) {
      if (image) element.replaceChildren();
      if (!element.textContent.trim()) element.textContent = "나";
      return;
    }
    if (!image) {
      image = document.createElement("img");
      image.alt = "";
      image.draggable = false;
      element.replaceChildren(image);
    }
    if (image.src !== url) image.src = url;
  }

  function createSession() {
    let videoNo = "";
    const finders = emojiUrlFinders(() => videoNo);
    let sequence = 0;
    let messages = [];
    let identity = normalizeIdentity();
    let identityRevision = 0;

    function setVideo(nextVideoNo) {
      const next = /^\d+$/.test(String(nextVideoNo || ""))
        ? String(nextVideoNo)
        : "";
      if (next === videoNo) return false;
      videoNo = next;
      sequence = 0;
      messages = [];
      identity = normalizeIdentity();
      identityRevision += 1;
      return true;
    }

    function setIdentity(value) {
      const next = normalizeIdentity(value);
      if (next.nickname === identity.nickname &&
          next.accountId === identity.accountId &&
          next.profileImageUrl === identity.profileImageUrl &&
          next.loggedIn === identity.loggedIn &&
          next.subscribing === identity.subscribing &&
          next.subscriptionBadgeUrl === identity.subscriptionBadgeUrl) return false;
      identity = next;
      identityRevision += 1;
      const badges = identity.subscriptionBadgeUrl
        ? [{ position: "before", url: identity.subscriptionBadgeUrl, label: "구독 배지" }]
        : [];
      // 다른 계정으로 쓴 채팅은 그때의 이름·배지로 둔다. 이름을 받기 전(또는 받지 못한 동안)에 쓴 것은 쓸 때의
      // 계정 표시(writtenBy)가 이 계정일 때만 채운다. 표시가 없는 곳(확장 페이지)은 지금도 없을 때만 같은 계정으로 본다.
      const isMine = ({ accountId, writtenBy }) => accountId !== null ? accountId === identity.accountId
        : identity.accountId === null || writtenBy === identity.accountId || (!writtenBy && !accountHint());
      messages = messages.map((message) => !isMine(message) ? message : Object.freeze({
        ...message,
        accountId: identity.accountId,
        nickname: identity.nickname,
        profileImageUrl: identity.profileImageUrl,
        subscriptionBadgeUrl: identity.subscriptionBadgeUrl,
        badges,
      }));
      return true;
    }

    function add(text, at) {
      const value = String(text ?? "").trim();
      const time = Number(at);
      if (!videoNo || !value || messageLength(value, finders.known) > MAX_MESSAGE_LENGTH ||
          !Number.isFinite(time) || time < 0) {
        return null;
      }
      // 쓴 이모티콘의 그림 주소를 함께 둔다(멀티뷰의 채팅 줄도 이 값을 본다).
      const emojis = Object.create(null);
      for (const part of splitMessage(value, finders.usable)) if (part.id) emojis[part.id] = part.url;
      const messageSequence = ++sequence;
      const message = Object.freeze({
        id: `cheese-local:${videoNo}:${messageSequence}`,
        sequence: messageSequence,
        videoNo,
        at: time,
        accountId: identity.accountId,
        writtenBy: accountHint().toLowerCase(),
        nickname: identity.nickname,
        profileImageUrl: identity.profileImageUrl,
        subscriptionBadgeUrl: identity.subscriptionBadgeUrl,
        badges: identity.subscriptionBadgeUrl
          ? [{ position: "before", url: identity.subscriptionBadgeUrl, label: "구독 배지" }]
          : [],
        text: value,
        emojis: Object.freeze(emojis),
        local: true,
      });
      messages.push(message);
      if (messages.length > MAX_MESSAGES) messages.splice(0, messages.length - MAX_MESSAGES);
      return message;
    }

    function visible(at, limit = MAX_MESSAGES) {
      const time = Number(at);
      if (!Number.isFinite(time)) return [];
      return messages
        .filter((message) => message.at <= time + 0.25)
        .slice(-Math.max(1, Math.floor(Number(limit) || MAX_MESSAGES)));
    }

    function clear() {
      messages = [];
      sequence = 0;
    }

    return Object.freeze({
      setVideo,
      setIdentity,
      add,
      visible,
      clear,
      getIdentity: () => identity,
      snapshot: () => Object.freeze({ videoNo, count: messages.length, identityRevision }),
    });
  }

  // onExit: ESC 로 빠져나오거나 '채팅' 버튼으로 보낸 뒤 포커스를 넘길 곳(선택).
  //   Enter 전송은 이어서 입력하도록 입력창에 그대로 둔다.
  // getVideoNo: 지금 보는 다시보기 번호(이모티콘 목록을 받을 채널을 찾는다).
  function bindComposer({ form, input, button, onSend, onExit, getVideoNo }) {
    if (!form || !input || !button || typeof onSend !== "function") return () => {};
    const container = input.closest(
      ".cheese-replay-local-chat-input-container, .mv-vod-chat-compose-input-container",
    );
    // ⚠ 크롬은 빈 입력창의 scrollHeight 에 안내 문구까지 넣어 잰다. 채팅창이 좁아 안내 문구가
    //   접히면 빈 입력창이 40·60px 로 커졌다(광고 중 잠금 문구는 길어 보통 폭에서도). 비어
    //   있으면 한 줄로 두고(안내 문구는 한 줄을 넘으면 잘린다), 글자가 있을 때만 내용에 맞춘다.
    const resizeInput = () => {
      // 이모티콘 패널이 열린 동안에는 높이를 그대로 두고 안에서 밀리게 한다(높아지면 패널이 따라 올라간다).
      if (picker?.isOpen()) {
        input.style.overflowY = "auto";
        return;
      }
      if (!input.value) {
        input.style.height = "20px";
        input.style.overflowY = "hidden";
        return;
      }
      input.style.height = "auto";
      const height = Math.max(20, Math.min(input.scrollHeight, 60));
      input.style.height = `${height}px`;
      input.style.overflowY = input.scrollHeight > 60 ? "auto" : "hidden";
    };
    // 글자가 있는 채로 채팅창 폭이 바뀌면 줄 수가 달라진다. 폭이 바뀔 때 다시 맞춘다.
    let lastWidth = 0;
    const widthObserver = typeof ResizeObserver === "function"
      ? new ResizeObserver(([entry]) => {
        const width = Math.round(entry?.contentRect?.width || 0);
        if (width === lastWidth) return;
        lastWidth = width;
        resizeInput();
      })
      : null;
    widthObserver?.observe(input);
    let blocked = false;
    let composing = false;
    const finders = emojiUrlFinders(getVideoNo);
    let disposed = false;
    let picker = null;
    if (typeof container?.append === "function") {
      picker = createEmojiPicker({
        form, container, input, getVideoNo, finders,
        onToggle: () => resizeInput(),
        isBlocked: () => blocked,
        isComposing: () => composing,
      });
    }
    const placeholder = input.placeholder;
    // ⚠ maxlength 속성은 {:d_2:} 를 6자로 센다. 이모티콘을 한 글자로 세려고 속성 대신 직접 자른다.
    //   maxlength 처럼 방금 넣은 쪽(커서 앞)의 끝부터 자르고, 한글 조합 중에는 건드리지 않는다.
    const limitInput = () => {
      const value = input.value;
      if (composing || messageLength(value, finders.known) <= MAX_MESSAGE_LENGTH) return;
      const caret = Number.isInteger(input.selectionEnd) ? input.selectionEnd : value.length;
      const tail = value.slice(caret);
      const head = truncateMessage(value.slice(0, caret), MAX_MESSAGE_LENGTH - messageLength(tail, finders.known), finders.known);
      input.value = head + tail;
      input.setSelectionRange?.(head.length, head.length);
    };
    // 쓴 글에 이모티콘이 있는데 목록이 오래됐거나 계정이 바뀌었으면 다시 받아야 한다.
    const needsRefresh = () => !emojiPacksUsable(getVideoNo?.()) &&
      splitMessage(input.value, finders.known).some((part) => part.id);
    const refreshEmojis = () => loadEmojiPacks(getVideoNo?.()).then(() => {
      if (disposed) return;
      picker?.refresh();
      update();
    });
    const update = () => {
      limitInput();
      if (needsRefresh() &&
          Date.now() - emojiPacksOf(getVideoNo?.()).triedAt >= EMOJI_RETRY_MS) void refreshEmojis();
      const value = input.value;
      const tooLong = messageLength(value, finders.known) > MAX_MESSAGE_LENGTH;
      button.disabled = blocked || !value.trim() || tooLong;
      input.setAttribute("aria-invalid", String(tooLong));
      picker?.updatePreview();
      resizeInput();
    };
    const onCompositionStart = () => { composing = true; };
    const onCompositionEnd = () => {
      composing = false;
      update();
    };
    const submit = (event) => {
      event?.preventDefault();
      send(event?.type === "submit");
    };
    const send = (byButton) => {
      if (blocked || disposed) return;
      checkAccount();
      const value = input.value.trim();
      if (!value || messageLength(value, finders.known) > MAX_MESSAGE_LENGTH) return;
      // 이모티콘을 쓸 수 있는지 다시 확인한 뒤에 보낸다. 확인하지 못하면 보내지 않고 패널에 까닭을 보인다.
      if (needsRefresh()) {
        const videoNo = getVideoNo?.();
        void refreshEmojis().then(() => {
          // 확인하는 동안 글을 고쳤으면 보내지 않는다(쓰던 글이 그대로 나가 버린다).
          if (disposed || videoNo !== getVideoNo?.() || input.value.trim() !== value) return;
          if (needsRefresh()) picker?.open();
          else send(byButton);
        });
        return;
      }
      onSend(value);
      // 방금 쓴 이모티콘을 최근 목록 앞에 둔다(마지막에 쓴 것이 맨 앞).
      const used = splitMessage(value, finders.usable).flatMap((part) => part.id || []).reverse();
      if (picker && used.length)
        void syncRecentEmojis(emojiPacksOf(getVideoNo?.())?.accountId, [...new Set(used)]);
      input.value = "";
      picker?.close();
      update();
      // 버튼 클릭(폼 submit 이벤트)일 때만 넘긴다. Enter 는 이벤트 없이 부른다.
      if (byButton && typeof onExit === "function") onExit();
    };
    // 커서 바로 앞(Backspace)·뒤(Delete)의 이모티콘 표기는 하나를 통째로 지운다.
    const removeEmojiAtCaret = (event) => {
      const caret = input.selectionStart;
      if (blocked || event.isComposing || event.altKey || event.ctrlKey || event.metaKey ||
          !Number.isInteger(caret) || caret !== input.selectionEnd) return;
      const back = event.key === "Backspace";
      const parts = splitMessage(back ? input.value.slice(0, caret) : input.value.slice(caret), finders.known);
      const part = back ? parts[parts.length - 1] : parts[0];
      if (!part?.id) return;
      event.preventDefault();
      replaceInputRange(input, back ? caret - part.text.length : caret,
        back ? caret : caret + part.text.length, "");
    };
    const onKeydown = (event) => {
      // ESC 로 입력창에서 빠져나온다. 한글 조합 중 첫 ESC 는 조합 종료에 쓰이므로 건너뛴다.
      if (event.key === "Escape") {
        if (event.isComposing) return;
        event.preventDefault();
        event.stopPropagation();
        input.blur();
        if (typeof onExit === "function") onExit();
        return;
      }
      if (event.key === "Backspace" || event.key === "Delete") {
        removeEmojiAtCaret(event);
        return;
      }
      if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
      event.preventDefault();
      submit();
    };
    const onFocus = () => container?.classList.add("is-active");
    const onBlur = () => container?.classList.remove("is-active");
    // ⚠ 한글 입력 상태에서는 J 키의 event.key 가 "ㅓ" 다. 물리 키(event.code)로도 판정한다.
    const isShortcutKey = (event) =>
      event.code === "KeyJ" || String(event.key || "").toLowerCase() === "j";
    const onShortcut = (event) => {
      if (!isShortcutKey(event) || event.repeat || event.altKey ||
          event.ctrlKey || event.metaKey || event.shiftKey ||
          event.target?.closest?.("input, textarea, select, [contenteditable='true'], [role='textbox']") ||
          !form.isConnected || form.closest("[hidden]") || blocked) return;
      event.preventDefault();
      event.stopPropagation();
      input.focus();
    };
    // 입력 중이던 글자는 지우지 않는다(잠금이 풀리면 이어서 보낼 수 있다).
    form[COMPOSER_SET_BLOCKED] = (next, reason = BLOCKED_PLACEHOLDER) => {
      const value = next === true;
      if (value === blocked) return;
      blocked = value;
      if (blocked && document.activeElement === input) input.blur();
      input.disabled = blocked;
      input.placeholder = blocked ? reason : placeholder;
      container?.classList.toggle("is-blocked", blocked);
      picker?.setBlocked(blocked);
      update();
    };
    input.addEventListener("input", update);
    input.addEventListener("compositionstart", onCompositionStart);
    input.addEventListener("compositionend", onCompositionEnd);
    input.addEventListener("keydown", onKeydown);
    input.addEventListener("focus", onFocus);
    input.addEventListener("blur", onBlur);
    form.addEventListener("submit", submit);
    document.addEventListener("keydown", onShortcut, true);
    const stopWatchingAccount = watchAccount(() => {
      picker?.refresh();
      update();
    });
    update();
    return () => {
      disposed = true;
      stopWatchingAccount();
      widthObserver?.disconnect();
      picker?.dispose();
      input.removeEventListener("input", update);
      input.removeEventListener("compositionstart", onCompositionStart);
      input.removeEventListener("compositionend", onCompositionEnd);
      input.removeEventListener("keydown", onKeydown);
      input.removeEventListener("focus", onFocus);
      input.removeEventListener("blur", onBlur);
      form.removeEventListener("submit", submit);
      document.removeEventListener("keydown", onShortcut, true);
      container?.classList.remove("is-active");
      delete form[COMPOSER_SET_BLOCKED];
    };
  }

  function revealRowAtPosition(list, row) {
    if (!list?.isConnected || !row?.isConnected) return;
    const listRect = list.getBoundingClientRect();
    const rowRect = row.getBoundingClientRect();
    const rowTop = list.scrollTop + rowRect.top - listRect.top;
    const target = rowTop - Math.max(0, (list.clientHeight - rowRect.height) / 2);
    const maxScroll = Math.max(0, list.scrollHeight - list.clientHeight);
    const reverse = getComputedStyle(list).flexDirection === "column-reverse";
    const minScroll = reverse ? -maxScroll : 0;
    const maxScrollTop = reverse ? 0 : maxScroll;
    list.scrollTop = Math.max(minScroll, Math.min(target, maxScrollTop));
  }

  // 치지직 다시보기 채팅 줄의 재생 시각(초). React props 의 chatMessage.playerMessageTime(ms)
  // 을 읽는다(chatTimestamp.js 와 같은 경로, MAIN world 전용). 못 읽으면 null.
  // ⚠ 요소를 키로 캐시하지 않는다. 목록이 요소를 다른 메시지에 재사용하면 옛 시각이 남는다.
  function reactValue(node, prefix) {
    const key = Object.keys(node).find((name) => name.startsWith(prefix));
    return key ? node[key] : null;
  }

  function rowChatMessage(row) {
    const direct = reactValue(row, "__reactProps$")?.children?.props?.chatMessage;
    if (direct && typeof direct === "object") return direct;
    let fiber = reactValue(row, "__reactFiber$");
    for (let guard = 0; fiber && guard < 60; guard += 1) {
      const props = fiber.memoizedProps;
      const message = props?.chatMessage || props?.children?.props?.chatMessage;
      if (message && typeof message === "object") return message;
      fiber = fiber.child;
    }
    return null;
  }

  // 이 다시보기의 방송 시작 시각(epoch ms). 치지직 채팅 줄의 실제 전송 시각(time)에서
  // 영상 경과(playerMessageTime)를 빼면 나온다(실측: time=1790498905221,
  // playerMessageTime=184221). 로컬 채팅의 재생 시각을 실제 방송 시각으로 바꾸는 데 쓴다.
  function nativeRowEpochBase(row) {
    try {
      const message = rowChatMessage(row);
      const sentAt = Number(message?.time ?? message?.messageTime);
      const played = Number(message?.playerMessageTime);
      if (!Number.isFinite(sentAt) || sentAt < 1e12 ||
          !Number.isFinite(played) || played < 0 || played > 604800000) return null;
      return sentAt - played;
    } catch {
      return null;
    }
  }

  // chatTimestamp.js 의 시간 형식과 같다(24h | 12h-en | 12h-ko).
  function formatChatClock(epochMs, format) {
    const date = new Date(epochMs);
    const hour24 = date.getHours();
    const minutes = String(date.getMinutes()).padStart(2, "0");
    if (format !== "12h-en" && format !== "12h-ko") {
      return `${String(hour24).padStart(2, "0")}:${minutes}`;
    }
    const hour12 = hour24 % 12 || 12;
    if (format === "12h-ko") return `${hour24 < 12 ? "오전" : "오후"} ${hour12}:${minutes}`;
    return `${hour24 < 12 ? "AM" : "PM"} ${hour12}:${minutes}`;
  }

  function nativeRowTime(row) {
    try {
      const ms = Number(rowChatMessage(row)?.playerMessageTime);
      return Number.isFinite(ms) && ms >= 0 && ms <= 604800000 ? ms / 1000 : null;
    } catch {
      return null;
    }
  }

  // 새로 쓴 로컬 채팅의 시각. 화면에 보이는 가장 최신 채팅의 시각을 쓴다.
  // ⚠ 치지직은 다시보기 채팅을 재생 시각보다 늦게 그린다(실측: 한산하면 0~0.7초, 초당 11~15개로 몰리면 0.7~1.4초).
  //   재생 시각을 그대로 쓰면 치지직 채팅이 따라잡을 때까지 로컬 줄만 맨 아래에 붙어 있고 다른 채팅이 그 위로 끼어든다.
  // 가까운 채팅이 없으면(채팅이 뜸하거나 시각을 못 읽음) 재생 시각을 쓴다. 배속이면 밀리는 만큼도 배로 는다.
  // shown: 화면에 있는 치지직 채팅과 앞서 쓴 로컬 채팅의 시각(초). 앞서 쓴 것을 빼면 이어 쓴 글의 차례가 뒤집힌다.
  const NATIVE_CHAT_LAG_SEC = 3;
  function localMessageTime(now, shown, rate = 1) {
    const newest = Math.max(...shown.filter((at) => Number.isFinite(at) && at <= now));
    return now - newest <= NATIVE_CHAT_LAG_SEC * Math.max(1, Number(rate) || 1) ? newest : now;
  }

  // 로컬 채팅 줄을 치지직 채팅 사이 제자리에 둔다. 같은 시각이면 치지직 채팅 뒤에 둔다
  // (보고 나서 입력했으므로). 새 채팅이 아래에 붙으면 로컬 줄도 함께 위로 밀려 올라간다.
  // entries 는 시각 오름차순 [{ row, at }]. 치지직 줄의 시각을 하나도 못 읽으면 최신 쪽에 둔다.
  // ⚠ 치지직 다시보기 목록은 DOM 이 최신 → 과거 순이다(0번 _list_bottom_, 화면은
  //   column-reverse, 실측). DOM 을 과거 → 최신으로 가정하면 로컬 줄이 맨 위로 간다.
  //   순서는 읽은 시각으로 판단하고, 판단할 수 없을 때만 reversed(스타일)를 쓴다.
  function placeLocalRows({ list, entries, isNative, timeOf, end = null, reversed = false }) {
    const natives = [...list.children].filter(isNative);
    const times = new Map();
    const time = (row) => {
      if (!times.has(row)) times.set(row, timeOf(row));
      return times.get(row);
    };
    const knownRows = natives.filter((row) => time(row) !== null);
    const newestFirst = knownRows.length >= 2
      ? time(knownRows[0]) > time(knownRows[knownRows.length - 1])
      : reversed;
    // 과거 → 최신 순서로 본 치지직 줄.
    const chrono = newestFirst ? [...natives].reverse() : natives;
    const chronoKnown = newestFirst ? [...knownRows].reverse() : knownRows;
    const placed = new Set();
    const put = (row, ref) => {
      if (ref !== row && (row.parentElement !== list || row.nextSibling !== ref)) {
        list.insertBefore(row, ref);
      }
      placed.add(row);
    };
    for (const { row, at } of entries) {
      let anchor = null; // 이 시각 이전(같음 포함)의 가장 최신 치지직 줄
      for (let index = chronoKnown.length - 1; index >= 0; index -= 1) {
        if (time(chronoKnown[index]) <= at) {
          anchor = chronoKnown[index];
          break;
        }
      }
      // 시각을 하나도 못 읽으면 가장 최신 줄 뒤(예전 동작: 최신 쪽 끝).
      if (!chronoKnown.length) anchor = chrono[chrono.length - 1] || null;
      if (anchor) {
        // 시간상 anchor 바로 뒤, 먼저 놓은 로컬 줄들보다 뒤.
        if (newestFirst) {
          let ref = anchor;
          while (ref.previousSibling && placed.has(ref.previousSibling)) ref = ref.previousSibling;
          put(row, ref);
        } else {
          let ref = anchor.nextSibling;
          while (ref && placed.has(ref)) ref = ref.nextSibling;
          put(row, ref);
        }
        continue;
      }
      if (chrono.length) {
        // 모든 치지직 줄보다 과거: 가장 오래된 줄 앞(시간상), 먼저 놓은 로컬 줄 뒤.
        const oldest = chrono[0];
        put(row, newestFirst ? oldest.nextSibling : oldest);
        continue;
      }
      // 치지직 줄이 없다: 최신 쪽 끝(기준점 _list_bottom_ 옆).
      if (newestFirst) {
        // 나중 로컬 줄이 더 최신이므로 기준점 바로 옆(먼저 놓은 줄보다 앞)에 둔다.
        put(row, end ? end.nextSibling : list.firstChild);
      } else {
        put(row, end);
      }
    }
  }

  // 멀티뷰 다시보기 채팅창의 '최신 채팅으로' 버튼(시청 페이지·분리 채팅 팝업 공용).
  // 위로 올려 지난 채팅을 보고 있으면 나타나고, 누르면 맨 아래로 이동한다.
  // 기준(32px)은 새 채팅 따라가기 기준과 같다 — 버튼이 보이는 동안에는 따라가지 않는다.
  // ⚠ 부드러운 스크롤로 옮기면 이동 중에 붙은 새 채팅을 따라가지 못해 즉시 옮긴다.
  const LATEST_BUTTON_THRESHOLD = 32;
  function bindLatestButton({ list, button }) {
    if (!list || !button) return { update() {}, dispose() {} };
    const atBottom = () =>
      list.scrollHeight - list.clientHeight - list.scrollTop < LATEST_BUTTON_THRESHOLD;
    const update = () => {
      const hidden = atBottom();
      if (button.hidden !== hidden) button.hidden = hidden;
    };
    const onClick = () => {
      list.scrollTop = list.scrollHeight;
      onScroll();
    };
    // 입력창이 커지면(여러 줄·이모티콘 미리보기) 목록이 그만큼 낮아져 맨 아래가 가려지고, 32px 를 넘으면
    // 새 채팅도 따라가지 않는다. 맨 아래를 보던 중이면 높이가 바뀔 때 다시 맨 아래에 맞춘다.
    // ⚠ 높이가 바뀐 직후의 스크롤 이벤트는 크기 감시보다 먼저 온다. 그때 다시 판정하면 늘 '맨 아래가 아님'이 된다.
    let stuck = atBottom();
    let lastHeight = list.clientHeight;
    const onScroll = () => {
      if (list.clientHeight === lastHeight) stuck = atBottom();
      update();
    };
    const sizeObserver = typeof ResizeObserver === "function"
      ? new ResizeObserver(() => {
        if (list.clientHeight === lastHeight) return;
        lastHeight = list.clientHeight;
        if (stuck) list.scrollTop = list.scrollHeight;
        update();
      })
      : null;
    sizeObserver?.observe(list);
    list.addEventListener("scroll", onScroll, { passive: true });
    button.addEventListener("click", onClick);
    update();
    return {
      update,
      dispose() {
        sizeObserver?.disconnect();
        list.removeEventListener("scroll", onScroll);
        button.removeEventListener("click", onClick);
      },
    };
  }

  // 확장 페이지(멀티뷰 시청·분리 채팅)용 설정 구독. 설정 화면의 기능 플래그
  // (cheeseFeatureHidden)를 읽고 바뀔 때마다 알린다. 설정값만 읽고 로컬 채팅 내용은
  // 어디에도 저장하지 않는다. 치지직 페이지(MAIN world)에는 확장 저장소가 없어 아무 일도
  // 하지 않는다 — 그쪽은 content.js 가 보내는 기능 플래그와 <html> 클래스를 따른다.
  const FEATURE_HIDDEN_KEY = "cheeseFeatureHidden";
  function watchFeatureSetting(read, onChange) {
    const storage = globalThis.chrome?.storage;
    if (!storage?.local || typeof onChange !== "function") return () => {};
    let current = null;
    const emit = (next) => {
      if (next === current) return;
      current = next;
      onChange(next);
    };
    Promise.resolve()
      .then(() => storage.local.get(FEATURE_HIDDEN_KEY))
      .then((data) => emit(read(data?.[FEATURE_HIDDEN_KEY])))
      // 읽지 못하면 저장값이 없는 것과 같게 본다(각 설정의 기본값).
      .catch(() => emit(read(undefined)));
    const listener = (changes, area) => {
      if (area !== "local" || !changes[FEATURE_HIDDEN_KEY]) return;
      emit(read(changes[FEATURE_HIDDEN_KEY].newValue));
    };
    storage.onChanged?.addListener(listener);
    return () => storage.onChanged?.removeListener(listener);
  }

  // 설정 - 다시보기 '다시보기 채팅 입력'(체크=켬, 기본 끔).
  function watchEnabledSetting(onChange) {
    return watchFeatureSetting((flags) => flags?.vodLocalChat === true, onChange);
  }

  // 설정 - 채팅 '채팅 전송 버튼 숨김'. 켜지면 로컬 채팅 입력의 도구 줄(안내·전송 버튼)도
  // 숨긴다. Enter 로 입력하는 동작은 그대로다.
  function watchHideToolsSetting(onChange) {
    return watchFeatureSetting((flags) => flags?.chatHideSendButton === true, onChange);
  }

  // 설정 - 다시보기 '다시보기 채팅 입력'의 하위 옵션(테두리선·배경색 숨김)을 <html>
  // 클래스로 건다. 일반 다시보기는 content.js 가 같은 클래스를 붙인다.
  function watchStyleClasses(root = globalThis.document?.documentElement) {
    if (!root?.classList) return () => {};
    const stops = [
      watchFeatureSetting(
        (flags) => flags?.vodLocalChatHideBorder === true,
        (hide) => root.classList.toggle("cheese-vod-local-chat-hide-border", hide),
      ),
      watchFeatureSetting(
        (flags) => flags?.vodLocalChatHideBackground === true,
        (hide) => root.classList.toggle("cheese-vod-local-chat-hide-bg", hide),
      ),
    ];
    return () => stops.forEach((stop) => stop());
  }

  // 치지직 다시보기 플레이어는 .pzp-pc(tabindex=0)에 포커스가 있어야 ←/→ 로 5초씩
  // 이동한다(실측). 입력창에서 빠져나오면 body 로 가 방향키가 먹지 않았다.
  function focusRegularPlayer() {
    const player = document.querySelector(".pzp.pzp-pc, .pzp-pc");
    if (player instanceof HTMLElement) player.focus({ preventScroll: true });
  }

  function createRegularComposer(onSend, currentIdentity, getVideoNo) {
    const form = document.createElement("form");
    form.className = "cheese-replay-local-chat-composer";
    form.setAttribute("aria-label", "다시보기 로컬 채팅 입력");
    const inputContainer = document.createElement("div");
    inputContainer.className = "cheese-replay-local-chat-input-container";
    const avatar = document.createElement("span");
    avatar.className = "cheese-replay-local-chat-avatar";
    avatar.setAttribute("aria-hidden", "true");
    applyAvatar(avatar, currentIdentity);
    const input = document.createElement("textarea");
    input.className = "cheese-replay-local-chat-input";
    input.rows = 1;
    input.placeholder = "다시보기 채팅 입력";
    input.setAttribute("aria-label", "다시보기 로컬 채팅 입력");
    inputContainer.append(avatar, input);

    const tools = document.createElement("div");
    tools.className = "cheese-replay-local-chat-tools";
    const indicator = document.createElement("span");
    indicator.className = "cheese-replay-local-chat-indicator";
    indicator.setAttribute("aria-label", "이 기기에만 표시되며 실제 채팅으로 전송되지 않습니다");
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    icon.setAttribute("viewBox", "0 0 24 24");
    icon.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M5.25 4.5h13.5A2.25 2.25 0 0 1 21 6.75v7.5a2.25 2.25 0 0 1-2.25 2.25H10l-4.4 3.3a.75.75 0 0 1-1.2-.6v-2.83a2.25 2.25 0 0 1-1.4-2.12v-7.5A2.25 2.25 0 0 1 5.25 4.5Z");
    icon.append(path);
    const indicatorText = document.createElement("span");
    indicatorText.textContent = "이 기기에만 표시";
    indicator.append(icon, indicatorText);
    const button = document.createElement("button");
    button.className = "cheese-replay-local-chat-send";
    button.type = "submit";
    button.textContent = "채팅";
    tools.append(indicator, button);
    form.append(inputContainer, tools);
    form[COMPOSER_DISPOSE] = bindComposer({
      form, input, button, onSend, getVideoNo, onExit: focusRegularPlayer,
    });
    return form;
  }

  function createNativeMessage(message) {
    const row = document.createElement("div");
    row.className = "_item_ vod_chatting_item cheese-replay-local-chat-message";
    row.setAttribute(LOCAL_ROW_ATTR, "true");
    row.dataset.localChatId = message.id;

    // 치지직 다시보기 채팅 줄과 같은 구성이다(실측):
    //   _item_ > _chatting_message_ > [시간] _nickname_(배지 묶음 + 닉네임) _text_
    const content = document.createElement("div");
    content.className = "cheese-replay-local-chat-content";
    const identity = document.createElement("span");
    identity.className = "cheese-replay-local-chat-identity";
    if (message.subscriptionBadgeUrl) {
      const badges = document.createElement("span");
      badges.className = "cheese-replay-local-chat-badges";
      const badge = document.createElement("img");
      badge.className = "cheese-replay-local-chat-badge";
      badge.src = message.subscriptionBadgeUrl;
      badge.alt = "구독 배지";
      badge.width = 18;
      badge.height = 18;
      badge.loading = "lazy";
      badge.decoding = "async";
      badges.append(badge);
      identity.append(badges);
    }
    const nickname = document.createElement("span");
    nickname.className = "cheese-replay-local-chat-nickname";
    const nicknameText = document.createElement("span");
    nicknameText.className = "cheese-replay-local-chat-nickname-text";
    nicknameText.textContent = message.nickname;
    nickname.append(nicknameText);
    identity.append(nickname);

    const text = document.createElement("span");
    text.className = "cheese-replay-local-chat-text";
    if (appendMessageParts(text, message.text, (id) => message.emojis?.[id]))
      text.classList.add("has-emoji");
    content.append(identity, text);
    row.append(content);
    return row;
  }

  function startRegularVod() {
    if (location.origin !== "https://chzzk.naver.com") return;
    // 멀티뷰를 띄운 치지직 페이지(/lives)에서는 라이브러리로만 쓴다.
    if (document.documentElement?.hasAttribute?.("data-cheese-multiview-host")) return;
    const session = createSession();
    let activeVideoNo = "";
    let activeAside = null;
    let activeList = null;
    let composer = null;
    let listObserver = null;
    let scheduled = false;
    let identityRequestId = 0;
    let pendingRevealMessageId = "";
    let replayScrollLocked = false;
    let replayScrollTop = 0;
    let replayScrollLockTimer = 0;
    let replaySeekLockTimer = 0;
    let replayUserScrollUntil = 0;
    let scrollList = null;
    let replayScrollElement = null;
    let replayScrollReversed = false;
    const rowElements = new Map();

    function clearReplayScrollLockTimer() {
      if (replayScrollLockTimer) clearTimeout(replayScrollLockTimer);
      replayScrollLockTimer = 0;
    }

    function noteReplayUserScroll(event) {
      if (event?.type === "keydown" &&
          !["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key))
        return;
      replayUserScrollUntil = Date.now() + 700;
    }

    function keepReplayListPosition() {
      if (!activeList?.isConnected || !replayScrollElement?.isConnected) return;
      if (!replayScrollLocked || Date.now() < replayUserScrollUntil) {
        replayScrollTop = replayScrollElement.scrollTop;
        return;
      }
      const maxScrollTop = Math.max(
        0,
        replayScrollElement.scrollHeight - replayScrollElement.clientHeight,
      );
      const minScrollTop = replayScrollReversed ? -maxScrollTop : 0;
      const maxScroll = replayScrollReversed ? 0 : maxScrollTop;
      const target = Math.max(minScrollTop, Math.min(replayScrollTop, maxScroll));
      if (Math.abs(replayScrollElement.scrollTop - target) > 1)
        replayScrollElement.scrollTop = target;
    }

    function scheduleReplayScrollLock() {
      if (replayScrollLocked || !activeList?.querySelector(ROW_SELECTOR)) return;
      clearReplayScrollLockTimer();
      replayScrollLockTimer = window.setTimeout(() => {
        replayScrollLockTimer = 0;
        if (!activeList?.isConnected || !activeList.querySelector(ROW_SELECTOR)) return;
        replayScrollLocked = true;
        replayScrollTop = replayScrollElement?.scrollTop || 0;
      }, 500);
    }

    function onReplayListScroll() {
      keepReplayListPosition();
    }

    function findScrollElement(list, aside) {
      let candidate = list;
      for (let element = list; element && aside.contains(element); element = element.parentElement) {
        const style = getComputedStyle(element);
        if (/(auto|scroll|overlay)/.test(style.overflowY)) {
          candidate = element;
          break;
        }
        if (element === aside) break;
      }
      return candidate;
    }

    function setReplayScrollList(list) {
      const nextScrollElement = list ? findScrollElement(list, activeAside) : null;
      if (scrollList === list && replayScrollElement === nextScrollElement) return;
      if (scrollList) {
        replayScrollElement?.removeEventListener("scroll", onReplayListScroll);
        replayScrollElement?.removeEventListener("wheel", noteReplayUserScroll);
        replayScrollElement?.removeEventListener("touchmove", noteReplayUserScroll);
        replayScrollElement?.removeEventListener("pointerdown", noteReplayUserScroll);
        replayScrollElement?.removeEventListener("keydown", noteReplayUserScroll);
      }
      scrollList = list;
      replayScrollElement = nextScrollElement;
      replayScrollReversed = replayScrollElement
        ? getComputedStyle(replayScrollElement).flexDirection === "column-reverse"
        : false;
      replayScrollLocked = false;
      replayScrollTop = replayScrollElement?.scrollTop || 0;
      clearReplayScrollLockTimer();
      if (!replayScrollElement) return;
      replayScrollElement.addEventListener("scroll", onReplayListScroll, { passive: true });
      replayScrollElement.addEventListener("wheel", noteReplayUserScroll, { passive: true });
      replayScrollElement.addEventListener("touchmove", noteReplayUserScroll, { passive: true });
      replayScrollElement.addEventListener("pointerdown", noteReplayUserScroll, { passive: true });
      replayScrollElement.addEventListener("keydown", noteReplayUserScroll);
    }

    function resetReplayScrollForSeek() {
      replayScrollLocked = false;
      clearReplayScrollLockTimer();
      if (replaySeekLockTimer) clearTimeout(replaySeekLockTimer);
      replaySeekLockTimer = window.setTimeout(() => {
        replaySeekLockTimer = 0;
        if (!activeList?.isConnected || !activeList.querySelector(ROW_SELECTOR)) return;
        replayScrollLocked = true;
        replayScrollTop = replayScrollElement?.scrollTop || 0;
      }, 1200);
    }

    function loadPageIdentity(videoNo) {
      const requestId = ++identityRequestId;
      const identity = session.getIdentity();
      applyAvatar(composer?.querySelector(".cheese-replay-local-chat-avatar"), identity);
      if (!videoNo) return;
      void loadIdentity(videoNo).then((nextIdentity) => {
        if (requestId !== identityRequestId || activeVideoNo !== videoNo) return;
        if (session.setIdentity(nextIdentity)) {
          applyAvatar(composer?.querySelector(".cheese-replay-local-chat-avatar"), nextIdentity);
          removeRows();
          scheduleReconcile();
        }
      });
    }

    // 계정이 바뀌면 앞 계정의 이름·프로필·배지를 바로 거두고 새로 받는다.
    watchAccount((account) => {
      if (!activeVideoNo || account === session.getIdentity().accountId) return;
      if (session.setIdentity({})) removeRows();
      loadPageIdentity(activeVideoNo);
      scheduleReconcile();
    });

    function routeVideoNo() {
      const match = /^\/video\/(\d+)(?:\/|$)/.exec(location.pathname);
      return match?.[1] || "";
    }

    // ⚠ 첫 _content_ 만 보면 헤더 안 같은 이름 요소를 잡을 수 있다. '_content_ 바로 아래
    //   _list_' 를 한 번에 찾는다.
    function findList(aside) {
      return aside?.querySelector("[class*='_content_'] > [class*='_list_']") ||
        aside?.querySelector("[class*='vod_chatting_list_container'], [role='log']");
    }

    const playerVideo = () =>
      document.querySelector("video.webplayer-internal-video, video[class*='webplayer-internal-video']");

    function currentTime() {
      const video = playerVideo();
      return Number.isFinite(video?.currentTime) ? Math.max(0, video.currentTime) : 0;
    }

    function removeRows() {
      rowElements.forEach((row) => row.remove());
      rowElements.clear();
    }

    // 설정 - 채팅 '채팅 시간 표시'를 나의 로컬 채팅에도 적용한다. 치지직 채팅 줄과 같은
    // 클래스(.cheese-chat-time)와 위치(닉네임 앞)를 써서 모양을 맞춘다.
    // ⚠ 배지 모아 챗이 시간을 표시 중이면 chatTimestamp.js 처럼 양보한다.
    let chatShowTime = false;
    let chatTimeFormat = "24h";
    let epochBase = null; // 이 다시보기의 방송 시작 시각(epoch ms)

    function findEpochBase() {
      if (epochBase !== null || !activeList) return epochBase;
      for (const element of activeList.children) {
        if (!element.matches(ROW_SELECTOR) || element.hasAttribute(LOCAL_ROW_ATTR)) continue;
        const base = nativeRowEpochBase(element);
        if (base !== null) {
          epochBase = base;
          break;
        }
      }
      return epochBase;
    }

    function applyLocalTimes(messages) {
      const show = chatShowTime &&
        !document.documentElement.classList.contains("chzzk-badge-moa-chat-timestamp-enabled");
      const base = show && messages.length ? findEpochBase() : null;
      for (const message of messages) {
        const row = rowElements.get(message.id);
        if (!row) continue;
        let span = row.querySelector(".cheese-chat-time");
        if (base === null) {
          span?.remove();
          continue;
        }
        const text = formatChatClock(base + message.at * 1000, chatTimeFormat);
        if (!span) {
          // 치지직 줄처럼 닉네임 묶음(배지 포함) 앞에 둔다.
          const identity = row.querySelector(".cheese-replay-local-chat-identity");
          if (!identity?.parentNode) continue;
          span = document.createElement("span");
          span.className = "cheese-chat-time";
          identity.parentNode.insertBefore(span, identity);
        }
        // 시간을 누르면 그 장면으로 옮긴다(chatTimestamp.js 가 이 속성을 본다).
        const playerMs = String(Math.round(message.at * 1000));
        if (span.dataset.chatPlayerMs !== playerMs) span.dataset.chatPlayerMs = playerMs;
        if (span.textContent !== text) span.textContent = text;
      }
    }

    // 치지직 채팅 크기(100~170%)는 채팅 목록 상자(_list_)에 style="--chat-scale: 1.5" 로 붙는다(실측).
    // 로컬 줄은 치지직 줄의 클래스가 없어 글자 크기가 그대로이므로, 값을 읽어 우리 변수로 옮긴다.
    // 예전 치지직은 줄(_chatting_message_ 의 부모)에 _scale_NNN_ 클래스로 붙였다. 변수가 없으면 그쪽을
    // 보고, 치지직 줄이 하나도 없으면 마지막 값을 유지한다.
    let nativeScale = "1";
    let scaleObserver = null; // 크기를 바꾸면 새 채팅이 없어도(일시정지 중) 바로 따라간다
    function readNativeScale(list) {
      const variable = Number.parseFloat(getComputedStyle(list).getPropertyValue("--chat-scale"));
      if (variable >= 0.5 && variable <= 3) return String(variable);
      const message = list.querySelector(
        `${ROW_SELECTOR}:not([${LOCAL_ROW_ATTR}]) [class*='_chatting_message_']`,
      );
      if (!message) return null;
      for (const element of [message.parentElement, message]) {
        for (const name of element?.classList || []) {
          const percent = Number(name.match(/(?:^|_)scale_(\d+)(?:_|$)/)?.[1]);
          if (percent >= 50 && percent <= 300) return String(percent / 100);
        }
      }
      return "1";
    }

    function syncNativeScale() {
      nativeScale = readNativeScale(activeList) ?? nativeScale;
      for (const row of rowElements.values()) {
        if (row.style.getPropertyValue("--cheese-replay-local-chat-native-scale") !== nativeScale) {
          row.style.setProperty("--cheese-replay-local-chat-native-scale", nativeScale);
          // 배율이 걸리면 치지직 줄처럼 세로 가운데 정렬로 바꾼다(replayLocalChat.css).
          row.classList.toggle("is-native-scaled", nativeScale !== "1");
        }
      }
    }

    // 재생 위치를 옮기면 치지직은 채팅 목록을 비우고 새로 받는다(실측: 0.2~3.3초 비어 있고, 로딩
    // 표시가 사라진 뒤에도 최대 1.7초 더 비어 있다). 그동안 로컬 줄만 남지 않게 함께 거둔다.
    // ⚠ 치지직 줄이 없다는 것만으로 거두면 채팅이 없는 다시보기에서 내 채팅이 계속 안 보인다.
    //   로딩 표시가 없고 이만큼 지나도 비어 있으면 채팅이 없는 구간으로 보고 다시 보인다.
    const NATIVE_WAIT_MS = 4000;
    let nativeWaitUntil = 0;
    let nativeWaitTimer = 0;
    function waitForNativeRows() {
      nativeWaitUntil = Date.now() + NATIVE_WAIT_MS;
    }
    function isNativeChatLoading() {
      return !!activeAside?.isConnected &&
        !!activeAside.querySelector("[class*='_loading_image_']");
    }
    function shouldHoldLocalRows() {
      const hasNative = [...activeList.children].some((element) =>
        element.matches(ROW_SELECTOR) && !element.hasAttribute(LOCAL_ROW_ATTR));
      if (hasNative) return false;
      if (isNativeChatLoading()) waitForNativeRows();
      const left = nativeWaitUntil - Date.now();
      if (left <= 0) return false;
      // 멈춰 둔 영상에서는 timeupdate 가 오지 않으므로 기다린 뒤 직접 다시 맞춘다.
      if (!nativeWaitTimer) {
        nativeWaitTimer = window.setTimeout(() => {
          nativeWaitTimer = 0;
          scheduleReconcile();
        }, left + 50);
      }
      return true;
    }

    function reconcileRows() {
      if (!activeList?.isConnected) return;
      if (shouldHoldLocalRows()) {
        removeRows();
        return;
      }
      const time = currentTime();
      const visible = session.visible(time).sort((a, b) => a.at - b.at ||
        a.sequence - b.sequence);
      const visibleIds = new Set(visible.map((message) => message.id));
      for (const [id, row] of rowElements) {
        if (!visibleIds.has(id)) {
          row.remove();
          rowElements.delete(id);
        }
      }
      const bottom = activeList.querySelector(":scope > [class*='_list_bottom_']");
      // ⚠ 예전에는 로컬 줄을 늘 목록 끝(_list_bottom_ 앞)에 다시 끼웠다. 새 채팅이 붙을
      //   때마다 로컬 줄이 맨 아래로 끌려가 다른 채팅과 함께 올라가지 않았다.
      placeLocalRows({
        list: activeList,
        entries: visible.map((message) => {
          let row = rowElements.get(message.id);
          if (!row) {
            row = createNativeMessage(message);
            rowElements.set(message.id, row);
          }
          return { row, at: message.at };
        }),
        isNative: (element) =>
          element.matches(ROW_SELECTOR) && !element.hasAttribute(LOCAL_ROW_ATTR),
        timeOf: nativeRowTime,
        end: bottom?.parentElement === activeList ? bottom : null,
        reversed: getComputedStyle(activeList).flexDirection === "column-reverse",
      });
      applyLocalTimes(visible);
      syncNativeScale();
      const pendingRow = rowElements.get(pendingRevealMessageId);
      if (pendingRow?.parentElement === activeList) {
        clearReplayScrollLockTimer();
        revealRowAtPosition(replayScrollElement || activeList, pendingRow);
        pendingRevealMessageId = "";
        replayScrollLocked = true;
        replayScrollTop = replayScrollElement?.scrollTop || 0;
      }
    }

    function scheduleReconcile() {
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(() => {
        scheduled = false;
        reconcileRows();
      });
    }

    // 입력창은 채팅 목록(_content_)의 부모 맨 끝에 붙인다(헤더·목록과 같은 세로 줄).
    // ⚠ 예전에는 aside 바로 아래 _container_ 를 찾았다. 치지직이 그 위에 감싸는 층
    //   (_stack_, position:absolute)을 넣으면서 못 찾고 aside 에 붙어, 입력창이 헤더
    //   자리에 겹쳐 보였다(실측: aside > _stack_ > _container_ > _header_ + _content_).
    function composerContainer(aside) {
      // 헤더 안에도 _content_ 가 있을 수 있어, 실제 채팅 목록을 품은 _content_ 를 기준으로 한다.
      const content = findList(aside)?.closest("[class*='_content_']");
      const parent = content?.parentElement;
      if (parent && parent !== aside && aside.contains(parent)) return parent;
      return aside.querySelector(":scope > [class*='_container_']") || aside;
    }

    function attachAside(aside) {
      const list = findList(aside);
      if (!list) return false;
      if (activeAside !== aside || activeList !== list) {
        listObserver?.disconnect();
        activeAside = aside;
        activeList = list;
        setReplayScrollList(list);
        composer?.[COMPOSER_DISPOSE]?.();
        composer?.remove();
        composer = createRegularComposer((text) => {
          const now = currentTime();
          const shown = [...list.children]
            .filter((element) => element.matches(ROW_SELECTOR) && !element.hasAttribute(LOCAL_ROW_ATTR))
            .map(nativeRowTime);
          const message = session.add(text, localMessageTime(now,
            [...shown, ...session.visible(now).map(({ at }) => at)], playerVideo()?.playbackRate));
          if (message) {
            pendingRevealMessageId = message.id;
            nativeWaitUntil = 0; // 방금 쓴 채팅은 기다리지 않고 바로 보인다
            scheduleReconcile();
          }
        }, session.getIdentity(), () => session.snapshot().videoNo);
        const container = composerContainer(aside);
        if (!container.querySelector(".live_chatting_area")) container.append(composer);
        // 광고 중에 새로 붙는 경우도 있다. 붙이자마자 한 번 맞춘다.
        updateComposerAvailability();
        listObserver = new MutationObserver((records) => {
          if (records.some((record) => [...record.addedNodes, ...record.removedNodes]
            .some((node) => node instanceof Element &&
              (!node.hasAttribute(LOCAL_ROW_ATTR) &&
                (node.matches(ROW_SELECTOR) || node.querySelector(ROW_SELECTOR)))))) {
            if (replayScrollLocked) keepReplayListPosition();
            else scheduleReplayScrollLock();
            scheduleReconcile();
          }
        });
        listObserver.observe(list, { childList: true, subtree: true });
        scaleObserver?.disconnect();
        scaleObserver = new MutationObserver(syncNativeScale);
        scaleObserver.observe(list, { attributes: true, attributeFilter: ["style"] });
        scheduleReplayScrollLock();
        removeRows();
      }
      return true;
    }

    // 입력창·로컬 줄·감시를 모두 뗀다. 세션(입력한 메시지)은 남겨 다시 켜면 되살린다.
    function detach() {
      removeRows();
      composer?.[COMPOSER_DISPOSE]?.();
      composer?.remove();
      composer = null;
      activeAside = null;
      activeList = null;
      listObserver?.disconnect();
      listObserver = null;
      scaleObserver?.disconnect();
      scaleObserver = null;
      setReplayScrollList(null);
    }

    // 설정(다시보기 채팅 입력). content.js 가 저장값을 읽기 전에는 붙이지 않는다.
    // ⚠ 기본값으로 먼저 붙이면 끈 사용자에게 입력창이 잠깐 보였다 사라진다.
    let enabled = false;
    function setEnabled(next) {
      if (next === enabled) return;
      enabled = next;
      if (enabled) syncPage();
      else detach();
    }

    function syncPage() {
      if (!enabled) return;
      const videoNo = routeVideoNo();
      if (!videoNo) {
        if (activeVideoNo) {
          session.setVideo("");
          activeVideoNo = "";
          detach();
          identityRequestId += 1;
        }
        return;
      }
      if (videoNo !== activeVideoNo) {
        activeVideoNo = videoNo;
        pendingRevealMessageId = "";
        replayScrollLocked = false;
        clearReplayScrollLockTimer();
        session.setVideo(videoNo);
        epochBase = null;
        removeRows();
        loadPageIdentity(videoNo);
      }
      const aside = document.querySelector("aside#vod-aside");
      if (!aside || !attachAside(aside)) return;
      scheduleReconcile();
    }

    // 광고 중(또는 채팅을 불러오는 중)에는 치지직 채팅창에 로딩 표시가 뜬다(실측:
    // _wrapper_ > _loading_image_ + '열심히 불러오는 중..'). 그동안 입력을 잠근다.
    // ⚠ 문서 변화마다 찾지 않고 0.2초에 한 번으로 묶는다(채팅이 몰려도 부하가 늘지 않게).
    let availabilityTimer = 0;
    function updateComposerAvailability() {
      composer?.[COMPOSER_SET_BLOCKED]?.(isNativeChatLoading());
    }
    function scheduleAvailabilityCheck() {
      if (availabilityTimer) return;
      availabilityTimer = window.setTimeout(() => {
        availabilityTimer = 0;
        updateComposerAvailability();
      }, 200);
    }

    // ⚠ 이 스크립트는 치지직 모든 페이지에 실린다(manifest). /video/* 에만 실으면 홈·목록에서
    //   눌러 SPA 로 들어간 다시보기에는 스크립트가 없어 입력창이 생기지 않았다(새로고침해야
    //   나왔다). 라이브 페이지는 채팅으로 문서가 쉬지 않고 바뀌므로, 다시보기가 아니면
    //   한 번 정리만 하고 바로 끝낸다.
    const pageObserver = new MutationObserver(() => {
      if (!enabled) return;
      if (!routeVideoNo()) {
        if (activeVideoNo) syncPage();
        return;
      }
      scheduleAvailabilityCheck();
      if (!activeAside?.isConnected || !activeList?.isConnected ||
          routeVideoNo() !== activeVideoNo) syncPage();
    });
    pageObserver.observe(document.documentElement, { childList: true, subtree: true });
    window.addEventListener("popstate", syncPage);
    window.addEventListener("pageshow", syncPage);
    window.addEventListener("pagehide", () => {
      pageObserver.disconnect();
      if (availabilityTimer) clearTimeout(availabilityTimer);
      listObserver?.disconnect();
      scaleObserver?.disconnect();
      setReplayScrollList(null);
      clearReplayScrollLockTimer();
      if (replaySeekLockTimer) clearTimeout(replaySeekLockTimer);
      if (nativeWaitTimer) clearTimeout(nativeWaitTimer);
      session.clear();
      removeRows();
      composer?.[COMPOSER_DISPOSE]?.();
    }, { once: true });
    // 다시보기 채팅에 붙어 있을 때만 일한다(라이브 영상의 timeupdate 등에 매번 반응하지 않게).
    const whileAttached = (fn) => () => {
      if (enabled && activeList) fn();
    };
    document.addEventListener("seeking", whileAttached(() => {
      waitForNativeRows();
      resetReplayScrollForSeek();
      scheduleReconcile();
    }), true);
    document.addEventListener("seeked", whileAttached(waitForNativeRows), true);
    document.addEventListener("seeked", whileAttached(resetReplayScrollForSeek), true);
    document.addEventListener("seeked", whileAttached(scheduleReconcile), true);
    document.addEventListener("timeupdate", whileAttached(scheduleReconcile), true);

    // content.js(격리 월드)가 보내는 기능 플래그. null 은 '아직 저장값을 못 읽음'.
    let flagsReceived = false;
    window.addEventListener("message", (event) => {
      if (event.source !== window || event.data?.source !== "cheese-feature-flags") return;
      const showTime = event.data.flags?.chatShowTime === true;
      const timeFormat = String(event.data.chatTimeFormat || "24h");
      if (showTime !== chatShowTime || timeFormat !== chatTimeFormat) {
        chatShowTime = showTime;
        chatTimeFormat = timeFormat;
        scheduleReconcile();
      }
      const value = event.data.vodLocalChatEnabled;
      if (typeof value !== "boolean") return;
      flagsReceived = true;
      setEnabled(value);
    });
    // 로드 순서가 보장되지 않아 첫 요청이 유실될 수 있다. 받을 때까지 짧게 다시 묻는다.
    // ⚠ targetOrigin 은 "*" — 수신부가 source 로 같은 창인지 검증한다(chatTimestamp.js 와 같다).
    let flagRequestTries = 0;
    const requestFlags = () => window.postMessage({ source: "cheese-feature-flags-request" }, "*");
    requestFlags();
    const flagRequestTimer = window.setInterval(() => {
      flagRequestTries += 1;
      if (flagsReceived || flagRequestTries > 20) {
        clearInterval(flagRequestTimer);
        return;
      }
      requestFlags();
    }, 300);
  }

  globalThis.CheeseReplayLocalChat = Object.freeze({
    MAX_MESSAGE_LENGTH,
    MAX_MESSAGES,
    createSession,
    bindComposer,
    revealRowAtPosition,
    placeLocalRows,
    localMessageTime,
    nativeRowEpochBase,
    formatChatClock,
    watchEnabledSetting,
    watchHideToolsSetting,
    watchStyleClasses,
    bindLatestButton,
    setComposerBlocked: (form, blocked, reason) => form?.[COMPOSER_SET_BLOCKED]?.(blocked, reason),
    normalizeEmojiPacks,
    messageLength,
    normalizeIdentity,
    applyAvatar,
    loadIdentity,
    watchAccount,
  });

  startRegularVod();
})();

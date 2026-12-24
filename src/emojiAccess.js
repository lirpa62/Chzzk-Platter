// 내 채팅 기록에 이모티콘을 그림으로 보일지 정한다(채팅 리캡·내 채팅 보관함·프로필의 내 채팅 기록·후원·구독 통계 공용).
// 구독 이모티콘과 치트키 이모티콘은 유료 기능이라, 지금 쓸 수 있다고 확인된 때만 그림이고 나머지는 이름만 보인다.
// 판정은 치지직 이모티콘 창을 따르되 구독 팩은 열렸다고 분명히 온 것만 연다: 잠긴 팩(emojiPackLocked), 잠긴 2티어(emojiTier2Locked), 치트키(my-info 의 cheatKey).
(() => {
  "use strict";
  if (globalThis.CheeseEmojiAccess) return;

  const HASH_RE = /^[0-9a-f]{32}$/;
  const API_CHANNELS = "https://api.chzzk.naver.com/service";
  const RETRY_MS = 700;
  // 누구나 쓰는 기본 이모티콘의 주소(실측: dp_1·lckp_1·mlb_1 448개 모두 이 아래). 권한을 못 받아도 그림으로 보인다.
  const FREE_URL_RE = /^https:\/\/ssl\.pstatic\.net\/static\/nng\/glive\/icon\//i;
  const list = (value) => (Array.isArray(value) ? value : []);
  const urlOf = (emoji) => String(emoji?.emojiImageUrl || emoji?.imageUrl || emoji?.emojiUrl || "");
  const idOf = (emoji) => String(emoji?.emojiId || "");

  function channelFromUrl(value) {
    const match = String(value || "").match(/\/subscription\/(?:emoji|emoticon)\/([0-9a-f]{32})(?:\/|$)/i);
    return match ? match[1].toLowerCase() : "";
  }

  function packChannelId(pack, emojis) {
    return [pack?.channelId, pack?.channel?.channelId, pack?.ownerChannelId, pack?.creatorChannelId, pack?.emojiPackId]
      .map((value) => String(value || "").toLowerCase())
      .find((value) => HASH_RE.test(value)) || emojis.map((emoji) => channelFromUrl(urlOf(emoji))).find(Boolean) || "";
  }

  // content: 이모티콘 팩 API 의 content. cheatKey: true(이용 중) | false(아님) | null(모름). true 가 아니면 잠근다.
  // available { 키: 주소 }, locked { 키: 채널UID(모르거나 구독이 아니면 "") },
  // limited: 구독하지 않은 채널이라서가 아니라 등급·치트키 등으로 잠긴 것(Map 키 → 주소. 남의 채팅에서는 그림으로 둔다),
  // allowedSubscription: 쓸 수 있는 구독 이모티콘 키, subscribedChannels: 팩이 열려 있는 채널.
  function read(content, cheatKey = null) {
    const available = Object.create(null);
    const locked = Object.create(null);
    const limited = new Map();
    const allowedSubscription = new Set();
    const subscribedChannels = new Set();
    for (const group of ["emojiPacks", "cheatKeyEmojiPacks", "fevertimeEmojiPacks", "subscriptionEmojiPacks"]) {
      const subscription = group === "subscriptionEmojiPacks";
      for (const pack of list(content?.[group])) {
        const tier1 = new Set(list(pack?.tier1Emojis).map(idOf));
        const emojis = [...list(pack?.emojis), ...list(pack?.tier1Emojis), ...list(pack?.tier2Emojis)];
        // 구독 팩은 열렸다고 분명히 온 때만 연다(값이 없으면 잠긴 것으로 본다).
        const packLocked = subscription ? pack?.emojiPackLocked !== false : pack?.emojiPackLocked === true;
        const channelId = packChannelId(pack, emojis);
        if (subscription && !packLocked && channelId) subscribedChannels.add(channelId);
        for (const emoji of emojis) {
          const key = idOf(emoji);
          if (!key) continue;
          const url = urlOf(emoji);
          const owner = channelId || channelFromUrl(url);
          if (packLocked) {
            locked[key] = owner;
            if (!subscription) limited.set(key, url);
            continue;
          }
          // 2티어도 열렸다고 분명히 온 때만 쓸 수 있다. 등급별 목록에 없어 등급을 모르는 것도 2티어처럼 본다
          // (등급이 없는 구독자 공통 팩은 빼고).
          const limit = subscription
            ? pack.emojiType !== "SUBSCRIBER_DEFAULT" && !tier1.has(key) && pack.emojiTier2Locked !== false
            : group === "cheatKeyEmojiPacks" && cheatKey !== true;
          if (limit) {
            locked[key] = owner;
            limited.set(key, url);
            continue;
          }
          if (subscription) allowedSubscription.add(key);
          available[key] = url || available[key] || "";
        }
      }
    }
    // 한 곳에서라도 쓸 수 있으면 잠긴 것이 아니다.
    for (const key of Object.keys(available)) {
      delete locked[key];
      limited.delete(key);
      if (!available[key]) delete available[key];
    }
    return { available, locked, limited, allowedSubscription, subscribedChannels };
  }

  // 조회(GET). 잠깐 끊긴 것 때문에 이름으로 바뀌지 않게 한 번 더 시도하고, 그래도 안 되면 null.
  async function getContent(path, retry = true) {
    try {
      const res = await fetch(`${API_CHANNELS}/${path}`, {
        credentials: "include",
        headers: { accept: "application/json" },
      });
      const content = res.ok ? (await res.json())?.content : null;
      if (content && typeof content === "object") return content;
    } catch {}
    if (!retry) return null;
    await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
    return getContent(path, false);
  }

  // 치트키를 쓰는 중인지. 내 정보는 채널마다 물어야 해서 아는 채널로 차례로 묻는다(두 곳까지).
  async function loadCheatKey(channelIds) {
    let result = null;
    for (const id of [...new Set(channelIds.map((value) => String(value || "").toLowerCase()))]
      .filter((value) => HASH_RE.test(value)).slice(0, 2)) {
      const value = (await getContent(`v1.1/channels/${id}/my-info`))?.cheatKey;
      if (value === true) return true;
      if (value === false) result = false;
    }
    return result;
  }

  // 지금 권한을 받는다. 받지 못하면 null(기본 이모티콘만 그림으로 보인다).
  // getChannelId: 치트키를 물을 채널(보고 있는 채널·채팅한 채널). 없으면 내 채널로 묻는다.
  async function load(accountId, getChannelId) {
    const content = await getContent(`v1/channels/${accountId}/emoji-packs`);
    if (!Array.isArray(content?.emojiPacks)) return null;
    let cheatKey = null;
    if (list(content.cheatKeyEmojiPacks).length) {
      const channelId = await Promise.resolve().then(() => getChannelId?.()).catch(() => "");
      cheatKey = await loadCheatKey([channelId, accountId]);
    }
    return read(content, cheatKey);
  }

  // 내 채팅에서 이 이모티콘을 그림으로 보여도 되는지. access 가 없으면(확인 전·실패) 기본 이모티콘만 된다.
  // 팩 응답에 아예 없는 키도 확인되지 않은 것이다(이용이 끝난 팩은 응답에서 통째로 빠질 수 있다).
  function usable(key, url, access) {
    if (access) {
      if (key in access.locked || access.limited.has(key)) return false;
      if (key in access.available || access.allowedSubscription.has(key)) return true;
    }
    return FREE_URL_RE.test(String(url || ""));
  }

  // 저장해 둔 사전 { emojiMap, lockedEmojis } 을 지금 권한에 맞춘 새 사전을 돌려준다(보기 전용, 저장하지 않는다).
  function apply({ emojiMap, lockedEmojis }, access) {
    // 사전에 아직 없는 쓸 수 있는 이모티콘은 팩의 주소로 채운다.
    const map = { ...access?.available, ...emojiMap };
    const locked = { ...access?.locked };
    // 응답에서 빠진 채널의 잠금은 이어 간다. 구독 중인 채널에서 사라진 키는 잠금이 아니라 없어진 이모티콘이다.
    for (const [key, channelId] of Object.entries(lockedEmojis)) {
      if (key in locked || access?.allowedSubscription.has(key) || access?.subscribedChannels.has(channelId)) continue;
      locked[key] = channelId;
    }
    for (const [key, url] of Object.entries(map)) {
      if (usable(key, url, access)) continue;
      delete map[key];
      const channelId = channelFromUrl(url);
      if (access && channelId && !(key in locked) && !access.subscribedChannels.has(channelId)) locked[key] = channelId;
    }
    return { emojiMap: map, lockedEmojis: locked };
  }

  globalThis.CheeseEmojiAccess = Object.freeze({ read, load, usable, apply, channelFromUrl });
})();

// 멀티뷰 채팅 칸의 업적 배지 ID 표시 (MAIN world).
// 치지직 채팅창은 업적 배지(치지직 컵·치스티벌 등)를 이미지로 그리지 않는다. 배지 ID 는
// 채팅 메시지 데이터(profile.streamingProperty.activatedAchievementBadgeIds)에만 있고,
// 배지 모아 챗도 이 ID 로 매핑 표(achievementBadgeMap.js)에서 이미지를 찾는다.
// React 데이터는 격리 월드(multiviewBadgeChat.js)에서 보이지 않으므로, 여기서 채팅 줄에
// 배지 ID 를 속성으로 남기고 격리 월드가 그 속성을 읽는다.
((root) => {
  "use strict";

  const ATTR = "data-cheese-achievement-badge-id";
  // multiviewBadgeChat.js 의 하이라이터와 같은 기준으로 줄을 정한다(같은 요소에 표시).
  const MESSAGE_SELECTOR =
    '[class*="_chatting_message_"], [class*="chatting_message_container"]';
  const ROW_SELECTOR =
    '[class*="live_chatting_list_item"], [class*="vod_chatting_item"], [class*="_item_"]';
  const ID_RE = /^[A-Za-z0-9_.:-]{1,80}$/;

  function reactValue(node, prefix) {
    const key = Object.keys(node).find((name) => name.startsWith(prefix));
    return key ? node[key] : null;
  }

  // 줄 자신의 props 또는 자식 방향 fiber 에서만 찾는다(chatTimestamp.js 와 같다).
  // ⚠ 부모 방향으로 올라가면 이웃 줄·목록 단위의 다른 메시지를 잡을 수 있다.
  function chatMessageOf(element) {
    const direct = reactValue(element, "__reactProps$")?.children?.props?.chatMessage;
    if (direct && typeof direct === "object") return direct;
    let fiber = reactValue(element, "__reactFiber$");
    for (let guard = 0; fiber && guard < 60; guard += 1) {
      const props = fiber.memoizedProps;
      const message = props?.chatMessage || props?.children?.props?.chatMessage;
      if (message && typeof message === "object") return message;
      fiber = fiber.child;
    }
    return null;
  }

  // 배지 모아 챗의 getFirstActivatedAchievementBadgeId 와 같다(첫 번째 활성 배지 하나).
  function achievementBadgeId(chatMessage) {
    let profile = chatMessage?.profile;
    if (typeof profile === "string") {
      try {
        profile = JSON.parse(profile);
      } catch {
        profile = null;
      }
    }
    const ids = profile?.streamingProperty?.activatedAchievementBadgeIds;
    const id = String(Array.isArray(ids) ? ids[0] || "" : "").trim();
    return ID_RE.test(id) ? id : "";
  }

  function stampRow(row) {
    let id = "";
    try {
      id = achievementBadgeId(chatMessageOf(row));
    } catch {}
    if (id) {
      if (row.getAttribute(ATTR) !== id) row.setAttribute(ATTR, id);
    } else if (row.hasAttribute(ATTR)) {
      row.removeAttribute(ATTR);
    }
  }

  function stampWithin(node) {
    if (!(node instanceof Element)) return;
    const messages = node.matches(MESSAGE_SELECTOR)
      ? [node]
      : [...node.querySelectorAll(MESSAGE_SELECTOR)];
    const own = node.closest?.(MESSAGE_SELECTOR);
    if (own) messages.push(own);
    for (const message of messages) {
      const row = message.closest(ROW_SELECTOR);
      if (row) stampRow(row);
    }
  }

  // ── 후원·구독·미션 카드의 보낸 사람 역할(라이브·다시보기 본 페이지, 채팅 팝업) ──
  // 치지직 후원 카드는 닉네임 버튼·역할 배지 그림 없이 그린다(2026-11 실측 _container_120bf_). 배지 채팅 모아보기
  // (격리 월드)가 방장·매니저·운영자·인증 마크 사람의 카드를 모을 수 있게 메시지 데이터의 역할을 줄에 남긴다.
  // 판정은 배지 모아 챗 extractRoleInfo·resolveVerifiedMark 와 같다.
  const ROLE_ATTR = "data-cheese-chat-role";
  const MARK_ATTR = "data-cheese-chat-mark";
  const SPECIAL_SELECTOR = '[class*="_is_donation_"], [class*="_is_subscription_"], [class*="_is_mission_"]';
  const MARK_TYPES = { PARTNER: "partner", CHALLENGER: "challenger", OFFICIAL: "official" };

  function parsedProfile(chatMessage) {
    let profile = chatMessage?.profile;
    if (typeof profile === "string") {
      try {
        profile = JSON.parse(profile);
      } catch {
        profile = null;
      }
    }
    return profile && typeof profile === "object" ? profile : null;
  }

  function senderRole(profile) {
    const code = String(profile?.userRoleCode || "").toLowerCase();
    const badgeUrl = String(profile?.badge?.imageUrl || "");
    if (/operator|admin|staff/.test(code) || badgeUrl.includes("/icon/owner.png")) return "operator";
    if (code.includes("streamer") || code.includes("owner") || code.includes("broadcaster")) return "streamer";
    if (code.includes("manager")) return "manager";
    return "";
  }

  // 인증 마크 종류. ⚠ 예전 다시보기 데이터는 verifiedMark:true 에 종류(verifiedMarkType)가 null 이다(2026-12-21 실측,
  //   15736116 6:20 파트너의 후원·채팅). 치지직은 종류로만 마크를 그려 화면에 마크가 없어 모아보기에서 빠졌다.
  //   확장의 다른 곳(verifiedMark.js 의 kind)처럼 종류 없는 예전 마크는 파트너로 본다(MAIN 이라 그 모듈은 못 쓴다).
  function markOf(type, verified) {
    return MARK_TYPES[String(type || "").toUpperCase()] || (verified === true || verified === "true" ? "partner" : "");
  }
  function senderMark(profile) {
    return markOf(profile?.verifiedMarkType, profile?.verifiedMark);
  }

  function setAttr(row, name, value) {
    if (value) {
      if (row.getAttribute(name) !== value) row.setAttribute(name, value);
    } else if (row.hasAttribute(name)) {
      row.removeAttribute(name);
    }
  }

  // ── 구독권 선물 받는 사람의 역할 ──
  // 구독권 선물(messageTypeCode 12) 데이터에는 받는 사람 해시·닉네임·인증 마크만 있고 역할 값이 없다(2026-12 실측,
  // 다시보기 15203654 2:26:55 익명 선물: 받는 사람은 22초 전에 채팅한 매니저). 그래서 일반 채팅에서 본 사람의 역할을
  // userIdHash 로 이 페이지 안에서만 기억해 두고, 선물 카드 줄에 받는 사람 역할을 남긴다. 저장하지 않는다.
  // ⚠ 이름이 아니라 해시로 찾는다(투명 닉네임 이름은 비교하지 않는다). 받는 사람 채팅을 아직 못 봤으면 빠진다.
  // 역할은 채널마다 다르므로 주소(경로)가 바뀌면 비운다(SPA 로 다른 채널에 가도 이어 쓰지 않는다).
  const RECEIVER_ROLE_ATTR = "data-cheese-chat-receiver-role";
  const ROLE_MEMORY_LIMIT = 3000;
  const roleByUser = new Map(); // userIdHash → "streamer" | "manager" | "operator"
  // 이 페이지에서 투명 닉네임으로 채팅한 사람. 숨은 탭에서 온 구독권 선물의 받는 사람이 여기 있으면 이름을 넘기지 않는다.
  const transparentUsers = new Set();
  let roleMemoryPath = "";
  function roleMemory() {
    const path = String(root.location?.pathname || "");
    if (path !== roleMemoryPath) {
      roleByUser.clear();
      transparentUsers.clear();
      roleMemoryPath = path;
    }
    return roleByUser;
  }

  function senderHash(chatMessage, profile) {
    const hash = String(
      chatMessage?.userIdHash || chatMessage?.user?.userIdHash || profile?.userIdHash || chatMessage?.uid || "",
    ).trim().toLowerCase();
    return hash && hash !== "anonymous" ? hash.slice(0, 80) : "";
  }

  function parsedExtras(chatMessage) {
    let extras = chatMessage?.extras;
    if (typeof extras === "string") {
      try {
        extras = JSON.parse(extras);
      } catch {
        extras = null;
      }
    }
    return extras && typeof extras === "object" ? extras : null;
  }

  function receiverHash(chatMessage) {
    const hash = String(parsedExtras(chatMessage)?.receiverUserIdHash || "").trim().toLowerCase();
    return hash && hash !== "anonymous" ? hash.slice(0, 80) : "";
  }

  // 치지직이 이름을 투명하게 그리는 사람인가. 방장·매니저처럼 정해진 색(title.color)이 있으면 그 색으로 그려 투명하지 않다.
  function isTransparentProfile(profile) {
    return String(profile?.streamingProperty?.nicknameColor?.colorCode || "").toUpperCase() === "SS001" &&
      !profile?.title?.color;
  }

  // 채팅 한 줄의 보낸 사람 역할을 기억한다. 프로필이 있는데 역할이 없으면(역할이 풀림) 지운다.
  function rememberRole(chatMessage) {
    const profile = parsedProfile(chatMessage);
    if (!profile) return;
    const hash = senderHash(chatMessage, profile);
    if (!hash) return;
    const memory = roleMemory();
    const role = senderRole(profile);
    transparentUsers.delete(hash);
    if (isTransparentProfile(profile)) {
      transparentUsers.add(hash);
      while (transparentUsers.size > ROLE_MEMORY_LIMIT) transparentUsers.delete(transparentUsers.values().next().value);
    }
    memory.delete(hash);
    if (!role) return;
    memory.set(hash, role);
    while (memory.size > ROLE_MEMORY_LIMIT) memory.delete(memory.keys().next().value);
  }

  function receiverRole(chatMessage) {
    const hash = receiverHash(chatMessage);
    return hash ? roleMemory().get(hash) || "" : "";
  }

  // 구독권 선물 받는 사람의 인증 마크(데이터). 새 데이터는 카드에 마크 그림이 있지만, 예전 데이터(receiverVerifiedMark 만)는
  // 치지직이 그리지 않아 데이터로 남긴다(같은 15736116 6:20:31 일반 시청자가 파트너에게 준 선물).
  const RECEIVER_MARK_ATTR = "data-cheese-chat-receiver-mark";
  function receiverMark(chatMessage) {
    const extras = parsedExtras(chatMessage);
    return extras ? markOf(extras.receiverVerifiedMarkType, extras.receiverVerifiedMark) : "";
  }

  function stampSpecialRow(row) {
    let message = null;
    try {
      message = chatMessageOf(row);
    } catch {}
    const profile = parsedProfile(message);
    rememberRole(message);
    setAttr(row, ROLE_ATTR, senderRole(profile));
    setAttr(row, MARK_ATTR, senderMark(profile));
    setAttr(row, RECEIVER_ROLE_ATTR, receiverRole(message));
    setAttr(row, RECEIVER_MARK_ATTR, receiverMark(message));
  }

  function stampSpecialWithin(node) {
    if (!(node instanceof Element)) return;
    const cards = node.matches(SPECIAL_SELECTOR) ? [node] : [...node.querySelectorAll(SPECIAL_SELECTOR)];
    for (const card of cards) {
      const row = card.closest(ROW_SELECTOR);
      // 모아보기 패널 안 사본(React 데이터 없음)은 건너뛴다.
      if (row && !row.closest(".cheese-mv-badge-chat-popover")) stampSpecialRow(row);
    }
  }

  // ── 다시보기 채팅 줄의 재생 시점(playerMessageTime, ms) ──
  // 배지 채팅 모아보기가 다시보기에서 채팅을 모을 때 '지금 영상 위치'가 아니라 그 채팅의 재생 시점으로 시간을 쓰고
  // 순서대로 끼워 넣는다. 채팅창을 위로 스크롤해 지난 채팅이 불려 와도 제자리에 들어간다(2026-11 실측: 다시보기
  // chatMessage 에 playerMessageTime 이 있다).
  const PLAY_ATTR = "data-cheese-chat-play-ms";
  function readMessage(row) {
    try {
      return chatMessageOf(row);
    } catch {
      return null;
    }
  }
  function stampPlayTime(row, message = readMessage(row)) {
    const ms = Number(message?.playerMessageTime);
    const value = Number.isFinite(ms) && ms >= 0 ? String(Math.round(ms)) : "";
    setAttr(row, PLAY_ATTR, value);
    stampMessageKey(row, message);
  }
  // node 안팎의 채팅 줄(일반 채팅·후원 카드). 우리 모아보기 패널 안 사본은 뺀다.
  function chatRowsWithin(node) {
    const element = node instanceof Element ? node : node?.parentElement;
    const rows = new Set();
    if (!element) return rows;
    const own = element.closest(MESSAGE_SELECTOR)?.closest(ROW_SELECTOR);
    if (own) rows.add(own);
    if (element.matches(ROW_SELECTOR) && element.querySelector(MESSAGE_SELECTOR)) rows.add(element);
    element.querySelectorAll(MESSAGE_SELECTOR).forEach((message) => {
      const row = message.closest(ROW_SELECTOR);
      if (row) rows.add(row);
    });
    // ⚠ 후원·구독·구독권 선물 카드는 채팅 메시지 칸(_chatting_message_)이 없다. 예전에는 이 카드에 재생 시점을
    //   달지 않아 모아보기가 지금 영상 위치로 어림했고, 채팅창보다 뒤에 놓였다(실측: 구독권 선물 1452.5초가
    //   1462.6초 채팅 뒤로 감).
    const ownCard = element.closest(SPECIAL_SELECTOR)?.closest(ROW_SELECTOR);
    if (ownCard) rows.add(ownCard);
    if (element.matches(ROW_SELECTOR) && element.querySelector(SPECIAL_SELECTOR)) rows.add(element);
    element.querySelectorAll(SPECIAL_SELECTOR).forEach((card) => {
      const row = card.closest(ROW_SELECTOR);
      if (row) rows.add(row);
    });
    rows.forEach((row) => {
      if (row.closest(".cheese-mv-badge-chat-popover")) rows.delete(row);
    });
    return rows;
  }
  // 줄마다 메시지 데이터를 한 번 읽어 보낸 사람 역할을 기억하고 표식을 단다. 인증 마크도 남긴다: 종류 없는 예전 마크는
  // 화면에 그림이 없어(senderMark 참고) 일반 채팅도 데이터로만 알 수 있다.
  function stampRowsWithin(node, stamp) {
    chatRowsWithin(node).forEach((row) => {
      const message = readMessage(row);
      rememberRole(message);
      if (message) setAttr(row, MARK_ATTR, senderMark(parsedProfile(message)));
      stamp(row, message);
    });
  }
  // 다른 것 안에 든 요소는 뺀다(바깥 것을 훑을 때 함께 본다).
  function outermost(nodes) {
    return [...nodes].filter((node) => {
      for (let up = node.parentNode; up; up = up.parentNode) if (nodes.has(up)) return false;
      return true;
    });
  }
  function stampPlayWithin(node) {
    stampRowsWithin(node, stampPlayTime);
  }

  // ── 라이브 채팅 줄의 메시지 시각(chatMessage.time, ms) ──
  // 라이브 채팅창을 위로 스크롤하면 치지직이 지난 채팅을 불러와 그리고, 아래로 내리면 지웠다가 다시 올리면 같은 채팅을
  // 새 요소로 또 그린다(2026-11-30 실측: 13줄 ↔ 50줄). 배지 채팅 모아보기가 같은 채팅을 알아보고 시각 순서로
  // 넣을 수 있게 메시지 시각을 줄에 남긴다(실측: 라이브·끝난 방송 chatMessage 에 time·user·key 가 있다).
  const MSG_TIME_ATTR = "data-cheese-chat-msg-ms";
  // 같은 채팅인지 가리는 값: 시각 + 보낸 사람. 치지직 관리자도 이 둘로 같은 채팅을 가린다(번들 isSameMessage).
  // 숨은 탭에서 소켓 데이터로 모은 채팅과 돌아온 뒤 그려진 줄을 하나로 합칠 때 쓴다. 해시는 그대로 두지 않고 줄인다.
  const MSG_KEY_ATTR = "data-cheese-chat-msg-key";
  function messageKey(ms, user) {
    const text = String(user || "").toLowerCase();
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i += 1) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
    return `${Math.round(ms)}-${(hash >>> 0).toString(36)}`;
  }
  function stampMessageTime(row, message = readMessage(row)) {
    const ms = Number(message?.time ?? message?.msgTime ?? message?.messageTime);
    const known = Number.isFinite(ms) && ms > 0;
    setAttr(row, MSG_TIME_ATTR, known ? String(Math.round(ms)) : "");
    stampMessageKey(row, message);
  }
  // 같은 채팅 표식(라이브·다시보기 공용).
  function stampMessageKey(row, message) {
    const ms = Number(message?.time);
    setAttr(row, MSG_KEY_ATTR, Number.isFinite(ms) && ms > 0 ? messageKey(ms, typeof message.user === "string"
      ? message.user : message.uid || senderHash(message, parsedProfile(message))) : "");
  }
  function stampMessageTimeWithin(node) {
    stampRowsWithin(node, stampMessageTime);
  }

  // ── 숨은 탭에서 온 배지 채팅(소켓 데이터) ──
  // 치지직은 탭이 숨으면 채팅 줄을 그리지 않는다(관리자 visibility false). 그동안의 채팅은 commentBlock.js 가 소켓
  // 메시지에서 넘기고, 여기서 모아보기에 쓸 값만 골라 바꾼다. 방장·매니저·운영자·인증 마크가 보낸 것과, 그런 사람이
  // 받은 구독권 선물만 돌려준다(줄에서 읽을 때와 같은 기준).
  const FEED_BADGES_MAX = 9; // 치지직도 닉네임 앞 배지를 9개까지 그린다
  const httpsUrl = (value) => (/^https:\/\//i.test(String(value || "")) ? String(value) : "");

  // 닉네임 앞 배지: 치지직이 그리는 순서 그대로(번들: 역할 → 후원 순위 → 구독 → 피버타임 → 시청자 배지).
  function feedBadges(profile) {
    const property = profile?.streamingProperty || {};
    const list = [];
    const add = (badge, title) => {
      const src = httpsUrl(badge?.imageUrl);
      if (src) list.push({ src, alt: String(title ?? badge?.title ?? "") });
    };
    add(profile?.badge, profile?.title?.name || "");
    add(property.realTimeDonationRanking?.badge);
    add(property.subscription?.badge, "");
    (Array.isArray(property.fevertimeLeaderBadges) ? property.fevertimeLeaderBadges : []).forEach((badge) => add(badge));
    if (Array.isArray(profile?.viewerBadges)) {
      const viewer = profile.viewerBadges.filter((entry) => entry?.badge);
      (viewer.length && "activatedV2" in viewer[0] ? viewer.filter((entry) => entry.activatedV2) : viewer)
        .sort((a, b) => a.badge.scope === b.badge.scope
          ? (a.order || 0) - (b.order || 0)
          : a.badge.scope === "CHANNEL" ? -1 : 1)
        .forEach((entry) => add(entry.badge));
    } else if (Array.isArray(profile?.activityBadges)) {
      profile.activityBadges.filter((badge) => badge?.activated).forEach((badge) => add(badge));
    }
    return list.slice(0, FEED_BADGES_MAX);
  }

  // 본문의 {:이름:} 을 이모티콘 그림으로 나눈다. 그림을 모르는 표시는 치지직처럼 글자로 둔다.
  function feedParts(text, emojis) {
    const parts = [];
    let last = 0;
    for (const match of text.matchAll(/\{:(\w+):\}/g)) {
      const url = httpsUrl(emojis?.[match[1]]);
      if (!url) continue;
      if (match.index > last) parts.push({ t: text.slice(last, match.index) });
      parts.push({ e: `${url.split("?")[0]}?type=f60_60` });
      last = match.index + match[0].length;
    }
    if (last < text.length) parts.push({ t: text.slice(last) });
    return parts;
  }

  // 후원(10)·구독(11)·구독권 선물(12). 치지직이 카드로 그리지 않는 종류(영상 후원 등)는 null.
  function feedSpecial(type, extras) {
    const amount = Math.max(0, Number(extras.payAmount) || 0);
    if (type === 10) {
      switch (String(extras.donationType || "")) {
        case "CHAT":
          return { kind: "donation", amount, days: Math.max(0, Number(extras.continuousDonationDays) || 0) };
        case "PARTY":
          return { kind: "party", amount, name: String(extras.partyName || "").slice(0, 80) };
        case "MISSION":
          return { kind: "mission", amount, seconds: Math.max(0, Number(extras.durationTime) || 0) };
        case "MISSION_PARTICIPATION":
          return { kind: "missionAdd", amount };
        default:
          return null;
      }
    }
    if (type === 11) {
      return { kind: "subscription", month: Math.max(0, Number(extras.month) || 0), tier: Number(extras.tierNo) || 0 };
    }
    const tierName = String(extras.giftTierName || "").slice(0, 40);
    if (extras.giftType === "SUBSCRIPTION_GIFT") {
      return { kind: "channelGift", tierName, tier: Number(extras.giftTierNo) || 0, quantity: Math.max(1, Number(extras.quantity) || 1) };
    }
    return { kind: "gift", tierName, to: String(extras.receiverNickname || "").trim().slice(0, 80) };
  }

  // 소켓 메시지 하나(cmd 93101·93102 의 msgTime 꼴, 15101 의 messageTime 꼴)나 다시보기 채팅 API 의 채팅 하나 → 모아보기에 넘길 값. 모으지 않으면 null.
  function feedItem(raw) {
    const ms = Number(raw?.msgTime ?? raw?.messageTime);
    const type = Number(raw?.msgTypeCode ?? raw?.messageTypeCode) || 1;
    if (!(ms > 0) || ![1, 10, 11, 12].includes(type)) return null;
    const uid = String(raw.uid ?? raw.userId ?? raw.userIdHash ?? "");
    let profile = parsedProfile(raw);
    let extras = type === 1 ? null : parsedExtras(raw) || {};
    // 익명: 치지직은 프로필이 실려 와도 '익명의 후원자'로 바꿔 그린다. 프로필을 쓰지 않는다.
    const anonymous = type === 10
      ? extras.isAnonymous === true || uid === "anonymous"
      : type === 12 && ((extras.giftType === "SUBSCRIPTION_GIFT" && "anonymousToken" in extras) || !profile);
    if (anonymous) profile = null;
    // 구독권 선물 받는 사람의 역할을 알 수 있게, 모으지 않는 채팅도 보낸 사람 역할은 기억한다.
    rememberRole({ uid, profile });
    // 가려진 메시지(블라인드·클린봇·삭제)는 넘기지 않는다.
    if (String(raw.msgStatusType ?? raw.messageStatusType ?? "NORMAL") !== "NORMAL") return null;
    const role = senderRole(profile);
    const mark = senderMark(profile);
    const special = type === 1 ? null : feedSpecial(type, extras);
    if (type !== 1 && !special) return null;
    const gift = special?.kind === "gift" ? { profile: null, extras } : null;
    const toRole = gift ? receiverRole(gift) : "";
    const toMark = gift ? receiverMark(gift) : "";
    if (!role && !mark && !toRole && !toMark) return null;
    if (!profile && !anonymous) return null;
    if (gift) {
      Object.assign(special, { toRole, toMark });
      // 받는 사람이 투명 닉네임이면 이름을 넘기지 않는다.
      if (transparentUsers.has(receiverHash(gift))) Object.assign(special, { to: "", toTransparent: true });
    }
    extras ||= parsedExtras(raw) || {};
    const transparent = isTransparentProfile(profile);
    return {
      key: messageKey(ms, uid),
      ms: Math.round(ms),
      // 다시보기: 그 채팅의 재생 시점(ms)
      ...(Number.isFinite(raw.playerMessageTime) ? { play: raw.playerMessageTime } : {}),
      role,
      mark,
      anonymous,
      transparent,
      // 투명 닉네임: 역할·인증 마크가 있는 사람은 그려진 줄에서 읽을 때와 같이 실제 이름을 쓴다(2026-12-24 사용자 결정).
      //   배지 없는 사람(받는 사람 때문에 모은 구독권 선물의 보낸 사람)은 이름을 넘기지 않는다.
      nick: anonymous || (transparent && !role && !mark) ? "" : String(profile.nickname || "").slice(0, 80),
      color: /^#[0-9a-f]{3,8}$/i.test(String(profile?.title?.color || "")) ? profile.title.color : "",
      badges: feedBadges(profile),
      achievement: achievementBadgeId({ profile }),
      parts: feedParts(String(raw.msg ?? raw.content ?? "").slice(0, 700), extras.emojis),
      special,
    };
  }

  // 지금 채팅창의 치지직 관리자에서 읽는 값: 채팅방·채널과 치지직에서 차단한 사람. 읽기만 하고 함수는 부르지 않는다.
  // 관리자는 #aside-chatting 을 그리는 컴포넌트의 훅에서 모양으로 찾는다(chatRecovery.js 와 같다). 못 찾으면 null.
  // again: 기억해 둔 관리자를 쓰지 않고 다시 찾는다(같은 채팅창에서 관리자가 바뀐 때).
  const chatManagers = new WeakMap(); // aside → 관리자
  function chatManagerOf(aside, isManager, again = false) {
    if (!aside?.isConnected) return null;
    const known = again ? null : chatManagers.get(aside);
    if (known) return known;
    let fiber = reactValue(aside, "__reactFiber$");
    for (let depth = 0; fiber && depth < 12; depth += 1, fiber = fiber.return) {
      for (let hook = fiber.memoizedState, i = 0; hook && i < 600; hook = hook.next, i += 1) {
        const value = hook.memoizedState;
        if (!value || typeof value !== "object" || !Array.isArray(value.messageList) || !isManager(value)) continue;
        chatManagers.set(aside, value);
        return value;
      }
    }
    return null;
  }
  // 방장·매니저에게는 치지직도 차단한 사람의 채팅을 그대로 보여 준다(번들 messageFilter, 라이브·다시보기 같음).
  const blockedUsersOf = (manager) =>
    !manager.hasAuthority && manager.blockUserIdHashSet instanceof Set ? manager.blockUserIdHashSet : null;
  function liveChatInfo(again = false) {
    const manager = chatManagerOf(root.document?.getElementById?.("aside-chatting"),
      (value) => typeof value.isSameConfig === "function" && typeof value.connect === "function", again);
    if (!manager) return null;
    return {
      cid: String(manager.config?.chatChannelId || ""),
      channelId: String(manager.config?.streamingChannelId || "").toLowerCase(),
      blocked: blockedUsersOf(manager),
    };
  }
  // 다시보기에서 치지직으로 차단한 사람. 못 찾으면 null.
  function vodBlockedUsers() {
    const manager = chatManagerOf(root.document?.getElementById?.("vod-aside"),
      (value) => typeof value.updatePlayerCurrentTime === "function");
    return manager ? blockedUsersOf(manager) : null;
  }

  const api = { ATTR, ROLE_ATTR, MSG_KEY_ATTR, messageKey, feedItem, liveChatInfo, vodBlockedUsers, MARK_ATTR, RECEIVER_ROLE_ATTR, RECEIVER_MARK_ATTR, PLAY_ATTR, MSG_TIME_ATTR, stampPlayTime, stampMessageTime,
    achievementBadgeId, chatMessageOf, stampRow, senderRole, senderMark, stampSpecialRow, rememberRole, receiverRole, receiverMark,
    stampPlayWithin, stampMessageTimeWithin, stampSpecialWithin };
  root.CheeseMultiviewAchievementBridge = api;
  if (typeof module === "object" && module.exports) module.exports = api;

  const win = root.window;
  if (!win || win.location?.origin !== "https://chzzk.naver.com") return;
  // 맨 위 창(라이브·다시보기·채팅 팝업): 채팅창이 생길 때마다 붙어 후원 카드에 역할을 남긴다. 페이지는 SPA 라
  // 1초마다 채팅창(aside)을 찾고, 붙은 채팅창의 추가 줄만 본다(문서 전체를 지켜보지 않는다).
  if (win === win.top) {
    const watched = new WeakSet();
    // ⚠ 채팅 줄(보낸 사람 역할 기억)을 먼저 보고 선물 카드에 받는 사람 역할을 단다.
    // ⚠ 예전에는 변경 하나마다 바뀐 칸(대개 목록 전체)을 훑어, 줄 200개가 한꺼번에 바뀌면 200줄을 200번 읽었다
    //   (실측: 다시보기에서 다른 탭에 있다 돌아온 뒤 최대 176ms). 한 묶음에서 같은 칸은 한 번만 본다.
    const observer = new win.MutationObserver((mutations) => {
      const vod = new Set();
      const live = new Set();
      const added = new Set();
      for (const mutation of mutations) {
        const target = mutation.target;
        // 다시보기 채팅: 줄이 새로 그려지거나 안 내용이 바뀌면(같은 줄에 다른 채팅) 재생 시점을 다시 단다.
        const inVod = target.closest?.("aside#vod-aside");
        // 라이브: 새로 그려진 줄에 메시지 시각.
        const inLive = !inVod && target.closest?.("aside#aside-chatting");
        if (inVod) vod.add(target);
        mutation.addedNodes.forEach((node) => {
          if (inVod) vod.add(node);
          else if (inLive) live.add(node);
          added.add(node);
        });
      }
      outermost(vod).forEach(stampPlayWithin);
      outermost(live).forEach(stampMessageTimeWithin);
      outermost(added).forEach(stampSpecialWithin);
    });
    const attach = () => {
      win.document.querySelectorAll("aside#aside-chatting, aside#vod-aside").forEach((aside) => {
        if (watched.has(aside)) return;
        watched.add(aside);
        observer.observe(aside, { childList: true, subtree: true });
        if (aside.id === "vod-aside") stampPlayWithin(aside);
        else stampMessageTimeWithin(aside);
        stampSpecialWithin(aside);
      });
    };
    attach();
    const timer = win.setInterval(attach, 1000);
    win.addEventListener("pagehide", () => {
      win.clearInterval(timer);
      observer.disconnect();
    }, { once: true });
    return;
  }
  // 멀티뷰 칸 설정. 치지직 페이지 위 멀티뷰는 같은 탭·같은 출처의 sessionStorage 에 칸 주소
  // 키로 넘긴다(⚠ window.name 은 치지직 스크립트가 비운다). 예전 방식(iframe 이름·주소 쿼리)도 읽는다.
  function multiviewFrameParams() {
    const params = new URLSearchParams(win.location.search);
    if (win.top === win) return params;
    const apply = (raw) => {
      if (typeof raw !== "string" || !raw) return;
      const data = JSON.parse(raw);
      for (const [key, value] of Object.entries(data || {})) {
        if (key.startsWith("cheeseMulti") && typeof value === "string") params.set(key, value);
      }
    };
    try {
      const name = String(win.name || "");
      if (name.startsWith("cheese-multiview:")) apply(name.slice("cheese-multiview:".length));
    } catch {}
    try {
      apply(win.sessionStorage.getItem(
        "cheese-multiview-frame:" + win.location.pathname.replace(/\/+$/, "")));
    } catch {}
    return params;
  }
  const params = multiviewFrameParams();
  if (
    params.get("cheeseMultiChat") !== "1" ||
    !/^\/live\/[0-9a-f]{32}\/chat\/?$/i.test(win.location.pathname)
  )
    return;

  // 하이라이터는 다음 애니메이션 프레임에 줄을 읽는다. 이 콜백은 그보다 먼저 돌아
  // 대부분 캡처 전에 표시된다. 늦으면 하이라이터가 속성 변화를 보고 다시 읽는다.
  // 멀티뷰 라이브 채팅 칸도 본 페이지처럼 후원·구독 카드에 보낸 사람·받는 사람 역할을 단다(채팅 줄을 먼저 본다).
  const observer = new win.MutationObserver((mutations) => {
    for (const mutation of mutations) {
      mutation.addedNodes.forEach(stampWithin);
      mutation.addedNodes.forEach(stampMessageTimeWithin);
      mutation.addedNodes.forEach(stampSpecialWithin);
    }
  });
  const start = () => {
    const target = win.document.body || win.document.documentElement;
    if (!target) return;
    observer.observe(target, { childList: true, subtree: true });
    stampWithin(target);
    stampMessageTimeWithin(target);
    stampSpecialWithin(target);
  };
  if (win.document.body) start();
  else win.addEventListener("DOMContentLoaded", start, { once: true });
  win.addEventListener("pagehide", () => observer.disconnect(), { once: true });
})(typeof globalThis !== "undefined" ? globalThis : this);

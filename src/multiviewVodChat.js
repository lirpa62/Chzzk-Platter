// 멀티뷰에서 선택한 다시보기의 재생 시점 채팅을 페이지 단위로 가져온다.
(() => {
  "use strict";

  const PAGE_SIZE = 50;
  const LOOKAHEAD_MS = 12000;
  const SEEK_HISTORY_MS = 90000;
  const MAX_BUFFER_MESSAGES = 2000;
  const MAX_PAGES_PER_PUMP = 2;
  const MAX_MESSAGE_TEXT_LENGTH = 2000;
  const MAX_NICKNAME_LENGTH = 100;
  const MAX_BADGES = 12;
  const MAX_FALLBACK_COLOR_VIDEOS = 6;
  const MAX_ROLE_MEMORY = 3000; // 구독권 선물 받는 사람 역할을 찾을 보낸 사람 역할 기억(영상 하나)
  const TRANSPARENT_NICKNAME = "투명 닉네임";
  const DEFAULT_NICKNAME_COLORS = Object.freeze([
    "#2269d0", "#4659cf", "#842eaa", "#5ca314", "#b44ba2",
    "#b44ba2", "#6433c2", "#2a9b12", "#0b9f82", "#9836b8",
    "#de355c", "#10a391", "#e84e2d", "#d73181", "#219fc7",
  ]);
  const SAFE_IMAGE_URL = /^https:\/\/(?:[a-z0-9-]+\.)*(?:pstatic\.net|naver\.com|navercdn\.com)\//i;
  const nicknameColorCodes = new Map();
  let nicknameColorCodeRevision = 0;
  const ROLE_BADGE_URLS = Object.freeze({
    streamer: "https://ssl.pstatic.net/static/nng/glive/icon/streamer.png",
    manager: "https://ssl.pstatic.net/static/nng/glive/icon/manager.png",
    operator: "https://ssl.pstatic.net/static/nng/glive/icon/owner.png",
    partner: "https://ssl.pstatic.net/static/nng/glive/image/icon_partner_mark.png",
  });
  const ACHIEVEMENT_BADGE_URLS = globalThis.CheeseAchievementBadgeMap || {};

  function parseObject(value) {
    if (value && typeof value === "object" && !Array.isArray(value)) return value;
    if (typeof value !== "string" || !value) return {};
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? parsed
        : {};
    } catch {
      return {};
    }
  }

  function safeImageUrl(value) {
    const url = String(value || "").trim();
    return SAFE_IMAGE_URL.test(url) ? url : "";
  }

  function collectBadges({ profile, user, userProfile, message, extras, streamingProperty, role }) {
    const seen = new Set();
    const badges = [];
    let beforeCount = 0;
    let afterCount = 0;
    const add = (candidate, label, position = "before") => {
      if (!candidate) return;
      const data = typeof candidate === "string" ? { imageUrl: candidate } : candidate;
      if (typeof data !== "object") return;
      const nested = data.badge && typeof data.badge === "object" ? data.badge : data;
      const url = safeImageUrl(
        nested.imageUrl || nested.badgeImageUrl || nested.iconUrl || nested.url || nested.image,
      );
      const positionCount = position === "after" ? afterCount : beforeCount;
      const positionLimit = position === "after" ? MAX_BADGES : MAX_BADGES - 2;
      if (!url || seen.has(url) || badges.length >= MAX_BADGES || positionCount >= positionLimit) return;
      seen.add(url);
      if (position === "after") afterCount += 1;
      else beforeCount += 1;
      badges.push({
        url,
        position,
        label: String(label || nested.name || nested.badgeName || nested.title || nested.badgeId || "채팅 배지")
          .trim().slice(0, 40),
      });
    };
    const roleBadge = profile.badge || userProfile.badge || user.badge || message.badge;
    if (role) {
      add(roleBadge || ROLE_BADGE_URLS[role], role === "streamer" ? "방장" :
        role === "manager" ? "매니저" : role === "operator" ? "치지직 운영자" : "역할 배지");
    } else add(roleBadge, "역할 배지");
    // 활동 배지(activityBadges·activityBadge)는 닉네임 앞 배지에 넣지 않는다.
    add(streamingProperty.subscription?.badge || profile.subscription?.badge || profile.subscriptionBadge,
      "구독 배지");
    for (const badge of [
      ...(Array.isArray(profile.viewerBadges) ? profile.viewerBadges : []),
      ...(Array.isArray(userProfile.viewerBadges) ? userProfile.viewerBadges : []),
      ...(Array.isArray(user.viewerBadges) ? user.viewerBadges : []),
    ]) add(badge, badge?.badge?.badgeId || "시청자 배지");
    for (const badge of [
      ...(Array.isArray(profile.badges) ? profile.badges : []),
      ...(Array.isArray(userProfile.badges) ? userProfile.badges : []),
      ...(Array.isArray(user.badges) ? user.badges : []),
      ...(Array.isArray(message.badges) ? message.badges : []),
      ...(Array.isArray(extras.badges) ? extras.badges : []),
    ]) add(badge, badge?.name || badge?.badgeName || "채팅 배지");

    // 인증 마크(파트너·챌린저)는 CheeseVerifiedMark 가 종류를 정한다.
    const markKind = CheeseVerifiedMark.kind(profile, userProfile, user, message);
    if (markKind) add(CheeseVerifiedMark.icon(markKind), CheeseVerifiedMark.label(markKind), "after");
    // 업적 배지는 활성화된 것 중 첫 번째 하나만 보여 준다(치지직·배지 모아 챗과 같다:
    // streamingProperty.activatedAchievementBadgeIds[0]). 첫 번째가 매핑 표에 없으면
    // 다음 것으로 넘어가지 않는다.
    // ⚠ 예전에는 활성화된 배지를 전부 붙여 닉네임 뒤에 여러 개가 보였다.
    const achievementId = String([
      streamingProperty.activatedAchievementBadgeIds,
      profile.activatedAchievementBadgeIds,
      userProfile.activatedAchievementBadgeIds,
      user.activatedAchievementBadgeIds,
      message.activatedAchievementBadgeIds,
    ].find((ids) => Array.isArray(ids) && ids.length)?.[0] || "").trim();
    if (achievementId) {
      const achievementUrl = ACHIEVEMENT_BADGE_URLS[achievementId] ||
        ACHIEVEMENT_BADGE_URLS[achievementId.toLowerCase()];
      if (achievementUrl) add(achievementUrl, "업적 배지", "after");
    }
    return badges;
  }

  function normalizeColorValue(value) {
    if (Array.isArray(value) && value.length >= 3) {
      value = { r: value[0], g: value[1], b: value[2] };
    }
    if (value && typeof value === "object") {
      const channels = [value.r ?? value.red ?? value.R, value.g ?? value.green ?? value.G,
        value.b ?? value.blue ?? value.B].map(Number);
      if (channels.every((channel) => Number.isInteger(channel) && channel >= 0 && channel <= 255))
        return `rgb(${channels.join(", ")})`;
      return "";
    }
    const raw = String(value || "").trim();
    if (!raw || raw.toUpperCase() === "CC000") return "";
    const color = raw.startsWith("#") ? raw : `#${raw}`;
    if (/^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(color)) return color;
    const rgb = raw.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(0|1|0?\.\d+))?\s*\)$/i);
    if (!rgb || rgb.slice(1, 4).some((part) => Number(part) > 255)) return "";
    const channels = rgb.slice(1, 4).map(Number).join(", ");
    return rgb[4] === undefined
      ? `rgb(${channels})`
      : `rgba(${channels}, ${Number(rgb[4])})`;
  }

  function setNicknameColorCodes(payload) {
    const next = new Map();
    const visited = new Set();
    const codeKeys = ["code", "colorCodeId", "nicknameColorCode", "id", "key", "colorCode"];
    const colorKeys = ["hexColor", "colorHexCode", "hexColorCode", "colorCodeHex",
      "colorCodeValue", "colorHex", "colorValue", "color", "hex", "rgb", "rgbColor",
      "colorRgb", "cssColor", "value"];
    const gradientDirections = {
      RIGHT: "to right",
      LEFT: "to left",
      TOP: "to top",
      BOTTOM: "to bottom",
      TOP_RIGHT: "to top right",
      TOP_LEFT: "to top left",
      BOTTOM_RIGHT: "to bottom right",
      BOTTOM_LEFT: "to bottom left",
    };
    const colorRecord = (value) => {
      const light = normalizeColorValue(value?.lightRgbValue);
      const dark = normalizeColorValue(value?.darkRgbValue);
      const effectType = String(value?.effectType || "").trim().toUpperCase();
      const effectValue = parseObject(value?.effectValue);
      const direction = gradientDirections[String(effectValue.direction || "RIGHT").toUpperCase()];
      if (light || dark) return {
        light: light || dark,
        dark: dark || light,
        effectType,
        lightBackground: normalizeColorValue(effectValue.lightRgbBackgroundValue),
        darkBackground: normalizeColorValue(effectValue.darkRgbBackgroundValue),
        lightEnd: normalizeColorValue(effectValue.lightRgbEndValue),
        darkEnd: normalizeColorValue(effectValue.darkRgbEndValue),
        direction: direction || "to right",
      };
      for (const key of colorKeys) {
        const color = normalizeColorValue(value?.[key]);
        if (color) return { light: color, dark: color, effectType: "" };
      }
      const colorCodeValue = normalizeColorValue(value?.colorCode);
      if (colorCodeValue) return { light: colorCodeValue, dark: colorCodeValue, effectType: "" };
      const color = normalizeColorValue(value);
      return color ? { light: color, dark: color, effectType: "" } : null;
    };
    const visit = (value, depth = 0, fallbackCode = "") => {
      if (!value || typeof value !== "object" || depth > 6 || visited.has(value)) return;
      visited.add(value);
      if (Array.isArray(value)) {
        const arrayColor = fallbackCode ? normalizeColorValue(value) : "";
        if (arrayColor) next.set(fallbackCode.toUpperCase(), {
          light: arrayColor, dark: arrayColor, effectType: "",
        });
        else for (const item of value.slice(0, 500)) visit(item, depth + 1, fallbackCode);
        return;
      }
      let code = fallbackCode;
      for (const key of codeKeys) {
        if ((typeof value[key] === "string" && value[key].trim()) ||
            (typeof value[key] === "number" && Number.isSafeInteger(value[key]))) {
          code = String(value[key]).trim();
          break;
        }
      }
      const colors = colorRecord(value);
      if (code && colors) next.set(code.toUpperCase(), colors);
      for (const [key, item] of Object.entries(value)) {
        if (key.toLowerCase() === "effectvalue") continue;
        if (typeof item === "string") {
          const mapped = normalizeColorValue(item);
          if (mapped && key.trim())
            next.set(key.trim().toUpperCase(), { light: mapped, dark: mapped, effectType: "" });
        } else {
          const structuralKey = ["content", "data", "items", "codes", "codelist", "list", "nicknamecolorcodes"]
            .includes(key.toLowerCase());
          visit(item, depth + 1, structuralKey ? "" : key);
        }
      }
    };
    visit(payload);
    if (!next.size) return false;
    nicknameColorCodes.clear();
    for (const [code, color] of next) nicknameColorCodes.set(code, color);
    nicknameColorCodeRevision += 1;
    return true;
  }

  function resolveNicknameColor(value, theme = "light") {
    const raw = String(value || "").trim();
    if (!raw || raw.toUpperCase() === "CC000") return "";
    const direct = normalizeColorValue(raw);
    if (direct) return direct;
    const mapped = nicknameColorCodes.get(raw.toUpperCase());
    if (typeof mapped === "string") return mapped;
    if (!mapped) return "";
    return theme === "dark" ? mapped.dark || mapped.light || "" : mapped.light || mapped.dark || "";
  }

  function resolveNicknameStyle(value, theme = "light") {
    const raw = String(value || "").trim();
    if (!raw || raw.toUpperCase() === "CC000") return "";
    const direct = normalizeColorValue(raw);
    if (direct) return `color:${direct};`;
    const mapped = nicknameColorCodes.get(raw.toUpperCase());
    if (!mapped) return "";
    const dark = theme === "dark";
    const color = dark ? mapped.dark || mapped.light : mapped.light || mapped.dark;
    if (!color) return "";
    if (mapped.effectType === "HIGHLIGHT") {
      const background = dark ? mapped.darkBackground : mapped.lightBackground;
      return `color:${color};${background ? `background-color:${background};border-radius:3px;padding:0 2px;` : ""}`;
    }
    if (mapped.effectType === "GRADATION") {
      const end = dark ? mapped.darkEnd || mapped.lightEnd : mapped.lightEnd || mapped.darkEnd;
      if (end) return `background-image:linear-gradient(${mapped.direction}, ${color}, ${end});background-clip:text;-webkit-background-clip:text;color:transparent;-webkit-text-fill-color:transparent;`;
    }
    return `color:${color};`;
  }

  function getNicknameColorCode(...sources) {
    for (const source of sources) {
      const value = typeof source === "string" || typeof source === "number"
        ? source
        : source?.colorCode ?? source?.code ?? source?.value;
      const code = String(value ?? "").trim();
      if (code) return code;
    }
    return "";
  }

  function formatBroadcastTime(timestamp, format = "24h", includeDate = false) {
    const value = Number(timestamp);
    if (!Number.isFinite(value) || value <= 0) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    const hour = date.getHours();
    const minutes = String(date.getMinutes()).padStart(2, "0");
    let time;
    if (format === "12h-ko" || format === "12h-en") {
      const marker = format === "12h-ko" ? (hour < 12 ? "오전" : "오후") : (hour < 12 ? "AM" : "PM");
      time = `${marker} ${hour % 12 || 12}:${minutes}`;
    } else {
      time = `${String(hour).padStart(2, "0")}:${minutes}`;
    }
    if (!includeDate) return time;
    return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, "0")}.` +
      `${String(date.getDate()).padStart(2, "0")} ${time}`;
  }

  function normalizeEmojis(extras) {
    const source = extras.emojis;
    if (!source || typeof source !== "object" || Array.isArray(source)) return {};
    const result = {};
    for (const [rawKey, rawValue] of Object.entries(source)) {
      const key = String(rawKey || "").replace(/^\{|\}$/g, "").replace(/^:|:$/g, "");
      const value = typeof rawValue === "string"
        ? rawValue
        : rawValue?.imageUrl || rawValue?.emojiImageUrl || rawValue?.url;
      const url = safeImageUrl(value);
      if (key && url) result[key] = url;
    }
    return result;
  }

  function donationTone(amount) {
    const value = Math.max(0, Number(amount) || 0);
    if (value >= 1000000) return "brick";
    if (value >= 500000) return "camel";
    if (value >= 100000) return "green";
    if (value >= 10000) return "cyan";
    if (value > 0) return "violet";
    return "neutral";
  }

  // 사용자 해시(소문자). 익명은 빈 값.
  function userHashOf(value) {
    const hash = String(value || "").trim().toLowerCase().slice(0, 80);
    return hash === "anonymous" ? "" : hash;
  }

  function normalizeDonation(type, extras) {
    if (type === 11) {
      return {
        kind: "subscription",
        month: Math.max(0, Number(extras.month) || 0),
        tier: Math.max(0, Number(extras.tierNo) || 0),
        tierName: String(extras.tierName || "").slice(0, 60),
      };
    }
    if (type === 12) {
      const receiver = parseObject(extras.receiver);
      const receiverProfile = parseObject(
        extras.receiverProfile || receiver.profile || receiver.userProfile,
      );
      // 받는 사람 인증 마크 종류(PARTNER·CHALLENGER·OFFICIAL). 익명 선물은 보낸 사람 프로필이 없어, 배지 채팅 모아보기가
      // 받는 사람 마크로 모은다(본 페이지는 카드 사본에 받는 사람 마크 그림이 있어 모인다). 2026-12 실측: 새 다시보기
      // 데이터에 receiverVerifiedMarkType 이 있고, 예전 데이터에는 receiverVerifiedMark(참/거짓)만 있다.
      const receiverMarkType = String(extras.receiverVerifiedMarkType || "").toUpperCase();
      return {
        kind: "gift",
        // ⚠ 예전 데이터(receiverVerifiedMark 만)는 확장의 다른 곳(CheeseVerifiedMark.kind)처럼 파트너로 본다. 예전에는
        //   모으지 않아 일반 시청자가 파트너에게 준 선물이 빠졌다(2026-12-21 실측 15736116 6:20:31).
        receiverMark: { PARTNER: "partner", CHALLENGER: "challenger", OFFICIAL: "official" }[receiverMarkType] ||
          (extras.receiverVerifiedMark === true || extras.receiverVerifiedMark === "true" ? "partner" : ""),
        // 인증 마크가 있는가(종류가 없는 예전 데이터 포함). 모으는 기준은 아니고, 모아보기가 이름을 가리지 않는 데만 쓴다.
        receiverVerified: Boolean(receiverMarkType) || extras.receiverVerifiedMark === true || extras.receiverVerifiedMark === "true",
        tier: Math.max(0, Number(extras.giftTierNo) || 0),
        tierName: String(extras.giftTierName || "").slice(0, 60),
        quantity: Math.max(1, Number(extras.quantity) || 1),
        receiverNickname: String(
          extras.receiverNickname || extras.receiverName || receiver.nickname || receiver.name ||
          receiverProfile.nickname || "",
        ).trim().slice(0, MAX_NICKNAME_LENGTH),
        // 받는 사람 해시. 선물 데이터에는 받는 사람 역할이 없어, 세션이 이 영상에서 본 채팅으로 역할을 찾는다(receiverRole).
        receiverUserIdHash: userHashOf(extras.receiverUserIdHash || receiver.userIdHash || receiverProfile.userIdHash),
        receiverRole: "",
      };
    }
    if (type !== 10) return null;
    const donationType = String(extras.donationType || extras.donation_type || "CHAT").toUpperCase();
    const mission = donationType.startsWith("MISSION");
    const amount = Math.max(0, Number(extras.payAmount ?? extras.pay_amount) || 0);
    const durationTime = Math.max(0, Number(extras.durationTime ?? extras.duration_time) || 0);
    const missionTimeSeconds = mission ? durationTime : 0;
    return {
      kind: mission ? "mission" : donationType === "VIDEO" ? "video" :
        donationType === "PARTY" ? "party" : "donation",
      donationType,
      amount,
      tone: donationTone(amount),
      partyName: String(extras.partyName || "").slice(0, 80),
      missionTitle: String(
        extras.missionTitle || extras.mission_text || extras.missionText ||
        extras.missionName || extras.title || "",
      ).slice(0, 160),
      missionDonationType: String(
        extras.missionDonationType || extras.mission_donation_type || "",
      ).slice(0, 40),
      missionTimeSeconds,
    };
  }

  function normalizeMessage(message, options = {}) {
    if (!message || typeof message !== "object") return null;
    const extras = parseObject(message.extras);
    const profile = parseObject(message.profile);
    const user = parseObject(message.user);
    const userProfile = parseObject(user.profile);
    const streamingProperties = [
      profile.streamingProperty,
      userProfile.streamingProperty,
      user.streamingProperty,
      message.streamingProperty,
    ].map(parseObject);
    const streamingProperty = streamingProperties.find((property) => Object.keys(property).length) || {};
    const nicknameColorCode = getNicknameColorCode(
      ...streamingProperties.map((property) => property.nicknameColor),
      profile.nicknameColor,
      userProfile.nicknameColor,
      user.nicknameColor,
      message.nicknameColor,
    );
    if (message.privateUserBlock === true || user.privateUserBlock === true ||
        extras.privateUserBlock === true) return null;
    const at = Number(message.playerMessageTime);
    if (!Number.isFinite(at) || at < 0) return null;
    const text = String(message.content ?? message.message ?? "").trim()
      .slice(0, MAX_MESSAGE_TEXT_LENGTH);
    const type = Number(message.messageTypeCode ?? message.msgTypeCode) || 1;
    const donation = normalizeDonation(type, extras);
    if (!text && !donation) return null;
    const anonymous = extras.isAnonymous === true ||
      String(message.uid || message.userIdHash || user.userIdHash || "").toLowerCase() === "anonymous";
    // ⚠ 이 채팅은 우리가 직접 그린다. 투명 닉네임의 실제 이름은 받아 두지 않는다(색 코드표를
    //   못 받으면 기본 색으로 그려 이름이 그대로 보인다).
    const transparentNick = globalThis.CheeseTransparentNick.isTransparentCode(nicknameColorCode);
    const nickname = transparentNick ? TRANSPARENT_NICKNAME : String(
      profile.nickname || user.nickname || message.nickname || message.userNickname ||
      message.userName || userProfile.nickname || (anonymous && donation ? "익명의 후원자" : ""),
    ).trim().slice(0, MAX_NICKNAME_LENGTH);
    const rawRole = String(
      message.userRoleCode || message.userRole || user.userRoleCode || user.userRole ||
      userProfile.userRoleCode ||
      profile.userRoleCode || profile.userRole || "",
    ).toLowerCase();
    const roles = [];
    if (rawRole.includes("streamer") || rawRole.includes("broadcaster") || rawRole.includes("owner")) roles.push("streamer");
    else if (rawRole.includes("operator") || rawRole.includes("admin") || rawRole.includes("staff")) roles.push("operator");
    else if (rawRole.includes("manager")) roles.push("manager");
    // 인증 마크 종류(partner/challenger/official). 채팅 하이라이트가 종류별 색으로 칠한다.
    const mark = CheeseVerifiedMark.kind(profile, user, userProfile, message) || "";
    if (mark === "partner") roles.push("partner");
    const titleColor = roles.includes("streamer") || roles.includes("manager") || roles.includes("operator")
      ? [profile.title, userProfile.title, user.title, message.title]
        .map((title) => normalizeColorValue(parseObject(title).color))
        .find(Boolean) || ""
      : "";
    const nicknameFallbackColor = nicknameColorCode.toUpperCase() === "CC000" && !donation &&
      typeof options.getFallbackNicknameColor === "function"
      ? normalizeColorValue(options.getFallbackNicknameColor(nickname || "알 수 없음"))
      : "";
    const nicknameMessageColor = !donation &&
      (roles.includes("streamer") || roles.includes("manager"))
      ? titleColor
      : "";
    const messageTime = Number(message.messageTime);
    const id = String(
      message.messageId || message.messageNo || message.msgId ||
      `${at}|${message.messageTime || ""}|${message.messageTypeCode || ""}|${text}`,
    ).slice(0, 300);
    return {
      id,
      at: at / 1000,
      nickname: nickname || "알 수 없음",
      // 보낸 사람 해시(익명은 빈 값). 구독권 선물 받는 사람의 역할을 찾는 데만 쓴다.
      userHash: anonymous ? "" : userHashOf(profile.userIdHash || user.userIdHash || message.userIdHash || message.uid),
      transparentUser: transparentNick
        ? String(profile.userIdHash || user.userIdHash || message.userIdHash || message.uid || "").toLowerCase()
        : "",
      transparentNick,
      text,
      type,
      roles,
      mark,
      badges: collectBadges({ profile, user, userProfile, message, extras, streamingProperty,
        role: roles.find((role) => role !== "partner") || "" }),
      nicknameColorCode,
      nicknameColor: resolveNicknameColor(nicknameColorCode),
      nicknameTitleColor: titleColor,
      nicknameFallbackColor,
      nicknameMessageColor,
      emojis: normalizeEmojis(extras),
      donation,
      broadcastAt: Number.isFinite(messageTime) && messageTime > 0
        ? (messageTime < 1e12 ? messageTime * 1000 : messageTime)
        : 0,
    };
  }

  function createSession({ fetchImpl, onChange } = {}) {
    const request = typeof fetchImpl === "function"
      ? fetchImpl
      : globalThis.fetch.bind(globalThis);
    let videoNo = "";
    let generation = 0;
    let cursor = 0;
    let loadedThrough = 0;
    let currentTime = 0;
    let lastPlaybackTime = null;
    let pendingSeek = false;
    let active = false;
    let fetching = false;
    let noMore = false;
    let status = "idle";
    let error = "";
    let controller = null;
    let lastRequestAt = 0;
    let messages = [];
    const seen = new Set();
    // 이 영상에서 본 채팅의 보낸 사람 역할(해시 → streamer·manager·operator). 구독권 선물 데이터에는 받는 사람 역할이
    // 없어(2026-12 실측: receiverUserIdHash·receiverNickname·receiverVerifiedMark 뿐) 이것으로 찾는다. 저장하지 않고,
    // 영상이 바뀌면 비운다. 받는 사람 채팅을 아직 못 받았으면 찾지 못한다(채팅을 미리 더 받지 않는다).
    const roleByUser = new Map();
    let roleVideoNo = "";
    // 구독권 선물 받는 사람이 투명 닉네임인가. 선물 데이터에는 받는 사람 색 코드가 없어, 그 사람이 이 영상에서 친 채팅
    // (선물 뒤 채팅 포함)으로만 안다. 알게 되면 이미 받은 선물의 받는 사람 이름도 '투명 닉네임'으로 바꾼다(방장·매니저
    // 채팅 패널과 같다). 끝까지 모르면 이름을 그대로 둔다. 저장하지 않고, 영상이 바뀌면 비운다.
    // ⚠ 예전에는 받는 사람이 투명이어도 실제 이름이 선물 카드·알림 버튼·토스트에 나왔다.
    const transparentUsers = new Set();
    const giftsByReceiver = new Map(); // 받는 사람 해시 → 투명인지 아직 모르는 선물(donation) 목록
    let receiverRevision = 0; // 이미 받은 선물의 받는 사람 이름을 바꾸면 늘린다(그린 목록을 다시 그리게)
    function hideTransparentReceiver(gift) {
      gift.receiverTransparent = true;
      gift.receiverNickname = TRANSPARENT_NICKNAME;
    }
    function rememberRoles(items) {
      for (const item of items) {
        if (!item.userHash) continue;
        const role = item.roles.find((value) => value !== "partner") || "";
        roleByUser.delete(item.userHash);
        if (role) roleByUser.set(item.userHash, role);
        if (item.transparentNick && !transparentUsers.has(item.userHash)) {
          transparentUsers.add(item.userHash);
          const gifts = giftsByReceiver.get(item.userHash);
          if (gifts) {
            gifts.forEach(hideTransparentReceiver);
            giftsByReceiver.delete(item.userHash);
            receiverRevision += 1;
          }
        }
      }
      while (roleByUser.size > MAX_ROLE_MEMORY) roleByUser.delete(roleByUser.keys().next().value);
      while (transparentUsers.size > MAX_ROLE_MEMORY) transparentUsers.delete(transparentUsers.values().next().value);
    }
    function resolveReceiverRoles(items) {
      for (const item of items) {
        const gift = item.donation?.kind === "gift" ? item.donation : null;
        if (!gift?.receiverUserIdHash) continue;
        if (!gift.receiverRole) gift.receiverRole = roleByUser.get(gift.receiverUserIdHash) || "";
        if (gift.receiverTransparent) continue;
        if (transparentUsers.has(gift.receiverUserIdHash)) {
          hideTransparentReceiver(gift);
          continue;
        }
        const gifts = giftsByReceiver.get(gift.receiverUserIdHash) || [];
        gifts.push(gift);
        giftsByReceiver.set(gift.receiverUserIdHash, gifts);
        while (giftsByReceiver.size > MAX_ROLE_MEMORY) giftsByReceiver.delete(giftsByReceiver.keys().next().value);
      }
    }
    const fallbackNicknameColorStates = new Map();
    let activeFallbackNicknameColorState = { colors: new Map(), nextIndex: 0 };

    function activateFallbackNicknameColors(nextVideoNo) {
      const id = String(nextVideoNo || "");
      let colorState = fallbackNicknameColorStates.get(id);
      if (!colorState) colorState = { colors: new Map(), nextIndex: 0 };
      fallbackNicknameColorStates.delete(id);
      fallbackNicknameColorStates.set(id, colorState);
      while (fallbackNicknameColorStates.size > MAX_FALLBACK_COLOR_VIDEOS) {
        const oldestVideoNo = fallbackNicknameColorStates.keys().next().value;
        fallbackNicknameColorStates.delete(oldestVideoNo);
      }
      activeFallbackNicknameColorState = colorState;
    }

    function getFallbackNicknameColor(nickname) {
      const key = String(nickname || "").trim() || "알 수 없음";
      const { colors } = activeFallbackNicknameColorState;
      if (colors.has(key) || !DEFAULT_NICKNAME_COLORS.length)
        return colors.get(key) || "";
      const color = DEFAULT_NICKNAME_COLORS[
        activeFallbackNicknameColorState.nextIndex % DEFAULT_NICKNAME_COLORS.length
      ];
      activeFallbackNicknameColorState.nextIndex += 1;
      colors.set(key, color);
      return color;
    }

    function emit() {
      try {
        onChange?.(snapshot());
      } catch {}
    }

    function snapshot() {
      return {
        videoNo,
        generation,
        status,
        error,
        complete: noMore,
        currentTime,
        loadedThrough: loadedThrough / 1000,
        fetching,
        count: messages.length,
        receiverRevision,
      };
    }

    function broadcastTimeAt(seconds = currentTime) {
      const target = Number(seconds);
      if (!Number.isFinite(target) || !messages.length) return 0;
      let nearest = null;
      let distance = Infinity;
      for (const item of messages) {
        if (!item.broadcastAt) continue;
        const nextDistance = Math.abs(item.at - target);
        if (nextDistance < distance) {
          nearest = item;
          distance = nextDistance;
        }
      }
      return nearest
        ? Math.round(nearest.broadcastAt + (target - nearest.at) * 1000)
        : 0;
    }

    function hasBroadcastTimes() {
      return messages.some((item) => item.broadcastAt > 0);
    }

    function stop() {
      active = false;
      generation += 1;
      controller?.abort();
      controller = null;
      videoNo = "";
      cursor = 0;
      loadedThrough = 0;
      currentTime = 0;
      lastPlaybackTime = null;
      pendingSeek = false;
      fetching = false;
      noMore = false;
      status = "idle";
      error = "";
      messages = [];
      seen.clear();
      emit();
    }

    function beginAt(seconds) {
      controller?.abort();
      controller = typeof AbortController === "function" ? new AbortController() : null;
      generation += 1;
      cursor = Math.max(0, Math.floor((seconds * 1000) - SEEK_HISTORY_MS));
      loadedThrough = cursor;
      currentTime = seconds;
      lastPlaybackTime = seconds;
      pendingSeek = false;
      fetching = false;
      noMore = false;
      status = "loading";
      error = "";
      messages = [];
      seen.clear();
      emit();
      void pump();
    }

    function start(nextVideoNo, seconds = 0) {
      const id = String(nextVideoNo || "");
      const at = Number(seconds);
      if (!/^\d+$/.test(id) || !Number.isFinite(at) || at < 0) return false;
      activateFallbackNicknameColors(id);
      if (roleVideoNo !== id) {
        roleByUser.clear();
        transparentUsers.clear();
        giftsByReceiver.clear();
        roleVideoNo = id;
      }
      active = true;
      videoNo = id;
      beginAt(at);
      return true;
    }

    function updatePlayback(seconds, options = {}) {
      const at = Number(seconds);
      if (!active || !Number.isFinite(at) || at < 0) return;
      currentTime = at;
      if (options.seeking === true) {
        pendingSeek = true;
        lastPlaybackTime = at;
        emit();
        return;
      }
      const delta = lastPlaybackTime === null ? 0 : at - lastPlaybackTime;
      if (pendingSeek || delta < -1.5 || delta > 30) {
        beginAt(at);
        return;
      }
      pendingSeek = false;
      lastPlaybackTime = at;
      trimBuffer();
      emit();
      void pump();
    }

    function trimBuffer() {
      if (messages.length <= MAX_BUFFER_MESSAGES) return;
      messages = messages.slice(-MAX_BUFFER_MESSAGES);
      seen.clear();
      for (const item of messages) seen.add(item.id);
    }

    async function waitBeforeNextRequest(signal) {
      const wait = Math.max(0, 200 - (Date.now() - lastRequestAt));
      if (!wait || !signal) return;
      await new Promise((resolve, reject) => {
        const cleanup = () => signal.removeEventListener("abort", onAbort);
        const timer = setTimeout(() => {
          cleanup();
          resolve();
        }, wait);
        const onAbort = () => {
          clearTimeout(timer);
          cleanup();
          reject(new DOMException("Aborted", "AbortError"));
        };
        signal.addEventListener("abort", onAbort, { once: true });
        if (signal.aborted) onAbort();
      });
    }

    async function pump() {
      if (!active || fetching || noMore || status === "error") return;
      fetching = true;
      const requestGeneration = generation;
      if (!controller) controller = typeof AbortController === "function" ? new AbortController() : null;
      const signal = controller?.signal;
      emit();
      try {
        for (let page = 0; page < MAX_PAGES_PER_PUMP; page += 1) {
          if (!active || requestGeneration !== generation) return;
          if (loadedThrough > (currentTime * 1000) + LOOKAHEAD_MS) break;
          await waitBeforeNextRequest(signal);
          const pageCursor = cursor;
          const url = new URL(
            `https://api.chzzk.naver.com/service/v1/videos/${videoNo}/chats`,
          );
          url.searchParams.set("playerMessageTime", String(pageCursor));
          url.searchParams.set("previousVideoChatSize", String(PAGE_SIZE));
          lastRequestAt = Date.now();
          const response = await request(url.toString(), {
            credentials: "include",
            headers: { accept: "application/json" },
            ...(signal ? { signal } : {}),
          });
          if (!active || requestGeneration !== generation) return;
          if (response.status === 400) {
            noMore = true;
            status = messages.length ? "ready" : "empty";
            emit();
            return;
          }
          if (!response.ok) {
            const reason = response.status === 401
              ? "로그인 후 다시보기 채팅을 불러올 수 있습니다."
              : response.status === 429
                ? "요청이 많습니다. 잠시 후 다시 시도해 주세요."
                : `채팅을 불러오지 못했습니다. (HTTP ${response.status})`;
            throw Object.assign(new Error(reason), { status: response.status });
          }
          const payload = await response.json();
          if (!active || requestGeneration !== generation) return;
          const content = payload?.content;
          const rows = Array.isArray(content?.videoChats)
            ? content.videoChats
            : Array.isArray(content?.previousVideoChats)
              ? content.previousVideoChats
              : [];
          if (!rows.length) {
            noMore = true;
            status = messages.length ? "ready" : "empty";
            emit();
            return;
          }
          const pageItems = [];
          for (const raw of rows) {
            const item = normalizeMessage(raw, {
              getFallbackNicknameColor,
            });
            if (!item || seen.has(item.id)) continue;
            seen.add(item.id);
            messages.push(item);
            pageItems.push(item);
          }
          // 이 묶음의 채팅으로 역할을 먼저 기억하고 선물 받는 사람 역할을 찾는다.
          rememberRoles(pageItems);
          resolveReceiverRoles(pageItems);
          messages.sort((a, b) => a.at - b.at);
          const next = Number(content?.nextPlayerMessageTime);
          if (!Number.isFinite(next) || next <= pageCursor) {
            noMore = true;
            loadedThrough = Math.max(
              loadedThrough,
              ...rows.map((item) => Number(item?.playerMessageTime) || 0),
            );
          } else {
            cursor = next;
            loadedThrough = Math.max(loadedThrough, next);
          }
          trimBuffer();
          status = "ready";
          error = "";
          emit();
          if (noMore) return;
        }
      } catch (cause) {
        if (!active || requestGeneration !== generation || cause?.name === "AbortError") return;
        error = cause?.message || "다시보기 채팅을 불러오지 못했습니다.";
        status = "error";
        emit();
      } finally {
        if (requestGeneration === generation) {
          fetching = false;
          emit();
        }
      }
    }

    function visible(seconds = currentTime, limit = 100) {
      const at = Number(seconds);
      if (!Number.isFinite(at)) return [];
      return messages
        .filter((item) => item.at <= at + 0.25)
        .slice(-Math.max(1, Math.floor(limit)));
    }

    function retry() {
      if (!active) return false;
      beginAt(currentTime);
      return true;
    }

    return { start, updatePlayback, visible, snapshot, broadcastTimeAt, hasBroadcastTimes, retry, stop };
  }

  globalThis.CheeseMultiviewVodChat = Object.freeze({
    createSession,
    normalizeMessage,
    formatBroadcastTime,
    setNicknameColorCodes,
    resolveNicknameColor,
    resolveNicknameStyle,
    get nicknameColorCodeRevision() { return nicknameColorCodeRevision; },
  });
})();

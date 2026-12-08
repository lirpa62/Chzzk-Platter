// 투명 닉네임 구분 표시: 판별·표시 배정·모양을 한곳에 모은다(치지직 채팅, 멀티뷰 다시보기 채팅 공용).
//
// 2티어 구독의 스텔스 모드(투명 닉네임)를 쓰는 사람끼리 글자 수가 비슷하면 구별되지 않는다. 사람마다 다른
// 색×모양 표시(색 8 × 모양 20 = 160가지)를 붙여 구분만 하게 한다.
// ⚠ 투명화는 이름을 숨기려고 결제한 기능이다. 채팅 데이터에 실제 닉네임이 함께 오지만
//   읽지도 표시하지도 않는다.
// ⚠ 표시는 방(라이브는 채널, 다시보기는 영상)과 그 방을 보기 시작한 시각을 섞어 정한다. 3시간 넘게 끊기면
//   새로 정해, 다른 방송이나 다른 날로 같은 사람을 이어 볼 수 없게 한다. 저장도 사용자 해시 대신 이 값을 섞은 값으로 한다.
(() => {
  if (globalThis.CheeseTransparentNick) return;

  // 색은 라이트·다크 배경에서 각각 대비 4.5 이상이고 서로 구분되는 값이다(scripts/test-chat-transparent-nick.cjs).
  const COLORS = [
    ["#d11a2a", "#ff6b5e"],
    ["#b35c00", "#ff9a3d"],
    ["#787000", "#f2cc2e"],
    ["#14824a", "#4ade80"],
    ["#0a7c90", "#2dd4da"],
    ["#2557e8", "#6aa5ff"],
    ["#8338ec", "#b794ff"],
    ["#c4168e", "#ff7ac6"],
  ];
  // 모양: lucide 아이콘 20개(v1.88.0, ISC — THIRD_PARTY_NOTICES.md). 11px 에서 선은 뭉개져, 선 위에 같은 색으로
  // 안을 채워 그린다(markSvg). 채우면 둥근 덩어리로 겹쳐 보이는 아이콘(egg·bean·panda 등)은 뺐다(2026-12-08 미리보기로 고름).
  const SHAPES = [
    '<circle cx="12" cy="12" r="10"/>', // circle
    '<rect width="18" height="18" x="3" y="3" rx="2"/>', // square
    '<path d="M13.73 4a2 2 0 0 0-3.46 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/>', // triangle
    '<path d="M2.7 10.3a2.41 2.41 0 0 0 0 3.41l7.59 7.59a2.41 2.41 0 0 0 3.41 0l7.59-7.59a2.41 2.41 0 0 0 0-3.41L13.7 2.71a2.41 2.41 0 0 0-3.41 0Z"/>', // diamond
    '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.12 2.12 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.12 2.12 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.12 2.12 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.12 2.12 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.12 2.12 0 0 0 1.597-1.16z"/>', // star
    '<path d="M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5"/>', // heart
    '<path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"/>', // moon
    '<path d="M15.914 4a1.5 1.5 0 0 0-2.474-1.561l-9 9A1.5 1.5 0 0 0 5.5 14h4.002a.5.5 0 0 1 .471.666L8.086 20a1.5 1.5 0 0 0 2.475 1.56l9-9A1.5 1.5 0 0 0 18.5 10h-3.997a.5.5 0 0 1-.472-.667z"/>', // zap
    '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9"/>', // cloud
    '<circle cx="12" cy="12" r="3"/><path d="M12 16.5A4.5 4.5 0 1 1 7.5 12 4.5 4.5 0 1 1 12 7.5a4.5 4.5 0 1 1 4.5 4.5 4.5 4.5 0 1 1-4.5 4.5"/><path d="M12 7.5V9"/><path d="M7.5 12H9"/><path d="M16.5 12H15"/><path d="M12 16.5V15"/><path d="m8 8 1.88 1.88"/><path d="M14.12 9.88 16 8"/><path d="m8 16 1.88-1.88"/><path d="M14.12 14.12 16 16"/>', // flower
    '<path d="M15 10v1"/><path d="M7.528 20.472a1.6 1.6 0 0 1 2.277 0l1.057 1.056a1.6 1.6 0 0 0 2.276 0l1.057-1.056a1.6 1.6 0 0 1 2.277 0l1.114 1.114a1.4 1.4 0 0 0 2.414-1V10a8 8 0 0 0-16 0v10.586a1.4 1.4 0 0 0 2.414 1z"/><path d="M9 10v1"/>', // ghost
    '<path d="M10.03 15.76a3 3 0 0 0-1.8-1.8l-5.71-2.08a1 1 0 0 1 .1-1.8l17-7a1 1 0 0 1 1.3 1.3l-7 17a1 1 0 0 1-1.86-.04z"/>', // navigation
    '<path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M13 5v2"/><path d="M13 17v2"/><path d="M13 11v2"/>', // ticket
    '<path d="M17 3a2 2 0 0 1 2 2v15a1 1 0 0 1-1.496.868l-4.512-2.578a2 2 0 0 0-1.984 0l-4.512 2.578A1 1 0 0 1 5 20V5a2 2 0 0 1 2-2z"/>', // bookmark
    '<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/>', // tag
    '<path d="M5 22h14"/><path d="M5 2h14"/><path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22"/><path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"/>', // hourglass
    '<path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7"/><path d="m8.5 8.5 7 7"/>', // pill
    '<path d="m14 13-8.381 8.38a1 1 0 0 1-3.001-3L11 9.999"/><path d="M15.973 4.027A13 13 0 0 0 5.902 2.373c-1.398.342-1.092 2.158.277 2.601a19.9 19.9 0 0 1 5.822 3.024"/><path d="M16.001 11.999a19.9 19.9 0 0 1 3.024 5.824c.444 1.369 2.26 1.676 2.603.278A13 13 0 0 0 20 8.069"/><path d="M18.352 3.352a1.205 1.205 0 0 0-1.704 0l-5.296 5.296a1.205 1.205 0 0 0 0 1.704l2.296 2.296a1.205 1.205 0 0 0 1.704 0l5.296-5.296a1.205 1.205 0 0 0 0-1.704z"/>', // pickaxe
    '<path d="m8 3 4 8 5-5 5 15H2z"/>', // mountain
    '<path d="M10 2v6.292a7 7 0 1 0 4 0V2"/><path d="M5 15h14"/><path d="M8.5 2h7"/>', // flask-round
  ];
  const COMBO_COUNT = COLORS.length * SHAPES.length;
  const STORE_KEY = "cheeseTransparentNickMarks";
  const STORE_ROOM_LIMIT = 1000;
  const SESSION_GAP_MS = 3 * 3600000; // 표시를 이어 가는 최대 끊김. 방송을 보는 중에 자정이 지나도 표시가 바뀌지 않는다
  const SEEN_SAVE_MS = 60000;
  const LABEL = "투명 닉네임 구분 표시: 이 방송에서 같은 표시면 같은 사람입니다";
  const CODE = "SS001"; // 실측: 투명닉의 colorCode
  const memory = new Map(); // 방 → { startedAt, seen, savedAt, known }

  function parseJson(text) {
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }

  // 치지직이 정한 표시 색의 알파가 00 이면 투명이다. 색 데이터가 없을 때만 코드로 본다.
  function isTransparent(chatMessage) {
    const display = chatMessage?.displayNicknameColor;
    if (display?.dark || display?.light) {
      return [display.dark, display.light].every(
        (color) => !color || /^#[0-9a-f]{6}00$/i.test(String(color)),
      );
    }
    let profile = chatMessage?.profile;
    if (typeof profile === "string") profile = parseJson(profile);
    return isTransparentCode(profile?.streamingProperty?.nicknameColor?.colorCode);
  }

  function isTransparentCode(code) {
    return String(code || "").toUpperCase() === CODE;
  }

  function hashText(text) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i += 1) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    return hash >>> 0;
  }

  // 끊긴 지 3시간이 넘은 방의 배정은 버린다. 옛 형식(날짜별 저장)은 값 모양이 달라 함께 걸러진다.
  function readStore(now) {
    const rooms = {};
    try {
      const data = JSON.parse(localStorage.getItem(STORE_KEY));
      for (const [room, entry] of Object.entries(data?.rooms || {})) {
        if (Number.isFinite(entry?.startedAt) && Number.isFinite(entry?.seen) &&
          entry.marks && typeof entry.marks === "object" && now - entry.seen <= SESSION_GAP_MS) {
          rooms[room] = entry;
        }
      }
    } catch {}
    return { rooms };
  }

  function writeStore(store) {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(store));
    } catch {}
  }

  // 3시간 안에 이어 보면 같은 시작값을 쓴다. 자정을 넘겨도 표시가 바뀌지 않고, 새로고침이나 다른 탭도 이어받는다.
  function sessionFor(room, now) {
    const current = memory.get(room);
    if (current && now - current.seen <= SESSION_GAP_MS) return current;
    const saved = readStore(now).rooms[room];
    const session = { startedAt: saved?.startedAt ?? now, seen: now, savedAt: saved?.seen ?? 0, known: new Map() };
    memory.set(room, session);
    return session;
  }

  function storedEntry(store, room, session, now) {
    const entry = store.rooms[room]?.startedAt === session.startedAt
      ? store.rooms[room]
      : { startedAt: session.startedAt, seen: now, marks: {} };
    store.rooms[room] = entry;
    return entry;
  }

  // 해시로 첫 후보를 정하고, 다른 사람이 쓰고 있으면 다음 빈 조합을 쓴다(사람이 조합 수보다 많으면 겹친다).
  function comboFor(room, userHash) {
    const now = Date.now();
    const session = sessionFor(room, now);
    session.seen = now;
    const cached = session.known.get(userHash);
    if (cached !== undefined) {
      // 채팅마다 쓰지 않고, 끊김을 판단할 수 있을 만큼만 저장한다.
      if (now - session.savedAt >= SEEN_SAVE_MS) {
        const store = readStore(now);
        storedEntry(store, room, session, now).seen = now;
        session.savedAt = now;
        writeStore(store);
      }
      return cached;
    }
    const hash = hashText(`${room}|${session.startedAt}|${userHash}`);
    const digest = hash.toString(36);
    const store = readStore(now);
    const entry = storedEntry(store, room, session, now);
    const assigned = entry.marks;
    let combo = assigned[digest];
    if (!Number.isInteger(combo) || combo < 0 || combo >= COMBO_COUNT) {
      const used = new Set([...Object.values(assigned), ...session.known.values()]);
      const first = hash % COMBO_COUNT;
      combo = first;
      for (let i = 0; i < COMBO_COUNT && used.has(combo); i += 1) {
        combo = (first + i + 1) % COMBO_COUNT;
      }
      if (used.has(combo)) combo = first;
      if (Object.keys(assigned).length < STORE_ROOM_LIMIT) assigned[digest] = combo;
    }
    entry.seen = now;
    session.savedAt = now;
    writeStore(store);
    session.known.set(userHash, combo);
    return combo;
  }

  function markStyle(combo) {
    const [light, dark] = COLORS[combo % COLORS.length];
    return `--cheese-tnick-light:${light};--cheese-tnick-dark:${dark}`;
  }

  function markSvg(combo) {
    return `<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" ` +
      `stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${
      SHAPES[Math.floor(combo / COLORS.length)]
    }</svg>`;
  }

  function markHtml(combo) {
    return `<span class="cheese-tnick-mark" style="${markStyle(combo)}" title="${LABEL}" ` +
      `aria-label="${LABEL}">${markSvg(combo)}</span>`;
  }

  globalThis.CheeseTransparentNick = Object.freeze({
    POSITIONS: Object.freeze(["device", "time", "badge", "nickname", "message"]),
    LABEL,
    COLORS,
    SHAPES,
    COMBO_COUNT,
    isTransparent,
    isTransparentCode,
    comboFor,
    markStyle,
    markSvg,
    markHtml,
  });
})();

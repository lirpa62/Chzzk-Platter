// 투명 닉네임 구분 표시: 판별·표시 배정·모양을 한곳에 모은다(치지직 채팅, 멀티뷰 다시보기 채팅 공용).
//
// 2티어 구독의 스텔스 모드(투명 닉네임)를 쓰는 사람끼리 글자 수가 비슷하면 구별되지 않는다. 사람마다 다른
// 색×모양 점을 붙여 구분만 하게 한다.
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
  const SHAPES = [
    '<circle cx="6" cy="6" r="5"/>',
    '<rect x="1.25" y="1.25" width="9.5" height="9.5" rx="1"/>',
    '<path d="M6 .4 11.6 6 6 11.6.4 6z"/>',
    '<path d="M6 1 11.6 11H.4z"/>',
    '<path d="m6 .4 1.7 3.6 3.9.5-2.9 2.7.8 3.9L6 8.7l-3.5 1.9.8-3.9L.4 4.5 4.3 4z"/>',
    '<path d="M4.2.8h3.6v3.4h3.4v3.6H7.8v3.4H4.2V7.8H.8V4.2h3.4z"/>',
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
    return `<svg viewBox="0 0 12 12" aria-hidden="true">${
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

// 치즈 플래터 - 채팅 대화(1:1·1:N) 계산(chatPoll.js·chatPoll.html 공용, 화면 코드 없음)
// 모집 없이 '최근 N분 안에 채팅한 사람'을 모아 두고, 그중 무작위(또는 목록에서 고른) 사람을 대화 상대로 정한다.
// 상대가 정해진 뒤 보낸 채팅을 상대마다 모아 둔다(리모컨 대화 탭·OBS 대화 창·읽어 주기).
// 채팅은 자동으로 보내지 않는다 — 스트리머는 평소처럼 채팅이나 말로 답한다. 시청자 닉네임·채팅은 메모리에만 둔다.
(() => {
  "use strict";
  if (globalThis.CheeseChatTalkEngine) return;

  const RAFFLE = globalThis.CheeseChatRaffleEngine;

  // 최근 채팅한 사람으로 볼 시간(분). 이보다 오래된 사람은 목록에서 빠진다(다시 채팅하면 돌아온다).
  // 0 = 제한 없음(리모컨을 연 뒤 채팅한 사람 모두, RECENT_MAX 명까지).
  const WINDOW_CHOICES = [1, 3, 5, 10, 30, 0];
  const WINDOW_DEFAULT = 5;
  const WINDOW_MAX_MS = 30 * 60 * 1000;
  const RECENT_MAX = 5000; // 기억해 두는 사람 수(넘으면 가장 오래 채팅하지 않은 사람부터 지운다)
  const RECENT_LIST_MAX = 300; // 창에 넘길 최근 채팅한 사람 수(최근 채팅 순)
  const PARTNER_MAX = 10; // 한 번에 대화할 수 있는 사람 수(AI 목소리 10개 — 사람마다 다른 목소리로 읽을 수 있는 만큼)
  const PARTNER_CHAT_MAX = 200; // 상대마다 모아 두는 채팅 수(최근 것만)

  // 무작위로 고를 때 조건: 추첨과 같은 칩. 기본은 매니저를 넣는다. 채팅봇은 늘 뺀다(⚠ 예전에는 '채팅봇 포함' 칩이 있었다).
  // 구독자만이면 추첨처럼 구독 개월(subMonthMode·subMonths)·구독 티어(subTier: any | 1 | 2)로 더 거른다.
  // 스트리머 본인은 조건과 상관없이 상대가 되지 않는다(대화의 다른 한쪽 — 채팅은 host 로 모아 오른쪽에 둔다).
  // ⚠ 예전에는 '스트리머 본인' 칩·목록 클릭으로 상대가 될 수 있었고, 그러면 방장 채팅이 상대 채팅(왼쪽·상대 색)으로
  // 보이고 채팅창에도 상대 배경이 칠해졌다.
  // excludeTalked: 이 탭에서 이미 대화한 사람을 무작위 뽑기에서 뺀다(켬).
  const DEFAULT_FILTERS = Object.freeze({
    managers: true,
    subscribersOnly: false,
    subMonthMode: "any",
    subMonths: 6,
    subTier: "any",
    excludeTalked: true,
  });
  const SUB_MONTH_MODES = ["any", "min", "max", "exact"];
  const SUB_TIERS = ["any", "1", "2"];

  function normalizeFilters(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    const out = {};
    for (const key of Object.keys(DEFAULT_FILTERS)) {
      if (key === "subMonthMode") out[key] = SUB_MONTH_MODES.includes(src[key]) ? src[key] : DEFAULT_FILTERS[key];
      else if (key === "subMonths") out[key] = src[key] === undefined ? DEFAULT_FILTERS[key] : RAFFLE.clampSubMonths(src[key]);
      else if (key === "subTier") out[key] = SUB_TIERS.includes(String(src[key])) ? String(src[key]) : DEFAULT_FILTERS[key];
      else out[key] = typeof src[key] === "boolean" ? src[key] : DEFAULT_FILTERS[key];
    }
    return out;
  }

  function normalizeWindow(value) {
    if (value === null || value === undefined || value === "") return WINDOW_DEFAULT;
    const n = Math.round(Number(value));
    return WINDOW_CHOICES.includes(n) ? n : WINDOW_DEFAULT;
  }

  function clampCount(value) {
    const n = Math.round(Number(value));
    return Number.isFinite(n) ? Math.min(PARTNER_MAX, Math.max(1, n)) : 1;
  }

  function createTalk(now = Date.now()) {
    return {
      id: `t${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      startedAt: now,
      // uid → { vid, nick, transparent, tIndex, badges, role, subscribed, subMonths, bot, firstAt, lastAt, count, last }
      // vid: 이 탭에서 사람마다 붙인 번호(창에는 해시 대신 이 번호를 넘긴다).
      recent: new Map(),
      vidSeq: 0,
      transparentCount: 0,
      filters: normalizeFilters(null),
      windowMin: WINDOW_DEFAULT,
      // [{ uid, at, chats: [{ msg, time, emojis }] }] — 대화 상대(정한 순서)
      partners: [],
      talked: new Set(), // 이 탭에서 대화한 사람(uid)
      pickSeq: 0, // 상대를 새로 정할 때마다 늘어난다(OBS·리모컨이 새 상대를 알아본다)
      lastPick: [], // 마지막으로 정한 상대 uid
      // 대화 중 스트리머 본인 채팅(OBS 대화방 오른쪽 말풍선). 상대가 없으면 모으지 않고, 대화가 끝나면 비운다.
      host: [],
      // 대화 중에 나간 상대(여럿과 대화하다 한 명만 끝냈을 때). 단톡방에 '○○님이 나갔습니다.' 줄을 넣고, 그 사람이
      // 남긴 채팅도 그대로 둔다. [{ uid, at(나간 시각), view(그때 이름·배지), chats }]. 대화가 끝나면 비운다.
      left: [],
      // 단톡방 알림 줄: 대화 중에 더한 상대('들어왔습니다')·뺀 상대('나갔습니다'). [{ kind: "join"|"leave", at, name }]
      events: [],
      chatSeq: 0, // 상대·스트리머 채팅이 늘 때마다 늘어난다(창으로 바로 보낼지 판단)
    };
  }

  // ctx: { channelId, isBot(nick) }. items 는 commentBlock.js 가 넘긴 모양. 바뀐 게 있으면 true.
  function applyChats(talk, items, ctx = {}, now = Date.now()) {
    if (!talk) return false;
    const partnerIndex = new Map(talk.partners.map((partner, index) => [partner.uid, index]));
    let changed = false;
    for (const item of items || []) {
      const uid = String(item?.uid || "");
      if (!uid) continue;
      const at = Number(item.time) || now;
      let person = talk.recent.get(uid);
      if (!person) {
        talk.vidSeq += 1;
        person = { vid: talk.vidSeq, nick: "", transparent: false, tIndex: 0, badges: [], role: "", subscribed: false, subMonths: 0, subTier: 0, bot: false, firstAt: at, lastAt: at, count: 0, last: "" };
      } else {
        talk.recent.delete(uid); // 넣은 순서 = 최근 채팅 순(가장 오래된 사람이 맨 앞)
      }
      talk.recent.set(uid, person);
      if (item.transparent && !person.tIndex) {
        person.transparent = true;
        talk.transparentCount += 1;
        person.tIndex = talk.transparentCount;
      }
      if (item.nick) person.nick = String(item.nick).slice(0, 40);
      if (Array.isArray(item.badges)) person.badges = item.badges.slice(0, 4);
      person.role = uid === ctx.channelId ? "streamer" : RAFFLE.roleOf(item.role) || person.role;
      person.subscribed = Boolean(item.subscribed) || person.subscribed;
      const months = Math.round(Number(item.subMonths));
      if (months > 0) person.subMonths = Math.min(9999, months);
      const tier = Math.round(Number(item.subTier));
      if (tier > 0) person.subTier = Math.min(9, tier);
      // ⚠ 투명 닉네임은 이름을 봇 목록과 비교하지 않는다(추첨과 같다).
      person.bot = !person.transparent && typeof ctx.isBot === "function" ? Boolean(ctx.isBot(person.nick)) : false;
      person.lastAt = Math.max(person.lastAt, at);
      person.count += 1;
      person.last = String(item.msg || "").slice(0, 80);
      // 대화 상대의 채팅: 상대로 정한 뒤에 보낸 것만.
      const p = partnerIndex.get(uid);
      const chat = () => ({ msg: String(item.msg || "").slice(0, 300), time: at, emojis: item.emojis && typeof item.emojis === "object" ? item.emojis : null });
      if (p !== undefined && at >= talk.partners[p].at - 1000) {
        const chats = talk.partners[p].chats;
        chats.push(chat());
        if (chats.length > PARTNER_CHAT_MAX) chats.splice(0, chats.length - PARTNER_CHAT_MAX);
        talk.chatSeq += 1;
      } else if (p === undefined && person.role === "streamer" && talk.partners.length && at >= Math.min(...talk.partners.map((partner) => partner.at)) - 1000) {
        // 스트리머 본인(상대가 아닐 때): 첫 상대를 정한 뒤 보낸 채팅만.
        talk.host.push(chat());
        if (talk.host.length > PARTNER_CHAT_MAX) talk.host.splice(0, talk.host.length - PARTNER_CHAT_MAX);
        talk.chatSeq += 1;
      }
      changed = true;
    }
    prune(talk, now);
    return changed;
  }

  // 30분 넘게 채팅하지 않은 사람과 넘치는 사람을 지운다(대화 상대는 남긴다). '제한 없음'이면 넘치는 사람만.
  function prune(talk, now = Date.now()) {
    const partners = new Set(talk.partners.map((partner) => partner.uid));
    const maxAge = talk.windowMin > 0 ? WINDOW_MAX_MS : Infinity;
    for (const [uid, person] of talk.recent) {
      if (talk.recent.size <= RECENT_MAX && now - person.lastAt <= maxAge) break;
      if (partners.has(uid)) continue;
      talk.recent.delete(uid);
    }
  }

  // 후보로 볼 시간이 지났는지('제한 없음'이면 늘 아님).
  function tooOld(talk, person, now) {
    return talk.windowMin > 0 && now - person.lastAt > talk.windowMin * 60000;
  }

  function subMonthsOk(filters, months) {
    return RAFFLE.subMonthsOk(filters, months);
  }

  // 무작위 상대에서 빠지는 이유(첫 번째 하나). 대상이면 "".
  function excludeReason(talk, uid, person, now = Date.now()) {
    const f = talk.filters;
    if (talk.partners.some((partner) => partner.uid === uid)) return "partner";
    if (tooOld(talk, person, now)) return "old";
    if (f.excludeTalked && talk.talked.has(uid)) return "talked";
    if (person.role === "streamer") return "streamer";
    if (person.role === "manager" && !f.managers) return "manager";
    if (person.bot) return "bot";
    if (f.subscribersOnly && !person.subscribed) return "notSub";
    if (f.subscribersOnly && !subMonthsOk(f, person.subMonths || 0)) return "subMonths";
    // 티어를 모르면(0) 티어를 고른 조건에서 빠진다(추첨과 같다).
    if (f.subscribersOnly && f.subTier !== "any" && String(person.subTier || 0) !== f.subTier) return "subTier";
    return "";
  }

  function eligibleIds(talk, now = Date.now()) {
    const ids = [];
    for (const [uid, person] of talk.recent) {
      if (!excludeReason(talk, uid, person, now)) ids.push(uid);
    }
    return ids;
  }

  function randomIndex(length, random) {
    if (typeof random === "function") return Math.min(length - 1, Math.floor(random() * length));
    const buf = new Uint32Array(1);
    globalThis.crypto.getRandomValues(buf);
    return buf[0] % length;
  }

  function addPartners(talk, uids, now) {
    const added = [];
    // 이미 대화 중이면(상대가 있으면) 더한 사람마다 '들어왔습니다' 줄. 처음 고른 사람들은 줄 없이 시작한다.
    const ongoing = talk.partners.length > 0;
    for (const uid of uids) {
      if (talk.partners.length >= PARTNER_MAX) break;
      if (!talk.recent.has(uid) || talk.recent.get(uid).role === "streamer" || talk.partners.some((partner) => partner.uid === uid)) continue;
      talk.partners.push({ uid, at: now, chats: [] });
      talk.talked.add(uid);
      added.push(uid);
      if (ongoing) pushEvent(talk, "join", now, talk.recent.get(uid));
    }
    if (added.length) {
      talk.lastPick = added;
      talk.pickSeq += 1;
    }
    return added;
  }

  // 무작위로 count 명을 대화 상대에 더한다(지금 상대는 그대로). 돌려주는 값: 더한 uid 배열.
  function pick(talk, count, now = Date.now(), random) {
    if (!talk) return [];
    const pool = eligibleIds(talk, now);
    const want = Math.min(clampCount(count), pool.length, PARTNER_MAX - talk.partners.length);
    const picked = [];
    for (let i = 0; i < want; i += 1) picked.push(pool.splice(randomIndex(pool.length, random), 1)[0]);
    return addPartners(talk, picked, now);
  }

  // 목록에서 고른 사람(vid)을 대화 상대에 더한다(조건과 상관없이, 최근 목록에 있으면).
  function addByVid(talk, vid, now = Date.now()) {
    if (!talk) return false;
    for (const [uid, person] of talk.recent) {
      if (person.vid === Number(vid)) return addPartners(talk, [uid], now).length > 0;
    }
    return false;
  }

  // 채팅 프로필 팝업의 '대화하기': 최근 목록에 없어도(리모컨을 열기 전에 채팅한 사람) 프로필로 사람을 만들어
  // 상대로 더한다. profile: { uid, nick, transparent, role, subscribed, subMonths, badges }.
  // 돌려주는 값: "added" | "partner"(이미 상대) | "full"(10명) | "" (잘못된 값).
  function addUser(talk, profile, ctx = {}, now = Date.now()) {
    const uid = String(profile?.uid || "");
    if (!talk || !/^[0-9a-f]{32}$/i.test(uid)) return "";
    if (talk.partners.some((partner) => partner.uid === uid)) return "partner";
    if (talk.partners.length >= PARTNER_MAX) return "full";
    let person = talk.recent.get(uid);
    if (!person) {
      talk.vidSeq += 1;
      person = { vid: talk.vidSeq, nick: "", transparent: false, tIndex: 0, badges: [], role: "", subscribed: false, subMonths: 0, subTier: 0, bot: false, firstAt: now, lastAt: now, count: 0, last: "" };
      talk.recent.set(uid, person);
    }
    if (profile.transparent && !person.tIndex) {
      person.transparent = true;
      talk.transparentCount += 1;
      person.tIndex = talk.transparentCount;
    }
    if (!person.nick && profile.nick) person.nick = String(profile.nick).slice(0, 40);
    if (!person.badges.length && Array.isArray(profile.badges)) person.badges = profile.badges.slice(0, 4);
    if (!person.role) person.role = uid === ctx.channelId ? "streamer" : RAFFLE.roleOf(profile.role) || "";
    if (profile.subscribed) person.subscribed = true;
    const months = Math.round(Number(profile.subMonths));
    if (months > 0 && !person.subMonths) person.subMonths = Math.min(9999, months);
    return addPartners(talk, [uid], now).length ? "added" : "";
  }

  function removeByVid(talk, vid, now = Date.now()) {
    if (!talk) return false;
    const index = talk.partners.findIndex((partner) => talk.recent.get(partner.uid)?.vid === Number(vid));
    if (index < 0) return false;
    const [removed] = talk.partners.splice(index, 1);
    talk.lastPick = [];
    if (!talk.partners.length) {
      talk.host = [];
      talk.left = [];
      talk.events = [];
    } else {
      talk.left = (talk.left || []).filter((item) => item.uid !== removed.uid);
      talk.left.push({ uid: removed.uid, at: now, view: personView(talk.recent.get(removed.uid)), chats: removed.chats.slice(-PARTNER_CHAT_MAX) });
      if (talk.left.length > PARTNER_MAX) talk.left.shift();
      pushEvent(talk, "leave", now, talk.recent.get(removed.uid));
    }
    return true;
  }

  const EVENT_MAX = 40;
  function pushEvent(talk, kind, at, person) {
    talk.events = talk.events || [];
    talk.events.push({ kind, at, name: personView(person).name });
    if (talk.events.length > EVENT_MAX) talk.events.shift();
  }

  // 대화 끝내기: 상대를 모두 비운다('이미 대화한 사람'은 기억한다).
  function endTalk(talk) {
    if (!talk || !talk.partners.length) return false;
    talk.partners = [];
    talk.lastPick = [];
    talk.host = [];
    talk.left = [];
    talk.events = [];
    return true;
  }

  function setFilters(talk, filters) {
    if (!talk) return false;
    talk.filters = normalizeFilters({ ...talk.filters, ...(filters && typeof filters === "object" ? filters : {}) });
    return true;
  }

  function setWindow(talk, minutes) {
    if (!talk) return false;
    const next = normalizeWindow(minutes);
    if (next === talk.windowMin) return false;
    talk.windowMin = next;
    return true;
  }

  function clearTalked(talk) {
    if (!talk || !talk.talked.size) return false;
    talk.talked.clear();
    return true;
  }

  function aliasName(person) {
    return person?.transparent ? `투명 닉네임 ${person.tIndex}` : "";
  }

  function personView(person) {
    return {
      vid: person?.vid || 0,
      badges: person?.badges || [],
      name: person?.nick || aliasName(person) || "이름 모름",
      alias: aliasName(person),
      transparent: Boolean(person?.transparent),
    };
  }

  function partnerIds(talk) {
    return talk ? talk.partners.map((partner) => partner.uid) : [];
  }

  // 창·OBS 로 넘기는 모양(사람 해시는 넘기지 않는다).
  // recent: 최근 N분 안에 채팅한 사람(최근 채팅 순) { v 번호, n 이름, a 별칭, t 투명, o 빠진 이유, p 상대, r 역할, x 봇,
  //   s 구독, m 구독 개월, b 배지, c 채팅 수, l 마지막 채팅 시각 }.
  function snapshot(talk, now = Date.now()) {
    if (!talk) return null;
    const excluded = { talked: 0, manager: 0, bot: 0, notSub: 0, subMonths: 0, subTier: 0 };
    let eligible = 0;
    let inWindow = 0;
    const recent = [];
    const people = [...talk.recent].reverse();
    for (const [uid, person] of people) {
      if (tooOld(talk, person, now)) continue;
      if (person.role === "streamer") continue; // 스트리머 본인은 대화 후보가 아니다(목록·수에서 뺀다)
      inWindow += 1;
      const reason = excludeReason(talk, uid, person, now);
      if (!reason) eligible += 1;
      else if (reason in excluded) excluded[reason] += 1;
      if (recent.length >= RECENT_LIST_MAX) continue;
      const view = personView(person);
      const item = { v: view.vid, n: view.name, c: person.count, l: person.lastAt };
      if (view.alias) item.a = view.alias;
      if (view.transparent) item.t = 1;
      if (reason) item.o = reason;
      if (reason === "partner") item.p = 1;
      if (person.role) item.r = person.role;
      if (person.bot) item.x = 1;
      if (person.subscribed) item.s = 1;
      if (person.subscribed && person.subMonths) item.m = person.subMonths;
      if (person.subscribed && person.subTier) item.k = person.subTier;
      if (view.badges.length) item.b = view.badges;
      recent.push(item);
    }
    return {
      id: talk.id,
      kind: "talk",
      windowMin: talk.windowMin,
      filters: { ...talk.filters },
      total: inWindow,
      eligible,
      excluded,
      talkedCount: talk.talked.size,
      recent,
      partners: talk.partners.map((partner) => {
        const person = talk.recent.get(partner.uid);
        return {
          ...personView(person),
          subMonths: person?.subscribed ? person.subMonths || 0 : 0,
          role: person?.role || "",
          at: partner.at,
          chats: partner.chats.slice(),
          fresh: talk.lastPick.includes(partner.uid),
        };
      }),
      // 스트리머 본인 채팅(대화 중에만): OBS 대화방 오른쪽
      host: talk.host.slice(),
      // 대화 중에 나간 상대: 단톡방에 '나갔습니다' 줄과 남긴 채팅(사람 해시는 넘기지 않는다)
      left: (talk.left || []).map((item) => ({ ...item.view, at: item.at, chats: item.chats.slice() })),
      events: (talk.events || []).map((item) => ({ ...item })),
      pickSeq: talk.pickSeq,
      partnerMax: PARTNER_MAX,
      now,
    };
  }

  globalThis.CheeseChatTalkEngine = Object.freeze({
    WINDOW_CHOICES,
    WINDOW_DEFAULT,
    PARTNER_MAX,
    PARTNER_CHAT_MAX,
    DEFAULT_FILTERS,
    normalizeFilters,
    normalizeWindow,
    clampCount,
    createTalk,
    applyChats,
    eligibleIds,
    pick,
    addByVid,
    addUser,
    removeByVid,
    endTalk,
    setFilters,
    setWindow,
    clearTalked,
    partnerIds,
    snapshot,
  });
})();

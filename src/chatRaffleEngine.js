// 치즈 플래터 - 채팅 추첨 계산(chatPoll.js·chatPoll.html 공용, 화면 코드 없음)
// 모집 중 채팅으로 참여자를 모으고(명령어 또는 채팅한 사람 모두), 추첨 대상 조건으로 거른 뒤 무작위로 뽑는다.
// 당첨자의 그 뒤 채팅을 모아 둔다(조작 창 모아보기·OBS 당첨자 채팅). 시청자 닉네임·채팅은 메모리에만 둔다.
(() => {
  "use strict";
  if (globalThis.CheeseChatRaffleEngine) return;

  const DEFAULT_COMMAND = "!참여";
  // 한 번에 뽑는 인원: 따로 상한을 두지 않고 추첨 대상 수까지(아주 큰 값은 막는다).
  const MAX_WINNERS = 5000;
  // 이보다 많이 한 번에 뽑으면 '추첨 연출'과 상관없이 슬롯 없이 바로 발표한다(한 명씩 슬롯이면 몇 분이 걸린다).
  const SLOT_MAX = 50;
  // 창에 넘길 참여자 수(참여 순서, 집계는 전부 센다). 천 명이 넘는 추첨도 있어 넉넉히 두고, 모양을 줄여 넘긴다.
  const ENTRANT_LIST_MAX = 5000;
  const WINNER_CHAT_MAX = 30; // 당첨자마다 모아 두는 채팅 수(최근 것만)
  const SLOT_POOL_MAX = 30; // 슬롯 연출에 돌릴 이름 수
  // 추첨 대상 기본값: 스트리머 본인과 채팅봇을 뺀다(매니저는 포함), 구독자만 끔.
  // excludeDrawn: 이번 추첨에서 이미 뽑힌 사람을 '더 뽑기'에서 뺀다(켬).
  // excludePrevious: 이전 추첨 당첨자(이 치지직 탭을 연 동안, chatPoll.js 가 기억)를 뺀다(끔).
  const DEFAULT_FILTERS = Object.freeze({
    streamer: false,
    managers: true,
    bots: false,
    subscribersOnly: false,
    // 구독자만일 때 누적 구독 개월 조건: any(상관없음) | min(N개월 이상) | max(N개월 이하) | exact(정확히 N개월).
    // 개월은 채팅 profile.streamingProperty.subscription.accumulativeMonth(실측: {accumulativeMonth, tier, tierName, badge}).
    subMonthMode: "any",
    subMonths: 6,
    // 구독자만일 때 구독 티어: any(상관없음) | 1(1티어) | 2(2티어). 티어는 subscription.tier(모르면 0 → 티어를 고르면 빠짐).
    subTier: "any",
    excludeDrawn: true,
    excludePrevious: false,
  });
  const SUB_MONTH_MODES = ["any", "min", "max", "exact"];
  const SUB_TIERS = ["any", "1", "2"];
  const SUB_MONTHS_MAX = 999;

  function clampSubMonths(value) {
    return Math.min(SUB_MONTHS_MAX, Math.max(1, Math.round(Number(value)) || 1));
  }

  // 띄어쓰기·대소문자·전각 차이를 없앤 비교용 글자(투표와 같다).
  function compact(text) {
    return String(text || "")
      .normalize("NFKC")
      .replace(/\s+/g, "")
      .toLowerCase();
  }

  function cleanText(text, max) {
    return String(text || "")
      .normalize("NFC")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, max);
  }

  function normalizeFilters(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    const out = {};
    for (const key of Object.keys(DEFAULT_FILTERS)) {
      if (key === "subMonthMode") out[key] = SUB_MONTH_MODES.includes(src[key]) ? src[key] : DEFAULT_FILTERS[key];
      else if (key === "subTier") out[key] = SUB_TIERS.includes(String(src[key])) ? String(src[key]) : DEFAULT_FILTERS[key];
      else if (key === "subMonths") out[key] = src[key] === undefined ? DEFAULT_FILTERS[key] : clampSubMonths(src[key]);
      else out[key] = typeof src[key] === "boolean" ? src[key] : DEFAULT_FILTERS[key];
    }
    return out;
  }

  // OBS 슬롯 연출 시간(ms). 조작 창·OBS 창(chatPollPage.js)과 치지직 탭(자동 다시 뽑기 시작 시각)이 같이 쓴다.
  // first: 첫 슬롯, next: 다음 슬롯, gap: 한 사람이 멈춘 뒤 다음까지 쉼, tail: 마지막이 멈추고 카드가 뜰 때까지.
  const REVEAL_TIMING = Object.freeze({ first: 3400, next: 2400, gap: 1800, tail: 720 });
  // 한 번의 뽑기를 OBS 가 다 보여 주는 데 걸리는 시간. '바로 발표'(한 명·다시 뽑기도)이거나 50명을 넘으면 0.
  // ⚠ 예전에는 한 명이면 '바로 발표'여도 슬롯을 돌려, 채팅 없으면 다시 뽑기로 한 명을 새로 뽑을 때 슬롯이 돌았다.
  function revealDuration(count, instantPick) {
    if (!count || instantPick || count > SLOT_MAX) return 0;
    return REVEAL_TIMING.first + (count - 1) * (REVEAL_TIMING.next + REVEAL_TIMING.gap) + REVEAL_TIMING.tail;
  }

  // 당첨 뒤 이 시간(초) 동안 당첨자 채팅이 없으면 자동으로 다시 뽑는다. 0 = 끔.
  // 고르기(30초·1분·3분) 말고 '직접'은 10초~10분(5초 단위).
  const AUTO_REDRAW_CHOICES = [0, 30, 60, 180];
  const AUTO_REDRAW_MIN = 10;
  const AUTO_REDRAW_MAX = 600;
  function normalizeAutoRedraw(value) {
    const n = Math.round(Number(value) || 0);
    if (n <= 0) return 0;
    return Math.min(AUTO_REDRAW_MAX, Math.max(AUTO_REDRAW_MIN, Math.round(n / 5) * 5));
  }

  function clampWinners(value) {
    const count = Math.round(Number(value) || 1);
    return Math.min(MAX_WINNERS, Math.max(1, count));
  }

  function normalizeDefinition(raw) {
    const duration = Math.round(Number(raw?.durationSec) || 0);
    return {
      title: cleanText(raw?.title, 60) || "채팅 추첨",
      // command: 명령어로 시작하는 채팅을 친 사람. chat: 모집 중 아무 채팅이라도 친 사람.
      entry: raw?.entry === "chat" ? "chat" : "command",
      command: cleanText(raw?.command, 20) || DEFAULT_COMMAND,
      winners: clampWinners(raw?.winners),
      durationSec: duration > 0 ? Math.min(3600, Math.max(5, duration)) : 0,
      filters: normalizeFilters(raw?.filters),
      autoRedrawSec: normalizeAutoRedraw(raw?.autoRedrawSec),
      // 한 명씩 확인하며 뽑기: off | auto(확정되면 잠깐 뒤 다음 한 명) | manual(조작 창 '다음 한 명 뽑기')
      sequential: normalizeSequential(raw?.sequential),
    };
  }

  // ── 한 명씩 확인하며 뽑기 ──────────────────────────────────────────────
  // N명을 뽑을 때 한 명만 뽑고, 그 사람이 '채팅 없으면 다시 뽑기' 시간 안에 채팅하면 확정(안 하면 그 자리를
  // 다시 뽑는다 — 자동 다시 뽑기 그대로). 확정되면 다음 한 명으로 넘어가 N명이 다 확정될 때까지 이어진다.
  // '채팅 없으면 다시 뽑기'가 켜져 있을 때만 쓴다(확정을 채팅으로 보기 때문).
  const SEQ_MODES = ["off", "auto", "manual"];
  const SEQ_NEXT_DELAY_MS = 3000; // 자동: 확정 뒤 다음 한 명까지(확정 채팅을 OBS 에서 잠깐 보이게)
  function normalizeSequential(value) {
    return SEQ_MODES.includes(value) ? value : "off";
  }

  function seqActive(raffle) {
    return Boolean(raffle) && raffle.def.sequential !== "off" && raffle.def.autoRedrawSec > 0;
  }

  // 확정: 채팅을 쳤거나, 조작 창에서 기다리기를 지웠다.
  function seqConfirmed(winner) {
    return Boolean(winner) && (winner.chats.length > 0 || Boolean(winner.waitOff));
  }

  function seqCurrent(raffle) {
    return raffle?.winners[raffle.winners.length - 1] || null;
  }

  // 자동이면 다음 한 명을 뽑을 시각(아니면 0): 지금 당첨자가 확정된 때 + 잠깐(OBS 연출이 끝난 뒤).
  function seqDueAt(raffle) {
    if (!seqActive(raffle) || raffle.def.sequential !== "auto" || !(raffle.seqRemaining > 0)) return 0;
    const winner = seqCurrent(raffle);
    if (!seqConfirmed(winner) && !earlySkipped(raffle, winner)) return 0;
    const confirmedAt = winner.chats[0]?.time || winner.confirmAt || winner.at;
    return Math.max(confirmedAt, winner.waitFrom ?? winner.at) + SEQ_NEXT_DELAY_MS;
  }

  // '뽑기': 한 명씩이면 한 명만 뽑고 나머지는 남겨 둔다.
  function drawStart(raffle, count, previous, now = Date.now(), random, revealAt = now) {
    if (!raffle) return [];
    const want = clampWinners(count);
    if (seqActive(raffle) && want > 1) {
      // 한 명씩 뽑기를 새로 시작하면 앞 당첨자들은 더 기다리지 않는다(지금 한 명만 확인한다).
      // ⚠ 예전에는 '끔'으로 바꿔 뽑았던 당첨자들이 계속 기다리다 시간이 되면 한꺼번에 다시 뽑혀, 한 명씩 뽑기 중에
      //   여러 명 슬롯이 돌고 모두의 채팅을 기다렸다.
      for (const winner of raffle.winners) {
        if (isWaiting(winner)) {
          winner.waitOff = true;
          winner.pausedAt = 0;
        }
      }
      const picked = draw(raffle, 1, previous, now, random, revealAt);
      raffle.seqRemaining = picked.length ? want - 1 : 0;
      return picked;
    }
    raffle.seqRemaining = 0;
    return draw(raffle, want, previous, now, random, revealAt);
  }

  // 다음 한 명(남은 수가 있을 때). 뽑을 사람이 없으면 남은 뽑기를 끝낸다.
  function drawNext(raffle, previous, now = Date.now(), random, revealAt = now) {
    if (!raffle || !(raffle.seqRemaining > 0)) return [];
    // 확정된 앞 당첨자 카드는 닫는다(새 당첨자가 눈에 띄게, 닫은 뒤에는 OBS '닫은 당첨자 카드' 설정대로).
    const before = seqCurrent(raffle);
    if (before && seqConfirmed(before)) before.card = false;
    const picked = draw(raffle, 1, previous, now, random, revealAt);
    raffle.seqRemaining = picked.length ? raffle.seqRemaining - 1 : 0;
    return picked;
  }

  function cancelSequence(raffle) {
    if (!raffle || !(raffle.seqRemaining > 0)) return false;
    raffle.seqRemaining = 0;
    return true;
  }

  // ⚠ '끔'으로 바꿔도 남은 수(seqRemaining)는 여기서 지우지 않는다. 부르는 쪽이 takeSequenceRest 로 남은 수를 받아
  //   한 번에 뽑는다. 예전에는 남은 수를 버려, 처음 한 명만 남아 채팅이 없으면 30초마다 한 명씩 다시 뽑혔다
  //   (한 명씩 뽑기가 계속되는 것처럼 보였다).
  function setSequential(raffle, mode) {
    if (!raffle) return false;
    const next = normalizeSequential(mode);
    if (raffle.def.sequential === next) return false;
    raffle.def.sequential = next;
    return true;
  }

  // 한 명씩 뽑기가 꺼졌는데(끔, 또는 '채팅 없으면 다시 뽑기'를 끔) 남은 수가 있으면 그 수를 돌려주고 비운다.
  function takeSequenceRest(raffle) {
    if (!raffle || seqActive(raffle) || !(raffle.seqRemaining > 0)) return 0;
    const rest = raffle.seqRemaining;
    raffle.seqRemaining = 0;
    return rest;
  }

  function definitionError(def) {
    if (def.entry === "command" && !compact(def.command)) return "참여 명령어를 넣어 주세요.";
    return "";
  }

  // 참여 채팅인지: 명령어 방식은 띄어쓰기를 뺀 채팅이 명령어로 시작하면('!참여', '! 참여 합니다') 참여다.
  function isEntry(def, message) {
    const text = compact(message);
    if (!text) return false;
    if (def.entry === "chat") return true;
    const command = compact(def.command);
    return Boolean(command) && text.startsWith(command);
  }

  // 역할 글자(userRoleCode)를 셋으로. 치지직이 글자를 바꿀 수 있어 포함 여부로 본다.
  function roleOf(code) {
    const value = String(code || "").toLowerCase();
    if (value.includes("streamer") || value.includes("owner") || value.includes("broadcaster")) return "streamer";
    if (value.includes("manager")) return "manager";
    return "";
  }

  function createRaffle(rawDef, now = Date.now()) {
    const def = normalizeDefinition(rawDef);
    return {
      id: `r${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      def,
      status: "open", // open: 모집 중, closed: 모집 마감
      startedAt: now,
      endsAt: def.durationSec ? now + def.durationSec * 1000 : 0,
      closedAt: 0,
      entrants: new Map(), // uid → 참여자. 넣은 순서 = 참여 순서
      transparentCount: 0,
      chatCount: 0,
      // [{ uid, at, waitFrom, chats: [{ msg, time, emojis }], card }] — card: OBS 당첨자 카드(팝오버)를 띄워 둘지,
      // waitFrom: OBS 에 당첨자 카드가 다 뜬 시각(슬롯이 끝난 뒤). 자동 다시 뽑기는 이때부터 센다.
      winners: [],
      removed: new Set(), // '다시 뽑기'로 뺀 사람(이번 추첨에서 다시 뽑지 않는다)
      drawSeq: 0, // 뽑을 때마다 늘어난다(OBS 가 새 뽑기를 알아보고 슬롯을 돌린다)
      lastDraw: [], // 마지막 뽑기에서 나온 당첨자 uid
      pool: [], // 마지막 뽑기 때 추첨 대상에서 고른 슬롯용 uid
      seqRemaining: 0, // 한 명씩 뽑기: 아직 뽑지 않은 남은 수
    };
  }

  function isCollecting(raffle, now = Date.now()) {
    return raffle?.status === "open" && (!raffle.endsAt || now < raffle.endsAt);
  }

  // ctx: { channelId, isBot(nick) }. items 는 commentBlock.js 가 넘긴 모양. 바뀐 게 있으면 true.
  function applyChats(raffle, items, ctx = {}, now = Date.now()) {
    if (!raffle) return false;
    const collecting = isCollecting(raffle, now);
    const winnerIndex = new Map(raffle.winners.map((winner, index) => [winner.uid, index]));
    if (!collecting && !winnerIndex.size) return false;
    let changed = false;
    for (const item of items || []) {
      const uid = String(item?.uid || "");
      if (!uid) continue;
      const at = Number(item.time) || now;
      // 당첨자 채팅 모아보기: 뽑힌 뒤에 보낸 채팅만.
      const w = winnerIndex.get(uid);
      if (w !== undefined && at >= raffle.winners[w].at - 1000) {
        const chats = raffle.winners[w].chats;
        chats.push({ msg: String(item.msg || "").slice(0, 300), time: at, emojis: item.emojis && typeof item.emojis === "object" ? item.emojis : null });
        if (chats.length > WINNER_CHAT_MAX) chats.splice(0, chats.length - WINNER_CHAT_MAX);
        changed = true;
      }
      if (!collecting) continue;
      // 마감 뒤에 보낸 채팅은 참여로 세지 않는다(소켓이 늦게 닿아도 채팅 시각으로 본다).
      if (raffle.endsAt && at > raffle.endsAt) continue;
      raffle.chatCount += 1;
      if (!isEntry(raffle.def, item.msg)) continue;
      let person = raffle.entrants.get(uid);
      if (!person) {
        person = { nick: "", transparent: false, tIndex: 0, badges: [], role: "", subscribed: false, subMonths: 0, subTier: 0, bot: false, at };
        raffle.entrants.set(uid, person);
      }
      if (item.transparent && !person.tIndex) {
        person.transparent = true;
        raffle.transparentCount += 1;
        person.tIndex = raffle.transparentCount;
      }
      if (item.nick) person.nick = String(item.nick).slice(0, 40);
      if (Array.isArray(item.badges)) person.badges = item.badges.slice(0, 4);
      person.role = uid === ctx.channelId ? "streamer" : roleOf(item.role) || person.role;
      person.subscribed = Boolean(item.subscribed) || person.subscribed;
      // 누적 구독 개월은 가장 최근 채팅 값(모집 중에 한 달이 넘어가면 늘어난다).
      const months = Math.round(Number(item.subMonths));
      if (months > 0) person.subMonths = Math.min(9999, months);
      const tier = Math.round(Number(item.subTier));
      if (tier > 0) person.subTier = Math.min(9, tier);
      // ⚠ 투명 닉네임은 이름을 봇 목록과 비교하지 않는다(봇이 아닌 것으로 본다).
      person.bot = !person.transparent && typeof ctx.isBot === "function" ? Boolean(ctx.isBot(person.nick)) : false;
      changed = true;
    }
    return changed;
  }

  function closeRaffle(raffle, now = Date.now()) {
    if (!raffle || raffle.status !== "open") return false;
    raffle.status = "closed";
    raffle.closedAt = raffle.endsAt && raffle.endsAt < now ? raffle.endsAt : now;
    return true;
  }

  // 추가 모집: 마감한 추첨을 다시 모집 중으로(참여자·당첨자·다시 뽑기로 뺀 사람은 그대로). 0초 = 직접 마감.
  function reopenRaffle(raffle, seconds, now = Date.now()) {
    if (!raffle || isCollecting(raffle, now)) return false;
    const duration = Math.round(Number(seconds) || 0);
    raffle.status = "open";
    raffle.closedAt = 0;
    raffle.endsAt = duration > 0 ? now + Math.min(3600, Math.max(5, duration)) * 1000 : 0;
    raffle.reopenedAt = now;
    return true;
  }

  function extendRaffle(raffle, seconds, now = Date.now()) {
    // 직접 마감(endsAt 0)은 연장하지 않는다 — 더하면 그때부터 마감이 생긴다.
    if (!raffle || raffle.status !== "open" || !raffle.endsAt) return false;
    const add = Math.max(0, Math.round(Number(seconds) || 0)) * 1000;
    if (!add) return false;
    raffle.endsAt = Math.max(raffle.endsAt, now) + add;
    return true;
  }

  function setFilters(raffle, filters) {
    if (!raffle) return false;
    raffle.def.filters = normalizeFilters({ ...raffle.def.filters, ...(filters || {}) });
    return true;
  }

  // 구독 개월 조건(구독자만일 때). 개월을 모르면(0) '이상'·'정확히'는 못 지나간다.
  function subMonthsOk(filters, months) {
    const n = filters.subMonths;
    if (filters.subMonthMode === "min") return months >= n;
    if (filters.subMonthMode === "max") return months > 0 ? months <= n : true;
    if (filters.subMonthMode === "exact") return months === n;
    return true;
  }

  // 왜 빠졌는지(첫 번째 이유 하나). 대상이면 "". previous = 이전 추첨 당첨자(Set).
  function excludeReason(raffle, uid, person, previous) {
    const f = raffle.def.filters;
    if (raffle.removed.has(uid)) return "removed";
    if (f.excludeDrawn && raffle.winners.some((winner) => winner.uid === uid)) return "won";
    if (f.excludePrevious && previous?.has(uid)) return "previous";
    if (person.role === "streamer" && !f.streamer) return "streamer";
    if (person.role === "manager" && !f.managers) return "manager";
    if (person.bot && !f.bots) return "bot";
    if (f.subscribersOnly && !person.subscribed) return "notSub";
    if (f.subscribersOnly && !subMonthsOk(f, person.subMonths || 0)) return "subMonths";
    if (f.subscribersOnly && f.subTier !== "any" && String(person.subTier || 0) !== f.subTier) return "subTier";
    return "";
  }

  function eligibleIds(raffle, previous) {
    const ids = [];
    for (const [uid, person] of raffle.entrants) {
      if (!excludeReason(raffle, uid, person, previous)) ids.push(uid);
    }
    return ids;
  }

  function randomIndex(length, random) {
    if (typeof random === "function") return Math.min(length - 1, Math.floor(random() * length));
    const buf = new Uint32Array(1);
    globalThis.crypto.getRandomValues(buf);
    return buf[0] % length;
  }

  // count 명을 뽑는다. 모집 중이어도 마감하지 않는다(뽑은 뒤에도 참여를 계속 받는다 — 직접 마감 추첨에서
  // 모집하며 몇 명씩 뽑을 수 있게). previous(Set) = 이전 추첨 당첨자.
  // 돌려주는 값: 이번에 뽑힌 uid 배열(대상이 모자라면 있는 만큼, 한 번에 같은 사람을 두 번 뽑지 않는다).
  function draw(raffle, count, previous, now = Date.now(), random, revealAt = now) {
    if (!raffle) return [];
    const pool = eligibleIds(raffle, previous);
    const picked = [];
    const want = Math.min(clampWinners(count), pool.length);
    const rest = pool.slice();
    for (let i = 0; i < want; i += 1) {
      const index = randomIndex(rest.length, random);
      picked.push(rest.splice(index, 1)[0]);
    }
    if (!picked.length) return [];
    // sub: 뽑을 때의 구독 조건(구독자만이 아니면 null). 당첨자 복사가 조건이 다른 뽑기를 나눠 묶는다.
    const sub = subCondition(raffle.def.filters);
    for (const uid of picked) raffle.winners.push({ uid, at: now, waitFrom: Math.max(now, revealAt), chats: [], card: true, sub });
    // 슬롯에 돌릴 이름: 당첨자 + 추첨 대상에서 고른 사람들. 대상에서 빠진 사람(스트리머·이전 당첨자 등)은 넣지
    // 않는다 — 슬롯을 스쳐 지나가면 그 사람도 대상인 것처럼 보인다. 이름이 적으면 슬롯이 같은 이름을 되풀이한다.
    raffle.pool = [...new Set([...picked, ...shuffle(pool, random).slice(0, SLOT_POOL_MAX)])].slice(0, SLOT_POOL_MAX);
    raffle.lastDraw = picked;
    raffle.drawSeq += 1;
    return picked;
  }

  // 당첨자 하나를 빼고(응답이 없을 때 등) 한 명 다시 뽑는다. 뺀 사람은 이번 추첨에서 다시 뽑히지 않는다.
  // 대신 뽑을 사람이 없으면 아무것도 바꾸지 않는다(⚠ 예전에는 먼저 빼서 당첨자가 그냥 사라졌다).
  // 뽑을 때의 구독 조건: 구독자만이면 { mode, months, tier }(개월·티어 조건), 아니면 null.
  function subCondition(filters) {
    const f = normalizeFilters(filters);
    if (!f.subscribersOnly) return null;
    return { mode: f.subMonthMode, months: f.subMonths, tier: f.subTier };
  }

  function redraw(raffle, index, previous, now = Date.now(), random, revealAt = now) {
    return redrawMany(raffle, [index], previous, now, random, revealAt);
  }

  // 여러 당첨자를 한꺼번에 빼고 그만큼 한 번에 다시 뽑는다(한 번의 뽑기라 OBS 가 한 명씩 차례로 보여 준다).
  // ⚠ 예전에는 한 명씩 따로 뽑아, 동시에 두 명을 다시 뽑으면 OBS 가 마지막 한 명만 연출했다.
  // 대신 뽑을 사람이 모자라면 모자란 만큼은 빼지 않고 그대로 둔다(돌려주는 값: 그대로 둔 당첨자 uid 도 함께).
  function redrawMany(raffle, indices, previous, now = Date.now(), random, revealAt = now) {
    if (!raffle) return [];
    const targets = [...new Set(indices)].filter((index) => raffle.winners[index]).sort((a, b) => a - b);
    if (!targets.length) return [];
    const uids = targets.map((index) => raffle.winners[index].uid);
    for (const uid of uids) raffle.removed.add(uid);
    const kept = raffle.winners.filter((_, index) => !targets.includes(index));
    const saved = raffle.winners;
    raffle.winners = kept;
    const available = eligibleIds(raffle, previous).length;
    const take = Math.min(targets.length, available);
    // 모자라면 뒤쪽 당첨자부터 그대로 둔다.
    const back = targets.slice(take);
    for (const index of back) raffle.removed.delete(saved[index].uid);
    raffle.winners = saved.filter((_, index) => !targets.slice(0, take).includes(index));
    if (!take) return [];
    return draw(raffle, take, previous, now, random, revealAt);
  }

  // 껐다가 다시 켜면 기다리던 당첨자는 그때부터 새로 센다(멈춘 사람은 이어서 누르면 처음부터).
  // ⚠ 예전에는 당첨된 때부터 계속 세어, 끈 동안 흐른 시간까지 쳐서 다시 켜자마자 다시 뽑혔다.
  function setAutoRedraw(raffle, seconds, now = Date.now()) {
    if (!raffle) return false;
    const next = normalizeAutoRedraw(seconds);
    const before = raffle.def.autoRedrawSec || 0;
    if (before === next) return false;
    raffle.def.autoRedrawSec = next;
    if (!before && next) {
      for (const winner of raffle.winners) {
        if (!isWaiting(winner)) continue;
        winner.waitFrom = Math.max(now, winner.waitFrom ?? winner.at); // 슬롯이 아직 돌면 다 뜬 때부터
        if (winner.pausedAt) winner.pausedAt = winner.waitFrom;
        winner.early = true; // 켜기 전에 뽑힌 사람: 기다리지 않는다(earlySkipped)
      }
    }
    return true;
  }

  // 켜기 전 당첨자라서 기다리지 않는 사람인지. '채팅 없으면 다시 뽑기'를 켜기 전에 이미 뽑혀 있던 당첨자는 늘 빼고
  // 켠 뒤 당첨자부터 기다린다. ⚠ 예전에는 '켜기 전 당첨자: 함께 다시 뽑기(기본) | 빼기'를 골랐다(옵션을 없앰).
  function earlySkipped(raffle, winner) {
    return Boolean(winner?.early) && isWaiting(winner);
  }

  // 이 추첨에서 자동 다시 뽑기를 기다리는 사람인지(켜기 전 당첨자 빼기 포함).
  function waitingIn(raffle, winner) {
    return isWaiting(winner) && !earlySkipped(raffle, winner);
  }

  // 자동 다시 뽑기 차례인 당첨자 번호(뒤에서부터). 당첨 뒤 정한 시간 동안 채팅이 없고, 대상이 없어 멈춘 적이 없는 사람.
  function dueRedraws(raffle, now = Date.now()) {
    const sec = raffle?.def.autoRedrawSec || 0;
    if (!sec) return [];
    const out = [];
    raffle.winners.forEach((winner, index) => {
      if (!waitingIn(raffle, winner) || winner.pausedAt) return;
      if (now - (winner.waitFrom ?? winner.at) >= sec * 1000) out.push(index);
    });
    return out.reverse();
  }

  // 자동 다시 뽑기를 기다리는 당첨자인지(채팅이 없고, 대상이 없어 멈추거나 기다리기를 끈 적이 없음).
  function isWaiting(winner) {
    return Boolean(winner) && !winner.chats.length && !winner.autoStopped && !winner.waitOff;
  }

  // 당첨자 한 명의 기다리기: pause(멈추기) | resume(이어서) | clear(지우기 — 이 사람은 자동으로 다시 뽑지 않는다).
  function setWait(raffle, index, action, now = Date.now()) {
    const winner = raffle?.winners[index];
    if (!winner) return false;
    if (action === "pause" && waitingIn(raffle, winner) && !winner.pausedAt) {
      winner.pausedAt = now;
      return true;
    }
    if (action === "resume" && winner.pausedAt) {
      // 멈춘 동안만큼 시작 시각을 뒤로 민다(남은 시간이 그대로 이어진다).
      winner.waitFrom = (winner.waitFrom ?? winner.at) + Math.max(0, now - winner.pausedAt);
      winner.pausedAt = 0;
      return true;
    }
    if (action === "clear" && !winner.waitOff) {
      winner.waitOff = true;
      winner.confirmAt = now; // 한 명씩 뽑기: 기다리기를 지우면 확정으로 본다
      winner.pausedAt = 0;
      return true;
    }
    return false;
  }

  // 당첨자 제외: 다시 뽑지 않고 당첨자에서 뺀다(이번 추첨에서 다시 뽑히지 않는다).
  function removeWinner(raffle, index) {
    const winner = raffle?.winners[index];
    if (!winner) return false;
    raffle.winners.splice(index, 1);
    raffle.removed.add(winner.uid);
    raffle.lastDraw = raffle.lastDraw.filter((uid) => uid !== winner.uid);
    return true;
  }

  // 다음 자동 다시 뽑기 시각(없으면 0). 치지직 탭이 그때에 맞춰 타이머를 건다.
  function nextRedrawAt(raffle) {
    const sec = raffle?.def.autoRedrawSec || 0;
    if (!sec) return 0;
    let next = 0;
    for (const winner of raffle.winners) {
      if (!waitingIn(raffle, winner) || winner.pausedAt) continue;
      const due = (winner.waitFrom ?? winner.at) + sec * 1000;
      if (!next || due < next) next = due;
    }
    return next;
  }

  // OBS 당첨자 카드 닫기·다시 띄우기. index < 0 이면 모두.
  function setWinnerCard(raffle, index, open) {
    if (!raffle) return false;
    const targets = index < 0 ? raffle.winners : [raffle.winners[index]].filter(Boolean);
    let changed = false;
    for (const winner of targets) {
      if (winner.card !== Boolean(open)) {
        winner.card = Boolean(open);
        changed = true;
      }
    }
    return changed;
  }

  function shuffle(list, random) {
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i -= 1) {
      const j = randomIndex(i + 1, random);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  function aliasName(person) {
    return person?.transparent ? `투명 닉네임 ${person.tIndex}` : "";
  }

  function personView(person) {
    return {
      badges: person?.badges || [],
      name: person?.nick || aliasName(person) || "이름 모름",
      alias: aliasName(person),
      transparent: Boolean(person?.transparent),
    };
  }

  // 창·OBS 로 넘기는 모양(사람 해시는 넘기지 않는다).
  function snapshot(raffle, previous, now = Date.now()) {
    if (!raffle) return null;
    const excluded = { streamer: 0, manager: 0, bot: 0, notSub: 0, subMonths: 0, subTier: 0, removed: 0, previous: 0, won: 0 };
    let eligible = 0;
    // 참여자: 참여 순서. 줄인 모양 { n 이름, a 별칭, t 투명, o 빠진 이유, w 당첨, b 배지 번호들, r 역할, x 봇, s 구독, m 구독 개월 }.
    // 배지 주소는 badges 표에 한 번만 넣고 번호로 가리킨다(천 명이면 같은 주소가 수백 번 되풀이된다).
    const entrants = [];
    const badges = [];
    const badgeIndex = new Map();
    // 당첨자 번호(1부터): OBS 참여자 칩에서 당첨자를 눌러 크게 보려고.
    const winnerIndex = new Map(raffle.winners.map((winner, index) => [winner.uid, index + 1]));
    for (const [uid, person] of raffle.entrants) {
      const reason = excludeReason(raffle, uid, person, previous);
      if (reason) excluded[reason] += 1;
      else eligible += 1;
      if (entrants.length >= ENTRANT_LIST_MAX) continue;
      const view = personView(person);
      const item = { n: view.name };
      if (view.alias) item.a = view.alias;
      if (view.transparent) item.t = 1;
      if (reason) item.o = reason;
      if (winnerIndex.has(uid)) item.w = winnerIndex.get(uid);
      if (person.role) item.r = person.role;
      if (person.bot) item.x = 1;
      if (person.subscribed) item.s = 1;
      if (person.subscribed && person.subMonths) item.m = person.subMonths;
      if (person.subscribed && person.subTier) item.k = person.subTier;
      if (view.badges.length) {
        item.b = view.badges.map((url) => {
          let index = badgeIndex.get(url);
          if (index === undefined) {
            index = badges.length;
            badges.push(url);
            badgeIndex.set(url, index);
          }
          return index;
        });
      }
      entrants.push(item);
    }
    return {
      id: raffle.id,
      kind: "raffle",
      title: raffle.def.title,
      entry: raffle.def.entry,
      command: raffle.def.command,
      winnersWanted: raffle.def.winners,
      autoRedrawSec: raffle.def.autoRedrawSec || 0,
      // 켜기 전에 뽑혀 아직 채팅이 없는 당첨자 수('켜기 전 당첨자' 고르기를 보일지)
      filters: { ...raffle.def.filters },
      status: isCollecting(raffle, now) ? "open" : "closed",
      startedAt: raffle.startedAt,
      endsAt: raffle.endsAt,
      closedAt: raffle.closedAt,
      durationSec: raffle.def.durationSec,
      total: raffle.entrants.size,
      eligible,
      excluded,
      chatCount: raffle.chatCount,
      entrants,
      badges,
      winners: raffle.winners.map((winner) => ({
        ...personView(raffle.entrants.get(winner.uid)),
        subMonths: raffle.entrants.get(winner.uid)?.subscribed ? raffle.entrants.get(winner.uid).subMonths || 0 : 0,
        at: winner.at,
        chats: winner.chats.slice(),
        fresh: raffle.lastDraw.includes(winner.uid),
        card: winner.card !== false,
        waitFrom: winner.waitFrom ?? winner.at,
        autoStopped: Boolean(winner.autoStopped),
        waitOff: Boolean(winner.waitOff) || earlySkipped(raffle, winner), // 켜기 전 당첨자 빼기면 타이머를 보이지 않는다
        early: Boolean(winner.early),
        pausedAt: earlySkipped(raffle, winner) ? 0 : winner.pausedAt || 0,
        sub: winner.sub ? { ...winner.sub } : null,
      })),
      drawSeq: raffle.drawSeq,
      seq: {
        mode: raffle.def.sequential,
        active: seqActive(raffle),
        remaining: raffle.seqRemaining || 0,
        confirmed: seqConfirmed(seqCurrent(raffle)) || earlySkipped(raffle, seqCurrent(raffle)),
        dueAt: seqDueAt(raffle),
      },
      pool: raffle.pool.map((uid) => personView(raffle.entrants.get(uid))),
      now,
    };
  }

  // 모집 남은 시간(투표와 같은 모양). 직접 마감은 '모집 중', 끝나면 '모집 마감'(투표는 '투표 마감').
  function timerState(snap, now = Date.now()) {
    const open = snap?.status === "open" && (!snap.endsAt || now < snap.endsAt);
    if (!open) return { text: "모집 마감", tone: "ended", shake: false, running: false };
    if (!snap.endsAt) return { text: "모집 중", tone: "free", shake: false, running: true };
    const left = Math.max(0, snap.endsAt - now);
    const total = Math.max(1, snap.endsAt - snap.startedAt);
    const ratio = left / total;
    const seconds = Math.ceil(left / 1000);
    return {
      text: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`,
      tone: ratio > 0.5 ? "ok" : ratio > 0.2 ? "warn" : "danger",
      shake: left <= 10000,
      running: true,
    };
  }

  // 사람에게 보여 줄 참여 방법 한 줄.
  function howToEnter(def) {
    return def.entry === "chat" ? "아무 채팅" : `${def.command}`;
  }

  function winnerIds(raffle) {
    return raffle ? raffle.winners.map((winner) => winner.uid) : [];
  }

  // 치지직 채팅창에서 강조할 당첨자: 가장 최근 뽑기의 당첨자(한 번에 여럿이면 모두) + '채팅 없으면 다시 뽑기'로
  // 채팅을 기다리는 당첨자. 새로 뽑으면 앞 뽑기 당첨자는 (기다리는 중이 아니면) 강조를 끈다. 목표 인원을 다 뽑아도
  // 마지막 뽑기는 남는다(한 번에 다 뽑으면 볼 틈이 없으므로). 추첨을 닫거나 새 추첨이면 모두 끈다(raffle 이 없다).
  // OBS 당첨자 카드를 닫은 사람(card false — OBS 창 닫기 단추·리모컨 'OBS 카드 닫기')도 강조를 끈다.
  // ⚠ 예전에는 그 추첨의 당첨자 전원을 끝까지 강조해, 새 당첨자가 나와도 앞 당첨자 채팅이 계속 노랗게 보였다.
  function highlightIds(raffle) {
    if (!raffle) return [];
    const last = new Set(raffle.lastDraw || []);
    const waits = (raffle.def.autoRedrawSec || 0) > 0;
    return raffle.winners
      .filter((winner) => winner.card !== false && (last.has(winner.uid) || (waits && waitingIn(raffle, winner))))
      .map((winner) => winner.uid);
  }

  globalThis.CheeseChatRaffleEngine = Object.freeze({
    DEFAULT_COMMAND,
    MAX_WINNERS,
    SLOT_MAX,
    reopenRaffle,
    DEFAULT_FILTERS,
    SUB_MONTHS_MAX,
    clampSubMonths,
    subMonthsOk,
    compact,
    normalizeDefinition,
    normalizeFilters,
    subCondition,
    definitionError,
    isEntry,
    roleOf,
    createRaffle,
    isCollecting,
    applyChats,
    closeRaffle,
    extendRaffle,
    setFilters,
    eligibleIds,
    draw,
    redraw,
    setWinnerCard,
    setAutoRedraw,
    highlightIds,
    dueRedraws,
    nextRedrawAt,
    redrawMany,
    setWait,
    removeWinner,
    isWaiting,
    earlySkipped,
    REVEAL_TIMING,
    revealDuration,
    AUTO_REDRAW_CHOICES,
    SEQ_MODES,
    SEQ_NEXT_DELAY_MS,
    seqActive,
    seqDueAt,
    drawStart,
    drawNext,
    cancelSequence,
    takeSequenceRest,
    setSequential,
    AUTO_REDRAW_MIN,
    AUTO_REDRAW_MAX,
    normalizeAutoRedraw,
    snapshot,
    timerState,
    howToEnter,
    winnerIds,
    clampWinners,
  });
})();

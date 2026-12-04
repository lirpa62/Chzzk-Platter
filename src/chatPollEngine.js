// 치즈 플래터 - 채팅 투표 계산(chatPoll.js·chatPoll.html 공용, 화면 코드 없음)
// 채팅 한 줄을 표로 읽고, 한 사람의 마지막 표만 센다. 시청자 닉네임·채팅은 메모리에만 둔다.
(() => {
  "use strict";
  if (globalThis.CheeseChatPollEngine) return;

  const MAX_OPTIONS = 10;
  const DEFAULT_COMMAND = "!투표";
  const VOTER_LIST_MAX = 300; // 항목마다 화면에 넘길 최근 투표자 수(집계는 전부 센다)
  const VOTER_CHAT_MAX = 10; // 투표자마다 모아 두는 최근 채팅(채팅 보기용)
  const SPOTLIGHT_MAX = 12; // 한 번에 채팅을 보이는 투표자 수
  // 항목 색. 크로마키(초록 #00b140)를 빼는 OBS 배경에서는 초록 계열을 쓰지 않는다(글자·막대가 같이 지워졌다).
  const OPTION_COLORS = ["#00d26a", "#4dabf7", "#ffa94d", "#f783ac", "#b197fc", "#ffd43b", "#ff6b6b", "#66d9e8", "#e599f7", "#ced4da"];
  const CHROMA_COLORS = ["#4dabf7", "#ff8787", "#ffd43b", "#b197fc", "#ff922b", "#f783ac", "#ffffff", "#a5d8ff", "#e599f7", "#ced4da"];

  // 띄어쓰기·대소문자·전각 차이를 없앤 비교용 글자. '! 실패'·'!실패'·'！실패'를 같게 본다.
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

  // 투표 정의를 안전한 모양으로. 잘못된 항목은 버리고 2~10개만 받는다.
  function normalizeDefinition(raw) {
    const mode = raw?.mode === "keyword" ? "keyword" : "number";
    const command = cleanText(raw?.command, 20) || DEFAULT_COMMAND;
    const seen = new Set();
    const options = [];
    for (const option of Array.isArray(raw?.options) ? raw.options : []) {
      const label = cleanText(option?.label, 40);
      const keyword = cleanText(option?.keyword, 20);
      if (!label) continue;
      if (mode === "keyword") {
        const key = compact(keyword);
        if (!key || seen.has(key)) continue;
        seen.add(key);
      }
      options.push({ label, keyword: mode === "keyword" ? keyword : "" });
      if (options.length >= MAX_OPTIONS) break;
    }
    const duration = Math.round(Number(raw?.durationSec) || 0);
    return {
      title: cleanText(raw?.title, 60) || "채팅 투표",
      mode,
      // exact: 채팅이 명령어와 같아야 표. contains: 채팅 안에 들어 있으면 표.
      match: raw?.match === "contains" ? "contains" : "exact",
      command,
      options,
      durationSec: duration > 0 ? Math.min(3600, Math.max(5, duration)) : 0,
      // 익명: 누가 어디에 투표했는지 남기지 않는다(닉네임·배지·채팅을 모으지 않고, 중복 확인은 알아볼 수 없게 바꾼 값으로).
      anonymous: raw?.anonymous === true,
    };
  }

  // 익명 투표의 중복 확인 값: 투표마다 새로 만든 소금을 섞은 해시(32비트 두 벌). 소금은 이 투표 안에만 있고
  // 창으로 넘기지 않으므로, 같은 사람인지는 이 투표 안에서만 알고 누구인지는 되짚을 수 없다.
  function anonKey(poll, uid) {
    let a = 0x811c9dc5;
    let b = 0x01000193 ^ 0x5bd1e995;
    const text = `${poll.salt}:${uid}`;
    for (let i = 0; i < text.length; i += 1) {
      const c = text.charCodeAt(i);
      a = Math.imul(a ^ c, 0x01000193) >>> 0;
      b = Math.imul(b ^ c, 0x5bd1e995) >>> 0;
    }
    return `${a.toString(36)}${b.toString(36)}`;
  }

  function definitionError(def) {
    if (def.options.length < 2) return "항목을 두 개 이상 넣어 주세요.";
    if (def.mode === "number" && !compact(def.command)) return "명령어를 넣어 주세요.";
    return "";
  }

  // 채팅 한 줄 → 항목 번호(0부터), 표가 아니면 -1.
  // - 번호 방식: '!투표 2', '!투표2', '! 투표 2번' → 1. 명령어 뒤는 숫자(와 '번')만 허용해 '!투표 2번 할까' 같은 말은 세지 않는다.
  // - 명령어 방식: 항목의 명령어와 띄어쓰기를 빼고 같으면.
  // - '포함되면'(contains): 채팅 안 어디에 있어도 표. 명령어 방식에서 두 항목이 다 들어 있으면 애매해서 세지 않는다.
  function parseVote(def, message) {
    const text = compact(message);
    if (!text) return -1;
    const contains = def.match === "contains";
    if (def.mode === "keyword") {
      if (!contains) return def.options.findIndex((option) => compact(option.keyword) === text);
      const hits = [];
      def.options.forEach((option, index) => {
        const key = compact(option.keyword);
        if (key && text.includes(key)) hits.push(index);
      });
      return hits.length === 1 ? hits[0] : -1;
    }
    const command = compact(def.command);
    if (!command) return -1;
    let digits = "";
    if (contains) {
      const at = text.indexOf(command);
      if (at < 0) return -1;
      digits = text.slice(at + command.length).match(/^(\d{1,2})(?!\d)/)?.[1] || "";
    } else {
      if (!text.startsWith(command)) return -1;
      digits = text.slice(command.length).match(/^(\d{1,2})번?$/)?.[1] || "";
    }
    if (!digits) return -1;
    const index = Number(digits) - 1;
    return index >= 0 && index < def.options.length ? index : -1;
  }

  function createPoll(rawDef, now = Date.now()) {
    const def = normalizeDefinition(rawDef);
    return {
      id: `${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      def,
      status: "running",
      startedAt: now,
      endsAt: def.durationSec ? now + def.durationSec * 1000 : 0,
      endedAt: 0,
      votes: new Map(), // uid → 항목 번호(마지막 표). 넣은 순서 = 최근 표 순서
      people: new Map(), // uid → { nick, transparent, tIndex, vid, chats }
      nextVid: 1, // 투표자 번호(이 투표 안에서만, 창으로 넘기는 사람 구분 — 해시를 넘기지 않으려고)
      spotlight: [], // 채팅을 보이는 투표자 번호(조작 창·OBS 창 '투표자 채팅 보기')
      salt: def.anonymous ? `${Math.random().toString(36).slice(2)}${now.toString(36)}` : "",
      transparentCount: 0,
      chatCount: 0,
      voteChatCount: 0,
    };
  }

  function isOpen(poll, now = Date.now()) {
    return poll?.status === "running" && (!poll.endsAt || now < poll.endsAt);
  }

  // items: [{ uid, msg, nick, transparent, time }] (commentBlock.js 가 넘긴 모양). 바뀐 게 있으면 true.
  // 투표가 끝난 뒤에도 투표한 사람의 채팅은 모은다(채팅 보기). 표는 열려 있을 때만 센다.
  function applyChats(poll, items, now = Date.now()) {
    if (!poll) return false;
    const open = isOpen(poll, now);
    let changed = false;
    for (const item of items || []) {
      const uid = String(item?.uid || "");
      if (!uid) continue;
      const at = Number(item.time) || now;
      const voted = open && !(poll.endsAt && at > poll.endsAt) ? countVote(poll, uid, item, at) : false;
      if (voted) changed = true;
      const person = poll.people.get(uid);
      if (person) {
        person.chats.push({ msg: String(item.msg || "").slice(0, 300), time: at, emojis: item.emojis && typeof item.emojis === "object" ? item.emojis : null });
        if (person.chats.length > VOTER_CHAT_MAX) person.chats.splice(0, person.chats.length - VOTER_CHAT_MAX);
        if (poll.spotlight.includes(person.vid)) changed = true;
      }
    }
    return changed;
  }

  // 표 하나. 마감 뒤에 보낸 채팅은 세지 않는다(소켓이 늦게 닿아도 채팅 시각으로 본다). 표가 되었으면 true.
  function countVote(poll, uid, item) {
    poll.chatCount += 1;
    const index = parseVote(poll.def, item.msg);
    if (index < 0) return false;
    poll.voteChatCount += 1;
    if (poll.def.anonymous) {
      // 익명: 사람 정보(닉네임·배지·채팅)를 만들지 않고 표만 바꾼다.
      const key = anonKey(poll, uid);
      poll.votes.delete(key);
      poll.votes.set(key, index);
      return true;
    }
    // 마지막 표로 바꾼다. 지우고 다시 넣어 '최근 표' 순서도 맞춘다.
    poll.votes.delete(uid);
    poll.votes.set(uid, index);
    let person = poll.people.get(uid);
    if (!person) {
      person = { nick: "", transparent: false, tIndex: 0, vid: poll.nextVid++, chats: [] };
      poll.people.set(uid, person);
    }
    if (item.transparent && !person.tIndex) {
      person.transparent = true;
      poll.transparentCount += 1;
      person.tIndex = poll.transparentCount;
    }
    if (item.nick) person.nick = String(item.nick).slice(0, 40);
    if (Array.isArray(item.badges)) person.badges = item.badges.slice(0, 4);
    return true;
  }

  // ── 투표자 채팅 보기 ──
  function personByVid(poll, vid) {
    for (const [uid, person] of poll.people) if (person.vid === vid) return [uid, person];
    return null;
  }

  // 고른 투표자(번호)의 채팅을 보인다. 이미 있으면 빼고(누르면 켜고 끄기), 없으면 더한다.
  function toggleSpotlight(poll, vid) {
    if (!poll || !personByVid(poll, Number(vid))) return false;
    const n = Number(vid);
    const at = poll.spotlight.indexOf(n);
    if (at >= 0) poll.spotlight.splice(at, 1);
    else {
      poll.spotlight.push(n);
      if (poll.spotlight.length > SPOTLIGHT_MAX) poll.spotlight.shift();
    }
    return true;
  }

  function removeSpotlight(poll, vid) {
    const at = poll ? poll.spotlight.indexOf(Number(vid)) : -1;
    if (at < 0) return false;
    poll.spotlight.splice(at, 1);
    return true;
  }

  function clearSpotlight(poll) {
    if (!poll || !poll.spotlight.length) return false;
    poll.spotlight = [];
    return true;
  }

  // 항목마다 무작위로 count 명(option 을 주면 그 항목만)을 골라 채팅을 보인다(지금 보이던 사람은 바꾼다).
  // option: -1(모든 항목) · 항목 번호 하나 · 항목 번호 배열(고른 항목들만). 고른 항목마다 count 명씩.
  function randomSpotlight(poll, count, option = -1, random = Math.random) {
    if (!poll) return false;
    const per = Math.max(1, Math.min(SPOTLIGHT_MAX, Math.round(Number(count) || 1)));
    const listed = Array.isArray(option) ? option.filter((index) => Number.isInteger(index) && index >= 0) : Number.isInteger(option) && option >= 0 ? [option] : [];
    const only = listed.length ? new Set(listed) : null;
    const byOption = poll.def.options.map(() => []);
    for (const [uid, index] of poll.votes) byOption[index]?.push(poll.people.get(uid)?.vid);
    const picked = [];
    byOption.forEach((vids, index) => {
      if (only && !only.has(index)) return;
      const pool = vids.filter(Boolean);
      for (let i = 0; i < per && pool.length; i += 1) picked.push(pool.splice(Math.floor(random() * pool.length), 1)[0]);
    });
    poll.spotlight = picked.slice(0, SPOTLIGHT_MAX);
    return true;
  }

  function endPoll(poll, now = Date.now()) {
    if (!poll || poll.status !== "running") return false;
    poll.status = "ended";
    poll.endedAt = poll.endsAt && poll.endsAt < now ? poll.endsAt : now;
    return true;
  }

  // ── 룰렛: 마감한 투표에서 표 수에 비례한 면적의 돌림판으로 한 항목을 고른다 ──
  // 치지직 탭이 고르고(pick), 어디에 멈출지(offset: 그 칸 안 0.12~0.88 자리)와 돌린 시각(at)을 남긴다. 리모컨·OBS 는
  // 같은 값으로 같은 각도까지 돌리므로 중간에 연 창도 같은 자리에서 멈춘다. 표가 없는 항목은 돌림판에서 빠진다.
  // 느려지는 꼬리를 길게 보이려고 6.8초(예전 5.2초).
  const ROULETTE_MS = 6800;
  function spinRoulette(poll, now = Date.now(), random = Math.random) {
    if (!poll || isOpen(poll, now)) return false;
    const counts = poll.def.options.map(() => 0);
    for (const index of poll.votes.values()) counts[index] += 1;
    const total = counts.reduce((sum, n) => sum + n, 0);
    if (!total) return false;
    let r = random() * total;
    let pick = counts.findIndex((n) => {
      if (r < n) return true;
      r -= n;
      return false;
    });
    if (pick < 0) pick = counts.findLastIndex((n) => n > 0);
    const within = Math.min(1, Math.max(0, r / counts[pick]));
    poll.roulette = { id: (poll.roulette?.id || 0) + 1, pick, at: now, offset: 0.12 + within * 0.76, counts };
    return true;
  }

  // 도는 동안에는 닫지 않는다(조작 창·OBS 단추도 잠근다).
  function closeRoulette(poll, now = Date.now()) {
    if (!poll?.roulette) return false;
    if (now - poll.roulette.at < ROULETTE_MS) return false;
    poll.roulette = null;
    return true;
  }

  function extendPoll(poll, seconds, now = Date.now()) {
    // '제한 없음'(endsAt 0)은 연장하지 않는다 — 더하면 그때부터 마감이 생겨 곧 끝나 버린다.
    if (!poll || poll.status !== "running" || !poll.endsAt) return false;
    const add = Math.max(0, Math.round(Number(seconds) || 0)) * 1000;
    if (!add) return false;
    poll.endsAt = Math.max(poll.endsAt || now, now) + add;
    return true;
  }

  // 투명 닉네임의 별칭(같은 번호 = 같은 사람, 이 투표 안에서만). 실제 이름을 감출 때 쓴다.
  function aliasName(person) {
    return person?.transparent ? `투명 닉네임 ${person.tIndex}` : "";
  }

  function displayName(person) {
    if (!person) return "";
    return person.nick || aliasName(person) || "이름 모름";
  }

  // 창·OBS 로 넘기는 모양(사람 해시는 넘기지 않는다).
  function snapshot(poll, now = Date.now()) {
    if (!poll) return null;
    const counts = poll.def.options.map(() => 0);
    const voters = poll.def.options.map(() => []);
    const recent = [...poll.votes.entries()].reverse();
    for (const [uid, index] of recent) {
      counts[index] += 1;
      if (!poll.def.anonymous && voters[index].length < VOTER_LIST_MAX) {
        const person = poll.people.get(uid);
        voters[index].push({
          vid: person?.vid || 0,
          badges: person?.badges || [],
          name: displayName(person),
          alias: aliasName(person),
          transparent: Boolean(person?.transparent),
        });
      }
    }
    const total = poll.votes.size;
    return {
      id: poll.id,
      title: poll.def.title,
      mode: poll.def.mode,
      match: poll.def.match,
      command: poll.def.command,
      options: poll.def.options.map((option, index) => ({
        label: option.label,
        keyword: option.keyword,
        votes: counts[index],
        percent: total ? Math.round((counts[index] / total) * 1000) / 10 : 0,
        voters: voters[index],
      })),
      total,
      status: isOpen(poll, now) ? "running" : "ended",
      startedAt: poll.startedAt,
      endsAt: poll.endsAt,
      endedAt: poll.endedAt,
      durationSec: poll.def.durationSec,
      anonymous: Boolean(poll.def.anonymous),
      chatCount: poll.chatCount,
      voteChatCount: poll.voteChatCount,
      // 채팅을 보이는 투표자(고른 순서). option = 지금 표를 준 항목 번호(표를 바꿨으면 바뀐 항목).
      spotlight: poll.spotlight
        .map((vid) => personByVid(poll, vid))
        .filter(Boolean)
        .map(([uid, person]) => ({
          vid: person.vid,
          badges: person.badges || [],
          name: displayName(person),
          alias: aliasName(person),
          transparent: Boolean(person.transparent),
          option: poll.votes.has(uid) ? poll.votes.get(uid) : -1,
          chats: person.chats.slice(),
        })),
      roulette: poll.roulette ? { ...poll.roulette, counts: poll.roulette.counts.slice() } : null,
      now,
    };
  }

  // 남은 시간 표시: 글자·색 단계·흔들림. 남은 비율이 반 넘으면 초록, 5분의 1 넘으면 주황, 그 아래는 빨강.
  //   10초 이하면 자명종처럼 흔든다. 제한 없음·끝남은 색 단계가 없다.
  function timerState(snap, now = Date.now()) {
    const running = snap?.status === "running" && (!snap.endsAt || now < snap.endsAt);
    if (!running) return { text: "투표 마감", tone: "ended", shake: false, running: false };
    // 제한 없는 투표는 추첨의 직접 마감과 같이 '모집 중'(OBS·조작 창에서 깜빡이는 점으로 강조).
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

  function optionColor(index, chroma = false) {
    const palette = chroma ? CHROMA_COLORS : OPTION_COLORS;
    return palette[index % palette.length];
  }

  // 사람에게 보여 줄 투표 방법 한 줄.
  function howToVote(def) {
    if (def.mode === "keyword") return def.options.map((option) => option.keyword).join(" / ");
    return `${def.command} 번호`;
  }

  globalThis.CheeseChatPollEngine = Object.freeze({
    MAX_OPTIONS,
    DEFAULT_COMMAND,
    VOTER_LIST_MAX,
    compact,
    normalizeDefinition,
    definitionError,
    parseVote,
    createPoll,
    isOpen,
    applyChats,
    endPoll,
    extendPoll,
    ROULETTE_MS,
    spinRoulette,
    closeRoulette,
    toggleSpotlight,
    removeSpotlight,
    clearSpotlight,
    randomSpotlight,
    SPOTLIGHT_MAX,
    displayName,
    aliasName,
    snapshot,
    howToVote,
    timerState,
    optionColor,
    OPTION_COLORS,
    CHROMA_COLORS,
  });
})();

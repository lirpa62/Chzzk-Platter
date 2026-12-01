// 치즈 플래터 - 채팅 투표 계산(chatPoll.js·chatPoll.html 공용, 화면 코드 없음)
// 채팅 한 줄을 표로 읽고, 한 사람의 마지막 표만 센다. 시청자 닉네임·채팅은 메모리에만 둔다.
(() => {
  "use strict";
  if (globalThis.CheeseChatPollEngine) return;

  const MAX_OPTIONS = 10;
  const DEFAULT_COMMAND = "!투표";
  const VOTER_LIST_MAX = 300; // 항목마다 화면에 넘길 최근 투표자 수(집계는 전부 센다)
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
    };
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
      people: new Map(), // uid → { nick, transparent, tIndex }
      transparentCount: 0,
      chatCount: 0,
      voteChatCount: 0,
    };
  }

  function isOpen(poll, now = Date.now()) {
    return poll?.status === "running" && (!poll.endsAt || now < poll.endsAt);
  }

  // items: [{ uid, msg, nick, transparent, time }] (commentBlock.js 가 넘긴 모양). 바뀐 게 있으면 true.
  function applyChats(poll, items, now = Date.now()) {
    if (!isOpen(poll, now)) return false;
    let changed = false;
    for (const item of items || []) {
      const uid = String(item?.uid || "");
      if (!uid) continue;
      // 마감 뒤에 보낸 채팅은 세지 않는다(소켓이 늦게 닿아도 채팅 시각으로 본다).
      const at = Number(item.time) || now;
      if (poll.endsAt && at > poll.endsAt) continue;
      poll.chatCount += 1;
      const index = parseVote(poll.def, item.msg);
      if (index < 0) continue;
      poll.voteChatCount += 1;
      // 마지막 표로 바꾼다. 지우고 다시 넣어 '최근 표' 순서도 맞춘다.
      poll.votes.delete(uid);
      poll.votes.set(uid, index);
      let person = poll.people.get(uid);
      if (!person) {
        person = { nick: "", transparent: false, tIndex: 0 };
        poll.people.set(uid, person);
      }
      if (item.transparent && !person.tIndex) {
        person.transparent = true;
        poll.transparentCount += 1;
        person.tIndex = poll.transparentCount;
      }
      if (item.nick) person.nick = String(item.nick).slice(0, 40);
      if (Array.isArray(item.badges)) person.badges = item.badges.slice(0, 4);
      changed = true;
    }
    return changed;
  }

  function endPoll(poll, now = Date.now()) {
    if (!poll || poll.status !== "running") return false;
    poll.status = "ended";
    poll.endedAt = poll.endsAt && poll.endsAt < now ? poll.endsAt : now;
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
      if (voters[index].length < VOTER_LIST_MAX) {
        const person = poll.people.get(uid);
        voters[index].push({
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
      chatCount: poll.chatCount,
      voteChatCount: poll.voteChatCount,
      now,
    };
  }

  // 남은 시간 표시: 글자·색 단계·흔들림. 남은 비율이 반 넘으면 초록, 5분의 1 넘으면 주황, 그 아래는 빨강.
  //   10초 이하면 자명종처럼 흔든다. 제한 없음·끝남은 색 단계가 없다.
  function timerState(snap, now = Date.now()) {
    const running = snap?.status === "running" && (!snap.endsAt || now < snap.endsAt);
    if (!running) return { text: "종료", tone: "ended", shake: false, running: false };
    if (!snap.endsAt) return { text: "제한 없음", tone: "free", shake: false, running: true };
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

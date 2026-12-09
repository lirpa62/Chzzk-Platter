// 사다리 타기: 입력 검사·가로줄 생성·경로 계산·공개 시각. 화면과 저장소를 사용하지 않는다.
(() => {
  "use strict";
  const MAX_PLAYERS = 16;
  const TEXT_MAX = 30;
  const REVEAL_MS = 3200;
  const START_DELAY_MS = 200;
  const cleanText = (value, max = TEXT_MAX) => typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";

  function normalizeConfig(value) {
    const rows = (Array.isArray(value?.rows) ? value.rows : []).slice(0, MAX_PLAYERS)
      .map((row) => ({ name: cleanText(row?.name), result: cleanText(row?.result) }));
    return { title: cleanText(value?.title), rows };
  }

  function configError(value) {
    const rows = value?.rows;
    if (!Array.isArray(rows) || rows.length < 2 || rows.length > MAX_PLAYERS) return `참가자와 결과를 2~${MAX_PLAYERS}개씩 적어 주세요.`;
    if (rows.some((row) => !cleanText(row?.name) || !cleanText(row?.result))) return "모든 줄에 참가자 이름과 결과를 하나씩 적어 주세요.";
    return "";
  }

  function normalizeLists(value) {
    const out = [];
    for (const raw of Array.isArray(value) ? value : []) {
      const name = cleanText(raw?.name, 20);
      const config = normalizeConfig(raw);
      if (!name || configError(config) || out.some((list) => list.name === name)) continue;
      out.push({ name, ...config });
      if (out.length >= 20) break;
    }
    return out;
  }

  function createLadder() {
    return { seq: 0, board: null, runs: [] };
  }

  // 먼저 도착 칸 순서를 고르게 섞는다. 임의 가로줄을 지난 뒤 그 순서가 되도록 이웃 선을 연결한다.
  // 같은 높이의 가로줄끼리는 선을 공유하지 않아 어느 길로 갈지 애매한 교차점이 생기지 않는다.
  function makeRungs(count, random = Math.random) {
    const next = () => Math.min(1 - Number.EPSILON, Math.max(0, Number(random()) || 0));
    const target = Array.from({ length: count }, (_, i) => i);
    for (let i = count - 1; i > 0; i -= 1) {
      const j = Math.floor(next() * (i + 1));
      [target[i], target[j]] = [target[j], target[i]];
    }
    const lanes = Array.from({ length: count }, (_, i) => i);
    const rungs = [];
    const add = (row) => {
      rungs.push(row);
      for (const x of row) [lanes[x], lanes[x + 1]] = [lanes[x + 1], lanes[x]];
    };
    for (let y = 0; y < 12; y += 1) {
      const row = [];
      for (let x = 0; x < count - 1; x += 1) {
        if (next() < 0.42) { row.push(x); x += 1; }
      }
      add(row);
    }
    const rank = [];
    target.forEach((person, index) => { rank[person] = index; });
    for (let y = 0; y < count; y += 1) {
      const row = [];
      for (let x = y % 2; x < count - 1; x += 2) {
        if (rank[lanes[x]] > rank[lanes[x + 1]]) row.push(x);
      }
      add(row);
    }
    return rungs;
  }

  function trace(board, index) {
    if (!board || !Number.isInteger(index) || index < 0 || index >= board.rows.length) return [];
    let x = index;
    const points = [{ x, y: 0 }];
    board.rungs.forEach((row, at) => {
      const y = at + 1;
      points.push({ x, y });
      const left = row.includes(x - 1);
      if (left || row.includes(x)) {
        x += left ? -1 : 1;
        points.push({ x, y });
      }
    });
    points.push({ x, y: board.rungs.length + 1 });
    return points;
  }

  function isRevealing(ladder, now = Date.now()) {
    return Boolean(ladder?.runs?.some((run) => now < run.at + REVEAL_MS));
  }

  function build(ladder, value, now = Date.now(), random = Math.random) {
    if (!ladder || isRevealing(ladder, now) || configError(value)) return false;
    const config = normalizeConfig(value);
    const board = { id: ++ladder.seq, ...config, rungs: makeRungs(config.rows.length, random) };
    board.exits = board.rows.map((_, i) => trace(board, i).at(-1).x);
    ladder.board = board;
    ladder.runs = [];
    return true;
  }

  function reveal(ladder, all = false, now = Date.now()) {
    if (!ladder?.board || isRevealing(ladder, now)) return false;
    const left = ladder.board.rows.map((_, i) => i).filter((i) => !ladder.runs.some((run) => run.index === i));
    if (!left.length) return false;
    const picks = all ? left : left.slice(0, 1);
    for (const index of picks) ladder.runs.push({ index, at: now + START_DELAY_MS });
    return true;
  }

  function revealed(ladder, now = Date.now()) {
    return (ladder?.runs || []).filter((run) => now >= run.at + REVEAL_MS).map((run) => run.index);
  }

  function snapshot(ladder) {
    return ladder ? JSON.parse(JSON.stringify(ladder)) : null;
  }

  globalThis.CheeseChatLadderEngine = Object.freeze({ MAX_PLAYERS, TEXT_MAX, REVEAL_MS, START_DELAY_MS,
    cleanText, normalizeConfig, configError, normalizeLists, createLadder, makeRungs, trace, isRevealing, build, reveal, revealed, snapshot });
})();

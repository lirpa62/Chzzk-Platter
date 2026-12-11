// 사다리 타기: 입력 검사·가로줄 생성·경로 계산·공개 시각. 화면과 저장소를 사용하지 않는다.
(() => {
  "use strict";
  const MAX_PLAYERS = 48;
  const PANEL_MAX = 24;
  const SLANT_HALF = 0.3;
  const TEXT_MAX = 30;
  const REVEAL_MS = 3200;
  const START_DELAY_MS = 200;
  const cleanText = (value, max = TEXT_MAX) => typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";

  function normalizePreset(value, count) {
    if (!["order", "teams", "winner", "penalty"].includes(value?.type)) return null;
    const type = value.type;
    const min = type === "teams" ? 2 : 1;
    const n = Math.round(Number(value.count));
    return { type, count: type === "order" ? 1 : Math.max(min, Math.min(Math.max(min, count), Number.isFinite(n) ? n : min)) };
  }

  function presetResults(preset, count) {
    const set = normalizePreset(preset, count);
    if (!set) return [];
    return Array.from({ length: count }, (_, i) => set.type === "order" ? `${i + 1}번`
      : set.type === "teams" ? `${i % set.count + 1}팀`
        : set.type === "winner" ? i < set.count ? "당첨" : "미당첨" : i < set.count ? "벌칙" : "통과");
  }

  function normalizeConfig(value) {
    const rows = (Array.isArray(value?.rows) ? value.rows : []).slice(0, MAX_PLAYERS)
      .map((row) => ({ name: cleanText(row?.name), result: cleanText(row?.result) }));
    const preset = normalizePreset(value?.preset, rows.length);
    const results = presetResults(preset, rows.length);
    if (preset) rows.forEach((row, i) => { row.result = results[i]; });
    return { title: cleanText(value?.title), rows, ...(preset ? { preset } : {}) };
  }

  function configError(value) {
    const rows = value?.rows;
    if (!Array.isArray(rows) || rows.length < 2 || rows.length > MAX_PLAYERS) return `참가자와 결과를 2~${MAX_PLAYERS}개씩 적어 주세요.`;
    if (normalizeConfig(value).rows.some((row) => !row.name || !row.result)) return "모든 줄에 참가자와 결과를 하나씩 적어 주세요.";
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
  function makeSingleRungs(count, random = Math.random) {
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

  function panelsFor(count) {
    if (count <= PANEL_MAX) return [{ start: 0, count, reverse: false }];
    const upper = Math.ceil(count / 2);
    return [{ start: 0, count: upper, reverse: false }, { start: upper, count: count - upper, reverse: true }];
  }

  function shuffled(value, random = Math.random) {
    const out = [...value];
    for (let i = out.length - 1; i > 0; i -= 1) {
      const n = Math.min(1 - Number.EPSILON, Math.max(0, Number(random()) || 0));
      const j = Math.floor(n * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  function makeRungs(count, random = Math.random) {
    const groups = panelsFor(count).map((panel) => ({ ...panel, rows: makeSingleRungs(panel.count, random) }));
    const height = Math.max(...groups.map((group) => group.rows.length));
    return Array.from({ length: height }, (_, y) => groups.flatMap((group) => (group.rows[y] || []).map((x) => x + group.start)));
  }

  function nameAt(board, slot) {
    return board?.rows[board.order?.[slot] ?? slot]?.name || "";
  }

  function resultAt(board, exit) {
    return board?.rows[board.resultOrder?.[exit] ?? exit]?.result || "";
  }

  function resultFor(board, slot) {
    return resultAt(board, board?.exits[slot]);
  }

  // 결과 순번은 원래 결과 행을 쓴다. 섞기·상하 배치 뒤에도 프리셋의 숫자와 팀을 유지한다.
  function resultGroups(board, indices) {
    const people = [...(indices || [])];
    const preset = board?.preset;
    if (!preset) return [{ label: "", indices: people }];
    const resultIndex = (slot) => board.resultOrder?.[board.exits[slot]] ?? board.exits[slot];
    const personIndex = (slot) => board.order?.[slot] ?? slot;
    const rank = (slot) => preset.type === "order" ? resultIndex(slot)
      : preset.type === "teams" ? resultIndex(slot) % preset.count : resultIndex(slot) < preset.count ? 0 : 1;
    people.sort((a, b) => rank(a) - rank(b) || personIndex(a) - personIndex(b));
    if (preset.type !== "teams") return [{ label: "", indices: people }];
    const groups = [];
    for (const slot of people) {
      const label = `${rank(slot) + 1}팀`;
      if (groups.at(-1)?.label !== label) groups.push({ label, indices: [] });
      groups.at(-1).indices.push(slot);
    }
    return groups;
  }

  // 한 가로줄에는 기울어진 연결선 하나만 둔다. 높이 띠를 나눠 다른 대각선과 만나지 않게 한다.
  function rungEndpoints(board, row, edge) {
    const y = row + 1;
    const tilt = board.slants?.[row]?.includes(edge) ? ((row + edge) % 2 ? -1 : 1) * SLANT_HALF : 0;
    return [{ x: edge, y: y - tilt }, { x: edge + 1, y: y + tilt }];
  }

  function shuffleParticipants(ladder, now = Date.now(), random = Math.random) {
    if (!ladder?.board || ladder.runs.length || isRevealing(ladder, now)) return false;
    const before = ladder.board.order;
    const order = shuffled(before, random);
    // 같은 배치만 피해서 누를 때마다 참가자 위치가 바뀌게 한다.
    if (order.every((value, i) => value === before[i])) order.push(order.shift());
    ladder.board.order = order;
    ladder.board.id = ++ladder.seq;
    return true;
  }

  function trace(board, index) {
    if (!board || !Number.isInteger(index) || index < 0 || index >= board.rows.length) return [];
    let x = index;
    const points = [{ x, y: 0 }];
    board.rungs.forEach((row, at) => {
      const y = at + 1;
      const left = row.includes(x - 1);
      const edge = left ? x - 1 : row.includes(x) ? x : -1;
      if (edge >= 0) {
        const ends = rungEndpoints(board, at, edge);
        points.push(ends[left ? 1 : 0], ends[left ? 0 : 1]);
        x += left ? -1 : 1;
      } else points.push({ x, y });
    });
    points.push({ x, y: board.rungs.length + 1 });
    return points;
  }

  // 논리 좌표의 이동 거리를 써 창 비율이 달라도 같은 시각에는 같은 구간을 지난다.
  function pathProgress(board, index, progress) {
    const path = trace(board, index);
    if (!path.length) return [];
    const total = path.slice(1).reduce((sum, point, i) => sum + Math.hypot(point.x - path[i].x, point.y - path[i].y), 0);
    const ratio = Math.max(0, Math.min(1, Number(progress) || 0));
    if (ratio >= 1) return path;
    if (ratio <= 0) return [{ ...path[0] }];
    let left = total * ratio;
    const points = [{ ...path[0] }];
    for (let i = 1; i < path.length; i += 1) {
      const from = path[i - 1], to = path[i];
      const length = Math.hypot(to.x - from.x, to.y - from.y);
      if (left < length) {
        points.push({ x: from.x + (to.x - from.x) * left / length, y: from.y + (to.y - from.y) * left / length });
        break;
      }
      points.push({ ...to });
      left -= length;
    }
    return points;
  }

  function reset(ladder, now = Date.now()) {
    if (!ladder || isRevealing(ladder, now)) return false;
    ladder.seq += 1;
    ladder.board = null;
    ladder.runs = [];
    return true;
  }

  function isRevealing(ladder, now = Date.now()) {
    return Boolean(ladder?.runs?.some((run) => now < run.at + REVEAL_MS));
  }

  function build(ladder, value, now = Date.now(), random = Math.random) {
    if (!ladder || isRevealing(ladder, now) || configError(value)) return false;
    const config = normalizeConfig(value);
    const count = config.rows.length;
    const panels = panelsFor(count);
    const rungs = makeRungs(count, random);
    // 가로줄이 하나도 없는 경우에도 두 번 맞바꿔 최종 짝은 유지하면서 경로를 만든다.
    if (!rungs.some((row) => row.length)) rungs.push([0], [0]);
    const slants = rungs.map((row) => row.filter(() => random() < 0.38));
    if (!slants.some((row) => row.length)) { const at = rungs.findIndex((row) => row.length); slants[at] = [rungs[at][0]]; }
    const order = Array.from({ length: count }, (_, i) => i);
    // 상하로 나눌 때 결과를 전체에서 먼저 섞어 어느 쪽에서도 모든 결과를 받을 수 있게 한다.
    const resultOrder = panels.length > 1 ? shuffled(order, random) : [...order];
    const board = { id: ++ladder.seq, ...config, panels, order, resultOrder, rungs, slants };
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

  globalThis.CheeseChatLadderEngine = Object.freeze({ MAX_PLAYERS, PANEL_MAX, SLANT_HALF, TEXT_MAX, REVEAL_MS, START_DELAY_MS,
    cleanText, normalizePreset, presetResults, normalizeConfig, configError, normalizeLists, createLadder, panelsFor, makeRungs, shuffled, nameAt, resultAt, resultFor, resultGroups, rungEndpoints, shuffleParticipants, trace, pathProgress, reset, isRevealing, build, reveal, revealed, snapshot });
})();

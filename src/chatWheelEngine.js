// 치즈 플래터 - 항목 룰렛(chatPoll.js·chatPoll.html 공용, 화면 코드 없음)
// 스트리머가 직접 적은 항목(점심·미션·게임…)을 넓이(가중치) 비율대로 나눈 돌림판에서 하나를 고른다.
// 치지직 탭(chatPoll.js)이 고르고(pick·멈출 자리 offset·돌린 시각 at) 리모컨·OBS 창은 같은 값으로 같은 자리에 멈춘다
// (투표 룰렛과 같은 방식). 돌린 때의 항목을 spin 에 담아 두어, 돌린 뒤 항목을 고쳐도 결과는 그대로다.
// 명령어는 후원 연동(넓이 더하기)에서 쓴다 — 여기서는 담아 두기만 한다.
(() => {
  "use strict";
  if (globalThis.CheeseChatWheelEngine) return;

  const ITEM_MAX = 30;
  const LABEL_MAX = 30;
  const COMMAND_MAX = 20;
  const WEIGHT_MIN = 0.01;
  const WEIGHT_MAX = 1000000;
  const HISTORY_MAX = 50;
  // 투표 룰렛과 같은 시간(같은 그림·같은 바늘 움직임을 쓴다).
  const SPIN_MS = globalThis.CheeseChatPollEngine?.ROULETTE_MS || 6800;

  // 넓이: 0.01 ~ 1,000,000, 소수 둘째 자리까지. 숫자가 아니거나 0 이하면 1.
  function normalizeWeight(value) {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return 1;
    return Math.min(WEIGHT_MAX, Math.max(WEIGHT_MIN, Math.round(n * 100) / 100));
  }

  function cleanText(value, max) {
    return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
  }

  // 항목 목록 다듬기: 이름이 빈 줄도 남긴다(리모컨에서 적는 중인 줄). 돌릴 때는 이름 있는 줄만 쓴다.
  // id 는 줄을 가리키는 값(겹치거나 없으면 새로 붙인다).
  function normalizeItems(list) {
    const out = [];
    const seen = new Set();
    for (const raw of Array.isArray(list) ? list : []) {
      if (out.length >= ITEM_MAX) break;
      if (!raw || typeof raw !== "object") continue;
      let id = cleanText(raw.id, 24).replace(/[^\w-]/g, "");
      if (!id || seen.has(id)) id = newId(seen);
      seen.add(id);
      out.push({
        id,
        label: cleanText(raw.label, LABEL_MAX),
        command: cleanText(raw.command, COMMAND_MAX),
        weight: normalizeWeight(raw.weight),
      });
    }
    return out;
  }

  let idSeq = 0;
  function newId(seen = new Set()) {
    let id;
    do {
      idSeq += 1;
      id = `w${Date.now().toString(36)}${idSeq.toString(36)}`;
    } while (seen.has(id));
    return id;
  }

  function createWheel() {
    return { items: [], removed: [], spin: null, seq: 0, history: [] };
  }

  // 돌림판에 오르는 항목: 이름이 있고 빼지 않은 것.
  function activeItems(wheel) {
    const removed = new Set(wheel?.removed || []);
    return (wheel?.items || []).filter((item) => item.label && !removed.has(item.id));
  }

  function isSpinning(wheel, now = Date.now()) {
    return Boolean(wheel?.spin && now - wheel.spin.at < SPIN_MS);
  }

  // 리모컨에서 고친 항목 목록. 도는 동안에도 받는다(돌린 때의 항목은 spin 에 따로 있다).
  // 사라진 줄은 '뺀 항목'에서도 지운다. 바뀌었으면 true.
  function setItems(wheel, list) {
    if (!wheel) return false;
    const items = normalizeItems(list);
    const before = JSON.stringify(wheel.items);
    wheel.items = items;
    const ids = new Set(items.map((item) => item.id));
    const removed = wheel.removed.filter((id) => ids.has(id));
    const changed = before !== JSON.stringify(items) || removed.length !== wheel.removed.length;
    wheel.removed = removed;
    return changed;
  }

  // 넓이 비율대로 하나를 고른다. 두 개 이상이어야 돌린다. 도는 중이면 돌리지 않는다.
  function spinWheel(wheel, now = Date.now(), random = Math.random) {
    if (!wheel || isSpinning(wheel, now)) return false;
    const items = activeItems(wheel);
    if (items.length < 2) return false;
    const counts = items.map((item) => item.weight);
    const total = counts.reduce((sum, n) => sum + n, 0);
    let r = random() * total;
    let pick = counts.findIndex((n) => {
      if (r < n) return true;
      r -= n;
      return false;
    });
    if (pick < 0) pick = counts.length - 1;
    const within = Math.min(1, Math.max(0, r / counts[pick]));
    wheel.seq += 1;
    wheel.spin = {
      id: wheel.seq,
      pick,
      at: now,
      offset: 0.12 + within * 0.76,
      counts,
      items: items.map((item) => ({ id: item.id, label: item.label, command: item.command, weight: item.weight })),
    };
    const picked = items[pick];
    wheel.history.unshift({ id: wheel.seq, at: now, label: picked.label, command: picked.command });
    if (wheel.history.length > HISTORY_MAX) wheel.history.length = HISTORY_MAX;
    return true;
  }

  // '당첨 항목 빼고 다시': 방금 멈춘 항목을 빼고(남은 것이 둘 이상일 때) 바로 다시 돌린다.
  function spinWithoutPick(wheel, now = Date.now(), random = Math.random) {
    if (!wheel?.spin || isSpinning(wheel, now)) return false;
    const picked = wheel.spin.items[wheel.spin.pick];
    if (!picked || !wheel.items.some((item) => item.id === picked.id)) return false;
    if (wheel.removed.includes(picked.id)) return spinWheel(wheel, now, random);
    if (activeItems(wheel).length - 1 < 2) return false;
    wheel.removed.push(picked.id);
    return spinWheel(wheel, now, random);
  }

  // 뺀 항목을 모두 되돌린다(도는 중에는 하지 않는다).
  function restoreRemoved(wheel, now = Date.now()) {
    if (!wheel?.removed.length || isSpinning(wheel, now)) return false;
    wheel.removed = [];
    return true;
  }

  function clearHistory(wheel) {
    if (!wheel?.history.length) return false;
    wheel.history = [];
    return true;
  }

  // 지금 항목이 돌린 때와 같은가(같으면 돌림판에 결과를 그대로, 다르면 새 항목으로 그린 돌림판을 보인다).
  function spinMatchesItems(wheel) {
    const spin = wheel?.spin;
    if (!spin) return false;
    const now = activeItems(wheel);
    if (now.length !== spin.items.length) return false;
    return now.every((item, index) => {
      const old = spin.items[index];
      return old.id === item.id && old.label === item.label && old.weight === item.weight;
    });
  }

  // 넓이 비율(%) 글자: 1% 미만은 소수 둘째 자리까지, 그 밖에는 소수 첫째 자리까지(.0 은 뺀다).
  function percentText(weight, total) {
    if (!total) return "0%";
    const p = (weight / total) * 100;
    if (p > 0 && p < 1) return `${Math.max(0.01, Math.round(p * 100) / 100)}%`;
    return `${Math.round(p * 10) / 10}%`;
  }

  function snapshot(wheel) {
    if (!wheel) return null;
    return {
      items: wheel.items.map((item) => ({ ...item })),
      removed: [...wheel.removed],
      spin: wheel.spin ? { ...wheel.spin, counts: [...wheel.spin.counts], items: wheel.spin.items.map((item) => ({ ...item })) } : null,
      history: wheel.history.map((entry) => ({ ...entry })),
    };
  }

  globalThis.CheeseChatWheelEngine = Object.freeze({
    ITEM_MAX,
    LABEL_MAX,
    COMMAND_MAX,
    WEIGHT_MIN,
    WEIGHT_MAX,
    SPIN_MS,
    normalizeWeight,
    normalizeItems,
    newId,
    createWheel,
    activeItems,
    isSpinning,
    setItems,
    spinWheel,
    spinWithoutPick,
    restoreRemoved,
    clearHistory,
    spinMatchesItems,
    percentText,
    snapshot,
  });
})();

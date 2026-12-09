// 치즈 플래터 - 항목 룰렛(chatPoll.js·chatPoll.html 공용, 화면 코드 없음)
// 스트리머가 직접 적은 항목(점심·미션·게임…)을 넓이(가중치) 비율대로 나눈 돌림판에서 하나를 고른다.
// 치지직 탭(chatPoll.js)이 고르고(pick·멈출 자리 offset·돌린 시각 at) 리모컨·OBS 창은 같은 값으로 같은 자리에 멈춘다
// (투표 룰렛과 같은 방식). 돌린 때의 항목을 spin 에 담아 두어, 돌린 뒤 항목을 고쳐도 결과는 그대로다.
// 후원 연동: 채팅 후원 메시지가 항목 명령어와 맞으면 그 항목에 후원 치즈를 쌓고(넓이 = 기본 넓이 + 쌓인 치즈 ÷ 단위 치즈),
// 리롤 조건에 맞으면 리롤(다시 돌리기)을 하나 쌓는다. 같은 후원은 donationId 로 한 번만 센다.
(() => {
  "use strict";
  if (globalThis.CheeseChatWheelEngine) return;

  const ITEM_MAX = 30;
  const LABEL_MAX = 30;
  const COMMAND_MAX = 20;
  const WEIGHT_MIN = 0.01;
  const WEIGHT_MAX = 1000000;
  const HISTORY_MAX = 50;
  // 후원 연동
  const CHEESE_MAX = 10000000;
  const DONATION_LOG_MAX = 100;
  const DONATION_SEEN_MAX = 500;
  // 이보다 오래된 후원은 세지 않는다(다시 연결 때 지난 채팅으로 다시 오는 후원은 받는 쪽에서 이미 거른다 — 그래도 혹시).
  const DONATION_STALE_MS = 2 * 60 * 1000;
  // 자동 리롤: 결과를 보인 뒤 이만큼(숫자 타이머) 지나 다시 돌린다.
  const REROLL_DELAY_MS = 3000;
  const REROLL_LIMIT_MAX = 99;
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
    return { items: [], removed: [], spin: null, seq: 0, history: [], donation: createDonation() };
  }

  // ── 후원 연동 ──
  function cheeseInt(value, min, fallback) {
    const n = Math.round(Number(String(value ?? "").replace(/,/g, "")));
    return Number.isFinite(n) && n >= min ? Math.min(CHEESE_MAX, n) : fallback;
  }

  // 후원 연동 설정(리모컨이 저장한다). unit = 넓이 1 이 되는 치즈. match = 명령어 맞추기(exact 완전 일치 | contains 포함).
  // reroll: 금액(amountMode atLeast 이상 | exact 정확히) × 메시지(needCommand 리롤 명령어 | 상관없이),
  //   mode auto(결과를 보인 뒤 숫자 타이머 뒤 자동, limit = 연속 자동 최대 횟수·0 은 제한 없음) | manual(스트리머가 리롤·확정).
  function normalizeDonationSettings(raw) {
    const r = raw && typeof raw === "object" ? raw : {};
    const rr = r.reroll && typeof r.reroll === "object" ? r.reroll : {};
    const limit = Math.round(Number(rr.limit));
    return {
      unit: cheeseInt(r.unit, 1, 1000),
      match: r.match === "contains" ? "contains" : "exact",
      reroll: {
        on: rr.on === true,
        amount: cheeseInt(rr.amount, 1, 5000),
        amountMode: rr.amountMode === "exact" ? "exact" : "atLeast",
        needCommand: rr.needCommand !== false,
        command: cleanText(rr.command ?? "!리롤", COMMAND_MAX),
        mode: rr.mode === "manual" ? "manual" : "auto",
        limit: Number.isFinite(limit) && limit > 0 ? Math.min(REROLL_LIMIT_MAX, limit) : 0,
      },
    };
  }

  // bonus: 항목 id → 쌓인 치즈. pending: 아직 돌리지 않은 리롤 수. autoUsed: 연속 자동 리롤 수(스트리머가 돌리거나 확정하면 0).
  // nextAt: 다음 자동 리롤 시각(숫자 타이머). seen: 센 donationId(같은 후원을 두 번 세지 않게). log: 들어온 후원(메모리에만).
  function createDonation() {
    return { on: false, since: 0, blocked: "", settings: normalizeDonationSettings(null), bonus: {}, pending: 0, autoUsed: 0, nextAt: 0, seen: [], log: [], seq: 0 };
  }

  // 명령어 비교: 호환 글자 맞추기(NFKC)·대소문자·띄어쓰기 무시.
  function compactText(value) {
    return String(value ?? "").normalize("NFKC").toLowerCase().replace(/\s+/g, "");
  }

  function commandHit(message, command, match) {
    const key = compactText(command);
    if (!key) return false;
    const text = compactText(message);
    return match === "contains" ? text.includes(key) : text === key;
  }

  // 후원 메시지에 맞는 항목. 여럿이면 명령어가 가장 긴 것(같으면 앞 항목). 이름 없는 줄은 건너뛴다.
  function matchItem(items, message, match) {
    let best = null;
    let bestLength = 0;
    for (const item of items || []) {
      if (!item.label || !item.command || !commandHit(message, item.command, match)) continue;
      const length = compactText(item.command).length;
      if (length > bestLength) {
        best = item;
        bestLength = length;
      }
    }
    return best;
  }

  function rerollHit(settings, amount, message) {
    const r = settings.reroll;
    if (!r.on) return false;
    if (r.amountMode === "exact" ? amount !== r.amount : amount < r.amount) return false;
    return r.needCommand ? commandHit(message, r.command, settings.match) : true;
  }

  // 쌓인 치즈 → 더할 넓이(소수 둘째 자리).
  function bonusWeight(cheese, unit) {
    const n = Number(cheese) || 0;
    if (n <= 0) return 0;
    return Math.round((n / (unit || 1000)) * 100) / 100;
  }

  // 돌림판 넓이 = 기본 넓이 + 후원으로 더한 넓이.
  function itemWeight(item, donation) {
    const add = bonusWeight(donation?.bonus?.[item.id], donation?.settings?.unit);
    return add ? Math.round((item.weight + add) * 100) / 100 : item.weight;
  }

  // 돌림판에 오르는 항목: 이름이 있고 빼지 않은 것(넓이는 후원으로 더한 것까지).
  function activeItems(wheel) {
    const removed = new Set(wheel?.removed || []);
    return (wheel?.items || [])
      .filter((item) => item.label && !removed.has(item.id))
      .map((item) => {
        const weight = itemWeight(item, wheel?.donation);
        return weight === item.weight ? item : { ...item, weight };
      });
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

  function setDonationSettings(wheel, raw) {
    const dn = wheel?.donation;
    if (!dn) return false;
    const next = normalizeDonationSettings(raw);
    if (JSON.stringify(next) === JSON.stringify(dn.settings)) return false;
    dn.settings = next;
    if (!rerollAutoAllowed(dn)) dn.nextAt = 0;
    return true;
  }

  // 켜기·끄기. 끄면 남은 리롤은 버리고, 쌓인 넓이(bonus)는 그대로 둔다(직접 비울 때만 비운다).
  function setDonationOn(wheel, on, now = Date.now()) {
    const dn = wheel?.donation;
    if (!dn || dn.on === Boolean(on)) return false;
    dn.on = Boolean(on);
    dn.blocked = "";
    if (dn.on) dn.since = now;
    else {
      dn.pending = 0;
      dn.nextAt = 0;
      dn.autoUsed = 0;
    }
    return true;
  }

  // 금액을 셀 수 없는 상태(후원 금액 숨김 등). 빈 글자면 풀린다. 막힌 동안 들어온 후원은 세지 않는다.
  function setDonationBlocked(wheel, reason) {
    const dn = wheel?.donation;
    const text = cleanText(reason, 120);
    if (!dn || dn.blocked === text) return false;
    dn.blocked = text;
    return true;
  }

  // 후원 하나 받기: { id(donationId), amount, msg, nick, anon, time }. 센 것이면 기록 줄을, 안 센 것이면 null.
  function applyDonation(wheel, raw, now = Date.now()) {
    const dn = wheel?.donation;
    if (!dn?.on || dn.blocked || !raw) return null;
    const id = cleanText(raw.id, 80);
    if (!id || dn.seen.includes(id)) return null;
    const amount = Math.round(Number(raw.amount));
    if (!Number.isFinite(amount) || amount <= 0) return null;
    const time = Number(raw.time) || now;
    if (now - time > DONATION_STALE_MS) return null;
    dn.seen.push(id);
    if (dn.seen.length > DONATION_SEEN_MAX) dn.seen.splice(0, dn.seen.length - DONATION_SEEN_MAX);
    const msg = cleanText(raw.msg, 120);
    const item = matchItem(wheel.items, msg, dn.settings.match);
    const reroll = rerollHit(dn.settings, amount, msg);
    if (item) dn.bonus[item.id] = Math.min(CHEESE_MAX * 100, (dn.bonus[item.id] || 0) + amount);
    if (reroll) dn.pending += 1;
    dn.seq += 1;
    const entry = {
      id: dn.seq,
      at: now,
      anon: Boolean(raw.anon),
      nick: raw.anon ? "" : cleanText(raw.nick, 40),
      amount,
      msg,
      itemId: item?.id || "",
      itemLabel: item?.label || "",
      add: item ? bonusWeight(amount, dn.settings.unit) : 0,
      reroll,
    };
    dn.log.unshift(entry);
    if (dn.log.length > DONATION_LOG_MAX) dn.log.length = DONATION_LOG_MAX;
    return entry;
  }

  function clearBonus(wheel) {
    const dn = wheel?.donation;
    if (!dn || !Object.keys(dn.bonus).length) return false;
    dn.bonus = {};
    return true;
  }

  function clearDonationLog(wheel) {
    const dn = wheel?.donation;
    if (!dn?.log.length) return false;
    dn.log = [];
    return true;
  }

  function rerollAutoAllowed(dn) {
    const r = dn.settings.reroll;
    return r.mode === "auto" && (!r.limit || dn.autoUsed < r.limit);
  }

  // 자동 리롤 차례 보기(이 탭이 1초마다·채팅이 올 때마다 부른다). 도는 중이면 멈춘 뒤 REROLL_DELAY_MS, 멈춰 있으면 지금부터
  // REROLL_DELAY_MS 뒤로 시각(nextAt)을 잡고, 그 시각이 지나면 돌린다. 무엇이든 바뀌었으면 true.
  function tickReroll(wheel, now = Date.now(), random = Math.random) {
    const dn = wheel?.donation;
    if (!dn) return false;
    if (!dn.pending || !rerollAutoAllowed(dn)) {
      if (!dn.nextAt) return false;
      dn.nextAt = 0;
      return true;
    }
    if (isSpinning(wheel, now)) {
      const want = wheel.spin.at + SPIN_MS + REROLL_DELAY_MS;
      if (dn.nextAt === want) return false;
      dn.nextAt = want;
      return true;
    }
    if (!dn.nextAt) {
      dn.nextAt = now + REROLL_DELAY_MS;
      return true;
    }
    if (now < dn.nextAt || !spinWheel(wheel, now, random)) return false;
    dn.pending -= 1;
    dn.autoUsed += 1;
    dn.nextAt = 0;
    return true;
  }

  // 스트리머가 남은 리롤 하나를 돌린다(수동 모드나 연속 자동 상한에 닿았을 때).
  function rerollNext(wheel, now = Date.now(), random = Math.random) {
    const dn = wheel?.donation;
    if (!dn?.pending || !spinWheel(wheel, now, random)) return false;
    dn.pending -= 1;
    dn.nextAt = 0;
    return true;
  }

  // 확정: 남은 리롤을 버리고 지금 결과로 정한다(연속 자동 수도 0 으로).
  function rerollConfirm(wheel) {
    const dn = wheel?.donation;
    if (!dn || (!dn.pending && !dn.autoUsed && !dn.nextAt)) return false;
    dn.pending = 0;
    dn.nextAt = 0;
    dn.autoUsed = 0;
    return true;
  }

  function snapshotDonation(dn) {
    if (!dn) return null;
    return {
      on: dn.on,
      blocked: dn.blocked,
      settings: JSON.parse(JSON.stringify(dn.settings)),
      bonus: { ...dn.bonus },
      pending: dn.pending,
      autoUsed: dn.autoUsed,
      nextAt: dn.nextAt,
      log: dn.log.slice(0, 50).map((entry) => ({ ...entry })),
    };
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
      donation: snapshotDonation(wheel.donation),
    };
  }

  globalThis.CheeseChatWheelEngine = Object.freeze({
    ITEM_MAX,
    LABEL_MAX,
    COMMAND_MAX,
    WEIGHT_MIN,
    WEIGHT_MAX,
    SPIN_MS,
    REROLL_DELAY_MS,
    REROLL_LIMIT_MAX,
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
    normalizeDonationSettings,
    compactText,
    commandHit,
    matchItem,
    bonusWeight,
    itemWeight,
    setDonationSettings,
    setDonationOn,
    setDonationBlocked,
    applyDonation,
    clearBonus,
    clearDonationLog,
    tickReroll,
    rerollNext,
    rerollConfirm,
  });
})();

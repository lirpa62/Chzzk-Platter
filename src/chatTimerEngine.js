// 타이머(거꾸로 세기·스톱워치·지금 시각): 상태 바꾸기와 보일 글자 계산. 화면과 저장소를 사용하지 않는다.
// 시간은 시작 시각(startedAt)과 그때까지 쌓인 시간(base)으로만 센다. 창마다 같은 컴퓨터 시계로 계산하므로
// 치지직 탭은 상태가 바뀔 때만 보내고, 리모컨·OBS 창은 매 프레임 스스로 남은 시간을 계산한다.
(() => {
  "use strict";
  const MAX_MS = (99 * 3600 + 59 * 60 + 59) * 1000; // 99:59:59
  const MIN_DOWN_MS = 1000;
  const DEFAULT_DOWN_MS = 5 * 60 * 1000;
  const MODES = ["down", "up", "clock"];
  const LAP_MAX = 99;
  const TITLE_MAX = 30;

  const pad2 = (n) => String(n).padStart(2, "0");
  const clampMs = (value, min, max, fallback = min) => {
    const n = Math.round(Number(value));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  };

  function createTimer() {
    // fresh: 이 탭에서 아직 아무도 정하지 않음(리모컨이 기억해 둔 방식·시간을 한 번 넣는다).
    return { id: 1, mode: "down", total: DEFAULT_DOWN_MS, start: 0, end: "stop", base: 0, startedAt: 0, running: false, laps: [], fresh: true };
  }

  // sessionStorage 에서 되살릴 때(새로고침해도 도는 타이머가 이어지게).
  function normalizeTimer(raw) {
    const t = createTimer();
    if (!raw || typeof raw !== "object") return t;
    t.id = Math.max(1, Math.round(Number(raw.id)) || 1);
    t.mode = MODES.includes(raw.mode) ? raw.mode : "down";
    t.total = clampMs(raw.total, MIN_DOWN_MS, MAX_MS, DEFAULT_DOWN_MS);
    t.start = clampMs(raw.start, 0, MAX_MS, 0);
    t.end = raw.end === "over" ? "over" : "stop";
    t.running = raw.running === true && Number.isFinite(Number(raw.startedAt)) && Number(raw.startedAt) > 0;
    t.startedAt = t.running ? Number(raw.startedAt) : 0;
    t.base = Math.max(0, Number(raw.base) || 0);
    t.laps = (Array.isArray(raw.laps) ? raw.laps : [])
      .filter((lap) => Number.isFinite(Number(lap?.at)) && Number.isFinite(Number(lap?.split)))
      .slice(-LAP_MAX)
      .map((lap, i) => ({ n: Math.max(1, Math.round(Number(lap.n)) || i + 1), at: Math.max(0, Number(lap.at)), split: Math.max(0, Number(lap.split)) }));
    t.fresh = raw.fresh === true;
    return t;
  }

  function elapsed(t, now = Date.now()) {
    return Math.max(0, t.base + (t.running ? now - t.startedAt : 0));
  }

  function isIdle(t) {
    return !t.running && t.base === 0;
  }

  // 거꾸로 세기가 끝나는 시각(돌고 있을 때만, 아니면 0).
  function endsAt(t) {
    return t.mode === "down" && t.running ? t.startedAt + (t.total - t.base) : 0;
  }

  // '0에서 멈춤'이면 끝난 뒤 멈춘 상태로 바꾼다(남은 시간 0, '+1분'을 누르면 1분이 남는다).
  function settle(t, now = Date.now()) {
    if (t.mode !== "down" || t.end !== "stop" || !t.running || elapsed(t, now) < t.total) return false;
    t.base = t.total;
    t.running = false;
    t.startedAt = 0;
    return true;
  }

  function resetRun(t) {
    t.base = 0;
    t.running = false;
    t.startedAt = 0;
    t.laps = [];
    t.id += 1;
  }

  // 방식·시간·끝 동작을 한꺼번에(리모컨이 처음 붙을 때와 바꿀 때). 방식이 바뀌면 처음부터.
  // 시간(total·start)은 멈춰 있고 시작 전일 때만 바꾼다(도는 중에는 '+1분'처럼 adjust 로).
  function setup(t, value = {}, now = Date.now()) {
    let changed = false;
    if (MODES.includes(value.mode) && value.mode !== t.mode) {
      t.mode = value.mode;
      resetRun(t);
      changed = true;
    }
    if (value.end === "stop" || value.end === "over") {
      if (value.end !== t.end) {
        t.end = value.end;
        changed = true;
      }
    }
    if (isIdle(t)) {
      if (value.total !== undefined) {
        const total = clampMs(value.total, MIN_DOWN_MS, MAX_MS, t.total);
        if (total !== t.total) {
          t.total = total;
          changed = true;
        }
      }
      if (value.start !== undefined) {
        const start = clampMs(value.start, 0, MAX_MS, t.start);
        if (start !== t.start) {
          t.start = start;
          changed = true;
        }
      }
    }
    if (t.fresh) {
      t.fresh = false;
      changed = true;
    }
    if (settle(t, now)) changed = true;
    return changed;
  }

  // 시작·이어서. 거꾸로 세기가 '0에서 멈춤'으로 끝나 있으면 처음부터 다시.
  function start(t, now = Date.now()) {
    if (t.mode === "clock" || t.running) return false;
    if (t.mode === "down" && t.base >= t.total) resetRun(t);
    t.startedAt = now;
    t.running = true;
    t.fresh = false;
    return true;
  }

  function pause(t, now = Date.now()) {
    if (!t.running) return false;
    t.base = elapsed(t, now);
    t.running = false;
    t.startedAt = 0;
    return true;
  }

  function reset(t) {
    if (isIdle(t) && !t.laps.length) return false;
    resetRun(t);
    return true;
  }

  // 거꾸로 세기 시간 더하기(+)·빼기(−). 시작 전이면 정한 시간을 바꾼다.
  // 빼기는 0 아래로 내리지 않는다(이미 넘었으면 그대로). 넘은 시간을 세는 중에 더하면 다시 남은 시간이 된다.
  function adjust(t, deltaMs, now = Date.now()) {
    const delta = Math.round(Number(deltaMs));
    if (t.mode !== "down" || !Number.isFinite(delta) || !delta) return false;
    if (isIdle(t)) {
      const total = clampMs(t.total + delta, MIN_DOWN_MS, MAX_MS, t.total);
      if (total === t.total) return false;
      t.total = total;
      return true;
    }
    const e = elapsed(t, now);
    let next = delta > 0 ? e - delta : Math.min(e - delta, Math.max(e, t.total));
    // 남은 시간이 99:59:59 를 넘지 않게
    next = Math.max(next, t.total - MAX_MS);
    if (next === e) return false;
    // 앞으로 당긴 만큼은 정한 시간에서도 늘려 진행 막대가 넘치지 않게 한다.
    if (next < 0) {
      t.total = Math.min(MAX_MS, t.total - next);
      next = 0;
    }
    t.base = next;
    if (t.running) t.startedAt = now;
    settle(t, now);
    return true;
  }

  function lap(t, now = Date.now()) {
    if (t.mode !== "up" || !t.running) return false;
    const at = t.start + elapsed(t, now);
    const prev = t.laps.length ? t.laps[t.laps.length - 1] : null;
    t.laps.push({ n: (prev?.n || 0) + 1, at, split: at - (prev ? prev.at : t.start) });
    if (t.laps.length > LAP_MAX) t.laps.splice(0, t.laps.length - LAP_MAX);
    return true;
  }

  // ── 보일 글자 ───────────────────────────────────────────────────────────
  // 1시간 미만 m:ss, 이상 h:mm:ss(시는 99까지). centis 면 0.01초 자리를 따로(.37).
  function formatDuration(ms, centis = false) {
    const value = Math.max(0, Math.floor(Number(ms) || 0));
    const totalS = Math.floor(value / 1000);
    const h = Math.floor(totalS / 3600);
    const m = Math.floor(totalS / 60) % 60;
    const s = totalS % 60;
    return { main: h ? `${h}:${pad2(m)}:${pad2(s)}` : `${m}:${pad2(s)}`, cs: centis ? `.${pad2(Math.floor(value / 10) % 100)}` : "" };
  }

  const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
  // 지금 시각: hour = 24(21:41) | 12a(9:41 PM) | 12k(오후 9:41). 날짜·요일은 아래 줄.
  function formatClock(date, options = {}) {
    const d = date instanceof Date ? date : new Date(date);
    const hour = ["24", "12a", "12k"].includes(options.hour) ? options.hour : "24";
    const H = d.getHours();
    const h = hour === "24" ? pad2(H) : String(H % 12 || 12);
    const main = `${h}:${pad2(d.getMinutes())}${options.seconds === false ? "" : `:${pad2(d.getSeconds())}`}`;
    const ampm = hour === "12a" ? (H < 12 ? "AM" : "PM") : hour === "12k" ? (H < 12 ? "오전" : "오후") : "";
    const date8 = `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())}`;
    const day = WEEKDAYS[d.getDay()];
    const sub = options.date && options.weekday ? `${date8} (${day})` : options.date ? date8 : options.weekday ? `${day}요일` : "";
    return { main, ampm, sub };
  }

  function toneFor(total, remain) {
    const warnAt = Math.min(60000, total * 0.25);
    const dangerAt = Math.min(10000, total * 0.1);
    return remain <= dangerAt ? "danger" : remain <= warnAt ? "warn" : "ok";
  }

  // 그릴 값: { mode, sign, main, cs, ampm, sub, tone, ratio, ended, over, running, idle }
  // tone: ok | warn | danger(남은 시간) · over(끝남·넘은 시간) · plain(스톱워치·시각)
  // ratio: 진행 막대·링 채움(거꾸로 세기 = 남은 비율, 스톱워치·시각 = 1분 안에서 지난 비율)
  function view(t, options = {}, now = Date.now()) {
    const base = { mode: t?.mode || "down", sign: "", main: "", cs: "", ampm: "", sub: "", tone: "plain", ratio: 0, ended: false, over: false, running: Boolean(t?.running), idle: t ? isIdle(t) : true };
    if (!t) return base;
    if (t.mode === "clock") {
      const date = new Date(now);
      const clock = formatClock(date, options);
      return { ...base, ...clock, running: false, idle: false, ratio: (date.getSeconds() * 1000 + date.getMilliseconds()) / 60000 };
    }
    const e = elapsed(t, now);
    if (t.mode === "up") {
      const value = t.start + e;
      return { ...base, ...formatDuration(value, options.centis), ratio: (value % 60000) / 60000 };
    }
    const remain = t.total - e;
    if (remain <= 0) {
      if (t.end === "over") return { ...base, sign: "+", ...formatDuration(-remain, options.centis), tone: "over", ended: true, over: true };
      return { ...base, ...formatDuration(0, options.centis), tone: "over", ended: true, running: false };
    }
    // 0.01초를 보이지 않으면 초를 올림(5:00 에서 시작해 0:01 다음에 끝난다).
    const shown = options.centis ? remain : Math.ceil(remain / 1000) * 1000;
    return { ...base, ...formatDuration(shown, options.centis), tone: toneFor(t.total, remain), ratio: Math.min(1, remain / t.total) };
  }

  // 글자 칸 너비가 바뀌는 때만 다시 맞추려고: 숫자를 0 으로 바꾼 모양(같은 모양이면 너비가 같다).
  function shapeKey(v) {
    return `${v.sign}${v.ampm}${v.main}${v.cs}`.replace(/\d/g, "0");
  }

  // ── 보기 설정(리모컨이 저장, OBS 창이 읽음) ────────────────────────────────
  const SHAPES = ["number", "bar", "ring"];
  const HEX_RE = /^#[0-9a-f]{6}$/i;
  const TITLE_SIZES = ["s", "m", "l", "xl"];

  function normalizeSettings(raw) {
    const v = raw && typeof raw === "object" ? raw : {};
    const sec = (value, min, fallback) => {
      const n = Math.round(Number(value));
      return Number.isFinite(n) ? Math.min(MAX_MS / 1000, Math.max(min, n)) : fallback;
    };
    return {
      mode: MODES.includes(v.mode) ? v.mode : "down",
      downSec: sec(v.downSec, 1, DEFAULT_DOWN_MS / 1000),
      upSec: sec(v.upSec, 0, 0),
      end: v.end === "over" ? "over" : "stop",
      blink: v.blink !== false,
      centis: v.centis === true,
      shape: SHAPES.includes(v.shape) ? v.shape : "number",
      runner: v.runner === "dog" || v.runner === "off" ? v.runner : "cat",
      font: v.font === "digital" ? "digital" : "default",
      color: typeof v.color === "string" && HEX_RE.test(v.color) ? v.color.toLowerCase() : "",
      cardColor: typeof v.cardColor === "string" && HEX_RE.test(v.cardColor) ? v.cardColor.toLowerCase() : "",
      title: typeof v.title === "string" ? v.title.replace(/\s+/g, " ").trim().slice(0, TITLE_MAX) : "",
      titleSize: TITLE_SIZES.includes(v.titleSize) ? v.titleSize : "m",
      titleColor: typeof v.titleColor === "string" && HEX_RE.test(v.titleColor) ? v.titleColor.toLowerCase() : "",
      titleAlign: v.titleAlign === "left" || v.titleAlign === "right" ? v.titleAlign : "center",
      hour: ["24", "12a", "12k"].includes(v.hour) ? v.hour : "24",
      seconds: v.seconds !== false,
      date: v.date === true,
      weekday: v.weekday === true,
    };
  }

  function snapshot(t) {
    return t ? JSON.parse(JSON.stringify(t)) : null;
  }

  // ── 후원으로 시간 더하기(거꾸로 세기) ──
  // 설정(리모컨이 cheeseChatTimerDonation 에 저장): unit 치즈마다 sec 초를 더한다(모자란 금액은 버린다).
  // needCommand 면 후원 메시지에 command 가 들어 있을 때만(띄어쓰기·대소문자·호환 글자 무시, 자리 상관없음).
  // toast: OBS 카드 아래 '+1:00 · 닉네임' 알림.
  const CHEESE_MIN = 1000; // 치지직 채팅 후원 최소 금액(룰렛 후원 연동과 같다)
  const CHEESE_MAX = 10000000;
  const DONATION_SEC_MAX = 24 * 3600;
  const DONATION_LOG_MAX = 50;
  const DONATION_SEEN_MAX = 500;
  // 이보다 오래된 후원은 세지 않는다(다시 연결 때 지난 채팅으로 다시 오는 후원은 받는 쪽에서 거른다 — 그래도 혹시).
  const DONATION_STALE_MS = 2 * 60 * 1000;
  const COMMAND_MAX = 20;
  const cleanText = (value, max) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
  const compactText = (value) => String(value ?? "").normalize("NFKC").toLowerCase().replace(/\s+/g, "");

  function normalizeDonationSettings(raw) {
    const v = raw && typeof raw === "object" ? raw : {};
    const unit = Math.round(Number(String(v.unit ?? "").replace(/,/g, "")));
    const sec = Math.round(Number(v.sec));
    return {
      unit: Number.isFinite(unit) && unit >= CHEESE_MIN ? Math.min(CHEESE_MAX, unit) : 1000,
      sec: Number.isFinite(sec) && sec >= 1 ? Math.min(DONATION_SEC_MAX, sec) : 60,
      needCommand: v.needCommand === true,
      command: cleanText(v.command, COMMAND_MAX) || "!시간",
      toast: v.toast !== false,
    };
  }

  // on: 켜짐, since: 켠 시각, blocked: 막힌 까닭(후원 금액 숨김 등), seen: 센 donationId, log: 들어온 후원(최근 50개), seq: 기록 번호.
  function createDonation() {
    return { on: false, since: 0, blocked: "", seen: [], log: [], seq: 0 };
  }

  function normalizeDonation(raw) {
    const dn = createDonation();
    if (!raw || typeof raw !== "object") return dn;
    dn.on = raw.on === true;
    dn.since = Number(raw.since) || 0;
    dn.seen = Array.isArray(raw.seen) ? raw.seen.filter((id) => typeof id === "string").slice(-DONATION_SEEN_MAX) : [];
    dn.log = Array.isArray(raw.log)
      ? raw.log.filter((e) => e && typeof e === "object" && Number.isFinite(Number(e.seq))).slice(-DONATION_LOG_MAX).map((e) => ({
        seq: Number(e.seq),
        at: Number(e.at) || 0,
        nick: cleanText(e.nick, 40),
        anon: e.anon === true,
        amount: Math.max(0, Math.round(Number(e.amount) || 0)),
        add: Math.max(0, Math.round(Number(e.add) || 0)),
        reason: cleanText(e.reason, 20),
      }))
      : [];
    dn.seq = Math.max(Number(raw.seq) || 0, ...dn.log.map((e) => e.seq), 0);
    return dn;
  }

  function setDonationOn(dn, on, now = Date.now()) {
    if (!dn || dn.on === Boolean(on)) return false;
    dn.on = Boolean(on);
    dn.blocked = "";
    if (dn.on) dn.since = now;
    return true;
  }

  function setDonationBlocked(dn, reason) {
    const text = cleanText(reason, 160);
    if (!dn || dn.blocked === text) return false;
    dn.blocked = text;
    return true;
  }

  // 거꾸로 세기 남은 시간(넘은 시간이면 음수). 시작 전이면 정한 시간.
  function remainMs(t, now) {
    return isIdle(t) ? t.total : t.total - elapsed(t, now);
  }

  // 후원 하나 받기: raw = { id(donationId), amount, msg, nick, anon, time }. 처음 본 후원이면 기록 줄(더한 시간 add ms,
  // 못 더했으면 reason: mode 거꾸로 세기 아님 · low 금액 모자람 · nocommand 명령어 없음 · max 이미 99:59:59)을, 아니면 null.
  function applyDonation(t, dn, settings, raw, now = Date.now()) {
    if (!t || !dn?.on || dn.blocked || !raw) return null;
    const id = cleanText(raw.id, 80);
    if (!id || dn.seen.includes(id)) return null;
    const amount = Math.round(Number(raw.amount));
    if (!Number.isFinite(amount) || amount <= 0) return null;
    const time = Number(raw.time) || now;
    // 켜기 전 후원·오래된 후원은 세지 않는다(다시 연결 때 지난 채팅으로 다시 온다).
    if (now - time > DONATION_STALE_MS || time < dn.since - 2000) return null;
    dn.seen.push(id);
    if (dn.seen.length > DONATION_SEEN_MAX) dn.seen.splice(0, dn.seen.length - DONATION_SEEN_MAX);
    const set = normalizeDonationSettings(settings);
    const units = Math.floor(amount / set.unit);
    let reason = "";
    let add = 0;
    if (set.needCommand && !compactText(raw.msg).includes(compactText(set.command))) reason = "nocommand";
    else if (t.mode !== "down") reason = "mode";
    else if (!units) reason = "low";
    else {
      settle(t, now); // 0에서 멈춘 뒤면 남은 0 에서 더한다
      const before = remainMs(t, now);
      if (adjust(t, Math.min(MAX_MS, units * set.sec * 1000), now)) add = Math.max(0, remainMs(t, now) - before);
      if (!add) reason = "max";
    }
    dn.seq += 1;
    const entry = { seq: dn.seq, at: now, nick: raw.anon ? "" : cleanText(raw.nick, 40), anon: raw.anon === true, amount, add, reason };
    dn.log.push(entry);
    if (dn.log.length > DONATION_LOG_MAX) dn.log.splice(0, dn.log.length - DONATION_LOG_MAX);
    return entry;
  }

  function clearDonationLog(dn) {
    if (!dn?.log.length) return false;
    dn.log = [];
    return true;
  }

  globalThis.CheeseChatTimerEngine = Object.freeze({
    MAX_MS, MIN_DOWN_MS, DEFAULT_DOWN_MS, MODES, LAP_MAX, TITLE_MAX, SHAPES, TITLE_SIZES,
    createTimer, normalizeTimer, elapsed, isIdle, endsAt, settle, setup, start, pause, reset, adjust, lap,
    formatDuration, formatClock, toneFor, view, shapeKey, normalizeSettings, snapshot,
    DONATION_CHEESE_MIN: CHEESE_MIN, DONATION_SEC_MAX, DONATION_LOG_MAX,
    normalizeDonationSettings, createDonation, normalizeDonation, setDonationOn, setDonationBlocked, applyDonation, clearDonationLog,
  });
})();

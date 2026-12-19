// 타이머(타이머 = 거꾸로 세기·스톱워치·지금 시각): 상태 바꾸기와 보일 글자 계산. 화면과 저장소를 사용하지 않는다.
// 시간은 시작 시각(startedAt)과 그때까지 쌓인 시간(base)으로만 센다. 창마다 같은 컴퓨터 시계로 계산하므로
// 치지직 탭은 상태가 바뀔 때만 보내고, 리모컨·OBS 창은 매 프레임 스스로 남은 시간을 계산한다.
(() => {
  "use strict";
  const MAX_MS = (9999 * 3600 + 59 * 60 + 59) * 1000; // 9999:59:59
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
    // lapFrom: 구간 기록을 지운 순간의 값(다음 구간은 여기부터 잰다, 0 = 시작부터).
    return { id: 1, mode: "down", total: DEFAULT_DOWN_MS, start: 0, end: "stop", base: 0, startedAt: 0, running: false, laps: [], lapFrom: 0, fresh: true };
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
    t.lapFrom = clampMs(raw.lapFrom, 0, MAX_MS, 0);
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
    t.lapFrom = 0;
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

  // 시간 더하기(+)·빼기(−).
  // - 타이머(down): 남은 시간을 바꾼다. 시작 전이면 정한 시간을 바꾼다. 빼기는 0 아래로 내리지 않는다(이미 넘었으면
  //   그대로). 넘은 시간을 세는 중에 더하면 다시 남은 시간이 된다.
  // - 스톱워치(up): 지금 값을 바꾼다(0 ~ 9999:59:59). 시작 전이면 시작 시간을 바꾼다. 구간 기록은 그대로 둔다.
  function adjust(t, deltaMs, now = Date.now()) {
    const delta = Math.round(Number(deltaMs));
    if (!Number.isFinite(delta) || !delta) return false;
    if (t.mode === "up") {
      if (isIdle(t)) {
        const startMs = clampMs(t.start + delta, 0, MAX_MS, t.start);
        if (startMs === t.start) return false;
        t.start = startMs;
        return true;
      }
      const e = elapsed(t, now);
      const next = Math.min(MAX_MS - t.start, Math.max(0, e + delta));
      if (next === e) return false;
      t.base = next;
      if (t.running) t.startedAt = now;
      return true;
    }
    if (t.mode !== "down") return false;
    if (isIdle(t)) {
      const total = clampMs(t.total + delta, MIN_DOWN_MS, MAX_MS, t.total);
      if (total === t.total) return false;
      t.total = total;
      return true;
    }
    const e = elapsed(t, now);
    let next = delta > 0 ? e - delta : Math.min(e - delta, Math.max(e, t.total));
    // 남은 시간이 9999:59:59 를 넘지 않게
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
    // 시간 빼기로 지금 값이 앞 기록보다 작아질 수 있어 0 아래로는 내리지 않는다.
    t.laps.push({ n: (prev?.n || 0) + 1, at, split: Math.max(0, at - (prev ? prev.at : Math.max(t.start, t.lapFrom || 0))) });
    if (t.laps.length > LAP_MAX) t.laps.splice(0, t.laps.length - LAP_MAX);
    return true;
  }

  // 구간 기록만 지운다(스톱워치는 그대로 돈다). 다음 기록은 1번부터, 지운 순간부터 잰다(lapFrom).
  function clearLaps(t, now = Date.now()) {
    if (!t?.laps.length) return false;
    t.laps = [];
    t.lapFrom = t.start + elapsed(t, now);
    return true;
  }

  // ── 보일 글자 ───────────────────────────────────────────────────────────
  // 1시간 미만 m:ss, 이상 h:mm:ss(시는 9999까지). centis 면 0.01초 자리를 따로(.37).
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
  const GLOW_LEVELS = ["s", "m", "l"];
  // 이 컴퓨터 글꼴 이름: CSS 따옴표 안에 넣으므로 따옴표·역빗금·괄호·줄바꿈을 뺀다.
  const FAMILY_MAX = 64;
  function fontFamilyName(raw) {
    return typeof raw === "string" ? raw.replace(/["'\\;{}<>()\r\n\t]/g, "").replace(/\s+/g, " ").trim().slice(0, FAMILY_MAX) : "";
  }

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
      addSec: sec(v.addSec, 1, 300), // '직접 더하기' 시간(기본 5분)
      end: v.end === "over" ? "over" : "stop",
      blink: v.blink !== false,
      centis: v.centis === true,
      shape: SHAPES.includes(v.shape) ? v.shape : "number",
      runner: v.runner === "dog" || v.runner === "off" ? v.runner : "cat",
      // 숫자 글꼴: 기본 · 디지털 시계 · 이 컴퓨터 글꼴(fontFamily). 제목 글꼴은 따로(titleFont·titleFamily).
      font: v.font === "digital" ? "digital" : v.font === "system" && fontFamilyName(v.fontFamily) ? "system" : "default",
      fontFamily: fontFamilyName(v.fontFamily),
      titleFont: v.titleFont === "system" && fontFamilyName(v.titleFamily) ? "system" : "default",
      titleFamily: fontFamilyName(v.titleFamily),
      // 숫자 효과: 네온(글자 빛 번짐)·앰비언트(숫자 뒤 은은한 빛)는 따로 켜고 끈다. 숨쉬기 = 앰비언트가 천천히 밝아졌다 어두워짐.
      neon: v.neon === true,
      ambient: v.ambient === true,
      breathe: v.breathe !== false,
      glowLevel: GLOW_LEVELS.includes(v.glowLevel) ? v.glowLevel : "m",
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

  globalThis.CheeseChatTimerEngine = Object.freeze({
    MAX_MS, MIN_DOWN_MS, DEFAULT_DOWN_MS, MODES, LAP_MAX, TITLE_MAX, SHAPES, TITLE_SIZES, GLOW_LEVELS, FAMILY_MAX,
    createTimer, normalizeTimer, elapsed, isIdle, endsAt, settle, setup, start, pause, reset, adjust, lap, clearLaps,
    formatDuration, formatClock, toneFor, view, shapeKey, normalizeSettings, fontFamilyName, snapshot,
  });
})();

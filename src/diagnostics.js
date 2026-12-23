// 치즈 플래터 - 문제 진단 기록(공용, DOM 없음)
//
// 설정 > 문제 진단에서 기록을 시작하면, 치지직 탭(diagContent.js)이 정해진 시간 동안 재생·페이지 상태를
// 기록하고, 설정 화면이 그 기록을 요약해 복사·파일로 내보낸다. 이 파일은 양쪽과 시험이 함께 쓰는
// 순수 함수만 둔다.
//
// ⚠ 개인정보: 채팅 내용·닉네임·사용자 ID·쿠키·영상 주소 토큰은 처음부터 기록하지 않는다. 채널·영상 번호는
//   기록마다 새로 뽑은 소금(salt)으로 해시해 적고, 내보낼 때 '채널A'처럼 바꿔 적는다. 소금은 내보내지 않는다.
// ⚠ 읽기 전용: 기록하는 쪽은 이벤트·DOM·URL·속성만 읽고 플레이어 함수를 부르지 않는다.
((root) => {
  "use strict";

  const STATE_KEY = "cheeseDiagState";
  const LOG_PREFIX = "cheeseDiagLog:";
  const SCHEMA_VERSION = 1;
  const DURATIONS_MIN = Object.freeze([5, 10, 30]);
  const DEFAULT_DURATION_MIN = 10;
  const AREAS = Object.freeze(["common", "live", "vod"]);
  const CHUNK_SIZE = 200; // 저장 한 덩어리의 기록 수
  const MAX_RECORDS_PER_TAB = 8000; // 탭 하나가 남길 수 있는 기록 수(넘으면 표본은 버린다)
  const MARK_WINDOW_MS = 10000; // 문제 표시 앞뒤로 살펴볼 시간
  const STALL_MIN_MS = 300; // 이보다 짧은 멈춤(waiting→playing)은 세지 않는다
  const START_FROM_NAV_MS = 30000; // 페이지를 열거나 옮긴 뒤 이 안에 영상을 붙였으면 그때부터 처음 재생까지를 잰다
  const RATE_ZERO_RESTORE_MS = 5000; // 배속 0 뒤 이 안에 되돌아온 변화는 치지직 불러오기 동작으로 본다
  const VIEW_MODES = Object.freeze(["narrow", "wide", "full"]);
  const VIEW_LABEL = Object.freeze({ narrow: "좁은 화면", wide: "넓은 화면", full: "전체 화면" });

  // ── 상태 ──
  function randomHex(bytes = 8) {
    const out = new Uint8Array(bytes);
    try {
      root.crypto.getRandomValues(out);
    } catch {
      for (let i = 0; i < bytes; i += 1) out[i] = Math.floor(Math.random() * 256);
    }
    return [...out].map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  function createState({ durationMin = DEFAULT_DURATION_MIN, areas = AREAS, now = Date.now(), version = "" } = {}) {
    const minutes = DURATIONS_MIN.includes(Number(durationMin)) ? Number(durationMin) : DEFAULT_DURATION_MIN;
    return {
      v: SCHEMA_VERSION,
      id: randomHex(6),
      salt: randomHex(8),
      startedAt: now,
      until: now + minutes * 60000,
      stoppedAt: 0,
      durationMin: minutes,
      areas: AREAS.filter((area) => area === "common" || areas.includes(area)),
      version: String(version || ""),
    };
  }

  function normalizeState(raw) {
    if (!raw || typeof raw !== "object" || raw.v !== SCHEMA_VERSION) return null;
    if (typeof raw.id !== "string" || !/^[0-9a-f]{12}$/.test(raw.id)) return null;
    if (typeof raw.salt !== "string" || !/^[0-9a-f]{16}$/.test(raw.salt)) return null;
    const startedAt = Number(raw.startedAt);
    const until = Number(raw.until);
    if (!Number.isFinite(startedAt) || !Number.isFinite(until) || until <= startedAt) return null;
    return {
      ...raw,
      startedAt,
      until,
      stoppedAt: Number(raw.stoppedAt) || 0,
      areas: Array.isArray(raw.areas) ? raw.areas.filter((a) => AREAS.includes(a)) : ["common"],
    };
  }

  // 기록이 끝나는 시각(멈춤을 눌렀으면 그때, 아니면 정해 둔 시간)
  function endOf(state) {
    if (!state) return 0;
    return state.stoppedAt ? Math.min(state.stoppedAt, state.until) : state.until;
  }

  function isRecording(state, now = Date.now()) {
    return Boolean(state) && !state.stoppedAt && now < state.until;
  }

  function logKey(stateId, tab, chunk) {
    return `${LOG_PREFIX}${stateId}:${tab}:${chunk}`;
  }

  function parseLogKey(key) {
    const m = /^cheeseDiagLog:([0-9a-f]{12}):([0-9a-z]{4,16}):(\d{1,5})$/.exec(String(key));
    return m ? { id: m[1], tab: m[2], chunk: Number(m[3]) } : null;
  }

  // ── 가리기 ──
  // FNV-1a 32비트. 암호용이 아니라 '같은 값은 같은 별칭'만 필요하다(소금을 모르면 되돌릴 수 없다).
  function hash(text) {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i += 1) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(36).padStart(7, "0");
  }

  function maskId(salt, kind, value) {
    return `${kind}~${hash(`${salt}:${kind}:${String(value).toLowerCase()}`)}`;
  }

  // 주소는 경로만 남기고(검색어·토큰이 붙는 query·hash 는 버린다) 채널·영상 번호를 가린다.
  function sanitizePath(pathname, salt) {
    const parts = String(pathname || "/").split("/").map((part) => {
      if (!part) return part;
      if (/^[0-9a-f]{32}$/i.test(part)) return maskId(salt, "ch", part);
      if (/^\d{4,}$/.test(part)) return maskId(salt, "no", part);
      if (/^[A-Za-z0-9_-]{8,}$/.test(part) && /\d/.test(part)) return maskId(salt, "id", part);
      return part.length > 32 ? "…" : part;
    });
    return parts.join("/") || "/";
  }

  function pageKind(pathname) {
    const path = String(pathname || "");
    if (/^\/live\/[0-9a-f]{32}/i.test(path)) return "live";
    if (/^\/video\/\d+/.test(path)) return "video";
    if (/^\/lives(\/|$)/.test(path)) return "lives";
    if (/^\/[0-9a-f]{32}(\/|$)/i.test(path)) return "channel";
    if (path === "/" || path === "") return "home";
    return "other";
  }

  // 오류 글에 섞일 수 있는 주소·긴 식별자를 지운다.
  function sanitizeText(text, salt, max = 200) {
    return String(text || "")
      .replace(/https?:\/\/[^\s)'"]+/g, (url) => {
        try {
          const u = new URL(url);
          return `${u.origin}${sanitizePath(u.pathname, salt)}`;
        } catch {
          return "<url>";
        }
      })
      .replace(/\b[0-9a-f]{32}\b/gi, (id) => maskId(salt, "ch", id))
      .slice(0, max);
  }

  // ── 요약 ──
  function percentile(values, ratio) {
    const list = values.filter(Number.isFinite).sort((a, b) => a - b);
    if (!list.length) return null;
    const index = Math.min(list.length - 1, Math.max(0, Math.round((list.length - 1) * ratio)));
    return list[index];
  }

  function dist(values) {
    const list = values.filter(Number.isFinite);
    if (!list.length) return null;
    return {
      n: list.length,
      min: Math.min(...list),
      p10: percentile(list, 0.1),
      p50: percentile(list, 0.5),
      p90: percentile(list, 0.9),
      max: Math.max(...list),
    };
  }

  // 별칭을 처음 나온 순서대로 '채널A'·'영상1' 로 바꾼다.
  function aliasMap(records) {
    const map = new Map();
    let ch = 0;
    let no = 0;
    let other = 0;
    const visit = (text) => {
      for (const m of String(text || "").matchAll(/(ch|no|id)~[0-9a-z]{7}/g)) {
        if (map.has(m[0])) continue;
        if (m[1] === "ch") map.set(m[0], `채널${String.fromCharCode(65 + (ch++ % 26))}${ch > 26 ? Math.ceil(ch / 26) : ""}`);
        else if (m[1] === "no") map.set(m[0], `영상${++no}`);
        else map.set(m[0], `항목${++other}`);
      }
    };
    for (const record of records) {
      if (record.path) visit(record.path);
      if (record.msg) visit(record.msg);
    }
    return map;
  }

  function applyAliases(text, map) {
    return String(text || "").replace(/(ch|no|id)~[0-9a-z]{7}/g, (token) => map.get(token) || token);
  }

  // 재생 하나(라이브·다시보기)의 공통 집계
  function newPlay() {
    return {
      ms: 0,
      stalls: [],
      buffer: [],
      rates: 0,
      rateValues: new Set(),
      resizes: [],
      dropped: 0,
      frames: 0,
      errors: 0,
      ads: 0,
      adMs: 0,
      // 화면 모드별(좁은·넓은·전체 화면) 시청 시간·멈춤·프레임 드랍·마지막 표시 크기
      modes: Object.fromEntries(VIEW_MODES.map((mode) => [mode, { ms: 0, stalls: 0, stallMs: 0, dropped: 0, frames: 0, size: "" }])),
      viewSwitches: 0,
    };
  }

  function finishPlay(play) {
    return {
      ms: play.ms,
      stalls: play.stalls.length,
      stallMs: play.stalls.reduce((sum, x) => sum + x.ms, 0),
      stallMax: play.stalls.reduce((max, x) => Math.max(max, x.ms), 0),
      buffer: dist(play.buffer),
      rates: play.rates,
      rateValues: [...play.rateValues].sort((a, b) => a - b),
      resizes: play.resizes,
      droppedRatio: play.frames > 0 ? play.dropped / play.frames : null,
      dropped: play.dropped,
      frames: play.frames,
      errors: play.errors,
      ads: play.ads,
      adMs: play.adMs,
      modes: Object.fromEntries(VIEW_MODES.map((mode) => {
        const m = play.modes[mode];
        return [mode, { ...m, droppedRatio: m.frames > 0 ? m.dropped / m.frames : null }];
      })),
      viewSwitches: play.viewSwitches,
    };
  }

  // records: 모든 탭의 기록(시간순 정렬은 여기서 한다). 기록 모양은 diagContent.js 참고.
  function summarize(rawRecords, state = null) {
    const records = [...rawRecords].filter((r) => r && Number.isFinite(r.t)).sort((a, b) => a.t - b.t);
    const tabs = new Set(records.map((r) => r.bt || r.tab).filter(Boolean)); // 새로고침해도 같은 브라우저 탭은 하나로
    const env = records.find((r) => r.k === "env") || null;
    const start = state?.startedAt || records[0]?.t || 0;
    const end = endOf(state) || records.at(-1)?.t || start;

    // 탭마다 따로 센다(멈춤 시작·끝 짝이 탭 안에서 맞아야 한다).
    const live = {
      ...newPlay(),
      edge: [],
      latency: [],
      catchup: { auto: 0, manual: 0, entry: 0, other: 0 },
      jumps: 0,
      stallFixes: 0,
      gapSkips: 0,
      netLag: 0,
    };
    const vod = {
      ...newPlay(),
      seeks: [], // {t, tab, ms, dir, dist, n}
      startups: [], // 페이지를 열거나 옮긴 뒤 처음 재생까지 기다린 시간
      startupWithAd: 0,
      ended: 0,
      speed: { control: 0, remember: 0 },
    };
    const plays = { live, video: vod };
    const longTasks = [];
    const errors = [];
    const marks = [];
    const markModes = new Map();
    const byTab = new Map();
    const finishSeek = (s, t) => {
      const seek = s.seek;
      s.seek = null;
      vod.seeks.push({
        t: seek.t,
        tab: s.tab,
        ms: Math.max(0, t - seek.lastAt),
        dir: seek.to >= seek.from ? 1 : -1,
        dist: Math.abs(seek.to - seek.from),
        n: seek.n,
      });
    };
    for (const r of records) {
      const tab = r.tab || "?";
      if (!byTab.has(tab)) {
        byTab.set(tab, {
          tab, waitingAt: 0, waitingMode: "", lastSampleAt: 0, lastSampleKind: "", zeroAt: 0, mode: "",
          size: {}, seek: null, started: true, startAt: 0, startAd: false, navAt: 0,
        });
      }
      const s = byTab.get(tab);
      const play = plays[r.kind] || null;
      if (r.k === "view" && VIEW_MODES.includes(r.mode)) {
        const target = play || live; // 예전 기록(kind 없음)은 라이브
        if (s.mode && s.mode !== r.mode) target.viewSwitches += 1;
        s.mode = r.mode;
        if (r.size) target.modes[r.mode].size = r.size;
      }
      if (r.k === "nav") s.navAt = r.t - (Number(r.ago) > 0 ? Number(r.ago) : 0); // 문서를 연 때(첫 이동) 또는 이동한 때
      if (r.k === "mark") markModes.set(r, s.mode);
      if (r.k === "lt") longTasks.push(r);
      if (r.k === "err") errors.push(r);
      if (r.k === "mark") marks.push(r);
      if (r.k === "ad" && play && r.on) {
        play.ads += 1;
        if (!s.started) s.startAd = true;
      }
      if (r.k === "s" && play) {
        if (VIEW_MODES.includes(r.vm)) s.mode = r.vm;
        const mode = play.modes[s.mode] || null;
        const gap = s.lastSampleAt && s.lastSampleKind === r.kind && r.t - s.lastSampleAt < 10000 && !r.hidden
          ? r.t - s.lastSampleAt
          : 0;
        s.lastSampleAt = r.t;
        s.lastSampleKind = r.kind;
        if (r.ad) {
          play.adMs += gap; // 광고 동안의 본 영상은 재생·버퍼에 넣지 않는다
        } else {
          // 다시보기는 멈춰 둔 시간이 길 수 있어 재생 중인 시간만 센다(라이브는 예전대로 보는 시간).
          const counted = r.kind === "video" && r.p ? 0 : gap;
          play.ms += counted;
          if (mode) mode.ms += counted;
          if (Number.isFinite(r.ba)) play.buffer.push(r.ba);
          if (r.kind === "live" && Number.isFinite(r.le)) live.edge.push(r.le);
          if (Number.isFinite(r.df)) {
            play.dropped += r.df;
            if (mode) mode.dropped += r.df;
          }
          if (Number.isFinite(r.tf)) {
            play.frames += r.tf;
            if (mode) mode.frames += r.tf;
          }
        }
      }
      if (r.k === "v" && play) {
        const isVod = r.kind === "video";
        if (r.e === "attach") {
          s.waitingAt = 0;
          s.seek = null;
          // 붙일 때 이미 재생 중이 아니면 첫 재생까지는 '불러오기'로 따로 센다(다시보기만). 영상은 표본(2초)에서
          // 찾으므로, 페이지를 열거나 옮긴 지 얼마 안 됐으면 그때부터 잰다.
          s.started = !isVod || (r.p === 0 && Number(r.rs) >= 3);
          s.startAt = s.started ? 0 : s.navAt && r.t - s.navAt < START_FROM_NAV_MS ? s.navAt : r.t;
          s.startAd = false;
        }
        // 불러오는 동안의 탐색(이어 보기·주소의 시작 시간)은 사용자 탐색이 아니라 '처음 재생까지'에 넣는다.
        if (isVod && r.e === "seeking" && s.started) {
          if (s.seek) {
            s.seek.n += 1;
            s.seek.lastAt = r.t;
            if (Number.isFinite(r.ct)) s.seek.to = r.ct;
          } else {
            s.seek = {
              t: r.t,
              lastAt: r.t,
              from: Number.isFinite(r.from) ? r.from : 0,
              to: Number.isFinite(r.ct) ? r.ct : 0,
              paused: r.p === 1,
              n: 1,
            };
          }
          s.waitingAt = 0; // 탐색이 시작되면 그 전 기다림은 탐색 기다림으로 넘긴다
        }
        // 탐색하면 늘 곧바로 waiting 이 온다(실측) — 그 기다림은 멈춤이 아니라 '다시 재생까지'로 잰다.
        if (r.e === "waiting" && !(isVod && s.seek) && !s.waitingAt) {
          s.waitingAt = r.t;
          s.waitingMode = s.mode;
        }
        if (isVod && s.seek && ((r.e === "seeked" && s.seek.paused) || r.e === "playing" || r.e === "pause" || r.e === "emptied")) {
          finishSeek(s, r.t);
        }
        if (isVod && !s.started && (r.e === "playing" || r.e === "emptied")) {
          // 입장 광고가 끼었으면 광고 시간이 섞여 불러오기 시간으로 보지 않는다(수만 센다).
          if (r.e === "playing" && s.startAd) vod.startupWithAd += 1;
          else if (r.e === "playing") vod.startups.push({ t: s.startAt, ms: r.t - s.startAt });
          s.started = r.e === "playing";
          s.startAt = s.started ? 0 : s.startAt;
          s.waitingAt = 0;
        } else if ((r.e === "playing" || r.e === "pause" || r.e === "emptied") && s.waitingAt) {
          const ms = r.t - s.waitingAt;
          if (ms >= STALL_MIN_MS) {
            play.stalls.push({ t: s.waitingAt, ms, tab });
            if (play.modes[s.waitingMode]) {
              play.modes[s.waitingMode].stalls += 1;
              play.modes[s.waitingMode].stallMs += ms;
            }
          }
          s.waitingAt = 0;
        }
        // 치지직은 영상을 불러오는 동안 배속을 0 으로 두었다가 되돌린다(실측). 배속 변경으로 세지 않는다.
        if (r.e === "ratechange" && Number.isFinite(r.rate)) {
          if (r.rate === 0) s.zeroAt = r.t;
          else if (s.zeroAt && r.t - s.zeroAt < RATE_ZERO_RESTORE_MS) s.zeroAt = 0;
          else {
            play.rates += 1;
            play.rateValues.add(r.rate);
          }
        }
        // 영상 해상도: 기록을 시작할 때 이미 보던 화질은 resize 가 아니라 붙일 때(attach)의 값으로만 남는다.
        // 그걸 빼면 480p → 1080p 에서 1080p 만 보였다. 불러오기 전(0×0)은 버리고, 같은 값이 이어지면 한 번만.
        if ((r.e === "resize" || r.e === "attach") && /^[1-9]\d*×[1-9]\d*$/.test(String(r.size || ""))) {
          if (s.size[r.kind] !== r.size) play.resizes.push({ t: r.t, size: r.size, first: !s.size[r.kind] });
          s.size[r.kind] = r.size;
        }
        if (isVod && r.e === "ended") vod.ended += 1;
        if (r.e === "error") play.errors += 1;
      }
      if (r.k === "m") {
        if (r.e === "latency" && Number.isFinite(r.v)) live.latency.push(r.v);
        if (r.e === "catchup-start") {
          const source = ["auto", "manual", "entry"].includes(r.source) ? r.source : "other";
          live.catchup[source] += 1;
        }
        if (r.e === "live-jump") live.jumps += 1;
        if (r.e === "stall-fix") live.stallFixes += 1;
        if (r.e === "gap-skip") live.gapSkips += 1;
        if (r.e === "netlag-notice") live.netLag += 1;
        if (r.e === "vod-speed") vod.speed[r.source === "remember" ? "remember" : "control"] += 1;
      }
    }

    const stallsAll = [...live.stalls, ...vod.stalls];
    const around = (mark) => {
      const from = mark.t - MARK_WINDOW_MS;
      const to = mark.t + MARK_WINDOW_MS;
      const sameTab = (r) => !mark.tab || r.tab === mark.tab;
      const near = records.filter((r) => r.t >= from && r.t <= to && sameTab(r));
      const buffers = near.filter((r) => r.k === "s" && !r.ad && Number.isFinite(r.ba)).map((r) => r.ba);
      const tasks = near.filter((r) => r.k === "lt");
      const stalls = stallsAll.filter((x) => x.t >= from && x.t <= to && sameTab(x));
      const rates = near.filter((r) => r.k === "v" && r.e === "ratechange").map((r) => r.rate);
      const ours = near.filter((r) => r.k === "m" && r.e !== "latency").map((r) => r.e);
      return {
        t: mark.t,
        kind: mark.kind || "",
        mode: markModes.get(mark) || "",
        stalls: stalls.length,
        stallMs: stalls.reduce((sum, x) => sum + x.ms, 0),
        bufferMin: buffers.length ? Math.min(...buffers) : null,
        longTasks: tasks.length,
        longTaskMax: tasks.length ? Math.max(...tasks.map((r) => r.d)) : 0,
        rates,
        ours,
        seeks: vod.seeks.filter((x) => x.t >= from && x.t <= to && sameTab(x)).length,
        ad: near.some((r) => (r.k === "s" && r.ad) || (r.k === "ad" && r.on)),
      };
    };

    const seekMs = vod.seeks.map((x) => x.ms);
    return {
      start,
      end,
      durationMs: Math.max(0, end - start),
      records: records.length,
      tabs: tabs.size,
      areas: state?.areas || [...AREAS],
      env,
      live: {
        ...finishPlay(live),
        edge: dist(live.edge),
        latency: dist(live.latency),
        catchup: live.catchup,
        jumps: live.jumps,
        stallFixes: live.stallFixes,
        gapSkips: live.gapSkips,
        netLag: live.netLag,
      },
      vod: {
        ...finishPlay(vod),
        seeks: vod.seeks.length,
        seekForward: vod.seeks.filter((x) => x.dir > 0).length,
        seekBack: vod.seeks.filter((x) => x.dir < 0).length,
        seekWait: dist(seekMs),
        startup: dist(vod.startups.map((x) => x.ms)),
        startupWithAd: vod.startupWithAd,
        ended: vod.ended,
        speed: vod.speed,
      },
      longTasks: {
        n: longTasks.length,
        totalMs: longTasks.reduce((sum, r) => sum + (r.d || 0), 0),
        max: longTasks.reduce((max, r) => Math.max(max, r.d || 0), 0),
      },
      errors: errors.slice(0, 20).map((r) => ({ t: r.t, msg: r.msg, src: r.src })),
      errorCount: errors.length,
      marks: marks.map(around),
    };
  }

  // ── 글 ──
  const pad = (n) => String(n).padStart(2, "0");
  function clock(ms) {
    const d = new Date(ms);
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }
  function dateTime(ms) {
    const d = new Date(ms);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${clock(ms)}`;
  }
  function duration(ms) {
    const total = Math.max(0, Math.round(ms / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h) return `${h}시간 ${m}분`;
    if (m) return `${m}분 ${s}초`;
    return `${s}초`;
  }
  const sec = (v) => (Number.isFinite(v) ? `${v.toFixed(1)}초` : "-");
  const num = (v) => Number(v || 0).toLocaleString("ko-KR");

  function envLine(env) {
    if (!env) return "환경: 기록 없음";
    const parts = [
      env.browser || "",
      env.os || "",
      env.cpu ? `CPU ${env.cpu}` : "",
      env.mem ? `메모리 ${env.mem}GB` : "",
      env.screen ? `화면 ${env.screen}` : "",
    ].filter(Boolean);
    return `환경: ${parts.join(" · ")}`;
  }

  const pct = (ratio) => `${(ratio * 100).toFixed(2)}%`;

  // 라이브·다시보기 공통 줄: 화면 모드·영상 해상도·프레임 드랍·광고·오류
  function playLines(lines, play) {
    const watched = VIEW_MODES.filter((mode) => play.modes[mode].ms > 0);
    if (watched.length) {
      lines.push(
        ` - 화면 모드: ${watched.map((mode) => `${VIEW_LABEL[mode]} ${duration(play.modes[mode].ms)}`).join(" · ")}` +
        (play.viewSwitches ? ` (전환 ${play.viewSwitches}번)` : ""),
      );
      for (const mode of watched) {
        const m = play.modes[mode];
        const parts = [`멈춤 ${m.stalls}번${m.stalls ? `(${sec(m.stallMs / 1000)})` : ""}`];
        if (m.droppedRatio != null) parts.push(`프레임 드랍 ${pct(m.droppedRatio)}`);
        lines.push(`   · ${VIEW_LABEL[mode]}${m.size ? `(${m.size})` : ""}: ${parts.join(", ")}`);
      }
    }
    if (play.resizes.length) {
      const label = (size) => `${size.split("×")[1]}p`;
      const shown = play.resizes.slice(0, 8);
      lines.push(
        ` - 영상 해상도: ${shown.map((x) => `${label(x.size)}(${clock(x.t)}${x.first ? " 처음" : ""})`).join(" → ")}` +
        (play.resizes.length > shown.length ? ` 외 ${play.resizes.length - shown.length}번` : ""),
      );
    }
    if (play.droppedRatio != null) {
      lines.push(` - 프레임 드랍 ${pct(play.droppedRatio)} (${num(play.dropped)}/${num(play.frames)})`);
    }
    if (play.ads) lines.push(` - 광고 ${play.ads}번${play.adMs ? `, 약 ${duration(play.adMs)}` : ""}`);
    if (play.errors) lines.push(` - 영상 오류 ${play.errors}번`);
  }

  function stallLine(play) {
    return ` - 멈춤(버퍼링) ${play.stalls}번` +
      (play.stalls ? `, 합계 ${sec(play.stallMs / 1000)} (가장 긴 ${sec(play.stallMax / 1000)})` : "");
  }

  function bufferLine(play) {
    return play.buffer
      ? ` - 앞쪽 버퍼: 중앙 ${sec(play.buffer.p50)} · 하위 10% ${sec(play.buffer.p10)} · 최소 ${sec(play.buffer.min)}`
      : "";
  }

  function rateText(play) {
    return `배속 변경 ${play.rates}번${play.rateValues.length ? `(${play.rateValues.map((r) => `${r}×`).join(", ")})` : ""}`;
  }

  function liveLines(lines, live) {
    lines.push(`라이브 (재생 ${duration(live.ms)})`);
    if (!live.ms && !live.buffer) {
      lines.push(" - 기록 중에 라이브를 보지 않았습니다");
      return;
    }
    lines.push(stallLine(live));
    if (live.buffer) lines.push(bufferLine(live));
    if (live.latency) lines.push(` - 지연(플레이어): 중앙 ${sec(live.latency.p50)} · 상위 10% ${sec(live.latency.p90)} · 최대 ${sec(live.latency.max)}`);
    else lines.push(" - 지연(플레이어): 측정 안 함 ('실시간 따라잡기'가 켜져 있을 때 그 기능이 잰 값만 기록합니다)");
    if (live.edge) lines.push(` - 라이브 끝까지: 중앙 ${sec(live.edge.p50)} · 상위 10% ${sec(live.edge.p90)}`);
    const catchup = live.catchup.auto + live.catchup.manual + live.catchup.entry + live.catchup.other;
    lines.push(
      ` - ${rateText(live)}` +
      ` · 따라잡기 ${catchup}번(자동 ${live.catchup.auto}, 버튼 ${live.catchup.manual}, 입장 ${live.catchup.entry})` +
      ` · 즉시 이동 ${live.jumps}번 · 멈춤 복구 ${live.stallFixes}번${live.gapSkips ? ` · 빈틈 건너뛰기 ${live.gapSkips}번` : ""}`,
    );
    playLines(lines, live);
    if (live.netLag) lines.push(` - 네트워크 느림 안내 ${live.netLag}번`);
  }

  function vodLines(lines, vod) {
    lines.push(`다시보기 (재생 ${duration(vod.ms)})`);
    if (!vod.ms && !vod.buffer && !vod.seeks && !vod.startup && !vod.startupWithAd && !vod.ads) {
      lines.push(" - 기록 중에 다시보기를 보지 않았습니다");
      return;
    }
    if (vod.startup || vod.startupWithAd) {
      const parts = [];
      if (vod.startup) {
        parts.push(`${vod.startup.n}번, 중앙 ${sec(vod.startup.p50 / 1000)}` + (vod.startup.n > 1 ? ` · 가장 긴 ${sec(vod.startup.max / 1000)}` : ""));
      }
      if (vod.startupWithAd) parts.push(`입장 광고가 있던 ${vod.startupWithAd}번은 뺌`);
      lines.push(` - 페이지를 열고 처음 재생까지: ${parts.join(", ")}`);
    }
    lines.push(stallLine(vod));
    if (vod.buffer) lines.push(bufferLine(vod));
    if (vod.seeks) {
      lines.push(
        ` - 탐색 ${vod.seeks}번(앞으로 ${vod.seekForward} · 뒤로 ${vod.seekBack}): 다시 재생까지 중앙 ${sec(vod.seekWait.p50 / 1000)}` +
        ` · 상위 10% ${sec(vod.seekWait.p90 / 1000)} · 가장 긴 ${sec(vod.seekWait.max / 1000)}`,
      );
    } else {
      lines.push(" - 탐색 0번");
    }
    const speed = [];
    if (vod.speed.control) speed.push(`확장 속도 조절 ${vod.speed.control}번`);
    if (vod.speed.remember) speed.push(`속도 기억 적용 ${vod.speed.remember}번`);
    lines.push(` - ${rateText(vod)}${speed.length ? ` · ${speed.join(" · ")}` : ""}`);
    if (vod.ended) lines.push(` - 끝까지 재생 ${vod.ended}번`);
    playLines(lines, vod);
  }

  // 저장값(env.features = true, env.featuresOff = false)을 설정 화면의 스위치 켬·끔으로 푼다. 기본값과 같은 것은 뺀다.
  // ⚠ 저장값의 뜻은 키마다 다르다: 대부분 켬이지만 'XX 숨김' 값을 뒤집어 보이는 스위치(inverted)도 있다.
  // catalog: [{ key, label, inverted, defaultStored }] (settingsDiagnostics.js 가 설정 화면에서 만든다)
  function describeFeatures(env, catalog) {
    const out = { on: [], off: [], unknown: [] };
    const known = new Map((catalog || []).map((item) => [item.key, item]));
    const add = (keys, stored) => {
      for (const key of Array.isArray(keys) ? keys : []) {
        const item = known.get(key);
        if (!item) {
          out.unknown.push(`${key}=${stored}`);
          continue;
        }
        if (stored === (item.defaultStored === true)) continue;
        (stored !== (item.inverted === true) ? out.on : out.off).push(item.label ? `${item.label}(${key})` : key);
      }
    };
    add(env?.features, true);
    add(env?.featuresOff, false);
    return out;
  }

  function featureLines(env, catalog) {
    const { on, off, unknown } = describeFeatures(env, catalog);
    const lines = [];
    if (on.length) lines.push(`기본과 달리 켠 설정: ${on.join(", ")}`);
    if (off.length) lines.push(`기본과 달리 끈 설정: ${off.join(", ")}`);
    if (unknown.length) lines.push(`그 밖의 저장값: ${unknown.join(", ")}`);
    return lines;
  }

  function formatSummary(summary, { version = "", catalog = null } = {}) {
    const lines = [];
    const areas = summary.areas || AREAS;
    lines.push(`치즈 플래터 진단 요약${version ? ` (v${version})` : ""}`);
    lines.push(
      `기록: ${dateTime(summary.start)} ~ ${clock(summary.end)} (${duration(summary.durationMs)}) · ` +
      `탭 ${summary.tabs}개 · 기록 ${num(summary.records)}개 · 문제 표시 ${summary.marks.length}번`,
    );
    lines.push(envLine(summary.env));
    lines.push(...featureLines(summary.env, catalog));
    if (areas.includes("live")) {
      lines.push("");
      liveLines(lines, summary.live);
    }
    if (areas.includes("vod") && summary.vod) {
      lines.push("");
      vodLines(lines, summary.vod);
    }
    lines.push("");
    lines.push("페이지");
    lines.push(
      ` - 긴 작업(50ms 이상) ${num(summary.longTasks.n)}번, 합계 ${sec(summary.longTasks.totalMs / 1000)}` +
      (summary.longTasks.n ? `, 가장 긴 ${Math.round(summary.longTasks.max)}ms` : ""),
    );
    lines.push(` - 확장 오류 ${summary.errorCount}건`);
    for (const error of summary.errors.slice(0, 5)) lines.push(`   · ${clock(error.t)} ${error.src || ""} ${error.msg}`);
    if (summary.marks.length) {
      lines.push("");
      lines.push("문제 표시 (앞뒤 10초)");
      for (const m of summary.marks) {
        const parts = [
          `멈춤 ${m.stalls}번${m.stalls ? `(${sec(m.stallMs / 1000)})` : ""}`,
          `최소 버퍼 ${m.bufferMin == null ? "-" : sec(m.bufferMin)}`,
          `긴 작업 ${m.longTasks}번${m.longTasks ? `(최대 ${Math.round(m.longTaskMax)}ms)` : ""}`,
        ];
        if (m.kind === "video") parts.unshift("다시보기");
        else if (m.kind === "live") parts.unshift("라이브");
        if (m.mode) parts.push(VIEW_LABEL[m.mode] || m.mode);
        if (m.seeks) parts.push(`탐색 ${m.seeks}번`);
        if (m.ad) parts.push("광고 있음");
        if (m.rates.length) parts.push(`배속 ${m.rates.map((r) => `${r}×`).join("→")}`);
        if (m.ours.length) parts.push(`확장 동작 ${[...new Set(m.ours)].join(", ")}`);
        lines.push(` ⚑ ${clock(m.t)} — ${parts.join(", ")}`);
      }
    }
    return lines.join("\n");
  }

  // 파일로 내보낼 전체 기록. 소금은 넣지 않는다.
  function createExport({ state, records, version = "", exportedAt = Date.now(), catalog = null }) {
    const sorted = [...records].filter((r) => r && Number.isFinite(r.t)).sort((a, b) => a.t - b.t);
    const aliases = aliasMap(sorted);
    const masked = sorted.map((r) => {
      const out = { ...r };
      if (out.path) out.path = applyAliases(out.path, aliases);
      if (out.msg) out.msg = applyAliases(out.msg, aliases);
      return out;
    });
    const summary = summarize(masked, state);
    return {
      format: "cheese-platter-diagnostics",
      schemaVersion: SCHEMA_VERSION,
      version,
      exportedAt,
      startedAt: state?.startedAt || summary.start,
      endedAt: endOf(state) || summary.end,
      areas: state?.areas || ["common"],
      summary,
      summaryText: formatSummary(summary, { version, catalog }),
      records: masked,
    };
  }

  function exportFilename(at = Date.now()) {
    const d = new Date(at);
    return `chzzk-platter-diagnostics-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-` +
      `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.json`;
  }

  root.CheeseDiagnostics = Object.freeze({
    STATE_KEY,
    LOG_PREFIX,
    SCHEMA_VERSION,
    DURATIONS_MIN,
    DEFAULT_DURATION_MIN,
    AREAS,
    CHUNK_SIZE,
    MAX_RECORDS_PER_TAB,
    createState,
    normalizeState,
    endOf,
    isRecording,
    logKey,
    parseLogKey,
    maskId,
    sanitizePath,
    sanitizeText,
    pageKind,
    summarize,
    formatSummary,
    createExport,
    exportFilename,
    duration,
    randomHex,
  });
})(globalThis);

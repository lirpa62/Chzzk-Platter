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
  const AREAS = Object.freeze(["common", "live"]);
  const CHUNK_SIZE = 200; // 저장 한 덩어리의 기록 수
  const MAX_RECORDS_PER_TAB = 8000; // 탭 하나가 남길 수 있는 기록 수(넘으면 표본은 버린다)
  const MARK_WINDOW_MS = 10000; // 문제 표시 앞뒤로 살펴볼 시간
  const STALL_MIN_MS = 300; // 이보다 짧은 멈춤(waiting→playing)은 세지 않는다
  const RATE_ZERO_RESTORE_MS = 5000;
  const VIEW_MODES = Object.freeze(["narrow", "wide", "full"]);
  const VIEW_LABEL = Object.freeze({ narrow: "좁은 화면", wide: "넓은 화면", full: "전체 화면" }); // 배속 0 뒤 이 안에 되돌아온 변화는 치지직 불러오기 동작으로 본다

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

  // records: 모든 탭의 기록(시간순 정렬은 여기서 한다). 기록 모양은 diagContent.js 참고.
  function summarize(rawRecords, state = null) {
    const records = [...rawRecords].filter((r) => r && Number.isFinite(r.t)).sort((a, b) => a.t - b.t);
    const tabs = new Set(records.map((r) => r.bt || r.tab).filter(Boolean)); // 새로고침해도 같은 브라우저 탭은 하나로
    const env = records.find((r) => r.k === "env") || null;
    const start = state?.startedAt || records[0]?.t || 0;
    const end = endOf(state) || records.at(-1)?.t || start;

    // 라이브: 탭마다 따로 센다(멈춤 시작·끝 짝이 탭 안에서 맞아야 한다).
    const live = {
      ms: 0,
      stalls: [],
      buffer: [],
      edge: [],
      latency: [],
      rates: 0,
      rateValues: new Set(),
      resizes: [],
      dropped: 0,
      frames: 0,
      catchup: { auto: 0, manual: 0, entry: 0, other: 0 },
      jumps: 0,
      stallFixes: 0,
      netLag: 0,
      errors: 0,
    };
    const longTasks = [];
    const errors = [];
    const marks = [];
    // 화면 모드별(좁은·넓은·전체 화면) 시청 시간·멈춤·떨어진 프레임·마지막 표시 크기
    const modes = Object.fromEntries(VIEW_MODES.map((mode) => [mode, { ms: 0, stalls: 0, stallMs: 0, dropped: 0, frames: 0, size: "" }]));
    let viewSwitches = 0;
    const markModes = new Map();
    const byTab = new Map();
    for (const r of records) {
      const tab = r.tab || "?";
      if (!byTab.has(tab)) byTab.set(tab, { waitingAt: 0, waitingMode: "", lastSampleAt: 0, lastKind: "", zeroAt: 0, mode: "", size: "" });
      const s = byTab.get(tab);
      if (r.k === "nav") s.lastKind = r.kind;
      if (r.k === "view" && VIEW_MODES.includes(r.mode)) {
        if (s.mode && s.mode !== r.mode) viewSwitches += 1;
        s.mode = r.mode;
        if (r.size) modes[r.mode].size = r.size;
      }
      if (r.k === "mark") markModes.set(r, s.mode);
      if (r.k === "lt") longTasks.push(r);
      if (r.k === "err") errors.push(r);
      if (r.k === "mark") marks.push(r);
      if (r.k === "s" && r.kind === "live") {
        if (VIEW_MODES.includes(r.vm)) s.mode = r.vm;
        const mode = modes[s.mode] || null;
        if (s.lastSampleAt && r.t - s.lastSampleAt < 10000 && !r.hidden) {
          live.ms += r.t - s.lastSampleAt;
          if (mode) mode.ms += r.t - s.lastSampleAt;
        }
        s.lastSampleAt = r.t;
        if (Number.isFinite(r.ba)) live.buffer.push(r.ba);
        if (Number.isFinite(r.le)) live.edge.push(r.le);
        if (Number.isFinite(r.df)) {
          live.dropped += r.df;
          if (mode) mode.dropped += r.df;
        }
        if (Number.isFinite(r.tf)) {
          live.frames += r.tf;
          if (mode) mode.frames += r.tf;
        }
      }
      if (r.k === "v" && r.kind === "live") {
        if (r.e === "waiting" && !s.waitingAt) {
          s.waitingAt = r.t;
          s.waitingMode = s.mode;
        }
        if ((r.e === "playing" || r.e === "pause" || r.e === "emptied") && s.waitingAt) {
          const ms = r.t - s.waitingAt;
          if (ms >= STALL_MIN_MS) {
            live.stalls.push({ t: s.waitingAt, ms });
            if (modes[s.waitingMode]) {
              modes[s.waitingMode].stalls += 1;
              modes[s.waitingMode].stallMs += ms;
            }
          }
          s.waitingAt = 0;
        }
        // 치지직은 영상을 불러오는 동안 배속을 0 으로 두었다가 되돌린다(실측). 배속 변경으로 세지 않는다.
        if (r.e === "ratechange" && Number.isFinite(r.rate)) {
          if (r.rate === 0) s.zeroAt = r.t;
          else if (s.zeroAt && r.t - s.zeroAt < RATE_ZERO_RESTORE_MS) s.zeroAt = 0;
          else {
            live.rates += 1;
            live.rateValues.add(r.rate);
          }
        }
        // 영상 해상도: 기록을 시작할 때 이미 보던 화질은 resize 가 아니라 붙일 때(attach)의 값으로만 남는다.
        // 그걸 빼면 480p → 1080p 에서 1080p 만 보였다. 불러오기 전(0×0)은 버리고, 같은 값이 이어지면 한 번만.
        if ((r.e === "resize" || r.e === "attach") && /^[1-9]\d*×[1-9]\d*$/.test(String(r.size || ""))) {
          if (s.size !== r.size) live.resizes.push({ t: r.t, size: r.size, first: !s.size });
          s.size = r.size;
        }
        if (r.e === "error") live.errors += 1;
      }
      if (r.k === "m") {
        if (r.e === "latency" && Number.isFinite(r.v)) live.latency.push(r.v);
        if (r.e === "catchup-start") {
          const source = ["auto", "manual", "entry"].includes(r.source) ? r.source : "other";
          live.catchup[source] += 1;
        }
        if (r.e === "live-jump") live.jumps += 1;
        if (r.e === "stall-fix") live.stallFixes += 1;
        if (r.e === "netlag-notice") live.netLag += 1;
      }
    }

    const around = (mark) => {
      const from = mark.t - MARK_WINDOW_MS;
      const to = mark.t + MARK_WINDOW_MS;
      const near = records.filter((r) => r.t >= from && r.t <= to && (!mark.tab || r.tab === mark.tab));
      const buffers = near.filter((r) => r.k === "s" && Number.isFinite(r.ba)).map((r) => r.ba);
      const tasks = near.filter((r) => r.k === "lt");
      const stalls = live.stalls.filter((x) => x.t >= from && x.t <= to);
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
      };
    };

    return {
      start,
      end,
      durationMs: Math.max(0, end - start),
      records: records.length,
      tabs: tabs.size,
      env,
      live: {
        ms: live.ms,
        stalls: live.stalls.length,
        stallMs: live.stalls.reduce((sum, x) => sum + x.ms, 0),
        stallMax: live.stalls.reduce((max, x) => Math.max(max, x.ms), 0),
        buffer: dist(live.buffer),
        edge: dist(live.edge),
        latency: dist(live.latency),
        rates: live.rates,
        rateValues: [...live.rateValues].sort((a, b) => a - b),
        resizes: live.resizes,
        droppedRatio: live.frames > 0 ? live.dropped / live.frames : null,
        dropped: live.dropped,
        frames: live.frames,
        catchup: live.catchup,
        jumps: live.jumps,
        stallFixes: live.stallFixes,
        netLag: live.netLag,
        errors: live.errors,
        modes: Object.fromEntries(VIEW_MODES.map((mode) => {
          const m = modes[mode];
          return [mode, { ...m, droppedRatio: m.frames > 0 ? m.dropped / m.frames : null }];
        })),
        viewSwitches,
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

  function formatSummary(summary, { version = "" } = {}) {
    const lines = [];
    const live = summary.live;
    lines.push(`치즈 플래터 진단 요약${version ? ` (v${version})` : ""}`);
    lines.push(
      `기록: ${dateTime(summary.start)} ~ ${clock(summary.end)} (${duration(summary.durationMs)}) · ` +
      `탭 ${summary.tabs}개 · 기록 ${num(summary.records)}개 · 문제 표시 ${summary.marks.length}번`,
    );
    lines.push(envLine(summary.env));
    if (summary.env?.features?.length) lines.push(`꺼 둔 기능: ${summary.env.features.join(", ")}`);
    lines.push("");
    lines.push(`라이브 (재생 ${duration(live.ms)})`);
    if (!live.ms && !live.buffer) {
      lines.push(" - 기록 중에 라이브를 보지 않았습니다");
    } else {
      lines.push(
        ` - 멈춤(버퍼링) ${live.stalls}번` +
        (live.stalls ? `, 합계 ${sec(live.stallMs / 1000)} (가장 긴 ${sec(live.stallMax / 1000)})` : ""),
      );
      if (live.buffer) lines.push(` - 앞쪽 버퍼: 중앙 ${sec(live.buffer.p50)} · 하위 10% ${sec(live.buffer.p10)} · 최소 ${sec(live.buffer.min)}`);
      if (live.latency) lines.push(` - 지연(플레이어): 중앙 ${sec(live.latency.p50)} · 상위 10% ${sec(live.latency.p90)} · 최대 ${sec(live.latency.max)}`);
      else lines.push(" - 지연(플레이어): 측정 안 함 ('실시간 따라잡기'가 켜져 있을 때 그 기능이 잰 값만 기록합니다)");
      if (live.edge) lines.push(` - 라이브 끝까지: 중앙 ${sec(live.edge.p50)} · 상위 10% ${sec(live.edge.p90)}`);
      const catchup = live.catchup.auto + live.catchup.manual + live.catchup.entry + live.catchup.other;
      lines.push(
        ` - 배속 변경 ${live.rates}번${live.rateValues.length ? `(${live.rateValues.map((r) => `${r}×`).join(", ")})` : ""}` +
        ` · 따라잡기 ${catchup}번(자동 ${live.catchup.auto}, 버튼 ${live.catchup.manual}, 입장 ${live.catchup.entry})` +
        ` · 즉시 이동 ${live.jumps}번 · 멈춤 복구 ${live.stallFixes}번`,
      );
      const watched = VIEW_MODES.filter((mode) => live.modes[mode].ms > 0);
      if (watched.length) {
        lines.push(
          ` - 화면 모드: ${watched.map((mode) => `${VIEW_LABEL[mode]} ${duration(live.modes[mode].ms)}`).join(" · ")}` +
          (live.viewSwitches ? ` (전환 ${live.viewSwitches}번)` : ""),
        );
        for (const mode of watched) {
          const m = live.modes[mode];
          const parts = [`멈춤 ${m.stalls}번${m.stalls ? `(${sec(m.stallMs / 1000)})` : ""}`];
          if (m.droppedRatio != null) parts.push(`떨어진 프레임 ${(m.droppedRatio * 100).toFixed(2)}%`);
          lines.push(`   · ${VIEW_LABEL[mode]}${m.size ? `(${m.size})` : ""}: ${parts.join(", ")}`);
        }
      }
      if (live.resizes.length) {
        const label = (size) => `${size.split("×")[1]}p`;
        const shown = live.resizes.slice(0, 8);
        lines.push(
          ` - 영상 해상도: ${shown.map((x) => `${label(x.size)}(${clock(x.t)}${x.first ? " 처음" : ""})`).join(" → ")}` +
          (live.resizes.length > shown.length ? ` 외 ${live.resizes.length - shown.length}번` : ""),
        );
      }
      if (live.droppedRatio != null) {
        lines.push(` - 떨어진 프레임 ${(live.droppedRatio * 100).toFixed(2)}% (${num(live.dropped)}/${num(live.frames)})`);
      }
      if (live.netLag) lines.push(` - 네트워크 느림 안내 ${live.netLag}번`);
      if (live.errors) lines.push(` - 영상 오류 ${live.errors}번`);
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
        if (m.mode) parts.push(VIEW_LABEL[m.mode] || m.mode);
        if (m.rates.length) parts.push(`배속 ${m.rates.map((r) => `${r}×`).join("→")}`);
        if (m.ours.length) parts.push(`확장 동작 ${[...new Set(m.ours)].join(", ")}`);
        lines.push(` ⚑ ${clock(m.t)} — ${parts.join(", ")}`);
      }
    }
    return lines.join("\n");
  }

  // 파일로 내보낼 전체 기록. 소금은 넣지 않는다.
  function createExport({ state, records, version = "", exportedAt = Date.now() }) {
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
      summaryText: formatSummary(summary, { version }),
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

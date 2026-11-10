// 문제 진단 기록: 공용 모듈(diagnostics.js) 순수 함수 + 연결·안전 정적 확인.
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
let passed = 0;
function check(ok, message) {
  if (!ok) throw new Error(`FAIL ${message}`);
  passed += 1;
  console.log(`  PASS ${message}`);
}

const sandbox = { crypto: require("crypto").webcrypto, URL, Date, Math };
sandbox.globalThis = sandbox;
vm.runInNewContext(read("src/diagnostics.js"), sandbox);
const D = sandbox.CheeseDiagnostics;

// ── 상태 ──
{
  const now = 1_800_000_000_000;
  const state = D.createState({ durationMin: 5, areas: ["live", "bogus"], now, version: "9.9.9" });
  check(/^[0-9a-f]{12}$/.test(state.id) && /^[0-9a-f]{16}$/.test(state.salt), "기록마다 새 id·소금을 뽑는다");
  check(state.until - state.startedAt === 5 * 60000 && state.areas.join() === "common,live", "기록 시간·영역(공통은 늘 포함, 모르는 영역은 버림)");
  check(D.createState({ durationMin: 7, now }).durationMin === 10, "정해 둔 시간(5·10·30분)이 아니면 10분");
  check(D.isRecording(state, now + 1000) && !D.isRecording(state, state.until), "정해 둔 시간이 지나면 기록 중이 아니다");
  check(!D.isRecording({ ...state, stoppedAt: now + 1 }, now + 2), "멈춤을 누르면 기록 중이 아니다");
  check(D.normalizeState({ ...state, v: 0 }) === null && D.normalizeState({ ...state, id: "x" }) === null, "모양이 다른 상태는 버린다");
  check(D.endOf({ ...state, stoppedAt: now + 30000 }) === now + 30000 && D.endOf(state) === state.until, "끝난 시각");
  const key = D.logKey(state.id, "ab12cd34", 3);
  const parsed = D.parseLogKey(key);
  check(parsed && parsed.id === state.id && parsed.tab === "ab12cd34" && parsed.chunk === 3 && D.parseLogKey("cheeseDiagLog:zz") === null, "기록 덩어리 키");
}

// ── 가리기 ──
{
  const salt = "0123456789abcdef";
  const ch = "0123456789abcdef0123456789abcdef";
  const masked = D.sanitizePath(`/live/${ch}`, salt);
  check(/^\/live\/ch~[0-9a-z]{7}$/.test(masked) && !masked.includes(ch), "채널 ID 를 가린다");
  check(D.sanitizePath(`/live/${ch.toUpperCase()}`, salt) === masked, "같은 채널은 같은 별칭(대소문자 무관)");
  check(D.sanitizePath(`/live/${ch}`, "fedcba9876543210") !== masked, "소금이 다르면 별칭도 다르다");
  check(/^\/video\/no~[0-9a-z]{7}$/.test(D.sanitizePath("/video/12345678", salt)), "영상 번호를 가린다");
  check(D.sanitizePath("/lives", salt) === "/lives" && D.sanitizePath("/", salt) === "/", "일반 경로는 그대로");
  const text = D.sanitizeText(`fail https://api.chzzk.naver.com/service/v3/channels/${ch}/live-detail?token=SECRET x`, salt);
  check(!text.includes(ch) && !text.includes("SECRET") && text.includes("https://api.chzzk.naver.com/service/v3/channels/ch~"), "오류 글의 주소는 경로만 남기고 가린다");
  check(D.pageKind(`/live/${ch}`) === "live" && D.pageKind("/video/1234") === "video" && D.pageKind("/lives") === "lives" && D.pageKind(`/${ch}`) === "channel", "페이지 종류");
}

// ── 요약 ──
const T0 = 1_800_000_000_000;
const state = { ...D.createState({ now: T0, durationMin: 10 }), stoppedAt: T0 + 120000 };
const live = `/live/${"a".repeat(32)}`;
const rec = (dt, r, tab = "t1") => ({ t: T0 + dt, tab, bt: tab, ...r });
const records = [
  rec(0, { k: "env", browser: "Chrome 150", os: "Windows", cpu: 8, mem: 8, screen: "1920×1080@1x", features: ["audioMixer"] }),
  rec(10, { k: "nav", path: D.sanitizePath(live, state.salt), kind: "live" }),
  rec(20, { k: "view", kind: "live", mode: "narrow", size: "1006×566", dpr: 1 }),
  rec(30000, { k: "view", kind: "live", mode: "full", size: "1920×1080", dpr: 1 }),
  ...Array.from({ length: 30 }, (_, i) => rec(2000 + i * 2000, { k: "s", kind: "live", vm: 2000 + i * 2000 < 30000 ? "narrow" : "full", ba: i === 10 ? 0.2 : 2.5, le: 3, rate: 1, rs: 4, p: 0, hidden: 0, df: i ? 1 : null, tf: i ? 120 : null })),
  rec(21000, { k: "v", kind: "live", e: "waiting", ba: 0.1 }),
  rec(23100, { k: "v", kind: "live", e: "playing", ba: 1.0 }),
  rec(30000, { k: "v", kind: "live", e: "waiting", ba: 0.3 }),
  rec(30100, { k: "v", kind: "live", e: "playing", ba: 0.5 }), // 300ms 미만은 세지 않는다
  rec(40000, { k: "v", kind: "live", e: "ratechange", rate: 1.5 }),
  rec(40000, { k: "m", e: "catchup-start", source: "auto", mode: "rate", v: 6.2, rate: 1.5 }),
  rec(46000, { k: "v", kind: "live", e: "ratechange", rate: 1 }),
  rec(46000, { k: "m", e: "catchup-stop" }),
  rec(50000, { k: "m", e: "live-jump", via: "seekable" }),
  rec(50000, { k: "m", e: "catchup-start", source: "manual", mode: "jump", v: 14 }),
  rec(4000, { k: "m", e: "latency", v: 3.1 }),
  rec(6000, { k: "m", e: "latency", v: 6.2 }),
  rec(22000, { k: "lt", d: 180 }),
  rec(52000, { k: "lt", d: 60 }),
  rec(22500, { k: "mark", kind: "live" }),
  // 기록을 시작할 때 이미 480p 였다(붙일 때의 값) → 720p 로 바뀜. 불러오기 전 0×0 과 같은 값 되풀이는 버린다.
  rec(15, { k: "v", kind: "live", e: "attach", size: "854×480", rate: 1 }),
  rec(16, { k: "v", kind: "live", e: "resize", size: "854×480" }),
  rec(59000, { k: "v", kind: "live", e: "resize", size: "0×0" }),
  rec(60000, { k: "v", kind: "live", e: "resize", size: "1280×720" }),
  // 치지직 불러오기: 배속 0 → 1 은 배속 변경으로 세지 않는다
  rec(1000, { k: "v", kind: "live", e: "ratechange", rate: 0 }),
  rec(1500, { k: "v", kind: "live", e: "ratechange", rate: 1 }),
  rec(61000, { k: "err", src: "audioMixer.js:10", msg: "TypeError: x is null" }),
  // 다른 탭의 멈춤은 이 탭의 waiting 과 짝을 맞추지 않는다
  rec(21500, { k: "v", kind: "live", e: "playing" }, "t2"),
];
{
  const s = D.summarize(records, state);
  check(s.durationMs === 120000 && s.tabs === 2 && s.records === records.length, `기록 시간·탭·개수 (${s.durationMs}, ${s.tabs})`);
  check(s.live.stalls === 1 && s.live.stallMs === 2100 && s.live.stallMax === 2100, `멈춤은 waiting→playing 짝(300ms 미만 제외) (${s.live.stalls}, ${s.live.stallMs})`);
  check(s.live.buffer.min === 0.2 && s.live.buffer.p50 === 2.5, "앞쪽 버퍼 분포");
  check(s.live.latency.n === 2 && s.live.latency.max === 6.2, "지연은 MAIN world 가 넘긴 값만");
  check(s.live.catchup.auto === 1 && s.live.catchup.manual === 1 && s.live.jumps === 1 && s.live.rates === 2 && !s.live.rateValues.includes(0), "따라잡기·즉시 이동·배속 변경 수(불러오기 중 배속 0 은 빼고)");
  check(Math.abs(s.live.droppedRatio - 29 / (29 * 120)) < 1e-9, "떨어진 프레임 비율");
  check(s.longTasks.n === 2 && s.longTasks.max === 180 && s.errorCount === 1, "긴 작업·오류");
  const modes = s.live.modes;
  check(modes.narrow.ms === 26000 && modes.full.ms === 32000 && modes.wide.ms === 0 && s.live.viewSwitches === 1,
    `화면 모드별 시청 시간·전환 수 (${modes.narrow.ms}, ${modes.full.ms}, ${s.live.viewSwitches})`);
  check(modes.narrow.stalls === 1 && modes.full.stalls === 0 && modes.full.size === "1920×1080", "멈춤은 시작한 때의 화면 모드로 센다");
  check(modes.full.frames === 16 * 120 && modes.full.dropped === 16, "떨어진 프레임도 화면 모드별로 센다");
  check(s.live.resizes.length === 2 && s.live.resizes[0].size === "854×480" && s.live.resizes[0].first && s.live.resizes[1].size === "1280×720",
    "영상 해상도: 기록 시작 때의 화질부터(0×0·같은 값은 빼고)");
  const m = s.marks[0];
  check(s.marks.length === 1 && m.stalls === 1 && m.bufferMin === 0.2 && m.longTasks === 1 && m.longTaskMax === 180, "문제 표시 앞뒤 10초의 멈춤·버퍼·긴 작업");
  check(m.mode === "narrow", "문제 표시를 누른 때의 화면 모드");
  const text = D.formatSummary(s, { version: "1.2.3" });
  for (const part of ["치즈 플래터 진단 요약 (v1.2.3)", "탭 2개", "멈춤(버퍼링) 1번, 합계 2.1초", "따라잡기 2번(자동 1, 버튼 1, 입장 0)", "즉시 이동 1번", "긴 작업(50ms 이상) 2번", "확장 오류 1건", "⚑ ", "Chrome 150 · Windows",
    "화면 모드: 좁은 화면 26초 · 전체 화면 32초 (전환 1번)", "· 전체 화면(1920×1080): 멈춤 0번, 떨어진 프레임 0.83%", "· 좁은 화면(1006×566): 멈춤 1번(2.1초)", "영상 해상도: 480p(", " 처음) → 720p("]) {
    check(text.includes(part), `요약 글: ${part}`);
  }
  const empty = D.formatSummary(D.summarize([rec(0, { k: "env" })], state));
  check(empty.includes("기록 중에 라이브를 보지 않았습니다"), "라이브를 안 봤으면 그렇게 적는다");
  const noLatency = D.formatSummary(D.summarize(records.filter((r) => r.e !== "latency"), state));
  check(noLatency.includes("지연(플레이어): 측정 안 함"), "지연을 잰 기능이 없으면 이유를 적는다");
}

// ── 내보내기 ──
{
  const out = D.createExport({ state, records, version: "1.2.3", exportedAt: T0 + 130000 });
  const json = JSON.stringify(out);
  check(out.format === "cheese-platter-diagnostics" && out.schemaVersion === 1 && out.records.length === records.length, "내보내기 형식");
  check(!json.includes(state.salt) && !json.includes("a".repeat(32)), "소금·원래 채널 ID 를 내보내지 않는다");
  check(out.records.find((r) => r.k === "nav").path === "/live/채널A", "채널은 '채널A' 로 바꿔 적는다");
  check(/^chzzk-platter-diagnostics-\d{8}-\d{6}\.json$/.test(D.exportFilename(T0)), "파일 이름");
}

// ── 연결·안전(정적) ──
{
  const manifest = JSON.parse(read("manifest.json"));
  const entry = manifest.content_scripts.find((e) => (e.js || []).includes("src/diagContent.js"));
  check(entry && entry.all_frames === false && entry.js.join() === "src/diagnostics.js,src/diagContent.js" && entry.css.includes("src/diagContent.css") && !entry.world,
    "치지직 최상위 문서에만(ISOLATED) 싣는다");
  const boot = read("src/settingsBoot.js");
  const order = [.../const SCRIPTS = \[([\s\S]*?)\];/.exec(boot)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  check(order.indexOf("src/diagnostics.js") < order.indexOf("src/settingsDiagnostics.js") && order.indexOf("src/settingsDiagnostics.js") < order.indexOf("src/settings.js"), "설정 화면: 진단 모듈 → 진단 화면 → settings.js 순서");
  const content = read("src/diagContent.js");
  check(!/_corePlayer|findCorePlayer|srcObject|seekToLive|_getLiveLatency|\.currentTime\s*=|\.playbackRate\s*=/.test(content), "기록 쪽은 플레이어 함수를 부르거나 재생을 바꾸지 않는다");
  check(!/textContent[^;]*chat|nickname|userIdHash|document\.cookie/i.test(content), "채팅·닉네임·사용자 ID·쿠키를 읽지 않는다");
  const mixer = read("src/audioMixer.js");
  const emitter = /function diagEvent\(kind, data = \{\}\) \{\s*if \(!diagOn\) return;/.test(mixer) && /function diagLatency\(value\) \{\s*if \(!diagOn/.test(mixer);
  check(emitter, "audioMixer: 기록 중일 때만 알린다");
  check((mixer.match(/diagEvent\("catchup-start"/g) || []).length === 3, "따라잡기 세 갈래(즉시 이동·건너뛰기·배속) 모두 알린다");
  const settingsJs = read("src/settings.js");
  check(!/cheeseDiag/.test(settingsJs.slice(settingsJs.indexOf("SETTINGS_STORAGE_KEYS"), settingsJs.indexOf("SETTINGS_STORAGE_KEYS") + 20000)), "진단 기록은 설정 내보내기 목록에 넣지 않는다");
  const html = read("settings.html");
  check(/data-tab="diagnostics"/.test(html) && /data-panel="diagnostics"/.test(html) && /data-new-feature="diagnostics-record"/.test(html), "설정에 '문제 진단' 탭과 NEW 표시");
}

console.log(`\n전부 통과 (${passed}개)`);

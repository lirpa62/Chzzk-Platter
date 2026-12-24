// 실시간 따라잡기 '지연이 클 때'(배속 범위: 끔·버튼만·버튼과 자동, 즉시 이동 기준 6~60초)
// 배속 방식이라도 지연이 즉시 이동 기준(고정 12초·시작+4초 중 큰 값) 이상이면 라이브로 바로 옮겨, 30초를
// 되감고 배속으로 다시 보며 돌아오는 쓰임이 막혔다. 범위를 고르면 그 경로는 끝까지 배속으로 따라잡고, 최대
// 따라잡기 시간을 남은 지연에 맞춰 늘린다. 기준 12초는 설정·우클릭 메뉴에서 바꾼다. 즉시 이동 방식·라이브 첫
// 진입·화질 전환 직후 따라잡기는 그대로 이동한다.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const mixer = read("src/audioMixer.js");
const content = read("src/content.js");
const settingsJs = read("src/settings.js");
const settingsHtml = read("settings.html");
const settingsCss = read("src/settings.css");
const checks = [];
const check = (condition, label) => {
  assert.ok(condition, label);
  checks.push(label);
};
const fnSrc = (name) => {
  const at = mixer.indexOf(`\n  function ${name}(`);
  assert.ok(at >= 0, name);
  return mixer.slice(at, mixer.indexOf("\n  }\n", at) + 4);
};
const lineSrc = (start) => {
  const at = mixer.indexOf(start);
  assert.ok(at >= 0, start);
  return mixer.slice(at, mixer.indexOf(";\n", at) + 2);
};
const constValue = (name) => {
  const match = mixer.match(new RegExp(`const ${name} = ([^;]+);`));
  assert.ok(match, name);
  return vm.runInNewContext(match[1]);
};
const LONG_RATE_SRC = [
  lineSrc("  const syncJumpLatencyS = "),
  lineSrc("  const syncLongRateFor = "),
  fnSrc("normalizeSyncJumpLatency"),
  fnSrc("applySyncLongRate"),
].join("\n");
const constants = () => ({
  SYNC_MAX_DURATION_MS: constValue("SYNC_MAX_DURATION_MS"),
  SYNC_LONG_RATE_TIME_MARGIN: constValue("SYNC_LONG_RATE_TIME_MARGIN"),
  SYNC_JUMP_LATENCY_DEFAULT_S: constValue("SYNC_JUMP_LATENCY_DEFAULT_S"),
  SYNC_JUMP_LATENCY_MIN_S: constValue("SYNC_JUMP_LATENCY_MIN_S"),
  SYNC_JUMP_LATENCY_MAX_S: constValue("SYNC_JUMP_LATENCY_MAX_S"),
  SYNC_JUMP_ADJUST_STEP_S: constValue("SYNC_JUMP_ADJUST_STEP_S"),
});

function run({ source, longRate = "off", mode = "rate", lat = 33, jumpCfg = 12, enable = 3, userRate = 1 }) {
  const ctx = vm.createContext({ Date, Math, Number, ...constants(),
    SYNC_CATCH_UP_CHECK_MS: 250, SYNC_RATE: 1.5, SYNC_MODE: mode, syncLongRate: longRate, syncJumpCfgS: jumpCfg,
    syncCfg: { enable, target: 2 }, syncAdaptBoost: 0, syncSkipMode: false, syncIntendedRate: 1, syncCatchUp: null,
    jumped: 0, video: { paused: false, seeking: false, readyState: 4, playbackRate: userRate, addEventListener() {} },
    window: { setTimeout: () => 1 },
  });
  vm.runInContext(`
    const syncEnableS = () => syncCfg.enable + syncAdaptBoost;
    ${LONG_RATE_SRC}
    function findCorePlayer() { return {}; } function findVideo() { return video; }
    function getLiveLatencySeconds() { return ${lat}; } function syncTargetS() { return 2; }
    function jumpToLiveEdge() { jumped++; } function skipWithinBuffer() {}
    function setPlaybackRate(core, v, rate) { v.playbackRate = rate; return rate; }
    function findPlayer() { return null; } function keepControlsVisible() {} function updateSyncButtonState() {} function diagEvent() {}
    function isSyncBufferStarved() { return false; } function raiseSyncAdapt() {} function stopSyncCatchUp() {}
    ${fnSrc("startSyncCatchUp")}
    this.go = () => { startSyncCatchUp(${source ? `{ source: "${source}" }` : ""}); return { jumped, rate: video.playbackRate, max: syncCatchUp && syncCatchUp.maxDurationMs, back: syncCatchUp && syncCatchUp.originalRate }; };`, ctx);
  return ctx.go();
}

// ── 경로별 배속 범위 ──────────────────────────────────────────────────────
const longRun = run({ source: "manual", longRate: "manual" });
check(longRun.jumped === 0 && longRun.rate === 1.5, "'버튼만 배속'이면 버튼으로 시작한 지연 33초도 즉시 이동 없이 배속으로 따라잡는다");
check(longRun.max === ((33 - 2) / 0.5) * 1000 * 1.5, `최대 따라잡기 시간을 남은 지연에 맞춰 늘린다(${longRun.max}ms — 30초 상한이면 절반만 따라잡고 멈췄다)`);
check(run({ source: "auto", longRate: "manual" }).jumped === 1, "'버튼만 배속'이면 자동 따라잡기는 그대로 즉시 이동한다");
const autoRun = run({ source: "auto", longRate: "all" });
check(autoRun.jumped === 0 && autoRun.rate === 1.5 && autoRun.max > 30000, "'버튼·자동 배속'이면 자동 따라잡기도 배속으로(시간도 늘린다)");
check(run({ source: "manual", longRate: "all" }).jumped === 0, "'버튼·자동 배속'은 버튼에도 적용된다");
check(run({ longRate: "all" }).jumped === 1, "라이브 첫 진입·화질 전환 직후 따라잡기(경로 표시 없음)는 '버튼·자동 배속'이어도 즉시 이동한다");
check(run({ source: "manual", longRate: "off" }).jumped === 1, "'라이브로 이동'(기본)이면 버튼으로 시작해도 예전처럼 즉시 이동한다");
check(run({ source: "manual", longRate: "all", mode: "jump" }).jumped === 1, "'즉시 라이브로 이동' 방식이면 범위와 관계없이 즉시 이동한다");
const small = run({ source: "manual", lat: 8 });
check(small.jumped === 0 && small.max === constValue("SYNC_MAX_DURATION_MS"), "기준보다 작은 지연은 예전처럼 배속(최대 시간 30초 그대로)");

// ── 사용자가 배속을 골라 보는 중(치지직 타임머신 배속 단축키) ──────────────────
const fast = run({ source: "manual", lat: 8, userRate: 2 });
check(fast.rate === 2 && fast.back === 1, "2배속에서 누르면 1.5배속으로 내리지 않고 2배속으로 따라잡고, 끝나면 1배속으로 둔다");
const slow = run({ source: "manual", lat: 8, userRate: 0.75 });
check(slow.rate === 1.5 && slow.back === 0.75, "느리게 보던 중에 누르면 따라잡은 뒤 고른 속도로 되돌린다");
{
  const auto = (playbackRate) => {
    const ctx = vm.createContext({ Date, Math, hlsSeekLocked: false, autoCatchUpPauseUntil: 0, SYNC_USER_RATE_EPS: constValue("SYNC_USER_RATE_EPS"),
      findVideo: () => ({ paused: false, seeking: false, readyState: 4, playbackRate }) });
    return vm.runInContext(`${fnSrc("canAutoCatchUpBase")}\ncanAutoCatchUpBase()`, ctx);
  };
  check([0.5, 0.75, 1.25, 2].every((rate) => auto(rate) === false), "사용자가 고른 배속으로 보는 중에는 자동으로 따라잡지 않는다");
  check([1, 1.03, 0].every((rate) => auto(rate) === true), "1배속·치지직 자체 따라잡기(1.03)·붙잡아 둔 상태(0)에서는 예전과 같다");
}

// ── 즉시 이동 기준 ──────────────────────────────────────────────────────
check(run({ source: "manual", lat: 15, jumpCfg: 20 }).jumped === 0, "기준을 20초로 늘리면 지연 15초는 배속으로 따라잡는다");
check(run({ source: "manual", lat: 8, jumpCfg: 6 }).jumped === 1, "기준을 6초로 줄이면 지연 8초도 즉시 이동한다");
check(run({ source: "manual", lat: 15, jumpCfg: 6, enable: 12 }).jumped === 0, "기준이 시작 지연 + 4초보다 작으면 그 값(16초)이 적용된다");
{
  const ctx = vm.createContext({ Math, Number, ...constants(), SYNC_MODE: "rate", syncLongRate: "off", syncJumpCfgS: 12,
    syncCfg: { enable: 3 }, syncAdaptBoost: 0 });
  vm.runInContext(`const syncEnableS = () => syncCfg.enable + syncAdaptBoost;\n${LONG_RATE_SRC}`, ctx);
  const apply = (mode, jump) => { ctx.applySyncLongRate(mode, jump); return [ctx.syncLongRate ?? vm.runInContext("syncLongRate", ctx), vm.runInContext("syncJumpCfgS", ctx)]; };
  assert.deepEqual(apply("all", "20"), ["all", 20]);
  assert.deepEqual(apply("weird", 3), ["off", 6]);
  assert.deepEqual(apply("manual", 999), ["manual", 60]);
  assert.deepEqual(apply(undefined, "x"), ["off", 12]);
  check(true, "설정 값 정규화: 범위 밖 기준은 6~60초로, 모르는 범위·숫자 아님은 기본(끔·12초)으로");
}

// ── 우클릭 메뉴(플레이어 따라잡기 패널) ─────────────────────────────────────
function menu({ mode = "rate", longRate = "manual", jumpCfg = 12, enable = 3, fold = {} } = {}) {
  const posted = [];
  const el = (extra = {}) => ({ style: {}, setAttribute() {}, addEventListener() {}, appendChild(child) { this.child = child; },
    getBoundingClientRect: () => ({ top: 500, bottom: 540, right: 900 }), clientWidth: 900, clientHeight: 540, offsetWidth: 220, ...extra });
  const root = el();
  const btn = el({ getBoundingClientRect: () => ({ top: 500, right: 700 }) });
  const ctx = vm.createContext({ Math, Number, ...constants(), SYNC_MODE: mode, syncLongRate: longRate, syncJumpCfgS: jumpCfg,
    syncCfg: { enable, target: 2 }, syncAdaptBoost: 0, syncSkipMode: false, syncPresetKey: "normal", autoSyncEnabled: true,
    SYNC_ADJUST_STEP_S: 0.5, SYNC_MENU_ID: "cheese-live-sync-menu", SYNC_BUTTON_CLASS: "cheese-live-sync-button", BRIDGE_ORIGIN: "*",
    root, btn, posted, menuOpen: true, syncMenuFold: fold,
    getComputedStyle: () => ({ position: "relative" }), autoSyncActive: () => true,
    PlayerButtonMenu: { allowed: () => true, rowsHtml: () => "<button data-cheese-button-hide></button>", shield() {}, bindRows() {} },
    document: { createElement: () => el(), getElementById: () => (ctx.menuOpen ? {} : null), querySelector: () => btn },
    window: { postMessage: (msg) => posted.push(msg) },
  });
  vm.runInContext(`
    const syncEnableS = () => syncCfg.enable + syncAdaptBoost;
    const syncTargetS = () => syncCfg.target;
    ${LONG_RATE_SRC}
    function getPanelRoot() { return root; } function findPlayer() { return root; }
    function closeSyncMenu() {} function keepControlsVisible() {} function syncChannelId() { return ""; } function diagEvent() {}
    function channelAutoSyncMode() { return "inherit"; }
    ${fnSrc("formatSyncSeconds")}
    ${fnSrc("openSyncMenu")}
    ${fnSrc("adjustSyncJumpLatency")}
    ${fnSrc("setSyncLongRate")}
    ${fnSrc("reopenSyncMenu")}
    ${fnSrc("setSyncMenuFoldOpen")}
    ${fnSrc("applySyncMenuDefaultFold")}
    ${fnSrc("toggleSyncMenuFold")}
    this.html = () => { openSyncMenu(btn); return root.child; };
    this.state = () => ({ longRate: syncLongRate, jump: syncJumpCfgS });`, ctx);
  return ctx;
}
{
  const m = menu();
  const node = m.html();
  const html = node.innerHTML;
  check(/지연이 클 때/.test(html) && /data-sync-adjust="jump" data-delta="-1"/.test(html) && /data-sync-adjust-value="jump">12초</.test(html),
    "우클릭 메뉴에 '지연이 클 때' 즉시 이동 기준(1초 단위 −/+)을 둔다");
  check(/<div class="cheese-sync-seg" role="radiogroup"[^>]*>(<button[^>]*class="cheese-sync-seg-btn"[^>]*>[^<]+<\/button>){3}<\/div>/.test(html) &&
    /data-sync-long-rate="manual" role="radio" aria-checked="true"/.test(html) &&
    /data-sync-long-rate="off" role="radio" aria-checked="false"/.test(html) && /data-sync-long-rate="all"/.test(html),
    "우클릭 메뉴에서 배속 범위 셋을 한 줄 세 칸으로 두고 지금 값을 표시한다");
  check(/data-sync-fold="custom" aria-expanded="true">[\s\S]*?cheese-sync-fold-summary">보통 · 3→2초</.test(html) &&
    /data-sync-fold="long" aria-expanded="true">[\s\S]*?cheese-sync-fold-summary">12초 · 버튼만 배속</.test(html),
    "두 묶음 머리줄에 지금 값을 함께 보인다(접어도 상태를 안다)");
  const folded = menu({ fold: { custom: false, long: true } }).html().innerHTML;
  check(/data-sync-fold="custom" aria-expanded="false">[\s\S]*?<div class="cheese-sync-fold-body" hidden>/.test(folded) &&
    /data-sync-fold="long" aria-expanded="true">[\s\S]*?<div class="cheese-sync-fold-body">/.test(folded), "저장한 접힘 상태대로 그린다");
  check(node.style.maxHeight === `${540 - 54 - 8}px`, "메뉴가 길어져도 플레이어 안에 맞추고 나머지는 스크롤한다");
  check(!/지연이 클 때/.test(menu({ mode: "jump" }).html().innerHTML), "즉시 이동 방식이면 늘 이동이라 이 묶음을 뺀다");
  check(/시작 지연 \+ 4초인 16초가 적용됩니다/.test(menu({ jumpCfg: 12, enable: 12 }).html().innerHTML), "기준이 시작 지연 + 4초에 밀리면 실제 적용 값을 알린다");

  // 기본 접힘: 저장한 적 없는 묶음만, 메뉴가 넘칠 때만, 위 묶음부터
  const fakeMenu = (natural, foldCost) => {
    const sections = {};
    const head = (key) => (sections[key] ||= { expanded: "true", attr: { setAttribute(_n, v) { head(key).expanded = v; } } });
    return {
      sections, clientHeight: 300,
      get scrollHeight() { return natural - Object.entries(sections).filter(([, h]) => h.expanded === "false").reduce((sum, [key]) => sum + foldCost[key], 0); },
      querySelector(sel) {
        const key = sel.match(/data-sync-fold="(\w+)"/)[1];
        const h = head(key);
        return { setAttribute: (_n, v) => { h.expanded = v; }, nextElementSibling: {} };
      },
    };
  };
  const foldResult = (fold, natural, cost = { custom: 80, long: 120 }) => {
    const ctx = menu({ fold });
    const fm = fakeMenu(natural, cost);
    ctx.applySyncMenuDefaultFold(fm);
    return Object.fromEntries(Object.entries(fm.sections).map(([k, h]) => [k, h.expanded]));
  };
  assert.deepEqual(foldResult({}, 280), {});
  assert.deepEqual(foldResult({}, 360), { custom: "false" });
  assert.deepEqual(foldResult({}, 450), { custom: "false", long: "false" });
  assert.deepEqual(foldResult({ custom: true }, 450), { long: "false" });
  assert.deepEqual(foldResult({ custom: true, long: true }, 450), {});
  check(true, "저장한 적 없는 묶음만, 메뉴가 플레이어에 다 들어가지 않을 때 위 묶음부터 접는다(큰 플레이어는 펼침)");
  {
    const ctx = menu({ fold: { long: false } });
    const states = [];
    vm.runInContext(`document.getElementById = () => ({ querySelector: () => ({ setAttribute: (n, v) => states.push(v), nextElementSibling: {} }) });`, Object.assign(ctx, { states }));
    ctx.toggleSyncMenuFold({ dataset: { syncFold: "custom" }, getAttribute: () => "true" });
    ctx.toggleSyncMenuFold({ dataset: { syncFold: "long" }, getAttribute: () => "false" });
    ctx.toggleSyncMenuFold({ dataset: { syncFold: "x" }, getAttribute: () => "true" });
    const sent = JSON.parse(JSON.stringify(vm.runInContext("posted", ctx)));
    assert.deepEqual(states, ["false", "true"]);
    assert.deepEqual(sent.map((m) => [m.type, m.fold]), [
      ["save-sync-menu-fold", { long: false, custom: false }], ["save-sync-menu-fold", { long: true, custom: false }],
    ]);
    check(true, "머리줄을 누르면 그 자리에서 접고 펴고(다시 그리지 않음) 상태를 저장한다");
  }

  const m2 = menu();
  m2.adjustSyncJumpLatency(1);
  m2.setSyncLongRate("all");
  m2.adjustSyncJumpLatency(-100);
  const sent = vm.runInContext("posted", m2);
  assert.deepEqual(JSON.parse(JSON.stringify(sent.map(({ type, mode, jumpLatency }) => [type, mode, jumpLatency]))), [
    ["save-sync-long-rate", "manual", 13], ["save-sync-long-rate", "all", 13], ["save-sync-long-rate", "all", 6],
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(m2.state())), { longRate: "all", jump: 6 });
  m2.adjustSyncJumpLatency(-1);
  check(vm.runInContext("posted.length", m2) === 3, "메뉴에서 바꾸면 바로 적용하고 저장을 맡긴다(범위 끝에서는 보내지 않는다)");
}
check(/\[data-sync-fold\]`\);\s*if \(foldHead\) \{[\s\S]{0,80}toggleSyncMenuFold\(foldHead\);/.test(mixer) &&
  /if \(adjust\.dataset\.syncAdjust === "jump"\) adjustSyncJumpLatency\(/.test(mixer) &&
  /\[data-sync-long-rate\]`\);[\s\S]{0,160}setSyncLongRate\(longRateItem\.dataset\.syncLongRate\);/.test(mixer), "메뉴 클릭을 기준 조절·범위 선택으로 나눠 처리한다(메뉴는 닫지 않는다)");

// ── 연결 ────────────────────────────────────────────────────────────────
check(/function toggleSyncCatchUp\(\) \{[\s\S]*?startSyncCatchUp\(\{ source: "manual" \}\);/.test(mixer), "버튼·Shift+F(toggleSyncCatchUp)는 수동 경로로 표시한다");
check(/syncAutoCooldownMs \* 2,\s*\);\s*startSyncCatchUp\(\{ source: "auto" \}\);/.test(mixer), "평소 자동 따라잡기는 자동 경로로 표시한다");
check((mixer.match(/startSyncCatchUp\(\);/g) || []).length === 2, "라이브 첫 진입·화질 전환 직후 두 곳만 경로 표시 없이 부른다");
check(/elapsed > syncCatchUp\.maxDurationMs \|\|/.test(mixer), "배속 루프는 따라잡기마다 정한 최대 시간을 쓴다(진전·버퍼·배속 변경 안전장치는 그대로)");
check(/cur <= syncTargetS\(\)\) \{[\s\S]{0,400}unlockHlsForRewind\(\);[\s\S]{0,40}stopSyncCatchUp\(\);/.test(mixer), "배속으로 라이브에 닿으면 되감기 보호를 푼다");
check(/lat >= syncJumpLatencyS\(\) && !syncLongRateFor\("manual"\)/.test(fnSrc("setSyncTooltip")), "버튼에 배속을 쓰면 툴팁이 '라이브로 이동' 대신 배속 따라잡기로 알린다");
check(/applySyncLongRate\(e\.data\.syncLongRate, e\.data\.syncJumpLatency\);/.test(mixer), "MAIN world 는 설정 메시지에서 값을 받는다");
check(content.includes('const SYNC_LONG_RATE_KEY = "cheeseSyncLongRate";') && content.includes('const SYNC_JUMP_LATENCY_KEY = "cheeseSyncJumpLatency";') &&
  /syncLongRate, \/\/ 지연이 커도 배속으로/.test(content) && /syncJumpLatency, \/\/ 즉시 이동 기준/.test(content) &&
  /changes\[SYNC_LONG_RATE_KEY\] \|\|\s*changes\[SYNC_JUMP_LATENCY_KEY\] \|\|/.test(content), "content.js 가 읽어 전달하고, 바뀌면 다시 전달한다");
check(/data\.type === "save-sync-long-rate"\) \{[\s\S]{0,200}\[SYNC_LONG_RATE_KEY\]: normalizeSyncLongRate\(data\.mode\),\s*\[SYNC_JUMP_LATENCY_KEY\]: normalizeSyncJumpLatency\(data\.jumpLatency\),/.test(content),
  "우클릭 메뉴에서 바꾼 값을 검사해 저장한다");
check(content.includes('const SYNC_MENU_FOLD_KEY = "cheeseSyncMenuFold";') && /syncMenuFold, \/\/ 우클릭 메뉴 묶음 펼침 상태/.test(content) &&
  /changes\[SYNC_MENU_FOLD_KEY\] \|\|/.test(content) && /data\.type === "save-sync-menu-fold"\) \{[\s\S]{0,120}normalizeSyncMenuFold\(data\.fold\)/.test(content) &&
  /syncMenuFold = normalizeSyncMenuFold\(e\.data\.syncMenuFold\);/.test(mixer), "메뉴 묶음 펼침 상태를 저장·전달한다");
check(/"cheeseSyncLongRate",\s*"cheeseSyncJumpLatency",\s*"cheeseSyncMenuFold",/.test(settingsJs) && !/cheeseSyncRateNoJump/.test(settingsJs + content + mixer),
  "내보내기·불러오기·백업 목록에 두 값을 넣고 옛 스위치 키는 남기지 않는다");
check(/data-sync-long-rate="off"[\s\S]{0,120}aria-checked="true"/.test(settingsHtml) && /data-sync-long-rate="manual"/.test(settingsHtml) &&
  /data-sync-long-rate="all"/.test(settingsHtml) && /id="syncJumpLatency"\s+min="6"\s+max="60"\s+step="1"/.test(settingsHtml) &&
  settingsHtml.includes('data-new-feature="sync-long-rate"'), "설정 화면 '지연이 클 때'(NEW): 범위 셋 + 즉시 이동 기준 입력");
check(/const normalizeJumpLatency = \(v\) => Math\.round\(clamp\(v, 6, 60, 12\)\);/.test(settingsJs), "설정 화면 기준 입력도 6~60초 정수로 맞춘다");

// ── 설명 정리 ──────────────────────────────────────────────────────────
const panelAt = settingsHtml.indexOf('aria-label="실시간 따라잡기"');
const panel = settingsHtml.slice(panelAt, settingsHtml.indexOf('</section>', panelAt));
check(!/<p class="settings-group-desc">/.test(panel) && (panel.match(/class="settings-desc-points"/g) || []).length >= 8,
  "실시간 따라잡기 탭 설명을 모두 글머리 목록으로 나눈다");
check((panel.match(/<b>/g) || []).length >= 15 && /settings-desc-hl/.test(panel), "핵심어는 굵게, 즉시 이동 기준은 강조 표시");
check(/\.settings-desc-rich b \{[^}]*font-size: 1\.06em;[^}]*font-weight: 700;/.test(settingsCss) &&
  /\.settings-desc-points > \*::before \{/.test(settingsCss), "굵은 핵심어는 살짝 크게, 목록은 점으로 들여 쓴다");

console.log(checks.map((label) => `  PASS ${label}`).join("\n"));
console.log("전부 통과");

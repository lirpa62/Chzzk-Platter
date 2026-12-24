// 플레이어 '화질 바꾸기' 버튼: 지금 화질을 라벨로 보이고, 누르면 목록에서 바로 고른다.
// 바꾸는 경로는 멀티뷰 화질 패널과 같은 함수(applyPlayerQualityChoice)를 쓴다.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const mixer = read("src/audioMixer.js");
const content = read("src/content.js");
const settingsJs = read("src/settings.js");
const settingsHtml = read("settings.html");
const fnSrc = (name) => {
  const at = mixer.indexOf(`\n  function ${name}(`);
  assert.ok(at >= 0, name);
  return mixer.slice(at, mixer.indexOf("\n  }\n", at) + 4);
};

// ── 고르기: 사용자 선택으로 기록하고, 고정 중이면 고정 화질만 ─────────────────
function makeCtx(snapshot, { cap = 0, auto = false, respect = false } = {}) {
  const clicks = [];
  const ctx = {
    snapshot,
    playerQualitySnapshot: () => ctx.snapshot,
    findVideo: () => ({}),
    clickMultiviewQualityMenuItem: (v) => { clicks.push(v); return true; },
    currentPageKey: "live:x",
    maxQualityOwnClickUntil: 0, maxQualityUserTouchedPage: null, maxQualitySetHeight: 0,
    maxQualityMenuClickAt: 0, maxQualityRespectedPage: null,
    multiviewQualityManualOverride: false, multiviewInitialQualityApplied: false,
    multiviewInitialGlobalPending: true, multiviewQualityPolicy: "none",
    maxQualityCap: cap, maxQualityAuto: auto, maxQualityRespectManual: respect,
    Date,
  };
  vm.createContext(ctx);
  vm.runInContext(fnSrc("applyPlayerQualityChoice") + fnSrc("qualityButtonText") +
    "\nthis.apply=applyPlayerQualityChoice;this.text=qualityButtonText;", ctx);
  return { ctx, clicks };
}
const choices = [
  { value: "auto", label: "자동", selected: false },
  { value: "1080", label: "1080p", selected: true },
  { value: "720", label: "720p", selected: false },
];
{
  const { ctx, clicks } = makeCtx({ ready: true, locked: false, choices }, { auto: true, respect: true });
  assert.equal(ctx.text(ctx.snapshot), "1080p");
  assert.equal(ctx.apply("720"), null);
  assert.deepEqual(clicks, ["720"]);
  assert.equal(ctx.maxQualityUserTouchedPage, "live:x", "직접 고른 것으로 기록한다");
  assert.equal(ctx.maxQualitySetHeight, 720);
  assert.equal(ctx.maxQualityRespectedPage, "live:x", "수동 변경 존중이면 이 방송은 다시 올리지 않는다");
  assert.equal(ctx.multiviewQualityManualOverride, false, "멀티뷰 상태는 건드리지 않는다");
  assert.equal(ctx.apply("480"), "unavailable");
  ctx.snapshot = { ready: false, choices: [] };
  assert.equal(ctx.apply("720"), "not-ready");
  assert.equal(ctx.text(ctx.snapshot), "화질");
  assert.equal(ctx.text({ choices: [{ value: "auto", label: "자동", selected: true }] }), "자동");
}
{
  const { ctx, clicks } = makeCtx({ ready: true, locked: true, lockedQuality: "1080", choices }, { auto: true });
  assert.equal(ctx.apply("720"), "quality-locked", "최대 화질 고정(존중 끔)이면 다른 화질은 막는다");
  assert.equal(clicks.length, 0);
  assert.equal(ctx.apply("1080"), null);
}
{
  const { ctx } = makeCtx({ ready: true, locked: false, choices });
  ctx.multiviewQualityPolicy = "cap-720";
  assert.equal(ctx.apply("720", { multiview: true }), null);
  assert.equal(ctx.multiviewQualityManualOverride, true);
  assert.equal(ctx.multiviewInitialGlobalPending, false);
  assert.equal(ctx.maxQualityRespectedPage, "live:x", "멀티뷰는 예전과 같은 기준을 지킨다");
}

// ── 연결 ────────────────────────────────────────────────────────────
assert.ok(mixer.includes('const reason = applyPlayerQualityChoice(data.quality, { multiview: true });'),
  "멀티뷰 화질 패널도 같은 함수를 쓴다");
assert.ok(mixer.includes("    ensureQualityButton();"), "tick 이 버튼을 맞춘다");
assert.ok(mixer.includes("featureFlags.qualityButton\n        ? has(QUALITY_BUTTON_CLASS)"), "안정 판정에 버튼 유무");
assert.ok(mixer.includes("quality: [QUALITY_BUTTON_CLASS],"), "버튼 순서·위치 대상");
// 2026-11-24 부터 기본 표시: 숨김 기본 목록(FEATURE_DEFAULT_TRUE·설정 DEFAULT_CHECKED)에서 빠지고, 플래그가 없으면 보인다.
assert.ok(mixer.includes("featureFlags.qualityButton = f.qualityButton === true;"), "플래그가 없으면 보인다");
assert.ok(/qualityButton: false, \/\/ 화질 바로 바꾸기 버튼 숨김\(true=숨김, 기본 표시\)/.test(mixer), "플래그를 받기 전 첫 그리기도 표시");
{
  const list = (src, start) => src.slice(src.indexOf(start), src.indexOf("]);", src.indexOf(start)));
  assert.ok(!list(content, "const FEATURE_DEFAULT_TRUE").includes('"qualityButton"'), "기본 숨김 목록에서 뺐다");
  assert.ok(!list(settingsJs, "const DEFAULT_CHECKED").includes('"qualityButton"'), "설정 화면 기본 숨김 목록에서도 뺐다");
  assert.ok(/qualityButton: false, \/\/ [^\n]*기본 표시/.test(content), "content.js 기본 플래그");
}
assert.ok((content.match(/flags\.qualityButton = true;/g) || []).length === 2, "멀티뷰·팝업에서는 두지 않는다");
for (const src of [content, settingsJs]) {
  assert.ok(/"quality",\n\s*"radio",\n\s*"streamStats",\n/.test(src), "버튼 목록에 quality");
}
assert.ok(settingsJs.includes('quality: "화질 바꾸기",'));
// 업데이트 때 한 번 켠다(예전 기본 숨김이 저장된 사람). 직접 바꾼 기록(cheeseFeatureUserSet)이 있으면 그대로.
{
  const bg = fs.readFileSync(path.join(__dirname, "..", "src", "background.js"), "utf8");
  const at = bg.indexOf("async function showQualityButtonOnce(reason) {");
  const fnText = bg.slice(at, bg.indexOf("\n}\n", at) + 3);
  const run = async (reason, stored) => {
    const store = JSON.parse(JSON.stringify(stored));
    const c = { FEATURE_HIDDEN_STORAGE_KEY: "cheeseFeatureHidden", QUALITY_BUTTON_SHOWN_ONCE_KEY: "cheeseQualityButtonShownOnce",
      chrome: { storage: { local: { get: async (keys) => Object.fromEntries(keys.filter((k) => k in store).map((k) => [k, store[k]])), set: async (o) => Object.assign(store, o) } } } };
    vm.createContext(c);
    vm.runInContext(`${fnText}\nthis.fn = showQualityButtonOnce;`, c);
    await c.fn(reason);
    return store;
  };
  (async () => {
    let st = await run("update", { cheeseFeatureHidden: { qualityButton: true, liveSync: true } });
    assert.ok(st.cheeseFeatureHidden.qualityButton === false && st.cheeseFeatureHidden.liveSync === true && st.cheeseQualityButtonShownOnce === true, "업데이트: 숨김이 저장돼 있어도 한 번 켠다");
    st = await run("update", { cheeseFeatureHidden: { qualityButton: true }, cheeseQualityButtonShownOnce: true });
    assert.ok(st.cheeseFeatureHidden.qualityButton === true, "한 번만 한다(그 뒤 끈 것은 유지)");
    st = await run("update", { cheeseFeatureHidden: { qualityButton: true }, cheeseFeatureUserSet: { qualityButton: true } });
    assert.ok(st.cheeseFeatureHidden.qualityButton === true, "직접 바꾼 기록이 있으면 존중");
    st = await run("install", {});
    assert.ok(!st.cheeseFeatureHidden && st.cheeseQualityButtonShownOnce === true, "새 설치는 기록만(기본이 표시)");
  })().catch((e) => { console.error(e); process.exit(1); });
}
assert.ok(/inputs\.forEach\(\(input\) =>\n\s*input\.addEventListener\("change", \(event\) => \{\n\s*if \(!event\.isTrusted/.test(settingsJs) && settingsJs.includes('"cheeseFeatureUserSet",'),
  "설정에서 직접 바꾼 스위치를 기록하고 내보내기·백업에 넣는다");
assert.ok(!/기본은 꺼져/.test(settingsHtml.slice(settingsHtml.indexOf('data-new-feature="quality-button"'), settingsHtml.indexOf('data-feature="qualityButton"'))), "설명에 기본값을 적지 않는다");
assert.ok(settingsHtml.includes('data-feature="qualityButton"') && settingsHtml.includes('data-new-feature="quality-button"'));

// ── 고를 수 있는 화질 목록: 라이브에는 '자동'이 없다 ───────────────────────
{
  // 치지직 라이브 트랙 목록에는 ABR 이 있지만 해상도 메뉴에 '자동'이 없어 고를 수 없다(실측).
  const snapshotAt = (pathname) => {
    const tracks = [
      { _videoQuality: "abr", selected: false },
      { _videoQuality: "1080p", height: 1080, selected: false },
      { _videoQuality: "720p", height: 720, selected: true },
      { _videoQuality: "480p", height: 480, selected: false },
    ];
    const ctx = vm.createContext({
      location: { pathname }, maxQualityAuto: false, maxQualityRespectManual: false, maxQualityCap: 0,
      findCorePlayer: () => ({ videoTracks: tracks }), findVideo: () => ({ videoWidth: 1280, videoHeight: 720 }),
      trackIsAudioOnly: () => false,
      trackHeight: (t) => Number(t.height) || 0,
      trackSelected: (t) => !!t.selected,
    });
    vm.runInContext(fnSrc("trackIsAbr") + fnSrc("isLiveSeekPage") + fnSrc("playerQualitySnapshot") +
      "\nthis.r=playerQualitySnapshot();", ctx);
    return ctx.r.choices.map((c) => c.value).join(",");
  };
  assert.equal(snapshotAt("/live/" + "a".repeat(32)), "1080,720,480", "라이브: '자동'을 목록에 두지 않는다");
  assert.equal(snapshotAt("/video/123"), "auto,1080,720,480", "다시보기: '자동'은 메뉴에 있어 그대로 둔다");
}

console.log("전부 통과");

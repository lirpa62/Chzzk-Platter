// 라디오 모드 버튼: 치지직 설정 메뉴의 '라디오 모드' 항목(.setting-radio-mode)을 대신 눌러 바로 켜고 끈다.
//  - 처음에는 숨겨 두고 켠 사람에게만 보인다(플래그 radioModeButton, true=표시). 멀티뷰·팝업에는 두지 않는다.
//  - 기본 자리는 화질 바꾸기와 스트림 정보 사이(설정 앞, PIP 뒤). 샵·클립·PIP 가 없어도 설정 버튼 뒤로 넘어가지 않는다.
//  - 켜짐은 항목 안 체크박스의 checked 로 본다(aria-checked 는 없다, 2026-12-24 실측).
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const mixer = read("src/audioMixer.js"), content = read("src/content.js"), settings = read("src/settings.js"),
  html = read("settings.html"), bg = read("src/background.js");
const fn = (src, name) => {
  const at = src.indexOf(`  function ${name}(`);
  assert.ok(at >= 0, `${name} 함수가 있다`);
  return src.slice(at, src.indexOf("\n  }\n", at) + 5);
};

// ── 표시 조건 ──
assert.match(content, /radioModeButton: false, \/\/ [^\n]*기본 끔/);
assert.match(mixer, /featureFlags\.radioModeButton = f\.radioModeButton === true;/);
const listOf = (src, start) => src.slice(src.indexOf(start), src.indexOf("]);", src.indexOf(start)));
assert.ok(!listOf(content, "const FEATURE_DEFAULT_TRUE").includes("radioModeButton") && !listOf(settings, "const DEFAULT_CHECKED").includes("radioModeButton"),
  "처음에는 꺼져 있다");
assert.equal((content.match(/flags\.radioModeButton = false;/g) || []).length, 2, "멀티뷰·팝업에는 두지 않는다");
const row = html.slice(html.indexOf('data-new-feature="radio-mode-button"'), html.indexOf('data-new-feature="quality-button"'));
assert.ok(/data-feature="radioModeButton"/.test(row) && !/data-feature-inverted/.test(row) && !/기본\s*(켬|끔|꺼짐|켜짐)/.test(row), "설정 스위치(체크=표시)");
assert.ok(html.indexOf('data-feature="streamStats"') < html.indexOf('data-feature="radioModeButton"') &&
  html.indexOf('data-feature="radioModeButton"') < html.indexOf('data-feature="qualityButton"'), "설정 줄은 스트림 정보와 화질 바꾸기 사이");

// ── 자리·좁을 때 숨김 ──
for (const [name, src] of [["content", content], ["settings", settings], ["audioMixer", mixer]]) {
  assert.match(src, /"quality",\n\s*"radio",\n\s*"streamStats",/, `${name}: 화질 바꾸기와 스트림 정보 사이`);
}
assert.match(content, /radio: "cheese-radio-mode-button",/, "좁을 때 숨김 대상(저장값이 없으면 기본으로 숨는다)");
assert.match(bg, /PLAYER_COMPACT_TO_ADD = Object\.freeze\(\[[^\]]*"radio"\]\)/, "저장한 목록이 있는 이용자도 한 번 더한다");
assert.match(settings, /radio: "라디오 모드",/);
{
  const orderSrc = mixer.match(/const PLAYER_BTN_ANCHOR_ORDER = (\{[\s\S]*?\n  \});/)[1];
  const run = (natives, after) => {
    const kids = natives.map((cls) => ({ cls }));
    const controls = { querySelector: (sel) => kids.find((k) => sel === `:scope > .${k.cls}`) || null, querySelectorAll: () => [] };
    const ctx = { controls, after, nativeVolumeControl: () => null };
    vm.runInNewContext(`const PLAYER_BTN_ANCHOR_ORDER = ${orderSrc};${fn(mixer, "resolveAnchorEl")};this.out = resolveAnchorEl(controls, "right", after);`, ctx);
    return ctx.out?.cls ?? null;
  };
  const tail = ["pzp-setting-button", "pzp-viewmode-button", "pzp-pc__fullscreen-button"];
  assert.equal(run(["custom__shop-button", "custom__clip-button", ...tail], "custom__shop-button"), "custom__shop-button");
  assert.equal(run(["pzp-pip-button", ...tail], "custom__shop-button"), "pzp-pip-button", "샵·클립이 없으면 PIP 뒤(설정 앞)");
  assert.equal(run(tail, "custom__shop-button"), null, "앞쪽 버튼이 하나도 없으면 맨 앞(설정 앞)");
  assert.equal(run(["custom__shop-button", "custom__clip-button", ...tail], "pzp-pip-button"), "custom__clip-button", "PIP 가 없으면 클립 뒤(설정 앞)");
  assert.equal(run(["custom__shop-button", "custom__clip-button", "pzp-pip-button", ...tail], "pzp-pip-button"), "pzp-pip-button");
  assert.equal(run(tail, "pzp-viewmode-button"), "pzp-viewmode-button", "설정 뒤로 직접 옮긴 버튼은 그대로");
}

// ── 상태 읽기·누르기 ──
{
  const input = { checked: false };
  const item = { style: { display: "block" }, clicks: 0, click() { this.clicks += 1; input.checked = !input.checked; press(".setting-radio-mode"); }, querySelector: () => input };
  let present = true;
  let ad = false;
  let writes = 0;
  const tooltip = { textContent: "" };
  const attrs = {};
  const btn = {
    classList: { on: false, toggle(_c, v) { this.on = v; } },
    getAttribute: (k) => attrs[k] ?? null,
    setAttribute: (k, v) => { writes += 1; attrs[k] = v; },
    querySelector: () => tooltip,
    blur() {},
  };
  let onClick = null;
  let changed = 0;
  const ctx = {
    RADIO_BUTTON_CLASS: "cheese-radio-mode-button",
    featureFlags: { radioModeButton: true },
    getPageKey: () => "live:x",
    findPlayer: () => ({ querySelector: (s) => (s === ".setting-radio-mode" && present ? item : null), querySelectorAll: () => [] }),
    isSpeedAdVisible: () => ad,
    ensureQualityButton: () => { changed += 1; },
    arrangePlayerButtons: () => {},
    document: { querySelector: () => btn, addEventListener: (type, f) => { onClick = f; } },
    window: { setTimeout: (f) => f() },
  };
  vm.createContext(ctx);
  const at = mixer.indexOf('  document.addEventListener("click", (e) => {\n    // 치지직 메뉴에서 직접');
  assert.ok(at > 0);
  vm.runInContext(fn(mixer, "radioModeItem") + fn(mixer, "radioModeOn") + fn(mixer, "qualityButtonWanted") + fn(mixer, "onRadioModeChanged") + fn(mixer, "playerRadioModeIsActive") + fn(mixer, "radioButtonWanted") + fn(mixer, "syncRadioButton") +
    mixer.slice(at, mixer.indexOf("\n  }, true);\n", at) + 14) + "\nthis.wanted = radioButtonWanted; this.sync = syncRadioButton; this.active = playerRadioModeIsActive; this.quality = qualityButtonWanted;", ctx);
  ctx.sync();
  assert.ok(ctx.wanted() && attrs["aria-pressed"] === "false" && tooltip.textContent === "라디오 모드 켜기");
  const before = writes;
  ctx.sync();
  assert.equal(writes, before, "같은 상태면 다시 쓰지 않는다");
  const press = (sel) => onClick({ target: { closest: (s) => (s === sel ? btn : null) }, preventDefault() {}, stopPropagation() {} });
  press(".cheese-radio-mode-button");
  assert.ok(item.clicks === 1 && attrs["aria-pressed"] === "true" && btn.classList.on && tooltip.textContent === "라디오 모드 끄기", "누르면 켜지고 표시가 바뀐다");
  assert.ok(changed === 1 && ctx.quality() === false, "라디오 모드에서는 화질 바꾸기 버튼을 뺀다(치지직도 해상도 메뉴를 숨긴다)");
  assert.equal(ctx.active(), true, "최대 화질 자동 고정도 체크박스로 라디오 모드를 안다");
  input.checked = false;
  press(".setting-radio-mode");
  assert.ok(item.clicks === 1 && attrs["aria-pressed"] === "false", "치지직 메뉴에서 바꾼 것은 표시만 따라간다");
  assert.ok(changed === 2 && ctx.quality() === true, "라디오 모드를 끄면 화질 바꾸기 버튼이 돌아온다");
  ctx.featureFlags.qualityButton = true;
  assert.equal(ctx.quality(), false, "직접 숨긴 화질 버튼은 라디오 모드를 꺼도 나오지 않는다");
  ad = true;
  press(".cheese-radio-mode-button");
  assert.equal(item.clicks, 1, "광고 중에는 누르지 않는다");
  ad = false;
  item.style.display = "none";
  assert.equal(ctx.wanted(), false, "치지직이 항목을 숨기면 버튼도 없다");
  item.style.display = "block";
  present = false;
  assert.equal(ctx.wanted(), false, "항목이 없으면 버튼도 없다");
}
console.log("전부 통과");

// 헤더 팔로우 목록: 전용 스위치, 주제 탭 옆 빈자리에 맞춘 채널 수, 갱신 주기, 설정의 커스텀 버튼.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
const content = read("src/content.js");
const settings = read("src/settings.js");
const html = read("settings.html");
const css = read("src/content.css");
let passed = 0;
const check = (ok, message) => {
  assert.ok(ok, message);
  passed += 1;
  console.log(`  PASS ${message}`);
};
const cut = (source, start, end) => {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from);
  assert.ok(from >= 0 && to > from, `찾지 못함: ${start}`);
  return source.slice(from, to);
};

// ── 자리 계산·갱신 ──
{
  const code = cut(content, "  const HEADER_FOLLOW_EDGE_GAP_PX", "  function formatHeaderFollowCount(");
  const T = { now: 1_000_000, requests: 0, ticks: [], cleared: 0, hidden: false, alive: true };
  const sandbox = { T, Math, Number, Boolean, String };
  vm.runInNewContext(`
    const HEADER_FOLLOW_CONTAINER_ID = "cheese-header-follow", HEADER_FOLLOW_MIN_COUNT = 1, HEADER_FOLLOW_MAX_COUNT = 20,
      HEADER_FOLLOW_REFRESH_DEFAULT_SEC = 60, IS_TOP_FRAME = true;
    const Date = { now: () => T.now };
    const document = { get hidden() { return T.hidden; } };
    const window = { setInterval: (fn) => { T.ticks.push(fn); return T.ticks.length; }, clearInterval: () => { T.cleared += 1; } };
    const isExtensionContextAlive = () => T.alive;
    const featureFlags = { headerTopicTabs: false };
    let headerFollowPageSize = 5, headerFollowLiveInfoFetchedAt = 0;
    const requestHeaderFollowLiveInfoRefresh = () => { T.requests += 1; if (!T.fails) headerFollowLiveInfoFetchedAt = T.now; };
    ${code}
    T.api = { flags: featureFlags, room: headerFollowHasRoom, size: getHeaderFollowEffectivePageSize,
      stale: () => { headerFollowFitStale = true; }, page: (n) => { headerFollowPageSize = n; },
      sec: (v) => { headerFollowRefreshSec = normalizeHeaderFollowRefreshSec(v); return headerFollowRefreshSec; }, active: setHeaderFollowActive };
  `, sandbox);
  const { api } = T;
  // 실측한 치지직 헤더: 주제 탭 115~360px, 검색창 왼쪽 끝은 창 폭마다 다르다.
  const rect = (left, right) => ({ getBoundingClientRect: () => ({ left, right, width: right - left }) });
  const at = (searchLeft, { topics = true, shift = "" } = {}) => {
    api.stale();
    api.flags.headerTopicTabs = !topics;
    const header = {
      querySelector: () => rect(searchLeft, searchLeft + 400),
      style: { getPropertyValue: () => shift },
    };
    const nav = topics ? rect(115, 360) : rect(0, 0);
    const ours = { id: "cheese-header-follow", ...rect(368, 700) };
    const room = api.room(header, { ...rect(115, 700), children: [nav, ours] });
    return room ? api.size() : 0;
  };
  api.page(7);
  const beside = [410, 476, 513, 561, 593, 753].map((left) => at(left)).join();
  check(beside === "0,0,2,3,4,7", `주제 탭 옆: 창 1200·1366px 은 숨기고 1440px 부터 자리만큼 보인다 (${beside})`);
  for (const left of [410, 476, 513, 561, 593, 753]) {
    const n = at(left);
    assert.ok(!n || 368 + 54 + 38 * n <= left - 12, `검색창과 겹치지 않는다 ${left}`);
  }
  check(at(410, { topics: false }) === 6 && at(753, { topics: false }) === 7, "주제 탭을 숨기면 그 자리에 들어가는 만큼(고른 개수까지)");
  check(at(130, { topics: false }) === 1, "주제 탭을 숨긴 화면은 아무리 좁아도 한 개는 보인다(예전과 같음)");
  check(at(473, { shift: "40px" }) === 2, "라운지 단추 때문에 검색창을 왼쪽으로 옮긴 만큼은 되돌려 잰다");
  api.page(1);
  check(at(476) === 1, "한 개만 고른 사람에게는 한 개 자리만 있어도 보인다");

  check(api.sec(undefined) === 60 && api.sec(0) === 0 && api.sec(3) === 10 && api.sec(9999) === 600 && api.sec("x") === 60, "갱신 주기: 없으면 60초, 0 은 끔, 10~600초");
  api.sec(30);
  api.active(true);
  api.active(true);
  check(T.ticks.length === 1, "보이는 동안 확인 타이머는 하나만 돈다");
  const tick = T.ticks[0];
  T.now += 30_000; tick();
  T.now += 5_000; tick();
  check(T.requests === 1, "주기가 지났을 때만 다시 받는다");
  T.now += 30_000; T.hidden = true; tick();
  check(T.requests === 1, "숨은 탭에서는 받지 않는다");
  T.hidden = false; tick();
  check(T.requests === 2, "돌아오면 밀린 확인을 한다");
  T.fails = true; T.now += 30_000; tick(); T.now += 5_000; tick();
  check(T.requests === 3, "받지 못해도 주기는 지킨다");
  api.active(false);
  check(T.cleared === 1, "숨기면 타이머를 멈춘다");
  api.sec(0); api.active(true);
  check(T.ticks.length === 1, "갱신을 끄면 타이머를 돌리지 않는다");
}

// ── 연결(정적) ──
check(/\.cheese-header-follow-chevron \{[^}]*width: 26px;/.test(css) && /\.cheese-header-follow-link \{[^}]*width: 32px;/.test(css) &&
  /\.cheese-header-follow-list \{[^}]*gap: 6px;/.test(css) && /#cheese-header-follow \{[^}]*gap: 4px;/.test(css) &&
  /#cheese-header-follow\.is-beside-topics \{\s*margin-left: 8px;/.test(css), "폭 계산(54 + 38n)에 쓴 치수가 CSS 와 같다");
check(/featureFlags\.sidebar && featureFlags\.headerFollow\s*\?/.test(content) && /const FEATURE_DEFAULT_TRUE = new Set\(\[[\s\S]{0,120}"headerFollow",/.test(content) &&
  /DEFAULT_CHECKED = new Set\(\[[\s\S]*?"headerFollow",[\s\S]*?\]\);/.test(settings) && /data-feature="headerFollow"/.test(html), "전용 스위치(기본 켬)로 켜고 끈다");
check(/"cheeseHeaderFollowRefreshSec",/.test(cut(settings, "SETTINGS_STORAGE_KEYS", "]")), "갱신 주기를 설정 내보내기·백업에 넣는다");

// ── 설정: 개수 상한·잠금 안내 ──
{
  const max = Number(content.match(/const HEADER_FOLLOW_MAX_COUNT = (\d+);/)[1]);
  const html = read("settings.html");
  check(max === 20 && html.includes('id="headerFollowCountCustom" min="1" max="20"') &&
    /key: "cheeseHeaderFollowCount",[^}]*max: 20,/.test(settings), "표시 개수 상한은 설정·입력칸·페이지가 모두 20개다");
  check(/\.settings-custom-row\[hidden\] \{\s*display: none;/.test(read("src/settings.css")), "커스텀을 고르지 않으면 입력칸을 숨긴다");
  const notice = { hidden: true };
  const sidebar = { checked: false, on: [], addEventListener(type, fn) { this.on.push(fn); } };
  const box = { document: { querySelector: () => sidebar, getElementById: () => notice }, bindPrereqLock: () => () => {}, prereqTargets: () => [] };
  vm.runInNewContext(`${cut(settings, "  const sidebarHiddenInput", "  // (2) 사이드바를 통째로")}\nsyncHeaderFollowLock();`, box);
  const before = notice.hidden;
  sidebar.checked = true; sidebar.on.forEach((fn) => fn());
  check(before === false && notice.hidden === true, "사이드바가 보이면 켤 수 없다고 안내하고, 숨기면 안내를 거둔다");
}

// ── 설정: 커스텀 버튼 ──
async function customButtons() {
  const code = cut(settings, "  function bindPresetOrCustom(", "  bindPresetOrCustom({");
  const element = (dataset = {}) => ({
    dataset, hidden: true, value: "", on: {}, active: false,
    classList: { toggle(name, on) { this.owner.active = on; } },
    setAttribute() {}, addEventListener(type, fn) { this.on[type] = fn; },
  });
  const make = (dataset) => { const el = element(dataset); el.classList.owner = el; return el; };
  const buttons = ["0", "3", "5", "7", "custom"].map((key) => make({ count: key }));
  const row = make(); const input = make(); const saved = [];
  const sandbox = {
    document: { querySelectorAll: () => buttons, getElementById: (id) => (id === "row" ? row : input) },
    clamp: (v, min, max, def) => (Number.isFinite(Number(v)) && v !== "" ? Math.min(max, Math.max(min, Number(v))) : def),
    cachedStorageSet: (value) => saved.push(value.k), cachedStorageGet: async () => ({ k: 5 }),
    Number, Math, String,
  };
  vm.runInNewContext(`${code}\nbindPresetOrCustom({ key: "k", presets: [0, 3, 5, 7], fallback: 5, min: 1, max: 10, buttons: "b", value: "count", customRow: "row", customInput: "input" });`, sandbox);
  await new Promise((resolve) => setTimeout(resolve, 5));
  const active = () => buttons.filter((button) => button.active).map((button) => button.dataset.count).join();
  const press = (key) => buttons.find((button) => button.dataset.count === key).on.click();
  check(active() === "5" && row.hidden, "저장된 값의 버튼이 켜진 채 시작한다");
  for (const key of ["3", "5", "7"]) {
    press(key);
    assert.equal(active(), key);
    press("custom");
    assert.equal(active(), "custom", `${key} 다음 커스텀`);
    assert.ok(!row.hidden && input.value === key);
  }
  check(true, "3·5·7개를 고른 뒤 커스텀을 누르면 바로 커스텀이 켜지고 지금 값에서 시작한다");
  input.value = "5"; input.on.change();
  check(active() === "custom" && saved.at(-1) === 5, "입력칸에 5 를 적어도 커스텀이 풀리지 않는다");
  input.value = "99"; input.on.change();
  check(input.value === "10" && saved.at(-1) === 10, "범위를 넘으면 맞춰 저장한다");
  press("0"); press("custom");
  check(input.value === "5" && active() === "custom", "끔에서 커스텀을 누르면 기본값에서 시작한다");
}
customButtons().then(() => console.log(`\n전부 통과 (${passed}개)`)).catch((error) => { console.error(error); process.exit(1); });

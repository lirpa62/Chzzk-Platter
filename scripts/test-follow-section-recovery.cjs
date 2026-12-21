"use strict";
const assert = require("assert");
const { readFileSync } = require("fs");
const R = require("../src/followSectionRecovery.js");

let passed = 0;
const test = (name, fn) => { fn(); passed += 1; console.log(`  ok - ${name}`); };
const LIVE = "/live/abc";

function run(tracker, from, to, input) {
  const fired = [];
  for (let now = from; now <= to; now += R.CHECK_MS) {
    if (tracker.step({ now, pathname: LIVE, allowed: true, ...input })) fired.push(now);
  }
  return fired;
}

test("구역을 본 적이 없으면(비로그인·로딩 중) 건드리지 않는다", () => {
  const t = R.createTracker();
  assert.deepEqual(run(t, 0, 3600000, { present: false }), []);
});

test("구역이 있는 동안에는 건드리지 않는다", () => {
  const t = R.createTracker();
  assert.deepEqual(run(t, 0, 600000, { present: true }), []);
});

test("사라진 직후가 아니라 잠시 뒤, 치지직의 60초 제한이 지난 뒤에 시도한다", () => {
  const t = R.createTracker();
  run(t, 0, 200000, { present: true });
  const fired = run(t, 205000, 300000, { present: false });
  assert.equal(fired[0], 205000 + R.MISSING_GRACE_MS);
});

test("페이지를 연 직후 사라져도 60초 제한 전에는 시도하지 않는다", () => {
  const t = R.createTracker();
  run(t, 0, 5000, { present: true });
  const fired = run(t, 10000, 120000, { present: false });
  assert.ok(fired[0] >= R.REFETCH_GATE_MS);
});

test("실패가 이어지면 간격을 늘리고 정해진 횟수에서 멈춘다", () => {
  const t = R.createTracker();
  run(t, 0, 100000, { present: true });
  const fired = run(t, 105000, 86400000, { present: false });
  assert.equal(fired.length, R.MAX_TRIES);
  const gaps = fired.slice(1).map((at, i) => at - fired[i]);
  gaps.forEach((gap, i) => assert.ok(gap >= R.REFETCH_GATE_MS * 2 ** i));
});

test("돌아오면 횟수를 처음부터 센다", () => {
  const t = R.createTracker();
  run(t, 0, 100000, { present: true });
  assert.equal(run(t, 105000, 86400000, { present: false }).length, R.MAX_TRIES);
  run(t, 86405000, 86410000, { present: true });
  assert.equal(run(t, 86415000, 172800000, { present: false }).length, R.MAX_TRIES);
});

test("설정을 껐거나 오프라인이면 시도하지 않는다", () => {
  const t = R.createTracker();
  run(t, 0, 100000, { present: true });
  assert.deepEqual(run(t, 105000, 600000, { present: false, allowed: false }), []);
});

test("사이드바가 없던 시간(allowed 거짓)은 유예에 쌓지 않는다", () => {
  const t = R.createTracker();
  run(t, 0, 100000, { present: true });
  // 넓은 화면으로 사이드바가 빠져 있던 30초
  assert.deepEqual(run(t, 105000, 135000, { present: false, allowed: false }), []);
  // 돌아온 직후 구역이 아직 그려지지 않았어도 곧바로 건드리지 않고 유예를 처음부터 센다
  const fired = run(t, 140000, 300000, { present: false });
  assert.equal(fired[0], 140000 + R.MISSING_GRACE_MS);
});

test("사라진 뒤 잠깐 사이드바가 빠졌다 돌아오면 유예를 처음부터 센다", () => {
  const t = R.createTracker();
  run(t, 0, 100000, { present: true });
  assert.deepEqual(run(t, 105000, 110000, { present: false }), []);
  assert.deepEqual(run(t, 115000, 115000, { present: false, allowed: false }), []);
  const fired = run(t, 120000, 300000, { present: false });
  assert.equal(fired[0], 120000 + R.MISSING_GRACE_MS);
});

test("사이드바가 있는 어느 페이지에서든 시도하고, 첫 화면(/)만 뺀다", () => {
  for (const pathname of ["/lives", "/following", "/clips", "/video/1", "/search", "/abcd/videos", "/clips/abc"]) {
    const t = R.createTracker();
    run(t, 0, 100000, { present: true, pathname });
    assert.equal(run(t, 105000, 200000, { present: false, pathname })[0], 105000 + R.MISSING_GRACE_MS, pathname);
  }
  const home = R.createTracker();
  run(home, 0, 100000, { present: true, pathname: "/" });
  assert.deepEqual(run(home, 105000, 600000, { present: false, pathname: "/" }), []);
});

test("페이지를 열 때부터 없어도 로그인했으면 시도한다", () => {
  const t = R.createTracker();
  assert.ok(run(t, 0, 200000, { present: false, loggedIn: true }).length > 0);
  assert.equal(t.hasSeen(), false);
});

test("구역을 본 적 없는 페이지는 시도 횟수를 줄이고, 주소가 바뀌어도 다시 세지 않는다", () => {
  const t = R.createTracker();
  assert.equal(run(t, 0, 86400000, { present: false, loggedIn: true }).length, R.MAX_UNSEEN_TRIES);
  assert.deepEqual(run(t, 86405000, 172800000, { present: false, loggedIn: true, pathname: "/live/other" }), []);
});

test("본 적 있는 구역은 다른 페이지로 옮기면 횟수를 다시 센다", () => {
  const t = R.createTracker();
  run(t, 0, 100000, { present: true });
  assert.equal(run(t, 105000, 86400000, { present: false }).length, R.MAX_TRIES);
  assert.equal(run(t, 86405000, 172800000, { present: false, pathname: "/live/other" }).length, R.MAX_TRIES);
});

test("끝의 / 는 페이지 이동으로 보지 않아 제한 시간을 다시 시작하지 않는다", () => {
  const t = R.createTracker();
  run(t, 0, 100000, { present: true });
  run(t, 105000, 105000, { present: true, pathname: `${LIVE}/` });
  const fired = run(t, 110000, 200000, { present: false });
  assert.equal(fired[0], 110000 + R.MISSING_GRACE_MS);
});

test("다른 페이지로 옮기면 치지직이 직접 확인하므로 60초를 다시 기다린다", () => {
  const t = R.createTracker();
  run(t, 0, 100000, { present: true });
  const fired = run(t, 105000, 300000, { present: false, pathname: "/live/other" });
  assert.ok(fired[0] >= 105000 + R.REFETCH_GATE_MS);
});

function fakeWindow(pathname, { windowTop = 0, bodyTop = 0 } = {}) {
  const calls = [];
  const timers = [];
  const listeners = new Map();
  class PopStateEvent { constructor(type, init) { this.type = type; this.state = init.state; } }
  const scrolling = { scrollTop: windowTop };
  const body = { scrollTop: bodyTop };
  const win = {
    PopStateEvent,
    location: { pathname, search: "?a=1", hash: "#b" },
    document: { scrollingElement: scrolling, querySelector: (selector) => (selector === "#layout-body" ? body : null) },
    history: {
      state: { idx: 3 },
      replaceState(state, _title, url) {
        const parsed = new URL(url, "https://chzzk.naver.com");
        win.location.pathname = parsed.pathname;
        calls.push({ type: "replace", url, state });
      },
    },
    dispatchEvent(event) { calls.push({ type: event.type, path: win.location.pathname, state: event.state }); },
    setTimeout(fn, ms) { timers.push({ fn, ms }); },
    addEventListener(name, fn) { listeners.set(name, [...(listeners.get(name) || []), fn]); },
    removeEventListener(name, fn) { listeners.set(name, (listeners.get(name) || []).filter((item) => item !== fn)); },
  };
  const fire = (name) => (listeners.get(name) || []).forEach((fn) => fn());
  return {
    win, calls, scrolling, body, fire, timers,
    listenerCount: (name) => (listeners.get(name) || []).length,
    flush: () => timers.find((timer) => timer.ms === R.RESTORE_MS).fn(),
    timer: () => timers.find((timer) => timer.ms === R.RESTORE_MS),
    endKeep: () => timers.find((timer) => timer.ms === R.KEEP_SCROLL_MS).fn(),
  };
}

test("치지직이 맨 위로 올려도 window·#layout-body 위치를 되돌린다", () => {
  const f = fakeWindow("/lives", { windowTop: 500, bodyTop: 300 });
  R.nudgeRoute(f.win);
  f.scrolling.scrollTop = 0;
  f.body.scrollTop = 0;
  f.fire("scroll");
  assert.equal(f.scrolling.scrollTop, 500);
  assert.equal(f.body.scrollTop, 300);
});

test("사용자가 직접 움직이면 되돌리지 않는다", () => {
  for (const name of ["wheel", "touchstart", "keydown", "pointerdown"]) {
    const f = fakeWindow("/lives", { windowTop: 500 });
    R.nudgeRoute(f.win);
    f.fire(name);
    f.scrolling.scrollTop = 80;
    f.fire("scroll");
    assert.equal(f.scrolling.scrollTop, 80, name);
    assert.equal(f.listenerCount("scroll"), 0, name);
  }
});

test("정해진 시간이 지나면 되돌리기를 끝내고 듣기를 모두 뗀다", () => {
  const f = fakeWindow("/lives", { windowTop: 500 });
  R.nudgeRoute(f.win);
  f.endKeep();
  f.scrolling.scrollTop = 0;
  f.fire("scroll");
  assert.equal(f.scrolling.scrollTop, 0);
  ["scroll", "wheel", "touchstart", "keydown", "pointerdown"].forEach((name) => assert.equal(f.listenerCount(name), 0, name));
});

test("맨 위에 있으면 스크롤을 듣지 않는다", () => {
  const f = fakeWindow("/lives");
  R.nudgeRoute(f.win);
  assert.equal(f.listenerCount("scroll"), 0);
});

test("주소 끝에 / 를 붙였다 되돌리며 검색어·해시·기록 상태를 유지한다", () => {
  const { win, calls, flush, timer } = fakeWindow(LIVE);
  assert.equal(R.nudgeRoute(win), true);
  assert.equal(win.location.pathname, `${LIVE}/`);
  assert.equal(timer().ms, R.RESTORE_MS);
  flush();
  assert.equal(win.location.pathname, LIVE);
  assert.deepEqual(calls.map((c) => c.type), ["replace", "popstate", "replace", "popstate"]);
  assert.equal(calls[0].url, `${LIVE}/?a=1#b`);
  assert.equal(calls[2].url, `${LIVE}?a=1#b`);
  assert.deepEqual(calls[0].state, { idx: 3 });
});

test("되돌리기 전에 다른 페이지로 옮겼으면 그대로 둔다", () => {
  const { win, calls, flush } = fakeWindow(LIVE);
  R.nudgeRoute(win);
  win.location.pathname = "/clips";
  flush();
  assert.equal(win.location.pathname, "/clips");
  assert.equal(calls.length, 2);
});

test("첫 화면과 이미 / 로 끝나는 주소는 건드리지 않는다", () => {
  for (const pathname of ["/", "/lives/"]) {
    const { win, calls } = fakeWindow(pathname);
    assert.equal(R.nudgeRoute(win), false, pathname);
    assert.equal(calls.length, 0, pathname);
  }
});

test("채팅 시간 표시가 끝의 / 를 페이지 이동으로 보지 않는다", () => {
  const source = readFileSync("src/chatTimestamp.js", "utf8");
  const fn = source.match(/function getHostPagePathname\(\) \{([\s\S]*?)\n  \}/)[1];
  assert.ok(fn.includes('.replace(/\\/+$/, "")'));
});

test("매니페스트·설정에 연결되어 있다", () => {
  const manifest = JSON.parse(readFileSync("manifest.json", "utf8"));
  const main = manifest.content_scripts.find((c) => c.js.includes("src/content.js"));
  assert.ok(main.js.indexOf("src/followSectionRecovery.js") >= 0);
  assert.ok(main.js.indexOf("src/followSectionRecovery.js") < main.js.indexOf("src/content.js"));
  assert.match(readFileSync("settings.html", "utf8"), /data-feature="sbFollowRecover"\s+data-feature-inverted/);
});

test("끝의 / 때문에 검색·팔로잉 화면 기능이 잠깐 꺼지지 않는다", () => {
  const source = readFileSync("src/content.js", "utf8");
  assert.doesNotMatch(source, /location\.pathname [!=]== "\/(?:search|following)"/);
});

console.log(`\n전부 통과(${passed}개)`);

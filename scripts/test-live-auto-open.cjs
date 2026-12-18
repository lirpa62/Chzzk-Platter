// 방송 시작하면 탭 자동 열기(background.js): 고른 채널이 꺼짐 → 켜짐으로 바뀐 순간만 뒤에서 새 탭으로 연다.
// 첫 확인(브라우저를 켰을 때)은 기준만 잡고, 확인에 실패한 채널은 지난 상태를 둔다. 이미 열린 방송 탭이 있으면 열지 않는다.
// 채널 id 는 지어낸 값이다.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
const BG = fs.readFileSync(path.join(ROOT, "src", "background.js"), "utf8");
const start = BG.indexOf("// ── 방송 시작하면 탭 자동 열기");
const end = BG.indexOf("// ── 카페 나우: 치지직 클립 메타데이터");
if (start < 0 || end < start) throw new Error("자동 열기 구역을 찾지 못했습니다");
const SECTION = BG.slice(start, end);

let fails = 0;
const ok = (cond, name) => {
  console.log(`  ${cond ? "PASS" : "FAIL"} ${name}`);
  if (!cond) fails += 1;
};

const A = "a".repeat(32);
const B = "b".repeat(32);
const C = "c".repeat(32);

function makeEnv() {
  const env = {
    local: {},
    session: {},
    alarms: new Map(),
    live: {}, // id → "OPEN" | "CLOSE" | "ERR"
    openTabs: [],
    created: [],
    windows: [],
    tabsCreateFails: false,
    listeners: { alarm: [], changed: [] },
  };
  const area = (store) => ({
    get: async (keys) => {
      const out = {};
      for (const k of Array.isArray(keys) ? keys : [keys]) if (k in store) out[k] = JSON.parse(JSON.stringify(store[k]));
      return out;
    },
    set: async (obj) => Object.assign(store, JSON.parse(JSON.stringify(obj))),
  });
  env.chrome = {
    storage: { local: area(env.local), session: area(env.session), onChanged: { addListener: (fn) => env.listeners.changed.push(fn) } },
    alarms: {
      get: async (name) => env.alarms.get(name),
      create: (name, info) => env.alarms.set(name, info),
      clear: async (name) => env.alarms.delete(name),
      onAlarm: { addListener: (fn) => env.listeners.alarm.push(fn) },
    },
    tabs: {
      query: async ({ url }) => env.openTabs.filter((u) => u.startsWith(url.replace(/\*$/, ""))).map((u) => ({ url: u })),
      create: async ({ url, active }) => {
        if (env.tabsCreateFails) throw Error("no window");
        env.created.push({ url, active });
      },
    },
    windows: { create: async (info) => env.windows.push(info) },
    runtime: { onStartup: { addListener() {} }, onInstalled: { addListener() {} } },
  };
  env.fetch = async (url) => {
    const id = url.match(/channels\/([a-f0-9]{32})\//)[1];
    const s = env.live[id];
    if (s === "ERR") throw Error("network");
    return { ok: true, json: async () => ({ content: { status: s || "CLOSE" } }) };
  };
  const ctx = vm.createContext({ chrome: env.chrome, fetch: env.fetch, masterEnabled: true, console, Promise, JSON, String, Array, encodeURIComponent });
  vm.runInContext(`${SECTION}\nthis.check = checkLiveAutoOpen; this.sync = syncLiveAutoOpenAlarm;`, ctx);
  env.check = ctx.check;
  env.sync = ctx.sync;
  return env;
}

(async () => {
  console.log("[알람]");
  {
    const env = makeEnv();
    env.local.cheeseLiveAutoOpenChannels = [{ id: A, name: "가짜하나", image: "" }];
    await env.sync();
    ok(!env.alarms.size, "스위치를 켠 적이 없으면(기본 끔) 채널이 있어도 알람을 두지 않는다");
    env.local.cheeseLiveAutoOpen = true;
    env.local.cheeseLiveAutoOpenChannels = [];
    await env.sync();
    ok(!env.alarms.size, "고른 채널이 없으면 알람을 두지 않는다");
    env.local.cheeseLiveAutoOpenChannels = [{ id: A, name: "가짜하나", image: "" }];
    await env.sync();
    ok(env.alarms.get("cheese-live-auto-open")?.periodInMinutes === 1, "채널을 고르면 1분 알람");
    env.local.cheeseLiveAutoOpen = false;
    await env.sync();
    ok(!env.alarms.size, "스위치를 끄면 알람을 지운다");
  }

  console.log("[열기]");
  {
    const env = makeEnv();
    env.local.cheeseLiveAutoOpen = true;
    env.local.cheeseLiveAutoOpenChannels = [{ id: A }, { id: B }, { id: C }];
    env.live = { [A]: "OPEN", [B]: "CLOSE", [C]: "CLOSE" };
    await env.check();
    ok(env.created.length === 0, "첫 확인(브라우저를 켰을 때)은 이미 방송 중이어도 열지 않는다");
    env.live = { [A]: "OPEN", [B]: "OPEN", [C]: "ERR" };
    await env.check();
    ok(env.created.length === 1 && env.created[0].url === `https://chzzk.naver.com/live/${B}` && env.created[0].active === false, `꺼짐 → 켜짐이 된 채널만 뒤에서 새 탭으로 연다(${JSON.stringify(env.created)})`);
    ok(env.session.cheeseLiveAutoOpenState[C] === false, "확인에 실패한 채널은 지난 상태를 그대로 둔다");
    env.live = { [A]: "OPEN", [B]: "OPEN", [C]: "OPEN" };
    env.openTabs = [`https://chzzk.naver.com/live/${C}?foo=1`];
    await env.check();
    ok(env.created.length === 1, "그 방송 탭이 이미 열려 있으면 열지 않는다");
    env.live = { [A]: "CLOSE", [B]: "OPEN", [C]: "OPEN" };
    await env.check();
    env.live = { [A]: "OPEN", [B]: "OPEN", [C]: "OPEN" };
    env.tabsCreateFails = true;
    await env.check();
    ok(env.windows.length === 1 && env.windows[0].url.endsWith(A) && env.windows[0].focused === false, "열린 창이 없으면 새 창으로(앞으로 가져오지 않음)");
  }

  console.log("[끄기·상한]");
  {
    const env = makeEnv();
    env.local.cheeseLiveAutoOpen = false;
    env.local.cheeseLiveAutoOpenChannels = [{ id: A }];
    env.session.cheeseLiveAutoOpenState = { [A]: false };
    env.live = { [A]: "OPEN" };
    await env.check();
    ok(env.created.length === 0, "스위치를 끄면 열지 않는다");
    const many = Array.from({ length: 25 }, (_, i) => ({ id: i.toString(16).padStart(32, "0") }));
    const env2 = makeEnv();
    env2.local.cheeseLiveAutoOpen = true;
    env2.local.cheeseLiveAutoOpenChannels = many;
    let asked = 0;
    const realFetch = env2.fetch;
    // 상한: 앞에서 20개만 확인한다
    const ctx = vm.createContext({ chrome: env2.chrome, fetch: async (u) => { asked += 1; return realFetch(u); }, masterEnabled: true, console, Promise, JSON, String, Array, encodeURIComponent });
    vm.runInContext(`${SECTION}\nthis.check = checkLiveAutoOpen;`, ctx);
    asked = 0;
    await ctx.check();
    ok(asked === 20, `채널은 20개까지만 확인한다(${asked}번 요청)`);
  }

  console.log(fails ? `${fails} FAIL` : "모두 통과");
  process.exit(fails ? 1 : 0);
})();

// 새 소식 토스트: 페이지를 새로 읽어도 기념일·편성표(30분)·방송 변경(1분) 간격을 지킨다.
//
// 증상: 토스트를 켜 두면 새로 읽을 때마다 세 목록을 모두 다시 받았다. 첫 설정 읽기를 '설정이 바뀌었다'로 보고
//   확인 기록을 지우거나 건너뛰었기 때문이다. 채널 이름은 지어낸 값이다.
// 탭은 iframe 하나로 흉내 낸다. 지우면 그 탭의 타이머와 진행 중이던 일도 함께 사라진다(새로 읽기·닫기).
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { mkdtempSync, rmSync, readFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");

const read = (file) => readFileSync(join(__dirname, "..", file), "utf8");
const check = (condition, label) => {
  assert.ok(condition, label);
  console.log(`  PASS ${label}`);
};
const same = (actual, expected, label) => {
  assert.deepEqual(actual, expected, label);
  console.log(`  PASS ${label}`);
};

const dir = mkdtempSync(join(tmpdir(), "news-recheck-"));
const b = spawn(process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", [
  "--headless=new", "--disable-gpu", "--no-first-run", "--disable-background-networking",
  "--remote-debugging-pipe", `--user-data-dir=${dir}`,
], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
let buf = "", seq = 0;
const pend = new Map();
b.stdio[4].on("data", (c) => {
  buf += c;
  for (let e; (e = buf.indexOf("\0")) >= 0;) {
    const m = JSON.parse(buf.slice(0, e));
    buf = buf.slice(e + 1);
    const j = pend.get(m.id);
    if (!j) continue;
    pend.delete(m.id);
    m.error ? j.reject(Error(JSON.stringify(m.error))) : j.resolve(m.result);
  }
});
const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const id = ++seq;
  pend.set(id, { resolve, reject });
  b.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
});
const cleanup = () => {
  try { b.kill(); } catch {}
  try { rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); } catch {}
};
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const ANN = "cheeseNewsToastAnniversaryCheck", SCHED = "cheeseNewsToastScheduleCheck", LIVE = "cheeseLiveChangeCheck";
const ME = "1".repeat(32), OTHER = "2".repeat(32);
const MIN = 60000;

// 페이지 안에서 도는 가짜 저장소·잠금·탭.
function harness(sources) {
  window.reset = (settings, account) => {
    window.tabs?.forEach((tab) => tab.close());
    window.tabs = [];
    window.store = { cheeseNewsToast: settings };
    window.account = account;
    window.calls = { followings: 0, schedules: 0, live: 0 };
    window.fail = false;
    window.gate = null;
    window.chains = {};
  };
  window.emit = (changes) => window.tabs.forEach((tab) => tab.listeners.forEach((l) => l(structuredClone(changes), "local")));
  window.fakeStorage = (listeners) => ({
    local: {
      get: async (keys) => Object.fromEntries((Array.isArray(keys) ? keys : [keys]).filter((k) => k in store).map((k) => [k, structuredClone(store[k])])),
      set: async (values) => {
        Object.assign(store, structuredClone(values));
        emit(Object.fromEntries(Object.entries(values).map(([k, v]) => [k, { newValue: v }])));
      },
      remove: async (keys) => { (Array.isArray(keys) ? keys : [keys]).forEach((k) => delete store[k]); },
    },
    onChanged: { addListener: (l) => listeners.push(l) },
  });
  const load = (kind, value) => async () => {
    calls[kind] += 1;
    if (gate) await gate;
    return fail ? null : structuredClone(value());
  };
  const kst = (ms) => new Date(ms + 9 * 3600000).toISOString().slice(0, 19).replace("T", " ");
  const ids = ["a", "b"].map((c) => c.repeat(32));
  const names = ["가상하나", "가상둘"];
  window.openTab = ({ hidden = false, withAccount = true } = {}) => {
    const frame = document.body.appendChild(document.createElement("iframe"));
    const win = frame.contentWindow;
    let gone;
    const closed = new Promise((resolve) => { gone = resolve; });
    const tab = { hidden, listeners: [], win, close: () => { frame.remove(); gone(); tabs.splice(tabs.indexOf(tab), 1); } };
    Object.defineProperty(win.document, "hidden", { get: () => tab.hidden, configurable: true });
    // 탭 사이 잠금: 이름마다 차례로 돌고, 탭이 닫히면 놓는다.
    Object.defineProperty(win.navigator, "locks", { configurable: true, value: { request: (name, fn) => {
      const run = (chains[name] || Promise.resolve()).then(() => Promise.race([fn(), closed]));
      chains[name] = run.catch(() => {});
      return run;
    } } });
    sources.forEach((source) => win.eval(source));
    tabs.push(tab);
    win.CheeseNewsToast.create({
      storage: fakeStorage(tab.listeners),
      fetchJson: async () => ({ code: 500 }),
      path: () => "/lives",
      loadFollowings: load("followings", () => ({
        // 오늘 0시(한국)로 둬야 시험하는 시각과 상관없이 당일 기념일이다.
        list: ids.map((channelId, i) => ({ channelId, name: names[i], imageUrl: "", notification: i === 0, live: false,
          anniversary: { type: "BIRTHDAY", anniversaryType: "BIRTHDAY", at: `${kst(Date.now()).slice(0, 10)} 00:00:00` } })),
        favorites: [ids[1]],
        groups: [],
      })),
      loadSchedules: load("schedules", () => ids.map((channelId, i) => ({ seq: i + 1, scheduleTitle: `지어낸 일정 ${i + 1}`,
        scheduleDate: kst(Date.now() + 5 * 3600000), channel: { channelId, channelName: names[i] } }))),
      loadLiveList: load("live", () => []),
      ...(withAccount ? { accountId: () => account } : {}),
    });
    return tab;
  };
  window.show = (tab, hidden) => {
    tab.hidden = hidden;
    tab.win.document.dispatchEvent(new tab.win.Event("visibilitychange"));
  };
  return true;
}

(async () => {
  const { targetId } = await call("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
  const ev = async (expression) => {
    const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId);
    if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails).slice(0, 800));
    return r.result.value;
  };
  // 방송 변경 확인은 liveChangeStore.js 가 먼저 있어야 돈다.
  await ev(`(${harness})(${JSON.stringify([read("src/liveChangeStore.js"), read("src/newsToast.js")])})`);

  const base = {
    enabled: true, enter: "none", exit: "none", arrival: "together", duration: 0, max: 0,
    live: false, video: false, gift: false, post: false, dropsWon: false, dropsLost: false, giftExpireDays: [], feverStart: false,
    anniversaryToday: true, anniversaryTomorrow: false, anniversaryTarget: "notify",
    scheduleFound: true, scheduleSoon: true, scheduleTarget: "notify",
    liveTitle: true, liveCategory: true, liveChangeTarget: "notify",
  };
  const settle = () => wait(80);
  const open = async (options = {}) => { await ev(`(openTab(${JSON.stringify(options)}),true)`); await settle(); };
  const reload = async (options) => { await ev(`(tabs[0].close(),true)`); await open(options); };
  const save = async (patch) => { await ev(`fakeStorage([]).local.set({cheeseNewsToast:{...store.cheeseNewsToast,...${JSON.stringify(patch)}}})`); await settle(); };
  // 탭이 없는 동안 설정 화면에서 바꾼 것
  const saveClosed = async (patch) => { await ev(`(tabs[0].close(),Object.assign(store.cheeseNewsToast,${JSON.stringify(patch)}),true)`); };
  const back = async () => { await ev(`(show(tabs[0],true),show(tabs[0],false),true)`); await settle(); };
  // 지난번에 읽은 뒤로 받은 횟수 [팔로잉, 편성표, 라이브]
  const taken = () => ev(`(()=>{const r=[calls.followings,calls.schedules,calls.live];calls={followings:0,schedules:0,live:0};return r})()`);
  const age = (key, ms) => ev(`(store.${key}.at-=${ms},true)`);
  const titles = () => ev(`(store.cheeseNewsToastCards?.items||[]).map(c=>c.entry.title.replace(/ · .*/,'')).sort().join()`);
  const cache = () => ev(`(store.cheeseNewsToastScheduleCache?.items||[]).map(i=>i.name).join()`);
  // 세 목록을 한 번씩 받아 둔 탭 하나에서 시작한다.
  const start = async (patch = {}, options = {}) => {
    await ev(`(reset(${JSON.stringify({ ...base, ...patch })},${JSON.stringify(options.account ?? ME)}),true)`);
    await open(options.tab);
    const first = await taken();
    assert.ok(first[0] === 3 && first[1] === 1 && first[2] === 1, `처음에는 한 번씩 받는다 ${first}`);
  };

  console.log("[새로 읽기]");
  await start();
  check((await titles()) === "🎉 가상하나님의 생일,📅 가상하나" && (await cache()) === "가상하나", "처음 열면 한 번씩 받아 알린다");
  await reload();
  await reload();
  same(await taken(), [0, 0, 0], "방금 확인했으면 두 번 새로 읽어도 받지 않는다");
  await back();
  same(await taken(), [0, 0, 0], "탭으로 돌아와도 받지 않는다");
  check((await titles()) === "🎉 가상하나님의 생일,📅 가상하나", "카드는 그대로다");
  await age(ANN, 29 * MIN);
  await age(SCHED, 29 * MIN);
  await age(LIVE, 50000);
  await reload();
  same(await taken(), [0, 0, 0], "간격(30분·1분)이 덜 지났으면 받지 않는다");
  await age(ANN, 2 * MIN);
  await reload();
  same(await taken(), [1, 0, 0], "기념일은 30분이 지났으면 받는다");
  await age(SCHED, 2 * MIN);
  await reload();
  same(await taken(), [1, 1, 0], "편성표는 30분이 지났으면 받는다");
  await age(LIVE, 11000);
  await reload();
  same(await taken(), [1, 0, 1], "방송 변경은 1분이 지났으면 받는다");
  await ev(`(store.${ANN}.day='2000-01-01',true)`);
  await reload();
  same(await taken(), [1, 0, 0], "기념일은 날이 바뀌면 30분이 안 지나도 받는다");
  await ev(`([store.${ANN},store.${SCHED},store.${LIVE}].forEach(r=>{r.at=Date.now()+86400000}),true)`);
  await reload();
  same(await taken(), [3, 1, 1], "컴퓨터 시계가 뒤로 맞춰져 확인 시각이 앞날이면 받는다");

  console.log("[보는 중에 설정을 바꿀 때]");
  await start();
  await save({ anniversaryTarget: "favorite" });
  same(await taken(), [1, 0, 0], "기념일 대상을 바꾸면 기념일만 바로 받는다");
  check((await titles()).includes("🎉 가상둘님의 생일"), "바꾼 대상의 기념일을 알린다");
  await save({ scheduleTarget: "favorite" });
  same(await taken(), [1, 1, 0], "편성표 대상을 바꾸면 편성표만 바로 받는다");
  check((await cache()) === "가상둘", "바꾼 대상의 일정으로 바꿔 둔다");
  await save({ liveChangeTarget: "favorite" });
  same(await taken(), [1, 0, 1], "방송 변경 대상을 바꾸면 1분이 안 지나도 바로 받는다");
  await save({ x: 0, vertical: "bottom", effectMs: 300 });
  same(await taken(), [0, 0, 0], "토스트 위치·효과만 바꾸면 받지 않는다");
  await reload();
  same(await taken(), [0, 0, 0], "바꾼 설정으로 새로 읽어도 받지 않는다");
  await save({ enabled: false });
  same(await taken(), [0, 0, 0], "끄면 받지 않는다");
  await save({ enabled: true });
  same(await taken(), [3, 1, 1], "껐다 켜면 바로 다시 받는다");
  check((await titles()) === "🎉 가상둘님의 생일,📅 가상둘", "껐다 켜면 오늘 소식을 다시 알린다");
  await saveClosed({ enabled: false });
  await open();
  await save({ enabled: true });
  same(await taken(), [3, 1, 1], "탭이 없을 때 끄고 보는 중에 켜도 바로 받는다");

  console.log("[탭이 없는 동안 바뀐 것]");
  await start();
  await saveClosed({ anniversaryTarget: "favorite" });
  await open();
  same(await taken(), [1, 0, 0], "기념일 대상이 바뀌었으면 새로 열 때 받는다");
  await saveClosed({ scheduleTarget: "favorite" });
  await open();
  same(await taken(), [1, 1, 0], "편성표 대상이 바뀌었으면 새로 열 때 받는다");
  check((await titles()).includes("🎉 가상둘") && (await cache()) === "가상둘", "바꾼 대상으로 알린다");
  await ev(`(tabs[0].close(),account='${OTHER}',true)`);
  await open();
  same(await taken(), [2, 1, 0], "로그인 계정이 바뀌었으면 기념일·편성표를 새로 열 때 받는다");
  await reload();
  same(await taken(), [0, 0, 0], "바뀐 계정으로 다시 새로 읽으면 받지 않는다");
  await ev(`(store.${ANN}={at:Date.now(),day:store.${ANN}.day},store.${SCHED}={at:Date.now()},true)`);
  await reload();
  same(await taken(), [2, 1, 0], "계정·설정이 없는 예전 기록이면 한 번 받는다");
  await reload();
  same(await taken(), [0, 0, 0], "그다음부터는 간격을 지킨다");

  console.log("[받지 못했을 때]");
  await ev(`(reset(${JSON.stringify(base)},'${ME}'),fail=true,true)`);
  await open();
  await taken();
  await ev(`(fail=false,true)`);
  await back();
  same(await taken(), [2, 1, 0], "기념일·편성표는 다음 확인 때 다시 받는다");
  await age(LIVE, MIN);
  await back();
  same(await taken(), [1, 0, 1], "방송 변경은 1분 뒤 확인 때 다시 받는다");
  await ev(`(reset(${JSON.stringify(base)},'${ME}'),gate=new Promise(()=>{}),true)`);
  await open();
  await taken();
  await ev(`(gate=null,true)`);
  await reload();
  await age(ANN, 2 * MIN);
  await age(SCHED, 2 * MIN);
  await back();
  same(await taken(), [2, 1, 0], "받는 도중 새로 읽어 끊겼으면 30분을 기다리지 않고 다시 받는다");
  check((await titles()) === "🎉 가상하나님의 생일,📅 가상하나", "끊겼던 소식을 알린다");

  console.log("[여러 탭]");
  await start();
  await open();
  await open();
  same(await taken(), [0, 0, 0], "탭을 더 열어도 받지 않는다");
  await save({ anniversaryTarget: "favorite", scheduleTarget: "favorite" });
  same(await taken(), [2, 1, 0], "보이는 탭 셋에서 대상을 바꿔도 기념일·편성표는 한 번씩만 받는다");
  await save({ enabled: false });
  await save({ enabled: true });
  same((await taken()).slice(0, 2).map((n, i) => (i ? n : n >= 2)), [true, 1], "탭이 여럿일 때 껐다 켜도 편성표는 한 번만 받는다");
  await ev(`(tabs.slice().forEach(t=>t.close()),true)`);
  await open({ hidden: true });
  await save({ anniversaryTarget: "all", scheduleTarget: "all" });
  same(await taken(), [0, 0, 0], "숨은 탭은 받지 않는다");
  await ev(`(show(tabs[0],false),true)`);
  await settle();
  same((await taken()).slice(0, 2), [2, 1], "숨은 사이 바뀐 대상은 다시 보일 때 받는다");

  console.log("[accountId 가 없거나 비었을 때]");
  for (const [label, options] of [["없어도", { withAccount: false }], ["비어도", {}]]) {
    await ev(`(reset(${JSON.stringify(base)},''),true)`);
    await open(options);
    same(await taken(), [2, 1, 0], `${label} 기념일·편성표를 받는다`);
    await reload(options);
    same(await taken(), [0, 0, 0], `${label} 간격을 지킨다`);
  }

  console.log("[연결]");
  check(!/cheeseNewsToast(Anniversary|Schedule)Check|"cheeseLiveChangeCheck"/.test(read("src/settings.js")), "확인 기록은 내보내기·백업에 넣지 않는다");
  console.log("\n전부 통과");
})().then(() => { cleanup(); process.exit(0); }, (error) => {
  console.error(error);
  cleanup();
  process.exit(1);
});

// 피버타임 시작 토스트(feverTime.js 의 시작 판정 + newsToast.js 의 카드).
// 앞은 순수 함수, 뒤는 실제 확장을 헤드리스 Chrome 에 싣고 가짜 치지직 페이지에서 본다. 채널 이름은 모두 지어낸 값이다.
// SHOT_DIR 를 주면 화면을 PNG 로 남긴다.
"use strict";
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = process.env.CHEESE_ROOT || path.join(__dirname, "..");
const CHROME = process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (ok, label, detail) => {
  console.log(`  ${ok ? "PASS" : "FAIL"} ${label}${ok || detail === undefined ? "" : ` ${JSON.stringify(detail)}`}`);
  if (!ok) failed += 1;
};
const same = (a, b, label) => check(JSON.stringify(a) === JSON.stringify(b), label, a);
const hash = (n) => n.toString(16).padStart(32, "0");
const NOW = Date.UTC(2026, 11, 23, 9);
const MIN = 60000;

const ctx = vm.createContext({ URL, setTimeout, clearTimeout });
ctx.globalThis = ctx;
for (const file of ["src/liveChangeStore.js", "src/feverTime.js", "src/newsToast.js"]) vm.runInContext(read(file), ctx);
const F = ctx.CheeseFeverTime;
const plain = (v) => JSON.parse(JSON.stringify(v));

const T = ctx.CheeseNewsToast;

async function unit() {
  console.log("[시작 판정]");
  const row = (n, roundId) => ({ id: hash(n), roundId, level: 1, viewers: 1, item: {} });
  const before = (ago, rounds = {}) => F.normalizeStore({ v: 2, at: NOW - ago, channels: {}, rounds });
  const started = (store, roundId) => F.startedRows({ before: store, picked: [row(1, roundId)], now: NOW }).length;
  same([started(F.normalizeStore(null), "r2"), started(before(MIN), "r2"), started(before(10 * MIN), "r2"), started(before(10 * MIN + 1), "r2")], [0, 1, 1, 0], "처음 확인·10분 넘은 확인은 기준만, 그 밖에는 시작으로 본다");
  same([started(before(MIN, { r1: NOW - MIN }), "r1"), started(before(MIN, { r1: NOW - MIN }), "r2"), started(before(MIN), "")], [0, 1, 0], "같은 회차는 다시 알리지 않고, 새 회차는 알리고, 회차를 모르면 알리지 않는다");
  const kept = F.nextStore({ before: before(MIN), rows: [row(1, "r1"), row(2, "r2")], picked: [row(1, "r1")], now: NOW });
  same(F.startedRows({ before: kept, picked: [row(2, "r2"), row(3, "r3")], now: NOW + MIN }).map(({ roundId }) => roundId), ["r3"], "이미 진행 중이던 채널을 새로 골라도 '시작'으로 알리지 않는다");
  const missed = F.nextStore({ before: before(MIN), rows: [row(1, "r1")], picked: [row(1, "r1")], missed: [row(1, "r1")], now: NOW });
  same(F.startedRows({ before: missed, picked: [row(1, "r1")], now: NOW + MIN }).length, 1, "탭을 떠나 보여 주지 못한 시작은 다음 확인 때 알린다");

  console.log("[카드]");
  const item = { channelName: "지어낸채널", title: "시험 방송", channelImageUrl: "https://example.com/a.png" };
  const [entry] = plain(T.feverEntries([{ id: hash(1), roundId: "r2", item }], NOW));
  same([entry.id, entry.title, entry.body, entry.url], [`fever:${hash(1)}:r2`, "🔥 지어낸채널 피버타임 시작", "시험 방송", `https://chzzk.naver.com/live/${hash(1)}`], "카드 id 는 채널+회차, 누르면 그 방송");
  const [ongoing] = plain(T.feverEntries([{ id: hash(1), roundId: "r2", item }], NOW, "ongoing"));
  same([ongoing.id === entry.id, ongoing.title], [true, "🔥 지어낸채널 피버타임 진행 중"], "이미 진행 중이던 카드도 id 가 같아 한 회차에 하나만 뜬다");
  same([T.normalizeSettings(null).feverOngoing, T.normalizeSettings({ feverOngoing: true }).feverOngoing], [false, true], "'이미 진행 중이던 피버타임도'는 처음에 꺼져 있다");
  same([undefined, "x", true].map((feverStart) => T.normalizeSettings({ feverStart }).feverStart), [false, false, true], "시작 알림은 처음에 꺼져 있다");
}

const ID = Object.fromEntries(["long", "zero", "collect", "cool", "other", "off", "nocat"].map((k, i) => [k, hash(i + 0xa1)]));
const channel = (key, name, extra = {}) => ({ channelId: ID[key], channelName: name, channelImageUrl: "", verifiedMark: key === "long", personalData: { following: { followDate: "2026-01-01 00:00:00", notification: key === "other" } }, ...extra });
const CHANNELS = [
  channel("long", "이름이아주긴시험채널하나"), channel("zero", "시험채널둘"), channel("collect", "시험채널셋"), channel("cool", "시험채널넷"),
  channel("other", "시험채널다섯"), channel("off", "시험채널여섯"), channel("nocat", "시험채널일곱"),
];
const LIVE = CHANNELS.filter((ch) => ch.channelId !== ID.off);
const PAGE = `<!doctype html><html class="theme_dark"><meta charset="utf-8"><title>fake</title><body style="background:#141517;color:#dfe2ea"><div id="root"><div id="layout-body">본문</div></div><script>localStorage.setItem("userStatus.idhash","${hash(0xfeed)}")</script></body></html>`;

async function browser() {
  const fever = { [ID.long]: ["RUNNING", 9, "1"] };
  const asked = [];
  const api = async (url) => {
    if (url.includes("/fevertime")) {
      asked.push(url);
      // 치지직처럼 진행 중·모집 중인 곳만 온다. 회차 번호는 채널마다 다르다.
      const list = [...Object.entries(fever), [hash(0xbeef), ["RUNNING", 3, "9"]]].filter(([, [state]]) => ["RUNNING", "COLLECTING"].includes(state));
      return [200, { code: 200, content: { data: list.map(([channelId, [state, currentLevel, roundId]]) => ({
        liveInfo: { liveTitle: "시험 방송 제목", concurrentUserCount: 10, channel: CHANNELS.find((ch) => ch.channelId === channelId) || { channelId, channelName: "팔로우하지 않은 채널", channelImageUrl: "" } },
        fevertime: { state, roundId: `${channelId.slice(-4)}-${roundId}`, currentLevel, remainingDurationMilli: 200000 } })) } }];
    }
    if (url.includes("/followings/live")) {
      return [200, { code: 200, content: { followingList: LIVE.map((ch, i) => ({ channelId: ch.channelId, channel: ch, liveInfo: { liveTitle: "시험 방송 제목", concurrentUserCount: 1000 - i, liveCategoryValue: "시험" } })) } }];
    }
    if (url.includes("/channels/followings?")) {
      return [200, { code: 200, content: { totalPage: 1, followingList: CHANNELS.map((ch) => ({ channelId: ch.channelId, channel: ch, streamer: { openLive: ch.channelId !== ID.off } })) } }];
    }
    return [200, {}];
  };

  const prof = fs.mkdtempSync(path.join(os.tmpdir(), "cheese-fever-toast-"));
  const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-pipe", "--enable-unsafe-extension-debugging", `--user-data-dir=${prof}`, "--no-first-run", "--window-size=1280,800"],
    { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
  const deadline = setTimeout(() => { console.error("시간 초과"); chrome.kill(); process.exit(1); }, 85000);
  let id = 0;
  let buf = Buffer.alloc(0);
  const pending = new Map();
  const handlers = [];
  chrome.stdio[4].on("data", (d) => {
    buf = Buffer.concat([buf, d]);
    for (let i; (i = buf.indexOf(0)) >= 0; ) {
      const m = JSON.parse(buf.subarray(0, i).toString());
      buf = buf.subarray(i + 1);
      const p = pending.get(m.id);
      if (m.id && p) {
        pending.delete(m.id);
        if (m.error) p.rej(new Error(JSON.stringify(m.error)));
        else p.res(m.result);
      } else handlers.forEach((h) => h(m));
    }
  });
  const call = (method, params = {}, sessionId) => new Promise((res, rej) => {
    pending.set(++id, { res, rej });
    chrome.stdio[3].write(`${JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })}\0`);
  });
  async function open(url, fakePage) {
    const { targetId } = await call("Target.createTarget", { url: "about:blank", newWindow: true });
    const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
    const s = (method, params) => call(method, params, sessionId);
    await s("Emulation.setFocusEmulationEnabled", { enabled: true });
    if (fakePage) {
      await s("Fetch.enable", { patterns: [{ urlPattern: "http*" }] });
      handlers.push(async (m) => {
        if (m.sessionId !== sessionId || m.method !== "Fetch.requestPaused") return;
        const { request, requestId, resourceType } = m.params;
        const doc = resourceType === "Document";
        const [code, body] = doc ? [200, PAGE] : await api(request.url);
        void s("Fetch.fulfillRequest", { requestId, responseCode: code, body: Buffer.from(doc ? body : JSON.stringify(body)).toString("base64"),
          responseHeaders: [{ name: "Content-Type", value: doc ? "text/html; charset=utf-8" : "application/json" },
            { name: "Access-Control-Allow-Origin", value: "https://chzzk.naver.com" }, { name: "Access-Control-Allow-Credentials", value: "true" }] }).catch(() => {});
      });
    }
    await s("Page.navigate", { url });
    const ev = async (expression) => {
      const r = await s("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400));
      return r.result.value;
    };
    const until = async (expression, ms = 12000) => {
      for (const t = Date.now(); Date.now() - t < ms; await wait(60)) if (await ev(expression).catch(() => false)) return true;
      return false;
    };
    return { s, ev, until };
  }
  try {
    console.log("[시작 토스트]");
    const { id: ext } = await call("Extensions.loadUnpacked", { path: ROOT });
    const settings = await open(`chrome-extension://${ext}/settings.html?view=tab`);
    await settings.until("!!globalThis.chrome?.storage?.local");
    const set = (value) => settings.ev(`chrome.storage.local.set(${JSON.stringify(value)})`);
    const get = (key) => settings.ev(`chrome.storage.local.get(${JSON.stringify(key)}).then((d) => d[${JSON.stringify(key)}])`);
    const toast = { enabled: true, feverStart: true, feverTarget: "all", duration: 0, max: 0, arrival: "together", liveTitle: false, liveCategory: false };
    // 확인할 때가 되도록 지난 확인을 3분 전으로 돌린다(실제로 기다리지 않는다).
    const expire = async () => {
      const [last, st] = [await get("cheeseFeverTimeCheck"), await get("cheeseFeverTimeState")];
      if (st) st.at = Math.min(st.at, Date.now() - 180000);
      await set({ ...(st ? { cheeseFeverTimeState: st } : {}), cheeseFeverTimeCheck: { ...last, at: Date.now() - 180000 } });
    };
    // 피버타임 표시는 끝까지 꺼 둔다.
    let nudge = false;
    const recheck = async (change) => {
      await expire();
      if (change) {
        const st = await get("cheeseFeverTimeState");
        change(st);
        await set({ cheeseFeverTimeState: st });
      }
      nudge = !nudge;
      await set({ cheeseFeatureHidden: { chatHideInputPlaceholder: nudge } });
      await wait(1500);
    };
    const titles = (page) => page.ev(`[...document.querySelectorAll('.cheese-news-toast-card strong')].map((el) => el.textContent).sort()`);
    const card = (key) => `🔥 ${CHANNELS.find((ch) => ch.channelId === ID[key]).channelName} 피버타임 시작`;

    await set({ cheeseNewsToast: { ...toast, feverStart: false }, cheeseFeatureHidden: {} });
    const a = await open("https://chzzk.naver.com/lives", true);
    await wait(5000);
    same(asked.length, 0, "표시와 시작 알림이 모두 꺼져 있으면 요청 0");
    await set({ cheeseNewsToast: toast });
    await wait(2500);
    same([asked.length, await titles(a)], [1, []], "켜면 사이드바가 없는 화면에서도 확인하고, 이미 진행 중이던 곳은 알리지 않는다");

    const b = await open("https://chzzk.naver.com/following", true);
    await wait(3000);
    asked.length = 0;
    fever[ID.zero] = ["RUNNING", 0, "2"];
    await recheck();
    same([await titles(a), await titles(b), asked.length], [[card("zero")], [card("zero")], 1], "시작하면 카드 하나를 두 탭이 함께 보이고, 확인은 한 번만 한다");
    if (process.env.SHOT_DIR) {
      const { data } = await a.s("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(path.join(process.env.SHOT_DIR, "fever-toast.png"), Buffer.from(data, "base64"));
    }
    fever[ID.zero] = ["RUNNING", 3, "2"];
    await recheck();
    same([await titles(a), (await get("cheeseNewsToastCards")).items.length], [[card("zero")], 1], "레벨이 올라도 카드는 하나");
    await a.ev(`document.querySelector('.cheese-news-toast-close').click()`);
    await wait(700);
    await recheck();
    same([await titles(a), await titles(b)], [[], []], "닫은 카드는 다시 뜨지 않는다");

    console.log("[보고 있는 방송·끝난 피버타임]");
    const c = await open(`https://chzzk.naver.com/live/${ID.nocat}`, true);
    await wait(3000);
    await a.ev(`(() => { const cell = document.createElement("div"); cell.className = "mv-cell"; cell.dataset.channelId = "${ID.other}"; document.body.append(cell); })()`);
    fever[ID.nocat] = ["RUNNING", 1, "3"];
    fever[ID.collect] = ["RUNNING", 1, "3"];
    fever[ID.other] = ["RUNNING", 1, "3"];
    await recheck();
    const [ta, tc] = [await titles(a), await titles(c)];
    check(ta.includes(card("collect")) && !ta.includes(card("other")), "멀티뷰 칸에서 보고 있는 채널만 뺀다", ta);
    check(tc.includes(card("collect")) && !tc.includes(card("nocat")), "보고 있는 방송의 탭에는 띄우지 않는다", tc);
    fever[ID.collect] = ["IN_COOLTIME", 0, "3"];
    fever[ID.nocat] = ["IDLE", 0, ""];
    fever[ID.other] = ["IDLE", 0, ""];
    await recheck();
    same([await titles(a), await titles(b), await titles(c)], [[], [], []], "끝나면 떠 있는 카드를 거둔다");

    console.log("[기준]");
    fever[ID.cool] = ["RUNNING", 1, "4"];
    await recheck();
    same(await titles(b), [card("cool")], "끝난 뒤 새 회차가 시작되면 다시 알린다");
    fever[ID.other] = ["RUNNING", 1, "4"];
    await recheck((st) => { st.at = Date.now() - 11 * MIN; });
    same(await titles(b), [card("cool")], "10분 넘게 확인하지 못한 사이 시작한 것은 알리지 않는다");
    await a.ev(`document.querySelector('.mv-cell')?.remove()`);
    await recheck();
    same(await titles(a), [card("cool")], "그 뒤 확인에서도 새로 시작한 것으로 보지 않는다");
    await set({ cheeseNewsToast: { ...toast, feverStart: false } });
    await wait(900);
    same([await titles(a), await titles(b)], [[], []], "시작 알림을 끄면 떠 있는 카드도 거둔다");
    asked.length = 0;
    await recheck();
    same(asked.length, 0, "끄면 요청 0");

    console.log("[이미 진행 중이던 피버타임]");
    const running = (key) => card(key).replace("시작", "진행 중");
    fever[ID.zero] = ["IDLE", 0, ""];
    await set({ cheeseNewsToast: { ...toast, feverStart: false, feverOngoing: true } });
    asked.length = 0;
    await recheck();
    same([asked.length, await titles(a)], [0, []], "시작 알림이 꺼져 있으면 이 설정만으로는 확인하지 않는다");
    await set({ cheeseNewsToast: { ...toast, feverOngoing: true, max: 2, feverTarget: "favnotify" }, cheeseFollowFavorites: [ID.long], cheeseFeverTimeState: { v: 1, channels: {} } });
    await wait(1200);
    await recheck();
    same([await titles(b), (await get("cheeseNewsToastCards")).items.every(({ entry }) => entry.kind === "ongoing")], [[running("long"), running("other")].sort(), true], "처음 확인했을 때 이미 진행 중이던 채널을 알린다");
    await b.ev(`document.querySelectorAll('.cheese-news-toast-close').forEach((el) => el.click())`);
    await wait(900);
    await recheck();
    same([await titles(b), (await get("cheeseNewsToastCards")).items.length], [[], 0], "닫은 뒤 같은 회차는 다시 알리지 않는다");
    await set({ cheeseNewsToast: { ...toast, feverOngoing: true, max: 1, feverTarget: "all" }, cheeseFollowFavorites: [ID.zero], cheeseFeverTimeState: { v: 1, channels: {} } });
    fever[ID.long] = ["RUNNING", 1, "7"];
    fever[ID.zero] = ["RUNNING", 1, "7"];
    await wait(1200);
    await recheck();
    same(await titles(b), [running("zero")], "최대 개수를 넘으면 즐겨찾기를 남긴다");
    await set({ cheeseNewsToast: { ...toast, feverStart: false } });
    await wait(900);

    console.log("[테스트 패널]");
    await a.s("Page.bringToFront");
    await set({ cheeseNewsToastTest: Date.now() });
    check(await a.until(`!!document.querySelector('[data-lab-key="labKind"][data-lab-value="fever"]')`), "테스트 패널에 피버타임 종류가 있다");
    await a.ev(`document.querySelector('[data-lab-key="labKind"][data-lab-value="fever"]').click()`);
    await wait(1200);
    const samples = await titles(a);
    check(samples.length === 3 && samples.every((text) => /^🔥 .+ 피버타임 시작$/.test(text)), "고르면 피버타임 카드로 보여 준다", samples);
    if (process.env.SHOT_DIR) {
      const { data } = await a.s("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(path.join(process.env.SHOT_DIR, "fever-lab.png"), Buffer.from(data, "base64"));
    }
  } finally {
    clearTimeout(deadline);
    const closed = new Promise((r) => chrome.once("exit", r));
    chrome.kill();
    await Promise.race([closed, wait(3000)]);
    try { fs.rmSync(prof, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
  }
}

(async () => {
  await unit();
  await browser();
  console.log(failed ? `\n${failed}개 실패` : "\n전부 통과");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

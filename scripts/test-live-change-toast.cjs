// 방제·카테고리 변경 토스트: 가짜 치지직 페이지에서 실제 newsToast.js·liveChangeStore.js 를 돌린다.
//  - 처음은 기준만, 바뀌면 카드, 5분 안에 또 고치면 같은 카드를 고쳐 쓰고, 처음 값으로 되돌리면 거둔다
//  - 껐다 다시 켠 방송·대상 아닌 채널은 알리지 않는다
//  - 토스트를 꺼도 수신함 탭이 켜져 있으면 기록만 남긴다
// 채널·방제는 지어낸 값이다.
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
const A = "a".repeat(32), B = "b".repeat(32), ME = "e".repeat(32);

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><style>${read("src/content.css").replace(/<\/style>/g, "")}</style></head><body>
<script>
  const store = {};
  const listeners = [];
  window.__store = store;
  window.__storage = {
    local: {
      get: async (keys) => { const out = {}; for (const k of [].concat(keys || [])) if (k in store) out[k] = JSON.parse(JSON.stringify(store[k])); return out; },
      set: async (obj) => {
        const changes = {};
        for (const [k, v] of Object.entries(obj)) { changes[k] = { oldValue: store[k], newValue: JSON.parse(JSON.stringify(v)) }; store[k] = JSON.parse(JSON.stringify(v)); }
        setTimeout(() => listeners.forEach((fn) => fn(changes, "local")), 0);
      },
      remove: async (keys) => { for (const k of [].concat(keys)) delete store[k]; },
    },
    onChanged: { addListener: (fn) => listeners.push(fn) },
  };
  window.chrome = { storage: window.__storage, runtime: { getURL: (p) => p } };
</script>
<script>${read("src/liveChangeStore.js")}</script>
<script>${read("src/newsToast.js")}</script>
</body></html>`;

const dir = fs.mkdtempSync(path.join(tmpdir(), "cheese-live-change-"));
const browser = spawn(process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", [
  "--headless=new", "--disable-gpu", "--no-first-run", "--remote-debugging-pipe", `--user-data-dir=${dir}`,
], { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
let buffer = "", seq = 0;
const pending = new Map();
const listeners = [];
browser.stdio[4].on("data", (chunk) => {
  buffer += chunk;
  for (let end; (end = buffer.indexOf("\0")) >= 0;) {
    const raw = buffer.slice(0, end);
    buffer = buffer.slice(end + 1);
    if (!raw) continue;
    const msg = JSON.parse(raw);
    if (msg.method) { listeners.forEach((fn) => fn(msg)); continue; }
    const job = pending.get(msg.id);
    if (!job) continue;
    pending.delete(msg.id);
    if (msg.error) job.reject(Error(JSON.stringify(msg.error))); else job.resolve(msg.result);
  }
});
const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const id = ++seq;
  pending.set(id, { resolve, reject });
  browser.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const ok = (cond, label) => {
  console.log((cond ? "  PASS " : "  FAIL ") + label);
  if (!cond) failed += 1;
};
const deadline = setTimeout(() => { console.log("  FAIL 시간 초과"); browser.kill("SIGTERM"); process.exit(1); }, 60000);

(async () => {
  try {
    const { targetId } = await call("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
    const command = (m, p) => call(m, p, sessionId);
    const ev = async (expression) => {
      const r = await command("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails).slice(0, 600));
      return r.result.value;
    };
    const requests = [];
    listeners.push(async (msg) => {
      if (msg.method !== "Fetch.requestPaused" || msg.sessionId !== sessionId) return;
      const { requestId, request } = msg.params;
      requests.push(request.url);
      if (request.url.startsWith("https://chzzk.naver.com/live/")) {
        await command("Fetch.fulfillRequest", { requestId, responseCode: 200,
          responseHeaders: [{ name: "Content-Type", value: "text/html; charset=utf-8" }], body: Buffer.from(PAGE).toString("base64") });
      } else {
        await command("Fetch.fulfillRequest", { requestId, responseCode: 404, body: "" });
      }
    });
    await command("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
    await command("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await command("Page.enable");
    await command("Page.navigate", { url: `https://chzzk.naver.com/live/${A}` });
    await sleep(500);

    // 다른 소식은 꺼 두고 방송 변경만 켠다. 대상은 기본(즐겨찾기 + 알림 켠 채널) → A(알림 켬)만.
    await ev(`(async () => {
      await __storage.local.set({ cheeseNewsToast: { enabled: true, live: false, video: false, gift: false, post: false, dropsWon: false, dropsLost: false,
        community: false, lounge: false, anniversaryToday: false, scheduleFound: false, scheduleSoon: false, duration: 0, arrival: "together", enter: "none", exit: "none" } });
      window.__live = [];
      window.__openAt = {};
      window.__history = false;
      window.__toast = CheeseNewsToast.create({
        storage: __storage,
        fetchJson: async () => ({ code: 404 }),
        loadFollowings: async () => ({ list: [{ channelId: "${A}", notification: true }, { channelId: "${B}", notification: false }], favorites: [], groups: [] }),
        loadSchedules: async () => [],
        loadLiveList: async () => window.__live,
        loadLiveOpenDate: async (id) => window.__openAt[id] || 0,
        accountId: () => "${ME}",
        liveHistoryOn: () => window.__history,
      });
      await new Promise((r) => setTimeout(r, 300));
      return true;
    })()`);
    const step = async (items, openAt = {}) => {
      await ev(`window.__live = ${JSON.stringify(items)}; window.__openAt = ${JSON.stringify(openAt)}; __toast.pollLiveChange({ force: true }).then(() => new Promise((r) => setTimeout(r, 250)))`);
    };
    const cards = () => ev(`[...document.querySelectorAll('.cheese-news-toast-card')].map((c) => ({
      label: c.querySelector('.cheese-news-toast-meta span')?.textContent || '', title: c.querySelector('strong')?.textContent || '',
      body: c.querySelector('.cheese-news-toast-body')?.textContent || '' }))`);
    const records = () => ev(`(__store.cheeseLiveChangeLog?.accounts?.["${ME}"] || [])`);
    const L = (id, title, category, name = "가상채널") => ({ channelId: id, channelName: name, channelImageUrl: "", title, category });

    await step([L(A, "가짜 방송", "게임"), L(B, "남의 방송", "토크", "가상둘")]);
    ok((await cards()).length === 0 && (await records()).length === 0 && !!(await ev(`__store.cheeseLiveChangeState?.channels?.["${A}"]`)),
      "처음 확인은 기준만 잡는다(카드·기록 없음)");

    await step([L(A, "가짜 방송 2부", "게임"), L(B, "남의 방송 바뀜", "토크", "가상둘")]);
    let c = await cards();
    ok(c.length === 1 && c[0].label === "방송 변경 · 방제" && c[0].title === "✏️ 가상채널 · 방제 변경" && c[0].body === "[방제] 가짜 방송 → 가짜 방송 2부",
      `방제가 바뀌면 카드(대상 아닌 채널은 알리지 않는다) ${JSON.stringify(c)}`);
    ok((await records()).length === 1, "기록도 하나 남는다");

    await step([L(A, "가짜 방송 2부!", "게임")]);
    c = await cards();
    ok(c.length === 1 && c[0].body === "[방제] 가짜 방송 → 가짜 방송 2부!", `5분 안에 또 고치면 같은 카드를 고쳐 쓴다 ${JSON.stringify(c)}`);
    const rec = (await records())[0];
    ok(rec?.steps?.length === 2 && rec.title.from === "가짜 방송", "기록도 한 줄(처음 → 마지막), 고친 차례는 steps");

    await step([L(A, "가짜 방송 2부!", "토크")]);
    c = await cards();
    ok(c.length === 1 && c[0].label === "방송 변경" && c[0].body === "[방제] 가짜 방송 → 가짜 방송 2부!\n[카테고리] 게임 → 토크",
      `카테고리도 바뀌면 같은 카드에 두 줄 ${JSON.stringify(c)}`);
    const shot = await command("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(dir, "live-change-toast.png"), Buffer.from(shot.data, "base64"));

    await step([L(A, "가짜 방송", "게임")]);
    await sleep(300);
    ok((await cards()).length === 0 && (await records()).length === 0, "처음 값으로 되돌리면 카드와 기록을 거둔다");

    // 껐다 다시 켠 방송: 시작 시각이 지난번에 본 때보다 뒤.
    const seen = await ev(`__store.cheeseLiveChangeState.channels["${A}"].seenAt`);
    await step([L(A, "새 방송 방제", "게임")], { [A]: seen + 30000 });
    ok((await cards()).length === 0 && (await records()).length === 0, "껐다 다시 켠 방송의 방제는 변경이 아니다");

    // 토스트를 끄고 수신함 탭만 켬 → 기록만.
    await ev(`(async () => { const s = (await __storage.local.get("cheeseNewsToast")).cheeseNewsToast; s.enabled = false; window.__history = true;
      await __storage.local.set({ cheeseNewsToast: s }); await new Promise((r) => setTimeout(r, 200)); return true; })()`);
    await step([L(A, "새 방송 방제", "게임")]);
    await step([L(A, "기록만 남는 방제", "게임")]);
    ok((await cards()).length === 0 && (await records()).length === 1, "토스트를 꺼도 수신함 탭이 켜져 있으면 기록만 남긴다");
    await ev(`window.__history = false; true`);
    await step([L(A, "아무것도 안 함", "게임")]);
    ok((await records()).length === 1 && (await records())[0].title.to === "기록만 남는 방제", "둘 다 꺼져 있으면 확인하지 않는다");
    ok(!requests.some((u) => /notification\/read/.test(u)), "읽음 요청을 보내지 않는다");
    console.log(`  screenshot: ${dir}`);
  } catch (error) {
    console.log("  FAIL " + (error?.stack || error));
    failed += 1;
  } finally {
    clearTimeout(deadline);
    browser.kill("SIGTERM");
    console.log(failed ? `\n${failed}개 실패` : "\n전부 통과");
    process.exit(failed ? 1 : 0);
  }
})();

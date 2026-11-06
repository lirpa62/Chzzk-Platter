// 멀티뷰 채널 고르기 화면: 다음 묶음 스켈레톤이 빈칸·스크롤 튐을 남기지 않는지.
//
// 실제 multiview.html 을 로컬 서버로 띄우고 chrome API·치지직 API 만 스텁으로 바꾼다.
// 새로고침은 Page.reload 로 실제로 한다(저장소 스텁은 localStorage 에 둬서 새로고침에도 남는다).
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { mkdtempSync, readFileSync, rmSync } = require("node:fs");
const http = require("node:http");
const { tmpdir } = require("node:os");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(new URL(req.url, "http://x").pathname));
  try {
    assert.ok(file.startsWith(ROOT));
    const body = readFileSync(file);
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end();
  }
});

const STUB = `(() => {
  const read = () => JSON.parse(localStorage.getItem("__stub") || "{}");
  const listeners = [];
  const hex = (n) => n.toString(16).padStart(32, "a");
  const row = (n, viewers) => ({ channel: { channelId: hex(n), channelName: "채널" + n, channelImageUrl: "" },
    liveTitle: "방송" + n, concurrentUserCount: viewers, tags: n % 2 ? ["태그"] : [], liveCategoryValue: "게임" });
  const content = (url) => {
    const u = new URL(url);
    if (u.pathname.endsWith("/following-lives")) {
      return { followingList: [1, 2, 3].map((n) => ({ channelId: hex(n), channel: { channelId: hex(n), channelName: "채널" + n, channelImageUrl: "" },
        streamer: { openLive: true }, liveInfo: { liveTitle: "방송" + n, concurrentUserCount: 100 * n, tags: [], liveCategoryValue: "게임" } })) };
    }
    if (u.pathname.endsWith("/lives")) {
      const at = Number(u.searchParams.get("liveId") || 0);
      if (at >= 10) return { data: [], page: {} };
      const start = at * 40 + 100;
      return { data: Array.from({ length: 40 }, (_, i) => row(start + i, 90000 - start - i)),
        page: { next: { concurrentUserCount: 90000 - start - 39, liveId: at + 1 } } };
    }
    return {};
  };
  window.chrome = {
    runtime: { getURL: (p) => "/" + p, sendMessage: async (msg) => {
      if (msg?.type === "MULTIVIEW_API") {
        await new Promise((r) => setTimeout(r, 60));
        return { ok: true, content: content(msg.url) };
      }
      if (msg?.type === "MULTIVIEW_HOST_FIND") return { ok: true, hosts: [] };
      return { ok: false, reason: "unknown" };
    } },
    storage: {
      local: {
        get: async () => read(),
        set: async (values) => {
          const store = read();
          const changes = {};
          for (const [key, value] of Object.entries(values)) { changes[key] = { oldValue: store[key], newValue: value }; store[key] = value; }
          localStorage.setItem("__stub", JSON.stringify(store));
          listeners.forEach((listener) => listener(changes, "local"));
        },
        remove: async (keys) => {
          const store = read();
          const changes = {};
          for (const key of [].concat(keys)) { changes[key] = { oldValue: store[key], newValue: undefined }; delete store[key]; }
          localStorage.setItem("__stub", JSON.stringify(store));
          listeners.forEach((listener) => listener(changes, "local"));
        },
      },
      session: {
        get: async (key) => ({ [key]: JSON.parse(localStorage.getItem("__session") || "{}")[key] }),
        set: async (values) => localStorage.setItem("__session", JSON.stringify({ ...JSON.parse(localStorage.getItem("__session") || "{}"), ...values })),
      },
      onChanged: { addListener: (listener) => listeners.push(listener) },
    },
    tabs: { create: () => {} },
  };
})();`;

let failed = 0;
const check = (ok, name) => {
  console.log(`  ${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) failed += 1;
};

(async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}/multiview.html`;
  const dir = mkdtempSync(path.join(tmpdir(), "cheese-mv-picker-"));
  const browser = spawn(process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    ["--headless=new", "--disable-gpu", "--no-first-run", "--remote-debugging-pipe", `--user-data-dir=${dir}`],
    { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
  let buf = "";
  let seq = 0;
  const pending = new Map();
  browser.stdio[4].on("data", (chunk) => {
    buf += chunk;
    for (let at; (at = buf.indexOf("\0")) >= 0;) {
      const raw = buf.slice(0, at);
      buf = buf.slice(at + 1);
      if (!raw) continue;
      const msg = JSON.parse(raw);
      const job = pending.get(msg.id);
      if (!job) continue;
      pending.delete(msg.id);
      msg.error ? job.reject(Error(JSON.stringify(msg.error))) : job.resolve(msg.result);
    }
  });
  const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    browser.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
  });
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  try {
    const { targetId } = await call("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
    const ev = async (expression) => {
      const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId);
      if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails).slice(0, 700));
      return r.result.value;
    };
    await call("Page.enable", {}, sessionId);
    await call("Runtime.enable", {}, sessionId);
    await call("Emulation.setDeviceMetricsOverride", { width: 2000, height: 1000, deviceScaleFactor: 1, mobile: false }, sessionId);
    await call("Page.addScriptToEvaluateOnNewDocument", { source: STUB }, sessionId);
    const ready = async () => {
      for (let i = 0; i < 100; i += 1) {
        if (await ev(`!!document.querySelector('[data-mv-source][aria-pressed="true"]') && !document.getElementById('mvChannelList')?.hasAttribute('aria-busy')`)) return;
        await sleep(50);
      }
      throw Error("고르기 화면이 준비되지 않았다");
    };
    const open = async (url = base) => { await call("Page.navigate", { url }, sessionId); await sleep(150); await ready(); };
    const reload = async () => { await call("Page.reload", {}, sessionId); await sleep(150); await ready(); };
    const tab = () => ev(`document.querySelector('[data-mv-source][aria-pressed="true"]')?.dataset.mvSource`);
    const click = async (selector) => { await ev(`document.querySelector(${JSON.stringify(selector)}).click(); 1`); await sleep(60); await ready(); };
    const chosen = () => ev(`[...document.querySelectorAll('#mvChosenList [data-mv-chosen]')].map((el) => el.dataset.mvChosen)`);
    const stored = (key) => ev(`JSON.parse(localStorage.getItem('__stub') || '{}')[${JSON.stringify(key)}] ?? null`);
    const setStored = (key, value) => ev(`chrome.storage.local.set({ ${JSON.stringify(key)}: ${JSON.stringify(value)} })`);

    await open();
    check(await tab() === "following", "저장값이 없으면 팔로잉 탭에서 시작한다");

    console.log("다음 묶음 스켈레톤");
    await click('[data-mv-source="all"]');
    await ev(`(() => {
      const box = document.getElementById('mvChannelList');
      window.__jumps = 0; window.__skeletons = 0;
      let prev = box.scrollTop;
      const tick = () => {
        if (box.scrollTop < prev - 2) window.__jumps += 1;
        prev = box.scrollTop;
        if (box.querySelector('.mv-paged-skeleton')) window.__skeletons += 1;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      return 1;
    })()`);
    const until = Date.now() + 9000;
    while (Date.now() < until) {
      await call("Input.dispatchMouseEvent", { type: "mouseWheel", x: 800, y: 500, deltaX: 0, deltaY: 500 }, sessionId);
      await sleep(100);
      if (await ev(`document.querySelectorAll('#mvChannelList [data-mv-pick]').length`) >= 440) break;
    }
    await sleep(300);
    const list = await ev(`(() => {
      const cards = document.querySelector('#mvChannelList .mv-cards');
      const first = cards.firstElementChild;
      return {
        count: cards.querySelectorAll('[data-mv-pick]').length,
        others: [...cards.children].filter((el) => !el.matches('[data-mv-pick]')).length,
        nested: cards.querySelectorAll('.mv-section, .mv-cards').length,
        left: first.getBoundingClientRect().left - cards.getBoundingClientRect().left,
        top: first.getBoundingClientRect().top - cards.getBoundingClientRect().top,
        jumps: window.__jumps, skeletons: window.__skeletons,
      };
    })()`);
    check(list.count >= 200, `휠로 내리면 다음 묶음을 계속 받는다 (${list.count}개)`);
    check(list.skeletons > 0, "받는 동안 스켈레톤 카드가 보인다");
    check(list.others === 0 && list.nested === 0, `목록 안에 카드 말고 다른 것이 남지 않는다 ${JSON.stringify(list)}`);
    check(list.left === 0 && list.top === 0, "첫 카드가 첫 줄 첫 칸에 있다(빈칸 없음)");
    check(list.jumps === 0, `내려가는 동안 스크롤이 위로 튀지 않는다 (${list.jumps}번)`);

  } finally {
    browser.kill();
    server.close();
    try { rmSync(dir, { recursive: true, force: true }); } catch {}
  }
  if (failed) {
    console.log(`실패 ${failed}개`);
    process.exit(1);
  }
  console.log("전부 통과");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

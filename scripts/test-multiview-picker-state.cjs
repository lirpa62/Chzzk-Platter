// 멀티뷰 채널 고르기 화면: 다음 묶음 스켈레톤이 빈칸·스크롤 튐을 남기지 않는지, F5 뒤에도 탭·고른 채널이 남는지, 호버 미리보기가 조건대로 열리고 닫히는지.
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
        streamer: { openLive: true }, adult: n === 3, liveInfo: { liveTitle: "방송" + n, concurrentUserCount: 100 * n, tags: [], liveCategoryValue: "게임" } })) };
    }
    if (u.pathname.endsWith("/live-detail")) {
      window.__detailCalls.push(u.pathname);
      return { status: window.__detailStatus || "OPEN", ...(window.__detailAdult || {}), livePlaybackJson: JSON.stringify({ media: [{ protocol: "HLS", path: window.__hlsPath || "/stream/master.m3u8" }] }) };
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
  window.__detailCalls = [];
  // 재생 정책·실제 영상은 여기서 보지 않는다. play 는 성공으로 둔다(실패 경로는 __playFails 로 따로 본다).
  HTMLMediaElement.prototype.play = function () {
    return window.__playFails && !this.muted ? Promise.reject(new Error("자동 재생 막힘")) : Promise.resolve();
  };
  window.__hlsList = [];
  window.Hls = class {
    static isSupported() { return true; }
    static Events = { ERROR: "error", MANIFEST_PARSED: "parsed" };
    constructor(config) { this.config = config; this.handlers = {}; window.__hlsList.push(this); }
    on(name, handler) { this.handlers[name] = handler; }
    loadSource(url) { this.url = url; }
    attachMedia(video) {
      this.media = video;
      setTimeout(() => this.handlers.parsed?.("parsed", { levels: [{ height: 1080 }, { height: 360 }, { height: 720 }, { height: 480 }] }), 0);
    }
    destroy() { this.destroyed = true; }
  };
  window.chrome = {
    runtime: { getURL: (p) => "/" + p, sendMessage: async (msg) => {
      if (msg?.type === "MULTIVIEW_API") {
        await new Promise((r) => setTimeout(r, 60));
        if (window.__netFail && msg.url.includes("live-detail")) return { ok: false, reason: "HTTP 500" };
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
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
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

    console.log("탭 기억");
    await reload();
    check(await tab() === "all", "라이브 탭에서 새로고침하면 라이브 탭이다");
    check(await ev(`document.querySelectorAll('#mvChannelList [data-mv-pick]').length`) > 0, "복원한 탭의 목록을 그린다");
    await click('[data-mv-source="custom"]');
    await reload();
    check(await tab() === "custom" && await ev(`!document.getElementById('mvFolders').hidden`), "전용 팔로잉은 구역 줄과 함께 복원한다");
    await click('[data-mv-source="all"]');
    await open();
    check(await tab() === "all", "다시 열어도 마지막 탭에서 시작한다");
    await setStored("cheeseMultiviewSetupTab", "없는탭");
    await reload();
    check(await tab() === "following", "알 수 없는 저장값이면 팔로잉 탭에서 시작한다");
    await setStored("cheeseMultiviewRememberSetupTab", false);
    await sleep(30);
    check(await stored("cheeseMultiviewSetupTab") === null, "기억을 끄면 저장값을 지운다");
    await click('[data-mv-source="all"]');
    check(await stored("cheeseMultiviewSetupTab") === null, "기억을 끄면 탭을 저장하지 않는다");
    await reload();
    check(await tab() === "following", "기억을 끄면 팔로잉 탭에서 시작한다");
    await setStored("cheeseMultiviewRememberSetupTab", true);

    console.log("고른 채널 유지");
    await reload();
    const a = await ev(`document.querySelectorAll('#mvChannelList [data-mv-pick]')[0].dataset.mvPick`);
    const b = await ev(`document.querySelectorAll('#mvChannelList [data-mv-pick]')[1].dataset.mvPick`);
    await ev(`document.querySelectorAll('#mvChannelList [data-mv-pick]')[0].click(); 1`);
    await ev(`document.querySelector('#mvChannelList [data-mv-pick="${b}"]').click(); 1`);
    const layouts = await ev(`[...document.querySelectorAll('[data-mv-layout]')].map((el) => el.dataset.mvLayout)`);
    assert.ok(layouts.length >= 2, "2채널 배치가 둘 이상이어야 검사할 수 있다");
    await ev(`document.querySelector('[data-mv-layout="${layouts[1]}"]').click(); 1`);
    const layoutState = () => ev(`document.querySelector('[data-mv-layout][aria-checked="true"], [data-mv-layout][aria-pressed="true"], [data-mv-layout].is-on')?.dataset.mvLayout`);
    const picked = await layoutState();
    await reload();
    assert.deepEqual(await chosen(), [a, b]);
    check(true, "새로고침해도 고른 채널과 순서가 남는다");
    check(await ev(`document.querySelectorAll('#mvChannelList .mv-card.is-on').length`) === 2, "목록에도 선택 표시가 된다");
    check(await ev(`!document.getElementById('mvStart').disabled`), "복원한 채널로 바로 시작할 수 있다");
    check(picked && await layoutState() === picked, `고른 배치도 남는다 (${picked})`);
    await ev(`document.querySelector('#mvChosenList [data-mv-remove="${b}"]').click(); 1`);
    await reload();
    assert.deepEqual(await chosen(), [a]);
    check(true, "뺀 채널은 새로고침 뒤에도 빠져 있다");
    await ev(`document.getElementById('mvChosenClear').click(); 1`);
    await reload();
    check((await chosen()).length === 0, "모두 비운 뒤 새로고침하면 비어 있다");
    await ev(`document.querySelectorAll('#mvChannelList [data-mv-pick]')[0].click(); 1`);
    await setStored("cheeseMultiviewRememberSetupChosen", false);
    await sleep(30);
    check(await ev(`sessionStorage.getItem('cheeseMultiviewSetupChosen:')`) === null, "유지를 끄면 저장값을 지운다");
    await reload();
    check((await chosen()).length === 0, "유지를 끄면 새로고침 때 사라진다");
    await setStored("cheeseMultiviewRememberSetupChosen", true);

    console.log("고르기 화면 열기로 들어온 탭");
    const channel = { channelId: "b".repeat(32), channelName: "넘겨받은1", channelImageUrl: "" };
    const channel2 = { channelId: "c".repeat(32), channelName: "넘겨받은2", channelImageUrl: "" };
    const prefix = readFileSync(path.join(ROOT, "src/multiview.js"), "utf8").match(/const HANDOFF_PREFIX = "([^"]+)"/)?.[1];
    assert.ok(prefix, "HANDOFF_PREFIX 를 찾지 못했다");
    await ev(`chrome.storage.session.set({ '${prefix}:s1': ${JSON.stringify({ chosen: [channel, channel2] })} })`);
    await open(`${base}?setup=s1`);
    assert.deepEqual(await chosen(), [channel.channelId, channel2.channelId]);
    check(true, "넘겨받은 구성을 연다");
    await ev(`document.querySelector('#mvChosenList [data-mv-remove="${channel2.channelId}"]').click(); 1`);
    await reload();
    assert.deepEqual(await chosen(), [channel.channelId]);
    check(true, "고치던 내용이 새로고침 뒤에도 남는다");
    await open();
    check((await chosen()).length === 0, "구성 없이 열면 그 구성의 채널이 섞이지 않는다");

    console.log("맨 위로");
    await click('[data-mv-source="all"]');
    const listTop = () => ev(`!document.getElementById('mvListTop').hidden`);
    check(await listTop() === false, "맨 위에서는 보이지 않는다");
    await ev(`document.getElementById('mvChannelList').scrollTop = 399; 1`);
    await sleep(60);
    check(await listTop() === false, "조금 내려서는 보이지 않는다");
    await ev(`document.getElementById('mvChannelList').scrollTop = 500; 1`);
    await sleep(60);
    check(await listTop() === true, "한참 내리면 보인다");
    check(await ev(`(() => { const t = document.getElementById('mvListTop').getBoundingClientRect(), b = document.getElementById('mvChannelList').getBoundingClientRect(); return t.right <= b.right && t.bottom <= b.bottom && t.left >= b.left; })()`), "목록 안 오른쪽 아래에 있다");
    await ev(`document.getElementById('mvListTop').click(); 1`);
    await sleep(900);
    check(await ev(`document.getElementById('mvChannelList').scrollTop`) === 0 && await listTop() === false, "누르면 맨 위로 가고 버튼이 사라진다");
    await ev(`document.getElementById('mvChannelList').scrollTop = 500; 1`);
    await sleep(60);
    await click('[data-mv-source="following"]');
    await sleep(60);
    check(await listTop() === false, "다른 탭으로 바꾸면 사라진다");

    console.log("호버 미리보기");
    await click('[data-mv-source="following"]');
    const hoverCard = async (index) => {
      const at = await ev(`(() => {
        const r = document.querySelectorAll('#mvChannelList .mv-card')[${index}].querySelector('.mv-card-thumb').getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      })()`);
      await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: at.x, y: at.y }, sessionId);
    };
    const leave = async () => {
      await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 }, sessionId);
      await sleep(40);
    };
    const preview = () => ev(`(() => {
      const videos = [...document.querySelectorAll('.mv-card-preview')];
      const live = window.__hlsList.filter((h) => !h.destroyed);
      const v = videos[0];
      return { videos: videos.length, live: live.length, total: window.__hlsList.length, details: window.__detailCalls.length,
        muted: v?.muted ?? null, inThumb: v ? v.parentElement.matches('.mv-card-thumb') : null, opacity: v ? getComputedStyle(v).opacity : null,
        url: live[0]?.url ?? null, level: live[0]?.currentLevel ?? null, worker: live[0]?.config.enableWorker ?? null,
        badgeOnTop: v ? document.elementsFromPoint(v.getBoundingClientRect().left + 20, v.getBoundingClientRect().top + 20)[0] !== v : null };
    })()`);
    // 카드 순서는 시청자 많은 순이다: 0=채널3(19세), 1=채널2, 2=채널1.
    const adultIndex = await ev(`[...document.querySelectorAll('#mvChannelList .mv-card')].findIndex((c) => c.querySelector('.is-adult'))`);
    const normal = await ev(`[...document.querySelectorAll('#mvChannelList .mv-card')].map((c, i) => c.querySelector('.is-adult') ? -1 : i).filter((i) => i >= 0)`);
    assert.ok(adultIndex >= 0 && normal.length >= 2, "19세 카드와 일반 카드가 있어야 한다");

    await hoverCard(normal[0]);
    await sleep(120);
    await leave();
    await sleep(400);
    check((await preview()).details === 0, "잠깐 스쳐 지나가면 요청하지 않는다");

    await ev(`window.__detailAdult = { adult: true, userAdultStatus: 'NOT_LOGIN_USER' }; 1`);
    await hoverCard(adultIndex);
    await sleep(500);
    let seen = await preview();
    check(seen.videos === 0, "19세 방송: 치지직이 볼 수 없다고 답한 계정이면 열지 않는다");
    await leave();
    await reload();
    await ev(`window.__detailAdult = { adult: true, userAdultStatus: 'ADULT' }; 1`);
    await hoverCard(adultIndex);
    await sleep(500);
    seen = await preview();
    check(seen.videos === 1, "19세 방송: 성인 인증된 계정이면 연다");
    const overlay = () => ev(`getComputedStyle(document.querySelector('.mv-card-preview').parentElement, '::before').display`);
    check(await overlay() !== "none", "19세 방송: 재생 전에는 연령 제한 덮개를 그대로 둔다");
    await ev(`document.querySelector('.mv-card-preview').dispatchEvent(new Event('playing')); 1`);
    check(await overlay() === "none", "19세 방송: 재생이 시작되면 덮개를 걷는다");
    await leave();
    check(await ev(`getComputedStyle(document.querySelectorAll('#mvChannelList .mv-card')[${adultIndex}].querySelector('.mv-card-thumb'), '::before').display`) !== "none", "19세 방송: 닫으면 덮개가 돌아온다");
    await ev(`window.__detailAdult = null; window.__detailCalls = []; 1`);
    await reload();

    await hoverCard(normal[0]);
    await sleep(500);
    seen = await preview();
    check(seen.videos === 1 && seen.inThumb && seen.muted === true, `머무르면 썸네일 자리에서 음소거로 연다 ${JSON.stringify(seen)}`);
    check(seen.url === "/stream/master.m3u8" && seen.worker === false, "live-detail 의 HLS 주소를 쓰고 워커를 쓰지 않는다");
    check(seen.level === 1, `칸을 채우는 가장 낮은 화질을 고른다 (${seen.level})`);
    check(Number(seen.opacity) === 0, "재생 전에는 썸네일을 그대로 보여 준다");
    check(seen.badgeOnTop, "표시 조각이 영상 위에 있다");
    const badges = () => ev(`(() => { const t = document.querySelector('.mv-card-preview').parentElement; return [t.querySelector('.mv-card-live'), t.querySelector('.mv-card-viewers')].map((el) => getComputedStyle(el).display !== 'none'); })()`);
    check(same(await badges(), [true, true]), "재생 전에는 LIVE·시청자 수 표시를 그대로 둔다");
    await ev(`document.querySelector('.mv-card-preview').dispatchEvent(new Event('playing')); 1`);
    await sleep(250);
    check(Number((await preview()).opacity) === 1, "재생이 시작되면 영상을 보여 준다");
    check(same(await badges(), [false, false]), "재생이 시작되면 LIVE·시청자 수 표시를 치운다");
    check(await ev(`document.elementFromPoint(...(() => { const r = document.querySelector('.mv-card-preview').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()).closest('.mv-card') !== null`), "영상 위를 눌러도 카드가 눌린다");

    await hoverCard(normal[1]);
    await sleep(40);
    seen = await preview();
    check(seen.videos === 0 && seen.live === 0, "다른 카드로 옮기면 바로 닫는다");
    await sleep(500);
    seen = await preview();
    check(seen.videos === 1 && seen.live === 1, "옮긴 카드에서 하나만 연다");
    await leave();
    seen = await preview();
    check(seen.videos === 0 && seen.live === 0, "카드를 벗어나면 닫고 재생기를 정리한다");

    const callsBefore = (await preview()).details;
    await hoverCard(normal[1]);
    await sleep(500);
    check((await preview()).details === callsBefore, "30초 안에 다시 올리면 상세 정보를 다시 받지 않는다");
    await ev(`window.__hlsList.at(-1).handlers.error('error', { fatal: true, details: 'x' }); 1`);
    await sleep(30);
    await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: (await ev(`document.querySelectorAll('#mvChannelList .mv-card')[${normal[1]}].querySelector('.mv-card-thumb').getBoundingClientRect().left`)) + 5, y: (await ev(`document.querySelectorAll('#mvChannelList .mv-card')[${normal[1]}].querySelector('.mv-card-thumb').getBoundingClientRect().top`)) + 5 }, sessionId);
    await sleep(500);
    check((await preview()).videos === 0, "재생에 실패하면 카드를 벗어나기 전까지 다시 열지 않는다");
    await leave();

    await ev(`(() => {
      const original = window.setTimeout;
      window.setTimeout = (fn, ms, ...rest) => {
        if (ms === 30000) { window.__life = fn; return 0; }
        return original(fn, ms, ...rest);
      };
      return 1;
    })()`);
    await setStored("cheeseFollowPreviewMaxLifeSec", 30);
    await hoverCard(normal[0]);
    await sleep(500);
    check((await preview()).videos === 1 && await ev(`typeof window.__life === 'function'`), "최대 재생 시간은 사이드바 미리보기 설정을 따른다");
    await ev(`window.__life(); 1`);
    await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: (await ev(`document.querySelectorAll('#mvChannelList .mv-card')[${normal[0]}].querySelector('.mv-card-thumb').getBoundingClientRect().left`)) + 6, y: (await ev(`document.querySelectorAll('#mvChannelList .mv-card')[${normal[0]}].querySelector('.mv-card-thumb').getBoundingClientRect().top`)) + 6 }, sessionId);
    await sleep(500);
    check((await preview()).videos === 0, "시간이 다 되면 닫고, 머물러 있어도 다시 열지 않는다");
    await leave();

    await hoverCard(normal[0]);
    await sleep(500);
    check((await preview()).videos === 1, "벗어났다가 다시 올리면 연다");
    await setStored("cheeseMultiviewSetupPreview", false);
    await sleep(30);
    check((await preview()).videos === 0, "옵션을 끄면 재생 중인 미리보기를 닫는다");
    await leave();
    await hoverCard(normal[0]);
    await sleep(500);
    check((await preview()).videos === 0, "옵션이 꺼져 있으면 열지 않는다");
    await leave();
    await setStored("cheeseMultiviewSetupPreview", true);

    await hoverCard(normal[0]);
    await sleep(500);
    await click('[data-mv-source="custom"]');
    check((await preview()).videos === 0, "목록을 다시 그리면 닫는다");
    await click('[data-mv-source="following"]');
    await leave();

    await reload();
    console.log("미리보기 소리");
    const sound = () => ev(`(() => {
      const v = document.querySelector('.mv-card-preview');
      const c = document.querySelector('.mv-card-preview-volume');
      return { muted: v?.muted ?? null, volume: v ? Math.round(v.volume * 100) : null, control: Boolean(c),
        icon: c?.querySelector('button').dataset.muted ?? null, slider: c ? Number(c.querySelector('input').value) : null };
    })()`);
    const thumbCenter = (index) => ev(`(() => { const r = document.querySelectorAll('#mvChannelList .mv-card')[${index}].querySelector('.mv-card-thumb').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    const rightClick = async (index) => {
      const at = await thumbCenter(index);
      await call("Input.dispatchMouseEvent", { type: "mousePressed", x: at.x, y: at.y, button: "right", buttons: 2, clickCount: 1 }, sessionId);
      await call("Input.dispatchMouseEvent", { type: "mouseReleased", x: at.x, y: at.y, button: "right", clickCount: 1 }, sessionId);
      await sleep(40);
    };
    const wheelOn = async (index, deltaY) => {
      const at = await thumbCenter(index);
      await call("Input.dispatchMouseEvent", { type: "mouseWheel", x: at.x, y: at.y, deltaX: 0, deltaY }, sessionId);
      await sleep(40);
    };
    await setStored("cheeseCardPreviewWheelDelaySec", 0);
    await setStored("cheeseCardPreviewDefaultVolume", 0.4);
    await sleep(40);
    await hoverCard(normal[0]);
    await sleep(500);
    let audio = await sound();
    check(audio.muted === true && audio.control && audio.icon === "true" && audio.slider === 0, `음소거로 시작하고 음량 컨트롤을 보여 준다 ${JSON.stringify(audio)}`);
    check(await ev(`!document.querySelector('.mv-card-preview-hint')`), "조작 안내 문구를 띄우지 않는다");
    check(await ev(`(() => { const c = document.querySelector('.mv-card-preview-volume').getBoundingClientRect(), t = document.querySelector('.mv-card-preview').parentElement.getBoundingClientRect(); return c.right <= t.right && c.top >= t.top && c.top - t.top < 20; })()`), "컨트롤이 썸네일 오른쪽 위에 있다");
    await rightClick(normal[0]);
    audio = await sound();
    check(audio.muted === false && audio.volume === 40 && audio.slider === 40, `우클릭하면 설정한 시작 음량으로 소리를 켠다 ${JSON.stringify(audio)}`);
    await wheelOn(normal[0], -100);
    audio = await sound();
    check(audio.volume === 45 && audio.muted === false, `휠을 올리면 음량이 5% 오른다 (${audio.volume})`);
    await wheelOn(normal[0], 100);
    check((await sound()).volume === 40, "휠을 내리면 음량이 5% 내린다");
    check(await ev(`(() => { const e = new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true }); document.querySelector('.mv-card-preview').parentElement.dispatchEvent(e); return e.defaultPrevented; })()`), "음량을 조절하는 휠은 목록을 스크롤하지 않는다");
    await wheelOn(normal[0], -100);
    await rightClick(normal[0]);
    check((await sound()).muted === true, "다시 우클릭하면 음소거한다");
    await ev(`document.querySelector('.mv-card-preview-volume button').click(); 1`);
    check((await sound()).muted === false, "버튼으로 소리를 켠다");
    await ev(`(() => { const s = document.querySelector('.mv-card-preview-volume input'); s.value = '70'; s.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
    check((await sound()).volume === 70, "슬라이더로 음량을 바꾼다");
    await ev(`(() => { const s = document.querySelector('.mv-card-preview-volume input'); s.value = '0'; s.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
    check((await sound()).muted === true, "슬라이더를 0으로 내리면 음소거다");
    const sliderOpen = () => ev(`document.querySelector('.mv-card-preview-volume input').getBoundingClientRect().height`);
    const box = await ev(`(() => { const r = document.querySelector('.mv-card-preview-volume').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + 10 }; })()`);
    await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x, y: box.y }, sessionId);
    await sleep(250);
    check(await sliderOpen() > 80, "컨트롤에 올리면 슬라이더가 펼쳐진다");
    await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x, y: box.y + 60 }, sessionId);
    await sleep(50);
    await call("Input.dispatchMouseEvent", { type: "mousePressed", x: box.x, y: box.y + 60, button: "left", buttons: 1, clickCount: 1 }, sessionId);
    await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x - 60, y: box.y + 70, button: "left", buttons: 1 }, sessionId);
    await sleep(40);
    check((await preview()).videos === 1, "슬라이더를 끌다가 밖으로 나가도 닫히지 않는다");
    await call("Input.dispatchMouseEvent", { type: "mouseReleased", x: box.x - 60, y: box.y + 70, button: "left", clickCount: 1 }, sessionId);
    await sleep(250);
    check((await preview()).videos === 1 && await sliderOpen() < 5, "밖에서 놓으면 슬라이더가 접힌다(미리보기는 카드 위라 유지)");
    const buttonOpacity = () => ev(`getComputedStyle(document.querySelector('.mv-card-preview-volume button')).opacity`);
    check(await buttonOpacity() === "1", "슬라이더에서 손을 떼도 바로 사라지지 않는다");
    await sleep(900);
    check(await buttonOpacity() === "0", "잠시 뒤 음량 버튼이 사라진다");
    await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x, y: box.y }, sessionId);
    await sleep(60);
    check(await buttonOpacity() === "1", "그 자리에 다시 올리면 나타난다");

    // 볼륨 아이콘 클릭: 초점이 남아 슬라이더가 펼쳐진 채 있으면 안 된다.
    const clickIcon = async () => {
      await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x, y: box.y }, sessionId);
      await call("Input.dispatchMouseEvent", { type: "mousePressed", x: box.x, y: box.y, button: "left", buttons: 1, clickCount: 1 }, sessionId);
      await call("Input.dispatchMouseEvent", { type: "mouseReleased", x: box.x, y: box.y, button: "left", clickCount: 1 }, sessionId);
      await sleep(60);
    };
    await sleep(250);
    const mutedBefore = (await sound()).muted;
    await clickIcon();
    check((await sound()).muted !== mutedBefore, "아이콘을 누르면 음소거가 바뀐다");
    check(await ev(`!document.querySelector('.mv-card-preview-volume').contains(document.activeElement)`), "아이콘을 눌러도 초점이 남지 않는다");
    check(await sliderOpen() > 80, "누른 직후에는 슬라이더가 그대로다");
    await sleep(1150);
    check(await sliderOpen() < 5 && await buttonOpacity() === "0", "마우스가 그 자리에 있어도 잠시 뒤 사라진다");
    await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x + 2, y: box.y + 1 }, sessionId);
    await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x + 4, y: box.y + 2 }, sessionId);
    await sleep(60);
    check(await buttonOpacity() === "0", "손떨림 정도로는 다시 나타나지 않는다");
    await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x - 8, y: box.y + 12 }, sessionId);
    await sleep(60);
    check(await buttonOpacity() === "1", "더 움직이면 다시 나타난다");
    await sleep(250);
    await clickIcon();
    await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x - 60, y: box.y + 70 }, sessionId);
    await sleep(250);
    check(await sliderOpen() < 5, "누른 뒤 컨트롤을 벗어나면 슬라이더가 접힌다");
    await sleep(1100);
    await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x, y: box.y }, sessionId);
    await sleep(100);
    const tip = await ev(`(() => { const t = document.getElementById('mvTooltip'); if (!t || t.hidden) return null; const a = t.getBoundingClientRect(), b = document.querySelector('.mv-card-preview-volume button').getBoundingClientRect(); return { text: t.textContent, left: a.right <= b.left, middle: Math.abs((a.top + a.height / 2) - (b.top + b.height / 2)) < 2 }; })()`);
    check(tip?.left === true && tip?.middle === true && tip.text.includes("음소거"), `음량 버튼 툴팁은 버튼 왼쪽에 있다 ${JSON.stringify(tip)}`);
    const controlBox = await ev(`(() => { const r = document.querySelector('.mv-card-preview-volume').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + 10 }; })()`);
    await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: controlBox.x, y: controlBox.y }, sessionId);
    await sleep(60);
    check((await preview()).videos === 1, "컨트롤 위로 옮겨도 닫히지 않는다");
    await leave();
    check((await sound()).control === false && (await preview()).videos === 0, "카드를 벗어나면 컨트롤도 닫는다");
    await hoverCard(normal[0]);
    await sleep(500);
    check((await sound()).muted === true, "다시 올려도 음소거로 시작한다");
    await ev(`window.__playFails = true; 1`);
    await rightClick(normal[0]);
    await sleep(30);
    check((await sound()).muted === true && (await preview()).videos === 1, "브라우저가 소리 재생을 막으면 음소거로 되돌려 영상을 잇는다");
    await ev(`window.__playFails = false; 1`);
    await leave();
    await setStored("cheeseCardPreviewWheelMode", "off");
    await sleep(40);
    await hoverCard(normal[0]);
    await sleep(500);
    await rightClick(normal[0]);
    const offVolume = (await sound()).volume;
    await wheelOn(normal[0], -100);
    check((await sound()).volume === offVolume, "휠 조절을 끄면 휠로 음량이 바뀌지 않는다");
    await leave();
    await setStored("cheeseCardPreviewWheelMode", "wheel");
    await setStored("cheeseCardPreviewWheelDelaySec", 30);
    await sleep(40);
    await hoverCard(normal[0]);
    await sleep(500);
    const delayVolume = (await sound()).volume;
    await wheelOn(normal[0], -100);
    check((await sound()).muted === true && (await sound()).volume === delayVolume, "머문 시간이 설정보다 짧으면 휠은 음량을 바꾸지 않는다");
    await leave();
    await setStored("cheeseCardPreviewWheelDelaySec", 0);
    await setStored("cheeseCardPreviewAudio", false);
    await sleep(40);
    await hoverCard(normal[0]);
    await sleep(500);
    audio = await sound();
    check(audio.control === false && audio.muted === true, "카드 미리보기 음량 조작을 끄면 컨트롤이 없다");
    await rightClick(normal[0]);
    check((await sound()).muted === true, "그때는 우클릭해도 소리가 나지 않는다");
    await leave();
    await setStored("cheeseCardPreviewAudio", true);

    console.log("방송 종료");
    await reload();
    await ev(`window.__detailStatus = 'CLOSE'; 1`);
    await hoverCard(normal[0]);
    await sleep(500);
    check((await preview()).videos === 0, "방송이 끝난 채널은 열지 않는다");
    const ended = () => ev(`(() => {
      const card = document.querySelectorAll('#mvChannelList .mv-card')[${normal[0]}];
      const m = card.querySelector('.mv-card-ended');
      const thumb = card.querySelector('.mv-card-thumb').getBoundingClientRect();
      const live = card.querySelector('.mv-card-live').getBoundingClientRect();
      const hidden = (el) => !el || getComputedStyle(el).display === 'none';
      return { badges: hidden(card.querySelector('.mv-card-live')) && hidden(card.querySelector('.mv-card-viewers')), thumb: hidden(card.querySelector('.mv-card-thumb > img:not(.mv-card-ended-avatar)')),
        on: card.classList.contains('is-ended'), text: m?.textContent ?? null, avatar: Boolean(m?.querySelector('img.mv-card-ended-avatar')), hover: card.classList.contains('is-on'),
        avatarCentered: m ? Math.abs((m.querySelector('img').getBoundingClientRect().left + m.querySelector('img').getBoundingClientRect().width / 2) - (thumb.left + thumb.width / 2)) < 2 : null };
    })()`);
    let endState = await ended();
    check(endState.on && endState.text === "다음 라이브를 기대해주세요!" && endState.avatar, `썸네일에 프로필과 안내를 띄운다 ${JSON.stringify(endState)}`);
    check(endState.avatarCentered, "프로필이 가운데에 있다");
    check(endState.badges, "LIVE·시청자 수 표시를 없앤다");
    check(endState.thumb, "기존 썸네일을 없앤다");
    await ev(`document.querySelectorAll('#mvChannelList .mv-card')[${normal[0]}].click(); 1`);
    check((await chosen()).length === 0, "방송이 끝난 채널은 새로 고를 수 없다");
    await ev(`document.querySelectorAll('#mvChannelList .mv-card')[${normal[1]}].click(); 1`);
    check((await chosen()).length === 1, "다른 채널은 고를 수 있다");
    await leave();
    await hoverCard(normal[1]);
    await sleep(500);
    check(await ev(`document.querySelectorAll('#mvChannelList .mv-card')[${normal[1]}].classList.contains('is-ended')`), "이미 고른 채널도 끝나면 표시한다");
    await ev(`document.querySelectorAll('#mvChannelList .mv-card')[${normal[1]}].click(); 1`);
    check((await chosen()).length === 0, "이미 고른 채널은 끝나도 뺄 수 있다");
    await leave();
    await ev(`window.__detailStatus = 'OPEN'; 1`);
    await ev(`window.__netFail = true; 1`);
    await reload();
    await ev(`window.__netFail = true; 1`);
    await hoverCard(normal[0]);
    await sleep(500);
    check(await ev(`!document.querySelector('.mv-card-ended')`), "네트워크 오류는 방송 종료로 표시하지 않는다");
    await leave();
    await ev(`window.__netFail = false; 1`);

    // 실제 hls.js: 처음 호버할 때만 불러오고, 없는 주소면 오류 없이 닫힌다.
    await reload();
    check(await ev(`!document.querySelector('script[src*="hls.min"]')`), "호버 전에는 hls.js 를 불러오지 않는다");
    await ev(`delete window.Hls; window.__hlsPath = '/stream/없는주소.m3u8'; 1`);
    await hoverCard(normal[0]);
    await sleep(1500);
    check(await ev(`!!document.querySelector('script[src*="hls.min"]') && typeof Hls === 'function' && Hls.isSupported()`), "처음 호버할 때 실제 hls.js 를 불러온다");
    await sleep(2500);
    check(await ev(`!document.querySelector('.mv-card-preview')`), "재생할 수 없는 주소면 닫는다");
    await leave();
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

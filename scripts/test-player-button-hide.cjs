// 플레이어 버튼 우클릭 '이 버튼 숨기기'(src/playerButtonMenu.js + audioMixer·videoFilter·content).
// 앞부분은 함수 단위, 뒷부분은 실제 확장을 헤드리스 Chrome 에 싣고 가짜 치지직 페이지에서 신뢰된 입력으로 본다.
"use strict";
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
const CHROME = process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const CHANNEL = "0123456789abcdef0123456789abcdef"; // 지어낸 채널 ID
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (ok, label) => {
  console.log(`  ${ok ? "PASS" : "FAIL"} ${label}`);
  if (!ok) failed += 1;
};
const EIGHT = ["qualityButton", "screenshotButton", "streamStats", "tabMute", "commentTimestamp", "liveSync", "audioMixer", "videoFilter"];

// ── 공용 모듈 ──────────────────────────────────────────────────────────────
function loadModule({ top = true, pathname = `/live/${CHANNEL}` } = {}) {
  const window = { location: { pathname } };
  window.top = top ? window : {};
  const ctx = vm.createContext({ window, location: window.location });
  vm.runInContext(read("src/playerButtonMenu.js"), ctx);
  return { api: ctx.CheesePlayerButtonMenu, location: window.location };
}
const { api } = loadModule();
check([...api.KEYS].sort().join() === [...EIGHT].sort().join(), "숨길 수 있는 버튼은 처음부터 보이는 8개뿐이다");
check(["speedButton", "abLoopButton", "liveRewind", "chatRecap", "toString", "__proto__", "", null].every((k) => !api.isKey(k)),
  "직접 켜는 버튼과 엉뚱한 키는 받지 않는다");
check(api.allowed() && loadModule({ pathname: "/video/123" }).api.allowed(), "일반 라이브·다시보기에서 쓴다");
check(!loadModule({ top: false }).api.allowed() && !loadModule({ pathname: "/lives" }).api.allowed(), "프레임(멀티뷰·팝업)과 다른 화면에서는 쓰지 않는다");
check(api.tip("스크린샷 (Shift+S)") === "스크린샷 (Shift+S)\n우클릭 메뉴" && loadModule({ top: false }).api.tip("스크린샷") === "스크린샷",
  "말풍선 안내는 둘째 줄에, 최상위 플레이어에만 붙인다");
{
  // 문구의 설정 탭 이름이 실제 '표시' 스위치가 있는 탭과 같은지 설정 화면에서 읽어 맞춰 본다.
  const html = read("settings.html");
  for (const key of EIGHT) {
    const at = html.indexOf(`data-feature="${key}"`);
    const panel = html.slice(0, at).match(/data-panel="([^"]+)"/g).pop().slice(12, -1);
    const label = html.match(new RegExp(`data-tab="${panel}"[^>]*>\\s*([^<]+?)\\s*<`))[1];
    const info = api.BUTTONS[key];
    check(info.tab === panel && info.tabName === label, `${info.name}: 안내하는 설정 탭이 실제 위치(${label})와 같다`);
  }
}
const text = (key, active, disableHidden) => api.noticeText(key, { active, disableHidden });
check(text("screenshotButton", false, true).detail === "단축키(Shift+S)도 함께 꺼집니다." && text("screenshotButton", false, false).detail === "",
  "단축키가 있는 버튼은 '단축키도 끄기'가 켜졌을 때만 단축키를 알린다");
check(text("qualityButton", false, true).detail === "", "단축키가 없는 화질 버튼은 단축키를 말하지 않는다");
check(/Shift\+A.*소리 효과도 함께 꺼/.test(text("audioMixer", true, true).detail) && /Shift\+A.*소리 효과는 그대로/.test(text("audioMixer", true, false).detail),
  "믹서: 기능까지 끄면 효과도 꺼지고, 버튼만 숨기면 효과가 남는다고 알린다");
check(/Shift\+V.*화면 필터도 함께 꺼/.test(text("videoFilter", true, true).detail) && !/화면 필터/.test(text("videoFilter", false, true).detail),
  "필터: 적용 중일 때만 효과를 말한다");

// ── 저장(content.js) ───────────────────────────────────────────────────────
const CONTENT = read("src/content.js");
const fn = (name) => {
  const m = CONTENT.match(new RegExp(`\\n  (?:async )?function ${name}\\([\\s\\S]*?\\n  \\}\\n`));
  if (!m) throw new Error(`${name} 없음`);
  return m[0];
};
function storageCtx(initial) {
  const data = structuredClone(initial);
  const notices = [];
  const ctx = vm.createContext({
    FEATURE_HIDDEN_KEY: "cheeseFeatureHidden", PlayerButtonMenu: api, playerDisableHidden: true,
    showButtonHiddenNotice: (t, o) => notices.push({ t, o }),
    chrome: { storage: { local: {
      get: async (keys) => { await wait(1); return structuredClone(Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, data[k]]))); },
      set: async (obj) => { await wait(1); if (ctx.fail) throw new Error("x"); Object.assign(data, structuredClone(obj)); },
    } } },
  });
  vm.runInContext(`let featureFlagWriteQueue = Promise.resolve();${fn("updateStoredFeatureFlags")}${fn("hidePlayerButton")}${fn("undoHidePlayerButton")}
    this.hide = hidePlayerButton; this.update = updateStoredFeatureFlags;`, ctx);
  return { ctx, data, notices };
}
async function unitStorage() {
  const base = { cheeseFeatureHidden: { sidebar: true, tabMute: false }, cheeseFeatureUserSet: { tabMute: true } };
  for (const key of EIGHT) {
    const { ctx, data, notices } = storageCtx(base);
    await ctx.hide(key);
    const hidden = data.cheeseFeatureHidden[key] === true && data.cheeseFeatureUserSet[key] === true && data.cheeseFeatureHidden.sidebar === true;
    // 안내가 떠 있는 동안 다른 설정이 바뀐다
    data.cheeseFeatureHidden.searchClips = true;
    data.cheeseFeatureHidden.sidebar = false;
    data.cheeseFeatureUserSet.sidebar = true;
    await notices[0].o.undo();
    const want = { cheeseFeatureHidden: { sidebar: false, tabMute: false, searchClips: true }, cheeseFeatureUserSet: { tabMute: true, sidebar: true } };
    const same = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());
    check(hidden && same(data.cheeseFeatureHidden, want.cheeseFeatureHidden) && same(data.cheeseFeatureUserSet, want.cheeseFeatureUserSet),
      `${key}: 숨기고 되돌리면 그 키만 원래대로, 그 사이 바뀐 다른 설정은 그대로다`);
  }
  {
    const { ctx, data } = storageCtx({});
    await Promise.all([...EIGHT.map((k) => ctx.hide(k)), ctx.update((h) => { h.other = true; })]);
    check(EIGHT.every((k) => data.cheeseFeatureHidden[k]) && data.cheeseFeatureHidden.other, "겹친 저장도 서로 덮어쓰지 않는다");
  }
  {
    const { ctx, data, notices } = storageCtx({});
    await ctx.hide("tabMute");
    data.cheeseFeatureHidden.tabMute = false; // 설정에서 먼저 다시 켬
    await notices[0].o.undo();
    check(data.cheeseFeatureHidden.tabMute === false && data.cheeseFeatureUserSet.tabMute === true, "설정에서 이미 다시 켠 뒤 되돌리기를 누르면 건드리지 않는다");
  }
  {
    const { ctx, notices } = storageCtx({});
    ctx.fail = true;
    await ctx.hide("tabMute");
    check(notices.length === 1 && /못했/.test(notices[0].t.title) && !notices[0].o?.undo, "저장하지 못하면 숨겼다고 하지 않는다");
  }
}

// ── 매니페스트 ─────────────────────────────────────────────────────────────
{
  const entries = JSON.parse(read("manifest.json")).content_scripts.filter((c) => c.js.includes("src/playerButtonMenu.js"));
  const main = entries.find((c) => c.world === "MAIN");
  const isolated = entries.find((c) => c.world !== "MAIN");
  check(entries.length === 2 && main.run_at === "document_start" && isolated.run_at === "document_idle",
    "두 월드의 실행 시점을 다르게 둔다(같으면 Chrome 이 한쪽에만 넣는다)");
  check(isolated.js.indexOf("src/playerButtonMenu.js") < isolated.js.indexOf("src/content.js"), "content.js 보다 먼저 싣는다");
}

// ── 실제 확장 ──────────────────────────────────────────────────────────────
const FAKE_PLAYER = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>fake</title><style>
.pzp-pc{position:relative;width:100%;height:100%;background:#345}.bar{position:absolute;left:0;right:0;bottom:0;height:44px;display:flex;justify-content:space-between}
.bar>div{display:flex;align-items:center;gap:4px}.bar button{width:34px;height:34px;position:relative;padding:0}.pzp-pc:not(.pzp-pc--controls) .bar{opacity:0}
/* 치지직 실측: 버튼 가운데 위에 한 줄로 뜬다 */
.pzp-button__tooltip{display:none;position:absolute;top:-52px;left:50%;transform:translateX(-50%);padding:6px 12px;font-size:14px;white-space:nowrap;background:#000;color:#fff}button:hover>.pzp-button__tooltip{display:block}</style></head>
<body style="margin:0"><header id="header"></header><div id="layout-body"><section><div id="live_player_layout" style="width:900px;height:506px"><div class="pzp-pc pzp-pc--controls">
<video class="webplayer-internal-video" muted playsinline style="width:100%;height:100%"></video>
<div class="bar pzp-pc__bottom-buttons"><div class="pzp-pc__bottom-buttons-left"><button class="pzp-playback-switch">p</button><div class="pzp-pc__volume-control"><button>v</button></div></div>
<div class="pzp-pc__bottom-buttons-right"><button class="custom__clip-button">c</button><button class="pzp-setting-button">s</button><button class="pzp-fullscreen-button">f</button></div></div></div></div></section></div>
<script>window.__leaks=[];const pc=document.querySelector('.pzp-pc');
/* 프레임에서는 치지직처럼 영상을 늦게 붙인다(content.js 의 멀티뷰 준비가 영상이 이미 있으면 다른 예외로 멈춘다) */
if(top!==self){const v=document.querySelector('video');v.remove();setTimeout(()=>pc.prepend(v),1500)}
for(const t of ['pointerdown','mousedown','click','dblclick','contextmenu'])pc.addEventListener(t,e=>{if(!e.target.closest('.bar'))window.__leaks.push(t)});
pc.addEventListener('keydown',e=>window.__leaks.push('key:'+e.key));</script></body></html>`;
const popupSrc = `/live/${CHANNEL}?cheesePopup=1`;
const multiName = `cheese-multiview:${JSON.stringify({ cheeseMulti: "1", cheeseMultiChannelId: CHANNEL })}`;
const FAKE_HOST = `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0">
<iframe id="popup" src="${popupSrc}" style="width:900px;height:506px"></iframe>
<iframe id="multi" name='${multiName}' src="/live/${CHANNEL}" style="width:900px;height:506px"></iframe></body></html>`;

async function browserTests() {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), "cheese-btnhide-"));
  const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-pipe", "--enable-unsafe-extension-debugging", `--user-data-dir=${prof}`, "--no-first-run"],
    { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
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
  const errors = [];
  handlers.push((m) => {
    const d = m.method === "Runtime.exceptionThrown" ? m.params.exceptionDetails : null;
    if (d && /chrome-extension/.test(d.url || "")) errors.push(`${d.url.split("/").pop()}:${d.lineNumber} ${d.exception?.description?.slice(0, 160)}`);
  });
  const SHOT = process.env.CHEESE_SHOT_DIR || "";
  async function open(url) {
    const { targetId } = await call("Target.createTarget", { url: "about:blank", newWindow: true });
    const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
    const s = (method, params) => call(method, params, sessionId);
    await s("Emulation.setDeviceMetricsOverride", { width: 1200, height: 800, deviceScaleFactor: 1, mobile: false });
    await s("Emulation.setFocusEmulationEnabled", { enabled: true });
    await s("Runtime.enable");
    if (!url.startsWith("chrome-extension")) {
      await s("Fetch.enable", { patterns: [{ urlPattern: "http*" }] });
      handlers.push((m) => {
        if (m.method !== "Fetch.requestPaused" || m.sessionId !== sessionId) return;
        const { request, requestId, resourceType } = m.params;
        const u = new URL(request.url);
        const doc = resourceType === "Document" && u.hostname === "chzzk.naver.com";
        const body = doc ? (u.pathname === "/lives" ? FAKE_HOST : FAKE_PLAYER) : "{}";
        void s("Fetch.fulfillRequest", {
          requestId, responseCode: 200, body: Buffer.from(body).toString("base64"),
          responseHeaders: [{ name: "Content-Type", value: doc ? "text/html; charset=utf-8" : "application/json" },
            { name: "Access-Control-Allow-Origin", value: "https://chzzk.naver.com" }, { name: "Access-Control-Allow-Credentials", value: "true" }],
        }).catch(() => {});
      });
    }
    await s("Page.navigate", { url });
    const ev = async (expression) => {
      const r = await s("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400));
      return r.result.value;
    };
    const until = async (expression, ms = 9000) => {
      for (const t = Date.now(); Date.now() - t < ms; await wait(60)) if (await ev(expression).catch(() => false)) return true;
      return false;
    };
    const at = (sel) => ev(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    const move = (x, y) => s("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    const click = async (sel, button = "left", clickCount = 1) => {
      const p = typeof sel === "string" ? await at(sel) : sel;
      await move(p.x, p.y);
      for (const type of ["mousePressed", "mouseReleased"]) await s("Input.dispatchMouseEvent", { type, ...p, button, clickCount });
    };
    const key = async (k, code = k, modifiers = 0) => {
      for (const type of ["rawKeyDown", "keyUp"]) await s("Input.dispatchKeyEvent", { type, key: k, code, modifiers, windowsVirtualKeyCode: { Escape: 27, Enter: 13, F10: 121, ArrowDown: 40 }[k] || 0 });
    };
    const shot = async (name) => {
      if (SHOT) fs.writeFileSync(path.join(SHOT, `${name}.png`), Buffer.from((await s("Page.captureScreenshot", { clip: { x: 0, y: 0, width: 900, height: 506, scale: 1.5 } })).data, "base64"));
    };
    return { ev, until, at, move, click, key, shot, s };
  }
  try {
    const { id: ext } = await call("Extensions.loadUnpacked", { path: ROOT });
    const settings = await open(`chrome-extension://${ext}/settings.html?view=tab&tab=player`);
    const [live, vod, host] = await Promise.all([open(`https://chzzk.naver.com/live/${CHANNEL}`), open("https://chzzk.naver.com/video/123456"), open("https://chzzk.naver.com/lives")]);
    const store = () => settings.ev(`chrome.storage.local.get(["cheeseFeatureHidden","cheeseFeatureUserSet"]).then(d=>({h:d.cheeseFeatureHidden||{},u:d.cheeseFeatureUserSet||{}}))`);
    const MENU = "#cheese-player-button-menu";
    const NOTICE = "#cheese-button-hidden-notice";
    const has = (sel) => `!!document.querySelector(${JSON.stringify(sel)})`;
    const SELF = [["qualityButton", ".cheese-quality-button"], ["screenshotButton", ".cheese-screenshot-button"], ["streamStats", ".cheese-stream-stats-button"], ["tabMute", ".cheese-tab-mute-button"]];
    const ready = await live.until(`${JSON.stringify([...SELF.map((x) => x[1]), ".cheese-live-sync-button", ".cheese-audio-mixer-button", ".cheese-video-filter-button"])}.every(s=>document.querySelector(s))`, 15000);
    check(ready, "가짜 라이브에 버튼 7개가 붙는다");

    // 숨기기·되돌리기(라이브 7개 + 다시보기 1개)
    async function hideAndUndo(page, key, btn, menu) {
      await page.move(450, 200);
      await page.click(btn, "right");
      const opened = await page.until(has(`${menu} [data-cheese-button-hide]`), 3000);
      await wait(120);
      await page.shot(`menu-${key}`);
      const leaks = await page.ev("window.__leaks.splice(0).length");
      const inside = await page.ev(`(()=>{const m=document.querySelector(${JSON.stringify(menu)}).getBoundingClientRect(),p=document.querySelector('.pzp-pc').getBoundingClientRect();return m.left>=p.left&&m.right<=p.right&&m.top>=p.top&&m.bottom<=p.bottom})()`);
      await page.click(`${menu} [data-cheese-button-hide]`);
      const gone = await page.until(`!${has(btn)} && !${has(menu)} && ${has(NOTICE)}`, 4000);
      const s1 = await store();
      const notice = await page.ev(`document.querySelector("${NOTICE}")?.innerText`);
      await page.shot(`notice-${key}`);
      await page.click(`${NOTICE} button`);
      const back = await page.until(`${has(btn)} && !${has(NOTICE)}`, 5000);
      const s2 = await store();
      check(opened && inside && gone && s1.h[key] === true && s1.u[key] === true && notice.includes(`${api.BUTTONS[key].name} 버튼을 숨겼습니다.`), `${key}: 플레이어 안에 열린 메뉴로 숨기고 안내를 보인다`);
      check(back && !(key in s2.h) && !(key in s2.u), `${key}: 되돌리면 버튼과 저장값이 돌아온다`);
      check(leaks === 0 && (await page.ev("window.__leaks.splice(0).length")) === 0, `${key}: 우클릭·메뉴·안내 누르기가 플레이어로 번지지 않는다`);
    }
    // 오른쪽 끝(전체 화면 버튼 바로 앞)에 둔 버튼의 말풍선이 플레이어 안에 두 줄로 보이는지
    async function edgeTips() {
      const slot = Object.fromEntries(["tabMute", "screenshot", "quality", "streamStats"].map((k) => [k, { grp: "right", after: "pzp-setting-button" }]));
      for (const last of ["streamStats", "quality"]) {
        const right = ["tabMute", "screenshot", "quality", "streamStats"].filter((k) => k !== last).concat(last);
        await settings.ev(`chrome.storage.local.set({cheesePlayerButtonSide:${JSON.stringify({ side: Object.fromEntries(right.map((k) => [k, "right"])), order: { left: [], right }, slot })}})`);
        const btn = { streamStats: ".cheese-stream-stats-button", quality: ".cheese-quality-button" }[last];
        await live.until(`document.querySelector("${btn}")?.nextElementSibling?.classList.contains("pzp-fullscreen-button")`, 4000);
        await live.move(450, 200);
        const p = await live.at(btn);
        await live.move(p.x, p.y);
        await wait(150);
        const r = await live.ev(`(()=>{const b=document.querySelector("${btn}"),t=b.querySelector(".pzp-button__tooltip"),a=t.getBoundingClientRect(),q=document.querySelector(".pzp-pc").getBoundingClientRect();
          return{end:!!b.nextElementSibling?.classList.contains("pzp-fullscreen-button"),room:q.right-a.right,above:b.getBoundingClientRect().top-a.bottom,h:a.height,moved:t.style.translate}})()`);
        check(r.end && r.room >= 7 && r.above >= 0 && r.h > 36, `${last}: 오른쪽 끝에서도 두 줄 말풍선이 플레이어 밖으로 나가거나 버튼을 덮지 않는다 ${JSON.stringify(r)}`);
        await live.shot(`tip-edge-${last}`);
      }
      await settings.ev(`chrome.storage.local.remove("cheesePlayerButtonSide")`);
      await live.until(`!document.querySelector(".cheese-stream-stats-button")?.nextElementSibling?.classList.contains("pzp-fullscreen-button")`, 4000);
    }
    async function liveFlow() {
      for (const [key, btn] of SELF) {
        const tip = await live.ev(`document.querySelector("${btn} .pzp-button__tooltip").textContent`);
        check(tip.endsWith("\n우클릭 메뉴"), `${key}: 말풍선 둘째 줄에 우클릭 안내가 있다(${tip.replace("\n", " / ")})`);
        await hideAndUndo(live, key, btn, MENU);
      }
      await hideAndUndo(live, "liveSync", ".cheese-live-sync-button", ".cheese-sync-menu");
      await hideAndUndo(live, "audioMixer", ".cheese-audio-mixer-button", ".cheese-audio-mixer-panel");
      await hideAndUndo(live, "videoFilter", ".cheese-video-filter-button", ".cheese-video-filter-panel");
      const tips = await live.ev(`['.cheese-live-sync-button','.cheese-audio-mixer-control','.cheese-video-filter-control'].map(s=>document.querySelector(s).textContent).join()`);
      check(!tips.includes("우클릭 메뉴"), "따라잡기·믹서·필터의 말풍선은 그대로 둔다");

      // 말풍선을 다시 써도 안내 유지: 탭 음소거 상태 응답
      await live.ev(`window.postMessage({source:"cheese-tab-mute-content",type:"state",muted:true},"*")`);
      await live.until(`document.querySelector(".cheese-tab-mute-button").getAttribute("aria-pressed")==="true"`, 1500);
      const muted = await live.ev(`document.querySelector(".cheese-tab-mute-button .pzp-button__tooltip").textContent`);
      check(muted === "탭 음소거 해제 (Shift+M)\n우클릭 메뉴", `탭 음소거가 켜져 말풍선을 다시 써도 안내가 남는다(${muted})`);
      await wait(1700);
      check(/^화질 .*\n우클릭 메뉴$/.test(await live.ev(`document.querySelector(".cheese-quality-button .pzp-button__tooltip").textContent`)), "화질 라벨을 다시 읽은 뒤에도 안내가 남는다");

      // 닫기
      const btn = ".cheese-screenshot-button";
      const openMenu = async () => { await live.move(450, 200); await live.click(btn, "right"); return live.until(has(MENU), 1500); };
      const closed = () => live.until(`!${has(MENU)}`, 1500);
      await openMenu();
      await live.click(`${MENU} .cheese-button-menu-name`);
      await live.click(`${MENU} .cheese-button-menu-name`, "right");
      await live.click(`${MENU} .cheese-button-menu-name`, "left", 2);
      check((await live.ev(has(MENU))) && (await live.ev("window.__leaks.splice(0).length")) === 0, "메뉴 안을 누르고 두 번 누르고 우클릭해도 닫히거나 플레이어로 번지지 않는다");
      await live.key("Escape");
      check(await closed(), "Esc 로 닫는다");
      await openMenu();
      await live.click({ x: 450, y: 200 });
      check(await closed(), "바깥을 누르면 닫는다");
      await openMenu();
      await live.move(450, 150);
      await live.ev(`document.querySelector(".pzp-pc").classList.remove("pzp-pc--controls")`);
      check(await closed(), "컨트롤 바가 사라지면 닫는다");
      await live.ev(`document.querySelector(".pzp-pc").classList.add("pzp-pc--controls")`);
      await openMenu();
      await live.ev(`history.pushState({},"","/live/${CHANNEL.replace("0", "1")}")`);
      check(await closed(), "페이지를 옮기면 닫는다");
      await live.ev(`history.replaceState({},"","/live/${CHANNEL}")`);
      await live.until(has(btn), 4000);

      // 키보드: Shift+F10 → ↓ → ↑ → Enter 로 숨기고, 되돌리기로 초점이 간다
      await live.ev(`window.__leaks.length=0;document.querySelector("${btn}").focus()`);
      await live.key("F10", "F10", 8);
      const kb = await live.until(`document.activeElement?.hasAttribute("data-cheese-button-hide")`, 1500);
      await live.key("ArrowDown");
      const down = await live.ev(`document.activeElement.hasAttribute("data-cheese-button-settings")`);
      await live.key("ArrowDown");
      await live.key("Enter");
      const kbHidden = await live.until(`!${has(btn)} && document.activeElement?.className==="cheese-button-hidden-notice-undo"`, 3000);
      const keyLeaks = await live.ev(`window.__leaks.filter(x=>/Arrow|Enter/.test(x)).length`);
      check(kb && down && kbHidden && keyLeaks === 0, "키보드로 열고 고르고 숨기며, 방향키·Enter 가 플레이어로 가지 않는다");

      // 전체 화면에서도 안내·메뉴가 보인다
      await live.click(`${NOTICE} button`);
      await live.until(has(btn), 4000);
      await live.ev(`document.querySelector(".pzp-pc").requestFullscreen()`);
      await wait(300);
      await openMenu();
      check(await live.ev(`!!document.fullscreenElement && document.fullscreenElement.contains(document.querySelector("${MENU}"))`), "전체 화면에서도 메뉴가 플레이어 안에 있다");
      await live.key("Escape");
      await live.ev(`document.exitFullscreen().catch(()=>{})`);

      // 허용하지 않은 키
      const before = JSON.stringify(await store());
      await live.ev(`for(const key of ["speedButton","sidebar","__proto__",null,"abLoopButton"])window.postMessage({source:"cheese-player-button-menu",type:"hide",key},"*")`);
      await wait(400);
      check(JSON.stringify(await store()) === before && !(await live.ev(has(NOTICE))), "허용하지 않은 키를 보내도 저장하지 않는다");
    }
    async function vodFlow() {
      const btn = ".cheese-search-comment-timestamp-button";
      const menu = ".cheese-search-comment-feature-menu";
      check(await vod.until(has(btn), 15000), "가짜 다시보기에 댓글 타임스탬프 버튼이 붙는다");
      check((await vod.ev(`document.querySelector("${btn} .pzp-button__tooltip").textContent`)) === "댓글 타임스탬프\n우클릭 메뉴", "commentTimestamp: 말풍선에 우클릭 안내가 있다");
      await vod.click(btn, "right");
      await vod.until(has(menu), 2000);
      check(await vod.ev(`${has(`${menu} [data-comment-feature-toggle]`)} && ${has(`${menu} [data-cheese-button-settings]`)}`), "댓글 타임스탬프: 원래 있던 켜기/끄기도 메뉴에 그대로 있다");
      await vod.click(`${menu} [data-comment-feature-toggle]`);
      const off = await vod.until(`!${has(menu)} && /꺼짐/.test(document.querySelector("${btn}").getAttribute("aria-label"))`, 2000);
      await vod.click(btn, "right");
      await vod.until(has(menu), 2000);
      await vod.click(`${menu} [data-comment-feature-toggle]`);
      check(off && await vod.until(`!/꺼짐/.test(document.querySelector("${btn}").getAttribute("aria-label"))`, 2000), "댓글 타임스탬프: 켜기/끄기가 전처럼 동작한다");
      // 설정에서 옮긴 자리(설정 버튼 뒤)로 되돌아오는지. 정렬은 audioMixer.js 가 맡아 따로 알려야 한다.
      const after = ["commentTs", "chatRecap", "chatGraph", "roleChat"];
      await settings.ev(`chrome.storage.local.set({cheesePlayerButtonSide:${JSON.stringify({ side: {}, order: { left: [], right: ["tabMute", "screenshot", ...after, "abLoop", "quality", "streamStats"] }, slot: Object.fromEntries(after.map((k) => [k, { grp: "right", after: "pzp-setting-button" }])) })}})`);
      const placed = `document.querySelector("${btn}")?.previousElementSibling?.classList.contains("pzp-setting-button")`;
      check(await vod.until(placed, 5000), "댓글 타임스탬프: 설정한 자리(설정 버튼 뒤)로 옮겨진다");
      await wait(1500);
      await hideAndUndo(vod, "commentTimestamp", btn, menu);
      await wait(1000);
      check(await vod.ev(`!!${placed}`), "댓글 타임스탬프: 되돌리면 클립 버튼 앞이 아니라 설정한 자리로 돌아온다");
      await settings.ev(`chrome.storage.local.set({cheeseChatRecap:true,cheeseVodRoleChatEnabled:true,cheeseVodChatGraph:true})`);
      const all = [btn, ".cheese-chat-recap-button", ".cheese-chat-graph-button", ".cheese-role-chat-button"];
      await vod.until(`${JSON.stringify(all)}.every(s=>document.querySelector(s))`, 5000);
      await wait(1000);
      const seq = await vod.ev(`[...document.querySelector(".pzp-pc__bottom-buttons-right").children].map(e=>e.className.split(" ").find(c=>/^cheese|^pzp-(setting|fullscreen)|^custom/.test(c)))`);
      const at = seq.indexOf("pzp-setting-button");
      check(all.every((s, i) => seq[at + 1 + i] === s.slice(1)), `직접 켜는 다시보기 버튼도 켜자마자 설정한 자리에 놓인다(${seq.join()})`);
      await settings.ev(`chrome.storage.local.remove(["cheesePlayerButtonSide","cheeseChatRecap","cheeseVodRoleChatEnabled","cheeseVodChatGraph"])`);
      await wait(500);
    }
    async function frameFlow() {
      for (const [frame, label] of [["popup", "팝업 플레이어"], ["multi", "멀티뷰 칸"]]) {
        const doc = `document.getElementById("${frame}").contentDocument`;
        const ok = await host.until(`!!${doc}.querySelector(".cheese-screenshot-button") && !!${doc}.querySelector(".cheese-audio-mixer-button")`, 15000);
        const r = await host.ev(`(async()=>{const d=${doc},w=d.defaultView;const fire=(el)=>{const e=new w.MouseEvent("contextmenu",{bubbles:true,cancelable:true,button:2});el.dispatchEvent(e);return e.defaultPrevented};
          const prevented=fire(d.querySelector(".cheese-screenshot-button"));fire(d.querySelector(".cheese-audio-mixer-button"));await new Promise(r=>setTimeout(r,200));
          const panel=!!d.querySelector(".cheese-audio-mixer-panel");
          w.eval('window.postMessage({source:"cheese-player-button-menu",type:"hide",key:"tabMute"},"*")');await new Promise(r=>setTimeout(r,300));
          return{prevented,panel,menu:!!d.querySelector("#cheese-player-button-menu"),row:!!d.querySelector("[data-cheese-button-hide]"),tip:/우클릭 메뉴/.test(d.querySelector(".bar").textContent),notice:!!d.querySelector("${NOTICE}")}})()`);
        check(ok && !r.prevented && r.panel && !r.menu && !r.row && !r.tip && !r.notice, `${label}: 메뉴·숨기기 줄·말풍선 안내가 없고 숨기기 요청도 받지 않는다 ${JSON.stringify(r)}`);
      }
    }
    // 프레임 시험은 저장을 건드리지 않아 함께 돌리고, 저장값을 비교하는 라이브·다시보기는 차례로 돌린다.
    await Promise.all([frameFlow(), vodFlow().then(edgeTips).then(liveFlow)]);

    // '플레이어 버튼 설정…' 은 그 버튼의 스위치가 있는 설정 탭을 연다
    for (const [page, btn, menu, tab] of [[live, ".cheese-tab-mute-button", MENU, "player"], [vod, ".cheese-search-comment-timestamp-button", ".cheese-search-comment-feature-menu", "vod"]]) {
      await call("Target.setDiscoverTargets", { discover: true });
      await page.click(btn, "right");
      await page.until(has(menu), 1500);
      await page.click(`${menu} [data-cheese-button-settings]`);
      let hit = null;
      for (let i = 0; i < 30 && !hit; i += 1) {
        await wait(80);
        hit = (await call("Target.getTargets")).targetInfos.find((t) => t.url.endsWith(`/settings.html?view=tab&tab=${tab}`) && !t.attached);
      }
      check(!!hit, `'플레이어 버튼 설정…'이 설정의 ${tab} 탭을 연다`);
      if (hit) await call("Target.closeTarget", { targetId: hit.targetId });
    }

    // 버튼만 숨기는 모드: 효과는 남고, 열어 둔 설정 화면이 바뀐 값을 따라간다
    await settings.ev(`chrome.storage.local.set({cheesePlayerDisableHidden:false})`);
    await wait(300);
    await live.click(".cheese-tab-mute-button", "right");
    await live.until(has(MENU), 1500);
    await live.click(`${MENU} [data-cheese-button-hide]`);
    const cssHidden = await live.until(`(b=>b&&getComputedStyle(b).display==="none")(document.querySelector(".cheese-tab-mute-button"))`, 3000);
    const plain = await live.ev(`document.querySelector("${NOTICE}")?.innerText||""`);
    check(cssHidden && !plain.includes("단축키"), "'단축키도 끄기'가 꺼져 있으면 버튼만 숨기고 단축키를 말하지 않는다");
    const followed = await settings.until(`document.querySelector('[data-feature="tabMute"]').checked===false`, 2000);
    await settings.ev(`document.querySelector('[data-feature="streamStats"]').click()`);
    await wait(300);
    const last = await store();
    check(followed && last.h.tabMute === true && last.h.streamStats === true, "열어 둔 설정 화면에서 다른 스위치를 바꿔도 플레이어에서 숨긴 버튼이 되살아나지 않는다");
    check(errors.length === 0, `확장 스크립트 예외 없음${errors.length ? `: ${errors.slice(0, 3).join(" / ")}` : ""}`);
  } finally {
    chrome.kill();
    await wait(200);
    try { fs.rmSync(prof, { recursive: true, force: true }); } catch {}
  }
}

(async () => {
  const deadline = setTimeout(() => { console.error("시간 초과"); process.exit(1); }, 85000);
  await unitStorage();
  await browserTests();
  clearTimeout(deadline);
  console.log(failed ? `\n${failed}개 실패` : "\n전부 통과");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

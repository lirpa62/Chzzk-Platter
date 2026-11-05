// 새 소식 토스트: 커뮤니티·라운지 새 글을 치지직 페이지에 쌓이는 토스트로 보여 준다.
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { mkdtempSync, rmSync, readFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const vm = require("node:vm");

const read = (file) => readFileSync(join(__dirname, "..", file), "utf8");
const MODULE = read("src/newsToast.js");
const CSS = read("src/content.css");
const HTML = read("settings.html");
const CONTENT = read("src/content.js");
const SETTINGS = read("src/settings.js");

let passed = 0;
const check = (condition, label) => {
  assert.ok(condition, label);
  console.log(`  PASS ${label}`);
  passed += 1;
};

const ctx = vm.createContext({});
ctx.globalThis = ctx;
vm.runInContext(MODULE, ctx);
const T = ctx.CheeseNewsToast;

console.log("[설정] 기본값과 정규화");
{
  const d = T.normalizeSettings(null);
  check(d.enabled === false, "기본은 꺼짐");
  check(d.fullscreen === "after", "전체 화면 기본은 끝난 뒤 보여 주기");
  check(d.returnMin === 10, "돌아왔을 때 기본 10분");
  check(d.max === 3, "쌓을 최대 개수 기본 3개");
  const bad = T.normalizeSettings({ max: 99, x: -5, returnMin: 0, duration: 7, click: "x", enter: "x", exit: "x", vertical: "x", fullscreen: "x" });
  check(bad.max === 10 && bad.x === 0 && bad.returnMin === 1, "범위 밖 숫자는 한계값으로 맞춘다");
  check(bad.duration === 5 && bad.click === "new" && bad.enter === "left" && bad.exit === "reverse" && bad.vertical === "top" && bad.fullscreen === "after", "모르는 값은 기본값으로");
  check(T.normalizeSettings({ duration: "0" }).duration === 0, "닫을 때까지(0)를 받는다");
  check(T.normalizeSettings({ community: false }).community === false && T.normalizeSettings({}).lounge === true, "종류별 스위치");
}

console.log("\n[고르기] 처음·중복·오래된 소식");
{
  const now = Date.UTC(2026, 10, 5, 12);
  const at = (minutes) => now - minutes * 60000;
  const entries = [{ id: "a", at: at(1) }, { id: "b", at: at(5) }];
  const first = T.selectFresh({ entries, seenIds: undefined, now, maxAge: 600000 });
  check(first.fresh.length === 0 && first.nextSeen.join() === "a,b", "처음 켜면 지금 있는 소식은 띄우지 않고 기준선으로 삼는다");
  const next = T.selectFresh({ entries: [...entries, { id: "c", at: at(0) }], seenIds: ["a", "b"], now, maxAge: 600000 });
  check(next.fresh.map((e) => e.id).join() === "c", "새 소식만 고른다");
  const again = T.selectFresh({ entries, seenIds: next.nextSeen, now, maxAge: 600000 });
  check(again.fresh.length === 0, "본 소식은 다시 띄우지 않는다");
  const old = T.selectFresh({ entries: [{ id: "old", at: at(60) }, { id: "new", at: at(3) }], seenIds: [], now, maxAge: 600000 });
  check(old.fresh.map((e) => e.id).join() === "new", "시간 밖의 소식은 띄우지 않는다");
  check(old.nextSeen.includes("old"), "시간 밖의 소식도 본 것으로 남겨 나중에 뜨지 않게 한다");
  check(T.selectFresh({ entries: [{ id: "n" }], seenIds: [], now, maxAge: 1 }).fresh.length === 1, "시각을 모르는 소식은 시간으로 거르지 않는다");
  const many = Array.from({ length: 600 }, (_, i) => ({ id: `i${i}` }));
  check(T.selectFresh({ entries: many, seenIds: [], now, maxAge: 1 }).nextSeen.length === 500, "본 소식 기록은 500개로 제한한다");

  check(T.maxAgeMs({ returnMin: 10, periodMs: 3600000, returning: true }) === 600000, "돌아왔을 때는 설정한 시간만 본다");
  check(T.maxAgeMs({ returnMin: 10, periodMs: 3600000, returning: false }) === 3900000, "보고 있을 때는 확인 주기보다 늦은 소식도 놓치지 않는다");
  check(T.maxAgeMs({ returnMin: 30, periodMs: 60000, returning: false }) === 1800000, "설정한 시간이 더 길면 그 시간을 쓴다");
}

console.log("\n[효과] 나타나고 사라지는 애니메이션");
{
  const shift = (enter, exit, phase) => {
    const frames = T.animationFrames(enter, exit, phase);
    return frames ? JSON.parse(JSON.stringify(frames)) : null;
  };
  check(shift("down", "reverse", "enter")[0].transform === "translate(0px, -40px)", "위에서 아래로");
  check(shift("up", "reverse", "enter")[0].transform === "translate(0px, 40px)", "아래에서 위로");
  check(shift("right", "reverse", "enter")[0].transform === "translate(-40px, 0px)", "왼쪽에서 오른쪽으로");
  check(shift("left", "reverse", "enter")[0].transform === "translate(40px, 0px)", "오른쪽에서 왼쪽으로");
  check(shift("fade", "reverse", "enter")[0].transform === "translate(0px, 0px)" && shift("fade", "reverse", "enter")[0].opacity === 0, "페이드 인");
  check(shift("none", "reverse", "enter") === null, "효과 없이 나타남");
  check(shift("down", "reverse", "exit")[1].transform === "translate(0px, -40px)", "반대 방향으로 사라짐");
  check(shift("down", "fade", "exit")[1].transform === "translate(0px, 0px)" && shift("down", "fade", "exit")[1].opacity === 0, "페이드 아웃");
  check(shift("down", "none", "exit") === null, "효과 없이 사라짐");
  check(shift("fade", "reverse", "exit")[1].opacity === 0 && shift("none", "reverse", "exit") === null, "페이드·없음의 반대는 같은 모양");
}

console.log("\n[쌓기] 겹침과 펼침");
{
  const collapsed = T.layoutStack({ heights: [70, 90, 60, 80], expanded: false, direction: 1, availableHeight: 800 });
  check(collapsed.cards.every((c) => c.height === 70), "겹친 카드는 맨 앞 카드 높이에 맞춘다");
  check(collapsed.cards[1].y === 9 && collapsed.cards[1].scale < 1 && collapsed.cards[3].visible === false, "뒤 카드 둘만 살짝 보인다");
  check(collapsed.height === 88, "자리는 맨 앞 카드 + 보이는 층");
  check(T.layoutStack({ heights: [70, 90], expanded: false, direction: -1, availableHeight: 800 }).cards[1].y === -9, "아래쪽 위치에서는 위로 겹친다");
  const expanded = T.layoutStack({ heights: [70, 90], expanded: true, direction: 1, availableHeight: 800, clearHeight: 28 });
  check(expanded.cards[1].y === 78 && expanded.cards[1].height === 90 && expanded.clearY === 176, "펼치면 원래 높이로 차례로 놓는다");
  check(T.layoutStack({ heights: [70, 90], expanded: true, direction: -1, availableHeight: 800 }).cards[1].y === -78, "아래쪽 위치에서는 위로 펼친다");
  const tight = T.layoutStack({ heights: [100, 100, 100], expanded: true, direction: 1, availableHeight: 220 });
  check(tight.hiddenCount === 1 && tight.cards[2].visible === false, "화면에 안 들어가는 카드는 개수로만 센다");
}

console.log("\n[연결]");
{
  const manifest = JSON.parse(read("manifest.json"));
  const entry = manifest.content_scripts.find((e) => (e.js || []).includes("src/content.js"));
  check(entry.js.indexOf("src/newsToast.js") >= 0 && entry.js.indexOf("src/newsToast.js") < entry.js.indexOf("src/content.js"), "content.js 앞에 싣는다");
  check(/src\/newsToast\.js"><\/script>\s*<script src="src\/settings\.js"/.test(HTML), "설정 화면에도 싣는다");
  check(/"cheeseNewsToast",/.test(SETTINGS) && /key === CheeseNewsToast\.SETTINGS_KEY/.test(SETTINGS), "설정 내보내기·불러오기에 포함하고 값을 검사한다");
  check(!/"cheeseNewsToastSeen"/.test(SETTINGS), "본 소식 기록은 내보내지 않는다");
  check(/\["\[data-news-toast-enabled\]", "\[data-news-toast-child\]"\]/.test(read("src/settingsUi.js")), "전체 스위치를 끄면 하위 설정을 잠근다");
  check(/!IS_TOP_FRAME \|\| location\.hostname !== "chzzk\.naver\.com" \|\| isStandaloneChatPopup\(\)/.test(CONTENT), "칸·스튜디오·독립 채팅 창에는 띄우지 않는다");
  check(/stored\?\.loading !== true\) reportInboxCommunityToast\(\)/.test(CONTENT), "다른 탭이 받아 온 커뮤니티 글도 살핀다(받는 중인 저장은 제외)");
  check(/if \(firstSeen\) saveLoungeRead\(\);\s*syncLoungeDot\(\);[\s\S]{0,200}newsToast\?\.report\(\s*"lounge"/.test(CONTENT), "라운지 확인 뒤 알린다");
  const code = MODULE.split("\n").filter((line) => !line.trim().startsWith("//")).join("\n");
  check(!/notification\/read|READ_KEY|ReadMap/.test(code), "읽음 상태를 건드리지 않는다");
  check(!/innerHTML = (?!BELL_SVG|CLOSE_SVG)/.test(code), "소식 내용은 HTML 로 넣지 않는다");
  for (const value of ["down", "up", "right", "left", "fade", "none", "reverse", "after", "inside", "new", "current", "panel", "top-left", "bottom-right"]) {
    assert.ok(HTML.includes(`data-news-toast-value="${value}"`), `설정에 ${value} 가 없다`);
  }
  check(true, "설정에 위치·효과·클릭·전체 화면 선택지가 모두 있다");
}

// 실제 DOM.
const dir = mkdtempSync(join(tmpdir(), "cheese-news-"));
const b = spawn(process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ["--headless=new", "--disable-gpu", "--no-first-run", "--remote-debugging-pipe", `--user-data-dir=${dir}`],
  { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
let buf = "", seq = 0;
const pend = new Map();
b.stdio[4].on("data", (c) => {
  buf += c;
  for (let e; (e = buf.indexOf("\0")) >= 0;) {
    const raw = buf.slice(0, e);
    buf = buf.slice(e + 1);
    if (!raw) continue;
    const m = JSON.parse(raw), j = pend.get(m.id);
    if (!j) continue;
    pend.delete(m.id);
    m.error ? j.reject(Error(JSON.stringify(m.error))) : j.resolve(m.result);
  }
});
const call = (m, p = {}, s) => new Promise((res, rej) => {
  const id = ++seq;
  pend.set(id, { resolve: res, reject: rej });
  b.stdio[3].write(JSON.stringify({ id, method: m, params: p, sessionId: s }) + "\0");
});
const cleanup = () => {
  try { b.kill(); } catch {}
  try { rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); } catch {}
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  console.log("\n[화면] 쌓기·시간·클릭·전체 화면");
  const { targetId } = await call("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
  await call("Emulation.setDeviceMetricsOverride", { width: 1200, height: 800, deviceScaleFactor: 1, mobile: false }, sessionId);
  const ev = async (expression) => {
    const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId);
    if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails).slice(0, 800));
    return r.result.value;
  };
  const cssStart = CSS.indexOf("/* 새 소식 토스트.");
  const cssEnd = CSS.indexOf("/* 채팅창 접힘 상태 복원 마스킹");
  await ev(`(()=>{
    document.head.innerHTML='<style>'+${JSON.stringify(CSS.slice(cssStart, cssEnd))}+'</style>';
    window.open=(u,t)=>{window.opened=[u,t];return null;};
    window.store={};window.listeners=[];
    window.fakeStorage={local:{
      get:async(k)=>{const o={};(Array.isArray(k)?k:[k]).forEach(x=>{if(x in store)o[x]=store[x]});return o},
      set:async(v)=>{const ch={};for(const k in v){ch[k]={newValue:v[k]};store[k]=v[k]}listeners.forEach(l=>l(ch,'local'))},
      remove:async(k)=>{delete store[k]},
    },onChanged:{addListener:(l)=>listeners.push(l)}};
    window.eval(${JSON.stringify(MODULE)});
    window.fs=null;Object.defineProperty(document,'fullscreenElement',{get:()=>window.fs,configurable:true});
    window.hide=false;Object.defineProperty(document,'hidden',{get:()=>window.hide,configurable:true});
    return true;})()`);
  const start = (settings) => ev(`(async()=>{
    listeners.forEach(l=>l({cheeseNewsToast:{newValue:{enabled:false,enter:'none',exit:'none'}}},'local')); // 앞 케이스의 토스트를 끈다
    document.querySelectorAll('.cheese-news-toast-stack').forEach(e=>e.remove());
    store={cheeseNewsToast:${JSON.stringify({ enabled: true, enter: "none", exit: "none", ...settings })},cheeseNewsToastSeen:{community:[],lounge:[]}};
    window.panels=[];listeners.length=0;
    window.nt=CheeseNewsToast.create({openPanel:(e)=>panels.push(e.id),storage:fakeStorage});
    await nt.report('community',[]);return true;})()`);
  const entry = (id, minutes = 0, extra = {}) => ({ id, source: "community", label: "커뮤니티", title: `제목 ${id}`, body: "<img src=x onerror=alert(1)>", at: Date.now() - minutes * 60000, url: `https://chzzk.naver.com/${id}`, ...extra });
  const send = async (...entries) => { await ev(`nt.report('community',${JSON.stringify(entries)})`); await wait(30); };
  const cards = () => ev(`[...document.querySelectorAll('.cheese-news-toast-card')].map(c=>c.querySelector('strong').textContent)`);
  const stack = `document.querySelector('.cheese-news-toast-stack')`;

  await start({ max: 3, duration: 0 });
  await send(entry("a", 3), entry("b", 2));
  check((await cards()).length === 2, "새 소식을 카드로 띄운다");
  const zOrder = await ev(`[...document.querySelectorAll('.cheese-news-toast-card')].sort((x,y)=>y.style.zIndex-x.style.zIndex).map(c=>c.querySelector('strong').textContent).join()`);
  check(zOrder === "제목 b,제목 a", "최신 소식이 맨 앞에 온다");
  check((await ev(`document.querySelector('.cheese-news-toast-body').innerHTML`)).startsWith("&lt;img"), "소식 내용을 글자로 넣는다");
  await send(entry("a", 3));
  check((await cards()).length === 2, "같은 소식은 다시 띄우지 않는다");

  await send(entry("c", 1), entry("d", 0, { body: "긴 내용 ".repeat(40) }));
  check((await cards()).length === 3, "최대 개수까지만 쌓는다");
  check((await ev(`document.querySelector('.cheese-news-toast-more:not([hidden])').textContent`)) === "외 1건", "넘친 소식은 ‘외 N건’으로 표시한다");
  check((await cards()).join().indexOf("제목 a") < 0, "오래된 소식부터 뺀다");

  check((await ev(`document.querySelectorAll('.cheese-news-toast-card.is-behind').length`)) === 2, "겹친 뒤 카드는 빈 판만 보인다");
  check((await ev(`getComputedStyle(document.querySelector('.is-behind .cheese-news-toast-main')).visibility`)) === "hidden", "뒤 카드 글자가 비치지 않는다");
  const collapsedH = await ev(`${stack}.offsetHeight`);
  await ev(`${stack}.dispatchEvent(new MouseEvent('mouseenter'))`);
  const expandedH = await ev(`${stack}.offsetHeight`);
  check(expandedH > collapsedH * 2, `마우스를 올리면 펼쳐진다(${collapsedH}→${expandedH})`);
  check((await ev(`document.querySelector('.cheese-news-toast-clear').hidden`)) === false, "펼치면 모두 지우기가 보인다");
  check((await ev(`document.querySelectorAll('.cheese-news-toast-card.is-behind').length`)) === 0, "펼치면 모든 카드 내용이 보인다");
  await wait(320);
  check(await ev(`[...document.querySelectorAll('.cheese-news-toast-card')].every(c=>c.offsetHeight>=c.querySelector('.cheese-news-toast-main').offsetHeight)`), "펼친 카드는 내용이 잘리지 않는다");
  await ev(`${stack}.dispatchEvent(new MouseEvent('mouseleave'))`);
  check((await ev(`${stack}.offsetHeight`)) === collapsedH, "빼면 다시 겹친다");
  await ev(`${stack}.dispatchEvent(new MouseEvent('mouseenter'));document.querySelector('.cheese-news-toast-clear').click()`);
  await wait(320);
  check((await cards()).length === 0 && (await ev(`${stack}===null`)), "모두 지우면 스택도 사라진다");

  await start({ duration: 3, max: 3 });
  await send(entry("t1"));
  await ev(`${stack}.dispatchEvent(new MouseEvent('mouseenter'))`);
  await wait(3200);
  check((await cards()).length === 1, "마우스를 올린 동안에는 사라지지 않는다");
  await ev(`${stack}.dispatchEvent(new MouseEvent('mouseleave'))`);
  await wait(3200);
  check((await cards()).length === 0, "표시 시간이 지나면 사라진다");

  for (const [click, label] of [["new", "새 탭"], ["current", "현재 탭"], ["panel", "소식 창"], ["none", "아무것도 안 함"]]) {
    await start({ click, duration: 0 });
    await ev(`window.opened=null`);
    await send(entry(`click-${click}`));
    if (click === "current") continue; // 페이지가 넘어가므로 코드로 확인
    await ev(`document.querySelector('.cheese-news-toast-main').click()`);
    await wait(30);
    if (click === "new") check((await ev(`opened[0]`)).endsWith("click-new"), `클릭: ${label}에서 연다`);
    if (click === "panel") check((await ev(`panels[0]`)) === "click-panel", `클릭: ${label}을 연다`);
    if (click === "none") check((await cards()).length === 1 && (await ev(`opened`)) === null, `클릭: ${label}`);
  }
  check(/settings\.click === "current"\) location\.assign\(entry\.url\)/.test(MODULE), "클릭: 현재 탭에서 연다");

  await start({ fullscreen: "after", duration: 0 });
  await ev(`fs=document.body`);
  await send(entry("f1"));
  check((await cards()).length === 0, "전체 화면(끝난 뒤): 전체 화면 중에는 띄우지 않는다");
  await ev(`fs=null;document.dispatchEvent(new Event('fullscreenchange'))`);
  await wait(30);
  check((await cards()).length === 1, "전체 화면(끝난 뒤): 끝나면 보여 준다");

  await start({ fullscreen: "inside", duration: 0 });
  await ev(`window.player=document.createElement('div');document.body.appendChild(player);fs=player`);
  await send(entry("f2"));
  check((await ev(`player.contains(${stack})`)) === true, "전체 화면(안에): 전체 화면 요소 안에 넣는다");
  await ev(`fs=null;document.dispatchEvent(new Event('fullscreenchange'))`);
  check((await ev(`${stack}.parentElement===document.body`)) === true, "전체 화면이 끝나면 페이지로 옮긴다");

  await start({ duration: 0 });
  await ev(`hide=true`);
  await send(entry("h1"));
  check((await cards()).length === 0 && !(await ev(`(store.cheeseNewsToastSeen.community||[]).includes('h1')`)), "숨은 탭은 띄우지도, 본 것으로 남기지도 않는다");
  await ev(`hide=false`);
  await send(entry("h1", 5));
  check((await cards()).length === 1, "돌아오면 그 사이 소식을 보여 준다");
  await send(entry("h2", 30));
  check((await cards()).length === 1, "돌아온 직후에는 설정한 시간보다 오래된 소식을 띄우지 않는다");

  await start({ vertical: "bottom", x: 0, duration: 0 });
  await send(entry("p1"));
  const box = await ev(`(()=>{const r=${stack}.getBoundingClientRect();return{left:r.left,bottom:innerHeight-r.bottom}})()`);
  check(box.left === 12 && box.bottom === 16, "왼쪽 아래 위치");
  await ev(`fakeStorage.local.set({cheeseNewsToast:{enabled:true,vertical:'top',x:50,enter:'none',exit:'none',duration:0}})`);
  await wait(30);
  const mid = await ev(`(()=>{const r=${stack}.getBoundingClientRect();return{center:r.left+r.width/2,top:r.top}})()`);
  check(Math.abs(mid.center - 600) < 2 && mid.top === 68, "슬라이더 값이 좌우 위치에 바로 반영된다");

  await ev(`fakeStorage.local.set({cheeseNewsToastTest:Date.now()})`);
  await wait(30);
  check((await cards()).length >= 3, "시험 표시 신호로 시험 알림을 띄운다");
  await ev(`fakeStorage.local.set({cheeseNewsToast:{enabled:false}})`);
  await wait(320);
  check((await cards()).length === 0, "끄면 떠 있던 토스트도 지운다");

  console.log(`\n전부 통과 (${passed}개)`);
  await call("Target.closeTarget", { targetId });
  cleanup();
  process.exit(0);
})().catch((e) => { console.error(e); cleanup(); process.exit(1); });

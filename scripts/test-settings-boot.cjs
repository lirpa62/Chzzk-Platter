// 설정 화면 부트(settingsBoot.js): 팝업 첫 표시를 앞당기는 뼈대 → 본문 펼치기 → 공개 순서를 확인한다.
// 실제 확장을 헤드리스 Chrome 에 싣고 settings.html 을 연다.
"use strict";
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const CHROME = process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
let passed = 0;
function check(ok, message) {
  if (!ok) throw new Error(`FAIL ${message}`);
  passed += 1;
  console.log(`  PASS ${message}`);
}

// ── 정적 확인 ──
const html = fs.readFileSync(path.join(ROOT, "settings.html"), "utf8");
const boot = fs.readFileSync(path.join(ROOT, "src/settingsBoot.js"), "utf8");
const settingsJs = fs.readFileSync(path.join(ROOT, "src/settings.js"), "utf8");
check(/<html lang="ko" class="settings-booting settings-webfont-off">/.test(html), "부트 상태와 시스템 글꼴로 시작한다");
check((html.match(/<template data-settings-deferred>/g) || []).length === 2, "탭 목록·본문 두 곳을 template 에 둔다");
check(!/<script src="src\/settings\.js"><\/script>/.test(html) && /<script src="src\/settingsBoot\.js"><\/script>/.test(html), "스크립트는 부트가 싣는다");
const scripts = [.../const SCRIPTS = \[([\s\S]*?)\];/.exec(boot)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
check(scripts.at(-1) === "src/settings.js" && scripts.every((src) => fs.existsSync(path.join(ROOT, src))), "부트 목록의 파일이 모두 있고 settings.js 가 마지막이다");
check(/storagePrefetch\.finally\(\(\) => setTimeout\(\(\) => globalThis\.CheeseSettingsBoot\?\.reveal\(\), 0\)\)/.test(settingsJs), "settings.js 가 저장값을 반영한 뒤 공개한다");

// ── 부트만 따로(가짜 DOM): 스크립트가 공개를 부르지 않아도·실패해도 화면이 비지 않는다 ──
function runBoot() {
  const vm = require("vm");
  const classes = new Set(["settings-booting", "settings-webfont-off"]);
  const timers = [];
  const scriptsAdded = [];
  let skeletonRemoved = false;
  const sandbox = {
    document: {
      readyState: "complete",
      documentElement: { classList: { remove: (c) => classes.delete(c), contains: (c) => classes.has(c) } },
      fonts: { load: () => new Promise(() => {}) }, // 폰트가 끝내 준비되지 않는 경우
      querySelectorAll: () => [],
      querySelector: () => ({ remove: () => { skeletonRemoved = true; } }),
      createElement: () => {
        const el = { listeners: {}, addEventListener: (type, fn) => { el.listeners[type] = fn; } };
        return el;
      },
      body: { append: (el) => scriptsAdded.push(el) },
    },
    requestAnimationFrame: (fn) => fn(),
    setTimeout: (fn, ms = 0) => timers.push({ fn, ms }),
    addEventListener: () => {},
    Promise,
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(boot, sandbox);
  const runTimersUpTo = (limit) => {
    timers.sort((x, y) => x.ms - y.ms);
    while (timers.length && timers[0].ms <= limit) timers.shift().fn();
  };
  return { classes, timers, scriptsAdded, runTimersUpTo, sandbox, skeleton: () => skeletonRemoved };
}
{
  const b = runBoot();
  b.runTimersUpTo(0);
  check(b.scriptsAdded.length === scripts.length && b.scriptsAdded.every((el) => el.async === false), "펼친 뒤 스크립트를 순서대로(async=false) 싣는다");
  check(!b.classes.has("settings-webfont-off") && b.classes.has("settings-booting"), "펼칠 때 웹폰트를 켜고 본문은 아직 숨긴다");
  b.runTimersUpTo(2999);
  check(b.classes.has("settings-booting"), "공개 신호가 없으면 3초 전에는 숨긴 채 기다린다");
  b.runTimersUpTo(3000);
  check(!b.classes.has("settings-booting") && b.skeleton(), "공개 신호가 끝내 없어도 3초 뒤에는 보인다");
}
{
  const b = runBoot();
  b.runTimersUpTo(0);
  b.scriptsAdded[3].listeners.error();
  check(!b.classes.has("settings-booting"), "스크립트를 싣지 못하면 바로 보인다");
}
// 공개는 Promise 로 이어지므로 타이머 뒤 마이크로태스크까지 기다린다.
async function fontWaitCase() {
  const b = runBoot();
  b.runTimersUpTo(0);
  b.sandbox.CheeseSettingsBoot.reveal();
  b.runTimersUpTo(499);
  await new Promise((r) => setImmediate(r));
  check(b.classes.has("settings-booting"), "공개 신호 뒤 폰트를 잠깐 기다린다");
  b.runTimersUpTo(500);
  await new Promise((r) => setImmediate(r));
  check(!b.classes.has("settings-booting"), "폰트가 늦어도 0.5초 뒤에는 보인다");
}

// ── 실제 확장 ──
const SNAP = `(()=>({ins:[...document.querySelectorAll('.settings-panels input, .settings-panels select')].map(e=>(e.type==='checkbox'||e.type==='radio'?e.checked:e.value)+':'+e.disabled).join('|'),
  rows:[...document.querySelectorAll('.settings-item, .settings-group')].map(e=>e.hidden||e.classList.contains('is-feature-collapsed')||e.classList.contains('is-locked')?'h':'v').join(''),
  tab:document.querySelector('.settings-tab.is-active')?.dataset.tab||''}))()`;

function launch() {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), "cheese-boot-"));
  const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-pipe", "--enable-unsafe-extension-debugging", `--user-data-dir=${prof}`, "--no-first-run"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
  const out = chrome.stdio[3];
  const inp = chrome.stdio[4];
  let id = 0;
  let buf = "";
  const pending = new Map();
  inp.on("data", (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf("\0")) >= 0) {
      const m = JSON.parse(buf.slice(0, i));
      buf = buf.slice(i + 1);
      if (m.id && pending.has(m.id)) {
        const p = pending.get(m.id);
        pending.delete(m.id);
        m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result);
      }
    }
  });
  const call = (method, params = {}, sessionId) => new Promise((res, rej) => {
    const m = { id: ++id, method, params };
    if (sessionId) m.sessionId = sessionId;
    pending.set(m.id, { res, rej });
    out.write(JSON.stringify(m) + "\0");
  });
  const close = () => {
    chrome.kill();
    try { fs.rmSync(prof, { recursive: true, force: true }); } catch {}
  };
  return { call, close };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const { call, close } = launch();
  const deadline = setTimeout(() => { console.error("시간 초과"); close(); process.exit(1); }, 60000);
  try {
    await fontWaitCase();
    const { id: extId } = await call("Extensions.loadUnpacked", { path: ROOT });
    const { targetId } = await call("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
    const ev = async (expression) => {
      const r = await call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
      if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
      return r.result.value;
    };
    await call("Page.enable", {}, sessionId);
    await call("Emulation.setDeviceMetricsOverride", { width: 611, height: 600, deviceScaleFactor: 1, mobile: false }, sessionId);
    // 첫 프레임 때 상태, 공개 순간 상태, 오류를 기록한다.
    await call("Page.addScriptToEvaluateOnNewDocument", { source: `
      window.__errors=[];addEventListener('error',e=>__errors.push(String(e.message)));addEventListener('unhandledrejection',e=>__errors.push(String(e.reason)));
      document.addEventListener('DOMContentLoaded',()=>{
        const root=document.documentElement;
        window.__atDcl={booting:root.classList.contains('settings-booting'),font:root.classList.contains('settings-webfont-off'),
          skeleton:!!document.querySelector('.settings-boot-skeleton'),items:document.querySelectorAll('.settings-item').length,
          skeletonShown:getComputedStyle(document.querySelector('.settings-boot-skeleton')).display!=='none',
          panelsHidden:getComputedStyle(document.querySelector('.settings-panels')).visibility==='hidden'};
        new MutationObserver((l,o)=>{if(!root.classList.contains('settings-booting')){o.disconnect();window.__atReveal=${SNAP}}}).observe(root,{attributes:true,attributeFilter:['class']});
      });` }, sessionId);
    await call("Page.navigate", { url: `chrome-extension://${extId}/settings.html` }, sessionId);
    await wait(1500);
    // 기본값과 다른 저장값(지어낸 값)을 넣고 다시 연다.
    await ev(`chrome.storage.local.set({cheeseFeatureHidden:{audioMixer:true,videoFilter:true,inboxDrops:false},cheeseWheelVolume:false}).then(()=>1)`);
    await call("Page.reload", {}, sessionId);
    await wait(2500);
    const dcl = await ev("window.__atDcl");
    check(dcl.booting && dcl.font && dcl.skeletonShown && dcl.panelsHidden, "문서 준비 때는 스켈레톤을 보이고 본문 칸은 숨긴다");
    check(dcl.items === 0, "문서 준비 때 설정 행은 아직 template 안에 있다(배치하지 않는다)");
    const root = await ev(`({cls:document.documentElement.className,templates:document.querySelectorAll('template[data-settings-deferred]').length,
      skeleton:!!document.querySelector('.settings-boot-skeleton'),items:document.querySelectorAll('.settings-item').length,
      visible:getComputedStyle(document.querySelector('.settings-panels')).visibility,errors:__errors})`);
    check(root.cls === "" && root.templates === 0 && !root.skeleton, "공개 뒤에는 부트 표시·template·스켈레톤이 남지 않는다");
    check(root.items > 300 && root.visible === "visible", `본문이 펼쳐져 보인다 (${root.items}행)`);
    check(root.errors.length === 0, `오류 없음 ${JSON.stringify(root.errors)}`);
    const atReveal = await ev("window.__atReveal");
    const settled = await ev(SNAP);
    check(atReveal && atReveal.ins === settled.ins && atReveal.rows === settled.rows && atReveal.tab === settled.tab && settled.tab,
      "공개 순간의 스위치·행·탭이 안정된 뒤와 같다(깜빡임 없음)");
    check(await ev(`document.querySelector('[data-feature="audioMixer"]')?.checked === false`), "저장값이 반영된다(오디오 믹서 숨김)");

    close();
    clearTimeout(deadline);
    console.log(`\n전부 통과 (${passed}개)`);
    process.exit(0);
  } catch (error) {
    console.error(error);
    close();
    process.exit(1);
  }
})();

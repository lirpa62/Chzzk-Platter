// 문제 진단 기록 흐름: 설정에서 시작 → 치지직 라이브(가짜 문서)에서 기록·알약·문제 표시 → 알약으로 멈춤 →
// 설정에서 요약·파일 저장·지우기. 실제 확장을 헤드리스 Chrome 에 싣고, 치지직 문서 요청은 CDP 로 가로채
// 가짜 페이지를 돌려준다(네트워크·방송 상황과 무관하게 돈다).
"use strict";
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const CHROME = process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const CHANNEL = "0123456789abcdef0123456789abcdef"; // 지어낸 채널 ID
let passed = 0;
function check(ok, message) {
  if (!ok) throw new Error(`FAIL ${message}`);
  passed += 1;
  console.log(`  PASS ${message}`);
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const FAKE_LIVE = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>fake live</title></head>
<body style="margin:0"><div id="live_player_layout" style="position:fixed;left:0;top:0;width:850px;height:600px"><div class="pzp-pc" style="position:relative;width:100%;height:100%"><video muted playsinline style="width:100%;height:100%"></video><button aria-label="넓은 화면">넓은 화면</button></div></div>
<aside id="aside-chatting" style="position:fixed;right:0;top:0;height:100%;background:#222"><div style="width:350px;height:100%"></div></aside></body></html>`;

const prof = fs.mkdtempSync(path.join(os.tmpdir(), "cheese-diag-"));
const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-pipe", "--enable-unsafe-extension-debugging", `--user-data-dir=${prof}`, "--no-first-run"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
const out = chrome.stdio[3];
const inp = chrome.stdio[4];
let id = 0;
let buf = "";
const pending = new Map();
const handlers = [];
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
    } else handlers.forEach((h) => h(m));
  }
});
const call = (method, params = {}, sessionId) => new Promise((res, rej) => {
  const m = { id: ++id, method, params };
  if (sessionId) m.sessionId = sessionId;
  pending.set(m.id, { res, rej });
  out.write(JSON.stringify(m) + "\0");
});
function close() {
  chrome.kill();
  try { fs.rmSync(prof, { recursive: true, force: true }); } catch {}
}

async function open(url, width = 1200, height = 800) {
  const { targetId } = await call("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
  await call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false }, sessionId);
  const ev = async (expression) => {
    const r = await call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 500));
    return r.result.value;
  };
  return { targetId, sessionId, ev, go: (u) => call("Page.navigate", { url: u }, sessionId) };
}

(async () => {
  const deadline = setTimeout(() => { console.error("시간 초과"); close(); process.exit(1); }, 80000);
  try {
    const { id: extId } = await call("Extensions.loadUnpacked", { path: ROOT });
    const settings = await open("about:blank", 1100, 800);
    await settings.go(`chrome-extension://${extId}/settings.html?view=tab`);
    await wait(1800);
    const store = (expr) => settings.ev(`(async()=>{${expr}})()`);

    // ── 시작 ──
    await settings.ev(`chrome.storage.local.set({cheeseFeatureHidden:{sidebarRight:true,liveSync:true,liveRewind:false,speedButton:false,playlist:false,loungeNews:true}}).then(()=>1)`);
    await settings.ev(`document.querySelector('[data-diag-duration-value="5"]').click();document.querySelector('[data-diag-start]').click();1`);
    await wait(800);
    const started = await store(`const s=(await chrome.storage.local.get('cheeseDiagState')).cheeseDiagState;return s&&{areas:s.areas,dur:s.until-s.startedAt,stopped:s.stoppedAt}`);
    check(started && started.dur === 5 * 60000 && started.areas.join() === "common,live,vod" && !started.stopped, "설정에서 5분 기록을 시작한다");
    check(await settings.ev(`document.querySelector('[data-diag-start]').hidden && !document.querySelector('[data-diag-stop]').hidden`), "기록 중에는 멈춤 버튼만 보인다");
    check((await settings.ev(`document.querySelector('[data-diag-status]').textContent`)).includes("치지직 탭을 열어"), "열린 치지직 탭이 없으면 재현해 달라고 안내한다");

    // ── 가짜 치지직 라이브(오른쪽 채팅) ──
    async function openFakeLive() {
      const page = await open("about:blank");
      await call("Fetch.enable", { patterns: [{ urlPattern: "https://chzzk.naver.com/*", resourceType: "Document" }] }, page.sessionId);
      handlers.push((m) => {
        if (m.method !== "Fetch.requestPaused" || m.sessionId !== page.sessionId) return;
        void call("Fetch.fulfillRequest", {
          requestId: m.params.requestId,
          responseCode: 200,
          responseHeaders: [{ name: "Content-Type", value: "text/html; charset=utf-8" }],
          body: Buffer.from(FAKE_LIVE).toString("base64"),
        }, page.sessionId).catch(() => {});
      });
      await call("Emulation.setFocusEmulationEnabled", { enabled: true }, page.sessionId);
      await page.go(`https://chzzk.naver.com/live/${CHANNEL}`);
      await wait(4500);
      return page;
    }
    await call("Browser.grantPermissions", { origin: "https://chzzk.naver.com", permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });
    const live = await openFakeLive();
    const mouse = (type, x, y, extra = {}) => call("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseMoved" ? (extra.down ? 1 : 0) : 1, clickCount: 1, ...extra }, live.sessionId);
    const pillBox = () => live.ev(`(()=>{const b=document.querySelector('#cheese-diag-pill .cheese-diag-pill-main').getBoundingClientRect();return {x:b.left+b.width/2,y:b.top+b.height/2,left:b.left,top:b.top,right:b.right}})()`);
    check(await live.ev(`!!document.getElementById('cheese-diag-pill')`), "기록 중인 치지직 탭에 알약이 보인다");
    const first = await pillBox();
    check(first.left >= 1200 - 350 && first.right <= 1200 && first.top >= 44 && first.top < 80, `기본 자리는 채팅 쪽 위(채팅 머리 아래) (${Math.round(first.left)},${Math.round(first.top)})`);
    // 손대지 않으면 5초 뒤 빨간 점·시간만 남는다(오른쪽 기준이라 채팅 쪽 끝은 그대로)
    await wait(1800);
    const compact = await live.ev(`(()=>{const p=document.getElementById('cheese-diag-pill');const m=p.querySelector('.cheese-diag-pill-main').getBoundingClientRect();const l=p.querySelector('.cheese-diag-pill-label');return {on:p.classList.contains('is-compact'),right:m.right,width:m.width,label:getComputedStyle(l).opacity,time:p.querySelector('.cheese-diag-pill-time').textContent}})()`);
    check(compact.on && compact.label === "0" && compact.width < first.right - first.left - 40 && /^\d+:\d\d$/.test(compact.time), `5초 동안 손대지 않으면 빨간 점과 시간만 남긴다 (${Math.round(compact.width)}px)`);
    check(Math.abs(compact.right - first.right) < 2, "작아져도 채팅 쪽(오른쪽) 끝은 그대로다");
    // 올리면 원래대로·메뉴가 열리고, 벗어나면 닫힌다(실제 마우스 입력)
    await mouse("mouseMoved", compact.right - 20, first.y, { buttons: 0 });
    await wait(400);
    check(!(await live.ev(`document.getElementById('cheese-diag-pill').classList.contains('is-compact')`)), "다시 올리면 원래대로 돌아온다");
    await mouse("mouseMoved", first.x, first.y, { buttons: 0 });
    await wait(200);
    check(!(await live.ev(`document.querySelector('.cheese-diag-pill-menu').hidden`)), "알약에 올리면 메뉴가 열린다");
    check(await live.ev(`(()=>{const p=document.getElementById('cheese-diag-pill');const m=p.querySelector('.cheese-diag-pill-menu').getBoundingClientRect();return m.top>p.querySelector('.cheese-diag-pill-main').getBoundingClientRect().bottom-1})()`), "화면 위쪽 알약은 메뉴를 아래로 연다");
    await mouse("mousePressed", first.x, first.y);
    await mouse("mouseReleased", first.x, first.y);
    await wait(200);
    check(!(await live.ev(`document.querySelector('.cheese-diag-pill-menu').hidden`)), "올려서 열린 메뉴는 알약을 눌러도 닫히지 않는다");
    await call("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }, live.sessionId);
    await call("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }, live.sessionId);
    await wait(200);
    check(await live.ev(`document.querySelector('.cheese-diag-pill-menu').hidden`), "Esc 로 메뉴를 닫는다");
    await mouse("mouseMoved", 300, 500, { buttons: 0 });
    await wait(500);
    check(await live.ev(`document.querySelector('.cheese-diag-pill-menu').hidden`), "벗어나면 메뉴가 닫힌다");
    // 끌어 옮기기
    await mouse("mouseMoved", first.x, first.y, { buttons: 0 });
    await mouse("mousePressed", first.x, first.y);
    for (let i = 1; i <= 6; i += 1) await mouse("mouseMoved", first.x - i * 80, first.y + i * 70, { down: true });
    await mouse("mouseReleased", first.x - 480, first.y + 420);
    await wait(300);
    const moved = await pillBox();
    check(Math.abs(moved.left - (first.left - 480)) < 3 && Math.abs(moved.top - (first.top + 420)) < 3, "끌어서 옮길 수 있다");
    check(await live.ev(`document.querySelector('.cheese-diag-pill-menu').hidden`), "끈 뒤에는 메뉴를 열지 않는다");
    check(await live.ev(`document.getElementById('cheese-diag-pill').classList.contains('is-upward')`), "화면 아래쪽으로 옮기면 메뉴를 위로 연다");
    const savedPos = await settings.ev(`chrome.storage.session.get('cheeseDiagPillPos').then(d=>d.cheeseDiagPillPos)`);
    // 화면 오른쪽 절반이면 오른쪽 끝 기준(right), 왼쪽 절반이면 왼쪽 끝 기준(left)으로 남는다.
    check(savedPos && (Number.isFinite(savedPos.right) ? Math.abs(1200 - savedPos.right - moved.right) < 2 : Math.abs(savedPos.left - moved.left) < 2),
      "옮긴 자리는 브라우저 세션 저장소에 남는다(브라우저를 닫으면 잊는다)");
    const other = await openFakeLive();
    const otherBox = await other.ev(`(()=>{const b=document.querySelector('#cheese-diag-pill .cheese-diag-pill-main').getBoundingClientRect();return {left:b.left,top:b.top}})()`);
    check(Math.abs(otherBox.left - moved.left) < 2 && Math.abs(otherBox.top - moved.top) < 2, "다른 탭도 옮긴 자리를 쓴다");
    // '영상 화면에서만 알약 보기': 영상이 아닌 화면으로 옮기면 알약을 내리고(기록은 계속), 돌아오면 다시 띄운다.
    await settings.ev(`chrome.storage.local.set({cheeseDiagPillVideoOnly:true}).then(()=>1)`);
    await wait(200);
    check(await other.ev(`!!document.getElementById('cheese-diag-pill')`), "영상 화면에서만 보기를 켜도 라이브 화면에는 알약이 남는다");
    await other.ev(`history.pushState({}, '', '/lives');1`);
    await wait(900);
    check(!(await other.ev(`!!document.getElementById('cheese-diag-pill')`)), "영상이 아닌 화면(라이브 목록)으로 옮기면 알약을 내린다");
    await other.ev(`history.pushState({}, '', '/live/${CHANNEL}');1`);
    await wait(900);
    check(await other.ev(`!!document.getElementById('cheese-diag-pill')`), "라이브 화면으로 돌아오면 알약을 다시 띄운다");
    await other.ev(`history.pushState({}, '', '/lives');1`);
    await wait(900);
    await settings.ev(`chrome.storage.local.set({cheeseDiagPillVideoOnly:false}).then(()=>1)`);
    await wait(300);
    check(await other.ev(`!!document.getElementById('cheese-diag-pill')`), "설정을 끄면 영상이 아닌 화면에도 다시 알약을 띄운다");
    await other.ev(`history.pushState({}, '', '/live/${CHANNEL}');1`);
    await wait(700);
    await call("Target.activateTarget", { targetId: live.targetId });

    // ── 화면 모드: 넓은 화면(버튼 이름이 '좁은 화면'으로 바뀐다) → 전체 화면 ──
    await live.ev(`window.__playerClicks=0;document.querySelector('.pzp-pc').addEventListener('click',()=>{window.__playerClicks+=1});document.querySelector('.pzp-pc button').setAttribute('aria-label','좁은 화면');1`);
    await wait(2500);
    await call("Runtime.evaluate", { expression: "document.querySelector('.pzp-pc').requestFullscreen().then(()=>1)", awaitPromise: true, userGesture: true }, live.sessionId);
    await wait(2500);
    const full = await live.ev(`(()=>{const p=document.getElementById('cheese-diag-pill');const b=p.querySelector('.cheese-diag-pill-main').getBoundingClientRect();return {inPlayer:p.parentElement===document.fullscreenElement,right:innerWidth-b.right,top:b.top,x:b.left+b.width/2,y:b.top+b.height/2}})()`);
    check(full.inPlayer && full.right < 30 && full.top < 30, `전체 화면에서는 알약을 플레이어 안 오른쪽 위로 옮긴다 (${Math.round(full.right)},${Math.round(full.top)})`);
    await mouse("mouseMoved", full.x, full.y, { buttons: 0 });
    await mouse("mousePressed", full.x, full.y);
    await mouse("mouseReleased", full.x, full.y);
    await wait(300);
    check((await live.ev(`window.__playerClicks`)) === 0, "알약을 눌러도 플레이어로 누름이 가지 않는다(치지직은 누르면 일시정지)");
    await live.ev(`document.exitFullscreen().then(()=>1)`);
    await wait(800);
    check(await live.ev(`document.getElementById('cheese-diag-pill').parentElement===document.body`), "전체 화면에서 나오면 알약을 본문으로 되돌린다");
    await mouse("mouseMoved", 300, 500, { buttons: 0 });
    // MAIN world 알림(따라잡기)과 모르는 알림·이상한 값
    await live.ev(`window.postMessage({source:'cheese-diag-event',kind:'catchup-start',data:{source:'auto',mode:'rate',v:6.5,rate:1.5,extra:'x'}},location.origin);
      window.postMessage({source:'cheese-diag-event',kind:'steal-cookie',data:{v:1}},location.origin);
      window.postMessage({source:'cheese-diag-event',kind:'latency',data:{v:3.2,source:'<b>NAME</b>'}},location.origin);1`);
    await wait(300);
    await live.ev(`(()=>{const p=document.getElementById('cheese-diag-pill');p.querySelector('.cheese-diag-pill-main').click();p.querySelector('[data-diag-action="mark"]').click();return 1})()`);
    await wait(500);
    check((await live.ev(`document.querySelector('.cheese-diag-pill-toast').textContent`)).includes("1번째"), "문제 발생 표시를 누르면 알려 준다");
    await live.ev(`document.querySelector('#cheese-diag-pill [data-diag-action="stop"]').click();1`);
    await wait(1500);
    const done = await live.ev(`(()=>{const p=document.getElementById('cheese-diag-pill');return p&&{compact:p.classList.contains('is-compact'),done:p.classList.contains('is-done'),label:p.querySelector('.cheese-diag-pill-label').textContent,card:!p.querySelector('.cheese-diag-done').hidden,info:p.querySelector('.cheese-diag-done-info').textContent,check:getComputedStyle(p.querySelector('.cheese-diag-pill-main .cheese-diag-check')).display}})()`);
    check(done && done.done && done.label === "진단 완료" && done.check === "block", "멈추면 알약이 체크와 함께 '진단 완료'로 바뀐다");
    check(done.card && /문제 표시 1번/.test(done.info), "완료 카드에 기록 수·문제 표시가 보인다");
    check(!done.compact, "완료되면 작게 보기를 풀고 카드를 보인다");
    // 완료 카드: 요약 복사(체크 뒤 알약·카드가 사라진다)
    const copyAt = await live.ev(`(()=>{const b=document.querySelector('.cheese-diag-done [data-diag-action="copy"]').getBoundingClientRect();return {x:b.left+b.width/2,y:b.top+b.height/2}})()`);
    await mouse("mousePressed", copyAt.x, copyAt.y);
    await mouse("mouseReleased", copyAt.x, copyAt.y);
    await wait(300);
    const copied = await live.ev(`(async()=>({cls:document.querySelector('.cheese-diag-done [data-diag-action="copy"]').className,text:await navigator.clipboard.readText().catch(()=>'')}))()`);
    check(/is-copied/.test(copied.cls) && copied.text.startsWith("치즈 플래터 진단 요약"), "완료 카드에서 바로 요약을 복사하고 체크로 알린다");
    await wait(900);
    check(!(await live.ev(`!!document.getElementById('cheese-diag-pill')`)), "복사한 뒤에는 알약과 카드가 사라진다");
    // 다른 탭의 완료 카드: 설정에서 보기 → 설정의 문제 진단 탭, 알약·카드가 사라진다
    check(await other.ev(`!document.querySelector('#cheese-diag-pill .cheese-diag-done').hidden`), "함께 기록한 다른 탭에도 완료 카드가 뜬다");
    await other.ev(`document.querySelector('.cheese-diag-done [data-diag-action="open"]').click();1`);
    await wait(1200);
    const targets = (await call("Target.getTargets")).targetInfos.map((t) => t.url);
    check(targets.some((u) => u === `chrome-extension://${extId}/settings.html?view=tab&tab=diagnostics`), "설정에서 보기는 설정의 문제 진단 탭을 연다");
    check(!(await other.ev(`!!document.getElementById('cheese-diag-pill')`)), "설정을 열면 알약과 카드가 사라진다");
    const stopped = await store(`return (await chrome.storage.local.get('cheeseDiagState')).cheeseDiagState.stoppedAt`);
    check(stopped > 0, "알약에서 멈추면 설정 상태에도 멈춘 시각이 남는다");

    const recs = await store(`const keys=(await chrome.storage.local.getKeys()).filter(k=>k.startsWith('cheeseDiagLog:'));const d=await chrome.storage.local.get(keys);return keys.flatMap(k=>d[k])`);
    const kinds = new Set(recs.map((r) => r.k + (r.e ? `:${r.e}` : "")));
    for (const kind of ["env", "nav", "vis", "view", "v:attach", "s", "m:catchup-start", "m:latency", "mark", "end"]) check(kinds.has(kind), `기록 종류 ${kind}`);
    const viewModes = recs.filter((r) => r.k === "view").map((r) => r.mode);
    check(["narrow", "wide", "full"].every((mode) => viewModes.includes(mode)) && recs.some((r) => r.k === "s" && r.vm === "full"),
      `화면 모드(좁은·넓은·전체 화면)를 기록한다 (${viewModes.join(",")})`);
    check(![...kinds].some((k) => k.includes("steal")), "모르는 알림은 기록하지 않는다");
    const catchup = recs.find((r) => r.e === "catchup-start");
    check(catchup.source === "auto" && catchup.mode === "rate" && catchup.v === 6.5 && !("extra" in catchup), "알림은 정해 둔 필드만 남긴다");
    check(!("source" in recs.find((r) => r.e === "latency")), "형식에 맞지 않는 글자 값은 버린다");
    const nav = recs.find((r) => r.k === "nav");
    check(nav.kind === "live" && /^\/live\/ch~[0-9a-z]{7}$/.test(nav.path), "주소의 채널을 가린다");
    check(!JSON.stringify(recs).includes(CHANNEL), "기록 어디에도 원래 채널 ID 가 없다");

    // ── 설정: 결과 ──
    await wait(800);
    const result = await settings.ev(`({hidden:document.querySelector('[data-diag-result-row]').hidden,summary:document.querySelector('[data-diag-summary]').textContent,status:document.querySelector('[data-diag-status]').textContent,start:!document.querySelector('[data-diag-start]').hidden})`);
    check(!result.hidden && result.start && result.status.startsWith("기록을 마쳤습니다"), "멈추면 설정에 기록 결과가 보인다");
    check(result.summary.includes("치즈 플래터 진단 요약") && result.summary.includes("문제 표시 1번") && result.summary.includes("따라잡기 1번(자동 1"), "요약에 표시·따라잡기가 나온다");
    check(/화면 모드: .*전체 화면/.test(result.summary), "요약에 화면 모드별 시청 시간이 나온다");
    const changed = result.summary.split("\n").filter((line) => line.startsWith("기본과 달리") || line.startsWith("그 밖의"));
    check(changed.length === 2 && /켠 설정: .*\(liveRewind\)/.test(changed[0]) && /사이드바 오른쪽 배치\(sidebarRight\)/.test(changed[0]) && /재생 속도[^,]*\(speedButton\)/.test(changed[0]) &&
      /끈 설정: .*\(liveSync\)/.test(changed[1]) && /\(playlist\)/.test(changed[1]) && !result.summary.includes("loungeNews"),
      `요약에 바꾼 설정을 켬·끔으로 나눠 적는다 (${changed.join(" / ")})`);
    await call("Browser.grantPermissions", { origin: `chrome-extension://${extId}`, permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });
    await call("Emulation.setFocusEmulationEnabled", { enabled: true }, settings.sessionId);
    await settings.ev(`document.querySelector('[data-diag-copy]').click();1`);
    await wait(500);
    check(await settings.ev(`(()=>{const b=document.querySelector('[data-diag-copy]');return b.classList.contains('is-copied')&&b.textContent.includes('복사됨')&&getComputedStyle(b.querySelector('.settings-diag-check')).display==='block'})()`), "설정의 요약 복사: 체크와 함께 '복사됨'으로 바뀐다");
    await wait(2200);
    check(await settings.ev(`(()=>{const b=document.querySelector('[data-diag-copy]');return !b.classList.contains('is-copied')&&b.textContent.includes('요약 복사')})()`), "잠시 뒤 '요약 복사'로 돌아온다");
    const saved = await settings.ev(`(async()=>{let blob=null;const orig=URL.createObjectURL;URL.createObjectURL=(b)=>{blob=b;return 'blob:fixture'};
      HTMLAnchorElement.prototype.click=function(){window.__download=this.download};
      document.querySelector('[data-diag-save]').click();URL.createObjectURL=orig;return {name:window.__download,text:await blob.text()}})()`);
    const exported = JSON.parse(saved.text);
    check(/^chzzk-platter-diagnostics-\d{8}-\d{6}\.json$/.test(saved.name) && exported.format === "cheese-platter-diagnostics", "파일 저장");
    check(!saved.text.includes(CHANNEL) && !/"salt"/.test(saved.text) && exported.records.find((r) => r.k === "nav").path === "/live/채널A", "파일에는 원래 ID·소금이 없고 채널은 '채널A'");
    await settings.ev(`document.querySelector('[data-diag-clear]').click();1`);
    check((await settings.ev(`document.querySelector('[data-diag-clear]').textContent`)).includes("정말"), "지우기는 한 번 더 눌러야 한다");
    await settings.ev(`document.querySelector('[data-diag-clear]').click();1`);
    await wait(800);
    // '영상 화면에서만 알약 보기'는 기록이 아니라 설정이라 남는다.
    const left = await store(`return (await chrome.storage.local.getKeys()).filter(k=>k.startsWith('cheeseDiag')&&k!=='cheeseDiagPillVideoOnly').length`);
    check(left === 0 && (await settings.ev(`document.querySelector('[data-diag-result-row]').hidden`)), "기록을 지우면 상태·기록이 모두 사라진다(알약 표시 설정은 남는다)");

    clearTimeout(deadline);
    close();
    console.log(`\n전부 통과 (${passed}개)`);
    process.exit(0);
  } catch (error) {
    console.error(error);
    close();
    process.exit(1);
  }
})();

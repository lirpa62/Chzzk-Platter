// 다시보기 플레이어의 재생 시간을 누르면 그 장면의 방송 시각으로 바뀌는 기능.
// 실제 확장을 헤드리스 Chrome 에 싣고 가짜 다시보기 화면에서 신뢰된 입력으로 누른다.
//
// ⚠ 확장은 격리 월드에서 video.currentTime 을 읽어, 페이지에서 속성을 덮어써도 보이지 않는다. 그래서 페이지에서
//   만든 무음 WAV 를 본 영상으로 틀어 실제로 옮긴다.
// 브라우저 시간대는 뉴욕으로 둔다(한국이면 시간대 세 가지가 모두 같게 보인다).
"use strict";
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const CHROME = process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const KEY = "cheeseVodPlayerTimeMode";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (ok, label) => {
  console.log(`  ${ok ? "PASS" : "FAIL"} ${label}`);
  if (!ok) failed += 1;
};

// 지어낸 방송: 1001 1부, 1002 2부(17시간 뒤), 2001 업로드(liveOpenDate 없음)
const OPEN_TEXT = "2026-12-10 10:00:00";
const OPEN = Date.parse("2026-12-10T10:00:00+09:00");
const START = { 1001: OPEN + 4000, 1002: OPEN + 61200 * 1000 + 4000 };
const detail = (no) => ({
  videoNo: no, videoTitle: "가짜 영상", videoType: no === 2001 ? "UPLOAD" : "REPLAY", publishDate: "2026-12-12 10:00:00",
  liveOpenDate: no === 2001 ? null : OPEN_TEXT, livePv: 777, duration: 61200,
  channel: { channelId: "0123456789abcdef0123456789abcdef", channelName: "가짜채널" }, nextVideo: null,
});
function clock(ms, timeZone) {
  const f = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone, year: "2-digit", month: "2-digit", day: "2-digit", hour: "numeric", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(ms)).map((p) => [p.type, p.value]));
  const h = Number(f.hour);
  const time = `${h < 12 ? "오전" : "오후"} ${h % 12 || 12}:${f.minute}:${f.second}`;
  return { time, full: `${f.year}.${f.month}.${f.day}. ${time}` };
}
const NY = (ms) => clock(ms, "America/New_York");
const KST = (ms) => clock(ms, "Asia/Seoul");

const PAGE = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>fake</title></head>
<body style="margin:0"><div id="layout-body"><section><div id="live_player_layout" class="chzzk_player" style="width:900px;height:506px"></div></section></div><script>
const wav=()=>{const rate=3000,sec=1200,n=rate*sec,b=new ArrayBuffer(44+n),d=new DataView(b),s=(o,t)=>[...t].forEach((c,i)=>d.setUint8(o+i,c.charCodeAt(0)));
s(0,"RIFF");d.setUint32(4,36+n,true);s(8,"WAVEfmt ");d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,rate,true);d.setUint32(28,rate,true);d.setUint16(32,1,true);d.setUint16(34,8,true);s(36,"data");d.setUint32(40,n,true);new Uint8Array(b,44).fill(128);return URL.createObjectURL(new Blob([b],{type:"audio/wav"}))};
const src=wav();
window.fmt=(t)=>{t=Math.round(t);const p=(n)=>String(n).padStart(2,"0");return p(Math.floor(t/60))+":"+p(t%60)};
window.TIMER='<div role="timer" class="pzp-vod-time pzp-pc-vod-time pzp-pc__vod-time" style="display:flex;color:#fff;font-size:12px"><span class="pzp-ui-text pzp-vod-time__current-time">00:00</span> <div class="pzp-vod-time__bar" style="opacity:.8">/</div> <span class="pzp-ui-text pzp-vod-time__duration" style="opacity:.8">20:00</span></div>';
window.log=[];
window.render=()=>{document.querySelector("#live_player_layout").innerHTML='<div tabindex="0" class="pzp-pc pzp-pc--controls pzp-pc--vod" style="position:relative;width:100%;height:100%;background:#333"><video class="webplayer-internal-video" muted style="width:100%;height:85%"></video><div class="pzp-pc__bottom-buttons" style="display:flex;justify-content:space-between"><div class="pzp-pc__bottom-buttons-left" style="display:flex;align-items:center"><button class="pzp-playback-switch">p</button>'+TIMER+'</div><div class="pzp-pc__bottom-buttons-right"><button class="pzp-setting-button">s</button></div></div></div>';
const root=document.querySelector(".pzp-pc"),v=root.querySelector("video");v.src=src;
v.addEventListener("timeupdate",()=>{const c=root.querySelector(".pzp-vod-time__current-time");if(c&&!window.adOn)c.textContent=fmt(v.currentTime)});
for(const t of ["pointerdown","mousedown","pointerup","mouseup","click","dblclick","keydown","keyup"])root.addEventListener(t,()=>log.push(t));};
window.seek=(t)=>new Promise((r)=>{const v=document.querySelector(".pzp-pc video.webplayer-internal-video");v.addEventListener("seeked",()=>setTimeout(r,120),{once:true});v.currentTime=t});
render();</script></body></html>`;

function api(u) {
  let m = u.pathname.match(/^\/service\/v\d+\/videos\/(\d+)$/);
  if (m) return { code: 200, content: detail(Number(m[1])) };
  m = u.pathname.match(/^\/service\/v1\/videos\/(\d+)\/chats$/);
  if (m) {
    const at = START[m[1]];
    return { code: 200, content: { nextPlayerMessageTime: null, previousVideoChats: [],
      videoChats: at ? [{ messageTime: at + 30000, playerMessageTime: 30000, content: "가짜 채팅" }] : [] } };
  }
  return {};
}

(async () => {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), "cheese-vod-clock-"));
  const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-pipe", "--enable-unsafe-extension-debugging", `--user-data-dir=${prof}`, "--no-first-run", "--window-size=1300,800"],
    { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"], env: { ...process.env, TZ: "America/New_York" } });
  const deadline = setTimeout(() => { console.error("시간 초과"); chrome.kill(); process.exit(1); }, 80000);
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
  async function open(url, fake) {
    const { targetId } = await call("Target.createTarget", { url: "about:blank", newWindow: true });
    const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
    const s = (method, params) => call(method, params, sessionId);
    await s("Emulation.setFocusEmulationEnabled", { enabled: true });
    if (fake) {
      await s("Fetch.enable", { patterns: [{ urlPattern: "http*" }] });
      handlers.push((m) => {
        if (m.method !== "Fetch.requestPaused" || m.sessionId !== sessionId) return;
        const { request, requestId, resourceType } = m.params;
        const u = new URL(request.url);
        const doc = resourceType === "Document" && u.hostname === "chzzk.naver.com";
        void s("Fetch.fulfillRequest", {
          requestId, responseCode: 200, body: Buffer.from(doc ? PAGE : JSON.stringify(api(u))).toString("base64"),
          responseHeaders: [{ name: "Content-Type", value: doc ? "text/html; charset=utf-8" : "application/json" },
            { name: "Access-Control-Allow-Origin", value: "https://chzzk.naver.com" }, { name: "Access-Control-Allow-Credentials", value: "true" }],
        }).catch(() => {});
      });
    }
    const isolated = [];
    handlers.push((m) => {
      const c = m.sessionId === sessionId && m.method === "Runtime.executionContextCreated" ? m.params.context : null;
      if (c?.auxData?.type === "isolated" && c.origin.startsWith("chrome-extension://")) isolated.push(c.id);
    });
    await s("Runtime.enable");
    await s("Page.navigate", { url });
    const ev = async (expression) => {
      const r = await s("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400));
      return r.result.value;
    };
    const until = async (expression, ms = 8000) => {
      for (const t = Date.now(); Date.now() - t < ms; await wait(60)) if (await ev(expression).catch(() => false)) return true;
      return false;
    };
    const mouse = (type, x, y, extra = {}) => s("Input.dispatchMouseEvent",
      { type, x, y, button: type === "mouseMoved" ? "none" : "left", clickCount: type === "mouseMoved" ? 0 : 1, ...extra });
    const click = async (x, y, count = 1) => {
      await mouse("mouseMoved", x, y);
      for (let n = 1; n <= count; n += 1) {
        await mouse("mousePressed", x, y, { clickCount: n });
        await mouse("mouseReleased", x, y, { clickCount: n });
      }
      await wait(80);
    };
    const press = async (key, code, vk, text) => {
      await s("Input.dispatchKeyEvent", { type: "keyDown", key, code, windowsVirtualKeyCode: vk, text });
      await s("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: vk });
      await wait(80);
    };
    const state = () => ev(`(()=>{const t=document.querySelector(".pzp-pc__vod-time"),b=t.querySelector(".cheese-vod-clock"),r=t.getBoundingClientRect();
      const tip=b?.querySelector('[role="tooltip"]');
      return {button:!!b,count:document.querySelectorAll(".cheese-vod-clock").length,time:b?.querySelector(".cheese-vod-clock__time").textContent||"",
        native:[...t.children].filter((e)=>e!==b).map((e)=>getComputedStyle(e).display!=="none").join(),text:t.querySelector(".pzp-vod-time__current-time").textContent,
        pressed:b?.getAttribute("aria-pressed"),label:b?.getAttribute("aria-label"),cursor:b&&getComputedStyle(b).cursor,
        tip:tip&&getComputedStyle(tip).display!=="none"?tip.textContent:"",focus:document.activeElement.className,x:r.x,y:r.y+r.height/2,w:r.width}})()`);
    // 확장이 본 영상에 건 timeupdate·seeking 리스너 수. ⚠ 묻는 월드의 리스너만 나오므로 격리 월드에서 묻는다.
    const listeners = async () => {
      const { result } = await s("Runtime.evaluate", { contextId: isolated.at(-1), expression: `document.querySelector("video.webplayer-internal-video")` });
      const r = await s("DOMDebugger.getEventListeners", { objectId: result.objectId });
      return r.listeners.filter((l) => l.type === "timeupdate" || l.type === "seeking").length;
    };
    return { ev, until, mouse, click, press, state, listeners };
  }
  const HAS = `!!document.querySelector(".cheese-vod-clock")`;
  const at = (no, sec) => START[no] + sec * 1000;
  try {
    const { id: ext } = await call("Extensions.loadUnpacked", { path: ROOT });
    const settings = await open(`chrome-extension://${ext}/settings.html?view=tab`);
    await settings.until("!!globalThis.chrome?.storage?.local");
    const store = async (value) => { await settings.ev(`chrome.storage.local.set(${JSON.stringify(value)})`); await wait(250); };
    const saved = () => settings.ev(`chrome.storage.local.get("${KEY}").then((d)=>d.${KEY}??null)`);

    const p = await open("https://chzzk.naver.com/video/1001", true);
    check(await p.until(HAS, 15000), "다시보기: 시작 시각을 알면 누를 수 있다");
    await p.ev("seek(83)");
    let s = await p.state();
    check(s.native === "true,true,true" && !s.time && s.pressed === "false" && s.cursor === "pointer" && await saved() === null,
      "처음에는 재생 시간 그대로다");
    const idle = await p.listeners();

    // 누름
    await p.mouse("mouseMoved", s.x + 10, s.y);
    await wait(100);
    s = await p.state();
    check(s.tip === `방송 시각 ${NY(at(1001, 83)).full}\n재생 시간 01:23 / 20:00\n누르면 방송 시각으로 바뀝니다`, `말풍선: ${JSON.stringify(s.tip)}`);
    const width = s.w;
    await p.ev("log.length=0");
    await p.click(s.x + s.w - 3, s.y);
    s = await p.state();
    check(s.time === NY(at(1001, 83)).time && s.native === "false,false,false" && s.pressed === "true", `누르면 방송 시각만 보인다(${s.time})`);
    check(s.tip.endsWith("누르면 재생 시간으로 바뀝니다"), "말풍선이 바뀔 상태를 바로 고쳐 쓴다");
    check(s.w >= width - 1, `폭이 줄지 않아 옆이 밀리지 않는다(${width} → ${s.w})`);
    check(await saved() === "clock", "고른 상태를 저장한다");
    check(/pzp-pc/.test(s.focus), "마우스로 누르면 초점은 플레이어에 있다");
    await p.mouse("mouseMoved", 400, 100);
    await wait(100);
    check(await p.listeners() === idle + 2, "방송 시각인 동안 timeupdate·seeking 을 듣는다");
    await p.ev("seek(200)");
    check((await p.state()).time === NY(at(1001, 200)).time, "재생 위치를 옮기면 따라간다");
    const writes = await p.ev(`(async()=>{let n=0;const o=new MutationObserver((m)=>{n+=m.length});o.observe(document.querySelector(".cheese-vod-clock"),{subtree:true,childList:true,characterData:true,attributes:true});
      const v=document.querySelector("video.webplayer-internal-video");for(let i=0;i<5;i++)v.dispatchEvent(new Event("timeupdate"));await new Promise((r)=>setTimeout(r,50));o.disconnect();return n})()`);
    check(writes === 0, "같은 초에는 다시 쓰지 않는다");
    await p.click(s.x + s.w - 3, s.y);
    await p.mouse("mouseMoved", 400, 100);
    await wait(100);
    s = await p.state();
    check(!s.time && s.native === "true,true,true" && await saved() === "time", "같은 자리를 다시 누르면 재생 시간으로 돌아온다");
    check(await p.listeners() === idle, "재생 시간이면 리스너를 푼다");
    await p.click(s.x + s.w - 3, s.y, 2);
    check(JSON.stringify(await p.ev("log")) === "[]", `누름·두 번 누름이 플레이어로 번지지 않는다(${await p.ev("log.join()")})`);
    await p.mouse("mouseMoved", 400, 100);
    await p.mouse("mousePressed", 400, 100);
    await p.mouse("mouseMoved", s.x + 10, s.y, { button: "left", buttons: 1 });
    await p.mouse("mouseReleased", s.x + 10, s.y);
    check(await p.ev(`log.includes("mouseup")&&log.includes("pointerup")`), "밖에서 끌다가 시간 위에서 놓으면 플레이어가 놓음을 받는다");

    // 키보드
    await p.mouse("mouseMoved", 400, 100);
    await p.ev(`document.querySelector(".pzp-playback-switch").focus()`);
    for (let i = 0; i < 25 && !/cheese-vod-clock/.test((await p.state()).focus); i += 1) await p.press("Tab", "Tab", 9);
    s = await p.state();
    check(/cheese-vod-clock/.test(s.focus) && !!s.tip && s.label === "방송 시각으로 보기", "탭 키로 초점이 오고 말풍선이 보인다");
    await p.ev("log.length=0");
    await p.press(" ", "Space", 32, " ");
    const afterSpace = await p.state();
    await p.press("Enter", "Enter", 13, "\r");
    const afterEnter = await p.state();
    check(afterSpace.pressed === "true" && !!afterSpace.time && afterEnter.pressed === "false", "Space·Enter 로 바꾼다");
    check(JSON.stringify(await p.ev("log")) === "[]", "Space·Enter 가 플레이어 단축키로 번지지 않는다");
    await p.press("k", "KeyK", 75, "k");
    check(await p.ev(`log.includes("keydown")`), "다른 키는 플레이어 단축키로 간다");
    await p.ev("document.activeElement.blur()");

    // 시간대
    await store({ [KEY]: "clock" });
    const ms = at(1001, 200);
    check((await p.state()).time === NY(ms).time, "이 컴퓨터 시간: 현지 시각");
    await store({ cheeseVodClockTimeZone: "kst" });
    check((await p.state()).time === `${KST(ms).time} KST`, "한국 시간: 플레이어에도 KST 를 붙인다");
    await store({ cheeseVodClockTimeZone: "both" });
    s = await p.state();
    await p.mouse("mouseMoved", s.x + 10, s.y);
    await wait(100);
    s = await p.state();
    check(s.time === NY(ms).time && s.tip.split("\n")[0] === `방송 시각 ${NY(ms).full}` && s.tip.split("\n")[1].startsWith("KST ") && s.tip.includes(KST(ms).time),
      `둘 다: 플레이어는 현지, 말풍선에 KST(${JSON.stringify(s.tip)})`);
    await p.mouse("mouseMoved", 400, 100);
    await store({ cheeseVodClockTimeZone: "local" });

    // 다시 그려짐
    await p.ev(`document.querySelector(".cheese-vod-clock").remove()`);
    await wait(100);
    s = await p.state();
    check(s.count === 1 && s.time === NY(ms).time, "버튼만 사라지면 다시 붙인다");
    await p.ev(`document.querySelector(".pzp-pc__vod-time").outerHTML=TIMER`);
    await wait(100);
    s = await p.state();
    check(s.count === 1 && s.time === NY(ms).time && s.native === "false,false,false", "시간 요소를 새로 그려도 다시 붙인다");

    // 광고: 본 영상 요소의 시간이 흘러도 치지직이 쓴 재생 시간으로 낸다
    await p.ev(`(()=>{window.adOn=true;document.querySelector(".pzp-vod-time__current-time").textContent="03:20";
      const ad=document.createElement("div");ad.className="ad_info_area";ad.textContent="광고";ad.style.cssText="position:absolute;top:0;width:90px;height:30px";document.querySelector(".pzp-pc").append(ad)})()`);
    await p.ev("seek(15)");
    check((await p.state()).time === NY(at(1001, 200)).time, "광고 중에는 광고 영상의 시간으로 계산하지 않는다");
    await p.ev(`(()=>{window.adOn=false;document.querySelector(".ad_info_area").remove()})()`);
    await p.ev("seek(210)");
    check((await p.state()).time === NY(at(1001, 210)).time, "광고가 끝나면 재생 위치를 다시 따른다");

    // 끔
    await store({ cheeseFeatureHidden: { vodPlayerClock: true } });
    s = await p.state();
    check(!s.button && s.native === "true,true,true" && await p.listeners() === idle, "끄면 원래 시간만 보이고 누를 수 없다");
    await store({ cheeseFeatureHidden: { vodPlayerClock: false } });
    check((await p.state()).time === NY(at(1001, 210)).time, "다시 켜면 고른 상태로 돌아온다");

    // 영상 전환: 1부 → 2부 → 업로드 → 라이브
    const go = (to) => p.ev(`(()=>{history.pushState({},"","${to}");render()})()`);
    await go("/video/1002");
    check(await p.until(`document.querySelector(".cheese-vod-clock__time")?.textContent==="${NY(START[1002]).time}"`), "영상을 옮기면 그 영상의 시작 시각(2부)으로 바뀐다");
    await p.ev("seek(60)");
    check((await p.state()).time === NY(at(1002, 60)).time, "옮긴 영상의 재생 위치를 따른다");
    await go("/video/2001");
    await wait(1500);
    s = await p.state();
    check(!s.button && s.native === "true,true,true" && await p.listeners() === idle, "업로드 영상은 재생 시간 그대로이고 누를 수 없다");
    await go("/live/0123456789abcdef0123456789abcdef");
    await wait(1200);
    check(!(await p.state()).button, "라이브에는 붙이지 않는다");

    // 복원·프레임
    const second = await open("https://chzzk.naver.com/video/1002", true);
    check(await second.until(`document.querySelector(".cheese-vod-clock__time")?.textContent==="${NY(START[1002]).time}"`, 15000), "저장한 상태로 다음 다시보기(2부)가 열린다");
    for (const [query, name] of [["cheesePopup=1", "팝업 플레이어"], ["cheeseMulti=1&cheeseMultiChannelId=video:1001", "멀티뷰 칸"]]) {
      await second.ev(`(()=>{document.querySelector("#frame")?.remove();const f=document.createElement("iframe");f.id="frame";f.style.cssText="width:900px;height:600px";f.src="/video/1001?${query}";document.body.append(f)})()`);
      // 확장이 프레임 안에서 돌고 있는지(그래야 '없음'이 뜻이 있다)는 스크린샷 버튼 등 우리 요소로 본다.
      const ran = await second.until(`!!document.querySelector("#frame").contentDocument?.querySelector(".pzp-pc [class*='cheese-']")`, 10000);
      await wait(1200);
      check(ran && !(await second.ev(`!!document.querySelector("#frame").contentDocument.querySelector(".cheese-vod-clock")`)), `${name}에는 붙이지 않는다`);
    }
  } finally {
    clearTimeout(deadline);
    chrome.kill();
    await wait(200);
    try { fs.rmSync(prof, { recursive: true, force: true }); } catch {}
  }

  // 설정
  const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
  const html = read("settings.html");
  const settingsJs = read("src/settings.js");
  const row = html.match(/<li class="settings-item" data-new-feature="vod-player-clock">[\s\S]*?<\/li>/)?.[0] || "";
  check(/data-settings-search-aliases="[^"]+"/.test(row) && /data-feature="vodPlayerClock"\s+data-feature-inverted/.test(row) && !/기본\s*(켬|끔|켜짐|꺼짐)/.test(row),
    "설정: 스위치·NEW·검색어");
  check(/data-vod-clock-time-zone\s+data-settings-lock-unless='\[data-feature="vodPlayerClock"\]'/.test(html), "설정: 이 기능만 켜도 표시 시간대를 고를 수 있다");
  check((settingsJs.match(/"cheeseVodPlayerTimeMode"/g) || []).length === 2, "설정: 내보내기 목록과 값 검사에 저장 키가 있다");

  console.log(failed ? `\n${failed}개 실패` : "\n전부 통과");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

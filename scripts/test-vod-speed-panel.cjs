// 다시보기 재생 속도: 0.05 단위 패널·휠 단위·프리셋 이동·속도 기억.
// 실제 마우스 입력(헤드리스 Chrome)으로 확인한다.
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { mkdtempSync, readFileSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const mixer = readFileSync(path.join(ROOT, "src/audioMixer.js"), "utf8");
const content = readFileSync(path.join(ROOT, "src/content.js"), "utf8");
const css = readFileSync(path.join(ROOT, "src/audioMixer.css"), "utf8");
const settingsHtml = readFileSync(path.join(ROOT, "settings.html"), "utf8");
const settingsJs = readFileSync(path.join(ROOT, "src/settings.js"), "utf8");
const sliceFn = (name) => {
  const at = mixer.indexOf(`\n  function ${name}(`);
  assert.ok(at >= 0, `${name} 를 찾지 못했다`);
  return mixer.slice(at, mixer.indexOf("\n  }\n", at) + 4);
};
const sliceConst = (name) => {
  const m = new RegExp(` {2}const ${name} =[\\s\\S]*?;\\n`).exec(mixer);
  assert.ok(m, `${name} 를 찾지 못했다`);
  return m[0];
};
let failed = 0;
const check = (ok, name) => {
  console.log(`  ${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) failed += 1;
};

check(/\["\[data-vod-speed-remember\]", "cheeseVodSpeedRemember", false\]/.test(settingsJs), "설정: 속도 기억은 기본 꺼짐");
check(/data-vod-speed-wheel-step-value="preset"[^>]*aria-checked="true"/.test(settingsHtml), "설정: 휠 단위 기본은 치지직 단계");
check(/vodSpeedRemember: vodSpeedRemember && !IS_MULTIVIEW_FRAME/.test(content), "멀티뷰 칸에는 기억한 속도를 적용하지 않는다");
check(/\["\[data-vod-speed-panel\]", "cheeseVodSpeedPanel", true\]/.test(settingsJs), "설정: 호버 패널은 기본 켜짐");
check(/현재 배속을 표시하는 버튼을\s+추가합니다\(기본 꺼짐\)/.test(settingsHtml), "설정: 재생 속도 버튼 기본값 문구가 코드와 같다");
check(/if \(!on && speedControlHovered\) return;/.test(mixer), "말풍선 시간이 끝나도 버튼 위에 있으면 컨트롤 바를 놓지 않는다");

const FUNCTIONS = ["setPlaybackRate", "currentPlaybackRate", "normalizeVodSpeedRate", "applyPlaybackSpeed", "adoptNativeSpeedKey", "nextPresetSpeed", "nextFineSpeed",
  "stepPlaybackSpeed", "stepPlaybackSpeedFine", "resetPlaybackSpeed", "cyclePlaybackSpeed", "onSpeedWheel", "createSpeedPanel",
  "positionSpeedPanel", "isSpeedAdVisible", "speedTargetVideo", "applyRememberedSpeed", "watchSpeedVideos", "createSpeedButton", "syncSpeedButton", "ensureSpeedButton", "removeSpeedButton"];

(async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "cheese-vod-speed-"));
  const browser = spawn(process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    ["--headless=new", "--disable-gpu", "--no-first-run", "--remote-debugging-pipe", `--user-data-dir=${dir}`],
    { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
  let buf = "", seq = 0;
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
    const n = ++seq;
    pending.set(n, { resolve, reject });
    browser.stdio[3].write(JSON.stringify({ id: n, method, params, sessionId }) + "\0");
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
    await call("Emulation.setDeviceMetricsOverride", { width: 900, height: 500, deviceScaleFactor: 1, mobile: false }, sessionId);
    await ev(`(() => {
      const s = document.createElement('style'); s.textContent = ${JSON.stringify(css)} + '.pzp-button{width:36px;height:36px;padding:0;border:0;background:#333;color:#fff}'; document.head.append(s);
      document.body.style.margin = '0';
      document.body.innerHTML = '<div class="pzp-pc" id="p" style="position:relative;width:800px;height:450px;background:#000"><video style="width:100%;height:100%"></video><div id="c" style="position:absolute;bottom:8px;right:18px;display:flex"></div></div>';
      window.__msgs = [];
      window.addEventListener('message', (e) => { if (e.data?.source === 'cheese-vod-speed') window.__msgs.push(e.data); });
      ${sliceConst("SPEED_BUTTON_CLASS")}${sliceConst("SPEED_CONTROL_CLASS")}${sliceConst("SPEED_STEPS")}${sliceConst("SPEED_DEFAULT")}
      ${sliceConst("SPEED_REAPPLY_WINDOW_MS")}${sliceConst("SPEED_AD_MARKER_SEL")}${sliceConst("speedWatchedVideos")}${sliceConst("SPEED_FINE_STEP")}${sliceConst("SPEED_MIN")}${sliceConst("SPEED_MAX")}${sliceConst("roundSpeed")}${sliceConst("formatSpeed")}
      let vodSpeedPanel = true, speedControlHovered = false, vodSpeedNativeKeyUntil = 0;
      window.nativeKey = () => { vodSpeedNativeKeyUntil = performance.now() + 400; };
      window.__keep = [];
      const keepControlsAlive = (on) => window.__keep.push(on);
      let vodSpeedWheelStep = "preset", vodSpeedRemember = false, vodSpeedRate = null, vodSpeedAppliedVideo = null, vodSpeedAppliedPath = "";
      const BRIDGE_ORIGIN = "*", SCREENSHOT_BUTTON_CLASS = "x-shot";
      window.__diag = [];
      const diagEvent = (kind, data) => window.__diag.push({ kind, ...data });
      const syncCatchUp = null;
      const featureFlags = { speedButton: false };
      const findPlayer = () => document.getElementById('p');
      const findVideo = () => document.querySelector('#p video');
      const findCorePlayer = () => null;
      const isVodSeekPage = () => true;
      const sideControls = () => document.getElementById('c');
      const insertAnchorFor = (controls, kind, anchor) => anchor;
      ${FUNCTIONS.map(sliceFn).join("\n")}
      window.ensure = ensureSpeedButton;
      window.setWheel = (v) => { vodSpeedWheelStep = v; };
      window.setPanel = (v) => { vodSpeedPanel = v; syncSpeedButton(); };
      window.setRemember = (on, rate) => { vodSpeedRemember = on; vodSpeedRate = rate; };
      window.getRemembered = () => vodSpeedRate;
      window.next = { nextPresetSpeed, nextFineSpeed, formatSpeed };
      ensureSpeedButton();
      return 1;
    })()`);
    const v = (expr) => ev(`(() => { const video = document.querySelector('#p video'); return ${expr}; })()`);
    const rate = () => v(`Math.round(video.playbackRate * 1000) / 1000`);
    const setRate = (r) => ev(`document.querySelector('#p video').playbackRate = ${r}; ensure(); 1`);
    const label = () => ev(`document.querySelector('.cheese-speed-label').textContent`);

    console.log("단계 계산");
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    check(same(await ev(`[1.15, 1, 2, 0.25].map((r) => next.nextPresetSpeed(r, 1))`), [1.25, 1.25, 2, 0.5]), "치지직 단계 위로: 1.15 는 1.5 로 건너뛰지 않고 1.25 로 간다");
    check(same(await ev(`[1.15, 1, 0.25].map((r) => next.nextPresetSpeed(r, -1))`), [1, 0.75, 0.25]), "치지직 단계 아래로");
    check(same(await ev(`[1, 1.1, 1.12, 2, 0.25].map((r) => next.nextFineSpeed(r, 1))`), [1.05, 1.15, 1.15, 2, 0.3]), "0.05 위로: 칸 사이 값은 다음 칸으로, 2배에서 멈춘다");
    check(same(await ev(`[1, 1.12, 0.25, 2].map((r) => next.nextFineSpeed(r, -1))`), [0.95, 1.1, 0.25, 1.95]), "0.05 아래로: 0.25배에서 멈춘다");
    check(same(await ev(`[1, 1.1, 1.15000001, 1.25].map(next.formatSpeed)`), ["1x", "1.1x", "1.15x", "1.25x"]), "표시에 소수 오차가 없다");

    console.log("호버 패널");
    const box = await ev(`(() => { const r = document.querySelector('.cheese-speed-button').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    const move = async (x, y) => { await call("Input.dispatchMouseEvent", { type: "mouseMoved", x, y }, sessionId); await sleep(40); };
    const click = async (x, y, button = "left") => {
      await call("Input.dispatchMouseEvent", { type: "mouseMoved", x, y }, sessionId);
      await call("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button, buttons: button === "left" ? 1 : 2, clickCount: 1 }, sessionId);
      await call("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button, clickCount: 1 }, sessionId);
      await sleep(40);
    };
    const panelShown = () => ev(`getComputedStyle(document.querySelector('.cheese-speed-panel')).display !== 'none'`);
    check(await panelShown() === false, "평소에는 패널이 없다");
    await move(box.x, box.y);
    check(await panelShown() === true, "버튼에 올리면 패널이 나온다");
    check(same(await ev(`window.__keep`), [true]), "버튼 위에 있는 동안 컨트롤 바를 붙잡는다");
    check(await ev(`getComputedStyle(document.querySelector('.cheese-speed-button .pzp-button__tooltip')).display`) === "none", "패널이 있는 동안 툴팁은 숨긴다");
    const fine = async (d) => ev(`(() => { const r = document.querySelector('[data-speed-fine="${d}"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    const inPlayer = await ev(`(() => { const a = document.querySelector('.cheese-speed-panel-box').getBoundingClientRect(), p = document.getElementById('p').getBoundingClientRect(); return a.left >= p.left && a.right <= p.right; })()`);
    check(inPlayer, "오른쪽 끝 버튼에서도 패널이 플레이어 안에 있다");
    const plus = await fine(1);
    await move((box.x + plus.x) / 2, (box.y + plus.y) / 2);
    check(await panelShown() === true, "버튼에서 패널로 옮기는 동안 닫히지 않는다");
    await click(plus.x, plus.y);
    check(await rate() === 1.05 && await label() === "1.05x", "+ 를 누르면 1.05배가 된다");
    check(await ev(`document.querySelector('.cheese-speed-panel-value').textContent`) === "1.05x", "패널 값도 바뀐다");
    await click(plus.x, plus.y);
    await click(plus.x, plus.y);
    check(await rate() === 1.15 && await label() === "1.15x", "더 누르면 1.15배다(소수 오차 없음)");
    const minus = await fine(-1);
    await click(minus.x, minus.y);
    check(await rate() === 1.1, "− 를 누르면 0.05배 내려간다");
    await click(minus.x, minus.y, "right");
    check(await rate() === 1, "패널에서 우클릭하면 1배로 돌아온다");
    await move(5, 5);
    check(await panelShown() === false, "− / + 를 누른 뒤에도 벗어나면 패널이 닫힌다");
    check((await ev(`window.__keep`)).at(-1) === false, "벗어나면 컨트롤 바를 놓는다");

    console.log("패널 끄기");
    await ev(`setPanel(false); 1`);
    await move(box.x, box.y);
    check(await panelShown() === false, "옵션을 끄면 패널이 나오지 않는다");
    check(await ev(`getComputedStyle(document.querySelector('.cheese-speed-button .pzp-button__tooltip')).display`) !== "none", "그때는 툴팁이 그대로 보인다");
    check((await ev(`window.__keep`)).at(-1) === true, "패널을 꺼도 컨트롤 바는 붙잡는다");
    await move(5, 5);
    await ev(`setPanel(true); 1`);

    console.log("끝 값");
    await setRate(2);
    check(await ev(`document.querySelector('[data-speed-fine="1"]').disabled`) === true, "2배에서는 + 가 잠긴다");
    await setRate(0.25);
    check(await ev(`document.querySelector('[data-speed-fine="-1"]').disabled`) === true, "0.25배에서는 − 가 잠긴다");

    console.log("버튼·휠");
    await setRate(1.15);
    await click(box.x, box.y);
    check(await rate() === 1.25, "1.15배에서 클릭하면 1.25배로 간다");
    await setRate(2);
    await click(box.x, box.y);
    check(await rate() === 0.25, "2배에서 클릭하면 처음으로 돌아간다");
    await setRate(1);
    await call("Input.dispatchMouseEvent", { type: "mouseWheel", x: box.x, y: box.y, deltaX: 0, deltaY: -100 }, sessionId);
    await sleep(40);
    check(await rate() === 1.25, "휠 기본은 치지직 단계다");
    await ev(`setWheel('fine'); 1`);
    await call("Input.dispatchMouseEvent", { type: "mouseWheel", x: box.x, y: box.y, deltaX: 0, deltaY: 100 }, sessionId);
    await sleep(40);
    check(await rate() === 1.2, "휠 단위를 0.05 로 바꾸면 0.05배씩 움직인다");
    await click(box.x, box.y, "right");
    check(await rate() === 1, "버튼 우클릭은 그대로 1배 복귀다");
    await ev(`setWheel('preset'); 1`);

    console.log("속도 기억");
    await ev(`window.__msgs.length = 0; 1`);
    await click(box.x, box.y);
    await sleep(20);
    check(await ev(`window.__msgs.length`) === 0, "기억을 끄면 저장하지 않는다");
    await setRate(1);
    await ev(`setRemember(true, null); 1`);
    await click(box.x, box.y);
    await sleep(20);
    check(same(await ev(`window.__msgs.map((m) => m.rate)`), [1.25]) && await ev(`getRemembered()`) === 1.25, "기억을 켜면 고른 속도를 저장한다");
    const swapVideo = (ready) => ev(`(() => {
      const old = document.querySelector('#p video');
      const next = document.createElement('video');
      Object.defineProperty(next, 'readyState', { configurable: true, get: () => window.__ready });
      next.style.cssText = 'width:100%;height:100%';
      window.__ready = ${ready};
      document.querySelectorAll('#p video').forEach((v) => { if (v !== old) v.remove(); });
      old.replaceWith(next);
      ensure();
      return 1;
    })()`);
    await swapVideo(0);
    check(await rate() === 1, "영상이 준비되기 전에는 적용하지 않는다");
    await ev(`window.__ready = 1; document.querySelector('#p video').dispatchEvent(new Event('loadedmetadata')); 1`);
    check(await rate() === 1.25, "영상을 불러오면(틱이 없어도) 기억한 속도를 적용한다");
    check(await label() === "1.25x", "버튼 표시도 맞춘다");
    check(same(await ev(`window.__diag.slice(-2).map((d) => d.kind + ":" + d.source + ":" + d.rate)`), ["vod-speed:control:1.25", "vod-speed:remember:1.25"]),
      "문제 진단에 확장 속도 조절·속도 기억 적용을 알린다");
    await ev(`document.querySelector('#p video').playbackRate = 1; 1`);
    await sleep(40);
    check(await rate() === 1.25, "치지직이 곧바로 1로 되돌리면 다시 맞춘다(실측)");
    await ev(`(() => { const v = document.querySelector('#p video'); v.playbackRate = 1.5; return 1; })()`);
    await sleep(40);
    check(await rate() === 1.25, "잠시 동안은 되돌림으로 본다");
    await ev(`window.__msgs.length = 0; nativeKey(); document.querySelector('#p video').playbackRate = 1.5; 1`);
    await sleep(40);
    check(await rate() === 1.5 && await ev(`getRemembered()`) === 1.5 && same(await ev(`window.__msgs.map((m) => m.rate)`), [1.5]),
      "치지직 단축키(Shift + > <)로 바꾼 속도는 되돌리지 않고 기억한다");
    await ev(`nativeKey(); document.querySelector('#p video').playbackRate = 1.25; 1`);
    await sleep(40);
    check(await rate() === 1.25 && await ev(`getRemembered()`) === 1.25, "이어서 눌러도 따라간다");
    await sleep(450); // 단축키로 볼 시간이 지난 뒤
    await ev(`(() => { const v = document.querySelector('#p video'); const now = performance.now.bind(performance); performance.now = () => now() + 4000; v.playbackRate = 1.5; return 1; })()`);
    await sleep(40);
    check(await rate() === 1.5, "그 뒤에는 치지직 메뉴로 바꾼 속도를 덮어쓰지 않는다");
    check(await label() === "1.5x", "치지직 메뉴로 바꾼 속도도 버튼에 바로 보인다");
    await ev(`delete performance.now; 1`);

    console.log("영상이 여러 개일 때(실측: 페이지를 옮기면 빈 영상이 함께 생긴다)");
    const twoVideos = (firstReady, secondReady, firstRate = 1) => ev(`(() => {
      const make = (ready) => { const v = document.createElement('video'); v.style.cssText = 'width:100%;height:100%'; Object.defineProperty(v, 'readyState', { configurable: true, get: () => ready }); return v; };
      const p = document.getElementById('p');
      p.querySelectorAll('video').forEach((v) => v.remove());
      const first = make(${firstReady}), second = make(${secondReady});
      first.playbackRate = ${firstRate};
      p.prepend(first, second);
      window.__first = first; window.__second = second;
      ensure();
      return 1;
    })()`);
    await twoVideos(0, 4);
    check(await ev(`__second.playbackRate`) === 1.25, "첫 영상이 비어 있어도 불러온 영상에 적용한다");
    check(await ev(`__first.playbackRate`) === 1, "빈 영상은 건드리지 않는다");
    await twoVideos(4, 4);
    check(await ev(`__first.playbackRate + __second.playbackRate`) === 2.25, "한 영상에만 적용한다");

    console.log("광고");
    await ev(`(() => { const ad = document.createElement('div'); ad.className = 'pzp-ad-click-through-button'; ad.id = 'ad'; ad.style.cssText = 'position:absolute;width:50px;height:20px'; document.getElementById('p').append(ad); return 1; })()`);
    await twoVideos(4, 0);
    check(await ev(`__first.playbackRate`) === 1, "광고가 화면에 있으면 적용하지 않는다");
    await ev(`document.getElementById('ad').style.display = 'none'; __first.dispatchEvent(new Event('playing')); 1`);
    check(await ev(`__first.playbackRate`) === 1.25, "광고 표시가 사라진 뒤 재생되면 적용한다");
    await ev(`document.getElementById('ad').style.display = ''; __first.playbackRate = 1; 1`);
    await sleep(40);
    check(await ev(`__first.playbackRate`) === 1, "광고 중에는 되돌림도 다시 맞추지 않는다");
    await ev(`document.getElementById('ad').remove(); 1`);
    await twoVideos(4, 0, 0);
    await sleep(40);
    check(await ev(`__first.playbackRate`) === 0, "속도 0(치지직이 붙잡아 둔 상태)에서는 건드리지 않는다");
    await ev(`__first.playbackRate = 1; 1`);
    await sleep(40);
    check(await ev(`__first.playbackRate`) === 1.25, "속도 0 이 풀리면 적용한다");
    await ev(`setRemember(false, 1.25); 1`);
    await swapVideo(1);
    check(await rate() === 1, "기억을 끄면 다음 영상에 적용하지 않는다");
    await ev(`setRemember(true, null); 1`);
    await swapVideo(1);
    check(await rate() === 1, "기억한 속도가 없으면 적용하지 않는다");
  } finally {
    browser.kill();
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

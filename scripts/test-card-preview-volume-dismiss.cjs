// 치지직 카드 미리보기 음량 컨트롤: 조작한 뒤 잠시 있다가 치우고, 눌러서 생긴 초점 때문에 펼쳐진 채 남지 않는다.
// 실제 마우스 입력(헤드리스 Chrome)으로 확인한다.
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { mkdtempSync, readFileSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const content = readFileSync(path.join(ROOT, "src/content.js"), "utf8");
const css = readFileSync(path.join(ROOT, "src/content.css"), "utf8");
const sliceFn = (name) => {
  const at = content.indexOf(`\n  function ${name}(`);
  assert.ok(at >= 0, `${name} 를 찾지 못했다`);
  return content.slice(at, content.indexOf("\n  }\n", at) + 4);
};
let failed = 0;
const check = (ok, name) => {
  console.log(`  ${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) failed += 1;
};
const FUNCTIONS = ["settleCardPreviewVolumeControl", "setCardPreviewVolumeControlDismissed", "removeCardPreviewVolumeControl",
  "syncCardPreviewVolumeControl", "bindCardPreviewVolumeVideo", "resolveCardPreviewVolumeVideo", "mountCardPreviewVolumeControl"];

(async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "cheese-card-volume-"));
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
    await ev(`(() => {
      const s = document.createElement('style'); s.textContent = ${JSON.stringify(css)}; document.head.append(s);
      document.body.style.margin = '0';
      document.body.innerHTML = '<article id="card" style="width:400px"><a href="/live/x" style="display:block"><div class="_player_x" style="position:relative;width:400px;height:225px;background:#222"><video class="webplayer-internal-video" muted></video></div></a></article>';
      ${FUNCTIONS.map(sliceFn).join("\n")}
      ${content.match(/ {2}const CARD_PREVIEW_VOLUME_CONTROL_CLASS =[\s\S]*?;\n/)[0]}
      const CARD_PREVIEW_VOLUME_DISMISS_DELAY_MS = 1000, CARD_PREVIEW_VOLUME_REVEAL_MOVE_PX = 16;
      let cardPreviewVolumeDismissTimer = 0, cardPreviewVolumeRevealFrom = null;
      let cardPreviewVolumeControl = null, cardPreviewVolumeVideo = null, cardPreviewVolumeHost = null, cardPreviewVolumeAnchor = null;
      let cardPreviewAudibleVideo = null;
      const cardPreviewDefaultVolume = 0.5;
      const CARD_PREVIEW_VIDEO_SEL = 'video.webplayer-internal-video';
      const CARD_PREVIEW_MUTED_ICON = '<svg width="18" height="18"></svg>', CARD_PREVIEW_VOLUME_ICON = '<svg width="18" height="18"></svg>';
      const isCardPreviewVideo = () => true;
      const markCardPreviewAudible = () => {};
      const preventCardPreviewAnchorDrag = () => {};
      const onCardPreviewVolumeChange = () => syncCardPreviewVolumeControl();
      ${content.match(/ {2}const CARD_PREVIEW_VOLUME_SYNC_EVENTS = \[[\s\S]*?\];\n/)[0]}
      // 실측: 치지직 video 는 처음에 muted=false 였다가 volumechange 없이 음소거된다.
      const startVideo = document.querySelector('video');
      startVideo.muted = false;
      window.__silentMute = () => Object.defineProperty(startVideo, 'muted', { configurable: true, get: () => true, set() {} });
      window.__realMute = () => { delete startVideo.muted; startVideo.muted = true; };
      window.__sync = () => { const b = document.querySelector('.cheese-card-preview-volume-control button'); return { shown: b.dataset.muted, muted: startVideo.muted }; };
      window.__removeControl = removeCardPreviewVolumeControl;
      window.__mount = () => mountCardPreviewVolumeControl(document.getElementById('card'), startVideo);
      mountCardPreviewVolumeControl(document.getElementById('card'), document.querySelector('video'));
      return 1;
    })()`);
    console.log("음소거 아이콘");
    check((await ev(`__sync()`)).shown === "false", "그릴 때 소리가 켜져 있으면 소리 아이콘이다");
    await ev(`__silentMute(); 1`);
    check((await ev(`__sync()`)).shown === "false", "이벤트 없이 음소거되면 그 순간에는 알 수 없다(실측 상황 재현)");
    for (const type of ["loadedmetadata", "loadeddata", "canplay", "playing"]) {
      await ev(`delete document.querySelector('video').muted; document.querySelector('video').muted = false; document.querySelector('video').dispatchEvent(new Event('volumechange')); 1`);
      await sleep(30);
      await ev(`__silentMute(); document.querySelector('video').dispatchEvent(new Event('${type}')); 1`);
      const after = await ev(`__sync()`);
      check(after.shown === "true" && after.muted === true, `${type} 때 음소거 아이콘으로 맞춘다`);
    }
    await ev(`delete document.querySelector('video').muted; document.querySelector('video').muted = false; document.querySelector('video').dispatchEvent(new Event('volumechange')); 1`);
    await sleep(30);
    await ev(`__removeControl(); document.querySelector('video').muted = false; __mount(); __silentMute(); 1`);
    check((await ev(`__sync()`)).shown === "false", "다시 그려도 이벤트 없는 음소거는 아직 모른다");
    const icon = await ev(`(() => { const r = document.querySelector('.cheese-card-preview-volume-control').getBoundingClientRect(); return { x: r.left + 17, y: r.top + 17 }; })()`);
    await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: icon.x, y: icon.y }, sessionId);
    await sleep(40);
    check((await ev(`__sync()`)).shown === "true", "컨트롤에 마우스를 올리면 맞춘다");
    await ev(`delete document.querySelector('video').muted; document.querySelector('video').muted = true; document.querySelector('video').dispatchEvent(new Event('volumechange')); 1`);
    await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: 400 }, sessionId);
    await sleep(40);

    console.log("치우기");
    const box = await ev(`(() => { const r = document.querySelector('.cheese-card-preview-volume-control button').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    const move = async (x, y) => { await call("Input.dispatchMouseEvent", { type: "mouseMoved", x, y }, sessionId); await sleep(30); };
    const click = async () => {
      await call("Input.dispatchMouseEvent", { type: "mousePressed", x: box.x, y: box.y, button: "left", buttons: 1, clickCount: 1 }, sessionId);
      await call("Input.dispatchMouseEvent", { type: "mouseReleased", x: box.x, y: box.y, button: "left", clickCount: 1 }, sessionId);
      await sleep(60);
    };
    const state = () => ev(`(() => {
      const c = document.querySelector('.cheese-card-preview-volume-control');
      return { dismissed: c.classList.contains('is-dismissed'), slider: c.querySelector('input').getBoundingClientRect().height, muted: document.querySelector('video').muted,
        focused: c.contains(document.activeElement), opacity: getComputedStyle(c.querySelector('button')).opacity };
    })()`);
    await move(box.x, box.y);
    await sleep(250);
    check((await state()).slider > 80, "컨트롤에 올리면 슬라이더가 펼쳐진다");
    await click();
    let now = await state();
    check(now.muted === false && !now.focused && !now.dismissed, `아이콘을 누르면 소리가 켜지고 초점이 남지 않으며 바로 사라지지 않는다 ${JSON.stringify(now)}`);
    await sleep(1150);
    now = await state();
    check(now.dismissed && now.opacity === "0", "마우스가 그 자리에 있어도 잠시 뒤 사라진다");
    await move(box.x + 2, box.y + 1);
    await move(box.x + 4, box.y + 2);
    check((await state()).dismissed, "손떨림 정도로는 다시 나타나지 않는다");
    await move(box.x - 8, box.y + 12);
    check(!(await state()).dismissed, "더 움직이면 다시 나타난다");
    await move(box.x, box.y);
    await sleep(250);
    await ev(`(() => { const s = document.querySelector('.cheese-card-preview-volume-control input'); s.focus(); s.value = '30'; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`);
    now = await state();
    check(!now.dismissed && Math.round(await ev(`document.querySelector('video').volume * 100`)) === 30, "슬라이더를 놓아도 바로 사라지지 않는다");
    await sleep(1150);
    check((await state()).dismissed, "슬라이더를 놓고 잠시 뒤 사라진다");
    await move(box.x - 150, box.y + 100);
    await move(box.x, box.y);
    check(!(await state()).dismissed, "벗어났다 다시 올리면 나타난다");
    await click();
    await move(box.x - 150, box.y + 100);
    await sleep(250);
    check((await state()).slider < 5, "누른 뒤 컨트롤을 벗어나면 슬라이더가 접힌다");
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

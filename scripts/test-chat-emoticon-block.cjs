// 채팅 이모티콘 차단(chatTimestamp.js, MAIN): 차단 목록에 있는 채팅 이모티콘만 숨긴다.
// 이미지마다 주소(쿼리 뗀 것)·alt 키를 Set 에서 찾아 data-cheese-emo-block 을 붙이고 CSS 규칙 하나로 숨긴다.
// ⚠ 예전에는 차단 항목마다 CSS 선택자 6개를 만들어 개수만큼 채팅이 무거워졌고, 그래서 300개로 막아 두었다(지금 5,000개).
// 이모티콘 주소·키는 지어낸 값이다.
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
// manifest 처럼 transparentNick.js(CheeseTransparentNick) 다음에 싣는다.
const SRC = ["transparentNick.js", "chatTimestamp.js"].map((file) => fs.readFileSync(path.join(ROOT, "src", file), "utf8")).join("\n;\n");
const CONTENT = fs.readFileSync(path.join(ROOT, "src", "content.js"), "utf8");
// 차단 목록 관리는 설정에서 채팅 차단 관리 페이지(chatBlock.js)로 옮겼다.
const BLOCK_PAGE = fs.readFileSync(path.join(ROOT, "src", "chatBlock.js"), "utf8");
const CHROME = process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const BASE = "https://example.invalid/emo/";

let fails = 0;
const ok = (cond, name) => {
  console.log(`  ${cond ? "PASS" : "FAIL"} ${name}`);
  if (!cond) fails += 1;
};

ok(/const CHAT_BLOCKED_EMOTICONS_MAX = 5000;/.test(CONTENT) && /const EMO_MAX = 5000;/.test(BLOCK_PAGE), "차단 상한은 content.js·chatBlock.js 모두 5,000개");

const page = `<!doctype html><html><head></head><body>
<aside id="aside-chatting"><div class="live_chatting_list_container__fake" role="log" id="log">
  <div class="live_chatting_list_item__fake"><span class="live_chatting_message_text__fake" id="m1">
    <img id="a" src="${BASE}a_01.gif?type=f60_60"><img id="b" src="${BASE}b_02.gif"><img id="c" alt="{:fake_key:}" src="${BASE}c_03.gif">
  </span></div>
</div>
<div class="emoji_picker_fake"><img id="pick" src="${BASE}a_01.gif"></div>
</aside></body></html>`;

const prof = fs.mkdtempSync(path.join(os.tmpdir(), "cheese-emo-"));
const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-pipe", `--user-data-dir=${prof}`, "--no-first-run", "--window-size=800,600"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
let buf = "";
let seq = 0;
const pending = new Map();
chrome.stdio[4].on("data", (chunk) => {
  buf += chunk;
  for (let end; (end = buf.indexOf("\0")) >= 0;) {
    const raw = buf.slice(0, end);
    buf = buf.slice(end + 1);
    if (!raw) continue;
    const msg = JSON.parse(raw);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? p.reject(Error(JSON.stringify(msg.error))) : p.resolve(msg.result);
    }
  }
});
const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const id = ++seq;
  pending.set(id, { resolve, reject });
  chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  try {
    const { targetId } = await call("Target.createTarget", { url: "about:blank" });
    const { sessionId: s } = await call("Target.attachToTarget", { targetId, flatten: true });
    const ev = async (expression) => {
      const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, s);
      if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails).slice(0, 400));
      return r.result.value;
    };
    await call("Page.navigate", { url: `data:text/html;charset=utf-8,${encodeURIComponent(page)}` }, s);
    await wait(500);
    // masterGate.js(ISOLATED)가 세우는 준비 표시를 대신 세운다.
    await ev(`(() => { document.documentElement.dataset.cheesePlatterMasterReady = '1'; const s = document.createElement('script'); s.textContent = ${JSON.stringify(SRC)}; document.head.append(s); return new Promise((r) => setTimeout(() => r(1), 100)); })()`);
    const send = (list, flags = {}) => ev(`(() => { window.postMessage({ source: 'cheese-feature-flags', flags: ${JSON.stringify(flags)}, chatBlockedEmoticons: ${JSON.stringify(list)} }, '*'); return new Promise((r) => setTimeout(() => r(1), 120)); })()`);
    const shown = (id) => ev(`getComputedStyle(document.getElementById('${id}')).display !== 'none'`);

    console.log("[숨김]");
    await send([`url:${BASE}a_01.gif`, "fake_key"]);
    ok(!(await shown("a")), "주소로 저장한 이모티콘은 쿼리가 붙어 있어도 숨긴다");
    ok(await shown("b"), "차단하지 않은 이모티콘은 그대로");
    ok(!(await shown("c")), "alt 키({:fake_key:})로 저장한 이모티콘도 숨긴다");
    ok(await shown("pick"), "채팅 밖(이모티콘 창 등)의 같은 그림은 숨기지 않는다");
    const css = await ev(`document.getElementById('cheese-chat-emoticon-block').textContent`);
    ok(css === "img[data-cheese-emo-block] { display: none !important; }", `숨김 규칙은 개수와 상관없이 하나(${css.length}자)`);

    console.log("[새 채팅·다시 쓰인 이미지]");
    await ev(`(() => { const row = document.createElement('div'); row.className = 'live_chatting_list_item__fake'; row.innerHTML = '<span class="live_chatting_message_text__fake"><img id="d" src="${BASE}a_01.gif?v=2"><img id="e" src="${BASE}e_05.gif"></span>'; document.getElementById('log').append(row); return 1; })()`);
    const firstFrame = await ev(`new Promise((r) => requestAnimationFrame(() => r(getComputedStyle(document.getElementById('d')).display)))`);
    ok(firstFrame === "none", `새로 들어온 채팅의 차단 이모티콘은 첫 프레임부터 숨는다(${firstFrame})`);
    ok(await shown("e"), "새 채팅의 다른 이모티콘은 그대로");
    await ev(`(() => { document.getElementById('d').src = '${BASE}e_05.gif'; document.getElementById('e').src = '${BASE}b_02.gif?x=1'; return 1; })()`);
    await wait(50);
    ok((await shown("d")) && (await shown("e")), "가상 목록이 이미지를 다른 그림으로 다시 쓰면 표시도 다시 맞춘다");
    await ev(`(() => { document.getElementById('e').src = '${BASE}a_01.gif'; return 1; })()`);
    await wait(50);
    ok(!(await shown("e")), "다시 쓴 이미지가 차단 그림이 되면 숨긴다");

    console.log("[목록 바꾸기·끄기]");
    await send([`url:${BASE}b_02.gif`]);
    ok((await shown("a")) && !(await shown("b")) && (await shown("c")), "목록을 바꾸면 떠 있는 이미지도 다시 맞춘다");
    await send([]);
    ok((await shown("b")) && !(await ev(`!!document.getElementById('cheese-chat-emoticon-block') || !!document.querySelector('[data-cheese-emo-block]')`)), "목록을 비우면 규칙·표시를 모두 걷는다");

    console.log("[부하: 차단 5,000개]");
    const many = Array.from({ length: 5000 }, (_, i) => `url:${BASE}z_${i}.gif`);
    many[4321] = `url:${BASE}a_01.gif`;
    await send(many);
    const ms = await ev(`(() => {
      const log = document.getElementById('log');
      const t0 = performance.now();
      for (let i = 0; i < 300; i += 1) {
        const row = document.createElement('div');
        row.className = 'live_chatting_list_item__fake';
        row.innerHTML = '<span class="live_chatting_message_text__fake">가짜 채팅 ' + i + ' <img src="${BASE}a_01.gif"><img src="${BASE}y_' + i + '.gif"><img src="${BASE}x_' + i + '.gif"></span>';
        log.append(row);
      }
      return new Promise((r) => requestAnimationFrame(() => { document.body.offsetHeight; r({ ms: Math.round(performance.now() - t0), hidden: log.querySelectorAll('img[data-cheese-emo-block]').length }); }));
    })()`);
    console.log(`  (채팅 300줄 · 이미지 900개 넣고 그리기까지 ${ms.ms}ms, 숨김 ${ms.hidden}개)`);
    ok(ms.hidden >= 300, "5,000개 목록에서도 차단 이모티콘을 숨긴다");
    ok(ms.ms < 400, `5,000개 목록에서도 채팅 300줄을 그리는 데 무겁지 않다(${ms.ms}ms)`);
  } catch (error) {
    console.log("  FAIL 예외", error.message);
    fails += 1;
  }
  chrome.kill();
  try { fs.rmSync(prof, { recursive: true, force: true }); } catch {}
  console.log(fails ? `${fails} FAIL` : "모두 통과");
  process.exit(fails ? 1 : 0);
})();

#!/usr/bin/env node
// 업데이트·설정 변경 안내 카드: 모양(색·위치), 문구, 남은 시간 멈춤, 새로고침을 눌렀을 때를 실제 브라우저에서 본다.
const { spawn } = require("node:child_process");
const { mkdtempSync, rmSync, readFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");

const read = (file) => readFileSync(join(__dirname, "..", file), "utf8");
const SRC = read("src/background.js");
const fn = SRC.match(/\nfunction showUpdateNotificationBanner\([\s\S]*?\n\}\n/)[0];
// 페이지에 주입되는 함수라 바깥 상수를 쓰면 실제로는 멈춘다. 새로고침만 세는 것으로 바꿔 그대로 돌린다.
const harness = `window.reloads = 0; window.show = ${fn.trim().replace("location.reload();", "window.reloads += 1;")};
  window.card = () => document.getElementById("cheese-search-ext-update-banner")?.shadowRoot.querySelector(".card");`;

const dir = mkdtempSync(join(tmpdir(), "cheese-update-notice-"));
const chrome = spawn(
  process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ["--headless=new", "--disable-gpu", "--no-first-run", "--remote-debugging-pipe", `--user-data-dir=${dir}`],
  { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] },
);
let buf = "";
let seq = 0;
const pending = new Map();
chrome.stdio[4].on("data", (chunk) => {
  buf += chunk;
  for (let end; (end = buf.indexOf("\0")) >= 0;) {
    const msg = JSON.parse(buf.slice(0, end));
    buf = buf.slice(end + 1);
    const job = pending.get(msg.id);
    if (!job) continue;
    pending.delete(msg.id);
    msg.error ? job.reject(Error(JSON.stringify(msg.error))) : job.resolve(msg.result);
  }
});
const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  pending.set(++seq, { resolve, reject });
  chrome.stdio[3].write(JSON.stringify({ id: seq, method, params, sessionId }) + "\0");
});
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

(async () => {
  let failed = 0;
  const ok = (condition, label) => {
    console.log(`${condition ? "  PASS" : "  FAIL"} ${label}`);
    if (!condition) failed += 1;
  };
  try {
    const { targetId } = await call("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
    const ev = async (expression) => {
      const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId);
      if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails));
      return r.result.value;
    };
    await call("Emulation.setDeviceMetricsOverride", { width: 1200, height: 800, deviceScaleFactor: 1, mobile: false }, sessionId);
    // 페이지 규칙이 섞이지 않는지 보려고 일부러 센 규칙을 넣는다.
    await ev(`document.open(); document.write("<style>button,span,div{color:red!important;font-size:40px!important}</style><body>"); document.close(); ${harness} true`);
    const show = (...args) => ev(`show(${args.map((a) => JSON.stringify(a)).join(",")}); true`);
    const info = () => ev(`(() => { const c = card(); if (!c) return null; const r = c.getBoundingClientRect(), s = getComputedStyle(c);
      return { cls: c.className, bg: s.backgroundColor, x: Math.round(r.x), y: Math.round(r.y), right: Math.round(r.right), bottom: Math.round(r.bottom), w: Math.round(r.width), mid: Math.round(r.x + r.width / 2),
        title: c.querySelector("strong").textContent, detail: c.querySelector(".text span").textContent, button: c.querySelector(".refresh").innerText.trim(),
        disabled: c.querySelector(".refresh").disabled, font: getComputedStyle(c.querySelector(".text span")).fontSize, line: !!c.querySelector(".left"), icon: !!c.querySelector("img"),
        close: c.querySelector(".close").getAttribute("aria-label") }; })()`);

    await show("1.70.0", "update", "fixed", "bottom-left", 3, "default", "");
    await sleep(450);
    let c = await info();
    ok(c.cls.includes("is-light") && c.bg === "rgb(255, 255, 255)", "기본: 밝은 페이지에서는 흰 카드");
    ok(c.title === "치즈 플래터 v1.70.0으로 업데이트했습니다" && c.close === "업데이트 안내 닫기", `문구(${c.title})`);
    ok(c.mid === 600 && c.y === 10 && !c.line, "상단 고정: 위쪽 가운데, 남은 시간 선 없음(토스트 위치 설정은 쓰지 않는다)");
    ok(c.font === "14px", "페이지의 글자 규칙이 섞이지 않는다");
    ok(!c.icon, "아이콘을 못 읽으면 빼고 보인다");

    await ev(`document.body.style.background = "#141517"; true`);
    await show("1.70.1", "update", "toast", "bottom-right", 5, "default", "data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=");
    await sleep(450);
    c = await info();
    ok(c.cls.includes("is-dark"), "기본: 어두운 페이지에서는 어두운 카드");
    ok(c.title.includes("v1.70.1로 "), "버전 끝 숫자에 맞는 조사");
    ok(c.right === 1180 && c.bottom === 780 && c.line, "토스트: 고른 자리(오른쪽 아래 20px)와 남은 시간 선");
    ok(await ev(`document.querySelectorAll("#cheese-search-ext-update-banner").length`) === 1, "앞 안내를 지우고 하나만 둔다");

    await show("1.70.0", "settings-import", "fixed", "", 3, "cheese", "");
    c = await info();
    ok(c.bg === "rgb(255, 210, 87)" && /설정을 불러왔습니다/.test(c.title) && c.close === "설정 변경 안내 닫기", "치즈색과 설정 불러오기 문구");
    await show("1.70.0", "master-disabled", "fixed", "", 3, "mint", "");
    c = await info();
    ok(c.bg === "rgb(77, 240, 180)" && /사용을 중지했습니다/.test(c.title), "민트색과 사용 중지 문구");
    await show("1.70.0", "update", "이상한 값", "어딘가", 7, "red", "");
    c = await info();
    ok(c.cls.includes("is-dark") && !c.line, "모르는 값은 기본으로");

    // 새로고침을 누르면
    await sleep(400);
    const before = await info();
    await ev(`card().querySelector(".refresh").click(); true`);
    c = await info();
    ok(await ev("window.reloads") === 1 && c.disabled && c.button === "새로고침 중" && /다시 불러오는 중/.test(c.detail) && c.cls.includes("is-loading"),
      "새로고침을 누르면 버튼이 '새로고침 중'으로 바뀌고 다시 눌리지 않는다");
    ok(await ev(`getComputedStyle(card().querySelector(".close")).display`) === "none" && c.w === before.w && c.x === before.x,
      `불러오는 동안 닫기 버튼은 숨기고 카드 폭·자리는 그대로(${before.w} → ${c.w})`);

    // 잠시 표시: 마우스를 올리면 멈춘다
    await show("1.70.0", "update", "temporary", "", 3, "default", "");
    await sleep(600);
    await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: 600, y: 40 }, sessionId);
    await sleep(3200);
    ok(await info() !== null, "마우스를 올려 둔 동안에는 사라지지 않는다");
    await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: 600, y: 500 }, sessionId);
    await sleep(1200);
    ok(await info() !== null, "벗어나면 남은 시간만큼 더 보인다");
    await sleep(2000);
    ok(await info() === null, "남은 시간이 지나면 사라진다");

    await call("Emulation.setDeviceMetricsOverride", { width: 380, height: 700, deviceScaleFactor: 1, mobile: false }, sessionId);
    await show("1.70.0", "update", "fixed", "", 3, "default", "");
    await sleep(450);
    c = await info();
    ok(c.x >= 0 && c.right <= 380, `좁은 창에서도 넘치지 않는다(${c.x}~${c.right})`);
    await ev(`card().querySelector(".close").click(); true`);
    await sleep(450);
    ok(await info() === null, "닫기를 누르면 사라진다");

    const S = read("src/settings.js");
    ok(/"cheeseUpdateNoticeTheme",/.test(S) && /key === "cheeseUpdateNoticeTheme"\) return UPDATE_NOTICE_THEMES\.has\(value\) \? value : undefined/.test(S), "카드 색은 내보내기·불러오기에 들어가고 모르는 값은 거른다");
    ok((SRC.match(/\[UPDATE_NOTICE_THEME_KEY\] \|\| "default"/g) || []).length === 2, "업데이트 안내와 설정 변경 안내가 같은 색을 쓴다");
    const css = read("src/content.css").replace(/\/\*[\s\S]*?\*\//g, "");
    ok(!/backdrop-filter/.test(css), "치지직 화면 위에 뜨는 요소는 뒤 화면 흐림을 쓰지 않는다(RTX VSR)");
  } catch (error) {
    failed += 1;
    console.error(error);
  } finally {
    chrome.kill();
    await sleep(300);
    try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
    console.log(failed ? `\n${failed}개 실패` : "\n전부 통과");
    process.exit(failed ? 1 : 0);
  }
})();

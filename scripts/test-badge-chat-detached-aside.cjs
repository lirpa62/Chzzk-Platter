// 배지 채팅 모아보기: SPA 이동 때 치지직이 채팅창의 조상째 떼어 내도 탭이 멈추지 않는다.
// 예전에는 떨어진 채팅창 안 감시 콜백이 '연결 안 됨'인 알림 버튼을 지우고 다시 넣고, 그 넣기가 다시 감시를 깨워
// 끝없이 돌았다(실기기: 편성표 열기·다른 페이지 이동 때 탭 멈춤, 일시정지 시 문서 감시 콜백에 걸림).
"use strict";
const { spawn } = require("node:child_process");
const { mkdtempSync, rmSync, readFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const SRC = readFileSync(join(__dirname, "..", "src/multiviewBadgeChat.js"), "utf8");
const PAGE = `<!doctype html><html class="theme_dark"><body><div id="layout"><div id="wrap"><aside id="aside-chatting" style="height:800px;display:flex;flex-direction:column;width:340px">
<div class="h" style="height:44px"><h2>채팅</h2></div><div class="_container_list" style="flex:1"><div class="_wrapper_list"><div class="_list_bottom_x"></div></div></div></aside></div></div></body></html>`;
const dir = mkdtempSync(join(tmpdir(), "cheese-detach-"));
const chrome = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--disable-gpu", "--no-first-run", "--remote-debugging-pipe", `--user-data-dir=${dir}`], { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
let buf = ""; let seq = 0; const pending = new Map();
chrome.stdio[4].on("data", (c) => { buf += c; for (let e; (e = buf.indexOf("\0")) >= 0;) { const raw = buf.slice(0, e); buf = buf.slice(e + 1); if (!raw) continue; const m = JSON.parse(raw); const j = pending.get(m.id); if (j) { pending.delete(m.id); m.error ? j.reject(Error(JSON.stringify(m.error))) : j.resolve(m.result); } } });
const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0"); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const ok = (c, label) => { console.log(`${c ? "  PASS" : "  FAIL"} ${label}`); if (!c) failed += 1; };
(async () => {
  try {
    const { targetId } = await call("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
    const ev = async (expression, ms = 5000) => Promise.race([call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId).then((r) => r.result.value), sleep(ms).then(() => "__TIMEOUT__")]);
    await ev(`document.open(); document.write(${JSON.stringify(PAGE)}); document.close(); true`);
    await ev(`(() => { window.chrome = { storage: { local: { get: async () => ({}), set: async () => {} }, onChanged: { addListener() {}, removeListener() {} } } };
      const s = document.createElement("script"); s.textContent = ${JSON.stringify(SRC)}; document.head.append(s);
      window.__d = CheeseMultiviewBadgeChat.createRoleHighlighter(window, { rootSelector: "aside#aside-chatting" }); return true; })()`);
    await sleep(300);
    ok(await ev(`!!document.querySelector(".cheese-mv-badge-chat-trigger")`) === true, "알림 버튼을 붙였다");
    // SPA 이동처럼 채팅창의 조상째 떼어 내고, 떨어진 채팅창 안에서 변경 하나
    ok(await ev(`(() => { const aside = document.querySelector("aside"); document.getElementById("wrap").remove();
      setTimeout(() => aside.querySelector("._wrapper_list").append(document.createElement("div")), 0); return true; })()`) === true,
      "채팅창의 조상째 떼어 내고 떨어진 채팅창 안에서 변경을 하나 만든다");
    await sleep(500);
    const r = await ev(`1+1`, 4000);
    ok(r === 2, `떨어진 채팅창 때문에 탭이 멈추지 않는다 ${r}`);
    if (r !== "__TIMEOUT__") {
      // 새 채팅창이 생기면 다시 붙는가
      await ev(`(() => { const w = document.createElement("div"); w.innerHTML = '<aside id="aside-chatting" style="height:800px;display:flex;flex-direction:column;width:340px"><div class="h" style="height:44px"><h2>채팅</h2></div><div class="_container_list" style="flex:1"><div class="_wrapper_list"><div class="_list_bottom_x"></div></div></div></aside>'; document.getElementById("layout").append(w); return true; })()`);
      await sleep(1800);
      ok(await ev(`!!document.querySelector("aside#aside-chatting .cheese-mv-badge-chat-trigger")`) === true, "새 채팅창이 생기면 다시 붙는다");
    }
  } catch (e) { console.log("ERR", e); failed += 1; } finally {
    await new Promise((resolve) => { chrome.once("exit", resolve); chrome.kill(); });
    rmSync(dir, { recursive: true, force: true });
  }
  console.log(failed ? `FAIL ${failed}` : "전부 통과");
  process.exit(failed ? 1 : 0);
})();

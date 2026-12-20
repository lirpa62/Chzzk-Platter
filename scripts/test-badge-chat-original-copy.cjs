// 배지 채팅 모아보기: 후원·구독 카드 사본(원본 카드)을 모아보기 글자 크기·지금 테마에 맞춘다.
// - 인증 마크는 치지직이 인라인 style 로 크기를 준다(글자 크기·줄 높이로 계산). 채팅 크기 130% 에서 뜬 사본은
//   16px·위 4px 이 박혀 글자 13px·줄 19px 인 모아보기에서 마크만 크고 처졌다(2026-12-21 실측).
// - 글자색은 뜰 때 그려진 색이 인라인으로 박혀, 라이트에서 뜬 사본을 다크에서 보면 짙은 글자가 남았다(실측).
"use strict";
const { spawn } = require("node:child_process");
const { mkdtempSync, rmSync, readFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const SRC = readFileSync(join(__dirname, "..", "src/multiviewBadgeChat.js"), "utf8");
// 실측한 사본(라이트에서 뜸, 채팅 크기 130%). 이름은 지어낸 값.
const COPY = `<div class="_item_ab12c_1 _big_padding_ab12c_2" style="color: rgb(0, 0, 0);"><div class="_container_cd34e_1">
<div class="_nickname_cd34e_2"><span class="_text_cd34e_3" style="color: rgb(32, 34, 36);">익명의 후원자</span><span class="_word_cd34e_4" style="color: rgb(32, 34, 36);">님이</span></div>
<p class="_text_cd34e_5" style="color: rgb(46, 48, 51);"><em><span class="_text_1pcsq_2" style="color: rgb(122, 122, 255);">가나다</span><i class="_icon_1pcsq_17 _mark_1pcsq_81 _is_partner_1pcsq_81" style="width: 16px; height: 16px; margin-top: 4px;"><span class="blind" style="color: rgb(122, 122, 255);">인증 마크</span></i></em>님에게 <em style="color: rgb(122, 122, 255);">시험 구독권</em>을 선물하였습니다.</p>
</div></div>`;
const PAGE = `<!doctype html><html><head><style>
.cheese-mv-badge-chat-item { color: rgb(20, 21, 23); }
html.theme_dark .cheese-mv-badge-chat-item { color: rgb(240, 241, 242); }
._text_cd34e_5 { font-size: 13px; line-height: 19px; }
</style></head><body><article class="cheese-mv-badge-chat-item"><div class="cheese-mv-badge-chat-original-chat" id="wrap"></div></article></body></html>`;
const dir = mkdtempSync(join(tmpdir(), "cheese-orig-copy-"));
const chromeBin = process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const chrome = spawn(chromeBin, ["--headless=new", "--disable-gpu", "--no-first-run", "--remote-debugging-pipe", `--user-data-dir=${dir}`], { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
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
    const ev = async (expression) => (await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId)).result.value;
    await ev(`document.open(); document.write(${JSON.stringify(PAGE)}); document.close(); true`);
    await ev(`(() => { window.chrome = { storage: { local: { get: async () => ({}), set: async () => {} }, onChanged: { addListener() {}, removeListener() {} } } };
      const s = document.createElement("script"); s.textContent = ${JSON.stringify(SRC)}; document.head.append(s);
      const api = CheeseMultiviewBadgeChat;
      const style = document.createElement("style"); style.textContent = api.badgeItemCss("cheese-mv-badge-chat"); document.head.append(style);
      document.getElementById("wrap").append(api.sanitizeOriginalChat(document, ${JSON.stringify(COPY)}));
      return true; })()`);
    const read = () => ev(`(() => {
      const wrap = document.getElementById("wrap");
      const color = (sel) => getComputedStyle(wrap.querySelector(sel)).color;
      const mark = getComputedStyle(wrap.querySelector("i[class*=_mark_]"));
      return { head: color("._nickname_cd34e_2 ._text_cd34e_3"), body: color("p._text_cd34e_5"), nick: color("._text_1pcsq_2"),
        gift: color("p em:last-child"), w: mark.width, h: mark.height, mt: mark.marginTop };
    })()`);

    const light = await read();
    ok(light.head === "rgb(32, 34, 36)" && light.body === "rgb(46, 48, 51)", `라이트: 뜬 때 테마와 같으면 그때 글자색 ${light.head} / ${light.body}`);
    ok(light.nick === "rgb(122, 122, 255)" && light.gift === "rgb(122, 122, 255)", "라이트: 보라 닉네임·구독권 이름은 그대로");
    ok(light.w === "13px" && light.h === "13px", `마크 크기 = 모아보기 글자 크기(13px) ${light.w}×${light.h}`);
    ok(light.mt === "3px", `마크 위 여백 = (줄 19 − 13)/2 ${light.mt}`);

    await ev(`document.documentElement.classList.add("theme_dark"); true`);
    const dark = await read();
    ok(dark.head === "rgb(240, 241, 242)" && dark.body === "rgb(240, 241, 242)", `다크: 라이트에서 뜬 회색 글자는 지금 테마 글자색 ${dark.head} / ${dark.body}`);
    ok(dark.nick === "rgb(122, 122, 255)" && dark.gift === "rgb(122, 122, 255)", "다크: 색이 있는 글자는 그대로");

    // 다크에서 뜬 사본(밝은 글자)은 다크에서 그때 색, 라이트에서는 지금 테마 글자색
    await ev(`(() => { const wrap = document.getElementById("wrap"); wrap.textContent = "";
      wrap.append(CheeseMultiviewBadgeChat.sanitizeOriginalChat(document, ${JSON.stringify(COPY)}
        .replace("rgb(0, 0, 0)", "rgb(255, 255, 255)").replaceAll("rgb(32, 34, 36)", "rgb(223, 226, 234)").replace("rgb(46, 48, 51)", "rgb(200, 202, 206)")));
      return true; })()`);
    const darkCaptured = await read();
    ok(darkCaptured.head === "rgb(223, 226, 234)" && darkCaptured.body === "rgb(200, 202, 206)", "다크에서 뜬 사본을 다크에서: 그때 색");
    await ev(`document.documentElement.classList.remove("theme_dark"); true`);
    const lightView = await read();
    ok(lightView.head === "rgb(20, 21, 23)" && lightView.body === "rgb(20, 21, 23)", `다크에서 뜬 사본을 라이트에서: 지금 테마 글자색 ${lightView.head}`);

    // 멀티뷰 시청 화면은 data-theme 으로 테마를 가린다
    await ev(`document.documentElement.setAttribute("data-theme", "dark"); true`);
    const mv = await read();
    ok(mv.head === "rgb(223, 226, 234)", "멀티뷰 data-theme=dark 도 다크로 본다");
  } catch (e) { console.log("ERR", e); failed += 1; } finally {
    await new Promise((resolve) => { chrome.once("exit", resolve); chrome.kill(); });
    rmSync(dir, { recursive: true, force: true });
  }
  console.log(failed ? `FAIL ${failed}` : "전부 통과");
  process.exit(failed ? 1 : 0);
})();

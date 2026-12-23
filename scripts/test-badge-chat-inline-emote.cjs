// 배지 채팅 모아보기 한줄보기: 이모티콘이 있는 줄에서 시간·배지·닉네임이 이모티콘 높이의 가운데에 온다.
// 닉네임 부분을 띄워(float) 두어, 줄이 이모티콘(24px)만큼 높아져도 위쪽에 붙어 있었다.
// 본 페이지 카드(cheese-mv-badge-chat)와 멀티뷰 다시보기 카드(mv-badge-chat, 이모티콘 그림에 is-emote 가 없음)를 함께 본다.
"use strict";
const { spawn } = require("node:child_process");
const { mkdtempSync, rmSync, readFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");

const SOURCE = readFileSync(join(__dirname, "../src/multiviewBadgeChat.js"), "utf8");
const dir = mkdtempSync(join(tmpdir(), "cheese-badge-emote-"));
let chrome = null;
let buf = "";
let seq = 0;
const pending = new Map();
const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const id = ++seq;
  pending.set(id, { resolve, reject });
  chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
});

const PAGE = `(async () => {
  const api = globalThis.CheeseMultiviewBadgeChat;
  const pic = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60"><rect width="60" height="60"/></svg>');
  const E = { e: pic, a: "이모티콘" };
  const long = "다음 줄로 넘어가는 조금 긴 채팅입니다 ".repeat(3);
  const cases = { text: ["글만", null], emote: ["", [E, E, E]], many: ["", Array(20).fill(E)], mixed: ["글", [{ t: "글과 " }, E]], late: ["글", [{ t: long }, E]] };
  const out = {};
  for (const p of ["cheese-mv-badge-chat", "mv-badge-chat"]) {
    const style = document.createElement("style");
    style.textContent = api.badgeItemCss(p) + "." + p + "-list{display:flex;flex-direction:column;font-size:calc(12px * var(--mv-badge-chat-font-scale,1))}";
    document.head.append(style);
    for (const scale of [1, 1.75]) {
      const list = document.createElement("div");
      list.className = p + "-list is-inline";
      list.style.cssText = "width:360px;box-sizing:border-box;--mv-badge-chat-font-scale:" + scale;
      document.body.append(list);
      for (const [name, [text, parts]] of Object.entries(cases)) {
        const item = api.createBadgeItem(document, p, { role: "manager", roles: ["manager"], nickname: "가짜매니저", text, parts, timeText: "21:29",
          badges: [{ src: pic, alt: "채널 관리자", position: "before" }] }, { displayStyle: "inline", showTime: true });
        if (p === "mv-badge-chat") item.querySelectorAll("img.is-emote").forEach((image) => { image.className = ""; });
        list.append(item);
        await new Promise((r) => setTimeout(r, 30));
        const top = item.getBoundingClientRect().top;
        const mid = (node) => { const r = node.getClientRects()[0]; return r.top + r.height / 2 - top; };
        const body = item.querySelector("." + p + "-item-message-body");
        const image = body.querySelector("img");
        const head = item.querySelector("." + p + "-item-head-main");
        const wrapped = [...body.querySelectorAll("img")].some((x) => x.getBoundingClientRect().left < head.getBoundingClientRect().right &&
          x.getBoundingClientRect().top > head.getBoundingClientRect().bottom - 4);
        out[p + " " + scale + " " + name] = { head: mid(head), target: mid(name === "late" ? body : image || body), wrapped,
          over: item.scrollWidth > item.clientWidth + 1 };
      }
    }
  }
  return out;
})()`;

(async () => {
  let failed = 0;
  const ok = (condition, label) => {
    console.log(`${condition ? "  PASS" : "  FAIL"} ${label}`);
    if (!condition) failed += 1;
  };
  try {
    chrome = spawn(
      process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      ["--headless=new", "--disable-gpu", "--no-first-run", "--remote-debugging-pipe", `--user-data-dir=${dir}`],
      { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] },
    );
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
    const { targetId } = await call("Target.createTarget", { url: "data:text/html,<!doctype html><meta charset=utf-8><body>" });
    const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
    await new Promise((resolve) => setTimeout(resolve, 300));
    const ev = async (expression) => {
      const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId);
      if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails).slice(0, 800));
      return r.result.value;
    };
    await ev(SOURCE + "\n;true");
    for (const [name, r] of Object.entries(await ev(PAGE))) {
      const limit = name.endsWith("late") ? 2.5 : 1;
      ok(Math.abs(r.head - r.target) <= limit, `${name}: 닉네임 부분 가운데 ${r.head.toFixed(1)} · 첫 줄 가운데 ${r.target.toFixed(1)}`);
      ok(!r.over, `${name}: 카드 밖으로 넘치지 않는다`);
      if (name.endsWith("many")) ok(r.wrapped, `${name}: 넘치는 이모티콘은 닉네임 아래 줄 처음부터 이어진다`);
    }
  } catch (error) {
    failed += 1;
    console.error(error);
  } finally {
    const closed = chrome && new Promise((resolve) => chrome.once("exit", resolve));
    chrome?.kill();
    await closed;
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  console.log(failed ? `실패 ${failed}` : "모두 통과");
  process.exit(failed ? 1 : 0);
})();

// 다시보기 채팅 칸이 아래 내용(제목 줄·댓글·'영상 더보기')을 덮지 않는지 본다(content.js syncVodAsideLayout, content.css cheese-vod-aside-*).
// 치지직 배치는 2026-12-24 실측 CSS 를 줄여 옮겼다: 채팅 칸은 margin-bottom 음수로 영상보다 길고, 재생목록으로 재생하면
// 목록(영상 높이)과 채팅을 세로로 쌓아 그만큼 더 길다. '영상 더보기' 칸은 margin-top 으로 채팅 칸 아래에서 시작한다.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

setTimeout(() => {
  console.error("시간 초과");
  process.exit(1);
}, 80000).unref();

const root = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const JS = read("src/content.js");
const CSS = read("src/content.css");
const start = JS.indexOf("  // ── 다시보기: 채팅 칸이 아래 내용과 겹치지 않게");
const end = JS.indexOf("  function applyVodMoreLayout() {");
assert.ok(start > 0 && end > start, "배치 구간을 찾지 못했다");
const checks = [];
const check = (condition, label) => {
  assert.ok(condition, label);
  checks.push(label);
};

check(/function applyVodMoreLayout\(\) \{\s*scheduleVodAsideLayout\(\);/.test(JS) &&
  /toggle\("cheese-chzzk-playlist-detached", on\);\s*scheduleVodAsideLayout\(\);/.test(JS), "배치·재생목록 패널이 바뀌면 다시 맞춘다");
check(/classList\.remove\("cheese-chat-left-position", "cheese-vod-more-left"\)/.test(JS),
  "채팅 기능을 모두 끄면 '영상 더보기' 왼쪽 배치도 함께 푼다");

const VIDEO_H = 500;
const TITLE_H = 85;
const page = `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}
*{box-sizing:border-box} body{margin:0}
.p{display:flex;height:${VIDEO_H}px} .v{flex:1 1 0%} .a{position:relative;flex:0 0 auto;width:353px;overflow:hidden}
.stack{position:absolute;inset:0;display:flex;flex-direction:column} .list{height:${VIDEO_H - 20}px;margin:10px;flex:none} .chat{flex:1 1 auto;min-height:0}
.banner{position:absolute;height:100px;top:calc(${VIDEO_H}px + 64px)}
.c{display:flex} .l{flex:1 1 0%;min-width:0;padding:0 30px} .r{flex:0 0 auto;width:353px;height:900px;position:relative}
</style></head><body><div id="layout-body"><section class="_container_x_1">
<div class="p _player_x_1"><div class="v _video_x_1"></div>
<aside id="vod-aside" class="a _aside_x_1"><div class="stack _stack_x_1"><section class="list" aria-labelledby="vod-play-list-title"></section><div class="chat"></div></div></aside><div class="banner _banner_x_1 _has_play_list_x_1"></div></div>
<div class="c _content_x_1"><div class="l _content_left_x_1"><div class="_details_x_1" style="height:${TITLE_H}px"></div><div class="_info_x_1" style="height:70px"></div><div class="_comment_x_1" style="height:600px"></div></div>
<div class="r _content_right_x_1"></div></div></section></div>
<script>
const featureFlags = {};
${JS.slice(start, end)}
const $ = (s) => document.querySelector(s);
const aside = $("#vod-aside"), right = $(".r"), html = document.documentElement;
// 치지직이 적는 값. list: 재생목록으로 재생, folded: 채팅을 접음
window.setup = async ({ list = false, folded = false, detached = false, left = false, below = false, width = 353, large = false, wipe = false }) => {
  html.className = detached ? "cheese-chzzk-playlist-detached" : "";
  $(".list").hidden = !list; $(".list").style.display = list ? "" : "none";
  $(".chat").style.display = folded ? "none" : "";
  $(".stack").className = "stack _stack_x_1" + (list && folded ? " _is_only_play_list_x_1" : "");
  $("#layout-body > section").className = "_container_x_1" + (large ? " _is_large_x_1" : "");
  aside.style.width = width + "px"; aside.style.order = left ? "-1" : "";
  const over = large || folded ? 0 : ${TITLE_H} + (list ? ${VIDEO_H} : 0);
  aside.style.marginBottom = -over + "px";
  featureFlags.vodMoreBelow = below;
  right.style.order = left && !below ? "-1" : "";
  right.style.marginTop = wipe ? "" : folded ? "-${VIDEO_H}px" : over + "px";
  if (below) { right.setAttribute("data-cheese-vod-more-moved", "1"); right.style.cssText = "width:auto;height:300px;margin-top:0"; $("._comment_x_1").before(right); }
  else { right.removeAttribute("data-cheese-vod-more-moved"); right.style.width = right.style.height = ""; $(".c").append(right); }
  scheduleVodAsideLayout();
  await new Promise((done) => setTimeout(done, 120));
  const a = aside.getBoundingClientRect();
  const covered = [...$(".l").children, right].filter((el) => {
    const b = el.getBoundingClientRect();
    return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
  }).map((el) => el.className);
  return { h: Math.round(a.height), covered, banner: Math.round($(".banner").getBoundingClientRect().top), more: Math.round(right.getBoundingClientRect().top), title: Math.round($("._details_x_1").getBoundingClientRect().width), cls: html.className };
};
</script></body></html>`;

const server = http.createServer((req, res) => {
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(page);
});
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "vod-aside-"));
const chrome = spawn(process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ["--headless=new", "--disable-gpu", "--no-first-run", "--hide-scrollbars", "--remote-debugging-pipe", `--user-data-dir=${profile}`],
  { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
let buf = "";
let seq = 0;
const pending = new Map();
chrome.stdio[4].on("data", (chunk) => {
  buf += chunk;
  for (let e; (e = buf.indexOf("\0")) >= 0;) {
    const msg = JSON.parse(buf.slice(0, e));
    buf = buf.slice(e + 1);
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

(async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const { targetId } = await call("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
    const ev = async (expression) => {
      const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId);
      if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails));
      return r.result.value;
    };
    await call("Page.enable", {}, sessionId);
    await call("Emulation.setDeviceMetricsOverride", { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false }, sessionId);
    await call("Page.navigate", { url: `http://127.0.0.1:${server.address().port}/video/1` }, sessionId);
    for (let i = 0; i < 80 && !(await ev("!!window.setup").catch(() => false)); i++) await new Promise((r) => setTimeout(r, 50));
    const setup = (options) => ev(`setup(${JSON.stringify(options)})`);
    const NORMAL = VIDEO_H + TITLE_H;
    const full = 1600 - 60;

    let r = await setup({});
    check(r.h === NORMAL && !r.covered.length && r.title === full - 353 && !/beside|tall/.test(r.cls), "원래 배치는 그대로 둔다");
    for (const left of [false, true]) {
      const side = left ? "왼쪽" : "오른쪽";
      r = await setup({ left, below: true });
      check(!r.covered.length && r.title === full - 353, `${side} 채팅 + '영상 더보기' 아래: 제목 줄이 채팅을 비킨다 ${JSON.stringify(r)}`);
      r = await setup({ left, width: 600 });
      check(!r.covered.length && r.title === full - 600, `${side} 채팅을 넓히면 넓힌 만큼 비킨다`);
      r = await setup({ left, below: true, width: 600 });
      check(!r.covered.length && r.title === full - 600, `${side} 채팅을 넓히고 아래 배치`);
      r = await setup({ left, below: true, list: true, detached: true });
      check(r.h === NORMAL && !r.covered.length, `${side}: 재생목록을 패널로 옮기면 채팅 칸이 원래 길이로 돌아온다`);
      r = await setup({ left, below: true, list: true });
      check(r.h === NORMAL + VIDEO_H && !r.covered.length && /tall/.test(r.cls), `${side}: 재생목록이 채팅 칸에 있으면 아래 내용 전체가 비킨다`);
    }
    r = await setup({ list: true, detached: true });
    check(r.h === NORMAL && r.more === NORMAL, "'영상 더보기'는 줄어든 채팅 칸 바로 아래에서 시작한다");
    check(r.banner === 43 && (await setup({ list: true })).banner === VIDEO_H + 64, "채팅창 광고 띠도 목록이 없을 때 자리로 돌아온다(목록이 채팅 칸에 있으면 그대로)");
    r = await setup({ width: 600, wipe: true });
    check(!r.covered.length && r.more === NORMAL, "치지직이 적은 시작 자리가 지워져도 넓힌 채팅 밑으로 들어가지 않는다");
    r = await setup({ list: true, detached: true, folded: true });
    check(r.more === 0 && r.h === VIDEO_H, "재생목록 재생 중 채팅을 접으면 '영상 더보기'가 빈자리를 채운다");
    check(r.banner === 43 && (await setup({ list: true, detached: true, folded: true, large: true })).banner === 43 + 900,
      "채팅을 접어도 광고 띠는 치지직이 두는 자리에 있다(넓은 화면이면 영상 아래)");
    r = await setup({ list: true, detached: true, folded: true, below: true });
    check(r.h === 0, "채울 것이 없으면 빈 칸을 접는다");
    r = await setup({ left: true, below: true, large: true });
    check(!r.covered.length && r.title === full && !/beside|tall/.test(r.cls), "넓은 화면에서는 비키지 않는다");
    await setup({ left: true, below: true });
    r = await ev(`(async () => { aside.style.width = "500px"; await new Promise((d) => setTimeout(d, 150)); return Math.round($("._details_x_1").getBoundingClientRect().width); })()`);
    check(r === full - 500, "너비를 끌어 바꾸는 동안에도 따라간다");
    r = await ev(`(async () => { history.pushState({}, "", "/lives"); scheduleVodAsideLayout(); await new Promise((d) => setTimeout(d, 100)); return html.className + html.style.cssText; })()`);
    check(r === "", "다시보기를 벗어나면 표시와 값을 모두 지운다");
  } finally {
    server.close();
    await new Promise((resolve) => {
      chrome.once("exit", resolve);
      chrome.kill();
    });
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
  console.log(checks.map((label) => `  PASS ${label}`).join("\n"));
  console.log("전부 통과");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

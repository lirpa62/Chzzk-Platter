// 리더보드(/leader-board)에도 카드 설정을 적용한다: 시청자 수 위치·프로필 모서리·방송 중 테두리.
//
// 증상: 리더보드 카드는 시청자 수 위치를 바꿔도 그대로였고, TOP 3·키워드별 랭킹·전체 순위 프로필은 둥근 채였다.
// 원인(2026-12-24 실측):
//  - 시청자 수를 옮기는 페이지 목록에 리더보드가 없고, 배지 줄(_description_)이 썸네일 링크 안이 아니라 형제다.
//    그 안에 LIVE(em)·시청자 수(span)·순위(span)가 나란히 있다.
//  - 프로필이 img 가 아니라 배경 그림 span[data-testid="lol-avatar"] 이고 테두리는 ::after 다(_ring_ 회색·_on_ 방송 중).
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const SRC = read("src/content.js");
const CSS = read("src/content.css");
const between = (from, to) => {
  const at = SRC.indexOf(from);
  assert.ok(at >= 0, from);
  return SRC.slice(at, SRC.indexOf(to, at));
};
const fn = (name) => between(`  function ${name}(`, "\n  }\n") + "\n  }\n";
const code = [
  between("  const LIVE_VIEWER_COUNT_INLINE_CLASS =", "  let liveTagFilters"),
  ...["isLeaderboardPage", "getLiveTagFilterPageKind", "isLiveViewerCountPlacementPage", "clearLiveViewerCountPlacement",
    "findLiveViewerCountHiddenOnlyTargets", "findLiveViewerCountTargets", "applyLiveViewerCountPlacement"].map(fn),
].join("\n");

const badge = (cls, text) => `<span class="${cls}">${text}</span>`;
const live = '<em class="_badge_1"><svg width="28" height="10"></svg><span class="blind">LIVE</span></em>';
// 리더보드: 배지 줄이 링크의 형제 / 그 밖: 링크 안 _description_ > _badge_
const lbCard = (count, rank) => `<div data-testid="lol-live-card"><div class="_container_a"><a class="_thumbnail_a" href="/live/x"></a>
  <div class="_description_a">${live}${badge("_badge_1", count)}${badge("_rank_badge_1", rank)}</div></div></div>`;
const plainCard = (count) => `<div class="_container_a"><a class="_thumbnail_a" href="/live/x">
  <div class="_description_a"><div class="_badge_row">${live}${badge("_c", count)}</div></div></a></div>`;
const avatar = (on, wrap) => `<a class="${wrap}" href="#"><span class="_av_1 ${on ? "_on_1" : "_ring_1"}" data-testid="lol-avatar" data-live="${on}">` +
  `${on ? '<em class="_liveTag_1">L</em>' : ""}</span></a>`;
const page = `<!doctype html><meta charset="utf-8"><style>${CSS}</style><style>
body{margin:20px;font:700 12px/20px sans-serif}.blind{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
[class*="_container_a"]{position:relative;width:308.4px;height:260px;margin:0 0 10px}
._thumbnail_a{display:block;position:relative;height:173px;background:#345}
._description_a{position:absolute;top:8px;left:8px;right:8px;z-index:3;display:flex;gap:4px}._badge_row{display:flex;gap:4px}
em{display:flex;align-items:center;width:38px;height:20px;background:red}
._badge_1:is(span),._c,._rank_badge_1{display:flex;height:20px;padding:0 5px;background:#000;color:#fff}
._av_1{display:block;position:relative;width:56px;height:56px;border-radius:50%;background:#89a}
._ring_1::after,._on_1::after{content:"";position:absolute;inset:-4px;padding:2px;border-radius:50%;
  mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0)}
._ring_1::after{background:rgb(120,120,120)}._on_1::after{background:linear-gradient(135deg,rgb(0,255,163),rgb(2,127,128))}
._t3Profile_1,._avLink_1,._boardAvatar_1,._podiumAvatar_1{display:inline-flex;border-radius:50%;margin:8px}
._liveTag_1{position:absolute;bottom:-8px;left:10px;width:30px;height:16px}._champ_1{width:26px;height:26px;border-radius:6px}</style>
<main id="lb">${lbCard("1,234명", "51위")}${lbCard("57명", "3위")}
<div id="avs">${avatar(true, "_t3Profile_1")}${avatar(false, "_avLink_1")}${avatar(true, "_boardAvatar_1")}${avatar(false, "_podiumAvatar_1")}</div>
<img class="_champ_1" id="champ"></main><main id="plain">${plainCard("1,234명")}</main>
<script>
const make = new Function("location", "document", "liveViewerCountPosition", ${JSON.stringify(`const IS_TOP_FRAME = true;\n${code}\napplyLiveViewerCountPlacement();`)});
window.place = (pathname, position, root) => {
  document.querySelectorAll("main").forEach((m) => { m.hidden = m.id !== root; });
  const doc = { body: document.body, querySelectorAll: (s) => document.querySelectorAll(s),
    querySelector: (s) => (s === "main" ? document.getElementById(root) : document.querySelector(s)) };
  make({ pathname, search: pathname === "/following" ? "?tab=LIVE" : "" }, doc, position);
  return [...document.querySelectorAll("#" + root + " a[class*='_thumbnail_']")].map((a) => {
    const t = a.getBoundingClientRect(), row = a.querySelector("._badge_row") || a.nextElementSibling;
    return [...row.children].map((e) => { const r = e.getBoundingClientRect();
      const range = document.createRange(); range.selectNodeContents(e);
      const hit = r.width ? document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) : null;
      return { l: Math.round(r.left - t.left), t: Math.round(r.top - t.top), r: Math.round(t.right - r.right), b: Math.round(t.bottom - r.bottom),
        w: r.width, x0: r.left, x1: r.right, y0: r.top, y1: r.bottom, link: Boolean(hit?.closest("a[href^='/live/']")),
        lines: e.tagName === "EM" ? 1 : new Set([...range.getClientRects()].map((q) => Math.round(q.top))).size }; });
  });
};
window.avatars = () => [...document.querySelectorAll("#avs [data-testid]")].map((e) => { const a = getComputedStyle(e, "::after");
  return [e.dataset.live, getComputedStyle(e).borderRadius, getComputedStyle(e.parentElement).borderRadius, a.borderRadius,
    a.backgroundImage === "none" ? a.backgroundColor : a.backgroundImage, getComputedStyle(e).overflow]; });
</script>`;

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cheese-lb-"));
const file = path.join(dir, "page.html");
fs.writeFileSync(file, page);
const chrome = spawn(process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ["--headless=new", "--remote-debugging-pipe", "--no-first-run", "--window-size=900,1200", `--user-data-dir=${dir}/p`],
  { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
let seq = 0;
let buffer = Buffer.alloc(0);
const pending = new Map();
chrome.stdio[4].on("data", (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  for (let i; (i = buffer.indexOf(0)) >= 0; ) {
    const message = JSON.parse(buffer.subarray(0, i));
    buffer = buffer.subarray(i + 1);
    pending.get(message.id)?.(message);
    pending.delete(message.id);
  }
});
const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  pending.set(++seq, (m) => (m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result)));
  chrome.stdio[3].write(`${JSON.stringify({ id: seq, method, params, sessionId })}\0`);
});
let passed = 0;
const check = (ok, label) => { assert.ok(ok, label); passed += 1; console.log(`  PASS ${label}`); };
const near = (a, b) => Math.abs(a - b) <= 1;

(async () => {
  const { targetId } = await call("Target.createTarget", { url: `file://${file}` });
  const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
  const ev = async (expression) => {
    const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId);
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description);
    return r.result.value;
  };
  for (let i = 0; i < 50 && !(await ev("document.readyState === 'complete' && typeof avatars === 'function'")); i += 1) {
    await new Promise((r) => setTimeout(r, 100));
  }
  const place = (pathname, position, root) => ev(`place(${JSON.stringify(pathname)}, "${position}", "${root}")`);

  // 1) 시청자 수 위치
  const LB = "/leader-board/lol/live";
  const native = await place(LB, "native", "lb");
  const overlap = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  const corner = { "top-right": ["r", "t"], "bottom-left": ["l", "b"], "bottom-right": ["r", "b"] };
  for (const [position, [h, v]] of Object.entries(corner)) {
    const cards = await place(LB, position, "lb");
    check(cards.every(([, count]) => near(count[h], 8) && near(count[v], 8)), `리더보드 ${position}: 시청자 수가 그 모서리로 간다`);
    check(cards.every(([em, count, rank]) => near(rank.x0, em.x1 + 4) && !overlap(count, rank) && !overlap(count, em)),
      `리더보드 ${position}: 순위 배지가 LIVE 옆으로 당겨지고 겹치지 않는다`);
    check(cards.every(([, count]) => count.lines === 1), `리더보드 ${position}: '1,234명'이 두 줄로 꺾이지 않는다`);
    // 위쪽은 치지직 배지 줄이 원래 덮는 자리라 링크가 아니다.
    if (v === "b") check(cards.every(([, count]) => count.link), `리더보드 ${position}: 누르면 썸네일 링크다`);
  }
  const hidden = await place(LB, "hidden", "lb");
  check(hidden.every(([em, count, rank]) => count.w === 0 && near(rank.x0, em.x1 + 4)), "리더보드 숨김: 시청자 수만 사라진다");
  assert.deepEqual(await place(LB, "top-left", "lb"), native);
  check(true, "리더보드 'LIVE 옆': 숨김에서 바꿔도 원래 모양 그대로다");
  await place(LB, "bottom-left", "lb");
  assert.deepEqual(await place(LB, "native", "lb"), native);
  check(true, "리더보드 원본: 옮긴 흔적이 남지 않는다");
  await place(LB, "bottom-left", "lb");
  await place("/clips", "bottom-left", "lb");
  check(await ev("!document.querySelector('[class*=cheese-live-viewer-count]')"), "대상이 아닌 페이지로 가면 표식을 걷는다");
  for (const pathname of ["/lives", "/", "/category/GAME/Sample/lives", "/following"]) {
    const [[, right]] = await place(pathname, "bottom-right", "plain");
    const [[em, inline]] = await place(pathname, "top-left", "plain");
    const [[, gone]] = await place(pathname, "hidden", "plain");
    check(near(right.r, 8) && near(right.b, 8) && near(inline.x0, em.x1 + 4) && gone.w === 0, `${pathname} 카드는 그대로 동작한다`);
  }

  // 2) 프로필 모서리·방송 중 테두리
  const GRAY = "rgb(120, 120, 120)";
  const html = (cls) => ev(`(() => { document.querySelectorAll("main").forEach((m) => { m.hidden = m.id !== "lb"; });
    const h = document.documentElement; h.className = "${cls}"; h.style.setProperty("--cheese-channel-profile-radius", "0%");
    h.style.setProperty("--cheese-channel-live-profile-angle", "90deg"); h.style.setProperty("--cheese-channel-live-profile-start", "rgb(255, 0, 0)");
    return avatars(); })()`);
  const off = await html("");
  check(off.every(([, a, b, c]) => a === "50%" && b === "50%" && c === "50%"), "둘 다 끄면 치지직 모양 그대로다");
  const radius = await html("cheese-channel-profile-radius-enabled");
  check(radius.every(([, a, b, c, , o]) => a === "0%" && b === "0%" && c === "0%" && o === "visible"),
    "모서리: 프로필·감싼 링크·테두리가 함께 바뀌고 LIVE 배지를 자르지 않는다(방송 중·아닌 채널)");
  check(radius.every(([on, , , , bg]) => (on === "true" ? /135deg/.test(bg) : bg === GRAY)), "모서리만 켜면 테두리 색은 그대로다");
  check(await ev("getComputedStyle(document.getElementById('champ')).borderRadius") === "6px", "챔피언 그림은 대상이 아니다");
  const ring = await html("cheese-channel-live-profile-custom");
  check(ring.every(([on, a, , , bg]) => a === "50%" && (on === "true" ? /90deg, rgb\(255, 0, 0\)/.test(bg) : bg === GRAY)),
    "테두리 색·각도: 방송 중에만 바뀌고 회색 테두리는 그대로다");

  console.log(`전부 통과 (${passed})`);
})().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => {
  chrome.once("exit", () => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  chrome.kill();
});

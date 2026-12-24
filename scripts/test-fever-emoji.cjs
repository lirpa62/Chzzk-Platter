// 피버타임 모아보기(/fever-now)의 이모티콘 전체 보기(feverEmoji.js).
//
// 앞은 순수 함수, 뒤는 실제 확장을 헤드리스 Chrome 에 싣고 가짜 모아보기 페이지(2026-12-24 실측 구조)에서 본다.
// 그림과 보유 상태는 모두 지어낸 값이다. SHOT_DIR 를 주면 화면을 PNG 로 남긴다.
"use strict";
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROOT = process.env.CHEESE_ROOT || path.join(__dirname, "..");
const CHROME = process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (ok, label, detail) => {
  console.log(`  ${ok ? "PASS" : "FAIL"} ${label}${ok || detail === undefined ? "" : ` ${JSON.stringify(detail)}`}`);
  if (!ok) failed += 1;
};
const same = (a, b, label) => check(JSON.stringify(a) === JSON.stringify(b), label, a);

// 가짜 페이지: 사이드바를 그리는 render(expanded) 와, 치지직 라우터처럼 원본 링크 클릭만 가로채는 처리기.
const vm = require("node:vm");
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
const ME = "f".repeat(32);
const emoji = (id) => ({ emojiId: id, imageUrl: `https://nng-phinf.pstatic.net/test/${id}.png` });
// 레벨 1·2 는 셋씩, 3 은 둘, 4~20 은 하나씩
const REWARDS = { code: 200, content: { rewardLevelEmojis: Array.from({ length: 20 }, (_, i) => i + 1).map((level) => ({ rewardLevel: level, emojis: Array.from({ length: level < 3 ? 3 : level === 3 ? 2 : 1 }, (_, n) => emoji(`l${level}n${n + 1}`)) })) } };
const TOTAL = 25;

const ctx = vm.createContext({ URL });
ctx.globalThis = ctx;
vm.runInContext(read("src/feverEmoji.js"), ctx);
const E = ctx.CheeseFeverEmoji;
const plain = (v) => JSON.parse(JSON.stringify(v));

function unit() {
  console.log("[응답]");
  const rewards = E.parseRewards(REWARDS);
  same([rewards.length, plain(rewards[0])], [TOTAL, { id: "l1n1", url: "https://nng-phinf.pstatic.net/test/l1n1.png", level: 1 }], "보상 목록을 레벨 순으로 편다");
  same([null, {}, { content: {} }, { content: { rewardLevelEmojis: [] } }, { content: { rewardLevelEmojis: [{ rewardLevel: 0, emojis: [emoji("x")] }] } }].map(E.parseRewards), [null, null, null, null, null], "모르는 모양은 실패로 본다");
  same(E.parseRewards({ content: { rewardLevelEmojis: [{ rewardLevel: 1, emojis: [{ emojiId: "a", imageUrl: "https://example.com/a.png" }, { emojiId: "b", imageUrl: "javascript:1" }, null, emoji("c")] }] } }).map(({ id }) => id), ["c"], "네이버 이미지 서버의 https 그림만 쓴다");
  same([plain(E.parseOwned({ content: { fevertimeEmojiPacks: [{ emojis: [emoji("a"), emoji("a")] }, { emojis: [emoji("b")] }] } })).map(({ id }) => id), plain(E.parseOwned({ content: { emojiPacks: [] } })), E.parseOwned(null)], [["a", "b"], [], null], "받은 것은 여러 팩을 합치고, 없으면 빈 목록");
  console.log("[묶기]");
  const owned = [emoji("l1n2"), emoji("l3n1"), emoji("l20n1"), emoji("old")].map((e) => ({ id: e.emojiId, url: e.imageUrl }));
  const view = (filter) => { const v = plain(E.group(rewards, owned, filter)); return [v.owned, v.total, v.rows.map((r) => [r.level, r.items.length, r.owned, r.total]), [v.grid.from, v.grid.to, v.grid.items.length, v.grid.owned, v.grid.total], v.extra.length]; };
  same(view("all"), [3, 25, [[1, 3, 1, 3], [2, 3, 0, 3], [3, 2, 1, 2]], [4, 20, 17, 1, 17], 1], "여럿인 레벨은 한 줄씩, 하나뿐인 뒤쪽 레벨은 격자, 목록에 없는 것은 따로");
  same([view("owned")[2], view("owned")[3][2], view("missing")[2].map((r) => r[1]), view("missing")[4]], [[[1, 1, 1, 3], [3, 1, 1, 2]], 1, [2, 3, 1], 0], "보유·아직 없음으로 거른다");
  console.log("[설정·원본]");
  const settings = read("src/settings.js");
  const html = read("settings.html");
  const checked = settings.indexOf("const DEFAULT_CHECKED");
  check(settings.slice(checked, checked + 4000).includes('"feverEmojiBook",') && html.lastIndexOf("data-panel=", html.indexOf('data-feature="feverEmojiBook"')) === html.lastIndexOf('data-panel="emoticon"'), "스위치는 이모티콘 탭에 있고 처음부터 켜져 있다");
  check(!/method:|POST|PUT/.test(read("src/feverEmoji.js")), "조회만 한다");
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="112" height="112"><rect width="112" height="112" fill="#e46"/><circle cx="56" cy="56" r="30" fill="#ff5"/></svg>`;
const PAGE = `<!doctype html><html class="theme_dark"><meta charset="utf-8"><title>가짜 모아보기</title><style>
body{margin:0;background:#141517;color:#f2f4f5;font:14px sans-serif;height:1600px}main{padding:240px 20px 0}ul{list-style:none;margin:0 0 0 auto;padding:0;display:flex;gap:6px}h3,p{margin:0;font-size:14px}
section{display:flex;align-items:center;gap:24px;padding:16px;border-radius:12px;background:#1d1f22}li._owned_more_1{min-width:32px;height:32px;display:grid;place-items:center}</style>
<div id="root"><main></main></div><script>
localStorage.setItem("userStatus.idhash", "${ME}");
window.render = (owned) => { document.querySelector("main").innerHTML = '<section class="_collection_1" aria-labelledby="fever-now-collection"><div><h3 id="fever-now-collection">내 피버타임 이모티콘' + (owned < 0 ? "" : "<strong>" + owned + " / ${TOTAL}</strong>") + '</h3><p>안내</p></div>' + (owned > 0 ? '<ul>' + '<li><img width="32" height="32"></li>'.repeat(Math.min(12, owned)) + (owned > 12 ? '<li class="_owned_more_1">+' + (owned - 12) + '</li>' : "") + '</ul>' : "") + '</section><p id="rest">아래</p>'; };
render(14);
</script></html>`;
let status = 200;
let owned = Array.from({ length: 14 }, (_, i) => i);
const asked = [];
const ALL = REWARDS.content.rewardLevelEmojis.flatMap(({ emojis }) => emojis);
const api = (url) => {
  if (url.includes("fevertime-reward-emojis")) { asked.push("rewards"); return REWARDS; }
  if (url.includes("/emoji-packs")) { asked.push(new URL(url).pathname.split("/")[4]); return { code: 200, content: { emojiPacks: [], fevertimeEmojiPacks: [{ emojis: owned.map((i) => ALL[i]) }] } }; }
  return {};
};

(async () => {
  unit();
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), "cheese-fever-emoji-"));
  const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-pipe", "--enable-unsafe-extension-debugging",
    `--user-data-dir=${prof}`, "--no-first-run", "--window-size=1280,800"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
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
        if (m.sessionId !== sessionId || m.method !== "Fetch.requestPaused") return;
        const { request, requestId, resourceType } = m.params;
        const doc = resourceType === "Document";
        const image = request.url.endsWith(".png");
        const body = doc ? PAGE : image ? svg : JSON.stringify(api(request.url));
        void s("Fetch.fulfillRequest", { requestId, responseCode: request.url.includes("/emoji-packs") ? status : 200, body: Buffer.from(body).toString("base64"),
          responseHeaders: [{ name: "Content-Type", value: doc ? "text/html; charset=utf-8" : image ? "image/svg+xml" : "application/json" },
            { name: "Access-Control-Allow-Origin", value: "https://chzzk.naver.com" }, { name: "Access-Control-Allow-Credentials", value: "true" }] }).catch(() => {});
      });
    }
    await s("Page.navigate", { url });
    const ev = async (expression) => {
      const r = await s("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400));
      return r.result.value;
    };
    const until = async (expression, ms = 8000) => {
      for (const t = Date.now(); Date.now() - t < ms; await wait(60)) if (await ev(expression).catch(() => false)) return true;
      return false;
    };
    return { s, ev, until };
  }
  try {
    const { id: ext } = await call("Extensions.loadUnpacked", { path: ROOT });
    const settings = await open(`chrome-extension://${ext}/settings.html?view=tab`);
    await settings.until("!!globalThis.chrome?.storage?.local");
    const set = async (value) => { await settings.ev(`chrome.storage.local.set(${JSON.stringify(value)})`); await wait(400); };
    const { ev, until, s } = await open("https://chzzk.naver.com/fever-now", true);
    const shot = async (name) => {
      if (!process.env.SHOT_DIR) return;
      const { data } = await s("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(path.join(process.env.SHOT_DIR, `${name}.png`), Buffer.from(data, "base64"));
    };
    const BUTTON = "document.querySelector('.cheese-fe-open')";
    const P = "document.getElementById('cheese-fever-emoji')";
    const cell = (i) => `${P}.querySelectorAll('[data-fe-emoji]')[${i}]`;
    const click = async (target) => {
      const [x, y] = await ev(`(() => { const r = (${target}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
      await s("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
      for (const type of ["mousePressed", "mouseReleased"]) await s("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
      await wait(450);
    };
    const key = async (name) => { await s("Input.dispatchKeyEvent", { type: "keyDown", key: name, code: name, windowsVirtualKeyCode: 27 }); await wait(400); };
    const ready = () => until(`!!${P}?.querySelector('[data-fe-emoji]')`);
    const size = (i) => ev(`Math.round(${cell(i)}.querySelector('.cheese-fe-plate').getBoundingClientRect().width)`);
    const inside = (i) => ev(`(() => { const r = ${cell(i)}.querySelector('.cheese-fe-plate').getBoundingClientRect(), l = ${P}.querySelector('[data-fe-list]').getBoundingClientRect(); return r.left >= l.left && r.right <= l.right && r.top >= l.top && r.bottom <= l.bottom; })()`);

    console.log("[단추]");
    check(await until(`!!${BUTTON}`), "구역에 '전체 보기'를 넣는다");
    same([asked, await ev(`(() => { const b = ${BUTTON}.getBoundingClientRect(), u = document.querySelector('section ul').getBoundingClientRect(); return [b.left > u.right, b.left - u.right < 40]; })()`)], [[], [true, true]], "그림 목록 오른쪽 끝에 붙고, 열기 전에는 받지 않는다");
    await click("document.querySelector('li[class*=_owned_more_]')");
    check(await ready(), "'+N'을 눌러도 열린다");
    same(asked.sort(), [ME, "rewards"].sort(), "보상 목록과 내 이모티콘만 받는다");
    same(await ev(`[${P}.querySelector('[data-fe-count]').textContent, ${P}.querySelectorAll('.cheese-fe-row').length, ${P}.querySelectorAll('.is-missing').length, ${P}.querySelectorAll('.cheese-fe-lock').length, ${BUTTON}.getAttribute('aria-expanded')]`), ["14 / 25", 3, 11, 11, "true"], "레벨별 줄과 없는 것의 자물쇠");
    check(await ev(`(() => { const r = ${P}.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; })()`), "화면 안에 들어간다");
    await shot("fever-emoji");

    console.log("[크게 보기]");
    const miss = 20;
    same(await ev(`(() => { const c = getComputedStyle(${cell(miss)}.querySelector('img')); return [c.opacity, c.filter]; })()`), ["0.38", "grayscale(1)"], "없는 것은 흐리다");
    const [x, y] = await ev(`(() => { ${cell(miss)}.scrollIntoView({ block: 'center' }); const r = ${cell(miss)}.getBoundingClientRect(); return [r.left + 20, r.top + 20]; })()`);
    await s("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    await wait(500);
    same(await ev(`(() => { const c = getComputedStyle(${cell(miss)}.querySelector('img')); return [c.opacity, c.filter]; })()`), ["1", "none"], "올리면 원래 색으로 보인다");
    await click(cell(miss));
    same([await size(miss), await inside(miss)], [136, true], "누르면 커지고 목록 밖으로 잘리지 않는다");
    await shot("fever-emoji-big");
    const near = miss + 3;
    await click(cell(near));
    same([await size(miss), await size(near)], [40, 136], "다른 것을 누르면 앞의 것은 돌아가고 그것이 커진다");
    await click(cell(near));
    same(await size(near), 40, "한 번 더 누르면 돌아간다");
    // 작아지는 큰 그림이 옆 칸을 덮고 있어도 누름은 옆 칸으로 간다
    await ev(`${cell(near)}.click()`);
    await wait(400);
    same(await ev(`(() => { ${cell(near)}.click(); const r = ${cell(near - 1)}.getBoundingClientRect(); return ${cell(near - 1)}.contains(document.elementFromPoint(r.left + 20, r.top + 20)); })()`), true, "빠르게 이어 눌러도 옆 칸이 눌린다");
    await wait(400);
    await ev(`${cell(0)}.scrollIntoView()`);
    await click(cell(0));
    same([await size(0), await inside(0)], [136, true], "맨 위의 것도 잘리지 않는다");
    await key("Escape");
    same([await size(0), await ev(`!!${P}`)], [40, true], "Esc 는 커진 것부터 되돌린다");
    await key("Escape");
    same(await ev(`[!!${P}, document.activeElement === ${BUTTON}]`), [false, true], "한 번 더 누르면 닫고 단추로 돌아간다");

    console.log("[거르기·상태]");
    asked.length = 0;
    await click(BUTTON);
    await ready();
    same(asked, [ME], "다시 열면 내 이모티콘만 새로 받는다");
    await click(`${P}.querySelector('[data-fe-filter="missing"]')`);
    same(await ev(`[${P}.querySelectorAll('[data-fe-emoji]').length, ${P}.querySelectorAll('.is-missing').length]`), [11, 11], "아직 없는 것만 거른다");
    await click("document.getElementById('rest')");
    check(await ev(`!${P}`), "바깥을 누르면 닫는다");
    status = 500;
    await click(BUTTON);
    check(await until(`!!${P}?.querySelector('[data-fe-retry]')`), "내 이모티콘을 받지 못하면 모두 잠긴 것으로 보이지 않고 다시 시도를 준다");
    status = 200;
    await click(`${P}.querySelector('[data-fe-retry]')`);
    check(await ready(), "다시 시도하면 보인다");
    await ev("render(4)");
    await wait(200);
    same(await ev(`[document.querySelectorAll('.cheese-fe-open').length, !!${P}]`), [1, true], "치지직이 구역을 다시 그려도 단추는 하나");
    await key("Escape");
    owned = [];
    await ev("render(0)");
    await wait(200);
    check(await ev(`(() => { const b = ${BUTTON}.getBoundingClientRect(), r = document.querySelector('section').getBoundingClientRect(); return r.right - b.right <= 17; })()`), "받은 것이 없어도 단추는 오른쪽 끝에 있다");
    await ev("render(-1)");
    await wait(200);
    check(await ev(`!${BUTTON}`), "로그인하지 않았으면 넣지 않는다");
    await ev("render(14)");
    await until(`!!${BUTTON}`);
    await click(BUTTON);
    await ev("history.pushState({}, '', '/lives')");
    check(await until(`!${BUTTON} && !${P}`, 3000), "다른 화면으로 가면 치운다");
    await ev("history.pushState({}, '', '/fever-now')");
    check(await until(`!!${BUTTON}`, 3000), "돌아오면 다시 넣는다");
    await set({ cheeseFeatureHidden: { feverEmojiBook: false } });
    check(await ev(`!${BUTTON}`), "설정에서 끄면 뺀다");
  } finally {
    clearTimeout(deadline);
    const closed = new Promise((r) => chrome.once("exit", r));
    chrome.kill();
    await Promise.race([closed, wait(3000)]);
    try { fs.rmSync(prof, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
  }
  console.log(failed ? `\n${failed}개 실패` : "\n전부 통과");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

// 수신함 커뮤니티 사진 크게 보기(content.js): 바깥 치지직 페이지에 뜨는 화면을 실제 코드로 돌린다.
//  - 불러오는 동안 점 세 개, 문구는 읽어 주기용. 실패하면 문구가 보인다
//  - 여러 장이면 단추·방향키로 넘기고, 한 장이면 단추가 없다
//  - 열려 있는 동안 방향키·Esc 는 뒤의 페이지(플레이어)로 가지 않는다
// 사진 주소는 지어낸 값이다.
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const content = fs.readFileSync(path.join(ROOT, "src/content.js"), "utf8");
const css = fs.readFileSync(path.join(ROOT, "src/content.css"), "utf8");
const from = content.indexOf('  const INBOX_COMMUNITY_IMAGE_MESSAGE_SOURCE = ');
const code = content.slice(from, content.indexOf("  // 멀티뷰 프레임(", from));
const cssPart = css.slice(css.indexOf("html.cheese-inbox-community-lightbox-open {"), css.indexOf("@keyframes cheese-integrated-search-clips-more-pulse")) +
  css.match(/@keyframes cheese-clb-pulse \{[\s\S]*?\n\}\n/)[0];
const P = (name) => `https://nng-phinf.pstatic.net/fake/${name}`;
const svg = (w, h, color) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="${color}"/></svg>`;
// 이름 → [늦춤ms, 그림(없으면 실패)]
const IMAGES = { "a.png": [300, svg(600, 300, "teal")], "b.png": [300, svg(200, 500, "tomato")], "c.png": [50, svg(3000, 1000, "gold")], "bad.png": [50, null] };

const dir = fs.mkdtempSync(path.join(tmpdir(), "cheese-photo-lightbox-"));
const browser = spawn(process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", [
  "--headless=new", "--disable-gpu", "--no-first-run", "--remote-debugging-pipe", `--user-data-dir=${dir}`,
], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
let buffer = "", seq = 0, failed = 0;
const pending = new Map();
const listeners = [];
browser.stdio[4].on("data", (chunk) => {
  buffer += chunk;
  for (let end; (end = buffer.indexOf("\0")) >= 0;) {
    const msg = JSON.parse(buffer.slice(0, end));
    buffer = buffer.slice(end + 1);
    if (msg.method) { listeners.forEach((fn) => fn(msg)); continue; }
    const job = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) job?.reject(Error(JSON.stringify(msg.error))); else job?.resolve(msg.result);
  }
});
const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const id = ++seq;
  pending.set(id, { resolve, reject });
  browser.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (cond, label) => { console.log((cond ? "  PASS " : "  FAIL ") + label); if (!cond) failed += 1; };
const deadline = setTimeout(() => browser.kill("SIGTERM"), 60000);

(async () => {
  try {
    const { targetId } = await call("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
    const command = (m, p) => call(m, p, sessionId);
    const evaluate = async (expression) => {
      const r = await command("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails));
      return r.result.value;
    };
    const requests = [];
    const reply = (requestId, status, type, body) => command("Fetch.fulfillRequest", { requestId, responseCode: status,
      responseHeaders: [{ name: "Content-Type", value: type }, { name: "Cache-Control", value: "max-age=600" }], body: Buffer.from(body).toString("base64") }).catch(() => {});
    listeners.push(async (msg) => {
      if (msg.method !== "Fetch.requestPaused" || msg.sessionId !== sessionId) return;
      const { requestId, request: { url } } = msg.params;
      const name = url.split("/").pop();
      if (IMAGES[name]) {
        requests.push(name);
        await sleep(IMAGES[name][0]);
        return IMAGES[name][1] ? reply(requestId, 200, "image/svg+xml", IMAGES[name][1]) : reply(requestId, 404, "text/plain", "");
      }
      if (url.startsWith("https://game.naver.com/")) return reply(requestId, 200, "text/html; charset=utf-8", `<script>addEventListener("message", (e) => parent.postMessage(e.data.send, "*"))</script>`);
      return reply(requestId, 200, "text/html; charset=utf-8", `<!doctype html><meta charset="utf-8"><style>* { box-sizing: border-box } body { margin: 0; font-family: sans-serif } ${cssPart}</style>
        <button id="behind">뒤의 단추</button><iframe id="f" src="https://game.naver.com/notify?mode=layer"></iframe>`);
    });
    await command("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
    await command("Page.enable");
    await command("Emulation.setDeviceMetricsOverride", { width: 1200, height: 800, deviceScaleFactor: 1, mobile: false });
    await command("Page.navigate", { url: "https://chzzk.naver.com/lives" });
    await sleep(400);
    await evaluate(`(0, eval)(${JSON.stringify(`(() => { const IS_TOP_FRAME = true;\n${code}\n})()`)});
      window.__keys = []; document.addEventListener("keydown", (e) => window.__keys.push(e.key), true); true`);
    const open = (url, urls) => evaluate(`document.getElementById("behind").focus(); document.getElementById("f").contentWindow.postMessage({ send: { source: "cheese-inbox-community-image", type: "open", url: ${JSON.stringify(url)}, urls: ${JSON.stringify(urls)} } }, "*"); true`);
    const view = () => evaluate(`(() => { const o = document.getElementById("cheese-inbox-community-lightbox"); if (!o) return null;
      const vis = (s) => { const el = o.querySelector(s); if (!el) return false; const r = el.getBoundingClientRect(); return getComputedStyle(el).display !== "none" && r.width > 1; };
      const box = (s) => { const el = o.querySelector(s); if (!el) return null; const r = el.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(); };
      const img = o.querySelector("img");
      return { src: img?.src.split("/").pop(), alt: img?.alt, img: vis("img"), imgs: o.querySelectorAll("img").length, dots: vis(".cheese-inbox-community-lightbox-dots") ? o.querySelectorAll(".cheese-inbox-community-lightbox-dots i").length : 0,
        anim: getComputedStyle(o.querySelector(".cheese-inbox-community-lightbox-dots i")).animationName, status: o.querySelector(".cheese-inbox-community-lightbox-status").textContent, statusShown: vis(".cheese-inbox-community-lightbox-status"),
        steps: o.querySelectorAll("[data-lightbox-step]").length, count: o.querySelector(".cheese-inbox-community-lightbox-count")?.textContent ?? null,
        stage: box(".cheese-inbox-community-lightbox-stage"), next: box('[data-lightbox-step="1"]'), imgBox: box("img"), focus: document.activeElement?.getAttribute("aria-label") }; })()`);
    const key = async (k, extra = {}) => { for (const type of ["keyDown", "keyUp"]) await command("Input.dispatchKeyEvent", { type, key: k, code: k, ...extra }); };
    const click = async (selector) => {
      const [x, y] = await evaluate(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
      for (const type of ["mousePressed", "mouseReleased"]) await command("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
    };

    // ── 한 장 ──
    await open(P("a.png"), [P("a.png")]);
    await sleep(120);
    let v = await view();
    ok(v?.dots === 3 && v.anim === "cheese-clb-pulse" && !v.img && !v.statusShown && v.status === "이미지 불러오는 중", `불러오는 동안 점 세 개, 문구는 읽어 주기용 ${JSON.stringify(v)}`);
    ok(v.steps === 0 && v.count === null, "한 장이면 넘기는 단추·장수가 없다");
    if (process.env.SHOT_DIR) fs.writeFileSync(path.join(process.env.SHOT_DIR, "lightbox-loading.png"), Buffer.from((await command("Page.captureScreenshot", { format: "png" })).data, "base64"));
    await sleep(400);
    v = await view();
    ok(v.img && v.dots === 0 && v.status === "" && v.imgBox.endsWith("600,300"), "다 받으면 사진만 보인다");
    await key("ArrowRight");
    ok((await view()).src === "a.png" && (await evaluate("window.__keys.length")) === 0, "한 장이어도 방향키는 뒤의 페이지로 가지 않는다");
    await key("Escape");
    ok((await view()) === null && (await evaluate("window.__keys.length")) === 0 && (await evaluate("document.activeElement.id")) === "behind", "Esc 로 닫고 초점을 돌려준다(Esc 도 뒤로 가지 않는다)");
    await key("ArrowRight");
    ok((await evaluate("window.__keys.join()")) === "ArrowRight", "닫은 뒤에는 방향키가 페이지로 간다");

    // ── 여러 장 ──
    requests.length = 0;
    const all = [P("a.png"), P("b.png"), P("c.png"), P("bad.png")];
    await open(P("b.png"), all);
    await sleep(500);
    v = await view();
    ok(v.src === "b.png" && v.count === "2 / 4" && v.steps === 2 && v.alt.endsWith("2/4"), `누른 사진부터 연다 ${v.count}`);
    ok(requests.join() === "b.png", `넘기기 전에는 누른 사진만 받는다 ${requests}`);
    const nextAt = v.next, stage = v.stage;
    await click('[data-lightbox-step="1"]');
    v = await view();
    ok(v.src === "c.png" && v.count === "3 / 4" && v.dots === 3 && v.stage.split(",").slice(2).join() === stage.split(",").slice(2).join(), `단추로 다음 사진, 받는 동안 창 크기를 지킨다 ${stage} → ${v.stage}`);
    await sleep(250);
    v = await view();
    const [ix, , iw] = v.imgBox.split(",").map(Number);
    ok(v.img && v.next === nextAt && ix >= 58 && ix + iw <= 1200 - 58, `큰 사진도 단추를 덮지 않고 단추 자리는 그대로다 ${v.imgBox} / ${v.next}`);
    ok(v.imgs === 1 && requests.join() === "b.png,c.png,bad.png", `같은 방향 다음 사진 하나만 미리 받는다 ${requests}`);
    if (process.env.SHOT_DIR) fs.writeFileSync(path.join(process.env.SHOT_DIR, "lightbox-many.png"), Buffer.from((await command("Page.captureScreenshot", { format: "png" })).data, "base64"));
    await key("ArrowRight");
    await sleep(200);
    v = await view();
    ok(v.count === "4 / 4" && v.statusShown && v.status === "이미지를 불러오지 못했습니다." && v.dots === 0, `받지 못한 사진은 문구를 보이고 ${JSON.stringify([v.status, v.count])}`);
    await key("ArrowRight");
    await sleep(450);
    v = await view();
    ok(v.src === "a.png" && v.count === "1 / 4" && v.img && !v.statusShown, "끝에서 다음은 처음 사진이다");
    const good = () => requests.filter((x) => x !== "bad.png").join();
    const before = good();
    await key("ArrowRight");
    v = await view();
    ok(v.src === "b.png" && v.img && v.dots === 0 && requests.filter((x) => x === "b.png").length === 1, "본 사진은 다시 받지 않고 바로 보인다");
    await key("ArrowLeft");
    ok((await view()).src === "a.png" && good() === before, "방향키 왼쪽은 이전 사진(받아 둔 사진은 다시 받지 않는다)");
    // 빠르게 넘겨도 마지막에 고른 사진만 남는다
    await key("Escape");
    await open(P("a.png"), all.slice(0, 3));
    await sleep(60);
    await key("ArrowRight");
    await key("ArrowRight");
    await sleep(600);
    v = await view();
    ok(v.src === "c.png" && v.imgs === 1 && v.count === "3 / 3" && v.imgBox.split(",")[2] > 900, `받는 중에 빠르게 넘겨도 마지막 사진이 제 크기로 보인다 ${v.imgBox}`);
    const focus = [];
    for (let i = 0; i < 4; i += 1) { focus.push((await view()).focus); await key("Tab"); }
    ok(focus.join() === "닫기,이전 사진,다음 사진,닫기", `Tab 은 이 화면의 단추만 돈다 ${focus}`);
    await key("ArrowLeft", { modifiers: 1 });
    ok((await view()).src === "c.png", "Alt+방향키(뒤로 가기)는 건드리지 않는다");
    await click(".cheese-inbox-community-lightbox-close");
    ok((await view()) === null, "닫기 단추");
    await open(P("a.png"), all);
    await sleep(100);
    for (const type of ["mousePressed", "mouseReleased"]) await command("Input.dispatchMouseEvent", { type, x: 600, y: 20, button: "left", clickCount: 1 });
    ok((await view()) === null, "바깥을 누르면 닫힌다");

    // ── 믿지 못할 값 ──
    await open("https://example.com/a.png", all);
    await sleep(80);
    ok((await view()) === null, "치지직 사진 주소가 아니면 열지 않는다");
    await open(P("a.png"), ["https://example.com/x.png", "javascript:1", P("a.png"), 3]);
    await sleep(80);
    ok((await view()).steps === 0, "함께 온 목록에서 다른 주소는 뺀다");
    await key("Escape");
    await open(P("a.png"), "이상한 값");
    await sleep(80);
    ok((await view())?.steps === 0, "목록이 배열이 아니어도 누른 사진은 연다");
  } catch (error) {
    console.error(error);
    failed += 1;
  } finally {
    clearTimeout(deadline);
    const closed = new Promise((r) => browser.once("close", r));
    browser.kill();
    await closed;
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    if (failed) { console.log(`실패 ${failed}건`); process.exit(1); }
    console.log("전부 통과");
  }
})();

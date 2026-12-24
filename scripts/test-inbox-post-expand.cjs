// 수신함 커뮤니티 알림 펼쳐 보기(inboxNotifyType.js + inboxPostExpand.js): 가짜 수신함에서 실제 스크립트를 돌린다.
//  - 실측 구조(2026-12-25): li > div > a._link_ > div._thumbnail_ + div._information_(_title_·_text_·_description_)
//  - 클릭은 React 처럼 #root 한 곳에서 받아, a 안을 누르면 글 페이지로 이동한다
//  - 단건 API: 없는 글·지워진 글 404 + code 40001, 첨부가 없으면 attaches 는 null
// 채널·글·이름은 모두 지어낸 값이다.
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
const typeScript = read("src/inboxNotifyType.js");
const filterScript = read("src/inboxNotifyFilter.js");
const expandScript = read("src/inboxPostExpand.js");
const css = read("src/inboxNotifyFilter.css") + read("src/inboxPostExpand.css");

const CH = "0123456789abcdef0123456789abcdef";
const POST = "CHZZK_FOLLOWING_CHANNEL_POST_CREATED";
const link = (id) => `https://chzzk.naver.com/${CH}/community/detail/${id}`;
const item = (id, type, title, content, url) => ({ id, type, title, content, link: url });
const LONG = `<b>이번 주 안내</b>\n월요일은 쉽니다 & 화요일 8시\n<img src="https://x.test/hack.png" onerror="window.__hacked = 1"><script>window.__hacked = 1</script>\n신청 https://example.com/vote?a=1&b=2\n${"긴 글 ".repeat(80)}끝`;
const PHOTO = "https://nng-phinf.pstatic.net/fake/photo";
const comment = (content, attaches, extra = {}) => ({ code: 200, content: { comment: { content, attaches, childObjectCount: 12, deleted: false, ...extra }, buffNerf: { buffCount: 1078, nerfCount: 0 } } });
// 글 번호 → 응답(순서대로, 마지막 것은 되풀이). [상태, 내용, 늦춤ms]
const REPLIES = {
  1: [[200, comment(LONG, [
    { attachType: "PHOTO", attachValue: `${PHOTO}1.png`, extraJson: '{"width":400,"height":300}' },
    { attachType: "PHOTO", attachValue: `${PHOTO}2.png?type=w1`, extraJson: null },
    { attachType: "STICKER", attachValue: "https://storep-phinf.pstatic.net/fake/s.png", extraJson: "깨진 값" },
    { attachType: "PHOTO", attachValue: "javascript:window.__hacked=1", extraJson: null },
    { attachType: "FILE", attachValue: "https://example.com/a", extraJson: null }]), 250]],
  2: [[404, { code: 40001, message: "삭제된 댓글입니다.", content: null }]],
  3: [[500, { code: 500 }], [200, comment("다시 받은 글", null)]],
  4: [[200, comment("지운 표시", null, { deleted: true })]],
  5: [[200, comment("", [{ attachType: "PHOTO", attachValue: `${PHOTO}5.png`, extraJson: null }])]],
  6: [[200, comment("늦게 온 여섯째 글", null), 600]],
  7: [[200, comment("일곱째 글", null)]],
  8: [[200, comment("다음 묶음 글", null)]],
};
const BATCHES = [
  [item(101, "GLIVE_LIVE_OPEN", "우동님의 라이브 시작", "농장 마무리", `https://chzzk.naver.com/live/${CH}`),
    item(102, POST, "보리차님의 새 글", LONG.slice(0, 200), link(1)), item(103, POST, "구름빵님의 새 글", "지워진 글 앞부분", link(2)),
    item(104, POST, "달밤님의 새 글", "실패할 글", link(3)), item(105, POST, "초코님의 새 글", "지운 표시", link(4)),
    item(106, POST, "귤님의 새 글", "", link(5)), item(107, POST, "곶감님의 새 글", "늦은 글", link(6)),
    item(108, POST, "이상한 주소", "주소가 다름", "https://chzzk.naver.com/xyz/community/detail/1"),
    item(109, "GLIVE_VIDEO_UPLOAD", "우동님의 새 동영상", "다시보기", "https://chzzk.naver.com/video/1")],
  [item(110, POST, "호떡님의 새 글", "다음 묶음", link(8)), item(111, "GLIVE_LIVE_OPEN", "호떡님의 라이브 시작", "방송", `https://chzzk.naver.com/live/${CH}`)],
];

const pageFor = (hidden, theme, embedded) => `<!doctype html><html><head><meta charset="utf-8"><style>
* { box-sizing: border-box; } body { margin: 0; font-family: sans-serif; ${theme === "dark" ? "background: #1c1d1f; color: #9da5b6;" : ""} }
ul { list-style: none; margin: 0; padding: 0; } a { color: inherit; text-decoration: none; }
._section_12znh_15 { height: calc(100vh - 60px); overflow-x: hidden; }
._container_edpns_2 { margin-top: 15px; } ._container_edpns_2._is_layer_edpns_5 ._link_edpns_6 { padding-left: 20px; padding-right: 20px; }
._link_edpns_6 { align-items: center; width: 100%; padding: 10px 15px; display: flex; position: relative; }
._thumbnail_edpns_76 { flex: none; margin-right: 12px; width: 60px; height: 60px; border-radius: 50%; background: #8886; }
._information_edpns_26 { flex: 1; min-width: 0; font-size: 13px; line-height: 16px; }
._title_edpns_13 { display: block; } ._text_edpns_23 { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-top: 4px; font-size: 15px; line-height: 20px; }
._description_edpns_140 { margin-top: 4px; font-size: 12px; line-height: 14px; } #sentinel { height: 10px; }
${css}</style></head><body>
<div id="root"><div><ul role="tablist"><li><button role="tab" aria-selected="true">알림</button></li><li><button role="tab" aria-selected="false">게임사 메시지</button></li></ul>
<section class="_section_12znh_15"><div class="_container_edpns_2 _is_layer_edpns_5"><strong>오늘</strong><ul id="list"></ul></div><div id="sentinel"></div></section></div></div>
<script>
  window.__store = { cheeseFeatureHidden: ${JSON.stringify(hidden)} };
  window.chrome = { storage: { local: { get: async (keys) => { const o = {}; for (const k of [].concat(keys)) if (k in window.__store) o[k] = window.__store[k]; return o; } },
    onChanged: { addListener(fn) { (window.__changed ||= []).push(fn); } } } };
  window.__set = (value) => { Object.assign(window.__store, value); for (const fn of window.__changed) fn(Object.fromEntries(Object.entries(value).map(([k, v]) => [k, { newValue: v }])), "local"); };
  window.__nav = []; window.__opened = []; window.open = (...a) => { window.__opened.push(a); return null; };
  // React 처럼 root 한 곳에서 클릭을 받아 a 의 onClick 을 부른다.
  document.getElementById("root").addEventListener("click", (e) => {
    const a = e.target.closest("a._link_edpns_6");
    if (a) { e.preventDefault(); window.__nav.push(a.getAttribute("href")); } else window.__rootClicks = (window.__rootClicks || 0) + 1;
  });
  const BATCHES = ${JSON.stringify(BATCHES).replaceAll("<", "\\u003c")};
  function fill(li, it) {
    li["__reactFiber$test"] = { memoizedProps: {}, return: { memoizedProps: { service: "chzzk", item: it } } };
    let a = li.querySelector("a");
    if (!a) {
      li.innerHTML = '<div><a class="_link_edpns_6"><div class="_thumbnail_edpns_76"></div><div class="_information_edpns_26"><strong class="_title_edpns_13"> </strong><div class="_text_edpns_23"> </div><div class="_description_edpns_140"><span class="_item_edpns_158">12.25</span></div></div></a></div>';
      a = li.querySelector("a");
    }
    // React 처럼 글자 노드의 값만 바꾼다(자식은 그대로).
    a.querySelector("strong").firstChild.nodeValue = it.title;
    a.querySelector("._text_edpns_23").firstChild.nodeValue = it.content;
    a.setAttribute("href", it.link);
  }
  window.__fill = fill;
  let loaded = 0; window.__loads = 0;
  function loadMore() {
    if (loaded >= BATCHES.length) return false;
    for (const it of BATCHES[loaded]) { const li = document.createElement("li"); li.dataset.n = it.id; fill(li, it); document.getElementById("list").appendChild(li); }
    loaded += 1; window.__loads += 1; return true;
  }
  loadMore();
  const watch = () => { const io = new IntersectionObserver(([e]) => { if (!e.isIntersecting) return; io.unobserve(e.target); setTimeout(() => { if (loadMore()) watch(); }, 50); }, { threshold: 0.5 }); io.observe(document.getElementById("sentinel")); };
  watch();
  window.addEventListener("message", (e) => { if (typeof e.data?.run === "string") (0, eval)(e.data.run); });
</script>${embedded ? [typeScript, expandScript].map((s) => `<script>${s.replaceAll("</script", "<\\/script")}</script>`).join("") : ""}</body></html>`;
const PARENT = `<!doctype html><meta charset="utf-8"><iframe id="f" src="https://game.naver.com/notify?mode=layer&embedded=1" width="450" height="600"></iframe><script>window.__msgs = []; addEventListener("message", (e) => window.__msgs.push([e.origin, e.data]));</script>`;
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const dir = fs.mkdtempSync(path.join(tmpdir(), "cheese-inbox-post-expand-"));
const browser = spawn(process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", [
  "--headless=new", "--disable-gpu", "--no-first-run", "--remote-debugging-pipe", `--user-data-dir=${dir}`,
], { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
let buffer = "", seq = 0;
const pending = new Map();
const listeners = [];
browser.stdio[4].on("data", (chunk) => {
  buffer += chunk;
  for (let end; (end = buffer.indexOf("\0")) >= 0;) {
    const raw = buffer.slice(0, end);
    buffer = buffer.slice(end + 1);
    if (!raw) continue;
    const msg = JSON.parse(raw);
    if (msg.method) { listeners.forEach((fn) => fn(msg)); continue; }
    const job = pending.get(msg.id);
    if (!job) continue;
    pending.delete(msg.id);
    if (msg.error) job.reject(Error(JSON.stringify(msg.error))); else job.resolve(msg.result);
  }
});
const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const id = ++seq;
  pending.set(id, { resolve, reject });
  browser.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let failed = 0;
const ok = (cond, label) => {
  console.log((cond ? "  PASS " : "  FAIL ") + label);
  if (!cond) failed += 1;
};
const deadline = setTimeout(() => { console.log("  FAIL 시간 초과"); browser.kill("SIGTERM"); process.exit(1); }, 80000);

async function open({ hidden = {}, theme = "light", height = 900, parent = false } = {}) {
  const { targetId } = await call("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
  const command = (m, p) => call(m, p, sessionId);
  const evaluate = async (expression) => {
    const r = await command("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails));
    return r.result.value;
  };
  const requests = [];
  const seen = {};
  const fulfill = (requestId, code, type, body, encoded) => command("Fetch.fulfillRequest", { requestId, responseCode: code,
    responseHeaders: [{ name: "Content-Type", value: type }, { name: "Access-Control-Allow-Origin", value: "https://game.naver.com" }, { name: "Access-Control-Allow-Credentials", value: "true" }],
    body: encoded ? body : Buffer.from(body).toString("base64") });
  listeners.push(async (msg) => {
    if (msg.method !== "Fetch.requestPaused" || msg.sessionId !== sessionId) return;
    const { requestId, request } = msg.params;
    const { url } = request;
    if (url.startsWith("https://chzzk.naver.com/parent")) return fulfill(requestId, 200, "text/html; charset=utf-8", PARENT);
    if (url.startsWith("https://game.naver.com/notify")) return fulfill(requestId, 200, "text/html; charset=utf-8", pageFor(hidden, theme, url.includes("embedded=1")));
    if (/favicon\.ico$/.test(url)) return fulfill(requestId, 404, "text/plain", "");
    requests.push(`${request.method} ${url}`);
    const api = new RegExp(`^https://apis\\.naver\\.com/nng_main/nng_comment_api/v1/type/CHANNEL_POST/id/${CH}/comments/(\\d+)$`).exec(url);
    if (api) {
      const list = REPLIES[api[1]];
      const n = seen[api[1]] = (seen[api[1]] || 0) + 1;
      const [status, body, delay = 30] = list[Math.min(n, list.length) - 1];
      await sleep(delay);
      return fulfill(requestId, status, "application/json", JSON.stringify(body)).catch(() => {});
    }
    if (/pstatic\.net/.test(url)) return /photo2\.png\?type=w640/.test(url) ? fulfill(requestId, 404, "text/plain", "") : fulfill(requestId, 200, "image/png", PNG, true);
    return fulfill(requestId, 404, "text/plain", "");
  });
  await command("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
  await command("Emulation.setDeviceMetricsOverride", { width: 450, height, deviceScaleFactor: 2, mobile: false });
  await command("Page.enable");
  await command("Page.navigate", { url: parent ? "https://chzzk.naver.com/parent" : `https://game.naver.com/notify?mode=layer&theme=${theme}` });
  await sleep(400);
  if (!parent) {
    await evaluate(`${JSON.stringify([typeScript, filterScript, expandScript])}.forEach((src) => (0, eval)(src)); true`);
    await sleep(400);
  }
  const posts = () => requests.filter((r) => r.includes("/CHANNEL_POST/")).map((r) => r.split("/").pop());
  return { evaluate, command, requests, posts, close: () => call("Target.closeTarget", { targetId }) };
}

const info = (t, n) => t.evaluate(`(() => {
  const li = document.querySelector('li[data-n="${n}"]'); const b = li.querySelector('.cheese-noti-post-toggle'); const d = li.querySelector('.cheese-noti-post-body');
  const vis = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility === 'visible';
  const top = (el) => el ? Math.round((el.getBoundingClientRect().top - li.getBoundingClientRect().top) * 10) / 10 : null;
  const p = d?.querySelector('.cheese-noti-post-text'); let first = null;
  if (p && vis(d)) { const r = document.createRange(); r.setStart(p.firstChild, 0); r.setEnd(p.firstChild, 1); first = r.getBoundingClientRect(); }
  const pv = document.createRange(); const pt = li.querySelector('._text_edpns_23').firstChild; pv.setStart(pt, 0); pv.setEnd(pt, Math.min(1, pt.length)); const pr = pv.getBoundingClientRect();
  return { toggle: vis(b), inLink: !!b?.closest('a'), expanded: b?.getAttribute('aria-expanded') ?? null, label: b?.getAttribute('aria-label') ?? null, controls: !!b && document.getElementById(b.getAttribute('aria-controls')) === d,
    body: vis(d), html: d?.innerHTML || '', text: vis(d) ? d.innerText : '', open: li.getAttribute('data-cheese-post-open'), preview: vis(li.querySelector('._text_edpns_23')),
    at: { title: top(li.querySelector('strong')), photo: top(li.querySelector('._thumbnail_edpns_76')), icon: top(b?.querySelector('svg')) },
    first: first && [Math.round((first.left - pr.left) * 10) / 10, Math.round((first.top + first.height / 2 - pr.top - pr.height / 2) * 10) / 10],
    inline: li.hasAttribute('data-cheese-post-inline'), date: vis(li.querySelector('._description_edpns_140')), bodyDate: d?.querySelector('.cheese-noti-post-date')?.textContent ?? null, lift: li.style.length,
    row: Math.round(li.querySelector('a').getBoundingClientRect().height), type: li.dataset.cheeseNotiType || '', post: li.getAttribute('data-cheese-noti-post') };
})()`);
const toggle = (t, n) => t.evaluate(`document.querySelector('li[data-n="${n}"] .cheese-noti-post-toggle').click(); true`);

(async () => {
  try {
    // 종류별 칩을 끈 상태에서 돌린다(칩이 꺼져도 펼치기는 동작해야 한다).
    const t = await open({ hidden: { inboxNotifyFilter: true }, height: 560 });
    ok(!(await t.evaluate("!!document.getElementById('cheese-inbox-noti-filter')")) && (await info(t, 102)).type === POST, "칩을 꺼도 알림 종류와 글 번호가 붙는다");
    const has = [];
    for (const n of [101, 102, 103, 106, 108, 109]) has.push((await info(t, n)).toggle ? n : 0);
    ok(has.join() === "0,102,103,106,0,0", `커뮤니티 알림에만 단추가 붙는다(주소 모양이 다르면 붙이지 않는다) ${has}`);
    let s = await info(t, 102);
    ok(s.expanded === "false" && s.controls && !s.body && !s.inLink && s.label === "커뮤니티 글 펼치기", "단추는 링크 밖에 있고 접힌 상태로 시작한다");
    ok(s.row === 80 && (await info(t, 101)).row === 80, `단추가 있어도 알림 높이는 같다(${s.row}px)`);
    ok(t.requests.length === 0, "펼치기 전에는 아무 요청도 보내지 않는다");
    const closed = JSON.stringify(s.at);

    await toggle(t, 102);
    await sleep(80);
    s = await info(t, 102);
    ok(s.expanded === "true" && s.open === "loading" && /cheese-noti-post-skeleton/.test(s.html) && s.preview, "받는 동안: 막대를 보이고 한 줄 미리보기는 그대로 둔다");
    await sleep(500);
    s = await info(t, 102);
    ok(s.open === "ready" && !s.preview && s.text.includes("끝") && s.text.length > 300, `글 전체를 보여 주고 같은 글의 한 줄 미리보기는 뺀다(${s.text.length}자)`);
    ok(JSON.stringify(s.at) === closed && s.row === 80, `펼쳐도 제목·프로필·화살표는 움직이지 않는다 ${closed} → ${JSON.stringify(s.at)}`);
    ok(s.inline && Math.abs(s.first[0]) < 0.6 && Math.abs(s.first[1]) < 0.6, `글은 한 줄 미리보기가 있던 자리에서 이어진다 ${JSON.stringify(s.first)}`);
    ok(!s.date && s.bodyDate === "12.25", `글이 덮는 날짜는 글 끝에 적는다(${s.bodyDate})`);
    const over = await t.evaluate(`(() => { const li = document.querySelector('li[data-n="102"]'); const b = li.querySelector('.cheese-noti-post-toggle').getBoundingClientRect();
      const r = document.createRange(); r.selectNodeContents(li.querySelector('.cheese-noti-post-text')); const icon = li.querySelector('.cheese-noti-post-toggle svg').getBoundingClientRect();
      const hit = (x, y) => document.elementFromPoint(x, y)?.closest('.cheese-noti-post-toggle, .cheese-noti-post-body, a')?.className.split(' ')[0];
      const photo = li.querySelector('._thumbnail_edpns_76').getBoundingClientRect();
      return { text: [...r.getClientRects()].some((x) => x.right > icon.left && x.top < icon.bottom), icon: hit(icon.left + 10, icon.top + 10), photo: hit(photo.left + 30, photo.bottom - 6), body: hit(photo.right + 40, b.bottom + 30) }; })()`);
    ok(!over.text && over.icon === "cheese-noti-post-toggle" && over.photo === "_link_edpns_6" && over.body === "cheese-noti-post-body",
      `글이 화살표를 덮지 않고, 프로필 아래쪽은 그대로 알림 링크다 ${JSON.stringify(over)}`);
    ok(s.text.includes("<b>이번 주 안내</b>") && s.text.includes("월요일은 쉽니다 & 화요일 8시\n") && s.text.includes("<script>"), "글 속 태그 모양 글자는 쓴 그대로 보인다(줄바꿈 유지)");
    const safe = await t.evaluate(`(() => { const d = document.querySelector('li[data-n="102"] .cheese-noti-post-body'); return { hacked: window.__hacked ?? null, script: d.querySelectorAll('script, b').length, imgs: [...d.querySelectorAll('img')].map((i) => i.getAttribute('src')), links: [...d.querySelectorAll('a')].map((a) => [a.getAttribute('href'), a.target, a.rel]) }; })()`);
    ok(safe.hacked === null && safe.script === 0 && !safe.imgs.some((x) => /hack|javascript/.test(x)) && !t.requests.some((r) => /hack/.test(r)), "글 속 HTML 은 실행되지 않는다");
    ok(JSON.stringify(safe.links) === JSON.stringify([["https://example.com/vote?a=1&b=2", "_blank", "noopener noreferrer"]]), `주소만 새 탭 링크가 된다 ${JSON.stringify(safe.links)}`);
    ok(safe.imgs.length === 3 && safe.imgs[0] === `${PHOTO}1.png?type=w640` && safe.imgs[1] === `${PHOTO}2.png?type=w1` && safe.imgs[2].includes("storep-phinf"),
      `사진 2·스티커 1(작은 그림을 못 받으면 원본, 모르는 첨부·안전하지 않은 주소는 뺀다) ${JSON.stringify(safe.imgs)}`);
    const stats = await t.evaluate(`[...document.querySelectorAll('li[data-n="102"] .cheese-noti-post-stat')].map((x) => x.textContent).join('|')`);
    ok(stats === "버프 1,078|댓글 12", `버프·댓글 수를 보여 준다(${stats})`);
    ok((await t.evaluate("window.__nav.length")) === 0 && !(await t.evaluate("window.__rootClicks || 0")), "단추를 눌러도 치지직 이동은 일어나지 않는다");
    ok(s.label === "커뮤니티 글 접기", "펼치면 단추 이름이 '접기'로 바뀐다");

    await t.evaluate(`document.querySelector('li[data-n="102"] .cheese-noti-post-photo').click(); window.__img = document.querySelector('li[data-n="102"] img'); document.querySelector('li[data-n="102"] .cheese-noti-post-text').click(); true`);
    ok(JSON.stringify(await t.evaluate("window.__opened")) === JSON.stringify([[`${PHOTO}1.png`, "_blank", "noopener"]]), "사진을 누르면 원본을 연다(수신함이 탭으로 열린 경우)");
    ok((await t.evaluate("window.__nav.length")) === 0, "펼친 글을 눌러도 이동하지 않는다");
    await t.evaluate(`document.querySelector('li[data-n="102"] a._link_edpns_6 strong').click(); true`);
    ok(JSON.stringify(await t.evaluate("window.__nav")) === JSON.stringify([link(1)]), "알림의 다른 곳을 누르면 치지직 원래 이동 그대로다");

    await toggle(t, 102);
    s = await info(t, 102);
    ok(s.expanded === "false" && !s.body && s.open === null && s.preview && s.date && !s.inline && s.lift === 0 && JSON.stringify(s.at) === closed, "접으면 처음 모습으로 돌아간다");
    await toggle(t, 102);
    s = await info(t, 102);
    ok(s.open === "ready" && t.posts().join() === "1" && (await t.evaluate(`window.__img === document.querySelector('li[data-n="102"] img')`)), "다시 펼치면 받아 둔 글을 쓴다(요청 1번)");

    // 키보드
    await t.evaluate(`document.querySelector('li[data-n="102"] .cheese-noti-post-toggle').focus(); true`);
    for (const type of ["keyDown", "keyUp"]) await t.command("Input.dispatchKeyEvent", { type, key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: type === "keyDown" ? "\r" : undefined });
    await sleep(50);
    ok((await info(t, 102)).expanded === "false" && (await t.evaluate("window.__nav.length")) === 1, "키보드(Enter)로도 접고 펼친다");

    await toggle(t, 103);
    await toggle(t, 105);
    await toggle(t, 106);
    await sleep(200);
    s = await info(t, 103);
    ok(s.open === "gone" && s.text.trim() === "지워졌거나 볼 수 없는 글입니다." && s.preview && !/다시 시도/.test(s.text), "지워진 글: 안내만 보이고 알림에 온 한 줄은 남긴다");
    ok((await info(t, 105)).open === "gone", "지운 표시가 온 글도 지워진 글로 본다");
    s = await info(t, 106);
    ok(s.open === "ready" && /<img class="is-photo"/.test(s.html) && !/cheese-noti-post-text/.test(s.html) && !s.inline && s.date && s.bodyDate === null, "사진만 있는 글은 사진만 보여 주고 알림 줄은 그대로 둔다");

    await toggle(t, 104);
    await sleep(200);
    s = await info(t, 104);
    ok(s.open === "failed" && /글을 불러오지 못했습니다\./.test(s.text) && s.preview, "실패하면 안내와 '다시 시도'를 보인다");
    await t.evaluate(`document.querySelector('li[data-n="104"] .cheese-noti-post-retry').click(); true`);
    await sleep(200);
    s = await info(t, 104);
    ok(s.open === "ready" && s.text.startsWith("다시 받은 글") && t.posts().filter((x) => x === "3").length === 2, "'다시 시도'로 글을 받는다");
    ok(await t.evaluate(`document.activeElement === document.querySelector('li[data-n="104"] .cheese-noti-post-toggle')`), "다시 시도한 뒤 초점은 펼치기 단추에 남는다");

    // li 재사용: 받는 동안 같은 li 가 다른 알림이 된다. 늦게 온 글이 엉뚱한 알림에 남지 않아야 한다.
    await toggle(t, 107);
    await sleep(80);
    await t.evaluate(`window.__fill(document.querySelector('li[data-n="107"]'), ${JSON.stringify(item(207, POST, "약과님의 새 글", "일곱째", link(7)))}); true`);
    await sleep(100);
    s = await info(t, 107);
    ok(s.post === `${CH}/7` && s.expanded === "false" && !s.body && s.html === "", "같은 li 가 다른 글이 되면 접힌 새 알림으로 바뀐다");
    await sleep(700);
    s = await info(t, 107);
    ok(!s.body && !/여섯째/.test(s.html), "늦게 온 앞 글이 그 자리에 나타나지 않는다");
    await toggle(t, 107);
    await sleep(150);
    ok((await info(t, 107)).text.startsWith("일곱째 글"), "바뀐 알림을 펼치면 그 글을 보여 준다");
    await t.evaluate(`window.__fill(document.querySelector('li[data-n="107"]'), ${JSON.stringify(item(307, "GLIVE_LIVE_OPEN", "약과님의 라이브 시작", "방송", `https://chzzk.naver.com/live/${CH}`))}); true`);
    await sleep(100);
    s = await info(t, 107);
    ok(!s.toggle && !s.body && s.post === null && s.open === null && s.preview, "다른 종류의 알림이 되면 단추와 글을 모두 걷는다");
    await t.evaluate(`window.__fill(document.querySelector('li[data-n="107"]'), ${JSON.stringify(item(107, POST, "곶감님의 새 글", "늦은 글", link(6)))}); true`);
    await sleep(100);
    s = await info(t, 107);
    ok(s.open === "ready" && s.text.startsWith("늦게 온 여섯째 글") && t.posts().filter((x) => x === "6").length === 1, "펼쳐 둔 글의 알림이 다시 그려지면 받아 둔 글로 펼친 채 돌아온다");

    // 더 불러오기
    ok((await t.evaluate("window.__loads")) === 1, "아직 목록 끝까지 내리지 않아 다음 묶음을 받지 않았다");
    await t.evaluate(`document.querySelector('section').scrollTo(0, 99999); true`);
    await sleep(400);
    ok((await t.evaluate("window.__loads")) === 2 && (await info(t, 110)).toggle && !(await info(t, 111)).toggle, "목록 끝까지 내리면 치지직이 이어 받고, 새 커뮤니티 알림에도 단추가 붙는다");
    ok((await info(t, 104)).open === "ready", "이어 받아도 펼친 글은 그대로다");
    ok(!t.requests.some((r) => /notification/.test(r)) && t.requests.every((r) => r.startsWith("GET ")), "읽음 처리 요청을 보내지 않는다(GET 만)");

    // 끄고 켜기
    await t.evaluate(`window.__set({ cheeseFeatureHidden: { inboxNotifyFilter: true, inboxPostExpand: true } }); true`);
    await sleep(150);
    const off = await t.evaluate(`({ ui: document.querySelectorAll('[class*="cheese-noti-post"], [data-cheese-noti-post], [data-cheese-post-open], [data-cheese-noti-type]').length, on: document.documentElement.hasAttribute('data-cheese-noti-expand') })`);
    ok(off.ui === 0 && !off.on, `끄면 단추·글·표시를 모두 걷는다 ${JSON.stringify(off)}`);
    await t.evaluate(`window.__set({ cheeseFeatureHidden: {} }); true`);
    await sleep(300);
    s = await info(t, 102);
    ok(s.toggle && s.expanded === "false" && (await t.evaluate("!!document.getElementById('cheese-inbox-noti-filter')")), "다시 켜면 바로 붙고, 칩과 함께 돌아간다");
    await toggle(t, 102);
    await sleep(500);
    await t.evaluate(`document.querySelector('[data-noti-chip="live"]').click(); true`);
    await sleep(150);
    s = await info(t, 102);
    ok(!s.toggle && !s.body, "라이브 칩을 고르면 커뮤니티 알림은 펼친 글까지 숨는다");
    await t.evaluate(`document.querySelector('[data-noti-chip="post"]').click(); true`);
    await sleep(150);
    s = await info(t, 102);
    ok(s.body && s.open === "ready" && !(await info(t, 101)).preview, "커뮤니티 칩에서는 펼친 채 보이고 다른 종류는 숨는다");
    await t.evaluate(`window.__set({ cheeseMasterEnabled: false }); true`);
    await sleep(150);
    ok(!(await info(t, 102)).toggle, "확장을 끄면 걷는다");
    await t.close();

    // 수신함은 바깥 치지직 페이지의 iframe 이다: 사진은 바깥 페이지가 크게 보여 준다.
    const p = await open({ parent: true });
    await sleep(600);
    const run = (code) => p.evaluate(`document.getElementById('f').contentWindow.postMessage({ run: ${JSON.stringify(code)} }, '*'); true`);
    await run(`document.querySelector('li[data-n="106"] .cheese-noti-post-toggle').click()`);
    await sleep(300);
    await run(`document.querySelector('li[data-n="106"] .cheese-noti-post-photo').click()`);
    await sleep(200);
    const msgs = await p.evaluate("window.__msgs");
    ok(JSON.stringify(msgs) === JSON.stringify([["https://game.naver.com", { source: "cheese-inbox-community-image", type: "open", url: `${PHOTO}5.png`, urls: [`${PHOTO}5.png`] }]]), `iframe 안에서는 바깥 페이지에 원본 주소를 넘긴다 ${JSON.stringify(msgs)}`);
    await run(`document.querySelector('li[data-n="102"] .cheese-noti-post-toggle').click()`);
    await sleep(700);
    await run(`document.querySelectorAll('li[data-n="102"] .cheese-noti-post-photo')[1].click()`);
    await sleep(200);
    const many = (await p.evaluate("window.__msgs"))[1]?.[1];
    ok(many?.url === `${PHOTO}2.png?type=w1` && many.urls.join() === `${PHOTO}1.png,${PHOTO}2.png?type=w1`, `여러 장이면 같은 글의 사진 주소를 함께 넘긴다(스티커는 뺀다) ${JSON.stringify(many?.urls)}`);
    ok(/event\.data\?\.source === INBOX_COMMUNITY_IMAGE_MESSAGE_SOURCE &&/.test(read("src/content.js")), "바깥 페이지(content.js)가 그 신호를 받는다");
    await p.close();

    const manifest = JSON.parse(read("manifest.json"));
    const entry = manifest.content_scripts.find((c) => c.js.includes("src/inboxPostExpand.js"));
    ok(entry?.matches.join() === "https://game.naver.com/notify*" && entry.css.includes("src/inboxPostExpand.css"), "매니페스트: 수신함 문서에만 들어간다");
    ok(/data-feature="inboxPostExpand"\s+data-feature-inverted/.test(read("settings.html")), "설정에 스위치가 있다");

    // 화면 확인용 사진(scratch 에만)
    if (process.env.SHOT_DIR) {
      for (const theme of ["light", "dark"]) {
        const v = await open({ theme, height: 1250 });
        for (const n of [102, 103, 104, 106, 107]) await toggle(v, n);
        await sleep(300);
        const shot = await v.command("Page.captureScreenshot", { format: "png" });
        fs.writeFileSync(path.join(process.env.SHOT_DIR, `post-expand-${theme}.png`), Buffer.from(shot.data, "base64"));
        await v.close();
      }
    }
  } catch (error) {
    console.error(error);
    failed += 1;
  } finally {
    clearTimeout(deadline);
    browser.kill("SIGTERM");
    if (failed) {
      console.log(`실패 ${failed}건`);
      process.exit(1);
    }
    console.log("전부 통과");
  }
})();

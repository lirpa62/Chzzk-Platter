// 수신함 '알림' 탭 종류별 보기(inboxNotifyType.js + inboxNotifyFilter.js): 가짜 수신함에서 실제 두 스크립트를 돌린다.
//  - 실측 구조: div._container_ > strong._timestamp_ + ul._wrapper_ > li, li 바로 위 컴포넌트 props.item.type
//  - 머리·탭 줄은 고정, 목록 칸(section)이 위 여백 89px 를 두고 스크롤
//  - 치지직처럼 목록 끝 div 가 보이면(IntersectionObserver 0.5) 10개씩 더 붙인다
// 알림 제목은 지어낸 값이다.
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
const mainScript = read("src/inboxNotifyType.js");
const filterScript = read("src/inboxNotifyFilter.js");
const css = read("src/inboxNotifyFilter.css");

// 첫 묶음 10개: 동영상 6·라이브 3·커뮤니티 1(구독권 선물·드롭스 없음). 다음 묶음에 선물·드롭스.
const BATCHES = [
  [["today", "GLIVE_VIDEO_UPLOAD"], ["today", "GLIVE_LIVE_OPEN"], ["today", "GLIVE_VIDEO_UPLOAD"], ["today", "GLIVE_VIDEO_UPLOAD"],
    ["week", "GLIVE_VIDEO_UPLOAD"], ["week", "GLIVE_LIVE_OPEN"], ["week", "CHZZK_FOLLOWING_CHANNEL_POST_CREATED"],
    ["week", "GLIVE_VIDEO_UPLOAD"], ["week", "GLIVE_LIVE_OPEN"], ["week", "GLIVE_VIDEO_UPLOAD"]],
  [["month", "GLIVE_VIDEO_UPLOAD"], ["month", "CHZZK_SUBSCRIPTION_GIFT"], ["month", "GLIVE_VIDEO_UPLOAD"], ["month", "CHZZK_DROPS_REWARD"],
    ["month", "GLIVE_VIDEO_UPLOAD"], ["month", "GLIVE_VIDEO_UPLOAD"], ["month", "GLIVE_VIDEO_UPLOAD"], ["month", "GLIVE_VIDEO_UPLOAD"],
    ["month", "GLIVE_VIDEO_UPLOAD"], ["month", "NNG_SOMETHING_ELSE"]],
];

const pageFor = (hidden, theme) => `<!doctype html><html><head><meta charset="utf-8"><style>
body { margin: 0; font-family: sans-serif; ${theme === "dark" ? "background: #141517; color: #fff;" : ""} }
._container_12znh_2 { display: flex; flex-direction: column; height: 100vh; }
._header_12znh_8 { position: fixed; top: 0; left: 0; right: 0; height: 48px; z-index: 3000; background: ${theme === "dark" ? "#141517" : "#fff"}; display: flex; align-items: center; justify-content: center; }
._tabs { position: fixed; top: 48px; left: 0; right: 0; height: 41px; z-index: 3000; display: flex; list-style: none; margin: 0; padding: 0 10px; background: ${theme === "dark" ? "#141517" : "#fff"}; }
._tab_btn { padding: 10px 15px; font-size: 18px; border: 0; background: none; color: inherit; font-family: "Test Tab Font", serif; } ._tab_btn[aria-selected="true"] { font-weight: 700; }
._section_12znh_15 { flex: 1; padding: 89px 0 20px; overflow-x: hidden; }
._container_lyb4o_2 { margin-top: 15px; } ._timestamp_lyb4o_5 { display: block; padding: 0 20px; font-size: 13px; }
._wrapper_lyb4o_44 { margin: 8px 0 0; padding: 0; list-style: none; }
._wrapper_lyb4o_44 li a { display: flex; gap: 10px; padding: 10px 20px; color: inherit; text-decoration: none; }
._wrapper_lyb4o_44 li i { width: 56px; height: 32px; border-radius: 4px; background: #8884; flex: none; }
#sentinel { height: 10px; }
${css}</style></head><body>
<div id="root"><div class="_container_12znh_2"><div class="_header_12znh_8">알림</div>
<ul role="tablist" class="_tabs"><li><button role="tab" class="_tab_btn" aria-selected="true">알림</button></li><li><button role="tab" class="_tab_btn" aria-selected="false">게임사 메시지</button></li></ul>
<section class="_section_12znh_15"><div id="list"></div><div id="sentinel"></div></section></div></div>
<script>
  window.__store = { cheeseFeatureHidden: ${JSON.stringify(hidden)} };
  window.chrome = { storage: { local: { get: async (keys) => { const o = {}; for (const k of [].concat(keys)) if (k in window.__store) o[k] = window.__store[k]; return o; } },
    onChanged: { addListener(fn) { window.__onChanged = fn; } } } };
  const BATCHES = ${JSON.stringify(BATCHES)};
  const HEAD = { today: "오늘", week: "최근 일주일", month: "최근 한달" };
  let loaded = 0;
  window.__loads = 0;
  // 치지직처럼: 묶음마다 날짜 묶음 상자에 li 를 붙이고, li 에 React 내부 값을 흉내 낸 속성을 둔다.
  function loadMore() {
    if (loaded >= BATCHES.length) return false;
    for (const [group, type] of BATCHES[loaded]) {
      let box = document.querySelector('[data-group="' + group + '"]');
      if (!box) {
        box = document.createElement("div");
        box.className = "_container_lyb4o_2 _is_layer_lyb4o_5";
        box.dataset.group = group;
        box.innerHTML = '<strong class="_timestamp_lyb4o_5">' + HEAD[group] + '</strong><ul class="_wrapper_lyb4o_44"></ul>';
        document.getElementById("list").appendChild(box);
      }
      const li = document.createElement("li");
      li.innerHTML = '<div><a class="_link_lyb4o_6" href="#"><i></i><span>가짜 알림 ' + type + '</span></a></div>';
      li["__reactFiber$test"] = { memoizedProps: { children: null }, return: { memoizedProps: { service: "chzzk", item: { type } } } };
      box.querySelector("ul").appendChild(li);
    }
    loaded += 1;
    window.__loads += 1;
    return true;
  }
  loadMore();
  const sentinel = document.getElementById("sentinel");
  const watch = () => {
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.unobserve(e.target);
      setTimeout(() => { if (loadMore()) watch(); }, 50);
    }, { root: null, threshold: 0.5 });
    io.observe(sentinel);
  };
  watch();
</script></body></html>`;

const dir = fs.mkdtempSync(path.join(tmpdir(), "cheese-inbox-noti-filter-"));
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
const deadline = setTimeout(() => { console.log("  FAIL 시간 초과"); browser.kill("SIGTERM"); process.exit(1); }, 60000);

async function open({ hidden = {}, theme = "light", height = 520 } = {}) {
  const { targetId } = await call("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
  const command = (m, p) => call(m, p, sessionId);
  const evaluate = async (expression) => {
    const r = await command("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails));
    return r.result.value;
  };
  const requests = [];
  listeners.push(async (msg) => {
    if (msg.method !== "Fetch.requestPaused" || msg.sessionId !== sessionId) return;
    const { requestId, request } = msg.params;
    if (request.url.startsWith("https://game.naver.com/notify")) {
      await command("Fetch.fulfillRequest", { requestId, responseCode: 200,
        responseHeaders: [{ name: "Content-Type", value: "text/html; charset=utf-8" }],
        body: Buffer.from(pageFor(hidden, theme)).toString("base64") });
    } else {
      if (!/favicon\.ico$/.test(request.url)) requests.push(`${request.method} ${request.url}`);
      await command("Fetch.fulfillRequest", { requestId, responseCode: 404, body: "" });
    }
  });
  await command("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
  await command("Emulation.setDeviceMetricsOverride", { width: 450, height, deviceScaleFactor: 2, mobile: false });
  await command("Page.enable");
  await command("Page.navigate", { url: `https://game.naver.com/notify?mode=layer&theme=${theme}` });
  await sleep(400);
  await evaluate(`${JSON.stringify([mainScript, filterScript])}.forEach((src) => (0, eval)(src)); true`);
  await sleep(500);
  return { evaluate, command, requests, close: () => call("Target.closeTarget", { targetId }) };
}

const state = (t) => t.evaluate(`(() => {
  const vis = (el) => !!el && el.getClientRects().length > 0;
  const lis = [...document.querySelectorAll('#list li')];
  const bar = document.getElementById('cheese-inbox-noti-filter');
  return {
    bar: !!bar, barFirst: bar?.parentElement?.firstElementChild === bar, barVisible: vis(bar), barTop: bar ? getComputedStyle(bar).top : '',
    barPos: bar ? getComputedStyle(bar).position : '', barY: bar ? Math.round(bar.getBoundingClientRect().top) : -1,
    chips: [...document.querySelectorAll('#cheese-inbox-noti-filter [data-noti-chip]')].map((b) => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')),
    tagged: lis.filter((li) => li.dataset.cheeseNotiType).length, total: lis.length,
    shown: lis.filter(vis).map((li) => li.dataset.cheeseNotiType),
    heads: [...document.querySelectorAll('._timestamp_lyb4o_5')].filter(vis).map((h) => h.textContent),
    note: (() => { const n = document.querySelector('.cheese-noti-filter-empty'); return n && !n.hidden ? n.textContent : ''; })(),
    loads: window.__loads,
    on: document.documentElement.hasAttribute('data-cheese-noti-filter'),
  };
})()`);
const click = (t, key) => t.evaluate(`document.querySelector('#cheese-inbox-noti-filter [data-noti-chip="${key}"]').click(); true`);

(async () => {
  try {
    const t = await open();
    let s = await state(t);
    ok(s.bar && s.barFirst && s.barVisible, "알림 탭 목록 맨 위에 칩 줄을 둔다");
    ok(JSON.stringify(s.chips) === JSON.stringify(["전체*", "라이브", "동영상", "구독권 선물", "커뮤니티", "드롭스"]), `칩: ${s.chips.join(" · ")}`);
    // 확장 탭이 없으면 수신함이 치지직 기본 450px 이라 끝의 '드롭스' 칩이 잘렸다 → 좁을 때만 칩을 줄인다.
    const fit = await t.evaluate(`(() => { const c = document.querySelector('#cheese-inbox-noti-filter .cheese-noti-filter-chips'); return { client: c.clientWidth, scroll: c.scrollWidth, pad: getComputedStyle(c.firstElementChild).paddingLeft }; })()`);
    ok(fit.scroll <= fit.client && fit.pad === "9px", `450px 패널에서도 칩이 모두 들어간다(${fit.scroll}/${fit.client}px, 여백 ${fit.pad})`);
    ok(/container-type: inline-size;/.test(css) && /@container \(max-width: 440px\) \{[\s\S]{0,200}padding: 0 9px;/.test(css), "넓힌 패널(500px)은 원래 크기, 좁을 때만 줄인다");
    ok(s.barPos === "sticky" && s.barTop === "0px" && s.barY === 89, `내려도 고정 탭 줄 바로 아래(89px)에 남는다(top ${s.barTop}, 위치 ${s.barY})`);
    ok(s.tagged === s.total && s.total === 10, `항목마다 종류가 붙는다(${s.tagged}/${s.total})`);
    ok(s.shown.length === 10, "처음에는 전체가 보인다");
    const scrolled = await t.evaluate(`(() => { const sec = document.querySelector('section'); sec.scrollTop = 200; const y = Math.round(document.getElementById('cheese-inbox-noti-filter').getBoundingClientRect().top); const top = sec.scrollTop; sec.scrollTop = 0; return { y, top }; })()`);
    ok(scrolled.top > 0 && scrolled.y === 89, `목록을 내려도 칩 줄은 탭 줄 바로 아래에 남는다(내린 ${scrolled.top}px, 위치 ${scrolled.y})`);

    await click(t, "live");
    await sleep(200);
    s = await state(t);
    ok(s.shown.length === 3 && s.shown.every((x) => x === "GLIVE_LIVE_OPEN"), `라이브: 라이브 알림만 보인다(${s.shown.length}개)`);
    const cover = await t.evaluate(`(() => { const bar = document.getElementById('cheese-inbox-noti-filter').getBoundingClientRect(); const first = [...document.querySelectorAll('#list li')].find((li) => li.getClientRects().length); const head = [...document.querySelectorAll('._timestamp_lyb4o_5')].find((h) => h.getClientRects().length); return { barBottom: Math.round(bar.bottom), first: Math.round(first.getBoundingClientRect().top), head: Math.round(head.getBoundingClientRect().top) }; })()`);
    ok(cover.head >= cover.barBottom && cover.first >= cover.barBottom, `첫 묶음 머리·항목이 칩 줄 아래에 있다(칩 줄 끝 ${cover.barBottom}, 머리 ${cover.head}, 항목 ${cover.first})`);
    ok(JSON.stringify(s.heads) === JSON.stringify(["오늘", "최근 일주일"]), `날짜 묶음 머리는 남은 항목이 있는 것만(${s.heads.join(", ")})`);

    await click(t, "post");
    await sleep(200);
    s = await state(t);
    ok(JSON.stringify(s.heads) === JSON.stringify(["최근 일주일"]) && s.shown.length === 1, "커뮤니티: 항목이 없는 '오늘' 묶음은 머리째 숨긴다");

    await click(t, "gift");
    await sleep(900);
    s = await state(t);
    ok(s.loads === 2, `거른 뒤 목록 끝이 보이면 치지직이 다음 묶음을 이어 받는다(묶음 ${s.loads}개)`);
    ok(s.shown.length === 1 && s.shown[0] === "CHZZK_SUBSCRIPTION_GIFT" && !s.note, "구독권 선물: 다음 묶음에서 온 선물 알림이 보인다");
    ok(JSON.stringify(s.heads) === JSON.stringify(["최근 한달"]), "선물이 있는 묶음 머리만 보인다");

    await click(t, "drops");
    await sleep(200);
    s = await state(t);
    ok(s.shown.length === 1 && s.shown[0] === "CHZZK_DROPS_REWARD", "드롭스: 드롭스 알림만");

    await t.evaluate(`document.querySelectorAll('#list li').forEach((li) => { if (li.dataset.cheeseNotiType === 'CHZZK_DROPS_REWARD') li.remove(); }); true`);
    await sleep(300);
    s = await state(t);
    ok(s.note === "불러온 알림 중 '드롭스' 알림이 없습니다." && s.heads.length === 0, `없으면 안내를 보인다("${s.note}")`);

    await click(t, "");
    await sleep(200);
    s = await state(t);
    ok(s.shown.length === s.total && s.heads.length === 3 && !s.note, "전체: 모두(다섯 종류 밖의 알림도) 다시 보인다");

    await t.evaluate(`(() => { const [a, b] = document.querySelectorAll('[role="tab"]'); a.setAttribute('aria-selected', 'false'); b.setAttribute('aria-selected', 'true'); })()`);
    await sleep(300);
    s = await state(t);
    ok(s.bar && !s.barVisible, "게임사 메시지 탭에서는 칩 줄을 숨긴다");
    // 다시 '알림'(가짜 탭은 React 처럼 aria 를 직접 바꾸지 않으므로 누르기 + 상태 맞추기)
    await t.evaluate(`(() => { const [a, b] = document.querySelectorAll('._tab_btn'); a.setAttribute('aria-selected', 'true'); b.setAttribute('aria-selected', 'false'); a.click(); })()`);
    await sleep(300);
    ok((await state(t)).barVisible, "'알림' 탭으로 돌아오면 칩 줄이 다시 보인다");

    // 확장 탭(드롭스처럼): 열릴 때 치지직 탭 aria 를 false 로 내리고 자기 section 을 같은 부모 끝에 붙인다.
    await t.evaluate(`(() => {
      const list = document.querySelector('[role="tablist"]');
      const li = document.createElement('li');
      li.innerHTML = '<button role="tab" class="_tab_btn" id="cheese-inbox-drops-tab" aria-selected="false">드롭스</button>';
      list.appendChild(li);
      const sec = document.createElement('section');
      sec.id = 'cheese-inbox-drops-section';
      document.querySelector('section').parentElement.appendChild(sec);
      li.firstChild.addEventListener('click', () => {
        list.querySelectorAll('button[role="tab"]').forEach((b) => b.setAttribute('aria-selected', String(b === li.firstChild)));
      });
      li.firstChild.click();
    })()`);
    await sleep(300);
    ok(!(await state(t)).barVisible, "확장 탭이 열려 있으면 칩 줄을 숨긴다");
    // 치지직 '알림'을 다시 누름: 이미 선택된 탭이라 React 는 aria-selected 를 되돌리지 않는다(여기서도 그대로 둔다).
    await t.evaluate(`(() => { document.getElementById('cheese-inbox-drops-tab').setAttribute('aria-selected', 'false'); document.querySelector('._tab_btn').click(); })()`);
    await sleep(300);
    s = await state(t);
    ok(s.barVisible && s.shown.length === s.total, "확장 탭에서 '알림'으로 돌아오면(치지직 aria 가 false 로 남아도) 칩 줄이 다시 보인다");

    // 치지직이 목록 칸을 새로 그려 확장 section 뒤에 붙인 경우
    await t.evaluate(`(() => {
      const old = [...document.querySelectorAll('section')].find((x) => !x.id);
      const fresh = document.createElement('section');
      fresh.className = old.className;
      fresh.innerHTML = '<div id="list2"></div>';
      fresh.querySelector('#list2').append(...old.querySelector('#list').children);
      old.remove();
      document.getElementById('cheese-inbox-drops-section').after(fresh);
    })()`);
    await sleep(400);
    const placed = await t.evaluate(`(() => { const bar = document.getElementById('cheese-inbox-noti-filter'); return { inNative: !!bar && !bar.parentElement.id && bar.parentElement.tagName === 'SECTION', inDrops: !!document.querySelector('#cheese-inbox-drops-section #cheese-inbox-noti-filter'), visible: !!bar && bar.getClientRects().length > 0 }; })()`);
    ok(placed.inNative && !placed.inDrops && placed.visible, `치지직이 목록 칸을 확장 section 뒤에 새로 그려도 칩 줄은 치지직 목록 칸으로 간다 ${JSON.stringify(placed)}`);
    const font = await t.evaluate(`(() => { const chip = document.querySelector('.cheese-noti-filter-chip'); const tab = document.querySelector('._tab_btn'); return { chip: getComputedStyle(chip).fontFamily, tab: getComputedStyle(tab).fontFamily }; })()`);
    ok(font.chip === font.tab, `칩 글꼴은 치지직 탭 글꼴(드롭스 칩과 같은 방식): ${font.chip}`);
    ok(t.requests.length === 0, `요청을 보내지 않는다(${t.requests.join(", ") || "0건"})`);
    await t.close();

    const off = await open({ hidden: { inboxNotifyFilter: true } });
    s = await state(off);
    ok(!s.bar && !s.on && s.tagged === 0, "끄면 칩 줄도 종류 표시도 없다");
    await off.evaluate(`window.__store.cheeseFeatureHidden = {}; window.__onChanged({ cheeseFeatureHidden: { newValue: {} } }, 'local'); true`);
    await sleep(500);
    s = await state(off);
    ok(s.bar && s.on && s.tagged === s.total, "설정을 켜면 바로 붙는다");
    await off.close();

    // 화면 확인용 사진(scratch 에만)
    if (process.env.SHOT_DIR) {
      for (const theme of ["light", "dark"]) {
        const v = await open({ theme, height: 640 });
        await click(v, "live");
        await sleep(200);
        const shot = await v.command("Page.captureScreenshot", { format: "png" });
        fs.writeFileSync(path.join(process.env.SHOT_DIR, `noti-filter-${theme}.png`), Buffer.from(shot.data, "base64"));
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

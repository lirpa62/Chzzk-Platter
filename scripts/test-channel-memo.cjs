// 채널 메모(channelMemo.js): 저장소 모양·팔로우 기록, 팔로우 경로 글(content.js), MAIN 훅 신호(logPowerDonate.js),
// 연결(매니페스트·설정·전체 백업·팔로잉 정리), 헤드리스 가짜 치지직 화면(라이브·채널 홈·사이드바)에서 버튼·점·편집 창.
// 채널 이름·방제·메모는 지어낸 값이다. 화면 구조는 치지직 실제 DOM(2026-11-19 헤드리스 실측)을 줄여 옮겼다.
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
const MODULE = read("src/channelMemo.js");
const CSS = read("src/channelMemo.css");
const CONTENT = read("src/content.js");
let failed = 0;
const check = (cond, label) => {
  console.log((cond ? "  PASS " : "  FAIL ") + label);
  if (!cond) failed += 1;
};
const A = "a".repeat(32);
const B = "b".repeat(32);
const C = "c".repeat(32);

// ── 1. 저장소 ───────────────────────────────────────────────────────────────
console.log("저장소");
{
  const store = {};
  const sandbox = {
    console, Date, Math, JSON, setTimeout: (fn) => (fn(), 1), clearTimeout() {}, Promise,
    chrome: { runtime: { id: "x" }, storage: { local: { get: async () => ({}), set: async (o) => Object.assign(store, JSON.parse(JSON.stringify(o))) }, onChanged: { addListener() {} } } },
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(MODULE, sandbox);
  const M = sandbox.CheeseChannelMemo;
  const n = M.normalize({ channels: { [A]: { n: "가상", text: "메모", f: [{ at: 5, on: true, via: "x" }, { at: 0 }] }, bad: { text: "x" }, [B]: { text: "  ", f: [] } } });
  check(Object.keys(n.channels).join() === A && n.channels[A].f.length === 1, "모양 검사: 잘못된 id·빈 채널·시각 없는 기록은 버린다");

  (async () => {})();
  M.setText(A, "처음 팔로우: 가짜 검색", { name: "가상하나", img: "https://example.invalid/a.png?type=x" });
  check(store.cheeseChannelMemo?.channels?.[A]?.text === "처음 팔로우: 가짜 검색" && store.cheeseChannelMemo.channels[A].img === "https://example.invalid/a.png",
    "메모를 쓰면 저장한다(사진 주소는 크기 인자를 뺀다)");
  M.recordFollow(B, false, "", { name: "가상둘" });
  check(!store.cheeseChannelMemo.channels[B], "메모 없는 채널의 해제는 남기지 않는다");
  M.recordFollow(B, true, "라이브 「가짜 방송」 · 토크", { name: "가상둘" });
  M.recordFollow(B, true, "라이브 「가짜 방송」 · 토크", { name: "가상둘" });
  check(store.cheeseChannelMemo.channels[B].f.length === 1 && store.cheeseChannelMemo.channels[B].f[0].via === "라이브 「가짜 방송」 · 토크",
    "팔로우 기록(5초 안 같은 기록은 한 번)");
  M.recordFollow(B, false, "", {});
  check(store.cheeseChannelMemo.channels[B].f.length === 2 && store.cheeseChannelMemo.channels[B].f[1].on === false, "기록이 있는 채널의 해제는 남긴다");
  M.removeEvent(B, store.cheeseChannelMemo.channels[B].f[0].at);
  M.removeEvent(B, store.cheeseChannelMemo.channels[B].f[0].at);
  check(!store.cheeseChannelMemo.channels[B], "메모와 기록이 모두 없으면 채널을 지운다");
  M.setText(A, "", {});
  check(!store.cheeseChannelMemo.channels[A], "메모를 비우면(기록도 없으면) 채널을 지운다");
  check(M.rowHtml(C).includes('data-cmemo-open="' + C + '"') && !M.rowHtml(C).includes("cheese-cmemo-row-text"), "정리 창 줄: 메모가 없으면 쓰기 버튼만");
}

// ── 2. 팔로우 경로 글(content.js channelMemoFollowVia) ─────────────────────
console.log("팔로우 경로");
const viaSrc = CONTENT.match(/  async function channelMemoFollowVia\(channelId\) \{[\s\S]*?\n  \}\n/)[0];
async function via(href, channelId, { prev = "", api = {}, multiview = false } = {}) {
  const url = new URL(href);
  const sandbox = {
    URL, decodeURIComponent, Array, String,
    location: { pathname: url.pathname, href },
    channelMemoPages: { prev },
    fetch: async (u) => ({ ok: !!api[u], json: async () => api[u] }),
  };
  sandbox.globalThis = { __cheeseMultiviewHost: multiview };
  vm.runInNewContext(`${viaSrc}; result = channelMemoFollowVia(${JSON.stringify(channelId)});`, sandbox);
  return sandbox.result;
}
(async () => {
  const liveApi = { [`https://api.chzzk.naver.com/service/v3/channels/${A}/live-detail`]: { content: { liveTitle: "가짜 방송 제목", liveCategoryValue: "토크", channel: { channelName: "가상하나" } } } };
  const vodApi = { "https://api.chzzk.naver.com/service/v2/videos/123": { content: { videoTitle: "가짜 다시보기", videoCategoryValue: "게임", channel: { channelId: A, channelName: "가상하나" } } } };
  const cases = [
    [await via(`https://chzzk.naver.com/live/${A}`, A, { api: liveApi }), "라이브 「가짜 방송 제목」 · 토크", "라이브에서 그 채널을 팔로우"],
    [await via(`https://chzzk.naver.com/live/${A}`, B, { api: liveApi }), "가상하나 라이브 채팅에서", "라이브 채팅 프로필에서 다른 채널을 팔로우"],
    [await via("https://chzzk.naver.com/video/123", A, { api: vodApi }), "다시보기 「가짜 다시보기」 · 게임", "다시보기에서"],
    [await via("https://chzzk.naver.com/video/123", B, { api: vodApi }), "가상하나 다시보기에서", "다시보기 채팅에서 다른 채널"],
    [await via(`https://chzzk.naver.com/${A}`, A, { prev: "https://chzzk.naver.com/search?query=%EA%B0%80%EC%A7%9C" }), "검색 「가짜」 → 채널 홈", "검색에서 넘어와 채널 홈"],
    [await via(`https://chzzk.naver.com/${A}`, A, { prev: "https://chzzk.naver.com/category/GAME/Fake_Game" }), "카테고리 「Fake Game」 → 채널 홈", "카테고리에서 넘어와 채널 홈"],
    [await via(`https://chzzk.naver.com/${A}/videos`, A), "채널 홈", "이전 화면을 모르면 채널 홈"],
    [await via("https://chzzk.naver.com/search?query=abc", A), "검색 「abc」", "검색 결과에서"],
    [await via("https://chzzk.naver.com/lives", A, { multiview: true }), "멀티뷰", "멀티뷰"],
    [await via(`https://chzzk.naver.com/live/${A}`, A), "라이브", "API 를 못 읽어도 종류는 남긴다"],
  ];
  for (const [got, want, label] of cases) check(got === want, `${label}(${got})`);

  // ── 3. 연결 ────────────────────────────────────────────────────────────────
  console.log("연결");
  const manifest = JSON.parse(read("manifest.json"));
  const main = manifest.content_scripts.find((x) => x.js.includes("src/content.js"));
  check(manifest.web_accessible_resources.some((w) => w.resources.includes("icons/channel-memo.png") && w.matches.includes("https://chzzk.naver.com/*")),
    "메모 배지 그림은 치지직 페이지에서 쓸 수 있는 웹 접근 자원");
  check(main.js.indexOf("src/channelMemo.js") >= 0 && main.js.indexOf("src/channelMemo.js") < main.js.indexOf("src/content.js") && main.css.includes("src/channelMemo.css"),
    "content.js 보다 먼저 싣고 CSS 도 싣는다");
  const boot = read("src/settingsBoot.js");
  check(boot.indexOf('"src/channelMemo.js"') > 0 && boot.indexOf('"src/channelMemo.js"') < boot.indexOf('"src/settings.js"'), "설정 화면도 싣는다");
  const settings = read("src/settings.js");
  const full = settings.slice(settings.indexOf("const SETTINGS_FULL_DATA_KEYS"), settings.indexOf("].forEach((key) => SETTINGS_TRANSFER_KEYS.delete(key))"));
  check(full.includes('"cheeseChannelMemo"') && /key === "cheeseChannelMemo"[\s\S]{0,200}CheeseChannelMemo\.normalize/.test(settings), "전체 백업에 넣고 가져올 때 모양을 검사한다");
  check(/async function readChannelMemo\(\) \{[\s\S]{0,80}chrome\.storage\.local\.get\(ChannelMemo\.KEY\)/.test(settings), "설정은 캐시에 없는 키를 저장소에서 바로 읽는다");
  check(/performance\.now\(\) - cmemoArmedAt < 500/.test(settings), "설정 선택 삭제는 더블클릭 한 번으로 지워지지 않는다");
  const defaults = CONTENT.slice(CONTENT.indexOf("const FEATURE_DEFAULT_TRUE"), CONTENT.indexOf("]);", CONTENT.indexOf("const FEATURE_DEFAULT_TRUE")));
  const checked = settings.slice(settings.indexOf("const DEFAULT_CHECKED"), settings.indexOf("]);", settings.indexOf("const DEFAULT_CHECKED")));
  const SUBS = ["channelMemoFollowLog", "channelMemoLists", "channelMemoListSidebar", "channelMemoListHeader", "channelMemoListFollowing", "channelMemoListSearch"];
  check(!defaults.includes('"channelMemo"') && !checked.includes('"channelMemo"') && /\bchannelMemo: false,/.test(CONTENT) &&
    SUBS.every((k) => defaults.includes(`"${k}"`) && checked.includes(`"${k}"`) && new RegExp(`\\b${k}: true,`).test(CONTENT)),
    "채널 메모는 기본 끔, 하위 옵션은 켜진 채로 시작(content.js·settings.js 같은 값)");
  const html = read("settings.html");
  check(['data-feature="channelMemo"', 'data-feature="channelMemoFollowLog"', 'data-feature="channelMemoLists"', "data-cmemo-manage-list"].every((x) => html.includes(x)) &&
    SUBS.every((k) => html.includes(`data-feature="${k}"`)) &&
    (html.match(/data-new-feature="channel-memo"/g) || []).length === 8, "설정 행·NEW 배지");
  {
    const sec = html.slice(html.indexOf('aria-label="채널 메모"'), html.indexOf('data-cmemo-manage-row'));
    check(!/기본 (켬|끔|꺼짐)/.test(sec), "설명에 기본 켬·끔을 적지 않는다");
  }
  check(/\['\[data-feature="channelMemoLists"\]', '\[data-feature="channelMemoListSidebar"\], \[data-feature="channelMemoListHeader"\], \[data-feature="channelMemoListFollowing"\], \[data-feature="channelMemoListSearch"\]'\]/.test(read("src/settingsUi.js")),
    "자리별 스위치는 '목록·카드에 표시'를 끄면 잠긴다");
  check(/\['\[data-feature="channelMemo"\]', '\[data-feature="channelMemoFollowLog"\], \[data-feature="channelMemoLists"\]/.test(read("src/settingsUi.js")), "하위 스위치는 부모를 끄면 잠긴다");
  const lp = read("src/logPowerDonate.js");
  check(/follow && method === "DELETE"[\s\S]{0,200}notifyFollowChange\(follow\[1\], false\)/.test(lp) && /notifyFollowChange\(follow\[1\], true\)/.test(lp) &&
    /notifyFollowChange\(unfollow\[1\], false\)/.test(lp), "MAIN 훅: 팔로우·해제 성공을 fetch·XHR 모두 알린다");
  check(/CheeseChannelMemo\.recordFollow\(cid, false, "팔로잉 정리에서"/.test(CONTENT) && /CheeseChannelMemo\.rowHtml\(c\.channelId\)/.test(CONTENT) &&
    /memoFilter !== "all" && CheeseChannelMemo\.hasText/.test(CONTENT), "팔로잉 정리: 줄마다 메모·거르기·해제 기록");
  check(/cheese-cmemo-row-btn\$\{entry \? " is-on" : ""\}/.test(read("src/channelMemo.js")), "팔로잉 정리 줄 버튼도 팔로우 기록만 있으면 초록");
  check(/ensureChannelMemo\(\); \/\/ 채널 이름 옆/.test(CONTENT), "init 순회에서 꾸민다");

  await headless();
  console.log(failed ? `\n${failed}개 실패` : "\n전부 통과");
  process.exit(failed ? 1 : 0);
})();

// ── 4. 헤드리스 ──────────────────────────────────────────────────────────────
async function headless() {
  console.log("화면");
  const IMG = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='60' height='60'><rect width='60' height='60' fill='%23888'/></svg>";
  const liveMarkup = `<div class="_details_x"><div class="_container_y"><div class="_row_y"><a class="_thumbnail_y" href="/${A}"><img width="60" height="60" src="${IMG}"></a>
    <div class="_inner_y"><div class="_channel_y"><div class="_name_y"><div class="_link_wrap_y" style="display:block;position:relative;font-size:18px;line-height:22px">
    <span class="_ellipsis_z" style="display:inline-flex;align-items:center;vertical-align:top;height:22px"><span class="_text_z">가상하나</span><i class="_mark_z" style="display:inline-block;width:18px;height:18px;margin-left:4px;background:#0c8"></i></span><a class="_link_y" href="/${A}" style="position:absolute;inset:0"><span class="blind">이동</span></a></div></div>
    <p class="_count_y">팔로워 1.2만명</p></div></div></div></div></div>`;
  const homeMarkup = `<div class="_container_h"><a class="_thumbnail_h" href="/live/${A}"><img width="80" height="80" src="${IMG}"></a><div class="_wrapper_h"><div class="_area_h">
    <div class="_information_h"><h2 class="_name_h"><span class="_show_tooltip_z"><span class="_text_z">가상하나</span></span></h2>
    <div class="_box_h"><span class="_cell_h">팔로워 1.2만명</span><a class="_cell_h" href="https://game.naver.com/profile/${A}">프로필 보기</a></div></div></div></div></div>`;
  // 사이드바 둘째 항목에는 치지직 항목 말풍선(_tooltip_, 호버 때 오른쪽에 뜬다)을 흉내 낸다.
  const sidebar = `<aside id="sidebar"><nav class="_section_s" aria-label="팔로우"><ul>
    <li><a href="/live/${A}"><span class="_img_s"><img width="26" height="26" src="${IMG}"></span><span>가상하나</span></a></li>
    <li style="position:relative"><a href="/live/${B}"><span class="_img_s"><img width="26" height="26" src="${IMG}"></span><span>가상둘</span></a>
      <div class="_tooltip_s" style="display:none;position:fixed;left:240px;width:200px;height:60px;background:#333"></div></li></ul></nav></aside>
    <style>#sidebar li:hover ._tooltip_s{display:block}</style>`;
  // 검색 채널 카드(실제 치지직 구조, 이름은 지어낸 값). 팔로잉 채널 탭 카드도 같은 부품이다.
  const searchMarkup = `<section class="_container_s"><div class="_container_c _is_main_c"><a class="_thumbnail_c" href="/${A}"><img width="60" height="60" src="${IMG}"></a>
    <a class="_wrapper_c" href="/${A}"><strong class="_channel_c"><span class="_ellipsis_e _show_tooltip_e"><span class="_text_e">가상하나</span></span></strong><p class="_follower_c">팔로워 1.2만명</p></a>
    <div class="_control_c"><div class="_follow_c"><button type="button">팔로우</button></div></div></div>
    <ul class="_list_s"><li class="_item_s"><div class="_container_c"><a class="_thumbnail_c" href="/${B}"><img width="60" height="60" src="${IMG}"></a>
    <a class="_wrapper_c" href="/${B}"><strong class="_channel_c"><span class="_ellipsis_e"><span class="_text_e">가상둘</span></span></strong><p class="_follower_c">팔로워 3천명</p></a>
    <div class="_control_c"></div></div></li>
    <li class="_item_s"><div class="_container_c"><a class="_thumbnail_c" href="/${C}"><img width="60" height="60" src="${IMG}"></a>
    <a class="_wrapper_c" href="/${C}"><strong class="_channel_c"><span class="_ellipsis_e"><span class="_text_e">가상셋</span></span></strong><p class="_follower_c">팔로워 10명</p></a>
    <div class="_control_c"></div></div></li></ul></section>`;
  const page = (theme, kind) => `<!doctype html><html class="${theme === "dark" ? "theme_dark" : ""}"><head><meta charset="utf-8"><style>
    body{margin:0;font-family:sans-serif;display:flex;background:${theme === "dark" ? "#141517;color:#fff" : "#fff"}} #sidebar{width:220px;padding:10px} #layout-body{flex:1;padding:20px}
    ._row_y{display:flex;gap:10px;align-items:center} h2{margin:0;display:flex;align-items:center;font-size:24px} ._box_h{display:flex;gap:8px}
    ${CSS}</style></head><body>${sidebar}<div id="layout-body"><main>${kind === "home" ? homeMarkup : kind === "search" ? searchMarkup : liveMarkup}</main></div>
    <script>
      window.__store = { cheeseChannelMemo: { v: 1, channels: { ${JSON.stringify(B)}: { n: "가상둘", text: "가짜 검색에서 발견\\n노래 방송이 좋음", u: 1, f: [{ at: ${Date.now() - 86400000}, on: true, via: "검색 「가짜」 → 채널 홈" }] },
        ${JSON.stringify(C)}: { n: "가상셋", text: "", u: 1, f: [{ at: ${Date.now() - 3600000}, on: true, via: "라이브 「가짜 방송」" }] } } } };
      const ls = [];
      window.chrome = { runtime: { id: "x", getURL: (p) => p === "icons/channel-memo.png" ? ${JSON.stringify("data:image/png;base64," + fs.readFileSync(path.join(__dirname, "..", "icons/channel-memo.png")).toString("base64"))} : "about:invalid#" + p }, storage: { onChanged: { addListener: (f) => ls.push(f) }, local: {
        get: async (k) => { const o = {}; for (const x of [].concat(k)) if (x in window.__store) o[x] = JSON.parse(JSON.stringify(window.__store[x])); return o; },
        set: async (obj) => { const ch = {}; for (const [k, v] of Object.entries(obj)) { window.__store[k] = JSON.parse(JSON.stringify(v)); ch[k] = { newValue: JSON.parse(JSON.stringify(v)) }; } setTimeout(() => ls.forEach((f) => f(ch, "local"))); } } } };
    </script></body></html>`;

  const dir = fs.mkdtempSync(path.join(tmpdir(), "cheese-cmemo-"));
  const browser = spawn(process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    ["--headless=new", "--disable-gpu", "--no-first-run", "--remote-debugging-pipe", `--user-data-dir=${dir}`], { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
  let buffer = "", seq = 0;
  const pending = new Map();
  const events = [];
  browser.stdio[4].on("data", (chunk) => {
    buffer += chunk;
    for (let end; (end = buffer.indexOf("\0")) >= 0;) {
      const raw = buffer.slice(0, end);
      buffer = buffer.slice(end + 1);
      if (!raw) continue;
      const msg = JSON.parse(raw);
      if (msg.method) { events.forEach((fn) => fn(msg)); continue; }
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
  const deadline = setTimeout(() => { console.log("  FAIL 시간 초과"); browser.kill("SIGTERM"); process.exit(1); }, 70000);
  async function open(url, html) {
    const { targetId } = await call("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
    const command = (m, p) => call(m, p, sessionId);
    const ev = async (expression) => {
      const r = await command("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails).slice(0, 500));
      return r.result.value;
    };
    events.push(async (msg) => {
      if (msg.method !== "Fetch.requestPaused" || msg.sessionId !== sessionId) return;
      await command("Fetch.fulfillRequest", { requestId: msg.params.requestId, responseCode: 200, responseHeaders: [{ name: "Content-Type", value: "text/html; charset=utf-8" }], body: Buffer.from(html).toString("base64") });
    });
    await command("Fetch.enable", { patterns: [{ urlPattern: "https://chzzk.naver.com/*" }] });
    await command("Emulation.setDeviceMetricsOverride", { width: 1100, height: 700, deviceScaleFactor: 1, mobile: false });
    await command("Page.enable");
    await command("Page.navigate", { url });
    await sleep(300);
    await ev(`(0, eval)(${JSON.stringify(MODULE)}); CheeseChannelMemo.ensure({ on: true, lists: true }); new Promise((r) => setTimeout(r, 100)).then(() => CheeseChannelMemo.ensure({ on: true, lists: true }))`);
    await sleep(150);
    const center = (sel) => ev(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    const mouse = async (type, p) => command("Input.dispatchMouseEvent", { type, x: p.x, y: p.y, button: type === "mouseMoved" ? "none" : "left", clickCount: 1 });
    const click = async (sel) => { const p = await center(sel); await mouse("mousePressed", p); await mouse("mouseReleased", p); };
    return { ev, command, center, mouse, click, close: () => call("Target.closeTarget", { targetId }) };
  }
  const shotDir = process.env.SHOT;
  const shot = async (t, name) => {
    if (!shotDir) return;
    const s = await t.command("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(shotDir, name), Buffer.from(s.data, "base64"));
  };

  try {
    // 라이브: 이름 옆 버튼, 사이드바 점, 편집 창
    const t = await open(`https://chzzk.naver.com/live/${A}`, page("light", "live"));
    let s = await t.ev(`({
      btnIn: document.querySelector('._link_wrap_y > .cheese-cmemo-btn')?.dataset.cheeseCmemoFor,
      filled: document.querySelector('.cheese-cmemo-btn')?.classList.contains('is-on'),
      dots: [...document.querySelectorAll('#sidebar li')].map((li) => !!li.querySelector('.cheese-cmemo-dot')).join(),
      size: Math.round(document.querySelector('.cheese-cmemo-btn')?.getBoundingClientRect().width || 0),
      img: document.querySelector('.cheese-cmemo-btn image')?.href.baseVal || "",
      ids: new Set([...document.querySelectorAll('.cheese-cmemo-badge pattern')].map((p) => p.id)).size === document.querySelectorAll('.cheese-cmemo-badge pattern').length,
      gray: getComputedStyle(document.querySelector('.cheese-cmemo-btn .cheese-cmemo-badge')).filter,
      bg: getComputedStyle(document.querySelector('.cheese-cmemo-btn')).backgroundColor,
      paint: [...document.querySelector('.cheese-cmemo-btn svg > g').children].map((r) => r.getAttribute('fill')).join(),
      // 치지직 실측 꼴(블록 이름 상자 줄 높이 22px + inline-flex 이름·마크)에서 인증 마크와 같은 높이.
      mid: (() => { const b = document.querySelector('.cheese-cmemo-btn').getBoundingClientRect(); const m = document.querySelector('._mark_z').getBoundingClientRect(); return Math.abs(b.top - m.top) < 0.6 && Math.abs(b.bottom - m.bottom) < 0.6; })(),
    })`);
    check(s.btnIn === A && s.filled === false && s.size === 18, `라이브: 채널 이름 옆에 18px 메모 배지(인증 마크와 같은 크기) ${JSON.stringify(s)}`);
    check(s.img.startsWith("data:image/png;base64,") && s.ids, `배지: 확장의 icons/channel-memo.png 를 SVG 에 채우고 id 가 겹치지 않는다`);
    check(s.gray === "grayscale(1)" && s.bg === "rgba(0, 0, 0, 0)" && !/white/.test(s.paint), `배지: 메모·기록이 없으면 회색, 바탕(흰색·회색)은 칠하지 않는다 ${s.gray} ${s.bg} ${s.paint}`);
    check(s.mid, "배지: 이름 줄 높이 정가운데(인증 마크와 같은 자리)");
    const loaded = await t.ev(`new Promise((res) => { const i = new Image(); i.onload = () => res(i.naturalWidth); i.onerror = () => res(0); i.src = document.querySelector('.cheese-cmemo-btn image').href.baseVal; })`);
    check(loaded === 64, `배지 그림을 불러온다 ${loaded}`);
    check(s.dots === "false,true", "사이드바: 메모 있는 채널만 사진 모서리 점");
    // 덮는 링크보다 버튼이 위에 있어 실제 클릭이 버튼에 닿는다.
    await t.click(".cheese-cmemo-btn");
    await sleep(200);
    check(await t.ev("!!document.querySelector('.cheese-cmemo-pop') && document.activeElement?.tagName === 'TEXTAREA'"), "누르면 편집 창이 열리고 입력칸에 커서");
    await t.command("Input.insertText", { text: "가짜 클립에서 처음 봄" });
    await sleep(1000); // 입력 0.4초 + 저장 0.3초 미루기
    s = await t.ev(`({ saved: window.__store.cheeseChannelMemo.channels[${JSON.stringify(A)}]?.text, name: window.__store.cheeseChannelMemo.channels[${JSON.stringify(A)}]?.n,
      label: document.querySelector('.cheese-cmemo-saved').textContent })`);
    check(s.saved === "가짜 클립에서 처음 봄" && s.name === "가상하나" && s.label === "저장됨", `입력하면 자동 저장(채널 이름도 함께) ${JSON.stringify(s)}`);
    await shot(t, "cmemo-live-editor.png");
    await t.command("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await sleep(200);
    s = await t.ev(`({ pop: !!document.querySelector('.cheese-cmemo-pop'), filled: document.querySelector('.cheese-cmemo-btn').classList.contains('is-on'),
      dotA: !!document.querySelector('#sidebar li .cheese-cmemo-dot') && !!document.querySelectorAll('#sidebar li')[0].querySelector('.cheese-cmemo-dot') })`);
    check(!s.pop && s.filled && s.dotA, "Esc 로 닫히고, 버튼이 채워지고 사이드바에도 점이 생긴다");
    // 사이드바 점 채널에 마우스를 올리면 내용
    await t.mouse("mouseMoved", await t.center("#sidebar li:nth-child(2)"));
    await sleep(600);
    s = await t.ev(`({ tip: document.querySelector('.cheese-cmemo-tip')?.innerText || '', left: document.querySelector('.cheese-cmemo-tip')?.getBoundingClientRect().left || 0 })`);
    check(/가상둘 메모/.test(s.tip) && /노래 방송이 좋음/.test(s.tip) && /검색 「가짜」 → 채널 홈/.test(s.tip) && s.left > 200, "사이드바에 마우스를 올리면 오른쪽에 메모·팔로우 기록");
    // 치지직 항목 말풍선(오른쪽)과 늦게 뜨는 라이브 미리보기를 가리지 않는다.
    const below = (sel) => t.ev(`(() => { const a = document.querySelector('.cheese-cmemo-tip').getBoundingClientRect(); const b = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();
      return a.top >= b.bottom || a.bottom <= b.top || a.left >= b.right || a.right <= b.left; })()`);
    check(await below("#sidebar ._tooltip_s"), "치지직 사이드바 말풍선과 겹치지 않는다(그 아래로)");
    await t.ev(`(() => { const p = document.createElement('div'); p.id = 'cheese-follow-preview'; p.style.cssText = 'position:fixed;left:240px;top:0;width:320px;height:240px;background:#000;z-index:2147483600'; document.body.appendChild(p); return true; })()`);
    await sleep(300);
    s = await t.ev(`({ z: +getComputedStyle(document.querySelector('.cheese-cmemo-tip')).zIndex })`);
    check(await below("#cheese-follow-preview") && await below("#sidebar ._tooltip_s") && s.z > 2147483600, "늦게 뜬 라이브 미리보기도 비켜 서고, 미리보기보다 위에 그린다");
    await shot(t, "cmemo-sidebar-tip.png");
    await t.ev("document.getElementById('cheese-follow-preview').remove(); true");
    await t.mouse("mouseMoved", { x: 700, y: 600 });
    await sleep(100);
    check(await t.ev("!document.querySelector('.cheese-cmemo-tip')"), "벗어나면 사라진다");
    // 다른 탭(설정)에서 지우면 반영
    await t.ev(`chrome.storage.local.set({ cheeseChannelMemo: { v: 1, channels: {} } }); true`);
    await sleep(200);
    check(await t.ev("!document.querySelector('.cheese-cmemo-btn').classList.contains('is-on') && !document.querySelector('.cheese-cmemo-dot')"), "다른 곳에서 지우면 바로 반영");
    // 끄면 걷어 낸다
    await t.ev("CheeseChannelMemo.ensure({ on: false }); true");
    check(await t.ev("!document.querySelector('.cheese-cmemo-btn, .cheese-cmemo-dot')"), "끄면 버튼·점을 걷어 낸다");
    await t.close();

    // MAIN 훅: 팔로우·해제 성공 신호
    const m = await open(`https://chzzk.naver.com/live/${A}`, page("light", "live"));
    const lp = await m.ev(`(async () => {
      window.fetch = async (url, init) => new Response("{}", { status: 200 });
      (0, eval)(${JSON.stringify(read("src/logPowerDonate.js"))});
      const got = [];
      addEventListener("message", (e) => { if (e.data?.source === "cheese-follow-change") got.push(e.data.channelId + ":" + e.data.followed); });
      await fetch("https://api.chzzk.naver.com/service/v1/channels/${B}/follow", { method: "POST" });
      await fetch("https://api.chzzk.naver.com/service/v1/channels/${B}/follow", { method: "DELETE" });
      await fetch("https://api.chzzk.naver.com/service/v1/channels/${B}", { method: "GET" });
      await new Promise((r) => setTimeout(r, 100));
      return got.join();
    })()`);
    check(lp === `${B}:true,${B}:false`, `MAIN 훅이 팔로우·해제를 알린다(${lp})`);
    await m.close();

    // 검색 채널 카드: 이름 옆 버튼, 팔로우 기록만 있어도 초록, 눌러도 채널로 넘어가지 않는다
    const q = await open(`https://chzzk.naver.com/search?query=%EA%B0%80%EC%A7%9C`, page("light", "search"));
    s = await q.ev(`[...document.querySelectorAll('strong._channel_c > .cheese-cmemo-btn')].map((b) => b.dataset.cheeseCmemoFor.slice(0, 1) + (b.classList.contains('is-on') ? '+' : '-')).join()`);
    check(s === "a-,b+,c+", `검색 카드: 이름 옆 버튼(메모·팔로우 기록이 있으면 초록) ${s}`);
    await q.click(`a[href="/${A}"] .cheese-cmemo-btn`);
    await sleep(200);
    check(await q.ev("!!document.querySelector('.cheese-cmemo-pop') && location.pathname === '/search'"), "카드 버튼을 눌러도 채널로 넘어가지 않고 편집 창");
    await shot(q, "cmemo-search.png");
    // 자리별 끄기: 검색 결과만 끄면 카드 버튼이 사라지고, 사이드바 점은 남는다
    await q.ev("CheeseChannelMemo.closeEditor(); CheeseChannelMemo.ensure({ on: true, places: { sidebar: true, header: true, following: true, search: false } }); true");
    check(await q.ev("!document.querySelector('strong._channel_c > .cheese-cmemo-btn') && !!document.querySelector('#sidebar .cheese-cmemo-dot')"), "검색 결과 자리만 끄면 카드 버튼만 사라진다");
    await q.ev("CheeseChannelMemo.ensure({ on: true, places: { sidebar: false, header: true, following: true, search: true } }); true");
    check(await q.ev("!!document.querySelector('strong._channel_c > .cheese-cmemo-btn') && !document.querySelector('#sidebar .cheese-cmemo-dot') && !document.querySelector('#sidebar [data-cheese-cmemo]')"),
      "사이드바 자리만 끄면 사이드바 점·호버만 사라진다");
    await q.close();

    // 채널 홈(다크): 이름 옆 24px 배지, 프로필 아래 메모 줄은 없다
    const h = await open(`https://chzzk.naver.com/${B}`, page("dark", "home"));
    s = await h.ev(`({
      btn: document.querySelector('h2 > .cheese-cmemo-btn')?.dataset.cheeseCmemoFor,
      filled: document.querySelector('.cheese-cmemo-btn')?.classList.contains('is-on'),
      size: Math.round(document.querySelector('h2 > .cheese-cmemo-btn')?.getBoundingClientRect().width || 0),
      line: !!document.querySelector('.cheese-cmemo-line'),
      color: getComputedStyle(document.querySelector('h2 > .cheese-cmemo-btn .cheese-cmemo-badge')).filter,
    })`);
    check(s.btn === B && s.filled && s.size === 24 && !s.line && s.color === "none", `채널 홈: 이름 옆 24px 배지(제 색), 메모 줄 없음 ${JSON.stringify(s)}`);
    await h.click("h2 > .cheese-cmemo-btn");
    await sleep(200);
    s = await h.ev(`({ dark: document.querySelector('.cheese-cmemo-pop')?.classList.contains('is-dark'), events: document.querySelectorAll('.cheese-cmemo-events li').length,
      value: document.querySelector('.cheese-cmemo-pop textarea')?.value })`);
    check(s.dark && s.events === 1 && /노래 방송이 좋음/.test(s.value), "버튼을 누르면 편집 창(다크, 팔로우 기록 1줄)");
    await shot(h, "cmemo-home-dark.png");
    await h.click(".cheese-cmemo-events button");
    await sleep(500);
    check(await h.ev(`window.__store.cheeseChannelMemo.channels[${JSON.stringify(B)}].f.length === 0 && document.querySelector('.cheese-cmemo-events').hidden`), "기록 ✕ 로 그 기록만 지운다");
    await h.mouse("mousePressed", { x: 1000, y: 650 });
    await h.mouse("mouseReleased", { x: 1000, y: 650 });
    await sleep(100);
    check(await h.ev("!document.querySelector('.cheese-cmemo-pop')"), "밖을 누르면 닫힌다");
    await h.close();
  } catch (error) {
    console.log("  FAIL " + error.message);
    failed += 1;
  }
  clearTimeout(deadline);
  browser.kill("SIGTERM");
}

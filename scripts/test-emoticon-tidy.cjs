// 이모티콘 창 정리(emoticonTidy.js, ISOLATED)와 최근 이모티콘 최대 개수 감싸기(emoticonRecentMax.js, MAIN).
// 1) 숨은 이모티콘 판정·값 정리 함수(vm)  2) 50개 넘게 남기는 setItem 감싸기(vm)
// 3) 치지직 이모티콘 창 구조(2026-12-20 실측)를 흉내 낸 가짜 창에서 편집·전체 삭제·되돌리기·자동 정리·높이·크기·양보(헤드리스).
// 이모티콘 이름·팩 id·주소는 모두 지어낸 값이다.
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
const TIDY = fs.readFileSync(path.join(ROOT, "src", "emoticonTidy.js"), "utf8");
const TIDY_CSS = fs.readFileSync(path.join(ROOT, "src", "emoticonTidy.css"), "utf8");
const MAXJS = fs.readFileSync(path.join(ROOT, "src", "emoticonRecentMax.js"), "utf8");
const MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
const CHROME = process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

let fails = 0;
const ok = (cond, name) => {
  console.log(`  ${cond ? "PASS" : "FAIL"} ${name}`);
  if (!cond) fails += 1;
};

const P1 = "a".repeat(32);
const P2 = "b".repeat(32);
const P3 = "c".repeat(32);
const HASH = "f".repeat(32);
const CH = "1".repeat(32); // 지금 보는 채널(주소의 32자리 id)
const subUrl = (pack, name) => `https://nng-phinf.pstatic.net/glive/subscription/emoji/${pack}/1/${name}.png?type=f60_60`;
const TIER1 = Array.from({ length: 27 }, (_, i) => ({ emojiId: `fakeA${i + 1}`, imageUrl: subUrl(P1, `fakeA${i + 1}`) }));
const PACKS = {
  emojiPacks: [{ emojiPackId: "dp_1", emojis: [{ emojiId: "d_1", imageUrl: "https://ssl.pstatic.net/static/nng/glive/icon/b_01.gif" }] }],
  cheatKeyEmojiPacks: [{ emojiPackId: "ck_1", emojis: [{ emojiId: "fakeCheat", imageUrl: subUrl(P3, "cheat") }] }],
  subscriptionEmojiPacks: [
    {
      emojiPackId: P1,
      emojiPackLocked: false,
      emojiTier2Locked: true,
      tier1Emojis: [...TIER1, { emojiId: "fakeNewName", imageUrl: subUrl(P1, "renamed") }, { emojiId: "fakeRedraw", imageUrl: subUrl(P1, "redraw_v2") }],
      tier2Emojis: [{ emojiId: "fakeTop", imageUrl: subUrl(P1, "top") }],
    },
    { emojiPackId: P2, emojiPackLocked: true, tier1Emojis: [{ emojiId: "fakeEnded", imageUrl: subUrl(P2, "ended") }], tier2Emojis: [] },
  ],
};

// ── 1) 판정·값 정리 함수 ───────────────────────────────────────────────────
console.log("[판정·값 정리]");
const pick = (name) => {
  const m = TIDY.match(new RegExp(`\\n  function ${name}\\([\\s\\S]*?\\n  }\\n`));
  if (!m) throw Error(`함수 없음: ${name}`);
  return m[0];
};
const ctx = { CHZZK_LIMIT: 50, MAX_MIN: 3, MAX_MAX: 100, SIZE_DEFAULT: 32, SIZE_MIN: 20, SIZE_MAX: 56, HEIGHT_MIN: 150, HEIGHT_MAX: 1200, ORDER_MAX_IDS: 200 };
const FNS = ["normalizeRecentMax", "normalizeEmoticonSize", "normalizeWindowHeight", "normEmojiUrl", "classifyHiddenEmoticon", "mergeRestore", "normalizePackOrder", "computePackOrder", "mergePackOrder"];
vm.runInNewContext(FNS.map(pick).join("\n") + `\nthis.f = { ${FNS.join(", ")} };`, ctx);
const f = ctx.f;
ok(f.normalizeRecentMax(undefined) === 50 && f.normalizeRecentMax(1) === 3 && f.normalizeRecentMax(250) === 100 && f.normalizeRecentMax("70") === 70, "최대 개수는 3~100, 없으면 50");
ok(f.normalizeEmoticonSize(null) === 32 && f.normalizeEmoticonSize(41) === 42 && f.normalizeEmoticonSize(10) === 20 && f.normalizeEmoticonSize(99) === 56, "크기는 20~56 짝수, 없으면 32");
ok(f.normalizeWindowHeight(null) === null && f.normalizeWindowHeight(90) === 150 && f.normalizeWindowHeight(5000) === 1200, "직접 높이는 150~1200, 없으면 자동(null)");
ok(f.normEmojiUrl("https://x.net/a/b.png?type=f60_60") === f.normEmojiUrl("http://x.net/a/b.png"), "주소 비교는 프로토콜·쿼리를 뗀다");
const cls = (emojiId, imageUrl) => f.classifyHiddenEmoticon({ emojiId, imageUrl }, PACKS);
ok(cls("fakeA1", subUrl(P1, "fakeA1")) === "usable", "쓸 수 있는 것은 usable(지우지 않음)");
ok(cls("fakeTop", subUrl(P1, "top")) === "tier", "윗 등급 전용은 tier(남김)");
ok(cls("fakeEnded", subUrl(P2, "ended")) === "ended", "잠긴 구독 팩은 ended");
ok(cls("fakeRedraw", subUrl(P1, "redraw_v1")) === "image", "이름은 같고 그림 주소가 바뀌면 image");
ok(cls("fakeOldName", subUrl(P1, "renamed")) === "name", "그림은 같고 이름(emojiId)이 바뀌면 name");
ok(cls("fakeGone", subUrl(P1, "gone")) === "gone", "열린 팩에서 빠진 것은 gone");
ok(cls("fakeNoPack", subUrl("d".repeat(32), "x")) === "ended", "목록에 없는 구독 팩은 ended");
ok(cls("fakeCheat", subUrl(P3, "cheat")) === "cheat", "치트키 이모티콘은 cheat(남김)");
ok(cls("fakeOdd", "https://nng-phinf.pstatic.net/glive/cheatkey/x.png") === "unknown", "어느 팩인지 모르는 주소는 unknown(남김)");
ok(cls("d_999", "https://ssl.pstatic.net/static/nng/glive/icon/b_99.gif") === "gone", "기본 팩에서 빠진 기본 이모티콘은 gone");
ok(cls("d_1", "https://ssl.pstatic.net/static/nng/glive/icon/b_01.gif") === "usable", "기본 이모티콘은 usable");
const restored = f.mergeRestore([{ emojiId: "a" }, { emojiId: "b" }], [{ emojiId: "n" }, { emojiId: "a" }], 50);
ok(restored.map((e) => e.emojiId).join() === "n,a,b", "되돌리기는 그사이 새로 쓴 것을 앞에 두고 원래 목록을 되살린다");
ok(f.normalizePackOrder(["a", "a", " b ", 3, "x y", "", "c"]).join() === "a,b,c", "팩 순서 값은 id 문자열만, 겹침 없이");
ok(f.normalizePackOrder("a").length === 0 && f.normalizePackOrder(Array.from({ length: 300 }, (_, i) => `p${i}`)).length === 200, "목록이 아니면 비우고 200개까지");
{
  const ids = ["", "ch", "b1", "b2", "s1", "s2"];
  const vis = (saved, pin) => f.computePackOrder(ids, saved, pin).map((i) => ids[i] || "R").join();
  ok(vis([], "ch") === "R,ch,b1,b2,s1,s2", "저장한 순서가 없으면 치지직 차례 그대로");
  ok(vis(["s2", "b2"], "ch") === "R,ch,s2,b2,b1,s1", "최근 칸 → 지금 채널 팩 → 저장한 차례 → 나머지");
  ok(vis(["s2", "ch", "b2"], "ch") === "R,ch,s2,b2,b1,s1", "지금 채널 팩은 저장 자리와 상관없이 맨 앞");
  ok(vis(["s2", "ch", "zz"], "") === "R,s2,ch,b1,b2,s1", "다른 채널에서는 그 팩도 저장한 차례대로(없는 id 는 건너뜀)");
  ok(f.mergePackOrder(["s2", "b1"], ["b1", "ch", "s2", "old"], "ch").join() === "s2,ch,b1,old", "옮긴 뒤 저장: 고정 팩은 예전 자리, 창에 없는 팩은 뒤에 남김");
  ok(f.mergePackOrder(["s2", "b1"], [], "ch").join() === "s2,b1", "고정 팩이 저장값에 없으면 넣지 않는다");
}

// ── 2) MAIN 감싸기 ─────────────────────────────────────────────────────────
console.log("[50개 넘게 남기기 — Storage.prototype.setItem 감싸기]");
{
  class Storage {
    constructor() { this.m = new Map(); }
    getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
    setItem(k, v) { this.m.set(k, String(v)); }
  }
  const listeners = [];
  const win = { Storage, addEventListener: (t, fn) => t === "message" && listeners.push(fn), postMessage: () => {} };
  win.window = win;
  win.localStorage = new Storage();
  const original = Storage.prototype.setItem;
  vm.createContext(win);
  vm.runInContext(MAXJS, win);
  // vm 안의 window 는 넘긴 객체와 다른 전역 대리자라, 메시지 출처도 그것으로 준다.
  const ctxWindow = vm.runInContext("window", win);
  const send = (max) => listeners.forEach((fn) => fn({ source: ctxWindow, data: { source: "cheese-emoticon-recent-max", max } }));
  send(50);
  ok(Storage.prototype.setItem === original, "최대 50 이하이면 setItem 을 감싸지 않는다");
  send(80);
  ok(Storage.prototype.setItem !== original, "50보다 크면 Storage.prototype 을 감싼다(localStorage 에 대입하지 않음)");
  const key = `livechat-emoticon#${HASH}`;
  const items = (n, p = "e") => Array.from({ length: n }, (_, i) => ({ emojiId: `${p}${i}`, imageUrl: "" }));
  win.localStorage.m.set(key, JSON.stringify(items(70)));
  // 치지직 쓰기: [새것, ...기존.filter].slice(0, 50)
  const chzzk = [{ emojiId: "new", imageUrl: "" }, ...items(70).slice(0, 49)];
  win.localStorage.setItem(key, JSON.stringify(chzzk));
  const after = JSON.parse(win.localStorage.getItem(key));
  ok(after.length === 71 && after[0].emojiId === "new" && after[70].emojiId === "e69", `치지직이 50개로 잘라 써도 기존 뒤쪽을 붙여 남긴다(${after.length}개)`);
  win.localStorage.setItem(key, JSON.stringify(items(60, "z")));
  ok(JSON.parse(win.localStorage.getItem(key)).length === 80, "최대 개수(80)에서 자른다");
  win.localStorage.setItem(key, "[]");
  ok(win.localStorage.getItem(key) === "[]", "빈 목록(전체 삭제)은 그대로 쓴다");
  win.localStorage.setItem("other", "x");
  ok(win.localStorage.getItem("other") === "x", "다른 키는 건드리지 않는다");
  const other = new Storage();
  other.setItem(key, JSON.stringify(items(1, "s")));
  ok(JSON.parse(other.getItem(key)).length === 1, "이 창의 localStorage 가 아니면 건드리지 않는다");
}

console.log("[매니페스트]");
{
  const tidy = MANIFEST.content_scripts.find((c) => c.js.includes("src/emoticonTidy.js"));
  const main = MANIFEST.content_scripts.find((c) => c.js.includes("src/emoticonRecentMax.js"));
  ok(tidy && !tidy.world && tidy.css?.includes("src/emoticonTidy.css") && tidy.all_frames === true, "정리 스크립트는 격리 월드·CSS 함께·모든 프레임");
  ok(main && main.world === "MAIN" && main.all_frames === true, "감싸기 스크립트는 MAIN 월드·모든 프레임");
}

// ── 3) 가짜 이모티콘 창 ────────────────────────────────────────────────────
const stored = [
  ...TIER1,
  { emojiId: "fakeTop", imageUrl: subUrl(P1, "top") },
  { emojiId: "fakeEnded", imageUrl: subUrl(P2, "ended") },
  { emojiId: "fakeOldName", imageUrl: subUrl(P1, "renamed") },
];
// 깨진 이미지는 대체 글자로 그려져 width 가 먹지 않으므로 1×1 그림을 넣는다.
const GIF = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const li = (e) => `<li class="_item_x_177" id="emoji_${e.emojiId}"><button type="button" class="_emoticon_x_182"><img src="${GIF}" alt="{:${e.emojiId}:}" width="32" height="32"></button></li>`;
const page = `<!doctype html><html><head><style>
body { margin: 0; background: #141517; color: #dfe2ea; font: 14px sans-serif; }
/* 우리 content.css 의 대비 변수(밝은/어두운). 치지직 --sem-color-* 은 시험에서 따로 넣어 본다. */
:root { --cheese-platter-surface-neutral-base: #e1e1e5; --cheese-platter-content-neutral-cool-stronger: #202224; }
.theme_dark { --cheese-platter-surface-neutral-base: #2e3033; --cheese-platter-content-neutral-cool-stronger: #dfe2ea; }
/* 치지직 본문 section 처럼 바깥에 transform 을 건다(fixed 툴팁이 밀려 단추를 가리던 조건). */
#root { transform: translate(0px, 0px); margin-top: 60px; }
#aside-chatting { position: relative; width: 353px; height: 898px; }
._area_nu1j9_49 { position: absolute; left: 0; right: 0; bottom: 0; height: 104px; }
._container_jao35_20 { position: absolute; left: 8px; right: 12px; bottom: 104px; display: flex; flex-direction: column; max-height: 698px; padding-top: 20px; box-sizing: border-box; background: #222326; }
._header_jao35_63 { height: 20px; padding: 0 20px; }
#popup_contents { flex: 1; min-height: 0; display: flex; flex-direction: column; }
._menu_4vgxl_17 { height: 52px; flex: none; }
/* 치지직 팩 줄(Flicking) 실측 CSS 를 줄인 것 */
.flicking-viewport { position: relative; overflow: hidden; padding: 0 29px; }
.flicking-camera { position: relative; display: flex; width: 100%; height: 100%; z-index: 1; }
.flicking-camera > * { flex-shrink: 0; padding: 4px; }
._category_x_70 { display: flex; width: 32px; height: 32px; padding: 0; border: 0; align-items: center; justify-content: center; }
._category_x_70 img { width: 28px; height: 28px; pointer-events: none; }
.blind { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
.flicking-arrow-prev, .flicking-arrow-next { position: absolute; top: 0; z-index: 2; width: 26px; height: 40px; padding: 0; }
.flicking-arrow-prev { left: 0; } .flicking-arrow-next { right: 0; }
.flicking-arrow-disabled { pointer-events: none; opacity: 0.4; }
#emoji_area { flex: 1; min-height: 0; overflow-y: auto; margin: 20px 20px 0; }
._subtitle_x_127 { display: block; height: 26px; margin-bottom: 10px; }
._list_x_162 { display: grid; grid-template-columns: repeat(auto-fill, 40px); gap: 6px 5px; padding: 0 5px; margin: 0; list-style: none; }
._list_x_162 li, ._list_x_162 button { width: 40px; height: 40px; padding: 0; }
._list_x_162 img { width: 32px; height: 32px; }
</style><style>${TIDY_CSS}</style></head><body><div id="root">
<aside id="aside-chatting"><div class="_area_nu1j9_49">
  <textarea id="chatInput" class="_input_x_19" placeholder="채팅을 입력해주세요"></textarea>
  <button id="open" type="button" class="_input_button_x_90" aria-haspopup="true" aria-expanded="false">이모티콘</button>
</div></aside>
<div id="sub" role="alertdialog" aria-modal="true" class="_container_jao35_20 _container_4d0zk_2" style="width:450px;height:495px;position:fixed;left:400px;top:0;bottom:auto"><div class="_header_jao35_63"><strong>내 정기구독 관리</strong></div><div id="popup_contents"><ul class="_emoticon_4d0zk_306"><li></li></ul></div></div>
</div></body></html>`;
// 팩 줄: 최근 → 지금 채널 팩 → 기본 팩 → 다른 구독 팩(치지직 차례). 팩 id·이름은 지어낸 값이다.
const PACK_IDS = [CH, "dp_1", "dp_2", "dp_3", "ck_1", ..."234567".split("").map((c) => c.repeat(32))];
const packItem = (id, i) => `<div class="_flicking_item_x_66"><button type="button" class="_category_x_70" id="emoji_pack_id_${id}" aria-current="false"><img src="${GIF}" alt=""><span class="blind">가짜팩${i + 1}</span></button></div>`;
const packMenu = `<div class="_menu_4vgxl_17"><div class="flicking-viewport _flicking_x_24"><div class="flicking-camera">` +
  `<div class="_flicking_item_x_66"><button type="button" class="_category_x_70" aria-current="true"><span class="blind">최근</span></button></div>` +
  PACK_IDS.map(packItem).join("") +
  `</div><button type="button" class="flicking-arrow-prev flicking-arrow-disabled">‹</button><button type="button" class="flicking-arrow-next">›</button></div></div>`;
const dialogHtml = `<div role="alertdialog" aria-modal="true" class="_container_jao35_20 _emoticon_nu1j9_75" style="height: 298px;">
  <div class="_header_jao35_63"><strong>이모티콘</strong></div>
  <div class="_contents_jao35_54" id="popup_contents">${packMenu}
    <div class="_area_4vgxl_104" id="emoji_area"><div class="_group_4vgxl_123" id="recent_emoticon"><strong class="_subtitle_x_127">최근 사용한 이모티콘</strong>
      <ul class="_list_x_162">${TIER1.map(li).join("")}</ul></div></div></div></div>`;

const prof = fs.mkdtempSync(path.join(os.tmpdir(), "cheese-emo-tidy-"));
const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-pipe", `--user-data-dir=${prof}`, "--no-first-run", "--window-size=1000,1000"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
let buf = "";
let seq = 0;
const pending = new Map();
chrome.stdio[4].on("data", (chunk) => {
  buf += chunk;
  for (let end; (end = buf.indexOf("\0")) >= 0;) {
    const raw = buf.slice(0, end);
    buf = buf.slice(end + 1);
    if (!raw) continue;
    const msg = JSON.parse(raw);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? p.reject(Error(JSON.stringify(msg.error))) : p.resolve(msg.result);
    }
  }
});
const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const id = ++seq;
  pending.set(id, { resolve, reject });
  chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  try {
    const { targetId } = await call("Target.createTarget", { url: "about:blank" });
    const { sessionId: s } = await call("Target.attachToTarget", { targetId, flatten: true });
    const ev = async (expression) => {
      const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, s);
      if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails).slice(0, 400));
      return r.result.value;
    };
    // localStorage 를 쓰려면 http(s) 문서가 필요하다. 요청을 가로채 가짜 페이지를 준다.
    await call("Fetch.enable", { patterns: [{ urlPattern: "https://chzzk.test/*" }] }, s);
    const onPaused = (chunk) => {};
    void onPaused;
    const navigate = call("Page.navigate", { url: `https://chzzk.test/live/${CH}` }, s);
    // Fetch.requestPaused 이벤트를 기다려 응답을 채운다.
    await new Promise((resolve) => {
      const handler = (chunk) => {
        const text = chunk.toString();
        for (const raw of text.split("\0")) {
          if (!raw.includes("Fetch.requestPaused")) continue;
          const msg = JSON.parse(raw);
          call("Fetch.fulfillRequest", {
            requestId: msg.params.requestId,
            responseCode: 200,
            responseHeaders: [{ name: "Content-Type", value: "text/html; charset=utf-8" }],
            body: Buffer.from(page).toString("base64"),
          }, s).then(resolve);
          chrome.stdio[4].off("data", handler);
        }
      };
      chrome.stdio[4].on("data", handler);
    });
    await navigate;
    await wait(300);
    await call("Fetch.disable", {}, s);

    // 가짜 chrome.storage·팩 API·치지직 클릭 처리(루트에서 받는다)를 세운다.
    await ev(`(() => {
      localStorage.setItem('userStatus.idhash', '${HASH}');
      localStorage.setItem('livechat-emoticon#${HASH}', ${JSON.stringify(JSON.stringify(stored))});
      // 칩 동작 시험을 위해 평소에도 '자동 정리' 단추를 보이게 켜 둔다(기본은 숨김 — 아래 '창 단추 표시 설정').
      const data = { cheeseFeatureHidden: { chatEmoticonAutoClean: true, chatEmoticonCleanChip: true } };
      const listeners = [];
      const fire = (changes) => listeners.forEach((fn) => fn(changes, 'local'));
      window.__store = data;
      window.__setStore = (obj) => { const ch = {}; for (const [k, v] of Object.entries(obj)) { ch[k] = { oldValue: data[k], newValue: v }; data[k] = v; } fire(ch); };
      Object.defineProperty(window, 'chrome', { configurable: true, value: { storage: {
        local: {
          get: async (keys) => Object.fromEntries((Array.isArray(keys) ? keys : [keys]).filter((k) => k in data).map((k) => [k, data[k]])),
          set: async (obj) => window.__setStore(obj),
          remove: async (k) => { const ch = { [k]: { oldValue: data[k] } }; delete data[k]; fire(ch); },
        },
        onChanged: { addListener: (fn) => listeners.push(fn) },
      } } });
      window.__fetches = 0;
      window.fetch = async (url) => { window.__fetches += 1; return { ok: true, json: async () => ({ content: ${JSON.stringify(PACKS)} }) }; };
      window.__chzzkClicks = [];
      document.getElementById('root').addEventListener('click', (e) => { const b = e.target.closest('button[class*="_emoticon_"]'); if (b) window.__chzzkClicks.push(b.closest('li').id); });
      // 이모티콘 버튼을 누르면 창을 새로 만든다(치지직처럼).
      const openBtn = document.getElementById('open');
      openBtn.addEventListener('click', () => {
        const old = document.querySelector('[class*="_emoticon_nu1j9_"]');
        if (old) { old.remove(); openBtn.setAttribute('aria-expanded', 'false'); return; }
        const area = document.querySelector('._area_nu1j9_49');
        area.insertAdjacentHTML('beforeend', ${JSON.stringify(dialogHtml)});
        openBtn.setAttribute('aria-expanded', 'true');
      });
      // 가짜 Flicking(치지직 번들의 동작을 줄인 것): 칸 위치는 DOM 차례로 앞 칸 끝에 이어 붙여 계산하고,
      // 팩을 누르고 떼면 그 팩을 고른 뒤 moveTo(내부 순번)으로 넘긴다. 화살표는 한 화면씩.
      window.__flick = { selects: 0, arrows: 0, pos: 0 };
      const camOf = (el) => el.closest('.flicking-viewport')?.querySelector('.flicking-camera');
      const internalPos = (cam, item) => { let p = 0; for (const c of cam.children) { if (c === item) break; p += c.offsetWidth; } return p; };
      const moveTo = (cam, p) => { const max = Math.max(0, [...cam.children].reduce((a, c) => a + c.offsetWidth, 0) - cam.clientWidth); window.__flick.pos = Math.min(max, Math.max(0, p)); cam.style.transform = 'translate(' + (-window.__flick.pos) + 'px)'; };
      let hold = null;
      document.getElementById('root').addEventListener('mousedown', (e) => { const cam = camOf(e.target); if (!cam || e.target.closest('[class^="flicking-arrow"]')) return; hold = [...cam.children].find((c) => c.contains(e.target)) || null; });
      window.addEventListener('mouseup', () => {
        const item = hold; hold = null; if (!item) return;
        const cam = item.parentElement; window.__flick.selects += 1;
        cam.querySelectorAll('button[aria-current]').forEach((b) => b.setAttribute('aria-current', String(item.contains(b))));
        moveTo(cam, internalPos(cam, item));
      });
      document.getElementById('root').addEventListener('click', (e) => {
        const a = e.target.closest('.flicking-arrow-prev, .flicking-arrow-next'); if (!a) return;
        const cam = camOf(a); window.__flick.arrows += 1;
        moveTo(cam, window.__flick.pos + (a.classList.contains('flicking-arrow-prev') ? -1 : 1) * cam.clientWidth);
      });
      // 치지직 플레이어처럼 Esc 를 받는 곳(넓은 화면 빠져나오기)을 센다.
      window.__escSeen = 0;
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.__escSeen += 1; });
      const sc = document.createElement('script'); sc.textContent = ${JSON.stringify(TIDY)}; document.head.append(sc);
      return new Promise((r) => setTimeout(() => r(1), 100));
    })()`);
    const dlg = `document.querySelector('[class*="_emoticon_nu1j9_"]')`;
    const btn = (label) => `[...${dlg}.querySelectorAll('.cheese-emo-tools .cheese-emo-btn')].find((b) => b.getAttribute('aria-label') === '${label}')`;
    const labelsOf = () => ev(`[...${dlg}.querySelectorAll('.cheese-emo-tools .cheese-emo-btn:not(.cheese-emo-chip):not(.is-fixed-icon)')].map((b) => b.getAttribute('aria-label')).join()`);
    const recent = () => ev(`JSON.parse(localStorage.getItem('livechat-emoticon#${HASH}')).map((e) => e.emojiId)`);
    const open = async () => { await ev(`document.getElementById('open').click(), 1`); await wait(450); };
    const closeIfOpen = async () => { if (await ev(`!!${dlg}`)) { await ev(`document.getElementById('open').click(), 1`); await wait(100); } };

    console.log("[창 열기·자동 정리]");
    await open();
    ok(await ev(`${dlg}.dataset.cheeseEmoTidy === '1'`), "이모티콘 창에 표시를 붙인다");
    ok(await ev(`!document.getElementById('sub').dataset.cheeseEmoTidy`), "같은 공용 팝업인 구독권 관리 패널은 건드리지 않는다");
    await wait(300);
    const afterClean = await recent();
    ok(!afterClean.includes("fakeEnded") && !afterClean.includes("fakeOldName"), "구독 끝남·이름 바뀜은 저장값에서 지운다");
    ok(afterClean.includes("fakeTop") && afterClean.length === 28, `윗 등급 전용은 남긴다(${afterClean.length}개)`);
    const toast = await ev(`${dlg}.querySelector('.cheese-emo-toast')?.textContent || ''`);
    ok(/2개를 정리했어요/.test(toast) && /구독 끝남 1/.test(toast) && /이름 바뀜 1/.test(toast) && /되돌리기/.test(toast), `정리 알림에 개수·까닭·되돌리기(${toast})`);
    await ev(`${dlg}.querySelector('.cheese-emo-undo').click(), 1`);
    ok((await recent()).length === 30, "정리 되돌리기는 지운 것을 되살린다");
    ok(await ev(`${dlg}.querySelector('.cheese-emo-count')?.textContent === '27/50'`), "제목 옆에 보이는 개수/최대 개수");
    ok((await labelsOf()) === "편집", "평소에는 자동 정리 칩과 '편집' 단추 하나");
    ok((await ev(`${dlg}.querySelector('.cheese-emo-chip')?.textContent`)) === "자동 정리 중", "자동 정리가 켜져 있으면 '자동 정리 중' 표시");
    ok(await ev(`!!${dlg}.querySelector('#recent_emoticon > strong > .cheese-emo-tools')`), "단추 줄은 제목 줄 안에 둔다(가려지지 않게)");
    ok(await ev(`(() => { const t = ${dlg}.querySelector('.cheese-emo-tools'); const r = t.getBoundingClientRect(); const hit = document.elementFromPoint(r.x + r.width - 4, r.y + r.height / 2); return t.contains(hit); })()`), "단추 줄이 화면 맨 위에 보인다(다른 요소에 가리지 않음)");
    const h = await ev(`${dlg}.getBoundingClientRect().height`);
    ok(h > 298 && h <= 698, `자동 높이는 최근 칸 줄 수에 맞춰 늘어난다(${Math.round(h)}px)`);
    const scroll = await ev(`(() => { const a = ${dlg}.querySelector('#emoji_area'); return a.scrollHeight - a.clientHeight; })()`);
    ok(scroll <= 1, `자동 높이에서는 최근 칸을 스크롤하지 않아도 다 보인다(넘침 ${scroll}px)`);
    ok((await ev(`window.__fetches`)) === 1, "팩 API 는 한 번만 부른다");

    console.log("[편집]");
    await ev(`${btn("편집")}.click(), 1`);
    await wait(50);
    ok(await ev(`${dlg}.dataset.cheeseEmoEditing === '1'`), "편집을 누르면 편집 모드");
    const labels = await labelsOf();
    ok(labels === "전체 삭제,완료", `편집 중 머리줄은 전체 삭제·완료(${labels})`);
    await ev(`window.__chzzkClicks = []; document.getElementById('emoji_fakeA3').querySelector('button').click(), 1`);
    await wait(50);
    ok(!(await recent()).includes("fakeA3"), "편집 중에 누른 이모티콘은 저장값에서 지운다");
    ok((await ev(`window.__chzzkClicks.length`)) === 0, "편집 중 클릭은 치지직(채팅에 넣기)에 닿지 않는다");
    ok(await ev(`getComputedStyle(document.getElementById('emoji_fakeA3')).display === 'none'`), "지운 칸은 바로 숨긴다");
    ok(await ev(`${dlg}.querySelector('.cheese-emo-count').textContent === '26/50'`), "개수도 바로 줄어든다");
    await ev(`${btn("완료")}.click(), 1`);
    await wait(50);
    await ev(`document.getElementById('emoji_fakeA4').querySelector('button').click(), 1`);
    ok((await ev(`window.__chzzkClicks.join()`)) === "emoji_fakeA4", "편집을 끝내면 클릭은 다시 치지직으로 간다");

    console.log("[전체 삭제·되돌리기]");
    const beforeClear = await recent();
    await ev(`${btn("편집")}.click(), 1`);
    await wait(30);
    await ev(`${btn("전체 삭제")}.click(), 1`);
    await wait(50);
    ok((await recent()).length === 0, "전체 삭제는 묻지 않고 바로 비운다");
    ok(await ev(`!!${dlg}.querySelector('.cheese-emo-empty')`), "비면 '최근 사용한 이모티콘이 없어요'");
    const undoLabel = await ev(`${dlg}.querySelector('.cheese-emo-undo').textContent`);
    ok(/되돌리기 \(15\)/.test(undoLabel), `15초 되돌리기(${undoLabel})`);
    await ev(`${dlg}.querySelector('.cheese-emo-undo').click(), 1`);
    await wait(50);
    ok((await recent()).join() === beforeClear.join(), "되돌리기를 누르면 원래 목록이 돌아온다");
    ok(await ev(`!${dlg}.querySelector('.cheese-emo-empty')`), "되돌린 뒤 빈 안내를 걷는다");
    await ev(`${btn("완료")}.click(), 1`);
    await wait(30);

    console.log("[높이 직접 끌기·두 번 눌러 자동]");
    await ev(`(() => { const g = ${dlg}.querySelector('.cheese-emo-grip'); const r = g.getBoundingClientRect(); const o = { bubbles: true, pointerId: 1, button: 0, clientX: r.x + 5, clientY: r.y + 5 };
      g.dispatchEvent(new PointerEvent('pointerdown', o)); g.dispatchEvent(new PointerEvent('pointermove', { ...o, clientY: o.clientY + 80 })); g.dispatchEvent(new PointerEvent('pointerup', o)); return 1; })()`);
    await wait(80);
    const saved = await ev(`window.__store.cheeseEmoticonWindowHeight`);
    ok(Math.abs(saved - (h - 80)) <= 2, `끌어 정한 높이를 저장한다(${saved}px)`);
    await ev(`${dlg}.querySelector('.cheese-emo-grip').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), 1`);
    await wait(80);
    ok((await ev(`'cheeseEmoticonWindowHeight' in window.__store`)) === false, "두 번 누르면 자동으로 돌아간다(저장값 지움)");

    console.log("[채팅창 너비·테마]");
    await ev(`document.getElementById('aside-chatting').style.width = '240px', 1`);
    await wait(150);
    const narrowH = await ev(`${dlg}.getBoundingClientRect().height`);
    ok(narrowH > h + 20, `창이 열린 채로 채팅창을 좁히면 자동 높이를 다시 잰다(${Math.round(h)} → ${Math.round(narrowH)}px)`);
    const overlap = await ev(`(() => { const st = ${dlg}.querySelector('#recent_emoticon > strong'); const tools = st.querySelector('.cheese-emo-tools').getBoundingClientRect(); const range = document.createRange(); range.selectNodeContents(st.firstChild); const text = range.getBoundingClientRect(); return !(tools.bottom <= text.top || tools.top >= text.bottom || tools.left >= text.right || tools.right <= text.left); })()`);
    ok(!overlap, "좁은 채팅창에서도 단추 줄이 제목 글자와 겹치지 않는다");
    await ev(`document.getElementById('aside-chatting').style.width = '', 1`);
    await wait(150);
    await ev(`${btn("편집")}.click(), 1`);
    await wait(30);
    const doneLight = await ev(`getComputedStyle(${btn("완료")}).color`);
    await ev(`document.getElementById('root').classList.add('theme_dark'), 1`);
    const doneDark = await ev(`getComputedStyle(${btn("완료")}).color`);
    ok(doneLight === "rgb(255, 255, 255)" && doneDark === "rgb(14, 15, 16)", `'완료' 글자: 밝은 화면 흰색·어두운 화면 검은색(${doneLight} / ${doneDark})`);
    await ev(`${btn("완료")}.click(), 1`);
    await ev(`document.getElementById('root').classList.remove('theme_dark'), 1`);

    console.log("[좁은 창: 글자 → 아이콘 → 줄바꿈]");
    for (const editing of [false, true]) {
      if (editing) { await ev(`${btn("편집")}.click(), 1`); await wait(30); }
      const seq = [];
      let bad = "";
      // 210px 아래는 제목 글자('최근 사용한 이모티콘')부터 두 줄로 접혀 비교 기준이 없다(실제 채팅창은 그만큼 좁아지지 않는다).
      for (let w = 460; w >= 220; w -= 10) {
        await ev(`document.getElementById('aside-chatting').style.width = '${w}px', 1`);
        await wait(40);
        const st = await ev(`(() => { const st = ${dlg}.querySelector('#recent_emoticon > strong'); const tools = st.querySelector('.cheese-emo-tools'); const t = tools.getBoundingClientRect(); const c = st.querySelector('.cheese-emo-count').getBoundingClientRect(); const range = document.createRange(); range.selectNodeContents(st.firstChild); const text = range.getBoundingClientRect(); const overlap = !(t.bottom <= text.top || t.top >= text.bottom || t.left >= text.right || t.right <= text.left); return { icons: [...tools.querySelectorAll('.cheese-emo-btn.is-icon:not(.is-fixed-icon)')].map((b) => b.classList.contains('cheese-emo-chip') ? '칩' : b.getAttribute('aria-label')).join('+'), wrapped: t.top >= c.bottom - 2, overlap, over: Math.round(t.right - st.getBoundingClientRect().right) }; })()`);
        // 아랫줄로 내린 뒤에도 제목 폭을 넘으면 다시 아이콘으로 바꾼다(아주 좁은 채팅창). 그 단계는 차례만 보지 않고 넘침만 본다.
        const key = st.wrapped ? "글자 줄바꿈" : st.icons || "글자";
        if (seq.at(-1) !== key && !(st.wrapped && seq.at(-1) === "글자 줄바꿈")) seq.push(key);
        if (st.overlap) bad = `${w}px 겹침`;
        if (st.over > 1) bad = `${w}px 단추 줄이 제목 폭을 ${st.over}px 넘음`;
      }
      const want = editing ? "글자 → 칩 → 칩+전체 삭제 → 칩+전체 삭제+완료 → 글자 줄바꿈" : "글자 → 칩 → 칩+편집 → 글자 줄바꿈";
      ok(seq.join(" → ") === want && !bad, `${editing ? "편집 중" : "평소"}: 자동 정리 → 전체 삭제 → 완료(편집) 차례로 아이콘, 모두 아이콘이어도 넘치면 글자로 줄바꿈(${seq.join(" → ")}${bad ? ", " + bad : ""})`);
      if (editing) { await ev(`${btn("완료")}.click(), 1`); await wait(30); }
    }
    await ev(`document.getElementById('aside-chatting').style.width = '', 1`);
    await wait(80);

    console.log("[자동 정리 칩·툴팁·알림 색]");
    ok(await ev(`!${dlg}.querySelector('[title]')`), "창 안에 붙인 것에는 title 말풍선을 쓰지 않는다");
    await ev(`${btn("자동 정리 중")}.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })), 1`);
    const tip = await ev(`(() => { const t = ${dlg}.querySelector('.cheese-emo-tooltip'); return t && !t.hidden ? t.textContent : ''; })()`);
    ok(/정리합니다/.test(tip) && !/끕니다|켭니다|치웁니다/.test(tip), `칩에 올리면 짧은 직접 그린 툴팁(${tip})`);
    const cover = await ev(`(() => { const a = ${btn("자동 정리 중")}.getBoundingClientRect(); const t = ${dlg}.querySelector('.cheese-emo-tooltip').getBoundingClientRect(); return { gap: Math.round(a.top - t.bottom), overlap: !(t.bottom <= a.top || t.top >= a.bottom || t.left >= a.right || t.right <= a.left) }; })()`);
    ok(!cover.overlap && cover.gap >= 0 && cover.gap <= 10, `툴팁은 단추 바로 위에 뜨고 가리지 않는다(바깥 transform 이 있어도, 간격 ${cover.gap}px)`);
    // 다른 단추(오른쪽 끝)에 먼저 올렸다가 자동 정리 단추에 올리면 툴팁이 엉뚱한 자리에 뜨던 문제.
    {
      await ev(`${btn("편집")}.click(), 1`);
      await wait(30);
      await ev(`document.getElementById('aside-chatting').style.width = '300px', 1`);
      await wait(120);
      const place = async (first) => {
        if (first) await ev(`${first}.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })), 1`);
        await ev(`${dlg}.querySelector('.cheese-emo-chip').dispatchEvent(new MouseEvent('mouseover', { bubbles: true })), 1`);
        return ev(`(() => { const a = ${dlg}.querySelector('.cheese-emo-chip').getBoundingClientRect(); const t = ${dlg}.querySelector('.cheese-emo-tooltip').getBoundingClientRect(); return { gap: Math.round(a.top - t.bottom), dx: Math.round((t.left + t.right) / 2 - (a.left + a.right) / 2), w: Math.round(t.width), h: Math.round(t.height) }; })()`);
      };
      await ev(`document.body.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })), 1`);
      const fresh = await place(null);
      await ev(`document.body.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })), 1`);
      const after = await place(btn("크기·최대 개수"));
      ok(JSON.stringify(fresh) === JSON.stringify(after) && after.gap >= 0 && after.gap <= 10,
        `다른 단추에 올렸다가 와도 툴팁 자리·크기가 같다(처음 ${JSON.stringify(fresh)} / 다른 단추 뒤 ${JSON.stringify(after)})`);
      await ev(`document.body.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })), 1`);
      await ev(`document.getElementById('aside-chatting').style.width = '', 1`);
      await wait(120);
      await ev(`${btn("완료")}.click(), 1`);
      await wait(30);
    }
    const tipLight = await ev(`(() => { const cs = getComputedStyle(${dlg}.querySelector('.cheese-emo-tooltip')); return cs.backgroundColor + '|' + cs.color; })()`);
    await ev(`document.getElementById('root').classList.add('theme_dark'), 1`);
    const tipDark = await ev(`(() => { const cs = getComputedStyle(${dlg}.querySelector('.cheese-emo-tooltip')); return cs.backgroundColor + '|' + cs.color; })()`);
    await ev(`document.getElementById('root').classList.remove('theme_dark'), 1`);
    ok(tipLight === "rgb(225, 225, 229)|rgb(32, 34, 36)" && tipDark === "rgb(46, 48, 51)|rgb(223, 226, 234)", `툴팁 색은 테마별 대비 변수(${tipLight} / ${tipDark})`);
    await ev(`document.documentElement.style.cssText = '--sem-color-surface-neutral-base: #010203; --sem-color-content-neutral-cool-stronger: #040506', 1`);
    const tipSem = await ev(`(() => { const cs = getComputedStyle(${dlg}.querySelector('.cheese-emo-tooltip')); return cs.backgroundColor + '|' + cs.color; })()`);
    await ev(`document.documentElement.style.cssText = '', 1`);
    ok(tipSem === "rgb(1, 2, 3)|rgb(4, 5, 6)", `치지직 말풍선 변수(--sem-color-*)가 있으면 그것을 쓴다(${tipSem})`);
    await ev(`${dlg}.querySelector('.cheese-emo-grip').dispatchEvent(new MouseEvent('mouseover', { bubbles: true })), 1`);
    ok((await ev(`${dlg}.querySelector('.cheese-emo-tooltip').textContent`)) === "끌어서 높이 조절 · 두 번 눌러 자동", "높이 막대도 직접 그린 툴팁");
    await ev(`document.body.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })), 1`);
    ok(await ev(`${dlg}.querySelector('.cheese-emo-tooltip').hidden`), "밖으로 나가면 툴팁을 숨긴다");
    await ev(`${btn("자동 정리 중")}.click(), 1`);
    await wait(80);
    ok((await ev(`window.__store.cheeseFeatureHidden.chatEmoticonAutoClean`)) === false && (await ev(`!!${btn("자동 정리 꺼짐")}`)), "칩을 누르면 자동 정리를 끄고 '자동 정리 꺼짐'으로 바뀐다");
    await ev(`${btn("자동 정리 꺼짐")}.click(), 1`);
    await wait(80);
    ok((await ev(`window.__store.cheeseFeatureHidden.chatEmoticonAutoClean`)) === true && (await ev(`!!${btn("자동 정리 중")}`)), "다시 누르면 켠다");
    await ev(`(() => { const d = ${dlg}; const t = document.createElement('div'); t.className = 'cheese-emo-toast'; t.innerHTML = '<span>가짜 알림<small>까닭</small></span>'; d.append(t); return 1; })()`);
    const toastLight = await ev(`(() => { const t = ${dlg}.querySelector('.cheese-emo-toast'); const cs = getComputedStyle(t); return cs.backgroundColor + '|' + cs.color; })()`);
    await ev(`document.getElementById('root').classList.add('theme_dark'), 1`);
    const toastDark = await ev(`(() => { const t = ${dlg}.querySelector('.cheese-emo-toast'); const cs = getComputedStyle(t); return cs.backgroundColor + '|' + cs.color; })()`);
    await ev(`document.getElementById('root').classList.remove('theme_dark'); ${dlg}.querySelector('.cheese-emo-toast').remove(), 1`);
    ok(toastLight === "rgb(255, 255, 255)|rgb(29, 31, 34)" && toastDark === "rgb(58, 61, 66)|rgb(242, 244, 245)", `알림: 밝은 화면은 흰 바탕·짙은 글자, 어두운 화면은 회색 바탕·밝은 글자(${toastLight} / ${toastDark})`);

    console.log("[하나씩 지우고 마지막 것부터 되돌리기]");
    {
      const orig = await recent();
      await ev(`${btn("편집")}.click(), 1`);
      await wait(30);
      for (const id of ["fakeA5", "fakeA8", "fakeA2"]) {
        await ev(`document.getElementById('emoji_${id}').querySelector('button').click(), 1`);
        await wait(40);
      }
      const t1 = await ev(`${dlg}.querySelector('.cheese-emo-toast')?.textContent || ''`);
      ok(!(await recent()).some((id) => ["fakeA5", "fakeA8", "fakeA2"].includes(id)) && /3개/.test(t1) && /되돌리기 \(15\)/.test(t1), `세 개를 지우면 알림에 되돌릴 수 있는 개수(${t1})`);
      ok(await ev(`!!${dlg}.querySelector('.cheese-emo-toast img.cheese-emo-toast-img')`), "알림에 마지막에 지운 이모티콘 그림");
      const order = [];
      for (let i = 0; i < 3; i += 1) {
        const before = new Set(await recent());
        await ev(`${dlg}.querySelector('.cheese-emo-undo').click(), 1`);
        await wait(40);
        order.push((await recent()).find((id) => !before.has(id)));
      }
      ok(order.join() === "fakeA2,fakeA8,fakeA5", `지운 차례의 반대로 하나씩 되돌린다(${order.join()})`);
      ok((await recent()).join() === orig.join(), "모두 되돌리면 원래 자리·순서 그대로");
      ok(await ev(`!${dlg}.querySelector('.cheese-emo-toast')`), "다 되돌리면 알림을 닫는다");
      await ev(`document.getElementById('emoji_fakeA6').querySelector('button').click(), 1`);
      await wait(40);
      await ev(`${btn("전체 삭제")}.click(), 1`);
      await wait(40);
      await ev(`${dlg}.querySelector('.cheese-emo-undo').click(), 1`);
      await wait(40);
      ok(!(await recent()).includes("fakeA6") && (await recent()).length === orig.length - 1 && (await ev(`!${dlg}.querySelector('.cheese-emo-toast')`)),
        "전체 삭제를 하면 그전 하나씩 지운 되돌리기는 버린다(전체 삭제 되돌리기는 그 직전 목록으로)");
      await ev(`localStorage.setItem('livechat-emoticon#${HASH}', ${JSON.stringify(JSON.stringify(stored.slice(0, 28)))}), 1`);
      await ev(`${btn("완료")}.click(), 1`);
      await wait(40);
    }

    console.log("[크기·최대 개수 칸]");
    {
      await ev(`${btn("편집")}.click(), 1`);
      await wait(30);
      ok(await ev(`(() => { const b = ${btn("크기·최대 개수")}; return !!b && b.classList.contains('is-icon'); })()`), "편집 중에는 크기·최대 개수 단추가 있고 넓어도 아이콘");
      const h0 = await ev(`${dlg}.getBoundingClientRect().height`);
      await ev(`${btn("크기·최대 개수")}.click(), 1`);
      await wait(60);
      ok(await ev(`!!${dlg}.querySelector('#recent_emoticon > strong > .cheese-emo-panel') && ${btn("크기·최대 개수")}.getAttribute('aria-expanded') === 'true'`), "누르면 제목 아래에 칸이 펼쳐진다");
      const h1 = await ev(`${dlg}.getBoundingClientRect().height`);
      ok(h1 > h0 + 60, `칸이 그리드를 밀어 내려 자동 높이가 늘어난다(${Math.round(h0)} → ${Math.round(h1)}px)`);
      const range = (k) => `${dlg}.querySelector('[data-emo-${k}]')`;
      const setRange = (k, v) => ev(`(() => { const r = ${range(k)}; r.value = '${v}'; r.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
      await setRange("size", 40);
      await wait(20);
      ok((await ev(`document.getElementById('emoji_fakeA1').offsetWidth`)) === 48, "크기는 움직이는 대로 그리드에 바로 반영");
      await wait(320);
      ok((await ev(`window.__store.cheeseEmoticonSize`)) === 40, "크기를 저장한다(설정 화면과 같은 값)");
      await ev(`${dlg}.querySelector('[data-emo-reset="size"]').click(), 1`);
      await wait(320);
      ok((await ev(`window.__store.cheeseEmoticonSize`)) === 32, "크기 기본값(32px)");
      await setRange("max", 60);
      await wait(40);
      ok((await ev(`window.__store.cheeseEmoticonRecentMax`)) === 60 && !(await ev(`${dlg}.querySelector('[data-emo-help]').hidden`)), "올리면 바로 저장하고 50개 초과 안내를 보인다");
      const listBefore = await recent();
      await setRange("max", 5);
      await wait(40);
      const drops = await ev(`${dlg}.querySelectorAll('#recent_emoticon li[data-cheese-emo-drop]').length`);
      const warn = await ev(`(() => { const w = ${dlg}.querySelector('[data-emo-warn]'); return w.hidden ? '' : w.textContent; })()`);
      ok(drops > 0 && /개가 지워집니다/.test(warn) && /적용/.test(warn), `보이는 것보다 낮추면 지워질 칸 ${drops}개를 표시하고 경고·적용(${warn})`);
      ok((await ev(`window.__store.cheeseEmoticonRecentMax`)) === 60 && (await recent()).length === listBefore.length, "적용 전에는 저장값·목록을 그대로 둔다");
      await ev(`${btn("크기·최대 개수")}.click(), 1`);
      await wait(40);
      ok(await ev(`!${dlg}.querySelector('.cheese-emo-panel') && !${dlg}.querySelector('[data-cheese-emo-drop]')`), "적용하지 않고 닫으면 표시를 걷고 원래 값");
      await ev(`${btn("크기·최대 개수")}.click(), 1`);
      await wait(40);
      ok((await ev(`${range("max")}.value`)) === "60", "다시 열면 저장된 값(60)");
      await setRange("max", 5);
      await wait(40);
      await ev(`${dlg}.querySelector('[data-emo-apply]').click(), 1`);
      await wait(60);
      const applied = await ev(`${dlg}.querySelector('.cheese-emo-toast')?.textContent || ''`);
      ok((await ev(`window.__store.cheeseEmoticonRecentMax`)) === 5 && (await recent()).length === 5 && /5개로 줄여/.test(applied), `적용하면 저장하고 지운다(${applied})`);
      await ev(`${dlg}.querySelector('.cheese-emo-undo').click(), 1`);
      await wait(60);
      ok((await ev(`window.__store.cheeseEmoticonRecentMax`)) === 60 && (await recent()).join() === listBefore.join(), "되돌리면 목록과 최대 개수가 돌아온다");
      await setRange("max", 50);
      await wait(40);
      await ev(`${btn("완료")}.click(), 1`);
      await wait(40);
      ok(await ev(`!${dlg}.querySelector('.cheese-emo-panel') && !${btn("크기·최대 개수")}`), "편집을 끝내면 칸과 단추를 걷는다");
      await ev(`${dlg}.querySelector('.cheese-emo-count').click(), 1`);
      await wait(40);
      ok(await ev(`${dlg}.dataset.cheeseEmoEditing === '1' && !!${dlg}.querySelector('.cheese-emo-panel')`), "개수 숫자를 누르면 편집 모드로 들어가며 칸을 연다");
      ok((await ev(`${dlg}.querySelector('.cheese-emo-count').dataset.cheeseEmoTip`)) === "최대 개수 바꾸기", "개수 숫자 툴팁 '최대 개수 바꾸기'");
      await ev(`${btn("완료")}.click(), 1`);
      await wait(40);
    }

    console.log("[칸: 직접 정한 높이·원래 값·좁은 폭·알림 닫기]");
    {
      await ev(`window.__setStore({ cheeseEmoticonWindowHeight: 200 }), 1`);
      await wait(80);
      const hm = await ev(`${dlg}.getBoundingClientRect().height`);
      await ev(`${btn("편집")}.click(), 1`);
      await wait(30);
      await ev(`${btn("크기·최대 개수")}.click(), 1`);
      await wait(80);
      const view = await ev(`(() => { const a = ${dlg}.querySelector('#emoji_area').getBoundingClientRect(); const p = ${dlg}.querySelector('.cheese-emo-panel').getBoundingClientRect(); return { h: ${dlg}.getBoundingClientRect().height, inView: p.top >= a.top - 1 && p.bottom <= a.bottom + 1 }; })()`);
      ok(Math.round(hm) === 200 && view.h > 200 && view.inView, `직접 정한 높이(200px)가 작으면 칸이 열린 동안 칸이 다 보이게 키운다(${Math.round(view.h)}px)`);
      await ev(`${btn("크기·최대 개수")}.click(), 1`);
      await wait(80);
      ok(Math.round(await ev(`${dlg}.getBoundingClientRect().height`)) === 200, "칸을 닫으면 직접 정한 높이로 돌아간다");
      await ev(`window.__setStore({ cheeseEmoticonWindowHeight: null }), delete window.__store.cheeseEmoticonWindowHeight, 1`);
      await ev(`${btn("크기·최대 개수")}.click(), 1`);
      await wait(60);

      const square = await ev(`[...${dlg}.querySelectorAll('.cheese-emo-btn.is-icon')].map((b) => { const r = b.getBoundingClientRect(); return Math.round(r.width) + 'x' + Math.round(r.height); }).join()`);
      ok(square.split(",").every((x) => x === "22x22"), `아이콘 단추는 정사각형 22×22(${square})`);

      const prevVisible = () => ev(`(() => { const b = ${dlg}.querySelector('[data-emo-prev="size"]'); return b.hidden ? '' : b.dataset.cheeseEmoTip; })()`);
      const drag = (k, v) => ev(`(() => { const r = ${dlg}.querySelector('[data-emo-${k}]'); r.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); r.value = '${v}'; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`);
      ok((await prevVisible()) === "", "칸을 연 뒤 바꾸지 않았으면 '원래 값' 단추를 숨긴다");
      await drag("size", 40);
      await wait(40);
      await drag("size", 44);
      await wait(40);
      ok((await prevVisible()) === "원래 값 32px로", "여러 번 바꿔도 '원래 값'은 칸을 열 때 설정돼 있던 값(툴팁에 값)");
      await ev(`${dlg}.querySelector('[data-emo-prev="size"]').click(), 1`);
      await wait(320);
      ok((await ev(`window.__store.cheeseEmoticonSize`)) === 32 && (await prevVisible()) === "", "'원래 값'을 누르면 그 값으로 돌아가고 단추를 숨긴다");
      await drag("size", 40);
      await wait(320);
      await ev(`${btn("크기·최대 개수")}.click(), 1`);
      await wait(40);
      await ev(`${btn("크기·최대 개수")}.click(), 1`);
      await wait(60);
      ok((await prevVisible()) === "", "칸을 닫았다 다시 열면 그때 값(40px)이 새 원래 값");
      await drag("size", 48);
      await wait(40);
      ok((await prevVisible()) === "원래 값 40px로", "다시 바꾸면 원래 값은 40px");
      await ev(`${dlg}.querySelector('[data-emo-reset="size"]').click(), 1`);
      await wait(320);
      ok((await ev(`window.__store.cheeseEmoticonSize`)) === 32 && (await prevVisible()) === "원래 값 40px로", "'치지직 32px'을 누르면 기본값, 원래 값은 그대로 40px");
      await ev(`${dlg}.querySelector('[data-emo-reset="size"]').click(), 1`);
      await wait(320);
      await drag("max", 60);
      await wait(40);
      ok((await ev(`${dlg}.querySelector('[data-emo-prev="max"]').dataset.cheeseEmoTip`)) === "원래 값 50개로", "최대 개수도 원래 값(50개)");
      await ev(`${dlg}.querySelector('[data-emo-reset="max"]').click(), 1`);
      await wait(40);
      ok((await ev(`window.__store.cheeseEmoticonRecentMax`)) === 50, "'치지직 50개'를 누르면 50");
      const help = await ev(`${dlg}.querySelector('[data-emo-help]').textContent`);
      ok(help.length <= 24, `50개 초과 안내는 짧게(${help})`);

      await ev(`document.getElementById('aside-chatting').style.width = '220px', 1`);
      await wait(120);
      const clip = await ev(`(() => { const st = ${dlg}.querySelector('#recent_emoticon > strong').getBoundingClientRect(); const p = ${dlg}.querySelector('.cheese-emo-panel').getBoundingClientRect(); const t = ${dlg}.querySelector('.cheese-emo-tools').getBoundingClientRect(); return { panel: Math.round(p.right - st.right), tools: Math.round(t.right - st.right) }; })()`);
      ok(clip.panel <= 1 && clip.tools <= 1, `가장 좁은 채팅창에서도 칸·단추 줄이 제목 폭을 넘지 않는다(넘침 칸 ${clip.panel}px·단추 ${clip.tools}px)`);
      await drag("size", 36);
      await wait(40);
      ok(await ev(`${dlg}.querySelector('[data-emo-prev="size"]').classList.contains('is-icon')`), "좁으면 원래 값은 rotate-ccw 아이콘");
      await ev(`${dlg}.querySelector('[data-emo-reset="size"]').click(), 1`);
      await wait(320);
      await ev(`${btn("자동 정리 중")}.click(), 1`);
      await wait(60);
      const offChip = await ev(`(() => { const b = ${btn("자동 정리 꺼짐")}; return b.classList.contains('is-icon') + '|' + getComputedStyle(b).opacity + '|' + getComputedStyle(b).outlineStyle; })()`);
      ok(offChip === "true|0.5|dashed", `자동 정리 꺼짐 아이콘은 흐리게·점선 테(${offChip})`);
      await ev(`${btn("자동 정리 꺼짐")}.click(), 1`);
      await wait(60);
      await ev(`document.getElementById('emoji_fakeA9').querySelector('button').click(), 1`);
      await wait(60);
      const undoIcon = await ev(`(() => { const u = ${dlg}.querySelector('.cheese-emo-undo'); return getComputedStyle(u.querySelector('.cheese-emo-ico')).display + '|' + getComputedStyle(u.querySelector('.cheese-emo-label')).display; })()`);
      ok(undoIcon === "block|none", `좁으면 '되돌리기'는 rotate-ccw 아이콘(${undoIcon})`);
      await ev(`document.getElementById('aside-chatting').style.width = '', 1`);
      await wait(120);
      ok((await ev(`(() => { const u = ${dlg}.querySelector('.cheese-emo-undo'); return getComputedStyle(u.querySelector('.cheese-emo-label')).display; })()`)) !== "none", "넓으면 '되돌리기' 글자");
      await ev(`${dlg}.querySelector('.cheese-emo-toast-x').click(), 1`);
      await wait(40);
      ok(await ev(`!${dlg}.querySelector('.cheese-emo-toast')`), "알림 닫기 단추");
      await ev(`document.getElementById('emoji_fakeA10').querySelector('button').click(), 1`);
      await wait(40);
      ok(!/되돌릴 수 있는 것/.test(await ev(`${dlg}.querySelector('.cheese-emo-toast').textContent`)), "닫으면 쌓인 되돌리기를 버린다(다음 알림은 하나부터)");
      await ev(`${dlg}.querySelector('.cheese-emo-undo').click(), 1`);
      await ev(`localStorage.setItem('livechat-emoticon#${HASH}', ${JSON.stringify(JSON.stringify(stored.slice(0, 28)))}), 1`);
      await ev(`${btn("완료")}.click(), 1`);
      await wait(40);
    }

    console.log("[크기·최대 개수]");
    await ev(`window.__setStore({ cheeseEmoticonSize: 40 }), 1`);
    await wait(80);
    const cell = await ev(`document.getElementById('emoji_fakeA1').offsetWidth`);
    const img = await ev(`parseFloat(getComputedStyle(document.getElementById('emoji_fakeA1').querySelector('img')).width)`);
    ok(cell === 48 && img === 40, `크기 40px → 칸 48px·그림 40px(${cell}/${img})`);
    const sub = await ev(`getComputedStyle(document.querySelector('#sub li')).width`);
    ok(sub !== "48px", "구독권 패널 이모티콘 크기는 바꾸지 않는다");
    await ev(`window.__setStore({ cheeseEmoticonSize: 32 }), 1`);
    await wait(80);
    ok(await ev(`!document.getElementById('cheese-emo-tidy-size')`), "32px(치지직 기본)이면 크기 규칙을 걷는다");
    await ev(`window.__setStore({ cheeseEmoticonRecentMax: 3 }), 1`);
    await wait(80);
    await closeIfOpen();
    await open();
    ok((await recent()).length === 3, "최대 3개로 줄이면 창을 열 때 저장값을 자른다");
    const visible = await ev(`[...${dlg}.querySelectorAll('#recent_emoticon li')].filter((li) => getComputedStyle(li).display !== 'none').length`);
    ok(visible === 3 && (await ev(`${dlg}.querySelector('.cheese-emo-count').textContent === '3/3'`)), `이번 창에서도 3개만 보인다(${visible})`);
    await ev(`window.__setStore({ cheeseEmoticonRecentMax: 50 }), 1`);
    await wait(50);

    console.log("[창 단추 표시 설정]");
    await ev(`window.__setStore({ cheeseFeatureHidden: { chatEmoticonAutoClean: true, chatEmoticonCleanChip: false } }), 1`);
    await wait(80);
    ok(await ev(`!${dlg}.querySelector('.cheese-emo-chip') && !!${btn("편집")}`), "'자동 정리' 단추를 숨기면 칩이 없다(편집은 그대로)");
    ok(await ev(`(() => { ${btn("편집")}.click(); return 1; })()`) && await ev(`new Promise((r) => setTimeout(() => r(!!${dlg}.querySelector('.cheese-emo-chip')), 40))`), "숨겨도 편집 중에는 자동 정리 단추가 보인다");
    await ev(`${btn("완료")}.click(), 1`);
    await wait(40);
    await ev(`window.__setStore({ cheeseFeatureHidden: { chatEmoticonAutoClean: true } }), 1`);
    await wait(80);
    ok(await ev(`!${dlg}.querySelector('.cheese-emo-chip')`), "'자동 정리' 단추는 기본(설정값 없음)으로 평소에 숨긴다");
    await ev(`window.__setStore({ cheeseFeatureHidden: { chatEmoticonAutoClean: true, chatEmoticonCleanChip: true, chatEmoticonEditButton: false } }), 1`);
    await wait(80);
    ok(await ev(`!${btn("편집")} && !!${dlg}.querySelector('.cheese-emo-chip')`), "'편집' 단추를 숨기면 편집 단추가 없다(칩은 그대로)");
    await ev(`${dlg}.querySelector('.cheese-emo-count').click(), 1`);
    await wait(60);
    ok(await ev(`${dlg}.dataset.cheeseEmoEditing === '1' && !!${btn("완료")} && !!${btn("전체 삭제")}`), "편집 단추를 숨겨도 개수 숫자로 편집 모드에 들어가 완료·전체 삭제를 쓴다");
    await ev(`${btn("완료")}.click(), 1`);
    await wait(40);
    await ev(`window.__setStore({ cheeseFeatureHidden: { chatEmoticonAutoClean: true, chatEmoticonCleanChip: true } }), 1`);
    await wait(80);
    ok(await ev(`!!${btn("편집")} && !!${dlg}.querySelector('.cheese-emo-chip')`), "다시 켜면 둘 다 보인다");

    console.log("[지운 뒤 되돌리기 끄기]");
    {
      await ev(`window.__setStore({ cheeseFeatureHidden: { chatEmoticonAutoClean: true, chatEmoticonCleanChip: true, chatEmoticonDeleteUndo: false } }), 1`);
      await wait(80);
      await ev(`${btn("편집")}.click(), 1`);
      await wait(30);
      await ev(`document.getElementById('emoji_fakeA7').querySelector('button').click(), 1`);
      await wait(40);
      ok(!(await recent()).includes("fakeA7") && (await ev(`!${dlg}.querySelector('.cheese-emo-toast')`)), "끄면 하나씩 지울 때 되돌리기 알림 없이 지운다");
      await ev(`${btn("전체 삭제")}.click(), 1`);
      await wait(40);
      ok((await recent()).length === 0 && (await ev(`!${dlg}.querySelector('.cheese-emo-toast')`)), "끄면 전체 삭제도 알림 없이 지운다");
      await ev(`localStorage.setItem('livechat-emoticon#${HASH}', ${JSON.stringify(JSON.stringify(stored.slice(0, 28)))}), 1`);
      await ev(`window.__setStore({ cheeseFeatureHidden: { chatEmoticonAutoClean: true, chatEmoticonCleanChip: true } }), 1`);
      await wait(80);
      await ev(`document.getElementById('emoji_fakeA7').querySelector('button').click(), 1`);
      await wait(40);
      ok(await ev(`!!${dlg}.querySelector('.cheese-emo-undo')`), "설정값이 없으면(기본) 되돌리기 알림을 보인다");
      await ev(`${dlg}.querySelector('.cheese-emo-undo').click(), 1`);
      await ev(`${btn("완료")}.click(), 1`);
      await wait(40);
    }

    // 신뢰된 입력(CDP): 끌기·단축키는 isTrusted·포인터 순서를 그대로 거친다.
    const mouse = (type, x, y, buttons = 1) =>
      call("Input.dispatchMouseEvent", { type, x, y, button: buttons || type !== "mouseMoved" ? "left" : "none", buttons, clickCount: 1 }, s);
    const key = async (code, keyName) => {
      const vk = { KeyE: 69, KeyJ: 74, Escape: 27 }[code];
      await call("Input.dispatchKeyEvent", { type: "rawKeyDown", code, key: keyName, windowsVirtualKeyCode: vk }, s);
      await call("Input.dispatchKeyEvent", { type: "keyUp", code, key: keyName, windowsVirtualKeyCode: vk }, s);
      await wait(120);
    };
    const center = (sel) => ev(`(() => { const r = ${sel}.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    const flags = () => ev(`JSON.stringify(window.__store.cheeseFeatureHidden || {})`);

    console.log("[팩 순서]");
    {
      const item = (id) => `document.getElementById('emoji_pack_id_${id}').parentElement`;
      const cam = `${dlg}.querySelector('.flicking-camera')`;
      const vp = `${dlg}.querySelector('.flicking-viewport')`;
      const visualIds = () => ev(`[...${cam}.children].map((c) => ({ id: c.querySelector('button').id.replace('emoji_pack_id_', '') || 'R', r: c.getBoundingClientRect() }))
        .sort((a, b) => Math.abs(a.r.top - b.r.top) > 4 ? a.r.top - b.r.top : a.r.left - b.r.left).map((x) => x.id)`);
      const inView = (id) => ev(`(() => { const v = ${vp}.getBoundingClientRect(); const r = ${item(id)}.getBoundingClientRect(); return r.left >= v.left - 1 && r.right <= v.right + 1; })()`);
      const savedFlags = await flags();
      await closeIfOpen();
      await open();
      ok(await ev(`!${vp}.hasAttribute('data-cheese-emo-order') && ![...${cam}.children].some((c) => c.style.order)`), "저장한 순서가 없으면 팩 줄을 건드리지 않는다");
      await ev(`${btn("편집")}.click(), 1`);
      await wait(60);
      ok(await ev(`${dlg}.hasAttribute('data-cheese-emo-packedit') && getComputedStyle(${cam}).flexWrap === 'wrap'`), "편집 중에는 팩 줄을 여러 줄로 펼친다");
      ok(await ev(`(() => { const v = ${vp}.getBoundingClientRect(); return [...${cam}.children].every((c) => { const r = c.getBoundingClientRect(); return r.left >= v.left - 1 && r.right <= v.right + 1 && r.bottom <= v.bottom + 1; }); })()`), "펼치면 팩이 모두 보인다");
      ok(await ev(`getComputedStyle(${vp}.querySelector('.flicking-arrow-next')).display === 'none'`), "편집 중에는 화살표를 숨긴다");
      ok(await ev(`${item(CH)}.hasAttribute('data-cheese-emo-pinned') && !${item(CH)}.hasAttribute('data-cheese-emo-movable')`), "지금 채널 팩은 고정(끌 수 없음)");
      const pinColor = () => ev(`getComputedStyle(${item(CH)}, '::before').backgroundColor`);
      const pinLight = await pinColor();
      await ev(`document.getElementById('root').classList.add('theme_dark'), 1`);
      const pinDark = await pinColor();
      await ev(`document.getElementById('root').classList.remove('theme_dark'), 1`);
      ok(pinLight === "rgb(255, 255, 255)" && pinDark === "rgb(14, 15, 16)", `고정 핀은 밝은 화면 흰색, 어두운 화면 검은색(${pinLight} / ${pinDark})`);
      ok(await ev(`${item(CH)}.dataset.cheeseEmoTip === '가짜팩1 · 지금 채널(맨 앞 고정)' && ${item("dp_1")}.dataset.cheeseEmoTip === '가짜팩2'`), "편집 중 팩 이름 말풍선");
      const hint = await ev(`${dlg}.querySelector('.cheese-emo-packhint')?.textContent || ''`);
      ok(/팩을 끌어/.test(hint) && (await ev(`${dlg}.querySelector('.cheese-emo-packreset').hidden`)), `안내 줄을 보이고, 저장한 순서가 없으면 초기화는 숨긴다(${hint})`);
      const LAST = PACK_IDS[PACK_IDS.length - 1];
      const from = await center(item(LAST));
      const to = await ev(`(() => { const r = ${item("dp_1")}.getBoundingClientRect(); return { x: r.left + 6, y: r.top + r.height / 2 }; })()`);
      await ev(`window.__flick.selects = 0, 1`);
      await mouse("mousePressed", from.x, from.y);
      await mouse("mouseMoved", from.x - 10, from.y);
      await mouse("mouseMoved", to.x, to.y);
      ok(await ev(`!!${dlg}.querySelector('.cheese-emo-pack-ghost') && !${dlg}.querySelector('.cheese-emo-pack-slot').hidden`), "끄는 동안 따라오는 그림과 놓일 자리 막대");
      await mouse("mouseReleased", to.x, to.y, 0);
      await wait(80);
      const savedOrder = await ev(`window.__store.cheeseEmoticonPackOrder || []`);
      ok(savedOrder[0] === LAST && !savedOrder.includes(CH), `옮긴 순서를 저장한다(맨 앞 ${String(savedOrder[0]).slice(0, 6)}…, 고정 팩 제외)`);
      ok((await ev(`window.__flick.selects`)) === 0, "편집 중 끌기는 치지직 팩 고르기에 닿지 않는다");
      ok(await ev(`!${dlg}.querySelector('.cheese-emo-pack-ghost, .cheese-emo-pack-slot')`), "놓으면 그림·막대를 걷는다");
      const v1 = await visualIds();
      ok(v1[0] === "R" && v1[1] === CH && v1[2] === LAST && v1[3] === "dp_1", `보이는 차례: 최근 → 지금 채널 → 옮긴 팩 → 나머지`);
      ok(await ev(`${cam}.lastElementChild === ${item(LAST)}`), "DOM 차례는 그대로 둔다(CSS order 만)");
      ok(!(await ev(`${dlg}.querySelector('.cheese-emo-packreset').hidden`)), "저장한 순서가 있으면 '순서 초기화'를 보인다");
      // 제자리에 놓으면 저장하지 않는다.
      const same = await center(item("dp_2"));
      await mouse("mousePressed", same.x, same.y);
      await mouse("mouseMoved", same.x + 6, same.y);
      await mouse("mouseMoved", same.x + 2, same.y);
      await mouse("mouseReleased", same.x + 2, same.y, 0);
      await wait(60);
      ok((await ev(`JSON.stringify(window.__store.cheeseEmoticonPackOrder)`)) === JSON.stringify(savedOrder), "제자리에 놓으면 저장값을 바꾸지 않는다");
      await ev(`${btn("완료")}.click(), 1`);
      await wait(80);
      ok(await ev(`${vp}.hasAttribute('data-cheese-emo-order') && ${vp}.hasAttribute('data-cheese-emo-at-start')`), "순서를 바꾼 동안 줄 넘김을 맡는다(처음은 맨 왼쪽)");
      ok(await inView(LAST), "완료 뒤 옮긴 팩이 앞쪽에 보인다");
      // 문제 재현: 옮긴 팩을 누르면 치지직(Flicking)은 원래 자리(맨 뒤) 기준으로 줄을 넘긴다.
      const p = await center(item(LAST));
      await mouse("mousePressed", p.x, p.y);
      await mouse("mouseReleased", p.x, p.y, 0);
      await wait(400);
      ok((await ev(`window.__flick.selects`)) === 1 && (await ev(`${item(LAST)}.querySelector('button').getAttribute('aria-current')`)) === "true", "평소에는 누른 팩을 치지직이 고른다");
      ok((await ev(`window.__flick.pos`)) > 0, "가짜 Flicking 은 원래 자리로 넘기려 한다(문제 재현 조건)");
      ok(await inView(LAST), "옮긴 팩을 눌러도 줄이 원래 자리로 넘어가지 않고 그 팩이 보인다");
      // 화살표는 우리가 한 화면씩 민다.
      await ev(`window.__flick.arrows = 0, ${vp}.querySelector('.flicking-arrow-next').click(), 1`);
      await wait(350);
      const xv = await ev(`parseFloat(${vp}.style.getPropertyValue('--cheese-emo-x'))`);
      ok(xv < 0 && (await ev(`window.__flick.arrows`)) === 0, `다음 화살표는 우리가 민다(${xv}px, 치지직 화살표 처리에는 닿지 않음)`);
      ok(await ev(`!${vp}.hasAttribute('data-cheese-emo-at-start') && getComputedStyle(${vp}.querySelector('.flicking-arrow-prev')).pointerEvents === 'auto'`), "민 뒤에는 이전 화살표를 누를 수 있다(치지직의 막힘 표시를 덮음)");
      ok((await ev(`new DOMMatrix(getComputedStyle(${cam}).transform).m41`)) === xv, "카메라 이동은 우리 값(치지직이 넣은 인라인 값을 덮음)");
      ok(await ev(`${vp}.hasAttribute('data-cheese-emo-at-end')`), "끝까지 밀면 다음 화살표를 막는다");
      // 끝 쪽에 보이는 팩(치지직 차례로는 앞쪽)을 누르면 그 자리에 머문다.
      const tail = await visualIds();
      const tailId = tail[tail.length - 1];
      ok(await inView(tailId), "끝으로 밀면 마지막 팩이 보인다");
      const tp = await center(item(tailId));
      await mouse("mousePressed", tp.x, tp.y);
      await mouse("mouseReleased", tp.x, tp.y, 0);
      await wait(400);
      ok(await inView(tailId), "끝의 팩을 눌러도 보이는 자리 그대로");
      await ev(`${vp}.querySelector('.flicking-arrow-prev').click(), 1`);
      await wait(350);
      ok(await ev(`${vp}.hasAttribute('data-cheese-emo-at-start')`), "이전 화살표로 맨 앞으로 돌아온다");
      // 끌어 넘기기(빈 곳 없이 칸 위에서 시작해도 넘어간다).
      const vc = await ev(`(() => { const r = ${vp}.getBoundingClientRect(); return { x: r.right - 40, y: r.top + r.height / 2 }; })()`);
      await mouse("mousePressed", vc.x, vc.y);
      await mouse("mouseMoved", vc.x - 30, vc.y);
      await mouse("mouseMoved", vc.x - 70, vc.y);
      await mouse("mouseReleased", vc.x - 70, vc.y, 0);
      await wait(60);
      ok((await ev(`parseFloat(${vp}.style.getPropertyValue('--cheese-emo-x'))`)) < 0, "팩 줄을 끌어 넘긴다");
      // 순서 초기화·되돌리기.
      await ev(`${btn("편집")}.click(), 1`);
      await wait(60);
      ok(await ev(`!${vp}.hasAttribute('data-cheese-emo-order')`), "편집 중에는 줄 넘김을 맡지 않는다(펼침)");
      await ev(`${dlg}.querySelector('.cheese-emo-packreset').click(), 1`);
      await wait(80);
      ok(!(await ev(`'cheeseEmoticonPackOrder' in window.__store`)) && (await visualIds())[2] === "dp_1", "순서 초기화는 저장값을 지우고 치지직 차례로");
      ok(/치지직 순서/.test(await ev(`${dlg}.querySelector('.cheese-emo-toast')?.textContent || ''`)), "초기화 알림");
      await ev(`${dlg}.querySelector('.cheese-emo-undo').click(), 1`);
      await wait(80);
      ok((await ev(`window.__store.cheeseEmoticonPackOrder?.[0]`)) === LAST && (await visualIds())[2] === LAST, "초기화도 되돌릴 수 있다");
      // Esc 로 끌기를 그만둔다.
      const e1 = await center(item("dp_3"));
      await mouse("mousePressed", e1.x, e1.y);
      await mouse("mouseMoved", e1.x - 60, e1.y);
      await key("Escape", "Escape");
      await mouse("mouseReleased", e1.x - 60, e1.y, 0);
      await wait(60);
      ok((await ev(`window.__store.cheeseEmoticonPackOrder?.[0]`)) === LAST && (await ev(`!!${dlg}`)) && (await ev(`!${dlg}.querySelector('.cheese-emo-pack-ghost')`)), "끄는 중 Esc 는 끌기만 그만둔다(창은 그대로)");
      await ev(`${btn("완료")}.click(), 1`);
      await wait(40);
      await ev(`window.__setStore({ cheeseFeatureHidden: { ...JSON.parse(${JSON.stringify(savedFlags)}), chatEmoticonPackOrder: false } }), 1`);
      await wait(100);
      ok(await ev(`![...${cam}.children].some((c) => c.style.order) && !${vp}.hasAttribute('data-cheese-emo-order')`), "팩 순서를 끄면 치지직 차례로 돌아간다");
      await ev(`${btn("편집")}.click(), 1`);
      await wait(50);
      ok(await ev(`!${dlg}.hasAttribute('data-cheese-emo-packedit') && !${dlg}.querySelector('.cheese-emo-packhint')`), "끄면 편집 중에도 팩 줄을 펼치지 않는다");
      await ev(`${btn("완료")}.click(), 1`);
      await ev(`window.__setStore({ cheeseFeatureHidden: JSON.parse(${JSON.stringify(savedFlags)}), cheeseEmoticonPackOrder: [] }), 1`);
      await wait(80);
    }

    console.log("[단축키]");
    {
      const savedFlags = await flags();
      const input = `document.getElementById('chatInput')`;
      await closeIfOpen();
      await ev(`document.activeElement?.blur(), 1`);
      await key("KeyE", "e");
      await wait(300);
      ok(await ev(`!!${dlg}`), "E 로 이모티콘 창을 연다");
      await key("KeyE", "e");
      ok(await ev(`!${dlg}`), "E 를 다시 누르면 닫는다");
      await key("KeyE", "ㄷ");
      await wait(200);
      ok(await ev(`!!${dlg}`), "한글 입력 상태(ㄷ)에서도 물리 키로 연다");
      await ev(`window.__escSeen = 0, 1`);
      await key("Escape", "Escape");
      ok((await ev(`!${dlg}`)) && (await ev(`window.__escSeen`)) === 0, "Esc 로 창을 닫고, 치지직의 Esc(넓은 화면 빠져나오기)에는 넘기지 않는다");
      await key("Escape", "Escape");
      ok((await ev(`window.__escSeen`)) === 1, "창이 없으면 Esc 는 치지직 그대로");
      await ev(`${input}.focus(), 1`);
      await key("KeyE", "e");
      ok(await ev(`!${dlg}`), "입력칸에서 E 는 글자(창을 열지 않음)");
      await ev(`document.getElementById('open').click(), 1`);
      await wait(300);
      await ev(`${input}.focus(), 1`);
      await key("Escape", "Escape");
      ok((await ev(`document.activeElement !== ${input}`)) && (await ev(`!${dlg}`)), "빈 입력칸에서 Esc 는 입력칸에서 나가며 창도 닫는다");
      await ev(`(() => { const t = ${input}; t.value = '가나'; t.focus(); return 1; })()`);
      await key("Escape", "Escape");
      ok(await ev(`document.activeElement === ${input}`), "글자가 있으면 입력칸에 그대로 둔다");
      await ev(`(() => { const t = ${input}; t.value = ''; t.blur(); return 1; })()`);
      await key("KeyJ", "j");
      ok(await ev(`document.activeElement !== ${input}`), "방송 화면의 J 는 치지직(채팅 접기)에 맡긴다");
      await ev(`history.pushState(null, '', '/live/${CH}/chat'), 1`);
      await ev(`window.__setStore({ cheeseFeatureHidden: JSON.parse(${JSON.stringify(savedFlags)}) }), 1`);
      await wait(100);
      await key("KeyJ", "ㅓ");
      ok(await ev(`document.activeElement === ${input}`), "팝업 채팅에서는 J 로 입력칸에 간다");
      ok(await ev(`${input}.placeholder === '채팅을 입력해주세요 (J)'`), "팝업 채팅 입력칸 안내 글에 (J)");
      await ev(`${input}.blur(), 1`);
      ok(await ev(`document.getElementById('open').hasAttribute('data-cheese-emo-keyhint')`), "이모티콘 단추에 단축키 표시");
      const ob = await center(`document.getElementById('open')`);
      await mouse("mouseMoved", ob.x, ob.y, 0);
      await wait(50);
      ok((await ev(`document.querySelector('.cheese-emo-keytip:not([hidden])')?.textContent || ''`)) === "이모티콘 (E)", "단추에 올리면 '이모티콘 (E)' 말풍선");
      ok(await ev(`(() => { const t = document.querySelector('.cheese-emo-keytip').getBoundingClientRect(); const b = document.getElementById('open').getBoundingClientRect(); return t.bottom <= b.top + 1 && Math.abs((t.left + t.right) / 2 - (b.left + b.right) / 2) < 40; })()`), "말풍선은 단추 바로 위");
      await mouse("mouseMoved", 900, 900, 0);
      await wait(50);
      ok(await ev(`!document.querySelector('.cheese-emo-keytip:not([hidden])')`), "단추에서 벗어나면 말풍선을 숨긴다");
      await ev(`window.__setStore({ cheeseFeatureHidden: { ...JSON.parse(${JSON.stringify(savedFlags)}), chatEmoticonShortcuts: false } }), 1`);
      await wait(100);
      await key("KeyE", "e");
      ok(await ev(`!${dlg}`), "단축키를 끄면 E 가 동작하지 않는다");
      ok(await ev(`${input}.placeholder === '채팅을 입력해주세요' && !document.getElementById('open').hasAttribute('data-cheese-emo-keyhint')`), "끄면 (J)·단추 표시를 걷는다");
      await ev(`history.pushState(null, '', '/live/${CH}'), 1`);
      await ev(`window.__setStore({ cheeseFeatureHidden: JSON.parse(${JSON.stringify(savedFlags)}) }), 1`);
      await wait(80);
      await open();
    }

    console.log("[끄기·치모티콘 정리 양보]");
    await ev(`window.__setStore({ cheeseFeatureHidden: { chatEmoticonTidy: false } }), 1`);
    await wait(80);
    ok(await ev(`!${dlg}.dataset.cheeseEmoTidy && !${dlg}.querySelector('.cheese-emo-tools, .cheese-emo-grip, .cheese-emo-count')`), "끄면 붙인 것을 모두 걷는다");
    await ev(`window.__setStore({ cheeseFeatureHidden: {} }), 1`);
    await wait(80);
    ok(await ev(`${dlg}.dataset.cheeseEmoTidy === '1'`), "다시 켜면 열린 창에 바로 붙는다");
    await ev(`(() => { const st = document.createElement('style'); st.id = 'cheemoticon-size-style'; document.head.append(st); return 1; })()`);
    await closeIfOpen();
    await open();
    ok(await ev(`!${dlg}.dataset.cheeseEmoTidy && !${dlg}.querySelector('.cheese-emo-tools')`), "치모티콘 정리가 있으면 쉰다");
  } catch (error) {
    console.log("  FAIL 예외", error.message);
    fails += 1;
  }
  chrome.kill();
  try { fs.rmSync(prof, { recursive: true, force: true }); } catch {}
  console.log(fails ? `${fails} FAIL` : "모두 통과");
  process.exit(fails ? 1 : 0);
})();

// 좁은 화면: 라이브·다시보기 액션 줄의 우리 버튼(즐겨찾기·보관함·타임라인 메모·재생목록)을 '치즈 플래터 버튼
// 더보기' 하나로 접는다(content.js ensureActionMore).
//   - 실측한 치지직 줄 모양을 흉내 낸다: 좁으면 세로 배치, 줄 폭은 부모 폭까지, '구독'·'구독 선물'은 63px 까지 줄어듦
//   - 넓으면 그대로, 우리 버튼 때문에 치지직 버튼이 줄거나 넘치면 접는다. 다시 넓히면 편다
//   - 버튼이 하나뿐이면 접지 않는다. 매 확인마다 다시 재지 않는다(변경 0)
//   - 메뉴: 숨은 버튼의 아이콘·말풍선 글자·켜짐 표시, 누르면 숨은 버튼을 누른다, Esc·바깥 누르면 닫힘
// 실제 구간 코드와 content.css 를 헤드리스 Chrome 에서 돌린다.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { tmpdir } = require("node:os");

setTimeout(() => {
  console.error("시간 초과: 브라우저 응답이 오지 않았다");
  process.exit(1);
}, 60000).unref();

const root = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const content = read("src/content.js");
const start = content.indexOf("  // ── 좁은 화면: 라이브·다시보기 액션 줄의 우리 버튼 접기");
const end = content.indexOf("  function clearPlaylistCardButtons()");
assert.ok(start > 0 && end > start, "접기 구간을 찾지 못했다");
const section = content.slice(start, end);
const checks = [];
const check = (condition, label) => {
  assert.ok(condition, label);
  checks.push(label);
};
check(/ensureActionMore\(\); \/\/ 좁은 화면/.test(content) && content.indexOf("ensureActionMore(); //") > content.indexOf("ensurePlaylistButtons(); // 재생목록 담기 버튼(다시보기 상세"),
  "init 패스에서 우리 버튼들을 맞춘 뒤 접기를 정한다");
check(/visibleActionAnchorRect\(pop\.anchor\)/.test(content), "접힌 재생목록 버튼의 팝오버는 더보기 버튼 자리에 뜬다");

const HARNESS = `
  const IS_TOP_FRAME = true;
  const CUSTOM_FOLLOW_PAGE_FAVORITE_CLASS = "cheese-cf-page-favorite";
  const VIDEO_VAULT_PAGE_BUTTON_CLASS = "cheese-video-vault-page-button";
  const MEMO_BUTTON_CLASS = "cheese-memo-button";
  const PLAYLIST_DETAIL_BUTTON_CLASS = "cheese-playlist-page-button";
  const setNativeButtonTip = (button, text) => { if (button.dataset.cheeseTip !== text) button.dataset.cheeseTip = text; };
  const findActionButtonByBlindText = (root, label) =>
    [...root.querySelectorAll("button")].find((b) => [...b.querySelectorAll(".blind")].some((x) => x.textContent.trim() === label));
`;
// 다시보기 페이지에는 <main> 이 없고 #layout-body 만 있다(실측) — 가짜 문서도 그렇게 둔다.
// 실측(로그아웃 라이브 960px): _inner_ 는 세로 배치, _control_ 은 gap 6px, 치지직 버튼 34px 높이.
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><style>
  body { margin: 0; font: 13px sans-serif; }
  #inner { display: flex; flex-direction: column; align-items: flex-start; width: 600px; }
  /* 1280px 이상: 가로 배치, 줄은 줄지 않고 채널 칸이 줄어든다(min-width 0). */
  #inner.row { flex-direction: row; align-items: center; gap: 15px; }
  #inner.row > .channel { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; overflow: hidden; }
  #inner.row > #controls { flex-shrink: 0; }
  .channel .name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  #controls { display: flex; gap: 6px; }
  #controls > * { height: 34px; box-sizing: border-box; border: 0; padding: 0; display: flex; align-items: center; justify-content: center; }
  .follow { flex: 0 0 auto; width: 89px; }
  .sub { flex: 0 1 auto; width: 76px; min-width: 63px; overflow: hidden; }
  .gift { flex: 0 1 auto; width: 104px; min-width: 63px; overflow: hidden; }
  .icon { flex: 0 0 auto; width: 34px; }
  .blind { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
  .cheese-video-vault-page-button.is-on { color: rgb(255, 204, 51) !important; }
</style></head><body><div id="layout-body"><div id="inner"><div class="channel"><span class="name">채널</span><span class="fol">팔로워 1.2만명</span></div><div id="controls">
  <button class="follow">팔로잉</button><button class="sub">구독</button><button class="gift">구독 선물</button>
  <button class="icon _native_more"><svg viewBox="0 0 24 24"></svg><span class="blind">더보기 메뉴</span></button>
</div></div></div></body></html>`;

const dir = fs.mkdtempSync(path.join(tmpdir(), "cheese-action-more-"));
const chrome = spawn(process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ["--headless=new", "--disable-gpu", "--no-first-run", "--remote-debugging-pipe", `--user-data-dir=${dir}`],
  { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
let buf = "";
let seq = 0;
const pending = new Map();
chrome.stdio[4].on("data", (chunk) => {
  buf += chunk;
  for (let e; (e = buf.indexOf("\0")) >= 0;) {
    const raw = buf.slice(0, e);
    buf = buf.slice(e + 1);
    if (!raw) continue;
    const msg = JSON.parse(raw);
    const job = pending.get(msg.id);
    if (!job) continue;
    pending.delete(msg.id);
    msg.error ? job.reject(Error(JSON.stringify(msg.error))) : job.resolve(msg.result);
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
    const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
    const ev = async (expression) => {
      const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId);
      if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails));
      return r.result.value;
    };
    await call("Emulation.setDeviceMetricsOverride", { width: 1200, height: 800, deviceScaleFactor: 1, mobile: false }, sessionId);
    await ev(`(() => {
      history.replaceState(null, "", "/live/abc");
      document.open(); document.write(${JSON.stringify(PAGE)}); document.close();
      const st = document.createElement("style"); st.textContent = ${JSON.stringify(read("src/content.css"))}; document.head.append(st);
      const s = document.createElement("script");
      s.textContent = ${JSON.stringify(`${HARNESS}\n${section}\nwindow.api = { ensureActionMore, closeActionMoreMenu, visibleActionAnchorRect };`)};
      document.head.append(s);
      return !!window.api;
    })()`).catch(async () => {
      // about:blank 은 history 주소를 바꿀 수 없어 data 문서로 다시 연다.
      await call("Page.navigate", { url: "data:text/html;charset=utf-8," + encodeURIComponent(PAGE) }, sessionId);
      await wait(300);
    });
    // 구간 코드는 주소가 /live/·/video/ 일 때만 돈다. 테스트 문서 주소 판정만 바꾼다.
    const ready = await ev(`(() => {
      if (window.api) return true;
      const st = document.createElement("style"); st.textContent = ${JSON.stringify(read("src/content.css"))}; document.head.append(st);
      const s = document.createElement("script");
      s.textContent = ${JSON.stringify(`${HARNESS}\n${section.replace(/\/\^\\\/\(\?:live\|video\)\\\/\/\.test\(location\.pathname\)/, "true")}\nwindow.api = { ensureActionMore, closeActionMoreMenu, visibleActionAnchorRect };`)};
      document.head.append(s);
      return !!window.api;
    })()`);
    check(ready, "구간 코드를 실었다");

    const add = (cls, label, extra = "") => `(() => { const b = document.createElement('button'); b.className = 'icon ${cls}${extra}';
      b.dataset.cheeseTip = ${JSON.stringify(label)}; b.setAttribute('aria-label', ${JSON.stringify(label)});
      b.innerHTML = '<svg viewBox="0 0 24 24" data-k="${cls}"></svg>';
      b.addEventListener('click', () => { (window.__clicked ||= []).push('${cls}'); });
      document.getElementById('controls').append(b); return true; })()`;
    const state = (width) => ev(`new Promise((res) => {
      document.getElementById('inner').style.width = '${width}px';
      api.ensureActionMore();
      setTimeout(() => requestAnimationFrame(() => {
        const c = document.getElementById('controls');
        const w = (sel) => Math.round(c.querySelector(sel).getBoundingClientRect().width);
        const more = c.querySelector('.cheese-action-more');
        res({ collapsed: c.hasAttribute('data-cheese-actions-collapsed'), sub: w('.sub'), gift: w('.gift'),
          more: !!more && getComputedStyle(more).display !== 'none',
          hidden: [...c.children].filter((b) => /cheese-(cf|video|memo|playlist)/.test(b.className) && getComputedStyle(b).display === 'none').length,
          overflow: c.parentElement.scrollWidth > c.parentElement.clientWidth });
      }), 120);
    })`);

    // 버튼 하나: 접지 않는다.
    await ev(add("cheese-memo-button", "타임라인 메모"));
    let s = await state(330);
    check(!s.collapsed && !s.more, `우리 버튼이 하나뿐이면 접지 않는다 ${JSON.stringify(s)}`);

    await ev(add("cheese-cf-page-favorite", "전용 팔로잉 즐겨찾기 추가"));
    await ev(add("cheese-video-vault-page-button", "다시보기 보관함에서 제거", " is-on"));
    await ev(add("cheese-playlist-page-button", "재생목록에 담기"));
    s = await state(600);
    check(!s.collapsed && !s.more && s.sub === 76 && s.gift === 104, `넓으면 그대로 펼친다 ${JSON.stringify(s)}`);
    s = await state(460);
    check(s.collapsed && s.more && s.hidden === 4 && s.sub === 76 && s.gift === 104 && !s.overflow,
      `치지직 버튼이 줄어들 폭이면 우리 버튼 4개를 접어 치지직 버튼이 원래 폭을 지킨다 ${JSON.stringify(s)}`);
    s = await state(385);
    check(s.collapsed && s.sub === 76 && !s.overflow, `넘칠 폭(실측 960px 창)에서도 접은 줄은 넘치지 않는다 ${JSON.stringify(s)}`);
    s = await state(600);
    check(!s.collapsed && !s.more && s.hidden === 0, `다시 넓히면 편다 ${JSON.stringify(s)}`);

    // 가로 배치: 줄 대신 채널 칸이 눌리면 접는다. 채널 칸이 내용보다 넉넉한 동안은 펼친다.
    const row = async (width, name) => ev(`new Promise((res) => {
      const inner = document.getElementById('inner');
      inner.classList.add('row'); inner.style.width = '${width}px';
      document.querySelector('.channel .name').textContent = ${JSON.stringify(name)};
      setTimeout(() => {
        const c = document.getElementById('controls');
        res({ collapsed: c.hasAttribute('data-cheese-actions-collapsed'), channel: Math.round(document.querySelector('.channel').getBoundingClientRect().width) });
      }, 150);
    })`);
    let r = await row(900, "짧은 채널");
    check(!r.collapsed, `가로 배치: 채널 칸이 넉넉하면 펼친다 ${JSON.stringify(r)}`);
    r = await row(560, "가나다라마바사아자차카타파하 채널");
    check(r.collapsed, `가로 배치: 우리 버튼이 채널 이름 칸을 누르면 접는다 ${JSON.stringify(r)}`);
    r = await row(900, "가나다라마바사아자차카타파하 채널");
    check(!r.collapsed, `가로 배치: 다시 넓히면 편다 ${JSON.stringify(r)}`);
    await ev(`(() => { const inner = document.getElementById('inner'); inner.classList.remove('row'); inner.style.width = '600px';
      document.querySelector('.channel .name').textContent = '채널'; return true; })()`);
    await wait(150);

    // 창 크기 변화(ResizeObserver)만으로도 접고 편다.
    const ro = await ev(`new Promise((res) => {
      document.getElementById('inner').style.width = '420px';
      setTimeout(() => {
        const a = document.getElementById('controls').hasAttribute('data-cheese-actions-collapsed');
        document.getElementById('inner').style.width = '600px';
        setTimeout(() => res([a, document.getElementById('controls').hasAttribute('data-cheese-actions-collapsed')]), 150);
      }, 150);
    })`);
    check(ro[0] === true && ro[1] === false, `ensure 를 다시 부르지 않아도 폭이 바뀌면 접고 편다 ${JSON.stringify(ro)}`);

    // 매 확인마다 다시 재지 않는다.
    const muts = await ev(`(() => {
      document.getElementById('inner').style.width = '420px';
      api.ensureActionMore();
      let n = 0;
      const mo = new MutationObserver((list) => { n += list.length; });
      mo.observe(document.getElementById('controls'), { subtree: true, childList: true, attributes: true });
      for (let i = 0; i < 5; i++) api.ensureActionMore();
      mo.disconnect();
      return n;
    })()`);
    check(muts === 0, `버튼 묶음이 그대로면 확인을 반복해도 아무것도 쓰지 않는다 n=${muts}`);

    // 메뉴
    await wait(50);
    const menu = await ev(`(() => {
      const more = document.querySelector('.cheese-action-more');
      more.click();
      const m = document.getElementById('cheese-action-more-menu');
      const items = [...m.querySelectorAll('.cheese-action-more-item')];
      const mr = m.getBoundingClientRect(), br = more.getBoundingClientRect();
      return { labels: items.map((i) => i.textContent), icons: items.map((i) => i.querySelector('svg')?.dataset.k),
        on: items.map((i) => i.classList.contains('is-on')), onColor: items[2].style.getPropertyValue('--cheese-action-on-color'),
        below: mr.top >= br.bottom, expanded: more.getAttribute('aria-expanded'), tip: more.dataset.cheeseTip,
        moreClass: more.className };
    })()`);
    check(JSON.stringify(menu.labels) === JSON.stringify(["타임라인 메모", "전용 팔로잉 즐겨찾기 추가", "다시보기 보관함에서 제거", "재생목록에 담기"]),
      `메뉴: 숨은 버튼의 말풍선 글자를 줄 순서대로 ${JSON.stringify(menu.labels)}`);
    check(menu.icons.join() === "cheese-memo-button,cheese-cf-page-favorite,cheese-video-vault-page-button,cheese-playlist-page-button",
      "메뉴: 각 버튼의 아이콘을 그대로 쓴다");
    check(menu.on.join() === "false,false,true,false" && menu.onColor === "rgb(255, 204, 51)",
      `메뉴: 켜진 버튼은 그 버튼의 켜진 색으로 표시 ${JSON.stringify(menu)}`);
    check(menu.below && menu.expanded === "true" && menu.tip === "치즈 플래터 버튼 더보기" && /^icon _native_more cheese-action-more$/.test(menu.moreClass),
      `메뉴: 더보기 버튼 아래에 뜨고, 더보기 버튼은 치지직 '더보기' 모양을 물려받는다 ${menu.moreClass}`);
    const anchorRect = await ev(`(() => { const r = api.visibleActionAnchorRect(document.querySelector('.cheese-playlist-page-button'));
      const m = document.querySelector('.cheese-action-more').getBoundingClientRect(); return r && r.left === m.left && r.top === m.top; })()`);
    check(anchorRect, "숨은 버튼에 붙는 팝오버 자리는 더보기 버튼 자리");
    const clicked = await ev(`(() => { window.__clicked = []; document.querySelectorAll('#cheese-action-more-menu .cheese-action-more-item')[3].click();
      return { clicked: window.__clicked, open: !!document.getElementById('cheese-action-more-menu') }; })()`);
    check(clicked.clicked.join() === "cheese-playlist-page-button" && !clicked.open, "메뉴 항목을 누르면 메뉴를 닫고 숨은 버튼을 누른다");
    const esc = await ev(`(() => { document.querySelector('.cheese-action-more').click();
      const a = !!document.getElementById('cheese-action-more-menu');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      const b = !!document.getElementById('cheese-action-more-menu');
      document.querySelector('.cheese-action-more').click();
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      const c = !!document.getElementById('cheese-action-more-menu');
      document.querySelector('.cheese-action-more').click(); document.querySelector('.cheese-action-more').click();
      const d = !!document.getElementById('cheese-action-more-menu');
      return [a, b, c, d]; })()`);
    check(esc.join() === "true,false,false,false", `메뉴: Esc·바깥 누르기·더보기 다시 누르기로 닫힌다 ${esc}`);

    // 버튼이 하나로 줄면 더보기를 치우고 편다.
    const cleared = await ev(`(() => {
      ['cheese-cf-page-favorite', 'cheese-video-vault-page-button', 'cheese-playlist-page-button'].forEach((c) => document.querySelector('.' + c).remove());
      api.ensureActionMore();
      const c = document.getElementById('controls');
      return !c.hasAttribute('data-cheese-actions-collapsed') && !c.querySelector('.cheese-action-more');
    })()`);
    check(cleared, "우리 버튼이 하나로 줄면 더보기 버튼을 치우고 편다");
  } finally {
    await new Promise((resolve) => {
      chrome.once("exit", resolve);
      chrome.kill();
    });
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
  console.log(checks.map((label) => `  PASS ${label}`).join("\n"));
  console.log("전부 통과");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

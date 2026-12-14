// 팔로잉 라이브 탭 구역 나누기.
// 실측(2026-11-07): ul._list_._flex_wrap_._type_default_ > li._item_, following-lives 는 라이브 전체를 한 번에 준다.
// 실제 DOM(헤드리스 Chrome)에서 보이는 순서·제목·개수, 치지직 쪽 DOM 순서 보존, 필터와 함께 쓸 때를 확인한다.
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { mkdtempSync, readFileSync, rmSync } = require("node:fs");
const http = require("node:http");
const { tmpdir } = require("node:os");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const content = readFileSync(path.join(ROOT, "src/content.js"), "utf8");
const css = readFileSync(path.join(ROOT, "src/content.css"), "utf8");
const settingsHtml = readFileSync(path.join(ROOT, "settings.html"), "utf8");
const settingsJs = readFileSync(path.join(ROOT, "src/settings.js"), "utf8");
const sliceFn = (name) => {
  const at = content.indexOf(`\n  function ${name}(`);
  assert.ok(at >= 0, `${name} 를 찾지 못했다`);
  return content.slice(at, content.indexOf("\n  }\n", at) + 4);
};
const consts = () => {
  const from = content.indexOf('  const FOLLOWING_LIVE_SECTIONS_KEY =');
  const to = content.indexOf("  function isFollowingLiveTab(");
  assert.ok(from > 0 && to > from);
  return content.slice(from, to);
};

let failed = 0;
const check = (ok, name) => {
  console.log(`  ${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) failed += 1;
};

check(/\["\[data-following-live-sections\]", "cheeseFollowingLiveSections", false\]/.test(settingsJs), "설정: 기본 꺼짐");
check(/"cheeseFollowingLiveSections",/.test(settingsJs), "설정: 내보내기·미리 읽기 목록에 있다");
check(/<input type="checkbox" data-following-live-sections \/>/.test(settingsHtml), "설정: 스위치가 있다");
check(content.indexOf("applyFollowingLiveSections(); // 팔로잉") > content.indexOf("applyLiveTagFilters(); // 새로 렌더된"), "틱: 제외 필터 뒤에 돈다");

const id = (n) => n.toString(16).padStart(32, "a");
const server = http.createServer((req, res) => {
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end('<!doctype html><title>t</title><div class="_filter_x"><div role="tablist"><button id="LIVE" role="tab" style="font-family:monospace">라이브</button></div></div><main id=m></main>');
});

const setup = `
  ${consts()}
  const LIVE_TAG_FILTER_HIDDEN_CLASS = "cheese-live-tag-filter-hidden";
  const IS_TOP_FRAME = true;
  const AFFINITY_LABEL = "친밀도", AFFINITY_MAX = 10;
  globalThis.CheeseFollowSectionOrder = "__ORDER__";
  const featureFlags = window.flags = { sbFollowCustom: true, sbFollowFavEnabled: true, sbFollowGroupEnabled: true };
  const customFollowItems = [];
  const CUSTOM_FOLLOW_GROUP_PLACEMENT_KEY = "cheeseFollowGroupPlacement";
  const AFFINITY_INDEX_KEY = "cheeseFollowAffinityIndex";
  const customFollowGroupOrder = window.groupOrder = [];
  let customFollowFavorites = new Set();
  let customFollowDataReady = true;
  let affinityOn = false, affinityScored = null;
  window.groups = [];
  window.ver = 1;
  window.selected = null;
  window.groupCalls = 0;
  const buildCustomFollowDisplayGroups = () => { window.groupCalls += 1; return window.groups; };
  const customFollowSig = () => String(window.ver);
  const followingGroupSelectedIds = () => window.selected;
  const isFollowingPage = () => location.pathname === "/following";
  const followingGroupFilterChoices = () => window.choices || [];
  const FOLLOWING_GROUP_BAR_CLASS = "cheese-following-group-bar";
  let followingGroupFilterOn = true;
  window.setSelected = (v) => { followingGroupFilterSelected = v; };
  let followingGroupFilterSelected = "";
  const followingChannelToolsOn = false;
  const isFollowingChannelPage = () => false;
  let followingChannelCountText = "";
  const FOLLOWING_CHANNEL_SORTS = [], FOLLOWING_CHANNEL_STATES = [];
  const followingChannelView = {};
  const escapeAttribute = (v) => String(v), escapeHtml = (v) => String(v), customFollowLucideIcon = () => "";
  ${sliceFn("findLiveTagFilterTablist")}
  ${sliceFn("followingNativeTabFont")}
  ${sliceFn("ensureFollowingGroupBar")}
  ${sliceFn("setFollowingLiveSections")}
  ${sliceFn("followingCardChannelId")}
  ${sliceFn("isLivePaginationSentinel")}
  ${sliceFn("isFollowingLiveTab")}
  ${sliceFn("buildFollowingLiveSections")}
  ${sliceFn("clearFollowingLiveSections")}
  ${sliceFn("applyFollowingLiveSections")}
  window.apply = applyFollowingLiveSections;
  window.ensureBar = ensureFollowingGroupBar;
  window.setSections = setFollowingLiveSections;
  window.setOn = (v) => { followingLiveSectionsOn = v; };
  window.setSwitch = (v) => { followingLiveSectionsSwitchOn = v; };
  window.setParts = (v) => { followingLiveSectionParts = v; };
  window.setPlacement = (v) => { followingLiveSectionPlacement = v; };
  window.setAffinityIndex = (v) => { followingLiveAffinityIndex = v; };
  window.setFav = (ids) => { customFollowFavorites = new Set(ids); };
  window.setAffinity = (rows) => { affinityOn = Boolean(rows); affinityScored = rows; };
  window.setReady = (v) => { customFollowDataReady = v; };
`;
const page = `
  window.liHtml = (hex) => '<li class="_item_x" style="width:200px;height:60px"><div><a href="/live/' + hex + '">카드</a><a href="/live/' + hex + '">제목</a></div></li>';
  window.draw = (hexes) => {
    document.getElementById('m').innerHTML = '<ul class="_list_x _flex_wrap_x" style="display:flex;flex-wrap:wrap;width:640px;margin:0;padding:0;list-style:none">' + hexes.map(liHtml).join('') + '</ul>';
    return 1;
  };
  window.view = () => {
    const ul = document.querySelector('#m ul');
    const rows = [...ul.children].filter((el) => el.getBoundingClientRect().height > 0)
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .sort((a, b) => a.r.top - b.r.top || a.r.left - b.r.left);
    return rows.map(({ el }) => el.classList.contains('cheese-following-section-head')
      ? '[' + el.firstChild.textContent + ' ' + el.lastChild.textContent + ']'
      : parseInt(el.querySelector('a').getAttribute('href').slice(6).replace(/^a+/, ''), 16));
  };
  window.domOrder = () => [...document.querySelectorAll('#m ul > li:not(.cheese-following-section-head)')].map((el) => parseInt(el.querySelector('a').getAttribute('href').slice(6).replace(/^a+/, ''), 16));
  window.clean = () => !document.querySelector('.cheese-following-section-head, .cheese-following-sectioned, [data-cheese-following-section]') && [...document.querySelectorAll('#m li')].every((li) => !li.style.order);
`;

(async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const dir = mkdtempSync(path.join(tmpdir(), "cheese-following-sections-"));
  const browser = spawn(process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    ["--headless=new", "--disable-gpu", "--no-first-run", "--remote-debugging-pipe", `--user-data-dir=${dir}`],
    { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
  let buf = "", seq = 0;
  const pending = new Map();
  browser.stdio[4].on("data", (chunk) => {
    buf += chunk;
    for (let at; (at = buf.indexOf("\0")) >= 0;) {
      const raw = buf.slice(0, at);
      buf = buf.slice(at + 1);
      if (!raw) continue;
      const msg = JSON.parse(raw);
      const job = pending.get(msg.id);
      if (!job) continue;
      pending.delete(msg.id);
      msg.error ? job.reject(Error(JSON.stringify(msg.error))) : job.resolve(msg.result);
    }
  });
  const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const n = ++seq;
    pending.set(n, { resolve, reject });
    browser.stdio[3].write(JSON.stringify({ id: n, method, params, sessionId }) + "\0");
  });
  try {
    const { targetId } = await call("Target.createTarget", { url: `${base}/following?tab=LIVE` });
    const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
    const ev = async (expression) => {
      const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId);
      if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails).slice(0, 700));
      return r.result.value;
    };
    // 시험 페이지가 다 불러와질 때까지 기다린다(정해 둔 200ms 로는 가끔 #m 이 아직 없어 draw 가 실패했다).
    for (let i = 0; i < 100 && !(await ev(`Boolean(document.getElementById('m'))`)); i++) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    await ev(`(() => { const s = document.createElement('style'); s.textContent = ${JSON.stringify(css)}; document.head.append(s); ${page} ; 1 })()`);
    await ev(`(() => { const module = { exports: {} }; ${readFileSync(path.join(ROOT, "src/followSectionOrder.js"), "utf8")}; window.CheeseFollowSectionOrder = module.exports; return 1; })()`);
    await ev(`(() => { ${setup.replace('globalThis.CheeseFollowSectionOrder = "__ORDER__";', "")} ; 1 })()`);
    const items = (nums) => `(${JSON.stringify(nums.map(id))}).map((channelId) => ({ channelId }))`;
    const reset = async (nums) => ev(`window.ver += 1; draw(${JSON.stringify(nums.map(id))})`);
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

    await reset([1, 2, 3, 4, 5, 6]);
    await ev(`setFav(['${id(5)}']); window.groups = [
      { key: 'custom:g', name: '친구', items: ${items([5, 2])}, allItems: ${items([5, 2])} },
      { key: 'auto:offline', name: '오프라인', offlineOnly: true, items: ${items([9])} },
      { key: 'tag:x', name: '#버튜버', items: ${items([3, 2])}, allItems: ${items([3, 2])} },
    ]; 1`);
    await ev(`apply(); 1`);
    check(await ev(`clean()`), "옵션이 꺼져 있으면 건드리지 않는다");

    await ev(`setOn(true); apply(); 1`);
    let view = await ev(`view()`);
    check(same(view, ["[즐겨찾기 1]", 5, "[친구 1]", 2, "[#버튜버 1]", 3, "[팔로잉 3]", 1, 4, 6]), `즐겨찾기 → 그룹 → 태그 → 나머지 차례로 보이고, 한 채널은 첫 구역에만 나온다 ${JSON.stringify(view)}`);
    check(same(await ev(`domOrder()`), [1, 2, 3, 4, 5, 6]), "치지직이 그린 카드의 DOM 순서는 그대로다");
    check(await ev(`[...document.querySelectorAll('#m ul > li')].slice(0, 6).every((li) => li.querySelector('a'))`), "제목은 카드 뒤에 붙여 카드 자리를 밀지 않는다");
    check(await ev(`(() => { const h = document.querySelector('.cheese-following-section-head').getBoundingClientRect(); return h.width === document.querySelector('#m ul').getBoundingClientRect().width; })()`), "제목은 한 줄을 다 쓴다");
    check(await ev(`document.querySelector('.cheese-following-section-head').classList.contains('is-first') && document.querySelectorAll('.cheese-following-section-head.is-first').length === 1`), "맨 위 제목만 위 여백이 없다");

    await ev(`window.__records = 0; window.__mo = new MutationObserver((r) => { window.__records += r.length; }); __mo.observe(document.getElementById('m'), { subtree: true, childList: true, attributes: true }); window.groupCalls = 0; apply(); apply(); 1`);
    await new Promise((resolve) => setTimeout(resolve, 30));
    check(await ev(`window.__records === 0 && window.groupCalls === 0`), "바뀐 것이 없으면 계산도 변경도 하지 않는다");
    await ev(`__mo.disconnect(); 1`);

    await ev(`document.querySelector('#m ul').insertAdjacentHTML('beforeend', liHtml('${id(7)}')); 1`);
    view = await ev(`view()`);
    check(view.at(-1) === 7, "다음 틱 전에 붙은 카드는 맨 뒤에 있다");
    await ev(`apply(); 1`);
    view = await ev(`view()`);
    check(same(view, ["[즐겨찾기 1]", 5, "[친구 1]", 2, "[#버튜버 1]", 3, "[팔로잉 4]", 1, 4, 6, 7]), `새 카드가 구역에 들어가고 개수가 늘어난다 ${JSON.stringify(view)}`);

    await ev(`document.querySelector('a[href="/live/${id(3)}"]').closest('li').remove(); apply(); 1`);
    view = await ev(`view()`);
    check(same(view, ["[즐겨찾기 1]", 5, "[친구 1]", 2, "[팔로잉 4]", 1, 4, 6, 7]), `방송이 끝나 구역이 비면 제목도 없앤다 ${JSON.stringify(view)}`);

    await ev(`document.querySelector('a[href="/live/${id(2)}"]').closest('li').classList.add('cheese-live-tag-filter-hidden'); document.querySelector('a[href="/live/${id(2)}"]').closest('li').style.display = 'none'; apply(); 1`);
    view = await ev(`view()`);
    check(same(view, ["[즐겨찾기 1]", 5, "[팔로잉 4]", 1, 4, 6, 7]), `제외 필터로 숨긴 카드는 세지 않는다 ${JSON.stringify(view)}`);

    await ev(`window.selected = new Set(['${id(5)}']); apply(); 1`);
    check(await ev(`clean()`), "그룹 칩으로 한 그룹만 보면 나누지 않는다");
    await ev(`window.selected = null; apply(); 1`);
    check((await ev(`view()`))[0] === "[즐겨찾기 1]", "칩을 풀면 다시 나눈다");

    await reset([1, 2, 5]);
    await ev(`apply(); 1`);
    view = await ev(`view()`);
    check(view[0] === "[즐겨찾기 1]" && view[1] === 5, "목록을 새로 그려도 다시 나눈다");

    await reset([1, 2, 5]);
    await ev(`window.selected = null; setFav([]); window.groups = []; apply(); 1`);
    check(await ev(`clean()`), "즐겨찾기·그룹이 없으면 제목을 만들지 않는다");
    await ev(`window.groupCalls = 0; apply(); apply(); 1`);
    check(await ev(`window.groupCalls === 0`), "나눌 구역이 없을 때도 틱마다 다시 계산하지 않는다");

    await ev(`setFav(['${id(5)}']); window.ver += 1; setAffinity([{ channelId: '${id(1)}' }]); apply(); 1`);
    view = await ev(`view()`);
    check(same(view, ["[즐겨찾기 1]", 5, "[친밀도 1]", 1, "[팔로잉 1]", 2]), `친밀도는 그룹 뒤, 나머지 앞이다 ${JSON.stringify(view)}`);
    await ev(`setAffinity(null); window.ver += 1; 1`);

    await ev(`document.querySelector('a[href="/live/${id(1)}"]').closest('li').insertAdjacentHTML('afterbegin', '<div style="position:absolute;left:0"></div>'); apply(); 1`);
    check(await ev(`clean()`), "다음 묶음 감지 지점이 있으면 나누지 않는다(로딩이 멈추지 않게)");
    await ev(`document.querySelector('a[href="/live/${id(1)}"]').closest('li').firstElementChild.remove(); apply(); 1`);
    check((await ev(`view()`))[0] === "[즐겨찾기 1]", "감지 지점이 없어지면 다시 나눈다");

    await ev(`setReady(false); apply(); 1`);
    check(await ev(`clean()`), "전용 팔로잉 자료를 받기 전에는 나누지 않는다");
    await ev(`setReady(true); apply(); flags.sbFollowCustom = false; apply(); 1`);
    check(await ev(`clean()`), "전용 팔로잉을 끄면 나누지 않는다");
    await ev(`flags.sbFollowCustom = true; apply(); 1`);

    await ev(`history.pushState({}, '', '/following?tab=ALL'); apply(); 1`);
    check(await ev(`clean()`), "다른 탭에서는 나누지 않는다");
    await ev(`history.pushState({}, '', '/following?tab=LIVE'); apply(); 1`);
    check((await ev(`view()`))[0] === "[즐겨찾기 1]", "라이브 탭으로 돌아오면 나눈다");
    await ev(`setOn(false); apply(); 1`);
    check(await ev(`clean()`), "옵션을 끄면 원래대로 돌린다");

    console.log("차례·보여 줄 구역");
    await reset([1, 2, 3, 5]);
    await ev(`setOn(true); setFav(['${id(5)}']); setAffinity([{ channelId: '${id(1)}' }]); window.groups = [
      { key: 'custom:g', name: '친구', items: ${items([2])}, allItems: ${items([2])} },
      { key: 'tag:x', name: '#버튜버', items: ${items([3])}, allItems: ${items([3])} },
    ]; apply(); 1`);
    view = await ev(`view()`);
    check(same(view, ["[즐겨찾기 1]", 5, "[친구 1]", 2, "[#버튜버 1]", 3, "[친밀도 1]", 1]), `배치를 설정한 적이 없으면 즐겨찾기 → 그룹 → 태그 → 친밀도 ${JSON.stringify(view)}`);
    await ev(`setPlacement('groups-first'); apply(); 1`);
    view = await ev(`view()`);
    check(same(view, ["[친구 1]", 2, "[#버튜버 1]", 3, "[즐겨찾기 1]", 5, "[친밀도 1]", 1]), `저장된 배치를 따른다 ${JSON.stringify(view)}`);
    await ev(`setPlacement(''); setAffinityIndex(0); apply(); 1`);
    check((await ev(`view()`))[0] === "[친밀도 1]", "친밀도를 맨 위로 옮기면 맨 위에 있다");
    await ev(`document.querySelector('a[href="/live/${id(1)}"]').closest('li').remove(); document.querySelector('#m ul').insertAdjacentHTML('beforeend', liHtml('${id(1)}') + liHtml('${id(6)}')); setAffinityIndex(3); apply(); 1`);
    view = await ev(`view()`);
    check(same(view.slice(-2), ["[친밀도 1]", 1]) && view.includes("[팔로잉 1]") && view.indexOf("[팔로잉 1]") < view.indexOf("[친밀도 1]"), `친밀도를 팔로잉 아래로 옮기면 아래에 있다 ${JSON.stringify(view)}`);
    await ev(`document.querySelector('a[href="/live/${id(6)}"]').closest('li').remove(); setAffinityIndex(undefined); apply(); 1`);
    await ev(`setPlacement(''); setParts({ tag: false }); apply(); 1`);
    view = await ev(`view()`);
    check(same(view, ["[즐겨찾기 1]", 5, "[친구 1]", 2, "[친밀도 1]", 1, "[팔로잉 1]", 3]), `끈 구역의 채널은 다음 구역으로 간다 ${JSON.stringify(view)}`);
    await ev(`setParts({ fav: false, group: false, subscription: false, tag: false, affinity: false }); apply(); 1`);
    check(await ev(`clean()`), "모두 끄면 제목을 만들지 않는다");
    await ev(`setParts({}); setAffinity(null); window.ver += 1; apply(); 1`);

    console.log("글꼴·개수 모양");
    await ev(`setOn(true); apply(); 1`);
    const head = await ev(`(() => {
      const h = document.querySelector('.cheese-following-section-head');
      const a = getComputedStyle(h.firstChild), b = getComputedStyle(h.lastChild);
      return { font: h.style.fontFamily, tab: getComputedStyle(document.getElementById('LIVE')).fontFamily, strong: a.fontSize, small: b.fontSize, color: b.color,
        brand: getComputedStyle(document.documentElement).getPropertyValue('--cheese-platter-content-brand-weaker').trim() };
    })()`);
    check(head.font === head.tab && head.font !== "", `제목 글꼴을 치지직 탭 버튼에서 가져온다 ${head.font}`);
    check(head.strong === head.small, `개수는 이름과 같은 크기다 ${head.small}`);
    check(/content-brand-weaker\);\s*}/.test(css.slice(css.indexOf(".cheese-following-section-head small {"), css.indexOf(".cheese-following-sections-toggle {"))), "개수 색은 brand-weaker 변수다");
    check(Boolean(head.brand), "brand-weaker 변수가 정의돼 있다");

    console.log("친밀도");
    await reset([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    await ev(`setFav([]); window.groups = []; setAffinity(Array.from({ length: 12 }, (_, i) => ({ channelId: (900 + i).toString(16).padStart(32, 'a') })).concat([{ channelId: '${id(13)}' }])); apply(); 1`);
    view = await ev(`view()`);
    check(view[0] === "[친밀도 1]" && view[1] === 13, `점수 상위에 오프라인 채널이 많아도 라이브 채널로 구역을 만든다 ${JSON.stringify(view.slice(0, 3))}`);
    await ev(`setAffinity(null); window.ver += 1; 1`);

    console.log("라이브 탭 스위치");
    await reset([1, 2, 5]);
    await ev(`setFav(['${id(5)}']); setSections(false); 1`);
    const toggle = () => ev(`(() => { const i = document.querySelector('[data-cf-live-sections]'); return i ? { checked: i.checked, disabled: i.disabled } : null; })()`);
    check(same(await toggle(), { checked: false, disabled: false }), "칩이 없어도 라이브 탭에 스위치가 있다");
    check(await ev(`clean()`), "꺼져 있으면 나누지 않는다");
    await ev(`setSections(true); 1`);
    check(same(await toggle(), { checked: true, disabled: false }) && (await ev(`view()`))[0] === "[즐겨찾기 1]", "켜면 스위치가 켜지고 바로 나눈다");
    await ev(`window.choices = [{ key: 'fav', name: '즐겨찾기', icon: 'star', color: '', ids: new Set() }]; setSelected('fav'); window.selected = new Set(['${id(5)}']); setSections(true); 1`);
    check((await toggle()).disabled === true && await ev(`clean()`), "한 그룹만 보는 동안에는 스위치를 잠근다");
    await ev(`setSelected(''); window.selected = null; window.choices = []; setSections(true); 1`);
    check((await toggle()).disabled === false, "칩을 풀면 스위치가 풀린다");
    await ev(`history.pushState({}, '', '/following?tab=ALL'); ensureBar(); 1`);
    check(await toggle() === null, "다른 탭에는 스위치가 없다");
    await ev(`history.pushState({}, '', '/following?tab=LIVE'); ensureBar(); flags.sbFollowCustom = false; ensureBar(); 1`);
    check(await toggle() === null, "전용 팔로잉을 끄면 스위치가 없다");
    await ev(`flags.sbFollowCustom = true; setSwitch(false); ensureBar(); 1`);
    check(await toggle() === null && await ev(`!document.querySelector('.cheese-following-group-bar')`),
      "'스위치 보이기'를 끄면 스위치가 없고, 다른 칩도 없으면 칩 줄째 사라진다");
    await ev(`setSwitch(true); ensureBar(); 1`);
    check((await toggle()) !== null, "'스위치 보이기'를 켜면 다시 보인다");
    check(/chrome\.storage\?\.local\?\.set\(\{ \[FOLLOWING_LIVE_SECTIONS_KEY\]: input\.checked \}\)/.test(content), "스위치를 누르면 설정에 저장한다");
  } finally {
    browser.kill();
    server.close();
    try { rmSync(dir, { recursive: true, force: true }); } catch {}
  }
  if (failed) {
    console.log(`실패 ${failed}개`);
    process.exit(1);
  }
  console.log("전부 통과");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

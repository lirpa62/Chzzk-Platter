// 사이드바 '치지직 리더보드' 미리보기(설정 › 사이드바, 기본 꺼짐).
//
// 마우스를 0.5초 올리면 롤 랭킹(솔로랭크·등반왕·연승왕·도전왕)을 칩으로 하나씩, 10위까지 보여 준다.
// 순위 밖(rank null) 줄은 빼고, 열거나 칩을 바꿀 때만 그 랭킹 하나를 받아 60초 다시 쓰며, 늦게 온 이전 칩의 응답은 버린다.
// content.js 의 편성표·리더보드 모듈을 떼어 실제 content.css 와 함께 헤드리스 크롬에 넣고 CDP 로 진짜 마우스를 움직인다.
// SHOT_DIR 를 주면 화면을 PNG 로 남긴다.
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { mkdtempSync, rmSync, readFileSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");

const read = (file) => readFileSync(path.join(__dirname, "..", file), "utf8");
const css = read("src/content.css");
const content = read("src/content.js");
const settingsJs = read("src/settings.js");
const settingsHtml = read("settings.html");
const checks = [];
const check = (condition, label) => {
  assert.ok(condition, label);
  checks.push(label);
};
const same = (a, b, label) => check(JSON.stringify(a) === JSON.stringify(b), `${label} ${JSON.stringify(a)}`);
const fnSrc = (name) => {
  const at = content.indexOf(`\n  function ${name}(`);
  assert.ok(at >= 0, name);
  return content.slice(at, content.indexOf("\n  }\n", at) + 4);
};
const modStart = content.indexOf("  // ── 사이드바 편성표 미리보기");
const lbStart = content.indexOf("  // ── 사이드바 리더보드 미리보기");
const modEnd = content.indexOf("  // ── 사이드바 멀티뷰 진입 버튼");
assert.ok(modStart > 0 && lbStart > modStart && modEnd > lbStart, "모듈 위치");
const moduleSrc = content.slice(modStart, modEnd);

// 설정
const storageKeys = settingsJs.slice(settingsJs.indexOf("const SETTINGS_STORAGE_KEYS"), settingsJs.indexOf("];", settingsJs.indexOf("const SETTINGS_STORAGE_KEYS")));
check(storageKeys.includes('"cheeseSidebarLeaderboardPopover"') && !storageKeys.includes("cheeseSidebarLeaderboardTab"),
  "스위치는 백업에 넣고 마지막 칩은 넣지 않는다");
check(/\["\[data-sidebar-leaderboard-popover\]", "cheeseSidebarLeaderboardPopover", true\]/.test(settingsJs) &&
  /key === "cheeseSidebarLeaderboardPopover" \|\|/.test(settingsJs), "설정 스위치·불러오기 값 검사");
const row = settingsHtml.slice(settingsHtml.indexOf('data-new-feature="sidebar-leaderboard-popover"'), settingsHtml.indexOf("data-sidebar-leaderboard-popover />"));
check(settingsHtml.indexOf("data-sidebar-schedule-popover") < settingsHtml.indexOf("data-sidebar-leaderboard-popover") &&
  /롤 리그 오브 레전드[^"]*티어[^"]*랭킹/.test(row) && !/기본 (켬|끔|켜|꺼)/.test(row), "편성표 미리보기 아래, 검색어, '기본 켬/끔' 없음");
check(storageKeys.includes('"cheeseSidebarLeaderboardHighlight"') && /key === "cheeseSidebarLeaderboardHighlight" \|\|/.test(settingsJs) &&
  /\["\[data-sidebar-leaderboard-highlight\]", "cheeseSidebarLeaderboardHighlight", true\]/.test(settingsJs) &&
  read("src/settingsUi.js").includes('["[data-sidebar-leaderboard-popover]", "[data-sidebar-leaderboard-highlight]"]') &&
  settingsHtml.indexOf("data-sidebar-leaderboard-popover />") < settingsHtml.indexOf("data-sidebar-leaderboard-highlight />"),
  "'관심 채널 순위 강조'는 미리보기의 하위 설정이고 백업에 들어간다");
// 왼쪽 띠를 쓰지 않는다
const lbCss = css.slice(css.indexOf("/* ── 사이드바 리더보드 미리보기"), css.indexOf("/* 인증 마크 종류(src/verifiedMark.js"));
const feverAt = lbCss.indexOf("/* 피버타임 모아보기 미리보기"); // 뒤쪽 피버타임 줄은 겹친 카드를 ::before 로 그린다
check(feverAt > 500 && !/::before|inset/.test(lbCss.slice(0, feverAt)) && !/border-left/.test(lbCss), "왼쪽 띠를 쓰지 않는다");

const CH = (n) => n.repeat(32).slice(0, 32);
const ch = (n, name, extra = {}) => ({ channelId: CH(n), channelName: name, channelImageUrl: null, verifiedMark: false, verifiedMarkType: null, openLive: false, ...extra });
const rankRow = (rank, channel, extra = {}) => ({ rank, rankChange: 0, newRank: false, tier: "DIAMOND", division: "II", leaguePoints: 10, score: null, channel, ...extra });
const updatedDate = "2026-12-23 17:23:48";
const outside = rankRow(null, ch("9", "순위밖"), { rankChange: null });
const DATA = {
  SOLO: [
    rankRow(1, ch("a", "가나 <b>채널</b>", { openLive: true, verifiedMark: true, verifiedMarkType: "PARTNER" }), { tier: "CHALLENGER", division: "NONE", leaguePoints: 2077 }),
    rankRow(2, ch("b", "이름이아주아주아주긴시험용채널", { openLive: true, verifiedMark: true, verifiedMarkType: "CHALLENGER" }), { rankChange: 2, tier: "GRANDMASTER", division: "NONE", leaguePoints: 1067 }),
    rankRow(3, ch("c", "다라채널"), { rankChange: -1, tier: "MASTER", division: "NONE", leaguePoints: 0 }),
    rankRow(4, ch("d", "마바채널"), { rankChange: null, newRank: true, division: "I", leaguePoints: 79 }),
    ...["5", "6", "7", "8", "e"].map((n, i) => rankRow(5 + i, ch(n, `채움${i}`), { tier: ["EMERALD", "PLATINUM", "GOLD", "SILVER", "BRONZE"][i], division: "IV" })),
    rankRow(10, ch("f", "열번째", { openLive: true }), { rankChange: -12, tier: "IRON", division: "III" }),
    rankRow(11, ch("0", "열한번째")),
  ],
  CLIMB: [
    rankRow(1, ch("a", "가나 <b>채널</b>"), { newRank: true, score: 1200 }),
    rankRow(2, ch("c", "다라채널"), { newRank: true, score: 0 }),
    rankRow(3, ch("d", "마바채널"), { newRank: true, score: -18 }),
    outside, outside,
  ],
  WIN_STREAK: [rankRow(1, ch("d", "마바채널"), { score: 4 }), rankRow(2, { ...ch("c", "이상한 id"), channelId: "nope" }, { score: 3 })],
  GAMES: [outside],
};

const harness = `(() => {
  const st = document.createElement('style'); st.textContent = ${JSON.stringify(css)}; document.head.append(st);
  document.documentElement.classList.add('theme_dark');
  document.body.style.cssText = 'margin:0;background:#141517;font-family:sans-serif';
  document.body.innerHTML = '<aside id="sidebar" style="position:fixed;left:0;top:0;width:240px;height:100vh">' +
    '<a href="/schedule" id="sched" style="display:block;height:40px;margin-top:300px">편성표</a>' +
    '<a href="/leader-board/lol" id="lb" style="display:block;height:40px">치지직 리더보드</a></aside>' +
    '<main style="margin-left:240px;height:100vh"></main>';
  window.__fetches = []; window.__nav = []; window.__stored = {}; window.__prevented = [];
  window.__hold = false; const held = [];
  // 붙잡은 응답을 고른 랭킹만 골라 풀 수 있다(늦게 온 이전 칩 확인용).
  window.__release = (type) => { for (const h of held.splice(0)) (!type || h.type === type) ? h.go() : held.push(h); };
  window.__fail = false;
  const DATA = ${JSON.stringify(DATA)};
  window.fetch = (url) => {
    const u = new URL(url);
    if (!u.pathname.endsWith('/leaderboard/lol/rankings')) return Promise.resolve({ ok: true, json: async () => ({ content: { data: [], days: [], programScheduleFilters: [] } }) });
    window.__fetches.push(u.search);
    if (window.__fail) return Promise.resolve({ ok: false, status: 500 });
    const type = u.searchParams.get('rankingType');
    const res = { ok: true, json: async () => ({ content: { updatedDate: ${JSON.stringify(updatedDate)}, data: DATA[type] } }) };
    return window.__hold ? new Promise((go) => held.push({ type, go: () => go(res) })) : Promise.resolve(res);
  };
  const listeners = [];
  window.chrome = { storage: { local: {
    get: async () => ({ ...window.__saved }),
    set: (o) => Object.assign(window.__stored, o),
  }, onChanged: { addListener: (fn) => listeners.push(fn) } } };
  window.__set = (key, on) => listeners.forEach((fn) => fn({ [key]: { newValue: on } }, 'local'));
  const IS_TOP_FRAME = true;
  const CUSTOM_FOLLOW_NAV_ID = 'cheese-custom-follow';
  const featureFlags = {};
  const customFollowFavorites = new Set(['${CH("c")}']);
  const customFollowGroups = [{ name: '시험 그룹', color: '#ff6699', channelIds: ['${CH("5")}'] }];
  const sanitizeCustomFollowGroupColor = (c) => c;
  const loadNewsToastFollowings = async () => ({ list: [{ channelId: '${CH("7")}', notification: true }] });
  const spaNavigate = (href) => window.__nav.push({ href, open: !!document.getElementById('cheese-leaderboard-popover') });
  document.addEventListener('click', (e) => { window.__prevented.push(e.defaultPrevented); e.preventDefault(); });
  ${read("src/verifiedMark.js")}
  ${["parsePublishDate", "escapeHtml", "escapeAttribute", "customFollowProfileThumb"].map(fnSrc).join("\n")}
  ${moduleSrc}
})()`;

(async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "cheese-leaderboard-"));
  const browser = spawn(
    process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    ["--headless=new", "--disable-gpu", "--no-first-run", "--remote-debugging-pipe", `--user-data-dir=${dir}`],
    { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] },
  );
  let buf = "";
  let seq = 0;
  const pending = new Map();
  browser.stdio[4].on("data", (chunk) => {
    buf += chunk;
    for (let at; (at = buf.indexOf("\0")) >= 0;) {
      const msg = JSON.parse(buf.slice(0, at));
      buf = buf.slice(at + 1);
      const job = pending.get(msg.id);
      if (!job) continue;
      pending.delete(msg.id);
      msg.error ? job.reject(Error(JSON.stringify(msg.error))) : job.resolve(msg.result);
    }
  });
  const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    browser.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
  });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    const { targetId } = await call("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
    const size = (width, height) => call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 2, mobile: false }, sessionId);
    await size(1280, 800);
    const ev = async (expression) => {
      const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId);
      if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails));
      return r.result.value;
    };
    const shot = async (name) => {
      if (!process.env.SHOT_DIR) return;
      const { data } = await call("Page.captureScreenshot", { format: "png" }, sessionId);
      writeFileSync(path.join(process.env.SHOT_DIR, `${name}.png`), Buffer.from(data, "base64"));
    };
    const move = (x, y) => call("Input.dispatchMouseEvent", { type: "mouseMoved", x, y }, sessionId);
    const press = async (x, y, opt = {}) => {
      const o = { button: "left", modifiers: 0, clickCount: 1, ...opt };
      await call("Input.dispatchMouseEvent", { type: "mousePressed", x, y, ...o }, sessionId);
      await call("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, ...o }, sessionId);
    };
    const center = (sel) => ev(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    const isOpen = (id = "cheese-leaderboard-popover") => ev(`!!document.getElementById('${id}')`);
    const clickOn = async (sel, opt) => {
      const at = await center(sel);
      await move(...at);
      await press(...at, opt);
      await wait(60);
    };
    const hoverOpen = async () => {
      await move(900, 780);
      await wait(320);
      await move(...(await center("#lb")));
      await wait(650);
    };
    const rows = () => ev(`[...document.querySelectorAll('.cheese-lb-row[data-lb-link]')].map((a) => ({
      href: a.getAttribute('href'), rank: a.querySelector('.cheese-lb-rank').textContent, change: a.querySelector('.cheese-lb-change').textContent,
      name: a.querySelector('.cheese-lb-name').textContent, mark: a.querySelector('.cheese-lb-mark')?.dataset.cheeseMark || '',
      live: !!a.querySelector('.cheese-schedule-live'), record: [...a.querySelector('.cheese-lb-record').children].map((x) => x.textContent) }))`);
    const height = () => ev("document.getElementById('cheese-leaderboard-popover').getBoundingClientRect().height");

    await ev("window.__saved = { cheeseSidebarLeaderboardTab: 'nope', cheeseSidebarLeaderboardPopover: false }");
    await ev(harness);
    await wait(50);
    await hoverOpen();
    check(!(await isOpen()) && (await ev("window.__fetches.length")) === 0, "끄면 올려도 열리지 않고 아무것도 받지 않는다");

    await ev("window.__set('cheeseSidebarLeaderboardPopover', true); window.__hold = true");
    await move(900, 780);
    await move(...(await center("#lb")));
    await wait(300);
    check(!(await isOpen()), "0.5초 전에는 열리지 않는다");
    await wait(350);
    const loading = await ev(`(() => { const p = document.getElementById('cheese-leaderboard-popover'); const l = p.querySelector('[data-lb-list]');
      return { bones: l.querySelectorAll('.cheese-schedule-skeleton').length, busy: l.getAttribute('aria-busy'), over: l.scrollHeight - l.clientHeight }; })()`);
    same(loading, { bones: 10, busy: "true", over: 0 }, "0.5초 뒤 열리고 받는 동안 자리 막대 10줄");
    const h0 = await height();
    await ev("window.__hold = false; window.__release()");
    await wait(80);
    same(await ev("window.__fetches"), ["?rankingType=SOLO&size=10"], "저장값이 이상하면 솔로랭크부터, 그 랭킹 하나만 받는다");
    const solo = await rows();
    check(solo.length === 10, "10위까지만");
    same(solo[0], { href: `/live/${CH("a")}`, rank: "1", change: "-", name: "가나 <b>채널</b>", mark: "partner", live: true, record: ["챌린저", "2,077 LP"] }, "방송 중인 줄");
    same(solo[1].change + solo[1].mark + solo[1].record[0], "▲2challenger그랜드마스터", "상승·챌린저 마크");
    same(solo[2], { href: `/${CH("c")}`, rank: "3", change: "▼1", name: "다라채널", mark: "", live: false, record: ["마스터", "0 LP"] }, "방송 중이 아니면 채널 홈, 마스터 이상은 단계 없음");
    same([solo[3].change, solo[3].record[0], solo[9].change], ["신규", "다이아몬드 1", "▼12"], "신규·단계 숫자");
    const view = await ev(`(() => {
      const p = document.getElementById('cheese-leaderboard-popover'); const r = p.getBoundingClientRect(); const l = p.querySelector('[data-lb-list]');
      const mine = (id) => { const a = p.querySelector('[data-lb-channel="' + id + '"]'); return [a.classList.contains('is-mine'), a.style.getPropertyValue('--cheese-mine-color'), a.querySelector('.cheese-schedule-mine-badges')?.children[0].className || '', getComputedStyle(a, '::before').content]; };
      return { left: r.left, chips: [...p.querySelectorAll('[data-lb-tab]')].map((b) => b.textContent + (b.classList.contains('is-active') ? '*' : '')),
        open: p.querySelector('[data-lb-open]').getAttribute('href'), foot: p.querySelector('[data-lb-updated]').textContent, over: l.scrollHeight - l.clientHeight,
        wide: [...p.querySelectorAll('.cheese-lb-row')].filter((a) => a.scrollWidth > a.clientWidth).length,
        cut: (() => { const n = p.querySelectorAll('.cheese-lb-name')[1]; return n.scrollWidth > n.clientWidth && n.getBoundingClientRect().width > 60; })(),
        chipRow: p.querySelector('[data-lb-tabs]').getBoundingClientRect().height,
        fav: mine('${CH("c")}'), group: mine('${CH("5")}'), notify: mine('${CH("7")}'), none: mine('${CH("a")}') };
    })()`);
    check(view.left >= 248 && view.over === 0 && view.wide === 0 && view.cut && view.chipRow < 40, `사이드바 옆, 10줄이 스크롤 없이, 긴 이름만 줄임 ${JSON.stringify(view)}`);
    same(view.chips, ["솔로랭크*", "등반왕", "연승왕", "도전왕"], "칩 4개");
    same([view.open, view.foot], ["/leader-board/lol/ranking?tab=solo", "12월 23일 17:23 갱신"], "리더보드 열기·갱신 시각");
    same([view.fav, view.group, view.notify, view.none], [[true, "#f5b400", "is-fav", "none"], [true, "#ff6699", "is-group", "none"], [true, "", "is-notify", "none"], [false, "", "", "none"]],
      "즐겨찾기·그룹·알림 색과 배지, 띠 없음");
    await shot("lb-dark-solo");

    // 강조 끄기: 열린 패널에서 바로 걷고, 다시 열어도 없다. 켜면 돌아온다
    const marks = () => ev("[document.querySelectorAll('.cheese-lb-row.is-mine').length, document.querySelectorAll('.cheese-lb-row .cheese-schedule-mine-badges').length, document.querySelectorAll('.cheese-lb-row[style*=\"mine-color\"]').length]");
    const marksOn = await marks();
    await ev("window.__set('cheeseSidebarLeaderboardHighlight', false)");
    const marksOff = await marks();
    await call("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }, sessionId);
    await hoverOpen();
    same([marksOn, marksOff, await marks()], [[3, 3, 2], [0, 0, 0], [0, 0, 0]], "강조를 끄면 색과 배지를 모두 걷는다");
    await ev("window.__set('cheeseSidebarLeaderboardHighlight', true)");
    await wait(50);
    same(await marks(), marksOn, "다시 켜면 열린 패널에도 바로 돌아온다");

    // 말풍선: 브라우저 기본(title) 대신 직접 그리고, 창 안에 다 들어온다
    const tips = [];
    for (const sel of ['[data-lb-tab="solo"]', '[data-lb-tab="climb"]', '[data-lb-tab="streak"]', '[data-lb-tab="games"]', "[data-lb-refresh]"]) {
      await move(...(await center(sel)));
      await wait(450);
      tips.push(await ev(`(() => {
        const b = document.querySelector(${JSON.stringify(sel)}); const cs = getComputedStyle(b, '::after');
        const r = b.getBoundingClientRect(); const p = document.getElementById('cheese-leaderboard-popover').getBoundingClientRect();
        const w = parseFloat(cs.width) + parseFloat(cs.paddingLeft) * 2; const m = new DOMMatrix(cs.transform === 'none' ? '' : cs.transform);
        const left = r.left + parseFloat(cs.left) + m.e;
        return { shown: cs.opacity === '1' && cs.visibility === 'visible', text: cs.content.length > 6, title: b.hasAttribute('title'), inside: left >= p.left && left + w <= p.right };
      })()`));
      if (sel.includes("climb")) await shot("lb-tip-chip");
    }
    check(tips.length === 5 && tips.every((t) => t.shown && t.text && !t.title && t.inside), `칩·갱신 버튼 말풍선 ${JSON.stringify(tips)}`);
    await shot("lb-tip-refresh");
    const tone = () => ev(`(() => { const c = getComputedStyle(document.querySelector('[data-lb-refresh]'), '::after'); return [c.backgroundColor, c.color]; })()`);
    same(await tone(), ["rgb(51, 54, 60)", "rgb(242, 244, 245)"], "말풍선: 어두운 화면");
    await ev("document.documentElement.classList.remove('theme_dark')");
    same(await tone(), ["rgb(255, 255, 255)", "rgb(29, 31, 34)"], "말풍선: 밝은 화면");
    await ev("document.documentElement.classList.add('theme_dark')");
    check(await ev("document.querySelectorAll('#cheese-leaderboard-popover [title]').length === 0 && document.querySelectorAll('#cheese-leaderboard-popover .cheese-lb-change[data-pv-tip]').length > 0"), "순위 변동·배지도 기본 툴팁을 쓰지 않는다");

    // 수동 갱신: 60초 안이어도 새로 받고, 받는 동안 순위를 지우지 않으며, 겹쳐 누르면 한 번만 받는다
    const state = () => ev(`({ n: window.__fetches.length, rows: document.querySelectorAll('.cheese-lb-row[data-lb-link]').length,
      loading: document.querySelector('[data-lb-refresh]').classList.contains('is-loading'), foot: document.querySelector('[data-lb-updated]').textContent })`);
    await clickOn("[data-lb-refresh]");
    await clickOn("[data-lb-refresh]");
    same(await state(), { n: 2, rows: 10, loading: true, foot: "12월 23일 17:23 갱신" }, "갱신 누름: 새로 한 번만 받고 순위는 그대로");
    await wait(600);
    same(await state(), { n: 2, rows: 10, loading: false, foot: "12월 23일 17:23 갱신" }, "갱신 끝");
    await ev("window.__fail = true");
    await clickOn("[data-lb-refresh]");
    await wait(600);
    same(await state(), { n: 3, rows: 10, loading: false, foot: "갱신하지 못했습니다" }, "갱신 실패: 순위는 두고 알린다");
    await ev("window.__fail = false; window.__hold = true");
    await clickOn("[data-lb-refresh]");
    await ev("window.__hold = false");
    await clickOn('[data-lb-tab="games"]');
    await ev("window.__release()");
    await wait(600);
    same(await state(), { n: 5, rows: 0, loading: false, foot: "12월 23일 17:23 갱신" }, "갱신 중에 칩을 바꾸면 새 칩을 덮지 않는다");
    await clickOn('[data-lb-tab="solo"]');

    // 칩: 늦게 온 이전 응답
    await ev("window.__hold = true");
    await clickOn('[data-lb-tab="climb"]');
    await clickOn('[data-lb-tab="streak"]');
    await ev("window.__release('WIN_STREAK')");
    await wait(60);
    await ev("window.__release('CLIMB')");
    await wait(60);
    const streak = await rows();
    same(streak.map((r) => r.record), [["4연승", "다이아몬드 2"]], "늦게 온 등반왕 응답이 연승왕을 덮지 않고, 채널 id 가 이상한 줄은 뺀다");
    check((await height()) === h0, "줄이 적어도 패널 높이가 같다");
    await ev("window.__hold = false");
    const before = await ev("window.__fetches.length");
    await clickOn('[data-lb-tab="climb"]');
    const climb = await rows();
    same(climb.map((r) => [r.change, ...r.record]), [["신규", "+1,200 LP", "다이아몬드 2"], ["신규", "0 LP", "다이아몬드 2"], ["신규", "−18 LP", "다이아몬드 2"]], "등반왕: 순위 밖은 빼고 ±LP 와 티어");
    check((await ev("window.__fetches.length")) === before, "60초 안에는 받아 둔 것을 쓴다");
    same(await ev("[window.__stored.cheeseSidebarLeaderboardTab, document.querySelector('[data-lb-open]').getAttribute('href')]"), ["climb", "/leader-board/lol/ranking?tab=climb"], "마지막 칩 저장·열기 주소");
    check((await height()) === h0, "칩을 바꿔도 높이가 같다");
    await shot("lb-dark-climb");
    await clickOn('[data-lb-tab="games"]');
    same([await ev("document.querySelector('[data-lb-list]').textContent"), await height()], ["아직 순위에 든 채널이 없습니다.", h0], "순위에 든 채널이 없을 때");

    // 60초 뒤 다시 받기 실패 → 다시 시도
    await ev("(() => { const now = Date.now; Date.now = () => now() + 61000; window.__fail = true; })()");
    await clickOn('[data-lb-tab="solo"]');
    same(await ev("[document.querySelector('[data-lb-list]').textContent, document.querySelector('[data-lb-updated]').textContent]"), ["리더보드를 불러오지 못했습니다.다시 시도", ""], "실패 안내");
    check((await height()) === h0, "실패해도 높이가 같다");
    await ev("window.__fail = false");
    await clickOn("[data-lb-retry]");
    check((await rows()).length === 10, "다시 시도하면 받는다");

    // 누름: 수정키·가운데는 브라우저에, 일반 누름은 spaNavigate
    await ev("window.__prevented.length = 0");
    const first = '.cheese-lb-row[data-lb-link]';
    await clickOn(first, { modifiers: 4 });
    check((await isOpen()) && (await ev("window.__nav.length")) === 0 && (await ev("window.__prevented[0]")) === false, "⌘ 누름은 새 탭에 맡긴다");
    await clickOn(first);
    same(await ev("window.__nav"), [{ href: `/live/${CH("a")}`, open: false }], "일반 누름은 패널을 닫고 라우터로 이동");
    await hoverOpen();
    await ev("window.__nav.length = 0; window.__prevented.length = 0");
    const link = await ev("(() => { const a = document.querySelector('[data-lb-open]'); return [a.target, a.rel, a.textContent, !!a.querySelector('svg')]; })()");
    await clickOn("[data-lb-open]");
    same([link, await ev("[window.__nav.length, window.__prevented[0]]"), await isOpen()], [["_blank", "noopener", "리더보드 열기새 탭으로 열림", true], [0, false], false], "'리더보드 열기'는 새 탭에 맡기고 패널을 닫는다");

    // Esc, 밖으로 나가기, 두 패널이 동시에 뜨지 않기
    await hoverOpen();
    check(await isOpen(), "다시 열림");
    await call("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }, sessionId);
    check(!(await isOpen()), "Esc 로 닫힌다");
    await ev("window.__set('cheeseSidebarSchedulePopover', true)");
    await hoverOpen();
    await move(...(await center("#sched")));
    let both = false;
    for (let i = 0; i < 16; i += 1) {
      both ||= (await isOpen()) && (await isOpen("cheese-schedule-popover"));
      await wait(50);
    }
    check(!both && (await isOpen("cheese-schedule-popover")) && !(await isOpen()), "편성표로 옮기면 리더보드는 닫히고 하나만 뜬다");
    await move(...(await center("#lb")));
    await wait(800);
    check((await isOpen()) && !(await isOpen("cheese-schedule-popover")), "반대로 옮겨도 하나만 뜬다");
    const at = await center(".cheese-lb-popover .cheese-schedule-head");
    await move(260, at[1]);
    await move(...at);
    await wait(400);
    check(await isOpen(), "패널 위에 있으면 유지된다");
    await move(1200, 790);
    await wait(400);
    check(!(await isOpen()), "밖으로 나가면 닫힌다");

    // 밝은 화면·낮은 창·오른쪽 사이드바
    await ev("document.documentElement.classList.remove('theme_dark'); document.body.style.cssText = 'margin:0;background:#fff;font-family:sans-serif;--sem-color-background-neutral-weak:#fff;--sem-color-content-neutral-primary:#141517;--sem-color-border-neutral-weak:#dfe2ea;--sem-color-content-neutral-cool-weak:#697183;--sem-color-content-brand-base:#009f6b;--sem-color-surface-interaction-lighten-hovered:rgba(0,0,0,.05)'");
    await hoverOpen();
    check((await ev("getComputedStyle(document.querySelector('.cheese-lb-tier')).color")) === "rgb(151, 124, 72)", "밝은 화면의 티어 색");
    await shot("lb-light-solo");
    await ev("(() => { const s = document.getElementById('sidebar'); s.style.left = 'auto'; s.style.right = '0'; })()");
    await size(700, 420);
    await hoverOpen();
    const small = await ev(`(() => { const p = document.getElementById('cheese-leaderboard-popover'); if (!p) return null; const r = p.getBoundingClientRect(); const l = p.querySelector('[data-lb-list]'); return { right: r.right, top: r.top, bottom: r.bottom, over: l.scrollHeight - l.clientHeight }; })()`);
    check(small && small.right <= 700 - 240 && small.top >= 8 && small.bottom <= 412 && small.over > 0, `오른쪽 사이드바·낮은 창에서도 창 안에 ${JSON.stringify(small)}`);

    await ev("window.__set('cheeseSidebarLeaderboardPopover', false)");
    check(!(await isOpen()), "설정을 끄면 바로 닫힌다");
  } finally {
    const closed = new Promise((r) => browser.once("exit", r));
    browser.kill();
    await Promise.race([closed, wait(3000)]);
    try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
  }
  console.log(checks.map((label) => `  PASS ${label}`).join("\n"));
  console.log("전부 통과");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

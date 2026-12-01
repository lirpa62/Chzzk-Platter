// 채팅 투표(내 방송): 소켓 채팅(cmd 93101)을 commentBlock.js 가 넘기고, chatPoll.js 가 표를 세며,
// chatPoll.html(조작 창·OBS 창)이 그 상태를 그린다. 엔진 단위 시험 + 실제 확장을 헤드리스로 띄운 끝까지 흐름.
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
let failed = 0;
const ok = (c, l) => {
  console.log((c ? "  PASS " : "  FAIL ") + l);
  if (!c) failed += 1;
};

// ── 엔진 ──
const sandbox = {};
sandbox.globalThis = sandbox;
vm.runInNewContext(read("src/chatPollEngine.js"), sandbox);
const E = sandbox.CheeseChatPollEngine;
const numberDef = E.normalizeDefinition({ title: " 저녁 ", mode: "number", command: "!투표", options: [{ label: "치킨" }, { label: "피자" }, { label: "" }, { label: "떡볶이" }], durationSec: 60 });
ok(numberDef.options.length === 3 && numberDef.title === "저녁", "빈 항목은 버리고 제목을 다듬는다");
ok(E.parseVote(numberDef, "!투표 2") === 1 && E.parseVote(numberDef, "!투표2") === 1 && E.parseVote(numberDef, "! 투표 3번") === 2 && E.parseVote(numberDef, "！투표 1") === 0, "번호 방식: 띄어쓰기·'번'·전각 느낌표를 같게 본다");
ok(E.parseVote(numberDef, "!투표 4") === -1 && E.parseVote(numberDef, "!투표 2번 할까") === -1 && E.parseVote(numberDef, "투표 2") === -1 && E.parseVote(numberDef, "ㅋㅋ !투표 1") === -1, "없는 번호·뒤에 말이 붙은 채팅·명령어 없는 채팅은 표가 아니다");
const keywordDef = E.normalizeDefinition({ mode: "keyword", options: [{ label: "성공", keyword: "!성공" }, { label: "실패", keyword: "!실패" }, { label: "중복", keyword: "! 성공" }] });
ok(keywordDef.options.length === 2, "명령어 방식: 띄어쓰기만 다른 같은 명령어는 하나만 둔다");
ok(E.parseVote(keywordDef, "! 실패") === 1 && E.parseVote(keywordDef, "!성공") === 0 && E.parseVote(keywordDef, "!성공이요") === -1, "명령어 방식: '! 실패'도 실패, 말이 붙으면 아니다");
ok(E.definitionError(E.normalizeDefinition({ options: [{ label: "하나" }] })) !== "", "항목이 둘보다 적으면 시작하지 않는다");
const numberContains = { ...numberDef, match: "contains" };
ok(E.parseVote(numberContains, "ㅋㅋ !투표 2 가자") === 1 && E.parseVote(numberContains, "!투표 12") === -1 && E.parseVote(numberContains, "투표 2") === -1, "포함되면(번호): 채팅 안의 '!투표 2'도 표, 두 자리 번호는 없는 항목이면 아니다");
const keywordContains = { ...keywordDef, match: "contains" };
ok(E.parseVote(keywordContains, "!성공이요 ㅋㅋ") === 0 && E.parseVote(keywordContains, "!성공 아니면 !실패") === -1, "포함되면(명령어): 들어 있으면 표, 두 항목이 다 있으면 애매해서 세지 않는다");
ok(E.normalizeDefinition({ options: [] }).match === "exact", "기본은 정확히 일치");
const tState = E.timerState({ status: "running", startedAt: 0, endsAt: 100000 }, 30000);
ok(tState.tone === "ok" && E.timerState({ status: "running", startedAt: 0, endsAt: 100000 }, 70000).tone === "warn" && E.timerState({ status: "running", startedAt: 0, endsAt: 100000 }, 95000).tone === "danger", "남은 시간 색: 반 넘게 초록, 5분의 1 넘게 주황, 그 아래 빨강");
ok(!tState.shake && E.timerState({ status: "running", startedAt: 0, endsAt: 100000 }, 91000).shake, "10초 이하면 흔들림");
ok(E.CHROMA_COLORS.every((c) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); return !(g > r + 40 && g > b + 40); }), "크로마키 색에는 초록 계열이 없다");

const T0 = 1_000_000;
const poll = E.createPoll(numberDef, T0);
const chat = (uid, msg, extra = {}) => ({ uid, msg, time: T0 + 1000, nick: `가짜${uid}`, transparent: false, ...extra });
E.applyChats(poll, [chat("a", "!투표 1"), chat("b", "!투표 2"), chat("a", "!투표 3"), chat("c", "안녕"), chat("t1", "!투표 2", { transparent: true, nick: "" }), chat("t2", "!투표 2", { transparent: true, nick: "" }), chat("t1", "!투표 1", { transparent: true })], T0 + 1000);
let snap = E.snapshot(poll, T0 + 2000);
ok(snap.total === 4 && snap.options.map((o) => o.votes).join(",") === "1,2,1", `한 사람 마지막 표만 센다(${snap.options.map((o) => o.votes).join(",")})`);
ok(snap.chatCount === 7 && snap.voteChatCount === 6, "확인한 채팅 수와 표 채팅 수");
const names = snap.options.flatMap((o) => o.voters.map((v) => v.alias || v.name));
ok(names.includes("투명 닉네임 1") && names.includes("투명 닉네임 2") && !names.some((n) => n === "" || /undefined/.test(n)), `투명 닉네임은 사람별 번호 별칭(${names.join(", ")})`);
ok(snap.options[0].voters[0].alias === "투명 닉네임 1" && snap.options[0].voters[0].name === "가짜t1" && snap.options[0].voters[0].transparent, "투표자 목록은 최근 표부터(투명 닉네임은 이름·번호 별칭·표시를 함께)");
ok(!JSON.stringify(snap).includes('"a"') && !/uid/.test(JSON.stringify(snap)), "창으로 넘기는 모양에 사람 해시를 넣지 않는다");
E.applyChats(poll, [{ uid: "late", msg: "!투표 1", time: T0 + 61000 }], T0 + 30000);
ok(E.snapshot(poll, T0 + 30000).total === 4, "마감 시각 뒤에 보낸 채팅은 세지 않는다");
ok(E.extendPoll(poll, 30, T0 + 30000) && poll.endsAt === T0 + 90000, "+30초 연장");
{
  const free = E.createPoll({ title: "제한 없음", mode: "number", command: "!투표", options: [{ label: "가" }, { label: "나" }], durationSec: 0 }, T0);
  ok(free && free.endsAt === 0 && !E.extendPoll(free, 60, T0 + 1000) && free.endsAt === 0, "'제한 없음' 투표는 연장하지 않는다(마감이 생기지 않는다)");
}
ok(E.snapshot(poll, T0 + 95000).status === "ended" && !E.applyChats(poll, [chat("z", "!투표 1")], T0 + 95000), "시간이 지나면 끝난 것으로 보고 더 받지 않는다");
const endless = E.createPoll({ ...numberDef, durationSec: 0 }, T0);
ok(endless.endsAt === 0 && E.isOpen(endless, T0 + 9e9) && E.endPoll(endless, T0 + 5) && endless.status === "ended", "제한 없음은 종료 버튼으로 끝낸다");

// ── 정적 ──
const manifest = JSON.parse(read("manifest.json"));
const entry = manifest.content_scripts.find((c) => (c.js || []).includes("src/chatPoll.js"));
ok(entry && entry.js[0] === "src/chatPollEngine.js" && !entry.all_frames && entry.matches.join() === "https://chzzk.naver.com/*", "치지직 최상위 페이지에만 싣는다(엔진 먼저)");
ok(["scripts/build-chrome-package.sh", "scripts/build-firefox-package.sh"].every((p) => read(p).includes('copy_path "chatPoll.html"')), "두 패키지 빌드에 창 페이지를 넣는다");
const block = read("src/commentBlock.js");
ok(/if \(pollFeedOn\) \{[\s\S]{0,80}forwardPollChats\(data\)[\s\S]{0,80}if \(!chatBlockedHashes\.size\) return data;/.test(block), "차단 목록이 비어도 투표 중이면 채팅을 넘긴다");
ok(/transparent,\s*nick: String\(profile\?\.nickname/.test(block), "투명 닉네임도 이름을 넘기되 '투명' 표시를 붙인다(조작 창에서만 쓴다)");
ok(/badges: pollBadges\(profile\)/.test(block) && /viewerBadges/.test(block) && /subscription\?\.badge/.test(block), "닉네임 앞 배지(역할·구독·시청자 배지)를 넘긴다");
const settings = read("settings.html");
ok(/data-new-feature="chat-poll"[\s\S]{0,40}data-settings-search-aliases[\s\S]{0,1600}data-feature="chatPoll"/.test(settings), "설정 채팅 탭에 NEW·검색어를 단 채팅 투표 스위치");
const settingsJs = read("src/settings.js");
ok(/"cheeseChatPollObsLayout"/.test(settingsJs) && /"cheeseChatPollObsBg"/.test(settingsJs) && /key === "cheeseChatPollObsLayout"/.test(settingsJs), "OBS 모양·배경은 설정 백업에 넣고 값 검사");
ok(!/cheeseChatPollDraft/.test(settingsJs), "만들기 폼 기억은 이 브라우저 편의값이라 백업에 넣지 않는다");

ok(!/TEST_ADMIN|testMode/.test(read("src/chatPoll.js") + read("src/chatPollPage.js")), "남의 방송에서 동작하게 하는 시험용 허용이 없다");

// ── 헤드리스: 가짜 치지직 라이브 페이지(내 채널) ──
const MY = "ab".repeat(16);
const OTHER = "cd".repeat(16);
const FAKE_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>가짜 라이브</title></head><body>
<div id="layout"><main style="height:600px">방송</main>
<aside id="aside-chatting" style="width:340px;height:600px;display:flex;flex-direction:column">
<div class="_header_x" style="display:flex;align-items:center;justify-content:space-between;height:44px;padding:0 8px;position:relative"><button type="button" style="width:96px">새 채팅 없음</button><h2 style="position:absolute;left:50%;transform:translateX(-50%);margin:0;font-size:16px">채팅</h2><span style="display:flex;gap:4px"><button type="button">-</button><button type="button">+</button><button type="button">⋮</button></span></div><div class="_list_x" style="flex:1;overflow-y:auto"><div class="_list_bottom_x"></div></div></aside></div></body></html>`;

const CHROME = process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const prof = fs.mkdtempSync(path.join(os.tmpdir(), "cheese-poll-"));
const b = spawn(CHROME, ["--headless=new", "--remote-debugging-pipe", "--enable-unsafe-extension-debugging", `--user-data-dir=${prof}`, "--no-first-run", "--window-size=1200,900", "--screen-info={1600x1400}"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
let buf = "", seq = 0;
const pend = new Map();
const listeners = [];
b.stdio[4].on("data", (c) => {
  buf += c;
  for (let e; (e = buf.indexOf("\0")) >= 0; ) {
    const raw = buf.slice(0, e);
    buf = buf.slice(e + 1);
    if (!raw) continue;
    const m = JSON.parse(raw);
    if (m.id && pend.has(m.id)) {
      const j = pend.get(m.id);
      pend.delete(m.id);
      m.error ? j.reject(Error(JSON.stringify(m.error))) : j.resolve(m.result);
    } else if (m.method) listeners.forEach((f) => f(m));
  }
});
const call = (method, params = {}, sessionId) =>
  new Promise((resolve, reject) => {
    const id = ++seq;
    pend.set(id, { resolve, reject });
    b.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
  });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const cleanup = () => {
  try { b.kill(); } catch {}
  try { fs.rmSync(prof, { recursive: true, force: true, maxRetries: 3 }); } catch {}
};

(async () => {
  try {
    const { id: extId } = await call("Extensions.loadUnpacked", { path: ROOT });
    const attach = async (url) => {
      const { targetId } = await call("Target.createTarget", { url: "about:blank" });
      const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
      const ev = async (expression) => {
        const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId);
        if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails).slice(0, 400));
        return r.result.value;
      };
      const until = async (expression, ms = 8000) => {
        const end = Date.now() + ms;
        while (Date.now() < end) {
          if (await ev(expression).catch(() => false)) return true;
          await wait(100);
        }
        return false;
      };
      return { targetId, s: sessionId, ev, until, url };
    };

    // 기능 켜기(설정 스위치와 같은 저장값)
    const ext = await attach();
    await call("Page.navigate", { url: `chrome-extension://${extId}/chatPoll.html?tab=0` }, ext.s);
    await ext.until("!!window.__cheeseChatPollPage");
    ok(await ext.until(`document.getElementById('cpLink').textContent === '치지직 탭 없음' && !document.getElementById('cpNotice').hidden`), "연결된 탭이 없으면 알린다");
    ok(await ext.ev(`['card', 'obs'].every((k) => document.querySelector('[data-hide-target="' + k + '"]').getAttribute('aria-pressed') === 'true') && document.querySelector('[data-hide-target="control"]').getAttribute('aria-pressed') === 'false'`), "결과 가리기 기본값: 채팅창 카드·OBS 는 가림, 조작 창은 보임");
    // 긴 설명은 늘 펼쳐 두지 않고 '?' 단추 말풍선으로 보인다(창이 길어져 스크롤하지 않게).
    ok(await ext.ev(`[...document.querySelectorAll('#cpControl p.cp-help')].every((p) => p.id === 'cpModeHelp' || p.id === 'cpMatchHelp' || p.closest('.cp-obs-settings'))`), "펼쳐 둔 설명은 투표 방식·일치 방식·OBS 결과 창 안내만 남는다");
    const infos = await ext.ev(`[...document.querySelectorAll('.cp-info')].map((b) => b.closest('.cp-field')?.querySelector(':scope > span')?.firstChild?.textContent.trim() || b.closest('h3')?.firstChild?.textContent.trim())`);
    ok(infos.length === 6 && ["항목별 투표자", "결과 가리기", "채팅창 카드", "조작 창을 닫을 때", "항목별 투표자", "투명 닉네임 보기"].every((name, i) => infos[i] === name), `설명 단추 자리(${JSON.stringify(infos)})`);
    ok(await ext.ev(`(() => { const p = document.querySelector('.cp-obs-settings > p.cp-help'); return !!p && [...p.querySelectorAll('strong')].map((x) => x.textContent).join('|') === "'창 캡처'|OBS 필터(크로마 키)로 초록을 빼면"; })()`), "OBS 결과 창 설명은 펼친 채로, 핵심어는 굵게");
    ok(await ext.ev(`/치지직 채팅창 위에 뜨는/.test(document.querySelector('[data-card-show]').closest('.cp-field').querySelector('.cp-info').dataset.help)`), "채팅창 카드 설명");
    // 말풍선은 창 안에 들어오게 띄운다(오른쪽 열 끝 단추도).
    await call("Emulation.setDeviceMetricsOverride", { width: 920, height: 700, deviceScaleFactor: 1, mobile: false }, ext.s);
    await ext.ev(`(() => { const b = document.querySelector('[data-obs-transparent]').closest('.cp-field').querySelector('.cp-info'); b.scrollIntoView({ block: 'center' }); return 1; })()`);
    await wait(150);
    const tipAt = await ext.ev(`(() => { const r = document.querySelector('[data-obs-transparent]').closest('.cp-field').querySelector('.cp-info').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: tipAt.x, y: tipAt.y }, ext.s);
    const tip = await ext.ev(`(() => { const t = document.getElementById('cpTooltip'); const r = t.getBoundingClientRect(); return { shown: !t.hidden, text: t.textContent, inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, bg: getComputedStyle(t).backgroundColor }; })()`);
    ok(tip.shown && /신중히/.test(tip.text) && tip.inside, `'?' 위에 마우스를 올리면 창 안에 말풍선(${JSON.stringify(tip)})`);
    await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: 5 }, ext.s);
    ok(await ext.until(`document.getElementById('cpTooltip').hidden`, 2000), "마우스를 떼면 말풍선이 사라진다");
    await ext.ev(`(() => { document.querySelector('.cp-view-settings .cp-info').focus(); return 1; })()`);
    ok(await ext.ev(`!document.getElementById('cpTooltip').hidden && /막대 틀은 남김/.test(document.getElementById('cpTooltip').textContent)`), "키보드 포커스로도 말풍선");
    await ext.ev(`document.activeElement.blur(); window.scrollTo(0, 0); 1`);
    await call("Emulation.clearDeviceMetricsOverride", {}, ext.s);
    // 이 아래 시험은 결과가 보이는 상태에서 확인한다.
    await ext.ev(`chrome.storage.local.set({ cheeseFeatureHidden: { chatPoll: true }, cheeseChatPollHideCard: false, cheeseChatPollObsHide: false }).then(() => 1)`);

    // 가짜 치지직 페이지: 문서와 API 응답을 대신 준다.
    const live = await attach();
    let myId = MY;
    await call("Fetch.enable", { patterns: [{ urlPattern: "https://chzzk.naver.com/*", requestStage: "Request" }, { urlPattern: "*comm-api.game.naver.com/*" }, { urlPattern: "*api.chzzk.naver.com/*" }] }, live.s);
    listeners.push((m) => {
      if (m.sessionId !== live.s || m.method !== "Fetch.requestPaused") return;
      const u = m.params.request.url;
      let body = JSON.stringify({ code: 200, content: {} });
      let type = "application/json";
      if (/getUserStatus/.test(u)) body = JSON.stringify({ code: 200, content: { userIdHash: myId, loggedIn: true } });
      else if (/^https:\/\/chzzk\.naver\.com\/live\//.test(u) && m.params.resourceType === "Document") {
        body = FAKE_PAGE;
        type = "text/html; charset=utf-8";
      }
      void call("Fetch.fulfillRequest", { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: "content-type", value: type }, { name: "access-control-allow-origin", value: "https://chzzk.naver.com" }, { name: "access-control-allow-credentials", value: "true" }], body: Buffer.from(body).toString("base64") }, live.s).catch(() => {});
    });
    await call("Page.enable", {}, live.s);
    await call("Page.navigate", { url: `https://chzzk.naver.com/live/${MY}` }, live.s);
    ok(await live.until(`!!document.querySelector('aside#aside-chatting > .cheese-chat-poll-button')`, 15000), "내 방송이면 채팅창에 '투표' 버튼");
    ok(await live.ev(`document.documentElement.hasAttribute('data-cheese-chat-poll-eligible')`), "내 방송이면 채팅 메뉴 '채팅 투표' 줄을 넣어도 된다는 표시");
    ok(await live.ev(`(() => { const b = document.querySelector('.cheese-chat-poll-button'); return !b.hasAttribute('title') && b.dataset.cheeseTip === '채팅 투표 조작 창 열기'; })()`), "'투표' 버튼 말풍선은 직접 그린 것(title 없음)");
    const place = await live.ev(`(() => { const b = document.querySelector('.cheese-chat-poll-button').getBoundingClientRect(); const r = document.createRange(); r.selectNodeContents(document.querySelector('aside h2')); const t = r.getBoundingClientRect(); const others = [...document.querySelectorAll('._header_x button')].map((x) => x.getBoundingClientRect()); return { gap: Math.round(b.left - t.right), dy: Math.round((b.top + b.height / 2) - (t.top + t.height / 2)), overlap: others.some((o) => b.left < o.right && b.right > o.left && b.top < o.bottom && b.bottom > o.top) }; })()`);
    ok(place.gap >= 4 && place.gap <= 12 && Math.abs(place.dy) <= 2 && !place.overlap, `'투표' 버튼은 제목 글자 바로 오른쪽 같은 줄(머리줄 아래로 밀리지 않음): ${JSON.stringify(place)}`);
    // 채팅창을 좁히면 아이콘만 있는 작은 버튼으로 제목 옆에 남는다(바로 아래로 내려가지 않는다).
    const measure = `(() => { const btn = document.querySelector('.cheese-chat-poll-button'); const b = btn.getBoundingClientRect(); const r = document.createRange(); r.selectNodeContents(document.querySelector('aside h2')); const t = r.getBoundingClientRect(); const others = [...document.querySelectorAll('._header_x button')].map((x) => x.getBoundingClientRect()); return { compact: btn.classList.contains('is-compact'), dy: Math.round((b.top + b.height / 2) - (t.top + t.height / 2)), overlap: others.some((o) => b.left < o.right && b.right > o.left && b.top < o.bottom && b.bottom > o.top) }; })()`;
    await live.ev(`document.querySelector('aside#aside-chatting').style.width = '290px'; 1`);
    await wait(1300);
    const narrowBtn = await live.ev(measure);
    ok(narrowBtn.compact && Math.abs(narrowBtn.dy) <= 2 && !narrowBtn.overlap, `채팅창을 좁히면 아이콘 버튼으로 제목 옆 같은 줄(${JSON.stringify(narrowBtn)})`);
    await live.ev(`document.querySelector('aside#aside-chatting').style.width = '340px'; 1`);
    await wait(1300);
    ok(!(await live.ev(measure)).compact, "다시 넓히면 글자 버튼으로");

    // 조작 창을 이 탭에 묶는다.
    const tabId = await ext.ev(`chrome.tabs.query({}).then((tabs) => tabs.find((t) => (t.url || '').includes('/live/${MY}'))?.id || 0)`);
    ok(tabId > 0, `치지직 탭 번호(${tabId})`);
    await call("Page.navigate", { url: `chrome-extension://${extId}/chatPoll.html?tab=${tabId}` }, ext.s);
    ok(await ext.until(`document.getElementById('cpLink').textContent === '내 방송 연결됨' && !document.getElementById('cpForm').hidden`), "조작 창: 내 방송 연결됨, 만들기 폼");
    ok(await ext.ev(`document.getElementById('cpOpenObsOnStart').checked`), "'투표 시작할 때 OBS 결과 창도 열기'는 처음부터 켜져 있다");
    const helpBold = await ext.ev(`[...document.querySelectorAll('#cpModeHelp strong, #cpMatchHelp strong')].map((x) => x.textContent)`);
    ok(helpBold.includes("'!투표 1'") && helpBold.includes("같아야"), `투표 방식·일치 방식 안내의 핵심어는 굵게(${JSON.stringify(helpBold)})`);

    // '직접' 시간 조절판(재생목록 시작 시간 조절판과 같은 모양)
    await ext.ev(`document.querySelector('[data-duration="custom"]').click(); 1`);
    const clock0 = await ext.ev(`({ shown: !document.getElementById('cpCustomDuration').hidden, cols: document.querySelectorAll('#cpCustomDuration .cp-clock-col').length, min: document.querySelector('[data-clock-part="60"]').textContent, sec: document.querySelector('[data-clock-part="1"]').textContent, input: !!document.getElementById('cpCustomSeconds') })`);
    ok(clock0.shown && clock0.cols === 2 && clock0.min === "2" && clock0.sec === "00" && !clock0.input, `'직접'을 고르면 숫자 칸 대신 분·초 조절판(${JSON.stringify(clock0)})`);
    const btnBox = await ext.ev(`(() => { const b = document.querySelector('[data-clock-unit="60"] [data-clock-step="1"]').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
    await call("Input.dispatchMouseEvent", { type: "mousePressed", x: btnBox.x, y: btnBox.y, button: "left", clickCount: 1 }, ext.s);
    await call("Input.dispatchMouseEvent", { type: "mouseReleased", x: btnBox.x, y: btnBox.y, button: "left", clickCount: 1 }, ext.s);
    ok(await ext.until(`document.querySelector('[data-clock-part="60"]').textContent === '3'`), "분 ▲ 를 누르면 1분 오른다");
    await ext.ev(`(() => { const b = document.querySelector('[data-clock-unit="5"] [data-clock-step="1"]'); b.focus(); b.click(); return 1; })()`);
    ok(await ext.until(`document.querySelector('[data-clock-part="1"]').textContent === '05'`), "키보드로 누른 초 ▲ 는 5초 오른다");
    await ext.ev(`document.querySelector('[data-clock-unit="60"]').dispatchEvent(new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true })); 1`);
    ok(await ext.until(`document.querySelector('[data-clock-part="60"]').textContent === '4'`), "분 열 위 휠로 올린다");
    // 숫자를 누르면 그 자리에서 바로 적는다.
    const typeInto = async (part, text, key) => {
      await ext.ev(`document.querySelector('[data-clock-part="${part}"]').click(); 1`);
      await ext.until(`document.activeElement?.classList.contains('cp-clock-input')`);
      await call("Input.insertText", { text }, ext.s).catch(() => {});
      await ext.ev(`(() => { const i = document.activeElement; i.value = ${JSON.stringify(text)}; i.dispatchEvent(new KeyboardEvent('keydown', { key: '${key}', bubbles: true, cancelable: true })); return 1; })()`);
    };
    await typeInto("60", "7", "Enter");
    await typeInto("1", "37", "Enter");
    ok(await ext.until(`document.querySelector('[data-clock-part="60"]').textContent === '7' && document.querySelector('[data-clock-part="1"]').textContent === '37'`), "분·초 숫자를 눌러 바로 적는다(초는 5초 단위로 맞추지 않음)");
    await typeInto("60", "9", "Escape");
    ok(await ext.until(`document.querySelector('[data-clock-part="60"]').textContent === '7' && !document.querySelector('.cp-clock-input')`), "Esc 는 적던 것을 버린다");
    await ext.ev(`document.querySelector('[data-clock-reset]').click(); 1`);
    ok(await ext.until(`document.querySelector('[data-clock-part="60"]').textContent === '2' && document.querySelector('[data-clock-part="1"]').textContent === '00'`), "초기화는 2분으로");
    await ext.ev(`document.querySelector('[data-clock-unit="60"]').dispatchEvent(new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true })); document.querySelector('[data-clock-unit="60"]').dispatchEvent(new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true })); 1`);
    await ext.ev(`(() => { const b = document.querySelector('[data-clock-unit="5"] [data-clock-step="1"]'); b.focus(); b.click(); return 1; })()`);

    // 조작 창 높이: 항목을 늘려 '투표 시작' 단추가 창 밖으로 밀리면 창을 늘린다(팝업 창일 때만, 늘리기만).
    {
      const controlUrl0 = `chrome-extension://${extId}/chatPoll.html?tab=${tabId}`;
      const winId = await ext.ev(`chrome.windows.create({ url: ${JSON.stringify(controlUrl0)}, type: 'popup', width: 920, height: 520, top: 40, left: 40 }).then((w) => w.id)`);
      let popupTarget = null;
      for (let i = 0; i < 50 && !popupTarget; i++) {
        const { targetInfos } = await call("Target.getTargets");
        popupTarget = targetInfos.find((t) => t.type === "page" && t.url === controlUrl0 && t.targetId !== ext.targetId);
        if (!popupTarget) await wait(100);
      }
      const { sessionId: ps } = await call("Target.attachToTarget", { targetId: popupTarget.targetId, flatten: true });
      const pev = async (expression) => (await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, ps)).result.value;
      for (let i = 0; i < 80 && !(await pev(`!!document.getElementById('cpForm') && !document.getElementById('cpForm').hidden`)); i++) await wait(100);
      // 헤드리스는 새 창을 --window-size 높이로 만든다. 낮춘 뒤(필요한 높이는 그대로라 다시 늘지 않는다) 항목을 늘린다.
      await pev(`chrome.windows.getCurrent().then((w) => chrome.windows.update(w.id, { height: 520 })).then(() => 1)`);
      await wait(400);
      const before = await pev(`chrome.windows.getCurrent().then((w) => ({ h: w.height, inner: innerHeight }))`);
      await pev(`(() => { for (let i = 0; i < 6; i++) document.getElementById('cpAddOption').click(); document.querySelector('[data-duration="custom"]').click(); return 1; })()`);
      let after = null;
      for (let i = 0; i < 30; i++) {
        await wait(150);
        after = await pev(`chrome.windows.getCurrent().then((w) => ({ h: w.height, inner: innerHeight, startBottom: Math.round(document.getElementById('cpStart').getBoundingClientRect().bottom), scroll: scrollY, options: document.querySelectorAll('[data-option-label]').length }))`);
        if (after.h > before.h + 20 && after.startBottom <= after.inner) break;
      }
      ok(after.h > before.h + 20 && after.startBottom <= after.inner, `항목을 늘리고 '직접'을 펴면 조작 창이 늘어 '투표 시작'이 보인다(${JSON.stringify({ before, after })})`);
      // 사람이 줄인 창은 다시 늘리지 않는다(필요한 높이가 그대로면).
      await pev(`chrome.windows.getCurrent().then((w) => chrome.windows.update(w.id, { height: 500 })).then(() => 1)`);
      await wait(600);
      await pev(`document.getElementById('cpTitle').dispatchEvent(new Event('input', { bubbles: true })); 1`);
      await wait(600);
      ok((await pev(`chrome.windows.getCurrent().then((w) => w.height)`)) <= 510, "필요한 높이가 그대로면 사람이 줄인 창을 되돌리지 않는다");
      await ext.ev(`chrome.windows.remove(${winId}).then(() => 1)`);
      await wait(1200);
      // 위 창이 항목 초안을 바꿨으니 원래대로 돌린다.
      await call("Page.reload", {}, ext.s);
      await ext.until(`!!window.__cheeseChatPollPage && !document.getElementById('cpForm').hidden`);
      await ext.ev(`(() => { while (document.querySelectorAll('[data-option-label]').length > 2) { const rm = document.querySelector('[data-remove-option]:not(:disabled)'); if (!rm) break; rm.click(); } return document.querySelectorAll('[data-option-label]').length; })()`);
    }

    // 만들기 → 시작
    await ext.ev(`(() => {
      const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
      set(document.getElementById('cpTitle'), '가짜 저녁 메뉴');
      const labels = document.querySelectorAll('[data-option-label]');
      set(labels[0], '치킨'); set(labels[1], '피자');
      document.getElementById('cpAddOption').click();
      set(document.querySelectorAll('[data-option-label]')[2], '떡볶이');
      document.querySelector('[data-match="contains"]').click();
      document.querySelector('[data-match="exact"]').click();
      const obsOnStart = document.getElementById('cpOpenObsOnStart');
      obsOnStart.checked = true;
      obsOnStart.dispatchEvent(new Event('change', { bubbles: true }));
      document.getElementById('cpStart').click();
      return 1;
    })()`);
    ok(await ext.until(`!document.getElementById('cpResult').hidden && document.getElementById('cpResultTitle').textContent === '가짜 저녁 메뉴' && /^4:0[0-5]$/.test(document.getElementById('cpTime').textContent)`), "시작하면 진행 화면('직접' 4분 5초로 시작)");
    ok(await ext.ev(`[...document.querySelectorAll('#cpRunningActions [data-extend]')].map((b) => b.textContent + '=' + b.dataset.extend).join(',')`) === "+10초=10,+30초=30,+1분=60", "연장 버튼은 +10초 · +30초 · +1분");
    await ext.ev(`document.querySelector('[data-extend="10"]').click(); 1`);
    await wait(300);
    await ext.ev(`document.querySelector('[data-extend="60"]').click(); 1`);
    ok(await ext.until(`/^5:(0[0-9]|1[0-5])$/.test(document.getElementById('cpTime').textContent)`), "+10초와 +1분을 누르면 70초 늘어난다");
    ok(await live.until(`!!document.querySelector('.cheese-chat-poll-card') && document.querySelector('.cheese-chat-poll-card strong').textContent === '가짜 저녁 메뉴'`), "치지직 채팅창 위에 진행 카드");
    const metaLayout = await live.ev(`(() => { const m = document.querySelector('.cheese-chat-poll-card .cheese-chat-poll-meta'); const [a, b] = [...m.children].map((x) => x.getBoundingClientRect()); return { dir: getComputedStyle(m).flexDirection, stacked: b.top >= a.bottom - 1 }; })()`);
    ok(metaLayout.dir === "column" && metaLayout.stacked, `카드의 참여 수와 투표 방법은 위아래로(${JSON.stringify(metaLayout)})`);
    ok(await ext.until(`chrome.tabs.query({}).then((tabs) => tabs.some((t) => (t.url || '').includes('chatPoll.html?tab=${tabId}&view=obs')))`, 5000), "'투표 시작할 때 OBS 결과 창도 열기'를 켜면 시작과 함께 OBS 창이 열린다");
    ok(await ext.ev(`JSON.parse(localStorage.getItem('cheeseChatPollDraft')).obsOnStart === true`), "그 선택을 기억한다");
    await wait(1500);
    const obsWin = await ext.ev(`chrome.tabs.query({}).then(async (tabs) => { const t = tabs.find((x) => (x.url || '').includes('chatPoll.html?tab=${tabId}&view=obs')); if (!t) return null; const w = await chrome.windows.get(t.windowId); return { type: w.type, height: w.height }; })`);
    ok(obsWin && obsWin.type === "popup" && Math.abs(obsWin.height - 380) > 4, `OBS 창은 처음 결과를 그릴 때 높이를 내용에 맞춘다(${JSON.stringify(obsWin)})`);
    // 넓으면 두 열(왼쪽: 투표·항목별 투표자 / 오른쪽: 보기 설정·OBS), 좁으면 한 줄로 쌓는다.
    await call("Emulation.setDeviceMetricsOverride", { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false }, ext.s);
    await wait(200);
    const wide = await ext.ev(`(() => { const r = (sel) => document.querySelector(sel).getBoundingClientRect(); const res = r('#cpResult'), vs = r('.cp-view-settings'), obs = r('.cp-obs-settings'); return { side: vs.left > res.right - 1, sameTop: Math.abs(vs.top - res.top) < 2, obsUnder: obs.top > vs.bottom - 1 && Math.abs(obs.left - vs.left) < 2 }; })()`);
    ok(wide.side && wide.sameTop && wide.obsUnder, `넓은 창: 투표 | 보기 설정, 그 아래 OBS 결과 창(${JSON.stringify(wide)})`);
    await call("Emulation.setDeviceMetricsOverride", { width: 480, height: 900, deviceScaleFactor: 1, mobile: false }, ext.s);
    await wait(200);
    const narrow = await ext.ev(`(() => { const top = (sel) => document.querySelector(sel).getBoundingClientRect().top; return [top('#cpResult'), top('.cp-view-settings'), top('.cp-obs-settings')]; })()`);
    ok(narrow[0] < narrow[1] && narrow[1] < narrow[2], `좁은 창: 한 줄로 쌓인다(${narrow.map(Math.round).join(" < ")})`);
    await call("Emulation.clearDeviceMetricsOverride", {}, ext.s);

    // 소켓 채팅을 흉내 낸다: 페이지가 소켓 글자를 JSON.parse 하는 순간을 commentBlock.js 가 본다.
    const sock = (items) => live.ev(`(() => { JSON.parse(${JSON.stringify(JSON.stringify({ cmd: 93101, bdy: items }))}); return 1; })()`);
    const msg = (uid, text, nick, transparent = false) => ({
      uid, msg: text, msgTypeCode: 1, msgTime: Date.now(),
      profile: JSON.stringify({ nickname: nick, userRoleCode: "common_user", viewerBadges: [{ badge: { imageUrl: "https://ssl.pstatic.net/static/nng/glive/fake/badge.png" } }], streamingProperty: { nicknameColor: { colorCode: transparent ? "SS001" : "CC000" } } }),
    });
    await sock([msg("u1", "!투표 1", "가짜하나"), msg("u2", "! 투표 2", "가짜둘"), msg("u3", "안녕", "가짜셋"), msg("t1", "!투표 2", "숨은이름", true)]);
    await sock([msg("u1", "!투표 3", "가짜하나"), { uid: "x", msg: "후원", msgTypeCode: 10, profile: "{}" }]);
    ok(await ext.until(`document.getElementById('cpTotal').textContent.startsWith('참여 3명')`), "소켓 채팅으로 표를 센다(참여 3명)");
    await ext.until(`[...document.querySelectorAll('.cp-bar')].map((b) => b.querySelector('.cp-bar-num').textContent).join('|') === '0표 · 0%|2표 · 66.7%|1표 · 33.3%'`);
    const bars = await ext.ev(`[...document.querySelectorAll('.cp-bar')].map((b) => b.querySelector('.cp-bar-num').textContent)`);
    ok(bars.join("|") === "0표 · 0%|2표 · 66.7%|1표 · 33.3%", `마지막 표로 바꾼다(${bars.join(" | ")})`);
    ok(await ext.ev(`[...document.querySelectorAll('.cp-voter-group')].every((d) => !d.open)`), "항목별 투표자는 기본으로 접혀 있다");
    await ext.ev(`document.getElementById('cpVotersToggleAll').click(); 1`);
    ok(await ext.until(`[...document.querySelectorAll('.cp-voter-group')].every((d) => d.open) && document.getElementById('cpVotersToggleAll').textContent === '모두 접기'`), "모두 펼치기");
    await ext.ev(`document.getElementById('cpVotersToggleAll').click(); 1`);
    ok(await ext.until(`[...document.querySelectorAll('.cp-voter-group')].every((d) => !d.open) && document.getElementById('cpVotersToggleAll').textContent === '모두 펼치기'`), "모두 접기");
    ok(await ext.ev(`document.getElementById('cpShowTransparent').parentElement.textContent.trim() === '투명 닉네임 보기'`), "문구: '투명 닉네임 보기'");
    await ext.ev(`[...document.querySelectorAll('.cp-voter-group summary')].forEach((s) => s.click()); 1`);
    await wait(100);
    const voters = await ext.ev(`document.getElementById('cpVoters').textContent`);
    ok(/가짜하나/.test(voters) && /숨은이름투명/.test(voters), "펼치면: 투명 닉네임은 기본으로 실제 이름 + '투명' 표시");
    ok(await ext.ev(`!!document.querySelector('.cp-voter-group li img.cp-badge[src*="badge.png"]')`), "닉네임 앞에 배지");
    // 접기: 다시 그려도(표가 들어와도) 접힌 채로 남는다.
    await ext.ev(`document.querySelector('.cp-voter-group[data-index="1"] summary').click(); 1`);
    await sock([msg("u5", "!투표 1", "가짜다섯")]);
    await ext.until(`document.getElementById('cpTotal').textContent.startsWith('참여 4명')`);
    ok(await ext.ev(`!document.querySelector('.cp-voter-group[data-index="1"]').open && document.querySelector('.cp-voter-group[data-index="0"]').open`), "접은 항목은 새 표가 들어와도 접힌 채(예전엔 다시 펼쳐졌다)");
    await ext.ev(`document.querySelector('.cp-voter-group[data-index="1"] summary').click(); 1`); // 접어 둔 '피자'를 다시 펼친다
    await wait(100);
    await ext.ev(`(() => { const c = document.getElementById('cpShowTransparent'); c.click(); return 1; })()`);
    ok(await ext.until(`/투명 닉네임 1/.test(document.getElementById('cpVoters').textContent) && !/숨은이름/.test(document.getElementById('cpVoters').textContent)`), "끄면 사람별 번호로");
    ok(await ext.ev(`chrome.storage.local.get('cheeseChatPollShowTransparentNames').then((d) => d.cheeseChatPollShowTransparentNames === false)`), "투명 닉네임 보기 설정을 기억한다");
    await ext.ev(`document.getElementById('cpShowTransparent').click(); 1`);
    ok(await live.ev(`!/숨은이름/.test(document.querySelector('.cheese-chat-poll-card').textContent)`), "채팅창 카드에는 투표자 이름이 없다");
    ok(await live.until(`document.querySelector('.cheese-chat-poll-card .cheese-chat-poll-meta').textContent.includes('참여 4명')`), "채팅창 카드도 같이 바뀐다");
    // 막대는 다시 만들지 않고 폭만 바뀐다(부드럽게).
    const sameFill = await live.ev(`(() => { window.__fill = document.querySelector('.cheese-chat-poll-fill'); return 1; })()`);
    await sock([msg("u6", "!투표 3", "가짜여섯")]);
    await live.until(`document.querySelector('.cheese-chat-poll-card .cheese-chat-poll-meta').textContent.includes('참여 5명')`);
    ok(sameFill && (await live.ev(`window.__fill === document.querySelector('.cheese-chat-poll-fill') && getComputedStyle(window.__fill).transitionProperty.includes('width')`)), "채팅창 카드 막대는 같은 요소의 폭만 바뀐다(부드러운 전환)");
    // 채팅이 흘러도 카드·버튼이 움직이지 않는다: 위로 밀려 잘린 채팅 줄이 머리줄 높이에 걸쳐도.
    const pos0 = await live.ev(`({ card: document.querySelector('.cheese-chat-poll-card').style.top, btn: document.querySelector('.cheese-chat-poll-button').style.top })`);
    await live.ev(`(() => { const list = document.querySelector('._list_x'); for (let i = 0; i < 30; i++) { const row = document.createElement('div'); row.style.cssText = 'height:40px'; row.innerHTML = '<button type="button">닉' + i + '</button> 채팅'; list.prepend(row); } list.scrollTop = 0; const first = list.firstElementChild; first.style.marginTop = '-900px'; return 1; })()`);
    await wait(1300);
    const pos1 = await live.ev(`({ card: document.querySelector('.cheese-chat-poll-card').style.top, btn: document.querySelector('.cheese-chat-poll-button').style.top })`);
    ok(pos0.card === pos1.card && pos0.btn === pos1.btn, `잘린 채팅 줄이 머리줄 높이에 걸쳐도 카드·버튼이 그대로(${JSON.stringify(pos0)} → ${JSON.stringify(pos1)})`);
    // 고정 메시지·미션처럼 목록 위쪽에 떠 있는 요소가 있으면 카드는 그 아래로.
    await live.ev(`(() => { const aside = document.querySelector('aside#aside-chatting'); const list = document.querySelector('._list_x'); const r = list.getBoundingClientRect(), a = aside.getBoundingClientRect(); const pin = document.createElement('div'); pin.className = '_fixed_notice_x'; pin.style.cssText = 'position:absolute;left:8px;right:8px;height:56px;background:#eee;z-index:40;top:' + (r.top - a.top) + 'px'; pin.innerHTML = '<button type="button">고정 메시지</button>'; aside.append(pin); return 1; })()`);
    ok(await live.until(`(() => { const c = document.querySelector('.cheese-chat-poll-card').getBoundingClientRect(); const p = document.querySelector('._fixed_notice_x').getBoundingClientRect(); return c.top >= p.bottom; })()`, 3000), "고정 메시지처럼 목록 위쪽에 떠 있는 요소가 있으면 카드는 그 아래에");
    await live.ev(`document.querySelector('._fixed_notice_x').remove(); 1`);
    ok(await live.until(`document.querySelector('.cheese-chat-poll-card').style.top === ${JSON.stringify(pos1.card)}`, 3000), "그 요소가 사라지면 원래 자리로");
    // 채팅창 카드 결과 가리기·숨기기(조작 창 '보기 설정')
    await ext.ev(`document.querySelector('[data-hide-target="card"]').click(); 1`);
    ok(await live.until(`[...document.querySelectorAll('.cheese-chat-poll-num')].every((n) => n.textContent === '?명 · ?%') && [...document.querySelectorAll('.cheese-chat-poll-fill')].every((n) => n.style.width === '0%')`, 3000), "채팅창 카드 결과 가리기: '?명 · ?%', 막대 채우지 않음");
    await ext.ev(`document.querySelector('[data-hide-target="card"]').click(); 1`);
    await ext.ev(`document.querySelector('[data-card-show="off"]').click(); 1`);
    ok(await live.until(`!document.querySelector('.cheese-chat-poll-card')`, 3000), "채팅창 카드 숨기기");
    await ext.ev(`document.querySelector('[data-card-show="on"]').click(); 1`);
    ok(await live.until(`!!document.querySelector('.cheese-chat-poll-card')`, 3000), "다시 보이기");
    // 조작 창 결과 가리기
    await ext.ev(`document.querySelector('[data-hide-target="control"]').click(); 1`);
    ok(await ext.until(`[...document.querySelectorAll('.cp-bar-num')].every((n) => n.textContent === '?명 · ?%') && document.getElementById('cpVotersSection').hidden && /참여 \\d+명|참여 [0-9]+명/.test(document.getElementById('cpTotal').textContent)`), "조작 창 결과 가리기: '?명 · ?%', 투표자 숨김, 전체 참여자 수는 보임");
    await ext.ev(`document.querySelector('[data-hide-target="control"]').click(); 1`);
    ok(await ext.until(`!document.getElementById('cpVotersSection').hidden`), "다시 누르면 보인다");

    // OBS 창
    const obs = await attach();
    await call("Page.navigate", { url: `chrome-extension://${extId}/chatPoll.html?tab=${tabId}&view=obs` }, obs.s);
    ok(await obs.until(`document.querySelectorAll('.cp-obs-row').length === 3 && document.querySelector('.cp-obs-title').textContent === '가짜 저녁 메뉴'`), "OBS 창: 막대형");
    ok(await obs.ev(`!/숨은이름|가짜하나/.test(document.body.textContent)`), "OBS 창은 기본으로 투표자 이름을 보이지 않는다");
    // OBS 머리: 참여자 수는 제목 바로 옆(예전엔 한 줄 가운데에 떠 있었다).
    const head = await obs.ev(`(() => { const t = document.querySelector('.cp-obs-top .cp-obs-title').getBoundingClientRect(); const c = document.querySelector('.cp-obs-top .cp-obs-count').getBoundingClientRect(); const m = document.querySelector('.cp-obs-top .cp-obs-time').getBoundingClientRect(); return { gap: Math.round(c.left - t.right), timeRight: Math.round(innerWidth - m.right) }; })()`);
    ok(head.gap >= 4 && head.gap <= 16 && head.timeRight < 60, `OBS 막대형: 참여자 수는 제목 옆, 남은 시간은 오른쪽(${JSON.stringify(head)})`);
    await ext.ev(`document.querySelector('[data-obs-voters="recent"]').click(); 1`);
    ok(await obs.until(`/가짜하나/.test(document.body.textContent) && /투명 닉네임 1/.test(document.body.textContent) && !/숨은이름/.test(document.body.textContent)`), "OBS 투표자 최근 6명: 투명 닉네임은 OBS 에서 늘 번호");
    // 최근 6명 / 모두
    await sock(Array.from({ length: 9 }, (_, i) => msg(`m${i}`, "!투표 1", `가짜많이${i}`)));
    ok(await obs.until(`document.querySelector('.cp-obs-row .cp-obs-voters').querySelectorAll(':scope > span:not(.is-more)').length === 6 && /외 [0-9]+명/.test(document.querySelector('.cp-obs-row .cp-obs-voters').textContent)`), "최근 6명: 6명 + '외 N명'");
    await ext.ev(`document.querySelector('[data-obs-voters="all"]').click(); 1`);
    ok(await obs.until(`document.querySelector('.cp-obs-row .cp-obs-voters').querySelectorAll(':scope > span:not(.is-more)').length >= 10 && !/외 [0-9]+명/.test(document.querySelector('.cp-obs-row .cp-obs-voters').textContent)`), "모두: 그 항목 투표자를 전부");
    ok(await ext.ev(`chrome.storage.local.get('cheeseChatPollObsVoters').then((d) => d.cheeseChatPollObsVoters === 'all')`), "투표자 보기 방식을 기억한다(off|recent|all)");
    // 결과 가리기(OBS): 막대 틀은 남기고 채우지 않으며 수치는 ?, 투표자는 숨긴다.
    await ext.ev(`document.querySelector('[data-hide-target="obs"]').click(); 1`);
    ok(await obs.until(`document.body.dataset.obsHide === '1' && getComputedStyle(document.querySelector('.cp-obs-track')).display !== 'none' && document.querySelector('.cp-obs-fill').style.width === '0%' && [...document.querySelectorAll('.cp-obs-num')].every((n) => n.textContent === '?% · ?명') && getComputedStyle(document.querySelector('.cp-obs-voters')).display === 'none' && /치킨/.test(document.body.textContent)`), "OBS 결과 가리기: 막대 틀은 남기고 채우지 않음, '?% · ?명', 투표자 숨김");
    await ext.ev(`document.querySelector('[data-hide-target="obs"]').click(); 1`);
    // 밝은 카드
    await ext.ev(`document.querySelector('[data-obs-bg="light"]').click(); 1`);
    ok(await obs.until(`document.body.dataset.obsBg === 'light' && getComputedStyle(document.querySelector('.cp-obs-card')).backgroundColor === 'rgb(255, 255, 255)'`), "OBS 배경: 밝은 카드");
    await ext.ev(`document.querySelector('[data-obs-bg="dark"]').click(); 1`);
    ok(await obs.ev(`!!document.querySelector('.cp-obs-voters img.cp-badge')`), "OBS 투표자에도 배지");
    await ext.ev(`document.querySelector('[data-obs-transparent="on"]').click(); 1`);
    ok(await obs.until(`/숨은이름/.test(document.body.textContent)`), "OBS '투명 닉네임 보기'를 켜면 실제 이름");
    await ext.ev(`document.querySelector('[data-obs-transparent="off"]').click(); 1`);
    ok(await obs.until(`!/숨은이름/.test(document.body.textContent) && /투명 닉네임 1/.test(document.body.textContent)`), "끄면(기본) 번호");
    const obsColors = await obs.ev(`[...document.querySelectorAll('.cp-obs-row')].map((r) => r.style.getPropertyValue('--poll-color'))`);
    ok(new Set(obsColors).size === 3, `막대 색이 항목마다 다르다(${obsColors.join(",")})`);
    await ext.ev(`document.querySelector('[data-obs-voters="off"]').click(); 1`);
    // 결과 가리기면 띠도 똑같이 나누고 비율을 숨긴다(아래 띠 시험 뒤에 확인).
    await ext.ev(`document.querySelector('[data-obs-bg="chroma"]').click(); document.querySelector('[data-obs-layout="strip"]').click(); 1`);
    ok(await obs.until(`document.body.dataset.obsBg === 'chroma' && getComputedStyle(document.body).backgroundColor === 'rgb(0, 177, 64)' && document.querySelectorAll('.cp-obs-seg:not(.is-empty)').length === 3`), "조작 창에서 고른 크로마키·띠를 OBS 창이 바로 따른다");
    const strip = await obs.ev(`({ labels: [...document.querySelectorAll('.cp-obs-seg-label')].map((n) => n.textContent), pcts: [...document.querySelectorAll('.cp-obs-pct')].map((n) => n.textContent), colors: [...document.querySelectorAll('.cp-obs-seg')].map((n) => getComputedStyle(n).backgroundColor), wave: getComputedStyle(document.querySelector('.cp-obs-seg:not(.is-last)'), '::after').animationName })`);
    ok(strip.labels.join(",") === "치킨,피자,떡볶이" && strip.pcts.every((p) => /^\d+%$/.test(p)), `띠: 명령어 없이 항목 이름, 비율은 띠 아래(${strip.labels.join(",")} / ${strip.pcts.join(",")})`);
    ok(strip.wave === "cp-obs-wave", "칸 경계는 움직이는 물결");
    await ext.ev(`document.querySelector('[data-hide-target="obs"]').click(); 1`);
    ok(await obs.until(`(() => { const b = [...document.querySelectorAll('.cp-obs-seg')].map((n) => n.style.flexBasis); return b.every((x) => x === b[0]) && [...document.querySelectorAll('.cp-obs-pct')].every((n) => n.textContent === '?%'); })()`), "결과 가리기면 띠도 똑같이 나누고 비율은 '?%'");
    await ext.ev(`document.querySelector('[data-hide-target="obs"]').click(); 1`);
    ok(strip.colors.every((c) => { const [r, g, b] = c.match(/\d+/g).map(Number); return !(g > r + 40 && g > b + 40); }), `크로마키에서는 초록 계열 색을 쓰지 않는다(${strip.colors.join(" ")})`);
    ok(await obs.ev(`document.documentElement.scrollWidth <= innerWidth && getComputedStyle(document.documentElement).overflowY === 'hidden'`), "OBS 창에는 스크롤 막대 자리가 없다");

    // 종료
    ok(await ext.ev(`['ok', 'warn', 'danger'].includes(document.getElementById('cpTime').dataset.tone)`), "조작 창 남은 시간에 색 단계");
    // 테마: 기본은 치지직을 따라가고, 버튼으로 라이트 → 다크 → 자동.
    await live.ev(`document.documentElement.classList.add('theme_dark'); 1`);
    ok(await ext.until(`document.documentElement.dataset.theme === 'dark'`, 3000), "치지직을 다크로 바꾸면 표가 없어도 조작 창이 바로 다크(자동)");
    ok(await ext.ev(`(() => { const b = document.getElementById('cpTheme'); return !b.hasAttribute('title') && /치지직 따라가기/.test(b.dataset.tip); })()`), "테마 버튼 말풍선은 직접 그린 것(title 없음)");
    await sock([msg("u7", "!투표 1", "가짜일곱")]);
    await ext.ev(`document.getElementById('cpTheme').click(); 1`);
    ok(await ext.until(`document.documentElement.dataset.theme === 'light' && document.getElementById('cpTheme').dataset.themeMode === 'light'`), "테마 버튼: 라이트로 고정");
    await ext.ev(`document.getElementById('cpTheme').click(); document.getElementById('cpTheme').click(); 1`);
    ok(await ext.until(`document.getElementById('cpTheme').dataset.themeMode === 'auto' && document.documentElement.dataset.theme === 'dark'`), "다시 누르면 다크 → 자동(치지직 따라가기)");
    await live.ev(`document.documentElement.classList.remove('theme_dark'); 1`);

    await ext.ev(`document.getElementById('cpStop').click(); 1`);
    ok(await ext.until(`document.getElementById('cpTime').textContent === '종료' && !document.getElementById('cpEndedActions').hidden`), "지금 종료 → 결과");
    const totalAtEnd = await ext.ev(`document.getElementById('cpTotal').textContent.split(' · ')[0]`);
    await sock([msg("u9", "!투표 1", "늦은이")]);
    await wait(500);
    ok((await ext.ev(`document.getElementById('cpTotal').textContent.split(' · ')[0]`)) === totalAtEnd, `종료 뒤 채팅은 세지 않는다(${totalAtEnd})`);
    ok(await live.until(`document.querySelector('.cheese-chat-poll-card').classList.contains('is-ended')`), "채팅창 카드도 종료 표시");
    await ext.ev(`document.getElementById('cpAgain').click(); 1`);
    ok(await ext.until(`document.getElementById('cpTotal').textContent.startsWith('참여 0명') && document.getElementById('cpRunningActions').hidden === false`), "같은 투표 다시: 같은 항목으로 새로 시작");
    await ext.ev(`document.getElementById('cpStop').click(); 1`);
    // '제한 없음' 투표는 연장 버튼을 숨기고 '지금 종료'만 남긴다.
    await ext.until(`!document.getElementById('cpEndedActions').hidden`);
    await ext.ev(`document.getElementById('cpNew').click(); 1`);
    await ext.until(`!document.getElementById('cpForm').hidden`);
    await ext.ev(`document.querySelector('[data-duration="0"]').click(); document.getElementById('cpStart').click(); 1`);
    ok(await ext.until(`document.getElementById('cpTime').textContent === '제한 없음' && !document.getElementById('cpRunningActions').hidden`), "'제한 없음' 투표 시작");
    ok(await ext.ev(`[...document.querySelectorAll('#cpRunningActions [data-extend]')].every((b) => b.hidden && b.getBoundingClientRect().width === 0) && document.getElementById('cpStop').getBoundingClientRect().width > 0`), "'제한 없음' 투표는 연장 버튼을 숨기고 '지금 종료'만");
    await ext.ev(`document.getElementById('cpStop').click(); 1`);
    await ext.until(`!document.getElementById('cpEndedActions').hidden`);

    // 조작 창을 닫으면(투표가 끝났거나 없을 때) 채팅창 위 직접 그린 팝업으로 OBS 창·채팅창 카드를 함께 닫을지 묻는다.
    const controlUrl = `chrome-extension://${extId}/chatPoll.html?tab=${tabId}`;
    const obsTabs = () => ext.ev(`chrome.tabs.query({}).then((tabs) => tabs.filter((t) => (t.url || '').includes('chatPoll.html?tab=${tabId}&view=obs')).length)`);
    const closeControl = async () => {
      await call("Page.navigate", { url: "about:blank" }, ext.s);
      await wait(1500);
    };
    const openControl = async () => {
      await call("Page.navigate", { url: controlUrl }, ext.s);
      await ext.until("!!window.__cheeseChatPollPage");
      await wait(600);
    };
    ok((await obsTabs()) > 0 && (await live.ev(`!!document.querySelector('.cheese-chat-poll-card')`)), "닫기 전: OBS 창과 끝난 투표 카드가 있다");
    await closeControl();
    ok(await live.until(`!!document.querySelector('.cheese-chat-poll-prompt') && /OBS 결과 창과 채팅창 카드를/.test(document.querySelector('.cheese-chat-poll-prompt').textContent)`, 4000), "끝난 투표에서 조작 창을 닫으면 채팅창 위에 묻는 팝업");
    ok(await live.ev(`['모두 닫기', '그대로 두기', '다음부터 묻지 않고 모두 닫기'].every((t) => [...document.querySelectorAll('.cheese-chat-poll-prompt button')].some((b) => b.textContent === t))`), "팝업 버튼: 모두 닫기 · 그대로 두기 · 다음부터 묻지 않고 모두 닫기");
    await live.ev(`document.querySelector('[data-close-choice="all"]').click(); 1`);
    ok(await live.until(`!document.querySelector('.cheese-chat-poll-prompt') && !document.querySelector('.cheese-chat-poll-card')`, 3000), "모두 닫기: 채팅창 카드를 걷는다");
    await openControl();
    ok(await ext.until(`chrome.tabs.query({}).then((tabs) => !tabs.some((t) => (t.url || '').includes('chatPoll.html?tab=${tabId}&view=obs')))`, 3000), "모두 닫기: OBS 결과 창도 닫는다");
    // 진행 중이면 닫아도 그대로
    await ext.ev(`chrome.tabs.sendMessage(${tabId}, { type: 'chatPoll:cmd', cmd: 'start', def: { title: '가짜 진행', options: [{ label: '가' }, { label: '나' }] } }).then(() => 1)`);
    await live.until(`!!document.querySelector('.cheese-chat-poll-card')`);
    await closeControl();
    ok(await live.ev(`!document.querySelector('.cheese-chat-poll-prompt') && !!document.querySelector('.cheese-chat-poll-card')`), "진행 중이면 조작 창을 닫아도 묻지 않고 카드를 그대로 둔다");
    // 다음부터 묻지 않고 모두 닫기
    await openControl();
    await ext.ev(`chrome.tabs.sendMessage(${tabId}, { type: 'chatPoll:cmd', cmd: 'stop' }).then(() => 1)`);
    await closeControl();
    ok(await live.until(`!!document.querySelector('.cheese-chat-poll-prompt') && /채팅창 카드를 함께/.test(document.querySelector('.cheese-chat-poll-prompt').textContent)`, 4000), "OBS 창이 없으면 채팅창 카드만 묻는다");
    await live.ev(`document.querySelector('[data-close-choice="always"]').click(); 1`);
    ok(await live.until(`!document.querySelector('.cheese-chat-poll-card')`, 3000), "다음부터 묻지 않고 모두 닫기: 지금도 닫는다");
    await openControl();
    ok(await ext.ev(`chrome.storage.local.get('cheeseChatPollCloseMode').then((d) => d.cheeseChatPollCloseMode === 'close')`) && (await ext.ev(`document.querySelector('[data-close-mode="close"]').getAttribute('aria-pressed') === 'true'`)), "그 선택을 기억하고 조작 창 보기 설정에도 보인다");
    await ext.ev(`chrome.tabs.sendMessage(${tabId}, { type: 'chatPoll:cmd', cmd: 'start', def: { title: '가짜 둘째', options: [{ label: '가' }, { label: '나' }] } }).then(() => chrome.tabs.sendMessage(${tabId}, { type: 'chatPoll:cmd', cmd: 'stop' })).then(() => 1)`);
    await live.until(`!!document.querySelector('.cheese-chat-poll-card')`);
    await closeControl();
    ok(await live.until(`!document.querySelector('.cheese-chat-poll-card') && !document.querySelector('.cheese-chat-poll-prompt')`, 3000), "묻지 않고 모두 닫기면 팝업 없이 바로 닫는다");
    await openControl();
    await ext.ev(`document.querySelector('[data-close-mode="ask"]').click(); 1`);
    ok(await ext.until(`chrome.storage.local.get('cheeseChatPollCloseMode').then((d) => d.cheeseChatPollCloseMode === 'ask')`), "보기 설정에서 다시 '항상 물어보기'로");
    // '창 닫기' 버튼: 조작 창 안에서 묻는다(X 로 닫을 때만 채팅창 위에서 묻는다).
    const endedPoll = () => ext.ev(`chrome.tabs.sendMessage(${tabId}, { type: 'chatPoll:cmd', cmd: 'start', def: { title: '가짜 닫기', options: [{ label: '가' }, { label: '나' }] } }).then(() => chrome.tabs.sendMessage(${tabId}, { type: 'chatPoll:cmd', cmd: 'stop' })).then(() => 1)`);
    await endedPoll();
    await live.until(`!!document.querySelector('.cheese-chat-poll-card')`);
    await call("Page.navigate", { url: "about:blank" }, ext.s); // 연결된 조작 창을 하나만 남긴다
    await wait(1500);
    await live.ev(`document.querySelector('[data-close-choice="keep"]')?.click(); 1`);
    const ctrl2 = await attach();
    await call("Page.navigate", { url: controlUrl }, ctrl2.s);
    await ctrl2.until("!!window.__cheeseChatPollPage");
    await wait(600);
    await ctrl2.ev(`document.getElementById('cpCloseWindow').click(); 1`);
    ok(await ctrl2.until(`!document.getElementById('cpCloseModal').hidden && /채팅창 카드를 함께/.test(document.getElementById('cpCloseModalText').textContent)`), "'창 닫기'를 누르면 조작 창 안에서 묻는다");
    await ctrl2.ev(`document.querySelector('[data-close-window-choice="cancel"]').click(); 1`);
    ok(await ctrl2.until(`document.getElementById('cpCloseModal').hidden`), "닫지 않기: 창이 그대로");
    await ctrl2.ev(`document.getElementById('cpCloseWindow').click(); 1`);
    await ctrl2.until(`!document.getElementById('cpCloseModal').hidden`);
    await ctrl2.ev(`document.querySelector('[data-close-window-choice="keep"]').click(); 1`).catch(() => {});
    await wait(1800);
    ok(await live.ev(`!!document.querySelector('.cheese-chat-poll-card') && !document.querySelector('.cheese-chat-poll-prompt')`), "그대로 두기: 카드는 남고, 채팅창 위에서 다시 묻지 않는다");
    const ctrl3 = await attach();
    await call("Page.navigate", { url: controlUrl }, ctrl3.s);
    await ctrl3.until("!!window.__cheeseChatPollPage");
    await wait(600);
    await ctrl3.ev(`document.getElementById('cpCloseWindow').click(); 1`);
    await ctrl3.until(`!document.getElementById('cpCloseModal').hidden`);
    await ctrl3.ev(`document.querySelector('[data-close-window-choice="all"]').click(); 1`).catch(() => {});
    ok(await live.until(`!document.querySelector('.cheese-chat-poll-card') && !document.querySelector('.cheese-chat-poll-prompt')`, 4000), "모두 닫기: 카드를 걷고 채팅창 위에서 다시 묻지 않는다");
    await openControl();

    // 남의 방송: 버튼도 카드도 없고, 명령도 거절한다.
    myId = OTHER;
    await call("Page.navigate", { url: `https://chzzk.naver.com/live/${MY}?x=1` }, live.s);
    await wait(2500);
    ok(await live.ev(`!document.querySelector('.cheese-chat-poll-button') && !document.querySelector('.cheese-chat-poll-card')`), "로그인 계정 채널과 라이브 채널이 다르면 버튼·카드가 없다");
    ok(await live.ev(`!document.documentElement.hasAttribute('data-cheese-chat-poll-eligible')`), "남의 방송이면 채팅 메뉴 줄 표시도 없다");
    const denied = await ext.ev(`chrome.tabs.sendMessage(${tabId}, { type: 'chatPoll:cmd', cmd: 'start', def: { options: [{ label: 'a' }, { label: 'b' }] } }).catch((e) => ({ error: String(e) }))`);
    ok(denied && denied.ok === false, `남의 방송에서는 시작 명령을 거절한다(${JSON.stringify(denied).slice(0, 80)})`);

    // 기능을 끄면 내 방송이어도 없다.
    myId = MY;
    await ext.ev(`chrome.storage.local.set({ cheeseFeatureHidden: { chatPoll: false } }).then(() => 1)`);
    await call("Page.navigate", { url: `https://chzzk.naver.com/live/${MY}` }, live.s);
    await wait(2500);
    ok(await live.ev(`!document.querySelector('.cheese-chat-poll-button')`), "설정에서 끄면 버튼이 없다");
    ok(await live.ev(`document.documentElement.hasAttribute('data-cheese-chat-poll-eligible')`), "꺼 두어도 내 방송이면 채팅 메뉴 줄 표시는 남는다(메뉴에서 켤 수 있게)");

    // 채팅 더보기 메뉴의 '채팅 투표' 줄(content.js 코드를 잘라 가짜 메뉴에 싣는다)
    const contentSrc = read("src/content.js");
    const block = contentSrc.slice(contentSrc.indexOf("  // ── 채팅 더보기 메뉴의 '채팅 투표' 줄"), contentSrc.indexOf("  // ── 채팅 더보기 메뉴의 '채팅창 설정' 줄"));
    ok(/placeChatPollMenuRow\(popup, row\)/.test(contentSrc) && /placeChatPollMenuRow\(popup, template\)/.test(contentSrc), "채팅 메뉴를 그리는 두 경로 모두에서 줄을 넣는다");
    const menu = await attach();
    await call("Page.navigate", { url: "about:blank" }, menu.s);
    await wait(200);
    const row = await menu.ev(`(() => {
      document.body.innerHTML = '<div id="menu"><div class="_wrapper_x" id="tpl"><div class="_button_x _is_static_x"><div class="_contents_x"><svg></svg><span>채팅 사이즈</span></div><div class="_value_x"><strong>100%</strong></div></div></div><div class="_wrapper_x" data-cheese-badge-chat-row><div class="_button_x"><div class="_contents_x"><svg></svg><span>배지 채팅</span></div><div class="_value_x"><strong>켜짐</strong></div></div></div></div>';
      const IS_TOP_FRAME = true;
      const featureFlags = { chatPoll: false };
      const calls = [];
      const setChatFeatureFromMenu = async (key, value) => { calls.push([key, value]); featureFlags[key] = value; };
      const CHAT_SCALE_ROW_ATTR = 'data-cheese-chat-scale-row', CHAT_HL_ROW_ATTR = 'data-cheese-chat-hl-row', BADGE_CHAT_ROW_ATTR = 'data-cheese-badge-chat-row', CHAT_LAYOUT_ROW_ATTR = 'data-cheese-chat-layout-row', CHAT_FLYOUT_ROW_ATTR = 'data-cheese-flyout';
      ${block}
      const popup = document.getElementById('menu'), tpl = document.getElementById('tpl');
      placeChatPollMenuRow(popup, tpl);
      const before = !!popup.querySelector('[data-cheese-chat-poll-row]');
      document.documentElement.setAttribute('data-cheese-chat-poll-eligible', '');
      placeChatPollMenuRow(popup, tpl);
      const r = popup.querySelector('[data-cheese-chat-poll-row]');
      const off = r.textContent.replace(/\s+/g, ' ').trim();
      const afterBadge = r.previousElementSibling?.hasAttribute('data-cheese-badge-chat-row');
      r.querySelector('[role="switch"]').click();
      return { before, off, afterBadge, on: r.querySelector('strong').textContent, checked: r.querySelector('[role="switch"]').getAttribute('aria-checked'), calls, notStatic: !r.querySelector('[class*="_is_static_"]') };
    })()`);
    ok(!row.before, "내 방송 표시가 없으면 채팅 메뉴에 '채팅 투표' 줄이 없다");
    ok(row.off === "채팅 투표꺼짐" || row.off === "채팅 투표 꺼짐", `내 방송이면 '채팅 투표 · 꺼짐' 줄(${row.off})`);
    ok(row.afterBadge && row.notStatic, "줄은 배지 채팅 줄 뒤, 눌러지는 줄");
    ok(row.on === "켜짐" && row.checked === "true" && JSON.stringify(row.calls) === JSON.stringify([["chatPoll", true]]), `누르면 켜짐 — 설정 화면 스위치와 같은 값을 바꾼다(${JSON.stringify(row.calls)})`);
  } catch (error) {
    console.log("  FAIL 예외", error.message);
    failed += 1;
  } finally {
    cleanup();
    console.log(failed ? `\n${failed} FAIL` : "\nALL PASS");
    process.exit(failed ? 1 : 0);
  }
})();

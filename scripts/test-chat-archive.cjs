// 내 채팅 보관함(chatArchive.html): 채팅 리캡 기록을 채널 목록 + 시간순 목록으로 보고, 별표·다시보기 시점 이동·
// 텍스트/CSV 내보내기·PNG 저장을 한다. 실제 확장을 헤드리스로 싣고 지어낸 기록·치지직 응답으로 확인한다.
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
let failed = 0;
const ok = (c, l) => {
  console.log((c ? "  PASS " : "  FAIL ") + l);
  if (!c) failed += 1;
};

// ── 정적: 진입점·패키지·백업 ──
const manifest = JSON.parse(read("manifest.json"));
const war = manifest.web_accessible_resources.flatMap((w) => w.resources);
ok(["chatArchive.html", "src/chatArchive.js", "src/chatArchive.css"].every((f) => war.includes(f)), "치지직 페이지에서 열 수 있게 web_accessible_resources 에 넣는다");
ok(["scripts/build-chrome-package.sh", "scripts/build-firefox-package.sh"].every((p) => read(p).includes('copy_path "chatArchive.html"')), "두 패키지 빌드에 페이지를 넣는다");
ok(/"cheeseChatArchiveStars"/.test(read("src/settings.js").match(/SETTINGS_FULL_DATA_KEYS = new Set\(\[[\s\S]*?\]\);/)[0]), "별표는 사용자가 모은 데이터라 전체 백업에 넣는다");
const content = read("src/content.js");
ok(/data-recap-archive/.test(content) && /data-recap-search-archive/.test(content) && /function openChatArchivePage\(/.test(content), "프로필 팝업 '내 채팅 기록'과 검색 창에서 보관함을 연다(그 채널을 골라 둔 채로)");
ok(/id="openChatArchive"[\s\S]{0,120}data-new-feature[\s\S]{0,40}data-settings-search-aliases/.test(read("settings.html")), "설정에 NEW 배지·검색어를 단 보관함 열기 버튼");
ok(/id="crcArchive"/.test(read("chatRecap.html")) && /\$\("crcArchive"\)/.test(read("src/chatRecap.js")), "채팅 리캡 머리글에서 보관함을 연다");

// ── 헤드리스 ──
const ACC = "ab".repeat(16);
const C1 = "11".repeat(16);
const C2 = "22".repeat(16);
const C3 = "33".repeat(16);
const at = (y, mo, d, h, mi) => new Date(y, mo - 1, d, h, mi, 0).getTime();
const T_VOD = at(2026, 11, 10, 21, 30);
const items = {
  [`chatRecap:${ACC}:${C1}:2026-11`]: [
    { t: at(2026, 11, 10, 21, 5), m: "안녕하세요 {:d_sub:}" },
    { t: T_VOD, m: "오늘 방송 굿 {:d_1:}" },
    { t: at(2026, 11, 12, 20, 0), m: "", d: { kind: "DONATION", type: "CHAT", amount: 10000 } },
  ],
  [`chatRecap:${ACC}:${C1}:2026-10`]: [{ t: at(2026, 10, 3, 19, 0), m: "첫 채팅, \"따옴표\"" }],
  [`chatRecap:${ACC}:${C2}:2026-11`]: [{ t: at(2026, 11, 14, 22, 0), m: "두 번째 채널" }],
  [`chatRecap:${ACC}:${C3}:2026-09`]: [{ t: at(2026, 9, 1, 18, 0), m: "오래된 채널" }],
};
const seed = {
  [`chatRecapCatalog:${ACC}`]: { complete: true, channels: { [C1]: ["2026-10", "2026-11"], [C2]: ["2026-11"], [C3]: ["2026-09"] } },
  chatRecapEmojis: { [ACC]: { d_1: "https://ssl.pstatic.net/static/nng/glive/icon/fake.png" } },
  // 예전에 구독이 끊겨 잠긴 것으로 저장된 이모티콘. 지금은 다시 구독 중이다(내 이모티콘 팩에 열려 있다).
  chatRecapLockedEmojis: { [ACC]: { d_sub: C1 } },
};
for (const [k, v] of Object.entries(items)) seed[k] = { items: v };
// 다시보기: 방송 시작 = 채팅 30분 전, 길이 2시간, 올린 시각 = 끝 + 10분.
const OPEN = T_VOD - 1800 * 1000;
const kst = (ms) => new Date(ms + 9 * 3600 * 1000).toISOString().slice(0, 19).replace("T", " ");
const THUMB = "https://video-phinf.pstatic.net/fake/thumb.jpg";
const REPLAYS = [
  { videoNo: 9002, videoTitle: "가짜 다시보기 둘", thumbnailImageUrl: THUMB, publishDateAt: at(2026, 11, 12, 23, 0), duration: 3600 },
  { videoNo: 9001, videoTitle: "가짜 다시보기 하나", thumbnailImageUrl: THUMB, publishDateAt: OPEN + 7200 * 1000 + 600 * 1000, duration: 7200 },
  { videoNo: 9000, videoTitle: "가짜 다시보기 영", thumbnailImageUrl: THUMB, publishDateAt: at(2026, 11, 1, 0, 0), duration: 3600 },
];

const CHROME = process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const prof = fs.mkdtempSync(path.join(os.tmpdir(), "cheese-archive-"));
const b = spawn(CHROME, ["--headless=new", "--remote-debugging-pipe", "--enable-unsafe-extension-debugging", `--user-data-dir=${prof}`, "--no-first-run"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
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
    const { targetId } = await call("Target.createTarget", { url: "about:blank" });
    const { sessionId: s } = await call("Target.attachToTarget", { targetId, flatten: true });
    const ev = async (expression) => {
      const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, s);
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
    let replayListCalls = 0;
    let emojiFetches = 0;
    let purchaseCalls = 0;
    const chatVideos = new Set(); // 채팅을 읽은 다시보기 번호
    await call("Fetch.enable", { patterns: [{ urlPattern: "*comm-api.game.naver.com/*" }, { urlPattern: "*api.chzzk.naver.com/*" }, { urlPattern: "*pstatic.net/*" }] }, s);
    listeners.push((m) => {
      if (m.sessionId !== s || m.method !== "Fetch.requestPaused") return;
      const u = m.params.request.url;
      const chatMatch = u.match(/videos\/(\d+)\/chats/);
      if (chatMatch) chatVideos.add(chatMatch[1]);
      let body = { code: 200, content: {} };
      let status = 200;
      if (/getUserStatus/.test(u)) body = { code: 200, content: { userIdHash: ACC, nickname: "가짜시청자" } };
      else if (/purchase\/history/.test(u)) {
        purchaseCalls += 1;
        const nov = /searchYear=2026/.test(u) && /searchMonth=11(&|$)/.test(u);
        body = { code: 200, content: { totalPages: 1, data: nov ? [
          { channelId: C1, purchaseDate: "2026-11-13 10:00:00", donationType: "CHAT", payAmount: 2000, donationText: "하나에게 후원" },
          { channelId: C2, purchaseDate: "2026-11-13 11:00:00", donationType: "CHAT", payAmount: 3000, donationText: "둘에게 후원" },
        ] : [] } };
      } else if (/gift\/subscription/.test(u)) body = { code: 200, content: { totalPages: 1, data: [] } };
      else if (/\/emoji-packs/.test(u)) body = { code: 200, content: { emojiPacks: [], cheatKeyEmojiPacks: [], subscriptionEmojiPacks: [{ channelId: C1, emojiPackLocked: false, emojiTier2Locked: true, tier1Emojis: [{ emojiId: "d_sub", imageUrl: `https://nng-phinf.pstatic.net/glive/subscription/emoji/${C1}/sub.png` }] }] } };
      else if (/\/videos\?/.test(u)) {
        replayListCalls += 1;
        body = { code: 200, content: { page: 0, size: 50, totalCount: REPLAYS.length, totalPages: 1, data: u.includes(C1) ? REPLAYS : [] } };
      } else if (/\/service\/v2\/videos\/9001/.test(u)) body = { code: 200, content: { videoNo: 9001, liveOpenDate: kst(OPEN), duration: 7200 } };
      else if (/\/service\/v2\/videos\/(\d+)/.test(u)) body = { code: 200, content: { liveOpenDate: kst(at(2026, 11, 12, 22, 0)), duration: 3600 } };
      else if (/\/service\/v1\/channels\/([0-9a-f]{32})$/.test(u)) {
        const id = u.match(/channels\/([0-9a-f]{32})$/)[1];
        body = { code: 200, content: { channelId: id, channelName: { [C1]: "가짜채널하나", [C2]: "가짜채널둘", [C3]: "가짜채널셋" }[id] || "?", channelImageUrl: "", verifiedMark: id === C2 } };
      } else if (/pstatic/.test(u)) {
        // 지어낸 주소(fake.png)는 없는 이미지, 구독 이모티콘은 1px PNG.
        const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkAAIAAAoAAv/lxKUAAAAASUVORK5CYII=";
        if (/fake\.png/.test(u)) emojiFetches += 1;
        void call("Fetch.fulfillRequest", { requestId: m.params.requestId, responseCode: /fake\.png/.test(u) ? 404 : 200, responseHeaders: [{ name: "content-type", value: "image/png" }, { name: "access-control-allow-origin", value: "*" }], body: /fake\.png/.test(u) ? "" : png }, s).catch(() => {});
        return;
      }
      void call("Fetch.fulfillRequest", { requestId: m.params.requestId, responseCode: status, responseHeaders: [{ name: "content-type", value: "application/json" }, { name: "access-control-allow-origin", value: "*" }], body: Buffer.from(JSON.stringify(body)).toString("base64") }, s).catch(() => {});
    });
    await call("Page.enable", {}, s);
    await call("Page.navigate", { url: `chrome-extension://${extId}/chatArchive.html` }, s);
    await until("!!window.__cheeseChatArchive");
    await ev(`chrome.storage.local.set(${JSON.stringify(seed)}).then(() => 1)`);
    await call("Page.reload", {}, s);
    await wait(300);
    ok(await until(`document.querySelectorAll('#caList .ca-row').length === 6`), "기록 6개를 모두 그린다(전체)");

    const r1 = await ev(`(() => {
      const opts = [...document.querySelectorAll('#caChannels .ca-channel')].map((o) => [o.dataset.channel, o.querySelector('.ca-channel-count').textContent]);
      const heads = [...document.querySelectorAll('#caList .ca-date-head')].map((h) => h.textContent);
      const times = [...document.querySelectorAll('#caList .ca-row time')].map((t) => t.dateTime);
      return { opts, heads, sortedDesc: times.every((t, i) => !i || times[i - 1] >= t), status: document.getElementById('caStatus').textContent, chips: document.querySelectorAll('#caList .ca-row-channel').length };
    })()`);
    ok(r1.opts[0][0] === "all" && r1.opts[0][1] === "6" && r1.opts[1][0] === "star", "맨 위는 전체(6)·별표");
    ok(JSON.stringify(r1.opts.slice(2).map((o) => o[0])) === JSON.stringify([C2, C1, C3]), "채널은 마지막 채팅이 최근인 순서");
    ok(r1.sortedDesc && r1.heads[0].startsWith("2026.11.14."), "채팅은 최신순, 날짜 머리로 묶는다");
    ok(r1.heads[0].endsWith("1개") && r1.heads.some((h) => h.startsWith("2026.11.10.") && h.endsWith("2개")), `날짜 머리에 그날 채팅 개수를 붙인다: ${r1.heads.join(" | ")}`);
    ok(await ev(`document.querySelector('.ca-channel[data-channel="star"] .ca-channel-name').textContent === '즐겨찾기'`), "별표 대신 즐겨찾기라고 부른다");
    // 글자 크기
    const fs0 = await ev(`parseFloat(getComputedStyle(document.querySelector('#caList .ca-message')).fontSize)`);
    await ev(`document.querySelector('[data-font="up"]').click(); document.querySelector('[data-font="up"]').click()`);
    ok(await until(`chrome.storage.local.get('cheeseChatArchiveFontScale').then((d) => d.cheeseChatArchiveFontScale === 1.2)`) && (await ev(`document.getElementById('caFontValue').textContent`)) === "120%", "글자 크게(10%씩)를 기억한다");
    const fs1 = await ev(`parseFloat(getComputedStyle(document.querySelector('#caList .ca-message')).fontSize)`);
    ok(Math.abs(fs1 - fs0 * 1.2) < 0.2, `채팅 글자가 커진다(${fs0}px → ${fs1}px)`);
    await ev(`document.querySelector('[data-font="reset"]').click()`);
    ok(await ev(`document.getElementById('caFontValue').textContent === '100%'`), "가운데를 누르면 100%로 돌아간다");
    const fontBox = await ev(`(() => { const r = document.querySelector('.ca-font').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    await call("Input.dispatchMouseEvent", { type: "mouseWheel", x: fontBox.x, y: fontBox.y, deltaX: 0, deltaY: -100 }, s);
    ok(await until(`document.getElementById('caFontValue').textContent === '110%'`), "글자 크기 묶음 위에서 휠을 올리면 커진다");
    await wait(450);
    await call("Input.dispatchMouseEvent", { type: "mouseWheel", x: fontBox.x, y: fontBox.y, deltaX: 0, deltaY: 100 }, s);
    ok(await until(`document.getElementById('caFontValue').textContent === '100%'`), "휠을 내리면 작아진다");
    ok(r1.chips === 6, "전체 보기에서는 줄마다 채널 이름을 붙인다");
    await until(`!!document.querySelector('#caList .ca-row-channel .ca-mark[data-cheese-mark]')`);
    ok(await ev(`[...document.querySelectorAll('#caList .ca-row-channel')].filter((c) => c.querySelector('.ca-mark[data-cheese-mark]')).length === 1`), "전체 보기의 채널 이름 옆에 인증 마크를 붙인다");
    await until(`[...document.querySelectorAll('.ca-channel-name span')].some((n) => n.textContent === '가짜채널둘')`);
    ok(await ev(`!!document.querySelector('.ca-channel[data-channel="${C2}"] .ca-mark[data-cheese-mark]')`), "채널 이름·인증 마크를 채운다");
    ok(/img\.className = "ca-emoji"/.test(read("src/chatArchive.js")), "{:키:} 이모티콘은 이미지로 그린다");
    // 지어낸 이모티콘 주소는 404 → 한 번 더 받아 보고 깨진 그림 대신 이름으로 바뀐다.
    ok(await until(`!!document.querySelector('#caList .ca-emoji-text[data-emoji-fallback="error"]') && [...document.querySelectorAll('#caList .ca-message')].some((m) => m.textContent === '오늘 방송 굿 {d_1}')`), "이모티콘 이미지를 못 받으면 이름을 보인다");
    ok(emojiFetches >= 2, `한 번 실패로 굳히지 않고 다시 받아 본다(받은 횟수 ${emojiFetches})`);
    ok(await ev(`!!document.querySelector('#caList .ca-emoji[alt="d_sub"]') && !document.querySelector('#caList .ca-emoji-text[data-emoji-fallback="locked"]')`), "저장된 잠금 목록에 있어도 지금 구독 중인 채널의 이모티콘은 이미지로 보인다");

    // 채널 고르기
    await ev(`document.querySelector('.ca-channel[data-channel="${C1}"]').click()`);
    const r2 = await ev(`({ rows: document.querySelectorAll('#caList .ca-row').length, chips: document.querySelectorAll('#caList .ca-row-channel').length, scope: document.getElementById('caScope').textContent, url: location.search })`);
    ok(r2.rows === 4 && r2.chips === 0 && r2.scope.includes("가짜채널하나") && r2.url === `?channel=${C1}`, "채널을 고르면 그 채널 채팅만, 채널 이름 머리, 주소에 남김");
    // 가져오기: 채팅 리캡의 가져오기 모달을 이 화면 위 창으로 띄운다(채널 보기면 그 채널을 골라 둔다).
    ok(await ev(`!!document.querySelector('.ca-scope [data-channel-import="${C1}"]') && !!document.querySelector('.ca-header-actions [data-import="vod"]') && !!document.querySelector('.ca-header-actions [data-import="donation"]')`), "머리글에는 리캡 가져오기, 채널 머리에는 채널 전용 가져오기 버튼");
    // 머리글 '다시보기': 리캡 가져오기 모달을 창으로 띄운다.
    await ev(`document.querySelector('.ca-header-actions [data-import="vod"]').click()`);
    const frameDoc = `document.querySelector('.ca-embed')?.contentDocument`;
    ok(await until(`(() => { const d = ${frameDoc}; return !!d && d.documentElement.classList.contains('crc-embed') && !d.getElementById('crcModal').hidden; })()`), "창 안에 다시보기 가져오기 모달이 바로 뜬다");
    // 채팅 리캡 가져오기에도 '직접 고르기'(같은 공용 목록, 고른 채널마다 탭)
    await ev(`(() => { const d = ${frameDoc}; d.getElementById('crcVodLimit').click(); d.querySelector('[data-vod-limit-menu] [data-limit="custom"]').click(); })()`);
    ok(await until(`(() => { const d = ${frameDoc}; return !d.getElementById('crcReplayPicker').hidden && d.querySelector('.crc-import-modal-box').classList.contains('is-replay-pick') && d.querySelector('#crcReplayPicker .crp-status').textContent === '위에서 채널을 고르세요.'; })()`), "리캡: 직접 고르기를 고르면 모달이 넓어지며 다시보기 목록 칸이 열린다");
    await ev(`(() => { const d = ${frameDoc}; d.getElementById('crcVodLimit').click(); d.querySelector('[data-vod-limit-menu] [data-limit="5"]').click(); })()`);
    ok(await ev(`(() => { const d = ${frameDoc}; return d.getElementById('crcReplayPicker').hidden && !d.querySelector('.crc-import-modal-box').classList.contains('is-replay-pick'); })()`), "리캡: 개수로 돌아가면 목록 칸을 닫는다");
    ok(await ev(`(() => { const d = ${frameDoc}; return getComputedStyle(d.querySelector('main.lps-shell')).display === 'none' && getComputedStyle(d.body).backgroundColor === 'rgba(0, 0, 0, 0)'; })()`), "창에는 모달만 보이고 뒤는 비친다");
    await ev(`${frameDoc}.getElementById('crcModalClose').click()`);
    ok(await until(`!document.querySelector('.ca-embed') && !document.body.classList.contains('is-importing')`), "모달을 닫으면 창을 걷는다");
    ok(await ev(`(() => { const a = document.querySelector('.ca-scope .ca-scope-actions'); const box = document.querySelector('.ca-scope').getBoundingClientRect(); const r = a.getBoundingClientRect(); return [...a.children].map((c) => c.textContent.trim()).join('|') === '가져오기|채널 열기|삭제' && Math.abs(r.right - box.right) < 2 && a.querySelector('a').classList.contains('ca-button'); })()`), "채널 머리 오른쪽 끝에 가져오기·채널 열기(버튼 모양)·삭제");
    // 채널 전용 가져오기 모달: 보이지 않는 리캡 창에서 돌리고 진행만 받는다.
    await ev(`document.querySelector('.ca-scope [data-channel-import]').click()`);
    ok(await ev(`(() => { const m = document.querySelector('.ca-modal'); return !!m && m.querySelector('[data-ci-channel]').textContent.includes('가짜채널하나') && m.querySelector('[data-ci-vod]').checked && m.querySelector('[data-ci-donation]').checked && m.querySelector('[data-ci-limit]').dataset.value === '5' && m.querySelector('[data-ci-limit-label]').textContent === '최근 5개'; })()`), "채널 전용 모달: 채널 이름, 둘 다 기본 선택, 처음엔 최근 5개");
    await ev(`document.querySelector('.ca-modal [data-ci-limit]').click()`);
    ok(await ev(`!document.querySelector('.ca-modal .ca-select-list').hidden && document.querySelectorAll('.ca-modal .ca-select-list [role=option]').length === 6 && document.querySelector('.ca-modal .ca-select-list [data-value="custom"]').textContent === '직접 고르기'`), "다시보기 수는 커스텀 목록으로 고른다(직접 고르기 포함)");
    await ev(`document.querySelector('.ca-modal .ca-select-list [data-value="3"]').click()`);
    ok(await ev(`(() => { const m = document.querySelector('.ca-modal'); return m.querySelector('.ca-select-list').hidden && m.querySelector('[data-ci-limit]').dataset.value === '3' && m.querySelector('[data-ci-limit-label]').textContent === '최근 3개' && localStorage.getItem('cheeseChatArchiveImportLimit') === '3'; })()`), "고른 수를 보이고 기억한다");
    await ev(`document.querySelector('.ca-modal [data-ci-start]').click()`);
    ok(await until(`!!document.querySelector('.ca-worker')`), "가져오기를 누르면 보이지 않는 리캡 창을 띄운다");
    ok(await until(`!document.querySelector('[data-ci-progress]')?.hidden && !!document.querySelector('.ca-ci-track .ca-ci-fill')`), "진행은 채팅 리캡 가져오기와 같은 막대로 보인다");
    ok(await until(`document.querySelector('[data-ci-start]')?.textContent === '완료'`, 40000), "다시보기·후원·구독을 차례로 가져와 완료한다");
    const doneText = await ev(`document.querySelector('[data-ci-progress-text]').textContent`);
    ok(/^완료했습니다\.\n다시보기: 다시보기 \d+개에서 채팅 \d+개를 가져왔습니다/.test(doneText) && /\n후원·구독: .*새 기록 1건을 가져왔습니다/.test(doneText), `완료 문구에 두 결과를 보인다: ${doneText.replace(/\n/g, " / ")}`);
    ok(purchaseCalls > 1, "후원은 결제 내역 전체(여러 달)를 읽는다");
    await ev(`document.querySelector('[data-ci-start]').click()`);
    ok(await until(`!document.querySelector('.ca-modal') && !document.querySelector('.ca-worker')`), "완료를 누르면 모달과 창을 걷는다");
    ok(await until(`document.querySelectorAll('#caList .ca-row').length === 5 && [...document.querySelectorAll('#caList .ca-message')].some((m) => m.textContent.includes('채팅 후원 2,000'))`), "닫으면 기록을 다시 읽어 이 채널 후원이 보인다");
    ok(await ev(`chrome.storage.local.get('chatRecap:${ACC}:${C2}:2026-11').then((d) => (d['chatRecap:${ACC}:${C2}:2026-11']?.items || []).length === 1)`), "다른 채널의 후원은 저장하지 않는다");
    // 다시보기 직접 고르기(공용 replayPicker.js): 고른 다시보기만 읽는다.
    await ev(`chrome.storage.local.set({ chatRecapImportedVideos: { '${ACC}': ['9000'] } }).then(() => 1)`);
    await ev(`document.querySelector('.ca-scope [data-channel-import]').click()`);
    await ev(`(() => { const m = document.querySelector('.ca-modal'); m.querySelector('[data-ci-donation]').click(); m.querySelector('[data-ci-limit]').click(); m.querySelector('.ca-select-list [data-value="custom"]').click(); })()`);
    ok(await until(`(() => { const m = document.querySelector('.ca-modal'); return m.querySelector('.ca-modal-box').classList.contains('is-wide') && !m.querySelector('[data-ci-picker]').hidden && m.querySelectorAll('.crp-item').length === 3; })()`), "직접 고르기: 모달이 넓어지며 이 채널 다시보기 목록이 뜬다");
    ok(await until(`(() => { const d = document.querySelector('.crp-item[data-crp-item="9000"]'); return d?.getAttribute('aria-disabled') === 'true' && d.textContent.includes('가져옴'); })()`), "이미 가져온 다시보기는 '가져옴'으로 두고 고를 수 없다");
    ok(await ev(`document.querySelector('[data-ci-start]').disabled && document.querySelector('[data-ci-start]').textContent === '가져오기'`), "아무것도 고르지 않으면 가져오기를 막는다");
    ok(await until(`(() => { const t = document.querySelector('.crp-item[data-crp-item="9001"]'); return t.querySelector('.crp-title').textContent === '가짜 다시보기 하나' && t.querySelector('.crp-date').textContent === '11.10. (화) 오후 9:00' && t.querySelector('.crp-duration').textContent === '2:00:00' && !!t.querySelector('.crp-thumb img'); })()`), "카드에 썸네일·길이·제목, 날짜는 상세의 방송 시작 시각(12시간제, 길이 없음)");
    ok(await until(`document.querySelector('.crp-item[data-crp-item="9002"] .crp-date')?.textContent === '11.12. (목) 오후 10:00'`), "다른 카드도 상세의 시작 시각으로 바뀐다");
    await ev(`document.querySelector('.crp-item[data-crp-item="9001"]').click()`);
    ok(await ev(`document.querySelector('[data-ci-start]').textContent === '가져오기 (1개)' && !document.querySelector('[data-ci-start]').disabled`), "고르면 가져오기에 고른 수를 보인다");
    await ev(`document.querySelector('[data-crp-view="list"]').click()`);
    ok(await ev(`document.querySelector('.crp').dataset.view === 'list' && localStorage.getItem('cheeseReplayPickerView') === 'list'`), "목록형으로 바꾸고 기억한다");
    await ev(`document.querySelector('[data-crp-picker="from"] [data-crp-date-toggle]').click()`);
    await ev(`document.querySelector('[data-crp-picker="from"] [data-crp-cal="month"]').click()`);
    ok(await ev(`!document.querySelector('[data-crp-picker="from"] [data-crp-month-popover]').hidden`), "다시보기 기간 달력도 년월을 바로 고른다");
    await ev(`document.querySelector('[data-crp-picker="from"] [data-crp-month="11"]').click(); document.querySelector('[data-crp-picker="from"] [data-crp-date="2026-11-10"]').click()`);
    ok(await until(`document.querySelectorAll('.crp-item').length === 2 && !document.querySelector('.crp-item[data-crp-item="9000"]')`), "기간으로 거른다(방송 날짜 기준)");
    chatVideos.clear();
    await ev(`document.querySelector('[data-ci-start]').click()`);
    ok(await until(`document.querySelector('[data-ci-start]')?.textContent === '완료'`, 40000), "고른 다시보기만 가져와 완료한다");
    ok(JSON.stringify([...chatVideos]) === JSON.stringify(["9001"]), `고른 다시보기 채팅만 읽는다: ${[...chatVideos].join(",")}`);
    ok(await ev(`/다시보기: 다시보기 1개에서/.test(document.querySelector('[data-ci-progress-text]').textContent) && !/후원·구독:/.test(document.querySelector('[data-ci-progress-text]').textContent)`), "후원·구독을 끄면 다시보기만 한다");
    await ev(`document.querySelector('[data-ci-start]').click()`);
    await until(`!document.querySelector('.ca-modal')`);
    // 여러 채널(채팅 리캡): 채널 탭, 탭마다 고른 수, 고른 것은 채널별로 기억
    await ev(`(() => { const box = document.createElement('div'); box.id = 'crpTest'; document.body.append(box); window.__crp = CheeseReplayPicker.mount(box, { imported: new Set(['9000']), channels: [{ channelId: '${C1}', name: '가짜채널하나' }, { channelId: '${C2}', name: '가짜채널둘' }] }); return 1; })()`);
    ok(await until(`document.querySelectorAll('#crpTest .crp-tabs [data-crp-tab]').length === 2 && !document.querySelector('#crpTest .crp-tabs').hidden && document.querySelectorAll('#crpTest .crp-item').length === 3`), "여러 채널이면 채널 탭, 첫 채널 다시보기부터");
    await ev(`document.querySelector('#crpTest [data-crp-all]').click()`);
    ok(await ev(`document.querySelector('#crpTest [data-crp-tab="${C1}"] b')?.textContent === '2' && window.__crp.count() === 2`), "전체 선택은 고를 수 있는 것만(가져옴 제외), 탭에 고른 수");
    await ev(`document.querySelector('#crpTest [data-crp-tab="${C2}"]').click()`);
    ok(await until(`document.querySelector('#crpTest [data-crp-tab="${C2}"]').getAttribute('aria-selected') === 'true' && /다시보기가 없습니다/.test(document.querySelector('#crpTest .crp-status').textContent)`), "탭을 바꾸면 그 채널 다시보기를 받는다");
    ok(await ev(`JSON.stringify([...window.__crp.selection()].map(([k, v]) => [k, v.sort()])) === JSON.stringify([['${C1}', ['9001', '9002']]])`), "고른 것은 채널별로 남는다");
    await ev(`window.__crp.destroy(); document.getElementById('crpTest').remove(); 1`);
    await ev(`document.querySelector('.ca-header-actions [data-import="donation"]').click()`);
    ok(await until(`(() => { const d = ${frameDoc}; return !!d && !d.getElementById('crcDonModal')?.hidden && d.getElementById('crcModal').hidden; })()`), "후원·구독 가져오기 모달을 띄운다");
    await ev(`${frameDoc}.getElementById('crcDonModalClose').click()`);
    ok(await until(`!document.querySelector('.ca-embed')`), "후원·구독 모달을 닫아도 창을 걷는다");
    await until(`document.querySelectorAll('#caList .ca-row').length === 5`);

    // 종류·키워드·기간
    await ev(`document.querySelector('#caKind [data-kind="donation"]').click()`);
    ok(await ev(`(() => { const b = [...document.querySelectorAll('#caList .ca-donation')].map((x) => x.textContent); return document.querySelectorAll('#caList .ca-row').length === 2 && b.includes('채팅 후원 10,000') && b.includes('채팅 후원 2,000'); })()`), "후원·구독만 보기");
    await ev(`document.querySelector('#caKind [data-kind="all"]').click()`);
    await ev(`(() => { const i = document.getElementById('caKeyword'); i.value = '굿'; i.dispatchEvent(new Event('input')); })()`);
    ok(await until(`document.querySelectorAll('#caList .ca-row').length === 1`), "키워드로 거른다");
    await ev(`(() => { const i = document.getElementById('caKeyword'); i.value = ''; i.dispatchEvent(new Event('input')); })()`);
    await until(`document.querySelectorAll('#caList .ca-row').length === 5`);
    await ev(`document.querySelector('[data-date-picker="from"] [data-action="date-toggle"]').click()`);
    ok(await ev(`!document.querySelector('[data-date-picker="from"] .popup-calendar').hidden && document.querySelectorAll('[data-date-picker="from"] .popup-calendar-day').length === 42`), "시작일은 확장 공용 달력으로 고른다");
    // 달력은 오늘이 있는 달로 열린다. 시험 자료가 있는 2026년 11월까지 옮긴다.
    await ev(`(() => { const q = (s) => document.querySelector('[data-date-picker="from"] ' + s); const at = () => q('.popup-calendar-day:nth-child(15)').dataset.date.slice(0, 7);
      for (let i = 0; i < 240 && at() !== "2026-11"; i += 1) q('[data-calendar-action="' + (at() > "2026-11" ? "prev" : "next") + '"]').click(); })()`);
    await ev(`document.querySelector('[data-date-picker="from"] [data-date="2026-11-01"]').click()`);
    ok(await ev(`document.querySelectorAll('#caList .ca-row').length === 4 && document.querySelector('[data-date-label="from"]').textContent === '2026-11-01' && document.querySelector('[data-date-picker="from"] .popup-calendar').hidden`), "시작일로 거르고 달력을 닫는다");
    await ev(`document.querySelector('[data-date-picker="from"] [data-action="date-toggle"]').click(); document.querySelector('[data-date-picker="from"] [data-calendar-action="clear"]').click()`);
    ok(await ev(`document.querySelectorAll('#caList .ca-row').length === 5 && document.querySelector('[data-date-label="from"]').textContent === '시작일'`), "초기화로 시작일을 지운다");

    // 다시보기 그 시점
    await ev(`window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; }; 1`);
    const listCallsBefore = replayListCalls;
    const vodKey = await ev(`window.__cheeseChatArchive.state.filtered.find((r) => r.t === ${T_VOD}).key`);
    await ev(`document.querySelector('#caList .ca-row[data-key="${vodKey}"] [data-action="vod"]').click()`);
    ok(await until(`window.__opened.length === 1`), "다시보기 버튼을 누르면 새 탭을 연다");
    const opened = await ev(`window.__opened[0]`);
    ok(opened === "https://chzzk.naver.com/video/9001?currentTime=1795", `채팅 시각에 맞는 다시보기·위치(5초 앞)로 연다: ${opened}`);
    await ev(`document.querySelector('#caList .ca-row[data-key="${vodKey}"] [data-action="vod"]').click()`);
    await until(`window.__opened.length === 2`);
    ok(replayListCalls - listCallsBefore === 1, "같은 채널 다시보기 목록은 다시 받지 않는다");

    // 별표
    await ev(`document.querySelector('#caList .ca-row[data-key="${vodKey}"] [data-action="star"]').click()`);
    ok(await until(`chrome.storage.local.get('cheeseChatArchiveStars').then((d) => !!d.cheeseChatArchiveStars?.accounts?.['${ACC}']?.['${vodKey}'])`), "별표를 계정별로 저장한다(내용 포함)");
    await ev(`document.querySelector('.ca-channel[data-channel="star"]').click()`);
    const r3 = await ev(`({ rows: document.querySelectorAll('#caList .ca-row').length, count: document.querySelector('.ca-channel[data-channel="star"] .ca-channel-count').textContent, chips: document.querySelectorAll('#caList .ca-row-channel').length })`);
    ok(r3.rows === 1 && r3.count === "1" && r3.chips === 1, "별표 보기에 모인다(채널 이름 포함)");
    await ev(`document.querySelector('#caList .ca-row [data-action="star"]').click()`);
    ok(await until(`document.querySelectorAll('#caList .ca-row').length === 0`), "별표 보기에서 별표를 빼면 줄이 빠진다");

    // 내보내기
    await ev(`document.querySelector('.ca-channel[data-channel="all"]').click()`);
    await ev(`window.__dl = []; const dl = (opts, cb) => { const rec = { filename: opts.filename }; window.__dl.push(rec); fetch(opts.url).then((r) => r.blob()).then(async (b) => { rec.type = b.type; rec.size = b.size; if (!b.type.startsWith('image')) { const bytes = new Uint8Array(await b.slice(0, 3).arrayBuffer()); rec.bom = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf; rec.text = await b.text(); } }); cb(1); }; try { chrome.downloads.download = dl; } catch {} if (chrome.downloads.download !== dl) Object.defineProperty(chrome.downloads, 'download', { value: dl, configurable: true }); 1`);
    await ev(`document.getElementById('caExport').click(); document.querySelector('[data-export="csv"]').click()`);
    ok(await until(`window.__dl[0]?.text !== undefined`), "CSV 를 내려받는다");
    const csv = await ev(`window.__dl[0]`);
    const lines = csv.text.replace(/^\uFEFF/, "").trim().split(/\r\n/);
    if (lines.length !== 8) console.log(lines);
    ok(csv.bom === true && lines[0] === "날짜,시각,채널,채널 ID,종류,금액,내용", "CSV 는 BOM·머리 줄을 붙인다(엑셀 한글)");
    ok(lines.length === 8 && lines[1].endsWith(",오래된 채널") && lines[2].endsWith(",\"첫 채팅, \"\"따옴표\"\"\"") && lines.some((l) => l.includes(",\"채팅 후원 10,000\",10000,")), "CSV 는 오래된 순, 쉼표·따옴표를 감싼다");
    ok(/^Cheese-Platter\/chat-archive\/\d{4}-\d{2}-\d{2}-내채팅-전체\.csv$/.test(csv.filename), `파일 이름: ${csv.filename}`);
    ok(lines.some((l) => l.endsWith("오늘 방송 굿 {d_1}")), "이모티콘은 {이름}으로 적는다");
    await ev(`document.getElementById('caExport').click(); document.querySelector('[data-export="txt"]').click()`);
    ok(await until(`window.__dl[1]?.text !== undefined`), "텍스트를 내려받는다");
    const txt = await ev(`window.__dl[1].text`);
    ok(/^내 채팅 보관함 · 전체 · 7개\n\n\[2026\.9\.1\. \(화\)\]\n18:00  가짜채널셋  오래된 채널/.test(txt), "텍스트는 날짜 머리 + 시각·채널·내용");

    // 채널 기록 삭제(공용 '기록 관리' 확인 창)
    ok(await ev(`!!document.getElementById('caManage')`), "머리글에 기록 관리 버튼");
    await ev(`document.getElementById('caManage').click()`);
    ok(await until(`!!document.querySelector('.crm-manager .crm-list .crm-row')`), "기록 관리 창에 이 계정 채널 목록이 뜬다");
    ok(await until(`[...document.querySelectorAll('.crm-manager .crm-row')].length === 3`), "채널 셋(지금 계정 것만)");
    await ev(`document.querySelector('.crm-manager [data-crm-close]').click()`);
    await until(`!document.querySelector('.crm-manager')`);
    await ev(`document.querySelector('.ca-channel[data-channel="${C3}"]').click()`);
    await ev(`document.querySelector('.ca-scope [data-channel-delete]').click()`);
    ok(await until(`!!document.querySelector('.crm-overlay [data-crm-ok]')`), "삭제 전에 확인 창을 띄운다");
    await ev(`document.querySelector('.crm-overlay [data-crm-ok]').click()`);
    ok(await until(`!document.querySelector('.ca-channel[data-channel="${C3}"]') && document.querySelector('.ca-channel[aria-selected="true"]')?.dataset.channel === 'all'`), "지우면 채널이 목록에서 빠지고 전체 보기로 돌아간다");
    ok(await ev(`chrome.storage.local.get(['chatRecap:${ACC}:${C3}:2026-09', 'chatRecapCatalog:${ACC}']).then((d) => !d['chatRecap:${ACC}:${C3}:2026-09'] && !d['chatRecapCatalog:${ACC}'].channels['${C3}'])`), "저장소와 카탈로그에서 그 채널 기록을 지운다");

    // PNG
    await ev(`chrome.permissions.request = (o, cb) => cb(true); 1`);
    await ev(`document.getElementById('caCapture').click()`);
    ok(await ev(`!document.getElementById('caCaptureBar').hidden && document.getElementById('caCaptureSave').disabled`), "PNG 고르기를 켜면 막대가 뜨고 고르기 전에는 저장을 막는다");
    ok(await ev(`document.getElementById('caCaptureText').getClientRects().length && document.getElementById('caCaptureText').textContent.split('\\n').length === 2`), "안내 문구는 두 줄");
    await ev(`(() => { const rows = document.querySelectorAll('#caList .ca-row'); rows[0].click(); rows[3].dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true })); })()`);
    ok(await ev(`document.querySelectorAll('#caList .ca-row.is-capture-selected').length === 4`), "Shift 로 사이를 한꺼번에 고른다");
    await ev(`document.getElementById('caCaptureSave').click()`);
    ok(await until(`window.__dl.some((d) => /\\.png$/.test(d.filename) && d.size > 1000 && d.type === 'image/png')`, 20000), "고른 채팅을 PNG 로 저장한다");
    ok(await until(`document.getElementById('caCaptureBar').hidden && !document.body.classList.contains('is-capturing')`), "저장하면 고르기를 끝낸다");
  } catch (e) {
    console.error(e);
    failed += 1;
  } finally {
    cleanup();
    console.log(failed ? `\n${failed}개 실패` : "\n전부 통과");
    process.exit(failed ? 1 : 0);
  }
})();

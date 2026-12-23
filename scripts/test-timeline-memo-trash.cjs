// 타임라인 메모: 지운 메모(휴지통 30일)·바로 되돌리기·더블클릭 오작동 막기·파일로 저장.
//  - 공용 모듈(timelineMemoStore.js) 단위 시험
//  - content.js 의 메모 창 코드를 떼어 헤드리스 Chrome 에서 실제 클릭으로 돌린다
//  - 매니페스트·설정 연결(전체 백업 포함)
// 채널 이름·메모 내용은 지어낸 값이다.
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
const MODULE = read("src/timelineMemoStore.js");
const CONTENT = read("src/content.js");
const CSS = read("src/content.css");
let failed = 0;
const check = (cond, label) => {
  console.log((cond ? "  PASS " : "  FAIL ") + label);
  if (!cond) failed += 1;
};

const CH = "1".repeat(32);
const CH2 = "2".repeat(32);
const START = Date.UTC(2026, 10, 17, 11, 0, 0);
const session = (id, channelId, startAt, items, extra = {}) => ({ id, channelId, channelName: "가상채널", title: "", startAt, offsetSec: 0, items, ...extra });
const item = (sec, text, at = START + sec * 1000) => ({ sec, text, at });

// ── 1. 공용 모듈 ───────────────────────────────────────────────────────────
console.log("공용 모듈");
const sandbox = { console, Date, Math, JSON, globalThis: null };
sandbox.globalThis = sandbox;
vm.runInNewContext(MODULE, sandbox);
const M = sandbox.CheeseTimelineMemo;
{
  const now = START + 3600000;
  const s1 = session(`${CH}:${START}`, CH, START, [item(10, "첫 장면"), item(70, "둘째 장면"), item(130, "셋째")]);
  let r = M.addToTrash([], [s1], "one", now);
  check(r.trash.length === 1 && r.trash[0].kind === "one" && r.trash[0].session.items.length === 3 && r.ids.length === 1, "방송을 통째로 휴지통에 넣는다");
  s1.items.push(item(999, "나중에 더한 것"));
  check(r.trash[0].session.items.length === 3, "넣은 뒤 원본을 바꿔도 휴지통 기록은 그대로(복사)");

  const a = M.addToTrash([], [{ ...s1, items: [item(10, "첫 장면")] }], "item", now);
  const b = M.addToTrash(a.trash, [{ ...s1, items: [item(70, "둘째 장면")] }], "item", now + 30000);
  check(b.trash.length === 1 && b.trash[0].session.items.length === 2 && b.ids[0] === a.ids[0], "1분 안에 같은 방송에서 지운 항목은 한 묶음");
  const c = M.addToTrash(b.trash, [{ ...s1, items: [item(130, "셋째")] }], "item", now + 200000);
  check(c.trash.length === 2 && c.ids[0] !== a.ids[0], "1분이 지나면 새 묶음");

  const old = [{ id: "t-old", at: now - 31 * 86400000, kind: "one", session: s1 }, { id: "t-new", at: now - 29 * 86400000, kind: "all", session: s1 }];
  const kept = M.normalizeTrash(old, now);
  check(kept.length === 1 && kept[0].id === "t-new", "30일이 지난 기록은 버린다");
  check(M.normalizeTrash([{ id: "x", at: now, kind: "one", session: { channelId: "bad", startAt: 1, items: [] } }, null, 5], now).length === 0, "모양이 틀리거나 빈 기록은 버린다");

  // 되살리기: 같은 방송이 있으면 합치고(같은 항목은 한 번), 없으면 통째로.
  const trash = M.addToTrash([], [session(`${CH}:${START}`, CH, START, [item(10, "첫 장면"), item(70, "둘째 장면")])], "one", now).trash;
  const live = [session(`${CH}:${START}`, CH, START + 20000, [item(10, "첫 장면"), item(300, "새로 적은 것")])];
  const back = M.restoreFromTrash(live, trash, [trash[0].id], now);
  check(back.sessions.length === 1 && back.sessions[0].items.map((x) => x.sec).join(",") === "10,70,300" && back.trash.length === 0,
    "같은 방송이 있으면 항목을 합친다(겹치는 항목은 한 번)");
  const back2 = M.restoreFromTrash([], trash, [trash[0].id], now);
  check(back2.sessions.length === 1 && back2.sessions[0].items.length === 2 && back2.restored[0] === `${CH}:${START}`, "방송이 없으면 통째로 되돌린다");
  const back3 = M.restoreFromTrash(live, trash, ["없는 id"], now);
  check(back3.trash.length === 1 && back3.sessions[0].items.length === 2, "없는 id 는 아무것도 바꾸지 않는다");

  const text = M.fileText([session(`${CH}:${START}`, CH, START, [item(5, "시작"), item(3725, "  한 시간 뒤  ")], { offsetSec: -3 })]);
  check(text.startsWith("﻿가상채널 · ") && text.includes("보정 -3초") && text.includes("\n\n0:02 시작\n1:02:02 한 시간 뒤\n"),
    "파일 글: 머리(채널·방송·보정) 뒤 '시각 내용' 줄, 보정 반영");
  const name = M.fileName([session("x", CH, START, [item(1, "a")], { channelName: '가상:채널/<1>' })]);
  check(/^타임라인메모_가상-채널-1-_\d{8}-\d{4}\.txt$/.test(name), `파일 이름에 쓸 수 없는 글자를 바꾼다(${name})`);
  check(/^타임라인메모_2개방송_/.test(M.fileName([session("a", CH, START, []), session("b", CH, START, [])])), "여러 방송은 개수로 이름");
}

// ── 2. 연결 ────────────────────────────────────────────────────────────────
console.log("연결");
{
  const manifest = JSON.parse(read("manifest.json"));
  const main = manifest.content_scripts.find((x) => x.js.includes("src/content.js")).js;
  check(main.indexOf("src/timelineMemoStore.js") >= 0 && main.indexOf("src/timelineMemoStore.js") < main.indexOf("src/content.js"), "content.js 보다 먼저 싣는다");
  const boot = read("src/settingsBoot.js");
  check(boot.indexOf('"src/timelineMemoStore.js"') > 0 && boot.indexOf('"src/timelineMemoStore.js"') < boot.indexOf('"src/settings.js"'), "설정 화면도 settings.js 보다 먼저 싣는다");
  const settings = read("src/settings.js");
  const full = settings.slice(settings.indexOf("const SETTINGS_FULL_DATA_KEYS"), settings.indexOf("].forEach((key) => SETTINGS_TRANSFER_KEYS.delete(key))"));
  check(full.includes('"cheeseTimelineMemoTrash"'), "지운 메모는 전체 백업에 들어간다");
  check(/key === "cheeseTimelineMemoTrash"[\s\S]{0,200}normalizeTrash/.test(settings), "가져올 때 모양을 검사한다");
  check(/moveMemoSessionsToTrash\(\(x\) => !ids\.has\(x\?\.id\), "one"\)/.test(settings) && /moveMemoSessionsToTrash\(\(\) => false, "all"\)/.test(settings),
    "설정의 선택·전체 삭제도 휴지통을 거친다");
  check(/performance\.now\(\) - memoManageClearArmedAt < 500/.test(settings), "설정 전체 삭제도 더블클릭 한 번으로 지워지지 않는다");
  // 설정 캐시는 SETTINGS_STORAGE_KEYS 만 읽어 둔다 → 캐시로 읽으면 빈 휴지통 위에 써서 기존 기록이 사라졌다.
  check(/async function readMemoTrash\(\) \{[\s\S]{0,120}chrome\.storage\.local\.get\(TIMELINE_MEMO_TRASH_KEY\)/.test(settings),
    "설정은 휴지통을 저장소에서 바로 읽는다(캐시에 없는 키)");
  check(/performance\.now\(\) - Number\(button\.dataset\.armed\) < 500/.test(settings), "설정의 완전히 삭제도 더블클릭 한 번으로 지워지지 않는다");
  const html = read("settings.html");
  check(/data-memo-trash-empty/.test(html) && /data-memo-trash-purge=/.test(settings), "설정의 지운 메모에도 완전히 삭제·모두 비우기");
  check(/data-memo-manage-save/.test(html) && /data-memo-trash-list/.test(html) && /data-new-feature="timeline-memo-trash"/.test(html), "설정에 선택 저장·지운 메모 목록·NEW 배지");
}

// ── 3. 메모 창(헤드리스) ───────────────────────────────────────────────────
const startIdx = CONTENT.indexOf("  // Lucide notebook-pen.");
const endIdx = CONTENT.indexOf("  function ensureMemoButton() {");
const pick = (re) => CONTENT.match(re)[0];
const chunk = CONTENT.slice(startIdx, endIdx).replace("const MEMO_UNDO_MS = 5000;", "const MEMO_UNDO_MS = 1500;");
const helpers = [
  pick(/  function escapeHtml\(value\) \{[\s\S]*?\n  \}\n/),
  pick(/  function escapeAttribute\(value\) \{[\s\S]*?\n  \}\n/),
].join("\n");
const memoScript = `(() => {
  const CH = ${JSON.stringify(CH)};
  const liveDetailState = { channelId: CH, liveOpenAt: ${START} };
  const seekPreviewState = { liveOpenAt: 0 };
  const getCurrentLiveChannelId = () => CH;
  const getCurrentVideoNo = () => null;
  const currentRecapChannelId = () => CH;
  const fetchLiveDetailStartDate = async () => {};
  const ensureRecapVodChannel = async () => {};
  const recapVodStartAt = async () => 0;
  const resolveChannelName = async () => "가상채널";
  const seekVideoToCommentTimestamp = () => {};
  const chatHistoryStore = () => chrome.storage.local;
  ${helpers}
  ${chunk}
  window.__memo = { open: openMemoWindow, close: closeMemoWindow };
})();`;

const seed = {
  cheeseTimelineMemoV1: [
    session(`${CH}:${START}`, CH, START, [item(10, "첫 장면"), item(70, "둘째 장면"), item(130, "셋째 장면")]),
    session(`${CH2}:${START - 86400000}`, CH2, START - 86400000, [item(5, "다른 채널 메모")], { channelName: "다른가상" }),
  ],
  cheeseTimelineMemoTrash: [
    { id: "t-old", at: Date.now() - 40 * 86400000, kind: "one", session: session(`${CH}:1`, CH, START - 99 * 86400000, [item(1, "아주 옛 메모")]) },
  ],
};
const pageHtml = (theme) => `<!doctype html><html class="${theme === "dark" ? "theme_dark" : ""}"><head><meta charset="utf-8"><style>
body { margin: 0; font-family: sans-serif; background: ${theme === "dark" ? "#141517" : "#fff"}; height: 100vh; }
${CSS.slice(CSS.indexOf("   .theme_dark 클래스를 따른다"), CSS.indexOf("/* ── 구간 요약 · 방장·매니저 채팅 패널"))
    .replace(/^[^\n]*\n/, "")}
</style></head><body>
<script>
  window.__store = ${JSON.stringify(seed)};
  const listeners = [];
  window.chrome = { storage: { onChanged: { addListener: (fn) => listeners.push(fn) }, local: {
    get: async (keys) => { const out = {}; for (const k of [].concat(keys || [])) if (k in window.__store) out[k] = JSON.parse(JSON.stringify(window.__store[k])); return out; },
    set: async (obj) => { const changes = {}; for (const [k, v] of Object.entries(obj)) { changes[k] = { newValue: JSON.parse(JSON.stringify(v)) }; window.__store[k] = JSON.parse(JSON.stringify(v)); }
      setTimeout(() => listeners.forEach((fn) => fn(changes, "local")), 0); },
  } } };
  window.__external = (obj) => { const changes = {}; for (const [k, v] of Object.entries(obj)) { changes[k] = { newValue: v }; window.__store[k] = v; } listeners.forEach((fn) => fn(changes, "local")); };
</script>
</body></html>`;

const dir = fs.mkdtempSync(path.join(tmpdir(), "cheese-memo-trash-"));
const downloads = path.join(dir, "dl");
fs.mkdirSync(downloads);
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
const deadline = setTimeout(() => { console.log("  FAIL 시간 초과"); browser.kill("SIGTERM"); process.exit(1); }, 80000);

async function open(theme) {
  const { targetId } = await call("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
  const command = (m, p) => call(m, p, sessionId);
  const evaluate = async (expression) => {
    const r = await command("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails).slice(0, 600));
    return r.result.value;
  };
  listeners.push(async (msg) => {
    if (msg.method !== "Fetch.requestPaused" || msg.sessionId !== sessionId) return;
    await command("Fetch.fulfillRequest", { requestId: msg.params.requestId, responseCode: 200,
      responseHeaders: [{ name: "Content-Type", value: "text/html; charset=utf-8" }], body: Buffer.from(pageHtml(theme)).toString("base64") });
  });
  await command("Fetch.enable", { patterns: [{ urlPattern: "https://chzzk.naver.com/*" }] });
  await command("Emulation.setDeviceMetricsOverride", { width: 900, height: 700, deviceScaleFactor: 1, mobile: false });
  await command("Page.enable");
  await command("Page.navigate", { url: `https://chzzk.naver.com/live/${CH}` });
  await sleep(300);
  await evaluate(`(0, eval)(${JSON.stringify(MODULE)}); (0, eval)(${JSON.stringify(memoScript)}); window.__memo.open(); true`);
  await sleep(500);
  const center = async (selector) => evaluate(`(() => { const r = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect();
    return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2, right: r.right } : null; })()`);
  const click = async (selector, clickCount = 1) => {
    const p = await center(selector);
    if (!p) throw Error(`없음: ${selector}`);
    for (let n = 1; n <= clickCount; n += 1) {
      await command("Input.dispatchMouseEvent", { type: "mousePressed", x: p.x, y: p.y, button: "left", clickCount: n });
      await command("Input.dispatchMouseEvent", { type: "mouseReleased", x: p.x, y: p.y, button: "left", clickCount: n });
    }
    return p;
  };
  return { evaluate, command, click, center, close: () => call("Target.closeTarget", { targetId }) };
}

const state = (t) => t.evaluate(`({
  rows: [...document.querySelectorAll('.cheese-memo-window [data-memo-text]')].map((i) => i.value),
  stored: (window.__store.cheeseTimelineMemoV1 || []).map((s) => s.channelId.slice(0, 1) + ':' + s.items.length).join(','),
  trash: (window.__store.cheeseTimelineMemoTrash || []).map((e) => e.kind + ':' + e.session.items.length),
  undo: document.querySelector('.cheese-memo-undo')?.textContent || '',
  clear: document.querySelector('.cheese-memo-clear')?.textContent || '',
  trashButton: document.querySelector('.cheese-memo-trash-toggle small')?.textContent || '',
})`);

(async () => {
  try {
    console.log("메모 창");
    const t = await open("light");
    let s = await state(t);
    check(s.rows.join("|") === "첫 장면|둘째 장면|셋째 장면", "저장된 메모 3개를 보인다");
    check(s.trashButton === "", "30일 지난 휴지통 기록은 버려 휴지통 버튼이 없다");

    // 더블클릭 한 번으로는 지워지지 않는다.
    const first = await t.click('[data-memo-clear="one"]', 2);
    await sleep(200);
    s = await state(t);
    check(s.rows.length === 3 && s.stored === "1:3,2:1", "더블클릭 한 번으로는 지워지지 않는다");
    check(/이 방송 메모를 비울까요\?/.test(s.clear), `확인 줄로 바뀐다(${s.clear})`);
    const cancel = await t.center("[data-memo-clear-cancel]");
    const okBtn = await t.center("[data-memo-clear-ok]");
    check(Math.abs(cancel.right - (await t.evaluate("document.querySelector('.cheese-memo-clear').getBoundingClientRect().right"))) < 1 && okBtn.x < cancel.x,
      "확인 줄의 오른쪽 끝(처음 누른 쪽)은 '취소'");
    void first;
    await t.click("[data-memo-clear-cancel]");
    await sleep(100);
    s = await state(t);
    check(/이 방송 비우기/.test(s.clear) && s.rows.length === 3, "취소하면 그대로");
    // 확인 상태가 된 직후(0.5초 안) '비우기'를 눌러도 받지 않는다.
    await t.click('[data-memo-clear="one"]');
    await t.click("[data-memo-clear-ok]");
    await sleep(100);
    s = await state(t);
    check(s.rows.length === 3 && /비울까요/.test(s.clear), "확인 상태 직후 0.5초 안의 '비우기'는 받지 않는다");
    await t.click("[data-memo-clear-cancel]");
    await sleep(100);

    // 확인 → 지움 → 되돌리기
    await t.click('[data-memo-clear="one"]');
    await sleep(600);
    await t.click("[data-memo-clear-ok]");
    await sleep(600);
    s = await state(t);
    check(s.rows.length === 0 && s.stored === "2:1" && s.trash.join() === "one:3", `비우면 휴지통에 들어간다(${s.stored} / ${s.trash})`);
    check(/이 방송 메모 3개를 비웠습니다/.test(s.undo) && s.trashButton === "1", "되돌리기 줄과 휴지통 버튼(1)");
    check(await t.evaluate("!!document.querySelector('[data-memo-add]')"), "비운 뒤에도 바로 '지금 시각 추가'를 쓸 수 있다");
    await t.click("[data-memo-undo]");
    await sleep(600);
    s = await state(t);
    check(s.rows.join("|") === "첫 장면|둘째 장면|셋째 장면" && s.stored === "2:1,1:3" && s.trash.length === 0 && !s.undo, "되돌리기로 그대로 돌아온다");

    // 창을 가장 좁게(320px) 줄여도 줄들이 창 폭을 따라 줄고 오른쪽 버튼이 잘리지 않는다.
    // ⚠ 머리에 휴지통 버튼이 있으면 칸이 365px 에 멈춰 닫기·휴지통·보정·비우기가 창 밖으로 잘렸다.
    await t.click('[data-memo-del="2"]');
    await sleep(300);
    const narrow = await t.evaluate(`(async () => {
      const win = document.querySelector('.cheese-memo-window');
      const before = win.style.width;
      win.style.width = '320px';
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const right = win.getBoundingClientRect().right - 1; // 오른쪽 테두리 안쪽
      const over = ['[data-memo-close]', '[data-memo-trash]', '.cheese-memo-picker', '.cheese-memo-offset', '.cheese-memo-clear',
        '.cheese-memo-head', '.cheese-memo-tools', '.cheese-memo-list', '.cheese-memo-copy']
        .filter((sel) => { const el = win.querySelector(sel); return !el || el.getBoundingClientRect().right > right + 0.5; });
      win.style.width = before;
      return over;
    })()`);
    check(narrow.length === 0, `320px 창에서도 오른쪽 버튼이 창 안에 있다(벗어남: ${narrow.join(", ") || "없음"})`);
    await t.click("[data-memo-undo]");
    await sleep(600);
    check((await state(t)).rows.length === 3, "좁힘 시험용으로 지운 항목을 되돌린다");

    // 항목 ✕ 두 번 → 한 묶음, 되돌리기 줄은 시간이 다 되면 사라진다.
    await t.click('[data-memo-del="0"]');
    await sleep(150);
    await t.click('[data-memo-del="0"]');
    await sleep(600);
    s = await state(t);
    check(s.rows.join("|") === "셋째 장면" && s.trash.join() === "item:2" && /메모 2개를 지웠습니다/.test(s.undo), `잇달아 지운 항목은 한 묶음(${s.trash})`);
    await sleep(1300);
    check(!(await state(t)).undo, "되돌리기 줄은 시간이 지나면 사라진다");

    // 지운 메모 보기에서 되살리기
    await t.click("[data-memo-trash]");
    await sleep(200);
    const trashView = await t.evaluate(`({
      sub: document.querySelector('.cheese-memo-sub').textContent,
      rows: [...document.querySelectorAll('.cheese-memo-trash-row')].map((li) => li.textContent),
      picker: !!document.querySelector('.cheese-memo-picker'),
    })`);
    check(trashView.sub === "지운 메모" && trashView.rows.length === 1 && /가상채널/.test(trashView.rows[0]) && /항목 삭제/.test(trashView.rows[0]) &&
      /메모 2개/.test(trashView.rows[0]) && /0:10 첫 장면/.test(trashView.rows[0]) && !trashView.picker, "지운 메모 목록(채널·종류·개수·앞 내용)");
    if (process.env.SHOT) {
      const shot = await t.command("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(path.join(process.env.SHOT, "memo-trash-light.png"), Buffer.from(shot.data, "base64"));
    }
    await t.click("[data-memo-restore]");
    await sleep(600);
    s = await state(t);
    check(s.rows.join("|") === "첫 장면|둘째 장면|셋째 장면" && s.trash.length === 0 && s.trashButton === "", "되살리면 원래 자리로, 휴지통이 비면 목록 보기를 닫는다");

    // 완전히 삭제: 한 번 더 눌러야 하고, 더블클릭 한 번으로는 지워지지 않는다.
    await t.click('[data-memo-del="0"]');
    await sleep(300);
    await t.click("[data-memo-trash]");
    await sleep(200);
    const deleteAt = await t.center(".cheese-memo-trash-row [data-memo-purge]");
    await t.click(".cheese-memo-trash-row [data-memo-purge]", 2);
    await sleep(200);
    check((await state(t)).trash.length === 1 && (await t.evaluate(`!!document.querySelector('.cheese-memo-trash-row [data-memo-purge-ok]')`)), "완전히 삭제: 더블클릭 한 번으로는 지워지지 않고 확인만 뜬다");
    if (process.env.SHOT) fs.writeFileSync(path.join(process.env.SHOT, "memo-purge-light.png"), Buffer.from((await t.command("Page.captureScreenshot", { format: "png" })).data, "base64"));
    const okAt = await t.center("[data-memo-purge-ok]");
    check(Math.abs(okAt.right - deleteAt.right) < 1.5 && (await t.center("[data-memo-purge-cancel]")).x < okAt.x, "누른 '삭제' 자리에 '완전히 삭제', 그 왼쪽에 '취소'");
    await t.click("[data-memo-purge-cancel]");
    await sleep(100);
    check((await state(t)).trash.length === 1 && (await t.evaluate(`!!document.querySelector('.cheese-memo-trash-row [data-memo-restore]')`)), "취소하면 그대로");
    await t.click(".cheese-memo-trash-row [data-memo-purge]");
    await sleep(600);
    await t.click("[data-memo-purge-ok]");
    await sleep(300);
    s = await state(t);
    check(s.trash.length === 0 && !s.undo && /지운 메모가 없습니다/.test(await t.evaluate("document.querySelector('.cheese-memo-list').textContent")), "한 번 더 누르면 완전히 지우고 되돌리기 줄도 거둔다");
    await t.evaluate(`window.__external({ cheeseTimelineMemoTrash: [1, 2, 3].map((n) => ({ id: 't-all' + n, at: Date.now() - n * 1000, kind: 'one', session: { ...window.__store.cheeseTimelineMemoV1[0], id: 'x' + n } })) }); true`);
    await sleep(300);
    await t.click(".cheese-memo-trash-bar [data-memo-purge]");
    await sleep(600);
    await t.click("[data-memo-purge-ok]");
    await sleep(300);
    check((await state(t)).trash.length === 0, "모두 비우기로 지운 메모를 한꺼번에 지운다");
    await t.click("[data-memo-trash]");
    await sleep(200);

    // 항목을 지워도 보던 자리 그대로, 되돌리기 줄은 ✕ 로 닫는다.
    await t.evaluate(`window.__external({ cheeseTimelineMemoV1: [{ ...window.__store.cheeseTimelineMemoV1.find((x) => x.channelId === ${JSON.stringify(CH)}),
      items: Array.from({ length: 80 }, (_, i) => ({ sec: i * 10, text: '줄 ' + i, at: 1000 + i })) }] }); true`);
    await sleep(300);
    const scroll = await t.evaluate(`(() => { const l = document.querySelector('.cheese-memo-list'); l.scrollTop = 900; return l.scrollTop; })()`);
    const target = await t.evaluate(`(() => { const l = document.querySelector('.cheese-memo-list').getBoundingClientRect();
      return [...document.querySelectorAll('[data-memo-del]')].find((b) => b.getBoundingClientRect().top > l.top + 40).dataset.memoDel; })()`);
    await t.click(`[data-memo-del="${target}"]`);
    await sleep(300);
    const after = await t.evaluate("document.querySelector('.cheese-memo-list').scrollTop");
    check(scroll > 500 && Math.abs(after - scroll) < 2, `항목을 지워도 보던 자리 그대로(${scroll} → ${after})`);
    await t.click("[data-memo-undo-close]");
    s = await state(t);
    check(!s.undo && s.trash.join() === "item:1", "되돌리기 줄은 ✕ 로 닫고, 지운 메모는 남는다");
    await t.click("[data-memo-trash]");
    await sleep(200);
    check((await t.evaluate("document.querySelector('.cheese-memo-list').scrollTop")) === 0, "지운 메모 목록은 맨 위부터 보인다");
    await t.click("[data-memo-restore]");
    await sleep(600);
    await t.evaluate(`window.__external({ cheeseTimelineMemoV1: ${JSON.stringify(seed.cheeseTimelineMemoV1)} }); true`);
    await sleep(300);

    // 파일로 저장
    await t.command("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: downloads });
    await t.click("[data-memo-save]");
    let file = "";
    for (let i = 0; i < 30 && !file; i += 1) {
      await sleep(100);
      file = fs.readdirSync(downloads).find((f) => f.endsWith(".txt")) || "";
    }
    const body = file ? fs.readFileSync(path.join(downloads, file), "utf8") : "";
    check(/^타임라인메모_가상채널_\d{8}-\d{4}\.txt$/.test(file) && body.includes("0:10 첫 장면\n1:10 둘째 장면\n2:10 셋째 장면"), `파일로 저장(${file})`);

    // 다른 곳(설정)에서 지운 것을 반영한다.
    await t.evaluate(`window.__external({ cheeseTimelineMemoV1: window.__store.cheeseTimelineMemoV1.filter((x) => x.channelId !== ${JSON.stringify(CH)}) }); true`);
    await sleep(300);
    s = await state(t);
    check(s.rows.length === 0, "설정에서 지운 것이 떠 있는 창에도 반영된다");

    // 입력 중 자기 저장으로 다시 그리지 않는다(커서 유지).
    await t.click("[data-memo-add]");
    await sleep(100);
    await t.command("Input.insertText", { text: "새 메모" });
    await sleep(700);
    const focus = await t.evaluate("document.activeElement?.dataset?.memoText ?? null");
    check(focus === "0" && (await state(t)).stored.includes("1:1"), "입력 중에는 저장해도 커서가 그대로");
    await t.close();

    if (process.env.SHOT) {
      const d = await open("dark");
      await d.click('[data-memo-del="1"]');
      await sleep(300);
      let shot = await d.command("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(path.join(process.env.SHOT, "memo-undo-dark.png"), Buffer.from(shot.data, "base64"));
      await d.click('[data-memo-clear="one"]');
      await sleep(200);
      shot = await d.command("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(path.join(process.env.SHOT, "memo-confirm-dark.png"), Buffer.from(shot.data, "base64"));
      await d.close();
    }
  } catch (error) {
    console.log("  FAIL " + error.message);
    failed += 1;
  }
  clearTimeout(deadline);
  browser.kill("SIGTERM");
  console.log(failed ? `\n${failed}개 실패` : "\n전부 통과");
  process.exit(failed ? 1 : 0);
})();

// 검색창 한영 오타 제안(koreanTypoHint.js): 변환 규칙과 자동완성 상자 안에서의 동작.
//
// 증상: 한영 전환을 하지 않고 dnjfemzjq 처럼 치면 치지직 자동완성이 비어 '최근 검색어' 화면이 나온다.
// 실측(2026-12-24): 결과가 있으면 상자는 ul + _footer_, 없으면 _header_ + ul·_empty_ + _footer_,
//   자동저장을 끄면 _empty_ + _footer_. 요청은 마지막 입력 약 200ms 뒤, 그동안 앞 화면이 남는다.
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const SRC = read("src/koreanTypoHint.js");
let passed = 0;
const check = (ok, label) => { assert.ok(ok, label); passed += 1; console.log(`  PASS ${label}`); };
const same = (actual, expected, label) => { assert.deepEqual(actual, expected, label); passed += 1; console.log(`  PASS ${label}`); };

// 1) 변환 규칙
const ctx = {};
vm.runInNewContext(SRC, ctx);
const { convert, suggest, objectParticle } = ctx.CheeseKoreanTypoHint;
const table = (fn, rows, label) => same(rows.map(([from]) => fn(from)), rows.map(([, to]) => to), label);
table(suggest, [["dnjfemzjq", "월드컵"], ["endrmfp", "둥그레"], ["zkfls", "카린"], ["clwlwlr", "치지직"]], "한영 전환 없이 친 말을 한글로 바꾼다");
table(suggest, [["faker", ""], ["lck", ""], ["game", ""], ["minecraft", ""]], "낱자모가 남는 영어 단어에는 뜨지 않는다");
table(convert, [["Rkr", "깍"], ["QkQk", "빠빠"], ["EkWk", "따짜"], ["gkTdj", "핬어"], ["dO", "얘"], ["dP", "예"], ["DKSSUD", "안녕"]],
  "Shift 글쇠(ㄲ·ㅃ·ㄸ·ㅉ·ㅆ·ㅒ·ㅖ), 나머지 대문자는 소문자와 같다");
table(convert, [["rhk", "과"], ["dho", "왜"], ["dhl", "외"], ["dnj", "워"], ["dnp", "웨"], ["dnl", "위"], ["dml", "의"]], "겹모음");
table(convert, [["ahrt", "몫"], ["dkswek", "앉다"], ["aksgdl", "많이"], ["ekfr", "닭"], ["tkfa", "삶"], ["duejfq", "여덟"], ["ehfh", "도로"],
  ["gkfxek", "핥다"], ["dmfvek", "읊다"], ["dlfgdj", "잃어"], ["rkqt", "값"]], "겹받침");
table(convert, [["ekfrdl", "닭이"], ["ekfrl", "달기"], ["rkqtl", "갑시"], ["rktl", "가시"], ["rkRk", "가까"], ["rkTek", "갔다"]],
  "모음이 이어지면 받침이 다음 글자 첫소리로 넘어간다");
table(suggest, [["dkssud gktpdy", "안녕 하세요"], ["2026 dnjfemzjq", "2026 월드컵"], ["dnjfemzjq2", "월드컵2"], ["  zkfls ", "카린"]],
  "띄어쓰기·숫자가 섞인 말");
table(convert, [["r", ""], ["k", ""], ["rkE", ""], ["dkssud k", ""], ["rkrr", ""]], "낱자모가 남으면 바꾸지 않는다");
table(suggest, [["rk", ""], ["go", ""], ["to", ""], ["god", ""], ["go to", ""], ["rkd", ""]], "한 글자짜리(영어 단어와 우연히 맞음)는 제안하지 않는다");
table(suggest, [["월드컵", ""], ["dnjfem컵", ""], ["2026", ""], ["", ""], [null, ""]], "한글이 이미 있거나 영문이 없으면 제안하지 않는다");
table(objectParticle, [["월드컵", "을"], ["둥그레", "를"], ["카린", "을"], ["월드컵 2", "를"], ["월드컵 3", "을"], ["월드컵 2026", "을"], ["하세요!", "를"]],
  "'을/를'은 받침(숫자는 읽는 소리)에 맞춘다");

// 2) 설정·매니페스트
const settings = read("src/settings.js");
const html = read("settings.html");
check(/data-feature="searchKoreanTypoHint"/.test(html) && /"searchKoreanTypoHint",/.test(settings.slice(settings.indexOf("const DEFAULT_CHECKED"), settings.indexOf("const DEFAULT_CHECKED") + 4000)),
  "설정 스위치가 있고 켜진 상태로 시작한다");
const row = html.slice(html.indexOf('data-new-feature="search-korean-typo-hint"'), html.indexOf('data-feature="searchKoreanTypoHint"'));
check(/data-settings-search-aliases="[^"]*한영/.test(row) && !/기본 (켬|끔|켜짐|꺼짐)/.test(row), "NEW 배지·검색 별칭이 있고 설명에 기본값을 쓰지 않는다");
check(html.lastIndexOf("data-panel=", html.indexOf('data-feature="searchKoreanTypoHint"')) === html.indexOf('data-panel="search"'), "검색 탭에 있다");
const entry = JSON.parse(read("manifest.json")).content_scripts.find((item) => item.js.includes("src/koreanTypoHint.js"));
check(entry && !entry.all_frames && entry.css?.includes("src/koreanTypoHint.css"), "최상위 프레임에만 넣는다");
check(!/fetch\(|XMLHttpRequest|sendMessage|storage\.local\.set|localStorage/.test(SRC), "검색 API 를 부르거나 입력을 저장·전송하지 않는다");

// 3) 화면: 치지직 상자를 흉내 낸 React 꼴(상태가 바뀌면 자기 노드만 지우고 다시 붙인다)
const page = `<!doctype html><meta charset="utf-8"><style>${read("src/content.css")}${read("src/koreanTypoHint.css")}
body{margin:20px}#wrap{width:400px;position:relative}._autocomplete_x{position:absolute;top:42px;width:100%;background:#fff}</style>
<div id="wrap" class="_container_x"><form><input id="search-input" autocomplete="off" value=""><button type="reset">x</button></form></div><p id="out" style="margin-top:450px">바깥</p>
<script>
window.changeListeners = []; window.saved = {};
window.chrome = { storage: { local: { get: async () => JSON.parse(JSON.stringify(saved)) }, onChanged: { addListener: (f) => changeListeners.push(f) } } };
window.setHidden = (flags) => { saved = { cheeseFeatureHidden: flags }; changeListeners.forEach((f) => f({ cheeseFeatureHidden: {} }, "local")); };
const $ = (s) => document.querySelector(s);
const wrap = $("#wrap"), input = $("#search-input");
window.results = { faker: 3, "월드컵": 10, "gksrmf": 2 }; window.delay = 100; window.off = false; window.queries = []; window.submits = 0;
let box = null, mine = [], timer = 0;
const el = (tag, cls, text) => { const e = document.createElement(tag); e.className = cls; if (text) e.textContent = text; return e; };
const paint = (count) => { if (!box) return; mine.forEach((n) => box.removeChild(n)); mine = [];
  if (count) { const ul = el("ul", "_list_x"); for (let i = 0; i < count; i++) ul.append(el("li", "_channel_x", "결과")); mine.push(ul); }
  else if (off) mine.push(el("div", "_empty_x", "꺼져있습니다")); else mine.push(el("div", "_header_x", "최근 검색어"), el("div", "_empty_x", "없습니다"));
  mine.push(el("div", "_footer_x", "닫기")); mine.forEach((n) => box.appendChild(n)); };
window.painted = () => mine.length && mine.every((n) => n.parentNode === box);
const ask = () => { input.setAttribute("value", input.value); clearTimeout(timer); const q = input.value;
  timer = setTimeout(() => { if (q) queries.push(q); setTimeout(() => { if (input.value === q) paint(results[q] || 0); }, delay); }, 200); };
input.addEventListener("focus", () => { if (box) return; box = el("div", "_autocomplete_x"); mine = []; wrap.append(box); paint(0); ask(); });
input.addEventListener("input", ask);
document.addEventListener("click", (e) => { if (box && !wrap.contains(e.target)) { box.remove(); box = null; } });
$("form").addEventListener("submit", (e) => { e.preventDefault(); submits++; });
$("form").addEventListener("reset", (e) => { e.preventDefault(); input.value = ""; input.setAttribute("value", ""); paint(0); });
window.state = () => { const rows = [...document.querySelectorAll(".cheese-korean-typo-hint")];
  return { rows: rows.length, text: rows[0]?.querySelector(".cheese-korean-typo-text").textContent || "", first: rows[0] ? rows[0] === box?.firstElementChild : null,
    value: input.value, focus: document.activeElement.id || document.activeElement.className || document.activeElement.tagName, open: Boolean(box),
    caret: [input.selectionStart, input.selectionEnd], list: box?.querySelectorAll("li").length ?? 0, ok: Boolean(painted()) }; };
</script><script>${SRC}</script>`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cheese-typo-"));
const file = path.join(dir, "page.html");
fs.writeFileSync(file, page);
const chrome = spawn(process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ["--headless=new", "--remote-debugging-pipe", "--no-first-run", "--window-size=700,700", `--user-data-dir=${dir}/p`],
  { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
let seq = 0;
let buffer = Buffer.alloc(0);
const pending = new Map();
chrome.stdio[4].on("data", (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  for (let i; (i = buffer.indexOf(0)) >= 0; ) {
    const message = JSON.parse(buffer.subarray(0, i));
    buffer = buffer.subarray(i + 1);
    pending.get(message.id)?.(message);
    pending.delete(message.id);
  }
});
const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  pending.set(++seq, (m) => (m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result)));
  chrome.stdio[3].write(`${JSON.stringify({ id: seq, method, params, sessionId })}\0`);
});
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

(async () => {
  const { targetId } = await call("Target.createTarget", { url: `file://${file}` });
  const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
  const s = (method, params) => call(method, params, sessionId);
  const ev = async (expression) => {
    const r = await s("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description);
    return r.result.value;
  };
  for (let i = 0; i < 50 && !(await ev("document.readyState === 'complete' && typeof state === 'function'")); i += 1) await wait(100);
  const click = async (selector) => {
    const [x, y] = await ev(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return [r.x + 20, r.y + r.height / 2]; })()`);
    for (const type of ["mousePressed", "mouseReleased"]) await s("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
  };
  const key = async (name, vk, text) => {
    await s("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", key: name, code: name, windowsVirtualKeyCode: vk, text });
    await s("Input.dispatchKeyEvent", { type: "keyUp", key: name, code: name, windowsVirtualKeyCode: vk });
  };
  const type = async (text) => { await ev("input.select()"); await s("Input.insertText", { text }); };
  const settled = async () => { await wait(600); return ev("state()"); };

  await click("#search-input");
  await type("dnjfemzjq");
  same((await ev("state()")).rows, 0, "입력 직후에는 아직 보이지 않는다(결과를 기다린다)");
  let st = await settled();
  same([st.rows, st.text, st.first, st.ok], [1, "월드컵을 찾으시나요?", true, true], "결과가 비면 상자 맨 위에 한 줄이 나온다");
  same(await ev(`(() => { const r = document.querySelector(".cheese-korean-typo-hint"); return [r.querySelector(".cheese-korean-typo-key").textContent, r.getAttribute("aria-description")]; })()`),
    ["Tab", "검색창에서 Tab 키를 눌러도 바뀝니다"], "오른쪽에 누를 키(Tab)를 보인다");
  await type("endrmfp");
  st = await settled();
  same([st.rows, st.text], [1, "둥그레를 찾으시나요?"], "이어서 치면 같은 줄의 말만 바뀐다");
  await key("ArrowDown", 40);
  same([(await ev("state()")).focus, (await ev("state()")).value], ["search-input", "endrmfp"], "방향키는 우리 줄로 가지 않는다");
  await key("Enter", 13, "\r");
  same([await ev("submits"), (await ev("state()")).value], [1, "endrmfp"], "입력창의 Enter 는 원래대로 친 말로 검색한다");

  // 누르기: 실제 마우스
  await type("dnjfemzjq");
  await settled();
  await ev("queries.length = 0");
  await click(".cheese-korean-typo-hint");
  st = await ev("state()");
  same([st.value, st.focus, st.open, st.rows, st.caret], ["월드컵", "search-input", true, 0, [3, 3]],
    "누르면 글자만 바뀌고 포커스·상자를 유지하며 커서는 끝에 있다");
  st = await settled();
  same([st.list, st.ok, await ev("queries"), await ev("submits")], [10, true, ["월드컵"], 1], "치지직이 자동완성을 다시 띄우고 검색은 실행하지 않는다");

  // 키보드: 입력창에서 Tab 이면 바로 바뀌고 이어 칠 수 있다
  await type("clwlwlr");
  await settled();
  await key("Tab", 9);
  st = await ev("state()");
  same([st.value, st.focus, st.open, st.rows, st.caret, await ev("submits")], ["치지직", "search-input", true, 0, [3, 3], 1],
    "입력창에서 Tab 을 누르면 글자가 바뀌고 포커스는 그대로다");
  await s("Input.insertText", { text: " 컵" });
  same((await ev("state()")).value, "치지직 컵", "바꾼 뒤 바로 이어 칠 수 있다");
  await key("Tab", 9);
  same((await ev("state()")).focus === "search-input", false, "제안이 없을 때 Tab 은 원래대로 다음 단추로 간다");
  await click("#search-input");
  await type("clwlwlr");
  await settled();
  await s("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9, modifiers: 8 });
  same((await ev("state()")).value, "clwlwlr", "Shift+Tab 은 바꾸지 않는다");
  await click("#search-input");
  await type("zkfls");
  await settled();
  await ev("document.querySelector('.cheese-korean-typo-hint').focus()");
  same((await ev("state()")).focus, "cheese-korean-typo-hint", "줄에도 포커스를 둘 수 있다");
  await key("Enter", 13, "\r");
  st = await ev("state()");
  same([st.value, st.focus, await ev("submits")], ["카린", "search-input", 1], "줄에서 Enter 를 누르면 입력창으로 돌아온다");

  // 결과가 있는 검색어·늦게 온 결과
  await type("faker");
  same((await settled()).rows, 0, "faker 에는 뜨지 않는다");
  await type("gksrmf");
  same((await settled()).rows, 0, "한글로 바뀌어도 자동완성 결과가 있으면 뜨지 않는다");
  await type("dnjfemzjq");
  await settled();
  await ev("results['rkskek'] = 4, delay = 700");
  await type("rkskek");
  await wait(500);
  same((await ev("state()")).text, "가나다를 찾으시나요?", "결과가 늦으면 먼저 보이고");
  await wait(700);
  st = await ev("state()");
  same([st.rows, st.list, st.ok], [0, 4, true], "결과가 오면 줄을 거둔다");
  await ev("delay = 100");

  // 다시 그리기·닫기·열기·지우기·끄기
  await type("dnjfemzjq");
  await settled();
  await ev("paint(0); paint(0)");
  st = await settled();
  same([st.rows, st.first, st.ok], [1, true, true], "상자를 여러 번 다시 그려도 줄은 하나이고 치지직 노드는 그대로다");
  await ev("off = true; paint(0)");
  same((await settled()).rows, 1, "최근 검색어 자동저장을 꺼 둔 상자에도 나온다");
  await ev("off = false");
  await click("#out");
  same([(await ev("state()")).open, (await ev("state()")).rows], [false, 0], "바깥을 누르면 상자와 함께 사라진다");
  await ev("document.activeElement.blur()");
  await click("#search-input");
  same((await settled()).rows, 1, "다시 열면 다시 나온다");
  await ev("document.querySelector('[type=reset]').click()");
  same((await settled()).rows, 0, "지우기 단추로 비우면 사라진다");
  await type("dnjfemzjq");
  await settled();
  await ev("setHidden({ searchKoreanTypoHint: false })");
  same((await settled()).rows, 0, "설정을 끄면 바로 사라진다");
  await ev("setHidden({ searchKoreanTypoHint: true })");
  same((await settled()).rows, 1, "다시 켜면 나온다");
  await type("dkssudgktpdy".repeat(8));
  await settled();
  const fit = await ev(`(() => { const r = document.querySelector(".cheese-korean-typo-hint"), t = r.querySelector(".cheese-korean-typo-text > span"), c = r.querySelector(".cheese-korean-typo-key");
    return [r.getBoundingClientRect().height, r.scrollWidth <= r.clientWidth, t.getBoundingClientRect().right <= c.getBoundingClientRect().left]; })()`);
  same(fit, [44, true, true], "긴 말은 말만 줄이고 한 줄을 지킨다");

  console.log(`전부 통과 (${passed})`);
})().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => {
  chrome.once("exit", () => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  chrome.kill();
});

// 페이지 점검(init) 건너뛰기 판정: 치지직이 넣은 카드를 '확장이 만든 변화'로 잘못 보지 않는다.
//
// 증상(2026-11-14 실기기 로그): 검색 채널 탭에서 '채널 더보기'로 카드 6개가 추가된 뒤 30초 동안
//   '채팅' 버튼·프로필 모서리 표식이 하나도 붙지 않았다(chat 7 → 7, radius 7 → 7, 목록 안 즐겨찾기 버튼 2개).
// 원인: isCheeseSearchOnlyMutation 이 바뀐 위치(mutation.target)에도 '안쪽에 확장 요소가 있으면 확장 것'
//   (querySelector) 판정을 썼다. 목록 안 팔로잉 채널 카드에 확장 즐겨찾기 버튼이 있으면, 새 카드가 붙은
//   변화가 통째로 무시됐다. 조용한 검색 페이지에서는 그 뒤로 점검을 깨울 변화가 없었다.
const { spawn } = require("node:child_process");
const { mkdtempSync, rmSync, readFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");

const SRC = readFileSync(join(__dirname, "..", "src", "content.js"), "utf8");
const sliceFn = (name) => {
  const at = SRC.indexOf(`  function ${name}(`);
  if (at < 0) throw Error(`함수를 찾지 못했다: ${name}`);
  return SRC.slice(at, SRC.indexOf("\n  }\n", at) + 4);
};
const selStart = SRC.indexOf("  const CHEESE_SEARCH_MUTATION_IGNORE_SELECTOR = [");
const selEnd = SRC.indexOf('].join(",");', selStart);
if (selStart < 0 || selEnd < 0) throw Error("무시 선택자를 찾지 못했다");
const tooltipConst = SRC.match(/  const LIVE_DETAIL_START_TOOLTIP_CLASS =[^;]+;/)?.[0];
if (!tooltipConst) throw Error("LIVE_DETAIL_START_TOOLTIP_CLASS 를 찾지 못했다");
const code = [tooltipConst, SRC.slice(selStart, selEnd + '].join(",");'.length), sliceFn("isCheeseSearchOwnedNode"), sliceFn("isCheeseSearchOnlyMutation")].join("\n");

const dir = mkdtempSync(join(tmpdir(), "cheese-smi-"));
const chrome = spawn(process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ["--headless=new", "--disable-gpu", "--no-first-run", "--remote-debugging-pipe", `--user-data-dir=${dir}`, "about:blank"],
  { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
const out = chrome.stdio[3], inp = chrome.stdio[4];
let id = 0, buf = "";
const pending = new Map();
inp.on("data", (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf("\0")) >= 0) {
    const m = JSON.parse(buf.slice(0, i));
    buf = buf.slice(i + 1);
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id);
      pending.delete(m.id);
      m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result);
    }
  }
});
const call = (method, params = {}, sessionId) => new Promise((res, rej) => {
  const m = { id: ++id, method, params };
  if (sessionId) m.sessionId = sessionId;
  pending.set(m.id, { res, rej });
  out.write(JSON.stringify(m) + "\0");
});
let failed = 0;
const check = (ok, name) => {
  if (ok) console.log(`  PASS ${name}`);
  else {
    failed += 1;
    console.log(`  FAIL ${name}`);
  }
};
(async () => {
  const { targetId } = await call("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
  const ev = async (expression) => {
    const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId);
    if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails));
    return r.result.value;
  };
  const res = await ev(`(async () => {
    ${code}
    const card = (fav) => '<div class="_container_x"><a class="_thumbnail_x" href="/' + "a".repeat(32) + '"><img></a><div class="_control_x"><div class="_follow_x"><button>팔로우</button></div>' + (fav ? '<button class="cheese-cf-page-favorite"></button>' : "") + '</div></div>';
    document.body.innerHTML = '<div class="_list_x">' + card(true) + card(false) + '</div><div class="cheese-search-shell"><div class="inner"></div></div>';
    const list = document.querySelector("._list_x");
    const records = async (fn) => {
      const got = [];
      const mo = new MutationObserver((rs) => got.push(...rs));
      mo.observe(document.body, { childList: true, subtree: true });
      fn();
      await new Promise((r) => setTimeout(r));
      mo.disconnect();
      return got;
    };
    // 1) 치지직이 목록에 새 카드를 붙인다(목록 안에는 확장 즐겨찾기 버튼이 있다).
    const nativeAdd = await records(() => list.insertAdjacentHTML("beforeend", card(false) + card(false)));
    // 2) 확장이 카드 안에 자기 버튼을 넣는다.
    const ownAdd = await records(() => { const b = document.createElement("button"); b.className = "cheese-cf-page-favorite"; list.querySelectorAll("._control_x")[1].append(b); });
    // 3) 확장 화면(.cheese-search-shell) 안에서 바뀐다.
    const shellAdd = await records(() => document.querySelector(".cheese-search-shell .inner").append(document.createElement("span")));
    return {
      native: nativeAdd.length && nativeAdd.every(isCheeseSearchOnlyMutation),
      own: ownAdd.length && ownAdd.every(isCheeseSearchOnlyMutation),
      shell: shellAdd.length && shellAdd.every(isCheeseSearchOnlyMutation),
    };
  })()`);
  check(res.native === false, "목록 안에 확장 즐겨찾기 버튼이 있어도, 치지직이 붙인 새 카드는 점검을 부른다");
  check(res.own === true, "확장이 카드 안에 자기 버튼을 넣은 변화는 건너뛴다");
  check(res.shell === true, "확장 화면 안에서 바뀐 변화는 건너뛴다");
  chrome.kill();
  await new Promise((r) => setTimeout(r, 300)); // 브라우저가 프로필 폴더를 다 놓은 뒤 지운다
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {}
  if (failed) {
    console.log(`\n${failed}개 실패`);
    process.exit(1);
  }
  console.log("\n전부 통과");
})().catch((e) => {
  console.error(e);
  chrome.kill();
  process.exit(1);
});

// 즐겨찾기 버튼: '팔로잉' 버튼에 마우스를 올려도 사라지지 않는다.
//
// 증상(2026-11-14): 검색 결과 '팔로잉' 버튼에 호버하면 오른쪽 끝 즐겨찾기 버튼이 사라졌다가 호버를 풀면 다시 생겼다.
// 원인(치지직 번들): 버튼 부품(_container_hkeol_)은 호버·포커스 때 버튼 '안'에 말풍선
//   span._label_hkeol_._bottom_hkeol_ 을 붙인다. '팔로잉' 버튼이면 언팔로우 안내가 붙어, 글자 끝이 '팔로잉'인
//   버튼을 찾는 findFollowingActionButtons 가 그 카드를 놓쳤고, 쓰이지 않는 즐겨찾기 버튼으로 지워졌다.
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
const code = [sliceFn("normalizeActionButtonText"), sliceFn("getStableActionButtonText"), sliceFn("findFollowingActionButtons")].join("\n");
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
  const res = await ev(`(() => {
    ${code}
    const icon = '<svg width="20" height="20"><path d="M0 0"/></svg>';
    document.body.innerHTML =
      '<div class="_control_x"><div class="_follow_x"><button class="_container_hkeol_2 _medium_hkeol_44">' + icon + '<span class="blind">가상채널</span>팔로잉</button></div></div>';
    const button = document.querySelector("button");
    const before = getStableActionButtonText(button);
    // 호버: 치지직이 버튼 안에 말풍선을 붙인다.
    button.insertAdjacentHTML("beforeend", '<span class="_label_hkeol_144 _bottom_hkeol_164">언팔로우</span>');
    const hovered = getStableActionButtonText(button);
    const found = findFollowingActionButtons(document.body).length;
    return { before, hovered, found };
  })()`);
  check(res.hovered === res.before && /팔로잉$/.test(res.hovered), `호버 말풍선 글자는 버튼 글자에서 뺀다 (${res.before} / ${res.hovered})`);
  check(res.found === 1, "호버 중에도 '팔로잉' 버튼을 찾는다(즐겨찾기 버튼이 지워지지 않는다)");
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

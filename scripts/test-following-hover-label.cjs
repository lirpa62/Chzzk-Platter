// 즐겨찾기 버튼: '팔로잉' 버튼에 마우스를 올려도 사라지지 않는다.
//
// 증상(2026-11-14): 검색 결과 '팔로잉' 버튼에 호버하면 오른쪽 끝 즐겨찾기 버튼이 사라졌다가 호버를 풀면 다시 생겼다.
// 원인(치지직 번들): 버튼 부품(_container_hkeol_)은 호버·포커스 때 버튼 '안'에 말풍선
//   span._label_hkeol_._bottom_hkeol_ 을 붙인다. '팔로잉' 버튼이면 언팔로우 안내가 붙어, 글자 끝이 '팔로잉'인
//   버튼을 찾는 findFollowingActionButtons 가 그 카드를 놓쳤고, 쓰이지 않는 즐겨찾기 버튼으로 지워졌다.
// 증상(2026-11-24): 라이브 '팔로잉' 버튼에 호버하면 타임라인 메모 버튼이 사라졌다 나타났다(즐겨찾기 버튼이 없을 때).
// 원인: 라이브 액션 버튼(_container_vgt54_) 말풍선은 _label_vgt54_588 _label_top_vgt54_606 _label_center_vgt54_615
//   꼴이라(실측) _top_ 만 보던 판정이 걸러 내지 못했다.
// 우리 버튼(즐겨찾기·타임라인 메모)의 말풍선도 같은 치지직 말풍선을 쓴다(setNativeButtonTip).
// 증상(2026-11-27): 좁은 화면에서 접은 ⋮ 버튼에 마우스를 올려 두면 화면이 깜빡였다.
// 원인: 가운데 말풍선이 바깥 스크롤 칸 끝을 넘어 막대가 생기고 줄이 다시 배치돼 버튼이 마우스 밑에서 비켜났다.
//   떼면 돌아오고 다시 붙는 고리가 약 15ms 마다 돌았다(다시보기 실측 2초 262번). 말풍선을 칸 안으로 당긴다.
// 증상(2026-12-24): 헤더 라운지 소식 버튼 말풍선이 버튼 안에서 세로로 줄바꿈되고 아이콘이 왼쪽으로 밀렸다.
// 원인: 헤더에서 처음 보이는 _label_ 요소의 클래스를 빌렸는데, 새로 생긴 '연말결산' 버튼의 글자가 _label_ 이었다.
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
const constLine = (name) => {
  const m = SRC.match(new RegExp(`\\n  const ${name} = [^\\n]*`));
  if (!m) throw Error(`상수를 찾지 못했다: ${name}`);
  return m[0];
};
const code = [sliceFn("normalizeActionButtonText"), sliceFn("getStableActionButtonText"), sliceFn("findFollowingActionButtons"),
  constLine("NATIVE_BUTTON_LABEL_CLASS"), constLine("nativeButtonLabelClasses"), sliceFn("findNativeButtonLabelClass"), sliceFn("fitNativeButtonTip"), sliceFn("setNativeButtonTip")].join("\n");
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

  // 라이브 액션 버튼(vgt54) 말풍선 + 우리 버튼의 치지직 말풍선
  await call("Emulation.setDeviceMetricsOverride", { width: 800, height: 400, deviceScaleFactor: 1, mobile: false }, sessionId);
  const live = await ev(`(() => {
    ${code}
    window.__tip = { setNativeButtonTip };
    // 치지직 스타일시트(이름은 실측 꼴, 해시는 지어낸 값). 말풍선은 버튼 위 가운데.
    document.head.insertAdjacentHTML("beforeend", '<style>._container_zz9q1_2{position:relative;width:40px;height:40px;margin:80px} ._label_zz9q1_588{position:absolute;background:rgb(46,48,51);color:#fff;font-size:12px;white-space:nowrap;padding:0 9px} ._label_top_zz9q1_606{bottom:40px} ._label_center_zz9q1_615{left:50%;transform:translateX(-50%)}</style>');
    document.body.innerHTML =
      '<div class="_control_x" style="display:flex"><button class="_container_zz9q1_2 _primary_zz9q1_30"><span class="blind">가상채널</span>팔로잉</button>' +
      '<button id="mine" class="_container_zz9q1_2 _icon_container_zz9q1_415">M</button></div>';
    const follow = document.querySelector("button");
    const before = getStableActionButtonText(follow);
    follow.insertAdjacentHTML("beforeend", '<span class="_label_zz9q1_588 _label_top_zz9q1_606 _label_center_zz9q1_615">팔로우 해제</span>');
    const hovered = getStableActionButtonText(follow);
    const found = findFollowingActionButtons(document.body).length;
    follow.querySelector("span[class*=_label_]").remove();
    setNativeButtonTip(document.getElementById("mine"), "타임라인 메모");
    const r = document.getElementById("mine").getBoundingClientRect();
    return { before, hovered, found, x: r.left + r.width / 2, y: r.top + r.height / 2, title: document.getElementById("mine").title };
  })()`);
  check(live.hovered === live.before && live.found === 1, `라이브 말풍선(_label_top_)도 버튼 글자에서 뺀다 (${live.before} / ${live.hovered})`);
  check(live.title === "타임라인 메모", "말풍선 클래스를 찾기 전에는 title 로 대신한다");
  await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: live.x, y: live.y }, sessionId);
  await new Promise((r) => setTimeout(r, 150));
  const shown = await ev(`(() => { const b = document.getElementById("mine"); const l = b.querySelector(".cheese-native-label");
    return { cls: l?.className || "", text: l?.textContent || "", title: b.getAttribute("title"), above: l ? l.getBoundingClientRect().bottom <= b.getBoundingClientRect().top + 1 : false,
    centered: l ? Math.abs((l.getBoundingClientRect().left + l.getBoundingClientRect().right) / 2 - (b.getBoundingClientRect().left + b.getBoundingClientRect().right) / 2) <= 1 : false }; })()`);
  check(shown.cls === "_label_zz9q1_588 _label_top_zz9q1_606 _label_center_zz9q1_615 cheese-native-label" && shown.text === "타임라인 메모" && shown.title === null && shown.above,
    `호버하면 스타일시트에서 찾은 치지직 말풍선을 버튼 위에 붙이고 title 은 뗀다 ${JSON.stringify(shown)}`);
  await ev(`__tip.setNativeButtonTip(document.getElementById("mine"), "전용 팔로잉 즐겨찾기 해제"); true`);
  check(await ev(`document.querySelector("#mine .cheese-native-label").textContent`) === "전용 팔로잉 즐겨찾기 해제", "떠 있는 동안 글자를 바꾸면 말풍선도 바뀐다");
  await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: 700, y: 350 }, sessionId);
  await new Promise((r) => setTimeout(r, 100));
  check(await ev(`!document.querySelector(".cheese-native-label")`), "벗어나면 말풍선을 뗀다");
  check(shown.centered, `칸 안이면 말풍선은 버튼 가운데에 둔다 ${JSON.stringify(shown)}`);

  // 헤더 버튼(라운지 소식): 헤더에 글자가 _label_ 인 다른 버튼이 있어도 그 모양을 집지 않고 아래쪽 말풍선을 쓴다.
  const head = await ev(`(() => {
    document.head.insertAdjacentHTML("beforeend", '<style>._label_bottom_zz9q1_609{top:calc(100% + 2px)} ._label_yy7k2_64{position:relative}</style>');
    document.body.innerHTML =
      '<header id="header" style="display:flex"><button class="_entrance_yy7k2_24"><span class="_label_yy7k2_64">가상행사</span></button>' +
      '<button id="lounge" class="_container_zz9q1_2 _only_icon_zz9q1_326"><svg width="28" height="28"></svg></button></header>';
    const b = document.getElementById("lounge");
    __tip.setNativeButtonTip(b, "라운지 소식", "bottom");
    const r = b.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: head.x, y: head.y }, sessionId);
  await new Promise((r) => setTimeout(r, 150));
  const below = await ev(`(() => { const b = document.getElementById("lounge"), l = b.querySelector(".cheese-native-label");
    const lr = l?.getBoundingClientRect();
    return { cls: l?.className || "", below: lr ? lr.top >= b.getBoundingClientRect().bottom - 1 : false, oneLine: lr ? lr.height < 30 : false }; })()`);
  check(below.cls === "_label_zz9q1_588 _label_bottom_zz9q1_609 _label_center_zz9q1_615 cheese-native-label" && below.below && below.oneLine,
    `헤더 버튼 말풍선은 버튼 아래에 한 줄로 뜬다(다른 버튼의 _label_ 글자 모양을 집지 않는다) ${JSON.stringify(below)}`);
  check(/setNativeButtonTip\(btn, "라운지 소식", "bottom"\)/.test(SRC), "라운지 소식 버튼이 이 말풍선을 쓴다");
  await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: 700, y: 350 }, sessionId);

  // 스크롤 칸 오른쪽 끝 버튼: 말풍선이 칸을 넘으면 막대가 생겨 버튼이 비켜나고, 다시 붙는 고리로 깜빡였다.
  const edge = await ev(`(() => {
    document.body.innerHTML =
      '<div id="sc" style="position:absolute;left:0;top:0;width:300px;height:300px;overflow:auto">' +
      '<div id="row" style="display:flex;justify-content:flex-end;padding-top:100px">' +
      '<button id="edge" class="_container_zz9q1_2 _icon_container_zz9q1_415" style="margin:0">⋮</button></div></div>';
    // 칸에 가로 막대가 생기면 줄이 아래로 밀려 버튼이 마우스 밑을 벗어나게 한다(실제 페이지의 연쇄를 줄인 꼴).
    const sc = document.getElementById("sc");
    new ResizeObserver(() => { document.getElementById("row").style.paddingTop = (sc.scrollWidth > sc.clientWidth ? 160 : 100) + "px"; }).observe(sc);
    const b = document.getElementById("edge");
    window.__edgeLog = [];
    b.addEventListener("pointerenter", () => __edgeLog.push("enter"));
    b.addEventListener("pointerleave", () => __edgeLog.push("leave"));
    __tip.setNativeButtonTip(b, "치즈 플래터 버튼 더보기");
    const r = b.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: edge.x, y: edge.y }, sessionId);
  await new Promise((r) => setTimeout(r, 400));
  const fit = await ev(`(() => { const sc = document.getElementById("sc"), b = document.getElementById("edge"), l = b.querySelector(".cheese-native-label");
    const lr = l?.getBoundingClientRect(), sr = sc.getBoundingClientRect();
    return { shown: !!l, left: lr && Math.round(lr.left), right: lr && Math.round(lr.right), scRight: Math.round(sr.left + sc.clientWidth),
      overflow: sc.scrollWidth > sc.clientWidth, log: __edgeLog.join(","), above: lr ? lr.bottom <= b.getBoundingClientRect().top + 1 : false }; })()`);
  check(fit.shown && fit.above && !fit.overflow && fit.right <= fit.scRight - 4 + 1,
    `칸 끝 버튼의 말풍선은 칸 안으로 당긴다(막대가 생기지 않는다) ${JSON.stringify(fit)}`);
  check(fit.log === "enter", `칸 끝 버튼에 마우스를 올려 두어도 말풍선을 붙였다 뗐다 하지 않는다 (${fit.log})`);
  await ev(`__tip.setNativeButtonTip(document.getElementById("edge"), "치즈 플래터 버튼 더보기 — 아주 긴 글자로 바꾼 말풍선"); true`);
  const fit2 = await ev(`(() => { const sc = document.getElementById("sc"), l = document.querySelector("#edge .cheese-native-label");
    const lr = l.getBoundingClientRect(), sr = sc.getBoundingClientRect();
    return { right: Math.round(lr.right), scRight: Math.round(sr.left + sc.clientWidth), overflow: sc.scrollWidth > sc.clientWidth }; })()`);
  check(!fit2.overflow && fit2.right <= fit2.scRight - 4 + 1, `떠 있는 동안 글자가 길어져도 칸 안에 둔다 ${JSON.stringify(fit2)}`);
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

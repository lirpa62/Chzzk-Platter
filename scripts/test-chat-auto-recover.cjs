// 채팅 자동 복구(chatRecovery.js): 죽은 채팅 연결을 치지직 채팅 관리자 close() → connect(설정)로 다시 붙인다.
//
// 증상: '채팅을 사용할 수 없습니다.'가 네트워크가 돌아와도 남는다 / 오류 문구 없이 채팅이 멈춘다.
// 원인(번들·헤드리스 실측 2026-11-14): 채팅 API 실패 = 상태 ERROR, 채팅 서버 연결 실패·방송 중 끊김 뒤 SDK
//   재연결 실패 = 상태 CONNECTED + 클라이언트 closed. 치지직은 어느 쪽도 다시 시도하지 않는다.
// 헤드리스 E2E(확장 실림): access-token 차단 → 4.5초 1차(실패) → 15초 뒤 2차 성공·안내 / 계속 차단 시
//   0·15·60초 세 번만 / 소켓 끊고 서버 차단 → 3초 안에 감지, 풀린 뒤 다음 시도에서 복구.
// 이 시험은 스크립트 전체를 가짜 DOM·fiber 와 돌린다.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
const SRC = fs.readFileSync(path.join(ROOT, "src/chatRecovery.js"), "utf8");
let failed = 0;
const check = (ok, name) => {
  if (ok) console.log(`  PASS ${name}`);
  else {
    failed += 1;
    console.log(`  FAIL ${name}`);
  }
};

function makeEl() {
  const listeners = {};
  return {
    style: {},
    attrs: {},
    listeners,
    setAttribute(k, v) { this.attrs[k] = v; },
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    querySelector(sel) { return (this.children ||= {})[sel] ||= makeEl(); },
    remove() { this.removed = true; env.toasts = env.toasts.filter((t) => t !== this); },
  };
}

const env = { now: 0, hidden: false, toasts: [], posted: [], intervals: [], aside: null };

function makeWorld({ status = "ERROR", clientState = null, pending = false, folded = false } = {}) {
  const config = { streamingChannelId: "chA", chatChannelId: "cc1", userIdHash: null, simpleLive: false };
  const manager = {
    status,
    config: status === "ERROR" ? null : config,
    chatClient: clientState ? { state: clientState, _isReconnectPending: pending } : null,
    calls: [],
    connect(cfg) { this.calls.push(["connect", cfg]); this.status = "CONNECTING"; },
    close() { this.calls.push(["close"]); },
    isSameConfig() { return false; },
    getChatConnectStatus() { return this.status; },
    getConfig() { return this.config; },
  };
  const hooks = { memoizedState: false, next: { memoizedState: manager, next: { memoizedState: config, next: { memoizedState: true, next: null } } } };
  const aside = {
    isConnected: true,
    offsetWidth: folded ? 0 : 350,
    offsetHeight: folded ? 0 : 800,
    getBoundingClientRect: () => ({ left: 1250, width: 350, bottom: 900, top: 60 }),
    __reactFiber$test: { memoizedState: null, return: { memoizedState: hooks, return: null } },
  };
  env.aside = aside;
  return { manager, config, aside };
}

const context = {
  window: null,
  location: { pathname: "/live/chA" },
  Date: { now: () => env.now },
  Math,
  Object,
  Array,
  Infinity,
  setTimeout: () => 1,
  clearTimeout: () => {},
  setInterval: (fn, ms) => { env.intervals.push({ fn, ms }); return env.intervals.length; },
  clearInterval: () => {},
  document: {
    get hidden() { return env.hidden; },
    getElementById: (id) => (id === "aside-chatting" ? env.aside : env.toasts.find((t) => t.id === id) || null),
    createElement: () => makeEl(),
    body: { appendChild: (el) => env.toasts.push(el) },
  },
};
const listeners = [];
context.window = {
  innerHeight: 900,
  addEventListener: (type, fn) => type === "message" && listeners.push(fn),
  postMessage: (data) => env.posted.push(data),
};
vm.createContext(context);
vm.runInContext(SRC, context);

const tick = () => env.intervals.find((i) => i.ms === 2000).fn();
const flags = (f) => listeners.forEach((fn) => fn({ source: context.window, data: { source: "cheese-feature-flags", flags: f } }));
const connects = (m) => m.calls.filter((c) => c[0] === "connect").length;

check(env.posted.some((d) => d.source === "cheese-feature-flags-request"), "불러오자마자 기능 플래그를 달라고 한다");

// 1) 플래그를 받기 전에는 쉰다.
let w = makeWorld();
tick(); tick(); tick();
check(connects(w.manager) === 0, "플래그를 받기 전에는 아무것도 하지 않는다");

// 2) API 실패(ERROR): 두 번 이어 보여야 다시 붙인다. 설정은 훅에서 찾는다(관리자 설정은 null).
flags({});
tick();
check(connects(w.manager) === 0, "죽은 상태를 한 번 본 것으로는 움직이지 않는다");
tick();
check(w.manager.calls.map((c) => c[0]).join() === "close,connect" && w.manager.calls[1][1] === w.config,
  "두 번째에 close() → connect(훅의 설정)");

// 3) 계속 실패: 15초·60초 뒤에만, 세 번에서 멈춘다.
w.manager.status = "ERROR";
env.now = 2000; tick();
env.now = 14000; tick();
check(connects(w.manager) === 1, "15초 전에는 다시 시도하지 않는다");
env.now = 15500; tick();
check(connects(w.manager) === 2, "15초 뒤 두 번째");
w.manager.status = "ERROR";
env.now = 50000; tick();
check(connects(w.manager) === 2, "두 번째 뒤 60초 전에는 쉰다");
env.now = 76000; tick();
check(connects(w.manager) === 3, "60초 뒤 세 번째");
w.manager.status = "ERROR";
for (let t = 80000; t < 400000; t += 2000) { env.now = t; tick(); }
check(connects(w.manager) === 3, "세 번 실패하면 이 채널에서는 그만둔다");

// 4) 성공: 연결을 확인한 뒤에만 안내를 띄운다.
env.now = 0;
context.location.pathname = "/live/chB"; // 다른 페이지 → 횟수 초기화
w = makeWorld();
tick(); tick();
check(connects(w.manager) === 1, "새 페이지에서는 다시 처음부터 센다");
check(env.toasts.length === 0, "다시 붙이는 중에는 안내가 없다");
w.manager.status = "CONNECTED";
w.manager.chatClient = { state: "connected" };
env.now = 2000; tick();
check(env.toasts.length === 1 && env.toasts[0].id === "cheese-chat-recover-toast" &&
  /다시 연결했습니다/.test(env.toasts[0].innerHTML), "실제로 연결된 뒤 안내 토스트");
// 다시 보지 않기 → content.js 에 저장을 맡기고 바로 닫는다.
env.toasts[0].children[".cheese-chat-recover-toast-never"].listeners.click[0]();
check(env.toasts.length === 0 && env.posted.some((d) => d.source === "cheese-chat-recover" && d.type === "notice-off"),
  "'다시 보지 않기'는 닫고 content.js 에 끄기를 알린다");

// 5) 소켓 쪽: CONNECTED + closed. SDK 가 보일 때 붙으려고 기다리는 중이면 맡긴다.
context.location.pathname = "/live/chC";
w = makeWorld({ status: "CONNECTED", clientState: "closed", pending: true });
tick(); tick(); tick();
check(connects(w.manager) === 0, "SDK 가 다시 붙을 차례를 기다리는 중(_isReconnectPending)이면 건드리지 않는다");
w.manager.chatClient._isReconnectPending = false;
tick(); tick();
check(connects(w.manager) === 1 && w.manager.calls[1][1] === w.config, "CONNECTED + 클라이언트 closed 면 다시 붙인다");

// 6) 건드리지 않는 경우.
for (const [name, opts, setup] of [
  ["연결 중(CONNECTING)", { status: "CONNECTING" }],
  ["채팅 제한(RESTRICTED)", { status: "RESTRICTED" }],
  ["정상 연결", { status: "CONNECTED", clientState: "connected" }],
  ["SDK 가 다시 붙는 중(connecting)", { status: "CONNECTED", clientState: "connecting" }],
  ["접힌 채팅(멀티뷰 영상 칸 포함)", { folded: true }],
  ["숨은 탭", {}, () => { env.hidden = true; }],
]) {
  context.location.pathname = `/live/${name}`;
  w = makeWorld(opts);
  setup?.();
  tick(); tick(); tick();
  check(connects(w.manager) === 0, `${name}에서는 하지 않는다`);
  env.hidden = false;
}

// 7) 안내 끔 / 기능 끔.
flags({ chatAutoRecoverNotice: false });
context.location.pathname = "/live/noticeOff";
w = makeWorld();
tick(); tick();
w.manager.status = "CONNECTED";
w.manager.chatClient = { state: "connected" };
tick();
check(connects(w.manager) === 1 && env.toasts.length === 0, "안내를 끄면 복구만 하고 토스트는 없다");
flags({ chatAutoRecover: false });
context.location.pathname = "/live/off";
w = makeWorld();
tick(); tick(); tick();
check(connects(w.manager) === 0, "기능을 끄면 다시 붙이지 않는다");

// 8) 모양이 다르면(관리자를 못 찾으면) 아무것도 하지 않는다.
flags({});
context.location.pathname = "/live/shape";
w = makeWorld();
delete w.manager.isSameConfig;
tick(); tick();
check(connects(w.manager) === 0, "관리자 모양이 다르면 손대지 않는다");

console.log("연결");
const MANIFEST = fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8");
const CONTENT = fs.readFileSync(path.join(ROOT, "src/content.js"), "utf8");
const SETTINGS = fs.readFileSync(path.join(ROOT, "src/settings.js"), "utf8");
const HTML = fs.readFileSync(path.join(ROOT, "settings.html"), "utf8");
const UI = fs.readFileSync(path.join(ROOT, "src/settingsUi.js"), "utf8");
const CSS = fs.readFileSync(path.join(ROOT, "src/content.css"), "utf8");
const manifest = JSON.parse(MANIFEST);
check(manifest.content_scripts.some((c) => c.world === "MAIN" && c.js.includes("src/chatRecovery.js") &&
  c.matches.includes("https://chzzk.naver.com/*")), "MAIN world 스크립트로 치지직 페이지에 싣는다");
const defaultTrue = CONTENT.slice(CONTENT.indexOf("const FEATURE_DEFAULT_TRUE"), CONTENT.indexOf("]);", CONTENT.indexOf("const FEATURE_DEFAULT_TRUE")));
const defaultChecked = SETTINGS.slice(SETTINGS.indexOf("const DEFAULT_CHECKED"), SETTINGS.indexOf("]);", SETTINGS.indexOf("const DEFAULT_CHECKED")));
check(["chatAutoRecover", "chatAutoRecoverNotice"].every((k) => defaultTrue.includes(`"${k}",`) &&
  defaultChecked.includes(`"${k}",`) && new RegExp(`${k}: true,`).test(CONTENT)), "기능·안내 모두 기본 켬(content.js·설정 화면 같게)");
check(/source !== "cheese-chat-recover" \|\| event\.data\.type !== "notice-off"[\s\S]{0,200}persistCustomFollowFeatureFlag\("chatAutoRecoverNotice", false\)/.test(CONTENT),
  "'다시 보지 않기'는 기능 플래그(백업되는 cheeseFeatureHidden)에 안내 끔으로 저장");
check(/data-new-feature="chat-auto-recover"[\s\S]{0,400}data-settings-search-aliases="[^"]*채팅을 사용할 수 없습니다[\s\S]{0,2000}data-feature="chatAutoRecover"[\s\S]{0,1200}└ 다시 연결하면 알림 보기[\s\S]{0,600}data-feature="chatAutoRecoverNotice"/.test(HTML),
  "설정: NEW 배지·검색 별칭이 달린 기능 행과 안내 하위 행");
check(UI.includes(`['[data-feature="chatAutoRecover"]', '[data-feature="chatAutoRecoverNotice"]']`), "기능을 끄면 안내 하위 행을 잠근다");
check(/\.cheese-chat-recover-toast \{[\s\S]{0,400}width: max-content;/.test(CSS),
  "토스트는 폭을 내용에 맞춘다(left 가 채팅 가운데라 그대로면 낱말마다 줄이 바뀐다)");
check(!/__cheeseChatRecoveryTest|dispatch\(false\)|setVisibility/.test(SRC), "오류 표시만 끄는 방식(훅 dispatch·setVisibility)은 쓰지 않는다");

if (failed) {
  console.log(`\n${failed}개 실패`);
  process.exit(1);
}
console.log("\n전부 통과");

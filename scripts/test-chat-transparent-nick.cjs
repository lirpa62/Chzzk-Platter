// 투명 닉네임 구분 표시.
//
// 2티어 구독의 스텔스 모드(투명 닉네임)를 쓰는 사람끼리 글자 수가 비슷하면 채팅에서 구별되지 않는다.
// 실측(2026-11-05): 투명닉은 displayNicknameColor 알파 00(dark #00000000, light #FFFFFF00),
// colorCode SS001, 글자는 DOM 에 있고 색만 rgba(255,255,255,0). 실제 닉네임도 데이터에 온다.
// 이름은 쓰지 않고, 방·날짜를 섞은 색×모양 점으로 사람만 구분한다.
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { mkdtempSync, rmSync, readFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const vm = require("node:vm");

const read = (file) => readFileSync(join(__dirname, "..", file), "utf8");
const SRC = read("src/chatTimestamp.js");
const CSS = read("src/content.css");
const HTML = read("settings.html");
const CONTENT = read("src/content.js");

const sliceFn = (name) => {
  const at = SRC.indexOf(`  function ${name}(`);
  assert.ok(at >= 0, `함수를 찾지 못했다: ${name}`);
  return SRC.slice(at, SRC.indexOf("\n  }\n", at) + 4);
};
const MODULE = read("src/transparentNick.js");
const PIECES = sliceFn("readTransparentNickCombo");

let passed = 0;
const check = (condition, label) => {
  assert.ok(condition, label);
  console.log(`  PASS ${label}`);
  passed += 1;
};

const makeCtx = ({ now = Date.UTC(2026, 10, 5, 3), storageThrows = false, videoNo = "", store = new Map() } = {}) => {
  const ctx = vm.createContext({
    Math, JSON, Object, Set, Map, Number, String,
    Date: { now: () => ctx.now }, now,
    localStorage: {
      getItem: (k) => { if (storageThrows) throw Error("blocked"); return store.has(k) ? store.get(k) : null; },
      setItem: (k, v) => { if (storageThrows) throw Error("blocked"); store.set(k, v); },
    },
    parseJsonSafe: (t) => JSON.parse(t),
    getVodVideoNo: () => videoNo,
    getLiveChannelId: () => "",
    readChatSenderHash: (m) => m?.user || "",
  });
  ctx.globalThis = ctx;
  vm.runInContext(MODULE, ctx);
  vm.runInContext(`${PIECES}\nthis.read = readTransparentNickCombo;`, ctx);
  const api = ctx.CheeseTransparentNick;
  ctx.TOTAL = api.COMBO_COUNT;
  ctx.COLORS = api.COLORS.length;
  ctx.SHAPES = api.SHAPES;
  ctx.isT = api.isTransparent;
  ctx.combo = api.comboFor;
  ctx.data = store;
  return ctx;
};

console.log("[판별] 실측 데이터 기준");
{
  const { isT } = makeCtx();
  check(isT({ displayNicknameColor: { dark: "#00000000", light: "#FFFFFF00" } }), "표시 색 알파가 00 이면 투명이다");
  check(!isT({ displayNicknameColor: { dark: "#D581FF", light: "#D47FFF" }, profile: { streamingProperty: { nicknameColor: { colorCode: "SG005" } } } }), "색이 있으면 투명이 아니다");
  check(!isT({ displayNicknameColor: { dark: "#717DC6", light: "#4659CF" }, profile: { streamingProperty: { nicknameColor: { colorCode: "CC000" } } } }), "기본 색(CC000)도 투명이 아니다");
  check(isT({ profile: { streamingProperty: { nicknameColor: { colorCode: "SS001" } } } }), "색 데이터가 없으면 코드 SS001 로 본다");
  check(isT({ profile: JSON.stringify({ streamingProperty: { nicknameColor: { colorCode: "SS001" } } }) }), "profile 이 문자열이어도 읽는다");
  check(!isT({ displayNicknameColor: { dark: "#123456", light: "#654321" }, profile: { streamingProperty: { nicknameColor: { colorCode: "SS001" } } } }), "SS001 이 보이는 색으로 바뀌면 표시 색을 따른다");
  check(!isT({}) && !isT(null), "데이터가 없으면 투명이 아니다");
}

console.log("\n[배정] 이어 보는 동안 같은 표시, 겹치지 않음");
{
  const ctx = makeCtx();
  check(ctx.TOTAL === 160 && ctx.SHAPES.length === 20, `조합 ${ctx.TOTAL}가지(색 ${ctx.COLORS} × 모양 ${ctx.SHAPES.length}, lucide 20개)`);
  const a = ctx.combo("room", "user-a");
  check(ctx.combo("room", "user-a") === a, "같은 사람은 같은 표시");

  const combos = Array.from({ length: ctx.TOTAL - 1 }, (_, i) => ctx.combo("room", `user-${i}`));
  check(new Set([a, ...combos]).size === ctx.TOTAL, `${ctx.TOTAL}명까지는 다른 사람과 겹치지 않는다`);

  // 새로고침: 저장값으로 복원한다(메모리 없는 새 문맥, 같은 저장소).
  const fresh = makeCtx({ store: ctx.data });
  check(combos.every((combo, i) => fresh.combo("room", `user-${i}`) === combo), "새로고침해도 표시가 유지된다");

  const stored = [...ctx.data.values()].join("");
  check(!stored.includes("user-a") && !stored.includes("user-1"), "저장값에 사용자 해시를 남기지 않는다");

  const full = ctx.combo("room", "user-extra");
  check(Number.isInteger(full) && full >= 0 && full < ctx.TOTAL, "조합이 다 차면 겹치더라도 표시한다");

  const rooms = Array.from({ length: 24 }, (_, i) => ctx.combo(`room-${i}`, "user-a"));
  check(new Set(rooms).size > 8, "다른 채널에서는 표시가 이어지지 않는다");
}
{
  const HOUR = 3600000;
  const roomOf = (ctx) => JSON.parse([...ctx.data.values()][0]).rooms;
  // 한국 시간 자정(UTC 15시)을 넘겨도 바뀌지 않는다.
  const ctx = makeCtx({ now: Date.UTC(2026, 10, 5, 14, 30) });
  const before = ctx.combo("room", "u");
  ctx.now = Date.UTC(2026, 10, 5, 15, 30);
  check(ctx.combo("room", "u") === before, "보는 중에 자정이 지나도 표시가 바뀌지 않는다");
  check(ctx.combo("room", "new-person") !== before, "자정 뒤에 처음 온 사람도 겹치지 않는다");
  const reload = makeCtx({ store: ctx.data, now: ctx.now + HOUR });
  check(reload.combo("room", "u") === before, "자정 뒤에 새로고침해도 유지된다");
  const otherTab = makeCtx({ store: ctx.data, now: reload.now });
  check(otherTab.combo("room", "u") === before, "같은 방송을 연 다른 탭도 같은 표시를 쓴다");

  // 긴 방송: 끊기지 않으면 며칠이 지나도 유지된다.
  const long = makeCtx({ now: Date.UTC(2026, 10, 5, 3) });
  const first = long.combo("room", "u");
  let same = true;
  for (let i = 1; i <= 60; i += 1) {
    long.now += HOUR;
    same = same && long.combo("room", "u") === first;
  }
  check(same, "1시간마다 이어 보면 60시간이 지나도 유지된다");
  const longReload = makeCtx({ store: long.data, now: long.now + 2.9 * HOUR });
  check(longReload.combo("room", "u") === first, "오래 본 뒤 3시간 안에 새로고침해도 유지된다");

  // 3시간 경계.
  const edge = makeCtx({ now: Date.UTC(2026, 10, 5, 3) });
  const edgeFirst = edge.combo("room", "u");
  const started = roomOf(edge).room.startedAt;
  edge.now += 3 * HOUR;
  check(edge.combo("room", "u") === edgeFirst && roomOf(edge).room.startedAt === started, "딱 3시간이면 이어 간다");
  edge.now += 3 * HOUR + 1;
  edge.combo("room", "u");
  check(roomOf(edge).room.startedAt !== started, "3시간이 넘게 끊기면 새로 정한다");
  check(Object.keys(roomOf(edge).room.marks).length === 1, "지난 방송의 배정은 지운다");

  // 끊긴 뒤에는 같은 사람을 이어 볼 수 없다.
  const session = makeCtx({ now: Date.UTC(2026, 10, 5, 3) });
  const sessions = Array.from({ length: 24 }, () => {
    session.now += 4 * HOUR;
    return session.combo("room", "user-a");
  });
  check(new Set(sessions).size > 8, "3시간이 넘게 끊긴 뒤에는 표시가 이어지지 않는다");
  const again = makeCtx({ store: session.data, now: session.now + 4 * HOUR });
  again.combo("room", "user-a");
  check(!again.data.values().next().value.includes("user-a"), "저장값에 사용자 해시를 남기지 않는다(새 형식)");

  // 다른 방의 오래된 배정은 쓸 때 지운다.
  const prune = makeCtx({ now: Date.UTC(2026, 10, 5, 3) });
  prune.combo("old-room", "u");
  prune.now += 4 * HOUR;
  prune.combo("room", "u");
  check(JSON.stringify(Object.keys(roomOf(prune))) === JSON.stringify(["room"]), "끊긴 다른 방의 배정도 지운다");

  // 채팅마다 저장하지 않는다.
  const writes = makeCtx({ now: Date.UTC(2026, 10, 5, 3) });
  writes.combo("room", "u");
  let count = 0;
  const realSet = writes.localStorage.setItem;
  writes.localStorage.setItem = (k, v) => { count += 1; realSet(k, v); };
  for (let i = 0; i < 100; i += 1) {
    writes.now += 100;
    writes.combo("room", "u");
  }
  check(count === 0, "아는 사람의 채팅은 1분 안에 다시 저장하지 않는다");
  writes.now += 60000;
  writes.combo("room", "u");
  check(count === 1, "1분이 지나면 끊김 판단용 시각을 저장한다");

  // 이전 형식(날짜별 저장)이 남아 있어도 오류 없이 새로 시작한다.
  const legacy = makeCtx({ now: Date.UTC(2026, 10, 5, 3) });
  legacy.data.set("cheeseTransparentNickMarks", JSON.stringify({ day: 20000, rooms: { room: { abc: 3 } } }));
  check(Number.isInteger(legacy.combo("room", "u")) && Number.isFinite(roomOf(legacy).room.startedAt), "이전 형식 저장값은 버리고 새로 시작한다");
  const broken = makeCtx({ now: Date.UTC(2026, 10, 5, 3) });
  broken.data.set("cheeseTransparentNickMarks", "{broken");
  check(Number.isInteger(broken.combo("room", "u")), "망가진 저장값도 오류 없이 넘어간다");
}
{
  const ctx = makeCtx({ storageThrows: true });
  const combos = Array.from({ length: 20 }, (_, i) => ctx.combo("room", `u${i}`));
  check(new Set(combos).size === 20, "저장소를 못 써도 이 페이지 안에서는 겹치지 않는다");
}
{
  const live = makeCtx();
  const message = { user: "u", displayNicknameColor: { dark: "#00000000", light: "#FFFFFF00" }, extras: { streamingChannelId: "ch" } };
  check(live.read(message) >= 0, "라이브: 채팅 데이터의 채널로 방을 정한다");
  const vod = makeCtx({ videoNo: "123" });
  check(vod.read(message) >= 0, "다시보기: 영상 번호를 방으로 쓴다");
  check(JSON.stringify(Object.keys(JSON.parse([...vod.data.values()][0]).rooms)) === JSON.stringify(["video:123"]), "다시보기 방은 멀티뷰 다시보기 채팅과 같은 이름이다");
  check(live.read({ ...message, displayNicknameColor: { dark: "#123456" } }) === -1, "일반 닉네임에는 붙이지 않는다");
  check(live.read({ ...message, user: "" }) === -1, "사람을 알 수 없으면 붙이지 않는다");
}

console.log("\n[이름] 실제 닉네임을 쓰지 않는다");
{
  const start = SRC.indexOf("  // ── 투명 닉네임 구분 표시");
  const end = SRC.indexOf("  function removeAllTransparentNickMarks(");
  const code = (SRC.slice(start, end) + MODULE).split("\n").filter((line) => !line.trim().startsWith("//")).join("\n");
  check(!/\.nickname\b|getRowNickname|\[["']nickname["']\]/.test(code), "profile.nickname·DOM 닉네임을 읽지 않는다");
  check(!/\.style\.color|\.textContent\s*=/.test(code), "투명 글자색·글자를 바꾸지 않는다");
  check(!/_nickname_|color:\s*(?:inherit|unset|revert)/.test(CSS.slice(CSS.indexOf(".cheese-tnick-mark {"), CSS.indexOf(".cheese-tnick-mark svg"))), "CSS 가 닉네임 색을 건드리지 않는다");
}

console.log("\n[멀티뷰 다시보기] 직접 그리는 채팅");
{
  const context = { AbortController, DOMException, URL, setTimeout, clearTimeout, Date, Math };
  context.globalThis = context;
  for (const file of ["src/verifiedMark.js", "src/transparentNick.js", "src/achievementBadgeMap.js", "src/multiviewVodChat.js"]) {
    vm.runInNewContext(read(file), context);
  }
  const REAL = "진짜이름";
  const raw = (colorCode) => ({
    playerMessageTime: 1000, content: "내용", messageTypeCode: 1, messageId: "m",
    profile: JSON.stringify({ userIdHash: "ABC", nickname: REAL, userRoleCode: "common_user", streamingProperty: { nicknameColor: { colorCode } } }),
  });
  const { normalizeMessage } = context.CheeseMultiviewVodChat;
  const hidden = normalizeMessage(raw("SS001"));
  check(hidden.transparentNick === true && hidden.transparentUser === "abc", "SS001 이면 투명닉으로 사람을 구분한다");
  check(!JSON.stringify(hidden).includes(REAL), "실제 이름을 메시지에 남기지 않는다");
  const normal = normalizeMessage(raw("CC000"));
  check(normal.transparentNick === false && normal.nickname === REAL, "일반 닉네임은 그대로다");

  const WATCH = read("src/multiviewWatch.js");
  // 다시보기 채팅 칸 함수는 createVodChatPane 안(4칸 들여쓰기)에 있다 → 그 함수의 들여쓰기로 끝을 찾는다.
  const fnOf = (name) => {
    const match = new RegExp(`\\n( +)function ${name}\\(`).exec(WATCH);
    const at = match.index + 1;
    const end = `\n${match[1]}}\n`;
    return WATCH.slice(at, WATCH.indexOf(end, at) + end.length);
  };
  const row = vm.createContext({ globalThis: null, Boolean, Array, String });
  row.globalThis = row;
  vm.runInContext(read("src/transparentNick.js"), Object.assign(row, { Math, JSON, Date, Object, Set, Map, Number, localStorage: { getItem: () => null, setItem() {} } }));
  row.CheeseMultiviewVodChat = { resolveNicknameStyle: () => "", resolveNicknameColor: () => "" };
  row.document = { documentElement: { dataset: {} } };
  vm.runInContext(`var vodChatShowTime=true, vodTnickMarkOn=true, vodTnickPosition="message", vodChatOsIconPosition="after";
    var state={chatChannelId:"video:1"}, vodChatSourceId="video:1", BADGE_CHAT_ROLE_BADGE_URLS=new Set(), BADGE_CHAT_ROLE_BADGE_LABELS=new Set();
    var vodChatSession={broadcastTimeAt:()=>0}; var formatVodChatTime=()=>"T"; var formatVodBroadcastTime=()=>"T";
    var esc=(t)=>String(t); var renderVodChatText=(m)=>m.text; var renderVodChatSpecialCard=(m,i)=>i;
    ${fnOf("vodTransparentMark")}\n${fnOf("renderVodChatRow")}\nthis.render=renderVodChatRow;`, row);
  const order = (html) => html.replace(/<span class="cheese-tnick-mark"[\s\S]*?<\/svg><\/span>/, " ■ ")
    .replace(/<time>T<\/time>/, " 시간 ").replace(/<strong[^>]*>[^<]*<\/strong>/, " 이름 ")
    .replace(/<span class="mv-vod-chat-message">[^<]*<\/span>/, " 내용 ").replace(/<[^>]+>/g, " ").trim().replace(/\s+/g, " ");
  const message = { ...hidden, at: 1, badges: [], roles: [] };
  const renderAt = (position, showTime = true) => {
    vm.runInContext(`vodTnickPosition=${JSON.stringify(position)}`, row);
    return order(row.render(message, "playback", showTime));
  };
  check(renderAt("message") === "시간 이름 ■ 내용", "기본: 닉네임 뒤");
  check(renderAt("nickname") === "시간 ■ 이름 내용", "닉네임 앞");
  check(renderAt("badge") === "시간 ■ 이름 내용", "배지 앞(배지가 없을 때)");
  check(renderAt("time") === "■ 시간 이름 내용", "시간 앞");
  check(renderAt("device") === "시간 ■ 이름 내용", "기기 앞: 기기 아이콘이 없어 다음 항목 앞");
  check(renderAt("time", false) === "■ 이름 내용", "시간을 꺼 두면 다음 항목 앞");
  check(/style="color:transparent;"/.test(row.render(message, "playback")), "이름 자리는 투명하게 그린다");
  check(!row.render(normal, "playback").includes("cheese-tnick-mark"), "일반 닉네임에는 붙이지 않는다");
  vm.runInContext(`vodTnickMarkOn=false; vodTnickPosition="message"`, row);
  check(!row.render(message, "playback").includes("cheese-tnick-mark") && /color:transparent/.test(row.render(message, "playback")), "기능을 꺼도 이름은 드러나지 않는다");
  vm.runInContext(`vodTnickMarkOn=true`, row);
  check(!row.render(message, "playback", true, { noTransparentMark: true }).includes("cheese-tnick-mark"), "배지 모아보기 팝업에는 붙이지 않는다");
  check(/"src\/transparentNick\.js",\s*"src\/multiviewVodChat\.js"/.test(read("src/background.js")), "치지직 페이지 위 멀티뷰에도 공용 파일을 넣는다");
  check(/transparentNick\.js"><\/script>\s*<script src="src\/multiviewVodChat\.js"/.test(read("multiviewWatch.html")), "확장 페이지 멀티뷰에도 공용 파일을 넣는다");
  check(/"src\/transparentNick\.js",\s*"src\/chatTimestamp\.js"/.test(read("manifest.json")), "치지직 채팅에도 공용 파일을 먼저 넣는다");
}

console.log("\n[색] 라이트·다크 대비와 서로 구분");
{
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const lum = (h) => { const [r, g, b] = rgb(h).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const oklab = (h) => {
    const [r, g, b] = rgb(h).map(lin);
    const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0514 * b), m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b), s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b);
    return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s];
  };
  const palette = makeCtx().CheeseTransparentNick.COLORS;
  for (const [name, index, bg] of [["라이트", 0, "#ffffff"], ["다크", 1, "#141517"]]) {
    const colors = palette.map((m) => m[index]);
    const low = Math.min(...colors.map((c) => contrast(c, bg)));
    let min = 9;
    for (let i = 0; i < colors.length; i += 1) for (let j = i + 1; j < colors.length; j += 1) {
      const a = oklab(colors[i]), b = oklab(colors[j]);
      min = Math.min(min, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
    }
    check(low >= 4.5, `${name}: 배경 대비 최소 ${low.toFixed(2)} (4.5 이상)`);
    check(min >= 0.09, `${name}: 색 간 거리 최소 ${min.toFixed(3)} (0.09 이상)`);
  }
}

console.log("\n[연결] 설정·기본값·다른 기능");
check(/chatTransparentNickMark: false/.test(CONTENT), "기본은 꺼짐");
check(/data-feature="chatTransparentNickMark"/.test(HTML), "설정 스위치가 있다");
{
  const slots = [...HTML.matchAll(/data-tnick-position-value="(\w+)"/g)].map((m) => m[1]);
  check(slots.join() === "time,device,badge,nickname,message", "자리 5개가 기본 채팅 순서로 있다");
  check(/let transparentNickPosition = "message";/.test(SRC) && /POSITIONS\.includes\(value\) \? value : "message";/.test(SRC) &&
    /let chatTnickPosition = "message";/.test(CONTENT) && /let chatTnickPosition = "message";/.test(read("src/settings.js")) &&
    /data-tnick-position-value="message"\s+role="radio"\s+aria-checked="true"/.test(HTML), "기본 자리는 닉네임 뒤(채팅 앞)다");
  const settings = read("src/settings.js");
  check(/"cheeseChatTnickPosition",/.test(settings), "설정 내보내기·불러오기에 포함된다");
  check(/key === CHAT_TNICK_POSITION_KEY[\s\S]{0,60}normalizeChatTnickPosition\(value\)/.test(settings), "불러올 때 값을 검사한다");
  check(/chatOsIconPosition === "before" \? \[device, time\] : \[time, device\]/.test(settings), "고르는 줄이 기기 아이콘 위치 설정을 따른다");
  check(/\[data-feature="chatTransparentNickMark"\]', "\[data-tnick-position\]"/.test(read("src/settingsUi.js")), "기능이 꺼져 있으면 자리 고르기를 잠근다");
  check(/chatTnickPosition, \/\//.test(CONTENT) && /changes\[CHAT_TNICK_POSITION_KEY\] \|\|/.test(CONTENT), "바꾸면 열린 채팅에 바로 전달한다");
  check(/setTransparentNickPosition\(e\.data\.chatTnickPosition\)/.test(SRC), "받은 자리를 적용한다");
}
check(/setShowTransparentNickMark\(f\.chatTransparentNickMark === true\)/.test(SRC), "플래그를 받아 적용한다");
check(/showChatOsIcon \|\|\s*showTransparentNickMark \|\|/.test(SRC), "이 기능만 켜도 채팅 감시가 돈다");
check(/OWNED_CHAT_NODE_SELECTOR =\s*"[^"]*\.cheese-tnick-mark/.test(SRC), "우리 노드 변경을 재처리하지 않는다");
check(/embed, form, \.cheese-tnick-mark"/.test(CONTENT), "채팅 이어보기 저장본에 표시를 남기지 않는다");

// 실제 DOM: 자리·행 재사용·끄기.
const dir = mkdtempSync(join(tmpdir(), "cheese-tnick-"));
const b = spawn(process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ["--headless=new", "--disable-gpu", "--no-first-run", "--remote-debugging-pipe", `--user-data-dir=${dir}`],
  { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
let buf = "", seq = 0;
const pend = new Map();
b.stdio[4].on("data", (c) => {
  buf += c;
  for (let e; (e = buf.indexOf("\0")) >= 0;) {
    const raw = buf.slice(0, e);
    buf = buf.slice(e + 1);
    if (!raw) continue;
    const m = JSON.parse(raw), j = pend.get(m.id);
    if (!j) continue;
    pend.delete(m.id);
    m.error ? j.reject(Error(JSON.stringify(m.error))) : j.resolve(m.result);
  }
});
const call = (m, p = {}, s) => new Promise((res, rej) => {
  const id = ++seq;
  pend.set(id, { resolve: res, reject: rej });
  b.stdio[3].write(JSON.stringify({ id, method: m, params: p, sessionId: s }) + "\0");
});
const cleanup = () => {
  try { b.kill(); } catch {}
  try { rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); } catch {}
};

(async () => {
  console.log("\n[화면] 자리·행 재사용·끄기");
  const { targetId } = await call("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
  const ev = async (expression) => {
    const r = await call("Runtime.evaluate", { expression, returnByValue: true }, sessionId);
    if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails).slice(0, 600));
    return r.result.value;
  };
  await ev(`(()=>{
    document.body.innerHTML='<div id="R" class="_item_x"><div class="_chatting_message_x"><span class="cheese-chat-time">12:00</span><span class="cheese-chat-os">OS</span><button class="_nickname_x"><span class="_container_x"><span class="_wrapper_x"><img></span><span class="_nickname_y"><span class="_text_x">이름</span></span></span></button><span class="_text_y">내용</span></div></div>';
    window.parseJsonSafe=(t)=>JSON.parse(t);
    window.getLiveChannelId=()=>'room';
    window.readChatSenderHash=(m)=>m.user||''; window.syncChatOsNativeScale=()=>{};
    window.showChatOsIcon=true; window.clearChatOsNativeScaleObserver=()=>{};
    window.transparentNickPosition='nickname'; window.chatOsIconPosition='after';
    window.getVodVideoNo=()=>'';
    window.eval(${JSON.stringify(`${MODULE}\n${PIECES}\n${sliceFn("getRowMessageSpan")}\n${sliceFn("transparentNickSlot")}\n${sliceFn("siblingPastTnickMark")}\n${sliceFn("placeChatOsIcon")}\n${sliceFn("applyTransparentNickMark")}\n${sliceFn("removeAllTransparentNickMarks")}\nwindow.apply=applyTransparentNickMark;window.removeAll=removeAllTransparentNickMarks;window.placeOs=placeChatOsIcon;`)});
    window.T={user:'a',displayNicknameColor:{dark:'#00000000',light:'#FFFFFF00'}};
    window.N={user:'b',displayNicknameColor:{dark:'#123456',light:'#654321'}};
    const short=(e)=>({'cheese-chat-time':'시간','cheese-chat-os':'기기','cheese-tnick-mark':'■','_wrapper_x':'배지','_nickname_y':'이름','_text_y':'내용'})[e.className.split(' ')[0]];
    window.order=()=>{const out=[];const walk=(p)=>{for(const e of p.children){const n=short(e);if(n)out.push(n);else if(e.tagName!=='IMG')walk(e);}};walk(document.querySelector('._chatting_message_x'));return out.join(' ');};
    return true;})()`);
  await ev(`apply(R,T)`);
  check((await ev(`order()`)) === "시간 기기 배지 ■ 이름 내용", "닉네임 앞: 배지 뒤, 이름 바로 앞에 붙는다");
  check((await ev(`R.querySelector('._nickname_y').textContent`)) === "이름", "닉네임 글자는 그대로다");
  for (const [position, expected, label] of [
    ["device", "시간 ■ 기기 배지 이름 내용", "기기 앞"],
    ["time", "■ 시간 기기 배지 이름 내용", "시간 앞"],
    ["badge", "시간 기기 ■ 배지 이름 내용", "배지 앞"],
    ["message", "시간 기기 배지 이름 ■ 내용", "채팅 앞"],
    ["nickname", "시간 기기 배지 ■ 이름 내용", "닉네임 앞으로 되돌리기"],
  ]) {
    await ev(`transparentNickPosition='${position}'; apply(R,T)`);
    check((await ev(`order()`)) === expected, `${label}: ${expected}`);
  }
  {
    await ev(`chatOsIconPosition='before'; R.querySelector('._chatting_message_x').insertBefore(R.querySelector('.cheese-chat-os'), R.querySelector('.cheese-chat-time'));`);
    await ev(`transparentNickPosition='time'; apply(R,T)`);
    check((await ev(`order()`)) === "기기 ■ 시간 배지 이름 내용", "기기가 시간 앞일 때 시간 앞: 그 사이에 온다");
    await ev(`let moved=0; new MutationObserver((m)=>{moved+=m.length}).observe(R.querySelector('._chatting_message_x'),{childList:true}); window.getMoved=()=>moved; placeOs(R,R.querySelector('.cheese-chat-os'),R.querySelector('._nickname_x')); apply(R,T)`);
    await new Promise((r) => setTimeout(r, 30));
    check((await ev(`getMoved()`)) === 0, "표시가 사이에 있어도 아이콘을 다시 옮기지 않는다");
    await ev(`transparentNickPosition='device'; apply(R,T)`);
    check((await ev(`order()`)) === "■ 기기 시간 배지 이름 내용", "기기가 시간 앞일 때 기기 앞: 맨 앞에 온다");
    await ev(`chatOsIconPosition='after'; R.querySelector('._chatting_message_x').insertBefore(R.querySelector('.cheese-chat-time'), R.querySelector('.cheese-chat-os')); document.querySelector('.cheese-tnick-mark').remove();`);
  }
  for (const [remove, position, expected, label] of [
    [".cheese-chat-os", "device", "시간 ■ 배지 이름 내용", "기기가 꺼져 있으면 다음 항목(배지) 앞"],
    [".cheese-chat-time", "time", "■ 배지 이름 내용", "시간까지 꺼져 있으면 배지 앞"],
  ]) {
    await ev(`document.querySelector('${remove}').remove(); transparentNickPosition='${position}'; apply(R,T)`);
    check((await ev(`order()`)) === expected, label);
  }
  await ev(`transparentNickPosition='message'; R.querySelector('._text_y').remove(); apply(R,T); apply(R,T)`);
  check((await ev(`order()`)) === "배지 이름 ■", "채팅 내용을 못 찾으면 닉네임 뒤에 둔다");
  await ev(`transparentNickPosition='nickname'; apply(R,T)`);
  const combo = await ev(`document.querySelector('.cheese-tnick-mark').dataset.tnickCombo`);
  await ev(`apply(R,T)`);
  check((await ev(`document.querySelectorAll('.cheese-tnick-mark').length`)) === 1, "다시 처리해도 하나만 있다");
  await ev(`apply(R,{...T,user:'c'})`);
  check((await ev(`document.querySelector('.cheese-tnick-mark').dataset.tnickCombo`)) !== combo, "행이 다른 투명닉에게 재사용되면 표시를 바꾼다");
  await ev(`apply(R,N)`);
  check((await ev(`document.querySelectorAll('.cheese-tnick-mark').length`)) === 0, "행이 일반 닉네임에게 재사용되면 지운다");
  await ev(`apply(R,T); removeAll()`);
  check((await ev(`document.querySelectorAll('.cheese-tnick-mark').length`)) === 0, "끄면 모두 지운다");
  console.log(`\n전부 통과 (${passed}개)`);
  await call("Target.closeTarget", { targetId });
  cleanup();
  process.exit(0);
})().catch((e) => { console.error(e); cleanup(); process.exit(1); });

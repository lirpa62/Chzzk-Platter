// 내 채팅 기록(채팅 리캡·내 채팅 보관함·프로필의 내 채팅 기록·후원·구독 통계)에서 지금 쓸 수 없는 이모티콘을 이름으로 보이는지.
//
// 판정(emojiAccess.js)과, 그 판정을 쓰는 네 화면의 함수를 떼어 가짜 응답으로 돌린다.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = (file) => readFileSync(path.join(__dirname, "..", file), "utf8");
let count = 0;
const check = (condition, label) => {
  assert.ok(condition, label);
  count += 1;
  console.log(`  PASS ${label}`);
};
const ME = "a".repeat(32);
const C1 = "1".repeat(32);
const C2 = "2".repeat(32);
const sub = (channel, name) => `https://nng-phinf.pstatic.net/glive/subscription/emoji/${channel}/${name}.png`;
const etc = (name) => `https://ssl.pstatic.net/fake/${name}.png`;
const free = (name) => `https://ssl.pstatic.net/static/nng/glive/icon/${name}.png`; // 기본 이모티콘의 실제 주소 모양
const e = (emojiId, imageUrl) => ({ emojiId, imageUrl });
const one = e("t1", sub(C1, "t1"));
const two = e("t2", sub(C1, "t2"));
const lockedOne = e("x1", sub(C2, "x1"));
const make = ({ tier2Locked = true, inEmojis = true } = {}) => ({
  emojiPacks: [{ emojiPackId: "dp_1", emojiPackLocked: false, emojis: [e("d1", free("d1"))] }],
  cheatKeyEmojiPacks: [{ emojiPackId: "ck_1", emojiPackLocked: false, emojis: [e("ck", etc("ck"))] }],
  subscriptionEmojiPacks: [
    { emojiPackId: C1, emojiPackLocked: false, emojiTier2Locked: tier2Locked, emojis: inEmojis ? [one, two] : [], tier1Emojis: [one], tier2Emojis: [two] },
    { emojiPackId: C2, emojiPackLocked: true, emojiTier2Locked: true, emojis: [lockedOne], tier1Emojis: [lockedOne], tier2Emojis: [] },
  ],
});

// 가짜 서버
const server = { content: make(), cheat: { [ME]: false }, requests: [], ok: true };
const fetchFake = async (url) => {
  server.requests.push(url.replace("https://api.chzzk.naver.com/service/", ""));
  if (url.includes("/emoji-packs")) return { ok: server.ok, json: async () => ({ content: server.content }) };
  const id = url.match(/channels\/([0-9a-f]{32})\/my-info/)[1];
  return { ok: id in server.cheat, json: async () => ({ content: { cheatKey: server.cheat[id] } }) };
};
const base = () => {
  const context = { fetch: fetchFake, console, setTimeout: (done) => done() };
  context.globalThis = context;
  vm.runInNewContext(read("src/emojiAccess.js"), context);
  return context;
};
const cut = (source, start, end) => {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from);
  assert.ok(from >= 0 && to > from, `함수를 찾지 못함: ${start}`);
  return source.slice(from, to);
};

(async () => {
  // ── 판정 ──
  const { read: judge, load, usable, apply } = base().CheeseEmojiAccess;
  const keys = (value) => Object.keys(value).sort().join();
  const a = judge(make(), true);
  check(keys(a.available) === "ck,d1,t1" && keys(a.locked) === "t2,x1", "잠긴 팩과 잠긴 2티어는 잠그고 1티어·기본·치트키(이용 중)는 연다");
  check(a.subscribedChannels.has(C1) && !a.subscribedChannels.has(C2) && a.limited.has("t2") && !a.limited.has("x1"), "2티어만 잠긴 채널은 구독 중으로 본다");
  check(keys(judge(make({ tier2Locked: false }), true).available) === "ck,d1,t1,t2", "2티어가 열렸으면 그림으로 보인다");
  // ⚠ make({ tier2Locked: undefined }) 는 기본값 true 가 들어가 '값이 없는' 응답이 되지 않는다. 속성을 지워서 만든다.
  for (const [label, change] of [["속성이 없으면", (pack) => delete pack.emojiTier2Locked], ["null 이면", (pack) => { pack.emojiTier2Locked = null; }]]) {
    const content = make({ tier2Locked: false });
    change(content.subscriptionEmojiPacks[0]);
    assert.ok(content.subscriptionEmojiPacks[0].emojiTier2Locked == null);
    const result = judge(content, true);
    check("t2" in result.locked && !("t2" in result.available) && "t1" in result.available, `2티어 잠금 값의 ${label} 잠긴 것으로 본다`);
  }
  const onlyAll = (extra) => {
    const pack = { emojiPackId: C1, emojiType: "SUBSCRIPTION_CHANNEL", emojiPackLocked: false, emojiTier2Locked: true, emojis: [one, two], ...extra };
    for (const key of Object.keys(pack)) if (pack[key] === undefined) delete pack[key];
    return keys(judge({ subscriptionEmojiPacks: [pack] }, true).available);
  };
  check(onlyAll({ emojiPackLocked: undefined, tier1Emojis: [one] }) === "" && onlyAll({ emojiPackLocked: null, tier1Emojis: [one] }) === "", "구독 팩의 잠금 값이 없으면 잠긴 것으로 본다");
  check(onlyAll({}) === "" && onlyAll({ emojiTier2Locked: undefined }) === "" && onlyAll({ tier1Emojis: [one] }) === "t1" && onlyAll({ emojiTier2Locked: false }) === "t1,t2", "등급을 모르는 구독 이모티콘은 2티어까지 열렸을 때만 연다");
  check(onlyAll({ emojiType: "SUBSCRIBER_DEFAULT", emojiTier2Locked: undefined }) === "t1,t2", "등급이 없는 구독자 공통 팩은 열려 있으면 연다");
  const nameless = judge({ subscriptionEmojiPacks: [{ emojiPackId: "s_x", emojiPackLocked: true, emojis: [e("n1", etc("n1"))] }],
    emojiPacks: [{ emojiPackId: "ev", emojiPackLocked: true, emojis: [e("n2", etc("n2"))] }] }, true);
  check(nameless.locked.n1 === "" && nameless.locked.n2 === "" && !usable("n1", etc("n1"), nameless) && !usable("n2", free("n2"), nameless), "채널 정보가 없는 잠긴 팩도 잠근다");
  check(!nameless.limited.has("n1") && nameless.limited.has("n2") && "n1" in apply({ emojiMap: { n1: etc("n1") }, lockedEmojis: {} }, nameless).lockedEmojis, "그 잠금이 화면에 쓰는 사전까지 이어진다");
  check("t2" in judge(make({ inEmojis: false }), true).locked && "t1" in judge(make({ inEmojis: false }), true).available, "emojis 가 비고 등급별 목록만 와도 판정한다");
  check("ck" in judge(make(), false).locked && "ck" in judge(make(), null).locked, "치트키는 이용 중이라고 확인됐을 때만 연다(모르면 잠근다)");
  check(!usable("gone", etc("gone"), a) && !usable("gone", sub(C1, "gone"), a) && usable("old", free("old"), a), "팩 응답에 없는 키는 기본 이모티콘 주소일 때만 그림이다");
  check(!usable("t1", one.imageUrl, null) && !usable("ck", etc("ck"), null) && !usable("d9", "https://example.com/static/nng/glive/icon/d9.png", null) && usable("d1", free("d1"), null), "권한을 모르면 기본 이모티콘만 그림이다");
  const fever = judge({ emojiPacks: [], fevertimeEmojiPacks: [{ emojiPackLocked: false, emojis: [e("f1", etc("f1"))] }] }, null);
  check(usable("f1", etc("f1"), fever), "받은 피버타임 이모티콘은 그림이다");
  const both = make();
  both.emojiPacks[0].emojis.push(e("ck", etc("ck")));
  check(!("ck" in judge(both, false).locked), "다른 팩에서 쓸 수 있으면 잠그지 않는다");
  check(keys(judge(null).available) === "" && keys(judge({ subscriptionEmojiPacks: null }).locked) === "", "빈 응답에서 멈추지 않는다");

  // ── 치트키 묻기 ──
  server.requests.length = 0;
  server.cheat = { [C1]: true, [ME]: false };
  check("ck" in (await load(ME, async () => C1)).available && server.requests.length === 2, "채팅한 채널에서 이용 중이면 더 묻지 않는다");
  server.cheat = { [ME]: true };
  check("ck" in (await load(ME, () => C1)).available, "앞 채널에서 답이 없으면 내 채널로 다시 묻는다");
  server.cheat = {};
  server.requests.length = 0;
  const unknown = await load(ME, () => "");
  check("ck" in unknown.locked && "t1" in unknown.available && server.requests.length === 3, "내 정보를 못 받으면 한 번 더 묻고, 그래도 모르면 치트키 이모티콘만 잠근다");
  server.content = { ...make(), cheatKeyEmojiPacks: [] };
  server.requests.length = 0;
  await load(ME, () => C1);
  check(server.requests.length === 1, "치트키 팩이 없으면 내 정보를 묻지 않는다");
  server.ok = false;
  server.requests.length = 0;
  check(await load(ME) === null && server.requests.length === 2, "팩을 못 받으면 한 번 더 받아 보고 null 이다");
  server.ok = true;
  server.content = make();
  server.cheat = { [ME]: false };

  // ── 프로필의 내 채팅 기록 / 방장·매니저 채팅 ──
  const content = read("src/content.js");
  const urls = { d1: free("d1"), t1: one.imageUrl, t2: two.imageUrl, x1: lockedOne.imageUrl, ck: etc("ck") };
  const ctx = base();
  Object.assign(ctx, {
    CHAT_RECAP_EMOJI_KEY: "map", CHAT_RECAP_LOCKED_EMOJI_KEY: "locked",
    chatHistoryStore: () => ({ get: async () => ({ map: { [ME]: { ...urls } }, locked: { [ME]: { t2: C1 } } }) }),
    currentRecapChannelId: () => C1, escapeHtml: String, escapeAttribute: String, RECAP_EMOJI_HOST: /^https:\/\/[a-z-]+\.pstatic\.net\//,
  });
  vm.runInNewContext(`${cut(content, "function recapSubscriptionEmojiChannelFromUrl", "  // 방장·매니저 패널 본문.")}
    ${cut(content, "let dlgEmojiMap = Object.create(null);", "  // {:키:} 를 이미지(구독 중)")}
    globalThis.api = { loadDialogEmojiMap, renderRecapMessageHtml };`, ctx);
  await ctx.api.loadDialogEmojiMap(ME);
  const shown = (mine, extra) => Object.keys(urls).filter((key) => /<img/.test(ctx.api.renderRecapMessageHtml(`{:${key}:}`, extra, mine))).join();
  check(shown(true) === "d1,t1", "내 채팅: 잠긴 구독·2티어·치트키 이모티콘은 이름으로 보인다");
  check(shown(true, urls) === "d1,t1", "내 채팅에 그림 주소가 딸려 와도 같다");
  check(shown(false) === "d1,t1,t2,ck", "방장·매니저 채팅: 다른 사람의 2티어·치트키 이모티콘은 그대로 그림이다");

  server.ok = false;
  await ctx.api.loadDialogEmojiMap(ME);
  check(shown(true) === "d1" && shown(true, urls) === "d1", "내 채팅: 권한을 못 받으면 기본 이모티콘만 그림이다");
  check(shown(false) === "d1,t1,x1,ck", "방장·매니저 채팅은 권한을 못 받아도 저장된 잠금만 따른다");
  server.ok = true;

  // ── 채팅 리캡 ──
  const recap = read("src/chatRecap.js");
  const saved = { map: { [ME]: { ...urls } }, locked: {} };
  const rc = base();
  Object.assign(rc, { chrome: { storage: { local: { get: async () => structuredClone(saved), set: async (value) => Object.assign(saved, structuredClone(value)) } } } });
  vm.runInNewContext(`const EMOJI_KEY = "map", LOCKED_EMOJI_KEY = "locked"; let emojiMap = ${JSON.stringify(urls)}, lockedEmojis = Object.create(null);
    const subscriptionEmojiChannelFromUrl = CheeseEmojiAccess.channelFromUrl;
    ${cut(recap, "function normalizeLockedEmojiMap", "  let emojiMap = Object.create(null);")}
    const EMOJI_HOST = /^https:\\/\\/[a-z-]+\\.pstatic\\.net\\//, document = { createElement: (tag) => ({ tag }), createTextNode: (text) => ({ tag: "text", text }) };
    ${cut(recap, "let emojiPacksTried = false;", "  // 인증 마크. 내역 페이지와 같은")}
    globalThis.api = { fill: fillMissingEmojis, again: () => { emojiPacksTried = false; }, add: (key, url) => { emojiMap[key] = url; },
      shown: () => Object.keys(${JSON.stringify(urls)}).filter((key) => { const out = []; appendMessageParts({ append: (node) => out.push(node) }, "{:" + key + ":}"); return out[0].tag === "img"; }).join() };`, rc);
  const items = [{ m: "{:ck:}", channelId: C1 }];
  check(rc.api.shown() === "d1", "리캡: 권한을 확인하기 전에는 기본 이모티콘만 그림이다");
  await rc.api.fill(ME, items, []);
  check(rc.api.shown() === "d1,t1", "리캡: 잠긴 구독·2티어·치트키 이모티콘은 이름으로 보인다");
  check(Object.keys(saved.map[ME]).join() === "d1,t1" && saved.locked[ME].t2 === C1, "저장된 사전에서도 못 쓰는 그림 주소를 지운다");
  server.content = make({ tier2Locked: false });
  server.cheat = { [ME]: true };
  rc.api.again();
  await rc.api.fill(ME, items, []);
  check(rc.api.shown().split(",").sort().join() === "ck,d1,t1,t2", "다시 쓸 수 있게 되면 그림이 돌아온다");
  const before = JSON.stringify(saved);
  server.ok = false;
  rc.api.again();
  await rc.api.fill(ME, items, []);
  check(rc.api.shown() === "d1" && JSON.stringify(saved) === before, "리캡: 권한을 못 받으면 기본 이모티콘만 그림이고, 저장된 주소는 지우지 않는다");
  server.ok = true;
  server.cheat = {};
  await rc.api.fill(ME, items, []);
  check(rc.api.shown().split(",").sort().join() === "d1,t1,t2", "리캡: 치트키만 모르면 치트키 이모티콘만 이름이다");
  rc.api.add("ck", etc("ck"));
  check(!rc.api.shown().includes("ck"), "가져오기로 주소가 다시 들어와도 확인된 권한을 따른다");
  server.requests.length = 0;
  await rc.api.fill(C2, items, []);
  check(server.requests[0]?.includes(C2), "계정이 바뀌면 새 계정으로 다시 확인한다");
  server.content = make();
  server.cheat = { [ME]: false };

  // ── 내 채팅 보관함 ──
  const archive = read("src/chatArchive.js");
  const ac = base();
  vm.runInNewContext(`const state = { emojiMap: ${JSON.stringify(urls)}, lockedEmojis: {} };
    ${cut(archive, "async function applyEmojiPackAccess", "  async function loadStars")} globalThis.api = { applyEmojiPackAccess, state };`, ac);
  await ac.api.applyEmojiPackAccess(ME, () => C1);
  check(Object.keys(urls).filter((key) => !(key in ac.api.state.lockedEmojis) && ac.api.state.emojiMap[key]).join() === "d1,t1", "보관함: 잠긴 구독·2티어·치트키 이모티콘은 이름으로 보인다");

  server.ok = false;
  vm.runInNewContext(`state.emojiMap = ${JSON.stringify(urls)}; state.lockedEmojis = {};`.replace(/state\./g, "api.state."), ac);
  await ac.api.applyEmojiPackAccess(ME, () => C1);
  check(Object.keys(ac.api.state.emojiMap).join() === "d1", "보관함: 권한을 못 받으면 기본 이모티콘만 그림이다");
  server.ok = true;

  // ── 후원·구독 통계 ──
  const stats = read("src/supportStats.js");
  const sc = base();
  Object.assign(sc, { chrome: { storage: { local: { get: async () => ({ map: { [ME]: { ...urls } }, locked: {} }) } } } });
  vm.runInNewContext(`const EMOJI_KEY = "map", LOCKED_EMOJI_KEY = "locked", HASH_RE = /^[0-9a-f]{32}$/i, EMOJI_HOST_RE = /^https:\\/\\/[a-z-]+\\.pstatic\\.net\\//;
    const state = { emojiMap: {}, lockedEmojis: {}, subscribedNow: new Set(["${C1}"]) };
    const el = (tag, name, text) => ({ tag, text, addEventListener() {} });
    ${cut(stats, "async function loadEmojiMaps", "  async function fetchSubscriptionList")}
    ${cut(stats, "const subscriptionEmojiChannel", "  // ── 채널 순위")}
    globalThis.api = { loadEmojiMaps, shown: (keys) => keys.filter((key) => { const out = []; appendMessage({ append: (node) => out.push(node) }, "{:" + key + ":}"); return out[0].tag === "img"; }).join() };`, sc);
  await sc.api.loadEmojiMaps(ME, () => C1);
  check(sc.api.shown(Object.keys(urls)) === "d1,t1", "후원·구독 통계: 잠긴 구독·2티어·치트키 이모티콘은 이름으로 보인다");
  server.ok = false;
  await sc.api.loadEmojiMaps(ME, () => C1);
  check(sc.api.shown(Object.keys(urls)) === "d1", "후원·구독 통계: 권한을 못 받으면 기본 이모티콘만 그림이다");
  server.ok = true;

  // ── 싣기 ──
  const manifest = JSON.parse(read("manifest.json"));
  const entry = manifest.content_scripts.find((item) => item.js.includes("src/content.js"));
  check(entry.js.indexOf("src/emojiAccess.js") >= 0 && entry.js.indexOf("src/emojiAccess.js") < entry.js.indexOf("src/content.js") &&
    ["chatRecap", "chatArchive", "supportStats"].every((name) => read(`${name}.html`).indexOf("src/emojiAccess.js") > 0 && read(`${name}.html`).indexOf("src/emojiAccess.js") < read(`${name}.html`).indexOf(`src/${name}.js`)),
  "네 화면 모두 판정을 먼저 싣는다");
  console.log(`전부 통과(${count})`);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

// 다시보기 채팅 입력의 이모티콘 버튼·패널·미리보기(일반 다시보기·멀티뷰 공용).
//
// 목록 고르기·글자 수는 vm 으로, 화면 동작은 가짜 치지직 다시보기 문서(https 가로채기)에서 신뢰된 입력으로 본다.
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { mkdtempSync, rmSync, readFileSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { URL } = require("node:url");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
const read = (file) => readFileSync(path.join(ROOT, file), "utf8");
const source = read("src/replayLocalChat.js");
const recentSource = read("src/vodChatRecentEmoji.js");
const checks = [];
const check = (condition, label) => {
  assert.ok(condition, label);
  checks.push(label);
};
const HASH = "0123456789abcdef0123456789abcdef";
const HASH2 = "89abcdef0123456789abcdef01234567";
const VIDEO_CHANNEL = "fedcba9876543210fedcba9876543210";
const img = (name) => `https://ssl.pstatic.net/fake/${name}.png`;
const many = (prefix, count) => Array.from({ length: count }, (_, i) => ({ emojiId: `${prefix}_${i + 1}`, imageUrl: img(`${prefix}${i + 1}`) }));
const PACKS = {
  emojiPacks: [
    { emojiPackId: "dp_1", emojiPackName: "기본", emojiPackImageUrl: img("dp"), emojiPackLocked: false, emojis: [...many("d", 60),
      { emojiId: "bad_host", imageUrl: "https://example.com/a.png" }, { emojiId: "bad_scheme", imageUrl: "http://ssl.pstatic.net/a.png" },
      { emojiId: "", imageUrl: img("x") }, { emojiId: "a:}b", imageUrl: img("x") }] },
    { emojiPackId: "dp_2", emojiPackName: "잠긴 기본", emojiPackLocked: true, emojis: many("locked", 2) },
    ...Array.from({ length: 9 }, (_, i) => ({ emojiPackId: `ep_${i}`, emojiPackName: `행사 ${i}`, emojiPackImageUrl: img(`ep${i}`), emojiPackLocked: false, emojis: many(`ev${i}`, 3) })),
  ],
  cheatKeyEmojiPacks: [{ emojiPackId: "ck_1", emojiPackName: "치트키", emojiPackImageUrl: img("ck"), emojiPackLocked: false, emojis: many("ck", 2) }],
  subscriptionEmojiPacks: [
    { emojiPackId: "s_open", emojiType: "SUBSCRIPTION_CHANNEL", emojiPackName: "구름빵집", emojiPackImageUrl: img("s1"), emojiPackLocked: false, emojiTier2Locked: true, tier2BrandName: "2티어", emojis: many("s1all", 3), tier1Emojis: many("s1", 2), tier2Emojis: many("s1t2", 2) },
    { emojiPackId: "s_only2", emojiType: "SUBSCRIPTION_CHANNEL", emojiPackName: "2티어만", emojiPackImageUrl: img("s4"), emojiPackLocked: false, emojiTier2Locked: true, emojis: many("s4", 2), tier1Emojis: [], tier2Emojis: many("s4", 2) },
    { emojiPackId: "s_two", emojiType: "SUBSCRIPTION_CHANNEL", emojiPackName: "달빛호수", emojiPackImageUrl: img("s2"), emojiPackLocked: false, emojiTier2Locked: false, tier2BrandName: "호수단", emojis: [], tier1Emojis: many("s2", 2), tier2Emojis: many("s2t2", 2) },
    { emojiPackId: "s_locked", emojiType: "SUBSCRIPTION_CHANNEL", emojiPackName: "잠긴 구독", emojiPackLocked: true, emojiTier2Locked: true, tier1Emojis: many("s3", 2), tier2Emojis: [] },
    { emojiPackId: VIDEO_CHANNEL, emojiType: "SUBSCRIPTION_CHANNEL", emojiPackName: "지금채널", emojiPackImageUrl: img("s5"), emojiPackLocked: false, emojiTier2Locked: true, emojis: [], tier1Emojis: many("cur", 2), tier2Emojis: [] },
    { emojiPackId: "s_def", emojiType: "SUBSCRIBER_DEFAULT", emojiPackName: "구독자 공통", emojiPackImageUrl: img("sd"), emojiPackLocked: false, emojis: many("sd", 2), tier1Emojis: [], tier2Emojis: [] },
  ],
  fevertimeEmojiPacks: [
    { emojiPackId: "f_1", emojiPackName: "피버 1", emojiPackLocked: false, emojis: many("fv", 2) },
    { emojiPackId: "f_2", emojiPackName: "피버 2", emojiPackLocked: false, emojis: many("fv", 3) },
    { emojiPackId: "f_3", emojiPackName: "잠긴 피버", emojiPackLocked: true, emojis: many("fvlock", 1) },
  ],
};

// ── 목록 고르기·글자 수 ──────────────────────────────────────────────────
const context = {
  URL,
  location: { origin: "chrome-extension://test", pathname: "/multiviewWatch.html" },
  getComputedStyle: () => ({ flexDirection: "column" }),
};
context.globalThis = context;
vm.runInNewContext(source, context);
const api = context.CheeseReplayLocalChat;
const ids = (packs) => packs.flatMap((pack) => pack.sections.flatMap((section) => section.emojis.map((emoji) => emoji.id)));
const plain = Array.from(api.normalizeEmojiPacks(PACKS));
const plainIds = Array.from(ids(plain));
check(!plainIds.some((id) => /^(locked|s3|s4|s1t2|s1all)_/.test(id)), "잠긴 팩과 잠긴 2티어 이모티콘은 빼고, 전체 목록(emojis)으로 새지 않는다");
check(["d_1", "s1_1", "s2_1", "s2t2_1", "sd_1"].every((id) => plainIds.includes(id)), "기본·구독 1티어·열린 2티어·구독자 공통 이모티콘은 넣는다");
check(!plainIds.some((id) => id.startsWith("ck_")) && Array.from(ids(Array.from(api.normalizeEmojiPacks(PACKS, { cheatKey: true })))).includes("ck_1"),
  "치트키 팩은 쓸 수 있다고 확인했을 때만 넣는다");
const ordered = Array.from(api.normalizeEmojiPacks(PACKS, { cheatKey: true, channelId: VIDEO_CHANNEL }));
check(ordered.slice(0, 3).map((pack) => pack.id).join() === `cheese:fever,${VIDEO_CHANNEL},dp_1` && ordered.findIndex((pack) => pack.id === "ck_1") < ordered.findIndex((pack) => pack.id === "s_open"),
  "차례는 피버타임 → 지금 채널 팩 → 기본·치트키 → 다른 구독 팩이다");
check(Array.from(ids([ordered[0]])).join() === "fv_1,fv_2,fv_3", "피버타임 팩은 한 묶음으로 합치고(겹친 것은 한 번) 잠긴 팩은 뺀다");
check(api.normalizeEmojiPacks({ ...PACKS, subscriptionEmojiPacks: null, fevertimeEmojiPacks: null }).length > 0, "구독·피버타임 값이 null 이어도 기본 팩은 나온다");
const tier2Of = (extra) => Array.from(ids(Array.from(api.normalizeEmojiPacks({ subscriptionEmojiPacks: [{ ...PACKS.subscriptionEmojiPacks[2], emojiTier2Locked: undefined, ...extra }] }))));
check(!tier2Of({}).includes("s2t2_1") && !tier2Of({ emojiTier2Locked: null }).includes("s2t2_1") && tier2Of({ emojiTier2Locked: false }).includes("s2t2_1") && tier2Of({}).includes("s2_1"),
  "2티어는 열렸다고 분명히 온 때만 넣는다(값이 없으면 1티어만)");
const subIds = (pack) => { const value = { emojiPackId: "s_z", emojiType: "SUBSCRIPTION_CHANNEL", emojiPackLocked: false, emojiTier2Locked: false, emojis: many("all", 2), tier1Emojis: many("one", 1), tier2Emojis: many("two", 1), ...pack };
  for (const key of Object.keys(value)) if (value[key] === "지움") delete value[key];
  return Array.from(ids(Array.from(api.normalizeEmojiPacks({ subscriptionEmojiPacks: [value] })))).join(); };
check(subIds({}) === "two_1,one_1" && subIds({ emojiPackLocked: "지움" }) === "" && subIds({ emojiPackLocked: null }) === "", "구독 팩의 잠금 값이 없으면 잠긴 것으로 본다");
check(subIds({ tier1Emojis: "지움", tier2Emojis: "지움", emojiTier2Locked: true }) === "" && subIds({ tier1Emojis: [], tier2Emojis: [], emojiTier2Locked: "지움" }) === "" && subIds({ tier1Emojis: [], tier2Emojis: [] }) === "all_1,all_2",
  "등급별 목록 없이 전체 목록만 오면 2티어까지 열렸을 때만 넣는다");
check(subIds({ emojiType: "SUBSCRIBER_DEFAULT", tier1Emojis: [], tier2Emojis: [], emojiTier2Locked: "지움" }) === "all_1,all_2", "등급이 없는 구독자 공통 팩은 열려 있으면 넣는다");
check(!plainIds.some((id) => id.startsWith("bad_") || !id || id.includes(":")), "주소가 https·pstatic.net 이 아니거나 키가 이상하면 뺀다");
check(api.normalizeEmojiPacks(null).length === 0 && api.normalizeEmojiPacks({ emojiPacks: "x" }).length === 0, "이상한 응답은 빈 목록이다");
check(api.messageLength("가나{:d_1:}") === "가나{:d_1:}".length, "모르는 키는 글자 그대로 센다");

// ── 멀티뷰 채팅 줄 ───────────────────────────────────────────────────────
const watch = read("src/multiviewWatch.js");
const renderText = vm.runInNewContext(`(() => {
  const vodChatEmojiMap = { old_1: "${img("old")}" };
  const esc = (v) => String(v).replace(/[&<>"]/g, (c) => "&#" + c.charCodeAt(0) + ";");
  ${/function renderVodChatText\(message\) \{[\s\S]*?\n    \}\n/.exec(watch)[0]} return renderVodChatText; })()`);
const localHtml = renderText({ local: true, text: "<b>{:d_1:}{:old_1:}", emojis: { d_1: img("d1") } });
check(localHtml.includes(`src="${img("d1")}"`) && localHtml.includes("{:old_1:}") && !localHtml.includes("<b>"),
  "멀티뷰: 내 채팅은 고른 이모티콘만 그림으로, 모르는 키는 쓴 그대로 보인다");
check(renderText({ text: "{:old_1:}{:none:}", emojis: {} }).endsWith("none"), "멀티뷰: 다른 사람 채팅의 표시는 그대로다");
check(!/maxlength/i.test(read("multiviewWatch.html").match(/<textarea class="mv-vod-chat-compose-input"[\s\S]*?>/)[0]), "멀티뷰 입력칸에도 maxlength 를 두지 않는다");

// ── 부딪힘·전송 ──────────────────────────────────────────────────────────
check(!/_emoticon_["'`\]]|id = "emoji_area"|"alertdialog"/.test(source.replace(/\/\/.*$/gm, "")), "치지직 이모티콘 창의 표지를 쓰지 않는다(이모티콘 창 정리와 부딪히지 않게)");
check(!/innerHTML/.test(source.replace(/\/\/.*$/gm, "")) && !/method:\s*["'](?:POST|PUT|DELETE)/.test(source), "innerHTML 과 조회 아닌 요청을 쓰지 않는다");

const page = (theme) => `<!doctype html><html class="${theme === "dark" ? "theme_dark" : ""}" data-theme="${theme}"><head><meta charset="utf-8"><style>
*{box-sizing:border-box}body{margin:0;font-family:sans-serif}#outside{position:absolute;left:0;top:0;width:200px;height:100px}
aside{position:absolute;right:0;top:0;width:353px;height:643px;overflow:hidden}._stack_{position:absolute;inset:0}._container_{display:flex;flex-direction:column;height:100%}
._header_{height:44px;flex:none}._content_{flex:1;min-height:0;position:relative}._list_{height:100%;overflow:auto;display:flex;flex-direction:column-reverse}
${read("src/replayLocalChat.css")}</style></head><body><video class="webplayer-internal-video"></video><div id="outside" class="pzp-pc" tabindex="0"></div>
<aside id="vod-aside"><div class="_stack_"><div class="_container_"><div class="_header_"></div><div class="_content_"><div class="_list_" id="list" style="--chat-scale: 1.5"><div class="_list_bottom_"></div>
<div class="_item_"><div class="_chatting_message_">먼저 온 채팅</div></div></div></div></div></div></aside></body></html>`;

(async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "cheese-rlc-emo-"));
  const browser = spawn(
    process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    ["--headless=new", "--disable-gpu", "--no-first-run", "--remote-debugging-pipe", "--window-size=1200,700", `--user-data-dir=${dir}`],
    { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] },
  );
  let buf = "";
  let seq = 0;
  const pending = new Map();
  const server = { login: true, account: HASH, fever: true, tier2: true, fail: false, delay: 0, theme: "light", requests: [] };
  const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    browser.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
  });
  const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==";
  const answer = (sessionId, { requestId, request }) => {
    const url = new URL(request.url);
    const reply = (code, type, body, base64 = false) => call("Fetch.fulfillRequest", {
      requestId, responseCode: code,
      responseHeaders: [{ name: "content-type", value: type }, { name: "access-control-allow-origin", value: "https://chzzk.naver.com" }, { name: "access-control-allow-credentials", value: "true" }],
      body: base64 ? body : Buffer.from(body).toString("base64"),
    }, sessionId).catch(() => {});
    const json = (content) => reply(200, "application/json", JSON.stringify({ code: 200, content }));
    if (url.hostname === "ssl.pstatic.net") return reply(200, "image/png", PNG, true);
    if (url.hostname === "chzzk.naver.com") return reply(200, "text/html; charset=utf-8", page(server.theme));
    server.requests.push(`${request.method} ${url.pathname}`);
    if (url.pathname.endsWith("getUserStatus") && server.statusFail) return reply(500, "application/json", "{}");
    if (url.pathname.endsWith("getUserStatus"))
      return json(server.login ? { loggedIn: true, userIdHash: server.account, nickname: server.account === HASH2 ? "두번째닉" : "시험용닉" } : { loggedIn: false, userIdHash: null });
    if (url.pathname.includes("/subscribe/channels/")) return json({ subscribing: server.account === HASH, info: { lastBadgeImageUrl: img("badge") } });
    if (url.pathname.endsWith("/emoji-packs") && server.delay) {
      const wait = server.delay;
      server.delay = 0;
      setTimeout(() => answer(sessionId, { requestId, request }), wait);
      server.requests.pop();
      return undefined;
    }
    if (url.pathname.endsWith("/emoji-packs")) return server.fail ? reply(500, "application/json", "{}") : json({ ...PACKS, fevertimeEmojiPacks: server.fever ? PACKS.fevertimeEmojiPacks : null,
      subscriptionEmojiPacks: PACKS.subscriptionEmojiPacks.map((pack) => pack.emojiPackId === "s_two" ? { ...pack, emojiTier2Locked: !(server.tier2 && url.pathname.includes(VIDEO_CHANNEL)) } : pack) });
    if (url.pathname.endsWith("/my-info")) return json({ cheatKey: true });
    if (url.pathname.includes("/videos/")) return json({ channel: { channelId: url.pathname.endsWith("/777777") ? HASH : VIDEO_CHANNEL } });
    return json({});
  };
  browser.stdio[4].on("data", (chunk) => {
    buf += chunk;
    for (let at; (at = buf.indexOf("\0")) >= 0;) {
      const msg = JSON.parse(buf.slice(0, at));
      buf = buf.slice(at + 1);
      if (msg.method === "Fetch.requestPaused") answer(msg.sessionId, msg.params);
      const job = pending.get(msg.id);
      if (!job) continue;
      pending.delete(msg.id);
      msg.error ? job.reject(Error(JSON.stringify(msg.error))) : job.resolve(msg.result);
    }
  });
  try {
    const { targetId } = await call("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
    const s = (method, params) => call(method, params, sessionId);
    const ev = async (expression) => {
      const r = await s("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails));
      return r.result.value;
    };
    const until = async (expression, label) => {
      for (let i = 0; i < 60; i += 1) {
        if (await ev(expression)) return;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      assert.fail(`기다렸지만 되지 않음: ${label}`);
    };
    const P = ".cheese-replay-local-chat-emoji-";
    const click = async (selector) => {
      const point = await ev(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
      for (const type of ["mousePressed", "mouseReleased"])
        await s("Input.dispatchMouseEvent", { type, ...point, button: "left", clickCount: 1 });
    };
    const key = async (name, code = name, vk = 0) => {
      await s("Input.dispatchKeyEvent", { type: "keyDown", key: name, code, windowsVirtualKeyCode: vk });
      await s("Input.dispatchKeyEvent", { type: "keyUp", key: name, code, windowsVirtualKeyCode: vk });
    };
    const shot = async (name) => {
      if (!process.env.SHOT_DIR) return;
      const r = await s("Page.captureScreenshot", { format: "png" });
      writeFileSync(path.join(process.env.SHOT_DIR, `${name}.png`), Buffer.from(r.data, "base64"));
    };
    const value = () => ev(`document.querySelector("textarea").value`);
    const isOpen = () => ev(`(() => { const p = document.querySelector("${P}panel"); return !!p && !p.hidden; })()`);
    const emojiCalls = () => server.requests.filter((item) => item.endsWith("/emoji-packs")).length;
    // 목록이 나오면 늘 최근 탭부터다. 뒤의 시험이 칸을 쓰도록 기본 팩으로 옮긴다.
    const currentTab = () => ev(`document.querySelector('${P}tab[aria-pressed="true"]')?.dataset.packId || ""`);
    const listed = async (label, pack = "dp_1") => {
      await until(`(() => { const t = document.querySelector("${P}tabs"); return !!t && !t.hidden; })()`, label);
      assert.equal(await currentTab(), "cheese:recent", `${label}: 최근 탭부터 연다`);
      if (pack) await ev(`document.querySelector('[data-pack-id="${pack}"]').click()`);
    };
    await s("Page.enable");
    await s("Emulation.setDeviceMetricsOverride", { width: 1200, height: 720, deviceScaleFactor: 1, mobile: false });
    await s("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
    // 확장 저장소를 흉내 낸다. 치지직 페이지에서는 입력창이 MAIN world 라 저장소 대신 postMessage 로 묻는다.
    const store = `window.chrome = { storage: { local: { get: async (k) => { if (window.storeDelay) await new Promise((r) => setTimeout(r, window.storeDelay)); return { [k]: JSON.parse(sessionStorage.getItem(k) || "null") }; }, set: async (o) => { for (const k in o) sessionStorage.setItem(k, JSON.stringify(o[k])); } } } };`;
    const recentSaved = (account = HASH) => ev(`JSON.stringify(JSON.parse(sessionStorage.getItem("cheeseVodChatRecentEmojis") || "{}")["${account}"] || [])`);
    const boot = async () => {
      server.requests.length = 0;
      await s("Page.navigate", { url: "https://chzzk.naver.com/video/123456" });
      await until(`location.pathname === "/video/123456" && document.readyState === "complete"`, "문서");
      await ev(`${store} ${recentSource}; delete globalThis.CheeseVodChatRecentEmoji;`);
      await ev(source);
      await ev(`window.escapes = 0; document.addEventListener("keydown", (e) => { if (e.key === "Escape") window.escapes += 1; });
        window.postMessage({ source: "cheese-feature-flags", flags: {}, vodLocalChatEnabled: true }, "*")`);
      await until(`!!document.querySelector("${P}button")`, "이모티콘 버튼");
    };

    await boot();
    check(emojiCalls() === 0, "패널을 열기 전에는 목록을 받지 않는다");
    await click(`${P}button`);
    await listed("목록", "");
    check(/최근 사용한 이모티콘이 없습니다/.test(await ev(`document.querySelector("${P}empty").textContent`)), "최근이 비었어도 최근 탭부터 열고 안내를 보인다");
    await click('[data-pack-id="dp_1"]');
    check(server.requests.includes(`GET /service/v1/channels/${VIDEO_CHANNEL}/emoji-packs`) && server.requests.every((item) => item.startsWith("GET ")),
      "치지직처럼 보고 있는 채널로 조회(GET)만 한다");
    check(server.requests.includes(`GET /service/v1.1/channels/${VIDEO_CHANNEL}/my-info`) && await ev(`!!document.querySelector('[data-pack-id="ck_1"]')`),
      "치트키 팩이 있으면 내 정보의 cheatKey 를 확인하고 넣는다");
    const layout = await ev(`(() => {
      const panel = document.querySelector("${P}panel").getBoundingClientRect(), form = document.querySelector("form").getBoundingClientRect();
      const cells = [...document.querySelectorAll("${P}cell")].map((c) => c.getBoundingClientRect());
      const image = document.querySelector("${P}cell img").getBoundingClientRect();
      return { height: panel.height, gap: Math.round(form.top - panel.bottom), columns: cells.filter((c) => c.top === cells[0].top).length, cell: cells[0].width, image: image.width };
    })()`);
    check(layout.height === 332 && layout.gap <= 0 && layout.gap >= -2 && layout.columns === 6 && layout.cell === 40 && layout.image === 32, "기본 폭(353px)에서 높이 332px(298 + 미리보기 줄) · 한 줄 6칸 · 칸 40px · 그림 32px");
    check(await ev(`[...document.querySelectorAll("${P}tab")].slice(0, 4).map((t) => t.dataset.packId).join()`) === `cheese:recent,cheese:fever,${VIDEO_CHANNEL},dp_1`, "최근·피버타임·지금 채널·기본 차례다");
    await shot("light");
    await click('[data-pack-id="cheese:fever"]');
    check(await ev(`document.querySelectorAll("${P}cell").length`) === 3 && await ev(`document.querySelector("${P}title").textContent`) === "피버타임 보상 이모티콘", "피버타임 탭에 받은 이모티콘이 나온다");
    await shot("fever");
    await click('[data-pack-id="cheese:recent"]');
    await click('[data-pack-id="dp_1"]');

    // 붙어 있는 제목 위로 그림이 비치지 않는다.
    const above = await ev(`(async () => { const b = document.querySelector("${P}body"); b.scrollTop = 130; await new Promise(requestAnimationFrame);
      const r = b.getBoundingClientRect(), t = document.querySelector("${P}title").getBoundingClientRect(); return { gap: t.top - r.top, scrolled: b.scrollTop }; })()`);
    check(above.scrolled === 130 && Math.abs(above.gap) < 0.5, "스크롤하면 제목이 목록 맨 위에 붙어 위쪽으로 그림이 비치지 않는다");
    await shot("scrolled");
    await click(`${P}button`);
    await click(`${P}button`);
    check(await ev(`document.querySelector("${P}body").scrollTop`) === 0 && await currentTab() === "cheese:recent", "닫았다 열면 다른 탭을 보고 있었어도 최근 탭의 맨 위부터 보인다");
    await click('[data-pack-id="dp_1"]');
    const place = () => ev(`(() => { const p = document.querySelector("${P}panel").getBoundingClientRect(), f = document.querySelector("form").getBoundingClientRect(); return [p.top, p.bottom, f.height, document.querySelector("${P}cell").getBoundingClientRect().top].join(); })()`);
    const before = await place();

    // 커서 자리에 넣기.
    await s("Input.insertText", { text: "앞뒤" });
    await key("ArrowLeft", "ArrowLeft", 37);
    await click(`${P}cell[data-emoji-id="d_1"]`);
    await click(`${P}cell[data-emoji-id="d_2"]`);
    check(await value() === "앞{:d_1:}{:d_2:}뒤" && await isOpen(), "커서 자리에 차례로 들어가고 패널은 열린 채로 있다");
    check(await ev(`(() => { const p = document.querySelector("${P}panel ${P}preview"); return !p.hidden && p.querySelectorAll("img").length === 2 && p.querySelector("${P}preview-text").textContent === "앞뒤"; })()`),
      "열려 있는 동안 미리보기는 패널 맨 아래 줄에 나온다");
    for (let i = 0; i < 22; i += 1) await click(`${P}cell[data-emoji-id="d_3"]`);
    const many22 = await ev(`(() => { const t = document.querySelector("textarea"), p = document.querySelector("${P}preview-text"); return { tokens: t.value.split("{:d_3:}").length - 1, caret: t.scrollTop + t.clientHeight >= t.scrollHeight - 21, end: p.scrollLeft + p.clientWidth >= p.scrollWidth * 0.8 && p.scrollLeft > 0 }; })()`);
    check(many22.tokens === 22 && await place() === before, "같은 자리를 이어서 눌러 여러 개 넣어도 패널·칸·입력창이 움직이지 않는다");
    check(many22.caret && many22.end, "입력칸과 미리보기는 방금 넣은 쪽을 보인다");
    await shot("many");
    await until(`(sessionStorage.getItem("cheeseVodChatRecentEmojis") || "").includes("d_3")`, "고른 이모티콘 저장");
    check(await recentSaved() === '["d_3","d_2","d_1"]', "보내지 않아도 고르는 순간 최근 목록에 남는다");
    await click(`${P}button`);
    check(await ev(`(() => { const p = document.querySelector("${P}preview"), t = document.querySelector("textarea"); return !p.closest("${P}panel") && !p.hidden && t.clientHeight === 60; })()`), "닫으면 미리보기가 입력칸 위로 가고 입력칸도 내용에 맞춰 커진다");
    await shot("closed");
    await ev(`(() => { const t = document.querySelector("textarea"); t.focus(); t.select(); document.execCommand("delete"); })()`);
    await s("Input.insertText", { text: "앞{:d_1:}{:d_2:}뒤" });
    await ev(`document.querySelector("textarea").setSelectionRange(15, 15)`);
    await click(`${P}button`);
    await key("Backspace", "Backspace", 8);
    check(await value() === "앞{:d_1:}뒤", "Backspace 는 이모티콘 하나를 통째로 지운다");
    await key("ArrowLeft", "ArrowLeft", 37);
    await ev(`document.querySelector("textarea").setSelectionRange(1, 1)`);
    await key("Delete", "Delete", 46);
    check(await value() === "앞뒤" && await ev(`!document.querySelector("${P}preview img")`), "Delete 도 같다");
    await ev(`document.execCommand("undo")`);
    check(await value() === "앞{:d_1:}뒤", "되돌리기가 된다");

    // Esc 순서.
    await key("Escape", "Escape", 27);
    check(!(await isOpen()) && await ev(`document.activeElement.tagName`) === "TEXTAREA" && await ev("window.escapes") === 0,
      "첫 Esc 는 패널만 닫고 입력창·페이지로 넘어가지 않는다");
    await key("Escape", "Escape", 27);
    check(await ev(`document.activeElement.id`) === "outside", "다음 Esc 는 입력창에서 나간다");
    await key("j", "KeyJ", 74);
    check(await ev(`document.activeElement.tagName`) === "TEXTAREA", "J 로 다시 입력창에 들어간다");

    // 다시 열기·바깥 누르기.
    await click(`${P}button`);
    check(await isOpen() && await ev(`document.querySelectorAll("${P}cell").length`) > 0 && emojiCalls() === 1 && !(await ev(`document.querySelector("${P}panel ${P}preview").hidden`)), "다시 열 때는 받은 목록을 쓴다");
    await click("textarea");
    check(await isOpen(), "입력창을 눌러도 닫히지 않는다");
    await click("#outside");
    check(!(await isOpen()), "바깥을 누르면 닫힌다");

    // 팩 바꾸기.
    await click(`${P}button`);
    check(await ev(`(() => { const l = document.querySelector("${P}tab-list"); return l.scrollWidth > l.clientWidth; })()`) && await ev(`document.querySelectorAll("${P}arrow:not([hidden])").length`) === 2,
      "묶음이 넘치면 좌우 화살표가 나온다");
    for (let i = 0; i < 4; i += 1) {
      if (await ev(`document.querySelectorAll("${P}arrow")[1].disabled`)) break;
      await click(`${P}arrow:last-child`);
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
    await click('[data-pack-id="s_two"]');
    check(await ev(`[...document.querySelectorAll("${P}title")].map((t) => t.textContent).join("|")`) === "달빛호수 · 호수단 전용|달빛호수", "구독 팩은 2티어 전용과 1티어를 나눠 보인다");

    // 글자 수.
    const fill = async (text) => {
      await ev(`(() => { const t = document.querySelector("textarea"); t.focus(); t.select(); document.execCommand("delete"); })()`);
      if (text) await s("Input.insertText", { text });
    };
    await fill("가".repeat(299));
    await click(`${P}cell[data-emoji-id="s2_1"]`);
    check((await value()).endsWith("{:s2_1:}") && await ev(`!document.querySelector(".cheese-replay-local-chat-send").disabled`), "이모티콘 하나를 1자로 세어 299자 뒤에 들어간다");
    await click(`${P}cell[data-emoji-id="s2_1"]`);
    check((await value()).split("{:s2_1:}").length === 2 && await ev(`!document.querySelector("${P}note").hidden`), "300자를 넘으면 넣지 않고 알린다");
    await s("Input.insertText", { text: "나다" });
    check(await value() === "가".repeat(299) + "{:s2_1:}", "글자도 300자를 넘으면 들어가지 않는다");
    await fill("나".repeat(400));
    check(await value() === "나".repeat(300), "긴 글을 붙여 넣으면 300자에서 자른다");

    // 보내기: 그림·크기·모르는 키.
    await fill("와 {:d_3:} {:없는키:}<b>");
    await key("Enter", "Enter", 13);
    await until(`!!document.querySelector("[data-cheese-replay-local-chat] img.cheese-replay-local-chat-emoji")`, "내 채팅 줄");
    const row = await ev(`(() => { const t = document.querySelector("[data-cheese-replay-local-chat] .cheese-replay-local-chat-text");
      const i = t.querySelector("img"); return { text: t.textContent, images: t.querySelectorAll("img").length, src: i.src, alt: i.alt, width: getComputedStyle(i).width, line: getComputedStyle(t).lineHeight, bold: !!t.querySelector("b") }; })()`);
    check(row.images === 1 && row.src === img("d3") && row.alt === "{:d_3:}" && row.text === "와  {:없는키:}<b>" && !row.bold, "내 채팅 줄에서 그림으로 그리고, 모르는 키와 태그는 글자 그대로 둔다");
    check(row.width === "36px" && row.line === "37.5px", "그림 크기·줄높이가 치지직 채팅 크기 150%를 따른다");
    check(!(await isOpen()) && await value() === "" && await ev(`document.activeElement.tagName`) === "TEXTAREA", "Enter 로 보내면 패널을 닫고 입력창에 남는다");
    check(JSON.parse(await recentSaved())[0] === "d_3" && !(await recentSaved()).includes("없는키"), "보낸 이모티콘을 최근 목록에 남긴다(모르는 키는 빼고)");
    await fill("{:s2_1:}{:d_4:}{:s2_1:}{:d_3:}");
    await click(".cheese-replay-local-chat-send");
    await until(`(sessionStorage.getItem("cheeseVodChatRecentEmojis") || "").includes("d_4")`, "최근 목록");
    check(!(await isOpen()) && await recentSaved() === '["d_3","s2_1","d_4","d_2","d_1"]', "마지막에 쓴 것이 맨 앞이고 같은 것은 한 번만 남는다");
    await ev(`(() => { const all = JSON.parse(sessionStorage.getItem("cheeseVodChatRecentEmojis")); all["${HASH}"].unshift("gone_1"); sessionStorage.setItem("cheeseVodChatRecentEmojis", JSON.stringify(all)); })()`);
    await click(`${P}button`);
    await until(`document.querySelectorAll("${P}cell").length === 5`, "최근 탭");
    check(await ev(`document.querySelector('${P}tab[aria-pressed="true"]').dataset.packId`) === "cheese:recent" && await ev(`[...document.querySelectorAll("${P}cell")].map((c) => c.dataset.emojiId).join()`) === "d_3,s2_1,d_4,d_2,d_1",
      "최근 탭에 쓴 차례로 나오고, 지금 쓸 수 없는 이모티콘은 뺀다");
    await shot("recent");
    await shot("sent");

    // 한글 조합 중 고르기.
    await s("Input.imeSetComposition", { text: "하", selectionStart: 1, selectionEnd: 1 });
    await click(`${P}cell[data-emoji-id="s2_1"]`);
    check(await isOpen() && await value() === "하{:s2_1:}", "한글을 조합하던 중에 골라도 글자가 겹치거나 사라지지 않는다");

    // 낮은 채팅창.
    await fill("");
    await ev(`document.querySelector("aside").style.height = "330px"`);
    await new Promise((resolve) => setTimeout(resolve, 100));
    check(await ev(`(() => { const p = document.querySelector("${P}panel").getBoundingClientRect(); return p.top >= document.querySelector("aside").getBoundingClientRect().top && p.height < 298; })()`), "채팅창이 낮으면 위가 잘리지 않게 줄인다");

    // 광고 중 잠금.
    await ev(`CheeseReplayLocalChat.setComposerBlocked(document.querySelector("form"), true)`);
    check(!(await isOpen()) && await ev(`document.querySelector("${P}button").disabled`), "광고 중에는 닫고 버튼도 잠근다");
    await ev(`window.postMessage({ source: "cheese-feature-flags", flags: {}, vodLocalChatEnabled: false }, "*")`);
    await until(`!document.querySelector("${P}button")`, "설정 끄기");
    check(await ev(`!document.querySelector("${P}panel") && !document.querySelector("form")`), "설정을 끄면 버튼·패널도 함께 사라진다");

    // 실패 → 다시 시도, 로그인하지 않음.
    server.fail = true;
    server.theme = "dark";
    await boot();
    await click(`${P}button`);
    await until(`!!document.querySelector("${P}retry")`, "실패 안내");
    await s("Input.insertText", { text: "글자" });
    check(/불러오지 못했습니다/.test(await ev(`document.querySelector("${P}status-text").textContent`)) && await value() === "글자", "목록을 못 받으면 안내와 다시 시도가 나오고 글자는 그대로 쓴다");
    await shot("error-dark");
    server.fail = false;
    await click(`${P}retry`);
    await listed("다시 시도");
    check(emojiCalls() === 2, "다시 시도하면 목록을 다시 받는다");
    await shot("dark");
    // 쓸 수 있는지는 영상마다, 마지막으로 받은 목록으로만 정한다.
    await boot();
    await click(`${P}button`);
    await listed("권한 시험 목록");
    const sentEmojis = (videoNo) => ev(`(() => { const s = CheeseReplayLocalChat.createSession(); s.setVideo("${videoNo}"); return Object.keys(s.add("{:s2t2_1:}{:s2_1:}", 1).emojis).join(); })()`);
    check(await sentEmojis("123456") === "s2t2_1,s2_1", "2티어가 열려 있으면 그림으로 보낸다");
    check(await sentEmojis("777777") === "", "목록을 받지 않은 다른 영상에서는 글자 그대로다");
    await ev(`(() => { const f = document.createElement("form"); f.id = "other"; f.style.cssText = "position:absolute;left:300px;top:400px;width:353px"; const c = document.createElement("div"); c.className = "cheese-replay-local-chat-input-container";
      const t = document.createElement("textarea"), b = document.createElement("button"); c.append(t); f.append(c, b); document.body.append(f);
      CheeseReplayLocalChat.bindComposer({ form: f, input: t, button: b, onSend() {}, getVideoNo: () => "777777" }); })()`);
    await click(`#other ${P}button`);
    await until(`document.querySelectorAll("#other ${P}cell").length > 0`, "다른 영상 목록");
    check(await sentEmojis("777777") === "s2_1" && await sentEmojis("123456") === "s2t2_1,s2_1", "다른 영상의 목록에서 잠겼으면 코드를 직접 써도 그림이 되지 않는다");
    await ev(`document.getElementById("other").remove()`);
    server.tier2 = false;
    const calls = emojiCalls();
    await click(`${P}button`);
    await click(`${P}button`);
    check(emojiCalls() === calls, "10분 안에는 다시 열어도 목록을 다시 받지 않는다");
    await ev(`(() => { const now = Date.now; Date.now = () => now() + 11 * 60 * 1000; })()`);
    await click(`${P}button`);
    await until(`!!document.querySelector('[data-pack-id="s_two"]') && !document.querySelector("${P}status")`, "다시 받은 목록");
    check(emojiCalls() === calls + 1 && await sentEmojis("123456") === "s2_1", "10분이 지나면 다시 받고, 그 사이 잠긴 2티어는 코드를 직접 써도 그림이 되지 않는다");

    // 오래된 권한·바뀐 계정: 창을 열지 않고 코드를 직접 쓰거나 그대로 보내도 다시 확인한다.
    const later = () => ev(`(() => { const now = Date.now; Date.now = () => now() + 11 * 60 * 1000; })()`);
    const rows = () => ev(`document.querySelectorAll("[data-cheese-replay-local-chat]").length`);
    const lastRow = () => ev(`(() => { const t = [...document.querySelectorAll("[data-cheese-replay-local-chat] .cheese-replay-local-chat-text")].find((el) => el.textContent.includes("시험" + window.mark)); return t ? t.querySelectorAll("img").length + "|" + t.textContent : ""; })()`);
    const sendMarked = async (mark, text) => {
      await ev(`window.mark = "${mark}"`);
      await fill(`시험${mark}${text}`);
      await key("Enter", "Enter", 13);
    };
    server.tier2 = true;
    await boot();
    await click(`${P}button`);
    await listed("만료 시험 목록");
    await key("Escape", "Escape", 27);
    await fill("{:s2t2_1:}");
    check(await ev(`document.querySelectorAll("${P}preview:not([hidden]) img").length`) === 1, "열린 2티어는 미리보기에 그림으로 보인다");
    await later();
    server.tier2 = false;
    let asked = emojiCalls();
    await s("Input.insertText", { text: "가" });
    await until(`document.querySelectorAll("${P}preview:not([hidden]) img").length === 0`, "만료 뒤 미리보기");
    for (let i = 0; i < 40 && emojiCalls() === asked; i += 1) await new Promise((resolve) => setTimeout(resolve, 25));
    check(emojiCalls() === asked + 1 && await value() === "{:s2t2_1:}가", "10분이 지난 뒤 직접 입력하면 다시 받고, 그 사이 잠긴 2티어는 그림이 되지 않는다(쓴 글은 그대로)");
    await fill("");
    server.tier2 = true;
    await later();
    await fill("시험가{:s2t2_1:}");
    await until(`document.querySelectorAll("${P}preview:not([hidden]) img").length === 1`, "다시 열린 2티어");
    // 입력은 그대로 두고 시간만 지난 뒤 Enter.
    server.tier2 = false;
    await later();
    asked = emojiCalls();
    await ev(`window.mark = "가"`);
    await key("Enter", "Enter", 13);
    await until(`document.querySelector("textarea").value === ""`, "만료 뒤 전송");
    await new Promise((resolve) => setTimeout(resolve, 100));
    check(emojiCalls() === asked + 1 && await lastRow() === "0|시험가{:s2t2_1:}", "써 둔 글을 10분 뒤에 보내도 다시 확인하고, 잠긴 2티어는 글자로 보낸다");
    // 다시 받지 못하면 보내지 않고 글을 남긴다.
    await later();
    server.fail = true;
    const sentRows = await rows();
    await sendMarked("나", "{:s2_1:}");
    await until(`!!document.querySelector("${P}retry")`, "확인 실패 안내");
    check(await rows() === sentRows && await value() === "시험나{:s2_1:}" && await isOpen(), "권한을 다시 확인하지 못하면 보내지 않고, 글을 남긴 채 까닭을 보인다");
    await sendMarked("다", "글자만");
    await until(`document.querySelector("textarea").value === ""`, "글자 전송");
    for (let i = 0; i < 40 && !(await lastRow()); i += 1) await new Promise((resolve) => setTimeout(resolve, 25));
    check(await lastRow() === "0|시험다글자만", "이모티콘이 없는 글은 권한과 상관없이 보낸다");
    server.fail = false;
    // 확인을 기다리는 동안 글을 바꾸면 보내지 않는다.
    await boot();
    await click(`${P}button`);
    await listed("늦은 응답 목록");
    await key("Escape", "Escape", 27);
    for (const [mark, changed] of [["마", true], ["바", false]]) {
      await later();
      const before = await rows();
      await ev(`window.mark = "${mark}"`);
      asked = emojiCalls();
      await fill(`시험${mark}{:s2_1:}`);
      for (let i = 0; i < 40 && emojiCalls() === asked; i += 1) await new Promise((resolve) => setTimeout(resolve, 25));
      await new Promise((resolve) => setTimeout(resolve, 100));
      await later();
      server.delay = 500;
      asked = emojiCalls();
      await key("Enter", "Enter", 13);
      await key("Enter", "Enter", 13);
      if (changed) await fill("새로 쓰는 글");
      check(emojiCalls() === asked && await rows() === before, `응답이 오기 전에는 보내지 않는다(${changed ? "글을 바꿈" : "그대로 둠"})`);
      for (let i = 0; i < 60 && emojiCalls() === asked; i += 1) await new Promise((resolve) => setTimeout(resolve, 25));
      await new Promise((resolve) => setTimeout(resolve, 300));
      if (changed) check(await rows() === before && await value() === "새로 쓰는 글", "확인하는 동안 글을 바꾸면 보내지 않고 쓰던 글을 남긴다");
      else check(await rows() === before + 1 && await value() === "" && (await lastRow()).startsWith("1|"), "그대로 두면 확인이 끝난 뒤 한 번만 보낸다(Enter 를 두 번 눌러도)");
    }
    // 긴 글이 만료 순간 잘리지 않는다.
    await boot();
    await click(`${P}button`);
    await listed("긴 글 목록");
    await key("Escape", "Escape", 27);
    server.tier2 = true;
    await click(`${P}button`);
    await later();
    await key("Escape", "Escape", 27);
    await click(`${P}button`);
    await until(`!!document.querySelector('[data-emoji-id="s2t2_1"], [data-pack-id="s_two"]') && !document.querySelector("${P}status")`, "열린 2티어 목록");
    await key("Escape", "Escape", 27);
    const long = "{:s2t2_1:}".repeat(20) + "가".repeat(279);
    await fill(long);
    await later();
    server.tier2 = false;
    asked = emojiCalls();
    await s("Input.insertText", { text: "나" });
    for (let i = 0; i < 40 && emojiCalls() === asked; i += 1) await new Promise((resolve) => setTimeout(resolve, 25));
    await new Promise((resolve) => setTimeout(resolve, 200));
    check(emojiCalls() === asked + 1 && await value() === `${long}나`, "목록이 오래되고 2티어가 잠겨도 이모티콘을 한 글자로 세어 쓰던 글이 잘리지 않는다");
    // 계정 변경: 10분 안이어도 앞 계정의 권한을 쓰지 않는다.
    server.tier2 = true;
    await ev(`localStorage.setItem("userStatus.idhash", "${HASH}")`);
    await boot();
    await click(`${P}button`);
    await listed("계정 시험 목록");
    await key("Escape", "Escape", 27);
    check(await sentEmojis("123456") === "s2t2_1,s2_1", "계정이 그대로면 받은 권한을 쓴다");
    server.tier2 = false;
    server.account = HASH2;
    await ev(`localStorage.setItem("userStatus.idhash", "${HASH2}")`);
    check(await sentEmojis("123456") === "", "계정이 바뀌면 앞 계정의 권한으로 그림이 되지 않는다");
    await sendMarked("라", "{:s2t2_1:}{:s2_1:}");
    await until(`document.querySelector("textarea").value === ""`, "바뀐 계정 전송");
    await new Promise((resolve) => setTimeout(resolve, 200));
    check(await lastRow() === "1|시험라{:s2t2_1:}", "바뀐 계정의 권한을 다시 받아 그 권한으로 보낸다");
    check(await recentSaved(HASH2) === '["s2_1"]' && (await recentSaved()).includes("d_3") , "최근 이모티콘은 계정마다 따로 남는다");
    // 확장 저장소가 늦게 답해도 앞 계정의 목록이 잠깐이라도 보이면 안 된다.
    await ev(`window.storeDelay = 320; window.stale = 0; window.watchStale = setInterval(() => {
      const panel = document.querySelector("${P}panel");
      if (panel.hidden || !document.querySelector("${P}tabs").getClientRects().length) return;
      document.querySelector('[data-pack-id="s_two"]')?.click();
      const cell = document.querySelector('${P}cell[data-emoji-id="s2t2_1"]');
      if (cell) { window.stale += 1; cell.click(); }
    }, 10)`);
    await click(`${P}button`);
    await new Promise((resolve) => setTimeout(resolve, 700));
    await ev(`clearInterval(window.watchStale); window.storeDelay = 0`);
    check(await ev(`window.stale`) === 0 && await value() === "", "계정이 바뀐 뒤 창을 다시 열어도 앞 계정의 2티어가 보이거나 들어가지 않는다");
    // 화면에 남은 칸을 눌러도 지금 권한에 없는 이모티콘은 들어가지 않는다.
    await ev(`(() => { const cell = document.querySelector("${P}cell"); cell.dataset.emojiId = "s2t2_1"; cell.click(); })()`);
    check(await value() === "", "고르는 순간에도 이모티콘마다 쓸 수 있는지 확인한다");
    await key("Escape", "Escape", 27);
    await click(`${P}button`);
    await until(`document.querySelector('${P}tab[aria-pressed="true"]')?.dataset.packId === "cheese:recent" && document.querySelectorAll("${P}cell").length > 0`, "바뀐 계정 최근");
    check(await ev(`[...document.querySelectorAll("${P}cell")].map((c) => c.dataset.emojiId).join()`) === "s2_1", "다른 계정이 쓴 이모티콘은 최근 탭에 나오지 않는다");
    await key("Escape", "Escape", 27);
    server.login = false;
    await ev(`localStorage.removeItem("userStatus.idhash")`);
    check(await sentEmojis("123456") === "", "로그아웃하면 받아 둔 권한을 쓰지 않는다");
    server.login = true;
    server.account = HASH;
    server.tier2 = true;
    server.fever = false;
    await boot();
    await click(`${P}button`);
    await listed("피버타임 없는 목록");
    check(await ev(`[...document.querySelectorAll("${P}tab")].slice(0, 3).map((t) => t.dataset.packId).join()`) === `cheese:recent,cheese:fever,${VIDEO_CHANNEL}`, "받은 피버타임 이모티콘이 없어도 차례가 같다");
    await click('[data-pack-id="cheese:fever"]');
    check(/아직 받은 피버타임/.test(await ev(`document.querySelector("${P}empty").textContent`)), "받은 피버타임 이모티콘이 없으면 탭은 두고 안내를 보인다");
    server.login = false;
    await boot();
    await click(`${P}button`);
    await until(`!!document.querySelector("${P}retry")`, "로그인 안내");
    check(/로그인하면/.test(await ev(`document.querySelector("${P}status-text").textContent`)) && emojiCalls() === 0, "로그인하지 않았으면 목록을 받지 않고 로그인 안내를 보인다");
    server.login = true;
    await click(`${P}retry`);
    await listed("로그인 뒤 다시 시도");
    check(true, "로그인한 뒤 다시 시도하면 목록이 나온다");

    // 다른 탭에서 계정을 바꾸면(storage 이벤트) 이름·배지도 따라 바뀐다.
    server.account = HASH;
    await ev(`localStorage.setItem("userStatus.idhash", "${HASH}")`);
    await boot();
    const people = () => ev(`[...document.querySelectorAll("[data-cheese-replay-local-chat]")].map((row) => row.querySelector(".cheese-replay-local-chat-text").textContent + "=" + (/두번째닉|시험용닉/.exec(row.textContent)?.[0] || "?") + (row.querySelector('.cheese-replay-local-chat-identity img[src*="badge"]') ? "+배지" : "")).sort().join()`);
    const peopleAre = async (expected, label) => {
      for (let i = 0; i < 60 && await people() !== expected; i += 1) await new Promise((resolve) => setTimeout(resolve, 50));
      const actual = await people();
      check(actual === expected, `${label}(${actual})`);
    };
    const say = async (text) => { await fill(text); await key("Enter", "Enter", 13); };
    const otherTab = (action) => ev(`(() => { const f = document.createElement("iframe"); document.body.append(f); f.contentWindow.localStorage.${action}; f.remove(); })()`);
    await say("가글");
    await peopleAre("가글=시험용닉+배지", "첫 계정의 이름과 구독 배지로 보인다");
    server.account = HASH2;
    await otherTab(`setItem("userStatus.idhash", "${HASH2}")`);
    await new Promise((resolve) => setTimeout(resolve, 300));
    await say("나글");
    await peopleAre("가글=시험용닉+배지,나글=두번째닉", "계정이 바뀌면 새 채팅은 새 계정으로 보이고, 앞서 쓴 채팅은 그때 이름으로 남는다");
    // 이름을 받지 못한 동안 쓴 채팅은, 나중에 다른 계정의 이름을 받아도 그 계정의 것이 되지 않는다.
    server.account = HASH;
    await otherTab(`setItem("userStatus.idhash", "${HASH}")`);
    await new Promise((resolve) => setTimeout(resolve, 300));
    server.statusFail = true;
    server.account = HASH2;
    await otherTab(`setItem("userStatus.idhash", "${HASH2}")`);
    await new Promise((resolve) => setTimeout(resolve, 300));
    await say("라글");
    await peopleAre("가글=시험용닉+배지,나글=두번째닉,라글=?", "이름을 받지 못하면 '나'로 보인다");
    server.statusFail = false;
    server.account = HASH;
    await otherTab(`setItem("userStatus.idhash", "${HASH}")`);
    await say("마글");
    await peopleAre("가글=시험용닉+배지,나글=두번째닉,라글=?,마글=시험용닉+배지", "이름을 받지 못한 채 쓴 채팅이 다른 계정의 이름으로 바뀌지 않는다");
    server.account = HASH2;
    await otherTab(`setItem("userStatus.idhash", "${HASH2}")`);
    await peopleAre("가글=시험용닉+배지,나글=두번째닉,라글=두번째닉,마글=시험용닉+배지", "쓴 계정의 이름을 받으면 그때 채운다");
    // storage 이벤트를 놓쳐도(같은 문서에서 바뀜) 보내기 직전에 안다.
    server.account = HASH;
    await ev(`localStorage.setItem("userStatus.idhash", "${HASH}")`);
    await say("다글");
    await peopleAre("가글=시험용닉+배지,나글=두번째닉,다글=시험용닉+배지,라글=두번째닉,마글=시험용닉+배지", "알림을 놓쳐도 보낼 때 바뀐 계정을 알아챈다");
    const statusCalls = () => server.requests.filter((item) => item.endsWith("getUserStatus")).length;
    const asks = statusCalls();
    await otherTab(`setItem("다른값", "1")`);
    await ev(`window.dispatchEvent(new Event("focus"))`);
    await new Promise((resolve) => setTimeout(resolve, 100));
    check(statusCalls() === asks, "계정이 그대로면 다시 묻지 않는다");

    // 저장소가 늦거나 끊겨도 최근 목록이 비지 않는다.
    await ev(`sessionStorage.setItem("cheeseVodChatRecentEmojis", JSON.stringify({ "${HASH}": ["d_9"] }))`);
    await boot();
    await ev(`window.storeDelay = 800`);
    await click(`${P}button`);
    await listed("늦은 저장소", "");
    const shown = () => ev(`[...document.querySelectorAll("${P}cell")].map((c) => c.dataset.emojiId).join()`);
    check(await shown() === "d_9", "저장소가 0.8초 늦게 답해도 최근 이모티콘이 나온다");
    // 확장을 다시 불러온 뒤 새로 고치지 않은 페이지처럼 저장소가 끊긴 상태.
    await ev(`window.storeDelay = 0; window.keptStorage = chrome.storage; delete chrome.storage`);
    await click('[data-pack-id="dp_1"]');
    await click(`${P}cell[data-emoji-id="d_2"]`);
    await click(`${P}cell[data-emoji-id="d_1"]`);
    await key("Enter", "Enter", 13);
    await new Promise((resolve) => setTimeout(resolve, 100));
    await click(`${P}button`);
    await new Promise((resolve) => setTimeout(resolve, 100));
    check(await shown() === "d_1,d_2,d_9", "저장소가 끊겨도 알던 최근 목록이 지워지지 않고 새로 쓴 것도 보인다");
    await ev(`chrome.storage = window.keptStorage`);
    await click('[data-pack-id="dp_1"]');
    await click(`${P}cell[data-emoji-id="d_3"]`);
    await until(`(sessionStorage.getItem("cheeseVodChatRecentEmojis") || "").includes("d_3")`, "밀린 저장");
    check(await recentSaved() === '["d_3","d_1","d_2","d_9"]', "저장하지 못한 이모티콘은 다음에 저장할 때 함께 남는다");
    await fill("");
    await key("Escape", "Escape", 27);
    // 목록을 기다리는 사이 알림 없이 계정이 바뀌면 받은 목록을 그리지 않고 새 계정으로 다시 받는다.
    server.account = HASH;
    server.tier2 = true;
    await boot();
    await ev(`window.storeDelay = 320`);
    await click(`${P}button`);
    for (let i = 0; i < 40 && !emojiCalls(); i += 1) await new Promise((resolve) => setTimeout(resolve, 25));
    await new Promise((resolve) => setTimeout(resolve, 100));
    server.account = HASH2;
    server.tier2 = false;
    await ev(`localStorage.setItem("userStatus.idhash", "${HASH2}")`);
    await listed("바뀐 계정 목록", "s_two");
    check(await ev(`!document.querySelector('[data-emoji-id="s2t2_1"]') && !!document.querySelector('[data-emoji-id="s2_1"]')`) && emojiCalls() === 2,
      "목록을 기다리는 사이 알림 없이 계정이 바뀌어도 앞 계정의 2티어가 나오지 않는다");
    await key("Escape", "Escape", 27);
    await ev(`window.storeDelay = 0; localStorage.setItem("userStatus.idhash", "${HASH}")`);
    server.account = HASH;

    // 멀티뷰 칸(실제 마크업·스타일). 치지직 스타일이 없는 문서다.
    const form = read("multiviewWatch.html").match(/<form class="mv-vod-chat-compose"[\s\S]*?<\/form>/)[0];
    for (const theme of ["light", "dark"]) {
      await s("Page.navigate", { url: "https://chzzk.naver.com/lives" });
      await until(`location.pathname === "/lives" && document.readyState === "complete"`, "멀티뷰 문서");
      await ev(`document.documentElement.setAttribute("data-cheese-multiview-host", "1"); document.documentElement.dataset.theme = "${theme}"; document.documentElement.classList.toggle("theme_dark", ${theme === "dark"})`);
      await ev(`${store} ${recentSource}`);
      await ev(source);
      await ev(`(() => {
        const css = document.createElement("style"); css.textContent = ${JSON.stringify(read("src/multiview.css"))}; document.head.append(css);
        document.body.innerHTML = '<iframe id="cell" style="position:absolute;left:0;top:0;width:300px;height:200px" srcdoc="칸"></iframe><div style="position:absolute;right:0;top:0;width:270px;height:420px"><div class="mv-vod-chat-feed" id="feed"><div class="mv-vod-chat-list-wrap"><div class="mv-vod-chat-list" id="mvList">' +
          '<div style="flex:none;height:1200px">채팅</div></div><button id="latest" hidden></button></div>' + ${JSON.stringify(form)} + '</div></div>';
        const q = (id) => document.getElementById(id);
        window.sent = [];
        CheeseReplayLocalChat.bindLatestButton({ list: q("mvList"), button: q("latest") });
        CheeseReplayLocalChat.bindComposer({ form: q("mvVodChatCompose"), input: q("mvVodChatComposeInput"), button: q("mvVodChatComposeSend"), getVideoNo: () => "123456", onSend: (t) => window.sent.push(t) });
        q("mvList").scrollTop = 99999;
      })()`);
      await new Promise((resolve) => setTimeout(resolve, 100));
      await click(`${P}button`);
      await listed("멀티뷰 목록", "");
      check(await ev(`document.querySelectorAll("${P}cell").length`) > 0, `멀티뷰(${theme}): 최근 목록을 일반 다시보기와 함께 쓴다`);
      await click('[data-pack-id="dp_1"]');
      await click(`${P}cell[data-emoji-id="d_1"]`);
      await new Promise((resolve) => setTimeout(resolve, 100));
      await shot(`multiview-${theme}`);
      const mv = await ev(`(() => { const l = document.getElementById("mvList"), p = document.querySelector("${P}panel").getBoundingClientRect(), f = document.getElementById("feed").getBoundingClientRect();
        const cells = [...document.querySelectorAll("${P}cell")].map((c) => c.getBoundingClientRect());
        return { value: document.querySelector("textarea").value, bottom: l.scrollHeight - l.clientHeight - l.scrollTop, latest: document.getElementById("latest").hidden,
          inside: p.left >= f.left && p.right <= f.right && p.top >= f.top, columns: cells.filter((c) => c.top === cells[0].top).length, bg: getComputedStyle(document.querySelector("${P}panel")).backgroundColor }; })()`);
      check(mv.value === "{:d_1:}" && mv.inside && mv.columns === 5 && mv.bg === (theme === "dark" ? "rgb(28, 29, 31)" : "rgb(255, 255, 255)"), `멀티뷰 칸(270px, ${theme})에서도 칸 안에 맞게 나오고 고를 수 있다`);
      check(mv.bottom < 2 && mv.latest, `멀티뷰(${theme}): 미리보기 줄이 생겨도 채팅 목록은 맨 아래를 지킨다`);
      await click("#cell");
      await until(`document.querySelector("${P}panel").hidden`, "영상 칸 누르기");
      check(true, `멀티뷰(${theme}): 영상 칸(iframe)을 눌러도 닫힌다`);
      for (const how of ["Enter", "채팅 버튼"]) {
        await click(`${P}button`);
        await listed("멀티뷰 다시 열기");
        await click(`${P}cell`);
        const sent = await ev("window.sent.length");
        if (how === "Enter") await key("Enter", "Enter", 13);
        else await click("#mvVodChatComposeSend");
        check(await ev("window.sent.length") === sent + 1 && !(await isOpen()), `멀티뷰(${theme}): ${how}로 보내면 패널이 닫힌다`);
      }
      // 이모티콘이 있는 줄(실제 스타일): 닉네임과 그림의 세로 가운데가 맞는다.
      const rows = await ev(`[1, 1.5].map((scale) => { const l = document.getElementById("mvList"); l.style.setProperty("--mv-vod-chat-scale", scale);
        const line = (cls, text) => '<article class="mv-vod-chat-row is-local"><div class="mv-vod-chat-inline ' + cls + '"><span class="mv-vod-chat-identity"><strong>시험용닉</strong></span><span class="mv-vod-chat-message">' + text + '</span></div></article>';
        l.innerHTML = line("has-emoji", '<img class="mv-vod-chat-emoji" src="${img("d1")}">') + line("has-emoji", '글자<img class="mv-vod-chat-emoji" src="${img("d1")}">') + line("", "글자");
        const mid = (e) => { const r = e.getBoundingClientRect(); return (r.top + r.bottom) / 2; };
        return [...l.querySelectorAll(".has-emoji")].map((e) => Math.abs(mid(e.querySelector("strong")) - mid(e.querySelector("img"))) / scale); }).flat()`);
      check(rows.length === 4 && rows.every((gap) => gap < 1.5), `멀티뷰(${theme}): 닉네임과 이모티콘의 세로 가운데가 맞는다(${rows.map((gap) => gap.toFixed(1)).join("·")}px)`);
      await shot(`multiview-row-${theme}`);
    }
  } finally {
    browser.kill();
    try { rmSync(dir, { recursive: true, force: true }); } catch {}
  }
  console.log(checks.map((label) => `  PASS ${label}`).join("\n"));
  console.log("전부 통과");
})().catch((error) => {
  console.log(checks.map((label) => `  PASS ${label}`).join("\n"));
  console.error(error);
  process.exit(1);
});

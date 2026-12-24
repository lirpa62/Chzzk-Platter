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
const checks = [];
const check = (condition, label) => {
  assert.ok(condition, label);
  checks.push(label);
};
const HASH = "0123456789abcdef0123456789abcdef";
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
    { emojiPackId: "s_def", emojiType: "SUBSCRIBER_DEFAULT", emojiPackName: "구독자 공통", emojiPackImageUrl: img("sd"), emojiPackLocked: false, emojis: many("sd", 2), tier1Emojis: [], tier2Emojis: [] },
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
  const server = { login: true, fail: false, theme: "light", requests: [] };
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
    if (url.pathname.endsWith("getUserStatus"))
      return json(server.login ? { loggedIn: true, userIdHash: HASH, nickname: "시험용닉" } : { loggedIn: false, userIdHash: null });
    if (url.pathname.endsWith("/emoji-packs")) return server.fail ? reply(500, "application/json", "{}") : json(PACKS);
    if (url.pathname.endsWith("/my-info")) return json({ cheatKey: true });
    if (url.pathname.includes("/videos/")) return json({ channel: { channelId: VIDEO_CHANNEL } });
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
    await s("Page.enable");
    await s("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
    const boot = async () => {
      server.requests.length = 0;
      await s("Page.navigate", { url: "https://chzzk.naver.com/video/123456" });
      await until(`location.pathname === "/video/123456" && document.readyState === "complete"`, "문서");
      await ev(source);
      await ev(`window.escapes = 0; document.addEventListener("keydown", (e) => { if (e.key === "Escape") window.escapes += 1; });
        window.postMessage({ source: "cheese-feature-flags", flags: {}, vodLocalChatEnabled: true }, "*")`);
      await until(`!!document.querySelector("${P}button")`, "이모티콘 버튼");
    };

    await boot();
    check(emojiCalls() === 0, "패널을 열기 전에는 목록을 받지 않는다");
    await click(`${P}button`);
    await until(`document.querySelectorAll("${P}cell").length > 0`, "목록");
    check(server.requests.includes(`GET /service/v1/channels/${HASH}/emoji-packs`) && server.requests.every((item) => item.startsWith("GET ")),
      "내 계정의 userIdHash 로 조회(GET)만 한다");
    check(server.requests.includes(`GET /service/v1.1/channels/${VIDEO_CHANNEL}/my-info`) && await ev(`!!document.querySelector('[data-pack-id="ck_1"]')`),
      "치트키 팩이 있으면 내 정보의 cheatKey 를 확인하고 넣는다");
    const layout = await ev(`(() => {
      const panel = document.querySelector("${P}panel").getBoundingClientRect(), form = document.querySelector("form").getBoundingClientRect();
      const cells = [...document.querySelectorAll("${P}cell")].map((c) => c.getBoundingClientRect());
      const image = document.querySelector("${P}cell img").getBoundingClientRect();
      return { height: panel.height, gap: Math.round(form.top - panel.bottom), columns: cells.filter((c) => c.top === cells[0].top).length, cell: cells[0].width, image: image.width };
    })()`);
    check(layout.height === 298 && layout.gap <= 0 && layout.gap >= -2 && layout.columns === 6 && layout.cell === 40 && layout.image === 32, "기본 폭(353px)에서 높이 298px · 한 줄 6칸 · 칸 40px · 그림 32px");
    await shot("light");

    // 커서 자리에 넣기.
    await s("Input.insertText", { text: "앞뒤" });
    await key("ArrowLeft", "ArrowLeft", 37);
    await click(`${P}cell[data-emoji-id="d_1"]`);
    await click(`${P}cell[data-emoji-id="d_2"]`);
    check(await value() === "앞{:d_1:}{:d_2:}뒤" && await isOpen(), "커서 자리에 차례로 들어가고 패널은 열린 채로 있다");
    check(await ev(`(() => { const p = document.querySelector("${P}preview"); return !p.hidden && p.querySelectorAll("img").length === 2 && p.querySelector("${P}preview-text").textContent === "앞뒤"; })()`),
      "이모티콘이 있으면 입력칸 위에 그림 미리보기가 나온다");
    await key("Backspace", "Backspace", 8);
    check(await value() === "앞{:d_1:}뒤", "Backspace 는 이모티콘 하나를 통째로 지운다");
    await key("ArrowLeft", "ArrowLeft", 37);
    await ev(`document.querySelector("textarea").setSelectionRange(1, 1)`);
    await key("Delete", "Delete", 46);
    check(await value() === "앞뒤" && await ev(`document.querySelector("${P}preview").hidden`), "Delete 도 같고, 이모티콘이 없으면 미리보기를 감춘다");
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
    check(await isOpen() && await ev(`document.querySelectorAll("${P}cell").length`) > 0 && emojiCalls() === 1, "다시 열 때는 받은 목록을 쓴다");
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
    check(await isOpen() && await value() === "", "Enter 로 보내도 패널은 열린 채로 이어서 쓴다");
    await shot("sent");

    // 한글 조합 중 고르기.
    await s("Input.imeSetComposition", { text: "하", selectionStart: 1, selectionEnd: 1 });
    await click(`${P}cell[data-emoji-id="s2_1"]`);
    check(await value() === "하{:s2_1:}", "한글을 조합하던 중에 골라도 글자가 겹치거나 사라지지 않는다");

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
    await until(`document.querySelectorAll("${P}cell").length > 0`, "다시 시도");
    check(emojiCalls() === 2, "다시 시도하면 목록을 다시 받는다");
    await shot("dark");
    server.login = false;
    await boot();
    await click(`${P}button`);
    await until(`!!document.querySelector("${P}retry")`, "로그인 안내");
    check(/로그인하면/.test(await ev(`document.querySelector("${P}status-text").textContent`)) && emojiCalls() === 0, "로그인하지 않았으면 목록을 받지 않고 로그인 안내를 보인다");
    server.login = true;
    await click(`${P}retry`);
    await until(`document.querySelectorAll("${P}cell").length > 0`, "로그인 뒤 다시 시도");
    check(true, "로그인한 뒤 다시 시도하면 목록이 나온다");

    // 멀티뷰 칸(실제 마크업·스타일). 치지직 스타일이 없는 문서다.
    const form = read("multiviewWatch.html").match(/<form class="mv-vod-chat-compose"[\s\S]*?<\/form>/)[0];
    for (const theme of ["light", "dark"]) {
      await s("Page.navigate", { url: "https://chzzk.naver.com/lives" });
      await until(`location.pathname === "/lives" && document.readyState === "complete"`, "멀티뷰 문서");
      await ev(`document.documentElement.setAttribute("data-cheese-multiview-host", "1"); document.documentElement.dataset.theme = "${theme}"; document.documentElement.classList.toggle("theme_dark", ${theme === "dark"})`);
      await ev(source);
      await ev(`(() => {
        const css = document.createElement("style"); css.textContent = ${JSON.stringify(read("src/multiview.css"))}; document.head.append(css);
        document.body.innerHTML = '<iframe id="cell" style="position:absolute;left:0;top:0;width:300px;height:200px" srcdoc="칸"></iframe><div style="position:absolute;right:0;top:0;width:270px;height:420px"><div class="mv-vod-chat-feed" id="feed"><div class="mv-vod-chat-list-wrap"><div class="mv-vod-chat-list" id="mvList">' +
          '<div style="flex:none;height:1200px">채팅</div></div><button id="latest" hidden></button></div>' + ${JSON.stringify(form)} + '</div></div>';
        const q = (id) => document.getElementById(id);
        window.sent = [];
        CheeseReplayLocalChat.bindLatestButton({ list: q("mvList"), button: q("latest") });
        CheeseReplayLocalChat.bindComposer({ form: q("mvVodChatCompose"), input: q("mvVodChatComposeInput"), button: q("mvVodChatComposeSend"), onSend: (t) => window.sent.push(t) });
        q("mvList").scrollTop = 99999;
      })()`);
      await new Promise((resolve) => setTimeout(resolve, 100));
      await click(`${P}button`);
      await until(`document.querySelectorAll("${P}cell").length > 0`, "멀티뷰 목록");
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

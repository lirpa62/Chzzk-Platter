// 사이드바 미리보기 헤더·방송 정보 미리 받기
//  1) 정보를 받기 전부터 헤더 자리를 실제와 같은 높이로 잡는다(자리 막대). 예전에는 빈 헤더로 뜬 뒤
//     정보가 오면 헤더가 늘어 패널이 13~49px 툭 커졌다(실측) → 기본·카드식 배치 모두 높이가 같아야 한다
//  2) 호버 순간 미리 받기: 같은 채널을 받는 중이면 그 요청을 함께 기다린다(예전에는 null → 패널이 닫혔다).
//     다른 채널로 옮기면 이전 요청을 끊는다
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
const content = fs.readFileSync(path.join(ROOT, "src/content.js"), "utf8");
const css = fs.readFileSync(path.join(ROOT, "src/content.css"), "utf8");
const fnSrc = (name, prefix = "  function ") => {
  const at = content.indexOf(`\n${prefix}${name}(`);
  if (at < 0) throw Error(name);
  return content.slice(at, content.indexOf("\n  }\n", at) + 4);
};
const constSrc = (name) => {
  const at = content.indexOf(`\n  const ${name} =`);
  if (at < 0) throw Error(name);
  return content.slice(at, content.indexOf("\n  };\n", at) + 5);
};

let failed = 0;
const ok = (cond, label) => {
  console.log((cond ? "  PASS " : "  FAIL ") + label);
  if (!cond) failed += 1;
};

// ── 2) 미리 받기: 요청 공유·취소 ────────────────────────────────────────
async function prefetchChecks() {
  const ctx = vm.createContext({ setTimeout, clearTimeout, AbortController, JSON, Number, Intl, String, Array, Date,
    calls: [], aborted: [],
    CheeseVerifiedMark: { fields: () => ({}) }, parsePublishDate: () => 0 });
  vm.runInContext(`
    var followPreviewState = { playbackCache: new Map(), fetching: "", fetchController: null, fetchPromise: null };
    function pruneFollowPreviewCache() {}
    var fetch = (url, opts) => { calls.push(url); opts.signal.addEventListener("abort", () => aborted.push(url));
      return new Promise((resolve, reject) => setTimeout(() => opts.signal.aborted ? reject(Error("abort")) : resolve({ ok: true,
        json: async () => ({ content: { status: "OPEN", livePlaybackJson: JSON.stringify({ media: [{ protocol: "HLS", path: "m.m3u8" }] }),
          channel: { channelName: "n" } } }) }), 40)); };
    ${fnSrc("abortFollowPreviewFetch")}
    ${fnSrc("fetchLivePreviewData", "  async function ")}
    ${fnSrc("requestLivePreviewData", "  async function ")}
    this.get = (id) => fetchLivePreviewData(id);`, ctx);
  const first = ctx.get("a".repeat(32));
  const second = ctx.get("a".repeat(32)); // 패널을 여는 쪽이 이어받는다
  const [r1, r2] = await Promise.all([first, second]);
  ok(ctx.calls.length === 1 && r1 && r1 === r2 && r1.m3u8 === "m.m3u8",
    `같은 채널을 받는 중이면 요청을 한 번만 보내고 함께 받는다 (요청 ${ctx.calls.length}회)`);
  ok((await ctx.get("a".repeat(32))) === r1 && ctx.calls.length === 1, "받은 뒤에는 캐시에서 바로 준다");
  const b = ctx.get("b".repeat(32));
  const c = ctx.get("c".repeat(32));
  const [rb, rc] = await Promise.all([b, c]);
  ok(rb === null && rc?.m3u8 === "m.m3u8" && ctx.aborted.some((u) => u.includes("b".repeat(32))),
    "다른 채널로 옮기면 이전 요청을 끊는다");
  ok(/if \(followPreviewState\.fetching !== channelId\) abortFollowPreviewFetch\(\);/.test(fnSrc("openFollowPreview", "  async function ")),
    "패널을 열 때 같은 채널을 받는 중이면 끊지 않는다");
  ok(/void fetchLivePreviewData\(found\.channelId\);[\s\S]{0,200}const tryOpen = \(\) => \{/.test(fnSrc("onFollowPreviewMouseOver")),
    "호버 순간(기다리기 전) 방송 정보를 미리 받기 시작한다");
}

// ── 1) 헤더 높이(헤드리스 Chrome) ─────────────────────────────────────────
async function headerChecks() {
  const dir = fs.mkdtempSync(path.join(tmpdir(), "cheese-fp-header-"));
  const browser = spawn(process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", [
    "--headless=new", "--disable-gpu", "--no-first-run", "--remote-debugging-pipe", `--user-data-dir=${dir}`,
  ], { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
  let buffer = "", seq = 0;
  const pending = new Map();
  browser.stdio[4].on("data", (chunk) => {
    buffer += chunk;
    for (let end; (end = buffer.indexOf("\0")) >= 0;) {
      const raw = buffer.slice(0, end);
      buffer = buffer.slice(end + 1);
      if (!raw) continue;
      const msg = JSON.parse(raw), job = pending.get(msg.id);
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
  try {
    const { targetId } = await call("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
    const evaluate = async (expression) => {
      const r = await call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
      if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails));
      return r.result.value;
    };
    await evaluate(`{ const style = document.createElement('style'); style.textContent = ${JSON.stringify(css)}; document.head.append(style); true }`);
    const code = [
      fnSrc("escapeHtml"), fnSrc("escapeAttribute"), fnSrc("formatLiveElapsed"),
      constSrc("FOLLOW_PREVIEW_META_PLACEHOLDER"), fnSrc("renderFollowPreviewMetaPlaceholder"), fnSrc("renderFollowPreviewMeta"),
    ].join("\n");
    const measure = (theme, card) => evaluate(`(() => {
      document.documentElement.className = ${JSON.stringify(theme === "dark" ? "theme_dark" : "")};
      document.body.innerHTML = '<div id="cheese-follow-preview" class="${card ? "cheese-fp-card-layout" : ""}" style="position:fixed;left:20px;top:20px;width:595px">' +
        '<div class="cheese-follow-preview-header"><div class="cheese-follow-preview-meta"></div><button class="cheese-follow-preview-pin"></button></div>' +
        '<div class="cheese-follow-preview-body"><div class="cheese-follow-preview-live-badge"><i></i><b></b></div></div></div>';
      var followPreviewState = {}; var followPreviewCardLayout = ${card}; var followPreviewAlwaysViewers = false; var followPreviewAlwaysElapsed = false;
      var CheeseVerifiedMark = { kind: (m) => m.verified ? "partner" : "" };
      function startFollowPreviewElapsedTimer() {}
      function followPreviewAnniversaryHtml() { return ""; }
      ${code}
      const el = document.getElementById('cheese-follow-preview');
      const head = () => Math.round(el.querySelector('.cheese-follow-preview-header').getBoundingClientRect().height * 10) / 10;
      const bar = el.querySelector('.cheese-follow-preview-meta');
      renderFollowPreviewMetaPlaceholder(el);
      const placeholder = head();
      const title = getComputedStyle(bar.querySelector('.cheese-follow-preview-meta-title'));
      const look = { color: title.color, bg: title.backgroundColor, profile: getComputedStyle(bar.querySelector('.cheese-follow-preview-meta-profile')).backgroundColor,
        badge: el.querySelector('.cheese-follow-preview-live-badge b').textContent, busy: bar.getAttribute('aria-busy') };
      renderFollowPreviewMeta(el, { title: '오늘은 같이 게임해요 저녁 방송', channelName: '테스트채널', category: '리그 오브 레전드', viewers: '1,234',
        openAt: Date.now() - 3600e3, verified: true,
        channelImageUrl: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' });
      const real = head();
      return { placeholder, real, look, cleared: !bar.classList.contains('is-placeholder') && bar.getAttribute('aria-busy') === 'false',
        lastMetaReal: followPreviewState.lastMeta?.channelName === '테스트채널' };
    })()`);
    for (const theme of ["light", "dark"]) {
      for (const card of [false, true]) {
        const r = await measure(theme, card);
        const label = `${theme === "dark" ? "다크" : "라이트"}·${card ? "카드식" : "기본"} 배치`;
        ok(Math.abs(r.placeholder - r.real) <= 0.5, `${label}: 자리 막대 헤더와 실제 헤더 높이가 같다 (${r.placeholder} / ${r.real})`);
        ok(r.look.color === "rgba(0, 0, 0, 0)" && r.look.bg === (theme === "dark" ? "rgb(32, 34, 36)" : "rgb(240, 241, 242)") &&
          r.look.profile === r.look.bg && r.look.badge === "" && r.look.busy === "true",
          `${label}: 자리 막대는 글자 없이 수신함 스켈레톤 색 막대, 시청자 배지는 비운다 ${JSON.stringify(r.look)}`);
        ok(r.cleared && r.lastMetaReal, `${label}: 정보가 오면 자리 표시를 거두고 실제 정보만 기억한다`);
      }
    }
  } finally {
    const closed = new Promise((r) => browser.once("close", r));
    browser.kill();
    await closed;
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}

(async () => {
  try {
    await prefetchChecks();
    await headerChecks();
  } catch (error) {
    console.error(error);
    failed += 1;
  }
  if (failed) {
    console.log(`\n${failed} failed`);
    process.exit(1);
  }
  console.log("\n전부 통과");
})();

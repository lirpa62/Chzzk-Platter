// 좁은 플레이어에서 '좁을 때 숨김'으로 고른 치즈 플래터 버튼만, 한 줄에 안 들어가는 만큼
// 오른쪽 끝부터 하나씩 숨긴다. 치지직 기본 버튼과 고르지 않은 버튼은 숨기지 않는다.
// 실제 브라우저에서 버튼 줄 폭을 바꿔 가며 잰다.
const { spawn } = require("node:child_process");
const { mkdtempSync, rmSync, readFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");

const root = join(__dirname, "..");
const SRC = readFileSync(join(root, "src", "content.js"), "utf8");
const CSS = readFileSync(join(root, "src", "content.css"), "utf8");
const SETTINGS = readFileSync(join(root, "src", "settings.js"), "utf8");
const section = SRC.slice(
  SRC.indexOf("  // ── 좁은 플레이어에서 고른 버튼 숨기기"),
  SRC.indexOf("  // 차단 항목은 두 형태다(MAIN 월드와 같은 규칙)."),
);
if (!/function compactPlayerBar\(/.test(section)) throw Error("버튼 숨기기 구간을 찾지 못했다");

// 치지직 하단 버튼 줄 흉내: 왼쪽·오른쪽 묶음이 flex 로 양끝에 놓이고 버튼은 폭이 고정이다.
const btn = (cls, w = 40) => `<button class="${cls}" style="width:${w}px"></button>`;
const PAGE = `
<style>
  body { margin: 0; }
  .pzp-pc__bottom-buttons { display: flex; justify-content: space-between; width: 900px; padding: 0 10px; box-sizing: border-box; }
  .pzp-pc__bottom-buttons-left, .pzp-pc__bottom-buttons-right { display: flex; flex: none; }
</style>
<div class="pzp-pc__bottom-buttons">
  <div class="pzp-pc__bottom-buttons-left">
    ${btn("pzp-playback-switch")}${btn("pzp-pc__volume-control", 80)}
    <div class="cheese-audio-mixer-control" style="width:40px"></div>
    ${btn("live_time", 60)}
  </div>
  <div class="pzp-pc__bottom-buttons-right">
    ${btn("custom__shop-button")}${btn("cheese-live-rewind-button")}${btn("cheese-live-sync-button")}
    ${btn("cheese-live-forward-button")}${btn("cheese-tab-mute-button")}${btn("cheese-screenshot-button")}
    ${btn("cheese-stream-stats-button")}${btn("custom__clip-button")}${btn("pzp-pip-button")}
    ${btn("pzp-setting-button")}${btn("pzp-pc__fullscreen-button")}
  </div>
</div>`;
// 왼쪽 220(재생 40·볼륨 80·믹서 40·실시간 60) + 오른쪽 440(40 × 11) = 660 이 들어갈 자리: 버튼 줄 폭 - 좌우 여백 20.

const HARNESS = `${section}
  window.api = { compactPlayerControls, ensurePlayerCompactObservers, set keys(v) { playerCompactKeys = normalizePlayerCompactKeys(v); } };`;

const dir = mkdtempSync(join(tmpdir(), "cheese-compact-"));
const chrome = spawn(
  process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ["--headless=new", "--disable-gpu", "--no-first-run", "--remote-debugging-pipe", `--user-data-dir=${dir}`],
  { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] },
);
let buf = "";
let seq = 0;
const pending = new Map();
chrome.stdio[4].on("data", (chunk) => {
  buf += chunk;
  for (let end; (end = buf.indexOf("\0")) >= 0;) {
    const raw = buf.slice(0, end);
    buf = buf.slice(end + 1);
    if (!raw) continue;
    const msg = JSON.parse(raw);
    const job = pending.get(msg.id);
    if (!job) continue;
    pending.delete(msg.id);
    msg.error ? job.reject(Error(JSON.stringify(msg.error))) : job.resolve(msg.result);
  }
});
const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const id = ++seq;
  pending.set(id, { resolve, reject });
  chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
});
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

(async () => {
  let failed = 0;
  const ok = (condition, label) => {
    console.log(`${condition ? "  PASS" : "  FAIL"} ${label}`);
    if (!condition) failed += 1;
  };
  try {
    const { targetId } = await call("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
    const ev = async (expression) => {
      const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId);
      if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails));
      return r.result.value;
    };
    await ev(`document.open(); document.write(${JSON.stringify(PAGE)}); document.close(); true`);
    await ev(`(() => {
      const st = document.createElement("style"); st.textContent = ${JSON.stringify(CSS)}; document.head.append(st);
      const s = document.createElement("script"); s.textContent = ${JSON.stringify(HARNESS)}; document.head.append(s);
      return true; })()`);
    const run = (width, keys) => ev(`(() => {
      ${keys ? `api.keys = ${JSON.stringify(keys)};` : ""}
      document.querySelector(".pzp-pc__bottom-buttons").style.width = "${width}px";
      api.compactPlayerControls();
      return [...document.querySelectorAll(".cheese-player-compact-hidden")].map((el) => el.className.split(" ")[0]);
    })()`);
    const ALL = ["audioMixer", "rewind", "sync", "forward", "tabMute", "screenshot", "streamStats"];

    ok((await run(900, ALL)).length === 0, "자리가 넉넉하면 아무것도 숨기지 않는다");
    ok((await run(680, ALL)).length === 0, "딱 맞으면(660 + 여백 20) 숨기지 않는다");
    let hidden = await run(660, ALL);
    ok(JSON.stringify(hidden) === JSON.stringify(["cheese-stream-stats-button"]),
      `20px 모자라면 오른쪽 끝 하나만(${hidden})`);
    hidden = await run(590, ALL);
    ok(hidden.length === 3 && hidden.includes("cheese-stream-stats-button") && hidden.includes("cheese-screenshot-button") && hidden.includes("cheese-tab-mute-button"),
      `90px 모자라면 오른쪽 끝부터 셋(${hidden})`);
    hidden = await run(590, ["rewind", "streamStats"]);
    ok(hidden.length === 2 && hidden.includes("cheese-live-rewind-button"),
      `고른 버튼만 숨긴다 — 모자라도 고르지 않은 버튼은 남긴다(${hidden})`);
    hidden = await run(420, ALL); // 260 모자람: 오른쪽 여섯(240)으로 모자라 믹서까지
    ok(hidden.includes("cheese-audio-mixer-control") && !hidden.some((c) => /^(pzp|custom__|live_time)/.test(c)),
      `왼쪽 믹서는 오른쪽 버튼을 다 숨긴 뒤에야, 치지직 버튼은 끝까지 숨기지 않는다(${hidden})`);
    ok((await run(900, ALL)).length === 0, "다시 넓어지면 모두 돌아온다");
    ok((await run(500, [])).length === 0, "고른 버튼이 없으면 숨기지 않는다(남은 숨김도 걷는다)");

    // 실제 감시: 버튼 줄 폭이 바뀌면 다음 프레임에 다시 맞춘다.
    await ev(`api.keys = ${JSON.stringify(ALL)}; api.ensurePlayerCompactObservers(); true`);
    await ev(`document.querySelector(".pzp-pc__bottom-buttons").style.width = "660px"; true`);
    await sleep(100);
    ok(await ev(`document.querySelectorAll(".cheese-player-compact-hidden").length`) === 1, "폭이 줄면 저절로 숨긴다(ResizeObserver)");
    await ev(`document.querySelector(".pzp-pc__bottom-buttons-right").insertAdjacentHTML("afterbegin", '<button class="custom__extra" style="width:40px"></button>'); true`);
    await sleep(100);
    ok(await ev(`document.querySelectorAll(".cheese-player-compact-hidden").length`) === 2, "버튼이 늘어나면 하나 더 숨긴다(MutationObserver)");
    await ev(`document.querySelector(".pzp-pc__bottom-buttons").style.width = "1200px"; true`);
    await sleep(100);
    ok(await ev(`document.querySelectorAll(".cheese-player-compact-hidden").length`) === 0, "넓어지면 저절로 돌아온다");

    // 볼륨 막대 펼침(치지직: 호버하면 0 → 72px + 오른쪽 여백 13px). 펼칠 때 볼륨 왼쪽 버튼을 숨기면 볼륨이
    // 마우스 밑에서 밀려 접히고, 버튼이 돌아와 다시 펼쳐지는 고리로 깜빡였다. 볼륨 왼쪽 버튼은 접혔을 때나
    // 펼쳤을 때나 같은 답을 내야 하고(볼륨이 움직이지 않음), 오른쪽 버튼은 지금 폭으로 숨긴다.
    {
      const bar2 = (width) => `<div class="pzp-pc__bottom-buttons" style="width:${width}px">
        <div class="pzp-pc__bottom-buttons-left">
          <button class="pzp-playback-switch" style="width:40px"></button>
          <button class="cheese-live-rewind-button" style="width:40px"></button>
          <button class="cheese-speed-control" style="width:40px"></button>
          <div class="pzp-pc__volume-control" style="display:flex"><button style="width:40px"></button><div class="pzp-pc__volume-slider" style="width:0;margin:0;overflow:hidden"></div></div>
          <div class="cheese-audio-mixer-control" style="width:40px"></div>
        </div>
        <div class="pzp-pc__bottom-buttons-right">
          <button class="cheese-tab-mute-button" style="width:40px"></button><button class="cheese-screenshot-button" style="width:40px"></button><button class="pzp-setting-button" style="width:40px"></button>
        </div></div>`;
      // 왼쪽 200(재생·되감기·속도·볼륨·믹서) + 오른쪽 120 = 320, 볼륨을 펼치면 +85. 여백 좌우 10.
      // 같은 줄에서 접힘 → 펼침 → 펼치는 중(30px) → 접힘 순서로 잰다(실제 호버 순서).
      const run3 = (width) => ev(`(() => {
        api.keys = ["rewind", "speed", "tabMute", "screenshot"];
        document.querySelector(".pzp-pc__bottom-buttons").outerHTML = (${bar2.toString()})(${width});
        const slider = document.querySelector(".pzp-pc__volume-slider");
        const snap = () => {
          api.compactPlayerControls();
          const vol = document.querySelector(".pzp-pc__volume-control").getBoundingClientRect().left;
          return { hidden: [...document.querySelectorAll(".cheese-player-compact-hidden")].map((el) => el.className.split(" ")[0]).sort().join(), vol };
        };
        const rest = snap();
        slider.style.width = "72px"; slider.style.marginRight = "13px";
        const open = snap();
        slider.style.width = "30px"; slider.style.marginRight = "5px";
        const half = snap();
        slider.style.width = "0"; slider.style.marginRight = "0";
        const back = snap();
        return { rest, open, half, back };
      })()`);
      const leftPart = (h) => h.split(",").filter((c) => /rewind|speed/.test(c)).join();
      for (const width of [440, 400, 380, 360, 340, 300, 260]) {
        const r = await run3(width);
        const same = [r.open, r.half, r.back].every((x) => leftPart(x.hidden) === leftPart(r.rest.hidden) && x.vol === r.rest.vol);
        ok(same && r.back.hidden === r.rest.hidden,
          `폭 ${width}: 볼륨을 펼치고 접어도 볼륨 왼쪽 버튼·볼륨 자리가 그대로 ${JSON.stringify(r)}`);
      }
      // 380(여백 빼면 360): 접혔을 때는 다 들어가고(320), 펼치면(405) 오른쪽 버튼만 둘 숨긴다.
      let r = await run3(380);
      ok(r.rest.hidden === "", `넉넉하면 접혔을 때 아무것도 숨기지 않는다(${r.rest.hidden})`);
      ok(r.open.hidden === "cheese-screenshot-button,cheese-tab-mute-button", `펼치면 오른쪽 버튼부터 숨긴다(${r.open.hidden})`);
      // 340: 펼치면 오른쪽 둘(80)로 모자라 속도까지 숨겨야 한다 → 접혔을 때도 속도를 미리 숨긴다.
      r = await run3(340);
      ok(r.rest.hidden === "cheese-speed-control", `볼륨 왼쪽 버튼은 펼쳤을 때 자리를 미리 비워 둔다(${r.rest.hidden})`);
      // 펼쳐져 있는 동안 폭이 줄어도(창 크기 변경) 볼륨 왼쪽 버튼은 바꾸지 않고, 접히면 다시 정한다.
      const shrink = await ev(`(() => {
        api.keys = ["rewind", "speed", "tabMute", "screenshot"];
        document.querySelector(".pzp-pc__bottom-buttons").outerHTML = (${bar2.toString()})(440);
        const slider = document.querySelector(".pzp-pc__volume-slider");
        const hidden = () => [...document.querySelectorAll(".cheese-player-compact-hidden")].map((el) => el.className.split(" ")[0]).sort().join();
        api.compactPlayerControls();
        slider.style.width = "72px"; slider.style.marginRight = "13px";
        document.querySelector(".pzp-pc__bottom-buttons").style.width = "260px";
        api.compactPlayerControls();
        const during = hidden();
        slider.style.width = "0"; slider.style.marginRight = "0";
        api.compactPlayerControls();
        return { during, after: hidden() };
      })()`);
      ok(!/rewind|speed/.test(shrink.during) && /rewind/.test(shrink.after) && /speed/.test(shrink.after),
        `펼친 동안은 볼륨 왼쪽을 그대로 두고, 접히면 다시 정한다 ${JSON.stringify(shrink)}`);
    }

    // 기본값: 저장값이 없으면 실시간 따라잡기를 뺀 내 버튼이 숨김 대상(믹서·필터 제외, 2026-11-28).
    {
      const vm = require("node:vm");
      const ctx = {
        PLAYER_BUTTON_KEYS: ["rewind", "sync", "forward", "speed", "commentTs", "chatRecap", "tabMute", "screenshot", "streamStats"],
        playerButtonSide: { side: { rewind: "left", sync: "right" } },
      };
      vm.runInNewContext(`${section}\nglobalThis.api = {
        load(v) { playerCompactSaved = normalizePlayerCompactKeys(v); refreshPlayerCompactKeys(); return playerCompactKeys; } };`,
        Object.assign(ctx, { globalThis: ctx }));
      const def = ctx.api.load(undefined);
      ok(def.includes("rewind") && !def.includes("sync") && def.includes("streamStats") && !def.includes("audioMixer") && def.length === 8,
        `저장값이 없으면 실시간 따라잡기를 뺀 내 버튼이 기본 숨김 대상(${def})`);
      ok(JSON.stringify(ctx.api.load(["audioMixer"])) === JSON.stringify(["audioMixer"]) && ctx.api.load([]).length === 0,
        "한 번 고르면(빈 목록 포함) 저장된 목록만 쓴다");
    }

    // 설정 화면: 치즈 플래터 칩(이동 칩·믹서·필터)에만 '좁을 때 숨김' 토글이 있다.
    ok(/compactToggle\(key, PLAYER_BTN_LABELS\[key\]\)/.test(SETTINGS) &&
      /"cheese-audio-mixer-control": "audioMixer",\s*"cheese-video-filter-control": "videoFilter",/.test(SETTINGS),
      "설정: 내 버튼 칩과 믹서·필터 칩에 토글을 붙인다(치지직 칩에는 없음)");
    ok(/aria-pressed="\$\{!compact\}"/.test(SETTINGS) &&
      /\$\{compact \? PLAYER_COMPACT_ICON_HIDDEN : PLAYER_COMPACT_ICON_SHOWN\}/.test(SETTINGS),
      "설정: 눈 아이콘은 켜짐 = 좁아도 표시, 끄면 눈 가림 아이콘으로 '좁을 때 숨김'");
    ok(/compactIsDefault = !Array\.isArray\(saved\);/.test(SETTINGS) &&
      /PLAYER_BTN_KEYS\.filter\(\(k\) => k !== "sync"\)/.test(SETTINGS) &&
      /compactIsDefault = false;/.test(SETTINGS),
      "설정: 저장값이 없으면 실시간 따라잡기를 뺀 칩의 눈이 꺼져 있고, 한 번 누르면 목록을 저장한다");
  } catch (error) {
    console.error(error);
    failed += 1;
  } finally {
    await new Promise((resolve) => {
      chrome.once("exit", resolve);
      chrome.kill();
    });
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
  if (failed) {
    console.log(`FAIL ${failed}`);
    process.exit(1);
  }
  console.log("전부 통과");
})();

// 피버타임 확인(feverTime.js)과 전용 팔로잉 줄 표시.
//
// 실측(2026-12-23): commercial/v1/channels/<채널>/fevertime/state 의 content.state 는 IDLE·COLLECTING·RUNNING·IN_COOLTIME.
// 채널마다 따로 물어야 하므로 고른 채널 중 방송 중인 곳만 순위에 따라 1~3분마다, 보이는 탭 하나에서만 묻는다.
// 앞은 순수 함수, 뒤는 실제 확장을 헤드리스 Chrome 에 싣고 가짜 치지직 페이지(사이드바 실측 구조)에서 본다.
// SHOT_DIR 를 주면 화면을 PNG 로 남긴다. 채널 이름은 모두 지어낸 값이다.
"use strict";
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = process.env.CHEESE_ROOT || path.join(__dirname, "..");
const CHROME = process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (ok, label, detail) => {
  console.log(`  ${ok ? "PASS" : "FAIL"} ${label}${ok || detail === undefined ? "" : ` ${JSON.stringify(detail)}`}`);
  if (!ok) failed += 1;
};
const same = (a, b, label) => check(JSON.stringify(a) === JSON.stringify(b), label, a);
const hash = (n) => n.toString(16).padStart(32, "0");
const NOW = Date.UTC(2026, 11, 23, 9);
const MIN = 60000;

const ctx = vm.createContext({ URL, setTimeout, clearTimeout });
ctx.globalThis = ctx;
for (const file of ["src/liveChangeStore.js", "src/feverTime.js", "src/newsToast.js"]) vm.runInContext(read(file), ctx);
const F = ctx.CheeseFeverTime;
const plain = (v) => JSON.parse(JSON.stringify(v));

async function unit() {
  console.log("[응답]");
  const body = (content) => ({ code: 200, content });
  same(F.parseState(body({ state: "RUNNING", roundId: "r1", currentLevel: 8, remainingDurationMilli: 1000, donationLeaderUserIdHash: hash(9), donationLeaderAmount: 5 })),
    { state: "RUNNING", roundId: "r1", level: 9, coolMs: 0 }, "네 값만 고른다(후원자 해시·금액은 버린다)");
  same(plain(F.parseState(body({ state: "IN_COOLTIME", roundId: "r1", remainingDurationMilli: 1800000 }))), { state: "IN_COOLTIME", roundId: "r1", level: 0, coolMs: 1800000 }, "대기: 남은 시간을 읽는다");
  check(F.parseState(body({ state: "IN_COOLTIME", remainingDurationMilli: 9e12 })).coolMs === 2 * 3600000, "이상하게 긴 대기는 2시간까지만 믿는다");
  check([body({ state: "NEW_STATE" }), body({}), body(null), {}, null, "x", []].every((v) => F.parseState(v) === null), "모르는 state·빈 content 는 버린다");
  same([-3, "7", null, "x", 1.9].map((v) => F.parseState(body({ state: "RUNNING", currentLevel: v })).level), [0, 8, 0, 0, 2], "치지직 배너처럼 도전 중인 레벨(달성한 레벨 + 1), 이상한 값은 0");
  same([F.parseState(body({ state: "RUNNING", currentLevel: 0 })).level, F.parseState(body({ state: "RUNNING", currentLevel: 4, nextLevel: 7 })).level], [1, 7], "시작 직후는 LV.1, nextLevel 이 오면 그 값");

  console.log("[대상 고르기]");
  const live = Array.from({ length: 130 }, (_, i) => ({ channelId: hash(i + 1), countRaw: i }));
  const all = new Set(live.map((x) => x.channelId));
  const base = { live, ids: all, now: NOW };
  const picked = F.pickTargets({ ...base, favorites: [hash(1), hash(2)], followings: [{ channelId: hash(3), notification: true }, { channelId: hash(130), notification: false }] });
  same([picked.ask.length, picked.live.size], [75, 130], "한 차례에 75곳까지만 묻는다");
  same(picked.ask.slice(0, 5), [hash(2), hash(1), hash(3), hash(130), hash(129)], "처음에는 즐겨찾기 → 알림 켠 채널 → 시청자 많은 순");
  same([0, 49, 50, 100, 150, 200, 249, 250, 999].map((i) => F.tierMs(i) / 1000), [60, 60, 90, 120, 150, 180, 180, 180, 180], "50곳마다 1분·1분 30초·2분·2분 30초·3분, 251위부터도 3분");
  // 30초 차례를 40분 이어 가며 채널마다 다시 묻기까지 걸린 시간과 요청 수를 본다. 답은 차례 시작보다 0~2초 늦게 온다.
  const run = (size, fever = 0, minutes = 40) => {
    const list = Array.from({ length: size }, (_, i) => ({ channelId: hash(i + 1), countRaw: size - i }));
    const known = {};
    const gaps = list.map(() => 0);
    let asks = 0;
    let peak = 0;
    for (let round = 0; round < minutes * 2; round += 1) {
      const now = NOW + round * 30000 + (round % 3) * 200;
      const { ask } = F.pickTargets({ live: list, ids: new Set(list.map((x) => x.channelId)), known, now });
      peak = Math.max(peak, ask.length);
      ask.forEach((id, k) => {
        const i = parseInt(id, 16) - 1;
        if (round >= 20) {
          asks += 1;
          gaps[i] = Math.max(gaps[i], now - known[id].at);
        }
        known[id] = { state: i === fever - 1 ? "RUNNING" : "IDLE", at: now + k * 25 };
      });
    }
    const worst = [];
    for (let i = 0; i < size; i += 50) worst.push(Math.round(Math.max(...gaps.slice(i, i + 50)) / 30000) * 30);
    return { worst, perHour: Math.round((asks / (minutes - 10)) * 60), peak, gaps, seen: Object.keys(known).length };
  };
  const runs = Object.fromEntries([50, 100, 150, 200, 250, 400].map((size) => [size, run(size)]));
  if (process.env.SHOW_RUNS) for (const [size, r] of Object.entries(runs)) console.log(size, r.worst, r.perHour, r.peak);
  same([50, 100, 150, 200].map((size) => runs[size].worst), [[60], [60, 90], [60, 90, 120], [60, 90, 120, 150]], "순위 묶음마다 정한 간격을 지킨다");
  check(Object.entries(runs).every(([size, r]) => r.peak <= 75 && r.perHour <= 9000 && r.seen === Number(size)), "한 차례 75곳·시간당 9,000번을 넘지 않고 빠지는 채널이 없다", Object.values(runs).map((r) => [r.peak, r.perHour]));
  check(runs[250].worst[0] === 60 && Math.max(...runs[250].worst) <= 180 && runs[400].worst[0] === 60 && Math.max(...runs[400].worst) <= 300, "채널이 많아 밀려도 첫 묶음은 1분, 250곳은 3분 안, 400곳도 5분(표시 기한) 안", [runs[250].worst, runs[400].worst]);
  check(run(250, 240).gaps[239] <= 60500, "뒤쪽 채널도 진행 중이면 1분마다 묻는다");
  same(F.pickTargets({ ...base, ids: new Set([hash(5), hash(999)]) }).ask, [hash(5)], "고른 채널 중 방송 중인 곳만");
  const cooled = F.pickTargets({ ...base, ids: new Set([hash(5), hash(6), hash(7)]), cool: { [hash(5)]: NOW + 1000, [hash(6)]: NOW - 1 } });
  same([cooled.ask, cooled.live.size], [[hash(7), hash(6)], 3], "대기 중인 채널은 끝날 때까지 묻지 않는다");
  const targetIds = (target) => [...ctx.CheeseLiveChange.targetIds(target, ["g"], { followings: [{ channelId: hash(1), notification: true }, { channelId: hash(2) }], favorites: [hash(3)], groups: [{ id: "g", channelIds: [hash(4)] }] })].map((id) => parseInt(id, 16));
  same(["favnotify", "all", "notify", "favorite", "groups"].map(targetIds), [[3, 1], [1, 2], [1], [3], [4]], "'알릴 채널' 규칙은 방송 변경과 같다");

  console.log("[확인 차례]");
  const c = (value) => F.normalizeCheck(value, NOW);
  same([F.checkDue(c({ at: NOW - 15000, key: "k" }), "k", NOW), F.checkDue(c({ at: NOW - 30000, key: "k" }), "k", NOW), F.checkDue(c({ at: NOW - 1000, key: "k" }), "다른 설정", NOW), F.checkDue(c({ at: NOW + 9 * MIN, key: "k" }), "k", NOW)],
    [false, true, true, true], "30초마다, 설정이 바뀌면 바로, 시계가 뒤로 가도 멈추지 않는다");
  check(!F.checkDue(c({ at: 0, key: "k", restUntil: NOW + 1000 }), "k", NOW) && F.checkDue(c({ at: 0, restUntil: NOW + 99 * MIN }), "k", NOW), "쉬는 동안에는 묻지 않고, 지나치게 먼 값은 믿지 않는다");
  same(plain(c({ cool: { [hash(1)]: NOW + 1, [hash(2)]: NOW - 1, [hash(3)]: NOW + 9e9, x: NOW + 1 } }).cool), { [hash(1)]: NOW + 1 }, "끝난 대기는 버린다");

  console.log("[요청]");
  const ask = live.slice(0, 20).map((x) => x.channelId);
  let flying = 0;
  let peak = 0;
  let calls = 0;
  const fake = (reply) => async (id) => {
    calls += 1;
    flying += 1;
    peak = Math.max(peak, flying);
    await wait(1);
    flying -= 1;
    return reply(id);
  };
  const ok = { status: 200, body: body({ state: "RUNNING", roundId: "r", currentLevel: 1 }) };
  const good = await F.askChannels({ ask, fails: 2, now: () => NOW, fetchState: fake(() => ok) });
  same([calls, peak, good.results.size, good.fails, good.stopped], [20, 3, 20, 0, false], "동시에 3곳까지만 묻고, 되면 실패 수를 지운다");
  calls = 0;
  const limited = await F.askChannels({ ask, fetchState: fake(() => ({ status: 429, body: null })) });
  check(limited.stopped && calls <= 3, "429 면 남은 채널을 묻지 않고 쉰다", calls);
  calls = 0;
  const broken = await F.askChannels({ ask, fetchState: fake(() => { throw new Error("offline"); }) });
  check(broken.stopped && calls <= 5 && broken.results.size === 0, "실패가 이어지면 쉰다", calls);
  const one = await F.askChannels({ ask: ask.slice(0, 1), fails: 1, fetchState: fake(() => ({ status: 500, body: null })) });
  same([one.fails, one.stopped, (await F.askChannels({ ask: ask.slice(0, 1), fails: one.fails, fetchState: fake(() => ({ status: 500 })) })).stopped], [2, false, true], "채널이 적으면 다음 확인까지 이어서 센다");
  same((await F.askChannels({ ask: ask.slice(0, 1), fetchState: fake(() => ({ status: 200, body: { code: 500, content: null } })) })).fails, 1, "200 이어도 오류 코드면 실패로 센다");

  console.log("[결과 합치기]");
  const row = (state, level = 0, at = NOW - MIN) => ({ state, roundId: "r", level, at });
  const store = F.normalizeStore({ at: 1, channels: { [hash(1)]: row("RUNNING", 3), [hash(2)]: row("RUNNING", 4), [hash(3)]: row("RUNNING", 5), [hash(4)]: row("IN_COOLTIME") } });
  const got = { state: "RUNNING", roundId: "r", level: 6, coolMs: 0, at: NOW };
  const merged = plain(F.mergeResults({ store, live: new Set([hash(1), hash(2), hash(4), hash(5)]), now: NOW, cool: { [hash(4)]: NOW + 5 },
    results: new Map([[hash(1), got], [hash(5), { ...got, state: "IN_COOLTIME", coolMs: 9000 }], [hash(4), null]]) }));
  same([merged.store.channels[hash(1)].level, merged.store.channels[hash(2)].level, merged.store.channels[hash(3)] === undefined, merged.store.channels[hash(4)] === undefined], [6, 4, true, true],
    "새 값, 받지 못한 채널은 지난 값, 방송이 끝났거나 모르는 모양이면 지운다");
  same(merged.cool, { [hash(5)]: NOW + 9000 }, "대기가 끝나는 시각을 적는다");
  same(Object.keys(merged.store.channels[hash(1)]), ["state", "roundId", "level", "at"], "저장하는 값은 상태·회차·레벨·확인 시각뿐");
  const retried = plain(F.mergeResults({ store, live: new Set([hash(1), hash(2)]), now: NOW, results: new Map([[hash(2), null]]), retry: [hash(1), hash(2)] }));
  const again = (at) => F.pickTargets({ live: [{ channelId: hash(1) }, { channelId: hash(2) }], ids: new Set([hash(1), hash(2)]), cool: retried.cool, known: {}, now: at }).ask.length;
  same([again(NOW + 30000), again(NOW + MIN)], [0, 2], "값을 얻지 못한 채널은 다음 차례에 바로 묻지 않고 1분 뒤에 묻는다");
  const levels = (at) => [...F.runningLevels(F.normalizeStore({ channels: { [hash(1)]: row("RUNNING", 3, at), [hash(2)]: row("COLLECTING", 0, at) } }), NOW)];
  same([levels(NOW - 5 * MIN), levels(NOW - 5 * MIN - 1)], [[[hash(1), 3]], []], "진행 중만, 5분 넘게 확인하지 못한 값은 보이지 않는다");
  same(plain(F.normalizeStore({ channels: { x: row("RUNNING"), [hash(1)]: { state: "?" }, [hash(2)]: null } }).channels), {}, "망가진 저장값은 버린다");

  console.log("[설정·원본]");
  const T = ctx.CheeseNewsToast;
  same([T.normalizeSettings(null).feverTarget, T.normalizeSettings({ feverTarget: "x" }).feverTarget, T.normalizeSettings({ feverTarget: "groups" }).feverTarget, plain(T.normalizeSettings({ feverGroups: ["a", "a", 3, ""] }).feverGroups)],
    ["favorite", "favorite", "groups", ["a"]], "'알릴 채널' 처음 값은 즐겨찾기, 모르는 값은 버린다");
  const src = read("src/feverTime.js").replace(/^\s*\/\/.*$/gm, "");
  check(/credentials: "omit"/.test(src) && !/LeaderUserIdHash|Amount/.test(src), "쿠키를 보내지 않고 후원 정보를 읽지 않는다");
  const settings = read("src/settings.js");
  const css = read("src/settings.css");
  check(/data-news-toast-seg="feverTarget"\] button,\n[^{}]*data-news-toast-seg="liveChangeTarget"\] button \{/.test(css), "'알릴 채널' 버튼은 방송 변경과 같은 모양");
  check(!/cheeseFeverTime(State|Check)/.test(settings), "확인 상태는 내보내기·백업에 넣지 않는다");
  const files = JSON.parse(read("manifest.json")).content_scripts.find((s) => s.js.includes("src/content.js")).js;
  check(files.indexOf("src/feverTime.js") > -1 && files.indexOf("src/feverTime.js") < files.indexOf("src/content.js"), "manifest 에서 content.js 보다 먼저 싣는다");
}

// ── 실제 확장 ───────────────────────────────────────────────────────────────
const ID = Object.fromEntries(["long", "zero", "collect", "cool", "other", "off", "nocat"].map((k, i) => [k, hash(i + 0xa1)]));
const channel = (key, name, extra = {}) => ({ channelId: ID[key], channelName: name, channelImageUrl: "", verifiedMark: key === "long", personalData: { following: { followDate: "2026-01-01 00:00:00", notification: key === "other" } }, ...extra });
const CHANNELS = [
  channel("long", "이름이아주긴시험채널하나"), channel("zero", "시험채널둘"), channel("collect", "시험채널셋"), channel("cool", "시험채널넷"),
  channel("other", "시험채널다섯"), channel("off", "시험채널여섯"), channel("nocat", "시험채널일곱"),
];
const LIVE = CHANNELS.filter((ch) => ch.channelId !== ID.off);
const PAGE = `<!doctype html><html class="theme_dark"><meta charset="utf-8"><title>fake</title><style>
:root{--sem-color-content-neutral-cool-stronger:#dfe2ea;--sem-color-content-neutral-cool-weak:#9da5b6;--sem-color-content-accent-red-strong:#ff5454;--sem-color-surface-brand-strongest-static:#00ffa3;--sem-color-gradient-function-live-stop-2:#027f80;--sem-color-surface-neutral-alpha-weaker:#ffffff1a;--sem-color-content-brand-base:#00ffa3}
body{margin:0;background:#141517;color:#dfe2ea;font:14px "Apple SD Gothic Neo",sans-serif}.blind{position:absolute;clip:rect(0 0 0 0);width:1px;height:1px;overflow:hidden}
#sidebar{position:fixed;left:0;top:60px;bottom:0;width:82px;overflow-y:auto}#sidebar[class*=_is_expanded_]{width:240px}#sidebar ul{list-style:none;margin:0;padding:0 10px}#layout-body{padding:60px 0 0 240px}
._item_3v{display:block;position:relative}._item_3v:not(._is_expanded_3v){justify-content:center;align-items:center;min-height:42px;display:flex}._item_3v._is_expanded_3v{border-radius:8px;align-items:center;width:100%;min-height:42px;padding:0 6px;display:flex}
._item_link_3v{z-index:1;position:absolute;inset:0}._profile_3v{border-radius:50%;position:relative;padding:1px}._profile_3v>img{border-radius:inherit;margin:2px}._profile_3v._is_live_3v{box-shadow:0 0 0 1px #00ffa3}
._information_3v{flex-direction:column;flex:1;justify-content:center;gap:2px;margin-left:12px;display:flex;overflow:hidden}._name_3v{width:100%;align-items:center;font-size:14px;font-weight:500;line-height:18px;display:flex}
._ellipsis_3v{display:inline-flex;min-width:0;align-items:center;gap:3px}._text_3v{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}._icon_3v{flex:none;background:#00c8ff;border-radius:50%}
._participant_3v{z-index:2;background:#ffffff1a;color:#00ffa3;border-radius:4px;flex:none;margin-left:5px;padding:0 3px;font-size:12px;font-weight:700;line-height:14px;position:relative}
._description_3v{text-overflow:ellipsis;white-space:nowrap;letter-spacing:-.3px;color:#9da5b6;font-size:11px;font-weight:500;line-height:13px;display:block;overflow:hidden}
._count_3v{font-style:normal;flex:none;margin-left:10px;padding-left:10px;font-size:11px;line-height:13px;position:relative}</style>
<div id="root"><header id="header" style="height:60px"><button type="button" aria-controls="navigation">메뉴</button></header><aside id="sidebar"></aside><div id="layout-body">본문</div></div>
<script>localStorage.setItem("userStatus.idhash","${hash(0xfeed)}");
window.render=(on)=>{const e=on?" _is_expanded_3v":"";const sb=document.getElementById("sidebar");sb.className="_container_1"+(on?" _is_expanded_1":"");
sb.innerHTML='<nav class="_section_1'+(on?" _is_expanded_1":"")+'"><ul class="_list_1"><li class="_item_1"><a class="_menu_1" href="/lives"><span>전체 방송</span></a></li></ul></nav><nav class="_section_1'+(on?" _is_expanded_1":"")+'" aria-label="팔로우"><div class="_header_1"><strong class="_title_1">팔로우</strong></div><ul class="_list_1"><li><div class="_item_3v _type_profile_3v'+e+'"><div class="_profile_3v _is_live_3v"><img width="26" height="26" alt=""></div>'+(on?'<div class="_information_3v"><strong class="_name_3v"><span class="_ellipsis_3v"><span class="_text_3v">원본</span><i class="_icon_3v"></i></span><a class="_participant_3v" href="/party-lives/1">+1</a></strong><span class="_description_3v">종합 게임</span></div><em class="_count_3v">10</em>':'')+'<a class="_item_link_3v" href="/live/${ID.long}"></a></div></li></ul></nav>';};
render(true);window.nav=[];document.addEventListener("click",(e)=>{const a=e.target.closest("a");if(!a||a.closest('[id^="cheese-"]')||e.defaultPrevented)return;e.preventDefault();nav.push(a.getAttribute("href"))});</script></html>`;

async function browser() {
  // [상태, 도전 중인 레벨]. 응답에는 달성한 레벨(하나 낮은 값)이 온다. zero 는 레벨을 읽지 못한 경우다.
  const fever = { [ID.long]: ["RUNNING", 9], [ID.zero]: ["RUNNING", null], [ID.collect]: ["COLLECTING", 0], [ID.cool]: ["IN_COOLTIME", 0], [ID.other]: ["RUNNING", 5], [ID.nocat]: ["RUNNING", 12] };
  let liveKeys = LIVE.map((ch) => ch.channelId);
  let status = 200;
  const asked = [];
  const counts = { live: 0, all: 0 };
  let flying = 0;
  let peak = 0;
  const api = async (url) => {
    const m = /\/commercial\/v1\/channels\/([0-9a-f]{32})\/fevertime\/state/.exec(url);
    if (m) {
      asked.push(m[1]);
      flying += 1;
      peak = Math.max(peak, flying);
      await wait(60);
      flying -= 1;
      const [state, currentLevel] = fever[m[1]] || ["IDLE", 0];
      return [status, { code: 200, content: { state, roundId: "1", currentLevel: currentLevel ? currentLevel - 1 : currentLevel, remainingDurationMilli: state === "IN_COOLTIME" ? 1800000 : 200000 } }];
    }
    if (url.includes("/followings/live")) {
      counts.live += 1;
      return [200, { code: 200, content: { followingList: LIVE.filter((ch) => liveKeys.includes(ch.channelId)).map((ch, i) => ({ channelId: ch.channelId, channel: ch,
        liveInfo: { liveTitle: "시험 방송", concurrentUserCount: 12345 - i, liveCategoryValue: ch.channelId === ID.nocat ? "" : "이름이 꽤 긴 시험 카테고리", party: ch.channelId === ID.long ? { partyNo: 7, memberCount: 4 } : null } })) } }];
    }
    if (url.includes("/channels/followings?")) {
      counts.all += 1;
      return [200, { code: 200, content: { totalPage: 1, followingList: CHANNELS.map((ch) => ({ channelId: ch.channelId, channel: ch, streamer: { openLive: liveKeys.includes(ch.channelId) } })) } }];
    }
    if (url.includes("/live-detail")) {
      return [200, { code: 200, content: { status: "OPEN", liveTitle: "시험 방송", concurrentUserCount: 100, livePlaybackJson: JSON.stringify({ media: [{ mediaId: "HLS", protocol: "HLS", path: "https://example.com/m.m3u8" }] }), channel: { channelId: ID.long, channelName: "시험채널", channelImageUrl: "" } } }];
    }
    return [200, {}];
  };

  const prof = fs.mkdtempSync(path.join(os.tmpdir(), "cheese-fever-"));
  const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-pipe", "--enable-unsafe-extension-debugging", `--user-data-dir=${prof}`, "--no-first-run", "--window-size=1280,800"],
    { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
  const deadline = setTimeout(() => { console.error("시간 초과"); chrome.kill(); process.exit(1); }, 85000);
  let id = 0;
  let buf = Buffer.alloc(0);
  const pending = new Map();
  const handlers = [];
  chrome.stdio[4].on("data", (d) => {
    buf = Buffer.concat([buf, d]);
    for (let i; (i = buf.indexOf(0)) >= 0; ) {
      const m = JSON.parse(buf.subarray(0, i).toString());
      buf = buf.subarray(i + 1);
      const p = pending.get(m.id);
      if (m.id && p) {
        pending.delete(m.id);
        if (m.error) p.rej(new Error(JSON.stringify(m.error)));
        else p.res(m.result);
      } else handlers.forEach((h) => h(m));
    }
  });
  const call = (method, params = {}, sessionId) => new Promise((res, rej) => {
    pending.set(++id, { res, rej });
    chrome.stdio[3].write(`${JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })}\0`);
  });
  async function open(url, fakePage) {
    const { targetId } = await call("Target.createTarget", { url: "about:blank", newWindow: true });
    const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
    const s = (method, params) => call(method, params, sessionId);
    await s("Emulation.setFocusEmulationEnabled", { enabled: true });
    if (fakePage) {
      await s("Fetch.enable", { patterns: [{ urlPattern: "http*" }] });
      handlers.push(async (m) => {
        if (m.sessionId !== sessionId || m.method !== "Fetch.requestPaused") return;
        const { request, requestId, resourceType } = m.params;
        const doc = resourceType === "Document";
        const [code, body] = doc ? [200, PAGE] : await api(request.url);
        void s("Fetch.fulfillRequest", { requestId, responseCode: code, body: Buffer.from(doc ? body : JSON.stringify(body)).toString("base64"),
          responseHeaders: [{ name: "Content-Type", value: doc ? "text/html; charset=utf-8" : "application/json" },
            { name: "Access-Control-Allow-Origin", value: "https://chzzk.naver.com" }, { name: "Access-Control-Allow-Credentials", value: "true" }] }).catch(() => {});
      });
    }
    await s("Page.navigate", { url });
    const ev = async (expression) => {
      const r = await s("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400));
      return r.result.value;
    };
    const until = async (expression, ms = 12000) => {
      for (const t = Date.now(); Date.now() - t < ms; await wait(60)) if (await ev(expression).catch(() => false)) return true;
      return false;
    };
    return { s, ev, until };
  }
  try {
    console.log("[전용 팔로잉 줄]");
    const { id: ext } = await call("Extensions.loadUnpacked", { path: ROOT });
    const settings = await open(`chrome-extension://${ext}/settings.html?view=tab`);
    await settings.until("!!globalThis.chrome?.storage?.local");
    const set = (value) => settings.ev(`chrome.storage.local.set(${JSON.stringify(value)})`);
    const get = (key) => settings.ev(`chrome.storage.local.get(${JSON.stringify(key)}).then((d) => d[${JSON.stringify(key)}])`);
    const base = { sbFollowCustom: true, sbFollowGroupEnabled: false };
    const flags = (extra) => set({ cheeseFeatureHidden: { ...base, ...extra } });
    // 확인할 때가 되도록 지난 확인을 3분 전으로 돌린다(실제로 기다리지 않는다).
    const expire = async () => {
      const [last, st] = [await get("cheeseFeverTimeCheck"), await get("cheeseFeverTimeState")];
      for (const value of Object.values(st?.channels || {})) value.at = Math.min(value.at, Date.now() - 180000);
      await set({ ...(st ? { cheeseFeverTimeState: st } : {}), cheeseFeverTimeCheck: { ...last, at: Date.now() - 180000 } });
    };
    let nudge = false;
    const recheck = async (before) => {
      if (before) await before();
      await expire();
      nudge = !nudge;
      await flags({ sbFollowCustomFever: true, chatHideInputPlaceholder: nudge });
      await wait(1200);
    };
    await set({ cheeseFollowFavorites: ["long", "zero", "collect", "cool", "off", "nocat"].map((k) => ID[k]), cheeseFeatureHidden: base });
    const a = await open("https://chzzk.naver.com/lives", true);
    const { ev, until, s } = a;
    const shot = async (name) => {
      if (!process.env.SHOT_DIR) return;
      const { data } = await s("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: 420, height: 520, scale: 2 } });
      fs.writeFileSync(path.join(process.env.SHOT_DIR, `${name}.png`), Buffer.from(data, "base64"));
    };
    const li = (key) => `document.querySelector('#cheese-custom-follow li[data-channel-id="${ID[key]}"]')`;
    const badges = () => ev(`Object.fromEntries(Object.entries(${JSON.stringify(ID)}).map(([k, id]) => [k, document.querySelector('#cheese-custom-follow li[data-channel-id="' + id + '"] .cheese-cf-fever')]).filter(([, el]) => el).map(([k, el]) => [k, el.dataset.cfTip]))`);
    check(await until(`document.querySelectorAll('#cheese-custom-follow li').length === 7`), "전용 팔로잉 목록이 떴다");
    await wait(4000);
    same([asked.length, await get("cheeseFeverTimeCheck") === undefined], [0, true], "꺼져 있으면 피버타임 요청 0");
    const liveBefore = counts.live;

    await ev(`document.querySelectorAll('#cheese-custom-follow li').forEach((el) => { el.dataset.same = "1"; })`);
    const nameWidth = await ev(`${li("long")}.querySelector('._text_3v').getBoundingClientRect().width`);
    const heights = () => ev(`[...document.querySelectorAll('#cheese-custom-follow li')].map((el) => Math.round(el.getBoundingClientRect().height))`);
    const heightBefore = await heights();
    await flags({ sbFollowCustomFever: true });
    check(await until(`!!${li("long")}.querySelector('.cheese-cf-fever')`), "켜면 바로 확인해 표시한다");
    await wait(300);
    same(await badges(), { long: "피버타임 진행 중 · LV.9", zero: "피버타임 진행 중", nocat: "피버타임 진행 중 · LV.12" }, "진행 중인 고른 채널에만 말풍선 문구와 함께 보인다");
    same(await ev(`["long","zero"].map((k) => document.querySelector('#cheese-custom-follow li[data-channel-id="' + ${JSON.stringify(ID)}[k] + '"] .cheese-cf-fever').textContent)`), ["LV.9", ""], "레벨을 읽지 못하면 불꽃만");
    same([...asked].sort(), ["long", "zero", "collect", "cool", "nocat"].map((k) => ID[k]).sort(), "즐겨찾기 중 방송 중인 곳만 한 번씩 묻는다");
    check(peak <= 3, "동시에 3개까지", peak);
    same(counts.live - liveBefore <= 1, true, "라이브 목록은 받아 둔 것을 쓰거나 한 번만 받는다");
    check(await ev(`[...document.querySelectorAll('#cheese-custom-follow li')].every((el) => el.dataset.same === "1")`), "목록을 다시 그리지 않고 줄만 고친다");
    // 카테고리가 없던 줄(일곱째)은 둘째 줄이 생겨 다른 방송 중 줄과 같은 높이가 된다.
    const nocatAt = await ev(`[...document.querySelectorAll('#cheese-custom-follow li')].indexOf(${li("nocat")})`);
    same([await ev(`${li("long")}.querySelector('._text_3v').getBoundingClientRect().width`), await heights()], [nameWidth, heightBefore.map((h, i) => (i === nocatAt ? heightBefore[0] : h))], "이름 폭과 줄 높이는 그대로");
    same(await ev(`(() => { const r = (sel) => ${li("long")}.querySelector(sel).getBoundingClientRect(); const f = r('.cheese-cf-fever'); return [f.right <= r('._information_3v').right, f.top >= r('._name_3v').bottom - 1, getComputedStyle(${li("long")}.querySelector('.cheese-cf-fever-mark')).display]; })()`), [true, true, "none"], "둘째 줄 안에 들어간다");
    await shot("fever-expanded");

    const at = await ev(`(() => { const r = ${li("long")}.querySelector('.cheese-cf-fever').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    await s("Input.dispatchMouseEvent", { type: "mouseMoved", x: at[0], y: at[1] });
    check(await until(`document.getElementById('cheese-cf-tip')?.textContent === '피버타임 진행 중 · LV.9'`, 2000), "불꽃에 올리면 말풍선이 뜬다");
    await shot("fever-tip");
    for (const type of ["mousePressed", "mouseReleased"]) await s("Input.dispatchMouseEvent", { type, x: at[0], y: at[1], button: "left", clickCount: 1 });
    same(await ev("nav"), [`/live/${ID.long}`], "불꽃을 눌러도 그 방송으로 간다");
    await s("Input.dispatchMouseEvent", { type: "mouseMoved", x: 900, y: 600 });

    console.log("[다시 확인]");
    asked.length = 0;
    fever[ID.long] = ["RUNNING", 10];
    fever[ID.zero] = ["IDLE", 0];
    fever[ID.collect] = ["RUNNING", 1];
    await ev(`${li("long")}.querySelector('.cheese-cf-fever').dataset.kept = "1"`);
    await recheck();
    same(await badges(), { long: "피버타임 진행 중 · LV.10", collect: "피버타임 진행 중 · LV.1", nocat: "피버타임 진행 중 · LV.12" }, "레벨이 바뀌고, 끝난 채널은 사라지고, 시작한 채널은 나타난다");
    check(!asked.includes(ID.cool) && asked.length === 4, "대기 중인 채널은 묻지 않는다", asked.length);
    same(await ev(`[${li("long")}.querySelector('.cheese-cf-fever').dataset.kept, [...document.querySelectorAll('#cheese-custom-follow li')].every((el) => el.dataset.same === "1"), document.querySelectorAll('.cheese-cf-fever-mark').length]`), ["1", true, 3], "레벨만 바뀌면 배지도 그대로 두고 글자만 고친다");
    const store = await get("cheeseFeverTimeState");
    same(Object.keys(store.channels[ID.long]).sort(), ["at", "level", "roundId", "state"], "저장하는 값은 네 가지뿐");

    asked.length = 0;
    fever[ID.nocat] = ["IDLE", 0];
    await recheck();
    same(await ev(`[!!${li("nocat")}.querySelector('.cheese-cf-fever'), !!${li("nocat")}.querySelector('._description_3v')]`), [false, false], "카테고리가 없던 줄은 원래 모양으로 돌아온다");

    asked.length = 0;
    await set({ cheeseNewsToast: { feverTarget: "notify" } });
    await wait(1800);
    same([asked, await badges()], [[ID.other], { other: "피버타임 진행 중 · LV.5" }], "'알릴 채널'을 바꾸면 바로 그 채널을 확인한다(토스트가 꺼져 있어도)");
    await set({ cheeseNewsToast: { feverTarget: "favorite" } });
    await wait(1800);

    await ev("render(false)");
    await wait(800);
    same(await ev(`(() => { const row = ${li("long")}; const m = row.querySelector('.cheese-cf-fever-mark').getBoundingClientRect(); const hit = [...row.querySelectorAll('.cheese-follow-fav, .cheese-cf-party-icon, svg[class*="_icon_party_"], .cheese-cf-anniversary-icon')].filter((el) => { const r = el.getBoundingClientRect(); return r.width && r.left < m.right && r.right > m.left && r.top < m.bottom && r.bottom > m.top; }).length;
      return [m.width > 0, hit, row.querySelector('.cheese-cf-fever').getClientRects().length]; })()`), [true, 0, 0], "접힌 사이드바: 프로필에 불꽃만, 별·파티 배지와 겹치지 않는다");
    await shot("fever-collapsed");
    await ev("render(true)");
    await wait(800);
    same(await badges(), { long: "피버타임 진행 중 · LV.10", collect: "피버타임 진행 중 · LV.1" }, "다시 그린 목록에도 같은 값으로 나온다");
    if (process.env.SHOT_DIR) {
      await ev(`document.documentElement.classList.remove('theme_dark');document.documentElement.classList.add('theme_light');document.body.style.background='#fff';document.documentElement.style.cssText='--sem-color-content-neutral-cool-stronger:#222;--sem-color-content-neutral-cool-weak:#777;color:#222'`);
      await shot("fever-light");
      await ev(`document.documentElement.className='theme_dark';document.body.style.background='';document.documentElement.style.cssText=''`);
    }

    console.log("[라이브 미리보기 프로필]");
    const flame = "document.querySelector('#cheese-follow-preview .cheese-follow-preview-meta-profile .cheese-follow-preview-meta-fever')";
    const hover = async (key) => {
      await s("Input.dispatchMouseEvent", { type: "mouseMoved", x: 900, y: 600 });
      await wait(700);
      const p = await ev(`(() => { const r = ${li(key)}.getBoundingClientRect(); return [r.left + 60, r.top + r.height / 2]; })()`);
      await s("Input.dispatchMouseEvent", { type: "mouseMoved", x: p[0], y: p[1] });
      return until(`!!document.querySelector('#cheese-follow-preview .cheese-follow-preview-meta:not(.is-placeholder) .cheese-follow-preview-meta-name')`, 4000);
    };
    check(await hover("long") && await ev(`!!${flame}`), "진행 중인 채널의 미리보기 프로필에 불꽃이 붙는다");
    same(await ev(`(() => { const m = ${flame}.getBoundingClientRect(); const p = ${flame}.parentElement.getBoundingClientRect(); return [m.width, Math.round(m.left - p.left), Math.round(p.bottom - m.bottom), ${flame}.textContent]; })()`), [16, -3, -1, "피버타임 진행 중"], "프로필 왼쪽 아래(파티·기념일 반대쪽)");
    if (process.env.SHOT_DIR) {
      const { data } = await s("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(path.join(process.env.SHOT_DIR, "fever-preview.png"), Buffer.from(data, "base64"));
    }
    const live = await get("cheeseFeverTimeState");
    await set({ cheeseFeverTimeState: { ...live, channels: { ...live.channels, [ID.long]: { ...live.channels[ID.long], state: "IDLE" } } } });
    check(await until(`!!document.querySelector('#cheese-follow-preview') && !${flame}`, 1500), "보는 동안 끝나면 불꽃만 사라진다");
    await set({ cheeseFeverTimeState: live });
    check(await until(`!!${flame}`, 1500), "보는 동안 시작하면 불꽃이 붙는다");
    check(await hover("zero") && !await ev(`!!${flame}`), "진행 중이 아닌 채널에는 없다");
    await s("Input.dispatchMouseEvent", { type: "mouseMoved", x: 900, y: 600 });
    await wait(700);

    console.log("[탭 둘·실패·끄기]");
    const b = await open("https://chzzk.naver.com/lives", true);
    check(await b.until(`!!document.querySelector('.cheese-cf-fever')`), "다른 탭은 저장된 결과로 바로 보인다");
    asked.length = 0;
    fever[ID.long] = ["RUNNING", 11];
    await recheck();
    check(asked.length > 0 && new Set(asked).size === asked.length, "보이는 탭이 둘이어도 채널마다 한 번만 묻는다", asked.length);
    const tip = `document.querySelector('#cheese-custom-follow li[data-channel-id="${ID.long}"] .cheese-cf-fever')?.dataset.cfTip`;
    same([await ev(tip), await b.ev(tip)], ["피버타임 진행 중 · LV.11", "피버타임 진행 중 · LV.11"], "두 탭에 같은 값이 보인다");

    asked.length = 0;
    status = 429;
    await recheck();
    const rest = await get("cheeseFeverTimeCheck");
    const askedLimited = asked.length;
    check(askedLimited <= 3 && rest.restUntil - Date.now() > 9 * 60000, "429 면 멈추고 10분 쉰다", askedLimited);
    await recheck();
    same([asked.length, Object.keys(await badges()).length], [askedLimited, 2], "쉬는 동안에는 묻지 않고, 5분 안의 값은 그대로 둔다");
    status = 200;
    const st = await get("cheeseFeverTimeState");
    for (const value of Object.values(st.channels)) value.at -= 6 * 60000;
    await set({ cheeseFeverTimeState: st });
    await wait(400);
    same(await badges(), {}, "5분 넘게 확인하지 못하면 숨긴다");
    await set({ cheeseFeverTimeCheck: {} });
    await recheck();
    check(Object.keys(await badges()).length === 2, "쉬고 나면 다시 보인다");

    await flags({ sbFollowCustomFever: false });
    await wait(600);
    asked.length = 0;
    await expire();
    await flags({ sbFollowCustomFever: false, chatHideInputPlaceholder: true });
    await wait(16000); // 15초마다 깨어나는 확인이 지나가게 한다
    same([asked.length, await badges(), await b.ev(`document.querySelectorAll('.cheese-cf-fever, .cheese-cf-fever-mark').length`)], [0, {}, 0], "끄면 표시가 사라지고 요청이 0 이다");
  } finally {
    clearTimeout(deadline);
    const closed = new Promise((r) => chrome.once("exit", r));
    chrome.kill();
    await Promise.race([closed, wait(3000)]);
    try { fs.rmSync(prof, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
  }
}

(async () => {
  await unit();
  await browser();
  console.log(failed ? `\n${failed}개 실패` : "\n전부 통과");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

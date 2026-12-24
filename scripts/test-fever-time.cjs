// 피버타임 확인(feverTime.js)과 전용 팔로잉 줄 표시.
//
// 실측(2026-12-24): service/v1/fevertime-lives 한 번에 진행 중인 채널이 모두 온다(liveInfo + fevertime).
// 1분마다, 보이는 탭 하나에서만 받아 고른 채널만 남긴다.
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
  const live = (n, state = "RUNNING", fever = {}, info = {}) => ({
    liveInfo: { liveTitle: `방송 ${n}`, concurrentUserCount: n, channel: { channelId: hash(n), channelName: `지어낸채널${n}`, channelImageUrl: "https://example.com/a.png" }, ...info },
    fevertime: { state, roundId: `r${n}`, currentLevel: 0, points: 5, activationUserCount: 3, remainingDurationMilli: 90000, nextLevelFilledPoints: 25, nextLevelTargetPoints: 100, ...fever },
  });
  const body = (data) => ({ code: 200, content: { page: 1, size: data.length, data } });
  const parse = (...data) => plain(F.parseList(body(data)));

  console.log("[응답]");
  same(parse(live(1, "RUNNING", { currentLevel: 8 }), live(2, "COLLECTING")), [{ id: hash(1), roundId: "r1", level: 9, viewers: 1, remainMs: 90000, progress: 25, item: { channelName: "지어낸채널1", channelImageUrl: "https://example.com/a.png", title: "방송 1", verifiedMark: false, verifiedMarkType: null } }],
    "진행 중인 채널만, 필요한 값만 고른다");
  same([-3, "7", null, "x", 1.9].map((currentLevel) => parse(live(1, "RUNNING", { currentLevel }))[0].level), [0, 8, 0, 0, 2], "치지직 배너처럼 도전 중인 레벨(달성한 레벨 + 1), 이상한 값은 0");
  same([parse(live(1))[0].level, parse(live(1, "RUNNING", { currentLevel: 4, nextLevel: 7 }))[0].level], [1, 7], "시작 직후는 LV.1, nextLevel 이 오면 그 값");
  same([parse(), parse(live(1, "COLLECTING")), parse(live(1, "NEW_STATE"), null, {}, { liveInfo: {} })], [[], [], []], "진행 중인 곳이 없으면 빈 목록, 모르는 항목은 건너뛴다");
  check([{}, null, "x", [], { code: 500, content: { data: [] } }, { code: 200, content: null }, body([{}, { id: 1 }])].every((v) => F.parseList(v) === null), "모르는 모양이면 실패로 본다");

  console.log("[고른 채널만]");
  const rows = parse(...[1, 2, 3, 4, 5].map((n) => live(n)));
  const pick = (ids, extra = {}) => F.pickRows({ rows, ids: new Set(ids.map(hash)), ...extra }).map(({ id }) => parseInt(id, 16));
  same(pick([1, 2, 3, 4, 9], { favorites: [hash(1)], followings: [{ channelId: hash(2), notification: true }, { channelId: hash(3), notification: false }] }), [1, 2, 4, 3], "고른 채널만 남기고 즐겨찾기 → 알림 켠 채널 → 시청자 많은 순");
  const targetIds = (target) => [...ctx.CheeseLiveChange.targetIds(target, ["g"], { followings: [{ channelId: hash(1), notification: true }, { channelId: hash(2) }], favorites: [hash(3)], groups: [{ id: "g", channelIds: [hash(4)] }] })].map((id) => parseInt(id, 16));
  same(["favnotify", "all", "notify", "favorite", "groups"].map(targetIds), [[3, 1], [1, 2], [1], [3], [4]], "'알릴 채널' 규칙은 방송 변경과 같다");

  console.log("[확인 차례]");
  const c = (value) => F.normalizeCheck(value, NOW);
  same([F.checkDue(c({ at: NOW - 30000, key: "k" }), "k", NOW), F.checkDue(c({ at: NOW - MIN, key: "k" }), "k", NOW), F.checkDue(c({ at: NOW - 1000, key: "k" }), "다른 설정", NOW), F.checkDue(c({ at: NOW + 9 * MIN, key: "k" }), "k", NOW)],
    [false, true, true, true], "1분마다, 설정이 바뀌면 바로, 시계가 뒤로 가도 멈추지 않는다");
  check(!F.checkDue(c({ at: 0, key: "k", restUntil: NOW + 1000 }), "k", NOW) && F.checkDue(c({ at: 0, restUntil: NOW + 99 * MIN }), "k", NOW), "쉬는 동안에는 묻지 않고, 지나치게 먼 값은 믿지 않는다");

  console.log("[요청]");
  const ask = async (reply, fails) => {
    const got = await F.askList({ fails, fetchList: async () => (typeof reply === "function" ? reply() : reply) });
    return [got.rows?.length ?? null, got.fails, got.restMs / MIN];
  };
  same([await ask({ status: 200, body: body([live(1)]) }, 2), await ask({ status: 200, body: body([]) }, 2)], [[1, 0, 0], [0, 0, 0]], "받으면 실패 수를 지운다(진행 중인 곳이 없어도)");
  same([await ask({ status: 500, body: null }, 0), await ask(() => { throw new Error("offline"); }, 1), await ask({ status: 200, body: { code: 500 } }, 2), await ask({ status: 500 }, 3), await ask({ status: 500 }, 9)],
    [[null, 1, 1], [null, 2, 2], [null, 3, 3], [null, 4, 5], [null, 10, 5]], "이어서 실패하면 1분 → 2분 → 3분 → 5분 쉬고, 그 뒤로는 5분");
  same(await ask({ status: 429, body: null }, 0), [null, 1, 10], "429 면 바로 10분 쉰다");
  same([[{ nextLevelFilledPoints: 7, nextLevelTargetPoints: 0 }], [{ nextLevelFilledPoints: 300, nextLevelTargetPoints: 100 }], [{ nextLevelTargetPoints: "x" }]].map(([v]) => parse(live(1, "RUNNING", v))[0].progress), [0, 100, 0], "달성률은 0~100, 이상한 값은 0");
  let lists = 0;
  const fetchList = async () => { lists += 1; await wait(5); return { status: 200, body: body([live(1)]) }; };
  const [one, two] = await Promise.all([F.loadList({ fetchList }), F.loadList({ fetchList })]);
  same([lists, one.rows.length, one === two, await F.loadList({ fetchList }) === one, lists], [1, 1, true, true, 1], "미리보기 목록은 함께 부르거나 1분 안에 다시 부르면 한 번만 받는다");
  same([(await F.loadList({ fetchList, maxAgeMs: 0 })).rows.length, lists, await F.loadList({ maxAgeMs: 0, fetchList: async () => ({ status: 500 }) }), (await F.loadList({ fetchList })).rows.length], [1, 2, null, 1], "갱신은 새로 받고, 실패해도 받아 둔 것은 남는다");

  console.log("[저장]");
  const store = plain(F.nextStore({ before: F.normalizeStore({ v: 2, at: NOW - MIN, channels: {}, rounds: { old: NOW - 61 * MIN, gone: NOW - 5 * MIN } }), rows, picked: rows.slice(0, 1), missed: [rows[1]], now: NOW }));
  same([store.at === NOW, store.channels], [true, { [hash(1)]: { roundId: "r1", level: 1 } }], "고른 채널의 회차와 레벨만 적는다");
  same([Object.keys(store.rounds).sort(), JSON.stringify(store).includes(hash(3))], [["gone", "r1", "r3", "r4", "r5"], false], "고르지 않은 곳은 회차 번호만 남고, 보여 주지 못한 시작과 1시간 지난 회차는 적지 않는다");
  const levels = (at) => [...F.runningLevels(F.normalizeStore({ ...store, at }), NOW)];
  same([levels(NOW - 5 * MIN), levels(NOW - 5 * MIN - 1), levels(0)], [[[hash(1), 1]], [], []], "5분 넘게 확인하지 못한 값은 보이지 않는다");
  same(plain(F.normalizeStore({ v: 1, at: NOW, channels: { [hash(1)]: { state: "RUNNING", level: 3 } } })), { v: 2, at: 0, channels: {}, rounds: {} }, "예전 저장값은 버리고 처음부터 잡는다");
  same(plain(F.normalizeStore({ v: 2, at: "x", channels: { x: {}, [hash(1)]: null }, rounds: { a: "?", "": 1 } })), { v: 2, at: 0, channels: {}, rounds: {} }, "망가진 저장값은 버린다");

  console.log("[설정·원본]");
  const T = ctx.CheeseNewsToast;
  same([T.normalizeSettings(null).feverTarget, T.normalizeSettings({ feverTarget: "x" }).feverTarget, T.normalizeSettings({ feverTarget: "groups" }).feverTarget, plain(T.normalizeSettings({ feverGroups: ["a", "a", 3, ""] }).feverGroups)],
    ["favorite", "favorite", "groups", ["a"]], "'알릴 채널' 처음 값은 즐겨찾기, 모르는 값은 버린다");
  const src = read("src/feverTime.js").replace(/^\s*\/\/.*$/gm, "");
  check(/credentials: "omit"/.test(src) && !/Leader|Amount|commercial/.test(src), "쿠키를 보내지 않고 후원 정보를 읽지 않는다");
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
  let cookies = 0;
  const api = async (url, headers = {}) => {
    if (url.includes("/fevertime")) {
      asked.push(new URL(url).pathname);
      if (Object.keys(headers).some((name) => /^cookie$/i.test(name))) cookies += 1;
      // 치지직처럼 진행 중·모집 중인 곳만 온다. 팔로우하지 않은 채널도 섞여 있다.
      const list = [...Object.entries(fever), [hash(0xbeef), ["RUNNING", 3]]].filter(([, [state]]) => ["RUNNING", "COLLECTING"].includes(state));
      return [status, { code: 200, content: { data: list.map(([channelId, [state, level]]) => ({
        liveInfo: { liveTitle: "시험 방송", concurrentUserCount: 10, channel: { channelId, channelName: "시험채널", channelImageUrl: "" } },
        fevertime: { state, roundId: `r-${channelId.slice(-4)}`, currentLevel: level ? level - 1 : level, remainingDurationMilli: 200000 } })) } }];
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
        const [code, body] = doc ? [200, PAGE] : await api(request.url, request.headers);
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
      if (st) st.at = Math.min(st.at, Date.now() - 180000);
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
    same([asked, cookies], [["/service/v1/fevertime-lives"], 0], "채널이 몇 곳이든 목록 하나만, 쿠키 없이 받는다");
    same(counts.live - liveBefore, 0, "라이브 목록은 따로 받지 않는다");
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
    same(asked.length, 1, "확인 한 번에 요청 하나");
    same(await ev(`[${li("long")}.querySelector('.cheese-cf-fever').dataset.kept, [...document.querySelectorAll('#cheese-custom-follow li')].every((el) => el.dataset.same === "1"), document.querySelectorAll('.cheese-cf-fever-mark').length]`), ["1", true, 3], "레벨만 바뀌면 배지도 그대로 두고 글자만 고친다");
    const store = await get("cheeseFeverTimeState");
    same([Object.keys(store.channels).sort(), Object.keys(store.channels[ID.long]).sort(), JSON.stringify(store).includes(hash(0xbeef))], [[ID.long, ID.collect, ID.nocat].sort(), ["level", "roundId"], false], "고른 채널의 회차와 레벨만 저장한다");

    asked.length = 0;
    fever[ID.nocat] = ["IDLE", 0];
    await recheck();
    same(await ev(`[!!${li("nocat")}.querySelector('.cheese-cf-fever'), !!${li("nocat")}.querySelector('._description_3v')]`), [false, false], "카테고리가 없던 줄은 원래 모양으로 돌아온다");

    asked.length = 0;
    await set({ cheeseNewsToast: { feverTarget: "notify" } });
    await wait(1800);
    same([asked.length, await badges()], [1, { other: "피버타임 진행 중 · LV.5" }], "'알릴 채널'을 바꾸면 바로 그 채널을 확인한다(토스트가 꺼져 있어도)");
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
    await set({ cheeseFeverTimeState: { ...live, channels: Object.fromEntries(Object.entries(live.channels).filter(([id]) => id !== ID.long)) } });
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
    same(asked.length, 1, "보이는 탭이 둘이어도 한 번만 묻는다");
    const tip = `document.querySelector('#cheese-custom-follow li[data-channel-id="${ID.long}"] .cheese-cf-fever')?.dataset.cfTip`;
    same([await ev(tip), await b.ev(tip)], ["피버타임 진행 중 · LV.11", "피버타임 진행 중 · LV.11"], "두 탭에 같은 값이 보인다");

    asked.length = 0;
    status = 429;
    await recheck();
    const rest = await get("cheeseFeverTimeCheck");
    const askedLimited = asked.length;
    check(askedLimited === 1 && rest.restUntil - Date.now() > 9 * 60000, "429 면 멈추고 10분 쉰다", askedLimited);
    await recheck();
    same([asked.length, Object.keys(await badges()).length], [askedLimited, 2], "쉬는 동안에는 묻지 않고, 5분 안의 값은 그대로 둔다");
    status = 200;
    const st = await get("cheeseFeverTimeState");
    st.at -= 6 * 60000;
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

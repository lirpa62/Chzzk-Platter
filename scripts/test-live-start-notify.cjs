// 라이브 시작 브라우저 알림(background.js): 1분마다 수신함 목록에서 새 라이브 시작만 골라 알린다.
// 첫 확인은 기준만, 로그아웃·실패는 조용히, 보고 있는 탭의 토스트에 맡긴 알림은 토스트가 보기 전에 떠나면 알린다.
// 채널 id·이름은 지어낸 값이다.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
const BG = read("src/background.js");
const start = BG.indexOf("// ── 라이브 시작 브라우저 알림");
const end = BG.indexOf("// ── 방송 시작하면 탭 자동 열기");
if (start < 0 || end < start) throw new Error("라이브 시작 알림 구역을 찾지 못했습니다");
const SECTION = BG.slice(start, end);

let fails = 0;
const ok = (cond, name) => {
  console.log(`  ${cond ? "PASS" : "FAIL"} ${name}`);
  if (!cond) fails += 1;
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 15));
const A = "a".repeat(32);
const B = "b".repeat(32);
const kst = (ms) => `${new Date(ms + 9 * 3600000).toISOString().slice(0, 23)}+09`;
const live = (id, ch = A, agoMin = 1, extra = {}) => ({
  notificationId: id, notificationType: "GLIVE_LIVE_OPEN", customTitle: `가짜${id}님의 라이브 시작`, content: `제목 ${id}`,
  landingPcUrl: `/live/${ch}`, createdDate: kst(Date.now() - agoMin * 60000), read: false, ...extra,
});

function makeEnv({ enabled = true, permission = true } = {}) {
  const env = {
    local: enabled ? { cheeseLiveStartNotify: true } : {}, session: {}, alarms: new Map(), permission,
    items: [], reply: null, urls: [], shown: [], cleared: [], tabs: [], updated: [], created: [], windows: [], focused: [],
    createFails: false, tabCreateFails: false,
  };
  const on = {};
  const event = (name) => ({ addListener: (fn) => (on[name] ||= []).push(fn) });
  const fire = async (name, ...args) => { (on[name] || []).forEach((fn) => fn(...args)); await settle(); };
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const area = (name) => ({
    get: async (key) => (key in env[name] ? { [key]: clone(env[name][key]) } : {}),
    set: async (obj) => {
      const changes = {};
      for (const [k, v] of Object.entries(clone(obj))) {
        if (JSON.stringify(env[name][k]) !== JSON.stringify(v)) changes[k] = { oldValue: env[name][k], newValue: v };
        env[name][k] = v;
      }
      if (Object.keys(changes).length) (on.changed || []).forEach((fn) => fn(changes, name));
    },
    remove: async (key) => { delete env[name][key]; },
  });
  const chrome = {
    storage: { local: area("local"), session: area("session"), onChanged: event("changed") },
    alarms: {
      get: async (n) => env.alarms.get(n), create: (n, i) => env.alarms.set(n, i), clear: async (n) => env.alarms.delete(n),
      onAlarm: event("alarm"),
    },
    permissions: { contains: async () => env.permission, onAdded: event("added"), onRemoved: event("removed") },
    runtime: { getURL: (p) => `ext://${p}`, onStartup: event("startup"), onInstalled: event("installed") },
    tabs: {
      query: async (q) => (q.active ? env.tabs.filter((t) => t.active) : env.tabs.filter((t) => t.url.startsWith(q.url.slice(0, -1)))),
      sendMessage: async () => { if (!env.reply) throw Error("no receiver"); return env.reply; },
      update: async (id) => { env.updated.push(id); return env.tabs.find((t) => t.id === id); },
      create: async ({ url }) => { if (env.tabCreateFails) throw Error("no window"); env.created.push(url); return { id: 99, windowId: 9 }; },
    },
    windows: { update: async (id) => { env.focused.push(id); }, create: async ({ url }) => { env.windows.push(url); } },
  };
  const notifications = {
    create: async (id, o) => { if (env.createFails || (env.imageFails && /^https:/.test(o.iconUrl))) throw Error("blocked"); env.shown.push({ id, ...o }); },
    clear: async (id) => env.cleared.push(id),
    onClicked: event("clicked"),
  };
  if (permission) chrome.notifications = notifications;
  env.grant = () => { env.permission = true; chrome.notifications = notifications; return fire("added", { permissions: ["notifications"] }); };
  const ctx = vm.createContext({
    chrome, console, setTimeout, masterEnabled: true, masterStateReady: Promise.resolve(true),
    fetch: async (url, init) => {
      env.urls.push(`${init?.method || "GET"} ${url}`);
      if (env.items === "ERR") throw Error("network");
      return { ok: true, json: async () => (env.items === "LOGOUT" ? { code: 401 } : { code: 200, content: { result: { today: env.items, etc: [] } } }) };
    },
  });
  vm.runInContext(SECTION, ctx);
  env.fire = fire;
  env.tick = () => fire("alarm", { name: "cheese-live-start-notify" });
  env.ctx = ctx;
  env.set = async (obj) => { await chrome.storage.local.set(obj); await settle(); };
  return env;
}
const ids = (env) => env.shown.map((n) => n.id.split(":").pop()).join();

(async () => {
  console.log("[켜기·권한]");
  {
    const env = makeEnv({ enabled: false, permission: false });
    await settle();
    ok(!env.alarms.size, "처음에는 알람이 없다");
    await env.tick();
    ok(!env.urls.length, "꺼져 있으면 요청하지 않는다");
    await env.set({ cheeseLiveStartNotify: true });
    ok(env.local.cheeseLiveStartNotify === false && !env.alarms.size, "권한 없이 켜진 값(설정 불러오기)은 끈 값으로 되돌린다");
    await env.grant();
    ok(env.local.cheeseLiveStartNotify === false, "이 기능이 묻지 않은 권한 허용으로는 켜지 않는다");
    env.session.cheeseLiveStartNotifyAsk = Date.now();
    await env.grant();
    ok(env.local.cheeseLiveStartNotify === true && env.alarms.get("cheese-live-start-notify")?.periodInMinutes === 1, "묻는 사이 설정 창이 닫혀도 허용하면 켜고 1분 알람을 둔다");
    ok(Array.isArray(env.session.cheeseLiveStartNotifyKnown), "켜면 바로 기준을 잡는다");
    env.permission = false;
    await env.fire("removed", { permissions: ["notifications"] });
    ok(env.local.cheeseLiveStartNotify === false && !env.alarms.size, "권한을 거두면 끈다");
  }

  console.log("[고르기]");
  {
    const env = makeEnv();
    env.items = [live(1), live(2, B)];
    await env.tick();
    ok(!env.shown.length, "첫 확인은 기준만 잡는다");
    env.items = [live(3), { ...live(4), notificationType: "GLIVE_VIDEO_UPLOAD" }, live(5, B, 1, { read: true }), live(6, B, 60), ...env.items];
    await env.tick();
    ok(ids(env) === "3", "새 라이브 시작만 알린다(동영상·읽은 알림·오래된 알림 제외)");
    ok(env.shown[0].title === "가짜3님의 라이브 시작" && env.shown[0].message === "제목 3", "알림 제목·방송 제목");
    ok(env.local.cheeseLiveStartNotifyShown.join() === "3", "토스트가 거를 수 있게 알린 번호를 남긴다");
    await env.tick();
    ok(ids(env) === "3", "같은 알림을 다시 띄우지 않는다");
    env.items = "LOGOUT"; await env.tick();
    env.items = "ERR"; await env.tick();
    env.items = [live(7), live(3)]; await env.tick();
    ok(ids(env) === "3,7", "로그아웃·실패는 넘어가고, 다음 확인에서 새 알림만 이어서 알린다");
    ok(env.urls.every((u) => u === "GET https://comm-api.game.naver.com/nng_main/v1/notification/?limit=20"), "목록 GET 하나만 쓴다(읽음 요청 없음)");
    const before = env.urls.length;
    env.ctx.masterEnabled = false; await env.tick();
    ok(env.urls.length === before, "확장 전체를 끄면 요청하지 않는다");
  }

  console.log("[토스트와 나누기]");
  {
    const env = makeEnv();
    await env.tick();
    env.tabs = [{ id: 1, windowId: 1, active: true, url: "https://chzzk.naver.com/lives" }];
    env.reply = { watching: true };
    env.items = [live(1), live(2, B)];
    await env.tick();
    ok(!env.shown.length, "보고 있는 탭의 토스트가 알리는 중이면 띄우지 않는다");
    env.local.cheeseNewsToastSeen = { inbox: ["1"] };
    env.reply = { watching: false };
    await env.tick();
    ok(ids(env) === "2", "토스트가 보기 전에 탭을 떠나면, 토스트가 못 본 알림만 띄운다");
    env.reply = null;
    env.items = [live(3), ...env.items];
    await env.tick();
    ok(ids(env) === "2,3", "답하지 않는 탭(토스트 없음)은 알림을 막지 않는다");
    env.createFails = true;
    env.items = [live(4), ...env.items];
    await env.tick();
    ok(!env.local.cheeseLiveStartNotifyShown.includes("4"), "띄우지 못한 알림은 토스트가 알릴 수 있게 남기지 않는다");
  }

  console.log("[프로필 사진]");
  {
    const env = makeEnv();
    await env.tick();
    const photo = "https://nng-phinf.pstatic.net/x/photo.png";
    env.items = [live(1, A, 1, { mainImageUrl: photo })];
    await env.tick();
    ok(env.shown[0].iconUrl === `${photo}?type=f120_120_na`, "채널 프로필 사진을 줄여서 쓴다");
    env.items = [live(2), live(3, A, 1, { mainImageUrl: "javascript:x" }), ...env.items];
    await env.tick();
    ok(env.shown.slice(1).every((n) => n.iconUrl === "ext://icons/icon-128.png") && env.shown.length === 3, "사진이 없으면 치즈 플래터 아이콘");
    env.imageFails = true;
    env.items = [live(4, A, 1, { mainImageUrl: photo }), ...env.items];
    await env.tick();
    ok(env.shown.length === 4 && env.shown[3].iconUrl === "ext://icons/icon-128.png", "사진을 받지 못해도 아이콘으로 알린다");
  }

  console.log("[누르기]");
  {
    const env = makeEnv();
    const nid = `cheese-live-start:${A}:1`;
    await env.fire("clicked", nid);
    ok(env.created.join() === `https://chzzk.naver.com/live/${A}` && env.cleared[0] === nid, "그 방송을 새 탭으로 열고 알림을 지운다");
    env.tabs = [{ id: 5, windowId: 3, active: false, url: `https://chzzk.naver.com/live/${A}` }];
    await env.fire("clicked", nid);
    ok(env.created.length === 1 && env.updated.join() === "5" && env.focused.at(-1) === 3, "이미 열린 탭이 있으면 그 탭과 창으로 간다");
    env.tabs = []; env.tabCreateFails = true;
    await env.fire("clicked", nid);
    ok(env.windows.length === 1, "열린 창이 없으면 새 창으로 연다");
    await env.fire("clicked", "other:1");
    ok(env.windows.length === 1, "다른 알림은 건드리지 않는다");
  }

  console.log("[연결]");
  {
    const manifest = JSON.parse(read("manifest.json"));
    ok(manifest.optional_permissions?.includes("notifications") && !manifest.permissions.includes("notifications"), "알림은 선택 권한이다");
    const settings = read("src/settings.js");
    const keys = settings.slice(settings.indexOf("const SETTINGS_STORAGE_KEYS = ["));
    const list = keys.slice(0, keys.indexOf("];"));
    ok(manifest.optional_host_permissions?.includes("https://nng-phinf.pstatic.net/*"), "프로필 사진 주소는 선택 권한에 있다");
    ok(list.includes('"cheeseLiveStartNotify"') && !/cheeseLiveStartNotify(Known|Shown|Ask)/.test(list), "스위치만 내보내고 확인 기록은 넣지 않는다");
  }
  console.log(fails ? `\n실패 ${fails}개` : "\n전부 통과");
  process.exit(fails ? 1 : 0);
})();

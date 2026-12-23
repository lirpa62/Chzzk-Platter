// 새 소식 토스트: 선물받은 구독권이 끝나기 7·3·1일 전에 알린다(치지직은 만료 알림을 따로 보내지 않는다).
//
// 데이터: subscribe/channels 의 isGift·status·renewalType·nextPublishYmdt(한국 시각). 채널 이름은 지어낸 값이다.
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { mkdtempSync, rmSync, readFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const vm = require("node:vm");

const read = (file) => readFileSync(join(__dirname, "..", file), "utf8");
const MODULE = read("src/newsToast.js");
const HTML = read("settings.html");
const check = (condition, label) => {
  assert.ok(condition, label);
  console.log(`  PASS ${label}`);
};

const ctx = vm.createContext({ URL });
ctx.globalThis = ctx;
vm.runInContext(MODULE, ctx);
const T = ctx.CheeseNewsToast;
const A = "a".repeat(32), B = "b".repeat(32), C = "c".repeat(32), D = "d".repeat(32);
const gift = (extra = {}) => ({ channelId: A, channelName: "가상하나", channelImageUrl: "https://x/a.png", tierNo: 1,
  status: "CANCEL", renewalType: "NON_RENEWAL", isGift: true, nextPublishYmdt: "2026-12-27 23:59:59", ...extra });
const kst = (text) => Date.parse(`${text.replace(" ", "T")}+09:00`);

console.log("[설정]");
{
  const days = (raw) => T.normalizeSettings(raw).giftExpireDays.join();
  check(days(null) === "3" && days({ giftExpireDays: "x" }) === "3", "값이 없거나 배열이 아니면 3일 전만");
  check(days({ giftExpireDays: [] }) === "", "빈 배열은 그대로 둔다(모두 끔)");
  check(days({ giftExpireDays: [1, "7", 7, 5, null, 3, 1] }) === "7,3,1", "7·3·1 만 남기고 중복을 뺀다");
  const first = T.normalizeSettings(null);
  first.giftExpireDays.push(1);
  check(days(null) === "3", "처음 값을 나눠 쓰지 않는다");
}

console.log("[시점] 한국 날짜로 센다");
{
  const pick = (now, days = [7, 3, 1], extra = {}) => {
    const when = T.giftExpireWhen(gift(extra), days, kst(now));
    return when ? `${when.step}/${when.left}` : "";
  };
  check(pick("2026-12-19 12:00:00") === "", "8일 전은 알리지 않는다");
  check(pick("2026-12-20 12:00:00") === "7/7" && pick("2026-12-24 12:00:00") === "3/3" && pick("2026-12-26 12:00:00") === "1/1", "7·3·1일 전");
  check(pick("2026-12-21 12:00:00") === "7/6" && pick("2026-12-23 12:00:00") === "7/4", "4~6일 남았으면 지난 7일 전 알림");
  check(pick("2026-12-25 12:00:00") === "3/2", "2일 남았으면 가장 가까운 3일 전 하나");
  check(pick("2026-12-27 12:00:00") === "1/0" && pick("2026-12-27 12:00:00", [7]) === "7/0", "당일도 아직 못 알린 시점으로 알린다");
  check(pick("2026-12-24 12:00:00", [1]) === "" && pick("2026-12-24 12:00:00", []) === "", "고르지 않은 시점은 알리지 않는다");
  check(pick("2026-12-28 00:00:00") === "" && pick("2026-12-27 23:59:59") === "", "끝난 구독은 알리지 않는다");
  check(pick("2026-12-23 23:59:59", [3]) === "" && pick("2026-12-24 00:00:00", [3]) === "3/3", "한국 자정에 날이 바뀐다");
  const midnight = { nextPublishYmdt: "2026-12-28 00:00:00" };
  check(pick("2026-12-24 12:00:00", [3], midnight) === "3/3" && pick("2026-12-27 12:00:00", [1], midnight) === "1/0", "만료 시각이 00:00:00 이면 마지막 날은 전날");
  check(pick("2026-12-24 12:00:00", [3], { nextPublishYmdt: "" }) === "" && pick("2026-12-24 12:00:00", [3], { nextPublishYmdt: null }) === "", "만료 시각을 모르면 알리지 않는다");
  check(T.giftExpireWhen(gift({ nextPublishYmdt: "2027-01-02 23:59:59" }), [3], kst("2026-12-30 09:00:00")).left === 3, "해가 바뀌어도 센다");
}

console.log("[대상·카드]");
{
  const run = (subscriptions, now = "2026-12-24 12:00:00", days = [3]) => T.giftExpireEntries({ subscriptions, days, now: kst(now) });
  check(run([
    gift({ isGift: false, status: "COMPLETE", renewalType: "AUTO_RENEWAL" }),
    gift({ isGift: false, status: "CANCEL", renewalType: "AUTO_RENEWAL" }),
    gift({ isGift: undefined }),
    gift({ status: "COMPLETE", renewalType: "AUTO_RENEWAL" }),
    gift({ channelId: "../x" }), null,
  ]).length === 0, "직접 결제·해지 예약·정기 결제로 이어지는 선물 구독·모르는 채널은 뺀다");
  const card = run([gift()])[0];
  check(card.label === "구독권 만료" && card.title === "⏳ 가상하나 구독권 만료 3일 전" && card.body === "선물받은 1티어 구독권을 12월 27일까지 쓸 수 있습니다", "이름표·제목·본문");
  check(card.at === 0 && card.source === "giftExpire" && card.url === `https://chzzk.naver.com/${A}` && card.image === "https://x/a.png?type=f120_120_na" &&
    card.id === `gift-expire:${A}:2026-12-27:3`, "시각 없음, 채널 주소·프로필 사진, 채널·만료일·시점이 든 id");
  check(run([gift()], "2026-12-25 12:00:00")[0].title.endsWith("만료 2일 전") && run([gift()], "2026-12-25 12:00:00")[0].id === card.id, "늦게 들어오면 실제로 남은 날을 적고, 같은 시점은 같은 id");
  check(run([gift()], "2026-12-27 12:00:00")[0].title === "⏳ 가상하나 구독권 오늘 만료", "당일은 '오늘 만료'");
  check(run([gift({ channelName: "가나다라마바사아자차카타" })])[0].title === "⏳ 가나다라마바사아자... 구독권 만료 3일 전" && card.fullBody === true, "긴 이름은 줄여 남은 날이 잘리지 않는다");
  check(run([gift({ tierNo: undefined, channelImageUrl: "javascript:x" })])[0].body === "선물받은 구독권을 12월 27일까지 쓸 수 있습니다" &&
    run([gift({ channelImageUrl: "javascript:x" })])[0].image === "", "티어를 모르면 빼고, https 가 아닌 그림은 비운다");
  check(run([gift({ nextPublishYmdt: "2026-12-28 00:00:00" })])[0].body.includes("12월 27일까지"), "00:00:00 만료는 전날까지로 적는다");
  check(run([gift({ nextPublishYmdt: "2027-01-24 23:59:59" })], "2027-01-21 12:00:00")[0].id !== card.id, "만료일이 바뀌면 새 id");
  check(run([gift({ nextPublishYmdt: "2026-12-25 23:59:59" }), gift({ channelId: B })]).map((e) => e.channelId).join() === `${B},${A}`, "먼저 끝나는 구독권이 맨 앞 카드");
  check(T.subscriptionList({ code: 200, content: [1] }).length === 1 && T.subscriptionList({ code: 200, content: { data: [1, 2] } }).length === 2 &&
    T.subscriptionList({ code: 200, content: [] }).length === 0, "응답 모양 두 가지");
  check(T.subscriptionList({ code: 401, content: null }) === null && T.subscriptionList({ code: 200, content: {} }) === null && T.subscriptionList(null) === null, "받지 못한 응답은 빈 목록과 가린다");
}

console.log("[연결]");
check(/\["anniversary", "schedule", "fever", "giftExpire"\]\.includes\(entry\.source\)\) \{\s*if \(entry\.url\) window\.open/.test(read("src/content.js")), "'소식 창 열기'로 설정해도 그 채널을 연다");
check(!/cheeseNewsToastGiftExpireCheck/.test(read("src/settings.js")), "확인 기록은 내보내기·백업에 넣지 않는다");
check(!/subscribe\/channels\/expired/.test(MODULE), "만료 목록은 부르지 않는다");
{
  const row = HTML.slice(HTML.indexOf('aria-label="구독권 만료"'), HTML.indexOf('aria-label="편성표 일정"'));
  check(row.includes("data-news-toast-child") && row.includes('data-new-feature="news-toast-gift-expire"') &&
    row.includes('data-settings-search-aliases="구독권 만료 선물 구독 끝나는 날"') && row.includes("data-settings-summary=") &&
    (row.match(/data-news-toast-day="[731]" aria-pressed/g) || []).length === 3 && !/<select|기본 켬|기본 끔/.test(row), "설정 줄: 버튼 셋·NEW 배지·검색어·한 줄 설명");
}

const dir = mkdtempSync(join(tmpdir(), "gift-expire-"));
const b = spawn(process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", [
  "--headless=new", "--disable-gpu", "--no-first-run", "--disable-background-networking",
  "--remote-debugging-pipe", `--user-data-dir=${dir}`,
], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
let buf = "", seq = 0;
const pend = new Map();
b.stdio[4].on("data", (c) => {
  buf += c;
  for (let e; (e = buf.indexOf("\0")) >= 0;) {
    const m = JSON.parse(buf.slice(0, e));
    buf = buf.slice(e + 1);
    const j = pend.get(m.id);
    if (!j) continue;
    pend.delete(m.id);
    m.error ? j.reject(Error(JSON.stringify(m.error))) : j.resolve(m.result);
  }
});
const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const id = ++seq;
  pend.set(id, { resolve, reject });
  b.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
});
const cleanup = () => {
  try { b.kill(); } catch {}
  try { rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); } catch {}
};
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

(async () => {
  console.log("[확인] 하루 한 번·탭 숨김·계정·설정");
  const { targetId } = await call("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
  const ev = async (expression) => {
    const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId);
    if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails).slice(0, 800));
    return r.result.value;
  };
  await ev(`(()=>{
    window.store={};window.listeners=[];
    window.fakeStorage={local:{
      get:async(k)=>{const o={};(Array.isArray(k)?k:[k]).forEach(x=>{if(x in store)o[x]=structuredClone(store[x])});return o},
      set:async(v)=>{const ch={};for(const k in v){ch[k]={newValue:v[k]};store[k]=structuredClone(v[k])}listeners.forEach(l=>l(ch,'local'))},
      remove:async(k)=>{delete store[k]},
    },onChanged:{addListener:(l)=>listeners.push(l)}};
    const chains={}; // 탭 사이 잠금: 이름마다 차례로 돈다
    Object.defineProperty(navigator,'locks',{configurable:true,value:{request:(name,fn)=>{const run=(chains[name]||Promise.resolve()).then(()=>fn());chains[name]=run.catch(()=>{});return run}}});
    window.hide=false;Object.defineProperty(document,'hidden',{get:()=>window.hide,configurable:true});
    window.fakeFetch=async(u)=>{if(!u.includes('/subscribe/channels'))return{code:500};calls.push(u);if(gate)await gate;return body};
    window.eval(${JSON.stringify(MODULE)});return true})()`);
  const inDays = (days, time = "23:59:59") => `${new Date(Date.now() + 9 * 3600e3 + days * 86400e3).toISOString().slice(0, 10)} ${time}`;
  const only = { enabled: true, enter: "none", exit: "none", arrival: "together", duration: 0, max: 0, live: false, video: false, gift: false, post: false, dropsWon: false, dropsLost: false };
  const content = (list) => ({ code: 200, content: list });
  const save = async (patch) => { await ev(`fakeStorage.local.set({cheeseNewsToast:{...store.cheeseNewsToast,...${JSON.stringify(patch)}}})`); await wait(60); };
  const open = async () => { await ev(`(CheeseNewsToast.create({storage:fakeStorage,fetchJson:fakeFetch,accountId:()=>account}),true)`); await wait(60); };
  const start = async ({ settings = {}, body, account = "1".repeat(32), tabs = 1 }) => {
    await ev(`fakeStorage.local.set({cheeseNewsToast:{enabled:false}})`); // 앞 경우의 탭을 끈다
    await wait(40);
    await ev(`(()=>{listeners.length=0;document.querySelectorAll('.cheese-news-toast-stack').forEach(e=>e.remove());hide=false;
      window.calls=[];window.gate=null;window.account=${JSON.stringify(account)};window.body=${JSON.stringify(body)};
      store={cheeseNewsToast:${JSON.stringify({ ...only, ...settings })}};return true})()`);
    await ev(`(()=>{for(let i=0;i<${tabs};i++)CheeseNewsToast.create({storage:fakeStorage,fetchJson:fakeFetch,accountId:()=>account});return true})()`);
    await wait(80);
  };
  const back = async () => { await ev(`(hide=true,document.dispatchEvent(new Event('visibilitychange')),hide=false,document.dispatchEvent(new Event('visibilitychange')),true)`); await wait(60); };
  const calls = () => ev("calls.length");
  const titles = () => ev(`(store.cheeseNewsToastCards?.items||[]).map(c=>c.entry.title).join()`);
  const record = () => ev("store.cheeseNewsToastGiftExpireCheck||null");
  const yesterday = () => ev(`(store.cheeseNewsToastGiftExpireCheck.day='2000-01-01',true)`);
  const sub = (days, extra = {}) => gift({ nextPublishYmdt: inDays(days), ...extra });

  await start({ body: content([sub(3), sub(3, { channelId: B, channelName: "가상둘", isGift: false }), sub(5, { channelId: C, channelName: "가상셋" })]) });
  check((await titles()) === "⏳ 가상하나 구독권 만료 3일 전", "처음 켠 날에도 알린다(고른 시점의 선물 구독만)");
  check((await ev(`document.querySelectorAll('.cheese-news-toast-card').length`)) === 1, "카드가 화면에 뜬다");
  check((await ev("calls[0]")) === "https://api.chzzk.naver.com/commercial/v1/subscribe/channels" && (await calls()) === 1, "쿼리 없이 한 번 받는다");
  const saved = await record();
  check(saved.ok === true && saved.day === inDays(0).slice(0, 10) && !/가상|isGift/.test(JSON.stringify(saved)), "오늘 확인한 것으로 남기고 구독 목록은 저장하지 않는다");
  await back();
  await open();
  check((await calls()) === 1, "탭으로 돌아오거나 새로 열어도 그날은 다시 받지 않는다");
  await save({ x: 0 });
  check((await calls()) === 1, "위치를 바꿔도 다시 받지 않는다");
  await yesterday();
  await back();
  check((await calls()) === 2 && (await titles()) === "⏳ 가상하나 구독권 만료 3일 전", "날이 바뀌면 다시 받고, 같은 시점은 다시 알리지 않는다");
  await ev(`(body=${JSON.stringify(content([sub(2, { nextPublishYmdt: inDays(2) })]))},true)`);
  await yesterday();
  await back();
  check((await titles()).endsWith("만료 2일 전"), "만료일이 바뀌면 새로 알린다");

  await start({ body: content({ data: [sub(2)] }), settings: { giftExpireDays: [7, 3, 1] } });
  check((await titles()) === "⏳ 가상하나 구독권 만료 2일 전", "content.data 모양도 읽고, 지난 시점이 여럿이면 하나만 띄운다");

  await start({ body: content([sub(1)]), settings: { giftExpireDays: [] } });
  check((await calls()) === 0 && (await titles()) === "", "모두 끄면 받지 않는다");
  await save({ giftExpireDays: [1] });
  check((await calls()) === 1 && (await titles()).endsWith("1일 전"), "시점을 고르면 바로 받는다");
  await save({ giftExpireDays: [7, 1] });
  check((await calls()) === 2 && (await titles()).split(",").length === 1, "시점을 바꾸면 다시 받지만 같은 시점은 다시 뜨지 않는다");
  await save({ enabled: false });
  await save({ enabled: true });
  await yesterday();
  await back();
  check((await titles()) === "" && (await calls()) === 3, "토스트를 껐다 켜도 이미 알린 시점은 다시 뜨지 않는다");

  await start({ body: content([sub(1)]), account: "" });
  check((await calls()) === 0 && (await record()) === null, "로그인하지 않았으면 받지 않는다");
  await ev(`(account='${D}',true)`);
  await back();
  check((await calls()) === 1, "로그인하면 다음 확인 때 받는다");
  await ev(`(account='${B}',true)`);
  await back();
  check((await calls()) === 2, "계정이 바뀌면 다시 받는다");

  await start({ body: { code: 401 } });
  await back();
  check((await calls()) === 1 && (await record()).ok === false, "받지 못했으면 바로 다시 받지 않는다");
  await ev(`(store.cheeseNewsToastGiftExpireCheck.at-=31*60000,body=${JSON.stringify(content([sub(3)]))},true)`);
  await back();
  check((await calls()) === 2 && (await titles()).endsWith("3일 전"), "30분 뒤에 다시 받아 알린다");

  await start({ body: content([sub(3)]), tabs: 3 });
  check((await calls()) === 1 && (await titles()).split(",").length === 1, "여러 탭이 함께 열려도 한 번만 받는다");

  await start({ body: content([]) });
  await ev(`(body=${JSON.stringify(content([sub(3)]))},gate=new Promise(r=>{window.pass=r}),true)`);
  await yesterday();
  await back();
  await ev(`(hide=true,document.dispatchEvent(new Event('visibilitychange')),pass(),gate=null,true)`);
  await wait(60);
  check((await titles()) === "" && (await record()).day === "2000-01-01" && (await calls()) === 2, "받는 사이 탭이 숨겨지면 오늘 확인한 것으로 남기지 않는다");
  await ev(`(hide=false,document.dispatchEvent(new Event('visibilitychange')),true)`);
  await wait(60);
  check((await titles()).endsWith("3일 전") && (await record()).ok === true, "다시 보일 때 알린다");
  console.log("\n전부 통과");
})().then(() => { cleanup(); process.exit(0); }, (error) => {
  console.error(error);
  cleanup();
  process.exit(1);
});

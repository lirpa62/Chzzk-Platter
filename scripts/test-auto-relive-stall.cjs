// 방종 후 뱅온 자동 새로고침: 종료 화면 없이 '마지막 장면 + 로딩 그림'으로 멈춘 플레이어도 감시하고,
// 새 방송일 때만 새로고침하는지 검증(content.js 의 함수를 떼어 vm 으로 돌린다).
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const content = fs.readFileSync(path.join(__dirname, "..", "src/content.js"), "utf8");
let fails = 0;
const ok = (cond, label) => {
  console.log(`  ${cond ? "PASS" : "FAIL"} ${label}`);
  if (!cond) fails += 1;
};

const from = content.indexOf("  const AUTO_RELIVE_STALL_MS");
const to = content.indexOf("  // 현재 /live/<channelId> 경로에서 채널 ID 추출");
if (from < 0 || to < from) {
  console.log("  FAIL 멈춤 감시 구간을 찾지 못했다");
  process.exit(1);
}

const CH = "a".repeat(32);
function makeCtx() {
  const loading = { shown: true };
  const video = { paused: false, readyState: 2, currentTime: 100, shown: true };
  const layout = {
    mini: false,
    classList: { contains: (name) => name === "miniplayer" && layout.mini },
    querySelectorAll: (sel) => (sel === "video" ? [video] : []),
    querySelector: (sel) => (sel === ".pzp-pc__loading-indicator" ? loading : null),
  };
  const ctx = {
    video,
    loading,
    layout,
    path: `/live/${CH}`,
    document: { getElementById: (id) => (id === "live_player_layout" ? layout : null) },
    isElementActuallyVisible: (el) => el.shown !== false,
    currentLiveChannelId: () => (/^\/live\/([0-9a-f]{32})/.exec(ctx.path) || [])[1] || "",
  };
  vm.createContext(ctx);
  vm.runInContext(
    `${content.slice(from, to)}
    this.updateLiveStall = updateLiveStall;
    this.isNewBroadcastAfterStall = isNewBroadcastAfterStall;
    this.parseChzzkOpenDate = parseChzzkOpenDate;
    this.getStall = () => autoReliveStall;
    this.setBase = (v) => { autoReliveBaseOpen = v; };`,
    ctx,
  );
  return ctx;
}

console.log("[멈춤 판정]");
{
  const c = makeCtx();
  const T = 1_000_000;
  ok(c.updateLiveStall(T) === false, "처음 보면 시간을 재기만 한다");
  ok(c.updateLiveStall(T + 15000) === false, "15초 멈춤은 아직 아니다");
  ok(c.updateLiveStall(T + 30000) === true, "재생 중·시간 그대로·로딩 그림 25초 넘음 → 멈춤");
  c.loading.shown = false;
  ok(c.updateLiveStall(T + 31000) === false, "로딩 그림이 없으면 멈춤이 아니다");
  c.loading.shown = true;
  c.video.currentTime = 101;
  ok(c.updateLiveStall(T + 32000) === false && c.getStall().progressAt === T + 32000, "시간이 흐르면 다시 센다");
  c.video.paused = true;
  ok(c.updateLiveStall(T + 90000) === false && c.getStall() === null, "일시정지는 멈춤이 아니다");
  c.video.paused = false;
  c.layout.mini = true;
  c.updateLiveStall(T + 100000);
  ok(c.updateLiveStall(T + 200000) === false, "광고 중(miniplayer)은 멈춤이 아니다");
  c.layout.mini = false;
  c.path = "/lives";
  ok(c.updateLiveStall(T + 300000) === false, "라이브 페이지가 아니면 보지 않는다");
}

console.log("\n[새 방송 판정]");
{
  const c = makeCtx();
  const at = (s) => c.parseChzzkOpenDate(s);
  ok(at("2026-12-07 21:03:11") === Date.UTC(2026, 11, 7, 12, 3, 11) && at("") === 0 && at("어제") === 0, "openDate 는 한국 시각으로 읽는다");
  const progressAt = at("2026-12-07 22:00:00");
  const stall = { channelId: CH, time: 100, progressAt, sawClose: false };
  const open = (openDate, extra = {}) => ({ status: "OPEN", openDate, closeDate: null, ...extra });
  ok(c.isNewBroadcastAfterStall(open("2026-12-07 22:05:00"), stall) === true, "멈춘 뒤 시작한 방송 → 새 방송");
  ok(c.isNewBroadcastAfterStall(open("2026-12-07 19:00:00"), stall) === false, "멈추기 전부터 이어진 같은 방송 → 새로고침하지 않는다");
  ok(c.isNewBroadcastAfterStall({ status: "CLOSE", openDate: "2026-12-07 19:00:00", closeDate: "2026-12-07 21:59:00" }, stall) === false, "CLOSE 면 새로고침하지 않는다");
  ok(c.isNewBroadcastAfterStall(open("2026-12-07 19:00:00"), { ...stall, sawClose: true }) === true, "멈춘 뒤 CLOSE 를 봤고 다시 OPEN → 새 방송");
  c.setBase({ channelId: CH, openDate: "2026-12-07 18:00:00" });
  ok(c.isNewBroadcastAfterStall(open("2026-12-07 19:00:00"), stall) === true, "이 페이지가 처음 본 방송과 openDate 가 다르면 새 방송(멈춤을 늦게 알아챈 경우)");
  c.setBase({ channelId: CH, openDate: "2026-12-07 19:00:00" });
  ok(c.isNewBroadcastAfterStall(open("2026-12-07 19:00:00"), stall) === false, "처음 본 방송과 같으면 새로고침하지 않는다");
}

console.log("\n[연결]");
{
  const poll = content.slice(content.indexOf("  async function autoRelivePoll()"), content.indexOf("  // 숨겨져 있던 탭이 다시 보이면"));
  ok(/const stalled = !endScreen && updateLiveStall\(\)/.test(poll) && /isNewBroadcastAfterStall\(c, autoReliveStall\)/.test(poll), "뱅온 감시가 종료 화면과 멈춘 플레이어를 모두 본다");
  ok(/stall\.sawClose = true/.test(poll), "멈춘 동안 CLOSE 를 보면 기억한다");
  ok(/autoReliveBaseOpen = \{ channelId, openDate/.test(content), "처음 받은 live-status 로 이 페이지의 방송을 기억한다");
}

console.log(fails ? `\n${fails} FAIL` : "\nALL PASS");
process.exit(fails ? 1 : 0);

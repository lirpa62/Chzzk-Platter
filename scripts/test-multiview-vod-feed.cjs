// 멀티뷰 다시보기 채팅 재생 위치 나누기: 영상 칸마다 '보내 달라'는 한 번만, 받은 위치는 그 다시보기를 보는 칸 모두에.
// multiviewWatch.js 의 postVodFeed·syncVodFeed·routeVodPlayback 을 떼어 vm 으로 돌린다.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const src = fs.readFileSync(path.join(__dirname, "..", "src/multiviewWatch.js"), "utf8");
const pick = (name) => {
  const start = src.indexOf(`  function ${name}(`);
  if (start < 0) throw new Error(`${name} 없음`);
  const end = src.indexOf("\n  }\n", start);
  return src.slice(start, end + 4);
};
let fails = 0;
const ok = (cond, label) => {
  console.log(`  ${cond ? "PASS" : "FAIL"} ${label}`);
  if (!cond) fails += 1;
};

const posts = [];
const ctx = {
  MULTIVIEW_MESSAGE: "mv",
  FRAME_TOKEN_FIELD: {},
  CHZZK_ORIGIN: "https://chzzk.naver.com",
  status: new Map(),
  cells: new Map(),
};
ctx.currentStatus = (id) => ctx.status.get(id) || "";
for (const id of ["video:1", "video:2"]) {
  ctx.cells.set(id, { querySelector: () => ({ contentWindow: { postMessage: (msg) => posts.push(msg) } }) });
  ctx.status.set(id, "ready");
}
vm.createContext(ctx);
vm.runInContext(`const vodPanes = new Set(); let vodFeedGeneration = 0; const vodFeedSent = new Map();
${pick("postVodFeed")}
${pick("syncVodFeed")}
${pick("routeVodPlayback")}
this.vodPanes = vodPanes; this.sent = vodFeedSent; this.sync = syncVodFeed; this.route = routeVodPlayback;`, ctx);

const pane = (name) => {
  const p = { source: "", got: [], sourceId: () => p.source, updatePlayback: (id, data) => { if (id === p.source) p.got.push(data.currentTime); } };
  ctx.vodPanes.add(p);
  return p;
};
const a = pane("채팅 1");
const b = pane("채팅 2");

a.source = "video:1";
ctx.sync("video:1");
ok(posts.length === 1 && posts[0].enabled === true && posts[0].chatGeneration === 1, "첫 칸이 보면 영상 칸에 보내 달라고 건다");
b.source = "video:1";
ctx.sync("video:1");
ok(posts.length === 1, "같은 다시보기를 다른 칸이 봐도 다시 걸지 않는다");
ctx.route("video:1", { chatGeneration: 1, currentTime: 12 });
ok(a.got.join() === "12" && b.got.join() === "12", "받은 재생 위치를 두 칸 모두에 준다");
ctx.route("video:1", { chatGeneration: 0, currentTime: 13 });
ok(a.got.length === 1, "지난 세대 위치는 버린다");

b.source = "";
ctx.sync("video:1");
ok(posts.length === 1 && ctx.sent.get("video:1") === 1, "한 칸이 그만 봐도 다른 칸이 보면 끄지 않는다");
a.source = "";
ctx.sync("video:1");
ok(posts.length === 2 && posts[1].enabled === false && !ctx.sent.has("video:1"), "아무도 안 보면 그만 보내라고 한다");

a.source = "video:2";
ctx.status.set("video:2", "loading");
ctx.sync("video:2");
ok(posts.length === 2, "영상 칸이 준비 전이면 걸지 않는다");
ctx.status.set("video:2", "ready");
ctx.sync("video:2", { force: true });
ok(posts.length === 3 && posts[2].enabled === true && posts[2].chatGeneration > posts[1].chatGeneration, "준비되면(또는 다시 시도) 새 세대로 건다");
ctx.sync("video:2", { force: true });
ok(posts.length === 4 && posts[3].chatGeneration > posts[2].chatGeneration, "세대 번호는 늘기만 한다");

console.log(fails ? `\n${fails} FAIL` : "\nALL PASS");
process.exit(fails ? 1 : 0);

// 리더보드 처음 자리가 맨 위 메뉴로 바뀔 때(background.js keepLeaderboardHiddenOnce):
// '서비스 바로가기'를 숨겨 리더보드도 보지 않던 이용자에게 업데이트 뒤 다시 나타나지 않게 한다.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const bg = fs.readFileSync(path.join(__dirname, "..", "src/background.js"), "utf8");
assert.match(bg, /await keepLeaderboardHiddenOnce\(details\.reason\);/);
const block = bg.match(/const LEADERBOARD_POSITION_KEY = [\s\S]*?\nasync function keepLeaderboardHiddenOnce\(reason\) \{[\s\S]*?\n\}\n/)[0];
const KEY = "cheeseSidebarLeaderboardPosition";
async function run(store, reason) {
  const chrome = { storage: { local: { get: async () => ({ ...store }), set: async (value) => Object.assign(store, value) } } };
  const ctx = vm.createContext({ chrome });
  vm.runInContext(`${block}\nthis.fn = keepLeaderboardHiddenOnce;`, ctx);
  await ctx.fn(reason);
  return store[KEY];
}
(async () => {
  const hidden = { cheeseFeatureHidden: { sbServices: true } };
  assert.equal(await run({ ...hidden }, "update"), "services", "서비스 바로가기를 숨겼으면 리더보드도 계속 보이지 않는다");
  assert.equal(await run({ cheeseFeatureHidden: { sbServices: false } }, "update"), undefined, "숨기지 않았으면 새 기본값을 따른다");
  assert.equal(await run({}, "update"), undefined);
  assert.equal(await run({ ...hidden, [KEY]: "top" }, "update"), "top", "직접 고른 위치는 그대로 둔다");
  assert.equal(await run({ ...hidden }, "install"), undefined, "새로 설치한 것은 손대지 않는다");
  const store = {};
  await run(store, "update");
  store.cheeseFeatureHidden = { sbServices: true };
  assert.equal(await run(store, "update"), undefined, "한 번만 한다(나중에 숨긴 이용자의 맨 위 메뉴 리더보드는 남는다)");
  console.log("ok");
})();

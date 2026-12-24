// 기본 봇 목록(방장·매니저 채팅·채팅 하이라이트·배지 채팅 모아보기 공용): 두 곳의 기본값이 같고, 새로 넣은 봇은
// 업데이트 때 한 번만 이미 저장된 목록에 더한다(목록을 고친 이용자에게도 들어가게). 공백만 다른 이름이 있거나
// 저장값이 없으면 건드리지 않는다.
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const listOf = (source, re) => JSON.parse(`[${source.match(re)[1].replace(/,\s*$/, "")}]`);
const storeList = listOf(read("src/chatRecapStore.js"), /const DEFAULT_VOD_ROLE_CHAT_BOTS = Object\.freeze\(\[([\s\S]*?)\]\);/);
const settingsList = listOf(read("src/settings.js"), /const DEFAULT_ROLE_BOTS = \[([\s\S]*?)\];/);
assert.deepEqual(settingsList, storeList, "설정 화면과 content 쪽 기본 봇 목록이 같다");
for (const name of ["아티 봇", "잼쿠봇", "프젝아봇"]) assert.ok(storeList.includes(name), `기본 봇 목록에 '${name}'`);

const background = read("src/background.js");
const block = background.match(/const ROLE_BOTS_ADDED_KEY = [\s\S]*?\nasync function addDefaultRoleBotsOnce\(\) \{[\s\S]*?\n\}\n/)[0];
assert.match(background, /await addDefaultRoleBotsOnce\(\);/, "설치·업데이트 때 부른다");

async function run(initial) {
  const store = { ...initial };
  const ctx = {
    chrome: { storage: { local: {
      get: async (keys) => Object.fromEntries([].concat(keys).filter((k) => k in store).map((k) => [k, store[k]])),
      set: async (obj) => Object.assign(store, JSON.parse(JSON.stringify(obj))),
    } } },
  };
  vm.createContext(ctx);
  vm.runInContext(`${block}\nthis.run = addDefaultRoleBotsOnce;`, ctx);
  await ctx.run();
  return store;
}

(async () => {
  let store = await run({ cheeseVodRoleChatBots: ["빵떡", "내봇"] });
  assert.deepEqual(store.cheeseVodRoleChatBots, ["빵떡", "내봇", "아티 봇", "잼쿠봇", "프젝아봇"], "고친 목록 끝에 더한다");
  assert.deepEqual(store.cheeseVodRoleChatBotsAdded, ["아티 봇", "잼쿠봇", "프젝아봇"], "더했다고 기록한다");

  store = await run({ cheeseVodRoleChatBots: ["빵떡"], cheeseVodRoleChatBotsAdded: ["아티 봇", "잼쿠봇", "프젝아봇"] });
  assert.deepEqual(store.cheeseVodRoleChatBots, ["빵떡"], "한 번 더한 뒤(직접 지웠어도) 다시 넣지 않는다");

  store = await run({ cheeseVodRoleChatBots: ["빵떡"], cheeseVodRoleChatBotsAdded: ["아티 봇"] });
  assert.deepEqual(store.cheeseVodRoleChatBots, ["빵떡", "잼쿠봇", "프젝아봇"], "예전에 더한 봇(지웠을 수 있음)은 두고 새 봇만 더한다");

  store = await run({ cheeseVodRoleChatBots: ["아티봇", "잼쿠 봇", "프젝아 봇"] });
  assert.deepEqual(store.cheeseVodRoleChatBots, ["아티봇", "잼쿠 봇", "프젝아 봇"], "공백만 다른 이름이 있으면 더하지 않는다");

  store = await run({});
  assert.equal(store.cheeseVodRoleChatBots, undefined, "저장값이 없으면(기본 목록을 쓰는 중) 손대지 않는다");

  store = await run({ cheeseVodRoleChatBots: [] });
  assert.deepEqual(store.cheeseVodRoleChatBots, ["아티 봇", "잼쿠봇", "프젝아봇"], "전부 지운 목록에도 새 봇은 한 번 더한다");
  console.log("전부 통과");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

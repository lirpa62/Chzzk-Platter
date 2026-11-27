// '실시간 따라잡기 버튼 표시'는 2026-11-28 부터 기본 켬이다.
// - content.js FEATURE_DEFAULT_TRUE·settings.js 기본 숨김 목록·background 새 설치 숨김 목록에서 뺐다.
// - 예전 기본(숨김)이 저장된 기존 이용자는 업데이트 때 한 번 켠다(showLiveSyncButtonOnce). 설정에서 직접
//   바꾼 기록(cheeseFeatureUserSet.liveSync)이 있으면 그대로 둔다.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const bg = read("src/background.js");
const content = read("src/content.js");
const settings = read("src/settings.js");

const listOf = (src, start) => {
  const at = src.indexOf(start);
  assert.ok(at >= 0, start);
  return src.slice(at, src.indexOf("]);", at) + 2);
};
const contentDefault = listOf(content, "const FEATURE_DEFAULT_TRUE = new Set([");
assert.ok(!/"liveSync"/.test(contentDefault) && /"liveRewind"/.test(contentDefault), "content.js: 따라잡기는 기본 표시, 되감기는 기본 숨김");
const settingsAt = settings.indexOf('"inboxLiveChange",\n    // 아래도 기본 숨김');
assert.ok(settingsAt >= 0, "settings.js 기본 숨김 목록");
const settingsDefault = settings.slice(settingsAt, settings.indexOf("]);", settingsAt));
assert.ok(!/"liveSync"/.test(settingsDefault) && /"liveRewind"/.test(settingsDefault), "settings.js 도 같다");
const migration = bg.slice(bg.indexOf("const DEFAULT_HIDDEN_MIGRATION_KEYS = ["), bg.indexOf("];", bg.indexOf("const DEFAULT_HIDDEN_MIGRATION_KEYS = [")));
assert.ok(!/"liveSync"/.test(migration) && /"liveRewind"/.test(migration), "새 설치에 따라잡기 숨김을 써 넣지 않는다");

const at = bg.indexOf("async function showLiveSyncButtonOnce(reason) {");
assert.ok(at >= 0, "showLiveSyncButtonOnce");
const fnText = bg.slice(at, bg.indexOf("\n}\n", at) + 3);
const run = async (reason, stored) => {
  const store = JSON.parse(JSON.stringify(stored));
  const c = {
    FEATURE_HIDDEN_STORAGE_KEY: "cheeseFeatureHidden",
    LIVE_SYNC_BUTTON_SHOWN_ONCE_KEY: "cheeseLiveSyncButtonShownOnce",
    chrome: { storage: { local: {
      get: async (keys) => Object.fromEntries(keys.filter((k) => k in store).map((k) => [k, store[k]])),
      set: async (o) => Object.assign(store, o),
    } } },
  };
  vm.createContext(c);
  vm.runInContext(`${fnText}\nthis.fn = showLiveSyncButtonOnce;`, c);
  await c.fn(reason);
  return store;
};

(async () => {
  let st = await run("update", { cheeseFeatureHidden: { liveSync: true, liveRewind: true } });
  assert.ok(st.cheeseFeatureHidden.liveSync === false && st.cheeseFeatureHidden.liveRewind === true &&
    st.cheeseLiveSyncButtonShownOnce === true, "업데이트: 숨김이 저장돼 있어도 한 번 켠다(되감기는 그대로)");
  st = await run("update", { cheeseFeatureHidden: { liveSync: true }, cheeseLiveSyncButtonShownOnce: true });
  assert.ok(st.cheeseFeatureHidden.liveSync === true, "한 번만 한다(그 뒤 끈 것은 유지)");
  st = await run("update", { cheeseFeatureHidden: { liveSync: true }, cheeseFeatureUserSet: { liveSync: true } });
  assert.ok(st.cheeseFeatureHidden.liveSync === true, "설정에서 직접 바꾼 기록이 있으면 존중");
  st = await run("install", {});
  assert.ok(!st.cheeseFeatureHidden && st.cheeseLiveSyncButtonShownOnce === true, "새 설치는 기록만(기본이 표시)");
  // 예전 '한 번 숨김'(hideLiveSeekButtonsOnce) 뒤에 돈다(같은 업데이트에서 둘 다 처음이면 켜진 채로 끝난다).
  assert.ok(bg.indexOf("await hideLiveSeekButtonsOnce(details.reason);") < bg.indexOf("await showLiveSyncButtonOnce(details.reason);"),
    "숨김 이전 처리 뒤에 켠다");
  console.log("전부 통과");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

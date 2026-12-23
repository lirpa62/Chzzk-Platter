// 새 소식 토스트 '커뮤니티 새 글 (치즈 플래터)' 제거: 이것만 쓰던 이용자는 업데이트 때 치지직 알림 쪽 스위치를 켠다.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const source = read("src/background.js");
const code = source.match(/async function moveCommunityToastToPost\(reason\) \{[\s\S]*?\n\}\n/)[0];
assert.ok(source.includes("await moveCommunityToastToPost(details.reason)"), "업데이트 때 부른다");
assert.ok(!/data-news-toast-type="community"/.test(read("settings.html")), "설정에서 스위치를 없앴다");

async function move(store, reason = "update") {
  const ctx = { chrome: { storage: { local: { get: async () => structuredClone(store), set: async (value) => Object.assign(store, structuredClone(value)) } } } };
  vm.runInNewContext(`const FEATURE_HIDDEN_STORAGE_KEY = "cheeseFeatureHidden";${code}globalThis.run = moveCommunityToastToPost;`, Object.assign(ctx, { globalThis: ctx }));
  await ctx.run(reason);
  return store.cheeseNewsToast;
}
const tab = (hidden) => ({ inboxCommunityNews: hidden });
(async () => {
  assert.deepEqual(await move({ cheeseNewsToast: { enabled: true, community: true, post: false }, cheeseFeatureHidden: tab(false) }), { enabled: true, post: true }, "이것만 쓰던 이용자는 옮긴다");
  assert.deepEqual(await move({ cheeseNewsToast: { community: true, post: false }, cheeseFeatureHidden: tab(true) }), { post: false }, "커뮤니티 소식 탭을 끈 이용자(동작한 적 없음)는 켜지 않는다");
  assert.deepEqual(await move({ cheeseNewsToast: { community: true, post: false } }), { post: false }, "탭을 켠 적이 없어도 켜지 않는다");
  assert.deepEqual(await move({ cheeseNewsToast: { community: false, post: false }, cheeseFeatureHidden: tab(false) }), { post: false }, "둘 다 끈 이용자는 그대로");
  const store = { cheeseNewsToast: { post: false }, cheeseFeatureHidden: tab(false) };
  assert.deepEqual(await move(store), { post: false }, "옮긴 뒤 다시 끈 값은 다음 업데이트에서 켜지 않는다");
  assert.equal(await move({}), undefined, "설정이 없으면 아무것도 쓰지 않는다");
  assert.equal((await move({ cheeseNewsToast: { community: true, post: false }, cheeseFeatureHidden: tab(false) }, "install")).post, false, "새 설치에서는 하지 않는다");
  console.log("모두 통과");
})();

// 새 소식 토스트 '커뮤니티 새 글 (치즈 플래터)' 제거: 이것만 쓰던 이용자는 업데이트 때 치지직 알림 쪽 스위치를 켠다.
// 수신함 '커뮤니티 소식' 탭 제거: 옮기기가 옛 탭 스위치를 읽으므로, 남은 저장값은 반드시 그 뒤에 지운다.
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

  // ── 남은 저장값 정리: 실제 업데이트 처리(onInstalled)의 그 부분을 그대로 돌린다 ──
  const at = source.indexOf("const REMOVED_INBOX_COMMUNITY_KEYS = [");
  const cleanup = source.slice(at, source.indexOf("\n}\n", at) + 3);
  const block = source.match(/  try \{\n    await moveCommunityToastToPost\(details\.reason\);[\s\S]*?\n  \}\n/)[0];
  assert.ok(block.indexOf("moveCommunityToastToPost(") < block.indexOf("removeInboxCommunityLeftovers("), "옮긴 뒤에 지운다");
  async function update(store, { reason = "update", failSet = 0 } = {}) {
    let sets = 0;
    const writes = [];
    const local = {
      get: async (keys) => structuredClone(Object.fromEntries([].concat(keys).filter((key) => key in store).map((key) => [key, store[key]]))),
      set: async (value) => {
        sets += 1;
        if (sets <= failSet) throw new Error("저장 실패");
        writes.push(Object.keys(value));
        Object.assign(store, structuredClone(value));
      },
      remove: async (keys) => { for (const key of [].concat(keys)) delete store[key]; },
    };
    const ctx = { chrome: { storage: { local } }, console: { warn() {} } };
    vm.runInNewContext(`const FEATURE_HIDDEN_STORAGE_KEY = "cheeseFeatureHidden";${code}${cleanup}
      globalThis.run = async (details) => { ${block} };`, Object.assign(ctx, { globalThis: ctx }));
    await ctx.run({ reason });
    return writes;
  }
  const old = () => ({
    cheeseNewsToast: { enabled: true, community: true, post: false },
    cheeseFeatureHidden: { inboxCommunityNews: false, inboxCommunityNewsDot: true, loungeNews: false, inboxPostExpand: true },
    cheeseFeatureUserSet: { inboxCommunityNews: true, liveSync: true },
    cheeseInboxCommunityCache: { items: [1] }, cheeseInboxCommunityReadMap: { a: "1" },
    cheeseInboxCommunityOpenNewTab: true, cheeseInboxCommunityRefreshMin: 5,
    cheeseLoungeRefreshMin: 30, cheeseLoungeRead: { 1: 2 },
  });
  const cleaned = {
    cheeseNewsToast: { enabled: true, post: true },
    cheeseFeatureHidden: { loungeNews: false, inboxPostExpand: true },
    cheeseFeatureUserSet: { liveSync: true },
    cheeseLoungeRefreshMin: 30, cheeseLoungeRead: { 1: 2 },
  };
  const skipped = old();
  await update(skipped);
  assert.deepEqual(skipped, cleaned, "여러 버전을 건너뛴 업데이트: 토스트 스위치를 먼저 옮기고 옛 값만 지운다(라운지·다른 스위치는 그대로)");
  assert.deepEqual(await update(skipped), [], "다음 업데이트에서는 아무것도 쓰지 않는다");
  assert.deepEqual(skipped, cleaned, "다음 업데이트에서도 그대로");
  const moved = old();
  moved.cheeseNewsToast = { enabled: true, post: false };
  await update(moved);
  assert.deepEqual(moved.cheeseNewsToast, { enabled: true, post: false }, "앞선 버전에서 이미 옮긴 이용자: 다시 끈 토스트는 켜지 않는다");
  assert.deepEqual(moved.cheeseFeatureHidden, cleaned.cheeseFeatureHidden, "이미 옮긴 이용자도 옛 값을 지운다");
  const failed = old();
  await update(failed, { failSet: 1 });
  assert.deepEqual(failed, old(), "옮기지 못했으면 옛 값을 남긴다");
  await update(failed);
  assert.deepEqual(failed, cleaned, "다음 업데이트에서 다시 옮기고 지운다");
  const fresh = old();
  await update(fresh, { reason: "install" });
  assert.deepEqual(fresh, old(), "새 설치에서는 하지 않는다");
  const empty = {};
  await update(empty);
  assert.deepEqual(empty, {}, "저장값이 없으면 아무것도 만들지 않는다");

  // ── 옛 설정 파일·백업 ──
  const settings = read("src/settings.js");
  const pick = (from, to) => settings.slice(settings.indexOf(from), settings.indexOf(to, settings.indexOf(from)));
  const storageKeys = pick("const SETTINGS_STORAGE_KEYS = [", "\n  ];");
  const fullData = pick("const SETTINGS_FULL_DATA_KEYS = new Set([", "\n  ]);");
  for (const key of ["Cache", "ReadMap", "OpenNewTab", "RefreshMin"]) {
    assert.ok(!`${storageKeys}${fullData}`.includes(`cheeseInboxCommunity${key}`), `내보내기·불러오기에서 뺐다(${key})`);
  }
  const flagsSet = settings.match(/const REMOVED_FEATURE_FLAGS = new Set\([^\n]+\n/)[0];
  const fromKey = (key) => { const i = settings.indexOf(`    if (key === "${key}") {`); return settings.slice(i, settings.indexOf("\n    }\n", i) + 6); };
  const box = { cloneSafeTransferValue: (value) => structuredClone(value) };
  vm.runInNewContext(`${flagsSet}globalThis.read = (key, value) => { ${fromKey("cheeseFeatureUserSet")}${fromKey("cheeseFeatureHidden")} };`, Object.assign(box, { globalThis: box }));
  const plain = (value) => JSON.parse(JSON.stringify(value));
  assert.deepEqual(plain(box.read("cheeseFeatureHidden", old().cheeseFeatureHidden)), cleaned.cheeseFeatureHidden, "불러온 스위치에서 옛 값만 뺀다");
  assert.deepEqual(plain(box.read("cheeseFeatureUserSet", old().cheeseFeatureUserSet)), cleaned.cheeseFeatureUserSet, "직접 바꾼 기록에서도 뺀다");
  assert.equal(box.read("cheeseFeatureHidden", null), null, "값이 없는 파일도 오류가 없다");
  console.log("모두 통과");
})();

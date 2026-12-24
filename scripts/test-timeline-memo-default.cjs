// 타임라인 메모 기본값(2026-12-24 부터 끔). 메모를 남긴 적이 있는 이용자는 스위치를 만진 적이 없어도 업데이트 때 켬으로 적어
// 버튼이 사라지지 않는다. 직접 켜거나 끈 값은 그대로 둔다.
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const bg = read("src/background.js"), content = read("src/content.js"), settings = read("src/settings.js"), html = read("settings.html");
assert.match(content, /let memoButtonOn = false;/);
assert.match(content, /memoButtonOn = data\?\.\[MEMO_ENABLED_KEY\] === true;/);
assert.match(content, /memoButtonOn = changes\[MEMO_ENABLED_KEY\]\.newValue === true;/);
assert.match(settings, /on = d\?\.\[TIMELINE_MEMO_KEY\] === true;/);
assert.match(bg, /await keepTimelineMemoOnce\(details\.reason\);/);
const row = html.slice(html.indexOf('data-new-feature="timeline-memo"'), html.indexOf("data-timeline-memo />"));
assert.ok(row.length > 0 && !/기본\s*(켬|켜짐|끔|꺼짐)/.test(row), "설명에 기본값을 적지 않는다");

const block = bg.match(/const TIMELINE_MEMO_ON_KEY = [\s\S]*?\nasync function keepTimelineMemoOnce\(reason\) \{[\s\S]*?\n\}\n/)[0];
async function run(reason, initial) {
  const store = structuredClone(initial);
  const ctx = { chrome: { storage: { local: {
    get: async (keys) => Object.fromEntries(keys.filter((k) => k in store).map((k) => [k, store[k]])),
    set: async (o) => Object.assign(store, o),
  } } } };
  vm.createContext(ctx);
  vm.runInContext(`${block}\nthis.fn = keepTimelineMemoOnce;`, ctx);
  await ctx.fn(reason);
  return store;
}
const ON = "cheeseTimelineMemoOn", V1 = "cheeseTimelineMemoV1", TRASH = "cheeseTimelineMemoTrash", ONCE = "cheeseTimelineMemoDefaultOffApplied";
const used = [{ items: [] }, { items: [{ sec: 1, text: "가상 메모" }] }];
(async () => {
  let s = await run("update", { [V1]: used });
  assert.ok(s[ON] === true && s[ONCE] === true, "메모가 있으면 켠 채로 둔다");
  s = await run("update", { [TRASH]: [{ id: "t" }] });
  assert.equal(s[ON], true, "지운 메모만 남아 있어도 쓴 것으로 본다");
  s = await run("update", {});
  assert.ok(s[ON] === undefined && s[ONCE] === true, "쓴 적이 없으면 꺼진다");
  s = await run("update", { [V1]: [{ items: [] }] });
  assert.equal(s[ON], undefined, "창만 열어 본 것은 쓴 것이 아니다");
  s = await run("update", { [V1]: used, [ON]: false });
  assert.equal(s[ON], false, "직접 끈 값은 그대로");
  s = await run("update", { [ON]: true });
  assert.equal(s[ON], true, "직접 켠 값은 메모가 없어도 그대로");
  s = await run("update", { [V1]: used, [ONCE]: true });
  assert.equal(s[ON], undefined, "한 번만 한다");
  s = await run("install", {});
  assert.ok(s[ON] === undefined && s[ONCE] === true, "새 설치는 꺼진 채 시작한다");

  // 기본 켬이던 때의 백업(켬이 적혀 있지 않음)을 불러오면 메모가 있을 때 켠다.
  const cond = settings.match(/if \(\n\s*typeof imported\.cheeseTimelineMemoOn[\s\S]*?imported\.cheeseTimelineMemoOn = true;\n\s*\}/)[0];
  const load = async (imported, now = {}) => {
    const ctx = { imported, chrome: { storage: { local: { get: async () => now } } } };
    await vm.runInNewContext(`(async () => { ${cond} })()`, ctx);
    return imported[ON];
  };
  assert.equal(await load({ [V1]: used }), true);
  assert.equal(await load({ [V1]: [{ items: [] }] }), undefined);
  assert.equal(await load({ [V1]: used, [ON]: false }), false, "백업에 적힌 값이 이긴다");
  assert.equal(await load({ [V1]: used }, { [ON]: false }), undefined, "지금 직접 끈 값도 그대로");
  console.log("전부 통과");
})().catch((e) => { console.error(e); process.exit(1); });

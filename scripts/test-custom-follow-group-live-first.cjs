// 전용 팔로잉 그룹 '방송 중 채널 우선': 채널 순서를 직접 편집한 그룹(manualOrder)에도 적용한다.
// 예전에는 직접 정렬 그룹을 통째로 빼서, 순서를 한 번 편집한 그룹은 설정을 켜도 방송 중 채널이
// 위로 모이지 않았다. 직접 정한 순서는 방송 중·오프라인 각 묶음 안에서 유지하고, 그 그룹을 순서
// 편집하는 동안에는 직접 정한 순서 그대로 보인다(편집 저장이 화면 순서를 읽는다).
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const content = fs.readFileSync(path.join(__dirname, "..", "src", "content.js"), "utf8");
const fnSrc = (name) => {
  const at = content.indexOf(`\n  function ${name}(`);
  assert.ok(at >= 0, name);
  return content.slice(at, content.indexOf("\n  }\n", at) + 4);
};
const exprAt = content.indexOf("        const allItems = group.manualOrder");
assert.ok(exprAt >= 0, "그룹 채널 순서 식");
const expr = content.slice(exprAt, content.indexOf(";", exprAt) + 1);

function order({ manual, liveFirst, sorting = "" }) {
  const items = [
    { channelId: "a", live: false },
    { channelId: "b", live: true },
    { channelId: "c", live: false },
    { channelId: "d", live: true },
  ];
  const ctx = {
    group: { key: "custom:g1", manualOrder: manual, items },
    customFollowGroupSortKey: sorting,
    featureFlags: { sbFollowGroupLiveFirst: liveFirst },
    // 자동 정렬 그룹은 이 시험의 대상이 아니다(이름순으로 둔다).
    sortCustomFollowGroupAutoItems: (list) => ctx.prioritizeLiveCustomFollowItems(
      list.slice().sort((x, y) => x.channelId.localeCompare(y.channelId)), liveFirst),
  };
  vm.createContext(ctx);
  vm.runInContext(`${fnSrc("prioritizeLiveCustomFollowItems")}\nthis.prioritizeLiveCustomFollowItems = prioritizeLiveCustomFollowItems;\n${expr}\nthis.out = allItems.map((i) => i.channelId).join("");`, ctx);
  return ctx.out;
}

assert.equal(order({ manual: true, liveFirst: true }), "bdac", "직접 정렬 그룹도 방송 중 채널을 위에 모은다(묶음 안 순서는 그대로)");
assert.equal(order({ manual: true, liveFirst: false }), "abcd", "설정을 끄면 직접 정한 순서 그대로");
assert.equal(order({ manual: true, liveFirst: true, sorting: "custom:g1" }), "abcd", "그 그룹을 순서 편집하는 동안에는 직접 정한 순서 그대로");
assert.equal(order({ manual: true, liveFirst: true, sorting: "custom:other" }), "bdac", "다른 그룹을 편집 중이면 그대로 적용");
assert.equal(order({ manual: false, liveFirst: true }), "bdac", "자동 정렬 그룹은 예전과 같다");

assert.ok(/featureFlags\.sbFollowGroupLiveFirst\s*\? "사이드바: 이 순서로, 방송 중 채널 먼저"/.test(content),
  "그룹 편집 창도 방송 중 채널이 먼저 온다고 알린다");
console.log("전부 통과");

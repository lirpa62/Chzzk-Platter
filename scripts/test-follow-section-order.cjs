// 전용 팔로잉 구역 차례와 채널 나누기(팔로잉 라이브 탭·멀티뷰 공용).
const assert = require("node:assert/strict");
const { arrange } = require("../src/followSectionOrder.js");

const base = () => ({
  liveIds: ["a", "b", "c", "d", "e", "f"],
  favorites: { key: "fav", ids: ["a"] },
  groups: [
    { key: "custom:g", ids: ["b"] },
    { key: "auto:subscription", ids: ["c"] },
    { key: "tag:x", ids: ["d"] },
  ],
  affinity: { key: "affinity", ids: ["e"] },
  rest: { key: "rest" },
});
const keys = (input) => arrange(input).map((section) => section.key);

assert.deepEqual(keys(base()), ["fav", "custom:g", "auto:subscription", "tag:x", "affinity", "rest"], "기본: 즐겨찾기 → 그룹 → 구독 → 태그 → 친밀도 → 나머지");
assert.deepEqual(keys({ ...base(), placement: "없는값" }), ["fav", "custom:g", "auto:subscription", "tag:x", "affinity", "rest"], "모르는 배치는 기본 차례");
assert.deepEqual(keys({ ...base(), placement: "groups-first" }), ["custom:g", "auto:subscription", "tag:x", "fav", "affinity", "rest"], "그룹 먼저");
assert.deepEqual(keys({ ...base(), placement: "following-first-favorites" }), ["affinity", "rest", "fav", "custom:g", "auto:subscription", "tag:x"], "나머지 먼저 보이는 배치");
assert.deepEqual(keys({ ...base(), groupOrder: ["tag:x", "custom:g"] }), ["fav", "tag:x", "custom:g", "auto:subscription", "affinity", "rest"], "저장된 그룹 순서, 없는 그룹은 뒤에");
assert.deepEqual(keys({ ...base(), groups: [{ key: "group:g", orderKey: "custom:g", ids: ["b"] }, { key: "group:h", orderKey: "custom:h", ids: ["c"] }], groupOrder: ["h", "g"] }).slice(1, 3), ["group:h", "group:g"], "접두사 없는 예전 저장값");

// 친밀도 자리: 저장값이 있을 때만 쓴다.
assert.deepEqual(keys({ ...base(), affinityIndex: undefined }), ["fav", "custom:g", "auto:subscription", "tag:x", "affinity", "rest"], "저장값이 없으면 나머지 바로 앞");
assert.deepEqual(keys({ ...base(), affinityIndex: 0 }), ["affinity", "fav", "custom:g", "auto:subscription", "tag:x", "rest"], "맨 위로 옮길 수 있다");
assert.deepEqual(keys({ ...base(), affinityIndex: 1 }), ["fav", "affinity", "custom:g", "auto:subscription", "tag:x", "rest"], "가운데로 옮길 수 있다");
assert.deepEqual(keys({ ...base(), affinityIndex: 3 }), ["fav", "custom:g", "auto:subscription", "tag:x", "rest", "affinity"], "팔로잉 아래로 옮길 수 있다");
assert.deepEqual(keys({ ...base(), affinityIndex: 9 }).at(-1), "affinity", "넘치는 값은 맨 아래");
assert.deepEqual(keys({ ...base(), affinityIndex: "x" }).at(-2), "affinity", "잘못된 값은 저장값 없음과 같다");
assert.deepEqual(keys({ ...base(), placement: "groups-first", affinityIndex: 1 }).slice(0, 4), ["custom:g", "auto:subscription", "tag:x", "affinity"], "배치와 함께 쓴다");
// 친밀도를 위에 두면 보이는 차례대로 먼저 채운다. 아래에 두면 앞 구역이 먼저 가져간다.
const affinityTop = arrange({ liveIds: ["a", "b"], favorites: { key: "fav", ids: ["a", "b"] }, affinity: { key: "affinity", ids: ["a"] }, affinityIndex: 0, rest: { key: "rest" } });
assert.deepEqual(affinityTop.map((s) => [s.key, s.ids]), [["affinity", ["a"]], ["fav", ["b"]]], "위에 있는 친밀도가 먼저");
const affinityLow = arrange({ liveIds: ["a", "b"], favorites: { key: "fav", ids: ["a"] }, affinity: { key: "affinity", ids: ["a", "b"] }, affinityIndex: 3, rest: { key: "rest" } });
assert.deepEqual(affinityLow.map((s) => [s.key, s.ids]), [["fav", ["a"]], ["affinity", ["b"]]], "아래에 있는 친밀도는 남은 채널로");
const restBeforeAffinity = arrange({ liveIds: ["a", "b"], affinity: { key: "affinity", ids: ["a"] }, affinityIndex: 3, rest: { key: "rest" } });
assert.deepEqual(restBeforeAffinity.map((s) => [s.key, s.ids]), [["rest", ["b"]], ["affinity", ["a"]]], "나머지가 위에 있어도 친밀도 채널을 빼앗지 않는다");

// 한 채널은 첫 구역에만 나온다.
const dup = arrange({ ...base(), favorites: { key: "fav", ids: ["a", "b"] }, groups: [{ key: "custom:g", ids: ["b", "c"] }] });
assert.deepEqual(dup.find((s) => s.key === "custom:g").ids, ["c"], "앞 구역에 든 채널은 뺀다");
// 나머지를 먼저 보여도 다른 구역 채널을 빼앗지 않는다.
const restFirst = arrange({ ...base(), placement: "following-first-groups" });
assert.deepEqual(restFirst.find((s) => s.key === "rest").ids, ["f"], "나머지는 남은 채널만");
// 앞 구역이 가져간 뒤 남은 채널로 친밀도를 채운다.
const limited = arrange({ liveIds: ["a", "b", "c", "d"], favorites: { key: "fav", ids: ["a"] }, affinity: { key: "affinity", limit: 2, ids: ["z", "a", "b", "c", "d"] }, rest: { key: "rest" } });
assert.deepEqual(limited.find((s) => s.key === "affinity").ids, ["b", "c"], "라이브·남은 채널로 추린 뒤 자른다");
assert.deepEqual(limited.find((s) => s.key === "rest").ids, ["d"], "잘린 채널은 나머지로");
// 빈 구역·없는 입력
assert.deepEqual(keys({ liveIds: ["a"], favorites: null, rest: { key: "rest" } }), ["rest"], "입력이 없어도 된다");
assert.deepEqual(keys({ liveIds: [], favorites: { key: "fav", ids: ["a"] }, rest: { key: "rest" } }), [], "라이브가 없으면 비어 있다");
assert.deepEqual(arrange({ liveIds: ["AB"], favorites: { key: "fav", ids: new Set(["ab"]) }, rest: { key: "rest" } })[0].ids, ["ab"], "대소문자·Set 을 받는다");
console.log("전부 통과");

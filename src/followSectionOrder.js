// 전용 팔로잉 구역의 차례와 채널 나누기. 팔로잉 라이브 탭과 멀티뷰 전용 팔로잉이 같은 규칙을 쓴다.
//
// 차례: 사이드바 목록 배치(cheeseFollowGroupPlacement)·친밀도 자리(cheeseFollowAffinityIndex)·그룹 순서
// (cheeseFollowGroupOrder)를 따른다. 설정한 적이 없으면 즐겨찾기 → 그룹 → 친밀도 → 나머지다.
// ⚠ 친밀도 자리는 저장값이 있을 때만 쓴다. 사이드바 기본값 0(맨 위)을 그대로 쓰면 '설정 안 함'과 '맨 위로 옮김'이 구별되지 않는다.
// 한 채널은 보이는 차례로 첫 구역에만 나온다. 나머지는 말 그대로 남은 채널이라, 앞에 보이는 배치여도 맨 마지막에 채운다.
(() => {
  const PLACEMENTS = {
    "groups-first": ["groups", "favorites", "following"],
    "favorites-first": ["favorites", "groups", "following"],
    "following-first-groups": ["following", "groups", "favorites"],
    "following-first-favorites": ["following", "favorites", "groups"],
    "groups-following-favorites": ["groups", "following", "favorites"],
    "favorites-following-groups": ["favorites", "following", "groups"],
  };
  const DEFAULT_BLOCKS = ["favorites", "groups", "following"];

  // 예전에 저장된 순서는 접두사 없는 직접 만든 그룹 id 다.
  const orderKey = (key) => (/^(?:custom|auto|tag):/.test(key) ? key : `custom:${key}`);

  function orderGroups(groups, groupOrder) {
    const rank = new Map();
    for (const key of Array.isArray(groupOrder) ? groupOrder : []) {
      const normalized = orderKey(String(key || ""));
      if (!rank.has(normalized)) rank.set(normalized, rank.size);
    }
    return groups
      .map((group, index) => ({ group, index, at: rank.get(group.orderKey || group.key) }))
      .sort((a, b) => {
        if (a.at != null && b.at != null) return a.at - b.at;
        if (a.at != null) return -1;
        if (b.at != null) return 1;
        return a.index - b.index;
      })
      .map(({ group }) => group);
  }

  // liveIds: 지금 라이브인 채널 / favorites·groups[]·affinity: { key, ids, ...표시 정보 }(없으면 비움) / rest: 표시 정보.
  // affinity.limit: 남은 채널로 추린 뒤 자를 개수. affinityIndex: 저장된 친밀도 자리(없으면 나머지 바로 앞).
  function arrange({ liveIds, favorites, groups = [], groupOrder, affinity, affinityIndex, rest, placement }) {
    const lower = (id) => String(id || "").toLowerCase();
    const remaining = new Set([...liveIds].map(lower));
    const claim = (entry) => {
      if (!entry) return null;
      const ids = [];
      for (const raw of entry.ids || []) {
        const id = lower(raw);
        if (!remaining.has(id)) continue;
        if (entry.limit && ids.length >= entry.limit) break;
        remaining.delete(id);
        ids.push(id);
      }
      return ids.length ? { ...entry, ids } : null;
    };
    const blocks = [...(PLACEMENTS[placement] || DEFAULT_BLOCKS)];
    const index = Number.isInteger(affinityIndex) && affinityIndex >= 0 ? Math.min(affinityIndex, blocks.length) : -1;
    blocks.splice(index >= 0 ? index : blocks.indexOf("following"), 0, "affinity");
    const ordered = orderGroups(groups, groupOrder);
    const claimers = {
      favorites: () => [claim(favorites)],
      groups: () => ordered.map(claim),
      affinity: () => [claim(affinity)],
    };
    // 자리를 정하지 않은 친밀도는 앞 구역이 다 가져간 뒤에 채운다. 나머지는 언제나 맨 마지막이다.
    const claimOrder = blocks.filter((block) => block !== "following" && (index >= 0 || block !== "affinity"));
    if (index < 0) claimOrder.push("affinity");
    const claimed = {};
    for (const block of claimOrder) claimed[block] = claimers[block]();
    claimed.following = [remaining.size ? { ...rest, ids: [...remaining] } : null];
    return blocks.flatMap((block) => claimed[block]).filter(Boolean);
  }

  const api = { arrange, orderGroups, PLACEMENTS };
  if (typeof module === "object" && module.exports) module.exports = api;
  else globalThis.CheeseFollowSectionOrder = api;
})();

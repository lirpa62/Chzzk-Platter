// 치즈 플래터 - 채팅 리캡 월별 다중 청크 저장소
// 기본 키는 기존 형식을 유지하고, 5,000건을 넘는 오래된 기록만 :part:N에 둔다.
(() => {
  "use strict";

  const DEFAULT_CHUNK_MAX = 5000;
  const PART_SUFFIX = ":part:";
  const VOD_TITLE_CHANGE_PREFIX = "cheeseVodTitleChangesV1:";
  const VOD_TITLE_CHANGE_MATCH_WINDOW_MS = 60 * 1000;
  const VOD_TITLE_CHANGE_MAX = 500;
  const ACCOUNT_RE = /^[0-9a-f]{32}$/i;
  const MONTH_RE = /^\d{4}-\d{2}$/;

  const normalizePartCount = (value) => {
    const count = Math.floor(Number(value?.parts) || 0);
    return Math.max(0, Math.min(10000, count));
  };

  const partKey = (baseKey, index) => `${baseKey}${PART_SUFFIX}${index}`;

  function partKeys(baseKey, count) {
    return Array.from({ length: count }, (_, index) =>
      partKey(baseKey, index + 1),
    );
  }

  function itemsOf(value) {
    return Array.isArray(value?.items) ? value.items : [];
  }

  function parseKey(key, prefix = "chatRecap:") {
    const source = String(key || "");
    if (!source.startsWith(prefix)) return null;
    const match = source
      .slice(prefix.length)
      .match(/^([0-9a-f]{32}):([0-9a-f]{32}):(\d{4}-\d{2})(?::part:(\d+))?$/i);
    if (!match || !ACCOUNT_RE.test(match[1]) || !ACCOUNT_RE.test(match[2])) {
      return null;
    }
    const month = match[3];
    if (!MONTH_RE.test(month)) return null;
    return {
      accountId: match[1].toLowerCase(),
      channelId: match[2].toLowerCase(),
      month,
      part: match[4] ? Number(match[4]) : 0,
    };
  }

  async function getBatched(storage, keys, batchSize = 24) {
    const out = {};
    for (let index = 0; index < keys.length; index += batchSize) {
      Object.assign(
        out,
        (await storage.get(keys.slice(index, index + batchSize))) || {},
      );
    }
    return out;
  }

  function monthItemsFromValues(baseKey, values) {
    const base = values?.[baseKey];
    const count = normalizePartCount(base);
    const items = [];
    for (const key of partKeys(baseKey, count)) {
      items.push(...itemsOf(values?.[key]));
    }
    items.push(...itemsOf(base));
    return items;
  }

  async function loadMonths(storage, baseKeys, batchSize = 24) {
    const unique = [...new Set((baseKeys || []).map(String).filter(Boolean))];
    if (!unique.length) return new Map();
    const values = await getBatched(storage, unique, batchSize);
    const extraKeys = [];
    for (const baseKey of unique) {
      extraKeys.push(...partKeys(baseKey, normalizePartCount(values[baseKey])));
    }
    if (extraKeys.length) {
      Object.assign(values, await getBatched(storage, extraKeys, batchSize));
    }
    return new Map(
      unique.map((baseKey) => [baseKey, monthItemsFromValues(baseKey, values)]),
    );
  }

  async function loadMonth(storage, baseKey) {
    const months = await loadMonths(storage, [baseKey]);
    return months.get(baseKey) || [];
  }

  async function readForMerge(storage, baseKey, incomingRows) {
    const stored = (await storage.get(baseKey)) || {};
    const base = stored[baseKey];
    const baseItems = itemsOf(base).slice();
    const parts = normalizePartCount(base);
    let incomingMin = 0;
    for (const item of incomingRows || []) {
      const time = Number(item?.t) || 0;
      if (time > 0 && (!incomingMin || time < incomingMin)) incomingMin = time;
    }
    const baseFirst = Number(baseItems[0]?.t) || 0;
    // 오래된 다시보기 가져오기는 보관 파트와도 중복될 수 있으므로 그때만 전부 읽는다.
    const full =
      parts > 0 &&
      (!baseItems.length ||
        !incomingMin ||
        !baseFirst ||
        incomingMin <= baseFirst);
    if (!full) return { baseKey, items: baseItems, parts, full: false };
    return {
      baseKey,
      items: await loadMonth(storage, baseKey),
      parts,
      full: true,
    };
  }

  const sortItems = (items) =>
    items.sort((a, b) => (Number(a?.t) || 0) - (Number(b?.t) || 0));

  function vodIdentityKey(item) {
    const videoNo = String(item?.n || "");
    const identity = String(item?.i || "");
    return /^\d+$/.test(videoNo) && identity ? `${videoNo}|${identity}` : "";
  }

  // ⚠ 후원 키(donationKeyOf)를 이 키에 넣으면 안 된다. 같은 메시지라도 '후원 정보가
  //   붙기 전/후'로 키가 달라져, 재수집 때 서로 다른 행으로 쌓인다(이미 가져온
  //   다시보기를 다시 모으면서 같은 채팅이 중복 표시). 영상+재생위치+본문이면 같은
  //   메시지로 보고, 후원 정보는 병합 쪽에서 채워 넣는다.
  //   인자는 호출부 호환을 위해 남겨 두되 키에는 반영하지 않는다.
  function vodFallbackKey(item) {
    const videoNo = String(item?.n || "");
    const offset = Number(item?.v);
    if (!/^\d+$/.test(videoNo) || !Number.isFinite(offset)) return "";
    return JSON.stringify([videoNo, Math.round(offset), String(item?.m || "")]);
  }

  // 요청 훅이 남긴 후원(미션 src:"mission", 파티 src:"party")에 다른 출처 행이 합쳐질 때.
  // - 미션: 종류·금액은 확정본(결제 내역)을 정본으로 삼고 출처 표시만 남긴다.
  // - 파티: 훅이 아는 것(내역 번호·상태·호스트·익명)이 정본이다. 다시보기 채팅 행은 파티 이름 같은
  //   빈 칸만 채운다. ⚠ 예전처럼 채팅 행으로 통째로 바꾸면 대기/확정 상태와 내역 번호가 사라진다.
  function mergePendingDonation(current, incoming) {
    if (current?.src === "party") return { ...incoming, ...current, src: "party" };
    if (current?.src === "mission") return { ...incoming, src: "mission" };
    return incoming;
  }

  // 예전 버전은 다시보기 메시지를 절대 시각(t)으로만 구분했다. API 재조회 때
  // t가 조금 달라지면 같은 영상·재생 위치의 메시지가 새 행으로 쌓였으므로,
  // 메시지 ID(i)를 우선하고 없는 레거시 행만 영상+초 단위 위치+본문으로 합친다.
  function compactVodRows(sourceItems, donationKeyOf = () => "") {
    const items = [];
    const identities = new Map();
    const fallbacks = new Map();
    let changed = false;

    for (const item of sourceItems || []) {
      const identity = vodIdentityKey(item);
      const fallback = vodFallbackKey(item, donationKeyOf);
      let index = identity ? identities.get(identity) : undefined;
      if (index === undefined && fallback) {
        const fallbackIndex = fallbacks.get(fallback);
        if (
          fallbackIndex !== undefined &&
          (!identity || !String(items[fallbackIndex]?.i || ""))
        ) {
          index = fallbackIndex;
        }
      }

      if (index === undefined) {
        index = items.length;
        items.push(item);
        if (identity) identities.set(identity, index);
        if (fallback && !fallbacks.has(fallback)) {
          fallbacks.set(fallback, index);
        }
        continue;
      }

      const current = items[index];
      const next = { ...current };
      if (!next.i && item?.i) next.i = item.i;
      if (!next.n && item?.n) next.n = item.n;
      if (next.v === undefined && item?.v !== undefined) next.v = item.v;
      if (!next.m && item?.m) next.m = item.m;
      if (
        item?.d &&
        (!next.d || (item.d.src === "history" && next.d?.src !== "history"))
      ) {
        // ⚠ 미션은 확정 시각으로 덮어쓰면 안 된다. purchase/history 의 시각은
        //   성공·실패·거절이 확정된 순간이라 내가 후원한 시점과 다르다.
        //   대기 때 잡아 둔 시각(src:"mission")이 있으면 그쪽을 유지하고,
        //   종류·금액만 확정본으로 갱신한다.
        const keepPendingTime = next.d?.src === "mission" || next.d?.src === "party";
        next.d = mergePendingDonation(next.d, item.d);
        if (
          !keepPendingTime &&
          item.d.src === "history" &&
          Number(item?.t) > 0
        ) {
          next.t = item.t;
        }
      }
      items[index] = next;
      const nextIdentity = vodIdentityKey(next);
      if (nextIdentity) identities.set(nextIdentity, index);
      changed = true;
    }
    return { items, changed };
  }

  function mergeVodRow(current, incoming) {
    const next = { ...current };
    if (Number(incoming?.t) > 0) next.t = incoming.t;
    if (incoming?.m !== undefined) next.m = incoming.m;
    if (incoming?.n) next.n = incoming.n;
    if (incoming?.v !== undefined) next.v = incoming.v;
    if (incoming?.i) next.i = incoming.i;
    if (
      incoming?.d &&
      (!next.d ||
        incoming.d.src === "history" ||
        next.d?.src !== "history")
    ) {
      const keepPendingTime = next.d?.src === "mission" || next.d?.src === "party";
      next.d = mergePendingDonation(next.d, incoming.d);
      if (keepPendingTime && Number(current?.t) > 0) next.t = current.t;
    }
    return next;
  }

  function takeUnused(indexes, used) {
    for (const index of indexes || []) {
      if (used.has(index)) continue;
      used.add(index);
      return index;
    }
    return undefined;
  }

  function liveRowMatchKey(item, donationKeyOf) {
    // 파티 후원은 요청 훅이 후원 메시지를 못 읽을 수 있어(요청 필드 이름 미확인) 본문을 보지 않는다.
    // 금액·종류와 5초 안 시각으로만 맞춘다.
    const party = String(item?.d?.type || "").toUpperCase() === "PARTY";
    const text = party ? "" : String(
      item?.m !== undefined ? item.m : item?.text || "",
    ).trim();
    return JSON.stringify([text, String(donationKeyOf(item?.d) || "")]);
  }

  // 라이브에서 먼저 저장한 한 행은 다시보기 API의 한 행에만 연결한다. 예전에는
  // 같은 본문이 5초 안에 있기만 하면 API 후보마다 통과해, 한 번 친 채팅이 1초
  // 간격의 여러 행으로 보일 수 있었다. 계정 해시 등으로 이미 확정된 후보가 있으면
  // 그 후보가 로컬 행을 먼저 차지하고, 남은 행만 시각이 가장 가까운 후보와 맞춘다.
  function matchUnlinkedLiveRows(
    sourceItems,
    candidateRows,
    donationKeyOf = () => "",
    maxDeltaMs = 5000,
  ) {
    const windowMs = Math.max(0, Number(maxDeltaMs) || 0);
    const sourceGroups = new Map();
    for (let index = 0; index < (sourceItems || []).length; index += 1) {
      const item = sourceItems[index];
      const hasOffset =
        item?.v !== undefined &&
        item?.v !== null &&
        item?.v !== "" &&
        Number.isFinite(Number(item.v));
      if (
        item?.n ||
        hasOffset ||
        item?.d?.src === "history" ||
        !(Number(item?.t) > 0) ||
        (!item?.m && !item?.d)
      ) {
        continue;
      }
      const key = liveRowMatchKey(item, donationKeyOf);
      if (!sourceGroups.has(key)) sourceGroups.set(key, []);
      sourceGroups.get(key).push({ index, time: Number(item.t) });
    }

    const candidateGroups = new Map();
    for (let index = 0; index < (candidateRows || []).length; index += 1) {
      const item = candidateRows[index];
      const time = Number(item?.t) || 0;
      if (!time) continue;
      const key = liveRowMatchKey(item, donationKeyOf);
      if (!sourceGroups.has(key)) continue;
      if (!candidateGroups.has(key)) candidateGroups.set(key, []);
      candidateGroups.get(key).push({
        index,
        time,
        preferred: item?.preferred === true,
      });
    }

    const usedSources = new Set();
    const matchedCandidates = new Set();
    const matchPass = (sources, candidates, preferred) => {
      const pairs = [];
      const sortedSources = sources
        .slice()
        .sort((a, b) => a.time - b.time || a.index - b.index);
      const lowerBound = (time) => {
        let low = 0;
        let high = sortedSources.length;
        while (low < high) {
          const middle = (low + high) >> 1;
          if (sortedSources[middle].time < time) low = middle + 1;
          else high = middle;
        }
        return low;
      };
      for (const candidate of candidates) {
        if (candidate.preferred !== preferred) continue;
        const endTime = candidate.time + windowMs;
        for (
          let index = lowerBound(candidate.time - windowMs);
          index < sortedSources.length && sortedSources[index].time <= endTime;
          index += 1
        ) {
          const source = sortedSources[index];
          const delta = Math.abs(source.time - candidate.time);
          pairs.push({ source, candidate, delta });
        }
      }
      pairs.sort(
        (a, b) =>
          a.delta - b.delta ||
          a.candidate.index - b.candidate.index ||
          a.source.index - b.source.index,
      );
      for (const pair of pairs) {
        if (
          usedSources.has(pair.source.index) ||
          matchedCandidates.has(pair.candidate.index)
        ) {
          continue;
        }
        usedSources.add(pair.source.index);
        matchedCandidates.add(pair.candidate.index);
      }
    };

    for (const [key, candidates] of candidateGroups) {
      const sources = sourceGroups.get(key) || [];
      matchPass(sources, candidates, true);
      matchPass(sources, candidates, false);
    }
    return matchedCandidates;
  }

  // 끝까지 읽은 한 다시보기는 기존 행에 단순 추가하지 않고 수집 결과와 일대일로
  // 맞춘다. API 재조회 때 합성 메시지 ID나 절대 시각이 달라져도 같은 영상 위치의
  // 행이 계속 쌓이지 않으며, 같은 초에 같은 문구를 실제로 여러 번 보낸 경우에는
  // 이번 응답에 들어 있는 개수만큼 각각 보존한다.
  function reconcileCompleteVodRows(
    sourceItems,
    incomingRows,
    videoNo,
    donationKeyOf = () => "",
  ) {
    const targetVideoNo = String(videoNo || "");
    if (!/^\d+$/.test(targetVideoNo)) {
      return { items: (sourceItems || []).slice(), changed: false, added: 0 };
    }

    const compactedIncoming = compactVodRows(incomingRows, donationKeyOf);
    const incoming = compactedIncoming.items.filter(
      (item) => String(item?.n || "") === targetVideoNo,
    );
    const items = (sourceItems || []).map((item) => ({ ...item }));
    const targetIndexes = [];
    const identityIndexes = new Map();
    const fallbackIndexes = new Map();
    const unlinkedBySecond = new Map();

    const addIndex = (map, key, index) => {
      if (!key) return;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(index);
    };

    items.forEach((item, index) => {
      if (String(item?.n || "") === targetVideoNo) {
        targetIndexes.push(index);
        addIndex(identityIndexes, vodIdentityKey(item), index);
        addIndex(fallbackIndexes, vodFallbackKey(item, donationKeyOf), index);
      } else if (!item?.n) {
        const second = Math.floor((Number(item?.t) || 0) / 1000);
        if (second > 0) addIndex(unlinkedBySecond, second, index);
      }
    });

    const used = new Set();
    let added = 0;
    for (const row of incoming) {
      let index = takeUnused(identityIndexes.get(vodIdentityKey(row)), used);
      if (index === undefined) {
        index = takeUnused(
          fallbackIndexes.get(vodFallbackKey(row, donationKeyOf)),
          used,
        );
      }
      if (index === undefined) {
        const rowTime = Number(row?.t) || 0;
        const rowDonation = String(donationKeyOf(row?.d) || "");
        const rowSecond = Math.floor(rowTime / 1000);
        const nearby = [];
        for (let second = rowSecond - 5; second <= rowSecond + 5; second += 1) {
          nearby.push(...(unlinkedBySecond.get(second) || []));
        }
        const matches = nearby
          .filter((candidate) => !used.has(candidate))
          .map((candidate) => {
            const item = items[candidate];
            const itemDonation = String(donationKeyOf(item?.d) || "");
            const delta = Math.abs((Number(item?.t) || 0) - rowTime);
            const textCompatible =
              !item?.m || !row?.m || String(item.m) === String(row.m);
            const donationCompatible =
              rowDonation === itemDonation || !rowDonation || !itemDonation;
            return { candidate, delta, textCompatible, donationCompatible };
          })
          .filter(
            ({ delta, textCompatible, donationCompatible }) =>
              delta <= 5000 && textCompatible && donationCompatible,
          )
          .sort((a, b) => a.delta - b.delta);
        if (
          matches.length &&
          (!matches[1] || matches[1].delta > matches[0].delta)
        ) {
          index = matches[0].candidate;
          used.add(index);
        }
      }
      if (index === undefined) {
        items.push({ ...row });
        added += 1;
      } else {
        items[index] = mergeVodRow(items[index], row);
      }
    }

    const targetSet = new Set(targetIndexes);
    const reconciled = [];
    for (let index = 0; index < items.length; index += 1) {
      const item = items[index];
      if (!targetSet.has(index) || used.has(index)) {
        reconciled.push(item);
        continue;
      }
      // 결제 내역·미션은 채팅 API에서 빠질 수 있으므로 기록 자체는 보존하되,
      // 잘못된 다시보기 연결만 떼어 다음 수집 때 다시 대조할 수 있게 한다.
      if (item?.d) {
        const { n, v, i, ...unlinked } = item;
        reconciled.push(unlinked);
      }
    }

    return {
      items: reconciled,
      changed:
        compactedIncoming.changed ||
        incoming.length > 0 ||
        targetIndexes.length > 0,
      added,
    };
  }

  function vodTitleChangeKey(videoNo) {
    const value = String(videoNo || "");
    return /^\d+$/.test(value) ? `${VOD_TITLE_CHANGE_PREFIX}${value}` : "";
  }

  function normalizeVodTitleText(value) {
    return String(value || "")
      .normalize("NFKC")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 300);
  }

  function normalizeVodTitleChanges(value) {
    const source = Array.isArray(value)
      ? value
      : Array.isArray(value?.items)
        ? value.items
        : [];
    const seen = new Set();
    return source
      .map((item) => {
        const v = Math.max(0, Math.round(Number(item?.v)));
        const t = Math.max(0, Math.round(Number(item?.t) || 0));
        const title = normalizeVodTitleText(item?.title);
        return Number.isFinite(v) && title ? { v, t, title } : null;
      })
      .filter(Boolean)
      .sort((a, b) => a.v - b.v || a.t - b.t)
      .filter((item) => {
        const key = `${item.v}|${item.title}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(-VOD_TITLE_CHANGE_MAX);
  }

  function parseVodChatProfile(message) {
    const raw = message?.profile;
    if (raw && typeof raw === "object") return raw;
    if (typeof raw !== "string" || !raw) return null;
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : null;
    } catch {
      return null;
    }
  }

  function isVodTitleChangeAuthor(message) {
    const profile = parseVodChatProfile(message);
    const role = String(
      message?.userRoleCode ||
        message?.userRole ||
        profile?.userRoleCode ||
        profile?.userRole ||
        "",
    ).toLowerCase();
    return role.includes("streamer") || role.includes("manager");
  }

  function vodTitleChangeEntry(message, kind, title) {
    const playerMessageTime = Number(message?.playerMessageTime);
    if (!Number.isFinite(playerMessageTime) || playerMessageTime < 0) {
      return null;
    }
    return {
      kind,
      vMs: Math.round(playerMessageTime),
      t: Math.max(0, Math.round(Number(message?.messageTime) || 0)),
      title: normalizeVodTitleText(title),
    };
  }

  // 방장·매니저의 명령과 치지직의 성공 안내가 모두 확인된 경우만 제목 변경으로
  // 확정한다. 메시지는 API 페이지 순서와 무관하게 마지막에 재생 위치순으로 맞춘다.
  // ── 방장·매니저 채팅 타임라인 ─────────────────────────────────────────────
  // 기본 봇 목록. 설정에서 이용자가 편집한다(여기 값은 '처음 한 번'의 기본값).
  // ⚠ 닉네임에 '봇'이 들어가는지로 거르지 않는다 — '봇치더락', '로봇물고기' 처럼
  //   평범한 닉네임이 걸린다. 정확히 일치하는 이름만 뺀다.
  const DEFAULT_VOD_ROLE_CHAT_BOTS = Object.freeze([
    "빵떡",
    "뚜봇",
    "뚜이봇",
    "뚜삼봇",
    "뚜사봇",
    "뚜오봇",
    "뚜육봇",
    "뚜칠봇",
    "뚜팔봇",
    "뚜구봇",
    "나디아 봇",
    "다람쥐 봇",
    "악몽봇",
    "쁘띠봇",
    "화릴봇",
    "스텔라이브 봇",
    "픽셀봇",
    "인챈트 봇",
    "아티 봇",
    "잼쿠봇",
    "프젝아봇",
  ]);

  // 닉네임 비교용 정규화. 공백 차이("나디아 봇" / "나디아봇")로 어긋나지 않게 한다.
  function normalizeVodRoleBotName(name) {
    return String(name || "")
      .replace(/\s+/g, "")
      .trim()
      .toLowerCase();
  }

  // 어떤 역할로 잡혔는지 돌려준다(표시에 아이콘을 달기 위해).
  // ⚠ 우선순위: 방장 > 매니저 > 파트너. 방장이면서 파트너인 경우가 흔한데,
  //   그때는 '그 방송의 주인'이라는 정보가 더 유용하다.
  function vodRoleChatKind(message) {
    const profile = parseVodChatProfile(message);
    const role = String(
      message?.userRoleCode ||
        message?.userRole ||
        profile?.userRoleCode ||
        profile?.userRole ||
        "",
    ).toLowerCase();
    if (role.includes("streamer")) return "streamer";
    if (role.includes("manager")) return "manager";
    // 파트너·챌린저는 역할 코드가 아니라 인증 마크로 구분한다(일반 시청자여도 붙는다).
    // ⚠ 예전에는 파트너만 모아 챌린저 마크를 단 시청자 채팅은 빠졌다.
    const mark = CheeseVerifiedMark.kind(profile);
    if (mark === "partner" || mark === "challenger") return mark;
    return "";
  }

  // 치지직이 프로필에 실어 주는 배지·타이틀을 그대로 쓴다.
  // ⚠ 배지 이미지는 치지직 도메인만 받는다. 프로필은 서버가 준 값이지만
  //   그대로 <img src> 에 넣는 값이라, 엉뚱한 출처면 무시하는 편이 안전하다.
  function vodRoleChatBadgeUrl(profile) {
    const url = String(profile?.badge?.imageUrl || "").trim();
    return /^https:\/\/[a-z0-9.-]*\.(?:pstatic\.net|naver\.com)\//i.test(url)
      ? url
      : "";
  }

  // 타이틀 색(#RGB/#RRGGBB)만 통과시킨다. 임의 문자열이 style 에 들어가지 않게.
  function vodRoleChatTitleColor(profile) {
    const color = String(profile?.title?.color || "").trim();
    return /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(color) ? color : "";
  }

  function vodRoleChatNickname(message) {
    const profile = parseVodChatProfile(message);
    return String(profile?.nickname || message?.nickname || "").trim();
  }

  // 방장·매니저·파트너가 남긴 채팅만 시각과 함께 모은다.
  // ⚠ 닉네임은 '이번에 보여 줄 목록'에만 담는다. 저장하지 않는다(특정인의 발언이
  //   로컬에 아카이브로 쌓이지 않게 한다).
  // 메시지에 딸려 온 이모티콘 맵({key: url}). 표시할 때 그림으로 그리는 데 쓴다.
  function vodRoleChatEmojis(message) {
    try {
      const extras =
        typeof message?.extras === "string"
          ? JSON.parse(message.extras)
          : message?.extras;
      const map = extras?.emojis;
      if (!map || typeof map !== "object") return null;
      const out = {};
      for (const [key, url] of Object.entries(map)) {
        // 배지와 같은 이유로 출처를 확인한다(그대로 <img src> 에 들어간다).
        if (
          typeof url === "string" &&
          /^https:\/\/[a-z0-9.-]*\.(?:pstatic\.net|naver\.com)\//i.test(url)
        ) {
          out[String(key)] = url;
        }
      }
      return Object.keys(out).length ? out : null;
    } catch {
      return null;
    }
  }

  function parseVodChatExtras(message) {
    const raw = message?.extras;
    if (raw && typeof raw === "object") return raw;
    if (typeof raw !== "string" || !raw) return {};
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }

  // 보낸 사람 해시(소문자). 익명은 빈 값.
  function vodRoleChatUserHash(message, profile) {
    const hash = String(
      profile?.userIdHash || message?.userIdHash || message?.uid || "",
    )
      .trim()
      .toLowerCase()
      .slice(0, 80);
    return hash === "anonymous" ? "" : hash;
  }

  // 투명 닉네임(치지직 2티어 구독 스텔스 모드)인가. 색 코드 SS001 이면 투명이다
  // (transparentNick.js 와 같은 기준. 이 파일은 그 스크립트 없이도 실린다).
  function isVodRoleChatTransparent(profile) {
    const code =
      profile?.streamingProperty?.nicknameColor?.colorCode ||
      profile?.nicknameColor?.colorCode ||
      "";
    return String(code).trim().toUpperCase() === "SS001";
  }

  // 보낸 사람의 '그 채팅을 친 당시' 구독 배지 그림(치지직 도메인만).
  function vodRoleChatSubBadgeUrl(profile) {
    const badge =
      profile?.streamingProperty?.subscription?.badge ||
      profile?.subscription?.badge ||
      null;
    const url = String(badge?.imageUrl || "").trim();
    return /^https:\/\/[a-z0-9.-]*\.(?:pstatic\.net|naver\.com)\//i.test(url)
      ? url
      : "";
  }

  // 보낸 사람 역할(받는 사람 역할을 찾는 데 쓴다). 파트너는 역할이 아니라 마크라 넣지 않는다.
  function vodRoleChatSenderRole(message, profile) {
    const role = String(
      message?.userRoleCode ||
        message?.userRole ||
        profile?.userRoleCode ||
        profile?.userRole ||
        "",
    ).toLowerCase();
    if (role.includes("streamer")) return "streamer";
    if (role.includes("operator") || role.includes("admin")) return "operator";
    if (role.includes("manager")) return "manager";
    return "";
  }

  const VOD_ROLE_CHAT_RECEIVER_MARKS = {
    PARTNER: "partner",
    CHALLENGER: "challenger",
    OFFICIAL: "official",
  };

  // 후원(10)·구독(11)·구독권 선물(12)을 저장할 모양으로 바꾼다. 일반 채팅이면 null.
  // 모양은 multiviewVodChat.js normalizeDonation 과 같은 필드를 읽는다.
  function vodRoleChatSpecial(message) {
    const type = Number(message?.messageTypeCode ?? message?.msgTypeCode) || 1;
    if (type !== 10 && type !== 11 && type !== 12) return null;
    const extras = parseVodChatExtras(message);
    if (type === 10) {
      const donationType = String(
        extras.donationType || extras.donation_type || "CHAT",
      )
        .toUpperCase()
        .slice(0, 40);
      return {
        t: "donation",
        type: donationType,
        amount: Math.max(0, Number(extras.payAmount ?? extras.pay_amount) || 0),
      };
    }
    if (type === 11) {
      return {
        t: "subscription",
        month: Math.max(0, Number(extras.month) || 0),
        tier: Math.max(0, Number(extras.tierNo) || 0),
        tierName: String(extras.tierName || "").trim().slice(0, 40),
      };
    }
    let receiver = extras.receiver;
    if (typeof receiver === "string") {
      try {
        receiver = JSON.parse(receiver);
      } catch {
        receiver = null;
      }
    }
    receiver = receiver && typeof receiver === "object" ? receiver : {};
    const markType = String(extras.receiverVerifiedMarkType || "").toUpperCase();
    const toHash = String(
      extras.receiverUserIdHash || receiver.userIdHash || "",
    )
      .trim()
      .toLowerCase()
      .slice(0, 80);
    return {
      t: "gift",
      quantity: Math.max(1, Number(extras.quantity) || 1),
      tier: Math.max(0, Number(extras.giftTierNo) || 0),
      tierName: String(extras.giftTierName || "").trim().slice(0, 40),
      to: String(
        extras.receiverNickname || extras.receiverName || receiver.nickname || "",
      )
        .trim()
        .slice(0, 40),
      // 받는 사람 인증 마크(종류가 없는 예전 데이터는 receiverVerifiedMark 참/거짓만 있다).
      toMark: VOD_ROLE_CHAT_RECEIVER_MARKS[markType] || "",
      toVerified:
        Boolean(markType) ||
        extras.receiverVerifiedMark === true ||
        extras.receiverVerifiedMark === "true",
      toHash: toHash === "anonymous" ? "" : toHash,
    };
  }

  const VOD_ROLE_CHAT_RECEIVER_ROLES = new Set(["streamer", "manager", "operator"]);
  const VOD_ROLE_CHAT_ROLE_MEMORY = 2000;

  function createVodRoleChatTracker(options) {
    const bots = new Set(
      (Array.isArray(options?.bots) ? options.bots : DEFAULT_VOD_ROLE_CHAT_BOTS)
        .map(normalizeVodRoleBotName)
        .filter(Boolean),
    );
    const limit = Math.max(1, Number(options?.limit) || 300);
    const entries = [];
    // 이 영상에서 지금까지 본 채팅의 보낸 사람 역할(해시 → streamer·manager·operator). 구독권 선물에는 받는
    //   사람 역할이 없어서, 선물보다 앞서 받은 채팅으로만 찾는다(이름으로 찾지 않는다). 저장하지 않는다.
    const roleByUser = new Map();
    // 투명 닉네임으로 채팅한 사람 해시. 받는 사람이 투명인지는 그 사람이 이 영상에서 친 채팅으로만 알 수 있어,
    //   선물 뒤의 채팅까지 다 본 뒤(finish) 정한다. 끝까지 모르면 이름을 그대로 둔다.
    const transparentUsers = new Set();
    return Object.freeze({
      add(message) {
        const playerMessageTime = Number(message?.playerMessageTime);
        if (!Number.isFinite(playerMessageTime) || playerMessageTime < 0) {
          return;
        }
        const profile = parseVodChatProfile(message);
        const hash = vodRoleChatUserHash(message, profile);
        const transparent = isVodRoleChatTransparent(profile);
        const special = vodRoleChatSpecial(message);
        // 받는 사람 역할은 이 선물보다 앞선 채팅으로 찾는다 → 이 채팅을 기억하기 전에 정한다.
        const toRole =
          special?.t === "gift" && special.toHash
            ? roleByUser.get(special.toHash) || ""
            : "";
        if (hash) {
          if (transparent) transparentUsers.add(hash);
          const role = vodRoleChatSenderRole(message, profile);
          roleByUser.delete(hash);
          if (role) roleByUser.set(hash, role);
          while (roleByUser.size > VOD_ROLE_CHAT_ROLE_MEMORY) {
            roleByUser.delete(roleByUser.keys().next().value);
          }
        }
        let kind = vodRoleChatKind(message);
        if (!kind) {
          // 일반 시청자(익명 포함)가 방장·매니저·운영자 또는 인증 마크가 있는 사람에게 준 구독권 선물만 넣는다.
          if (
            special?.t !== "gift" ||
            !(VOD_ROLE_CHAT_RECEIVER_ROLES.has(toRole) || special.toVerified)
          ) {
            return;
          }
          kind = "viewer";
        }
        const text = String(message?.content || "").trim();
        if (!text && !special) return;
        const anonymous =
          parseVodChatExtras(message).isAnonymous === true ||
          String(message?.userIdHash || message?.uid || "").toLowerCase() ===
            "anonymous";
        const mark = CheeseVerifiedMark.kind(profile);
        // 역할도 인증 마크도 없는 일반 시청자(익명 제외)의 이름은 담지 않고 '시청자'로 그린다
        //   (선물만 하고 공지·진행과 상관없는 사람이라 저장·PNG 에 이름이 남지 않게 한다).
        const hidden = kind === "viewer" && !mark && !anonymous;
        // ⚠ 투명 닉네임의 실제 이름은 담지 않는다(저장도 표시도 하지 않는다).
        const nickname = transparent || hidden
          ? ""
          : vodRoleChatNickname(message) ||
            (anonymous && special ? "익명의 후원자" : "");
        if (nickname && bots.has(normalizeVodRoleBotName(nickname))) return;
        const entry = {
          vMs: Math.round(playerMessageTime),
          kind,
          nickname,
          // 일반 시청자면 이름 대신 '시청자'로 그린다(투명 닉네임보다 먼저 본다).
          hidden,
          // 투명 닉네임이면 이름 대신 '투명 닉네임'으로 그린다.
          tnick: transparent && !hidden,
          // 치지직이 준 역할 배지·타이틀. 없으면 빈 값이고, 표시 쪽에서
          //   기호 폴백으로 넘어간다.
          badge: vodRoleChatBadgeUrl(profile),
          // 그 채팅을 친 당시 구독 배지. 닉네임 앞, 역할 배지 다음에 단다.
          subBadge: vodRoleChatSubBadgeUrl(profile),
          titleName: String(profile?.title?.name || "").trim().slice(0, 20),
          titleColor: vodRoleChatTitleColor(profile),
          // 인증 마크 종류(partner|challenger|official|"") — 치지직 채팅처럼 닉네임 오른쪽에 마크 그림을 단다.
          mark,
          emojis: vodRoleChatEmojis(message),
          // 너무 긴 채팅은 목록에서 의미가 없다. 화면에서도 잘린다.
          text: text.replace(/\s+/g, " ").slice(0, 200),
        };
        if (special) {
          entry.sp = special;
          if (special.t === "gift") {
            special.toRole = toRole;
            // 받는 사람도 역할(앞선 채팅으로 찾음)·인증 마크가 없으면 일반 시청자로 보고 이름을 담지 않는다.
            special.toHidden = !(VOD_ROLE_CHAT_RECEIVER_ROLES.has(toRole) || special.toVerified);
            if (special.toHidden) special.to = "";
          }
        }
        entries.push(entry);
      },
      finish() {
        // 시간순. 너무 많으면 앞쪽(이른 시각)부터 남긴다.
        // 받는 사람 해시는 여기서 쓰고 버린다(저장하지 않는다). 투명이면 이름도 지운다.
        return entries
          .slice()
          .sort((a, b) => a.vMs - b.vMs)
          .slice(0, limit)
          .map((entry) => {
            if (entry.sp?.t !== "gift") return entry;
            const { toHash, ...gift } = entry.sp;
            const toTnick =
              !gift.toHidden && Boolean(toHash) && transparentUsers.has(toHash);
            return {
              ...entry,
              sp: { ...gift, to: toTnick ? "" : gift.to, toTnick },
            };
          });
      },
    });
  }

  function createVodTitleChangeTracker() {
    const entries = [];
    return Object.freeze({
      add(message) {
        const text = String(message?.content || "").trim();
        if (!text) return;
        const command = text.match(
          /^!(?:방제변경|방재변경|방송제목변경|제목변경)\s+([\s\S]+)$/,
        );
        if (command && isVodTitleChangeAuthor(message)) {
          const entry = vodTitleChangeEntry(message, "command", command[1]);
          if (entry?.title) entries.push(entry);
          return;
        }
        const response = text.match(
          /^방송\s*제목이\s*변경되었습니다\s*:\s*([\s\S]+)$/,
        );
        if (response) {
          const entry = vodTitleChangeEntry(message, "response", response[1]);
          if (entry?.title) entries.push(entry);
        }
      },
      finish() {
        const ordered = entries
          .slice()
          .sort((a, b) => a.vMs - b.vMs || a.t - b.t);
        const commands = ordered.filter((entry) => entry.kind === "command");
        const responses = ordered.filter((entry) => entry.kind === "response");
        const used = new Set();
        const changes = [];
        for (const entry of responses) {
          for (let index = commands.length - 1; index >= 0; index -= 1) {
            if (used.has(index)) continue;
            const command = commands[index];
            const delta = entry.vMs - command.vMs;
            if (delta < 0 || delta > VOD_TITLE_CHANGE_MATCH_WINDOW_MS) {
              continue;
            }
            if (command.title !== entry.title) continue;
            used.add(index);
            changes.push({
              v: Math.round(entry.vMs / 1000),
              t: entry.t,
              title: entry.title,
            });
            break;
          }
        }
        return normalizeVodTitleChanges(changes);
      },
    });
  }

  // 방장·매니저·파트너 채팅은 활성도 통계와 별도로 보관한다.
  // ⚠ 같이 넣으면 한쪽만 다시 모으고 싶어도 전부 다시 모아야 한다.
  function vodRoleChatKey(videoNo) {
    const id = String(videoNo || "").trim();
    return id ? `cheeseVodRoleChat:${id}` : "";
  }

  const VOD_ROLE_CHAT_MARKS = ["partner", "challenger", "official"];
  // 저장 모양 판. 2 부터 챌린저 채팅과 인증 마크(mark)를 담는다 → 1 로 다 모은 기록은 한 번 다시 모은다
  //   (예전 기록에는 챌린저 채팅이 빠져 있다).
  // 3 부터 후원·구독·구독권 선물(sp)·구독 배지(subBadge)·투명 닉네임(tnick)을 담는다 → 2 이하로 다 모은
  //   기록은 한 번 다시 모은다(예전 기록에는 글 없는 선물이 빠지고, 후원이 일반 채팅처럼 보인다).
  const VOD_ROLE_CHAT_VERSION = 3;
  const VOD_ROLE_CHAT_SAFE_IMAGE = /^https:\/\/[a-z0-9.-]*\.(?:pstatic\.net|naver\.com)\//i;
  function normalizeVodRoleChatSpecial(sp) {
    if (!sp || typeof sp !== "object") return null;
    const count = (value, min) => Math.max(min, Math.round(Number(value) || 0));
    if (sp.t === "donation") {
      return {
        t: "donation",
        type: String(sp.type || "CHAT").toUpperCase().slice(0, 40),
        amount: count(sp.amount, 0),
      };
    }
    if (sp.t === "subscription") {
      return {
        t: "subscription",
        month: count(sp.month, 0),
        tier: count(sp.tier, 0),
        tierName: String(sp.tierName || "").slice(0, 40),
      };
    }
    if (sp.t === "gift") {
      const toHidden = sp.toHidden === true;
      const toTnick = !toHidden && sp.toTnick === true;
      return {
        t: "gift",
        quantity: count(sp.quantity, 1),
        tier: count(sp.tier, 0),
        tierName: String(sp.tierName || "").slice(0, 40),
        // 받는 사람이 일반 시청자이거나 투명 닉네임이면 이름을 담지 않는다.
        to: toTnick || toHidden ? "" : String(sp.to || "").slice(0, 40),
        toHidden,
        toTnick,
        toMark: VOD_ROLE_CHAT_MARKS.includes(sp.toMark) ? sp.toMark : "",
        toVerified: sp.toVerified === true,
        toRole: ["streamer", "manager", "operator"].includes(sp.toRole) ? sp.toRole : "",
      };
    }
    return null;
  }
  function normalizeVodRoleChats(value) {
    const items = Array.isArray(value?.items) ? value.items : [];
    return items
      .map((row) => {
        const hidden = row?.hidden === true;
        const tnick = !hidden && row?.tnick === true;
        const sp = normalizeVodRoleChatSpecial(row?.sp);
        const subBadge = String(row?.subBadge || "");
        return {
          vMs: Math.max(0, Math.round(Number(row?.vMs) || 0)),
          kind: String(row?.kind || ""),
          nickname: tnick || hidden ? "" : String(row?.nickname || ""),
          hidden,
          tnick,
          badge: String(row?.badge || ""),
          subBadge: VOD_ROLE_CHAT_SAFE_IMAGE.test(subBadge) ? subBadge : "",
          titleName: String(row?.titleName || ""),
          titleColor: String(row?.titleColor || ""),
          // 인증 마크. 마크를 담기 전 저장값의 파트너 줄은 파트너 마크로 본다.
          mark: VOD_ROLE_CHAT_MARKS.includes(row?.mark) ? row.mark : row?.kind === "partner" ? "partner" : "",
          emojis:
            row?.emojis && typeof row.emojis === "object" ? row.emojis : null,
          text: String(row?.text || ""),
          ...(sp ? { sp } : {}),
        };
      })
      .filter((row) => (row.text || row.sp) && row.kind)
      .sort((a, b) => a.vMs - b.vMs);
  }

  async function loadVodRoleChats(storage, videoNo) {
    const key = vodRoleChatKey(videoNo);
    if (!key) return { complete: false, items: [] };
    const value = (await storage.get(key))?.[key];
    return {
      complete: value?.complete === true && Number(value?.v) >= VOD_ROLE_CHAT_VERSION,
      items: normalizeVodRoleChats(value),
    };
  }

  async function saveVodRoleChats(storage, videoNo, items) {
    const key = vodRoleChatKey(videoNo);
    if (!key) return false;
    await storage.set({
      [key]: {
        v: VOD_ROLE_CHAT_VERSION,
        at: Date.now(),
        complete: true,
        items: normalizeVodRoleChats({ items }),
      },
    });
    return true;
  }

  async function loadVodTitleChanges(storage, videoNo) {
    const key = vodTitleChangeKey(videoNo);
    if (!key) return { complete: false, items: [] };
    const value = (await storage.get(key))?.[key];
    return {
      complete: value?.complete === true,
      items: normalizeVodTitleChanges(value),
    };
  }

  async function saveVodTitleChanges(storage, videoNo, items) {
    const key = vodTitleChangeKey(videoNo);
    if (!key) return false;
    await storage.set({
      [key]: {
        v: 1,
        at: Date.now(),
        complete: true,
        items: normalizeVodTitleChanges(items),
      },
    });
    return true;
  }

  async function writeMerged(
    storage,
    state,
    sourceItems,
    chunkMax = DEFAULT_CHUNK_MAX,
  ) {
    const max = Math.max(
      100,
      Math.floor(Number(chunkMax) || DEFAULT_CHUNK_MAX),
    );
    const baseKey = state.baseKey;
    const items = sortItems(normalizeStoredRecapRows(sourceItems));
    const now = Date.now();
    const writes = {};
    let nextParts = state.parts;

    if (state.full) {
      const baseItems = items.slice(-max);
      const archived = items.slice(0, Math.max(0, items.length - max));
      nextParts = Math.ceil(archived.length / max);
      for (let index = 0; index < nextParts; index += 1) {
        writes[partKey(baseKey, index + 1)] = {
          v: 2,
          at: now,
          items: archived.slice(index * max, (index + 1) * max),
        };
      }
      writes[baseKey] = { v: 2, at: now, parts: nextParts, items: baseItems };
      await storage.set(writes);
      if (state.parts > nextParts) {
        await storage.remove(
          Array.from({ length: state.parts - nextParts }, (_, index) =>
            partKey(baseKey, nextParts + index + 1),
          ),
        );
      }
      return;
    }

    const baseItems = items.slice(-max);
    const overflow = items.slice(0, Math.max(0, items.length - max));
    if (overflow.length) {
      let archived = overflow;
      let startPart = 1;
      if (state.parts > 0) {
        startPart = state.parts;
        const latestKey = partKey(baseKey, state.parts);
        const latest = (await storage.get(latestKey))?.[latestKey];
        archived = sortItems([...itemsOf(latest), ...overflow]);
      }
      const chunks = Math.ceil(archived.length / max);
      for (let index = 0; index < chunks; index += 1) {
        writes[partKey(baseKey, startPart + index)] = {
          v: 2,
          at: now,
          items: archived.slice(index * max, (index + 1) * max),
        };
      }
      nextParts = startPart + chunks - 1;
    }
    writes[baseKey] = { v: 2, at: now, parts: nextParts, items: baseItems };
    await storage.set(writes);
  }

  // 선물받은 구독권 한 번이 여러 줄로 남은 경우를 한 번으로 본다(보기·집계용, 저장은 바꾸지 않는다).
  // 실측: 치지직 선물 내역 8개인데 저장 13개 — 한 선물이 결제 내역 줄(:04.000) 하나와, 그 선물 뒤 채팅에 뜬
  //   내 구독 알림 줄(같은 채팅 시각 …:02.924)이 선물 줄로 바뀐 것 5개(라이브 4 + 다시보기 1)로 남았다.
  // 치지직은 구독 중(정기·선물)에는 선물을 받을 수 없으므로 한 채널에서 같은 티어 선물을 10초 안에 두 번 받을 수 없다.
  // 남기는 줄: 결제 내역 시각(src:"history", 밀리초 0) → 다시보기 위치(n)가 있는 줄 → 늦은 줄.
  //   남기는 줄에 없는 본문(내 구독 알림 문구)·다시보기 위치·보낸 사람은 다른 줄에서 채운다(보관함에서 문구가 사라지지 않게).
  const GIFT_RECEIVED_REPEAT_MS = 10 * 1000;
  function giftKeeperRank(row) {
    const t = Number(row?.t) || 0;
    return (row?.d?.src === "history" && t % 1000 === 0 ? 4 : 0) + (row?.n ? 2 : 0);
  }
  function collapseRepeatedGiftReceived(rows, channelOf = (row) => row?.c || row?.channelId || "") {
    const list = Array.isArray(rows) ? rows : [];
    const groups = new Map();
    list.forEach((row, index) => {
      if (row?.d?.kind !== "GIFT_RECEIVED") return;
      const key = `${channelOf(row)}|${Number(row.d.tier) || 0}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(index);
    });
    const drop = new Set();
    const replace = new Map();
    for (const indexes of groups.values()) {
      if (indexes.length < 2) continue;
      indexes.sort((a, b) => (Number(list[a].t) || 0) - (Number(list[b].t) || 0));
      let cluster = [indexes[0]];
      const flush = () => {
        if (cluster.length > 1) {
          const keepIndex = cluster.reduce((best, index) => {
            const diff = giftKeeperRank(list[index]) - giftKeeperRank(list[best]);
            return diff > 0 || (diff === 0 && (Number(list[index].t) || 0) >= (Number(list[best].t) || 0)) ? index : best;
          }, cluster[0]);
          const keeper = list[keepIndex];
          const others = cluster.filter((index) => index !== keepIndex).map((index) => list[index]);
          const filled = { ...keeper };
          let fill = false;
          const m = others.map((row) => row?.m).find(Boolean);
          if (!keeper.m && m) {
            filled.m = m;
            fill = true;
          }
          const vod = others.find((row) => row?.n && row?.v !== undefined);
          if (!keeper.n && vod) {
            filled.n = vod.n;
            filled.v = vod.v;
            if (vod.i && !keeper.i) filled.i = vod.i;
            fill = true;
          }
          const who = others.map((row) => row?.d?.who).find(Boolean);
          if (who && !keeper.d.who) {
            filled.d = { ...keeper.d, who };
            fill = true;
          }
          if (fill) replace.set(keepIndex, filled);
          for (const index of cluster) if (index !== keepIndex) drop.add(index);
        }
      };
      for (let i = 1; i < indexes.length; i += 1) {
        const previous = list[cluster[cluster.length - 1]];
        const current = list[indexes[i]];
        if ((Number(current.t) || 0) - (Number(previous.t) || 0) <= GIFT_RECEIVED_REPEAT_MS) {
          cluster.push(indexes[i]);
        } else {
          flush();
          cluster = [indexes[i]];
        }
      }
      flush();
    }
    if (!drop.size && !replace.size) return list;
    const out = [];
    list.forEach((row, index) => {
      if (drop.has(index)) return;
      out.push(replace.get(index) || row);
    });
    return out;
  }

  // 저장 직전 한 달치(한 채널) 기록 정리. 어느 경로로 들어온 중복이든 저장될 때 막히고,
  //   이미 쌓인 중복도 그 달 기록이 다음에 저장될 때(내역 가져오기·라이브 기록 등) 정리된다.
  // 1) 모든 칸이 같은 줄은 하나로(잃는 정보 없음). 같은 줄이 여럿 있으면 다시보기 맞추기
  //    (reconcileCompleteVodRows: 시각 차이가 같은 후보 둘 → 애매 → 새 줄 추가)와 결제 내역 맞추기
  //    (findCrossSourceHistoryMatch: 1초 안 후보 둘 → 포기)가 짝을 못 지어 줄이 더 늘어났다.
  // 2) 같은 선물받은 구독권이 여러 줄이면 하나로(collapseRepeatedGiftReceived, 본문·위치·보낸 사람은 옮긴다).
  //    실측: 한 선물이 결제 내역 줄 + 선물 줄로 바뀐 내 구독 알림 줄 5개(같은 모양 4 + 다시보기 1)로 남아 있었다.
  // 칸 순서가 달라도 같은 줄이면 같은 키. 기록 줄은 얕다(t·m·n·v·i·d, d 안은 값·작은 배열) → 두 단계만 정렬한다.
  function stableRowKey(item) {
    if (!item || typeof item !== "object") return JSON.stringify(item) ?? "null";
    const keys = Object.keys(item).sort();
    let out = "";
    for (const key of keys) {
      const value = item[key];
      out += `${key}=`;
      if (value && typeof value === "object" && !Array.isArray(value)) {
        for (const inner of Object.keys(value).sort()) {
          out += `${inner}:${JSON.stringify(value[inner])};`;
        }
      } else {
        out += JSON.stringify(value);
      }
      out += "|";
    }
    return out;
  }
  function normalizeStoredRecapRows(sourceItems) {
    const seen = new Set();
    const unique = [];
    for (const item of sourceItems || []) {
      const key = stableRowKey(item);
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(item);
    }
    // 한 저장 단위(키)는 한 채널이라 채널은 묻지 않는다.
    return collapseRepeatedGiftReceived(unique, () => "").slice();
  }

  globalThis.CheeseChatRecapStore = Object.freeze({
    DEFAULT_CHUNK_MAX,
    normalizeStoredRecapRows,
    collapseRepeatedGiftReceived,
    loadMonth,
    loadMonths,
    monthItemsFromValues,
    parseKey,
    readForMerge,
    compactVodRows,
    matchUnlinkedLiveRows,
    reconcileCompleteVodRows,
    createVodTitleChangeTracker,
    createVodRoleChatTracker,
    vodRoleChatKind,
    vodRoleChatKey,
    loadVodRoleChats,
    saveVodRoleChats,
    normalizeVodRoleChats,
    DEFAULT_VOD_ROLE_CHAT_BOTS,
    loadVodTitleChanges,
    normalizeVodTitleChanges,
    saveVodTitleChanges,
    vodTitleChangeKey,
    vodFallbackKey,
    vodIdentityKey,
    writeMerged,
  });
})();

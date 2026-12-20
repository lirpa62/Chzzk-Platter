// 다시보기 영상의 실제 시작 시각(epoch ms).
//
// ⚠ 치지직은 17시간(61200초)이 넘는 방송의 다시보기를 61200초마다 나눈다. 나뉜 조각은
//   모두 같은 liveOpenDate(원래 방송 시작 시각)를 가진다. 그래서 2부부터
//   'liveOpenDate + 재생 위치'로 낸 실제 시각이 (k−1)×61200초만큼 어긋난다.
//   실측(7조각 방송): 조각 시작 = liveOpenDate + (k−1)×61200 + 약 4초.
//   2부부터 duration 은 61201 로 나와(반올림) duration 합을 쓰면 조각마다 1초씩 밀린다.
//
// 시작 시각을 내는 차례:
//   ① 채팅: 다시보기 채팅의 messageTime − playerMessageTime 은 한 영상 안 어느 채팅에서나
//      같다. 채팅 하나로 정확한 시작 시각이 나온다.
//   ② 채팅이 없으면 상세의 nextVideo(그 채널의 바로 이전 영상) 사슬을 따라 같은
//      liveOpenDate 를 가진 앞 조각 수를 센다 → liveOpenDate + (k−1)×61200.
//      livePv 가 다르면 다른 방송이므로 상세를 받지 않고 멈춘다.
//   ③ 둘 다 안 되면 liveOpenDate.
// 등록 시각(publishDate)은 쓰지 않는다. 등급마다 생성 시간이 달라 12시간 넘게 걸리기도 한다.
//
// 치지직 페이지(격리 월드·MAIN 월드)와 확장 페이지에서 같이 쓴다. 영상 번호별로 기억한다.
(() => {
  "use strict";
  if (globalThis.CheeseVodStartTime) return;

  const API = "https://api.chzzk.naver.com";
  const PART_SEC = 61200;
  const PART_MS = PART_SEC * 1000;
  // 사슬을 따라가는 최대 조각 수(17시간 × 12 ≈ 8.5일).
  const CHAIN_MAX = 12;
  // 첫 묶음에 채팅이 없을 때 다음 묶음을 몇 번 더 볼지.
  const CHAT_PAGES = 3;
  // 채팅으로 낸 값이 liveOpenDate 보다 이만큼 앞서면 믿지 않는다.
  const CHAT_EARLY_SLACK_MS = 10 * 60 * 1000;
  const CHAT_LATE_LIMIT_MS = 30 * 24 * 60 * 60 * 1000;
  // 한 영상 안 재생 위치의 상한(7일). 그 밖의 값은 깨진 채팅으로 본다.
  const PLAYER_TIME_MAX_MS = 7 * 24 * 60 * 60 * 1000;
  // 요청이 실패해 ③으로 떨어진 결과는 잠깐만 기억한다(다음에 다시 잰다).
  const RETRY_AFTER_MS = 60 * 1000;
  const CACHE_MAX = 300;

  const results = new Map(); // videoNo → { at, openAt, part, source, quick, expiresAt }
  const pending = new Map(); // `${videoNo}|full|quick` → Promise
  const chatStarts = new Map(); // videoNo → ms (채팅으로 잰 값, 다른 순회가 넘겨 준 것 포함)
  const details = new Map(); // videoNo → Promise<content|null>

  function remember(map, key, value) {
    if (map.has(key)) map.delete(key);
    map.set(key, value);
    while (map.size > CACHE_MAX) map.delete(map.keys().next().value);
  }

  // "2026-12-20 21:03:11"(KST) 또는 ISO 문자열 → epoch ms. 실패하면 0.
  function parseKst(value) {
    const text = String(value || "").trim();
    if (!text) return 0;
    const at = /T/.test(text)
      ? new Date(text.replace(/([+-]\d{2})(\d{2})$/, "$1:$2")).getTime()
      : new Date(`${text.replace(" ", "T")}+09:00`).getTime();
    return Number.isFinite(at) ? at : 0;
  }

  const normNo = (value) => {
    const text = String(value ?? "").trim();
    return /^\d+$/.test(text) ? text : "";
  };

  // 채팅 목록 → 영상 시작 시각. 모든 채팅이 같은 값을 주지만, 깨진 값 하나에 흔들리지
  // 않게 가운데 값을 쓴다. 쓸 채팅이 없으면 0.
  function startFromChats(list) {
    if (!Array.isArray(list)) return 0;
    const values = [];
    for (const m of list) {
      const sent = Number(m?.messageTime ?? m?.time);
      const played = Number(m?.playerMessageTime);
      if (!Number.isFinite(sent) || sent < 1e12) continue;
      if (!Number.isFinite(played) || played < 0 || played > PLAYER_TIME_MAX_MS) continue;
      values.push(sent - played);
    }
    if (!values.length) return 0;
    values.sort((a, b) => a - b);
    return values[Math.floor(values.length / 2)];
  }

  // 조각 번호(1부터) → 시작 시각.
  function partStartAt(openAt, part) {
    const k = Math.max(1, Math.floor(Number(part) || 1));
    return openAt > 0 ? openAt + (k - 1) * PART_MS : 0;
  }

  // 시작 시각 → 조각 번호(1부터). 조각 시작은 61200초 배수 + 몇 초라 내림으로 센다.
  function partOf(openAt, startAt) {
    if (!(openAt > 0) || !(startAt > 0)) return 1;
    return Math.max(1, Math.floor((startAt - openAt + 60 * 1000) / PART_MS) + 1);
  }

  function plausibleChatStart(openAt, at) {
    if (!(at > 0)) return false;
    if (!(openAt > 0)) return true;
    return at >= openAt - CHAT_EARLY_SLACK_MS && at <= openAt + CHAT_LATE_LIMIT_MS;
  }

  async function getJson(url) {
    const fetchImpl = globalThis.fetch;
    if (typeof fetchImpl !== "function") throw new Error("no-fetch");
    const res = await fetchImpl(url, {
      credentials: "include",
      headers: { accept: "application/json" },
    });
    if (!res?.ok) {
      const error = new Error(`HTTP ${res?.status}`);
      error.status = Number(res?.status) || 0;
      throw error;
    }
    return res.json();
  }

  function getDetail(videoNo) {
    const no = normNo(videoNo);
    if (!no) return Promise.resolve(null);
    if (details.has(no)) return details.get(no);
    const promise = getJson(`${API}/service/v2/videos/${no}`)
      .then((json) => json?.content || null)
      .catch(() => {
        details.delete(no); // 실패는 기억하지 않는다
        return null;
      });
    remember(details, no, promise);
    return promise;
  }

  // 다른 곳에서 이미 받은 상세를 넘겨 다시 받지 않게 한다.
  function noteDetail(videoNo, content) {
    const no = normNo(videoNo);
    if (!no || !content || typeof content !== "object") return;
    remember(details, no, Promise.resolve(content));
  }

  // 같은 채팅을 받는 다른 순회(다시보기 채팅 한 순회 묶음 등)가 넘겨 준다.
  // videoChats 만 넘긴다(previousVideoChats 는 이 영상의 채팅이라는 보장이 없다).
  function noteChats(videoNo, list) {
    const no = normNo(videoNo);
    if (!no || chatStarts.has(no)) return;
    const at = startFromChats(list);
    if (at > 0) remember(chatStarts, no, at);
  }

  // ① 채팅. 반환: { at, failed }
  async function chatStart(no) {
    if (chatStarts.has(no)) return { at: chatStarts.get(no), failed: false };
    let cursor = 0;
    for (let page = 0; page < CHAT_PAGES; page += 1) {
      let content;
      try {
        // eslint-disable-next-line no-await-in-loop
        content = (await getJson(
          `${API}/service/v1/videos/${no}/chats?playerMessageTime=${cursor}&previousVideoChatSize=50`,
        ))?.content || {};
      } catch {
        return { at: 0, failed: true };
      }
      const at = startFromChats(content.videoChats);
      if (at > 0) {
        remember(chatStarts, no, at);
        return { at, failed: false };
      }
      const next = Number(content.nextPlayerMessageTime);
      if (!Number.isFinite(next) || next <= cursor) break;
      cursor = next;
    }
    return { at: 0, failed: false };
  }

  // ② nextVideo 사슬로 조각 번호를 센다. 반환: { part, failed }
  async function chainPart(no, content, openAt) {
    let part = 1;
    let cur = content;
    const seen = new Set([no]);
    for (let step = 0; step < CHAIN_MAX; step += 1) {
      const prev = cur?.nextVideo;
      const prevNo = normNo(prev?.videoNo);
      if (!prevNo || seen.has(prevNo)) break;
      seen.add(prevNo);
      const pv = Number(cur?.livePv);
      const prevPv = Number(prev?.livePv);
      // livePv 가 다르면 다른 방송이다. 상세를 받지 않는다.
      if (!Number.isFinite(pv) || pv !== prevPv) break;
      // 앞 조각의 시작을 이미 정확히 알면 거기서 센다.
      const known = results.get(prevNo);
      if (known && !known.quick && !known.expiresAt && known.openAt === openAt) {
        return { part: part + known.part, failed: false };
      }
      // eslint-disable-next-line no-await-in-loop
      const d = await getDetail(prevNo);
      if (!d) return { part, failed: true };
      if (parseKst(d.liveOpenDate) !== openAt) break;
      part += 1;
      cur = d;
    }
    return { part, failed: false };
  }

  function sameBroadcastBefore(content) {
    const prev = content?.nextVideo;
    const pv = Number(content?.livePv);
    return Boolean(normNo(prev?.videoNo)) && Number.isFinite(pv) && pv === Number(prev?.livePv);
  }

  async function compute(no, opts) {
    let failed = false;
    let content = opts.detail && typeof opts.detail === "object" ? opts.detail : null;
    if (content) noteDetail(no, content);
    else content = await getDetail(no);
    if (!content) return { at: 0, openAt: 0, part: 1, source: "none", failed: true };
    const openAt = parseKst(content.liveOpenDate);
    // 업로드 영상은 liveOpenDate 가 없다 → 실제 방송 시각이 없다.
    if (!(openAt > 0)) return { at: 0, openAt: 0, part: 1, source: "none", failed: false };

    // 빠른 판정: 같은 방송의 앞 영상이 없으면 1부다(사슬도 1을 낸다). 채팅을 받지 않는다.
    //   1부 시작은 liveOpenDate 보다 약 4초 늦지만 카드 시각 같은 표시에는 상관없다.
    if (opts.quick && !sameBroadcastBefore(content)) {
      return { at: openAt, openAt, part: 1, source: "open", quick: true, failed: false };
    }

    const chat = await chatStart(no);
    failed = failed || chat.failed;
    if (chat.at > 0 && plausibleChatStart(openAt, chat.at)) {
      return { at: chat.at, openAt, part: partOf(openAt, chat.at), source: "chat", failed };
    }

    const chain = await chainPart(no, content, openAt);
    failed = failed || chain.failed;
    if (chain.part > 1) {
      return { at: partStartAt(openAt, chain.part), openAt, part: chain.part, source: "chain", failed };
    }
    return { at: openAt, openAt, part: 1, source: "open", failed };
  }

  function cached(no, quick) {
    const hit = results.get(no);
    if (!hit) return null;
    if (hit.expiresAt && hit.expiresAt <= Date.now()) {
      results.delete(no);
      return null;
    }
    if (hit.quick && !quick) return null; // 빠른 판정은 정확한 값을 대신하지 못한다
    return hit;
  }

  // 영상 시작 시각을 낸다. 반환: { at, openAt, part, source }
  //   at     : 이 영상 0초의 실제 시각(ms). 업로드 영상·실패는 0.
  //   openAt : liveOpenDate(원래 방송 시작 시각, ms).
  //   part   : 조각 번호(1부터).
  //   source : "chat" | "chain" | "open" | "none"
  // opts.detail: 이미 받은 상세(content). opts.quick: 같은 방송의 앞 영상이 없으면 채팅을
  //   받지 않고 liveOpenDate 를 쓴다(목록 카드처럼 많이 부를 때).
  function resolve(videoNo, opts = {}) {
    const no = normNo(videoNo);
    if (!no) return Promise.resolve({ at: 0, openAt: 0, part: 1, source: "none" });
    const quick = opts.quick === true;
    const hit = cached(no, quick);
    if (hit) return Promise.resolve(publicResult(hit));
    const key = `${no}|${quick ? "quick" : "full"}`;
    if (pending.has(key)) return pending.get(key);
    const promise = compute(no, { ...opts, quick })
      .catch(() => ({ at: 0, openAt: 0, part: 1, source: "none", failed: true }))
      .then((result) => {
        pending.delete(key);
        const entry = {
          at: result.at,
          openAt: result.openAt,
          part: result.part,
          source: result.source,
          quick: result.quick === true,
          expiresAt: result.failed ? Date.now() + RETRY_AFTER_MS : 0,
        };
        // 빠른 판정 결과가 정확한 값을 덮어쓰지 않게 한다.
        const prev = results.get(no);
        if (!(entry.quick && prev && !prev.quick && !prev.expiresAt)) remember(results, no, entry);
        return publicResult(entry);
      });
    pending.set(key, promise);
    return promise;
  }

  function publicResult(entry) {
    return { at: entry.at, openAt: entry.openAt, part: entry.part, source: entry.source };
  }

  // 이미 낸 값(정확한 값만). 없으면 null.
  function peek(videoNo) {
    const hit = cached(normNo(videoNo), false);
    return hit ? publicResult(hit) : null;
  }

  function reset() {
    results.clear();
    pending.clear();
    chatStarts.clear();
    details.clear();
  }

  globalThis.CheeseVodStartTime = Object.freeze({
    PART_SEC,
    parseKst,
    startFromChats,
    partStartAt,
    partOf,
    resolve,
    peek,
    noteChats,
    noteDetail,
    reset,
  });
})();

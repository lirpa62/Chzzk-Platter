// 배지 채팅 모아보기: 다시보기에서 탭이 숨은 동안 지나간 재생 구간을 돌아왔을 때 채팅 API 로 채운다(MAIN).
//
// 증상: 다시보기를 틀어 두고 다른 탭을 보면 그동안의 배지 채팅이 모아보기에 거의 없다. 원인: 치지직은 탭이 숨으면
//   채팅 줄을 그리지 않고 돌아와도 최근 것만 그리는데, 모아보기는 그려진 줄만 읽는다(실측: 90초에 312개 중 17개).
// - 켜고 끄기는 multiviewBadgeChat.js 가 한다(다시보기 모아보기가 켜져 있을 때만). 넘길 채팅과 값은 라이브와 같이
//   multiviewAchievementBridge.js feedItem 이 정한다(배지 없는 투명 닉네임의 이름은 넘기지 않는다).
// - 실제로 재생한 구간만 받는다. 되감기·건너뛰기로 지나친 곳은 받지 않고, 영상을 옮기면 이전 영상 것은 버린다.
// - 채팅 API 는 앞에서부터만 200개씩 준다. 최근 구간부터 토막 내 거슬러 받고, 목록 한도(150개)만큼 모으거나
//   쪽수 상한에 닿으면 멈춘다(더 오래된 쪽이 빠진다). 실패하면 한 번 더 해 보고 그만둔다(받은 것은 남긴다).
(() => {
  "use strict";
  const root = typeof globalThis !== "undefined" ? globalThis : this;
  if (root.CheeseBadgeChatVodGap) return;

  const HIDE_MARGIN_S = 10; // 숨는 순간 아직 그려지지 않은 채팅(치지직이 조금씩 나눠 그린다)
  const MIN_PLAYED_S = 0.5;
  const RETURN_DELAY_MS = 1000;
  const MAX_PAGES = 120;
  const PAGE_GAP_MS = 200;
  const RETRY_WAIT_MS = 1000;
  const TIMEOUT_MS = 15000;
  const KEEP_MAX = 150;
  const SPAN_S = 300;
  const SPAN_MAX_S = 3600;

  // 겹치거나 맞닿은(1.5초 안) 구간을 하나로 합친다.
  function mergeRanges(ranges) {
    const out = [];
    ranges.slice().sort((a, b) => a.from - b.from).forEach((range) => {
      const last = out[out.length - 1];
      if (last && range.from <= last.to + 1.5) last.to = Math.max(last.to, range.to);
      else out.push({ ...range });
    });
    return out;
  }

  // 숨은 동안 실제로 재생한 구간을 잰다. 위치는 초, 시각은 ms. 보이는 동안에는 이어진 구간의 시작과 지금 위치만 든다.
  function createPlayedTracker() {
    let segmentFrom = null; // 끊기지 않고 재생해 온 구간의 시작
    let lastAt = null;
    let lastWall = 0;
    let hidden = false;
    let hiddenFrom = null; // 채울 구간의 시작
    let hiddenAt = null; // 숨은 위치(그 뒤로 재생하지 않았으면 채울 것이 없다)
    let ranges = [];
    function cut() {
      if (hiddenFrom !== null && lastAt !== null && lastAt > hiddenAt + MIN_PLAYED_S)
        ranges.push({ from: hiddenFrom, to: lastAt });
      hiddenFrom = null;
      hiddenAt = null;
      segmentFrom = null;
      lastAt = null;
    }
    return {
      time(at, wall, rate = 1) {
        if (!Number.isFinite(at) || at < 0) return;
        // 되감기·건너뛰기는 seek 이벤트로 끊지만, 이벤트 없이 위치가 튀어도(영상 교체 등) 이어진 것으로 보지 않는다.
        const limit = ((wall - lastWall) / 1000) * Math.max(rate || 1, 1) + 2;
        if (lastAt !== null && (at < lastAt - 0.1 || at - lastAt > limit)) cut();
        if (segmentFrom === null) {
          segmentFrom = at;
          if (hidden) hiddenFrom = hiddenAt = at;
        }
        lastAt = lastAt === null ? at : Math.max(lastAt, at);
        lastWall = wall;
      },
      cut,
      hide() {
        if (hidden) return;
        hidden = true;
        if (lastAt === null) return;
        hiddenAt = lastAt;
        hiddenFrom = Math.max(segmentFrom, lastAt - HIDE_MARGIN_S);
      },
      // 지금까지의 구간을 꺼내고 보이는 상태로 돌아간다.
      take() {
        const keep = { segmentFrom, lastAt };
        cut();
        ({ segmentFrom, lastAt } = keep);
        hidden = false;
        const out = mergeRanges(ranges);
        ranges = [];
        return out;
      },
      reset() {
        cut();
        ranges = [];
      },
    };
  }

  // ranges 를 최근 것부터 채운다. page(ms) → { list, next } | { end } | null(실패). convert(m) → 넘길 값 | null.
  // 구독권 선물은 받는 사람 역할·투명 닉네임을 그 사람의 채팅으로 알기 때문에 모두 받은 뒤 바꾼다.
  async function fillRanges({ ranges, page, convert, send, alive }) {
    let pages = 0;
    let kept = 0;
    let span = SPAN_S;
    let stop = "";
    const gifts = [];
    const emit = (messages) => {
      const items = messages.map(convert).filter(Boolean);
      kept += items.length;
      if (items.length) send(items);
    };
    for (const range of mergeRanges(ranges).reverse()) {
      let end = range.to;
      while (!stop && end > range.from) {
        // 반 토막이 안 되는 자투리는 함께 받는다.
        const start = end - span < range.from + span / 2 ? range.from : end - span;
        const chunk = [];
        const before = pages;
        for (let cursor = Math.floor(start * 1000); ;) {
          if (pages >= MAX_PAGES) {
            stop = "limit";
            break;
          }
          pages += 1;
          const result = await page(cursor);
          if (!alive()) return { stop: "gone", pages, kept };
          if (!result) stop = "failed";
          if (!result || result.end) break;
          for (const message of result.list) {
            const at = Number(message?.playerMessageTime);
            if (at < start * 1000 || at > end * 1000) continue;
            (Number(message.messageTypeCode) === 12 ? gifts : chunk).push(message);
          }
          if (!(result.next > cursor) || result.next > end * 1000) break;
          cursor = result.next;
        }
        emit(chunk);
        end = start;
        // 한산한 방송은 한 쪽에 몇십 분이 들어온다. 토막을 키워 요청을 줄인다.
        if (pages - before <= 2) span = Math.min(SPAN_MAX_S, span * 2);
        if (!stop && kept >= KEEP_MAX) stop = "enough";
      }
      if (stop) break;
    }
    emit(gifts);
    return { stop: stop || "done", pages, kept };
  }

  const api = Object.freeze({ mergeRanges, createPlayedTracker, fillRanges, MAX_PAGES, KEEP_MAX });
  root.CheeseBadgeChatVodGap = api;
  if (typeof module === "object" && module.exports) module.exports = api;

  const win = root.window;
  if (!win || win !== win.top || win.location?.origin !== "https://chzzk.naver.com") return;
  const doc = win.document;

  const tracker = createPlayedTracker();
  let on = false;
  let videoNo = "";
  let lastVideo = null; // 마지막으로 잰 영상 요소와 그때까지의 불러온 횟수
  let lastLoads = 0;
  const loads = new WeakMap();
  let stale = false;
  let returnTimer = 0;
  let job = null; // { videoNo, ranges, controller }

  const pageVideoNo = () => win.location.pathname.match(/^\/video\/(\d+)/)?.[1] || "";
  // 광고·미리보기는 다른 영상 요소로 재생된다.
  const mainVideo = () => doc.querySelector("video.webplayer-internal-video") || doc.querySelector("video");

  // 영상을 옮겼으면 이전 영상 것을 버린다.
  function checkVideo() {
    const now = pageVideoNo();
    if (now === videoNo) return;
    videoNo = now;
    tracker.reset();
    job?.controller.abort();
    job = null;
    stale = lastVideo !== null; // 주소가 먼저 바뀌면 이전 영상이 잠깐 더 재생된다. 새로 불러올 때까지 재지 않는다
  }

  function onMedia(event) {
    const video = event.target;
    if (video?.tagName !== "VIDEO") return;
    if (event.type === "emptied") loads.set(video, (loads.get(video) || 0) + 1);
    if (video !== mainVideo()) return;
    checkVideo();
    if (!videoNo) return;
    if (event.type === "emptied" || event.type === "seeking") {
      tracker.cut();
      return;
    }
    const count = loads.get(video) || 0;
    if (stale && video === lastVideo && count === lastLoads) return;
    stale = false;
    lastVideo = video;
    lastLoads = count;
    if (!video.seeking) tracker.time(video.currentTime, Date.now(), video.playbackRate);
  }

  const wait = (ms) => new Promise((resolve) => win.setTimeout(resolve, ms));

  async function requestPage(target, cursor) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      await wait(attempt ? RETRY_WAIT_MS : PAGE_GAP_MS);
      if (target.controller.signal.aborted) return null;
      const timeout = new AbortController();
      const cancel = () => timeout.abort();
      const timer = win.setTimeout(cancel, TIMEOUT_MS);
      target.controller.signal.addEventListener("abort", cancel, { once: true });
      try {
        // 페이지의 fetch 를 쓴다: commentBlock.js 가 이 응답에서 차단한 사용자의 채팅을 뺀다.
        const response = await win.fetch(
          `https://api.chzzk.naver.com/service/v1/videos/${target.videoNo}/chats?playerMessageTime=${cursor}`,
          { credentials: "include", headers: { accept: "application/json" }, signal: timeout.signal },
        );
        if (response.status === 400) return { end: true }; // 영상 끝을 지난 위치
        if (response.ok) {
          const content = (await response.json())?.content;
          if (content) return { list: Array.isArray(content.videoChats) ? content.videoChats : [], next: Number(content.nextPlayerMessageTime) };
        }
        // 요청이 많다·권한 없음은 다시 해도 같다.
        if ([401, 403, 404, 429].includes(response.status)) return null;
      } catch {
        // 아래에서 한 번 더 해 본다.
      } finally {
        win.clearTimeout(timer);
        target.controller.signal.removeEventListener("abort", cancel);
      }
    }
    return null;
  }

  async function run(target) {
    const bridge = root.CheeseMultiviewAchievementBridge;
    const alive = () => job === target && on && pageVideoNo() === target.videoNo;
    while (alive() && target.ranges.length && bridge?.feedItem) {
      const blocked = bridge.vodBlockedUsers();
      await fillRanges({
        ranges: target.ranges.splice(0),
        alive,
        page: (cursor) => requestPage(target, cursor),
        convert: (message) => {
          if (blocked?.has(message.userIdHash)) return null;
          try {
            return bridge.feedItem(message);
          } catch {
            return null;
          }
        },
        send: (items) => win.postMessage(
          { source: "cheese-badge-chat-main", type: "chats", channelId: target.videoNo, late: false, items }, win.location.origin),
      });
    }
    if (job === target) job = null;
  }

  function onReturn() {
    returnTimer = 0;
    checkVideo();
    const ranges = tracker.take();
    if (!on || !videoNo || !ranges.length || !doc.querySelector("aside#vod-aside")) return;
    if (job) {
      job.ranges.push(...ranges); // 앞서 채우던 것이 끝나면 이어서
      return;
    }
    job = { videoNo, ranges, controller: new AbortController() };
    void run(job);
  }

  function onVisibility() {
    win.clearTimeout(returnTimer);
    checkVideo();
    if (doc.hidden) tracker.hide();
    else returnTimer = win.setTimeout(onReturn, RETURN_DELAY_MS);
  }

  const MEDIA_EVENTS = ["timeupdate", "seeking", "seeked", "emptied"];
  function turn(next) {
    if (on === next) return;
    on = next;
    const method = on ? "addEventListener" : "removeEventListener";
    MEDIA_EVENTS.forEach((type) => doc[method](type, onMedia, true));
    doc[method]("visibilitychange", onVisibility);
    win.clearTimeout(returnTimer);
    tracker.take();
    tracker.reset();
    job?.controller.abort();
    job = null;
    videoNo = on ? pageVideoNo() : "";
    lastVideo = null;
    stale = false;
    if (on && doc.hidden) tracker.hide();
  }

  win.addEventListener("message", (event) => {
    const data = event.data;
    if (event.source !== win || data?.source !== "cheese-badge-chat" || data.type !== "feed" || data.vod !== true) return;
    turn(data.on === true);
  });
  win.postMessage({ source: "cheese-badge-vod-gap", type: "ready" }, "*");
})();

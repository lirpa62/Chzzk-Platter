const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
require("../src/verifiedMark.js");
const SOURCES = require("../src/multiviewSources.js");

const id = (n) => n.toString(16).padStart(32, "0");
const row = (n) => ({ channelId: id(n), channelName: `채널${n}` });

async function withApi(handler, run) {
  const previous = global.chrome;
  global.chrome = { runtime: { sendMessage: async ({ url }) => {
    const content = await handler(new URL(url));
    return { ok: true, content };
  } } };
  try { return await run(); } finally { global.chrome = previous; }
}

async function test(name, run) {
  await run();
  console.log(`  PASS ${name}`);
}

(async () => {
  await test("401 응답만 로그인 필요로 구분한다", async () => {
    assert.equal(SOURCES.isLoginRequiredError(new Error("HTTP 401")), true);
    assert.equal(SOURCES.isLoginRequiredError(new Error("HTTP 403")), false);
    assert.equal(SOURCES.isLoginRequiredError(new Error("HTTP 500")), false);
  });

  await test("프로필 이미지는 작은 리사이즈본을 요청한다", async () => {
    const original = "https://nng-phinf.pstatic.net/profile.png?type=f120_120_na&v=1";
    const avatar = new URL(SOURCES.profileThumb(original));
    assert.equal(avatar.searchParams.get("type"), "f60_60_na");
    assert.equal(avatar.searchParams.get("v"), "1");
    assert.equal(new URL(SOURCES.profileThumb(original, 240)).searchParams.get("type"), "f240_240_na");
    assert.equal(SOURCES.profileThumb("javascript:alert(1)"), "");
  });

  await test("다시보기 지표 포맷은 조회수·재생 시간·상대 시각을 처리한다", async () => {
    assert.equal(SOURCES.formatCompactCount(12345), "1.2만");
    assert.equal(SOURCES.formatVideoDuration(28020), "7:47:00");
    assert.equal(SOURCES.formatVideoDuration(466), "7:46");
    assert.equal(SOURCES.formatRelativeTime(1_000_000_000_000, 1_000_000_120_000), "2분 전");
  });

  await test("다시보기 날짜는 24시간까지 상대 시각, 이후 MM.DD로 표시한다", async () => {
    const now = new Date(2026, 8, 27, 12).getTime();
    assert.equal(SOURCES.formatVideoDate(now - 23 * 60 * 60 * 1000, now), "23시간 전");
    const yesterday = new Date(now - 24 * 60 * 60 * 1000);
    assert.equal(SOURCES.formatVideoDate(yesterday.getTime(), now),
      `${String(yesterday.getMonth() + 1).padStart(2, "0")}.${String(yesterday.getDate()).padStart(2, "0")}`);
  });

  await test("다시보기 시청 위치를 보존하고 진행률을 계산한다", async () => {
    const video = SOURCES.normalizeVideo({
      video: { videoNo: "123", duration: 3600, watchTimeline: { currentTime: 1200 } },
    });
    assert.equal(video.watchTimeline.currentTime, 1200);
    assert.ok(Math.abs(SOURCES.getWatchTimelinePercent(video) - 100 / 3) < 1e-9);
    assert.equal(SOURCES.getWatchTimelinePercent({ watchTimeline: "00:15", duration: 60 }), 25);
    assert.equal(SOURCES.getWatchTimelinePercent({ watchTimeline: 0, duration: 0 }), null);
  });

  await test("다시보기 검색 고르기는 치지직 검색과 같은 정렬 3가지·영상 길이 6가지", async () => {
    const markup = SOURCES.videoSearchControlsMarkup("setup");
    assert.match(markup, /cheese-search-control cheese-search-sort-trigger/);
    for (const value of ["RELEVANCE_DESC", "DATE_DESC", "PLAY_COUNT_DESC"]) assert.match(markup, new RegExp(`data-video-search-sort="${value}"`));
    for (const value of ["ALL", "UNDER_3_MINUTES", "MINUTES_3_TO_20", "MINUTES_20_TO_60", "HOURS_1_TO_3", "OVER_3_HOURS"]) {
      assert.match(markup, new RegExp(`data-video-search-time="${value}"`));
    }
    assert.doesNotMatch(markup, /cheese-search-options|data-video-rerank-pool|라이브 시청자/, "예전 재정렬 설정(후보 수·점수 비중)은 없다");
  });

  await test("공용 정렬은 시청자·이름·시작 시각·원본 순서를 구분한다", async () => {
    const rows = [
      { ...row(1), channelName: "가", viewers: 10, openedAt: 200, recommendationRank: 2 },
      { ...row(2), channelName: "다", viewers: 30, openedAt: 100, recommendationRank: 0 },
      { ...row(3), channelName: "나", viewers: 20, openedAt: 0, recommendationRank: 1 },
    ];
    const ids = (mode) => SOURCES.sortRows(rows, mode).map((item) => item.channelId);
    assert.deepEqual(ids("viewers"), [id(2), id(3), id(1)]);
    assert.deepEqual(ids("viewers-asc"), [id(1), id(3), id(2)]);
    assert.deepEqual(ids("name-asc"), [id(1), id(3), id(2)]);
    assert.deepEqual(ids("name-desc"), [id(2), id(3), id(1)]);
    assert.deepEqual(ids("recent"), [id(1), id(2), id(3)]);
    assert.deepEqual(ids("oldest"), [id(2), id(1), id(3)]);
    assert.deepEqual(ids("recommended"), [id(2), id(3), id(1)]);
    assert.deepEqual(ids("custom"), [id(1), id(2), id(3)]);
    assert.deepEqual(rows.map((item) => item.channelId), [id(1), id(2), id(3)]);
    assert.equal(SOURCES.normalize(row(1), { openDate: "2026-09-24 10:30:00" }).openedAt,
      new Date("2026-09-24T10:30:00").getTime());
    assert.equal(SOURCES.normalize(row(1), { openDate: "invalid" }).openedAt, 0);
  });

  await test("저장된 즐겨찾기·그룹 순서가 커스텀 정렬로 제공된다", async () => {
    await withApi((url) => ({ followingList: (url.searchParams.get("sortType") === "OLDEST"
      ? [2, 1, 3] : [1, 2, 3]).map((n) => ({
      channelId: id(n), channel: row(n), streamer: { openLive: true },
      liveInfo: { liveTitle: `방송${n}`, concurrentUserCount: n * 10 },
    })) }), async () => {
      global.chrome.storage = { local: { get: async () => ({
        cheeseFollowFavorites: [id(1), id(2)],
        cheeseFollowFavOrder: [id(2), id(1)],
        cheeseFollowCustomGroups: [{ id: "g1", name: "친구", manualOrder: true,
          channelIds: [id(3)] }],
      }) } };
      const sections = await SOURCES.loadCustomSections();
      assert.deepEqual(sections[0].rows.map((item) => item.channelId), [id(2), id(1)]);
      assert.equal(SOURCES.hasCustomOrder(sections, "fav"), true);
      assert.equal(SOURCES.hasCustomOrder(sections, "group:g1"), true);
      assert.equal(SOURCES.hasCustomOrder(sections, "rest"), false);
      assert.deepEqual(SOURCES.sortSections(sections, "custom")[0].rows,
        sections[0].rows);
      const latest = await SOURCES.loadCustomSections("LATEST");
      assert.deepEqual(SOURCES.sortSections(latest, "recent", true)[0].rows
        .map((item) => item.channelId), [id(1), id(2)],
      "시작 시각이 없어도 API 최신순이 수동 즐겨찾기 순서를 대체해야 한다");
      const oldest = await SOURCES.loadCustomSections("OLDEST");
      assert.deepEqual(SOURCES.sortSections(oldest, "oldest", true)[0].rows
        .map((item) => item.channelId), [id(2), id(1)]);
    });
  });

  await test("친밀도 구역의 점수 순서는 커스텀 정렬로 취급한다", async () => {
    const previousAffinity = global.CheeseChannelAffinity;
    const previousData = global.CheeseChannelAffinityData;
    try {
      // 실제 점수 계산을 쓴다. 가짜로 바꾸면 가중치 순서를 빠뜨려 점수가 0 이 되는 문제를 못 잡는다.
      delete require.cache[require.resolve("../src/channelAffinity.js")];
      require("../src/channelAffinity.js");
      global.CheeseChannelAffinityData = { collectMetrics: async () => ({
        [id(1)]: { logPower: 10 }, [id(2)]: { logPower: 20 },
      }) };
      await withApi(() => ({ followingList: [1, 2].map((n) => ({
        channelId: id(n), channel: row(n), streamer: { openLive: true },
        liveInfo: { liveTitle: `방송${n}` },
      })) }), async () => {
        global.chrome.storage = { local: { get: async (keys) =>
          [].concat(keys).includes("cheeseFollowAffinityOn") ? { cheeseFollowAffinityOn: true } : {} } };
        const sections = await SOURCES.loadCustomSections();
        const affinity = sections.find((section) => section.id === "affinity");
        assert.ok(affinity);
        assert.equal(SOURCES.hasCustomOrder(sections, "affinity"), true);
        assert.deepEqual(affinity.rows.map((item) => item.channelId), [id(2), id(1)]);
      });
    } finally {
      global.CheeseChannelAffinity = previousAffinity;
      global.CheeseChannelAffinityData = previousData;
    }
  });

  await test("전용 팔로잉 구역은 사이드바 배치·그룹 순서를 따른다", async () => {
    await withApi(() => ({ followingList: [1, 2, 3, 4].map((n) => ({
      channelId: id(n), channel: row(n), streamer: { openLive: true },
      liveInfo: { liveTitle: `방송${n}` },
    })) }), async () => {
      const stored = {
        cheeseFollowFavorites: [id(1)],
        cheeseFollowCustomGroups: [
          { id: "a", name: "가", channelIds: [id(2)] },
          { id: "b", name: "나", channelIds: [id(3)] },
        ],
      };
      global.chrome.storage = { local: { get: async () => stored } };
      const ids = async () => (await SOURCES.loadCustomSections()).map((section) => section.id);
      assert.deepEqual(await ids(), ["fav", "group:a", "group:b", "rest"], "설정이 없으면 즐겨찾기부터");
      stored.cheeseFollowGroupOrder = ["custom:b", "custom:a"];
      assert.deepEqual(await ids(), ["fav", "group:b", "group:a", "rest"], "저장된 그룹 순서를 따른다");
      stored.cheeseFollowGroupPlacement = "groups-first";
      assert.deepEqual(await ids(), ["group:b", "group:a", "fav", "rest"], "저장된 배치를 따른다");
      stored.cheeseFollowGroupPlacement = "following-first-favorites";
      assert.deepEqual(await ids(), ["rest", "fav", "group:b", "group:a"], "나머지를 먼저 보여도 다른 구역 채널을 빼앗지 않는다");
      const previousAffinity = global.CheeseChannelAffinity;
      const previousData = global.CheeseChannelAffinityData;
      try {
        delete require.cache[require.resolve("../src/channelAffinity.js")];
        require("../src/channelAffinity.js");
        global.CheeseChannelAffinityData = { collectMetrics: async () => ({ [id(4)]: { logPower: 10 } }) };
        stored.cheeseFollowAffinityOn = true;
        delete stored.cheeseFollowGroupPlacement;
        assert.deepEqual(await ids(), ["fav", "group:b", "group:a", "affinity"], "친밀도 자리를 정하지 않으면 나머지 자리 앞");
        stored.cheeseFollowAffinityIndex = 0;
        assert.equal((await ids())[0], "affinity", "저장된 친밀도 자리를 따른다");
      } finally {
        global.CheeseChannelAffinity = previousAffinity;
        global.CheeseChannelAffinityData = previousData;
      }
    });
  });

  await test("첫 페이지와 다음 커서를 저장한다", async () => {
    const pager = SOURCES.createLivePager({
      fetchPage: async () => ({ rows: [row(1), row(2)], next: {
        concurrentUserCount: 20, liveId: 200,
      } }),
    });
    const state = await pager.loadFirst();
    assert.deepEqual(state.rows.map((item) => item.channelId), [id(1), id(2)]);
    assert.deepEqual(pager.next, { concurrentUserCount: "20", liveId: "200" });
    assert.equal(pager.done, false);
  });

  await test("정렬별 라이브 요청은 동일한 커서 필드와 정렬값을 유지한다", async () => {
    for (const [mode, sortType] of Object.entries({
      viewers: "POPULAR", "viewers-asc": "UNPOPULAR",
      recent: "LATEST", recommended: "RECOMMEND",
    })) {
      assert.equal(SOURCES.serverSortType("all", mode), sortType);
      assert.equal(SOURCES.serverSortType("live", mode), sortType);
      const url = new URL(SOURCES.livePageUrl({ concurrentUserCount: 787,
        liveId: 21261965 }, sortType));
      assert.equal(url.searchParams.get("sortType"), sortType);
      assert.equal(url.searchParams.get("concurrentUserCount"), "787");
      assert.equal(url.searchParams.get("liveId"), "21261965");
      assert.equal(url.searchParams.get("size"), "40");
      const calls = [];
      await withApi((request) => { calls.push(request); return {
        data: [{ channel: row(1), concurrentUserCount: 10 }],
        page: { next: calls.length === 1
          ? { concurrentUserCount: 787, liveId: 21261965 } : null },
      }; }, async () => {
        const pager = SOURCES.createLivePager({ sortType });
        await pager.loadFirst();
        await pager.loadNext();
        assert.equal(pager.done, true);
      });
      assert.equal(calls.length, 2);
      assert.equal(calls[0].searchParams.get("sortType"), sortType);
      assert.equal(calls[1].searchParams.get("sortType"), sortType);
      assert.equal(calls[1].searchParams.get("liveId"), "21261965");
    }
    assert.equal(SOURCES.serverSortType("all", "oldest"), "POPULAR");
    assert.equal(SOURCES.serverSortType("search", "recent"), null);
    assert.throws(() => SOURCES.livePageUrl(null, "OLDEST"), /invalid-sort/);
  });

  await test("팔로잉 정렬은 API 순서를 그대로 쓰고 허용된 값만 요청한다", async () => {
    for (const [mode, sortType] of Object.entries({
      viewers: "POPULAR", "viewers-asc": "UNPOPULAR", recent: "LATEST",
      oldest: "OLDEST", recommended: "RECOMMEND",
    })) {
      assert.equal(SOURCES.serverSortType("following", mode), sortType);
      await withApi((url) => {
        assert.equal(url.searchParams.get("sortType"), sortType);
        return { followingList: [2, 1].map((n) => ({
          channelId: id(n), channel: row(n), streamer: { openLive: true },
          liveInfo: { liveTitle: `방송${n}`, concurrentUserCount: n * 10 },
        })) };
      }, async () => {
        const rows = await SOURCES.loadFollowing(sortType);
        assert.deepEqual(SOURCES.sortRows(rows, mode, true).map((item) => item.channelId),
          [id(2), id(1)]);
        if (sortType === "POPULAR") {
          assert.deepEqual(SOURCES.sortRows(rows, "viewers").map((item) => item.channelId),
            [id(2), id(1)]);
          assert.deepEqual(SOURCES.sortRows(rows.slice().reverse(), "viewers")
            .map((item) => item.channelId), [id(2), id(1)],
          "전용 팔로잉의 로컬 정렬은 API 행의 원래 순서와 독립적이어야 한다");
        }
      });
    }
    await assert.rejects(SOURCES.loadFollowing("INVALID"), /invalid-sort/);
  });

  await test("다음 페이지는 순서를 유지하며 channelId 중복을 제거한다", async () => {
    let page = 0;
    const pager = SOURCES.createLivePager({ fetchPage: async (cursor) => {
      page += 1;
      if (!cursor) return { rows: [row(1), row(2)], next: {
        concurrentUserCount: 10, liveId: 100,
      } };
      return { rows: [row(2), row(3)], next: null };
    } });
    await pager.loadFirst();
    await pager.loadNext();
    assert.equal(page, 2);
    assert.deepEqual(pager.rows.map((item) => item.channelId), [id(1), id(2), id(3)]);
    assert.equal(pager.done, true);
    await pager.loadNext();
    assert.equal(page, 2, "마지막 페이지 뒤에 다시 요청했다");
  });

  await test("서버가 같은 커서를 반복하면 추가 요청을 멈춘다", async () => {
    let calls = 0;
    const cursor = { concurrentUserCount: 10, liveId: 100 };
    const pager = SOURCES.createLivePager({ fetchPage: async () => {
      calls += 1;
      return { rows: [row(calls)], next: cursor };
    } });
    await pager.loadFirst();
    await pager.loadNext();
    assert.equal(pager.done, true);
    await pager.loadNext();
    assert.equal(calls, 2);
  });

  await test("빈 첫 페이지도 다음 커서가 있으면 다음 페이지로 간다", async () => {
    const cursors = [];
    const pager = SOURCES.createLivePager({ fetchPage: async (cursor) => {
      cursors.push(cursor);
      return cursor
        ? { rows: [row(1)], next: null }
        : { rows: [], next: { concurrentUserCount: 10, liveId: 100 } };
    } });
    await pager.loadFirst();
    await pager.loadFirst();
    await pager.loadNext();
    assert.deepEqual(cursors, [null, { concurrentUserCount: "10", liveId: "100" }]);
    assert.deepEqual(pager.rows.map((item) => item.channelId), [id(1)]);
  });

  await test("동시에 누른 loadNext는 한 요청만 공유한다", async () => {
    let resolveNext;
    let calls = 0;
    const pager = SOURCES.createLivePager({ fetchPage: async (cursor) => {
      calls += 1;
      if (!cursor) return { rows: [row(1)], next: {
        concurrentUserCount: 9, liveId: 90,
      } };
      return new Promise((resolve) => { resolveNext = resolve; });
    } });
    await pager.loadFirst();
    const one = pager.loadNext();
    const two = pager.loadNext();
    assert.equal(one, two);
    resolveNext({ rows: [row(2)], next: null });
    await Promise.all([one, two]);
    assert.equal(calls, 2);
  });

  await test("stale 응답은 새로 고친 pager를 덮지 않는다", async () => {
    const pending = [];
    const pager = SOURCES.createLivePager({ fetchPage: () =>
      new Promise((resolve) => pending.push(resolve)) });
    const oldRequest = pager.loadFirst();
    const newRequest = pager.loadFirst(true);
    pending[1]({ rows: [row(2)], next: null });
    await newRequest;
    pending[0]({ rows: [row(1)], next: null });
    await oldRequest;
    assert.deepEqual(pager.rows.map((item) => item.channelId), [id(2)]);
  });

  await test("다음 페이지 실패는 기존 목록을 보존하고 재시도할 수 있다", async () => {
    let nextAttempts = 0;
    const pager = SOURCES.createLivePager({ fetchPage: async (cursor) => {
      if (!cursor) return { rows: [row(1)], next: {
        concurrentUserCount: 8, liveId: 80,
      } };
      nextAttempts += 1;
      if (nextAttempts === 1) throw new Error("temporary");
      return { rows: [row(2)], next: null };
    } });
    await pager.loadFirst();
    await pager.loadNext();
    assert.deepEqual(pager.rows.map((item) => item.channelId), [id(1)]);
    assert.match(String(pager.error), /temporary/);
    await pager.loadNext();
    assert.deepEqual(pager.rows.map((item) => item.channelId), [id(1), id(2)]);
  });

  await test("팔로잉 다시보기는 nextNo 페이지와 영상 단위 중복 제거를 지원한다", async () => {
    const calls = [];
    await withApi((url) => {
      calls.push(url);
      assert.equal(url.pathname, "/service/v2/home/following/videos");
      assert.equal(url.searchParams.get("size"), "50");
      const page = calls.length;
      return {
        data: [1, page === 1 ? 2 : 1].map((n) => ({
          video: { videoNo: String(n), videoTitle: `다시보기${n}`, thumbnailImageUrl: "https://img.test/{type}.jpg" },
          channel: { channelId: id(n), channelName: `채널${n}`, channelImageUrl: `https://img.test/${n}.png` },
        })),
        page: { next: page === 1 ? { nextNo: "2103509840029549570" } : null, prev: null },
      };
    }, async () => {
      const pager = SOURCES.createFollowingVideoPager();
      await pager.loadFirst();
      assert.equal(pager.next, "2103509840029549570");
      await pager.loadNext();
      assert.equal(calls[1].searchParams.get("nextNo"), "2103509840029549570");
      assert.deepEqual(pager.rows.map((item) => item.videoNo), ["1", "2"]);
      assert.equal(pager.rows[0].channelId, "video:1");
      assert.equal(pager.rows[0].ownerChannelId, id(1));
      assert.equal(pager.rows[0].liveImageUrl, "https://img.test/480.jpg");
      assert.equal(pager.done, true);
    });
  });

  await test("전체 다시보기는 인기·최신 정렬과 채널 다시보기 PAGE API를 사용한다", async () => {
    const calls = [];
    await withApi((url) => {
      calls.push(url);
      if (url.pathname === "/service/v1/home/videos") {
        return { data: [{ video: { videoNo: "123", videoTitle: "전체 영상" }, channel: row(1) }] };
      }
      return { data: [{ videoNo: "456", videoTitle: "채널 영상" }] };
    }, async () => {
      for (const sortType of ["POPULAR", "LATEST"]) {
        const pager = SOURCES.createAllVideoPager(sortType);
        await pager.loadFirst();
        assert.equal(calls.at(-1).pathname, "/service/v1/home/videos");
        assert.equal(calls.at(-1).searchParams.get("sortType"), sortType);
        assert.equal(calls.at(-1).searchParams.get("size"), "50");
      }
      const channel = { channelId: id(8), channelName: "채널8", channelImageUrl: "https://img.test/p.png" };
      const pager = SOURCES.createChannelVideoPager(channel);
      await pager.loadFirst();
      const url = calls.at(-1);
      assert.equal(url.pathname, `/service/v1/channels/${id(8)}/videos`);
      assert.equal(url.searchParams.get("sortType"), "LATEST");
      assert.equal(url.searchParams.get("pagingType"), "PAGE");
      assert.equal(url.searchParams.get("size"), "50");
      assert.equal(url.searchParams.get("page"), "0");
      assert.equal(pager.rows[0].ownerChannelId, id(8));
      assert.equal(pager.rows[0].channelName, "채널8");
    });
  });

  await test("인기·최신 다시보기는 복합 커서를 이어 읽고 업로드도 포함한다", async () => {
    const calls = [];
    await withApi((url) => {
      calls.push(url);
      const first = !url.searchParams.has("videoNo") && !url.searchParams.has("nextNo");
      const latest = url.searchParams.get("sortType") === "LATEST";
      if (first) return {
        data: [
          { video: { videoNo: latest ? "11" : "1", videoTitle: "업로드 영상", videoType: "UPLOAD" }, channel: row(1) },
          { video: { videoNo: latest ? "12" : "2", videoTitle: "다시보기", videoType: "REPLAY" }, channel: row(2) },
        ],
        page: { next: latest ? { publishDateAt: "20260925120000", videoNo: "12" } : { readCount: "9000", videoNo: "2" } },
      };
      return { data: [{ video: { videoNo: latest ? "13" : "3", videoTitle: "다음 영상", videoType: "UPLOAD" }, channel: row(3) }], page: { next: null } };
    }, async () => {
      for (const sortType of ["POPULAR", "LATEST"]) {
        const pager = SOURCES.createAllVideoPager(sortType);
        await pager.loadFirst();
        assert.equal(pager.rows.length, 2);
        assert.equal(pager.rows[0].videoType, "UPLOAD");
        await pager.loadNext();
        const second = calls.at(-1);
        assert.equal(second.searchParams.get("sortType"), sortType);
        assert.equal(second.searchParams.get("size"), "50");
        if (sortType === "POPULAR") {
          assert.equal(second.searchParams.get("readCount"), "9000");
          assert.equal(second.searchParams.get("videoNo"), "2");
        } else {
          assert.equal(second.searchParams.get("publishDateAt"), "20260925120000");
          assert.equal(second.searchParams.get("videoNo"), "12");
        }
        assert.equal(pager.rows.length, 3);
        assert.equal(pager.rows.at(-1).videoType, "UPLOAD");
        assert.equal(pager.done, true);
      }
    });
  });

  await test("채널 다시보기 페이지는 업로드 포함 후에도 원본 페이지 기준으로 이어진다", async () => {
    const calls = [];
    await withApi((url) => {
      calls.push(url);
      const page = Number(url.searchParams.get("page"));
      const data = page === 0
        ? Array.from({ length: 50 }, (_, index) => ({
          videoNo: String(index + 1),
          videoTitle: `영상${index + 1}`,
          videoType: index === 0 ? "UPLOAD" : "REPLAY",
        }))
        : [{ videoNo: "51", videoTitle: "마지막 다시보기", videoType: "REPLAY" }];
      return { data, totalPages: 2 };
    }, async () => {
      const channel = { channelId: id(8), channelName: "채널8" };
      const pager = SOURCES.createChannelVideoPager(channel);
      await pager.loadFirst();
      assert.equal(pager.rows.length, 50);
      assert.equal(pager.rows[0].videoType, "UPLOAD");
      assert.equal(pager.next, "1");
      await pager.loadNext();
      assert.equal(calls[1].searchParams.get("page"), "1");
      assert.equal(pager.rows.length, 51);
      assert.equal(pager.rows.at(-1).videoNo, "51");
      assert.equal(pager.done, true);
    });
  });

  await test("채널 검색 및 현재 계정의 다시보기 즐겨찾기를 정규화한다", async () => {
    const previous = global.chrome;
    global.chrome = {
      runtime: { sendMessage: async ({ url }) => ({ ok: true, content: {
        data: [{ channel: { ...row(9), channelImageUrl: "https://img.test/a.png", verifiedMark: true } }],
      } }) },
      storage: { local: { get: async () => ({
        cheeseVideoVaultActiveAccount: id(99),
        [`cheeseVideoVault:${id(99)}`]: [{ videoNo: "789", title: "보관한 다시보기", thumb: "https://img.test/v.jpg", channelId: id(9), channelName: "채널9", channelImageUrl: "https://img.test/p.png", adult: true }],
      }) } },
    };
    try {
      const search = await SOURCES.searchChannelsPage("채널", 0);
      assert.equal(search.rows[0].channelId, id(9));
      assert.equal(search.rows[0].verifiedMark, true);
      const favorites = await SOURCES.loadVideoVaultFavorites();
      assert.equal(favorites[0].channelId, "video:789");
      assert.equal(favorites[0].ownerChannelId, id(9));
      assert.equal(favorites[0].liveTitle, "보관한 다시보기");
      assert.equal(favorites[0].adult, true);
    } finally {
      global.chrome = previous;
    }
  });

  await test("다시보기 검색은 v2 API 의 서버 정렬·길이 필터를 쓰고 받은 순서 그대로 둔다", async () => {
    const previous = global.chrome;
    const requests = [];
    const stored = {};
    global.chrome = {
      runtime: { sendMessage: async ({ url }) => {
        const parsed = new URL(url);
        requests.push(parsed);
        const offset = Number(parsed.searchParams.get("offset"));
        return { ok: true, content: offset === 0
          ? { data: [
              { video: { videoNo: "801", videoTitle: "다른 게임", videoType: "UPLOAD", readCount: 900000 }, channel: row(8) },
              { video: { videoNo: "802", videoTitle: "고양이 모험", videoType: "REPLAY", readCount: 1 }, channel: row(2) },
            ], page: { next: { offset: 50 } } }
          : { data: [{ video: { videoNo: "803", videoTitle: "고양이 2" }, channel: row(3) }], page: { next: null } } };
      } },
      storage: { local: {
        get: async () => ({ ...stored }),
        set: async (values) => Object.assign(stored, values),
      } },
    };
    try {
      const pager = SOURCES.createVideoSearchPager("고양이");
      await pager.loadFirst();
      assert.equal(requests[0].pathname, "/service/v2/search/videos");
      assert.equal(requests[0].searchParams.get("keyword"), "고양이");
      assert.equal(requests[0].searchParams.get("offset"), "0");
      assert.equal(requests[0].searchParams.get("size"), "50");
      assert.equal(requests[0].searchParams.get("sort"), "RELEVANCE_DESC");
      assert.equal(requests[0].searchParams.get("playTime"), "ALL");
      assert.deepEqual(pager.rows.map((item) => item.videoNo), ["801", "802"], "서버가 준 순서 그대로");
      assert.equal(pager.rows[0].videoType, "UPLOAD");
      assert.equal(pager.done, false);
      await pager.loadNext();
      assert.equal(requests[1].searchParams.get("offset"), "50");
      assert.deepEqual(pager.rows.map((item) => item.videoNo), ["801", "802", "803"]);
      assert.equal(pager.done, true);
      // 고른 값은 기억하고, 다음 pager 가 그 값으로 묻는다
      const saved = await SOURCES.saveVideoSearchSettings({ sort: "PLAY_COUNT_DESC", playTime: "OVER_3_HOURS" });
      assert.deepEqual(saved, { sort: "PLAY_COUNT_DESC", playTime: "OVER_3_HOURS", period: "ALL" });
      assert.deepEqual(stored.cheeseVideoSearchOptions, saved);
      const next = SOURCES.createVideoSearchPager("고양이");
      await next.loadFirst();
      assert.equal(requests.at(-1).searchParams.get("sort"), "PLAY_COUNT_DESC");
      assert.equal(requests.at(-1).searchParams.get("playTime"), "OVER_3_HOURS");
      assert.deepEqual(SOURCES.normalizeVideoSearchOptions({ sort: "score", playTime: "x" }), { sort: "RELEVANCE_DESC", playTime: "ALL", period: "ALL" }, "모르는 값은 기본값");
      assert.equal(requests.at(-1).searchParams.has("startDate"), false, "전체 기간이면 날짜를 넘기지 않는다");
      // 기간: 직접 고른 날짜는 그날 0시 ~ 끝(KST), 날짜가 없으면 전체 기간
      require("../src/searchDateRange.js");
      const custom = SOURCES.createVideoSearchPager("고양이", { period: "CUSTOM", start: "2026-09-01", end: "2026-09-30" });
      await custom.loadFirst();
      assert.equal(requests.at(-1).searchParams.get("startDate"), "2026-09-01 00:00:00");
      assert.equal(requests.at(-1).searchParams.get("endDate"), "2026-09-30 23:59:59");
      const week = SOURCES.createVideoSearchPager("고양이", { period: "WEEK" });
      await week.loadFirst();
      const span = Date.parse(requests.at(-1).searchParams.get("endDate").replace(" ", "T") + "Z") - Date.parse(requests.at(-1).searchParams.get("startDate").replace(" ", "T") + "Z");
      assert.ok(Math.abs(span - 7 * 86400000) < 5000, "1주 = 지금부터 7일");
      assert.deepEqual(SOURCES.normalizeVideoSearchOptions({ period: "CUSTOM", start: "2026-09-30", end: "2026-09-01" }).period, "ALL", "거꾸로 된 날짜는 전체 기간");
    } finally {
      global.chrome = previous;
    }
  });

  await test("다시보기 즐겨찾기는 50개씩 페이지네이션한다", async () => {
    const previous = global.chrome;
    const favorites = Array.from({ length: 51 }, (_, index) => ({
      videoNo: String(index + 1),
      title: `보관 다시보기${index + 1}`,
      channelId: id(9),
      channelName: "채널9",
    }));
    global.chrome = {
      storage: { local: { get: async (key) => key === "cheeseVideoVaultActiveAccount"
        ? { cheeseVideoVaultActiveAccount: id(99) }
        : { [`cheeseVideoVault:${id(99)}`]: favorites } } },
    };
    try {
      const pager = SOURCES.createVideoVaultFavoritesPager();
      await pager.loadFirst();
      assert.equal(pager.rows.length, 50);
      assert.equal(pager.next, "50");
      await pager.loadNext();
      assert.equal(pager.rows.length, 51);
      assert.equal(pager.done, true);
    } finally {
      global.chrome = previous;
    }
  });

  await test("TTL 만료 뒤 첫 페이지를 새로 고친다", async () => {
    let now = 100;
    let calls = 0;
    const pager = SOURCES.createLivePager({ ttlMs: 20, now: () => now,
      fetchPage: async () => ({ rows: [row(++calls)], next: null }) });
    await pager.loadFirst();
    await pager.loadFirst();
    assert.equal(calls, 1);
    now = 121;
    await pager.loadFirst();
    assert.equal(calls, 2);
    assert.deepEqual(pager.rows.map((item) => item.channelId), [id(2)]);
  });

  await test("실제 커서 필드만 URLSearchParams로 이스케이프한다", async () => {
    const url = new URL(SOURCES.livePageUrl({
      concurrentUserCount: "12&unexpected=1",
      liveId: "345",
      ignored: "value",
    }));
    assert.equal(url.searchParams.get("concurrentUserCount"), "12&unexpected=1");
    assert.equal(url.searchParams.get("liveId"), "345");
    assert.equal(url.searchParams.has("unexpected"), false);
    assert.equal(url.searchParams.has("ignored"), false);
  });

  await test("연령 제한 값은 방송 정보와 팔로잉 행 어디에 있어도 보존한다", async () => {
    assert.equal(SOURCES.normalize(row(1), { adult: true }).adult, true);
    assert.equal(SOURCES.normalize(row(1), { adult: "TRUE" }).adult, true);
    assert.equal(SOURCES.normalize(row(1), { adult: false }, { adult: true }).adult, true);
    assert.equal(SOURCES.normalize({ ...row(1), adult: true }, {}).adult, true);
    assert.equal(SOURCES.normalize(row(1), { adult: "false" }).adult, false);
    const following = await withApi(() => ({ followingList: [{
      channelId: id(1), channel: row(1), streamer: { openLive: true },
      adult: true, liveInfo: { liveTitle: "연령 제한 방송", adult: false },
    }] }), () => SOURCES.loadFollowing());
    assert.equal(following[0].adult, true);
    const live = await SOURCES.loadLivePage(null, async () => ({ data: [{
      channel: row(2), liveTitle: "연령 제한 방송", adult: "true",
    }] }));
    assert.equal(live.rows[0].adult, true);
  });

  await test("태그 검색은 # 한 개를 벗기고 첫 20개를 조회한다", async () => {
    const urls = [];
    await withApi((url) => { urls.push(url); return { data: [] }; }, async () => {
      await SOURCES.searchLiveTags("  #봉누도  ");
      await SOURCES.searchLiveTags("#");
    });
    assert.equal(urls.length, 1);
    assert.equal(urls[0].pathname, "/service/v1/tag/lives");
    assert.equal(urls[0].searchParams.get("size"), "20");
    assert.equal(urls[0].searchParams.get("sortType"), "POPULAR");
    assert.equal(urls[0].searchParams.get("tags"), "봉누도");
  });

  await test("태그 라이브 행을 공용 형태로 정규화한다", async () => {
    const found = await withApi(() => ({ data: [{
      channel: { channelId: id(1), channelName: "채널", channelImageUrl: "https://example.com/a" },
      liveTitle: "합방", liveCategoryValue: "게임", tags: ["봉누도", "서버"],
      liveImageUrl: "https://example.com/{type}.jpg", concurrentUserCount: 120,
    }, { channel: { channelId: "invalid" }, liveTitle: "제외" }] }),
    () => SOURCES.searchLiveTags("봉누도"));
    assert.equal(found.length, 1);
    assert.equal(found[0].channelId, id(1));
    assert.equal(found[0].category, "게임");
    assert.deepEqual(found[0].tags, ["봉누도", "서버"]);
    assert.equal(found[0].liveImageUrl, "https://example.com/480.jpg");
  });

  await test("채널 검색 순서를 유지하며 중복 태그 메타데이터를 보완한다", async () => {
    const merged = SOURCES.mergeSearchRows([
      { ...row(1), tags: [], category: "", viewers: 0 },
      { ...row(2), tags: [], category: "" },
    ], [
      { ...row(2), tags: ["봉누도"], category: "게임" },
      { ...row(3), tags: ["합방"] },
    ]);
    assert.deepEqual(merged.map((item) => item.channelId), [id(1), id(2), id(3)]);
    assert.deepEqual(merged[1].tags, ["봉누도"]);
    assert.equal(merged[1].category, "게임");
  });

  await test("한 검색 경로가 실패해도 다른 경로 결과를 보여 준다", async () => {
    const channel = { channelId: id(1), channelName: "채널", openLive: true };
    const tagRow = { channel: { channelId: id(2), channelName: "태그채널" }, liveTitle: "라이브" };
    const run = (failedPath) => withApi((url) => {
      if (url.pathname === failedPath) throw new Error("temporary");
      if (url.pathname === "/service/v1/search/channels") return { data: [{ channel }] };
      if (url.pathname.endsWith("/live-detail")) return { status: "OPEN", channel, liveTitle: "방송" };
      return { data: [tagRow] };
    }, () => SOURCES.searchLive("봉누도"));
    assert.deepEqual((await run("/service/v1/tag/lives")).map((item) => item.channelId), [id(1)]);
    assert.deepEqual((await run("/service/v1/search/channels")).map((item) => item.channelId), [id(2)]);
    await assert.rejects(() => withApi(() => { throw new Error("failed"); },
      () => SOURCES.searchLive("봉누도")), /검색 요청 실패/);
  });

  await test("검색 pager는 상세 조회 묶음과 다음 검색 페이지를 이어 읽는다", async () => {
    const requests = [];
    const liveChannel = (n) => ({
      channelId: id(n),
      channelName: `검색 채널 ${n}`,
      openLive: true,
    });
    await withApi((url) => {
      requests.push(url);
      if (url.pathname === "/service/v1/search/channels") {
        const offset = Number(url.searchParams.get("offset"));
        const count = offset === 0 ? 30 : offset === 30 ? 2 : 0;
        return {
          data: Array.from({ length: count }, (_, index) => ({
            channel: liveChannel(100 + offset + index),
          })),
        };
      }
      if (url.pathname === "/service/v1/tag/lives") return { data: [] };
      const match = url.pathname.match(/\/channels\/([0-9a-f]{32})\/live-detail$/i);
      assert.ok(match, `예상하지 못한 API: ${url}`);
      const channelId = match[1];
      return {
        status: "OPEN",
        channel: { channelId, channelName: `상세 ${channelId.slice(-2)}` },
        liveTitle: "방송",
      };
    }, async () => {
      const pager = SOURCES.createSearchPager("페이지");
      await pager.loadFirst();
      assert.equal(pager.rows.length, 12);
      assert.deepEqual(pager.next, { offset: 0, detailOffset: 12 });

      await pager.loadNext();
      assert.equal(pager.rows.length, 24);
      assert.deepEqual(pager.next, { offset: 0, detailOffset: 24 });

      await pager.loadNext();
      assert.equal(pager.rows.length, 30);
      assert.deepEqual(pager.next, { offset: 30, detailOffset: 0 });

      await pager.loadNext();
      assert.equal(pager.rows.length, 32);
      assert.equal(pager.done, true);
      assert.equal(new Set(pager.rows.map((item) => item.channelId)).size, 32);
    });
    const searchOffsets = requests
      .filter((url) => url.pathname === "/service/v1/search/channels")
      .map((url) => Number(url.searchParams.get("offset")));
    assert.deepEqual(searchOffsets, [0, 0, 0, 30]);
    assert.equal(
      requests.filter((url) => url.pathname === "/service/v1/tag/lives").length,
      1,
      "태그 검색은 첫 검색 페이지에만 요청해야 한다",
    );
  });

  await test("배경 중계는 확인된 라이브 커서 키만 허용한다", async () => {
    const background = fs.readFileSync(path.join(__dirname, "../src/background.js"), "utf8");
    const start = background.indexOf("function validMultiviewApiQuery(url) {");
    const end = background.indexOf("\nasync function fetchMultiviewApi", start);
    assert.ok(start >= 0 && end > start, "멀티뷰 URL 검증 함수를 찾지 못했다");
    const channelVideosDeclaration = background.match(/const MULTIVIEW_CHANNEL_VIDEOS_RE =\s*[^;]+;/)?.[0] || "";
    const channelClipsDeclaration = background.match(/const MULTIVIEW_CHANNEL_CLIPS_RE =\s*[^;]+;/)?.[0] || "";
    const channelInfoDeclaration = background.match(/const MULTIVIEW_CHANNEL_INFO_RE =\s*[^;]+;/)?.[0] || "";
    const liveDetailDeclaration = background.match(/const MULTIVIEW_LIVE_DETAIL_RE =\s*[^;]+;/)?.[0] || "";
    const categoryLivesDeclaration = background.match(/const MULTIVIEW_CATEGORY_LIVES_RE =\s*[^;]+;/)?.[0] || "";
    const helpers = vm.runInNewContext(`${channelVideosDeclaration}\n${channelClipsDeclaration}\n${channelInfoDeclaration}\n${liveDetailDeclaration}\n${categoryLivesDeclaration}\n${background.slice(start, end)}\n({ validMultiviewApiQuery, preserveFollowingVideoNextNoPrecision })`);
    const { validMultiviewApiQuery: valid, preserveFollowingVideoNextNoPrecision: preserveNextNo } = helpers;
    const base = "https://api.chzzk.naver.com/service/v1/lives?size=40";
    assert.equal(valid(new URL(base)), true);
    for (const sortType of ["POPULAR", "UNPOPULAR", "LATEST", "RECOMMEND"]) {
      assert.equal(valid(new URL(`${base}&sortType=${sortType}`)), true);
      assert.equal(valid(new URL(`${base}&sortType=${sortType}&concurrentUserCount=20&liveId=123`)), true);
    }
    for (const sortType of ["OLDEST", "RANDOM", ""]) {
      assert.equal(valid(new URL(`${base}&sortType=${sortType}`)), false);
    }
    assert.equal(valid(new URL(`${base}&sortType=POPULAR&sortType=LATEST`)), false);
    assert.equal(valid(new URL(`${base}&concurrentUserCount=20&liveId=123`)), true);
    assert.equal(valid(new URL(`${base}&unexpected=1`)), false);
    assert.equal(valid(new URL(`${base}&liveId=123`)), false);
    assert.equal(valid(new URL(`${base}&concurrentUserCount=20&liveId=123&liveId=124`)), false);
    assert.equal(valid(new URL(`${base}&concurrentUserCount=20%26x%3D1&liveId=123`)), false);
    const following = "https://api.chzzk.naver.com/service/v1/channels/following-lives";
    for (const sortType of ["POPULAR", "UNPOPULAR", "LATEST", "OLDEST", "RECOMMEND"]) {
      assert.equal(valid(new URL(`${following}?sortType=${sortType}`)), true);
    }
    assert.equal(valid(new URL(`${following}?sortType=RANDOM`)), false);
    assert.equal(valid(new URL(`${following}?sortType=POPULAR&sortType=LATEST`)), false);
    const followingVideos = "https://api.chzzk.naver.com/service/v2/home/following/videos?size=50&nextNo=2103509840029549570";
    assert.equal(valid(new URL(followingVideos)), true);
    assert.equal(valid(new URL(followingVideos.replace("size=50", "size=51"))), false);
    assert.equal(valid(new URL(`${followingVideos}&unexpected=1`)), false);
    assert.equal(valid(new URL(`${followingVideos}&nextNo=123`)), false);
    // 재생목록 '인기 클립'(치지직 /clips): 기간 2 × 정렬 2, next 는 응답이 준 base64url 값만(약 50쪽 한도)
    const popularClips = "https://api.chzzk.naver.com/service/v1/home/recommended/clips";
    for (const filterType of ["WITHIN_1_DAY", "WITHIN_7_DAYS"]) {
      for (const orderType of ["RECOMMEND", "POPULAR"]) {
        assert.equal(valid(new URL(`${popularClips}?next=&filterType=${filterType}&orderType=${orderType}`)), true);
      }
    }
    assert.equal(valid(new URL(`${popularClips}?next=H4sIAAAAAAAA_02OwW-x&filterType=WITHIN_1_DAY&orderType=POPULAR`)), true);
    assert.equal(valid(new URL(`${popularClips}?next=${"A".repeat(20000)}&filterType=WITHIN_1_DAY&orderType=POPULAR`)), true);
    assert.equal(valid(new URL(`${popularClips}?next=${"A".repeat(20001)}&filterType=WITHIN_1_DAY&orderType=POPULAR`)), false);
    assert.equal(valid(new URL(`${popularClips}?next=a%2Fb&filterType=WITHIN_1_DAY&orderType=POPULAR`)), false);
    assert.equal(valid(new URL(`${popularClips}?filterType=WITHIN_1_DAY&orderType=POPULAR`)), false, "next 는 늘 붙인다(빈 값 포함)");
    assert.equal(valid(new URL(`${popularClips}?next=&filterType=WITHIN_30_DAYS&orderType=POPULAR`)), false);
    assert.equal(valid(new URL(`${popularClips}?next=&filterType=WITHIN_1_DAY&orderType=RECENT`)), false);
    assert.equal(valid(new URL(`${popularClips}?next=&filterType=WITHIN_1_DAY&orderType=POPULAR&size=50`)), false);
    assert.equal(valid(new URL(`${popularClips}?next=&filterType=WITHIN_1_DAY&orderType=POPULAR&orderType=RECOMMEND`)), false);
    const cursor = "2103509840029549570";
    const rawFollowingResponse = `{"content":{"data":[{"videoTitle":${JSON.stringify(`literal "nextNo":${cursor}`)}}],"page":{"next":{"nextNo":${cursor}},"prev":null}}}`;
    assert.notEqual(String(JSON.parse(rawFollowingResponse).content.page.next.nextNo), cursor,
      "일반 JSON 숫자 파싱은 커서 정밀도를 잃는 fixture여야 한다");
    const preciseFollowingResponse = JSON.parse(preserveNextNo(rawFollowingResponse));
    assert.equal(preciseFollowingResponse.content.page.next.nextNo, cursor);
    assert.equal(preciseFollowingResponse.content.data[0].videoTitle, `literal "nextNo":${cursor}`,
      "채팅/제목 등 JSON 문자열 안에 있는 nextNo 텍스트는 변형하면 안 된다");
    for (const sortType of ["POPULAR", "LATEST"]) {
      assert.equal(valid(new URL(`https://api.chzzk.naver.com/service/v1/home/videos?size=50&sortType=${sortType}`)), true);
      assert.equal(valid(new URL(`https://api.chzzk.naver.com/service/v1/home/videos?size=50&sortType=${sortType}&nextNo=123456`)), true);
    }
    assert.equal(valid(new URL("https://api.chzzk.naver.com/service/v1/home/videos?size=50&sortType=POPULAR&readCount=9000&videoNo=123")), true);
    assert.equal(valid(new URL("https://api.chzzk.naver.com/service/v1/home/videos?size=50&sortType=LATEST&publishDateAt=20260925120000&videoNo=123")), true);
    assert.equal(valid(new URL("https://api.chzzk.naver.com/service/v1/home/videos?size=50&sortType=LATEST&unexpected=1")), false);
    assert.equal(valid(new URL("https://api.chzzk.naver.com/service/v1/home/videos?size=50&sortType=LATEST&videoNo=123&videoNo=124")), false);
    assert.equal(valid(new URL("https://api.chzzk.naver.com/service/v1/home/videos?size=50&sortType=RECOMMEND")), false);
    const videoSearch = "https://api.chzzk.naver.com/service/v2/search/videos?keyword=%EA%B3%A0%EC%96%91%EC%9D%B4&offset=0&size=50&sort=RELEVANCE_DESC&playTime=ALL";
    assert.equal(valid(new URL(videoSearch)), true);
    assert.equal(valid(new URL(videoSearch.replace("sort=RELEVANCE_DESC", "sort=PLAY_COUNT_DESC").replace("playTime=ALL", "playTime=OVER_3_HOURS"))), true);
    assert.equal(valid(new URL(videoSearch.replace("size=50", "size=100"))), false);
    assert.equal(valid(new URL(videoSearch.replace("&offset=0", ""))), false);
    assert.equal(valid(new URL(videoSearch.replace("sort=RELEVANCE_DESC", "sort=score"))), false);
    assert.equal(valid(new URL(videoSearch.replace("playTime=ALL", "playTime=LONG"))), false);
    assert.equal(valid(new URL(`${videoSearch}&startDate=2026-09-01%2000%3A00%3A00&endDate=2026-09-30%2023%3A59%3A59`)), true, "기간은 시작·끝을 함께");
    assert.equal(valid(new URL(`${videoSearch}&startDate=2026-09-01%2000%3A00%3A00`)), false);
    assert.equal(valid(new URL(`${videoSearch}&startDate=2026-09-01&endDate=2026-09-30`)), false);
    assert.equal(valid(new URL(`${videoSearch}&unexpected=1`)), false);
    assert.equal(valid(new URL(videoSearch.replace("keyword=%EA%B3%A0%EC%96%91%EC%9D%B4", "keyword="))), false);
    assert.equal(valid(new URL("https://api.chzzk.naver.com/service/v1/search/videos?keyword=%EA%B3%A0&offset=0&size=50")), false, "예전 v1 다시보기 검색은 더 쓰지 않는다");
    // 재생목록 '클립 검색'(치지직 검색 클립 탭과 같은 API): 기간은 시작·끝을 함께, 1,000개까지
    const clipSearch = "https://api.chzzk.naver.com/service/v1/search/clips?keyword=%EC%B9%B4%EB%A6%B0&offset=0&size=30&sort=RELEVANCE_DESC";
    assert.equal(valid(new URL(clipSearch)), true);
    assert.equal(valid(new URL(`${clipSearch}&startDate=2026-10-28%2016%3A51%3A54&endDate=2026-10-29%2016%3A51%3A54`)), true);
    assert.equal(valid(new URL(`${clipSearch}&startDate=2026-10-28%2016%3A51%3A54`)), false, "기간 한쪽만");
    assert.equal(valid(new URL(`${clipSearch}&startDate=2026-10-28&endDate=2026-10-29`)), false, "날짜만(시각 없음)");
    assert.equal(valid(new URL(clipSearch.replace("offset=0", "offset=1001"))), false);
    assert.equal(valid(new URL(clipSearch.replace("size=30", "size=51"))), false);
    assert.equal(valid(new URL(clipSearch.replace("sort=RELEVANCE_DESC", "sort=RECENT"))), false);
    assert.equal(valid(new URL(`${clipSearch}&unexpected=1`)), false);
    const channelVideos = `https://api.chzzk.naver.com/service/v1/channels/${id(1)}/videos?sortType=LATEST&pagingType=PAGE&page=0&size=50&publishDateAt=&videoType=`;
    assert.equal(valid(new URL(channelVideos)), true);
    assert.equal(valid(new URL(`${channelVideos}&unexpected=1`)), false);
    assert.equal(valid(new URL(channelVideos.replace("page=0", "page=-1"))), false);
    // 재생목록 편집 화면의 '채널 클립'(첫 쪽은 커서가 빈 값, 다음 쪽은 clipUID·readCount 커서).
    const channelClips = `https://api.chzzk.naver.com/service/v1/channels/${id(1)}/clips?clipUID=&readCount=&filterType=ALL&orderType=RECENT&size=30`;
    assert.equal(valid(new URL(channelClips)), true);
    assert.equal(valid(new URL(channelClips.replace("clipUID=&readCount=", "clipUID=abc_DEF-1&readCount=7"))), true);
    assert.equal(valid(new URL(channelClips.replace("RECENT", "POPULAR"))), true);
    assert.equal(valid(new URL(channelClips.replace("RECENT", "RANDOM"))), false);
    assert.equal(valid(new URL(channelClips.replace("size=30", "size=51"))), false);
    assert.equal(valid(new URL(channelClips.replace("readCount=", "readCount=-1"))), false);
    assert.equal(valid(new URL(channelClips.replace("clipUID=", "clipUID=%3Cscript%3E"))), false);
    assert.equal(valid(new URL(`${channelClips}&unexpected=1`)), false);
    assert.equal(valid(new URL(`https://api.chzzk.naver.com/service/v1/channels/${id(1)}`)), true);
    assert.equal(valid(new URL(`https://api.chzzk.naver.com/service/v1/channels/${id(1)}?x=1`)), false);
    const tag = "https://api.chzzk.naver.com/service/v1/tag/lives?size=20&sortType=POPULAR&tags=%EB%B4%89%EB%88%84%EB%8F%84";
    assert.equal(valid(new URL(tag)), true);
    assert.equal(valid(new URL(tag.replace("&tags=", "&unexpected=1&tags="))), false);
    assert.equal(valid(new URL(tag.replace("POPULAR", "LATEST"))), false);
    assert.equal(valid(new URL(tag.replace(/&tags=.*/, ""))), false);
    assert.equal(valid(new URL(`${tag}&tags=duplicate`)), false);
    // 태그 라이브 다음 묶음(커서 짝), 카테고리 라이브, 카테고리 찾기
    assert.equal(valid(new URL(`${tag}&concurrentUserCount=412&liveId=21706810`)), true);
    assert.equal(valid(new URL(`${tag}&concurrentUserCount=412`)), false, "커서는 짝으로만");
    const category = "https://api.chzzk.naver.com/service/v2/categories/GAME/League_of_Legends/lives?size=30";
    assert.equal(valid(new URL(category)), true);
    assert.equal(valid(new URL(`${category}&concurrentUserCount=412&liveId=21706810`)), true);
    assert.equal(valid(new URL(`${category}&liveId=21706810`)), false);
    assert.equal(valid(new URL(category.replace("size=30", "size=500"))), false);
    assert.equal(valid(new URL(`${category}&sortType=POPULAR`)), false);
    assert.equal(valid(new URL(category.replace("/GAME/", "/OTHER/"))), false);
    assert.equal(valid(new URL("https://api.chzzk.naver.com/service/v2/categories/GAME/a%2Fb/lives?size=30")), true);
    assert.match(background, /!MULTIVIEW_CATEGORY_LIVES_RE\.test\(url\.pathname\)/);
    const autocomplete = "https://api.chzzk.naver.com/manage/v1/auto-complete/categories?keyword=%EA%B2%8C%EC%9E%84&size=50";
    assert.equal(valid(new URL(autocomplete)), true);
    assert.equal(valid(new URL(autocomplete.replace("size=50", "size=100"))), false);
    assert.equal(valid(new URL(autocomplete.replace(/keyword=[^&]*/, "keyword="))), false);
    assert.match(background, /"\/manage\/v1\/auto-complete\/categories",/);
    const titles = "https://api.chzzk.naver.com/service/v1/search/lives?keyword=%EB%A1%A4&offset=30&size=30";
    assert.equal(valid(new URL(titles)), true);
    assert.equal(valid(new URL(titles.replace("size=30", "size=100"))), false);
    assert.equal(valid(new URL(titles.replace("offset=30&", ""))), false);
    assert.equal(valid(new URL(titles.replace(/keyword=[^&]*/, "keyword="))), false);
    const nicknameColors = "https://api.chzzk.naver.com/service/v2/nickname/color/codes";
    assert.equal(valid(new URL(nicknameColors)), true);
    assert.equal(valid(new URL(`${nicknameColors}?unexpected=1`)), false);
    assert.match(background, /url\.origin !== MULTIVIEW_API_ORIGIN/);
    assert.match(background, /!MULTIVIEW_API_PATHS\.has\(url\.pathname\)/);
  });

  await test("카테고리·태그 라이브는 커서로 잇고, 카드 칩·카테고리 카드가 필터를 만든다", async () => {
    const calls = [];
    const live = (n) => ({ liveId: n, liveTitle: `방송${n}`, concurrentUserCount: 100 - n, liveCategoryValue: "리그 오브 레전드",
      categoryType: "GAME", liveCategory: "League_of_Legends", tags: ["롤"], channel: { channelId: id(n), channelName: `채널${n}` } });
    await withApi((url) => {
      calls.push(url);
      if (url.pathname === "/service/v2/categories/GAME/League_of_Legends/lives") {
        return url.searchParams.has("liveId")
          ? { data: [live(3), live(2)], page: { next: null } } // 2 는 겹침 → 한 번만
          : { data: [live(1), live(2)], page: { next: { concurrentUserCount: 98, liveId: 2 } } };
      }
      if (url.pathname === "/manage/v1/auto-complete/categories") {
        return { results: [{ categoryType: "GAME", categoryId: "League_of_Legends", categoryValue: "리그 오브 레전드", posterImageUrl: "https://x/p.png", tags: ["AOS"] },
          { categoryType: "BAD", categoryId: "x", categoryValue: "버림" }] };
      }
      return { data: [] };
    }, async () => {
      const pager = SOURCES.createFilterPager({ kind: "category", categoryType: "game", categoryId: "League_of_Legends", label: "리그 오브 레전드" });
      await pager.loadFirst();
      assert.deepEqual(pager.rows.map((r) => r.channelName), ["채널1", "채널2"]);
      assert.equal(pager.rows[0].categoryType, "GAME");
      assert.equal(pager.rows[0].categoryId, "League_of_Legends");
      await pager.loadNext();
      assert.deepEqual(pager.rows.map((r) => r.channelName), ["채널1", "채널2", "채널3"]);
      assert.equal(pager.done, true);
      assert.equal(calls[1].searchParams.get("concurrentUserCount"), "98");
      assert.equal(calls[1].searchParams.get("liveId"), "2");
      assert.equal(calls[0].searchParams.get("size"), "30");
      const cats = await SOURCES.searchCategories("리그");
      assert.equal(cats.length, 1, "알 수 없는 종류는 버린다");
      assert.equal(cats[0].mediaType, "category");
      assert.equal(cats[0].channelId, "category:GAME:League_of_Legends");
      const tagPager = SOURCES.createFilterPager({ kind: "tag", tag: "#롤" });
      await tagPager.loadFirst();
      const tagCall = calls.at(-1);
      assert.equal(tagCall.pathname, "/service/v1/tag/lives");
      assert.equal(tagCall.searchParams.get("tags"), "롤");
      assert.equal(tagCall.searchParams.get("sortType"), "POPULAR");
    });
    assert.equal(SOURCES.normalizeSearchFilter({ kind: "category", categoryType: "GAME", categoryId: "a/b" }), null);
    assert.equal(SOURCES.normalizeSearchFilter({ kind: "tag", tag: "  " }), null);
    const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
    const chips = SOURCES.cardFilterChipsHtml({ category: "게임", categoryType: "GAME", categoryId: "talk", tags: ["<태그>"] }, esc);
    assert.match(chips, /class="mv-card-category-chip is-filter" data-mv-filter-kind="category" data-mv-filter-type="GAME" data-mv-filter-id="talk"/);
    assert.match(chips, /data-mv-filter-tag="&#60;태그&#62;"/);
    assert.doesNotMatch(SOURCES.cardFilterChipsHtml({ category: "게임", tags: [] }, esc), /is-filter/, "종류·id 를 모르면 카테고리 칩은 누를 수 없다");
    const fakeChip = { closest: () => fakeChip, dataset: { mvFilterKind: "category", mvFilterType: "GAME", mvFilterId: "talk", mvFilterLabel: "게임" } };
    assert.deepEqual(SOURCES.searchFilterFromChip(fakeChip), { kind: "category", categoryType: "GAME", categoryId: "talk", label: "게임" });
    assert.equal(SOURCES.searchFilterKey({ kind: "tag", tag: "ABC" }), "tag:abc");
    // 방제 검색: search/lives 를 offset 으로 잇는다
    const titleCalls = [];
    await withApi((url) => {
      titleCalls.push(url);
      const offset = Number(url.searchParams.get("offset"));
      const entry = (n) => ({ live: { liveTitle: `롤 방송 ${n}`, concurrentUserCount: 10, liveCategoryValue: "리그 오브 레전드", categoryType: "GAME", liveCategory: "League_of_Legends" },
        channel: { channelId: id(n), channelName: `롤${n}` } });
      return offset === 0 ? { data: [entry(1), entry(2)], page: { next: { offset: 30 } } } : { data: [entry(3)], page: { next: null } };
    }, async () => {
      const pager = SOURCES.createTitleSearchPager("롤");
      await pager.loadFirst();
      await pager.loadNext();
      assert.deepEqual(pager.rows.map((r) => r.liveTitle), ["롤 방송 1", "롤 방송 2", "롤 방송 3"]);
      assert.equal(pager.done, true);
      assert.equal(titleCalls[0].pathname, "/service/v1/search/lives");
      assert.equal(titleCalls[0].searchParams.get("keyword"), "롤");
      assert.equal(titleCalls[1].searchParams.get("offset"), "30");
      assert.equal(pager.rows[0].categoryId, "League_of_Legends");
    });
    const css = fs.readFileSync(path.join(__dirname, "../src/multiview.css"), "utf8");
    assert.doesNotMatch(css.match(/\.mv-card-tag-chip\.is-filter:hover \{[^}]*\}/)?.[0] || "", /underline/, "태그 칩 호버에 밑줄을 두지 않는다");
  });

  console.log("\n멀티뷰 라이브 pager 검증 통과");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

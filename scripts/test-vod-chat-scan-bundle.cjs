// 다시보기 채팅 순회 묶기: 채팅을 받는 기능(활성도·방송 제목 변경 확인·검색·방장·매니저 채팅·내 채팅 기록)이
// 여러 개 켜져 있어도 같은 영상 채팅을 한 번만 받는다.
//
// 증상(2026-11-27): 버튼 하나를 누르면 켜 둔 다른 수집도 함께 시작했는데, 셋이 각자 처음부터 같은 채팅을
//   동시에 받았다(공용 순회·방장·매니저 채팅·내 채팅 기록). 순회 하나가 초당 약 8번·약 210KB(약 14Mbps 실측)라
//   다른 플레이어가 버퍼링에 걸릴 수 있었다.
// 고침: 공용 순회를 시작할 때 켜 둔 두 기능을 '함께 받는 기능'(sink)으로 붙인다.
//
// 실제 content.js 함수를 떼어 vm 에서 가짜 채팅 API 위에 돌린다.
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const SRC = fs.readFileSync(path.join(__dirname, "..", "src", "content.js"), "utf8");
const fn = (name) => {
  let at = SRC.indexOf(`\n  async function ${name}(`);
  if (at < 0) at = SRC.indexOf(`\n  function ${name}(`);
  if (at < 0) throw Error(`함수를 찾지 못했다: ${name}`);
  return SRC.slice(at, SRC.indexOf("\n  }\n", at) + 4);
};
const block = (start, end = "\n  };\n") => {
  const at = SRC.indexOf(start);
  if (at < 0) throw Error(`찾지 못했다: ${start}`);
  return SRC.slice(at, SRC.indexOf(end, at) + end.length);
};
const line = (start) => {
  const at = SRC.indexOf(start);
  if (at < 0) throw Error(`찾지 못했다: ${start}`);
  return SRC.slice(at, SRC.indexOf("\n", at));
};

const code = [
  block("  const vodChatScanCoordinator = {"),
  fn("vodChatScanShouldStop"),
  fn("collectVodChatDataShared"),
  fn("buildVodChatCompanionSinks"),
  fn("joinVodChatScanAsCompanion"),
  line("  const VOD_CHAT_PAGE_RETRY_MAX"),
  "const VOD_CHAT_PAGE_RETRY_BASE_MS = 1;", // 시험에서는 기다리지 않는다
  line("  const VOD_CHAT_PAGE_TIMEOUT_MS"),
  fn("fetchVodChatPage"),
  fn("vodChatPageLimit"),
  fn("collectChatGraph"),
  block("  const roleChatState = {"),
  line("  const roleChatCheckpoints"),
  line("  const ROLE_CHAT_CHECKPOINT_MAX"),
  fn("saveRoleChatCheckpoint"),
  fn("ensureVodRoleChats"),
  fn("paintRoleChatProgress"),
  line("  let roleChatCompanionJob"),
  fn("buildRoleChatCompanionSink"),
  fn("applyRoleChatCompanionResult"),
  line("  let recapCompanionJob"),
  fn("loadRecapForCurrentVideo"),
  fn("buildRecapCompanionSink"),
  fn("prefetchVodChatCompanions"),
  fn("prefetchChatGraphData"),
].join("\n");

let failed = 0;
const check = (ok, name) => {
  console.log(`  ${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) failed += 1;
};
const tick = () => new Promise((r) => setTimeout(r, 0));
const settle = async (n = 40) => {
  for (let i = 0; i < n; i += 1) await tick();
};

// 가짜 채팅 API: 5쪽. 각 쪽에 일반 채팅 2개 + 매니저 채팅 1개.
function makeWorld({ pages = 5, failOnce = -1, emptyAt = -1, pageDelay = 0, floorPages = 1500, pagesPerHour = 600 } = {}) {
  const log = { fetches: 0, roleOwnLoop: 0, recapAdds: 0, recapFinish: null, roleSaved: null, titleSaved: 0, graphSaved: 0, startNoted: [] };
  let failedOnce = false;
  const fetch = async (url) => {
    log.fetches += 1;
    if (pageDelay) await new Promise((r) => setTimeout(r, pageDelay));
    const cursor = Number(new URL(url).searchParams.get("playerMessageTime"));
    const index = Math.round(cursor / 1000);
    if (index === failOnce && !failedOnce) {
      failedOnce = true;
      return { ok: false, status: 503 };
    }
    if (index >= pages) return { ok: false, status: 400 };
    const chats = index === emptyAt ? [] : [
      { playerMessageTime: cursor + 1, content: `일반 ${index}-a`, messageTypeCode: 1, role: "" },
      { playerMessageTime: cursor + 2, content: `일반 ${index}-b`, messageTypeCode: 1, role: "" },
      { playerMessageTime: cursor + 3, content: `공지 ${index}`, messageTypeCode: 1, role: "manager" },
    ];
    const last = index === pages - 1;
    return {
      ok: true,
      status: 200,
      json: async () => ({ content: { videoChats: chats, nextPlayerMessageTime: last ? cursor : cursor + 1000 } }),
    };
  };
  const ctx = {
    console, setTimeout, clearTimeout, Promise, Math, Number, Array, Set, Map, Object, String, URL, Date, JSON,
    AbortController,
    fetch,
    document: { querySelector: (sel) => (sel === "video" ? { duration: pages } : null) },
    chrome: { storage: { local: {} } },
    getCurrentVideoNo: () => ctx.__videoNo,
    __videoNo: "100",
    getPlayerDuration: () => pages,
    findPlayerSliderProgressWrap: () => null,
    fetchIsUploadVideo: async () => false,
    CHAT_GRAPH_BINS: 10,
    CHAT_GRAPH_MAX_PAGES: floorPages,
    VOD_CHAT_PAGES_PER_HOUR: pagesPerHour,
    VOD_CHAT_SEARCH_MAX_MESSAGES: 100000,
    CHAT_TYPE_DONATION: 10,
    CHAT_TYPE_SUBSCRIPTION: 11,
    CHAT_ACTIVITY_ANALYSIS_API: null,
    // 영상 시작 시각(vodStartTime.js)에 같은 채팅을 넘긴다.
    VOD_START_API: {
      noteChats: (videoNo, list) => log.startNoted.push({ videoNo, n: Array.isArray(list) ? list.length : -1 }),
    },
    recapChatEmojis: () => null,
    recapChatHash: () => "",
    chatGraphState: { videoNo: "", bins: null, loading: false },
    vodChatSearchState: { videoNo: "", collecting: false },
    saveChatGraphCache: async () => {
      log.graphSaved += 1;
    },
    loadChatGraphCache: async () => null,
    isVodChatGraphEnabled: () => false,
    CHAT_RECAP_STORE_API: {
      createVodTitleChangeTracker: () => ({ add() {}, finish: () => [] }),
      saveVodTitleChanges: async () => {
        log.titleSaved += 1;
      },
      loadVodRoleChats: async () => ({ complete: false, items: [] }),
      saveVodRoleChats: async (_s, _v, items) => {
        log.roleSaved = items;
      },
      createVodRoleChatTracker: () => {
        const items = [];
        return { add: (m) => m.role === "manager" && items.push(m.content), finish: () => items.slice() };
      },
    },
    vodRoleChatBots: [],
    isVodRoleChatEnabled: () => ctx.__roleOn,
    __roleOn: true,
    collectVodRoleChats: async () => {
      log.roleOwnLoop += 1;
      return { complete: true, failed: false, items: [] };
    },
    ROLE_CHAT_PANEL_CLASS: "role-panel",
    roleChatOpenPanel: null,
    roleChatOpenVideoNo: "",
    renderRoleChatPanel: () => {},
    // 내 채팅 기록: 준비 단계는 가짜로, 페이지 처리·마무리는 기록만 한다.
    isVodChatRecapButtonEnabled: () => ctx.__recapOn,
    __recapOn: true,
    currentClipVaultAccountId: () => "acct",
    prepareRecapVodScan: async () => ({
      collector: {
        duration: pages,
        add: () => {
          log.recapAdds += 1;
        },
        finish: async (completed) => {
          log.recapFinish = completed;
          return completed ? ["내 채팅"] : [];
        },
      },
    }),
  };
  vm.createContext(ctx);
  vm.runInContext(`${code}\nthis.api = { collectVodChatDataShared, ensureVodRoleChats, loadRecapForCurrentVideo, prefetchVodChatCompanions, vodChatScanCoordinator, roleChatState, roleChatCheckpoints };`, ctx);
  return { ctx, api: ctx.api, log };
}

(async () => {
  console.log("[1] 제목 확인 순회 하나에 방장·매니저 채팅과 내 채팅 기록이 함께 탄다");
  {
    const { api, log } = makeWorld();
    const result = await api.collectVodChatDataShared("100", 5, null);
    await settle();
    check(result.complete === true, "순회가 끝까지 간다");
    check(log.fetches === 5, `채팅을 한 번만 받는다 (요청 ${log.fetches}번, 5쪽)`);
    check(log.startNoted.length > 0 && log.startNoted.every((x) => x.videoNo === "100" && x.n >= 0),
      `받은 채팅을 영상 시작 시각 계산에 넘긴다 (${log.startNoted.length}번)`);
    check(Array.isArray(log.roleSaved) && log.roleSaved.length === 5, `방장·매니저 채팅을 같은 순회에서 모아 저장한다 (${JSON.stringify(log.roleSaved)})`);
    check(log.recapAdds === 5 && log.recapFinish === true, "내 채팅 기록도 같은 순회의 모든 쪽을 받고 완료로 정리한다");
    check(log.titleSaved === 1 && log.graphSaved === 1, "제목 변경·활성도 집계도 함께 저장한다");
    check(log.roleOwnLoop === 0, "방장·매니저 채팅이 따로 받지 않는다");
    check(api.roleChatState.loading === false, "끝나면 방장·매니저 채팅의 '모으는 중' 을 푼다");
  }

  console.log("\n[2] 버튼 하나(방장·매니저 채팅)를 눌러 켜 둔 기능을 함께 모아도 한 번만 받는다");
  {
    const { api, log } = makeWorld({ pageDelay: 2 });
    // 예전 흐름: 패널(ensureVodRoleChats) + 함께 시작(prefetchVodChatCompanions) + 내 채팅 기록 패널이 동시에.
    const [, , rows] = await Promise.all([
      api.ensureVodRoleChats(false),
      api.prefetchVodChatCompanions("role"),
      api.loadRecapForCurrentVideo(),
    ]);
    await settle();
    check(log.fetches === 5, `동시에 불러도 채팅은 한 번만 받는다 (요청 ${log.fetches}번, 예전에는 기능 수만큼)`);
    check(log.roleOwnLoop === 0 && log.roleSaved?.length === 5, "방장·매니저 채팅은 공용 순회에서 모은다");
    check(JSON.stringify(rows) === '["내 채팅"]', `내 채팅 기록은 함께 탄 결과를 기다려 받는다 (${JSON.stringify(rows)})`);
  }

  console.log("\n[3] 방장·매니저 채팅만 '중단' 하면 그 기능만 빠지고 다른 기능은 끝까지 받는다");
  {
    const { api, log } = makeWorld({ pageDelay: 2 });
    const scan = api.collectVodChatDataShared("100", 5, (p) => {
      if (p >= 0.4) api.roleChatState.cancel = true;
    });
    const result = await scan;
    await settle();
    check(result.complete === true && log.fetches === 5, `제목 확인·활성도는 끝까지 받는다 (요청 ${log.fetches}번)`);
    check(log.roleSaved === null, "중단한 방장·매니저 채팅은 완료로 저장하지 않는다");
    const checkpoint = api.roleChatCheckpoints.get("100");
    check(checkpoint && checkpoint.cursor > 0 && checkpoint.cursor < 5000, `받은 데까지를 이어받기 자리로 남긴다 (cursor ${checkpoint?.cursor})`);
    check(api.roleChatState.loading === false, "중단하자마자 '모으는 중' 을 푼다");
    check(log.recapFinish === true, "내 채팅 기록은 끝까지 받는다");
  }

  console.log("\n[4] 함께 받는 기능만 남은 순회는 그 기능이 모두 빠지면 멈춘다");
  {
    const { ctx, api, log } = makeWorld({ pageDelay: 20 });
    ctx.__recapOn = false;
    const job = api.ensureVodRoleChats(false);
    // 첫 쪽을 받은 뒤 중단
    await new Promise((r) => setTimeout(r, 30));
    api.roleChatState.cancel = true;
    await job;
    await settle();
    await new Promise((r) => setTimeout(r, 30));
    check(log.fetches < 5, `기다리는 기능이 없으면 더 받지 않는다 (요청 ${log.fetches}번)`);
  }

  console.log("\n[5] 활성도 '중단'(cancel)이 와도 함께 받는 기능이 기다리면 끝까지 받는다");
  {
    const { api, log } = makeWorld({ pageDelay: 2 });
    const scan = api.collectVodChatDataShared("100", 5, (p) => {
      if (p >= 0.2) api.vodChatScanCoordinator.cancel = true;
    });
    const result = await scan;
    await settle();
    check(log.fetches === 5 && result.complete === true, `함께 받는 기능이 있으면 끝까지 받는다 (요청 ${log.fetches}번)`);
    check(log.roleSaved?.length === 5, "방장·매니저 채팅을 끝까지 모은다");
  }
  {
    const { ctx, api, log } = makeWorld({ pageDelay: 2 });
    ctx.__roleOn = false;
    ctx.__recapOn = false;
    const result = await api.collectVodChatDataShared("100", 5, (p) => {
      if (p >= 0.2) api.vodChatScanCoordinator.cancel = true;
    });
    check(log.fetches < 5 && result.complete === false, `함께 받는 기능이 없으면 예전처럼 바로 멈춘다 (요청 ${log.fetches}번)`);
  }

  console.log("\n[6] 공용 순회도 잠깐 실패한 쪽을 다시 받고, 빈 쪽에서 끝내지 않는다");
  {
    const { api, log } = makeWorld({ failOnce: 2, emptyAt: 3 });
    const result = await api.collectVodChatDataShared("100", 5, null);
    await settle();
    check(result.complete === true, "503 한 번은 다시 받아 끝까지 간다");
    check(log.fetches === 6, `실패한 쪽만 한 번 더 받는다 (요청 ${log.fetches}번)`);
    check(log.roleSaved?.length === 4, `빈 쪽 뒤도 계속 받는다 (방장·매니저 ${log.roleSaved?.length}개 = 빈 쪽 하나 뺀 4개)`);
  }

  console.log("\n[7] 다른 영상으로 옮기면 모두 멈춘다");
  {
    const { ctx, api, log } = makeWorld({ pageDelay: 2 });
    const scan = api.collectVodChatDataShared("100", 5, (p) => {
      if (p >= 0.2) ctx.__videoNo = "200";
    });
    const result = await scan;
    await settle();
    check(result.complete === false && log.fetches < 5, `옮긴 뒤로는 받지 않는다 (요청 ${log.fetches}번)`);
    check(log.roleSaved === null && log.recapFinish !== true, "함께 받던 기능도 완료로 치지 않는다");
  }

  console.log("\n[8] 쪽 한도는 영상 길이로 늘어난다(채팅 많은 긴 영상이 끝까지 간다)");
  {
    // 증상(2026-12-17): 한도가 1500쪽 고정이라 채팅 많은 10.8시간 다시보기가 89% 에서 멈추고
    //   활성도가 아무것도 그리지 않았다.
    const lineOf = (name) => Number(/= (\d+);/.exec(line(`  const ${name} =`))[1]);
    const floor = lineOf("CHAT_GRAPH_MAX_PAGES");
    const perHour = lineOf("VOD_CHAT_PAGES_PER_HOUR");
    const ctx = { Math, Number, CHAT_GRAPH_MAX_PAGES: floor, VOD_CHAT_PAGES_PER_HOUR: perHour };
    vm.createContext(ctx);
    vm.runInContext(`${fn("vodChatPageLimit")}\nthis.limit = vodChatPageLimit;`, ctx);
    check(ctx.limit(0) === floor && ctx.limit(NaN) === floor, `길이를 모르면 바닥(${floor}쪽)을 쓴다`);
    check(ctx.limit(30 * 60) === floor, "짧은 영상은 예전 한도 그대로");
    const need = Math.ceil(1500 / (9.6 / 10.8)); // 실측: 1500쪽 = 10.8시간 중 9.6시간
    check(ctx.limit(10.8 * 3600) >= need * 2, `10.8시간 영상은 필요한 약 ${need}쪽의 두 배 이상 (${ctx.limit(10.8 * 3600)}쪽)`);

    // 바닥(3쪽)보다 긴 영상도 길이 몫만큼 받아 끝까지 간다(8쪽, 8초 영상 → 시간당 7200쪽이면 16쪽 한도).
    const long = makeWorld({ pages: 8, floorPages: 3, pagesPerHour: 7200 });
    long.ctx.__roleOn = false;
    long.ctx.__recapOn = false;
    const result = await long.api.collectVodChatDataShared("100", 8, null);
    check(result.complete === true && long.log.fetches === 8, `바닥을 넘는 쪽도 받아 완료한다 (요청 ${long.log.fetches}번)`);
    const short = makeWorld({ pages: 8, floorPages: 3, pagesPerHour: 1 });
    short.ctx.__roleOn = false;
    short.ctx.__recapOn = false;
    const cut = await short.api.collectVodChatDataShared("100", 8, null);
    check(cut.complete === false && short.log.fetches === 3, `한도는 여전히 지킨다 (요청 ${short.log.fetches}번)`);
  }

  console.log(failed ? `\n${failed}개 실패` : "\n전부 통과");
  process.exit(failed ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

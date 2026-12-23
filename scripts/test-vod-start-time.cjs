// 다시보기 영상 시작 시각(src/vodStartTime.js) 단위 시험.
// 17시간 넘는 방송은 61200초마다 나뉘고 모든 조각의 liveOpenDate 가 같다.
// 가짜 치지직 API 위에서 ① 채팅 ② nextVideo 사슬 ③ liveOpenDate 차례와 기억을 확인한다.
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const SOURCE = fs.readFileSync(path.join(ROOT, "src/vodStartTime.js"), "utf8");

let failures = 0;
const check = (ok, name) => {
  if (ok) console.log(`  PASS ${name}`);
  else {
    failures += 1;
    console.log(`  FAIL ${name}`);
  }
};

const PART_MS = 61200 * 1000;
const OPEN_TEXT = "2026-12-01 18:00:00"; // KST
const OPEN = Date.parse("2026-12-01T18:00:00+09:00");
const kst = (ms) => {
  const d = new Date(ms + 9 * 3600 * 1000);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`;
};

// 가짜 세계. videos: { [no]: { detail, chats: [[...videoChats], ...] | null, chatStatus } }
function makeWorld(videos, { now = Date.now() } = {}) {
  const log = { detail: [], chats: [] };
  const clock = { now };
  class FakeDate extends Date {
    static now() {
      return clock.now;
    }
  }
  const fetch = async (url) => {
    const u = new URL(url);
    const chat = u.pathname.match(/^\/service\/v1\/videos\/(\d+)\/chats$/);
    const detail = u.pathname.match(/^\/service\/v2\/videos\/(\d+)$/);
    if (chat) {
      const no = chat[1];
      const cursor = Number(u.searchParams.get("playerMessageTime"));
      log.chats.push({ no, cursor });
      const v = videos[no];
      if (v?.chatStatus) return { ok: false, status: v.chatStatus, json: async () => ({}) };
      const pages = v?.chats || [[]];
      const index = Math.round(cursor / 1000);
      const list = pages[index] || [];
      const content = {
        videoChats: list,
        previousVideoChats: v?.previous || [],
        nextPlayerMessageTime: index + 1 < pages.length ? (index + 1) * 1000 : null,
      };
      return { ok: true, status: 200, json: async () => ({ code: 200, content }) };
    }
    if (detail) {
      const no = detail[1];
      log.detail.push(no);
      const v = videos[no];
      if (!v) return { ok: false, status: 404, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => ({ code: 200, content: v.detail }) };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };
  const ctx = { console, Promise, Math, Number, Array, Set, Map, Object, String, URL, JSON, Error, Date: FakeDate, fetch };
  ctx.globalThis = ctx;
  vm.runInNewContext(SOURCE, ctx);
  return { api: ctx.CheeseVodStartTime, log, clock, ctx };
}

// 조각 k 의 채팅(재생 위치 ms 들). 시작 = OPEN + (k−1)×61200초 + 4초.
const partStart = (k) => OPEN + (k - 1) * PART_MS + 4000;
const chatsFor = (k, positions) => positions.map((p) => ({ messageTime: partStart(k) + p, playerMessageTime: p, content: "가짜 채팅" }));
const detailOf = (no, { prev = null, livePv = 777, open = OPEN_TEXT } = {}) => ({
  videoNo: Number(no),
  liveOpenDate: open,
  duration: 61201,
  livePv,
  nextVideo: prev ? { videoNo: Number(prev.no), livePv: prev.livePv ?? livePv } : null,
});

(async () => {
  console.log("[1] 채팅 목록 → 시작 시각");
  {
    const { api } = makeWorld({});
    check(api.startFromChats(chatsFor(3, [1000, 50000, 99999])) === partStart(3), "아무 채팅이나 같은 값(messageTime − playerMessageTime)");
    const noisy = [...chatsFor(2, [1000, 2000, 3000]), { messageTime: 5, playerMessageTime: 1 }, { messageTime: partStart(2) + 9e9, playerMessageTime: -1 }];
    check(api.startFromChats(noisy) === partStart(2), "깨진 채팅(시각·위치가 이상한 것)은 빼고 본다");
    const oneOff = [...chatsFor(2, [1000, 2000, 3000]), { messageTime: partStart(2) + 999999, playerMessageTime: 0 }];
    check(api.startFromChats(oneOff) === partStart(2), "튀는 값 하나에 흔들리지 않는다(가운데 값)");
    check(api.startFromChats([]) === 0 && api.startFromChats(null) === 0, "채팅이 없으면 0");
    check(api.startFromChats([{ time: partStart(1) + 10, playerMessageTime: 10 }]) === partStart(1), "time 필드도 읽는다(치지직 채팅 줄)");
    check(api.partStartAt(OPEN, 3) === OPEN + 2 * PART_MS && api.partStartAt(OPEN, 1) === OPEN, "조각 번호 → liveOpenDate + (k−1)×61200초");
    check(api.partOf(OPEN, partStart(1)) === 1 && api.partOf(OPEN, partStart(2)) === 2 && api.partOf(OPEN, partStart(7)) === 7, "시작 시각 → 조각 번호");
    check(api.parseKst(OPEN_TEXT) === OPEN, "KST 문자열을 읽는다");
  }

  console.log("[2] ① 채팅으로 잰다");
  {
    const videos = {
      300: { detail: detailOf(300, { prev: { no: 200 } }), chats: [chatsFor(3, [700, 1500])] },
    };
    const { api, log } = makeWorld(videos);
    const r = await api.resolve("300");
    check(r.at === partStart(3) && r.part === 3 && r.source === "chat" && r.openAt === OPEN,
      `3부 시작 = liveOpenDate + 2×61200초 + 4초 (${r.at - OPEN}ms, ${r.part}부, ${r.source})`);
    check(log.detail.join() === "300" && log.chats.length === 1, `상세 1번·채팅 첫 묶음 1번만 받는다 (상세 ${log.detail}, 채팅 ${log.chats.length})`);
    const again = await api.resolve(300);
    check(again.at === r.at && log.detail.length === 1 && log.chats.length === 1, "영상 번호별로 기억한다(다시 받지 않는다)");
    check(api.peek("300")?.at === r.at && api.peek("999") === null, "peek 은 이미 낸 값만 돌려준다");
  }

  console.log("[3] 이미 받은 상세·채팅은 다시 받지 않는다");
  {
    const videos = { 500: { detail: detailOf(500, { prev: { no: 400 } }), chats: [chatsFor(2, [100])] } };
    const { api, log } = makeWorld(videos);
    const r = await api.resolve("500", { detail: videos[500].detail });
    check(r.at === partStart(2) && log.detail.length === 0, "넘겨 준 상세를 쓴다");
    const w2 = makeWorld(videos);
    w2.api.noteChats("500", chatsFor(2, [42000]));
    const r2 = await w2.api.resolve("500");
    check(r2.at === partStart(2) && r2.source === "chat" && w2.log.chats.length === 0,
      "다른 순회가 넘겨 준 채팅을 쓴다(채팅 요청 0번)");
    const w3 = makeWorld(videos);
    const [a, b] = await Promise.all([w3.api.resolve("500"), w3.api.resolve("500")]);
    check(a.at === b.at && w3.log.detail.length === 1 && w3.log.chats.length === 1, "동시에 불러도 한 번만 받는다");
  }

  console.log("[4] 첫 묶음에 채팅이 없으면 다음 묶음을 조금 더 본다");
  {
    const videos = { 600: { detail: detailOf(600), chats: [[], chatsFor(1, [65000])] } };
    const { api, log } = makeWorld(videos);
    const r = await api.resolve("600");
    check(r.at === partStart(1) && r.source === "chat" && log.chats.length === 2, `둘째 묶음 채팅으로 잰다 (요청 ${log.chats.length}번)`);
  }

  console.log("[5] previousVideoChats 는 쓰지 않는다");
  {
    const videos = { 650: { detail: detailOf(650), chats: [[]], previous: chatsFor(5, [100]) } };
    const { api } = makeWorld(videos);
    const r = await api.resolve("650");
    check(r.at === OPEN && r.source === "open", "videoChats 가 비면 previousVideoChats 로 재지 않는다");
  }

  console.log("[6] ② 채팅이 없으면 nextVideo 사슬로 조각 수를 센다");
  {
    const videos = {
      100: { detail: detailOf(100, { prev: { no: 90, livePv: 5 } }), chats: [[]] }, // 앞은 다른 방송
      200: { detail: detailOf(200, { prev: { no: 100 } }), chats: [[]] },
      300: { detail: detailOf(300, { prev: { no: 200 } }), chats: [[]] },
      90: { detail: detailOf(90, { livePv: 5, open: "2026-11-30 18:00:00" }) },
    };
    const { api, log } = makeWorld(videos);
    const r = await api.resolve("300");
    check(r.at === OPEN + 2 * PART_MS && r.part === 3 && r.source === "chain",
      `3부 = liveOpenDate + 2×61200초 (${(r.at - OPEN) / 1000}초, ${r.part}부, ${r.source})`);
    check(!log.detail.includes("90"), `livePv 가 다른 앞 영상은 상세를 받지 않는다 (상세 ${log.detail})`);
    const r1 = await api.resolve("100");
    check(r1.at === OPEN && r1.part === 1 && r1.source === "open", "1부(앞 영상이 다른 방송)는 liveOpenDate");
  }

  console.log("[7] 사슬: liveOpenDate 가 다르면 멈춘다");
  {
    const videos = {
      100: { detail: detailOf(100, { open: "2026-11-30 18:00:00" }) }, // livePv 는 같지만 다른 방송
      200: { detail: detailOf(200, { prev: { no: 100 } }), chats: [[]] },
    };
    const { api, log } = makeWorld(videos);
    const r = await api.resolve("200");
    check(r.at === OPEN && r.part === 1 && log.detail.includes("100"), "앞 영상 상세를 받아 보고, 시작 시각이 다르면 1부로 본다");
  }

  console.log("[8] 사슬: 앞 조각의 시작을 이미 알면 거기서 센다");
  {
    const videos = {
      200: { detail: detailOf(200, { prev: { no: 100 } }), chats: [chatsFor(2, [500])] },
      300: { detail: detailOf(300, { prev: { no: 200 } }), chats: [[]] },
    };
    const { api, log } = makeWorld(videos);
    await api.resolve("200");
    const before = log.detail.length;
    const r = await api.resolve("300");
    check(r.part === 3 && r.at === OPEN + 2 * PART_MS && log.detail.length - before === 1,
      `2부를 알면 3부 상세만 받고 센다 (상세 ${log.detail.slice(before)})`);
  }

  console.log("[9] ③ 업로드 영상·이상한 채팅·실패");
  {
    const videos = {
      700: { detail: { videoNo: 700, publishDate: "2026-12-01 10:00:00", duration: 300 } },
      800: { detail: detailOf(800), chats: [[{ messageTime: OPEN - 3 * 3600 * 1000, playerMessageTime: 0 }]] },
      900: { detail: detailOf(900, { prev: { no: 800 } }), chatStatus: 500 },
    };
    const { api, log, clock } = makeWorld(videos);
    const up = await api.resolve("700");
    check(up.at === 0 && up.source === "none" && log.chats.length === 0, "업로드 영상(liveOpenDate 없음)은 0, 채팅을 받지 않는다");
    const odd = await api.resolve("800");
    check(odd.at === OPEN && odd.source === "open", "liveOpenDate 보다 한참 이른 채팅 값은 믿지 않는다");
    const failed = await api.resolve("900");
    check(failed.at === OPEN + PART_MS && failed.source === "chain", "채팅 요청이 실패하면 사슬로 센다(앞 영상이 같은 방송 1부 → 2부)");
    const chatsBefore = log.chats.length;
    await api.resolve("900");
    check(log.chats.length === chatsBefore, "실패 결과도 잠깐은 기억한다");
    clock.now += 61 * 1000;
    videos[900].chatStatus = 0;
    videos[900].chats = [chatsFor(2, [100])];
    const retry = await api.resolve("900");
    check(retry.at === partStart(2) && retry.source === "chat", "1분 뒤에는 다시 잰다");
    const missing = await api.resolve("12345");
    check(missing.at === 0 && missing.source === "none", "상세가 없으면 0");
    check((await api.resolve("abc")).at === 0, "번호가 아니면 0");
  }

  console.log("[10] 빠른 판정(목록 카드)");
  {
    const videos = {
      100: { detail: detailOf(100, { prev: { no: 90, livePv: 1 } }), chats: [chatsFor(1, [100])] },
      200: { detail: detailOf(200, { prev: { no: 100 } }), chats: [chatsFor(2, [100])] },
    };
    const { api, log } = makeWorld(videos);
    const q1 = await api.resolve("100", { quick: true });
    check(q1.at === OPEN && log.chats.length === 0, "같은 방송의 앞 영상이 없으면 채팅을 받지 않고 liveOpenDate");
    const q2 = await api.resolve("200", { quick: true });
    check(q2.at === partStart(2) && q2.source === "chat", "앞 영상이 같은 방송이면 조각 시작을 잰다");
    check(api.peek("100") === null, "빠른 판정 값은 정확한 값으로 치지 않는다");
    const full = await api.resolve("100");
    check(full.at === partStart(1) && full.source === "chat", "정확한 값을 물으면 채팅으로 다시 잰다");
    await api.resolve("100", { quick: true });
    check(api.peek("100")?.source === "chat", "빠른 판정이 정확한 값을 덮어쓰지 않는다");
  }

  console.log("[11] 연결");
  {
    const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
    const manifest = JSON.parse(read("manifest.json"));
    const isolated = manifest.content_scripts.find((e) => e.js.includes("src/content.js")).js;
    check(isolated.indexOf("src/vodStartTime.js") >= 0 && isolated.indexOf("src/vodStartTime.js") < isolated.indexOf("src/content.js"), "치지직 페이지(content.js 앞)");
    check(manifest.content_scripts.some((e) => e.world === "MAIN" && e.run_at === "document_start" && e.js.includes("src/vodStartTime.js")),
      "MAIN 월드(스크린샷 이름): audioMixer.js(document_idle)보다 먼저 document_start 에 싣는다");
    {
      // Chrome 은 같은 파일이 두 월드에 같은 run_at 으로 있으면 한쪽에만 넣는다. 오류가 없어 모르고 지나간다.
      const seen = new Map();
      const clash = [];
      for (const e of manifest.content_scripts) {
        for (const file of e.js) {
          const key = `${file}|${e.run_at || "document_idle"}`;
          const world = e.world || "ISOLATED";
          if (seen.has(key) && seen.get(key) !== world) clash.push(file);
          seen.set(key, world);
        }
      }
      check(clash.length === 0, `같은 파일을 두 월드에 같은 실행 시점으로 올리지 않는다${clash.length ? `: ${clash.join()}` : ""}`);
    }
    for (const page of ["chatArchive.html", "chatRecap.html"]) {
      const html = read(page);
      check(html.indexOf("src/vodStartTime.js") > 0 && html.indexOf("src/vodStartTime.js") < html.indexOf("src/replayPicker.js"), `${page}: replayPicker.js 앞`);
    }
    const content = read("src/content.js");
    check(/vodClockParts\(seekPreviewState\.videoStartAt \+ seconds \* 1000\)/.test(content), "재생바 썸네일 실제 시각은 영상 시작 시각 기준");
    check(/`방송 시작 시각 : \$\{escapeHtml\(formatVodClock\(seekPreviewState\.liveOpenAt\)\)\}`/.test(content), "정보 툴팁 '방송 시작 시각'은 원래 방송 시작 시각 그대로");
    check(/Number\(seekPreviewState\.videoStartAt\) > 0[\s\S]{0,120}resolveVodVideoStart\(videoNo\)/.test(content), "채팅 기록·멀티뷰 다시보기 맞추기(recapVodStartAt)도 영상 시작 시각");
    check((content.match(/VOD_START_API\?\.noteChats\(videoNo, content\?\.videoChats\)/g) || []).length === 3, "다시보기 채팅을 받는 세 순회가 채팅을 넘긴다");
    check(/globalThis\.CheeseVodStartTime\.resolve\(ref\.id\)/.test(read("src/audioMixer.js")), "스크린샷 장면 시각도 영상 시작 시각");
    check(/CheeseVodStartTime\?\.resolve\(no\)/.test(read("src/chatArchive.js")), "채팅 보관함 '다시보기 그 시점'도 영상 시작 시각");
    check(/CheeseVodStartTime\.resolve\(job\.no, \{ detail: content, quick: true \}\)/.test(read("src/replayPicker.js")), "다시보기 고르기 카드는 빠른 판정");
  }

  console.log("[12] 다시보기 카드 날짜 툴팁: 2부부터 '영상 시작 시각'");
  {
    const content = fs.readFileSync(path.join(ROOT, "src/content.js"), "utf8");
    const pick = (re) => content.match(re)[0];
    const videos = {
      100: { detail: { ...detailOf(100, { prev: { no: 90, livePv: 1 } }), publishDate: "2026-12-02 12:00:00" }, chats: [chatsFor(1, [100])] },
      200: { detail: { ...detailOf(200, { prev: { no: 100 } }), publishDate: "2026-12-04 21:00:00" }, chats: [chatsFor(2, [100])] },
      700: { detail: { videoNo: 700, publishDate: "2026-12-01 10:00:00", duration: 300 } },
    };
    const world = makeWorld(videos);
    const ctx = {
      Map, Set, Number, String, Promise, JSON,
      VOD_START_API: world.api,
      cardDateHoverInfo: null,
      cardDateHoverTarget: null,
      cardDateHoverVideoNo: "",
      renderCardDateTooltip() {},
    };
    // 카드도 같은 가짜 API 를 쓴다(상세 요청은 카드가 직접 한다).
    ctx.fetch = world.ctx.fetch;
    vm.runInNewContext(
      `${pick(/  function parsePublishDate\(value\) \{[\s\S]*?\n  \}\n/)}
      const cardDateCache = new Map();
      const cardDateFetching = new Set();
      ${pick(/  async function fetchCardVideoDates\(videoNo\) \{[\s\S]*?\n  \}\n/)}
      this.fetchCardVideoDates = fetchCardVideoDates; this.cache = cardDateCache;`,
      ctx,
    );
    await ctx.fetchCardVideoDates("100");
    await ctx.fetchCardVideoDates("200");
    await ctx.fetchCardVideoDates("700");
    const c1 = ctx.cache.get("100");
    const c2 = ctx.cache.get("200");
    const c7 = ctx.cache.get("700");
    check(c1.liveOpenAt === OPEN && c1.videoStartAt === 0 && c1.part === 1, "1부 카드는 영상 시작 시각을 따로 두지 않는다");
    check(c2.liveOpenAt === OPEN && c2.videoStartAt === partStart(2) && c2.part === 2, "2부 카드는 그 조각의 시작 시각과 조각 번호");
    check(c7.liveOpenAt === 0 && c7.videoStartAt === 0, "업로드 영상은 그대로");
    check(!world.log.chats.some((x) => x.no === "100"), "1부(같은 방송의 앞 영상 없음) 카드는 채팅을 받지 않는다");
    check(/if \(dates\.videoStartAt && dates\.part > 1\) \{\s*parts\.push\(`영상 시작 시각 : \$\{formatVodClock\(dates\.videoStartAt\)\} \(\$\{dates\.part\}부\)`\);/.test(content),
      "툴팁에 '영상 시작 시각 : … (N부)' 줄을 '방송 시작 시각' 아래에 더한다");
  }

  console.log("[13] 다시보기 시청 화면 정보 툴팁: 2부부터 '영상 시작 시각'");
  {
    const content = fs.readFileSync(path.join(ROOT, "src/content.js"), "utf8");
    const fn = content.match(/  function videoInfoDatesHtml\(\) \{[\s\S]*?\n  \}\n/)[0];
    const { api } = makeWorld({});
    const html = (state) => {
      const ctx = {
        Number,
        seekPreviewState: state,
        VOD_START_API: api,
        escapeHtml: (v) => String(v),
        formatVodClock: (ms) => `T${(ms - OPEN) / 1000}`,
      };
      vm.runInNewContext(`${fn}\nthis.out = videoInfoDatesHtml();`, ctx);
      return ctx.out;
    };
    const publishAt = OPEN + 3 * 86400000;
    const p2 = html({ publishAt, liveOpenAt: OPEN, videoStartAt: partStart(2) });
    check(p2.split("<br>").length === 3 && p2.endsWith(`영상 시작 시각 : T${(partStart(2) - OPEN) / 1000} (2부)`),
      `2부는 '영상 시작 시각 : … (2부)' 줄을 더한다 (${p2})`);
    check(p2.includes("방송 시작 시각 : T0"), "'방송 시작 시각'은 원래 방송 시작 그대로");
    const p1 = html({ publishAt, liveOpenAt: OPEN, videoStartAt: partStart(1) });
    check(p1.split("<br>").length === 2 && !p1.includes("영상 시작 시각"), "1부는 예전처럼 두 줄");
    const wait = html({ publishAt, liveOpenAt: OPEN, videoStartAt: 0 });
    check(!wait.includes("영상 시작 시각"), "시작 시각을 재기 전에는 줄을 넣지 않는다");
    const upload = html({ publishAt, liveOpenAt: 0, videoStartAt: 0 });
    check(upload.split("<br>").length === 1, "업로드 영상은 등록일만");
    check(/videoInfoHoverTrigger\?\.isConnected &&[\s\S]{0,160}showVideoInfoTooltip\(videoInfoHoverTrigger\)/.test(content),
      "툴팁이 떠 있는 동안 시작 시각을 재면 바로 다시 그린다");
  }

  console.log(failures ? `\n${failures}개 실패` : "\n모두 통과");
  process.exit(failures ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

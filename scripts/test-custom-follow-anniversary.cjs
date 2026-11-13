// 전용 팔로잉 목록: 치지직 사이드바처럼 오늘 기념일(생일·방송 N주년·등급 승급)인 채널 프로필에 기념일 아이콘을 붙인다.
//
// 실측(팔로잉 API channel.anniversary):
//   { anniversaryType: "BIRTHDAY", label: "생일", tag: "생일", anniversaryDateTime: "2026-11-13 00:00:00" }
//   { anniversaryType: "FIRST_BROADCAST", label: "방송 4주년", … }
//   이틀 뒤 생일도 들어 있다 → '오늘인지'를 따로 판정해야 한다.
// 치지직 번들의 판정: 한국 시간 날짜가 오늘이면 표시, 등급 승급은 그 시각이 지나야 표시,
//   파티(인원 2명 이상) 배지가 같은 자리를 쓰면 파티를 보인다. 아이콘 CSS: absolute, bottom 0, right -2px, z-index 1.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const SRC = fs.readFileSync(path.join(__dirname, "../src/content.js"), "utf8");
const CSS = fs.readFileSync(path.join(__dirname, "../src/content.css"), "utf8");
let failed = 0;
const check = (ok, name) => {
  if (ok) console.log(`  PASS ${name}`);
  else {
    failed += 1;
    console.log(`  FAIL ${name}`);
  }
};
function sliceFn(name) {
  const at = SRC.indexOf(`  function ${name}(`);
  if (at < 0) throw Error(`함수를 찾지 못했다: ${name}`);
  const end = SRC.indexOf("\n  }\n", at);
  return SRC.slice(at, end + 4);
}
function sliceConst(name) {
  const at = SRC.indexOf(`  const ${name} = `);
  if (at < 0) throw Error(`상수를 찾지 못했다: ${name}`);
  return SRC.slice(at, SRC.indexOf("\n", at));
}

const ctx = {
  escapeHtml: (v) => String(v).replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[m]),
  featureFlags: { sbFollowFavEnabled: false },
  customFollowFavorites: new Set(),
  customFollowSquares: new Map(),
  customFollowFavSort: "name",
  customFollowGroupSortKey: "",
  CUSTOM_FOLLOW_FAV_SORT_TARGET: "fav",
  CHANNEL_PROFILE_RADIUS_TARGET_CLASS: "cheese-channel-profile-radius-target",
  CUSTOM_FOLLOW_DEFAULT_PROFILE_LIGHT_URL: "light.png",
  CUSTOM_FOLLOW_DEFAULT_PROFILE_DARK_URL: "dark.png",
  CheeseVerifiedMark: { kind: () => "" },
  customFollowProfileThumb: (u) => u,
  customFollowPartyIcon: (cls) => `<svg class="${cls}" data-party="1"></svg>`,
  NOW: 0,
};
ctx.escapeAttribute = ctx.escapeHtml;
vm.createContext(ctx);
vm.runInContext(
  [
    sliceFn("normalizeChannelAnniversary"),
    sliceConst("CHANNEL_ANNIVERSARY_KST_MS"),
    sliceFn("isChannelAnniversaryToday"),
    "let customFollowAnniversarySeq = 0;",
    sliceFn("customFollowAnniversaryIcon"),
    sliceFn("createCustomFollowItemHtml"),
    "this.api = { normalizeChannelAnniversary, isChannelAnniversaryToday, createCustomFollowItemHtml };",
  ].join("\n"),
  ctx,
);
const { normalizeChannelAnniversary: norm, isChannelAnniversaryToday: isToday, createCustomFollowItemHtml: render } = ctx.api;

console.log("값 정리");
const birthday = norm({ anniversaryType: "BIRTHDAY", label: "생일", tag: "생일", anniversaryDateTime: "2026-11-13 00:00:00" });
check(birthday && birthday.type === "BIRTHDAY" && birthday.at === "2026-11-13 00:00:00" && birthday.label === "생일", "API 값을 type·at·label 로 줄인다");
check(norm(null) === null && norm({ anniversaryType: "BIRTHDAY" }) === null && norm({ anniversaryDateTime: "2026/11/13" }) === null, "날짜가 없거나 모양이 다르면 버린다");

console.log("오늘인지(한국 시간)");
const utc = (s) => Date.parse(s);
check(isToday(birthday, utc("2026-11-12T15:00:00Z")), "한국 시간 11/13 00:00 → 오늘");
check(!isToday(birthday, utc("2026-11-12T14:59:59Z")), "한국 시간 11/12 23:59:59 → 아직 아니다");
check(isToday(birthday, utc("2026-11-13T14:59:59Z")), "한국 시간 11/13 23:59:59 → 오늘");
check(!isToday(birthday, utc("2026-11-13T15:00:00Z")), "한국 시간 11/14 00:00 → 끝");
const later = norm({ anniversaryType: "BIRTHDAY", anniversaryDateTime: "2026-11-15 00:00:00" });
check(!isToday(later, utc("2026-11-13T03:00:00Z")), "이틀 뒤 생일은 보이지 않는다");
const upgrade = norm({ anniversaryType: "PARTNER_UPGRADE", anniversaryDateTime: "2026-11-13 15:00:00" });
check(!isToday(upgrade, utc("2026-11-13T05:59:00Z")) && isToday(upgrade, utc("2026-11-13T06:00:00Z")),
  "등급 승급은 그 시각(한국 15:00)이 지나야 보인다");
check(!isToday(null) && !isToday({}), "기념일이 없으면 false");

console.log("그리기");
const RealDate = Date;
const fixedNow = utc("2026-11-13T03:00:00Z");
ctx.Date = class extends RealDate {
  static now() {
    return fixedNow;
  }
};
const base = { channelId: "c0ffee", name: "가상채널", imageUrl: "a.png", live: false, anniversary: birthday };
const html1 = render(base, null, "");
const html2 = render({ ...base, live: true }, { iconAnniversary: "_icon_anniversary_x1" }, "");
check(/<svg[^>]*class="cheese-cf-anniversary-icon"/.test(html1) && /<span class="blind">기념일<\/span>/.test(html1),
  "오프라인 채널도 오늘 기념일이면 아이콘(폴백 클래스)과 '기념일' 안내를 붙인다");
check(/<svg[^>]*class="_icon_anniversary_x1"/.test(html2), "네이티브 클래스를 거뒀으면 그 클래스를 쓴다");
const ids = [...(html1 + html2).matchAll(/linearGradient id="([^"]+)"/g)].map((m) => m[1]);
check(ids.length === 2 && ids[0] !== ids[1] && (html1 + html2).includes(`url(#${ids[1]})`), "그라디언트 id 는 항목마다 다르다");
const profile = html1.slice(html1.indexOf("cheese-cf-avatar"), html1.indexOf("cheese-cf-info") > 0 ? html1.indexOf("cheese-cf-info") : undefined);
check(/<img[^>]*>[\s\S]*cheese-cf-anniversary-icon/.test(profile), "아이콘은 프로필 칸 안, 이미지 뒤에 둔다");
const party = render({ ...base, live: true, party: { partyNo: 1, others: 2 } }, null, "");
check(/data-party="1"/.test(party) && !/anniversary-icon/.test(party), "파티 배지가 있으면 기념일 대신 파티를 보인다");
check(!/anniversary/.test(render({ ...base, anniversary: later }, null, "")), "오늘이 아니면 붙이지 않는다");
ctx.Date = RealDate;

console.log("데이터 흐름");
check(/anniversary: normalizeChannelAnniversary\(item\?\.channel\?\.anniversary\)/.test(sliceFn("normalizeHeaderFollowLiveItem")), "팔로잉 라이브 목록에서 기념일을 받는다");
check(/anniversary: normalizeChannelAnniversary\(ch\.anniversary\)/.test(sliceFn("normalizeFetchedFollowings")), "전체 팔로잉(오프라인 포함)에서 기념일을 받는다");
const merge = sliceFn("mergeCustomFollowItems");
check(/anniversary: live\?\.anniversary \|\| ch\.anniversary \|\| null/.test(merge) && /anniversary: live\.anniversary \|\| null/.test(merge),
  "두 목록을 합칠 때 라이브 값 우선, 없으면 전체 목록 값");
check(/isChannelAnniversaryToday\(item\.anniversary\)/.test(sliceFn("createCustomFollowItemsSignature")),
  "자정이 지나면 다시 그리도록 '오늘인지'를 변경 감지 서명에 넣는다");
check(/iconAnniversary: clean\(\s*ul\.querySelector\('svg\[class\*="_icon_anniversary_"\]'\)/.test(SRC), "네이티브 기념일 아이콘 클래스를 목록 전체에서 거둔다");
check(/\.cheese-cf-anniversary-icon \{\s*bottom: 0;\s*position: absolute;\s*right: -2px;\s*z-index: 1;\s*\}/.test(CSS), "폴백 CSS 는 네이티브 실측 위치와 같다");

console.log("팔로잉 미리보기");
const previewToday = sliceFn("followPreviewAnniversaryToday");
check(/svg\[class\*="_icon_anniversary_"\], \.cheese-cf-anniversary-icon/.test(previewToday) &&
  /customFollowItems\.find\(/.test(previewToday) && /headerFollowLiveItems\.find\(/.test(previewToday) &&
  /isChannelAnniversaryToday\(item\?\.anniversary\)/.test(previewToday),
  "live-detail 에 기념일이 없어, 호버한 줄의 아이콘이나 받아 둔 팔로잉 목록으로 정한다");
const meta = sliceFn("renderFollowPreviewMeta");
check((meta.match(/anniversaryHtml \+\s*`<\/span>`/g) || []).length === 2 && /followPreviewAnniversaryHtml\(placeholder\)/.test(meta),
  "카드 배치·기본 배치 모두 프로필 안에 붙이고, 자리 막대일 때는 붙이지 않는다");
check(/#cheese-follow-preview \.cheese-follow-preview-meta-profile \{\s*position: relative;/.test(CSS) &&
  /\.cheese-follow-preview-meta-anniversary \{\s*position: absolute;/.test(CSS), "미리보기 프로필 오른쪽 아래에 놓는다");

if (failed) {
  console.log(`\n${failed}개 실패`);
  process.exit(1);
}
console.log("\n전부 통과");

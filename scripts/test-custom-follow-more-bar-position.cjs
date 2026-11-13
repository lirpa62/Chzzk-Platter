// 전용 팔로잉: '더보기(N)·접기' 막대를 목록 위 / 목록 끝 / 양쪽에 둘 수 있다(기본 위 = 예전과 같음).
// 의견: 목록 위에만 있어 끝까지 내려 읽다 막히면 다시 올라가 '더보기'를 눌러야 했다.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const SRC = fs.readFileSync(path.join(__dirname, "../src/content.js"), "utf8");
const CSS = fs.readFileSync(path.join(__dirname, "../src/content.css"), "utf8");
const HTML = fs.readFileSync(path.join(__dirname, "../settings.html"), "utf8");
const SETTINGS = fs.readFileSync(path.join(__dirname, "../src/settings.js"), "utf8");
let failed = 0;
const check = (ok, name) => {
  if (ok) console.log(`  PASS ${name}`);
  else {
    failed += 1;
    console.log(`  FAIL ${name}`);
  }
};
const sliceFn = (name) => {
  const at = SRC.indexOf(`  function ${name}(`);
  if (at < 0) throw Error(`함수를 찾지 못했다: ${name}`);
  return SRC.slice(at, SRC.indexOf("\n  }\n", at) + 4);
};
const ctx = {
  featureFlags: {},
  customFollowGroupCollapsed: {},
  customFollowStarMode: {},
  customFollowSectionSorting: false,
  customFollowFavSort: "name",
  customFollowGroupSortKey: "",
  CUSTOM_FOLLOW_FAV_SORT_TARGET: "fav",
  escapeAttribute: (v) => String(v),
  customFollowLucideIcon: () => "<svg></svg>",
  customFollowSectionSortAttrs: () => "",
  customFollowSectionDragHandle: () => "",
  createCustomFollowItemHtml: (item) => `<li data-id="${item.id}"></li>`,
};
vm.createContext(ctx);
vm.runInContext(`let customFollowMoreBarPos = "top";\n${sliceFn("customFollowMoreBars")}\n${sliceFn("renderCustomFollowChannelSection")}\nthis.setPos = (p) => { customFollowMoreBarPos = p; };\nthis.render = renderCustomFollowChannelSection;`, ctx);
const items = Array.from({ length: 30 }, (_, i) => ({ id: i }));
const render = (pos, shown = 10) => {
  ctx.setPos(pos);
  return ctx.render({ key: "following", label: "팔로잉", items, shown, initial: 10, h: null, expandedNow: "" });
};
const order = (html) => {
  const ul = html.indexOf("<ul");
  const ulEnd = html.indexOf("</ul>");
  const bars = [...html.matchAll(/class="cheese-cf-area-more-bar( is-bottom)?"/g)].map((m) => ({ at: m.index, bottom: !!m[1] }));
  return bars.map((b) => (b.at < ul ? "위" : b.at > ulEnd ? "아래" : "?") + (b.bottom ? "(is-bottom)" : "")).join(",");
};
check(order(render("top")) === "위", "기본 '위': 목록 위에만(예전과 같음)");
check(order(render("bottom")) === "아래(is-bottom)", "'아래': 목록 끝에만");
check(order(render("both")) === "위,아래(is-bottom)", "'위·아래': 양쪽");
check(/data-cf-section-more="following:expand">더보기 <small>\(20\)<\/small>/.test(render("bottom")), "아래 막대도 같은 더보기(N) 버튼");
check(!/cheese-cf-area-more-bar/.test(render("both", 30).replace(/data-cf-section-more="following:collapse"/g, "")) || /following:collapse/.test(render("both", 30)),
  "다 펼치면 '접기'만 남는다");
check((SRC.match(/customFollowMoreBars\(moreHtml\)\.bottom/g) || []).length === 3, "팔로잉·즐겨찾기(같은 함수)·추천·그룹 영역 모두 적용");
check(/if \(fromBottom && action !== "expand"\) \{\s*keepCustomFollowAreaInView\(/.test(SRC) &&
  /if \(fromBottom && groupMore\.dataset\.cfGroupMore !== "expand"\) \{\s*keepCustomFollowAreaInView\(/.test(SRC),
  "목록 끝 막대에서 '접기'를 누르면 그 영역이 보이게 맞춘다");
check(/customFollowMoreBarPos = CUSTOM_FOLLOW_MORE_BAR_POSITIONS\.has\(moreBarPos\) \? moreBarPos : "top";/.test(SRC) &&
  /changes\[CUSTOM_FOLLOW_MORE_BAR_POS_KEY\] \|\|/.test(SRC), "저장값을 읽고, 바꾸면 바로 다시 그린다");
check(HTML.includes("data-cf-more-bar-pos") && /"cheeseFollowMoreBarPosition",/.test(SETTINGS) &&
  /if \(key === "cheeseFollowMoreBarPosition"\) \{\s*return \["top", "bottom", "both"\]\.includes\(value\) \? value : undefined;/.test(SETTINGS),
  "설정 화면·백업 키·불러오기 검사");
check(/\.cheese-cf-area-more-bar\.is-bottom \{\s*padding-top: 4px;/.test(CSS), "목록 끝 막대는 마지막 채널과 조금 띄운다");
if (failed) {
  console.log(`\n${failed}개 실패`);
  process.exit(1);
}
console.log("\n전부 통과");

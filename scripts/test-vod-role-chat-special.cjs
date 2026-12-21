// 다시보기 방장·매니저 채팅 패널의 후원·구독·구독권 선물 줄.
//
// content.js 의 실제 그리기 함수와 실제 content.css 를 헤드리스 Chrome 에 올려 확인한다.
// - 특수 줄: 종류 꼬리표 + 전체 테두리(왼쪽 띠가 아니다), 줄 높이는 일반 줄과 같다.
// - 칩(전체·채팅·후원·구독): 걸러도 원래 순번(data-recap-index)을 유지한다.
// - 칩으로 현재 줄이 숨으면 보이는 줄 가운데 앞선 마지막 줄을 현재로 표시한다.
// - 투명 닉네임: 보낸 사람·받는 사람 모두 '투명 닉네임'으로 쓴다.
// - 구독 배지: 역할 배지 다음, 닉네임 앞.

const { spawn } = require("node:child_process");
const { mkdtempSync, rmSync, readFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");

const js = readFileSync("src/content.js", "utf8");
const css = readFileSync("src/content.css", "utf8");
const verifiedMark = readFileSync("src/verifiedMark.js", "utf8");

// 2칸 들여쓰기의 함수·상수를 통째로 떼어 온다.
function grab(name) {
  const re = new RegExp(`\\n  (?:async )?(?:function ${name}\\(|const ${name} = )`);
  const m = re.exec(js);
  if (!m) throw Error(`${name} 를 찾지 못했다`);
  const start = m.index + 1;
  const end = js.slice(start).search(/\n  (?:\}|\]|\});?\n/);
  if (end < 0) throw Error(`${name} 끝을 찾지 못했다`);
  const tail = js.slice(start + end).match(/^\n  (?:\}|\]|\});?/)[0];
  return js.slice(start, start + end + tail.length);
}

const pieces = [
  "CHAT_ROLE_BADGES",
  "roleChatNeedsSymbol",
  "roleChatMarkHtml",
  "ROLE_CHAT_FILTERS",
  "roleChatGroup",
  "renderRoleChatFilterBar",
  "roleChatSpecialTag",
  "donationTone",
  "DONATION_TYPE_LABEL",
  "tierText",
  "donationBadgeEl",
  "renderRecapRolePanelBody",
  "updateRecapPanelCurrentItemFor",
].map(grab).join("\n");

const harness = `
${verifiedMark}
const ROLE_CHAT_PANEL_CLASS = "cheese-role-chat-panel";
const RECAP_PANEL_CLASS = "cheese-chat-recap-panel";
let roleChatPanelCurrentIndex = "";
let recapPanelCurrentIndex = "";
let roleChatPanelFilter = "all";
const roleChatState = { items: [], loading: false, failed: false, progress: 0 };
window.__currentIndex = -1;
const findCurrentChatRecapItemIndex = () => window.__currentIndex;
const scrollPanelListToButton = () => {};
const syncRoleChatCollectButton = () => {};
const formatSeconds = (s) => String(s);
const escapeAttribute = (s) => String(s).replace(/"/g, "&quot;");
const escapeHtml = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const renderRecapMessageHtml = (text) => escapeHtml(text || "");
const getPlayerDuration = () => 0;
const findPlayerSliderProgressWrap = () => null;
const seekVideoToCommentTimestamp = () => {};
const updateChatRecapPanelCurrentItem = () => updateRecapPanelCurrentItemFor("role", { scroll: true });
${pieces}
function renderRoleChatPanel(panel) {
  const head = panel.querySelector(".cheese-search-comment-panel-head");
  panel.replaceChildren();
  if (head) panel.append(head);
  renderRecapRolePanelBody(panel);
  updateRecapPanelCurrentItemFor("role", { scroll: true });
}
window.__render = (items) => {
  roleChatState.items = items;
  const panel = document.querySelector(".cheese-role-chat-panel");
  renderRoleChatPanel(panel);
  return true;
};
window.__current = (index) => {
  window.__currentIndex = index;
  roleChatPanelCurrentIndex = "x";
  updateRecapPanelCurrentItemFor("role");
  return document.querySelector("[data-recap-index].is-current")?.dataset.recapIndex ?? "";
};
`;

const SUB = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const items = [
  { vMs: 1000, kind: "streamer", nickname: "가짜방장", text: "안녕하세요", badge: "", subBadge: "", mark: "" },
  { vMs: 2000, kind: "manager", nickname: "가짜매니저", text: "화이팅", badge: "", subBadge: SUB, mark: "",
    sp: { t: "donation", type: "CHAT", amount: 10000 } },
  { vMs: 3000, kind: "partner", nickname: "가짜파트너", text: "", badge: "", subBadge: "", mark: "partner",
    sp: { t: "subscription", month: 3, tier: 1, tierName: "" } },
  { vMs: 4000, kind: "viewer", nickname: "익명의 후원자", text: "", badge: "", subBadge: "", mark: "",
    sp: { t: "gift", quantity: 5, tier: 1, tierName: "", to: "가짜매니저", toTnick: false } },
  { vMs: 5000, kind: "manager", nickname: "가짜매니저", text: "감사합니다", badge: "", subBadge: "", mark: "" },
  { vMs: 6000, kind: "manager", nickname: "", tnick: true, text: "", badge: "", subBadge: "", mark: "",
    sp: { t: "gift", quantity: 1, tier: 1, tierName: "", to: "", toTnick: true } },
  { vMs: 7000, kind: "viewer", nickname: "", hidden: true, text: "", badge: "", subBadge: "", mark: "",
    sp: { t: "gift", quantity: 2, tier: 1, tierName: "", to: "가짜매니저", toTnick: false } },
  { vMs: 8000, kind: "manager", nickname: "가짜매니저", text: "", badge: "", subBadge: "", mark: "",
    sp: { t: "gift", quantity: 1, tier: 1, tierName: "", to: "", toHidden: true } },
];

const dir = mkdtempSync(join(tmpdir(), "cheese-rcs-"));
const b = spawn(
  process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ["--headless=new", "--disable-gpu", "--no-first-run", "--remote-debugging-pipe", `--user-data-dir=${dir}`],
  { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] },
);
let buf = "";
let seq = 0;
const pend = new Map();
b.stdio[4].on("data", (c) => {
  buf += c;
  for (let e; (e = buf.indexOf("\0")) >= 0;) {
    const raw = buf.slice(0, e);
    buf = buf.slice(e + 1);
    if (!raw) continue;
    const m = JSON.parse(raw);
    const j = pend.get(m.id);
    if (!j) continue;
    pend.delete(m.id);
    m.error ? j.reject(Error(JSON.stringify(m.error))) : j.resolve(m.result);
  }
});
const call = (m, p = {}, s) => new Promise((res, rej) => {
  const id = ++seq;
  pend.set(id, { resolve: res, reject: rej });
  b.stdio[3].write(JSON.stringify({ id, method: m, params: p, sessionId: s }) + "\0");
});

let failed = 0;
const ok = (c, l) => {
  console.log((c ? "  PASS " : "  FAIL ") + l);
  if (!c) failed += 1;
};

(async () => {
  const { targetId } = await call("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
  const ev = async (e) => {
    const r = await call("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true }, sessionId);
    if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails));
    return r.result.value;
  };
  await ev(`(()=>{
    const st=document.createElement('style');
    st.textContent=${JSON.stringify(css)};
    document.head.appendChild(st);
    document.body.innerHTML='<div class="cheese-search-comment-timestamp-panel cheese-role-chat-panel" style="width:380px;left:0;top:0">'+
      '<div class="cheese-search-comment-panel-head"><strong>방장·매니저 채팅</strong></div></div>';
    const sc=document.createElement('script');
    sc.textContent=${JSON.stringify(harness)};
    document.head.appendChild(sc);
    return true;})()`);
  await ev(`window.__render(${JSON.stringify(items)})`);

  console.log("[칩]");
  const chips = await ev(`[...document.querySelectorAll('.cheese-recap-filter-chip')].map(c=>c.textContent)`);
  ok(JSON.stringify(chips) === JSON.stringify(["전체 8", "채팅 2", "후원 1", "구독 5"]), `칩 ${chips.join(" / ")}`);

  console.log("\n[특수 줄 모양]");
  const look = await ev(`(()=>{
    const rows=[...document.querySelectorAll('.cheese-recap-role-list [data-recap-index]')];
    const box=(el)=>{const s=getComputedStyle(el);return {
      cls:el.className, h:Math.round(el.getBoundingClientRect().height),
      bt:s.borderTopWidth, bl:s.borderLeftWidth, br:s.borderRightWidth, bs:s.borderTopStyle, shadow:s.boxShadow,
      tag:el.querySelector('.cheese-recap-donation')?.textContent||'',
      who:[...el.querySelectorAll('.cheese-recap-role-who > *')].map(n=>n.tagName+(n.className?'.'+n.className:'')),
      text:el.textContent};};
    return rows.map(box);})()`);
  ok(!/is-role-special/.test(look[0].cls), "일반 채팅 줄에는 테두리 클래스가 없다");
  ok(/is-role-special/.test(look[1].cls) && /is-sp-cyan/.test(look[1].cls), "만 치즈 후원 줄은 cyan 테두리");
  ok(look[1].bt === "1px" && look[1].bl === "1px" && look[1].br === "1px" && look[1].bs === "solid", `전체 테두리 (위 ${look[1].bt}, 왼 ${look[1].bl}, 오 ${look[1].br})`);
  ok(look[1].shadow === "none", "왼쪽 막대 그림자가 없다");
  ok(look[1].tag === "채팅 후원 10,000", `후원 꼬리표 '${look[1].tag}'`);
  ok(look[2].tag === "구독 1티어 3개월" && /is-sp-subscription/.test(look[2].cls), `구독 꼬리표 '${look[2].tag}'`);
  ok(look[3].tag === "구독권 → 가짜매니저 · 5개" && /is-sp-gift/.test(look[3].cls), `선물 꼬리표 '${look[3].tag}'`);
  ok(look[0].h === look[4].h && look[1].h === look[0].h, `한 줄 높이가 같다 (일반 ${look[0].h} / 특수 ${look[1].h})`);
  ok(look[1].who.join(",") === "I.cheese-peak-role-badge,IMG.cheese-peak-role-badge cheese-recap-role-sub,B", `구독 배지는 역할 배지 다음·닉네임 앞 (${look[1].who.join(",")})`);

  console.log("\n[투명 닉네임]");
  ok(look[5].text.includes("투명 닉네임") && look[5].tag === "구독권 → 투명 닉네임 · 1개", `보낸 사람·받는 사람 모두 '투명 닉네임' (${look[5].tag})`);
  ok(await ev(`document.querySelector('[data-recap-index="5"] .cheese-recap-role-who b').classList.contains('is-tnick')`), "보낸 사람 이름 칸은 is-tnick");

  console.log("\n[일반 시청자]");
  ok(await ev(`document.querySelector('[data-recap-index="6"] .cheese-recap-role-who b').textContent`) === "시청자", "일반 시청자가 보낸 선물 → 보낸 사람 '시청자'");
  ok(look[7].tag === "구독권 → 시청자 · 1개", `일반 시청자가 받은 선물 → '${look[7].tag}'`);

  console.log("\n[칩으로 거르기]");
  await ev(`document.querySelector('[data-role-chat-filter="subscription"]').click()`);
  const idx = await ev(`[...document.querySelectorAll('.cheese-recap-role-list [data-recap-index]')].map(b=>b.dataset.recapIndex)`);
  ok(JSON.stringify(idx) === '["2","3","5","6","7"]', `구독 칩 → 원래 순번 유지 (${idx.join(",")})`);
  ok(await ev(`document.querySelector('[data-role-chat-filter="subscription"]').getAttribute('aria-pressed')==='true'`), "누른 칩이 켜진다");
  ok(await ev(`window.__current(4)`) === "3", "현재 줄(4)이 숨으면 앞선 보이는 줄(3)을 현재로");
  ok(await ev(`window.__current(1)`) === "", "앞선 보이는 줄이 없으면 현재 표시 없음");
  ok(await ev(`window.__current(5)`) === "5", "보이는 줄은 그대로 현재");
  const cur = await ev(`(()=>{const el=document.querySelector('[data-recap-index="5"]');const s=getComputedStyle(el);return s.backgroundColor;})()`);
  ok(cur === "rgba(37, 223, 151, 0.13)", `현재 줄은 특수 줄이어도 초록 바탕 (${cur})`);
  await ev(`document.querySelector('[data-role-chat-filter="all"]').click()`);
  ok(await ev(`document.querySelectorAll('.cheese-recap-role-list [data-recap-index]').length`) === 8, "전체 칩 → 다시 8줄");

  console.log("\n[갈래가 하나뿐이면 칩 없음]");
  await ev(`window.__render(${JSON.stringify(items.filter((row) => !row.sp))})`);
  ok(await ev(`document.querySelectorAll('.cheese-recap-filter-chip').length`) === 0, "채팅만 있으면 칩을 그리지 않는다");

  console.log("\n[패널 높이] 칩 줄이 있어도 목록 아래가 패널 밖으로 잘리지 않는다");
  // ⚠ 목록 최대 높이를 '패널 최대 높이 − 머리 54px'로만 계산해, 칩 줄(약 38px)만큼 목록 아래와 스크롤 막대가
  //   패널 밖으로 밀려 잘렸다(실기기에서 스크롤이 보이는 패널 아래로 계속 내려감).
  const many = Array.from({ length: 40 }, (_, i) => ({ ...items[i % items.length], vMs: (i + 1) * 1000 }));
  await ev(`(()=>{const p=document.querySelector('.cheese-role-chat-panel');
    p.style.setProperty('--cheese-search-comment-panel-max-height','300px');return true;})()`);
  for (const selecting of [false, true]) {
    await ev(`window.__render(${JSON.stringify(many)})`);
    if (selecting) {
      // 사진 고르기 막대처럼 머리 아래에 줄이 하나 더 붙은 경우.
      await ev(`(()=>{const bar=document.createElement('div');bar.style.height='40px';
        document.querySelector('.cheese-search-comment-panel-head').after(bar);return true;})()`);
    }
    const m = await ev(`(()=>{const p=document.querySelector('.cheese-role-chat-panel').getBoundingClientRect();
      const l=document.querySelector('.cheese-recap-role-list');const r=l.getBoundingClientRect();
      return {pb:Math.round(p.bottom),lb:Math.round(r.bottom),ph:Math.round(p.height),scroll:l.scrollHeight>l.clientHeight};})()`);
    const label = selecting ? "칩 + 고르기 막대" : "칩";
    ok(m.ph <= 300, `${label}: 패널 높이 ${m.ph} ≤ 300`);
    ok(m.lb <= m.pb, `${label}: 목록 아래 ${m.lb} ≤ 패널 아래 ${m.pb}`);
    ok(m.scroll, `${label}: 목록 안에서 스크롤된다`);
  }

  console.log(failed ? `\n실패 ${failed}건` : "\n전부 통과");
  process.exitCode = failed ? 1 : 0;
})()
  .catch((e) => {
    console.error("FAIL", e.message);
    process.exitCode = 1;
  })
  .finally(() => {
    b.kill("SIGTERM");
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {}
  });

// 전용 팔로잉 목록: 다시 그릴 때 바뀐 줄만 바꾸고, 시청자 수만 바뀐 줄은 글자만 바꾼다.
//
// 시청자 수만 바뀌어도 목록을 통째로 innerHTML 로 갈아 끼워, 전부 펼친 수천 줄 목록은 갱신마다
// 메인 스레드가 멈췄다(헤드리스 실측: 2853줄에서 갱신 한 번에 약 0.3초). 결과 화면은 통째로 다시
// 그린 것과 같아야 하고, 다른 코드가 줄을 옮겼으면 통째로 다시 그려야 한다.
const fs = require("node:fs");
const path = require("node:path");
const { mkdtempSync, rmSync } = fs;
const { tmpdir } = require("node:os");
const { join } = path;
const { spawn } = require("node:child_process");

const SRC = fs.readFileSync(path.join(__dirname, "../src/content.js"), "utf8");
const CSS = fs.readFileSync(path.join(__dirname, "../src/content.css"), "utf8");
const sliceFn = (name) => {
  const at = SRC.indexOf(`  function ${name}(`);
  if (at < 0) throw Error(`함수를 찾지 못했다: ${name}`);
  return SRC.slice(at, SRC.indexOf("\n  }\n", at) + 4);
};
const sliceConst = (name) => {
  const m = SRC.match(new RegExp(`\\n  (?:const|let) ${name} = [^\\n]+\\n`));
  if (!m) throw Error(`상수를 찾지 못했다: ${name}`);
  return m[0];
};

const dir = mkdtempSync(join(tmpdir(), "cheese-cfpatch-"));
const b = spawn(
  process.env.CHROME_BIN ||
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ["--headless=new", "--disable-gpu", "--no-first-run", "--remote-debugging-pipe", `--user-data-dir=${dir}`],
  { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] },
);
let buf = "",
  seq = 0;
const pend = new Map();
b.stdio[4].on("data", (c) => {
  buf += c;
  for (let e; (e = buf.indexOf("\0")) >= 0; ) {
    const raw = buf.slice(0, e);
    buf = buf.slice(e + 1);
    if (!raw) continue;
    const m = JSON.parse(raw),
      j = pend.get(m.id);
    if (!j) continue;
    pend.delete(m.id);
    m.error ? j.reject(Error(JSON.stringify(m.error))) : j.resolve(m.result);
  }
});
const call = (m, p = {}, s) =>
  new Promise((res, rej) => {
    const id = ++seq;
    pend.set(id, { resolve: res, reject: rej });
    b.stdio[3].write(JSON.stringify({ id, method: m, params: p, sessionId: s }) + "\0");
  });
let failed = 0;
const ok = (c, l) => {
  console.log((c ? "  PASS " : "  FAIL ") + l);
  if (!c) failed += 1;
};
const cleanup = () => {
  try {
    b.kill();
  } catch {}
  try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  } catch {}
};

// 정적 검사
ok(/applyCustomFollowHtml\(ourNav, parts\.join\(""\)\)/.test(sliceFn("renderCustomFollowList")), "목록 본문은 applyCustomFollowHtml 로 넣는다");
ok(!/ourNav\.innerHTML\s*=/.test(sliceFn("renderCustomFollowList")), "renderCustomFollowList 는 innerHTML 을 직접 쓰지 않는다(지난번 기록과 어긋나지 않게)");
ok(/#sidebar\[class\*="_is_expanded_"\] #cheese-custom-follow \.cheese-cf-item \{\s*content-visibility: auto;/.test(CSS), "펼친 사이드바에서만 화면 밖 줄 계산을 건너뛴다");
ok(!/#sidebar:not\(\[class\*="_is_expanded_"\]\)[^{]*\.cheese-cf-item \{[^}]*content-visibility/.test(CSS), "접힌 사이드바에는 넣지 않는다(링이 항목 밖으로 나간다)");
ok(/cfScrollerCache/.test(sliceFn("findCustomFollowScroller")), "스크롤 영역은 찾은 결과를 기억한다(다시 그린 직후 스타일 계산을 강제하지 않게)");
ok(/"cheese-custom-follow"/.test(sliceFn("getSidebarNavLabel")) && !/querySelectorAll\("\.blind"\)/.test(sliceFn("getSidebarNavLabel")), "섹션 이름을 읽을 때 우리 목록 안의 숨김 글자는 건너뛴다");

const PAGE_SRC = `
  ${sliceConst("CF_ITEM_HTML_RE")}
  ${sliceConst("cfRenderedHtml")}
  ${sliceConst("CF_ITEM_COUNT_RE")}
  ${sliceConst("cfRowTemplate")}
  ${sliceFn("applyCustomFollowHtml")}
  window.apply = applyCustomFollowHtml;
`;

(async () => {
  try {
    const { targetId } = await call("Target.createTarget", { url: "about:blank" });
    const { sessionId: s } = await call("Target.attachToTarget", { targetId, flatten: true });
    const ev = async (expr) => {
      const r = await call("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true }, s);
      if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails));
      return r.result.value;
    };
    await ev(`(() => { ${PAGE_SRC} })()`);
    const r = await ev(`(() => {
      const row = (id, name, count, extra = "") =>
        '<li class="cheese-cf-item " data-channel-id="' + id + '" data-live="' + (count ? 1 : 0) + '"><div class="cheese-cf-inner"><strong>' + name + '</strong>' + extra + '</div>' +
        (count ? '<em class="cheese-cf-count">' + count + '</em>' : '') + '<a class="cheese-cf-link" href="/live/' + id + '"></a></li>';
      const page = (rows, head = "팔로잉") => '<section><h3>' + head + '</h3><ul class="cheese-cf-list">' + rows.join("") + '</ul></section><div class="more">더보기</div>';
      const fresh = (html) => { const d = document.createElement("div"); d.innerHTML = html; return d.innerHTML; };
      const nav = document.createElement("div");
      nav.id = "cheese-custom-follow";
      document.body.append(nav);
      const out = {};
      const lis = () => [...nav.querySelectorAll("li.cheese-cf-item")];

      const r1 = ["a", "b", "c", "d"].map((id, i) => row(id, "채널" + id, i < 2 ? (100 + i) : ""));
      apply(nav, page(r1));
      const first = lis();
      // 다른 코드가 붙이는 표식(방송 중 링 등)은 바뀌지 않은 줄에 남아야 한다.
      first.forEach((li) => li.setAttribute("data-mark", "1"));

      // 1) 시청자 수만 바뀜 → 같은 노드, 글자만 바뀜
      const r2 = ["a", "b", "c", "d"].map((id, i) => row(id, "채널" + id, i < 2 ? (200 + i) : ""));
      apply(nav, page(r2));
      out.countSameNodes = lis().every((li, i) => li === first[i]);
      out.countText = lis().slice(0, 2).map((li) => li.querySelector("em").textContent).join(",");
      out.countMarkKept = lis().every((li) => li.getAttribute("data-mark") === "1");

      // 2) 한 줄만 이름이 바뀜 → 그 줄만 새 노드
      const r3 = r2.slice(); r3[2] = row("c", "새이름", "");
      apply(nav, page(r3));
      const after3 = lis();
      out.oneRowReplaced = after3[2] !== first[2] && [0, 1, 3].every((i) => after3[i] === first[i]);
      out.oneRowMatchesFresh = nav.innerHTML.replace(/ data-mark="1"/g, "") === fresh(page(r3));

      // 3) 순서가 바뀜(인기순) → 결과는 통째로 그린 것과 같다
      const r4 = [r3[1], r3[0], r3[2], r3[3]];
      apply(nav, page(r4));
      out.reorderMatchesFresh = nav.innerHTML.replace(/ data-mark="1"/g, "") === fresh(page(r4));

      // 4) 방송 시작(em 생김) → 줄 교체, 결과 같음
      const r5 = r4.slice(); r5[3] = row("d", "채널d", 50);
      apply(nav, page(r5));
      out.goLiveMatchesFresh = nav.innerHTML.replace(/ data-mark="1"/g, "") === fresh(page(r5));

      // 5) 줄 밖 모양(머리글)이 바뀜 → 통째로
      const before5 = lis();
      apply(nav, page(r5, "팔로잉 5"));
      out.shellChangeFull = lis().every((li, i) => li !== before5[i]) && nav.innerHTML === fresh(page(r5, "팔로잉 5"));

      // 6) 다른 코드가 줄을 옮김 → 통째로 다시 그려 화면이 어긋나지 않는다
      const ul = nav.querySelector("ul");
      ul.insertBefore(ul.lastElementChild, ul.firstElementChild);
      const r6 = r5.slice(); r6[0] = row("b", "채널b", 999);
      apply(nav, page(r6, "팔로잉 5"));
      out.movedMatchesFresh = nav.innerHTML === fresh(page(r6, "팔로잉 5"));

      // 7) 줄 수가 바뀜 → 통째로
      apply(nav, page(r6.slice(0, 3), "팔로잉 5"));
      out.lengthChangeMatchesFresh = nav.innerHTML === fresh(page(r6.slice(0, 3), "팔로잉 5"));

      // 8) 줄 없는 화면(스켈레톤) ↔ 목록
      apply(nav, '<ul class="cheese-cf-skeleton"><li></li></ul>');
      apply(nav, page(r1));
      out.skeletonBackMatchesFresh = nav.innerHTML === fresh(page(r1));
      // 9) 많은 줄이 한꺼번에 바뀜(접기·펴기) → 통째로, 결과 같음
      const many = Array.from({ length: 300 }, (_, i) => row("m" + i, "채널" + i, ""));
      apply(nav, page(many));
      const manyBefore = lis();
      const many2 = many.map((r) => r.replace('class="cheese-cf-inner"', 'class="cheese-cf-inner _is_expanded_x"'));
      apply(nav, page(many2));
      out.manyFull = lis().every((li, i) => li !== manyBefore[i]) && nav.innerHTML === fresh(page(many2));
      return out;
    })()`);
    ok(r.countSameNodes, "시청자 수만 바뀌면 줄 노드를 그대로 둔다");
    ok(r.countText === "200,201", "시청자 수 글자는 새 값으로 바뀐다");
    ok(r.countMarkKept, "바뀌지 않은 줄에 다른 코드가 붙인 표식이 남는다");
    ok(r.oneRowReplaced, "한 줄만 바뀌면 그 줄만 새로 만든다");
    ok(r.oneRowMatchesFresh, "한 줄 교체 결과가 통째로 그린 것과 같다");
    ok(r.reorderMatchesFresh, "순서가 바뀌어도 결과가 통째로 그린 것과 같다");
    ok(r.goLiveMatchesFresh, "방송이 시작돼 시청자 수가 생겨도 결과가 같다");
    ok(r.shellChangeFull, "머리글 등 줄 밖 모양이 바뀌면 통째로 다시 그린다");
    ok(r.movedMatchesFresh, "다른 코드가 줄을 옮겼으면 통째로 다시 그려 어긋나지 않는다");
    ok(r.lengthChangeMatchesFresh, "줄 수가 바뀌면 통째로 다시 그린다");
    ok(r.skeletonBackMatchesFresh, "스켈레톤에서 목록으로 바뀌어도 결과가 같다");
    ok(r.manyFull, "많은 줄이 한꺼번에 바뀌면(접기·펴기) 통째로 다시 그린다");
  } catch (e) {
    console.error(e);
    failed += 1;
  } finally {
    cleanup();
    console.log(failed ? `\n${failed}개 실패` : "\n전부 통과");
    process.exit(failed ? 1 : 0);
  }
})();

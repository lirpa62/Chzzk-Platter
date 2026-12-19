// 타이머 OBS 보기 글꼴·효과: 디지털 시계 글자 모양(둥근 꼭짓점), 숫자·제목 '내 글꼴'(이 컴퓨터 글꼴) 고르기,
// 숫자 효과(네온·앰비언트·숨쉬기·세기).
// 실행: node scripts/test-chat-timer-font.cjs
const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");
const { spawn } = require("child_process");

const ROOT = path.join(__dirname, "..");
let failed = 0;
const ok = (cond, name) => {
  if (cond) console.log(`  PASS ${name}`);
  else {
    failed += 1;
    console.log(`  FAIL ${name}`);
  }
};

// ── 엔진: 글꼴 값 검사 ──
const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(ROOT, "src/chatTimerEngine.js"), "utf8"), ctx);
const TIMER = ctx.CheeseChatTimerEngine;
const n = (v) => TIMER.normalizeSettings(v);
ok(n({ font: "system", fontFamily: "가짜 글꼴" }).font === "system" && n({ font: "system", fontFamily: "가짜 글꼴" }).fontFamily === "가짜 글꼴", "숫자 글꼴: 이 컴퓨터 글꼴 이름을 기억한다");
ok(n({ font: "system" }).font === "default" && n({ titleFont: "system" }).titleFont === "default", "이름이 없으면 기본 글꼴");
ok(n({ font: "digital", fontFamily: "가짜 글꼴" }).fontFamily === "가짜 글꼴", "다른 글꼴을 골라도 고른 이름은 남는다(다시 누르면 바로 씀)");
ok(TIMER.fontFamilyName(`가"짜';{x}<b>(c)\\ 글꼴\n`) === "가짜xbc 글꼴" && TIMER.fontFamilyName("x".repeat(100)).length === TIMER.FAMILY_MAX, "이름에서 따옴표·괄호·역빗금·줄바꿈을 빼고 64자까지");
const fx = n({});
ok(fx.neon === false && fx.ambient === false && fx.breathe === true && fx.glowLevel === "m", "숫자 효과 기본: 네온·앰비언트 끔, 숨쉬기 켬(앰비언트를 켤 때 쓰임), 세기 보통");
ok(n({ neon: true, ambient: true, breathe: false, glowLevel: "l" }).glowLevel === "l" && n({ glowLevel: "x" }).glowLevel === "m", "효과 세기는 약하게·보통·강하게만");
const settingsJs = fs.readFileSync(path.join(ROOT, "src/settings.js"), "utf8");
ok(/fontFamily: family\(value\.fontFamily\)/.test(settingsJs) && /titleFamily: family\(value\.titleFamily\)/.test(settingsJs), "설정 불러오기도 글꼴 이름을 같은 규칙으로 검사");
ok(/neon: value\.neon === true/.test(settingsJs) && /ambient: value\.ambient === true/.test(settingsJs) && /breathe: value\.breathe !== false/.test(settingsJs) && /glowLevel: \["s", "m", "l"\]/.test(settingsJs), "설정 불러오기도 숫자 효과를 검사");

// ── 헤드리스: 리모컨 타이머 탭 ──
const CHROME = process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const prof = fs.mkdtempSync(path.join(os.tmpdir(), "cheese-timer-font-"));
const b = spawn(CHROME, ["--headless=new", "--remote-debugging-pipe", "--enable-unsafe-extension-debugging", `--user-data-dir=${prof}`, "--no-first-run", "--window-size=1000,900"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
let buf = "", seq = 0;
const pend = new Map();
b.stdio[4].on("data", (c) => {
  buf += c;
  for (let e; (e = buf.indexOf("\0")) >= 0; ) {
    const raw = buf.slice(0, e);
    buf = buf.slice(e + 1);
    if (!raw) continue;
    const m = JSON.parse(raw);
    if (m.id && pend.has(m.id)) {
      const j = pend.get(m.id);
      pend.delete(m.id);
      m.error ? j.reject(Error(JSON.stringify(m.error))) : j.resolve(m.result);
    }
  }
});
const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const id = ++seq;
  pend.set(id, { resolve, reject });
  b.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const cleanup = () => {
  try { b.kill(); } catch {}
  try { fs.rmSync(prof, { recursive: true, force: true, maxRetries: 3 }); } catch {}
};

(async () => {
  try {
    const { id: extId } = await call("Extensions.loadUnpacked", { path: ROOT });
    const { targetId } = await call("Target.createTarget", { url: "about:blank" });
    const { sessionId: s } = await call("Target.attachToTarget", { targetId, flatten: true });
    const ev = async (expression) => {
      const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true, userGesture: true }, s);
      if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails).slice(0, 400));
      return r.result.value;
    };
    const until = async (expression, ms = 6000) => {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        if (await ev(expression).catch(() => false)) return true;
        await wait(100);
      }
      return false;
    };
    const look = () => ev(`chrome.storage.local.get('cheeseChatTimer').then((r) => r.cheeseChatTimer || {})`);
    await call("Page.navigate", { url: `chrome-extension://${extId}/chatPoll.html?tab=0` }, s);
    await until("!!window.__cheeseChatPollPage");
    await ev(`document.querySelector('[data-kind-tab="timer"]').click(); 1`);
    ok(await until(`!document.getElementById('ckLookSection').hidden && !!document.querySelector('#ckPreview .ck-stage')`), "타이머 탭: OBS 보기와 미리보기");

    // 디지털 시계: 막대는 꼭짓점을 둥글린 path, 쌍점·점은 둥근 네모
    await ev(`document.querySelector('[data-timer-font="digital"]').click(); 1`);
    ok(await until(`!!document.querySelector('#ckPreview .ck-g-d')`), "디지털 시계를 고르면 미리보기가 디지털 글자");
    const glyph = await ev(`(() => { const d = document.querySelector('#ckPreview .ck-g-d'); const paths = d.querySelectorAll('path'); const colon = document.querySelector('#ckPreview .ck-g-colon rect'); return { polygons: d.querySelectorAll('polygon').length, paths: paths.length, curves: [...paths].every((p) => (p.getAttribute('d').match(/Q/g) || []).length >= 4), rx: colon ? Number(colon.getAttribute('rx')) : -1 }; })()`);
    ok(glyph.polygons === 0 && glyph.paths === 7 && glyph.curves && glyph.rx > 0, `막대 7개는 둥근 꼭짓점 path, 쌍점은 둥근 네모(${JSON.stringify(glyph)})`);

    // 내 글꼴(숫자): 목록 열기 → 찾기 칸에 이름 적고 Enter
    const chips = await ev(`[...document.querySelectorAll('[aria-label="숫자 글꼴"] button')].map((b) => b.textContent.trim())`);
    ok(JSON.stringify(chips) === JSON.stringify(["기본", "디지털 시계", "내 글꼴"]), `숫자 글꼴 칩(${JSON.stringify(chips)})`);
    await ev(`document.querySelector('[data-font-pick="num"]').click(); 1`);
    ok(await until(`!document.getElementById('ckFontPop').hidden && document.activeElement === document.getElementById('ckFontSearch') && document.querySelector('[data-font-pick="num"]').getAttribute('aria-expanded') === 'true'`), "내 글꼴을 누르면 글꼴 목록이 열리고 찾기 칸에 커서");
    ok(await until(`document.getElementById('ckFontList').children.length > 0 && !/불러오는 중/.test(document.getElementById('ckFontNote').textContent)`), "글꼴 목록이 채워진다");
    const popInfo = await ev(`(() => { const p = document.getElementById('ckFontPop').getBoundingClientRect(), b = document.querySelector('[data-font-pick="num"]').getBoundingClientRect(); const items = [...document.querySelectorAll('#ckFontList .ck-font-item')]; return { inside: p.left >= 0 && p.right <= document.documentElement.clientWidth && p.top >= 0 && p.bottom <= innerHeight, noHScroll: document.documentElement.scrollWidth <= document.documentElement.clientWidth, near: Math.abs(p.top - b.bottom) < 8 || Math.abs(p.bottom - b.top) < 8, sample: items[0]?.querySelector('.ck-font-sample').textContent, styled: items.every((li) => li.querySelector('.ck-font-sample').style.fontFamily.includes(li.dataset.family)), note: document.getElementById('ckFontNote').textContent, count: items.length }; })()`);
    ok(popInfo.inside && popInfo.noHScroll && popInfo.near && popInfo.sample === "12:34" && popInfo.styled, `목록은 단추 곁·창 안, 글꼴마다 '12:34' 를 그 글꼴로 미리 보인다(${JSON.stringify(popInfo)})`);
    await ev(`(() => { const i = document.getElementById('ckFontSearch'); i.value = '가짜 없는 글꼴'; i.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
    const typed = await ev(`(() => { const li = document.querySelector('#ckFontList .ck-font-item'); return { label: li.querySelector('.ck-font-label').textContent, missing: !!li.querySelector('.ck-font-missing'), active: li.classList.contains('is-active') }; })()`);
    ok(typed.label === "'가짜 없는 글꼴' 쓰기" && typed.missing && typed.active, `목록에 없는 이름은 '쓰기' 항목(이 컴퓨터에 없음 표시)(${JSON.stringify(typed)})`);
    await ev(`(() => { const i = document.getElementById('ckFontSearch'); i.value = 'Arial'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); return 1; })()`);
    ok(await until(`document.getElementById('ckFontPop').hidden`), "Enter 로 고르면 목록이 닫힌다");
    let saved = await look();
    ok(saved.font === "system" && saved.fontFamily === "Arial", `숫자 글꼴 저장(${saved.font}/${saved.fontFamily})`);
    const numFont = await ev(`(() => { const st = document.querySelector('#ckPreview .ck-stage'); const pick = document.querySelector('[data-font-pick="num"]'); return { data: st.dataset.font, family: getComputedStyle(st.querySelector('.ck-num')).fontFamily, glyphs: st.querySelectorAll('.ck-g').length, chip: pick.textContent.trim(), pressed: pick.getAttribute('aria-pressed'), chipFont: getComputedStyle(pick.querySelector('.ck-font-pick-name')).fontFamily, help: pick.dataset.help }; })()`);
    ok(numFont.data === "system" && /^"?Arial"?,/.test(numFont.family) && numFont.glyphs === 0 && numFont.chip === "Arial" && numFont.pressed === "true" && !/Arial/.test(numFont.chipFont) && /고른 글꼴: Arial/.test(numFont.help), `미리보기 숫자는 Arial, 칩은 글꼴 이름을 화면 글꼴로·말풍선에 전체 이름(${JSON.stringify(numFont)})`);

    // 위·아래 여백이 큰 글꼴도 숫자가 칸 안에(기준선은 숫자 칸 안 0 크기 표식으로, 글자 높이는 canvas 로 잰다)
    const pickNum = async (family) => {
      await ev(`document.querySelector('[data-font-pick="num"]').click(); 1`);
      await until(`!document.getElementById('ckFontPop').hidden`);
      await ev(`(() => { const i = document.getElementById('ckFontSearch'); i.value = ${JSON.stringify(family)}; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); return 1; })()`);
      await until(`document.getElementById('ckFontPop').hidden && document.querySelector('[data-font-pick="num"]').textContent.trim() === ${JSON.stringify(family)}`);
      await wait(300);
    };
    const glyphFit = () => ev(`(() => { const st = document.querySelector('#ckPreview .ck-stage'); const num = st.querySelector('.ck-num'), box = st.querySelector('.ck-num-box'), main = st.querySelector('.ck-main'); const mark = document.createElement('span'); mark.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline'; main.append(mark); const base = mark.getBoundingClientRect().top; mark.remove(); const cs = getComputedStyle(num); const c = document.createElement('canvas').getContext('2d'); c.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily; const m = c.measureText(main.textContent); const r = box.getBoundingClientRect(); return { top: Math.round(base - m.actualBoundingBoxAscent - r.top), bottom: Math.round(r.bottom - (base + m.actualBoundingBoxDescent)), lh: num.style.lineHeight }; })()`);
    const installed = await ev(`(() => { const c = document.createElement('canvas').getContext('2d'); const w = (f) => { c.font = '72px ' + f; return c.measureText('0123456789 abc').width; }; return ${JSON.stringify(["Noto Nastaliq Urdu", "Zapfino", "Apple Chancery"])}.filter((f) => w('"' + f + '", monospace') !== w('monospace')); })()`);
    for (const family of installed) {
      await pickNum(family);
      const fit = await glyphFit();
      ok(fit.top >= 2 && fit.bottom >= 2, `${family}: 숫자 위·아래가 칸 안에(위 ${fit.top}px · 아래 ${fit.bottom}px 여유, 줄 높이 ${fit.lh})`);
    }
    if (!installed.length) console.log("  (위·아래 여백이 큰 글꼴이 이 컴퓨터에 없어 건너뜀)");
    await pickNum("Arial");
    const arialFit = await glyphFit();
    ok(arialFit.top >= 0 && arialFit.bottom >= 0 && arialFit.lh === "1.08", `Arial: 줄 높이는 그대로 1.08(${JSON.stringify(arialFit)})`);

    // 제목 글꼴은 따로
    await ev(`(() => { const i = document.getElementById('ckTitleInput'); i.value = '가짜 제목'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`);
    ok(await until(`document.querySelector('#ckPreview .ck-title')?.textContent === '가짜 제목'`), "제목을 적으면 미리보기에 제목");
    const titleChips = await ev(`[...document.querySelectorAll('[aria-label="제목 글꼴"] button')].map((b) => b.textContent.trim() + ':' + b.getAttribute('aria-pressed'))`);
    ok(JSON.stringify(titleChips) === JSON.stringify(["기본:true", "내 글꼴:false"]), `제목 글꼴 칩(${JSON.stringify(titleChips)})`);
    await ev(`document.querySelector('[data-font-pick="title"]').click(); 1`);
    ok(await until(`!document.getElementById('ckFontPop').hidden && document.getElementById('ckFontPop').dataset.target === 'title' && document.querySelector('#ckFontList .ck-font-sample')?.textContent === '제목 Aa'`), "제목 글꼴 목록은 '제목 Aa' 로 미리 보인다");
    ok(await ev(`!document.querySelector('#ckFontList [aria-selected="true"]')`), "제목은 아직 고른 글꼴이 없다(숫자 글꼴과 따로)");
    await ev(`(() => { const i = document.getElementById('ckFontSearch'); i.value = 'Georgia'; i.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
    await ev(`document.querySelector('#ckFontList .ck-font-item').click(); 1`);
    ok(await until(`document.getElementById('ckFontPop').hidden`), "목록에서 누르면 고르고 닫힌다");
    saved = await look();
    const both = await ev(`(() => { const st = document.querySelector('#ckPreview .ck-stage'); return { title: getComputedStyle(st.querySelector('.ck-title')).fontFamily, num: getComputedStyle(st.querySelector('.ck-num')).fontFamily }; })()`);
    ok(saved.titleFont === "system" && saved.titleFamily === "Georgia" && saved.fontFamily === "Arial" && /^"?Georgia"?,/.test(both.title) && /^"?Arial"?,/.test(both.num), `제목은 Georgia, 숫자는 Arial 그대로(${JSON.stringify(both)})`);

    // 기본으로 돌렸다가 내 글꼴을 다시 누르면 고른 글꼴로 바로 돌아오고 목록도 열린다(고른 글꼴이 맨 위·선택 표시)
    await ev(`document.querySelector('[data-timer-font="default"]').click(); 1`);
    ok(await until(`document.querySelector('#ckPreview .ck-stage').dataset.font === 'default' && document.querySelector('[data-font-pick="num"]').textContent.trim() === 'Arial'`), "기본을 고르면 숫자는 기본 글꼴, 칩에는 고른 이름이 남는다");
    await ev(`document.querySelector('[data-font-pick="num"]').click(); 1`);
    ok(await until(`document.querySelector('#ckPreview .ck-stage').dataset.font === 'system' && !document.getElementById('ckFontPop').hidden && document.querySelector('#ckFontList .ck-font-item')?.dataset.family === 'Arial' && document.querySelector('#ckFontList .ck-font-item').getAttribute('aria-selected') === 'true'`), "내 글꼴을 다시 누르면 Arial 로 돌아오고, 목록 맨 위에 고른 글꼴");
    // Escape 로 닫기, 바깥 누르기로 닫기
    await ev(`document.getElementById('ckFontSearch').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); 1`);
    ok(await until(`document.getElementById('ckFontPop').hidden && document.activeElement === document.querySelector('[data-font-pick="num"]')`), "Escape 로 닫고 단추로 돌아간다");
    await ev(`document.querySelector('[data-font-pick="num"]').click(); 1`);
    await until(`!document.getElementById('ckFontPop').hidden`);
    await ev(`document.querySelector('.ck-look-head h3').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); 1`);
    ok(await until(`document.getElementById('ckFontPop').hidden`), "바깥을 누르면 닫힌다");

    // 숫자 효과: 네온·앰비언트는 따로 켜고 끄고, 숨쉬기는 앰비언트를 켤 때만, 세기는 효과를 켤 때만
    const fxState = () => ev(`(() => { const st = document.querySelector('#ckPreview .ck-stage'); const box = st.querySelector('.ck-num-box'); const before = getComputedStyle(box, '::before'); return { neon: st.hasAttribute('data-neon'), ambient: st.hasAttribute('data-ambient'), breathe: st.hasAttribute('data-breathe'), glow: st.dataset.glow, shadow: getComputedStyle(st.querySelector('.ck-num')).textShadow, overflow: getComputedStyle(box).overflow, beforeBg: before.content !== 'none' ? before.backgroundImage : '', beforeAnim: before.animationName, breatheChip: !document.getElementById('ckBreathe').hidden, levelRow: !document.getElementById('ckGlowLevelRow').hidden }; })()`);
    let fxNow = await fxState();
    ok(!fxNow.neon && !fxNow.ambient && fxNow.shadow === "none" && fxNow.overflow === "hidden" && !fxNow.breatheChip && !fxNow.levelRow, `효과를 켜기 전: 빛 없음·숨쉬기·세기 줄 숨김(${JSON.stringify(fxNow)})`);
    await ev(`document.querySelector('[data-timer-toggle="neon"]').click(); 1`);
    await until(`document.querySelector('#ckPreview .ck-stage').hasAttribute('data-neon')`);
    fxNow = await fxState();
    ok(fxNow.neon && !fxNow.ambient && /\d+px/.test(fxNow.shadow) && fxNow.overflow === "clip" && fxNow.levelRow && !fxNow.breatheChip, `네온: 숫자에 빛 번짐, 칸 밖 여유까지만 자름, 세기 줄(${JSON.stringify(fxNow)})`);
    const titleShadow = await ev(`getComputedStyle(document.querySelector('#ckPreview .ck-title')).textShadow`);
    ok(titleShadow === "none", `제목에는 효과가 없다(${titleShadow})`);
    await ev(`document.querySelector('[data-timer-toggle="ambient"]').click(); 1`);
    await until(`document.querySelector('#ckPreview .ck-stage').hasAttribute('data-ambient')`);
    fxNow = await fxState();
    ok(fxNow.neon && fxNow.ambient && fxNow.breathe && /radial-gradient/.test(fxNow.beforeBg) && fxNow.beforeAnim === "ck-breathe" && fxNow.breatheChip, `네온과 앰비언트를 함께 켠다(숨쉬기 기본 켬)(${JSON.stringify(fxNow)})`);
    await ev(`document.getElementById('ckBreathe').click(); 1`);
    await until(`!document.querySelector('#ckPreview .ck-stage').hasAttribute('data-breathe')`);
    fxNow = await fxState();
    ok(fxNow.ambient && !fxNow.breathe && fxNow.beforeAnim === "none", `숨쉬기를 끄면 빛은 남고 움직임만 멈춘다(${JSON.stringify(fxNow)})`);
    const shadowM = fxNow.shadow;
    await ev(`document.querySelector('[data-timer-glow-level="l"]').click(); 1`);
    await until(`document.querySelector('#ckPreview .ck-stage').dataset.glow === 'l'`);
    fxNow = await fxState();
    const blur = (sh) => Math.max(...(sh.match(/(\d+(?:\.\d+)?)px/g) || []).map(parseFloat));
    ok(blur(fxNow.shadow) > blur(shadowM), `강하게: 빛 번짐이 더 넓다(${blur(shadowM)} → ${blur(fxNow.shadow)})`);
    saved = await look();
    ok(saved.neon === true && saved.ambient === true && saved.breathe === false && saved.glowLevel === "l", `효과 저장(${JSON.stringify([saved.neon, saved.ambient, saved.breathe, saved.glowLevel])})`);
    await ev(`document.querySelector('[data-timer-font="digital"]').click(); 1`);
    await until(`!!document.querySelector('#ckPreview .ck-g-d')`);
    const digitalFx = await ev(`(() => { const st = document.querySelector('#ckPreview .ck-stage'); return { num: getComputedStyle(st.querySelector('.ck-num')).textShadow, svg: getComputedStyle(st.querySelector('.ck-g-d')).filter, seg: getComputedStyle(st.querySelector('.ck-g-d path')).filter }; })()`);
    ok(digitalFx.num === "none" && digitalFx.svg === "none" && /drop-shadow/.test(digitalFx.seg), `디지털 시계 글자는 막대마다 drop-shadow(꺼진 막대가 같이 빛나지 않게)(${JSON.stringify(digitalFx)})`);
    // 크로마키(카드 없음): 앰비언트는 끄고 네온은 검은 테두리 위에 약하게, 안내 글자
    await ev(`document.querySelector('.ck-bg-chips [data-obs-bg="chroma"]').click(); 1`);
    await until(`document.querySelector('#ckPreview .ck-stage').dataset.bg === 'chroma'`);
    const chroma = await ev(`(() => { const st = document.querySelector('#ckPreview .ck-stage'); return { before: getComputedStyle(st.querySelector('.ck-num-box'), '::before').display, g: getComputedStyle(st.querySelector('.ck-g-d')).filter, seg: getComputedStyle(st.querySelector('.ck-g-d path')).filter, note: !document.getElementById('ckGlowNote').hidden }; })()`);
    ok(chroma.before === "none" && /rgb\(0, 0, 0\)/.test(chroma.g) && /drop-shadow/.test(chroma.seg) && chroma.note, `크로마키: 앰비언트 끔, 네온은 검은 테두리를 남기고 약하게, 안내(${JSON.stringify(chroma)})`);
    await ev(`document.querySelector('.ck-bg-chips [data-obs-bg="auto"]')?.click(); 1`);
    await ev(`document.querySelector('[data-font-pick="num"]').click(); 1`);
    await until(`!document.getElementById('ckFontPop').hidden`);
    await ev(`document.querySelector('.ck-look-head h3').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); 1`);

    // OBS 창도 같은 글꼴
    const { targetId: obsId } = await call("Target.createTarget", { url: `chrome-extension://${extId}/chatPoll.html?tab=0&view=obs&kind=timer` });
    const { sessionId: os2 } = await call("Target.attachToTarget", { targetId: obsId, flatten: true });
    let obs = null;
    for (let i = 0; i < 60 && !obs?.num; i += 1) {
      await wait(150);
      const r = await call("Runtime.evaluate", { expression: `(() => { const st = document.querySelector('.ck-stage'); return st && { num: getComputedStyle(st.querySelector('.ck-num')).fontFamily, title: st.querySelector('.ck-title') && getComputedStyle(st.querySelector('.ck-title')).fontFamily }; })()`, returnByValue: true }, os2);
      obs = r.result?.value;
    }
    ok(obs && /^"?Arial"?,/.test(obs.num) && /^"?Georgia"?,/.test(obs.title || ""), `OBS 창도 숫자 Arial · 제목 Georgia(${JSON.stringify(obs)})`);
  } catch (error) {
    failed += 1;
    console.log(`  FAIL 실행 오류: ${error.message}`);
  } finally {
    cleanup();
    console.log(failed ? `${failed} FAIL` : "ALL PASS");
    process.exit(failed ? 1 : 0);
  }
})();

// 스크린샷 버튼: DRM·프라임 콘텐츠에서는 버튼과 단축키를 끈다.
// - DRM: video.mediaKeys(EME)가 붙으면 canvas 캡처가 비거나 검게 나온다. 라이브 상세 drm 도 본다.
// - 프라임: 치지직 번들과 같게 paidProductId·watchPartyPaidProductId·paidProduct.paidProductId 중 하나라도 있으면.
// - AES 암호화(encryptionType "AES")는 캡처가 되므로 막지 않는다.
// - 상세 정보를 받기 전에는 버튼을 그리지 않고(깜빡임 방지), 받지 못하면 보이게 둔다.
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const SRC = fs.readFileSync(path.join(__dirname, "..", "src", "audioMixer.js"), "utf8");
const fn = (name) => {
  const at = SRC.indexOf(`\n  function ${name}(`);
  if (at < 0) throw Error(`함수를 찾지 못했다: ${name}`);
  return SRC.slice(at, SRC.indexOf("\n  }\n", at) + 4);
};
const line = (start) => {
  const at = SRC.indexOf(start);
  if (at < 0) throw Error(`찾지 못했다: ${start}`);
  return SRC.slice(at, SRC.indexOf("\n", at));
};
const block = (start, end) => {
  const at = SRC.indexOf(start);
  if (at < 0) throw Error(`찾지 못했다: ${start}`);
  return SRC.slice(at, SRC.indexOf(end, at) + end.length);
};

let failed = 0;
const check = (ok, name) => {
  console.log(`  ${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) failed += 1;
};

function makeCtx({ path: pagePath = "/live/abc", meta, mediaKeys = null, hang = false } = {}) {
  const ctx = {
    console, Promise, JSON, Date, Map, String, Number,
    location: { pathname: pagePath },
    window: { setTimeout: (f, ms) => setTimeout(f, Math.min(ms, 30)) },
    document: { querySelector: () => ({ mediaKeys }) },
    featureFlags: { screenshotButton: false },
    forceFullTick: false,
    ticks: 0,
    tick() {
      ctx.ticks += 1;
    },
    fetch: () =>
      hang
        ? new Promise(() => {})
        : Promise.resolve({ ok: true, json: async () => ({ content: meta }) }),
    parseChzzkKstDate: () => 0,
  };
  vm.createContext(ctx);
  vm.runInContext(
    [
      line("  const SCREENSHOT_META_TTL_MS"),
      line("  const screenshotMetaCache"),
      fn("screenshotPageRef"),
      fn("isProtectedContentMeta"),
      line("  const SCREENSHOT_PROTECT_WAIT_MS"),
      line("  let screenshotProtectKey"),
      line("  let screenshotProtectValue"),
      fn("screenshotProtectedState"),
      fn("screenshotButtonWanted"),
      block("  function fetchScreenshotMeta(ref) {", "\n    return promise;\n  }\n"),
      "this.api = { isProtectedContentMeta, screenshotProtectedState, screenshotButtonWanted };",
    ].join("\n"),
    ctx,
  );
  return ctx;
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  console.log("[판정] 상세 정보 값");
  {
    const { api } = makeCtx();
    check(api.isProtectedContentMeta({ paidProduct: { paidProductId: "p1" } }, true) === true, "라이브: paidProduct.paidProductId 가 있으면 프라임");
    check(api.isProtectedContentMeta({ drm: true }, true) === true, "라이브: drm true");
    check(api.isProtectedContentMeta({ paidProduct: { name: "가상 상품" } }, true) === true, "라이브: paidProduct 객체가 있으면 프라임(Con-Chzzk 와 같은 기준)");
    check(api.isProtectedContentMeta({ watchPartyPaidProductId: "w1" }, true) === true, "라이브: 같이보기 유료 상품(watchPartyPaidProductId)도 프라임");
    check(api.isProtectedContentMeta({ watchPartyPaidProductId: "w2" }, false) === true, "다시보기: watchPartyPaidProductId 도 프라임");
    check(api.isProtectedContentMeta({ drm: false, livePlaybackJson: JSON.stringify({ meta: { paidLive: true } }) }, true) === false,
      "재생 정보 meta.paidLive 만으로는 막지 않는다(치지직은 CDN 인증 방식에만 쓴다)");
    check(api.isProtectedContentMeta({ drm: true }, false) === false, "drm 값은 라이브 상세에서만 본다(다시보기는 mediaKeys 로 잡는다)");
    check(api.isProtectedContentMeta({ drm: false, paidProduct: null, paidPromotion: true, livePlaybackJson: '{"meta":{"paidLive":false}}' }, true) === false,
      "라이브: 유료 광고 포함(paidPromotion)은 프라임이 아니다");
    check(api.isProtectedContentMeta({ paidProductId: "p2" }, false) === true, "다시보기: paidProductId 가 있으면 프라임");
    check(api.isProtectedContentMeta({ encryptionType: "AES", paidProductId: null, paidProduct: null }, false) === false, "다시보기: AES 암호화만이면 막지 않는다");
  }

  console.log("\n[버튼] 받기 전·후");
  {
    const ctx = makeCtx({ meta: { drm: false, paidProduct: null } });
    check(ctx.api.screenshotButtonWanted() === false, "상세 정보를 받기 전에는 그리지 않는다");
    await wait(20);
    check(ctx.api.screenshotButtonWanted() === true && ctx.ticks === 1, "보호되지 않은 방송이면 받은 뒤 바로 다시 그려 버튼을 둔다");
  }
  {
    const ctx = makeCtx({ meta: { paidProduct: { paidProductId: "p1" } } });
    ctx.api.screenshotButtonWanted();
    await wait(20);
    check(ctx.api.screenshotButtonWanted() === false && ctx.api.screenshotProtectedState() === true, "프라임 방송이면 버튼을 두지 않는다");
  }
  {
    const ctx = makeCtx({ path: "/video/123", meta: { paidProductId: "p3" } });
    ctx.api.screenshotButtonWanted();
    await wait(20);
    check(ctx.api.screenshotButtonWanted() === false, "프라임 다시보기도 버튼을 두지 않는다");
  }
  {
    const ctx = makeCtx({ meta: { drm: false }, mediaKeys: {} });
    check(ctx.api.screenshotButtonWanted() === false && ctx.api.screenshotProtectedState() === true, "영상에 DRM(mediaKeys)이 붙어 있으면 바로 끈다");
  }
  {
    const ctx = makeCtx({ hang: true });
    ctx.api.screenshotButtonWanted();
    await wait(80);
    check(ctx.api.screenshotButtonWanted() === true, "상세 정보를 받지 못하면(시간 초과) 버튼을 보이게 둔다");
  }
  {
    const ctx = makeCtx({ meta: { drm: false } });
    ctx.featureFlags.screenshotButton = true;
    await wait(20);
    check(ctx.api.screenshotButtonWanted() === false, "설정에서 숨겼으면 그대로 숨긴다");
  }

  console.log("\n[소스] 그리기·빠른 확인·단축키가 같은 판정을 쓴다");
  {
    const tickArea = SRC.slice(SRC.indexOf("    applyLiveStallRecovery();"), SRC.indexOf("    ensureSpeedButton();"));
    check(/if \(screenshotButtonWanted\(\)\) \{\s*ensureScreenshotButton\(\);/.test(tickArea), "tick 은 screenshotButtonWanted 로 버튼을 둔다");
    check(/screenshotButtonWanted\(\)\s*\? !has\(SCREENSHOT_BUTTON_CLASS\)/.test(SRC), "빠른 확인 경로도 같은 판정을 쓴다");
    const key = SRC.slice(SRC.indexOf("// 스크린샷 단축키(Shift+S)"), SRC.indexOf("takeScreenshot();", SRC.indexOf("// 스크린샷 단축키(Shift+S)")));
    check(/screenshotProtectedState\(\)/.test(key), "Shift+S 단축키도 DRM·프라임이면 찍지 않는다");
  }

  console.log(failed ? `\n${failed}개 실패` : "\n전부 통과");
  process.exit(failed ? 1 : 0);
})();

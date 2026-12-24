// 치즈 플래터 - 설정 화면 부트(settings.html)
//
// 확장 팝업은 Chrome 이 25×25 로 먼저 띄우고, 문서 load 뒤 첫 프레임을 그릴 때 제 크기로 키운다.
// 설정 본문(노드 6,500여 개)과 스크립트 8개를 문서에 그대로 두면 load 까지 작은 흰 사각형만 보였다
// (실측 실제 팝업: 첫 그리기 404~520ms). 그래서 탭 목록·본문은 <template data-settings-deferred> 에 두어
// 파싱만 하고(배치·스크립트 없음), 머리글·검색창·스켈레톤으로 먼저 그린 뒤 펼치고 스크립트를 싣는다.
// 펼친 본문은 저장값을 반영할 때까지 숨겨 둔다(html.settings-booting, settings.css). settings.js 가
// 저장소 미리 읽기를 마치면 reveal() 을 부른다. 스크립트가 실패해도 화면이 비지 않게 늦어도 3초 뒤 보인다.
//
// ⚠ 웹폰트(Pretendard, 2MB)는 load 전에 읽기 시작하면 load 가 그만큼 늦어 사각형이 다시 길어졌다
//   (실측: DCL 40~75ms → load 220~240ms, 폰트를 빼면 load 55ms). 뼈대는 시스템 글꼴로 그리고
//   (html.settings-webfont-off), 본문을 펼칠 때 폰트를 켠다. 공개는 폰트 준비를 잠깐(최대 0.5초) 기다린다.
(() => {
  "use strict";
  // ⚠ 순서가 곧 실행 순서다(settings.js 는 앞의 모듈들을 쓴다).
  const SCRIPTS = [
    "src/coloris.min.js",
    "src/recordManage.js",
    "src/settingsUi.js",
    "src/categoryAutocomplete.js",
    "src/screenshotName.js",
    "src/playlistStore.js",
    "src/abLoopStore.js",
    "src/liveChangeStore.js",
    "src/newsToast.js",
    "src/chatHighlight.js",
    "src/timelineMemoStore.js",
    "src/channelMemo.js",
    "src/diagnostics.js",
    "src/settingsDiagnostics.js",
    "src/settingsPermission.js",
    "src/settings.js",
  ];
  const REVEAL_FALLBACK_MS = 3000;
  const FONT_WAIT_MS = 500;
  const root = document.documentElement;
  let fontReady = Promise.resolve();
  let revealing = false;
  let revealed = false;

  function show() {
    if (revealed) return;
    revealed = true;
    root.classList.remove("settings-booting");
    document.querySelector(".settings-boot-skeleton")?.remove();
  }

  function reveal() {
    if (revealing) return;
    revealing = true;
    const wait = new Promise((resolve) => setTimeout(resolve, FONT_WAIT_MS));
    void Promise.race([fontReady, wait]).then(show, show);
  }

  function start() {
    root.classList.remove("settings-webfont-off");
    try {
      fontReady = document.fonts?.load("700 16px Pretendard").catch(() => {}) || fontReady;
    } catch {}
    for (const template of document.querySelectorAll("template[data-settings-deferred]")) {
      template.replaceWith(template.content);
    }
    setTimeout(show, REVEAL_FALLBACK_MS);
    // async=false: 받는 건 함께, 실행은 넣은 순서대로.
    for (const src of SCRIPTS) {
      const script = document.createElement("script");
      script.src = src;
      script.async = false;
      script.addEventListener("error", show);
      document.body.append(script);
    }
  }

  globalThis.CheeseSettingsBoot = Object.freeze({ reveal });
  // 머리글·스켈레톤이 담긴 첫 프레임을 먼저 그린 뒤 펼친다.
  const afterFirstFrame = () => requestAnimationFrame(() => setTimeout(start, 0));
  if (document.readyState === "complete") afterFirstFrame();
  else addEventListener("load", afterFirstFrame, { once: true });
})();

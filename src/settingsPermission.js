// 치즈 플래터 - 설정 화면 위쪽의 '꺼진 사이트 권한' 안내
// 증상: Firefox 에서 수신함 등 일부 기능이 통째로 나오지 않는데 까닭을 알 수 없었다.
// 원인: Firefox 는 업데이트로 늘어난 사이트 권한을 스스로 켜지 않고, 이용자가 부가 기능 관리자에서 끌 수도 있다. 권한이 없는
// 사이트에는 스크립트가 들어가지 않는다. Chrome 도 사이트 접근을 '클릭 시'로 바꾸면 같다.
// 매니페스트의 host_permissions 가운데 꺼진 것이 있을 때만 안내와 '허용' 버튼을 보인다.
(() => {
  "use strict";

  const box = document.querySelector("[data-host-permission]");
  const permissions = globalThis.chrome?.permissions;
  if (!box || !permissions?.contains) return;
  const text = box.querySelector("[data-host-permission-text]");
  const button = box.querySelector("[data-host-permission-allow]");
  const origins = chrome.runtime.getManifest().host_permissions || [];

  // 사이트 → 그 권한이 없으면 동작하지 않는 곳. 여러 사이트가 같은 말이면 한 번만 적는다.
  const LABELS = [
    [/\/\/chzzk\.naver\.com\//, "치지직 화면"],
    [/\/\/(?:api\.chzzk|apis|creatorhub-api)\.naver\.com\//, "방송·댓글 정보"],
    [/\/\/(?:comm-api\.)?game\.naver\.com\//, "수신함·통나무파워"],
    [/\/\/studio\.chzzk\.naver\.com\//, "스튜디오"],
    [/\/\/(?:m\.naver\.com|\*\.navercdn\.com)\//, "클립"],
    [/cafe\.naver\.com\//, "네이버 카페"],
  ];

  let missing = [];
  let asked = false;

  function labelsOf(list) {
    return LABELS.filter(([re]) => list.some((origin) => re.test(origin))).map(([, label]) => label);
  }

  async function refresh() {
    const allowed = await Promise.all(
      // 확인하지 못하면 있는 것으로 본다(멀쩡한 이용자에게 안내를 띄우지 않는다).
      origins.map((origin) => Promise.resolve(permissions.contains({ origins: [origin] })).catch(() => true)),
    );
    missing = origins.filter((_, index) => allowed[index] === false);
    if (missing.length) {
      text.textContent = `브라우저에서 치즈 플래터의 사이트 권한 ${missing.length}개가 꺼져 있습니다. 동작하지 않을 수 있는 곳: ${labelsOf(missing).join(", ")}`;
      button.hidden = false;
      box.hidden = false;
    } else if (asked) {
      text.textContent = "사이트 권한을 모두 허용했습니다. 열려 있던 치지직 탭은 새로고침해 주세요.";
      button.hidden = true;
      box.hidden = false;
    } else {
      box.hidden = true;
    }
  }

  button.addEventListener("click", () => {
    if (!missing.length) return;
    asked = true;
    // ⚠ 권한은 누른 직후에만 물을 수 있어 앞에서 기다리지 않는다.
    Promise.resolve(permissions.request({ origins: missing })).catch(() => {}).then(refresh);
  });
  permissions.onAdded?.addListener(() => void refresh());
  permissions.onRemoved?.addListener(() => void refresh());
  void refresh();
})();

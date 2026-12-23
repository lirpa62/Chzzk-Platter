// 검색창 한영 오타 제안 (ISOLATED, 최상위 프레임)
// 한영 전환을 하지 않고 친 검색어(dnjfemzjq)면 자동완성 상자 맨 위에 '월드컵을 찾으시나요?' 한 줄을 보인다.
// 누르거나 입력창에서 Tab 을 누르면 입력창의 글자만 바꾼다(검색하거나 이동하지 않는다). 그러면 치지직이 자동완성을 다시 띄운다.
//
// 실측(2026-12-24): 상자 div._autocomplete_ 는 검색창이 열려 있을 때만 있고 React 가 다시 그린다.
//  - 결과 있음: ul._list_ + _footer_
//  - 결과 없음: _header_(최근 검색어) + ul._list_ 또는 _empty_ + _footer_, 자동저장을 끄면 _empty_ + _footer_
//  치지직은 마지막 입력 약 200ms 뒤에 요청하고, 결과가 올 때까지 앞 검색어의 화면을 그대로 둔다.
// 검색 API 를 따로 부르지 않고, 입력 내용을 저장하거나 보내지 않는다.
(() => {
  "use strict";

  const CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
  const JUNG = "ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ";
  const JONG = " ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ";
  // 두벌식 자판. Shift 로 달라지는 글쇠는 Q W E R T O P 뿐이고 나머지 대문자는 소문자와 같다.
  const KEYS = Object.fromEntries([..."qwertyuiopasdfghjklzxcvbnm"].map((key, i) => [key, "ㅂㅈㄷㄱㅅㅛㅕㅑㅐㅔㅁㄴㅇㄹㅎㅗㅓㅏㅣㅋㅌㅊㅍㅠㅜㅡ"[i]]));
  const SHIFT_KEYS = { Q: "ㅃ", W: "ㅉ", E: "ㄸ", R: "ㄲ", T: "ㅆ", O: "ㅒ", P: "ㅖ" };
  const VOWEL_PAIRS = { ㅗㅏ: "ㅘ", ㅗㅐ: "ㅙ", ㅗㅣ: "ㅚ", ㅜㅓ: "ㅝ", ㅜㅔ: "ㅞ", ㅜㅣ: "ㅟ", ㅡㅣ: "ㅢ" };
  const FINAL_PAIRS = {
    ㄱㅅ: "ㄳ", ㄴㅈ: "ㄵ", ㄴㅎ: "ㄶ", ㄹㄱ: "ㄺ", ㄹㅁ: "ㄻ", ㄹㅂ: "ㄼ", ㄹㅅ: "ㄽ", ㄹㅌ: "ㄾ", ㄹㅍ: "ㄿ", ㄹㅎ: "ㅀ", ㅂㅅ: "ㅄ",
  };
  const isVowel = (jamo) => JUNG.includes(jamo || " ");

  // 영문 낱말 하나 → 한글. 온전한 음절로만 나뉘지 않으면 "".
  function convertWord(word) {
    const jamo = [...word].map((ch) => SHIFT_KEYS[ch] || KEYS[ch.toLowerCase()]);
    let out = "";
    let i = 0;
    while (i < jamo.length) {
      const cho = CHO.indexOf(jamo[i]);
      if (cho < 0 || !isVowel(jamo[i + 1])) return "";
      let vowel = jamo[i + 1];
      i += 2;
      if (VOWEL_PAIRS[vowel + jamo[i]]) vowel = VOWEL_PAIRS[vowel + jamo[i++]];
      // 받침: 뒤에 모음이 이어지면 그 자음은 다음 글자의 첫소리다.
      let final = " ";
      if (i < jamo.length && !isVowel(jamo[i]) && !isVowel(jamo[i + 1])) {
        final = jamo[i++];
        const pair = FINAL_PAIRS[final + jamo[i]];
        if (pair && !isVowel(jamo[i + 1])) {
          final = pair;
          i += 1;
        }
      }
      const jong = JONG.indexOf(final);
      if (jong < 0) return ""; // ㄸ·ㅃ·ㅉ 은 받침이 될 수 없다
      out += String.fromCharCode(0xac00 + (cho * 21 + JUNG.indexOf(vowel)) * 28 + jong);
    }
    return out;
  }

  // 검색어 전체 → 한글. 띄어쓰기·숫자·기호는 그대로 둔다. 바꿀 수 없는 낱말이 하나라도 있으면 "".
  function convert(text) {
    let failed = false;
    const out = String(text || "").replace(/[a-z]+/gi, (word) => {
      const converted = convertWord(word);
      if (!converted) failed = true;
      return converted;
    });
    return failed ? "" : out;
  }

  // 제안할 말. 한 글자짜리는 go→해, do→애, to→새처럼 영어 단어가 우연히 맞으므로, 두 글자 이상 이어진 말이
  // 하나는 있어야 한다('go to' 처럼 짧은 낱말을 늘어놓은 것도 거른다).
  function suggest(text) {
    const query = String(text || "").trim();
    if (!/[a-z]/i.test(query) || /[^\x20-\x7e]/.test(query)) return "";
    const converted = convert(query);
    return /[가-힣]{2}/.test(converted) ? converted : "";
  }

  // '을/를'. 숫자로 끝나면 읽는 소리(영·일·삼·육·칠·팔은 받침이 있다)에 맞춘다.
  function objectParticle(text) {
    const last = String(text).match(/[가-힣0-9](?=[^가-힣0-9]*$)/)?.[0] || "";
    if (/\d/.test(last)) return "013678".includes(last) ? "을" : "를";
    return last && (last.charCodeAt(0) - 0xac00) % 28 ? "을" : "를";
  }

  globalThis.CheeseKoreanTypoHint = { convert, suggest, objectParticle };
  if (typeof document === "undefined" || globalThis.top !== globalThis) return;

  // ── 화면 ────────────────────────────────────────────────────────────────
  const MASTER_ENABLED_KEY = "cheeseMasterEnabled";
  const FEATURE_HIDDEN_KEY = "cheeseFeatureHidden";
  const FEATURE = "searchKoreanTypoHint";
  const ROW_CLASS = "cheese-korean-typo-hint";
  // 치지직이 요청하기까지 약 200ms, 응답 약 80ms. 그보다 먼저 보이면 결과가 있는 검색어에서도 번쩍인다.
  const SETTLE_MS = 350;
  let enabled = false;
  let input = null;
  let container = null;
  let lastValue = null;
  let changedAt = 0;
  let suggestion = "";
  let timer = 0;

  const isSearchInput = (el) => el?.id === "search-input" && el.tagName === "INPUT";

  // 결과가 비어 있는 상자인가. 결과 목록은 '최근 검색어' 제목 없이 ul 만 있다.
  function hasNoResults(box) {
    const has = (part) => Boolean(box.querySelector(`:scope > [class*="_${part}_"]`));
    return has("header") || (has("empty") && !box.querySelector(":scope > ul"));
  }

  function createRow() {
    const row = document.createElement("button");
    row.type = "button";
    row.className = ROW_CLASS;
    // 오른쪽 'Tab' 표시를 화면 낭독기에는 문장으로 알린다(Tab 은 이 줄이 아니라 입력창에서 듣는다).
    row.setAttribute("aria-description", "검색창에서 Tab 키를 눌러도 바뀝니다");
    row.innerHTML =
      '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-hidden="true">' +
      '<rect x="1.5" y="4" width="15" height="10" rx="2"/><path d="M4.6 7.2h.01M7.5 7.2h.01M10.5 7.2h.01M13.4 7.2h.01M5.8 10.9h6.4"/></svg>' +
      '<span class="cheese-korean-typo-text"><b></b><span></span></span><kbd class="cheese-korean-typo-key" aria-hidden="true">Tab</kbd>';
    // 누르는 동안 입력창이 포커스를 잃지 않게 한다.
    row.addEventListener("mousedown", (event) => event.preventDefault());
    row.addEventListener("click", (event) => {
      // 글자를 바꾸면 이 줄이 바로 사라진다. 바깥을 누른 것으로 보고 상자를 닫는 처리에 닿지 않게 한다.
      event.stopPropagation();
      applySuggestion();
    });
    return row;
  }

  function applySuggestion() {
    const text = suggestion;
    if (!input || !text) return;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.focus({ preventScroll: true });
    input.setSelectionRange(text.length, text.length);
  }

  // 지금 상태에 맞춘다. 바꿀 것이 없으면 DOM 을 건드리지 않으므로 감시자가 되돌아 부르지 않는다.
  function sync() {
    clearTimeout(timer);
    if (!input || !container) return;
    if (input.value !== lastValue) {
      lastValue = input.value;
      changedAt = performance.now();
      suggestion = suggest(lastValue);
    }
    const rows = [...container.querySelectorAll(`.${ROW_CLASS}`)];
    const box = container.querySelector('div[class*="_autocomplete_"]');
    if (!enabled || !suggestion || !box || !hasNoResults(box)) {
      rows.forEach((row) => row.remove());
      return;
    }
    let row = rows[0];
    if (!row) {
      const rest = changedAt + SETTLE_MS - performance.now();
      if (rest > 0) {
        timer = setTimeout(sync, rest);
        return;
      }
      row = createRow();
    }
    const word = row.querySelector("b");
    if (word.textContent !== suggestion) {
      word.textContent = suggestion;
      word.nextElementSibling.textContent = `${objectParticle(suggestion)} 찾으시나요?`;
    }
    if (box.firstElementChild !== row) box.prepend(row);
  }

  const observer = new MutationObserver(sync);

  // 검색창은 페이지를 옮기면 새로 만들어질 수 있다. 포커스가 올 때 그 검색창을 본다.
  function watch(nextInput) {
    const nextContainer = nextInput.closest("form")?.parentElement;
    if (!nextContainer) return;
    if (nextInput !== input || nextContainer !== container) {
      observer.disconnect();
      input = nextInput;
      container = nextContainer;
      lastValue = null;
      // 치지직은 글자를 value 속성에도 쓴다. 지우기 버튼처럼 입력 이벤트 없이 바뀐 값도 따라간다.
      observer.observe(container, { childList: true, subtree: true, attributes: true, attributeFilter: ["value"] });
    }
    sync();
  }

  const onInput = (event) => {
    if (isSearchInput(event.target)) watch(event.target);
  };
  document.addEventListener("focusin", onInput, true);
  document.addEventListener("input", onInput, true);
  // 줄이 보일 때 입력창의 Tab 은 제안을 받아들인다. 손을 자판에서 떼지 않고 이어 칠 수 있다.
  // 바꾸면 줄이 사라지므로 다음 Tab 은 원래대로 다음 단추로 간다. Shift+Tab 은 건드리지 않는다.
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Tab" || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return;
    if (event.target !== input || !container?.querySelector(`.${ROW_CLASS}`)) return;
    event.preventDefault();
    event.stopPropagation();
    applySuggestion();
  }, true);

  async function load() {
    try {
      const data = await chrome.storage.local.get([MASTER_ENABLED_KEY, FEATURE_HIDDEN_KEY]);
      enabled = data?.[MASTER_ENABLED_KEY] !== false && data?.[FEATURE_HIDDEN_KEY]?.[FEATURE] !== false;
    } catch {
      return;
    }
    if (isSearchInput(document.activeElement)) watch(document.activeElement);
    else sync();
  }
  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (area === "local" && (changes[MASTER_ENABLED_KEY] || changes[FEATURE_HIDDEN_KEY])) void load();
  });
  void load();
})();

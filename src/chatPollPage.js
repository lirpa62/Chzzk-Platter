// 치즈 플래터 - 채팅 투표 창(chatPoll.html)
// ?tab=<치지직 탭 번호>            조작 창: 만들기·진행·결과·항목별 투표자
// ?tab=<치지직 탭 번호>&view=obs   OBS 결과 창: 방송 화면에 창 캡처로 얹는다
// 정본은 치지직 탭(chatPoll.js)이다. 이 창은 그 탭이 보낸 상태만 그리고, 명령은 그 탭으로 보낸다.
(() => {
  "use strict";

  const ENGINE = globalThis.CheeseChatPollEngine;
  const params = new URLSearchParams(location.search);
  const TAB_ID = Number(params.get("tab")) || 0;
  const VIEW = params.get("view") === "obs" ? "obs" : "control";
  // 결과 가리기(항목별 비율·표 수·막대 채움·투표자): OBS·조작 창·채팅창 카드 각각. 투표 전에도 진행 중에도 바꾼다.
  const OBS_HIDE_KEY = "cheeseChatPollObsHide";
  const HIDE_CONTROL_KEY = "cheeseChatPollHideControl";
  const HIDE_CARD_KEY = "cheeseChatPollHideCard";
  // 채팅창 위 진행 카드를 보일지(기본 보임).
  const CARD_SHOW_KEY = "cheeseChatPollCard";
  // 조작 창을 닫을 때(투표가 끝났거나 없을 때) OBS 창·채팅창 카드: ask | close. 묻는 상자는 치지직 탭(chatPoll.js)이 띄운다.
  const CLOSE_MODE_KEY = "cheeseChatPollCloseMode";
  // OBS 항목별 투표자에서 투명 닉네임을 실제 이름으로(기본 끔: 방송에 나가므로 번호 별칭).
  const OBS_TRANSPARENT_KEY = "cheeseChatPollObsShowTransparent";
  const OBS_LAYOUT_KEY = "cheeseChatPollObsLayout"; // bars | strip
  const OBS_BG_KEY = "cheeseChatPollObsBg"; // dark | chroma
  // 조작 창 투표자 목록에서 투명 닉네임을 실제 이름으로 보일지(기본 켬). 치지직도 닉네임을 누르면 보여 주는 이름이다.
  const SHOW_TRANSPARENT_KEY = "cheeseChatPollShowTransparentNames";
  // OBS 창 항목별 투표자: off | recent(최근 6명) | all(모두, 항목마다 300명까지). 투명 닉네임은 OBS 에서 늘 번호 별칭이다.
  //   예전 값 true(켬)는 recent 로 읽는다.
  const OBS_VOTERS_KEY = "cheeseChatPollObsVoters";
  // 조작 창 테마: auto(치지직 따라가기)·light·dark. 이 창에서만 쓰는 값이라 설정 백업에 넣지 않는다.
  const THEME_MODE_KEY = "cheeseChatPollTheme";
  const CUSTOM_MIN = 5;
  const CUSTOM_MAX = 3600;
  // 만들기 폼의 마지막 입력. 이 브라우저에서 다시 열 때 편하게 하려는 것이라 설정 백업에 넣지 않는다.
  const DRAFT_KEY = "cheeseChatPollDraft";

  const $ = (id) => document.getElementById(id);
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  const state = {
    connected: false,
    allowed: false,
    enabled: false,
    snapshot: null,
    showForm: false,
    obsLayout: "bars",
    obsBg: "dark",
    showTransparent: true,
    obsVoters: "off",
    obsHide: true,
    hideControl: false,
    hideCard: true,
    cardShow: true,
    closeMode: "ask",
    obsTransparent: false,
    obsSized: false, // OBS 창 높이를 내용에 맞췄는지(처음 결과를 그릴 때 한 번만)
    openVoters: new Set(),
    chzzkTheme: document.documentElement.dataset.theme === "dark" ? "dark" : "light",
    themeMode: (() => {
      try {
        const value = localStorage.getItem("cheeseChatPollTheme");
        return value === "light" || value === "dark" ? value : "auto";
      } catch {
        return "auto";
      }
    })(),
    draft: loadDraft(),
  };

  // ── 연결 ────────────────────────────────────────────────────────────────
  async function send(message) {
    if (!TAB_ID) return null;
    try {
      return await chrome.tabs.sendMessage(TAB_ID, message);
    } catch {
      return null;
    }
  }

  function accept(response) {
    if (!response) {
      state.connected = false;
      state.allowed = false;
      return;
    }
    state.connected = true;
    state.allowed = response.allowed === true;
    state.enabled = response.enabled === true;
    if (response.theme === "dark" || response.theme === "light") state.chzzkTheme = response.theme;
    const previous = state.snapshot;
    state.snapshot = response.snapshot || null;
    // 새 투표가 시작되면 폼을 닫는다.
    if (state.snapshot && state.snapshot.id !== previous?.id) state.showForm = false;
  }

  async function refresh() {
    accept(await send({ type: "chatPoll:get" }));
    render();
  }

  chrome.runtime.onMessage.addListener((message, sender) => {
    if (message?.type !== "chatPoll:state" || sender?.tab?.id !== TAB_ID) return;
    accept(message);
    render();
  });

  // 연결된 탭이 닫히거나 다른 곳으로 가면 알린다.
  chrome.tabs?.onRemoved?.addListener((tabId) => {
    if (tabId !== TAB_ID) return;
    state.connected = false;
    state.allowed = false;
    render();
  });
  chrome.tabs?.onUpdated?.addListener((tabId, info) => {
    if (tabId === TAB_ID && info.url) void refresh();
  });

  // ── 만들기 폼 ───────────────────────────────────────────────────────────
  function defaultDraft() {
    return {
      title: "",
      mode: "number",
      match: "exact",
      command: ENGINE.DEFAULT_COMMAND,
      options: [
        { label: "", keyword: "!성공" },
        { label: "", keyword: "!실패" },
      ],
      duration: 60,
      customSeconds: 120,
      // 투표 시작할 때 OBS 결과 창도 열기(기본 켬). 예전 이름 openObsOnStart 는 기본값 false 가 그대로 저장돼 있어
      // 새 기본값이 먹지 않으므로 이름을 바꿔 읽지 않는다.
      obsOnStart: true,
    };
  }

  function loadDraft() {
    try {
      const raw = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
      if (raw && Array.isArray(raw.options) && raw.options.length) {
        const { openObsOnStart: _old, ...rest } = raw;
        return { ...defaultDraft(), ...rest };
      }
    } catch {}
    return defaultDraft();
  }

  function saveDraft() {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(state.draft));
    } catch {}
  }

  function readForm() {
    const draft = state.draft;
    draft.title = $("cpTitle").value;
    draft.command = $("cpCommand").value;
    draft.options = [...$("cpOptions").children].map((li) => ({
      label: li.querySelector("[data-option-label]").value,
      keyword: li.querySelector("[data-option-keyword]")?.value || "",
    }));
    saveDraft();
  }

  function draftDefinition() {
    const draft = state.draft;
    return {
      title: draft.title,
      mode: draft.mode,
      match: draft.match === "contains" ? "contains" : "exact",
      command: draft.command,
      options: draft.options.map((option) => ({ label: option.label, keyword: option.keyword })),
      durationSec: draft.duration === "custom" ? draft.customSeconds : Number(draft.duration) || 0,
    };
  }

  function renderForm() {
    const draft = state.draft;
    if (document.activeElement?.closest?.("#cpForm") == null) {
      $("cpTitle").value = draft.title;
      $("cpCommand").value = draft.command;
    }
    renderClock();
    for (const button of document.querySelectorAll("[data-mode]")) {
      button.setAttribute("aria-pressed", String(button.dataset.mode === draft.mode));
    }
    $("cpCommandField").hidden = draft.mode !== "number";
    for (const button of document.querySelectorAll("[data-match]")) {
      button.setAttribute("aria-pressed", String(button.dataset.match === (draft.match === "contains" ? "contains" : "exact")));
    }
    // 핵심어는 굵게([글자] = 굵게). 명령어는 사람이 적은 값이라 innerHTML 대신 글자 노드로 넣는다.
    setRichText($("cpMatchHelp"),
      draft.match === "contains"
        ? ["채팅 안에 명령어가 ", ["들어 있으면"], " 표입니다(예: 'ㅋㅋ !투표 2 가자'). 한 채팅에 ", ["두 항목 명령어가 다 있으면 세지 않습니다"], "."]
        : ["채팅이 명령어와 ", ["같아야"], " 표입니다. ", ["띄어쓰기 차이는 상관없습니다"], "."]);
    setRichText($("cpModeHelp"),
      draft.mode === "number"
        ? ["채팅에 ", [`'${draft.command || ENGINE.DEFAULT_COMMAND} 1'`], "처럼 ", ["명령어와 번호"], "를 치면 표가 됩니다. 띄어쓰기는 상관없습니다."]
        : [["항목마다 명령어"], "를 정합니다(예: !성공, !실패). ", ["띄어쓰기 차이"], "(! 실패)는 같은 것으로 봅니다."]);
    for (const button of document.querySelectorAll("[data-duration]")) {
      button.setAttribute("aria-pressed", String(String(draft.duration) === button.dataset.duration));
    }
    $("cpCustomDuration").hidden = draft.duration !== "custom";
    const list = $("cpOptions");
    const focused = document.activeElement?.closest?.("#cpOptions li");
    if (!focused || list.children.length !== draft.options.length) {
      list.replaceChildren(
        ...draft.options.map((option, index) => {
          const li = el("li", "cp-option");
          if (draft.mode === "keyword") {
            const keyword = el("input", "cp-option-keyword");
            keyword.type = "text";
            keyword.maxLength = 20;
            keyword.placeholder = `!항목${index + 1}`;
            keyword.value = option.keyword;
            keyword.dataset.optionKeyword = "";
            keyword.setAttribute("aria-label", `${index + 1}번 항목 명령어`);
            li.append(keyword);
          } else {
            li.append(el("span", "cp-option-no", String(index + 1)));
          }
          const label = el("input", "cp-option-label");
          label.type = "text";
          label.maxLength = 40;
          label.placeholder = `${index + 1}번 항목 이름`;
          label.value = option.label;
          label.dataset.optionLabel = "";
          label.setAttribute("aria-label", `${index + 1}번 항목 이름`);
          const remove = el("button", "cp-option-remove", "×");
          remove.type = "button";
          remove.dataset.removeOption = String(index);
          remove.setAttribute("aria-label", `${index + 1}번 항목 지우기`);
          remove.disabled = draft.options.length <= 2;
          li.append(label, remove);
          return li;
        }),
      );
    }
    $("cpOptionCount").textContent = `${draft.options.length}/${ENGINE.MAX_OPTIONS}`;
    $("cpAddOption").disabled = draft.options.length >= ENGINE.MAX_OPTIONS;
  }

  // ── '직접' 시간 조절판(재생목록 시작 시간 조절판과 같은 조작) ──────────────
  // 분은 1분, 초는 5초 단위. 누르고 있으면 계속, 열 위에서 휠, Shift 는 10배. 5초 ~ 60분.
  // 직접 적은 값은 5초 단위로 맞추지 않고 그대로 쓴다(▲▼만 5초씩).
  const CUSTOM_DEFAULT = 120;
  function clampCustom(seconds) {
    const value = Math.round(Number(seconds));
    return Math.min(CUSTOM_MAX, Math.max(CUSTOM_MIN, Number.isFinite(value) ? value : CUSTOM_DEFAULT));
  }

  function renderClock() {
    const total = clampCustom(state.draft.customSeconds);
    state.draft.customSeconds = total;
    const panel = $("cpCustomDuration");
    if (clockEditing) return; // 적는 중에는 그 칸을 덮어쓰지 않는다
    panel.querySelector('[data-clock-part="60"]').textContent = String(Math.floor(total / 60));
    panel.querySelector('[data-clock-part="1"]').textContent = String(total % 60).padStart(2, "0");
    panel.querySelectorAll('[data-clock-step="1"]').forEach((button) => (button.disabled = total >= CUSTOM_MAX));
    panel.querySelectorAll('[data-clock-step="-1"]').forEach((button) => (button.disabled = total <= CUSTOM_MIN));
  }

  function stepClock(unit, direction, big) {
    state.draft.customSeconds = clampCustom(state.draft.customSeconds + direction * unit * (big ? 10 : 1));
    saveDraft();
    renderClock();
  }

  // 숫자를 누르면 그 자리를 입력 칸으로 바꿔 바로 적는다. Enter·칸 밖 = 적용, Esc = 취소, ↑↓ = 한 칸.
  let clockEditing = null; // { output, unit, input }
  function startClockEdit(output) {
    if (clockEditing) return;
    const unit = Number(output.dataset.clockPart);
    const total = clampCustom(state.draft.customSeconds);
    const input = document.createElement("input");
    input.type = "text";
    input.inputMode = "numeric";
    input.className = "cp-clock-input";
    input.maxLength = 2;
    input.value = unit === 60 ? String(Math.floor(total / 60)) : String(total % 60);
    input.setAttribute("aria-label", unit === 60 ? "분 바로 적기" : "초 바로 적기");
    clockEditing = { output, unit, input };
    output.replaceChildren(input);
    input.focus();
    input.select();
    const finish = (apply) => {
      if (clockEditing?.input !== input) return;
      clockEditing = null;
      if (apply) {
        const digits = Number(String(input.value).replace(/\D/g, ""));
        if (input.value.trim() !== "" && Number.isFinite(digits)) {
          const current = clampCustom(state.draft.customSeconds);
          const minutes = unit === 60 ? digits : Math.floor(current / 60);
          const seconds = unit === 60 ? current % 60 : Math.min(59, digits);
          state.draft.customSeconds = clampCustom(minutes * 60 + seconds);
          saveDraft();
        }
      }
      renderClock();
    };
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        finish(true);
        output.focus();
      } else if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        finish(false);
        output.focus();
      } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        event.preventDefault();
        const max = unit === 60 ? 60 : 59;
        const next = Math.min(max, Math.max(0, (Number(input.value) || 0) + (event.key === "ArrowUp" ? 1 : -1)));
        input.value = String(next);
        input.select();
      }
    });
    input.addEventListener("blur", () => finish(true));
  }

  let clockRepeat = 0;
  function stopClockRepeat() {
    clearTimeout(clockRepeat);
    clockRepeat = 0;
  }

  (() => {
    const panel = $("cpCustomDuration");
    panel.addEventListener("pointerdown", (event) => {
      const button = event.target.closest("[data-clock-step]");
      if (!button || button.disabled || event.button !== 0) return;
      event.preventDefault();
      const unit = Number(button.closest("[data-clock-unit]").dataset.clockUnit);
      const direction = Number(button.dataset.clockStep);
      const big = event.shiftKey;
      stopClockRepeat();
      stepClock(unit, direction, big);
      // 누르고 있으면 잠깐 뒤부터 빠르게 이어 간다.
      clockRepeat = setTimeout(function repeat() {
        stepClock(unit, direction, big);
        clockRepeat = setTimeout(repeat, 70);
      }, 420);
      button.setPointerCapture?.(event.pointerId);
    });
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) panel.addEventListener(type, stopClockRepeat);
    panel.addEventListener("click", (event) => {
      if (event.target.closest("[data-clock-reset]")) {
        state.draft.customSeconds = CUSTOM_DEFAULT;
        saveDraft();
        renderClock();
        return;
      }
      const part = event.target.closest("[data-clock-part]");
      if (part && !event.target.closest(".cp-clock-input")) startClockEdit(part);
    });
    panel.addEventListener("keydown", (event) => {
      const part = event.target.closest?.("[data-clock-part]");
      if (part && event.target === part && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        startClockEdit(part);
      }
    });
    // 키보드(Enter·Space)로 누른 것은 pointerdown 이 없다 → click 의 detail 0 으로 받는다.
    panel.addEventListener("click", (event) => {
      const button = event.target.closest("[data-clock-step]");
      if (!button || event.detail !== 0) return;
      stepClock(Number(button.closest("[data-clock-unit]").dataset.clockUnit), Number(button.dataset.clockStep), event.shiftKey);
    });
    panel.addEventListener(
      "wheel",
      (event) => {
        const col = event.target.closest("[data-clock-unit]");
        if (!col || !event.deltaY) return;
        event.preventDefault();
        stepClock(Number(col.dataset.clockUnit), event.deltaY < 0 ? 1 : -1, event.shiftKey);
      },
      { passive: false },
    );
  })();

  // ── 결과 ────────────────────────────────────────────────────────────────
  function isRunning(snap) {
    return snap?.status === "running" && (!snap.endsAt || Date.now() < snap.endsAt);
  }

  function leadVotes(snap) {
    return Math.max(0, ...snap.options.map((option) => option.votes));
  }

  function optionKey(snap, option, index) {
    return snap.mode === "keyword" ? option.keyword : String(index + 1);
  }

  function howText(snap) {
    const how = snap.mode === "keyword" ? snap.options.map((option) => option.keyword).join(" / ") : `${snap.command} 번호`;
    return `${how}${snap.match === "contains" ? " 포함" : ""}`;
  }

  // parts: 글자 또는 [굵게 할 글자]. 같은 내용이면 다시 만들지 않는다.
  function setRichText(node, parts) {
    const key = JSON.stringify(parts);
    if (node.dataset.richKey === key) return;
    node.dataset.richKey = key;
    node.replaceChildren(...parts.map((part) => (Array.isArray(part) ? el("strong", "", part[0]) : document.createTextNode(part))));
  }

  const setText = (node, text) => {
    if (node && node.textContent !== text) node.textContent = text;
  };

  function setWidth(node, percent) {
    const width = `${percent}%`;
    if (node.style.width !== width) node.style.width = width;
  }

  // 남은 시간 글자에 색 단계(초록·주황·빨강)와 10초 이하 흔들림을 입힌다.
  function applyTimer(node, snap) {
    const timer = ENGINE.timerState(snap);
    setText(node, timer.text);
    node.dataset.tone = timer.tone;
    node.classList.toggle("is-shake", timer.shake);
    return timer;
  }

  // 배지 + 이름. 투명 닉네임은 조작 창에서만 실제 이름(+'투명'), OBS 에서는 늘 번호 별칭.
  function voterNode(tag, voter, { allowReal }) {
    const item = el(tag, voter.transparent ? "is-transparent" : "");
    for (const url of voter.badges || []) {
      const img = el("img", "cp-badge");
      img.src = url;
      img.alt = "";
      img.width = img.height = 16;
      img.loading = "lazy";
      img.referrerPolicy = "no-referrer";
      img.addEventListener("error", () => img.remove(), { once: true });
      item.append(img);
    }
    if (voter.transparent && allowReal) {
      item.append(el("span", "", voter.name), el("span", "cp-tnick-tag", "투명"));
      item.title = `${voter.alias} · 치지직에서 이름을 숨긴 시청자`;
    } else {
      item.append(el("span", "", voter.transparent ? voter.alias : voter.name));
    }
    return item;
  }

  // 막대는 투표마다 한 번 만들고, 그 뒤로는 글자·폭만 바꾼다(폭이 부드럽게 바뀐다).
  function renderResult() {
    const snap = state.snapshot;
    const timer = applyTimer($("cpTime"), snap);
    $("cpDot").classList.toggle("is-live", timer.running);
    setText($("cpResultTitle"), snap.title);
    setText($("cpTotal"), `참여 ${snap.total}명 · 채팅 ${snap.chatCount}개 확인`);
    setText($("cpHow"), `${howText(snap)} · 마지막 표로`);
    const bars = $("cpBars");
    const key = `${snap.id}:${snap.options.length}`;
    if (bars.dataset.key !== key) {
      bars.dataset.key = key;
      bars.replaceChildren(
        ...snap.options.map((_, index) => {
          const row = el("div", "cp-bar");
          row.style.setProperty("--poll-color", ENGINE.optionColor(index));
          const track = el("span", "cp-bar-track");
          track.append(el("span", "cp-bar-fill"));
          row.append(el("span", "cp-bar-key"), el("span", "cp-bar-label"), el("span", "cp-bar-num"), track);
          return row;
        }),
      );
      state.openVoters.clear(); // 새 투표는 투표자 목록을 접은 채로
    }
    const lead = leadVotes(snap);
    const hide = state.hideControl;
    bars.classList.toggle("is-hidden-results", hide);
    [...bars.children].forEach((row, index) => {
      const option = snap.options[index];
      row.classList.toggle("is-lead", !hide && Boolean(option.votes) && option.votes === lead);
      setText(row.querySelector(".cp-bar-key"), optionKey(snap, option, index));
      setText(row.querySelector(".cp-bar-label"), option.label);
      setText(row.querySelector(".cp-bar-num"), hide ? "?명 · ?%" : `${option.votes}표 · ${option.percent}%`);
      setWidth(row.querySelector(".cp-bar-fill"), hide ? 0 : option.percent);
    });
    $("cpRunningActions").hidden = !timer.running;
    // '제한 없음' 투표는 연장하면 그때부터 마감이 생겨 끝나 버리므로 연장 버튼을 숨긴다('지금 종료'만).
    for (const button of $("cpRunningActions").querySelectorAll("[data-extend]")) button.hidden = !snap.endsAt;
    $("cpEndedActions").hidden = timer.running;
    // 결과를 가리면 투표자 목록도 가린다(보이기는 renderControl 이 정한다).
    if (!hide) renderVoters(snap);
  }

  // 항목별 투표자: 기본은 접힘. 펼침 상태는 기억하고(다시 그려도 그대로), 목록만 바꾼다.
  // ⚠ 예전에는 다시 그릴 때마다 펼쳐진 새 요소로 갈아 끼워, 접어도 곧바로 다시 펼쳐졌다(실기기).
  function renderVoters(snap) {
    const box = $("cpVoters");
    const key = `${snap.id}:${snap.options.length}`;
    if (box.dataset.key !== key) {
      box.dataset.key = key;
      box.replaceChildren(
        ...snap.options.map((_, index) => {
          const group = el("details", "cp-voter-group");
          group.dataset.index = String(index);
          group.style.setProperty("--poll-color", ENGINE.optionColor(index));
          group.append(el("summary"), el("ul"));
          group.addEventListener("toggle", () => {
            if (group.open) state.openVoters.add(index);
            else state.openVoters.delete(index);
            if (group.open) fillVoterList(group, state.snapshot.options[index]);
          });
          return group;
        }),
      );
    }
    const allOpen = snap.options.length > 0 && snap.options.every((_, index) => state.openVoters.has(index));
    setText($("cpVotersToggleAll"), allOpen ? "모두 접기" : "모두 펼치기");
    $("cpVotersToggleAll").setAttribute("aria-pressed", String(allOpen));
    [...box.children].forEach((group, index) => {
      const option = snap.options[index];
      const open = state.openVoters.has(index);
      if (group.open !== open) group.open = open;
      setText(group.querySelector("summary"), `${optionKey(snap, option, index)} ${option.label} · ${option.votes}명`);
      // 접힌 목록은 그리지 않는다(표가 몰릴 때 보이지 않는 이름 수백 개를 계속 다시 만들지 않게).
      if (open) fillVoterList(group, option);
    });
  }

  function fillVoterList(group, option) {
    const list = group.querySelector("ul");
    const items = option.voters.map((voter) => voterNode("li", voter, { allowReal: state.showTransparent }));
    if (option.votes > option.voters.length) items.push(el("li", "is-more", `외 ${option.votes - option.voters.length}명`));
    list.replaceChildren(...items);
  }

  // ── 테마: 기본은 치지직 라이트·다크를 따른다. 머리의 버튼으로 라이트·다크를 정할 수도 있다. ──
  function applyTheme() {
    const mode = state.themeMode;
    const theme = mode === "auto" ? state.chzzkTheme : mode;
    if (document.documentElement.dataset.theme !== theme) document.documentElement.dataset.theme = theme;
    const button = $("cpTheme");
    if (!button) return;
    const label = mode === "auto" ? `테마: 치지직 따라가기(${theme === "dark" ? "다크" : "라이트"})` : `테마: ${mode === "dark" ? "다크" : "라이트"}`;
    // 말풍선은 직접 그린다(기본 title 말풍선 대신, chatPollPage.css [data-tip]).
    button.dataset.tip = `${label} · 눌러서 바꾸기`;
    button.removeAttribute("title");
    button.setAttribute("aria-label", label);
    button.dataset.themeMode = mode;
  }

  // ── 조작 창 그리기 ─────────────────────────────────────────────────────
  function renderControl() {
    $("cpControl").hidden = false;
    applyTheme();
    setText($("cpLink"), state.connected
      ? state.allowed
        ? "내 방송 연결됨"
        : "내 방송이 아님"
      : "치지직 탭 없음");
    $("cpLink").classList.toggle("is-ok", state.connected && state.allowed);
    let notice = "";
    if (!state.connected) {
      notice = "연결된 치지직 탭이 닫혔거나 다른 곳으로 옮겼습니다. 내 방송 라이브 화면(또는 팝업 채팅)의 '투표' 버튼으로 다시 열어 주세요.";
    } else if (!state.enabled) {
      notice = "설정 › 채팅 › 채팅 투표를 켜면 쓸 수 있습니다.";
    } else if (!state.allowed) {
      notice = "채팅 투표는 로그인한 계정의 방송(내 방송)에서만 쓸 수 있습니다.";
    }
    setText($("cpNotice"), notice);
    $("cpNotice").hidden = !notice;
    const usable = state.connected && state.allowed;
    const showForm = usable && (!state.snapshot || state.showForm);
    $("cpForm").hidden = !showForm;
    $("cpResult").hidden = !state.snapshot || showForm;
    if (showForm) renderForm();
    if (state.snapshot && !showForm) renderResult();
    // 항목별 투표자 카드(넓으면 왼쪽 열 아래): 진행·결과 화면에서만, 조작 창 결과를 가리면 숨긴다.
    $("cpVotersSection").hidden = !state.snapshot || showForm || state.hideControl;
    $("cpOpenObsOnStart").checked = state.draft.obsOnStart !== false;
    $("cpShowTransparent").checked = state.showTransparent;
    for (const button of document.querySelectorAll("[data-obs-layout]")) {
      button.setAttribute("aria-pressed", String(button.dataset.obsLayout === state.obsLayout));
    }
    for (const button of document.querySelectorAll("[data-obs-bg]")) {
      button.setAttribute("aria-pressed", String(button.dataset.obsBg === state.obsBg));
    }
    const hideOf = { control: state.hideControl, card: state.hideCard, obs: state.obsHide };
    for (const button of document.querySelectorAll("[data-hide-target]")) {
      button.setAttribute("aria-pressed", String(hideOf[button.dataset.hideTarget] === true));
    }
    for (const button of document.querySelectorAll("[data-card-show]")) {
      button.setAttribute("aria-pressed", String((button.dataset.cardShow === "on") === state.cardShow));
    }
    for (const button of document.querySelectorAll("[data-obs-transparent]")) {
      button.setAttribute("aria-pressed", String((button.dataset.obsTransparent === "on") === state.obsTransparent));
    }
    for (const button of document.querySelectorAll("[data-close-mode]")) {
      button.setAttribute("aria-pressed", String(button.dataset.closeMode === state.closeMode));
    }
    for (const button of document.querySelectorAll("[data-obs-voters]")) {
      button.setAttribute("aria-pressed", String(button.dataset.obsVoters === state.obsVoters));
    }
    scheduleControlFit();
  }

  // ── 조작 창 높이 ─────────────────────────────────────────────────────────
  // 항목을 늘리거나 '직접' 시간 조절판을 펴면 아래 단추 줄(투표 시작·지금 종료 등)이 창 밖으로 밀려 스크롤해야 보였다.
  // 필요한 높이가 늘었을 때만 창을 그만큼 늘린다(줄이지 않는다 — 사람이 줄인 창을 매번 되돌리지 않게, 늘어난 때만 본다).
  // 화면 아래를 넘으면 창을 위로 올리고, 화면 높이보다 크게는 늘리지 않는다. 팝업 창일 때만.
  let controlFitTimer = 0;
  let controlFitNeed = 0;
  function scheduleControlFit() {
    if (VIEW === "obs") return;
    clearTimeout(controlFitTimer);
    controlFitTimer = setTimeout(() => void fitControlWindowHeight(), 80);
  }

  function controlActionRow() {
    if (!$("cpForm").hidden) return $("cpStart").closest(".cp-actions");
    if ($("cpResult").hidden) return null;
    return [$("cpRunningActions"), $("cpEndedActions")].find((row) => !row.hidden) || null;
  }

  async function fitControlWindowHeight() {
    const row = controlActionRow();
    if (!row) return;
    const need = Math.ceil(row.getBoundingClientRect().bottom + window.scrollY + 18);
    const grew = need > controlFitNeed + 2;
    controlFitNeed = need;
    if (!grew || need <= window.innerHeight) return;
    try {
      const win = await chrome.windows.getCurrent();
      if (!win || win.type !== "popup" || win.state !== "normal") return;
      const availTop = screen.availTop ?? 0;
      const height = Math.min(screen.availHeight, window.outerHeight + (need - window.innerHeight));
      if (height <= window.outerHeight + 2) return;
      const update = { height };
      if (typeof win.top === "number" && win.top + height > availTop + screen.availHeight) {
        update.top = Math.max(availTop, availTop + screen.availHeight - height);
      }
      await chrome.windows.update(win.id, update);
    } catch {}
  }

  if (VIEW !== "obs" && typeof ResizeObserver === "function") {
    const observer = new ResizeObserver(() => scheduleControlFit());
    observer.observe($("cpForm"));
    observer.observe($("cpResult"));
  }

  // ── 설명 말풍선: '?' 단추에 마우스를 올리거나 포커스하면 창 안에 들어오게 띄운다(누르면 고정·해제) ──
  const tooltip = el("div", "cp-tooltip");
  tooltip.id = "cpTooltip";
  tooltip.setAttribute("role", "tooltip");
  tooltip.hidden = true;
  document.body.append(tooltip);
  let tooltipFor = null;
  let tooltipPinned = false;

  function showHelp(button) {
    if (tooltipFor && tooltipFor !== button) tooltipFor.removeAttribute("aria-expanded");
    tooltipFor = button;
    tooltip.textContent = button.dataset.help || "";
    tooltip.hidden = false;
    button.setAttribute("aria-describedby", "cpTooltip");
    const r = button.getBoundingClientRect();
    const t = tooltip.getBoundingClientRect();
    const left = Math.min(Math.max(8, r.left + r.width / 2 - t.width / 2), Math.max(8, window.innerWidth - t.width - 8));
    let top = r.bottom + 6;
    if (top + t.height > window.innerHeight - 8) top = Math.max(8, r.top - 6 - t.height);
    tooltip.style.left = `${Math.round(left)}px`;
    tooltip.style.top = `${Math.round(top)}px`;
  }

  function hideHelp() {
    if (tooltipFor) {
      tooltipFor.removeAttribute("aria-describedby");
      tooltipFor.removeAttribute("aria-expanded");
    }
    tooltipFor = null;
    tooltipPinned = false;
    tooltip.hidden = true;
  }

  document.addEventListener("mouseover", (event) => {
    const button = event.target.closest?.(".cp-info");
    if (button && button !== tooltipFor) {
      tooltipPinned = false;
      showHelp(button);
    }
  });
  document.addEventListener("mouseout", (event) => {
    const button = event.target.closest?.(".cp-info");
    if (!button || button !== tooltipFor || tooltipPinned) return;
    if (button.contains(event.relatedTarget)) return;
    if (document.activeElement === button && button.matches(":focus-visible")) return;
    hideHelp();
  });
  document.addEventListener("focusin", (event) => {
    if (event.target.classList?.contains("cp-info")) showHelp(event.target);
  });
  document.addEventListener("focusout", (event) => {
    if (event.target === tooltipFor && !tooltipPinned) hideHelp();
  });
  document.addEventListener("click", (event) => {
    const button = event.target.closest?.(".cp-info");
    if (!button) {
      if (tooltipPinned) hideHelp();
      return;
    }
    event.preventDefault();
    if (tooltipPinned && tooltipFor === button) {
      hideHelp();
      return;
    }
    showHelp(button);
    tooltipPinned = true;
    button.setAttribute("aria-expanded", "true");
  });
  window.addEventListener("scroll", () => { if (!tooltip.hidden) hideHelp(); }, { passive: true, capture: true });

  // ── OBS 창 그리기 ──────────────────────────────────────────────────────
  // 방송에 잡히는 창: 투표자 이름은 옵션으로만, 투명 닉네임은 늘 번호 별칭. 크로마키면 초록 계열 색을 쓰지 않는다.
  const OBS_VOTERS_RECENT = 6;
  function readObsVoters(value) {
    if (value === true || value === "recent") return "recent";
    return value === "all" ? "all" : "off";
  }

  // 머리: 제목 · 참여자 수(제목 옆) · 남은 시간(오른쪽). 그 아래 투표 방법.
  // ⚠ 예전에는 투표 방법·참여자 수·시간을 한 줄에 양끝 정렬해 참여자 수가 가운데에 떠 있었다(실기기).
  function buildObsBars(card, snap) {
    const top = el("div", "cp-obs-top");
    top.append(el("h1", "cp-obs-title"), el("span", "cp-obs-count"), el("span", "cp-obs-time"));
    const head = el("div", "cp-obs-sub");
    head.append(el("span", "cp-obs-how"));
    const rows = snap.options.map(() => {
      const row = el("div", "cp-obs-row");
      const top = el("div", "cp-obs-row-head");
      const name = el("span", "cp-obs-name");
      name.append(el("em"), el("span"));
      top.append(name, el("span", "cp-obs-num"));
      const track = el("div", "cp-obs-track");
      track.append(el("div", "cp-obs-fill"));
      row.append(top, track, el("div", "cp-obs-voters"));
      return row;
    });
    card.replaceChildren(top, head, ...rows);
  }

  function updateObsBars(card, snap, chroma) {
    setText(card.querySelector(".cp-obs-title"), snap.title);
    setText(card.querySelector(".cp-obs-how"), `채팅에 ${howText(snap)}`);
    setText(card.querySelector(".cp-obs-count"), `${snap.total}명`);
    applyTimer(card.querySelector(".cp-obs-time"), snap);
    const running = isRunning(snap);
    const lead = leadVotes(snap);
    card.querySelectorAll(".cp-obs-row").forEach((row, index) => {
      const option = snap.options[index];
      row.style.setProperty("--poll-color", ENGINE.optionColor(index, chroma));
      row.classList.toggle("is-lead", !state.obsHide && !running && Boolean(option.votes) && option.votes === lead);
      setText(row.querySelector(".cp-obs-name em"), optionKey(snap, option, index));
      setText(row.querySelector(".cp-obs-name span"), option.label);
      // 결과를 가리면 막대 틀은 남기고 채우지 않으며 수치는 ?로.
      setText(row.querySelector(".cp-obs-num"), state.obsHide ? "?% · ?명" : `${Math.round(option.percent)}% · ${option.votes}표`);
      setWidth(row.querySelector(".cp-obs-fill"), state.obsHide ? 0 : option.percent);
      const voters = row.querySelector(".cp-obs-voters");
      const showVoters = state.obsVoters !== "off" && !state.obsHide;
      voters.hidden = !showVoters;
      if (showVoters) {
        const shown = state.obsVoters === "all" ? option.voters : option.voters.slice(0, OBS_VOTERS_RECENT);
        const sig = `${state.obsVoters}:${state.obsTransparent}:${shown.map((voter) => voter.alias || voter.name).join("|")}#${option.votes}`;
        if (voters.dataset.sig !== sig) {
          voters.dataset.sig = sig;
          const items = shown.map((voter) => voterNode("span", voter, { allowReal: state.obsTransparent }));
          if (option.votes > shown.length) items.push(el("span", "is-more", `외 ${option.votes - shown.length}명`));
          voters.replaceChildren(...items);
        }
      }
    });
  }

  // 띠: 항목 이름만(명령어 없이), 비율은 띠 아래. 칸 경계는 움직이는 물결.
  function buildObsStrip(card, snap) {
    const strip = el("div", "cp-obs-strip");
    const pcts = el("div", "cp-obs-pcts");
    snap.options.forEach((_, index) => {
      const seg = el("div", "cp-obs-seg");
      seg.style.zIndex = String(snap.options.length - index);
      seg.append(el("span", "cp-obs-seg-label"));
      strip.append(seg);
      pcts.append(el("span", "cp-obs-pct"));
    });
    const bar = el("div", "cp-obs-strip-wrap");
    bar.append(strip, pcts);
    const side = el("div", "cp-obs-strip-side");
    side.append(el("span", "cp-obs-time"), el("span", "cp-obs-count"));
    card.replaceChildren(el("strong", "cp-obs-title"), bar, side);
  }

  function updateObsStrip(card, snap, chroma) {
    setText(card.querySelector(".cp-obs-title"), snap.title);
    applyTimer(card.querySelector(".cp-obs-time"), snap);
    setText(card.querySelector(".cp-obs-count"), `${snap.total}명`);
    const segs = card.querySelectorAll(".cp-obs-seg");
    const pcts = card.querySelectorAll(".cp-obs-pct");
    // 표가 있으면 0표 항목은 폭 0(칸·비율 모두 숨김), 표가 없거나 결과를 가리면 똑같이 나눈다.
    const equal = !snap.total || state.obsHide;
    const visible = snap.options.map((option) => equal || option.votes > 0);
    const lastVisible = visible.lastIndexOf(true);
    snap.options.forEach((option, index) => {
      const share = equal ? 100 / snap.options.length : option.percent;
      const color = ENGINE.optionColor(index, chroma);
      for (const node of [segs[index], pcts[index]]) {
        const basis = `${visible[index] ? share : 0}%`;
        if (node.style.flexBasis !== basis) node.style.flexBasis = basis;
        node.style.setProperty("--poll-color", color);
        node.classList.toggle("is-empty", !visible[index]);
      }
      segs[index].classList.toggle("is-last", index === lastVisible);
      setText(segs[index].querySelector(".cp-obs-seg-label"), share >= 10 ? option.label : "");
      segs[index].title = state.obsHide ? option.label : `${option.label} ${Math.round(option.percent)}%`;
      setText(pcts[index], state.obsHide ? "?%" : !equal && visible[index] ? `${Math.round(option.percent)}%` : "");
    });
  }

  function renderObs() {
    $("cpObs").hidden = false;
    // 방송에 잡히는 창이라 스크롤 막대 자리를 남기지 않는다(popup.css 는 html 에 막대를 늘 둔다).
    document.documentElement.classList.add("cp-obs-html");
    document.body.classList.add("cp-obs-body");
    document.body.dataset.obsBg = state.obsBg;
    document.body.dataset.obsLayout = state.obsLayout;
    document.body.dataset.obsHide = state.obsHide ? "1" : "";
    const card = $("cpObsCard");
    const snap = state.snapshot;
    if (!snap) {
      card.dataset.key = "";
      card.replaceChildren(el("p", "cp-obs-idle", state.obsBg === "chroma" ? "" : "투표를 시작하면 여기에 보입니다"));
      return;
    }
    const chroma = state.obsBg === "chroma";
    const key = `${state.obsLayout}:${state.obsBg}:${snap.id}:${snap.options.length}`;
    if (card.dataset.key !== key) {
      card.dataset.key = key;
      if (state.obsLayout === "strip") buildObsStrip(card, snap);
      else buildObsBars(card, snap);
    }
    if (state.obsLayout === "strip") updateObsStrip(card, snap, chroma);
    else updateObsBars(card, snap, chroma);
    if (!state.obsSized) {
      state.obsSized = true;
      requestAnimationFrame(() => void fitObsWindowHeight());
    }
  }

  // OBS 창 높이를 내용(항목 수·투표자 옵션)에 맞춘다. 처음 결과를 그릴 때 한 번만 — 방송 중에 창 크기가 바뀌면 OBS
  // 캡처 범위가 흔들린다. 팝업 창일 때만(일반 탭이면 건드리지 않는다), 화면 높이의 90%를 넘지 않게.
  async function fitObsWindowHeight() {
    try {
      const win = await chrome.windows.getCurrent();
      if (!win || win.type !== "popup" || win.state !== "normal") return;
      const content = Math.ceil($("cpObs").scrollHeight);
      const frame = Math.max(0, window.outerHeight - window.innerHeight);
      const height = Math.min(Math.round(screen.availHeight * 0.9), content + frame);
      if (Math.abs(height - window.outerHeight) > 4) await chrome.windows.update(win.id, { height });
    } catch {}
  }

  // ── '창 닫기': 창 안에서 묻고 닫는다(X 로 닫으면 브라우저가 창 안 팝업을 허락하지 않아 치지직 채팅창 위에서 묻는다) ──
  async function obsWindowOpen() {
    const url = chrome.runtime.getURL(`chatPoll.html?tab=${TAB_ID}&view=obs`);
    const tabs = await chrome.tabs.query({ url: chrome.runtime.getURL("chatPoll.html*") }).catch(() => []);
    return tabs.some((tab) => tab.url === url);
  }

  async function requestCloseWindow() {
    const snap = state.snapshot;
    // 진행 중이면 그냥 닫는다(투표는 치지직 탭에서 계속된다).
    if (snap && isRunning(snap)) {
      window.close();
      return;
    }
    const obsOpen = await obsWindowOpen();
    const cardOpen = Boolean(snap && state.cardShow);
    if (!state.connected || (!obsOpen && !cardOpen)) {
      window.close();
      return;
    }
    if (state.closeMode === "close") {
      await finishCloseWindow("all");
      return;
    }
    const what = obsOpen && cardOpen ? "OBS 결과 창과 채팅창 카드를" : obsOpen ? "OBS 결과 창을" : "채팅창 카드를";
    setText($("cpCloseModalText"), `${what} 함께 닫을까요?`);
    $("cpCloseModal").hidden = false;
    $("cpCloseModal").querySelector('[data-close-window-choice="all"]').focus();
  }

  async function finishCloseWindow(choice) {
    $("cpCloseModal").hidden = true;
    if (choice === "cancel") return;
    // 치지직 탭이 끊김을 보고 다시 묻지 않게 먼저 알린다.
    await send({ type: "chatPoll:cmd", cmd: "skipClosePrompt" });
    if (choice === "always") {
      state.closeMode = "close";
      await chrome.storage.local.set({ [CLOSE_MODE_KEY]: "close" }).catch(() => {});
    }
    if (choice === "all" || choice === "always") await send({ type: "chatPoll:cmd", cmd: "closeAll" });
    window.close();
  }

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !tooltip.hidden) hideHelp();
    if (event.key === "Escape" && !$("cpCloseModal").hidden) void finishCloseWindow("cancel");
  });

  function render() {
    if (VIEW === "obs") renderObs();
    else renderControl();
  }

  // ── 입력 ────────────────────────────────────────────────────────────────
  function showError(text) {
    $("cpError").textContent = text;
    $("cpError").hidden = !text;
  }

  async function openObs() {
    const url = chrome.runtime.getURL(`chatPoll.html?tab=${TAB_ID}&view=obs`);
    const tabs = await chrome.tabs.query({ url: chrome.runtime.getURL("chatPoll.html*") }).catch(() => []);
    const open = tabs.find((tab) => tab.url === url);
    if (open) {
      await chrome.windows.update(open.windowId, { focused: true }).catch(() => {});
      return;
    }
    await chrome.windows.create({ url, type: "popup", width: 600, height: 380, focused: true }).catch(() => {});
  }

  document.addEventListener("change", (event) => {
    if (event.target.id === "cpOpenObsOnStart") {
      state.draft.obsOnStart = event.target.checked;
      saveDraft();
      return;
    }
    if (event.target.id !== "cpShowTransparent") return;
    state.showTransparent = event.target.checked;
    void chrome.storage.local.set({ [SHOW_TRANSPARENT_KEY]: state.showTransparent });
    render();
  });

  document.addEventListener("input", (event) => {
    if (event.target.closest?.("#cpForm")) {
      readForm();
      if (event.target.id === "cpCommand") renderForm();
    }
  });

  document.addEventListener("click", async (event) => {
    const target = event.target;
    const mode = target.closest?.("[data-mode]");
    if (mode) {
      readForm();
      state.draft.mode = mode.dataset.mode;
      saveDraft();
      $("cpOptions").replaceChildren();
      renderForm();
      return;
    }
    const match = target.closest?.("[data-match]");
    if (match) {
      readForm();
      state.draft.match = match.dataset.match === "contains" ? "contains" : "exact";
      saveDraft();
      renderForm();
      return;
    }
    if (target.closest?.("#cpTheme")) {
      // 자동(치지직 따라가기) → 라이트 → 다크 → 자동.
      state.themeMode = state.themeMode === "auto" ? "light" : state.themeMode === "light" ? "dark" : "auto";
      try {
        localStorage.setItem(THEME_MODE_KEY, state.themeMode);
      } catch {}
      render();
      return;
    }
    const hideTarget = target.closest?.("[data-hide-target]");
    if (hideTarget) {
      const which = hideTarget.dataset.hideTarget;
      const key = which === "control" ? HIDE_CONTROL_KEY : which === "card" ? HIDE_CARD_KEY : OBS_HIDE_KEY;
      const prop = which === "control" ? "hideControl" : which === "card" ? "hideCard" : "obsHide";
      state[prop] = !state[prop];
      void chrome.storage.local.set({ [key]: state[prop] });
      render();
      return;
    }
    if (target.closest?.("#cpVotersToggleAll")) {
      const snap = state.snapshot;
      if (!snap) return;
      const allOpen = snap.options.every((_, index) => state.openVoters.has(index));
      state.openVoters = allOpen ? new Set() : new Set(snap.options.map((_, index) => index));
      render();
      return;
    }
    const obsTransparent = target.closest?.("[data-obs-transparent]");
    if (obsTransparent) {
      state.obsTransparent = obsTransparent.dataset.obsTransparent === "on";
      void chrome.storage.local.set({ [OBS_TRANSPARENT_KEY]: state.obsTransparent });
      render();
      return;
    }
    if (target.closest?.("#cpCloseWindow")) {
      void requestCloseWindow();
      return;
    }
    const closeChoice = target.closest?.("[data-close-window-choice]")?.dataset.closeWindowChoice;
    if (closeChoice) {
      void finishCloseWindow(closeChoice);
      return;
    }
    const closeMode = target.closest?.("[data-close-mode]");
    if (closeMode) {
      state.closeMode = closeMode.dataset.closeMode === "close" ? "close" : "ask";
      void chrome.storage.local.set({ [CLOSE_MODE_KEY]: state.closeMode });
      render();
      return;
    }
    const cardShow = target.closest?.("[data-card-show]");
    if (cardShow) {
      state.cardShow = cardShow.dataset.cardShow === "on";
      void chrome.storage.local.set({ [CARD_SHOW_KEY]: state.cardShow });
      render();
      return;
    }
    const obsVoters = target.closest?.("[data-obs-voters]");
    if (obsVoters) {
      state.obsVoters = readObsVoters(obsVoters.dataset.obsVoters);
      void chrome.storage.local.set({ [OBS_VOTERS_KEY]: state.obsVoters });
      render();
      return;
    }
    const duration = target.closest?.("[data-duration]");
    if (duration) {
      readForm();
      state.draft.duration = duration.dataset.duration === "custom" ? "custom" : Number(duration.dataset.duration);
      saveDraft();
      renderForm();
      return;
    }
    if (target.closest?.("#cpAddOption")) {
      readForm();
      if (state.draft.options.length < ENGINE.MAX_OPTIONS) {
        state.draft.options.push({ label: "", keyword: "" });
        saveDraft();
        $("cpOptions").replaceChildren();
        renderForm();
        $("cpOptions").lastElementChild?.querySelector("input")?.focus();
      }
      return;
    }
    const remove = target.closest?.("[data-remove-option]");
    if (remove) {
      readForm();
      state.draft.options.splice(Number(remove.dataset.removeOption), 1);
      saveDraft();
      $("cpOptions").replaceChildren();
      renderForm();
      return;
    }
    if (target.closest?.("#cpStart")) {
      readForm();
      const def = ENGINE.normalizeDefinition(draftDefinition());
      const error = ENGINE.definitionError(def);
      if (error) {
        showError(error);
        return;
      }
      showError("");
      const response = await send({ type: "chatPoll:cmd", cmd: "start", def: draftDefinition() });
      if (!response?.ok) {
        showError(response?.error || "치지직 탭에 보내지 못했습니다. 내 방송 화면이 열려 있는지 확인해 주세요.");
        return;
      }
      accept(response);
      render();
      if (state.draft.obsOnStart !== false) void openObs();
      return;
    }
    if (target.closest?.("#cpStop")) {
      accept(await send({ type: "chatPoll:cmd", cmd: "stop" }));
      render();
      return;
    }
    const extend = target.closest?.("[data-extend]");
    if (extend) {
      accept(await send({ type: "chatPoll:cmd", cmd: "extend", seconds: Number(extend.dataset.extend) }));
      render();
      return;
    }
    if (target.closest?.("#cpNew")) {
      state.showForm = true;
      render();
      return;
    }
    if (target.closest?.("#cpAgain")) {
      const snap = state.snapshot;
      if (!snap) return;
      const def = {
        title: snap.title,
        mode: snap.mode,
        match: snap.match,
        command: snap.command,
        options: snap.options.map((option) => ({ label: option.label, keyword: option.keyword })),
        durationSec: snap.durationSec,
      };
      const response = await send({ type: "chatPoll:cmd", cmd: "start", def });
      if (response?.ok) accept(response);
      render();
      return;
    }
    const layout = target.closest?.("[data-obs-layout]");
    if (layout) {
      state.obsLayout = layout.dataset.obsLayout;
      void chrome.storage.local.set({ [OBS_LAYOUT_KEY]: state.obsLayout });
      render();
      return;
    }
    const bg = target.closest?.("[data-obs-bg]");
    if (bg) {
      state.obsBg = bg.dataset.obsBg;
      void chrome.storage.local.set({ [OBS_BG_KEY]: state.obsBg });
      render();
      return;
    }
    if (target.closest?.("#cpOpenObs")) void openObs();
  });

  // OBS 모양·배경은 조작 창에서 바꾸면 OBS 창이 바로 따라간다.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes[OBS_LAYOUT_KEY]) state.obsLayout = changes[OBS_LAYOUT_KEY].newValue === "strip" ? "strip" : "bars";
    if (changes[OBS_BG_KEY]) state.obsBg = ["chroma", "light"].includes(changes[OBS_BG_KEY].newValue) ? changes[OBS_BG_KEY].newValue : "dark";
    if (changes[OBS_VOTERS_KEY]) state.obsVoters = readObsVoters(changes[OBS_VOTERS_KEY].newValue);
    if (changes[OBS_HIDE_KEY]) state.obsHide = changes[OBS_HIDE_KEY].newValue !== false;
    if (changes[HIDE_CONTROL_KEY]) state.hideControl = changes[HIDE_CONTROL_KEY].newValue === true;
    if (changes[HIDE_CARD_KEY]) state.hideCard = changes[HIDE_CARD_KEY].newValue !== false;
    if (changes[CARD_SHOW_KEY]) state.cardShow = changes[CARD_SHOW_KEY].newValue !== false;
    if (changes[CLOSE_MODE_KEY]) state.closeMode = changes[CLOSE_MODE_KEY].newValue === "close" ? "close" : "ask";
    if (changes[OBS_TRANSPARENT_KEY]) state.obsTransparent = changes[OBS_TRANSPARENT_KEY].newValue === true;
    if ([OBS_LAYOUT_KEY, OBS_BG_KEY, OBS_VOTERS_KEY, OBS_HIDE_KEY, HIDE_CONTROL_KEY, HIDE_CARD_KEY, CARD_SHOW_KEY, CLOSE_MODE_KEY, OBS_TRANSPARENT_KEY].some((key) => changes[key])) render();
  });

  // 남은 시간은 1초마다 다시 그린다(같은 컴퓨터 시계라 탭과 어긋나지 않는다).
  setInterval(() => {
    if (state.snapshot && isRunning(state.snapshot)) render();
  }, 1000);

  window.__cheeseChatPollPage = {
    state,
    accept(response) {
      accept(response);
      render();
    },
  };

  void (async () => {
    try {
      const data = await chrome.storage.local.get([OBS_LAYOUT_KEY, OBS_BG_KEY, SHOW_TRANSPARENT_KEY, OBS_VOTERS_KEY, OBS_HIDE_KEY, HIDE_CONTROL_KEY, HIDE_CARD_KEY, CARD_SHOW_KEY, CLOSE_MODE_KEY, OBS_TRANSPARENT_KEY]);
      state.closeMode = data?.[CLOSE_MODE_KEY] === "close" ? "close" : "ask";
      state.obsTransparent = data?.[OBS_TRANSPARENT_KEY] === true;
      // 결과 가리기 기본값: 조작 창은 보임, 채팅창 카드·OBS 는 가림(방송에 나가는 곳). 저장값이 있으면 그것.
      state.obsHide = data?.[OBS_HIDE_KEY] !== false;
      state.hideControl = data?.[HIDE_CONTROL_KEY] === true;
      state.hideCard = data?.[HIDE_CARD_KEY] !== false;
      state.cardShow = data?.[CARD_SHOW_KEY] !== false;
      state.obsVoters = readObsVoters(data?.[OBS_VOTERS_KEY]);
      state.showTransparent = data?.[SHOW_TRANSPARENT_KEY] !== false;
      state.obsLayout = data?.[OBS_LAYOUT_KEY] === "strip" ? "strip" : "bars";
      state.obsBg = ["chroma", "light"].includes(data?.[OBS_BG_KEY]) ? data[OBS_BG_KEY] : "dark";
    } catch {}
    document.title = VIEW === "obs" ? "치즈 플래터 - 채팅 투표 OBS" : "치즈 플래터 - 채팅 투표";
    render();
    await refresh();
    connectControlPort();
  })();

  // 조작 창이 열려 있는 동안 치지직 탭과 연결을 유지한다. 창을 닫으면 끊기고, 탭(chatPoll.js)이 그걸 보고
  // (투표가 끝났거나 없으면) OBS 창·채팅창 카드를 함께 닫을지 묻는다. 탭이 새로 읽히면 다시 붙는다.
  function connectControlPort() {
    if (VIEW !== "control" || !TAB_ID) return;
    try {
      const port = chrome.tabs.connect(TAB_ID, { name: "chatPollControl" });
      port.onDisconnect.addListener(() => {
        void chrome.runtime.lastError;
        setTimeout(connectControlPort, 2000);
      });
    } catch {}
  }
})();

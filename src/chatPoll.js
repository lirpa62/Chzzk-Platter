// 치즈 플래터 - 채팅 투표(스트리머 본인 방송 전용, ISOLATED)
// - 내 방송인지: 로그인 계정 채널 ID(getUserStatus userIdHash) == 지금 라이브 채널 ID 일 때만 움직인다.
//   (채팅 메뉴의 채팅 이용 권한·저속 모드 등은 매니저에게도 보일 수 있어 판정에 쓰지 않는다.)
// - 채팅은 commentBlock.js(MAIN)가 소켓 메시지에서 넘겨 준다(화면 줄을 읽지 않아 놓치지 않는다).
// - 조작 창·OBS 창(chatPoll.html)은 이 탭이 보내는 상태를 그린다. 이 탭이 정본이다.
// - 시청자 닉네임·채팅은 메모리에만 두고, 저장하지 않는다.
(() => {
  "use strict";
  if (window.top !== window || globalThis.__cheeseChatPollLoaded) return;
  globalThis.__cheeseChatPollLoaded = true;

  const ENGINE = globalThis.CheeseChatPollEngine;
  if (!ENGINE) return;
  const FEATURE_HIDDEN_KEY = "cheeseFeatureHidden";
  const FEATURE = "chatPoll";
  const LIVE_PATH_RE = /^\/live\/([0-9a-f]{32})(?:\/chat)?\/?$/i;
  const HOST_CLASS = "cheese-chat-poll-host";
  const BUTTON_CLASS = "cheese-chat-poll-button";
  const CARD_CLASS = "cheese-chat-poll-card";
  const BUTTON_COMPACT_CLASS = "is-compact";
  const BROADCAST_GAP_MS = 300;
  // 조작 창 '보기 설정': 채팅창 카드 보이기(기본 보임), 채팅창 카드 결과 가리기.
  const CARD_SHOW_KEY = "cheeseChatPollCard";
  const HIDE_CARD_KEY = "cheeseChatPollHideCard";
  // 조작 창을 닫았을 때(투표가 끝났거나 없을 때) OBS 결과 창·채팅창 카드: ask(묻기, 기본) | close(묻지 않고 모두 닫기).
  const CLOSE_MODE_KEY = "cheeseChatPollCloseMode";
  const PROMPT_CLASS = "cheese-chat-poll-prompt";

  const state = {
    enabled: false,
    myId: "",
    channelId: "",
    own: false,
    poll: null,
    endTimer: 0,
    broadcastTimer: 0,
    broadcastAt: 0,
    collapsed: false,
    checkedPath: "",
    cardShow: true,
    hideCard: true,
  };

  function alive() {
    try {
      return Boolean(chrome.runtime?.id);
    } catch {
      return false;
    }
  }

  // ── 내 방송 판정 ─────────────────────────────────────────────────────────
  async function fetchMyId() {
    if (state.myId) return state.myId;
    try {
      const res = await fetch("https://comm-api.game.naver.com/nng_main/v1/user/getUserStatus", {
        credentials: "include",
      });
      const id = String((await res.json())?.content?.userIdHash || "").toLowerCase();
      if (/^[0-9a-f]{32}$/.test(id)) state.myId = id;
    } catch {}
    return state.myId;
  }

  async function refreshOwnership() {
    const match = location.pathname.match(LIVE_PATH_RE);
    state.channelId = match ? match[1].toLowerCase() : "";
    const myId = await fetchMyId();
    // 이 방송에서 채팅 투표를 쓸 수 있는지(기능을 꺼 두었어도). content.js 가 이 표시가 있을 때만 채팅 더보기 메뉴에
    // '채팅 투표' 줄을 넣는다 — 내 방송 판단을 한 곳(여기)에만 둔다.
    const eligible = Boolean(state.channelId && myId && myId === state.channelId);
    document.documentElement.toggleAttribute("data-cheese-chat-poll-eligible", eligible);
    const own = Boolean(state.enabled && eligible);
    if (own !== state.own) {
      state.own = own;
      if (!own && state.poll) stopPoll(); // 다른 방송으로 옮기면 진행 중인 투표는 끝낸다
    }
    render();
  }

  // ── 채팅 받기 ───────────────────────────────────────────────────────────
  function setFeed(on) {
    window.postMessage({ source: "cheese-chat-poll", type: "feed", on }, location.origin);
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.data?.source !== "cheese-chat-poll-main" || event.data.type !== "chats") return;
    if (!state.own || !state.poll) return;
    if (ENGINE.applyChats(state.poll, event.data.items)) scheduleBroadcast();
  });

  // ── 진행 ────────────────────────────────────────────────────────────────
  function armEndTimer() {
    clearTimeout(state.endTimer);
    state.endTimer = 0;
    const poll = state.poll;
    if (!poll || poll.status !== "running" || !poll.endsAt) return;
    state.endTimer = setTimeout(() => {
      if (state.poll === poll && ENGINE.endPoll(poll)) {
        setFeed(false);
        broadcast();
        render();
      }
    }, Math.max(0, poll.endsAt - Date.now()) + 50);
  }

  function startPoll(def) {
    const normalized = ENGINE.normalizeDefinition(def);
    const error = ENGINE.definitionError(normalized);
    if (error) return { ok: false, error };
    removeClosePrompt();
    state.poll = ENGINE.createPoll(normalized);
    state.collapsed = false;
    setFeed(true);
    armEndTimer();
    broadcast();
    render();
    return { ok: true };
  }

  function stopPoll() {
    if (state.poll && ENGINE.endPoll(state.poll)) {
      setFeed(false);
      clearTimeout(state.endTimer);
      broadcast();
      render();
    }
  }

  function clearPoll() {
    stopPoll();
    state.poll = null;
    broadcast();
    render();
  }

  // ── 창으로 상태 보내기 ─────────────────────────────────────────────────
  function payload() {
    return {
      allowed: state.own,
      enabled: state.enabled,
      // 창이 치지직 라이트·다크를 따라가게.
      theme: document.documentElement.classList.contains("theme_dark") ? "dark" : "light",
      channelId: state.channelId,
      snapshot: ENGINE.snapshot(state.poll),
    };
  }

  function broadcast() {
    clearTimeout(state.broadcastTimer);
    state.broadcastTimer = 0;
    state.broadcastAt = Date.now();
    if (!alive()) return;
    try {
      chrome.runtime.sendMessage({ type: "chatPoll:state", ...payload() }).catch(() => {});
    } catch {}
  }

  // 표가 몰려도 0.3초에 한 번만 보낸다.
  function scheduleBroadcast() {
    if (state.broadcastTimer) return;
    const wait = Math.max(0, BROADCAST_GAP_MS - (Date.now() - state.broadcastAt));
    state.broadcastTimer = setTimeout(() => {
      broadcast();
      render();
    }, wait);
  }

  function openWindow(view) {
    if (!alive()) return;
    try {
      chrome.runtime.sendMessage({ type: "chatPoll:open", view }).catch(() => {});
    } catch {}
  }

  // ── 조작 창을 닫으면 ───────────────────────────────────────────────────
  // 조작 창은 열려 있는 동안 이 탭과 연결(port)을 유지한다. 끊기면(창을 닫음) 잠깐 기다려 새로고침처럼 바로 다시
  // 붙는 경우를 거른다. 투표가 진행 중이면 그대로 둔다(집계는 이 탭에서 계속되고, 방송 중 실수로 닫아 OBS 창이
  // 사라지면 안 된다). 끝났거나 투표가 없고 OBS 창·채팅창 카드가 남아 있으면 묻거나(기본) 모두 닫는다.
  const controlPorts = new Set();
  let controlClosedTimer = 0;

  // 조작 창의 '창 닫기' 버튼은 창 안에서 이미 물었다 → 그 직후 끊김에는 다시 묻지 않는다.
  let skipClosePromptUntil = 0;

  async function onControlClosed() {
    if (controlPorts.size || !state.own) return;
    if (Date.now() < skipClosePromptUntil) return;
    if (state.poll && ENGINE.isOpen(state.poll)) return;
    let obsOpen = false;
    try {
      obsOpen = (await chrome.runtime.sendMessage({ type: "chatPoll:obsOpen" }))?.open === true;
    } catch {}
    const cardOpen = Boolean(state.poll && state.cardShow);
    if ((!obsOpen && !cardOpen) || controlPorts.size) return;
    let mode = "ask";
    try {
      mode = (await chrome.storage.local.get(CLOSE_MODE_KEY))?.[CLOSE_MODE_KEY] === "close" ? "close" : "ask";
    } catch {}
    if (mode === "close") closeAll();
    else showClosePrompt({ obsOpen, cardOpen });
  }

  function closeAll() {
    removeClosePrompt();
    try {
      chrome.runtime.sendMessage({ type: "chatPoll:closeObs" }).catch(() => {});
    } catch {}
    clearPoll();
  }

  function removeClosePrompt() {
    document.querySelector(`.${PROMPT_CLASS}`)?.remove();
  }

  function showClosePrompt({ obsOpen, cardOpen }) {
    const aside = chatAside();
    if (!aside) return;
    removeClosePrompt();
    const what = obsOpen && cardOpen ? "OBS 결과 창과 채팅창 카드를" : obsOpen ? "OBS 결과 창을" : "채팅창 카드를";
    const box = el("section", PROMPT_CLASS);
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "채팅 투표 창 닫기");
    box.append(el("strong", "", "채팅 투표 조작 창을 닫았습니다."), el("p", "", `${what} 함께 닫을까요?`));
    const actions = el("div", "cheese-chat-poll-prompt-actions");
    for (const [choice, label] of [["all", "모두 닫기"], ["keep", "그대로 두기"], ["always", "다음부터 묻지 않고 모두 닫기"]]) {
      const button = el("button", `cheese-chat-poll-mini${choice === "all" ? " is-primary" : ""}`, label);
      button.type = "button";
      button.dataset.closeChoice = choice;
      actions.append(button);
    }
    box.append(actions);
    box.addEventListener("click", (event) => {
      const choice = event.target.closest?.("[data-close-choice]")?.dataset.closeChoice;
      if (!choice) return;
      event.preventDefault();
      if (choice === "keep") {
        removeClosePrompt();
        return;
      }
      if (choice === "always") {
        try {
          void chrome.storage.local.set({ [CLOSE_MODE_KEY]: "close" });
        } catch {}
      }
      closeAll();
    });
    aside.classList.add(HOST_CLASS);
    aside.append(box);
    const list = chatListElement(aside);
    const host = aside.getBoundingClientRect();
    const anchor = list ? belowFloatingTop(list, box) : headerBox(aside)?.bottom ?? host.top;
    box.style.top = `${Math.max(0, Math.round(anchor - host.top)) + 6}px`;
    box.querySelector("[data-close-choice='all']")?.focus({ preventScroll: true });
  }

  if (alive()) {
    chrome.runtime.onConnect.addListener((port) => {
      if (port.name !== "chatPollControl") return;
      controlPorts.add(port);
      clearTimeout(controlClosedTimer);
      removeClosePrompt(); // 조작 창을 다시 열면 묻던 것을 걷는다
      port.onDisconnect.addListener(() => {
        controlPorts.delete(port);
        clearTimeout(controlClosedTimer);
        controlClosedTimer = setTimeout(() => void onControlClosed(), 800);
      });
    });
  }

  if (alive()) {
    chrome.runtime.onMessage.addListener((message, _sender, respond) => {
      if (message?.type === "chatPoll:get") {
        respond(payload());
        return;
      }
      if (message?.type !== "chatPoll:cmd") return;
      if (!state.own) {
        respond({ ok: false, error: "내 방송 화면에서만 쓸 수 있습니다." });
        return;
      }
      let result = { ok: true };
      if (message.cmd === "start") result = startPoll(message.def);
      else if (message.cmd === "stop") stopPoll();
      else if (message.cmd === "extend") {
        if (state.poll && ENGINE.extendPoll(state.poll, message.seconds)) {
          armEndTimer();
          broadcast();
          render();
        }
      } else if (message.cmd === "clear") clearPoll();
      else if (message.cmd === "closeAll") closeAll();
      else if (message.cmd === "skipClosePrompt") skipClosePromptUntil = Date.now() + 5000;
      respond({ ...result, ...payload() });
    });
  }

  // ── 채팅창 버튼·상태 카드 ───────────────────────────────────────────────
  function chatAside() {
    return document.querySelector("aside#aside-chatting");
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // 머리줄 상자: 제목(h2)에서 위로 올라가되, 채팅 목록을 품은 상자 바로 아래에서 멈춘다.
  // ⚠ 예전에는 aside 안 버튼·링크를 다 훑었다. 위로 밀려 올라가 잘린 채팅 줄(닉네임 버튼 등)도 위치상 머리줄
  //   높이에 걸쳐 잡혀, 채팅이 올라올 때마다 카드·버튼이 움직였고(실기기) 매번 수백 개의 위치를 쟀다.
  function headerElement(aside, heading) {
    let node = heading;
    while (
      node.parentElement &&
      node.parentElement !== aside &&
      !node.parentElement.querySelector('[class*="_list_bottom_"]')
    ) {
      node = node.parentElement;
    }
    return node;
  }

  // 채팅 목록 상자(목록 맨 아래 표식에서 올라가 제목을 품은 줄 바로 아래). 채팅이 흘러도 위치가 그대로다.
  function chatListElement(aside) {
    const bottom = aside.querySelector('[class*="_list_bottom_"]');
    if (!bottom) return null;
    let list = bottom;
    while (list.parentElement && list.parentElement !== aside && !list.parentElement.querySelector("h2")) {
      list = list.parentElement;
    }
    return list.parentElement ? list : null;
  }

  function headerBox(aside) {
    const heading = aside.querySelector("h2");
    if (!heading) return null;
    const range = document.createRange();
    range.selectNodeContents(heading);
    const text = range.getBoundingClientRect();
    if (!text.width) return null;
    const header = headerElement(aside, heading);
    const others = [...header.querySelectorAll("button, [role='button'], a[href]")]
      .filter((node) => !node.closest(`.${BUTTON_CLASS}, .${CARD_CLASS}`))
      .map((node) => node.getBoundingClientRect())
      .filter((rect) => rect.width && rect.height && rect.bottom > text.top - 6 && rect.top < text.bottom + 6);
    return { text, others, bottom: header.getBoundingClientRect().bottom };
  }

  // 제목 오른쪽 → 왼쪽 순으로 넣어 본다. 글자 버튼이 안 들어가면 아이콘만 있는 작은 버튼으로 다시 넣어 보고,
  // 그래도 안 되면 그때만 제목 아래로 내린다. ⚠ 예전에는 채팅창을 좁히면 바로 제목 아래로 내려갔다(실기기).
  function placeButton(aside, button) {
    const box = headerBox(aside);
    if (!box) return;
    const host = aside.getBoundingClientRect();
    const fit = () => {
      const width = button.offsetWidth || 56;
      const height = button.offsetHeight || 22;
      const overlaps = (left) =>
        left < 4 ||
        left + width > host.width - 4 ||
        box.others.some((rect) => {
          const l = rect.left - host.left;
          return left < l + rect.width + 4 && left + width > l - 4;
        });
      const top = box.text.top - host.top + (box.text.height - height) / 2;
      for (const left of [box.text.right - host.left + 8, box.text.left - host.left - 8 - width]) {
        if (!overlaps(left)) return { left, top, width };
      }
      return null;
    };
    button.classList.remove(BUTTON_COMPACT_CLASS);
    let spot = fit();
    if (!spot) {
      button.classList.add(BUTTON_COMPACT_CLASS);
      spot = fit();
    }
    let left = spot?.left;
    let top = spot?.top;
    if (!spot) {
      const width = button.offsetWidth || 22;
      left = box.text.left - host.left + (box.text.width - width) / 2;
      top = box.bottom - host.top + 4;
    }
    const nextLeft = `${Math.round(left)}px`;
    const nextTop = `${Math.round(top)}px`;
    if (button.style.left !== nextLeft) button.style.left = nextLeft;
    if (button.style.top !== nextTop) button.style.top = nextTop;
  }

  function ensureButton(aside) {
    const heading = aside?.querySelector("h2");
    const existing = document.querySelector(`.${BUTTON_CLASS}`);
    if (!state.own || !heading) {
      existing?.remove();
      return;
    }
    aside.classList.add(HOST_CLASS);
    if (existing && existing.parentElement === aside) {
      placeButton(aside, existing);
      return;
    }
    existing?.remove();
    const button = el("button", BUTTON_CLASS);
    button.type = "button";
    button.setAttribute("aria-label", "채팅 투표");
    // 말풍선은 직접 그린다(chatPoll.css ::after, 기본 title 말풍선 대신).
    button.dataset.cheeseTip = "채팅 투표 조작 창 열기";
    button.innerHTML =
      '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 20V11M12 20V4M19 20v-6"/></svg><span>투표</span>';
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      openWindow("control");
    });
    aside.append(button);
    placeButton(aside, button);
  }

  // 카드는 투표마다(항목 수가 같으면) 한 번 만들고, 그 뒤로는 글자·막대 폭만 바꾼다(막대가 부드럽게 움직이고,
  // 매번 새 요소를 만들지 않는다).
  function buildCard(card, snap) {
    card.dataset.pollId = snap.id;
    card.dataset.optionCount = String(snap.options.length);
    const head = el("div", "cheese-chat-poll-card-head");
    head.append(el("span", "cheese-chat-poll-dot"), el("strong", ""), el("span", "cheese-chat-poll-time"));
    for (const action of ["toggle", "control", "obs", "end"]) {
      const button = el("button", "cheese-chat-poll-mini");
      button.type = "button";
      button.dataset.pollAction = action;
      head.append(button);
    }
    const body = el("div", "cheese-chat-poll-card-body");
    snap.options.forEach((option, index) => {
      const row = el("div", "cheese-chat-poll-opt");
      row.style.setProperty("--poll-color", ENGINE.optionColor(index));
      const track = el("span", "cheese-chat-poll-track");
      track.append(el("span", "cheese-chat-poll-fill"));
      row.append(el("span", "cheese-chat-poll-key"), el("span", "cheese-chat-poll-label"), el("span", "cheese-chat-poll-num"), track);
      body.append(row);
    });
    const meta = el("div", "cheese-chat-poll-meta");
    meta.append(el("span"), el("span"));
    body.append(meta);
    card.replaceChildren(head, body);
  }

  const setText = (node, text) => {
    if (node && node.textContent !== text) node.textContent = text;
  };

  // 채팅 줄이 들어 있는 스크롤 상자(목록 맨 아래 표식에서 가장 가까운, 세로로 스크롤되는 조상).
  function chatScroller(list) {
    const marker = list.querySelector('[class*="_list_bottom_"]');
    for (let node = marker?.parentElement; node && node !== list.parentElement; node = node.parentElement) {
      const overflow = getComputedStyle(node).overflowY;
      if (overflow === "auto" || overflow === "scroll") return node;
    }
    return null;
  }

  // 채팅 목록 위쪽에 떠 있는 치지직 요소(고정 메시지·진행 중 미션 등) 아래 끝. 그 아래에 카드를 둔다.
  // ⚠ 목록 위쪽에 띄우기만 하면 이런 요소에 카드 머리가 가려졌다(실기기). 클래스 이름에 기대지 않으려고 목록 위쪽
  //   가운데 지점에 실제로 겹쳐 있는 요소를 본다. 채팅 줄은 가상 스크롤이라 위치 지정일 수 있어 그 기준으로는
  //   못 가른다 → '채팅 줄이 든 스크롤 상자 밖에서 목록 위에 겹친 것'을 떠 있는 것으로 본다. 겹친 것이 여럿이면
  //   차례로 더 아래를 본다.
  function belowFloatingTop(list, card) {
    const rect = list.getBoundingClientRect();
    const scroller = chatScroller(list);
    if (!scroller) return rect.top;
    const x = rect.left + rect.width / 2;
    let y = rect.top;
    for (let step = 0; step < 4; step += 1) {
      const probe = y + 4;
      if (probe >= rect.bottom - 40) break;
      const hit = document
        .elementsFromPoint(x, probe)
        .find((node) => !card.contains(node) && !node.closest(`.${BUTTON_CLASS}`));
      if (!hit || scroller.contains(hit) || hit.contains(scroller)) break;
      // 스크롤 상자를 품지 않는 가장 바깥 조상 = 떠 있는 요소 덩어리(접기 버튼·본문을 함께 품은 상자).
      let root = hit;
      while (root.parentElement && !root.parentElement.contains(scroller) && root.parentElement !== document.body) {
        root = root.parentElement;
      }
      const bottom = root.getBoundingClientRect().bottom;
      if (!bottom || bottom <= y + 1) break;
      y = bottom;
    }
    return y;
  }

  function updateCard(card, snap) {
    const timer = ENGINE.timerState(snap);
    card.classList.toggle("is-ended", !timer.running);
    card.classList.toggle("is-collapsed", state.collapsed);
    card.querySelector(".cheese-chat-poll-dot").classList.toggle("is-live", timer.running);
    setText(card.querySelector(".cheese-chat-poll-card-head strong"), snap.title);
    const time = card.querySelector(".cheese-chat-poll-time");
    setText(time, timer.text);
    time.dataset.tone = timer.tone;
    time.classList.toggle("is-shake", timer.shake);
    const labels = { toggle: state.collapsed ? "펼치기" : "접기", control: "조작", obs: "OBS", end: timer.running ? "종료" : "닫기" };
    for (const button of card.querySelectorAll("[data-poll-action]")) {
      setText(button, labels[button.dataset.pollAction]);
      button.classList.toggle("is-stop", button.dataset.pollAction === "end" && timer.running);
    }
    card.querySelector(".cheese-chat-poll-card-body").hidden = state.collapsed;
    const lead = Math.max(0, ...snap.options.map((option) => option.votes));
    const rows = card.querySelectorAll(".cheese-chat-poll-opt");
    // 결과 가리기(조작 창 '보기 설정'): 막대 틀만 남기고 채우지 않으며 수치는 ?.
    const hide = state.hideCard;
    card.classList.toggle("is-hidden-results", hide);
    snap.options.forEach((option, index) => {
      const row = rows[index];
      row.classList.toggle("is-lead", !hide && Boolean(option.votes) && option.votes === lead);
      setText(row.querySelector(".cheese-chat-poll-key"), snap.mode === "keyword" ? option.keyword : String(index + 1));
      setText(row.querySelector(".cheese-chat-poll-label"), option.label);
      setText(row.querySelector(".cheese-chat-poll-num"), hide ? "?명 · ?%" : `${option.votes}표 · ${option.percent}%`);
      const width = `${hide ? 0 : option.percent}%`;
      const fill = row.querySelector(".cheese-chat-poll-fill");
      if (fill.style.width !== width) fill.style.width = width;
    });
    const meta = card.querySelector(".cheese-chat-poll-meta").children;
    setText(meta[0], `참여 ${snap.total}명`);
    setText(meta[1], `${ENGINE.howToVote(state.poll.def)}${state.poll.def.match === "contains" ? " 포함" : ""} · 마지막 표로`);
  }

  function renderCard(aside) {
    let card = document.querySelector(`.${CARD_CLASS}`);
    const snap = state.own && state.cardShow ? ENGINE.snapshot(state.poll) : null;
    if (!snap || !aside) {
      card?.remove();
      if (!state.own) aside?.classList.remove(HOST_CLASS);
      return;
    }
    aside.classList.add(HOST_CLASS);
    if (!card || card.parentElement !== aside) {
      card?.remove();
      card = el("section", CARD_CLASS);
      card.setAttribute("aria-label", "채팅 투표 진행 상황");
      card.addEventListener("click", (event) => {
        const action = event.target.closest?.("[data-poll-action]")?.dataset.pollAction;
        if (!action) return;
        event.preventDefault();
        if (action === "control") openWindow("control");
        else if (action === "obs") openWindow("obs");
        else if (action === "end") {
          if (state.poll && ENGINE.isOpen(state.poll)) stopPoll();
          else clearPoll();
        } else if (action === "toggle") {
          state.collapsed = !state.collapsed;
          render();
        }
      });
      aside.append(card);
    }
    if (card.dataset.pollId !== snap.id || card.dataset.optionCount !== String(snap.options.length)) buildCard(card, snap);
    // 채팅 목록 상자의 위쪽 끝에 띄운다(채팅 목록 흐름에 끼우지 않아 배지 채팅·이전 채팅 패널과 자리를 다투지 않고,
    // 채팅이 흘러도 움직이지 않는다). 목록을 못 찾으면 머리줄 아래.
    const host = aside.getBoundingClientRect();
    const list = chatListElement(aside);
    const anchor = list ? belowFloatingTop(list, card) : headerBox(aside)?.bottom ?? host.top;
    const top = `${Math.max(0, Math.round(anchor - host.top)) + 6}px`;
    if (card.style.top !== top) card.style.top = top;
    updateCard(card, snap);
  }

  function render() {
    const aside = chatAside();
    ensureButton(aside);
    renderCard(aside);
  }

  // ── 시작·주소 바뀜·기능 켜고 끄기 ─────────────────────────────────────
  async function loadEnabled() {
    if (!alive()) return;
    try {
      const data = await chrome.storage.local.get([FEATURE_HIDDEN_KEY, CARD_SHOW_KEY, HIDE_CARD_KEY]);
      state.enabled = data?.[FEATURE_HIDDEN_KEY]?.[FEATURE] === true;
      state.cardShow = data?.[CARD_SHOW_KEY] !== false;
      // 채팅창 카드는 기본으로 결과를 가린다(저장값이 false 일 때만 보인다).
      state.hideCard = data?.[HIDE_CARD_KEY] !== false;
    } catch {
      state.enabled = false;
    }
    await refreshOwnership();
  }

  if (alive()) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes[FEATURE_HIDDEN_KEY]) void loadEnabled();
      if (changes[CARD_SHOW_KEY] || changes[HIDE_CARD_KEY]) {
        if (changes[CARD_SHOW_KEY]) state.cardShow = changes[CARD_SHOW_KEY].newValue !== false;
        if (changes[HIDE_CARD_KEY]) state.hideCard = changes[HIDE_CARD_KEY].newValue !== false;
        render();
      }
    });
  }

  // 1초마다: 주소가 바뀌었는지(치지직은 페이지를 다시 읽지 않고 옮긴다), 버튼이 사라졌는지(다시 그려짐),
  // 진행 중이면 남은 시간.
  setInterval(() => {
    if (!alive()) return;
    if (state.checkedPath !== location.pathname) {
      state.checkedPath = location.pathname;
      void refreshOwnership();
      return;
    }
    if (state.own) render();
  }, 1000);

  // 치지직 라이트·다크를 바꾸면 창이 바로 따라가게 알린다. ⚠ 예전에는 상태를 보낼 때만 테마가 실려 가,
  //   표가 들어오기 전까지 창이 예전 테마로 남았다(실기기). html 의 class 만 본다(자주 바뀌지 않는다).
  let sentTheme = "";
  new MutationObserver(() => {
    const theme = document.documentElement.classList.contains("theme_dark") ? "dark" : "light";
    if (theme === sentTheme) return;
    sentTheme = theme;
    if (state.own) broadcast();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

  globalThis.__cheeseChatPoll = { state, startPoll, stopPoll, clearPoll, render };
  void loadEnabled();
})();

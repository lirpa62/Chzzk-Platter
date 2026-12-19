// 치즈 플래터 - 채팅 투표·추첨(스트리머 본인 방송 전용, ISOLATED)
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
  const RAFFLE = globalThis.CheeseChatRaffleEngine;
  const TALK = globalThis.CheeseChatTalkEngine;
  const WHEEL = globalThis.CheeseChatWheelEngine;
  const LADDER = globalThis.CheeseChatLadderEngine;
  const TIMER = globalThis.CheeseChatTimerEngine;
  if (!ENGINE || !RAFFLE) return;
  const FEATURE_HIDDEN_KEY = "cheeseFeatureHidden";
  const FEATURE = "chatPoll";
  const LIVE_PATH_RE = /^\/live\/([0-9a-f]{32})(?:\/chat)?\/?$/i;
  const HOST_CLASS = "cheese-chat-poll-host";
  const BUTTON_CLASS = "cheese-chat-poll-button";
  // '도구' 버튼 말풍선 기본 글자. 한 줄이면 너무 길어 괄호(도구 목록)는 다음 줄로 내린다(CSS white-space: pre).
  const BUTTON_TIP = "방송 편의 도구 리모컨 열기\n(투표·추첨·대화·TTS·룰렛·사다리·타이머)";
  const BUTTON_COMPACT_CLASS = "is-compact";
  const BROADCAST_GAP_MS = 300;
  // 조작 창을 닫았을 때(투표가 끝났거나 없을 때) OBS 결과 창: ask(묻기, 기본) | close(묻지 않고 모두 닫기).
  // (채팅창 위 진행 카드는 뺐다 — 진행 상황은 리모컨·OBS 창에서 본다.)
  const CLOSE_MODE_KEY = "cheeseChatPollCloseMode";
  const PROMPT_CLASS = "cheese-chat-poll-prompt";
  // 묻는 카드 제목 아이콘(lucide message-circle-warning)
  const PROMPT_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/><path d="M12 8v4"/><path d="M12 16h.01"/></svg>';
  // 대화 중에 대화 OBS 창을 닫았을 때: ask(채팅창 위에서 대화도 끝낼지 묻기, 기본) | end(묻지 않고 대화 끝내기).
  const TALK_OBS_CLOSE_MODE_KEY = "cheeseChatTalkObsCloseMode";
  // 대화 시작 안내 '다시 보지 않기'(확인 기록이라 설정 내보내기에 넣지 않는다). 리모컨과 같은 키.
  const TALK_NOTICE_HIDDEN_KEY = "cheeseChatTalkNoticeHidden";
  // 봇 목록(방장·매니저 채팅·채팅 하이라이트·배지 채팅이 같이 쓰는 목록). 추첨 대상에서 봇을 뺄 때 쓴다.
  const BOTS_KEY = "cheeseVodRoleChatBots";
  // OBS 추첨 연출(한 명·다시 뽑기 포함): slot | instant. 자동 다시 뽑기를 언제부터 셀지(카드가 다 뜬 뒤) 정하는 데 쓴다.
  const REVEAL_KEY = "cheeseChatRaffleReveal";
  // 룰렛 후원 연동 설정(리모컨이 저장한다, 설정 백업에 들어감). 켜기·쌓인 넓이·센 후원 id·남은 리롤은 이 탭의 sessionStorage
  // (새로고침은 넘기고 탭을 닫으면 사라진다). 들어온 후원 기록(닉네임·메시지)은 메모리에만 둔다.
  // 룰렛 후원 연동(후원 모집·넓이 더하기·리롤·등록·빼기)은 꺼 둔다(다듬는 중). 끄면 켜기 명령을 거절하고
  // 새로고침 전 후원 상태도 되살리지 않아, 채팅 후원을 받지 않는다(feed 의 donations 가 늘 false).
  // 리모컨 chatPollPage.js 의 같은 이름 값과 함께 바꾼다.
  const WHEEL_DONATION_ENABLED = false;
  const WHEEL_DONATION_KEY = "cheeseChatWheelDonation";
  const WHEEL_DONATION_SESSION_KEY = "cheesePlatterWheelDonationSession";
  // 후원 금액 숨김이 바뀌었는지 켜 둔 동안 이만큼마다 다시 본다(금액 0 후원이 오면 바로).
  const DONATION_SETTING_RECHECK_MS = 60 * 1000;

  // 타이머 진행 상태(방식·정한 시간·시작 시각·쌓인 시간·구간 기록). 새로고침해도 이어 세게 이 탭의 sessionStorage 에 둔다.
  const TIMER_SESSION_KEY = "cheesePlatterChatTimer";

  const PREVIOUS_KEY = "cheesePlatterRafflePreviousWinners";
  const PREVIOUS_MAX = 1000;

  const state = {
    // 지난 투표·추첨(이 탭을 연 동안만, 종류마다 10개): [{ id, title, at, summary, snap }]. 새로 만들거나 닫을 때 넣는다.
    history: { poll: [], raffle: [] },
    // OBS 에 다시 띄운 지난 것 id(빈 값 = 지금 것)
    obsShow: { poll: "", raffle: "" },
    enabled: false,
    myId: "",
    channelId: "",
    own: false,
    poll: null,
    endTimer: 0,
    raffle: null,
    raffleEndTimer: 0,
    // 대화(1:1·1:N): 최근 채팅한 사람과 대화 상대. 리모컨이 열려 있거나 상대가 있을 때만 채팅을 받는다.
    talk: TALK.createTalk(),
    talkBroadcastTimer: 0,
    // 항목 룰렛: 리모컨이 적은 항목(리모컨이 저장한다)과 돌린 결과·결과 기록. 채팅은 받지 않는다.
    wheel: WHEEL.createWheel(),
    // 사다리·공개 시각은 이 탭 메모리에만 둔다. 채팅은 받지 않는다.
    ladder: LADDER.createLadder(),
    // 타이머: 시간은 시작 시각 기준으로 창마다 계산한다(이 탭은 상태가 바뀔 때만 보낸다).
    timer: loadTimer(),
    timerEndTimer: 0,
    // 지난 룰렛('새 룰렛'으로 넘긴 것): 제목·항목과 넓이·결과·들어온 후원·후원 설정. 이 탭 메모리에만(탭을 닫으면 사라진다).
    wheelArchive: [],
    // 이전 추첨 당첨자(uid). '이전 추첨 당첨자 제외'에 쓴다. 이 탭의 sessionStorage 에만 둔다(새로고침은 넘기고,
    // 탭을 닫거나 브라우저를 끄면 사라진다). 사람 해시만 둔다.
    previous: loadPrevious(),
    // OBS 창이 보일 것: 마지막에 시작한 쪽(poll | raffle).
    active: "poll",
    bots: null, // 봇 이름(띄어쓰기 없앤 소문자) 집합. null 이면 기본 목록
    revealMode: "slot",
    revealBusyUntil: 0, // OBS 가 앞 뽑기를 보여 주는 중이면 그 끝 시각(다음 뽑기는 그 뒤에 이어 보인다)
    redrawTimer: 0,
    broadcastTimer: 0,
    broadcastAt: 0,
    checkedPath: "",
  };

  function loadTimer() {
    if (!TIMER) return null;
    try {
      const raw = JSON.parse(sessionStorage.getItem(TIMER_SESSION_KEY) || "null");
      return raw ? TIMER.normalizeTimer(raw) : TIMER.createTimer();
    } catch {
      return TIMER.createTimer();
    }
  }

  function loadPrevious() {
    try {
      const list = JSON.parse(sessionStorage.getItem(PREVIOUS_KEY) || "[]");
      return new Set(Array.isArray(list) ? list.filter((uid) => typeof uid === "string").slice(-PREVIOUS_MAX) : []);
    } catch {
      return new Set();
    }
  }

  // 끝낸 추첨의 당첨자를 '이전 추첨 당첨자'로 넘긴다(새 추첨을 시작하거나 추첨을 닫을 때).
  function rememberWinners(raffle) {
    const uids = RAFFLE.winnerIds(raffle);
    if (!uids.length) return;
    for (const uid of uids) {
      state.previous.delete(uid);
      state.previous.add(uid);
    }
    try {
      sessionStorage.setItem(PREVIOUS_KEY, JSON.stringify([...state.previous].slice(-PREVIOUS_MAX)));
    } catch {}
  }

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

  // 스트리머 채널 이름(대화 OBS 창 제목). 채널마다 한 번 읽는다(실패하면 비워 두고 창은 '단톡방').
  async function fetchChannelName(channelId) {
    state.channelNameOf = channelId;
    state.channelName = "";
    try {
      const res = await fetch(`https://api.chzzk.naver.com/service/v1/channels/${encodeURIComponent(channelId)}`, { credentials: "include" });
      const name = String((await res.json())?.content?.channelName || "").trim().slice(0, 40);
      if (state.channelNameOf !== channelId) return;
      state.channelName = name;
      if (name) broadcast();
    } catch {}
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
    if (own && state.channelNameOf !== state.channelId) void fetchChannelName(state.channelId);
    if (own !== state.own) {
      state.own = own;
      if (!own && state.poll) stopPoll(); // 다른 방송으로 옮기면 진행 중인 투표는 끝낸다
      if (!own && state.raffle) clearRaffle();
      if (!own) state.talk = TALK.createTalk(); // 다른 방송으로 옮기면 최근 채팅한 사람·대화 상대를 비운다
      // 룰렛 후원 연동: 다른 방송으로 옮기면 끈다(그 방송 후원을 세지 않게). 내 방송이면 새로고침 전 상태를 되살린다.
      if (!own && WHEEL.setDonationOn(state.wheel, false)) saveDonationSession();
      if (own) restoreDonationSession();
      updateFeed();
      postWinners();
      // 채팅 프로필 팝업 '대화하기' 단추를 켜고 끈다(content.js 옵저버).
      try {
        globalThis.CheeseChatProfileSync?.();
      } catch {}
    }
    render();
  }

  // ── 채팅 받기 ───────────────────────────────────────────────────────────
  // 채팅은 투표가 있거나(끝난 뒤에도 투표자 채팅 보기용), 추첨 모집 중이거나, 당첨자 채팅을 모으는 동안,
  // 리모컨이 열려 있거나(대화 탭 '최근 채팅한 사람') 대화 상대가 있는 동안만 받는다.
  let feedOn = false;
  function updateFeed() {
    const on = Boolean(
      state.own &&
        (state.poll ||
          (state.raffle && (RAFFLE.isCollecting(state.raffle) || state.raffle.winners.length)) ||
          controlPorts.size ||
          state.talk.partners.length ||
          state.wheel.donation.on),
    );
    if (on === feedOn) return;
    feedOn = on;
    window.postMessage({ source: "cheese-chat-poll", type: "feed", on }, location.origin);
  }

  // 당첨자 채팅 줄 강조: MAIN(commentBlock.js)이 채팅 줄의 보낸 사람 해시를 보고 표시한다(이름을 읽지 않는다).
  // 강조할 사람은 최근 뽑기 당첨자 + 채팅을 기다리는 당첨자(RAFFLE.highlightIds).
  let sentWinners = "";
  let sentTalkers = "";
  function postWinners() {
    const uids = state.own ? RAFFLE.highlightIds(state.raffle) : [];
    const key = uids.join(",");
    if (key !== sentWinners) {
      sentWinners = key;
      window.postMessage({ source: "cheese-chat-poll", type: "winners", uids }, location.origin);
    }
    // 대화 상대 채팅 줄도 같은 방식으로(다른 색). 대화를 끝내면 표시도 걷는다.
    const talkers = state.own ? TALK.partnerIds(state.talk) : [];
    const talkKey = talkers.join(",");
    if (talkKey !== sentTalkers) {
      sentTalkers = talkKey;
      window.postMessage({ source: "cheese-chat-poll", type: "talkers", uids: talkers }, location.origin);
    }
  }

  function normalizeBotName(name) {
    return String(name || "").replace(/\s+/g, "").trim().toLowerCase();
  }

  function isBot(nick) {
    const key = normalizeBotName(nick);
    if (!key) return false;
    const list = state.bots || new Set((globalThis.CheeseChatRecapStore?.DEFAULT_VOD_ROLE_CHAT_BOTS || []).map(normalizeBotName));
    return list.has(key);
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.data?.source !== "cheese-chat-poll-main" || event.data.type !== "donations") return;
    if (!state.own || !state.wheel.donation.on) return;
    let changed = false;
    for (const item of event.data.items || []) {
      // 금액 0 = 후원 금액 숨김 방송(실측). 설정을 바로 다시 읽어 막는다.
      if (!(Number(item?.amount) > 0)) {
        void recheckDonationSetting(true);
        continue;
      }
      if (WHEEL.applyDonation(state.wheel, item)) changed = true;
    }
    if (changed) {
      saveDonationSession();
      runWheelReroll(false);
      broadcast();
    }
  });

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.data?.source !== "cheese-chat-poll-main" || event.data.type !== "chats") return;
    if (!state.own) return;
    const items = event.data.items;
    let changed = false;
    if (state.poll && ENGINE.applyChats(state.poll, items)) changed = true;
    if (state.raffle && RAFFLE.applyChats(state.raffle, items, { channelId: state.channelId, isBot })) {
      changed = true;
      postWinners(); // 기다리던 당첨자가 채팅하면(최근 뽑기가 아니면) 강조를 끈다
    }
    // 대화: 상대나 스트리머(대화 중)가 채팅하면 바로(0.3초 묶음), 최근 채팅한 사람만 바뀌었으면 1초에 한 번 보낸다(채팅이 많은 방송).
    const talkChatBefore = state.talk.chatSeq;
    if (TALK.applyChats(state.talk, items, { channelId: state.channelId, isBot })) {
      if (state.talk.chatSeq !== talkChatBefore) changed = true;
      else scheduleTalkBroadcast();
    }
    if (changed) scheduleBroadcast();
    // 룰렛 자동 리롤도 채팅이 올 때마다 차례인지 본다(숨은 탭은 타이머가 늦어진다).
    if (state.wheel.donation.nextAt && Date.now() >= state.wheel.donation.nextAt) runWheelReroll();
    // 채팅이 올 때마다(숨은 탭에서도 바로 오는 이벤트) 자동 다시 뽑기 차례인지 본다.
    if (state.raffle?.def.autoRedrawSec) {
      if (changed) armRedrawTimer();
      runAutoRedraws();
    }
  });

  // ── 진행 ────────────────────────────────────────────────────────────────
  function armEndTimer() {
    clearTimeout(state.endTimer);
    state.endTimer = 0;
    const poll = state.poll;
    if (!poll || poll.status !== "running" || !poll.endsAt) return;
    state.endTimer = setTimeout(() => {
      if (state.poll === poll && ENGINE.endPoll(poll)) {
        updateFeed();
        broadcast();
        render();
      }
    }, Math.max(0, poll.endsAt - Date.now()) + 50);
  }

  // ── 지난 투표·추첨 ──────────────────────────────────────────────────────
  // 새로 만들거나 닫을 때 지금 것을 멈춘 모양으로 남긴다(참여가 없던 것은 남기지 않는다). OBS 에 다시 띄울 수 있다.
  const HISTORY_MAX = 10;
  function archive(kind) {
    const snap = kind === "poll" ? ENGINE.snapshot(state.poll) : RAFFLE.snapshot(state.raffle, state.previous);
    if (!snap || !snap.total) return;
    snap.isHistory = true;
    let summary = "";
    if (kind === "poll") {
      // 끝난 모양으로(남은 시간·채팅 카드 없이)
      snap.status = "ended";
      snap.endedAt = snap.endedAt || Date.now();
      snap.spotlight = [];
      const lead = Math.max(...snap.options.map((option) => option.votes));
      const top = snap.options.filter((option) => option.votes === lead && lead > 0).map((option) => option.label);
      summary = `${top.length ? `최다 ${top.join(" · ")} ${Math.round(snap.options.find((option) => option.votes === lead).percent)}%` : "표 없음"} · 참여 ${snap.total}명`;
    } else {
      // 마감·연출 없는 모양으로(슬롯·꽃가루·기다리기가 다시 돌지 않게)
      snap.status = "closed";
      snap.autoRedrawSec = 0;
      snap.seq = { ...(snap.seq || {}), active: false, remaining: 0, dueAt: 0 };
      snap.winners = snap.winners.map((winner) => ({ ...winner, fresh: false, card: false, waitOff: true, pausedAt: 0 }));
      summary = `당첨 ${snap.winners.length}명 · 참여 ${snap.total}명`;
    }
    const list = state.history[kind].filter((item) => item.id !== snap.id);
    list.unshift({ id: snap.id, title: snap.title, at: Date.now(), summary, snap });
    state.history[kind] = list.slice(0, HISTORY_MAX);
  }

  function historyMeta(kind) {
    return state.history[kind].map(({ id, title, at, summary }) => ({ id, title, at, summary }));
  }

  function historySnap(kind) {
    const id = state.obsShow[kind];
    return id ? state.history[kind].find((item) => item.id === id)?.snap || null : null;
  }

  function startPoll(def) {
    const normalized = ENGINE.normalizeDefinition(def);
    const error = ENGINE.definitionError(normalized);
    if (error) return { ok: false, error };
    removeClosePrompt();
    archive("poll");
    state.obsShow.poll = "";
    state.poll = ENGINE.createPoll(normalized);
    state.active = "poll";
    updateFeed();
    armEndTimer();
    broadcast();
    render();
    return { ok: true };
  }

  function stopPoll() {
    if (state.poll && ENGINE.endPoll(state.poll)) {
      updateFeed();
      clearTimeout(state.endTimer);
      broadcast();
      render();
    }
  }

  function clearPoll() {
    stopPoll();
    archive("poll");
    state.poll = null;
    if (state.raffle) state.active = "raffle";
    broadcast();
    render();
  }

  // ── 추첨 ────────────────────────────────────────────────────────────────
  function armRaffleTimer() {
    clearTimeout(state.raffleEndTimer);
    state.raffleEndTimer = 0;
    const raffle = state.raffle;
    if (!raffle || raffle.status !== "open" || !raffle.endsAt) return;
    state.raffleEndTimer = setTimeout(() => {
      if (state.raffle === raffle && RAFFLE.closeRaffle(raffle)) afterRaffleChange();
    }, Math.max(0, raffle.endsAt - Date.now()) + 50);
  }

  function afterRaffleChange() {
    updateFeed();
    postWinners();
    armRedrawTimer();
    broadcast();
    render();
  }

  // 다음 자동 다시 뽑기 시각에 맞춰 타이머를 건다. ⚠ 숨은 탭의 1초 반복은 브라우저가 1분에 한 번으로 늦춰,
  //   기다리는 시간이 끝나고도 한참(최대 1분) 더 기다렸다. 채팅이 올 때·조작 창이 0초를 알릴 때도 바로 확인한다.
  function armRedrawTimer() {
    clearTimeout(state.redrawTimer);
    state.redrawTimer = 0;
    // 자동 다시 뽑기 시각과 한 명씩 뽑기(자동)의 다음 한 명 시각 중 이른 쪽.
    const times = [RAFFLE.nextRedrawAt(state.raffle), RAFFLE.seqDueAt(state.raffle)].filter(Boolean);
    if (!times.length) return;
    state.redrawTimer = setTimeout(() => runAutoRedraws(), Math.max(0, Math.min(...times) - Date.now()) + 50);
  }

  function startRaffle(def) {
    const normalized = RAFFLE.normalizeDefinition(def);
    const error = RAFFLE.definitionError(normalized);
    if (error) return { ok: false, error };
    removeClosePrompt();
    rememberWinners(state.raffle);
    archive("raffle");
    state.obsShow.raffle = "";
    state.raffle = RAFFLE.createRaffle(normalized);
    state.active = "raffle";
    armRaffleTimer();
    afterRaffleChange();
    return { ok: true };
  }

  function closeRaffleNow() {
    if (state.raffle && RAFFLE.closeRaffle(state.raffle)) {
      clearTimeout(state.raffleEndTimer);
      afterRaffleChange();
    }
  }

  // 이번 뽑기를 OBS 가 다 보여 주는 시각. 앞 뽑기 연출이 아직이면 그 뒤에 쉬었다가 이어지는 것까지 센다
  // (OBS 창 chatPollPage.js 의 줄 세우기와 같은 규칙). 자동 다시 뽑기는 이 시각부터 센다.
  function revealAtFor(count) {
    const now = Date.now();
    const duration = RAFFLE.revealDuration(count, state.revealMode === "instant");
    if (!duration) return Math.max(now, state.revealBusyUntil);
    const start = state.revealBusyUntil > now ? state.revealBusyUntil + RAFFLE.REVEAL_TIMING.gap : now;
    state.revealBusyUntil = start + duration;
    return state.revealBusyUntil;
  }

  function drawRaffle(count) {
    if (!state.raffle) return { ok: false, error: "추첨이 없습니다." };
    const want = Math.min(RAFFLE.clampWinners(count), RAFFLE.eligibleIds(state.raffle, state.previous).length);
    // 한 명씩 확인하며 뽑기면 한 명만 뽑고 나머지는 확정될 때마다 하나씩.
    const first = RAFFLE.seqActive(state.raffle) && want > 1 ? 1 : want;
    const picked = want ? RAFFLE.drawStart(state.raffle, want, state.previous, Date.now(), undefined, revealAtFor(first)) : [];
    // 모집 중이어도 모집은 계속된다(마감 타이머를 그대로 둔다).
    state.active = "raffle";
    afterRaffleChange();
    return picked.length ? { ok: true } : { ok: false, error: "추첨 대상이 없습니다. 추첨 대상 조건을 확인해 주세요." };
  }

  // 한 명씩 뽑기를 끄면(끔, 또는 '채팅 없으면 다시 뽑기'를 끔) 남은 인원을 한 번에 뽑는다.
  function drawSequenceRest() {
    const raffle = state.raffle;
    const rest = RAFFLE.takeSequenceRest(raffle);
    if (!rest) return;
    const want = Math.min(rest, RAFFLE.eligibleIds(raffle, state.previous).length);
    if (want) RAFFLE.draw(raffle, want, state.previous, Date.now(), undefined, revealAtFor(want));
  }

  // 한 명씩 뽑기: 다음 한 명(조작 창 '다음 한 명 뽑기' 또는 자동).
  function drawNextRaffle() {
    if (!state.raffle) return { ok: false, error: "추첨이 없습니다." };
    const picked = RAFFLE.drawNext(state.raffle, state.previous, Date.now(), undefined, revealAtFor(1));
    afterRaffleChange();
    return picked.length ? { ok: true } : { ok: false, error: "더 뽑을 대상이 없습니다." };
  }

  function redrawRaffle(index) {
    if (!state.raffle) return { ok: false, error: "추첨이 없습니다." };
    const picked = RAFFLE.redraw(state.raffle, Number(index), state.previous, Date.now(), undefined, revealAtFor(1));
    afterRaffleChange();
    return picked.length ? { ok: true } : { ok: false, error: "다시 뽑을 대상이 없습니다." };
  }

  function clearRaffle() {
    clearTimeout(state.raffleEndTimer);
    state.revealBusyUntil = 0;
    rememberWinners(state.raffle);
    archive("raffle");
    state.raffle = null;
    if (state.poll) state.active = "poll";
    afterRaffleChange();
  }

  // ── 창으로 상태 보내기 ─────────────────────────────────────────────────
  function payload() {
    return {
      allowed: state.own,
      enabled: state.enabled,
      // 창이 치지직 라이트·다크를 따라가게.
      theme: document.documentElement.classList.contains("theme_dark") ? "dark" : "light",
      channelId: state.channelId,
      channelName: state.channelName || "", // 스트리머 채널 이름(대화 OBS 창 제목 '○○의 단톡방')
      snapshot: ENGINE.snapshot(state.poll),
      raffle: RAFFLE.snapshot(state.raffle, state.previous),
      talk: TALK.snapshot(state.talk),
      wheel: WHEEL.snapshot(state.wheel),
      ladder: LADDER.snapshot(state.ladder),
      timer: TIMER ? TIMER.snapshot(state.timer) : null,
      wheelArchive: state.wheelArchive,
      active: state.active,
      bots: botNames(),
      history: { poll: historyMeta("poll"), raffle: historyMeta("raffle") },
      previousCount: state.previous.size, // 기억해 둔 이전 추첨 당첨자 수(조작 창 '기억 지우기')
      // OBS 에 다시 띄운 지난 것(없으면 null — OBS 는 지금 것을 보인다)
      obsShow: { poll: historySnap("poll"), raffle: historySnap("raffle") },
    };
  }

  function broadcast() {
    clearTimeout(state.broadcastTimer);
    state.broadcastTimer = 0;
    state.broadcastAt = Date.now();
    syncButtonBusy();
    if (!alive()) return;
    try {
      chrome.runtime.sendMessage({ type: "chatPoll:state", ...payload() }).catch(() => {});
    } catch {}
  }

  // 대화 탭 '최근 채팅한 사람'만 바뀌었을 때: 1초에 한 번(다른 변화로 먼저 보내면 그때 같이 실린다).
  function scheduleTalkBroadcast() {
    if (state.talkBroadcastTimer || state.broadcastTimer) return;
    state.talkBroadcastTimer = setTimeout(() => {
      state.talkBroadcastTimer = 0;
      if (Date.now() - state.broadcastAt >= 900) broadcast();
    }, 1000);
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

  function openWindow(view, kind) {
    if (!alive()) return;
    try {
      chrome.runtime.sendMessage({ type: "chatPoll:open", view, kind }).catch(() => {});
    } catch {}
  }

  // ── 조작 창을 닫으면 ───────────────────────────────────────────────────
  // 조작 창은 열려 있는 동안 이 탭과 연결(port)을 유지한다. 끊기면(창을 닫음) 잠깐 기다려 새로고침처럼 바로 다시
  // 붙는 경우를 거른다. 투표가 진행 중이면 그대로 둔다(집계는 이 탭에서 계속되고, 방송 중 실수로 닫아 OBS 창이
  // 사라지면 안 된다). 끝났거나 투표가 없고 OBS 창이 남아 있으면 묻거나(기본) 모두 닫는다.
  const controlPorts = new Set();
  // 가려진 OBS 창(아래 'OBS 창 가려짐 안내'): 묻는 카드 함수들이 위쪽에서도 쓰므로 여기서 만든다.
  const OBS_HIDDEN_KIND_TEXT = { poll: "투표", raffle: "추첨", talk: "대화", wheel: "룰렛", ladder: "사다리", timer: "타이머" };
  const hiddenObs = new Map(); // OBS 창 탭 id → 종류
  let obsHiddenTimer = 0;
  let controlClosedTimer = 0;

  // 조작 창의 '창 닫기' 버튼은 창 안에서 이미 물었다 → 그 직후 끊김에는 다시 묻지 않는다.
  let skipClosePromptUntil = 0;

  // 진행 중인 쪽이 있으면 그쪽은 그대로 두고, 끝난 쪽(투표 | 추첨)만 닫을 대상으로 본다. 둘 다 진행 중이면 "busy".
  function finishedKind() {
    const pollRunning = Boolean(state.poll && ENGINE.isOpen(state.poll));
    const raffleRunning = Boolean(state.raffle && RAFFLE.isCollecting(state.raffle));
    if (pollRunning && raffleRunning) return "busy";
    if (pollRunning) return state.raffle ? "raffle" : "busy";
    if (raffleRunning) return state.poll ? "poll" : "busy";
    return ""; // 둘 다 끝났거나 없음 → 모두 닫기 대상
  }

  async function obsWindowOpen(kind) {
    try {
      return (await chrome.runtime.sendMessage({ type: "chatPoll:obsOpen", kind }))?.open === true;
    } catch {
      return false;
    }
  }

  // 진행 중인 투표·추첨 모집(종류 목록).
  function runningKinds() {
    const kinds = [];
    if (state.poll && ENGINE.isOpen(state.poll)) kinds.push("poll");
    if (state.raffle && RAFFLE.isCollecting(state.raffle)) kinds.push("raffle");
    return kinds;
  }

  // skipRunning: 진행 중 질문에 '계속하기'로 답한 뒤(그다음 끝난 쪽만 닫을지 묻는다).
  async function onControlClosed(skipRunning = false) {
    if (controlPorts.size || !state.own) return;
    if (Date.now() < skipClosePromptUntil) return;
    // 진행 중이면 대화 OBS 창을 닫을 때처럼 채팅창 위에서 마감할지 묻는다(OBS 창이 없어도, '다음부터 바로 닫기'여도 늘 묻는다 —
    // 방송 중 실수로 닫아 투표·추첨이 끝나면 안 된다). ⚠ 예전에는 진행 중이면 묻지 않고 그대로 두어, 모집 중에 리모컨을 닫으면
    // 추첨이 이어지는 것도(당첨자 채팅 강조도 남는 것도) 알기 어려웠다.
    const running = runningKinds();
    if (!skipRunning && running.length) {
      showRunningPrompt(running, { after: (keep) => void onControlClosed(keep) });
      return;
    }
    const finished = finishedKind();
    if (finished === "busy") return;
    const obsOpen = await obsWindowOpen(finished);
    if (!obsOpen || controlPorts.size) return;
    let mode = "ask";
    try {
      mode = (await chrome.storage.local.get(CLOSE_MODE_KEY))?.[CLOSE_MODE_KEY] === "close" ? "close" : "ask";
    } catch {}
    if (mode === "close") {
      if (finished) closeFinished(finished);
      else closeAll();
    } else showClosePrompt({ finished });
  }

  // 끝난 쪽만 닫는다: 그 종류 OBS 창을 닫고, 그 투표·추첨을 정리한다.
  function closeFinished(kind) {
    removeClosePrompt();
    try {
      chrome.runtime.sendMessage({ type: "chatPoll:closeObs", kind }).catch(() => {});
    } catch {}
    if (kind === "poll") clearPoll();
    else if (kind === "raffle") clearRaffle();
  }

  function closeAll() {
    removeClosePrompt();
    try {
      chrome.runtime.sendMessage({ type: "chatPoll:closeObs" }).catch(() => {});
    } catch {}
    clearPoll();
    if (state.raffle) clearRaffle();
  }

  // 리모컨(또는 리모컨을 닫아 둔 채 OBS 창)을 닫았는데 투표·추첨 모집이 진행 중: 마감할지 묻는다.
  // 하나면 [마감하기]·[계속하기], 둘 다면 [투표 마감]·[추첨 마감]·[계속하기](하나를 마감하면 남은 것을 다시 묻는다).
  // after(keep): 답한 뒤 이어서 할 일(리모컨을 닫은 때는 OBS 결과 창을 닫을지 묻기). obsClosed: 닫힌 OBS 창 종류(제목에 쓴다).
  // ⚠ 예전에는 둘 다 진행 중이면 [마감하기] 하나로 둘 다 마감했다.
  function showRunningPrompt(running, { after = () => {}, obsClosed = null } = {}) {
    const aside = chatAside();
    if (!aside) return;
    removeClosePrompt();
    const names = running.map((kind) => (kind === "poll" ? "투표" : "추첨 모집"));
    const subject = names.length > 1 ? "투표와 추첨 모집이" : names[0] === "투표" ? "투표가" : "추첨 모집이";
    const box = el("section", PROMPT_CLASS);
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "진행 중인 투표·추첨");
    box.dataset.runningPrompt = running.join(" ");
    if (obsClosed !== null) box.dataset.runningObs = obsClosed;
    const what = obsClosed === null ? "방송 편의 도구 리모컨을" : `${obsClosed === "poll" ? "투표" : obsClosed === "raffle" ? "추첨" : "투표·추첨"} OBS 창을`;
    const title = el("strong", "", `${what} 닫았습니다.`);
    title.insertAdjacentHTML("afterbegin", PROMPT_ICON);
    box.append(title, el("p", "", `${subject} 아직 진행 중입니다. 마감할까요?`));
    const actions = el("div", "cheese-chat-poll-prompt-actions");
    const choices = running.length > 1 ? [["poll", "투표 마감"], ["raffle", "추첨 마감"], ["keep", "계속하기"]] : [[running[0], "마감하기"], ["keep", "계속하기"]];
    for (const [choice, label] of choices) {
      const button = el("button", `cheese-chat-poll-mini${choice !== "keep" ? " is-primary" : ""}`, label);
      button.type = "button";
      button.dataset.runningChoice = choice;
      actions.append(button);
    }
    box.append(actions);
    box.addEventListener("click", (event) => {
      const choice = event.target.closest?.("[data-running-choice]")?.dataset.runningChoice;
      if (!choice) return;
      event.preventDefault();
      removeClosePrompt();
      if (choice === "poll") stopPoll();
      else if (choice === "raffle") closeRaffleNow();
      after(choice === "keep");
    });
    placePrompt(aside, box);
    box.querySelector("[data-running-choice]:not([data-running-choice='keep'])")?.focus({ preventScroll: true });
  }

  // ── 투표·추첨 OBS 창을 닫았을 때 ─────────────────────────────────────────────
  // 리모컨을 닫아 둔 채 진행 중인 것을 보이던 마지막 OBS 창까지 닫으면, 대화 OBS 창처럼 채팅창 위에서 마감할지 묻는다.
  // 리모컨이 열려 있으면 리모컨에서 보이므로 묻지 않는다. 새로 고침 같은 잠깐 끊김은 0.8초 기다려 거른다.
  // obsPorts: 연결된 OBS 창 → 종류(poll | raffle | "" = 종류를 정하지 않은 창, 둘 다 보인다).
  const obsPorts = new Map();
  let pollObsClosedTimer = 0;
  function onPollObsClosed(kind) {
    if (controlPorts.size || !state.own) return;
    const running = runningKinds().filter((item) => !kind || item === kind);
    const shown = new Set(obsPorts.values());
    const unseen = running.filter((item) => !shown.has(item) && !shown.has(""));
    if (!unseen.length) return;
    showRunningPrompt(unseen, { obsClosed: kind, after: (keep) => { if (!keep) onPollObsClosed(kind); } });
  }

  function removeClosePrompt() {
    document.querySelector(`.${PROMPT_CLASS}:not([data-talk-prompt]):not([data-obs-hidden-prompt])`)?.remove();
    syncObsHiddenPrompt(); // 닫기 카드에 답하는 동안 미뤄 둔 가려짐 안내
  }

  // 묻는 카드를 채팅 목록 위쪽(떠 있는 고정 메시지 등 아래)에 띄운다.
  function placePrompt(aside, box) {
    // 가려짐 안내는 다른 묻는 카드(리모컨 닫기·대화)에 자리를 비켜 준다(그 카드가 닫히면 다시 본다).
    if (!("obsHiddenPrompt" in box.dataset)) document.querySelector(`.${PROMPT_CLASS}[data-obs-hidden-prompt]`)?.remove();
    aside.classList.add(HOST_CLASS);
    aside.append(box);
    const list = chatListElement(aside);
    const host = aside.getBoundingClientRect();
    const anchor = list ? belowFloatingTop(list) : headerBox(aside)?.bottom ?? host.top;
    box.style.top = `${Math.max(0, Math.round(anchor - host.top)) + 6}px`;
  }

  function showClosePrompt({ finished }) {
    const aside = chatAside();
    if (!aside) return;
    removeClosePrompt();
    const what = "OBS 결과 창을";
    const done = finished === "poll" ? "투표" : "추첨";
    const running = finished === "poll" ? "추첨은" : "투표는";
    const box = el("section", PROMPT_CLASS);
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "채팅 투표·추첨 창 닫기");
    box.dataset.finished = finished || "";
    const title = el("strong", "", "채팅 투표·추첨 리모컨을 닫았습니다.");
    title.insertAdjacentHTML("afterbegin", PROMPT_ICON);
    box.append(
      title,
      el("p", "", finished ? `${running} 아직 진행 중이라 그대로 둡니다. 끝난 ${done}의 ${what} 닫을까요?` : `${what} 함께 닫을까요?`),
    );
    const actions = el("div", "cheese-chat-poll-prompt-actions");
    const labels = finished
      ? [["all", `${done} 닫기`], ["keep", "그대로 두기"], ["always", "다음부터 바로 닫기"]]
      : [["all", "모두 닫기"], ["keep", "그대로 두기"], ["always", "다음부터 바로 닫기"]];
    for (const [choice, label] of labels) {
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
      if (finished) closeFinished(finished);
      else closeAll();
    });
    placePrompt(aside, box);
    box.querySelector("[data-close-choice='all']")?.focus({ preventScroll: true });
  }

  // ── 대화 OBS 창을 닫았을 때 ─────────────────────────────────────────────────
  // 스트리머는 OBS 창을 닫으면 대화가 끝났다고 여기기 쉽다. 대화는 '대화 끝내기' 전까지 이어져(상대 채팅을 모으고
  // 채팅창에 상대 색을 칠함) 대화 중에 대화 OBS 창이 닫히면 채팅창 위에서 대화도 끝낼지 묻는다(또는 묻지 않고 끝낸다).
  // 창을 다시 읽는(새로 고침) 동안의 잠깐 끊김은 0.8초 기다려 거른다.
  const talkObsPorts = new Set();
  let talkObsClosedTimer = 0;
  // 대화 OBS 창 안의 X 로 닫으며 이미 답했으면(창만 닫기·대화 끝내기) 그 끊김에는 다시 묻지 않는다.
  let skipTalkPromptUntil = 0;

  function removeTalkPrompt() {
    document.querySelector(`.${PROMPT_CLASS}[data-talk-prompt]`)?.remove();
    syncObsHiddenPrompt();
  }

  // ── 대화 시작 안내 ──────────────────────────────────────────────────────────
  // '대화'는 1:1 대화나 단톡방이 아니라 채팅창의 채팅을 모아 다시 보여 주는 것이다. 스트리머가 답장을 1:1 처럼
  // 쓰지 않게, 프로필 팝업으로 대화를 처음 시작할 때 채팅창 위에 알린다(리모컨에서 시작하면 리모컨이 알린다).
  function removeTalkNotice() {
    document.querySelector(`.${PROMPT_CLASS}[data-talk-notice]`)?.remove();
    syncObsHiddenPrompt();
  }

  async function maybeShowTalkNotice() {
    try {
      if ((await chrome.storage.local.get(TALK_NOTICE_HIDDEN_KEY))?.[TALK_NOTICE_HIDDEN_KEY]) return;
    } catch {
      return;
    }
    if (state.talk.partners.length) showTalkNotice();
  }

  function showTalkNotice() {
    const aside = chatAside();
    if (!aside) return;
    removeTalkNotice();
    const box = el("section", PROMPT_CLASS);
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "대화 안내");
    box.dataset.talkNotice = "";
    const title = el("strong", "", "대화는 채팅을 모아 보여 주는 기능입니다");
    title.insertAdjacentHTML("afterbegin", PROMPT_ICON);
    box.append(title, el("p", "", TALK_NOTICE_TEXT));
    const actions = el("div", "cheese-chat-poll-prompt-actions");
    for (const [choice, label] of [["ok", "알겠어요"], ["hide", "다시 보지 않기"]]) {
      const button = el("button", "cheese-chat-poll-mini", label);
      button.type = "button";
      button.dataset.talkNoticeChoice = choice;
      actions.append(button);
    }
    box.append(actions);
    box.addEventListener("click", (event) => {
      const choice = event.target.closest?.("[data-talk-notice-choice]")?.dataset.talkNoticeChoice;
      if (!choice) return;
      event.preventDefault();
      if (choice === "hide") {
        try {
          void chrome.storage.local.set({ [TALK_NOTICE_HIDDEN_KEY]: true });
        } catch {}
      }
      removeTalkNotice();
    });
    placePrompt(aside, box);
  }
  const TALK_NOTICE_TEXT = "1:1 대화나 단톡방이 아니라, 치지직 채팅창에서 고른 시청자의 채팅만 모아 보기 쉽게 다시 보여 줍니다. 내 답장은 모두가 보는 채팅창에 올라갑니다.";

  async function onTalkObsClosed() {
    if (talkObsPorts.size || !state.own || !state.talk.partners.length || Date.now() < skipTalkPromptUntil) return;
    let mode = "ask";
    try {
      mode = (await chrome.storage.local.get(TALK_OBS_CLOSE_MODE_KEY))?.[TALK_OBS_CLOSE_MODE_KEY] === "end" ? "end" : "ask";
    } catch {}
    if (talkObsPorts.size || !state.talk.partners.length) return;
    if (mode === "end") endTalkFromPrompt();
    else showTalkClosePrompt();
  }

  // 대화 끝내기(묻는 카드·묻지 않고 끝내기·OBS 창 X).
  function endTalkFromPrompt() {
    removeTalkPrompt();
    if (TALK.endTalk(state.talk)) afterTalkChange();
  }

  function showTalkClosePrompt() {
    const aside = chatAside();
    if (!aside) return;
    removeTalkPrompt();
    const box = el("section", PROMPT_CLASS);
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "대화 OBS 창 닫기");
    box.dataset.talkPrompt = "";
    const title = el("strong", "", "대화 OBS 창을 닫았습니다.");
    title.insertAdjacentHTML("afterbegin", PROMPT_ICON);
    box.append(
      title,
      el("p", "", `대화는 아직 이어지고 있습니다(상대 ${state.talk.partners.length}명). 대화도 끝낼까요?`),
    );
    const actions = el("div", "cheese-chat-poll-prompt-actions");
    for (const [choice, label] of [["end", "대화 끝내기"], ["keep", "계속하기"], ["always", "다음부터 바로 끝내기"]]) {
      const button = el("button", `cheese-chat-poll-mini${choice === "end" ? " is-primary" : ""}`, label);
      button.type = "button";
      button.dataset.talkCloseChoice = choice;
      actions.append(button);
    }
    box.append(actions);
    box.addEventListener("click", (event) => {
      const choice = event.target.closest?.("[data-talk-close-choice]")?.dataset.talkCloseChoice;
      if (!choice) return;
      event.preventDefault();
      if (choice === "keep") {
        removeTalkPrompt();
        return;
      }
      if (choice === "always") {
        try {
          void chrome.storage.local.set({ [TALK_OBS_CLOSE_MODE_KEY]: "end" });
        } catch {}
      }
      endTalkFromPrompt();
    });
    placePrompt(aside, box);
    box.querySelector("[data-talk-close-choice='end']")?.focus({ preventScroll: true });
  }

  // ── OBS 창 가려짐 안내 ─────────────────────────────────────────────────────
  // OBS 창이 다른 창에 완전히 덮이거나 최소화되면 브라우저가 그리기를 멈춰 창 캡처(방송 화면)가 멈춘다.
  // OBS 창이 보임 상태를 알려 오면(chatPoll:obsVisibility), 리모컨이 열려 있으면 리모컨이 경고하고
  // 리모컨이 닫혀 있으면 여기 채팅창 위에서 알린다. 잠깐 가려졌다 돌아오는 것은 1초 기다려 거른다.

  function removeObsHiddenPrompt() {
    document.querySelector(`.${PROMPT_CLASS}[data-obs-hidden-prompt]`)?.remove();
  }

  function syncObsHiddenPrompt() {
    clearTimeout(obsHiddenTimer);
    if (!hiddenObs.size || controlPorts.size || !state.own) {
      removeObsHiddenPrompt();
      return;
    }
    obsHiddenTimer = setTimeout(async () => {
      if (!hiddenObs.size || controlPorts.size || !state.own) return;
      // 닫힌 OBS 창은 뺀다: 창을 닫으면 '숨김'이 먼저 오고 닫히며 보낸 '보임'은 여기까지 못 오는 때가 있어,
      // 없는 창 때문에 안내가 뜨고 리모컨을 열어야 사라졌다.
      let answer = null;
      try {
        answer = await chrome.runtime.sendMessage({ type: "chatPoll:obsAlive", tabs: [...hiddenObs.keys()] });
      } catch {}
      if (Array.isArray(answer?.alive)) {
        for (const id of [...hiddenObs.keys()]) if (!answer.alive.includes(id)) hiddenObs.delete(id);
      }
      if (hiddenObs.size && !controlPorts.size && state.own) {
        showObsHiddenPrompt();
        // 안내가 떠 있는 동안 그 창을 닫아도 같은 까닭으로 알림이 안 올 수 있어 5초마다 다시 본다.
        obsHiddenTimer = setTimeout(syncObsHiddenPrompt, 5000);
      } else removeObsHiddenPrompt();
    }, 1000);
  }

  function showObsHiddenPrompt() {
    const aside = chatAside();
    if (!aside) return;
    const names = [...new Set([...hiddenObs.values()].map((kind) => OBS_HIDDEN_KIND_TEXT[kind] || "투표·추첨"))].join("·");
    const text = `${names} OBS 창이 가려져 있어 방송 화면에 멈춰 보입니다. 다른 창으로 완전히 덮거나 최소화하지 말고 한쪽이라도 보이게 두세요.`;
    const old = document.querySelector(`.${PROMPT_CLASS}[data-obs-hidden-prompt]`);
    if (old) {
      old.querySelector("p").textContent = text;
      return;
    }
    // 다른 묻는 카드(리모컨 닫기·대화)가 떠 있으면 겹치지 않게 그 답을 먼저 기다린다(다음 보임 변화 때 다시 본다).
    if (document.querySelector(`.${PROMPT_CLASS}`)) return;
    const box = el("section", PROMPT_CLASS);
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "OBS 창 가려짐");
    box.dataset.obsHiddenPrompt = "";
    const title = el("strong", "", "OBS 창이 가려져 있습니다");
    title.insertAdjacentHTML("afterbegin", PROMPT_ICON);
    box.append(title, el("p", "", text));
    const actions = el("div", "cheese-chat-poll-prompt-actions");
    for (const [choice, label] of [["show", "OBS 창 앞으로"], ["ok", "닫기"]]) {
      const button = el("button", `cheese-chat-poll-mini${choice === "show" ? " is-primary" : ""}`, label);
      button.type = "button";
      button.dataset.obsHiddenChoice = choice;
      actions.append(button);
    }
    box.append(actions);
    box.addEventListener("click", (event) => {
      const choice = event.target.closest?.("[data-obs-hidden-choice]")?.dataset.obsHiddenChoice;
      if (!choice) return;
      event.preventDefault();
      if (choice === "show") {
        try {
          chrome.runtime.sendMessage({ type: "chatPoll:focusObs", tabs: [...hiddenObs.keys()] }).catch(() => {});
        } catch {}
      }
      removeObsHiddenPrompt();
    });
    placePrompt(aside, box);
  }

  if (alive()) {
    chrome.runtime.onMessage.addListener((message) => {
      if (message?.type !== "chatPoll:obsVisibility" || !Number.isInteger(message.obsTab)) return;
      if (message.hidden) hiddenObs.set(message.obsTab, String(message.kind || ""));
      else hiddenObs.delete(message.obsTab);
      syncObsHiddenPrompt();
    });
  }

  if (alive()) {
    chrome.runtime.onConnect.addListener((port) => {
      if (port.name === "chatPollTalkObs") {
        talkObsPorts.add(port);
        skipTalkPromptUntil = 0; // 새 대화 OBS 창이 붙었으면 앞 창 X 의 답은 지난 일
        clearTimeout(talkObsClosedTimer);
        removeTalkPrompt(); // 대화 OBS 창을 다시 열면 묻던 것을 걷는다
        port.onDisconnect.addListener(() => {
          talkObsPorts.delete(port);
          clearTimeout(talkObsClosedTimer);
          talkObsClosedTimer = setTimeout(() => void onTalkObsClosed(), 800);
        });
        return;
      }
      if (port.name.startsWith("chatPollObs:")) {
        const kind = port.name.slice("chatPollObs:".length);
        obsPorts.set(port, kind === "poll" || kind === "raffle" ? kind : "");
        clearTimeout(pollObsClosedTimer);
        document.querySelector(`.${PROMPT_CLASS}[data-running-obs]`)?.remove(); // OBS 창을 다시 열면 묻던 것을 걷는다
        port.onDisconnect.addListener(() => {
          const closedKind = obsPorts.get(port) ?? "";
          obsPorts.delete(port);
          clearTimeout(pollObsClosedTimer);
          pollObsClosedTimer = setTimeout(() => onPollObsClosed(closedKind), 800);
        });
        return;
      }
      if (port.name !== "chatPollControl") return;
      controlPorts.add(port);
      syncButtonBusy(); // 리모컨이 열려 있으면 '도구' 버튼의 진행 중 표시를 끈다
      updateFeed(); // 리모컨이 열려 있는 동안 '최근 채팅한 사람'을 모은다
      clearTimeout(controlClosedTimer);
      // '창 닫기'로 닫은 창에만 '다시 묻지 않기'를 쓴다. 새 조작 창이 붙으면 지운다(⚠ 예전에는 닫고 5초 안에 다시
      // 열었다 닫으면 묻지 않았다).
      skipClosePromptUntil = 0;
      removeClosePrompt(); // 조작 창을 다시 열면 묻던 것을 걷는다
      syncObsHiddenPrompt(); // 리모컨이 가려짐을 알린다
      port.onDisconnect.addListener(() => {
        controlPorts.delete(port);
        syncButtonBusy();
        updateFeed();
        clearTimeout(controlClosedTimer);
        controlClosedTimer = setTimeout(() => void onControlClosed(), 800);
        syncObsHiddenPrompt();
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
      // 후원 연동 켜기: 후원 설정(금액 숨김)을 먼저 읽어야 해서 답을 늦게 보낸다.
      if (message.cmd === "wheelDonationOn") {
        void setWheelDonationOn(message.on === true).then((result) => respond({ ...result, ...payload() }));
        return true;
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
      else if (message.cmd === "pollRoulette") {
        // 룰렛: 마감한 투표에서 표 수 비례로 한 항목.
        if (state.poll && ENGINE.spinRoulette(state.poll)) {
          broadcast();
          render();
        } else result = { ok: false, error: "마감한 투표에 표가 있어야 룰렛을 돌릴 수 있습니다." };
      } else if (message.cmd === "pollRouletteClose") {
        if (state.poll && ENGINE.closeRoulette(state.poll)) {
          broadcast();
          render();
        }
      }
      else if (message.cmd === "raffleStart") result = startRaffle(message.def);
      else if (message.cmd === "raffleClose") closeRaffleNow();
      else if (message.cmd === "raffleExtend") {
        if (state.raffle && RAFFLE.extendRaffle(state.raffle, message.seconds)) {
          armRaffleTimer();
          afterRaffleChange();
        }
      } else if (message.cmd === "raffleDraw") {
        // close: '마감하고 뽑기' — 먼저 모집을 마감한다(아니면 모집은 계속된다).
        if (message.close) closeRaffleNow();
        result = drawRaffle(message.count);
      }
      else if (message.cmd === "raffleRedraw") result = redrawRaffle(message.index);
      else if (message.cmd === "raffleSeqNext") result = drawNextRaffle();
      else if (message.cmd === "rafflePreviousClear") {
        // 이전 추첨 당첨자 기억 지우기(이 탭의 sessionStorage 도)
        state.previous.clear();
        try {
          sessionStorage.removeItem(PREVIOUS_KEY);
        } catch {}
        afterRaffleChange();
      }
      else if (message.cmd === "raffleReopen") {
        // 추가 모집: 마감한 추첨을 다시 모집 중으로(참여자·당첨자는 그대로).
        if (state.raffle && RAFFLE.reopenRaffle(state.raffle, message.seconds)) {
          state.active = "raffle";
          armRaffleTimer();
          afterRaffleChange();
        }
      }
      else if (message.cmd === "obsShowHistory") {
        // 지난 투표·추첨을 OBS 에 다시 띄우기(id 가 비면 지금 것으로 돌아간다).
        const kind = message.kind === "raffle" ? "raffle" : "poll";
        const item = state.history[kind].find((entry) => entry.id === message.id);
        const id = item ? String(message.id) : "";
        if (state.obsShow[kind] !== id) {
          state.obsShow[kind] = id;
          broadcast();
        }
      }
      else if (message.cmd === "historyDelete" || message.cmd === "historyClear") {
        // 지난 투표·추첨 지우기(하나 또는 그 종류 모두). OBS 에 띄워 둔 것을 지우면 OBS 는 지금 것으로 돌아간다.
        // OBS 창 위쪽 지난 탭의 X 도 이것을 보낸다(탭을 닫으면 기록도 지운다).
        const kind = message.kind === "raffle" ? "raffle" : "poll";
        const before = state.history[kind].length;
        state.history[kind] = message.cmd === "historyClear" ? [] : state.history[kind].filter((item) => item.id !== String(message.id));
        if (state.obsShow[kind] && !state.history[kind].some((item) => item.id === state.obsShow[kind])) state.obsShow[kind] = "";
        if (state.history[kind].length !== before) broadcast();
      }
      else if (message.cmd === "raffleSeqCancel") {
        if (state.raffle && RAFFLE.cancelSequence(state.raffle)) afterRaffleChange();
      } else if (message.cmd === "raffleSequential") {
        if (state.raffle && RAFFLE.setSequential(state.raffle, message.mode)) {
          drawSequenceRest();
          afterRaffleChange();
        }
      }
      else if (message.cmd === "raffleTick") runAutoRedraws();
      else if (message.cmd === "raffleWait") {
        if (state.raffle && RAFFLE.setWait(state.raffle, Number(message.index), message.action)) afterRaffleChange();
      } else if (message.cmd === "raffleRemoveWinner") {
        // 당첨 취소(redraw 없음): 취소만 한다(당첨 인원이 한 명 준다).
        // 다시 뽑기(redraw: true, 기다리는 당첨자 조작): '채팅 없으면 다시 뽑기'를 켠 추첨이면 그 자리를 바로 한 명 다시 뽑아
        // 정한 인원을 지킨다(취소한 사람은 이번 추첨에서 다시 뽑히지 않는다). 뽑을 사람이 없으면 취소만 한다.
        // ⚠ 한때 당첨 취소가 늘 다시 뽑아, 인원을 줄이려고 취소해도 새 당첨자가 나왔다 → 두 단추로 나눴다.
        const raffle = state.raffle;
        const index = Number(message.index);
        if (raffle?.winners[index]) {
          const replaced = message.redraw === true && (raffle.def.autoRedrawSec || 0) > 0 && RAFFLE.eligibleIds(raffle, state.previous).length > 0
            && RAFFLE.redraw(raffle, index, state.previous, Date.now(), undefined, revealAtFor(1)).length > 0;
          if (replaced || RAFFLE.removeWinner(raffle, index)) afterRaffleChange();
        }
      }
      else if (message.cmd === "pollSpotlight" || message.cmd === "pollSpotlightRemove" || message.cmd === "pollSpotlightRandom" || message.cmd === "pollSpotlightClear") {
        // 투표자 채팅 보기: 누른 투표자(켜고 끄기)·빼기·항목마다 무작위 N명·모두 닫기.
        const poll = state.poll;
        const changed =
          message.cmd === "pollSpotlight" ? ENGINE.toggleSpotlight(poll, message.vid)
            : message.cmd === "pollSpotlightRemove" ? ENGINE.removeSpotlight(poll, message.vid)
              : message.cmd === "pollSpotlightRandom" ? ENGINE.randomSpotlight(poll, message.count, Array.isArray(message.options) ? message.options.filter(Number.isInteger) : Number.isInteger(message.option) ? message.option : -1)
                : ENGINE.clearSpotlight(poll);
        if (changed) {
          broadcast();
          render();
        }
      }
      else if (message.cmd === "raffleAutoRedraw") {
        if (state.raffle && RAFFLE.setAutoRedraw(state.raffle, message.seconds)) {
          drawSequenceRest();
          afterRaffleChange();
        }
      } else if (message.cmd === "raffleCard") {
        if (state.raffle && RAFFLE.setWinnerCard(state.raffle, Number(message.index), message.open === true)) afterRaffleChange();
      }
      else if (message.cmd === "raffleFilters") {
        if (state.raffle && RAFFLE.setFilters(state.raffle, message.filters)) afterRaffleChange();
      } else if (message.cmd === "raffleClear") clearRaffle();
      else if (message.cmd === "show") {
        // 조작 창 탭을 바꾸면 OBS 창도 그쪽을 보인다(그쪽이 있을 때만).
        const want = message.kind === "raffle" ? "raffle" : message.kind === "poll" ? "poll" : "";
        if ((want === "raffle" && state.raffle) || (want === "poll" && state.poll)) {
          state.active = want;
          broadcast();
          render();
        }
      }
      else if (String(message.cmd || "").startsWith("talk")) result = runTalkCommand(message);
      else if (String(message.cmd || "").startsWith("wheel")) result = runWheelCommand(message);
      else if (String(message.cmd || "").startsWith("ladder")) result = runLadderCommand(message);
      else if (String(message.cmd || "").startsWith("timer")) result = runTimerCommand(message);
      else if (message.cmd === "closeAll") closeAll();
      else if (message.cmd === "closeFinished") {
        if (message.kind === "poll" || message.kind === "raffle") closeFinished(message.kind);
      }
      else if (message.cmd === "skipClosePrompt") skipClosePromptUntil = Date.now() + 5000;
      respond({ ...result, ...payload() });
    });
  }

  // ── 타이머 ─────────────────────────────────────────────────────────────
  // 시작·멈춤·더하기·구간 기록은 이 탭이 시각을 정해 모든 창에 보낸다(창마다 누른 시각이 달라 어긋나지 않게).
  function runTimerCommand(message) {
    const timer = state.timer;
    if (!TIMER || !timer) return { ok: false, error: "타이머를 불러오지 못했습니다." };
    const now = Date.now();
    TIMER.settle(timer, now);
    let changed = false;
    if (message.cmd === "timerSetup") changed = TIMER.setup(timer, message.setup || {}, now);
    else if (message.cmd === "timerStart") changed = TIMER.start(timer, now);
    else if (message.cmd === "timerPause") changed = TIMER.pause(timer, now);
    else if (message.cmd === "timerReset") changed = TIMER.reset(timer);
    else if (message.cmd === "timerAdjust") changed = TIMER.adjust(timer, Number(message.ms), now);
    else if (message.cmd === "timerLap") changed = TIMER.lap(timer, now);
    else if (message.cmd === "timerLapClear") changed = TIMER.clearLaps(timer, now);
    else return { ok: false, error: "타이머 명령을 실행하지 못했습니다." };
    if (changed) afterTimerChange();
    return { ok: true };
  }

  function afterTimerChange() {
    try {
      sessionStorage.setItem(TIMER_SESSION_KEY, JSON.stringify(state.timer));
    } catch {}
    armTimerEnd();
    broadcast();
  }

  // '0에서 멈춤' 거꾸로 세기가 끝나는 순간 멈춘 상태로 바꿔 알린다(창은 이미 0 으로 그리고 있다 — 단추만 바뀐다).
  function armTimerEnd() {
    clearTimeout(state.timerEndTimer);
    state.timerEndTimer = 0;
    const at = TIMER && state.timer?.end === "stop" ? TIMER.endsAt(state.timer) : 0;
    if (!at) return;
    state.timerEndTimer = setTimeout(() => {
      state.timerEndTimer = 0;
      if (TIMER.settle(state.timer)) afterTimerChange();
      else armTimerEnd();
    }, Math.max(0, at - Date.now()) + 30);
  }
  armTimerEnd();

  // 사다리 생성·공개 시각은 치지직 탭이 한 번 정해 모든 창에 보낸다.
  function runLadderCommand(message) {
    const ladder = state.ladder;
    if (LADDER.isRevealing(ladder)) return { ok: false, error: "사다리를 내려가는 중입니다." };
    let changed = false;
    if (message.cmd === "ladderBuild") {
      const error = LADDER.configError(message.config);
      if (error) return { ok: false, error };
      changed = LADDER.build(ladder, message.config);
    } else if (message.cmd === "ladderReset") changed = LADDER.reset(ladder);
    else if (message.cmd === "ladderShuffle") {
      changed = LADDER.shuffleParticipants(ladder);
      if (!changed) return { ok: false, error: ladder.board ? "새 사다리를 만든 뒤 시작 전에 섞어 주세요." : "사다리를 먼저 만들어 주세요." };
    }
    else if (message.cmd === "ladderNext" || message.cmd === "ladderAll") {
      changed = LADDER.reveal(ladder, message.cmd === "ladderAll");
      if (!changed) return { ok: false, error: ladder.board ? "모든 참가자의 결과를 공개했습니다." : "사다리를 먼저 만들어 주세요." };
    }
    if (!changed) return { ok: false, error: "사다리 명령을 실행하지 못했습니다." };
    broadcast();
    return { ok: true };
  }

  // ── 항목 룰렛 ─────────────────────────────────────────────────────────
  // 리모컨이 항목을 보내고(wheelItems), 돌리기는 이 탭이 고른다(리모컨·OBS 창이 같은 자리에 멈추게).
  function runWheelCommand(message) {
    const wheel = state.wheel;
    let changed = false;
    if (message.cmd === "wheelItems") {
      changed = WHEEL.setItems(wheel, message.items);
      if (typeof message.title === "string" && WHEEL.setTitle(wheel, message.title)) changed = true;
    }
    else if (message.cmd === "wheelSpin" || message.cmd === "wheelSpinNext") {
      if (WHEEL.isSpinning(wheel)) return { ok: false, error: "룰렛이 도는 중입니다." };
      changed = message.cmd === "wheelSpinNext" ? WHEEL.spinWithoutPick(wheel) : WHEEL.spinWheel(wheel);
      if (!changed) {
        return {
          ok: false,
          error: message.cmd === "wheelSpinNext" ? "당첨 항목을 빼면 두 개보다 적어 돌릴 수 없습니다." : "이름을 적은 항목이 두 개 이상이어야 돌릴 수 있습니다.",
        };
      }
      // 스트리머가 직접 돌리면 연속 자동 리롤 수를 0 으로(상한에 닿아 기다리던 리롤이 다시 자동으로 돈다).
      wheel.donation.autoUsed = 0;
    } else if (message.cmd === "wheelRestore") changed = WHEEL.restoreRemoved(wheel);
    else if (message.cmd === "wheelHistoryClear") changed = WHEEL.clearHistory(wheel);
    else if (message.cmd === "wheelRerollNext") {
      if (WHEEL.isSpinning(wheel)) return { ok: false, error: "룰렛이 도는 중입니다." };
      changed = WHEEL.rerollNext(wheel);
      if (!changed) return { ok: false, error: wheel.donation.pending ? "이름을 적은 항목이 두 개 이상이어야 돌릴 수 있습니다." : "남은 리롤이 없습니다." };
    } else if (message.cmd === "wheelRerollConfirm") changed = WHEEL.rerollConfirm(wheel);
    else if (message.cmd === "wheelRerollPause") changed = WHEEL.rerollPause(wheel);
    else if (message.cmd === "wheelRerollResume") changed = WHEEL.rerollResume(wheel);
    else if (message.cmd === "wheelRecruitStart") {
      changed = WHEEL.startRecruit(wheel);
      if (!changed) return { ok: false, error: "후원 연동을 먼저 켜 주세요." };
    } else if (message.cmd === "wheelRecruitStop") changed = WHEEL.stopRecruit(wheel);
    else if (message.cmd === "wheelBonusClear") changed = WHEEL.clearBonus(wheel);
    else if (message.cmd === "wheelDonationLogClear") changed = WHEEL.clearDonationLog(wheel);
    else if (message.cmd === "wheelDonationLogUndo") changed = WHEEL.undoDonationLog(wheel);
    else if (message.cmd === "wheelNew") {
      if (WHEEL.isSpinning(wheel)) return { ok: false, error: "룰렛이 도는 중입니다." };
      const archive = WHEEL.newRound(wheel);
      // 아무것도 없던 룰렛은 남기지 않는다
      if (archive && (archive.items.length || archive.history.length || archive.log.length)) {
        state.wheelArchive.unshift(archive);
        if (state.wheelArchive.length > 10) state.wheelArchive.length = 10;
      }
      changed = true;
    }
    else if (message.cmd === "wheelTick") {
      runWheelReroll();
      return { ok: true };
    }
    if (changed) {
      saveDonationSession();
      runWheelReroll(false);
      broadcast();
    }
    return { ok: true };
  }

  // ── 룰렛 후원 연동 ──────────────────────────────────────────────────────
  // 후원 설정: donationActive(채팅 후원 받기), exposureDonationAmount(후원 금액 공개). 금액을 숨기면 소켓의 payAmount 가
  // 0 으로 와(실측) 금액을 셀 수 없다 → 켜지 않고, 켠 동안 숨기면 세기를 멈춘다(막힘). 읽지 못하면 null.
  async function fetchDonationSetting(channelId) {
    try {
      const res = await fetch(`https://api.chzzk.naver.com/service/v1/channels/${encodeURIComponent(channelId)}/donations/chat-setting`, {
        credentials: "include",
      });
      const content = (await res.json())?.content;
      if (!content || typeof content !== "object") return null;
      return { active: content.donationActive !== false, exposure: content.exposureDonationAmount === true };
    } catch {
      return null;
    }
  }

  function donationBlockReason(setting) {
    if (!setting.active) return "채팅 후원을 받지 않는 방송이라 사용할 수 없습니다.";
    if (!setting.exposure) return "후원 금액 숨김 설정이라 금액을 알 수 없어 사용할 수 없습니다. 치지직 스튜디오에서 후원 금액을 보이게 하면 다시 사용할 수 있습니다.";
    return "";
  }

  async function setWheelDonationOn(on) {
    const wheel = state.wheel;
    if (!on) {
      if (WHEEL.setDonationOn(wheel, false)) {
        saveDonationSession();
        runWheelReroll(false);
        updateFeed();
        broadcast();
      }
      return { ok: true };
    }
    if (!WHEEL_DONATION_ENABLED) return { ok: false, error: "룰렛 후원 연동은 아직 사용할 수 없습니다." };
    if (wheel.donation.on) return { ok: true };
    const channelId = state.channelId;
    const setting = await fetchDonationSetting(channelId);
    if (!state.own || state.channelId !== channelId) return { ok: false, error: "내 방송 화면에서만 쓸 수 있습니다." };
    if (!setting) return { ok: false, error: "치지직 후원 설정을 읽지 못했습니다. 잠시 뒤 다시 켜 주세요." };
    const reason = donationBlockReason(setting);
    if (reason) return { ok: false, error: reason };
    donationCheckedAt = Date.now();
    WHEEL.setDonationOn(wheel, true);
    saveDonationSession();
    updateFeed();
    broadcast();
    return { ok: true };
  }

  // 켜 둔 동안 후원 설정을 다시 본다(1분마다, 금액 0 후원이 오면 바로 — 10초에 한 번까지). 읽지 못하면 그대로 둔다.
  let donationCheckedAt = 0;
  let donationChecking = false;
  async function recheckDonationSetting(now = false) {
    const wheel = state.wheel;
    if (!state.own || !wheel.donation.on || donationChecking) return;
    const gap = now ? 10 * 1000 : DONATION_SETTING_RECHECK_MS;
    if (Date.now() - donationCheckedAt < gap) return;
    donationChecking = true;
    donationCheckedAt = Date.now();
    const channelId = state.channelId;
    try {
      const setting = await fetchDonationSetting(channelId);
      if (!setting || state.channelId !== channelId || !wheel.donation.on) return;
      if (WHEEL.setDonationBlocked(wheel, donationBlockReason(setting))) broadcast();
    } finally {
      donationChecking = false;
    }
  }

  // 자동 리롤 차례 보기. 정한 시각(nextAt)에 맞춰 다시 부르고, 숨은 탭에서는 1초 점검·채팅·리모컨 'wheelTick' 이 깨운다.
  let rerollTimer = 0;
  function runWheelReroll(send = true) {
    clearTimeout(rerollTimer);
    rerollTimer = 0;
    if (!state.own) return;
    const wheel = state.wheel;
    if (WHEEL.tickReroll(wheel)) {
      saveDonationSession();
      if (send) broadcast();
    }
    const at = wheel.donation.nextAt;
    if (at) rerollTimer = setTimeout(() => runWheelReroll(), Math.max(0, at - Date.now()) + 20);
  }

  function saveDonationSession() {
    const dn = state.wheel.donation;
    try {
      sessionStorage.setItem(
        WHEEL_DONATION_SESSION_KEY,
        JSON.stringify({
          channelId: state.channelId,
          on: dn.on,
          bonus: dn.bonus,
          seen: dn.seen.slice(-200),
          recruitUntil: dn.recruitUntil,
          pending: dn.pending,
          autoUsed: dn.autoUsed,
          paused: dn.paused,
        }),
      );
    } catch {}
  }

  // 새로고침 전 상태 되살리기(같은 방송일 때만). 켜져 있었으면 후원 설정을 다시 확인한다.
  let donationRestored = false;
  function restoreDonationSession() {
    if (donationRestored) return;
    donationRestored = true;
    if (!WHEEL_DONATION_ENABLED) return;
    let saved = null;
    try {
      saved = JSON.parse(sessionStorage.getItem(WHEEL_DONATION_SESSION_KEY) || "null");
    } catch {}
    if (!saved || saved.channelId !== state.channelId) return;
    const dn = state.wheel.donation;
    for (const [id, cheese] of Object.entries(saved.bonus && typeof saved.bonus === "object" ? saved.bonus : {})) {
      const n = Number(cheese);
      if (/^[\w-]{1,24}$/.test(id) && Number.isFinite(n) && n > 0) dn.bonus[id] = n;
    }
    if (Array.isArray(saved.seen)) dn.seen = saved.seen.filter((id) => typeof id === "string").slice(-200);
    if (saved.on === true) {
      dn.pending = Math.max(0, Math.min(999, Math.round(Number(saved.pending) || 0)));
      dn.autoUsed = Math.max(0, Math.round(Number(saved.autoUsed) || 0));
      dn.paused = saved.paused === true && dn.pending > 0;
      const recruitUntil = Number(saved.recruitUntil) || 0;
      void setWheelDonationOn(true).then((result) => {
        // 켜면 모집은 처음부터라(setDonationOn) 새로고침 전 모집 시각은 켠 뒤에 되살린다(지났으면 0).
        if (result.ok && recruitUntil > Date.now()) dn.recruitUntil = recruitUntil;
        if (!result.ok) {
          // 켜지 못했으면(금액 숨김 등) 꺼진 채로 둔다(리모컨에서 다시 켜면 까닭이 보인다).
          dn.pending = 0;
          dn.autoUsed = 0;
          saveDonationSession();
          broadcast();
        } else runWheelReroll();
      });
    }
  }

  function readDonationSettings(value) {
    if (WHEEL.setDonationSettings(state.wheel, value)) {
      runWheelReroll(false);
      if (state.own) broadcast();
    }
  }

  // ── 대화(1:1·1:N) ─────────────────────────────────────────────────────
  function afterTalkChange() {
    if (!state.talk.partners.length) {
      removeTalkPrompt(); // 대화가 끝났으면 '대화도 끝낼까요?'와 시작 안내를 걷는다
      removeTalkNotice();
    }
    updateFeed();
    postWinners();
    broadcast();
  }

  function runTalkCommand(message) {
    const talk = state.talk;
    let changed = false;
    // 대화 OBS 창 X 의 답: 창만 닫기(이 끊김에는 묻지 않음) · 대화 끝내기(채팅창 위 묻는 카드의 '대화 끝내기'와 같다)
    if (message.cmd === "talkObsKeep" || message.cmd === "talkObsEnd") {
      skipTalkPromptUntil = Date.now() + 5000;
      if (message.cmd === "talkObsEnd") endTalkFromPrompt();
      return { ok: true };
    }
    if (message.cmd === "talkPick") {
      const picked = TALK.pick(talk, message.count);
      if (!picked.length) return { ok: false, error: TALK.eligibleIds(talk).length ? "더 고를 수 없습니다(한 번에 10명까지)." : "조건에 맞는 대화 후보가 없습니다." };
      changed = true;
    } else if (message.cmd === "talkAdd") {
      changed = TALK.addByVid(talk, message.vid);
      if (!changed && talk.partners.length >= TALK.PARTNER_MAX) return { ok: false, error: `더 고를 수 없습니다(한 번에 ${TALK.PARTNER_MAX}명까지).` };
    }
    else if (message.cmd === "talkRemove") changed = TALK.removeByVid(talk, message.vid);
    else if (message.cmd === "talkEnd") changed = TALK.endTalk(talk);
    else if (message.cmd === "talkFilters") changed = TALK.setFilters(talk, message.filters);
    else if (message.cmd === "talkWindow") changed = TALK.setWindow(talk, message.minutes);
    else if (message.cmd === "talkClearTalked") changed = TALK.clearTalked(talk);
    if (changed) afterTalkChange();
    return { ok: true };
  }

  // ── 채팅 프로필 팝업 '대화하기' ─────────────────────────────────────────────
  // content.js 가 팝업에 단추를 넣고 여기로 묻는다(같은 콘텐츠 스크립트 세계). 대화 후보 목록에 없는 사람(리모컨을
  // 열기 전에 채팅한 사람)도 프로필로 바로 상대로 넣는다. 넣으면 대화 OBS 창만 맨 앞으로 띄운다(background
  // chatPoll:talkOpen — 리모컨이 없으면 그 창이 읽어 주기를 맡는다).
  function talkPopoverInfo(uid) {
    const talk = state.talk;
    const id = String(uid || "").toLowerCase();
    if (!state.own || !id || id === state.channelId || id === state.myId) return { state: "self", label: "대화하기", disabled: true, hidden: true };
    if (talk.partners.some((partner) => partner.uid === id)) return { state: "partner", label: "대화 중", disabled: true };
    if (talk.partners.length >= TALK.PARTNER_MAX) return { state: "full", label: `대화는 ${TALK.PARTNER_MAX}명까지`, disabled: true };
    return talk.partners.length ? { state: "join", label: "대화에 넣기", disabled: false } : { state: "start", label: "대화하기", disabled: false };
  }

  function talkPopoverAdd(profile) {
    const info = talkPopoverInfo(profile?.uid);
    if (info.disabled) return { ok: false, state: info.state };
    const first = !state.talk.partners.length;
    const result = TALK.addUser(state.talk, { ...profile, uid: String(profile.uid).toLowerCase() }, { channelId: state.channelId });
    if (result !== "added") return { ok: false, state: result };
    afterTalkChange();
    if (alive()) {
      try {
        chrome.runtime.sendMessage({ type: "chatPoll:talkOpen" }).catch(() => {});
      } catch {}
      if (first) void maybeShowTalkNotice();
    }
    return { ok: true };
  }

  globalThis.CheeseChatTalkPopover = {
    active: () => Boolean(state.own),
    info: talkPopoverInfo,
    add: talkPopoverAdd,
  };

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
      .filter((node) => !node.closest(`.${BUTTON_CLASS}, .${PROMPT_CLASS}`))
      .map((node) => node.getBoundingClientRect())
      .filter((rect) => rect.width && rect.height && rect.bottom > text.top - 6 && rect.top < text.bottom + 6);
    return { text, others, bottom: header.getBoundingClientRect().bottom };
  }

  // 머리줄 오른쪽 단추 묶음(채팅 크기·채팅 메뉴) 바로 왼쪽 → 제목 오른쪽 → 제목 왼쪽 순으로 넣어 본다.
  // 오른쪽 단추 묶음 옆에 두면 조작 단추끼리 모이고 제목 둘레가 비어 보기 좋다(예전에는 제목 바로 오른쪽).
  // 글자 버튼이 안 들어가면 아이콘만 있는 작은 버튼으로 다시 넣어 보고, 그래도 안 되면 그때만 제목 아래로 내린다.
  // ⚠ 예전에는 채팅창을 좁히면 바로 제목 아래로 내려갔다(실기기).
  function placeButton(aside, button) {
    const box = headerBox(aside);
    if (!box) return;
    const host = aside.getBoundingClientRect();
    const fit = (where) => {
      const width = button.offsetWidth || 56;
      const height = button.offsetHeight || 22;
      const textLeft = box.text.left - host.left;
      const overlaps = (left) =>
        left < 4 ||
        left + width > host.width - 4 ||
        // 제목 글자와도 겹치지 않게(오른쪽 묶음 옆 자리는 제목에서 떨어져 있어야 한다)
        (left < textLeft + box.text.width + 6 && left + width > textLeft - 6) ||
        box.others.some((rect) => {
          const l = rect.left - host.left;
          return left < l + rect.width + 4 && left + width > l - 4;
        });
      const top = box.text.top - host.top + (box.text.height - height) / 2;
      const rightGroup = box.others.filter((rect) => rect.left >= box.text.right);
      const candidates = where === "group"
        ? rightGroup.length ? [Math.min(...rightGroup.map((rect) => rect.left)) - host.left - 6 - width] : []
        : [box.text.right - host.left + 8, textLeft - 8 - width];
      for (const left of candidates) {
        if (!overlaps(left)) return { left, top, width };
      }
      return null;
    };
    // 오른쪽 묶음 옆: '도구' 글자 버튼 → 아이콘만. 안 되면 제목 옆: 글자 버튼 → 아이콘만.
    // '아이콘만' 옵션을 켜면 처음부터 아이콘만으로 자리를 찾는다.
    let spot = null;
    const tries = state.buttonIconOnly ? [["group", true], ["title", true]] : [["group", false], ["group", true], ["title", false], ["title", true]];
    for (const [where, compact] of tries) {
      button.classList.toggle(BUTTON_COMPACT_CLASS, compact);
      spot = fit(where);
      if (spot) break;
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
    // 채팅 메뉴·설정에서 '채팅창 버튼'을 끄면 버튼을 두지 않는다(조작 창은 메뉴의 '조작 창 열기'로 연다).
    if (!state.own || !heading || state.buttonHidden) {
      existing?.remove();
      return;
    }
    aside.classList.add(HOST_CLASS);
    if (existing && existing.parentElement === aside) {
      syncButtonBusy(existing);
      placeButton(aside, existing);
      return;
    }
    existing?.remove();
    const button = el("button", BUTTON_CLASS);
    button.type = "button";
    button.setAttribute("aria-label", "방송 편의 도구");
    // 글꼴은 배지 모아보기 버튼(cheese-mv-badge-chat-trigger)처럼 그 채팅창 제목(h2)에서 가져온다(치지직 글꼴 그대로).
    try {
      button.style.fontFamily = getComputedStyle(heading).fontFamily;
    } catch {}
    // 말풍선은 직접 그린다(기본 title 말풍선 대신). body 에 붙인 고정 위치 말풍선으로 띄운다.
    // ⚠ 예전에는 버튼 ::after 로 그려 채팅 머리의 쌓임 맥락에 갇혀, 고정 메시지가 있으면 그 아래로 가려졌다.
    button.dataset.cheeseTip = BUTTON_TIP;
    button.addEventListener("mouseenter", () => showButtonTip(button));
    button.addEventListener("focus", () => {
      if (button.matches(":focus-visible")) showButtonTip(button);
    });
    for (const type of ["mouseleave", "blur", "click"]) button.addEventListener(type, hideButtonTip);
    // 방송 편의 도구(투표·추첨·대화·TTS·룰렛·사다리·타이머): lucide wrench 아이콘과 '도구'. 아이콘만일 때는 글자만 숨긴다.
    // 채팅 메뉴 줄과 같은 아이콘. ⚠ 예전 이름은 '참여'(시청자 참여, users-round 아이콘) — 룰렛·사다리·타이머·TTS 가 늘어 시청자 참여만이 아니게 됐다.
    button.innerHTML =
      '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>' +
      '<span class="cheese-chat-poll-btn-text">도구</span>';
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      openWindow("control");
    });
    aside.append(button);
    syncButtonBusy(button);
    placeButton(aside, button);
  }

  // 리모컨을 닫았는데 진행 중인 것(투표 진행 · 추첨 모집 · 룰렛 후원 모집 · 대화 끝내기 전)이 남아 있으면 '도구' 버튼을 빨간 테두리·빛 번짐으로
  // 알린다(말풍선에 무엇이 진행 중인지). 리모컨이 열려 있으면 그 창에서 보이므로 표시하지 않는다.
  // 시간이 다 되어 끝나는 것(투표 시간·모집 시간)은 신호가 없을 수 있어, 표시하는 동안 2초마다 다시 본다.
  let buttonBusyTimer = 0;
  function busyKinds() {
    const kinds = [];
    if (state.poll && ENGINE.isOpen(state.poll)) kinds.push("투표 진행 중");
    if (state.raffle && RAFFLE.isCollecting(state.raffle)) kinds.push("추첨 모집 중");
    if (state.wheel && WHEEL.isRecruiting(state.wheel)) kinds.push("룰렛 후원 모집 중");
    if (state.own && state.talk.partners.length) kinds.push("대화 중");
    if (state.own && state.timer?.running && state.timer.mode !== "clock") kinds.push("타이머 세는 중");
    return kinds;
  }
  function syncButtonBusy(button = document.querySelector(`.${BUTTON_CLASS}`)) {
    clearTimeout(buttonBusyTimer);
    if (!button) return;
    const kinds = controlPorts.size ? [] : busyKinds();
    const busy = kinds.length > 0;
    button.classList.toggle("is-busy", busy);
    const tip = busy ? `${kinds.join(" · ")} — 리모컨 열기` : BUTTON_TIP;
    if (button.dataset.cheeseTip !== tip) {
      button.dataset.cheeseTip = tip;
      button.setAttribute("aria-label", busy ? `방송 편의 도구(${kinds.join(", ")})` : "방송 편의 도구");
      const shown = document.querySelector(".cheese-chat-poll-tip");
      if (shown && !shown.hidden && button.matches(":hover")) showButtonTip(button);
    }
    if (busy) buttonBusyTimer = setTimeout(() => syncButtonBusy(), 2000);
  }

  function showButtonTip(button) {
    let tip = document.querySelector(".cheese-chat-poll-tip");
    if (!tip) {
      tip = el("div", "cheese-chat-poll-tip");
      tip.setAttribute("role", "tooltip");
      document.body.append(tip);
    }
    tip.textContent = button.dataset.cheeseTip || "";
    tip.hidden = false;
    const r = button.getBoundingClientRect();
    const t = tip.getBoundingClientRect();
    const left = Math.min(Math.max(6, r.left + r.width / 2 - t.width / 2), Math.max(6, window.innerWidth - t.width - 6));
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(r.bottom + 6)}px`;
  }

  function hideButtonTip() {
    const tip = document.querySelector(".cheese-chat-poll-tip");
    if (tip) tip.hidden = true;
  }

  // 채팅 줄이 들어 있는 스크롤 상자(목록 맨 아래 표식에서 가장 가까운, 세로로 스크롤되는 조상).
  function chatScroller(list) {
    const marker = list.querySelector('[class*="_list_bottom_"]');
    for (let node = marker?.parentElement; node && node !== list.parentElement; node = node.parentElement) {
      const overflow = getComputedStyle(node).overflowY;
      if (overflow === "auto" || overflow === "scroll") return node;
    }
    return null;
  }

  // 채팅 목록 위쪽에 떠 있는 치지직 요소(고정 메시지·진행 중 미션 등) 아래 끝. 그 아래에 묻는 카드를 둔다.
  // ⚠ 목록 위쪽에 띄우기만 하면 이런 요소에 카드 머리가 가려졌다(실기기). 클래스 이름에 기대지 않으려고 목록 위쪽
  //   가운데 지점에 실제로 겹쳐 있는 요소를 본다. 채팅 줄은 가상 스크롤이라 위치 지정일 수 있어 그 기준으로는
  //   못 가른다 → '채팅 줄이 든 스크롤 상자 밖에서 목록 위에 겹친 것'을 떠 있는 것으로 본다. 겹친 것이 여럿이면
  //   차례로 더 아래를 본다.
  function belowFloatingTop(list) {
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
        .find((node) => !node.closest(`.${BUTTON_CLASS}, .${PROMPT_CLASS}`));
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

  function render() {
    const aside = chatAside();
    ensureButton(aside);
    if (!state.own && !aside?.querySelector(`:scope > .${PROMPT_CLASS}`)) aside?.classList.remove(HOST_CLASS);
    syncAnonBlur(aside);
  }

  // ── 익명 투표: 내 채팅창의 투표 채팅 흐리게 ──────────────────────────────
  // 익명 투표가 진행되는 동안 새로 들어오는 채팅 줄만 보고, 투표 명령어로 읽히는 줄에 표식을 단다(닉네임·내용을 CSS 로
  // 흐리게). 이 브라우저의 채팅창에만 걸린다(시청자 각자의 채팅창·치지직 OBS 채팅 위젯은 그대로).
  // 흐린 줄은 투표가 끝나도 그대로 두고, 새 투표를 시작하면 푼다. 줄의 글은 닉네임 단추·배지·확장 표시를 뺀 나머지로 읽는다.
  const BLUR_ATTR = "data-cheese-poll-blur";
  let blurObserver = null;
  let blurAside = null;
  let blurPollId = "";
  function chatRowText(row) {
    const box = row.querySelector('[class*="_chatting_message_"]');
    if (!box) return "";
    const clone = box.cloneNode(true);
    clone.querySelectorAll('button[class*="_nickname_"], [class*="_badge_"], [class*="cheese"], img').forEach((node) => node.remove());
    return clone.textContent.trim();
  }

  function blurRow(row) {
    const poll = state.poll;
    if (!poll || row.hasAttribute(BLUR_ATTR)) return;
    const text = chatRowText(row);
    if (text && ENGINE.parseVote(poll.def, text) >= 0) row.setAttribute(BLUR_ATTR, "");
  }

  function syncAnonBlur(aside) {
    const poll = state.poll;
    const pollId = poll?.id || "";
    if (pollId !== blurPollId) {
      // 다른 투표가 되면 앞 투표에서 흐리게 한 줄을 푼다.
      if (blurPollId) document.querySelectorAll(`[${BLUR_ATTR}]`).forEach((row) => row.removeAttribute(BLUR_ATTR));
      blurPollId = pollId;
    }
    const on = Boolean(state.own && poll?.def.anonymous && ENGINE.isOpen(poll) && aside);
    if (!on) {
      if (blurObserver) {
        blurObserver.disconnect();
        blurObserver = null;
        blurAside = null;
      }
      return;
    }
    if (blurObserver && blurAside === aside) return;
    blurObserver?.disconnect();
    blurAside = aside;
    blurObserver = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (node.nodeType !== 1) continue;
          if (node.matches('[class*="_item_"]')) blurRow(node);
          else node.querySelectorAll?.('[class*="_item_"]').forEach(blurRow);
        }
      }
    });
    blurObserver.observe(aside, { childList: true, subtree: true });
    aside.querySelectorAll('[class*="_item_"]').forEach(blurRow);
  }

  // ── 시작·주소 바뀜·기능 켜고 끄기 ─────────────────────────────────────
  // 빈 배열은 '전부 지웠다'는 뜻이다(설정 화면과 같다). 저장값이 없으면 기본 목록.
  function readBots(value) {
    state.bots = Array.isArray(value) ? new Set(value.map(normalizeBotName).filter(Boolean)) : null;
    state.botNames = Array.isArray(value) ? value.map((name) => String(name || "").trim()).filter(Boolean) : null;
  }

  // 채팅봇으로 보는 닉네임(리모컨 '채팅봇 포함' 말풍선). 저장된 목록이 없으면 기본 목록.
  function botNames() {
    return (state.botNames || [...(globalThis.CheeseChatRecapStore?.DEFAULT_VOD_ROLE_CHAT_BOTS || [])]).slice(0, 200);
  }

  async function loadEnabled() {
    if (!alive()) return;
    try {
      const data = await chrome.storage.local.get([FEATURE_HIDDEN_KEY, BOTS_KEY, REVEAL_KEY, WHEEL_DONATION_KEY]);
      readDonationSettings(data?.[WHEEL_DONATION_KEY]);
      state.revealMode = data?.[REVEAL_KEY] === "instant" ? "instant" : "slot";
      readBots(data?.[BOTS_KEY]);
      state.enabled = data?.[FEATURE_HIDDEN_KEY]?.[FEATURE] === true;
      // cheeseFeatureHidden.chatPollButton: true 면 채팅창 '도구' 버튼 숨김(설정 스위치와 반대 의미)
      state.buttonHidden = data?.[FEATURE_HIDDEN_KEY]?.chatPollButton === true;
      // cheeseFeatureHidden.chatPollButtonIcon: true 면 채팅창 버튼을 아이콘만(글자 '도구' 없이)
      state.buttonIconOnly = data?.[FEATURE_HIDDEN_KEY]?.chatPollButtonIcon === true;
    } catch {
      state.enabled = false;
    }
    await refreshOwnership();
  }

  if (alive()) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes[FEATURE_HIDDEN_KEY]) void loadEnabled();
      if (changes[BOTS_KEY]) readBots(changes[BOTS_KEY].newValue);
      if (changes[WHEEL_DONATION_KEY]) readDonationSettings(changes[WHEEL_DONATION_KEY].newValue);
      if (changes[REVEAL_KEY]) state.revealMode = changes[REVEAL_KEY].newValue === "instant" ? "instant" : "slot";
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
    if (state.own) {
      runAutoRedraws();
      if (state.wheel.donation.on) {
        if (state.wheel.donation.pending) runWheelReroll();
        void recheckDonationSetting();
      }
      render();
    }
  }, 1000);

  // 당첨 뒤 정한 시간 동안 채팅이 없는 당첨자는 자동으로 다시 뽑는다. 대신 뽑을 사람이 없으면 그 당첨자는 멈춘다.
  function runAutoRedraws() {
    const raffle = state.raffle;
    if (!raffle || !state.own) return;
    runSequence();
    const due = RAFFLE.dueRedraws(raffle);
    if (!due.length) return;
    const dueWinners = due.map((index) => raffle.winners[index]);
    // 한 번의 뽑기로 묶는다(OBS 가 한 명씩 차례로 보여 준다). 대신 뽑을 사람이 모자라면 남는 당첨자는 멈춘다.
    const take = Math.min(due.length, RAFFLE.eligibleIds(raffle, state.previous).length);
    if (take) RAFFLE.redrawMany(raffle, due, state.previous, Date.now(), undefined, revealAtFor(take));
    for (const winner of dueWinners) {
      if (raffle.winners.includes(winner)) winner.autoStopped = true;
    }
    afterRaffleChange();
  }

  // 한 명씩 뽑기(자동): 지금 당첨자가 확정되고 잠깐 지나면 다음 한 명.
  function runSequence() {
    const raffle = state.raffle;
    if (!raffle || !state.own) return;
    const due = RAFFLE.seqDueAt(raffle);
    if (!due || Date.now() < due) return;
    RAFFLE.drawNext(raffle, state.previous, Date.now(), undefined, revealAtFor(1));
    afterRaffleChange();
  }

  // 치지직 라이트·다크를 바꾸면 창이 바로 따라가게 알린다. ⚠ 예전에는 상태를 보낼 때만 테마가 실려 가,
  //   표가 들어오기 전까지 창이 예전 테마로 남았다(실기기). html 의 class 만 본다(자주 바뀌지 않는다).
  let sentTheme = "";
  new MutationObserver(() => {
    const theme = document.documentElement.classList.contains("theme_dark") ? "dark" : "light";
    if (theme === sentTheme) return;
    sentTheme = theme;
    if (state.own) broadcast();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

  globalThis.__cheeseChatPoll = { state, startPoll, stopPoll, clearPoll, startRaffle, drawRaffle, clearRaffle, render };
  void loadEnabled();
})();

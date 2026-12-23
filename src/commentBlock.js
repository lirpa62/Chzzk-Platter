// 댓글 사용자 차단 — MAIN world 인젝트.
// 치지직 댓글 API(/comments, nng_comment_api) 응답을 가로채:
//  1) 차단된 userIdHash 의 댓글(및 대댓글)을 응답에서 제거해 페이지가 아예 안 그리게 한다
//     (DOM 필터보다 견고: 렌더 타이밍 무관, '내가 차단한 이용자의 댓글입니다' 도 안 뜸).
//  2) commentId → {userIdHash, nickname} 맵을 content.js(격리 월드)로 postMessage 한다
//     ('사용자 차단' 버튼 주입·팝오버에서 어떤 유저인지 알기 위함).
// content.js 로부터 차단 userIdHash 목록을 postMessage 로 받아 유지한다.
//
// ⚠ MAIN world 라 chrome.storage 직접 접근 불가 → 차단 목록은 content.js 가 보내준다.
(async () => {
  "use strict";

  function isClipEditorContext() {
    const isEditorUrl = (value) => {
      try {
        const url = new URL(value, location.href);
        return (
          url.origin === "https://chzzk.naver.com" &&
          url.pathname.startsWith("/clip-editor")
        );
      } catch {
        return false;
      }
    };
    if (isEditorUrl(location.href)) return true;
    try {
      if (isEditorUrl(window.top.location.href)) return true;
    } catch {}
    return window.top !== window && isEditorUrl(document.referrer);
  }

  if (isClipEditorContext()) return;

  // masterGate.js(ISOLATED, document_start)가 루트에 준비 표시를 세울 때까지 기다린다.
  // 예전의 10ms x 100회(=1초) 고정 폴링은 서비스워커 콜드 스타트가 느리거나 팝업
  // iframe 처럼 비활성 프레임이라 타이머가 clamp 되면 타임아웃됐다.
  // MutationObserver 로 즉시 깨어나게 하고 타임아웃도 10초로 늘린다.
  function masterEnabled() {
    const root = document.documentElement;
    if (!root) return Promise.resolve(true);
    const ready = () => root.dataset.cheesePlatterMasterReady === "1";
    const verdict = () => !root.hasAttribute("data-cheese-platter-disabled");
    if (ready()) return Promise.resolve(verdict());
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        observer.disconnect();
        resolve(verdict());
      };
      const observer = new MutationObserver(() => {
        if (ready()) finish();
      });
      observer.observe(root, {
        attributes: true,
        attributeFilter: [
          "data-cheese-platter-master-ready",
          "data-cheese-platter-disabled",
        ],
      });
      const timer = setTimeout(finish, 10000);
      if (ready()) finish(); // observe 등록 직전에 세팅됐을 수 있다
    });
  }
  // ⚠ 중복 주입 가드는 await 앞에 둔다. await 뒤에 두면 같은 프레임에 스크립트가
  // 두 번 주입됐을 때 두 인스턴스가 모두 게이트를 통과한 뒤에야 가드에 닿아,
  // 그 사이 document 가 교체되면 잘못된 root 를 읽는 경쟁이 생긴다.
  if (window.__cheeseCommentBlockLoaded) return;
  window.__cheeseCommentBlockLoaded = true;

  if (!(await masterEnabled())) return;

  const originalFetch = window.fetch;
  const originalJSONParse = JSON.parse;

  // 댓글 응답 제거용 차단 집합(로컬 전용; nativeBlocked 는 치지직이 플레이스홀더 처리).
  let blockedHashes = new Set();
  // 채팅 메시지 필터용 차단 집합(전체; native 포함 — 채팅에선 무조건 안 보이게).
  let chatBlockedHashes = new Set();

  // ── 채팅 투표(chatPoll.js)로 실시간 채팅 넘기기 ─────────────────────────────
  // 화면에 그려진 줄이 아니라 소켓 메시지(cmd 93101)를 넘겨, 채팅창을 위로 올려 두거나 빨리 흘러가도
  // 놓치지 않는다. 투표가 진행 중일 때만(chatPoll.js 가 켬) 일반 채팅만 넘긴다.
  // 투명 닉네임(치지직 2티어 구독 스텔스 모드)은 이름과 함께 '투명' 표시를 넘긴다. 치지직도 닉네임을 누르면
  //   누구에게나 실제 이름을 보여 주므로, 스트리머 조작 창의 투표자 목록에서만 쓴다(OBS 창·채팅창 카드에는 안 그림).
  let pollFeedOn = false;
  window.addEventListener("message", (e) => {
    if (e.source !== window || e.data?.source !== "cheese-chat-poll" || e.data.type !== "feed") return;
    pollFeedOn = e.data.on === true;
  });
  // ── 채팅 추첨 당첨자 줄 표시 ─────────────────────────────────────────────
  // chatPoll.js 가 당첨자 해시를 넘기면, 채팅 줄의 React props(chatMessage)에서 보낸 사람 해시를 읽어 같은 줄에
  // data-cheese-raffle-winner 를 단다(모양은 chatPoll.css). 이름을 읽지 않으므로 투명 닉네임도 이름을 드러내지 않고
  // 표시된다. 당첨자가 있을 때만, 0.5초마다 채팅창에 그려진 줄(가상 목록이라 수십 줄)만 본다. 같은 줄이 같은
  // 메시지를 들고 있으면 다시 판단하지 않는다(치지직이 줄을 다른 메시지에 다시 쓰면 다시 본다).
  const RAFFLE_WINNER_ATTR = "data-cheese-raffle-winner";
  // 대화(1:1·1:N) 상대 줄도 같은 방식으로 따로 표시한다(모양만 다르게).
  const TALK_PARTNER_ATTR = "data-cheese-talk-partner";
  let raffleWinners = new Set();
  let talkPartners = new Set();
  let raffleMarkTimer = 0;
  let raffleSeen = new WeakMap(); // 줄 → 마지막으로 본 chatMessage
  function reactKey(node, prefix) {
    for (const key in node) if (key.startsWith(prefix)) return key;
    return "";
  }
  function rowChatMessage(row) {
    const propsKey = reactKey(row, "__reactProps$");
    const direct = propsKey ? row[propsKey]?.children?.props?.chatMessage : null;
    if (direct && typeof direct === "object") return direct;
    const fiberKey = reactKey(row, "__reactFiber$");
    let fiber = fiberKey ? row[fiberKey] : null;
    for (let guard = 0; fiber && guard < 40; guard += 1) {
      const mp = fiber.memoizedProps;
      if (mp?.chatMessage && typeof mp.chatMessage === "object") return mp.chatMessage;
      if (mp?.children?.props?.chatMessage && typeof mp.children.props.chatMessage === "object") return mp.children.props.chatMessage;
      fiber = fiber.child;
    }
    return null;
  }
  function chatSenderHash(message) {
    const profile = message?.profile;
    if (profile) {
      try {
        const p = typeof profile === "string" ? originalJSONParse(profile) : profile;
        if (p?.userIdHash) return String(p.userIdHash).toLowerCase();
      } catch {}
    }
    return String(message?.userIdHash || message?.uid || message?.userId || "").toLowerCase();
  }
  function markRaffleWinners() {
    const rows = document.querySelectorAll("[class*='live_chatting_list_item'], #aside-chatting [class*='_item_']");
    for (const row of rows) {
      const message = rowChatMessage(row);
      if (!message || raffleSeen.get(row) === message) continue;
      raffleSeen.set(row, message);
      const sender = chatSenderHash(message);
      const winner = raffleWinners.has(sender);
      if (winner !== row.hasAttribute(RAFFLE_WINNER_ATTR)) row.toggleAttribute(RAFFLE_WINNER_ATTR, winner);
      const talker = talkPartners.has(sender);
      if (talker !== row.hasAttribute(TALK_PARTNER_ATTR)) row.toggleAttribute(TALK_PARTNER_ATTR, talker);
    }
  }
  function setMarked(kind, uids) {
    const set = new Set((Array.isArray(uids) ? uids : []).map((uid) => String(uid).toLowerCase()).filter(Boolean));
    if (kind === "talkers") talkPartners = set;
    else raffleWinners = set;
    raffleSeen = new WeakMap(); // 당첨자·상대가 바뀌면 다시 판단한다
    clearInterval(raffleMarkTimer);
    raffleMarkTimer = 0;
    const attr = kind === "talkers" ? TALK_PARTNER_ATTR : RAFFLE_WINNER_ATTR;
    if (!set.size) {
      for (const row of document.querySelectorAll(`[${attr}]`)) row.removeAttribute(attr);
    }
    if (!raffleWinners.size && !talkPartners.size) return;
    markRaffleWinners();
    raffleMarkTimer = setInterval(markRaffleWinners, 500);
  }
  window.addEventListener("message", (e) => {
    if (e.source !== window || e.data?.source !== "cheese-chat-poll" || (e.data.type !== "winners" && e.data.type !== "talkers")) return;
    try {
      setMarked(e.data.type, e.data.uids);
    } catch {}
  });

  function pollProfile(raw) {
    if (raw && typeof raw === "object") return raw;
    try {
      return originalJSONParse(String(raw || ""));
    } catch {
      return null;
    }
  }
  // 닉네임 앞 배지(역할·구독·시청자 배지: 후원·치트키 등) 주소. 치지직 이미지 주소만, 4개까지.
  const POLL_BADGE_HOST = /^https:\/\/(?:[a-z0-9-]+\.)*(?:pstatic\.net|naver\.net|navercdn\.com)\//i;
  function pollBadges(profile) {
    const urls = [];
    const add = (badge) => {
      const data = badge?.badge && typeof badge.badge === "object" ? badge.badge : badge;
      const url = String(data?.imageUrl || data?.badgeImageUrl || "");
      if (POLL_BADGE_HOST.test(url) && !urls.includes(url) && urls.length < 4) urls.push(url);
    };
    add(profile?.badge);
    add(profile?.streamingProperty?.subscription?.badge);
    for (const badge of Array.isArray(profile?.viewerBadges) ? profile.viewerBadges : []) add(badge);
    return urls;
  }
  // 본문의 {:이름:} 이모티콘 주소(extras.emojis). 치지직 이미지 주소만, 본문에 이모티콘 표시가 있을 때만 넘긴다
  // (당첨자 채팅 모아보기에서 그림으로 그린다).
  function pollEmojis(m, msg) {
    if (!msg.includes("{:")) return null;
    try {
      const extras = typeof m?.extras === "string" ? originalJSONParse(m.extras) : m?.extras;
      const map = extras?.emojis;
      if (!map || typeof map !== "object") return null;
      const out = {};
      let count = 0;
      for (const [key, url] of Object.entries(map)) {
        if (count >= 20) break;
        if (typeof url === "string" && POLL_BADGE_HOST.test(url) && msg.includes(`{:${key}:}`)) {
          out[String(key).slice(0, 40)] = url;
          count += 1;
        }
      }
      return count ? out : null;
    } catch {
      return null;
    }
  }
  // 채팅 후원(룰렛 후원 연동): cmd 93102, msgTypeCode 10, extras(JSON 글자)에 donationId·payAmount·donationType·isAnonymous·
  //   nickname(익명이 아닐 때). ⚠ 실측(2026-12-09): 다시 연결될 때 지난 채팅(cmd 15101)에 몇 초 전 후원이 다시 실려 온다 →
  //   93102 만 넘기고 같은 후원은 donationId 로 거른다(chatWheelEngine). 후원 금액 숨김 방송은 payAmount 가 0 으로 온다.
  //   영상·미션·파티 후원은 넘기지 않는다(채팅 후원만 쓴다).
  function forwardPollDonations(data) {
    const items = [];
    for (const m of data.bdy) {
      if (Number(m?.msgTypeCode ?? m?.messageTypeCode) !== 10) continue;
      const ex = pollProfile(m?.extras);
      if (!ex || String(ex.donationType || "") !== "CHAT") continue;
      const id = String(ex.donationId || "").slice(0, 80);
      if (!id) continue;
      const anon = ex.isAnonymous === true || m?.uid === "anonymous";
      items.push({
        id,
        amount: Number(ex.payAmount) || 0,
        msg: String(m?.msg ?? m?.content ?? "").slice(0, 200),
        nick: anon ? "" : String(ex.nickname || pollProfile(m?.profile)?.nickname || "").slice(0, 40),
        anon,
        time: Number(m?.msgTime ?? m?.messageTime) || Date.now(),
      });
    }
    if (items.length) {
      window.postMessage({ source: "cheese-chat-poll-main", type: "donations", items }, location.origin);
    }
  }
  function forwardPollChats(data) {
    if (data?.cmd === 93102 && Array.isArray(data.bdy)) {
      forwardPollDonations(data);
      return;
    }
    if (!data || data.cmd !== 93101 || !Array.isArray(data.bdy)) return;
    const items = [];
    for (const m of data.bdy) {
      if (Number(m?.msgTypeCode ?? m?.messageTypeCode ?? 1) !== 1) continue;
      const uid = String(m?.uid || m?.userId || "");
      const msg = String(m?.msg ?? m?.content ?? "");
      if (!uid || !msg) continue;
      const profile = pollProfile(m?.profile);
      const code = profile?.streamingProperty?.nicknameColor?.colorCode;
      const transparent = globalThis.CheeseTransparentNick
        ? globalThis.CheeseTransparentNick.isTransparent({ profile })
        : String(code || "").toUpperCase() === "SS001";
      items.push({
        uid,
        msg: msg.slice(0, 300),
        time: Number(m?.msgTime ?? m?.messageTime) || Date.now(),
        role: String(profile?.userRoleCode || ""),
        subscribed: Boolean(profile?.streamingProperty?.subscription),
        subMonths: Number(profile?.streamingProperty?.subscription?.accumulativeMonth) || 0,
        subTier: Number(String(profile?.streamingProperty?.subscription?.tier ?? "").replace(/\D/g, "")) || 0,
        transparent,
        nick: String(profile?.nickname || "").slice(0, 40),
        badges: pollBadges(profile),
        emojis: pollEmojis(m, msg),
      });
    }
    if (items.length) {
      window.postMessage({ source: "cheese-chat-poll-main", type: "chats", items }, location.origin);
    }
  }

  // ── 배지 채팅 모아보기로 숨은 탭 채팅 넘기기 ─────────────────────────────────
  // 증상: 다른 탭을 보는 동안 온 배지 채팅이 모아보기에 거의 없다. 원인: 치지직은 탭이 숨으면 채팅 줄을 그리지 않고
  //   돌아와도 최근 20개쯤만 그리는데, 모아보기는 그려진 줄만 읽는다(실측: 6분에 2,108개 중 20개).
  // - 모아보기가 켜져 있고(multiviewBadgeChat.js 가 켬) 탭이 숨은 동안에만 소켓 메시지를 골라 넘긴다. 무엇을 모을지와
  //   넘길 값은 multiviewAchievementBridge.js feedItem 이 정한다(배지 없는 투명 닉네임의 이름은 넘기지 않는다).
  // - 보이는 동안에는 방금 온 메시지 묶음을 참조로만 잠깐 들고 있는다(해석하지 않는다). 치지직은 받은 채팅을 0.2초마다
  //   조금씩 그려, 숨는 순간 아직 안 그린 것이 남기 때문이다. 숨을 때 이 묶음부터 넘기고, 이미 그려진 것은 받는 쪽이 거른다.
  // - 돌아온 뒤 3초 동안 온 것도 한 번 넘긴다. 받는 쪽은 그 사이 줄로 그려지지 않은 것만 넣는다.
  // - 차단 필터를 거친 뒤에 본다(투표 전달은 필터보다 먼저다).
  const BADGE_FEED_CMDS = new Set([93101, 93102, 15101, 94008]); // 채팅 · 후원 등 · 최근 채팅(다시 연결) · 가림
  const BADGE_FEED_HOLD_MS = 30000;
  const BADGE_FEED_HOLD_MAX = 300;
  const BADGE_FEED_LATE_MS = 3000;
  let badgeFeedOn = false;
  let badgeHeld = []; // [{ at, data }]
  let badgeLateTimer = 0;
  const badgeSentKeys = new Set(); // 넘긴 채팅. 뒤늦게 가려지면 알려 준다
  const badgeRoomChannel = new Map(); // 채팅방(cid) → 채널. 채널을 옮긴 뒤 늦게 온 이전 방 채팅을 가린다

  function badgeChannelOf(cid, info) {
    if (info?.cid) {
      if (cid && cid !== info.cid) return ""; // 다른(이전) 방 채팅
      if (cid) badgeRoomChannel.set(cid, info.channelId);
      return info.channelId;
    }
    const path = location.pathname.match(/^\/live\/([0-9a-f]{32})(?:\/|$)/i)?.[1]?.toLowerCase() || "";
    return badgeRoomChannel.get(cid) || path;
  }

  function sendBadgeFeed(frames, late) {
    const bridge = globalThis.CheeseMultiviewAchievementBridge;
    if (!bridge?.feedItem || !frames.length) return;
    let info = bridge.liveChatInfo();
    if (info?.cid && frames.some((data) => data.cid && String(data.cid) !== info.cid)) info = bridge.liveChatInfo(true);
    const groups = new Map(); // 채널 → 항목
    for (const data of frames) {
      const channelId = badgeChannelOf(String(data.cid || ""), info);
      if (!channelId) continue;
      const items = groups.get(channelId) || [];
      groups.set(channelId, items);
      if (data.cmd === 94008) {
        const key = bridge.messageKey(Number(data.bdy?.messageTime), data.bdy?.userId);
        if (badgeSentKeys.has(key)) items.push({ blind: data.bdy.blindType !== "CANCEL", key });
        continue;
      }
      const recent = data.cmd === 15101;
      const list = recent ? data.bdy?.messageList : data.bdy;
      if (!Array.isArray(list)) continue;
      for (const m of list) {
        const uid = m?.uid ?? m?.userId;
        if (chatBlockedHashes.has(uid) || info?.blocked?.has(uid)) continue;
        let item = null;
        try {
          item = bridge.feedItem(m);
        } catch {}
        if (!item) continue;
        if (recent) item.recent = true;
        items.push(item);
        badgeSentKeys.add(item.key);
        if (badgeSentKeys.size > 500) badgeSentKeys.delete(badgeSentKeys.values().next().value);
      }
    }
    groups.forEach((items, channelId) => {
      if (!items.length) return;
      window.postMessage({ source: "cheese-badge-chat-main", type: "chats", channelId, late, items }, location.origin);
    });
  }

  function takeBadgeChats(data) {
    if (!BADGE_FEED_CMDS.has(data?.cmd)) return;
    if (document.hidden) {
      sendBadgeFeed([data], false);
      return;
    }
    const now = Date.now();
    badgeHeld.push({ at: now, data });
    while (badgeHeld.length > BADGE_FEED_HOLD_MAX || badgeHeld[0].at < now - BADGE_FEED_HOLD_MS) badgeHeld.shift();
  }

  function flushBadgeHeld(late) {
    const frames = badgeHeld.map((entry) => entry.data);
    if (!late) badgeHeld = [];
    sendBadgeFeed(frames, late);
  }

  document.addEventListener("visibilitychange", () => {
    clearTimeout(badgeLateTimer);
    if (!badgeFeedOn) return;
    if (document.hidden) flushBadgeHeld(false);
    else badgeLateTimer = setTimeout(() => flushBadgeHeld(true), BADGE_FEED_LATE_MS);
  });

  window.addEventListener("message", (e) => {
    if (e.source !== window || e.data?.source !== "cheese-badge-chat" || e.data.type !== "feed" || e.data.vod) return;
    badgeFeedOn = e.data.on === true;
    if (badgeFeedOn) return;
    clearTimeout(badgeLateTimer);
    badgeHeld = [];
  });

  window.addEventListener("message", (e) => {
    if (e.source !== window) return;
    const d = e.data;
    if (!d || d.source !== "cheese-comment-block") return;
    if (d.type === "set-blocked") {
      if (Array.isArray(d.hashes)) blockedHashes = new Set(d.hashes);
      if (Array.isArray(d.chatHashes))
        chatBlockedHashes = new Set(d.chatHashes);
    }
  });

  function isCommentApiUrl(url) {
    const u = String(url || "");
    return u.includes("/comments") && u.includes("nng_comment_api");
  }

  // 채팅 닉네임 클릭 시 뜨는 프로필 카드 API. 응답의 userIdHash/nickname 을 content.js 로
  // 보내, 채팅 프로필 팝오버에 '사용자 차단' 항목을 주입할 때 대상 유저를 식별한다.
  function isProfileCardUrl(url) {
    return String(url || "").includes("/profile-card");
  }
  function emitProfile(data) {
    const c = data?.content;
    if (!c || !c.userIdHash) return;
    window.postMessage(
      {
        source: "cheese-comment-block",
        type: "profile",
        userIdHash: String(c.userIdHash),
        nickname: String(c.nickname || ""),
        // 채팅 대화 '대화하기'(내 방송)에 쓰는 값. 채팅 투표와 같은 방법으로 읽는다(없으면 빈 값).
        role: String(c.userRoleCode || ""),
        subscribed: Boolean(c.streamingProperty?.subscription),
        subMonths: Number(c.streamingProperty?.subscription?.accumulativeMonth) || 0,
        transparent: globalThis.CheeseTransparentNick
          ? Boolean(globalThis.CheeseTransparentNick.isTransparent({ profile: c }))
          : String(c.streamingProperty?.nicknameColor?.colorCode || "").toUpperCase() === "SS001",
        badges: pollBadges(c),
      },
      "*",
    );
  }

  // ── 채팅 메시지 필터(라이브 WebSocket + VOD 채팅) ─────────────────────────
  // 라이브 채팅은 WebSocket 텍스트라 네트워크 훅으로 못 잡고, 페이지가 그 텍스트를
  // JSON.parse 로 해석하는 지점을 가로채 차단 유저 메시지를 배열에서 제거한다(치지직
  // 실측 방식). VOD 채팅은 /videos/{no}/chats HTTP 응답이라 fetch/XHR 훅에서 처리.
  JSON.parse = function (text, reviver) {
    const data = originalJSONParse(text, reviver);
    if (pollFeedOn) {
      try {
        forwardPollChats(data);
      } catch {}
    }
    if (chatBlockedHashes.size) filterBlockedChats(data);
    if (badgeFeedOn) {
      try {
        takeBadgeChats(data);
      } catch {}
    }
    return data;
  };

  function filterBlockedChats(data) {
    try {
      if (data && typeof data === "object") {
        // 실시간 채팅(cmd 93101): bdy 배열, msg.uid = userIdHash.
        if (
          chatBlockedHashes.size &&
          data.cmd === 93101 &&
          Array.isArray(data.bdy)
        ) {
          data.bdy = data.bdy.filter((m) => !chatBlockedHashes.has(m?.uid));
        }
        // 과거 채팅 내역(cmd 15101): bdy.messageList, msg.userId 또는 profile 내 userIdHash.
        else if (
          chatBlockedHashes.size &&
          data.cmd === 15101 &&
          data.bdy &&
          Array.isArray(data.bdy.messageList)
        ) {
          data.bdy.messageList = data.bdy.messageList.filter((m) => {
            let uid = m?.userId;
            if (!uid && m?.profile) {
              try {
                uid = originalJSONParse(m.profile).userIdHash;
              } catch {}
            }
            return !chatBlockedHashes.has(uid);
          });
        }
        // 다시보기 채팅(/videos/{no}/chats) 응답. ⚠ 플레이어가 fetch/XHR 원본을 캡처해
        // 네트워크 훅을 우회하지만(실측: XHR getter 교체까지 해도 화면 그대로),
        // responseType='' 이라 텍스트를 직접 JSON.parse 하는 순간은 못 피한다 — 여기서
        // 페이로드 형태(content.videoChats/previousVideoChats)로 감지해 필터한다.
        else if (
          data.content &&
          (Array.isArray(data.content.videoChats) ||
            Array.isArray(data.content.previousVideoChats))
        ) {
          filterVodChat(data);
        }
      }
    } catch {
      // 실패 시 원본 유지.
    }
  }

  // VOD 채팅에서 실제 차단 대상의 hash→녹화 닉네임만 content.js 로 보낸다.
  // 모든 시청자의 닉네임을 매 응답마다 수집하면 긴 다시보기에서 집합과 Map이 계속
  // 커지고, 채팅 배열을 필터와 수집으로 두 번 순회하게 된다.
  const sentVodNickKeys = new Set();
  function emitVodNickPairs(pairs) {
    if (pairs.length) {
      window.postMessage(
        { source: "cheese-comment-block", type: "vod-nicks", pairs },
        "*",
      );
    }
  }

  // VOD 채팅 응답(/videos/{no}/chats) 필터. content.js 응답을 새로 만들지 여부(changed) 반환.
  const VOD_CHAT_URL_RE =
    /^https:\/\/api\.chzzk\.naver\.com\/service\/v\d+\/videos\/\d+\/chats(?:[/?#]|$)/i;
  function isVodChatUrl(url) {
    return VOD_CHAT_URL_RE.test(String(url || ""));
  }
  // VOD 채팅 메시지의 userIdHash 추출. ⚠ 실측(vod.js): hash 는 m.userIdHash 가 아니라
  // m.profile(JSON 문자열) 안의 userIdHash 에 있는 경우가 많다. profile 우선, 없으면
  // m.userIdHash 폴백.
  function vodChatHash(m) {
    if (m?.profile) {
      try {
        const p =
          typeof m.profile === "string"
            ? originalJSONParse(m.profile)
            : m.profile;
        if (p?.userIdHash) return String(p.userIdHash);
      } catch {}
    }
    return m?.userIdHash ? String(m.userIdHash) : "";
  }
  function filterVodChat(data) {
    let changed = false;
    const pairs = [];
    const c = data?.content;
    if (!c || typeof c !== "object") return false;
    const keepUnblocked = (m) => {
      if (!m) return false;
      const hash = vodChatHash(m);
      if (!hash || !chatBlockedHashes.has(hash)) return true;
      if (m.profile) {
        try {
          const profile =
            typeof m.profile === "string"
              ? originalJSONParse(m.profile)
              : m.profile;
          const nick = String(profile?.nickname || "").trim();
          const key = nick ? `${hash}\n${nick}` : "";
          if (key && !sentVodNickKeys.has(key)) {
            sentVodNickKeys.add(key);
            pairs.push([hash, nick]);
          }
        } catch {}
      }
      return false;
    };
    if (Array.isArray(c.previousVideoChats)) {
      const before = c.previousVideoChats.length;
      c.previousVideoChats = c.previousVideoChats.filter(keepUnblocked);
      if (c.previousVideoChats.length !== before) changed = true;
    }
    if (Array.isArray(c.videoChats)) {
      const before = c.videoChats.length;
      c.videoChats = c.videoChats.filter(keepUnblocked);
      if (c.videoChats.length !== before) changed = true;
    }
    emitVodNickPairs(pairs);
    return changed;
  }

  // 댓글 응답에서 (a) 차단 유저 댓글 제거 (b) commentId→user 맵 수집.
  // 반환: { changed, map:[{commentId,userIdHash,nickname}] }
  function processCommentPayload(payload) {
    const map = [];
    let changed = false;

    const walk = (arr) => {
      if (!Array.isArray(arr)) return arr;
      const kept = [];
      for (const item of arr) {
        const user = item?.user;
        const comment = item?.comment;
        const hash = user?.userIdHash;
        const commentId = comment?.commentId;
        if (hash && commentId != null) {
          map.push({
            commentId: String(commentId),
            userIdHash: String(hash),
            nickname: String(user?.userNickname || "").trim(),
            // 치지직 자체 차단 여부. true 면 content.js 가 그 댓글 DOM 을 '내가 차단한
            // 이용자' 플레이스홀더로 교체한다(다시보기는 치지직 프론트가 그리지만
            // 커뮤니티는 안 그려 원본이 노출됐다 → 양쪽 일관되게 우리가 처리).
            privateUserBlock: !!user?.privateUserBlock,
          });
        }
        // 차단 유저면 제거(대댓글 통째로 사라짐 — 원 댓글이 차단이면 스레드 제거).
        if (hash && blockedHashes.has(String(hash))) {
          changed = true;
          continue;
        }
        // 대댓글 재귀 필터.
        if (Array.isArray(item?.replyComments)) {
          const before = item.replyComments.length;
          item.replyComments = walk(item.replyComments);
          if (item.replyComments.length !== before) changed = true;
        }
        kept.push(item);
      }
      return kept;
    };

    const content = payload?.content;
    if (content) {
      if (Array.isArray(content.comments?.data)) {
        content.comments.data = walk(content.comments.data);
      }
      if (Array.isArray(content.bestComments)) {
        content.bestComments = walk(content.bestComments);
      }
    }
    return { changed, map };
  }

  function emitMap(map) {
    if (!map.length) return;
    window.postMessage(
      { source: "cheese-comment-block", type: "comment-map", map },
      "*",
    );
  }

  // fetch 훅.
  window.fetch = async function (input, init) {
    const url =
      typeof input === "string"
        ? input
        : input && input.url
          ? input.url
          : "";
    const response = await originalFetch.apply(this, arguments);
    // 프로필 카드: 응답은 안 건드리고 데이터만 흘려보낸다.
    if (isProfileCardUrl(url)) {
      try {
        const data = originalJSONParse(await response.clone().text());
        emitProfile(data);
      } catch {}
      return response;
    }
    // VOD 채팅(fetch 경로): 차단 유저 메시지 제거 후 반환.
    if (isVodChatUrl(url) && chatBlockedHashes.size) {
      try {
        const data = originalJSONParse(await response.clone().text());
        if (filterVodChat(data)) {
          return new Response(JSON.stringify(data), {
            status: response.status,
            statusText: response.statusText,
            headers: response.headers,
          });
        }
      } catch {}
      return response;
    }
    if (!isCommentApiUrl(url)) return response;
    try {
      const clone = response.clone();
      const text = await clone.text();
      const data = originalJSONParse(text);
      const { changed, map } = processCommentPayload(data);
      emitMap(map);
      if (changed) {
        const body = JSON.stringify(data);
        return new Response(body, {
          status: response.status,
          statusText: response.statusText,
          headers: response.headers,
        });
      }
    } catch {
      // 파싱 실패 시 원본 응답 그대로.
    }
    return response;
  };

  // XHR 훅(페이지가 XHR 로 댓글을 부를 수도 있음).
  const XHR = window.XMLHttpRequest;
  if (typeof XHR === "function") {
    const open = XHR.prototype.open;
    const send = XHR.prototype.send;
    // 네이티브 responseText/response getter(원본 응답 읽기용).
    const rtDesc = Object.getOwnPropertyDescriptor(
      XHR.prototype,
      "responseText",
    );
    const rDesc = Object.getOwnPropertyDescriptor(XHR.prototype, "response");
    XHR.prototype.open = function (method, url) {
      this.__cheeseCommentUrl = isCommentApiUrl(url) ? String(url) : "";
      this.__cheeseProfileUrl = isProfileCardUrl(url) ? String(url) : "";
      this.__cheeseVodChatUrl = isVodChatUrl(url) ? String(url) : "";
      return open.apply(this, arguments);
    };
    XHR.prototype.send = function () {
      if (this.__cheeseProfileUrl) {
        const xhr = this;
        xhr.addEventListener("load", function () {
          try {
            if (xhr.responseText) emitProfile(originalJSONParse(xhr.responseText));
          } catch {}
        });
      }
      // 차단 대상이 없으면 응답을 건드릴 이유가 없다. 특히 Firefox는 네이티브 XHR의
      // read-only response/responseText 재정의를 더 엄격하게 처리할 수 있으므로, 빈 목록
      // 상태에서도 getter 를 덮어쓰면 다시보기 채팅 요청 자체가 중단될 수 있다.
      const vodResponseType = String(this.responseType || "");
      const canPatchVodResponse =
        this.__cheeseVodChatUrl &&
        chatBlockedHashes.size > 0 &&
        (vodResponseType === "" ||
          vodResponseType === "text" ||
          vodResponseType === "json") &&
        typeof rDesc?.get === "function" &&
        (vodResponseType === "json" || typeof rtDesc?.get === "function");
      if (canPatchVodResponse) {
        // ⚠ addEventListener("load") 로 응답을 교체하면, 페이지 핸들러가 먼저 실행돼 원본을
        // 읽어버려 소용없다(실측: 필터 changed:true 인데도 화면엔 그대로). 대신 이 인스턴스의
        // responseText/response getter 를 '미리' 지연 필터 방식으로 교체한다 — 누가 언제
        // 읽든 최초 접근 시 원본을 읽어 필터한 값을 캐시해 반환한다.
        const xhr = this;
        let cachedText = null; // 필터된 응답 문자열 캐시(1회 계산).
        let cachedData = null;
        let computed = false;
        const computeFiltered = () => {
          if (computed) return;
          computed = true;
          try {
            const responseType = String(xhr.responseType || "");
            let raw = "";
            let data = null;
            if (responseType === "json") {
              data = rDesc.get.call(xhr);
              if (!data || typeof data !== "object") return;
            } else {
              raw = rtDesc.get.call(xhr); // 원본 responseText
              if (!raw) return;
              data = originalJSONParse(raw);
            }
            if (chatBlockedHashes.size && filterVodChat(data)) {
              cachedData = data;
              cachedText = JSON.stringify(data);
            } else {
              cachedData = data;
              cachedText = raw; // text 응답은 원본 그대로, json 응답은 cachedData 사용
            }
          } catch {
            cachedText = null; // 실패 시 각 getter 가 네이티브 원본으로 폴백
            cachedData = null;
          }
        };
        try {
          // responseText 는 responseType=""/"text" 에서만 읽을 수 있다. json/blob 등에서
          // 접근하면 Firefox가 InvalidStateError를 던지므로 타입에 맞는 getter만 설치한다.
          if (vodResponseType !== "json") {
            Object.defineProperty(xhr, "responseText", {
              configurable: true,
              get() {
                if (xhr.readyState !== 4) return rtDesc.get.call(xhr);
                computeFiltered();
                return cachedText != null ? cachedText : rtDesc.get.call(xhr);
              },
            });
          }
          Object.defineProperty(xhr, "response", {
            configurable: true,
            get() {
              if (xhr.readyState !== 4) return rDesc.get.call(xhr);
              computeFiltered();
              if (xhr.responseType === "json") {
                return cachedData != null ? cachedData : rDesc.get.call(xhr);
              }
              return cachedText != null ? cachedText : rDesc.get.call(xhr);
            },
          });
        } catch {
          // Firefox 등에서 인스턴스 getter 재정의가 거부되어도 아래 원본 send는 실행한다.
          // 전역 JSON.parse 훅이 VOD 채팅 필터의 폴백 역할을 한다.
        }
      }
      if (this.__cheeseCommentUrl) {
        const xhr = this;
        xhr.addEventListener("load", function () {
          try {
            const raw = xhr.responseText;
            if (!raw) return;
            const data = originalJSONParse(raw);
            const { changed, map } = processCommentPayload(data);
            emitMap(map);
            if (changed) {
              const filtered = JSON.stringify(data);
              Object.defineProperty(xhr, "responseText", {
                configurable: true,
                get: () => filtered,
              });
              Object.defineProperty(xhr, "response", {
                configurable: true,
                get: () => (xhr.responseType === "json" ? data : filtered),
              });
            }
          } catch {
            // 원본 응답 유지.
          }
        });
      }
      return send.apply(this, arguments);
    };
  }

  // 로드 완료를 알려 content.js 가 초기 차단 목록을 보내게 한다.
  window.postMessage({ source: "cheese-comment-block", type: "ready" }, "*");
})();

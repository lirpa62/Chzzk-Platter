// 멀티뷰 채팅 칸의 업적 배지 ID 표시 (MAIN world).
// 치지직 채팅창은 업적 배지(치지직 컵·치스티벌 등)를 이미지로 그리지 않는다. 배지 ID 는
// 채팅 메시지 데이터(profile.streamingProperty.activatedAchievementBadgeIds)에만 있고,
// 배지 모아 챗도 이 ID 로 매핑 표(achievementBadgeMap.js)에서 이미지를 찾는다.
// React 데이터는 격리 월드(multiviewBadgeChat.js)에서 보이지 않으므로, 여기서 채팅 줄에
// 배지 ID 를 속성으로 남기고 격리 월드가 그 속성을 읽는다.
((root) => {
  "use strict";

  const ATTR = "data-cheese-achievement-badge-id";
  // multiviewBadgeChat.js 의 하이라이터와 같은 기준으로 줄을 정한다(같은 요소에 표시).
  const MESSAGE_SELECTOR =
    '[class*="_chatting_message_"], [class*="chatting_message_container"]';
  const ROW_SELECTOR =
    '[class*="live_chatting_list_item"], [class*="vod_chatting_item"], [class*="_item_"]';
  const ID_RE = /^[A-Za-z0-9_.:-]{1,80}$/;

  function reactValue(node, prefix) {
    const key = Object.keys(node).find((name) => name.startsWith(prefix));
    return key ? node[key] : null;
  }

  // 줄 자신의 props 또는 자식 방향 fiber 에서만 찾는다(chatTimestamp.js 와 같다).
  // ⚠ 부모 방향으로 올라가면 이웃 줄·목록 단위의 다른 메시지를 잡을 수 있다.
  function chatMessageOf(element) {
    const direct = reactValue(element, "__reactProps$")?.children?.props?.chatMessage;
    if (direct && typeof direct === "object") return direct;
    let fiber = reactValue(element, "__reactFiber$");
    for (let guard = 0; fiber && guard < 60; guard += 1) {
      const props = fiber.memoizedProps;
      const message = props?.chatMessage || props?.children?.props?.chatMessage;
      if (message && typeof message === "object") return message;
      fiber = fiber.child;
    }
    return null;
  }

  // 배지 모아 챗의 getFirstActivatedAchievementBadgeId 와 같다(첫 번째 활성 배지 하나).
  function achievementBadgeId(chatMessage) {
    let profile = chatMessage?.profile;
    if (typeof profile === "string") {
      try {
        profile = JSON.parse(profile);
      } catch {
        profile = null;
      }
    }
    const ids = profile?.streamingProperty?.activatedAchievementBadgeIds;
    const id = String(Array.isArray(ids) ? ids[0] || "" : "").trim();
    return ID_RE.test(id) ? id : "";
  }

  function stampRow(row) {
    let id = "";
    try {
      id = achievementBadgeId(chatMessageOf(row));
    } catch {}
    if (id) {
      if (row.getAttribute(ATTR) !== id) row.setAttribute(ATTR, id);
    } else if (row.hasAttribute(ATTR)) {
      row.removeAttribute(ATTR);
    }
  }

  function stampWithin(node) {
    if (!(node instanceof Element)) return;
    const messages = node.matches(MESSAGE_SELECTOR)
      ? [node]
      : [...node.querySelectorAll(MESSAGE_SELECTOR)];
    const own = node.closest?.(MESSAGE_SELECTOR);
    if (own) messages.push(own);
    for (const message of messages) {
      const row = message.closest(ROW_SELECTOR);
      if (row) stampRow(row);
    }
  }

  // ── 후원·구독·미션 카드의 보낸 사람 역할(라이브·다시보기 본 페이지, 채팅 팝업) ──
  // 치지직 후원 카드는 닉네임 버튼·역할 배지 그림 없이 그린다(2026-11 실측 _container_120bf_). 배지 채팅 모아보기
  // (격리 월드)가 방장·매니저·운영자·인증 마크 사람의 카드를 모을 수 있게 메시지 데이터의 역할을 줄에 남긴다.
  // 판정은 배지 모아 챗 extractRoleInfo·resolveVerifiedMark 와 같다.
  const ROLE_ATTR = "data-cheese-chat-role";
  const MARK_ATTR = "data-cheese-chat-mark";
  const SPECIAL_SELECTOR = '[class*="_is_donation_"], [class*="_is_subscription_"], [class*="_is_mission_"]';
  const MARK_TYPES = { PARTNER: "partner", CHALLENGER: "challenger", OFFICIAL: "official" };

  function parsedProfile(chatMessage) {
    let profile = chatMessage?.profile;
    if (typeof profile === "string") {
      try {
        profile = JSON.parse(profile);
      } catch {
        profile = null;
      }
    }
    return profile && typeof profile === "object" ? profile : null;
  }

  function senderRole(profile) {
    const code = String(profile?.userRoleCode || "").toLowerCase();
    const badgeUrl = String(profile?.badge?.imageUrl || "");
    if (/operator|admin|staff/.test(code) || badgeUrl.includes("/icon/owner.png")) return "operator";
    if (code.includes("streamer") || code.includes("owner") || code.includes("broadcaster")) return "streamer";
    if (code.includes("manager")) return "manager";
    return "";
  }

  // 인증 마크 종류. ⚠ 예전 다시보기 데이터는 verifiedMark:true 에 종류(verifiedMarkType)가 null 이다(2026-12-21 실측,
  //   15736116 6:20 파트너의 후원·채팅). 치지직은 종류로만 마크를 그려 화면에 마크가 없어 모아보기에서 빠졌다.
  //   확장의 다른 곳(verifiedMark.js 의 kind)처럼 종류 없는 예전 마크는 파트너로 본다(MAIN 이라 그 모듈은 못 쓴다).
  function markOf(type, verified) {
    return MARK_TYPES[String(type || "").toUpperCase()] || (verified === true || verified === "true" ? "partner" : "");
  }
  function senderMark(profile) {
    return markOf(profile?.verifiedMarkType, profile?.verifiedMark);
  }

  function setAttr(row, name, value) {
    if (value) {
      if (row.getAttribute(name) !== value) row.setAttribute(name, value);
    } else if (row.hasAttribute(name)) {
      row.removeAttribute(name);
    }
  }

  // ── 구독권 선물 받는 사람의 역할 ──
  // 구독권 선물(messageTypeCode 12) 데이터에는 받는 사람 해시·닉네임·인증 마크만 있고 역할 값이 없다(2026-12 실측,
  // 다시보기 15203654 2:26:55 익명 선물: 받는 사람은 22초 전에 채팅한 매니저). 그래서 일반 채팅에서 본 사람의 역할을
  // userIdHash 로 이 페이지 안에서만 기억해 두고, 선물 카드 줄에 받는 사람 역할을 남긴다. 저장하지 않는다.
  // ⚠ 이름이 아니라 해시로 찾는다(투명 닉네임 이름은 비교하지 않는다). 받는 사람 채팅을 아직 못 봤으면 빠진다.
  // 역할은 채널마다 다르므로 주소(경로)가 바뀌면 비운다(SPA 로 다른 채널에 가도 이어 쓰지 않는다).
  const RECEIVER_ROLE_ATTR = "data-cheese-chat-receiver-role";
  const ROLE_MEMORY_LIMIT = 3000;
  const roleByUser = new Map(); // userIdHash → "streamer" | "manager" | "operator"
  let roleMemoryPath = "";
  function roleMemory() {
    const path = String(root.location?.pathname || "");
    if (path !== roleMemoryPath) {
      roleByUser.clear();
      roleMemoryPath = path;
    }
    return roleByUser;
  }

  function senderHash(chatMessage, profile) {
    const hash = String(
      chatMessage?.userIdHash || chatMessage?.user?.userIdHash || profile?.userIdHash || chatMessage?.uid || "",
    ).trim().toLowerCase();
    return hash && hash !== "anonymous" ? hash.slice(0, 80) : "";
  }

  function parsedExtras(chatMessage) {
    let extras = chatMessage?.extras;
    if (typeof extras === "string") {
      try {
        extras = JSON.parse(extras);
      } catch {
        extras = null;
      }
    }
    return extras && typeof extras === "object" ? extras : null;
  }

  function receiverHash(chatMessage) {
    const hash = String(parsedExtras(chatMessage)?.receiverUserIdHash || "").trim().toLowerCase();
    return hash && hash !== "anonymous" ? hash.slice(0, 80) : "";
  }

  // 채팅 한 줄의 보낸 사람 역할을 기억한다. 프로필이 있는데 역할이 없으면(역할이 풀림) 지운다.
  function rememberRole(chatMessage) {
    const profile = parsedProfile(chatMessage);
    if (!profile) return;
    const hash = senderHash(chatMessage, profile);
    if (!hash) return;
    const memory = roleMemory();
    const role = senderRole(profile);
    memory.delete(hash);
    if (!role) return;
    memory.set(hash, role);
    while (memory.size > ROLE_MEMORY_LIMIT) memory.delete(memory.keys().next().value);
  }

  function receiverRole(chatMessage) {
    const hash = receiverHash(chatMessage);
    return hash ? roleMemory().get(hash) || "" : "";
  }

  // 구독권 선물 받는 사람의 인증 마크(데이터). 새 데이터는 카드에 마크 그림이 있지만, 예전 데이터(receiverVerifiedMark 만)는
  // 치지직이 그리지 않아 데이터로 남긴다(같은 15736116 6:20:31 일반 시청자가 파트너에게 준 선물).
  const RECEIVER_MARK_ATTR = "data-cheese-chat-receiver-mark";
  function receiverMark(chatMessage) {
    const extras = parsedExtras(chatMessage);
    return extras ? markOf(extras.receiverVerifiedMarkType, extras.receiverVerifiedMark) : "";
  }

  function stampSpecialRow(row) {
    let message = null;
    try {
      message = chatMessageOf(row);
    } catch {}
    const profile = parsedProfile(message);
    rememberRole(message);
    setAttr(row, ROLE_ATTR, senderRole(profile));
    setAttr(row, MARK_ATTR, senderMark(profile));
    setAttr(row, RECEIVER_ROLE_ATTR, receiverRole(message));
    setAttr(row, RECEIVER_MARK_ATTR, receiverMark(message));
  }

  function stampSpecialWithin(node) {
    if (!(node instanceof Element)) return;
    const cards = node.matches(SPECIAL_SELECTOR) ? [node] : [...node.querySelectorAll(SPECIAL_SELECTOR)];
    for (const card of cards) {
      const row = card.closest(ROW_SELECTOR);
      // 모아보기 패널 안 사본(React 데이터 없음)은 건너뛴다.
      if (row && !row.closest(".cheese-mv-badge-chat-popover")) stampSpecialRow(row);
    }
  }

  // ── 다시보기 채팅 줄의 재생 시점(playerMessageTime, ms) ──
  // 배지 채팅 모아보기가 다시보기에서 채팅을 모을 때 '지금 영상 위치'가 아니라 그 채팅의 재생 시점으로 시간을 쓰고
  // 순서대로 끼워 넣는다. 채팅창을 위로 스크롤해 지난 채팅이 불려 와도 제자리에 들어간다(2026-11 실측: 다시보기
  // chatMessage 에 playerMessageTime 이 있다).
  const PLAY_ATTR = "data-cheese-chat-play-ms";
  function readMessage(row) {
    try {
      return chatMessageOf(row);
    } catch {
      return null;
    }
  }
  function stampPlayTime(row, message = readMessage(row)) {
    const ms = Number(message?.playerMessageTime);
    const value = Number.isFinite(ms) && ms >= 0 ? String(Math.round(ms)) : "";
    setAttr(row, PLAY_ATTR, value);
  }
  // node 안팎의 채팅 줄(일반 채팅·후원 카드). 우리 모아보기 패널 안 사본은 뺀다.
  function chatRowsWithin(node) {
    const element = node instanceof Element ? node : node?.parentElement;
    const rows = new Set();
    if (!element) return rows;
    const own = element.closest(MESSAGE_SELECTOR)?.closest(ROW_SELECTOR);
    if (own) rows.add(own);
    if (element.matches(ROW_SELECTOR) && element.querySelector(MESSAGE_SELECTOR)) rows.add(element);
    element.querySelectorAll(MESSAGE_SELECTOR).forEach((message) => {
      const row = message.closest(ROW_SELECTOR);
      if (row) rows.add(row);
    });
    // ⚠ 후원·구독·구독권 선물 카드는 채팅 메시지 칸(_chatting_message_)이 없다. 예전에는 이 카드에 재생 시점을
    //   달지 않아 모아보기가 지금 영상 위치로 어림했고, 채팅창보다 뒤에 놓였다(실측: 구독권 선물 1452.5초가
    //   1462.6초 채팅 뒤로 감).
    const ownCard = element.closest(SPECIAL_SELECTOR)?.closest(ROW_SELECTOR);
    if (ownCard) rows.add(ownCard);
    if (element.matches(ROW_SELECTOR) && element.querySelector(SPECIAL_SELECTOR)) rows.add(element);
    element.querySelectorAll(SPECIAL_SELECTOR).forEach((card) => {
      const row = card.closest(ROW_SELECTOR);
      if (row) rows.add(row);
    });
    rows.forEach((row) => {
      if (row.closest(".cheese-mv-badge-chat-popover")) rows.delete(row);
    });
    return rows;
  }
  // 줄마다 메시지 데이터를 한 번 읽어 보낸 사람 역할을 기억하고 표식을 단다. 인증 마크도 남긴다: 종류 없는 예전 마크는
  // 화면에 그림이 없어(senderMark 참고) 일반 채팅도 데이터로만 알 수 있다.
  function stampRowsWithin(node, stamp) {
    chatRowsWithin(node).forEach((row) => {
      const message = readMessage(row);
      rememberRole(message);
      if (message) setAttr(row, MARK_ATTR, senderMark(parsedProfile(message)));
      stamp(row, message);
    });
  }
  function stampPlayWithin(node) {
    stampRowsWithin(node, stampPlayTime);
  }

  // ── 라이브 채팅 줄의 메시지 시각(chatMessage.time, ms) ──
  // 라이브 채팅창을 위로 스크롤하면 치지직이 지난 채팅을 불러와 그리고, 아래로 내리면 지웠다가 다시 올리면 같은 채팅을
  // 새 요소로 또 그린다(2026-11-30 실측: 13줄 ↔ 50줄). 배지 채팅 모아보기가 같은 채팅을 알아보고 시각 순서로
  // 넣을 수 있게 메시지 시각을 줄에 남긴다(실측: 라이브·끝난 방송 chatMessage 에 time·user·key 가 있다).
  const MSG_TIME_ATTR = "data-cheese-chat-msg-ms";
  function stampMessageTime(row, message = readMessage(row)) {
    const ms = Number(message?.time ?? message?.msgTime ?? message?.messageTime);
    setAttr(row, MSG_TIME_ATTR, Number.isFinite(ms) && ms > 0 ? String(Math.round(ms)) : "");
  }
  function stampMessageTimeWithin(node) {
    stampRowsWithin(node, stampMessageTime);
  }

  const api = { ATTR, ROLE_ATTR, MARK_ATTR, RECEIVER_ROLE_ATTR, RECEIVER_MARK_ATTR, PLAY_ATTR, MSG_TIME_ATTR, stampPlayTime, stampMessageTime,
    achievementBadgeId, chatMessageOf, stampRow, senderRole, senderMark, stampSpecialRow, rememberRole, receiverRole, receiverMark,
    stampPlayWithin, stampMessageTimeWithin, stampSpecialWithin };
  root.CheeseMultiviewAchievementBridge = api;
  if (typeof module === "object" && module.exports) module.exports = api;

  const win = root.window;
  if (!win || win.location?.origin !== "https://chzzk.naver.com") return;
  // 맨 위 창(라이브·다시보기·채팅 팝업): 채팅창이 생길 때마다 붙어 후원 카드에 역할을 남긴다. 페이지는 SPA 라
  // 1초마다 채팅창(aside)을 찾고, 붙은 채팅창의 추가 줄만 본다(문서 전체를 지켜보지 않는다).
  if (win === win.top) {
    const watched = new WeakSet();
    // ⚠ 채팅 줄(보낸 사람 역할 기억)을 먼저 보고 선물 카드에 받는 사람 역할을 단다.
    const observer = new win.MutationObserver((mutations) => {
      for (const mutation of mutations) {
        // 다시보기 채팅: 줄이 새로 그려지거나 안 내용이 바뀌면(같은 줄에 다른 채팅) 재생 시점을 다시 단다.
        if (mutation.target.closest?.("aside#vod-aside")) {
          stampPlayWithin(mutation.target);
          mutation.addedNodes.forEach(stampPlayWithin);
        } else if (mutation.target.closest?.("aside#aside-chatting")) {
          // 라이브: 새로 그려진 줄에 메시지 시각.
          mutation.addedNodes.forEach(stampMessageTimeWithin);
        }
        mutation.addedNodes.forEach(stampSpecialWithin);
      }
    });
    const attach = () => {
      win.document.querySelectorAll("aside#aside-chatting, aside#vod-aside").forEach((aside) => {
        if (watched.has(aside)) return;
        watched.add(aside);
        observer.observe(aside, { childList: true, subtree: true });
        if (aside.id === "vod-aside") stampPlayWithin(aside);
        else stampMessageTimeWithin(aside);
        stampSpecialWithin(aside);
      });
    };
    attach();
    const timer = win.setInterval(attach, 1000);
    win.addEventListener("pagehide", () => {
      win.clearInterval(timer);
      observer.disconnect();
    }, { once: true });
    return;
  }
  // 멀티뷰 칸 설정. 치지직 페이지 위 멀티뷰는 같은 탭·같은 출처의 sessionStorage 에 칸 주소
  // 키로 넘긴다(⚠ window.name 은 치지직 스크립트가 비운다). 예전 방식(iframe 이름·주소 쿼리)도 읽는다.
  function multiviewFrameParams() {
    const params = new URLSearchParams(win.location.search);
    if (win.top === win) return params;
    const apply = (raw) => {
      if (typeof raw !== "string" || !raw) return;
      const data = JSON.parse(raw);
      for (const [key, value] of Object.entries(data || {})) {
        if (key.startsWith("cheeseMulti") && typeof value === "string") params.set(key, value);
      }
    };
    try {
      const name = String(win.name || "");
      if (name.startsWith("cheese-multiview:")) apply(name.slice("cheese-multiview:".length));
    } catch {}
    try {
      apply(win.sessionStorage.getItem(
        "cheese-multiview-frame:" + win.location.pathname.replace(/\/+$/, "")));
    } catch {}
    return params;
  }
  const params = multiviewFrameParams();
  if (
    params.get("cheeseMultiChat") !== "1" ||
    !/^\/live\/[0-9a-f]{32}\/chat\/?$/i.test(win.location.pathname)
  )
    return;

  // 하이라이터는 다음 애니메이션 프레임에 줄을 읽는다. 이 콜백은 그보다 먼저 돌아
  // 대부분 캡처 전에 표시된다. 늦으면 하이라이터가 속성 변화를 보고 다시 읽는다.
  // 멀티뷰 라이브 채팅 칸도 본 페이지처럼 후원·구독 카드에 보낸 사람·받는 사람 역할을 단다(채팅 줄을 먼저 본다).
  const observer = new win.MutationObserver((mutations) => {
    for (const mutation of mutations) {
      mutation.addedNodes.forEach(stampWithin);
      mutation.addedNodes.forEach(stampMessageTimeWithin);
      mutation.addedNodes.forEach(stampSpecialWithin);
    }
  });
  const start = () => {
    const target = win.document.body || win.document.documentElement;
    if (!target) return;
    observer.observe(target, { childList: true, subtree: true });
    stampWithin(target);
    stampMessageTimeWithin(target);
    stampSpecialWithin(target);
  };
  if (win.document.body) start();
  else win.addEventListener("DOMContentLoaded", start, { once: true });
  win.addEventListener("pagehide", () => observer.disconnect(), { once: true });
})(typeof globalThis !== "undefined" ? globalThis : this);

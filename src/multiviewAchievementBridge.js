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

  function senderMark(profile) {
    return MARK_TYPES[String(profile?.verifiedMarkType || "").toUpperCase()] || "";
  }

  function setAttr(row, name, value) {
    if (value) {
      if (row.getAttribute(name) !== value) row.setAttribute(name, value);
    } else if (row.hasAttribute(name)) {
      row.removeAttribute(name);
    }
  }

  function stampSpecialRow(row) {
    let profile = null;
    try {
      profile = parsedProfile(chatMessageOf(row));
    } catch {}
    setAttr(row, ROLE_ATTR, senderRole(profile));
    setAttr(row, MARK_ATTR, senderMark(profile));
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
  function stampPlayTime(row) {
    let ms = NaN;
    try {
      ms = Number(chatMessageOf(row)?.playerMessageTime);
    } catch {}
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
  function stampPlayWithin(node) {
    chatRowsWithin(node).forEach(stampPlayTime);
  }

  // ── 라이브 채팅 줄의 메시지 시각(chatMessage.time, ms) ──
  // 라이브 채팅창을 위로 스크롤하면 치지직이 지난 채팅을 불러와 그리고, 아래로 내리면 지웠다가 다시 올리면 같은 채팅을
  // 새 요소로 또 그린다(2026-11-30 실측: 13줄 ↔ 50줄). 배지 채팅 모아보기가 같은 채팅을 알아보고 시각 순서로
  // 넣을 수 있게 메시지 시각을 줄에 남긴다(실측: 라이브·끝난 방송 chatMessage 에 time·user·key 가 있다).
  const MSG_TIME_ATTR = "data-cheese-chat-msg-ms";
  function stampMessageTime(row) {
    let ms = NaN;
    try {
      const message = chatMessageOf(row);
      ms = Number(message?.time ?? message?.msgTime ?? message?.messageTime);
    } catch {}
    setAttr(row, MSG_TIME_ATTR, Number.isFinite(ms) && ms > 0 ? String(Math.round(ms)) : "");
  }
  function stampMessageTimeWithin(node) {
    chatRowsWithin(node).forEach(stampMessageTime);
  }

  const api = { ATTR, ROLE_ATTR, MARK_ATTR, PLAY_ATTR, MSG_TIME_ATTR, stampPlayTime, stampMessageTime, achievementBadgeId, chatMessageOf, stampRow, senderRole, senderMark, stampSpecialRow };
  root.CheeseMultiviewAchievementBridge = api;
  if (typeof module === "object" && module.exports) module.exports = api;

  const win = root.window;
  if (!win || win.location?.origin !== "https://chzzk.naver.com") return;
  // 맨 위 창(라이브·다시보기·채팅 팝업): 채팅창이 생길 때마다 붙어 후원 카드에 역할을 남긴다. 페이지는 SPA 라
  // 1초마다 채팅창(aside)을 찾고, 붙은 채팅창의 추가 줄만 본다(문서 전체를 지켜보지 않는다).
  if (win === win.top) {
    const watched = new WeakSet();
    const observer = new win.MutationObserver((mutations) => {
      for (const mutation of mutations) {
        mutation.addedNodes.forEach(stampSpecialWithin);
        // 다시보기 채팅: 줄이 새로 그려지거나 안 내용이 바뀌면(같은 줄에 다른 채팅) 재생 시점을 다시 단다.
        if (mutation.target.closest?.("aside#vod-aside")) {
          stampPlayWithin(mutation.target);
          mutation.addedNodes.forEach(stampPlayWithin);
        } else if (mutation.target.closest?.("aside#aside-chatting")) {
          // 라이브: 새로 그려진 줄에 메시지 시각.
          mutation.addedNodes.forEach(stampMessageTimeWithin);
        }
      }
    });
    const attach = () => {
      win.document.querySelectorAll("aside#aside-chatting, aside#vod-aside").forEach((aside) => {
        if (watched.has(aside)) return;
        watched.add(aside);
        observer.observe(aside, { childList: true, subtree: true });
        stampSpecialWithin(aside);
        if (aside.id === "vod-aside") stampPlayWithin(aside);
        else stampMessageTimeWithin(aside);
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
  const observer = new win.MutationObserver((mutations) => {
    for (const mutation of mutations) {
      mutation.addedNodes.forEach(stampWithin);
      mutation.addedNodes.forEach(stampMessageTimeWithin);
    }
  });
  const start = () => {
    const target = win.document.body || win.document.documentElement;
    if (!target) return;
    observer.observe(target, { childList: true, subtree: true });
    stampWithin(target);
    stampMessageTimeWithin(target);
  };
  if (win.document.body) start();
  else win.addEventListener("DOMContentLoaded", start, { once: true });
  win.addEventListener("pagehide", () => observer.disconnect(), { once: true });
})(typeof globalThis !== "undefined" ? globalThis : this);

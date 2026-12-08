// 채팅 하이라이트: 방장·매니저·운영자·인증 마크(파트너·챌린저·공식) 채팅을 눈에 띄게 한다.
//
// 라이브·다시보기 채팅 줄(_item_)에 역할 표식(data-cheese-hl, 인증 마크는 data-cheese-hl-mark)만 달고,
// 모양은 content.css 가 <html> 클래스로 고른다(여러 모양 동시 적용 가능).
//  - 상자 강조: 메시지 상자(_container_)에 역할색 배경 그라디언트·테두리. 배지 모아 챗(별도 확장)이
//    하이라이트를 입히고 있으면 이것만 양보한다(그 확장은 하이라이트를 끄는 설정이 없다).
//  - 왼쪽 막대: 메시지 상자 ::before. 다른 확장이 같은 자리에 마커를 그리는 줄(.tbcv2-highlight)은 양보.
//  - 역할색 점: 메시지 맨 앞(시간·기기·배지보다 앞) ::before, LIVE 점처럼 깜빡일 수 있다.
//  - 인증 마크 채팅은 모양과 상관없이 닉네임·메시지 글자를 마크 색으로 칠한다(배지 모아 챗과 같다).
//    닉네임은 투명 닉네임이 아님을 확인한 줄(data-cheese-hl-nick)만 칠한다.
// 역할 판정은 멀티뷰 배지 채팅(multiviewBadgeChat.js)과 같은 함수를 쓴다.
// 설정 화면도 이 파일을 실어 값 검사(normalizeConfig)를 같이 쓴다.
(() => {
  "use strict";
  if (globalThis.CheeseChatHighlight) return;

  const ROW_SELECTOR = '[class*="_item_"]';
  const ROLE_ATTR = "data-cheese-hl";
  const MARK_ATTR = "data-cheese-hl-mark";
  const NICK_ATTR = "data-cheese-hl-nick";
  const ROLES = Object.freeze(["streamer", "manager", "operator", "mark"]);
  const MARK_VARIANTS = Object.freeze(["partner", "challenger", "official"]);
  const DEFAULTS = Object.freeze({
    enabled: false,
    roles: Object.freeze({ streamer: true, manager: true, operator: true, mark: true }),
    box: true,
    boxBackground: true,
    boxBorder: true,
    bar: false,
    dot: false,
    dotBlink: true,
    bots: false, // 매니저 배지를 단 채팅봇도 강조할지
    menu: true, // 채팅 더보기 메뉴에 켜고 끄는 줄
  });
  const BOOL_KEYS = ["enabled", "box", "boxBackground", "boxBorder", "bar", "dot", "dotBlink", "bots", "menu"];

  function normalizeConfig(value) {
    const src = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    const out = {};
    for (const key of BOOL_KEYS) out[key] = typeof src[key] === "boolean" ? src[key] : DEFAULTS[key];
    const roles = src.roles && typeof src.roles === "object" ? src.roles : {};
    out.roles = {};
    for (const role of ROLES) {
      out.roles[role] = typeof roles[role] === "boolean" ? roles[role] : DEFAULTS.roles[role];
    }
    return out;
  }

  function normalizeBotName(name) {
    return String(name || "").replace(/\s+/g, "").trim().toLowerCase();
  }

  // 닉네임 옆 인증 마크 <i> 의 종류(클래스 is_partner / is_challenger / is_official).
  function markVariant(row) {
    const marks = row.querySelectorAll('button[class*="_nickname_"] i[class*="_mark_"], button[class*="_nickname_"] i[class*="_is_"]');
    for (const mark of marks) {
      const cls = String(mark.getAttribute("class") || "");
      for (const variant of MARK_VARIANTS) {
        if (new RegExp(`(?:^|[\\s_])is_${variant}(?:_|\\s|$)`).test(cls)) return variant;
      }
    }
    return "";
  }

  function nicknameTextElement(row) {
    return row.querySelector('button[class*="_nickname_"] [class*="_nickname_"] [class*="_text_"]');
  }

  // ⚠ 투명 닉네임(글자색 알파 0)은 이름을 읽지 않는다 — 봇 목록과 비교하지도 않고 봇이 아닌 것으로 본다.
  function isTransparentNickname(row, view) {
    if (row.querySelector(".cheese-tnick-mark")) return true;
    const nick = row.querySelector('button[class*="_nickname_"] [class*="_nickname_"]');
    if (!nick) return false;
    try {
      // ⚠ 알파가 없는 rgb(0, 0, 0)(검은 닉네임)의 마지막 0 을 알파로 읽으면 투명으로 잘못 본다. 네 번째 값만 본다.
      const color = String(view.getComputedStyle(nick).color || "").trim().toLowerCase();
      if (color === "transparent") return true;
      const parts = color.match(/^rgba?\(([^)]*)\)$/)?.[1].split(/[\s,/]+/).filter(Boolean) || [];
      if (parts.length >= 4 && parseFloat(parts[3]) === 0) return true;
    } catch {}
    return false;
  }

  function isBotRow(row, bots, view) {
    if (!bots.size || isTransparentNickname(row, view)) return false;
    const text = nicknameTextElement(row)?.textContent;
    return Boolean(text) && bots.has(normalizeBotName(text));
  }

  // 줄 하나의 하이라이트 종류. 없으면 null.
  function classifyRow(row, config, bots, badgeApi, view = globalThis) {
    if (!row?.querySelector?.('[class*="_chatting_message_"]')) return null;
    if (badgeApi.isSpecialMessageRow(row)) return null; // 후원·구독·미션 카드는 따로 꾸며져 있다
    let role = badgeApi.classifyBadgeRole(badgeApi.roleSignals(row));
    let variant = "";
    if (role === "partner" || !role) {
      variant = markVariant(row) || (role === "partner" ? "partner" : "");
      role = variant ? "mark" : "";
    }
    if (!role || !config.roles[role]) return null;
    if (role === "manager" && !config.bots && isBotRow(row, bots, view)) return null;
    return { role, variant };
  }

  function createController({ document: doc = globalThis.document, view = globalThis, badgeApi } = {}) {
    let config = normalizeConfig(null);
    let bots = new Set();
    let observer = null;
    let watched = new WeakSet();
    const root = () => doc.documentElement;

    function applyRow(row) {
      const hit = config.enabled ? classifyRow(row, config, bots, badgeApi, view) : null;
      const role = hit?.role || "";
      const variant = hit?.variant || "";
      if ((row.getAttribute(ROLE_ATTR) || "") !== role) {
        if (role) row.setAttribute(ROLE_ATTR, role);
        else row.removeAttribute(ROLE_ATTR);
      }
      if ((row.getAttribute(MARK_ATTR) || "") !== variant) {
        if (variant) row.setAttribute(MARK_ATTR, variant);
        else row.removeAttribute(MARK_ATTR);
      }
      // ⚠ 닉네임을 칠하면 투명 닉네임(글자색 알파 0)의 이름이 드러난다. 칠하기 전에 한 번 재고,
      //   칠한 뒤에는 우리 색이 계산값이 되어 다시 잴 수 없으므로 표식(.cheese-tnick-mark)만 본다.
      let nick = false;
      if (role === "mark") {
        nick = row.hasAttribute(NICK_ATTR)
          ? !row.querySelector(".cheese-tnick-mark")
          : !isTransparentNickname(row, view);
      }
      if (row.hasAttribute(NICK_ATTR) !== nick) row.toggleAttribute(NICK_ATTR, nick);
    }

    function applyRootClasses() {
      const cl = root()?.classList;
      if (!cl) return;
      const on = config.enabled;
      cl.toggle("cheese-hl-box", on && config.box);
      cl.toggle("cheese-hl-no-bg", on && config.box && !config.boxBackground);
      cl.toggle("cheese-hl-no-border", on && config.box && !config.boxBorder);
      cl.toggle("cheese-hl-bar", on && config.bar);
      cl.toggle("cheese-hl-dot", on && config.dot);
      cl.toggle("cheese-hl-dot-blink", on && config.dot && config.dotBlink);
    }

    function rescan() {
      doc.querySelectorAll(`aside#aside-chatting ${ROW_SELECTOR}, aside#vod-aside ${ROW_SELECTOR}`).forEach(applyRow);
    }

    function stop() {
      observer?.disconnect();
      observer = null;
      watched = new WeakSet();
      doc.querySelectorAll(`[${ROLE_ATTR}], [${MARK_ATTR}], [${NICK_ATTR}]`).forEach((row) => {
        row.removeAttribute(ROLE_ATTR);
        row.removeAttribute(MARK_ATTR);
        row.removeAttribute(NICK_ATTR);
      });
      root()?.classList.remove("cheese-hl-yield-box");
    }

    // 채팅창이 새로 생기면(페이지 이동·다시보기 채팅 열기) 붙는다. 자주 불러도 된다.
    function sync() {
      if (!config.enabled) {
        if (observer) stop();
        return;
      }
      // 배지 모아 챗이 이 페이지에서 동작하면 상자 강조만 양보한다(줄마다 클래스가 붙기 전에도).
      root()?.classList.toggle("cheese-hl-yield-box", Boolean(doc.querySelector(".chzzk-badge-moa-root")));
      observer ||= new view.MutationObserver((mutations) => {
        for (const mutation of mutations) {
          for (const node of mutation.addedNodes) {
            if (node.nodeType !== 1) continue;
            if (node.matches(ROW_SELECTOR)) applyRow(node);
            else node.querySelectorAll?.(ROW_SELECTOR).forEach(applyRow);
          }
        }
      });
      doc.querySelectorAll("aside#aside-chatting, aside#vod-aside").forEach((aside) => {
        if (watched.has(aside)) return;
        watched.add(aside);
        observer.observe(aside, { childList: true, subtree: true });
        aside.querySelectorAll(ROW_SELECTOR).forEach(applyRow);
      });
    }

    function configure(next, botNames) {
      const wasEnabled = config.enabled;
      config = normalizeConfig(next);
      bots = new Set((Array.isArray(botNames) ? botNames : []).map(normalizeBotName).filter(Boolean));
      applyRootClasses();
      if (!config.enabled) {
        if (wasEnabled || observer) stop();
        return;
      }
      sync();
      rescan(); // 대상 역할·봇 설정이 바뀌었을 수 있다
    }

    return Object.freeze({ configure, sync, stop, get config() { return config; } });
  }

  globalThis.CheeseChatHighlight = Object.freeze({
    DEFAULTS,
    ROLES,
    normalizeConfig,
    normalizeBotName,
    markVariant,
    classifyRow,
    createController,
  });
})();

(() => {
  const ROLE_ORDER = ["streamer", "manager", "operator", "partner"];
  const ROLE_SET = new Set(ROLE_ORDER);

  function classifyBadgeRole(signals) {
    const text = (Array.isArray(signals) ? signals : [signals])
      .map((value) => String(value || "").toLowerCase())
      .join(" ");
    if (
      /\/icon\/streamer(?:\.png)?|스트리머|방장|채널 주인|(?:^|[^a-z])broadcaster(?:$|[^a-z])/.test(
        text,
      )
    )
      return "streamer";
    if (
      /\/icon\/manager\.png|채널 관리자|채팅 운영자|(?:^|[^a-z])manager(?:$|[^a-z])/.test(
        text,
      )
    )
      return "manager";
    if (
      /\/icon\/owner\.png|네이버 게임 운영자|치지직 운영자|(?:^|[^a-z])operator(?:$|[^a-z])/.test(
        text,
      )
    )
      return "operator";
    if (
      // ⚠ 숨김 글자 '인증 마크'와 icon_official_mark(이제 파란 '공식' 마크)는 파트너·챌린저·공식이 같거나 다른
      //   종류라 쓰지 않는다. 클래스 is_partner·새 파트너 그림 주소로만 본다(2026-11 개편).
      /파트너|icon_partner_mark|(?:^|[^a-z])partner(?:$|[^a-z])/.test(
        text,
      )
    )
      return "partner";
    return "";
  }

  function roleSignals(row) {
    const identity = row.querySelector(
      'button[class*="_nickname_"], button[class*="_profile_button_"], button[class*="_name_"]',
    );
    if (!identity) return [];
    const signals = [];
    // 빌드에 따라 역할 배지가 닉네임 버튼 밖에 붙는다(원본도 항목 전체의 img 를 본다).
    // 메시지 본문의 이모티콘은 역할 판정에 섞이지 않게 뺀다.
    row.querySelectorAll("img").forEach((image) => {
      if (
        identity.contains(image) ||
        image.closest('[class*="_chatting_message_"] > [class*="_text_"]')
      )
        return;
      signals.push(
        image.currentSrc,
        image.src,
        image.getAttribute("src"),
        image.getAttribute("srcset"),
        image.getAttribute("alt"),
        image.getAttribute("title"),
      );
    });
    identity
      .querySelectorAll(
        'img, [aria-label], [title], [class*="verified"], [class*="partner"], ' +
          '[class*="streamer"], [class*="manager"], [class*="operator"], ' +
          '[class*="owner"], [class*="official"], [data-role], [data-badge-type]',
      )
      .forEach((node) => {
        signals.push(
          node.currentSrc,
          node.src,
          node.getAttribute("src"),
          node.getAttribute("srcset"),
          node.getAttribute("alt"),
          node.getAttribute("title"),
          node.getAttribute("aria-label"),
          node.getAttribute("class"),
          node.getAttribute("data-role"),
          node.getAttribute("data-badge-type"),
        );
      });
    row
      .querySelectorAll(".blind")
      .forEach((node) => signals.push(node.textContent));
    return signals;
  }

  function isSpecialMessageRow(row) {
    return Boolean(
      row.querySelector(
        '[class*="_is_donation_"], [class*="_is_subscription_"], [class*="_is_mission_"]',
      ),
    );
  }

  // ── 모아보기에서 뺄 사람: 채팅봇(공용 봇 목록)·직접 고른 닉네임 ─────────────────────
  // 봇 목록은 다시보기 '방장·매니저·파트너 채팅'·채팅 하이라이트와 같은 키(cheeseVodRoleChatBots)를 쓴다.
  // ⚠ 투명 닉네임(글자색 알파 0)은 이름을 비교하지 않는다 — 빼지도, 뺄 목록에 넣지도 않는다.
  const BADGE_EXCLUDE_BOTS_KEY = "cheeseBadgeChatExcludeBots";
  const BADGE_EXCLUDED_USERS_KEY = "cheeseBadgeChatExcludedUsers";
  const BADGE_BOT_LIST_KEY = "cheeseVodRoleChatBots";
  const BADGE_EXCLUDED_USERS_MAX = 200;
  const BADGE_EXCLUDE_KEYS = Object.freeze([
    BADGE_EXCLUDE_BOTS_KEY,
    BADGE_EXCLUDED_USERS_KEY,
    BADGE_BOT_LIST_KEY,
  ]);

  // 봇 목록: 공백·대소문자만 다른 이름은 같은 봇으로 본다("나디아 봇" / "나디아봇").
  function normalizeSenderName(name) {
    return String(name || "").replace(/\s+/g, "").trim().toLowerCase();
  }

  // 뺄 사람: 닉네임이 공백·대소문자까지 같아야 같은 사람이다("Abc" / "abc" / "A bc" 는 서로 다른 사람). 앞뒤 공백만 뗀다.
  function excludedUserKey(name) {
    return String(name ?? "").trim();
  }

  function normalizeExcludedUsers(value) {
    if (!Array.isArray(value)) return [];
    const seen = new Set();
    const out = [];
    for (const raw of value) {
      const name = excludedUserKey(raw).slice(0, 40);
      const key = name;
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(name);
      if (out.length >= BADGE_EXCLUDED_USERS_MAX) break;
    }
    return out;
  }

  // 알파가 0 인 색(rgba(…, 0) · rgb(… / 0) · transparent). ⚠ 알파가 없는 rgb(0, 0, 0)(검은 닉네임)은 투명이 아니다.
  function isTransparentColor(color) {
    const value = String(color || "").trim().toLowerCase();
    if (value === "transparent") return true;
    const inner = value.match(/^rgba?\(([^)]*)\)$/);
    if (!inner) return false;
    const parts = inner[1].split(/[\s,/]+/).filter(Boolean);
    return parts.length >= 4 && parseFloat(parts[3]) === 0;
  }

  function isTransparentSender(message) {
    return message?.transparentNick === true || isTransparentColor(message?.nicknameColor);
  }

  function createSenderFilter() {
    let excludeBots = true;
    let bots = null; // 저장값을 읽기 전에는 기본 봇 목록
    let users = [];
    let userKeys = new Set();
    // 채팅마다 부르므로 같은 목록이면 만들어 둔 것을 쓴다.
    let defaultSource = null;
    let defaultSet = new Set();
    const defaultBots = () => {
      const source = globalThis.CheeseChatRecapStore?.DEFAULT_VOD_ROLE_CHAT_BOTS || null;
      if (source !== defaultSource) {
        defaultSource = source;
        defaultSet = new Set((source || []).map(normalizeSenderName));
      }
      return defaultSet;
    };
    return {
      // 바뀐 값만 넘겨도 된다. 거르는 기준이 바뀌었으면 true.
      apply(values = {}) {
        let changed = false;
        if (Object.hasOwn(values, BADGE_EXCLUDE_BOTS_KEY)) {
          const next = values[BADGE_EXCLUDE_BOTS_KEY] !== false;
          changed ||= next !== excludeBots;
          excludeBots = next;
        }
        if (Object.hasOwn(values, BADGE_BOT_LIST_KEY)) {
          const stored = values[BADGE_BOT_LIST_KEY];
          // 빈 배열은 '전부 지웠다'는 뜻이다(설정 화면과 같다).
          bots = Array.isArray(stored)
            ? new Set(stored.map(normalizeSenderName).filter(Boolean))
            : null;
          changed = true;
        }
        if (Object.hasOwn(values, BADGE_EXCLUDED_USERS_KEY)) {
          users = normalizeExcludedUsers(values[BADGE_EXCLUDED_USERS_KEY]);
          userKeys = new Set(users);
          changed = true;
        }
        return changed;
      },
      excludes(message) {
        if (!message || isTransparentSender(message)) return false;
        const exact = excludedUserKey(message.nickname);
        if (!exact) return false;
        if (userKeys.has(exact)) return true;
        return excludeBots && (bots || defaultBots()).has(normalizeSenderName(exact));
      },
      get users() {
        return users.slice();
      },
    };
  }

  const MARK_VARIANTS = Object.freeze(["partner", "challenger", "official"]);
  const MARK_ICONS = Object.freeze({
    partner: "https://ssl.pstatic.net/static/nng/glive/image/icon_partner_mark.png",
    challenger: "https://ssl.pstatic.net/static/nng/glive/image/icon_challenger_mark.png",
    official: "https://ssl.pstatic.net/static/nng/glive/image/icon_official_mark.png",
  });
  const SPECIAL_KINDS = Object.freeze(["donation", "subscription", "mission"]);
  const ORIGINAL_CHAT_MAX_LENGTH = 80000;
  // 채팅 줄 표식(MAIN world src/multiviewAchievementBridge.js 가 메시지 데이터를 읽어 단다). 후원·구독 카드에는
  // 역할 배지 그림이 없어 이것으로만 역할을 안다.
  const SENDER_ROLE_ATTR = "data-cheese-chat-role";
  const SENDER_MARK_ATTR = "data-cheese-chat-mark";
  const RECEIVER_MARK_ATTR = "data-cheese-chat-receiver-mark"; // 구독권 선물 받는 사람 인증 마크(MAIN 표식, 예전 데이터 포함)
  // 구독권 선물 받는 사람의 역할(MAIN 이 이 페이지에서 본 채팅으로 기억해 단다). 보낸 사람에게 역할·마크가 없을 때만
  // 이것으로 모은다(익명 선물은 보낸 사람 프로필이 없다).
  const RECEIVER_ROLE_ATTR = "data-cheese-chat-receiver-role";
  // 다시보기 채팅 줄의 재생 시점(ms, MAIN 표식). 모아보기는 이 시점으로 시간을 쓰고 순서대로 끼워 넣는다.
  const PLAY_TIME_ATTR = "data-cheese-chat-play-ms";
  // 라이브 채팅 줄의 메시지 시각(ms, MAIN multiviewAchievementBridge.js 가 단다). 같은 채팅이 새 요소로 다시 그려져도
  // 알아보고, 스크롤로 불려 온 지난 채팅을 시각 순서로 넣는다.
  const MSG_TIME_ATTR = "data-cheese-chat-msg-ms";
  // 같은 채팅인지 가리는 값(시각 + 보낸 사람, MAIN 표식). 숨은 탭에서 데이터로 모은 채팅을 돌아온 뒤 그려진 줄과 합친다.
  const MSG_KEY_ATTR = "data-cheese-chat-msg-key";

  // 닉네임 옆 인증 마크 <i> 의 종류(클래스 is_partner / is_challenger / is_official). 치지직은 세 종류를 같은 숨김
  // 글자('인증 마크')로 그려 클래스로만 가른다.
  function markVariantOf(row) {
    const marks = row?.querySelectorAll?.('i[class*="_mark_"], i[class*="_is_"]') || [];
    for (const mark of marks) {
      const cls = String(mark.getAttribute("class") || "");
      for (const variant of MARK_VARIANTS) {
        if (new RegExp(`(?:^|[\\s_])is_${variant}(?:_|\\s|$)`).test(cls)) return variant;
      }
    }
    const stamped = row?.getAttribute?.(SENDER_MARK_ATTR);
    return MARK_VARIANTS.includes(stamped) ? stamped : "";
  }

  // 구독권 선물 카드의 받는 사람 이름(본문 p._text_ 의 첫 em 안 이름). 실측 사본: <p class="_text_…"><em><span
  // class="_text_…">이름</span><i …인증 마크></em>님에게 <em>구독권</em>을 선물하였습니다.</p>
  // 글자가 투명하게 그려졌으면(투명 닉네임) 읽지 않는다.
  function giftReceiverName(row, win) {
    const em = row?.querySelector?.('p[class*="_text_"] > em');
    const name = em?.querySelector('[class*="_text_"]') || null;
    if (!name) return "";
    try {
      if (isTransparentColor(win.getComputedStyle(name).color)) return "";
    } catch {}
    return String(name.textContent || "").replace(/\s+/g, " ").trim().slice(0, 80);
  }

  // 특정 사람에게 준 구독권 선물 카드의 보낸 사람·받는 사람 이름 칸(배지 모아 챗 createGiftNickname 과 같이, 배지 없는
  // 쪽 이름은 흐리게 가리고 누르면 보인다). 실측 사본: 머리 div._nickname_ > span._text_(보낸 사람), 본문 p._text_ > em >
  // span._text_(받는 사람). 채널에 무작위로 준 선물(…를 채널에 선물하였습니다)에는 받는 사람이 없어 표시하지 않는다.
  const GIFT_NAME_ATTR = "data-cap-gift-name";
  const GIFT_NAME_SIDES = ["sender", "receiver"];
  const ANONYMOUS_DONOR = "익명의 후원자";
  function giftNameNodes(root) {
    const body = root?.querySelector?.('p[class*="_text_"]');
    if (!body || !/님에게/.test(body.textContent || "")) return {};
    const receiver = body.querySelector(':scope > em > [class*="_text_"]');
    const sender = [...root.querySelectorAll('[class*="_nickname_"] [class*="_text_"]')]
      .find((node) => !body.contains(node)) || null;
    return { sender, receiver };
  }
  // 떠 둔 사본(clone)의 이름 칸에 표시를 단다. 익명의 후원자와 투명하게 그려진 이름(투명 닉네임)은 달지 않는다:
  // 누르면 보이는 장치가 투명 닉네임을 드러내면 안 된다.
  function markGiftNames(row, clone, win) {
    const names = giftNameNodes(row);
    const copies = giftNameNodes(clone);
    GIFT_NAME_SIDES.forEach((side) => {
      const node = names[side];
      const copy = copies[side];
      if (!node || !copy) return;
      const text = String(node.textContent || "").trim();
      if (!text || (side === "sender" && text === ANONYMOUS_DONOR)) return;
      try {
        if (isTransparentColor(win.getComputedStyle(node).color)) return;
      } catch {}
      copy.setAttribute(GIFT_NAME_ATTR, side);
    });
  }
  // 그린 카드 사본에서 message.spoil 쪽 이름을 가린다. 누르면(Enter·Space 도) 그 이름만 보이고, 본 것은 그 메시지에만
  // 기억한다(저장하지 않는다 — 새로고침하면 다시 가린다). 카드·토스트 누르기로 번지지 않게 누르는 순간부터 막는다.
  function applyGiftNameSpoilers(root, p, message, onReveal) {
    const spoil = Array.isArray(message?.spoil) ? message.spoil : [];
    let count = 0;
    root?.querySelectorAll?.(`[${GIFT_NAME_ATTR}]`).forEach((node) => {
      const side = node.getAttribute(GIFT_NAME_ATTR);
      if (!spoil.includes(side) || message.revealedNames?.includes(side)) return;
      count += 1;
      // 흐림은 안쪽 글자에만 건다(바깥 칸의 회색 바탕은 또렷하게).
      const text = node.ownerDocument.createElement("span");
      text.className = `${p}-spoiler-text`;
      text.append(...node.childNodes);
      node.append(text);
      node.classList.add(`${p}-spoiler`);
      node.setAttribute("role", "button");
      node.setAttribute("tabindex", "0");
      node.setAttribute("aria-label", "가려진 닉네임 보기");
      node.title = "눌러서 닉네임 보기";
      const reveal = (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (node.classList.contains("is-revealed")) return;
        node.classList.add("is-revealed");
        ["role", "tabindex", "aria-label", "title"].forEach((name) => node.removeAttribute(name));
        message.revealedNames = [...new Set([...(message.revealedNames || []), side])];
        onReveal?.();
      };
      ["pointerdown", "mousedown"].forEach((type) => node.addEventListener(type, (event) => event.stopPropagation()));
      node.addEventListener("click", reveal);
      node.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") reveal(event);
      });
    });
    return count;
  }
  // 가린 이름은 '가려진 닉네임'으로 읽히게 한 카드 글(화면 읽기 프로그램 이름표).
  function spokenGiftText(root, p) {
    const copy = root.cloneNode(true);
    copy.querySelectorAll(`.${p}-spoiler:not(.is-revealed)`).forEach((node) => {
      node.textContent = "가려진 닉네임";
    });
    copy.querySelectorAll(".blind").forEach((node) => node.remove());
    copy.querySelectorAll("div, p").forEach((node) => node.append(" ")); // 머리줄·본문을 붙여 읽지 않게
    return String(copy.textContent || "").replace(/\s+/g, " ").trim();
  }

  function specialKindOf(row) {
    if (row?.querySelector?.('[class*="_is_mission_"]')) return "mission";
    if (row?.querySelector?.('[class*="_is_subscription_"]')) return "subscription";
    if (row?.querySelector?.('[class*="_is_donation_"]')) return "donation";
    return "";
  }

  // 원본 카드 사본을 그릴 수 있게 거른다(배지 모아 챗 createOriginalSpecialChatSnapshot 과 같다):
  // 스크립트·입력·팝업 요소, on* 속성, javascript: 주소, 링크 주소를 빼고 버튼은 눌리지 않게 한다.
  function sanitizeOriginalChat(doc, html) {
    const value = String(html || "").trim();
    if (!value || value.length > ORIGINAL_CHAT_MAX_LENGTH) return null;
    const template = doc.createElement("template");
    template.innerHTML = value;
    template.content
      .querySelectorAll(
        "script, style, link, iframe, object, embed, form, input, textarea, select, option, meta, base, " +
          "[role='alertdialog'], [role='dialog'], [role='menu']",
      )
      .forEach((node) => node.remove());
    template.content.querySelectorAll("*").forEach((element) => {
      Array.from(element.attributes).forEach((attribute) => {
        const name = attribute.name.toLowerCase();
        const attr = String(attribute.value || "");
        if (
          name.startsWith("on") ||
          name === "srcdoc" ||
          name === "action" ||
          name === "formaction" ||
          name === "id" ||
          ((name === "href" || name === "src" || name === "xlink:href") && /^\s*javascript:/i.test(attr))
        ) {
          element.removeAttribute(attribute.name);
        }
      });
      if (element.tagName === "A") {
        element.removeAttribute("href");
        element.removeAttribute("target");
        element.removeAttribute("rel");
      }
      if (element.tagName === "BUTTON") {
        element.type = "button";
        element.tabIndex = -1;
        element.setAttribute("aria-disabled", "true");
      }
    });
    const root = template.content.firstElementChild;
    if (root) fitOriginalChatCopy(root);
    return root || null;
  }

  // "rgb(1, 2, 3)" / "rgba(1, 2, 3, .5)" → [r, g, b]. 아니면 null.
  function parseRgb(value) {
    const match = String(value || "").match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i);
    return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
  }

  // 떠 둔 카드 사본을 모아보기 안에 맞춘다.
  // ⚠ 인증 마크(i._icon_._mark_)는 치지직이 CSS 가 아니라 인라인 style 로 크기를 준다: 글자 크기 n 이 19px 아래면
  //   n, 24px 아래면 21, 그 밖은 26 이고 margin-top 은 (줄 높이 − 크기)/2 내림이다(번들 nd={SMALL:19,MEDIUM:24,…}).
  //   채팅 크기 130% 에서 뜬 사본은 16px·위 4px 이 박혀 있어, 글자 13px·줄 19px 인 모아보기에서 마크만 크고 처졌다
  //   (2026-12-21 실측). 인라인 크기를 지우고 CSS 가 글자 크기(1em)·줄 높이로 같은 계산을 한다.
  // ⚠ 글자색은 뜰 때 그려진 색을 요소마다 인라인으로 적어 두는데(카드 바깥 규칙이 칠하는 색 때문), 라이트에서 뜬
  //   사본을 다크에서 보면 짙은 글자(rgb 32,34,36 · 46,48,51)가 그대로 남았다(실측). 회색 계열 색은 변수로 옮기고
  //   뜬 때의 테마(바깥 줄 색의 밝기)와 지금 테마가 같을 때만 쓴다. 보라 닉네임처럼 색이 있는 글자는 그대로 둔다.
  // ⚠ 후원 카드 닉네임 앞 역할·업적 배지 칸(span._icon_ > img)도 치지직이 18px × 채팅 크기를 인라인 style·img
  //   width/height 속성으로 준다(배지 크기 CSS 는 :not(._is_donation_) 라 후원 카드에 닿지 않음). 150% 에서 뜬 사본은
  //   27px 이 박혀 모아보기에서 배지만 컸다(2026-12-21 실측) → 지우고 CSS 가 18px × --chat-scale 로 준다.
  function fitOriginalChatCopy(root) {
    root.querySelectorAll('i[class*="_icon_"][class*="_mark_"]').forEach((mark) => {
      mark.style.removeProperty("width");
      mark.style.removeProperty("height");
      mark.style.removeProperty("margin-top");
    });
    // 구독권 선물 카드는 한 겹 더 싸여 있다(span._icon_ > span._container_ > img, 실측) → 안쪽 img 를 모두 본다.
    root.querySelectorAll('span[class*="_icon_"]').forEach((icon) => {
      const images = icon.querySelectorAll("img");
      if (!images.length || !icon.style.width) return;
      icon.style.removeProperty("width");
      icon.style.removeProperty("height");
      images.forEach((image) => {
        image.removeAttribute("width");
        image.removeAttribute("height");
      });
      icon.setAttribute("data-cap-badge", "");
    });
    const rootRgb = parseRgb(root.style.color);
    if (!rootRgb) return;
    const luma = (rgb) => (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
    root.setAttribute("data-cap-tone", luma(rootRgb) < 0.5 ? "light" : "dark");
    [root, ...root.querySelectorAll("*")].forEach((element) => {
      const rgb = parseRgb(element.style.color);
      if (!rgb || Math.max(...rgb) - Math.min(...rgb) > 24) return;
      element.style.setProperty("--cheese-cap-color", element.style.color);
      element.style.removeProperty("color");
      element.setAttribute("data-cap-neutral", "");
    });
  }

  // ── 숨은 탭에서 데이터로 모은 배지 채팅 ──────────────────────────────────────────────
  // 치지직은 탭이 숨으면 채팅 줄을 그리지 않아, 그동안의 채팅은 소켓 데이터(MAIN commentBlock.js →
  // multiviewAchievementBridge.js feedItem)로 받는다. 줄에서 읽은 것(rowMessage + flushRows)과 같은 값으로 바꾼다.
  const TRANSPARENT_NICK_TEXT = "투명 닉네임"; // 배지 없는 투명 닉네임은 이름이 넘어오지 않는다(멀티뷰 다시보기와 같은 자리 이름)
  const TRANSPARENT_NICK_COLOR = "rgba(255, 255, 255, 0)";

  // 후원·구독·구독권 선물·미션 카드. 치지직 카드 사본(originalHtml)과 같은 자리에 들어가므로 이름 가리기·세션 저장·
  // 크기 조절을 그대로 쓴다. 모양은 badgeItemCss 의 cap-card(치지직 번들 색·배치를 옮긴 것, 2026-12-23 사용자가 고름).
  // ⚠ 글은 모두 textContent 로 넣는다. 클래스 이름에 _item_·_text_·_is_donation_ 같은 치지직 조각을 쓰지 않는다
  //   (채팅창 안 패널의 카드를 새 채팅 줄로 다시 모으지 않게).
  function feedCard(doc, message, special) {
    const el = (tag, cls, text) => {
      const node = doc.createElement(tag);
      if (cls) node.className = cls;
      if (text !== undefined) node.textContent = text;
      return node;
    };
    const image = (cls, src, alt = "") => {
      const node = el("img", cls);
      node.setAttribute("src", src);
      node.setAttribute("alt", alt);
      return node;
    };
    const fmt = (value) => Number(value || 0).toLocaleString("ko-KR");
    const { kind } = special;
    const gift = kind === "gift";
    const level = special.amount < 10000 ? 0 : special.amount < 100000 ? 1 : special.amount < 500000 ? 2 :
      special.amount < 1000000 ? 3 : 4;
    const card = el("div", `cap-card is-${kind}`);
    if (kind === "donation") {
      if (special.amount > 0) card.classList.add(`is-level-${level}`);
      if (special.days > 1) card.classList.add("is-streak");
    }
    if (special.tier === 2) card.classList.add("is-tier-2");

    const head = el("div", "cap-head");
    if (kind === "mission") head.append(el("em", "cap-tag", "미션"));
    const who = el("span", "cap-who");
    (message.badges || []).filter((badge) => badge.position === "before")
      .forEach((badge) => who.append(image("cap-badge", badge.src, badge.alt)));
    const name = el("span", "cap-name", message.nickname);
    if (special.senderTransparent) name.style.color = "transparent";
    else if (gift && message.nickname !== ANONYMOUS_DONOR) name.setAttribute(GIFT_NAME_ATTR, "sender");
    who.append(name);
    if (special.senderMark) who.append(image("cap-mark", MARK_ICONS[special.senderMark]));
    (message.badges || []).filter((badge) => badge.position === "after")
      .forEach((badge) => who.append(image("cap-mark", badge.src)));
    head.append(who);
    if (kind !== "donation" && kind !== "mission") head.append(el("span", "cap-word", "\u00a0님이"));
    card.append(head);

    const line = (...nodes) => {
      const p = el("p", "cap-line");
      p.append(...nodes);
      card.append(p);
    };
    const said = (cls) => {
      if (!message.text && !message.parts?.length) return;
      const p = el("p", cls);
      appendMessageParts(doc, p, message);
      card.append(p);
    };
    const money = () => {
      const node = el("em", "cap-money", fmt(special.amount));
      node.append(el("span", "blind", "치즈"));
      return node;
    };
    if (kind === "subscription") {
      line(el("em", "", `${fmt(special.month)}개월`), " 동안 구독 중이에요\u00a0🎉");
      said("cap-detail");
    } else if (gift) {
      const to = el("em", "", special.to || TRANSPARENT_NICK_TEXT);
      if (special.toTransparent) to.style.color = "transparent";
      else to.setAttribute(GIFT_NAME_ATTR, "receiver");
      line(to, ...(special.toMark ? [image("cap-mark", MARK_ICONS[special.toMark])] : []),
        "님에게 ", el("em", "", `${special.tierName} 구독권`), "을 선물하였습니다.");
    } else if (kind === "channelGift") {
      line(el("em", "", `${special.tierName} 구독권 ${fmt(special.quantity)}개`), "를 채널에 선물하였습니다.");
    } else if (kind === "party" || kind === "missionAdd") {
      const target = el("p", "cap-row");
      const title = el("em", "");
      if (kind === "party") title.textContent = special.name;
      else appendMessageParts(doc, title, message);
      target.append(title, kind === "party" ? " 파티에" : " 미션에");
      const sum = el("p", "cap-row");
      if (special.amount > 0) sum.append(money(), kind === "party" ? " 후원했습니다." : " 추가했습니다.");
      else sum.append(kind === "party" ? "후원했습니다." : "상금을 추가했습니다.");
      card.append(target, sum);
      if (kind === "party") said("cap-row");
    } else {
      said("cap-text");
      const bottom = el("div", "cap-bottom");
      if (special.amount > 0) bottom.append(money());
      if (special.days > 1) bottom.append(el("span", "cap-note", `연속후원 ${fmt(special.days)}일`));
      if (special.seconds > 0) bottom.append(el("span", "cap-time", formatPlayTime(special.seconds)));
      if (bottom.childNodes.length) card.append(bottom);
    }
    return card.outerHTML;
  }

  // 받은 값 → { role, roles, message }. 모으지 않을 것이면 null. 역할·받는 사람 기준·이름 가리기는 flushRows 와 같다.
  function feedMessageOf(doc, item) {
    const ms = Number(item?.ms);
    if (!item?.key || !(ms > 0)) return null;
    const special = item.special && typeof item.special === "object" ? { ...item.special } : null;
    const senderMark = MARK_VARIANTS.includes(item.mark) ? item.mark : "";
    const roles = ROLE_SET.has(item.role) ? [item.role] : [];
    const senderBadged = roles.length > 0 || Boolean(senderMark);
    if (senderMark) roles.push("partner");
    const toMark = MARK_VARIANTS.includes(special?.toMark) ? special.toMark : "";
    const receiverBadged = ROLE_SET.has(special?.toRole) || Boolean(toMark);
    if (!senderBadged) {
      if (ROLE_SET.has(special?.toRole)) roles.push(special.toRole);
      if (toMark) roles.push("partner");
    }
    const role = ROLE_ORDER.find((candidate) => roles.includes(candidate));
    if (!role) return null;
    const transparent = item.transparent === true;
    const nickname = item.anonymous === true ? ANONYMOUS_DONOR
      : String(item.nick || "").trim() || (transparent ? TRANSPARENT_NICK_TEXT : "");
    const parts = Array.isArray(item.parts) ? item.parts : [];
    const badges = (Array.isArray(item.badges) ? item.badges : [])
      .map((badge) => ({ src: badge?.src, alt: badge?.alt, position: "before" }));
    const achievement = achievementBadgeFromId(item.achievement);
    if (achievement) badges.push(achievement);
    const plain = parts.map((part) => part?.t || "").join("");
    const message = {
      role,
      nickname,
      text: plain,
      parts,
      badges,
      nicknameColor: transparent ? TRANSPARENT_NICK_COLOR : item.color || "",
      messageColor: item.color || "",
      markVariant: senderMark || (senderBadged ? "" : toMark),
    };
    if (special) {
      Object.assign(special, { senderMark, toMark, senderTransparent: transparent });
      const giftKind = special.kind === "gift" || special.kind === "channelGift";
      message.special = true;
      message.specialKind = giftKind || special.kind === "subscription" ? "subscription"
        : special.kind === "donation" ? "donation" : "mission";
      message.originalHtml = feedCard(doc, message, special);
      if (special.kind === "subscription") message.text = `${special.month}개월 동안 구독 중이에요 🎉`;
      else if (special.kind === "channelGift") message.text = `${special.tierName} 구독권 ${special.quantity}개를 채널에 선물하였습니다.`;
      else if (special.kind === "gift") message.text = `${special.to || TRANSPARENT_NICK_TEXT}님에게 ${special.tierName} 구독권을 선물하였습니다.`;
      if (message.specialKind === "subscription") {
        message.spoil = GIFT_NAME_SIDES.filter((side) => !(side === "sender" ? senderBadged : receiverBadged));
        if (!senderBadged) {
          message.actorNickname = special.kind === "gift" && special.to
            ? special.to
            : nickname !== ANONYMOUS_DONOR ? "구독권 선물" : "";
        }
      }
    }
    const normalized = normalizeCapturedMessage(message);
    if (!normalized) return null;
    return {
      role,
      roles: [...new Set(roles)],
      message: { ...normalized, msgMs: ms, msgKey: String(item.key).slice(0, 60), fed: true },
    };
  }

  function normalizeCapturedMessage(message) {
    if (!message || typeof message !== "object" || !ROLE_SET.has(message.role))
      return null;
    const nickname = String(message.nickname || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80);
    const text = String(message.text || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 700);
    if (!nickname && !text) return null;
    const normalized = { role: message.role, nickname, text };
    if (Array.isArray(message.badges)) {
      normalized.badges = message.badges
        .filter(
          (badge) =>
            badge &&
            /^https:\/\//i.test(badge.src || "") &&
            (badge.position === "before" || badge.position === "after"),
        )
        .slice(0, 12)
        .map((badge) => ({
          src: String(badge.src).slice(0, 2048),
          alt: String(badge.alt || "").slice(0, 80),
          position: badge.position,
        }));
    }
    if (typeof message.timeText === "string")
      normalized.timeText = message.timeText.trim().slice(0, 24);
    if (typeof message.nicknameColor === "string")
      normalized.nicknameColor = message.nicknameColor.slice(0, 80);
    if (typeof message.messageColor === "string")
      normalized.messageColor = message.messageColor.slice(0, 80);
    if (message.special === true) normalized.special = true;
    // 알림 버튼·토스트에 쓸 이름(받는 사람 기준으로만 모은 구독권 선물은 받는 사람). 없으면 nickname.
    const actorNickname = String(message.actorNickname || "").replace(/\s+/g, " ").trim().slice(0, 80);
    if (actorNickname && actorNickname !== nickname) normalized.actorNickname = actorNickname;
    // 인증 마크 종류(파트너 초록·챌린저 금색·공식 파랑). 카드 색과 닉네임 뒤 마크 그림을 고른다.
    if (MARK_VARIANTS.includes(message.markVariant)) normalized.markVariant = message.markVariant;
    // 글과 이모티콘을 차례대로(이모티콘은 치지직 그림 주소만).
    if (Array.isArray(message.parts)) {
      const parts = [];
      let length = 0;
      for (const part of message.parts) {
        if (parts.length >= 80 || !part || typeof part !== "object") break;
        if (typeof part.t === "string" && part.t) {
          const t = part.t.slice(0, Math.max(0, 700 - length));
          if (!t) break;
          length += t.length;
          parts.push({ t });
        } else if (typeof part.e === "string" && /^https:\/\//i.test(part.e)) {
          parts.push({ e: part.e.slice(0, 2048), a: String(part.a || "").slice(0, 80) });
        }
      }
      if (parts.some((part) => part.e)) normalized.parts = parts;
    }
    // 후원·구독·미션 카드: 치지직 채팅 카드 사본(그릴 때 다시 거른다, 배지 모아 챗 originalChatHtml).
    if (typeof message.originalHtml === "string" && message.originalHtml.length <= ORIGINAL_CHAT_MAX_LENGTH &&
        SPECIAL_KINDS.includes(message.specialKind)) {
      normalized.originalHtml = message.originalHtml;
      normalized.specialKind = message.specialKind;
      // 구독권 선물 카드에서 가릴 이름 쪽(배지 없는 보낸 사람·받는 사람).
      if (Array.isArray(message.spoil)) normalized.spoil = message.spoil.filter((side) => GIFT_NAME_SIDES.includes(side));
    }
    return normalized;
  }

  // 메시지 글자 + 이모티콘 주소(같은 사람이 이모티콘만 보낸 채팅끼리 하나로 합쳐지지 않게).
  function capturedMessageSignature(message) {
    const emotes = (message?.parts || []).filter((part) => part.e).map((part) => part.e).join(",");
    return `${message?.nickname || ""}\u001f${message?.text || ""}${emotes ? `\u001f${emotes}` : ""}${
      message?.originalHtml ? `\u001f${message.specialKind}` : ""}`;
  }

  function canonicalBadgeUrl(value) {
    try {
      const url = new URL(String(value || ""));
      return url.protocol === "https:" ? `${url.origin}${url.pathname}` : "";
    } catch {
      return "";
    }
  }

  function collectMappedAchievementBadges(
    row,
    badgeMap = globalThis.CheeseAchievementBadgeMap,
  ) {
    if (!row?.querySelectorAll || !badgeMap || typeof badgeMap !== "object")
      return [];
    const mappedUrls = new Set(
      Object.values(badgeMap).map(canonicalBadgeUrl).filter(Boolean),
    );
    if (!mappedUrls.size) return [];

    const seen = new Set();
    const badges = [];
    row.querySelectorAll("img").forEach((image) => {
      const src = image.currentSrc || image.src || image.getAttribute("src") || "";
      const canonical = canonicalBadgeUrl(src);
      if (!canonical || !mappedUrls.has(canonical) || seen.has(canonical)) return;
      seen.add(canonical);
      badges.push({ src, alt: "", position: "after" });
    });
    return badges;
  }

  // 치지직 채팅창은 업적 배지를 이미지로 그리지 않는다. multiviewAchievementBridge.js
  // (MAIN world)가 메시지 데이터의 배지 ID 를 줄에 남기면 여기서 매핑 표로 이미지를 찾는다.
  const ACHIEVEMENT_ID_ATTR = "data-cheese-achievement-badge-id";

  function achievementBadgeFromId(
    id,
    badgeMap = globalThis.CheeseAchievementBadgeMap,
  ) {
    const key = String(id || "").trim();
    if (!key || !badgeMap || typeof badgeMap !== "object") return null;
    const src = String(badgeMap[key] || badgeMap[key.toLowerCase()] || "").trim();
    return /^https:\/\//i.test(src) ? { src, alt: "", position: "after" } : null;
  }

  // 치지직은 닉네임 뒤(인증 마크 다음)에 업적 배지를 <img> 가 아니라 배경 그림 <i> 로 그린다
  // (닉네임 컴포넌트가 style.backgroundImage 에 배지 주소를 넣고, 채팅에서는 첫 번째 하나만 그린다 —
  // 2026-11 번들 showOnlyMainBadge). 인증 마크 <i> 는 클래스로 그려 style 에 그림이 없다.
  function drawnAchievementBadge(source) {
    if (!source?.querySelectorAll) return null;
    for (const node of source.querySelectorAll('i[style*="background-image"], span[style*="background-image"]')) {
      const match = String(node.style?.backgroundImage || "").match(/url\(\s*["']?(https:\/\/[^"')]+)["']?\s*\)/i);
      if (!match) continue;
      return {
        src: match[1],
        alt: (node.querySelector(".blind")?.textContent || "").trim().slice(0, 80),
        position: "after",
      };
    }
    return null;
  }

  // 모아보기 줄에 그릴 배지(원본 배지 모아 챗과 같은 배치).
  // - 닉네임 뒤: 파트너 마크가 맨 앞, 그다음 업적 등 나머지 마크.
  // - 파트너는 채팅창에 마크 이미지가 없어도(치지직이 그리지 않을 때가 있다) 역할로 판정되면
  //   붙인다(원본: roleInfo.isPartner → 파트너 마크). 앞쪽에 잡힌 마크는 뒤로 옮긴다.
  function splitDisplayBadges(message) {
    const partnerUrl = ROLE_BADGES.partner[1];
    const partnerCanonical = canonicalBadgeUrl(partnerUrl);
    const all = Array.isArray(message?.badges) ? message.badges : [];
    const isPartnerMark = (badge) =>
      canonicalBadgeUrl(badge?.src) === partnerCanonical ||
      classifyBadgeRole([badge?.src, badge?.alt]) === "partner";
    const partnerBadge = all.find(isPartnerMark);
    const isPartner =
      !!partnerBadge ||
      (Array.isArray(message?.roles) && message.roles.includes("partner")) ||
      message?.role === "partner";
    // 같은 줄을 다시 읽으며 배지가 합쳐져도 업적 배지는 첫 번째 하나만 그린다.
    const achievementUrls = new Set(
      Object.values(globalThis.CheeseAchievementBadgeMap || {})
        .map(canonicalBadgeUrl)
        .filter(Boolean),
    );
    let achievementShown = false;
    const rest = all.filter((badge) => {
      if (isPartnerMark(badge)) return false;
      if (!achievementUrls.has(canonicalBadgeUrl(badge?.src))) return true;
      if (achievementShown) return false;
      achievementShown = true;
      return true;
    });
    return {
      before: rest.filter((badge) => badge.position === "before"),
      after: [
        ...(isPartner
          ? [{ src: MARK_ICONS[message?.markVariant] || partnerBadge?.src || partnerUrl, alt: "인증 마크", position: "after" }]
          : []),
        ...rest.filter((badge) => badge.position === "after"),
      ],
    };
  }

  // 한 번에 읽은 채팅 줄을 오래된 순(화면 위 → 아래)으로 정렬한다.
  // ⚠ 치지직 채팅 목록은 DOM 이 최신 → 과거 순이고 화면에서만 뒤집어 보여 준다(실측,
  //   다시보기 목록). 채팅 칸이 처음 뜰 때 이미 있는 줄을 DOM 순서대로 넣으면 모아보기
  //   맨 위가 가장 최신이 됐다. 화면 위치로 정렬하고, 위치를 잴 수 없으면 DOM 순서와
  //   목록 방향(column-reverse)으로 판단한다.
  function orderRowsOldestFirst(rows, view = globalThis) {
    const list = Array.from(rows || []);
    if (list.length < 2) return list;
    const tops = list.map((row) => {
      try {
        const rect = row.getBoundingClientRect?.();
        return rect && (rect.width || rect.height) ? rect.top : null;
      } catch {
        return null;
      }
    });
    if (tops.every((top) => typeof top === "number") && new Set(tops).size > 1) {
      return list
        .map((row, index) => ({ row, top: tops[index], index }))
        .sort((a, b) => a.top - b.top || a.index - b.index)
        .map((entry) => entry.row);
    }
    const following = view.Node?.DOCUMENT_POSITION_FOLLOWING ?? 4;
    const sorted = list.slice().sort((a, b) => {
      if (a === b) return 0;
      const position = a.compareDocumentPosition?.(b) ?? 0;
      return position & following ? -1 : 1;
    });
    let reversed = false;
    try {
      const parent = sorted[0]?.parentElement;
      reversed = !!parent &&
        view.getComputedStyle?.(parent)?.flexDirection === "column-reverse";
    } catch {}
    return reversed ? sorted.reverse() : sorted;
  }

  function mergeCapturedMessage(existing, incoming) {
    const previous = existing && typeof existing === "object" ? existing : {};
    const next = incoming && typeof incoming === "object" ? incoming : {};
    const badges = [];
    const seenBadges = new Set();
    [...(previous.badges || []), ...(next.badges || [])].forEach((badge) => {
      if (
        badges.length >= 12 ||
        !badge ||
        !/^https:\/\//i.test(badge.src || "")
      )
        return;
      const key = `${badge.position}\u001f${badge.src}`;
      if (seenBadges.has(key)) return;
      seenBadges.add(key);
      badges.push(badge);
    });
    const merged = { ...previous, ...next, badges };
    for (const key of [
      "nickname",
      "text",
      "timeText",
      "nicknameColor",
      "messageColor",
      "markVariant",
      "parts",
      "originalHtml",
      "specialKind",
    ]) {
      if (!merged[key] && previous[key]) merged[key] = previous[key];
    }
    if (previous.special === true) merged.special = true;
    return merged;
  }

  function capturedMessageMetadataKey(message) {
    return JSON.stringify({
      role: message.role,
      roles: message.roles,
      badges: message.badges,
      timeText: message.timeText,
      nicknameColor: message.nicknameColor,
      messageColor: message.messageColor,
      special: message.special,
      markVariant: message.markVariant,
      parts: message.parts,
      originalHtml: message.originalHtml?.length || 0,
      spoil: message.spoil || null,
      revealedNames: message.revealedNames || null,
    });
  }

  // 원본(배지 모아보기)과 같은 박자: 닉네임 순환 2.4초, 새 채팅 강조 1.4초,
  // 팝업 펼침 0.32초·접힘 0.28초.
  const PILL_CYCLE_INTERVAL_MS = 2400;
  const PILL_ATTENTION_DURATION_MS = 1400;
  const POPOVER_OPEN_MS = 320;
  const POPOVER_CLOSE_MS = 280;
  const ROLE_BADGES = Object.freeze({
    streamer: [
      "방장",
      "https://ssl.pstatic.net/static/nng/glive/icon/streamer.png",
    ],
    manager: [
      "매니저",
      "https://ssl.pstatic.net/static/nng/glive/icon/manager.png",
    ],
    operator: [
      "치지직 운영자",
      "https://ssl.pstatic.net/static/nng/glive/icon/owner.png",
    ],
    partner: [
      "파트너",
      "https://ssl.pstatic.net/static/nng/glive/image/icon_partner_mark.png",
    ],
  });
  // 알림 버튼 강조색 우선순위(원본과 같다): 방장 > 운영자 > 매니저 > 파트너.
  const PILL_ROLE_PRIORITY = ["streamer", "operator", "manager", "partner"];
  const CHAT_FONT_SCALE_STEPS = Object.freeze([100, 125, 150, 175]);
  // 모아보기 글자 크기(%). 본 페이지·멀티뷰·별도 창이 같은 값을 쓴다.
  const BADGE_CHAT_FONT_SCALE_KEY = "cheeseBadgeChatFontScale";
  const normalizeFontScalePercent = (value) =>
    CHAT_FONT_SCALE_STEPS.includes(value) ? value : 100;

  function createFontScaleControls({
    doc = globalThis.document,
    classPrefix = "mv-badge-chat",
    initial = 100,
    onChange = () => {}, // 크기를 화면에 적용한다(처음·저장값을 읽었을 때·눌렀을 때)
    onPick = () => {}, // 단추로 직접 바꿨을 때만(저장)
  } = {}) {
    if (!doc?.createElement) return null;
    let index = CHAT_FONT_SCALE_STEPS.indexOf(normalizeFontScalePercent(initial));
    const root = doc.createElement("div");
    root.className = `${classPrefix}-font-scale`;
    root.setAttribute("role", "group");
    root.setAttribute("aria-label", "모아보기 글자 크기");

    // 원본(배지 모아 챗 chzzk-badge-moa-popup-font-scale)과 같은 14px 아이콘.
    const ICON_PATHS = {
      down: "M1.196 7c0-.419.34-.758.758-.758h10.092a.758.758 0 0 1 0 1.516H1.954A.758.758 0 0 1 1.196 7Z",
      up: "M7.759 1.954a.758.758 0 1 0-1.517 0v4.288H1.954a.758.758 0 0 0 0 1.516h4.288v4.288a.758.758 0 0 0 1.517 0V7.758h4.287a.758.758 0 1 0 0-1.516H7.759V1.954Z",
    };
    const createButton = (direction, label, title) => {
      const button = doc.createElement("button");
      button.type = "button";
      button.className =
        `${classPrefix}-font-scale-button ${classPrefix}-font-scale-${direction}`;
      button.setAttribute("aria-label", label);
      button.title = title;
      const svgNs = "http://www.w3.org/2000/svg";
      const svg = doc.createElementNS?.(svgNs, "svg");
      if (svg) {
        svg.setAttribute("viewBox", "0 0 14 14");
        svg.setAttribute("width", "14");
        svg.setAttribute("height", "14");
        svg.setAttribute("fill", "none");
        svg.setAttribute("aria-hidden", "true");
        svg.setAttribute("focusable", "false");
        const path = doc.createElementNS(svgNs, "path");
        path.setAttribute("fill", "currentColor");
        if (direction === "down") {
          path.setAttribute("fill-rule", "evenodd");
          path.setAttribute("clip-rule", "evenodd");
        }
        path.setAttribute("d", ICON_PATHS[direction]);
        svg.append(path);
        button.append(svg);
      } else {
        button.textContent = direction === "down" ? "−" : "+";
      }
      return button;
    };
    const down = createButton("down", "모아보기 글자 크기 줄이기", "글자 크기 줄이기");
    const value = doc.createElement("span");
    value.className = `${classPrefix}-font-scale-value`;
    value.setAttribute("aria-live", "polite");
    const up = createButton("up", "모아보기 글자 크기 늘리기", "글자 크기 늘리기");
    root.append(down, value, up);

    const update = () => {
      const percent = CHAT_FONT_SCALE_STEPS[index];
      value.textContent = `${percent}%`;
      down.disabled = index === 0;
      up.disabled = index === CHAT_FONT_SCALE_STEPS.length - 1;
      onChange(percent);
    };
    down.addEventListener("click", () => {
      index = Math.max(0, index - 1);
      update();
      onPick(CHAT_FONT_SCALE_STEPS[index]);
    });
    up.addEventListener("click", () => {
      index = Math.min(CHAT_FONT_SCALE_STEPS.length - 1, index + 1);
      update();
      onPick(CHAT_FONT_SCALE_STEPS[index]);
    });
    update();
    const set = (percent) => {
      const next = CHAT_FONT_SCALE_STEPS.indexOf(normalizeFontScalePercent(percent));
      if (next === index) return;
      index = next;
      update();
    };
    return { element: root, steps: CHAT_FONT_SCALE_STEPS, set };
  }

  // 읽지 않은 채팅을 닉네임별로 묶는다. 가장 최근에 말한 사람이 앞에 온다.
  function collectPillActors(messages) {
    const actors = new Map();
    messages.forEach((message, order) => {
      const nickname = String(message.actorNickname || message.nickname || "알 수 없음");
      let actor = actors.get(nickname);
      if (!actor) {
        actor = { nickname, count: 0, roles: new Set(), last: 0, markVariant: "" };
        actors.set(nickname, actor);
      }
      actor.count += 1;
      actor.last = order;
      if (MARK_VARIANTS.includes(message.markVariant)) actor.markVariant = message.markVariant;
      (message.roles || [message.role]).forEach((role) => {
        if (ROLE_SET.has(role)) actor.roles.add(role);
      });
    });
    return [...actors.values()].sort((left, right) => right.last - left.last);
  }

  // 알림 버튼 표시. 여러 명이면 순환하고, 새 채팅이 오면 맨 앞 사람을 잠시 고정한 채
  // 역할색으로 빛난다. 라이브 채팅 프레임과 다시보기 피드가 함께 쓴다.
  function createBadgePill({ trigger, badges, label, count, classPrefix, onPaint = null }) {
    const doc = trigger.ownerDocument;
    const view = doc.defaultView;
    let actors = [];
    let compact = false;
    let glow = true;
    let index = 0;
    let signature = "";
    let cycleTimer = 0;
    let attentionTimer = 0;
    let lockUntil = 0;
    let paintedKey = "";
    // 채팅창 패널로 붙어 있을 때: "open"(펼침) | "closed"(접힘) | ""(팝업). 펼친 동안은 새 채팅이 바로 패널에 보여
    // '새 채팅 없음'에 머물렀다 → '모아보기 N ▴'(모은 개수·접기)로 보인다. 패널이 바로 아래 보여 '배지 채팅'은 겹친다. 접힌 동안은 지금처럼 새 채팅 + ▾.
    let panel = "";
    let total = 0;
    // 패널로 붙어 있으면 브라우저 기본 툴팁(title) 대신 커스텀 말풍선(data-cheese-tip, createHeadTooltip)으로.
    // 팝업일 때는 지금처럼 title.
    function setTip(text) {
      if (panel) {
        trigger.removeAttribute?.("title");
        trigger.setAttribute("data-cheese-tip", text);
      } else {
        trigger.removeAttribute?.("data-cheese-tip");
        trigger.title = text;
      }
    }
    let chevron = null; // 패널로 붙을 때 처음 만든다
    let chevronPath = null;
    function ensureChevron() {
      if (chevron || !panel) return;
      const ns = "http://www.w3.org/2000/svg";
      chevron = doc.createElementNS(ns, "svg");
      for (const [name, value] of [["class", `${classPrefix}-pill-chevron`], ["viewBox", "0 0 24 24"], ["width", "12"],
        ["height", "12"], ["fill", "none"], ["stroke", "currentColor"], ["stroke-width", "2.6"],
        ["stroke-linecap", "round"], ["stroke-linejoin", "round"], ["aria-hidden", "true"]]) chevron.setAttribute(name, value);
      chevronPath = doc.createElementNS(ns, "path");
      chevron.append(chevronPath);
      trigger.append(chevron);
    }

    function stopCycle() {
      if (cycleTimer) view.clearInterval(cycleTimer);
      cycleTimer = 0;
    }

    function clearAttention() {
      view.clearTimeout(attentionTimer);
      attentionTimer = 0;
      lockUntil = 0;
      trigger.classList.remove("is-attention");
    }

    function roleImage(role, className = "") {
      const [alt, src] = ROLE_BADGES[role];
      const image = doc.createElement("img");
      image.src = src;
      image.alt = alt;
      image.width = 16;
      image.height = 16;
      image.decoding = "async";
      if (className) image.className = className;
      return image;
    }

    function paint() {
      ensureChevron();
      if (chevron) {
        chevron.style.display = panel ? "" : "none";
        chevronPath.setAttribute("d", panel === "open" ? "m6 15 6-6 6 6" : "m6 9 6 6 6-6");
      }
      trigger.classList.toggle("is-panel-open", panel === "open");
      if (panel === "open") {
        // 펼친 패널: 모은 개수와 접기. 반짝임·순환 없이.
        trigger.classList.toggle("is-compact", compact);
        // 색은 '새 채팅 없음'과 같은 차분한 색(is-empty)으로 — 분홍은 새 채팅이 온 것처럼 읽힌다.
        trigger.classList.add("is-empty");
        trigger.classList.remove("has-unseen", "is-rotating");
        ROLE_ORDER.forEach((item) => trigger.classList.remove(`is-role-${item}`));
        const key = `p:${compact ? 1 : 0}:${total}`;
        if (key === paintedKey) return;
        paintedKey = key;
        badges.replaceChildren();
        label.replaceChildren();
        const name = doc.createElement("span");
        name.className = `${classPrefix}-name`;
        name.textContent = "모아보기";
        label.append(name);
        count.textContent = total > 99 ? "99+" : String(total);
        count.hidden = total <= 0;
        const text = `배지 채팅 ${total}개 · 패널 접기`;
        trigger.setAttribute("aria-label", text);
        setTip(text);
        onPaint?.();
        return;
      }
      const locked = Date.now() < lockUntil;
      const actor = actors.length
        ? actors[locked ? 0 : index % actors.length]
        : null;
      const unseen = actors.reduce((sum, item) => sum + item.count, 0);
      const role = actor
        ? PILL_ROLE_PRIORITY.find((item) => actor.roles.has(item)) || ""
        : "";
      trigger.classList.toggle("is-compact", compact);
      trigger.classList.toggle("is-empty", !actor);
      trigger.classList.toggle("has-unseen", unseen > 0);
      trigger.classList.toggle(
        "is-rotating",
        !compact && actors.length > 1 && !locked,
      );
      ROLE_ORDER.forEach((item) =>
        trigger.classList.toggle(`is-role-${item}`, item === role),
      );
      // 다시보기는 재생 틱마다 부른다. 보이는 내용이 같으면 배지 img 를 다시 만들지 않는다.
      const key = (panel === "closed" ? "pc:" : "") + (compact
        ? `c:${unseen}`
        : actor
          ? `a:${actor.nickname}:${actor.count}:${[...actor.roles].join(",")}:${actor.markVariant || ""}`
          : "e");
      if (key === paintedKey) return;
      paintedKey = key;
      badges.replaceChildren();
      label.replaceChildren();
      let shown = 0;
      let text = "새 채팅 없음";
      if (compact) {
        shown = unseen;
        if (unseen) text = panel ? `읽지 않은 배지 채팅 ${unseen}개` : `읽지 않은 배지 채팅 ${unseen}개, 모아보기 열기`;
      } else if (actor) {
        shown = actor.count;
        ROLE_ORDER.filter(
          (item) => item !== "partner" && actor.roles.has(item),
        ).forEach((item) => badges.append(roleImage(item)));
        const name = doc.createElement("span");
        name.className = `${classPrefix}-name`;
        name.textContent = actor.nickname;
        label.append(name);
        if (actor.roles.has("partner")) {
          // 인증 마크는 종류(파트너·챌린저·공식)에 맞는 그림으로.
          const mark = roleImage("partner", `${classPrefix}-partner-mark`);
          if (MARK_ICONS[actor.markVariant]) mark.src = MARK_ICONS[actor.markVariant];
          label.append(mark);
        }
        text = `${actor.nickname} 배지 채팅 ${actor.count}개 모아보기`;
      } else {
        // 글자 줄임(…)이 되게 span 에 담는다(label 은 inline-flex 라 바로 넣으면 말줄임 없이 잘렸다).
        const empty = doc.createElement("span");
        empty.className = `${classPrefix}-name`;
        empty.textContent = "새 채팅 없음";
        label.append(empty);
      }
      count.textContent = shown > 99 ? "99+" : shown ? String(shown) : "";
      count.hidden = shown <= 0;
      if (panel === "closed") text += " · 패널 펼치기";
      trigger.setAttribute("aria-label", text);
      setTip(text);
      onPaint?.();
    }

    function render(next) {
      actors = next.actors || [];
      compact = next.compact === true;
      glow = next.glow !== false;
      panel = next.panel === "open" || next.panel === "closed" ? next.panel : "";
      total = Math.max(0, Number(next.total) || 0);
      if (panel === "open") {
        // 펼친 패널에서는 이름 순환·강조를 하지 않는다.
        actors = [];
        signature = "";
        stopCycle();
        clearAttention();
        paint();
        return;
      }
      if (!glow || !actors.length) clearAttention();
      const nextSignature = actors
        .map((actor) => `${actor.nickname}:${actor.count}:${actor.last}`)
        .join("\u001f");
      if (nextSignature !== signature) {
        signature = nextSignature;
        index = 0;
      }
      if (compact || actors.length <= 1) {
        stopCycle();
      } else if (!cycleTimer) {
        cycleTimer = view.setInterval(() => {
          if (Date.now() < lockUntil || actors.length <= 1) return;
          index = (index + 1) % actors.length;
          paint();
        }, PILL_CYCLE_INTERVAL_MS);
      }
      paint();
    }

    function attention() {
      if (!glow || !actors.length) return;
      lockUntil = Date.now() + PILL_ATTENTION_DURATION_MS;
      index = 0;
      view.clearTimeout(attentionTimer);
      trigger.classList.remove("is-attention");
      void trigger.offsetWidth;
      trigger.classList.add("is-attention");
      attentionTimer = view.setTimeout(() => {
        attentionTimer = 0;
        lockUntil = 0;
        trigger.classList.remove("is-attention");
        paint();
      }, PILL_ATTENTION_DURATION_MS);
      paint();
    }

    function dispose() {
      stopCycle();
      clearAttention();
    }

    return { render, attention, clearAttention, dispose };
  }

  // 팝업 펼침·접힘 애니메이션. 접히는 동안에는 inert 로 클릭을 막고, 끝나면 숨긴다.
  function createPopoverMotion(popover) {
    const view = popover.ownerDocument.defaultView;
    let timer = 0;
    const reducedMotion = () =>
      view.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

    function open() {
      view.clearTimeout(timer);
      popover.classList.remove("is-opening", "is-closing");
      popover.inert = false;
      popover.hidden = false;
      if (reducedMotion()) return;
      void popover.offsetWidth;
      popover.classList.add("is-opening");
      timer = view.setTimeout(
        () => popover.classList.remove("is-opening"),
        POPOVER_OPEN_MS,
      );
    }

    function close(immediate = false) {
      view.clearTimeout(timer);
      popover.classList.remove("is-opening");
      if (immediate || popover.hidden || reducedMotion()) {
        popover.classList.remove("is-closing");
        popover.inert = false;
        popover.hidden = true;
        return;
      }
      popover.classList.add("is-closing");
      popover.inert = true;
      timer = view.setTimeout(() => {
        popover.classList.remove("is-closing");
        popover.inert = false;
        popover.hidden = true;
      }, POPOVER_CLOSE_MS);
    }

    return { open, close, dispose: () => view.clearTimeout(timer) };
  }

  // ── 채팅창 패널(위·아래) ───────────────────────────────────────────────────────
  // 모아보기 팝업을 채팅창 세로 줄 안(채팅 목록 위 또는 아래)으로 옮겨 붙인다. 팝업처럼 채팅을
  // 덮지 않고 채팅 목록이 그만큼 줄어든다. 가장자리 손잡이로 높이를 바꾸고, 접으면 높이 0 으로
  // 미끄러져 들어간다. 배지 모아 챗의 '팝업 고정(핀)' 대신이다.
  // - 채팅창(세로 줄)이 BADGE_DOCK_MIN_HOST_PX 보다 낮으면 패널을 쓰지 않고 팝업만 쓴다(멀티뷰 칸 등).
  //   고정해 둔 상태는 기억해 두었다가 높이가 다시 넉넉해지면 되돌린다.
  // - findLayout() 은 { host(세로 flex 줄), list(그 안의 채팅 목록 칸) } 를 돌려준다.
  const BADGE_DOCK_MIN_HOST_PX = 420;
  const BADGE_DOCK_MIN_CHAT_PX = 140; // 패널을 늘려도 채팅 목록은 이만큼 남긴다
  const BADGE_DOCK_MIN_PX = 96;
  const BADGE_DOCK_DEFAULT_PX = 220;
  const BADGE_DOCK_POSITIONS = ["top", "bottom"];

  // 확장을 다시 불러오거나 업데이트하면 이미 열린 탭의 콘텐츠 스크립트는 주인 없이 남는다. 그때 chrome.storage·runtime 을
  // 건드리면 'Extension context invalidated' 오류가 났다(패널 정리·위치 바꾸기 등). 끊겼는지 보고 조용히 멈춘다.
  // 끊기면 chrome.runtime 은 남고 id 가 비거나 읽기가 throw 한다. runtime 자체가 없으면(시험용 가짜 문서) 살아 있다고 본다.
  function extensionAlive() {
    try {
      const runtime = globalThis.chrome?.runtime;
      return !runtime || Boolean(runtime.id);
    } catch {
      return false;
    }
  }
  function normalizeBadgeDockState(value) {
    const raw = value && typeof value === "object" ? value : {};
    const height = Number(raw.height);
    return {
      docked: raw.docked === true,
      position: BADGE_DOCK_POSITIONS.includes(raw.position) ? raw.position : "top",
      height: Number.isFinite(height)
        ? Math.round(Math.min(900, Math.max(BADGE_DOCK_MIN_PX, height)))
        : BADGE_DOCK_DEFAULT_PX,
      collapsed: raw.collapsed === true,
    };
  }

  // 채팅 목록 칸 찾기: 목록 맨 아래 표식(_list_bottom_)에서 올라가며 제목(h2)이 든 세로 줄을 만나면 그 줄이
  // host, 바로 아래 자식이 list 다. 라이브(aside#aside-chatting)·다시보기(aside#vod-aside 안 컨테이너)·
  // 채팅 전용 창이 모두 '머리줄 → (랭킹) → 목록 → (입력창)' 세로 줄이다(2026-11-28 실측).
  // ⚠ 고정 메시지(_fixed_, 목록과 같은 상자 안에 떠 있다)에도 숨은 h2 가 있다(2026-12-23 실측). 그것을 제목으로 보면
  //   고정 메시지가 있는 방송에서만 패널이 목록 옆 칸에 끼어 채팅 폭이 353 → 24px 로 줄어 보이지 않는다.
  function findChatHeading(host, root) {
    return Array.from(host.querySelectorAll("h2")).find((heading) => {
      const fixed = heading.closest('[class*="_fixed_"]');
      return !fixed || fixed === root || !root.contains(fixed);
    }) || null;
  }
  function findChatColumn(root) {
    const bottom = root?.querySelector?.('[class*="_list_bottom_"]');
    if (!bottom) return null;
    let list = bottom;
    while (list.parentElement && list.parentElement !== root.parentElement) {
      if (findChatHeading(list.parentElement, root)) break;
      list = list.parentElement;
    }
    const host = list.parentElement;
    if (!host || host === root.parentElement) return null;
    return { host, list, heading: findChatHeading(host, root) };
  }

  function createBadgeDock({
    popover,
    resizeHandle,
    findLayout,
    classPrefix,
    storageKey,
    storage = globalThis.chrome?.storage?.local,
    minHostHeight = BADGE_DOCK_MIN_HOST_PX,
    onStateChange = () => {},
  }) {
    const doc = popover.ownerDocument;
    const view = doc.defaultView;
    let state = normalizeBadgeDockState(null);
    let loaded = false;
    let available = false;
    let placed = null; // { host, list } 지금 패널이 붙어 있는 자리
    let home = null; // 팝업 원래 자리(부모·다음 형제)
    let hostObserver = null;
    let observedHost = null;
    let drag = null;
    let saveTimer = 0;
    let disposed = false;

    function save() {
      view.clearTimeout(saveTimer);
      saveTimer = view.setTimeout(() => {
        saveTimer = 0;
        if (!extensionAlive()) return;
        try {
          storage?.set?.({ [storageKey]: { ...state } })?.catch?.(() => {});
        } catch {}
      }, 150);
    }

    // 다른 탭에서 패널 위치(팝업·위·아래)를 바꾸면 이 탭도 따라간다.
    // 높이와 접힘은 탭마다 창 크기·보는 상황이 달라 따라가지 않는다.
    // ⚠ 이 탭에 아직 쓰지 않은 변경이 있으면 이 탭 것이 이긴다. 그러지 않으면 늦게 도착한 자기 알림이
    // 방금 바꾼 위치를 되돌린다.
    function onStorageChanged(changes) {
      const change = changes?.[storageKey];
      if (disposed || !loaded || !change || saveTimer) return;
      const next = normalizeBadgeDockState(change.newValue);
      // 이 탭이 쓴 값도 알림으로 돌아오지만 위치가 같아 아무것도 하지 않는다.
      if (next.docked === state.docked && next.position === state.position) return;
      orderFix = { host: null, at: 0, gaveUp: false }; // 다른 탭에서 옮긴 위치로 간다
      state.docked = next.docked;
      state.position = next.position;
      if (!next.docked) state.collapsed = false;
      if (placed) animate();
      if (next.docked) refresh();
      else restoreHome();
      onStateChange(api);
    }
    try {
      storage?.onChanged?.addListener?.(onStorageChanged);
    } catch {}

    function layout() {
      try {
        return findLayout() || null;
      } catch {
        return null;
      }
    }

    function hostHeight(found) {
      if (!found?.host) return 0;
      // 패널이 이미 붙어 있으면 그 높이를 빼지 않아도 된다(세로 줄 전체 높이를 본다).
      return found.host.getBoundingClientRect().height;
    }

    function maxPanelHeight(found) {
      if (!found?.list) return BADGE_DOCK_DEFAULT_PX;
      const listHeight = found.list.getBoundingClientRect().height;
      const current = placed && !state.collapsed ? popover.getBoundingClientRect().height : 0;
      return Math.max(BADGE_DOCK_MIN_PX, Math.floor(listHeight + current - BADGE_DOCK_MIN_CHAT_PX));
    }

    function observeHost(host) {
      if (observedHost === host) return;
      hostObserver?.disconnect();
      observedHost = host || null;
      if (!host || !view.ResizeObserver) return;
      hostObserver = new view.ResizeObserver(() => refresh());
      hostObserver.observe(host);
    }

    function restoreHome() {
      if (!placed) return;
      placed = null;
      popover.classList.remove(
        `${classPrefix}-docked`, "is-dock-top", "is-dock-bottom", "is-collapsed", "is-dock-animating",
      );
      popover.style.removeProperty("height");
      popover.style.removeProperty("--cheese-badge-dock-height");
      popover.hidden = true;
      popover.inert = false;
      if (home?.parent?.isConnected) {
        if (home.next?.parentNode === home.parent) home.parent.insertBefore(popover, home.next);
        else home.parent.append(popover);
      }
    }

    function applyHeight(found = placed) {
      if (!placed) return;
      const height = Math.min(state.height, maxPanelHeight(found));
      popover.style.setProperty("--cheese-badge-dock-height", `${Math.round(height)}px`);
      resizeHandle?.setAttribute("aria-valuenow", String(Math.round(height)));
    }

    // 순서 고치기 다툼 막기: 치지직이 목록 바로 앞(뒤)에 요소를 계속 다시 끼우는 채팅창이 있다(실기기 기록: 0.27초마다
    // 패널이 세 번 빠졌다 붙음). 우리가 그때마다 패널을 다시 끼우면 서로 자리를 뺏어, 포인터 캡처가 풀려 높이 조절이
    // 안 되고 스크롤이 처음으로 돌아가며 누르기와 떼기 사이에 요소가 옮겨져 클릭(지난 방송 열기)이 되지 않았다.
    // → 순서를 고친 뒤 1.5초 안에 또 어긋나면 그 채팅창에서는 순서를 더 고치지 않는다(패널을 잃었을 때만 다시 붙인다).
    let orderFix = { host: null, at: 0, gaveUp: false };
    function orderFixAllowed(host) {
      if (orderFix.host !== host) orderFix = { host, at: 0, gaveUp: false };
      if (orderFix.gaveUp || drag) return false;
      const now = Date.now();
      if (orderFix.at && now - orderFix.at < 1500) {
        orderFix.gaveUp = true;
        return false;
      }
      orderFix.at = now;
      return true;
    }
    // 위 패널 자리: 목록 바로 앞. 단 '채팅 이어보기'(content.js)의 '이전 채팅' 런처·패널([data-cheese-chat-history-ui])도
    // 목록 바로 앞에 끼므로, 그 묶음은 목록 쪽에 두고 그 앞에 선다. 그러지 않으면 둘이 '목록 바로 앞'을 서로 뺏어
    // 패널이 흔들리고, 런처가 패널 위(채팅과 떨어진 곳)에 나타났다.
    const isHistoryUi = (node) => node?.nodeType === 1 && node !== popover && node.hasAttribute("data-cheese-chat-history-ui");
    function topAnchor(list) {
      let anchor = list;
      while (isHistoryUi(anchor.previousElementSibling)) anchor = anchor.previousElementSibling;
      return anchor;
    }
    function topSpotOk(list) {
      let next = popover.nextElementSibling;
      while (isHistoryUi(next)) next = next.nextElementSibling;
      return next === list;
    }
    function place(found) {
      if (!home) home = { parent: popover.parentNode, next: popover.nextSibling };
      const want = state.position === "bottom" ? found.list.nextSibling : topAnchor(found.list);
      const parentOk = popover.parentNode === found.host;
      const spotOk = parentOk && (state.position === "bottom"
        ? popover.previousSibling === found.list
        : topSpotOk(found.list));
      if (!parentOk || (!spotOk && orderFixAllowed(found.host))) found.host.insertBefore(popover, want);
      placed = found;
      popover.hidden = false;
      popover.inert = state.collapsed;
      popover.classList.add(`${classPrefix}-docked`);
      popover.classList.toggle("is-dock-top", state.position === "top");
      popover.classList.toggle("is-dock-bottom", state.position === "bottom");
      popover.classList.toggle("is-collapsed", state.collapsed);
      popover.style.removeProperty("left");
      popover.style.removeProperty("top");
      popover.style.removeProperty("width");
      popover.style.removeProperty("height");
      applyHeight(found);
    }

    // 지금 상태에 맞춰 패널을 붙이거나 떼고, 바뀌었으면 알린다.
    function refresh() {
      if (disposed) return;
      const found = layout();
      observeHost(found?.host);
      const wasAvailable = available;
      const wasPlaced = Boolean(placed);
      available = Boolean(found) && hostHeight(found) >= minHostHeight;
      if (loaded && state.docked && available) place(found);
      else restoreHome();
      if (wasAvailable !== available || wasPlaced !== Boolean(placed)) onStateChange(api);
    }

    function animate() {
      if (view.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
      popover.classList.add("is-dock-animating");
      view.setTimeout(() => popover.classList.remove("is-dock-animating"), 320);
    }

    function dock(position) {
      orderFix = { host: null, at: 0, gaveUp: false }; // 직접 옮기는 것은 다툼이 아니다
      state.docked = true;
      if (BADGE_DOCK_POSITIONS.includes(position)) state.position = position;
      state.collapsed = false;
      save();
      animate();
      refresh();
      onStateChange(api);
    }

    function undock() {
      state.docked = false;
      state.collapsed = false;
      save();
      restoreHome();
      onStateChange(api);
    }

    function setCollapsed(collapsed) {
      if (!state.docked) return;
      state.collapsed = collapsed === true;
      save();
      animate();
      refresh();
      onStateChange(api);
    }

    // 손잡이: 위 패널은 아래 가장자리, 아래 패널은 위 가장자리를 끈다.
    function onPointerDown(event) {
      if (!placed || event.button !== 0) return;
      event.preventDefault();
      // 같은 손잡이에 붙은 팝업용 처리(호출한 쪽)는 돌지 않게 한다.
      event.stopImmediatePropagation();
      drag = {
        y: event.clientY,
        height: Math.min(state.height, maxPanelHeight(placed)),
        max: maxPanelHeight(placed),
        pointerId: event.pointerId,
      };
      resizeHandle.setPointerCapture?.(event.pointerId);
      // 끄는 동안은 창 전체에서 받는다. ⚠ 손잡이에만 걸면 캡처가 풀렸을 때(패널이 다시 끼워짐 등) 떼기를 놓쳐
      //   '끄는 중'에 갇히고, 손을 뗀 뒤 손잡이 위로 지나가기만 해도 높이가 바뀌었다.
      view.addEventListener("pointermove", onPointerMove, true);
      view.addEventListener("pointerup", onPointerUp, true);
      view.addEventListener("pointercancel", onPointerUp, true);
    }
    function endDrag() {
      drag = null;
      view.removeEventListener("pointermove", onPointerMove, true);
      view.removeEventListener("pointerup", onPointerUp, true);
      view.removeEventListener("pointercancel", onPointerUp, true);
      save();
    }
    function onPointerMove(event) {
      if (!drag || drag.pointerId !== event.pointerId || !placed) return;
      // 버튼이 이미 떼어져 있으면(떼기를 놓침) 끝낸다.
      if (event.pointerType === "mouse" && !(event.buttons & 1)) {
        endDrag();
        return;
      }
      event.stopImmediatePropagation();
      const delta = (event.clientY - drag.y) * (state.position === "bottom" ? -1 : 1);
      state.height = Math.round(Math.max(BADGE_DOCK_MIN_PX, Math.min(drag.max, drag.height + delta)));
      applyHeight();
    }
    function onPointerUp(event) {
      if (!drag || drag.pointerId !== event.pointerId) return;
      event.stopImmediatePropagation();
      endDrag();
    }
    function onKeyDown(event) {
      if (!placed || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const grow = (event.key === "ArrowDown") === (state.position === "top");
      state.height = Math.round(Math.max(BADGE_DOCK_MIN_PX,
        Math.min(maxPanelHeight(placed), state.height + (grow ? 24 : -24))));
      applyHeight();
      save();
    }
    // 팝업 모드의 손잡이 처리(호출한 쪽 것)보다 먼저 받는다(capture).
    resizeHandle?.addEventListener("pointerdown", onPointerDown, true);
    resizeHandle?.addEventListener("pointermove", onPointerMove, true);
    resizeHandle?.addEventListener("pointerup", onPointerUp, true);
    resizeHandle?.addEventListener("pointercancel", onPointerUp, true);
    resizeHandle?.addEventListener("keydown", onKeyDown, true);

    const api = {
      get state() {
        return { ...state };
      },
      // 패널로 쓸 수 있는 높이인가(아니면 팝업만).
      available: () => available,
      // 지금 패널로 붙어 있는가.
      isDocked: () => Boolean(placed),
      isExpanded: () => Boolean(placed) && !state.collapsed,
      dock,
      undock,
      expand: () => setCollapsed(false),
      collapse: () => setCollapsed(true),
      toggleExpanded: () => setCollapsed(!state.collapsed),
      refresh,
      // 붙어 있어야 하는데 자리를 잃었으면(채팅 목록이 아직 없었거나 치지직이 줄을 다시 그림) 다시 붙인다.
      // 목록 바로 앞/뒤가 아니어도 다시 붙인다. 채팅 팝업을 닫으면 치지직이 목록부터 다시 그리고
      // 랭킹을 목록 앞에 끼워 넣어, 위 패널이 랭킹 위로 밀려 올라가 있었다.
      // 채팅 감시에서 자주 부르므로, 할 일이 없으면 레이아웃을 읽지 않는다(형제 비교만).
      check() {
        if (disposed || !loaded || !state.docked) return;
        if (placed && popover.parentNode === placed.host && placed.list.isConnected) {
          // ⚠ place() 와 같은 기준이어야 한다. 다르면 '이전 채팅' 런처가 사이에 있을 때 여기서는 어긋났다고 보고
          // refresh → 패널 스타일 쓰기 → 채팅창 감시 → check 가 끝없이 돌아 페이지가 멈췄다.
          const spotOk = state.position === "bottom"
            ? popover.previousSibling === placed.list
            : topSpotOk(placed.list);
          if (spotOk || drag || (orderFix.host === placed.host && orderFix.gaveUp)) return;
        }
        refresh();
      },
      load(value) {
        orderFix = { host: null, at: 0, gaveUp: false };
        state = normalizeBadgeDockState(value);
        loaded = true;
        refresh();
        onStateChange(api);
      },
      dispose() {
        disposed = true;
        if (drag) endDrag();
        hostObserver?.disconnect();
        view.clearTimeout(saveTimer);
        try {
          storage?.onChanged?.removeListener?.(onStorageChanged);
        } catch {}
        restoreHome();
        resizeHandle?.removeEventListener("pointerdown", onPointerDown, true);
        resizeHandle?.removeEventListener("pointermove", onPointerMove, true);
        resizeHandle?.removeEventListener("pointerup", onPointerUp, true);
        resizeHandle?.removeEventListener("pointercancel", onPointerUp, true);
        resizeHandle?.removeEventListener("keydown", onKeyDown, true);
      },
    };
    return api;
  }

  // 팝업 머리줄 도구: 팝업일 때는 '패널로 고정'(위·아래 고르기), 패널일 때는 위/아래 바꾸기·접기.
  // 채팅 더보기 메뉴 옆 패널(content.js)과 모아보기 사이의 명령 이벤트 이름.
  const BADGE_CHAT_COMMAND_EVENT = "cheese-badge-chat-command";

  function createBadgeDockTools({ doc, classPrefix, dock, onClose }) {
    const svgNs = "http://www.w3.org/2000/svg";
    const icon = (d) => {
      const svg = doc.createElementNS(svgNs, "svg");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("width", "15");
      svg.setAttribute("height", "15");
      svg.setAttribute("fill", "none");
      svg.setAttribute("stroke", "currentColor");
      svg.setAttribute("stroke-width", "2");
      svg.setAttribute("stroke-linecap", "round");
      svg.setAttribute("stroke-linejoin", "round");
      svg.setAttribute("aria-hidden", "true");
      for (const part of d.split("|")) {
        const path = doc.createElementNS(svgNs, "path");
        path.setAttribute("d", part);
        svg.append(path);
      }
      return svg;
    };
    const button = (cls, label, iconPath) => {
      const el = doc.createElement("button");
      el.type = "button";
      el.className = `${classPrefix}-dock-button ${cls}`;
      el.setAttribute("aria-label", label);
      el.title = label;
      if (iconPath) el.append(icon(iconPath));
      return el;
    };
    const root = doc.createElement("span");
    root.className = `${classPrefix}-dock-tools`;
    // 팝업일 때: 패널로 고정(메뉴).
    const pin = button(`${classPrefix}-dock-pin`, "채팅창 패널로 고정", "M3 5h18|M3 19h18|M7 9h10v6H7z");
    pin.setAttribute("aria-haspopup", "menu");
    pin.setAttribute("aria-expanded", "false");
    const menu = doc.createElement("div");
    menu.className = `${classPrefix}-dock-menu`;
    menu.setAttribute("role", "menu");
    menu.hidden = true;
    const menuItem = (position, text) => {
      const item = doc.createElement("button");
      item.type = "button";
      item.setAttribute("role", "menuitem");
      item.dataset.position = position;
      item.textContent = text;
      menu.append(item);
      return item;
    };
    menuItem("top", "채팅창 위쪽 패널로 고정");
    menuItem("bottom", "채팅창 아래쪽 패널로 고정");
    // 패널일 때: 위/아래·접기.
    const seg = doc.createElement("span");
    seg.className = `${classPrefix}-dock-seg`;
    seg.setAttribute("role", "group");
    seg.setAttribute("aria-label", "패널 위치");
    const segTop = doc.createElement("button");
    segTop.type = "button";
    segTop.textContent = "위";
    segTop.dataset.position = "top";
    segTop.setAttribute("aria-label", "채팅창 위쪽에 두기");
    const segBottom = doc.createElement("button");
    segBottom.type = "button";
    segBottom.textContent = "아래";
    segBottom.dataset.position = "bottom";
    segBottom.setAttribute("aria-label", "채팅창 아래쪽에 두기");
    seg.append(segTop, segBottom);
    const fold = button(`${classPrefix}-dock-fold`, "패널 접기", "m6 15 6-6 6 6");
    root.append(pin, menu, seg, fold);

    const closeMenu = () => {
      menu.hidden = true;
      pin.setAttribute("aria-expanded", "false");
    };
    pin.addEventListener("click", (event) => {
      event.stopPropagation();
      menu.hidden = !menu.hidden;
      pin.setAttribute("aria-expanded", String(!menu.hidden));
    });
    menu.addEventListener("click", (event) => {
      const item = event.target.closest?.("[data-position]");
      if (!item) return;
      event.stopPropagation();
      closeMenu();
      onClose?.();
      dock.dock(item.dataset.position);
    });
    seg.addEventListener("click", (event) => {
      const item = event.target.closest?.("[data-position]");
      if (!item) return;
      event.stopPropagation();
      dock.dock(item.dataset.position);
    });
    fold.addEventListener("click", (event) => {
      event.stopPropagation();
      dock.collapse();
    });
    const onDocPointerDown = (event) => {
      if (!menu.hidden && !root.contains(event.target)) closeMenu();
    };
    doc.addEventListener("pointerdown", onDocPointerDown, true);

    function sync() {
      const docked = dock.isDocked();
      const position = dock.state.position;
      pin.hidden = docked || !dock.available();
      seg.hidden = !docked;
      fold.hidden = !docked;
      if (docked) closeMenu();
      segTop.setAttribute("aria-pressed", String(position === "top"));
      segBottom.setAttribute("aria-pressed", String(position === "bottom"));
      fold.setAttribute("aria-label", position === "bottom" ? "패널 접기(아래로)" : "패널 접기(위로)");
      fold.title = fold.getAttribute("aria-label");
      fold.classList.toggle("is-down", position === "bottom");
    }
    sync();
    return {
      element: root,
      sync,
      dispose: () => doc.removeEventListener("pointerdown", onDocPointerDown, true),
    };
  }

  // ── 모아보기 카드(배지 모아 챗과 같은 모양) ───────────────────────────────────────
  // 배지 모아 챗(badge-popup-render.js createEntryItem·badge-popup.css)과 같은 구조·수치다.
  // item > head > head-main > [시간] + user(배지·닉네임·마크) (+ 블록보기는 시간이 뒤) / message > body
  // 한줄보기는 머리(head)를 왼쪽에 띄우고(float) 메시지가 옆으로 이어진다.
  const BADGE_LIGHT_HTML = 'html:not(.theme_dark):not([data-theme="dark"]):not([data-theme="theme_dark"])';
  const BADGE_DARK_HTML = 'html:is(.theme_dark, [data-theme="dark"], [data-theme="theme_dark"])';

  function formatClockTime(ms) {
    const date = new Date(ms);
    if (!Number.isFinite(date.getTime())) return "";
    return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  }

  function formatPlayTime(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const sec = total % 60;
    const two = (v) => String(v).padStart(2, "0");
    return h ? `${h}:${two(m)}:${two(sec)}` : `${two(m)}:${two(sec)}`;
  }

  function createBadgeItem(doc, p, message, opts = {}) {
    const el = (tag, cls) => {
      const node = doc.createElement(tag);
      node.className = cls;
      return node;
    };
    const role = ROLE_SET.has(message.role) ? message.role : "partner";
    const item = el("article", `${p}-item ${p}-item-highlight-${role}`);
    // 인증 마크 종류별 색(파트너 초록 · 챌린저 금색 · 공식 파랑, 배지 모아 챗 item-mark-*).
    if (role === "partner" && MARK_VARIANTS.includes(message.markVariant))
      item.classList.add(`${p}-item-mark-${message.markVariant}`);
    // 후원·구독·미션: 치지직 채팅 카드를 그대로 보여 준다(배지 모아 챗 원본 카드). 누르기는 막는다.
    const original = message.originalHtml ? sanitizeOriginalChat(doc, message.originalHtml) : null;
    if (original) {
      item.classList.add(`${p}-item-original-chat`, "is-special");
      const wrap = el("div", `${p}-original-chat`);
      wrap.dataset.kind = message.specialKind || "";
      wrap.setAttribute("aria-label", `${message.nickname || ""} ${message.text || ""}`.trim());
      wrap.append(original);
      const label = () => wrap.setAttribute("aria-label", spokenGiftText(original, p));
      if (applyGiftNameSpoilers(original, p, message, label)) label();
      item.append(wrap);
      appendExcludeButton(item);
      return item;
    }
    if (message.special) item.classList.add("is-special");
    if (opts.hideBackground && !message.special) item.classList.add("is-message-bg-hidden");
    if (opts.hideBorder) item.classList.add("is-message-border-hidden");
    const head = el("div", `${p}-item-head`);
    const headMain = el("div", `${p}-item-head-main`);
    const user = el("div", `${p}-item-user`);
    const split = splitDisplayBadges(message);
    const keep = (badge) =>
      !opts.roleBadgesOnly || ROLE_ORDER.includes(classifyBadgeRole([badge.src, badge.alt]));
    const badgeList = (badges, mark) => {
      if (!badges.length) return null;
      const box = el("span", `${p}-badge-list${mark ? ` ${p}-mark-list` : ""}`);
      badges.forEach((badge) => {
        const wrap = el("span", `${p}-badge${mark ? " is-mark" : ""}`);
        const image = doc.createElement("img");
        image.src = badge.src;
        // 배지 모아 챗처럼 닉네임 뒤쪽 마크는 장식 이미지로만 표시한다.
        image.alt = mark ? "" : badge.alt || "";
        image.decoding = "async";
        wrap.append(image);
        box.append(wrap);
      });
      return box;
    };
    const before = badgeList(split.before.filter(keep), false);
    if (before) user.append(before);
    const nickname = el("span", `${p}-item-nickname`);
    nickname.textContent = message.nickname || "알 수 없음";
    if (message.nicknameColor) nickname.style.color = message.nicknameColor;
    user.append(nickname);
    const after = badgeList(split.after.filter(keep), true);
    if (after) user.append(after);
    if (opts.showTime && message.timeText) {
      const time = el("time", `${p}-item-time`);
      time.textContent = message.timeText;
      if (opts.displayStyle === "block") headMain.append(user, time);
      else headMain.append(time, user);
    } else {
      headMain.append(user);
    }
    head.append(headMain);
    const body = el("div", `${p}-item-message`);
    if (message.messageColor) body.style.color = message.messageColor;
    const text = el("span", `${p}-item-message-body`);
    appendMessageParts(doc, text, message);
    body.append(text);
    item.append(head, body);
    appendExcludeButton(item);
    return item;

    // 이 사람 빼기(마우스를 올리면 오른쪽 위에 뜬다). 투명 닉네임은 이름을 목록에 넣지 않으므로 달지 않는다.
    function appendExcludeButton(item) {
      if (typeof opts.onExclude === "function" && message.nickname && !isTransparentSender(message)) {
        const exclude = el("button", `${p}-item-exclude`);
        exclude.type = "button";
        exclude.title = "이 사람 모아보기에서 빼기";
        exclude.setAttribute("aria-label", `${message.nickname} 님 모아보기에서 빼기`);
        const svgNs = "http://www.w3.org/2000/svg";
        const icon = doc.createElementNS(svgNs, "svg");
        icon.setAttribute("viewBox", "0 0 24 24");
        icon.setAttribute("width", "14");
        icon.setAttribute("height", "14");
        icon.setAttribute("fill", "none");
        icon.setAttribute("stroke", "currentColor");
        icon.setAttribute("stroke-width", "2");
        icon.setAttribute("stroke-linecap", "round");
        icon.setAttribute("aria-hidden", "true");
        const path = doc.createElementNS(svgNs, "path");
        // 사람 + 빼기
        path.setAttribute("d", "M15 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6M16 11h6");
        icon.append(path);
        exclude.append(icon);
        exclude.addEventListener("click", (event) => {
          event.stopPropagation();
          opts.onExclude(message);
        });
        item.append(exclude);
      }
    }
  }

  function dayKeyOf(ms) {
    const date = new Date(ms);
    return Number.isFinite(date.getTime()) ? `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}` : "";
  }

  // 날짜 구분선(예: 11월 29일 토요일).
  function createDateDivider(doc, p, ms) {
    const date = new Date(ms);
    const divider = doc.createElement("div");
    divider.className = `${p}-date-divider`;
    divider.setAttribute("role", "separator");
    const label = doc.createElement("span");
    const today = new Date();
    const sameYear = date.getFullYear() === today.getFullYear();
    label.textContent = `${sameYear ? "" : `${date.getFullYear()}년 `}${date.getMonth() + 1}월 ${date.getDate()}일 ` +
      `${"일월화수목금토"[date.getDay()]}요일`;
    divider.append(label);
    return divider;
  }

  // 메시지 글자와 이모티콘을 차례대로 넣는다(이모티콘이 없으면 글자만).
  function appendMessageParts(doc, target, message) {
    const parts = Array.isArray(message?.parts) && message.parts.some((part) => part.e) ? message.parts : null;
    if (!parts) {
      target.textContent = message?.text || "";
      return;
    }
    parts.forEach((part) => {
      if (part.e) {
        const image = doc.createElement("img");
        image.src = part.e;
        image.alt = part.a || "";
        image.decoding = "async";
        image.className = "is-emote";
        target.append(image);
      } else if (part.t) {
        target.append(doc.createTextNode(part.t));
      }
    });
  }

  // 모아보기 목록 이동 버튼(팝업·패널·멀티뷰 다시보기 공용): 아래 오른쪽에 '최신 채팅으로', 그 바로 위에 '맨 위로'.
  // 목록은 과거 → 최신(위 → 아래)이라 오래 모으면 맨 위('지난 방송' 묶음·첫 채팅)까지 한참 올려야 했다.
  // - 버튼이 채팅을 가리지 않게, 직접 스크롤하는 동안과 그 뒤 잠깐만 보이고 사라진다. 사라진 뒤에는 버튼 자리
  //   근처로 마우스를 가져가면 다시 보인다. 새 채팅이 붙어 목록이 저절로 내려갈 때(스크롤 이벤트)는 띄우지 않는다
  //   → 휠·터치·키·스크롤 막대 누르기처럼 사람이 움직인 직후의 스크롤만 센다.
  // - 버튼은 목록 밖(팝업·패널 상자)에 두어 목록 다시 그리기에 휩쓸리지 않는다. 목록 위·아래 끝까지의 거리
  //   (머리줄·손잡이·패널 위치에 따라 다름)는 보일 때만 잰다.
  const LIST_FAB_SHOW_MS = 1500; // 스크롤을 멈춘 뒤 보이는 시간
  const LIST_FAB_NEAR_PX = 44; // 버튼 자리에서 이 거리 안이면 다시 보인다
  const LIST_FAB_SIZE_PX = 28; // 버튼 크기(CSS .-jump 와 같게)
  const LIST_FAB_GAP_PX = 6; // '맨 위로'와 '최신 채팅으로' 사이
  function createListJumpFabs({ win, doc, list, host, classPrefix: p }) {
    if (!win || !doc || !list || !host) return { update() {}, dispose() {} };
    const svgNs = "http://www.w3.org/2000/svg";
    const make = (dir, label, d) => {
      const button = doc.createElement("button");
      button.type = "button";
      button.className = `${p}-jump ${p}-to-${dir}`;
      button.setAttribute("aria-label", label);
      // 브라우저 기본 title 대신 머리줄과 같은 커스텀 말풍선(createHeadTooltip).
      button.setAttribute("data-cheese-tip", label);
      button.tabIndex = -1;
      if (doc.createElementNS) {
        const svg = doc.createElementNS(svgNs, "svg");
        for (const [k, v] of [["viewBox", "0 0 24 24"], ["width", "15"], ["height", "15"], ["fill", "none"],
          ["stroke", "currentColor"], ["stroke-width", "2.2"], ["stroke-linecap", "round"], ["stroke-linejoin", "round"],
          ["aria-hidden", "true"]]) svg.setAttribute(k, v);
        const path = doc.createElementNS(svgNs, "path");
        path.setAttribute("d", d);
        svg.append(path);
        button.append(svg);
      }
      host.append(button);
      // 버튼마다 따로 붙인다(host 전체에 붙이면 머리줄 말풍선과 겹친다).
      const tooltip = createHeadTooltip({ win, doc, head: button, classPrefix: p, attrOnly: true });
      return { dir, button, tooltip, shown: false };
    };
    const fabs = [
      make("top", "맨 위로", "M12 19V5M5 12l7-7 7 7"),
      make("bottom", "최신 채팅으로", "M12 5v14M19 12l-7 7-7-7"),
    ];
    let frame = 0;
    let activeUntil = 0; // 직접 스크롤한 뒤 이 시각까지 보인다
    let intentUntil = 0; // 사람이 움직인 직후(이 안의 스크롤만 센다)
    let pointerDown = false; // 스크롤 막대를 끄는 중
    let near = new Set(); // 마우스가 가까운 버튼
    let hideTimer = 0;
    const now = () => Date.now();
    function eligible(dir) {
      if (list.hidden || list.clientHeight <= 0) return false;
      if (dir === "top") return list.scrollTop > Math.max(120, list.clientHeight * 0.8);
      const fromBottom = list.scrollHeight - list.scrollTop - list.clientHeight;
      return fromBottom > Math.max(60, list.clientHeight * 0.3);
    }
    // 두 버튼은 아래 오른쪽에 모은다: '최신 채팅으로' 자리 바로 위에 '맨 위로'. 한 곳에 마우스를 가져가면 둘 다 보이고,
    // 목록 위쪽(올려 읽는 지난 채팅)을 가리지 않는다. '최신 채팅으로'가 숨어도 '맨 위로'는 내려앉지 않는다
    // (누르려는 순간 자리가 바뀌면 잘못 누른다).
    function place(fab) {
      const hostRect = host.getBoundingClientRect();
      const listRect = list.getBoundingClientRect();
      const base = Math.max(0, Math.round(hostRect.bottom - listRect.bottom)) + 8;
      const bottom = `${fab.dir === "top" ? base + LIST_FAB_SIZE_PX + LIST_FAB_GAP_PX : base}px`;
      if (fab.button.style.bottom !== bottom) fab.button.style.bottom = bottom;
    }
    function apply() {
      frame = 0;
      const active = now() < activeUntil;
      for (const fab of fabs) {
        const can = eligible(fab.dir);
        const visible = can && (active || near.has(fab.dir) || fab.button.matches(":focus-visible"));
        // 숨어 있어도 자리는 맞춰 둔다(근처 판정·처음 보일 때 엉뚱한 자리에서 미끄러져 오지 않게).
        if (can) place(fab);
        if (visible === fab.shown) continue;
        fab.shown = visible;
        fab.button.classList.toggle("is-visible", visible);
        fab.button.tabIndex = visible ? 0 : -1;
        // 끝까지 내려가 버튼이 사라지면 pointer-events 가 꺼져 pointerout 이 늦게 온다 → 말풍선도 같이 닫는다.
        if (!visible) fab.tooltip.hide();
      }
      updateExcludeShift(); // 이동 버튼이 나타나거나 사라지면 빼기 버튼 자리도 다시 본다
    }
    function update() {
      if (!frame) frame = win.requestAnimationFrame(apply);
    }
    function markIntent() {
      intentUntil = now() + 400;
    }
    function onScroll() {
      if (pointerDown || now() < intentUntil) {
        activeUntil = now() + LIST_FAB_SHOW_MS;
        win.clearTimeout(hideTimer);
        hideTimer = win.setTimeout(update, LIST_FAB_SHOW_MS + 20);
      }
      update();
    }
    function onKeyDown(event) {
      if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)) markIntent();
    }
    function onPointerDown() {
      pointerDown = true;
      markIntent();
    }
    function onPointerUp() {
      if (!pointerDown) return;
      pointerDown = false;
      markIntent();
    }
    // 카드의 '이 사람 빼기' 버튼(카드 오른쪽 위 4px, 22px)이 보이는 이동 버튼과 겹치면 그 카드만 버튼 왼쪽으로 비켜 세운다.
    // 아래쪽 카드에 마우스를 올리면 근처라 이동 버튼도 함께 떠서, 빼기 버튼을 덮어 누를 수 없었다.
    let hoverItem = null;
    let shiftedItem = null;
    const EXCLUDE_VAR = `--${p}-exclude-right`;
    function updateExcludeShift() {
      let right = null;
      if (hoverItem?.isConnected && hoverItem.querySelector(`:scope > .${p}-item-exclude`)) {
        const r = hoverItem.getBoundingClientRect();
        const ex = { left: r.right - 26, right: r.right - 4, top: r.top + 4, bottom: r.top + 26 };
        for (const fab of fabs) {
          if (!fab.shown) continue;
          const f = fab.button.getBoundingClientRect();
          if (ex.left < f.right + 4 && ex.right > f.left - 4 && ex.top < f.bottom + 4 && ex.bottom > f.top - 4) {
            right = Math.ceil(r.right - f.left + 6);
            break;
          }
        }
      }
      if (shiftedItem && (shiftedItem !== hoverItem || right === null)) {
        shiftedItem.style.removeProperty(EXCLUDE_VAR);
        shiftedItem = null;
      }
      if (right !== null) {
        hoverItem.style.setProperty(EXCLUDE_VAR, `${right}px`);
        shiftedItem = hoverItem;
      }
    }
    // 버튼 자리 근처(보이지 않아도 자리는 그대로라 잴 수 있다)에 마우스가 오면 다시 보인다.
    function onPointerMove(event) {
      const item = event.target?.closest?.(`.${p}-item`);
      hoverItem = item && list.contains(item) ? item : null;
      updateExcludeShift();
      const next = new Set();
      for (const fab of fabs) {
        if (!eligible(fab.dir)) continue;
        if (!fab.shown) place(fab);
        const r = fab.button.getBoundingClientRect();
        if (event.clientX >= r.left - LIST_FAB_NEAR_PX && event.clientX <= r.right + LIST_FAB_NEAR_PX &&
          event.clientY >= r.top - LIST_FAB_NEAR_PX && event.clientY <= r.bottom + LIST_FAB_NEAR_PX) next.add(fab.dir);
      }
      if (next.size === near.size && [...next].every((dir) => near.has(dir))) return;
      near = next;
      update();
    }
    function onPointerLeave() {
      hoverItem = null;
      updateExcludeShift();
      if (!near.size) return;
      near = new Set();
      update();
    }
    function jump(fab, event) {
      event.stopPropagation();
      const top = fab.dir === "top" ? 0 : list.scrollHeight;
      // 누른 뒤에는 둘 다 숨긴다(스크롤이 끝난 자리에서 다시 마우스를 가져가면 보인다).
      activeUntil = 0;
      near = new Set();
      intentUntil = 0;
      const reduce = win.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      if (list.scrollTo) list.scrollTo({ top, behavior: reduce ? "auto" : "smooth" });
      else list.scrollTop = top;
      // 부드럽게 움직이는 중에 새 채팅이 붙으며 목록이 제자리를 잡으면 멈출 수 있다 → 끝에 한 번 맞춘다.
      win.setTimeout(() => {
        const want = fab.dir === "top" ? 0 : list.scrollHeight - list.clientHeight;
        if (Math.abs(list.scrollTop - want) > 2) list.scrollTop = fab.dir === "top" ? 0 : list.scrollHeight;
        update();
      }, reduce ? 0 : 700);
      update();
    }
    const clickers = fabs.map((fab) => {
      const handler = (event) => jump(fab, event);
      fab.button.addEventListener("click", handler);
      return [fab, handler];
    });
    list.addEventListener("scroll", onScroll, { passive: true });
    list.addEventListener("wheel", markIntent, { passive: true });
    list.addEventListener("touchmove", markIntent, { passive: true });
    list.addEventListener("keydown", onKeyDown);
    list.addEventListener("pointerdown", onPointerDown);
    win.addEventListener("pointerup", onPointerUp, true);
    host.addEventListener("pointermove", onPointerMove, { passive: true });
    host.addEventListener("pointerleave", onPointerLeave);
    host.addEventListener("mouseleave", onPointerLeave); // pointerleave 가 오지 않는 입력(헤드리스 실측)에도 벗어남을 놓치지 않게
    const resizeObserver = win.ResizeObserver ? new win.ResizeObserver(update) : null;
    resizeObserver?.observe(list);
    update();
    return {
      elements: fabs.map((fab) => fab.button),
      update,
      dispose() {
        if (frame) win.cancelAnimationFrame?.(frame);
        frame = 0;
        win.clearTimeout(hideTimer);
        list.removeEventListener("scroll", onScroll);
        list.removeEventListener("wheel", markIntent);
        list.removeEventListener("touchmove", markIntent);
        list.removeEventListener("keydown", onKeyDown);
        list.removeEventListener("pointerdown", onPointerDown);
        win.removeEventListener("pointerup", onPointerUp, true);
        host.removeEventListener("pointermove", onPointerMove);
        host.removeEventListener("pointerleave", onPointerLeave);
        host.removeEventListener("mouseleave", onPointerLeave);
        resizeObserver?.disconnect();
        for (const [fab, handler] of clickers) {
          fab.button.removeEventListener("click", handler);
          fab.tooltip.dispose();
          fab.button.remove();
        }
      },
    };
  }

  // 팝업·패널 머리줄을 실제 폭에 맞춘다. 정해 둔 폭 기준으로 줄이면 패널(위/아래·접기)과
  // 팝업(고정 버튼 하나)의 너비 차이 때문에 넓은 쪽에 맞춰 너무 일찍 줄어든다.
  // 단계마다 is-fit-1…N 을 겹쳐 붙이고, 남은 칸들의 폭+간격이 머리줄 안쪽 폭에 들어가는 첫 단계에서 멈춘다.
  function createHeadFitter({ win, head, maxLevel = 4 }) {
    if (!win || !head) return { refit() {}, dispose() {} };
    let level = 0;
    let disposed = false;
    let observer = null;
    const setLevel = (next) => {
      for (let i = 1; i <= maxLevel; i += 1) head.classList.toggle(`is-fit-${i}`, i <= next);
    };
    const fits = () => {
      const style = win.getComputedStyle(head);
      const inner = head.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0);
      const gap = parseFloat(style.columnGap) || 0;
      let used = 0;
      let count = 0;
      for (const child of head.children) {
        const width = child.getBoundingClientRect().width;
        if (!width) continue;
        const cs = win.getComputedStyle(child);
        used += width + (parseFloat(cs.marginLeft) || 0) + (parseFloat(cs.marginRight) || 0);
        count += 1;
      }
      used += gap * Math.max(0, count - 1);
      return used <= inner + 0.5;
    };
    const refit = () => {
      if (disposed || !head.isConnected || !head.clientWidth) return;
      for (const child of head.children) observer?.observe(child);
      let next = 0;
      setLevel(0);
      while (next < maxLevel && !fits()) {
        next += 1;
        setLevel(next);
      }
      level = next;
    };
    if (typeof win.ResizeObserver === "function") {
      observer = new win.ResizeObserver(() => refit());
      observer.observe(head);
    }
    return {
      refit,
      get level() { return level; },
      dispose() {
        disposed = true;
        observer?.disconnect();
        observer = null;
      },
    };
  }

  // 머리줄 아이콘 말풍선. 브라우저 기본 title 말풍선은 늦게 뜨고 모양도 달라서, 치지직 버튼 말풍선
  // (어두운 바탕·12px·반지름 6px)과 같은 모양으로 아이콘 위에 띄운다. 위에 자리가 없으면 아래로.
  // title 은 data-cheese-tip 으로 옮겨 기본 말풍선이 겹치지 않게 한다(버튼 이름은 aria-label 이 맡는다).
  // 옵션(알림 버튼처럼 머리줄이 아닌 곳에 쓸 때):
  // - attrOnly: data-cheese-tip 이 있는 것만(title·aria-label 로는 띄우지 않고 title 을 옮기지도 않는다)
  // - showExpanded: 펼쳐진(aria-expanded=true) 버튼에도 띄운다(패널 알림 버튼의 '패널 접기')
  function createHeadTooltip({ win, doc, head, classPrefix: p, delay = 120, attrOnly = false, showExpanded = false }) {
    if (!win || !doc || !head) return { hide() {}, dispose() {} };
    const TEXT_ATTR = "data-cheese-tip";
    let tip = null;
    let current = null;
    let timer = 0;
    const moveTitle = (el) => {
      if (attrOnly || !el?.hasAttribute?.("title")) return;
      el.setAttribute(TEXT_ATTR, el.getAttribute("title"));
      el.removeAttribute("title");
    };
    head.querySelectorAll("[title]").forEach(moveTitle);
    const titleObserver = typeof win.MutationObserver === "function"
      ? new win.MutationObserver((records) => {
        for (const record of records) {
          if (record.type === "attributes") moveTitle(record.target);
          else record.addedNodes.forEach((node) => {
            if (node.nodeType !== 1) return;
            moveTitle(node);
            node.querySelectorAll?.("[title]").forEach(moveTitle);
          });
        }
      })
      : null;
    titleObserver?.observe(head, { subtree: true, childList: true, attributes: true, attributeFilter: ["title"] });
    const textOf = (el) => (el.getAttribute(TEXT_ATTR) || (attrOnly ? "" : el.getAttribute("aria-label")) || "").trim();
    const targetOf = (node) => {
      const el = node?.closest?.("button");
      if (!el || !head.contains(el) || el.closest(`.${p}-dock-menu`)) return null;
      return el;
    };
    const hide = () => {
      win.clearTimeout(timer);
      timer = 0;
      current = null;
      tip?.remove();
    };
    const place = () => {
      if (!tip || !current?.isConnected) return hide();
      const r = current.getBoundingClientRect();
      if (!r.width) return hide();
      const vw = doc.documentElement.clientWidth || win.innerWidth;
      const w = tip.offsetWidth;
      const h = tip.offsetHeight;
      const left = Math.max(4, Math.min(r.left + r.width / 2 - w / 2, vw - w - 4));
      let top = r.top - h - 6;
      const below = top < 4;
      if (below) top = r.bottom + 6;
      tip.classList.toggle("is-below", below);
      tip.style.left = `${Math.round(left)}px`;
      tip.style.top = `${Math.round(top)}px`;
    };
    const show = (el) => {
      timer = 0;
      const text = textOf(el);
      if (!text || (!showExpanded && el.getAttribute("aria-expanded") === "true")) return hide();
      current = el;
      if (!tip) {
        tip = doc.createElement("div");
        tip.className = `${p}-tip`;
        tip.setAttribute("role", "tooltip");
      }
      tip.textContent = text;
      if (!tip.isConnected) (doc.body || doc.documentElement).append(tip);
      place();
    };
    const onOver = (event) => {
      const el = targetOf(event.target);
      if (!el || el === current) return;
      moveTitle(el);
      win.clearTimeout(timer);
      // 이미 말풍선이 떠 있으면(옆 아이콘으로 옮김) 바로 바꾼다.
      if (tip?.isConnected) show(el);
      else timer = win.setTimeout(() => show(el), delay);
    };
    const onOut = (event) => {
      const el = targetOf(event.target);
      if (!el) return;
      if (event.relatedTarget && el.contains(event.relatedTarget)) return;
      if (el === current || timer) hide();
    };
    const onFocus = (event) => {
      const el = targetOf(event.target);
      if (el?.matches?.(":focus-visible")) show(el);
    };
    // 버튼이 든 칸이 스크롤될 때만 닫는다. 라이브 채팅처럼 다른 칸은 계속 스크롤되어 말풍선이 바로 사라졌다.
    const onScroll = (event) => {
      const scroller = event.target;
      if (scroller === doc || scroller === win || scroller === doc.documentElement || scroller?.contains?.(head)) hide();
    };
    head.addEventListener("pointerover", onOver);
    head.addEventListener("pointerout", onOut);
    head.addEventListener("focusin", onFocus);
    head.addEventListener("focusout", hide);
    head.addEventListener("pointerdown", hide, true);
    win.addEventListener("scroll", onScroll, true);
    win.addEventListener("blur", hide);
    return {
      hide,
      get element() { return tip; },
      dispose() {
        hide();
        titleObserver?.disconnect();
        head.removeEventListener("pointerover", onOver);
        head.removeEventListener("pointerout", onOut);
        head.removeEventListener("focusin", onFocus);
        head.removeEventListener("focusout", hide);
        head.removeEventListener("pointerdown", hide, true);
        win.removeEventListener("scroll", onScroll, true);
        win.removeEventListener("blur", hide);
      },
    };
  }

  // 한줄·블록 보기 버튼(배지 모아 챗 popup-view-modes 와 같은 아이콘·글자).
  function createViewModeToggle({ doc, classPrefix: p, value = "inline", onChange = () => {} }) {
    const svgNs = "http://www.w3.org/2000/svg";
    const root = doc.createElement("div");
    root.className = `${p}-view-modes`;
    root.setAttribute("role", "radiogroup");
    root.setAttribute("aria-label", "보기 방식");
    const make = (mode) => {
      const button = doc.createElement("button");
      button.type = "button";
      button.className = `${p}-view-mode`;
      button.dataset.mode = mode;
      button.setAttribute("role", "radio");
      button.title = mode === "inline" ? "한줄보기" : "블록보기";
      const svg = doc.createElementNS(svgNs, "svg");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("width", "13");
      svg.setAttribute("height", "13");
      svg.setAttribute("fill", "none");
      svg.setAttribute("stroke", "currentColor");
      svg.setAttribute("stroke-width", "2");
      svg.setAttribute("aria-hidden", "true");
      if (mode === "inline") {
        const path = doc.createElementNS(svgNs, "path");
        path.setAttribute("d", "M4 6h16M4 12h16M4 18h16");
        svg.append(path);
      } else {
        for (const [x, y] of [[3, 3], [14, 3], [14, 14], [3, 14]]) {
          const rect = doc.createElementNS(svgNs, "rect");
          rect.setAttribute("x", String(x));
          rect.setAttribute("y", String(y));
          rect.setAttribute("width", "7");
          rect.setAttribute("height", "7");
          svg.append(rect);
        }
      }
      const label = doc.createElement("span");
      label.className = `${p}-view-mode-label`;
      label.textContent = mode === "inline" ? "한줄" : "블록";
      button.append(svg, label);
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        set(mode);
        onChange(mode);
      });
      root.append(button);
      return button;
    };
    const inline = make("inline");
    const block = make("block");
    function set(mode) {
      const isBlock = mode === "block";
      inline.classList.toggle("is-active", !isBlock);
      block.classList.toggle("is-active", isBlock);
      inline.setAttribute("aria-checked", String(!isBlock));
      block.setAttribute("aria-checked", String(isBlock));
    }
    set(value);
    return { element: root, set };
  }

  // 모아보기 카드·머리줄 도구 모양. 라이브 칸(cheese-mv-badge-chat)과 멀티뷰 다시보기(mv-badge-chat)가 같이 쓴다.
  // 숨은 탭에서 데이터로 모은 후원·구독·선물 카드(feedCard). 색·여백·그림은 치지직 번들 값이고, 색 변수가 없으면 그 값을
  // 그대로 쓴다. 크기는 카드 사본과 같이 --chat-scale 을 따른다.
  const CARD_FONT_VAR = "--cheese-mv-badge-chat-font"; // 채팅창 제목에서 가져온 치지직 글꼴
  function feedCardCss(c, light) {
    const px = (value) => `calc(${value}px * var(--chat-scale, 1))`;
    const pic = "https://ssl.pstatic.net/static/nng/glive";
    return (
      `${c} { --cap-fg:var(--sem-color-content-neutral-primary,#fff); --cap-em:var(--sem-color-content-brand-strong,#00ffa3);` +
      `--cap-inner:var(--sem-color-surface-neutral-base,#141517); --cap-pill:rgba(127,127,127,.2);` +
      `--cap-bg:var(--sem-color-surface-neutral-subtle,#2a2c2f); background-color:var(--cap-bg); border-radius:${px(8)}; box-sizing:border-box; color:var(--cap-fg);` +
      `font-size:${px(14)}; line-height:${px(20)}; padding:${px(10)} ${px(12)}; position:relative; width:100%; word-break:break-all;` +
      // ⚠ 치지직 글꼴은 굵기가 하나(이미 굵다)라, 굵게(700)를 걸면 브라우저가 한 번 더 부풀려 원본보다 뭉툭해진다.
      `font-family:var(${CARD_FONT_VAR}, "Sandoll Nemony2", "Apple SD Gothic NEO", "Malgun Gothic", sans-serif); font-synthesis:none;` +
      `--cap-sub:var(--cap-fg);}` +
      `${light} ${c} { --cap-fg:var(--sem-color-content-neutral-primary,#1d1f22); --cap-em:var(--sem-color-content-brand-strong,#23815a);` +
      `--cap-inner:var(--sem-color-surface-neutral-base,#fff); --cap-bg:var(--sem-color-surface-neutral-subtle,#e8e9eb);}` +
      `${c} :is(p, em) { font-style:normal; margin:0;}` +
      `${c} .blind { clip:rect(0 0 0 0); height:1px; overflow:hidden; position:absolute; width:1px;}` +
      `${c} .cap-head { align-items:center; display:flex; font-size:${px(13)}; line-height:${px(18)};}` +
      `${c} .cap-who { font-weight:700; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;}` +
      `${c} .cap-word { flex:none;}` +
      `${c} .cap-badge { display:inline-block; height:${px(18)}; margin-right:${px(4)}; vertical-align:top; width:${px(18)};}` +
      `${c} .cap-mark { display:inline-block; height:1em; margin-left:${px(2)}; vertical-align:-.12em; width:1em;}` +
      `${c} .is-emote { display:inline-block; height:${px(24)}; vertical-align:middle; width:${px(24)};}` +
      `${c} .cap-text { font-weight:700; margin-top:${px(4)};}` +
      `${c} .cap-line { font-size:${px(13)}; line-height:${px(19)}; margin-top:${px(4)}; color:var(--cap-sub);}` +
      `${c} :is(.cap-line, .cap-row) em { color:var(--cap-em);}` +
      `${c} .cap-row { font-weight:700; margin-top:${px(4)};}` +
      `${c} .cap-bottom { align-items:center; display:flex; flex-wrap:wrap; gap:${px(7)} ${px(15)}; padding-top:${px(5)};}` +
      `${c} .cap-money { align-items:center; background:var(--cap-pill); border-radius:${px(13)}; display:inline-flex; font-weight:900;` +
      `gap:${px(2)}; min-height:${px(25)}; padding:0 ${px(9)} 0 ${px(7)};}` +
      `${c} .cap-money::before { background:url(${pic}/image/icon_cheese.png) center/cover no-repeat; content:""; height:${px(18)}; width:${px(18)};}` +
      `${c} .cap-row .cap-money { background:none; min-height:0; padding:0; vertical-align:top;}` +
      `${c} .cap-note { font-size:${px(13)}; margin-left:auto; opacity:.8;}` +
      `${c} .cap-time { border:1px solid rgba(127,127,127,.4); border-radius:${px(14)}; font-weight:800; margin-left:auto; padding:${px(3)} ${px(8)};}` +
      `${c} .cap-tag { background:var(--cap-em); border-radius:${px(4)}; color:var(--cap-inner); flex:none; font-size:${px(11)}; font-weight:700;` +
      `margin-right:${px(5)}; padding:0 ${px(5)};}` +
      // 후원: 금액마다 바탕색이 다르다(테마와 상관없이 흰 글자). 라이트 규칙이 더 세서 같은 값을 라이트에도 건다.
      `${c}.is-donation, ${light} ${c}.is-donation { --cap-fg:#fff; --cap-pill:rgba(0,0,0,.2); --cap-bg:var(--sem-color-surface-function-donation-neutral,#838383);}` +
      ["dark-violet,#574fa8", "teal,#2d7b8b", "green,#23815a", "camel,#d18e3c", "brick,#c54952"].map((color, level) =>
        `${c}.is-donation.is-level-${level}, ${light} ${c}.is-donation.is-level-${level} { --cap-bg:var(--sem-color-surface-function-donation-${color});}`).join("") +
      `${c}.is-streak { background-image:url(${pic}/image/bg_fire_pc.png); background-position:bottom; background-repeat:no-repeat; background-size:contain;}` +
      // 구독·채널 선물: 오른쪽 위 메달·구독권 그림이 카드 위로 조금 나온다.
      `${c}:is(.is-subscription, .is-channelGift) { margin-top:${px(12)};}` +
      `${c}:is(.is-subscription, .is-channelGift)::before { background:url(${pic}/chatting/silver_medal_image.png) center/contain no-repeat;` +
      `content:""; height:${px(64)}; position:absolute; right:0; top:${px(-12)}; width:${px(96)};}` +
      `${c}:is(.is-subscription, .is-channelGift) .cap-head { padding-right:${px(80)};}` +
      `${c}.is-subscription { --cap-bg:var(--sem-color-surface-neutral-weak,#202224);}` +
      `${light} ${c}.is-subscription { --cap-bg:var(--sem-color-surface-neutral-weak,#f0f1f2);}` +
      `${c}.is-subscription.is-tier-2::before { background-image:url(${pic}/chatting/gold_medal_image.png);}` +
      `${c} .cap-detail { background:var(--cap-inner); border-radius:${px(8)}; font-weight:600; margin-top:${px(10)}; padding:${px(7)} ${px(10)} ${px(6)};}` +
      `${c}.is-gift, ${light} ${c}.is-gift { --cap-em:var(--ref-color-violet-40,#7a7aff);}` +
      `${c}.is-gift { --cap-fg:var(--sem-color-content-neutral-cool-stronger,#dfe2ea); --cap-sub:var(--sem-color-content-neutral-cool-strong,#c9cedc);}` +
      `${light} ${c}.is-gift { --cap-fg:var(--sem-color-content-neutral-cool-stronger,#202224); --cap-sub:var(--sem-color-content-neutral-cool-strong,#2e3033);}` +
      `${c}.is-channelGift, ${light} ${c}.is-channelGift { --cap-bg:var(--sem-color-surface-function-subscribe-tier-1,#3e34af); --cap-em:#00ffa3; --cap-fg:#fff;` +
      `--cap-sub:var(--sem-color-content-neutral-alpha-stronger-static,#fffc);}` +
      // 구독권 선물 카드는 이름 줄이 본문보다 한 단계 크다(원본 14px / 13px).
      `${c}:is(.is-gift, .is-channelGift) .cap-head { font-size:${px(14)};}` +
      `${c}.is-channelGift::before { background-image:url(${pic}/chatting/gift_ticket_01.png);}` +
      `${c}.is-channelGift.is-tier-2, ${light} ${c}.is-channelGift.is-tier-2 { --cap-bg:var(--sem-color-surface-function-subscribe-tier-2,#6f23cb);}` +
      `${c}.is-channelGift.is-tier-2::before { background-image:url(${pic}/chatting/gift_ticket_02.png);}`
    );
  }

  function badgeItemCss(p) {
    const L = BADGE_LIGHT_HTML;
    const s = "var(--mv-badge-chat-font-scale, 1)";
    return (
      `.${p}-list { gap:3px; padding:6px 8px;}` +
      `.${p}-item { flex:0 0 auto; box-sizing:border-box; border:1px solid rgba(255,255,255,.1); border-radius:8px;` +
      `padding:8px; background:var(--sem-color-surface-neutral-weakest, #222325); overflow-wrap:anywhere;` +
      `transition:background-color .18s ease,border-color .18s ease;}` +
      // 라이트 기본 바탕: 치지직 변수(#f0f1f2)는 흰 팝업 위에서 무거워 보였다. 역할 카드는 아래 역할색이 덮는다.
      `${L} .${p}-item { background:#f6f7f8; border-color:rgba(0,0,0,.05);}` +
      `.${p}-item-head { align-items:center; display:flex; gap:6px; justify-content:space-between; margin-bottom:6px;}` +
      `.${p}-item-head-main { align-items:center; display:inline-flex; flex:1 1 auto; gap:6px; justify-content:space-between; min-width:0;}` +
      `.${p}-item-user { align-items:center; display:inline-flex; flex-wrap:wrap; gap:3px; min-width:0;}` +
      `.${p}-item-nickname { font-size:calc(13px * ${s}); font-weight:700; height:calc(18px * ${s});` +
      `line-height:calc(19.5px * ${s}); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;}` +
      `.${p}-item-time { color:var(--color-content-04, #9da5b6); flex:0 0 auto; font-size:calc(10px * ${s});` +
      `font-variant-numeric:tabular-nums; height:calc(18px * ${s}); line-height:calc(18px * ${s});}` +
      `${L} .${p}-item-time { color:var(--color-content-04, #666);}` +
      `.${p}-item-message { font-size:calc(13px * ${s}); line-height:1.4; white-space:pre-wrap; word-break:break-word;}` +
      `.${p}-item-message-body { display:inline; font-weight:600;}` +
      `.${p}-item-message img { display:inline-block; height:24px; margin:0 1px; object-fit:cover; vertical-align:middle; width:24px;}` +
      `.${p}-badge-list { align-items:center; display:inline-flex; flex-wrap:wrap; gap:2px; max-width:100%;}` +
      `.${p}-badge { align-items:center; display:inline-flex; flex:0 0 auto; height:calc(18px * ${s});` +
      `justify-content:center; overflow:hidden; width:calc(18px * ${s});}` +
      `.${p}-badge img { display:block; height:100%; object-fit:cover; width:100%;}` +
      `.${p}-mark-list .${p}-badge { height:calc(14px * ${s}); width:calc(14px * ${s});}` +
      `.${p}-mark-list .${p}-badge img { object-fit:contain;}` +
      // 한줄보기
      `.${p}-list.is-inline .${p}-item { border-radius:6px; display:flow-root; line-height:calc(20px * ${s}); padding:4px 6px;}` +
      `.${p}-list.is-inline .${p}-item-head { align-items:center; display:inline-flex; float:left; gap:4px; margin:0 8px 0 0;` +
      `max-width:100%; vertical-align:top;}` +
      `.${p}-list.is-inline .${p}-item-head-main { align-items:center; display:inline-flex; gap:4px; min-width:0; vertical-align:top;}` +
      `.${p}-list.is-inline .${p}-item-user { flex-wrap:nowrap; max-width:100%; vertical-align:top;}` +
      `.${p}-list.is-inline .${p}-item-nickname { flex:0 1 auto; max-width:160px; min-width:0;}` +
      `.${p}-list.is-inline .${p}-item-message { display:block; line-height:calc(19px * ${s}); vertical-align:top;}` +
      `.${p}-list.is-inline .${p}-badge-list { flex-wrap:nowrap;}` +
      // 이모티콘이 있는 줄: 시간·배지·닉네임을 글과 같은 줄에 흘려 이모티콘 높이의 가운데에 맞춘다.
      // ⚠ 띄워(float) 두면 줄이 이모티콘(24px)만큼 높아져도 위쪽에 붙어 있어 닉네임이 이모티콘보다 위로 떠 보였다.
      `.${p}-list.is-inline .${p}-item:has(> .${p}-item-message img) > .${p}-item-head { float:none; vertical-align:middle;}` +
      `.${p}-list.is-inline .${p}-item:has(> .${p}-item-message img) > .${p}-item-message { display:inline; vertical-align:baseline;}` +
      // 역할 강조(배지 모아 챗 item-highlight-*)
      `.${p}-item.${p}-item-highlight-manager:not(.is-special) { background:linear-gradient(90deg,rgba(94,157,255,.18),rgba(94,157,255,.05));` +
      `border-color:rgba(94,157,255,.55);}` +
      `.${p}-item.${p}-item-highlight-streamer:not(.is-special) { background:linear-gradient(90deg,rgba(255,105,125,.2),rgba(255,105,125,.06));` +
      `border-color:rgba(255,105,125,.58);}` +
      `.${p}-item.${p}-item-highlight-operator:not(.is-special) { background:linear-gradient(90deg,rgba(0,199,155,.2),rgba(0,199,155,.06));` +
      `border-color:rgba(0,199,155,.58);}` +
      `.${p}-item.${p}-item-highlight-partner:not(.is-special) { background:linear-gradient(90deg,rgba(34,197,94,.2),rgba(34,197,94,.06));` +
      `border-color:rgba(34,197,94,.58);}` +
      `.${p}-item.${p}-item-highlight-partner:not(.is-special) :is(.${p}-item-nickname,.${p}-item-message) { color:#4ade80 !important;}` +
      // 라이트: 같은 역할색을 다크보다 연하게(흰 팝업 위에서 다크 수치는 진해 보인다). 역할이 없는 카드만 #f6f7f8.
      `${L} .${p}-item.${p}-item-highlight-manager:not(.is-special) { background:linear-gradient(90deg,rgba(94,157,255,.11),rgba(94,157,255,.03));` +
      `border-color:rgba(94,157,255,.34);}` +
      `${L} .${p}-item.${p}-item-highlight-streamer:not(.is-special) { background:linear-gradient(90deg,rgba(255,105,125,.12),rgba(255,105,125,.035));` +
      `border-color:rgba(255,105,125,.36);}` +
      `${L} .${p}-item.${p}-item-highlight-operator:not(.is-special) { background:linear-gradient(90deg,rgba(0,199,155,.12),rgba(0,199,155,.035));` +
      `border-color:rgba(0,199,155,.36);}` +
      `${L} .${p}-item.${p}-item-highlight-partner:not(.is-special) { background:linear-gradient(90deg,rgba(34,197,94,.12),rgba(34,197,94,.035));` +
      `border-color:rgba(34,197,94,.36);}` +
      // 인증 마크 종류별(배지 모아 챗 item-mark-*): 챌린저 금색, 공식 파랑. 라이트는 같은 색을 연하게.
      `.${p}-item.${p}-item-mark-challenger:not(.is-special) { background:linear-gradient(90deg,rgba(245,158,11,.22),rgba(245,158,11,.06));` +
      `border-color:rgba(245,158,11,.62);}` +
      `.${p}-item.${p}-item-mark-challenger:not(.is-special) :is(.${p}-item-nickname,.${p}-item-message) { color:#fbbf24 !important;}` +
      `.${p}-item.${p}-item-mark-official:not(.is-special) { background:linear-gradient(90deg,rgba(37,99,235,.24),rgba(37,99,235,.07));` +
      `border-color:rgba(59,130,246,.66);}` +
      `.${p}-item.${p}-item-mark-official:not(.is-special) :is(.${p}-item-nickname,.${p}-item-message) { color:#60a5fa !important;}` +
      `${L} .${p}-item.${p}-item-mark-challenger:not(.is-special) { background:linear-gradient(90deg,rgba(245,158,11,.13),rgba(245,158,11,.04));` +
      `border-color:rgba(245,158,11,.4);}` +
      `${L} .${p}-item.${p}-item-mark-challenger:not(.is-special) :is(.${p}-item-nickname,.${p}-item-message) { color:#b45309 !important;}` +
      `${L} .${p}-item.${p}-item-mark-official:not(.is-special) { background:linear-gradient(90deg,rgba(37,99,235,.12),rgba(37,99,235,.035));` +
      `border-color:rgba(59,130,246,.38);}` +
      `${L} .${p}-item.${p}-item-mark-official:not(.is-special) :is(.${p}-item-nickname,.${p}-item-message) { color:#1d4ed8 !important;}` +
      // 날짜 구분선
      `.${p}-date-divider { align-items:center; color:var(--color-content-04, #9da5b6); display:flex; flex:0 0 auto;` +
      `font-size:calc(11px * ${s}); font-weight:600; gap:8px; margin:4px 2px;}` +
      `.${p}-date-divider::before, .${p}-date-divider::after { background:currentColor; content:""; flex:1 1 auto; height:1px; opacity:.35;}` +
      `${L} .${p}-date-divider { color:#6d6e70;}` +
      // 다시보기: 지금 재생 위치보다 뒤(되감아서 아직 다시 지나지 않은) 카드와 그 경계.
      `.${p}-item.${p}-item-ahead { opacity:.38;}` +
      `.${p}-now-divider { align-items:center; color:#00c98a; display:flex; flex:0 0 auto; font-size:calc(11px * ${s});` +
      `font-weight:700; gap:8px; margin:4px 2px;}` +
      `.${p}-now-divider::before, .${p}-now-divider::after { background:currentColor; content:""; flex:1 1 auto; height:1px; opacity:.5;}` +
      `${L} .${p}-now-divider { color:#00875a;}` +
      // 라이브: 같은 탭에서 이 채널 다시보기를 볼 때 모은 배지 채팅('지난 방송', 접어서 시작).
      `.${p}-past-head { align-items:center; background:rgba(127,127,127,.12); border:0; border-radius:6px; color:inherit;` +
      `cursor:pointer; display:flex; flex:0 0 auto; font:inherit; font-size:calc(12px * ${s}); font-weight:700; gap:6px;` +
      `margin:2px 0; padding:5px 8px; text-align:left; width:100%;}` +
      `.${p}-past-head:hover { background:rgba(127,127,127,.2);}` +
      `.${p}-past-head svg { flex:none; transition:transform .15s ease;}` +
      `.${p}-past-head[aria-expanded="true"] svg { transform:rotate(90deg);}` +
      `.${p}-past-head small { font-weight:500; opacity:.65;}` +
      `.${p}-past-title { color:var(--color-content-04, #9da5b6); flex:0 0 auto; font-size:calc(11px * ${s}); font-weight:600;` +
      `margin:4px 2px 2px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;}` +
      `${L} .${p}-past-title { color:#6d6e70;}` +
      `.${p}-item.${p}-item-past { opacity:.72;}` +
      // 이모티콘(치지직 채팅과 같은 24px, 한줄보기에서는 줄 높이를 넘지 않게 가운데).
      `.${p}-item-message img.is-emote { display:inline-block; height:calc(24px * ${s}); margin:0 1px; object-fit:contain; vertical-align:middle;` +
      `width:auto;}` +
      // 후원·구독·미션 원본 카드(배지 모아 챗 item-original-chat): 치지직 카드 모양 그대로, 누르기는 막는다.
      `.${p}-item.${p}-item-original-chat { background:transparent !important; border:0 !important; display:block !important;` +
      `flex-shrink:0; overflow:visible; padding:0 !important; position:relative;}` +
      // ⚠ 사본은 치지직 채팅 크기가 100% 가 아니면 붙는 _is_scaled_ 를 그대로 갖는데, 그 규칙 일부는 대체값 없는
      //   calc(18px * var(--chat-scale)) 라 --chat-scale 이 없는 모아보기 안에서 무효가 된다 → 배지가 img 속성 크기(23px)로
      //   커지고 글자(13px)와 줄이 어긋났다(2026-12-06 실측: 120% 에서 배지 23×23·글자 13px). 늘 값을 준다(아래).
      // ⚠ 카드 글자는 종류마다 일부만 바깥 글자 크기를 물려받아(후원 본문 calc(1em × --chat-scale), 선물 닉네임 줄 등)
      //   모아보기 글자 크기를 바꾸면 카드 안 한쪽만 커졌다 → 기준 글자를 치지직 채팅과 같은 14px 로 고정하고 --chat-scale 을
      //   모아보기 배율로 두어, 카드 전체가 치지직 채팅 크기를 바꿀 때처럼 함께 커지게 한다.
      `.${p}-original-chat { --chat-scale:var(--mv-badge-chat-font-scale, 1); font-size:14px; min-width:0; overflow:visible;` +
      ` pointer-events:none; width:100%;}` +
      `.${p}-original-chat [data-cap-badge] { height:calc(18px * var(--chat-scale, 1)); width:calc(18px * var(--chat-scale, 1));}` +
      `.${p}-original-chat [data-cap-badge] :is(span, img) { display:block; height:100%; width:100%;}` +
      `.${p}-original-chat > [class*="_item_"], .${p}-original-chat > [class*="_container_"] { box-sizing:border-box !important;` +
      `margin:0 !important; max-width:100% !important; padding-left:0 !important; padding-right:0 !important; width:100% !important;}` +
      `.${p}-original-chat :is(button, a) { pointer-events:none !important;}` +
      feedCardCss(`.${p}-original-chat .cap-card`, L) +
      // 구독권 선물의 배지 없는 쪽 이름: 흐리게 가리고 누르면 보인다(배지 모아 챗 spoiler). 카드 사본·토스트는 누르기를
      // 막아 두어(pointer-events:none) 이 칸만 다시 받는다. 멀티뷰 다시보기 카드(.${p}-spoiler)도 같은 모양.
      `.${p}-spoiler:not(.is-revealed) { background:rgba(127,127,127,.28) !important; border-radius:4px; cursor:pointer !important;` +
      `pointer-events:auto !important; user-select:none;}` +
      `.${p}-spoiler:not(.is-revealed):hover { background:rgba(127,127,127,.4) !important;}` +
      `.${p}-spoiler:focus-visible { outline:2px solid currentColor; outline-offset:1px;}` +
      `.${p}-spoiler-text { transition:filter .2s ease, opacity .2s ease;}` +
      `.${p}-spoiler:not(.is-revealed) .${p}-spoiler-text { display:inline-block; filter:blur(5px); opacity:.85; padding:0 2px;}` +
      // 인증 마크: 치지직과 같은 계산(크기 = 글자 크기, 위 여백 = (줄 높이 − 크기)/2)을 모아보기 글자 크기로(fitOriginalChatCopy).
      `.${p}-original-chat i[class*="_icon_"][class*="_mark_"] { height:1em; margin-top:calc((1lh - 1em) / 2); width:1em;}` +
      // 회색 계열 글자색: 뜬 때와 지금 테마가 같을 때만 그때 색을 쓰고, 다르면 지금 테마 글자색을 따른다.
      `${L} .${p}-original-chat :is([data-cap-tone="light"][data-cap-neutral], [data-cap-tone="light"] [data-cap-neutral]),` +
      `${BADGE_DARK_HTML} .${p}-original-chat :is([data-cap-tone="dark"][data-cap-neutral], [data-cap-tone="dark"] [data-cap-neutral])` +
      ` { color:var(--cheese-cap-color);}` +
      // ⚠ 챌린저·공식 줄도 파트너 표시를 함께 달고 이 규칙이 그 뒤에 있어, 라이트 모드 챌린저 글자가 초록(#15803d)으로 덮였다
      //   → 인증 마크 줄은 뺀다(마크 색이 이긴다).
      `${L} .${p}-item.${p}-item-highlight-partner:not(.is-special):not(.${p}-item-mark-challenger):not(.${p}-item-mark-official) :is(.${p}-item-nickname,.${p}-item-message) { color:#15803d !important;}` +
      // 이 사람 빼기 버튼: 카드에 마우스를 올리거나 키보드로 들어오면 오른쪽 위에 뜬다.
      `.${p}-item:has(> .${p}-item-exclude) { position:relative;}` +
      `.${p}-item-exclude { align-items:center; background:rgba(20,21,23,.86); border:1px solid rgba(255,255,255,.14);` +
      `border-radius:6px; color:#c9ced6; cursor:pointer; display:inline-flex; height:22px; justify-content:center; opacity:0;` +
      // 오른쪽 자리는 이동 버튼과 겹치면 그 왼쪽으로 비켜 선다(createListJumpFabs 가 --<p>-exclude-right 를 단다).
      `padding:0; pointer-events:none; position:absolute; right:var(--${p}-exclude-right,4px); top:4px; transition:opacity .12s ease; width:22px;}` +
      `.${p}-item:hover > .${p}-item-exclude, .${p}-item:focus-within > .${p}-item-exclude { opacity:1; pointer-events:auto;}` +
      `.${p}-item-exclude:hover { background:#2a2f3a; color:#fff;}` +
      `${L} .${p}-item-exclude { background:rgba(255,255,255,.94); border-color:rgba(0,0,0,.12); color:#5b5f66;}` +
      `${L} .${p}-item-exclude:hover { background:#e8edf5; color:#1f2f4c;}` +
      `@media (hover:none) { .${p}-item-exclude { opacity:.7; pointer-events:auto;}}` +
      // 뺀 뒤 되돌리기 안내(목록 아래쪽에 잠깐).
      `.${p}-undo { align-items:center; background:rgba(31,33,37,.96); border:1px solid rgba(255,255,255,.16); border-radius:8px;` +
      `bottom:10px; box-shadow:0 6px 16px rgba(0,0,0,.35); box-sizing:border-box; color:#fff; display:flex; font-size:12px; gap:8px;` +
      `left:10px; padding:6px 6px 6px 10px; position:absolute; right:10px; z-index:3;}` +
      `.${p}-undo[hidden] { display:none !important;}` +
      `.${p}-undo span { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;}` +
      `.${p}-undo button { background:transparent; border:0; border-radius:6px; color:#00ffa3; cursor:pointer; flex:none;` +
      `font:inherit; font-weight:700; padding:3px 8px;}` +
      `.${p}-undo button:hover { background:rgba(0,255,163,.12);}` +
      `${L} .${p}-undo { background:rgba(255,255,255,.98); border-color:rgba(0,0,0,.12); box-shadow:0 6px 16px rgba(0,0,0,.14); color:#1f2124;}` +
      `${L} .${p}-undo button { color:#00875a;} ${L} .${p}-undo button:hover { background:rgba(0,163,104,.1);}` +
      `.${p}-item.is-message-bg-hidden:not(.is-special) { background:transparent !important;}` +
      `.${p}-item.is-message-border-hidden { border-color:transparent !important;}` +
      // 빈 목록: 문구를 팝업 가운데에(목록 칸은 접는다).
      `.${p}-list[hidden] { display:none !important;}` +
      `.${p}-empty { align-items:center; display:flex; flex:1 1 auto; justify-content:center; min-height:60px; text-align:center;}` +
      // 머리줄: 한줄·블록 보기, 별도 창, 닫기(배지 모아 챗 수치)
      `.${p}-view-modes { align-items:center; background:rgba(255,255,255,.06); border-radius:7px; display:inline-flex;` +
      `flex:none; gap:2px; margin-right:auto; padding:2px;}` +
      `${L} .${p}-view-modes { background:rgba(0,0,0,.05);}` +
      `.${p}-view-mode { align-items:center; background:transparent; border:0; border-radius:6px; color:#aeb4c2; cursor:pointer;` +
      `display:inline-flex; font:inherit; font-size:11px; gap:4px; height:22px; padding:0 6px; white-space:nowrap;` +
      `transition:color .18s ease,background-color .18s ease;}` +
      `${L} .${p}-view-mode { color:#5b5f66;}` +
      `.${p}-view-mode svg { display:block; flex:0 0 auto; height:13px; width:13px;}` +
      `.${p}-view-mode-label { line-height:1;}` +
      `.${p}-view-mode.is-active { background:#4a5161; color:#fff;}` +
      `${L} .${p}-view-mode.is-active { background:#d4d7dc; color:#1f2124;}` +
      // 머리줄이 넘칠 때만 차례로 줄인다(createHeadFitter 가 실제 폭을 재서 is-fit-N 을 붙인다):
      // 보기 글자 → 글자 크기 값 → 글자 크기 묶음 → 보기 버튼. 닫기·패널 도구·별도 창은 끝까지 남긴다.
      // 고정 메뉴가 머리줄 아래로 내려오므로 머리줄은 자르지 않는다.
      `.${p}-popover-head { justify-content:flex-end !important;}` +
      `.${p}-popover-head > * { flex-shrink:0;}` +
      `.${p}-popover-head.is-fit-1 .${p}-view-mode-label { display:none;}` +
      `.${p}-popover-head.is-fit-1 .${p}-view-mode { padding:0 5px;}` +
      `.${p}-popover-head.is-fit-2 .${p}-font-scale [class*="value"] { display:none !important;}` +
      `.${p}-popover-head.is-fit-2 .${p}-font-scale button { flex-basis:24px !important; width:24px !important;}` +
      `.${p}-popover-head.is-fit-2 .${p}-dock-seg button { padding:0 6px;}` +
      `.${p}-popover-head.is-fit-3 .${p}-font-scale { display:none !important;}` +
      `.${p}-popover-head.is-fit-4 .${p}-view-modes { display:none;}` +
      `.${p}-detach { align-items:center; background:transparent; border:0; border-radius:5px; color:#9aa1a9; cursor:pointer;` +
      `display:inline-flex; height:26px; justify-content:center; padding:0; width:26px;}` +
      `.${p}-detach[hidden] { display:none !important;}` +
      // 버튼 위에 올렸을 때: 라이트는 밝은 바탕에 진한 아이콘, 다크는 어두운 바탕에 흰 아이콘.
      `html .${p}-popover :is(.${p}-dock-button,.${p}-detach,.${p}-close,.${p}-popover-close,.${p}-view-mode:not(.is-active)):hover:not(:disabled),` +
      `html .${p}-popover .${p}-dock-button[aria-expanded="true"] { background:#2a2f3a; color:#fff;}` +
      `${L} .${p}-popover :is(.${p}-dock-button,.${p}-detach,.${p}-close,.${p}-popover-close,.${p}-view-mode:not(.is-active)):hover:not(:disabled),` +
      `${L} .${p}-popover .${p}-dock-button[aria-expanded="true"] { background:#e8edf5; color:#1f2f4c;` +
      `box-shadow:inset 0 0 0 1px rgba(31,47,76,.08),0 1px 2px rgba(31,47,76,.08);}` +
      `${L} .${p}-popover :is(.${p}-dock-button,.${p}-detach,.${p}-close,.${p}-popover-close) { color:#5b5f66;}` +
      `${L} .${p}-dock-seg { background:rgba(0,0,0,.05);}` +
      `${L} .${p}-dock-seg button[aria-pressed="true"] { background:rgba(0,163,104,.14); color:#00875a;}` +
      `${L} .${p}-dock-menu { background:#fff; border-color:rgba(0,0,0,.12); box-shadow:0 8px 20px rgba(0,0,0,.14);}` +
      `${L} .${p}-dock-menu button { color:#1f2124;}` +
      `${L} .${p}-dock-menu button:hover { background:#e8edf5; color:#1f2f4c;}` +
      `${L} .${p}-toast { background:rgba(255,255,255,.97); border-color:rgba(0,0,0,.12); box-shadow:0 8px 20px rgba(0,0,0,.14); color:#1f2124;}` +
      `${L} .${p}-toast em { color:rgba(0,0,0,.5);}`
    );
  }

  // ── 새 배지 채팅 토스트 ─────────────────────────────────────────────────────────
  // 모아보기가 닫혀 있을 때(팝업이 닫혀 있고 패널도 접혀 있거나 없을 때) 새 배지 채팅을 채팅 목록
  // 위쪽에 잠깐 띄운다. 떠 있는 동안 온 채팅은 수신함 토스트처럼 뒤에 겹쳐 쌓고(맨 앞이 최신, '외 N개'),
  // 마우스를 올리면 쌓인 채팅을 모두 펼쳐 보여 준다. 누르면 모아보기를 연다.
  // 모양: 한줄(inline) | 블록(block, 닉네임 아래에 채팅).
  const BADGE_TOAST_SHOW_MS = 5000;
  const BADGE_TOAST_MAX = 30;
  const BADGE_TOAST_PEEK_PX = 5;
  const BADGE_TOAST_GAP_PX = 4;
  const BADGE_TOAST_STYLE_KEY = "cheeseBadgeChatToastStyle";
  // 같은 탭에서 SPA 이동·새로고침해도 모은 채팅 유지(기본 켬)·그 저장 키 앞부분(sessionStorage, 채널별).
  const BADGE_KEEP_SESSION_KEY = "cheeseBadgeChatKeepSession";
  const BADGE_SESSION_CACHE_PREFIX = "cheeseBadgeChatSession:";
  // 다시보기에서 모은 배지 채팅(채널별 최근 영상 3개). 같은 채널 라이브에서 '지난 방송' 묶음으로 보인다.
  // 탭 사이에서도 보이게 확장 세션 저장소(storage.session, 브라우저를 닫으면 지워진다)에 둔다. 백그라운드가 콘텐츠
  // 스크립트에도 열어 둔다(setAccessLevel). 못 쓰면(Firefox 등) 확장 로컬 저장소에 두고 12시간 지나면 지운다.
  // 보는 동안의 캐시라 설정 내보내기·백업에 넣지 않는다.
  const BADGE_PAST_KEY_PREFIX = "cheeseBadgeChatPast:";
  const BADGE_VOD_SESSION_VIDEOS = 3;
  const BADGE_PAST_CHANNELS = 5;
  const BADGE_PAST_MAX_CHARS = 600000;
  const BADGE_PAST_LOCAL_TTL_MS = 12 * 60 * 60 * 1000;
  let badgePastAreaPromise = null;
  // 쓸 저장소: { area, local } (local 이면 12시간 만료를 본다).
  function badgePastArea() {
    if (badgePastAreaPromise) return badgePastAreaPromise;
    const storage = globalThis.chrome?.storage;
    badgePastAreaPromise = (async () => {
      if (!extensionAlive()) return null;
      try {
        if (storage?.session?.get) {
          await storage.session.get("cheeseBadgeChatPastProbe");
          return { area: storage.session, name: "session", local: false };
        }
      } catch {}
      return storage?.local ? { area: storage.local, name: "local", local: true } : null;
    })();
    return badgePastAreaPromise;
  }
  function freshPastVideos(data, local) {
    const videos = Array.isArray(data?.videos) ? data.videos : [];
    if (!local) return videos;
    const cutoff = Date.now() - BADGE_PAST_LOCAL_TTL_MS;
    return videos.filter((video) => Number(video?.at) > cutoff);
  }
  // 다시보기 화면의 방송 날짜(YYYY-MM-DD). 정보 영역 글(실측 2026-11-30)은 영상 나이에 따라
  //   '등록일 : 4시간 전라이브 시작일 : 7시간 전' / '등록일 : 11.27라이브 시작일 : 11.26' / '… : 2025.11.20.'.
  // 라이브 시작일을 먼저 보고 없으면 등록일. 상대 표기는 지금에서 빼고, 월.일은 올해(앞날이면 작년)로 본다.
  // ⚠ 처음에는 '월.일' 꼴을 몰라 올해 지난 다시보기의 날짜가 비었다.
  function vodBroadcastDate(text, now = Date.now()) {
    const all = String(text || "");
    const at = all.indexOf("라이브 시작일");
    const reg = all.indexOf("등록일");
    const start = at >= 0 ? at : reg;
    if (start < 0) return "";
    const value = all.slice(start, start + 40).replace(/^[^:]*:\s*/, "");
    const pad = (v) => String(v).padStart(2, "0");
    const ymd = (ms) => {
      const d = new Date(ms);
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    };
    const full = value.match(/^(\d{4})\.\s?(\d{1,2})\.\s?(\d{1,2})/);
    if (full) return `${full[1]}-${pad(full[2])}-${pad(full[3])}`;
    const md = value.match(/^(\d{1,2})\.\s?(\d{1,2})(?!\d)/);
    if (md) {
      const today = new Date(now);
      let year = today.getFullYear();
      if (new Date(year, Number(md[1]) - 1, Number(md[2])).getTime() > now) year -= 1;
      return `${year}-${pad(md[1])}-${pad(md[2])}`;
    }
    if (/^방금/.test(value)) return ymd(now);
    const rel = value.match(/^(\d+)\s*(초|분|시간|일|주)\s*전/);
    if (!rel) return "";
    const unit = { 초: 1e3, 분: 6e4, 시간: 36e5, 일: 864e5, 주: 6048e5 }[rel[2]];
    return ymd(now - Number(rel[1]) * unit);
  }

  function createBadgeToast({ doc, classPrefix, findAnchor, onOpen, style = "inline" }) {
    const p = classPrefix;
    const view = doc.defaultView;
    let root = null;
    let track = null;
    let entries = []; // 최신이 앞
    let timer = 0;
    let hovered = false;
    let toastStyle = style === "block" ? "block" : "inline";
    let maxHeight = 240;

    function remove() {
      view.clearTimeout(timer);
      timer = 0;
      hovered = false;
      entries = [];
      root?.remove();
      root = null;
      track = null;
    }

    function schedule() {
      view.clearTimeout(timer);
      timer = view.setTimeout(() => {
        if (hovered) return schedule();
        if (!root) return;
        root.classList.add("is-leaving");
        timer = view.setTimeout(remove, 220);
      }, BADGE_TOAST_SHOW_MS);
    }

    function position(found) {
      if (!root) return;
      const host = found.host;
      if (view.getComputedStyle(host).position === "static") host.style.position = "relative";
      const hostRect = host.getBoundingClientRect();
      const listRect = found.list.getBoundingClientRect();
      root.style.top = `${Math.round(listRect.top - hostRect.top + 8)}px`;
      maxHeight = Math.max(80, Math.round(listRect.height - 16));
    }

    function buildCard(message) {
      const card = doc.createElement("button");
      card.type = "button";
      const role = message.role && ROLE_BADGES[message.role] ? message.role : "";
      card.className = `${p}-toast${role ? ` is-role-${role}` : ""}`;
      if (role === "partner" && MARK_VARIANTS.includes(message.markVariant)) card.classList.add(`is-mark-${message.markVariant}`);
      // 후원·구독·미션: 패널처럼 치지직 카드 사본을 그대로 보인다(⚠ 예전에는 닉네임 줄 + '후원' 꼬리표 + 글 한 줄로 줄여
      //   카드의 금액·꾸밈이 빠지고 글자가 붙어 읽기 어려웠다). 카드 안 단추는 눌리지 않고, 토스트를 누르면 모아보기를 연다.
      const original = message.originalHtml ? sanitizeOriginalChat(doc, message.originalHtml) : null;
      if (original) {
        card.classList.add("is-original");
        const wrap = doc.createElement("div");
        wrap.className = `${p}-original-chat`;
        wrap.dataset.kind = message.specialKind || "";
        wrap.append(original);
        const moreCount = doc.createElement("em");
        moreCount.className = `${p}-toast-more`;
        moreCount.hidden = true;
        card.append(wrap, moreCount);
        card.setAttribute("aria-label", `${message.actorNickname || message.nickname || ""} ${message.text || ""} — 눌러서 배지 채팅 모아보기`.trim());
        const label = () => card.setAttribute("aria-label",
          `${message.actorNickname || ""} ${spokenGiftText(original, p)} — 눌러서 배지 채팅 모아보기`.trim());
        if (applyGiftNameSpoilers(original, p, message, label)) label();
        card.addEventListener("click", (event) => {
          event.stopPropagation();
          remove();
          onOpen?.();
        });
        return card;
      }
      const line = doc.createElement("span");
      line.className = `${p}-toast-line`;
      if (role && role !== "partner") {
        const [alt, src] = ROLE_BADGES[role];
        const image = doc.createElement("img");
        image.src = src;
        image.alt = alt;
        image.width = 16;
        image.height = 16;
        line.append(image);
      }
      const name = doc.createElement("strong");
      name.textContent = message.actorNickname || message.nickname || "알 수 없음";
      const text = doc.createElement("span");
      text.className = `${p}-toast-text`;
      appendMessageParts(doc, text, message);
      // 후원·구독·미션은 무엇인지 작은 꼬리표를 앞에 단다.
      const kindLabel = { donation: "후원", subscription: "구독", mission: "미션" }[message.specialKind];
      if (kindLabel) {
        const tag = doc.createElement("span");
        tag.className = `${p}-toast-kind`;
        tag.textContent = kindLabel;
        text.prepend(tag);
      }
      const more = doc.createElement("em");
      more.className = `${p}-toast-more`;
      more.hidden = true;
      line.append(name);
      // 인증 마크(파트너·챌린저·공식)는 이름 바로 뒤에 종류에 맞는 그림으로(치지직 채팅·알림 버튼과 같은 자리).
      // markVariant 는 이 토스트 이름 주인의 마크다(멀티뷰 다시보기는 받는 사람으로 모은 선물이면 받는 사람 마크를 넘긴다).
      const markVariant = MARK_VARIANTS.includes(message.markVariant)
        ? message.markVariant
        : message.roles?.includes("partner") || role === "partner" ? "partner" : "";
      if (markVariant) {
        const mark = doc.createElement("img");
        mark.className = `${p}-toast-mark`;
        mark.src = MARK_ICONS[markVariant];
        mark.alt = `${{ partner: "파트너", challenger: "챌린저", official: "공식" }[markVariant]} 인증 마크`;
        mark.width = 14;
        mark.height = 14;
        line.append(mark);
      }
      card.append(line, text, more);
      card.setAttribute("aria-label", `${name.textContent}: ${text.textContent} — 눌러서 배지 채팅 모아보기`);
      card.addEventListener("click", (event) => {
        event.stopPropagation();
        remove();
        onOpen?.();
      });
      return card;
    }

    // 접힘: 맨 앞 카드 뒤로 최대 두 장을 살짝 내려 겹친다(뒤 카드는 앞 카드 높이로 맞추고 내용은 숨김).
    // 펼침(마우스를 올림): 모두 세로로 늘어놓고, 채팅 목록 높이를 넘으면 스크롤한다.
    function layout() {
      if (!root || !track) return;
      const cards = entries.map((entry) => entry.card);
      const expanded = hovered && cards.length > 1;
      root.classList.toggle("is-block", toastStyle === "block");
      root.classList.toggle("is-expanded", expanded);
      cards.forEach((card) => {
        card.classList.toggle("is-block", toastStyle === "block");
        card.style.height = "";
      });
      const heights = cards.map((card) => card.offsetHeight);
      if (expanded) {
        let used = 0;
        cards.forEach((card, index) => {
          card.style.transform = `translateY(${used}px)`;
          card.style.opacity = "1";
          card.style.visibility = "";
          card.style.zIndex = String(cards.length - index);
          card.classList.remove("is-behind");
          used += heights[index] + BADGE_TOAST_GAP_PX;
        });
        const content = Math.max(0, used - BADGE_TOAST_GAP_PX);
        track.style.height = `${content}px`;
        root.style.height = `${Math.min(content, maxHeight)}px`;
        root.classList.toggle("is-scroll", content > maxHeight);
      } else {
        const front = heights[0] || 0;
        cards.forEach((card, index) => {
          const depth = Math.min(index, 3);
          card.style.transform = `translateY(${depth * BADGE_TOAST_PEEK_PX}px) scale(${1 - depth * 0.04})`;
          card.style.opacity = index > 2 ? "0" : String(1 - index * 0.2);
          card.style.visibility = index > 2 ? "hidden" : "";
          card.style.zIndex = String(cards.length - index);
          card.style.height = index > 0 ? `${front}px` : "";
          card.classList.toggle("is-behind", index > 0);
        });
        const height = front + Math.min(cards.length - 1, 2) * BADGE_TOAST_PEEK_PX;
        track.style.height = `${height}px`;
        root.style.height = `${height}px`;
        root.classList.remove("is-scroll");
        root.scrollTop = 0;
      }
      cards.forEach((card, index) => {
        // ⚠ 카드 사본 토스트는 첫 em 이 치즈 금액(em._money_)이라 querySelector("em") 로 찾으면 금액을 숨기고 '외 N개'로
        //   덮어썼다 → '외 N개' 꼬리표는 전용 클래스로 찾는다.
        const more = card.querySelector(`:scope > .${p}-toast-more`);
        if (!more) return;
        const extra = index === 0 && !expanded ? cards.length - 1 : 0;
        more.hidden = extra <= 0;
        more.textContent = extra > 0 ? `외 ${extra}개` : "";
      });
    }

    function ensureRoot(found) {
      if (root?.isConnected && root.parentElement === found.host) return;
      remove();
      root = doc.createElement("div");
      root.className = `${p}-toast-stack`;
      root.setAttribute("role", "status");
      root.setAttribute("aria-label", "새 배지 채팅");
      track = doc.createElement("div");
      track.className = `${p}-toast-track`;
      root.append(track);
      root.addEventListener("pointerenter", () => {
        hovered = true;
        layout();
      });
      root.addEventListener("pointerleave", () => {
        hovered = false;
        layout();
        schedule();
      });
      found.host.append(root);
    }

    function show(message) {
      const found = findAnchor?.();
      if (!found?.host || !found?.list) return;
      ensureRoot(found);
      root.classList.remove("is-leaving");
      const card = buildCard(message);
      track.prepend(card);
      entries.unshift({ message, card });
      while (entries.length > BADGE_TOAST_MAX) entries.pop().card.remove();
      position(found);
      layout();
      schedule();
    }

    function setStyle(next) {
      const value = next === "block" ? "block" : "inline";
      if (value === toastStyle) return;
      toastStyle = value;
      layout();
    }

    return {
      show,
      hide: remove,
      dispose: remove,
      setStyle,
      get element() {
        return root;
      },
      get count() {
        return entries.length;
      },
    };
  }

  // 패널·패널 도구·토스트 모양. 라이브 채팅 프레임(classPrefix cheese-mv-badge-chat)과 멀티뷰 다시보기
  // (mv-badge-chat)가 같이 쓴다. 팝업 기본 모양 위에 '붙은 패널'일 때만 덮어쓴다.
  function badgeDockCss(p) {
    return (
      `.${p}-popover.${p}-docked { position:relative !important; left:auto !important; top:auto !important;` +
      `width:auto !important; max-height:none !important; min-height:0 !important; flex:none !important;` +
      `height:var(--cheese-badge-dock-height, 220px) !important; border-radius:0 !important; box-shadow:none !important;` +
      `border-left:0 !important; border-right:0 !important; animation:none !important; transform:none !important;` +
      `z-index:auto !important;}` +
      `.${p}-popover.${p}-docked.is-dock-top { border-top:0 !important;}` +
      `.${p}-popover.${p}-docked.is-dock-bottom { border-bottom:0 !important;}` +
      `.${p}-popover.${p}-docked.is-dock-animating { transition:height .28s cubic-bezier(.16,1,.3,1),opacity .2s ease;}` +
      `.${p}-popover.${p}-docked.is-collapsed { height:0 !important; opacity:0; border-width:0 !important; pointer-events:none;}` +
      `.${p}-popover.${p}-docked.is-dock-bottom .${p}-resize { order:-1;}` +
      `.${p}-popover.${p}-docked.is-dock-bottom .${p}-resize::after { margin:4px auto 0;}` +
      // 머리줄 아이콘 말풍선(createHeadTooltip): 치지직 버튼 말풍선과 같은 바탕·글자색(변수)·크기.
      `.${p}-tip { animation:${p}-tip-in .12s ease-out;` +
      `background-color:var(--sem-color-surface-neutral-base,var(--cheese-platter-surface-neutral-base)); border-radius:6px;` +
      `box-shadow:0 2px 8px rgba(0,0,0,.24); box-sizing:border-box;` +
      `color:var(--sem-color-content-neutral-cool-stronger,var(--cheese-platter-content-neutral-cool-stronger)); font-size:12px; font-weight:500;` +
      // 길면 말줄임 대신 줄을 바꾼다(다시보기 알림 버튼 '읽지 않은 배지 채팅 N개 · 패널 펼치기'가 잘렸다).
      `left:0; letter-spacing:0; line-height:16px; max-width:min(260px,calc(100vw - 8px)); overflow-wrap:anywhere; padding:5px 8px;` +
      `pointer-events:none; position:fixed; text-wrap:balance; top:0; white-space:normal; width:max-content; z-index:2147483000;}` +
      `@keyframes ${p}-tip-in { from { opacity:0; transform:translateY(2px);} to { opacity:1; transform:none;}}` +
      `.${p}-tip.is-below { animation-name:${p}-tip-in-below;}` +
      `@keyframes ${p}-tip-in-below { from { opacity:0; transform:translateY(-2px);} to { opacity:1; transform:none;}}` +
      `@media (prefers-reduced-motion:reduce) { .${p}-tip { animation:none;}}` +
      // 목록 이동 버튼(createListJumpFabs): 아래 오른쪽 '최신 채팅으로'와 그 위 '맨 위로'. 채팅을 가리지 않게
      // 반투명하고 작게, 마우스를 올리면 또렷하게.
      `.${p}-jump { align-items:center; backdrop-filter:blur(4px); background:rgba(28,29,32,.5);` +
      `border:1px solid rgba(255,255,255,.08); border-radius:999px; box-sizing:border-box; color:rgba(232,234,237,.55);` +
      `cursor:pointer; display:inline-flex; height:28px; justify-content:center; opacity:0; padding:0; pointer-events:none;` +
      `position:absolute; right:14px; transform:scale(.9); transition:opacity .2s ease,transform .2s ease,` +
      `background-color .12s ease,color .12s ease; width:28px; z-index:3;}` +
      `.${p}-jump.is-visible { opacity:1; pointer-events:auto; transform:none;}` +
      `.${p}-jump:hover { background:rgba(46,48,51,.9); color:#fff;}` +
      `.${p}-jump:focus-visible { outline:2px solid #8b6ce8; outline-offset:2px;}` +
      `.${p}-popover.${p}-docked.is-collapsed .${p}-jump { display:none;}` +
      `@media (prefers-reduced-motion:reduce) { .${p}-jump { transition:none;}}` +
      `.${p}-dock-tools { align-items:center; display:inline-flex; flex:none; gap:4px; position:relative;}` +
      `.${p}-dock-tools [hidden] { display:none !important;}` +
      `.${p}-dock-button { align-items:center; background:transparent; border:0; border-radius:5px; color:#9aa1a9;` +
      `cursor:pointer; display:inline-flex; height:26px; justify-content:center; padding:0; width:26px;}` +
      `.${p}-dock-button:hover, .${p}-dock-button[aria-expanded="true"] { background:rgba(139,108,232,.2); color:#e8eaed;}` +
      `.${p}-dock-fold.is-down svg { transform:rotate(180deg);}` +
      `.${p}-dock-seg { border-radius:7px; display:inline-flex; overflow:hidden; background:rgba(127,127,127,.14);}` +
      `.${p}-dock-seg button { background:transparent; border:0; color:inherit; cursor:pointer; font:inherit;` +
      `font-size:11px; font-weight:600; height:26px; opacity:.65; padding:0 8px;}` +
      `.${p}-dock-seg button[aria-pressed="true"] { background:rgba(0,255,163,.18); color:#00c98a; opacity:1;}` +
      `html.theme_dark .${p}-dock-seg button[aria-pressed="true"], html[data-theme="dark"] .${p}-dock-seg button[aria-pressed="true"]` +
      ` { color:#00ffa3;}` +
      `.${p}-dock-menu { background:#2a2c31; border:1px solid rgba(255,255,255,.12); border-radius:9px;` +
      `box-shadow:0 8px 20px rgba(0,0,0,.45); display:flex; flex-direction:column; padding:4px; position:absolute;` +
      `right:0; top:calc(100% + 4px); width:max-content; z-index:5;}` +
      `.${p}-dock-menu button { background:transparent; border:0; border-radius:6px; color:#fff; cursor:pointer;` +
      `font:inherit; font-size:12px; padding:7px 10px; text-align:left;}` +
      `.${p}-dock-menu button:hover { background:rgba(0,255,163,.14); color:#00ffa3;}` +
      // 토스트 묶음: 채팅 목록 위쪽에 뜬다. 카드는 묶음 안에서 겹치거나(접힘) 늘어선다(펼침, layout()).
      `.${p}-toast-stack { left:10px; overscroll-behavior:contain; position:absolute; right:10px; z-index:1000;` +
      `transition:height .22s cubic-bezier(.16,1,.3,1),opacity .2s ease;}` +
      `.${p}-toast-stack.is-scroll { overflow-x:hidden; overflow-y:auto; scrollbar-width:thin;}` +
      `.${p}-toast-stack.is-leaving { opacity:0; transform:translateY(-4px); transition:opacity .2s ease,transform .2s ease;}` +
      `.${p}-toast-track { position:relative;}` +
      `.${p}-toast { align-items:center; background:rgba(31,33,37,.96); border:1px solid rgba(255,255,255,.16); border-radius:10px;` +
      `box-shadow:0 8px 20px rgba(0,0,0,.4); box-sizing:border-box; color:#fff; cursor:pointer; display:flex;` +
      `font:12px/1.4 -apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic",sans-serif; gap:6px;` +
      `left:0; margin:0; overflow:hidden; padding:7px 10px; position:absolute; right:0; text-align:left; top:0;` +
      `transform-origin:50% 0; transition:transform .22s cubic-bezier(.16,1,.3,1),opacity .22s ease,height .22s ease; width:100%;}` +
      `.${p}-toast:first-child { animation:${p}-toast-in .22s cubic-bezier(.16,1,.3,1);}` +
      // 후원·구독·미션 카드 사본 토스트: 치지직 카드 모양 그대로(바탕은 테마에 맞춰), 카드 안은 누르지 않는다.
      `.${p}-toast.is-original, .${p}-toast.is-original.is-block { display:block; padding:4px 6px;}` +
      `${BADGE_LIGHT_HTML} .${p}-toast.is-original { background:#fff; border-color:rgba(0,0,0,.12); box-shadow:0 8px 20px rgba(0,0,0,.16); color:#141517;}` +
      `.${p}-toast.is-original .${p}-original-chat { --chat-scale:1; min-width:0; pointer-events:none; width:100%;}` +
      `.${p}-toast.is-original .${p}-original-chat > [class*="_item_"], .${p}-toast.is-original .${p}-original-chat > [class*="_container_"] {` +
      ` box-sizing:border-box !important; margin:0 !important; max-width:100% !important; width:100% !important;}` +
      `.${p}-toast.is-original > .${p}-toast-more { position:absolute; right:8px; top:6px;}` +
      `.${p}-toast-stack.is-scroll .${p}-toast { box-shadow:none;}` +
      `.${p}-toast.is-behind > * { opacity:0;}` +
      `.${p}-toast-line { align-items:center; display:inline-flex; flex:0 1 auto; gap:6px; max-width:45%; min-width:0;}` +
      `.${p}-toast-line img { flex:none; height:16px; width:16px;}` +
      `.${p}-toast-line img.${p}-toast-mark { height:14px; margin-left:-3px; width:14px;}` +
      `.${p}-toast-line strong { font-weight:700; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;}` +
      `.${p}-toast-text { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;}` +
      `.${p}-toast-more { color:rgba(255,255,255,.55); flex:none; font-style:normal; font-size:11px;}` +
      `.${p}-toast-text img.is-emote { display:inline-block; height:18px; margin:0 1px; vertical-align:-4px; width:auto;}` +
      `.${p}-toast-kind { border:1px solid currentColor; border-radius:4px; display:inline-block; font-size:10px; font-weight:700;` +
      `line-height:14px; margin-right:5px; opacity:.75; padding:0 4px; vertical-align:1px;}` +
      `.${p}-toast-more[hidden] { display:none;}` +
      // 블록: 닉네임 줄 아래에 채팅(접힘 두 줄, 펼침 세 줄까지).
      `.${p}-toast.is-block { align-items:start; column-gap:6px; display:grid; grid-template-columns:minmax(0,1fr) auto;` +
      `padding:8px 10px; row-gap:3px;}` +
      `.${p}-toast.is-block .${p}-toast-line { grid-column:1; grid-row:1; max-width:100%;}` +
      `.${p}-toast.is-block .${p}-toast-more { align-self:center; grid-column:2; grid-row:1;}` +
      `.${p}-toast.is-block .${p}-toast-text { -webkit-box-orient:vertical; -webkit-line-clamp:2; display:-webkit-box;` +
      `grid-column:1 / -1; grid-row:2; white-space:normal; word-break:break-word;}` +
      `.${p}-toast-stack.is-expanded .${p}-toast.is-block .${p}-toast-text { -webkit-line-clamp:3;}` +
      `.${p}-toast.is-role-streamer { border-color:rgba(255,166,84,.6);} .${p}-toast.is-role-streamer .${p}-toast-line strong { color:#ffa654;}` +
      `.${p}-toast.is-role-manager { border-color:rgba(110,177,255,.6);} .${p}-toast.is-role-manager .${p}-toast-line strong { color:#78beff;}` +
      `.${p}-toast.is-role-operator { border-color:rgba(0,215,168,.6);} .${p}-toast.is-role-operator .${p}-toast-line strong { color:#00d7a8;}` +
      `.${p}-toast.is-role-partner { border-color:rgba(74,222,128,.55);} .${p}-toast.is-role-partner .${p}-toast-line strong { color:#4ade80;}` +
      `.${p}-toast.is-mark-challenger { border-color:rgba(245,158,11,.6);} .${p}-toast.is-mark-challenger .${p}-toast-line strong { color:#fbbf24;}` +
      `.${p}-toast.is-mark-official { border-color:rgba(59,130,246,.6);} .${p}-toast.is-mark-official .${p}-toast-line strong { color:#60a5fa;}` +
      `@keyframes ${p}-toast-in { from { opacity:0; transform:translateY(-6px); } to { opacity:1; transform:none; }}` +
      `@media (prefers-reduced-motion:reduce) { .${p}-toast, .${p}-toast-stack { animation:none; transition:none;} .${p}-popover.${p}-docked.is-dock-animating { transition:none;}}`
    );
  }

  function rowMessage(row) {
    const identity = row.querySelector(
      'button[class*="_nickname_"], button[class*="_profile_button_"], button[class*="_name_"]',
    );
    const nicknameNode = identity?.querySelector('[class*="_nickname_"]') ||
      identity?.querySelector('[class*="_user_name_"]') ||
      identity?.querySelector('[class*="_name_"]') ||
      identity?.querySelector('[class*="_text_"]');
    const cleanIdentityText = (source) => {
      if (!source) return "";
      const clone = source.cloneNode(true);
      clone.querySelectorAll('[class*="_wrapper_"]').forEach((node) => {
        if (node.querySelector("img, svg")) node.remove();
      });
      clone.querySelectorAll(
        'img, svg, .blind, [aria-hidden="true"], [aria-label], [title], ' +
          '[class*="badge"], [class*="icon"], [class*="mark"], [class*="achievement"]',
      ).forEach((node) => node.remove());
      return String(clone.innerText || clone.textContent || "")
        .replace(/\s+/g, " ")
        .trim();
    };
    const nickname = cleanIdentityText(nicknameNode) || cleanIdentityText(identity);
    const messageContainer = row.querySelector('[class*="_chatting_message_"]');
    const excludedTextSelector =
      ".cheese-chat-time, .cheese-chat-os, time, [data-chat-epoch-ms]";
    const textWithoutDecorations = (source) => {
      if (!source) return "";
      const clone = source.cloneNode(true);
      if (clone.matches?.(excludedTextSelector)) return "";
      clone
        .querySelectorAll?.(excludedTextSelector)
        .forEach((element) => element.remove());
      clone
        .querySelectorAll?.(
          'button[class*="_nickname_"], button[class*="_profile_button_"], button[class*="_name_"]',
        )
        .forEach((element) => element.remove());
      return clone.innerText || clone.textContent || "";
    };
    const content = Array.from(
      messageContainer?.querySelectorAll('[class*="_text_"]') || [],
    ).find(
      (element) =>
        !identity?.contains(element) &&
        !element.matches(excludedTextSelector),
    );
    let text = textWithoutDecorations(content);
    if (!text && messageContainer)
      text = textWithoutDecorations(messageContainer);
    if (!text && !messageContainer)
      text = textWithoutDecorations(row);
    // 글과 이모티콘을 차례대로. 치지직은 이모티콘을 채팅 글(_text_) 안 <button><img> 로 그린다(2026-11 실측).
    const parts = [];
    const walk = (node) => {
      if (node.nodeType === 3) {
        if (node.textContent) parts.push({ t: node.textContent });
        return;
      }
      if (node.nodeType !== 1 || node.matches?.(excludedTextSelector)) return;
      if (node.tagName === "IMG") {
        const src = node.currentSrc || node.src || "";
        if (/^https:\/\//i.test(src)) parts.push({ e: src, a: node.alt || "" });
        return;
      }
      node.childNodes.forEach(walk);
    };
    if (content) content.childNodes.forEach(walk);
    const badges = [];
    identity?.querySelectorAll("img").forEach((image) => {
      const src = image.currentSrc || image.src || "";
      if (!/^https:\/\//i.test(src)) return;
      const beforeNickname =
        nicknameNode &&
        (image.compareDocumentPosition(nicknameNode) &
          win.Node.DOCUMENT_POSITION_FOLLOWING) !==
          0;
      badges.push({
        src,
        alt: image.alt || image.title || "",
        position: beforeNickname ? "before" : "after",
      });
    });
    const achievementBadges = collectMappedAchievementBadges(row);
    const achievementId =
      row.getAttribute?.(ACHIEVEMENT_ID_ATTR) ||
      row.querySelector?.(`[${ACHIEVEMENT_ID_ATTR}]`)?.getAttribute(ACHIEVEMENT_ID_ATTR) ||
      "";
    // 업적 배지는 하나만(치지직·배지 모아 챗: 활성화된 것 중 첫 번째). 메시지 데이터의
    // 배지 ID(첫 번째)를 우선하고, 그다음 치지직이 닉네임 뒤에 그린 배지, 마지막으로 채팅창 이미지에서
    // 찾은 첫 번째를 쓴다.
    const achievement =
      achievementBadgeFromId(achievementId) ||
      drawnAchievementBadge(nicknameNode || identity) ||
      achievementBadges[0] ||
      null;
    const achievementCanonical = achievement ? canonicalBadgeUrl(achievement.src) : "";
    const mappedUrls = new Set(
      achievementBadges.map((badge) => canonicalBadgeUrl(badge.src)),
    );
    for (let index = badges.length - 1; index >= 0; index -= 1) {
      const canonical = canonicalBadgeUrl(badges[index].src);
      if (canonical === achievementCanonical) {
        badges[index].position = "after";
        badges[index].alt = "";
      } else if (mappedUrls.has(canonical)) {
        badges.splice(index, 1); // 두 번째 이후 업적 배지는 뺀다
      }
    }
    if (
      achievement &&
      !badges.some((badge) => canonicalBadgeUrl(badge.src) === achievementCanonical)
    ) {
      badges.push(achievement);
    }
    const getColor = (element) => {
      if (!element) return "";
      const color = win.getComputedStyle(element).color;
      return color && color !== "canvastext" ? color : "";
    };
    const timeNode =
      row.querySelector(".cheese-chat-time") ||
      row.querySelector("time") ||
      row.querySelector("[data-chat-epoch-ms]");
    const special = isSpecialMessageRow(row);
    // 후원·구독·미션: 치지직 채팅 카드를 그대로 떠 둔다(배지 모아 챗 originalChatHtml). 카드에는 닉네임 버튼이 없어
    // 닉네임은 카드 머리(_nickname_ 안 _text_), 글은 카드 본문(p._text_)에서 읽는다.
    const specialKind = specialKindOf(row);
    let originalHtml = "";
    let cardNickname = "";
    let cardText = "";
    if (specialKind) {
      const clone = row.cloneNode(true);
      // 우리 표식·하이라이트 속성은 사본에서 뺀다(모아보기 안에서 다시 칠해지지 않게).
      [clone, ...clone.querySelectorAll("*")].forEach((element) => {
        Array.from(element.attributes).forEach((attribute) => {
          if (/^data-cheese/i.test(attribute.name)) element.removeAttribute(attribute.name);
        });
      });
      // 카드 안 글자색 일부(치즈 금액 등)는 채팅창(카드 바깥)을 함께 보는 치지직 규칙이 칠한다. 사본을 토스트·패널에
      // 옮기면 그 규칙이 닿지 않아 색이 달라졌다(라이트 테마 토스트에서 흰 금액이 검게). ⚠ 줄이 물려받는 색만 적었더니
      // 라이트 테마에서는 그 색이 짙은 색이라 그대로였다 → 글자 요소마다 실제로 그려진 글자색을 사본에 적어 둔다.
      // (사본은 위에서 속성만 지웠으므로 원본과 요소 차례가 같다.)
      const originals = [row, ...row.querySelectorAll("*")];
      const copies = [clone, ...clone.querySelectorAll("*")];
      if (originals.length === copies.length) {
        originals.forEach((node, index) => {
          if (![...node.childNodes].some((child) => child.nodeType === 3 && child.textContent.trim()) && node !== row) return;
          const color = win.getComputedStyle(node).color;
          if (color) copies[index].style.setProperty("color", color);
        });
      }
      if (specialKind === "subscription") markGiftNames(row, clone, win);
      originalHtml = clone.outerHTML;
      if (!identity) cardText = String(row.querySelector('p[class*="_text_"]')?.textContent || "").trim();
      // ⚠ 후원 카드에도 프로필 단추(_open_profile_button_)가 있는데, 그 안 글자는 화면 읽기용 안내(span.blind)뿐이라
      //   지우고 나면 닉네임이 비었다 → 알림 버튼에 '알 수 없음'(패널은 카드 사본이라 이름이 보였다). 2026-12-08 실측:
      //   identity 글자 6자(전부 blind), 카드 머리 _nickname_ _text_ 에 닉네임. 닉네임이 비면 카드 머리에서 읽는다.
      if (!nickname) cardNickname = String(row.querySelector('[class*="_nickname_"] [class*="_text_"]')?.textContent || "").trim();
    }
    return normalizeCapturedMessage({
      role: "partner",
      nickname: nickname || cardNickname,
      text: specialKind && cardText ? cardText : text,
      badges,
      timeText: timeNode?.textContent || "",
      nicknameColor: getColor(nicknameNode),
      messageColor: getColor(content),
      special: special || Boolean(specialKind),
      markVariant: markVariantOf(row),
      parts,
      originalHtml,
      specialKind,
    });
  }

  // options(라이브·다시보기 본 페이지에서 쓸 때):
  // - rootSelector: 채팅창 뿌리(기본 멀티뷰·채팅 전용 창의 aside#aside-chatting)
  // - vod: 다시보기 채팅(되감으면 그 뒤 채팅을 빼고, 같은 채팅이 다시 그려져도 한 번만 모은다)
  // - pillPlacement: "heading"(제목 왼쪽에 띄움) | "buttons"(다시보기 머리줄 버튼 묶음 맨 앞)
  // - dockStorageKey: 패널 위치·높이·고정 기억 키
  function createRoleHighlighter(win, options = {}) {
    const document = win.document;
    const ROOT_SELECTOR = options.rootSelector || "aside#aside-chatting";
    const IS_VOD = options.vod === true;
    const PILL_PLACEMENT = options.pillPlacement === "buttons" ? "buttons" : "heading";
    const DOCK_STORAGE_KEY = options.dockStorageKey || "cheeseMultiviewBadgeChatPanel";
    const TOAST_STORAGE_KEY = "cheeseBadgeChatToast";
    const EMPTY_TEXT_STORAGE_KEY = "cheeseBadgeChatHideEmptyText";
    // 모아보기 전용 창(/live/<id>/chat?cheeseBadgeOnly=1): 채팅을 가리고 모아보기만 창 가득 펼친다.
    const WINDOW_MODE = options.windowMode === true;
    // '별도 창으로 열기'는 라이브(채널이 있는 채팅)에서만(배지 모아 챗과 같다).
    const ALLOW_DETACH = !IS_VOD && !WINDOW_MODE && options.allowDetach !== false;
    const rowSelector =
      '[class*="live_chatting_list_item"], [class*="vod_chatting_item"], [class*="_item_"]';
    // 항목은 메시지(_chatting_message_)에서 가장 가까운 _item_ 조상으로 정한다.
    // 닉네임 버튼 안쪽에도 _item_ 이 붙은 요소가 있어 거기서 closest 하면 엉뚱한
    // 요소에 하이라이트가 걸린다(원본의 isNewChatItem 과 같은 기준).
    // 후원·구독·미션은 메시지(_chatting_message_)가 없는 카드라 카드 표식으로 줄을 찾는다.
    const messageSelector =
      '[class*="_chatting_message_"], [class*="chatting_message_container"], ' +
      '[class*="_is_donation_"], [class*="_is_subscription_"], [class*="_is_mission_"]';
    // 모으지 않는 채팅 줄 사본: 우리 패널 안 카드, 토스트의 후원·구독 카드 사본, 다른 확장이 채팅창 안에 복사해 둔 줄.
    // ⚠ 토스트에 치지직 카드 사본을 넣었더니 그 사본을 새 후원 줄로 다시 모아 토스트가 끝없이 새로 떴다(페이지가 바빠져
    //   리모컨 읽어 주기 시험이 실패해서 찾음).
    const OTHER_COPY_SELECTOR = ".cheese-mv-badge-chat-popover, .cheese-mv-badge-chat-toast-stack, #tbc-clone__chzzkui";
    let aside = null;
    let listObserver = null;
    let parentObserver = null;
    let discoveryObserver = null;
    let pendingRows = new Set();
    let renderFrame = 0;
    let disposed = false;
    let sentRows = new WeakMap();
    let roleMessages = [];
    let popoverAnchor = null;
    let popoverTrigger = null;
    let popoverHeading = null;
    let popoverHeadingParent = null;
    let popoverBadges = null;
    let popoverLabel = null;
    let popoverCount = null;
    let popoverCompactIcon = null;
    let popoverClose = null;
    let popover = null;
    let popoverList = null;
    let popoverEmpty = null;
    let popoverResize = null;
    let popoverFontScalePercent = 100;
    let fontScaleControls = null;
    let pill = null;
    let popoverMotion = null;
    let popoverOpen = false;
    let dismissListenersAttached = false;
    let lastSeenSequence = 0;
    let nextMessageSequence = 0;
    let popoverHeight = 320;
    let resizeStart = null;
    let dock = null;
    let dockTools = null;
    let headFitter = null;
    let headTooltip = null;
    let pillTooltip = null;
    let listTopFab = null;
    let viewModeToggle = null;
    let detachButton = null;
    let toast = null;
    let dockState = null; // 저장값(읽기 전 null)
    let initialFlushDone = false; // 채팅창을 처음 붙일 때 이미 있던 채팅은 토스트로 알리지 않는다
    let suppressToastUntil = 0;
    let storageChangeListener = null;
    let asideChannelId = ""; // 지금 채팅창이 붙을 때의 채널(다시보기는 영상 번호)
    let pendingFeed = []; // 채팅창이 아직 없을 때 받은 숨은 탭 채팅
    const blindedKeys = new Set(); // 넘겨받은 뒤 가려진 채팅
    const badgeSettings = {
      hidePillButton: false,
      hideEmptyButton: false,
      hidePopupBackground: false,
      hidePopupBorder: false,
      hidePopupTime: false,
      roleBadgesOnly: false,
      keepPopupOpen: false,
      pillGlowEnabled: true,
      compactPill: false,
      // 한줄보기(inline) | 블록보기(block). 배지 모아 챗의 보기 방식과 같다.
      displayStyle: "inline",
      toast: false, // 새 배지 채팅 토스트(모아보기가 닫혀 있을 때)
      toastStyle: "inline", // 토스트 모양: 한줄(inline) | 블록(block)
      keepSession: true, // 같은 탭에서 SPA 이동·새로고침해도 이 채널에서 모은 채팅 유지(sessionStorage)
      hideEmptyText: false, // '배지 채팅 없음' 문구 숨기기
    };
    // 모아보기에서 뺄 사람(채팅봇·직접 고른 닉네임).
    const senderFilter = createSenderFilter();
    let badgeSettingsLoaded = false;

    // ── 세션 캐시: 같은 탭에서 SPA 이동·새로고침해도 이 채널에서 모은 채팅을 다시 보여 준다 ──
    // 탭의 sessionStorage 에 채널별로 둔다(탭을 닫으면 지워진다). 라이브만(다시보기는 되감으면 그 뒤 채팅을 빼는
    // 방식이라 쓰지 않는다). 모아보기 전용 창은 여는 쪽이 넘긴 것으로 시작한다.
    const SESSION_CACHE_MAX_CHARS = 1500000;
    // 라이브 채팅을 알아보는 값(시각·보낸 사람 표식, 숨은 탭에서 데이터로 모았는지). 세션 캐시·별도 창으로 넘길 때 함께 둔다.
    function liveIdentityOf(item) {
      const ms = Number(item?.msgMs);
      return {
        ...(Number.isFinite(ms) && ms > 0 ? { msgMs: ms } : {}),
        ...(typeof item?.msgKey === "string" && item.msgKey ? { msgKey: item.msgKey.slice(0, 60) } : {}),
        ...(item?.fed === true ? { fed: true } : {}),
        ...(item?.fedDrawn === true ? { fedDrawn: true } : {}),
      };
    }
    let sessionCacheTimer = 0;
    let sessionRestoredKey = "";
    // 복원한 채팅의 서명. 채팅창에 붙을 때 이미 떠 있던 같은 채팅을 다시 넣지 않는다(첫 묶음에서만).
    let restoredSignatures = null;
    function sessionCacheKey() {
      if (IS_VOD || WINDOW_MODE) return "";
      const channelId = detachChannelId();
      return channelId ? BADGE_SESSION_CACHE_PREFIX + channelId : "";
    }
    function clearSessionCache() {
      win.clearTimeout(sessionCacheTimer);
      sessionCacheTimer = 0;
      const key = sessionCacheKey();
      try {
        if (key) win.sessionStorage.removeItem(key);
      } catch {}
    }
    // ⚠ 이 채널 캐시를 먼저 되살린 뒤에만 쓴다. 예전에는 새로고침 직후 채팅창이 처음 붙을 때 '떠나는 채널 저장'이
    //   빈 목록으로 캐시를 덮어써(실측: 0.69초에 12개 → 0개), 새로고침하면 모아 둔 채팅이 사라졌다. SPA 이동 때는
    //   주소가 이미 새 채널이라 떠나는 채널 키(sessionRestoredKey)를 넘겨받는다.
    function saveSessionCache(key = sessionCacheKey()) {
      win.clearTimeout(sessionCacheTimer);
      sessionCacheTimer = 0;
      if (IS_VOD) {
        saveVodSessionCache();
        return;
      }
      if (!key || key !== sessionRestoredKey || !badgeSettings.keepSession || !badgeSettingsLoaded) return;
      const items = roleMessages.map((message) => ({
        ...normalizeCapturedMessage(message),
        role: message.role,
        roles: message.roles,
        timeText: message.timeText,
        capturedAt: message.capturedAt,
        ...liveIdentityOf(message),
      })).filter((item) => item.nickname || item.text);
      let raw = JSON.stringify({ at: Date.now(), items });
      // 너무 크면(후원 카드 사본 등) 오래된 것부터 카드 사본을 빼고, 그래도 크면 오래된 채팅을 뺀다.
      for (let index = 0; raw.length > SESSION_CACHE_MAX_CHARS && index < items.length; index += 1) {
        if (items[index].originalHtml) {
          delete items[index].originalHtml;
          raw = JSON.stringify({ at: Date.now(), items });
        }
      }
      while (raw.length > SESSION_CACHE_MAX_CHARS && items.length) {
        items.shift();
        raw = JSON.stringify({ at: Date.now(), items });
      }
      try {
        win.sessionStorage.setItem(key, raw);
      } catch {}
    }
    // ── 다시보기 → 세션 캐시(채널별). 채널·제목은 다시보기 화면에서 읽는다(네트워크를 쓰지 않는다). ──
    // 실측(2026-11-30): 영상 정보 영역(_content_left_) 안 채널 이름·썸네일 링크가 /<채널ID>(방송 중이면 /live/<채널ID>),
    // 카테고리·태그 링크가 먼저 와도 채널 ID 꼴만 고른다. 문서 제목은
    // '채널명 - 영상 제목 - CHZZK'.
    let vodInfo = null; // { videoNo, channelId, title, openDate }
    function sessionItemOf(message) {
      return {
        ...normalizeCapturedMessage(message),
        role: message.role,
        roles: message.roles,
        timeText: message.timeText,
        capturedAt: message.capturedAt,
        ...(Number.isFinite(message.msgMs) ? { msgMs: message.msgMs } : {}),
      };
    }
    function vodNoOfPage() {
      return win.location.pathname.match(/^\/video\/(\d+)/)?.[1] || "";
    }
    function ensureVodInfo() {
      const videoNo = vodNoOfPage();
      if (!IS_VOD || !videoNo) return;
      const box = document.querySelector('[class*="_content_left_"]');
      // 같은 영상인데 날짜를 아직 못 읽었으면(정보 영역 글이 늦게 그려짐) 날짜만 다시 읽는다.
      if (vodInfo?.videoNo === videoNo) {
        if (!vodInfo.openDate) vodInfo.openDate = vodBroadcastDate(box?.textContent);
        return;
      }
      let channelId = "";
      for (const link of box?.querySelectorAll("a[href]") || []) {
        // ⚠ 그 채널이 방송 중이면 링크가 /live/<채널ID> 로 바뀐다(2026-11-30 실측). 예전에는 /<채널ID> 만 읽어
        //   방송 중인 채널의 다시보기에서는 채널을 못 찾아 '지난 방송'이 저장되지 않았다.
        channelId = link.getAttribute("href").match(/^\/(?:live\/)?([0-9a-f]{32})(?:[/?#]|$)/i)?.[1]?.toLowerCase() || "";
        if (channelId) break;
      }
      if (!channelId) return; // 정보 영역이 아직 안 그려졌다 → 다음 저장 때 다시 본다
      const docTitle = String(document.title || "").replace(/\s*-\s*CHZZK\s*$/i, "");
      const cut = docTitle.indexOf(" - ");
      vodInfo = {
        videoNo,
        channelId,
        title: (cut >= 0 ? docTitle.slice(cut + 3) : docTitle).trim().slice(0, 120),
        openDate: vodBroadcastDate(box?.textContent),
      };
    }
    let vodSaveChain = Promise.resolve();
    function saveVodSessionCache() {
      ensureVodInfo();
      if (!badgeSettings.keepSession || !badgeSettingsLoaded || !vodInfo || vodInfo.videoNo !== vodNoOfPage()) return;
      const items = roleMessages.map(sessionItemOf).filter((item) => item.nickname || item.text);
      if (!items.length) return;
      const info = { ...vodInfo };
      // 같은 탭의 저장이 겹치지 않게 차례로 쓴다.
      vodSaveChain = vodSaveChain.then(async () => {
        const store = await badgePastArea();
        if (!store) return;
        const key = BADGE_PAST_KEY_PREFIX + info.channelId;
        let videos = [];
        try {
          videos = freshPastVideos((await store.area.get(key))?.[key], store.local);
        } catch {}
        videos = videos.filter((video) => video?.videoNo !== info.videoNo);
        videos.push({ videoNo: info.videoNo, title: info.title, openDate: info.openDate, at: Date.now(), items });
        videos = videos.slice(-BADGE_VOD_SESSION_VIDEOS);
        let raw = JSON.stringify(videos);
        // 너무 크면 카드 사본, 그다음 오래된 영상부터 뺀다.
        for (const video of videos) {
          if (raw.length <= BADGE_PAST_MAX_CHARS) break;
          video.items.forEach((item) => delete item.originalHtml);
          raw = JSON.stringify(videos);
        }
        while (raw.length > BADGE_PAST_MAX_CHARS && videos.length > 1) {
          videos.shift();
          raw = JSON.stringify(videos);
        }
        try {
          await store.area.set({ [key]: { v: 1, at: Date.now(), videos } });
          // 채널이 너무 많으면 오래된 채널부터 지운다(로컬이면 만료된 것도).
          const all = (await store.area.get(null)) || {};
          const channels = Object.entries(all)
            .filter(([name]) => name.startsWith(BADGE_PAST_KEY_PREFIX))
            .sort((a, b) => (Number(b[1]?.at) || 0) - (Number(a[1]?.at) || 0));
          const stale = channels
            .filter(([, value], index) => index >= BADGE_PAST_CHANNELS ||
              (store.local && Number(value?.at) < Date.now() - BADGE_PAST_LOCAL_TTL_MS))
            .map(([name]) => name);
          if (stale.length) await store.area.remove(stale);
        } catch {}
      }).catch(() => {});
    }
    // 라이브: 이 채널 다시보기에서 모은 것(오래된 영상부터).
    let pastGroups = [];
    let pastExpanded = false;
    let pastLoadSeq = 0;
    let pastWatchKey = "";
    let pastStoreListener = null;
    async function loadPastBroadcasts() {
      const channelId = detachChannelId();
      const seq = ++pastLoadSeq;
      if (IS_VOD || WINDOW_MODE || !channelId) {
        pastGroups = [];
        return;
      }
      const store = await badgePastArea();
      if (!store || seq !== pastLoadSeq || disposed) return;
      const key = BADGE_PAST_KEY_PREFIX + channelId;
      watchPastStore(store, key);
      let videos = [];
      try {
        videos = freshPastVideos((await store.area.get(key))?.[key], store.local);
      } catch {}
      if (seq !== pastLoadSeq || disposed) return;
      pastGroups = videos
        .slice()
        .sort((a, b) => (Number(a?.at) || 0) - (Number(b?.at) || 0))
        .map((video) => ({
          videoNo: String(video?.videoNo || ""),
          title: String(video?.title || ""),
          openDate: String(video?.openDate || "").slice(0, 10),
          items: (Array.isArray(video?.items) ? video.items : []).map((item) => {
            const message = normalizeCapturedMessage(item);
            if (!message) return null;
            const roles = Array.isArray(item.roles) ? item.roles.filter((role) => ROLE_SET.has(role)) : [];
            return {
              ...message,
              role: ROLE_SET.has(item.role) ? item.role : message.role,
              roles: roles.length ? roles : [message.role],
              timeText: typeof item.timeText === "string" ? item.timeText.slice(0, 24) : "",
              playTime: null,
            };
          }).filter(Boolean),
        }))
        .filter((group) => group.items.length);
      updatePopoverSettings();
      if (popoverList) renderPopoverMessages();
    }
    // 다른 탭(다시보기)에서 이 채널 것을 더 모으면 바로 따라간다.
    function watchPastStore(store, key) {
      if (pastWatchKey === key) return;
      unwatchPastStore();
      pastWatchKey = key;
      const onChanged = globalThis.chrome?.storage?.onChanged;
      if (!onChanged) return;
      pastStoreListener = (changes, areaName) => {
        if (areaName === store.name && changes[pastWatchKey]) void loadPastBroadcasts();
      };
      onChanged.addListener(pastStoreListener);
    }
    function unwatchPastStore() {
      try {
        if (pastStoreListener) globalThis.chrome?.storage?.onChanged?.removeListener(pastStoreListener);
      } catch {}
      pastStoreListener = null;
      pastWatchKey = "";
    }
    function scheduleSessionCache() {
      if (IS_VOD) ensureVodInfo();
      if (sessionCacheTimer || !badgeSettings.keepSession) return;
      sessionCacheTimer = win.setTimeout(saveSessionCache, 800);
    }
    function restoreSessionCache() {
      const key = sessionCacheKey();
      if (!key || !aside || !badgeSettings.keepSession || !badgeSettingsLoaded || sessionRestoredKey === key) return;
      sessionRestoredKey = key;
      void loadPastBroadcasts(); // 비동기: 읽으면 다시 그린다
      let items = [];
      try {
        const data = JSON.parse(win.sessionStorage.getItem(key) || "null");
        items = Array.isArray(data?.items) ? data.items : [];
      } catch {}
      if (!items.length) return;
      const restored = [];
      for (const item of items.slice(-150)) {
        const message = normalizeCapturedMessage(item);
        if (!message || senderFilter.excludes(message)) continue;
        const roles = Array.isArray(item.roles) ? item.roles.filter((role) => ROLE_SET.has(role)) : [];
        restored.push({
          ...message,
          role: ROLE_SET.has(item.role) ? item.role : message.role,
          roles: roles.length ? roles : [message.role],
          timeText: typeof item.timeText === "string" ? item.timeText.slice(0, 24) : "",
          capturedAt: Number.isFinite(Number(item.capturedAt)) ? Number(item.capturedAt) : undefined,
          ...liveIdentityOf(item),
          playTime: null,
        });
      }
      if (!restored.length) return;
      const signatures = new Set(restored.map(capturedMessageSignature));
      // 복원보다 먼저 모인 채팅(채팅창에 떠 있던 것) 가운데 복원본과 같은 것은 뺀다.
      const restoredKeys = new Set(restored.map((message) => message.msgKey).filter(Boolean));
      const fresh = roleMessages.filter((message) =>
        !signatures.has(capturedMessageSignature(message)) && !restoredKeys.has(message.msgKey));
      // 복원한 것은 읽은 것으로 친다(새로 온 것만 알림 버튼에 센다).
      restored.forEach((message) => {
        message.sequence = ++nextMessageSequence;
      });
      lastSeenSequence = nextMessageSequence;
      fresh.forEach((message) => {
        message.sequence = ++nextMessageSequence;
      });
      roleMessages = fresh.reduce(placeByMessageTime, restored).slice(-150);
      if (!initialFlushDone) restoredSignatures = signatures;
      updatePopoverCount();
      if (popoverList) renderPopoverMessages(true);
    }
    const BADGE_SETTING_KEYS = [
      TOAST_STORAGE_KEY,
      EMPTY_TEXT_STORAGE_KEY,
      "cheeseMultiviewBadgeChatButton",
      "cheeseMultiviewBadgeChatHideEmptyButton",
      "cheeseMultiviewBadgeChatHidePopupBackground",
      "cheeseMultiviewBadgeChatHidePopupBorder",
      "cheeseMultiviewBadgeChatHidePopupTime",
      "cheeseMultiviewBadgeChatRoleBadgesOnly",
      "cheeseMultiviewBadgeChatKeepPopupOpen",
      "cheeseMultiviewBadgeChatPillGlowEnabled",
      "cheeseMultiviewBadgeChatCompactPill",
      "cheeseMultiviewBadgeChatHidePillButton",
      "cheeseMultiviewBadgeChatDisplayStyle",
      BADGE_CHAT_FONT_SCALE_KEY,
      BADGE_TOAST_STYLE_KEY,
      BADGE_KEEP_SESSION_KEY,
      ...BADGE_EXCLUDE_KEYS,
    ];

    function applyBadgeSettings(values = {}) {
      if (Object.hasOwn(values, TOAST_STORAGE_KEY))
        badgeSettings.toast = values[TOAST_STORAGE_KEY] === true;
      if (Object.hasOwn(values, BADGE_TOAST_STYLE_KEY)) {
        badgeSettings.toastStyle = values[BADGE_TOAST_STYLE_KEY] === "block" ? "block" : "inline";
        toast?.setStyle(badgeSettings.toastStyle);
      }
      // 뺄 사람이 바뀌면 이미 모은 채팅에서도 뺀다(다시 넣는 것은 새로 오는 채팅부터).
      if (senderFilter.apply(values)) pruneExcludedMessages();
      if (Object.hasOwn(values, BADGE_KEEP_SESSION_KEY)) {
        badgeSettings.keepSession = values[BADGE_KEEP_SESSION_KEY] !== false;
        if (!badgeSettings.keepSession) clearSessionCache();
      }
      // 처음 설정을 읽은 뒤에 복원한다(끈 사람에게 되살리지 않게).
      if (!badgeSettingsLoaded) {
        badgeSettingsLoaded = true;
        restoreSessionCache();
      } else if (badgeSettings.keepSession && Object.hasOwn(values, BADGE_KEEP_SESSION_KEY)) {
        // 도중에 켰으면 지금부터 이 채널 캐시에 쓴다(빈 캐시를 되살리며 이 채널 키를 정한다).
        restoreSessionCache();
      }
      if (Object.hasOwn(values, EMPTY_TEXT_STORAGE_KEY))
        badgeSettings.hideEmptyText = values[EMPTY_TEXT_STORAGE_KEY] === true;
      if (Object.hasOwn(values, "cheeseMultiviewBadgeChatDisplayStyle"))
        badgeSettings.displayStyle =
          values.cheeseMultiviewBadgeChatDisplayStyle === "block" ? "block" : "inline";
      if (Object.hasOwn(values, BADGE_CHAT_FONT_SCALE_KEY)) {
        popoverFontScalePercent = normalizeFontScalePercent(values[BADGE_CHAT_FONT_SCALE_KEY]);
        fontScaleControls?.set(popoverFontScalePercent);
      }
      if (Object.hasOwn(values, "cheeseMultiviewBadgeChatHidePillButton"))
        badgeSettings.hidePillButton =
          values.cheeseMultiviewBadgeChatHidePillButton === true;
      else if (Object.hasOwn(values, "cheeseMultiviewBadgeChatButton"))
        badgeSettings.hidePillButton =
          values.cheeseMultiviewBadgeChatButton === false;
      if (Object.hasOwn(values, "cheeseMultiviewBadgeChatHideEmptyButton"))
        badgeSettings.hideEmptyButton =
          values.cheeseMultiviewBadgeChatHideEmptyButton === true;
      if (Object.hasOwn(values, "cheeseMultiviewBadgeChatHidePopupBackground"))
        badgeSettings.hidePopupBackground =
          values.cheeseMultiviewBadgeChatHidePopupBackground === true;
      if (Object.hasOwn(values, "cheeseMultiviewBadgeChatHidePopupBorder"))
        badgeSettings.hidePopupBorder =
          values.cheeseMultiviewBadgeChatHidePopupBorder === true;
      if (Object.hasOwn(values, "cheeseMultiviewBadgeChatHidePopupTime"))
        badgeSettings.hidePopupTime =
          values.cheeseMultiviewBadgeChatHidePopupTime === true;
      if (Object.hasOwn(values, "cheeseMultiviewBadgeChatRoleBadgesOnly"))
        badgeSettings.roleBadgesOnly =
          values.cheeseMultiviewBadgeChatRoleBadgesOnly === true;
      if (Object.hasOwn(values, "cheeseMultiviewBadgeChatKeepPopupOpen"))
        badgeSettings.keepPopupOpen =
          values.cheeseMultiviewBadgeChatKeepPopupOpen === true;
      if (Object.hasOwn(values, "cheeseMultiviewBadgeChatPillGlowEnabled"))
        badgeSettings.pillGlowEnabled =
          values.cheeseMultiviewBadgeChatPillGlowEnabled !== false;
      if (Object.hasOwn(values, "cheeseMultiviewBadgeChatCompactPill"))
        badgeSettings.compactPill =
          values.cheeseMultiviewBadgeChatCompactPill === true;
      if (badgeSettings.hidePillButton) badgeSettings.keepPopupOpen = false;
      // 알림 버튼을 끄는 순간에만 열린 팝업을 닫는다. ⚠ 다시 그릴 때마다 닫으면 버튼을 꺼 둔 채
      //   토스트로 연 팝업이 새 채팅이 올 때 바로 닫혔다.
      const pillTurnedOff =
        badgeSettings.hidePillButton &&
        (Object.hasOwn(values, "cheeseMultiviewBadgeChatHidePillButton") ||
          Object.hasOwn(values, "cheeseMultiviewBadgeChatButton"));
      if (pillTurnedOff && popoverOpen) closePopover(true);
      updatePopoverCount();
      updatePopoverSettings();
      if (isViewing()) renderPopoverMessages();
      else if (badgeSettings.keepPopupOpen && roleMessages.length && !dock?.isDocked())
        openPopover();
    }

    // 모아보기를 보고 있는가: 팝업이 열려 있거나 패널이 펼쳐져 있다.
    function isViewing() {
      return popoverOpen || dock?.isExpanded() === true;
    }

    // 구독권 선물에서 눌러 본 이름은 모아보기를 닫으면(팝업 닫기·패널 접기·패널 풀기) 다시 가린다. 다음에 열 때 카드를
    // 새로 그린다. ⚠ 카드 안에서 누르면 그 카드 요소만 바뀌고 다시 쓰기 키(그린 때의 revealedNames: 없음)는 그대로라,
    //   기억만 지우면 키가 같아져 이름이 보이는 옛 카드를 다시 썼다 → 그 카드도 버린다.
    function hideRevealedNames() {
      if (isViewing()) return;
      const forget = (message) => {
        if (!message?.revealedNames) return;
        delete message.revealedNames;
        badgeItemCache.delete(message);
      };
      roleMessages.forEach(forget);
      pastGroups.forEach((group) => group.items?.forEach(forget));
    }

    function updatePopoverSettings() {
      if (popoverTrigger)
        popoverTrigger.hidden =
          badgeSettings.hidePillButton ||
          (badgeSettings.hideEmptyButton && !hasUnreadMessages());
      if (popoverClose) popoverClose.disabled = badgeSettings.keepPopupOpen && !dock?.isDocked();
      if (popover)
        popover.classList.toggle("is-locked-open", badgeSettings.keepPopupOpen);
      popoverList?.classList.toggle("is-block", badgeSettings.displayStyle === "block");
      popoverList?.classList.toggle("is-inline", badgeSettings.displayStyle !== "block");
      viewModeToggle?.set(badgeSettings.displayStyle);
      syncEmptyState();
    }

    function triggerAttention() {
      if (uiBatch) {
        uiBatch.attention = true;
        return;
      }
      if (
        !badgeSettings.pillGlowEnabled ||
        badgeSettings.keepPopupOpen ||
        isViewing()
      )
        return;
      pill?.attention();
    }

    // 모아보기가 닫혀 있을 때 새 배지 채팅을 토스트로 알린다. 채팅창이 낮으면(멀티뷰 좁은 칸) 띄우지 않는다.
    function notifyToast(message) {
      if (!badgeSettings.toast || isViewing() || !initialFlushDone) return;
      if (Date.now() < suppressToastUntil) return;
      if (!dock?.available()) return;
      toast?.show(message);
    }

    function hasUnreadMessages() {
      return roleMessages.some(
        (message) => message.sequence > lastSeenSequence,
      );
    }

    const style = document.createElement("style");
    style.id = "cheese-multiview-badge-chat-style";
    // 채팅 줄 하이라이트(상자·막대·점)는 공용 채팅 하이라이트(chatHighlight.js·content.css)가 그린다.
    style.textContent =
      `.cheese-mv-badge-chat-heading { position:relative !important; }` +
      `.cheese-mv-badge-chat-anchor { align-items:center; display:inline-flex; position:absolute;` +
      `left:10px; top:50%; transform:translateY(-50%); z-index:1100; }` +
      `.cheese-mv-badge-chat-trigger { --pill-bg:rgba(255,148,183,.24);` +
      `--pill-text-color:inherit; --pill-border-color:rgba(255,255,255,.32);` +
      `--pill-hover-bg:rgba(255,170,198,.3); --pill-shadow:0 4px 14px rgba(31,38,135,.25),` +
      `inset 0 12px 14px -8px rgba(255,255,255,.34);` +
      `--pill-hover-shadow:0 6px 18px rgba(31,38,135,.3), inset 0 14px 16px -8px rgba(255,255,255,.42);` +
      `--pill-count-bg:rgba(255,255,255,.2); --pill-count-color:inherit;` +
      `--pill-count-border:rgba(255,255,255,.28);` +
      `--pill-roll-color:rgba(255,235,244,.95); --pill-glow-ring-color:rgba(255,255,255,.24);` +
      `align-items:center; background:var(--pill-bg);` +
      // ⚠ backdrop-filter 를 쓰지 않는다. 그림자까지 포함한 그리기 범위가 영상과 1px 이라도 겹치면 Chromium(Windows)이
      // 영상을 따로 처리하지 않아 RTX VSR 이 꺼진다. 채팅창 머리줄의 버튼인데도 그림자가 영상으로 4~28px 넘어갔다.
      `border:1px solid var(--pill-border-color); border-radius:999px; box-shadow:var(--pill-shadow);` +
      `color:var(--pill-text-color); cursor:pointer; display:inline-flex; position:relative;` +
      `font-family:Escoredream,-apple-system,` +
      `BlinkMacSystemFont,"Malgun Gothic",sans-serif; font-size:11px; font-weight:600; gap:3px; height:32px;` +
      `isolation:isolate; line-height:1; max-width:min(210px,calc(100vw - 80px)); padding:0 6px;` +
      `transition:border-color .2s ease,background-color .2s ease,` +
      `box-shadow .2s ease,transform .2s ease; white-space:nowrap;}` +
      `.cheese-mv-badge-chat-trigger:hover,.cheese-mv-badge-chat-trigger:focus-visible,` +
      `.cheese-mv-badge-chat-trigger[aria-expanded="true"] { background:var(--pill-hover-bg);` +
      `border-color:rgba(255,255,255,.45); box-shadow:var(--pill-hover-shadow);}` +
      `.cheese-mv-badge-chat-trigger > * { position:relative; z-index:2;}` +
      `.cheese-mv-badge-chat-trigger::before { background:radial-gradient(circle at center,` +
      `color-mix(in srgb,var(--pill-roll-color) 70%,white 30%) 0%,var(--pill-roll-color) 36%,` +
      `color-mix(in srgb,var(--pill-roll-color) 40%,transparent 60%) 62%,transparent 100%);` +
      `border-radius:inherit; content:""; filter:blur(8px); inset:-7px; opacity:0; pointer-events:none;` +
      `position:absolute; transform:scale(.96); z-index:0;}` +
      `html.theme_dark .cheese-mv-badge-chat-trigger::before { background:radial-gradient(circle at center,` +
      `color-mix(in srgb,var(--pill-roll-color) 55%,white 45%) 0%,var(--pill-roll-color) 32%,` +
      `color-mix(in srgb,var(--pill-roll-color) 25%,transparent 75%) 58%,transparent 100%); filter:blur(5px); inset:-5px;}` +
      `.cheese-mv-badge-chat-trigger.is-attention { animation:cheese-mv-badge-glow-pulse 1.45s ease-in-out infinite;` +
      `box-shadow:var(--pill-hover-shadow),0 0 0 1px var(--pill-glow-ring-color);}` +
      `.cheese-mv-badge-chat-trigger.is-attention::before { animation:cheese-mv-badge-glow-aura 1.45s ease-in-out infinite; opacity:1;}` +
      `html.theme_dark .cheese-mv-badge-chat-trigger.is-attention { animation-name:cheese-mv-badge-glow-pulse-dark;}` +
      `html.theme_dark .cheese-mv-badge-chat-trigger.is-attention::before { animation-name:cheese-mv-badge-glow-aura-dark;}` +
      `.cheese-mv-badge-chat-trigger.is-rotating > :is(.cheese-mv-badge-chat-badges,.cheese-mv-badge-chat-label,.cheese-mv-badge-chat-count) {` +
      `animation:cheese-mv-badge-pill-fade 2.4s ease-in-out infinite;}` +
      `.cheese-mv-badge-chat-trigger.is-role-manager:not(.is-empty) { --pill-roll-color:rgba(120,190,255,.96); --pill-glow-ring-color:rgba(110,177,255,.38);}` +
      `.cheese-mv-badge-chat-trigger.is-role-partner:not(.is-empty) { --pill-roll-color:rgba(255,194,86,.96); --pill-glow-ring-color:rgba(255,194,86,.4);}` +
      `.cheese-mv-badge-chat-trigger.is-role-streamer:not(.is-empty) { --pill-roll-color:rgba(255,166,84,.96); --pill-glow-ring-color:rgba(255,166,84,.42);}` +
      `.cheese-mv-badge-chat-trigger.is-role-operator:not(.is-empty) { --pill-roll-color:rgba(0,215,168,.94); --pill-glow-ring-color:rgba(0,215,168,.38);}` +
      `html.theme_dark .cheese-mv-badge-chat-trigger.is-role-manager:not(.is-empty) { --pill-glow-ring-color:rgba(138,198,255,.46);}` +
      `html.theme_dark .cheese-mv-badge-chat-trigger.is-role-partner:not(.is-empty) { --pill-glow-ring-color:rgba(255,205,110,.48);}` +
      `html.theme_dark .cheese-mv-badge-chat-trigger.is-role-streamer:not(.is-empty) { --pill-glow-ring-color:rgba(255,184,112,.5);}` +
      `html.theme_dark .cheese-mv-badge-chat-trigger.is-role-operator:not(.is-empty) { --pill-glow-ring-color:rgba(74,226,187,.45);}` +
      `@keyframes cheese-mv-badge-glow-pulse {` +
      `0%,100% { box-shadow:var(--pill-hover-shadow),0 0 0 1px var(--pill-glow-ring-color),0 0 0 rgba(255,120,170,0); }` +
      `42% { box-shadow:var(--pill-hover-shadow),0 0 0 1px color-mix(in srgb,var(--pill-glow-ring-color) 82%,white 18%),` +
      `0 0 14px 2px color-mix(in srgb,var(--pill-roll-color) 45%,transparent 55%),` +
      `0 0 30px 8px color-mix(in srgb,var(--pill-roll-color) 30%,transparent 70%); }}` +
      `@keyframes cheese-mv-badge-glow-pulse-dark {` +
      `0%,100% { box-shadow:var(--pill-hover-shadow),0 0 0 1px var(--pill-glow-ring-color),0 0 0 rgba(255,120,170,0); }` +
      `42% { box-shadow:var(--pill-hover-shadow),0 0 0 1px color-mix(in srgb,var(--pill-glow-ring-color) 82%,white 18%),` +
      `0 0 8px 1px color-mix(in srgb,var(--pill-roll-color) 30%,transparent 70%),` +
      `0 0 18px 4px color-mix(in srgb,var(--pill-roll-color) 18%,transparent 82%); }}` +
      `@keyframes cheese-mv-badge-glow-aura { 0% { opacity:.2; transform:scale(.95); }` +
      `45% { opacity:.56; transform:scale(1.02); } 100% { opacity:.24; transform:scale(.97); }}` +
      `@keyframes cheese-mv-badge-glow-aura-dark { 0% { opacity:.12; transform:scale(.95); }` +
      `45% { opacity:.36; transform:scale(1.01); } 100% { opacity:.14; transform:scale(.97); }}` +
      `@keyframes cheese-mv-badge-pill-fade { 0%,100% { opacity:.38; } 18%,78% { opacity:1; }}` +
      `.cheese-mv-badge-chat-trigger.is-empty { justify-content:center;}` +
      `.cheese-mv-badge-chat-trigger.is-empty .cheese-mv-badge-chat-badges { display:none;}` +
      `.cheese-mv-badge-chat-trigger.is-compact { justify-content:center; min-width:32px; overflow:visible; padding:0; width:32px;}` +
      `.cheese-mv-badge-chat-trigger.is-compact .cheese-mv-badge-chat-badges,` +
      `.cheese-mv-badge-chat-trigger.is-compact .cheese-mv-badge-chat-label { display:none;}` +
      `.cheese-mv-badge-chat-compact-icon { display:none; flex:none; height:18px; width:18px;}` +
      `.cheese-mv-badge-chat-trigger.is-compact .cheese-mv-badge-chat-compact-icon { display:block;}` +
      `.cheese-mv-badge-chat-trigger.is-compact .cheese-mv-badge-chat-count { background:#e83969;` +
      `border-color:rgba(255,255,255,.72); box-shadow:0 2px 5px rgba(30,12,20,.28); color:#fff; font-size:9px;` +
      `height:17px; min-width:17px; padding:0 4px; position:absolute; right:-7px; top:-5px; z-index:3;}` +
      `@media (prefers-reduced-motion:reduce) { .cheese-mv-badge-chat-trigger.is-attention,` +
      `.cheese-mv-badge-chat-trigger.is-attention::before,` +
      `.cheese-mv-badge-chat-trigger.is-rotating > *,` +
      `.cheese-mv-badge-chat-popover:is(.is-opening,.is-closing) { animation:none !important; }}` +
      `.cheese-mv-badge-chat-trigger.is-empty { --pill-bg:linear-gradient(135deg,rgba(255,255,255,.76),` +
      `rgba(233,242,255,.42)); --pill-text-color:#3e4c66; --pill-border-color:rgba(120,138,173,.35);` +
      `--pill-hover-bg:linear-gradient(135deg,rgba(255,255,255,.84),rgba(239,246,255,.52));` +
      // '새 채팅 없음'은 안쪽 흰 빛 없이 두고, 마우스를 올릴 때만 위쪽 가장자리에 옅게 띄운다(다크도 이 값을 물려받는다).
      // 예전 값(inset 0 14px 16px -9px .9)은 다크에서 버튼 위쪽 절반이 하얗게 번져 비어 있는데도 눈에 띄었다.
      `--pill-shadow:0 10px 26px rgba(64,85,128,.2);` +
      `--pill-hover-shadow:0 12px 30px rgba(64,85,128,.26),inset 0 3px 10px -4px rgba(255,255,255,.5);` +
      `--pill-count-bg:rgba(232,240,255,.95); --pill-count-color:#3b557a; --pill-count-border:rgba(150,171,214,.52);}` +
      `.cheese-mv-badge-chat-trigger:focus-visible { outline:2px solid #8b6ce8; outline-offset:2px;}` +
      `.cheese-mv-badge-chat-trigger:active { transform:translateY(1px) scale(.995);}` +
      `.cheese-mv-badge-chat-trigger[hidden] { display:none !important;}` +
      `html[data-theme="light"] .cheese-mv-badge-chat-trigger:not(.is-empty) {` +
      `--pill-bg:linear-gradient(135deg,rgba(255,255,255,.58),rgba(255,215,232,.34));` +
      `--pill-text-color:#5a3243; --pill-border-color:rgba(255,255,255,.74);` +
      `--pill-hover-bg:linear-gradient(135deg,rgba(255,255,255,.66),rgba(255,221,237,.42));` +
      `--pill-shadow:0 10px 28px rgba(92,50,73,.2),inset 0 14px 16px -9px rgba(255,255,255,.96);` +
      `--pill-hover-shadow:0 12px 30px rgba(92,50,73,.26),inset 0 16px 18px -10px #fff;` +
      `--pill-count-bg:rgba(255,255,255,.7); --pill-count-color:#5a3243; --pill-count-border:rgba(255,255,255,.82);}` +
      `html:not(.theme_dark) .cheese-mv-badge-chat-trigger:not(.is-empty) {` +
      `--pill-bg:linear-gradient(135deg,rgba(255,255,255,.58),rgba(255,215,232,.34));` +
      `--pill-text-color:#5a3243; --pill-border-color:rgba(255,255,255,.74);` +
      `--pill-hover-bg:linear-gradient(135deg,rgba(255,255,255,.66),rgba(255,221,237,.42));` +
      `--pill-shadow:0 10px 28px rgba(92,50,73,.2),inset 0 14px 16px -9px rgba(255,255,255,.96);` +
      `--pill-hover-shadow:0 12px 30px rgba(92,50,73,.26),inset 0 16px 18px -10px #fff;` +
      `--pill-count-bg:rgba(255,255,255,.7); --pill-count-color:#5a3243; --pill-count-border:rgba(255,255,255,.82);}` +
      `html[data-theme="dark"] .cheese-mv-badge-chat-trigger.is-empty { --pill-bg:rgba(87,103,136,.26);` +
      `--pill-text-color:#dfe6f9; --pill-border-color:rgba(201,213,245,.28);` +
      `--pill-hover-bg:rgba(99,116,152,.34); --pill-count-bg:rgba(204,220,255,.2);` +
      `--pill-count-color:#e9efff; --pill-count-border:rgba(214,226,255,.3);}` +
      `html.theme_dark .cheese-mv-badge-chat-trigger.is-empty { --pill-bg:rgba(87,103,136,.26);` +
      `--pill-text-color:#dfe6f9; --pill-border-color:rgba(201,213,245,.28);` +
      `--pill-hover-bg:rgba(99,116,152,.34); --pill-count-bg:rgba(204,220,255,.2);` +
      `--pill-count-color:#e9efff; --pill-count-border:rgba(214,226,255,.3);}` +
      `.cheese-mv-badge-chat-badges { align-items:center; display:inline-flex; flex:none; gap:2px;}` +
      `.cheese-mv-badge-chat-badges img { display:block; height:16px; object-fit:contain; width:16px;}` +
      `.cheese-mv-badge-chat-label { max-width:min(180px,30vw); overflow:hidden; text-overflow:ellipsis;` +
      `align-items:center; display:inline-flex; gap:2px; min-width:0;}` +
      // 줄 높이를 칸 높이와 같게 둔다(22px 이면 글자가 배지보다 약 0.6px 아래로 내려갔다).
      `.cheese-mv-badge-chat-name { height:20px; line-height:20px; min-width:0; overflow:hidden;` +
      `text-overflow:ellipsis; white-space:nowrap;}` +
      `.cheese-mv-badge-chat-partner-mark { display:block; flex:none; height:14px; object-fit:contain; width:14px;}` +
      `.cheese-mv-badge-chat-trigger.has-unseen:not(.is-compact) .cheese-mv-badge-chat-count {` +
      `background:rgba(255,74,124,.76); border-color:rgba(255,255,255,.42); color:#fff;}` +
      `html:not(.theme_dark) .cheese-mv-badge-chat-trigger.has-unseen:not(.is-compact) .cheese-mv-badge-chat-count {` +
      `background:rgba(209,49,98,.86); border-color:rgba(255,255,255,.58);}` +
      `.cheese-mv-badge-chat-count { align-items:center; background:var(--pill-count-bg);` +
      `border:1px solid var(--pill-count-border); border-radius:999px; color:var(--pill-count-color);` +
      `display:inline-flex; font-size:10px; font-variant-numeric:tabular-nums; font-weight:700;` +
      `height:18px; justify-content:center; min-width:fit-content; padding:0 6px;}` +
      `.cheese-mv-badge-chat-count[hidden] { display:none !important;}` +
      // 패널로 붙어 있을 때 접기·펴기 화살표. 간단히 표시(아이콘만)에서는 숨긴다(개수 점만).
      `.cheese-mv-badge-chat-pill-chevron { flex:none; margin-left:-1px; opacity:.72;}` +
      `.cheese-mv-badge-chat-trigger.is-compact .cheese-mv-badge-chat-pill-chevron { display:none !important;}` +
      `.cheese-mv-badge-chat-trigger.is-panel-open:not(.is-compact) .cheese-mv-badge-chat-count {` +
      `background:var(--pill-count-bg); border-color:var(--pill-count-border); color:var(--pill-count-color);}` +
      // 간단히 표시 + 펼친 패널: 개수 점을 '읽지 않음' 분홍 대신 회색으로(모은 개수라서).
      `.cheese-mv-badge-chat-trigger.is-panel-open.is-compact .cheese-mv-badge-chat-count { background:#6b7280;}` +
      `.cheese-mv-badge-chat-popover { background:#141517; border:1px solid #34383d; border-radius:10px;` +
      `box-shadow:0 18px 30px rgba(0,0,0,.35); color:#e8eaed; display:flex; flex-direction:column;` +
      `box-sizing:border-box; height:min(320px,65vh); max-height:calc(100vh - 16px); min-height:120px; overflow:hidden; position:fixed;` +
      `width:min(360px,calc(100vw - 16px));` +
      `z-index:2147483000;}` +
      `.cheese-mv-badge-chat-popover[hidden] { display:none !important; }` +
      `.cheese-mv-badge-chat-popover { --cheese-mv-badge-flow-shift:-8px; transform-origin:top center;}` +
      `.cheese-mv-badge-chat-popover.is-above { --cheese-mv-badge-flow-shift:8px; transform-origin:bottom center;}` +
      `.cheese-mv-badge-chat-popover.is-opening { animation:cheese-mv-badge-flow-down .32s cubic-bezier(.16,1,.3,1);}` +
      `.cheese-mv-badge-chat-popover.is-closing { animation:cheese-mv-badge-flow-up .28s cubic-bezier(.4,0,1,1) forwards;}` +
      `@keyframes cheese-mv-badge-flow-down { 0% { opacity:0; transform:translateY(var(--cheese-mv-badge-flow-shift)) scaleY(.08); }` +
      `70% { opacity:1; } 100% { opacity:1; transform:translateY(0) scaleY(1); }}` +
      `@keyframes cheese-mv-badge-flow-up { 0% { opacity:1; transform:translateY(0) scaleY(1); }` +
      `100% { opacity:0; transform:translateY(var(--cheese-mv-badge-flow-shift)) scaleY(.08); }}` +
      `.cheese-mv-badge-chat-popover-head { align-items:center; border-bottom:1px solid #34383d; display:flex;` +
      `flex:none; gap:4px; justify-content:space-between; min-height:36px; padding:4px 8px 4px 12px;}` +
      `.cheese-mv-badge-chat-popover-head strong { color:inherit; font-size:12px; font-weight:700;` +
      `margin-right:auto; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;}` +
      // 글자 크기 조절: 원본(chzzk-badge-moa-popup-font-scale)과 같은 모양·수치.
      // 색은 치지직 토큰을 먼저 쓰고, 없으면 원본의 기본값(라이트/다크)을 쓴다.
      `.cheese-mv-badge-chat-font-scale { --cmv-fs-border:rgba(0,0,0,.08); --cmv-fs-bg:#fff;` +
      `--cmv-fs-hover:#d4d7dc; --cmv-fs-color:#2e3033; align-items:center; display:inline-flex; flex:none;` +
      `height:28px; box-sizing:border-box; overflow:hidden; border-radius:7px;` +
      `border:1px solid var(--sem-color-border-neutral-weaker, var(--cmv-fs-border));` +
      `background:var(--sem-color-surface-neutral-weaker, var(--cmv-fs-bg));}` +
      `:is(html.theme_dark, html[data-theme="theme_dark"], html[data-theme="dark"]) .cheese-mv-badge-chat-font-scale {` +
      `--cmv-fs-border:rgba(255,255,255,.12); --cmv-fs-bg:#1c1d1f; --cmv-fs-hover:#4a5161; --cmv-fs-color:#dfe2ea;}` +
      `.cheese-mv-badge-chat-font-scale-button { align-items:center; background:transparent; border:0;` +
      `color:var(--color-content-02, var(--cmv-fs-color)); cursor:pointer; display:inline-flex; flex:0 0 28px;` +
      `height:28px; justify-content:center; padding:0; width:28px;}` +
      `.cheese-mv-badge-chat-font-scale-button:hover:not(:disabled) {` +
      `background:var(--sem-color-surface-neutral-strong, var(--cmv-fs-hover));}` +
      `.cheese-mv-badge-chat-font-scale-button:focus-visible { outline:2px solid #8b6ce8; outline-offset:-2px;}` +
      `.cheese-mv-badge-chat-font-scale-button:disabled { cursor:default; opacity:.35;}` +
      `.cheese-mv-badge-chat-font-scale-value { color:var(--color-content-02, var(--cmv-fs-color));` +
      `font-size:12px; font-variant-numeric:tabular-nums; font-weight:600; line-height:1; min-width:38px;` +
      `text-align:center;}` +
      `.cheese-mv-badge-chat-close { align-items:center; background:transparent; border:0; border-radius:5px;` +
      `color:#9aa1a9; cursor:pointer; display:inline-flex; height:26px; justify-content:center; padding:0; width:26px;}` +
      `.cheese-mv-badge-chat-close:hover { background:rgba(139,108,232,.2); color:#e8eaed;}` +
      `.cheese-mv-badge-chat-popover.is-locked-open .cheese-mv-badge-chat-close { cursor:not-allowed; opacity:.45;}` +
      `.cheese-mv-badge-chat-list { display:flex; flex:1 1 auto; flex-direction:column; gap:3px; min-height:0;` +
      `overflow-x:hidden; overflow-y:auto; padding:8px; scrollbar-width:thin;}` +
      `.cheese-mv-badge-chat-list { font-size:calc(12px * var(--mv-badge-chat-font-scale, 1));}` +
      `.cheese-mv-badge-chat-inline { align-items:baseline; display:flex; flex-wrap:wrap; gap:0 4px;}` +
      // 닉네임이 기준선에 참여해야 메시지 글자와 줄이 맞는다. 배지 묶음만 가운데 정렬한다
      // (전부 center 면 기준선이 배지 img 아래 끝으로 잡혀 닉네임이 위로 뜬다).
      `.cheese-mv-badge-chat-identity { align-items:baseline; display:inline-flex; flex-wrap:wrap; gap:0 4px;}` +
      `.cheese-mv-badge-chat-badge-group { align-items:center; align-self:center; display:inline-flex; gap:4px;}` +
      `.cheese-mv-badge-chat-badge-group img { display:block; height:calc(18px * var(--mv-badge-chat-font-scale, 1));` +
      `object-fit:contain; width:calc(18px * var(--mv-badge-chat-font-scale, 1));}` +
      // 닉네임 뒤 마크(파트너·업적 등)는 원본처럼 14px × 글자 배율.
      `.cheese-mv-badge-chat-badge-group.is-after img { height:calc(14px * var(--mv-badge-chat-font-scale, 1));` +
      `width:calc(14px * var(--mv-badge-chat-font-scale, 1));}` +
      `.cheese-mv-badge-chat-time { color:#9aa1a9; font-size:.84em; white-space:nowrap;}` +
      `.cheese-mv-badge-chat-empty { color:#9aa1a9; display:grid; flex:1 1 auto; min-height:60px;` +
      `place-content:center; text-align:center;}` +
      `.cheese-mv-badge-chat-empty[hidden] { display:none; }` +
      `.cheese-mv-badge-chat-resize { background:transparent; cursor:ns-resize; flex:none; height:10px; touch-action:none;}` +
      `.cheese-mv-badge-chat-resize::after { background:#626b78; border-radius:999px; content:""; display:block;` +
      `height:3px; margin:3px auto 0; width:32px;}` +
      `.cheese-mv-badge-chat-row { border:1px solid transparent; border-radius:8px; flex:none; line-height:1.45;` +
      `overflow-wrap:anywhere; padding:4px 7px;}` +
      `.cheese-mv-badge-chat-row.is-message-bg-hidden:not(.is-special) { background:transparent !important;}` +
      // 블록보기(배지 모아 챗 기본): 첫 줄 닉네임(왼쪽)·시간(오른쪽), 둘째 줄 채팅. 카드 여백 8px.
      `.cheese-mv-badge-chat-list.is-block .cheese-mv-badge-chat-row:not(.is-special) { padding:8px;}` +
      `.cheese-mv-badge-chat-list.is-block .cheese-mv-badge-chat-row:not(.is-special) .cheese-mv-badge-chat-inline {` +
      `align-items:center; display:grid; gap:6px; grid-template-columns:minmax(0,1fr) auto;}` +
      `.cheese-mv-badge-chat-list.is-block .cheese-mv-badge-chat-row:not(.is-special) .cheese-mv-badge-chat-identity {` +
      `grid-column:1; grid-row:1; min-width:0;}` +
      `.cheese-mv-badge-chat-list.is-block .cheese-mv-badge-chat-row:not(.is-special) .cheese-mv-badge-chat-time {` +
      `grid-column:2; grid-row:1;}` +
      `.cheese-mv-badge-chat-list.is-block .cheese-mv-badge-chat-row:not(.is-special) .cheese-mv-badge-chat-message {` +
      `grid-column:1 / -1; grid-row:2; white-space:pre-wrap; word-break:break-word;}` +
      `.cheese-mv-badge-chat-row.is-message-border-hidden { border-color:transparent !important;}` +
      `.cheese-mv-badge-chat-row.is-badge-streamer:not(.is-special) { background:linear-gradient(90deg,rgba(255,105,125,.2),rgba(255,105,125,.06));` +
      `border-color:rgba(255,105,125,.58);}` +
      `.cheese-mv-badge-chat-row.is-badge-manager:not(.is-special) { background:linear-gradient(90deg,rgba(94,157,255,.18),rgba(94,157,255,.05));` +
      `border-color:rgba(94,157,255,.55);}` +
      `.cheese-mv-badge-chat-row.is-badge-operator:not(.is-special) { background:linear-gradient(90deg,rgba(0,199,155,.2),rgba(0,199,155,.06));` +
      `border-color:rgba(0,199,155,.58);}` +
      `.cheese-mv-badge-chat-row.is-badge-partner:not(.is-special) { background:linear-gradient(90deg,rgba(34,197,94,.2),rgba(34,197,94,.06));` +
      `border-color:rgba(34,197,94,.58);}` +
      `.cheese-mv-badge-chat-row.is-badge-partner:not(.is-special) strong { color:#4ade80;}` +
      `html[data-theme="light"] .cheese-mv-badge-chat-popover { background:rgba(255,255,255,.98); border-color:rgba(186,197,220,.56); color:#202224;}` +
      `html[data-theme="light"] .cheese-mv-badge-chat-popover-head { border-color:rgba(186,197,220,.56);}` +
      `html[data-theme="light"] .cheese-mv-badge-chat-close { color:#626b78;}` +
      `html[data-theme="light"] .cheese-mv-badge-chat-row.is-badge-streamer:not(.is-special) {` +
      `background:linear-gradient(90deg,rgba(255,166,84,.14),rgba(255,166,84,.035)); border-color:rgba(255,166,84,.44);}` +
      `html[data-theme="light"] .cheese-mv-badge-chat-row.is-badge-partner:not(.is-special) strong { color:#15803d;}` +
      // 다시보기 머리줄: 제목이 왼쪽에 있어 버튼 묶음 맨 앞에 붙인다(띄우지 않는다).
      `.cheese-mv-badge-chat-anchor.is-inline { position:static; transform:none; margin-right:4px; flex:0 1 auto; min-width:0;}` +
      `.cheese-mv-badge-chat-anchor.is-inline .cheese-mv-badge-chat-trigger { height:28px;}` +
      `.cheese-mv-badge-chat-vod-head > h2 { flex-shrink:0 !important; white-space:nowrap !important;}` +
      `.cheese-mv-badge-chat-vod-head > [class*="_buttons_"] { flex-shrink:1; min-width:0;}` +
      `.cheese-mv-badge-chat-name { display:block;}` +
      badgeDockCss("cheese-mv-badge-chat") +
      badgeItemCss("cheese-mv-badge-chat") +
      // 라이브·다시보기 본 페이지 라이트 테마(치지직은 다크에서만 html.theme_dark 를 붙인다).
      `${BADGE_LIGHT_HTML} .cheese-mv-badge-chat-popover { background:#fff; border-color:rgba(186,197,220,.56); color:#202224;` +
      `box-shadow:0 18px 30px rgba(0,0,0,.14);}` +
      `${BADGE_LIGHT_HTML} .cheese-mv-badge-chat-popover-head { border-color:rgba(186,197,220,.56);}` +
      `${BADGE_LIGHT_HTML} .cheese-mv-badge-chat-empty { color:#6d6e70;}` +
      // 모아보기 전용 창: 치지직 채팅은 그대로 받되 가리고, 모아보기만 창 가득.
      `html.cheese-badge-window body > :not(.cheese-mv-badge-chat-popover) { visibility:hidden !important;}` +
      `html.cheese-badge-window .cheese-mv-badge-chat-popover { border:0 !important; border-radius:0 !important;` +
      `height:100vh !important; inset:0 !important; max-height:none !important; visibility:visible !important;` +
      `width:100vw !important; animation:none !important; transform:none !important;}` +
      `html.cheese-badge-window .cheese-mv-badge-chat-resize { display:none !important;}`;
    (document.head || document.documentElement).appendChild(style);

    // 바닥 근처를 보던 중이거나 막 연 경우만 바닥에 붙인다. 위로 올려 읽는 중에는
    // 새 채팅이 와도 위치를 빼앗지 않는다(원본의 scrollListToBottom 과 같은 기준).
    // 다시보기: 이 채팅이 지금 재생 위치보다 뒤인가(되감아서 아직 다시 지나지 않음).
    let renderedAheadCount = 0;
    let lastVodTime = null; // 다시보기 재생 위치(timeupdate·seeking 으로 갱신)
    function isVodAhead(message, now) {
      return IS_VOD && now !== null && Number.isFinite(message.playTime) && message.playTime > now + 1;
    }
    let nowDividerNode = null;
    function nowDividerEl() {
      if (!nowDividerNode) {
        nowDividerNode = document.createElement("div");
        nowDividerNode.className = "cheese-mv-badge-chat-now-divider";
        nowDividerNode.textContent = "지금 위치";
        nowDividerNode.setAttribute("role", "separator");
      }
      return nowDividerNode;
    }
    let pastHeadNode = null;
    function pastHeadEl() {
      if (!pastHeadNode) {
        pastHeadNode = document.createElement("button");
        pastHeadNode.type = "button";
        pastHeadNode.className = "cheese-mv-badge-chat-past-head";
        pastHeadNode.innerHTML =
          '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>' +
          "<span></span><small>이 채널 다시보기에서 모은 것</small>";
        pastHeadNode.addEventListener("click", (event) => {
          event.stopPropagation();
          pastExpanded = !pastExpanded;
          renderPopoverMessages();
        });
      }
      return pastHeadNode;
    }
    const pastTitleNodes = new Map();
    function pastTitleEl(group) {
      let node = pastTitleNodes.get(group.videoNo);
      if (!node) {
        node = document.createElement("div");
        node.className = "cheese-mv-badge-chat-past-title";
        pastTitleNodes.set(group.videoNo, node);
      }
      node.textContent = group.title || `다시보기 ${group.videoNo}`;
      node.title = node.textContent;
      return node;
    }
    // 날짜 구분선(범위·날짜·덧붙임 글자별로 다시 쓴다).
    const dateDividerNodes = new Map();
    function dateDividerFor(ms, suffix = "", scope = "") {
      const key = `${scope}|${dayKeyOf(ms)}|${suffix}`;
      let node = dateDividerNodes.get(key);
      if (!node) {
        node = createDateDivider(document, "cheese-mv-badge-chat", ms);
        if (suffix) node.querySelector("span").textContent += ` · ${suffix}`;
        dateDividerNodes.set(key, node);
      }
      return node;
    }
    function dateOfYmd(ymd) {
      const m = String(ymd || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
      return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12).getTime() : NaN;
    }
    // 모아보기 카드 다시 쓰기: 메시지 → { key(내용·설정), el }. 메시지가 버려지면 같이 사라진다.
    const badgeItemCache = new WeakMap();
    // 줄 여러 개를 한꺼번에 처리하는 동안 화면 갱신(알림 버튼·목록·강조)을 미뤘다가 끝에 한 번만 한다.
    // ⚠ 예전에는 배지 채팅 하나마다 목록을 다시 맞추고 높이·버튼 폭을 다시 쟀다. 다른 탭에서 돌아와 밀린 줄이
    //   한꺼번에 그려지면 그 수만큼 강제 레이아웃이 일어나 화면이 멈췄다(실측: 다시보기 첫 복귀 183~333ms).
    let uiBatch = null;
    function batchUi(work) {
      if (uiBatch) return work();
      const batch = (uiBatch = { count: false, list: false, pin: false, attention: false });
      try {
        return work();
      } finally {
        uiBatch = null;
        if (batch.count) updatePopoverCount();
        if (batch.list) renderPopoverMessages(batch.pin);
        if (batch.attention) triggerAttention();
      }
    }

    // 사람이 위로 올리기 시작한 직후에는 맨 아래로 당기지 않는다(맨 아래 24px 안이라도 새 채팅이 스크롤을 끊었다).
    let scrollUpUntil = 0;
    function noteScrollUp(event) {
      if (event.type !== "wheel" || event.deltaY < 0) scrollUpUntil = Date.now() + 400;
    }

    function renderPopoverMessages(pinToBottom = false) {
      if (!popoverList) return;
      if (uiBatch) {
        uiBatch.list = true;
        uiBatch.pin ||= pinToBottom;
        return;
      }
      const nearBottom =
        Date.now() >= scrollUpUntil &&
        popoverList.scrollHeight -
          popoverList.scrollTop -
          popoverList.clientHeight <
        24;
      // ⚠ 예전에는 새 배지 채팅이 올 때마다 카드 150개를 모두 새로 만들었다(가짜 채팅창 초당 20줄·배지 10%
      //   부하에서 이 함수만 3분에 2.1초). 내용·설정이 같은 카드는 다시 쓰고, DOM 은 빠진 것 빼기·새 것 넣기만 한다.
      const settingsKey = [
        badgeSettings.displayStyle, badgeSettings.hidePopupTime, badgeSettings.roleBadgesOnly,
        badgeSettings.hidePopupBackground, badgeSettings.hidePopupBorder,
      ].join("|");
      const desired = [];
      const cardFor = (message) => {
        const key = `${settingsKey}\u001e${capturedMessageSignature(message)}\u001e${capturedMessageMetadataKey(message)}`;
        const cached = badgeItemCache.get(message);
        if (cached?.key === key) return cached.el;
        const el = createBadgeItem(document, "cheese-mv-badge-chat", message, {
          displayStyle: badgeSettings.displayStyle,
          showTime: !badgeSettings.hidePopupTime,
          roleBadgesOnly: badgeSettings.roleBadgesOnly,
          hideBackground: badgeSettings.hidePopupBackground,
          hideBorder: badgeSettings.hidePopupBorder,
          onExclude: excludeSender,
        });
        badgeItemCache.set(message, { key, el });
        return el;
      };
      // 라이브: 같은 탭에서 이 채널 다시보기를 보며 모은 것('지난 방송'). 이번 방송과 섞지 않고 맨 위에 접어 둔다.
      const pastShown = pastGroups
        .map((group) => ({ ...group, items: group.items.filter((message) => !senderFilter.excludes(message)) }))
        .filter((group) => group.items.length);
      if (pastShown.length) {
        const total = pastShown.reduce((sum, group) => sum + group.items.length, 0);
        const head = pastHeadEl();
        head.setAttribute("aria-expanded", String(pastExpanded));
        head.querySelector("span").textContent = `지난 방송 ${total}개`;
        desired.push(head);
        if (pastExpanded) {
          // 방송 날짜가 바뀌는 곳에 날짜 구분선, 그 아래 영상 제목.
          let pastDay = "";
          for (const group of pastShown) {
            const ms = dateOfYmd(group.openDate);
            if (Number.isFinite(ms) && dayKeyOf(ms) !== pastDay) {
              desired.push(dateDividerFor(ms, "", "past"));
              pastDay = dayKeyOf(ms);
            }
            desired.push(pastTitleEl(group));
            for (const message of group.items) {
              const el = cardFor(message);
              el.classList.add("cheese-mv-badge-chat-item-past");
              desired.push(el);
            }
          }
        }
      }
      // 다시보기: 지금 재생 위치보다 뒤 카드는 흐리게, 그 앞에 '지금 위치' 선.
      const vodNow = IS_VOD ? (lastVodTime ?? videoTime()) : null;
      let aheadCount = 0;
      // 날짜 구분선.
      // - 라이브: 첫 카드 위에 늘 그 날짜, 그 뒤 모은 날짜가 바뀌는 곳에(자정).
      //   모은 시각이 없는 채팅(전용 창으로 넘겨받은 것)은 날짜를 바꾸지 않는다.
      // - 다시보기: 모은 날이 아니라 그 방송 날짜 하나를 맨 위에(화면에서 읽은 날짜, 못 읽으면 없음).
      if (IS_VOD) {
        ensureVodInfo();
        const ms = dateOfYmd(vodInfo?.openDate);
        if (roleMessages.length && Number.isFinite(ms)) desired.push(dateDividerFor(ms));
      }
      let lastDay = "";
      roleMessages.forEach((message, index) => {
        if (!IS_VOD) {
          const known = Number.isFinite(message.capturedAt);
          const ms = known ? message.capturedAt : Date.now();
          if (index === 0) {
            desired.push(dateDividerFor(ms));
            lastDay = dayKeyOf(ms);
          } else if (known && dayKeyOf(ms) !== lastDay) {
            desired.push(dateDividerFor(ms));
            lastDay = dayKeyOf(ms);
          }
        }
        const ahead = isVodAhead(message, vodNow);
        if (ahead && !aheadCount) desired.push(nowDividerEl());
        if (ahead) aheadCount += 1;
        const el = cardFor(message);
        el.classList.toggle("cheese-mv-badge-chat-item-ahead", ahead);
        desired.push(el);
      });
      renderedAheadCount = aheadCount;
      const nowDivider = aheadCount ? nowDividerEl() : null;
      const dividerWasVisible = nowDivider?.isConnected && (() => {
        const r = nowDivider.getBoundingClientRect();
        const l = popoverList.getBoundingClientRect();
        return r.bottom > l.top && r.top < l.bottom;
      })();
      const keep = new Set(desired);
      for (const child of Array.from(popoverList.children)) {
        if (!keep.has(child)) child.remove();
      }
      let cursor = popoverList.firstChild;
      for (const node of desired) {
        if (node === cursor) {
          cursor = cursor.nextSibling;
          continue;
        }
        popoverList.insertBefore(node, cursor);
      }
      syncEmptyState();
      // 다시보기에서 앞으로 올 카드가 있으면 '지금 위치' 선이 아래쪽에 보이게 둔다(따라 보던 중일 때).
      if (nowDivider && (pinToBottom || nearBottom || dividerWasVisible)) {
        const r = nowDivider.getBoundingClientRect();
        const l = popoverList.getBoundingClientRect();
        popoverList.scrollTop += r.bottom - l.bottom + 4;
      } else if (pinToBottom || nearBottom) {
        popoverList.scrollTop = popoverList.scrollHeight;
        // 펼침 애니메이션·배지 이미지로 높이가 늦게 정해지는 경우를 한 번 더 맞춘다.
        win.requestAnimationFrame(() => {
          if (popoverList && Date.now() >= scrollUpUntil) popoverList.scrollTop = popoverList.scrollHeight;
        });
      }
      // 올려 읽는 중이면 스크롤 값을 쓰지 않는다. 위쪽 카드가 빠져도 브라우저(scroll anchoring)가 읽던 자리를 지킨다.
      // ⚠ 예전에는 앞 스크롤 값으로 되돌려, 목록이 150개로 차면 새 채팅마다 읽던 자리가 카드 높이만큼 튀었다
      //   (실측: 25초에 77번, 2,935px).
    }

    // 뺄 사람에 해당하는 채팅을 모은 목록에서 지운다. 지운 채팅을 돌려준다(되돌리기용).
    function pruneExcludedMessages() {
      const removed = roleMessages.filter((message) => senderFilter.excludes(message));
      if (!removed.length) return removed;
      roleMessages = roleMessages.filter((message) => !removed.includes(message));
      scheduleSessionCache();
      updatePopoverCount();
      if (popoverList) renderPopoverMessages();
      return removed;
    }

    // 카드의 '이 사람 빼기': 뺄 목록에 넣어 저장하고(다른 탭·멀티뷰도 같은 목록), 잠깐 되돌리기를 띄운다.
    let undoBar = null;
    let undoTimer = 0;
    function hideUndo() {
      win.clearTimeout(undoTimer);
      undoTimer = 0;
      undoBar?.remove();
      undoBar = null;
    }
    function excludeSender(message) {
      const name = excludedUserKey(message?.nickname).slice(0, 40);
      if (!name || isTransparentSender(message)) return;
      const before = senderFilter.users;
      const key = name;
      if (before.includes(key)) return;
      const next = normalizeExcludedUsers([...before, name]);
      senderFilter.apply({ [BADGE_EXCLUDED_USERS_KEY]: next });
      const removed = pruneExcludedMessages();
      try {
        storage?.local?.set({ [BADGE_EXCLUDED_USERS_KEY]: next })?.catch?.(() => {});
      } catch {}
      if (!popover) return;
      hideUndo();
      undoBar = document.createElement("div");
      undoBar.className = "cheese-mv-badge-chat-undo";
      undoBar.setAttribute("role", "status");
      const label = document.createElement("span");
      label.textContent = `${name} 님을 모아보기에서 뺐습니다`;
      const undo = document.createElement("button");
      undo.type = "button";
      undo.textContent = "되돌리기";
      undo.addEventListener("click", (event) => {
        event.stopPropagation();
        hideUndo();
        const restored = senderFilter.users.filter((user) => user !== key);
        senderFilter.apply({ [BADGE_EXCLUDED_USERS_KEY]: restored });
        roleMessages = [...roleMessages, ...removed].sort((a, b) => a.sequence - b.sequence);
        scheduleSessionCache();
        updatePopoverCount();
        renderPopoverMessages();
        try {
          storage?.local?.set({ [BADGE_EXCLUDED_USERS_KEY]: restored })?.catch?.(() => {});
        } catch {}
      });
      undoBar.append(label, undo);
      popover.append(undoBar);
      undoTimer = win.setTimeout(hideUndo, 6000);
    }

    // 비어 있으면 목록 칸을 접어 '배지 채팅 없음'이 팝업 가운데에 오게 한다(예전에는 목록 칸이 아래 절반을
    // 차지해 문구가 위로 치우쳤다). 설정에서 문구를 숨길 수 있다.
    function syncEmptyState() {
      if (!popoverList) return;
      const empty = roleMessages.length === 0 && !pastGroups.length;
      popoverList.hidden = empty;
      if (popoverEmpty) {
        popoverEmpty.hidden = !empty;
        popoverEmpty.textContent = badgeSettings.hideEmptyText ? "" : "배지 채팅 없음";
      }
    }

    function updatePopoverCount() {
      if (!pill) return;
      if (uiBatch) {
        uiBatch.count = true;
        return;
      }
      pill.render({
        actors: collectPillActors(
          roleMessages.filter((message) => message.sequence > lastSeenSequence),
        ),
        compact: badgeSettings.compactPill || pillCompactForced,
        glow: badgeSettings.pillGlowEnabled,
        panel: dock?.isDocked() ? (dock.isExpanded() ? "open" : "closed") : "",
        total: roleMessages.length,
      });
      updatePopoverSettings();
    }

    function positionPopover() {
      if (!popoverOpen || !popoverTrigger || !popover || WINDOW_MODE) return;
      // 알림 버튼을 꺼 두었으면(토스트로 연 경우) 채팅창 머리줄 아래에 띄운다.
      const triggerRect = popoverTrigger.getBoundingClientRect();
      const anchorRect = triggerRect.width
        ? triggerRect
        : popoverHeadingParent?.getBoundingClientRect() || triggerRect;
      const asideRect = aside?.getBoundingClientRect();
      const margin = 8;
      // 채팅창 폭 안에 둔다. 채팅창이 화면 왼쪽 끝에 붙어 있으면(왼쪽 배치) 예전에는 왼쪽 여백 8px 만큼
      // 오른쪽으로 밀려 채팅창 밖으로 나갔다.
      const columnLeft = Math.max(margin, asideRect?.left ?? margin);
      const columnRight = Math.min(
        win.innerWidth - margin,
        asideRect ? asideRect.right : win.innerWidth - margin,
      );
      const width = Math.max(0, columnRight - columnLeft);
      popover.style.width = `${width}px`;
      const maxHeight = Math.max(
        120,
        Math.min(720, win.innerHeight - margin * 2),
      );
      popoverHeight = Math.min(popoverHeight, maxHeight);
      popover.style.height = `${popoverHeight}px`;
      if (popoverResize)
        popoverResize.setAttribute(
          "aria-valuenow",
          String(Math.round(popoverHeight)),
        );
      // ⚠ 펼침 애니메이션 중에는 scaleY 가 걸려 getBoundingClientRect 높이가 줄어든다.
      //   변형이 없는 레이아웃 크기로 자리를 잡는다.
      const panelRect = {
        width: popover.offsetWidth,
        height: popover.offsetHeight,
      };
      const maxLeft = Math.max(
        margin,
        win.innerWidth - panelRect.width - margin,
      );
      const left = Math.min(maxLeft, columnLeft);
      let top = anchorRect.bottom + 6;
      const above = top + panelRect.height > win.innerHeight - margin;
      if (above) top = anchorRect.top - panelRect.height - 6;
      top = Math.min(
        Math.max(margin, win.innerHeight - panelRect.height - margin),
        Math.max(margin, top),
      );
      popover.classList.toggle("is-above", above);
      popover.style.left = `${left}px`;
      popover.style.top = `${top}px`;
    }

    function closePopover(force = false) {
      if (WINDOW_MODE && !force) return;
      if (
        !force &&
        badgeSettings.keepPopupOpen &&
        !badgeSettings.hidePillButton
      )
        return;
      const wasOpen = popoverOpen;
      popoverOpen = false;
      if (popover) popoverMotion?.close(force || !wasOpen);
      popoverTrigger?.setAttribute("aria-expanded", "false");
      document.removeEventListener("pointerdown", handleOutsidePointer, true);
      document.removeEventListener("keydown", handlePopoverKeydown, true);
      document.removeEventListener("scroll", positionPopover, true);
      win.removeEventListener("resize", positionPopover);
      dismissListenersAttached = false;
      hideRevealedNames();
    }

    function handleOutsidePointer(event) {
      if (badgeSettings.keepPopupOpen || WINDOW_MODE) return;
      if (
        !popoverAnchor?.contains(event.target) &&
        !popover?.contains(event.target)
      )
        closePopover();
    }

    function handlePopoverKeydown(event) {
      if (badgeSettings.keepPopupOpen || WINDOW_MODE) return;
      if (event.key === "Escape") {
        closePopover();
        popoverTrigger?.focus();
      }
    }

    // 팝업(떠 있는 모양)을 끝내고 패널이 그 요소를 넘겨받는다. 애니메이션 타이머가 패널을 숨기지 않게 멈춘다.
    function leavePopoverMode() {
      popoverOpen = false;
      popoverMotion?.dispose();
      popover?.classList.remove("is-opening", "is-closing", "is-above");
      popoverTrigger?.setAttribute("aria-expanded", "false");
      document.removeEventListener("pointerdown", handleOutsidePointer, true);
      document.removeEventListener("keydown", handlePopoverKeydown, true);
      document.removeEventListener("scroll", positionPopover, true);
      win.removeEventListener("resize", positionPopover);
      dismissListenersAttached = false;
    }

    function handleDockChange() {
      if (!dock) return;
      dockState = dock.state;
      if (dock.isDocked()) {
        if (popoverOpen) leavePopoverMode();
        popoverTrigger?.setAttribute("aria-expanded", String(dock.isExpanded()));
        if (dock.isExpanded()) {
          pill?.clearAttention();
          toast?.hide();
          lastSeenSequence = nextMessageSequence;
          renderPopoverMessages(true);
        }
      } else if (!popoverOpen) {
        popoverTrigger?.setAttribute("aria-expanded", "false");
      }
      hideRevealedNames(); // 패널을 접거나 풀었다(보고 있으면 그대로)
      updatePopoverCount(); // 알림 버튼: 펼침 '모아보기 N ▴' / 접힘 새 채팅 ▾ / 팝업
      if (popoverClose) {
        const label = dock.isDocked() ? "팝업으로 보기(패널 고정 풀기)" : "배지 채팅 팝오버 닫기";
        popoverClose.setAttribute("aria-label", label);
        popoverClose.title = dock.isDocked() ? "팝업으로 보기" : ""; // ×가 패널을 닫는 게 아니라 팝업으로 되돌린다는 것을 말풍선에 드러낸다
      }
      updatePopoverSettings();
      dockTools?.sync();
    }

    function openPopover({ fromToast = false } = {}) {
      if (!popover || !popoverTrigger || (badgeSettings.hidePillButton && !fromToast)) return;
      // ⚠ 패널로 쓸 수 있는지(채팅 세로 줄 420px 이상)는 불러올 때·찾아 둔 세로 줄 크기가 바뀔 때·고정해 둔 동안만
      //   다시 잰다. 처음 잴 때 채팅 목록을 못 찾았거나 치지직이 세로 줄을 다시 그리면 고정하지 않은 동안 '쓸 수 없음'으로
      //   굳어 '패널로 고정' 단추가 숨었다(실측: 세로 줄 898px 인데 단추 숨김). 열 때 다시 잰다.
      dock?.refresh();
      if (dock?.isDocked()) {
        dock.expand();
        return;
      }
      pill?.clearAttention();
      popoverOpen = true;
      lastSeenSequence = nextMessageSequence;
      updatePopoverCount();
      popoverMotion.open();
      popoverTrigger.setAttribute("aria-expanded", "true");
      positionPopover();
      renderPopoverMessages(true);
      if (!dismissListenersAttached) {
        document.addEventListener("pointerdown", handleOutsidePointer, true);
        document.addEventListener("keydown", handlePopoverKeydown, true);
        document.addEventListener("scroll", positionPopover, true);
        win.addEventListener("resize", positionPopover);
        dismissListenersAttached = true;
      }
    }

    function removePopover() {
      hideUndo();
      dockTools?.dispose();
      dockTools = null;
      headFitter?.dispose();
      headFitter = null;
      headTooltip?.dispose();
      pillTooltip?.dispose();
      pillTooltip = null;
      listTopFab?.dispose();
      listTopFab = null;
      headTooltip = null;
      dock?.dispose();
      dock = null;
      toast?.dispose();
      toast = null;
      closePopover(true);
      pill?.dispose();
      popoverMotion?.dispose();
      pill = null;
      popoverMotion = null;
      headingResizeObserver?.disconnect();
      headingResizeObserver = null;
      foldObserver?.disconnect();
      foldObserver = null;
      popoverHeadingParent?.classList.remove("cheese-mv-badge-chat-heading", "cheese-mv-badge-chat-vod-head");
      popoverAnchor?.remove();
      popover?.remove();
      popoverAnchor = null;
      popoverTrigger = null;
      popoverHeading = null;
      popoverHeadingParent = null;
      popoverBadges = null;
      popoverLabel = null;
      popoverCount = null;
      popoverCompactIcon = null;
      popoverClose = null;
      popover = null;
      popoverList = null;
      popoverEmpty = null;
      popoverResize = null;
    }

    // 알림 버튼이 들어갈 자리. 라이브는 가운데 제목('채팅') 글자 왼쪽까지, 다시보기는 머리줄에서 제목·다른
    // 버튼을 뺀 나머지다. 닉네임·'새 채팅 없음'이 다 들어가지 않으면 글자를 자르지 않고 간단히 표시(아이콘·개수)로
    // 바꾼다. 다시 넓어지면(필요한 폭이 생기면) 되돌린다.
    let pillCompactForced = false;
    let pillNeedWidth = 0;
    let fittingPill = false;
    // 채팅창 폭은 창 크기와 따로 바뀐다(채팅창 넓이 조절·접기). 머리줄 크기가 바뀌면 다시 맞춘다.
    let headingResizeObserver = null;
    let headingResizeFrame = 0;
    let foldObserver = null; // 채팅 접기 버튼이 늦게 생기거나 바뀌면 알림 버튼 자리를 다시 잡는다
    function pillRoom() {
      if (popoverAnchor.classList.contains("is-inline")) {
        const group = popoverAnchor.parentElement;
        const head = popoverHeadingParent.getBoundingClientRect();
        const title = popoverHeading.getBoundingClientRect();
        const others = [...group.children].filter((node) => node !== popoverAnchor)
          .reduce((sum, node) => sum + node.getBoundingClientRect().width, 0);
        const gap = Number.parseFloat(win.getComputedStyle(group).columnGap) || 0;
        const pad = Number.parseFloat(win.getComputedStyle(popoverHeadingParent).paddingRight) || 0;
        return head.right - pad - title.right - 12 - others - gap * Math.max(0, group.children.length - 1) - 4;
      }
      const range = document.createRange();
      range.selectNodeContents(popoverHeading);
      const text = range.getBoundingClientRect();
      if (!text.width) return Infinity;
      return text.left - popoverAnchor.getBoundingClientRect().left - 6;
    }
    // 닉네임은 이만큼(약 세 글자) 보이는 동안은 말줄임(…)으로 버티고, 그보다 좁아지면 간단히 표시로 바꾼다.
    const PILL_NAME_MIN_PX = 30;
    // 다시보기: 알림 버튼 자리가 모자라면(기본 폭 353px 에서 109px — 제목 '라이브 채팅 다시보기' 131px) 먼저 치지직 제목을
    // '채팅 다시보기'로 줄여 자리를 만든다. 그래도 모자라면 닉네임 말줄임 → 간단히 표시. 넉넉해지면 원래 제목으로.
    // ⚠ 예전에는 기본 폭에서도 새 채팅이 오면 곧장 간단히 표시가 됐다.
    const VOD_TITLE_FULL = "라이브 채팅 다시보기";
    const VOD_TITLE_SHORT = "채팅 다시보기";
    let vodTitleSaved = 0; // 줄여서 얻은 폭(px)
    function vodTitleNode() {
      if (!IS_VOD || !popoverHeading) return null;
      for (const node of popoverHeading.childNodes) {
        if (node.nodeType === 3 && /채팅 다시보기/.test(node.nodeValue)) return node;
      }
      return null;
    }
    function setVodTitleShort(short) {
      const node = vodTitleNode();
      if (!node) return false;
      const now = node.nodeValue.trim();
      if (short && now === VOD_TITLE_FULL) {
        const before = popoverHeading.getBoundingClientRect().width;
        node.nodeValue = VOD_TITLE_SHORT;
        vodTitleSaved = Math.max(0, before - popoverHeading.getBoundingClientRect().width);
        popoverHeading.setAttribute("title", VOD_TITLE_FULL);
        return true;
      }
      if (!short && now === VOD_TITLE_SHORT) {
        node.nodeValue = VOD_TITLE_FULL;
        vodTitleSaved = 0;
        popoverHeading.removeAttribute("title");
        return true;
      }
      return false;
    }
    // 라이브 본 페이지 머리줄 왼쪽에는 채팅 접기 버튼(_fold_)이 떠 있다. 그 아이콘 오른쪽에 둔다(없으면 CSS 기본 자리).
    // 버튼 칸(0~44px)은 아이콘(오른쪽 끝 36px)보다 넓어서, 칸 끝에 붙이면 닉네임 자리가 그만큼 줄었다.
    // 자리가 바뀌었으면 true.
    function placePillBesideFold() {
      if (!popoverAnchor || !popoverHeadingParent) return false;
      const fold = popoverHeadingParent.querySelector(':scope > [class*="_fold_"]');
      const foldRect = fold?.getBoundingClientRect();
      let left = "";
      if (foldRect?.width) {
        const headRect = popoverHeadingParent.getBoundingClientRect();
        const iconRect = fold.querySelector("svg, img")?.getBoundingClientRect();
        const edge = iconRect?.width ? iconRect.right + 4 : foldRect.right + 2;
        left = `${Math.round(Math.min(edge, foldRect.right + 2) - headRect.left)}px`;
      }
      if (popoverAnchor.style.left === left) return false;
      popoverAnchor.style.left = left;
      return true;
    }
    function fitPillToHeading() {
      if (!popoverTrigger || !popoverHeading || !popoverAnchor || fittingPill) return;
      fittingPill = true;
      let again = false;
      try {
        const room = Math.floor(pillRoom());
        if (!Number.isFinite(room)) return;
        popoverTrigger.style.maxWidth = `${Math.max(32, room)}px`;
        if (pillCompactForced) {
          if (room >= pillNeedWidth) {
            pillCompactForced = false;
            updatePopoverCount();
          } else if (!badgeSettings.compactPill && setVodTitleShort(true)) {
            again = true; // 제목을 줄여 넓어진 자리로 다시 잰다
          }
          return;
        }
        const label = popoverLabel;
        const name = label?.querySelector(".cheese-mv-badge-chat-name");
        const cut = (node) => node && node.scrollWidth > node.clientWidth + 1;
        // 닉네임은 말줄임으로 조금 줄여도 되지만, '새 채팅 없음'은 잘리면 뜻이 안 보여 바로 간단히 표시로 간다.
        const empty = popoverTrigger.classList.contains("is-empty");
        const nameKeep = name ? (empty ? name.scrollWidth : Math.min(name.scrollWidth, PILL_NAME_MIN_PX)) : 0;
        const squeezed = name ? name.clientWidth + 1 < nameKeep : cut(label);
        // 다시보기: 닉네임이 조금이라도 잘리면 먼저 제목을 줄인다. 넉넉하면 원래 제목으로.
        if (!badgeSettings.compactPill && (room < 56 || squeezed || cut(name)) && setVodTitleShort(true)) {
          again = true;
          return;
        }
        if (vodTitleSaved && !cut(name) && room - vodTitleSaved >= popoverTrigger.getBoundingClientRect().width + 2 &&
            setVodTitleShort(false)) {
          again = true;
          return;
        }
        if (!badgeSettings.compactPill && (room < 56 || squeezed)) {
          const labelNeed = name ? label.clientWidth - name.clientWidth + nameKeep : label.scrollWidth;
          pillNeedWidth = Math.ceil(popoverTrigger.getBoundingClientRect().width - label.clientWidth + labelNeed + 2);
          pillCompactForced = true;
          updatePopoverCount();
        }
      } catch {
        // 버튼이 막 떨어진 순간 등은 다음 그리기 때 맞춘다.
      } finally {
        fittingPill = false;
        // 제목을 줄이거나 되돌렸으면 바뀐 자리로 한 번 더 잰다(방향마다 한 번뿐이라 끝난다).
        if (again) fitPillToHeading();
      }
    }
    win.addEventListener("resize", fitPillToHeading);

    function ensurePopover() {
      // ⚠ 문서에서 떨어진 채팅창에는 만들지 않는다. 떨어진 채팅창 머리줄에 넣은 버튼은 '연결 안 됨'이라 다음 감시
      //   콜백이 지우고 다시 넣고, 그 넣기가 또 감시를 깨워 끝없이 돌았다(SPA 이동 때 탭 멈춤).
      if (!aside?.isConnected) return;
      if (popoverAnchor?.isConnected && popoverHeading?.isConnected) return;
      if (popoverAnchor || popover) removePopover();
      const column = findChatColumn(aside);
      const heading =
        column?.heading ||
        Array.from(aside.querySelectorAll("h2")).find(
          (node) => node.textContent.trim() === "채팅",
        );
      if (!heading?.parentElement || !document.body) return;
      const buttonGroup = PILL_PLACEMENT === "buttons"
        ? heading.parentElement.querySelector('[class*="_buttons_"]')
        : null;
      if (PILL_PLACEMENT === "buttons" && !buttonGroup) return;

      popoverAnchor = document.createElement("span");
      popoverAnchor.className = "cheese-mv-badge-chat-anchor";
      popoverTrigger = document.createElement("button");
      popoverTrigger.type = "button";
      popoverTrigger.className = "cheese-mv-badge-chat-trigger";
      popoverTrigger.setAttribute("aria-expanded", "false");
      popoverTrigger.setAttribute("aria-haspopup", "dialog");
      popoverTrigger.setAttribute("aria-label", "배지 채팅 모아보기");
      popoverBadges = document.createElement("span");
      popoverBadges.className = "cheese-mv-badge-chat-badges";
      popoverBadges.setAttribute("aria-hidden", "true");
      const triggerText = document.createElement("span");
      triggerText.className = "cheese-mv-badge-chat-label";
      triggerText.textContent = "배지 채팅";
      popoverLabel = triggerText;
      popoverCompactIcon = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "svg",
      );
      popoverCompactIcon.classList.add("cheese-mv-badge-chat-compact-icon");
      popoverCompactIcon.setAttribute("viewBox", "0 0 24 24");
      popoverCompactIcon.setAttribute("fill", "currentColor");
      popoverCompactIcon.setAttribute("aria-hidden", "true");
      const iconPath = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "path",
      );
      iconPath.setAttribute(
        "d",
        "M5.25 4.5h13.5A2.25 2.25 0 0 1 21 6.75v7.5a2.25 2.25 0 0 1-2.25 2.25H10l-4.4 3.3a.75.75 0 0 1-1.2-.6v-2.83a2.25 2.25 0 0 1-1.4-2.12v-7.5A2.25 2.25 0 0 1 5.25 4.5Z",
      );
      popoverCompactIcon.append(iconPath);
      popoverCount = document.createElement("span");
      popoverCount.className = "cheese-mv-badge-chat-count";
      popoverCount.hidden = true;
      popoverTrigger.append(
        popoverBadges,
        popoverCompactIcon,
        triggerText,
        popoverCount,
      );
      popoverAnchor.append(popoverTrigger);
      popoverHeading = heading;
      popoverHeadingParent = heading.parentElement;
      if (win.ResizeObserver) {
        headingResizeObserver = new win.ResizeObserver(() => {
          if (headingResizeFrame) return;
          headingResizeFrame = win.requestAnimationFrame(() => {
            headingResizeFrame = 0;
            fitPillToHeading();
          });
        });
        headingResizeObserver.observe(heading.parentElement);
      }
      // 알림 버튼 글꼴은 그 채팅창 제목(h2)과 같게 한다(치지직 글꼴을 그대로 쓴다).
      try {
        popoverTrigger.style.fontFamily = win.getComputedStyle(heading).fontFamily;
        const family = popoverTrigger.style.fontFamily;
        // 데이터로 만든 후원·구독 카드(feedCardCss)도 같은 글꼴을 쓴다. 팝업·패널·토스트가 서로 다른 자리에 있어 문서에 둔다.
        if (family) document.documentElement.style.setProperty(CARD_FONT_VAR, family);
      } catch {}
      if (buttonGroup) {
        popoverAnchor.classList.add("is-inline");
        // 다시보기 제목('라이브 채팅 다시보기')이 버튼에 밀려 여러 줄로 꺾이지 않게 한다(줄은 버튼이 양보).
        popoverHeadingParent.classList.add("cheese-mv-badge-chat-vod-head");
        buttonGroup.insertBefore(popoverAnchor, buttonGroup.firstChild);
        fitPillToHeading();
      } else {
        popoverHeadingParent.classList.add("cheese-mv-badge-chat-heading");
        popoverHeadingParent.insertBefore(popoverAnchor, heading);
        placePillBesideFold();
        fitPillToHeading();
        // ⚠ 새로 연 페이지에서는 접기 버튼이 알림 버튼보다 약 0.2초 늦게 생긴다. 한 번만 재면 알림 버튼이 접기 버튼을 덮었다.
        if (win.MutationObserver) {
          foldObserver = new win.MutationObserver(() => {
            if (placePillBesideFold()) fitPillToHeading();
          });
          foldObserver.observe(popoverHeadingParent, { childList: true });
        }
      }

      popover = document.createElement("section");
      popover.className = "cheese-mv-badge-chat-popover";
      popover.setAttribute("role", "dialog");
      popover.setAttribute("aria-label", "배지 채팅 모아보기");
      popover.hidden = true;
      popover.style.setProperty(
        "--mv-badge-chat-font-scale",
        String(popoverFontScalePercent / 100),
      );
      const header = document.createElement("header");
      header.className = "cheese-mv-badge-chat-popover-head";
      // 제목 대신 배지 모아 챗처럼 한줄·블록 보기와 별도 창 버튼을 둔다.
      viewModeToggle = createViewModeToggle({
        doc: document,
        classPrefix: "cheese-mv-badge-chat",
        value: badgeSettings.displayStyle,
        onChange: (mode) => {
          badgeSettings.displayStyle = mode;
          updatePopoverSettings();
          renderPopoverMessages();
          try {
            storage?.local?.set({ cheeseMultiviewBadgeChatDisplayStyle: mode })?.catch?.(() => {});
          } catch {}
        },
      });
      detachButton = document.createElement("button");
      detachButton.type = "button";
      detachButton.className = "cheese-mv-badge-chat-detach";
      detachButton.setAttribute("aria-label", "모아보기 별도 창으로 열기");
      detachButton.title = "별도 창으로 열기";
      detachButton.hidden = !ALLOW_DETACH || !detachChannelId();
      {
        const svgNs = "http://www.w3.org/2000/svg";
        const icon = document.createElementNS(svgNs, "svg");
        icon.setAttribute("viewBox", "0 0 24 24");
        icon.setAttribute("width", "15");
        icon.setAttribute("height", "15");
        icon.setAttribute("fill", "none");
        icon.setAttribute("stroke", "currentColor");
        icon.setAttribute("stroke-width", "2");
        icon.setAttribute("stroke-linecap", "round");
        icon.setAttribute("stroke-linejoin", "round");
        icon.setAttribute("aria-hidden", "true");
        const path = document.createElementNS(svgNs, "path");
        path.setAttribute("d", "M14 4h6v6M20 4l-8 8M18 13v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5");
        icon.append(path);
        detachButton.append(icon);
      }
      detachButton.addEventListener("click", (event) => {
        event.stopPropagation();
        openDetachedWindow();
      });
      fontScaleControls = createFontScaleControls({
        doc: document,
        classPrefix: "cheese-mv-badge-chat",
        initial: popoverFontScalePercent,
        onChange: (percent) => {
          popoverFontScalePercent = percent;
          popover?.style.setProperty(
            "--mv-badge-chat-font-scale",
            String(percent / 100),
          );
        },
        onPick: (percent) => {
          try {
            storage?.local?.set({ [BADGE_CHAT_FONT_SCALE_KEY]: percent })?.catch?.(() => {});
          } catch {}
        },
      });
      const closeButton = document.createElement("button");
      popoverClose = closeButton;
      closeButton.type = "button";
      closeButton.className = "cheese-mv-badge-chat-close";
      closeButton.setAttribute("aria-label", "배지 채팅 팝오버 닫기");
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("width", "16");
      svg.setAttribute("height", "16");
      svg.setAttribute("fill", "none");
      svg.setAttribute("stroke", "currentColor");
      svg.setAttribute("stroke-width", "2");
      svg.setAttribute("stroke-linecap", "round");
      svg.setAttribute("aria-hidden", "true");
      const path = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "path",
      );
      path.setAttribute("d", "m18 6-12 12M6 6l12 12");
      svg.append(path);
      closeButton.append(svg);
      header.append(viewModeToggle.element, fontScaleControls?.element, detachButton, closeButton);

      popoverEmpty = document.createElement("div");
      popoverEmpty.className = "cheese-mv-badge-chat-empty";
      popoverEmpty.textContent = badgeSettings.hideEmptyText ? "" : "배지 채팅 없음";
      popoverList = document.createElement("div");
      for (const type of ["wheel", "touchmove", "pointerdown"])
        popoverList.addEventListener(type, noteScrollUp, { passive: true });
      popoverList.className = "cheese-mv-badge-chat-list";
      // ⚠ role="log" 를 쓰지 않는다. 채팅 시간·작성 기기·하이라이트 등은 채팅 목록을 'aside [role=log]' 첫 번째로
      //   찾는데, 위쪽 패널로 붙으면 이 목록이 먼저 나와 치지직 채팅 대신 잡혔다(채팅 시간·기기 아이콘이 사라짐).
      popoverList.setAttribute("role", "feed");
      popoverList.setAttribute("aria-live", "off");
      popoverResize = document.createElement("div");
      popoverResize.className = "cheese-mv-badge-chat-resize";
      popoverResize.setAttribute("role", "separator");
      popoverResize.setAttribute("aria-orientation", "horizontal");
      popoverResize.setAttribute("aria-label", "배지 채팅 팝오버 높이 조절");
      popoverResize.setAttribute("aria-valuemin", "120");
      popoverResize.setAttribute("aria-valuemax", "720");
      popoverResize.setAttribute("aria-valuenow", String(popoverHeight));
      popoverResize.tabIndex = 0;
      popover.append(header, popoverEmpty, popoverList, popoverResize);
      document.body.append(popover);
      listTopFab = createListJumpFabs({ win, doc: document, list: popoverList, host: popover, classPrefix: "cheese-mv-badge-chat" });
      dock = WINDOW_MODE ? null : createBadgeDock({
        popover,
        resizeHandle: popoverResize,
        findLayout: () => findChatColumn(aside),
        classPrefix: "cheese-mv-badge-chat",
        storageKey: DOCK_STORAGE_KEY,
        storage: storage?.local,
        onStateChange: handleDockChange,
      });
      dockTools = dock ? createBadgeDockTools({
        doc: document,
        classPrefix: "cheese-mv-badge-chat",
        dock,
        onClose: () => leavePopoverMode(),
      }) : null;
      if (dockTools) header.insertBefore(dockTools.element, detachButton);
      headFitter = createHeadFitter({ win, head: header });
      headTooltip = createHeadTooltip({ win, doc: document, head: header, classPrefix: "cheese-mv-badge-chat" });
      toast = WINDOW_MODE ? null : createBadgeToast({
        doc: document,
        classPrefix: "cheese-mv-badge-chat",
        findAnchor: () => findChatColumn(aside),
        // 알림 버튼을 숨겨 두었으면 팝업 대신 패널(붙어 있으면)을 펼친다.
        // 알림 버튼을 꺼 두었어도 연다(패널이면 펼치고, 팝업이면 머리줄 아래에 띄운다).
        onOpen: () => (dock?.isDocked() ? dock.expand() : openPopover({ fromToast: true })),
        style: badgeSettings.toastStyle,
      });
      pill = createBadgePill({
        trigger: popoverTrigger,
        badges: popoverBadges,
        label: popoverLabel,
        count: popoverCount,
        classPrefix: "cheese-mv-badge-chat",
        onPaint: () => fitPillToHeading(),
      });
      // 패널로 붙어 있을 때 알림 버튼 말풍선(패널 머리줄 아이콘과 같은 모양). 팝업일 때는 기본 툴팁 그대로.
      pillTooltip = createHeadTooltip({
        win, doc: document, head: popoverAnchor, classPrefix: "cheese-mv-badge-chat", attrOnly: true, showExpanded: true,
      });
      popoverMotion = createPopoverMotion(popover);
      popoverTrigger.addEventListener("click", (event) => {
        event.stopPropagation();
        toast?.hide();
        if (dock?.isDocked()) {
          dock.toggleExpanded();
          return;
        }
        if (popoverOpen) {
          if (!badgeSettings.keepPopupOpen) closePopover();
          return;
        }
        openPopover();
      });
      closeButton.addEventListener("click", () => {
        if (WINDOW_MODE) {
          win.close();
          return;
        }
        if (dock?.isDocked()) dock.undock();
        else closePopover();
      });
      popoverResize.addEventListener("pointerdown", (event) => {
        if (event.button !== 0) return;
        resizeStart = {
          y: event.clientY,
          height: popoverHeight,
          top: Number.parseFloat(popover.style.top) || 8,
          pointerId: event.pointerId,
        };
        popoverResize.setPointerCapture(event.pointerId);
        event.preventDefault();
      });
      popoverResize.addEventListener("pointermove", (event) => {
        if (!resizeStart || resizeStart.pointerId !== event.pointerId) return;
        const maxHeight = Math.max(
          120,
          Math.min(720, win.innerHeight - resizeStart.top - 8),
        );
        popoverHeight = Math.max(
          120,
          Math.min(
            maxHeight,
            resizeStart.height + event.clientY - resizeStart.y,
          ),
        );
        popover.style.height = `${popoverHeight}px`;
        popoverResize.setAttribute(
          "aria-valuenow",
          String(Math.round(popoverHeight)),
        );
      });
      const stopResize = (event) => {
        if (resizeStart?.pointerId === event.pointerId) resizeStart = null;
      };
      popoverResize.addEventListener("pointerup", stopResize);
      popoverResize.addEventListener("pointercancel", stopResize);
      popoverResize.addEventListener("lostpointercapture", stopResize);
      popoverResize.addEventListener("keydown", (event) => {
        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
        event.preventDefault();
        const maxHeight = Math.max(120, Math.min(720, win.innerHeight - 16));
        const delta = event.key === "ArrowUp" ? 24 : -24;
        popoverHeight = Math.max(
          120,
          Math.min(maxHeight, popoverHeight + delta),
        );
        positionPopover();
      });
      updatePopoverCount();
      updatePopoverSettings();
      renderPopoverMessages();
      if (dockState) dock?.load(dockState);
      if (WINDOW_MODE) {
        document.documentElement.classList.add("cheese-badge-window");
        closeButton.setAttribute("aria-label", "모아보기 창 닫기");
        openPopover();
        return;
      }
      if (
        badgeSettings.keepPopupOpen &&
        !badgeSettings.hidePillButton &&
        roleMessages.length &&
        !dock?.isDocked()
      )
        openPopover();
    }

    // ── 모아보기 별도 창 ──
    // 치지직 채팅 팝업 주소(/live/<id>/chat)에 cheeseBadgeOnly=1 을 붙여 새 창으로 연다(배지 모아 챗의 moaOnly 와
    // 같은 방식). 그 창은 자기 채팅을 받아 모으고, 여기서 모은 것은 sessionStorage 로 넘긴다(같은 출처에서
    // window.open 으로 연 창은 여는 쪽 sessionStorage 를 복사해 받는다).
    const SEED_KEY_PREFIX = "cheeseBadgeChatSeed:";
    function detachChannelId() {
      return win.location.pathname.match(/^\/live\/([0-9a-f]{32})(?:\/chat)?\/?$/i)?.[1] || "";
    }
    let detachedWindow = null;
    function openDetachedWindow() {
      const channelId = detachChannelId();
      if (!channelId) return;
      if (detachedWindow && !detachedWindow.closed) {
        try {
          detachedWindow.focus();
          return;
        } catch {}
      }
      try {
        win.sessionStorage.setItem(
          SEED_KEY_PREFIX + channelId,
          JSON.stringify({ at: Date.now(), messages: roleMessages.slice(-150) }),
        );
      } catch {}
      const height = Math.max(480, Math.min(900, Math.round(win.screen?.availHeight || 720)));
      try {
        detachedWindow = win.open(
          `${win.location.origin}/live/${channelId}/chat?cheeseBadgeOnly=1`,
          `cheese-badge-chat-${channelId}`,
          `popup=yes,width=420,height=${height}`,
        );
        detachedWindow?.focus();
      } catch {
        detachedWindow = null;
      }
      if (detachedWindow && popoverOpen) closePopover(true);
    }
    // 전용 창: 여는 쪽이 넘긴 모은 채팅으로 시작한다(10분 넘은 것은 쓰지 않는다).
    function takeDetachSeed() {
      if (!WINDOW_MODE) return;
      const channelId = detachChannelId();
      try {
        const raw = win.sessionStorage.getItem(SEED_KEY_PREFIX + channelId);
        win.sessionStorage.removeItem(SEED_KEY_PREFIX + channelId);
        const seed = raw ? JSON.parse(raw) : null;
        if (!seed || Date.now() - Number(seed.at) > 10 * 60 * 1000) return;
        (Array.isArray(seed.messages) ? seed.messages : []).forEach((message) => {
          if (!message || typeof message !== "object") return;
          roleMessages.push({ ...normalizeCapturedMessage(message), role: message.role, roles: message.roles || [],
            sequence: ++nextMessageSequence, playTime: null, timeText: String(message.timeText || ""), ...liveIdentityOf(message) });
        });
        lastSeenSequence = nextMessageSequence;
      } catch {}
    }

    function appendRoleMessage(role, message, row, roles) {
      const normalizedRoles = [...new Set(roles)].filter((item) =>
        ROLE_SET.has(item),
      );
      // 배지 이미지와 시간 표시는 원본 행 뒤에 비동기로 붙을 수 있어 같은 행을 보강한다.
      const signature = capturedMessageSignature(message);
      const rowMessageKey = {
        historyId:
          row.getAttribute("data-cheese-history-id") ||
          row
            .querySelector("[data-cheese-history-id]")
            ?.getAttribute("data-cheese-history-id") ||
          "",
        epochMs:
          row.getAttribute("data-chat-epoch-ms") ||
          row
            .querySelector("[data-chat-epoch-ms]")
            ?.getAttribute("data-chat-epoch-ms") ||
          "",
      };
      const previous = sentRows.get(row);
      const sameMessage =
        previous &&
        previous.signature === signature &&
        (!previous.rowMessageKey.historyId ||
          !rowMessageKey.historyId ||
          previous.rowMessageKey.historyId === rowMessageKey.historyId) &&
        (!previous.rowMessageKey.epochMs ||
          !rowMessageKey.epochMs ||
          previous.rowMessageKey.epochMs === rowMessageKey.epochMs);
      if (!signature) return;
      // 숨은 탭에서 데이터로 이미 모은 채팅이면 새로 넣지 않는다. 처음 만난 줄로 한 번 바꿔 치지직 카드 사본·글자색을 쓴다.
      const msgKey = row.getAttribute(MSG_KEY_ATTR) || "";
      if (msgKey && blindedKeys.has(msgKey)) return;
      const fed = msgKey ? roleMessages.find((item) => item.fed && item.msgKey === msgKey) : null;
      // ⚠ 이름을 넘겨받지 않은 투명 닉네임은 바꾸지 않는다: 줄에는 실제 이름이 글자로 들어 있다.
      const keepFed = fed?.nickname === TRANSPARENT_NICK_TEXT;
      if (fed && (keepFed || !sameMessage || previous.message !== fed)) {
        const again = previous?.message === fed;
        if (again && keepFed) return;
        // 표식이 늦게 붙어 이 줄을 먼저 따로 모았으면 그것을 뺀다.
        if (previous?.message && !again) roleMessages = roleMessages.filter((item) => item !== previous.message);
        sentRows.set(row, { signature, rowMessageKey, message: fed });
        // 다시 그려진 다른 줄로는 또 바꾸지 않는다. 같은 줄이 늦게 채워진 것은 반영한다.
        if (!keepFed && (!fed.fedDrawn || again)) drawFedMessage(fed, role, message, normalizedRoles);
        scheduleSessionCache();
        updatePopoverCount();
        if (isViewing()) renderPopoverMessages();
        return;
      }
      // 다시보기: 그 채팅의 재생 시점(MAIN 표식). 없으면(표식 전) 지금 영상 위치로 어림하고 나중에 고친다.
      const rowPlayMs = IS_VOD && row.hasAttribute(PLAY_TIME_ATTR) ? Number(row.getAttribute(PLAY_TIME_ATTR)) : NaN;
      const rowPlayTime = Number.isFinite(rowPlayMs) && rowPlayMs >= 0 ? rowPlayMs / 1000 : null;
      // 라이브: 그 채팅의 메시지 시각(MAIN 표식). 같은 사람·같은 내용·같은 시각이면 같은 채팅이다.
      // ⚠ 예전에는 줄 요소로만 알아봐서, 채팅창을 위아래로 스크롤해 치지직이 지난 채팅을 새 요소로 다시 그릴
      //   때마다 같은 채팅이 맨 끝에 또 붙었다(중복·시간 역순).
      const rowMsgMs = !IS_VOD && row.hasAttribute(MSG_TIME_ATTR) ? Number(row.getAttribute(MSG_TIME_ATTR)) : NaN;
      const msgMs = Number.isFinite(rowMsgMs) && rowMsgMs > 0 ? rowMsgMs : null;
      const sameLiveMessage = (item) =>
        msgMs !== null && item.msgMs === msgMs && capturedMessageSignature(item) === signature;
      if (sameMessage) {
        const target = previous.message;
        const before = capturedMessageMetadataKey(target);
        Object.assign(target, mergeCapturedMessage(target, message), {
          role,
          roles: normalizedRoles,
        });
        if (msgKey) target.msgKey = msgKey;
        // 채팅창 시간이 늦게 붙었으면 그것을 쓴다(아래 재생 시점으로 덮어쓰지 않는다).
        // ⚠ 다시보기는 채팅 시간(실제 시각)과 재생 시점 표식 중 어느 쪽이 먼저 붙느냐에 따라
        // 카드마다 실제 시각·재생 시점이 섞여 보였다.
        if (message.timeText) target.timeGuessed = false;
        // 메시지 시각이 늦게 붙었다: 이미 모인 같은 채팅이 있으면 하나로 합치고, 없으면 시각 순서 자리로 옮긴다.
        if (msgMs !== null && target.msgMs !== msgMs) {
          target.msgMs = msgMs;
          const twin = roleMessages.find((item) => item !== target && sameLiveMessage(item));
          const rest = roleMessages.filter((item) => item !== target);
          if (twin) {
            roleMessages = rest;
            previous.message = twin;
          } else {
            roleMessages = placeByMessageTime(rest, target);
          }
          scheduleSessionCache();
          updatePopoverCount();
          if (isViewing()) renderPopoverMessages();
          return;
        }
        // 어림한 재생 시점을 줄의 실제 시점으로 고치고 제자리로 옮긴다.
        if (rowPlayTime !== null && target.playGuessed) {
          target.playTime = rowPlayTime;
          target.playGuessed = false;
          if (target.timeGuessed) target.timeText = formatPlayTime(rowPlayTime);
          roleMessages = sortByPlayTime(roleMessages);
          scheduleSessionCache();
          updatePopoverCount();
          if (popoverOpen || isViewing()) renderPopoverMessages();
          return;
        }
        previous.rowMessageKey = {
          historyId:
            rowMessageKey.historyId || previous.rowMessageKey.historyId,
          epochMs: rowMessageKey.epochMs || previous.rowMessageKey.epochMs,
        };
        if (before !== capturedMessageMetadataKey(target)) {
          updatePopoverCount();
          // ⚠ 팝업만 보던 때는 패널에 늦게 붙은 채팅 시간이 반영되지 않아, 끝난 방송의 지난 채팅이
          // 실제 시각 대신 모은 시각으로 남았다.
          if (isViewing()) renderPopoverMessages();
        }
        return;
      }
      // 라이브: 이미 모인 같은 채팅(다시 그려진 줄·세션 캐시로 되살린 것)이면 넣지 않는다.
      if (msgMs !== null) {
        const existing = roleMessages.find(sameLiveMessage);
        if (existing) {
          if (msgKey) existing.msgKey = msgKey;
          sentRows.set(row, { signature, rowMessageKey, message: existing });
          return;
        }
      }
      // 세션 캐시로 되살린 채팅이 채팅창에도 떠 있으면(붙을 때 첫 묶음) 다시 넣지 않는다.
      if (!initialFlushDone && restoredSignatures?.has(signature)) {
        const existing = roleMessages.find((item) => capturedMessageSignature(item) === signature);
        if (existing) {
          sentRows.set(row, { signature, rowMessageKey, message: existing });
          return;
        }
      }
      const nowTime = IS_VOD ? videoTime() : null;
      const playTime = IS_VOD ? (rowPlayTime ?? nowTime) : null;
      if (IS_VOD && playTime !== null) {
        // 다시보기: 되감거나 채팅창을 다시 열면 지나간 채팅 줄을 새로 그린다. 같은 사람의 같은 말이 이미 모였으면
        // 새로 넣지 않는다(재생 시점을 알면 그 시점 1.5초 안, 모르면 재생 위치 기준 2분 안).
        const duplicate = roleMessages.find((item) =>
          item.nickname === message.nickname &&
          item.text === message.text &&
          item.playTime !== null &&
          (rowPlayTime !== null && !item.playGuessed
            ? Math.abs(item.playTime - playTime) <= 1.5
            : item.playTime >= playTime - VOD_DUPLICATE_WINDOW_S));
        if (duplicate) {
          if (msgKey) duplicate.msgKey = msgKey;
          sentRows.set(row, { signature, rowMessageKey, message: duplicate });
          return;
        }
      }
      const captured = {
        ...message,
        role,
        roles: normalizedRoles,
        sequence: ++nextMessageSequence,
        playTime,
        playGuessed: IS_VOD && rowPlayTime === null,
        capturedAt: Date.now(),
        ...(msgMs !== null ? { msgMs } : {}),
        ...(msgKey ? { msgKey } : {}),
      };
      // 채팅창에 시간이 없으면(치즈 플래터 채팅 시간 꺼짐 등) 배지 모아 챗처럼 모은 시각을 쓴다.
      // 다시보기는 그 채팅의 재생 시점을 쓴다.
      if (!captured.timeText) {
        captured.timeText = playTime !== null ? formatPlayTime(playTime) : formatClockTime(Date.now());
        captured.timeGuessed = IS_VOD;
      }
      sentRows.set(row, { signature, rowMessageKey, message: captured });
      // 다시보기는 재생 시점 순서로 끼워 넣는다(채팅창을 스크롤해 불러온 지난 채팅도 제자리로).
      // 라이브는 메시지 시각 순서로 넣는다(스크롤로 불려 온 지난 채팅도 제자리로).
      if (IS_VOD) roleMessages = sortByPlayTime([...roleMessages, captured]);
      else roleMessages = placeByMessageTime(roleMessages, captured);
      // 라이브에서 맨 끝이 아닌 자리에 들어간 것은 스크롤로 불려 온 지난 채팅이다. 새 채팅으로 세지 않는다.
      const liveHistory = !IS_VOD && roleMessages[roleMessages.length - 1] !== captured;
      if (liveHistory) captured.sequence = 0;
      if (roleMessages.length > 150)
        roleMessages.splice(0, roleMessages.length - 150);
      scheduleSessionCache();
      if (isViewing()) lastSeenSequence = nextMessageSequence;
      updatePopoverCount();
      // 다시보기에서 스크롤로 불러온 지난 채팅(지금 위치보다 한참 앞)은 새 채팅처럼 알리지 않는다.
      // 다른 탭을 보다 막 돌아와 한꺼번에 그려진 놓친 채팅도 알리지 않는다.
      const isHistory = liveHistory ||
        (IS_VOD && rowPlayTime !== null && Date.now() < vodReturned.until && rowPlayTime <= vodReturned.at) ||
        (IS_VOD && rowPlayTime !== null && nowTime !== null && rowPlayTime < nowTime - 10);
      if (isViewing()) renderPopoverMessages();
      else if (isHistory) {
        if (popoverList) renderPopoverMessages();
      } else if (badgeSettings.keepPopupOpen && !badgeSettings.hidePillButton && !dock?.isDocked())
        openPopover();
      else {
        triggerAttention();
        notifyToast(captured);
      }
    }

    // 데이터로 모은 채팅을 그려진 줄에서 읽은 값으로 바꾼다. 읽지 않은 수·차례·시각은 그대로 둔다.
    function drawFedMessage(fed, role, message, roles) {
      const timeText = message.timeText || fed.timeText;
      for (const key of ["badges", "parts", "special", "specialKind", "originalHtml", "spoil", "markVariant", "actorNickname",
        "nicknameColor", "messageColor"]) delete fed[key];
      const timeGuessed = fed.timeGuessed && !message.timeText;
      Object.assign(fed, message, { role, roles, timeText, timeGuessed, fedDrawn: true });
    }

    // 채팅 시간 표시(chatTimestamp.js)가 쓰는 꼴(24시간·오전/오후·AM/PM)에 맞춘 시각.
    function feedClockText(ms) {
      const sample = aside?.querySelector(".cheese-chat-time")?.textContent || "";
      const words = /^오[전후]/.test(sample.trim()) ? ["오전", "오후"] : /^[AP]M/.test(sample.trim()) ? ["AM", "PM"] : null;
      if (!words) return formatClockTime(ms);
      const date = new Date(ms);
      return `${words[date.getHours() < 12 ? 0 : 1]} ${date.getHours() % 12 || 12}:${String(date.getMinutes()).padStart(2, "0")}`;
    }

    // 숨은 탭에서 온 배지 채팅을 받는다. 토스트·반짝임 없이 읽지 않은 수에만 더한다.
    function acceptFeed(items, late) {
      let changed = false;
      for (const item of items) {
        if (item?.blind !== undefined) {
          if (!item.blind) {
            blindedKeys.delete(item.key);
            continue;
          }
          blindedKeys.add(item.key);
          if (blindedKeys.size > 500) blindedKeys.delete(blindedKeys.values().next().value);
          const kept = roleMessages.filter((message) => !(message.fed && message.msgKey === item.key));
          changed ||= kept.length !== roleMessages.length;
          roleMessages = kept;
          continue;
        }
        if (!item?.key || blindedKeys.has(item.key) || roleMessages.some((message) => message.msgKey === item.key)) continue;
        const made = feedMessageOf(document, item);
        if (!made || senderFilter.excludes(made.message)) continue;
        const captured = {
          ...made.message,
          roles: made.roles,
          sequence: ++nextMessageSequence,
          playTime: null,
          capturedAt: made.message.msgMs,
          timeText: feedClockText(made.message.msgMs),
        };
        if (IS_VOD) {
          if (!Number.isFinite(item.play)) continue;
          // 줄에서 읽은 것과 같은 값: 재생 시점 순서, 채팅창에 시간이 보이면 실제 시각·아니면 재생 시점.
          delete captured.msgMs;
          captured.capturedAt = Date.now();
          captured.playTime = item.play / 1000;
          if (!aside?.querySelector(".cheese-chat-time")) {
            captured.timeText = formatPlayTime(captured.playTime);
            captured.timeGuessed = true;
          }
          roleMessages.push(captured);
          changed = true;
          continue;
        }
        roleMessages = placeByMessageTime(roleMessages, captured);
        // 최근 채팅 묶음(다시 연결될 때)에서 온 앞선 채팅은 새 채팅으로 세지 않는다.
        if (item.recent && roleMessages[roleMessages.length - 1] !== captured) captured.sequence = 0;
        changed = true;
      }
      if (!changed) return;
      if (IS_VOD) roleMessages = sortByPlayTime(roleMessages);
      if (roleMessages.length > 150) roleMessages = roleMessages.slice(-150);
      scheduleSessionCache();
      if (isViewing()) lastSeenSequence = nextMessageSequence;
      updatePopoverCount();
      if (isViewing()) renderPopoverMessages();
      else if (!late && badgeSettings.keepPopupOpen && !badgeSettings.hidePillButton && !dock?.isDocked()) openPopover();
    }

    // 넘어온 채팅이 지금 페이지 것인지 가리는 값: 라이브는 채널, 다시보기는 영상 번호.
    const feedPageId = () => (IS_VOD ? vodNoOfPage() : detachChannelId().toLowerCase());
    // MAIN(라이브 commentBlock.js, 다시보기 badgeChatVodGap.js)에서 오는 묶음. 채팅창이 아직 없으면(막 연 배경 탭·채널 이동) 붙을 때까지 들고 있는다.
    function handleFeed(event) {
      const data = event?.data;
      if (event?.source !== win || disposed || !data) return;
      if (data.source === (IS_VOD ? "cheese-badge-vod-gap" : "cheese-comment-block") && data.type === "ready") {
        askFeed(true); // 받는 쪽이 늦게 준비됐다
        return;
      }
      if (data.source !== "cheese-badge-chat-main" || data.type !== "chats" || !Array.isArray(data.items)) return;
      if (data.channelId !== feedPageId()) return; // 채널을 옮긴 뒤 늦게 온 이전 채널 채팅
      // 주소는 새 채널인데 떠나는 채널의 채팅창이 아직 붙어 있으면 섞지 않고 기다린다.
      if (aside?.isConnected && asideChannelId === data.channelId) acceptFeed(data.items, data.late === true);
      else pendingFeed = [...pendingFeed, ...data.items.map((item) => ({ item, channelId: data.channelId }))].slice(-300);
    }
    function drainFeed() {
      const channelId = feedPageId();
      if (!pendingFeed.length || !aside?.isConnected || asideChannelId !== channelId) return;
      const items = pendingFeed.filter((entry) => entry.channelId === channelId).map((entry) => entry.item);
      pendingFeed = [];
      if (items.length) acceptFeed(items, false);
    }
    function askFeed(on) {
      win.postMessage?.({ source: "cheese-badge-chat", type: "feed", on, vod: IS_VOD }, "*");
    }

    // 라이브: 메시지 시각 순서 자리에 넣는다. 뒤에서부터 더 나중 시각인 것만 건너뛴다(시각을 모르는 것에서 멈춘다).
    function placeByMessageTime(list, item) {
      const next = list.slice();
      let at = next.length;
      if (Number.isFinite(item.msgMs)) {
        while (at > 0) {
          const before = next[at - 1];
          if (!Number.isFinite(before.msgMs) || before.msgMs <= item.msgMs) break;
          at -= 1;
        }
      }
      next.splice(at, 0, item);
      return next;
    }

    // 재생 시점 순(같으면 모은 순). 시점을 모르는 것은 제자리(뒤)에 둔다.
    function sortByPlayTime(list) {
      return list
        .map((item, index) => ({ item, index }))
        .sort((a, b) => {
          const pa = a.item.playTime;
          const pb = b.item.playTime;
          if (pa === null || pb === null || pa === undefined || pb === undefined) return a.index - b.index;
          return pa - pb || a.index - b.index;
        })
        .map(({ item }) => item);
    }

    // ── 다시보기: 재생 위치 ──
    const VOD_DUPLICATE_WINDOW_S = 120;
    function videoTime() {
      const video = document.querySelector("video");
      const time = Number(video?.currentTime);
      return Number.isFinite(time) ? time : null;
    }
    // 되감으면(재생 위치가 줄면) 그 뒤에 모은 채팅을 뺀다. '재생하며 지나간 배지 채팅'만 남긴다.
    function handleVodSeek(event) {
      if (!IS_VOD || event.target?.tagName !== "VIDEO") return;
      const time = Number(event.target.currentTime);
      if (!Number.isFinite(time)) return;
      suppressToastUntil = Date.now() + 1500;
      // 되감아도 모은 채팅은 지우지 않는다. 지금 위치보다 뒤 카드는 흐리게 보이고, 다시 지나가면 또렷해진다.
      // ⚠ 예전에는 지금 위치 뒤 채팅을 지워, 이미 본 배지 채팅이 되감을 때마다 사라졌다.
      lastVodTime = time;
      if (isViewing()) renderPopoverMessages(true);
    }
    const vodReturned = { at: -1, until: 0 }; // 다른 탭에서 돌아온 재생 위치
    function noteVodReturn() {
      if (document.hidden) return;
      vodReturned.at = videoTime() ?? -1;
      vodReturned.until = Date.now() + 5000;
    }
    function trackVodTime(event) {
      if (event.target?.tagName !== "VIDEO") return;
      lastVodTime = Number(event.target.currentTime);
      // 흐린 카드 수가 바뀔 때만 다시 그린다(재생 중 초당 몇 번 온다).
      if (!isViewing() || !renderedAheadCount) return;
      const now = Number.isFinite(lastVodTime) ? lastVodTime : null;
      let ahead = 0;
      for (const message of roleMessages) if (isVodAhead(message, now)) ahead += 1;
      if (ahead !== renderedAheadCount) renderPopoverMessages();
    }

    function addRow(node, includeDescendants = false) {
      const element = node instanceof win.Element ? node : node?.parentElement;
      if (!element || !aside) return;
      const queue = (message) => {
        const row = message.closest(rowSelector);
        // ⚠ 패널(채팅창 안에 붙은 모아보기)의 후원 카드 사본도 치지직 줄 모양이다. 다시 모으면 끝없이 늘어난다.
        // 다른 확장이 채팅 목록 위 칸에 복사해 둔 줄(#tbc-clone__chzzkui)도 같은 채팅의 사본이라 한 번 더 모으지 않는다.
        if (row && aside.contains(row) && !row.closest(OTHER_COPY_SELECTOR)) pendingRows.add(row);
      };
      const ownMessage = element.closest(messageSelector);
      if (ownMessage) queue(ownMessage);
      else if (element.matches(rowSelector)) {
        const inner = element.querySelector(messageSelector);
        if (inner) queue(inner);
      }
      if (includeDescendants)
        element.querySelectorAll?.(messageSelector).forEach(queue);
      if (pendingRows.size) scheduleFlush();
    }

    // 줄 처리는 다음 그리기 때 한 번에 한다. 숨은 탭은 requestAnimationFrame 이 돌지 않으므로 타이머로도
    // 건다(먼저 오는 쪽이 처리, 숨은 탭 타이머는 브라우저가 1초 단위로 늦춘다).
    // ⚠ 예전에는 그리기 콜백만 걸어, 탭을 보고 있지 않으면 채팅이 모이지 않았다. 대기 중인 줄은
    //   치지직이 지운 뒤에도 붙잡혀 숨어 있는 동안 계속 쌓였고, 돌아오면 이미 지워진 줄이라 버려졌다.
    let renderTimer = 0;
    function scheduleFlush() {
      if (!renderFrame) renderFrame = win.requestAnimationFrame(flushRows);
      if (!renderTimer) renderTimer = win.setTimeout(flushRows, 250);
    }

    function handleImageLoad(event) {
      if (event.target?.tagName === "IMG") addRow(event.target);
    }

    function flushRows() {
      if (renderFrame) win.cancelAnimationFrame(renderFrame);
      if (renderTimer) win.clearTimeout(renderTimer);
      renderFrame = 0;
      renderTimer = 0;
      const firstFlush = !initialFlushDone;
      const rows = Array.from(pendingRows);
      pendingRows = new Set();
      // 역할을 먼저 가리고, 모을 줄만 오래된 것부터 넣는다(모아보기 목록이 과거 → 최신, 위 → 아래).
      // ⚠ 예전에는 대기 중인 모든 채팅 줄의 화면 위치(getBoundingClientRect)를 읽어 정렬해, 치지직이 줄을
      //   넣을 때마다 강제 레이아웃이 일어났다(같은 부하에서 3분에 3.7초). 위치는 모을 줄이 둘 이상일 때만 읽는다.
      const collect = [];
      rows.forEach((row) => {
        if (!row.isConnected) return;
        const special = isSpecialMessageRow(row);
        row.toggleAttribute("data-cheese-mv-badge-special", special);
        const signals = roleSignals(row);
        const roles = [
          ...new Set(signals.map(classifyBadgeRole).filter(Boolean)),
        ];
        // 후원·구독 카드에는 역할 배지 그림이 없다. MAIN 표식(메시지 데이터의 역할)으로 안다.
        const stampedRole = row.getAttribute(SENDER_ROLE_ATTR);
        if (ROLE_SET.has(stampedRole) && !roles.includes(stampedRole)) roles.push(stampedRole);
        // 보낸 사람에게 역할·마크가 있는가(구독권 선물 카드 안 마크 그림은 받는 사람 것이라 따로 본다).
        const senderBadged = roles.length > 0 || MARK_VARIANTS.includes(row.getAttribute(SENDER_MARK_ATTR));
        // 받는 사람 기준: 보낸 사람에게 역할·마크가 없을 때만 받는 사람 역할(MAIN 표식)로 모은다.
        const receiverRole = !senderBadged && special ? row.getAttribute(RECEIVER_ROLE_ATTR) : "";
        if (ROLE_SET.has(receiverRole) && !roles.includes(receiverRole)) roles.push(receiverRole);
        // 받는 사람 인증 마크(MAIN 표식): 종류 없는 예전 데이터는 카드에 마크 그림이 없어 이것으로만 안다.
        const receiverMarked = special && MARK_VARIANTS.includes(row.getAttribute(RECEIVER_MARK_ATTR));
        if (!senderBadged && receiverMarked && !roles.includes("partner")) roles.push("partner");
        // 챌린저·공식 인증 마크도 인증 마크 채팅으로 모은다(배지 모아 챗과 같다). 마크 그림은 클래스로만 갈린다.
        if (!roles.includes("partner") && markVariantOf(row)) roles.push("partner");
        const role =
          ROLE_ORDER.find((candidate) => roles.includes(candidate)) ||
          classifyBadgeRole(signals);
        if (role) {
          if (row.getAttribute("data-cheese-mv-badge-role") !== role)
            row.setAttribute("data-cheese-mv-badge-role", role);
          // 받는 사람에게 역할(MAIN 표식)·인증 마크(카드 본문 em 안 마크 그림)가 있는가. 없으면 그 이름을 가린다.
          const receiverBadged = ROLE_SET.has(row.getAttribute(RECEIVER_ROLE_ATTR)) || receiverMarked ||
            Boolean(row.querySelector('p[class*="_text_"] > em i[class*="_mark_"]'));
          collect.push({ row, role, roles: roles.length ? roles : [role], byReceiver: !senderBadged && special, senderBadged, receiverBadged });
        } else {
          row.removeAttribute("data-cheese-mv-badge-role");
        }
      });
      const byRow = new Map(collect.map((entry) => [entry.row, entry]));
      batchUi(() => orderRowsOldestFirst(collect.map((entry) => entry.row), win).forEach((row) => {
        const { role, roles, byReceiver, senderBadged, receiverBadged } = byRow.get(row);
        const captured = rowMessage(row);
        if (!captured || senderFilter.excludes(captured)) return;
        // 받는 사람 기준으로만 모은 구독권 선물은 알림 버튼·토스트에 받는 사람 이름을 쓴다(멀티뷰 다시보기
        // vodBadgeChatActorName 과 같다). ⚠ 예전에는 보낸 사람 이름 '익명의 후원자'가 알림 버튼에 나왔다.
        const receiverName = byReceiver && captured.specialKind === "subscription" ? giftReceiverName(row, win) : "";
        if (receiverName && receiverName !== captured.nickname) captured.actorNickname = receiverName;
        // 구독권 선물: 배지(역할·인증 마크) 없는 쪽 이름은 가린다(양쪽 방향, 배지 모아 챗과 같다). 이름 칸 표시는
        // 카드 사본을 뜰 때 달았다(익명의 후원자·투명 닉네임은 달지 않음).
        if (captured.specialKind === "subscription") {
          captured.spoil = GIFT_NAME_SIDES.filter((side) => !(side === "sender" ? senderBadged : receiverBadged));
          // 받는 사람 이름을 못 읽었는데(투명 닉네임) 보낸 사람은 가리는 일반 시청자면, 알림 버튼·토스트에 그 이름을
          // 쓰지 않는다.
          if (byReceiver && !captured.actorNickname && captured.spoil.includes("sender") &&
              captured.nickname && captured.nickname !== ANONYMOUS_DONOR) captured.actorNickname = "구독권 선물";
        }
        appendRoleMessage(role, captured, row, roles);
      }));
      if (firstFlush) {
        initialFlushDone = true;
        restoredSignatures = null;
      }
    }

    function watchForAside() {
      if (discoveryObserver || !document.documentElement) return;
      discoveryObserver = new win.MutationObserver(attachAside);
      discoveryObserver.observe(document.documentElement, {
        childList: true,
        subtree: true,
      });
    }

    function attachAside() {
      if (disposed) return;
      const next = document.querySelector(ROOT_SELECTOR);
      if (next === aside) {
        ensurePopover();
        if (!next) watchForAside();
        return;
      }
      listObserver?.disconnect();
      parentObserver?.disconnect();
      aside?.removeEventListener("load", handleImageLoad, true);
      removePopover();
      if (aside && sessionRestoredKey) saveSessionCache(sessionRestoredKey); // 떠나는 채널 것을 바로 저장한다(SPA 이동)
      roleMessages = [];
      lastSeenSequence = 0;
      nextMessageSequence = 0;
      sentRows = new WeakMap();
      initialFlushDone = false;
      restoredSignatures = null;
      blindedKeys.clear();
      sessionRestoredKey = "";
      pastGroups = [];
      takeDetachSeed();
      aside = next;
      if (!aside) {
        watchForAside();
        return;
      }
      asideChannelId = feedPageId();
      aside.addEventListener("load", handleImageLoad, true);
      discoveryObserver?.disconnect();
      discoveryObserver = null;
      listObserver = new win.MutationObserver((mutations) => {
        // SPA 이동 때 치지직은 채팅창의 조상째 떼어 낸다(부모 감시는 모른다). 떨어진 채팅창은 고치지 않고 다시 찾는다.
        if (!aside?.isConnected) {
          attachAside();
          return;
        }
        ensurePopover();
        dock?.check();
        mutations.forEach((mutation) => {
          addRow(mutation.target);
          mutation.addedNodes.forEach((node) => addRow(node, true));
        });
      });
      listObserver.observe(aside, {
        attributes: true,
        attributeFilter: [
          "src",
          "srcset",
          "alt",
          "title",
          "aria-label",
          "class",
          "data-chat-epoch-ms",
          "data-cheese-history-id",
          // 업적 배지 ID·후원 카드 역할 표식이 줄 캡처 뒤에 붙어도 다시 읽는다.
          ACHIEVEMENT_ID_ATTR,
          SENDER_ROLE_ATTR,
          SENDER_MARK_ATTR,
          RECEIVER_ROLE_ATTR,
          RECEIVER_MARK_ATTR,
          PLAY_TIME_ATTR,
          MSG_TIME_ATTR,
          MSG_KEY_ATTR,
        ],
        characterData: true,
        childList: true,
        subtree: true,
      });
      if (aside.parentElement) {
        parentObserver = new win.MutationObserver(attachAside);
        parentObserver.observe(aside.parentElement, { childList: true });
      }
      ensurePopover();
      restoreSessionCache();
      drainFeed();
      addRow(aside, true);
    }

    const storage = globalThis.chrome?.storage;

    // 채팅 더보기 메뉴 옆 패널(content.js)이 보내는 명령. 같은 격리 세계의 창 이벤트로 받는다.
    //  - { action: "view", view: "popup" | "top" | "bottom" }: 팝업/위·아래 패널로 바로 바꾼다. 배지 알림 버튼을
    //    숨겨 둔 때도 패널로 볼 수 있게 하는 길이라, 고를 때마다 패널을 펼친다.
    //  - { action: "detach" }: 모아보기 별도 창.
    // 받았으면 detail.handled 를 true 로 둔다(못 받으면 보낸 쪽이 저장값만 바꾼다).
    function handleCommand(event) {
      const detail = event?.detail;
      if (!detail || typeof detail !== "object" || disposed) return;
      if (detail.action === "view" && dock) {
        detail.handled = true;
        if (detail.view === "top" || detail.view === "bottom") {
          if (popoverOpen) leavePopoverMode();
          dock.dock(detail.view); // 펼친 상태로 붙인다
        } else if (dock.state.docked) {
          dock.undock();
        }
      } else if (detail.action === "open" && popover) {
        // 채팅 메뉴의 '모아보기 열기'. 배지 알림 버튼을 꺼 두었어도 연다(토스트로 여는 것과 같은 자리).
        detail.handled = true;
        if (dock?.isDocked()) dock.expand();
        else if (!popoverOpen) openPopover({ fromToast: true });
      } else if (detail.action === "detach" && ALLOW_DETACH && detachChannelId()) {
        detail.handled = true;
        openDetachedWindow();
      }
    }
    if (options.commands === true) win.addEventListener(BADGE_CHAT_COMMAND_EVENT, handleCommand);

    function dispose() {
      if (disposed) return; // 확장 연결이 끊겨 스스로 멈춘 뒤 페이지 쪽에서 또 부를 수 있다
      if (extensionAlive()) saveSessionCache();
      disposed = true;
      askFeed(false);
      win.removeEventListener("message", handleFeed);
      win.clearInterval(detachedCheckTimer);
      win.removeEventListener(BADGE_CHAT_COMMAND_EVENT, handleCommand);
      unwatchPastStore();
      listObserver?.disconnect();
      parentObserver?.disconnect();
      discoveryObserver?.disconnect();
      aside?.removeEventListener("load", handleImageLoad, true);
      if (renderFrame) win.cancelAnimationFrame(renderFrame);
      if (renderTimer) win.clearTimeout(renderTimer);
      pendingRows.clear();
      win.removeEventListener("resize", fitPillToHeading);
      document.removeEventListener("seeking", handleVodSeek, true);
      document.removeEventListener("timeupdate", trackVodTime, true);
      document.removeEventListener("visibilitychange", noteVodReturn);
      removePopover();
      try {
        if (storageChangeListener) storage?.onChanged?.removeListener(storageChangeListener);
      } catch {}
      style.remove();
      document.documentElement?.style.removeProperty(CARD_FONT_VAR);
      win.removeEventListener("pagehide", dispose);
    }

    if (IS_VOD) {
      // 미디어 이벤트는 올라오지 않지만 잡기 단계(capture)로는 문서에서 받을 수 있다.
      document.addEventListener("seeking", handleVodSeek, true);
      document.addEventListener("timeupdate", trackVodTime, true);
      document.addEventListener("visibilitychange", noteVodReturn);
    }
    attachAside();
    win.addEventListener("message", handleFeed);
    askFeed(true);
    // 조상째 떨어진 채팅창은 감시 콜백이 오지 않을 수도 있다(그 안에서 변경이 없으면). 1초마다 보고 새 채팅창을 찾는다.
    const detachedCheckTimer = win.setInterval(() => {
      // 확장 연결이 끊겼으면(다시 불러오기·업데이트) 이 모아보기는 멈춘다. 새 탭·새로고침에서 새 코드가 다시 붙는다.
      if (!extensionAlive()) {
        dispose();
        return;
      }
      if (aside && !aside.isConnected) attachAside();
    }, 1000);
    storage?.local
      ?.get(DOCK_STORAGE_KEY)
      .then((values) => {
        if (disposed) return;
        dockState = normalizeBadgeDockState(values?.[DOCK_STORAGE_KEY]);
        dock?.load(dockState);
      })
      .catch(() => {});
    // 처음 읽는 동안 바뀐 배지 설정 키는 처음 값(옛 값)으로 덮지 않는다.
    // ⚠ 예전에는 저장소의 아무 키나 바뀌어도(시청 시간·채팅 기록 등 다른 기능이 수시로 쓴다) 처음 읽은
    //   배지 설정을 통째로 버려, 새로고침하면 가끔 '배지 채팅 없음' 숨기기 등 설정이 기본값으로 보였다.
    const changedWhileLoading = new Set();
    let initialSettingsRead = false;
    storage?.local
      ?.get(BADGE_SETTING_KEYS)
      .then((values) => {
        initialSettingsRead = true;
        const fresh = { ...(values || {}) };
        changedWhileLoading.forEach((key) => delete fresh[key]);
        applyBadgeSettings(fresh);
      })
      .catch(() => {});
    if (storage?.onChanged) {
      storageChangeListener = (changes, areaName) => {
        if (areaName !== "local") return;
        const values = {};
        BADGE_SETTING_KEYS.forEach((key) => {
          if (changes[key]) values[key] = changes[key].newValue;
        });
        if (!Object.keys(values).length) return;
        if (!initialSettingsRead) Object.keys(values).forEach((key) => changedWhileLoading.add(key));
        applyBadgeSettings(values);
      };
      storage.onChanged.addListener(storageChangeListener);
    }
    win.addEventListener("pagehide", dispose, { once: true });
    return dispose;
  }

  const api = Object.freeze({
    classifyBadgeRole,
    // 채팅 하이라이트(src/chatHighlight.js)가 같은 판정을 쓴다.
    roleSignals,
    isSpecialMessageRow,
    normalizeCapturedMessage,
    feedMessageOf,
    collectMappedAchievementBadges,
    achievementBadgeFromId,
    splitDisplayBadges,
    markVariantOf,
    specialKindOf,
    sanitizeOriginalChat,
    SENDER_ROLE_ATTR,
    SENDER_MARK_ATTR,
    RECEIVER_ROLE_ATTR,
    RECEIVER_MARK_ATTR,
    giftReceiverName,
    GIFT_NAME_ATTR,
    giftNameNodes,
    markGiftNames,
    applyGiftNameSpoilers,
    spokenGiftText,
    orderRowsOldestFirst,
    mergeCapturedMessage,
    collectPillActors,
    createBadgePill,
    createFontScaleControls,
    createPopoverMotion,
    createRoleHighlighter,
    // 채팅창 패널·토스트(라이브·다시보기·멀티뷰 공용). multiviewWatch.js 도 쓴다.
    normalizeBadgeDockState,
    findChatColumn,
    createBadgeDock,
    createBadgeDockTools,
    createBadgeToast,
    BADGE_TOAST_STYLE_KEY,
    BADGE_KEEP_SESSION_KEY,
    BADGE_SESSION_CACHE_PREFIX,
    dayKeyOf,
    // 모아보기에서 뺄 사람(설정 화면·멀티뷰 다시보기도 같은 기준을 쓴다).
    createSenderFilter,
    normalizeExcludedUsers,
    normalizeSenderName,
    BADGE_EXCLUDE_BOTS_KEY,
    BADGE_EXCLUDED_USERS_KEY,
    BADGE_EXCLUDE_KEYS,
    drawnAchievementBadge,
    badgeDockCss,
    createBadgeItem,
    createViewModeToggle,
    createHeadFitter,
    createHeadTooltip,
    createListJumpFabs,
    BADGE_CHAT_COMMAND_EVENT,
    badgeItemCss,
    formatClockTime,
    formatPlayTime,
  });
  globalThis.CheeseMultiviewBadgeChat = api;
  if (typeof module === "object" && module.exports) module.exports = api;

  const win = globalThis.window;
  if (!win || win.location.origin !== "https://chzzk.naver.com") return;

  // 배지 모아 챗(별도 확장)이 있으면 우리 것은 양보한다. 이 기능은 그 확장을 옮겨 온 것이라 둘 다
  // 켜지면 배지 알림 버튼·모아보기·토스트가 두 겹이 된다.
  // - 1.4.2 부터 그 확장은 문서 시작 때 <html data-chzzk-badge-moa> 표식을 남긴다 → 처음부터 그리지 않는다.
  // - 그 전 판은 표식이 없어 채팅창에 붙는 .chzzk-badge-moa-root 를 지켜보다가 생기면 우리 것을 걷는다
  //   (알림 버튼을 숨겨도 남는다).
  // 다른 확장의 스크립트 변수는 볼 수 없어 DOM 표식으로 판정한다.
  // ⚠ 예전에는 옛 판이 뜨는지 2초 기다린 뒤 켜서, 채팅창이 준비되고도 1.5~2.7초 뒤에야 알림 버튼·패널이
  // 붙었다(실측: 라이브 3.9~4.7초, 다시보기 3.7~4.1초). 지금은 바로 켜고, 옛 판 버튼이 잠깐 겹치는 것은 감수한다.
  const BADGE_MOA_MARK_ATTR = "data-chzzk-badge-moa";
  const BADGE_MOA_ROOT = ".chzzk-badge-moa-root";
  const badgeMoaPresent = () =>
    win.document.documentElement?.hasAttribute(BADGE_MOA_MARK_ATTR) === true ||
    Boolean(win.document.querySelector(BADGE_MOA_ROOT));

  if (win === win.top) {
    startPageBadgeChat();
    return;
  }

  // ── 라이브·다시보기 본 페이지(설정 '배지 채팅 모아보기'의 라이브·다시보기 스위치) ──
  function startPageBadgeChat() {
    const LIVE_KEY = "cheeseBadgeChatLive";
    const VOD_KEY = "cheeseBadgeChatVod";
    const storage = globalThis.chrome?.storage;
    const enabled = { live: false, vod: false };
    let loaded = false;
    let current = null; // { kind, dispose }
    const pageKind = () => {
      const path = win.location.pathname;
      // 모아보기 전용 창(알림 팝업의 '별도 창으로 열기')은 스위치와 상관없이 켠다.
      if (/^\/live\/[0-9a-f]{32}\/chat\/?$/i.test(path) &&
          new URLSearchParams(win.location.search).get("cheeseBadgeOnly") === "1") return "window";
      if (/^\/live\/[0-9a-f]{32}(?:\/chat)?\/?$/i.test(path)) return "live";
      if (/^\/video\/\d+\/?$/.test(path)) return "vod";
      return "";
    };
    const stop = () => {
      current?.dispose?.();
      current = null;
    };
    const tick = () => {
      if (!extensionAlive()) {
        win.clearInterval(timer);
        stop();
        return;
      }
      if (!loaded) return;
      const kind = pageKind();
      const want = kind && (kind === "window" || enabled[kind]) && !badgeMoaPresent() ? kind : "";
      if ((current?.kind || "") === want) return;
      stop();
      // 옛 판 배지 모아 챗이 나중에 뜨면 다음 확인 때 want 가 비어 걷힌다.
      if (!want) return;
      const dispose = createRoleHighlighter(win, want === "vod"
        ? { rootSelector: "aside#vod-aside", vod: true, pillPlacement: "buttons", dockStorageKey: "cheeseBadgeChatPanel", commands: true }
        : { rootSelector: "aside#aside-chatting", dockStorageKey: "cheeseBadgeChatPanel", windowMode: want === "window",
          commands: want !== "window" });
      current = { kind: want, dispose };
    };
    storage?.local
      ?.get([LIVE_KEY, VOD_KEY])
      .then((values) => {
        enabled.live = values?.[LIVE_KEY] === true;
        enabled.vod = values?.[VOD_KEY] === true;
        loaded = true;
        tick();
      })
      .catch(() => {});
    storage?.onChanged?.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes[LIVE_KEY]) enabled.live = changes[LIVE_KEY].newValue === true;
      if (changes[VOD_KEY]) enabled.vod = changes[VOD_KEY].newValue === true;
      if (changes[LIVE_KEY] || changes[VOD_KEY]) tick();
    });
    // SPA 이동·배지 모아 챗 등장은 1초마다 본다(주소 문자열 비교와 속성 하나 읽기뿐이다).
    const timer = win.setInterval(tick, 1000);
    win.addEventListener("pagehide", () => {
      win.clearInterval(timer);
      stop();
    }, { once: true });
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
  // ⚠ 예전에는 주소 쿼리만 봐서, 칸 설정이 세션 저장소로 옮겨 간 뒤 채팅 칸에서 켜지지 않았다.
  const params = multiviewFrameParams();
  if (
    params.get("cheeseMultiChat") !== "1" ||
    !/^\/live\/[0-9a-f]{32}\/chat\/?$/i.test(win.location.pathname)
  )
    return;

  // 멀티뷰 채팅 칸: 치지직 페이지 위 멀티뷰가 되면서 배지 모아 챗(/live/*/chat* all_frames)도 칸에
  // 들어온다. 표식이 있으면 처음부터 켜지 않고, 옛 판이면 칸이 뜬 뒤 BADGE_MOA_DECIDE_MS 동안만
  // 뿌리가 생기는지 본다. ⚠ 계속 감시하지 않는다. 판정 뒤에 그 확장을 켜고 끈 것은 채팅 칸이 다시 뜰 때
  // (채널 변경·재연결) 반영된다.
  const BADGE_MOA_CHECK_MS = 1000;
  const BADGE_MOA_DECIDE_MS = 20000;
  // 멀티뷰 채팅 칸의 배지 채팅 모아보기 켜고 끄기(설정·채팅 더보기 메뉴, 기본 켬).
  const MULTIVIEW_ENABLED_KEY = "cheeseMultiviewBadgeChat";
  let multiviewEnabled = null; // 저장값을 읽기 전 null
  let badgeMoaYielded = false;
  const badgeMoaStartedAt = Date.now();
  let disposeHighlighter = null;
  let badgeMoaTimer = 0;
  const stopBadgeMoaCheck = () => {
    if (badgeMoaTimer) win.clearInterval(badgeMoaTimer);
    badgeMoaTimer = 0;
  };
  const stopHighlighter = () => {
    disposeHighlighter?.();
    disposeHighlighter = null;
  };
  const startHighlighter = () => {
    if (disposeHighlighter || badgeMoaYielded || multiviewEnabled !== true || badgeMoaPresent()) return;
    // 채팅 더보기 메뉴 옆 패널의 보기 위치(팝업/위·아래 패널) 명령도 받는다.
    disposeHighlighter = createRoleHighlighter(win, { commands: true });
  };
  const checkBadgeMoa = () => {
    const elapsed = Date.now() - badgeMoaStartedAt;
    if (badgeMoaPresent()) {
      badgeMoaYielded = true;
      stopHighlighter();
      stopBadgeMoaCheck();
      return;
    }
    startHighlighter();
    if (elapsed >= BADGE_MOA_DECIDE_MS) stopBadgeMoaCheck();
  };
  if (win.document.documentElement?.hasAttribute(BADGE_MOA_MARK_ATTR)) return;
  try {
    const local = globalThis.chrome?.storage?.local;
    // 저장소를 못 읽으면 기본(켬)으로 둔다. ⚠ 안 정하면 영영 켜지지 않는다.
    if (typeof local?.get !== "function") multiviewEnabled = true;
    else local.get(MULTIVIEW_ENABLED_KEY).then((values) => {
      multiviewEnabled = values?.[MULTIVIEW_ENABLED_KEY] !== false;
      startHighlighter(); // 저장값을 읽자마자 켠다(양보했으면 켜지 않는다)
    }).catch(() => {
      multiviewEnabled = true;
      startHighlighter();
    });
    globalThis.chrome?.storage?.onChanged?.addListener((changes, area) => {
      if (area !== "local" || !changes[MULTIVIEW_ENABLED_KEY]) return;
      multiviewEnabled = changes[MULTIVIEW_ENABLED_KEY].newValue !== false;
      if (multiviewEnabled) startHighlighter();
      else stopHighlighter();
    });
  } catch {
    multiviewEnabled = true;
  }
  badgeMoaTimer = win.setInterval(checkBadgeMoa, BADGE_MOA_CHECK_MS);
  win.addEventListener("pagehide", stopBadgeMoaCheck, { once: true });
  startHighlighter(); // 저장소가 없어 기본(켬)으로 정했으면 바로 켠다
})();

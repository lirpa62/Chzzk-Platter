// 치즈 플래터 - 수신함 '알림' 탭의 커뮤니티 새 글 펼쳐 읽기
// 치지직 알림은 글을 200자까지만 보내고 화면에는 한 줄만 보인다(2026-12-25 실측). 커뮤니티 새 글 알림 오른쪽에 펼치기
// 단추를 두고, 누르면 그 자리에서 글 전체·이미지·스티커·버프 수·댓글 수를 보여 준다.
//
// 어느 글인지는 MAIN world 의 inboxNotifyType.js 가 li 에 붙인 data-cheese-noti-post="채널/글 번호" 로 안다.
// 글은 펼칠 때 하나씩만 받는다(단건 API, 이 문서 출처를 허용한다). 알림 읽음 상태는 건드리지 않는다.
// ⚠ 단추와 글은 치지직 링크(a) 바깥에 둔다. 치지직은 a 의 클릭으로 글 페이지를 열어서, 안에 두면 이동까지 일어난다.
(() => {
  "use strict";

  if (location.hostname !== "game.naver.com" || location.pathname !== "/notify") return;

  const FEATURE_HIDDEN_KEY = "cheeseFeatureHidden";
  const MASTER_ENABLED_KEY = "cheeseMasterEnabled";
  const ON_ATTR = "data-cheese-noti-expand"; // inboxNotifyType.js 가 이걸 보고 글 번호를 붙인다
  const POST_ATTR = "data-cheese-noti-post";
  const OPEN_ATTR = "data-cheese-post-open"; // 펼친 li: 상태(loading·ready·gone·failed)
  const INLINE_ATTR = "data-cheese-post-inline"; // 글을 한 줄 미리보기 자리에서 이어 보여 주는 li. CSS 가 본다
  const LIFT_VAR = "--cheese-noti-post-lift"; // 치지직 줄 아래끝에서 미리보기 줄 위끝까지(px)
  const POST_RE = /^([0-9a-f]{32})\/(\d{1,20})$/;
  const API_PREFIX = "https://apis.naver.com/nng_main/nng_comment_api/v1/type/CHANNEL_POST/id";
  const REQUEST_TIMEOUT_MS = 12000;
  const TEXT_MAX = 50000;
  const ATTACHMENT_MAX = 10;
  const IMAGE_MESSAGE_SOURCE = "cheese-inbox-community-image"; // content.js 가 받아 바깥 페이지에서 크게 보여 준다
  // 치지직 글 화면이 링크로 만드는 주소와 같은 모양.
  const URL_RE = /https?:\/\/(?:www\.)?[-a-zA-Z0-9@:%._+~#=]{2,256}\.[a-z]{1,63}\b(?:[-a-zA-Z0-9@:%_+.~#()?&/=]*)/g;

  const isDark = new URLSearchParams(location.search).get("theme") === "dark";

  let enabled = false;
  let observer = null;
  let bodySeq = 0;
  const posts = new Map(); // "채널/글 번호" → { state, post }. 이 화면에서 다시 펼치면 받아 둔 것을 쓴다
  const openPosts = new Set();

  // ── 글 받기 ──────────────────────────────────────────────────────────────
  function toCount(value) {
    const n = Math.floor(Number(value));
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  // 본문은 일반 글이다(태그가 아닌 '<' 도 쓴다). 태그로 읽지 않고 쓴 그대로 두며, 치지직처럼 문자 참조만 되돌린다.
  function normalizeText(raw) {
    const chars = { amp: "&", lt: "<", gt: ">", quot: '"' };
    return String(raw || "")
      .replace(/&(?:(amp|lt|gt|quot)|#0*39);/g, (_, name) => (name ? chars[name] : "'"))
      .replace(/\u00a0/g, " ")
      .replace(/\r\n?/g, "\n")
      .trim()
      .slice(0, TEXT_MAX);
  }

  function normalizeAttachment(raw) {
    const type = String(raw?.attachType || "").toUpperCase();
    if (type !== "PHOTO" && type !== "STICKER") return null;
    let url;
    try {
      url = new URL(String(raw?.attachValue || "").trim());
    } catch {
      return null;
    }
    if (url.protocol !== "https:") return null;
    let extra = {};
    try {
      extra = (typeof raw?.extraJson === "string" ? JSON.parse(raw.extraJson) : raw?.extraJson) || {};
    } catch {}
    const size = (value) => Math.min(20000, toCount(value));
    // 사진 원본은 0.6~1MB 라, 펼친 글에는 치지직도 쓰는 폭 640 그림을 쓴다(170~370KB). 크게 볼 때만 원본.
    let thumb = url.href;
    if (type === "PHOTO" && url.hostname.endsWith(".pstatic.net") && !/\.gif$/i.test(url.pathname)) {
      thumb = `${url.origin}${url.pathname}?type=w640`;
    }
    return { type, url: url.href, thumb, width: size(extra.width), height: size(extra.height) };
  }

  // 결과: { state: "ready", post } · { state: "gone" }(지워졌거나 볼 수 없는 글) · { state: "failed" }(다시 시도할 수 있음)
  async function fetchPost(key) {
    const match = POST_RE.exec(key);
    if (!match) return { state: "failed" };
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch(`${API_PREFIX}/${match[1]}/comments/${match[2]}`, {
        credentials: "include",
        headers: { accept: "application/json" },
        signal: controller.signal,
      });
      // 지워진 글과 없는 글은 둘 다 404 에 코드 40001 이다(실측).
      if (response.status === 404) return { state: "gone" };
      if (!response.ok) return { state: "failed" };
      const content = (await response.json())?.content;
      const comment = content?.comment;
      if (!comment) return { state: "failed" };
      if (comment.deleted === true) return { state: "gone" };
      return {
        state: "ready",
        post: {
          text: normalizeText(comment.content),
          attachments: (Array.isArray(comment.attaches) ? comment.attaches : [])
            .map(normalizeAttachment)
            .filter(Boolean)
            .slice(0, ATTACHMENT_MAX),
          buffCount: toCount(content.buffNerf?.buffCount),
          commentCount: toCount(comment.childObjectCount),
        },
      };
    } catch {
      return { state: "failed" };
    } finally {
      clearTimeout(timer);
    }
  }

  async function loadPost(key) {
    posts.set(key, { state: "loading" });
    paintPost(key);
    const result = await fetchPost(key);
    if (!enabled) return;
    posts.set(key, result);
    paintPost(key);
  }

  // ── 그리기 ────────────────────────────────────────────────────────────────
  function escapeHtml(value) {
    return String(value || "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function icon(path) {
    return (
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
      `stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`
    );
  }
  const CHEVRON_ICON = icon('<path d="m6 9 6 6 6-6"/>');
  // lucide arrow-big-up / message-circle
  const BUFF_ICON = icon(
    '<path d="M9 18v-6H5a1 1 0 0 1-.7-1.7l7-7a1 1 0 0 1 1.4 0l7 7A1 1 0 0 1 19 12h-4v6a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1Z"/>',
  );
  const COMMENT_ICON = icon('<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22z"/>');

  // 글자는 모두 이스케이프하고 주소만 링크로 바꾼다.
  function textHtml(text) {
    let html = "";
    let last = 0;
    for (const match of text.matchAll(URL_RE)) {
      const url = escapeHtml(match[0]);
      html += `${escapeHtml(text.slice(last, match.index))}<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`;
      last = match.index + match[0].length;
    }
    return html + escapeHtml(text.slice(last));
  }

  function attachmentsHtml(attachments) {
    if (!attachments.length) return "";
    const items = attachments.map((item) => {
      const sticker = item.type === "STICKER";
      const ratio = !sticker && item.width && item.height ? ` style="aspect-ratio:${item.width}/${item.height}"` : "";
      const image =
        `<img class="${sticker ? "is-sticker" : "is-photo"}" src="${escapeHtml(item.thumb)}" ` +
        `data-original="${escapeHtml(item.url)}" alt="${sticker ? "스티커" : "첨부 이미지"}"${ratio}>`;
      if (sticker) return image;
      return `<button type="button" class="cheese-noti-post-photo" data-image-url="${escapeHtml(item.url)}" aria-label="첨부 이미지 확대 보기" title="이미지 확대">${image}</button>`;
    });
    return `<div class="cheese-noti-post-attachments">${items.join("")}</div>`;
  }

  // 0 인 항목은 그리지 않는다. date 는 글이 치지직 날짜 줄을 덮을 때만 온다.
  function statsHtml(post, date) {
    const stat = (count, name, svg) =>
      count
        ? `<span class="cheese-noti-post-stat">${svg}<span class="cheese-noti-post-a11y">${name} </span>${count.toLocaleString("ko-KR")}</span>`
        : "";
    const html =
      (date ? `<span class="cheese-noti-post-date">${escapeHtml(date)}</span>` : "") +
      stat(post.buffCount, "버프", BUFF_ICON) +
      stat(post.commentCount, "댓글", COMMENT_ICON);
    return html ? `<div class="cheese-noti-post-stats">${html}</div>` : "";
  }

  function bodyHtml({ state, post }, date) {
    if (state === "loading") {
      return '<div class="cheese-noti-post-skeleton" role="status" aria-label="글을 불러오는 중"><i></i><i></i><i></i></div>';
    }
    if (state === "gone") {
      return '<div class="cheese-noti-post-note" role="status">지워졌거나 볼 수 없는 글입니다.</div>';
    }
    if (state === "failed") {
      return (
        '<div class="cheese-noti-post-note" role="status"><span>글을 불러오지 못했습니다.</span>' +
        '<button type="button" class="cheese-noti-post-retry">다시 시도</button></div>'
      );
    }
    return (
      (post.text ? `<p class="cheese-noti-post-text">${textHtml(post.text)}</p>` : "") +
      attachmentsHtml(post.attachments) +
      (post.text || post.attachments.length ? "" : '<div class="cheese-noti-post-note">여기서 보여 줄 수 없는 글입니다. 알림을 누르면 글 페이지로 갑니다.</div>') +
      statsHtml(post, date)
    );
  }

  // 글 전체를 한 줄 미리보기가 있던 자리에서 잇는다. 미리보기만 빼면 남은 두 줄(제목·날짜)이 가운데로 모이며 제목이
  // 내려갔다 → 치지직 줄은 그대로 두고(안 보이게만) 글을 그 위로 끌어올린다. 날짜는 글 끝으로 옮겨 적는다.
  // 미리보기가 없거나 숨은 화면이라 자리를 잴 수 없으면 0(글을 줄 아래에 둔다).
  function previewLift(row) {
    const text = row.querySelector(':scope > a [class*="_text_"]')?.getBoundingClientRect();
    if (!text?.height) return 0;
    const box = row.getBoundingClientRect();
    const lift = Math.round((box.bottom - text.top) * 100) / 100;
    return lift > 0 && lift < box.height ? lift : 0;
  }

  function rowDate(row) {
    const el = row.querySelector(':scope > a [class*="_description_"]');
    const parts = [...(el?.children || [])].map((part) => part.textContent.trim()).filter(Boolean);
    return parts.join(" · ") || el?.textContent.trim() || "";
  }

  function setInline(li, lift) {
    li.toggleAttribute(INLINE_ATTR, lift > 0);
    if (lift > 0) li.style.setProperty(LIFT_VAR, `${lift}px`);
    else li.style.removeProperty(LIFT_VAR);
  }

  // 작은 그림을 못 받으면 원본으로 한 번 더 받고, 그래도 안 되면 숨긴다.
  function watchImages(body) {
    body.querySelectorAll("img[data-original]").forEach((image) => {
      image.addEventListener("error", () => {
        const { original } = image.dataset;
        if (original && image.src !== original) {
          delete image.dataset.original;
          image.src = original;
        } else {
          (image.closest(".cheese-noti-post-photo") || image).hidden = true;
        }
      });
    });
  }

  function removeUi(li) {
    li.querySelectorAll(".cheese-noti-post-toggle, .cheese-noti-post-body").forEach((el) => el.remove());
    li.removeAttribute(OPEN_ATTR);
    setInline(li, 0);
  }

  // li 하나를 지금 글 번호에 맞춘다. 여러 번 불러도 바뀐 것만 고친다.
  function paintItem(li) {
    const key = li.getAttribute(POST_ATTR) || "";
    const row = li.querySelector(":scope > div:first-child"); // 치지직 줄(안에 a 하나)
    if (!enabled || !POST_RE.test(key) || !row?.querySelector(":scope > a")) {
      removeUi(li);
      return;
    }
    let toggle = row.querySelector(":scope > .cheese-noti-post-toggle");
    let body = li.querySelector(":scope > .cheese-noti-post-body");
    if (!toggle || !body) {
      removeUi(li);
      body = document.createElement("div");
      body.id = `cheese-noti-post-${(bodySeq += 1)}`;
      body.className = `cheese-noti-post-body${isDark ? " is-dark" : ""}`;
      toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = `cheese-noti-post-toggle${isDark ? " is-dark" : ""}`;
      toggle.setAttribute("aria-controls", body.id);
      toggle.innerHTML = CHEVRON_ICON;
      row.appendChild(toggle);
      li.appendChild(body);
    }
    const open = openPosts.has(key);
    const entry = posts.get(key);
    const state = (open && entry?.state) || "";
    toggle.setAttribute("aria-expanded", String(open));
    const label = open ? "커뮤니티 글 접기" : "커뮤니티 글 펼치기";
    toggle.setAttribute("aria-label", label);
    toggle.title = label;
    body.hidden = !open;
    if (open) li.setAttribute(OPEN_ATTR, state);
    else li.removeAttribute(OPEN_ATTR);
    const lift = state === "ready" && entry.post.text ? previewLift(row) : 0;
    setInline(li, lift);
    // React 가 이 li 를 다른 알림에 다시 쓰면 글 번호가 바뀐다. 그 글의 것이 아닌 내용은 남기지 않는다.
    const shown = entry && state ? `${key} ${state}${lift ? " inline" : ""}` : "";
    if (body.dataset.shown === shown || (!shown && body.dataset.shown?.startsWith(`${key} `))) return;
    body.dataset.shown = shown;
    body.innerHTML = shown ? bodyHtml(entry, lift ? rowDate(row) : "") : "";
    if (state === "ready") watchImages(body);
  }

  function paintPost(key) {
    document.querySelectorAll(`li[${POST_ATTR}="${key}"]`).forEach(paintItem);
  }

  function paintAll() {
    const items = new Set(document.querySelectorAll(`li[${POST_ATTR}]`));
    // 글 번호가 사라진 li(다른 종류의 알림이 됨)에서도 걷는다.
    document.querySelectorAll("li > .cheese-noti-post-body").forEach((body) => items.add(body.parentElement));
    items.forEach(paintItem);
  }

  // ── 누르기 ────────────────────────────────────────────────────────────────
  function togglePost(key) {
    if (openPosts.has(key)) {
      openPosts.delete(key);
      paintPost(key);
      return;
    }
    openPosts.add(key);
    const state = posts.get(key)?.state;
    if (!state || state === "failed") void loadPost(key);
    else paintPost(key);
  }

  // 같은 글의 사진을 함께 넘겨 크게 보는 화면에서 넘겨 볼 수 있게 한다.
  function openImage(photo) {
    const url = photo.dataset.imageUrl;
    if (!url) return;
    if (window.top === window) {
      window.open(url, "_blank", "noopener");
      return;
    }
    const urls = [...photo.parentElement.querySelectorAll(".cheese-noti-post-photo:not([hidden])")].map((el) => el.dataset.imageUrl);
    window.top.postMessage({ source: IMAGE_MESSAGE_SOURCE, type: "open", url, urls }, "https://chzzk.naver.com");
  }

  // 문서 캡처 단계에서 먼저 받아, 우리 단추·글을 누른 것이 치지직(React, #root) 처리기까지 가지 않게 한다.
  function onClick(event) {
    const own = event.target?.closest?.(".cheese-noti-post-toggle, .cheese-noti-post-body");
    const li = own?.closest("li");
    if (!li) return;
    event.stopPropagation();
    const key = li.getAttribute(POST_ATTR) || "";
    if (!POST_RE.test(key)) return;
    if (own.matches(".cheese-noti-post-toggle")) {
      event.preventDefault();
      togglePost(key);
      return;
    }
    const photo = event.target.closest(".cheese-noti-post-photo");
    if (photo) {
      event.preventDefault();
      openImage(photo);
    } else if (event.target.closest(".cheese-noti-post-retry")) {
      event.preventDefault();
      li.querySelector(".cheese-noti-post-toggle")?.focus({ preventScroll: true }); // 누른 단추는 곧 사라진다
      void loadPost(key);
    }
  }

  function setEnabled(next) {
    if (next === enabled) return;
    enabled = next;
    if (enabled) {
      document.documentElement.setAttribute(ON_ATTR, "");
      document.addEventListener("click", onClick, true);
      observer = new MutationObserver(paintAll);
      observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: [POST_ATTR] });
      paintAll();
    } else {
      document.documentElement.removeAttribute(ON_ATTR);
      document.removeEventListener("click", onClick, true);
      observer?.disconnect();
      observer = null;
      paintAll(); // 꺼진 상태에서는 모두 걷는다
      posts.clear();
      openPosts.clear();
    }
  }

  async function applyFlags() {
    let master = true;
    let hidden = null;
    try {
      const data = await chrome.storage.local.get([MASTER_ENABLED_KEY, FEATURE_HIDDEN_KEY]);
      master = data?.[MASTER_ENABLED_KEY] !== false;
      hidden = data?.[FEATURE_HIDDEN_KEY];
    } catch {}
    // 기본 켬(숨김 플래그가 true 일 때만 끈다).
    setEnabled(master && hidden?.inboxPostExpand !== true);
  }

  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (area === "local" && (changes[MASTER_ENABLED_KEY] || changes[FEATURE_HIDDEN_KEY])) void applyFlags();
  });

  void applyFlags();
})();

// 치지직 피버타임 모아보기(/fever-now)의 '내 피버타임 이모티콘' 전체 보기 (ISOLATED, 최상위 프레임)
// 치지직은 받은 이모티콘을 12개까지만 그림으로 보이고 나머지는 누를 수 없는 '+N' 으로 줄인다. 어느 레벨에서 무엇이 나오는지도 보이지 않는다.
// 구역 끝에 '전체 보기' 단추를 넣고, 단추나 '+N' 을 누르면 레벨별 목록을 연다. 아직 없는 것은 흐리게 하고 자물쇠를 붙인다.
//
// 실측(2026-12-24)
//  - 구역 section[aria-labelledby="fever-now-collection"] > 제목(h3 안 strong 이 '받은 수 / 전체'. 로그인했을 때만 있다) + ul + li._owned_more_
//  - 보상 목록 service/v1/emojis/fevertime-reward-emojis (로그인 없이 200): content.rewardLevelEmojis[{ rewardLevel, emojis: [{ emojiId, imageUrl }] }]
//    레벨 1~4 는 5개씩, 5~9 는 2개씩, 10~50 은 하나씩 모두 71개. 그림은 112×112.
//  - 받은 이모티콘: 치지직과 같이 service/v1/channels/<내 userIdHash>/emoji-packs 의 fevertimeEmojiPacks[].emojis
(() => {
  "use strict";

  const API = "https://api.chzzk.naver.com/service/v1";
  const REWARD_API = `${API}/emojis/fevertime-reward-emojis`;
  const HASH_RE = /^[0-9a-f]{32}$/i;
  const list = (value) => (Array.isArray(value) ? value : []);
  const count = (value) => (Number.isInteger(Number(value)) && Number(value) > 0 ? Number(value) : 0);

  // 그림 주소는 네이버 이미지 서버의 https 만 쓴다.
  function imageUrl(value) {
    try {
      const url = new URL(String(value || ""));
      return url.protocol === "https:" && /(^|\.)pstatic\.net$/.test(url.hostname) ? url.href : "";
    } catch {
      return "";
    }
  }

  const emojiOf = (raw) => ({ id: String(raw?.emojiId || ""), url: imageUrl(raw?.imageUrl || raw?.emojiImageUrl || raw?.emojiUrl) });
  const usable = ({ id, url }) => Boolean(id && url);

  // 보상 응답 → [{ id, url, level }] 레벨 순. 모르는 모양이면 null.
  function parseRewards(body) {
    const levels = body?.content?.rewardLevelEmojis;
    if (!Array.isArray(levels)) return null;
    const found = new Map();
    for (const entry of levels) {
      const level = count(entry?.rewardLevel);
      if (!level) continue;
      for (const emoji of list(entry.emojis).map(emojiOf).filter(usable)) if (!found.has(emoji.id)) found.set(emoji.id, { ...emoji, level });
    }
    return found.size ? [...found.values()].sort((a, b) => a.level - b.level) : null;
  }

  // 이모티콘 팩 응답 → 받은 이모티콘 [{ id, url }]. 받은 것이 없으면 빈 목록, 모르는 모양이면 null.
  function parseOwned(body) {
    const content = body?.content;
    if (!content || typeof content !== "object") return null;
    return [...new Map(list(content.fevertimeEmojiPacks).flatMap((pack) => list(pack?.emojis)).map(emojiOf).filter(usable).map((emoji) => [emoji.id, emoji])).values()];
  }

  // 화면에 보일 묶음. filter: all | owned | missing
  //   rows   하나씩만 있는 레벨이 시작되기 전까지 레벨마다 한 줄 { level, items, owned, total }
  //   grid   그 뒤의 레벨을 한데 모은 격자 { from, to, items, owned, total }
  //   extra  받았지만 지금 보상 목록에는 없는 것(보상이 바뀐 경우)
  function group(rewards, ownedList, filter = "all") {
    const owned = new Set(ownedList.map(({ id }) => id));
    const all = rewards.map((emoji) => ({ ...emoji, owned: owned.has(emoji.id) }));
    const sizes = new Map();
    for (const { level } of all) sizes.set(level, (sizes.get(level) || 0) + 1);
    const lastMany = Math.max(0, ...[...sizes].filter(([, size]) => size > 1).map(([level]) => level));
    const show = (items) => items.filter((emoji) => filter === "all" || emoji.owned === (filter === "owned"));
    const part = (items) => ({ items: show(items), owned: items.filter((emoji) => emoji.owned).length, total: items.length });
    const single = all.filter(({ level }) => level > lastMany);
    const known = new Set(all.map(({ id }) => id));
    return {
      total: all.length,
      owned: all.filter((emoji) => emoji.owned).length,
      rows: [...sizes.keys()].filter((level) => level <= lastMany)
        .map((level) => ({ level, ...part(all.filter((emoji) => emoji.level === level)) })).filter(({ items }) => items.length),
      grid: { from: single[0]?.level || 0, to: single.at(-1)?.level || 0, ...part(single) },
      extra: filter === "missing" ? [] : ownedList.filter(({ id }) => !known.has(id)).map((emoji) => ({ ...emoji, level: 0, owned: true })),
    };
  }

  // 이 레벨에서 끝나면 나오는 보상. all = 전부, items = 아직 없는 것(보유를 모르면 전부), owned = 가진 수(모르면 null).
  function rewardOf(rewardList, ownedList, level) {
    const all = list(rewardList).filter((emoji) => emoji.level === level);
    if (!all.length) return null;
    if (!ownedList) return { level, total: all.length, owned: null, items: all, all };
    const ids = new Set(ownedList.map(({ id }) => id));
    const items = all.filter(({ id }) => !ids.has(id));
    return { level, total: all.length, owned: all.length - items.length, items, all };
  }

  // ── 조회(전체 보기와 사이드바 피버타임 미리보기가 함께 쓴다) ──────────────
  const OWNED_CACHE_MS = 5 * 60 * 1000; // 미리보기는 자주 열려 받은 이모티콘을 이만큼 다시 쓴다
  let rewards = null; // 이 탭에서 한 번 받으면 그대로 쓴다
  let owned = null;
  let ownedAt = 0;
  let ownedAccount = "";

  const accountId = () => {
    try {
      const id = String(localStorage.getItem("userStatus.idhash") || "").replace(/"/g, "");
      return HASH_RE.test(id) ? id.toLowerCase() : "";
    } catch {
      return "";
    }
  };

  async function getJson(url, credentials) {
    const response = await fetch(url, { credentials, headers: { accept: "application/json" }, signal: AbortSignal.timeout(8000) });
    return response.ok ? response.json() : null;
  }

  // 받은 이모티콘은 피버타임이 끝날 때마다 늘 수 있어 열 때마다 새로 받는다.
  async function load() {
    const account = accountId();
    if (!account) return false;
    const [nextRewards, nextOwned] = await Promise.all([
      rewards || getJson(REWARD_API, "omit").then(parseRewards).catch(() => null),
      getJson(`${API}/channels/${account}/emoji-packs`, "include").then(parseOwned).catch(() => null),
    ]);
    rewards = nextRewards;
    owned = nextOwned;
    ownedAt = nextOwned ? Date.now() : 0;
    ownedAccount = account;
    return Boolean(rewards && owned);
  }

  // 미리보기용. 로그인하지 않았거나 받은 이모티콘을 알 수 없으면 owned 는 null 이다.
  async function loadForPreview({ maxAgeMs = OWNED_CACHE_MS } = {}) {
    const account = accountId();
    if (!account) {
      rewards ||= await getJson(REWARD_API, "omit").then(parseRewards).catch(() => null);
      return { rewards, owned: null };
    }
    const before = account === ownedAccount ? owned : null;
    if (!before || Date.now() - ownedAt >= maxAgeMs) await load();
    return { rewards, owned: owned || before }; // 다시 받지 못하면 보이던 수를 그대로 둔다
  }

  globalThis.CheeseFeverEmoji = Object.freeze({ parseRewards, parseOwned, group, rewardOf, loadForPreview });
  if (typeof document === "undefined" || globalThis.top !== globalThis) return;

  // ── 화면 ────────────────────────────────────────────────────────────────
  const MASTER_ENABLED_KEY = "cheeseMasterEnabled";
  const FEATURE_HIDDEN_KEY = "cheeseFeatureHidden";
  const FEATURE = "feverEmojiBook";
  const PAGE_PATH = "/fever-now";
  const SECTION = 'section[aria-labelledby="fever-now-collection"]';
  const BUTTON_CLASS = "cheese-fe-open";
  const POPOVER_ID = "cheese-fever-emoji";
  const ROUTE_CHECK_MS = 700; // 주소가 바뀌었는지만 본다
  const BIG_PX = 136; // 크게 볼 때 한 변(그림 112px 이 거의 원래 크기로 보인다)
  const CELL_PX = 40;
  const LOCK =
    '<svg class="cheese-fe-lock" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
  const CLOSE =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5 5 19"/></svg>';
  const FILTERS = [["all", "전체"], ["owned", "보유"], ["missing", "아직 없음"]];

  let enabled = false;
  let onPage = false;
  let filter = "all";
  let loadToken = 0;

  const escapeText = (value) => String(value).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
  const popoverEl = () => document.getElementById(POPOVER_ID);
  const buttonEl = () => document.querySelector(`.${BUTTON_CLASS}`);

  function cellHtml(emoji, label) {
    const name = emoji.level ? `LV.${emoji.level}` : "지난 보상";
    return (
      `<span class="cheese-fe-item${emoji.owned ? "" : " is-missing"}">` +
      `<button type="button" class="cheese-fe-cell" data-fe-emoji aria-pressed="false" aria-label="${name} 이모티콘 ${emoji.owned ? "보유" : "아직 없음"}, 크게 보기">` +
      `<span class="cheese-fe-plate"><img src="${escapeText(emoji.url)}" alt="" width="32" height="32" draggable="false">${emoji.owned ? "" : LOCK}</span></button>` +
      `${label ? `<span class="cheese-fe-label" aria-hidden="true">${name}</span>` : ""}</span>`
    );
  }

  function render(popover) {
    const view = group(rewards, owned, filter);
    const counts = { all: view.total, owned: view.owned, missing: view.total - view.owned };
    popover.querySelector("[data-fe-count]").textContent = `${view.owned} / ${view.total}`;
    popover.querySelector("[data-fe-filters]").innerHTML = FILTERS.map(([id, text]) =>
      `<button type="button" class="cheese-fe-chip" data-fe-filter="${id}" aria-pressed="${filter === id}">${text} ${counts[id]}</button>`).join("");
    const title = (text, part) => `<div class="cheese-fe-group">${text}<span>${part.owned} / ${part.total}</span></div>`;
    const grid = (items, label) => `<div class="cheese-fe-grid">${items.map((emoji) => cellHtml(emoji, label)).join("")}</div>`;
    const html =
      view.rows.map((row) =>
        `<div class="cheese-fe-row"><b>LV.${row.level}</b><div>${row.items.map((emoji) => cellHtml(emoji, false)).join("")}</div><span>${row.owned} / ${row.total}</span></div>`).join("") +
      (view.grid.items.length ? title(`LV.${view.grid.from}~${view.grid.to}`, view.grid) + grid(view.grid.items, true) : "") +
      (view.extra.length ? `<div class="cheese-fe-group">지금 보상 목록에 없는 이모티콘<span>${view.extra.length}</span></div>${grid(view.extra, false)}` : "");
    const box = popover.querySelector("[data-fe-list]");
    box.innerHTML = html || `<p class="cheese-fe-empty">${filter === "owned" ? "아직 받은 이모티콘이 없습니다." : "모든 이모티콘을 받았습니다."}</p>`;
    box.scrollTop = 0;
  }

  async function show(popover) {
    const token = ++loadToken;
    const box = popover.querySelector("[data-fe-list]");
    box.setAttribute("aria-busy", "true");
    box.innerHTML = '<p class="cheese-fe-empty" role="status">불러오는 중입니다.</p>';
    const ok = await load();
    if (token !== loadToken || !popover.isConnected) return;
    box.removeAttribute("aria-busy");
    if (ok) render(popover);
    else box.innerHTML = '<p class="cheese-fe-empty">이모티콘을 불러오지 못했습니다.<button type="button" class="cheese-fe-chip" data-fe-retry>다시 시도</button></p>';
  }

  // 구역 바로 아래 오른쪽 끝에 맞춘다. 아래가 좁으면 화면 안으로 올린다.
  function place() {
    const popover = popoverEl();
    const section = document.querySelector(SECTION);
    if (!popover || !section) return;
    const rect = section.getBoundingClientRect();
    const width = popover.offsetWidth;
    const viewWidth = document.documentElement.clientWidth;
    popover.style.left = `${Math.max(8, Math.min(rect.right - width, viewWidth - width - 8))}px`;
    popover.style.top = `${Math.max(8, Math.min(rect.bottom + 8, window.innerHeight - popover.offsetHeight - 8))}px`;
  }

  function open() {
    if (popoverEl()) return;
    filter = "all";
    const popover = document.createElement("div");
    popover.id = POPOVER_ID;
    popover.setAttribute("role", "dialog");
    popover.setAttribute("aria-label", "피버타임 이모티콘 전체 보기");
    popover.innerHTML =
      `<div class="cheese-fe-head"><strong>피버타임 이모티콘</strong><em data-fe-count></em><button type="button" class="cheese-fe-close" data-fe-close aria-label="닫기">${CLOSE}</button></div>` +
      '<div class="cheese-fe-filters" data-fe-filters></div><div class="cheese-fe-list" data-fe-list></div>';
    document.body.appendChild(popover);
    buttonEl()?.setAttribute("aria-expanded", "true");
    place();
    void show(popover);
  }

  function close({ focus = false } = {}) {
    loadToken += 1;
    popoverEl()?.remove();
    buttonEl()?.setAttribute("aria-expanded", "false");
    if (focus) buttonEl()?.focus({ preventScroll: true });
  }

  function shrink() {
    const big = popoverEl()?.querySelector('[data-fe-emoji][aria-pressed="true"]');
    big?.setAttribute("aria-pressed", "false");
    return big || null;
  }

  // 누른 이모티콘은 제자리에서 커진다. 목록 밖으로 잘리지 않게 가운데를 얼마나 옮길지 정한다.
  function aim(cell) {
    const box = cell.closest("[data-fe-list]");
    const view = box.getBoundingClientRect();
    const rect = cell.getBoundingClientRect();
    const half = BIG_PX / 2 + 6;
    const shift = (center, from, size) => Math.max(from + half, Math.min(center, from + size - half)) - center;
    const x = Math.round(shift(rect.left + rect.width / 2, view.left, box.clientWidth));
    const y = Math.round(shift(rect.top + rect.height / 2, view.top, box.clientHeight));
    cell.style.setProperty("--fe-x", `${x}px`);
    cell.style.setProperty("--fe-y", `${y}px`);
    cell.style.setProperty("--fe-scale", String(BIG_PX / CELL_PX));
  }

  function onClick(event) {
    const target = event.target;
    if (!onPage || !target?.closest) return;
    const popover = target.closest(`#${POPOVER_ID}`);
    if (!popover) {
      if (enabled && target.closest(`.${BUTTON_CLASS}, ${SECTION} li[class*="_owned_more_"]`)) {
        if (popoverEl()) close();
        else open();
      } else if (popoverEl()) close();
      return;
    }
    const cell = target.closest("[data-fe-emoji]");
    if (cell) {
      const again = cell.getAttribute("aria-pressed") === "true";
      // 자리를 먼저 재고 바꾼다(바꾼 뒤에 재면 그때마다 배치를 다시 계산한다).
      if (!again) aim(cell);
      shrink();
      if (!again) cell.setAttribute("aria-pressed", "true");
      return;
    }
    const chip = target.closest("[data-fe-filter]");
    if (target.closest("[data-fe-close]")) close({ focus: true });
    else if (target.closest("[data-fe-retry]")) void show(popover);
    else if (chip) {
      filter = chip.dataset.feFilter;
      render(popover);
      popover.querySelector(`[data-fe-filter="${filter}"]`)?.focus({ preventScroll: true });
    } else shrink();
  }

  function onKeydown(event) {
    if (event.key !== "Escape" || !popoverEl()) return;
    event.stopPropagation();
    if (!shrink()) close({ focus: true });
  }

  // 단추를 구역 끝에 둔다. 로그인하지 않았으면 치지직의 로그인 단추가 있는 자리라 넣지 않는다.
  function sync() {
    const section = enabled && onPage ? document.querySelector(SECTION) : null;
    const wanted = section?.querySelector("h3 strong") ? section : null;
    let button = buttonEl();
    if (!wanted) {
      button?.remove();
      if (popoverEl()) close();
      return;
    }
    if (button?.parentElement === wanted) return;
    button?.remove();
    button = document.createElement("button");
    button.type = "button";
    button.className = BUTTON_CLASS;
    button.textContent = "전체 보기";
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("aria-expanded", String(Boolean(popoverEl())));
    wanted.appendChild(button);
  }

  const observer = new MutationObserver(sync);
  function checkRoute() {
    const next = enabled && location.pathname.replace(/\/$/, "") === PAGE_PATH;
    if (next === onPage) return;
    onPage = next;
    if (onPage) observer.observe(document.body, { childList: true, subtree: true });
    else observer.disconnect();
    sync();
  }

  async function readSettings() {
    try {
      const data = await chrome.storage.local.get([MASTER_ENABLED_KEY, FEATURE_HIDDEN_KEY]);
      enabled = data?.[MASTER_ENABLED_KEY] !== false && data?.[FEATURE_HIDDEN_KEY]?.[FEATURE] !== false;
    } catch {
      return;
    }
    checkRoute();
    sync();
  }

  document.addEventListener("click", onClick, true);
  document.addEventListener("keydown", onKeydown, true);
  window.addEventListener("resize", place);
  window.addEventListener("scroll", (event) => {
    if (popoverEl() && !popoverEl().contains(event.target)) place();
  }, true);
  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (area === "local" && (changes[MASTER_ENABLED_KEY] || changes[FEATURE_HIDDEN_KEY])) void readSettings();
  });
  void readSettings();
  setInterval(checkRoute, ROUTE_CHECK_MS);
})();

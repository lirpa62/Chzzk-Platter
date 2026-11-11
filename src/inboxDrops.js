// 치즈 플래터 - 수신함 '드롭스' 탭
// 네이버 게임 프로필(game.naver.com/profile#drops)의 드롭스 보관함을 수신함 안에서 본다. '최신 획득'·'도전 중'
// 두 칸이며, 프로필 화면과 같은 API 두 개(GET)만 쓴다.
//
// ⚠ 읽기 전용이다. 프로필 화면의 다른 두 요청은 부르지 않는다(실측: 프로필 번들 index-*.js).
//   - PUT /drops/rewards/{no}/claim : '드롭스 신청하기' — 게임사에 보상 신청을 보낸다
//   - GET /drops/rewards/{no}/coupon-code : 쿠폰 코드 받기 — 프로필은 '드롭스 확인하기'로 상세를 열면
//     곧바로 부른다(선착순 코드)
//   그래서 확인·신청 버튼은 프로필 드롭스 화면으로 보내는 링크로만 둔다. 프로필 화면은 SPA 라 보상별 주소가 없다.
// ⚠ 커뮤니티 소식·통나무파워 탭과 같은 문서에서 돈다. 탭/섹션 id 를 분리하고, 다른 탭을 누르면 각자 자기 것만 내린다.
(() => {
  "use strict";

  if (
    location.hostname !== "game.naver.com" ||
    location.pathname !== "/notify"
  ) {
    return;
  }

  const FEATURE_HIDDEN_KEY = "cheeseFeatureHidden";
  const MASTER_ENABLED_KEY = "cheeseMasterEnabled";
  const TAB_ID = "cheese-inbox-drops-tab";
  const SECTION_ID = "cheese-inbox-drops-section";
  const API_BASE = "https://api.chzzk.naver.com/commercial/v2/drops/rewards";
  const PROFILE_DROPS_URL = "https://game.naver.com/profile#drops";
  const CHZZK_ORIGIN = "https://chzzk.naver.com";
  // 탭을 다시 열 때 이보다 오래된 목록이면 새로 받는다(탭 전환마다 요청하지 않게).
  const STALE_MS = 60 * 1000;
  // 기한이 정해지지 않은 보상은 2999-02-28 로 온다(실측) → 날짜를 쓰지 않는다.
  const NO_LIMIT_YEAR = 2999;
  const SUBTABS = [
    ["latest", "최신 획득", "claims", "claimList"],
    ["challenge", "도전 중", "challenges", "challengeList"],
  ];
  const CODE_TYPES = new Set(["CODE_FIRST_COME", "CODE_LOTTERY"]);

  const isDark = new URLSearchParams(location.search).get("theme") === "dark";
  const SKELETON = globalThis.CheeseInboxSkeleton || null;

  let enabled = false;
  let loggedIn = false;
  let active = false;
  let subtab = "latest";
  // 칸별 { items, at, error, loading }
  const lists = { latest: null, challenge: null };
  const requests = { latest: null, challenge: null };
  let observer = null;
  let ensureTimer = 0;
  let lastSignature = "";

  const escapeHtml = (value) =>
    String(value ?? "").replace(
      /[&<>"']/g,
      (ch) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[ch],
    );

  const safeUrl = (value) => {
    const text = String(value || "").trim();
    return /^https:\/\/[^\s"'<>]+$/i.test(text) ? text : "";
  };

  // 응답 시각은 시간대 없이 한국 시간으로 온다("2026-10-20 21:02:02").
  function parseKst(value) {
    const m = String(value || "").match(
      /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/,
    );
    if (!m) return NaN;
    const [, y, mo, d, h, mi, s] = m.map(Number);
    return Date.UTC(y, mo - 1, d, h - 9, mi, s || 0);
  }

  // 프로필 화면처럼 보는 사람의 시간대로 'YYYY.MM.DD' 를 쓴다.
  function formatDate(value) {
    const ms = parseKst(value);
    if (!Number.isFinite(ms)) return "";
    const date = new Date(ms);
    const pad = (n) => String(n).padStart(2, "0");
    return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}`;
  }

  const hasLimit = (value) => {
    const ms = parseKst(value);
    return Number.isFinite(ms) && new Date(ms).getUTCFullYear() < NO_LIMIT_YEAR;
  };
  const isPast = (value) => {
    const ms = parseKst(value);
    return Number.isFinite(ms) && Date.now() > ms;
  };

  // 프로필 화면과 같은 표기: 시간은 내림, 분은 올림. 0 을 쓸지는 자리마다 다르다.
  function formatMinutes(total, displayZero) {
    const minutes = Math.max(0, Number(total) || 0);
    const hours = Math.floor(minutes / 60);
    const rest = Math.ceil(minutes % 60);
    const parts = [];
    if (hours > 0 || displayZero) parts.push(`${hours}시간`);
    if (rest > 0 || displayZero) parts.push(`${rest}분`);
    return parts.join(" ");
  }

  const formatCount = (n) => Number(n || 0).toLocaleString("ko-KR");

  // ── 표시 규칙(프로필 드롭스 화면과 같게) ────────────────────────────────
  // 반환: { date, status: { kind: 'link'|'watch'|'dim'|'done', label }, soldOut, extra }
  function describe(item, kind) {
    const latest = kind === "latest";
    const type = item.rewardType;
    const isCode = CODE_TYPES.has(type);
    const campaign = item.campaign || {};
    const soldOut =
      !latest && type === "CODE_FIRST_COME" && item.codeRemainingCount === 0;
    const closed = campaign.state === "TERMINATED" || soldOut;
    const remaining = `${formatMinutes(
      Math.max((item.conditionForMinutes || 0) - (item.accumWatchMinutes || 0), 0),
      true,
    )} 남음`;
    const until = (value, word) =>
      hasLimit(value) ? `<em>${escapeHtml(formatDate(value))}</em>까지 ${word}` : "";
    const watch = { kind: "watch", label: "드롭스 방송 보러가기" };
    const ended = { kind: "dim", label: "도전 마감" };

    let date = "";
    let status = null;
    if (isCode) {
      if (latest) {
        date = until(item.codeEndDate, "사용 가능");
        status = isPast(item.codeEndDate)
          ? { kind: "dim", label: "사용 기간 만료" }
          : { kind: "link", label: "드롭스 확인하기" };
      } else if (type === "CODE_LOTTERY") {
        if (item.challengeStatus === "IN_PROGRESS") date = escapeHtml(remaining);
        else if (item.challengeStatus === "DRAWING_WAITING") date = "추첨 대기중";
        status =
          item.challengeStatus === "NOT_WON"
            ? { kind: "dim", label: "미당첨" }
            : item.challengeStatus === "DRAWING_WAITING"
              ? watch
              : closed
                ? ended
                : watch;
      } else {
        date = closed ? "" : escapeHtml(remaining);
        status = closed ? ended : watch;
      }
    } else if (type === "IN_APP") {
      const state = item.fulfillmentState;
      if (latest) {
        if (state !== "REQUESTED") date = until(campaign.claimEndDate, "신청 가능");
        status =
          state === "COMPLIED"
            ? isPast(campaign.claimEndDate)
              ? { kind: "dim", label: "신청 기간 만료" }
              : { kind: "link", label: "드롭스 신청하기" }
            : state === "REQUESTED"
              ? { kind: "done", label: "드롭스 신청 완료" }
              : closed
                ? ended
                : watch;
      } else {
        date = closed ? "" : escapeHtml(remaining);
        status = closed ? ended : watch;
      }
    }

    let extra = "";
    if (
      isCode &&
      !latest &&
      Number.isFinite(item.codeRemainingCount) &&
      Number.isFinite(item.codeTotalCount)
    ) {
      extra =
        (type === "CODE_FIRST_COME"
          ? `<em>${formatCount(item.codeRemainingCount)}개 남음</em> / `
          : "") + `총 ${formatCount(item.codeTotalCount)}개`;
    }
    return { date, status, soldOut, extra };
  }

  function watchUrl(item) {
    const type = encodeURIComponent(String(item.categoryType || ""));
    const id = encodeURIComponent(String(item.categoryId || ""));
    const no = encodeURIComponent(String(item.campaignNo ?? item.campaign?.campaignNo ?? ""));
    if (!type || !id) return CHZZK_ORIGIN;
    return `${CHZZK_ORIGIN}/category/${type}/${id}/lives#drops_${no}`;
  }

  function statusHtml(item, status) {
    if (!status) return "";
    const label = escapeHtml(status.label);
    if (status.kind === "link") {
      // 확인(쿠폰 코드)·신청은 프로필 드롭스 화면에서 한다(읽기 전용 — 머리말 참고).
      return `<a class="cheese-inbox-drops-status is-highlight" href="${PROFILE_DROPS_URL}" target="_blank" rel="noreferrer">${label}</a>`;
    }
    if (status.kind === "watch") {
      // 수신함 알림처럼 지금 탭에서 방송 목록으로 옮긴다.
      return `<a class="cheese-inbox-drops-status is-highlight" href="${escapeHtml(watchUrl(item))}" target="_top">${label}</a>`;
    }
    if (status.kind === "done") {
      return `<em class="cheese-inbox-drops-status is-done"><i aria-hidden="true"></i>${label}</em>`;
    }
    return `<em class="cheese-inbox-drops-status is-dimmed">${label}</em>`;
  }

  function itemHtml(item, kind) {
    const { date, status, soldOut, extra } = describe(item, kind);
    const image = safeUrl(item.imageUrl);
    const condition = formatMinutes(item.conditionForMinutes, false);
    return (
      `<li class="cheese-inbox-drops-item">` +
      `<span class="cheese-inbox-drops-thumb">` +
      (image ? `<img src="${escapeHtml(image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : "") +
      (soldOut ? `<span class="cheese-inbox-drops-soldout">조기<br>소진</span>` : "") +
      `</span>` +
      `<span class="cheese-inbox-drops-info">` +
      `<em class="cheese-inbox-drops-category">${escapeHtml(item.categoryValue || "")}</em>` +
      `<strong class="cheese-inbox-drops-name">${escapeHtml(item.title || "")}</strong>` +
      (condition
        ? `<span class="cheese-inbox-drops-desc">드롭스 방송 ${escapeHtml(condition)} 시청</span>`
        : "") +
      (kind === "latest" && item.createdDate
        ? `<span class="cheese-inbox-drops-desc is-subtle">${escapeHtml(formatDate(item.createdDate))} 달성</span>`
        : "") +
      (extra ? `<span class="cheese-inbox-drops-desc is-subtle">${extra}</span>` : "") +
      `</span>` +
      `<span class="cheese-inbox-drops-side">` +
      (date ? `<span class="cheese-inbox-drops-date">${date}</span>` : "") +
      statusHtml(item, status) +
      `</span>` +
      `</li>`
    );
  }

  // ── 받기 ────────────────────────────────────────────────────────────
  async function fetchList(kind, { force = false } = {}) {
    const entry = SUBTABS.find(([key]) => key === kind);
    if (!entry) return;
    const current = lists[kind];
    if (!force && current && !current.error && Date.now() - current.at < STALE_MS) return;
    if (requests[kind]) return requests[kind];
    const [, , path, field] = entry;
    lists[kind] = { ...(current || {}), loading: true, error: "" };
    render();
    requests[kind] = (async () => {
      try {
        const res = await fetch(`${API_BASE}/${path}`, { credentials: "include" });
        const json = res.ok ? await res.json() : null;
        const items = json?.content?.[field];
        if (!Array.isArray(items)) throw new Error(`HTTP ${res.status}`);
        lists[kind] = { items: items.filter((it) => it && typeof it === "object"), at: Date.now(), loading: false, error: "" };
      } catch {
        lists[kind] = { ...(current || {}), at: 0, loading: false, error: "드롭스 목록을 불러오지 못했습니다." };
      } finally {
        requests[kind] = null;
        render();
      }
    })();
    return requests[kind];
  }

  // ── 그리기 ──────────────────────────────────────────────────────────
  function harvestTabFont(section) {
    const tab = document.querySelector(
      "#root [role='tab']:not([id^='cheese-inbox-'])",
    );
    const font = tab ? getComputedStyle(tab).fontFamily : "";
    if (font) section.style.setProperty("--cheese-inbox-tab-font", font);
  }

  const SKELETON_ROWS =
    `<div class="cheese-inbox-drops-skeleton" aria-hidden="true">` +
    `<span><i></i><b><em></em><em></em><em></em></b></span>`.repeat(5) +
    `</div>`;

  function bodyHtml() {
    const state = lists[subtab];
    if (!state || (state.loading && !state.items)) return SKELETON_ROWS;
    if (state.error && !state.items) {
      return (
        `<div class="cheese-inbox-drops-empty"><p>${escapeHtml(state.error)}</p>` +
        `<button type="button" class="cheese-inbox-drops-retry">다시 시도</button></div>`
      );
    }
    const items = state.items || [];
    if (!items.length) {
      return `<div class="cheese-inbox-drops-empty"><p>${
        subtab === "latest" ? "획득한 드롭스가 없습니다." : "도전 중인 드롭스가 없습니다."
      }</p></div>`;
    }
    return `<ul class="cheese-inbox-drops-list">${items.map((it) => itemHtml(it, subtab)).join("")}</ul>`;
  }

  function render() {
    const section = document.getElementById(SECTION_ID);
    if (!section) return;
    const state = lists[subtab];
    const sig = `${subtab}|${state?.at || 0}|${state?.loading ? 1 : 0}|${state?.error || ""}|${state?.items?.length ?? -1}`;
    if (sig === lastSignature) return;
    lastSignature = sig;
    harvestTabFont(section);
    const tabs = SUBTABS.map(
      ([key, label]) =>
        `<button type="button" class="cheese-inbox-drops-subtab" data-drops-subtab="${key}" aria-pressed="${key === subtab}">${label}</button>`,
    ).join("");
    section.innerHTML =
      `<div class="cheese-inbox-drops-bar">` +
      `<div class="cheese-inbox-drops-subtabs" role="group" aria-label="드롭스 보기">${tabs}</div>` +
      `<span class="cheese-inbox-drops-tools">` +
      `<button type="button" class="cheese-inbox-drops-refresh${state?.loading ? " is-loading" : ""}" title="새로고침" aria-label="새로고침">` +
      `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">` +
      `<path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg></button>` +
      `<a class="cheese-inbox-drops-open" href="${PROFILE_DROPS_URL}" target="_blank" rel="noreferrer" title="드롭스 보관함 열기" aria-label="드롭스 보관함 열기">` +
      `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">` +
      `<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg></a>` +
      `</span>` +
      // 프로필 드롭스 화면과 같은 안내. 최신 획득 목록은 최근 6개월 안의 것만 온다.
      (subtab === "latest"
        ? `<p class="cheese-inbox-drops-note">최근 6개월 내 획득한 내역만 노출됩니다.</p>`
        : "") +
      `</div>` +
      `<div class="cheese-inbox-drops-body">${bodyHtml()}</div>`;
    // 불러오지 못한 보상 이미지는 깨진 그림 대신 빈 원으로 둔다.
    section.querySelectorAll(".cheese-inbox-drops-thumb img").forEach((image) => {
      image.addEventListener("error", () => image.remove(), { once: true });
    });
  }

  document.addEventListener("click", (event) => {
    const target = event.target;
    const sub = target?.closest?.(`#${SECTION_ID} [data-drops-subtab]`);
    if (sub) {
      event.preventDefault();
      const next = sub.dataset.dropsSubtab;
      if (next && next !== subtab) {
        subtab = next;
        lastSignature = "";
        render();
        void fetchList(subtab);
      }
      return;
    }
    if (target?.closest?.(`#${SECTION_ID} .cheese-inbox-drops-refresh, #${SECTION_ID} .cheese-inbox-drops-retry`)) {
      event.preventDefault();
      void fetchList(subtab, { force: true });
    }
  });

  // ── 탭 붙이기·전환(통나무파워 탭과 같은 방식) ──────────────────────────
  function getNativeNodes() {
    const tabList = document.querySelector("#root [role='tablist']");
    if (!tabList) return {};
    const nativeTab = tabList.querySelector("button[role='tab']");
    let nativeSection = tabList.nextElementSibling;
    if (nativeSection?.tagName !== "SECTION") {
      nativeSection = tabList.parentElement?.querySelector(":scope > section");
    }
    return { tabList, nativeTab, nativeSection };
  }

  function applyActiveState() {
    const tab = document.getElementById(TAB_ID);
    const section = document.getElementById(SECTION_ID);
    if (!tab || !section) return;
    const { tabList, nativeSection } = getNativeNodes();
    tabList?.querySelectorAll("button[role='tab']").forEach((btn) => {
      if (btn !== tab && active) btn.setAttribute("aria-selected", "false");
    });
    tab.setAttribute("aria-selected", String(active));
    section.setAttribute("aria-hidden", String(!active));
    section.classList.toggle("is-active", active);
    nativeSection?.classList.toggle("cheese-inbox-drops-native-hidden", active);
    document.documentElement.classList.toggle("cheese-inbox-drops-active", active);
  }

  function deactivate() {
    active = false;
    const section = document.getElementById(SECTION_ID);
    if (section) {
      section.classList.remove("is-active");
      section.setAttribute("aria-hidden", "true");
    }
    document.getElementById(TAB_ID)?.setAttribute("aria-selected", "false");
    document
      .querySelectorAll(".cheese-inbox-drops-native-hidden")
      .forEach((n) => n.classList.remove("cheese-inbox-drops-native-hidden"));
    document.documentElement.classList.remove("cheese-inbox-drops-active");
  }

  // 다른 탭(치지직 기본·커뮤니티 소식·통나무파워)을 누르면 우리 탭을 내린다. 그쪽 탭들도 각자
  // 같은 방식으로 우리 탭 클릭에 스스로 내려간다.
  document.addEventListener(
    "click",
    (event) => {
      if (!enabled || !active) return;
      const btn = event.target?.closest?.("button[role='tab']");
      if (!btn || btn.id === TAB_ID || !btn.closest("[role='tablist']")) return;
      restoreNativeTabSelection(btn);
      deactivate();
    },
    true,
  );

  // 우리 탭이 열릴 때 치지직 탭의 aria-selected 를 false 로 내려 둔다. 원래 선택돼 있던 치지직 탭을 다시 누르면
  // React 는 상태가 그대로라 되돌리지 않아, 그 탭의 선택 색·밑줄이 사라졌다 → 누른 치지직 탭을 직접 되돌린다.
  function restoreNativeTabSelection(btn) {
    if (String(btn.id || "").startsWith("cheese-")) return;
    btn.closest("[role='tablist']")?.querySelectorAll("button[role='tab']").forEach((tab) => {
      if (!String(tab.id || "").startsWith("cheese-")) tab.setAttribute("aria-selected", String(tab === btn));
    });
  }

  function ensureUi() {
    if (!enabled) {
      cleanupUi();
      return;
    }
    const { tabList, nativeTab, nativeSection } = getNativeNodes();
    if (!tabList || !nativeTab || !nativeSection) return;

    let tab = document.getElementById(TAB_ID);
    if (!tab || !tabList.contains(tab)) {
      const item = document.createElement("li");
      item.className = nativeTab.parentElement?.className || "";
      item.setAttribute("role", "presentation");
      tab = document.createElement("button");
      tab.id = TAB_ID;
      tab.type = "button";
      tab.className = nativeTab.className;
      tab.setAttribute("role", "tab");
      tab.setAttribute("aria-selected", "false");
      tab.textContent = "드롭스";
      tab.addEventListener("click", (event) => {
        event.preventDefault();
        active = true;
        applyActiveState();
        render();
        void fetchList(subtab);
      });
      item.appendChild(tab);
      if (SKELETON) SKELETON.take("drops", tabList, item);
      else tabList.appendChild(item);
    }

    let section = document.getElementById(SECTION_ID);
    if (!section || section.parentElement !== nativeSection.parentElement) {
      section?.remove();
      section = document.createElement("section");
      section.id = SECTION_ID;
      section.className = `${nativeSection.className} cheese-inbox-drops-section${isDark ? " is-dark" : ""}`.trim();
      section.setAttribute("role", "tabpanel");
      section.setAttribute("aria-labelledby", TAB_ID);
      nativeSection.parentElement.appendChild(section);
      lastSignature = "";
    }
    render();
    applyActiveState();
  }

  function cleanupUi() {
    deactivate();
    SKELETON?.settle("drops");
    document.getElementById(TAB_ID)?.parentElement?.remove();
    document.getElementById(SECTION_ID)?.remove();
    lastSignature = "";
  }

  function scheduleEnsure() {
    if (ensureTimer) return;
    ensureTimer = window.setTimeout(() => {
      ensureTimer = 0;
      ensureUi();
    }, 120);
  }

  async function applyFlags() {
    let master = true;
    let hidden = null;
    try {
      const data = await chrome.storage.local.get([MASTER_ENABLED_KEY, FEATURE_HIDDEN_KEY]);
      master = data?.[MASTER_ENABLED_KEY] !== false;
      hidden = data?.[FEATURE_HIDDEN_KEY];
    } catch {}
    // 기본 숨김(원하는 사람만 켠다). 드롭스는 로그인한 계정의 보관함이라 비로그인이면 탭을 만들지 않는다.
    const wanted = master && hidden?.inboxDrops === false;
    if (wanted) await checkLogin();
    const next = wanted && loggedIn;
    if (!next) SKELETON?.settle("drops");
    if (next === enabled) return;
    enabled = next;
    if (enabled) {
      if (!observer && document.body) {
        observer = new MutationObserver(scheduleEnsure);
        observer.observe(document.body, { childList: true, subtree: true });
      }
      scheduleEnsure();
    } else {
      observer?.disconnect();
      observer = null;
      cleanupUi();
    }
  }

  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (area === "local" && (changes[MASTER_ENABLED_KEY] || changes[FEATURE_HIDDEN_KEY])) {
      void applyFlags();
    }
  });

  // 켜져 있을 때만, 이 문서에서 한 번 로그인 상태를 확인한다.
  let loginCheck = null;
  function checkLogin() {
    loginCheck ||= (async () => {
      try {
        const res = await fetch(
          "https://comm-api.game.naver.com/nng_main/v1/user/getUserStatus",
          { credentials: "include" },
        );
        const json = res.ok ? await res.json() : null;
        loggedIn = /^[0-9a-f]{32}$/.test(
          String(json?.content?.userIdHash || "").trim().toLowerCase(),
        );
      } catch {
        loggedIn = false;
      }
    })();
    return loginCheck;
  }

  void applyFlags();
})();

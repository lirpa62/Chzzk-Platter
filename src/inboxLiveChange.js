// 치즈 플래터 - 수신함 '방송 변경' 탭
// 방송 중에 바뀐 방제·카테고리 기록(liveChangeStore.js)을 수신함 안에서 본다. 기록은 치지직 탭이 1분마다
// 남기고(newsToast.js), 이 탭은 확장 저장소만 읽는다(요청은 로그인 확인 하나뿐).
// ⚠ 커뮤니티 소식·통나무파워·드롭스 탭과 같은 문서에서 돈다. 탭/섹션 id 를 나누고, 다른 탭을 누르면 각자 자기 것만 내린다.
(() => {
  "use strict";

  if (location.hostname !== "game.naver.com" || location.pathname !== "/notify") return;
  const LC = globalThis.CheeseLiveChange;
  if (!LC) return;

  const FEATURE_HIDDEN_KEY = "cheeseFeatureHidden";
  const MASTER_ENABLED_KEY = "cheeseMasterEnabled";
  const TAB_ID = "cheese-inbox-livechange-tab";
  // 읽은 시각(계정별 { 계정: 마지막으로 본 기록의 고친 시각 }). 보는 동안의 상태라 백업에 넣지 않는다.
  const READ_KEY = "cheeseLiveChangeReadAt";
  const SECTION_ID = "cheese-inbox-livechange-section";
  const CHZZK_ORIGIN = "https://chzzk.naver.com";
  const KINDS = [
    ["all", "전체"],
    ["title", "방제"],
    ["category", "카테고리"],
  ];
  const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];

  const isDark = new URLSearchParams(location.search).get("theme") === "dark";
  const SKELETON = globalThis.CheeseInboxSkeleton || null;

  let enabled = false;
  let account = "";
  let active = false;
  let kind = "all";
  let channel = "";
  let menuOpen = false; // 채널 고르기 목록
  let records = [];
  let retentionDays = LC.RETENTION_DEFAULT;
  let loaded = false;
  let observer = null;
  let ensureTimer = 0;
  let lastSignature = "";
  const openSteps = new Set(); // 펼친 기록 id
  let readAt = 0;
  let readLoaded = false;

  const escapeHtml = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);

  const pad = (n) => String(n).padStart(2, "0");
  const dayKey = (ms) => {
    const d = new Date(ms);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  function dayLabel(ms) {
    const now = Date.now();
    if (dayKey(ms) === dayKey(now)) return "오늘";
    if (dayKey(ms) === dayKey(now - 86400000)) return "어제";
    const d = new Date(ms);
    const year = d.getFullYear() === new Date(now).getFullYear() ? "" : `${d.getFullYear()}년 `;
    return `${year}${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEKDAY[d.getDay()]})`;
  }
  function clock(ms) {
    const d = new Date(ms);
    const h = d.getHours();
    return `${h < 12 ? "오전" : "오후"} ${h % 12 || 12}:${pad(d.getMinutes())}`;
  }
  const valueHtml = (value, field) =>
    value
      ? escapeHtml(value)
      : `<i class="cheese-inbox-lc-empty-value">${field === "category" ? "카테고리 없음" : "빈 방제"}</i>`;
  const thumbUrl = (url) => (/^https:\/\//.test(url || "") ? `${url}${url.includes("?") ? "&" : "?"}type=f120_120_na` : "");

  // ── 읽기 ────────────────────────────────────────────────────────────
  async function load() {
    try {
      const data = await chrome.storage.local.get([LC.LOG_KEY, LC.RETENTION_KEY]);
      const log = LC.normalizeLog(data?.[LC.LOG_KEY]);
      retentionDays = LC.normalizeRetentionDays(data?.[LC.RETENTION_KEY]);
      // 줄인 보관 기간은 다음 기록 때 지워지지만, 보기에서는 바로 맞춘다.
      records = LC.pruneRecords(log.accounts[account] || [], retentionDays).slice().reverse();
    } catch {
      records = [];
    }
    loaded = true;
    if (!readLoaded) await loadReadAt();
    render();
    if (active) markRead();
    syncTabDot();
  }

  // ── 읽음(탭 빨간 점) ─────────────────────────────────────────────────
  // 통나무파워 탭과 같은 방식: 마지막으로 본 기록 시각보다 새로 고쳐진 기록이 있으면 탭에 점(has-new).
  const latestAt = () => records.reduce((max, r) => Math.max(max, Number(r.u) || 0), 0);
  const readMapOf = (raw) => (raw && typeof raw === "object" && !Array.isArray(raw) ? { ...raw } : {});
  async function loadReadAt() {
    try {
      const saved = Number(readMapOf((await chrome.storage.local.get(READ_KEY))?.[READ_KEY])[account]) || 0;
      // ⚠ 처음 쓰는 경우(기준 없음) 이미 쌓인 기록이 모두 새 것으로 잡히지 않게 지금 최신을 기준으로 삼는다.
      readAt = saved || latestAt();
      if (!saved && readAt) void saveReadAt(readAt);
    } catch {
      readAt = 0;
    }
    readLoaded = true;
  }
  async function saveReadAt(at) {
    try {
      const map = readMapOf((await chrome.storage.local.get(READ_KEY))?.[READ_KEY]);
      if ((Number(map[account]) || 0) >= at) return;
      map[account] = at;
      await chrome.storage.local.set({ [READ_KEY]: map });
    } catch {}
  }
  function markRead() {
    const at = latestAt();
    if (!at || at <= readAt) return;
    readAt = at;
    void saveReadAt(at);
  }
  function syncTabDot() {
    // 탭이 열려 있는 동안에는 띄우지 않는다(이미 보고 있다).
    const show = enabled && readLoaded && !active && latestAt() > readAt;
    document.getElementById(TAB_ID)?.classList.toggle("has-new", show);
  }

  // ── 그리기 ──────────────────────────────────────────────────────────
  function harvestTabFont(section) {
    const tab = document.querySelector("#root [role='tab']:not([id^='cheese-inbox-'])");
    const font = tab ? getComputedStyle(tab).fontFamily : "";
    if (font) section.style.setProperty("--cheese-inbox-tab-font", font);
  }

  function lineHtml(record, field) {
    const word = field === "title" ? "방제" : "카테고리";
    return (
      `<p class="cheese-inbox-lc-line" data-lc-field="${field}">` +
      `<span class="cheese-inbox-lc-word">${word}</span>` +
      `<span class="cheese-inbox-lc-from">${valueHtml(record[field].from, field)}</span>` +
      `<span class="cheese-inbox-lc-arrow" aria-label="에서">→</span>` +
      `<span class="cheese-inbox-lc-to">${valueHtml(record[field].to, field)}</span>` +
      `</p>`
    );
  }

  function stepsHtml(record) {
    if (record.steps.length < 2) return "";
    const open = openSteps.has(record.id);
    const rows = record.steps
      .map((step) => {
        const parts = [];
        if (typeof step.title === "string") parts.push(`<span class="cheese-inbox-lc-word">방제</span>${valueHtml(step.title, "title")}`);
        if (typeof step.category === "string") parts.push(`<span class="cheese-inbox-lc-word">카테고리</span>${valueHtml(step.category, "category")}`);
        return `<li><time>${clock(step.at)}</time><span>${parts.join(" ")}</span></li>`;
      })
      .join("");
    return (
      `<button type="button" class="cheese-inbox-lc-steps-toggle" data-lc-steps="${escapeHtml(record.id)}" aria-expanded="${open}">` +
      `${record.steps.length}번 바뀜<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>` +
      `<ol class="cheese-inbox-lc-steps"${open ? "" : " hidden"}>${rows}</ol>`
    );
  }

  function itemHtml(record) {
    const live = `${CHZZK_ORIGIN}/live/${record.c}`;
    const image = thumbUrl(record.img);
    const fields = ["title", "category"].filter((f) => record[f]);
    const time = record.approx
      ? `<time class="is-approx" title="치지직을 보지 않던 동안 바뀌어, 확인한 시각을 적었습니다">${clock(record.u)} 확인</time>`
      : `<time>${clock(record.u)}</time>`;
    return (
      `<li class="cheese-inbox-lc-item">` +
      `<a class="cheese-inbox-lc-thumb" href="${live}" target="_top" aria-hidden="true" tabindex="-1">` +
      (image ? `<img src="${escapeHtml(image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : "") +
      `</a>` +
      `<div class="cheese-inbox-lc-info">` +
      `<div class="cheese-inbox-lc-head"><a class="cheese-inbox-lc-name" href="${live}" target="_top">${escapeHtml(record.n)}</a>${time}</div>` +
      fields.map((f) => lineHtml(record, f)).join("") +
      stepsHtml(record) +
      `</div>` +
      `</li>`
    );
  }

  function visibleRecords() {
    return records.filter((r) => (kind === "all" || r[kind]) && (!channel || r.c === channel));
  }

  function bodyHtml() {
    if (!loaded) {
      return `<div class="cheese-inbox-lc-skeleton" aria-hidden="true">${"<span><i></i><b><em></em><em></em><em></em></b></span>".repeat(5)}</div>`;
    }
    const list = visibleRecords();
    if (!list.length) {
      const filtered = records.length > 0;
      return (
        `<div class="cheese-inbox-lc-none"><p>${filtered ? "고른 조건의 방송 변경이 없습니다." : `최근 ${retentionDays}일 동안 기록된 방송 변경이 없습니다.`}</p>` +
        (filtered
          ? ""
          : `<p class="is-subtle">설정 &gt; 새 소식 토스트 &gt; 방송 변경에서 고른 채널(기본: 즐겨찾기 + 알림 켠 채널)이 방송 중에 방제나 카테고리를 바꾸면 여기에 남습니다. 치지직 탭을 보고 있을 때 1분마다 확인합니다.</p>`) +
        `</div>`
      );
    }
    let html = "";
    let day = "";
    for (const record of list) {
      const key = dayKey(record.u);
      if (key !== day) {
        if (day) html += `</ul>`;
        day = key;
        html += `<h3 class="cheese-inbox-lc-day">${dayLabel(record.u)}</h3><ul class="cheese-inbox-lc-list">`;
      }
      html += itemHtml(record);
    }
    return `${html}</ul>`;
  }

  // 채널 고르기: 기록에 있는 채널(가장 최근 이름·사진)을 이름순으로. 브라우저 기본 select 대신 직접 그린다.
  const CHECK_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg>';
  const CARET_SVG = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  function channelList() {
    const map = new Map();
    for (const r of records) if (!map.has(r.c)) map.set(r.c, { id: r.c, name: r.n, img: r.img });
    if (channel && !map.has(channel)) channel = "";
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, "ko"));
  }
  const avatarHtml = (img) => {
    const url = thumbUrl(img);
    return `<span class="cheese-inbox-lc-avatar">${url ? `<img src="${escapeHtml(url)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}</span>`;
  };
  function channelSelectHtml() {
    const list = channelList();
    const current = list.find((ch) => ch.id === channel);
    const option = (value, label, img, all) =>
      `<li role="option" class="cheese-inbox-lc-option" data-lc-channel-value="${value}" aria-selected="${value === channel}" tabindex="-1">` +
      (all ? `<span class="cheese-inbox-lc-avatar is-all" aria-hidden="true"></span>` : avatarHtml(img)) +
      `<span class="cheese-inbox-lc-option-name">${label}</span>` +
      `<i class="cheese-inbox-lc-option-check">${value === channel ? CHECK_SVG : ""}</i></li>`;
    return (
      `<div class="cheese-inbox-lc-select${menuOpen ? " is-open" : ""}" data-lc-select>` +
      `<button type="button" class="cheese-inbox-lc-select-button" data-lc-select-toggle aria-haspopup="listbox" aria-expanded="${menuOpen}" aria-label="채널 고르기"${list.length ? "" : " disabled"}>` +
      (current ? avatarHtml(current.img) : "") +
      `<span class="cheese-inbox-lc-select-label">${current ? escapeHtml(current.name) : "모든 채널"}</span>${CARET_SVG}</button>` +
      `<ul class="cheese-inbox-lc-select-list" role="listbox" aria-label="채널"${menuOpen ? "" : " hidden"}>` +
      option("", "모든 채널", "", true) +
      list.map((ch) => option(ch.id, escapeHtml(ch.name), ch.img, false)).join("") +
      `</ul></div>`
    );
  }
  function setMenu(open) {
    if (menuOpen === open) return;
    menuOpen = open;
    render();
    if (open) {
      const list = document.querySelector(`#${SECTION_ID} .cheese-inbox-lc-select-list`);
      const picked = list?.querySelector('[aria-selected="true"]');
      picked?.focus({ preventScroll: true });
      picked?.scrollIntoView({ block: "nearest" });
    } else {
      document.querySelector(`#${SECTION_ID} [data-lc-select-toggle]`)?.focus({ preventScroll: true });
    }
  }

  function render() {
    const section = document.getElementById(SECTION_ID);
    if (!section) return;
    const sig = JSON.stringify([kind, channel, menuOpen, loaded, retentionDays, records.length, records[0]?.id, records[0]?.u, [...openSteps]]);
    if (sig === lastSignature) return;
    lastSignature = sig;
    harvestTabFont(section);
    const scroll = section.querySelector(".cheese-inbox-lc-body")?.scrollTop || 0;
    const chips = KINDS.map(
      ([key, label]) =>
        `<button type="button" class="cheese-inbox-lc-chip" data-lc-kind="${key}" aria-pressed="${key === kind}">${label}</button>`,
    ).join("");
    section.innerHTML =
      `<div class="cheese-inbox-lc-bar">` +
      `<div class="cheese-inbox-lc-chips" role="group" aria-label="변경 종류">${chips}</div>` +
      channelSelectHtml() +
      `<p class="cheese-inbox-lc-note">방송 중에 바뀐 방제·카테고리를 최근 ${retentionDays}일 동안 보관합니다. 5분 안에 다시 고친 것은 한 줄로 묶습니다.</p>` +
      `</div>` +
      `<div class="cheese-inbox-lc-body">${bodyHtml()}</div>`;
    const body = section.querySelector(".cheese-inbox-lc-body");
    if (body) body.scrollTop = scroll;
    section.querySelectorAll(".cheese-inbox-lc-thumb img, .cheese-inbox-lc-avatar img").forEach((image) => {
      image.addEventListener("error", () => image.remove(), { once: true });
    });
  }

  document.addEventListener("click", (event) => {
    const target = event.target;
    if (target?.closest?.(`#${SECTION_ID} [data-lc-select-toggle]`)) {
      event.preventDefault();
      setMenu(!menuOpen);
      return;
    }
    const pick = target?.closest?.(`#${SECTION_ID} [data-lc-channel-value]`);
    if (pick) {
      event.preventDefault();
      channel = pick.dataset.lcChannelValue || "";
      setMenu(false);
      render();
      return;
    }
    const chip = target?.closest?.(`#${SECTION_ID} [data-lc-kind]`);
    const toggle = target?.closest?.(`#${SECTION_ID} [data-lc-steps]`);
    // 목록 밖을 누르면 닫는다(칩·펼치기를 누른 경우엔 그 동작도 함께 한다).
    const closing = menuOpen && !target?.closest?.(`#${SECTION_ID} [data-lc-select]`);
    if (closing) menuOpen = false;
    if (chip) {
      event.preventDefault();
      kind = chip.dataset.lcKind || "all";
    } else if (toggle) {
      event.preventDefault();
      const id = toggle.dataset.lcSteps;
      if (openSteps.has(id)) openSteps.delete(id);
      else openSteps.add(id);
    }
    if (chip || toggle || closing) render();
  });
  // 목록 키보드: 위·아래로 옮기고 Enter·Space 로 고르며 Esc 로 닫는다.
  document.addEventListener("keydown", (event) => {
    if (!menuOpen || !event.target?.closest?.(`#${SECTION_ID} [data-lc-select]`)) return;
    const options = [...document.querySelectorAll(`#${SECTION_ID} [data-lc-channel-value]`)];
    const index = options.indexOf(document.activeElement);
    if (event.key === "Escape") {
      event.preventDefault();
      setMenu(false);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const next = options[Math.max(0, Math.min(options.length - 1, index + (event.key === "ArrowDown" ? 1 : -1)))];
      next?.focus();
      next?.scrollIntoView({ block: "nearest" });
    } else if ((event.key === "Enter" || event.key === " ") && index >= 0) {
      event.preventDefault();
      options[index].click();
    }
  });

  // ── 탭 붙이기·전환(드롭스 탭과 같은 방식) ──────────────────────────────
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
    nativeSection?.classList.toggle("cheese-inbox-lc-native-hidden", active);
    document.documentElement.classList.toggle("cheese-inbox-lc-active", active);
  }

  function deactivate() {
    active = false;
    menuOpen = false;
    const section = document.getElementById(SECTION_ID);
    if (section) {
      section.classList.remove("is-active");
      section.setAttribute("aria-hidden", "true");
    }
    document.getElementById(TAB_ID)?.setAttribute("aria-selected", "false");
    syncTabDot();
    document.querySelectorAll(".cheese-inbox-lc-native-hidden").forEach((n) => n.classList.remove("cheese-inbox-lc-native-hidden"));
    document.documentElement.classList.remove("cheese-inbox-lc-active");
  }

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

  // 우리 탭이 열릴 때 내려 둔 치지직 탭의 선택 표시를, 그 탭을 다시 누르면 직접 되돌린다(드롭스 탭 참고).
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
      tab.textContent = "방송 변경";
      tab.addEventListener("click", (event) => {
        event.preventDefault();
        active = true;
        applyActiveState();
        syncTabDot();
        lastSignature = "";
        void load();
      });
      item.appendChild(tab);
      if (SKELETON) SKELETON.take("livechange", tabList, item);
      else tabList.appendChild(item);
    }

    let section = document.getElementById(SECTION_ID);
    if (!section || section.parentElement !== nativeSection.parentElement) {
      section?.remove();
      section = document.createElement("section");
      section.id = SECTION_ID;
      section.className = `${nativeSection.className} cheese-inbox-lc-section${isDark ? " is-dark" : ""}`.trim();
      section.setAttribute("role", "tabpanel");
      section.setAttribute("aria-labelledby", TAB_ID);
      nativeSection.parentElement.appendChild(section);
      lastSignature = "";
    }
    render();
    applyActiveState();
    syncTabDot();
  }

  function cleanupUi() {
    deactivate();
    SKELETON?.settle("livechange");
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
    // 기본 숨김(원하는 사람만 켠다). 기록은 계정별이라 비로그인이면 탭을 만들지 않는다.
    const wanted = master && hidden?.inboxLiveChange === false;
    if (wanted) await checkLogin();
    const next = wanted && !!account;
    if (!next) SKELETON?.settle("livechange");
    if (next === enabled) return;
    enabled = next;
    if (enabled) {
      if (!observer && document.body) {
        observer = new MutationObserver(scheduleEnsure);
        observer.observe(document.body, { childList: true, subtree: true });
      }
      void load();
      scheduleEnsure();
    } else {
      observer?.disconnect();
      observer = null;
      cleanupUi();
    }
  }

  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes[MASTER_ENABLED_KEY] || changes[FEATURE_HIDDEN_KEY]) void applyFlags();
    // 수신함을 열어 둔 동안 새 변경이 기록되면 바로 보인다.
    if (enabled && (changes[LC.LOG_KEY] || changes[LC.RETENTION_KEY])) void load();
    // 다른 수신함(다른 탭)에서 읽으면 여기 점도 끈다.
    if (changes[READ_KEY] && account) {
      const at = Number(readMapOf(changes[READ_KEY].newValue)[account]) || 0;
      if (at > readAt) {
        readAt = at;
        syncTabDot();
      }
    }
  });

  let loginCheck = null;
  function checkLogin() {
    loginCheck ||= (async () => {
      try {
        const res = await fetch("https://comm-api.game.naver.com/nng_main/v1/user/getUserStatus", { credentials: "include" });
        const json = res.ok ? await res.json() : null;
        const hash = String(json?.content?.userIdHash || "").trim().toLowerCase();
        account = /^[0-9a-f]{32}$/.test(hash) ? hash : "";
      } catch {
        account = "";
      }
    })();
    return loginCheck;
  }

  globalThis.__cheeseInboxLiveChange = { render: () => { lastSignature = ""; render(); } };
  void applyFlags();
})();

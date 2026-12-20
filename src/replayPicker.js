// 치즈 플래터 - 다시보기 직접 고르기(채팅 리캡 가져오기·내 채팅 보관함 채널 가져오기가 함께 쓴다).
//   mount(container, { channels, imported, onChange }) → { setChannels, setImported, selection, count, destroy }
//   - 채널이 여럿이면 위에 채널 탭(탭마다 고른 수), 고른 것은 채널별로 기억한다.
//   - 기간(방송 시작 날짜)·카드형/목록형·전체 선택. 이미 가져온 다시보기는 '가져옴'으로 두고 고를 수 없다.
//   - 목록은 치지직 채널 다시보기 목록(최신순, 50개씩)을 스크롤하거나 기간을 정할 때 이어 받는다.
// 색은 popup.css 의 테마 변수, 달력은 popup.css 의 popup-date-picker 모양을 쓴다(replayPicker.css).
(() => {
  "use strict";
  if (globalThis.CheeseReplayPicker) return;

  const API = "https://api.chzzk.naver.com";
  const VIEW_KEY = "cheeseReplayPickerView";
  const PAGE_SIZE = 50;
  const MAX_PAGES = 40; // 채널당 2,000개
  const HASH_RE = /^[0-9a-f]{32}$/i;
  const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];
  const esc = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const pad = (n) => String(n).padStart(2, "0");
  const dayKey = (t) => {
    const d = new Date(t);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  const monthStart = (d) => new Date(d.getFullYear(), d.getMonth(), 1);
  const durationText = (sec) => {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
  };
  const dateLabel = (t) => {
    const d = new Date(t);
    const year = d.getFullYear() === new Date().getFullYear() ? "" : `${d.getFullYear()}.`;
    return `${year}${d.getMonth() + 1}.${d.getDate()}. (${WEEKDAY[d.getDay()]})`;
  };
  const clockLabel = (t) => {
    const d = new Date(t);
    const h = d.getHours();
    return `${h < 12 ? "오전" : "오후"} ${h % 12 || 12}:${pad(d.getMinutes())}`;
  };
  // 시작 시각을 받기 전에는 날짜만, 받지 못했으면 어림 시각에 '약'을 붙인다.
  const startLabel = (item) => {
    if (item.open) return `${dateLabel(item.open)} ${clockLabel(item.open)}`;
    if (item.openFailed) return `${dateLabel(item.start)} 약 ${clockLabel(item.start)}`;
    return dateLabel(item.start);
  };

  // ── 영상 시작 시각(다시보기 상세의 liveOpenDate, KST 문자열) ──────────────────────
  // 목록에는 시작 시각이 없다. 화면에 보이는 카드만 상세를 받아 채운다(동시에 4개, 한 번 받은 값은 기억).
  // ⚠ 17시간 넘는 방송은 61200초마다 나뉘고 모든 조각이 같은 liveOpenDate 를 가진다. 같은 방송의
  //   앞 영상이 있는 카드만 공용 vodStartTime.js 로 그 조각의 시작 시각을 잰다(빠른 판정).
  const openDates = new Map(); // videoNo → ms | 0(실패)
  const openWaiters = new Map(); // videoNo → Promise
  const openQueue = [];
  let openRunning = 0;
  const OPEN_CONCURRENCY = 4;
  const parseKst = (value) => {
    const m = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] - 9, +m[5], +(m[6] || 0)) : 0;
  };
  function pumpOpenQueue() {
    while (openRunning < OPEN_CONCURRENCY && openQueue.length) {
      const job = openQueue.shift();
      openRunning += 1;
      (async () => {
        let ms = 0;
        try {
          const res = await fetch(`${API}/service/v2/videos/${job.no}`, { credentials: "include", headers: { accept: "application/json" } });
          if (res.ok) {
            const content = (await res.json())?.content;
            ms = parseKst(content?.liveOpenDate);
            if (ms && globalThis.CheeseVodStartTime) {
              const start = await globalThis.CheeseVodStartTime.resolve(job.no, { detail: content, quick: true });
              if (Number(start?.at) > 0) ms = Number(start.at);
            }
          }
        } catch {}
        openDates.set(job.no, ms);
        openWaiters.delete(job.no);
        job.resolve(ms);
      })().finally(() => {
        openRunning -= 1;
        pumpOpenQueue();
      });
    }
  }
  function fetchOpenDate(no) {
    if (openDates.has(no)) return Promise.resolve(openDates.get(no));
    if (openWaiters.has(no)) return openWaiters.get(no);
    const promise = new Promise((resolve) => openQueue.push({ no, resolve }));
    openWaiters.set(no, promise);
    pumpOpenQueue();
    return promise;
  }

  // ── 다시보기 목록(채널별, 페이지 단위로 이어 받는다) ────────────────────────────
  // ⚠ 목록의 publishDateAt 은 방송이 끝나 올라온 시각이다(실측: 올린 시각 - 길이가 실제 시작보다 11분 늦음).
  //   기간 거르기는 이 어림값(start)으로 하고, 보이는 카드의 시각은 상세로 잰 영상 시작 시각(open)으로 바꾼다.
  const lists = new Map(); // channelId → { items, page, done, loading, failed }
  function listOf(channelId) {
    if (!lists.has(channelId)) lists.set(channelId, { items: [], page: 0, done: false, loading: null, failed: false });
    return lists.get(channelId);
  }
  function loadMore(channelId) {
    const list = listOf(channelId);
    if (list.done) return Promise.resolve(false);
    if (list.loading) return list.loading;
    list.loading = (async () => {
      try {
        const res = await fetch(
          `${API}/service/v1/channels/${channelId}/videos?sortType=LATEST&pagingType=PAGE&page=${list.page}&size=${PAGE_SIZE}&publishDateAt=&videoType=REPLAY`,
          { credentials: "include", headers: { accept: "application/json" } },
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const content = (await res.json())?.content || {};
        const data = Array.isArray(content.data) ? content.data : [];
        const seen = new Set(list.items.map((item) => item.no));
        for (const v of data) {
          const no = String(Number(v?.videoNo) || "");
          const at = Number(v?.publishDateAt) || 0;
          if (!no || no === "0" || !at || seen.has(no)) continue;
          const duration = Number(v?.duration) || 0;
          const known = openDates.get(no);
          list.items.push({
            no,
            title: String(v?.videoTitle || "제목 없음"),
            thumb: String(v?.thumbnailImageUrl || ""),
            at,
            start: at - duration * 1000,
            open: known || 0,
            openFailed: known === 0,
            duration,
            adult: v?.adult === true,
          });
        }
        list.page += 1;
        list.failed = false;
        const totalPages = Number(content.totalPages) || 0;
        if (!data.length || (totalPages && list.page >= totalPages) || list.page >= MAX_PAGES) list.done = true;
        return true;
      } catch {
        list.failed = true;
        return false;
      } finally {
        list.loading = null;
      }
    })();
    return list.loading;
  }

  const CHECK_SVG = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg>';
  const ARROW = (d) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="${d}" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"></path></svg>`;

  function datePickerHtml(key) {
    const label = key === "from" ? "시작일" : "종료일";
    return (
      `<div class="popup-date-picker crp-picker" data-crp-picker="${key}">` +
      `<button type="button" class="popup-date-trigger" data-crp-date-toggle aria-haspopup="dialog" aria-expanded="false"><span data-crp-date-label>${label}</span></button>` +
      `<div class="popup-calendar" role="dialog" aria-label="${label} 선택" hidden>` +
      `<div class="popup-calendar-head"><button type="button" class="popup-calendar-nav" data-crp-cal="prev" aria-label="이전 달">${ARROW("M15 5l-6 7 6 7")}</button>` +
      `<strong data-crp-cal-title></strong><button type="button" class="popup-calendar-nav" data-crp-cal="next" aria-label="다음 달">${ARROW("M9 5l6 7-6 7")}</button></div>` +
      `<div class="popup-calendar-month-popover" data-crp-month-popover hidden></div>` +
      `<div class="popup-calendar-weekdays" aria-hidden="true"><span>일</span><span>월</span><span>화</span><span>수</span><span>목</span><span>금</span><span>토</span></div>` +
      `<div class="popup-calendar-grid" data-crp-cal-grid></div>` +
      `<div class="popup-calendar-actions"><button type="button" data-crp-cal="today">오늘</button><button type="button" data-crp-cal="clear">초기화</button><button type="button" data-crp-cal="close">닫기</button></div>` +
      `</div></div>`
    );
  }

  function mount(container, { channels = [], imported = new Set(), onChange } = {}) {
    const state = {
      channels: [],
      active: "",
      imported: new Set([...imported].map(String)),
      selected: new Map(), // channelId → Set(videoNo)
      from: "",
      to: "",
      months: { from: monthStart(new Date()), to: monthStart(new Date()) },
      view: "card",
      destroyed: false,
    };
    try {
      if (localStorage.getItem(VIEW_KEY) === "list") state.view = "list";
    } catch {}

    container.classList.add("crp");
    container.innerHTML =
      `<div class="crp-tabs" role="tablist" aria-label="채널" hidden></div>` +
      `<div class="crp-toolbar">` +
      `<div class="crp-range" aria-label="방송 날짜"><span class="crp-range-label">기간</span>${datePickerHtml("from")}<span class="crp-range-sep">~</span>${datePickerHtml("to")}</div>` +
      `<div class="crp-view" role="radiogroup" aria-label="보기"><button type="button" role="radio" data-crp-view="card">카드</button><button type="button" role="radio" data-crp-view="list">목록</button></div>` +
      `<label class="crp-all"><input type="checkbox" data-crp-all /><span>전체 선택</span></label>` +
      `<span class="crp-count" data-crp-count role="status"></span>` +
      `</div>` +
      `<div class="crp-scroll" data-crp-scroll><div class="crp-items" data-crp-items></div><p class="crp-status" data-crp-status></p><div class="crp-sentinel" data-crp-sentinel aria-hidden="true"></div></div>`;
    const tabs = container.querySelector(".crp-tabs");
    const itemsEl = container.querySelector("[data-crp-items]");
    const statusEl = container.querySelector("[data-crp-status]");
    const allBox = container.querySelector("[data-crp-all]");
    const countEl = container.querySelector("[data-crp-count]");
    const scrollEl = container.querySelector("[data-crp-scroll]");

    const selectedOf = (channelId) => {
      if (!state.selected.has(channelId)) state.selected.set(channelId, new Set());
      return state.selected.get(channelId);
    };
    const total = () => [...state.selected.values()].reduce((sum, set) => sum + set.size, 0);
    const fromMs = () => (state.from ? new Date(`${state.from}T00:00:00`).getTime() : -Infinity);
    const toMs = () => (state.to ? new Date(`${state.to}T23:59:59.999`).getTime() : Infinity);
    const visibleItems = () => {
      const from = fromMs();
      const to = toMs();
      return listOf(state.active).items.filter((item) => (item.open || item.start) <= to && item.at >= from);
    };
    const notify = () => {
      try {
        onChange?.(api.selection(), total());
      } catch {}
    };

    function renderTabs() {
      tabs.hidden = state.channels.length < 2;
      tabs.innerHTML = state.channels
        .map((ch) => {
          const n = selectedOf(ch.channelId).size;
          return `<button type="button" role="tab" data-crp-tab="${esc(ch.channelId)}" aria-selected="${ch.channelId === state.active}">${ch.imageUrl ? `<img src="${esc(ch.imageUrl)}" alt="" width="18" height="18" loading="lazy" />` : '<i class="crp-tab-avatar"></i>'}<span>${esc(ch.name || ch.channelId.slice(0, 8))}</span>${n ? `<b>${n}</b>` : ""}</button>`;
        })
        .join("");
    }

    function renderCount() {
      const n = total();
      countEl.textContent = n ? `선택 ${n.toLocaleString("ko-KR")}개` : "고른 다시보기 없음";
      const selectable = visibleItems().filter((item) => !state.imported.has(item.no));
      const picked = selectedOf(state.active);
      const on = selectable.filter((item) => picked.has(item.no)).length;
      allBox.disabled = !selectable.length;
      allBox.checked = selectable.length > 0 && on === selectable.length;
      allBox.indeterminate = on > 0 && on < selectable.length;
    }

    function itemHtml(item) {
      const done = state.imported.has(item.no);
      const on = selectedOf(state.active).has(item.no);
      const thumb = item.thumb
        ? `<img src="${esc(item.thumb)}" alt="" loading="lazy" decoding="async" />`
        : `<span class="crp-thumb-empty">${item.adult ? "19" : ""}</span>`;
      return (
        `<button type="button" class="crp-item${on ? " is-on" : ""}${done ? " is-done" : ""}" data-crp-item="${item.no}" aria-pressed="${on}"${done ? ' aria-disabled="true" title="이미 가져온 다시보기입니다"' : ""}>` +
        `<span class="crp-thumb">${thumb}<i class="crp-duration">${durationText(item.duration)}</i><i class="crp-check">${CHECK_SVG}</i>${done ? '<i class="crp-done">가져옴</i>' : ""}</span>` +
        `<span class="crp-meta"><strong class="crp-title">${esc(item.title)}</strong><small class="crp-date">${startLabel(item)}</small></span>` +
        `</button>`
      );
    }

    // 보이는 카드만 시작 시각을 받는다. 다시 그려도 받은 값은 item 에 남는다.
    const itemByNo = new Map();
    const openObserver =
      typeof IntersectionObserver === "function"
        ? new IntersectionObserver((entries) => {
            for (const entry of entries) {
              if (!entry.isIntersecting) continue;
              openObserver.unobserve(entry.target);
              requestOpen(entry.target.dataset.crpItem);
            }
          }, { root: scrollEl, rootMargin: "120px 0px" })
        : null;
    function requestOpen(no) {
      const item = itemByNo.get(no);
      if (!item || item.open || item.openFailed) return;
      void fetchOpenDate(no).then((ms) => {
        if (state.destroyed) return;
        if (ms) item.open = ms;
        else item.openFailed = true;
        const el = itemsEl.querySelector(`[data-crp-item="${no}"] .crp-date`);
        if (el) el.textContent = startLabel(item);
      });
    }

    function renderItems() {
      const list = listOf(state.active);
      container.dataset.view = state.view;
      for (const button of container.querySelectorAll("[data-crp-view]")) {
        button.setAttribute("aria-checked", String(button.dataset.crpView === state.view));
      }
      const items = visibleItems();
      itemsEl.innerHTML = items.map(itemHtml).join("");
      openObserver?.disconnect();
      for (const item of items) {
        itemByNo.set(item.no, item);
        if (item.open || item.openFailed) continue;
        const el = itemsEl.querySelector(`[data-crp-item="${item.no}"]`);
        if (!el) continue;
        if (openObserver) openObserver.observe(el);
        else requestOpen(item.no);
      }
      if (!state.active) statusEl.textContent = "위에서 채널을 고르세요.";
      else if (list.loading && !items.length) statusEl.textContent = "다시보기 목록을 불러오는 중입니다…";
      else if (list.failed && !items.length) statusEl.textContent = "다시보기 목록을 불러오지 못했습니다. 아래로 스크롤하거나 다시 열어 주세요.";
      else if (!items.length && list.done) statusEl.textContent = state.from || state.to ? "이 기간의 다시보기가 없습니다." : "다시보기가 없습니다.";
      else if (list.loading) statusEl.textContent = "더 불러오는 중입니다…";
      else statusEl.textContent = "";
      renderCount();
    }

    // 기간의 시작보다 오래된 영상까지 받아야 기간 안 목록이 다 찬다. 화면 아래 끝이 보이면 이어 받는다.
    async function fill() {
      const channelId = state.active;
      if (!channelId) return;
      for (let guard = 0; guard < MAX_PAGES; guard++) {
        const list = listOf(channelId);
        if (list.done || state.destroyed || channelId !== state.active) break;
        const oldest = list.items.at(-1);
        const needRange = state.from && (!oldest || oldest.at >= fromMs());
        const needScroll = sentinelVisible();
        if (!needRange && !needScroll && list.items.length) break;
        const promise = loadMore(channelId);
        renderItems();
        const ok = await promise;
        if (channelId !== state.active) return;
        renderItems();
        if (!ok) break;
      }
    }
    function sentinelVisible() {
      const sentinel = container.querySelector("[data-crp-sentinel]");
      if (!sentinel || !sentinel.isConnected) return false;
      const box = scrollEl.getBoundingClientRect();
      const r = sentinel.getBoundingClientRect();
      return box.height > 0 && r.top <= box.bottom + 200;
    }
    scrollEl.addEventListener("scroll", () => {
      if (sentinelVisible()) void fill();
    }, { passive: true });

    // ── 달력 ──
    function renderPicker(key) {
      const root = container.querySelector(`[data-crp-picker="${key}"]`);
      const value = state[key];
      const month = state.months[key];
      root.classList.toggle("has-value", Boolean(value));
      root.querySelector("[data-crp-date-label]").textContent = value || (key === "from" ? "시작일" : "종료일");
      const popoverOpen = root.querySelector("[data-crp-month-popover]").hidden === false;
      root.querySelector("[data-crp-cal-title]").innerHTML =
        `<button type="button" class="popup-calendar-title-button" data-crp-cal="month" aria-haspopup="dialog" aria-expanded="${popoverOpen}">${new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "long" }).format(month)}</button>`;
      const thisYear = new Date().getFullYear();
      root.querySelector("[data-crp-month-popover]").innerHTML =
        `<div class="popup-calendar-picker-years" aria-label="년도 선택">${Array.from({ length: Math.max(1, thisYear - 2023 + 1) }, (_, i) => 2023 + i).map((y) => `<button type="button" data-crp-year="${y}" aria-selected="${y === month.getFullYear()}">${y}년</button>`).join("")}</div>` +
        `<div class="popup-calendar-picker-months" aria-label="월 선택">${Array.from({ length: 12 }, (_, i) => `<button type="button" data-crp-month="${i + 1}" aria-selected="${i === month.getMonth()}">${i + 1}월</button>`).join("")}</div>`;
      const first = monthStart(month);
      const start = new Date(first);
      start.setDate(first.getDate() - first.getDay());
      const today = dayKey(Date.now());
      let html = "";
      for (let i = 0; i < 42; i++) {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        const k = dayKey(d.getTime());
        const cls = [
          "popup-calendar-day",
          d.getMonth() !== month.getMonth() ? "is-outside" : "",
          k === today ? "is-today" : "",
          k === value ? "is-selected" : "",
          state.from && state.to && k > state.from && k < state.to ? "is-range" : "",
        ].filter(Boolean).join(" ");
        html += `<button type="button" class="${cls}" data-crp-date="${k}">${d.getDate()}</button>`;
      }
      root.querySelector("[data-crp-cal-grid]").innerHTML = html;
    }
    function closePickers(except) {
      for (const root of container.querySelectorAll("[data-crp-picker]")) {
        if (root === except) continue;
        root.querySelector(".popup-calendar").hidden = true;
        root.querySelector("[data-crp-month-popover]").hidden = true;
        root.querySelector("[data-crp-date-toggle]").setAttribute("aria-expanded", "false");
      }
    }
    function commitRange(changedKey) {
      if (state.from && state.to && state.from > state.to) {
        if (changedKey === "from") state.to = state.from;
        else state.from = state.to;
      }
      closePickers(null);
      renderPicker("from");
      renderPicker("to");
      renderItems();
      void fill();
    }

    container.addEventListener("click", (event) => {
      const target = event.target;
      const tab = target.closest("[data-crp-tab]");
      if (tab) {
        api.setActive(tab.dataset.crpTab);
        return;
      }
      const viewButton = target.closest("[data-crp-view]");
      if (viewButton) {
        state.view = viewButton.dataset.crpView === "list" ? "list" : "card";
        try {
          localStorage.setItem(VIEW_KEY, state.view);
        } catch {}
        renderItems();
        return;
      }
      const item = target.closest("[data-crp-item]");
      if (item) {
        if (item.getAttribute("aria-disabled") === "true") return;
        const picked = selectedOf(state.active);
        const no = item.dataset.crpItem;
        if (picked.has(no)) picked.delete(no);
        else picked.add(no);
        const on = picked.has(no);
        item.classList.toggle("is-on", on);
        item.setAttribute("aria-pressed", String(on));
        renderTabs();
        renderCount();
        notify();
        return;
      }
      const root = target.closest("[data-crp-picker]");
      if (!root) {
        if (!target.closest(".crp-all")) closePickers(null);
        return;
      }
      const key = root.dataset.crpPicker;
      if (target.closest("[data-crp-date-toggle]")) {
        const calendar = root.querySelector(".popup-calendar");
        const open = calendar.hidden;
        closePickers(root);
        calendar.hidden = !open;
        root.querySelector("[data-crp-date-toggle]").setAttribute("aria-expanded", String(open));
        if (open) renderPicker(key);
        return;
      }
      const yearButton = target.closest("[data-crp-year]");
      const monthButton = target.closest("[data-crp-month]");
      if (yearButton || monthButton) {
        const m = state.months[key];
        state.months[key] = yearButton
          ? new Date(Number(yearButton.dataset.crpYear), m.getMonth(), 1)
          : new Date(m.getFullYear(), Number(monthButton.dataset.crpMonth) - 1, 1);
        root.querySelector("[data-crp-month-popover]").hidden = true;
        renderPicker(key);
        return;
      }
      const action = target.closest("[data-crp-cal]")?.dataset.crpCal;
      if (action === "month") {
        const popover = root.querySelector("[data-crp-month-popover]");
        popover.hidden = !popover.hidden;
        renderPicker(key);
        return;
      }
      if (action === "prev" || action === "next") {
        const m = state.months[key];
        state.months[key] = new Date(m.getFullYear(), m.getMonth() + (action === "prev" ? -1 : 1), 1);
        renderPicker(key);
        return;
      }
      if (action === "today") {
        state[key] = dayKey(Date.now());
        state.months[key] = monthStart(new Date());
        commitRange(key);
        return;
      }
      if (action === "clear") {
        state[key] = "";
        commitRange(key);
        return;
      }
      if (action === "close") {
        closePickers(null);
        return;
      }
      const day = target.closest("[data-crp-date]");
      if (day) {
        state[key] = day.dataset.crpDate;
        commitRange(key);
      }
    });
    allBox.addEventListener("change", () => {
      const picked = selectedOf(state.active);
      const selectable = visibleItems().filter((item) => !state.imported.has(item.no));
      if (allBox.checked) for (const item of selectable) picked.add(item.no);
      else for (const item of selectable) picked.delete(item.no);
      renderTabs();
      renderItems();
      notify();
    });

    const api = {
      // channels: [{ channelId, name, imageUrl }]. 없어진 채널의 선택은 버린다.
      setChannels(next) {
        state.channels = (next || []).filter((ch) => HASH_RE.test(String(ch?.channelId || "")));
        const ids = new Set(state.channels.map((ch) => ch.channelId));
        for (const id of [...state.selected.keys()]) if (!ids.has(id)) state.selected.delete(id);
        if (!ids.has(state.active)) state.active = state.channels[0]?.channelId || "";
        renderTabs();
        renderItems();
        void fill();
        notify();
      },
      setActive(channelId) {
        if (!state.channels.some((ch) => ch.channelId === channelId)) return;
        state.active = channelId;
        scrollEl.scrollTop = 0;
        renderTabs();
        renderItems();
        void fill();
      },
      setImported(set) {
        state.imported = new Set([...(set || [])].map(String));
        for (const picked of state.selected.values()) for (const no of [...picked]) if (state.imported.has(no)) picked.delete(no);
        renderTabs();
        renderItems();
      },
      // Map(channelId → [videoNo]) — 고른 것이 있는 채널만.
      selection() {
        const out = new Map();
        for (const [channelId, set] of state.selected) if (set.size) out.set(channelId, [...set]);
        return out;
      },
      count: total,
      destroy() {
        state.destroyed = true;
        openObserver?.disconnect();
        container.classList.remove("crp");
        container.innerHTML = "";
      },
    };
    renderPicker("from");
    renderPicker("to");
    api.setChannels(channels);
    return api;
  }

  globalThis.CheeseReplayPicker = Object.freeze({ mount });
})();

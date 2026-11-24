// 채널 메모(ISOLATED 콘텐츠 스크립트, content.js 보다 먼저). 설정 화면도 저장소 모양 검사에 쓴다.
//
// 관심 있는 채널을 우선 팔로우해 두고 며칠 지켜본 뒤 유지·해제를 정할 때, 처음 팔로우한 경로와 이유가 기억나지
// 않는다. 채널마다 자유 메모를 두고, 팔로우·해제한 순간의 상황(어느 방송·다시보기·검색에서)을 따로 남긴다.
//
// 저장 키 cheeseChannelMemo = { v: 1, channels: { <채널 id>: { n, img, text, u, f: [{ at, on, via }] } } }
//   n·img = 채널 이름·사진(목록에 보이려고 마지막에 본 값), text = 사용자 메모, u = 마지막으로 고친 시각,
//   f = 팔로우(on: true)·해제(on: false) 기록(최신이 뒤, 20개). 메모와 기록이 모두 없으면 채널을 지운다.
//   전체 백업에 들어간다(settings.js SETTINGS_FULL_DATA_KEYS).
//
// 보이는 자리(content.js 의 init 순회가 ensure() 를 부른다):
//   - 라이브·다시보기·채널 홈·검색 채널 카드·팔로잉 채널 탭 카드: 채널 이름 옆 둥근 메모 버튼(배지와 같은 원형).
//     메모나 팔로우 기록이 있으면 초록이고, 마우스를 올리면 내용이 보인다.
//   - 사이드바 팔로우 목록(치지직·전용)·헤더 미니 팔로우: 메모 글이 있는 채널만 사진 모서리 점 + 마우스를 올리면 내용.
//   - 팔로잉 정리 창: rowHtml() 로 줄마다 메모 한 줄.
(() => {
  "use strict";
  if (globalThis.CheeseChannelMemo) return;

  const KEY = "cheeseChannelMemo";
  const TEXT_MAX = 2000;
  const EVENT_MAX = 20;
  const VIA_MAX = 200;
  const CHANNEL_MAX = 5000;
  const ID_RE = /^[0-9a-f]{32}$/;

  // ── 저장소 모양 ─────────────────────────────────────────────────────────────
  function normalizeEntry(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const text = String(raw.text || "").slice(0, TEXT_MAX);
    const f = (Array.isArray(raw.f) ? raw.f : [])
      .map((e) => {
        const at = Number(e?.at) || 0;
        if (!at) return null;
        const out = { at, on: e.on !== false };
        const via = String(e?.via || "").slice(0, VIA_MAX);
        if (via) out.via = via;
        return out;
      })
      .filter(Boolean)
      .sort((a, b) => a.at - b.at)
      .slice(-EVENT_MAX);
    if (!text.trim() && !f.length) return null;
    const img = String(raw.img || "");
    return {
      n: String(raw.n || "").slice(0, 100),
      img: /^https:\/\//.test(img) ? img.slice(0, 1000) : "",
      text,
      u: Number(raw.u) || 0,
      f,
    };
  }
  function normalize(raw) {
    const out = { v: 1, channels: {} };
    const src = raw && typeof raw === "object" && raw.channels && typeof raw.channels === "object" ? raw.channels : {};
    const list = [];
    for (const [id, entry] of Object.entries(src)) {
      const key = String(id).toLowerCase();
      if (!ID_RE.test(key)) continue;
      const e = normalizeEntry(entry);
      if (e) list.push([key, e]);
    }
    list
      .sort((a, b) => lastAt(b[1]) - lastAt(a[1]))
      .slice(0, CHANNEL_MAX)
      .forEach(([id, e]) => (out.channels[id] = e));
    return out;
  }
  const lastAt = (e) => Math.max(e.u || 0, e.f.length ? e.f[e.f.length - 1].at : 0);

  // ── 상태 ────────────────────────────────────────────────────────────────────
  let data = { v: 1, channels: {} };
  let loaded = false;
  let loading = null;
  let saveTimer = 0;
  let lastSavedJson = "";
  const listeners = new Set();
  const storage = () => {
    try {
      return chrome.runtime?.id ? chrome.storage?.local || null : null;
    } catch {
      return null;
    }
  };

  function load() {
    if (loaded) return Promise.resolve(data);
    if (loading) return loading;
    loading = (async () => {
      try {
        const got = await storage()?.get(KEY);
        data = normalize(got?.[KEY]);
      } catch {}
      loaded = true;
      try {
        chrome.storage.onChanged.addListener((changes, area) => {
          if (area !== "local" || !changes[KEY]) return;
          const json = JSON.stringify(changes[KEY].newValue ?? null);
          if (json === lastSavedJson || saveTimer) return;
          data = normalize(changes[KEY].newValue);
          emit();
        });
      } catch {}
      emit();
      return data;
    })();
    return loading;
  }
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = 0;
      try {
        lastSavedJson = JSON.stringify(data);
        storage()?.set({ [KEY]: data });
      } catch {}
    }, 300);
  }
  function emit() {
    listeners.forEach((fn) => {
      try {
        fn();
      } catch {}
    });
  }

  const get = (id) => data.channels[String(id || "").toLowerCase()] || null;
  const hasText = (id) => !!get(id)?.text.trim();
  const has = (id) => !!get(id);

  function touch(id, meta) {
    const key = String(id || "").toLowerCase();
    if (!ID_RE.test(key)) return null;
    const entry = data.channels[key] || { n: "", img: "", text: "", u: 0, f: [] };
    if (meta?.name) entry.n = String(meta.name).slice(0, 100);
    if (meta?.img && /^https:\/\//.test(meta.img)) entry.img = String(meta.img).split("?")[0].slice(0, 1000);
    data.channels[key] = entry;
    return entry;
  }
  function prune(id) {
    const key = String(id || "").toLowerCase();
    const e = data.channels[key];
    if (e && !e.text.trim() && !e.f.length) delete data.channels[key];
  }
  function setText(id, text, meta) {
    const entry = touch(id, meta);
    if (!entry) return;
    entry.text = String(text || "").slice(0, TEXT_MAX);
    entry.u = Date.now();
    prune(id);
    save();
    emit();
  }
  // 팔로우(on)·해제 기록. via 가 없으면(자동 기록 끔) 날짜만 남는다.
  //   ⚠ 해제는 메모나 기록이 이미 있는 채널에만 남긴다(메모 없는 채널을 해제할 때마다 빈 기록이 쌓이지 않게).
  function recordFollow(id, on, via, meta) {
    const key = String(id || "").toLowerCase();
    if (!ID_RE.test(key)) return;
    if (!on && !data.channels[key]) return;
    const entry = touch(key, meta);
    const last = entry.f[entry.f.length - 1];
    // 같은 요청이 fetch·XHR 양쪽이나 여러 프레임에서 겹쳐 들어와도 한 번만.
    if (last && last.on === !!on && Date.now() - last.at < 5000) return;
    const event = { at: Date.now(), on: !!on };
    if (via) event.via = String(via).slice(0, VIA_MAX);
    entry.f = [...entry.f, event].slice(-EVENT_MAX);
    save();
    emit();
  }
  function removeEvent(id, at) {
    const entry = get(id);
    if (!entry) return;
    // 같은 밀리초에 남은 기록이 둘이어도 하나만 지운다.
    const index = entry.f.findIndex((e) => e.at === at);
    if (index < 0) return;
    entry.f = entry.f.filter((_, i) => i !== index);
    prune(id);
    save();
    emit();
  }
  function updateMeta(id, meta) {
    const entry = get(id);
    if (!entry || !meta) return;
    const name = String(meta.name || "").slice(0, 100);
    const img = meta.img && /^https:\/\//.test(meta.img) ? String(meta.img).split("?")[0] : "";
    if ((name && name !== entry.n) || (img && img !== entry.img)) {
      if (name) entry.n = name;
      if (img) entry.img = img;
      save();
    }
  }

  // ── 글 ──────────────────────────────────────────────────────────────────────
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const pad = (n) => String(n).padStart(2, "0");
  function dateText(at) {
    const d = new Date(at);
    const sameYear = d.getFullYear() === new Date().getFullYear();
    return `${sameYear ? "" : `${d.getFullYear()}.`}${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  const eventText = (e) => `${e.on ? "팔로우" : "팔로우 해제"}${e.via ? ` · ${e.via}` : ""}`;
  // 지금 팔로우 상태로 보이는 마지막 기록. 해제가 마지막이면 '해제함' 표시.
  const lastEvent = (entry) => entry?.f?.[entry.f.length - 1] || null;

  // 메모 배지(icons/channel-memo.png 를 정사각 SVG 에 채운다). 치지직 인증 마크처럼 이름 옆 그림 배지로 보인다.
  // 바탕은 칠하지 않는다(흰 바탕은 다크 모드에서 흰 타일로 떴다).
  // 크기·모서리·꺼진 모양(회색)은 CSS 가 정한다. pattern·clipPath id 는 문서 안에서 겹치지 않게 번호를 붙인다.
  const BADGE_PATH = "icons/channel-memo.png";
  let badgeSeq = 0;
  function badgeUrl() {
    try {
      return globalThis.chrome?.runtime?.getURL?.(BADGE_PATH) || "";
    } catch {
      return ""; // 확장을 다시 불러온 뒤 남은 옛 스크립트
    }
  }
  function badgeSvg() {
    const n = `cheese-cmemo-${++badgeSeq}`;
    return (
      `<svg class="cheese-cmemo-badge" viewBox="0 0 1200 1200" fill="none" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" aria-hidden="true" focusable="false">` +
      `<g clip-path="url(#${n}-clip)">` +
      `<rect width="1200" height="1200" fill="url(#${n}-pat)"></rect></g>` +
      `<defs><pattern id="${n}-pat" patternContentUnits="objectBoundingBox" width="1" height="1">` +
      `<use xlink:href="#${n}-img" transform="scale(0.000833333)"></use></pattern>` +
      `<clipPath id="${n}-clip"><rect width="1200" height="1200" fill="white"></rect></clipPath>` +
      `<image id="${n}-img" width="1200" height="1200" preserveAspectRatio="none" xlink:href="${esc(badgeUrl())}"></image>` +
      `</defs></svg>`
    );
  }

  function summaryHtml(entry, { lines = 3 } = {}) {
    const text = entry.text.trim();
    const ev = lastEvent(entry);
    return (
      (text ? `<p class="cheese-cmemo-text" style="-webkit-line-clamp:${lines}">${esc(text)}</p>` : "") +
      (ev
        ? `<p class="cheese-cmemo-event${ev.on ? "" : " is-off"}"><time>${esc(dateText(ev.at))}</time> ${esc(eventText(ev))}</p>`
        : "")
    );
  }

  // ── 편집 팝오버 ─────────────────────────────────────────────────────────────
  let pop = null;
  let popCleanup = null;
  function closeEditor() {
    popCleanup?.();
    popCleanup = null;
    pop?.remove();
    pop = null;
  }
  function place(el, anchor, { side = "below" } = {}) {
    const r = anchor.getBoundingClientRect();
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left;
    let top;
    if (side === "right") {
      left = r.right + 10;
      top = r.top;
      if (left + w > vw - 8) left = Math.max(8, r.left - w - 10);
    } else {
      left = r.left;
      top = r.bottom + 8;
      if (top + h > vh - 8) top = r.top - h - 8;
    }
    left = Math.min(Math.max(8, left), Math.max(8, vw - w - 8));
    top = Math.min(Math.max(8, top), Math.max(8, vh - h - 8));
    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
  }
  function themeClass() {
    return document.documentElement.classList.contains("theme_dark") || document.querySelector(".theme_dark")
      ? " is-dark"
      : "";
  }

  async function openEditor(id, anchor, meta = {}) {
    await load();
    const key = String(id || "").toLowerCase();
    if (!ID_RE.test(key)) return;
    if (pop?.dataset.cmemoId === key) {
      closeEditor();
      return;
    }
    closeEditor();
    hideTip();
    updateMeta(key, meta);
    const entry = get(key);
    const name = meta.name || entry?.n || "채널";
    // 화면에서 읽은 주소에는 이미 크기 인자(?type=…)가 붙어 있다 → 떼고 작은 크기로 다시 붙인다.
    const img = String(meta.img || entry?.img || "").split("?")[0];
    pop = document.createElement("div");
    pop.className = `cheese-cmemo-pop${themeClass()}`;
    pop.dataset.cmemoId = key;
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", `${name} 채널 메모`);
    const render = () => {
      const e = get(key);
      const events = (e?.f || []).slice().reverse();
      pop.querySelector(".cheese-cmemo-events")?.replaceWith(eventsEl(events));
    };
    const eventsEl = (events) => {
      const ul = document.createElement("ul");
      ul.className = "cheese-cmemo-events";
      ul.hidden = !events.length;
      ul.innerHTML = events
        .map(
          (e) =>
            `<li class="${e.on ? "" : "is-off"}"><time>${esc(dateText(e.at))}</time><span>${esc(eventText(e))}</span>` +
            `<button type="button" data-cmemo-event="${e.at}" aria-label="이 기록 지우기" title="이 기록 지우기">✕</button></li>`,
        )
        .join("");
      return ul;
    };
    pop.innerHTML =
      `<div class="cheese-cmemo-head">` +
      (img ? `<img src="${esc(img)}?type=f60_60_na" alt="">` : `<span class="cheese-cmemo-noimg"></span>`) +
      `<b>${esc(name)}</b><span class="cheese-cmemo-saved" aria-live="polite"></span>` +
      `<button type="button" data-cmemo-close aria-label="닫기">✕</button></div>` +
      `<ul class="cheese-cmemo-events"></ul>` +
      `<textarea maxlength="${TEXT_MAX}" placeholder="이 채널을 어디서 알게 됐는지, 왜 팔로우했는지 등을 적어 두세요."></textarea>` +
      `<div class="cheese-cmemo-foot"><small class="cheese-cmemo-count"></small><small>자동으로 저장됩니다</small></div>`;
    document.body.appendChild(pop);
    render();
    const area = pop.querySelector("textarea");
    area.value = entry?.text || "";
    const count = pop.querySelector(".cheese-cmemo-count");
    const saved = pop.querySelector(".cheese-cmemo-saved");
    const syncCount = () => (count.textContent = `${area.value.length.toLocaleString()} / ${TEXT_MAX.toLocaleString()}`);
    syncCount();
    let typing = 0;
    area.addEventListener("input", () => {
      syncCount();
      clearTimeout(typing);
      saved.textContent = "";
      typing = setTimeout(() => {
        setText(key, area.value, { name, img });
        saved.textContent = "저장됨";
      }, 400);
    });
    const flush = () => {
      if (!typing) return;
      clearTimeout(typing);
      typing = 0;
      if ((get(key)?.text || "") !== area.value) setText(key, area.value, { name, img });
    };
    pop.addEventListener("click", (event) => {
      const t = event.target instanceof Element ? event.target : null;
      if (!t) return;
      if (t.closest("[data-cmemo-close]")) {
        flush();
        closeEditor();
        return;
      }
      const del = t.closest("[data-cmemo-event]");
      if (del) {
        removeEvent(key, Number(del.dataset.cmemoEvent));
        render();
      }
    });
    const onDown = (event) => {
      if (!pop || pop.contains(event.target) || anchor.contains?.(event.target)) return;
      flush();
      closeEditor();
    };
    const onKey = (event) => {
      if (event.key !== "Escape" || !pop) return;
      event.stopPropagation();
      flush();
      closeEditor();
    };
    const onScroll = () => anchor.isConnected && pop && place(pop, anchor);
    document.addEventListener("pointerdown", onDown, true);
    // ⚠ window 캡처에서 먼저 받아 멈춘다. 팔로잉 정리 창도 document 캡처로 Esc 를 받아 창째 닫았다.
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", onScroll);
    popCleanup = () => {
      flush();
      document.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", onScroll);
    };
    place(pop, anchor);
    area.focus();
    area.setSelectionRange(area.value.length, area.value.length);
  }

  // ── 마우스를 올리면 보이는 내용 ─────────────────────────────────────────────
  let tip = null;
  let tipTimer = 0;
  let tipFollow = 0;
  let tipFor = null;
  function hideTip() {
    clearTimeout(tipTimer);
    clearInterval(tipFollow);
    tipTimer = 0;
    tipFollow = 0;
    tipFor = null;
    tip?.remove();
    tip = null;
  }
  // 같은 자리에 뜨는 다른 말풍선: 치지직 사이드바 항목 말풍선(항목 안 _tooltip_), 우리 라이브 미리보기·
  // 채널 정보 툴팁, 헤더 팔로우 말풍선. ⚠ 미리보기는 영상을 받은 뒤 늦게 뜨고 크기도 바뀌므로 한 번만
  // 비켜서는 덮였다(미리보기가 위). 떠 있는 동안 계속 비켜 선다.
  function tipObstacles(anchor) {
    const list = [
      ...anchor.querySelectorAll('[class*="_tooltip_"], [role="tooltip"], .cheese-header-follow-tooltip'),
      document.getElementById("cheese-follow-preview"),
      document.getElementById("cheese-follow-channel-tooltip"),
    ];
    return list
      .filter((el) => el && el !== tip && !el.contains(tip))
      .map((el) => {
        const r = el.getBoundingClientRect();
        if (r.width < 40 || r.height < 16) return null;
        const style = getComputedStyle(el);
        if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity || 1) < 0.05) return null;
        return r;
      })
      .filter(Boolean);
  }
  function placeTip(anchor, side) {
    if (!tip) return;
    place(tip, anchor, { side });
    const obstacles = tipObstacles(anchor);
    if (!obstacles.length) return;
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    const vh = window.innerHeight;
    let left = parseFloat(tip.style.left) || 0;
    let top = parseFloat(tip.style.top) || 0;
    const overlaps = (o) => !(o.right <= left || o.left >= left + w || o.bottom <= top || o.top >= top + h);
    for (let i = 0; i < 4; i += 1) {
      const hits = obstacles.filter(overlaps);
      if (!hits.length) break;
      const below = Math.max(...hits.map((o) => o.bottom)) + 6;
      const above = Math.min(...hits.map((o) => o.top)) - h - 6;
      if (below + h <= vh - 8) {
        top = below;
        left = Math.min(...hits.map((o) => o.left));
      } else if (above >= 8) {
        top = above;
        left = Math.min(...hits.map((o) => o.left));
      } else {
        left = Math.max(...hits.map((o) => o.right)) + 8;
      }
    }
    left = Math.min(Math.max(8, left), Math.max(8, window.innerWidth - w - 8));
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
  }
  function showTip(id, anchor, side) {
    const entry = get(id);
    if (!entry || pop) return;
    hideTip();
    tipFor = anchor;
    tipTimer = setTimeout(() => {
      if (tipFor !== anchor || !anchor.isConnected) return;
      tip = document.createElement("div");
      tip.className = `cheese-cmemo-tip${themeClass()}`;
      tip.setAttribute("role", "tooltip");
      tip.innerHTML =
        `<div class="cheese-cmemo-tip-head">${badgeSvg()}<b>${esc(entry.n || "채널")} 메모</b></div>` + summaryHtml(entry, { lines: 6 });
      document.body.appendChild(tip);
      placeTip(anchor, side);
      tipFollow = setInterval(() => {
        if (!tip || !anchor.isConnected) return hideTip();
        placeTip(anchor, side);
      }, 120);
    }, 350);
  }
  let hoverBound = false;
  function bindHover() {
    if (hoverBound) return;
    hoverBound = true;
    document.addEventListener(
      "pointerover",
      (event) => {
        const t = event.target instanceof Element ? event.target : null;
        const host = t?.closest("[data-cheese-cmemo]");
        if (!host) {
          if (tipFor && !tip?.contains(t)) hideTip();
          return;
        }
        if (host === tipFor) return;
        showTip(host.dataset.cheeseCmemo, host, host.dataset.cheeseCmemoSide || "below");
      },
      { passive: true },
    );
    document.addEventListener("pointerdown", () => hideTip(), { capture: true, passive: true });
  }

  // ── 보이는 자리 꾸미기 ─────────────────────────────────────────────────────
  const channelIdFromHref = (href) => String(href || "").match(/^(?:https:\/\/chzzk\.naver\.com)?\/(?:live\/)?([0-9a-f]{32})(?:[/?#]|$)/i)?.[1]?.toLowerCase() || "";
  function channelIdNear(el) {
    let node = el;
    for (let depth = 0; node && depth < 8; depth += 1) {
      for (const a of node.querySelectorAll?.("a[href]") || []) {
        const id = channelIdFromHref(a.getAttribute("href"));
        if (id) return id;
      }
      node = node.parentElement;
    }
    return "";
  }
  const isFollowerCount = (el) => /^팔로워\s/.test((el.firstChild?.nodeValue || el.textContent || "").trim());

  // 채널 이름 옆 메모 배지 버튼. 메모 글이나 팔로우 기록이 있으면 색이 있고(is-on), 없으면 회색. 마우스를 올리면 내용.
  function makeButton() {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cheese-cmemo-btn";
    btn.innerHTML = badgeSvg();
    // 검색·팔로잉 카드에서는 이름이 채널 링크 안에 있다 → 링크로 넘어가지 않게 막는다.
    btn.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      void openEditor(btn.dataset.cheeseCmemoFor, btn, { name: btn.dataset.name, img: btn.dataset.img });
    });
    return btn;
  }
  function syncButton(btn, id, name, img) {
    const entry = get(id);
    btn.dataset.name = name;
    btn.dataset.img = img;
    btn.dataset.cheeseCmemoFor = id;
    const state = `${id}|${entry ? 1 : 0}|${entry?.text.trim() ? 1 : 0}`;
    if (btn.dataset.state !== state) {
      btn.dataset.state = state;
      btn.classList.toggle("is-on", !!entry);
      btn.setAttribute("aria-label", entry ? "채널 메모 보기·고치기" : "채널 메모 쓰기");
      btn.title = entry ? "" : "채널 메모";
      if (entry) btn.dataset.cheeseCmemo = id;
      else delete btn.dataset.cheeseCmemo;
    }
    if (entry) updateMeta(id, { name, img });
  }

  // 라이브·다시보기·채널 홈의 채널 줄: "팔로워 N명"으로 줄을 찾는다(클래스 해시가 자주 바뀐다).
  function pageKind(path) {
    if (/^\/live\/[0-9a-f]{32}/i.test(path)) return "live";
    if (/^\/video\/\d+/.test(path)) return "video";
    if (/^\/[0-9a-f]{32}(?:\/|$)/i.test(path)) return "home";
    const bare = path.replace(/\/+$/, "") || "/";
    if (bare === "/search") return "search";
    if (bare === "/following") return "following";
    return "";
  }
  function ensureChannelLine(on, page, body, used) {
    if (!on || !["live", "video", "home"].includes(page)) return;
    const path = location.pathname;
    const count = [...body.querySelectorAll('[class*="_count_"], [class*="_cell_"]')].find(
      (el) => isFollowerCount(el) && !el.closest('ul, [role="list"], .cheese-cmemo-pop'),
    );
    if (!count) return;
    const info = count.closest('[class*="_information_"]') || count.parentElement;
    const nameBox = info?.querySelector('[class*="_name_"]');
    if (!nameBox) return;
    const target = nameBox.querySelector('[class*="_link_wrap_"]') || nameBox;
    const id = page === "home" ? path.split("/")[1].toLowerCase() : page === "live" ? path.split("/")[2].toLowerCase() : channelIdNear(info);
    if (!ID_RE.test(id)) return;
    const name = (nameBox.querySelector('[class*="_text_"]')?.textContent || "").trim();
    const img = info.closest('[class*="_row_"], [class*="_container_"]')?.querySelector("img")?.getAttribute("src") || "";
    let btn = target.querySelector(":scope > .cheese-cmemo-btn");
    if (!btn) {
      btn = makeButton();
      target.appendChild(btn);
    }
    used.add(btn);
    syncButton(btn, id, name, img);
  }

  // 검색 채널 카드·팔로잉 채널 탭 카드(같은 치지직 부품, 2026-11-24 실측):
  //   div._container_ > a._thumbnail_[href="/<id>"] img + a._wrapper_[href="/<id>"] > strong._channel_ >
  //   span._ellipsis_(이름 _text_ + 인증 마크) (+ p._follower_ "팔로워 N명") + div._control_(팔로우 버튼).
  //   버튼은 strong 안 이름 뒤에 둔다(링크 안이라 누르면 넘어가지 않게 막는다).
  function ensureCards(places, page, body, used) {
    if (!(page === "search" ? places.search : page === "following" ? places.following : false)) return;
    for (const wrap of body.querySelectorAll('a[class*="_wrapper_"][href]')) {
      const id = channelIdFromHref(wrap.getAttribute("href"));
      if (!id) continue;
      const card = wrap.parentElement;
      const thumb = card?.querySelector(':scope > a[class*="_thumbnail_"]');
      if (!thumb || channelIdFromHref(thumb.getAttribute("href")) !== id) continue;
      const nameEl = wrap.querySelector('[class*="_text_"]');
      const target = nameEl?.closest('strong, [class*="_channel_"], [class*="_name_"]') || nameEl?.parentElement;
      if (!target || !wrap.contains(target)) continue;
      let btn = target.querySelector(":scope > .cheese-cmemo-btn");
      if (!btn) {
        btn = makeButton();
        btn.classList.add("is-card");
        target.appendChild(btn);
      }
      used.add(btn);
      syncButton(btn, id, (nameEl.textContent || "").trim(), thumb.querySelector("img")?.getAttribute("src") || "");
    }
  }

  function ensureButtons(on, places = NO_PLACES) {
    const page = pageKind(location.pathname);
    const body = document.getElementById("layout-body");
    const used = new Set();
    if (on && page && body) {
      ensureChannelLine(on, page, body, used);
      ensureCards(places, page, body, used);
    }
    // 예전 판의 채널 홈 메모 줄도 함께 걷는다.
    document.querySelectorAll(".cheese-cmemo-btn, .cheese-cmemo-line").forEach((el) => {
      if (!used.has(el)) el.remove();
    });
  }

  // 사진 모서리 점 + 마우스를 올리면 내용. host 는 마우스를 올릴 요소, img 는 점을 붙일 사진.
  function mark(host, id, side) {
    const entry = id ? get(id) : null;
    const dotHost = host.querySelector("img")?.parentElement;
    let dot = host.querySelector(".cheese-cmemo-dot");
    if (!entry || !entry.text.trim()) {
      dot?.remove();
      if (host.dataset.cheeseCmemo) delete host.dataset.cheeseCmemo;
      return;
    }
    if (host.dataset.cheeseCmemo !== id) {
      host.dataset.cheeseCmemo = id;
      host.dataset.cheeseCmemoSide = side;
    }
    if (!dot && dotHost) {
      dot = document.createElement("i");
      dot.className = "cheese-cmemo-dot";
      dot.setAttribute("aria-hidden", "true");
      if (getComputedStyle(dotHost).position === "static") dotHost.classList.add("cheese-cmemo-dot-host");
      dotHost.appendChild(dot);
    }
  }
  function ensureLists(places = NO_PLACES) {
    const hosts = [];
    const sidebar = places.sidebar ? document.getElementById("sidebar") : null;
    if (sidebar) {
      sidebar.querySelectorAll('nav[class*="_section_"], #cheese-custom-follow').forEach((nav) => {
        const label = nav.getAttribute("aria-label") || nav.querySelector("h2, h3, strong")?.textContent || "";
        if (nav.id !== "cheese-custom-follow" && !/팔로/.test(label)) return;
        nav.querySelectorAll("li").forEach((li) => {
          const id = (/^[0-9a-f]{32}$/i.test(li.dataset.channelId || "") ? li.dataset.channelId : channelIdNear(li))?.toLowerCase();
          if (id && li.querySelector("img")) hosts.push([li, id, "right"]);
        });
      });
    }
    if (places.header) {
      document.querySelectorAll(".cheese-header-follow-item[data-channel-id]").forEach((li) => {
        hosts.push([li, String(li.dataset.channelId).toLowerCase(), "below"]);
      });
    }
    // 팔로잉 채널 탭·검색 카드는 이름 옆 메모 버튼(ensureCards)으로 보인다.
    // 끈 자리(또는 전부 끔)의 점·호버 표시는 걷어 낸다.
    const keep = new Set(hosts.map(([host]) => host));
    document.querySelectorAll(".cheese-cmemo-dot").forEach((el) => {
      if (![...keep].some((host) => host.contains(el))) el.remove();
    });
    document.querySelectorAll("[data-cheese-cmemo]:not(.cheese-cmemo-btn)").forEach((el) => {
      if (!keep.has(el)) delete el.dataset.cheeseCmemo;
    });
    hosts.forEach(([host, id, side]) => mark(host, id, side));
  }

  // 목록·카드 자리별 표시(설정 '목록·카드에 표시' 하위 옵션): sidebar·header 는 사진 모서리 점,
  // following·search 는 카드 이름 옆 버튼.
  const NO_PLACES = Object.freeze({ sidebar: false, header: false, following: false, search: false });
  let lastOpts = { on: false, places: NO_PLACES };
  function ensure(opts) {
    const on = !!opts?.on;
    const places = { ...NO_PLACES };
    // 예전 호출(lists: true/false)도 받는다.
    const given = opts?.places || (opts?.lists ? { sidebar: true, header: true, following: true, search: true } : null);
    if (on && given) for (const k of Object.keys(places)) places[k] = given[k] === true;
    lastOpts = { on, places };
    if (!lastOpts.on) {
      ensureButtons(false);
      ensureLists(NO_PLACES);
      closeEditor();
      hideTip();
      return;
    }
    bindHover();
    if (!loaded) {
      void load();
      return;
    }
    ensureButtons(true, lastOpts.places);
    ensureLists(lastOpts.places);
  }
  // 저장소가 바뀌면(다른 탭·설정) 다시 꾸민다.
  listeners.add(() => {
    if (typeof document === "undefined" || !document.body) return;
    if (lastOpts.on) {
      document.querySelectorAll(".cheese-cmemo-btn").forEach((b) => delete b.dataset.state);
      ensureButtons(true, lastOpts.places);
      ensureLists(lastOpts.places);
    }
  });

  // 팔로잉 정리 창 한 줄(이름 아래). 메모가 없으면 쓰기 버튼만.
  function rowHtml(id) {
    const entry = get(id);
    const text = entry?.text.trim() || "";
    const ev = lastEvent(entry);
    return (
      `<span class="cheese-cmemo-row">` +
      `<button type="button" class="cheese-cmemo-row-btn${entry ? " is-on" : ""}" data-cmemo-open="${esc(id)}" aria-label="${entry ? "채널 메모 고치기" : "채널 메모 쓰기"}" title="${entry ? "채널 메모 고치기" : "채널 메모 쓰기"}">${badgeSvg()}</button>` +
      (text
        ? `<span class="cheese-cmemo-row-text">${esc(text.replace(/\s+/g, " "))}</span>`
        : ev?.via
          ? `<span class="cheese-cmemo-row-text is-event">${esc(eventText(ev))}</span>`
          : "") +
      `</span>`
    );
  }

  globalThis.CheeseChannelMemo = {
    KEY,
    TEXT_MAX,
    normalize,
    load,
    get,
    has,
    hasText,
    setText,
    recordFollow,
    removeEvent,
    openEditor,
    closeEditor,
    ensure,
    rowHtml,
    onChange: (fn) => listeners.add(fn),
    dateText,
    eventText,
  };
})();

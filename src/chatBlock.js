// 채팅 차단 관리 페이지(chatBlock.html). 설정 화면에 있던 세 목록(사용자 차단, 단어·정규식, 이모티콘)을
//   넓은 화면에서 찾고 고르고 해제하도록 옮겼다. 설정에는 스위치와 개수·'관리 열기' 단추만 남는다.
// 저장 키는 content.js·chatTimestamp.js·commentBlock.js 와 같다. 이 페이지는 chrome.storage.local 에
//   바로 쓰고, 다른 탭(치지직·설정)에서 바뀐 것은 storage.onChanged 로 받아 다시 그린다.
(() => {
  "use strict";

  const COMMENT_BLOCK_KEY = "cheeseCommentBlocks";
  const CHAT_WORD_FILTER_KEY = "cheeseChatWordFilters";
  const CHAT_BLOCKED_EMOTICONS_KEY = "cheeseChatBlockedEmoticons";
  const CHEEMO_SEEN_KEY = "cheeseCheemoticonSeen";
  const TAB_KEY = "cheeseChatBlockTab"; // 마지막으로 본 탭(이 브라우저의 편의값, localStorage)
  const THEME_KEY = "cheeseSearchTheme"; // themeInit.js·설정과 같은 키

  // ⚠ 상한은 content.js CHAT_WORD_FILTER_MAX·chatTimestamp.js 이모티콘 상한과 같아야 한다.
  const WORD_MAX = 2000;
  const WORD_NOTICE_AT = 300;
  const EMO_MAX = 5000;
  const EMO_PAGE = 600; // 이모티콘 격자는 이만큼씩 그린다(5,000개를 한 번에 그리면 처음 뜨는 게 늦다)

  const $ = (id) => document.getElementById(id);
  const esc = (value) =>
    String(value == null ? "" : value).replace(
      /[&<>"']/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
    );
  const fmtNum = (n) => Number(n || 0).toLocaleString("ko-KR");

  async function storageGet(keys) {
    try {
      return (await chrome.storage.local.get(keys)) || {};
    } catch {
      return {};
    }
  }
  function storageSet(obj) {
    try {
      void chrome.storage.local.set(obj);
    } catch {}
  }

  // ── 토스트 ─────────────────────────────────────────────────────────────
  const toastEl = $("cbToast");
  let toastTimer = 0;
  function toast(text, kind) {
    if (!toastEl || !text) return;
    clearTimeout(toastTimer);
    toastEl.textContent = text;
    toastEl.dataset.kind = kind || "";
    toastEl.hidden = false;
    void toastEl.offsetHeight;
    toastEl.classList.add("is-show");
    toastTimer = setTimeout(() => {
      toastEl.classList.remove("is-show");
      toastTimer = setTimeout(() => (toastEl.hidden = true), 200);
    }, 2600);
  }

  function hint(el, text, kind) {
    if (!el) return;
    clearTimeout(el._timer);
    el.textContent = text || "";
    el.dataset.kind = kind || "";
    if (text && kind !== "busy") {
      el._timer = setTimeout(() => {
        el.textContent = "";
        el.dataset.kind = "";
      }, 3500);
    }
  }

  // ── 확인 창(직접 그린 모달) ───────────────────────────────────────────────
  // buttons: [{ label, kind: "danger"|"primary"|"", onClick }] — 취소는 늘 맨 앞에 붙는다.
  function openModal({ title, bodyHtml, buttons }) {
    document.getElementById("cbModal")?.remove();
    const back = document.createElement("div");
    back.id = "cbModal";
    back.className = "cb-modal-backdrop";
    back.innerHTML =
      `<div class="cb-modal" role="dialog" aria-modal="true" aria-labelledby="cbModalTitle">` +
      `<div class="cb-modal-title" id="cbModalTitle">${esc(title)}</div>` +
      `<p class="cb-modal-body">${bodyHtml}</p>` +
      `<div class="cb-modal-actions"><button type="button" class="cb-btn" data-modal="cancel">취소</button>` +
      buttons
        .map(
          (b, i) =>
            `<button type="button" class="cb-btn${b.kind ? ` cb-btn-${b.kind}` : ""}" data-modal="${i}">${esc(b.label)}</button>`,
        )
        .join("") +
      `</div></div>`;
    document.body.appendChild(back);
    const close = () => {
      back.remove();
      document.removeEventListener("keydown", onKey, true);
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      }
    };
    document.addEventListener("keydown", onKey, true);
    back.addEventListener("click", (e) => {
      if (e.target === back) return close();
      const btn = e.target.closest("[data-modal]");
      if (!btn) return;
      close();
      if (btn.dataset.modal === "cancel") return;
      buttons[Number(btn.dataset.modal)]?.onClick?.();
    });
    back.querySelector(`[data-modal="${buttons.length - 1}"]`)?.focus();
  }

  // ── 직접 그린 펼침 메뉴 ───────────────────────────────────────────────────
  function bindSelect(root, onChange) {
    if (!root) return;
    const trigger = root.querySelector(".cb-select-trigger");
    const list = root.querySelector(".cb-select-list");
    const label = root.querySelector(".cb-select-label");
    const options = [...list.querySelectorAll("[role=option]")];
    const setOpen = (open) => {
      list.hidden = !open;
      trigger.setAttribute("aria-expanded", String(open));
      root.classList.toggle("is-open", open);
    };
    const pick = (value) => {
      const opt = options.find((o) => o.dataset.value === value) || options[0];
      root.dataset.value = opt.dataset.value;
      label.textContent = opt.textContent;
      options.forEach((o) => o.setAttribute("aria-selected", String(o === opt)));
    };
    trigger.addEventListener("click", () => setOpen(list.hidden));
    list.addEventListener("click", (e) => {
      const opt = e.target.closest("[role=option]");
      if (!opt) return;
      pick(opt.dataset.value);
      setOpen(false);
      onChange(root.dataset.value);
    });
    document.addEventListener("click", (e) => {
      if (!root.contains(e.target)) setOpen(false);
    });
    root.addEventListener("keydown", (e) => {
      if (e.key === "Escape") setOpen(false);
    });
    pick(root.dataset.value);
  }

  // ── 탭 ────────────────────────────────────────────────────────────────
  const TABS = ["user", "word", "emoticon"];
  function showTab(name, remember = true) {
    const tab = TABS.includes(name) ? name : "user";
    document.querySelectorAll(".cb-tab").forEach((btn) => {
      btn.setAttribute("aria-selected", String(btn.dataset.tab === tab));
    });
    document.querySelectorAll(".cb-panel").forEach((panel) => {
      panel.hidden = panel.dataset.panel !== tab;
    });
    if (remember) {
      try {
        localStorage.setItem(TAB_KEY, tab);
      } catch {}
      if (location.hash !== `#${tab}`) history.replaceState(null, "", `#${tab}`);
    }
    // 가상 스크롤은 보일 때 높이를 알 수 있다.
    if (tab === "user") renderUserWindow();
  }
  document.querySelector(".cb-tabs")?.addEventListener("click", (e) => {
    const btn = e.target.closest(".cb-tab");
    if (btn) showTab(btn.dataset.tab);
  });
  window.addEventListener("hashchange", () => showTab(location.hash.slice(1), false));

  function setTabCount(name, n) {
    const el = document.querySelector(`[data-count="${name}"]`);
    if (el) el.textContent = fmtNum(n);
  }

  // ── 테마 ──────────────────────────────────────────────────────────────
  function paintThemeButton() {
    const btn = $("cbTheme");
    if (!btn) return;
    const dark = document.documentElement.dataset.theme === "dark";
    btn.innerHTML = dark
      ? `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4"/></svg>`
      : `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`;
    btn.title = dark ? "라이트 모드로 전환" : "다크 모드로 전환";
  }
  $("cbTheme")?.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {}
    paintThemeButton();
  });

  function download(filename, text, mime) {
    try {
      const url = URL.createObjectURL(new Blob([text], { type: mime }));
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {}
  }
  function stamp() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
  }
  function formatDate(ms) {
    const n = Number(ms);
    if (!Number.isFinite(n) || n <= 0) return "";
    try {
      return new Date(n).toLocaleString("ko-KR", {
        year: "2-digit",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return "";
    }
  }

  // 치지직 탭(content.js)에 대행을 맡긴다. 치지직 차단·해제는 로그인 쿠키가 있는 치지직 페이지에서만 된다.
  async function sendToChzzkTab(message) {
    try {
      const tabs = await chrome.tabs.query({ url: "https://chzzk.naver.com/*" });
      for (const tab of tabs || []) {
        if (tab.discarded) continue;
        const res = await new Promise((resolve) =>
          chrome.tabs.sendMessage(tab.id, message, (r) => resolve(chrome.runtime.lastError ? null : r)),
        );
        if (res?.ok) return true;
      }
    } catch {}
    return false;
  }

  // ══ 사용자 ══════════════════════════════════════════════════════════════
  let users = [];
  const userSelected = new Set(); // userIdHash
  let userView = []; // 검색·정렬을 거친 지금 보이는 목록
  let userSort = "recent";
  const userRowsEl = $("cbUserRows");
  const userViewport = $("cbUserViewport");
  const userSizer = $("cbUserSizer");
  const USER_ROW_H = 60; // 줄 높이 고정(가상 스크롤 계산이 정확해진다)
  const USER_OVERSCAN = 6;

  function normalizeUsers(list) {
    return (Array.isArray(list) ? list : []).filter((b) => b && typeof b.userIdHash === "string" && b.userIdHash);
  }

  function userMatches(b, q) {
    if (!q) return true;
    const has = (v) => String(v || "").toLowerCase().includes(q);
    if (has(b.nickname) || has(b.reason) || has(b.userIdHash)) return true;
    return (Array.isArray(b.nicknameHistory) ? b.nicknameHistory : []).some((h) => has(h?.nickname));
  }

  function sortUsers(list) {
    const at = (b) => Number(b.blockedAt || 0);
    const name = (b) => String(b.nickname || "");
    const byRecent = (a, b) => at(b) - at(a);
    if (userSort === "oldest") return list.sort((a, b) => at(a) - at(b));
    if (userSort === "name") return list.sort((a, b) => name(a).localeCompare(name(b), "ko") || byRecent(a, b));
    if (userSort === "native")
      return list.sort((a, b) => Number(Boolean(b.nativeBlocked)) - Number(Boolean(a.nativeBlocked)) || byRecent(a, b));
    return list.sort(byRecent);
  }

  function userRowHtml(b) {
    const sel = userSelected.has(b.userIdHash);
    const hist = (Array.isArray(b.nicknameHistory) ? b.nicknameHistory : [])
      .map((h) => String(h?.nickname || ""))
      .filter(Boolean)
      .reverse();
    const histLine = hist.length
      ? `<span class="cb-user-hist" title="${esc(`이전 닉네임: ${hist.join(", ")}`)}">이전: ${esc(hist.join(" · "))}</span>`
      : "";
    const native = b.nativeBlocked ? `<span class="cb-badge" title="치지직 사용자 차단도 되어 있습니다">치지직 차단</span>` : "";
    const hash = esc(b.userIdHash);
    return (
      `<div class="cb-row${sel ? " is-selected" : ""}" data-hash="${hash}" role="checkbox" aria-checked="${sel}" tabindex="0">` +
      `<span class="cb-cell cb-cell-check"><span class="cb-fakebox" aria-hidden="true"></span></span>` +
      `<span class="cb-cell cb-cell-name"><span class="cb-user-name"><span class="cb-ellipsis" title="${esc(b.nickname || "")}">${esc(
        b.nickname || "(닉네임 없음)",
      )}</span>${native}</span>${histLine}</span>` +
      `<span class="cb-cell cb-cell-reason${b.reason ? "" : " is-empty"}" title="${esc(b.reason || "")}">${esc(b.reason || "—")}</span>` +
      `<span class="cb-cell cb-cell-date">${esc(formatDate(b.blockedAt) || "—")}</span>` +
      `<span class="cb-cell cb-cell-uid"><button type="button" class="cb-uid" data-copy="${hash}" title="UID 복사">${hash}</button></span>` +
      `<span class="cb-cell cb-cell-act"><button type="button" class="cb-btn cb-btn-small" data-unblock="${hash}">해제</button></span>` +
      `</div>`
    );
  }

  function renderUserWindow() {
    if (!userRowsEl || !userViewport || !userView.length) return;
    const viewH = userViewport.clientHeight || 520;
    let start = Math.floor(userViewport.scrollTop / USER_ROW_H) - USER_OVERSCAN;
    if (start < 0) start = 0;
    const end = Math.min(userView.length, start + Math.ceil(viewH / USER_ROW_H) + USER_OVERSCAN * 2);
    userRowsEl.style.transform = `translateY(${start * USER_ROW_H}px)`;
    userRowsEl.innerHTML = userView.slice(start, end).map(userRowHtml).join("");
  }

  function updateUserSelection() {
    const n = userSelected.size;
    const count = $("cbUserSelCount");
    if (count) count.textContent = n ? `${fmtNum(n)}명 선택됨` : "모두 선택";
    const removeSel = $("cbUserRemoveSel");
    if (removeSel) removeSel.disabled = n === 0;
    const all = $("cbUserSelectAll");
    if (all) {
      const allSel = userView.length > 0 && userView.every((b) => userSelected.has(b.userIdHash));
      all.checked = allSel;
      all.indeterminate = n > 0 && !allSel;
    }
  }

  function renderUsers() {
    setTabCount("user", users.length);
    const q = String($("cbUserSearch")?.value || "").trim().toLowerCase();
    const existing = new Set(users.map((b) => b.userIdHash));
    [...userSelected].forEach((h) => existing.has(h) || userSelected.delete(h));
    userView = sortUsers(users.filter((b) => userMatches(b, q)));
    const table = $("cbUserTable");
    const empty = $("cbUserEmpty");
    $("cbUserBulk").hidden = !users.length;
    if (!users.length || !userView.length) {
      table.hidden = true;
      empty.hidden = false;
      empty.textContent = users.length ? "검색 결과가 없습니다." : "차단한 사용자가 없습니다.";
      userRowsEl.innerHTML = "";
      updateUserSelection();
      return;
    }
    table.hidden = false;
    empty.hidden = true;
    userSizer.style.height = `${userView.length * USER_ROW_H}px`;
    if (userViewport.scrollTop > userView.length * USER_ROW_H) userViewport.scrollTop = 0;
    renderUserWindow();
    updateUserSelection();
  }

  function saveUsers() {
    storageSet({ [COMMENT_BLOCK_KEY]: users });
  }

  async function removeUsers(hashes, alsoNative) {
    const set = new Set(hashes);
    const nativeTargets = alsoNative ? users.filter((b) => set.has(b.userIdHash) && b.nativeBlocked).map((b) => b.userIdHash) : [];
    const removed = users.filter((b) => set.has(b.userIdHash)).length;
    users = users.filter((b) => !set.has(b.userIdHash));
    hashes.forEach((h) => userSelected.delete(h));
    saveUsers();
    renderUsers();
    if (removed) toast(removed === 1 ? "차단을 해제했습니다." : `${fmtNum(removed)}명의 차단을 해제했습니다.`);
    if (!nativeTargets.length) return;
    let fail = false;
    for (const userHash of nativeTargets) {
      if (!(await sendToChzzkTab({ type: "CHEESE_NATIVE_UNBLOCK_USER", userHash }))) fail = true;
    }
    toast(
      fail
        ? "일부 사용자의 치지직 차단 해제는 처리하지 못했습니다. 치지직 페이지를 연 뒤 다시 시도해 주세요."
        : "치지직 차단도 함께 해제했습니다.",
      fail ? "error" : "",
    );
  }

  // 해제 진입점: 치지직 차단이 섞여 있으면 같이 풀지 묻는다.
  function askRemoveUsers(hashes) {
    if (!hashes.length) return;
    const set = new Set(hashes);
    const native = users.filter((b) => set.has(b.userIdHash) && b.nativeBlocked);
    if (!native.length) {
      if (hashes.length > 1) {
        openModal({
          title: `${fmtNum(hashes.length)}명 차단 해제`,
          bodyHtml: `고른 ${fmtNum(hashes.length)}명의 차단을 해제할까요?`,
          buttons: [{ label: "해제", kind: "danger", onClick: () => removeUsers(hashes, false) }],
        });
      } else {
        void removeUsers(hashes, false);
      }
      return;
    }
    const title = hashes.length === 1 ? `${native[0].nickname || "이 사용자"}님 차단 해제` : `${fmtNum(hashes.length)}명 차단 해제`;
    const body =
      hashes.length === 1
        ? `이 사용자는 <b>치지직 차단</b>도 되어 있습니다. 치지직 차단도 같이 해제할까요?`
        : `고른 ${fmtNum(hashes.length)}명 중 <b>${fmtNum(native.length)}명</b>은 치지직 차단도 되어 있습니다. 치지직 차단도 같이 해제할까요?`;
    openModal({
      title,
      bodyHtml: body,
      buttons: [
        { label: "치즈 플래터만 해제", onClick: () => removeUsers(hashes, false) },
        { label: "둘 다 해제", kind: "danger", onClick: () => removeUsers(hashes, true) },
      ],
    });
  }

  function toggleUserRow(row) {
    const hash = row?.dataset.hash;
    if (!hash) return;
    if (userSelected.has(hash)) userSelected.delete(hash);
    else userSelected.add(hash);
    row.classList.toggle("is-selected", userSelected.has(hash));
    row.setAttribute("aria-checked", String(userSelected.has(hash)));
    updateUserSelection();
  }

  userRowsEl?.addEventListener("click", async (e) => {
    const copy = e.target.closest("[data-copy]");
    if (copy) {
      try {
        await navigator.clipboard.writeText(copy.dataset.copy);
        toast("UID를 복사했습니다.");
      } catch {
        toast("복사하지 못했습니다.", "error");
      }
      return;
    }
    const un = e.target.closest("[data-unblock]");
    if (un) return askRemoveUsers([un.dataset.unblock]);
    toggleUserRow(e.target.closest(".cb-row"));
  });
  userRowsEl?.addEventListener("keydown", (e) => {
    if (e.key !== " " && e.key !== "Enter") return;
    const row = e.target.closest(".cb-row");
    if (!row || e.target !== row) return;
    e.preventDefault();
    toggleUserRow(row);
  });
  let userScrollRaf = 0;
  userViewport?.addEventListener(
    "scroll",
    () => {
      if (userScrollRaf) return;
      userScrollRaf = requestAnimationFrame(() => {
        userScrollRaf = 0;
        renderUserWindow();
      });
    },
    { passive: true },
  );
  window.addEventListener("resize", () => renderUserWindow());

  let userSearchTimer = 0;
  $("cbUserSearch")?.addEventListener("input", () => {
    clearTimeout(userSearchTimer);
    userSearchTimer = setTimeout(renderUsers, 150);
  });
  bindSelect($("cbUserSort"), (value) => {
    userSort = value;
    userViewport.scrollTop = 0;
    renderUsers();
  });
  $("cbUserSelectAll")?.addEventListener("change", (e) => {
    userView.forEach((b) => (e.target.checked ? userSelected.add(b.userIdHash) : userSelected.delete(b.userIdHash)));
    renderUsers();
  });
  $("cbUserRemoveSel")?.addEventListener("click", () => askRemoveUsers([...userSelected]));
  $("cbUserRemoveAll")?.addEventListener("click", () => {
    if (!users.length) return;
    const all = users.map((b) => b.userIdHash);
    const native = users.filter((b) => b.nativeBlocked).length;
    openModal({
      title: "전체 차단 해제",
      bodyHtml:
        `차단한 사용자 ${fmtNum(all.length)}명을 모두 해제할까요?` +
        (native ? ` 그중 <b>${fmtNum(native)}명</b>은 치지직 차단도 되어 있습니다.` : ""),
      buttons: native
        ? [
            { label: "치즈 플래터만 해제", onClick: () => removeUsers(all, false) },
            { label: "둘 다 해제", kind: "danger", onClick: () => removeUsers(all, true) },
          ]
        : [{ label: "전체 해제", kind: "danger", onClick: () => removeUsers(all, false) }],
    });
  });

  // UID 직접 차단
  async function fetchNickname(userHash) {
    try {
      const res = await fetch(`https://api.chzzk.naver.com/service/v1/channels/${encodeURIComponent(userHash)}`, {
        credentials: "include",
      });
      if (!res.ok) return "";
      const j = await res.json();
      return String(j?.content?.channelName || "");
    } catch {
      return "";
    }
  }
  async function addByUid() {
    const input = $("cbUidInput");
    const reasonInput = $("cbUidReason");
    const nativeInput = $("cbUidNative");
    const btn = $("cbUidAdd");
    const hintEl = $("cbUidHint");
    const m = String(input?.value || "").trim().match(/[0-9a-f]{32}/i); // 채널 주소를 붙여 넣어도 된다
    const userHash = m ? m[0].toLowerCase() : "";
    if (!userHash) return hint(hintEl, "올바른 UID(32자리 영숫자)를 입력해 주세요.", "error");
    if (users.some((b) => b.userIdHash === userHash)) return hint(hintEl, "이미 차단 목록에 있는 사용자입니다.", "error");
    btn.disabled = true;
    hint(hintEl, "처리 중…", "busy");
    const wantNative = nativeInput?.checked === true;
    const nativeOk = wantNative ? await sendToChzzkTab({ type: "CHEESE_NATIVE_BLOCK_USER", userHash }) : false;
    const nickname = await fetchNickname(userHash);
    users.push({
      userIdHash: userHash,
      nickname,
      reason: String(reasonInput?.value || "").trim(),
      blockedAt: Date.now(),
      nativeBlocked: nativeOk,
      nicknameHistory: [],
    });
    saveUsers();
    renderUsers();
    input.value = "";
    reasonInput.value = "";
    nativeInput.checked = false;
    btn.disabled = false;
    if (wantNative && !nativeOk) hint(hintEl, "치즈 플래터에 차단했습니다. 치지직 차단은 실패했습니다(치지직 탭을 연 뒤 다시 시도).", "error");
    else hint(hintEl, nativeOk ? "차단했습니다(치지직 차단 포함)." : "차단했습니다.", "ok");
  }
  $("cbUidAdd")?.addEventListener("click", addByUid);
  const onUidEnter = (e) => {
    if (e.key !== "Enter" || e.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    void addByUid();
  };
  $("cbUidInput")?.addEventListener("keydown", onUidEnter);
  $("cbUidReason")?.addEventListener("keydown", onUidEnter);
  $("cbUidInput")?.addEventListener("input", () => hint($("cbUidHint"), ""));

  // 내보내기(설정에 있던 것과 같은 열)
  const EXPORT_COLUMNS = ["UID", "닉네임", "차단 사유", "차단 일시", "차단 일시(ISO)", "치지직 차단", "이전 닉네임 이력"];
  function exportRow(b) {
    const at = Number(b.blockedAt || 0);
    const hist = Array.isArray(b.nicknameHistory) ? b.nicknameHistory.map((h) => `${h?.nickname || ""}`).join(" | ") : "";
    return [
      b.userIdHash || "",
      b.nickname || "",
      b.reason || "",
      at ? formatDate(at) : "",
      at ? new Date(at).toISOString() : "",
      b.nativeBlocked ? "예" : "아니오",
      hist,
    ];
  }
  $("cbUserExportJson")?.addEventListener("click", () => {
    if (!users.length) return toast("내보낼 차단 목록이 없습니다.", "error");
    const data = users.map((b) => Object.fromEntries(exportRow(b).map((v, i) => [EXPORT_COLUMNS[i], v])));
    download(`치즈플래터-차단목록-${stamp()}.json`, JSON.stringify(data, null, 2), "application/json");
  });
  $("cbUserExportCsv")?.addEventListener("click", () => {
    if (!users.length) return toast("내보낼 차단 목록이 없습니다.", "error");
    const cell = (v) => {
      const s = String(v == null ? "" : v);
      const safe = /^[=+\-@]/.test(s) ? `'${s}` : s; // 표 계산기 수식 주입 막기
      return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
    };
    const rows = users.map((b) => exportRow(b).map(cell).join(","));
    download(
      `치즈플래터-차단목록-${stamp()}.csv`,
      "﻿" + [EXPORT_COLUMNS.map(cell).join(","), ...rows].join("\r\n"),
      "text/csv;charset=utf-8",
    );
  });

  // 차단한 사람의 지금 닉네임을 확인해 바뀌었으면 이전 닉네임을 이력에 남긴다(설정에 있던 동작).
  let refreshing = false;
  async function refreshNicknames() {
    if (refreshing || !users.length) return;
    refreshing = true;
    try {
      const current = new Map();
      if (users.some((b) => b.nativeBlocked)) {
        try {
          const res = await fetch("https://comm-api.game.naver.com/nng_main/v1/privateUserBlocks?limit=500&offset=0", {
            credentials: "include",
          });
          if (res.ok) {
            const j = await res.json();
            (j?.content?.blockUsers || []).forEach((u) => {
              if (u?.userIdHash) current.set(String(u.userIdHash), String(u.nickname || ""));
            });
          }
        } catch {}
      }
      // ⚠ 수백 명을 한꺼번에 요청하지 않게 동시 6개로 묶는다.
      const need = users.filter((b) => !current.has(b.userIdHash));
      let cursor = 0;
      const worker = async () => {
        while (cursor < need.length) {
          const b = need[cursor++];
          const nn = await fetchNickname(b.userIdHash);
          if (nn) current.set(b.userIdHash, nn);
        }
      };
      await Promise.all(Array.from({ length: Math.min(6, need.length) }, worker));
      let changed = false;
      users = users.map((b) => {
        const now = current.get(b.userIdHash);
        if (!now || now === b.nickname) return b;
        const history = Array.isArray(b.nicknameHistory) ? b.nicknameHistory.slice() : [];
        if (b.nickname) history.push({ nickname: b.nickname, at: Date.now() });
        changed = true;
        return { ...b, nickname: now, nicknameHistory: history };
      });
      if (changed) {
        saveUsers();
        renderUsers();
      }
    } finally {
      refreshing = false;
    }
  }

  // ══ 단어·정규식 ═════════════════════════════════════════════════════════
  let words = [];
  const wordSelected = new Set(); // 원본 인덱스가 아니라 "re:패턴"/"txt:패턴" 키(지우면 인덱스가 밀린다)
  const wordKey = (f) => `${f.regex ? "re" : "txt"}:${f.pattern}`;
  let wordHits = null; // 시험 문장에 걸린 규칙 키 Set(시험 문장이 비면 null)

  function normalizeWords(list) {
    const out = [];
    const seen = new Set();
    for (const item of Array.isArray(list) ? list : []) {
      const pattern = String(item?.pattern ?? "").trim();
      if (!pattern) continue;
      const f = { pattern, regex: item?.regex === true };
      if (seen.has(wordKey(f))) continue;
      seen.add(wordKey(f));
      out.push(f);
    }
    return out;
  }

  // content.js compileChatWordFilters 와 같은 규칙: 정규식은 i 플래그, 단어는 특수문자를 이스케이프해 부분일치.
  function compileWord(f) {
    try {
      return f.regex ? new RegExp(f.pattern, "i") : new RegExp(f.pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    } catch {
      return null;
    }
  }

  function runWordTest() {
    const text = String($("cbWordTest")?.value || "");
    const result = $("cbWordTestResult");
    const hitWrap = $("cbWordHitOnlyWrap");
    if (!text.trim()) {
      wordHits = null;
      result.textContent = "";
      result.dataset.kind = "";
      hitWrap.hidden = true;
      return;
    }
    wordHits = new Set();
    for (const f of words) {
      const re = compileWord(f);
      try {
        if (re && re.test(text)) wordHits.add(wordKey(f));
      } catch {}
    }
    hitWrap.hidden = false;
    if (wordHits.size) {
      result.textContent = `등록된 규칙 ${fmtNum(wordHits.size)}개에 걸려 이 채팅은 숨겨집니다. 아래 목록에 '걸림'으로 표시했습니다.`;
      result.dataset.kind = "hit";
    } else {
      result.textContent = "등록된 규칙 중 걸리는 것이 없어 이 채팅은 보입니다.";
      result.dataset.kind = "miss";
    }
  }

  function updateWordStatus() {
    const n = words.length;
    setTabCount("word", n);
    $("cbWordCount").textContent = `${fmtNum(n)} / ${fmtNum(WORD_MAX)}개`;
    // 등록된 규칙이 없으면 확인할 대상이 없으므로 확인 칸을 숨긴다.
    $("cbWordTester").hidden = n === 0;
    const notice = $("cbWordNotice");
    if (n >= WORD_MAX) {
      notice.textContent = `상한(${fmtNum(WORD_MAX)}개)에 도달했습니다. 더 추가하려면 쓰지 않는 규칙을 먼저 지워 주세요.`;
      notice.dataset.level = "danger";
      notice.hidden = false;
    } else if (n >= WORD_NOTICE_AT) {
      notice.textContent = `규칙이 ${fmtNum(n)}개입니다. 채팅 한 줄마다 규칙 전체를 검사하므로, 채팅이 빠른 방송에서는 느려질 수 있습니다. 복잡한 정규식일수록 영향이 큽니다.`;
      notice.dataset.level = "warn";
      notice.hidden = false;
    } else {
      notice.hidden = true;
    }
  }

  function visibleWords() {
    const q = String($("cbWordSearch")?.value || "").trim().toLowerCase();
    const hitOnly = wordHits && $("cbWordHitOnly")?.checked;
    return words.filter((f) => (!q || f.pattern.toLowerCase().includes(q)) && (!hitOnly || wordHits.has(wordKey(f))));
  }

  function updateWordSelection(view) {
    const n = wordSelected.size;
    $("cbWordSelCount").textContent = n ? `${fmtNum(n)}개 선택됨` : "모두 선택";
    $("cbWordRemoveSel").disabled = n === 0;
    const all = $("cbWordSelectAll");
    const allSel = view.length > 0 && view.every((f) => wordSelected.has(wordKey(f)));
    all.checked = allSel;
    all.indeterminate = n > 0 && !allSel;
  }

  function renderWords() {
    runWordTest();
    updateWordStatus();
    const keys = new Set(words.map(wordKey));
    [...wordSelected].forEach((k) => keys.has(k) || wordSelected.delete(k));
    const list = $("cbWordList");
    const empty = $("cbWordEmpty");
    $("cbWordBulk").hidden = !words.length;
    // 최근에 넣은 것이 위로
    const view = visibleWords().slice().reverse();
    if (!view.length) {
      list.innerHTML = "";
      empty.hidden = false;
      empty.textContent = words.length ? "조건에 맞는 규칙이 없습니다." : "등록된 규칙이 없습니다.";
      updateWordSelection(view);
      return;
    }
    empty.hidden = true;
    list.innerHTML = view
      .map((f) => {
        const k = wordKey(f);
        const sel = wordSelected.has(k);
        const hit = wordHits?.has(k);
        return (
          `<li class="cb-word${sel ? " is-selected" : ""}${hit ? " is-hit" : ""}" data-key="${esc(k)}" role="checkbox" aria-checked="${sel}" tabindex="0">` +
          `<span class="cb-fakebox" aria-hidden="true"></span>` +
          `<span class="cb-word-kind" title="${f.regex ? "정규식" : "단어"}">${f.regex ? ".*" : "가나"}</span>` +
          `<span class="cb-word-pattern">${esc(f.pattern)}</span>` +
          (hit ? `<span class="cb-word-hit">걸림</span>` : "") +
          `<button type="button" class="cb-x" data-remove="${esc(k)}" aria-label="${esc(f.pattern)} 삭제" title="삭제">✕</button>` +
          `</li>`
        );
      })
      .join("");
    updateWordSelection(view);
  }

  function saveWords() {
    storageSet({ [CHAT_WORD_FILTER_KEY]: words });
  }

  function addWord() {
    const input = $("cbWordInput");
    const hintEl = $("cbWordHint");
    const pattern = String(input?.value || "").trim();
    if (!pattern) return;
    const regex = $("cbWordRegex")?.checked === true;
    if (regex) {
      try {
        new RegExp(pattern);
      } catch (error) {
        return hint(hintEl, `정규식이 올바르지 않습니다: ${error instanceof Error ? error.message : error}`, "error");
      }
    }
    if (words.length >= WORD_MAX) return hint(hintEl, `규칙은 최대 ${fmtNum(WORD_MAX)}개까지 등록할 수 있습니다.`, "error");
    const f = { pattern, regex };
    if (words.some((w) => wordKey(w) === wordKey(f))) return hint(hintEl, "이미 등록된 규칙입니다.", "error");
    words.push(f);
    input.value = "";
    hint(hintEl, "");
    saveWords();
    renderWords();
  }

  function removeWords(keys) {
    const set = new Set(keys);
    const before = words.length;
    words = words.filter((f) => !set.has(wordKey(f)));
    keys.forEach((k) => wordSelected.delete(k));
    saveWords();
    renderWords();
    const n = before - words.length;
    if (n > 1) toast(`규칙 ${fmtNum(n)}개를 지웠습니다.`);
  }

  $("cbWordAdd")?.addEventListener("click", addWord);
  $("cbWordInput")?.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    // ⚠ 한글 조합 중 Enter 는 글자 확정이다. 거르지 않으면 남은 조각이 한 번 더 추가된다.
    if (e.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    addWord();
  });
  $("cbWordSearch")?.addEventListener("input", renderWords);
  $("cbWordTest")?.addEventListener("input", renderWords);
  $("cbWordHitOnly")?.addEventListener("change", renderWords);
  $("cbWordList")?.addEventListener("click", (e) => {
    const rm = e.target.closest("[data-remove]");
    if (rm) return removeWords([rm.dataset.remove]);
    const row = e.target.closest(".cb-word");
    if (!row) return;
    const k = row.dataset.key;
    if (wordSelected.has(k)) wordSelected.delete(k);
    else wordSelected.add(k);
    renderWords();
  });
  $("cbWordList")?.addEventListener("keydown", (e) => {
    if ((e.key !== " " && e.key !== "Enter") || !e.target.classList?.contains("cb-word")) return;
    e.preventDefault();
    const k = e.target.dataset.key;
    if (wordSelected.has(k)) wordSelected.delete(k);
    else wordSelected.add(k);
    renderWords();
    $("cbWordList").querySelector(`[data-key="${CSS.escape(k)}"]`)?.focus();
  });
  $("cbWordSelectAll")?.addEventListener("change", (e) => {
    visibleWords().forEach((f) => (e.target.checked ? wordSelected.add(wordKey(f)) : wordSelected.delete(wordKey(f))));
    renderWords();
  });
  $("cbWordRemoveSel")?.addEventListener("click", () => {
    const keys = [...wordSelected];
    if (!keys.length) return;
    openModal({
      title: "규칙 삭제",
      bodyHtml: `고른 규칙 ${fmtNum(keys.length)}개를 지울까요?`,
      buttons: [{ label: "삭제", kind: "danger", onClick: () => removeWords(keys) }],
    });
  });
  $("cbWordRemoveAll")?.addEventListener("click", () => {
    if (!words.length) return;
    openModal({
      title: "전체 삭제",
      bodyHtml: `등록된 규칙 ${fmtNum(words.length)}개를 모두 지울까요?`,
      buttons: [{ label: "전체 삭제", kind: "danger", onClick: () => removeWords(words.map(wordKey)) }],
    });
  });

  // ══ 이모티콘 ════════════════════════════════════════════════════════════
  let emos = [];
  const emoSelected = new Set(); // 키
  let emoShown = EMO_PAGE;

  // content.js·chatTimestamp.js 와 같은 규칙. 채팅 이모티콘은 alt 가 없어 "url:https://…" 로도 저장된다.
  function sanitizeEmo(value) {
    const raw = String(value || "").trim();
    if (raw.startsWith("url:")) {
      return /^https:\/\/[\w.-]+\/[^"'\s]*$/.test(raw.slice(4)) ? raw : "";
    }
    const key = raw.replace(/^\{:|:\}$/g, "");
    return /^[A-Za-z0-9_]{1,64}$/.test(key) ? key : "";
  }
  function normalizeEmos(list) {
    return [...new Set((Array.isArray(list) ? list : []).map(sanitizeEmo).filter(Boolean))].slice(0, EMO_MAX);
  }

  function updateEmoSelection() {
    const n = emoSelected.size;
    $("cbEmoSelCount").textContent = n ? `${fmtNum(n)}개 선택됨` : "모두 선택";
    $("cbEmoRemoveSel").disabled = n === 0;
    const all = $("cbEmoSelectAll");
    const allSel = emos.length > 0 && emos.every((k) => emoSelected.has(k));
    all.checked = allSel;
    all.indeterminate = n > 0 && !allSel;
  }

  function emoTileHtml(key) {
    const isUrl = key.startsWith("url:");
    const url = isUrl ? key.slice(4) : "";
    const sel = emoSelected.has(key);
    const label = isUrl ? "이모티콘" : key;
    // 그림 주소가 있으면 그림만, 이름으로 넣은 항목은 설정 화면처럼 이름을 보인다.
    const face = isUrl
      ? `<img src="${esc(url)}" alt="" width="48" height="48" loading="lazy" decoding="async">`
      : `<span class="cb-emo-name">${esc(key)}</span>`;
    return (
      `<div class="cb-emo${sel ? " is-selected" : ""}${isUrl ? "" : " is-name"}" data-key="${esc(key)}" role="checkbox" aria-checked="${sel}" tabindex="0" title="${esc(isUrl ? url : key)}">` +
      face +
      `<span class="cb-emo-check" aria-hidden="true"></span>` +
      `<button type="button" class="cb-x cb-emo-x" data-remove="${esc(key)}" aria-label="${esc(label)} 차단 해제" title="차단 해제">✕</button>` +
      `</div>`
    );
  }

  function renderEmos() {
    setTabCount("emoticon", emos.length);
    const existing = new Set(emos);
    [...emoSelected].forEach((k) => existing.has(k) || emoSelected.delete(k));
    $("cbEmoCount").textContent = `${fmtNum(emos.length)} / ${fmtNum(EMO_MAX)}개`;
    $("cbEmoBulk").hidden = !emos.length;
    $("cbEmoTip").hidden = !emos.length;
    $("cbEmoEmpty").hidden = Boolean(emos.length);
    const order = emos.slice().reverse(); // 최근 것부터
    const shown = order.slice(0, emoShown);
    $("cbEmoGrid").innerHTML = shown.map(emoTileHtml).join("");
    const more = $("cbEmoMore");
    const rest = order.length - shown.length;
    more.hidden = rest <= 0;
    more.textContent = `나머지 ${fmtNum(rest)}개 더 보기`;
    updateEmoSelection();
  }

  function saveEmos() {
    storageSet({ [CHAT_BLOCKED_EMOTICONS_KEY]: emos });
  }

  function removeEmos(keys) {
    const set = new Set(keys);
    const before = emos.length;
    emos = emos.filter((k) => !set.has(k));
    keys.forEach((k) => emoSelected.delete(k));
    saveEmos();
    renderEmos();
    const n = before - emos.length;
    if (n > 1) toast(`이모티콘 ${fmtNum(n)}개의 차단을 해제했습니다.`);
  }

  function addEmo() {
    const input = $("cbEmoInput");
    const hintEl = $("cbEmoHint");
    const key = sanitizeEmo(input?.value);
    if (!key) return hint(hintEl, "영문·숫자·밑줄로 된 이모티콘 이름을 입력해 주세요(예: d_42).", "error");
    if (emos.includes(key)) return hint(hintEl, "이미 차단한 이모티콘입니다.", "error");
    if (emos.length >= EMO_MAX) return hint(hintEl, `최대 ${fmtNum(EMO_MAX)}개까지 차단할 수 있습니다.`, "error");
    emos.push(key);
    input.value = "";
    hint(hintEl, "");
    saveEmos();
    renderEmos();
  }

  function toggleEmo(tile) {
    const k = tile?.dataset.key;
    if (!k) return;
    if (emoSelected.has(k)) emoSelected.delete(k);
    else emoSelected.add(k);
    tile.classList.toggle("is-selected", emoSelected.has(k));
    tile.setAttribute("aria-checked", String(emoSelected.has(k)));
    updateEmoSelection();
  }

  $("cbEmoAdd")?.addEventListener("click", addEmo);
  $("cbEmoInput")?.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    addEmo();
  });
  $("cbEmoGrid")?.addEventListener("click", (e) => {
    const rm = e.target.closest("[data-remove]");
    if (rm) return removeEmos([rm.dataset.remove]);
    toggleEmo(e.target.closest(".cb-emo"));
  });
  $("cbEmoGrid")?.addEventListener("keydown", (e) => {
    if ((e.key !== " " && e.key !== "Enter") || !e.target.classList?.contains("cb-emo")) return;
    e.preventDefault();
    toggleEmo(e.target);
  });
  $("cbEmoMore")?.addEventListener("click", () => {
    emoShown += EMO_PAGE;
    renderEmos();
  });
  $("cbEmoSelectAll")?.addEventListener("change", (e) => {
    emos.forEach((k) => (e.target.checked ? emoSelected.add(k) : emoSelected.delete(k)));
    renderEmos();
  });
  $("cbEmoRemoveSel")?.addEventListener("click", () => {
    const keys = [...emoSelected];
    if (!keys.length) return;
    openModal({
      title: "이모티콘 차단 해제",
      bodyHtml: `고른 이모티콘 ${fmtNum(keys.length)}개의 차단을 해제할까요?`,
      buttons: [{ label: "해제", kind: "danger", onClick: () => removeEmos(keys) }],
    });
  });
  $("cbEmoRemoveAll")?.addEventListener("click", () => {
    if (!emos.length) return;
    openModal({
      title: "전체 해제",
      bodyHtml: `차단한 이모티콘 ${fmtNum(emos.length)}개를 모두 해제할까요?`,
      buttons: [{ label: "전체 해제", kind: "danger", onClick: () => removeEmos(emos.slice()) }],
    });
  });

  // '치모티콘 정리'가 있으면 Alt+클릭은 그쪽이 처리해 우리 목록에 들어오지 않는다(설정에 있던 감지와 같다).
  //   탭마다 따로 보고(잠든 탭·실패한 탭은 건너뜀), 확인한 탭이 없으면 치지직 페이지가 기록한 값을 쓴다.
  async function detectCheemo() {
    const notice = $("cbCheemoNotice");
    if (!notice) return;
    let checked = 0;
    let found = false;
    try {
      const tabs = await chrome.tabs.query({ url: "https://chzzk.naver.com/*" });
      const results = await Promise.all(
        (tabs || [])
          .filter((tab) => !tab.discarded)
          .map(async (tab) => {
            try {
              const [res] = await chrome.scripting.executeScript({
                target: { tabId: tab.id },
                func: () => Boolean(document.getElementById("cheemoticon-size-style")),
              });
              return typeof res?.result === "boolean" ? res.result : null;
            } catch {
              return null;
            }
          }),
      );
      checked = results.filter((v) => v !== null).length;
      found = results.includes(true);
    } catch {}
    if (!checked) {
      const data = await storageGet(CHEEMO_SEEN_KEY);
      found = data?.[CHEEMO_SEEN_KEY] === true;
    }
    notice.hidden = !found;
  }

  // ══ 시작 ═══════════════════════════════════════════════════════════════
  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes[COMMENT_BLOCK_KEY]) {
      users = normalizeUsers(changes[COMMENT_BLOCK_KEY].newValue);
      renderUsers();
    }
    if (changes[CHAT_WORD_FILTER_KEY]) {
      words = normalizeWords(changes[CHAT_WORD_FILTER_KEY].newValue);
      renderWords();
    }
    if (changes[CHAT_BLOCKED_EMOTICONS_KEY]) {
      emos = normalizeEmos(changes[CHAT_BLOCKED_EMOTICONS_KEY].newValue);
      renderEmos();
    }
  });

  (async () => {
    paintThemeButton();
    let start = location.hash.slice(1);
    if (!TABS.includes(start)) {
      try {
        start = localStorage.getItem(TAB_KEY) || "user";
      } catch {
        start = "user";
      }
    }
    showTab(start);
    const data = await storageGet([COMMENT_BLOCK_KEY, CHAT_WORD_FILTER_KEY, CHAT_BLOCKED_EMOTICONS_KEY]);
    users = normalizeUsers(data[COMMENT_BLOCK_KEY]);
    words = normalizeWords(data[CHAT_WORD_FILTER_KEY]);
    emos = normalizeEmos(data[CHAT_BLOCKED_EMOTICONS_KEY]);
    renderUsers();
    renderWords();
    renderEmos();
    document.documentElement.classList.add("is-ready");
    void detectCheemo();
    void refreshNicknames();
  })();
})();

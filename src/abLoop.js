// 치즈 플래터 - 구간 반복 관리 화면(abLoop.html).
// 저장 구조는 abLoopStore.js. 구간을 열면 표식(PENDING_PLAY_KEY)을 남기고 치지직 다시보기를 새 탭으로 연다 —
// 그 탭의 content.js 가 표식을 읽어 플레이어(audioMixer.js)에 그 구간 반복을 시킨다.
(() => {
  "use strict";

  const S = globalThis.CheeseAbLoopStore;
  const THEME_KEY = "cheeseSearchTheme";
  const FEATURE_HIDDEN_KEY = "cheeseFeatureHidden";
  const META_BATCH = 50;
  const META_BATCH_GAP_MS = 1200;
  const $ = (id) => document.getElementById(id);
  const esc = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  const ICON = {
    play: '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5Z"/></svg>',
    remove: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>',
    sun: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4"/></svg>',
    moon: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>',
  };

  const state = {
    data: S.normalize(null),
    prefs: S.normalizePrefs({}),
    channelId: null, // null = 아직 안 고름, "*" = 전체
    videoNo: "",
    filter: "",
    metaFailed: new Set(),
    metaPending: new Set(),
  };

  const ALL = "*";
  const groups = () => S.channelsOf(state.data);
  const currentVideo = () => S.videoOf(state.data, state.videoNo);

  function videosOfChannel() {
    const all = groups();
    const list = state.channelId === ALL || state.channelId == null
      ? all.flatMap((group) => group.videos).sort((x, y) => y.updatedAt - x.updatedAt)
      : all.find((group) => group.channelId === state.channelId)?.videos || [];
    const q = state.filter.trim().toLowerCase();
    if (!q) return list;
    return list.filter((video) =>
      String(video.title || "").toLowerCase().includes(q) ||
      String(video.channelName || "").toLowerCase().includes(q) ||
      video.segments.some((seg) => seg.name.toLowerCase().includes(q)));
  }

  function videoTitle(videoNo, video) {
    if (video?.title) return video.title;
    if (state.metaFailed.has(videoNo)) return `다시보기 ${videoNo} (정보 없음)`;
    return `다시보기 ${videoNo}`;
  }

  const dateText = (ms) => {
    if (!(ms > 0)) return "";
    const d = new Date(ms);
    return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
  };

  let toastTimer = 0;
  function toast(message, action) {
    const el = $("abToast");
    el.innerHTML = esc(message) + (action ? ` <button type="button" data-toast-action>${esc(action.label)}</button>` : "");
    el.hidden = false;
    el.querySelector("[data-toast-action]")?.addEventListener("click", () => {
      el.hidden = true;
      action.run();
    });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, action ? 6000 : 2600);
  }

  // ── 그리기 ──
  function render() {
    const all = groups();
    const total = all.reduce((sum, group) => sum + group.videos.length, 0);
    $("abNoData").hidden = total > 0;
    if (state.channelId == null && total) state.channelId = ALL;
    if (state.channelId !== ALL && state.channelId != null && !all.some((group) => group.channelId === state.channelId)) {
      state.channelId = total ? ALL : null;
    }
    const segTotal = all.reduce((sum, group) => sum + group.segments, 0);
    $("abChannelNav").innerHTML = total
      ? [
          { channelId: ALL, channelName: "전체", videos: { length: total }, segments: segTotal },
          ...all,
        ].map((group) =>
          `<li><button type="button" role="option" data-channel="${esc(group.channelId)}" aria-selected="${group.channelId === state.channelId}">` +
          `<strong>${esc(group.channelName || (group.channelId ? "이름 모름" : "채널 모름"))}</strong>` +
          `<small>다시보기 ${group.videos.length.toLocaleString("ko-KR")} · 구간 ${group.segments.toLocaleString("ko-KR")}</small>` +
          `</button></li>`).join("")
      : "";

    const videos = total ? videosOfChannel() : [];
    $("abVideosPanel").hidden = !total;
    if (!videos.some((video) => video.videoNo === state.videoNo)) state.videoNo = videos[0]?.videoNo || "";
    $("abNoVideos").hidden = videos.length > 0;
    $("abVideoList").innerHTML = videos.map((video) =>
      `<li><button type="button" role="option" data-video="${esc(video.videoNo)}" aria-selected="${video.videoNo === state.videoNo}">` +
      `<span class="ab-thumb">${video.thumb ? `<img src="${esc(video.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}` +
      `<span class="ab-thumb-count">구간 ${video.segments.length}</span></span>` +
      `<span class="ab-video-text"><strong>${esc(videoTitle(video.videoNo, video))}</strong>` +
      `<small>${esc([state.channelId === ALL ? video.channelName : "", dateText(video.date)].filter(Boolean).join(" · "))}</small></span>` +
      `</button></li>`).join("");
    renderSegments();
    renderPrefs();
  }

  function renderSegments() {
    const video = currentVideo();
    $("abSegmentsPanel").hidden = !video;
    if (!video) return;
    const title = $("abSegmentsTitle");
    title.textContent = videoTitle(state.videoNo, video);
    title.href = `https://chzzk.naver.com/video/${state.videoNo}`;
    $("abSegmentsMeta").textContent = [
      video.channelName,
      dateText(video.date),
      video.duration ? `길이 ${S.formatClock(video.duration)}` : "",
      `구간 ${video.segments.length}개`,
    ].filter(Boolean).join(" · ");
    const list = $("abSegList");
    // 고치는 중인 칸이 있으면 그 줄은 건드리지 않게 통째로 다시 그리지 않는다.
    if (list.contains(document.activeElement) && document.activeElement.matches("input")) return;
    list.innerHTML = video.segments.map((seg) =>
      `<li class="ab-seg-item" data-seg="${esc(seg.id)}">` +
      `<input type="text" data-field="name" maxlength="60" value="${esc(seg.name)}" aria-label="구간 이름" autocomplete="off">` +
      `<input type="text" data-field="a" inputmode="numeric" value="${esc(S.formatClock(seg.a))}" aria-label="시작(A)" autocomplete="off">` +
      `<input type="text" data-field="b" inputmode="numeric" value="${esc(S.formatClock(seg.b))}" aria-label="끝(B)" autocomplete="off">` +
      `<span class="ab-seg-len" title="구간 길이">${esc(lengthText(seg.b - seg.a))}</span>` +
      `<span class="ab-seg-actions">` +
      `<button type="button" class="pl-icon-only" data-open="${esc(seg.id)}" aria-label="${esc(seg.name)} 열어서 반복" title="다시보기를 열고 이 구간부터 반복">${ICON.play}</button>` +
      `<button type="button" class="pl-icon-only is-danger" data-remove="${esc(seg.id)}" aria-label="${esc(seg.name)} 지우기" title="지우기">${ICON.remove}</button>` +
      `</span></li>`).join("");
  }

  function lengthText(seconds) {
    const s = Math.round(seconds);
    if (s < 60) return `${s}초`;
    const m = Math.floor(s / 60);
    return s % 60 ? `${m}분 ${s % 60}초` : `${m}분`;
  }

  function renderPrefs() {
    for (const button of document.querySelectorAll("#abMode [data-mode]")) {
      button.setAttribute("aria-checked", String(button.dataset.mode === state.prefs.mode));
    }
    for (const button of document.querySelectorAll("#abRepeat [data-repeat]")) {
      button.setAttribute("aria-checked", String(Number(button.dataset.repeat) === state.prefs.repeat));
    }
    for (const button of document.querySelectorAll("#abEnd [data-end]")) {
      button.setAttribute("aria-checked", String(button.dataset.end === state.prefs.end));
    }
    $("abModeOpts").hidden = state.prefs.mode === "one";
  }

  // ── 저장 ──
  async function mutate(change) {
    const result = await S.update(change);
    state.data = result.state;
    render();
    return result;
  }

  async function reload() {
    state.data = await S.load();
    try {
      state.prefs = S.normalizePrefs(await chrome.storage.local.get(Object.values(S.PREF_KEYS)));
    } catch {}
    render();
    void fillMissingMeta();
    void checkButtonOff();
  }

  // 제목이 없는 다시보기(공유받은 것)는 치지직에서 받아 채운다(재생목록 화면과 같은 배경 요청).
  let metaRunning = false;
  async function fillMissingMeta() {
    if (metaRunning) return;
    metaRunning = true;
    try {
      const wanted = Object.entries(state.data.videos)
        .filter(([videoNo, video]) => !video.title && !state.metaFailed.has(videoNo) && !state.metaPending.has(videoNo))
        .map(([videoNo]) => videoNo);
      for (let i = 0; i < wanted.length; i += META_BATCH) {
        if (i) await new Promise((resolve) => setTimeout(resolve, META_BATCH_GAP_MS));
        const batch = wanted.slice(i, i + META_BATCH);
        batch.forEach((videoNo) => state.metaPending.add(videoNo));
        let reply = null;
        try {
          reply = await chrome.runtime.sendMessage({ type: "PLAYLIST_META", items: batch.map((videoNo) => ({ type: "video", videoNo })) });
        } catch {}
        const results = Array.isArray(reply?.results) ? reply.results : [];
        await mutate((current) => {
          let next = current;
          batch.forEach((videoNo, index) => {
            state.metaPending.delete(videoNo);
            const meta = results[index];
            if (!meta?.title) {
              state.metaFailed.add(videoNo);
              return;
            }
            const date = Number(meta.date) > 0 ? Number(meta.date) : Date.parse(String(meta.date || "").replace(" ", "T") + "+09:00") || 0;
            next = S.applyMeta(next, videoNo, { ...meta, date }).state;
          });
          return { state: next };
        });
      }
    } finally {
      metaRunning = false;
    }
  }

  async function checkButtonOff() {
    let hidden = true; // content.js 기본 숨김과 같다
    try {
      const map = (await chrome.storage.local.get(FEATURE_HIDDEN_KEY))?.[FEATURE_HIDDEN_KEY];
      if (map && typeof map === "object" && typeof map.abLoopButton === "boolean") hidden = map.abLoopButton;
    } catch {}
    $("abOffBanner").hidden = !hidden || !Object.keys(state.data.videos).length;
  }

  $("abTurnOn").addEventListener("click", async () => {
    try {
      const map = (await chrome.storage.local.get(FEATURE_HIDDEN_KEY))?.[FEATURE_HIDDEN_KEY];
      const next = map && typeof map === "object" ? { ...map } : {};
      next.abLoopButton = false;
      await chrome.storage.local.set({ [FEATURE_HIDDEN_KEY]: next });
      toast("구간 반복 버튼을 켰습니다.");
    } catch {}
    void checkButtonOff();
  });

  // ── 열기 ──
  async function openSegment(videoNo, id) {
    const video = S.videoOf(state.data, videoNo);
    const seg = video?.segments.find((item) => item.id === id);
    if (!seg) return;
    try {
      await chrome.storage.local.set({ [S.PENDING_PLAY_KEY]: { videoNo: String(videoNo), id, at: Date.now() } });
    } catch {}
    const start = Math.max(0, Math.floor(seg.a));
    const url = `https://chzzk.naver.com/video/${videoNo}${start ? `?currentTime=${start}` : ""}`;
    if (chrome.tabs?.create) chrome.tabs.create({ url });
    else window.open(url, "_blank", "noopener");
  }

  async function savePrefs(patch) {
    state.prefs = { ...state.prefs, ...patch };
    renderPrefs();
    try {
      await chrome.storage.local.set({
        [S.PREF_KEYS.mode]: state.prefs.mode,
        [S.PREF_KEYS.repeat]: state.prefs.repeat,
        [S.PREF_KEYS.end]: state.prefs.end,
      });
    } catch {}
  }

  // ── 내보내기·불러오기 ──
  async function copyText(textValue) {
    try {
      await navigator.clipboard.writeText(textValue);
      return true;
    } catch {
      return false;
    }
  }

  function openDialog(html) {
    const overlay = document.createElement("div");
    overlay.className = "crm-overlay pl-dialog";
    overlay.innerHTML = `<div class="crm-dialog" role="dialog" aria-modal="true">${html}</div>`;
    const previous = document.activeElement;
    const close = () => {
      overlay.remove();
      if (previous?.isConnected) previous.focus?.({ preventScroll: true });
    };
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay || event.target.closest("[data-dialog-close]")) close();
    });
    overlay.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      }
    });
    document.body.append(overlay);
    return { overlay, close };
  }

  function downloadJson(data, filename) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const safeFileName = (name) => String(name || "구간반복").replace(/[\\/:*?"<>|]+/g, "_").slice(0, 60);

  function channelVideoNos() {
    if (state.channelId === ALL || state.channelId == null) return Object.keys(state.data.videos);
    return (groups().find((group) => group.channelId === state.channelId)?.videos || []).map((video) => video.videoNo);
  }

  async function showCode(videoNos, label) {
    if (!videoNos.length) return;
    let code;
    try {
      code = await S.encodeShareCode(state.data, videoNos);
    } catch (error) {
      toast(error.message);
      return;
    }
    const copied = await copyText(code);
    const { overlay } = openDialog(
      `<h2>공유 코드 · ${esc(label)}</h2>` +
      `<p class="crm-message">${copied ? "클립보드에 복사했습니다. " : ""}받는 사람은 구간 반복 화면의 '불러오기'나 ` +
      `다시보기 플레이어 구간 반복 패널의 '코드 넣기'에 붙여 넣으면 됩니다. 제목은 불러올 때 다시 받아 옵니다.</p>` +
      `<textarea class="pl-textarea" rows="5" readonly aria-label="공유 코드">${esc(code)}</textarea>` +
      `<div class="crm-actions"><span class="crm-spacer"></span>` +
      `<button type="button" class="crm-button" data-dialog-close>닫기</button>` +
      `<button type="button" class="crm-button is-primary" data-copy>복사</button></div>`,
    );
    const area = overlay.querySelector("textarea");
    area.focus();
    area.select();
    overlay.querySelector("[data-copy]").addEventListener("click", async () => {
      area.select();
      toast((await copyText(code)) ? "복사했습니다." : "복사하지 못했습니다. 직접 선택해 복사해 주세요.");
    });
  }

  function channelLabel() {
    if (state.channelId === ALL || state.channelId == null) return "전체";
    return groups().find((group) => group.channelId === state.channelId)?.channelName || "채널";
  }

  function runExport(kind) {
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    if (kind === "video-code") {
      if (state.videoNo) void showCode([state.videoNo], videoTitle(state.videoNo, currentVideo()));
    } else if (kind === "channel-code") {
      void showCode(channelVideoNos(), channelLabel());
    } else if (kind === "channel-file") {
      const nos = channelVideoNos();
      if (nos.length) downloadJson(S.exportFile(state.data, nos), `치즈플래터_구간반복_${safeFileName(channelLabel())}_${stamp}.json`);
    } else if (kind === "all-file") {
      if (Object.keys(state.data.videos).length) downloadJson(S.exportFile(state.data, null), `치즈플래터_구간반복_전체_${stamp}.json`);
    }
  }

  async function importVideos(videos) {
    const result = await mutate((current) => S.mergeImported(current, videos));
    if (result.videos[0]) {
      state.videoNo = result.videos[0];
      state.channelId = ALL;
      render();
    }
    toast(`구간 ${result.added}개를 불러왔습니다${result.skipped ? ` · 같은 구간 ${result.skipped}개는 건너뜀` : ""}.`);
    void fillMissingMeta();
  }

  function openImport() {
    const { overlay, close } = openDialog(
      `<h2>구간 불러오기</h2>` +
      `<div class="pl-tabs" role="tablist" aria-label="불러올 형식">` +
      `<button type="button" role="tab" data-import-tab="code" aria-selected="true">공유 코드</button>` +
      `<button type="button" role="tab" data-import-tab="file" aria-selected="false">파일</button></div>` +
      `<div class="pl-tab-body" data-import-body="code">` +
      `<textarea class="pl-textarea" rows="5" placeholder="${S.CODE_PREFIX}..." aria-label="공유 코드"></textarea></div>` +
      `<div class="pl-tab-body" data-import-body="file" hidden>` +
      `<p class="crm-message">치즈 플래터 구간 반복 화면에서 '파일로 저장'한 .json 파일을 고릅니다. 같은 다시보기에 같은 시간 구간이 있으면 건너뜁니다.</p>` +
      `<button type="button" class="crm-button" data-pick-file>파일 고르기</button></div>` +
      `<p class="pl-status is-error" data-import-error role="alert"></p>` +
      `<div class="crm-actions"><span class="crm-spacer"></span>` +
      `<button type="button" class="crm-button" data-dialog-close>취소</button>` +
      `<button type="button" class="crm-button is-primary" data-import-run>불러오기</button></div>`,
    );
    const error = overlay.querySelector("[data-import-error]");
    const area = overlay.querySelector("textarea");
    area.focus();
    overlay.addEventListener("click", async (event) => {
      const tab = event.target.closest("[data-import-tab]");
      if (tab) {
        const key = tab.dataset.importTab;
        overlay.querySelectorAll("[data-import-tab]").forEach((b) => b.setAttribute("aria-selected", String(b === tab)));
        overlay.querySelectorAll("[data-import-body]").forEach((b) => {
          b.hidden = b.dataset.importBody !== key;
        });
        overlay.querySelector("[data-import-run]").hidden = key !== "code";
        return;
      }
      if (event.target.closest("[data-pick-file]")) {
        const input = $("abFileInput");
        input.value = "";
        input.onchange = async () => {
          const file = input.files?.[0];
          if (!file) return;
          try {
            const videos = S.parseFile(await file.text());
            close();
            await importVideos(videos);
          } catch (err) {
            error.textContent = err.message;
          }
        };
        input.click();
        return;
      }
      if (event.target.closest("[data-import-run]")) {
        try {
          const videos = await S.decodeShareCode(area.value);
          close();
          await importVideos(videos);
        } catch (err) {
          error.textContent = err.message;
        }
      }
    });
  }

  // ── 이벤트 ──
  $("abChannelNav").addEventListener("click", (event) => {
    const button = event.target.closest("[data-channel]");
    if (!button) return;
    state.channelId = button.dataset.channel;
    state.videoNo = "";
    render();
  });
  $("abVideoList").addEventListener("click", (event) => {
    const button = event.target.closest("[data-video]");
    if (!button) return;
    state.videoNo = button.dataset.video;
    render();
  });
  $("abFilter").addEventListener("input", (event) => {
    state.filter = event.target.value;
    render();
  });

  $("abSegList").addEventListener("click", async (event) => {
    const open = event.target.closest("[data-open]");
    if (open) {
      void openSegment(state.videoNo, open.dataset.open);
      return;
    }
    const remove = event.target.closest("[data-remove]");
    if (remove) {
      const videoNo = state.videoNo;
      const result = await mutate((current) => S.removeSegments(current, videoNo, [remove.dataset.remove]));
      if (result.removed?.length) {
        toast(`'${result.removed[0].name}' 구간을 지웠습니다.`, {
          label: "되돌리기",
          run: () => void mutate((current) => S.restoreSegments(current, videoNo, result.removed)),
        });
      }
    }
  });

  // 칸을 벗어나거나 Enter 면 저장. 시간을 못 읽거나 1초보다 짧으면 빨갛게 두고 되돌린다.
  async function commitField(input) {
    const item = input.closest("[data-seg]");
    if (!item) return;
    const field = input.dataset.field;
    const video = currentVideo();
    const seg = video?.segments.find((entry) => entry.id === item.dataset.seg);
    if (!seg) return;
    let patch;
    if (field === "name") {
      const name = input.value.trim();
      if (name === seg.name) return;
      patch = { name };
    } else {
      const value = S.parseClock(input.value);
      if (value == null) {
        input.classList.add("is-error");
        setTimeout(() => {
          input.classList.remove("is-error");
          input.value = S.formatClock(seg[field]);
        }, 900);
        return;
      }
      if (Math.abs(value - seg[field]) < 0.05) {
        input.value = S.formatClock(seg[field]);
        return;
      }
      patch = { [field]: value };
    }
    const result = await mutate((current) => S.updateSegment(current, state.videoNo, seg.id, patch));
    if (result.error === "range") toast(`구간은 ${S.MIN_LENGTH}초 이상이어야 합니다.`);
  }
  $("abSegList").addEventListener("focusout", (event) => {
    if (!event.target.matches("input[data-field]")) return;
    void commitField(event.target).then(() => {
      if (!$("abSegList").contains(document.activeElement)) renderSegments();
    });
  });
  $("abSegList").addEventListener("keydown", (event) => {
    if (!event.target.matches("input[data-field]")) return;
    if (event.key === "Enter") {
      event.preventDefault();
      event.target.blur();
    } else if (event.key === "Escape") {
      event.preventDefault();
      const seg = currentVideo()?.segments.find((entry) => entry.id === event.target.closest("[data-seg]")?.dataset.seg);
      if (seg) event.target.value = event.target.dataset.field === "name" ? seg.name : S.formatClock(seg[event.target.dataset.field]);
      event.target.blur();
    }
  });

  $("abSegAdd").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const a = S.parseClock(form.elements.a.value);
    const b = S.parseClock(form.elements.b.value);
    form.elements.a.classList.toggle("is-error", a == null);
    form.elements.b.classList.toggle("is-error", b == null);
    if (a == null || b == null || !state.videoNo) return;
    const result = await mutate((current) => S.addSegment(current, state.videoNo, { name: form.elements.name.value, a, b }));
    if (result.error === "range") toast(`구간은 ${S.MIN_LENGTH}초 이상이어야 합니다.`);
    else if (result.error === "full") toast(`한 다시보기에는 구간을 ${S.LIMITS.segments}개까지 저장합니다.`);
    else if (result.duplicate) toast("같은 구간이 이미 있습니다.");
    else form.reset();
  });

  $("abPlayAll").addEventListener("click", () => {
    const video = currentVideo();
    if (video?.segments[0]) void openSegment(state.videoNo, video.segments[0].id);
  });
  $("abDeleteVideo").addEventListener("click", async () => {
    const videoNo = state.videoNo;
    const video = currentVideo();
    if (!video) return;
    const { overlay, close } = openDialog(
      `<h2>구간 모두 지우기</h2>` +
      `<p class="crm-message">'${esc(videoTitle(videoNo, video))}'의 구간 ${video.segments.length}개를 모두 지웁니다.</p>` +
      `<div class="crm-actions"><span class="crm-spacer"></span>` +
      `<button type="button" class="crm-button" data-dialog-close>취소</button>` +
      `<button type="button" class="crm-button is-danger" data-confirm>지우기</button></div>`,
    );
    overlay.querySelector("[data-confirm]").addEventListener("click", async () => {
      close();
      const removed = video.segments;
      const meta = { ...video };
      await mutate((current) => S.removeVideos(current, [videoNo]));
      toast(`구간 ${removed.length}개를 지웠습니다.`, {
        label: "되돌리기",
        run: () => void mutate((current) => S.restoreSegments(current, videoNo, removed, meta)),
      });
    });
  });

  $("abMode").addEventListener("click", (event) => {
    const button = event.target.closest("[data-mode]");
    if (button) void savePrefs({ mode: button.dataset.mode });
  });
  $("abRepeat").addEventListener("click", (event) => {
    const button = event.target.closest("[data-repeat]");
    if (button) void savePrefs({ repeat: Number(button.dataset.repeat) });
  });
  $("abEnd").addEventListener("click", (event) => {
    const button = event.target.closest("[data-end]");
    if (button) void savePrefs({ end: button.dataset.end });
  });

  $("abImport").addEventListener("click", openImport);
  const exportMenu = $("abExportMenu");
  $("abExport").addEventListener("click", (event) => {
    event.stopPropagation();
    exportMenu.hidden = !exportMenu.hidden;
    $("abExport").setAttribute("aria-expanded", String(!exportMenu.hidden));
  });
  exportMenu.addEventListener("click", (event) => {
    const button = event.target.closest("[data-export]");
    if (!button) return;
    exportMenu.hidden = true;
    $("abExport").setAttribute("aria-expanded", "false");
    runExport(button.dataset.export);
  });
  document.addEventListener("click", (event) => {
    if (!exportMenu.hidden && !event.target.closest(".pl-menu-wrap")) {
      exportMenu.hidden = true;
      $("abExport").setAttribute("aria-expanded", "false");
    }
  });

  // 다른 탭(다시보기 패널에서 저장 등)이 바꾸면 따라간다.
  let reloadTimer = 0;
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes[FEATURE_HIDDEN_KEY]) void checkButtonOff();
    if (!changes[S.KEY] && !Object.values(S.PREF_KEYS).some((key) => changes[key])) return;
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(() => void reload(), 120);
  });

  function paintThemeButton() {
    const dark = document.documentElement.dataset.theme === "dark";
    $("abTheme").innerHTML = dark ? ICON.sun : ICON.moon;
    $("abTheme").title = dark ? "라이트 모드로 전환" : "다크 모드로 전환";
  }
  $("abTheme").addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {}
    paintThemeButton();
  });

  // ?video=<번호> 로 열면 그 다시보기를 고른다(플레이어 패널의 '관리').
  const requested = new URLSearchParams(location.search).get("video") || "";
  if (/^\d{1,12}$/.test(requested)) {
    state.videoNo = requested;
    state.channelId = ALL;
  }
  paintThemeButton();
  void reload();
})();

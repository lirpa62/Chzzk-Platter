// 치즈 플래터 - 설정 > 문제 진단(settings.html)
// 기록 시작·멈춤, 진행 상태, 끝난 기록의 요약 미리보기·복사·파일 저장·지우기. 기록은 치지직 탭의
// diagContent.js 가 남긴다(형식·요약은 diagnostics.js).
// ⚠ 기록(cheeseDiagState·cheeseDiagLog:*)은 보는 동안의 상태라 설정 내보내기·백업에 넣지 않는다.
(() => {
  "use strict";
  const D = globalThis.CheeseDiagnostics;
  const panel = document.querySelector('[data-panel="diagnostics"]');
  if (!D || !panel || !globalThis.chrome?.storage?.local) return;

  const storage = chrome.storage.local;
  const DURATION_PREF = "cheeseDiagDuration"; // 마지막으로 고른 기록 시간(이 브라우저의 화면 편의)
  const $ = (selector) => panel.querySelector(selector);
  const durationButtons = [...panel.querySelectorAll("[data-diag-duration-value]")];
  const areaInputs = [...panel.querySelectorAll("[data-diag-area]")];
  // 알약을 영상 화면(라이브·다시보기)에서만 띄울지. 취향이라 설정 내보내기에 들어간다(settings.js).
  const PILL_VIDEO_ONLY_KEY = "cheeseDiagPillVideoOnly";
  const pillVideoOnlyInput = $("[data-diag-pill-video-only]");
  const startButton = $("[data-diag-start]");
  const stopButton = $("[data-diag-stop]");
  const status = $("[data-diag-status]");
  const resultRow = $("[data-diag-result-row]");
  const summaryBox = $("[data-diag-summary]");
  const copyButton = $("[data-diag-copy]");
  const saveButton = $("[data-diag-save]");
  const clearButton = $("[data-diag-clear]");
  const version = chrome.runtime?.getManifest?.().version || "";

  let state = null;
  let records = [];
  let recordCount = 0;
  let tabCount = 0;
  let notice = "";
  let noticeTimer = 0;
  let tickTimer = 0;
  let reloadTimer = 0;

  function selectedDuration() {
    const on = durationButtons.find((button) => button.classList.contains("is-active"));
    return Number(on?.dataset.diagDurationValue) || D.DEFAULT_DURATION_MIN;
  }

  function selectDuration(minutes) {
    const value = D.DURATIONS_MIN.includes(Number(minutes)) ? Number(minutes) : D.DEFAULT_DURATION_MIN;
    for (const button of durationButtons) {
      const on = Number(button.dataset.diagDurationValue) === value;
      button.classList.toggle("is-active", on);
      button.setAttribute("aria-checked", String(on));
    }
  }

  async function logKeys(id) {
    let keys = [];
    try {
      if (typeof storage.getKeys === "function") keys = await storage.getKeys();
      else keys = Object.keys((await storage.get(null)) || {});
    } catch {}
    return keys.filter((key) => key.startsWith(D.LOG_PREFIX) && (!id || D.parseLogKey(key)?.id === id));
  }

  async function load() {
    try {
      state = D.normalizeState((await storage.get(D.STATE_KEY))?.[D.STATE_KEY]);
    } catch {
      state = null;
    }
    records = [];
    if (state) {
      const keys = await logKeys(state.id);
      if (keys.length) {
        try {
          const data = await storage.get(keys);
          records = keys.flatMap((key) => (Array.isArray(data?.[key]) ? data[key] : []));
        } catch {}
      }
    }
    recordCount = records.length;
    tabCount = new Set(records.map((r) => r.bt || r.tab)).size;
    render();
  }

  function scheduleLoad() {
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(() => void load(), 400);
  }

  function setNotice(text) {
    notice = text;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => {
      notice = "";
      render();
    }, 2500);
    render();
  }

  function clockText(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  }

  function render() {
    const now = Date.now();
    const recording = D.isRecording(state, now);
    startButton.hidden = recording;
    stopButton.hidden = !recording;
    for (const button of durationButtons) button.disabled = recording;
    for (const input of areaInputs) input.disabled = recording;

    let text = "";
    if (recording) {
      text =
        `기록 중 · ${clockText(now - state.startedAt)} 지남 · ${clockText(state.until - now)} 뒤 자동으로 멈춤 · ` +
        `기록 ${recordCount.toLocaleString("ko-KR")}개(탭 ${tabCount}개)`;
      if (!recordCount) text += " — 치지직 탭을 열어 문제를 재현해 주세요";
    } else if (state && recordCount) {
      text = `기록을 마쳤습니다 · ${D.duration(D.endOf(state) - state.startedAt)} · 기록 ${recordCount.toLocaleString("ko-KR")}개`;
    } else if (state) {
      text = "남은 기록이 없습니다. 기록 중에 치지직 탭이 열려 있어야 합니다.";
    }
    status.textContent = notice || text;

    const showResult = Boolean(state) && !recording && recordCount > 0;
    resultRow.hidden = !showResult;
    if (showResult && summaryBox.dataset.diagFor !== `${state.id}:${recordCount}`) {
      summaryBox.textContent = D.createExport({ state, records, version }).summaryText;
      summaryBox.dataset.diagFor = `${state.id}:${recordCount}`;
    }

    clearInterval(tickTimer);
    tickTimer = recording ? setInterval(render, 1000) : 0;
  }

  async function clearLogs() {
    const keys = await logKeys(null);
    try {
      if (keys.length) await storage.remove(keys);
    } catch {}
  }

  startButton.addEventListener("click", async () => {
    startButton.disabled = true;
    await clearLogs();
    const areas = ["common", ...areaInputs.filter((input) => input.checked).map((input) => input.dataset.diagArea)];
    const next = D.createState({ durationMin: selectedDuration(), areas, version });
    try {
      localStorage.setItem(DURATION_PREF, String(next.durationMin));
    } catch {}
    try {
      await storage.set({ [D.STATE_KEY]: next });
    } catch {}
    startButton.disabled = false;
    summaryBox.dataset.diagFor = "";
    await load();
  });

  stopButton.addEventListener("click", async () => {
    if (!state) return;
    try {
      await storage.set({ [D.STATE_KEY]: { ...state, stoppedAt: Date.now() } });
    } catch {}
    // 열린 탭이 마지막 기록을 쓸 시간을 잠깐 준다.
    setTimeout(() => void load(), 600);
  });

  for (const button of durationButtons) {
    button.addEventListener("click", () => selectDuration(button.dataset.diagDurationValue));
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {}
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {}
    area.remove();
    return ok;
  }

  // 복사되면 버튼이 체크를 그리며 '복사됨'으로 바뀌었다가 돌아온다.
  let copiedTimer = 0;
  copyButton.addEventListener("click", async () => {
    const ok = await copyText(summaryBox.textContent);
    if (!ok) {
      setNotice("복사하지 못했습니다. 요약을 직접 선택해 복사해 주세요.");
      return;
    }
    const label = copyButton.querySelector("span");
    copyButton.classList.remove("is-copied");
    void copyButton.offsetWidth; // 연달아 눌러도 체크 애니메이션을 다시 시작한다
    copyButton.classList.add("is-copied");
    if (label) label.textContent = "복사됨";
    clearTimeout(copiedTimer);
    copiedTimer = setTimeout(() => {
      copyButton.classList.remove("is-copied");
      if (label) label.textContent = "요약 복사";
    }, 2000);
    setNotice("요약을 복사했습니다. 붙여 넣어 보내 주세요.");
  });

  saveButton.addEventListener("click", () => {
    if (!state || !records.length) return;
    const at = Date.now();
    const payload = D.createExport({ state, records, version, exportedAt: at });
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = D.exportFilename(at);
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice("기록 파일을 저장했습니다.");
  });

  // 지운 기록은 되돌릴 수 없다. 한 번 더 눌러야 지운다(저장된 메모와 같은 방식).
  clearButton.addEventListener("click", async () => {
    if (clearButton.dataset.armed !== "1") {
      clearButton.dataset.armed = "1";
      clearButton.textContent = "정말 지울까요?";
      setTimeout(() => {
        delete clearButton.dataset.armed;
        clearButton.textContent = "기록 지우기";
      }, 3000);
      return;
    }
    delete clearButton.dataset.armed;
    clearButton.textContent = "기록 지우기";
    await clearLogs();
    try {
      await storage.remove(D.STATE_KEY);
    } catch {}
    summaryBox.dataset.diagFor = "";
    await load();
    setNotice("기록을 지웠습니다.");
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes[PILL_VIDEO_ONLY_KEY] && pillVideoOnlyInput) {
      pillVideoOnlyInput.checked = changes[PILL_VIDEO_ONLY_KEY].newValue === true;
    }
    if (Object.keys(changes).some((key) => key === D.STATE_KEY || key.startsWith(D.LOG_PREFIX))) scheduleLoad();
  });

  // 기록 중에도 바꿀 수 있다(치지직 탭이 바로 알약을 띄우거나 내린다).
  pillVideoOnlyInput?.addEventListener("change", () => {
    void storage.set({ [PILL_VIDEO_ONLY_KEY]: pillVideoOnlyInput.checked }).catch(() => {});
  });
  storage.get(PILL_VIDEO_ONLY_KEY).then((data) => {
    if (pillVideoOnlyInput) pillVideoOnlyInput.checked = data?.[PILL_VIDEO_ONLY_KEY] === true;
  }).catch(() => {});

  let savedDuration = D.DEFAULT_DURATION_MIN;
  try {
    savedDuration = Number(localStorage.getItem(DURATION_PREF)) || savedDuration;
  } catch {}
  selectDuration(savedDuration);
  void load();
})();

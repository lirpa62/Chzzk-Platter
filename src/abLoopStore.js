// 치즈 플래터 - 다시보기 구간 반복 저장 구조(content.js·abLoop.html·settings.html 공용, 순수 함수 + 저장 헬퍼).
//
// 저장 키 cheeseVodAbSegments = { v: 1, videos: { "<videoNo>": 영상 } }
// 영상 = { channelId, channelName, title, thumb, duration, date, updatedAt, segments: [구간] }
// 구간 = { id, name, a, b, createdAt }   a·b 는 초(0.1초 단위), b - a ≥ 1초.
//   - 제목·채널 이름·썸네일은 보이기만 한다(받은 때 기준). 공유받은 것은 비어 있다가 화면이 치지직에서 채운다.
//   - 구간은 시작 시각 순서로 둔다(차례로 재생도 이 순서).
// 재생 방식(설정 키 따로): cheeseVodAbPlayMode "one"|"order"|"shuffle", cheeseVodAbRepeatEach 1|2|3|5,
//   cheeseVodAbListEnd "restart"|"stop".
(() => {
  "use strict";

  const KEY = "cheeseVodAbSegments";
  const VERSION = 1;
  const LIMITS = Object.freeze({ videos: 2000, segments: 100, name: 60, title: 200, channelName: 60 });
  const MIN_LENGTH = 1;
  const MAX_TIME = 60 * 60 * 72; // 72시간
  const FILE_FORMAT = "cheese-platter-ab-loop";
  const CODE_PREFIX = "CAB1:";
  const CODE_MAX_LENGTH = 200000;
  const CODE_MAX_INFLATED = 1024 * 1024;
  const PLAY_MODES = Object.freeze(["one", "order", "shuffle"]);
  const REPEAT_CHOICES = Object.freeze([1, 2, 3, 5]);
  const LIST_ENDS = Object.freeze(["restart", "stop"]);
  const PREF_KEYS = Object.freeze({
    mode: "cheeseVodAbPlayMode",
    repeat: "cheeseVodAbRepeatEach",
    end: "cheeseVodAbListEnd",
  });
  // 관리 화면에서 '이 구간부터 열기'를 누르면 남기는 표식(보는 동안의 상태, 백업 제외). 열린 다시보기가 읽고 지운다.
  const PENDING_PLAY_KEY = "cheeseVodAbPendingPlay";
  const PENDING_PLAY_MAX_AGE_MS = 2 * 60 * 1000;

  const HASH_RE = /^[0-9a-f]{32}$/;
  const VIDEO_NO_RE = /^\d{1,12}$/;
  const ID_RE = /^[a-z0-9]{6,32}$/;

  function newId() {
    const bytes = new Uint8Array(9);
    globalThis.crypto.getRandomValues(bytes);
    return [...bytes].map((b) => b.toString(36).padStart(2, "0")).join("").slice(0, 14);
  }

  // 제어 문자·글자 방향을 뒤집는 문자는 뺀다(공유받은 이름이 다른 글자처럼 보이게 꾸미는 것을 막는다).
  // eslint-disable-next-line no-control-regex
  const UNSAFE_TEXT_RE = /[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁯﻿]/g;
  const text = (value, max) => String(value ?? "").replace(UNSAFE_TEXT_RE, "").replace(/\s+/g, " ").trim().slice(0, max);
  // 썸네일은 치지직·네이버 이미지 서버만 받는다(공유 파일의 남의 서버 주소로 IP·열람 시각이 새지 않게).
  const THUMB_HOST_RE = /(?:^|\.)(?:pstatic\.net|naver\.net|naver\.com)$|^livecloud-thumb\.akamaized\.net$/;
  function httpsUrl(value) {
    const raw = String(value || "").trim();
    if (!/^https:\/\/[^\s"'<>\\]+$/.test(raw) || raw.length > 1000) return "";
    try {
      const url = new URL(raw);
      return url.protocol === "https:" && !url.username && !url.password && !url.port && THUMB_HOST_RE.test(url.hostname) ? url.href : "";
    } catch {
      return "";
    }
  }
  const time = (value) => {
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 ? Math.min(MAX_TIME, Math.round(n * 10) / 10) : null;
  };
  const positiveMs = (value) => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  };

  function formatClock(seconds) {
    if (!Number.isFinite(seconds)) return "--:--";
    const total = Math.max(0, Math.floor(seconds));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const two = (v) => String(v).padStart(2, "0");
    return h ? `${h}:${two(m)}:${two(s)}` : `${two(m)}:${two(s)}`;
  }

  // "1:02:03" · "62:03" · "3723" → 초. 못 읽으면 null.
  function parseClock(value) {
    const raw = String(value ?? "").trim();
    if (!raw) return null;
    if (/^\d+(\.\d+)?$/.test(raw)) return Number(raw);
    const parts = raw.split(":").map((part) => part.trim());
    if (parts.length < 2 || parts.length > 3 || parts.some((part) => !/^\d+(\.\d+)?$/.test(part))) return null;
    return parts.map(Number).reduce((sum, part) => sum * 60 + part, 0);
  }

  const defaultName = (a, b) => `${formatClock(a)}–${formatClock(b)}`;

  function normalizeSegment(raw) {
    if (!raw || typeof raw !== "object") return null;
    let a = time(raw.a);
    let b = time(raw.b);
    if (a == null || b == null) return null;
    if (a > b) [a, b] = [b, a];
    if (b - a < MIN_LENGTH) return null;
    return {
      id: ID_RE.test(String(raw.id || "")) ? String(raw.id) : newId(),
      name: text(raw.name, LIMITS.name) || defaultName(a, b),
      a,
      b,
      createdAt: positiveMs(raw.createdAt) || Date.now(),
    };
  }

  const bySegmentTime = (x, y) => x.a - y.a || x.b - y.b || x.createdAt - y.createdAt;

  function normalizeSegments(list) {
    const ids = new Set();
    const out = [];
    for (const raw of Array.isArray(list) ? list : []) {
      const seg = normalizeSegment(raw);
      if (!seg) continue;
      if (ids.has(seg.id)) seg.id = newId();
      ids.add(seg.id);
      out.push(seg);
      if (out.length >= LIMITS.segments) break;
    }
    return out.sort(bySegmentTime);
  }

  function normalizeVideo(raw) {
    if (!raw || typeof raw !== "object") return null;
    const segments = normalizeSegments(raw.segments);
    if (!segments.length) return null;
    const channelId = String(raw.channelId || "").toLowerCase();
    const duration = Math.floor(Number(raw.duration));
    return {
      channelId: HASH_RE.test(channelId) ? channelId : "",
      channelName: text(raw.channelName, LIMITS.channelName),
      title: text(raw.title, LIMITS.title),
      thumb: httpsUrl(raw.thumb),
      duration: Number.isFinite(duration) && duration > 0 ? Math.min(duration, MAX_TIME) : 0,
      date: positiveMs(raw.date),
      updatedAt: positiveMs(raw.updatedAt) || Date.now(),
      segments,
    };
  }

  function normalize(raw) {
    const videos = {};
    const source = raw && typeof raw === "object" && raw.videos && typeof raw.videos === "object" && !Array.isArray(raw.videos)
      ? raw.videos
      : {};
    // 많으면 최근에 고친 영상부터 남긴다.
    const entries = Object.entries(source)
      .filter(([videoNo]) => VIDEO_NO_RE.test(videoNo))
      .map(([videoNo, video]) => [videoNo, normalizeVideo(video)])
      .filter(([, video]) => video)
      .sort((x, y) => y[1].updatedAt - x[1].updatedAt)
      .slice(0, LIMITS.videos);
    for (const [videoNo, video] of entries) videos[videoNo] = video;
    return { v: VERSION, videos };
  }

  const cloneState = (state) => ({ v: VERSION, videos: { ...(state?.videos || {}) } });

  function videoOf(state, videoNo) {
    return state?.videos?.[String(videoNo)] || null;
  }

  // 메타(제목·채널·썸네일·길이)를 덮는다. 빈 값은 덮지 않는다.
  function mergeMeta(video, meta) {
    if (!meta || typeof meta !== "object") return video;
    const next = { ...video };
    const channelId = String(meta.channelId || "").toLowerCase();
    if (HASH_RE.test(channelId)) next.channelId = channelId;
    const channelName = text(meta.channelName, LIMITS.channelName);
    if (channelName) next.channelName = channelName;
    const title = text(meta.title, LIMITS.title);
    if (title) next.title = title;
    const thumb = httpsUrl(meta.thumb);
    if (thumb) next.thumb = thumb;
    const duration = Math.floor(Number(meta.duration));
    if (Number.isFinite(duration) && duration > 0) next.duration = Math.min(duration, MAX_TIME);
    const date = positiveMs(meta.date);
    if (date) next.date = date;
    return next;
  }

  function sameRange(x, y) {
    return Math.abs(x.a - y.a) < 0.05 && Math.abs(x.b - y.b) < 0.05;
  }

  // 구간 하나를 더한다. 같은 시간이 이미 있으면 더하지 않고 그 구간을 돌려준다.
  function addSegment(state, videoNo, raw, meta) {
    const key = String(videoNo || "");
    if (!VIDEO_NO_RE.test(key)) return { state, error: "video" };
    const seg = normalizeSegment({ ...raw, id: newId(), createdAt: Date.now() });
    if (!seg) return { state, error: "range" };
    const before = videoOf(state, key);
    const segments = before?.segments || [];
    const same = segments.find((item) => sameRange(item, seg));
    if (same) return { state, segment: same, duplicate: true };
    if (segments.length >= LIMITS.segments) return { state, error: "full" };
    const next = cloneState(state);
    let video = before || { channelId: "", channelName: "", title: "", thumb: "", duration: 0, date: 0, segments: [] };
    video = mergeMeta(video, meta);
    next.videos[key] = { ...video, updatedAt: Date.now(), segments: [...segments, seg].sort(bySegmentTime) };
    trimVideos(next);
    return { state: next, segment: seg };
  }

  // patch: { name?, a?, b? }. 시간이 맞지 않으면 그대로 둔다.
  function updateSegment(state, videoNo, id, patch) {
    const video = videoOf(state, videoNo);
    const index = video?.segments.findIndex((seg) => seg.id === id) ?? -1;
    if (index < 0) return { state, error: "missing" };
    const old = video.segments[index];
    const merged = normalizeSegment({
      ...old,
      ...(patch && Object.hasOwn(patch, "name") ? { name: patch.name } : {}),
      ...(patch && Object.hasOwn(patch, "a") ? { a: patch.a } : {}),
      ...(patch && Object.hasOwn(patch, "b") ? { b: patch.b } : {}),
    });
    if (!merged) return { state, error: "range" };
    // 이름을 비우면 시간 이름으로 돌아간다. 이름이 예전 시간 이름 그대로면 새 시간 이름으로 바꾼다.
    if (!patch?.name && old.name === defaultName(old.a, old.b)) merged.name = defaultName(merged.a, merged.b);
    const next = cloneState(state);
    const segments = video.segments.slice();
    segments[index] = merged;
    next.videos[String(videoNo)] = { ...video, updatedAt: Date.now(), segments: segments.sort(bySegmentTime) };
    return { state: next, segment: merged };
  }

  function removeSegments(state, videoNo, ids) {
    const video = videoOf(state, videoNo);
    if (!video) return { state, removed: [] };
    const drop = new Set(ids);
    const removed = video.segments.filter((seg) => drop.has(seg.id));
    if (!removed.length) return { state, removed };
    const next = cloneState(state);
    const segments = video.segments.filter((seg) => !drop.has(seg.id));
    if (segments.length) next.videos[String(videoNo)] = { ...video, updatedAt: Date.now(), segments };
    else delete next.videos[String(videoNo)];
    return { state: next, removed };
  }

  // 지운 구간 되돌리기: id 를 그대로 살린다(같은 시간이 새로 생겼으면 건너뛴다).
  function restoreSegments(state, videoNo, segments, meta) {
    const key = String(videoNo || "");
    if (!VIDEO_NO_RE.test(key)) return { state, restored: 0 };
    const before = videoOf(state, key);
    const current = before?.segments || [];
    const back = normalizeSegments(segments).filter((seg) =>
      !current.some((item) => item.id === seg.id || sameRange(item, seg)));
    if (!back.length) return { state, restored: 0 };
    const next = cloneState(state);
    const video = mergeMeta(before || { channelId: "", channelName: "", title: "", thumb: "", duration: 0, date: 0, segments: [] }, meta);
    next.videos[key] = {
      ...video,
      updatedAt: Date.now(),
      segments: [...current, ...back].slice(0, LIMITS.segments).sort(bySegmentTime),
    };
    return { state: next, restored: back.length };
  }

  function removeVideos(state, videoNos) {
    const next = cloneState(state);
    let removed = 0;
    for (const videoNo of videoNos) {
      if (next.videos[String(videoNo)]) {
        delete next.videos[String(videoNo)];
        removed += 1;
      }
    }
    return removed ? { state: next, removed } : { state, removed };
  }

  function applyMeta(state, videoNo, meta) {
    const video = videoOf(state, videoNo);
    if (!video) return { state };
    const merged = mergeMeta(video, meta);
    const changed = ["channelId", "channelName", "title", "thumb", "duration", "date"].some((field) => merged[field] !== video[field]);
    if (!changed) return { state };
    const next = cloneState(state);
    next.videos[String(videoNo)] = merged; // 메타만 바뀐 것은 고친 시각을 바꾸지 않는다
    return { state: next };
  }

  function trimVideos(state) {
    const keys = Object.keys(state.videos);
    if (keys.length <= LIMITS.videos) return;
    keys.sort((x, y) => state.videos[x].updatedAt - state.videos[y].updatedAt);
    for (const key of keys.slice(0, keys.length - LIMITS.videos)) delete state.videos[key];
  }

  // 채널별로 묶는다(관리 화면 왼쪽 목록). 채널을 모르는 영상은 channelId "" 묶음.
  function channelsOf(state) {
    const groups = new Map();
    for (const [videoNo, video] of Object.entries(state?.videos || {})) {
      const id = video.channelId || "";
      let group = groups.get(id);
      if (!group) {
        group = { channelId: id, channelName: "", videos: [], segments: 0, updatedAt: 0 };
        groups.set(id, group);
      }
      if (!group.channelName && video.channelName) group.channelName = video.channelName;
      group.videos.push({ videoNo, ...video });
      group.segments += video.segments.length;
      group.updatedAt = Math.max(group.updatedAt, video.updatedAt);
    }
    for (const group of groups.values()) group.videos.sort((x, y) => y.updatedAt - x.updatedAt);
    return [...groups.values()].sort((x, y) => y.updatedAt - x.updatedAt);
  }

  // ── 재생 순서 ──
  function normalizePrefs(values = {}) {
    const mode = PLAY_MODES.includes(values[PREF_KEYS.mode]) ? values[PREF_KEYS.mode] : "one";
    const repeat = REPEAT_CHOICES.includes(Number(values[PREF_KEYS.repeat])) ? Number(values[PREF_KEYS.repeat]) : 1;
    const end = LIST_ENDS.includes(values[PREF_KEYS.end]) ? values[PREF_KEYS.end] : "restart";
    return { mode, repeat, end };
  }

  // 재생할 순서(구간 id 목록). 무작위는 startId 를 맨 앞에 두고 나머지를 섞는다.
  function playOrder(segments, mode, startId, random = Math.random) {
    const ids = (segments || []).map((seg) => seg.id);
    if (mode !== "shuffle") {
      const at = Math.max(0, ids.indexOf(startId));
      return { ids, index: at };
    }
    const rest = ids.filter((id) => id !== startId);
    for (let i = rest.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [rest[i], rest[j]] = [rest[j], rest[i]];
    }
    return { ids: ids.includes(startId) ? [startId, ...rest] : rest, index: 0 };
  }

  // ── 공유 코드(영상 여러 개) ──
  // [1, [[videoNo, [[이름, a, b], …]], …]] 를 deflate-raw + base64url 로. 제목 등은 담지 않는다.
  const toBase64Url = (bytes) => {
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  };
  const fromBase64Url = (value) => {
    const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  };
  async function pipeBytes(bytes, transform, maxBytes = Infinity) {
    const stream = new Blob([bytes]).stream().pipeThrough(transform);
    const reader = stream.getReader();
    const chunks = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error("too-large");
      }
      chunks.push(value);
    }
    const out = new Uint8Array(total);
    let at = 0;
    for (const chunk of chunks) {
      out.set(chunk, at);
      at += chunk.length;
    }
    return out;
  }

  function pickVideos(state, videoNos) {
    const pick = videoNos ? new Set(videoNos.map(String)) : null;
    return Object.entries(state?.videos || {}).filter(([videoNo]) => !pick || pick.has(videoNo));
  }

  async function encodeShareCode(state, videoNos) {
    const videos = pickVideos(state, videoNos);
    if (!videos.length) throw new Error("공유할 구간이 없습니다.");
    const payload = [1, videos.map(([videoNo, video]) => [Number(videoNo), video.segments.map((seg) =>
      seg.name === defaultName(seg.a, seg.b) ? [0, seg.a, seg.b] : [seg.name, seg.a, seg.b])])];
    const bytes = new TextEncoder().encode(JSON.stringify(payload));
    return CODE_PREFIX + toBase64Url(await pipeBytes(bytes, new CompressionStream("deflate-raw")));
  }

  // 코드 → [{ videoNo, segments }]. 틀리면 Error.
  async function decodeShareCode(value) {
    const raw = String(value || "").replace(/\s+/g, "");
    const start = raw.indexOf(CODE_PREFIX);
    if (start < 0) throw new Error(`구간 공유 코드는 ${CODE_PREFIX} 로 시작합니다.`);
    const body = raw.slice(start + CODE_PREFIX.length);
    if (!body || body.length > CODE_MAX_LENGTH || !/^[A-Za-z0-9_-]+$/.test(body)) throw new Error("공유 코드가 올바르지 않습니다.");
    let payload;
    try {
      const bytes = await pipeBytes(fromBase64Url(body), new DecompressionStream("deflate-raw"), CODE_MAX_INFLATED);
      payload = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      throw new Error("공유 코드를 풀 수 없습니다. 끝까지 복사됐는지 확인해 주세요.");
    }
    if (!Array.isArray(payload) || payload[0] !== 1 || !Array.isArray(payload[1])) throw new Error("공유 코드 형식이 다릅니다.");
    const videos = payload[1].slice(0, LIMITS.videos).map((entry) => {
      if (!Array.isArray(entry) || !Array.isArray(entry[1])) return null;
      const videoNo = String(entry[0] ?? "");
      if (!VIDEO_NO_RE.test(videoNo)) return null;
      const segments = normalizeSegments(entry[1].slice(0, LIMITS.segments).map((seg) => Array.isArray(seg)
        ? { name: typeof seg[0] === "string" ? seg[0] : "", a: seg[1], b: seg[2] }
        : null));
      return segments.length ? { videoNo, segments } : null;
    }).filter(Boolean);
    if (!videos.length) throw new Error("공유 코드에 구간이 없습니다.");
    return videos;
  }

  // ── 파일 ──
  function exportFile(state, videoNos) {
    return {
      format: FILE_FORMAT,
      v: VERSION,
      exportedAt: new Date().toISOString(),
      videos: pickVideos(state, videoNos).map(([videoNo, video]) => ({
        videoNo,
        title: video.title || undefined,
        channelId: video.channelId || undefined,
        channelName: video.channelName || undefined,
        segments: video.segments.map((seg) => ({ name: seg.name, a: seg.a, b: seg.b })),
      })),
    };
  }

  function parseFile(json) {
    let data = json;
    if (typeof json === "string") {
      if (json.length > 20 * 1024 * 1024) throw new Error("파일이 너무 큽니다.");
      try {
        data = JSON.parse(json);
      } catch {
        throw new Error("JSON 파일이 아닙니다.");
      }
    }
    if (data?.format !== FILE_FORMAT) throw new Error("치즈 플래터 구간 반복 파일이 아닙니다.");
    if (Number(data.v) > VERSION) throw new Error("더 새 버전에서 만든 파일입니다. 치즈 플래터를 업데이트해 주세요.");
    // ⚠ 파일 안의 제목·채널 이름은 믿지 않는다(손으로 고친 파일이면 거짓 제목일 수 있다). 영상 번호·구간만
    //   남기고, 나머지는 불러온 뒤 치지직에서 다시 받는다.
    const videos = (Array.isArray(data.videos) ? data.videos : []).slice(0, LIMITS.videos).map((entry) => {
      const videoNo = String(entry?.videoNo ?? "");
      if (!VIDEO_NO_RE.test(videoNo)) return null;
      const segments = normalizeSegments((Array.isArray(entry.segments) ? entry.segments : []).slice(0, LIMITS.segments)
        .map((seg) => ({ name: seg?.name, a: seg?.a, b: seg?.b })));
      return segments.length ? { videoNo, segments } : null;
    }).filter(Boolean);
    if (!videos.length) throw new Error("파일에 구간이 없습니다.");
    return videos;
  }

  // 받은 구간을 붙인다. 같은 시간 구간이 이미 있으면 건너뛴다.
  function mergeImported(state, videos) {
    let next = state;
    let added = 0;
    let skipped = 0;
    const touched = [];
    for (const entry of videos) {
      let any = false;
      for (const seg of entry.segments) {
        const result = addSegment(next, entry.videoNo, seg);
        if (result.segment && !result.duplicate) {
          next = result.state;
          added += 1;
          any = true;
        } else {
          skipped += 1;
        }
      }
      if (any) touched.push(entry.videoNo);
    }
    return { state: next, added, skipped, videos: touched };
  }

  // ── 저장(chrome.storage.local, 한 키) ──
  async function load(storage = globalThis.chrome?.storage?.local) {
    try {
      const data = await storage.get(KEY);
      return normalize(data?.[KEY]);
    } catch {
      return normalize(null);
    }
  }

  // 읽기-바꾸기-쓰기를 한 줄로 세운다(같은 페이지 안에서 겹친 쓰기가 서로 덮지 않게). 바꾸기 직전에 새로 읽어
  // 다른 탭이 쓴 것도 덮지 않는다.
  let queue = Promise.resolve();
  function update(mutate, storage = globalThis.chrome?.storage?.local) {
    const run = queue.then(async () => {
      const current = await load(storage);
      const result = mutate(current) || {};
      const next = result.state || current;
      if (next !== current) await storage.set({ [KEY]: next });
      return { ...result, state: next };
    });
    queue = run.catch(() => {});
    return run;
  }

  const api = Object.freeze({
    KEY,
    VERSION,
    LIMITS,
    MIN_LENGTH,
    FILE_FORMAT,
    CODE_PREFIX,
    PLAY_MODES,
    REPEAT_CHOICES,
    LIST_ENDS,
    PREF_KEYS,
    PENDING_PLAY_KEY,
    PENDING_PLAY_MAX_AGE_MS,
    newId,
    formatClock,
    parseClock,
    defaultName,
    normalizeSegment,
    normalizeVideo,
    normalize,
    videoOf,
    addSegment,
    updateSegment,
    removeSegments,
    restoreSegments,
    removeVideos,
    applyMeta,
    channelsOf,
    normalizePrefs,
    playOrder,
    encodeShareCode,
    decodeShareCode,
    exportFile,
    parseFile,
    mergeImported,
    load,
    update,
  });
  if (typeof module === "object" && module.exports) module.exports = api;
  else globalThis.CheeseAbLoopStore = api;
})();

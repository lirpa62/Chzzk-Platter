// 타임라인 메모 공용 모듈(content.js·settings.js). 방송 하나의 모양 검사, 지운 메모(휴지통), 파일로 저장할 글.
//
// ⚠ 메모 창의 '이 방송 비우기'는 두 번 눌러야 지워지지만 두 번째 클릭에 시간 하한이 없어 더블클릭 한 번으로
//   바로 지워졌고, 지운 메모는 어디에도 남지 않아 되살릴 수 없었다. 지우는 길(메모 창의 비우기·항목 ✕,
//   설정의 선택·전체 삭제)은 모두 여기 휴지통을 거친다. 30일이 지나면 저절로 버린다.
//
// 저장 키:
//   cheeseTimelineMemoV1    = [방송]                     (전체 백업)
//   cheeseTimelineMemoTrash = [{ id, at, kind, session }] (전체 백업, 30일)
//     kind = "one"(이 방송 비우기·선택 삭제) | "all"(전체 비우기·전체 삭제) | "item"(항목 ✕)
//     session = 지운 순간의 방송 모양. "item" 이면 지운 항목만 들어 있다.
(() => {
  "use strict";
  if (globalThis.CheeseTimelineMemo) return;

  const STORE_KEY = "cheeseTimelineMemoV1";
  const TRASH_KEY = "cheeseTimelineMemoTrash";
  const SESSION_MAX = 200; // 방송(회차) 보관 상한
  const ITEM_MAX = 2000; // 한 방송의 항목 상한
  const TEXT_MAX = 500;
  const TRASH_DAYS = 30;
  const TRASH_MS = TRASH_DAYS * 24 * 60 * 60 * 1000;
  const TRASH_MAX = 300;
  // 같은 방송에서 잇달아 지운 항목은 이 안이면 한 묶음으로 둔다(되돌리기도 한 번에).
  const ITEM_MERGE_MS = 60 * 1000;
  // 라이브 openDate 와 다시보기 liveOpenDate 사이의 초 단위 차이만 흡수한다(content.js 와 같은 값).
  const MATCH_WINDOW_MS = 60 * 1000;
  const KINDS = new Set(["one", "all", "item"]);

  function normalizeSession(raw) {
    if (!raw || typeof raw !== "object") return null;
    const channelId = String(raw.channelId || "").toLowerCase();
    if (!/^[0-9a-f]{32}$/.test(channelId)) return null;
    const startAt = Number(raw.startAt) || 0;
    if (!startAt) return null;
    const items = (Array.isArray(raw.items) ? raw.items : [])
      .map((item) => {
        const sec = Math.max(0, Math.round(Number(item?.sec)));
        if (!Number.isFinite(sec)) return null;
        return {
          sec,
          text: String(item?.text || "").slice(0, TEXT_MAX),
          at: Number(item?.at) || 0,
        };
      })
      .filter(Boolean)
      .slice(-ITEM_MAX);
    return {
      id: String(raw.id || `${channelId}:${startAt}`),
      channelId,
      channelName: String(raw.channelName || "").slice(0, 100),
      title: String(raw.title || "").slice(0, 200),
      startAt,
      offsetSec: Math.max(-3600, Math.min(3600, Math.round(Number(raw.offsetSec) || 0))),
      items,
    };
  }

  function normalizeSessions(raw) {
    return (Array.isArray(raw) ? raw : []).map(normalizeSession).filter(Boolean).slice(-SESSION_MAX);
  }

  // 오래된 것(30일)과 넘친 것(오래된 쪽부터)을 버리고, 지운 시각이 최신인 것부터 둔다.
  function normalizeTrash(raw, now = Date.now()) {
    const seen = new Set();
    const out = [];
    for (const entry of Array.isArray(raw) ? raw : []) {
      if (!entry || typeof entry !== "object") continue;
      const at = Number(entry.at) || 0;
      if (!at || now - at > TRASH_MS || at > now + 60000) continue;
      const session = normalizeSession(entry.session);
      if (!session || !session.items.length) continue;
      const id = String(entry.id || "").slice(0, 80) || `t${at}:${session.id}`;
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({ id, at, kind: KINDS.has(entry.kind) ? entry.kind : "one", session });
    }
    return out.sort((a, b) => b.at - a.at).slice(0, TRASH_MAX);
  }

  let idSeq = 0;
  const newId = (now) => `t${now.toString(36)}${(++idSeq).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const clone = (session) => normalizeSession(JSON.parse(JSON.stringify(session)));

  // 지운 방송(또는 항목)을 휴지통에 넣는다. 돌려주는 ids 로 바로 되돌린다.
  //   sessions: 지운 방송들(그대로 복사해 둔다). kind "item" 이면 sessions[0] 에 지운 항목만 담아 넘긴다.
  function addToTrash(trash, sessions, kind, now = Date.now()) {
    const list = normalizeTrash(trash, now);
    const ids = [];
    for (const raw of sessions) {
      const session = raw && clone(raw);
      if (!session || !session.items.length) continue;
      if (kind === "item") {
        const last = list.find((e) => e.kind === "item" && e.session.id === session.id && now - e.at <= ITEM_MERGE_MS);
        if (last) {
          last.session.items = [...last.session.items, ...session.items].sort((a, b) => a.sec - b.sec);
          last.at = now;
          ids.push(last.id);
          continue;
        }
      }
      const entry = { id: newId(now), at: now, kind: KINDS.has(kind) ? kind : "one", session };
      list.unshift(entry);
      ids.push(entry.id);
    }
    return { trash: normalizeTrash(list, now), ids: [...new Set(ids)] };
  }

  const itemKey = (item) => `${item.sec}|${item.at}|${item.text}`;

  // 휴지통 기록을 방송 목록에 되돌린다. 같은 방송이 아직 있으면 항목을 합치고(같은 항목은 한 번만), 없으면 통째로 넣는다.
  //   돌려주는 것: { sessions, trash, restored: [방송 id] }
  function restoreFromTrash(sessions, trash, ids, now = Date.now()) {
    const want = new Set(ids);
    const list = normalizeSessions(sessions);
    const left = [];
    const restored = [];
    for (const entry of normalizeTrash(trash, now)) {
      if (!want.has(entry.id)) {
        left.push(entry);
        continue;
      }
      const back = entry.session;
      const same =
        list.find((s) => s.id === back.id) ||
        list.find((s) => s.channelId === back.channelId && Math.abs(s.startAt - back.startAt) <= MATCH_WINDOW_MS);
      if (same) {
        const have = new Set(same.items.map(itemKey));
        same.items = [...same.items, ...back.items.filter((item) => !have.has(itemKey(item)))]
          .sort((a, b) => a.sec - b.sec)
          .slice(-ITEM_MAX);
        if (!same.channelName) same.channelName = back.channelName;
        restored.push(same.id);
      } else {
        list.push(back);
        restored.push(back.id);
      }
    }
    return { sessions: list.slice(-SESSION_MAX), trash: left, restored: [...new Set(restored)] };
  }

  // ── 파일로 저장 ───────────────────────────────────────────────────────────
  const pad = (n) => String(n).padStart(2, "0");
  function time(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
  }
  const itemSec = (session, item) => Math.max(0, Math.round(Number(item?.sec) || 0) + (session?.offsetSec || 0));
  function dateLabel(ms) {
    const d = new Date(Number(ms) || 0);
    const week = "일월화수목금토"[d.getDay()] || "";
    return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}(${week}) ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  // 머리 두 줄(채널·방송 시작, 보정) 뒤에 댓글에 그대로 붙여 넣을 수 있는 "시각 내용" 줄을 둔다.
  function sessionText(session) {
    const head = [`${session.channelName || "채널"} · ${dateLabel(session.startAt)} 방송`];
    if (session.offsetSec) head.push(`보정 ${session.offsetSec > 0 ? "+" : ""}${session.offsetSec}초(아래 시각에 반영됨)`);
    const lines = session.items.map((item) => `${time(itemSec(session, item))} ${String(item.text || "").trim()}`);
    return `${head.join("\n")}\n\n${lines.join("\n")}`;
  }
  function fileText(sessions) {
    return `﻿${sessions.map(sessionText).join("\n\n\n")}\n`;
  }
  function fileName(sessions, now = Date.now()) {
    const safe = (s) =>
      String(s || "")
        .replace(/\p{Cf}/gu, "")
        .replace(/[\\/:*?"<>|]+/g, "-")
        .replace(/\s+/g, "-")
        .slice(0, 40)
        .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/g, "")
        .replace(/(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "");
    const stamp = (ms) => {
      const d = new Date(ms);
      return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
    };
    if (sessions.length === 1) {
      const s = sessions[0];
      return `타임라인메모_${safe(s.channelName) || s.channelId.slice(0, 8)}_${stamp(s.startAt)}.txt`;
    }
    return `타임라인메모_${sessions.length}개방송_${stamp(now)}.txt`;
  }
  // 문서에 a[download] 를 잠깐 붙여 내려받는다(확장 페이지·치지직 페이지 공용).
  function download(sessions, doc = document) {
    const list = sessions.filter((s) => s?.items?.length);
    if (!list.length) return false;
    const url = URL.createObjectURL(new Blob([fileText(list)], { type: "text/plain;charset=utf-8" }));
    const a = doc.createElement("a");
    a.href = url;
    a.download = fileName(list);
    a.style.display = "none";
    (doc.body || doc.documentElement).appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return true;
  }

  globalThis.CheeseTimelineMemo = {
    STORE_KEY,
    TRASH_KEY,
    SESSION_MAX,
    ITEM_MAX,
    TEXT_MAX,
    TRASH_DAYS,
    MATCH_WINDOW_MS,
    normalizeSession,
    normalizeSessions,
    normalizeTrash,
    addToTrash,
    restoreFromTrash,
    sessionText,
    fileText,
    fileName,
    dateLabel,
    download,
  };
})();

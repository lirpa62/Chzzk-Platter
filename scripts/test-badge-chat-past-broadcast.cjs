// 배지 채팅 모아보기: 다시보기에서 모은 것을 그 채널 라이브에 '지난 방송' 묶음으로 보인다(다른 탭에서도).
// - 다시보기: 확장 세션 저장소 cheeseBadgeChatPast:<채널>(최근 영상 3개, 채널 5개, 못 쓰면 로컬 12시간).
//   채널·제목·방송 날짜는 다시보기 화면에서 읽는다
//   (영상 정보 영역 _content_left_ 안 /<채널ID> 링크, 문서 제목 '채널명 - 영상 제목 - CHZZK') — 네트워크를 쓰지 않는다.
// - 라이브: 맨 위에 접힌 '지난 방송 N개'(눌러 펼침), 새 채팅 개수·알림에 세지 않고 이번 방송 목록과 섞지 않는다.
// 실제 확장 + 가짜 치지직 문서(CDP Fetch 가로채기)로 다시보기 모으기 → 저장 → 라이브 묶음 펼치기를 확인했다.
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const src = fs.readFileSync(path.join(__dirname, "..", "src/multiviewBadgeChat.js"), "utf8");
const checks = [];
const check = (condition, label) => {
  assert.ok(condition, label);
  checks.push(label);
};

check(/const BADGE_PAST_KEY_PREFIX = "cheeseBadgeChatPast:";\s*const BADGE_VOD_SESSION_VIDEOS = 3;/.test(src) &&
  /await storage\.session\.get\("cheeseBadgeChatPastProbe"\);/.test(src) && /BADGE_PAST_LOCAL_TTL_MS = 12 \* 60 \* 60 \* 1000/.test(src),
  "지난 방송은 확장 세션 저장소(못 쓰면 로컬 12시간)에 채널별로 둔다");
check(/areaName === store\.name && changes\[pastWatchKey\]/.test(src), "다른 탭에서 더 모으면 라이브가 바로 따라간다");
// 방송 날짜: 절대('2026.11.20.')·상대('7시간 전') 표기를 날짜로.
{
  const vm = require("node:vm");
  const fn = src.match(/\n  function vodBroadcastDate\([\s\S]*?\n  \}\n/)[0];
  const ctx = {};
  vm.runInNewContext(`${fn}; this.f = vodBroadcastDate;`, ctx);
  const now = new Date(2026, 10, 30, 10, 0, 0).getTime();
  check(ctx.f("등록일 : 2025.11.21.라이브 시작일 : 2025.11.20.채널로 이동", now) === "2025-11-20", "연도가 있는 날짜는 라이브 시작일을 쓴다");
  check(ctx.f("등록일 : 11.27라이브 시작일 : 11.26둥그레 채널로 이동", now) === "2026-11-26", "월.일(실측 꼴)은 올해");
  check(ctx.f("라이브 시작일 : 12.31지어낸채널", now) === "2025-12-31", "월.일이 앞날이면 작년");
  check(ctx.f("등록일 : 11.27", now) === "2026-11-27", "라이브 시작일이 없으면 등록일");
  check(ctx.f("등록일 : 4시간 전라이브 시작일 : 13시간 전모라라", now) === "2026-11-29", "상대 표기는 지금에서 뺀 날짜");
  check(ctx.f("라이브 시작일 : 방금 전", now) === "2026-11-30" && ctx.f("정보 없음", now) === "", "방금·없음");
}
check(/if \(IS_VOD\) \{\s*saveVodSessionCache\(\);\s*return;\s*\}/.test(src), "다시보기는 채널별 다시보기 캐시에 저장한다");
check(/document\.querySelector\('\[class\*="_content_left_"\]'\)/.test(src) && /CHZZK\\s\*\$\/i/.test(src),
  "채널·제목은 다시보기 화면에서 읽는다");
check(!/WebSocket|XMLHttpRequest|fetch\(/.test(src), "네트워크를 쓰지 않는다");
// 채널 링크: 방송 중이 아니면 /<채널ID>, 방송 중이면 /live/<채널ID>(실측). 카테고리·태그 링크는 건너뛴다.
{
  const re = new RegExp(src.match(/link\.getAttribute\("href"\)\.match\(\/(.+?)\/i\)/)[1], "i");
  const id = "1b".padEnd(32, "0");
  check(re.exec(`/${id}`)?.[1] === id && re.exec(`/live/${id}`)?.[1] === id && !re.test("/category/ETC/talk/videos") && !re.test("/videos?tags=x"),
    "채널 링크는 /<채널ID> 와 /live/<채널ID> 를 모두 읽는다");
}
check(/sessionRestoredKey = key;\s*void loadPastBroadcasts\(\);/.test(src), "라이브 캐시를 되살릴 때 지난 방송을 읽는다");
check(/if \(index === 0\) \{\s*desired\.push\(dateDividerFor\(ms\)\);/.test(src) && !/["`]이번 방송/.test(src), "라이브 첫 카드 위에 늘 날짜('이번 방송' 꼬리표 없음)");
check(/if \(!vodInfo\.openDate\) vodInfo\.openDate = vodBroadcastDate\(box\?\.textContent\);/.test(src), "날짜를 못 읽었으면 다음에 다시 읽는다");
check(/const empty = roleMessages\.length === 0 && !pastGroups\.length;/.test(src), "지난 방송만 있어도 목록을 보인다");
check(/head\.querySelector\("span"\)\.textContent = `지난 방송 \$\{total\}개`;/.test(src) && /let pastExpanded = false;/.test(src),
  "맨 위 접힌 '지난 방송 N개'");
check(/el\.classList\.add\("cheese-mv-badge-chat-item-past"\);/.test(src), "지난 방송 카드 표시");
check(!/pastGroups[\s\S]{0,80}(?:collectPillActors|lastSeenSequence)/.test(src), "새 채팅 개수에 세지 않는다");

console.log(checks.map((label) => `  PASS ${label}`).join("\n"));
console.log("전부 통과");

// 배지 채팅 모아보기: 다시보기에서 모은 것을 같은 탭의 그 채널 라이브에 '지난 방송' 묶음으로 보인다.
// - 다시보기: 세션 캐시 cheeseBadgeChatVodSession:<채널>(최근 영상 3개). 채널·제목은 다시보기 화면에서 읽는다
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

check(/const BADGE_VOD_SESSION_PREFIX = "cheeseBadgeChatVodSession:";\s*const BADGE_VOD_SESSION_VIDEOS = 3;/.test(src),
  "다시보기 세션 캐시 키·영상 수");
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
check(/sessionRestoredKey = key;\s*loadPastBroadcasts\(\);/.test(src), "라이브 캐시를 되살릴 때 지난 방송을 읽는다");
check(/const empty = roleMessages\.length === 0 && !pastGroups\.length;/.test(src), "지난 방송만 있어도 목록을 보인다");
check(/head\.querySelector\("span"\)\.textContent = `지난 방송 \$\{total\}개`;/.test(src) && /let pastExpanded = false;/.test(src),
  "맨 위 접힌 '지난 방송 N개'");
check(/el\.classList\.add\("cheese-mv-badge-chat-item-past"\);/.test(src), "지난 방송 카드 표시");
check(!/pastGroups[\s\S]{0,80}(?:collectPillActors|lastSeenSequence)/.test(src), "새 채팅 개수에 세지 않는다");

console.log(checks.map((label) => `  PASS ${label}`).join("\n"));
console.log("전부 통과");

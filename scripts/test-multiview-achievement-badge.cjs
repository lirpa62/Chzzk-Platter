const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const bridge = require("../src/multiviewAchievementBridge.js");
require("../src/achievementBadgeMap.js");
const badgeChat = require("../src/multiviewBadgeChat.js");
const manifest = JSON.parse(read("manifest.json"));
const badgeSource = read("src/multiviewBadgeChat.js");
const bridgeSource = read("src/multiviewAchievementBridge.js");
const checks = [];
function check(condition, label) {
  assert.ok(condition, label);
  checks.push(label);
}

// ── 메시지 데이터에서 배지 ID(배지 모아 챗과 같은 규칙) ──────────────────
const profile = { streamingProperty: { activatedAchievementBadgeIds: ["2025chzzkcup_1", "fco_teammaster"] } };
check(bridge.achievementBadgeId({ profile }) === "2025chzzkcup_1",
  "활성 업적 배지 중 첫 번째 하나를 쓴다");
check(bridge.achievementBadgeId({ profile: JSON.stringify(profile) }) === "2025chzzkcup_1",
  "profile 이 JSON 문자열이어도 읽는다");
check(bridge.achievementBadgeId({ profile: { streamingProperty: {} } }) === "" &&
  bridge.achievementBadgeId({ profile: "{깨진" }) === "" &&
  bridge.achievementBadgeId(null) === "",
  "배지가 없거나 데이터가 깨지면 비운다");
check(bridge.achievementBadgeId({ profile: { streamingProperty: {
  activatedAchievementBadgeIds: ['"><img src=x>'] } } }) === "",
  "이상한 ID 는 속성으로 남기지 않는다");

// React props / fiber 양쪽에서 메시지를 찾는다(자식 방향만).
const message = { profile };
check(bridge.chatMessageOf({ "__reactProps$x": { children: { props: { chatMessage: message } } } }) === message,
  "줄 props 에서 메시지를 찾는다");
check(bridge.chatMessageOf({ "__reactFiber$x": { memoizedProps: {}, child: { memoizedProps: { chatMessage: message } } } }) === message,
  "props 가 없으면 자식 fiber 에서 찾는다");
check(bridge.chatMessageOf({ "__reactFiber$x": { memoizedProps: {}, return: { memoizedProps: { chatMessage: message } } } }) === null,
  "부모 방향(이웃 줄)으로는 올라가지 않는다");

// 줄에 속성을 남기고 지운다.
const attrs = new Map();
const row = {
  "__reactProps$x": { children: { props: { chatMessage: message } } },
  getAttribute: (name) => attrs.get(name) ?? null,
  setAttribute: (name, value) => attrs.set(name, value),
  hasAttribute: (name) => attrs.has(name),
  removeAttribute: (name) => attrs.delete(name),
};
bridge.stampRow(row);
check(attrs.get(bridge.ATTR) === "2025chzzkcup_1", "채팅 줄에 업적 배지 ID 를 남긴다");
row["__reactProps$x"] = { children: { props: { chatMessage: { profile: {} } } } };
bridge.stampRow(row);
check(!attrs.has(bridge.ATTR), "배지가 없는 메시지로 바뀌면 속성을 지운다");

// ── ID → 매핑 표 이미지 ─────────────────────────────────────────────────
const mapped = badgeChat.achievementBadgeFromId("2025chzzkcup_1");
check(mapped?.src === globalThis.CheeseAchievementBadgeMap["2025chzzkcup_1"] &&
  mapped.position === "after" && mapped.alt === "",
  "ID 로 매핑 표의 이미지를 닉네임 뒤 배지로 만든다");
check(badgeChat.achievementBadgeFromId("CHISTIVAL_OVERCOOKED")?.src ===
  globalThis.CheeseAchievementBadgeMap.chistival_overcooked, "대소문자가 달라도 찾는다(원본과 같다)");
check(badgeChat.achievementBadgeFromId("unknown_badge") === null &&
  badgeChat.achievementBadgeFromId("") === null, "매핑 표에 없는 ID 는 무시한다");

// ── 연결 ────────────────────────────────────────────────────────────────
check(/const achievementId =\s*row\.getAttribute\?\.\(ACHIEVEMENT_ID_ATTR\)/.test(badgeSource) &&
  /const achievement =\s*achievementBadgeFromId\(achievementId\) \|\|\s*drawnAchievementBadge\(nicknameNode \|\| identity\) \|\|\s*achievementBadges\[0\] \|\|\s*null;/.test(badgeSource),
  "하이라이터가 줄의 배지 ID 로 닉네임 뒤 배지를 채운다");
check(/"data-cheese-history-id",\s*\/\/[^\n]*\n\s*ACHIEVEMENT_ID_ATTR,/.test(badgeSource),
  "배지 ID 가 캡처 뒤에 붙어도 다시 읽는다(속성 감시)");
check(/'\[class\*="live_chatting_list_item"\], \[class\*="vod_chatting_item"\], \[class\*="_item_"\]'/.test(bridgeSource) &&
  /const rowSelector =\s*'\[class\*="live_chatting_list_item"\], \[class\*="vod_chatting_item"\], \[class\*="_item_"\]'/.test(badgeSource),
  "다리와 하이라이터가 같은 기준으로 줄을 정한다");
const entry = manifest.content_scripts.find((item) => item.js?.includes("src/multiviewAchievementBridge.js"));
check(entry?.world === "MAIN" && entry.all_frames === true &&
  entry.matches.includes("https://chzzk.naver.com/*"),
  "React 데이터를 읽도록 MAIN world, 채팅 칸 iframe·본 페이지(SPA 이동 포함)에서 돈다");
// 맨 위 창: 후원·구독·미션 카드에 보낸 사람 역할·인증 마크를 남긴다(카드에는 역할 배지 그림이 없다).
check(bridge.senderRole({ userRoleCode: "streamer" }) === "streamer" &&
  bridge.senderRole({ userRoleCode: "streaming_channel_manager" }) === "manager" &&
  bridge.senderRole({ userRoleCode: "streaming_chat_manager" }) === "manager" &&
  bridge.senderRole({ userRoleCode: "common_user", badge: { imageUrl: "https://ssl.pstatic.net/static/nng/glive/icon/owner.png" } }) === "operator" &&
  bridge.senderRole({ userRoleCode: "common_user" }) === "" &&
  bridge.senderMark({ verifiedMarkType: "CHALLENGER" }) === "challenger" &&
  bridge.senderMark({ verifiedMarkType: "OFFICIAL" }) === "official" &&
  // 종류 없는 예전 마크(verifiedMark:true 만)는 파트너로 본다(치지직은 그리지 않아 데이터로만 안다).
  bridge.senderMark({ verifiedMark: true }) === "partner" && bridge.senderMark({ verifiedMark: false }) === "" &&
  bridge.receiverMark({ extras: JSON.stringify({ receiverVerifiedMark: true }) }) === "partner" &&
  bridge.receiverMark({ extras: { receiverVerifiedMarkType: "CHALLENGER", receiverVerifiedMark: true } }) === "challenger" &&
  bridge.receiverMark({ extras: { receiverVerifiedMark: false } }) === "",
  "후원 카드 역할 판정(배지 모아 챗 extractRoleInfo·인증 마크 타입과 같다)");
check(/if \(win === win\.top\) \{[\s\S]*?aside#aside-chatting, aside#vod-aside[\s\S]*?return;\n  \}/.test(bridgeSource),
  "맨 위 창은 채팅창만 지켜보고 후원 카드에 역할을 남긴다");
check(/win === win\.top/.test(bridgeSource) &&
  /params\.get\("cheeseMultiChat"\) !== "1"/.test(bridgeSource) &&
  /\\\/chat\\\/\?\$\/i\.test\(win\.location\.pathname\)/.test(bridgeSource),
  "멀티뷰 채팅 칸(/live/<id>/chat?cheeseMultiChat=1)에서만 감시한다");

console.log(checks.map((label) => `  PASS ${label}`).join("\n"));
console.log("전부 통과");

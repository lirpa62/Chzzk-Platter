// 멀티뷰 다시보기 배지 채팅 모아보기
// - 익명 구독권 선물은 보낸 사람 프로필이 없어 빠졌다 → 받는 사람 인증 마크(receiverVerifiedMarkType)로 모은다.
// - 채팅창에 지금 보이는 구간만 걸러 그려, 재생 위치를 옮기면 모은 채팅이 모두 사라졌다 → 쌓아 두고 뒤 카드는 흐리게.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const checks = [];
function check(condition, label) {
  assert.ok(condition, label);
  checks.push(label);
}

globalThis.CheeseTransparentNick = { isTransparentCode: () => false };
require("../src/verifiedMark.js");
require("../src/multiviewVodChat.js");
const { normalizeMessage } = globalThis.CheeseMultiviewVodChat;

// 실측 모양(2026-12-21, 이름은 지어낸 값): 익명 선물은 userIdHash anonymous·profile null.
const anonymousGift = {
  messageTypeCode: 12, playerMessageTime: 990720, messageTime: 1790000000000, userIdHash: "anonymous", profile: null,
  content: "",
  extras: JSON.stringify({
    giftId: "g1", receiverUserIdHash: "0123456789abcdef0123456789abcdef", selectionType: "MANUAL", giftTierNo: 1,
    receiverVerifiedMarkType: "PARTNER", receiverVerifiedMark: true, giftType: "SUBSCRIPTION_GIFT_RECEIVER",
    receiverNickname: "가나다", giftTierName: "시험단",
  }),
};
const gift = normalizeMessage(anonymousGift);
check(gift && gift.roles.length === 0 && gift.donation?.kind === "gift", "익명 선물: 보낸 사람 역할은 없다");
check(gift.donation.receiverMark === "partner", "받는 사람 인증 마크(PARTNER)를 읽는다");
const challenger = normalizeMessage({
  ...anonymousGift,
  extras: JSON.stringify({ ...JSON.parse(anonymousGift.extras), receiverVerifiedMarkType: "CHALLENGER" }),
});
check(challenger.donation.receiverMark === "challenger", "챌린저 마크도 읽는다");
const oldData = normalizeMessage({
  ...anonymousGift,
  extras: JSON.stringify({ ...JSON.parse(anonymousGift.extras), receiverVerifiedMarkType: undefined }),
});
check(oldData.donation.receiverMark === "", "예전 데이터(receiverVerifiedMark 참/거짓만)는 마크 종류를 정하지 않는다");

const watch = read("src/multiviewWatch.js");
check(/const vodBadgeChatMark = \(message\) => message\?\.mark \|\| message\?\.donation\?\.receiverMark \|\| "";/.test(watch) &&
  /function isVodBadgeChatEntry\(message\) \{[\s\S]{0,200}Boolean\(vodBadgeChatMark\(message\)\)/.test(watch),
  "모아볼지 정할 때 받는 사람 마크도 본다");
const render = watch.slice(watch.indexOf("function renderVodBadgeChat("), watch.indexOf("function openVodBadgeChatPopover("));
check(/vodBadgeChatStore\.set\(message\.id, message\)/.test(render) &&
  /const entries = \[\.\.\.vodBadgeChatStore\.values\(\)\]/.test(render) &&
  !/const entries = visible\.filter/.test(render),
  "보이는 구간만 거르지 않고 지나간 배지 채팅을 쌓아 둔다");
check(/vodBadgeChatStoreVideo !== String\(snapshotNow\.videoNo/.test(render) &&
  /vodBadgeChatStore\.clear\(\);\s*vodBadgeChatStoreVideo = "";/.test(watch),
  "영상·채널이 바뀌면 쌓은 채팅을 비운다");
check(/message\.at > nowSeconds \+ 1/.test(render) && /classList\.add\("is-vod-ahead"\)/.test(render) &&
  /divider\.className = "mv-badge-chat-now-divider"/.test(render),
  "되감으면 지금 위치보다 뒤 카드는 흐리게 하고 '지금 위치' 줄을 둔다");
check(/\$\{message\.id\}\$\{isAhead\(message\) \? "~" : ""\}/.test(render), "흐림이 바뀌면 다시 그린다");
check(/const hasNewVisibleChat = vodBadgeChatHasBaseline && movedForward && Boolean\(newest\);/.test(render),
  "새로 쌓인 채팅이 있을 때만 알린다(되감아 다시 보여도 알리지 않는다)");
check(/\.mv-badge-chat-list \.is-vod-ahead \{\s*opacity: 0\.38;/.test(read("src/multiview.css")), "흐림 정도는 본 페이지와 같다");

console.log(checks.map((label) => `  PASS ${label}`).join("\n"));
console.log("전부 통과");

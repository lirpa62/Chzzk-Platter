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

globalThis.CheeseTransparentNick = { isTransparentCode: (code) => String(code || "").toUpperCase() === "SS001" };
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
// 예전 데이터(receiverVerifiedMark 참/거짓만)는 확장의 다른 곳처럼 파트너로 본다(2026-12-21 실측: 일반 시청자가 파트너에게
// 준 선물이 빠졌다).
check(oldData.donation.receiverMark === "partner", "예전 데이터(receiverVerifiedMark 참만)는 받는 사람 마크를 파트너로 본다");
const unmarked = normalizeMessage({
  ...anonymousGift,
  extras: JSON.stringify({ ...JSON.parse(anonymousGift.extras), receiverVerifiedMarkType: undefined, receiverVerifiedMark: false }),
});
check(unmarked.donation.receiverMark === "" && unmarked.donation.receiverVerified === false, "받는 사람 마크가 없으면 비운다");

// 세션: 이 영상에서 본 채팅의 역할을 해시로 기억해 선물 받는 사람 역할을 찾는다(실측: 받는 사람은 22초 전에 채팅한 매니저).
async function sessionReceiverRoles() {
  const managerHash = "0123456789abcdef0123456789abcdef";
  const chat = (at, hash, roleCode, text) => ({
    messageTypeCode: 1, playerMessageTime: at, messageTime: 1790000000000 + at, userIdHash: hash, content: text,
    profile: JSON.stringify({ userIdHash: hash, nickname: "가나다", userRoleCode: roleCode }), extras: "{}",
  });
  const giftTo = (at, hash) => ({ ...anonymousGift, playerMessageTime: at,
    extras: JSON.stringify({ ...JSON.parse(anonymousGift.extras), receiverUserIdHash: hash, receiverVerifiedMarkType: undefined }) });
  const pages = [
    [chat(8793000, managerHash, "streaming_chat_manager", "안녕"), chat(8794000, "f".repeat(32), "common_user", "하이")],
    [giftTo(8815114, managerHash), giftTo(8815200, "e".repeat(32))],
  ];
  let call = 0;
  const fetchImpl = async () => {
    const rows = pages[call] || [];
    call += 1;
    return { ok: true, status: 200, json: async () => ({ content: {
      videoChats: rows, nextPlayerMessageTime: rows.length ? Number(rows.at(-1).playerMessageTime) + 1 : null } }) };
  };
  const session = globalThis.CheeseMultiviewVodChat.createSession({ fetchImpl });
  session.start("15203654", 8810);
  for (let i = 0; i < 40 && call < 3; i += 1) await new Promise((resolve) => setTimeout(resolve, 60));
  const gifts = session.visible(8820, 100).filter((message) => message.donation?.kind === "gift");
  session.stop();
  return gifts;
}

// 세션: 받는 사람이 투명 닉네임이면(그 사람이 이 영상에서 친 채팅의 색 코드 SS001) 받는 사람 이름을 '투명 닉네임'으로
// 바꾼다. 선물 뒤에 친 채팅으로 알게 되어도 이미 받은 선물을 바꾸고 receiverRevision 을 늘린다(방장·매니저 채팅과 같다).
async function sessionTransparentReceiver() {
  const ghostHash = "1".repeat(32);
  const laterGhostHash = "2".repeat(32);
  const transparentChat = (at, hash) => ({
    messageTypeCode: 1, playerMessageTime: at, messageTime: 1790000000000 + at, userIdHash: hash, content: "ㅎㅇ",
    profile: JSON.stringify({ userIdHash: hash, nickname: "실제이름", userRoleCode: "common_user",
      streamingProperty: { nicknameColor: { colorCode: "SS001" } } }),
    extras: "{}",
  });
  const giftTo = (at, hash, name) => ({ ...anonymousGift, playerMessageTime: at,
    extras: JSON.stringify({ ...JSON.parse(anonymousGift.extras), receiverUserIdHash: hash, receiverNickname: name }) });
  const pages = [
    [transparentChat(1000, ghostHash), giftTo(2000, ghostHash, "실제이름"), giftTo(3000, laterGhostHash, "나중이름")],
    [transparentChat(4000, laterGhostHash)],
  ];
  let call = 0;
  let afterFirst = null;
  const fetchImpl = async () => {
    const rows = pages[call] || [];
    call += 1;
    return { ok: true, status: 200, json: async () => ({ content: {
      videoChats: rows, nextPlayerMessageTime: rows.length ? Number(rows.at(-1).playerMessageTime) + 1 : null } }) };
  };
  const session = globalThis.CheeseMultiviewVodChat.createSession({
    fetchImpl,
    onChange: (snapshot) => {
      if (call === 1 && afterFirst === null && snapshot.count >= 3) afterFirst = {
        revision: snapshot.receiverRevision,
        later: session.visible(10, 100).find((message) => message.at === 3)?.donation.receiverNickname,
      };
    },
  });
  session.start("15203654", 0);
  for (let i = 0; i < 40 && call < 3; i += 1) await new Promise((resolve) => setTimeout(resolve, 60));
  const gifts = session.visible(10, 100).filter((message) => message.donation?.kind === "gift");
  const snapshot = session.snapshot();
  session.stop();
  return { gifts, afterFirst, revision: snapshot.receiverRevision };
}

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
  /vodBadgeChatStore\.clear\(\);\s*vodBadgeChatRevealed\.clear\(\);\s*vodBadgeChatStoreVideo = "";/.test(watch),
  "영상·채널이 바뀌면 쌓은 채팅을 비운다");
check(/message\.at > nowSeconds \+ 1/.test(render) && /classList\.add\("is-vod-ahead"\)/.test(render) &&
  /divider\.className = "mv-badge-chat-now-divider"/.test(render),
  "되감으면 지금 위치보다 뒤 카드는 흐리게 하고 '지금 위치' 줄을 둔다");
check(/\$\{message\.id\}\$\{isAhead\(message\) \? "~" : ""\}/.test(render), "흐림이 바뀌면 다시 그린다");
check(/const hasNewVisibleChat = vodBadgeChatHasBaseline && movedForward && Boolean\(newest\);/.test(render),
  "새로 쌓인 채팅이 있을 때만 알린다(되감아 다시 보여도 알리지 않는다)");
check(/\.mv-badge-chat-list \.is-vod-ahead \{\s*opacity: 0\.38;/.test(read("src/multiview.css")), "흐림 정도는 본 페이지와 같다");

// 알림 버튼·토스트 이름: 받는 사람 기준(마크·역할)으로만 모은 선물은 받는 사람
{
  const vm = require("node:vm");
  const start = watch.indexOf("    const vodBadgeChatMark = ");
  const end = watch.indexOf("    // 모은 배지 채팅(다시보기).", start);
  const src = start >= 0 && end > start ? watch.slice(start, end) : "";
  check(/const vodBadgeChatActorName = /.test(src), "알림 버튼 이름 함수가 있다");
  const fns = vm.runInNewContext(`const BADGE_CHAT_ROLES = new Set(["streamer","manager","operator","partner"]);
    const vodBadgeChatList = null; const esc = (value) => String(value); ${src};
    ({ actorName: vodBadgeChatActorName, isEntry: isVodBadgeChatEntry, roles: vodBadgeChatRoles,
      spoil: vodBadgeChatSpoilSides, revealed: vodBadgeChatRevealed, spoiler: vodGiftSpoiler })`);
  const actorName = fns.actorName;
  check(actorName({ ...gift, nickname: "익명의 후원자" }) === "가나다", "익명 선물: 알림 버튼에 받는 사람 이름");
  check(actorName({ ...gift, nickname: "라마바", roles: ["manager"] }) === "라마바", "보낸 사람이 매니저면 보낸 사람 이름");
  check(actorName({ ...gift, nickname: "사아자", mark: "challenger" }) === "사아자", "보낸 사람에게 마크가 있으면 보낸 사람 이름");
  // 받는 사람이 매니저(마크 없음)인 익명 선물: 세션이 찾아 둔 receiverRole 로 모으고 받는 사람 이름을 쓴다.
  const managerGift = { ...unmarked, nickname: "익명의 후원자", donation: { ...unmarked.donation, receiverRole: "manager" } };
  check(fns.isEntry(managerGift) && JSON.stringify(fns.roles(managerGift)) === '["manager"]',
    "받는 사람이 매니저인 선물을 매니저로 모은다");
  check(actorName(managerGift) === "가나다", "받는 사람 역할로만 모은 선물: 알림 버튼에 받는 사람 이름");
  check(!fns.isEntry(unmarked), "받는 사람 역할·마크를 모르면 모으지 않는다");
  check(fns.isEntry(oldData) && actorName({ ...oldData, nickname: "익명의 후원자" }) === "가나다",
    "예전 데이터(마크 종류 없음) 파트너에게 간 선물도 모으고 받는 사람 이름을 쓴다");
  const senderPartner = { ...managerGift, nickname: "차카타", mark: "partner", roles: ["partner"] };
  check(JSON.stringify(fns.roles(senderPartner)) === '["partner"]' && actorName(senderPartner) === "차카타",
    "보낸 사람에게 마크가 있으면 받는 사람 역할은 쓰지 않는다");
  // 구독권 선물: 배지 없는 쪽 이름은 가린다(양쪽 방향). 익명·투명 닉네임 보낸 사람, 마크(예전 데이터 포함)·역할 있는 받는 사람은 가리지 않는다.
  const spoil = (message) => JSON.stringify(fns.spoil(message));
  check(oldData.donation.receiverVerified === true && gift.donation.receiverVerified === true, "받는 사람 인증 마크 여부를 읽는다(예전 데이터 포함)");
  check(spoil(managerGift) === "[]", "익명이 매니저에게 준 선물: 가리지 않는다");
  const viewerToManager = { ...managerGift, id: "v1", nickname: "보낸시청자", userHash: "a".repeat(32) };
  check(spoil(viewerToManager) === '["sender"]', "일반 시청자가 매니저에게 준 선물: 보낸 사람을 가린다");
  check(spoil({ ...viewerToManager, transparentNick: true }) === "[]", "투명 닉네임 보낸 사람은 가리지 않는다");
  const plainReceiver = { ...unmarked.donation, receiverVerified: false, receiverMark: "", receiverRole: "" };
  const managerToViewer = { ...unmarked, id: "v2", nickname: "보낸매니저", userHash: "b".repeat(32), roles: ["manager"], donation: plainReceiver };
  check(spoil(managerToViewer) === '["receiver"]', "매니저가 일반 시청자에게 준 선물: 받는 사람을 가린다");
  check(spoil({ ...managerToViewer, donation: { ...plainReceiver, receiverVerified: true } }) === "[]", "받는 사람에게 마크가 있으면 가리지 않는다");
  check(spoil({ ...managerToViewer, donation: { ...plainReceiver, receiverNickname: "" } }) === "[]", "받는 사람이 없는 선물(채널에 무작위)은 가리지 않는다");
  check(spoil({ ...managerToViewer, id: "v3", donation: { ...plainReceiver, receiverNickname: "투명 닉네임", receiverTransparent: true } }) === "[]",
    "받는 사람이 투명 닉네임이면 가리지 않는다");
  fns.revealed.add("v2:receiver");
  check(spoil(managerToViewer) === "[]", "눌러 본 이름은 다시 그려도 가리지 않는다");
  check(/class="mv-badge-chat-spoiler" role="button" tabindex="0"[^>]*data-spoil-id="v1" data-spoil-side="sender"><span class="mv-badge-chat-spoiler-text"><b>x<\/b><\/span>/
    .test(fns.spoiler("<b>x</b>", viewerToManager, "sender")), "가린 이름 모양");
  check(/spoil: vodBadgeChatSpoilSides\(message\),/.test(watch) && !/renderVodChatRow\(message, vodChatTimeMode, vodChatShowTime[^)]*spoil/.test(watch),
    "모아보기 카드만 가린다(채팅 묶음은 그대로)");
  check(/vodBadgeChatList\?\.addEventListener\("click", revealVodGiftName\);/.test(watch) &&
    /vodBadgeChatList\?\.addEventListener\("keydown", revealVodGiftName\);/.test(watch), "누르거나 Enter·Space 로 본다");
  check(/function closeVodBadgeChatPopover\(force = false\) \{[\s\S]{0,500}vodBadgeChatRevealed\.clear\(\);/.test(watch) &&
    /if \(!vodBadgeChatViewing\(\)\) vodBadgeChatRevealed\.clear\(\);/.test(watch) &&
    /vodBadgeChatSignature = "reset";\s*positionVodBadgeChatPopover\(\);/.test(watch),
    "팝업을 닫거나 패널을 접거나 풀면 다시 가리고, 열 때 새로 그린다(멀티뷰 다시보기)");
  check(/nickname: vodBadgeChatActorName\(message\), roles: vodBadgeChatRoles\(message\)/.test(render) &&
    /vodBadgeChatToast\?\.show\(\{ nickname: vodBadgeChatActorName\(newest\)/.test(render), "알림 버튼과 토스트가 같은 이름을 쓴다");
  check(/const actorMark = newest\.mark \|\| \(!vodBadgeChatSenderBadged\(newest\) \? newest\.donation\?\.receiverMark \|\| "" : ""\);/.test(render) &&
    /markVariant: actorMark \}\);/.test(render), "토스트 마크는 이름 주인 것(받는 사람으로 모은 선물만 받는 사람 마크)");
}

// 패널 고정 단추·팝업 자리
check(/function start\(selectedId\) \{\s*stopVodChat\(\);\s*feed\.hidden = false;[\s\S]{0,200}vodBadgeChatDock\?\.refresh\(\);/.test(watch),
  "채팅 묶음이 보이면 패널로 쓸 수 있는지 다시 잰다");
const open = watch.slice(watch.indexOf("function openVodBadgeChatPopover("), watch.indexOf("function openVodBadgeChatPopover(") + 900);
check(/vodBadgeChatDock\?\.refresh\(\);\s*if \(vodBadgeChatDock\?\.isDocked\(\)\)/.test(open), "팝업을 열 때도 다시 잰다");
const position = watch.slice(watch.indexOf("function positionVodBadgeChatPopover("), watch.indexOf("function renderVodBadgeChat("));
check(/const width = Math\.max\(0, Math\.min\(bounds\.width - inset \* 2/.test(position) &&
  /Math\.max\(margin, bounds\.left \+ inset\)/.test(position) &&
  /const bottomLimit = Math\.min\(window\.innerHeight - margin, bounds\.bottom - inset\);/.test(position),
  "팝업은 채팅 칸 안(안쪽 6px)에 너비·왼쪽·아래 끝을 맞춘다");
check(/const height = Math\.min\(vodBadgeChatHeight, maxHeight\);/.test(position) && !/vodBadgeChatHeight = Math\.min\(vodBadgeChatHeight, maxHeight\)/.test(position),
  "칸에 맞춰 띄울 때 저장된 높이는 줄이지 않는다");

(async () => {
  const gifts = await sessionReceiverRoles();
  check(gifts.length === 2, `선물 두 개를 받았다(${gifts.length})`);
  check(gifts[0]?.donation.receiverUserIdHash === "0123456789abcdef0123456789abcdef" &&
    gifts[0]?.donation.receiverRole === "manager", "앞서 채팅한 매니저에게 간 선물: 받는 사람 역할 manager");
  check(gifts[1]?.donation.receiverRole === "", "채팅을 못 본 사람에게 간 선물은 역할을 모른다");
  check(gifts[0]?.userHash === "", "익명 선물의 보낸 사람 해시는 비어 있다");
  const ghost = await sessionTransparentReceiver();
  const [early, late] = ghost.gifts;
  check(early?.donation.receiverTransparent === true && early.donation.receiverNickname === "투명 닉네임",
    "앞서 투명 닉네임으로 채팅한 사람에게 간 선물: 받는 사람 이름을 '투명 닉네임'으로");
  check(ghost.afterFirst?.later === "나중이름" && ghost.afterFirst?.revision === 0,
    "받는 사람 채팅을 아직 못 봤으면 이름을 그대로 둔다");
  check(late?.donation.receiverTransparent === true && late.donation.receiverNickname === "투명 닉네임" && ghost.revision === 1,
    "선물 뒤에 투명 닉네임 채팅을 보면 이미 받은 선물도 바꾸고 다시 그리게 한다");
  check(!JSON.stringify(ghost.gifts).includes("실제이름") && !JSON.stringify(ghost.gifts).includes("나중이름"),
    "바꾼 선물에 실제 이름이 남지 않는다");
  check(/\$\{snapshotNow\.receiverRevision \|\| 0\}/.test(render) && /\$\{snapshot\.receiverRevision \|\| 0\}/.test(watch),
    "받는 사람 이름이 바뀌면 모아보기와 채팅 묶음을 다시 그린다");
  console.log(checks.map((label) => `  PASS ${label}`).join("\n"));
  console.log("전부 통과");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

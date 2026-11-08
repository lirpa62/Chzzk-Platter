"use strict";
const assert = require("assert");
const vm = require("vm");
const { readFileSync } = require("fs");

const source = readFileSync("src/background.js", "utf8");
const names = [
  "extractTimestampDescriptions",
  "findSeparateLineLabels",
  "findBlockHeaders",
  "getTimestampLineKinds",
  "extractTimestampDescriptionsFromLine",
  "trimTimestampPrefixDescription",
  "isTimestampListLine",
  "trimTimestampSegmentDescription",
  "normalizeTimestampDescription",
  "parseTimestamp",
];
const code = names
  .map((name) => {
    const match = source.match(new RegExp(`\\nfunction ${name}\\([\\s\\S]*?\\n\\}\\n`));
    assert.ok(match, name);
    return match[0];
  })
  .join("\n");
const sandbox = {};
const constant = source.match(/\nconst TIMESTAMP_BLOCK_HEADER_MAX_LENGTH = \d+;/)[0];
vm.runInNewContext(`${constant}\n${code}\nthis.extract = extractTimestampDescriptions; this.normalize = normalizeTimestampDescription;`, sandbox);

const parse = (text) =>
  sandbox.extract(text).map((item) => [item.seconds, sandbox.normalize(item.description)]);
const s = (h, m, sec) => h * 3600 + m * 60 + sec;

let passed = 0;
const test = (name, fn) => { fn(); passed += 1; console.log(`  ok - ${name}`); };

test("설명 줄 아래에 시간만 있는 댓글", () => {
  const text = [
    "46지구시작🌏",
    "1:03:39",
    "",
    "첫번째 지옥입장&퇴장",
    "2:52:40~ 3:27:18",
    "",
    "인챈드시작 4:42:40",
    "",
    "가착3 4:45:16",
    "날카로움3 4:46:29",
    "",
    "엔더드래곤 수정 파괴하기",
    "1번수정💎격파",
    "6:58:22",
    "2번수정💎격파",
    "6:58:39",
    "",
    "",
    "다음 하코런 도전자 지명",
    "7:37:49",
  ].join("\n");
  assert.deepEqual(parse(text), [
    [s(1, 3, 39), "46지구시작🌏"],
    [s(2, 52, 40), "첫번째 지옥입장&퇴장"],
    [s(3, 27, 18), "첫번째 지옥입장&퇴장"],
    [s(4, 42, 40), "인챈드시작"],
    [s(4, 45, 16), "가착3"],
    [s(4, 46, 29), "날카로움3"],
    [s(6, 58, 22), "1번수정💎격파"],
    [s(6, 58, 39), "2번수정💎격파"],
    [s(7, 37, 49), "다음 하코런 도전자 지명"],
  ]);
});

test("시간 줄 아래에 설명이 오는 댓글", () => {
  assert.deepEqual(parse("0:10\n오프닝\n\n12:30\n게임 시작"), [
    [10, "오프닝"],
    [750, "게임 시작"],
  ]);
});

test("빈 줄을 사이에 둔 글은 잇지 않는다", () => {
  assert.deepEqual(parse("타임라인\n\n0:10\n\n오프닝"), [[10, ""]]);
});

test("한 줄에 함께 쓴 설명은 그대로", () => {
  assert.deepEqual(parse("타임라인\n02:22 오프닝\n오프닝스킵 05:10\n1:02:03 - 엔딩"), [
    [142, "오프닝"],
    [310, "오프닝스킵"],
    [s(1, 2, 3), "엔딩"],
  ]);
});

test("시간만 나열한 줄과 다른 시간 줄은 설명으로 쓰지 않는다", () => {
  assert.deepEqual(parse("1:00 2:00 3:00\n4:00"), [
    [60, ""], [120, ""], [180, ""], [240, ""],
  ]);
  assert.deepEqual(parse("0:10 오프닝\n0:20"), [[10, "오프닝"], [20, ""]]);
});

test("한 줄짜리 댓글", () => {
  assert.deepEqual(parse("1:03:39"), [[s(1, 3, 39), ""]]);
  assert.deepEqual(parse("여기 너무 웃김\n1:03:39"), [[s(1, 3, 39), "여기 너무 웃김"]]);
});

test("구간은 앞뒤 시간이 같은 설명을 쓴다", () => {
  assert.deepEqual(parse("00:37:17 - 00:45:57 노틸러스"), [[s(0, 37, 17), "노틸러스"], [s(0, 45, 57), "노틸러스"]]);
  assert.deepEqual(parse("노틸러스 1:00~2:00"), [[60, "노틸러스"], [120, "노틸러스"]]);
  assert.deepEqual(parse("1:00 2:00 오프닝"), [[60, ""], [120, "오프닝"]]);
});

test("설명 앞의 목록 기호를 뗀다", () => {
  assert.deepEqual(parse("*관전 경기\n01:32:17 - 01:40:06"), [[s(1, 32, 17), "관전 경기"], [s(1, 40, 6), "관전 경기"]]);
  assert.deepEqual(parse("└ 1:00 엔딩\n※ 2:00 정산"), [[60, "엔딩"], [120, "정산"]]);
});

test("묶음 제목이 여럿이면 가운데점으로 앞에 붙인다", () => {
  const text = [
    "1경기",
    "00:37:17 - 00:45:57 노틸러스",
    "└가나 다라 vs 마바 사아",
    "01:25:14 결과",
    "",
    "",
    "*관전 경기",
    "01:32:17 - 01:40:06",
    "└가나 다라 vs 마바 사아",
    "",
    "2경기",
    "03:26:56 - 03:34:17 룰루",
    "└가나 다라 vs 마바 사아",
    "04:08:46 결과",
  ].join("\n");
  assert.deepEqual(parse(text), [
    [s(0, 37, 17), "1경기 · 노틸러스"],
    [s(0, 45, 57), "1경기 · 노틸러스"],
    [s(1, 25, 14), "1경기 · 결과"],
    [s(1, 32, 17), "관전 경기"],
    [s(1, 40, 6), "관전 경기"],
    [s(3, 26, 56), "2경기 · 룰루"],
    [s(3, 34, 17), "2경기 · 룰루"],
    [s(4, 8, 46), "2경기 · 결과"],
  ]);
});

test("묶음 제목이 하나뿐이거나 길면 붙이지 않는다", () => {
  assert.deepEqual(parse("타임라인\n0:10 오프닝\n1:00 게임"), [[10, "오프닝"], [60, "게임"]]);
  const long = "오늘 방송 정말 재밌었어요 타임라인 정리해 봤습니다";
  assert.deepEqual(parse(`${long}\n0:10 오프닝\n\n${long}\n1:00 게임`), [[10, "오프닝"], [60, "게임"]]);
});

test("묶음 첫 줄 다음이 시간만 있는 줄이면 제목으로 보지 않는다", () => {
  assert.deepEqual(parse("강림시작\n7:15:42\n못깨는줄\n7:15:55\n\n엔딩\n7:22:28\n정산\n7:28:35"), [
    [s(7, 15, 42), "강림시작"],
    [s(7, 15, 55), "못깨는줄"],
    [s(7, 22, 28), "엔딩"],
    [s(7, 28, 35), "정산"],
  ]);
});

test("시간 앞 설명의 짝 있는 괄호는 남긴다", () => {
  const text = "1번째판 1:09:29\n\n5번째판 5:35:08\n\n6번째판(막판) 6:12:41";
  assert.deepEqual(parse(text), [
    [s(1, 9, 29), "1번째판"],
    [s(5, 35, 8), "5번째판"],
    [s(6, 12, 41), "6번째판(막판)"],
  ]);
  assert.deepEqual(parse("[오프닝] 02:22"), [[142, "오프닝"]]);
  assert.deepEqual(parse("오프닝 (02:22)"), [[142, "오프닝"]]);
  assert.deepEqual(parse("02:22 (막판) 시작"), [[142, "(막판) 시작"]]);
});

test("괄호로 감싼 줄 끝의 시간은 앞 설명을 쓴다", () => {
  assert.deepEqual(parse("( 후속 질문: 그래서 이게 왜 위험한거임? 1:28:14)"), [
    [s(1, 28, 14), "후속 질문: 그래서 이게 왜 위험한거임?"],
  ]);
  assert.deepEqual(parse("(질문 1:28:14) 답변"), [[s(1, 28, 14), "답변"]]);
});

console.log(`\n전부 통과(${passed}개)`);

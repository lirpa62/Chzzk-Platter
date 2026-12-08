// 오디오 믹서: 저장값에 eq 가 없거나 길이가 틀려도 EQ 칸은 10칸 숫자(기본 0)로 둔다. 예전에는 빈 칸([])을 그대로 써서
// 믹서를 켜기 전에 패널의 전문가 탭을 열면 EQ 값이 모두 NaN 으로 보였다(헤드리스 실측: state.eq = []).
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const src = fs.readFileSync(path.join(__dirname, "..", "src/audioMixer.js"), "utf8");
const pick = (re, label) => {
  const m = src.match(re);
  assert.ok(m, `${label} 를 찾지 못함`);
  return m[0];
};
const ctx = { normalizeEqBandMode: (m) => (m === "iso" ? "iso" : "chzzk") };
vm.createContext(ctx);
vm.runInContext(`${pick(/function validEqArray\(values\) \{[\s\S]*?\n  \}\n/, "validEqArray")}
${pick(/function eqBucket\(target, mode\) \{[\s\S]*?\n  \}\n/, "eqBucket")}
this.valid = validEqArray; this.bucket = eqBucket;`, ctx);
assert.equal(ctx.valid([]), false);
assert.equal(ctx.valid([0, 0, 0]), false);
assert.equal(ctx.valid(Array(10).fill(1)), true);
assert.equal(ctx.valid([...Array(9).fill(0), "x"]), false);
const target = { eqByMode: { chzzk: [], iso: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1] } };
assert.deepEqual(ctx.bucket(target, "chzzk"), Array(10).fill(0), "빈 칸은 기본값(0)으로 바꾼다");
assert.deepEqual(ctx.bucket(target, "iso"), Array(10).fill(1), "맞는 칸은 그대로");
// 복원: 저장값에 eq 가 없으면 그 칸을 [] 로 채우지 않는다
assert.match(src, /: validEqArray\(saved\.eq\) \? \{ \[savedMode\]: saved\.eq \} : \{\};/);
assert.match(src, /if \(validEqArray\(values\)\) state\.eqByMode\[normalizeEqBandMode\(mode\)\] = values\.map\(Number\);/);
console.log("전부 통과");

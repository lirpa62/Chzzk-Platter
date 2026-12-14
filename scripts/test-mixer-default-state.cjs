// 오디오 믹서: 한 번도 쓰지 않은 채널의 첫 값(DEFAULT_STATE)이 '기본' 프리셋과 같은지 본다.
// ⚠ 예전에는 DEFAULT_STATE 의 음량 균일화(normalizer)만 켜져 있어, 처음 들어간 방이 이름은 '기본'인데 평소보다 크게 들렸다.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const src = fs.readFileSync(path.join(__dirname, "..", "src", "audioMixer.js"), "utf8");
const start = src.indexOf("  const PRESETS = {");
const end = src.indexOf("  // ── 오디오 그래프");
if (start < 0 || end < start) throw new Error("PRESETS·DEFAULT_STATE 자리를 찾지 못했습니다");
const { PRESETS, DEFAULT_STATE } = vm.runInNewContext(`${src.slice(start, end)}; ({ PRESETS, DEFAULT_STATE })`);

let fails = 0;
const ok = (cond, name) => {
  console.log(`${cond ? "PASS" : "FAIL"} ${name}`);
  if (!cond) fails += 1;
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const base = DEFAULT_STATE();
const preset = PRESETS.default;
ok(base.preset === "default", "첫 값의 프리셋 이름은 '기본'");
ok(base.normalizer.enabled === preset.normalizer, `음량 균일화는 '기본'과 같다(${base.normalizer.enabled} / ${preset.normalizer})`);
ok(base.normalizer.target === preset.targetLevel, "음량 균일화 목표값도 '기본'과 같다");
ok(base.gain === preset.gain, "게인은 '기본'과 같다");
ok(same(base.eq, preset.eq), "EQ 는 '기본'과 같다");
ok(same(base.comp, preset.comp), "압축은 '기본'과 같다");
ok(base.limiter.enabled === true && base.limiter.threshold === preset.limiter, "최대 음량 제한은 '기본'과 같다");
ok(DEFAULT_STATE() !== base && DEFAULT_STATE().normalizer !== base.normalizer, "부를 때마다 새 객체");

if (fails) {
  console.log(`${fails} FAIL`);
  process.exit(1);
}
console.log("모두 통과");

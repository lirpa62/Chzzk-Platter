// 읽어 주기 채팅 글자 다듬기(ttsCleanText): 자음 줄임말·웃음·울음·늘인 글자·기호만 있는 채팅.
// chatPollPage.js 의 tts-jamo-start ~ tts-jamo-end 구간을 떼어 vm 으로 돌린다.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const src = fs.readFileSync(path.join(__dirname, "..", "src/chatPollPage.js"), "utf8");
const block = src.slice(src.indexOf("tts-jamo-start"), src.indexOf("// tts-jamo-end"));
const ctx = { TTS_TEXT_MAX: 120 };
vm.runInNewContext(`${block.slice(block.indexOf("\n"))}\nthis.clean = ttsCleanText; this.plain = ttsPlainText; this.beepList = ttsBeepList; this.segments = ttsSegments;`, ctx);

let failed = 0;
const cases = [
  ["ㄹㅇㅋㅋ", "레알크크"],
  ["ㄹㅇㅋㅋ 개웃기네", "레알크크 개웃기네"],
  ["ㅋㅋㅋㅋㅋㅋㅋㅋ 진짜", "크크크크크 진짜"],
  ["ㅋㅎㅋㅎㅋㅎㅋㅎ", "크헤크헤크"],
  ["ㅎㅎ 고마워요", "헤헤 고마워요"],
  ["ㅎㅎㅎㅎㅎㅎㅎ 고마워요", "헤헤헤헤헤 고마워요"],
  ["배고파ㅠㅠㅠㅠㅠㅠㅠ", "배고파 유유유유유"],
  ["ㅜㅜ 아쉽다", "우우 아쉽다"],
  ["캬ㅑㅑㅑ 이거지", "캬아아 이거지"],
  ["아ㅏㅏㅏㅏ 졌다", "아아~ 졌다"],
  ["그렇지ㅣㅣㅣ", "그렇지이~"],
  ["와ㅏㅏㅏ 대박", "와아~ 대박"],
  ["뭐ㅓㅓㅓ", "뭐어어"],
  ["그래ㅔㅔ", "그래에~"],
  ["ㅔㅔ", "네네"],
  ["ㅔ 알겠습니다", "네 알겠습니다"],
  ["ㅖㅖ", "예예"],
  ["알겠어ㅔㅔ", "알겠어 네네"],
  ["ㅇㅇ 맞아요", "응응 맞아요"],
  ["ㅂㄷㅂㄷ", "부들부들"],
  ["ㅁㅇㅁㅇ", "모야모야"],
  ["ㄱㅇㅇ", "귀여워"],
  ["ㄱㅇㅇㅋㅋ", "귀여워크크"],
  ["ㄷㄷㄷ", "덜덜덜"],
  ["ㅎㄷㄷ", "후덜덜"],
  ["ㅅㅂ 뭐야", "시옷 비읍 뭐야"],
  ["ㅅㅂ", "시옷 비읍"],
  ["{:d_53:}", "사랑해~!"],
  ["wwe 보러 가자", "더블유더블유이 보러 가자"],
  ["오늘 ufc 메인 이벤트", "오늘 유에프씨 메인 이벤트"],
  ["Ufc300 봤어?", "유에프씨삼백 봤어?"],
  ["WWE랑 UFC", "더블유더블유이랑 유에프씨"],
  ["awwe some", "awwe some"],
  ["국보급 실력", "국뽀끕 실력"],
  ["비교급이랑 수준급", "비교끕이랑 수준끕"],
  ["이건 A급이고 저건 b급", "이건 에이끕이고 저건 비끕"],
  ["SSS급 플레이", "에스에스에스끕 플레이"],
  ["고급 요리", "고급 요리"],
  ["역대급 경기", "역때끕 경기"],
  ["국가대표급 실력에 연예인급 외모, 프로급 장비", "국가대표끕 실력에 연예인끕 외모, 프로끕 장비"],
  ["{:dunggeureLove:} 고마워", "사랑해~! 고마워"],
  ["{:d_53:}{:d_53:}", "사랑해~!"],
  ["ㅁㄴㅁㄴㅁㄴㅁㄴ", "미음 니은 미음 니은 미음"],
  ["ㅈㄴㅋㅋㅋ", "지읒 니은 크크크"],
  ["오늘 롤 ㄱㄱ", "오늘 롤 고고"],
  ["하하하하하하하하", "하하하하하"],
  ["ㅋㅋㅋㅋㅋㅋㅋㅋ https://example.com/x 들려요?", "크크크크크 링크 들려요?"],
  ["{:d_33:} 안녕", "안녕"],
  ["{:d_54:}", "박수"],
  ["{:d_54:}{:d_54:}{:d_54:} 최고", "박수 최고"],
  ["{:fakestreamerRmflqkrtn:} 잘했다", "박수 잘했다"],
  ["{:fakeClap:}{:fakeClap:}", "박수"],
  ["{:fakeSmile:}", ""],
  ["{:d_108:}", "으흐흐,"],
  ["{:d_109:}{:d_109:}{:d_109:}", "야호"],
  ["{:d_57:} 가보자", "드가자아~! 가보자"],
  ["{:d_56:}", "제바알~!"],
  ["{:d_58:}", "<tear><tear><tear>.."],
  ["{:d_42:}{:d_43:}{:d_59:}", "둠칫둠칫"],
  ["{:d_44:} 웃기다", "<laugh><laugh><laugh>~ 웃기다"],
  ["{:d_109:}{:d_54:}{:d_109:}", "야호 박수 야호"],
  ["<laugh> 안녕 </ko><en>hi", "안녕 hi"],
  ["ㅊㅊㅊ", "축축축"],
  ["ㅊㅋㅊㅋ", "축하축하"],
  ["?", "읭?"],
  ["???", "읭?"],
  ["? ?", "읭?"],
  ["{:d_33:} ??", "읭?"],
  ["뭐라고?", "뭐라고?"],
  ["゜ ・。 ゜ ・・ ゜ ・ 。。 ゜・ 。 。 。 ゜ ・ 。 ❆ ・ 。 ・ ゜ ❅ 。 ❅ ・ 。 ・ 。 ゜ ・ 。゜ ・ 。。・ 。 ❅ ゜ ・ 。 ❅゜ ゜ ・ 。 ゜・", ""],
  ["❤️❤️❤️", "하트"],
  ["사랑해요 ❤️💛💙", "사랑해요 하트"],
  ["♡ 굿밤", "하트 굿밤"],
  ["💔", ""],
  ["GG 수고하셨습니다~", "지지 수고하셨습니다~"],
  ["ありがとう 잘 봤어요", "ありがとう 잘 봤어요"],
  ["今日も楽しかった", "今日も楽しかった"],
  ["谢谢 오늘 재밌었어요", "오늘 재밌었어요"],
  ["谢谢", ""],
  ["2등!!", "이등!!"],
  // 숫자·영문 약자
  ["S&P 500", "에스앤피 오백"],
  ["1.2%", "일점이 퍼센트"],
  ["23.5도", "이십삼점오도"],
  ["8185", "팔천백팔십오"],
  ["2026-05-28", "이천이십육년 오월 이십팔일"],
  ["2026.10.03 방송", "이천이십육년 시월 삼일 방송"],
  ["6월 10일", "유월 십일"],
  ["12:30에 시작", "열두 시 삼십분에 시작"],
  ["9:00", "아홉 시"],
  ["3개 주세요", "세 개 주세요"],
  ["2명 왔어요", "두 명 왔어요"],
  ["20살", "스무 살"],
  ["21마리", "스물한 마리"],
  ["3개월", "삼개월"],
  ["10대", "십대"],
  ["3시즌", "삼시즌"],
  ["10000원", "만원"],
  ["1,500원", "천오백원"],
  ["100000000", "일억"],
  ["110000", "십일만"],
  ["1000", "천"],
  ["0", "영"],
  ["010", "영일영"],
  ["7777777", "칠칠칠칠칠"],
  ["버전 1.2.3", "버전 1.2.3"],
  ["MVP 축하", "엠브이피 축하"],
  ["오늘 LOL 듀오 할 사람? GG", "오늘 롤 듀오 할 사람? 지지"],
  ["OK 알겠어", "오케이 알겠어"],
  ["I love this stream", "I love this stream"],
  ["50% 할인", "오십 퍼센트 할인"],
  ["-70000", "마이너스 칠만"],
  ["+70000", "플러스 칠만"],
  ["오늘 수익 -3.5%", "오늘 수익 마이너스 삼점오 퍼센트"],
  ["3-5명", "삼-다섯 명"],
  // 배는 고유어로(오배 대신 다섯 배), 배달·배송 같은 낱말은 그대로
  ["물에 5배 걸고 취미 -15", "물에 다섯 배 걸고 취미 마이너스 십오"],
  ["2배로 늘었다", "두 배로 늘었다"],
  ["100배", "백배"],
  ["3배송", "삼배송"],
  // 글자·숫자 바로 뒤 + 도 플러스로
  ["레벨+1", "레벨 플러스 일"],
  ["레벨 +1", "레벨 플러스 일"],
  ["1+1 행사", "일 플러스 일 행사"],
  ["level+1", "level plus one"],
  // 영어 낱말 뒤 한 자리 숫자는 영어 낱말로(한국어 '이'는 조사처럼, 한글 '투'는 영어 사이에서 어색하게 들림)
  ["새봄님 path of exile2 언제 해주시나요?", "새봄님 path of exile two 언제 해주시나요?"],
  ["path of exile 2 언제", "path of exile two 언제"],
  ["poe2 해요", "피오이투 해요"],
  ["I have 2 cats", "I have two cats"],
  ["game 3판 했어", "game 세 판 했어"],
  ["it was -5 degrees", "it was minus five degrees"],
  // 영어 문장 안 숫자는 영어로
  ["You can transfer to line number 3.", "You can transfer to line number three."],
  ["I have 2 cats", "I have two cats"],
  ["top 10 games", "top ten games"],
  ["see you at 9:05 tonight", "see you at nine oh five tonight"],
  ["meet at 12:30", "meet at twelve thirty"],
  ["it costs 1,250 dollars", "it costs one thousand two hundred fifty dollars"],
  ["growth was 1.5% this year", "growth was one point five percent this year"],
  ["call 010 now", "call zero one zero now"],
  ["line 3번", "line 삼번"],
  ["오늘 3 games 했어", "오늘 three games 했어"],
  // 이름에 붙은 한 자리 숫자는 영어 이름으로
  ["오메가3 챙겨 먹어요", "오메가쓰리 챙겨 먹어요"],
  ["비타민B2 부족", "비타민비투 부족"],
  ["비타민D 먹어", "비타민D 먹어"],
  ["MP3 파일", "엠피쓰리 파일"],
  ["A4 용지", "에이포 용지"],
  ["PS5 샀다", "피에스파이브 샀다"],
  ["시즌2 언제 나와요", "시즌투 언제 나와요"],
  ["파트 2 기대", "파트 투 기대"],
  ["레벨 3개 올렸다", "레벨 세 개 올렸다"],
  ["S24 샀어", "S이십사 샀어"],
  ["오메가 3.5", "오메가 삼점오"],
  ["I bought a PS5 today", "I bought a 피에스 five today"],
  // 해시태그·슬래시·ㄱ-
  ["#치지직 #방송", "해시태그 치지직 해시태그 방송"],
  ["/제거", "슬래시 제거"],
  ["2026/12/08", "2026년 12월 8일".replace(/\d+/g, (n) => ({ 2026: "이천이십육", 12: "십이", 8: "팔" })[n])],
  ["ㄱ- 진짜", "진짜"],
  ["뭐래 ㄱ-ㄱ", "뭐래 기역 - 기역"],
  ["ㄱㄱ", "고고"],
  // 이모티콘
  ["{:d_75:}", "와~!"],
  ["{:d_76:} 이거지", "캬~! 이거지"],
  ["{:d_84:}", "그저... 빛..!"],
  // 소문자 약자
  ["usb 꽂아", "유에스비 꽂아"],
  ["hdd ssd npu", "에이치디디 에스에스디 엔피유"],
  ["sdd", "sdd"],
  ["t~1 이겼다", "티~원 이겼다"],
  ["t~~1 T~1 T~~1", "티~원 티~원 티~원"],
  ["T~1 화이팅~", "티~원 화이팅~"],
  ["api 키", "에이피아이 키"],
  ["ai 목소리", "에이아이 목소리"],
  ["t1 이겼다", "티원 이겼다"],
  ["drx krx kt", "디알엑스 케이알엑스 케이티"],
  ["lck lpl lec msi", "엘씨케이 엘피엘 엘이씨 엠에스아이"],
  ["오늘 pom 누구야", "오늘 피오엠 누구야"],
  // 약자 묶음
  ["lcs ewc vct hle dk", "엘씨에스 이더블유씨 브이씨티 에이치엘이 디케이"],
  ["mmorpg 추천", "엠엠오알피지 추천"],
  ["오늘 tft 해요", "오늘 티에프티 해요"],
  ["afk 했어 hp 없음", "에이에프케이 했어 에이치피 없음"],
  ["ff14 하자", "에프에프십사 하자"],
  ["d4 시즌", "디포 시즌"],
  ["bj vod asmr", "비제이 브이오디 에이에스엠알"],
  ["Mr. Kim", "Mr. Kim"],
  ["agf 가요", "에이지에프 가요"],
  ["rtx 4090", "알티엑스 사천구십"],
  ["tmi mbti mz", "티엠아이 엠비티아이 엠지"],
  ["jtbc kbs 보자", "제이티비씨 케이비에스 보자"],
  ["pubg 할래 PUBG", "펍지 할래 펍지"],
  ["gg wow", "지지 와우"],
  ["tvN qna", "티비엔 큐앤에이"],
  ["nikke 니케", "니케 니케"],
  ["Gen.G 이겼다 geng", "젠지 이겼다 젠지"],
  ["AYO Ayo ayo", "에이요 에이요 에이요"],
  ["GOAT NICE LOVE COOL FOX BRO", "고트 나이스 러브 쿨 폭스 브로"],
  ["it is cool", "it is cool"],
  // 호날두 외침
  ["SIUUU", "시우우우~!"],
  ["siuuuuuuuuu", "시우우우우우~!"],
  ["ZIUUU HIUUU", "지우우우~! 히우우우~!"],
  ["Siu 님", "Siu 님"],
];
for (const [input, want] of cases) {
  const got = ctx.clean(input);
  const ok = got === want;
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"} ${JSON.stringify(input).slice(0, 40)} → ${JSON.stringify(got)}${ok ? "" : ` (기대 ${JSON.stringify(want)})`}`);
}
// 컴퓨터 목소리는 표현 태그를 빼고 읽는다(태그만 있으면 읽지 않음).
for (const [input, want] of [
  ["<laugh><laugh><laugh>~ 웃기다", "~ 웃기다"],
  ["<tear><tear><tear>..", ""],
  ["드가자아~!", "드가자아~!"],
]) {
  const got = ctx.plain(input);
  const ok = got === want;
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"} 컴퓨터 목소리 ${JSON.stringify(input)} → ${JSON.stringify(got)}${ok ? "" : ` (기대 ${JSON.stringify(want)})`}`);
}
// 괄호 속 말(속마음): <inner> ~ <outer> 로 감싸고, 읽을 차례로 나눈다(삐와 함께).
for (const [input, want, rules = null] of [
  ["(쟤 뭐라는 거니?)", [["쟤 뭐라는 거니?", true]]],
  ["좋아요 (사실 별로) 진짜로", [["좋아요", false], ["사실 별로", true], ["진짜로", false]]],
  ["(하나)(둘)", [["하나 둘", true]]],
  ["(^^) 안녕", [["(^^) 안녕", false]]],
  ["3(5) 개", [["3(5) 개".replace("3(5) 개", ctx.clean("3(5) 개")), false]]],
  ["아 (씨발) 뭐야", [["아", false], ["beep"], ["뭐야", false]], { add: [], off: [] }],
  ["(ㅋㅋ 웃겨)", [["크크 웃겨", true]]],
]) {
  const got = ctx.segments(ctx.clean(input, rules)).map((p) => (p.beep ? ["beep"] : [p.text, p.inner]));
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"} 속마음 ${JSON.stringify(input)} → ${JSON.stringify(got)}${ok ? "" : ` (기대 ${JSON.stringify(want)})`}`);
}
{
  const plain = ctx.plain(ctx.clean("좋아요 (사실 별로)"));
  const ok = plain === "좋아요 사실 별로";
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"} 컴퓨터 목소리는 표시를 빼고 읽는다: ${JSON.stringify(plain)}`);
}
// 긴 채팅을 자를 때 태그가 반쯤 남지 않는다.
const cut = ctx.clean(`${"가나다라".repeat(27)} {:d_44:}`); // 108 + 1 + 22자 → 120자에서 "<lau" 가 걸린다
const cutOk = !/<[a-z]*$/.test(cut);
if (!cutOk) failed += 1;
console.log(`${cutOk ? "PASS" : "FAIL"} 자를 때 태그 조각 없음: …${JSON.stringify(cut.slice(-14))}`);
// 욕설 '삐'(규칙을 주면): 그 자리에 <beep>, 이어진 욕설은 한 번, 뜻이 다른 말·초성은 그대로.
const BEEP = { add: [], off: [] };
for (const [input, want, rules = BEEP] of [
  ["씨발 뭐야", "<beep> 뭐야"],
  ["아 시1발 진짜", "아 <beep> 진짜"],
  ["씨-발 존나 웃기네", "<beep> 웃기네"],
  ["이 병신아", "이 <beep> 아"],
  ["What the FUCKING hell", "What the <beep> hell"],
  ["다시 발표할게요", "다시 발표할게요"],
  ["시발점이 어디야", "시발점이 어디야"],
  ["등신대 나왔다", "등신대 나왔다"],
  ["엄마를 졸라서 샀어", "엄마를 졸라서 샀어"],
  ["ㅅㅂ 뭐야", "시옷 비읍 뭐야"],
  ["씨발", "<beep>"],
  ["존나 맛있다", "존나 맛있다", { add: [], off: ["존나"] }],
  ["이 바보야 존나", "이 <beep> 야 <beep>", { add: ["바보"], off: [] }],
  ["이 바보야", "이 바보야", { add: ["바보"], off: ["바보"] }],
  ["이 바보야", "이 <beep> 야", { add: ["바보"], off: [] }],
  ["씨발 뭐야", "씨발 뭐야", null],
  ["<beep> 직접 친 표시", "직접 친 표시"],
]) {
  const got = ctx.clean(input, rules);
  const ok = got === want;
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"} 삐 ${JSON.stringify(input)}${rules ? "" : "(끔)"} → ${JSON.stringify(got)}${ok ? "" : ` (기대 ${JSON.stringify(want)})`}`);
}
{
  const list = ctx.beepList(" 바보 ,멍청이,바보,, " + "가".repeat(30));
  const ok = JSON.stringify(list) === JSON.stringify(["바보", "멍청이", "가".repeat(20)]);
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"} 낱말 목록 다듬기(쉼표로 나눔, 겹침 빼기, 20자까지): ${JSON.stringify(list)}`);
}
console.log(failed ? `${failed} FAILED` : "ALL PASS");
process.exit(failed ? 1 : 0);

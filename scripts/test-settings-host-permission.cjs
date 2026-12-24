// 설정 화면 위쪽의 '꺼진 사이트 권한' 안내(settingsPermission.js).
// Firefox 는 업데이트로 늘어난 host 권한을 켜지 않아, 꺼진 사이트가 있을 때만 알리고 '허용' 으로 한 번에 묻는다.
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const source = read("src/settingsPermission.js");
const hosts = JSON.parse(read("manifest.json")).host_permissions;

const html = read("settings.html");
assert.match(html, /data-host-permission role="status" hidden>/, "처음에는 숨어 있다");
assert.match(read("src/settingsBoot.js"), /"src\/settingsPermission\.js"/, "설정 화면이 싣는다");

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
async function open({ off = [], grant = () => true, broken = false } = {}) {
  const denied = new Set(off);
  const listeners = {};
  const requests = [];
  const events = { onAdded: { addListener: (fn) => (listeners.added = fn) }, onRemoved: { addListener: (fn) => (listeners.removed = fn) } };
  const text = { textContent: "" };
  const button = { hidden: false, addEventListener: (_, fn) => (button.click = fn) };
  const box = { hidden: true, querySelector: (q) => (q.includes("allow") ? button : text) };
  const ctx = {
    document: { querySelector: () => box },
    chrome: {
      runtime: { getManifest: () => ({ host_permissions: hosts }) },
      permissions: {
        ...events,
        contains: async ({ origins }) => {
          if (broken) throw new Error("확인 실패");
          return origins.every((origin) => !denied.has(origin));
        },
        request: ({ origins }) => {
          requests.push([...origins]);
          if (grant() === null) return Promise.reject(new Error("거절"));
          if (grant()) origins.forEach((origin) => denied.delete(origin));
          return Promise.resolve(grant());
        },
      },
    },
  };
  vm.runInNewContext(source, ctx);
  await settle();
  return { box, text, button, denied, listeners, requests };
}

(async () => {
  let ui = await open();
  assert.equal(ui.box.hidden, true, "모두 켜져 있으면 보이지 않는다");
  ui = await open({ broken: true });
  assert.equal(ui.box.hidden, true, "확인하지 못하면 알리지 않는다");

  ui = await open({ off: ["https://game.naver.com/*"] });
  assert.equal(ui.box.hidden, false);
  assert.match(ui.text.textContent, /1개가 꺼져/);
  assert.match(ui.text.textContent, /수신함·통나무파워$/, "동작하지 않는 곳을 적는다");
  ui.button.click();
  assert.deepEqual(ui.requests, [["https://game.naver.com/*"]], "누른 자리에서 바로(기다림 없이) 꺼진 것만 묻는다");
  await settle();
  assert.match(ui.text.textContent, /모두 허용했습니다.*새로고침/);
  assert.equal(ui.button.hidden, true);

  ui = await open({ off: hosts });
  assert.ok(ui.text.textContent.includes(`${hosts.length}개`));
  for (const label of ["치지직 화면", "방송·댓글 정보", "수신함·통나무파워", "스튜디오", "클립", "네이버 카페"]) {
    assert.equal(ui.text.textContent.split(label).length, 2, `'${label}' 은 한 번만`);
  }
  // 매니페스트에 사이트를 더하면 이 안내의 이름도 정한다.
  for (const host of hosts) {
    const one = await open({ off: [host] });
    assert.doesNotMatch(one.text.textContent, /: $/, `${host} 의 이름이 있다`);
  }

  for (const answer of [false, null]) {
    ui = await open({ off: ["https://game.naver.com/*"], grant: () => answer });
    ui.button.click();
    await settle();
    assert.ok(!ui.box.hidden && !ui.button.hidden && /꺼져/.test(ui.text.textContent), "거절하면 안내를 그대로 둔다");
  }

  ui = await open();
  ui.denied.add("https://game.naver.com/*");
  ui.listeners.removed();
  await settle();
  assert.equal(ui.box.hidden, false, "설정을 연 채로 권한을 끄면 알린다");
  ui.denied.clear();
  ui.listeners.added();
  await settle();
  assert.equal(ui.box.hidden, true, "브라우저에서 직접 켜면 사라진다");
  console.log("전부 통과");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

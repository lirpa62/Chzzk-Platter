#!/usr/bin/env node
"use strict";

const assert = require("node:assert/strict");
require("../src/verifiedMark.js");
require("../src/chatRecapStore.js");

const api = globalThis.CheeseChatRecapStore;
const values = Object.create(null);
const storage = {
  async get(keys) {
    const list =
      keys == null ? Object.keys(values) : Array.isArray(keys) ? keys : [keys];
    return Object.fromEntries(
      list
        .filter((key) => key in values)
        .map((key) => [key, structuredClone(values[key])]),
    );
  },
  async set(next) {
    Object.assign(values, structuredClone(next));
  },
  async remove(keys) {
    for (const key of Array.isArray(keys) ? keys : [keys]) delete values[key];
  },
};

const baseKey = `chatRecap:${"a".repeat(32)}:${"b".repeat(32)}:2026-08`;

async function appendRows(rows) {
  const state = await api.readForMerge(storage, baseKey, rows);
  state.items.push(...rows);
  await api.writeMerged(storage, state, state.items);
}

(async () => {
  // 기존 v1 단일 청크를 그대로 읽고, 처음 초과할 때만 v2 파트로 확장한다.
  values[baseKey] = {
    v: 1,
    at: 1,
    items: Array.from({ length: 5000 }, (_, index) => ({
      t: index + 1,
      m: `m${index + 1}`,
    })),
  };
  await appendRows([{ t: 5001, m: "m5001" }]);
  assert.equal(values[baseKey].v, 2);
  assert.equal(values[baseKey].parts, 1);
  assert.equal((await api.loadMonth(storage, baseKey)).length, 5001);

  // 여러 번 추가해도 파트 순서와 전체 건수를 유지한다.
  for (let batch = 0; batch < 7; batch += 1) {
    const start = 5002 + batch * 1000;
    await appendRows(
      Array.from({ length: 1000 }, (_, index) => ({
        t: start + index,
        m: `m${start + index}`,
      })),
    );
  }
  let rows = await api.loadMonth(storage, baseKey);
  assert.equal(rows.length, 12001);
  assert.equal(rows[0].t, 1);
  assert.equal(rows.at(-1).t, 12001);

  // 오래된 다시보기 보강은 모든 파트를 읽어 중복 행을 갱신한다.
  const historical = [{ t: 500, m: "m500", v: 7 }];
  const state = await api.readForMerge(storage, baseKey, historical);
  assert.equal(state.full, true);
  const target = state.items.find((row) => row.t === 500 && row.m === "m500");
  target.v = 7;
  await api.writeMerged(storage, state, state.items);
  rows = await api.loadMonth(storage, baseKey);
  assert.equal(rows.length, 12001);
  assert.equal(rows.find((row) => row.t === 500)?.v, 7);

  // 보관 기간 정리에 쓰는 키 파서가 파트에서도 원래 월을 복원한다.
  assert.deepEqual(api.parseKey(`${baseKey}:part:2`), {
    accountId: "a".repeat(32),
    channelId: "b".repeat(32),
    month: "2026-08",
    part: 2,
  });

  // 대량 가져오기에서도 입력 시각 탐색이 호출 스택 크기에 의존하지 않는다.
  const largeIncoming = Array.from({ length: 100_000 }, (_, index) => ({
    t: 20_000 + index,
    m: `large${index}`,
  }));
  const largeState = await api.readForMerge(storage, baseKey, largeIncoming);
  assert.equal(largeState.full, false);

  // 예전 다시보기 행은 재수집할 때 절대 시각이 조금 달라져도 영상·재생 위치·
  // 본문이 같으면 한 행으로 정리한다.
  const legacyVod = api.compactVodRows([
    { t: 1000, m: "같은 채팅", n: "123", v: 17 },
    { t: 1900, m: "같은 채팅", n: "123", v: 17 },
    { t: 2400, m: "같은 채팅", n: "123", v: 17, i: "id:one" },
  ]);
  assert.equal(legacyVod.changed, true);
  assert.equal(legacyVod.items.length, 1);
  assert.equal(legacyVod.items[0].i, "id:one");

  // 서버 메시지 ID가 서로 다르면 같은 초에 같은 문구를 보냈어도 보존한다.
  const distinctVod = api.compactVodRows([
    { t: 3000, m: "반복", n: "123", v: 20, i: "id:a" },
    { t: 3100, m: "반복", n: "123", v: 20, i: "id:b" },
  ]);
  assert.equal(distinctVod.changed, false);
  assert.equal(distinctVod.items.length, 2);

  // 라이브에서 한 번 저장한 채팅은 같은 문구가 5초 안에 여러 번 보여도 가장
  // 가까운 다시보기 후보 하나에만 연결한다.
  const oneLiveMatch = api.matchUnlinkedLiveRows(
    [{ t: 10_000, m: "같은 채팅" }],
    [
      { t: 9_000, m: "같은 채팅" },
      { t: 10_000, m: "같은 채팅" },
      { t: 11_000, m: "같은 채팅" },
    ],
  );
  assert.deepEqual([...oneLiveMatch], [1]);

  // 계정 해시로 확정된 후보는 조금 더 멀어도 먼저 라이브 행을 소비한다. 같은
  // 문구를 쓴 주변 이용자의 채팅이 로컬 보조 판정으로 추가되는 것을 막는다.
  const preferredLiveMatch = api.matchUnlinkedLiveRows(
    [{ t: 20_000, m: "ㅋㅋㅋ" }],
    [
      { t: 20_000, m: "ㅋㅋㅋ" },
      { t: 20_700, m: "ㅋㅋㅋ", preferred: true },
    ],
  );
  assert.deepEqual([...preferredLiveMatch], [1]);

  // 실제로 두 번 친 동일 문구는 라이브 기록 수만큼 보존한다. 이미 다시보기와
  // 연결된 행과 결제 내역 정본은 보조 판정에 다시 쓰지 않는다.
  const repeatedLiveMatch = api.matchUnlinkedLiveRows(
    [
      { t: 30_000, m: "반복" },
      { t: 31_000, m: "반복" },
      { t: 31_500, m: "반복", n: "123", v: 10 },
      { t: 32_000, m: "반복", d: { src: "history" } },
    ],
    [
      { t: 29_000, m: "반복" },
      { t: 30_000, m: "반복", preferred: true },
      { t: 31_000, m: "반복" },
    ],
  );
  assert.deepEqual([...repeatedLiveMatch].sort((a, b) => a - b), [1, 2]);

  // 완료된 영상을 다시 읽을 때 서버 ID가 달라져도 같은 위치의 행은 일대일로
  // 교체한다. 과거 재수집으로 불어난 행은 줄이되 실제 연속 입력 두 건은 보존한다.
  const reconciledVod = api.reconcileCompleteVodRows(
    [
      { t: 3000, m: "반복", n: "123", v: 20, i: "id:old-a" },
      { t: 3100, m: "반복", n: "123", v: 20, i: "id:old-b" },
      { t: 3200, m: "반복", n: "123", v: 20, i: "id:stale-a" },
      { t: 3300, m: "반복", n: "123", v: 20, i: "id:stale-b" },
      { t: 4000, m: "다른 영상", n: "456", v: 20, i: "id:other" },
    ],
    [
      { t: 3050, m: "반복", n: "123", v: 20, i: "id:new-a" },
      { t: 3150, m: "반복", n: "123", v: 20, i: "id:new-b" },
    ],
    "123",
  );
  assert.equal(reconciledVod.items.length, 3);
  assert.equal(
    reconciledVod.items.filter((row) => row.n === "123").length,
    2,
  );
  assert.deepEqual(
    reconciledVod.items
      .filter((row) => row.n === "123")
      .map((row) => row.i),
    ["id:new-a", "id:new-b"],
  );
  assert.equal(reconciledVod.added, 0);

  const repeatedReconcile = api.reconcileCompleteVodRows(
    reconciledVod.items,
    [
      { t: 3050, m: "반복", n: "123", v: 20, i: "id:new-a" },
      { t: 3150, m: "반복", n: "123", v: 20, i: "id:new-b" },
    ],
    "123",
  );
  assert.equal(repeatedReconcile.items.length, 3);
  assert.equal(repeatedReconcile.added, 0);

  // 다시보기와 연결된 결제 내역이 새 응답에서 빠지더라도 내역은 지우지 않고
  // 영상 연결만 해제한다.
  const preservedDonation = api.reconcileCompleteVodRows(
    [
      {
        t: 5000,
        m: "후원",
        n: "123",
        v: 30,
        i: "id:donation",
        d: { kind: "DONATION", src: "history", amount: 1000 },
      },
    ],
    [],
    "123",
  );
  assert.equal(preservedDonation.items.length, 1);
  assert.equal(preservedDonation.items[0].n, undefined);
  assert.equal(preservedDonation.items[0].d.amount, 1000);

  // 방장·매니저의 제목 변경 명령은 같은 제목의 성공 안내까지 확인된 경우만
  // 저장한다. API 페이지가 역순으로 들어와도 재생 위치순으로 판정해야 한다.
  const titleTracker = api.createVodTitleChangeTracker();
  titleTracker.add({
    content: "방송 제목이 변경되었습니다: [배그] 오늘도 치킨",
    playerMessageTime: 105_000,
    messageTime: 1_105_000,
  });
  titleTracker.add({
    content: "!방제변경 [배그]  오늘도 치킨",
    playerMessageTime: 100_000,
    messageTime: 1_100_000,
    profile: JSON.stringify({ userRoleCode: "streaming_channel_manager" }),
  });
  titleTracker.add({
    content: "!제목변경 실패할 제목",
    playerMessageTime: 200_000,
    messageTime: 1_200_000,
    profile: { userRoleCode: "streamer" },
  });
  titleTracker.add({
    content: "방송 제목이 변경되었습니다: 실패할 제목",
    playerMessageTime: 261_001,
    messageTime: 1_261_001,
  });
  titleTracker.add({
    content: "!방송제목변경 일반 시청자 제목",
    playerMessageTime: 300_000,
    messageTime: 1_300_000,
    profile: { userRoleCode: "common_user" },
  });
  titleTracker.add({
    content: "방송 제목이 변경되었습니다: 일반 시청자 제목",
    playerMessageTime: 301_000,
    messageTime: 1_301_000,
  });
  titleTracker.add({
    content: "방송 제목이 변경되었습니다: 같은 시각 제목",
    playerMessageTime: 400_000,
  });
  titleTracker.add({
    content: "!방재변경 같은 시각 제목",
    playerMessageTime: 400_000,
    profile: { userRoleCode: "streamer" },
  });
  assert.deepEqual(titleTracker.finish(), [
    { v: 105, t: 1_105_000, title: "[배그] 오늘도 치킨" },
    { v: 400, t: 0, title: "같은 시각 제목" },
  ]);

  await api.saveVodTitleChanges(storage, "123", titleTracker.finish());
  assert.deepEqual(await api.loadVodTitleChanges(storage, "123"), {
    complete: true,
    items: [
      { v: 105, t: 1_105_000, title: "[배그] 오늘도 치킨" },
      { v: 400, t: 0, title: "같은 시각 제목" },
    ],
  });

  // ── 라이브 수집 행 ↔ 다시보기 가져오기 행 합치기 ────────────────────────
  // 후원·구독은 종류·금액·티어까지 맞아야 같은 행으로 보므로 시각이 크게 어긋나도
  // 합친다. 일반 채팅은 같은 문구가 흔해 기존 5초 창을 유지한다.
  const donKey = (value) =>
    !value || typeof value !== "object"
      ? ""
      : [
          value.kind,
          value.type,
          Number(value.amount) || 0,
          Number(value.month) || 0,
          Number(value.tier) || 0,
        ].join(":");
  const DONATION = {
    kind: "DONATION",
    type: "CHAT",
    amount: 1000,
    src: "chat",
  };

  // 결제 내역(src:"history")으로 시각이 정정되면 라이브 줄과 다시보기 줄이 합쳐진다.
  // ⚠ 합치는 창 자체는 5초 그대로다. 시각을 맞추는 일은 결제 내역 API 가 한다
  //   (purchaseDate 는 초가 절삭돼 채팅 시각과 수십 초까지 벌어진다).
  assert.equal(
    api.reconcileCompleteVodRows(
      [{ t: 10_000, m: "감사합니다", d: { ...DONATION, src: "history" } }],
      [
        {
          t: 10_000,
          m: "감사합니다",
          v: 30,
          n: "777",
          d: { ...DONATION, src: "history" },
        },
      ],
      "777",
      donKey,
    ).items.length,
    1,
  );

  // 시각이 정정되지 않은 채 크게 어긋나면 합치지 않는다(남의 후원과 엮이면 안 된다).
  assert.equal(
    api.reconcileCompleteVodRows(
      [{ t: 10_000, m: "감사합니다", d: { ...DONATION } }],
      [{ t: 60_000, m: "감사합니다", v: 30, n: "777", d: { ...DONATION } }],
      "777",
      donKey,
    ).items.length,
    2,
  );

  // 같은 조건의 일반 채팅은 합치지 않는다(남의 채팅과 엮이면 안 된다).
  assert.equal(
    api.reconcileCompleteVodRows(
      [{ t: 10_000, m: "ㅋㅋ" }],
      [{ t: 16_000, m: "ㅋㅋ", v: 30, n: "777" }],
      "777",
      donKey,
    ).items.length,
    2,
  );

  // 같은 금액 후원 2건은 각각 짝지어 2행으로 남는다(한 줄로 뭉치지 않는다).
  assert.equal(
    api.reconcileCompleteVodRows(
      [
        { t: 10_000, m: "감사", d: { ...DONATION } },
        { t: 40_000, m: "감사", d: { ...DONATION } },
      ],
      [
        { t: 10_200, m: "감사", v: 10, n: "777", d: { ...DONATION } },
        { t: 40_200, m: "감사", v: 40, n: "777", d: { ...DONATION } },
      ],
      "777",
      donKey,
    ).items.length,
    2,
  );

  // 이미 가져온 다시보기를 여러 번 다시 모아도 행이 늘지 않는다.
  let repeated = [{ t: 1000, m: "안녕", v: 10, n: "777", i: "id:1" }];
  for (let round = 0; round < 5; round += 1) {
    repeated = api.reconcileCompleteVodRows(
      repeated,
      [{ t: 1000, m: "안녕", v: 10, n: "777", i: "id:1" }],
      "777",
      donKey,
    ).items;
  }
  assert.equal(repeated.length, 1);

  // 재수집에서 후원 정보가 붙으면 새 행이 아니라 기존 행이 채워진다.
  const enriched = api.reconcileCompleteVodRows(
    [{ t: 2000, m: "감사합니다", v: 20, n: "777", i: "id:2" }],
    [
      {
        t: 2000,
        m: "감사합니다",
        v: 20,
        n: "777",
        i: "id:2",
        d: { ...DONATION },
      },
    ],
    "777",
    donKey,
  );
  assert.equal(enriched.items.length, 1);
  assert.equal(enriched.added, 0);
  assert.ok(enriched.items[0].d);

  // ── :part:N 분할 저장에서 기록이 사라지지 않는지 ─────────────────────────
  // 한 달에 5,000건이 넘으면 오래된 쪽이 :part:N 으로 밀린다. 그 과정에서
  // 유실·중복이 생기면 '라이브에서 본 채팅 수'와 리캡 집계가 어긋난다.
  {
    const splitKey = `chatRecap:${"a".repeat(32)}:${"b".repeat(32)}:2026-09`;
    const chunk = 100; // 분할을 강제하기 위한 작은 값
    const splitValues = Object.create(null);
    const splitStorage = {
      async get(keys) {
        if (keys == null) return structuredClone(splitValues);
        const list = Array.isArray(keys) ? keys : [keys];
        return Object.fromEntries(
          list
            .filter((key) => key in splitValues)
            .map((key) => [key, structuredClone(splitValues[key])]),
        );
      },
      async set(object) {
        Object.assign(splitValues, structuredClone(object));
      },
      async remove(keys) {
        for (const key of Array.isArray(keys) ? keys : [keys]) {
          delete splitValues[key];
        }
      },
    };
    const addRows = async (rows) => {
      const state = await api.readForMerge(splitStorage, splitKey, rows);
      const seen = new Map(state.items.map((it) => [`${it.t}|${it.m}`, it]));
      for (const row of rows) seen.set(`${row.t}|${row.m}`, row);
      await api.writeMerged(splitStorage, state, [...seen.values()], chunk);
    };

    // 1,000건을 10건씩 나눠 넣는다(라이브 수집과 같은 모양).
    for (let batch = 0; batch < 100; batch += 1) {
      await addRows(
        Array.from({ length: 10 }, (_, offset) => {
          const index = batch * 10 + offset;
          return { t: 1_000_000 + index * 1000, m: `m${index}` };
        }),
      );
    }
    let loaded = await api.loadMonth(splitStorage, splitKey);
    assert.equal(loaded.length, 1000);
    assert.equal(new Set(loaded.map((it) => it.m)).size, 1000);
    assert.ok(splitValues[splitKey].parts > 0);

    // 이미 쪼개진 뒤 '오래된' 기록이 들어와도(다시보기 가져오기) 기존 것이 남는다.
    await addRows([{ t: 1_000_500, m: "old-insert" }]);
    loaded = await api.loadMonth(splitStorage, splitKey);
    assert.equal(loaded.length, 1001);
    const afterInsert = new Set(loaded.map((it) => it.m));
    for (let index = 0; index < 1000; index += 1) {
      assert.ok(afterInsert.has(`m${index}`), `m${index} 유실`);
    }

    // 최신 기록만 추가하는 경로(보관 파트를 읽지 않음)에서도 파트가 깨지지 않는다.
    await addRows([{ t: 9_000_000, m: "newest" }]);
    loaded = await api.loadMonth(splitStorage, splitKey);
    assert.equal(loaded.length, 1002);
    const afterNewest = new Set(loaded.map((it) => it.m));
    for (let index = 0; index < 1000; index += 1) {
      assert.ok(afterNewest.has(`m${index}`), `m${index} 유실(최신 추가)`);
    }

    // parts 값과 실제 파트 키 수가 같아야 한다(어긋나면 뒤쪽 파트가 안 읽힌다).
    const partKeyCount = Object.keys(splitValues).filter((key) =>
      key.startsWith(`${splitKey}:part:`),
    ).length;
    assert.equal(splitValues[splitKey].parts, partKeyCount);
    let total = splitValues[splitKey].items.length;
    for (let index = 1; index <= partKeyCount; index += 1) {
      total += splitValues[`${splitKey}:part:${index}`].items.length;
    }
    assert.equal(total, 1002);

    // 시간순 정렬이 유지된다.
    for (let index = 1; index < loaded.length; index += 1) {
      assert.ok(Number(loaded[index - 1].t) <= Number(loaded[index].t));
    }
  }

  // 방장·매니저 채팅: 매니저가 아닌 파트너·챌린저 마크 시청자 채팅도 모으고, 닉네임 오른쪽에 달 마크 종류를 담는다.
  {
    const tracker = api.createVodRoleChatTracker({ bots: [] });
    const chat = (name, profile, ms) => ({ content: `${name} 채팅`, playerMessageTime: ms, profile: JSON.stringify({ nickname: name, ...profile }) });
    tracker.add(chat("가짜파트너", { userRoleCode: "common_user", verifiedMarkType: "PARTNER" }, 1000));
    tracker.add(chat("가짜챌린저", { userRoleCode: "common_user", verifiedMarkType: "CHALLENGER" }, 2000));
    tracker.add(chat("가짜매니저", { userRoleCode: "streaming_channel_manager", verifiedMarkType: "PARTNER" }, 3000));
    tracker.add(chat("가짜시청자", { userRoleCode: "common_user" }, 4000));
    const rows = tracker.finish();
    assert.deepEqual(rows.map((row) => [row.nickname, row.kind, row.mark]), [
      ["가짜파트너", "partner", "partner"],
      ["가짜챌린저", "challenger", "challenger"],
      ["가짜매니저", "manager", "partner"],
    ]);
    // 저장은 판 3. 그 전(판 1·2) 기록은 다 모은 것으로 보지 않는다(다시 모은다).
    await api.saveVodRoleChats(storage, "777", rows);
    const saved = await api.loadVodRoleChats(storage, "777");
    assert.equal(saved.complete, true);
    assert.equal(saved.items[1].mark, "challenger");
    values["cheeseVodRoleChat:778"] = { v: 1, complete: true, items: [{ vMs: 1, kind: "partner", nickname: "옛파트너", text: "옛 채팅" }] };
    const old = await api.loadVodRoleChats(storage, "778");
    assert.equal(old.complete, false);
    assert.equal(old.items[0].mark, "partner");
    values["cheeseVodRoleChat:779"] = { v: 2, complete: true, items: [{ vMs: 1, kind: "manager", nickname: "옛매니저", text: "옛 채팅" }] };
    assert.equal((await api.loadVodRoleChats(storage, "779")).complete, false);
  }

  // 방장·매니저 채팅의 후원·구독·구독권 선물, 투명 닉네임, 구독 배지.
  {
    const tracker = api.createVodRoleChatTracker({ bots: [] });
    const SUB = "https://nng-phinf.pstatic.net/fake/sub-badge.png";
    const msg = ({ ms, name, hash, role = "common_user", mark, color, sub, type, extras, text = "" }) => ({
      content: text,
      playerMessageTime: ms,
      messageTypeCode: type || 1,
      userIdHash: hash,
      extras: extras ? JSON.stringify(extras) : undefined,
      profile: name === null ? null : JSON.stringify({
        nickname: name,
        userIdHash: hash,
        userRoleCode: role,
        ...(mark ? { verifiedMarkType: mark } : {}),
        streamingProperty: {
          ...(color ? { nicknameColor: { colorCode: color } } : {}),
          ...(sub ? { subscription: { accumulativeMonth: 3, tier: 1, badge: { imageUrl: sub } } } : {}),
        },
      }),
    });
    const MGR = "streaming_channel_manager";
    // 받는 사람이 아직 채팅하기 전의 익명 선물 → 역할을 모르므로 빠진다(지난 채팅으로만 찾는다).
    tracker.add(msg({ ms: 500, name: null, hash: "anonymous", type: 12,
      extras: { isAnonymous: true, receiverUserIdHash: "h-mgr", receiverNickname: "가짜매니저", quantity: 2 } }));
    tracker.add(msg({ ms: 1000, name: "가짜매니저", hash: "h-mgr", role: MGR, sub: SUB, text: "공지입니다" }));
    // 매니저 후원(글 있음).
    tracker.add(msg({ ms: 2000, name: "가짜매니저", hash: "h-mgr", role: MGR, type: 10, text: "화이팅",
      extras: { payAmount: 10000, donationType: "CHAT" } }));
    // 파트너 구독(글 없음).
    tracker.add(msg({ ms: 3000, name: "가짜파트너", hash: "h-ptn", mark: "PARTNER", type: 11,
      extras: { month: 3, tierNo: 1, tierName: "가짜티어" } }));
    // 익명 시청자 → 매니저 선물(받는 사람 역할로 넣는다).
    tracker.add(msg({ ms: 4000, name: null, hash: "anonymous", type: 12,
      extras: { isAnonymous: true, receiverUserIdHash: "h-mgr", receiverNickname: "가짜매니저", quantity: 5, giftTierNo: 1 } }));
    // 일반 시청자 → 일반 시청자 선물 → 빠진다.
    tracker.add(msg({ ms: 4500, name: "가짜시청자1", hash: "h-v1", type: 12,
      extras: { receiverUserIdHash: "h-v2", receiverNickname: "가짜시청자2", quantity: 1 } }));
    // 일반 시청자 → 인증 마크 있는 사람(예전 데이터: 참/거짓만) → 넣는다.
    tracker.add(msg({ ms: 5000, name: "가짜시청자1", hash: "h-v1", type: 12,
      extras: { receiverUserIdHash: "h-ptn2", receiverNickname: "가짜파트너2", receiverVerifiedMark: true, quantity: 1 } }));
    // 매니저 → 나중에 투명 닉네임으로 채팅하는 인증 마크 시청자 → 받는 사람 이름을 지운다.
    tracker.add(msg({ ms: 6000, name: "가짜매니저", hash: "h-mgr", role: MGR, type: 12,
      extras: { receiverUserIdHash: "h-tn", receiverNickname: "숨은실명", receiverVerifiedMark: true, quantity: 1 } }));
    // 매니저 → 끝까지 채팅이 없는 인증 마크 시청자 → 투명인지 몰라 이름을 그대로 둔다.
    tracker.add(msg({ ms: 6500, name: "가짜매니저", hash: "h-mgr", role: MGR, type: 12,
      extras: { receiverUserIdHash: "h-quiet", receiverNickname: "조용한파트너", receiverVerifiedMarkType: "PARTNER", quantity: 1 } }));
    // 매니저 → 역할·마크 없는 일반 시청자 → 받는 사람 이름을 담지 않는다('시청자').
    tracker.add(msg({ ms: 6700, name: "가짜매니저", hash: "h-mgr", role: MGR, type: 12,
      extras: { receiverUserIdHash: "h-v3", receiverNickname: "가짜시청자3", quantity: 1 } }));
    tracker.add(msg({ ms: 7000, name: "숨은실명", hash: "h-tn", color: "SS001", text: "감사합니다" }));
    // 투명 닉네임 매니저의 채팅 → 이름을 담지 않는다.
    tracker.add(msg({ ms: 8000, name: "숨은매니저실명", hash: "h-tmgr", role: MGR, color: "SS001", text: "공지 확인" }));
    const rows = tracker.finish();
    assert.deepEqual(rows.map((row) => row.vMs), [1000, 2000, 3000, 4000, 5000, 6000, 6500, 6700, 8000]);
    assert.equal(rows[0].subBadge, SUB);
    assert.equal(rows[0].sp, undefined);
    assert.deepEqual(rows[1].sp, { t: "donation", type: "CHAT", amount: 10000 });
    assert.equal(rows[1].text, "화이팅");
    assert.equal(rows[2].sp.t, "subscription");
    assert.equal(rows[2].sp.month, 3);
    assert.equal(rows[2].text, "");
    assert.equal(rows[3].kind, "viewer");
    assert.equal(rows[3].nickname, "익명의 후원자");
    assert.equal(rows[3].hidden, false);
    assert.equal(rows[3].sp.toHidden, false);
    // 일반 시청자가 보낸 선물: 보낸 사람 이름을 담지 않는다.
    assert.equal(rows[4].kind, "viewer");
    assert.equal(rows[4].hidden, true);
    assert.equal(rows[4].nickname, "");
    assert.equal(rows[3].sp.to, "가짜매니저");
    assert.equal(rows[3].sp.toRole, "manager");
    assert.equal(rows[3].sp.quantity, 5);
    assert.equal(rows[4].sp.toVerified, true);
    assert.equal(rows[5].sp.to, "");
    assert.equal(rows[5].sp.toTnick, true);
    assert.equal(rows[6].sp.to, "조용한파트너");
    assert.equal(rows[6].sp.toTnick, false);
    assert.equal(rows[7].sp.to, "");
    assert.equal(rows[7].sp.toHidden, true);
    assert.equal(rows[8].tnick, true);
    assert.equal(rows[8].nickname, "");
    // 받는 사람 해시는 결과에 남기지 않는다.
    assert.ok(rows.every((row) => !("toHash" in (row.sp || {}))));
    assert.ok(!JSON.stringify(rows).includes("숨은"));
    assert.ok(!JSON.stringify(rows).includes("가짜시청자"));
    await api.saveVodRoleChats(storage, "780", rows);
    const back = await api.loadVodRoleChats(storage, "780");
    assert.equal(back.complete, true);
    assert.equal(back.items.length, rows.length);
    assert.deepEqual(back.items[3].sp, rows[3].sp);
    assert.equal(back.items[0].subBadge, SUB);
    assert.equal(back.items[8].tnick, true);
    assert.equal(back.items[4].hidden, true);
    assert.equal(back.items[7].sp.toHidden, true);
    assert.ok(!JSON.stringify(values["cheeseVodRoleChat:780"]).includes("숨은"));
    // 저장값을 손으로 고쳐도 투명 줄의 이름·위험한 배지 주소는 버린다.
    values["cheeseVodRoleChat:781"] = { v: 3, complete: true, items: [
      { vMs: 1, kind: "manager", nickname: "새어 나온 이름", tnick: true, text: "x", subBadge: "https://evil.example/a.png" },
      { vMs: 2, kind: "viewer", nickname: "익명의 후원자", text: "", sp: { t: "gift", to: "새어 나온 이름", toTnick: true, quantity: 2 } },
      { vMs: 3, kind: "viewer", nickname: "새어 나온 이름", hidden: true, text: "", sp: { t: "gift", to: "새어 나온 이름", toHidden: true, quantity: 1 } },
    ] };
    const cleaned = await api.loadVodRoleChats(storage, "781");
    assert.equal(cleaned.items[0].nickname, "");
    assert.equal(cleaned.items[0].subBadge, "");
    assert.equal(cleaned.items[1].sp.to, "");
    assert.equal(cleaned.items[2].nickname, "");
    assert.equal(cleaned.items[2].sp.to, "");
  }

  console.log("chatRecapStore tests passed");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

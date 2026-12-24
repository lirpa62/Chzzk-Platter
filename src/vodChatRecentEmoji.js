// 다시보기 채팅 입력에서 최근에 쓴 이모티콘(격리 world).
// 치지직의 최근 목록(livechat-emoticon#…)은 읽지도 고치지도 않고, 이 기기의 확장 저장소에 계정별로 emojiId 만 따로 둔다.
// 일반 다시보기의 입력창(replayLocalChat.js)은 MAIN world 라 저장소가 없어 postMessage 로 주고받고,
// 멀티뷰는 같은 world 라 CheeseVodChatRecentEmoji 를 바로 부른다.
(() => {
  "use strict";
  if (globalThis.CheeseVodChatRecentEmoji) return;

  const KEY = "cheeseVodChatRecentEmojis";
  const ACCOUNT_RE = /^[0-9a-f]{32}$/;
  const MAX = 50; // 치지직 최근 목록과 같은 개수
  const clean = (value) => [...new Set((Array.isArray(value) ? value : [])
    .filter((id) => typeof id === "string" && id.length <= 120 && /^[^:{}]+$/.test(id)))].slice(0, MAX);
  let queue = Promise.resolve();

  // 읽고 쓰는 사이에 다른 추가가 끼지 않게 한 줄로 세운다. 저장소를 못 쓰면 null 이다(빈 목록과 구분한다).
  function run(accountId, added) {
    queue = queue.then(async () => {
      try {
        if (!ACCOUNT_RE.test(accountId)) return [];
        const storage = globalThis.chrome.storage.local;
        const stored = (await storage.get(KEY))?.[KEY];
        const all = stored && typeof stored === "object" && !Array.isArray(stored) ? stored : {};
        const saved = clean(all[accountId]);
        const fresh = clean(added);
        if (!fresh.length) return saved;
        const next = clean([...fresh, ...saved]);
        await storage.set({ [KEY]: { ...all, [accountId]: next } });
        return next;
      } catch {
        return null;
      }
    });
    return queue;
  }

  // 둘 다 최근에 쓴 차례의 emojiId 목록을 돌려준다. add 는 가장 최근 것이 맨 앞인 목록을 받는다.
  globalThis.CheeseVodChatRecentEmoji = Object.freeze({ get: (accountId) => run(accountId), add: (accountId, ids) => run(accountId, ids) });

  if (globalThis.location?.origin !== "https://chzzk.naver.com") return;
  window.addEventListener("message", (event) => {
    if (event.source !== window || event.data?.source !== "cheese-vod-recent-emoji-request") return;
    const { requestId, accountId, add } = event.data;
    void run(accountId, add).then((ids) =>
      window.postMessage({ source: "cheese-vod-recent-emoji", requestId, ids }, "*"));
  });
})();

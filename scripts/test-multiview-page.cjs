// 멀티뷰 페이지 런타임 검증(헤드리스 크롬 + CDP).
//
// 정적 검토로는 세 파일(multiview.html / multiviewLayouts.js / multiview.js)
// 사이의 배선 오류를 못 잡는다. 실제로 페이지를 띄워 채널을 고르고 시작까지
// 진행한 뒤, 프레임 URL 에 붙는 쿼리(메인/음소거/화질)를 확인한다.
//
// 네트워크는 전부 차단하고 fetch 를 스텁으로 대체한다(치지직 API 호출 금지).

const { spawn } = require("node:child_process");
const { readFileSync, mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const assert = require("node:assert/strict");

const dir = mkdtempSync(join(tmpdir(), "cheese-multiview-"));
const browser = spawn(
  process.env.CHROME_BIN ||
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  [
    "--headless=new",
    "--disable-gpu",
    "--disable-background-networking",
    "--no-first-run",
    "--remote-debugging-pipe",
    `--user-data-dir=${dir}`,
  ],
  { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] },
);
let buffer = "",
  seq = 0,
  stderr = "";
const pending = new Map();
browser.stderr.on("data", (chunk) => (stderr = (stderr + chunk).slice(-2000)));
browser.stdio[4].on("data", (chunk) => {
  buffer += chunk;
  for (let end; (end = buffer.indexOf("\0")) >= 0;) {
    const raw = buffer.slice(0, end);
    buffer = buffer.slice(end + 1);
    if (!raw) continue;
    const msg = JSON.parse(raw),
      job = pending.get(msg.id);
    if (!job) continue;
    pending.delete(msg.id);
    if (msg.error) job.reject(Error(JSON.stringify(msg.error)));
    else job.resolve(msg.result);
  }
});
browser.on("close", () => {
  for (const job of pending.values())
    job.reject(Error("browser closed: " + stderr));
  pending.clear();
});
function call(method, params = {}, sessionId) {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    browser.stdio[3].write(
      JSON.stringify({ id, method, params, sessionId }) + "\0",
    );
  });
}

// 검사가 늘어 혼자 돌려도 2분을 넘긴다. 전체 실행 중(다른 브라우저가 막 닫힌 직후)에는 더 걸려 150초 한도에서
// 브라우저가 꺼지며 간헐적으로 실패했다.
const deadline = setTimeout(() => browser.kill("SIGTERM"), 240000);
const checks = [];
(async () => {
  const { targetId } = await call("Target.createTarget", {
    url: "about:blank",
  });
  const { sessionId } = await call("Target.attachToTarget", {
    targetId,
    flatten: true,
  });
  const command = (method, params) => call(method, params, sessionId);
  const evaluate = async (expression) => {
    const result = await command("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (result.exceptionDetails)
      throw Error(JSON.stringify({
        exception: result.exceptionDetails,
        expression: expression.slice(0, 180),
      }));
    return result.result.value;
  };
  await command("Network.enable");
  await command("Network.setBlockedURLs", { urls: ["http://*", "https://*"] });
  await command("Emulation.setDeviceMetricsOverride", {
    width: 1280,
    height: 800,
    deviceScaleFactor: 1,
    mobile: false,
  });

  await evaluate(
    "document.documentElement.innerHTML = " +
      JSON.stringify(readFileSync("multiview.html", "utf8")),
  );
  // 스크립트·스타일 태그는 직접 평가로 넣으므로 제거(파일 URL 로딩 불가).
  await evaluate(`
    document.querySelectorAll('script,link').forEach(el=>el.remove());
    window.errors=[];
    addEventListener('error',e=>errors.push(e.message));
    addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
    // iframe 이 실제 네트워크를 타지 않도록 src 대입을 가로채 기록만 한다.
    window.frameSrcs=[];
    const setSrc=Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype,'src').set;
    Object.defineProperty(HTMLIFrameElement.prototype,'src',{
      set(v){window.frameSrcs.push(v);this.setAttribute('data-test-src',v);},
      get(){return this.getAttribute('data-test-src')||'';},
    });
    window.sessionStore={};window.openedTabs=[];window.localStore={
      cheeseMultiviewSetupOptions:{mainHighQuality:true,startWithoutChat:true},
    };window.storageListeners=[];
    window.chrome={runtime:{getURL:p=>'chrome-extension://test/'+p,
      // 목록 API 는 배경 스크립트가 중계한다(확장 페이지 직접 fetch 는 CORS 로 막힘).
      sendMessage:async(msg)=>{
        if(msg?.type==='MULTIVIEW_OPEN_HOST'){
          (window.hostOpens=window.hostOpens||[]).push(msg);
          return {ok:true,tabId:1,windowId:1};
        }
        if(msg?.type==='MULTIVIEW_HOST_FIND'){
          const hosts=window.__runningHosts||(window.__runningHost?[window.__runningHost]:[]);
          return {ok:true,host:hosts[0]||null,hosts};
        }
        if(msg?.type==='MULTIVIEW_HOST_FOCUS'){
          (window.hostFocuses=window.hostFocuses||[]).push(msg);
          return {ok:true,tabId:msg.tabId,windowId:2};
        }
        if(msg?.type!=='MULTIVIEW_API')return {ok:false,reason:'unknown'};
        if(window.__followingAuthFailure&&new URL(msg.url).pathname.endsWith('/following-lives'))
          return {ok:false,reason:'HTTP 401'};
        return {ok:true,content:window.__apiContent(msg.url)};
      }},
      storage:{local:{get:async()=>({
          // 전용 팔로잉은 즐겨찾기·그룹에 든 채널만 추린다.
          cheeseFollowFavorites:['aaaa0000000000000000000000000001'],
          cheeseFollowFavOrder:['aaaa0000000000000000000000000001'],
          cheeseFollowCustomGroups:[
            {id:'g1',name:'친구',manualOrder:true,channelIds:['aaaa0000000000000000000000000002']},
            {id:'g2',name:'게임',channelIds:['aaaa0000000000000000000000000003']},
          ],
          cheeseFollowGroupOrder:['g2','g1'],
          ...window.localStore,
        }),set:async(values)=>{
          const changes=Object.fromEntries(Object.entries(values).map(([key,value])=>
            [key,{oldValue:window.localStore[key],newValue:value}]));
          Object.assign(window.localStore,values);
          window.storageListeners.forEach(listener=>listener(changes,'local'));
        },remove:async(keys)=>{
          const list=Array.isArray(keys)?keys:[keys];
          const changes={};
          for(const key of list){
            changes[key]={oldValue:window.localStore[key],newValue:undefined};
            delete window.localStore[key];
          }
          window.storageListeners.forEach(listener=>listener(changes,'local'));
        }},
        session:{get:async(k)=>({[k]:window.sessionStore[k]}),
          // 실제 저장소처럼 값을 복사해 둔다(같은 배열을 담으면 나중에 고친 내용이 저장값까지 바꾼다).
          set:async(o)=>{Object.assign(window.sessionStore,JSON.parse(JSON.stringify(o)));}},
        onChanged:{addListener:listener=>window.storageListeners.push(listener)}},
      tabs:{create:(o)=>{window.openedTabs.push(o.url);}}};
    // 치지직 API 스텁: 팔로잉 3채널.
    const channels=[
      {channelId:'aaaa0000000000000000000000000001',channelName:'채널하나',
        channelImageUrl:'https://nng-phinf.pstatic.net/profile.png?type=f120_120_na',
        liveTitle:'방송1',concurrentUserCount:100,
        tags:['태그1','태그2','태그3','태그4']},
      {channelId:'aaaa0000000000000000000000000002',channelName:'채널둘',
        channelImageUrl:'',liveTitle:'방송2',concurrentUserCount:200},
      {channelId:'aaaa0000000000000000000000000003',channelName:'채널셋',
        channelImageUrl:'',liveTitle:'방송3',concurrentUserCount:300},
      {channelId:'aaaa0000000000000000000000000004',channelName:'채널넷',
        channelImageUrl:'',liveTitle:'방송4',concurrentUserCount:400},
    ];
    // 실제 응답 모양을 따른다: 팔로잉은 followingList(+liveInfo/streamer),
    // 전체는 data, 검색은 data[].{live,channel}.
    window.__livePageCalls=0;window.__liveSortRequests=[];window.__allVideoCalls=[];window.__followingVideoCalls=[];
    window.__followingSortRequests=[];window.__searchPageOffsets=[];
    window.__apiContent=(url)=>{
      const parsed=new URL(url),p=parsed.pathname;
      // 팔로잉은 following-lives 를 쓴다(liveInfo 에 방송 썸네일까지 들어 있다).
      if(p.endsWith('/following-lives')){
        const sortType=parsed.searchParams.get('sortType');
        const sorted=[...channels];
        if(sortType==='POPULAR')sorted.sort((a,b)=>b.concurrentUserCount-a.concurrentUserCount);
        if(sortType==='UNPOPULAR')sorted.sort((a,b)=>a.concurrentUserCount-b.concurrentUserCount);
        if(sortType==='LATEST')sorted.reverse();
        window.__followingSortRequests.push(sortType);
        return {followingList:sorted.map(c=>({
        channelId:c.channelId,channel:c,streamer:{openLive:true},
        adult:c.channelId.endsWith('1'),
        liveInfo:{liveTitle:c.liveTitle,concurrentUserCount:c.concurrentUserCount,
          openDate:'2026-09-24 10:0'+c.channelId.at(-1)+':00',
          liveCategoryValue:'게임',categoryType:'GAME',liveCategory:'talk_game',
          tags:c.tags||[],
          liveImageUrl:'https://example.invalid/'+c.channelId+'/image_{type}.jpg'}}))};
      }
      // 검색 결과 채널의 방송 정보는 live-detail 로 하나씩 받는다.
      const detail=p.match(/\\/channels\\/([0-9a-f]{32})\\/live-detail$/);
      if(detail){
        let c=channels.find(x=>x.channelId===detail[1]);
        const searchNumber=parseInt(detail[1],16);
        if(!c&&searchNumber>=500&&searchNumber<532)c={
          channelId:detail[1],channelName:'검색 '+searchNumber,
          liveTitle:'검색 방송 '+searchNumber,concurrentUserCount:searchNumber};
        if(!c)return {status:'CLOSE'};
        return {status:'OPEN',channel:c,liveTitle:c.liveTitle,
          adult:c.channelId.endsWith('1')?'true':false,
          concurrentUserCount:c.concurrentUserCount,liveCategoryValue:'게임',
          liveImageUrl:'https://example.invalid/'+c.channelId+'/image_{type}.jpg'};
      }
      // 채널 검색은 search/channels 를 쓴다(방송 정보는 없고 openLive 만 있다).
      if(p.endsWith('/search/channels')){
        const keyword=parsed.searchParams.get('keyword');
        if(keyword==='페이지'){
          const offset=Number(parsed.searchParams.get('offset')||0);
          window.__searchPageOffsets.push(offset);
          const count=offset===0?30:offset===30?2:0;
          return {data:Array.from({length:count},(_,i)=>{
            const n=500+offset+i;
            return {channel:{channelId:n.toString(16).padStart(32,'0'),
              channelName:'검색 '+n,openLive:true}};
          })};
        }
        return {data:channels.map((c,index)=>({channel:{...c,openLive:true,verifiedMark:index===0}}))};
      }
      if(p.endsWith('/search/videos')){
        window.__videoSearch=(window.__videoSearch||[]).concat(parsed.search);
        const rows=[{
        video:{videoNo:'901',videoTitle:'검색어 재정렬 업로드',videoType:'UPLOAD',readCount:500,
          livePv:12345,publishDateAt:Date.now()-3*60*60*1000,duration:466},
        channel:{...channels[2],verifiedMark:true},
      },{
        video:{videoNo:'902',videoTitle:'검색어 인기 업로드',videoType:'UPLOAD',readCount:1800,
          livePv:67890,publishDateAt:Date.now()-4*60*60*1000,duration:930},
        channel:{...channels[1],verifiedMark:true},
      }];
        // 정렬은 서버가 한다: 재생수순이면 902 가 먼저
        return {data:parsed.searchParams.get('sort')==='PLAY_COUNT_DESC'?rows.reverse():rows};
      }
      // 카테고리·태그 라이브(다음 묶음은 concurrentUserCount·liveId 짝)와 카테고리 찾기.
      if(p==='/service/v2/categories/GAME/talk_game/lives'){
        (window.__categoryCalls=window.__categoryCalls||[]).push(parsed.search);
        const next=parsed.searchParams.has('liveId');
        const base=next?810:800;
        return {data:Array.from({length:next?1:2},(_,i)=>({liveId:base+i,liveTitle:'카테고리 방송 '+(base+i),
          concurrentUserCount:900-i-(next?10:0),liveCategoryValue:'게임',categoryType:'GAME',liveCategory:'talk_game',tags:[],
          channel:{channelId:(base+i).toString(16).padStart(32,'0'),channelName:'카테고리 '+(base+i)}})),
          page:{next:next?null:{concurrentUserCount:899,liveId:801}}};
      }
      if(p.endsWith('/service/v1/tag/lives')&&parsed.searchParams.get('tags')==='태그1')return {data:[{liveId:820,
        liveTitle:'태그 방송',concurrentUserCount:50,liveCategoryValue:'게임',tags:['태그1'],
        channel:{channelId:(820).toString(16).padStart(32,'0'),channelName:'태그 채널'}}],page:{next:null}};
      if(p==='/service/v1/search/lives'){
        window.__titleSearch=(window.__titleSearch||[]).concat(parsed.searchParams.get('keyword'));
        return {data:[{live:{liveTitle:'롤 제목 방송',concurrentUserCount:77,liveCategoryValue:'게임',tags:[]},
          channel:{channelId:(830).toString(16).padStart(32,'0'),channelName:'제목 채널'}}],page:{next:null}};
      }
      if(p==='/manage/v1/auto-complete/categories'){
        window.__categorySearch=parsed.searchParams.get('keyword');
        return {results:[{categoryType:'GAME',categoryId:'talk_game',categoryValue:'게임 토크',posterImageUrl:'https://example.invalid/poster.png'},
          {categoryType:'ETC',categoryId:'talk',categoryValue:'토크',posterImageUrl:''}]};
      }
      if(p.endsWith('/service/v1/tag/lives')&&parsed.searchParams.get('tags')==='페이지')return {data:[]};
      if(p.endsWith('/service/v2/home/following/videos')){
        const nextNo=parsed.searchParams.get('nextNo')||'';
        window.__followingVideoCalls.push(nextNo);
        const next=nextNo==='2103509840029549570';
        const count=next?1:40;
        return {data:Array.from({length:count},(_,index)=>{
          const videoNo=next?'141':String(101+index);
          return {
            video:{videoNo,videoTitle:next?'팔로잉 다음 다시보기':'팔로잉 다시보기 '+videoNo,
              thumbnailImageUrl:'https://example.invalid/replay_{type}.jpg',adult:false},
            channel:{...channels[0],verifiedMark:true},
          };
        }),page:{next:next?null:{nextNo:'2103509840029549570'},prev:null}};
      }
      if(p==='/service/v1/home/videos'){
        const latest=parsed.searchParams.get('sortType')==='LATEST';
        const next=parsed.searchParams.has('videoNo');
        window.__allVideoCalls.push({sortType:parsed.searchParams.get('sortType'),next});
        const videoNo=latest?(next?'204':'202'):(next?'203':'201');
        return {data:[{
          video:{videoNo,videoTitle:next?'다음 페이지 업로드':'전체 다시보기',videoType:next?'UPLOAD':'REPLAY',thumbnailImageUrl:'https://example.invalid/all_{type}.jpg'},
          channel:channels[1],
        }],page:{next:next?null:(latest?{publishDateAt:'20260925120000',videoNo:'202'}:{readCount:'9000',videoNo:'201'})}};
      }
      const channelVideos=p.match(/\\/service\\/v1\\/channels\\/([0-9a-f]{32})\\/videos$/);
      if(channelVideos)return {data:[{videoNo:'301',videoTitle:'채널 다시보기',thumbnailImageUrl:'https://example.invalid/channel_{type}.jpg',
        readCount:1234,livePv:23000,publishDateAt:Date.now()-48*60*60*1000,duration:3600,watchTimeline:1200}]};
      if(p.endsWith('/subscribe/channels'))return {data:[]};
      if(p.endsWith('/service/v1/lives')){
        window.__livePageCalls++;
        window.__liveSortRequests.push({sortType:parsed.searchParams.get('sortType'),
          liveId:parsed.searchParams.get('liveId')});
        const second=parsed.searchParams.has('liveId');
        const data=second
          ? Array.from({length:3},(_,i)=>({channel:{channelId:(100+i).toString(16).padStart(32,'0'),
              channelName:'추가'+i},liveTitle:'추가 방송'+i,concurrentUserCount:10-i,
              liveCategoryValue:'추가',tags:['둘째']}))
          : Array.from({length:40},(_,i)=>{const c=channels[i]||{
              channelId:(10+i).toString(16).padStart(32,'0'),channelName:'라이브'+i};
              return {channel:c,liveTitle:c.liveTitle||'방송'+i,
                adult:i===0,
                concurrentUserCount:c.concurrentUserCount||100-i,
                liveCategoryValue:'게임',tags:c.tags||['태그']};});
        return {data,page:{next:second?null:{concurrentUserCount:61,liveId:9001}}};
      }
      return {data:channels.map(c=>({channel:c,liveTitle:c.liveTitle,
        concurrentUserCount:c.concurrentUserCount,liveCategoryValue:'게임',tags:c.tags||[]}))};
    };
  `);
  const style = readFileSync("src/multiview.css", "utf8");
  await evaluate(
    `{const s=document.createElement('style');s.textContent=${JSON.stringify(style)};document.head.append(s);}`,
  );
  await evaluate(readFileSync("src/verifiedMark.js", "utf8"));
  await evaluate(readFileSync("src/followSectionOrder.js", "utf8"));
  await evaluate(readFileSync("src/multiviewSources.js", "utf8"));
  await evaluate(readFileSync("src/multiviewVideoSearchControls.js", "utf8"));
  await evaluate(readFileSync("src/multiviewSort.js", "utf8"));
  await evaluate(readFileSync("src/multiviewLayouts.js", "utf8"));
  await evaluate(readFileSync("src/multiviewTooltip.js", "utf8"));
  await evaluate(readFileSync("src/multiview.js", "utf8")
    .replace("const state = {", "const state = window.__setupState = {"));
  await evaluate("new Promise(r=>setTimeout(r,300))");

  // 검증식 안에서 await 를 쓸 수 있도록 async IIFE 로 감싼다.
  const test = async (name, expression) => {
    await evaluate(`(async()=>{${expression}})()`);
    checks.push(name);
  };
  await evaluate(
    `window.check=(v,m)=>{if(!v)throw Error(m)};` +
      `window.wait=ms=>new Promise(r=>setTimeout(r,ms));`,
  );
  // Chrome 159에서는 flex-end의 계산값이 flow-end다. 줄이 나뉘어도 각 줄의
  // 마지막 버튼이 검색칸 오른쪽 끝에 맞는지 실제 위치로 확인한다.
  await evaluate(`
    window.checkVideoSearchAlignment=(controls,input)=>{
      const edge=input.getBoundingClientRect().right;
      const gap=parseFloat(getComputedStyle(controls).columnGap)||0;
      const rows=new Map();
      for(const kind of ['sort','time','period']){
        const button=controls.querySelector('[data-video-search-trigger="'+kind+'"]');
        const rect=button?.getBoundingClientRect();
        check(rect?.width>0 && rect.height>0,input.id+' 검색 버튼이 보이지 않는다: '+kind);
        const previous=rows.get(rect.top);
        if(previous!==undefined)
          check(Math.abs(rect.left-previous-gap)<1,input.id+' 검색 버튼이 한쪽에 모이지 않는다: '+kind);
        rows.set(rect.top,rect.right);
      }
      for(const right of rows.values()){
        check(Math.abs(right-edge)<1,input.id+' 검색 버튼이 오른쪽 끝에 맞지 않는다: '+right+' / '+edge);
      }
    };
  `);

  assert.deepEqual(await evaluate("errors"), [], "페이지 로드 중 오류 발생");
  checks.push("페이지가 오류 없이 로드된다");

  await test(
    "배치 정의가 전역으로 노출된다",
    `check(window.CheeseMultiviewLayouts,'CheeseMultiviewLayouts 없음');
     check(CheeseMultiviewLayouts.layoutsFor(2).length>0,'2채널 배치 없음');`,
  );

  await test(
    "저장된 선택 옵션을 복원하고 누락된 값은 해제한다",
    `check(document.getElementById('mvMainHighQuality').checked===true,
       '저장된 메인 고화질 시작값을 복원하지 않았다');
     check(document.getElementById('mvStartWithoutChat').checked===true,
       '저장된 채팅 없이 시작값을 복원하지 않았다');
     check(document.getElementById('mvStartMainMuted').checked===false,
       '저장되지 않은 메인 음소거 옵션이 켜져 있다');`,
  );

  await test(
    "선택 옵션 변경을 다음 페이지 진입을 위해 저장한다",
    `const quality=document.getElementById('mvMainHighQuality');
     const chat=document.getElementById('mvStartWithoutChat');
     const mute=document.getElementById('mvStartMainMuted');
     quality.checked=false;quality.dispatchEvent(new Event('change',{bubbles:true}));
     chat.checked=false;chat.dispatchEvent(new Event('change',{bubbles:true}));
     mute.checked=true;mute.dispatchEvent(new Event('change',{bubbles:true}));
     await wait(20);
     check(window.localStore.cheeseMultiviewSetupOptions?.mainHighQuality===false,
       '메인 화질 옵션 해제를 저장하지 않았다');
     check(window.localStore.cheeseMultiviewSetupOptions?.startWithoutChat===false,
       '채팅 옵션 해제를 저장하지 않았다');
     check(window.localStore.cheeseMultiviewSetupOptions?.startMainMuted===true,
       '메인 음소거 옵션을 저장하지 않았다');
     mute.checked=false;mute.dispatchEvent(new Event('change',{bubbles:true}));
     await wait(20);
     check(window.localStore.cheeseMultiviewSetupOptions?.startMainMuted===false,
       '메인 음소거 옵션 해제를 저장하지 않았다');`,
  );

  await test(
    "채널이 없을 때 배치 안내가 grid 전체 너비를 쓴다",
    `const hint=document.querySelector('#mvLayoutGrid > .mv-hint');
     check(hint,'빈 배치 안내가 없다');
     check(getComputedStyle(hint).gridColumnEnd==='-1','빈 안내가 마지막 열까지 차지하지 않는다');`,
  );

  await test(
    "목록을 불러오는 동안 스켈레톤 카드를 보여 준다",
    `const box=document.getElementById('mvChannelList');
     // 느린 응답을 흉내 내 로딩 중 상태를 붙잡는다.
     const realSend=chrome.runtime.sendMessage;
     let release;
     const gate=new Promise(r=>{release=r;});
     chrome.runtime.sendMessage=async(msg)=>{await gate;return realSend(msg);};
     document.querySelector('[data-mv-source="all"]').click();
     await wait(50);
     const skeletons=box.querySelectorAll('.mv-card.is-skeleton');
     check(skeletons.length>0,'스켈레톤 카드가 없다');
     check(box.getAttribute('aria-busy')==='true','aria-busy 가 아니다');
     check(!box.textContent.includes('불러오는 중'),'아직 문구를 쓰고 있다');
     // 스켈레톤도 실제 카드와 같은 골격이어야 자리가 안 밀린다.
     check(skeletons[0].querySelector('.mv-card-thumb'),'스켈레톤에 썸네일 자리가 없다');
     const skeletonText=skeletons[0].querySelector('.mv-card-text');
     const skeletonLines=[...skeletonText.querySelectorAll('.mv-skeleton-line')];
     check(skeletons[0].querySelector('.mv-skeleton-avatar')&&skeletonLines.length===2&&
       skeletonText.getBoundingClientRect().width>0&&skeletonLines.every(line=>line.getBoundingClientRect().width>0),
       '일반 스켈레톤의 프로필 옆 제목·채널명 줄이 보이지 않는다');
     release();
     chrome.runtime.sendMessage=realSend;
     await wait(400);
     check(box.querySelectorAll('.mv-card.is-skeleton').length===0,
       '다 불러왔는데 스켈레톤이 남았다');
     document.querySelector('[data-mv-source="following"]').click();
     await wait(300);`,
  );

  await test(
    "팔로잉 채널 목록이 렌더된다",
    `const items=document.querySelectorAll('#mvChannelList .mv-card');
     check(items.length===4,'채널 4개가 아니라 '+items.length+'개');`,
  );

  await test(
    "비로그인 팔로잉·전용 팔로잉에는 로그인 안내를 표시한다",
    `window.__followingAuthFailure=true;
     const box=document.getElementById('mvChannelList');
     const sort=document.getElementById('mvSort');
     sort.value='viewers-asc';sort.dispatchEvent(new Event('change',{bubbles:true}));
     await wait(200);
     check(box.textContent.includes('치지직에 로그인해 주세요'),
       '팔로잉 401에 로그인 안내가 없다: '+box.textContent);
     document.querySelector('[data-mv-source="custom"]').click();
     await wait(200);
     check(box.textContent.includes('치지직에 로그인해 주세요'),
       '전용 팔로잉 401에 로그인 안내가 없다: '+box.textContent);
     window.__followingAuthFailure=false;
     document.querySelector('[data-mv-source="following"]').click();
     sort.value='viewers';sort.dispatchEvent(new Event('change',{bubbles:true}));
     await wait(200);
     check(box.querySelector('.mv-card'),'로그인 상태의 목록이 복구되지 않았다');`,
  );

  await test(
    "팔로잉·검색 카드에 방송 썸네일이 들어간다",
    `// ⚠ 프로필 이미지로 대체된 카드(is-fallback)가 아니라 방송 스냅샷이어야 한다.
     for(const src of ['following','search']){
       document.querySelector('[data-mv-source="'+src+'"]').click();
       if(src==='search'){
         const box=document.getElementById('mvSearch');
         box.value='테스트';
         box.dispatchEvent(new Event('input',{bubbles:true}));
       }
       await wait(500);
       const cards=[...document.querySelectorAll('#mvChannelList .mv-card')];
       check(cards.length>0, src+' 목록이 비어 있다');
       const fallback=cards.filter(c=>c.querySelector('.mv-card-thumb.is-fallback'));
       check(fallback.length===0,
         src+' 카드 '+fallback.length+'개가 프로필 이미지로 대체됐다(방송 썸네일 없음)');
       const img=cards[0].querySelector('.mv-card-thumb img');
       check(img && !img.getAttribute('src').includes('{type}'),
         src+' 썸네일 {type} 이 치환되지 않았다');
       const adult=cards.find(c=>c.dataset.mvPick.endsWith('1'));
       check(adult?.querySelector('.mv-card-thumb.is-adult .mv-card-sr-only')?.textContent==='19 연령 제한',
         src+' 연령 제한 카드에 오버레이가 없다');
     }
     document.querySelector('[data-mv-source="following"]').click();
     await wait(300);`,
  );

  await test(
    "카드에 LIVE·시청자·제목·카테고리·태그가 함께 나온다",
    `const card=[...document.querySelectorAll('#mvChannelList .mv-card')]
       .find(c=>c.dataset.mvPick.endsWith('1'));
     check(card,'검증할 연령 제한 카드가 없다');
     check(card.querySelector('.mv-card-thumb img'),'썸네일이 없다');
     const src=card.querySelector('.mv-card-thumb img').getAttribute('src');
     check(!src.includes('{type}'),'썸네일 {type} 이 치환되지 않았다: '+src);
     check(card.querySelector('.mv-card-viewers'),'시청자 수가 없다');
     check(Number(getComputedStyle(card.querySelector('.mv-card-viewers')).zIndex)>
       Number(getComputedStyle(card.querySelector('.mv-card-thumb'),'::before').zIndex),
       '시청자 배지가 연령 제한 표시 뒤에 가려진다');
     check(new URL(card.querySelector('.mv-card-avatar').src).searchParams.get('type')==='f60_60_na',
       '선택 카드 프로필이 작은 리사이즈본을 쓰지 않는다');
     check(card.querySelector('.mv-card-live')?.textContent==='LIVE','LIVE 배지가 없다');
     check(card.querySelector('.mv-card-thumb.is-adult .mv-card-sr-only')?.textContent==='19 연령 제한',
       '연령 제한 오버레이가 없다');
     check(card.querySelector('.mv-card-title').textContent.trim(),'제목이 비었다');
     check(card.querySelector('.mv-card-name').textContent.trim(),'채널명이 비었다');
     check(card.querySelector('.mv-card-category-chip'),'카테고리가 없다');
     check(card.querySelectorAll('.mv-card-tag-chip').length===4,'태그 4개가 모두 보이지 않는다');
     check(!card.querySelector('.mv-card-tag-more'),'+N 표시가 남았다');`,
  );

  await test(
    "선택 화면은 정렬을 즉시 바꾸고 전용 팔로잉에만 커스텀 순서를 제공한다",
    `const select=document.getElementById('mvSort');
     const cards=()=>[...document.querySelectorAll('#mvChannelList .mv-card')];
     const names=()=>cards().map(card=>card.querySelector('.mv-card-name').textContent);
     const setMode=async(mode)=>{select.value=mode;
       select.dispatchEvent(new Event('change',{bubbles:true}));await wait(220);};
     check(select.value==='viewers','기본 시청자순이 아니다');
     check(cards()[0].dataset.mvPick.endsWith('4'),'시청자순 첫 카드가 다르다');
     check(select.querySelector('[value="custom"]').disabled,'팔로잉에 커스텀 순서가 보인다');
     await setMode('recommended');
     check(cards()[0].dataset.mvPick.endsWith('1'),'추천순이 API 순서를 보존하지 않았다');
     await setMode('name-asc');
     check(names().join('|')===names().slice().sort((a,b)=>a.localeCompare(b,'ko',{numeric:true})).join('|'),
       '채널명 오름차순이 아니다');
     await setMode('name-desc');
     check(names().join('|')===names().slice().sort((a,b)=>b.localeCompare(a,'ko',{numeric:true})).join('|'),
       '채널명 내림차순이 아니다');
     await setMode('oldest');
     check(cards()[0].dataset.mvPick.endsWith('1'),'오래된순이 방송 시작 시각을 쓰지 않았다');
     await setMode('recent');
     check(cards()[0].dataset.mvPick.endsWith('4'),'최신순이 방송 시작 시각을 쓰지 않았다');
     document.querySelector('[data-mv-source="custom"]').click();await wait(250);
     check(select.value==='custom'&&!select.querySelector('[value="custom"]').disabled,
       '저장된 즐겨찾기 순서가 커스텀 정렬로 제공되지 않았다');
     document.querySelector('[data-mv-folder="rest"]').click();
     check(select.value==='viewers'&&select.querySelector('[value="custom"]').disabled,
       '수동 순서가 없는 구역에도 커스텀 정렬이 나온다');
     document.querySelector('[data-mv-source="following"]').click();await wait(250);`,
  );

  await test(
    "선택 페이지는 탭별 마지막 정렬을 저장하고 탭 전환 시 복원한다",
    `const select=document.getElementById('mvSort');
     const setMode=async(mode)=>{select.value=mode;
       select.dispatchEvent(new Event('change',{bubbles:true}));await wait(220);};
     await setMode('name-desc');
     check(window.localStore.cheeseMultiviewSetupSortBySource?.following==='name-desc',
       '팔로잉 정렬이 저장되지 않았다');
     document.querySelector('[data-mv-source="all"]').click();await wait(250);
     await setMode('recommended');
     check(window.localStore.cheeseMultiviewSetupSortBySource?.all==='recommended',
       '라이브 정렬이 저장되지 않았다');
     document.querySelector('[data-mv-source="following"]').click();await wait(250);
     check(select.value==='name-desc','팔로잉으로 돌아왔을 때 마지막 정렬이 복원되지 않았다');
     document.querySelector('[data-mv-source="all"]').click();await wait(250);
     check(select.value==='recommended','라이브로 돌아왔을 때 마지막 정렬이 복원되지 않았다');`,
  );

  await test(
    "선택 화면 정렬 기억을 끄면 저장값을 지우고 이후 변경을 저장하지 않는다",
    `await chrome.storage.local.set({cheeseMultiviewRememberSetupSort:false});
     await wait(20);
     check(!window.localStore.cheeseMultiviewSetupSortBySource,
       '기억을 끈 뒤 저장된 정렬값을 지우지 않았다');
     const select=document.getElementById('mvSort');
     select.value='name-asc';select.dispatchEvent(new Event('change',{bubbles:true}));
     await wait(20);
     check(!window.localStore.cheeseMultiviewSetupSortBySource,
       '기억을 끈 뒤 정렬값을 다시 저장했다');
     await chrome.storage.local.set({cheeseMultiviewRememberSetupSort:true});`,
  );

  await test(
    "선택 화면 정렬은 커스텀 옵션 패널에서 선택하고 바깥 클릭으로 닫힌다",
    `const trigger=document.getElementById('mvSortTrigger');
     const select=document.getElementById('mvSort');
     trigger.click();
     const panel=document.querySelector('.mv-sort-options');
     check(!panel.hidden&&trigger.getAttribute('aria-expanded')==='true',
       '커스텀 정렬 옵션이 열리지 않았다');
     check(panel.querySelector('[role="option"][aria-selected="true"]'),
       '현재 정렬 선택 상태가 표시되지 않는다');
     panel.querySelector('[data-value="name-asc"]').click();
     check(select.value==='name-asc'&&panel.hidden,
       '커스텀 정렬 항목 선택이 반영되지 않았다');
     await wait(250);
     trigger.focus();trigger.dispatchEvent(new KeyboardEvent('keydown',{
       key:'ArrowDown',bubbles:true}));
     check(!panel.hidden&&panel.contains(document.activeElement),
       '키보드로 옵션을 열거나 이동할 수 없다: '+
       [panel.hidden,document.activeElement?.outerHTML?.slice(0,100),trigger.disabled,
         trigger.getAttribute('aria-expanded')].join(' / '));
     document.body.click();
     check(panel.hidden,'바깥을 눌러도 옵션이 닫히지 않는다');`,
  );

  await test(
    "고르기 화면은 고정 최대 폭 없이 뷰포트를 활용한다",
    `const setup=document.querySelector('.mv-setup');
     const style=getComputedStyle(setup);
     check(style.maxWidth==='none','고르기 화면에 최대 폭이 남아 있다');
     check(Math.abs(setup.getBoundingClientRect().width-innerWidth)<1,
       '고르기 화면이 뷰포트 폭을 채우지 않는다');`,
  );

  await evaluate(`document.querySelector('[data-mv-source="all"]').click();new Promise(r=>setTimeout(r,200))`);
  for (const width of [1280, 1440, 1920]) {
    await command("Emulation.setDeviceMetricsOverride", {
      width,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await evaluate("new Promise(r=>requestAnimationFrame(()=>r()))");
    await test(
      `${width}px에서 방송 카드가 오른쪽 끝까지 채운다`,
      `const cards=[...document.querySelectorAll('#mvChannelList .mv-card')];
       const widths=cards.map(card=>card.getBoundingClientRect().width);
       check(widths.length>0,'측정할 카드가 없다');
       check(widths.every(width=>width>=218&&width<=320),
         '카드 폭 범위 이상: '+widths.map(Math.round).join(','));
       const first=cards[0].getBoundingClientRect();
       const last=[...cards].filter(card=>Math.abs(card.getBoundingClientRect().top-first.top)<2).at(-1);
       const grid=cards[0].closest('.mv-cards').getBoundingClientRect();
       check(Math.abs(last.getBoundingClientRect().right-grid.right)<2,
         '카드 그리드 오른쪽에 빈 폭이 남았다');`,
    );
  }
  await command("Emulation.setDeviceMetricsOverride", {
    width: 1280,
    height: 800,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await evaluate(`document.querySelector('[data-mv-source="following"]').click();new Promise(r=>setTimeout(r,200))`);

  await test(
    "라이브 탭은 아래쪽에서 다음 페이지를 기존 카드 뒤에 붙인다",
    `window.__setupState.livePager=null;
     document.querySelector('[data-mv-source="following"]').click();await wait(100);
     const liveCallsBefore=window.__livePageCalls;
     document.querySelector('[data-mv-source="all"]').click();
     await wait(400);
     const box=document.getElementById('mvChannelList');
     const firstPageCount=box.querySelectorAll('.mv-card').length;
     check(firstPageCount===40||firstPageCount===43,
       '초기 목록 크기가 예상 범위가 아니다: '+firstPageCount+' / 호출 '+(window.__livePageCalls-liveCallsBefore));
     const first=box.querySelector('.mv-card');
     box.scrollTop=box.scrollHeight;
     box.dispatchEvent(new Event('scroll'));
     await wait(400);
     check(box.querySelectorAll('.mv-card').length===43,
       '둘째 페이지가 append되지 않았다: '+box.querySelectorAll('.mv-card').length+
       ' / 호출 '+(window.__livePageCalls-liveCallsBefore)+' / done '+window.__setupState.livePager?.done);
     check(first.isConnected,'다음 페이지 로드 중 기존 카드를 다시 그렸다');
     check(window.__livePageCalls===liveCallsBefore+2,
       '첫/다음 페이지 요청 수 이상: '+(window.__livePageCalls-liveCallsBefore));
     document.querySelector('[data-mv-source="following"]').click();
     await wait(300);
     document.querySelector('[data-mv-source="all"]').click();
     await wait(300);
     check(box.querySelectorAll('.mv-card').length===43,
       '탭을 다시 열자 불러온 페이지가 사라졌다');
     check(window.__livePageCalls===liveCallsBefore+2,'유효한 pager를 두고 다시 요청했다');
     document.querySelector('[data-mv-source="following"]').click();
     await wait(300);`,
  );

  await test(
    "선택 화면은 서버 정렬로 첫 페이지를 다시 읽고 같은 정렬로 다음 페이지를 받는다",
    `document.querySelector('[data-mv-source="all"]').click();await wait(250);
     const select=document.getElementById('mvSort');
     select.value='recent';select.dispatchEvent(new Event('change',{bubbles:true}));
     await wait(250);
     check(window.__liveSortRequests.at(-1)?.sortType==='LATEST',
       '최신순이 API 정렬로 요청되지 않았다');
     const box=document.getElementById('mvChannelList');
     box.scrollTop=box.scrollHeight;box.dispatchEvent(new Event('scroll'));
     await wait(250);
     check(window.__liveSortRequests.some((request)=>request.sortType==='LATEST'&&request.liveId==='9001'),
       '다음 페이지가 최신순 정렬을 유지하지 않았다');
     select.value='viewers-asc';select.dispatchEvent(new Event('change',{bubbles:true}));
     await wait(250);
     check(window.__liveSortRequests.at(-1)?.sortType==='UNPOPULAR',
       '시청자역순이 API 정렬로 요청되지 않았다');
     document.querySelector('[data-mv-source="following"]').click();await wait(250);
     select.value='recommended';select.dispatchEvent(new Event('change',{bubbles:true}));
     await wait(250);
     check(window.__followingSortRequests.includes('RECOMMEND'),
       '팔로잉 추천순이 API 정렬로 요청되지 않았다: '+window.__followingSortRequests);
     select.value='oldest';select.dispatchEvent(new Event('change',{bubbles:true}));
     await wait(250);
     check(window.__followingSortRequests.includes('OLDEST'),
       '팔로잉 오래된순이 API 정렬로 요청되지 않았다');`,
  );

  await test(
    "전용 팔로잉은 즐겨찾기·그룹·나머지로 구분되고 그룹 순서를 따른다",
    `document.querySelector('[data-mv-source="custom"]').click();
     await wait(400);
     const heads=[...document.querySelectorAll('#mvChannelList .mv-section-name')]
       .map(el=>el.textContent);
     check(heads[0]==='즐겨찾기','첫 구역이 즐겨찾기가 아니다: '+heads.join(','));
     // cheeseFollowGroupOrder 가 ['g2','g1'] 이므로 게임(g2)이 친구(g1)보다 먼저다.
     check(heads.indexOf('게임')<heads.indexOf('친구'),
       '그룹 순서가 저장된 순서를 안 따른다: '+heads.join(','));
     check(heads.includes('팔로잉'),'나머지 팔로잉 구역이 없다: '+heads.join(','));
     // 같은 채널이 두 구역에 중복으로 들어가면 안 된다.
     const ids=[...document.querySelectorAll('#mvChannelList .mv-card')]
       .map(el=>el.dataset.mvPick);
     check(new Set(ids).size===ids.length,'같은 채널이 여러 구역에 중복됐다');
     document.querySelector('[data-mv-source="following"]').click();
     await wait(300);`,
  );

  await test(
    "선택 화면 전용 팔로잉 로딩은 채널관리 패널과 같은 스켈레톤을 쓴다",
    `const box=document.getElementById('mvChannelList');
     document.querySelector('[data-mv-source="custom"]').click();
     const cards=box.querySelectorAll('.mv-card.is-custom-following-skeleton');
     check(cards.length>0,'전용 팔로잉 전용 스켈레톤이 없다');
     check(cards[0].querySelector('.mv-card-thumb')&&cards[0].querySelector('.mv-card-avatar'),
       '전용 팔로잉 스켈레톤의 썸네일/프로필 자리가 없다');
     const text=cards[0].querySelector('.mv-card-text');
     const lines=[...text.querySelectorAll('.mv-skeleton-line')];
     check(lines.length===2,'제목/채널명 스켈레톤 줄이 없다');
     check(text.getBoundingClientRect().width>0&&lines.every(line=>line.getBoundingClientRect().width>0),
       '제목/채널명 스켈레톤이 실제 너비로 렌더되지 않는다');
     check(!cards[0].querySelector('.mv-skeleton-box'),
       '썸네일 자체가 pulse되는 채널관리 패널 형태가 아니다');
     await wait(350);`,
  );

  await test(
    "전용 팔로잉에서만 구역 폴더가 나오고 고르면 그 구역만 남는다",
    `document.querySelector('[data-mv-source="following"]').click();
     await wait(200);
     const folders=document.getElementById('mvFolders');
     // 팔로잉 탭에서는 폴더가 없어야 한다.
     check(folders.hidden,'팔로잉 탭인데 구역 폴더가 보인다');
     document.querySelector('[data-mv-source="custom"]').click();
     await wait(400);
     check(!folders.hidden,'전용 팔로잉인데 구역 폴더가 없다');
     const names=[...folders.querySelectorAll('.mv-folder-name')].map(e=>e.textContent);
     check(names[0]==='전체','첫 폴더가 전체가 아니다: '+names.join(','));
     check(names.includes('즐겨찾기')&&names.includes('게임')&&names.includes('팔로잉'),
       '구역 폴더가 빠졌다: '+names.join(','));
     // 구역을 고르면 그 구역만 남는다.
     const 게임=[...folders.querySelectorAll('.mv-folder')]
       .find(f=>f.querySelector('.mv-folder-name').textContent==='게임');
     게임.click();
     await wait(300);
     const heads=[...document.querySelectorAll('#mvChannelList .mv-section-name')]
       .map(e=>e.textContent);
     check(heads.length===1&&heads[0]==='게임',
       '고른 구역만 남지 않았다: '+heads.join(','));
     // ⚠ 폴더를 고르면 목록을 다시 그리므로 버튼 노드가 새로 생긴다. 다시 찾는다.
     const 게임2=[...folders.querySelectorAll('.mv-folder')]
       .find(f=>f.querySelector('.mv-folder-name').textContent==='게임');
     check(게임2.getAttribute('aria-pressed')==='true','고른 폴더 표시가 없다');
     // 전체로 되돌린다.
     folders.querySelector('[data-mv-folder=""]').click();
     await wait(300);
     check(document.querySelectorAll('#mvChannelList .mv-section-name').length>1,
       '전체로 돌아오지 않았다');
     document.querySelector('[data-mv-source="following"]').click();
     await wait(300);
     check(folders.hidden,'팔로잉으로 돌아왔는데 폴더가 남았다');`,
  );

  await test(
    "채널을 고르면 고른 목록과 개수가 갱신된다",
    // ⚠ 한 번 고를 때마다 목록을 다시 그리므로(선택 표시 갱신), 이전에 받아둔
    //   버튼 노드는 DOM 에서 떨어져 클릭이 먹지 않는다. 매번 다시 찾는다.
    `const at=i=>document.querySelectorAll('#mvChannelList .mv-card')[i];
     at(0).click();
     await wait(50);
     const oneHint=document.querySelector('#mvLayoutGrid > .mv-hint');
     check(oneHint&&getComputedStyle(oneHint).gridColumnEnd==='-1',
       '1개 선택 상태의 배치 안내가 전체 너비가 아니다');
     at(1).click();
     await wait(50);
     check(document.querySelectorAll('#mvChosenList .mv-chosen-item').length===2,
       '고른 채널이 2개가 아니라 '+
       document.querySelectorAll('#mvChosenList .mv-chosen-item').length+'개');
     check(/2\\s*\\/\\s*9/.test(document.getElementById('mvChosenCount').textContent),
       '개수 표시 이상: '+document.getElementById('mvChosenCount').textContent);`,
  );

  await test(
    "고른 채널은 끌어서 순서를 바꾸고, 끄는 줄은 목록 밖으로 나가지 않으며 나머지 줄이 비켜 간다",
    `// ⚠ 예전에는 브라우저 기본 끌어 놓기라 복사본이 목록 밖까지 따라가고 나머지 줄은 제자리였다.
     const ids=()=>[...document.querySelectorAll('[data-mv-chosen]')].map(n=>n.dataset.mvChosen);
     // 뒤 검사들이 쓰는 상태(고른 채널·순서)를 끝에 그대로 돌려 둔다.
     const original=ids();
     const added=[];
     while(document.querySelectorAll('#mvChosenList .mv-chosen-item').length<3){
       const card=[...document.querySelectorAll('#mvChannelList .mv-card')].find(c=>!c.classList.contains('is-on'));
       card.click(); await wait(50);
       added.push(ids().find(id=>!original.includes(id)&&!added.includes(id)));
     }
     const before=ids();
     const list=document.getElementById('mvChosenList');
     const items=[...list.querySelectorAll('.mv-chosen-item')];
     const first=items[0], second=items[1];
     const r0=first.getBoundingClientRect(), r1=second.getBoundingClientRect(), lr=list.getBoundingClientRect();
     const ev=(type,y,target=first)=>target.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,
       pointerId:7,button:0,buttons:1,clientX:r0.left+40,clientY:y,isPrimary:true}));
     ev('pointerdown',r0.top+r0.height/2);
     ev('pointermove',r0.top+r0.height/2+2);
     check(!first.classList.contains('is-dragging'),'조금 움직였는데(4px 미만) 끌기가 시작됐다');
     // 둘째 줄 가운데를 넘어 끌면 둘째 줄이 위로 비켜 가고 순번이 바뀐다.
     ev('pointermove',r1.top+r1.height/2+6);
     check(first.classList.contains('is-dragging')&&list.classList.contains('is-sorting'),'끌기가 시작되지 않았다');
     check(/translateY\\(-/.test(second.style.transform),'둘째 줄이 위로 비켜 가지 않았다: '+second.style.transform);
     check(second.querySelector('.mv-chosen-rank').textContent==='메인'&&second.classList.contains('is-main'),
       '끄는 동안 순번이 따라 바뀌지 않았다');
     // 목록 밖(한참 아래)으로 끌어도 끄는 줄은 목록 아래 끝을 넘지 않는다.
     ev('pointermove',lr.bottom+400);
     const dragged=first.getBoundingClientRect();
     check(dragged.bottom<=lr.bottom+1,'끄는 줄이 목록 밖으로 나갔다: '+dragged.bottom+' > '+lr.bottom);
     ev('pointermove',r1.top+r1.height/2+6);
     ev('pointerup',r1.top+r1.height/2+6);
     await wait(30);
     const after=ids();
     check(after[0]===before[1]&&after[1]===before[0]&&after[2]===before[2],'순서가 바뀌지 않았다: '+after.join());
     check(!list.classList.contains('is-sorting')&&!list.querySelector('.is-dragging'),'끌기 표시가 남았다');
     check(document.querySelector('.mv-chosen-item').classList.contains('is-main'),'새 맨 위 줄이 메인으로 표시되지 않았다');
     // 끊긴 끌기(pointercancel)는 순서를 바꾸지 않는다.
     const again=document.querySelector('.mv-chosen-item');
     const a0=again.getBoundingClientRect();
     again.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,pointerId:8,button:0,buttons:1,clientX:a0.left+40,clientY:a0.top+5}));
     again.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,cancelable:true,pointerId:8,buttons:1,clientX:a0.left+40,clientY:a0.top+80}));
     again.dispatchEvent(new PointerEvent('pointercancel',{bubbles:true,pointerId:8}));
     await wait(30);
     check(ids().join()===after.join(),'끊긴 끌기가 순서를 바꿨다');
     check(document.querySelector('.mv-chosen-rank').textContent==='메인','끊긴 끌기 뒤 순번이 되돌아가지 않았다');
     check(!document.querySelector('.mv-chosen-item[draggable]'),'브라우저 기본 끌어 놓기가 남아 있다');
     // 원래대로: 더한 채널을 빼고 처음 두 줄 순서를 되돌린다.
     for(const id of added){document.querySelector('[data-mv-remove="'+id+'"]')?.click(); await wait(50);}
     if(ids().join()!==original.join()){
       const top=document.querySelectorAll('.mv-chosen-item');
       const t0=top[0].getBoundingClientRect(), t1=top[1].getBoundingClientRect();
       const pe=(type,y)=>top[0].dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:9,button:0,buttons:1,clientX:t0.left+40,clientY:y}));
       pe('pointerdown',t0.top+t0.height/2); pe('pointermove',t1.top+t1.height/2+6); pe('pointerup',t1.top+t1.height/2+6);
       await wait(30);
     }
     check(ids().join()===original.join(),'고른 채널을 원래대로 돌리지 못했다: '+ids().join());`,
  );

  await test(
    "채널을 고르고 풀 때 목록을 다시 그리지 않는다",
    `// ⚠ 예전에는 고를 때마다 renderList() 가 돌아 목록이 통째로 새로 그려졌다
     //   (API 재호출 + 깜빡임). 카드 노드가 그대로 살아 있어야 한다.
     // 앞선 검사에서 이미 고른 채널이 있을 수 있다. 안 고른 카드로 시작한다.
     const first=[...document.querySelectorAll('#mvChannelList .mv-card')]
       .find(c=>!c.classList.contains('is-on'))
       || document.querySelector('#mvChannelList .mv-card');
     const before=document.querySelectorAll('#mvChannelList .mv-card').length;
     let apiCalls=0;
     const realSend=chrome.runtime.sendMessage;
     chrome.runtime.sendMessage=(msg)=>{apiCalls++;return realSend(msg);};
     first.click();
     await wait(150);
     // 같은 노드가 문서에 그대로 남아 있어야 한다(다시 그리면 떨어져 나간다).
     check(first.isConnected,'카드 노드가 교체됐다(목록을 다시 그렸다)');
     check(document.querySelectorAll('#mvChannelList .mv-card').length===before,
       '카드 개수가 달라졌다');
     check(first.classList.contains('is-on'),'고른 표시가 안 붙었다');
     check(first.querySelector('.mv-card-picked svg'),'선택 overlay의 check가 없다');
     check(apiCalls===0,'고르는데 API 를 다시 불렀다('+apiCalls+'회)');
     // 다시 눌러 해제해도 마찬가지.
     first.click();
     await wait(150);
     check(first.isConnected,'해제 때 목록을 다시 그렸다');
     check(!first.classList.contains('is-on'),'해제 표시가 안 됐다');
     check(!first.querySelector('.mv-card-picked'),'선택됨 표시가 남았다');
     check(apiCalls===0,'해제하는데 API 를 불렀다');
     chrome.runtime.sendMessage=realSend;`,
  );

  await test(
    "2채널을 고르면 시작 버튼이 열리고 배치가 제시된다",
    `check(!document.getElementById('mvStart').disabled,'시작 버튼이 잠겨 있다');
     check(document.querySelectorAll('#mvLayoutGrid .mv-layout').length>0,'배치 없음');`,
  );

  await test(
    "9개를 채워도 선택한 카드는 유지되고 미선택 카드만 잠긴다",
    `document.querySelector('[data-mv-source="all"]').click();
     await wait(300);
     const box=document.getElementById('mvChannelList');
     const extras=[...box.querySelectorAll('.mv-card:not(.is-on)')].slice(0,7)
       .map(card=>card.dataset.mvPick);
     check(extras.length===7,'추가할 카드가 부족하다');
     for(const id of extras)box.querySelector('[data-mv-pick="'+id+'"]').click();
     check(document.getElementById('mvChosenCount').textContent.includes('9 / 9'),
       '9개 선택 상태가 아니다');
     for(const id of extras){
       const card=box.querySelector('[data-mv-pick="'+id+'"]');
       check(card.classList.contains('is-on')&&!card.disabled&&
         card.querySelector('.mv-card-picked'),'선택된 카드가 잠겼거나 overlay가 없다');
     }
     const unpicked=box.querySelector('.mv-card:not(.is-on)');
     check(unpicked?.disabled&&unpicked.classList.contains('is-limit')&&
       !unpicked.querySelector('.mv-card-picked'),
       '미선택 카드의 9/9 제한 표시가 올바르지 않다');
     for(const id of extras)box.querySelector('[data-mv-pick="'+id+'"]').click();
     check(document.getElementById('mvChosenCount').textContent.includes('2 / 9'),
       '추가한 카드 해제 후 2개로 돌아오지 않았다');
     document.querySelector('[data-mv-source="following"]').click();
     await wait(250);`,
  );

  await test(
    "세 목록(팔로잉·전용 팔로잉·검색)이 모두 채널을 불러온다",
    `for(const src of ['following','custom','search']){
       document.querySelector('[data-mv-source="'+src+'"]').click();
       if(src==='search'){
         const box=document.getElementById('mvSearch');
         box.value='테스트';
         box.dispatchEvent(new Event('input',{bubbles:true}));
       }
       await wait(400);
       const n=document.querySelectorAll('#mvChannelList .mv-card').length;
       check(n>0, src+' 목록이 비어 있다');
     }
     // 다시 팔로잉으로 돌려놓는다.
     document.querySelector('[data-mv-source="following"]').click();
     await wait(200);`,
  );

  await test(
    "선택 화면 검색은 스크롤로 다음 채널 페이지를 이어 붙인다",
    `document.querySelector('[data-mv-source="search"]').click();
     const input=document.getElementById('mvSearch');
     input.value='페이지';
     input.dispatchEvent(new Event('input',{bubbles:true}));
     const list=document.getElementById('mvChannelList');
     await wait(340);
     for(let i=0;i<6&&!window.__searchPageOffsets.includes(30);i++){
       list.scrollTop=list.scrollHeight;
       list.dispatchEvent(new Event('scroll'));
       await wait(100);
     }
     await wait(100);
     check(window.__searchPageOffsets.includes(30),
       '검색 다음 페이지(offset=30)를 요청하지 않았다: '+window.__searchPageOffsets);
     check(list.querySelectorAll('[data-mv-pick]').length===32,
       '검색 다음 페이지 카드가 이어지지 않았다: '+list.querySelectorAll('[data-mv-pick]').length);
     document.querySelector('[data-mv-source="following"]').click();
     await wait(200);`,
  );

  await test(
    "카드의 카테고리·태그 칩을 누르면 검색 탭에서 그 라이브를, 카테고리 검색은 카테고리 카드로 보인다",
    `document.querySelector('[data-mv-source="following"]').click();
     await wait(250);
     const list=document.getElementById('mvChannelList');
     const card=list.querySelector('[data-mv-pick="aaaa0000000000000000000000000001"]');
     const chip=card.querySelector('.mv-card-category-chip.is-filter');
     check(chip&&chip.dataset.mvFilterType==='GAME'&&chip.dataset.mvFilterId==='talk_game','카테고리 칩을 누를 수 없다');
     const chosenBefore=[...document.querySelectorAll('[data-mv-chosen]')].map(n=>n.dataset.mvChosen).join();
     chip.click();
     await wait(250);
     check(document.querySelector('[data-mv-source="search"]').getAttribute('aria-pressed')==='true','칩을 눌렀는데 검색 탭으로 가지 않았다');
     check([...document.querySelectorAll('[data-mv-chosen]')].map(n=>n.dataset.mvChosen).join()===chosenBefore,'칩을 눌렀는데 고른 채널이 바뀌었다: '+chosenBefore);
     const pill=document.getElementById('mvSearchFilter');
     check(!pill.hidden&&pill.textContent.includes('카테고리 · 게임'),'필터 표시가 없다: '+pill.textContent);
     const pressedMode=()=>document.querySelector('[data-mv-search-mode][aria-pressed="true"]')?.dataset.mvSearchMode;
     check(pressedMode()==='category','카테고리 칩인데 검색 종류가 카테고리가 아니다: '+pressedMode());
     check(list.querySelectorAll('[data-mv-pick]').length>=2&&list.textContent.includes('카테고리 방송 800'),'카테고리 라이브가 아니다: '+list.textContent);
     for(let i=0;i<6&&list.querySelectorAll('[data-mv-pick]').length<3;i++){
       list.scrollTop=list.scrollHeight;list.dispatchEvent(new Event('scroll'));await wait(120);
     }
     check(list.querySelectorAll('[data-mv-pick]').length===3&&window.__categoryCalls.some(q=>q.includes('concurrentUserCount=899')&&q.includes('liveId=801')),
       '카테고리 다음 묶음을 커서로 잇지 않았다: '+window.__categoryCalls);
     // 태그 칩
     document.querySelector('[data-mv-source="following"]').click();
     await wait(250);
     list.querySelector('[data-mv-pick="aaaa0000000000000000000000000001"] .mv-card-tag-chip[data-mv-filter-tag="태그1"]').click();
     await wait(250);
     check(pill.textContent.includes('태그 · #태그1')&&list.querySelector('[data-mv-pick="00000000000000000000000000000334"]'),
       '태그 칩: '+pill.textContent+' / '+list.textContent);
     check(pressedMode()==='channel','태그 칩인데 검색 종류가 채널·태그가 아니다: '+pressedMode());
     // 필터 해제 → 원래 검색
     pill.querySelector('[data-mv-filter-clear]').click();
     await wait(400);
     check(pill.hidden&&!list.querySelector('[data-mv-pick="00000000000000000000000000000334"]'),'필터를 풀지 않았다');
     // 방제 검색 → 방송 제목으로 찾은 라이브
     const input=document.getElementById('mvSearch');
     document.querySelector('[data-mv-search-mode="title"]').click();
     input.value='롤';input.dispatchEvent(new Event('input',{bubbles:true}));
     await wait(400);
     check(pressedMode()==='title'&&input.placeholder==='방송 제목으로 찾기'&&window.__titleSearch?.includes('롤')&&
       list.querySelector('[data-mv-pick="0000000000000000000000000000033e"]'),'방제 검색: '+list.textContent);
     // 카테고리 검색 → 카테고리 카드 → 누르면 그 카테고리 라이브
     document.querySelector('[data-mv-search-mode="category"]').click();
     input.value='게임';input.dispatchEvent(new Event('input',{bubbles:true}));
     await wait(400);
     const cats=[...list.querySelectorAll('[data-mv-category-pick]')];
     check(cats.length===2&&window.__categorySearch==='게임'&&input.placeholder==='카테고리 이름으로 찾기'&&
       document.getElementById('mvSort').closest('.mv-sort-row').hidden&&cats[0].querySelector('img'),
       '카테고리 카드가 아니다: '+list.textContent);
     check(cats[0].textContent.includes('게임 토크')&&cats[0].textContent.includes('게임'),'카테고리 카드 이름·종류');
     cats[0].click();
     await wait(250);
     check(pill.textContent.includes('카테고리 · 게임 토크')&&list.querySelectorAll('[data-mv-pick]').length>=2,'카테고리 카드를 눌러도 그 라이브가 아니다');
     pill.querySelector('[data-mv-filter-clear]').click();
     await wait(250);
     check(list.querySelectorAll('[data-mv-category-pick]').length===2,'필터를 풀면 카테고리 목록으로 돌아가야 한다');
     document.querySelector('[data-mv-search-mode="channel"]').click();
     input.value='';input.dispatchEvent(new Event('input',{bubbles:true}));
     await wait(350);
     document.querySelector('[data-mv-source="following"]').click();
     await wait(200);`,
  );

  await test(
    "다시보기 선택은 팔로잉·전체·채널 검색·보관함 경로를 제공한다",
    `const tabs=document.querySelectorAll('[data-mv-source]');
     const source='videos';
     window.localStore.cheeseVideoVaultActiveAccount='bbbb0000000000000000000000000001';
     window.localStore['cheeseVideoVault:bbbb0000000000000000000000000001']=[{
       videoNo:'902',title:'즐겨찾기 다시보기',thumb:'https://example.invalid/favorite.jpg',
       channelId:'aaaa0000000000000000000000000003',channelName:'채널셋',adult:true,
     }];
     document.querySelector('[data-mv-source="'+source+'"]').click();
     await wait(250);
     const list=document.getElementById('mvChannelList');
     let replay=list.querySelector('[data-mv-pick="video:101"]');
     check(replay,'팔로잉 다시보기가 선택 목록에 없다: '+list.textContent);
     check(replay.querySelector('.mv-card-live.is-replay')?.textContent==='다시보기',
       '다시보기 배지가 표시되지 않는다');
     check(replay.querySelector('.mv-card-viewers')===null,'다시보기에 라이브 시청자 수를 표시한다');
     check(list.scrollHeight>list.clientHeight&&window.__followingVideoCalls.length===1,
       '스크롤 전 팔로잉 첫 페이지가 충분히 길지 않거나 다음 페이지를 미리 요청했다');
     list.scrollTop=list.scrollHeight;list.dispatchEvent(new Event('scroll'));await wait(300);
     check(list.querySelector('[data-mv-pick="video:141"]'),
       '팔로잉 다시보기 다음 페이지가 스크롤 후 추가되지 않는다');
     check(window.__followingVideoCalls.length===2&&window.__followingVideoCalls[1]==='2103509840029549570',
       '팔로잉 다시보기 nextNo 커서가 그대로 전달되지 않는다: '+window.__followingVideoCalls.join(','));
     replay.click();
     check(document.querySelector('[data-mv-chosen="video:101"]'),'다시보기 슬롯 ID가 저장되지 않았다');
     document.querySelector('[data-mv-remove="video:101"]').click();
     document.querySelector('[data-mv-video-source="popular"]').click();await wait(200);
     check(list.querySelector('[data-mv-pick="video:201"]'),'인기 전체 다시보기가 없다');
     list.scrollTop=list.scrollHeight;list.dispatchEvent(new Event('scroll'));await wait(250);
     check(list.querySelector('[data-mv-pick="video:203"] .mv-card-live')?.textContent==='업로드',
       '인기 다음 페이지의 업로드 영상이 표시되지 않는다');
     check(window.__allVideoCalls.some(call=>call.sortType==='POPULAR'&&call.next),
       '인기 다시보기 다음 커서를 요청하지 않았다');
     document.querySelector('[data-mv-video-source="latest"]').click();await wait(200);
     check(list.querySelector('[data-mv-pick="video:202"]'),'최신 전체 다시보기가 없다');
     list.scrollTop=list.scrollHeight;list.dispatchEvent(new Event('scroll'));await wait(250);
     check(list.querySelector('[data-mv-pick="video:204"] .mv-card-live')?.textContent==='업로드',
       '최신 다음 페이지의 업로드 영상이 표시되지 않는다');
     const selectedSource=document.querySelector('[data-mv-video-source="latest"]');
     const selectedStyle=getComputedStyle(selectedSource);
     check(selectedStyle.color==='rgb(255, 255, 255)'&&
       selectedStyle.backgroundColor==='rgb(112, 80, 200)'&&
       selectedStyle.borderTopColor==='rgb(139, 107, 232)',
       '선택된 다시보기 소스 버튼의 보라색 대비가 적용되지 않는다');
     document.querySelector('[data-mv-video-source="favorites"]').click();await wait(100);
     const favorite=list.querySelector('[data-mv-pick="video:902"]');
     check(favorite?.querySelector('.mv-card-thumb.is-adult'),'보관함 다시보기 연령 제한 표시가 없다');
     document.querySelector('[data-mv-video-source="channel-search"]').click();
     const input=document.getElementById('mvVideoChannelSearchInput');input.value='채널';input.dispatchEvent(new Event('input',{bubbles:true}));
     await wait(350);
     const channel=document.querySelector('#mvVideoChannelPopover [data-mv-video-channel]');
     check(channel?.querySelector('img'),'채널 검색 팝오버에 프로필 이미지가 없다');
     check(channel?.querySelector('.mv-card-verified'),'채널 검색 팝오버에 파트너 배지가 없다');
     check(channel,'다시보기용 채널 검색 결과가 없다');channel.click();await wait(150);
     check(list.querySelector('[data-mv-pick="video:301"]'),'선택 채널의 다시보기가 없다');
     check(list.querySelector('[data-mv-pick="video:301"] .mv-card-name').textContent==='채널하나',
       '채널 다시보기 카드에서 채널 메타데이터를 잃었다');
     const channelVod=list.querySelector('[data-mv-pick="video:301"]');
     check(channelVod.querySelector('.mv-card-live-pv')?.textContent==='2.3만회 시청된 라이브'&&
       channelVod.querySelector('.mv-card-duration')?.textContent==='1:00:00',
       '다시보기 썸네일의 livePv/duration 정보가 없다');
     check(channelVod.querySelector('.mv-card-watch-timeline > span')?.style.width==='33.33%',
       '선택 페이지 다시보기 썸네일의 시청 위치 막대가 없다');
     check(channelVod.querySelector('.mv-card-video-info')?.textContent.includes('조회수 1,234회')&&
       /\\d{2}\\.\\d{2}/.test(channelVod.querySelector('.mv-card-video-info')?.textContent||''),
       '다시보기의 조회수·MM.DD 날짜가 채널명 아래에 없다');
     const selectedChannelTab=document.querySelector('[data-mv-video-channel-back]');
     check(selectedChannelTab.textContent.trim()==='선택한 채널 목록'&&selectedChannelTab.getAttribute('aria-pressed')==='true',
       '선택한 채널 다시보기 탭이 선택 상태로 표시되지 않는다');
     check(selectedChannelTab.hasAttribute('data-tooltip-icon-only')&&
       selectedChannelTab.querySelector('[data-tooltip-label]'),
       '문구가 보일 때는 툴팁을 숨기고 아이콘만 남을 때 표시하도록 지정하지 않았다');
     const channelSourceCell=document.querySelector('#mvVideoSources .mv-video-channel-source-cell');
     const channelTabRect=channelSourceCell.getBoundingClientRect();
     const selectedTabRect=selectedChannelTab.getBoundingClientRect();
     check(document.getElementById('mvVideoSources').children.length===6&&
       channelSourceCell.children.length===2&&Math.abs(channelTabRect.top-selectedTabRect.top)<1,
       '선택 채널 탭이 채널 검색과 같은 그리드 셀에 배치되지 않았다');
     const sourceGrid=document.getElementById('mvVideoSources');
     const sourceGridWidth=sourceGrid.style.width;
     sourceGrid.style.width='600px';
     check(getComputedStyle(selectedChannelTab.querySelector('.mv-video-channel-selected-label')).display==='none',
       '좁은 채널 검색 셀에서 선택 채널 탭의 텍스트 대신 아이콘을 표시하지 않는다');
     const setupTooltip=document.getElementById('mvTooltip');
     selectedChannelTab.dispatchEvent(new PointerEvent('pointerover',{bubbles:true}));
     check(!setupTooltip.hidden,'아이콘만 남은 선택 채널 버튼에 툴팁을 표시하지 않는다');
     sourceGrid.style.width='700px';window.dispatchEvent(new Event('resize'));
     check(setupTooltip.hidden,'문구가 보이는 선택 채널 버튼에 중복 툴팁을 표시한다');
     sourceGrid.style.width=sourceGridWidth;
     document.querySelector('[data-mv-video-source="channel-search"]').click();await wait(100);
     check(!document.getElementById('mvVideoChannelSearch').hidden,
       '채널 검색 탭으로 돌아오지 못했다');
     selectedChannelTab.click();await wait(150);
     check(list.querySelector('[data-mv-pick="video:301"]'),
       '선택한 채널 목록 탭으로 돌아왔을 때 선택한 채널을 유지하지 못했다');
     document.querySelector('[data-mv-video-source="channel-search"]').click();
     const returnInput=document.getElementById('mvVideoChannelSearchInput');
     returnInput.value='채널';returnInput.dispatchEvent(new Event('input',{bubbles:true}));await wait(350);
     check(!document.getElementById('mvVideoChannelPopover').hidden&&
       document.querySelector('#mvVideoChannelPopover [data-mv-video-channel]'),
       '선택한 채널 목록을 거친 뒤 채널 검색 팝오버가 다시 열리지 않는다');
     document.querySelector('[data-mv-video-source="platter-search"]').click();
     check(document.getElementById('mvVideoRerankSearchInput').value==='',
       '채널 검색어가 치즈 플래터 재정렬 검색칸으로 복사된다');
     const rerankControls=document.querySelector('[data-mv-video-rerank-controls="setup"]');
     check(rerankControls.querySelector('[data-video-search-trigger="sort"].cheese-search-sort-trigger')&&
       rerankControls.querySelector('[data-video-search-trigger="time"]')&&
       !rerankControls.querySelector('.cheese-search-options'),
       '다시보기 검색 정렬·길이 고르기가 표시되지 않는다(예전 재정렬 설정은 없어야 한다)');
     checkVideoSearchAlignment(rerankControls,document.getElementById('mvVideoRerankSearchInput'));
     const rerankInput=document.getElementById('mvVideoRerankSearchInput');rerankInput.value='검색어';rerankInput.dispatchEvent(new Event('input',{bubbles:true}));await wait(350);
     const rerankCard=list.querySelector('[data-mv-pick="video:901"]');
     check(rerankCard?.querySelector('.mv-card-live')?.textContent==='업로드',
       '치즈 플래터 재정렬 검색 결과의 업로드 표시가 없다');
     check(rerankCard.querySelector('.mv-card-live-pv')?.textContent==='1.2만회 시청된 라이브'&&
       rerankCard.querySelector('.mv-card-duration')?.textContent==='7:46'&&
       rerankCard.querySelector('.mv-card-video-info')?.textContent.includes('조회수 500회'),
       '재정렬 다시보기 카드의 조회수·livePv·duration 지표가 누락됐다');
     const badgeRow=rerankCard.querySelector('.mv-card-badge-row');
     check(badgeRow?.children[0]?.classList.contains('mv-card-live')&&
       badgeRow.children[1]?.classList.contains('mv-card-live-pv'),
       '실시간 시청 수 배지가 다시보기 배지 바로 옆에 배치되지 않았다');
     check(getComputedStyle(rerankCard.querySelector('.mv-card-live-pv')).fontWeight==='700'&&
       getComputedStyle(rerankCard.querySelector('.mv-card-duration')).fontWeight==='700',
       '다시보기 livePv 또는 재생 시간 글꼴 굵기가 700이 아니다');
     check(Number(getComputedStyle(document.getElementById('mvVideoRerankSearch')).zIndex)>
       Number(getComputedStyle(rerankCard.querySelector('.mv-card-badge-row')).zIndex),
       '재정렬 컨트롤 영역이 썸네일 배지보다 위 레이어에 있지 않는다');
     check(window.__videoSearch.at(-1).includes('sort=RELEVANCE_DESC')&&window.__videoSearch.at(-1).includes('playTime=ALL'),
       '다시보기 검색이 기본 정렬·길이(관련순·전체)로 v2 API 를 부르지 않는다');
     const sortTrigger=rerankControls.querySelector('[data-video-search-trigger="sort"]');
     sortTrigger.click();
     check(!rerankControls.querySelector('[data-video-search-picker="sort"] .cheese-search-sort-menu').hidden,
       '정렬 메뉴가 열리지 않는다');
     rerankControls.querySelector('[data-video-search-sort="PLAY_COUNT_DESC"]').click();await wait(200);
     check(sortTrigger.textContent.trim()==='재생수순'&&sortTrigger.classList.contains('is-filtered'),'정렬 선택이 반영되지 않는다');
     check(window.__videoSearch.at(-1).includes('sort=PLAY_COUNT_DESC'),'정렬을 바꾸면 서버에 다시 묻지 않는다');
     check(list.querySelector('.mv-cards [data-mv-pick="video:902"]')===list.querySelector('.mv-cards').firstElementChild,
       '정렬 변경 뒤 서버가 준 순서로 카드가 다시 그려지지 않는다');
     check(window.localStore.cheeseVideoSearchOptions?.sort==='PLAY_COUNT_DESC','고른 정렬을 기억하지 않는다');
     const sortMenu=rerankControls.querySelector('[data-video-search-picker="sort"] .cheese-search-sort-menu');
     const pickedProbe=document.createElement('span');pickedProbe.className='mv-card-picked';
     rerankCard.querySelector('.mv-card-thumb').appendChild(pickedProbe);
     check(Number(getComputedStyle(sortMenu).zIndex)>
       Number(getComputedStyle(pickedProbe).zIndex),
       '정렬 팝오버가 선택됨 배지보다 위에 표시되지 않는다');
     pickedProbe.remove();
     const timeTrigger=rerankControls.querySelector('[data-video-search-trigger="time"]');
     timeTrigger.click();
     rerankControls.querySelector('[data-video-search-time="OVER_3_HOURS"]').click();await wait(200);
     check(timeTrigger.textContent.trim()==='3시간 이상'&&window.__videoSearch.at(-1).includes('playTime=OVER_3_HOURS'),
       '영상 길이를 고르면 그 길이로 다시 묻지 않는다');
     window.localStore.cheeseVideoSearchOptions={sort:'RELEVANCE_DESC',playTime:'ALL'};
     check(document.querySelector('[data-mv-video-source="popular"]').dataset.tooltip==='모든 방송에서 인기 정렬',
       '인기 정렬 툴팁 설명이 없다');
     document.querySelector('[data-mv-source="following"]').click();await wait(150);`,
  );

  await test(
    "배치 미리보기가 버튼 밖으로 삐져나가지 않는다",
    `// ⚠ 가로로 긴 배치(오른쪽 1 은 3.56:1)는 width:100% + aspect-ratio 로 두면
     //   버튼 폭을 넘어 밖으로 나간다(실측: 87px 버튼 안에 149px).
     for(const btn of document.querySelectorAll('#mvLayoutGrid .mv-layout')){
       const br=btn.getBoundingClientRect();
       const pv=btn.querySelector('.mv-layout-preview').getBoundingClientRect();
       check(pv.right<=br.right+1 && pv.left>=br.left-1 && pv.bottom<=br.bottom+1,
         btn.dataset.mvLayout+' 미리보기가 버튼 밖으로 나갔다: 버튼 '+
         Math.round(br.width)+'x'+Math.round(br.height)+' / 미리보기 '+
         Math.round(pv.width)+'x'+Math.round(pv.height));
     }`,
  );

  await test(
    "배치 미리보기가 실제 적용될 트랙 계산을 그대로 쓴다",
    `const L=window.CheeseMultiviewLayouts;
     const previews=[...document.querySelectorAll('#mvLayoutGrid .mv-layout')];
     check(previews.length>0,'미리보기가 없다');
     for(const p of previews){
       const id=p.dataset.mvLayout;
       const layout=L.layoutById(id);
       // 미리보기는 고르기·시청 화면 모두 previewGrid 한 곳에서 계산한다(16:9 트랙, 빈 칸 채팅,
       // '채팅 위 1' 손잡이 열 포함).
       const box=p.querySelector('.mv-layout-preview');
       const want=L.previewGrid(layout).columns;
       // 브라우저가 fr 값을 반올림해 다시 쓰므로(1.777778fr → 1.77778fr) 숫자로 비교한다.
       const nums=(v)=>String(v).trim().split(/\\s+/).map(x=>parseFloat(x));
       const got=nums(box.style.gridTemplateColumns), exp=nums(want);
       const same=got.every(Number.isFinite)&&exp.every(Number.isFinite)
         ? got.length===exp.length&&got.every((n,i)=>Math.abs(n-exp[i])<0.001)
         : box.style.gridTemplateColumns.replace(/\\s+/g,'')===want.replace(/\\s+/g,'');
       check(same,
         id+' 미리보기 열이 실제와 다르다: '+box.style.gridTemplateColumns+' vs '+want);
       // 행도 반영돼야 한다(예전에는 열만 썼다).
       check(box.style.gridTemplateRows,id+' 미리보기에 행이 없다');
     }`,
  );

  await test(
    "고른 채널을 모두 비우면 선택 표시와 시작 상태가 초기화된다",
    `const clear=document.getElementById('mvChosenClear');
     check(clear&&!clear.disabled,'선택 중인데 모두 비우기 버튼이 비활성화됐다');
     clear.click();
     check(document.querySelectorAll('#mvChosenList .mv-chosen-item').length===0,
       '고른 채널 목록이 비워지지 않았다');
     check(document.getElementById('mvChosenCount').textContent.includes('0 / 9'),
       '개수 표시가 0으로 갱신되지 않았다');
     check(document.getElementById('mvStart').disabled,'채널이 없는데 시작 버튼이 활성화됐다');
     check(clear.disabled,'비운 뒤 모두 비우기 버튼이 비활성화되지 않았다');
     document.querySelector('[data-mv-source="following"]').click();
     await wait(250);
     const cards=[...document.querySelectorAll('#mvChannelList .mv-card')].slice(0,2);
     check(cards.length===2,'선택 복구용 채널 카드가 부족하다');
     cards.forEach(card=>card.click());
     check(document.querySelectorAll('#mvChosenList .mv-chosen-item').length===2,
       '모두 비운 뒤 채널을 다시 선택할 수 없다');`,
  );

  await test(
    "선택 화면 옵션은 토글·접이식 설명을 쓰고 시작 음량 입력을 동기화한다",
    `const quality=document.getElementById('mvMainHighQuality');
     const chat=document.getElementById('mvStartWithoutChat');
     const mute=document.getElementById('mvStartMainMuted');
     check([quality,chat,mute].every(input=>input?.getAttribute('role')==='switch'),
       '화질·채팅·메인 오디오 옵션이 토글로 표시되지 않는다');
     for(const id of ['mvMainQualityNote','mvStartWithoutChatNote','mvStartMainMutedNote'])
       check(document.getElementById(id).hidden,'옵션 설명이 처음부터 펼쳐져 있다: '+id);
     const info=document.querySelector('[data-mv-option-note="mvMainQualityNote"]');
     info.click();
     check(!document.getElementById('mvMainQualityNote').hidden&&info.getAttribute('aria-expanded')==='true',
       '정보 버튼으로 설명을 펼치지 못했다');
     info.click();
     check(document.getElementById('mvMainQualityNote').hidden,'정보 버튼으로 설명을 접지 못했다');
     const range=document.getElementById('mvStartMainVolumeRange');
     const number=document.getElementById('mvStartMainVolumeNumber');
     const control=document.getElementById('mvStartMainVolumeControl');
     check(range&&number&&!control.hidden,'메인 음량 설정이 기본 표시되지 않는다');
     check(document.querySelector('label[for="mvStartMainVolumeRange"]').textContent.includes('모든 채널'),
       '시작 음량 설정이 모든 채널에 적용됨을 표시하지 않는다');
     number.value='37';number.dispatchEvent(new Event('input',{bubbles:true}));
     check(range.value==='37','숫자 입력이 슬라이더에 반영되지 않았다');
     range.value='42';range.dispatchEvent(new Event('input',{bubbles:true}));
     check(number.value==='42','슬라이더가 숫자 입력에 반영되지 않았다');
     mute.checked=true;mute.dispatchEvent(new Event('change',{bubbles:true}));
     check(control.hidden,'메인 음소거가 켜졌는데 시작 음량 옵션이 보인다');
     mute.checked=false;mute.dispatchEvent(new Event('change',{bubbles:true}));
     check(!control.hidden,'메인 음소거를 끈 뒤 시작 음량 옵션이 나타나지 않는다');`,
  );

  await test(
    "시작하면 구성을 넘기고 시청 화면을 새 탭으로 연다",
    `const startMuted=document.getElementById('mvStartMainMuted');
     check(startMuted&&!startMuted.checked,'메인 음소거 시작 기본값이 켜져 있다');
     const startVolume=document.getElementById('mvStartMainVolumeNumber');
     startVolume.value='37';startVolume.dispatchEvent(new Event('input',{bubbles:true}));
     startMuted.checked=true;
     startMuted.dispatchEvent(new Event('change',{bubbles:true}));
     check(document.getElementById('mvStartMainVolumeControl').hidden,
       '음소거 시작일 때 시작 음량 옵션이 숨겨지지 않았다');
     document.getElementById('mvStart').click();
     await wait(200);
     // 고정 키가 아니라 탭마다 다른 id 로 저장돼야 한다.
     const keys=Object.keys(window.sessionStore)
       .filter(k=>k.startsWith('cheeseMultiviewSetup:'));
     check(keys.length===1,'세션 키가 1개가 아니라 '+keys.length+'개');
     check(!window.sessionStore['cheeseMultiviewSetup'],
       '고정 키에 저장됐다(탭끼리 덮어쓴다)');
     const setup=window.sessionStore[keys[0]];
     check(setup.chosen.length===2,'넘긴 채널이 2개가 아니다');
     check(setup.mainHighQuality===false&&setup.chatEnabled===true,
       '저장된 기본 선택 옵션이 handoff에 정확히 반영되지 않았다');
     check(setup.startMainMuted===true,'메인 음소거 시작을 handoff에 담지 않았다');
     check(setup.startMainVolume===0.37,'메인 채널 시작 음량을 handoff에 담지 않았다');
     check(setup.layoutId,'배치가 비어 있다');
     // 치지직이 확장 페이지 안 iframe 을 막아, 시청 화면은 배경 스크립트가 치지직 페이지
     // 위 팝업 창으로 연다. 확장 시청 탭은 열지 않는다.
     check(window.openedTabs.length===0,'확장 시청 탭을 열었다');
     check((window.hostOpens||[]).length===1,'멀티뷰 창을 열지 않았다');
     const id=window.hostOpens[0].setupId;
     check(['light','dark'].includes(window.hostOpens[0].theme),'테마를 넘기지 않았다');
     check(id && keys[0]==='cheeseMultiviewSetup:'+id,
       'setup id 와 저장 키가 다르다: '+id+' / '+keys[0]);
     window.__handoffId=id;`,
  );

  await test(
    "같은 구성이 이미 실행 중이면 다시 불러오지 않고 취소·멀티뷰 이동을 묻는다",
    `const dialog=document.getElementById('mvRunningDialog');
     const start=document.getElementById('mvStart');
     const opensBefore=(window.hostOpens||[]).length;
     window.__runningHost={tabId:7,windowId:2,setupId:window.__handoffId};
     const saved=JSON.stringify(window.sessionStore['cheeseMultiviewSetup:'+window.__handoffId]);
     start.click();
     await wait(100);
     check(dialog.open,'같은 구성인데 확인 창이 뜨지 않았다');
     check(dialog.textContent.includes('같은 구성의 멀티뷰가 실행 중입니다'),'확인 창 문구가 없다');
     const buttons=[...dialog.querySelectorAll('button')].map(b=>b.textContent.trim());
     check(buttons.join(',')==='취소,멀티뷰 이동','버튼이 취소·멀티뷰 이동이 아니다: '+buttons);
     dialog.querySelector('button[value="cancel"]').click();
     await wait(50);
     check(!dialog.open&&(window.hostOpens||[]).length===opensBefore&&!(window.hostFocuses||[]).length,
       '취소했는데 멀티뷰를 열거나 옮겼다');
     check(JSON.stringify(window.sessionStore['cheeseMultiviewSetup:'+window.__handoffId])===saved,
       '실행 중인 구성 저장값을 덮어썼다');
     start.click();
     await wait(100);
     dialog.querySelector('button[value="move"]').click();
     await wait(50);
     check(!dialog.open&&window.hostFocuses?.length===1&&window.hostFocuses[0].tabId===7,
       '멀티뷰 이동을 눌렀는데 그 탭으로 옮기지 않았다');
     check((window.hostOpens||[]).length===opensBefore,'멀티뷰 이동인데 새로 불러왔다');
     // 배치가 다르면 같은 구성이 아니다 → 멀티뷰 탭 추가 안내(부담·겹치는 채널, 탭이 하나면 '기존 멀티뷰 바꾸기').
     document.querySelector('[data-mv-layout]:not(.is-on)').click();
     start.click();
     await wait(150);
     const multi=document.getElementById('mvMultiTabDialog');
     check(!dialog.open&&multi.open,'구성이 다른데 멀티뷰 탭 추가 안내가 뜨지 않았다');
     check(!document.getElementById('mvMultiTabLoad').hidden&&multi.textContent.includes('PC·네트워크 환경에 따라'),'부담 안내가 없다');
     const dupText=document.getElementById('mvMultiTabDup');
     check(!dupText.hidden&&dupText.textContent.includes('다른 멀티뷰 탭에서 이미 시청 중인 채널이 있습니다'),'겹치는 채널 안내가 없다: '+dupText.textContent);
     const multiButtons=[...multi.querySelectorAll('button')].filter(b=>!b.hidden).map(b=>b.textContent.trim());
     check(multiButtons.join(',')==='취소,기존 멀티뷰 바꾸기,새 탭으로 열기','버튼: '+multiButtons);
     multi.querySelector('button[value="replace"]').click();
     await wait(100);
     check((window.hostOpens||[]).length===opensBefore+1&&window.hostOpens.at(-1).reuseTabId===7,
       '기존 멀티뷰 바꾸기인데 그 탭(reuseTabId)으로 열지 않았다: '+JSON.stringify(window.hostOpens.at(-1)));
     start.click();
     await wait(150);
     multi.querySelector('button[value="open"]').click();
     await wait(100);
     check((window.hostOpens||[]).length===opensBefore+2&&!('reuseTabId' in window.hostOpens.at(-1)),'새 탭으로 열기인데 기존 탭을 지정했다');
     start.click();
     await wait(150);
     multi.querySelector('button[value="cancel"]').click();
     await wait(80);
     check((window.hostOpens||[]).length===opensBefore+2,'취소했는데 열었다');
     // 멀티뷰가 둘 이상이면 어느 탭을 바꿀지 모르므로 '기존 멀티뷰 바꾸기'는 없다. 겹치는 채널이 없으면 그 안내도 없다.
     window.sessionStore['cheeseMultiviewSetup:other-tab']={chosen:[{channelId:'ffff0000000000000000000000000009',channelName:'다른채널'}]};
     window.__runningHosts=[{tabId:8,windowId:2,setupId:'other-tab'},{tabId:9,windowId:2,setupId:'other-tab'}];
     start.click();
     await wait(150);
     check(multi.open&&document.getElementById('mvMultiTabReplace').hidden&&document.getElementById('mvMultiTabDup').hidden,
       '탭이 둘 이상이면 바꾸기 버튼이 없고, 겹치지 않으면 겹침 안내가 없다');
     multi.querySelector('button[value="cancel"]').click();
     await wait(50);
     window.__runningHosts=null;
     window.__runningHost=null;`,
  );

  // 편집 창 모습 확인용(MV_SHOT=폴더 일 때만). 대칭 5칸(위 2 + 아래 3)을 그려 찍고 닫는다.
  if (process.env.MV_SHOT) {
    await evaluate(`(()=>{document.getElementById('mvCustomLayoutNew').click();
      const dialog=document.getElementById('mvCustomLayoutDialog');
      dialog.querySelector('[data-mv-custom-size="cols:1"]').click();dialog.querySelector('[data-mv-custom-size="cols:1"]').click();
      const grid=document.getElementById('mvCustomGrid');
      const at=(r,c)=>{const b=grid.getBoundingClientRect();return {clientX:b.left+(c+0.5)*b.width/6,clientY:b.top+(r+0.5)*b.height/2};};
      const fire=(t,pt)=>grid.dispatchEvent(new PointerEvent(t,{bubbles:true,button:0,pointerId:1,...pt}));
      const drag=(a,b)=>{fire('pointerdown',at(...a));fire('pointermove',at(...b));fire('pointerup',at(...b));};
      drag([0,0],[0,2]);drag([0,3],[0,5]);drag([1,0],[1,1]);drag([1,2],[1,3]);drag([1,4],[1,5]);
      fire('pointerdown',at(1,2));fire('pointerup',at(1,2));
      dialog.querySelector('[data-mv-custom-chattop-add]').click();
      document.getElementById('mvCustomLayoutName').value='대칭 2+3';return true;})()`);
    await evaluate("new Promise(r=>setTimeout(r,100))");
    const box = await evaluate("(()=>{const b=document.getElementById('mvCustomLayoutDialog').getBoundingClientRect();return {x:b.left,y:b.top,width:b.width,height:b.height};})()");
    const shot = await command("Page.captureScreenshot", { format: "png", clip: { ...box, scale: 1 } });
    require("node:fs").writeFileSync(require("node:path").join(process.env.MV_SHOT, "custom-layout-editor.png"), Buffer.from(shot.data, "base64"));
    await evaluate("document.querySelector('[data-mv-custom-close]').click(); true");
  }

  // 기본 배치 설정 창 모습 확인용(MV_SHOT=폴더 일 때만).
  if (process.env.MV_SHOT) {
    const head = await evaluate("(()=>{const b=document.querySelector('.mv-layout-pick').getBoundingClientRect();return {x:b.left,y:b.top,width:b.width,height:Math.min(80,b.height)};})()");
    const headShot = await command("Page.captureScreenshot", { format: "png", clip: { ...head, scale: 1 } });
    require("node:fs").writeFileSync(require("node:path").join(process.env.MV_SHOT, "layout-pick-head.png"), Buffer.from(headShot.data, "base64"));
    await evaluate(`(()=>{document.getElementById('mvLayoutPrefsOpen').click();
      const d=document.getElementById('mvLayoutPrefsDialog');
      const ids=[...d.querySelectorAll('[data-mv-layout-prefs-toggle]')].map(b=>b.dataset.mvLayoutPrefsToggle);
      d.querySelector('[data-mv-layout-prefs-toggle="'+ids[1]+'"]').click();
      d.querySelector('[data-mv-layout-prefs-default="'+ids[2]+'"]').click();return true;})()`);
    await evaluate("new Promise(r=>setTimeout(r,150))");
    const box = await evaluate("(()=>{const b=document.getElementById('mvLayoutPrefsDialog').getBoundingClientRect();return {x:b.left,y:b.top,width:b.width,height:b.height};})()");
    const shot = await command("Page.captureScreenshot", { format: "png", clip: { ...box, scale: 1 } });
    require("node:fs").writeFileSync(require("node:path").join(process.env.MV_SHOT, "layout-prefs.png"), Buffer.from(shot.data, "base64"));
    await evaluate("(async()=>{const d=document.getElementById('mvLayoutPrefsDialog');d.querySelector('[data-mv-layout-prefs-reset]').click();await new Promise(r=>setTimeout(r,60));d.querySelector('[data-mv-layout-prefs-close]').click();return true})()");
  }

  await test(
    "기본 배치 설정: 채널 수마다 배치를 숨기고 기본 배치를 정하면 목록과 채널 수 변경에 따른다",
    `const count=Number(document.getElementById('mvChosenCount').textContent.split('/')[0]);
     check(count>=2&&count<=8,'고른 채널 수: '+count);
     // 배치 머리 버튼 셋: 글자가 줄바꿈되지 않는다(기본 배치 설정은 톱니 아이콘 + 툴팁).
     const headButtons=[...document.querySelectorAll('.mv-layout-pick-head button:not([hidden])')];
     check(headButtons.length>=2&&headButtons.every(b=>b.getBoundingClientRect().height<30)&&
       document.querySelector('.mv-layout-pick-head > strong').getBoundingClientRect().height<24&&
       document.getElementById('mvLayoutPrefsOpen').dataset.tooltip==='기본 배치 설정',
       '배치 머리 버튼이 한 줄로: '+headButtons.map(b=>Math.round(b.getBoundingClientRect().height)).join(','));
     document.getElementById('mvLayoutPrefsOpen').click();
     const dlg=document.getElementById('mvLayoutPrefsDialog');
     check(dlg.open&&dlg.querySelector('[data-mv-layout-prefs-count="'+count+'"]')?.getAttribute('aria-pressed')==='true',
       '지금 채널 수 탭으로 열린다');
     const cards=()=>[...dlg.querySelectorAll('.mv-layout-prefs-card')];
     check(cards().length===window.CheeseMultiviewLayouts.layoutsFor(count,{all:true}).length,'그 채널 수의 배치 전부');
     // 숨기기: 지금 고른 배치가 아닌 첫 기본 배치
     const current=document.querySelector('#mvLayoutGrid .mv-layout.is-on')?.dataset.mvLayout;
     const hideId=[...dlg.querySelectorAll('[data-mv-layout-prefs-toggle]')].map(b=>b.dataset.mvLayoutPrefsToggle).find(id=>id!==current);
     dlg.querySelector('[data-mv-layout-prefs-toggle="'+hideId+'"]').click();
     await wait(40);
     check(window.localStore.cheeseMultiviewLayoutPrefs?.hidden?.includes(hideId)&&!document.querySelector('#mvLayoutGrid [data-mv-layout="'+hideId+'"]'),
       '숨긴 배치는 배치 목록에서 빠진다: '+JSON.stringify(window.localStore.cheeseMultiviewLayoutPrefs));
     check(dlg.querySelector('[data-mv-layout-prefs-toggle="'+hideId+'"]').closest('.mv-layout-prefs-card').classList.contains('is-off'),'카드는 흐리게');
     // 기본 배치: 숨긴 배치를 기본으로 고르면 다시 보인다
     dlg.querySelector('[data-mv-layout-prefs-default="'+hideId+'"]').click();
     await wait(40);
     const prefs=window.localStore.cheeseMultiviewLayoutPrefs;
     check(prefs.defaults[count]===hideId&&!prefs.hidden.includes(hideId)&&document.querySelector('#mvLayoutGrid [data-mv-layout="'+hideId+'"]'),
       '기본 배치로 고르면 다시 보이고 저장: '+JSON.stringify(prefs));
     check(document.getElementById('mvLayoutPrefsSummary').textContent.includes('기본 배치')&&dlg.querySelector('[data-mv-layout-prefs-auto]'),'요약과 자동으로 버튼');
     // 마지막 하나는 숨길 수 없다
     for(const b of [...dlg.querySelectorAll('[data-mv-layout-prefs-toggle][aria-pressed="true"]')]){
       if(!b.disabled&&dlg.querySelectorAll('[data-mv-layout-prefs-toggle][aria-pressed="true"]').length>1){
         dlg.querySelector('[data-mv-layout-prefs-toggle="'+b.dataset.mvLayoutPrefsToggle+'"]').click();await wait(20);}
     }
     const still=[...dlg.querySelectorAll('[data-mv-layout-prefs-toggle][aria-pressed="true"]')];
     check(still.length===1&&still[0].disabled,'마지막 하나는 숨길 수 없다');
     check(!window.localStore.cheeseMultiviewLayoutPrefs.defaults[count]||window.localStore.cheeseMultiviewLayoutPrefs.defaults[count]===still[0].dataset.mvLayoutPrefsToggle,
       '기본 배치를 숨기면 기본도 풀린다');
     // 되돌리기
     dlg.querySelector('[data-mv-layout-prefs-reset]').click();
     await wait(40);
     check(!window.localStore.cheeseMultiviewLayoutPrefs.hidden.length&&!window.localStore.cheeseMultiviewLayoutPrefs.defaults[count],
       '이 채널 수 되돌리기: '+JSON.stringify(window.localStore.cheeseMultiviewLayoutPrefs));
     dlg.querySelector('[data-mv-layout-prefs-close]').click();
     check(!dlg.open,'닫기');`,
  );

  await test(
    "내 배치: 끌어서 칸을 만들고 저장하면 배치 목록 '내 배치'에 나오고, 시작 구성에 모양을 담는다",
    `const count=Number(document.getElementById('mvChosenCount').textContent.split('/')[0]);
     check(count>=2&&count<=8,'고른 채널 수: '+count);
     document.getElementById('mvCustomLayoutNew').click();
     const dialog=document.getElementById('mvCustomLayoutDialog');
     check(dialog.open&&document.getElementById('mvCustomLayoutTitle').textContent==='내 배치 만들기','편집기가 열리지 않았다');
     const grid=document.getElementById('mvCustomGrid');
     dialog.querySelector('[data-mv-custom-size="cols:-1"]').click();
     dialog.querySelector('[data-mv-custom-size="rows:1"]').click();
     check(document.getElementById('mvCustomCols').textContent==='3'&&document.getElementById('mvCustomRows').textContent==='3','격자 크기 3×3');
     const at=(r,c)=>{const b=grid.getBoundingClientRect();return {clientX:b.left+(c+0.5)*b.width/3,clientY:b.top+(r+0.5)*b.height/3};};
     const fire=(type,pt)=>grid.dispatchEvent(new PointerEvent(type,{bubbles:true,button:0,pointerId:1,...pt}));
     const drag=(from,to)=>{fire('pointerdown',at(...from));fire('pointermove',at(...to));fire('pointerup',at(...to));};
     drag([0,0],[0,1]);
     const singles=[[0,2],[1,0],[1,1],[1,2],[2,0],[2,1],[2,2]];
     for(let i=0;i<count-1;i++)drag(singles[i],singles[i]);
     const labels=[...grid.querySelectorAll('[data-mv-custom-slot]')].map(n=>n.textContent);
     check(labels[0]==='메인'&&labels.length===count,'끌어서 칸 만들기(처음이 메인): '+labels);
     drag([0,0],[1,0]);
     check(grid.querySelectorAll('[data-mv-custom-slot]').length===count,'이미 있는 칸에 겹치게 끌었는데 칸을 만들었다');
     const status=document.getElementById('mvCustomLayoutStatus').textContent;
     check(status.includes('채널 '+count+'개 배치'),'상태 안내: '+status);
     fire('pointerdown',at(0,2));fire('pointerup',at(0,2));
     check(grid.querySelector('.mv-custom-slot.is-selected')?.dataset.mvCustomSlot==='a'&&
       grid.querySelectorAll('.mv-custom-slot.is-selected [data-mv-custom-handle]').length===4,'칸을 누르면 고르고 모서리 손잡이 넷');
     dialog.querySelector('[data-mv-custom-tool="main"]').click();
     check(grid.querySelector('[data-mv-custom-slot="m"]').style.gridArea.startsWith('1 / 3'),'메인으로 바꾸기: '+grid.querySelector('[data-mv-custom-slot="m"]').style.gridArea);
     // 옮기기·크기: 빈 격자에 칸 둘을 만들고 끌어 본다(검사 뒤 원래 칸으로 되돌린다).
     const snapshot=[...grid.querySelectorAll('[data-mv-custom-slot]')].map(n=>n.dataset.mvCustomSlot+'@'+n.style.gridArea).join();
     dialog.querySelector('[data-mv-custom-tool="clear"]').click();
     drag([0,0],[0,0]);drag([2,2],[2,2]);
     const areaOf=(slot)=>grid.querySelector('[data-mv-custom-slot="'+slot+'"]').style.gridArea;
     drag([0,0],[1,1]);
     check(areaOf('m').startsWith('2 / 2'),'칸을 끌면 같은 크기로 옮긴다: '+areaOf('m'));
     fire('pointerdown',at(1,1));fire('pointermove',at(2,2));
     check(grid.querySelector('.mv-custom-pick.is-invalid'),'다른 칸과 겹치는 자리는 빨갛게');
     fire('pointerup',at(2,2));
     check(areaOf('m').startsWith('2 / 2'),'겹치는 자리에 놓으면 그대로 둔다');
     check(grid.querySelector('.mv-custom-slot.is-selected')?.dataset.mvCustomSlot==='m','옮긴 칸은 고른 채로 둔다');
     const se=grid.querySelector('[data-mv-custom-slot="m"] [data-mv-custom-handle="se"]');
     se.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,pointerId:1,...at(1,1)}));
     fire('pointermove',at(2,1));
     check(grid.querySelector('.mv-custom-pick span')?.textContent==='1×2','끄는 동안 크기를 보인다: '+grid.querySelector('.mv-custom-pick span')?.textContent);
     fire('pointerup',at(2,1));
     check(areaOf('m')==='2 / 2 / 4 / 3','오른쪽 아래 손잡이로 크기를 바꾼다: '+areaOf('m'));
     const nw=grid.querySelector('[data-mv-custom-slot="m"] [data-mv-custom-handle="nw"]');
     nw.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,pointerId:1,...at(1,1)}));
     fire('pointermove',at(0,0));fire('pointerup',at(0,0));
     check(areaOf('m')==='1 / 1 / 4 / 3','왼쪽 위 손잡이는 오른쪽 아래를 두고 늘린다: '+areaOf('m'));
     // 채팅 막대 위 영상: '+ 영상' 으로 채팅 위에 영상 칸(기본 '채팅 위' 배치처럼, 2개까지)
     const stage=document.getElementById('mvCustomStage');
     const chatbar=stage.querySelector('.mv-custom-chatbar');
     const topAdd=dialog.querySelector('[data-mv-custom-chattop-add]');
     const topVideos=()=>[...document.querySelectorAll('#mvCustomChatTop .mv-custom-chattop-video')].map(n=>n.firstElementChild.textContent);
     const drawChat=dialog.querySelector('[data-mv-custom-draw="chat"]');
     check(stage.dataset.chat==='right'&&getComputedStyle(chatbar).display!=='none'&&!topAdd.hidden,'오른쪽 채팅 막대와 + 영상');
     topAdd.click();
     check(topVideos().join()==='2'&&document.getElementById('mvCustomLayoutStatus').textContent.includes('채널 3개 배치')&&drawChat.disabled,
       '채팅 위 영상 하나(격자 칸 다음 번호), 격자 안 채팅은 막는다: '+topVideos()+' / '+document.getElementById('mvCustomLayoutStatus').textContent);
     topAdd.click();
     check(topVideos().join()==='2,3'&&topAdd.disabled,'채팅 위 영상은 2개까지: '+topVideos());
     document.querySelector('#mvCustomChatTop [data-mv-custom-chattop-remove]').click();
     check(topVideos().join()==='2'&&!topAdd.disabled,'× 로 채팅 위 영상 빼기');
     dialog.querySelector('[data-mv-custom-chat="bottom"]').click();
     check(stage.dataset.chat==='bottom'&&topAdd.hidden&&topVideos().length===0&&!drawChat.disabled,'아래 채팅이면 채팅 위 영상은 없다');
     dialog.querySelector('[data-mv-custom-chat="right"]').click();
     // 격자 안 채팅: '채팅 칸' 으로 그리면 채팅 1·2…, 바깥 채팅 자리는 잠근다
     drawChat.click();
     check(drawChat.getAttribute('aria-pressed')==='true','채팅 칸 그리기');
     drag([0,2],[1,2]);
     check(grid.querySelector('[data-mv-custom-slot="x"]')?.textContent.includes('채팅 1')&&areaOf('x')==='1 / 3 / 3 / 4'&&
       stage.dataset.chat==='inset'&&getComputedStyle(chatbar).display==='none'&&dialog.querySelector('[data-mv-custom-chat="right"]').disabled&&
       !document.getElementById('mvCustomLayoutSave').disabled,'끈 곳이 채팅 칸, 막대는 숨기고 바깥 자리는 잠근다: '+(grid.querySelector('[data-mv-custom-slot="x"]')&&areaOf('x')));
     fire('pointerdown',at(2,2));fire('pointerup',at(2,2));
     dialog.querySelector('[data-mv-custom-tool="remove"]').click();
     drag([2,2],[2,2]);
     check(grid.querySelector('[data-mv-custom-slot="q"]')?.textContent.includes('채팅 2')&&drawChat.textContent.includes('2/4'),
       '채팅 칸 두 개(채팅 1·2): '+drawChat.textContent);
     // 방금 그린 채팅 2 는 골라진 채로 있다 → 지우고, 채팅 1 도 골라 지운다
     check(grid.querySelector('.mv-custom-slot.is-selected')?.dataset.mvCustomSlot==='q','그린 채팅 칸은 고른 채로');
     dialog.querySelector('[data-mv-custom-tool="remove"]').click();
     fire('pointerdown',at(0,2));fire('pointerup',at(0,2));
     dialog.querySelector('[data-mv-custom-tool="remove"]').click();
     check(stage.dataset.chat==='right'&&getComputedStyle(chatbar).display!=='none','채팅 칸을 다 지우면 바깥 채팅(오른쪽)으로: '+stage.dataset.chat+' '+[...grid.querySelectorAll('[data-mv-custom-slot]')].map(n=>n.dataset.mvCustomSlot+'@'+n.style.gridArea).join());
     dialog.querySelector('[data-mv-custom-draw="video"]').click();
     // 원래 칸으로 되돌린다
     dialog.querySelector('[data-mv-custom-tool="clear"]').click();
     drag([0,0],[0,1]);
     for(let i=0;i<count-1;i++)drag(singles[i],singles[i]);
     fire('pointerdown',at(0,2));fire('pointerup',at(0,2));
     dialog.querySelector('[data-mv-custom-tool="main"]').click();
     check(grid.querySelector('[data-mv-custom-slot="m"]').style.gridArea.startsWith('1 / 3'),'되돌리기: '+snapshot);
     const name=document.getElementById('mvCustomLayoutName');
     name.value='시험 배치';name.dispatchEvent(new Event('input'));
     document.getElementById('mvCustomLayoutSave').click();
     await wait(60);
     check(!dialog.open,'저장했는데 편집기가 닫히지 않았다');
     const saved=window.localStore.cheeseMultiviewCustomLayouts;
     check(Array.isArray(saved)&&saved.length===1&&saved[0].name==='시험 배치'&&saved[0].cells[0][2]==='m'&&/^custom-/.test(saved[0].id),
       '저장값: '+JSON.stringify(saved));
     const card=document.querySelector('#mvLayoutGrid [data-mv-layout="'+saved[0].id+'"]');
     check(card&&card.classList.contains('is-on')&&card.closest('.mv-layout-custom')?.querySelector('[data-mv-custom-edit]'),
       '저장한 내 배치를 고르고, 카드에 수정 버튼');
     check([...document.querySelectorAll('#mvLayoutGrid .mv-layout-group-label')].some(n=>n.textContent==='내 배치'),'내 배치 머리말');
     const before=(window.hostOpens||[]).length;
     document.getElementById('mvStart').click();
     await wait(150);
     check((window.hostOpens||[]).length===before+1,'시작하지 않았다');
     const setup=window.sessionStore['cheeseMultiviewSetup:'+window.hostOpens.at(-1).setupId];
     check(setup.layoutId===saved[0].id&&setup.customLayout?.id===saved[0].id&&setup.customLayout.cells[0][2]==='m',
       '시작 구성에 내 배치 모양을 담지 않았다');
     // 내 배치 관리: 칸 수와 상관없이 전체 — 복제·삭제(두 번)
     const manageButton=document.getElementById('mvCustomLayoutManage');
     check(!manageButton.hidden,'내 배치가 있으면 관리 버튼');
     manageButton.click();
     const manage=document.getElementById('mvCustomManageDialog');
     const items=()=>[...manage.querySelectorAll('.mv-custom-manage-item')];
     check(manage.open&&items().length===1&&items()[0].textContent.includes('채널 '+count+'개')&&items()[0].querySelector('.mv-layout-preview'),
       '관리 창 목록: '+manage.textContent);
     manage.querySelector('[data-mv-custom-manage-copy]').click();
     await wait(60);
     check(items().length===2&&window.localStore.cheeseMultiviewCustomLayouts.length===2&&
       window.localStore.cheeseMultiviewCustomLayouts[1].name==='시험 배치 복사본','복제');
     const copyId=window.localStore.cheeseMultiviewCustomLayouts[1].id;
     manage.querySelector('[data-mv-custom-manage-delete="'+copyId+'"]').click();
     check(manage.querySelector('[data-mv-custom-manage-delete="'+copyId+'"]').textContent==='한 번 더 누르면 삭제','관리 창 삭제 확인');
     manage.querySelector('[data-mv-custom-manage-delete="'+copyId+'"]').click();
     await wait(60);
     check(items().length===1&&window.localStore.cheeseMultiviewCustomLayouts.length===1,'관리 창 삭제');
     manage.querySelector('[data-mv-custom-manage-close]').click();
     document.querySelector('[data-mv-custom-edit="'+saved[0].id+'"]').click();
     check(dialog.open&&document.getElementById('mvCustomLayoutTitle').textContent==='내 배치 수정'&&name.value==='시험 배치'&&
       !document.getElementById('mvCustomLayoutDelete').hidden,'수정 창');
     check([...document.querySelectorAll('#mvCustomManageList [data-mv-custom-manage-edit]')].every(b=>b.textContent==='수정'),'관리 창 버튼은 수정');
     const del=document.getElementById('mvCustomLayoutDelete');
     del.click();
     check(dialog.open&&del.textContent==='한 번 더 누르면 삭제','삭제는 한 번 더 확인');
     del.click();
     await wait(60);
     check(!dialog.open&&window.localStore.cheeseMultiviewCustomLayouts.length===0&&document.getElementById('mvCustomLayoutManage').hidden,
       '삭제(남은 배치가 없으면 관리 버튼도 숨긴다)');
     // 10칸 내 배치가 있으면 10채널까지 고를 수 있다(안내 문구, 그 칸 수의 내 배치만 목록에)
     const keep=[...document.querySelectorAll('[data-mv-chosen]')].map(n=>n.dataset.mvChosen);
     const ten=[['m','a','b','c','d'],['e','f','g','h','i']];
     await chrome.storage.local.set({cheeseMultiviewCustomLayouts:[{id:'custom-ten10',name:'열 칸',cells:ten,chat:'right'}]});
     await wait(30);
     document.querySelector('[data-mv-source="search"]').click();
     const input=document.getElementById('mvSearch');
     input.value='페이지';input.dispatchEvent(new Event('input',{bubbles:true}));
     await wait(450);
     const list=document.getElementById('mvChannelList');
     for(const card of [...list.querySelectorAll('[data-mv-pick]')]){
       if(document.querySelectorAll('[data-mv-chosen]').length>=10)break;
       if(!card.classList.contains('is-on'))card.click();
     }
     await wait(60);
     check(document.querySelectorAll('[data-mv-chosen]').length===10&&document.getElementById('mvChosenCount').textContent==='10 / 10',
       '10칸 내 배치가 있으면 10채널까지: '+document.getElementById('mvChosenCount').textContent);
     const manyNote=document.getElementById('mvManyChannelsNote');
     const noteColor=getComputedStyle(manyNote).color.match(/[0-9]+/g).map(Number);
     check(!manyNote.hidden&&manyNote.textContent.includes('PC·네트워크 부담')&&noteColor[0]>noteColor[1]+60&&noteColor[0]>noteColor[2]+60,
       '10채널 이상이면 붉은 부담 안내: '+getComputedStyle(manyNote).color);
     check([...document.querySelectorAll('#mvLayoutGrid [data-mv-layout]')].map(n=>n.dataset.mvLayout).join()==='custom-ten10',
       '10채널이면 10칸 내 배치만 목록에');
     check([...list.querySelectorAll('[data-mv-pick]:not(.is-on)')].every(n=>n.disabled),'상한이면 더 고를 수 없다');
     // 되돌리기
     for(const id of [...document.querySelectorAll('[data-mv-chosen]')].map(n=>n.dataset.mvChosen))
       if(!keep.includes(id))document.querySelector('[data-mv-remove="'+id+'"]').click();
     await chrome.storage.local.set({cheeseMultiviewCustomLayouts:[]});
     await wait(30);
     check(document.getElementById('mvChosenCount').textContent===keep.length+' / 9'&&document.getElementById('mvManyChannelsNote').hidden,
       '내 배치를 지우면 다시 9채널: '+document.getElementById('mvChosenCount').textContent);
     input.value='';input.dispatchEvent(new Event('input',{bubbles:true}));
     await wait(350);
     document.querySelector('[data-mv-source="following"]').click();
     await wait(200);`,
  );

  assert.deepEqual(await evaluate("errors"), [], "고르기 화면 조작 중 오류");
  checks.push("고르기 화면 조작 중 오류가 없다");

  // ── 시청 화면 ────────────────────────────────────────────────────────
  // 넘겨받은 구성으로 실제 프레임을 만드는지 확인한다.
  const handoffId = await evaluate("window.__handoffId");
  const setup = await evaluate(
    "window.sessionStore['cheeseMultiviewSetup:'+window.__handoffId]",
  );
  await evaluate(
    "document.documentElement.innerHTML = " +
      JSON.stringify(readFileSync("multiviewWatch.html", "utf8")),
  );
  await evaluate(`
    document.querySelectorAll('script,link').forEach(el=>el.remove());
    window.errors=[];
    addEventListener('error',e=>errors.push(e.message));
    addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
    window.frameSrcs=[];window.rawFrameSrcs=[];
    // 칸 설정은 iframe 이름으로 간다. 검증 편의를 위해 주소+이름을 예전 쿼리 모양으로 합쳐
    // 기록하고, 실제로 건 주소는 rawFrameSrcs 에 따로 남긴다.
    Object.defineProperty(HTMLIFrameElement.prototype,'src',{
      set(v){
        window.rawFrameSrcs.push(v);
        let full=v;
        const name=this.name||'';
        if(String(v).startsWith('https://chzzk.naver.com/')&&name.startsWith('cheese-multiview:')){
          const url=new URL(v);
          for(const [key,value] of Object.entries(JSON.parse(name.slice('cheese-multiview:'.length))))
            url.searchParams.set(key,value);
          full=url.toString();
        }
        window.frameSrcs.push(full);this.setAttribute('data-test-src',full);
      },
      get(){return this.getAttribute('data-test-src')||'';},
    });
    // 프레임으로 나가는 지시를 기록한다(교차 출처라 실제로는 못 가므로 흉내).
    window.sentMessages=[];
    // ⚠ 부모가 event.source 와 iframe.contentWindow 를 '같은 객체인지' 로 비교하므로
    //   접근할 때마다 새 객체를 주면 안 된다. iframe 마다 하나를 만들어 재사용한다.
    const frameWindows=new WeakMap();
    Object.defineProperty(HTMLIFrameElement.prototype,'contentWindow',{
      get(){
        if(!frameWindows.has(this)){
          const self=this;
          frameWindows.set(this,{postMessage:(data,origin)=>{
            window.sentMessages.push(
              {channelId:self.closest('.mv-cell')?.dataset.channelId,data,origin});
          }});
        }
        return frameWindows.get(this);
      },
    });
    window.sessionStore={'cheeseMultiviewSetup:${handoffId}':${JSON.stringify(setup)}};
    window.localStore={cheeseMultiviewQuickPosition:{left:24,top:20,width:640,height:400}};
    window.storageListeners=[];
    // 빠른 바꾸기의 후보 목록도 중계로 받는다(고르기 화면과 같은 경로).
    const quickChannels=[
      {channelId:'aaaa0000000000000000000000000001',channelName:'채널하나',tags:['하나','둘','셋','넷']},
      {channelId:'aaaa0000000000000000000000000002',channelName:'채널둘'},
      {channelId:'aaaa0000000000000000000000000003',channelName:'채널셋'},
      {channelId:'aaaa0000000000000000000000000004',channelName:'채널넷'},
    ];
    window.__quickLiveCalls=0;window.__quickLiveSortRequests=[];window.__quickSearchOffsets=[];
    window.chrome={runtime:{getURL:p=>'chrome-extension://test/'+p,
      sendMessage:async(msg)=>{
        if(msg?.type!=='MULTIVIEW_API')return {ok:false};
        const parsed=new URL(msg.url);
        if(window.__followingAuthFailure&&parsed.pathname.endsWith('/following-lives'))
          return {ok:false,reason:'HTTP 401'};
        const detail=parsed.pathname.match(/\\/channels\\/([0-9a-f]{32})\\/live-detail$/);
        if(detail){
          const n=parseInt(detail[1],16);
          if(n>=700&&n<732)return {ok:true,content:{status:'OPEN',
            channel:{channelId:detail[1],channelName:'Quick 검색 '+n},
            liveTitle:'Quick 검색 방송 '+n,concurrentUserCount:n,
            liveCategoryValue:'게임',tags:['검색']}};
          return {ok:true,content:{status:'CLOSE'}};
        }
        if(parsed.pathname.endsWith('/service/v1/search/channels')){
          const keyword=parsed.searchParams.get('keyword');
          if(keyword==='페이지'){
            const offset=Number(parsed.searchParams.get('offset')||0);
            window.__quickSearchOffsets.push(offset);
            const count=offset===0?30:offset===30?2:0;
            return {ok:true,content:{data:Array.from({length:count},(_,i)=>{
              const n=700+offset+i;
              return {channel:{channelId:n.toString(16).padStart(32,'0'),
                channelName:'Quick 검색 '+n,openLive:true}};
            })}};
          }
          if(keyword==='채널')return {ok:true,content:{data:[{
            channel:{...quickChannels[0],openLive:false,verifiedMark:true},
          }]}};
          return {ok:true,content:{data:[]}};
        }
        if(parsed.pathname.endsWith('/service/v2/search/videos')){
          window.__quickVideoSearch=(window.__quickVideoSearch||[]).concat(parsed.search);
          const rows=[{
            video:{videoNo:'901',videoTitle:'검색어 재정렬 업로드',videoType:'UPLOAD',readCount:500},
            channel:{...quickChannels[2],verifiedMark:true},
          },{
            video:{videoNo:'902',videoTitle:'검색어 인기 업로드',videoType:'UPLOAD',readCount:1800},
            channel:{...quickChannels[1],verifiedMark:true},
          }];
          return {ok:true,content:{data:parsed.searchParams.get('sort')==='PLAY_COUNT_DESC'?rows.reverse():rows}};
        }
        if(parsed.pathname==='/service/v2/categories/GAME/talk_game/lives'){
          (window.__quickCategoryCalls=window.__quickCategoryCalls||[]).push(parsed.search);
          return {ok:true,content:{data:[0,1].map(i=>({liveId:900+i,liveTitle:'퀵 카테고리 방송 '+i,concurrentUserCount:90-i,
            liveCategoryValue:'게임',categoryType:'GAME',liveCategory:'talk_game',tags:[],
            channel:{channelId:(900+i).toString(16).padStart(32,'0'),channelName:'퀵 카테고리 '+i}})),page:{next:null}}};
        }
        if(parsed.pathname.endsWith('/service/v1/tag/lives')&&window.__quickTagFixture&&parsed.searchParams.get('tags')===window.__quickTagFixture)return {ok:true,content:{data:[{liveId:920,
          liveTitle:'퀵 태그 방송',concurrentUserCount:40,liveCategoryValue:'게임',tags:[window.__quickTagFixture],
          channel:{channelId:(920).toString(16).padStart(32,'0'),channelName:'퀵 태그 채널'}}],page:{next:null}}};
        if(parsed.pathname==='/service/v1/search/lives')return {ok:true,content:{data:[{live:{liveTitle:'퀵 제목 방송',concurrentUserCount:66,
          liveCategoryValue:'게임',tags:[]},channel:{channelId:(930).toString(16).padStart(32,'0'),channelName:'퀵 제목 채널'}}],page:{next:null}}};
        if(parsed.pathname==='/manage/v1/auto-complete/categories')return {ok:true,content:{results:[
          {categoryType:'GAME',categoryId:'talk_game',categoryValue:'게임 토크',posterImageUrl:'https://example.invalid/poster.png'}]}};
        if(parsed.pathname.endsWith('/service/v1/tag/lives'))return {ok:true,content:{data:[]}};
        if(parsed.pathname.endsWith('/service/v2/home/following/videos'))return {ok:true,content:{
          data:[{video:{videoNo:'101',videoTitle:'팔로잉 다시보기',
            thumbnailImageUrl:'https://example.invalid/replay_{type}.jpg'},
            channel:{...quickChannels[0],verifiedMark:true}}],page:{nextNo:''}}};
        if(parsed.pathname==='/service/v1/home/videos'){
          const latest=parsed.searchParams.get('sortType')==='LATEST';
          const next=parsed.searchParams.has('videoNo');
          return {ok:true,content:{data:[{video:{videoNo:latest?(next?'204':'202'):(next?'203':'201'),
            videoTitle:next?'다음 페이지 업로드':'전체 다시보기',videoType:next?'UPLOAD':'REPLAY',thumbnailImageUrl:'https://example.invalid/all_{type}.jpg'},
            channel:quickChannels[1]}],page:{next:next?null:(latest?{publishDateAt:'20260925120000',videoNo:'202'}:{readCount:'9000',videoNo:'201'})}}};
        }
        const quickChannelVideos=parsed.pathname.match(/\\/service\\/v1\\/channels\\/([0-9a-f]{32})\\/videos$/);
        if(quickChannelVideos)return {ok:true,content:{data:[{videoNo:'301',
          videoTitle:'채널 다시보기',thumbnailImageUrl:'https://example.invalid/channel_{type}.jpg',
          readCount:1234,livePv:23000,publishDateAt:Date.now()-48*60*60*1000,duration:3600,watchTimeline:1200}]}};
        if(parsed.pathname.endsWith('/service/v1/lives')){
          window.__quickLiveCalls++;
          window.__quickLiveSortRequests.push(parsed.searchParams.get('sortType'));
          const second=parsed.searchParams.has('liveId');
          if(second&&window.__failQuickNext){
            window.__failQuickNext=false;
            return {ok:false,reason:'temporary'};
          }
          const start=second?300:200,count=second?5:40;
          return {ok:true,content:{data:Array.from({length:count},(_,i)=>({
            channel:{channelId:(start+i).toString(16).padStart(32,'0'),
              channelName:'퀵'+(start+i),
              channelImageUrl:i===0?'https://nng-phinf.pstatic.net/quick.png?type=f120_120_na':''},
            liveTitle:'퀵 방송 '+(start+i),
            concurrentUserCount:1000-i,liveCategoryValue:'게임',
            adult:i===0,
            tags:i===0?['하나','둘','셋','넷']:['테스트']})),
            page:{next:second?null:{concurrentUserCount:961,liveId:7777}}}};
        }
        window.__followingCalls=(window.__followingCalls||0)+1;
        return {ok:true,content:{followingList:quickChannels.map(c=>({
          channelId:c.channelId,channel:c,streamer:{openLive:true},
          liveInfo:{liveTitle:window.__followingTitle||'방송',concurrentUserCount:window.__followingViewers||1,
            liveCategoryValue:'게임',categoryType:'GAME',liveCategory:'talk_game',tags:c.tags||[]}}))}};
      }},
      storage:{session:{
        get:async(k)=>({[k]:window.sessionStore[k]}),
        set:async(o)=>{Object.assign(window.sessionStore,o);},
      },local:{
        get:async(keys)=>Object.fromEntries((Array.isArray(keys)?keys:[keys])
          .map(key=>[key,window.localStore[key]])),
        set:async(values)=>{
          const changes=Object.fromEntries(Object.entries(values).map(([key,value])=>
            [key,{oldValue:window.localStore[key],newValue:value}]));
          Object.assign(window.localStore,values);
          window.storageListeners.forEach(listener=>listener(changes,'local'));
        },
      },onChanged:{addListener:listener=>window.storageListeners.push(listener)}},
      // '고르기 화면 열기' 는 열린 탭을 찾아 그리로 보내거나 새 탭을 연다.
      // 어떤 탭이 열려 있는지는 테스트가 window.fakeTabs 로 정한다.
      tabs:{
        create:async(o)=>{window.openedTabs.push(o.url);},
        query:async(q)=>{
          window.tabQueries.push(q.url);
          let base=String(q.url||'');
          if(base.endsWith('*'))base=base.slice(0,-1);
          return (window.fakeTabs||[])
            .filter((t)=>String(t.url||'').startsWith(base));
        },
        update:async(id,o)=>{
          window.tabUpdates.push(Object.assign({id},o));
          const popup=window.__nativeChatPopups?.find(item=>item.tabId===id);
          if(popup&&o.url)popup.url=o.url;
        },
      },
      windows:{
        update:async(id,o)=>{window.windowUpdates.push(Object.assign({id},o));},
        create:async(o)=>{
          const id=100+(window.__nativeChatPopups?.length||0);
          const popup={id,tabId:id+1000,url:o.url,closed:false};
          window.__nativeChatPopups.push(popup);
          return {id,tabs:[{id:popup.tabId}]};
        },
        remove:async(id)=>{
          const popup=window.__nativeChatPopups?.find(item=>item.id===id);
          if(popup)popup.closed=true;
          window.__nativeChatRemoved?.forEach(listener=>listener(id));
        },
        onRemoved:{addListener:listener=>{
          (window.__nativeChatRemoved??=[]).push(listener);
        }},
      }};
    window.openedTabs=[];window.tabQueries=[];
    window.tabUpdates=[];window.windowUpdates=[];window.fakeTabs=[];
    // 시청 화면은 location.search 의 setup id 를 읽는다. about:blank 문서는
    // search 를 가질 수 없고 location 도 재정의할 수 없어, 빈 search 로 만든
    // URLSearchParams 만 이 값으로 바꿔치기한다(테스트 전용 흉내).
    const RealUSP=window.URLSearchParams;
    window.URLSearchParams=function(init){
      return new RealUSP(init===''||init===undefined?'setup=${handoffId}':init);
    };
    window.URLSearchParams.prototype=RealUSP.prototype;
    window.check=(v,m)=>{if(!v)throw Error(m)};
    window.wait=ms=>new Promise(r=>setTimeout(r,ms));
    window.closeAll=()=>{document.body.click();};
  `);
  await evaluate(
    `{const s=document.createElement('style');s.textContent=${JSON.stringify(style)};document.head.append(s);}`,
  );
  await evaluate(readFileSync("src/verifiedMark.js", "utf8"));
  await evaluate(readFileSync("src/followSectionOrder.js", "utf8"));
  await evaluate(readFileSync("src/multiviewSources.js", "utf8"));
  await evaluate(readFileSync("src/multiviewVideoSearchControls.js", "utf8"));
  await evaluate(readFileSync("src/multiviewSort.js", "utf8"));
  await evaluate(readFileSync("src/multiviewLayouts.js", "utf8"));
  await evaluate(readFileSync("src/multiviewTooltip.js", "utf8"));
  await evaluate(readFileSync("src/multiviewSync.js", "utf8"));
  await evaluate(readFileSync("src/multiviewVodSync.js", "utf8"));
  await evaluate(readFileSync("src/multiviewDiagnostics.js", "utf8"));
  // multiviewWatch.html 과 같은 순서로 싣는다. 빠지면 시청 페이지가 시작하자마자 멈춰
  // 뒤의 검사가 모두 실행되지 않는다(다시보기 로컬 채팅·배지 모아보기·업적 배지 표).
  await evaluate(readFileSync("src/searchDateRange.js", "utf8"));
  await evaluate(readFileSync("src/achievementBadgeMap.js", "utf8"));
  await evaluate(readFileSync("src/replayLocalChat.js", "utf8"));
  await evaluate(readFileSync("src/multiviewVodChat.js", "utf8"));
  await evaluate(readFileSync("src/multiviewBadgeChat.js", "utf8"));
  await evaluate(`window.syncTickCallbacks=[];
    const nativeSetInterval=window.setInterval;
    window.setInterval=function(callback,delay,...args){
      if(callback?.name==='syncTick')window.syncTickCallbacks.push(callback);
      return nativeSetInterval.call(this,callback,delay,...args);
    };`);
  await evaluate(readFileSync("src/multiviewWatch.js", "utf8")
    .replace("const state = {", "const state = window.__mvState = {")
    .replace("  function frameUrl(", "  window.__testQualityForChannel=qualityForChannel;\n  window.__testInitialQualityForChannel=initialQualityForChannel;\n  window.__testFrameUrl=frameUrl;\n  function frameUrl(")
    .replace("  function rebaseSyncOffsets(",
      "  window.__testRebase = rebaseSyncOffsets;\n  function rebaseSyncOffsets(")
    .replace("  function rebaseGroupOffsets(",
      "  window.__testGroupRebase = rebaseGroupOffsets;\n  function rebaseGroupOffsets(")
    .replace("  function tickSyncGroups(",
      "  window.__testGroupTick = tickSyncGroups;\n  function tickSyncGroups(")
    .replace("  function replaceChannel(",
      "  window.__testReplaceChannel = replaceChannel;\n  function replaceChannel(")
    .replace("  function assignSyncGroup(",
      "  window.__testAssignSyncGroup = assignSyncGroup;\n  function assignSyncGroup(")
    .replace("  function setMain(",
      "  window.__testSetMain = setMain;\n  function setMain(")
    .replace("  function ownerChannelId(",
      "  window.__testOwnerChannelId = ownerChannelId;\n  function ownerChannelId(")
    .replace("  (async () => {\n    // 주소로 받은 id",
      "  window.__testResources = {channelAudio,audioBlocked,mixerOpen,statsByChannel,frameLoadTimers,frameTimers,frameStates,syncStats,syncReadyAt,syncGeneration,syncSeekAt,syncRates,syncRetryAt,syncDiagnostics,mixerStates,mixerErrors,mixerConfirm,mixerGainDrafts,mixerGainTimers,mixerPending,pendingSyncCommands,lastQuality,qualityTransitions,cells};\n  (async () => {\n    // 주소로 받은 id"));
  await evaluate("new Promise(r=>setTimeout(r,300))");

  await test(
    "시청 화면이 프레임을 만들고 메인 음소거 시작을 적용한다",
    `const srcs=window.frameSrcs.filter(s=>s.includes('cheeseMulti=1'));
     check(srcs.length===2,'멀티뷰 프레임이 2개가 아니라 '+srcs.length+'개');
     const mains=srcs.filter(s=>s.includes('cheeseMultiMain=1'));
     check(mains.length===1,'메인 프레임이 1개가 아니라 '+mains.length+'개');
     check(new URL(mains[0]).searchParams.get('cheeseMultiMuted')==='1',
       '선택한 메인 음소거 시작이 프레임에 적용되지 않았다');
     check(new URL(mains[0]).searchParams.get('cheeseMultiVolume')==='0.37',
       '메인 시작 음량이 첫 프레임 URL에 적용되지 않았다');
     const mainAudio=window.__testResources.channelAudio.get(window.__mvState.mainId);
     check(mainAudio?.muted===true&&Math.abs(mainAudio.volume-0.37)<0.001,
       '초기 메인 오디오 상태에 음소거와 시작 음량이 함께 적용되지 않았다');
     const auxId=window.__mvState.chosen.find(c=>c.channelId!==window.__mvState.mainId).channelId;
     const auxAudio=window.__testResources.channelAudio.get(auxId);
     check(auxAudio?.muted===true&&Math.abs(auxAudio.volume-0.37)<0.001,
       '보조 채널의 초기 볼륨이 설정한 시작 음량과 다르다');
     check(srcs.every(src=>new URL(src).searchParams.get('cheeseMultiVolume')==='0.37'),
       '모든 최초 프레임에 동일한 시작 음량이 전달되지 않았다');
     const subs=srcs.filter(s=>s.includes('cheeseMultiMain=0'));
     check(subs.every(s=>s.includes('cheeseMultiMuted=1')),'보조가 음소거가 아니다');`,
  );

  await test(
    "메인 채널 테두리 설정은 즉시 반영되고 iframe을 다시 불러오지 않는다",
    `const main=document.querySelector('.mv-cell.is-main');
     check(main&&!document.body.classList.contains('mv-main-border-hidden'),
       '기본 메인 테두리가 표시되지 않는다');
     const before=window.frameSrcs.length;
     await chrome.storage.local.set({cheeseMultiviewMainBorder:false});
     check(document.body.classList.contains('mv-main-border-hidden'),
       '테두리 끄기 설정이 화면에 반영되지 않았다');
     check(getComputedStyle(main).outlineStyle==='none',
       '테두리를 껐는데 메인 칸 outline이 남아 있다');
     await chrome.storage.local.set({cheeseMultiviewMainBorder:true});
     check(!document.body.classList.contains('mv-main-border-hidden')&&
       getComputedStyle(main).outlineStyle==='solid',
       '테두리 켜기 설정이 화면에 반영되지 않았다');
     check(window.frameSrcs.length===before,'테두리 설정 변경이 iframe을 다시 불러왔다');`,
  );

  await test(
    "시작 음소거는 최초 메인에만 적용되고 메인을 바꾸면 기본 상태로 복귀한다",
    `const initial=window.__mvState.mainId;
     const aux=window.__mvState.chosen.find(c=>c.channelId!==initial).channelId;
     const audio=window.__testResources.channelAudio.get(initial);
     check(audio?.muted===true&&audio.muteTouched===false,
       '최초 메인이 사용자 조작 없이 음소거 상태가 아니다');
     window.__testSetMain(aux);
     check(window.__testResources.channelAudio.get(aux).muted===false,
       '새 메인이 기본 소리 켜짐 상태가 아니다');
     window.__testSetMain(initial);
     check(window.__testResources.channelAudio.get(initial).muted===false,
       '초기 음소거가 메인 변경 뒤에도 계속 강제된다');
     check(window.__testResources.channelAudio.get(initial).muteTouched===false,
       '초기 음소거가 사용자 조작으로 잘못 기록됐다');`,
  );

  await test(
    "기본 설정(옵션 끔)은 메인·보조 라이브 화질을 모두 치지직에 맡긴다",
    `const srcs=window.frameSrcs.filter(s=>s.includes('cheeseMulti=1'));
     const main=srcs.find(s=>s.includes('cheeseMultiMain=1'));
     const sub=srcs.find(s=>s.includes('cheeseMultiMain=0'));
     const mainUrl=new URL(main),subUrl=new URL(sub);
     check(mainUrl.searchParams.get('cheeseMultiQualityPolicy')==='native',
       '메인 라이브가 기본 화질 정책을 따르지 않는다');
     check(!mainUrl.searchParams.has('cheeseMultiQuality'),'메인에 화질 상한이 붙었다');
     // README: 옵션을 끄면 각 라이브 화면의 치지직 화질 선택을 따른다(보조도 상한 없음).
     check(subUrl.searchParams.get('cheeseMultiQualityPolicy')==='native',
       '옵션을 껐는데 보조 라이브에 상한 정책이 걸렸다');
     check(!subUrl.searchParams.has('cheeseMultiQuality'),'옵션을 껐는데 보조에 480 상한이 붙었다');
     check(!subUrl.searchParams.has('cheeseMultiInitialQuality')&&!mainUrl.searchParams.has('cheeseMultiInitialQuality'),
       '옵션을 껐는데 라이브에 시작 화질 목표가 붙었다');`,
  );

  await test(
    "메인 고화질 옵션은 초기 목표만 전달하고 이후 역할 정책은 기본으로 둔다",
    `const live=window.__testQualityForChannel({mediaType:'live'},true,true);
     const vod=window.__testQualityForChannel({mediaType:'video'},true,true);
     check(live.qualityPolicy==='native'&&live.quality==='native',
       '메인 역할 변경 후에도 최고 화질 정책이 계속 적용된다');
     check(vod.qualityPolicy==='native'&&vod.quality==='native',
       '다시보기 역할 변경 후에도 초기 목표 정책이 계속 적용된다');
     check(window.__testInitialQualityForChannel({mediaType:'live'},true,true)==='highest',
       '메인 라이브의 초기 최고 화질 목표가 없다');
     check(window.__testInitialQualityForChannel({mediaType:'live'},false,true)==='cap-480',
       '보조 라이브의 초기 480p 목표가 없다');
     check(window.__testInitialQualityForChannel({mediaType:'video'},false,true)==='cap-720',
       '보조 다시보기의 초기 720p 목표가 없다');
     const mainUrl=new URL(window.__testFrameUrl({
       channelId:'a'.repeat(32),mediaType:'live'
     },true,true));
     check(mainUrl.searchParams.get('cheeseMultiQualityPolicy')==='native',
       '초기 화질 옵션이 지속 정책으로 전달된다');
     check(mainUrl.searchParams.get('cheeseMultiInitialQuality')==='highest',
       '최초 프레임 URL에 초기 목표가 전달되지 않는다');`,
  );

  await test(
    "라이브와 다시보기의 프레임 URL을 각각 생성한다",
    `const vodUrl=new URL(window.__testFrameUrl({
       channelId:'video:123',mediaType:'video',videoNo:'123'
     },true,false));
     check(vodUrl.pathname==='/video/123','다시보기 경로가 잘못됐다: '+vodUrl.pathname);
     check(vodUrl.searchParams.get('cheeseMultiChannelId')==='video:123',
       '다시보기 채널 id가 전달되지 않는다');
     const liveUrl=new URL(window.__testFrameUrl({
       channelId:'a'.repeat(32),mediaType:'live'
     },true,false));
     check(liveUrl.pathname==='/live/'+'a'.repeat(32),
       '라이브 경로가 잘못됐다: '+liveUrl.pathname);`,
  );

  await test(
    "채팅은 전용 채팅 주소를 쓴다",
    `const chat=window.frameSrcs.find(s=>s.includes('cheeseMultiChat=1'));
     check(chat,'채팅 프레임이 없다');
     check(/\\/live\\/[0-9a-f]{32}\\/chat/.test(chat),
       '채팅 주소가 /live/<id>/chat 이 아니다: '+chat);
     check(!chat.includes('cheeseMultiQuality'),
       '채팅 전용 페이지에는 화질 지시가 필요 없다');`,
  );

  await test(
    "닫아 둔 팝오버는 실제로 화면에서 사라진다",
    `// ⚠ .mv-pop-panel 이 display:flex/grid 를 지정하므로 hidden 속성만으로는
     //   숨겨지지 않았다(computed display 가 flex/grid 로 남아 전부 펼쳐져 보였다).
     for(const id of ['mvMainPanel','mvChatPanel','mvSidePanel','mvLayoutPanel']){
       const el=document.getElementById(id);
       check(el.hidden,id+' 이 처음부터 열려 있다');
       check(getComputedStyle(el).display==='none',
         id+' 이 hidden 인데 화면에 보인다(display: '+getComputedStyle(el).display+')');
     }`,
  );

  await test(
    "최상단 막대가 현재 상태를 보여 준다",
    `check(!document.getElementById('mvTopbar').hidden,'막대가 숨겨져 있다');
     const main=document.getElementById('mvMainValue').textContent;
     check(main && main!=='-','메인 채널 이름이 비어 있다: '+main);
     check(document.getElementById('mvLayoutValue').textContent!=='-','배치 이름이 비어 있다');
     check(document.getElementById('mvSideValue').textContent!=='-','채팅 위치가 비어 있다');`,
  );

  await test(
    "채널 관리를 열 때마다 목록을 새로 받는다(캐시 시간 안이어도, 로딩 화면 없이)",
    `const quick=document.getElementById('mvQuick');
     const rail=document.getElementById('mvQuickAdd');
     const back=document.getElementById('mvBack');
     if(quick.hidden){back.click();await wait(300);}
     quick.querySelector('[data-mv-quick-source="following"]').click();
     await wait(300);
     back.click();
     await wait(50);
     check(quick.hidden,'채널 관리가 닫히지 않았다');
     const before=window.__followingCalls||0;
     window.__followingViewers=777;window.__followingTitle='바뀐 방송 제목';
     back.click();
     check(!rail.querySelector('.mv-quick-card.is-skeleton')&&rail.querySelector('[data-mv-quick-add]'),
       '같은 목록을 새로 받는 동안 로딩 화면으로 비웠다');
     await wait(300);
     check((window.__followingCalls||0)>before,'다시 열었는데 목록을 새로 받지 않았다');
     check(rail.textContent.includes('777명')&&rail.textContent.includes('바뀐 방송 제목'),
       '다시 열었는데 시청자 수·제목이 그대로다');
     window.__followingViewers=0;window.__followingTitle='';
     back.click();
     await wait(50);`,
  );

  await test(
    "채널 관리 Quick 라이브 목록은 가로 끝에서 다음 페이지를 붙인다",
    `check(document.getElementById('mvBack').textContent.includes('채널 관리'),
       '상단 진입 문구가 채널 관리가 아니다');
     document.getElementById('mvBack').click();
     await wait(300);
     const quick=document.getElementById('mvQuick');
     const rail=document.getElementById('mvQuickAdd');
     check(!quick.hidden,'채널 관리 패널이 열리지 않았다');
     const restored=quick.getBoundingClientRect();
     check(Math.abs(restored.width-640)<2&&Math.abs(restored.height-400)<2,
       '저장된 채널 관리 크기를 복원하지 않았다: '+restored.width+'x'+restored.height);
     check(quick.querySelector('.mv-quick-head strong')?.textContent.includes('채널 관리'),
       'Quick 제목이 채널 관리가 아니다');
     quick.querySelector('[data-mv-quick-source="live"]').click();
     check(rail.querySelector('.mv-quick-card.is-skeleton'),
       'Quick 탭 전환 직후 카드 스켈레톤이 없다');
     const quickSkeleton=rail.querySelector('.mv-quick-card.is-skeleton');
     const quickSkeletonText=quickSkeleton?.querySelector('.mv-quick-card-text');
     check(quickSkeletonText?.querySelectorAll('.mv-skeleton-line').length===2&&
       quickSkeletonText.getBoundingClientRect().width>0&&
       [...quickSkeletonText.querySelectorAll('.mv-skeleton-line')].every(line=>line.getBoundingClientRect().width>0),
       'Quick 스켈레톤의 프로필 옆 제목·채널명 줄이 보이지 않는다');
     check(rail.getAttribute('aria-busy')==='true','Quick 로딩 상태가 전달되지 않는다');
     await wait(400);
     check(!rail.querySelector('.mv-quick-card.is-skeleton'),
       'Quick 목록 로드 후 스켈레톤이 남았다');
     const firstCount=rail.querySelectorAll('[data-mv-quick-add]').length;
     check(firstCount===40,
       'Quick 첫 페이지가 40개가 아니다: '+firstCount+' / 호출 '+window.__quickLiveCalls+
       ' / 높이 '+rail.clientHeight+':'+rail.scrollHeight);
     const first=rail.querySelector('[data-mv-quick-add]');
     window.__failQuickNext=true;
     rail.scrollTop=rail.scrollHeight;
     rail.dispatchEvent(new Event('scroll'));
     await wait(400);
     check(rail.querySelectorAll('[data-mv-quick-add]').length===40,
       '실패한 다음 페이지 때문에 기존 Quick 카드가 사라졌다');
     const retry=rail.querySelector('[data-mv-quick-retry]');
     check(retry,'Quick 다음 페이지 재시도 버튼이 없다');
     retry.click();
     await wait(400);
     check(rail.querySelectorAll('[data-mv-quick-add]').length===45,
       'Quick 둘째 페이지가 append되지 않았다');
     check(first.isConnected,'Quick 다음 페이지 로드 중 기존 카드를 다시 그렸다');
     check(window.__quickLiveCalls===3,
       'Quick 라이브 API 호출 수 이상: '+window.__quickLiveCalls);
     quick.querySelector('[data-mv-quick-source="following"]').click();
     await wait(250);
     document.getElementById('mvQuickClose').click();
     check(quick.hidden,'채널 관리 패널이 닫히지 않았다');`,
  );

  await test(
    "Quick에서 다시보기와 라이브·다시보기 조합을 재생한다",
    `const quick=document.getElementById('mvQuick');
     document.getElementById('mvBack').click();await wait(200);
     quick.querySelector('[data-mv-quick-source="videos"]').click();await wait(250);
     let replay=quick.querySelector('[data-mv-quick-add="video:101"]');
     check(replay?.querySelector('.mv-card-live.is-replay'),'팔로잉 다시보기 카드가 없다');
     replay.click();
     let chosen=window.__mvState.chosen.filter(channel=>channel.mediaType==='video');
     check(chosen.length===1&&chosen[0].channelId==='video:101',
       '팔로잉 다시보기 슬롯을 추가하지 못했다');
     let replayUrl=window.frameSrcs.map(value=>new URL(value)).find(url=>url.pathname==='/video/101');
     check(replayUrl?.searchParams.get('cheeseMultiChannelId')==='video:101',
       '다시보기 iframe에 고유 슬롯 ID가 없다');
     // README: 다시보기 보조는 720p 로 시작만 하고 이후에는 치지직 화질 선택을 따른다.
     check(replayUrl.searchParams.get('cheeseMultiMuted')==='1'&&
       replayUrl.searchParams.get('cheeseMultiQualityPolicy')==='native'&&
       !replayUrl.searchParams.has('cheeseMultiQuality')&&
       replayUrl.searchParams.get('cheeseMultiInitialQuality')==='cap-720',
       '보조 다시보기의 음소거·화질 시작 목표가 올바르지 않다');
     check(window.__mvState.chosen.some(channel=>channel.mediaType!=='video'),
       '라이브와 다시보기 혼합 구성이 되지 않았다');
     const quickPopular=quick.querySelector('[data-mv-quick-video-source="popular"]');
     const quickTooltip=document.getElementById('mvTooltip');
     quickPopular.dispatchEvent(new PointerEvent('pointerover',{bubbles:true}));
     check(!quickTooltip.hidden,'Quick 인기 정렬 버튼에 커스텀 툴팁이 표시되지 않는다');
     quickPopular.dispatchEvent(new PointerEvent('pointerup',{bubbles:true}));
     check(quickTooltip.hidden,'Quick 인기 정렬 버튼에서 포인터를 놓아도 툴팁이 남아 있다');
     quickPopular.click();
     check(quickTooltip.hidden,'Quick 인기 정렬 버튼을 클릭해도 커스텀 툴팁이 남아 있다');
     await wait(200);
     check(quickTooltip.hidden,'Quick 다시보기 목록 갱신 뒤에도 커스텀 툴팁이 남아 있다');
     quick.querySelector('[data-mv-quick-add="video:201"]')?.click();
     await wait(200);
     check(quick.querySelector('[data-mv-quick-add="video:203"] .mv-card-live')?.textContent==='업로드',
       'Quick 인기 다음 페이지 업로드 영상이 없다');
     chosen=window.__mvState.chosen.filter(channel=>channel.mediaType==='video');
     check(chosen.length===2,'다시보기 두 개를 함께 선택할 수 없다');
     replay=window.__mvState.chosen.find(channel=>channel.mediaType==='video');
     check(window.__testOwnerChannelId(replay.channelId)==='','다시보기 소유자 채널을 라이브 채팅 대상으로 잘못 반환한다');
     const live=window.__mvState.chosen.find(channel=>channel.mediaType!=='video');
     window.__testSetMain(replay.channelId);
     check(window.__mvState.chatChannelId===replay.channelId,
       '다시보기 메인을 선택했을 때 해당 다시보기 채팅으로 전환되지 않았다');
     check(document.getElementById('mvChatFrame').src==='about:blank',
       '다시보기 선택 시 기존 라이브 채팅 프레임을 비우지 않았다');
     check(document.getElementById('mvChatFrame').hidden &&
       !document.getElementById('mvVodChatFeed').hidden,
       '다시보기 채팅 전용 목록이 표시되지 않았다');
     check(document.getElementById('mvChatStatus').textContent.includes('재생 시점 채팅'),
       '다시보기 재생 시점 채팅 대기 안내가 없다');
     document.getElementById('mvChatTitle').click();
     check([...document.querySelectorAll('#mvChatTitleList [data-mv-set-chat]')]
       .some(option=>option.dataset.mvSetChat===replay.channelId),
       '채팅 선택 목록에 다시보기 슬롯이 없다');
     document.body.click();
     window.__testSetMain(live.channelId);
     if(quick.hidden){document.getElementById('mvBack').click();await wait(150);
       quick.querySelector('[data-mv-quick-source="videos"]').click();await wait(150);}
     quick.querySelector('[data-mv-quick-video-source="channel-search"]').click();
     const input=document.getElementById('mvQuickVideoChannelSearchInput');
     input.value='채널';input.dispatchEvent(new Event('input',{bubbles:true}));await wait(350);
     const channel=document.querySelector('#mvQuickVideoChannelPopover [data-mv-quick-video-channel]');
     check(channel,'Quick 다시보기 채널 검색 결과가 없다');channel.click();await wait(200);
     check(quick.querySelector('[data-mv-quick-add="video:301"]'),
       'Quick에서 선택한 채널의 다시보기가 없다');
     const quickChannelVod=quick.querySelector('[data-mv-quick-add="video:301"]');
     check(quickChannelVod.querySelector('.mv-card-live-pv')?.textContent==='2.3만회 시청된 라이브'&&
       quickChannelVod.querySelector('.mv-card-duration')?.textContent==='1:00:00'&&
       quickChannelVod.querySelector('.mv-quick-card-video-info')?.textContent.includes('조회수 1,234회')&&
       /\\d{2}\\.\\d{2}/.test(quickChannelVod.querySelector('.mv-quick-card-video-info')?.textContent||''),
       'Quick 다시보기 카드의 조회수·livePv·duration 정보가 없다');
     check(quickChannelVod.querySelector('.mv-quick-card-watch-timeline > span')?.style.width==='33.33%',
       '시청 페이지 다시보기 썸네일의 시청 위치 막대가 없다');
     const selectedQuickTab=quick.querySelector('[data-mv-quick-video-channel-back]');
     check(selectedQuickTab.textContent.trim()==='선택한 채널 목록'&&selectedQuickTab.getAttribute('aria-pressed')==='true',
       'Quick 선택 채널 탭이 선택 상태로 표시되지 않는다');
     check(selectedQuickTab.hasAttribute('data-tooltip-icon-only')&&
       selectedQuickTab.querySelector('[data-tooltip-label]'),
       '문구가 보일 때는 툴팁을 숨기고 아이콘만 남을 때 표시하도록 지정하지 않았다');
     const quickChannelCell=quick.querySelector('.mv-video-channel-source-cell');
     const quickTabRect=quickChannelCell.getBoundingClientRect();
     const quickSelectedRect=selectedQuickTab.getBoundingClientRect();
     check(document.getElementById('mvQuickVideoSources').children.length===6&&
       quickChannelCell.children.length===2&&Math.abs(quickTabRect.top-quickSelectedRect.top)<1,
       'Quick 선택 채널 탭이 채널 검색과 같은 그리드 셀에 배치되지 않았다');
     const quickSources=document.getElementById('mvQuickVideoSources');
     const quickSourcesWidth=quickSources.style.width;
     quickSources.style.width='400px';
     await wait(30);
     const selectedLabel=selectedQuickTab.querySelector('.mv-video-channel-selected-label');
     check(getComputedStyle(selectedLabel).display==='none',
       '좁은 Quick 채널 검색 셀에서 선택 채널 탭의 텍스트 대신 아이콘을 표시하지 않는다: '+
       quickSources.getBoundingClientRect().width+'px / '+getComputedStyle(selectedLabel).display);
     const selectedChannelTooltip=document.getElementById('mvTooltip');
     selectedQuickTab.dispatchEvent(new PointerEvent('pointerover',{bubbles:true}));
     check(!selectedChannelTooltip.hidden,'아이콘만 남은 Quick 선택 채널 버튼에 툴팁을 표시하지 않는다');
     quickSources.style.width='700px';window.dispatchEvent(new Event('resize'));
     check(selectedChannelTooltip.hidden,'문구가 보이는 Quick 선택 채널 버튼에 중복 툴팁을 표시한다');
     quickSources.style.width=quickSourcesWidth;
     quick.querySelector('[data-mv-quick-video-source="channel-search"]').click();await wait(100);
     check(!document.getElementById('mvQuickVideoChannelSearch').hidden,
       'Quick 채널 검색 탭으로 돌아오지 못했다');
     selectedQuickTab.click();await wait(150);
     check(quick.querySelector('[data-mv-quick-add="video:301"]'),
       'Quick 선택 채널 목록 탭에서 선택 채널을 유지하지 못했다');
     quick.querySelector('[data-mv-quick-video-source="channel-search"]').click();
     const returnQuickInput=document.getElementById('mvQuickVideoChannelSearchInput');
     returnQuickInput.value='채널';returnQuickInput.dispatchEvent(new Event('input',{bubbles:true}));await wait(350);
     check(!document.getElementById('mvQuickVideoChannelPopover').hidden&&
       document.querySelector('#mvQuickVideoChannelPopover [data-mv-quick-video-channel]'),
       'Quick 선택 채널 목록을 거친 뒤 채널 검색 팝오버가 다시 열리지 않는다');
     selectedQuickTab.click();await wait(150);
     quick.querySelector('[data-mv-quick-add="video:301"]').click();
     check(window.__mvState.chosen.some(item=>item.channelId==='video:301'),
       'Quick에서 채널 다시보기 재생 칸을 만들지 못했다');
     quick.querySelector('[data-mv-quick-video-source="platter-search"]').click();
     check(document.getElementById('mvQuickVideoRerankSearchInput').value==='',
       '채널 검색어가 Quick 재정렬 검색칸으로 복사된다');
     const quickRerankControls=document.querySelector('[data-mv-video-rerank-controls="quick"]');
     check(quickRerankControls.querySelector('[data-video-search-trigger="sort"].cheese-search-sort-trigger')&&
       quickRerankControls.querySelector('[data-video-search-trigger="time"]')&&
       !quickRerankControls.querySelector('.cheese-search-options'),
       'Quick 다시보기 검색 정렬·길이 고르기가 표시되지 않는다');
     checkVideoSearchAlignment(quickRerankControls,document.getElementById('mvQuickVideoRerankSearchInput'));
     const rerank=document.getElementById('mvQuickVideoRerankSearchInput');rerank.value='검색어';rerank.dispatchEvent(new Event('input',{bubbles:true}));await wait(350);
     check(document.getElementById('mvQuickVideoChannelSearchInput').value==='채널',
       'Quick 재정렬 검색어가 채널 검색칸을 덮어쓴다');
     const reranked=quick.querySelector('[data-mv-quick-add="video:901"]');
     check(reranked?.querySelector('.mv-card-live')?.textContent==='업로드',
       'Quick 재정렬 검색에 업로드 영상이 없다');
     check(Number(getComputedStyle(document.getElementById('mvQuickVideoRerankSearch')).zIndex)>
       Number(getComputedStyle(reranked.querySelector('.mv-card-badge-row')).zIndex),
       'Quick 재정렬 컨트롤 영역이 썸네일 배지보다 위 레이어에 있지 않다');
     check(!reranked.classList.contains('mv-custom-tooltip'),
       'Quick 후보 카드에 커스텀 툴팁이 남아 있다');
     const quickSortTrigger=quickRerankControls.querySelector('[data-video-search-trigger="sort"]');
     quickSortTrigger.click();
     quickRerankControls.querySelector('[data-video-search-sort="PLAY_COUNT_DESC"]').click();await wait(250);
     check(quickSortTrigger.textContent.trim()==='재생수순'&&window.__quickVideoSearch.at(-1).includes('sort=PLAY_COUNT_DESC')&&
       quick.querySelector('#mvQuickAdd [data-mv-quick-add="video:902"]')===
         quick.querySelector('#mvQuickAdd').firstElementChild,
       'Quick에서 정렬 변경 직후 후보 카드 순서가 갱신되지 않는다');
     for(const id of ['video:101','video:201','video:301'])
       quick.querySelector('[data-mv-quick-drop="'+id+'"]').click();
     check(window.__mvState.chosen.length===2,'테스트 다시보기를 제거하지 못했다');
     document.getElementById('mvQuickClose').click();`,
  );

  await test(
    "Quick 교체 안내가 긴 채널명에서도 한 줄로 유지된다",
    `document.getElementById('mvBack').click();
     const quick=document.getElementById('mvQuick');
     quick.style.width='420px';
     const channel=window.__mvState.chosen[0];
     const originalName=channel.channelName;
     channel.channelName='아주긴채널이름'.repeat(12);
     quick.querySelector('[data-mv-quick-replace="'+channel.channelId+'"]').click();
     const head=quick.querySelector('.mv-quick-head');
     const hint=document.getElementById('mvQuickHint');
     check(getComputedStyle(hint).whiteSpace==='nowrap','교체 안내가 줄바꿈을 허용한다');
     check(hint.scrollWidth>hint.clientWidth,'긴 안내가 말줄임되지 않았다');
     check(hint.dataset.tooltip===hint.textContent,'잘린 안내의 전체 문구 툴팁이 없다');
     check(head.getBoundingClientRect().height<34,'헤더가 두 줄 이상으로 늘어났다');
     quick.querySelector('[data-mv-quick-replace="'+channel.channelId+'"]').click();
     channel.channelName=originalName;
     document.getElementById('mvQuickClose').click();`,
  );

  await test(
    "Quick 비로그인 팔로잉·전용 팔로잉에도 로그인 안내를 표시한다",
    `document.getElementById('mvBack').click();
     window.__followingAuthFailure=true;
     const box=document.getElementById('mvQuickAdd');
     const sort=document.getElementById('mvQuickSort');
     sort.value='viewers-asc';sort.dispatchEvent(new Event('change',{bubbles:true}));
     await wait(200);
     check(box.textContent.includes('치지직에 로그인해 주세요'),
       'Quick 팔로잉 401에 로그인 안내가 없다: '+box.textContent);
     document.querySelector('[data-mv-quick-source="custom"]').click();
     await wait(200);
     check(box.textContent.includes('치지직에 로그인해 주세요'),
       'Quick 전용 팔로잉 401에 로그인 안내가 없다: '+box.textContent);
     window.__followingAuthFailure=false;
     document.querySelector('[data-mv-quick-source="following"]').click();
     sort.value='viewers';sort.dispatchEvent(new Event('change',{bubbles:true}));
     await wait(200);
     check(box.querySelector('.mv-quick-card:not(.is-skeleton)'),
       'Quick 로그인 상태의 목록이 복구되지 않았다');
     document.getElementById('mvQuickClose').click();`,
  );

  await test(
    "Quick 정렬은 카드와 프레임을 유지하며 불러온 목록에 적용된다",
    `const before=window.frameSrcs.length;
     document.getElementById('mvBack').click();
     document.querySelector('[data-mv-quick-source="live"]').click();
     await wait(250);
     const select=document.getElementById('mvQuickSort');
     const rail=document.getElementById('mvQuickAdd');
     const names=()=>[...rail.querySelectorAll('.mv-quick-card-name')]
       .map(node=>node.textContent.trim());
     check(select.value==='viewers','Quick 기본 정렬이 시청자순이 아니다');
     check(select.querySelector('[value="custom"]').disabled,
       '라이브 탭에서 커스텀 순서를 선택할 수 있다');
     select.value='name-asc';select.dispatchEvent(new Event('change',{bubbles:true}));
     check(names().join('|')===names().slice().sort((a,b)=>a.localeCompare(b,'ko',{numeric:true})).join('|'),
       'Quick 채널명 오름차순이 아니다');
     select.value='recommended';select.dispatchEvent(new Event('change',{bubbles:true}));
     await wait(250);
     check(window.__quickLiveSortRequests.at(-1)==='RECOMMEND',
       'Quick 추천순이 API 정렬로 요청되지 않았다');
     const trigger=document.getElementById('mvQuickSortTrigger');
     trigger.click();
     const panel=document.querySelector('.mv-sort-options');
     check(!panel.hidden,'Quick 커스텀 정렬 옵션이 열리지 않았다');
     panel.querySelector('[data-value="viewers-asc"]').click();
     await wait(250);
     check(select.value==='viewers-asc'&&!document.getElementById('mvQuick').hidden,
       'Quick 정렬 항목을 누르자 채널 관리가 닫혔다');
     check(window.frameSrcs.length===before,'Quick 정렬이 재생 프레임을 다시 걸었다');
     document.getElementById('mvQuickClose').click();`,
  );

  // J: 치지직 화면처럼 바로 채팅 입력(시청 화면에서 누르거나, 영상 칸이 FRAME_FOCUS_CHAT 으로 알리거나).
  {
    const prepared = await evaluate(`(()=>{const f=document.getElementById('mvChatFrame');
      if(!f||f.hidden)return 'chat-hidden';const d=f.contentDocument;if(!d)return 'no-doc';
      d.body.innerHTML='<aside id="aside-chatting"><textarea class="live_chatting_input_input__x" placeholder="채팅을 입력해주세요"></textarea></aside>';
      document.activeElement?.blur?.();return 'ok';})()`);
    assert.equal(prepared, "ok", `J 시험 준비 실패: ${prepared}`);
    const pressJ = async (text = "") => {
      await command("Input.dispatchKeyEvent", { type: "keyDown", code: "KeyJ", key: "j", windowsVirtualKeyCode: 74, nativeVirtualKeyCode: 74, ...(text ? { text } : {}) });
      await command("Input.dispatchKeyEvent", { type: "keyUp", code: "KeyJ", key: "j", windowsVirtualKeyCode: 74, nativeVirtualKeyCode: 74 });
      await evaluate("new Promise(r=>setTimeout(r,50))");
    };
    await pressJ("j");
    const top = await evaluate(`(()=>{const f=document.getElementById('mvChatFrame');
      return {top:document.activeElement===f,inner:f.contentDocument.activeElement?.tagName,value:f.contentDocument.querySelector('textarea').value};})()`);
    assert.ok(top.top && top.inner === "TEXTAREA" && top.value === "", `J 를 누르면 채팅 입력창으로 가야 한다 ${JSON.stringify(top)}`);
    checks.push("J: 시청 화면에서 누르면 채팅 칸 입력창으로 간다(글자 j 는 들어가지 않는다)");
    // 영상 칸에서 누른 J(칸 content.js 가 FRAME_FOCUS_CHAT 으로 알린다)
    const fromCell = await evaluate(`(async()=>{const f=document.getElementById('mvChatFrame');
      f.contentDocument.querySelector('textarea').blur();document.body.focus();
      const cell=document.querySelector('.mv-cell[data-channel-id]');
      const e=new MessageEvent('message',{origin:'https://chzzk.naver.com',data:{source:'cheese-platter-multiview',type:'FRAME_FOCUS_CHAT',channelId:cell.dataset.channelId}});
      Object.defineProperty(e,'source',{value:cell.querySelector('iframe').contentWindow});
      window.dispatchEvent(e);
      await new Promise(r=>setTimeout(r,30));
      return {top:document.activeElement===f,inner:f.contentDocument.activeElement?.tagName};})()`);
    assert.ok(fromCell.top && fromCell.inner === "TEXTAREA", `영상 칸의 J 알림으로 채팅 입력창으로 가야 한다 ${JSON.stringify(fromCell)}`);
    checks.push("J: 영상 칸에서 누르면(FRAME_FOCUS_CHAT) 채팅 칸 입력창으로 간다");
    // 글자 입력 중이면 J 는 글자다
    await evaluate(`(()=>{const f=document.getElementById('mvChatFrame');f.contentDocument.querySelector('textarea').blur();
      const i=document.createElement('input');i.id='jProbe';document.body.append(i);i.focus();return true;})()`);
    await pressJ("j");
    const typing = await evaluate(`(()=>{const i=document.getElementById('jProbe');const r={value:i.value,still:document.activeElement===i};i.remove();return r;})()`);
    assert.ok(typing.value === "j" && typing.still, `입력 중인 J 는 글자여야 한다 ${JSON.stringify(typing)}`);
    checks.push("J: 다른 입력칸에서 글자를 치는 중이면 단축키로 쓰지 않는다");
    const contentSrc = readFileSync("src/content.js", "utf8");
    const jBlock = contentSrc.slice(contentSrc.indexOf("  // 멀티뷰 J:"), contentSrc.indexOf("  // 우리 팝업 플레이어 iframe 안인지"));
    assert.match(jBlock, /if \(IS_MULTIVIEW_FRAME \|\| IS_MULTIVIEW_CHAT_FRAME\) \{\s*window\.addEventListener\("keydown"/);
    assert.match(jBlock, /e\.preventDefault\(\);\s*e\.stopImmediatePropagation\(\);\s*try \{\s*window\.parent\.postMessage\(\{\s*source: MULTIVIEW_MESSAGE,\s*type: "FRAME_FOCUS_CHAT"/);
    assert.match(jBlock, /\}, true\);/);
    checks.push("J: 영상 칸은 치지직 J(칸 안 채팅 펼치기)를 막고 시청 화면에 알린다, 채팅 칸은 제 입력창으로");
  }

  await test(
    "내 배치 채팅 2: 칸마다 채팅을 따로 띄우고, 채널·숨기기·분리를 칸마다 한다",
    `window.__nativeChatPopups=window.__nativeChatPopups||[];
     const cellIds=[...document.querySelectorAll('.mv-cell')].map(c=>c.dataset.channelId);
     const count=cellIds.length;
     const slots=['m','a','b','c','d','e','f','g','h'].slice(0,count);
     const originalId=document.querySelector('[data-mv-pop-toggle="layout"]')&&[...document.querySelectorAll('[data-mv-set-layout].is-on')].map(n=>n.dataset.mvSetLayout)[0];
     await chrome.storage.local.set({cheeseMultiviewCustomLayouts:[{id:'custom-chat2x',name:'채팅 둘',chat:'inset',
       cells:[[...slots,'x'],[...slots,'q']]}]});
     await wait(50);
     document.querySelector('[data-mv-pop-toggle="layout"]').click();
     const option=document.querySelector('[data-mv-set-layout="custom-chat2x"]');
     check(option,'내 배치가 시청 화면 배치 메뉴에 없다');
     const beforeSrcs=window.frameSrcs.length;
     option.click();
     await wait(120);
     const pane=document.querySelector('[data-mv-extra-chat="q"]');
     check(pane&&pane.style.gridArea.startsWith('q')&&pane.querySelector('.mv-extra-chat-label').textContent==='채팅 2','채팅 2 칸이 생기지 않았다');
     const frame=pane.querySelector('iframe');
     check(!pane.querySelector('select'),'채팅 2 채널 고르기에 기본 select 를 쓰지 않는다');
     const menu=pane.querySelector('.mv-extra-chat-list');
     const pick=async(id)=>{pane.querySelector('.mv-extra-chat-select').click();menu.querySelector('[data-mv-extra-chat-pick="'+id+'"]').click();await wait(60);};
     // 다시보기도 채팅 2 에서 본다(채팅 1 과 따로 그린 다시보기 채팅, 프레임은 비운다).
     const vod=window.__mvState.chosen.find(c=>c.mediaType==='video'&&c.channelId!==window.__mvState.chatChannelId)||
       window.__mvState.chosen.find(c=>c.mediaType==='video');
     if(vod){
       if(window.__mvState.extraChatChannels.q!==vod.channelId)await pick(vod.channelId);
       const feed=pane.querySelector('.mv-vod-chat-feed');
       check(feed&&!feed.hidden&&frame.hidden&&feed.id==='mvVodChatFeed--q'&&pane.classList.contains('is-vod'),'채팅 2 에 다시보기 채팅을 그린다');
       check(feed.querySelector('#mvVodBadgeChatTrigger--q')&&feed.querySelector('#mvVodChatCompose--q')&&feed.querySelector('#mvVodChatList--q.mv-vod-chat-list'),
         '채팅 2 다시보기에도 배지 모아보기 알약·로컬 채팅 입력·목록이 있다');
       check(pane.querySelector('[data-mv-extra-chat-popout]').disabled,'다시보기 채팅은 분리 단추를 잠근다');
       check(pane.querySelector('.mv-extra-chat-select-label').textContent.includes('다시보기'),'채팅 2 메뉴에 다시보기라고 보인다');
       check(document.querySelectorAll('#mvVodChatFeed').length===1,'채팅 1 의 다시보기 채팅 요소와 id 가 겹치지 않는다');
       const live=window.__mvState.chosen.find(c=>c.mediaType!=='video');
       await pick(live.channelId);
       check(feed.hidden&&!frame.hidden&&!pane.classList.contains('is-vod'),'라이브로 바꾸면 다시보기 채팅을 거두고 치지직 채팅창을 띄운다');
     }
     const src=frame.getAttribute('data-test-src')||'';
     const chosen=window.__mvState.extraChatChannels.q;
     check(/\\/live\\/[0-9a-f]{32}\\/chat\\?/.test(src)&&src.includes('cheeseMultiChat=1')&&src.includes(chosen),'채팅 2 프레임: '+src);
     check(window.frameSrcs.slice(beforeSrcs).filter(x=>x.includes('cheeseMulti=1')).length===0,'배치를 바꾸며 영상 칸을 다시 불렀다');
     pane.querySelector('.mv-extra-chat-select').click();
     const options=[...menu.querySelectorAll('[data-mv-extra-chat-pick]')].map(o=>o.dataset.mvExtraChatPick);
     check(!menu.hidden&&getComputedStyle(menu).position==='fixed'&&options.length>=1&&
       options.every(v=>/^[0-9a-f]{32}$/.test(v)||/^video:\\d+$/.test(v)),'채팅 2 채널 고르기(펼침 메뉴, 라이브·다시보기): '+options);
     pane.querySelector('.mv-extra-chat-select').click();
     check(menu.hidden,'채널 메뉴를 다시 누르면 닫힌다');
     // 다른 채널로 바꾸면 그 채팅을 새로 띄운다
     const otherLive=options.find(v=>v!==chosen&&/^[0-9a-f]{32}$/.test(v));
     if(otherLive){
       pane.querySelector('.mv-extra-chat-select').click();
       menu.querySelector('[data-mv-extra-chat-pick="'+otherLive+'"]').click();
       await wait(30);
       check(menu.hidden&&(frame.getAttribute('data-test-src')||'').includes(otherLive),'채팅 2 채널 바꾸기');
     }
     // 숨기기 → 프레임 비우고 안내, 보이기 → 다시
     pane.querySelector('[data-mv-extra-chat-hide]').click();
     check(pane.classList.contains('is-hidden')&&frame.hidden&&!pane.querySelector('.mv-extra-chat-note').hidden&&
       pane.querySelector('[data-mv-extra-chat-hide]').textContent==='보이기','채팅 2 숨기기');
     const srcsBeforeLayout=window.frameSrcs.length;
     document.querySelector('[data-mv-pop-toggle="layout"]').click();
     document.querySelector('[data-mv-pop-toggle="layout"]').click();
     await wait(30);
     check(window.frameSrcs.length===srcsBeforeLayout,'배치를 다시 그려도 숨긴 채팅을 다시 부르지 않는다');
     pane.querySelector('[data-mv-extra-chat-restore]').click();
     check(!pane.classList.contains('is-hidden')&&!frame.hidden,'채팅 2 보이기');
     // 분리 → 치지직 채팅창, 칸은 안내·되돌리기
     pane.querySelector('[data-mv-extra-chat-popout]').click();
     await wait(60);
     const popup=window.__nativeChatPopups.at(-1);
     check(popup&&popup.url.includes('/chat')&&pane.classList.contains('is-popped-out')&&frame.hidden,'채팅 2 분리');
     check(!document.getElementById('mvStage').classList.contains('is-chat-popped-out'),'채팅 2 를 분리해도 채팅 1 은 그대로');
     pane.querySelector('[data-mv-extra-chat-restore]').click();
     await wait(30);
     check(popup.closed&&!pane.classList.contains('is-popped-out')&&!frame.hidden,'채팅 2 되돌리기(분리 창 닫기)');
     // 구성에 채팅 2 채널을 담는다
     await wait(350);
     const stored=window.sessionStore['cheeseMultiviewSetup:'+window.__handoffId];
     check(stored?.extraChats?.q===window.__mvState.extraChatChannels.q,'구성에 채팅 2 채널을 담는다: '+JSON.stringify(stored?.extraChats));
     // 다른 배치로 바꾸면 채팅 2 칸을 치운다
     document.querySelector('[data-mv-pop-toggle="layout"]').click();
     const back=[...document.querySelectorAll('[data-mv-set-layout]')].find(o=>o.dataset.mvSetLayout!=='custom-chat2x');
     back.click();
     await wait(80);
     check(!document.querySelector('[data-mv-extra-chat]'),'다른 배치면 채팅 2 칸을 치운다');
     await chrome.storage.local.set({cheeseMultiviewCustomLayouts:[]});
     await wait(30);`,
  );

  await test(
    "채널 관리 전용 팔로잉 '전체'는 고르기 화면처럼 구역(즐겨찾기·그룹) 제목으로 나눠 보인다",
    `const quick=document.getElementById('mvQuick');
     const wasHidden=quick.hidden;
     if(wasHidden)document.getElementById('mvBack').click();
     const rail=document.getElementById('mvQuickAdd');
     quick.querySelector('[data-mv-quick-source="following"]').click();
     await wait(300);
     const ids=[...rail.querySelectorAll('[data-mv-quick-add]')].map(n=>n.dataset.mvQuickAdd);
     check(ids.length>=2,'팔로잉 후보가 2개 미만이다: '+ids);
     const saved={...window.localStore};
     Object.assign(window.localStore,{cheeseFollowFavorites:[ids[0]],cheeseFollowFavOrder:[ids[0]],
       cheeseFollowCustomGroups:[{id:'qg1',name:'퀵 그룹',channelIds:[ids[1],ids[0]]}],cheeseFollowGroupOrder:['qg1']});
     quick.querySelector('[data-mv-quick-source="custom"]').click();
     await wait(450);
     const nodes=[...rail.children];
     const heads=nodes.filter(n=>n.classList.contains('mv-quick-section-head')).map(n=>n.querySelector('.mv-section-name').textContent);
     check(heads[0]==='즐겨찾기'&&heads[1]==='퀵 그룹','구역 제목이 없다: '+heads+' / '+rail.textContent.slice(0,200));
     const at=(sel)=>nodes.findIndex(n=>n.matches(sel));
     check(at('[data-mv-quick-add="'+ids[0]+'"]')>at('.mv-quick-section-head')&&
       at('[data-mv-quick-add="'+ids[1]+'"]')>nodes.findIndex((n,i)=>i>0&&n.classList.contains('mv-quick-section-head')),
       '채널이 자기 구역 제목 아래에 있지 않다');
     check(rail.querySelectorAll('[data-mv-quick-add="'+ids[0]+'"]').length===1,'두 구역에 든 채널은 앞 구역에 한 번만');
     const head=rail.querySelector('.mv-quick-section-head');
     check(getComputedStyle(head).gridColumnStart==='1'&&getComputedStyle(head).gridColumnEnd==='-1','구역 제목이 격자 한 줄을 다 쓰지 않는다');
     window.localStore=saved;
     quick.querySelector('[data-mv-quick-source="following"]').click();
     await wait(200);
     if(wasHidden&&!quick.hidden)document.getElementById('mvBack').click();`,
  );

  await test(
    "채널 관리: 카드의 카테고리·태그 칩과 카테고리 검색",
    `const quick=document.getElementById('mvQuick');
     const wasHidden=quick.hidden;
     if(wasHidden)document.getElementById('mvBack').click();
     const rail=document.getElementById('mvQuickAdd');
     quick.querySelector('[data-mv-quick-source="following"]').click();
     await wait(300);
     const chip=rail.querySelector('.mv-card-category-chip.is-filter');
     check(chip,'채널 관리 카드에 누를 수 있는 카테고리 칩이 없다: '+rail.innerHTML.slice(0,300));
     const before=document.querySelectorAll('.mv-cell').length;
     chip.click();
     await wait(300);
     check(quick.querySelector('[data-mv-quick-source="search"]').getAttribute('aria-pressed')==='true','검색 탭으로 가지 않았다');
     check(document.querySelectorAll('.mv-cell').length===before,'칩을 눌렀는데 채널을 추가했다');
     const pill=document.getElementById('mvQuickSearchFilter');
     check(!pill.hidden&&pill.textContent.includes('카테고리 · 게임')&&rail.querySelectorAll('[data-mv-quick-add]').length===2,
       '채널 관리 카테고리 라이브: '+pill.textContent+' / '+rail.textContent);
     const quickMode=()=>quick.querySelector('[data-mv-quick-search-mode][aria-pressed="true"]')?.dataset.mvQuickSearchMode;
     check(quickMode()==='category','채널 관리: 카테고리 칩인데 검색 종류가 카테고리가 아니다: '+quickMode());
     pill.querySelector('[data-mv-filter-clear]').click();
     await wait(300);
     quick.querySelector('[data-mv-quick-source="live"]').click();
     await wait(400);
     const tagChip=rail.querySelector('.mv-card-tag-chip.is-filter');
     check(tagChip,'채널 관리 카드에 누를 수 있는 태그 칩이 없다');
     window.__quickTagFixture=tagChip.dataset.mvFilterTag;
     tagChip.click();
     await wait(300);
     check(pill.textContent.includes('태그 · #'+window.__quickTagFixture)&&rail.querySelector('[data-mv-quick-add="00000000000000000000000000000398"]'),
       '채널 관리 태그 칩: '+rail.textContent);
     check(quickMode()==='channel','채널 관리: 태그 칩인데 검색 종류가 채널·태그가 아니다: '+quickMode());
     window.__quickTagFixture='';
     const input=document.getElementById('mvQuickSearch');
     quick.querySelector('[data-mv-quick-search-mode="title"]').click();
     input.value='롤';input.dispatchEvent(new Event('input',{bubbles:true}));
     await wait(400);
     check(quickMode()==='title'&&input.placeholder==='방송 제목으로 찾기'&&rail.querySelector('[data-mv-quick-add="000000000000000000000000000003a2"]'),
       '채널 관리 방제 검색: '+rail.textContent);
     quick.querySelector('[data-mv-quick-search-mode="category"]').click();
     input.value='게임';input.dispatchEvent(new Event('input',{bubbles:true}));
     await wait(400);
     const cat=rail.querySelector('[data-mv-category-pick]');
     check(cat&&rail.classList.contains('is-categories')&&pill.hidden,'채널 관리 카테고리 카드: '+rail.textContent);
     cat.click();
     await wait(300);
     check(pill.textContent.includes('카테고리 · 게임 토크')&&rail.querySelectorAll('[data-mv-quick-add]').length===2&&!rail.classList.contains('is-categories'),
       '채널 관리 카테고리 카드를 눌러도 그 라이브가 아니다');
     quick.querySelector('[data-mv-quick-search-mode="channel"]').click();
     input.value='';input.dispatchEvent(new Event('input',{bubbles:true}));
     await wait(350);
     quick.querySelector('[data-mv-quick-source="following"]').click();
     await wait(200);
     if(wasHidden&&!quick.hidden)document.getElementById('mvBack').click();`,
  );

  await test(
    "Quick 검색은 빈 상태에서도 손잡이를 유지하고 다음 채널 페이지를 읽는다",
    `document.getElementById('mvBack').click();
     const quick=document.getElementById('mvQuick');
     const search=quick.querySelector('[data-mv-quick-source="search"]');
     const input=document.getElementById('mvQuickSearch');
     const rail=document.getElementById('mvQuickAdd');
     search.click();
     input.value='';input.dispatchEvent(new Event('input',{bubbles:true}));
     await wait(80);
     const panelRect=quick.getBoundingClientRect();
     const handleRect=document.getElementById('mvQuickResize').getBoundingClientRect();
     check(Math.abs(handleRect.right-panelRect.right)<=12&&Math.abs(handleRect.bottom-panelRect.bottom)<=12,
       '빈 검색에서 크기 조절 손잡이가 오른쪽 아래에 없다: '+
       [handleRect.right-panelRect.right,handleRect.bottom-panelRect.bottom]);
     input.value='페이지';input.dispatchEvent(new Event('input',{bubbles:true}));
     await wait(340);
     for(let i=0;i<7&&!window.__quickSearchOffsets.includes(30);i++){
       rail.scrollTop=rail.scrollHeight;
       rail.dispatchEvent(new Event('scroll'));
       await wait(100);
     }
     await wait(100);
     check(window.__quickSearchOffsets.includes(30),
       'Quick 검색 다음 페이지(offset=30)를 요청하지 않았다: '+window.__quickSearchOffsets);
     check(rail.querySelectorAll('[data-mv-quick-add]').length===32,
       'Quick 검색 다음 페이지 카드가 이어지지 않았다: '+rail.querySelectorAll('[data-mv-quick-add]').length);
     document.getElementById('mvQuickClose').click();`,
  );

  await test(
    "헤더 팝오버와 채널 관리는 동시에 열리지 않는다",
    `const quick=document.getElementById('mvQuick');
     const popOf=(n)=>document.querySelector('[data-mv-pop="'+n+'"] .mv-pop-panel');
     const toggleOf=(n)=>document.querySelector('[data-mv-pop-toggle="'+n+'"]');
     const beforeSrcs=window.frameSrcs.length;
     const beforeFrames=[...document.querySelectorAll('iframe')];
     const beforeChosen=document.querySelectorAll('.mv-cell').length;

     // 1) mv-pop 열림 → 채널 관리 열기 → mv-pop 닫힘
     toggleOf('main').click();
     check(!popOf('main').hidden,'메인 팝오버가 열리지 않았다');
     document.getElementById('mvBack').click();
     await wait(60);
     check(!quick.hidden,'채널 관리가 열리지 않았다');
     check(popOf('main').hidden,'채널 관리를 열었는데 메인 팝오버가 남아 있다');
     check(toggleOf('main').getAttribute('aria-expanded')==='false',
       'aria-expanded 가 정리되지 않았다');

     // 2) 채널 관리 열림 → 볼륨 팝오버 → 채널 관리 닫힘
     toggleOf('volume').click();
     await wait(60);
     check(!popOf('volume').hidden,'볼륨 팝오버가 열리지 않았다');
     check(quick.hidden,'볼륨 팝오버를 열었는데 채널 관리가 남아 있다');

     // 3) 채널 관리 → 싱크 팝오버
     document.getElementById('mvBack').click();
     await wait(60);
     check(!quick.hidden && popOf('volume').hidden,'채널 관리 재진입이 안 됐다');
     document.getElementById('mvSyncBtn').click();
     await wait(60);
     check(!popOf('sync').hidden,'싱크 팝오버가 열리지 않았다');
     check(quick.hidden,'싱크 팝오버를 열었는데 채널 관리가 남아 있다');

     // 4) 통계 팝오버 → 채널 관리: stats 폴링이 '실제로' 멈춰야 한다.
     //    ⚠ 패널이 hidden 인지만 보면 폴링이 계속 돌아도 통과한다.
     const statsReqs=()=>window.sentMessages
       .filter(m=>m.data?.type==='REQUEST_MULTIVIEW_STATS').length;
     document.getElementById('mvStatsBtn').click();
     await wait(60);
     check(!popOf('stats').hidden,'통계 팝오버가 열리지 않았다');
     const openedAt=statsReqs();
     await wait(1400);
     const whileOpen=statsReqs();
     check(whileOpen>openedAt,'통계 패널을 열었는데 폴링 요청이 없다: '+openedAt+' → '+whileOpen);
     // 채널 관리를 열면 통계 패널이 닫히고 폴링도 멈춘다.
     document.getElementById('mvBack').click();
     await wait(60);
     check(popOf('stats').hidden,'채널 관리를 열었는데 통계 패널이 남아 있다');
     const stoppedAt=statsReqs();
     await wait(1500);
     check(statsReqs()===stoppedAt,
       '통계 패널이 닫혔는데 폴링이 계속된다: '+stoppedAt+' → '+statsReqs());

     // 5) Escape 는 둘 다 닫는다
     document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
     await wait(60);
     check(quick.hidden,'Escape 로 채널 관리가 닫히지 않았다');
     check(popOf('sync').hidden && popOf('stats').hidden,'Escape 로 팝오버가 닫히지 않았다');

     // Quick 상태(교체 대상·탭)는 패널 전환만으로 초기화되지 않는다
     // 채팅 칸의 자동 재연결(응답 없는 테스트 채팅이 주기적으로 cheeseRetry 로 다시 건다)은 패널 전환과 무관하다.
     const panelReloads=window.frameSrcs.slice(beforeSrcs).filter(src=>!(src.includes('/chat?')&&src.includes('cheeseRetry=')));
     check(panelReloads.length===0,'패널 전환으로 iframe src 가 바뀌었다: '+panelReloads.join(' | '));
     const afterFrames=[...document.querySelectorAll('iframe')];
     check(afterFrames.length===beforeFrames.length &&
       afterFrames.every((f,i)=>f===beforeFrames[i]),'iframe 노드가 교체됐다');
     check(document.querySelectorAll('.mv-cell').length===beforeChosen,'칸 수가 바뀌었다');`,
  );

  await test(
    "패널을 20회 번갈아 열어도 프레임을 다시 걸지 않는다",
    `const beforeSrcs=window.frameSrcs.length;
     const beforeFrames=[...document.querySelectorAll('iframe')];
     const beforeMain=document.getElementById('mvMainValue').textContent;
     const beforeLayout=document.getElementById('mvLayoutValue').textContent;
     const beforeSide=document.getElementById('mvSideValue').textContent;
     for(let i=0;i<20;i++){
       document.getElementById('mvBack').click();
       await wait(10);
       document.querySelector('[data-mv-pop-toggle="'+(i%2?'volume':'layout')+'"]').click();
       await wait(10);
     }
     document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
     await wait(40);
     // 채팅 칸의 자동 재연결(응답 없는 테스트 채팅이 주기적으로 cheeseRetry 로 다시 건다)은 패널 전환과 무관하다.
     const reloaded=window.frameSrcs.slice(beforeSrcs).filter(src=>!(src.includes('/chat?')&&src.includes('cheeseRetry=')));
     check(reloaded.length===0,
       '반복 전환으로 iframe src 가 바뀌었다: '+reloaded.length+' '+reloaded.join(' | '));
     const afterFrames=[...document.querySelectorAll('iframe')];
     check(afterFrames.length===beforeFrames.length &&
       afterFrames.every((f,i)=>f===beforeFrames[i]),'반복 전환으로 iframe 노드가 교체됐다');
     check(document.getElementById('mvMainValue').textContent===beforeMain,'메인 채널이 바뀌었다');
     check(document.getElementById('mvLayoutValue').textContent===beforeLayout,'배치가 바뀌었다');
     check(document.getElementById('mvSideValue').textContent===beforeSide,'채팅 위치가 바뀌었다');`,
  );

  await test(
    "싱크 패널은 세션 안에서만 켜지고 프레임을 다시 걸지 않는다",
    `const before=window.frameSrcs.length;
     document.getElementById('mvSyncBtn').click();
     const panel=document.getElementById('mvSyncPop');
     check(!panel.hidden,'싱크 패널이 열리지 않았다');
     check(panel.querySelectorAll('.mv-sync-row').length===2,'채널별 상태가 없다');
     const auto=panel.querySelector('#mvSyncAuto');
     check(panel.querySelector('#mvSyncOff').getAttribute('aria-pressed')==='true',
       '초기 꺼짐 모드가 선택되지 않았다');
     auto.click();
     check(document.getElementById('mvSyncValue').textContent==='자동','자동 모드가 표시되지 않는다');
     panel.querySelector('#mvSyncAuto').click();
     check(window.__mvState.sync.mode==='off','자동을 다시 누르면 싱크가 꺼져야 한다');
     panel.querySelector('#mvSyncManual').click();
     check(window.__mvState.sync.mode==='manual','수동 모드로 바뀌지 않는다');
     panel.querySelector('#mvSyncOff').click();
     check(window.__mvState.sync.mode==='off','수동에서 싱크를 끌 수 없다');
     document.body.click();
     check(panel.hidden,'싱크 패널이 닫히지 않았다');
     check(window.frameSrcs.length===before,'싱크 조작으로 프레임을 다시 걸었다');`,
  );

  await test(
    "Quick 상태 기억 OFF는 새로 열 때 기본 탭과 빈 검색으로 돌아간다",
    `document.getElementById('mvBack').click();
     document.querySelector('[data-mv-quick-source="search"]').click();
     const search=document.getElementById('mvQuickSearch');
     search.value='테스트';
     search.dispatchEvent(new Event('input',{bubbles:true}));
     document.getElementById('mvQuickClose').click();
     document.getElementById('mvBack').click();
     check(document.querySelector('[data-mv-quick-source="following"]').getAttribute('aria-pressed')==='true',
       'Quick이 기본 탭으로 돌아가지 않았다');
     check(search.value==='','검색어가 남았다');
     document.getElementById('mvQuickClose').click();`,
  );

  await test(
    "Quick 상태 기억 ON은 탭과 검색어를 복원한다",
    `await chrome.storage.local.set({cheeseMultiviewRememberQuickState:true});
     document.getElementById('mvBack').click();
     document.querySelector('[data-mv-quick-source="search"]').click();
     const search=document.getElementById('mvQuickSearch');
     search.value='봉누도';
     search.dispatchEvent(new Event('input',{bubbles:true}));
     await wait(350);
     const quickSort=document.getElementById('mvQuickSort');
     quickSort.value='name-desc';
     quickSort.dispatchEvent(new Event('change',{bubbles:true}));
     document.getElementById('mvQuickClose').click();
     await wait(20);
     check(window.localStore.cheeseMultiviewQuickState?.keyword==='봉누도',
       '검색어가 저장되지 않았다');
     check(window.localStore.cheeseMultiviewQuickState?.sortBySource?.search==='name-desc',
       '검색 탭 정렬이 저장되지 않았다');
     document.getElementById('mvBack').click();
     check(document.querySelector('[data-mv-quick-source="search"]').getAttribute('aria-pressed')==='true',
       '검색 탭을 복원하지 않았다');
     check(search.value==='봉누도','검색어를 복원하지 않았다');
     check(quickSort.value==='name-desc','검색 탭 정렬을 복원하지 않았다');
     document.querySelector('[data-mv-quick-source="following"]').click();
     await wait(250);
     quickSort.value='viewers-asc';
     quickSort.dispatchEvent(new Event('change',{bubbles:true}));
     await wait(20);
     check(window.localStore.cheeseMultiviewQuickState?.sortBySource?.following==='viewers-asc',
       '팔로잉 탭 정렬이 검색 탭 정렬과 별도로 저장되지 않았다');
     document.querySelector('[data-mv-quick-source="search"]').click();
     await wait(250);
     check(quickSort.value==='name-desc','다른 탭 정렬을 바꾼 뒤 검색 정렬이 유지되지 않았다');
     document.getElementById('mvQuickClose').click();
     await chrome.storage.local.set({cheeseMultiviewRememberQuickState:false});`,
  );

  await test(
    "Quick 머리말 드래그 위치는 닫았다 다시 열어도 유지된다",
    `document.getElementById('mvBack').click();
     const quick=document.getElementById('mvQuick');
     const head=quick.querySelector('.mv-quick-head');
     const before=quick.getBoundingClientRect();
     const target=head.querySelector('strong');
     let captured=-1;
     head.setPointerCapture=id=>{captured=id};
     head.hasPointerCapture=id=>captured===id;
     target.dispatchEvent(new PointerEvent('pointerdown',{
       bubbles:true,pointerId:81,button:0,clientX:before.left+30,clientY:before.top+12}));
     head.dispatchEvent(new PointerEvent('pointermove',{
       bubbles:true,pointerId:81,button:0,clientX:before.left+130,clientY:before.top+62}));
     head.dispatchEvent(new PointerEvent('pointerup',{
       bubbles:true,pointerId:81,button:0,clientX:before.left+130,clientY:before.top+62}));
     const moved=quick.getBoundingClientRect();
     check(moved.left>before.left+20,'Quick 위치가 이동하지 않았다');
     document.getElementById('mvQuickClose').click();
     document.getElementById('mvBack').click();
     check(Math.abs(quick.getBoundingClientRect().left-moved.left)<2,
       '다시 열 때 Quick 위치가 사라졌다');
     document.getElementById('mvQuickClose').click();`,
  );

  await test(
    "채팅 제목 선택기는 영상 프레임을 유지하고 채팅 채널만 바꾼다",
    `const videos=[...document.querySelectorAll('.mv-cell iframe')];
     const before=window.frameSrcs.length;
     const title=document.getElementById('mvChatTitle');
     check(title.classList.contains('mv-pop-button')&&title.querySelector('svg.mv-chat-title-chevron'),
       '채팅 제목이 팝오버 버튼 스타일 또는 SVG chevron을 사용하지 않는다');
     title.click();
     const list=document.getElementById('mvChatTitleList');
     check(!list.hidden && list.getAttribute('role')==='listbox','채팅 선택기가 열리지 않았다');
     check(list.classList.contains('mv-pop-panel')&&list.querySelector('.mv-pop-option'),
       '채팅 선택 항목이 공용 팝오버 목록 스타일을 사용하지 않는다');
     const current=document.getElementById('mvChatValue').textContent;
     const choice=[...list.querySelectorAll('[data-mv-set-chat]')]
       .find(button=>button.textContent!==current);
     check(choice,'다른 채팅 채널이 없다');
     choice.click();
     check(list.hidden,'채팅 선택기가 닫히지 않았다');
     check(videos.every((frame,i)=>document.querySelectorAll('.mv-cell iframe')[i]===frame),
       '영상 프레임이 교체됐다');
     check(!window.frameSrcs.slice(before).some(src=>src.includes('cheeseMulti=1')),
       '영상 주소가 다시 설정됐다');
     document.getElementById('mvChatTitle').click();
     document.getElementById('mvChatTitle').dispatchEvent(new KeyboardEvent('keydown',{
       key:'Escape',bubbles:true}));
     check(list.hidden,'Escape로 선택기가 닫히지 않았다');
     document.getElementById('mvChatTitle').click();
     document.body.click();
     check(list.hidden,'바깥을 눌러도 채팅 선택기가 닫히지 않았다');`,
  );

  await test(
    "싱크 통계 100회 갱신에도 패널 컨트롤의 DOM identity를 유지한다",
    `document.getElementById('mvSyncBtn').click();
     const panel=document.getElementById('mvSyncPop');
     const tick=window.syncTickCallbacks.at(-1);
     check(typeof tick==='function','싱크 타이머를 찾지 못했다');
     const row=panel.querySelector('.mv-sync-row');
     const list=panel.querySelector('.mv-sync-list');
     const controls=row.querySelector('.mv-sync-controls');
     const ref=row.querySelector('[data-mv-sync-ref]');
     const offset=row.querySelector('[data-mv-sync-offset]');
     const output=row.querySelector('[data-mv-sync-output]');
     const counts=['.mv-sync-row','.mv-sync-controls','button','output']
       .map(selector=>panel.querySelectorAll(selector).length);
     document.getElementById('mvBack').focus();
     for(let i=0;i<100;i++){
       const id=row.dataset.mvSyncRow;
       const frame=document.querySelector('.mv-cell[data-channel-id="'+id+'"] iframe');
       const message=new MessageEvent('message',{
         origin:'https://chzzk.naver.com',
         data:{source:'cheese-platter-multiview',type:'FRAME_SYNC_STATS',channelId:id,
           stats:{nativeDelaySec:2+i/100,bufferAheadSec:1,edgeLagSec:1,
             currentTime:10,playbackRate:1,readyState:4,generation:1}}
       });
       Object.defineProperty(message,'source',{value:frame.contentWindow});
       window.dispatchEvent(message);
       tick();
     }
     check(panel.querySelector('.mv-sync-list')===list,'목록이 교체됐다');
     check(panel.querySelector('.mv-sync-row')===row,'행이 교체됐다');
     check(row.querySelector('.mv-sync-controls')===controls,'컨트롤이 교체됐다');
     check(row.querySelector('[data-mv-sync-ref]')===ref,'기준 버튼이 교체됐다');
     check(row.querySelector('[data-mv-sync-offset]')===offset,'offset 버튼이 교체됐다');
     check(row.querySelector('[data-mv-sync-output]')===output,'출력이 교체됐다');
     check(['.mv-sync-row','.mv-sync-controls','button','output'].every((selector,i)=>
       panel.querySelectorAll(selector).length===counts[i]),'요소 수가 늘었다');
     document.body.click();`,
  );

  await test(
    "팝오버를 열면 고른 채널이 모두 나오고 바깥을 누르면 닫힌다",
    `document.querySelector('[data-mv-pop-toggle="main"]').click();
     const panel=document.getElementById('mvMainPanel');
     check(!panel.hidden,'팝오버가 열리지 않았다');
     check(panel.querySelectorAll('[data-mv-set-main]').length===2,
       '메인 후보가 2개가 아니다');
     check(panel.querySelectorAll('.mv-pop-option.is-on').length===1,
       '현재 선택 표시가 1개가 아니다');
     document.body.click();
     check(panel.hidden,'바깥 클릭으로 닫히지 않았다');`,
  );

  await test(
    "팝오버는 버튼을 눌러야만 열리고 그 밖을 누르면 닫힌다",
    `closeAll();
     const panel=document.getElementById('mvMainPanel');
     // 1) 버튼이 아닌 곳을 눌러서 열리면 안 된다.
     document.getElementById('mvTopbar').click();
     check(panel.hidden,'막대를 눌렀는데 팝오버가 열렸다');
     document.querySelector('[data-mv-pop="main"]').click();
     check(panel.hidden,'래퍼를 눌렀는데 팝오버가 열렸다');
     // 2) 버튼 안의 글자(span)를 눌러도 열려야 한다.
     document.querySelector('[data-mv-pop-toggle="main"] .mv-pop-value').click();
     check(!panel.hidden,'버튼 안 글자를 눌렀는데 안 열렸다');
     // 3) 열린 상태에서 '팝오버 래퍼의 버튼 바깥'을 누르면 닫혀야 한다.
     //    (예전 규칙은 .mv-pop 전체를 바깥으로 안 쳐서 닫히지 않았다.)
     document.querySelector('[data-mv-pop="side"]').click();
     check(panel.hidden,'다른 팝오버 래퍼를 눌렀는데 안 닫혔다');
     // 4) 패널 안의 빈 곳을 누르면 닫히지 않아야 한다(항목을 고르는 중).
     document.querySelector('[data-mv-pop-toggle="main"]').click();
     check(!panel.hidden,'다시 열리지 않았다');
     panel.click();
     check(!panel.hidden,'패널 안을 눌렀는데 닫혔다');
     // 5) 버튼을 다시 누르면 닫힌다.
     document.querySelector('[data-mv-pop-toggle="main"]').click();
     check(panel.hidden,'다시 눌렀는데 안 닫혔다');`,
  );

  await test(
    "메인을 바꿔도 프레임을 다시 걸지 않고 상태 메시지만 보낸다",
    `// 영상 프레임만 센다. 채팅 프레임은 '메인 따라가기' 로 같이 바뀌는 게 정상이다.
     const videoSrcs=()=>window.frameSrcs.filter(s=>s.includes('cheeseMulti=1'));
     const before=videoSrcs().length;
     window.sentMessages.length=0;
     const cells=[...document.querySelectorAll('.mv-cell')];
     const sub=cells.find(c=>!c.classList.contains('is-main'));
     const subId=sub.dataset.channelId;
     const prevMain=document.querySelector('.mv-cell.is-main').dataset.channelId;
     sub.querySelector('[data-mv-promote]').click();
     await wait(100);
     // 핵심: 방송이 다시 로드되면 안 된다.
     check(videoSrcs().length===before,
       '메인 변경으로 영상 프레임이 다시 걸렸다('+(videoSrcs().length-before)+'개)');
     // 채팅은 메인을 따라가야 한다.
     const chat=[...window.frameSrcs].reverse().find(s=>s.includes('cheeseMultiChat=1'));
     check(chat.includes(subId),'채팅이 새 메인을 따라가지 않았다');
     // 대신 두 칸에 상태 지시가 가야 한다.
     const msgs=window.sentMessages.filter(m=>m.data?.type==='SET_MULTIVIEW_STATE');
     check(msgs.length===2,'상태 메시지가 2개가 아니라 '+msgs.length+'개');
     const toNew=msgs.find(m=>m.data.channelId===subId);
     const toOld=msgs.find(m=>m.data.channelId===prevMain);
     check(toNew && toNew.data.muted===false,'새 메인에 소리 켜기 지시가 없다');
     check(toNew.data.quality==='native' && toNew.data.qualityPolicy==='native',
       '새 메인 화질 지시가 기본 native 정책이 아니다');
     check(toOld && toOld.data.muted===true,'이전 메인에 음소거 지시가 없다');
     // 역할이 바뀌어도 화질 상한을 새로 걸지 않는다(치지직 화질 선택·사용자 선택 유지).
     check(toOld.data.quality==='native' && toOld.data.qualityPolicy==='native',
       '이전 메인에 화질 상한이 새로 걸렸다');
     // 보내는 대상 origin 을 치지직으로 한정해야 한다.
     check(msgs.every(m=>m.origin==='https://chzzk.naver.com'),
       '메시지 대상 origin 이 치지직이 아니다');
     const nowMain=document.querySelector('.mv-cell.is-main');
     check(nowMain.dataset.channelId===subId,'메인 표시가 옮겨가지 않았다');
     // 메인 변경은 역할 표시를 함께 보낸다. '메인 고화질 · 보조 480p로 시작' 이 꺼져 있으면
     // 시작 화질 목표는 없다(각 칸의 선택을 그대로 둔다).
     check(Number.isSafeInteger(toNew.data.qualityRoleToken)&&toNew.data.qualityRoleToken>0&&
       toNew.data.qualityRoleToken===toOld.data.qualityRoleToken,'두 칸에 같은 역할 표시를 보내지 않았다');
     check(toNew.data.initialQuality==='none'&&toOld.data.initialQuality==='none',
       '옵션이 꺼져 있는데 시작 화질 목표를 보냈다');
     // 옵션이 켜져 있으면 새 메인은 최고 화질, 이전 메인은 480p 이하로 한 번 다시 건다.
     window.__mvState.mainHighQuality=true;
     window.sentMessages.length=0;
     document.querySelector('.mv-cell[data-channel-id="'+prevMain+'"] [data-mv-promote]').click();
     await wait(50);
     const again=window.sentMessages.filter(m=>m.data?.type==='SET_MULTIVIEW_STATE');
     const promoted=again.find(m=>m.data.channelId===prevMain);
     const demoted=again.find(m=>m.data.channelId===subId);
     check(promoted?.data.initialQuality==='highest','새 메인에 최고 화질 시작 목표가 없다: '+promoted?.data.initialQuality);
     check(demoted?.data.initialQuality==='cap-480','이전 메인에 480p 시작 목표가 없다: '+demoted?.data.initialQuality);
     check(promoted.data.qualityRoleToken>toNew.data.qualityRoleToken,'역할 표시가 늘지 않았다');
     check(promoted.data.qualityPolicy==='native'&&demoted.data.qualityPolicy==='native',
       '역할 시작 목표를 계속 걸리는 상한으로 바꿨다');
     window.__mvState.mainHighQuality=false;
     document.querySelector('.mv-cell[data-channel-id="'+subId+'"] [data-mv-promote]').click();
     await wait(50);`,
  );

  await test(
    "직접 음소거한 채널은 메인을 바꿨다가 돌아와도 음소거를 유지한다",
    `const initial=document.querySelector('.mv-cell.is-main').dataset.channelId;
     const other=document.querySelector('.mv-cell:not(.is-main)').dataset.channelId;
     const before=window.frameSrcs.filter(s=>s.includes('cheeseMulti=1')).length;
     document.getElementById('mvVolumeBtn').click();
     document.querySelector('[data-mv-vol-mute="'+initial+'"]').click();
     document.body.click();
     document.querySelector('.mv-cell[data-channel-id="'+other+'"] [data-mv-promote]').click();
     document.querySelector('.mv-cell[data-channel-id="'+initial+'"] [data-mv-promote]').click();
     const latest=[...window.sentMessages].reverse().find(m=>m.data.type==='SET_MULTIVIEW_STATE' &&
       m.data.channelId===initial);
     check(latest?.data.muted===true,'사용자 음소거가 메인 승격 중 풀렸다');
     document.getElementById('mvVolumeBtn').click();
     document.querySelector('[data-mv-vol-mute="'+initial+'"]').click();
     document.body.click();
     check(window.frameSrcs.filter(s=>s.includes('cheeseMulti=1')).length===before,
       '메인 왕복 변경으로 영상 프레임을 다시 걸었다');`,
  );

  await test(
    "배치를 바꿔도 프레임을 다시 걸지 않는다",
    `const before=window.frameSrcs.length;
     document.querySelector('[data-mv-pop-toggle="layout"]').click();
     const opts=[...document.querySelectorAll('[data-mv-set-layout]')];
     const other=opts.find(o=>!o.classList.contains('is-on'));
     check(other,'고를 다른 배치가 없다');
     const wanted=other.dataset.mvSetLayout;
     other.click();
     await wait(100);
     check(window.frameSrcs.length===before,
       '배치 변경으로 방송이 다시 로드됐다');
     check(document.getElementById('mvLayoutValue').textContent!=='-','배치 이름이 갱신 안 됨');
     // 새 배치에서도 칸이 모두 자리를 받았는지.
     const placed=[...document.querySelectorAll('.mv-cell')]
       .filter(c=>c.style.gridArea);
     check(placed.length===2,'자리를 못 받은 칸이 있다');`,
  );

  await test(
    "채팅 위 영상 배치는 채팅 헤더 위에 놓이고 좌우·접기를 따라간다",
    `const stage=document.getElementById('mvStage');
     const originalId=window.__mvState.layoutId;
     const originalSide=stage.dataset.chatSide;
     const before=window.frameSrcs.length;
     const aux=document.querySelector('.mv-cell:not(.is-main)');
     const frame=aux.querySelector('iframe');
     document.querySelector('[data-mv-pop-toggle="layout"]').click();
     document.querySelector('[data-mv-set-layout="main-chat-top"]').click();
     await wait(50);
     const head=document.querySelector('.mv-chat-head').getBoundingClientRect();
     const video=aux.getBoundingClientRect();
     const chat=document.getElementById('mvChat').getBoundingClientRect();
     check(getComputedStyle(stage).display==='grid','채팅 위 영상의 스테이지가 Grid가 아니다');
     check(getComputedStyle(document.getElementById('mvFrames')).display==='contents',
       '프레임 래퍼가 Grid 자식을 막고 있다');
     check(video.bottom<=head.top+3&&Math.abs(video.left-chat.left)<3,
       '보조 영상이 채팅 헤더 위에 놓이지 않았다');
     check(frame.parentElement.parentElement===aux,'배치 전환 중 iframe을 옮겼다');
     const topResize=document.getElementById('mvChatTopResize');
     check(getComputedStyle(topResize).display!=='none','채팅 위 영상 높이 조절 손잡이가 없다');
     topResize.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));
     await wait(20);
     const taller=aux.getBoundingClientRect().height;
     check(taller>video.height+15,'채팅 위 영상 높이 조절이 적용되지 않았다');
     const innerBefore=aux.querySelector('.mv-cell-inner').getBoundingClientRect().height;
     const widthResize=document.getElementById('mvChatResize');
     widthResize.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true}));
     await wait(20);
     check(Math.abs(aux.getBoundingClientRect().height-taller)<3,
       '채팅 너비를 줄일 때 위 영상의 칸 높이가 달라졌다');
     check(aux.querySelector('.mv-cell-inner').getBoundingClientRect().height<=innerBefore+2,
       '채팅 너비를 줄일 때 위 영상 자체가 세로로 커졌다');
     widthResize.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
     const topH=parseFloat(stage.style.getPropertyValue('--mv-chat-top-h'));
     check(topH>0&&String(Math.round(topH))===topResize.getAttribute('aria-valuenow'),
       '채팅 위 영상 높이가 스테이지에 적용되지 않았다');
     await wait(200);
     check(Math.abs(window.localStore.cheeseMultiviewChatSize?.topH-topH)<1,
       '채팅 위 영상 높이가 확장 저장소에 기록되지 않았다');
     topResize.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));
     await wait(20);
     check(!stage.style.getPropertyValue('--mv-chat-top-h'),'더블클릭해도 자동 높이로 돌아가지 않았다');
     check(!Object.hasOwn(window.localStore.cheeseMultiviewChatSize||{},'topH'),
       '기본 높이 복귀가 확장 저장소에 반영되지 않았다');
     check(Math.abs(aux.getBoundingClientRect().height-video.height)<3,
       '자동 높이로 돌아가도 처음 높이와 다르다');
     document.getElementById('mvBack').click();
     await wait(40);
     const quick=document.getElementById('mvQuick').getBoundingClientRect();
     const bounds=stage.getBoundingClientRect();
     check(quick.width>100&&quick.height>100&&quick.left>=bounds.left-2&&quick.right<=bounds.right+2,
       '채팅 위 영상 배치에서 채널 관리 패널이 화면 밖으로 벗어났다');
     document.getElementById('mvQuickClose').click();
     document.querySelector('[data-mv-pop-toggle="side"]').click();
     document.querySelector('[data-mv-set-side="left"]').click();
     await wait(30);
     const leftVideo=aux.getBoundingClientRect();
     const main=document.querySelector('.mv-cell.is-main').getBoundingClientRect();
     check(leftVideo.right<=main.left+3,'채팅을 왼쪽으로 옮겨도 보조 영상이 오른쪽에 남았다');
     document.getElementById('mvChatToggle').click();
     await wait(30);
     check(aux.getBoundingClientRect().height>video.height*1.5,
       '채팅을 접었는데 위 영상 아래에 빈 채팅 칸이 남았다');
     document.getElementById('mvChatExpand').click();
     await wait(30);
     check(aux.getBoundingClientRect().height<video.height*1.5,
       '채팅을 펼친 뒤 위 영상 높이가 돌아오지 않았다');
     document.querySelector('[data-mv-pop-toggle="layout"]').click();
     document.querySelector('[data-mv-set-layout="'+originalId+'"]').click();
     if(stage.dataset.chatSide!==originalSide){
       document.querySelector('[data-mv-pop-toggle="side"]').click();
       document.querySelector('[data-mv-set-side="'+originalSide+'"]').click();
     }
     check(window.frameSrcs.length===before,'채팅 위 영상 배치 전환으로 프레임을 다시 걸었다');`,
  );

  await test(
    "빈 칸 채팅 배치는 기본으로 빈 칸에 두고 바깥 자리도 고를 수 있다",
    `const stage=document.getElementById('mvStage');
     const originalId=window.__mvState.layoutId;
     const originalSide=stage.dataset.chatSide;
     const before=window.frameSrcs.length;
     const main=document.querySelector('.mv-cell.is-main');
     const aux=document.querySelector('.mv-cell:not(.is-main)');
     const setSide=(side)=>{
       document.querySelector('[data-mv-pop-toggle="side"]').click();
       document.querySelector('[data-mv-set-side="'+side+'"]').click();
     };
     for(const [id,edge] of [['bottom-1-0','right'],['bottom-1-2','left']]){
       // 바깥 자리를 쓰던 중에 바꿔 와도 빈 칸에 들어간다.
       document.querySelector('[data-mv-pop-toggle="layout"]').click();
       document.querySelector('[data-mv-set-layout="'+id+'"]').click();
       await wait(25);
       let chat=document.getElementById('mvChat').getBoundingClientRect();
       const smaller=aux.getBoundingClientRect();
       const larger=main.getBoundingClientRect();
       check(stage.classList.contains('is-chat-inset-layout'),id+' 에 빈 칸 채팅 Grid가 없다');
       check(stage.dataset.chatSide==='inset',id+' 의 기본 채팅 자리가 빈 칸이 아니다');
       check(getComputedStyle(document.getElementById('mvChatResize')).display==='none',
         id+' 에 바깥쪽 채팅 너비 손잡이가 남았다');
       check(chat.top>=larger.bottom-3&&
         (edge==='right'?chat.left>=smaller.right-3:chat.right<=smaller.left+3),
         id+' 의 채팅이 남는 아래쪽 칸에 놓이지 않았다');
       document.querySelector('[data-mv-pop-toggle="side"]').click();
       const options=[...document.querySelectorAll('[data-mv-set-side]')].map(el=>el.dataset.mvSetSide);
       document.querySelector('[data-mv-pop-toggle="side"]').click();
       check(['right','left','bottom','inset'].every(side=>options.includes(side)),
         id+' 의 채팅 위치 목록: '+options.join(','));
       for(const side of ['right','left','bottom']){
         setSide(side);
         await wait(25);
         chat=document.getElementById('mvChat').getBoundingClientRect();
         const frames=[...document.querySelectorAll('.mv-cell')].map(el=>el.getBoundingClientRect());
         check(!stage.classList.contains('is-chat-inset-layout')&&stage.dataset.chatSide===side,
           id+' 에서 '+side+' 채팅을 고르지 못했다');
         check(frames.every(r=>Math.min(r.right,chat.right)-Math.max(r.left,chat.left)<=2||
           Math.min(r.bottom,chat.bottom)-Math.max(r.top,chat.top)<=2),
           id+' 의 '+side+' 채팅이 영상과 겹친다');
       }
       setSide('inset');
       await wait(25);
       check(stage.classList.contains('is-chat-inset-layout'),id+' 에서 빈 칸으로 돌아가지 못했다');
     }
     document.querySelector('[data-mv-pop-toggle="layout"]').click();
     document.querySelector('[data-mv-set-layout="'+originalId+'"]').click();
     if(stage.dataset.chatSide!==originalSide) setSide(originalSide);
     check(window.frameSrcs.length===before,'빈 칸 채팅 배치 전환으로 프레임을 다시 걸었다');`,
  );

  await test(
    "빈 칸 채팅은 끌어서 다른 칸과 자리를 바꿀 수 있다(메인·프레임 그대로)",
    `const stage=document.getElementById('mvStage');
     const chat=document.getElementById('mvChat');
     const grip=document.getElementById('mvChatGrip');
     const originalId=window.__mvState.layoutId;
     const originalSide=stage.dataset.chatSide;
     const before=window.frameSrcs.length;
     const dt={effectAllowed:'',setDragImage(){}};
     const fire=(el,type)=>{const e=new Event(type,{bubbles:true,cancelable:true});e.dataTransfer=dt;el.dispatchEvent(e);};
     const drag=(from,to)=>{fire(from,'dragstart');fire(to,'dragover');fire(to,'drop');fire(from,'dragend');};
     const rect=(el)=>{const r=el.getBoundingClientRect();return [Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)].join(',');};
     document.querySelector('[data-mv-pop-toggle="layout"]').click();
     document.querySelector('[data-mv-set-layout="bottom-1-0"]').click();
     await wait(30);
     check(stage.classList.contains('is-chat-inset-layout')&&getComputedStyle(grip).display!=='none',
       '빈 칸 채팅인데 채팅 자리 바꾸기 손잡이가 없다');
     const main=document.querySelector('.mv-cell.is-main');
     const aux=document.querySelector('.mv-cell:not(.is-main)');
     const mainId=main.dataset.channelId;
     const chatHome=rect(chat), mainHome=rect(main), auxHome=rect(aux);
     // 채팅을 메인 칸에 놓는다 → 두 자리가 맞바뀌고 메인은 그대로.
     drag(grip,main);
     await wait(30);
     check(rect(chat)===mainHome&&rect(main)===chatHome,'채팅과 메인 칸의 자리가 맞바뀌지 않았다');
     check(document.querySelector('.mv-cell.is-main').dataset.channelId===mainId,'채팅과 자리를 바꿨는데 메인이 바뀌었다');
     check(!chat.classList.contains('is-drop-target')&&!stage.classList.contains('is-cell-dragging'),'끌기 표시가 남았다');
     // 다른 칸의 손잡이를 채팅에 놓는다 → 그 칸과 채팅이 맞바뀐다.
     drag(aux.querySelector('.mv-cell-grip'),chat);
     await wait(30);
     check(rect(aux)===mainHome&&rect(chat)===auxHome&&rect(main)===chatHome,
       '칸을 채팅에 놓았는데 자리가 맞바뀌지 않았다');
     // 채팅을 접으면 빈 칸이 다시 비므로 모든 칸이 제 자리로 돌아간다.
     document.getElementById('mvChatToggle').click();
     await wait(30);
     check(rect(main)===mainHome&&rect(aux)===auxHome,'채팅을 접었는데 칸이 제 자리로 돌아가지 않았다');
     check(getComputedStyle(grip).display==='none'||!grip.offsetParent,'채팅을 접었는데 손잡이가 남았다');
     document.getElementById('mvChatToggle').click();
     await wait(30);
     // 바깥 채팅이면 채팅 손잡이가 없고 칸 자리도 원래대로다.
     document.querySelector('[data-mv-pop-toggle="side"]').click();
     document.querySelector('[data-mv-set-side="right"]').click();
     await wait(30);
     check(getComputedStyle(grip).display==='none'&&!chat.style.gridArea,'바깥 채팅인데 채팅 손잡이·자리 배정이 남았다');
     check(window.frameSrcs.length===before,'자리를 바꾸는데 프레임을 다시 걸었다');
     document.querySelector('[data-mv-pop-toggle="layout"]').click();
     document.querySelector('[data-mv-set-layout="'+originalId+'"]').click();
     if(stage.dataset.chatSide!==originalSide){
       document.querySelector('[data-mv-pop-toggle="side"]').click();
       document.querySelector('[data-mv-set-side="'+originalSide+'"]').click();
     }
     await wait(30);`,
  );

  await test(
    "채팅 채널을 바꾸면 그 채널의 채팅 주소로 갈아탄다",
    `document.querySelector('[data-mv-pop-toggle="chat"]').click();
     const opts=[...document.querySelectorAll('[data-mv-set-chat]')];
     const other=opts.find(o=>!o.classList.contains('is-on'));
     const wanted=other.dataset.mvSetChat;
     other.click();
     await wait(100);
     const chat=[...window.frameSrcs].reverse().find(s=>s.includes('cheeseMultiChat=1'));
     check(chat.includes(wanted),'채팅이 고른 채널로 안 바뀌었다');
     check(document.getElementById('mvChatValue').textContent!=='-','채팅 표시가 비었다');`,
  );

  await test(
    "프레임 준비 신호를 받으면 바로 덮개가 걷힌다",
    `const cell=document.querySelector('.mv-cell');
     const id=cell.dataset.channelId;
     const win=cell.querySelector('iframe').contentWindow;
     const send=(o,d,src)=>{
       const e=new MessageEvent('message',{origin:o,data:d});
       Object.defineProperty(e,'source',{value:src===undefined?win:src});
       window.dispatchEvent(e);
     };
     const READY={source:'cheese-platter-multiview',type:'FRAME_READY',channelId:id};
     check(cell.dataset.status==='loading','처음 상태가 loading 이 아니다');
     check(!cell.querySelector('.mv-cell-status').hidden,'로딩 덮개가 없다');
     // 치지직 출처에서 온 것만 받아야 한다.
     send('https://evil.invalid',READY);
     check(cell.dataset.status==='loading','다른 출처 신호를 받아들였다');
     // ⚠ 그 칸의 프레임에서 온 것만 받아야 한다(남의 channelId 사칭 차단).
     send('https://chzzk.naver.com',READY,window);
     check(cell.dataset.status==='loading','다른 창이 보낸 신호를 받아들였다');
     // 모르는 타입도 무시한다.
     send('https://chzzk.naver.com',
       {source:'cheese-platter-multiview',type:'EVAL',channelId:id});
     check(cell.dataset.status==='loading','모르는 타입을 처리했다');
     // 제대로 된 신호 — 화면 정리를 기다리지 않고 바로 볼 수 있어야 한다.
     // ⚠ 예전에는 채팅 접기·넓은 화면까지 기다리다가, 치지직 DOM 이 늦게 뜨면
     //   '화면 정리를 완료하지 못했습니다' 가 됐다. 늦는 건 오류가 아니다.
     window.sentMessages.length=0;
     send('https://chzzk.naver.com',READY);
     check(cell.dataset.status==='ready',
       '준비 신호를 받고도 ready 가 아니다: '+cell.dataset.status);
     check(cell.querySelector('.mv-cell-status').hidden,'덮개가 안 숨겨졌다');
     // 소리·화질 상태는 여전히 다시 내려 줘야 한다(그 전 지시는 유실 가능).
     const resync=window.sentMessages.filter(m=>m.data?.type==='SET_MULTIVIEW_STATE'
       && m.data.channelId===id);
     check(resync.length===1,'준비 후 상태 재전송이 없다('+resync.length+'회)');
     const isMain=cell.classList.contains('is-main');
     check(resync[0].data.muted===!isMain,'재전송한 음소거 상태가 현재와 다르다');`,
  );

  // 기간 '직접 선택' 달력: 채널 관리 패널 안에서만 보이고, 달력을 눌러도 패널이 닫히지 않는다.
  // ⚠ 칸 덮개 시험(프레임 준비 신호 20초 안)보다 뒤에 둔다 — 다시보기 검색으로 바꾸면 결과를 불러오느라 시간이 걸린다.
  await test(
    "채팅은 화면 가장자리에 붙고 영상은 남은 칸 가운데에 놓인다(칸은 16:9)",
    `const stage=document.getElementById('mvStage');
     const originalId=window.__mvState.layoutId;
     const originalSide=stage.dataset.chatSide;
     const setLayout=(id)=>{document.querySelector('[data-mv-pop-toggle="layout"]').click();
       document.querySelector('[data-mv-set-layout="'+id+'"]').click();};
     const setSide=(side)=>{document.querySelector('[data-mv-pop-toggle="side"]').click();
       document.querySelector('[data-mv-set-side="'+side+'"]').click();};
     const frameBefore=window.frameSrcs.length;
     const measure=()=>{
       const st=stage.getBoundingClientRect(), cs=getComputedStyle(stage);
       const cells=[...document.querySelectorAll('.mv-cell')].map(c=>c.getBoundingClientRect());
       const chat=document.getElementById('mvChat').getBoundingClientRect();
       const left=Math.min(chat.left,...cells.map(r=>r.left)), right=Math.max(chat.right,...cells.map(r=>r.right));
       const top=Math.min(...cells.map(r=>r.top)), bottom=Math.max(...cells.map(r=>r.bottom));
       return {pl:parseFloat(cs.paddingLeft),pr:parseFloat(cs.paddingRight),pt:parseFloat(cs.paddingTop),pb:parseFloat(cs.paddingBottom),
         fitted:stage.classList.contains('is-fitted'),
         ratios:cells.map(r=>+(r.width/r.height).toFixed(3)),
         outL:left-st.left, outR:st.right-right, outT:top-st.top, outB:st.bottom-bottom,
         chatH:chat.height, gridH:bottom-top};
     };
     // 일반 배치(아래 1)·채팅 오른쪽: 이 창(1280×800)에서는 좌우가 남는다 → 채팅은 오른쪽 끝, 영상 격자는 채팅을 뺀 자리 가운데.
     setLayout('bottom-1'); setSide('right');
     await wait(80);
     let m=measure();
     const fitBox=()=>document.getElementById('mvFramesFit').getBoundingClientRect();
     const cellsX=()=>{const r=[...document.querySelectorAll('.mv-cell')].map(c=>c.getBoundingClientRect());return {l:Math.min(...r.map(x=>x.left)),r:Math.max(...r.map(x=>x.right))};};
     check(!m.fitted&&m.pl===0&&m.pr===0&&m.pt===0&&m.pb===0,'옆 채팅인데 스테이지 바깥 여백이 있다(채팅이 가장자리에서 떨어진다) '+JSON.stringify(m));
     check(m.outR<=1,'채팅이 오른쪽 가장자리에 붙지 않았다 '+JSON.stringify(m));
     {const f=fitBox(),c=cellsX();
      check(c.l-f.left>10&&Math.abs((c.l-f.left)-(f.right-c.r))<=2,'영상 격자가 채팅을 뺀 자리 가운데가 아니다 '+JSON.stringify({l:c.l-f.left,r:f.right-c.r}));}
     check(m.ratios.every(r=>Math.abs(r-16/9)<0.02),'칸이 16:9 가 아니다 '+m.ratios.join(','));
     // 채팅 왼쪽도 같은 규칙(왼쪽 끝에 붙는다).
     setSide('left');
     await wait(80);
     m=measure();
     check(!m.fitted&&m.outL<=1,'왼쪽 채팅이 왼쪽 가장자리에 붙지 않았다 '+JSON.stringify(m));
     // 오른쪽 1·채팅 오른쪽: 위아래가 남는다 → 채팅은 제 높이를 지키고 여백은 격자 래퍼 안(위아래)에.
     setSide('right');
     setLayout('right-1');
     await wait(80);
     m=measure();
     check(m.pt===0&&m.pb===0&&m.pl===0&&m.pr===0,'옆 채팅인데 위아래 바깥 여백으로 채팅이 줄었다 '+JSON.stringify(m));
     check(m.chatH>m.gridH+100&&Math.abs(m.outT-m.outB)<=2,'옆 채팅이 제 높이를 잃었거나 격자가 가운데가 아니다 '+JSON.stringify(m));
     check(m.ratios.every(r=>Math.abs(r-16/9)<0.02),'오른쪽 1 의 칸이 16:9 가 아니다 '+m.ratios.join(','));
     // 채팅 위 영상·빈 칸 채팅의 여백과 크게 보기는 채널이 셋 이상이어야 고를 수 있어 test-multiview-stage-fit.cjs 에서 본다.
     check(window.frameSrcs.length===frameBefore,'여백을 맞추며 방송을 다시 불러왔다');
     setLayout(originalId); setSide(originalSide);
     await wait(60);`,
  );

  await test(
    "직접 선택 달력은 채널 관리 패널 안에 열리고 눌러도 패널이 닫히지 않는다",
    `const quick=document.getElementById('mvQuick');
     if(quick.hidden){document.getElementById('mvBack').click();await wait(150);}
     quick.querySelector('[data-mv-quick-source="videos"]').click();await wait(100);
     quick.querySelector('[data-mv-quick-video-source="platter-search"]').click();await wait(150);
      const trig=quick.querySelector('[data-video-search-trigger="period"]');
      trig.click();await wait(0);
      trig.closest('[data-video-search-picker]').querySelector('[data-video-search-period="CUSTOM"]').click();await wait(20);
      const cal=document.querySelector('.cheese-date-range');
      check(cal,'채널 관리 패널에서 직접 선택 달력이 열리지 않았다');
      const c=cal.getBoundingClientRect(),q=quick.getBoundingClientRect();
      check(c.top>=q.top-1&&c.bottom<=q.bottom+1&&c.left>=q.left-1&&c.right<=q.right+1,
        '직접 선택 달력이 채널 관리 패널 밖으로 나간다: '+JSON.stringify([c.top,c.bottom,q.top,q.bottom]));
      cal.querySelector('button:not(:disabled)').click();await wait(0);
      check(!quick.hidden,'달력을 누르면 채널 관리 패널이 닫힌다');
      document.querySelector('.cheese-date-range [data-dr-close]').click();await wait(0);
      check(!document.querySelector('.cheese-date-range')&&!quick.hidden,'달력 닫기 버튼으로 달력만 닫히지 않는다');
      quick.querySelector('[data-mv-quick-video-source="following"]').click();await wait(20);
      document.getElementById('mvQuickClose').click();`,
  );

  await test(
    "메인만 듣기에서도 메인 음소거를 전환하고 보조 오디오는 잠근다",
    `const before=window.frameSrcs.length;
     const panel=document.getElementById('mvVolumePop');
     document.getElementById('mvVolumeBtn').click();
     check(!panel.hidden,'볼륨 패널이 열리지 않았다');
     const main=document.querySelector('.mv-cell.is-main').dataset.channelId;
     const aux=document.querySelector('.mv-cell:not(.is-main)').dataset.channelId;
     check(!panel.querySelector('[data-mv-vol-mute="'+main+'"]').disabled,'메인 음소거가 잠겼다');
     check(panel.querySelector('[data-mv-vol-mute="'+aux+'"]').disabled,'보조 음소거가 열려 있다');
     window.sentMessages.length=0;
     panel.querySelector('[data-mv-vol-mute="'+main+'"]').click();
     check(window.sentMessages.some(m=>m.data.type==='SET_MULTIVIEW_STATE' &&
       m.data.channelId===main && m.data.muted===true),'메인 mute 지시가 없다');
     check(document.querySelector('[data-mv-vol-mute="'+main+'"]').getAttribute('aria-pressed')==='true',
       '메인 음소거 표시가 없다');
     panel.querySelector('[data-mv-vol-mute="'+main+'"]').click();
     check(window.sentMessages.some(m=>m.data.type==='SET_MULTIVIEW_STATE' &&
       m.data.channelId===main && m.data.muted===false),'메인 unmute 지시가 없다');
     check(window.frameSrcs.length===before,'음소거가 프레임을 다시 걸었다');
     document.body.click();`,
  );

  await test(
    "Quick 카드에는 모든 태그가 보이고 크기 조절값은 닫았다 열어도 유지된다",
    `const before=window.frameSrcs.length;
     document.getElementById('mvBack').click();
     document.querySelector('[data-mv-quick-source="live"]').click();
     await wait(350);
     const quick=document.getElementById('mvQuick');
     const card=quick.querySelector('[data-mv-quick-add]');
     check(card?.querySelectorAll('.mv-card-tag-chip').length===4,'Quick 태그 4개가 보이지 않는다');
     check(new URL(card.querySelector('.mv-quick-card-avatar').src).searchParams.get('type')==='f60_60_na',
       '시청 화면 Quick 프로필이 작은 리사이즈본을 쓰지 않는다');
     check(card.querySelector('.mv-quick-card-thumb.is-adult .mv-card-sr-only')?.textContent==='19 연령 제한',
       'Quick 카드에 연령 제한 오버레이가 없다');
     check(card.querySelector('.mv-card-category-chip')?.textContent==='게임','Quick 카테고리가 없다');
     for(const width of [450,650,900]){
       quick.style.width=width+'px';
       const cardWidth=card.getBoundingClientRect().width;
       const thumb=card.querySelector('.mv-quick-card-thumb').getBoundingClientRect();
       check(cardWidth>=149 && cardWidth<=206,'Quick 카드 폭이 비정상이다: '+width+' / '+cardWidth);
       check(Math.abs(thumb.width/thumb.height-16/9)<.05,'Quick 썸네일 비율이 깨졌다');
     }
     quick.style.width='';
     const handle=document.getElementById('mvQuickResize');
     check(handle && handle.tabIndex===0,'크기 조절 핸들이 없다');
     const old=quick.getBoundingClientRect();
     handle.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));
     const resized=quick.getBoundingClientRect();
     check(resized.height>old.height,'세로 크기가 늘지 않았다');
     await wait(20);
     const saved=window.localStore.cheeseMultiviewQuickPosition;
     check(saved?.width===Math.round(resized.width)&&saved?.height===Math.round(resized.height),
       '조절한 크기가 저장값에 반영되지 않았다: '+JSON.stringify(saved));
     document.getElementById('mvQuickClose').click();
     document.getElementById('mvBack').click();
     check(Math.abs(quick.getBoundingClientRect().height-resized.height)<2,
       'Quick 크기가 다시 열 때 초기화됐다');
     check(window.frameSrcs.length===before,'Quick 크기 조절로 프레임을 다시 걸었다');
     document.getElementById('mvQuickClose').click();`,
  );

  await test(
    "Quick 포인터 드래그는 패널만 조절하고 영상을 유지한다",
    `document.getElementById('mvBack').click();
     const panel=document.getElementById('mvQuick');
     const handle=document.getElementById('mvQuickResize');
     const before=panel.getBoundingClientRect(),srcs=window.frameSrcs.length;
     let captured=-1;
     handle.setPointerCapture=id=>{captured=id};
     handle.hasPointerCapture=id=>captured===id;
     handle.dispatchEvent(new PointerEvent('pointerdown',{
       bubbles:true,button:0,pointerId:7,clientX:100,clientY:100}));
     handle.dispatchEvent(new PointerEvent('pointermove',{
       bubbles:true,pointerId:7,clientX:155,clientY:145}));
     handle.dispatchEvent(new PointerEvent('pointerup',{
       bubbles:true,pointerId:7,clientX:155,clientY:145}));
     const after=panel.getBoundingClientRect();
     check(after.width>before.width+20,'가로 드래그가 적용되지 않았다');
     check(after.height>before.height+20,'세로 드래그가 적용되지 않았다');
     check(window.frameSrcs.length===srcs,'크기 조절로 프레임을 다시 걸었다');
     document.getElementById('mvQuickClose').click();`,
  );

  await command("Emulation.setDeviceMetricsOverride", {
    width: 640, height: 480, deviceScaleFactor: 1, mobile: false,
  });
  await test(
    "좁은 뷰포트에서도 Quick 위치와 크기를 화면 안으로 제한한다",
    `document.getElementById('mvBack').click();
     await wait(80);
     const panel=document.getElementById('mvQuick').getBoundingClientRect();
     const stage=document.getElementById('mvStage').getBoundingClientRect();
     check(panel.left>=stage.left-2 && panel.top>=stage.top-2 &&
       panel.right<=stage.right+2 && panel.bottom<=stage.bottom+2,
       'Quick이 좁은 화면 밖으로 나갔다: '+JSON.stringify({panel:panel.toJSON(),stage:stage.toJSON()}));
     document.getElementById('mvQuickClose').click();`,
  );
  await command("Emulation.setDeviceMetricsOverride", {
    width: 1280, height: 800, deviceScaleFactor: 1, mobile: false,
  });

  await test(
    "믹서 상태는 해당 프레임에서만 받고 명령 후 응답값으로 확정한다",
    `const cell=document.querySelector('.mv-cell[data-status="ready"]');
     check(cell,'ready 프레임이 없다');
     const id=cell.dataset.channelId,win=cell.querySelector('iframe').contentWindow;
     const send=(data,origin='https://chzzk.naver.com',source=win)=>{
       const e=new MessageEvent('message',{origin,data});
       Object.defineProperty(e,'source',{value:source});window.dispatchEvent(e);
     };
     const state={ready:true,enabled:false,graphConflict:false,preset:'default',
       presetDirty:false,gain:1,gainMin:.25,gainMax:3,gainStep:.1,revision:1,
       presets:[{id:'default',label:'기본',kind:'builtin'},
         {id:'custom-a',label:'내 프리셋',kind:'custom'}]};
     const msg={source:'cheese-platter-multiview',type:'FRAME_MIXER_STATE',channelId:id,state};
     document.getElementById('mvVolumeBtn').click();
     check(window.sentMessages.some(m=>m.data.type==='MIXER_GET_STATE' && m.data.channelId===id),
       '패널을 열 때 믹서 상태를 요청하지 않았다');
     send(msg,'https://evil.invalid');send(msg,'https://chzzk.naver.com',window);
     check(!document.querySelector('[data-mv-mixer-gain="'+id+'"]'),'잘못된 출처를 수용했다');
     send(msg);
     const gain=document.querySelector('[data-mv-mixer-gain="'+id+'"]');
     check(gain && gain.min==='0.25' && gain.max==='3' && gain.dataset.gainStep==='0.1',
       '믹서 게인 범위가 MAIN snapshot과 다르다');
     const presetTrigger=document.querySelector('[data-mv-mixer-preset-toggle="'+id+'"]');
     check(presetTrigger?.textContent.includes('기본'),'커스텀 프리셋 트리거가 없다');
     presetTrigger.click();
     const presetList=document.getElementById('mvMixerPresetList');
     check(presetList?.querySelector('[data-preset-id="custom-a"]'),
       '커스텀 프리셋이 팝오버에 없다');
     const before=window.frameSrcs.length;
     document.querySelector('[data-mv-mixer-enabled="'+id+'"]').click();
     const cmd=[...window.sentMessages].reverse().find(m=>m.data.type==='MIXER_SET_ENABLED' && m.data.channelId===id);
     check(cmd?.data.enabled===true,'믹서 ON 명령이 없다');
     check(!document.querySelector('[data-mv-mixer-enabled="'+id+'"]').checked,
       'MAIN 응답 전에 ON으로 확정했다');
     send({source:msg.source,type:'FRAME_MIXER_COMMAND_RESULT',channelId:id,
       command:'MIXER_SET_ENABLED',commandId:cmd.data.commandId,applied:true,
       state:{...state,enabled:true,revision:2}});
     check(document.querySelector('[data-mv-mixer-enabled="'+id+'"]').checked,
       'MAIN 응답의 ON 상태가 반영되지 않았다');
     presetList.querySelector('[data-preset-id="custom-a"]').click();
     const presetCmd=[...window.sentMessages].reverse().find(m=>m.data.type==='MIXER_SET_PRESET' && m.data.channelId===id);
     check(presetCmd?.data.presetId==='custom-a','커스텀 프리셋 명령이 없다');
     send({source:msg.source,type:'FRAME_MIXER_COMMAND_RESULT',channelId:id,
       command:'MIXER_SET_PRESET',commandId:presetCmd.data.commandId,applied:true,
       state:{...state,enabled:true,preset:'custom-a',revision:3}});
     check(document.querySelector('[data-mv-mixer-preset-toggle="'+id+'"]').textContent.includes('내 프리셋'),
       '커스텀 프리셋 응답이 반영되지 않았다');
     const slider=document.querySelector('[data-mv-mixer-gain="'+id+'"]');
     slider.value='1.25';slider.dispatchEvent(new Event('input',{bubbles:true}));
     check(slider.isConnected,'게인 입력 중 패널을 다시 그렸다');
     slider.dispatchEvent(new Event('change',{bubbles:true}));
     const gainCmd=[...window.sentMessages].reverse().find(m=>m.data.type==='MIXER_SET_GAIN' && m.data.channelId===id);
     check(gainCmd?.data.gain===1.25,'최종 게인 명령이 없다');
     const flushCmd=[...window.sentMessages].reverse().find(m=>m.data.type==='MIXER_FLUSH_GAIN' && m.data.channelId===id);
     check(flushCmd,
       '게인 저장 확정 명령이 없다');
     send({source:msg.source,type:'FRAME_MIXER_COMMAND_RESULT',channelId:id,
       command:'MIXER_SET_GAIN',commandId:gainCmd.data.commandId,applied:true,
       state:{...state,enabled:true,preset:'custom-a',gain:1.3,revision:4}});
     send({source:msg.source,type:'FRAME_MIXER_COMMAND_RESULT',channelId:id,
       command:'MIXER_FLUSH_GAIN',commandId:flushCmd.data.commandId,applied:true,
       state:{...state,enabled:true,preset:'custom-a',gain:1.3,revision:4}});
     check(document.querySelector('[data-mv-mixer-gain="'+id+'"]').closest('label').querySelector('output').textContent==='130%',
       'MAIN이 보정한 게인값으로 갱신되지 않았다');
     document.querySelector('[data-mv-mixer-enabled="'+id+'"]').click();
     const offCmd=[...window.sentMessages].reverse().find(m=>m.data.type==='MIXER_SET_ENABLED' &&
       m.data.channelId===id && m.data.enabled===false);
     check(offCmd && offCmd.data.confirmed!==true,'첫 OFF 명령이 이미 확인 처리됐다');
     send({source:msg.source,type:'FRAME_MIXER_COMMAND_RESULT',channelId:id,
       command:'MIXER_SET_ENABLED',commandId:offCmd.data.commandId,applied:false,
       reason:'confirmation-required',state:{...state,enabled:true,preset:'custom-a',gain:1.3,revision:4}});
     check(document.querySelector('[data-mv-mixer-enabled="'+id+'"]').checked,
       '확인 전에 믹서가 꺼진 것처럼 표시됐다');
     const confirm=document.querySelector('[data-mv-mixer-confirm="'+id+'"]');
     check(confirm,'항상 켜기 해제 확인 UI가 없다');confirm.click();
     const confirmed=[...window.sentMessages].reverse().find(m=>m.data.type==='MIXER_SET_ENABLED' &&
       m.data.channelId===id && m.data.confirmed===true);
     check(confirmed?.data.enabled===false,'명시적인 확인 OFF 명령이 없다');
     send({source:msg.source,type:'FRAME_MIXER_COMMAND_RESULT',channelId:id,
       command:'MIXER_SET_ENABLED',commandId:confirmed.data.commandId,applied:true,
       state:{...state,enabled:false,preset:'custom-a',gain:1.3,revision:5}});
     check(!document.querySelector('[data-mv-mixer-enabled="'+id+'"]').checked,
       '확인 후 OFF 상태가 반영되지 않았다');
     check(window.frameSrcs.length===before,'믹서 명령이 프레임을 다시 걸었다');
     document.body.click();`,
  );

  await test(
    "볼륨 세부 옵션은 닫으면 접히고 스크롤바로 가로 위치가 흔들리지 않는다",
    `document.getElementById('mvVolumeBtn').click();
     const panel=document.getElementById('mvVolumePop');
     const toggle=panel.querySelector('[data-mv-mixer-toggle]');
     check(toggle,'믹서 세부 옵션 버튼이 없다');
     const x=panel.querySelector('.mv-vol-row.is-master').getBoundingClientRect().left;
     toggle.click();
     check(panel.querySelector('.mv-mixer-controls:not([hidden])'),'세부 옵션이 열리지 않았다');
     const nextX=panel.querySelector('.mv-vol-row.is-master').getBoundingClientRect().left;
     check(Math.abs(nextX-x)<=1,'스크롤바로 볼륨 행이 이동했다');
     document.body.click();
     document.getElementById('mvVolumeBtn').click();
     check(!panel.querySelector('.mv-mixer-controls:not([hidden])'),
       '다시 열었을 때 세부 옵션이 펼쳐져 있다');
     check(!document.getElementById('mvMixerPresetList'),
       '프리셋 팝오버가 남아 있다');
     document.body.click();`,
  );

  await test(
    "화면 다시 적용은 덮개를 씌우지 않고 신호만 보낸다",
    `const cell=document.querySelector('.mv-cell');
     const id=cell.dataset.channelId;
     check(cell.dataset.status==='ready','시작 상태가 ready 가 아니다');
     window.sentMessages.length=0;
     // 오류 덮개가 없을 때도 쓸 수 있도록 직접 신호 경로를 확인한다.
     const before=window.frameSrcs.length;
     document.dispatchEvent(new MouseEvent('click',{bubbles:true}));
     // 실제 버튼은 오류 상태에서만 보이므로, 신호 함수가 하는 일을 확인한다.
     const btn=document.createElement('button');
     btn.dataset.mvReapply=id;
     document.getElementById('mvFrames').appendChild(btn);
     btn.click();
     await wait(100);
     const cmd=window.sentMessages.filter(m=>m.data?.type==='RECONCILE_MULTIVIEW_UI'
       && m.data.channelId===id);
     check(cmd.length===1,'다시 맞추라는 신호가 없다('+cmd.length+'회)');
     check(cmd[0].origin==='https://chzzk.naver.com','대상 origin 이 치지직이 아니다');
     // ⚠ 상태를 건드리지 않는다(기다리는 상태로 들어가지 않는다).
     check(cell.dataset.status==='ready','상태가 바뀌었다: '+cell.dataset.status);
     check(window.frameSrcs.length===before,'프레임이 다시 걸렸다');
     btn.remove();`,
  );

  await test(
    "소리가 나는 빠른 메인은 자동 seek 없이 rate만 보정한다",
    `const cells=[...document.querySelectorAll('.mv-cell')];
     const [slow,fast]=cells;
     if(!fast.classList.contains('is-main')){
       fast.querySelector('[data-mv-promote]').click();
       await wait(100);
     }
     const realNow=Date.now;
     let clock=realNow()+10000;
     Date.now=()=>clock;
     const post=(cell,type,stats)=>{
       const e=new MessageEvent('message',{origin:'https://chzzk.naver.com',
         data:{source:'cheese-platter-multiview',type,
           channelId:cell.dataset.channelId,...(stats?{stats}:{})}});
       Object.defineProperty(e,'source',{value:cell.querySelector('iframe').contentWindow});
       window.dispatchEvent(e);
     };
     post(slow,'FRAME_READY');post(fast,'FRAME_READY');
     const raw=(delay)=>({currentTime:100,playbackRate:1,paused:false,readyState:4,
       syncRateOwned:false,userRateOverride:false,nativeDelaySec:delay,
       bufferAheadSec:2,edgeLagSec:delay-2,seekableStart:80,
       seekableEnd:100+delay,generation:1});
     post(slow,'FRAME_SYNC_STATS',raw(5));
     post(fast,'FRAME_SYNC_STATS',raw(3));
     clock+=4100;
     post(slow,'FRAME_SYNC_STATS',raw(5));
     post(fast,'FRAME_SYNC_STATS',raw(3));
     window.sentMessages.length=0;
     document.getElementById('mvSyncBtn').click();
     document.getElementById('mvSyncPop').querySelector('#mvSyncAuto').click();
     await wait(1200);
     const fastId=fast.dataset.channelId;
     check(!window.sentMessages.some(m=>m.data?.type==='APPLY_SYNC_SEEK'&&
       m.data.channelId===fastId),'소리가 나는 메인에 자동 seek가 나갔다');
     check(window.sentMessages.some(m=>m.data?.type==='APPLY_SYNC_RATE'&&
       m.data.channelId===fastId),'메인에 rate 보정이 나가지 않았다');
     document.getElementById('mvSyncPop').querySelector('#mvSyncAuto').click();
     document.body.click();
     Date.now=realNow;`,
  );

  await test(
    "싱크 통계는 해당 프레임에서만 받고 수동 기준·보정을 적용한다",
    `const cells=[...document.querySelectorAll('.mv-cell')];
     const [a,b]=cells;
     const aId=a.dataset.channelId,bId=b.dataset.channelId;
     const realNow=Date.now;
     let clock=realNow();
     Date.now=()=>clock;
     const send=(cell,type,stats,origin='https://chzzk.naver.com',src)=>{
       const e=new MessageEvent('message',{origin,data:{source:'cheese-platter-multiview',
         type,channelId:cell.dataset.channelId,stats}});
       Object.defineProperty(e,'source',{value:src||cell.querySelector('iframe').contentWindow});
       window.dispatchEvent(e);
     };
     const ack=(cell,cmd,applied=true,origin='https://chzzk.naver.com',src,
       channelId=cell.dataset.channelId)=>{
       const e=new MessageEvent('message',{origin,data:{source:'cheese-platter-multiview',
         type:'FRAME_SYNC_COMMAND_RESULT',channelId,commandId:cmd.data.commandId,
         command:cmd.data.type==='APPLY_SYNC_NUDGE'?'nudge':
           cmd.data.type==='APPLY_SYNC_SEEK'?'seek':
           cmd.data.type==='APPLY_SYNC_RATE'?'rate':'reset-rate',
         applied,reason:applied?null:'ad',generation:1,
         actualCurrentTime:100,actualPlaybackRate:cmd.data.rate||1}});
       Object.defineProperty(e,'source',{value:src||cell.querySelector('iframe').contentWindow});
       window.dispatchEvent(e);
     };
     const last=(type,id)=>[...window.sentMessages].reverse()
       .find(m=>m.data?.type===type&&m.data.channelId===id);
     send(a,'FRAME_READY');
     send(b,'FRAME_READY');
     clock+=5000;
     document.getElementById('mvSyncBtn').click();
     const panel=document.getElementById('mvSyncPop');
     const raw=(delay)=>({currentTime:100,playbackRate:1,paused:false,readyState:4,
       syncRateOwned:false,userRateOverride:false,
       nativeDelaySec:delay,bufferAheadSec:2,edgeLagSec:delay-2,
       seekableStart:80,seekableEnd:100+delay,generation:1});
     send(a,'FRAME_SYNC_STATS',raw(5),'https://evil.invalid');
     send(b,'FRAME_SYNC_STATS',raw(3),'https://chzzk.naver.com',window);
     check(!panel.textContent.includes('5.0초')&&!panel.textContent.includes('3.0초'),
       '다른 출처/창의 통계를 받아들였다');
     send(a,'FRAME_SYNC_STATS',raw(5));
     send(b,'FRAME_SYNC_STATS',raw(3));
     clock+=4100;
     send(a,'FRAME_SYNC_STATS',raw(5));
     send(b,'FRAME_SYNC_STATS',raw(3));
     await wait(1100);
     check(panel.textContent.includes('5.0초')&&panel.textContent.includes('3.0초'),
       '정상 프레임 통계가 표시되지 않는다');
     const before=window.frameSrcs.length;
     window.sentMessages.length=0;
     const ref=[...panel.querySelectorAll('[data-mv-sync-ref]')]
       .find(el=>el.dataset.mvSyncRef===bId);
     panel.querySelector('#mvSyncManual').click();
     ref.click();
     check(document.getElementById('mvSyncValue').textContent==='수동',
       '기준 지정 후 수동 모드가 아니다');
     check(window.sentMessages.some(m=>m.data?.type==='APPLY_SYNC_SEEK'&&
       m.data.channelId===aId&&m.data.currentTime>100),
       '수동 기준으로 맞추는 seek가 없다');
     ack(a,last('APPLY_SYNC_SEEK',aId));
     clock+=300;
     const offset=[...panel.querySelectorAll('[data-mv-sync-offset]')]
       .find(el=>el.dataset.mvSyncOffset===aId&&el.dataset.step==='0.5');
     offset.click();
     check(!panel.textContent.includes('+0.5초'),'ACK 전에 수동 오프셋이 확정됐다');
     check(window.sentMessages.some(m=>m.data?.type==='APPLY_SYNC_NUDGE'&&
       m.data.channelId===aId&&m.data.deltaSec===-0.5),
       '프레임 현재 위치 기준 수동 보정 명령이 없다');
     const nudge=last('APPLY_SYNC_NUDGE',aId);
     ack(a,nudge,true,'https://evil.invalid');
     ack(a,nudge,true,'https://chzzk.naver.com',window);
     ack(a,nudge,true,'https://chzzk.naver.com',undefined,bId);
     ack(a,{data:{...nudge.data,commandId:nudge.data.commandId+999}},true);
     check(!panel.textContent.includes('+0.5초'),'잘못된 ACK를 받아들였다');
     ack(a,nudge);
     check(panel.textContent.includes('+0.5초'),'성공 ACK 뒤 오프셋이 바뀌지 않았다');
     ack(a,nudge,false);
     check(panel.textContent.includes('+0.5초'),'오래된 ACK가 상태를 바꿨다');
     clock+=300;
     const rejected=[...panel.querySelectorAll('[data-mv-sync-offset]')]
       .find(el=>el.dataset.mvSyncOffset===aId&&el.dataset.step==='0.5');
     rejected.click();
     const rejectedCommand=last('APPLY_SYNC_NUDGE',aId);
     check(rejectedCommand.data.commandId!==nudge.data.commandId,'새 명령 ID가 없다');
     ack(a,rejectedCommand,false);
     check(panel.textContent.includes('+0.5초')&&!panel.textContent.includes('+1.0초'),
       '실패한 수동 보정이 확정됐다');
     clock+=1600;
     panel.querySelector('#mvSyncAlign').click();
     await wait(500);
     check([...panel.querySelectorAll('.mv-sync-row')].some(row=>
       row.querySelector('[data-mv-sync-ref]')?.dataset.mvSyncRef===aId&&
       row.querySelector('.mv-sync-row-head')?.textContent.includes('기준')),
       '느린 채널이 정렬 기준으로 선택되지 않았다');
     window.sentMessages.length=0;
     panel.querySelector('#mvSyncAuto').click();
     await wait(1200);
     check(window.sentMessages.some(m=>m.data?.type==='APPLY_SYNC_RATE'),
       '자동 모드의 재생속도 보정 명령이 없다');
     const rate=window.sentMessages.find(m=>m.data?.type==='APPLY_SYNC_RATE');
     ack(cells.find(c=>c.dataset.channelId===rate.data.channelId),rate);
     panel.querySelector('#mvSyncAuto').click();
     check(window.sentMessages.some(m=>m.data?.type==='RESET_SYNC_RATE'),
       '자동 모드를 끈 뒤 재생속도 원복 명령이 없다');
     check(window.frameSrcs.length===before,'싱크 명령이 프레임을 다시 불러왔다');
     document.body.click();
     Date.now=realNow;`,
  );

  await test(
    "실패 ACK·세대 교체·탭 복귀는 자동 보정 상태를 잘못 확정하지 않는다",
    `const cells=[...document.querySelectorAll('.mv-cell')];
     const [a,b]=cells;
     const aId=a.dataset.channelId,bId=b.dataset.channelId;
     if(!a.classList.contains('is-main')){
       a.querySelector('[data-mv-promote]').click();
       await wait(100);
     }
     const realNow=Date.now;
     let clock=realNow()+40000;
     Date.now=()=>clock;
     const post=(cell,type,extra={},origin='https://chzzk.naver.com',source)=>{
       const e=new MessageEvent('message',{origin,data:{source:'cheese-platter-multiview',
         type,channelId:cell.dataset.channelId,...extra}});
       Object.defineProperty(e,'source',{value:source||cell.querySelector('iframe').contentWindow});
       window.dispatchEvent(e);
     };
     const raw=(delay,generation)=>({currentTime:100,playbackRate:1,paused:false,readyState:4,
       syncRateOwned:false,userRateOverride:false,nativeDelaySec:delay,bufferAheadSec:2,
       edgeLagSec:delay-2,seekableStart:80,seekableEnd:100+delay,generation});
     const sample=(generation)=>{post(a,'FRAME_SYNC_STATS',{stats:raw(5,generation)});
       post(b,'FRAME_SYNC_STATS',{stats:raw(3,generation)});};
     const commands=(type)=>window.sentMessages.filter(m=>m.data?.type===type&&
       m.data.channelId===bId);
     const reply=(command,applied)=>post(b,'FRAME_SYNC_COMMAND_RESULT',{
       commandId:command.data.commandId,
       command:command.data.type==='APPLY_SYNC_SEEK'?'seek':
         command.data.type==='APPLY_SYNC_RATE'?'rate':'reset-rate',
       applied,reason:applied?null:'ad',generation:2,
       actualCurrentTime:100,actualPlaybackRate:command.data.rate||1});
     const panel=document.getElementById('mvSyncPop');
     document.getElementById('mvSyncBtn').click();
     sample(2);
     window.sentMessages.length=0;
     panel.querySelector('#mvSyncAuto').click();
     await wait(1100);
     check(commands('APPLY_SYNC_SEEK').length===0&&commands('APPLY_SYNC_RATE').length===0,
       '첫 generation 직후 자동 보정이 실행됐다');
     clock+=4100;sample(2);
     await wait(1100);
     const failedSeek=commands('APPLY_SYNC_SEEK').at(-1);
     const failedRate=commands('APPLY_SYNC_RATE').at(-1);
     check(failedSeek&&failedRate,'안정화 뒤 자동 명령이 없다');
     reply(failedSeek,false);
     reply(failedRate,false);
     window.sentMessages.length=0;
     panel.querySelector('#mvSyncAuto').click();
     check(commands('RESET_SYNC_RATE').length===0,
       '실패한 rate를 extension 소유로 취급했다');
     clock+=1600;sample(2);
     panel.querySelector('#mvSyncAuto').click();
     await wait(1100);
     const retrySeek=commands('APPLY_SYNC_SEEK').at(-1);
     const retryRate=commands('APPLY_SYNC_RATE').at(-1);
     check(retrySeek&&retryRate,'실패 후 30초 이내 재시도하지 않았다');
     reply(retrySeek,true);
     reply(retryRate,true);
     window.sentMessages.length=0;
     clock+=1600;sample(2);
     await wait(1100);
     check(commands('APPLY_SYNC_SEEK').length===0,
       '성공한 seek의 30초 쿨다운이 적용되지 않았다');
     panel.querySelector('#mvSyncAuto').click();
     check(commands('RESET_SYNC_RATE').length===1,
       '성공한 rate ownership이 기록되지 않았다');
     const hiddenDescriptor=Object.getOwnPropertyDescriptor(document,'hidden');
     let hidden=true;
     Object.defineProperty(document,'hidden',{configurable:true,get:()=>hidden});
     document.dispatchEvent(new Event('visibilitychange'));
     hidden=false;
     clock+=40000;
     document.dispatchEvent(new Event('visibilitychange'));
     sample(2);
     window.sentMessages.length=0;
     panel.querySelector('#mvSyncAuto').click();
     await wait(1100);
     check(commands('APPLY_SYNC_RATE').length===0,
       '탭 복귀 직후 자동 속도 보정이 실행됐다');
     clock+=4100;sample(2);
     await wait(1100);
     const oldSeek=commands('APPLY_SYNC_SEEK').at(-1);
     check(oldSeek,'탭 복귀 안정화 이후 seek가 없다');
     sample(3);
     reply(oldSeek,true);
     clock+=4100;sample(3);
     window.sentMessages.length=0;
     await wait(1100);
     check(commands('APPLY_SYNC_SEEK').length>0,
       '세대 교체 뒤 오래된 ACK가 쿨다운을 시작했다');
     panel.querySelector('#mvSyncAuto').click();
     document.body.click();
     if(hiddenDescriptor)Object.defineProperty(document,'hidden',hiddenDescriptor);
     else delete document.hidden;
     Date.now=realNow;`,
  );

  await test(
    "rate ACK 유실은 stats로 복구하고 사용자 배속과 구분한다",
    `const cells=[...document.querySelectorAll('.mv-cell')];
     const [a,b]=cells;
     const aId=a.dataset.channelId,bId=b.dataset.channelId;
     const realNow=Date.now;
     let clock=realNow()+90000;
     Date.now=()=>clock;
     const post=(cell,type,extra={})=>{
       const e=new MessageEvent('message',{origin:'https://chzzk.naver.com',
         data:{source:'cheese-platter-multiview',type,
           channelId:cell.dataset.channelId,...extra}});
       Object.defineProperty(e,'source',{value:cell.querySelector('iframe').contentWindow});
       window.dispatchEvent(e);
     };
     const raw=(delay,generation,rate=1,owned=false,user=false)=>({
       currentTime:100,playbackRate:rate,paused:false,readyState:4,
       syncRateOwned:owned,userRateOverride:user,nativeDelaySec:delay,
       bufferAheadSec:2,edgeLagSec:0,seekableStart:80,seekableEnd:100+delay,
       generation});
     const sample=(rate=1,owned=false,user=false,generation=20)=>{
       post(a,'FRAME_SYNC_STATS',{stats:raw(5,generation)});
       post(b,'FRAME_SYNC_STATS',{stats:raw(3,generation,rate,owned,user)});
     };
     const commands=(type)=>window.sentMessages.filter(m=>
       m.data?.type===type&&m.data.channelId===bId);
     const ack=(command,applied=true,generation=20,rate=1)=>post(b,
       'FRAME_SYNC_COMMAND_RESULT',{commandId:command.data.commandId,
         command:command.data.type==='APPLY_SYNC_RATE'?'rate':'reset-rate',
         applied,reason:applied?null:'ad',generation,actualCurrentTime:100,
         actualPlaybackRate:rate});
     post(a,'FRAME_READY');post(b,'FRAME_READY');
     sample();clock+=4100;sample();
     document.getElementById('mvSyncBtn').click();
     const panel=document.getElementById('mvSyncPop');

     // APPLY_SYNC_RATE는 적용됐지만 ACK가 유실된 상황이다.
     window.sentMessages.length=0;
     panel.querySelector('#mvSyncAuto').click();
     await wait(1100);
     const lostRate=commands('APPLY_SYNC_RATE').at(-1);
     check(lostRate,'ACK 유실 대상으로 쓸 rate 명령이 없다');
     // pending 중간 stats는 ACK/timeout보다 먼저 ownership을 확정하지 않는다.
     sample(1,false,false);
     await wait(2200);
     sample(lostRate.data.rate,true,false);
     window.sentMessages.length=0;
     panel.querySelector('#mvSyncAuto').click();
     const recoveredReset=commands('RESET_SYNC_RATE').at(-1);
     check(recoveredReset,'stats로 ownership을 복구한 뒤 reset을 보내지 않았다');
     // reset pending 중 owned stats가 와도 reset을 중복 발행하지 않는다.
     sample(lostRate.data.rate,true,false);
     await wait(1100);
     check(commands('RESET_SYNC_RATE').length===1,
       'reset pending 중 stats가 중복 reset을 만들었다');
     // frame에서는 reset됐지만 ACK만 유실된 경우 timeout 뒤 stats로 정리한다.
     sample(1,false,false);
     await wait(1200);
     sample(1,false,false);
     clock+=1600;
     await wait(1100);
     check(commands('RESET_SYNC_RATE').length===1,
       'reset 성공 stats 뒤 불필요한 reset을 재시도했다');

     // ACK도 없고 실제 적용도 안 된 경우 ownership을 만들지 않는다.
     clock+=5000;sample();
     window.sentMessages.length=0;
     panel.querySelector('#mvSyncAuto').click();
     await wait(1100);
     check(commands('APPLY_SYNC_RATE').length===1,'두 번째 rate 명령이 없다');
     await wait(2200);
     sample(1,false,false);
     window.sentMessages.length=0;
     panel.querySelector('#mvSyncAuto').click();
     check(commands('RESET_SYNC_RATE').length===0,
       '적용되지 않은 rate를 ownership으로 복구했다');

     // 사용자 1.5x와 낮은 generation의 늦은 stats도 ownership이 아니다.
     sample(1.5,false,true,21);
     post(b,'FRAME_SYNC_STATS',{stats:raw(3,20,0.95,true,false)});
     window.sentMessages.length=0;
     await wait(1100);
     check(commands('RESET_SYNC_RATE').length===0,
       '사용자 배속 또는 이전 generation을 sync ownership으로 오인했다');

     // reset도 실제로 실패했다면 timeout/backoff 뒤 stats를 근거로 재시도한다.
     window.sentMessages.length=0;
     sample(0.95,true,false,22);
     const failedReset=commands('RESET_SYNC_RATE').at(-1);
     check(failedReset,'frame ownership을 원복하는 reset이 없다');
     sample(0.95,true,false,22);
     check(commands('RESET_SYNC_RATE').length===1,
       'reset pending 중 명령을 중복 전송했다');
     await wait(2200);
     sample(0.95,true,false,22);
     check(commands('RESET_SYNC_RATE').length===1,
       'reset timeout 직후 backoff 없이 재시도했다');
     clock+=1600;
     sample(0.95,true,false,22);
     check(commands('RESET_SYNC_RATE').length===2,
       'reset 실패 상태를 backoff 뒤 재시도하지 않았다');
     ack(commands('RESET_SYNC_RATE').at(-1),true,22,1);
     document.body.click();
     Date.now=realNow;`,
  );


  await test(
    "메인만 듣기 중 보조 칸 플레이어에서 사용자가 볼륨을 올리면 그 채널을 듣는다",
    `const st=window.__mvState;
     // 준비된(재생 중인) 보조 칸만 메시지를 받는다(끝난 칸은 무시한다).
     const subs=[...document.querySelectorAll('.mv-cell')].filter(cell=>!cell.classList.contains('is-main')&&cell.dataset.status==='ready');
     const sub=subs[0];
     const other=subs[1];
     check(sub,'준비된 보조 칸이 없다: '+[...document.querySelectorAll('.mv-cell')].map(c=>c.dataset.status).join());
     const send=(cell,volume,user)=>{
       const event=new MessageEvent('message',{origin:'https://chzzk.naver.com',data:{
         source:'cheese-platter-multiview',type:'FRAME_AUDIO_STATE',channelId:cell.dataset.channelId,volume,user}});
       Object.defineProperty(event,'source',{value:cell.querySelector('iframe').contentWindow});
       window.dispatchEvent(event);
     };
     // 프레임으로 나가는 지시를 엿본다(끝나면 원래대로 돌려 다음 테스트에 영향을 주지 않는다).
     const restores=[];
     for(const f of document.querySelectorAll('.mv-cell iframe')){
       const win=f.contentWindow;
       if(win.__patched) continue;
       const original=win.postMessage;
       win.postMessage=(m,...rest)=>{(window.sentMsgs||(window.sentMsgs=[])).push(m);return original.call(win,m,...rest);};
       restores.push(()=>{win.postMessage=original;});
     }
     document.getElementById('mvVolumeBtn').click();
     await wait(80);
     const focus=()=>document.getElementById('mvVolFocus');
     if(!st.audioFocusMode){ focus().click(); await wait(50); }
     check(st.audioFocusMode===true,'메인만 듣기를 켜지 못했다');
     window.sentMsgs=[];
     // 치지직이 스스로 볼륨을 되돌린 것(사용자 조작 아님)은 음소거를 풀지 않는다.
     send(sub,0.3,false);
     await wait(50);
     check(st.audioFocusMode===true,'사용자 조작이 아닌 볼륨 변경으로 메인만 듣기가 꺼졌다');
     window.sentMsgs=[];
     // 사용자가 보조 칸 플레이어에서 볼륨을 올렸다.
     send(sub,0.4,true);
     await wait(80);
     check(st.audioFocusMode===false && !focus().checked,'메인만 듣기가 꺼지지 않았다: '+JSON.stringify({master:st.masterMuted,masterVol:st.masterVolume,status:sub.dataset.status,sub:sub.dataset.channelId===st.mainId}));
     const toSub=window.sentMsgs.filter(m=>m.type==='SET_MULTIVIEW_STATE'&&m.channelId===sub.dataset.channelId);
     check(toSub.length>0 && toSub.at(-1).muted===false,'볼륨을 올린 보조 칸의 음소거가 풀리지 않았다: '+JSON.stringify(toSub.at(-1)));
     const icon=document.querySelector('[data-mv-vol-mute="'+sub.dataset.channelId+'"]');
     check(icon && icon.getAttribute('aria-pressed')!=='true' && !/음소거 해제/.test(icon.getAttribute('aria-label')||''),
       '볼륨 패널에 그 채널이 음소거로 남았다: '+(icon&&icon.outerHTML.slice(0,160)));
     if(other){
       const toOther=window.sentMsgs.filter(m=>m.type==='SET_MULTIVIEW_STATE'&&m.channelId===other.dataset.channelId);
       check(!toOther.length || toOther.at(-1).muted===true,'건드리지 않은 다른 보조 칸까지 소리가 났다');
     }
     // 음소거된 칸에서 슬라이더를 0 위치에서 잡으면: 볼륨 0 보고 → 음소거 해제 보고.
     // 끌기 시작할 때 100% 로 튀면 안 된다(실측: 지시 volume 1.000).
     // 앞 단계에서 이미 바꾼 칸(sub)으로 하고 끝나면 그 볼륨으로 돌려, 다른 칸은 건드리지 않는다.
     focus().click();
     await wait(50);
     check(st.audioFocusMode===true,'메인만 듣기를 다시 켜지 못했다');
     window.sentMsgs=[];
     send(sub,0,true);
     const unmute=new MessageEvent('message',{origin:'https://chzzk.naver.com',data:{
       source:'cheese-platter-multiview',type:'FRAME_USER_MUTE',channelId:sub.dataset.channelId,muted:false}});
     Object.defineProperty(unmute,'source',{value:sub.querySelector('iframe').contentWindow});
     window.dispatchEvent(unmute);
     await wait(80);
     const grabbed=window.sentMsgs.filter(m=>m.type==='SET_MULTIVIEW_STATE'&&m.channelId===sub.dataset.channelId);
     check(grabbed.length>0 && grabbed.at(-1).muted===false && grabbed.at(-1).volume<0.01,
       '슬라이더를 0 에서 잡았는데 다른 볼륨으로 지시했다: '+JSON.stringify(grabbed.at(-1)));
     check(st.audioFocusMode===false,'슬라이더를 잡았는데 메인만 듣기가 꺼지지 않았다');
     send(sub,0.4,true);
     await wait(50);
     // 다음 테스트를 위해 되돌린다.
     focus().click();
     await wait(50);
     document.getElementById('mvVolumeBtn').click();
     await wait(50);
     restores.forEach((restore)=>restore());`,
  );
  await test(
    "방송 종료 신호를 받으면 칸을 지우지 않고 안내만 띄운다",
    `const videoSrcs=()=>window.frameSrcs.filter(s=>s.includes('cheeseMulti=1'));
     const before=videoSrcs().length;
     const cells=[...document.querySelectorAll('.mv-cell')];
     const target=cells.find(c=>!c.classList.contains('is-main')) || cells[0];
     const id=target.dataset.channelId;
     const mainBefore=document.querySelector('.mv-cell.is-main').dataset.channelId;
     const main=cells.find(c=>c!==target);
     const post=(cell,type,extra={})=>{
       const e=new MessageEvent('message',{origin:'https://chzzk.naver.com',
         data:{source:'cheese-platter-multiview',type,
           channelId:cell.dataset.channelId,...extra}});
       Object.defineProperty(e,'source',{value:cell.querySelector('iframe').contentWindow});
       window.dispatchEvent(e);
     };
     post(main,'FRAME_READY');post(target,'FRAME_READY');
     const raw=(delay)=>({currentTime:100,playbackRate:1,paused:false,readyState:4,
       syncRateOwned:false,userRateOverride:false,nativeDelaySec:delay,
       bufferAheadSec:2,edgeLagSec:0,seekableStart:80,seekableEnd:100+delay,
       generation:4});
     post(main,'FRAME_SYNC_STATS',{stats:raw(5)});
     post(target,'FRAME_SYNC_STATS',{stats:raw(3)});
     document.getElementById('mvSyncBtn').click();
     const panel=document.getElementById('mvSyncPop');
     panel.querySelector('#mvSyncManual').click();
     panel.querySelector('[data-mv-sync-ref="'+main.dataset.channelId+'"]').click();
     const row=()=>[...panel.querySelectorAll('.mv-sync-row')].find(r=>
       r.querySelector('[data-mv-sync-ref]')?.dataset.mvSyncRef===id);
     const beforeOffset=row().querySelector('output').textContent;
     const nudge=[...row().querySelectorAll('[data-mv-sync-offset]')]
       .find(el=>el.dataset.step==='0.5');
     nudge.click();
     const pending=[...window.sentMessages].reverse().find(m=>
       m.data?.type==='APPLY_SYNC_NUDGE'&&m.data.channelId===id);
     check(pending,'종료 전 보류 중인 보정 명령이 없다');
     {const e=new MessageEvent('message',{origin:'https://chzzk.naver.com',
        data:{source:'cheese-platter-multiview',type:'FRAME_ENDED',channelId:id}});
      Object.defineProperty(e,'source',
        {value:target.querySelector('iframe').contentWindow});
      window.dispatchEvent(e);}
     post(target,'FRAME_SYNC_COMMAND_RESULT',{
       commandId:pending.data.commandId,command:'nudge',applied:true,reason:null,
       actualCurrentTime:99.5,actualPlaybackRate:1,generation:4});
     check(row().querySelector('output').textContent===beforeOffset,
       '종료된 프레임의 늦은 ACK가 오프셋을 바꿨다');
     document.body.click();
     await wait(100);
     check(target.isConnected,'종료됐다고 칸을 지웠다');
     check(target.dataset.status==='ended','상태가 ended 가 아니다');
     const channelLabel=target.querySelector('.mv-cell-status-channel');
     check(channelLabel?.textContent===window.__mvState.chosen.find(c=>c.channelId===id)?.channelName,
       '종료 안내 위에 해당 채널명이 없다');
     const text=target.querySelector('.mv-cell-status-text').textContent;
     check(text.includes('종료'),'종료 안내 문구가 아니다: '+text);
     // 끝난 방송은 다시 불러와도 같은 종료 화면이다. 그래서 '다시 불러오기' 와
     // '화면 다시 적용' 은 두지 않고, 할 수 있는 두 가지만 남긴다.
     check(target.querySelector('[data-mv-replace]'),'다른 채널 선택 버튼이 없다');
     check(target.querySelector('[data-mv-recheck]'),'방송 다시 확인 버튼이 없다');
     check(!target.querySelector('[data-mv-retry]'),
       '종료 칸에 다시 불러오기가 남아 있다');
     check(!target.querySelector('[data-mv-reapply]'),
       '종료 칸에 화면 다시 적용이 남아 있다');
     check(document.querySelector('.mv-cell.is-main').dataset.channelId===mainBefore,
       '메인이 자동으로 바뀌었다');
     check(videoSrcs().length===before,'종료 신호로 프레임이 다시 걸렸다');
     check(document.querySelectorAll('.mv-cell').length===cells.length,
       '다른 칸이 영향을 받았다');
     // 장비 재정비 안내로 판명되면(FRAME_ENDED_CANCEL) 종료 표시를 거둔다.
     const endedSignal=(type)=>{const e=new MessageEvent('message',{origin:'https://chzzk.naver.com',
        data:{source:'cheese-platter-multiview',type,channelId:id}});
      Object.defineProperty(e,'source',{value:target.querySelector('iframe').contentWindow});
      window.dispatchEvent(e);};
     endedSignal('FRAME_ENDED_CANCEL');
     await wait(50);
     check(target.dataset.status==='ready','재정비 안내인데 방송 종료 표시가 남았다: '+target.dataset.status);
     check(!target.querySelector('.mv-cell-status-text')?.textContent?.includes('종료'),
       '재정비 안내인데 종료 문구가 남았다');
     check(videoSrcs().length===before,'종료 취소로 프레임이 다시 걸렸다');
     endedSignal('FRAME_ENDED');
     await wait(50);
     check(target.dataset.status==='ended','종료 신호가 다시 반영되지 않았다');
     // 라이브 칸 프레임이 새로 떠 FRAME_READY 를 보내면 종료 덮개를 거둔다.
     endedSignal('FRAME_READY');
     await wait(50);
     check(target.dataset.status==='ready'&&!target.querySelector('.mv-cell-status-text')?.textContent?.includes('종료'),
       '새로 뜬 라이브 프레임인데 종료 덮개가 남았다: '+target.dataset.status);`,
  );

  await test(
    "칸을 끌어 자리를 바꿔도 프레임을 다시 걸지 않는다",
    `const videoSrcs=()=>window.frameSrcs.filter(s=>s.includes('cheeseMulti=1'));
     const before=videoSrcs().length;
     const cells=[...document.querySelectorAll('.mv-cell')];
     check(cells.length>=2,'칸이 2개 미만이다');
     const mainCell=document.querySelector('.mv-cell.is-main');
     const other=cells.find(c=>c!==mainCell);
     const mainId=mainCell.dataset.channelId, otherId=other.dataset.channelId;
     // 손잡이가 있어야 드래그를 시작할 수 있다(iframe 위에서는 못 잡는다).
     const grip=other.querySelector('.mv-cell-grip');
     check(grip && grip.draggable,'자리 바꾸기 손잡이가 없다');
     const dt={effectAllowed:'',setDragImage(){},};
     const fire=(el,type,extra)=>{const e=new Event(type,{bubbles:true,cancelable:true});
       e.dataTransfer=dt; Object.assign(e,extra||{}); el.dispatchEvent(e); return e;};
     fire(grip,'dragstart');
     check(document.getElementById('mvFrames').classList.contains('is-dragging'),
       '드래그 중 표시가 안 붙었다');
     fire(mainCell,'dragover');
     fire(mainCell,'drop');
     fire(grip,'dragend');
     await wait(150);
     // 메인 자리로 끌었으니 메인이 바뀌어야 한다.
     check(document.querySelector('.mv-cell.is-main').dataset.channelId===otherId,
       '메인 자리로 끌었는데 메인이 안 바뀌었다');
     // 그래도 영상은 다시 걸리지 않는다.
     check(videoSrcs().length===before,
       '자리를 바꿨는데 영상이 다시 걸렸다('+(videoSrcs().length-before)+'개)');
     check(!document.getElementById('mvFrames').classList.contains('is-dragging'),
       'dragend 뒤에도 드래그 표시가 남았다');
     check(!document.querySelector('.mv-cell.is-drop-target'),'드롭 표시가 남았다');
     // 되돌린다(칸 안 '메인으로' 버튼을 쓴다).
     document.querySelector('.mv-cell[data-channel-id="'+mainId+'"] [data-mv-promote]')
       ?.click();
     await wait(100);`,
  );

  await test(
    "채팅 칸에 테마를 알린다",
    `// 채팅 프레임은 교차 출처라 부모가 직접 만질 수 없다. 지시를 보내야 한다.
     window.sentMessages.length=0;
     // 프레임이 준비됐다고 알려 오면 지금 테마를 보낸다.
     const chatReady=()=>{
       const frame=document.getElementById('mvChatFrame');
       const chatUrl=new URL(frame.src);
       const e=new MessageEvent('message',{origin:'https://chzzk.naver.com',
         data:{source:'cheese-platter-multiview',type:'CHAT_FRAME_READY',
           channelId:chatUrl.pathname.match(/\\/live\\/([0-9a-f]{32})/i)?.[1],
           generation:Number(chatUrl.searchParams.get('cheeseMultiChatGeneration'))}});
       Object.defineProperty(e,'source',
         {value:frame.contentWindow});
       window.dispatchEvent(e);
     };
     chatReady();
     await wait(100);
     let msgs=window.sentMessages.filter(m=>m.data?.type==='SET_MULTIVIEW_CHAT_VIEW');
     check(msgs.length>=1,'준비 신호를 받고도 테마를 안 보냈다');
     check(msgs[0].origin==='https://chzzk.naver.com','대상 origin 이 치지직이 아니다');
     check(typeof msgs[0].data.dark==='boolean','dark 가 boolean 이 아니다');
     // 테마를 바꾸면 다시 보내야 한다.
     window.sentMessages.length=0;
     const was=document.documentElement.dataset.theme;
     document.documentElement.dataset.theme = was==='dark' ? 'light' : 'dark';
     await wait(100);
     msgs=window.sentMessages.filter(m=>m.data?.type==='SET_MULTIVIEW_CHAT_VIEW');
     check(msgs.length>=1,'테마를 바꿨는데 채팅 칸에 안 알렸다');
     check(msgs[msgs.length-1].data.dark===(was!=='dark'),
       '알린 테마가 화면과 다르다');
     document.documentElement.dataset.theme=was;`,
  );

  await test(
    "채팅 준비 전에는 덮개를 보이고 준비되면 걷는다",
    `const box=document.getElementById('mvChatStatus');
     const videoSrcs=()=>window.frameSrcs.filter(s=>s.includes('cheeseMulti=1'));
     const before=videoSrcs().length;
     // 채널을 바꾸면 '연결 중' 이 뜬다.
     document.querySelector('[data-mv-pop-toggle="chat"]').click();
     const other=[...document.querySelectorAll('[data-mv-set-chat]')]
       .find(o=>!o.classList.contains('is-on'));
     other.click();
     await wait(100);
     check(!box.hidden,'채팅 연결 중 덮개가 없다');
     check(box.textContent.includes('연결'),'연결 중 문구가 아니다');
     // 채팅 iframe 준비 전에 테마가 바뀌어도 잘못된 origin으로 메시지를 보내지 않는다.
     window.sentMessages.length=0;
     const priorTheme=document.documentElement.dataset.theme;
     document.documentElement.dataset.theme=priorTheme==='dark'?'light':'dark';
     await wait(50);
     check(!window.sentMessages.some(message=>
       message.data?.type==='SET_MULTIVIEW_CHAT_VIEW'),
       '채팅 iframe 준비 전에 테마 메시지를 보냈다');
     document.documentElement.dataset.theme=priorTheme;
     // 준비 신호가 오면 걷힌다.
     const chatFrame=document.getElementById('mvChatFrame');
     const chatUrl=new URL(chatFrame.src);
     const e=new MessageEvent('message',{origin:'https://chzzk.naver.com',
       data:{source:'cheese-platter-multiview',type:'CHAT_FRAME_READY',
         channelId:chatUrl.pathname.match(/\\/live\\/([0-9a-f]{32})/i)?.[1],
         generation:Number(chatUrl.searchParams.get('cheeseMultiChatGeneration'))}});
     Object.defineProperty(e,'source',
       {value:chatFrame.contentWindow});
     window.dispatchEvent(e);
     await wait(50);
     check(box.hidden,'준비됐는데 덮개가 남았다');
     check(window.sentMessages.some(message=>
       message.data?.type==='SET_MULTIVIEW_CHAT_VIEW'),
       '채팅 iframe 준비 후 테마 메시지를 보내지 않았다');
     // 채팅을 다시 걸어도 영상은 그대로다.
     check(videoSrcs().length===before,'채팅 때문에 영상이 다시 걸렸다');`,
  );

  await test(
    "치지직 채팅창으로 열어 외부 확장 주입과 채널 전환·복귀를 지원한다",
    `window.__nativeChatPopups=[];
     // 채팅 분리는 설정 없이 늘 치지직 채팅창으로 연다(치즈 플래터 팝업은 없앴다).
     const videoSrcs=()=>window.frameSrcs.filter(s=>s.includes('cheeseMulti=1'));
     const before=videoSrcs().length;
     document.getElementById('mvChatPopout').click();
     await wait(30);
     const opened=window.__nativeChatPopups.at(-1);
     const first=new URL(opened.url);
     check(first.origin==='https://chzzk.naver.com'&&
       first.pathname==='/live/'+window.__mvState.chatChannelId+'/chat',
       '치지직 채팅 페이지를 최상위 창으로 열지 않았다');
     check(!first.searchParams.has('cheeseMultiChat'),
       '외부 채팅창에 멀티뷰 iframe 파라미터가 붙었다');
     check(document.getElementById('mvChatFrame').src==='about:blank',
       '외부 채팅 중 내장 iframe을 내리지 않았다');
     check(document.getElementById('mvChatPopupStatus').textContent==='치지직 채팅창에서 표시 중',
       '외부 채팅 상태가 표시되지 않았다');
     document.querySelector('[data-mv-pop-toggle="chat"]').click();
     const other=[...document.querySelectorAll('[data-mv-set-chat]')]
       .find(o=>o.dataset.mvSetChat!==window.__mvState.chatChannelId);
     other.click();
     await wait(30);
     check(new URL(opened.url).pathname===
       '/live/'+window.__mvState.chatChannelId+'/chat',
       '채널 변경이 외부 채팅창에 반영되지 않았다');
     check(videoSrcs().length===before,'외부 채팅 전환이 영상 iframe을 다시 걸었다');
     document.getElementById('mvChatPopupReturn').click();
     await wait(30);
     check(opened.closed,'복귀 시 외부 채팅창을 닫지 않았다');
     check(new URL(document.getElementById('mvChatFrame').src).pathname===
       '/live/'+window.__mvState.chatChannelId+'/chat',
       '복귀 시 내장 채팅을 복원하지 않았다');
     check(videoSrcs().length===before,'복귀가 영상 iframe을 다시 걸었다');
     document.getElementById('mvChatPopout').click();
     await wait(30);
     window.__nativeChatRemoved.forEach(listener=>listener(window.__nativeChatPopups.at(-1).id));
     await wait(30);
     check(!document.getElementById('mvStage').classList.contains('is-chat-popped-out'),
       '외부 채팅창 닫힘 뒤 내장 채팅을 복원하지 않았다');`,
  );

  await test(
    "채팅 크기를 바꿔도 영상이 다시 걸리지 않는다",
    `const videoSrcs=()=>window.frameSrcs.filter(s=>s.includes('cheeseMulti=1'));
     const before=videoSrcs().length;
     const handle=document.getElementById('mvChatResize');
     check(handle,'크기 조절 손잡이가 없다');
     const stage=document.getElementById('mvStage');
     // 오른쪽 채팅으로 두고 키보드로 넓혀 본다.
     document.querySelector('[data-mv-pop-toggle="side"]').click();
     document.querySelector('[data-mv-set-side="right"]').click();
     await wait(100);
     const w0=document.getElementById('mvChat').getBoundingClientRect().width;
     for(let i=0;i<3;i++)
       handle.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true}));
     await wait(100);
     const w1=document.getElementById('mvChat').getBoundingClientRect().width;
     check(w1!==w0,'채팅 크기가 바뀌지 않았다('+w0+' → '+w1+')');
     check(stage.style.getPropertyValue('--mv-chat-w'),'크기 변수가 설정되지 않았다');
     check(videoSrcs().length===before,'채팅 크기를 바꿨는데 영상이 다시 걸렸다');`,
  );

  await test(
    "채팅을 접으면 세 방향 모두 영상 영역이 넓어지고 펼치기 버튼은 상단에 나타난다",
    `const stage=document.getElementById('mvStage');
     const fit=document.getElementById('mvFramesFit');
     const chat=document.getElementById('mvChat');
     const toggle=document.getElementById('mvChatToggle');
     const expand=document.getElementById('mvChatExpand');
     const topbar=document.getElementById('mvTopbar');
     const frame=document.getElementById('mvChatFrame');
     const videoFrames=[...document.querySelectorAll('.mv-cell iframe')];
     const before=window.frameSrcs.length;
     check(expand.parentElement===topbar && expand.hidden,'상단 펼치기 버튼의 초기 상태가 잘못됐다');
     for(const side of ['right','left','bottom']){
       document.querySelector('[data-mv-pop-toggle="side"]').click();
       document.querySelector('[data-mv-set-side="'+side+'"]').click();
       const expanded=fit.getBoundingClientRect();
       toggle.click();
       const folded=fit.getBoundingClientRect();
       const buttonRect=expand.getBoundingClientRect();
       const topbarRect=topbar.getBoundingClientRect();
       check(stage.classList.contains('is-chat-folded'),side+' 채팅이 접히지 않았다');
       check(getComputedStyle(chat).position==='absolute' &&
         chat.getBoundingClientRect().width===0 && chat.getBoundingClientRect().height===0,
         side+' aside가 공간을 차지한다');
       check(side==='bottom' ? folded.height>expanded.height+100 :
         folded.width>expanded.width+100,side+' 영상 영역이 확장되지 않았다');
       const stageRect=stage.getBoundingClientRect();
       check(Math.abs(folded.width-stageRect.width)<2 &&
         Math.abs(folded.height-stageRect.height)<2,
         side+' 영상 영역이 전체 공간을 쓰지 않는다');
       check(!expand.hidden && buttonRect.width>0 &&
         buttonRect.left>=topbarRect.left && buttonRect.right<=topbarRect.right &&
         buttonRect.top>=topbarRect.top && buttonRect.bottom<=topbarRect.bottom,
         side+' 펼치기 버튼이 상단 바 밖으로 나갔다');
       const expandStyle=getComputedStyle(expand);
       check(expandStyle.backgroundColor==='rgb(111, 66, 193)' &&
         expandStyle.color==='rgb(255, 255, 255)',
         side+' 채팅 펼치기 버튼이 주변 버튼과 구분되지 않는다');
       check(getComputedStyle(chat.querySelector('.mv-chat-head')).display==='none',
         side+' 접힌 채팅의 머리말이 남았다');
       check(expand.textContent==='채팅 펴기',side+' 펼치기 버튼 문구가 없다');
       check(toggle.getAttribute('aria-expanded')==='false',
         side+' 접힘 상태가 접근성 속성에 반영되지 않았다');
       check(document.activeElement===expand,side+' 포커스가 펼치기 버튼으로 이동하지 않았다');
       expand.click();
       check(!stage.classList.contains('is-chat-folded'),side+' 채팅이 다시 열리지 않았다');
       check(expand.hidden && document.activeElement===toggle,
         side+' 펼친 뒤 버튼·포커스가 돌아오지 않았다');
       check(toggle.getAttribute('aria-expanded')==='true',
         side+' 펼침 상태가 접근성 속성에 반영되지 않았다');
       check(Math.abs(fit.getBoundingClientRect().width-expanded.width)<2 &&
         Math.abs(fit.getBoundingClientRect().height-expanded.height)<2,
         side+' 펼친 뒤 기존 크기로 돌아오지 않았다');
     }
     check(document.getElementById('mvChatFrame')===frame,'채팅 iframe이 교체됐다');
     check(videoFrames.every((item)=>item.isConnected),'영상 iframe이 교체됐다');
     check(window.frameSrcs.length===before,'채팅 접기로 영상이 다시 로드됐다');
     document.querySelector('[data-mv-pop-toggle="side"]').click();
     document.querySelector('[data-mv-set-side="right"]').click();`,
  );

  await command("Emulation.setDeviceMetricsOverride", {
    width: 390, height: 720, deviceScaleFactor: 1, mobile: true,
  });
  await test(
    "좁은 화면에서도 채팅 펼치기 버튼은 상단 바 안에 남는다",
    `document.getElementById('mvChatToggle').click();
     const button=document.getElementById('mvChatExpand');
     const rect=button.getBoundingClientRect();
     const bar=document.getElementById('mvTopbar').getBoundingClientRect();
     check(!button.hidden && rect.width>0,'좁은 화면에서 펼치기 버튼이 보이지 않는다');
     check(rect.left>=bar.left && rect.right<=bar.right &&
       rect.top>=bar.top && rect.bottom<=bar.bottom,
       '펼치기 버튼이 상단 바를 벗어났다');
     button.click();
     check(button.hidden,'좁은 화면에서 채팅을 다시 펼치지 못했다');`,
  );
  await command("Emulation.setDeviceMetricsOverride", {
    width: 1280, height: 800, deviceScaleFactor: 1, mobile: false,
  });

  await test(
    "각 영상 칸의 채널 변경 버튼이 해당 칸의 교체 패널을 연다",
    `const target=[...document.querySelectorAll('.mv-cell')].find(cell=>!cell.classList.contains('is-main'));
     const id=target.dataset.channelId;
     const button=target.querySelector('.mv-cell-change');
     check(button&&button.dataset.mvReplace===id,'칸별 교체 버튼에 채널 ID가 없다');
     button.click();
     check(!document.getElementById('mvQuick').hidden,'채널 관리 패널이 열리지 않았다');
     check(document.getElementById('mvQuickHint').textContent.includes('대신 볼 채널을 고르세요'),
       '해당 칸 교체 모드가 시작되지 않았다');
     check(document.getElementById('mvQuickCancelReplace'),'교체 취소 버튼이 없다');
     document.getElementById('mvQuickClose').click();
     check(document.getElementById('mvQuick').hidden,'채널 관리 패널을 닫지 못했다');`,
  );

  await test(
    "종료된 칸을 다른 채널로 바꿔도 나머지는 그대로다",
    `const videoSrcs=()=>window.frameSrcs.filter(s=>s.includes('cheeseMulti=1'));
     const cells=[...document.querySelectorAll('.mv-cell')];
     const target=cells.find(c=>!c.classList.contains('is-main'))||cells[0];
     const oldId=target.dataset.channelId;
     const others=cells.filter(c=>c!==target).map(c=>c.dataset.channelId);
     window.__mvState.sync.manualOffsets[oldId]=1.2;
     window.__mvState.sync.manualOffsets[others[0]]=0.5;
     window.__mvState.sync.referenceChannelId=oldId;
     const countBefore=cells.length;
     const layoutBefore=document.getElementById('mvLayoutValue').textContent;
     // 종료 → 다른 채널 선택
     {const e=new MessageEvent('message',{origin:'https://chzzk.naver.com',
        data:{source:'cheese-platter-multiview',type:'FRAME_ENDED',channelId:oldId}});
      Object.defineProperty(e,'source',{value:target.querySelector('iframe').contentWindow});
      window.dispatchEvent(e);}
     await wait(50);
     check(target.dataset.status==='ended','종료 상태가 아니다');
     target.querySelector('[data-mv-replace]').click();
     await wait(500);
     const quick=document.getElementById('mvQuick');
     check(!quick.hidden,'교체 모드로 Quick 이 열리지 않았다');
     check(document.getElementById('mvQuickHint').textContent.includes('대신'),
       '교체 안내 문구가 없다');
     const card=quick.querySelector('[data-mv-quick-add]:not([disabled])');
     check(card,'교체할 후보가 없다');
     const newId=card.dataset.mvQuickAdd;
     const before=videoSrcs().length;
     card.click();
     await wait(300);
     // 새 칸 하나만 생기고 나머지는 건드리지 않는다.
     check(videoSrcs().length===before+1,
       '교체 때 새 칸 하나만 생겨야 한다(생긴 수 '+(videoSrcs().length-before)+')');
     check(!document.querySelector('.mv-cell[data-channel-id="'+oldId+'"]'),
       '옛 칸이 남아 있다');
     check(document.querySelector('.mv-cell[data-channel-id="'+newId+'"]'),
       '새 칸이 없다');
     check(window.__mvState.sync.manualOffsets[oldId]===undefined,
       '교체된 채널 보정값이 남았다');
     check(window.__mvState.sync.manualOffsets[newId]===0,
       '새 채널이 이전 보정값을 물려받았다');
     window.__testRebase(others[0]);
     check(window.__mvState.sync.manualOffsets[newId]===0,
       '기준 재선택으로 새 채널에 보정값이 생겼다');
     check(document.querySelectorAll('.mv-cell').length===countBefore,
       '채널 수가 달라졌다');
     for(const id of others)
       check(document.querySelector('.mv-cell[data-channel-id="'+id+'"]'),
         '다른 칸 '+id.slice(0,6)+' 이 사라졌다');
     check(document.getElementById('mvLayoutValue').textContent===layoutBefore,
       '배치가 바뀌었다');
     window.__mvState.sync.manualOffsets[others[0]]=0;
     window.__mvState.sync.referenceChannelId=null;`,
  );

  await test(
    "칸의 제거 버튼은 최소 2개일 때 잠긴다",
    `const closes=[...document.querySelectorAll('.mv-cell-close')];
     check(closes.length===document.querySelectorAll('.mv-cell').length,
       '칸마다 제거 버튼이 있어야 한다');
     const n=document.querySelectorAll('.mv-cell').length;
     if(n>2){
       check(!closes[0].disabled,'3개 이상인데 제거가 잠겨 있다');
     }
     // 2개가 될 때까지 뺀다.
     let guard=0;
     while(document.querySelectorAll('.mv-cell').length>2 && guard++<6){
       document.querySelector('.mv-cell-close:not([disabled])')?.click();
       await wait(150);
     }
     check(document.querySelectorAll('.mv-cell').length===2,'2개로 줄지 않았다');
     const locked=[...document.querySelectorAll('.mv-cell-close')];
     check(locked.every(b=>b.disabled),'2개인데 제거가 잠기지 않았다');
     check(locked[0].dataset.tooltip.includes('최소 2개'),'왜 잠겼는지 알려 주지 않는다');`,
  );

  await test(
    "칸마다 16:9 상자가 만들어진다",
    `// 실제 비율·레터박스 측정은 test-multiview-aspect.cjs 가 18개 배치 전부를
     // 다룬다. 여기서는 구조만 확인한다.
     const boxes=[...document.querySelectorAll('.mv-cell-inner')];
     check(boxes.length===2,'칸이 2개가 아니라 '+boxes.length+'개');
     check(boxes.every(b=>b.querySelector('iframe')),'상자 안에 프레임이 없다');`,
  );

  await test(
    "Quick 칩 본문은 교체 모드, × 는 제거로 나뉜다",
    `// 앞 테스트가 열어 뒀을 수 있다. 토글이 아니라 '열린 상태' 를 만든다.
     if(document.getElementById('mvQuick').hidden)document.getElementById('mvBack').click();
     await wait(300);
     check(!document.getElementById('mvQuick').hidden,'Quick 이 열리지 않았다');
     const chips=[...document.querySelectorAll('.mv-quick-item')];
     check(chips.length>=2,'칩이 2개 미만이다');
     // × 는 제거만 한다(교체 모드가 켜지면 안 된다).
     const drop=chips[0].querySelector('[data-mv-quick-drop]');
     check(drop,'× 버튼이 없다');
     check(chips[0].querySelector('[data-mv-quick-replace]'),'칩 본문 버튼이 없다');
     check(!drop.closest('[data-mv-quick-replace]'),'× 가 칩 본문 버튼 안에 있다');
     // 칩 본문을 누르면 교체 모드로 들어간다.
     chips[1].querySelector('[data-mv-quick-replace]').click();
     await wait(100);
     check(document.getElementById('mvQuickHint').textContent.includes('대신'),
       '칩 클릭으로 교체 모드에 들어가지 않았다');
     check(document.getElementById('mvQuickCancelReplace'),'교체 취소 버튼이 없다');
     window.__hidBefore=document.getElementById('mvQuick').hidden;`,
  );

  await test(
    "칩에서 시작한 교체를 취소하면 Quick 은 열린 채로 남는다",
    `check(window.__hidBefore===false,'교체 모드 진입 시점에 이미 닫혀 있었다');
     document.getElementById('mvQuickCancelReplace').click();
     await wait(100);
     check(!document.getElementById('mvQuick').hidden,'Quick 이 닫혔다');
     check(!document.getElementById('mvQuickCancelReplace'),'취소 버튼이 남아 있다');
     check(!document.getElementById('mvQuickHint').textContent.includes('대신'),
       '교체 모드가 풀리지 않았다');`,
  );

  await test(
    "종료 덮개에서 시작한 교체를 취소하면 Quick 까지 닫힌다",
    `document.getElementById('mvQuickClose').click();
     await wait(50);
     const cells=[...document.querySelectorAll('.mv-cell')];
     const target=cells.find(c=>!c.classList.contains('is-main'))||cells[0];
     const id=target.dataset.channelId;
     {const e=new MessageEvent('message',{origin:'https://chzzk.naver.com',
        data:{source:'cheese-platter-multiview',type:'FRAME_ENDED',channelId:id}});
      Object.defineProperty(e,'source',{value:target.querySelector('iframe').contentWindow});
      window.dispatchEvent(e);}
     await wait(100);
     target.querySelector('[data-mv-replace]').click();
     await wait(300);
     check(!document.getElementById('mvQuick').hidden,'Quick 이 열리지 않았다');
     document.getElementById('mvQuickCancelReplace').click();
     await wait(100);
     // 덮개에서 왔으니 원래 보고 있던 화면으로 돌려놓는다.
     check(document.getElementById('mvQuick').hidden,'Quick 이 닫히지 않았다');`,
  );

  await test(
    "볼륨 조작이 iframe 을 다시 걸지 않고 지시만 보낸다",
    `const videoSrcs=()=>window.frameSrcs.filter(s=>s.includes('cheeseMulti=1'));
     const before=videoSrcs().length;
     // 프레임으로 나가는 지시를 엿본다.
     window.sentMsgs=[];
     for(const f of document.querySelectorAll('.mv-cell iframe')){
       if(!f.contentWindow.__patched){
         f.contentWindow.__patched=true;
         f.contentWindow.postMessage=(m)=>window.sentMsgs.push(m);
       }
     }
     document.getElementById('mvVolumeBtn').click();
     await wait(100);
     const pop=document.getElementById('mvVolumePop');
     check(!pop.hidden,'볼륨 팝오버가 열리지 않았다');
     const master=pop.querySelector('[data-mv-vol-master]');
     check(master,'전체 볼륨 슬라이더가 없다');
     master.value='50';
     master.dispatchEvent(new Event('input',{bubbles:true}));
     await wait(100);
     check(videoSrcs().length===before,'볼륨 조작으로 프레임이 다시 걸렸다');
     const vol=window.sentMsgs.filter(m=>m.type==='SET_MULTIVIEW_STATE');
     check(vol.length>0,'볼륨 지시가 나가지 않았다');
     check(vol.every(m=>typeof m.volume==='number'&&m.volume>=0&&m.volume<=1),
       'volume 값이 0~1 범위가 아니다');
     // 전체 50% × 메인 채널 음량이어야 한다. 앞의 검사에서 '모든 채널 시작 음량'을
     // 37% 로 넣고 시작하므로 채널 음량은 100% 가 아니다(패널 슬라이더 값을 읽는다).
     const mainSlider=pop.querySelector('[data-mv-vol-channel="'+window.__mvState.mainId+'"]');
     const expected=0.5*Number(mainSlider?.value??100)/100;
     check(vol.some(m=>Math.abs(m.volume-expected)<0.001),
       '전체 볼륨이 곱해지지 않았다: '+JSON.stringify(vol.map(m=>m.volume)));`,
  );

  await test(
    "플레이어 볼륨 변경이 채널 슬라이더에 반영되고 잘못된 프레임 메시지는 무시한다",
    `const cells=[...document.querySelectorAll('.mv-cell')];
     const main=cells.find(cell=>cell.classList.contains('is-main'));
     const id=main.dataset.channelId;
     const frame=main.querySelector('iframe');
     const send=(volume,origin='https://chzzk.naver.com',source=frame.contentWindow,
       channelId=id)=>{
       const event=new MessageEvent('message',{origin,data:{
         source:'cheese-platter-multiview',type:'FRAME_AUDIO_STATE',channelId,volume}});
       Object.defineProperty(event,'source',{value:source});
       window.dispatchEvent(event);
     };
     const slider=document.querySelector('[data-mv-vol-channel="'+id+'"]');
     check(slider,'메인 채널 볼륨 슬라이더가 없다');
     const sourceCount=window.frameSrcs.length;
     // 이전 테스트에서 전체 볼륨은 50%다. 플레이어 출력 25%는 채널 50%에 해당한다.
     send(0.25);
     check(slider.value==='50','전체 볼륨을 제외해 채널 값으로 환산하지 못했다: '+slider.value);
     check(slider.parentElement.querySelector('.mv-vol-pct').textContent==='50%',
       '채널 볼륨 텍스트가 플레이어 변경을 반영하지 않았다');
     send(0.8,'https://evil.invalid');
     send(0.8,'https://chzzk.naver.com',window);
     send(0.8,'https://chzzk.naver.com',frame.contentWindow,cells.find(c=>c!==main).dataset.channelId);
     check(slider.value==='50','잘못된 출처·창·채널 메시지를 받아들였다');
     send(0.5);
     check(slider.value==='100','fixture의 채널 볼륨을 원래 상태로 복원하지 못했다');
     check(window.frameSrcs.length===sourceCount,'볼륨 동기화가 iframe src를 변경했다');`,
  );

  await test(
    "전체 음소거가 채널별 음소거 설정을 보존한다",
    `const pop=document.getElementById('mvVolumePop');
     const mainId=document.querySelector('.mv-cell.is-main').dataset.channelId;
     const before=window.frameSrcs.filter(s=>s.includes('cheeseMulti=1')).length;
     let mute=pop.querySelector('[data-mv-vol-master-mute]');
     check(mute&&!mute.disabled,'전체 음소거 버튼이 없다');
     window.sentMsgs=[];
     mute.click();
     await wait(100);
     mute=document.querySelector('[data-mv-vol-master-mute]');
     check(mute.getAttribute('aria-pressed')==='true','전체 음소거 상태가 표시되지 않았다');
     check(document.getElementById('mvVolumeValue').textContent==='전체 음소거',
       '상단 볼륨 버튼에 전체 음소거 상태가 표시되지 않았다');
     check(document.getElementById('mvVolumeBtn').classList.contains('is-muted')&&
       document.getElementById('mvVolumeStatusIcon').classList.contains('is-muted'),
       '상단 볼륨 버튼의 음소거 아이콘 표시가 없다');
     check(window.sentMsgs.length>0&&window.sentMsgs.every(m=>m.muted===true),
       '전체 음소거 지시가 모든 채널에 전달되지 않았다');
     window.sentMsgs=[];
     mute.click();
     await wait(100);
     mute=document.querySelector('[data-mv-vol-master-mute]');
     check(mute.getAttribute('aria-pressed')==='false','전체 음소거가 해제되지 않았다');
     const latest=new Map(window.sentMsgs.map(m=>[m.channelId,m]));
     check(latest.get(mainId)?.muted===false,'메인의 개별 음소거 상태가 보존되지 않았다');
     check([...latest].some(([id,m])=>id!==mainId&&m.muted===true),
       '메인만 듣기 상태가 유지되지 않았다');
     check(Number(pop.querySelector('[data-mv-vol-master]').value)===50,
       '전체 음소거가 전체 볼륨 슬라이더 값을 변경했다');
     document.getElementById('mvVolFocus').click();
     await wait(100);
     let auxMute=[...pop.querySelectorAll('[data-mv-vol-mute]')]
       .find(button=>button.dataset.mvVolMute!==mainId);
     check(auxMute,'보조 채널 음소거 버튼이 없다');
     if(auxMute){
       auxMute.click();
       await wait(100);
       auxMute=[...pop.querySelectorAll('[data-mv-vol-mute]')]
         .find(button=>button.dataset.mvVolMute!==mainId);
       auxMute.click();
       await wait(100);
       check(document.getElementById('mvVolumeValue').textContent==='일부 음소거',
         '개별 채널 음소거가 상단 볼륨 버튼에 표시되지 않았다');
     }
     document.getElementById('mvVolFocus').click();
     await wait(100);
     check(window.frameSrcs.filter(s=>s.includes('cheeseMulti=1')).length===before,
       '전체 음소거로 iframe 이 다시 로드됐다');`,
  );

  await test(
    "보조 채널 볼륨을 올리면 '메인 채널만 소리' 가 풀린다",
    `const pop=document.getElementById('mvVolumePop');
     const focus=document.getElementById('mvVolFocus');
     check(focus&&focus.checked,'처음에는 메인만 소리가 켜져 있어야 한다');
     const mainId=document.querySelector('.mv-cell.is-main').dataset.channelId;
     const auxRange=[...pop.querySelectorAll('[data-mv-vol-channel]')]
       .find(r=>r.dataset.mvVolChannel!==mainId);
     check(auxRange,'보조 채널 슬라이더가 없다');
     window.sentMsgs=[];
     auxRange.value='30';
     auxRange.dispatchEvent(new Event('input',{bubbles:true}));
     await wait(100);
     check(!document.getElementById('mvVolFocus').checked,
       '보조 소리를 올렸는데 메인만 소리가 유지된다');
     const aux=window.sentMsgs.filter(m=>m.channelId!==mainId&&m.type==='SET_MULTIVIEW_STATE');
     check(aux.some(m=>m.muted===false),'보조 채널 음소거가 풀리지 않았다');`,
  );

  await test(
    "자동재생 차단을 볼륨 버튼이 알린다",
    `const mainCell=document.querySelector('.mv-cell.is-main');
     const id=mainCell.dataset.channelId;
     {const e=new MessageEvent('message',{origin:'https://chzzk.naver.com',
        data:{source:'cheese-platter-multiview',type:'AUDIO_INTERACTION_REQUIRED',channelId:id}});
      Object.defineProperty(e,'source',{value:mainCell.querySelector('iframe').contentWindow});
      window.dispatchEvent(e);}
     await wait(100);
     check(document.getElementById('mvVolumeBtn').classList.contains('is-warn'),
       '볼륨 버튼에 차단 표시가 없다');
     check(document.getElementById('mvVolEnable'),'소리 활성화 버튼이 없다');
     // 자동재생 해제는 사용자 조작 안에서 끝나야 확실하다. 칸 위 버튼도 남긴다.
     check(mainCell.querySelector('[data-mv-unmute]'),'칸 위 대비 버튼이 사라졌다');
     // ⚠ 누른 것만으로 경고를 지우지 않는다. 실제로 소리가 나기 시작했다는
     //    신호(AUDIO_INTERACTION_RESOLVED)를 받아야 지운다. 성공 전에 UI 만
     //    정상으로 바꾸면 안 들리는데 괜찮아 보인다.
     document.getElementById('mvVolEnable').click();
     await wait(100);
     check(document.getElementById('mvVolumeBtn').classList.contains('is-warn'),
       '성공 확인 전에 경고를 지웠다');
     {const e=new MessageEvent('message',{origin:'https://chzzk.naver.com',
        data:{source:'cheese-platter-multiview',type:'AUDIO_INTERACTION_RESOLVED',channelId:id}});
      Object.defineProperty(e,'source',{value:mainCell.querySelector('iframe').contentWindow});
      window.dispatchEvent(e);}
     await wait(100);
     check(!document.getElementById('mvVolumeBtn').classList.contains('is-warn'),
       '해제 신호를 받고도 경고가 남아 있다');
     check(!mainCell.querySelector('[data-mv-unmute]'),'칸 위 안내가 남아 있다');`,
  );

  await test(
    "스트림 패널 자동 따라잡기 토글은 설정과 양방향 연동되고 폴링에도 유지된다",
    `await chrome.storage.local.set({cheeseMultiviewLiveCatchUp:false});
     document.getElementById('mvStatsBtn').click();
     await wait(100);
     const toggle=document.getElementById('mvStatsCatchUp');
     const panel=document.getElementById('mvStatsPop');
     check(!toggle.checked,'저장된 꺼짐 설정이 반영되지 않았다');
     check(panel.textContent.includes('꺼짐'),'채널별 꺼짐 상태가 없다');
     toggle.click();
     await wait(100);
     check(window.localStore.cheeseMultiviewLiveCatchUp===true,
       '패널에서 켠 값이 저장되지 않았다');
     await wait(1200);
     check(document.getElementById('mvStatsCatchUp')===toggle,
       '통계 폴링 중 토글 DOM 이 교체됐다');
     await chrome.storage.local.set({cheeseMultiviewLiveCatchUp:false});
     await wait(100);
     check(!toggle.checked,'외부 설정 변경이 패널에 반영되지 않았다');
     await chrome.storage.local.set({cheeseMultiviewLiveCatchUp:true});
     document.getElementById('mvStatsBtn').click();
     await wait(100);`,
  );

  await command("Emulation.setDeviceMetricsOverride", {
    width: 390, height: 720, deviceScaleFactor: 1, mobile: true,
  });
  await test(
    "좁은 화면에서도 스트림 패널과 따라잡기 토글이 화면 안에 있다",
    `document.getElementById('mvStatsBtn').click();
     const panel=document.getElementById('mvStatsPop');
     const toggle=document.getElementById('mvStatsCatchUp');
     const rect=panel.getBoundingClientRect();
     const switchRect=toggle.parentElement.getBoundingClientRect();
     check(rect.left>=7&&rect.right<=innerWidth-7,
       '스트림 패널이 뷰포트를 벗어났다: '+JSON.stringify({
         rect:rect.toJSON(),left:panel.style.left,innerWidth,
         visualWidth:visualViewport?.width,visualOffset:visualViewport?.offsetLeft}));
     check(switchRect.left>=rect.left&&switchRect.right<=rect.right,
       '따라잡기 토글이 패널 밖으로 나갔다');
     document.getElementById('mvStatsBtn').click();`,
  );
  await command("Emulation.setDeviceMetricsOverride", {
    width: 1280, height: 800, deviceScaleFactor: 1, mobile: false,
  });

  await test(
    "통계 패널은 열려 있을 때만 물어보고 닫으면 멈춘다",
    `window.statsAsks=0;
     for(const f of document.querySelectorAll('.mv-cell iframe')){
       f.contentWindow.postMessage=(m)=>{
         if(m&&m.type==='REQUEST_MULTIVIEW_STATS')window.statsAsks++;
       };
     }
     document.getElementById('mvStatsBtn').click();
     await wait(100);
     check(!document.getElementById('mvStatsPop').hidden,'통계 팝오버가 안 열렸다');
     check(window.statsAsks>0,'열었는데 통계를 묻지 않았다');
     // 답이 오기 전에는 옛 숫자 대신 '대기 중' 이어야 한다.
     check(document.getElementById('mvStatsPop').textContent.includes('대기 중'),
       '응답 전에 대기 중 표시가 없다');
     // 답을 하나 보내면 그 값이 표에 뜬다.
     const cell=document.querySelector('.mv-cell');
     const id=cell.dataset.channelId;
     {const e=new MessageEvent('message',{origin:'https://chzzk.naver.com',
        data:{source:'cheese-platter-multiview',type:'MULTIVIEW_STATS',channelId:id,
              stats:{latencySec:2.1,width:1920,height:1080,fps:60,bitrateKbps:7800}}});
      Object.defineProperty(e,'source',{value:cell.querySelector('iframe').contentWindow});
      window.dispatchEvent(e);}
     await wait(1200);
     const text=document.getElementById('mvStatsPop').textContent;
     check(text.includes('1920×1080'),'해상도가 표에 없다: '+text);
     check(text.includes('7.8 Mbps'),'비트레이트가 표에 없다: '+text);
     // 버튼으로 닫으면 더 묻지 않는다.
     document.getElementById('mvStatsBtn').click();
     await wait(100);
     const asked=window.statsAsks;
     await wait(1500);
     check(window.statsAsks===asked,
       '닫았는데도 계속 물어본다('+asked+'→'+window.statsAsks+')');
     // Esc 나 다른 팝오버로 닫았을 때도 멈춰야 한다(버튼 경로만 막으면 샌다).
     document.getElementById('mvStatsBtn').click();
     await wait(1200);
     check(window.statsAsks>asked,'다시 열었는데 묻지 않는다');
     document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
     await wait(100);
     const afterEsc=window.statsAsks;
     await wait(1500);
     check(window.statsAsks===afterEsc,
       'Esc 로 닫았는데 계속 물어본다('+afterEsc+'→'+window.statsAsks+')');`,
  );

  await test(
    "보조끼리 자리를 바꾸면 아무 지시도 나가지 않는다",
    `const videoSrcs=()=>window.frameSrcs.filter(s=>s.includes('cheeseMulti=1'));
     const before=videoSrcs().length;
     window.sentMsgs=[];
     for(const f of document.querySelectorAll('.mv-cell iframe')){
       f.contentWindow.postMessage=(m)=>window.sentMsgs.push(m);
     }
     const cells=[...document.querySelectorAll('.mv-cell')];
     const aux=cells.filter(c=>!c.classList.contains('is-main'));
     if(aux.length>=2){
       const a=aux[0].dataset.channelId,b=aux[1].dataset.channelId;
       const dt={effectAllowed:'',setDragImage(){},};
       const grip=aux[0].querySelector('.mv-cell-grip');
       grip.dispatchEvent(new MouseEvent('dragstart',{bubbles:true}));
       // dragstart 는 dataTransfer 가 필요하다. 직접 이벤트를 만들어 준다.
       const ds=new Event('dragstart',{bubbles:true});ds.dataTransfer=dt;
       Object.defineProperty(ds,'target',{value:grip});
       const drop=new Event('drop',{bubbles:true});drop.dataTransfer=dt;
       aux[0].querySelector('.mv-cell-grip').dispatchEvent(ds);
       aux[1].dispatchEvent(drop);
       await wait(200);
       check(videoSrcs().length===before,'보조끼리 바꿨는데 프레임이 다시 걸렸다');
     }`,
  );

  await test(
    "비트레이트는 kbps 로 받아 한 번만 Mbps 로 바꾼다",
    `document.getElementById('mvStatsBtn').click();
     await wait(100);
     const cell=document.querySelector('.mv-cell');
     const id=cell.dataset.channelId;
     const send=(stats)=>{
       const e=new MessageEvent('message',{origin:'https://chzzk.naver.com',
         data:{source:'cheese-platter-multiview',type:'MULTIVIEW_STATS',channelId:id,stats}});
       Object.defineProperty(e,'source',{value:cell.querySelector('iframe').contentWindow});
       window.dispatchEvent(e);
     };
     // 1500 kbps → 1.5 Mbps (두 번 나누면 0.0 Mbps 가 된다)
     send({latencySec:3.2,width:854,height:480,fps:30,bitrateKbps:1500});
     await wait(1200);
     let text=document.getElementById('mvStatsPop').textContent;
     check(text.includes('1.5 Mbps'),'1500kbps 가 1.5 Mbps 로 안 나온다: '+text);
     check(!text.includes('0.0 Mbps'),'비트레이트를 두 번 나눴다: '+text);
     // 1000 미만은 kbps 그대로 보여 준다.
     send({latencySec:3.2,width:854,height:480,fps:30,bitrateKbps:800});
     await wait(1200);
     text=document.getElementById('mvStatsPop').textContent;
     check(text.includes('800 kbps'),'800kbps 표시가 없다: '+text);
     // 값이 없으면 추정하지 않고 '-' 로 둔다.
     send({latencySec:3.2,width:854,height:480,fps:30,bitrateKbps:null});
     await wait(1200);
     text=document.getElementById('mvStatsPop').textContent;
     check(!text.includes('Mbps')||text.includes('-'),'비트레이트가 없을 때 추정했다');`,
  );

  await test(
    "통합 스트림 정보는 따라잡기 상태·버퍼를 포함한 일곱 열을 보여 준다",
    `const pop=document.getElementById('mvStatsPop');
     const heads=[...pop.querySelectorAll('thead th')].map(th=>th.textContent.trim());
     check(heads.join(',')==='채널,지연,버퍼,따라잡기,해상도,FPS,비트레이트',
       '표 머리글이 다르다: '+heads.join(','));
     // 표 아래 설명 문구는 없앴다(표만 보여 준다).
     check(!pop.querySelector('.mv-stats-note'),'하단 안내 요소가 남아 있다');
     check(!pop.textContent.includes('지연은 플레이어가'),'하단 안내 문구가 남아 있다');
     // 고정된 토글과 표만 두고, 폴링으로 조작 요소를 갈아 끼우지 않는다.
     check(pop.children.length===2&&pop.firstElementChild.tagName==='LABEL'&&
       pop.lastElementChild.tagName==='TABLE',
       '패널 구조가 다르다: '+
       [...pop.children].map(e=>e.tagName).join(','));
     // 화질 진단용으로 잠깐 뒀던 열은 남지 않아야 한다.
     check(!pop.textContent.includes('≤480p'),'정책 열이 남아 있다');
     check(!pop.querySelector('.mv-stats-broken'),'정책 깨짐 표시가 남아 있다');
     // 종료·오류 줄의 colspan 도 열 수에 맞아야 한다(채널 뒤 데이터 열 6개).
     // 대기 중 줄은 지연·버퍼 두 칸(colspan 2)과 해상도·FPS·비트레이트 세 칸(colspan 3)이다.
     const state=pop.querySelector('.mv-stats-state[colspan="6"],.mv-stats-state[colspan="5"]');
     if(state)check(state.getAttribute('colspan')==='6',
       'colspan 이 열 수와 안 맞는다: '+state.getAttribute('colspan'));
     // 실제 화질은 해상도 열로 확인할 수 있어야 한다.
     check(pop.textContent.includes('1920×1080')||pop.textContent.includes('854×480'),
       '해상도가 표에 없다');`,
  );

  await test(
    "이상한 통계 값은 걸러서 화면에 넣지 않는다",
    `const cell=document.querySelector('.mv-cell');
     const id=cell.dataset.channelId;
     const e=new MessageEvent('message',{origin:'https://chzzk.naver.com',
       data:{source:'cheese-platter-multiview',type:'MULTIVIEW_STATS',channelId:id,
             stats:{latencySec:'<img src=x onerror=alert(1)>',width:{},height:[],
                    fps:'abc',bitrateKbps:'1,500 kbps'}}});
     Object.defineProperty(e,'source',{value:cell.querySelector('iframe').contentWindow});
     window.dispatchEvent(e);
     await wait(1200);
     const pop=document.getElementById('mvStatsPop');
     check(!pop.querySelector('img'),'문자열이 태그로 들어갔다');
     check(!pop.textContent.includes('onerror'),'문자열이 그대로 새어 나왔다');
     // 숫자가 아닌 값은 '-' 로 떨어져야 한다(추정하지 않는다).
     check(!pop.textContent.includes('abc'),'숫자가 아닌 FPS 가 그대로 나왔다');
     check(!pop.textContent.includes('1,500'),'숫자가 아닌 비트레이트가 나왔다');
     document.getElementById('mvStatsBtn').click();
     await wait(100);`,
  );

  await test(
    "통계 폴링 중에 탭 복귀해도 요청이 겹치지 않는다",
    `// 패널을 연 상태(0.75초 폴링)에서 복귀하면 진단 probe 를 따로 만들지 않아야 한다.
     window.statsAsks=0;
     for(const f of document.querySelectorAll('.mv-cell iframe')){
       f.contentWindow.postMessage=(m)=>{
         if(m&&m.type==='REQUEST_MULTIVIEW_STATS')window.statsAsks++;
       };
     }
     document.getElementById('mvStatsBtn').click();
     await wait(2500);
     const frames=document.querySelectorAll('.mv-cell iframe').length;
     const base=window.statsAsks;
     document.dispatchEvent(new Event('visibilitychange'));
     await wait(2500);
     const added=window.statsAsks-base;
     // 2.5초 동안 폴링만 돌면 대략 3~4회다. probe 까지 겹치면 그보다 훨씬 많아진다.
     check(added<=frames*5,
       '복귀 때 요청이 겹쳤다(프레임당 '+(added/frames).toFixed(1)+'회)');
     document.getElementById('mvStatsBtn').click();
     await wait(100);`,
  );

  await test(
    "볼륨 아이콘은 실제 출력 크기에 따라 세 가지로 바뀐다",
    `document.getElementById('mvVolumeBtn').click();
     await wait(150);
     const pop=document.getElementById('mvVolumePop');
     check(!pop.hidden,'볼륨 팝오버가 열리지 않았다');
     // emoji 를 쓰지 않는다(SVG 로 통일).
     check(!/🔇|🔊/.test(pop.textContent),'emoji 가 남아 있다');
     check(pop.querySelector('.mv-vol-icon'),'볼륨 아이콘 SVG 가 없다');
     const kindOf=(btn)=>{
       const svg=btn.querySelector('.mv-vol-icon');
       const lines=svg.querySelectorAll('line').length;
       const paths=svg.querySelectorAll('path').length;
       if(lines===2)return 'x';        // volume-x 는 X 표시가 선 2개
       return paths>=3?'high':'low';   // volume-2 는 호가 2개
     };
     const mainId=document.querySelector('.mv-cell.is-main').dataset.channelId;
     // 앞 테스트가 메인과 소리 포커스를 바꿔 뒀을 수 있다. 현재 메인을 기준으로 맞춘다.
     {const focus=pop.querySelector('#mvVolFocus');
      if(!focus.checked){focus.checked=true;
        focus.dispatchEvent(new Event('change',{bubbles:true}));await wait(100);}}
     {const m=pop.querySelector('[data-mv-vol-master]');
      m.value='100';m.dispatchEvent(new Event('input',{bubbles:true}));
      await wait(100);
      document.getElementById('mvVolumeBtn').click();
      document.getElementById('mvVolumeBtn').click();
      await wait(150);}
     const pop0=document.getElementById('mvVolumePop');
     const mainBtn=pop0.querySelector('[data-mv-vol-mute="'+mainId+'"]');
     check(mainBtn,'메인 음소거 버튼이 없다');
     // 메인 100% → volume-2
     check(kindOf(mainBtn)==='high','메인이 volume-2 가 아니다: '+kindOf(mainBtn));
     // 음소거된 채널은 크기와 상관없이 volume-x 여야 한다. '메인만 듣기' 를 켜서
     // 보조를 확실히 음소거 상태로 만든 뒤 확인한다.
     {const f=document.getElementById('mvVolFocus');
      if(!f.checked){f.checked=true;f.dispatchEvent(new Event('change',{bubbles:true}));
        await wait(150);}}
     const popA=document.getElementById('mvVolumePop');
     const auxBtn=[...popA.querySelectorAll('[data-mv-vol-mute]')]
       .find(b=>b.dataset.mvVolMute!==mainId);
     if(auxBtn)check(kindOf(auxBtn)==='x',
       '음소거된 보조가 volume-x 가 아니다: '+kindOf(auxBtn));
     // 전체 볼륨을 30% 로 내리면 메인은 volume-1 이 된다(실제 출력 기준).
     const master=document.getElementById('mvVolumePop')
       .querySelector('[data-mv-vol-master]');
     master.value='30';
     master.dispatchEvent(new Event('input',{bubbles:true}));
     await wait(100);
     document.getElementById('mvVolumeBtn').click();
     document.getElementById('mvVolumeBtn').click();
     await wait(150);
     const pop2=document.getElementById('mvVolumePop');
     const mainBtn2=pop2.querySelector('[data-mv-vol-mute="'+mainId+'"]');
     check(kindOf(mainBtn2)==='low',
       '전체 30% 인데 volume-1 이 아니다: '+kindOf(mainBtn2));
     // 0% 면 volume-x.
     const master2=pop2.querySelector('[data-mv-vol-master]');
     master2.value='0';
     master2.dispatchEvent(new Event('input',{bubbles:true}));
     await wait(100);
     document.getElementById('mvVolumeBtn').click();
     document.getElementById('mvVolumeBtn').click();
     await wait(150);
     const pop3=document.getElementById('mvVolumePop');
     check(kindOf(pop3.querySelector('[data-mv-vol-mute="'+mainId+'"]'))==='x',
       '전체 0% 인데 volume-x 가 아니다');
     // 되돌려 둔다(뒤 테스트에 영향 없게).
     const m3=pop3.querySelector('[data-mv-vol-master]');
     m3.value='100';
     m3.dispatchEvent(new Event('input',{bubbles:true}));
     await wait(100);`,
  );

  await test(
    "긴 닉네임이어도 메인 배지는 잘리지 않는다",
    `const pop=document.getElementById('mvVolumePop');
     const mainId=document.querySelector('.mv-cell.is-main').dataset.channelId;
     // 아주 긴 이름으로 바꿔 다시 그린다.
     const long='A'.repeat(60);
     const row=pop.querySelector('[data-mv-vol-mute="'+mainId+'"]')
       .closest('.mv-vol-row');
     const text=row.querySelector('.mv-vol-name-text');
     check(text,'이름 텍스트 요소가 없다');
     text.textContent=long;
     await wait(50);
     const badge=row.querySelector('.mv-main-badge');
     check(badge,'메인 배지가 없다');
     // 배지가 실제로 보이고 폭이 남아 있어야 한다.
     const br=badge.getBoundingClientRect();
     check(br.width>0&&br.height>0,'메인 배지가 보이지 않는다');
     // 자르는 것은 이름 텍스트 쪽이어야 한다.
     const style=getComputedStyle(text);
     check(style.overflow==='hidden','이름 텍스트가 잘리도록 돼 있지 않다');
     const nameStyle=getComputedStyle(row.querySelector('.mv-vol-name'));
     check(nameStyle.overflow!=='hidden',
       '이름 묶음에 overflow:hidden 이 있어 배지까지 잘린다');
     // 배지가 행 밖으로 밀려나지 않아야 한다.
     const rr=row.getBoundingClientRect();
     check(br.right<=rr.right+1,
       '메인 배지가 행 밖으로 밀렸다: '+br.right+' > '+rr.right);`,
  );

  await test(
    "메인만 듣기를 꺼도 보조가 저절로 켜지지 않는다",
    `const pop=document.getElementById('mvVolumePop');
     check(pop.textContent.includes('메인만 듣기'),'문구가 바뀌지 않았다');
     check(!pop.textContent.includes('메인 채널만 소리'),'옛 문구가 남아 있다');
     check(pop.querySelector('.mv-vol-focus-note'),'설명 문구가 없다');
     const mainId=document.querySelector('.mv-cell.is-main').dataset.channelId;
     for(const f of document.querySelectorAll('.mv-cell iframe')){
       f.contentWindow.postMessage=(m)=>window.sentMsgs.push(m);
     }
     // ⚠ '껐을 때 모두 켜지지 않는다' 를 제대로 보려면 보조가 저마다 음소거 상태
     //    여야 한다. 앞 테스트가 만든 믹스를 지우고 다시 음소거로 맞춘다.
     //    켜져 있는 동안에는 보조 버튼이 잠겨 있으므로 먼저 끄고 정리한다.
     {const f=document.getElementById('mvVolFocus');
      if(f.checked){f.checked=false;
        f.dispatchEvent(new Event('change',{bubbles:true}));await wait(150);}}
     const popF=document.getElementById('mvVolumePop');
     for(const btn of popF.querySelectorAll('[data-mv-vol-mute]')){
       if(btn.dataset.mvVolMute===mainId)continue;
       if(btn.getAttribute('aria-pressed')==='false'&&!btn.disabled)btn.click();
     }
     await wait(150);
     {const f=document.getElementById('mvVolFocus');
      f.checked=true;f.dispatchEvent(new Event('change',{bubbles:true}));
      await wait(150);}
     window.sentMsgs=[];
     const focus2=document.getElementById('mvVolFocus');
     focus2.checked=false;
     focus2.dispatchEvent(new Event('change',{bubbles:true}));
     await wait(150);
     // 끈 직후 보조가 전부 소리를 내면 6채널이 한꺼번에 울린다. 그러면 안 된다.
     const aux=window.sentMsgs.filter(m=>m.type==='SET_MULTIVIEW_STATE'
       &&m.channelId!==mainId);
     check(aux.length>0,'보조에 지시가 나가지 않았다');
     check(aux.every(m=>m.muted===true),
       '메인만 듣기를 껐더니 보조가 저절로 켜졌다: '
       +JSON.stringify(aux.map(m=>m.muted)));
     // 다시 켜 둔다.
     {const f=document.getElementById('mvVolFocus');
      f.checked=true;f.dispatchEvent(new Event('change',{bubbles:true}));
      await wait(100);}
     document.getElementById('mvVolumeBtn').click();
     await wait(100);`,
  );

  await test(
    "슬라이더를 끄는 동안 아이콘이 바로 따라오고 드래그가 끊기지 않는다",
    `const pop=document.getElementById('mvVolumePop');
     if(pop.hidden){document.getElementById('mvVolumeBtn').click();await wait(150);}
     const p=document.getElementById('mvVolumePop');
     const mainId=document.querySelector('.mv-cell.is-main').dataset.channelId;
     const kindOf=(cid)=>{
       const svg=p.querySelector('[data-mv-vol-mute="'+cid+'"] .mv-vol-icon');
       if(!svg)return '?';
       if(svg.querySelectorAll('line').length===2)return 'x';
       return svg.querySelectorAll('path').length>=3?'high':'low';
     };
     // 메인만 듣기를 꺼서 채널 슬라이더를 쓸 수 있게 한다.
     {const f=document.getElementById('mvVolFocus');
      if(f.checked){f.checked=false;
        f.dispatchEvent(new Event('change',{bubbles:true}));await wait(150);}}
     const p2=document.getElementById('mvVolumePop');
     const master=p2.querySelector('[data-mv-vol-master]');
     master.value='100';master.dispatchEvent(new Event('input',{bubbles:true}));
     await wait(80);
     const range=p2.querySelector('[data-mv-vol-channel="'+mainId+'"]');
     check(range,'메인 채널 슬라이더가 없다');
     // 끄는 동안 같은 요소가 유지돼야 한다(교체되면 드래그가 끊긴다).
     const before=range;
     const steps=[['100','high'],['51','high'],['50','low'],['10','low'],
                  ['1','low'],['0','x']];
     for(const [v,want] of steps){
       range.value=v;
       range.dispatchEvent(new Event('input',{bubbles:true}));
       await wait(60);
       const got=kindOf(mainId);
       check(got===want,v+'% 에서 '+want+' 여야 하는데 '+got);
       // 퍼센트 글자도 즉시 따라와야 한다.
       const pctText=range.parentElement.querySelector('.mv-vol-pct').textContent;
       check(pctText===v+'%',v+'% 표시가 안 맞는다: '+pctText);
     }
     check(document.body.contains(before)&&before===
       document.getElementById('mvVolumePop')
         .querySelector('[data-mv-vol-channel="'+mainId+'"]'),
       '끄는 동안 슬라이더 요소가 교체됐다(드래그가 끊긴다)');
     range.value='100';range.dispatchEvent(new Event('input',{bubbles:true}));
     await wait(80);`,
  );

  await test(
    "전체 볼륨을 내리면 실제 출력 기준으로 아이콘이 바뀐다",
    `const p=document.getElementById('mvVolumePop');
     const mainId=document.querySelector('.mv-cell.is-main').dataset.channelId;
     const kindOf=(cid)=>{
       const svg=document.getElementById('mvVolumePop')
         .querySelector('[data-mv-vol-mute="'+cid+'"] .mv-vol-icon');
       if(!svg)return '?';
       if(svg.querySelectorAll('line').length===2)return 'x';
       return svg.querySelectorAll('path').length>=3?'high':'low';
     };
     const master=p.querySelector('[data-mv-vol-master]');
     // 채널은 100% 인 상태에서 전체만 움직인다.
     for(const [v,want] of [['100','high'],['50','low'],['1','low'],['0','x']]){
       master.value=v;
       master.dispatchEvent(new Event('input',{bubbles:true}));
       await wait(60);
       const got=kindOf(mainId);
       check(got===want,'전체 '+v+'% 에서 '+want+' 여야 하는데 '+got);
     }
     master.value='100';master.dispatchEvent(new Event('input',{bubbles:true}));
     await wait(80);
     // 다시 메인만 듣기를 켜 둔다.
     {const f=document.getElementById('mvVolFocus');
      if(!f.checked){f.checked=true;
        f.dispatchEvent(new Event('change',{bubbles:true}));await wait(150);}}`,
  );

  await test(
    "화질 전환 중의 지연 0 은 '전환 중' 으로 보여 준다",
    `// ⚠ 앞 테스트들을 거치며 칸이 종료·오류 상태가 됐을 수 있다. 그러면 통계
     //   줄이 아예 안 그려져 검사가 헛돈다. 먼저 모두 준비 상태로 되돌린다.
     for(const cell of document.querySelectorAll('.mv-cell')){
       if(cell.dataset.status==='ready')continue;
       // 종료 칸에는 '다시 불러오기' 가 없다(끝난 방송이라 뜻이 없다). 그때는
       // 교체 대신 프레임 상태만 되돌려 통계 줄이 그려지게 한다.
       cell.querySelector('[data-mv-retry]')?.click();
       await wait(80);
       if(cell.dataset.status==='ended'){
         // 종료 → 로딩으로 되돌리는 공개 경로가 없으므로 교체로 새 칸을 만든다.
         cell.querySelector('[data-mv-replace]')?.click();
         await wait(400);
         const card=document.querySelector(
           '#mvQuickAdd [data-mv-quick-add]:not([disabled])');
         if(card){card.click();await wait(300);}
         document.getElementById('mvQuickClose')?.click();
         await wait(100);
         continue;
       }
       const e=new MessageEvent('message',{origin:'https://chzzk.naver.com',
         data:{source:'cheese-platter-multiview',type:'FRAME_READY',
               channelId:cell.dataset.channelId}});
       Object.defineProperty(e,'source',{value:cell.querySelector('iframe').contentWindow});
       window.dispatchEvent(e);
       await wait(80);
     }
     // 교체로 새로 생긴 칸에도 준비 신호를 보낸다.
     for(const cell of document.querySelectorAll('.mv-cell')){
       if(cell.dataset.status==='ready')continue;
       const e=new MessageEvent('message',{origin:'https://chzzk.naver.com',
         data:{source:'cheese-platter-multiview',type:'FRAME_READY',
               channelId:cell.dataset.channelId}});
       Object.defineProperty(e,'source',{value:cell.querySelector('iframe').contentWindow});
       window.dispatchEvent(e);
       await wait(80);
     }
     const notReady=[...document.querySelectorAll('.mv-cell')]
       .filter(c=>c.dataset.status!=='ready').length;
     check(notReady===0,'준비 상태로 되돌리지 못한 칸이 '+notReady+'개');
     // 통계 패널을 연다.
     if(document.getElementById('mvStatsPop').hidden){
       document.getElementById('mvStatsBtn').click();await wait(150);}
     const cells=[...document.querySelectorAll('.mv-cell')];
     const mainId=document.querySelector('.mv-cell.is-main').dataset.channelId;
     const other=cells.find(c=>c.dataset.channelId!==mainId);
     check(other,'보조 칸이 없다');
     const otherId=other.dataset.channelId;
     const send=(cid,lat)=>{
       const cell=cells.find(c=>c.dataset.channelId===cid);
       const e=new MessageEvent('message',{origin:'https://chzzk.naver.com',
         data:{source:'cheese-platter-multiview',type:'MULTIVIEW_STATS',channelId:cid,
               stats:{latencySec:lat,width:1920,height:1080,fps:60,bitrateKbps:8000}}});
       Object.defineProperty(e,'source',{value:cell.querySelector('iframe').contentWindow});
       window.dispatchEvent(e);
     };
     // 화질이 바뀌지 않은 칸은 0 이 와도 그대로 보여 준다(전역 무효 처리 금지).
     send(mainId,0);
     await wait(1200);
     let text=document.getElementById('mvStatsPop').textContent;
     check(text.includes('0.0초'),
       '전환 중이 아닌 칸의 0 을 숨겼다: '+text.slice(0,160));
     // 메인을 바꿔도 화질은 바꾸지 않는다(치지직 화질 선택 유지) → 전환으로 보지 않는다.
     other.querySelector('[data-mv-promote]')?.click();
     await wait(200);
     check(document.querySelector('.mv-cell.is-main').dataset.channelId===otherId,
       '메인이 바뀌지 않았다');
     send(mainId,0);
     await wait(1200);
     text=document.getElementById('mvStatsPop').textContent;
     check(!text.includes('전환 중'),'화질을 바꾸지 않았는데 전환 중으로 표시했다: '+text.slice(0,200));
     // 화질 패널에서 직접 화질을 바꾸면 그 칸은 전환 중이다.
     const frameMessage=(cid,data)=>{
       const cell=cells.find(c=>c.dataset.channelId===cid);
       const e=new MessageEvent('message',{origin:'https://chzzk.naver.com',
         data:{source:'cheese-platter-multiview',channelId:cid,...data}});
       Object.defineProperty(e,'source',{value:cell.querySelector('iframe').contentWindow});
       window.dispatchEvent(e);
     };
     window.sentMessages.length=0;
     document.getElementById('mvQualityBtn').click();
     await wait(150);
     const request=window.sentMessages.find(m=>m.channelId===otherId&&
       m.data?.type==='REQUEST_MULTIVIEW_QUALITY');
     check(request,'화질 패널이 칸에 화질 목록을 묻지 않았다');
     frameMessage(otherId,{type:'FRAME_QUALITY_STATE',requestId:request.data.requestId,
       state:{ready:true,selected:'1080',output:'1920×1080',choices:[
         {value:'1080',label:'1080p',selected:true},{value:'480',label:'480p',selected:false}]}});
     await wait(100);
     document.querySelector('[data-mv-quality-channel="'+otherId+'"][data-mv-quality-value="480"]')?.click();
     await wait(100);
     const command=window.sentMessages.find(m=>m.channelId===otherId&&
       m.data?.type==='SET_MULTIVIEW_QUALITY');
     check(command&&command.data.quality==='480','화질 변경 지시가 나가지 않았다');
     frameMessage(otherId,{type:'FRAME_QUALITY_COMMAND_RESULT',commandId:command.data.commandId,
       quality:'480',applied:true});
     document.getElementById('mvQualityBtn').click();
     await wait(100);
     // 화질 패널을 열면 통계 패널이 닫힌다. 다시 연다.
     if(document.getElementById('mvStatsPop').hidden){
       document.getElementById('mvStatsBtn').click();
       await wait(100);
     }
     // 전환 직후 플레이어가 잠깐 0 을 돌려주는 상황.
     send(otherId,0);
     await wait(1200);
     text=document.getElementById('mvStatsPop').textContent;
     check(text.includes('전환 중'),'전환 중 표시가 없다: '+text.slice(0,200));
     // 정상값이 오면 즉시 숫자로 돌아간다.
     send(mainId,4.1);
     send(otherId,2.3);
     await wait(1200);
     text=document.getElementById('mvStatsPop').textContent;
     check(text.includes('4.1초')&&text.includes('2.3초'),
       '정상값이 왔는데 숫자로 안 바뀐다: '+text.slice(0,200));
     check(!text.includes('전환 중'),'정상값이 왔는데 전환 중이 남아 있다');
     document.getElementById('mvStatsBtn').click();
     await wait(100);`,
  );

  await test(
    "고르기 화면 열기는 보던 방송을 내리지 않는다",
    `const videoSrcs=()=>window.frameSrcs.filter(s=>s.includes('cheeseMulti=1'));
     const before=videoSrcs().length;
     const cellsBefore=document.querySelectorAll('.mv-cell').length;
     if(document.getElementById('mvQuick').hidden){
       document.getElementById('mvBack').click();await wait(200);}
     // ① 열린 고르기 탭이 없으면 새 탭으로 연다.
     window.fakeTabs=[];window.openedTabs=[];window.tabUpdates=[];
     document.getElementById('mvQuickAll').click();
     await wait(600);
     check(window.openedTabs.length===1,
       '새 탭을 열지 않았다(열린 수 '+window.openedTabs.length+')');
     check(window.openedTabs[0].includes('multiview.html'),
       '연 주소가 고르기 화면이 아니다: '+window.openedTabs[0]);
     check(window.tabUpdates.length===0,'없는 탭을 갱신하려 했다');
     // ⚠ 핵심: 이 탭은 그대로 있어야 한다(칸이 내려가면 다시 불러와야 한다).
     // ⚠ 이 탭을 고르기 화면으로 바꿔 버리면 CDP 가 'target navigated' 로 끊겨
     //   스위트 자체가 실패한다(실측). 그래서 이동 여부는 그쪽이 잡아 주고,
     //   여기서는 프레임이 살아 있는지를 본다 — 채팅 칸까지 그대로여야 한다.
     const blanked=[...document.querySelectorAll('iframe')]
       .filter(f=>f.getAttribute('data-test-src')==='about:blank').length;
     check(blanked===0,'이 탭을 떠나며 프레임을 내렸다(내린 수 '+blanked+')');
     check(videoSrcs().length===before,'프레임이 다시 걸렸다');
     check(document.querySelectorAll('.mv-cell').length===cellsBefore,
       '칸 수가 바뀌었다');
     check([...document.querySelectorAll('.mv-cell iframe')]
       .every(f=>f.getAttribute('data-test-src')!=='about:blank'),
       '칸의 프레임을 내려 버렸다');`,
  );

  await test(
    "이미 열린 고르기 탭이 있으면 그 탭으로 보낸다",
    `window.openedTabs=[];window.tabUpdates=[];window.windowUpdates=[];
     // 이미 열려 있는 고르기 탭을 하나 둔다.
     window.fakeTabs=[{id:77,windowId:5,
       url:'chrome-extension://test/multiview.html?setup=old'}];
     document.getElementById('mvQuickAll').click();
     await wait(300);
     check(window.openedTabs.length===0,
       '이미 열려 있는데 새 탭을 또 열었다');
     check(window.tabUpdates.length===1,'그 탭으로 보내지 않았다');
     check(window.tabUpdates[0].id===77,'다른 탭을 건드렸다');
     check(window.tabUpdates[0].active===true,'그 탭을 앞으로 가져오지 않았다');
     check(window.tabUpdates[0].url.includes('multiview.html'),
       '보낸 주소가 고르기 화면이 아니다');
     // 그 탭이 다른 창에 있으면 창도 앞으로 가져온다.
     check(window.windowUpdates.some(w=>w.id===5&&w.focused===true),
       '그 탭이 있는 창을 앞으로 가져오지 않았다');
     // 찾을 때 우리 확장의 고르기 화면만 본다.
     check(window.tabQueries.some(u=>u.includes('multiview.html')),
       '고르기 화면 주소로 찾지 않았다');`,
  );

  await command("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 720,
    deviceScaleFactor: 1,
    mobile: true,
  });
  await test(
    "좁은 화면에서도 싱크 패널이 화면 안에 들어온다",
    `document.getElementById('mvSyncBtn').click();
     const panel=document.getElementById('mvSyncPop');
     const rect=panel.getBoundingClientRect();
     check(!panel.hidden,'싱크 패널이 열리지 않았다');
     check(rect.left>=0&&rect.right<=innerWidth+1,
       '싱크 패널이 좌우로 벗어났다: '+JSON.stringify(rect.toJSON()));
     check(rect.top>=0&&rect.bottom<=innerHeight+1,
       '싱크 패널이 위아래로 벗어났다: '+JSON.stringify(rect.toJSON()));
     document.body.click();`,
  );

  await test(
    "채널 교체와 제거는 보류 중인 싱크 명령을 버린다",
    `const post=(cell,type,extra={})=>{
       const e=new MessageEvent('message',{origin:'https://chzzk.naver.com',
         data:{source:'cheese-platter-multiview',type,
           channelId:cell.dataset.channelId,...extra}});
       Object.defineProperty(e,'source',{value:cell.querySelector('iframe').contentWindow});
       window.dispatchEvent(e);
     };
     const raw=(delay,generation)=>({currentTime:100,playbackRate:1,paused:false,
       readyState:4,syncRateOwned:false,userRateOverride:false,
       nativeDelaySec:delay,bufferAheadSec:2,edgeLagSec:0,
       seekableStart:80,seekableEnd:100+delay,generation});
     const [other,target]=[...document.querySelectorAll('.mv-cell')];
     post(other,'FRAME_READY');post(target,'FRAME_READY');
     post(other,'FRAME_SYNC_STATS',{stats:raw(5,10)});
     post(target,'FRAME_SYNC_STATS',{stats:raw(3,10)});
     document.getElementById('mvSyncBtn').click();
     let panel=document.getElementById('mvSyncPop');
     panel.querySelector('#mvSyncManual').click();
     panel.querySelector('[data-mv-sync-ref="'+other.dataset.channelId+'"]').click();
     panel.querySelector('[data-mv-sync-offset="'+target.dataset.channelId+'"][data-step="0.5"]').click();
     const pending=[...window.sentMessages].reverse().find(m=>
       m.data?.type==='APPLY_SYNC_NUDGE'&&m.data.channelId===target.dataset.channelId);
     check(pending,'교체 전 보류 명령이 없다');
     document.getElementById('mvBack').click();
     await wait(500);
     const quick=document.getElementById('mvQuick');
     quick.querySelector('[data-mv-quick-replace="'+target.dataset.channelId+'"]').click();
     const replacement=quick.querySelector('[data-mv-quick-add]:not([disabled])');
     check(replacement,'교체 후보가 없다');
     replacement.click();
     post(target,'FRAME_SYNC_COMMAND_RESULT',{commandId:pending.data.commandId,
       command:'nudge',applied:true,reason:null,actualCurrentTime:99.5,
       actualPlaybackRate:1,generation:10});
     check(!document.querySelector('.mv-cell[data-channel-id="'+target.dataset.channelId+'"]'),
       '교체 전 채널이 남았다');
     const extra=quick.querySelector('[data-mv-quick-add]:not([disabled])');
     check(extra,'추가 후보가 없다');
     extra.click();
     await wait(100);
     const third=document.querySelector('.mv-cell[data-channel-id="'+extra.dataset.mvQuickAdd+'"]');
     check(third&&document.querySelectorAll('.mv-cell').length===3,'세 번째 채널이 추가되지 않았다');
     post(third,'FRAME_READY');
     post(other,'FRAME_SYNC_STATS',{stats:raw(5,10)});
     post(third,'FRAME_SYNC_STATS',{stats:raw(3,1)});
     if(!quick.hidden)document.body.click();
     document.getElementById('mvSyncBtn').click();
     panel=document.getElementById('mvSyncPop');
     panel.querySelector('[data-mv-sync-offset="'+third.dataset.channelId+'"][data-step="0.5"]').click();
     const dropPending=[...window.sentMessages].reverse().find(m=>
       m.data?.type==='APPLY_SYNC_NUDGE'&&m.data.channelId===third.dataset.channelId);
     check(dropPending,'제거 전 보류 명령이 없다');
     document.getElementById('mvBack').click();
     quick.querySelector('[data-mv-quick-drop="'+third.dataset.channelId+'"]').click();
     post(third,'FRAME_SYNC_COMMAND_RESULT',{commandId:dropPending.data.commandId,
       command:'nudge',applied:true,reason:null,actualCurrentTime:99.5,
       actualPlaybackRate:1,generation:1});
     check(!document.querySelector('.mv-cell[data-channel-id="'+third.dataset.channelId+'"]')&&
       document.querySelectorAll('.mv-cell').length===2,
       '제거된 채널의 보류 명령이 정리되지 않았다');
     document.body.click();`,
  );

  await command("Emulation.setDeviceMetricsOverride", {
    width: 1280,
    height: 800,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await test(
    "싱크 진단은 세션 메모리에서 기록·요약·내보내기·초기화된다",
    `document.getElementById('mvSyncBtn').click();
     check(document.querySelector('.mv-sync-diagnostics').hidden,
       '진단 UI가 기본으로 표시된다');
     document.body.click();
     await chrome.storage.local.set({cheeseMultiviewSyncDiagnosticsUi:true});
     const realNow=Date.now;
     let clock=realNow()+180000;
     Date.now=()=>clock;
     const post=(cell,type,extra={})=>{
       const e=new MessageEvent('message',{origin:'https://chzzk.naver.com',
         data:{source:'cheese-platter-multiview',type,
           channelId:cell.dataset.channelId,...extra}});
       Object.defineProperty(e,'source',{value:cell.querySelector('iframe').contentWindow});
       window.dispatchEvent(e);
     };
     const raw=(delay,generation,edge=0,rate=1,owned=false,user=false)=>({
       currentTime:100,playbackRate:rate,paused:false,readyState:4,
       syncRateOwned:owned,userRateOverride:user,nativeDelaySec:delay,
       bufferAheadSec:2,edgeLagSec:edge,seekableStart:80,
       seekableEnd:100+delay,generation});
     const samples=(cells,generation,edge=0)=>cells.forEach((cell,index)=>
       post(cell,'FRAME_SYNC_STATS',{stats:raw(5-index,generation,edge)}));
     let cells=[...document.querySelectorAll('.mv-cell')];
     cells.forEach(cell=>post(cell,'FRAME_READY'));
     document.getElementById('mvSyncBtn').click();
     let panel=document.getElementById('mvSyncPop');
     check(!panel.querySelector('#mvSyncDiagnosticsStart').disabled&&
       panel.querySelector('#mvSyncDiagnosticsPause').disabled&&
       panel.querySelector('#mvSyncDiagnosticsStop').disabled,
       '진단이 기본으로 켜져 있거나 시작 버튼을 누를 수 없다');
     samples(cells,50);
     check(panel.querySelector('#mvSyncDiagnosticsCopy').disabled,
       '진단 OFF인데 stats가 기록됐다');

     panel.querySelector('#mvSyncDiagnosticsStart').click();
     await wait(20);
     window.sentMessages.length=0;
     document.getElementById('mvSyncBtn').click();
     await wait(1100);
     check(window.sentMessages.some(message=>message.data?.type==='REQUEST_FRAME_SYNC_STATS'),
       '진단 중 패널을 닫으면 통계 폴링이 멈춘다');
     document.getElementById('mvSyncBtn').click();
     panel=document.getElementById('mvSyncPop');

     // congestion 검증을 위해 세 번째 채널을 추가한다.
     document.getElementById('mvBack').click();
     await wait(400);
     const quick=document.getElementById('mvQuick');
     const add=quick.querySelector('[data-mv-quick-add]:not([disabled])');
     check(add,'진단용 세 번째 채널 후보가 없다');
     const addedId=add.dataset.mvQuickAdd;
     add.click();
     await wait(100);
     const added=document.querySelector('.mv-cell[data-channel-id="'+addedId+'"]');
     check(added,'진단용 세 번째 채널이 추가되지 않았다');
     post(added,'FRAME_READY');
     if(!quick.hidden)document.body.click();
     document.getElementById('mvSyncBtn').click();
     cells=[...document.querySelectorAll('.mv-cell')];
     samples(cells,51);
     clock+=4100;
     samples(cells,51);
     await wait(1100);
     panel=document.getElementById('mvSyncPop');
     check(panel.querySelector('.mv-sync-diagnostics-status').textContent.includes('기록 중'),
       '진단 기록 상태가 표시되지 않는다');
     check(!panel.querySelector('#mvSyncDiagnosticsCopy').disabled,
       '기록이 있는데 진단 동작이 비활성화됐다');

     // 수동 기준 변경으로 command/result를 만들고 다음 명령은 timeout시킨다.
     window.sentMessages.length=0;
     panel.querySelector('#mvSyncManual').click();
     const reference=panel.querySelector('[data-mv-sync-ref]:not([disabled]):not([aria-disabled="true"])');
     check(reference,'바꿀 수 있는 싱크 기준이 없다');
     reference.click();
     let commands=window.sentMessages.filter(message=>
       message.data?.type==='APPLY_SYNC_SEEK');
     check(commands.length>0,'ACK할 seek 명령이 없다');
     for(const command of commands){
       const cell=cells.find(item=>item.dataset.channelId===command.data.channelId);
       post(cell,'FRAME_SYNC_COMMAND_RESULT',{commandId:command.data.commandId,
         command:'seek',applied:true,reason:null,generation:51,
         actualCurrentTime:100,actualPlaybackRate:1});
     }
     clock+=300;
     window.sentMessages.length=0;
     panel=document.getElementById('mvSyncPop');
     const timeoutReference=panel.querySelector('[data-mv-sync-ref]:not([disabled]):not([aria-disabled="true"])');
     check(timeoutReference,'timeout 명령을 만들 다음 기준이 없다');
     timeoutReference.click();
     check(window.sentMessages.some(message=>message.data?.type==='APPLY_SYNC_SEEK'),
       'timeout시킬 seek 명령이 없다');
     await wait(2200);

     // 세 채널의 edge lag가 임계값을 넘는 상태를 유지했다가 해제한다.
     clock+=1000;samples(cells,51,3);await wait(1100);
     clock+=4100;samples(cells,51,3);await wait(1100);
     clock+=1000;samples(cells,51,3);await wait(1100);
     samples(cells,51,0);await wait(1100);
     clock+=5100;samples(cells,51,0);await wait(1100);

     // 탭 복귀와 새 generation의 settling 기록을 만든다.
     const hiddenDescriptor=Object.getOwnPropertyDescriptor(document,'hidden');
     let hidden=true;
     Object.defineProperty(document,'hidden',{configurable:true,get:()=>hidden});
     document.dispatchEvent(new Event('visibilitychange'));
     hidden=false;clock+=100;
     document.dispatchEvent(new Event('visibilitychange'));
     samples(cells,52);
     if(hiddenDescriptor)Object.defineProperty(document,'hidden',hiddenDescriptor);
     else delete document.hidden;
     await wait(100);

     // 저장된 Blob을 읽어 schema와 이벤트를 확인한다.
     const realCreate=URL.createObjectURL;
     const realRevoke=URL.revokeObjectURL;
     const realAnchorClick=HTMLAnchorElement.prototype.click;
     window.__diagBlobs=[];window.__diagDownload='';
     URL.createObjectURL=(blob)=>{window.__diagBlobs.push(blob);return 'blob:diagnostics';};
     URL.revokeObjectURL=()=>{};
     HTMLAnchorElement.prototype.click=function(){window.__diagDownload=this.download;};
     panel=document.getElementById('mvSyncPop');
     panel.querySelector('#mvSyncDiagnosticsExport').click();
     await wait(50);
     const payload=JSON.parse(await window.__diagBlobs.at(-1).text());
     const types=payload.records.map(record=>record.type);
     for(const type of ['sample','command','command-result','command-timeout',
       'reference-change','congestion-change','generation-change','settling-start','visibility']){
       check(types.includes(type),'진단 이벤트가 없다: '+type);
     }
     check(payload.schemaVersion===1,'진단 schemaVersion이 없다');
     check(payload.config.sampleMs===1000&&payload.config.settlingMs===4000&&
       payload.config.seekCooldownMs===30000,'현재 싱크 임계값이 export되지 않았다');
     check(payload.records.every(record=>!('cookie' in record)&&!('chat' in record)&&
       !('url' in record)),'민감하거나 불필요한 필드가 기록됐다');
     check(payload.records.some(record=>record.type==='command-result'&&
       Number.isFinite(record.roundTripMs)),'ACK RTT가 기록되지 않았다');
     check(payload.records.filter(record=>record.type==='congestion-change'&&record.active).length===1,
       'congestion 진입 이벤트가 중복됐다');
     check(payload.records.filter(record=>record.type==='congestion-change'&&!record.active).length===1,
       'congestion 해제 이벤트가 중복되거나 없다');
     check(payload.summary.channels.some(channel=>
       Number.isFinite(channel.absoluteSyncErrorSec?.p90)),
       '싱크 오차 p90 요약이 없다');
     check(/^chzzk-multiview-sync-diagnostics-[0-9]{8}-[0-9]{6}[.]json$/.test(window.__diagDownload),
       '진단 파일명이 올바르지 않다: '+window.__diagDownload);

     const clipboardDescriptor=Object.getOwnPropertyDescriptor(navigator,'clipboard');
     window.__diagCopied='';
     Object.defineProperty(navigator,'clipboard',{configurable:true,
       value:{writeText:async text=>{window.__diagCopied=text;}}});
     panel=document.getElementById('mvSyncPop');
     panel.querySelector('#mvSyncDiagnosticsCopy').click();
     await wait(50);
     check(window.__diagCopied.includes('멀티뷰 싱크 진단')&&
       window.__diagCopied.includes('|오차| 중앙/p90/p95/최대'),
       '진단 요약을 복사하지 못했다');

     // 일시정지한 동안은 기록도 측정 시간도 늘지 않고, 이어서 하면 그 뒤부터 잰다.
     const seconds=text=>{const m=/([0-9]+):([0-9]{2})(?::([0-9]{2}))?/.exec(text||'');
       if(!m)return NaN;return m[3]?(+m[1])*3600+(+m[2])*60+(+m[3]):(+m[1])*60+(+m[2]);};
     const diagStatus=()=>document.getElementById('mvSyncPop')
       .querySelector('.mv-sync-diagnostics-status').textContent;
     panel=document.getElementById('mvSyncPop');
     panel.querySelector('#mvSyncDiagnosticsPause').click();
     await wait(20);
     const pausedStatus=diagStatus();
     check(pausedStatus.includes('일시정지'),'일시정지가 반영되지 않았다: '+pausedStatus);
     panel=document.getElementById('mvSyncPop');
     check(!panel.querySelector('#mvSyncDiagnosticsStart').disabled&&
       panel.querySelector('#mvSyncDiagnosticsPause').disabled&&
       !panel.querySelector('#mvSyncDiagnosticsStop').disabled,
       '일시정지 중 버튼 상태가 맞지 않다');
     window.__diagBlobs=[];
     panel.querySelector('#mvSyncDiagnosticsExport').click();
     await wait(50);
     const beforePause=JSON.parse(await window.__diagBlobs.at(-1).text()).records.length;
     const pausedAt=seconds(pausedStatus);
     clock+=60000;
     samples(cells,52);
     await wait(1100);
     window.__diagBlobs=[];
     document.getElementById('mvSyncPop').querySelector('#mvSyncDiagnosticsExport').click();
     await wait(50);
     check(JSON.parse(await window.__diagBlobs.at(-1).text()).records.length===beforePause,
       '일시정지 중에 record가 추가됐다');
     check(seconds(diagStatus())===pausedAt,'일시정지 중에도 측정 시간이 흘렀다: '+diagStatus());
     document.getElementById('mvSyncPop').querySelector('#mvSyncDiagnosticsStart').click();
     await wait(20);
     const resumedStatus=diagStatus();
     check(resumedStatus.includes('기록 중')&&seconds(resumedStatus)<pausedAt+5,
       '이어서 기록할 때 멈춘 시간이 측정 시간에 들어갔다: '+resumedStatus);

     // 정지 뒤에는 샘플을 보내도 기록 수가 늘지 않고 시간도 멈춘다.
     panel=document.getElementById('mvSyncPop');
     panel.querySelector('#mvSyncDiagnosticsStop').click();
     await wait(20);
     panel=document.getElementById('mvSyncPop');
     const offStatus=panel.querySelector('.mv-sync-diagnostics-status').textContent;
     check(offStatus.includes('정지됨')&&panel.querySelector('#mvSyncDiagnosticsStop').disabled&&
       !panel.querySelector('#mvSyncDiagnosticsStart').disabled,
       '진단 정지가 반영되지 않았다 (상태: '+offStatus+')');
     window.__diagBlobs=[];
     panel.querySelector('#mvSyncDiagnosticsExport').click();
     await wait(50);
     const beforeOff=JSON.parse(await window.__diagBlobs.at(-1).text()).records.length;
     clock+=30000;
     check(seconds(diagStatus())===seconds(offStatus),'정지 뒤에도 측정 시간이 흘렀다');
     samples(cells,52);
     window.__diagBlobs=[];
     panel=document.getElementById('mvSyncPop');
     panel.querySelector('#mvSyncDiagnosticsExport').click();
     await wait(50);
     const afterOff=JSON.parse(await window.__diagBlobs.at(-1).text());
     check(afterOff.records.length===beforeOff,
       '진단 OFF 뒤에도 record가 추가됐다');

     const syncModeBefore=document.getElementById('mvSyncValue').textContent;
     const offsetsBefore=[...panel.querySelectorAll('.mv-sync-controls output')]
       .map(output=>output.textContent).join('|');
     const clearButton=panel.querySelector('#mvSyncDiagnosticsClear');
     check(clearButton&&!clearButton.disabled,'초기화 버튼을 누를 수 없다');
     clearButton.click();
     await wait(50);
     panel=document.getElementById('mvSyncPop');
     const copyDisabled=panel.querySelector('#mvSyncDiagnosticsCopy').disabled;
     const clearedStatus=panel.querySelector('.mv-sync-diagnostics-status').textContent;
     check(copyDisabled&&clearedStatus.includes('기록 안 함'),
       '진단 초기화가 records를 비우지 않았다 (복사 비활성화: '+copyDisabled+
       ', 상태: '+clearedStatus+')');
     check(document.getElementById('mvSyncValue').textContent===syncModeBefore&&
       [...panel.querySelectorAll('.mv-sync-controls output')]
         .map(output=>output.textContent).join('|')===offsetsBefore,
       '진단 초기화가 실제 싱크 상태를 바꿨다');

     // 정지 뒤 시작은 새 기록이다.
     panel.querySelector('#mvSyncDiagnosticsStart').click();
     await wait(20);
     check(diagStatus().includes('기록 중')&&seconds(diagStatus())===0,
       '정지 뒤 시작이 새 기록으로 시작하지 않았다: '+diagStatus());
     document.getElementById('mvSyncPop').querySelector('#mvSyncDiagnosticsStop').click();
     await wait(20);

     URL.createObjectURL=realCreate;URL.revokeObjectURL=realRevoke;
     HTMLAnchorElement.prototype.click=realAnchorClick;
     if(clipboardDescriptor)Object.defineProperty(navigator,'clipboard',clipboardDescriptor);
     else delete navigator.clipboard;
     document.body.click();Date.now=realNow;`,
  );

  await test(
    "싱크 범위를 선택으로 바꾸면 고른 채널만 보정한다",
    `// 4채널로 늘린다(빠른 바꾸기 후보에서 추가).
     document.getElementById('mvBack').click();
     await wait(200);
     // 최소 3채널이면 '선택/제외' 를 나눌 수 있다. 앞선 테스트가 이미 채널을
     // 늘려 뒀을 수 있으므로 모자랄 때만 더한다.
     for(let i=0;i<3&&document.querySelectorAll('.mv-cell').length<4;i++){
       const add=[...document.querySelectorAll('[data-mv-quick-add]')].find(b=>!b.disabled);
       if(!add) break;
       add.click(); await wait(100);
       document.getElementById('mvBack').click(); await wait(150);
     }
     document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
     await wait(80);
     const cells=[...document.querySelectorAll('.mv-cell')];
     check(cells.length>=3,'채널이 3개 미만이다: '+cells.length);

     const realNow=Date.now;
     let clock=realNow()+10000;
     Date.now=()=>clock;
     const post=(cell,type,stats)=>{
       const e=new MessageEvent('message',{origin:'https://chzzk.naver.com',
         data:{source:'cheese-platter-multiview',type,
           channelId:cell.dataset.channelId,...(stats?{stats}:{})}});
       Object.defineProperty(e,'source',{value:cell.querySelector('iframe').contentWindow});
       window.dispatchEvent(e);
     };
     const raw=(delay)=>({currentTime:100,playbackRate:1,paused:false,readyState:4,
       syncRateOwned:false,userRateOverride:false,nativeDelaySec:delay,
       bufferAheadSec:2,edgeLagSec:delay-2,seekableStart:80,
       seekableEnd:100+delay,generation:1});
     const ids=cells.map(c=>c.dataset.channelId);
     const feed=()=>{cells.forEach((c,i)=>post(c,'FRAME_SYNC_STATS',raw(5-i*0.7)));};
     cells.forEach(c=>post(c,'FRAME_READY'));
     feed(); clock+=4100; feed();

     document.getElementById('mvSyncBtn').click();
     const panel=document.getElementById('mvSyncPop');
     check(panel.querySelector('[data-mv-sync-scope="all"]').getAttribute('aria-pressed')==='true',
       '기본 범위가 전체가 아니다');
     check(!panel.querySelector('[data-mv-sync-pick]'),'전체 범위인데 체크박스가 보인다');

     // 선택 모드로 전환하면 전부 선택된 상태로 시작한다.
     panel.querySelector('[data-mv-sync-scope="selected"]').click();
     await wait(60);
     const picks=[...panel.querySelectorAll('[data-mv-sync-pick]')];
     check(picks.length===cells.length,
       '체크박스 수가 채널 수와 다르다: '+picks.length+'/'+cells.length);
     check(picks.every(p=>p.checked),'선택 모드 최초 전환에서 전부 선택이 아니다');
     check(panel.querySelector('.mv-sync-scope-count').textContent
       .includes(cells.length+'/'+cells.length),'범위 표시가 전부 선택이 아니다');

     // C/D 를 뺀다 → A/B 만 그룹
     const pickOf=(id)=>panel.querySelector('[data-mv-sync-pick="'+id+'"]');
     // 앞의 둘만 남기고 나머지를 뺀다.
     for(const id of ids.slice(2)){ pickOf(id)?.click(); await wait(40); }
     const cnt2=panel.querySelector('.mv-sync-scope-count').textContent;
     check(cnt2.indexOf('선택 2/')===0,'범위 표시가 선택 2/N 이 아니다: '+cnt2);
     const rows=[...panel.querySelectorAll('.mv-sync-row')];
     check(rows.slice(2).every(r=>r.classList.contains('is-excluded')),
       '제외 행 표시가 없다');
     check(rows[2].textContent.includes('제외됨'),'제외됨 문구가 없다');
     // 제외 행의 조작은 실제로 비활성이어야 한다(보이기만 흐린 게 아니라).
     check([...rows[2].querySelectorAll('.mv-sync-controls button')].every(b=>b.disabled),
       '제외 행의 조작 버튼이 살아 있다');
     // 측정값은 계속 읽을 수 있어야 한다.
     check(rows[2].textContent.includes('지연'),'제외 행에서 측정값이 사라졌다');

     // 수동 맞추기: 제외 채널에는 어떤 명령도 나가지 않는다.
     feed();
     window.sentMessages.length=0;
     panel.querySelector('#mvSyncManual').click();
     panel.querySelector('#mvSyncAlign').click();
     await wait(600);
     const cmdTo=(id)=>window.sentMessages.filter(m=>
       ['APPLY_SYNC_SEEK','APPLY_SYNC_NUDGE','APPLY_SYNC_RATE'].includes(m.data?.type)&&
       m.data.channelId===id).length;
     for(const id of ids.slice(2)){
       check(cmdTo(id)===0,'제외 채널에 보정 명령이 나갔다: '+id+' → '+cmdTo(id));
     }
     Date.now=realNow;
     // ⚠ 뒤 테스트가 기존(전체) 동작을 전제하므로 범위를 되돌려 둔다.
     document.getElementById('mvSyncBtn').click();
     await wait(40);
     document.getElementById('mvSyncPop')
       .querySelector('[data-mv-sync-scope="all"]')?.click();
     await wait(40);
     document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));`,
  );

  await test(
    "기준 채널을 빼면 그룹 안에서 새 기준을 고른다",
    `const cells=[...document.querySelectorAll('.mv-cell')];
     const realNow=Date.now;
     let clock=realNow()+30000;
     Date.now=()=>clock;
     const post=(cell,type,stats)=>{
       const e=new MessageEvent('message',{origin:'https://chzzk.naver.com',
         data:{source:'cheese-platter-multiview',type,
           channelId:cell.dataset.channelId,...(stats?{stats}:{})}});
       Object.defineProperty(e,'source',{value:cell.querySelector('iframe').contentWindow});
       window.dispatchEvent(e);
     };
     const raw=(delay)=>({currentTime:100,playbackRate:1,paused:false,readyState:4,
       syncRateOwned:false,userRateOverride:false,nativeDelaySec:delay,
       bufferAheadSec:2,edgeLagSec:delay-2,seekableStart:80,
       seekableEnd:100+delay,generation:1});
     cells.forEach(c=>post(c,'FRAME_READY'));
     const feed=()=>cells.forEach((c,i)=>post(c,'FRAME_SYNC_STATS',raw(5-i*0.7)));
     feed(); clock+=4100; feed();

     document.getElementById('mvSyncBtn').click();
     const panel=document.getElementById('mvSyncPop');
     await wait(60);
     panel.querySelector('[data-mv-sync-scope="selected"]').click();
     await wait(80);
     // 앞 테스트가 선택을 비워 뒀을 수 있다. 전부 선택 상태로 맞춘 뒤 시작한다.
     for(const c of cells){
       const box=panel.querySelector('[data-mv-sync-pick="'+c.dataset.channelId+'"]');
       if(box&&!box.checked){ box.click(); await wait(30); }
     }
     feed();
     await wait(80);
     panel.querySelector('#mvSyncManual').click();
     const labelsOf=()=>[...panel.querySelectorAll('.mv-sync-row')]
       .map(r=>r.querySelector('.mv-sync-row-head span')?.textContent);
     const idOfRow=(i)=>[...panel.querySelectorAll('.mv-sync-row')][i]
       ?.querySelector('[data-mv-sync-pick]')?.dataset.mvSyncPick;
     // 기준을 명시적으로 지정한다(자동 모드가 아니면 저절로 정해지지 않는다).
     const refBtn=[...panel.querySelectorAll('[data-mv-sync-ref]')].find(b=>!b.disabled);
     check(refBtn,'기준 지정 버튼이 모두 비활성이다: '+JSON.stringify(labelsOf()));
     refBtn.click();
     await wait(100);
     feed();
     await wait(60);
     // 기준이 반드시 하나 잡혀 있어야 한다(가드로 넘어가지 않는다).
     const refRow0=[...panel.querySelectorAll('.mv-sync-row')]
       .find(r=>r.classList.contains('is-reference'));
     check(refRow0,'기준 채널이 정해지지 않았다: '+JSON.stringify(labelsOf()));
     const oldRefId=refRow0.querySelector('[data-mv-sync-pick]').dataset.mvSyncPick;

     // 기준 채널을 선택에서 뺀다.
     panel.querySelector('[data-mv-sync-pick="'+oldRefId+'"]').click();
     await wait(120);
     feed();
     await wait(80);

     const rows=[...panel.querySelectorAll('.mv-sync-row')];
     const refRow=rows.find(r=>r.classList.contains('is-reference'));
     const refNowId=refRow?.querySelector('[data-mv-sync-pick]')?.dataset.mvSyncPick;
     const dump=rows.map(r=>[r.classList.contains('is-reference'),
       r.querySelector('[data-mv-sync-pick]')?.checked]);
     // 1) 뺀 채널은 더 이상 기준이 아니다.
     check(refNowId!==oldRefId,'뺀 채널이 그대로 기준으로 남아 있다: '+JSON.stringify(dump));
     // 2) 기준이 있다면 반드시 선택된 행이어야 한다.
     if(refRow){
       check(refRow.querySelector('[data-mv-sync-pick]')?.checked===true,
         '범위 밖 채널이 기준으로 남아 있다: '+JSON.stringify(dump));
     }
     Date.now=realNow;
     // ⚠ 뒤 테스트가 기존(전체) 동작을 전제하므로 범위를 되돌려 둔다.
     panel.querySelector('[data-mv-sync-scope="all"]')?.click();
     await wait(40);
     document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));`,
  );

  await test(
    "선택이 2개 미만이면 자동 싱크를 멈추고 안내한다",
    `document.getElementById('mvSyncBtn').click();
     const panel=document.getElementById('mvSyncPop');
     await wait(60);
     panel.querySelector('[data-mv-sync-scope="selected"]').click();
     await wait(60);
     // 지금 체크된 것 중 하나만 남기고 모두 해제한다(패널이 매번 다시 그려지므로
     // 매 회 새로 찾는다).
     const keep=panel.querySelector('[data-mv-sync-pick]')?.dataset.mvSyncPick;
     check(keep,'체크박스가 없다(선택 모드가 아니다)');
     for(let i=0;i<8;i++){
       const next=[...panel.querySelectorAll('[data-mv-sync-pick]')]
         .find(p=>p.checked&&p.dataset.mvSyncPick!==keep);
       if(!next) break;
       next.click();
       await wait(40);
     }
     // 남긴 채널이 해제됐으면 다시 켠다.
     const keepBox=panel.querySelector('[data-mv-sync-pick="'+keep+'"]');
     if(keepBox&&!keepBox.checked){ keepBox.click(); await wait(40); }
     const cnt1=panel.querySelector('.mv-sync-scope-count').textContent;
     check(cnt1.indexOf('선택 1/')===0,'범위 표시가 선택 1/N 이 아니다: '+cnt1);
     check(panel.querySelector('#mvSyncAlign').disabled,'맞추기 버튼이 살아 있다');
     check(panel.querySelector('#mvSyncAuto').disabled,'자동 싱크 체크박스가 살아 있다');
     check(panel.textContent.includes('2개 이상'),'최소 채널 안내가 없다');
     // ⚠ 뒤 테스트가 기존(전체) 동작을 전제하므로 범위를 되돌려 둔다.
     document.getElementById('mvSyncBtn').click();
     await wait(40);
     document.getElementById('mvSyncPop')
       .querySelector('[data-mv-sync-scope="all"]')?.click();
     await wait(40);
     document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));`,
  );

  await test(
    "범위를 전체로 되돌렸다가 선택으로 오면 이전 선택이 남는다",
    `const cells=[...document.querySelectorAll('.mv-cell')];
     const ids=cells.map(c=>c.dataset.channelId);
     document.getElementById('mvSyncBtn').click();
     const panel=document.getElementById('mvSyncPop');
     await wait(60);
     panel.querySelector('[data-mv-sync-scope="selected"]').click();
     await wait(60);
     // 하나를 빼 '전부 선택이 아닌' 상태를 만든다.
     const someBox=[...panel.querySelectorAll('[data-mv-sync-pick]')].find(p=>p.checked);
     if(someBox){ someBox.click(); await wait(60); }
     const before=[...panel.querySelectorAll('[data-mv-sync-pick]')]
       .filter(p=>p.checked).map(p=>p.dataset.mvSyncPick).sort().join(',');
     panel.querySelector('[data-mv-sync-scope="all"]').click();
     await wait(60);
     check(!panel.querySelector('[data-mv-sync-pick]'),'전체 범위인데 체크박스가 남아 있다');
     check(panel.querySelector('.mv-sync-scope-count').textContent.includes('전체'),
       '전체 표시가 아니다');
     panel.querySelector('[data-mv-sync-scope="selected"]').click();
     await wait(60);
     const after=[...panel.querySelectorAll('[data-mv-sync-pick]')]
       .filter(p=>p.checked).map(p=>p.dataset.mvSyncPick).sort().join(',');
     check(after===before,'재진입에서 이전 선택이 복원되지 않았다: '+before+' → '+after);
     // ⚠ 뒤 테스트가 기존(전체) 동작을 전제하므로 범위를 되돌려 둔다.
     document.getElementById('mvSyncBtn').click();
     await wait(40);
     document.getElementById('mvSyncPop')
       .querySelector('[data-mv-sync-scope="all"]')?.click();
     await wait(40);
     document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));`,
  );

  await test(
    "선택 범위에서 채널을 추가하면 기본은 미선택이다",
    `document.getElementById('mvSyncBtn').click();
     const panel=document.getElementById('mvSyncPop');
     await wait(60);
     panel.querySelector('[data-mv-sync-scope="selected"]').click();
     await wait(60);
     const beforeIds=[...panel.querySelectorAll('[data-mv-sync-pick]')]
       .map(p=>p.dataset.mvSyncPick);
     document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
     document.getElementById('mvBack').click();
     document.querySelector('[data-mv-quick-source="live"]').click();
     await wait(200);
     const beforeCount=document.querySelectorAll('.mv-cell').length;
     const add=[...document.querySelectorAll('[data-mv-quick-add]')].find(b=>!b.disabled);
     // ⚠ 후보가 없으면 건너뛰지 않고 실패한다(공허한 PASS 방지).
     check(add,'추가 가능한 채널 fixture 가 없다: 후보 '+
       document.querySelectorAll('[data-mv-quick-add]').length+
       ' / 칸 '+beforeCount);
     add.click(); await wait(150);
     document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
     check(document.querySelectorAll('.mv-cell').length===beforeCount+1,
       '채널이 실제로 늘지 않았다: '+document.querySelectorAll('.mv-cell').length);
     document.getElementById('mvSyncBtn').click();
     await wait(60);
     const picks=[...panel.querySelectorAll('[data-mv-sync-pick]')];
     const fresh=picks.filter(p=>!beforeIds.includes(p.dataset.mvSyncPick));
     check(fresh.length>=1,'추가한 채널이 싱크 목록에 없다');
     check(fresh.every(p=>!p.checked),'추가한 채널이 자동으로 선택됐다');
     // ⚠ 뒤 테스트가 기존(전체) 동작을 전제하므로 범위를 되돌려 둔다.
     document.getElementById('mvSyncBtn').click();
     await wait(40);
     document.getElementById('mvSyncPop')
       .querySelector('[data-mv-sync-scope="all"]')?.click();
     await wait(40);
     document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));`,
  );

  await test(
    "독립 싱크 그룹은 멤버십·기준·혼잡을 서로 섞지 않는다",
    `const realNow=Date.now;
     let clock=realNow()+100000;
     Date.now=()=>clock;
     document.getElementById('mvSyncBtn').click();
     const panel=document.getElementById('mvSyncPop');
     panel.querySelector('[data-mv-sync-scope="groups"]').click();
     const ids=[...document.querySelectorAll('.mv-cell')].map(cell=>cell.dataset.channelId);
     check(ids.length>=5,'그룹 테스트에는 채널 5개가 필요하다');
     const assign=(id,groupId)=>{
       const trigger=panel.querySelector('[data-mv-group-assignment-toggle="'+id+'"]');
       check(trigger.classList.contains('mv-pop-button'),'그룹 지정이 커스텀 버튼이 아니다');
       check(!panel.querySelector('.mv-group-assignment select'),'기본 select가 남아 있다');
       trigger.click();
       check(document.getElementById('mvGroupAssignmentList')?.classList.contains('mv-pop-panel'),
         '그룹 지정 팝오버가 공용 패널 스타일을 사용하지 않는다');
       const option=[...document.querySelectorAll('#mvGroupAssignmentList [data-mv-group-assign-option="'+id+'"]')]
         .find(item=>item.dataset.groupId===groupId);
       check(option,'group assignment option missing');
       option.click();
     };
     ids.forEach(id=>assign(id,''));
     ids.slice(0,3).forEach(id=>assign(id,'a'));
     ids.slice(3,5).forEach(id=>assign(id,'b'));
     const [a,b]=window.__mvState.sync.groups;
     check(a.channelIds.length===3&&b.channelIds.length===2,'그룹 배정이 틀렸다');
     check(panel.querySelectorAll(
       '.mv-sync-row-head.mv-custom-tooltip, .mv-sync-row-head[data-tooltip], .mv-sync-row-head[title], .mv-sync-row-head .mv-custom-tooltip, .mv-sync-row-head [data-tooltip], .mv-sync-row-head [title]'
     ).length===0,'그룹 싱크 행 헤더에 툴팁이 남아 있다');
     a.manualOffsets[ids[0]]=0.5;a.manualOffsets[ids[1]]=1.2;
     b.manualOffsets[ids[3]]=0.7;b.manualOffsets[ids[4]]=-0.2;
     const beforeB=JSON.stringify(b.manualOffsets);
     window.__testGroupRebase(a,ids[1]);
     check(JSON.stringify(b.manualOffsets)===beforeB,'A 기준 변경이 B offset을 바꿨다');
     assign(ids[2],'b');
     check(!a.channelIds.includes(ids[2])&&b.channelIds.includes(ids[2]),
       '한 채널이 두 그룹에 속했다');
     assign(ids[2],'a');
     const post=(id,type,stats)=>{
       const cell=document.querySelector('.mv-cell[data-channel-id="'+id+'"]');
       const e=new MessageEvent('message',{origin:'https://chzzk.naver.com',
         data:{source:'cheese-platter-multiview',type,channelId:id,...(stats?{stats}:{})}});
       Object.defineProperty(e,'source',{value:cell.querySelector('iframe').contentWindow});
       window.dispatchEvent(e);
     };
     ids.slice(0,5).forEach(id=>post(id,'FRAME_READY'));
     clock+=4100;
     const samples=()=>ids.slice(0,5).forEach((id,index)=>post(id,'FRAME_SYNC_STATS',{
       currentTime:100,playbackRate:1,paused:false,readyState:4,
       syncRateOwned:false,userRateOverride:false,nativeDelaySec:index===4?3:5,
       bufferAheadSec:2,edgeLagSec:index<3?3:0,
       seekableStart:80,seekableEnd:index===4?103:105,generation:91,
     }));
     samples();
     a.mode='auto';b.mode='auto';
     window.__testGroupTick(clock);
     clock+=4100;samples();
     window.sentMessages.length=0;
     window.__testGroupTick(clock);
     clock+=4100;samples();
     window.__testGroupTick(clock);
     check(a.congested===true,'A 혼잡 상태를 잡지 못했다');
     check(b.congested===false && b.mode==='auto','A 혼잡이 B를 멈췄다');
     check(window.sentMessages.some(message=>message.data?.type==='APPLY_SYNC_RATE'
       && b.channelIds.includes(message.data.channelId)),
       'B 자동 보정이 멈췄다');
     window.sentMessages.length=0;
     post(ids[4],'FRAME_SYNC_STATS',{
       currentTime:100,playbackRate:1.01,paused:false,readyState:4,
       syncRateOwned:true,userRateOverride:false,nativeDelaySec:3,
       bufferAheadSec:2,edgeLagSec:0,seekableStart:80,seekableEnd:103,generation:91,
     });
     check(!window.sentMessages.some(message=>message.data?.type==='RESET_SYNC_RATE'
       && message.data.channelId===ids[4]),
       '그룹 자동 보정 속도를 통계 수신 시 해제했다');
     window.__mvState.sync.diagnosticsEnabled=true;
     post(ids[4],'FRAME_SYNC_STATS',{
       currentTime:100,playbackRate:1.01,paused:false,readyState:4,
       syncRateOwned:true,userRateOverride:false,nativeDelaySec:3,
       bufferAheadSec:2,edgeLagSec:0,seekableStart:80,seekableEnd:103,generation:91,
     });
     const sample=window.__testResources.syncDiagnostics.toArray()
       .filter(record=>record.type==='sample' && record.channelId===ids[4]).at(-1);
     check(sample?.groupId==='b' && sample.referenceChannelId===b.referenceChannelId &&
       sample.manualOffset===b.manualOffsets[ids[4]] && sample.syncMode==='auto',
       '그룹 진단이 해당 그룹의 기준과 보정값을 기록하지 않았다');
     window.__mvState.sync.diagnosticsEnabled=false;
     const control=panel.querySelector('[data-mv-group="a"] [data-mv-sync-offset]');
     const assignment=panel.querySelector('[data-mv-group-assignment-toggle="'+ids[0]+'"]');
     for(let i=0;i<20;i++){
       clock+=1000;samples();window.syncTickCallbacks.at(-1)();
     }
     check(panel.querySelector('[data-mv-group="a"] [data-mv-sync-offset]')===control &&
       panel.querySelector('[data-mv-group-assignment-toggle="'+ids[0]+'"]')===assignment,
       '그룹 싱크 주기 갱신에서 조작 요소를 다시 만들었다');
     check(getComputedStyle(panel).scrollbarGutter==='stable',
       '싱크 패널이 스크롤바 공간을 고정 예약하지 않는다');
     check(getComputedStyle(panel.querySelector('.mv-group-assignments')).columnGap==='18px',
       '그룹 배정 2열 사이 간격이 적용되지 않았다');
     check(panel.querySelector('[data-mv-group-reset-all]').closest('.mv-sync-scope'),
       '그룹 전체 초기화가 범위 선택 줄에 없다');
     check(panel.querySelector('[data-mv-group-reset="a"]').textContent.includes('비우기'),
       '그룹 머리말에 비우기 버튼이 없다');
     const nonRef=panel.querySelector('.mv-sync-group[data-mv-group="a"] .mv-sync-row:not(.is-reference)');
     const nonRefRemove=nonRef?.querySelector('[data-mv-group-remove]');
     check(nonRefRemove&&nonRefRemove.querySelector('svg'),'기준 외 채널의 제거 SVG가 없다');
     const nonRefId=nonRefRemove.dataset.mvGroupRemove;
     const formerRef=a.referenceChannelId;
     nonRefRemove.click();
     check(!a.channelIds.includes(nonRefId)&&a.referenceChannelId===formerRef,
       '기준 외 채널 제거가 기준을 바꿨거나 채널을 남겼다');
     assign(nonRefId,'a');
     const refRow=panel.querySelector('.mv-sync-group[data-mv-group="a"] .mv-sync-row.is-reference');
     check(refRow,'A 그룹의 기준 행이 없다');
     const remove=refRow.querySelector('[data-mv-group-remove]');
     check(remove&&remove.querySelector('svg'),'기준 채널 제거 SVG가 표시되지 않는다');
     const removeId=remove.dataset.mvGroupRemove;
     const removeFrame=document.querySelector('.mv-cell[data-channel-id="'+removeId+'"] iframe');
     remove.click();
     check(!a.channelIds.includes(removeId)&&a.channelIds.length===2,
       '기준 채널이 그룹에서 개별 제거되지 않았다');
     check(document.querySelector('.mv-cell[data-channel-id="'+removeId+'"] iframe')===removeFrame,
       '그룹에서 채널을 제거하면서 iframe이 교체됐다');
     assign(removeId,'a');
     a.referenceChannelId=a.channelIds[0];
     a.mode='auto';
     a.manualOffsets[a.channelIds[1]]=1.2;
     const previousMembers=[...a.channelIds];
     panel.querySelector('[data-mv-group-reset="a"]').click();
     check(a.mode==='off'&&a.referenceChannelId===null&&a.channelIds.length===0&&
       Object.keys(a.manualOffsets).length===0,
       '그룹 비우기가 채널 배정을 해제하지 않았다');
     for(const id of previousMembers.slice(0,2))assign(id,'a');
     const previousBMembers=[...b.channelIds];
     a.mode='auto';b.mode='auto';
     a.manualOffsets[a.channelIds[0]]=0.8;b.manualOffsets[b.channelIds[0]]=0.6;
     panel.querySelector('[data-mv-group-reset-all]').click();
     check([a,b].every(group=>group.mode==='off'&&group.referenceChannelId===null&&
       group.channelIds.length===0&&Object.keys(group.manualOffsets).length===0),
       '그룹 전체 비우기가 모든 채널 배정을 해제하지 않았다');
     for(const id of previousMembers)assign(id,'a');
     for(const id of previousBMembers)assign(id,'b');
     Date.now=realNow;
     panel.querySelector('[data-mv-sync-scope="all"]').click();
     check(!panel.querySelector('[data-mv-group-reset-all]'),
       '그룹 외 범위에도 그룹 전체 초기화가 표시된다');
     document.body.click();`,
  );

  await command("HeapProfiler.collectGarbage");
  const domBeforeReplace = await command("Memory.getDOMCounters");
  await test(
    "그룹 채널 100회 교체 후 오래된 상태와 지연 iframe 로드가 남지 않는다",
    `const groups=window.__mvState.sync.groups;
     const group=groups[0];
     const resources=window.__testResources;
     const picked=group.channelIds.find(id=>id!==window.__mvState.mainId &&
       id!==window.__mvState.chatChannelId) || group.channelIds.at(-1);
     check(picked,'교체할 그룹 채널이 없다');
     group.mode='auto';
     const expectedMembers=group.channelIds.filter(id=>id!==picked);
     let oldId=picked;
     const historical=[];
     const count=window.__mvState.chosen.length;
     for(let i=0;i<100;i++){
       resources.channelAudio.set(oldId,{volume:1,muted:true,muteTouched:false});
       resources.audioBlocked.add(oldId);
       resources.mixerOpen.add(oldId);
       resources.statsByChannel.set(oldId,{stats:{},updatedAt:Date.now()});
       resources.syncStats.set(oldId,{nativeDelaySec:1});
       resources.syncReadyAt.set(oldId,Date.now());
       resources.syncGeneration.set(oldId,91);
       resources.syncSeekAt.set(oldId,Date.now());
       resources.syncRetryAt.set(oldId+':seek',Date.now()+1000);
       resources.mixerStates.set(oldId,{revision:0});
       resources.mixerErrors.set(oldId,'test');
       resources.mixerConfirm.add(oldId);
       resources.mixerGainDrafts.set(oldId,1.1);
       resources.mixerGainTimers.set(oldId,setTimeout(()=>{},10000));
       resources.mixerPending.set(oldId+':TEST_STRESS',{
         commandId:100000+i,timer:setTimeout(()=>{},10000)});
       resources.pendingSyncCommands.set(100000+i,{
         commandId:100000+i,channelId:oldId,timeout:setTimeout(()=>{},10000)});
       resources.frameTimers.set(oldId,setTimeout(()=>{},10000));
       resources.frameStates.set(oldId,'ready');
       resources.lastQuality.set(oldId,'480');
       resources.qualityTransitions.set(oldId,Date.now());
       const nextId=(10000+i).toString(16).padStart(32,'0');
       historical.push(oldId);
       window.__testReplaceChannel(oldId,{channelId:nextId,channelName:'교체 '+i});
       oldId=nextId;
     }
     check(!group.channelIds.includes(oldId),'새 채널에 옛 그룹 멤버십이 승계됐다');
     check(JSON.stringify(group.channelIds)===JSON.stringify(expectedMembers),
       '교체 후 기존 그룹의 다른 채널이 달라졌다');
     check(group.mode===(expectedMembers.length<2?'off':'auto'),
       '남은 그룹 채널 수에 맞는 싱크 모드가 아니다');
     check(group.manualOffsets[oldId]===undefined,'새 채널에 예전 보정값이 남았다');
     check(resources.cells.size===count && document.querySelectorAll('.mv-cell').length===count,
       '교체마다 칸이 누적됐다');
     check(document.querySelectorAll('.mv-cell iframe').length===count,
       '영상 iframe이 누적됐다');
     for(const id of historical){
       check(!groups.some(item=>item.channelIds.includes(id)),'옛 그룹 멤버십이 남았다');
       for(const name of ['channelAudio','audioBlocked','mixerOpen','statsByChannel',
         'frameLoadTimers','frameTimers','frameStates','syncStats','syncReadyAt',
         'syncGeneration','syncSeekAt','syncRates','mixerStates','mixerErrors',
         'mixerConfirm','mixerGainDrafts','mixerGainTimers','lastQuality',
         'qualityTransitions']){
         check(!resources[name].has(id),name+'에 옛 채널 ID가 남았다');
       }
       check(!resources.syncRetryAt.has(id+':seek') &&
         ![...resources.mixerPending.keys()].some(key=>key.startsWith(id+':')) &&
         ![...resources.pendingSyncCommands.values()].some(entry=>entry.channelId===id),
         '옛 채널의 재시도 또는 보류 명령이 남았다');
     }
     const before=window.frameSrcs.length;
     await wait(500);
     const removedIds=new Set(historical);
     const late=window.frameSrcs.slice(before).filter(src=>src.includes('cheeseMulti=1') &&
       removedIds.has(new URL(src).pathname.split('/').at(-1)));
     check(late.length===0,'분리된 옛 iframe의 지연 로드가 실행됐다: '+late.join(', '));
     window.__testAssignSyncGroup(oldId,group.id);`,
  );
  await command("HeapProfiler.collectGarbage");
  const domAfterReplace = await command("Memory.getDOMCounters");
  const domGrowth = domAfterReplace.nodes - domBeforeReplace.nodes;
  assert.ok(domGrowth < 500, `100회 교체 후 DOM 노드가 과도하게 증가했다: ${domGrowth}`);
  checks.push(`100회 채널 교체 후 CDP DOM 노드 증가 ${domGrowth}개`);

  await test(
    "그룹 채널 제거 시 다른 iframe을 유지하고 단일 멤버 자동 싱크를 끈다",
    `const group=window.__mvState.sync.groups[0];
     check(group.channelIds.length>=3,'제거할 그룹 채널이 부족하다');
     const removed=group.channelIds.slice(-2);
     const kept=[...document.querySelectorAll('.mv-cell iframe')].filter(frame=>
       !removed.includes(frame.closest('.mv-cell').dataset.channelId));
     const before=window.frameSrcs.length;
     document.querySelector('[data-mv-close="'+removed[0]+'"]').click();
     check(!group.channelIds.includes(removed[0]),'제거한 채널이 그룹에 남았다');
     const remaining=group.channelIds.find(id=>id!==removed[1]);
     window.__testResources.syncStats.set(remaining,{syncRateOwned:true});
     window.__testResources.syncRates.set(remaining,1.01);
     window.sentMessages.length=0;
     document.querySelector('[data-mv-close="'+removed[1]+'"]').click();
     check(!group.channelIds.includes(removed[1]),'제거한 채널이 그룹에 남았다');
     check(group.channelIds.length===1 && group.mode==='off',
       '멤버가 하나 남은 그룹의 자동 싱크가 계속 켜져 있다');
     const resetSent=window.sentMessages.some(message=>message.data?.type==='RESET_SYNC_RATE' &&
       message.data.channelId===remaining);
     const resetPending=[...window.__testResources.pendingSyncCommands.values()].some(entry=>
       entry.channelId===remaining&&entry.command==='reset-rate');
     check(resetSent||resetPending,'남은 채널의 자동 재생속도를 해제하지 않았다');
     check(kept.every(frame=>frame.isConnected),'남은 채널 iframe이 교체됐다');
     check(!window.frameSrcs.slice(before).some(src=>src.includes('cheeseMulti=1')),
       '그룹 채널 제거로 남은 영상을 다시 로드했다');`,
  );

  await test(
    "그룹의 두 채널을 교체하면 새 채널은 빠지고 남은 한 채널의 싱크가 꺼진다",
    `const group=window.__mvState.sync.groups[0];
     const other=window.__mvState.sync.groups[1];
     check(group.channelIds.length===1 && other.channelIds.length>=2,
       '교체 시나리오의 그룹 준비가 실패했다');
     other.channelIds.slice(0,2).forEach(id=>window.__testAssignSyncGroup(id,group.id));
     const [kept,first,second]=[...group.channelIds];
     group.mode='auto';
     const replacements=['00000000000000000000000000004e20','00000000000000000000000000004e21'];
     window.__testReplaceChannel(first,{channelId:replacements[0],channelName:'새 채널 A'});
     check(group.channelIds.length===2 && !group.channelIds.includes(replacements[0]),
       '첫 채널 교체 후 새 채널이 그룹에 들어갔다');
     window.__testReplaceChannel(second,{channelId:replacements[1],channelName:'새 채널 B'});
     check(group.channelIds.length===1 && group.channelIds[0]===kept,
       '두 채널 교체 후 원래 채널 C만 남지 않았다');
     check(group.mode==='off','단일 채널 그룹의 자동 싱크가 꺼지지 않았다');
     check(replacements.every(id=>!group.channelIds.includes(id)),
       '무관한 새 채널이 싱크 그룹에 남았다');`,
  );

  await test(
    "칸 설정은 주소가 아니라 iframe 이름으로 넘긴다",
    `const raw=window.rawFrameSrcs.filter(s=>String(s).startsWith('https://chzzk.naver.com/'));
     check(raw.length>0,'칸 주소 기록이 없다');
     const leaked=raw.find(s=>/cheeseMulti|cheeseRetry/.test(s));
     check(!leaked,'칸 주소에 설정 쿼리가 남았다(치지직 서버에 전송된다): '+leaked);
     const frame=document.querySelector('.mv-cell iframe');
     check(frame.name.startsWith('cheese-multiview:'),'iframe 이름에 칸 설정이 없다: '+frame.name);
     const config=JSON.parse(frame.name.slice('cheese-multiview:'.length));
     check(config.cheeseMulti==='1'&&typeof config.cheeseMultiMain==='string',
       '칸 설정이 이름에 다 담기지 않았다');
     check(!('cheeseMultiToken' in config)&&!('cheeseMultiHost' in config),
       '확장 페이지에서 띄운 칸에 치지직 페이지용 토큰을 넘겼다');`,
  );

  assert.deepEqual(await evaluate("errors"), [], "시청 화면 조작 중 오류");
  checks.push("시청 화면 조작 중 오류가 없다");

  for (const name of checks) console.log(`  PASS ${name}`);
  console.log("\n전부 통과");
})()
  .catch((error) => {
    for (const name of checks) console.log(`  PASS ${name}`);
    console.error("\nFAIL " + (error?.message || error));
    process.exitCode = 1;
  })
  .finally(() => {
    clearTimeout(deadline);
    browser.kill("SIGTERM");
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {}
  });

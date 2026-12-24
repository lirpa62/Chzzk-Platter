const { spawn } = require('node:child_process');
const { readFileSync, mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const assert = require('node:assert/strict');
const settingsSource = readFileSync('src/settings.js', 'utf8');
const settingsHtml = readFileSync('settings.html', 'utf8');
const contentSource = readFileSync('src/content.js', 'utf8');
assert.match(settingsHtml, /data-feature="chatHideSendButton"/);
assert.match(settingsHtml, /data-feature="chatHideInputPlaceholder"/);
assert.match(contentSource, /chatHideSendButton: false/);
assert.match(contentSource, /chatHideInputPlaceholder: false/);
assert.match(contentSource, /cheese-chat-hide-send-button[^\n]*aside#aside-chatting button#send_chat_or_donate/);
assert.match(settingsSource, /"cheeseMultiviewSetupOptions"/);
// 분리 채팅 방식은 없앤 설정이다(치지직 페이지 위 멀티뷰는 치지직 채팅창만 쓸 수 있다).
// 화면·내보내기·불러오기 어디에도 남지 않는다.
assert.doesNotMatch(settingsSource, /cheeseMultiviewChatPopoutMode|data-multiview-chat-popout-mode/);
assert.doesNotMatch(settingsHtml, /data-multiview-chat-popout-mode|분리 채팅 방식/);
for (const key of [
  'cheeseEmbedClipMixerAlwaysOn',
  'cheeseEmbedClipMixerDefaultOn',
  'cheeseEmbedClipMixerDefaultPreset',
  'cheeseEmbedClipMixerDefaultPresetEnabled',
  'cheeseEmbedClipMixerDefaultGain',
  'cheeseEmbedClipMixerDefaultGainEnabled',
  'cheeseEmbedClipMixerGain',
  'cheeseVideoFilterHwNotice',
  'cheeseBadgeChatLive',
  'cheeseBadgeChatVod',
  'cheeseBadgeChatToast',
  'cheeseBadgeChatHideEmptyText',
  'cheeseBadgeChatFontScale',
  'cheeseUpdateNoticeTheme',
  'cheeseBadgeChatMenu',
  'cheeseBadgeChatPanel',
  'cheeseMultiviewBadgeChatPanel',
  // 설정 화면에서 켜고 끄는데 전송 목록에는 빠져 있던 키들(내보내기·불러오기 누락).
  'cheeseVodRoleChatEnabled',
  'cheeseVodRoleChatBots',
  'cheeseFollowSquareChannels',
  // 리캡 페이지에서 고르는 값이라 설정 화면에는 없지만 내보내기에는 들어가야 한다.
  'chatRecapNewVodRecentDays',
  // 멀티뷰 전용 버튼 설정(팝업과 별개 키). 내보내기에서 빠지면 안 된다.
  'cheeseMultiviewBtnMixer',
  'cheeseMultiviewSeekBar',
  'cheeseMultiviewRememberQuickState',
  'cheeseMultiviewSyncDiagnosticsUi',
  'cheeseMultiviewLiveCatchUp',
  'cheeseMultiviewQuickPosition',
  'cheeseMultiviewMainBorder',
  'cheeseMultiviewSetupSortBySource',
  'cheeseMultiviewRememberSetupSort',
  'cheeseMultiviewSetupTab',
  'cheeseMultiviewRememberSetupTab',
  'cheeseMultiviewRememberSetupChosen',
  'cheeseMultiviewSetupPreview',
  'cheeseVodSpeedPanel',
  'cheeseVodSpeedWheelStep',
  'cheeseVodSpeedRemember',
  'cheeseVodSpeedRate',
  'cheeseFollowingLiveSections',
  'cheeseFollowingLiveSectionFav',
  'cheeseFollowingLiveSectionGroup',
  'cheeseFollowingLiveSectionSubscribe',
  'cheeseFollowingLiveSectionTag',
  'cheeseFollowingLiveSectionAffinity',
  'cheeseChatTnickPosition',
  'cheeseNewsToast',
  'cheeseSyncLongRate',
  'cheeseSyncJumpLatency',
  'cheeseSyncMenuFold',
  'cheeseMultiviewTrackResize',
  'cheeseMultiviewTrackMemory',
  'cheeseMultiviewTrackSizes',
  'cheeseMultiviewLogPower',
  'cheeseSidebarWidth',
  'cheesePlayerButtonCompact',
  'cheeseChatTimeSize',
  'cheeseChatTimeSeekOffset',
  'cheeseChatDonationTools',
  'cheeseWatchTime',
  'cheeseScreenshotAction',
  'cheeseScreenshotNameFormat',
  'cheeseLiveTagFiltersDisabled',
  'cheeseFollowingLiveAutoExpand',
  'cheeseMultiviewBadgeChatButton',
  'cheeseMultiviewBadgeChatHideEmptyButton',
  'cheeseMultiviewChatHighlight',
  'cheeseMultiviewKeepMainOnSwap',
  'cheeseChatHighlight',
  'cheeseDiagPillVideoOnly',
  'cheeseFollowMoreBarPosition',
  'cheeseChatArchiveFontScale',
  'cheeseLiveChangeRetentionDays',
  'cheeseFeatureUserSet',
  'cheeseVodSeekStepS',
  'cheeseVodPlayerTimeMode',
  'cheeseSidebarScheduleHighlight',
  'cheeseSidebarLeaderboardPopover',
  'cheeseSidebarLeaderboardHighlight',
  'cheeseSidebarLeaderboardPosition',
  'cheeseSidebarServicesMode',
  'cheeseSidebarFeverMenu',
  'cheeseSidebarFeverPopover',
  'cheeseHeaderFollowRefreshSec',
  'cheeseLiveStartNotify',
  'cheeseMultiviewBadgeChatHidePopupBackground',
  'cheeseMultiviewBadgeChatHidePopupBorder',
  'cheeseMultiviewBadgeChatHidePopupTime',
  'cheeseMultiviewBadgeChatRoleBadgesOnly',
  'cheeseMultiviewBadgeChatKeepPopupOpen',
  'cheeseMultiviewBadgeChatPillGlowEnabled',
  'cheeseMultiviewBadgeChatCompactPill',
  'cheeseMultiviewBadgeChatHidePillButton',
  'cheeseBadgeChatToastStyle',
  'cheeseBadgeChatExcludeBots',
  'cheeseBadgeChatExcludedUsers',
  'cheeseBadgeChatKeepSession',
  'cheeseMultiviewBadgeChat',
  'cheeseVodAbPlayMode',
  'cheeseVodAbRepeatEach',
  'cheeseVodAbListEnd',
  'cheeseMaxQualityTarget',
  'cheeseChatHistoryPanelHeight',
  'cheeseChatPollObsLayout',
  'cheeseChatPollObsBg',
  'cheeseChatPollShowTransparentNames',
  'cheeseChatPollObsVoters',
  'cheeseChatPollObsRunner',
  'cheeseChatPollObsControls',
  'cheeseChatPollObsListMode',
  'cheeseChatRaffleEntrantsHeight',
  'cheeseChatRaffleObsList',
  'cheeseChatTalkObsBg',
  'cheeseChatTalkObsScale',
  'cheeseChatTalkObsSize',
  'cheeseChatTalkObsCustomSize',
  'cheeseChatTalkObsLayout',
  'cheeseChatTalkObsPeopleFold',
  'cheeseChatLadderObsBg',
  'cheeseChatLadderObsScale',
  'cheeseChatLadderObsSize',
  'cheeseChatLadderObsCustomSize',
  'cheeseChatLadderObsResultsWidth',
  'cheeseChatWheelObsBg',
  'cheeseChatWheelObsScale',
  'cheeseChatWheelObsSize',
  'cheeseChatWheelObsCustomSize',
  'cheeseChatTalkRemotePeopleFold',
  'cheeseChatTalkObsOnPick',
  'cheeseChatTalkRecentHeight',
  'cheeseChatTalkRoomHeight',
  'cheeseChatTalkRemoteView',
  'cheeseChatTts',
  'cheeseChatSpeak',
  'cheeseChatPollObsHide',
  'cheeseChatPollHideControl',
  'cheeseChatPollCloseMode',
  'cheeseChatTalkObsCloseMode',
  'cheeseChatRaffleReveal',
  'cheeseChatPollObsScale',
  'cheeseChatPollObsSize',
  'cheeseChatPollObsCustomSize',
  'cheeseChatRaffleObsBg',
  'cheeseChatRaffleObsScale',
  'cheeseChatRaffleObsSize',
  'cheeseChatRaffleObsCustomSize',
  'cheeseChatRaffleObsShowTransparent',
  'cheeseChatRaffleObsCardChats',
  'cheeseChatPollObsShowTransparent',
  'audioMixer:shareAcrossChannels',
  'cheeseSidebarShortcutOff',
  'cheeseFollowingLiveSectionsSwitch',
  'cheeseSearchVideoFollowFilter',
  'cheeseFeverNowFollowFilter',
  'cheeseFeverNowHold',
  'cheeseChatTimer',
  'cheeseChatTimerObsBg',
  'cheeseChatTimerObsScale',
  'cheeseChatTimerObsSize',
  'cheeseChatTimerObsCustomSize',
  'cheeseChatWheelDonation',
  'cheeseLiveAutoOpen',
  'cheeseLiveAutoOpenChannels',
  'cheeseLiveAutoOpenMode',
  'cheeseEmoticonRecentMax',
  'cheeseEmoticonSize',
  'cheeseEmoticonWindowHeight',
  'cheeseEmoticonPackOrder',
]) {
  assert.match(settingsSource, new RegExp(`SETTINGS_STORAGE_KEYS[\\s\\S]*?"${key}"`));
}
// 사다리 입력·목록은 사용자 데이터 백업에만 포함한다.
for (const key of ['cheeseChatLadder', 'cheeseChatLadderLists']) {
  assert.match(settingsSource, new RegExp(`SETTINGS_FULL_DATA_KEYS[\\s\\S]*?"${key}"`));
}
assert.match(
  settingsSource,
  /SETTINGS_TRANSFER_KEYS\s*=\s*new Set\(SETTINGS_STORAGE_KEYS\)/,
);
assert.match(
  settingsSource,
  /\["\[data-multiview-remember-setup-sort\]", "cheeseMultiviewRememberSetupSort", true\]/,
);
assert.match(
  settingsSource,
  /\["\[data-multiview-remember-setup-tab\]", "cheeseMultiviewRememberSetupTab", true\]/,
);
assert.match(
  settingsSource,
  /\["\[data-multiview-remember-setup-chosen\]", "cheeseMultiviewRememberSetupChosen", true\]/,
);
assert.match(
  settingsSource,
  /\["\[data-multiview-setup-preview\]", "cheeseMultiviewSetupPreview", true\]/,
);
assert.match(
  settingsSource,
  /\["\[data-multiview-main-border\]", "cheeseMultiviewMainBorder", true\]/,
);
assert.ok(settingsHtml.includes('멀티뷰 화면별 설정'));
assert.ok(settingsHtml.includes('data-multiview-main-border'));
assert.ok(settingsHtml.includes('메인 채널 테두리 강조'));
assert.ok(settingsHtml.includes('선택 화면 정렬 기억'));
assert.ok(settingsHtml.includes('시청 화면 채널 관리 상태 기억'));
const dir = mkdtempSync(join(tmpdir(), 'cheese-settings-ui-'));
const browser = spawn(process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', '--disable-gpu', '--disable-background-networking', '--no-first-run',
  '--remote-debugging-pipe', `--user-data-dir=${dir}`,
], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
let buffer = '', seq = 0, stderr = '';
const pending = new Map();
browser.stderr.on('data', chunk => stderr = (stderr + chunk).slice(-2000));
browser.stdio[4].on('data', chunk => {
  buffer += chunk;
  for (let end; (end = buffer.indexOf('\0')) >= 0;) {
    const raw = buffer.slice(0, end); buffer = buffer.slice(end + 1);
    if (!raw) continue;
    const msg = JSON.parse(raw), job = pending.get(msg.id);
    if (!job) continue;
    pending.delete(msg.id);
    if (msg.error) job.reject(Error(JSON.stringify(msg.error))); else job.resolve(msg.result);
  }
});
const closed = new Promise(resolve => browser.on('close', () => {
  for (const job of pending.values()) job.reject(Error('browser closed: ' + stderr));
  pending.clear(); resolve();
}));
function call(method, params = {}, sessionId) {
  return new Promise((resolve, reject) => {
    const id = ++seq; pending.set(id, { resolve, reject });
    browser.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0');
  });
}

const { writeFileSync } = require('node:fs');
const deadline = setTimeout(() => browser.kill('SIGTERM'), 45000);
(async () => {
  try {
    const { targetId } = await call('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true });
    const command = (method, params) => call(method, params, sessionId);
    const evaluate = async expression => {
      const result = await command('Runtime.evaluate', {expression, awaitPromise:true, returnByValue:true});
      if(result.exceptionDetails) throw Error(JSON.stringify(result.exceptionDetails));
      return result.result.value;
    };
    await command('Network.enable');
    await command('Network.setBlockedURLs',{urls:['http://*','https://*']});
    await command('Emulation.setDeviceMetricsOverride',{width:500,height:600,deviceScaleFactor:1,mobile:false});
    await evaluate('document.documentElement.innerHTML = '+JSON.stringify(readFileSync('settings.html','utf8')));
    // 탭 목록·본문은 settingsBoot.js 가 펼치는 template 안에 있다(팝업 첫 표시를 앞당기는 부트).
    await evaluate(`document.querySelectorAll('template[data-settings-deferred]').forEach(t=>t.replaceWith(t.content))`);
    await evaluate(`document.querySelectorAll('script,link').forEach(el=>el.remove());
      window.errors=[];addEventListener('error',e=>errors.push(e.message));addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
      const preferences=new Map([['cheeseSettingsLastTab','chat'],['cheeseSettingsRememberTab','1'],['cheeseSettingsRememberExpanded','1'],['cheeseMultiviewChatSize',JSON.stringify({w:430,h:320,topH:240})]]);
      Object.defineProperty(window,'localStorage',{value:{getItem:k=>preferences.get(k)||null,setItem:(k,v)=>preferences.set(k,String(v)),removeItem:k=>preferences.delete(k)}});
      window.downloadedBlobs=[];
      URL.createObjectURL=blob=>{downloadedBlobs.push(blob);return 'blob:fixture'};
      URL.revokeObjectURL=()=>{};
      HTMLAnchorElement.prototype.click=function(){};
      const previousTabOrder=[...document.querySelectorAll('.settings-tab')].map(el=>el.dataset.tab).filter(tab=>tab!=='all'&&tab!=='multiview');
      previousTabOrder.splice(previousTabOrder.indexOf('customfollow'),1);
      previousTabOrder.splice(2,0,'customfollow');
      window.saved={cheeseSettingsKnownFeatures:['audio-mixer-share-across-channels'],cheeseSettingsTabOrder:previousTabOrder,cheeseFeatureHidden:{audioMixer:true,vodLocalChat:true,speedButton:false},cheeseWheelVolume:false,
        cheeseMixerAlwaysOn:true,cheeseMixerDefaultOn:true,cheeseVideoFilterAlwaysOn:false,cheeseVideoFilterDefaultOn:true,
        cheeseEmbedClipMixerAlwaysOn:true,cheeseEmbedClipMixerDefaultOn:true,
        cheeseEmbedClipMixerDefaultPresetEnabled:false,cheeseEmbedClipMixerDefaultGainEnabled:true,
        cheeseMultiviewQuickPosition:{left:24,top:18,width:640,height:400},
        cheeseMultiviewMainBorder:false,
        cheeseMultiviewSetupSortBySource:{following:'name-desc',all:'recommended'},
        cheeseMultiviewRememberSetupSort:true,
        cheeseMultiviewLiveCatchUpLimit:6,
        cheeseMultiviewTrackResize:true,
        cheeseMultiviewTrackMemory:'layout',
        cheeseMultiviewTrackSizes:{'right-3':{columns:[300,600],rows:[350,550]}},
        cheeseScreenshotAction:'copy',
        cheeseScreenshotNameFormat:'{채널}_{날짜}',
        cheeseLiveTagFiltersDisabled:['game'],
        cheeseFollowingLiveAutoExpand:true,
        cheeseFollowingGroupFilterSelected:'custom:group-1',
        cheesePlaylistPanelRect:{left:30,top:40,width:420,height:360},
        cheeseChzzkPlaylistPanelCollapsed:true,
        cheeseVideoSearchOptions:{sort:'DATE_DESC',playTime:'ALL',period:'WEEK'},
        cheeseSyncAdaptive:false,
        cheeseSidebarMultiviewPosition:'top',
        cheeseSidebarTopMenuOrder:['multiview','lives','clips','category','schedule','following','cheezefarm'],
        cheeseFollowingChannelTools:false,
        cheeseFollowingChannelView:{sort:'oldest'},
        cheesePlaylists:{v:1,lists:[{id:'playlist01',name:'테스트 목록',items:[{
          id:'item0001',type:'video',videoNo:'123456',start:12,title:'테스트 영상',
          thumb:'https://example.com/tracker.png',channelId:'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
          channelName:'테스트 채널',duration:120,adult:false,addedAt:1,
        }],createdAt:1,updatedAt:1}]},
        cheeseWatchTime:true,
        cheeseChatTimeSize:90,
        cheeseChatTimeSeekOffset:5,
        cheeseChatDonationTools:'hide-text',
        cheeseSidebarWidth:300,
        cheesePlayerButtonCompact:['audioMixer'],
        cheeseMultiviewLogPower:false,
        cheeseVodRoleChatEnabled:true,
        cheeseWatchTimeDays:['2026-10-13'],
        cheeseWatchTimeChannels:{'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa':{name:'테스트 채널',image:'',verified:false,at:1}},
        'cheeseWatchTime:2026-10-13':{'-|aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa|l':3600},
        cheeseMultiviewChatSize:{w:430,h:320,topH:240},
        cheeseMultiviewSetupOptions:{mainHighQuality:true,startWithoutChat:false,startMainMuted:true,startMainVolume:0.37},
        cheeseMultiviewChatPopoutMode:'native',
        cheeseMultiviewBadgeChatButton:true,
        cheeseMultiviewBadgeChatHideEmptyButton:true,
        cheeseMultiviewChatHighlight:false,
        cheeseMultiviewBadgeChatHidePopupBackground:true,
        cheeseMultiviewBadgeChatHidePopupBorder:false,
        cheeseMultiviewBadgeChatHidePopupTime:true,
        cheeseMultiviewBadgeChatRoleBadgesOnly:true,
        cheeseMultiviewBadgeChatKeepPopupOpen:false,
        cheeseMultiviewBadgeChatPillGlowEnabled:false,
        cheeseMultiviewBadgeChatCompactPill:true,
        cheeseMultiviewBadgeChatHidePillButton:false,
        'audioMixer:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa':{userDisabled:true}};
      window.writes=[];
      window.chrome={runtime:{getURL:p=>'https://fixture.invalid/'+p,getManifest:()=>({version:'1.0.0'}),sendMessage:(m,cb)=>{cb?.({ok:true});return Promise.resolve({ok:true});}},
        storage:{local:{get:async keys=>{
          if(keys==null) return structuredClone(saved);
          if(typeof keys==='string') keys=[keys];
          if(Array.isArray(keys)) return Object.fromEntries(keys.filter(key=>Object.hasOwn(saved,key)).map(key=>[key,structuredClone(saved[key])]));
          return Object.assign({},keys,Object.fromEntries(Object.keys(keys).filter(key=>Object.hasOwn(saved,key)).map(key=>[key,structuredClone(saved[key])])));
        },set:obj=>{writes.push(structuredClone(obj));Object.assign(saved,obj);return Promise.resolve();},remove:async()=>{},getKeys:async()=>Object.keys(saved)},onChanged:{addListener:()=>{}}},
        tabs:{query:(q,cb)=>{cb?.([]);return Promise.resolve([]);},create:()=>{}}};
    `);
    for(const file of ['src/popup.css','src/settings.css']){
      await evaluate(`{const style=document.createElement('style');style.textContent=${JSON.stringify(readFileSync(file,'utf8'))};document.head.append(style);}`);
    }
    await evaluate(readFileSync('src/settingsUi.js','utf8'));
    await evaluate(readFileSync('src/playlistStore.js','utf8'));
    await evaluate(readFileSync('src/liveChangeStore.js','utf8'));
    await evaluate(readFileSync('src/newsToast.js','utf8'));
    await evaluate(readFileSync('src/chatHighlight.js','utf8'));
    await evaluate(readFileSync('src/timelineMemoStore.js','utf8'));
    await evaluate(readFileSync('src/channelMemo.js','utf8'));
    await evaluate(readFileSync('src/settings.js','utf8'));
    await evaluate('new Promise(resolve=>setTimeout(resolve,100))');
    assert.deepEqual(await evaluate('errors'),[]);
    assert.equal(await evaluate('document.querySelector(".settings-tab.is-active").dataset.tab'),'chat');
    await evaluate(`window.check = (value, message) => {if(!value)throw Error(message)};
      window.row = selector => document.querySelector(selector).closest('.settings-item');
      window.search = value => {const input=document.querySelector('[data-settings-search]');input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));};
      window.shown = el => getComputedStyle(el).display!=='none';
      window.featureWrites = writes.filter(obj=>'cheeseFeatureHidden' in obj).length;
    `);
    const checks=[];
    async function test(name, expression){await evaluate(`(async()=>{${expression}})()`);checks.push(name);}
    await test('new tab follows custom following without changing saved order',`
      const tabs=[...document.querySelectorAll('.settings-tabs .settings-tab')].map(el=>el.dataset.tab);
      check(tabs[tabs.indexOf('customfollow')+1]==='multiview','new tab was appended instead of placed after custom following');
      check(JSON.stringify(tabs.filter(tab=>tab!=='all'&&tab!=='multiview'))===JSON.stringify(saved.cheeseSettingsTabOrder),'existing custom tab order changed');
      const editor=[...document.querySelectorAll('#settingsTabOrderList [data-id]')].map(el=>el.dataset.id);
      check(JSON.stringify(editor)===JSON.stringify(tabs.filter(tab=>tab!=='all')),'tab order editor disagrees with navigation');
      document.querySelector('[data-settings-tab-order-reset]').click();
      const reset=[...document.querySelectorAll('.settings-tabs .settings-tab')].map(el=>el.dataset.tab);
      check(reset[reset.indexOf('customfollow')+1]==='multiview','reset did not restore default multiview position');
    `);
    await test('news toast options live in their own tab',`
      search('');
      const tab=document.querySelector('[data-tab="newsToast"]');
      check(tab,'news toast tab missing');
      tab.click();
      const panels=[...document.querySelectorAll('[data-panel="newsToast"]')];
      check(panels.length===10&&panels.every(shown),'news toast groups not shown'); // 브라우저 알림·채널 기념일·구독권 만료·편성표 일정·방송 변경·피버타임 묶음 포함
      check(!document.querySelector('[data-panel="layout"] [data-news-toast-enabled], [data-panel="layout"] [data-news-toast-child]'),'options left in header tab');
      check(document.querySelectorAll('[data-panel="newsToast"] [data-news-toast-child]').length===31,'child rows moved');
      check(!document.querySelector('[data-news-toast-type="other"]'),'unknown notification switch remains');
      check(!row('[data-live-start-notify]').classList.contains('is-locked'),'browser notification stays usable while toast is off');
      // 피버타임 '알릴 채널': 줄 표시에도 쓰므로 토스트를 꺼도 바꿀 수 있다. 처음 값은 즐겨찾기.
      const feverSeg=document.querySelector('[data-news-toast-seg="feverTarget"]');
      const feverStart=document.querySelector('[data-news-toast-type="feverStart"]');
      check(!feverStart.checked&&feverStart.disabled&&row('[data-news-toast-type="feverStart"]').classList.contains('is-locked'),'fever start toast should begin off and lock with the toast switch');
      const feverOngoing=document.querySelector('[data-news-toast-type="feverOngoing"]'),ongoingRow=row('[data-news-toast-type="feverOngoing"]');
      check(!feverOngoing.checked&&feverOngoing.disabled&&ongoingRow.classList.contains('settings-item-child')&&ongoingRow.dataset.settingsDepth==='2','ongoing fever toast should begin off, nested under fever start');
      const feverButton=value=>feverSeg.querySelector('[data-news-toast-value="'+value+'"]');
      check(!row('[data-news-toast-seg="feverTarget"]').classList.contains('is-locked')&&feverSeg.querySelectorAll('button').length===5,'fever targets stay usable while toast is off');
      check(feverButton('favorite').getAttribute('aria-checked')==='true','fever target default is favorites');
      feverButton('groups').click();
      const feverEmpty=document.querySelector('[data-news-toast-fever-groups-empty]'),feverGroups=document.querySelector('[data-news-toast-fever-groups]');
      check(saved.cheeseNewsToast.feverTarget==='groups'&&saved.cheeseNewsToast.enabled===false&&feverEmpty.hidden!==feverGroups.hidden,'fever target groups not saved or shown');
      feverButton('all').click();
      check(saved.cheeseNewsToast.feverTarget==='all'&&feverEmpty.hidden&&feverGroups.hidden,'fever target not saved');
      const child=row('[data-news-toast-seg="duration"]');
      check(child.classList.contains('is-locked')&&getComputedStyle(child).paddingLeft==='12px','children stay locked while off, without indent');
      check(!document.querySelector('[data-news-toast-enabled]').closest('.settings-item').querySelector('.settings-disclosure-button'),'own tab has nothing to fold');
      const wasTabView=document.documentElement.classList.contains('settings-tab-view');
      document.documentElement.classList.add('settings-tab-view');
      check(getComputedStyle(child).paddingLeft==='16px','no indent when settings open in a tab');
      document.documentElement.classList.toggle('settings-tab-view',wasTabView);
      check(document.querySelector('[data-panel="newsToast"]').textContent.includes('조금 차이가 날 수 있습니다'),'delay notice missing');
      const day=value=>document.querySelector('[data-news-toast-day="'+value+'"]');
      const pressed=()=>[7,3,1].filter(value=>day(value).getAttribute('aria-pressed')==='true').join();
      check(row('[data-news-toast-days]').classList.contains('is-locked')&&day(3).disabled&&pressed()==='3','gift expiry begins with 3 days, locked with the toast switch');
      const enabled=document.querySelector('[data-news-toast-enabled]');enabled.click();
      day(7).click();day(1).click();
      check(!day(3).disabled&&pressed()==='7,3,1'&&saved.cheeseNewsToast.giftExpireDays.join()==='7,3,1','gift expiry days are picked together');
      [7,3,1].forEach(value=>day(value).click());
      check(pressed()===''&&saved.cheeseNewsToast.giftExpireDays.length===0,'gift expiry can be turned off completely');
      day(3).click();
      const maxRow=document.querySelector('[data-news-toast-max-row]');
      const maxButton=value=>document.querySelector('[data-news-toast-seg="maxMode"] [data-news-toast-value="'+value+'"]');
      check(maxButton('limit').getAttribute('aria-checked')==='true'&&!maxRow.hidden,'limit is the default mode');
      const maxInput=document.querySelector('[data-news-toast-number="max"]');maxInput.value='7';maxInput.dispatchEvent(new Event('change',{bubbles:true}));
      maxButton('unlimited').click();
      check(saved.cheeseNewsToast.max===0&&maxRow.hidden&&maxButton('unlimited').getAttribute('aria-checked')==='true','unlimited not saved');
      maxButton('limit').click();
      check(saved.cheeseNewsToast.max===7&&!maxRow.hidden,'limit did not restore the last count');
      const timeButton=value=>document.querySelector('[data-news-toast-seg="effectMs"] [data-news-toast-value="'+value+'"]');
      const stepRow=document.querySelector('[data-news-toast-stepper]');
      check(!timeButton('1500')&&stepRow.hidden&&timeButton('400').getAttribute('aria-checked')==='true','no 1.5s preset; stepper hidden on preset');
      timeButton('custom').click();
      check(!stepRow.hidden&&saved.cheeseNewsToast.effectCustom===true&&saved.cheeseNewsToast.effectMs===400,'custom keeps the current time');
      document.querySelector('[data-news-toast-step="1"]').click();
      check(saved.cheeseNewsToast.effectMs===450&&document.querySelector('[data-news-toast-step-value]').textContent==='0.45초','plus adds 0.05s');
      document.querySelector('[data-news-toast-step="-1"]').click();document.querySelector('[data-news-toast-step="-1"]').click();
      check(saved.cheeseNewsToast.effectMs===350,'minus subtracts 0.05s');
      timeButton('600').click();
      check(stepRow.hidden&&saved.cheeseNewsToast.effectMs===600&&saved.cheeseNewsToast.effectCustom===false,'preset leaves custom');
      const fire=(el,value)=>{el.value=String(value);el.dispatchEvent(new Event('input',{bubbles:true}));};
      const maxRange=document.querySelector('[data-news-toast-range="max"]'),maxNumber=document.querySelector('[data-news-toast-number="max"]');
      fire(maxRange,9);
      check(saved.cheeseNewsToast.max===9&&maxNumber.value==='9','max slider moves the number');
      maxNumber.value='2';maxNumber.dispatchEvent(new Event('change',{bubbles:true}));
      check(maxRange.value==='2','max number moves the slider');
      const returnRange=document.querySelector('[data-news-toast-range="returnMin"]'),returnNumber=document.querySelector('[data-news-toast-number="returnMin"]');
      fire(returnRange,18);
      check(saved.cheeseNewsToast.returnMin===1440&&returnNumber.value==='1440','return slider reaches 24 hours');
      fire(returnRange,0);
      check(saved.cheeseNewsToast.returnMin===1&&returnNumber.value==='1','return slider reaches 1 minute');
      returnNumber.value='10';returnNumber.dispatchEvent(new Event('change',{bubbles:true}));
      check(CheeseNewsToast.RETURN_STOPS[Number(returnRange.value)]===10,'return number moves the slider');
      timeButton('custom').click();
      fire(document.querySelector('[data-news-toast-time-range]'),900);
      check(saved.cheeseNewsToast.effectMs===900&&document.querySelector('[data-news-toast-step-value]').textContent==='0.90초','effect slider sets the time');
      timeButton('400').click();
      const arrivalButton=value=>document.querySelector('[data-news-toast-seg="arrival"] [data-news-toast-value="'+value+'"]');
      check(arrivalButton('sequence').getAttribute('aria-checked')==='true','sequence is the default arrival');
      arrivalButton('together').click();
      check(saved.cheeseNewsToast.arrival==='together','arrival saved');
      const gapRow=document.querySelector('[data-news-toast-stepper="arrivalGapMs"]');
      check(gapRow.hidden,'gap control hidden for together');
      arrivalButton('sequence').click();
      check(!gapRow.hidden&&gapRow.querySelector('[data-news-toast-step-value]').textContent==='0.30초','gap control shows the default for sequence');
      gapRow.querySelector('[data-news-toast-step="1"]').click();
      check(saved.cheeseNewsToast.arrivalGapMs===350&&saved.cheeseNewsToast.effectCustom===false,'gap plus saves only the gap');
      fire(gapRow.querySelector('[data-news-toast-time-range]'),1000);
      check(saved.cheeseNewsToast.arrivalGapMs===1000&&gapRow.querySelector('[data-news-toast-step="1"]').disabled,'gap slider reaches 1s and locks plus');
      fire(gapRow.querySelector('[data-news-toast-time-range]'),300);
      window.tabCalls=[];const origQuery=chrome.tabs.query,origCreate=chrome.tabs.create,origUpdate=chrome.tabs.update;
      chrome.tabs.create=o=>tabCalls.push(['create',o.url]);chrome.tabs.update=(id,o)=>tabCalls.push(['update',id,o.active]);
      const testButton=document.querySelector('[data-news-toast-test]');
      chrome.tabs.query=(q,cb)=>cb([]);testButton.click();
      check(tabCalls[0]?.[0]==='create'&&tabCalls[0][1].startsWith('https://chzzk.naver.com/')&&saved.cheeseNewsToastTestOpen>0,'no chzzk tab: should open one');
      tabCalls.length=0;delete saved.cheeseNewsToastTest;
      chrome.tabs.query=(q,cb)=>cb([{id:5,active:true,windowId:1}]);testButton.click();
      check(tabCalls.length===0&&saved.cheeseNewsToastTest>0,'visible chzzk tab: only the signal');
      chrome.tabs.query=(q,cb)=>cb([{id:6,active:false,windowId:1}]);testButton.click();
      check(tabCalls[0]?.[0]==='update'&&tabCalls[0][1]===6,'hidden chzzk tab: should move to it');
      chrome.tabs.query=origQuery;chrome.tabs.create=origCreate;chrome.tabs.update=origUpdate;
      enabled.click();
      document.querySelector('[data-tab="all"]').click();
    `);
    await test('multiview tab outline ends with a shortcut that opens multiview',`
      // 왼쪽 메뉴 멀티뷰 탭 아래 목차 맨 끝에 '멀티뷰 열기' 바로가기(머리의 멀티뷰 버튼을 대신 누른다)
      const tab=document.querySelector('[data-tab="multiview"]');
      const outline=tab.nextElementSibling;
      check(outline?.classList.contains('settings-tab-outline'),'multiview tab has no outline');
      const action=outline.lastElementChild;
      check(action.classList.contains('is-action')&&action.dataset.settingsActionLink==='#openMultiviewButton'&&action.textContent==='멀티뷰 열기','multiview shortcut missing or unnamed: '+action.outerHTML);
      let clicked=0;const head=document.getElementById('openMultiviewButton');const count=()=>clicked++;head.addEventListener('click',count);
      action.click();head.removeEventListener('click',count);
      check(clicked===1,'shortcut did not press the multiview button');
    `);
    await test('chat tab outline has a shortcut that opens support stats',`
      // 왼쪽 메뉴 채팅 탭 목차의 바로 실행: 채팅 리캡 → 내 채팅 보관함 → 후원·구독 통계(설정의 열기 버튼을 대신 누른다)
      const outline=document.querySelector('[data-tab="chat"]').nextElementSibling;
      check(outline?.classList.contains('settings-tab-outline'),'chat tab has no outline');
      const actions=[...outline.querySelectorAll('.is-action')].map((a)=>a.dataset.settingsActionLink);
      check(actions.join(',')==='#openChatRecap,#openChatArchive,#openSupportStats','chat shortcuts: '+actions.join(','));
      const action=outline.querySelector('[data-settings-action-link="#openSupportStats"]');
      check(action.textContent==='후원·구독 통계 열기','support shortcut unnamed: '+action.textContent);
      let clicked=0;const source=document.getElementById('openSupportStats');const count=()=>clicked++;source.addEventListener('click',count,true);
      const origCreate=chrome.tabs?.create;if(chrome.tabs)chrome.tabs.create=()=>{};
      action.click();source.removeEventListener('click',count,true);if(chrome.tabs)chrome.tabs.create=origCreate;
      check(clicked===1,'shortcut did not press the support stats button');
    `);
    await test('new badges survive a previously consumed update flag',`
      const tab=document.querySelector('[data-tab="multiview"]');
      const title=document.querySelector('[data-new-feature="multiview-player-controls"]');
      const quality=document.querySelector('[data-new-feature="max-quality-target"]');
      check(tab.classList.contains('has-new-feature')&&tab.querySelector('.settings-tab-new-badge'),'multiview tab NEW badge missing');
      check(title.classList.contains('is-new-feature'),'multiview group NEW badge missing');
      check(quality.classList.contains('is-new-feature'),'new quality target badge missing');
      for (const [id, control] of [
        ['screenshot-action', '[data-screenshot-action]'],
        ['screenshot-name-format', '[data-screenshot-name-format]'],
        ['following-live-auto-expand', '[data-following-live-auto-expand]'],
        ['multiview-track-resize', '[data-multiview-track-resize]'],
        ['multiview-track-memory', '[data-multiview-track-memory]'],
      ]) {
        const item=document.querySelector('[data-new-feature="'+id+'"]');
        check(item?.matches('.settings-item.is-new-feature')&&item.contains(document.querySelector(control)),id+' NEW badge missing');
      }
      tab.click();
      check(tab.classList.contains('has-new-feature'),'NEW badge cleared before settings were viewed');
      document.querySelector('[data-tab="player"]').click();
      check(!tab.classList.contains('has-new-feature'),'multiview NEW badge remained after viewing tab');
    `);
    await test('disclosures preserve feature state, support multiple open groups, and persist',`
      const wheel=document.querySelector('[data-settings-disclosure="wheel-volume"]');
      const overlay=document.querySelector('[data-settings-disclosure="action-overlay"]');
      const before=writes.length;
      check(wheel.getAttribute('aria-expanded')==='false','default must be collapsed');
      check(row('[data-wheel-volume-rightclick]').classList.contains('is-feature-collapsed'),'children not collapsed');
      wheel.click();overlay.click();
      check(wheel.getAttribute('aria-expanded')==='true'&&overlay.getAttribute('aria-expanded')==='true','multiple groups cannot stay open');
      check(wheel.getAttribute('aria-controls').split(' ').every(id=>document.getElementById(id)),'invalid aria-controls');
      check(!document.querySelector('[data-wheel-volume]').checked,'disclosure toggled parent');
      check(document.querySelector('[data-wheel-volume-rightclick]').disabled,'disabled children unlocked');
      check(writes.length===before,'disclosure wrote feature storage');
      const prefs=JSON.parse(localStorage.getItem('cheeseSettingsExpandedFeatures'));
      check(prefs.includes('wheel-volume')&&prefs.includes('action-overlay'),'expanded state not saved');
      const copy=document.implementation.createHTMLDocument('fixture');copy.body.innerHTML=document.body.innerHTML;
      copy.querySelectorAll('.settings-disclosure-button').forEach(el=>el.remove());
      CheeseSettingsUi.createDisclosures(copy,localStorage);
      check(copy.querySelector('[data-settings-disclosure="wheel-volume"]').getAttribute('aria-expanded')==='true','reopen did not restore');
      wheel.click();overlay.click();
    `);
    await test('search temporarily opens matched descendants without changing remembered folds',`
      const wheel=document.querySelector('[data-settings-disclosure="wheel-volume"]');
      const before=localStorage.getItem('cheeseSettingsExpandedFeatures');
      search('우클릭 중에만');
      check(wheel.getAttribute('aria-expanded')==='true','search did not expand');
      check(!row('[data-wheel-volume-rightclick]').classList.contains('is-feature-collapsed'),'search result still collapsed');
      check(wheel.disabled,'search disclosure must not persist a temporary state');
      search('');
      check(wheel.getAttribute('aria-expanded')==='false'&&!wheel.disabled,'search did not restore');
      check(localStorage.getItem('cheeseSettingsExpandedFeatures')===before,'search persisted expansion');
    `);
    await test('collapsed NEW children remain unread until expanded',`
      const button=document.querySelector('[data-settings-disclosure="wheel-volume"]');
      check(button.classList.contains('has-new-setting'),'collapsed new indicator missing');
      document.querySelector('[data-tab="player"]').click();document.querySelector('[data-tab="mixer"]').click();
      check(!saved.cheeseSettingsKnownFeatures.includes('wheel-volume-scope'),'unseen collapsed setting marked read');
      document.querySelector('[data-tab="player"]').click();button.click();document.querySelector('[data-tab="mixer"]').click();
      check(saved.cheeseSettingsKnownFeatures.includes('wheel-volume-scope'),'expanded setting not marked read');
      button.click();
    `);
    await test('tab persistence and explicit destination precedence',`
      document.querySelector('[data-tab="player"]').click();
      check(localStorage.getItem('cheeseSettingsLastTab')==='player','tab not saved');
      check(CheeseSettingsUi.readLastTab(localStorage,['all','player','chat'],'chat')==='chat','URL priority');
      check(CheeseSettingsUi.readLastTab(localStorage,['all','player'],'invalid')==='player','invalid URL fallback');
      check(CheeseSettingsUi.readLastTab({getItem:()=>{throw Error()}},['all','player'],null)==='all','storage failure');
      CheeseSettingsUi.rememberTab({setItem:()=>{throw Error()}},'chat');
    `);
    await test('search shows explicit parent and keeps disabled child values',`
      const before=document.querySelector('[data-wheel-volume-rightclick]').checked;
      search('우클릭 중에만');
      check(shown(row('[data-wheel-volume]')),'missing parent');
      check(row('[data-wheel-volume]').classList.contains('is-search-context'),'parent context');
      check(row('[data-wheel-volume-rightclick]').querySelector('.settings-search-path').textContent.includes('휠로 볼륨 조절'),'missing path');
      check(document.querySelector('[data-wheel-volume-rightclick]').disabled,'disabled child became enabled');
      search('');
      check(document.querySelector('[data-wheel-volume-rightclick]').checked===before,'value changed');
      check(document.querySelector('.settings-tab.is-active').dataset.tab==='player','tab lost after search');
    `);
    await test('old names searchable and unrelated rows actually hidden',`
      search('휠이 먹히는 곳');
      check(shown(row('[data-wheel-volume-scope]')),'alias missing');
      check(!shown(row('[data-volume-pct]')),'unrelated row remains visible');
    `);
    await test('nested parents, duplicate labels, and conditional visibility',`
      search('처음 보는 영상도');
      check(shown(row('[data-vod-chat-graph]'))&&shown(row('[data-vod-chat-graph-auto]')),'nested parents missing');
      search('지연 닫기 시간');
      check(row('[data-comment-ts-click-delay]').querySelector('.settings-search-path').textContent.includes('타임스탬프'),'comment delay wrong parent');
      check(row('[data-chat-recap-click-delay]').querySelector('.settings-search-path').textContent.includes('내 채팅 기록'),'recap delay wrong parent');
      const hidden=row('[data-update-notice-duration]');hidden.hidden=true;search('볼륨');search('');check(hidden.hidden,'availability hidden overwritten');
    `);
    await test('inbox log power long description folds behind info button',`
      search('');
      const r=row('[data-feature="inboxLogPower"]');
      const visible=[...r.querySelectorAll(':scope > label > .settings-item-desc')].map(el=>el.textContent.trim());
      check(visible.length===1&&visible[0]==='치지직 수신함에 통나무파워 내역 탭을 추가합니다.','summary only: '+JSON.stringify(visible));
      const btn=r.querySelector('.settings-item-name [data-settings-info]');
      const panel=r.querySelector('[data-settings-info-panel]');
      check(btn&&panel&&panel.hidden&&panel.querySelectorAll(':scope > .settings-desc-points > span').length===4,'info button and hidden 4-point panel');
      btn.click();
      check(!panel.hidden&&btn.getAttribute('aria-expanded')==='true','info panel did not open');
      btn.click();
      search('보유량 맞추기');
      check(shown(r),'detail text not searchable');
      search('');
    `);
    await test('all branch-labelled options have a parent path',`
      search('└');
      const orphan=[...document.querySelectorAll('.settings-item-name')].filter(el=>{
        const copy=el.cloneNode(true);copy.querySelectorAll('button,.settings-search-path').forEach(n=>n.remove());
        if(!copy.textContent.includes('└'))return false;
        return !el.querySelector('.settings-search-path')?.dataset.settingsParent;
      });
      check(orphan.length===0,'orphan labels: '+orphan.map(el=>el.textContent).join(','));
    `);
    await test('search preserves existing buttons, markup, listeners, and dynamic descriptions',`
      search('');
      // 단어·정규식 줄의 손으로 쓴 (i) 버튼은 채팅 차단 관리 페이지로 옮겼다 — 설명을 접어 만든 (i) 버튼으로 본다.
      window.infoButton=row('[data-open-chat-block="user"]').querySelector('[data-settings-info]');
      window.infoKey=infoButton&&infoButton.dataset.settingsInfo;
      check(infoButton,'info button missing');
      window.infoSvg=infoButton.querySelector('svg');
      let clicked=0;infoButton.addEventListener('click',()=>clicked++);
      for(let i=0;i<5;i++){search('클립');search('');}
      check(document.querySelector('[data-settings-info="'+infoKey+'"]')===infoButton && infoButton.querySelector('svg')===infoSvg,'button or SVG replaced');
      // 하위 옵션 줄의 (i) 버튼(설명을 접어 만든 것)도 검색 뒤 그대로 남아야 한다.
      window.childInfo=document.querySelector('.settings-item-child [data-settings-info]');
      window.childInfoKey=childInfo&&childInfo.dataset.settingsInfo;
      check(childInfo,'child info button missing');
      for(let i=0;i<3;i++){search('클립');search('');}
      check(document.querySelector('[data-settings-info="'+childInfoKey+'"]')===childInfo,'child button replaced');
      check(document.querySelector('[data-settings-info-panel="'+infoKey+'"] b'),'bold markup erased');
      infoButton.click();check(clicked===1&&infoButton.getAttribute('aria-expanded')==='true','listener lost');
      const dynamic=document.querySelector('[data-screenshot-direct-save-desc]');
      dynamic.textContent='업데이트된 저장 설명';search('업데이트된');search('');check(dynamic.textContent==='업데이트된 저장 설명','dynamic text reverted');
    `);
    await test('hidden help participates in search and restores disclosure state',`
      const help=row('[data-vod-chat-graph]').querySelector('.settings-info-panel');
      check(help.hidden,'help initially open');search('반복 문장');check(!help.hidden,'help match not revealed');
      search('');check(help.hidden,'search did not restore help');
      const btn=row('[data-vod-chat-graph]').querySelector('[data-settings-info]');
      btn.click();check(!help.hidden&&btn.getAttribute('aria-expanded')==='true','help click failed');
      search('다른 검색');search('');check(!help.hidden,'user-opened help collapsed');
    `);
    await test('search and tab browsing never write feature values',`
      check(writes.filter(obj=>'cheeseFeatureHidden' in obj).length===featureWrites,'feature storage modified');
      check(document.querySelector('[data-feature="audioMixer"]').checked===false,'stored hidden must render as display off');
      search('없는설정xyz');check(!document.querySelector('[data-settings-search-empty]').hidden,'empty state missing');
      search('');check(document.querySelector('[data-settings-search-empty]').hidden,'empty state not reset');
    `);
    await test('positive display toggles round-trip legacy flags and leave unrelated flags intact',`
      const input=document.querySelector('[data-feature="audioMixer"]');
      check(!input.checked,'legacy true must be display off');
      input.checked=true;input.dispatchEvent(new Event('change',{bubbles:true}));
      check(saved.cheeseFeatureHidden.audioMixer===false,'display on must save hidden false');
      // 재생 속도 버튼은 data-feature 가 아닌 별도 스위치라, 다른 스위치를 저장할 때 빠지면 다음에 기본 숨김으로 돌아간다.
      check(saved.cheeseFeatureHidden.speedButton===false,'speed button flag dropped by another toggle');
      check(document.querySelector('[data-vod-speed-button]')?.checked===true,'speed button switch must stay on');
      const afterOn={...saved.cheeseFeatureHidden};
      // 실시간 따라잡기는 2026-11-28 부터 기본 표시, 라이브 되감기는 기본 숨김.
      check(afterOn.liveSync===false&&afterOn.liveRewind===true,'default hidden values changed');
      check(afterOn.videoFilter===false,'default visible filter changed');
      input.checked=false;input.dispatchEvent(new Event('change',{bubbles:true}));
      check(saved.cheeseFeatureHidden.audioMixer===true,'display off must save hidden true');
      for(const key of Object.keys(afterOn))if(key!=='audioMixer')check(saved.cheeseFeatureHidden[key]===afterOn[key],'unrelated flag changed: '+key);
      const sendButton=document.querySelector('[data-feature="chatHideSendButton"]');
      check(sendButton&&!sendButton.checked,'send-button hiding must default off');
      sendButton.checked=true;sendButton.dispatchEvent(new Event('change',{bubbles:true}));
      check(saved.cheeseFeatureHidden.chatHideSendButton===true,'send-button option did not save');
      sendButton.checked=false;sendButton.dispatchEvent(new Event('change',{bubbles:true}));
      check(saved.cheeseFeatureHidden.chatHideSendButton===false,'send-button option did not turn off');
      const placeholder=document.querySelector('[data-feature="chatHideInputPlaceholder"]');
      check(placeholder&&!placeholder.checked,'placeholder hiding must default off');
      placeholder.checked=true;placeholder.dispatchEvent(new Event('change',{bubbles:true}));
      check(saved.cheeseFeatureHidden.chatHideInputPlaceholder===true,'placeholder option did not save');
      for(const el of document.querySelectorAll('[data-feature-inverted]'))for(const value of [true,false]){
        const old=el.checked;el.checked=CheeseSettingsUi.checkedFromStored(el,value);
        check(CheeseSettingsUi.storedFromChecked(el)===value,'roundtrip failed: '+el.dataset.feature);el.checked=old;
      }
      search('오디오 믹서 숨김');check(shown(row('[data-feature="audioMixer"]')),'old toggle label not searchable');search('');
    `);
    await test('news display toggles unlock their own options without changing stored polarity',`
      const lounge=document.querySelector('[data-feature="loungeNews"]');
      const community=document.querySelector('[data-feature="inboxCommunityNews"]');
      const logPower=document.querySelector('[data-feature="inboxLogPower"]');
      const loungeChildren=[...document.querySelectorAll('[data-feature="loungeNewsDot"], [data-lounge-refresh]')];
      const communityChildren=[...document.querySelectorAll('[data-feature="inboxCommunityNewsDot"], [data-inbox-community-new-tab], [data-inbox-community-refresh]')];
      const logPowerChildren=[document.querySelector('[data-feature="inboxLogPowerDot"]')];
      check(!lounge.checked&&!community.checked&&logPower.checked,'default display states are wrong');
      check(loungeChildren.every(el=>el.disabled)&&communityChildren.every(el=>el.disabled),
        'hidden news options must start locked');
      check(logPowerChildren.every(el=>!el.disabled),'visible log power options must start unlocked');
      const set=(input,checked)=>{input.checked=checked;input.dispatchEvent(new Event('change',{bubbles:true}));};
      set(lounge,true);set(community,true);
      check(saved.cheeseFeatureHidden.loungeNews===false&&saved.cheeseFeatureHidden.inboxCommunityNews===false,
        'display on did not preserve hidden=false');
      check(loungeChildren.every(el=>!el.disabled)&&communityChildren.every(el=>!el.disabled),
        'display on did not unlock refresh and notification options');
      set(logPower,false);
      check(saved.cheeseFeatureHidden.inboxLogPower===true&&logPowerChildren.every(el=>el.disabled),
        'log power display off did not lock its options');
      set(lounge,false);set(community,false);set(logPower,true);
      check(saved.cheeseFeatureHidden.loungeNews===true&&saved.cheeseFeatureHidden.inboxCommunityNews===true&&
        saved.cheeseFeatureHidden.inboxLogPower===false,'display off/on did not preserve legacy flags');
      check(loungeChildren.every(el=>el.disabled)&&communityChildren.every(el=>el.disabled)&&
        logPowerChildren.every(el=>!el.disabled),'child locks did not follow parent display states');
      search('라운지 소식 숨김');check(shown(row('[data-feature="loungeNews"]')),
        'old lounge setting name is no longer searchable');search('');
    `);
    await test('auto-enable modes preserve legacy keys and embed defaults stay independent',`
      const mixer=document.querySelector('[data-mixer-auto-enable]');
      const filter=document.querySelector('[data-video-filter-auto-enable]');
      const embed=document.querySelector('[data-embed-clip-mixer-auto-enable]');
      const selected=group=>group.querySelector('[aria-checked="true"]')?.dataset.autoEnableValue;
      check(selected(mixer)==='always','legacy mixer precedence must prefer always');
      check(selected(filter)==='default','legacy filter default mode not restored');
      check(embed.checked,'legacy embed auto-enable value not restored');
      check(!document.querySelector('[data-mixer-exclude-item]').hidden,'mixer exclusions hidden in always mode');
      check(document.querySelector('[data-video-filter-exclude-item]').hidden,'filter exclusions visible outside always mode');
      mixer.querySelector('[data-auto-enable-value="default"]').click();
      check(saved.cheeseMixerAlwaysOn===false&&saved.cheeseMixerDefaultOn===true,'mixer default mode keys invalid');
      check(document.querySelector('[data-mixer-exclude-item]').hidden,'mixer exclusions remained visible in default mode');
      mixer.querySelector('[data-auto-enable-value="off"]').click();
      check(saved.cheeseMixerAlwaysOn===false&&saved.cheeseMixerDefaultOn===false,'mixer off mode keys invalid');
      filter.querySelector('[data-auto-enable-value="always"]').click();
      check(saved.cheeseVideoFilterAlwaysOn===true&&saved.cheeseVideoFilterDefaultOn===false,'filter always mode keys invalid');
      check(selected(filter)==='always','filter selected state not reflected');
      check(document.querySelector('[data-video-filter-exclude-item]').hidden,'empty filter exclusions visible in always mode');
      check(!shown(document.querySelector('[data-settings-disclosure="filter-exclusions"]')),'empty filter disclosure button visible');
      embed.checked=false;embed.dispatchEvent(new Event('change',{bubbles:true}));
      check(saved.cheeseEmbedClipMixerAlwaysOn===false&&saved.cheeseEmbedClipMixerDefaultOn===false,'embed mixer off mode keys invalid');
      embed.checked=true;embed.dispatchEvent(new Event('change',{bubbles:true}));
      check(saved.cheeseEmbedClipMixerAlwaysOn===true&&saved.cheeseEmbedClipMixerDefaultOn===false,'embed mixer on mode keys invalid');
      const presetEnabled=document.querySelector('[data-embed-clip-default-preset-enabled]');
      const gainEnabled=document.querySelector('[data-embed-clip-default-gain-enabled]');
      const embedPresetRow=row('[data-settings-embed-mixer-preset]');
      const embedGainRow=row('[data-embed-clip-default-gain-range]');
      check(!presetEnabled.checked&&embedPresetRow.classList.contains('is-locked'),'disabled embed default preset remained editable');
      check(gainEnabled.checked&&!embedGainRow.classList.contains('is-locked'),'enabled embed default gain was locked');
      presetEnabled.checked=true;presetEnabled.dispatchEvent(new Event('change',{bubbles:true}));
      check(saved.cheeseEmbedClipMixerDefaultPresetEnabled===true&&!embedPresetRow.classList.contains('is-locked'),'embed preset enable did not unlock its value');
      gainEnabled.checked=false;gainEnabled.dispatchEvent(new Event('change',{bubbles:true}));
      check(saved.cheeseEmbedClipMixerDefaultGainEnabled===false&&embedGainRow.classList.contains('is-locked'),'embed gain disable did not lock its value');
      // 사이드바 항목 스위치는 '켜면 보임', 저장값은 숨김(true). 위치는 둘이 함께 쓰므로 둘 다 숨겨야 잠근다.
      const mvHidden=document.querySelector('[data-feature="sbMultiview"]');
      const scHidden=document.querySelector('[data-feature="sbShortcuts"]');
      const mvPositionRow=row('[data-sidebar-multiview-position]');
      const setHidden=(input,v)=>{input.checked=!v;input.dispatchEvent(new Event('change',{bubbles:true}));};
      setHidden(mvHidden,false);setHidden(scHidden,false);
      check(!mvPositionRow.classList.contains('is-locked')&&!mvPositionRow.querySelector('[data-sidebar-multiview-position-value="top"]').disabled,'visible sidebar multiview locked its position');
      // 모든 항목 스위치: 켜짐 = 저장값 false(보임), 끄면 true(숨김) — 저장값의 뜻은 예전과 같다.
      for(const key of ['sbLives','sbClips','sbCategory','sbSchedule','sbFollowing','sbCheezefarm','sbFollow','sbPopularCategory','sbBroadcastSchedule','sbPartner','sbServices','sbMultiview','sbShortcuts']){
        const input=document.querySelector('[data-feature="'+key+'"]');
        setHidden(input,true);check(saved.cheeseFeatureHidden[key]===true,key+' off did not store hidden');
        setHidden(input,false);check(saved.cheeseFeatureHidden[key]===false,key+' on did not store visible');
      }
      // 팔로잉 목록을 끄면 하위 셋이 잠긴다. 복구는 전용 팔로잉 목록을 쓰면 계속 필요해 잠그지 않는다.
      const followInput=document.querySelector('[data-feature="sbFollow"]');
      const customInput=document.querySelector('[data-feature="sbFollowCustom"]');
      const customWas=customInput.checked;
      const lockedKeys=()=>['sbFollowOffline','sbFollowAutoExpand','sbFollowRecover'].filter((k)=>row('[data-feature="'+k+'"]').classList.contains('is-locked')&&document.querySelector('[data-feature="'+k+'"]').disabled).join();
      const setChecked=(input,v)=>{input.checked=v;input.dispatchEvent(new Event('change',{bubbles:true}));};
      setChecked(customInput,false);
      check(lockedKeys()==='','visible follow list locked children '+lockedKeys());
      // 피버타임 표시는 전용 팔로잉 목록을 꺼 두면 잠기고, 처음에는 꺼져 있다.
      const feverInput=document.querySelector('[data-feature="sbFollowCustomFever"]');
      check(!feverInput.checked&&feverInput.disabled&&row('[data-feature="sbFollowCustomFever"]').classList.contains('is-locked'),'fever badge should start off and lock with the custom list');
      setHidden(followInput,true);
      check(lockedKeys()==='sbFollowOffline,sbFollowAutoExpand,sbFollowRecover','hidden follow list did not lock children '+lockedKeys());
      setChecked(customInput,true);
      check(lockedKeys()==='sbFollowOffline,sbFollowAutoExpand','custom follow should keep recovery editable '+lockedKeys());
      check(!feverInput.disabled,'fever badge stayed locked');
      setChecked(feverInput,true);check(saved.cheeseFeatureHidden.sbFollowCustomFever===true,'fever badge not saved');
      setHidden(followInput,false);setChecked(customInput,customWas);
      check(lockedKeys()==='','children stayed locked '+lockedKeys());
      setHidden(mvHidden,true);
      check(!mvPositionRow.classList.contains('is-locked'),'position locked while sidebar shortcuts still visible');
      setHidden(scHidden,true);
      check(mvPositionRow.classList.contains('is-locked')&&mvPositionRow.querySelector('[data-sidebar-multiview-position-value="top"]').disabled,'hiding both multiview and shortcuts did not lock their position');
      // 확장 바로가기를 숨기면 '└ 메뉴에 넣을 페이지'가 잠긴다.
      const scPagesRow=row('[data-sidebar-shortcut-pages]');
      check(scPagesRow.classList.contains('is-locked')&&scPagesRow.querySelector('[data-sidebar-shortcut-page="chatBlock"]').disabled,'hidden sidebar shortcuts did not lock its page toggles');
      setHidden(mvHidden,false);setHidden(scHidden,false);
      check(!scPagesRow.classList.contains('is-locked'),'visible sidebar shortcuts kept its page toggles locked');
      // 페이지 스위치: 기본은 멀티뷰만 꺼짐, 끈 것만 저장한다.
      const scPage=(id)=>scPagesRow.querySelector('[data-sidebar-shortcut-page="'+id+'"]');
      check(!scPage('multiview').checked&&scPage('chatBlock').checked&&scPagesRow.querySelectorAll('[data-sidebar-shortcut-page]').length===10,'sidebar shortcut page defaults wrong');
      scPage('watchTime').checked=false;scPage('watchTime').dispatchEvent(new Event('change',{bubbles:true}));
      check(JSON.stringify(saved.cheeseSidebarShortcutOff)===JSON.stringify(['multiview','watchTime']),'sidebar shortcut off list not saved '+JSON.stringify(saved.cheeseSidebarShortcutOff));
      scPage('multiview').checked=true;scPage('multiview').dispatchEvent(new Event('change',{bubbles:true}));
      check(JSON.stringify(saved.cheeseSidebarShortcutOff)===JSON.stringify(['watchTime']),'turning multiview on did not drop it from off list '+JSON.stringify(saved.cheeseSidebarShortcutOff));
      // 맨 위 메뉴 순서의 멀티뷰 칸은 확장 바로가기와 함께 쓴다(이름으로 알린다).
      document.querySelector('[data-sidebar-multiview-position-value="top"]').click();
      check(document.querySelector('[data-sidebar-top-menu-order] [data-id="multiview"] .cf-fav-order-name')?.textContent==='멀티뷰·확장 바로가기','shared top menu slot label wrong');
      document.querySelector('[data-sidebar-multiview-position-value="services"]').click();
      // 머리 '바로가기' 단추: 머리에 따로 있는 멀티뷰·재생목록과 설정 자신은 빼고 펼친다.
      const scButton=document.getElementById('openShortcutsButton');
      const scMenu=document.getElementById('settingsShortcutsMenu');
      scButton.click();
      const headerPages=[...scMenu.querySelectorAll('[data-shortcut-page]')].map((b)=>b.dataset.shortcutPage).join();
      check(!scMenu.hidden&&scButton.getAttribute('aria-expanded')==='true'&&headerPages==='abLoop,chatRecap,chatArchive,chatBlock,logPower,supportStats,watchTime','header shortcuts menu wrong '+headerPages);
      document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
      check(scMenu.hidden&&scButton.getAttribute('aria-expanded')==='false','Escape did not close header shortcuts menu');
      // 맨 위 메뉴 순서: 멀티뷰는 맨 위 메뉴에 둘 때만 목록에, 숨긴 항목은 흐리게, 화살표로 옮겨 저장
      const topOrder=document.querySelector('[data-sidebar-top-menu-order]');
      const topIds=()=>[...topOrder.querySelectorAll('.cf-fav-order-item')].map(li=>li.dataset.id).join();
      // 백업 시험이 넣어 둔 값(맨 위 메뉴·사용자 순서)에서 기본으로 돌려 놓고 시작한다.
      document.querySelector('[data-sidebar-multiview-position-value="services"]').click();
      document.querySelector('[data-sidebar-top-menu-order-reset]').click();
      check(topIds()==='lives,clips,category,schedule,following,leaderboard,fever,cheezefarm','default top menu should place leaderboard under following and fever above cheezefarm '+topIds());
      const feverMenu=document.querySelector('[data-sidebar-fever-menu]'),feverPopover=document.querySelector('[data-sidebar-fever-popover]');
      const leaderboardPopover=document.querySelector('[data-sidebar-leaderboard-popover]');
      check(leaderboardPopover.checked&&feverMenu.checked&&feverPopover.checked&&!feverPopover.disabled&&
        document.querySelector('[data-sidebar-leaderboard-position-value="top"]').getAttribute('aria-checked')==='true','leaderboard and fever defaults wrong');
      const sidebarRows=[...document.querySelectorAll('.settings-item')];
      const rowAt=selector=>sidebarRows.indexOf(document.querySelector(selector).closest('.settings-item'));
      check(rowAt('[data-sidebar-fever-menu]')===rowAt('[data-sidebar-leaderboard-highlight]')+1&&rowAt('[data-sidebar-fever-popover]')===rowAt('[data-sidebar-fever-menu]')+1,'fever settings should follow the leaderboard preview settings');
      const groupOf=selector=>{const group=document.querySelector(selector).closest('.settings-group');return group.dataset.panel+':'+group.getAttribute('aria-label');};
      check(['[data-sidebar-schedule-popover]','[data-sidebar-leaderboard-highlight]','[data-sidebar-fever-popover]'].every(s=>groupOf(s)==='sidebar:사이드바 미리보기')&&
        ['[data-fever-now-follow-filter]','[data-fever-now-hold]'].every(s=>groupOf(s)==='liveFollowing:피버타임 모아보기 페이지')&&groupOf('[data-feature="sidebar"]')==='sidebar:사이드바 배치','sidebar previews and fever page settings should have their own groups');
      const sidebarOff=document.querySelector('[data-feature="sidebar"]');
      sidebarOff.checked=true;sidebarOff.dispatchEvent(new Event('change',{bubbles:true}));
      check(document.querySelector('[data-sidebar-schedule-popover]').disabled,'sidebar previews should lock while the sidebar is hidden');
      const lockLook=()=>['사이드바 미리보기','사이드바 항목','팔로우 채널 갱신'].map(label=>{const group=document.querySelector('.settings-group[aria-label="'+label+'"]'),notice=group.querySelector('[data-sidebar-lock-notice]');
        const body=[...group.children].filter(el=>!el.matches('.settings-group-title,.settings-notice'));return [notice.hidden,notice.previousElementSibling.matches('.settings-group-title'),body.every(el=>getComputedStyle(el).opacity==='0.5')].join();}).join('|');
      check(lockLook()===Array(3).fill('false,true,true').join('|'),'locked sidebar groups should tell why and look dimmed '+lockLook());
      sidebarOff.checked=false;sidebarOff.dispatchEvent(new Event('change',{bubbles:true}));
      check(!document.querySelector('[data-sidebar-schedule-popover]').disabled&&!document.querySelector('[data-sidebar-leaderboard-highlight]').disabled,'sidebar previews should unlock with the sidebar');
      check(lockLook()===Array(3).fill('true,true,false').join('|'),'unlocked sidebar groups should hide the notice '+lockLook());
      document.querySelector('[data-sidebar-leaderboard-position-value="services"]').click();
      feverMenu.checked=false;feverMenu.dispatchEvent(new Event('change',{bubbles:true}));
      check(saved.cheeseSidebarLeaderboardPosition==='services'&&saved.cheeseSidebarFeverMenu===false&&topIds()==='lives,clips,category,schedule,following,cheezefarm','top menu order should list native items only '+topIds());
      document.querySelector('[data-sidebar-multiview-position-value="top"]').click();
      check(saved.cheeseSidebarMultiviewPosition==='top'&&topIds().endsWith(',multiview'),'top position should add multiview to the order list '+topIds());
      topOrder.querySelector('[data-id="multiview"] button[data-dir="up"]').click();
      check(topIds()==='lives,clips,category,schedule,following,multiview,cheezefarm'&&JSON.stringify(saved.cheeseSidebarTopMenuOrder)===JSON.stringify(['lives','clips','category','schedule','following','leaderboard','fever','multiview','cheezefarm','services']),'top menu arrow move did not save '+JSON.stringify(saved.cheeseSidebarTopMenuOrder));
      const clipsHidden=document.querySelector('[data-feature="sbClips"]');
      clipsHidden.checked=false;clipsHidden.dispatchEvent(new Event('change',{bubbles:true}));
      check(topOrder.querySelector('[data-id="clips"]').classList.contains('is-hidden'),'hidden top menu item not dimmed');
      clipsHidden.checked=true;clipsHidden.dispatchEvent(new Event('change',{bubbles:true}));
      document.querySelector('[data-sidebar-multiview-position-value="services"]').click();
      topOrder.querySelector('[data-id="lives"] button[data-dir="down"]').click();
      check(JSON.stringify(saved.cheeseSidebarTopMenuOrder)===JSON.stringify(['clips','lives','category','schedule','following','leaderboard','fever','multiview','cheezefarm','services']),'reorder without multiview lost its slot '+JSON.stringify(saved.cheeseSidebarTopMenuOrder));
      // 리더보드도 맨 위 메뉴에 둘 때만 목록에. 멀티뷰·리더보드가 함께 숨어 있어도 둘의 자리가 남는다.
      document.querySelector('[data-sidebar-leaderboard-position-value="top"]').click();
      check(saved.cheeseSidebarLeaderboardPosition==='top'&&topIds()==='clips,lives,category,schedule,following,leaderboard,cheezefarm','top position should add leaderboard to the order list '+topIds());
      for(let i=0;i<3;i+=1)topOrder.querySelector('[data-id="leaderboard"] button[data-dir="up"]').click();
      check(JSON.stringify(saved.cheeseSidebarTopMenuOrder)===JSON.stringify(['clips','lives','leaderboard','fever','multiview','category','schedule','following','cheezefarm','services']),'leaderboard move lost multiview slot '+JSON.stringify(saved.cheeseSidebarTopMenuOrder));
      document.querySelector('[data-sidebar-leaderboard-position-value="services"]').click();
      check(saved.cheeseSidebarLeaderboardPosition==='services'&&!topIds().includes('leaderboard'),'leaderboard should leave the order list');
      topOrder.querySelector('[data-id="clips"] button[data-dir="down"]').click();
      check(JSON.stringify(saved.cheeseSidebarTopMenuOrder)===JSON.stringify(['lives','leaderboard','fever','multiview','clips','category','schedule','following','cheezefarm','services']),'reorder lost hidden slots '+JSON.stringify(saved.cheeseSidebarTopMenuOrder));
      document.querySelector('[data-sidebar-top-menu-order-reset]').click();
      check(JSON.stringify(saved.cheeseSidebarTopMenuOrder)===JSON.stringify(['lives','clips','category','schedule','following','leaderboard','fever','cheezefarm','multiview','services']),'top menu reset failed');
      // 서비스 바로가기도 묶었을 때만 목록에. 표시 스위치를 끄면 흐리게 보이고 모양 단추는 잠긴다.
      // 피버타임은 항목을 켰을 때만 목록에. 미리보기는 항목의 하위 설정이다.
      check(feverPopover.checked&&feverPopover.disabled&&!topIds().includes('fever'),'turning fever menu off should lock its preview');
      feverMenu.checked=true;feverMenu.dispatchEvent(new Event('change',{bubbles:true}));
      check(saved.cheeseSidebarFeverMenu===true&&topIds().includes(',fever,cheezefarm')&&!feverPopover.disabled,'fever menu should join the order list '+topIds());
      feverPopover.checked=false;feverPopover.dispatchEvent(new Event('change',{bubbles:true}));
      check(saved.cheeseSidebarFeverPopover===false,'fever preview not saved');
      feverMenu.checked=false;feverMenu.dispatchEvent(new Event('change',{bubbles:true}));
      check(saved.cheeseSidebarFeverMenu===false&&!topIds().includes('fever'),'fever should leave the order list');
      const servicesMode=value=>document.querySelector('[data-sidebar-services-mode-value="'+value+'"]');
      servicesMode('group').click();
      check(saved.cheeseSidebarServicesMode==='group'&&topIds().endsWith(',services'),'grouped services should join the order list '+topIds());
      const servicesShown=document.querySelector('[data-feature="sbServices"]');
      servicesShown.checked=false;servicesShown.dispatchEvent(new Event('change',{bubbles:true}));
      check(servicesMode('open').disabled&&topOrder.querySelector('[data-id="services"]').classList.contains('is-hidden'),'hidden services should lock its mode');
      servicesShown.checked=true;servicesShown.dispatchEvent(new Event('change',{bubbles:true}));
      check(!servicesMode('open').disabled,'services mode should unlock');
      servicesMode('open').click();
      check(saved.cheeseSidebarServicesMode==='open'&&!topIds().includes('services'),'services should leave the order list');
      search('비디오 필터 기본 켜짐');
      check(shown(row('[data-video-filter-auto-enable]')),'legacy auto-enable name not searchable');
      search('');
    `);
    await test('maximum quality target defaults, persists, and follows parent availability',`
      search('');document.querySelector('[data-tab="player"]').click();
      const parent=document.querySelector('[data-max-quality]');
      const trigger=document.querySelector('[data-max-quality-target]');
      const label=document.querySelector('[data-max-quality-target-label]');
      const respect=document.querySelector('[data-max-quality-respect]');
      check(label.textContent==='최고 화질','missing target did not default to highest');
      check(trigger.disabled&&respect.disabled,'children enabled while parent off');
      parent.checked=true;parent.dispatchEvent(new Event('change',{bubbles:true}));
      check(!trigger.disabled&&!respect.disabled,'children stayed locked');
      row('[data-max-quality-target]').scrollIntoView({block:'center'});
      trigger.click();
      check(trigger.getAttribute('aria-expanded')==='true','target popover did not open');
      const listRect=document.querySelector('[data-max-quality-target-list]').getBoundingClientRect();
      check(listRect.top>=0&&listRect.bottom<=innerHeight,'target popover clipped by viewport');
      document.querySelector('[data-max-quality-target-list] [data-value="720"]').click();
      check(saved.cheeseMaxQualityTarget==='720'&&label.textContent==='720p','target was not saved');
      parent.checked=false;parent.dispatchEvent(new Event('change',{bubbles:true}));
      check(trigger.disabled&&respect.disabled&&saved.cheeseMaxQualityTarget==='720','parent off erased target or left child enabled');
      search('최대 화질');
      check(row('[data-max-quality-target]').querySelector('.settings-search-path').dataset.settingsParent.includes('최대 화질 자동 고정'),'target search path missing parent');
      search('');
    `);
    await test('preset popover still opens after repeated searches',`
      document.querySelector('[data-tab="mixer"]').click();
      const enabled=document.querySelector('[data-mixer-global-default-enabled]');
      if(!enabled.checked){enabled.checked=true;enabled.dispatchEvent(new Event('change',{bubbles:true}));}
      document.querySelector('[data-global-default-picker="audio"] [data-global-default-trigger]').click();
      check(document.querySelector('[data-global-default-picker="audio"] [data-global-default-trigger]').getAttribute('aria-expanded')==='true','preset did not open');
    `);
    await evaluate(`search('');document.querySelector('[data-tab="player"]').click();
      window.disclosureBefore=document.querySelector('[data-settings-disclosure="wheel-volume"]').getAttribute('aria-expanded');
      document.querySelector('[data-settings-disclosure="wheel-volume"]').focus();`);
    await command('Input.dispatchKeyEvent',{type:'keyDown',key:' ',code:'Space',windowsVirtualKeyCode:32});
    await command('Input.dispatchKeyEvent',{type:'keyUp',key:' ',code:'Space',windowsVirtualKeyCode:32});
    await test('native keyboard activation opens disclosure without toggling the feature',`
      check(document.querySelector('[data-settings-disclosure="wheel-volume"]').getAttribute('aria-expanded')!==disclosureBefore,'Space did not activate');
      check(!document.querySelector('[data-wheel-volume]').checked,'Space toggled parent feature');
    `);
    await evaluate('search("우클릭 중에만")');
    for(const [width,height,tabView] of [[420,600,false],[788,600,false],[1280,900,true],[390,844,true]]){
      await command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
      await evaluate(`document.documentElement.classList.toggle('settings-tab-view',${tabView});document.documentElement.style.setProperty('--settings-popup-w','${width}px')`);
      if(tabView && width<=640){
        await evaluate(`{
          const tabs=document.querySelector('.settings-tabs').getBoundingClientRect();
          const panels=document.querySelector('.settings-panels').getBoundingClientRect();
          check(panels.top>=tabs.bottom,'narrow tabs must sit above panels');
          check(panels.width>=document.documentElement.clientWidth-34,'narrow panel must use available width excluding scrollbar and padding');
          check(tabs.height<70,'horizontal tabs must not consume panel height');
        }`);
      }
      const overflow=await evaluate(`[...document.querySelectorAll('.settings-item:not(.is-search-hidden) .settings-item-name,.settings-search-path:not([hidden])')].filter(el=>el.getClientRects().length).filter(el=>el.scrollWidth>el.clientWidth+2 && getComputedStyle(el).display!=='inline').map(el=>el.textContent)`);
      assert.deepEqual(overflow,[]);
      const shot=await command('Page.captureScreenshot',{format:'png'});
      writeFileSync(join(tmpdir(),`cheese-settings-ui-${width}.png`),Buffer.from(shot.data,'base64'));
    }
    await command('Emulation.setDeviceMetricsOverride',{width:500,height:600,deviceScaleFactor:1,mobile:false});
    await evaluate(`document.documentElement.classList.remove('settings-tab-view');document.documentElement.style.setProperty('--settings-popup-w','500px');search('');document.querySelector('[data-tab="player"]').click();`);
    for(const open of [false,true]){
      await evaluate(`{
        const button=document.querySelector('[data-settings-disclosure="wheel-volume"]');
        if((button.getAttribute('aria-expanded')==='true')!==${open})button.click();
        row('[data-wheel-volume]').scrollIntoView({block:'start'});
      }`);
      const shot=await command('Page.captureScreenshot',{format:'png'});
      writeFileSync(join(tmpdir(),`cheese-settings-disclosure-${open?'open':'closed'}.png`),Buffer.from(shot.data,'base64'));
    }
    await test('new settings and watch-time data export and import safely',`
      const exportPayload=async selector=>{
        const before=downloadedBlobs.length;
        document.querySelector(selector).click();
        for(let i=0;i<30&&downloadedBlobs.length===before;i++)await new Promise(resolve=>setTimeout(resolve,10));
        check(downloadedBlobs.length===before+1,'export did not produce a file: '+selector);
        return JSON.parse(await downloadedBlobs[before].text());
      };
      // 피버타임: 줄 표시와 '알릴 채널'은 내보내고, 확인 상태는 내보내지 않는다.
      saved.cheeseFeverTimeState={v:2,at:1,channels:{},rounds:{}};saved.cheeseFeverTimeCheck={at:1};
      const regular=await exportPayload('[data-settings-export]');
      const full=await exportPayload('[data-settings-export-full]');
      check(JSON.stringify(regular.appearance.multiviewChatSize)==='{"w":430,"h":320,"topH":240}','settings export omitted multiview chat size');
      check(JSON.stringify(full.appearance.multiviewChatSize)==='{"w":430,"h":320,"topH":240}','full backup omitted multiview chat size');
      check(JSON.stringify(regular.settings.cheeseMultiviewChatSize)==='{"w":430,"h":320,"topH":240}',
        'settings export omitted cross-origin multiview chat size');
      check(JSON.stringify(full.settings.cheeseMultiviewChatSize)==='{"w":430,"h":320,"topH":240}',
        'full backup omitted cross-origin multiview chat size');
      check(!Object.hasOwn(regular.appearance,'watchTimeChartType')&&
        !Object.hasOwn(full.appearance,'watchTimeChartType'),'removed chart preference is still exported');
      check(!regular.userData&&!Object.hasOwn(regular.settings,'cheeseWatchTimeDays'),
        'settings-only export included watch-time history');
      check(!Object.hasOwn(regular.settings,'cheesePlaylists'),
        'settings-only export included playlist contents');
      check(full.userData?.storage?.cheesePlaylists?.lists?.[0]?.name==='테스트 목록'&&
        full.userData.storage.cheesePlaylists.lists[0].items[0].thumb==='',
        'full backup omitted or failed to sanitize playlists');
      check(full.userData?.storage?.cheeseWatchTimeDays?.[0]==='2026-10-13'&&
        full.userData.storage['cheeseWatchTime:2026-10-13']?.['-|aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa|l']===3600&&
        full.userData.storage.cheeseWatchTimeChannels?.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa?.name==='테스트 채널',
        'full backup omitted watch-time history or channel metadata');
      for(const exported of [regular,full]){
        check(exported.settings.cheeseFeatureHidden?.sbFollowCustomFever===true&&exported.settings.cheeseNewsToast?.feverTarget==='all'&&
          !JSON.stringify(exported).includes('cheeseFeverTime'),'fever settings missing or fever state leaked into export');
        check(exported.settings.cheeseWatchTime===true&&exported.settings.cheeseChatTimeSize===90&&
          exported.settings.cheeseChatTimeSeekOffset===5&&exported.settings.cheeseChatDonationTools==='hide-text'&&
          exported.settings.cheeseSidebarWidth===300&&exported.settings.cheesePlayerButtonCompact?.[0]==='audioMixer'&&
          exported.settings.cheeseMultiviewLogPower===false&&exported.settings.cheeseVodRoleChatEnabled===true,
          'new settings missing from export');
        check(exported.settings.cheeseFeatureHidden?.chatHideSendButton===false,'send-button option missing from backup');
        check(exported.settings.cheeseFollowingGroupFilterSelected==='custom:group-1'&&
          exported.settings.cheesePlaylistPanelRect?.width===420&&
          exported.settings.cheeseChzzkPlaylistPanelCollapsed===true,
          'playlist panel or following filter state missing from export');
        // 사이드바 두 키는 앞 시험(맨 위 메뉴 순서)이 값을 바꾸므로 들어 있는지만 본다.
        check(exported.settings.cheeseVideoSearchOptions?.sort==='DATE_DESC'&&exported.settings.cheeseSyncAdaptive===false&&
          Object.hasOwn(exported.settings,'cheeseSidebarMultiviewPosition')&&Array.isArray(exported.settings.cheeseSidebarTopMenuOrder),
          '1.64.0 settings missing from export');
        check(exported.settings.cheeseFollowingChannelTools===false&&exported.settings.cheeseFollowingChannelView?.sort==='oldest',
          'following channel tab settings missing from export');
        check(exported.settings.cheeseFeatureHidden?.chatHideInputPlaceholder===true,'placeholder option missing from backup');
        check(exported.settings.cheeseFeatureHidden?.vodLocalChat===true,'local replay chat option missing from backup');
        check(exported.settings.cheeseMultiviewQuickPosition?.width===640,'multiview panel geometry missing from export');
        check(exported.settings.cheeseMultiviewMainBorder===false,'main border setting missing from export');
        check(exported.settings.cheeseMultiviewSetupSortBySource?.following==='name-desc','setup source sort missing from export');
        check(exported.settings.cheeseMultiviewRememberSetupSort===true,'setup sort preference missing from export');
        check(exported.settings.cheeseMultiviewLiveCatchUpLimit===6,
          'catch-up limit missing from export');
        check(exported.settings.cheeseMultiviewTrackResize===true&&
          exported.settings.cheeseMultiviewTrackMemory==='layout'&&
          exported.settings.cheeseMultiviewTrackSizes?.['right-3']?.columns?.[0]===300,
          'multiview track settings or saved sizes missing from export');
        check(exported.settings.cheeseScreenshotAction==='copy'&&
          exported.settings.cheeseScreenshotNameFormat==='{채널}_{날짜}',
          'screenshot options missing from export');
        check(exported.settings.cheeseLiveTagFiltersDisabled?.[0]==='game'&&
          exported.settings.cheeseFollowingLiveAutoExpand===true,
          'live-filter or following options missing from export');
        check(exported.settings.cheeseMultiviewSetupOptions?.mainHighQuality===true&&
          exported.settings.cheeseMultiviewSetupOptions?.startWithoutChat===false&&
          exported.settings.cheeseMultiviewSetupOptions?.startMainMuted===true&&
          exported.settings.cheeseMultiviewSetupOptions?.startMainVolume===0.37,
          'multiview setup options missing from export');
        for(const key of ['cheeseMultiviewBadgeChatButton','cheeseMultiviewBadgeChatHideEmptyButton',
          'cheeseMultiviewChatHighlight',
          'cheeseMultiviewBadgeChatHidePopupBackground','cheeseMultiviewBadgeChatHidePopupBorder',
          'cheeseMultiviewBadgeChatHidePopupTime','cheeseMultiviewBadgeChatRoleBadgesOnly',
          'cheeseMultiviewBadgeChatKeepPopupOpen','cheeseMultiviewBadgeChatPillGlowEnabled',
          'cheeseMultiviewBadgeChatCompactPill','cheeseMultiviewBadgeChatHidePillButton'])
          check(Object.hasOwn(exported.settings,key),key+' missing from settings/full backup export');
      }
      const payload={format:'chzzk-platter-settings',schemaVersion:1,settings:{cheeseMasterEnabled:true,
        cheeseMultiviewQuickPosition:{left:30,top:40,width:700,height:420},
        cheeseFeatureHidden:{...saved.cheeseFeatureHidden,chatHideSendButton:true,chatHideInputPlaceholder:false,vodLocalChat:false},
        cheeseMultiviewMainBorder:true,
        cheeseFollowingGroupFilterSelected:'fav',
        cheesePlaylistPanelRect:{left:50,top:60,width:500,height:null},
        cheeseChzzkPlaylistPanelCollapsed:false,
        cheeseVideoSearchOptions:{sort:'PLAY_COUNT_DESC',playTime:'OVER_3_HOURS',period:'ALL'},
        cheeseSyncAdaptive:true,
        cheeseSidebarMultiviewPosition:'services',
        cheeseSidebarTopMenuOrder:['clips','lives','category','schedule','following','cheezefarm','multiview'],
        cheeseFollowingChannelTools:true,
        cheeseFollowingChannelView:{sort:'name-desc'},
        cheeseMultiviewSetupSortBySource:{following:'name-asc'},cheeseMultiviewRememberSetupSort:false,
        cheeseMultiviewSetupOptions:{mainHighQuality:false,startWithoutChat:true,startMainMuted:false,startMainVolume:0.62},
        cheeseMultiviewLiveCatchUpLimit:4},appearance:{multiviewChatSize:{w:720,h:180,topH:210}}};
      Object.assign(payload.settings, {
        cheeseMultiviewTrackResize:false,
        cheeseMultiviewTrackMemory:'session',
        cheeseMultiviewTrackSizes:{'grid-2x2':{columns:[400,500],rows:[250,300]}},
        cheeseScreenshotAction:'save',
        cheeseScreenshotNameFormat:'{제목}_{시각}',
        cheeseWatchTime:false,
        cheeseChatTimeSize:95,
        cheeseChatTimeSeekOffset:10,
        cheeseChatDonationTools:'hide-buttons',
        cheeseSidebarWidth:320,
        cheesePlayerButtonCompact:['videoFilter'],
        cheeseMultiviewLogPower:true,
        cheeseVodRoleChatEnabled:false,
        cheeseLiveTagFiltersDisabled:['Game'],
        cheeseFollowingLiveAutoExpand:false,
        cheeseNewsToast:{enabled:true,feverTarget:'groups',feverGroups:['g1','g1',7]},
      });
      payload.appearance.watchTimeChartType={main:'bar',detail:'line'};
      payload.userData={storage:{cheeseWatchTimeDays:['2026-10-12'],
        cheesePlaylists:{v:1,lists:[{id:'playlist02',name:'복원 목록',items:[],createdAt:1,updatedAt:1}]},
        'cheeseWatchTime:2026-10-12':{'-|aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa|v':1800},
        cheeseWatchTimeChannels:{'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa':{name:'복원 채널',image:'',verified:true,at:2}}}};
      payload.settings.cheeseMultiviewChatPopoutMode='platter';
      const input=document.querySelector('[data-settings-import-file]');
      Object.defineProperty(input,'files',{configurable:true,value:[new File([JSON.stringify(payload)],'settings.json',{type:'application/json'})]});
      input.dispatchEvent(new Event('change',{bubbles:true}));
      await new Promise(resolve=>setTimeout(resolve,50));
      const imported=JSON.parse(localStorage.getItem('cheeseMultiviewChatSize'));
      check(imported.w===720&&imported.h===320&&imported.topH===210,
        'chat size and top-video height were not imported safely');
      check(saved.cheeseMultiviewChatSize?.w===720&&saved.cheeseMultiviewChatSize?.topH===210,
        'imported chat size did not reach extension storage');
      check(saved.cheeseMultiviewLiveCatchUpLimit===4,'catch-up limit was not imported');
      check(saved.cheeseNewsToast?.feverTarget==='groups'&&saved.cheeseNewsToast.feverGroups.join()==='g1','fever targets were not imported safely');
      check(saved.cheeseMultiviewTrackResize===false&&saved.cheeseMultiviewTrackMemory==='session'&&
        saved.cheeseMultiviewTrackSizes?.['grid-2x2']?.rows?.[1]===300,
        'multiview track settings or saved sizes were not imported');
      check(saved.cheeseScreenshotAction==='save'&&saved.cheeseScreenshotNameFormat==='{제목}_{시각}',
        'screenshot options were not imported');
      check(saved.cheeseWatchTime===false&&saved.cheeseChatTimeSize===95&&
        saved.cheeseChatTimeSeekOffset===10&&saved.cheeseChatDonationTools==='hide-buttons'&&
        saved.cheeseSidebarWidth===320&&saved.cheesePlayerButtonCompact?.[0]==='videoFilter'&&
        saved.cheeseMultiviewLogPower===true&&saved.cheeseVodRoleChatEnabled===false,
        'new settings were not imported');
      check(saved.cheeseWatchTimeDays?.[0]==='2026-10-12'&&
        saved['cheeseWatchTime:2026-10-12']?.['-|aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa|v']===1800&&
        saved.cheeseWatchTimeChannels?.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa?.name==='복원 채널',
        'watch-time full backup data was not imported');
      check(saved.cheesePlaylists?.lists?.[0]?.name==='복원 목록',
        'playlist contents were not imported');
      check(saved.cheeseFollowingGroupFilterSelected==='fav'&&
        saved.cheesePlaylistPanelRect?.width===500&&saved.cheeseChzzkPlaylistPanelCollapsed===false,
        'playlist panel or following filter state was not imported');
      check(saved.cheeseVideoSearchOptions?.sort==='PLAY_COUNT_DESC'&&saved.cheeseSyncAdaptive===true&&
        saved.cheeseSidebarMultiviewPosition==='services'&&saved.cheeseSidebarTopMenuOrder?.[0]==='clips',
        '1.64.0 settings were not imported');
      check(saved.cheeseFollowingChannelTools===true&&saved.cheeseFollowingChannelView?.sort==='name-desc',
        'following channel tab settings were not imported');
      check(localStorage.getItem('cheeseWatchTimeChartType')===null,
        'removed watch-time chart preference was imported');
      check(saved.cheeseLiveTagFiltersDisabled?.[0]==='game'&&saved.cheeseFollowingLiveAutoExpand===false,
        'live-filter or following options were not imported');
      check(saved.cheeseMultiviewQuickPosition?.width===700,'multiview panel geometry was not imported');
      check(saved.cheeseFeatureHidden?.chatHideSendButton===true,'send-button setting was not imported');
      check(saved.cheeseFeatureHidden?.chatHideInputPlaceholder===false,'placeholder setting was not imported');
      check(saved.cheeseFeatureHidden?.vodLocalChat===false,'local replay chat setting was not imported');
      check(saved.cheeseMultiviewMainBorder===true,'main border setting was not imported');
      check(saved.cheeseMultiviewSetupSortBySource?.following==='name-asc','setup source sort was not imported');
      check(saved.cheeseMultiviewRememberSetupSort===false,'setup sort preference was not imported');
      check(saved.cheeseMultiviewSetupOptions?.mainHighQuality===false&&
        saved.cheeseMultiviewSetupOptions?.startWithoutChat===true&&
        saved.cheeseMultiviewSetupOptions?.startMainMuted===false&&
        saved.cheeseMultiviewSetupOptions?.startMainVolume===0.62,
        'multiview setup options were not imported');
      check(saved.cheeseMultiviewChatPopoutMode==='native','removed chat popout mode was imported from an old backup');
      check(!document.querySelector('[data-multiview-chat-popout-mode]'),'removed chat popout mode control is still shown');
      payload.settings.cheeseMultiviewBadgeChatHidePillButton=true;
      payload.settings.cheeseMultiviewBadgeChatKeepPopupOpen=true;
      payload.settings.cheeseMultiviewBadgeChatHidePopupTime=false;
      Object.defineProperty(input,'files',{configurable:true,value:[new File([JSON.stringify(payload)],'settings.json',{type:'application/json'})]});
      input.dispatchEvent(new Event('change',{bubbles:true}));
      await new Promise(resolve=>setTimeout(resolve,50));
      check(saved.cheeseMultiviewBadgeChatHidePillButton===true&&
        saved.cheeseMultiviewBadgeChatKeepPopupOpen===false&&
        saved.cheeseMultiviewBadgeChatHidePopupTime===false,
        'badge chat settings were not imported or mutually exclusive values were not normalized');
      delete saved.cheeseMultiviewBadgeChatCompactPill;
      payload.settings.cheeseMultiviewBadgeChatCompactPill='invalid';
      Object.defineProperty(input,'files',{configurable:true,value:[new File([JSON.stringify(payload)],'settings.json',{type:'application/json'})]});
      input.dispatchEvent(new Event('change',{bubbles:true}));
      await new Promise(resolve=>setTimeout(resolve,50));
      check(!Object.hasOwn(saved,'cheeseMultiviewBadgeChatCompactPill'),
        'invalid badge chat setting type was imported');
      const invalidMode={...payload,settings:{...payload.settings,cheeseMultiviewChatPopoutMode:'unsupported'}};
      Object.defineProperty(input,'files',{configurable:true,value:[new File([JSON.stringify(invalidMode)],'settings.json',{type:'application/json'})]});
      input.dispatchEvent(new Event('change',{bubbles:true}));
      await new Promise(resolve=>setTimeout(resolve,50));
      check(saved.cheeseMultiviewChatPopoutMode==='native','removed chat popout mode was imported from an old backup');
      const bounded={...payload,appearance:{multiviewChatSize:{w:9000,h:300,topH:9000}}};
      Object.defineProperty(input,'files',{configurable:true,value:[new File([JSON.stringify(bounded)],'settings.json',{type:'application/json'})]});
      input.dispatchEvent(new Event('change',{bubbles:true}));
      await new Promise(resolve=>setTimeout(resolve,50));
      const capped=JSON.parse(localStorage.getItem('cheeseMultiviewChatSize'));
      check(capped.w===4000&&capped.h===300&&capped.topH===4000,'imported dimensions were not capped');
      const invalidTop={...payload,appearance:{multiviewChatSize:{topH:50}}};
      Object.defineProperty(input,'files',{configurable:true,value:[new File([JSON.stringify(invalidTop)],'settings.json',{type:'application/json'})]});
      input.dispatchEvent(new Event('change',{bubbles:true}));
      await new Promise(resolve=>setTimeout(resolve,50));
      check(JSON.parse(localStorage.getItem('cheeseMultiviewChatSize')).topH===4000,
        'invalid top-video height overwrote the saved value');
      const storageOnly={...payload,settings:{cheeseMultiviewChatSize:{w:610,topH:180}},appearance:{}};
      Object.defineProperty(input,'files',{configurable:true,value:[new File([JSON.stringify(storageOnly)],'settings.json',{type:'application/json'})]});
      input.dispatchEvent(new Event('change',{bubbles:true}));
      await new Promise(resolve=>setTimeout(resolve,50));
      check(saved.cheeseMultiviewChatSize?.w===610&&saved.cheeseMultiviewChatSize?.topH===180,
        'cross-origin chat size was not restored from settings storage');
    `);
    assert.deepEqual(await evaluate('errors'),[]);
    console.log(JSON.stringify({passed:checks.length,checks,screenshots:'temporary directory: cheese-settings-ui-{420,788,1280,390}.png'},null,2));
  } finally {
    clearTimeout(deadline);browser.kill('SIGTERM');await closed;rmSync(dir,{recursive:true,force:true});
  }
})().catch(e=>{console.error(e);process.exitCode=1;});

// 치즈 플래터 설정 페이지
(() => {
  "use strict";

  const settingsPageParams = new URLSearchParams(window.location.search);
  const isSettingsTabView = settingsPageParams.get("view") === "tab";
  document.documentElement.classList.toggle(
    "settings-tab-view",
    isSettingsTabView,
  );

  // 설정 키만 한 번에 읽어 대용량 런타임 캐시의 역직렬화를 피한다.
  // 새 옵션은 내보내기·불러오기에도 쓰이는 이 목록에 함께 등록한다.
  const SETTINGS_STORAGE_KEYS = [
    "cheeseSettingsPopupWidth",
    "cheeseChatRecap",
    "cheeseChatRecapRetentionDays",
    "cheeseChatRecapPlayerButtonHidden",
    "cheeseChatHistory",
    "cheeseChatHistoryLimit",
    // '이전 채팅' 패널 높이(px, 손잡이로 끌어 정한다).
    "cheeseChatHistoryPanelHeight",
    "cheeseChatRecapChannelColors",
    "cheeseChatRecapChannelColorsCustom",
    "cheeseChatRecapChannelTrendCumulative",
    "cheeseChatRecapChannelView",
    "cheeseChatRecapColorsCollapsed",
    "cheeseChatRecapCumulative",
    "cheeseChatRecapDonScope",
    "cheeseChatRecapGraphPhysics",
    "cheeseChatRecapGraphSpeed",
    "cheeseChatRecapPromptPicks",
    "cheeseChatRecapWordSort",
    "cheeseChatRecapWordType",
    "cheeseChatArchiveFontScale", // 내 채팅 보관함 채팅 글자 크기(0.8~1.6)
    "cheeseLiveChangeRetentionDays", // 수신함 방송 변경 탭 보관 일수(1~365)
    "chatRecapNewVodBadge",
    // 새 다시보기 확인 대상 기간(3·7일 또는 기간 없음=0).
    "chatRecapNewVodRecentDays",
    "cheeseMasterEnabled",
    "cheeseGlobalScrollTopFab",
    "cheeseSettingsKnownFeatures",
    "cheeseSettingsNewFeatureBaselinePending",
    "cheeseSettingsNewFeatureUpdatePending",
    "cheeseFeatureHidden", // 모든 data-feature 토글 통합
    "cheeseChatPollObsLayout", // 채팅 투표 OBS 결과 창 모양(bars|strip|pie)
    "cheeseChatPollObsBg", // 채팅 투표 OBS 결과 창 배경(dark|light|chroma)
    "cheeseChatPollShowTransparentNames", // 채팅 투표 조작 창에서 투명 닉네임 실제 이름 보기
    "cheeseChatPollObsVoters", // 채팅 투표 OBS 창 항목별 투표자(off|recent|all)
    "cheeseChatPollObsRunner", // 채팅 투표 OBS 창 남은 시간 진행 바 동물(cat|dog|off)
    "cheeseChatPollObsControls", // 채팅 투표·추첨 OBS 창 맨 아래 조작 줄 보이기(boolean)
    "cheeseChatPollObsListMode", // 채팅 투표·추첨 OBS 창 참여자가 많을 때(shrink|scroll)
    "cheeseChatRaffleEntrantsHeight", // 채팅 추첨 리모컨 참여자 목록 높이(px, 80~1600)
    "cheeseChatRaffleObsList", // 채팅 추첨 OBS 창 목록(all|winners|entrants|split)
    "cheeseChatTalkObsBg", // 채팅 대화 OBS 창 배경(dark|light|chroma)
    "cheeseChatTalkObsScale", // 채팅 대화 OBS 창 내용 크기(%, 50~200)
    "cheeseChatTalkObsSize", // 채팅 대화 OBS 창 크기(small|normal|large|custom)
    "cheeseChatTalkObsCustomSize", // 채팅 대화 OBS 창 '직접' 크기 {width, height}
    "cheeseChatTalkObsLayout", // 채팅 대화 OBS 창 모양(room|cards)
    "cheeseChatTalkObsPeopleFold", // 채팅 대화 OBS 창 단톡방 사람 줄 접기(boolean)
    "cheeseChatWheelObsBg", // 항목 룰렛 OBS 창 배경(auto|dark|light|chroma)
    "cheeseChatWheelObsScale", // 항목 룰렛 OBS 창 내용 크기(%, 50~200)
    "cheeseChatWheelObsSize", // 항목 룰렛 OBS 창 크기(small|normal|large|custom)
    "cheeseChatLadderObsBg", // 사다리 OBS 배경
    "cheeseChatLadderObsScale", // 사다리 OBS 내용 크기
    "cheeseChatLadderObsSize", // 사다리 OBS 창 크기
    "cheeseChatLadderObsCustomSize", // 사다리 OBS 직접 정한 크기
    "cheeseChatLadderObsResultsWidth", // 사다리 OBS 공개 결과 너비(%, 15~45)
    "cheeseChatWheelObsCustomSize", // 항목 룰렛 OBS 창 '직접' 크기 {width, height}
    "cheeseChatWheelDonation", // 항목 룰렛 후원 연동 설정 {unit, match, recruitSec, register, subtract, reroll:{on, amount, windowSec, needCommand, command, mode, limit}}
    "cheeseChatTalkRemotePeopleFold", // 채팅 대화 리모컨 단톡방 사람 줄 접기(boolean)
    "cheeseChatTalkObsOnPick", // 채팅 대화: 처음 상대를 고를 때 OBS 창도 열기(boolean)
    "cheeseChatTalkRecentHeight", // 채팅 대화 리모컨 대화 후보 목록 높이(px, 80~1600)
    "cheeseChatTalkRoomHeight", // 채팅 대화 리모컨 단톡방 목록 높이(px, 80~1600)
    "cheeseChatTalkRemoteView", // 채팅 대화 리모컨 대화 칸 보기(cards|room)
    "cheeseChatTts", // 채팅 투표·추첨·대화 읽어 주기(TTS) 설정
    "cheeseChatSpeak", // 직접 읽기: 읽는 순서(now|queue)·목소리
    "cheeseChatPollObsHide", // 채팅 투표 OBS 창에서 항목별 결과 가리기
    "cheeseChatPollHideControl", // 채팅 투표 조작 창에서 항목별 결과 가리기
    "cheeseChatPollCloseMode", // 채팅 투표 조작 창을 닫을 때 OBS 창(ask|close)
    "cheeseChatTalkObsCloseMode", // 채팅 대화: 대화 중에 대화 OBS 창을 닫을 때(ask|end)
    "cheeseChatPollObsShowTransparent", // 채팅 투표 OBS 투표자에서 투명 닉네임 실제 이름
    "cheeseChatRaffleReveal", // 채팅 추첨 OBS 연출(두 명 이상): slot(한 명씩 슬롯) | instant(바로 발표)
    "cheeseChatPollObsScale", // 채팅 투표·추첨 OBS 창 내용 크기(%, 50~200)
    "cheeseChatPollObsSize", // 채팅 투표 OBS 창 크기 단계: small | normal | large | custom
    "cheeseChatPollObsCustomSize", // 채팅 투표 OBS 창 '직접' 크기 { width, height }(방송에 잡히는 크기, px)
    "cheeseChatRaffleObsBg", // 채팅 추첨 OBS 결과 창 배경(dark|light|chroma) — 투표와 따로
    "cheeseChatRaffleObsScale", // 채팅 추첨 OBS 창 내용 크기(%, 50~200)
    "cheeseChatRaffleObsSize", // 채팅 추첨 OBS 창 크기 단계: small | normal | large | custom
    "cheeseChatRaffleObsCustomSize", // 채팅 추첨 OBS 창 '직접' 크기 { width, height }
    "cheeseChatRaffleObsShowTransparent", // 채팅 추첨 OBS 에서 투명 닉네임 실제 이름
    "cheeseChatRaffleObsCardChats", // 채팅 추첨 OBS 당첨자 카드 아래 채팅 보이기(true) | 카드만(false)
    // 사용자가 직접 바꾼 기능 스위치({ 키: true }). save() 는 모든 스위치를 함께 저장해 저장값만으로는
    // '직접 끈 것'과 '기본값이 같이 저장된 것'을 가릴 수 없다. 기본값을 바꿀 때 이 기록을 보고 존중한다.
    "cheeseFeatureUserSet",
    "cheeseSearchTheme",
    "cheeseUpdateNoticeEnabled",
    "cheeseUpdateNoticeMode",
    "cheeseUpdateNoticeDurationSec",
    "cheeseUpdateNoticeToastPosition",
    "cheeseAdMiniplayerKeepMuted",
    "cheeseAdMiniplayerUnmute",
    "cheeseAutoReloadOnError",
    "cheeseAutoReloadOnRelive",
    "cheeseAutoReliveMaxHours",
    "cheeseRootToFollowing",
    "cheeseRootToFollowingLogoMode",
    "cheeseCafeNow",
    "cheeseCafeNowAutoplay",
    "cheeseCafeNowAutoplayMuted",
    "cheeseClipAudioMixerEnabled",
    "cheeseClipAudioMixerAlwaysOn",
    "cheeseClipAudioMixerPreset",
    "cheeseClipAudioMixerGain",
    "cheeseClipAudioMixerWheelAction",
    "cheeseClipAudioMixerGainMin",
    "cheeseClipAudioMixerGainMax",
    "cheeseClipAudioMixerGainStep",
    "cheeseEmbedClipMixerHidden",
    "cheeseEmbedClipMixerAlwaysOn",
    "cheeseEmbedClipMixerDefaultOn",
    "cheeseEmbedClipMixerPreset",
    "cheeseEmbedClipMixerDefaultPreset",
    "cheeseEmbedClipMixerDefaultPresetEnabled",
    "cheeseEmbedClipMixerDefaultGain",
    "cheeseEmbedClipMixerDefaultGainEnabled",
    "cheeseEmbedClipMixerGain",
    "cheeseEmbedClipGainPct",
    "cheeseEmbedClipGainStep",
    "cheeseEmbedClipGainMin",
    "cheeseEmbedClipGainMax",
    "cheeseEmbedClipMixerWheelAction",
    "cheeseEmbedClipMixerEqBandMode",
    "cheeseClipVideoFilterEnabled",
    "cheeseClipVideoFilterAlwaysOn",
    "cheeseClipVideoFilterPreset",
    "cheeseClipEditorArrowStepS",
    "cheeseClipEditorShiftArrowStepS",
    "cheeseClipEditorBoundaryStepS",
    "cheeseClipEditorBoundaryOuterStepS",
    "cheeseCardDateTooltip",
    "cheeseVodTitleChanges",
    "cheeseVodChapterHide",
    "cheeseHideBlockedComment",
    "cheeseCommentBlocks",
    "cheeseChatProfileBlockButton",
    "cheeseChatProfileFollowDays",
    "cheeseChatProfileMenuFold",
    "cheeseChatProfileMenuFolded",
    "cheeseChatProfileSide",
    "cheeseCommentNickMenu",
    "cheeseChatWordFilters",
    "cheeseLogPowerLogDays",
    "cheeseLogPowerLogEnabled",
    "cheeseLogPowerLogDaysLast",
    "cheeseLogPowerStatsGroup",
    "cheeseLogPowerStatsGroupOrder",
    "cheeseLogPowerStatsViewMode",
    "cheeseLogPowerBarEarnedOnly",
    "cheeseLogPowerLineCumulative",
    "cheeseLogPowerChartColors",
    "cheeseLogPowerChartColorsCustom",
    "cheeseLogPowerStatsColorsCollapsed",
    "cheeseClipVaultAccountIds",
    "cheeseClipVaultActiveAccount",
    "cheeseClipVaultLimit",
    "cheeseClipVaultSort",
    "cheeseClipVaultGroupByStreamer",
    "cheeseClipVaultGroupByDate",
    "cheeseVideoVaultAccountIds",
    "cheeseVideoVaultActiveAccount",
    "cheeseVideoVaultSort",
    "cheeseVideoVaultGroupByStreamer",
    "cheeseVideoVaultGroupByDate",
    "cheeseCardLivePreview",
    "cheeseCardLivePreviewPosition",
    "cheeseCardPreviewAudio",
    "cheeseCardPreviewDefaultVolume",
    "cheeseCardPreviewWheelDelaySec",
    "cheeseCardPreviewWheelMode",
    "cheeseFollowerExact",
    "cheeseChannelLiveButton",
    "cheeseLiveAutoOpen",
    "cheeseLiveAutoOpenChannels",
    "cheeseLiveAutoOpenMode",
    "cheeseChannelLiveProfileBackground",
    "cheeseChannelProfileRadiusEnabled",
    "cheeseChannelProfileRadius",
    "cheeseChatButtonWrap",
    "cheeseChatFoldPersist",
    "cheeseChatPopupPip",
    "cheesePipChatWidth",
    "cheesePipChatLayout",
    "cheeseChatFontScale",
    "cheeseChatHighlight",
    "cheeseChatFontScaleSpecial",
    "cheeseChatTimeFormat",
    "cheeseChatTimeColors",
    "cheeseChatOsIcons",
    "cheeseChatOsIconPosition",
    "cheeseChatTnickPosition",
    "cheeseNewsToast",
    // 문제 진단: '영상 화면에서만 알약 보기'(취향). 진단 기록·상태 키는 보는 동안의 상태라 넣지 않는다.
    "cheeseDiagPillVideoOnly",
    "cheeseChatDonationTools",
    "cheeseChatTimeSeekOffset",
    "cheeseWatchTime",
    "cheesePlaylistMiniPlayer",
    "cheesePlaylistMinimizeTarget",
    "cheesePlaylistLibraryButton",
    "cheesePlaylistLibraryTarget",
    "cheesePlaylistLibraryOpen",
    "cheesePlaylistPanelRect",
    "cheeseMultiviewChatSide",
    "cheeseMultiviewCustomLayouts",
    "cheeseMultiviewLayoutPrefs",
    "cheeseChzzkPlaylistMiniPlayer",
    "cheeseChzzkPlaylistMinimizeTarget",
    "cheeseChzzkPlaylistPanelCollapsed",
    "cheeseChatMoaActive",
    "cheeseFollowChannelTooltip",
    "cheeseFollowingLiveSortRemember",
    "cheesePipDisable",
    "cheeseVodChatGraph",
    "cheeseVodChatGraphAuto",
    "cheeseVodChatGraphAutoCollect",
    "cheeseVodChatGraphColors",
    // 방장·매니저·파트너 채팅(설정 화면에서 켜고, 봇 목록도 여기서 관리한다).
    "cheeseVodRoleChatEnabled",
    "cheeseVodRoleChatBots",
    // 접힌 사이드바에서 사각 프로필로 볼 채널(설정의 '캐릭터 선택창'에서 고른다).
    "cheeseFollowSquareChannels",
    "cheeseFollowCleanup",
    "cheeseFollowOpenNewTab",
    "cheesePlayerDisableHidden",
    "cheesePopupPlayer",
    "cheesePopupPlayerAudio",
    "cheesePopupPlayerSize",
    "cheesePopupPlayerSizeW",
    "cheesePopupPlayerSizeH",
    "cheesePopupPlayerWide",
    "cheesePopupPlayerStartWithoutChat",
    "cheesePopupPlayerStartWithoutChat16x9",
    "cheesePopupPlayerScroll",
    "cheeseMultiviewBadgeChatDisplayStyle",
    "cheeseMultiviewBtnMixer",
    "cheeseMultiviewBtnFilter",
    "cheeseMultiviewBtnSync",
    "cheeseMultiviewSeekBar",
    "cheeseMultiviewBtnStats",
    "cheeseMultiviewBtnScreenshot",
    "cheeseMultiviewBtnRewind",
    "cheeseMultiviewBtnForward",
    "cheeseMultiviewDisableHidden",
    "cheeseMultiviewVodSpeedButton",
    "cheeseVodSpeedPanel",
    "cheeseVodSpeedWheelStep",
    "cheeseVodSpeedRemember",
    "cheeseVodAbPlayMode",
    "cheeseVodAbRepeatEach",
    "cheeseVodAbListEnd",
    "cheeseVodSpeedRate",
    "cheeseMultiviewVodTimestamps",
    "cheeseMultiviewVodMyChat",
    "cheeseMultiviewVodChatGraph",
    "cheeseMultiviewVodRoleChat",
    "cheeseMultiviewBadgeChatButton",
    "cheeseMultiviewBadgeChatHideEmptyButton",
    "cheeseMultiviewChatHighlight",
    "cheeseMultiviewBadgeChatHidePopupBackground",
    "cheeseMultiviewBadgeChatHidePopupBorder",
    "cheeseMultiviewBadgeChatHidePopupTime",
    "cheeseMultiviewBadgeChatRoleBadgesOnly",
    "cheeseMultiviewBadgeChatKeepPopupOpen",
    "cheeseMultiviewBadgeChatPillGlowEnabled",
    "cheeseMultiviewBadgeChatCompactPill",
    "cheeseMultiviewBadgeChatHidePillButton",
    // 배지 채팅 모아보기(라이브·다시보기 본 페이지 켜기, 토스트, 채팅창 패널 위치·높이·고정).
    "cheeseBadgeChatLive",
    "cheeseBadgeChatVod",
    "cheeseBadgeChatToast",
    // 토스트 모양(한줄 inline | 블록 block)·모아보기에서 뺄 사람(채팅봇 켬/끔, 직접 고른 닉네임 목록).
    "cheeseBadgeChatToastStyle",
    "cheeseBadgeChatExcludeBots",
    "cheeseBadgeChatExcludedUsers",
    // 같은 탭에서 SPA 이동·새로고침해도 모은 채팅 유지(기본 켬). 모은 채팅 자체(sessionStorage)는 보는 동안의 상태라 넣지 않는다.
    "cheeseBadgeChatKeepSession",
    // 멀티뷰 라이브 채팅 칸의 배지 채팅 모아보기 켜고 끄기(기본 켬).
    "cheeseMultiviewBadgeChat",
    "cheeseBadgeChatHideEmptyText",
    "cheeseBadgeChatMenu",
    "cheeseBadgeChatPanel",
    "cheeseMultiviewBadgeChatPanel",
    "cheeseMultiviewRememberQuickState",
    "cheeseMultiviewSyncDiagnosticsUi",
    "cheeseMultiviewLiveCatchUp",
    "cheeseMultiviewLiveCatchUpLimit",
    // 다시보기 검색(멀티뷰·재생목록) 정렬·영상 길이·기간. 예전엔 cheeseSearchRerankDefaultSort 로 백업됐다.
    "cheeseVideoSearchOptions",
    "cheeseMultiviewChatSize",
    "cheeseMultiviewQuickState",
    "cheeseMultiviewQuickPosition",
    "cheeseMultiviewMainBorder",
    "cheeseMultiviewKeepMainOnSwap",
    "cheeseMultiviewLogPower",
    "cheeseMultiviewSetupSortBySource",
    "cheeseMultiviewRememberSetupSort",
    "cheeseMultiviewSetupTab",
    "cheeseMultiviewRememberSetupTab",
    "cheeseMultiviewRememberSetupChosen",
    "cheeseMultiviewSetupPreview",
    "cheeseMultiviewSetupOptions",
    "cheesePopupPlayerBtnMixer",
    "cheesePopupPlayerBtnFilter",
    "cheesePopupPlayerBtnSync",
    "cheesePopupPlayerSeekBar",
    "cheesePopupPlayerBtnStats",
    "cheesePopupPlayerBtnScreenshot",
    "cheesePopupPlayerBtnRewind",
    "cheesePopupPlayerBtnForward",
    "cheesePopupPlayerMaxQuality",
    "cheesePopupPlayerDisableHidden",
    "cheeseFollowPreview",
    "cheeseFollowPreviewFullTitle",
    "cheeseFollowPreviewHeaderBottom",
    "cheeseFollowPreviewHideHeader",
    "cheeseFollowPreviewCardLayout",
    "cheeseFollowPreviewBadgePos",
    "cheeseFollowPreviewColors",
    "cheeseFollowPreviewHiddenParts",
    "cheeseFollowPreviewAlwaysViewers",
    "cheeseFollowPreviewAlwaysElapsed",
    "cheeseFollowPreviewHeaderFont",
    "cheeseFollowPreviewLiveEdge",
    "cheeseFollowPreviewMaxLifeSec",
    "cheeseFollowPreviewMuted",
    "cheeseFollowPreviewThumbOnly",
    "cheeseFollowPreviewVolume",
    "cheeseFollowRefreshSec",
    "cheeseLoungeRefreshMin",
    "cheeseInboxCommunityRefreshMin",
    "cheeseInboxCommunityOpenNewTab",
    // 탭별 '읽음' 기준 feedId. 복원하면 다른 기기에서도 읽은 글이 새 글로 뜨지 않는다.
    "cheeseLoungeRead",
    // 라운지 읽음 상태와 같은 성격(마지막으로 본 글 표식)이라 함께 옮긴다.
    "cheeseInboxCommunityReadMap",
    "cheeseFollowCustomSort",
    "cheeseFollowFavSortMode",
    "cheeseFollowStarModeFavorites",
    "cheeseFollowStarModeGroups",
    "cheeseFollowStarModeFollowing",
    "cheeseFollowFavOrder",
    "cheeseFollowFavMeta",
    "cheeseFollowCustomInitial",
    "cheeseFollowCustomMore",
    "cheeseFollowMoreBarPosition",
    "cheeseFollowFavInitial",
    "cheeseFollowFavMore",
    "cheeseFollowGroupInitial",
    "cheeseFollowGroupMore",
    "cheeseFollowCustomRefreshSec",
    "cheeseFollowFavorites",
    "cheeseFollowGroupPlacement",
    "cheeseFollowGroupTagHideOffline",
    "cheeseFollowCustomGroups",
    "cheeseFollowGroupCollapsed",
    "cheeseFollowGroupCustomIcons",
    "cheeseFollowGroupStyle",
    "cheeseFollowGroupOrder",
    "cheeseFollowGroupExcludedTags",
    "cheeseFollowGroupOfflineOverrides",
    "cheeseFollowPreviewSize",
    "cheeseChatWidth",
    "cheeseSidebarWidth",
    "cheeseSidebarMultiviewPosition",
    "cheeseSidebarTopMenuOrder",
    "cheeseChatFoldState",
    "cheeseCommentFeatureEnabled",
    "cheeseCommentMarkersEnabled",
    "cheeseSectionRefreshCategory",
    "cheeseSectionRefreshSchedule",
    "cheeseHeaderFollowCount",
    "cheeseHeaderNav",
    "cheeseLiveSeekBar",
    "cheeseLiveStallRecovery",
    "cheeseSettingsRememberTab",
    "cheeseSettingsRememberExpanded",
    "cheeseSettingsTabOrder",
    "cheeseLiveSeekBarBottom",
    "cheeseLiveViewerCountPosition",
    "cheeseLiveViewerCountInline",
    "cheeseLiveViewerCountHidden",
    "cheeseLiveTagFilterButton",
    "cheeseLiveTagFilters",
    "cheeseLiveTagFiltersDisabled",
    "cheeseLiveTagFiltersFollowingDisabled",
    "cheeseFollowingLiveAutoExpand",
    "cheeseFollowingGroupFilter",
    "cheeseFollowingChannelTools",
    "cheeseFollowingLiveSections",
    "cheeseFollowingLiveSectionFav",
    "cheeseFollowingLiveSectionGroup",
    "cheeseFollowingLiveSectionSubscribe",
    "cheeseFollowingLiveSectionTag",
    "cheeseFollowingLiveSectionAffinity",
    "cheeseFollowingChannelView",
    "cheeseFollowingGroupFilterSelected",
    "cheeseCardsPerRow",
    "cheeseLogPowerClickAction",
    "cheeseLogPowerEarningColor",
    "cheeseLogPowerPopupLimit",
    "cheeseLogPowerPopupAutoHeight",
    "cheeseVodClockTimeZone",
    "cheeseSidebarSchedulePopover",
    "cheeseSidebarScheduleHighlight",
    "cheeseLogPowerProgressMode",
    "cheeseLogPowerTimerMode",
    "cheeseLogPowerEraser",
    "cheeseMixerAlwaysOn",
    "cheeseMixerDefaultOn",
    "cheeseAudioMixer.autoSync",
    "cheeseAutoSyncChannels",
    "cheeseMaxQuality",
    "cheeseMaxQualityTarget",
    "cheeseMaxQualityRespectManual",
    "cheeseMixerGainMin",
    "cheeseMixerGainMax",
    "cheeseMixerGainStep",
    "cheeseMixerWheelAction",
    "cheeseMixerEqBandMode",
    "cheeseMixerGlobalDefaultMode",
    "cheeseMixerGlobalGainDefaultMode",
    "cheesePlayerButtonSide",
    "cheesePlayerButtonCompact",
    "cheeseChatTimeSize",
    "cheeseScreenshotDirectSave",
    "cheeseScreenshotPreview",
    "cheeseScreenshotAction",
    "cheeseScreenshotNameFormat",
    "cheeseMultiviewTrackMemory",
    "cheeseMultiviewTrackResize",
    "cheeseMultiviewTrackSizes",
    "cheeseSearchResetOnReturn",
    "cheeseCategoryVideoFilter",
    "cheeseCategoryVideoCandidateLimit",
    "cheeseSeekStepS",
    "cheeseVodSeekStepS",
    "cheeseSubscribeBadgeProgress",
    "cheeseSyncCustom",
    "cheeseSyncPreset",
    "cheeseSyncRate",
    "cheeseSyncMode",
    "cheeseSyncCooldownEnabled",
    "cheeseSyncAdaptive",
    // 수동 따라잡기는 지연이 커도 배속으로(기본 끔)
    "cheeseSyncLongRate",
    "cheeseSyncJumpLatency",
    "cheeseSyncMenuFold",
    "cheeseSyncCooldownCustom",
    "cheeseVideoFilterAlwaysOn",
    "cheeseVideoFilterDefaultOn",
    "cheeseVideoFilterHwNotice",
    "cheeseVideoFilter.autoSharpen",
    "cheeseVideoFilterGlobalDefaultMode",
    "cheeseVodAutoplayOff",
    "cheeseVolumePct",
    "cheeseWheelVolume",
    "cheeseWheelVolumeRightClick",
    "cheeseWheelVolumeScope",
    "cheeseTimelineMemoOn",
    "cheeseTimelineMemoV1",
    "cheeseTimelineMemoRect",
    "cheeseActionOverlay",
    "cheeseActionOverlayPos",
    "cheeseWheelVolumeStep",
    "cheeseCommentTimestampClickAction",
    "cheeseCommentTimestampClickDelay",
    "cheeseChatRecapClickAction",
    "cheeseChatRecapClickDelay",
    "cheeseRecapSearchWindowSize",
    "cheeseGainPct",
    "cheeseWideScreenAuto",
    "audioMixer:presets",
    "audioMixer:globalDefault",
    "audioMixer:globalGainDefault",
    "audioMixer:defaultCustomId",
    // ⚠ 프리페치 목록에 없으면 cachedStorageGet 이 빈 값을 돌려줘, 켜 둔 토글이
    //   설정 화면에서 늘 꺼진 것으로 보인다.
    "audioMixer:shareAcrossChannels",
    "videoFilter:presets",
    "videoFilter:globalDefault",
    "hiddenChannels",
    // ⚠ 프리페치 목록에 없으면 cachedStorageGet 이 빈 값을 돌려준다. 치지직 탭에서
    //   Alt+클릭으로 차단해도 설정 화면에는 안 보였다.
    "cheeseChatBlockedEmoticons",
    "cheeseFollowAffinityOn",
    "cheeseFollowAffinityOrder",
    "cheeseFollowAffinityHideOffline",
    "cheeseFollowAffinityIndex",
    "cheeseFollowAffinityInitial",
    "cheeseFollowAffinityMore",
  ];
  let storageCacheData = null;
  const storagePrefetch = (async () => {
    try {
      // 반드시 실제 IPC(chrome.storage.local.get)로 필요한 키만 읽는다.
      // (cachedStorageGet 을 쓰면 자기 자신 Promise 를 await 해 데드락에 빠진다.)
      storageCacheData =
        (await chrome.storage?.local?.get(SETTINGS_STORAGE_KEYS)) || {};
    } catch {
      storageCacheData = {};
    }
    return storageCacheData;
  })();

  // chrome.storage.local.get 대체: 키(문자열/배열)만 지원(옵션 로드용). 프리페치가
  // 끝났으면 IPC 없이 캐시에서, 아직이면 프리페치를 기다린 뒤 캐시에서 반환한다.
  async function cachedStorageGet(keys) {
    const data = storageCacheData || (await storagePrefetch) || {};
    if (keys == null) return { ...data };
    const list = Array.isArray(keys) ? keys : [keys];
    const out = {};
    for (const k of list) {
      if (k in data) out[k] = data[k];
    }
    return out;
  }

  // set 래퍼: 실제 저장 + 로컬 캐시 동기화(이후 재조회가 최신값을 보게).
  function cachedStorageSet(obj) {
    if (storageCacheData) Object.assign(storageCacheData, obj);
    try {
      chrome.storage?.local?.set(obj);
    } catch {}
  }

  function cachedStorageRemove(keys) {
    const list = Array.isArray(keys) ? keys : [keys];
    if (storageCacheData) {
      list.forEach((key) => delete storageCacheData[key]);
    }
    try {
      chrome.storage?.local?.remove(list);
    } catch {}
  }

  // ── 팝업 폭 조절 ──────────────────────────────────────────────────────────
  // 오른쪽 가장자리를 끌어 폭을 바꾸고, 값은 저장해 다음에도 유지한다.
  // ⚠ 브라우저의 800px 팝업 한도에 스크롤바 영역이 포함된다.
  //   789px부터 루트 스크롤이 생길 수 있어 안전한 콘텐츠 폭으로 제한한다.
  const POPUP_WIDTH_KEY = "cheeseSettingsPopupWidth";
  const POPUP_WIDTH_DEFAULT = 600;
  const POPUP_WIDTH_MIN = 460;
  const POPUP_WIDTH_MAX = 788;

  function clampPopupWidth(px) {
    const n = Math.round(Number(px));
    if (!Number.isFinite(n)) return POPUP_WIDTH_DEFAULT;
    return Math.min(POPUP_WIDTH_MAX, Math.max(POPUP_WIDTH_MIN, n));
  }

  // ⚠ chrome.storage 는 비동기라 첫 페인트 뒤에 값이 온다 → 폭이 한 번 튄다.
  //   themeInit.js(head, 페인트 전 실행)가 읽을 수 있도록 localStorage 에도
  //   함께 적는다. 정본은 chrome.storage, 이건 깜빡임 방지용 사본이다.
  const POPUP_WIDTH_MIRROR = "cheeseSettingsPopupWidth";

  function applyPopupWidth(px) {
    document.documentElement.style.setProperty(
      "--settings-popup-w",
      `${clampPopupWidth(px)}px`,
    );
  }

  // 두 저장소에 함께 적는다.
  function savePopupWidth(px) {
    const w = clampPopupWidth(px);
    cachedStorageSet({ [POPUP_WIDTH_KEY]: w });
    try {
      localStorage.setItem(POPUP_WIDTH_MIRROR, String(w));
    } catch {}
  }

  function setupPopupResize() {
    // 탭 모드는 브라우저 창이 폭을 정한다 → 조절하지 않는다.
    if (isSettingsTabView) return;
    const handle = document.querySelector("[data-settings-resizer]");
    if (!handle) return;

    // 저장된 폭을 먼저 적용한다(프리페치 캐시에서 즉시 꺼낸다).
    void (async () => {
      try {
        const saved = (await cachedStorageGet(POPUP_WIDTH_KEY))?.[
          POPUP_WIDTH_KEY
        ];
        if (Number.isFinite(Number(saved))) {
          const normalized = clampPopupWidth(saved);
          applyPopupWidth(normalized);
          try {
            localStorage.setItem(POPUP_WIDTH_MIRROR, String(normalized));
          } catch {}
          // 1.43.0에서 저장된 789~800px 값은 한 번만 안전 상한으로
          // 내린다. 정본도 맞춰 다음 실행에서 다시 보정하지 않게 한다.
          if (Number(saved) !== normalized) {
            cachedStorageSet({ [POPUP_WIDTH_KEY]: normalized });
          }
        }
      } catch {}
    })();

    let startX = 0;
    let startW = 0;
    let pending = 0;
    let applied = 0;
    let pointerId = null;

    function onMove(e) {
      if (pointerId !== null && e.pointerId !== pointerId) return;
      e.preventDefault();
      // 오른쪽으로 끌면 넓어진다.
      const next = clampPopupWidth(startW + (e.clientX - startX));
      pending = next;
      // 상·하한에서 같은 폭을 반복 적용하면 팝업 뷰포트가
      // 루트 스크롤 범위를 다시 계산할 수 있다.
      if (next === applied) return;
      applied = next;
      applyPopupWidth(pending);
    }

    function onUp(e) {
      if (pointerId !== null && e.pointerId !== pointerId) return;
      handle.removeEventListener("pointermove", onMove);
      handle.removeEventListener("pointerup", onUp);
      handle.removeEventListener("pointercancel", onUp);
      if (pointerId !== null && handle.hasPointerCapture?.(pointerId)) {
        handle.releasePointerCapture(pointerId);
      }
      pointerId = null;
      handle.classList.remove("is-dragging");
      document.documentElement.classList.remove("settings-resizing");
      if (pending) savePopupWidth(pending);
    }

    handle.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      startX = e.clientX;
      startW =
        document.documentElement.getBoundingClientRect().width ||
        POPUP_WIDTH_DEFAULT;
      pending = 0;
      applied = clampPopupWidth(startW);
      pointerId = e.pointerId;
      handle.setPointerCapture?.(pointerId);
      handle.classList.add("is-dragging");
      document.documentElement.classList.add("settings-resizing");
      handle.addEventListener("pointermove", onMove);
      handle.addEventListener("pointerup", onUp);
      handle.addEventListener("pointercancel", onUp);
    });

    // 더블클릭하면 기본 폭으로 되돌린다(너무 좁혀 놓고 못 찾는 경우 대비).
    handle.addEventListener("dblclick", () => {
      applyPopupWidth(POPUP_WIDTH_DEFAULT);
      savePopupWidth(POPUP_WIDTH_DEFAULT);
    });
  }

  setupPopupResize();

  // 외부(치지직 탭 등)에서 값이 바뀌면 캐시에 반영.
  try {
    chrome.storage?.onChanged?.addListener((changes, area) => {
      if (area !== "local" || !storageCacheData) return;
      for (const [k, { newValue }] of Object.entries(changes)) {
        if (newValue === undefined) delete storageCacheData[k];
        else storageCacheData[k] = newValue;
      }
    });
  } catch {}

  // ── 테마(검색 팝업과 localStorage 키 공유) ────────────────────────────────
  const THEME_STORAGE_KEY = "cheeseSearchTheme";
  const themeToggle = document.getElementById("themeToggleButton");
  const openSettingsTabButton = document.getElementById(
    "openSettingsTabButton",
  );

  if (openSettingsTabButton && isSettingsTabView) {
    openSettingsTabButton.hidden = true;
  }

  function applyTheme(theme) {
    const isDark = theme === "dark";
    document.documentElement.dataset.theme = isDark ? "dark" : "light";
    try {
      window.Coloris?.set({ themeMode: isDark ? "dark" : "light" });
    } catch {}
    themeToggle?.setAttribute("aria-pressed", String(isDark));
    themeToggle?.setAttribute(
      "aria-label",
      isDark ? "라이트 모드로 전환" : "다크 모드로 전환",
    );
  }

  function toggleTheme() {
    const next =
      document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {}
    applyTheme(next);
  }

  applyTheme(
    localStorage.getItem(THEME_STORAGE_KEY) === "dark" ? "dark" : "light",
  );
  themeToggle?.addEventListener("click", toggleTheme);

  // ── 전체 기능 일시 중지 ──────────────────────────────────────────────────
  const MASTER_ENABLED_KEY = "cheeseMasterEnabled";
  const masterEnabledInput = document.querySelector("[data-master-enabled]");

  (async () => {
    let enabled = true;
    try {
      const data = await cachedStorageGet(MASTER_ENABLED_KEY);
      enabled = data?.[MASTER_ENABLED_KEY] !== false;
    } catch {}
    if (masterEnabledInput) masterEnabledInput.checked = enabled;
  })();

  masterEnabledInput?.addEventListener("change", () => {
    const enabled = masterEnabledInput.checked;
    masterEnabledInput.disabled = true;
    cachedStorageSet({ [MASTER_ENABLED_KEY]: enabled });
    try {
      chrome.runtime.sendMessage(
        { type: "CHEESE_MASTER_SET", enabled },
        (response) => {
          const failed = Boolean(chrome.runtime.lastError) || !response?.ok;
          masterEnabledInput.disabled = false;
          if (failed) {
            settingsToast(
              "설정은 저장했지만 새로고침 안내를 표시하지 못했습니다.",
              "error",
            );
            return;
          }
          settingsToast(
            enabled
              ? "치즈 플래터 사용을 켰습니다. 열린 페이지에서 새로고침을 선택해 주세요."
              : "치즈 플래터 사용을 중지했습니다. 열린 페이지에서 새로고침을 선택해 주세요.",
            "ok",
          );
        },
      );
    } catch {
      masterEnabledInput.disabled = false;
      settingsToast(
        "설정은 저장했지만 새로고침 안내를 표시하지 못했습니다.",
        "error",
      );
    }
  });

  const GLOBAL_SCROLL_TOP_FAB_KEY = "cheeseGlobalScrollTopFab";
  const globalScrollTopFabInput = document.querySelector(
    "[data-global-scroll-top-fab]",
  );

  (async () => {
    try {
      const data = await cachedStorageGet(GLOBAL_SCROLL_TOP_FAB_KEY);
      if (globalScrollTopFabInput) {
        globalScrollTopFabInput.checked =
          data?.[GLOBAL_SCROLL_TOP_FAB_KEY] === true;
      }
    } catch {}
  })();

  globalScrollTopFabInput?.addEventListener("change", () => {
    cachedStorageSet({
      [GLOBAL_SCROLL_TOP_FAB_KEY]: globalScrollTopFabInput.checked,
    });
  });

  // ── 업데이트 새로고침 안내 ───────────────────────────────────────────────
  const UPDATE_NOTICE_ENABLED_KEY = "cheeseUpdateNoticeEnabled";
  const UPDATE_NOTICE_MODE_KEY = "cheeseUpdateNoticeMode";
  const UPDATE_NOTICE_DURATION_KEY = "cheeseUpdateNoticeDurationSec";
  const UPDATE_NOTICE_TOAST_POSITION_KEY = "cheeseUpdateNoticeToastPosition";
  const UPDATE_NOTICE_DEFAULT_MODE = "fixed";
  const UPDATE_NOTICE_DEFAULT_DURATION_SEC = 3;
  const UPDATE_NOTICE_DEFAULT_TOAST_POSITION = "top-center";
  const UPDATE_NOTICE_MODES = new Set(["fixed", "temporary", "toast"]);
  const UPDATE_NOTICE_DURATIONS = new Set([3, 5, 10, 15]);
  const UPDATE_NOTICE_TOAST_POSITIONS = new Set([
    "top-left",
    "top-center",
    "top-right",
    "middle-left",
    "middle-center",
    "middle-right",
    "bottom-left",
    "bottom-center",
    "bottom-right",
  ]);
  const updateNoticeEnabled = document.querySelector(
    "[data-update-notice-enabled]",
  );
  const updateNoticeModeRow = document.querySelector(
    "[data-update-notice-mode-row]",
  );
  const updateNoticeModeButtons = Array.from(
    document.querySelectorAll("[data-update-notice-mode-value]"),
  );
  const updateNoticeDurationRow = document.querySelector(
    "[data-update-notice-duration-row]",
  );
  const updateNoticeDurationButtons = Array.from(
    document.querySelectorAll("[data-update-notice-duration-value]"),
  );
  const updateNoticeToastPositionRow = document.querySelector(
    "[data-update-notice-toast-position-row]",
  );
  const updateNoticeToastPositionButtons = Array.from(
    document.querySelectorAll("[data-update-notice-toast-position-value]"),
  );
  let currentUpdateNoticeEnabled = true;
  let currentUpdateNoticeMode = UPDATE_NOTICE_DEFAULT_MODE;

  function normalizeUpdateNoticeMode(value) {
    return UPDATE_NOTICE_MODES.has(value) ? value : UPDATE_NOTICE_DEFAULT_MODE;
  }

  function normalizeUpdateNoticeDuration(value) {
    const duration = Number(value);
    return UPDATE_NOTICE_DURATIONS.has(duration)
      ? duration
      : UPDATE_NOTICE_DEFAULT_DURATION_SEC;
  }

  function normalizeUpdateNoticeToastPosition(value) {
    return UPDATE_NOTICE_TOAST_POSITIONS.has(value)
      ? value
      : UPDATE_NOTICE_DEFAULT_TOAST_POSITION;
  }

  function reflectUpdateNoticeToastPosition(positionRaw) {
    const position = normalizeUpdateNoticeToastPosition(positionRaw);
    updateNoticeToastPositionButtons.forEach((button) => {
      const active = button.dataset.updateNoticeToastPositionValue === position;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-checked", String(active));
    });
  }

  function reflectUpdateNoticeDuration(durationRaw) {
    const duration = normalizeUpdateNoticeDuration(durationRaw);
    updateNoticeDurationButtons.forEach((button) => {
      const active =
        Number(button.dataset.updateNoticeDurationValue) === duration;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-checked", String(active));
    });
  }

  function reflectUpdateNoticeOptionAvailability() {
    const transientMode = currentUpdateNoticeMode !== "fixed";
    const toastMode = currentUpdateNoticeMode === "toast";
    if (updateNoticeDurationRow) {
      updateNoticeDurationRow.hidden = !transientMode;
      updateNoticeDurationRow.classList.toggle(
        "is-locked",
        !currentUpdateNoticeEnabled,
      );
    }
    updateNoticeDurationButtons.forEach((button) => {
      button.disabled = !currentUpdateNoticeEnabled || !transientMode;
    });
    if (updateNoticeToastPositionRow) {
      updateNoticeToastPositionRow.hidden = !toastMode;
      updateNoticeToastPositionRow.classList.toggle(
        "is-locked",
        !currentUpdateNoticeEnabled,
      );
    }
    updateNoticeToastPositionButtons.forEach((button) => {
      button.disabled = !currentUpdateNoticeEnabled || !toastMode;
    });
  }

  function reflectUpdateNoticeMode(modeRaw) {
    const mode = normalizeUpdateNoticeMode(modeRaw);
    currentUpdateNoticeMode = mode;
    updateNoticeModeButtons.forEach((button) => {
      const active = button.dataset.updateNoticeModeValue === mode;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-checked", String(active));
    });
    reflectUpdateNoticeOptionAvailability();
  }

  function reflectUpdateNoticeEnabled(enabled) {
    currentUpdateNoticeEnabled = enabled;
    if (updateNoticeEnabled) updateNoticeEnabled.checked = enabled;
    updateNoticeModeRow?.classList.toggle("is-locked", !enabled);
    updateNoticeModeButtons.forEach((button) => {
      button.disabled = !enabled;
    });
    reflectUpdateNoticeOptionAvailability();
  }

  (async () => {
    let enabled = true;
    let mode = UPDATE_NOTICE_DEFAULT_MODE;
    let duration = UPDATE_NOTICE_DEFAULT_DURATION_SEC;
    let toastPosition = UPDATE_NOTICE_DEFAULT_TOAST_POSITION;
    try {
      const data = await cachedStorageGet([
        UPDATE_NOTICE_ENABLED_KEY,
        UPDATE_NOTICE_MODE_KEY,
        UPDATE_NOTICE_DURATION_KEY,
        UPDATE_NOTICE_TOAST_POSITION_KEY,
      ]);
      enabled = data?.[UPDATE_NOTICE_ENABLED_KEY] !== false;
      mode = normalizeUpdateNoticeMode(data?.[UPDATE_NOTICE_MODE_KEY]);
      duration = normalizeUpdateNoticeDuration(
        data?.[UPDATE_NOTICE_DURATION_KEY],
      );
      toastPosition = normalizeUpdateNoticeToastPosition(
        data?.[UPDATE_NOTICE_TOAST_POSITION_KEY],
      );
    } catch {}
    reflectUpdateNoticeEnabled(enabled);
    reflectUpdateNoticeMode(mode);
    reflectUpdateNoticeDuration(duration);
    reflectUpdateNoticeToastPosition(toastPosition);
  })();

  updateNoticeEnabled?.addEventListener("change", () => {
    const enabled = updateNoticeEnabled.checked;
    reflectUpdateNoticeEnabled(enabled);
    cachedStorageSet({ [UPDATE_NOTICE_ENABLED_KEY]: enabled });
  });

  updateNoticeModeButtons.forEach((button) => {
    button.addEventListener("click", () => {
      if (button.disabled) return;
      const mode = normalizeUpdateNoticeMode(
        button.dataset.updateNoticeModeValue,
      );
      reflectUpdateNoticeMode(mode);
      cachedStorageSet({ [UPDATE_NOTICE_MODE_KEY]: mode });
    });
  });

  updateNoticeDurationButtons.forEach((button) => {
    button.addEventListener("click", () => {
      if (button.disabled) return;
      const duration = normalizeUpdateNoticeDuration(
        button.dataset.updateNoticeDurationValue,
      );
      reflectUpdateNoticeDuration(duration);
      cachedStorageSet({ [UPDATE_NOTICE_DURATION_KEY]: duration });
    });
  });

  updateNoticeToastPositionButtons.forEach((button) => {
    button.addEventListener("click", () => {
      if (button.disabled) return;
      const position = normalizeUpdateNoticeToastPosition(
        button.dataset.updateNoticeToastPositionValue,
      );
      reflectUpdateNoticeToastPosition(position);
      cachedStorageSet({ [UPDATE_NOTICE_TOAST_POSITION_KEY]: position });
    });
  });

  // ── 카테고리 탭(좌측 탭 → 우측 패널 전환) ─────────────────────────────────
  // 팝업을 열 때마다 항상 첫 탭('전체')에서 시작한다(설정 팝업은 예측 가능성이
  // 직전 탭 기억보다 중요 → 마지막 탭을 저장하지 않는다).
  const tabButtons = Array.from(document.querySelectorAll(".settings-tab"));
  const panels = Array.from(document.querySelectorAll("[data-panel]"));
  const panelsScroll = document.querySelector(".settings-panels");
  const SETTINGS_KNOWN_FEATURES_KEY = "cheeseSettingsKnownFeatures";
  const SETTINGS_NEW_FEATURE_BASELINE_KEY =
    "cheeseSettingsNewFeatureBaselinePending";
  const SETTINGS_NEW_FEATURE_UPDATE_KEY =
    "cheeseSettingsNewFeatureUpdatePending";
  const newFeatureItems = Array.from(
    document.querySelectorAll(
      ".settings-item[data-new-feature], .settings-group-title[data-new-feature]",
    ),
  );
  const newFeatureState = {
    known: new Set(),
    pending: new Set(),
    ready: false,
  };

  function newFeatureItemId(item) {
    return String(item?.dataset?.newFeature || "").trim();
  }

  function newFeatureItemTab(item) {
    return item?.closest?.("[data-panel]")?.dataset?.panel || "";
  }

  let settingsDisclosures = null;
  function renderNewFeatureBadges() {
    newFeatureItems.forEach((item) => {
      item.classList.toggle(
        "is-new-feature",
        newFeatureState.pending.has(newFeatureItemId(item)),
      );
    });

    const tabCounts = new Map();
    newFeatureItems.forEach((item) => {
      const id = newFeatureItemId(item);
      const tab = newFeatureItemTab(item);
      if (!id || !tab || !newFeatureState.pending.has(id)) return;
      if (!tabCounts.has(tab)) tabCounts.set(tab, new Set());
      tabCounts.get(tab).add(id);
    });
    const totalCount = newFeatureState.pending.size;

    tabButtons.forEach((button) => {
      button.querySelector(".settings-tab-new-badge")?.remove();
      const tab = button.dataset.tab || "";
      const count = tab === "all" ? totalCount : tabCounts.get(tab)?.size || 0;
      button.classList.toggle("has-new-feature", count > 0);
      if (!count) return;
      const badge = document.createElement("span");
      badge.className = "settings-tab-new-badge";
      badge.textContent = tab === "all" ? `NEW ${count}` : "NEW";
      badge.setAttribute(
        "aria-label",
        tab === "all" ? `새 기능 ${count}개` : "새 기능 있음",
      );
      button.appendChild(badge);
    });
    settingsDisclosures?.refreshBadges();
  }

  const newFeatureReady = (async () => {
    const data = await cachedStorageGet([
      SETTINGS_KNOWN_FEATURES_KEY,
      SETTINGS_NEW_FEATURE_BASELINE_KEY,
      SETTINGS_NEW_FEATURE_UPDATE_KEY,
    ]);
    const allIds = new Set(
      newFeatureItems.map(newFeatureItemId).filter(Boolean),
    );
    const storedKnown = Array.isArray(data?.[SETTINGS_KNOWN_FEATURES_KEY])
      ? data[SETTINGS_KNOWN_FEATURES_KEY]
      : [];
    newFeatureState.known = new Set(
      storedKnown.filter((id) => typeof id === "string" && id),
    );

    // 신규 설치의 첫 설정 열기: 현재 선언된 기능을 모두 기준점으로 저장하고 배지는 생략한다.
    if (data?.[SETTINGS_NEW_FEATURE_BASELINE_KEY] === true) {
      allIds.forEach((id) => newFeatureState.known.add(id));
      cachedStorageSet({
        [SETTINGS_KNOWN_FEATURES_KEY]: Array.from(newFeatureState.known),
      });
      cachedStorageRemove([
        SETTINGS_NEW_FEATURE_BASELINE_KEY,
        SETTINGS_NEW_FEATURE_UPDATE_KEY,
      ]);
      newFeatureState.ready = true;
      renderNewFeatureBadges();
      return;
    }

    if (
      data?.[SETTINGS_NEW_FEATURE_UPDATE_KEY] === true ||
      Array.isArray(data?.[SETTINGS_KNOWN_FEATURES_KEY])
    ) {
      allIds.forEach((id) => {
        if (!newFeatureState.known.has(id)) newFeatureState.pending.add(id);
      });
    }
    newFeatureState.ready = true;
    renderNewFeatureBadges();
    if (!newFeatureState.pending.size) {
      cachedStorageRemove(SETTINGS_NEW_FEATURE_UPDATE_KEY);
    }
  })();

  function markNewFeatureTabSeen(tab) {
    if (!newFeatureState.ready) {
      void newFeatureReady.then(() => markNewFeatureTabSeen(tab));
      return;
    }
    const ids = new Set(
      newFeatureItems
        .filter((item) => newFeatureItemTab(item) === tab &&
          !item.closest(".is-feature-collapsed, .is-search-hidden, .settings-item[hidden]"))
        .map(newFeatureItemId)
        .filter((id) => newFeatureState.pending.has(id)),
    );
    if (!ids.size) return;
    ids.forEach((id) => {
      newFeatureState.pending.delete(id);
      newFeatureState.known.add(id);
    });
    cachedStorageSet({
      [SETTINGS_KNOWN_FEATURES_KEY]: Array.from(newFeatureState.known),
    });
    renderNewFeatureBadges();
    if (!newFeatureState.pending.size) {
      cachedStorageRemove(SETTINGS_NEW_FEATURE_UPDATE_KEY);
    }
  }

  let activeTab = "all"; // 검색 종료 시 복귀할 현재 탭
  // 왼쪽 탭 아래 그룹 목차(아코디언). 그룹이 2개 이상인 탭에만 생긴다.
  const tabOutline = CheeseSettingsUi.createTabOutline(
    document,
    document.querySelector(".settings-tabs"),
  );
  function selectTab(tab) {
    const valid = tabButtons.some((b) => b.dataset.tab === tab);
    const active = valid ? tab : "all";
    activeTab = active;
    tabButtons.forEach((btn) => {
      const on = btn.dataset.tab === active;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-selected", String(on));
    });
    panels.forEach((panel) => {
      // '전체'는 모든 패널 표시. 그 외엔 일치하는 패널만.
      panel.hidden = active !== "all" && panel.dataset.panel !== active;
    });
    // 선택한 탭의 그룹 목차만 펼친다.
    tabOutline.sync(active);
    // 선택한 탭을 탭 목록의 가운데쯤으로 옮긴다(위아래 끝은 자연히 덜 움직인다).
    centerActiveTab(active);
    // 탭 전환 시 우측 패널 스크롤을 최상단으로(이전 위치 잔류 방지).
    if (panelsScroll) panelsScroll.scrollTop = 0;
  }

  // 선택한 탭 버튼이 탭 목록의 세로 가운데에 오도록 스크롤한다.
  // ⚠ 목차가 펼쳐지며 높이가 바뀌므로 다음 프레임에 계산한다.
  // ⚠ 좁은 화면(가로 탭 줄)에서는 세로 스크롤이 없어 아무 일도 하지 않는다.
  //   scrollTop 을 건드려도 무해하지만 굳이 계산하지 않는다.
  function centerActiveTab(tab) {
    const nav = document.querySelector(".settings-tabs");
    if (!nav) return;
    // ⚠ rAF 한 번으로는 목차 높이가 아직 0 이다(hidden 해제 직후라 레이아웃
    //   반영 전). 두 번 기다려 펼쳐진 높이를 읽는다 — 실측에서 한 번만 쓰면
    //   목표가 190px 어긋났다.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const button = nav.querySelector(`[data-tab="${tab}"]`);
      if (!button) return;
      const room = nav.scrollHeight - nav.clientHeight;
      if (room <= 0) return; // 스크롤이 없으면(모두 보이면) 그대로 둔다
      // 선택한 탭 버튼 자체를 가운데에 둔다. 버튼+목차 덩어리의 중심을 맞추면
      // 목차가 길 때 버튼이 중앙에서 크게 밀려 올라간다.
      // 범위를 벗어나면 0~room 으로 잘라, 맨 위·맨 아래 탭은 자연히 덜 움직인다.
      const target =
        button.offsetTop - nav.clientHeight / 2 + button.offsetHeight / 2;
      nav.scrollTo({ top: Math.max(0, Math.min(room, target)), behavior: "smooth" });
    }));
  }

  tabButtons.forEach((btn) =>
    btn.addEventListener("click", (event) => {
      // 그룹 목차 클릭은 아래 nav 위임에서 처리한다(탭 전환/검색 종료 없음).
      if (event.target.closest?.("[data-settings-group-link]")) return;
      // 새 탭의 항목 옆 NEW를 실제로 볼 수 있도록, 진입 순간이 아니라 이전 탭을
      // 떠날 때 확인 처리한다. 같은 탭을 다시 누르는 것도 확인 동작으로 본다.
      const previousTab = activeTab;
      // 탭을 누르면 검색을 종료하고 그 탭으로 전환.
      if (searchInput && searchInput.value) {
        searchInput.value = "";
        applySettingsSearch("");
      }
      selectTab(btn.dataset.tab);
      CheeseSettingsUi.rememberTab(localStorage, activeTab);
      markNewFeatureTabSeen(previousTab);
    }),
  );
  const requestedSettingsTab = isSettingsTabView
    ? settingsPageParams.get("tab")
    : null;
  selectTab(CheeseSettingsUi.readLastTab(
    localStorage, tabButtons.map((button) => button.dataset.tab), requestedSettingsTab,
  ));

  openSettingsTabButton?.addEventListener("click", () => {
    const settingsUrl = new URL(chrome.runtime.getURL("settings.html"));
    settingsUrl.searchParams.set("view", "tab");
    settingsUrl.searchParams.set("tab", activeTab);
    if (chrome.tabs?.create) {
      chrome.tabs.create({ url: settingsUrl.toString() });
      return;
    }
    window.open(settingsUrl.toString(), "_blank", "noopener");
  });

  // 멀티뷰를 새 탭으로 연다. 시크릿 창에서 연 설정 팝업이면 고르기 화면에 시크릿에서 왔다고
  // 알린다(?incognito=1). 고르기 화면은 일반 창에 열리고(시크릿 탭에서는 확장 페이지가 열리지 않는다),
  // 시청 화면은 시크릿 창에 열린다.
  document
    .getElementById("openMultiviewButton")
    ?.addEventListener("click", async () => {
      let incognito = false;
      try {
        incognito = (await chrome.windows?.getCurrent?.())?.incognito === true;
      } catch {}
      const url = chrome.runtime.getURL(incognito ? "multiview.html?incognito=1" : "multiview.html");
      if (chrome.tabs?.create) {
        chrome.tabs.create({ url });
        return;
      }
      window.open(url, "_blank", "noopener");
    });

  // 나만의 재생목록 편집 화면을 새 탭으로 연다(머리 아이콘·다시보기 탭 버튼).
  for (const id of ["openPlaylistButton", "openPlaylist"]) {
    document.getElementById(id)?.addEventListener("click", () => {
      const url = chrome.runtime.getURL("playlist.html");
      if (chrome.tabs?.create) {
        chrome.tabs.create({ url });
        return;
      }
      window.open(url, "_blank", "noopener");
    });
  }

  // 제목 옆에 지금 확장 버전을 보인다.
  {
    const versionEl = document.getElementById("settingsVersion");
    const version = chrome.runtime?.getManifest?.().version || "";
    if (versionEl && version) {
      versionEl.textContent = `v${version}`;
      versionEl.title = `치즈 플래터 ${version}`;
      versionEl.hidden = false;
    }
  }

  // 구간 반복 관리 화면을 새 탭으로 연다(설정 > 다시보기 '저장한 반복 구간').
  document.getElementById("openAbLoop")?.addEventListener("click", () => {
    const url = chrome.runtime.getURL("abLoop.html");
    if (chrome.tabs?.create) {
      chrome.tabs.create({ url });
      return;
    }
    window.open(url, "_blank", "noopener");
  });

  // 채팅 리캡을 새 탭으로 연다.
  document.getElementById("openChatRecap")?.addEventListener("click", () => {
    const url = chrome.runtime.getURL("chatRecap.html");
    if (chrome.tabs?.create) {
      chrome.tabs.create({ url });
      return;
    }
    window.open(url, "_blank", "noopener");
  });

  // 내 채팅 보관함을 새 탭으로 연다.
  document.getElementById("openChatArchive")?.addEventListener("click", () => {
    const url = chrome.runtime.getURL("chatArchive.html");
    if (chrome.tabs?.create) {
      chrome.tabs.create({ url });
      return;
    }
    window.open(url, "_blank", "noopener");
  });

  // 후원·구독 통계를 새 탭으로 연다.
  document.getElementById("openSupportStats")?.addEventListener("click", () => {
    const url = chrome.runtime.getURL("supportStats.html");
    if (chrome.tabs?.create) {
      chrome.tabs.create({ url });
      return;
    }
    window.open(url, "_blank", "noopener");
  });

  // 나만의 재생목록: 접은 패널을 재생바 모양으로 보이기(기본 켬).
  const PLAYLIST_MINI_PLAYER_KEY = "cheesePlaylistMiniPlayer";
  const playlistMiniToggle = document.querySelector("[data-playlist-mini-player]");
  void (async () => {
    try {
      const data = await cachedStorageGet(PLAYLIST_MINI_PLAYER_KEY);
      if (playlistMiniToggle) playlistMiniToggle.checked = data?.[PLAYLIST_MINI_PLAYER_KEY] !== false;
    } catch {}
  })();
  playlistMiniToggle?.addEventListener("change", () => {
    try {
      cachedStorageSet({ [PLAYLIST_MINI_PLAYER_KEY]: playlistMiniToggle.checked });
    } catch {}
  });

  // 나만의 재생목록: 헤더/사이드바 버튼.
  //   재생목록 버튼(재생 중이 아닐 때 목록 고르기): 켜기/끄기(기본 켬) + └ 위치
  //   패널 최소화 버튼 위치(재생 중 최소화했을 때 다시 열기): 따로 정한다
  // 위치는 헤더 기본 / 사이드바. 선택 표시는 .is-active 로 그린다(settings.css).
  function bindPlaylistTarget(selector, valueAttr, storageKey, values = ["header", "sidebar"]) {
    const [fallback, other] = values;
    const group = document.querySelector(selector);
    const paint = (value) => {
      group?.querySelectorAll(`[${valueAttr}]`).forEach((button) => {
        const on = button.getAttribute(valueAttr) === value;
        button.setAttribute("aria-checked", String(on));
        button.classList.toggle("is-active", on);
      });
    };
    void (async () => {
      try {
        const data = await cachedStorageGet(storageKey);
        paint(data?.[storageKey] === other ? other : fallback);
      } catch {}
    })();
    group?.addEventListener("click", (event) => {
      const button = event.target.closest(`[${valueAttr}]`);
      if (!button || button.disabled) return;
      const value = button.getAttribute(valueAttr) === other ? other : fallback;
      paint(value);
      try {
        cachedStorageSet({ [storageKey]: value });
      } catch {}
    });
    return group;
  }
  const PLAYLIST_LIBRARY_BUTTON_KEY = "cheesePlaylistLibraryButton";
  const PLAYLIST_LIBRARY_TARGET_KEY = "cheesePlaylistLibraryTarget";
  const PLAYLIST_MINIMIZE_TARGET_KEY = "cheesePlaylistMinimizeTarget";
  const playlistLibraryToggle = document.querySelector("[data-playlist-library-button]");
  const playlistLibraryTargetGroup = bindPlaylistTarget("[data-playlist-library-target]", "data-playlist-library-target-value", PLAYLIST_LIBRARY_TARGET_KEY);
  // └ 카드 열기(재생목록 버튼에만): 호버(기본) / 클릭.
  const playlistLibraryOpenGroup = bindPlaylistTarget("[data-playlist-library-open]", "data-playlist-library-open-value", "cheesePlaylistLibraryOpen", ["hover", "click"]);
  bindPlaylistTarget("[data-playlist-minimize-target]", "data-playlist-minimize-target-value", PLAYLIST_MINIMIZE_TARGET_KEY);
  // 치지직 재생목록(다시보기 재생목록 패널): 접은 패널 재생바(기본 켬) · 최소화 버튼 위치 — 나만의 재생목록과 따로.
  const CHZZK_PLAYLIST_MINI_PLAYER_KEY = "cheeseChzzkPlaylistMiniPlayer";
  const chzzkPlaylistMiniToggle = document.querySelector("[data-chzzk-playlist-mini-player]");
  void (async () => {
    try {
      const data = await cachedStorageGet(CHZZK_PLAYLIST_MINI_PLAYER_KEY);
      if (chzzkPlaylistMiniToggle) chzzkPlaylistMiniToggle.checked = data?.[CHZZK_PLAYLIST_MINI_PLAYER_KEY] !== false;
    } catch {}
  })();
  chzzkPlaylistMiniToggle?.addEventListener("change", () => {
    try {
      cachedStorageSet({ [CHZZK_PLAYLIST_MINI_PLAYER_KEY]: chzzkPlaylistMiniToggle.checked });
    } catch {}
  });
  bindPlaylistTarget("[data-chzzk-playlist-minimize-target]", "data-chzzk-playlist-minimize-target-value", "cheeseChzzkPlaylistMinimizeTarget");
  // 재생목록 버튼을 끄면 └ 위치는 잠근다(값은 그대로 둔다).
  function reflectPlaylistLibraryLock() {
    const disabled = playlistLibraryToggle ? !playlistLibraryToggle.checked : false;
    for (const group of [playlistLibraryTargetGroup, playlistLibraryOpenGroup]) {
      group?.setAttribute("aria-disabled", String(disabled));
      group?.closest(".settings-item")?.classList.toggle("is-locked", disabled);
      group?.querySelectorAll("button").forEach((button) => {
        button.disabled = disabled;
      });
    }
  }
  void (async () => {
    try {
      const data = await cachedStorageGet(PLAYLIST_LIBRARY_BUTTON_KEY);
      if (playlistLibraryToggle) playlistLibraryToggle.checked = data?.[PLAYLIST_LIBRARY_BUTTON_KEY] !== false;
    } catch {}
    reflectPlaylistLibraryLock();
  })();
  playlistLibraryToggle?.addEventListener("change", () => {
    reflectPlaylistLibraryLock();
    try {
      cachedStorageSet({ [PLAYLIST_LIBRARY_BUTTON_KEY]: playlistLibraryToggle.checked });
    } catch {}
  });

  // 시청 시간 기록: 켜고 끄기(기본 꺼짐) + 통계 화면 열기.
  const WATCH_TIME_ENABLED_KEY = "cheeseWatchTime";
  const watchTimeToggle = document.querySelector("[data-watch-time-enabled]");
  void (async () => {
    try {
      const data = await cachedStorageGet(WATCH_TIME_ENABLED_KEY);
      if (watchTimeToggle) watchTimeToggle.checked = data?.[WATCH_TIME_ENABLED_KEY] === true;
    } catch {}
  })();
  watchTimeToggle?.addEventListener("change", () => {
    try {
      cachedStorageSet({ [WATCH_TIME_ENABLED_KEY]: watchTimeToggle.checked });
    } catch {}
  });
  document.getElementById("openWatchTime")?.addEventListener("click", () => {
    const url = chrome.runtime.getURL("watchTime.html");
    if (chrome.tabs?.create) {
      chrome.tabs.create({ url });
      return;
    }
    window.open(url, "_blank", "noopener");
  });

  // 통나무파워 획득 내역을 새 탭으로 연다(수신함 탭·채팅 팝업과 같은 페이지).
  document.getElementById("openLogStats")?.addEventListener("click", () => {
    const url = chrome.runtime.getURL("logPowerStats.html");
    if (chrome.tabs?.create) {
      chrome.tabs.create({ url });
      return;
    }
    window.open(url, "_blank", "noopener");
  });

  // 설정 팝업을 닫을 때 마지막으로 보고 있던 탭도 확인 처리한다. storage.set 호출은
  // 동기적으로 큐에 올리고, 실제 저장 완료를 기다리느라 팝업 닫힘을 막지는 않는다.
  window.addEventListener("pagehide", () => {
    markNewFeatureTabSeen(activeTab);
  });

  // 상세 설명도 검색하며 명시적인 부모 항목을 함께 표시한다.
  CheeseSettingsUi.prepareHelp(document);
  settingsDisclosures = CheeseSettingsUi.createDisclosures(document, localStorage);
  const searchInput = document.querySelector("[data-settings-search]");
  const searchClear = document.querySelector("[data-settings-search-clear]");
  const searchEmpty = document.querySelector("[data-settings-search-empty]");
  const searchSummary = document.querySelector("[data-settings-search-summary]");
  const settingsSearch = CheeseSettingsUi.createSearch(document, settingsDisclosures);

  function escapeHtml(s) {
    return s.replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  }
  function escapeRegExp(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
  function applySettingsSearch(rawQuery) {
    const q = rawQuery.trim().toLowerCase();
    if (searchClear) searchClear.hidden = q === "";
    if (searchSummary) searchSummary.hidden = q === "";
    if (q === "") {
      settingsSearch.clear();
      if (searchEmpty) searchEmpty.hidden = true;
      selectTab(activeTab);
      return;
    }
    // 검색 중: 탭바는 모두 비활성, 매칭 항목만 표시.
    tabButtons.forEach((btn) => {
      btn.classList.remove("is-active");
      btn.setAttribute("aria-selected", "false");
    });
    const count = settingsSearch.apply(q);
    if (searchEmpty) searchEmpty.hidden = count > 0;
    if (searchSummary) searchSummary.textContent = `검색 결과 ${count}개`;
    if (panelsScroll) panelsScroll.scrollTop = 0;
  }

  searchInput?.addEventListener("input", () =>
    applySettingsSearch(searchInput.value),
  );
  searchInput?.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && searchInput.value) {
      e.preventDefault();
      searchInput.value = "";
      applySettingsSearch("");
    }
  });
  searchClear?.addEventListener("click", () => {
    if (!searchInput) return;
    searchInput.value = "";
    applySettingsSearch("");
    searchInput.focus();
  });

  const FEATURE_HIDDEN_KEY = "cheeseFeatureHidden";
  // 미설정 시 기본 체크인 항목. 기존 동작을 유지해야 하는 영역도 여기에 포함한다.
  const DEFAULT_CHECKED = new Set([
    // 재생목록 담기 버튼·채널 재생목록 미리보기는 켬이 기본(content.js 의 FEATURE_DEFAULT_TRUE 와 맞춘다).
    "playlist",
    "chzzkPlaylistPreview",
    "chzzkPlaylistPanel",
    // 채팅 입력창 지연 표시의 버퍼 함께 표시(지연 표시를 켜면 버퍼도 나오는 게 기본).
    "chatInputLatencyBuffer",
    // 채팅 더보기 메뉴의 '치즈 플래터 채팅 사이즈' 줄(기본 켬).
    "chatScaleMenuRow",
    // 검색 결과 채널 카드의 '채팅' 버튼(기본 켬).
    "searchChatButton",
    // 채팅 자동 복구와 복구 알림(기본 켬, content.js FEATURE_DEFAULT_TRUE 와 맞춘다).
    "chatAutoRecover",
    "chatAutoRecoverNotice",
    // 채널 메모 하위 옵션(채널 메모 자체는 기본 끔, content.js FEATURE_DEFAULT_TRUE 와 맞춘다).
    "channelMemoFollowLog",
    "channelMemoLists",
    "channelMemoListSidebar",
    "channelMemoListHeader",
    "channelMemoListFollowing",
    "channelMemoListSearch",
    "sbFollowFavEnabled",
    "sbFollowGroupEnabled",
    // 즐겨찾기 버튼을 둘 페이지. 부모를 켜면 네 곳 모두가 기본이다.
    "sbFollowPageFavLive",
    "sbFollowPageFavVideo",
    "sbFollowPageFavChannel",
    "sbFollowPageFavSearch",
    // 저장값은 기존 숨김 플래그 그대로 둔다. 화면의 표시 토글만 반대로 보여 준다.
    "loungeNews",
    // 수신함 커뮤니티 소식도 채널별 요청이 필요하므로 opt-in 으로 둔다.
    "inboxCommunityNews",
    // 수신함 드롭스 탭도 탭 줄을 넓히므로 opt-in.
    "inboxDrops",
    // 수신함 방송 변경 탭도 1분마다 팔로잉 라이브 목록을 받으므로 opt-in.
    "inboxLiveChange",
    // 아래도 기본 숨김. content.js 의 FEATURE_DEFAULT_TRUE 와 맞춘다(실시간 따라잡기는 2026-11-28 부터 기본 표시).
    "liveRewind",
    "searchVideos",
    "searchClips",
    "speedButton",
    "abLoopButton",
  ]);
  const inputs = Array.from(document.querySelectorAll("[data-feature]"));
  const CLIP_EDITOR_ARROW_STEP_KEY = "cheeseClipEditorArrowStepS";
  const CLIP_EDITOR_SHIFT_STEP_KEY = "cheeseClipEditorShiftArrowStepS";
  const CLIP_EDITOR_BOUNDARY_STEP_KEY = "cheeseClipEditorBoundaryStepS";
  const CLIP_EDITOR_BOUNDARY_OUTER_STEP_KEY =
    "cheeseClipEditorBoundaryOuterStepS";
  const clipEditorPrecisionInput = document.querySelector(
    '[data-feature="clipEditorPrecision"]',
  );
  const clipEditorStepPickers = Array.from(
    document.querySelectorAll("[data-clip-editor-step-picker]"),
  );
  const clipEditorArrowStepPicker = document.querySelector(
    '[data-clip-editor-step-picker="arrow"]',
  );
  const clipEditorShiftStepPicker = document.querySelector(
    '[data-clip-editor-step-picker="shift"]',
  );
  const clipEditorBoundaryStepPicker = document.querySelector(
    '[data-clip-editor-step-picker="boundary"]',
  );
  const clipEditorBoundaryOuterStepPicker = document.querySelector(
    '[data-clip-editor-step-picker="boundaryOuter"]',
  );

  function normalizeClipEditorArrowStep(value) {
    const number = Number(value);
    return Number.isFinite(number)
      ? Math.min(5, Math.max(1, Math.round(number)))
      : 5;
  }

  function normalizeClipEditorShiftStep(value) {
    const number = Number(value);
    return Number.isFinite(number)
      ? Math.min(0.9, Math.max(0.1, Math.round(number * 10) / 10))
      : 0.1;
  }

  function normalizeClipEditorBoundaryStep(value) {
    const number = Number(value);
    return Number.isFinite(number)
      ? Math.min(1, Math.max(0.1, Math.round(number * 10) / 10))
      : 0.1;
  }

  function normalizeClipEditorBoundaryOuterStep(value) {
    const number = Number(value);
    return Number.isFinite(number)
      ? Math.min(10, Math.max(1, Math.round(number)))
      : 1;
  }

  function reflectClipEditorStepAvailability() {
    const disabled = !clipEditorPrecisionInput?.checked;
    clipEditorStepPickers.forEach((picker) => {
      const trigger = picker.querySelector("[data-clip-editor-step-trigger]");
      if (trigger) trigger.disabled = disabled;
      if (disabled) closeClipEditorStepPicker(picker);
    });
  }

  function normalizeClipEditorStepValue(picker, value) {
    const type = picker?.dataset.clipEditorStepPicker;
    if (type === "shift") return normalizeClipEditorShiftStep(value);
    if (type === "boundary") return normalizeClipEditorBoundaryStep(value);
    if (type === "boundaryOuter") {
      return normalizeClipEditorBoundaryOuterStep(value);
    }
    return normalizeClipEditorArrowStep(value);
  }

  function setClipEditorStepValue(picker, value) {
    if (!picker) return;
    const normalized = normalizeClipEditorStepValue(picker, value);
    const stringValue = String(normalized);
    picker.dataset.value = stringValue;
    const trigger = picker.querySelector("[data-clip-editor-step-trigger]");
    const label = picker.querySelector("[data-clip-editor-step-label]");
    if (trigger) trigger.dataset.value = stringValue;
    if (label) label.textContent = `${stringValue}초`;
    picker
      .querySelectorAll("[data-clip-editor-step-list] [role='option']")
      .forEach((option) => {
        option.setAttribute(
          "aria-selected",
          String(option.dataset.value === stringValue),
        );
      });
  }

  function closeClipEditorStepPicker(picker) {
    if (!picker) return;
    const trigger = picker.querySelector("[data-clip-editor-step-trigger]");
    const list = picker.querySelector("[data-clip-editor-step-list]");
    picker.classList.remove("is-open");
    trigger?.setAttribute("aria-expanded", "false");
    if (list) list.hidden = true;
  }

  function closeAllClipEditorStepPickers(except = null) {
    clipEditorStepPickers.forEach((picker) => {
      if (picker !== except) closeClipEditorStepPicker(picker);
    });
  }

  function positionClipEditorStepList(picker) {
    const trigger = picker?.querySelector("[data-clip-editor-step-trigger]");
    const list = picker?.querySelector("[data-clip-editor-step-list]");
    if (!trigger || !list) return;
    const rect = trigger.getBoundingClientRect();
    list.style.left = `${Math.round(rect.left)}px`;
    list.style.top = `${Math.round(rect.bottom + 4)}px`;
    list.style.minWidth = `${Math.round(rect.width)}px`;
    list.style.maxHeight = `${Math.max(
      120,
      window.innerHeight - rect.bottom - 16,
    )}px`;
  }

  function openClipEditorStepPicker(picker) {
    const trigger = picker?.querySelector("[data-clip-editor-step-trigger]");
    const list = picker?.querySelector("[data-clip-editor-step-list]");
    if (!picker || !trigger || !list || trigger.disabled) return;
    closeAllClipEditorStepPickers(picker);
    picker.classList.add("is-open");
    trigger.setAttribute("aria-expanded", "true");
    list.hidden = false;
    positionClipEditorStepList(picker);
  }

  function saveClipEditorStepValue(picker, rawValue) {
    if (!picker) return;
    const value = normalizeClipEditorStepValue(picker, rawValue);
    const type = picker.dataset.clipEditorStepPicker;
    const key =
      type === "shift"
        ? CLIP_EDITOR_SHIFT_STEP_KEY
        : type === "boundary"
          ? CLIP_EDITOR_BOUNDARY_STEP_KEY
          : type === "boundaryOuter"
            ? CLIP_EDITOR_BOUNDARY_OUTER_STEP_KEY
            : CLIP_EDITOR_ARROW_STEP_KEY;
    setClipEditorStepValue(picker, value);
    try {
      cachedStorageSet({ [key]: value });
    } catch {}
  }

  // 로드가 성공적으로 끝나기 전엔 save() 로 전체(cheeseFeatureHidden)를 덮어쓰지 않는다.
  // 로드 실패/미완료 상태에서 저장하면 모든 토글이 기본값(unchecked)으로 확정돼 기존
  // 설정 전체가 유실되기 때문이다(과거 이 사고가 있었다). 로드가 확실히 끝난 뒤에만 true.
  let featureFlagsLoaded = false;
  async function load() {
    let saved = {};
    let ok = false;
    try {
      const data = await cachedStorageGet(FEATURE_HIDDEN_KEY);
      ok = true; // get 이 예외 없이 완료됨 = 저장값을 정상적으로 읽음(값 없으면 {}).
      const value = data?.[FEATURE_HIDDEN_KEY];
      if (value && typeof value === "object") saved = value;
    } catch {
      // 로드 실패 → ok=false 로 저장을 잠근다(전체 덮어쓰기 사고 방지).
    }
    inputs.forEach((input) => {
      const key = input.dataset.feature;
      const v = saved[key];
      input.checked = CheeseSettingsUi.checkedFromStored(
        input, typeof v === "boolean" ? v : DEFAULT_CHECKED.has(key),
      );
    });
    settingsDisclosures?.refresh?.();
    reflectClipEditorStepAvailability();
    reflectChatTimeFormatAvailability();
    reflectLoungeRefreshAvailability();
    // 전제 조건 잠금은 이 함수보다 뒤에서 정의된다(저장값이 채워진 지금 맞춘다).
    syncPrereqLocks?.();
    reflectLogPowerTimerAutoNote();
    reflectFollowAutoExpandLocks();
    if (ok) featureFlagsLoaded = true;
  }

  function save() {
    // 로드 완료 전에는 저장하지 않는다(기본값 전체 덮어쓰기 사고 방지).
    if (!featureFlagsLoaded) return;
    // ⚠ 저장된 값 위에 덮어쓴다. 화면의 data-feature 스위치로만 새로 만들면 다른 곳에서 쓰는
    //   값(재생 속도 버튼 speedButton 은 '사용' 스위치를 뒤집어 저장한다)이 빠져, 다른 스위치를
    //   하나만 바꿔도 그 기능이 기본값(숨김)으로 돌아갔다.
    const stored = storageCacheData?.[FEATURE_HIDDEN_KEY];
    const flags =
      stored && typeof stored === "object" && !Array.isArray(stored) ? { ...stored } : {};
    inputs.forEach((input) => {
      flags[input.dataset.feature] = CheeseSettingsUi.storedFromChecked(input);
    });
    try {
      cachedStorageSet({ [FEATURE_HIDDEN_KEY]: flags });
    } catch {
      // 저장 실패는 무시(다음 변경 때 재시도됨).
    }
  }

  inputs.forEach((input) => input.addEventListener("change", save));
  // 직접 바꾼 스위치를 기록한다(위 SETTINGS_STORAGE_KEYS 의 cheeseFeatureUserSet 설명).
  const FEATURE_USER_SET_KEY = "cheeseFeatureUserSet";
  inputs.forEach((input) =>
    input.addEventListener("change", (event) => {
      if (!event.isTrusted || !featureFlagsLoaded) return;
      const key = input.dataset.feature;
      const prev = storageCacheData?.[FEATURE_USER_SET_KEY];
      const map = prev && typeof prev === "object" && !Array.isArray(prev) ? { ...prev } : {};
      if (map[key] === true) return;
      map[key] = true;
      try {
        cachedStorageSet({ [FEATURE_USER_SET_KEY]: map });
      } catch {}
    }),
  );
  clipEditorPrecisionInput?.addEventListener(
    "change",
    reflectClipEditorStepAvailability,
  );
  load();

  (async () => {
    try {
      const data = await cachedStorageGet([
        CLIP_EDITOR_ARROW_STEP_KEY,
        CLIP_EDITOR_SHIFT_STEP_KEY,
        CLIP_EDITOR_BOUNDARY_STEP_KEY,
        CLIP_EDITOR_BOUNDARY_OUTER_STEP_KEY,
      ]);
      setClipEditorStepValue(
        clipEditorArrowStepPicker,
        data?.[CLIP_EDITOR_ARROW_STEP_KEY],
      );
      setClipEditorStepValue(
        clipEditorShiftStepPicker,
        data?.[CLIP_EDITOR_SHIFT_STEP_KEY],
      );
      setClipEditorStepValue(
        clipEditorBoundaryStepPicker,
        data?.[CLIP_EDITOR_BOUNDARY_STEP_KEY],
      );
      setClipEditorStepValue(
        clipEditorBoundaryOuterStepPicker,
        data?.[CLIP_EDITOR_BOUNDARY_OUTER_STEP_KEY],
      );
    } catch {
      setClipEditorStepValue(clipEditorArrowStepPicker, 5);
      setClipEditorStepValue(clipEditorShiftStepPicker, 0.1);
      setClipEditorStepValue(clipEditorBoundaryStepPicker, 0.1);
      setClipEditorStepValue(clipEditorBoundaryOuterStepPicker, 1);
    }
  })();

  clipEditorStepPickers.forEach((picker) => {
    const trigger = picker.querySelector("[data-clip-editor-step-trigger]");
    const list = picker.querySelector("[data-clip-editor-step-list]");
    trigger?.addEventListener("click", () => {
      if (picker.classList.contains("is-open")) {
        closeClipEditorStepPicker(picker);
      } else {
        openClipEditorStepPicker(picker);
      }
    });
    list?.addEventListener("click", (event) => {
      const option = event.target.closest("[role='option'][data-value]");
      if (!option) return;
      saveClipEditorStepValue(picker, option.dataset.value);
      closeClipEditorStepPicker(picker);
      trigger?.focus();
    });
    list?.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      closeClipEditorStepPicker(picker);
      trigger?.focus();
    });
  });
  document.addEventListener("click", (event) => {
    if (event.target.closest("[data-clip-editor-step-picker]")) return;
    closeAllClipEditorStepPickers();
  });
  let clipEditorStepPositionFrame = 0;
  function scheduleClipEditorStepPickerPosition() {
    cancelAnimationFrame(clipEditorStepPositionFrame);
    clipEditorStepPositionFrame = requestAnimationFrame(() => {
      clipEditorStepPositionFrame = 0;
      const panelRect = panelsScroll?.getBoundingClientRect();
      clipEditorStepPickers.forEach((picker) => {
        if (!picker.classList.contains("is-open")) return;
        const trigger = picker.querySelector(
          "[data-clip-editor-step-trigger]",
        );
        const rect = trigger?.getBoundingClientRect();
        if (
          !rect ||
          (panelRect &&
            (rect.bottom < panelRect.top || rect.top > panelRect.bottom))
        ) {
          closeClipEditorStepPicker(picker);
          return;
        }
        positionClipEditorStepList(picker);
      });
    });
  }
  // 확장 아이콘 팝업은 내부 고정 요소를 표시할 때 viewport resize/미세 스크롤을
  // 발생시킬 수 있다. 이 이벤트에서 닫으면 방금 연 메뉴가 즉시 사라지므로 재배치한다.
  window.addEventListener("resize", scheduleClipEditorStepPickerPosition);
  panelsScroll?.addEventListener(
    "scroll",
    scheduleClipEditorStepPickerPosition,
  );

  // ── 채팅 시간 표시 형식·테마별 글자 색상 ───────────────────────────────────
  // ── 채팅 리캡(내 채팅 기록) ───────────────────────────────────────────────
  const CHAT_RECAP_ENABLED_KEY = "cheeseChatRecap";
  const CHAT_RECAP_RETENTION_KEY = "cheeseChatRecapRetentionDays";

  function bindChatRecapSettings() {
    const toggle = document.querySelector("[data-chat-recap-enabled]");
    const retentionItem = document.querySelector(
      "[data-chat-recap-retention-item]",
    );
    const retentionButtons = Array.from(
      document.querySelectorAll("[data-chat-recap-retention-value]"),
    );
    if (!toggle) return;

    function reflectRetention(value) {
      const v = String(Number(value) || 0);
      retentionButtons.forEach((button) => {
        const active = button.dataset.chatRecapRetentionValue === v;
        button.classList.toggle("is-active", active);
        button.setAttribute("aria-checked", String(active));
      });
    }

    // 기록이 꺼져 있으면 보관 기간은 의미가 없다 → 잠근다.
    function reflectAvailability() {
      const disabled = !toggle.checked;
      retentionButtons.forEach((button) => {
        button.disabled = disabled;
      });
      retentionItem?.classList.toggle("is-locked", disabled);
    }

    void (async () => {
      const data = await cachedStorageGet([
        CHAT_RECAP_ENABLED_KEY,
        CHAT_RECAP_RETENTION_KEY,
      ]);
      toggle.checked = data?.[CHAT_RECAP_ENABLED_KEY] === true; // 기본 꺼짐
      reflectRetention(data?.[CHAT_RECAP_RETENTION_KEY]);
      reflectAvailability();
    })();

    toggle.addEventListener("change", () => {
      cachedStorageSet({ [CHAT_RECAP_ENABLED_KEY]: toggle.checked });
      reflectAvailability();
    });

    retentionButtons.forEach((button) => {
      button.addEventListener("click", () => {
        const value = Number(button.dataset.chatRecapRetentionValue) || 0;
        cachedStorageSet({ [CHAT_RECAP_RETENTION_KEY]: value });
        reflectRetention(value);
      });
    });
  }

  bindChatRecapSettings();

  const CHAT_TIME_FORMAT_KEY = "cheeseChatTimeFormat";
  const CHAT_TIME_COLORS_KEY = "cheeseChatTimeColors";
  const CHAT_TIME_COLORS_DEFAULT = Object.freeze({
    enabled: false,
    light: "#000000",
    dark: "#ffffff",
  });
  const chatShowTimeInput = document.querySelector(
    '[data-feature="chatShowTime"]',
  );
  const chatTimeFormatItem = document.querySelector(
    "[data-chat-time-format-item]",
  );
  const chatTimeFormatButtons = Array.from(
    document.querySelectorAll("[data-chat-time-format-value]"),
  );
  const chatTimeColorItem = document.querySelector(
    "[data-chat-time-color-item]",
  );
  const chatTimeColorEnabledInput = document.querySelector(
    "[data-chat-time-color-enabled]",
  );
  const chatTimeColorEditor = document.querySelector(
    "[data-chat-time-color-editor]",
  );
  const chatTimeColorLightInput = document.querySelector(
    "[data-chat-time-color-light]",
  );
  const chatTimeColorDarkInput = document.querySelector(
    "[data-chat-time-color-dark]",
  );
  const chatTimeColorReset = document.querySelector(
    "[data-chat-time-color-reset]",
  );
  let chatTimeMoaLocked = false;
  let chatTimeColors = { ...CHAT_TIME_COLORS_DEFAULT };
  let chatTimeColorsSaveTimer = 0;

  function normalizeChatTimeFormat(value) {
    return value === "12h-en" || value === "12h-ko" ? value : "24h";
  }

  function normalizeChatTimeColor(value, fallback) {
    const color = String(value || "")
      .trim()
      .toLowerCase();
    return /^#[0-9a-f]{6}$/.test(color) ? color : fallback;
  }

  function normalizeChatTimeColors(value) {
    const config = value && typeof value === "object" ? value : {};
    return {
      enabled: config.enabled === true,
      light: normalizeChatTimeColor(
        config.light,
        CHAT_TIME_COLORS_DEFAULT.light,
      ),
      dark: normalizeChatTimeColor(config.dark, CHAT_TIME_COLORS_DEFAULT.dark),
    };
  }

  function reflectChatTimeFormat(value) {
    const normalized = normalizeChatTimeFormat(value);
    chatTimeFormatButtons.forEach((button) => {
      const active = button.dataset.chatTimeFormatValue === normalized;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-checked", String(active));
    });
  }
  function reflectChatTimeFormatAvailability() {
    const disabled = chatTimeMoaLocked || !chatShowTimeInput?.checked;
    chatTimeFormatButtons.forEach((button) => {
      button.disabled = disabled;
    });
    chatTimeFormatItem?.classList.toggle("is-locked", disabled);
    // 시간 글자 크기도 같은 조건으로 잠근다. ⚠ 이 함수는 아래 크기 설정 코드보다 먼저
    //   불릴 수 있어(TDZ) 캡처 변수 대신 DOM 에서 직접 찾는다.
    for (const sel of ["[data-chat-time-size]", "[data-chat-time-size-num]", "[data-chat-time-size-reset]"]) {
      const el = document.querySelector(sel);
      if (el) el.disabled = disabled;
    }
    document.querySelector("[data-chat-time-size-item]")?.classList.toggle("is-locked", disabled);
    reflectChatTimeColors();
  }

  function reflectChatTimeColorInput(input, color, disabled) {
    if (!input) return;
    const displayColor = color.toUpperCase();
    input.value = displayColor;
    input.disabled = disabled;
    const field = input.closest(".clr-field");
    if (field) {
      field.style.color = displayColor;
      field.classList.toggle("is-disabled", disabled);
      const trigger = field.querySelector("button");
      if (trigger) trigger.disabled = disabled;
    }
  }

  function reflectChatTimeColors() {
    const unavailable = chatTimeMoaLocked || !chatShowTimeInput?.checked;
    const editorDisabled = unavailable || !chatTimeColors.enabled;
    if (chatTimeColorEnabledInput) {
      chatTimeColorEnabledInput.checked = chatTimeColors.enabled;
      chatTimeColorEnabledInput.disabled = unavailable;
    }
    reflectChatTimeColorInput(
      chatTimeColorLightInput,
      chatTimeColors.light,
      editorDisabled,
    );
    reflectChatTimeColorInput(
      chatTimeColorDarkInput,
      chatTimeColors.dark,
      editorDisabled,
    );
    if (chatTimeColorReset) chatTimeColorReset.disabled = editorDisabled;
    chatTimeColorEditor?.setAttribute("aria-disabled", String(editorDisabled));
    chatTimeColorItem?.classList.toggle("is-locked", unavailable);
    chatTimeColorItem?.classList.toggle("is-disabled", editorDisabled);
  }

  function updateChatTimeColors(patch, save = true) {
    chatTimeColors = normalizeChatTimeColors({
      ...chatTimeColors,
      ...patch,
    });
    reflectChatTimeColors();
    if (!save) return;
    clearTimeout(chatTimeColorsSaveTimer);
    chatTimeColorsSaveTimer = 0;
    try {
      cachedStorageSet({ [CHAT_TIME_COLORS_KEY]: chatTimeColors });
    } catch {}
  }

  function scheduleChatTimeColorsSave() {
    clearTimeout(chatTimeColorsSaveTimer);
    chatTimeColorsSaveTimer = window.setTimeout(() => {
      chatTimeColorsSaveTimer = 0;
      try {
        cachedStorageSet({ [CHAT_TIME_COLORS_KEY]: chatTimeColors });
      } catch {}
    }, 120);
  }

  (async () => {
    let format = "24h";
    try {
      const data = await cachedStorageGet(CHAT_TIME_FORMAT_KEY);
      format = normalizeChatTimeFormat(data?.[CHAT_TIME_FORMAT_KEY]);
    } catch {}
    reflectChatTimeFormat(format);
    reflectChatTimeFormatAvailability();
  })();
  (async () => {
    try {
      const data = await cachedStorageGet(CHAT_TIME_COLORS_KEY);
      chatTimeColors = normalizeChatTimeColors(data?.[CHAT_TIME_COLORS_KEY]);
    } catch {
      chatTimeColors = { ...CHAT_TIME_COLORS_DEFAULT };
    }
    reflectChatTimeColors();
  })();
  chatTimeFormatButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const format = normalizeChatTimeFormat(
        button.dataset.chatTimeFormatValue,
      );
      reflectChatTimeFormat(format);
      try {
        cachedStorageSet({ [CHAT_TIME_FORMAT_KEY]: format });
      } catch {}
    });
  });
  chatTimeColorEnabledInput?.addEventListener("change", () => {
    updateChatTimeColors({
      enabled: chatTimeColorEnabledInput.checked,
    });
  });
  function bindChatTimeColorInput(input, key) {
    input?.addEventListener("input", () => {
      const color = normalizeChatTimeColor(input.value, "");
      if (!color) return;
      updateChatTimeColors({ [key]: color }, false);
      scheduleChatTimeColorsSave();
    });
    input?.addEventListener("change", () => {
      const color = normalizeChatTimeColor(input.value, "");
      if (!color) {
        reflectChatTimeColors();
        return;
      }
      updateChatTimeColors({ [key]: color });
    });
  }
  bindChatTimeColorInput(chatTimeColorLightInput, "light");
  bindChatTimeColorInput(chatTimeColorDarkInput, "dark");
  chatTimeColorReset?.addEventListener("click", () => {
    updateChatTimeColors({
      light: CHAT_TIME_COLORS_DEFAULT.light,
      dark: CHAT_TIME_COLORS_DEFAULT.dark,
    });
  });
  chatShowTimeInput?.addEventListener("change", () => {
    reflectChatTimeFormatAvailability();
  });
  reflectChatTimeColors();

  // ── 채팅 작성 기기 아이콘: 시간 앞/뒤 + 사용자 SVG/이미지 ─────────────────
  const CHAT_OS_ICONS_KEY = "cheeseChatOsIcons";
  const CHAT_OS_ICON_POSITION_KEY = "cheeseChatOsIconPosition";
  const CHAT_OS_TYPES = ["PC", "AOS", "IOS"];
  const CHAT_OS_IMAGE_SOURCE_MAX_BYTES = 2 * 1024 * 1024;
  const CHAT_OS_IMAGE_OUTPUT_MAX_BYTES = 50 * 1024;
  const CHAT_OS_IMAGE_SIZE = 64;
  const CHAT_OS_DEFAULT_SVG = Object.freeze({
    PC: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="20" height="14" x="2" y="3" rx="2"/><line x1="8" x2="16" y1="21" y2="21"/><line x1="12" x2="12" y1="17" y2="21"/></svg>',
    AOS: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/></svg>',
    IOS: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 6.528V3a1 1 0 0 1 1-1h0"/><path d="M18.237 21A15 15 0 0 0 22 11a6 6 0 0 0-10-4.472A6 6 0 0 0 2 11a15.1 15.1 0 0 0 3.763 10 3 3 0 0 0 3.648.648 5.5 5.5 0 0 1 5.178 0A3 3 0 0 0 18.237 21"/></svg>',
  });
  const CHAT_OS_SVG_TAGS = new Set([
    "circle",
    "ellipse",
    "g",
    "line",
    "path",
    "polygon",
    "polyline",
    "rect",
  ]);
  const CHAT_OS_SVG_ATTRIBUTES = new Set([
    "clip-rule",
    "cx",
    "cy",
    "d",
    "fill",
    "fill-opacity",
    "fill-rule",
    "height",
    "opacity",
    "points",
    "r",
    "rx",
    "ry",
    "stroke",
    "stroke-dasharray",
    "stroke-dashoffset",
    "stroke-linecap",
    "stroke-linejoin",
    "stroke-miterlimit",
    "stroke-opacity",
    "stroke-width",
    "transform",
    "width",
    "x",
    "x1",
    "x2",
    "y",
    "y1",
    "y2",
  ]);
  const CHAT_OS_SVG_ROOT_ATTRIBUTES = new Set([
    "clip-rule",
    "fill",
    "fill-opacity",
    "fill-rule",
    "opacity",
    "stroke",
    "stroke-dasharray",
    "stroke-dashoffset",
    "stroke-linecap",
    "stroke-linejoin",
    "stroke-miterlimit",
    "stroke-opacity",
    "stroke-width",
  ]);
  const chatShowOsIconInput = document.querySelector(
    '[data-feature="chatShowOsIcon"]',
  );
  const chatOsPositionItem = document.querySelector(
    "[data-chat-os-position-item]",
  );
  const chatOsPositionButtons = Array.from(
    document.querySelectorAll("[data-chat-os-position-value]"),
  );
  const chatOsCustomItem = document.querySelector("[data-chat-os-custom-item]");
  const chatOsCustomInputs = new Map(
    CHAT_OS_TYPES.map((type) => [
      type,
      document.querySelector(`[data-chat-os-custom-input="${type}"]`),
    ]),
  );
  const chatOsCustomPreviews = new Map(
    CHAT_OS_TYPES.map((type) => [
      type,
      document.querySelector(`[data-chat-os-custom-preview="${type}"]`),
    ]),
  );
  const chatOsCustomMessages = new Map(
    CHAT_OS_TYPES.map((type) => [
      type,
      document.querySelector(`[data-chat-os-custom-message="${type}"]`),
    ]),
  );
  const chatOsCustomResets = new Map(
    CHAT_OS_TYPES.map((type) => [
      type,
      document.querySelector(`[data-chat-os-custom-reset="${type}"]`),
    ]),
  );
  const chatOsImageButtons = new Map(
    CHAT_OS_TYPES.map((type) => [
      type,
      document.querySelector(`[data-chat-os-image-button="${type}"]`),
    ]),
  );
  const chatOsImageInputs = new Map(
    CHAT_OS_TYPES.map((type) => [
      type,
      document.querySelector(`[data-chat-os-image-input="${type}"]`),
    ]),
  );
  const chatOsSaveTimers = new Map();
  const chatOsImageJobs = new Map();
  let chatOsCustomIcons = {};
  let chatOsIconPosition = "after";

  function normalizeChatOsIconPosition(value) {
    return value === "before" ? "before" : "after";
  }

  const CHAT_TNICK_POSITION_KEY = "cheeseChatTnickPosition";
  const chatTnickSlots = document.querySelector("[data-tnick-position]");
  const chatTnickButtons = Array.from(
    document.querySelectorAll("[data-tnick-position-value]"),
  );
  let chatTnickPosition = "message";
  function normalizeChatTnickPosition(value) {
    return ["device", "time", "badge", "nickname", "message"].includes(value)
      ? value
      : "message";
  }
  // 고르는 줄의 기기·시간 순서는 실제 채팅과 같게 '기기 아이콘 위치' 설정을 따른다.
  function reflectChatTnickPosition() {
    chatTnickButtons.forEach((button) => {
      const active = button.dataset.tnickPositionValue === chatTnickPosition;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-checked", String(active));
    });
    const device = chatTnickSlots?.querySelector('[data-tnick-slot="device"]');
    const time = chatTnickSlots?.querySelector('[data-tnick-slot="time"]');
    if (!device || !time) return;
    const [first, second] = chatOsIconPosition === "before" ? [device, time] : [time, device];
    if (first.nextElementSibling !== second) chatTnickSlots.insertBefore(first, second);
  }

  function sanitizeChatOsSvg(value) {
    const source = String(value || "").trim();
    if (!source || source.length > 12000) return null;
    try {
      const doc = new DOMParser().parseFromString(source, "image/svg+xml");
      const root = doc.documentElement;
      if (root?.localName !== "svg" || root.querySelector("parsererror")) {
        return null;
      }
      const viewBoxValues = String(root.getAttribute("viewBox") || "0 0 24 24")
        .trim()
        .split(/[\s,]+/)
        .map(Number);
      if (
        viewBoxValues.length !== 4 ||
        viewBoxValues.some((number) => !Number.isFinite(number)) ||
        viewBoxValues[2] <= 0 ||
        viewBoxValues[3] <= 0 ||
        viewBoxValues[2] > 10000 ||
        viewBoxValues[3] > 10000
      ) {
        return null;
      }
      const unsafeValue = (raw) =>
        /(?:javascript:|data:|url\s*\(|<|>)/i.test(raw);
      const clean = (node) => {
        for (const child of [...node.childNodes]) {
          if (child.nodeType !== Node.ELEMENT_NODE) {
            child.remove();
            continue;
          }
          const tag = child.localName?.toLowerCase();
          if (!CHAT_OS_SVG_TAGS.has(tag)) {
            child.remove();
            continue;
          }
          for (const attribute of [...child.attributes]) {
            const name = attribute.name.toLowerCase();
            if (
              !CHAT_OS_SVG_ATTRIBUTES.has(name) ||
              unsafeValue(attribute.value)
            ) {
              child.removeAttribute(attribute.name);
            }
          }
          clean(child);
        }
      };
      clean(root);
      if (!root.children.length) return null;
      const serializer = new XMLSerializer();
      const content = [...root.children]
        .map((child) => serializer.serializeToString(child))
        .join("");
      const viewBox = viewBoxValues.join(" ");
      const attributes = [...root.attributes]
        .filter((attribute) => {
          const name = attribute.name.toLowerCase();
          return (
            name !== "viewbox" &&
            CHAT_OS_SVG_ROOT_ATTRIBUTES.has(name) &&
            !unsafeValue(attribute.value)
          );
        })
        .map(
          (attribute) =>
            `${attribute.name.toLowerCase()}="${attribute.value
              .replaceAll("&", "&amp;")
              .replaceAll('"', "&quot;")}"`,
        )
        .join(" ");
      return `<svg viewBox="${viewBox}"${attributes ? ` ${attributes}` : ""} aria-hidden="true">${content}</svg>`;
    } catch {
      return null;
    }
  }

  function normalizeChatOsCustomIcons(value) {
    const source = value && typeof value === "object" ? value : {};
    const output = {};
    CHAT_OS_TYPES.forEach((type) => {
      const raw = source[type];
      // 1.40.0까지 저장한 문자열 SVG도 그대로 불러와 새 구조로 마이그레이션한다.
      const icon = typeof raw === "string" ? { type: "svg", data: raw } : raw;
      if (!icon || typeof icon !== "object") return;
      if (icon.type === "image") {
        const data = sanitizeChatOsImageData(icon.data);
        if (data) output[type] = { type: "image", data };
        return;
      }
      const sanitized = sanitizeChatOsSvg(icon.data);
      if (sanitized) output[type] = { type: "svg", data: sanitized };
    });
    return output;
  }

  function sanitizeChatOsImageData(value) {
    const source = String(value || "").trim();
    const match = source.match(
      /^data:image\/webp;base64,([a-z0-9+/]+={0,2})$/i,
    );
    if (!match) return null;
    const encoded = match[1];
    const padding = encoded.endsWith("==") ? 2 : encoded.endsWith("=") ? 1 : 0;
    const bytes = Math.floor((encoded.length * 3) / 4) - padding;
    return bytes > 0 && bytes <= CHAT_OS_IMAGE_OUTPUT_MAX_BYTES ? source : null;
  }

  function canvasToBlob(canvas, type, quality) {
    return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.addEventListener("load", () =>
        resolve(String(reader.result || "")),
      );
      reader.addEventListener("error", () => reject(reader.error));
      reader.readAsDataURL(blob);
    });
  }

  async function decodeChatOsImage(file) {
    if (typeof createImageBitmap === "function") {
      try {
        const bitmap = await createImageBitmap(file);
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          close: () => bitmap.close(),
        };
      } catch {}
    }
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.decoding = "async";
      image.src = url;
      await image.decode();
      return {
        source: image,
        width: image.naturalWidth,
        height: image.naturalHeight,
        close: () => URL.revokeObjectURL(url),
      };
    } catch (error) {
      URL.revokeObjectURL(url);
      throw error;
    }
  }

  async function encodeChatOsImage(file) {
    if (
      !file ||
      !["image/png", "image/jpeg", "image/webp"].includes(file.type)
    ) {
      throw new Error("PNG, JPG 또는 WebP 이미지만 선택할 수 있습니다.");
    }
    if (file.size <= 0 || file.size > CHAT_OS_IMAGE_SOURCE_MAX_BYTES) {
      throw new Error("이미지는 2MB 이하만 선택할 수 있습니다.");
    }
    const decoded = await decodeChatOsImage(file);
    try {
      if (!decoded.width || !decoded.height) {
        throw new Error("이미지 크기를 확인할 수 없습니다.");
      }
      const canvas = document.createElement("canvas");
      canvas.width = CHAT_OS_IMAGE_SIZE;
      canvas.height = CHAT_OS_IMAGE_SIZE;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("이미지를 변환할 수 없습니다.");
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";
      const scale = Math.min(
        CHAT_OS_IMAGE_SIZE / decoded.width,
        CHAT_OS_IMAGE_SIZE / decoded.height,
      );
      const width = Math.max(1, Math.round(decoded.width * scale));
      const height = Math.max(1, Math.round(decoded.height * scale));
      context.drawImage(
        decoded.source,
        Math.round((CHAT_OS_IMAGE_SIZE - width) / 2),
        Math.round((CHAT_OS_IMAGE_SIZE - height) / 2),
        width,
        height,
      );
      let blob = null;
      for (const quality of [0.92, 0.8, 0.65, 0.5]) {
        blob = await canvasToBlob(canvas, "image/webp", quality);
        if (blob && blob.size <= CHAT_OS_IMAGE_OUTPUT_MAX_BYTES) break;
      }
      if (!blob || blob.type !== "image/webp") {
        throw new Error("이 브라우저에서는 WebP 변환을 지원하지 않습니다.");
      }
      if (blob.size > CHAT_OS_IMAGE_OUTPUT_MAX_BYTES) {
        throw new Error("변환된 이미지가 50KB를 초과합니다.");
      }
      const data = sanitizeChatOsImageData(await blobToDataUrl(blob));
      if (!data) throw new Error("변환된 이미지 형식이 올바르지 않습니다.");
      return data;
    } finally {
      decoded.close();
    }
  }

  function reflectChatOsPosition() {
    chatOsPositionButtons.forEach((button) => {
      const active = button.dataset.chatOsPositionValue === chatOsIconPosition;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-checked", String(active));
    });
    reflectChatTnickPosition();
  }

  function renderChatOsPreview(type) {
    const preview = chatOsCustomPreviews.get(type);
    if (!preview) return;
    const custom = chatOsCustomIcons[type] || null;
    if (custom?.type === "image") {
      const image = document.createElement("img");
      image.src = custom.data;
      image.alt = "";
      image.draggable = false;
      preview.replaceChildren(image);
      return;
    }
    preview.innerHTML = custom?.data || CHAT_OS_DEFAULT_SVG[type];
  }

  function reflectChatOsCustomRow(type, { syncInput = true } = {}) {
    const input = chatOsCustomInputs.get(type);
    const message = chatOsCustomMessages.get(type);
    const reset = chatOsCustomResets.get(type);
    const custom = chatOsCustomIcons[type] || null;
    if (syncInput && input) {
      input.value = custom?.type === "svg" ? custom.data : "";
    }
    renderChatOsPreview(type);
    if (message) {
      message.textContent = custom
        ? custom.type === "image"
          ? "사용자 이미지 적용 중 (64px WebP)"
          : "사용자 SVG 적용 중"
        : "기본 아이콘 사용 중";
      message.classList.remove("is-error");
    }
    if (reset) reset.disabled = !custom || !chatShowOsIconInput?.checked;
  }

  function reflectChatOsAvailability() {
    const disabled =
      !chatShowOsIconInput?.checked || chatShowOsIconInput?.disabled === true;
    chatOsPositionButtons.forEach((button) => {
      button.disabled = disabled;
    });
    chatOsCustomInputs.forEach((input) => {
      if (input) input.disabled = disabled;
    });
    chatOsImageButtons.forEach((button) => {
      if (button) button.disabled = disabled;
    });
    chatOsImageInputs.forEach((input) => {
      if (input) input.disabled = disabled;
    });
    chatOsCustomResets.forEach((reset, type) => {
      if (reset) reset.disabled = disabled || !chatOsCustomIcons[type];
    });
    chatOsPositionItem?.classList.toggle("is-locked", disabled);
    chatOsCustomItem?.classList.toggle("is-locked", disabled);
  }

  function saveChatOsCustomIcons() {
    cachedStorageSet({ [CHAT_OS_ICONS_KEY]: chatOsCustomIcons });
  }

  function commitChatOsCustomInput(type, canonicalize = false) {
    const input = chatOsCustomInputs.get(type);
    const message = chatOsCustomMessages.get(type);
    if (!input) return;
    const raw = input.value.trim();
    if (!raw) {
      delete chatOsCustomIcons[type];
      saveChatOsCustomIcons();
      reflectChatOsCustomRow(type);
      reflectChatOsAvailability();
      return;
    }
    const sanitized = sanitizeChatOsSvg(raw);
    if (!sanitized) {
      if (message) {
        message.textContent = "안전한 SVG 도형 코드를 확인해 주세요.";
        message.classList.add("is-error");
      }
      renderChatOsPreview(type);
      return;
    }
    chatOsCustomIcons[type] = { type: "svg", data: sanitized };
    saveChatOsCustomIcons();
    if (canonicalize) input.value = sanitized;
    reflectChatOsCustomRow(type, { syncInput: canonicalize });
    reflectChatOsAvailability();
  }

  (async () => {
    try {
      const data = await cachedStorageGet([
        CHAT_OS_ICONS_KEY,
        CHAT_OS_ICON_POSITION_KEY,
        CHAT_TNICK_POSITION_KEY,
      ]);
      chatTnickPosition = normalizeChatTnickPosition(data?.[CHAT_TNICK_POSITION_KEY]);
      chatOsCustomIcons = normalizeChatOsCustomIcons(data?.[CHAT_OS_ICONS_KEY]);
      chatOsIconPosition = normalizeChatOsIconPosition(
        data?.[CHAT_OS_ICON_POSITION_KEY],
      );
    } catch {
      chatOsCustomIcons = {};
      chatOsIconPosition = "after";
    }
    CHAT_OS_TYPES.forEach((type) => reflectChatOsCustomRow(type));
    reflectChatOsPosition();
    reflectChatOsAvailability();
  })();

  chatTnickButtons.forEach((button) => {
    button.addEventListener("click", () => {
      chatTnickPosition = normalizeChatTnickPosition(button.dataset.tnickPositionValue);
      reflectChatTnickPosition();
      cachedStorageSet({ [CHAT_TNICK_POSITION_KEY]: chatTnickPosition });
    });
  });
  chatOsPositionButtons.forEach((button) => {
    button.addEventListener("click", () => {
      chatOsIconPosition = normalizeChatOsIconPosition(
        button.dataset.chatOsPositionValue,
      );
      reflectChatOsPosition();
      cachedStorageSet({
        [CHAT_OS_ICON_POSITION_KEY]: chatOsIconPosition,
      });
    });
  });
  chatOsCustomInputs.forEach((input, type) => {
    input?.addEventListener("input", () => {
      clearTimeout(chatOsSaveTimers.get(type));
      chatOsSaveTimers.set(
        type,
        window.setTimeout(() => {
          chatOsSaveTimers.delete(type);
          commitChatOsCustomInput(type);
        }, 180),
      );
    });
    input?.addEventListener("change", () => {
      clearTimeout(chatOsSaveTimers.get(type));
      chatOsSaveTimers.delete(type);
      commitChatOsCustomInput(type, true);
    });
  });
  chatOsImageButtons.forEach((button, type) => {
    button?.addEventListener("click", () =>
      chatOsImageInputs.get(type)?.click(),
    );
  });
  chatOsImageInputs.forEach((input, type) => {
    input?.addEventListener("change", async () => {
      const file = input.files?.[0];
      input.value = "";
      if (!file) return;
      clearTimeout(chatOsSaveTimers.get(type));
      chatOsSaveTimers.delete(type);
      const job = Symbol(type);
      chatOsImageJobs.set(type, job);
      const message = chatOsCustomMessages.get(type);
      if (message) {
        message.textContent = "이미지를 변환하고 있습니다...";
        message.classList.remove("is-error");
      }
      try {
        const data = await encodeChatOsImage(file);
        if (chatOsImageJobs.get(type) !== job) return;
        chatOsCustomIcons[type] = { type: "image", data };
        saveChatOsCustomIcons();
        reflectChatOsCustomRow(type);
        reflectChatOsAvailability();
      } catch (error) {
        if (chatOsImageJobs.get(type) !== job) return;
        if (message) {
          message.textContent =
            error?.message || "이미지를 불러오지 못했습니다.";
          message.classList.add("is-error");
        }
      } finally {
        if (chatOsImageJobs.get(type) === job) chatOsImageJobs.delete(type);
      }
    });
  });
  chatOsCustomResets.forEach((reset, type) => {
    reset?.addEventListener("click", () => {
      clearTimeout(chatOsSaveTimers.get(type));
      chatOsSaveTimers.delete(type);
      delete chatOsCustomIcons[type];
      saveChatOsCustomIcons();
      reflectChatOsCustomRow(type);
      reflectChatOsAvailability();
    });
  });
  chatShowOsIconInput?.addEventListener("change", reflectChatOsAvailability);

  // ── 채팅 폰트 크기: 커스텀 팝오버 드롭다운(0.8~2, 기본 1) ──────────────────
  const CHAT_FONT_SCALE_KEY = "cheeseChatFontScale";
  // 입력은 퍼센트(80~200), 저장값은 배율(0.8~2.0).
  const chatFontScaleInput = document.querySelector("[data-chat-font-scale]");
  function clampChatFontPct(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return 100;
    return Math.min(200, Math.max(80, Math.round(n / 5) * 5));
  }
  if (chatFontScaleInput) {
    (async () => {
      try {
        const d = await cachedStorageGet(CHAT_FONT_SCALE_KEY);
        const scale = Number(d?.[CHAT_FONT_SCALE_KEY]);
        const pct = Number.isFinite(scale) && scale > 0 ? scale * 100 : 100;
        chatFontScaleInput.value = String(clampChatFontPct(pct));
      } catch {
        chatFontScaleInput.value = "100";
      }
    })();
    const saveChatFontScale = () => {
      const pct = clampChatFontPct(chatFontScaleInput.value);
      chatFontScaleInput.value = String(pct);
      try {
        cachedStorageSet({ [CHAT_FONT_SCALE_KEY]: pct / 100 });
      } catch {}
    };
    chatFontScaleInput.addEventListener("change", saveChatFontScale);
    chatFontScaleInput.addEventListener("blur", saveChatFontScale);
  }

  // ── 채팅 하이라이트(값 검사는 src/chatHighlight.js 와 같은 함수) ──────────────
  const CHAT_HIGHLIGHT_KEY = "cheeseChatHighlight";
  const CHAT_HL_SWITCHES = [
    ["enabled", "[data-chat-hl-enabled]"],
    ["box", "[data-chat-hl-box]"],
    ["boxBackground", "[data-chat-hl-box-bg]"],
    ["boxBorder", "[data-chat-hl-box-border]"],
    ["bar", "[data-chat-hl-bar]"],
    ["dot", "[data-chat-hl-dot]"],
    ["dotBlink", "[data-chat-hl-dot-blink]"],
    ["bots", "[data-chat-hl-bots]"],
    ["menu", "[data-chat-hl-menu]"],
  ].map(([key, selector]) => [key, document.querySelector(selector)]);
  const chatHlRoleButtons = [...document.querySelectorAll("[data-chat-hl-role]")];
  let chatHighlightValue = CheeseChatHighlight.normalizeConfig(null);
  function reflectChatHighlight() {
    for (const [key, input] of CHAT_HL_SWITCHES) {
      if (input) input.checked = chatHighlightValue[key];
    }
    for (const button of chatHlRoleButtons) {
      const on = chatHighlightValue.roles[button.dataset.chatHlRole] === true;
      button.classList.toggle("is-active", on);
      button.setAttribute("aria-pressed", String(on));
    }
    settingsDisclosures?.refresh?.(); // 하위 옵션 잠금
  }
  function saveChatHighlight(patch) {
    chatHighlightValue = CheeseChatHighlight.normalizeConfig({ ...chatHighlightValue, ...patch });
    reflectChatHighlight();
    try {
      cachedStorageSet({ [CHAT_HIGHLIGHT_KEY]: chatHighlightValue });
    } catch {}
  }
  for (const [key, input] of CHAT_HL_SWITCHES) {
    input?.addEventListener("change", () => saveChatHighlight({ [key]: input.checked }));
  }
  for (const button of chatHlRoleButtons) {
    button.addEventListener("click", () => {
      const role = button.dataset.chatHlRole;
      saveChatHighlight({ roles: { ...chatHighlightValue.roles, [role]: !chatHighlightValue.roles[role] } });
    });
  }
  reflectChatHighlight();
  (async () => {
    try {
      const d = await cachedStorageGet(CHAT_HIGHLIGHT_KEY);
      chatHighlightValue = CheeseChatHighlight.normalizeConfig(d?.[CHAT_HIGHLIGHT_KEY]);
    } catch {}
    reflectChatHighlight();
  })();

  // ── 후원·구독 등 특수 메시지도 폰트 크기 조절(기본 OFF) ─────────────────────
  const CHAT_FONT_SCALE_SPECIAL_KEY = "cheeseChatFontScaleSpecial";
  const chatFontScaleSpecialInput = document.querySelector(
    "[data-chat-font-scale-special]",
  );
  if (chatFontScaleSpecialInput) {
    (async () => {
      let on = false;
      try {
        const d = await cachedStorageGet(CHAT_FONT_SCALE_SPECIAL_KEY);
        on = d?.[CHAT_FONT_SCALE_SPECIAL_KEY] === true;
      } catch {}
      chatFontScaleSpecialInput.checked = on;
    })();
    chatFontScaleSpecialInput.addEventListener("change", () => {
      try {
        cachedStorageSet({
          [CHAT_FONT_SCALE_SPECIAL_KEY]: chatFontScaleSpecialInput.checked,
        });
      } catch {}
    });
  }

  // ── 채팅 버튼 줄바꿈(너비 조절 시 도구/후원 줄 wrap, 기본 ON) ───────────────
  const CHAT_BUTTON_WRAP_KEY = "cheeseChatButtonWrap";
  const chatButtonWrapInput = document.querySelector("[data-chat-button-wrap]");
  if (chatButtonWrapInput) {
    (async () => {
      let on = true; // 기본 ON
      try {
        const d = await cachedStorageGet(CHAT_BUTTON_WRAP_KEY);
        on = d?.[CHAT_BUTTON_WRAP_KEY] !== false; // 미설정/true=사용
      } catch {}
      chatButtonWrapInput.checked = on;
    })();
    chatButtonWrapInput.addEventListener("change", () => {
      try {
        cachedStorageSet({
          [CHAT_BUTTON_WRAP_KEY]: chatButtonWrapInput.checked,
        });
      } catch {}
    });
  }

  // ── 채팅 기능: 배지 모아 챗이 제어 중이면 해당 토글/셀렉트를 비활성화 ─────────
  // content.js가 페이지에서 moa 제어 상태를 cheeseChatMoaActive(배열)로 기록한다.
  const CHAT_MOA_ACTIVE_KEY = "cheeseChatMoaActive";
  function applyChatMoaLock(activeKeys) {
    const locked = new Set(Array.isArray(activeKeys) ? activeKeys : []);
    inputs.forEach((input) => {
      const key = input.dataset.feature;
      if (!key || !key.startsWith("chat")) return;
      const item = input.closest(".settings-item");
      if (locked.has(key)) {
        input.disabled = true;
        item?.classList.add("is-locked");
        item?.setAttribute("title", "배지 모아 챗이 이 기능을 제어 중입니다");
      } else {
        input.disabled = false;
        item?.classList.remove("is-locked");
        item?.removeAttribute("title");
      }
    });
    chatTimeMoaLocked = locked.has("chatShowTime");
    reflectChatTimeFormatAvailability();
    if (chatTimeFormatItem) {
      if (chatTimeMoaLocked) {
        chatTimeFormatItem.setAttribute(
          "title",
          "배지 모아 챗이 이 기능을 제어 중입니다",
        );
      } else {
        chatTimeFormatItem.removeAttribute("title");
      }
    }
    if (chatTimeColorItem) {
      if (chatTimeMoaLocked) {
        chatTimeColorItem.setAttribute(
          "title",
          "배지 모아 챗이 이 기능을 제어 중입니다",
        );
      } else {
        chatTimeColorItem.removeAttribute("title");
      }
    }
    reflectChatOsAvailability();
    // 폰트 크기 입력도 moa가 폰트 스케일을 제어 중이면 잠근다.
    if (chatFontScaleInput) {
      const item = chatFontScaleInput.closest(".settings-item");
      if (locked.has("chatFontScale")) {
        chatFontScaleInput.disabled = true;
        item?.classList.add("is-locked");
        item?.setAttribute("title", "배지 모아 챗이 이 기능을 제어 중입니다");
      } else {
        chatFontScaleInput.disabled = false;
        item?.classList.remove("is-locked");
        item?.removeAttribute("title");
      }
    }
  }
  (async () => {
    try {
      const d = await cachedStorageGet(CHAT_MOA_ACTIVE_KEY);
      applyChatMoaLock(d?.[CHAT_MOA_ACTIVE_KEY]);
    } catch {}
  })();
  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes[CHAT_MOA_ACTIVE_KEY]) {
      applyChatMoaLock(changes[CHAT_MOA_ACTIVE_KEY].newValue);
    }
  });

  // ── 헤더 바로가기(사이드바 숨김 시 헤더 미니 네비 표시 항목) ───────────────
  // data-feature와 의미가 반대: 체크=표시. 미설정 시 기본 표시 항목은 아래 집합.
  const HEADER_NAV_KEY = "cheeseHeaderNav";
  const HEADER_NAV_DEFAULT_SHOWN = new Set([
    "hdrLives",
    "hdrClips",
    "hdrCategory",
    "hdrFollowing",
  ]);
  const headerNavInputs = Array.from(
    document.querySelectorAll("[data-header-nav]"),
  );

  async function loadHeaderNav() {
    let saved = {};
    try {
      const data = await cachedStorageGet(HEADER_NAV_KEY);
      const value = data?.[HEADER_NAV_KEY];
      if (value && typeof value === "object") saved = value;
    } catch {}
    headerNavInputs.forEach((input) => {
      const key = input.dataset.headerNav;
      const v = saved[key];
      input.checked =
        typeof v === "boolean" ? v : HEADER_NAV_DEFAULT_SHOWN.has(key);
    });
  }

  function saveHeaderNav() {
    const cfg = {};
    headerNavInputs.forEach((input) => {
      cfg[input.dataset.headerNav] = input.checked;
    });
    try {
      cachedStorageSet({ [HEADER_NAV_KEY]: cfg });
    } catch {}
  }

  // ── 헤더 바로가기 3개 제한(스튜디오 버튼을 숨기지 않을 때) ──────────────────
  // 스튜디오 버튼이 보이면 헤더 우측 공간이 좁아 바로가기를 3개까지만 허용한다.
  // 3개가 켜지면 나머지(체크 안 된 것)를 비활성화하고 안내를 표시한다. 이미 3개
  // 초과가 저장돼 있어도 그 값은 건드리지 않고, 추가로 더 켜는 것만 막는다.
  const HEADER_NAV_MAX_WITH_STUDIO = 3;
  const headerStudioInput = document.querySelector(
    '[data-feature="headerStudio"]',
  );
  const headerNavList = headerNavInputs[0]?.closest(".settings-list") || null;
  const headerNavGroupDesc =
    headerNavList?.parentElement?.querySelector(".settings-group-desc") || null;

  // 스튜디오 버튼이 '보이는' 상태인지(체크=숨김이므로 !checked=보임). data-feature
  // 체크박스는 loadHeaderNav 시점엔 아직 로드 전일 수 있어 storage에서 직접 읽는다.
  function isStudioVisible() {
    return !(headerStudioInput && headerStudioInput.checked);
  }

  function showHeaderNavLimitNotice(show) {
    let el = document.getElementById("headerNavLimitNotice");
    if (!show) {
      el?.remove();
      return;
    }
    if (!el) {
      el = document.createElement("p");
      el.id = "headerNavLimitNotice";
      el.className = "settings-notice";
      if (headerNavGroupDesc) {
        headerNavGroupDesc.insertAdjacentElement("beforebegin", el);
      } else {
        headerNavList?.insertAdjacentElement("afterend", el);
      }
    }
    el.textContent =
      "‘스튜디오 버튼 숨김’이 꺼져 있어 헤더 공간이 좁습니다. 바로가기는 최대 3개까지만 선택할 수 있어요(스튜디오 버튼을 숨기면 제한이 풀립니다).";
  }

  function refreshHeaderNavLimit() {
    const limited = isStudioVisible();
    const checkedCount = headerNavInputs.filter((i) => i.checked).length;
    const atMax = checkedCount >= HEADER_NAV_MAX_WITH_STUDIO;
    headerNavInputs.forEach((input) => {
      // 스튜디오 보임 + 이미 3개 이상 체크 시, 체크 안 된 항목만 비활성화(끄기는 허용).
      const disable = limited && atMax && !input.checked;
      input.disabled = disable;
      input.closest(".settings-item")?.classList.toggle("is-locked", disable);
    });
    // 안내는 '제한 활성(스튜디오 보임)'일 때만 표시.
    showHeaderNavLimitNotice(limited);
  }

  headerNavInputs.forEach((input) =>
    input.addEventListener("change", () => {
      saveHeaderNav();
      refreshHeaderNavLimit();
    }),
  );
  // 스튜디오 버튼 숨김 토글을 바꾸면 제한 상태도 즉시 갱신.
  headerStudioInput?.addEventListener("change", refreshHeaderNavLimit);
  // 초기: 저장값 로드 후 제한 상태를 확정한다(체크박스 상태가 채워진 뒤).
  (async () => {
    await loadHeaderNav();
    // headerStudio 체크박스 초기 상태를 storage에서 직접 읽어 확정.
    try {
      const d = await cachedStorageGet(FEATURE_HIDDEN_KEY);
      if (headerStudioInput) {
        headerStudioInput.checked =
          d?.[FEATURE_HIDDEN_KEY]?.headerStudio === true;
      }
    } catch {}
    refreshHeaderNavLimit();
  })();

  // ── 전제 조건이 꺼지면 딸린 설정을 잠근다 ─────────────────────────────────
  // ⚠ settingsUi 의 FAMILIES 는 '같은 목록 안의 하위 항목'을 다룬다. 여기서는
  //   다른 그룹·다른 섹션 전체를 잠가야 해서(예: 주제 탭 숨김 → 헤더 팔로우
  //   그룹) 별도로 처리한다. FAMILIES 에 넣으면 남의 섹션 항목에 '└' 들여쓰기
  //   까지 붙어 버린다.
  // ⚠ 이미 다른 이유로 disabled 인 컨트롤을 건드리면 안 된다. 우리가 끈 것만
  //   표시해 두고 그것만 되돌린다(settingsUi 의 cheeseLockOwned 와 같은 방식).
  const PREREQ_LOCK_OWNED = "cheesePrereqLockOwned";
  function setPrereqLocked(elements, locked) {
    for (const el of elements) {
      if (!el) continue;
      el.classList.toggle("is-locked", locked);
      for (const control of el.querySelectorAll(
        "input, select, button, textarea",
      )) {
        if (locked) {
          if (!control.disabled) {
            control.disabled = true;
            control.dataset[PREREQ_LOCK_OWNED] = "1";
          }
        } else if (control.dataset[PREREQ_LOCK_OWNED]) {
          control.disabled = false;
          delete control.dataset[PREREQ_LOCK_OWNED];
        }
      }
    }
  }

  // 잠글 대상을 '그 컨트롤이 속한 행 또는 그룹'으로 모은다.
  function prereqTargets(selectors, { groups = [] } = {}) {
    const rows = [];
    for (const selector of selectors) {
      for (const el of document.querySelectorAll(selector)) {
        const row = el.closest(".settings-item") || el;
        if (!rows.includes(row)) rows.push(row);
      }
    }
    for (const selector of groups) {
      for (const el of document.querySelectorAll(selector)) {
        if (!rows.includes(el)) rows.push(el);
      }
    }
    return rows;
  }

  function bindPrereqLock(sourceSelector, targets, { invert = false } = {}) {
    const source = document.querySelector(sourceSelector);
    if (!source || !targets.length) return () => {};
    const sync = () => {
      // source 는 '숨김' 토글이라 켜짐 = 조건 충족인 경우가 있다(invert=false).
      setPrereqLocked(targets, invert ? source.checked : !source.checked);
    };
    source.addEventListener("change", sync);
    return sync;
  }

  // (1) 주제 탭을 숨기지 않으면 헤더 팔로우가 아예 뜨지 않는다.
  //     content.js ensureHeaderFollowNav: sidebar && headerTopicTabs && !sbFollow
  //     ⚠ 헤더 바로가기는 주제 탭과 무관하다(사이드바 숨김 조건만 본다).
  const syncHeaderFollowLock = bindPrereqLock(
    '[data-feature="headerTopicTabs"]',
    prereqTargets([], { groups: ['[aria-label="헤더 팔로우"]'] }),
  );

  // (2) 사이드바를 통째로 숨기면 사이드바 안의 설정은 손댈 곳이 없다.
  //     '팔로잉 새 탭으로 열기'는 사이드바가 아니라 방송 시청 중 동작이라 제외.
  //     자동 갱신도 잠근다 — clickFollowRefresh 가 featureFlags.sidebar 에서
  //     즉시 빠져나오므로 실제로도 동작하지 않는다.
  const syncSidebarLock = bindPrereqLock(
    '[data-feature="sidebar"]',
    prereqTargets([], {
      groups: [
        '[aria-label="사이드바 항목"]',
        '[aria-label="팔로우 채널 갱신"]',
      ],
    }),
    { invert: true },
  );

  // (3) 전용 팔로잉 목록을 끄면 그 아래 설정 전부가 의미를 잃는다.
  //     자동 갱신 주기도 startCustomFollowRefreshTimer 가 sbFollowCustom 을
  //     보고 타이머를 걸지 않는다.
  const customFollowMaster = document.querySelector(
    '[data-feature="sbFollowCustom"]',
  );
  const customFollowSection = customFollowMaster?.closest(".settings-group");
  const syncCustomFollowLock = (() => {
    if (!customFollowMaster || !customFollowSection) return () => {};
    const masterRow = customFollowMaster.closest(".settings-item");
    const targets = [
      ...customFollowSection.querySelectorAll(".settings-item"),
    ].filter((row) => row !== masterRow);
    // ⚠ '자동 갱신 주기'의 세그먼트·커스텀 입력은 li 가 아니라 섹션 바로 아래의
    //   div 다. .settings-item 만 모으면 통째로 빠진다(실제로 빠뜨렸었다).
    for (const el of customFollowSection.children) {
      if (el === masterRow || el.tagName === "H2" || el.tagName === "P")
        continue;
      if (el.contains(customFollowMaster)) continue;
      if (el.querySelector("input, select, button, textarea")) targets.push(el);
    }
    // 전용 팔로잉 탭의 다른 섹션들도 함께 잠근다.
    for (const group of document.querySelectorAll(
      '[data-panel="customfollow"]',
    )) {
      if (group !== customFollowSection) targets.push(group);
    }
    const sync = () => setPrereqLocked(targets, !customFollowMaster.checked);
    customFollowMaster.addEventListener("change", sync);
    return sync;
  })();

  // 저장값이 채워진 뒤에 한 번 맞춘다(체크박스 초기 상태가 반영된 다음).
  function syncPrereqLocks() {
    syncHeaderFollowLock();
    syncSidebarLock();
    syncCustomFollowLock();
  }

  // ── 오디오 믹서 자동 활성화(전역) ─────────────────────────────────────────
  // 저장 형식은 기존 두 boolean을 유지해 이전 설정 파일과 런타임을 그대로 지원한다.
  const MIXER_ALWAYS_ON_KEY = "cheeseMixerAlwaysOn";
  const MIXER_DEFAULT_ON_KEY = "cheeseMixerDefaultOn";

  function setupAutoEnableMode({
    groupSelector,
    excludeItemSelector,
    alwaysOnKey,
    defaultOnKey,
  }) {
    const group = document.querySelector(groupSelector);
    if (!group) return;
    const buttons = [...group.querySelectorAll("[data-auto-enable-value]")];
    const excludeItem = excludeItemSelector
      ? document.querySelector(excludeItemSelector)
      : null;
    const validModes = new Set(["off", "default", "always"]);
    let userSelected = false;

    function reflect(mode) {
      for (const button of buttons) {
        const active = button.dataset.autoEnableValue === mode;
        button.classList.toggle("is-active", active);
        button.setAttribute("aria-checked", String(active));
      }
      if (excludeItem) {
        excludeItem.dataset.autoEnableMode = mode;
        excludeItem.hidden =
          mode !== "always" || excludeItem.dataset.hasExclusions !== "true";
      }
      settingsDisclosures?.refresh?.();
    }

    group.addEventListener("click", (event) => {
      const button = event.target.closest?.("[data-auto-enable-value]");
      if (!button || !group.contains(button)) return;
      const mode = button.dataset.autoEnableValue;
      if (!validModes.has(mode)) return;
      userSelected = true;
      reflect(mode);
      try {
        cachedStorageSet({
          [alwaysOnKey]: mode === "always",
          [defaultOnKey]: mode === "default",
        });
      } catch {}
    });

    void (async () => {
      let data = {};
      try {
        data = await cachedStorageGet([alwaysOnKey, defaultOnKey]);
      } catch {}
      const mode =
        data?.[alwaysOnKey] === true
          ? "always"
          : data?.[defaultOnKey] === true
            ? "default"
            : "off";
      if (!userSelected) reflect(mode);
    })();
  }

  setupAutoEnableMode({
    groupSelector: "[data-mixer-auto-enable]",
    excludeItemSelector: "[data-mixer-exclude-item]",
    alwaysOnKey: MIXER_ALWAYS_ON_KEY,
    defaultOnKey: MIXER_DEFAULT_ON_KEY,
  });

  // ── '항상 켜기' 제외 채널 목록(오디오 믹서 / 비디오 필터 공용) ────────────
  // 패널에서 직접 끈 채널은 per-channel 저장값에 userDisabled=true 로 남는다
  // (키: audioMixer:<채널해시> / videoFilter:<채널해시>). 그 채널들을 모아 보여
  // 주고, 여기서 해제하면 다시 '항상 켜기' 대상이 된다.
  function setupAlwaysOnExcludeList({ kind, prefix, label }) {
    const list = document.querySelector(`[data-${kind}-exclude-list]`);
    const item = document.querySelector(`[data-${kind}-exclude-item]`);
    if (!list) return;
    const HASH_RE = /^[0-9a-f]{32}$/i;
    const nameCache = new Map();

    async function fetchChannelName(hash) {
      if (nameCache.has(hash)) return nameCache.get(hash);
      let info = { name: "", imageUrl: "" };
      try {
        const res = await fetch(
          `https://api.chzzk.naver.com/service/v1/channels/${encodeURIComponent(hash)}`,
          { credentials: "include" },
        );
        if (res.ok) {
          const content = (await res.json())?.content;
          info = {
            name: String(content?.channelName || ""),
            imageUrl: String(content?.channelImageUrl || ""),
          };
        }
      } catch {}
      nameCache.set(hash, info);
      return info;
    }

    async function excludedChannels() {
      // 채팅 리캡처럼 큰 사용자 데이터까지 값으로 읽지 않도록, 지원되는 브라우저에서는
      // 먼저 키만 확인한 뒤 채널 설정만 가져온다. getKeys 미지원 환경만 전체 조회로 폴백한다.
      if (typeof chrome.storage.local.getKeys === "function") {
        const keys = (await chrome.storage.local.getKeys()).filter((key) => {
          if (!key.startsWith(prefix)) return false;
          return HASH_RE.test(key.slice(prefix.length));
        });
        if (!keys.length) return [];
        const stored = await chrome.storage.local.get(keys);
        return keys
          .filter((key) => stored?.[key]?.userDisabled === true)
          .map((key) => key.slice(prefix.length));
      }

      const all = await chrome.storage.local.get(null);
      return Object.entries(all)
        .filter(([key, value]) => {
          if (!key.startsWith(prefix)) return false;
          const hash = key.slice(prefix.length);
          return HASH_RE.test(hash) && value?.userDisabled === true;
        })
        .map(([key]) => key.slice(prefix.length));
    }

    async function unexclude(hash) {
      const key = `${prefix}${hash}`;
      try {
        const stored = (await chrome.storage.local.get(key))?.[key];
        if (!stored || typeof stored !== "object") return;
        await chrome.storage.local.set({
          [key]: { ...stored, userDisabled: false },
        });
      } catch {}
    }

    async function render() {
      let hashes = [];
      try {
        hashes = await excludedChannels();
      } catch {}
      // 제외 목록은 '항상 켜기' 모드에서 실제 항목이 있을 때만 표시한다.
      if (item) {
        item.dataset.hasExclusions = String(hashes.length > 0);
        item.hidden =
          item.dataset.autoEnableMode !== "always" || hashes.length === 0;
      }
      // 그 행이 유일한 자식이면 내용 없는 펼치기 버튼도 함께 감춰야 한다.
      settingsDisclosures?.refresh?.();
      list.textContent = "";
      if (!hashes.length) {
        const empty = document.createElement("p");
        empty.className = "settings-exclude-empty";
        empty.textContent = "제외된 채널이 없습니다.";
        list.append(empty);
        return;
      }
      // 이름은 뒤늦게 채운다(먼저 행을 그려 두고 조회되는 대로 교체).
      const rows = new Map();
      for (const hash of hashes) {
        const row = document.createElement("div");
        row.className = "settings-exclude-row";
        const img = document.createElement("img");
        img.alt = "";
        img.loading = "lazy";
        img.hidden = true;
        const name = document.createElement("span");
        name.className = "settings-exclude-name";
        name.textContent = `${hash.slice(0, 8)}…`;
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = "제외 해제";
        button.addEventListener("click", async () => {
          button.disabled = true;
          await unexclude(hash);
          await render();
        });
        row.append(img, name, button);
        list.append(row);
        rows.set(hash, { img, name });
      }
      // ⚠ 채널 수가 많으면 한 번에 다 요청하지 않는다(동시 6개 워커 풀).
      const CONCURRENCY = 6;
      let cursor = 0;
      const worker = async () => {
        while (cursor < hashes.length) {
          const hash = hashes[cursor++];
          const info = await fetchChannelName(hash);
          const row = rows.get(hash);
          if (!row) continue;
          if (info.name) row.name.textContent = info.name;
          if (info.imageUrl) {
            row.img.src = info.imageUrl;
            row.img.hidden = false;
          }
        }
      };
      await Promise.all(
        Array.from({ length: Math.min(CONCURRENCY, hashes.length) }, worker),
      );
    }

    void render();
    // 플레이어에서 끄거나 켜면 즉시 반영한다.
    let renderTimer = 0;
    chrome.storage?.onChanged?.addListener((changes, area) => {
      if (area !== "local") return;
      const changed = Object.entries(changes).some(([key, value]) => {
        if (!key.startsWith(prefix)) return false;
        const hash = key.slice(prefix.length);
        if (!HASH_RE.test(hash)) return false;
        return value?.oldValue?.userDisabled !== value?.newValue?.userDisabled;
      });
      if (!changed) return;
      clearTimeout(renderTimer);
      renderTimer = setTimeout(() => void render(), 100);
    });
    return { render, label };
  }

  setupAlwaysOnExcludeList({
    kind: "mixer",
    prefix: "audioMixer:",
    label: "오디오 믹서",
  });
  setupAlwaysOnExcludeList({
    kind: "video-filter",
    prefix: "videoFilter:",
    label: "비디오 필터",
  });

  // ── 채널별 자동 따라잡기 ───────────────────────────────────────────────
  // 플레이어의 실시간 따라잡기 버튼 우클릭 메뉴에서 정한 채널별 '항상 켜기·항상 끄기'.
  // 저장값: { [channelId]: { on, name, at } }. 여기서 지우면 다시 위 '자동 따라잡기' 를 따른다.
  (() => {
    const AUTO_SYNC_CHANNELS_KEY = "cheeseAutoSyncChannels";
    const list = document.querySelector("[data-auto-sync-channels-list]");
    if (!list) return;
    const imageCache = new Map();
    async function channelImage(id) {
      if (imageCache.has(id)) return imageCache.get(id);
      let url = "";
      try {
        const res = await fetch(
          `https://api.chzzk.naver.com/service/v1/channels/${encodeURIComponent(id)}`,
          { credentials: "include" },
        );
        if (res.ok) url = String((await res.json())?.content?.channelImageUrl || "");
      } catch {}
      imageCache.set(id, url);
      return url;
    }
    async function render() {
      let map = {};
      try {
        const raw = (await chrome.storage.local.get(AUTO_SYNC_CHANNELS_KEY))?.[
          AUTO_SYNC_CHANNELS_KEY
        ];
        if (raw && typeof raw === "object" && !Array.isArray(raw)) map = raw;
      } catch {}
      const entries = Object.entries(map)
        .filter(([id, entry]) => /^[0-9a-f]{32}$/i.test(id) && typeof entry?.on === "boolean")
        .sort((a, b) => (b[1].at || 0) - (a[1].at || 0));
      list.textContent = "";
      if (!entries.length) {
        const empty = document.createElement("p");
        empty.className = "settings-exclude-empty";
        empty.textContent = "채널별 설정이 없습니다.";
        list.append(empty);
        return;
      }
      for (const [id, entry] of entries) {
        const row = document.createElement("div");
        row.className = "settings-exclude-row";
        row.dataset.autoSyncChannel = id;
        const img = document.createElement("img");
        img.alt = "";
        img.loading = "lazy";
        img.hidden = true;
        const name = document.createElement("span");
        name.className = "settings-exclude-name";
        name.textContent = `${entry.name || `${id.slice(0, 8)}…`} · ${entry.on ? "항상 켜기" : "항상 끄기"}`;
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = "해제";
        button.addEventListener("click", async () => {
          button.disabled = true;
          try {
            const raw = (await chrome.storage.local.get(AUTO_SYNC_CHANNELS_KEY))?.[
              AUTO_SYNC_CHANNELS_KEY
            ];
            const next = raw && typeof raw === "object" ? { ...raw } : {};
            delete next[id];
            await chrome.storage.local.set({ [AUTO_SYNC_CHANNELS_KEY]: next });
          } catch {}
          await render();
        });
        row.append(img, name, button);
        list.append(row);
        void channelImage(id).then((url) => {
          if (!url) return;
          img.src = url;
          img.hidden = false;
        });
      }
    }
    void render();
    chrome.storage?.onChanged?.addListener((changes, area) => {
      if (area === "local" && changes[AUTO_SYNC_CHANNELS_KEY]) void render();
    });
  })();

  // ── 오디오 믹서 전역 기본값(채널 무관) ────────────────────────────────────
  const AUDIO_MIXER_PRESETS_KEY = "audioMixer:presets";
  const AUDIO_MIXER_GLOBAL_DEFAULT_KEY = "audioMixer:globalDefault";
  // 채널 간 믹서 설정 공유(opt-in, 기본 꺼짐).
  const AUDIO_MIXER_SHARE_KEY = "audioMixer:shareAcrossChannels";
  const AUDIO_MIXER_GLOBAL_GAIN_DEFAULT_KEY =
    "audioMixer:globalGainDefault";
  const MIXER_GLOBAL_GAIN_DEFAULT_MODE_KEY =
    "cheeseMixerGlobalGainDefaultMode";
  const EMBED_CLIP_MIXER_DEFAULT_PRESET_KEY =
    "cheeseEmbedClipMixerDefaultPreset";
  const EMBED_CLIP_MIXER_DEFAULT_PRESET_ENABLED_KEY =
    "cheeseEmbedClipMixerDefaultPresetEnabled";
  const EMBED_CLIP_MIXER_DEFAULT_GAIN_KEY =
    "cheeseEmbedClipMixerDefaultGain";
  const EMBED_CLIP_MIXER_DEFAULT_GAIN_ENABLED_KEY =
    "cheeseEmbedClipMixerDefaultGainEnabled";
  const EMBED_CLIP_MIXER_GAIN_KEY = "cheeseEmbedClipMixerGain";
  const CLIP_AUDIO_MIXER_ENABLED_KEY = "cheeseClipAudioMixerEnabled";
  const CLIP_AUDIO_MIXER_ALWAYS_ON_KEY = "cheeseClipAudioMixerAlwaysOn";
  const CLIP_AUDIO_MIXER_PRESET_KEY = "cheeseClipAudioMixerPreset";
  const CLIP_VIDEO_FILTER_ENABLED_KEY = "cheeseClipVideoFilterEnabled";
  const CLIP_VIDEO_FILTER_ALWAYS_ON_KEY = "cheeseClipVideoFilterAlwaysOn";
  const CLIP_VIDEO_FILTER_PRESET_KEY = "cheeseClipVideoFilterPreset";
  const VIDEO_FILTER_PRESETS_KEY = "videoFilter:presets";
  const VIDEO_FILTER_GLOBAL_DEFAULT_KEY = "videoFilter:globalDefault";
  const MIXER_BUILT_IN_PRESETS = [
    ["default", "기본"],
    ["voice", "저챗·라디오"],
    ["game", "게임 방송"],
    ["outdoor", "야외방송"],
    ["music", "노래 방송"],
    ["classical", "클래식·재즈"],
    ["movie", "영화·드라마"],
    ["anime", "애니"],
    ["sports", "스포츠"],
    ["asmr", "ASMR"],
  ];
  const VIDEO_FILTER_BUILT_IN_PRESETS = [
    ["default", "원본"],
    ["beginner", "화질 향상"],
    ["fps", "FPS 게임"],
    ["moba", "롤·AOS"],
    ["game", "게임 일반"],
    ["horror", "공포 게임"],
    ["outdoor", "야외방송"],
    ["sports", "스포츠"],
    ["food", "먹방·쿡방"],
    ["cam", "캠방송"],
    ["vtuber", "버츄얼"],
    ["anime", "애니·2D"],
    ["night", "야간 시청"],
    ["cinema", "시네마틱"],
  ];
  const EMBED_CLIP_MIXER_BUILT_IN_PRESETS = [
    ["default", "기본", 1.08],
    ["musicOriginal", "음악 균형", 1.1],
    ["musicRich", "음악 생동감", 1.1],
    ["bassBoost", "저음 강화", 1.06],
    ["vocalBoost", "보컬 강조", 1.08],
  ];
  const mixerGlobalDefaultEnabledInput = document.querySelector(
    "[data-mixer-global-default-enabled]",
  );
  const mixerShareAcrossChannelsInput = document.querySelector(
    "[data-mixer-share-across-channels]",
  );
  const videoFilterGlobalDefaultEnabledInput = document.querySelector(
    "[data-video-filter-global-default-enabled]",
  );
  const clipAudioMixerAlwaysOnInput = document.querySelector(
    "[data-clip-audio-mixer-always-on]",
  );
  const clipAudioMixerEnabledInput = document.querySelector(
    "[data-clip-audio-mixer-enabled]",
  );
  const clipVideoFilterAlwaysOnInput = document.querySelector(
    "[data-clip-video-filter-always-on]",
  );
  const clipVideoFilterEnabledInput = document.querySelector(
    "[data-clip-video-filter-enabled]",
  );
  const embedClipDefaultPresetEnabledInput = document.querySelector(
    "[data-embed-clip-default-preset-enabled]",
  );
  const embedClipDefaultGainEnabledInput = document.querySelector(
    "[data-embed-clip-default-gain-enabled]",
  );
  let mixerCustomPresets = [];
  let mixerGlobalDefault = { enabled: false, preset: "default" };
  let videoFilterCustomPresets = [];
  let videoFilterGlobalDefault = { enabled: false, preset: "default" };
  let clipAudioMixerPreset = { enabled: true, preset: "default" };
  let clipVideoFilterPreset = { enabled: true, preset: "beginner" };
  let embedClipMixerDefaultPreset = { enabled: true, preset: "default" };
  const GLOBAL_DEFAULT_PICKER_TYPES = [
    "audio",
    "video",
    "clip",
    "clip-video",
    "embed",
  ];
  const globalDefaultPortalState = new Map();

  function normalizeGlobalDefaultConfig(value) {
    const cfg = value && typeof value === "object" ? value : {};
    return {
      enabled: cfg.enabled === true,
      preset: String(cfg.preset || "default"),
    };
  }

  function globalDefaultConfig(type) {
    if (type === "clip") return clipAudioMixerPreset;
    if (type === "clip-video") return clipVideoFilterPreset;
    if (type === "embed") return embedClipMixerDefaultPreset;
    return type === "video" ? videoFilterGlobalDefault : mixerGlobalDefault;
  }

  function globalDefaultBuiltIns(type) {
    if (type === "embed") return EMBED_CLIP_MIXER_BUILT_IN_PRESETS;
    return type === "video" || type === "clip-video"
      ? VIDEO_FILTER_BUILT_IN_PRESETS
      : MIXER_BUILT_IN_PRESETS;
  }

  function globalDefaultCustoms(type) {
    if (type === "embed") return [];
    return type === "video" || type === "clip-video"
      ? videoFilterCustomPresets
      : mixerCustomPresets;
  }

  function globalDefaultStorageKey(type) {
    if (type === "clip") return CLIP_AUDIO_MIXER_PRESET_KEY;
    if (type === "clip-video") return CLIP_VIDEO_FILTER_PRESET_KEY;
    if (type === "embed") return EMBED_CLIP_MIXER_DEFAULT_PRESET_KEY;
    return type === "video"
      ? VIDEO_FILTER_GLOBAL_DEFAULT_KEY
      : AUDIO_MIXER_GLOBAL_DEFAULT_KEY;
  }

  function globalDefaultEnabledInput(type) {
    if (isAlwaysEnabledPresetPicker(type)) return null;
    return type === "video"
      ? videoFilterGlobalDefaultEnabledInput
      : mixerGlobalDefaultEnabledInput;
  }

  function globalDefaultFallback(type) {
    return type === "clip-video"
      ? "beginner"
      : globalDefaultBuiltIns(type)[0][0];
  }

  function isAlwaysEnabledPresetPicker(type) {
    return type === "clip" || type === "clip-video" || type === "embed";
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function globalDefaultRoot(type) {
    return document.querySelector(`[data-global-default-picker="${type}"]`);
  }

  function globalDefaultList(type, root = globalDefaultRoot(type)) {
    return (
      globalDefaultPortalState.get(type)?.list ||
      root?.querySelector("[data-global-default-list]") ||
      null
    );
  }

  function portalGlobalDefaultList(type, root, list) {
    if (!root || !list || globalDefaultPortalState.has(type)) return;
    globalDefaultPortalState.set(type, {
      list,
      parent: list.parentNode,
      nextSibling: list.nextSibling,
    });
    list.dataset.globalDefaultPortal = type;
    document.body.appendChild(list);
  }

  function restoreGlobalDefaultList(type) {
    const saved = globalDefaultPortalState.get(type);
    if (!saved) return;
    const { list, parent, nextSibling } = saved;
    delete list.dataset.globalDefaultPortal;
    list.style.removeProperty("left");
    list.style.removeProperty("top");
    list.style.removeProperty("min-width");
    list.style.removeProperty("max-height");
    if (parent?.isConnected) {
      if (nextSibling?.parentNode === parent) {
        parent.insertBefore(list, nextSibling);
      } else {
        parent.appendChild(list);
      }
    }
    globalDefaultPortalState.delete(type);
  }

  function globalDefaultOptionExists(type, value) {
    if (globalDefaultBuiltIns(type).some(([key]) => key === value)) return true;
    return globalDefaultCustoms(type).some((preset) => preset?.id === value);
  }

  function globalDefaultOptionLabel(type, value) {
    const builtIn = globalDefaultBuiltIns(type).find(([key]) => key === value);
    if (builtIn) return builtIn[1];
    const custom = globalDefaultCustoms(type).find(
      (preset) => preset?.id === value,
    );
    const fallback = globalDefaultBuiltIns(type).find(
      ([key]) => key === globalDefaultFallback(type),
    );
    return custom?.name || fallback?.[1] || globalDefaultBuiltIns(type)[0][1];
  }

  function closeGlobalDefaultPicker(type) {
    const root = globalDefaultRoot(type);
    if (!root) return;
    const list = globalDefaultList(type, root);
    const trigger = root.querySelector("[data-global-default-trigger]");
    root.classList.remove("is-open");
    if (list) list.hidden = true;
    trigger?.setAttribute("aria-expanded", "false");
    restoreGlobalDefaultList(type);
  }

  function closeAllGlobalDefaultPickers(exceptType = "") {
    GLOBAL_DEFAULT_PICKER_TYPES.forEach((type) => {
      if (type !== exceptType) closeGlobalDefaultPicker(type);
    });
  }

  function positionGlobalDefaultList(
    root,
    type = root?.dataset.globalDefaultPicker,
  ) {
    const trigger = root.querySelector("[data-global-default-trigger]");
    const list = globalDefaultList(type, root);
    if (!trigger || !list) return;
    const rect = trigger.getBoundingClientRect();
    const viewportPadding = 12;
    const optionHeight = Math.min(list.scrollHeight || 320, 360);
    const below = window.innerHeight - rect.bottom - viewportPadding;
    const above = rect.top - viewportPadding;
    const openAbove = below < 140 && above > below;
    const available = Math.max(140, openAbove ? above : below);
    list.style.left = `${Math.round(rect.left)}px`;
    list.style.top = `${Math.round(
      openAbove
        ? Math.max(viewportPadding, rect.top - Math.min(optionHeight, available) - 4)
        : rect.bottom + 4,
    )}px`;
    list.style.minWidth = `${Math.round(rect.width)}px`;
    list.style.maxHeight = `${Math.min(optionHeight, available)}px`;
  }

  function renderGlobalDefaultPicker(type) {
    const root = globalDefaultRoot(type);
    if (!root) return;
    const config = globalDefaultConfig(type);
    const fallback = globalDefaultFallback(type);
    const selected = globalDefaultOptionExists(type, config.preset)
      ? config.preset
      : fallback;
    config.preset = selected;
    const label = root.querySelector("[data-global-default-label]");
    const list = globalDefaultList(type, root);
    const trigger = root.querySelector("[data-global-default-trigger]");
    if (label) label.textContent = globalDefaultOptionLabel(type, selected);
    if (!list) return;
    const optionButton = (value, text, group) => {
      const selectedAttr = value === selected ? "true" : "false";
      return (
        `<li role="presentation"><button type="button" role="option" ` +
        `aria-selected="${selectedAttr}" ` +
        `data-global-default-option="${escapeHtml(value)}" ` +
        `data-global-default-group="${escapeHtml(group)}">` +
        `${escapeHtml(text)}</button></li>`
      );
    };
    const builtIns = globalDefaultBuiltIns(type)
      .map(([value, text]) => optionButton(value, text, "built-in"))
      .join("");
    const customs = globalDefaultCustoms(type)
      .filter((preset) => preset?.id && preset?.name)
      .map((preset) =>
        optionButton(String(preset.id), String(preset.name), "custom"),
      )
      .join("");
    list.innerHTML =
      `<li class="settings-popover-group" role="presentation">기본 프리셋</li>${builtIns}` +
      (customs
        ? `<li class="settings-popover-group" role="presentation">커스텀 프리셋</li>${customs}`
        : "");
    trigger?.setAttribute("data-value", selected);
    if (root.classList.contains("is-open")) {
      positionGlobalDefaultList(root, type);
    }
  }

  function syncGlobalDefaultUI(type) {
    const config = globalDefaultConfig(type);
    const input = globalDefaultEnabledInput(type);
    const root = globalDefaultRoot(type);
    const trigger = root?.querySelector("[data-global-default-trigger]");
    if (input) input.checked = config.enabled;
    const alwaysEnabled = isAlwaysEnabledPresetPicker(type);
    if (trigger) {
      trigger.disabled =
        type === "embed"
          ? embedClipDefaultPresetEnabledInput?.checked === false
          : !alwaysEnabled && !config.enabled;
    }
    if (!alwaysEnabled && !config.enabled) closeGlobalDefaultPicker(type);
    renderGlobalDefaultPicker(type);
  }

  function saveGlobalDefault(type) {
    const config = globalDefaultConfig(type);
    const alwaysEnabled = isAlwaysEnabledPresetPicker(type);
    config.enabled = alwaysEnabled
      ? true
      : globalDefaultEnabledInput(type)?.checked === true;
    // preset은 이미 config.preset에 반영돼 있다(옵션 클릭/로드 시 설정). 트리거의
    // data-value는 render 이후에야 갱신되므로 여기서 읽으면 '이전 선택값'으로
    // 덮어써 방금 고른 프리셋이 무시된다 → config.preset을 신뢰한다.
    config.preset = config.preset || "default";
    renderGlobalDefaultPicker(type);
    syncGlobalDefaultUI(type);
    try {
      cachedStorageSet({
        [globalDefaultStorageKey(type)]: alwaysEnabled
          ? config.preset
          : { ...config },
      });
    } catch {}
  }

  function openGlobalDefaultPicker(type) {
    const root = globalDefaultRoot(type);
    const trigger = root?.querySelector("[data-global-default-trigger]");
    const list = globalDefaultList(type, root);
    if (!root || !trigger || !list || trigger.disabled) return;
    closeAllGlobalDefaultPickers(type);
    renderGlobalDefaultPicker(type);
    root.classList.add("is-open");
    trigger.setAttribute("aria-expanded", "true");
    list.hidden = false;
    portalGlobalDefaultList(type, root, list);
    positionGlobalDefaultList(root, type);
  }

  GLOBAL_DEFAULT_PICKER_TYPES.forEach((type) => {
    const root = globalDefaultRoot(type);
    root
      ?.querySelector("[data-global-default-trigger]")
      ?.addEventListener("click", (event) => {
        // 목록을 body 포털로 옮기는 동안에도 이 클릭이 상위의 범용 닫기
        // 핸들러까지 전달되지 않게 한다.
        event.stopPropagation();
        if (root.classList.contains("is-open")) closeGlobalDefaultPicker(type);
        else openGlobalDefaultPicker(type);
      });
    root
      ?.querySelector("[data-global-default-list]")
      ?.addEventListener("click", (event) => {
        event.stopPropagation();
        const option = event.target.closest("[data-global-default-option]");
        if (!option) return;
        const config = globalDefaultConfig(type);
        config.preset = option.dataset.globalDefaultOption || "default";
        closeGlobalDefaultPicker(type);
        saveGlobalDefault(type);
      });
    globalDefaultEnabledInput(type)?.addEventListener("change", () =>
      saveGlobalDefault(type),
    );
  });

  mixerShareAcrossChannelsInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [AUDIO_MIXER_SHARE_KEY]: mixerShareAcrossChannelsInput.checked === true,
      });
    } catch {}
  });

  clipAudioMixerAlwaysOnInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [CLIP_AUDIO_MIXER_ALWAYS_ON_KEY]:
          clipAudioMixerAlwaysOnInput.checked === true,
      });
    } catch {}
  });

  clipAudioMixerEnabledInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [CLIP_AUDIO_MIXER_ENABLED_KEY]:
          clipAudioMixerEnabledInput.checked === true,
      });
    } catch {}
  });

  clipVideoFilterAlwaysOnInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [CLIP_VIDEO_FILTER_ALWAYS_ON_KEY]:
          clipVideoFilterAlwaysOnInput.checked === true,
      });
    } catch {}
  });

  clipVideoFilterEnabledInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [CLIP_VIDEO_FILTER_ENABLED_KEY]:
          clipVideoFilterEnabledInput.checked === true,
      });
    } catch {}
  });

  document.addEventListener("click", (event) => {
    if (
      event.target.closest(
        "[data-global-default-picker], [data-global-default-list]",
      )
    )
      return;
    closeAllGlobalDefaultPickers();
  });
  let globalDefaultPositionFrame = 0;
  function scheduleGlobalDefaultPickerPosition() {
    cancelAnimationFrame(globalDefaultPositionFrame);
    globalDefaultPositionFrame = requestAnimationFrame(() => {
      globalDefaultPositionFrame = 0;
      GLOBAL_DEFAULT_PICKER_TYPES.forEach((type) => {
        const root = globalDefaultRoot(type);
        if (!root?.classList.contains("is-open")) return;
        const trigger = root.querySelector("[data-global-default-trigger]");
        const panelRect = panelsScroll?.getBoundingClientRect();
        const rect = trigger?.getBoundingClientRect();
        if (
          !rect ||
          (panelRect &&
            (rect.bottom < panelRect.top || rect.top > panelRect.bottom))
        ) {
          closeGlobalDefaultPicker(type);
          return;
        }
        positionGlobalDefaultList(root, type);
      });
    });
  }
  window.addEventListener("resize", scheduleGlobalDefaultPickerPosition);
  panelsScroll?.addEventListener("scroll", scheduleGlobalDefaultPickerPosition);

  async function loadGlobalDefaults() {
    try {
      const data = await cachedStorageGet([
        AUDIO_MIXER_PRESETS_KEY,
        AUDIO_MIXER_GLOBAL_DEFAULT_KEY,
        AUDIO_MIXER_SHARE_KEY,
        CLIP_AUDIO_MIXER_ENABLED_KEY,
        CLIP_AUDIO_MIXER_ALWAYS_ON_KEY,
        CLIP_AUDIO_MIXER_PRESET_KEY,
        CLIP_VIDEO_FILTER_ENABLED_KEY,
        CLIP_VIDEO_FILTER_ALWAYS_ON_KEY,
        CLIP_VIDEO_FILTER_PRESET_KEY,
        EMBED_CLIP_MIXER_DEFAULT_PRESET_KEY,
        "cheeseEmbedClipMixerPreset",
        VIDEO_FILTER_PRESETS_KEY,
        VIDEO_FILTER_GLOBAL_DEFAULT_KEY,
      ]);
      mixerCustomPresets = Array.isArray(data?.[AUDIO_MIXER_PRESETS_KEY])
        ? data[AUDIO_MIXER_PRESETS_KEY]
        : [];
      mixerGlobalDefault = normalizeGlobalDefaultConfig(
        data?.[AUDIO_MIXER_GLOBAL_DEFAULT_KEY],
      );
      clipAudioMixerPreset = {
        enabled: true,
        preset: String(data?.[CLIP_AUDIO_MIXER_PRESET_KEY] || "default"),
      };
      clipVideoFilterPreset = {
        enabled: true,
        preset: String(data?.[CLIP_VIDEO_FILTER_PRESET_KEY] || "beginner"),
      };
      embedClipMixerDefaultPreset = {
        enabled: true,
        preset: String(
          data?.[EMBED_CLIP_MIXER_DEFAULT_PRESET_KEY] ||
            data?.cheeseEmbedClipMixerPreset ||
            "default",
        ),
      };
      if (clipAudioMixerEnabledInput) {
        clipAudioMixerEnabledInput.checked =
          data?.[CLIP_AUDIO_MIXER_ENABLED_KEY] !== false;
      }
      if (clipAudioMixerAlwaysOnInput) {
        clipAudioMixerAlwaysOnInput.checked =
          data?.[CLIP_AUDIO_MIXER_ALWAYS_ON_KEY] === true;
      }
      if (mixerShareAcrossChannelsInput) {
        // 기본 꺼짐. 명시적으로 켠 경우에만 true.
        mixerShareAcrossChannelsInput.checked =
          data?.[AUDIO_MIXER_SHARE_KEY] === true;
      }
      if (clipVideoFilterEnabledInput) {
        clipVideoFilterEnabledInput.checked =
          data?.[CLIP_VIDEO_FILTER_ENABLED_KEY] === true;
      }
      if (clipVideoFilterAlwaysOnInput) {
        clipVideoFilterAlwaysOnInput.checked =
          data?.[CLIP_VIDEO_FILTER_ALWAYS_ON_KEY] === true;
      }
      videoFilterCustomPresets = Array.isArray(data?.[VIDEO_FILTER_PRESETS_KEY])
        ? data[VIDEO_FILTER_PRESETS_KEY]
        : [];
      videoFilterGlobalDefault = normalizeGlobalDefaultConfig(
        data?.[VIDEO_FILTER_GLOBAL_DEFAULT_KEY],
      );
    } catch {
      mixerCustomPresets = [];
      videoFilterCustomPresets = [];
      mixerGlobalDefault = { enabled: false, preset: "default" };
      videoFilterGlobalDefault = { enabled: false, preset: "default" };
      clipAudioMixerPreset = { enabled: true, preset: "default" };
      clipVideoFilterPreset = { enabled: true, preset: "beginner" };
      embedClipMixerDefaultPreset = { enabled: true, preset: "default" };
      if (clipAudioMixerEnabledInput) {
        clipAudioMixerEnabledInput.checked = true;
      }
      if (clipAudioMixerAlwaysOnInput) {
        clipAudioMixerAlwaysOnInput.checked = false;
      }
      if (clipVideoFilterEnabledInput) {
        clipVideoFilterEnabledInput.checked = true;
      }
      if (clipVideoFilterAlwaysOnInput) {
        clipVideoFilterAlwaysOnInput.checked = false;
      }
    }
    syncGlobalDefaultUI("audio");
    syncGlobalDefaultUI("video");
    syncGlobalDefaultUI("clip");
    syncGlobalDefaultUI("clip-video");
    syncGlobalDefaultUI("embed");
  }

  loadGlobalDefaults();

  // ── 통나무파워 배지 클릭 동작(popup | navigate | none, 기본 popup) ──────────
  const LOGPOWER_CLICK_ACTION_KEY = "cheeseLogPowerClickAction";
  const logPowerClickButtons = Array.from(
    document.querySelectorAll("[data-logpower-click]"),
  );
  function normalizeLpClick(v) {
    // ⚠ content.js normalizeLogPowerClickAction 과 목록을 맞춰야 한다.
    return v === "navigate" || v === "none" || v === "stats" ? v : "popup";
  }
  function reflectLpClick(action) {
    const v = normalizeLpClick(action);
    logPowerClickButtons.forEach((btn) => {
      const active = btn.dataset.logpowerClick === v;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-checked", String(active));
    });
  }
  (async () => {
    let action = "popup";
    try {
      const d = await cachedStorageGet(LOGPOWER_CLICK_ACTION_KEY);
      action = normalizeLpClick(d?.[LOGPOWER_CLICK_ACTION_KEY]);
    } catch {}
    reflectLpClick(action);
  })();
  logPowerClickButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const action = normalizeLpClick(btn.dataset.logpowerClick);
      reflectLpClick(action);
      try {
        cachedStorageSet({ [LOGPOWER_CLICK_ACTION_KEY]: action });
      } catch {}
    });
  });

  // ── 배지 '적립 중'/'1시간 타이머' 표시 위치(끔|배지|툴팁) + 적립 중 색 변경 ────
  // group: [data-*] 컨테이너, btnAttr: 버튼 data-* 키(camelCase), key: storage 키,
  // onChange: 값 반영 후 콜백. 반환: { group, get, set }.
  function bindLogPowerModeSeg(groupSel, btnAttr, key, onChange) {
    const group = document.querySelector(groupSel);
    if (!group) return null;
    const buttons = Array.from(group.querySelectorAll(`[data-${btnAttr}]`));
    const norm = (v) => (v === "off" || v === "tooltip" ? v : "badge");
    function reflect(mode) {
      const v = norm(mode);
      buttons.forEach((btn) => {
        const active = btn.dataset[toCamel(btnAttr)] === v;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-checked", String(active));
      });
    }
    (async () => {
      let mode = "badge";
      try {
        const d = await cachedStorageGet(key);
        mode = norm(d?.[key]);
      } catch {}
      reflect(mode);
      onChange?.();
    })();
    buttons.forEach((btn) => {
      btn.addEventListener("click", () => {
        if (btn.disabled) return;
        const mode = norm(btn.dataset[toCamel(btnAttr)]);
        reflect(mode);
        try {
          cachedStorageSet({ [key]: mode });
        } catch {}
        onChange?.();
      });
    });
    return {
      group,
      get: () => {
        const on = buttons.find((b) => b.classList.contains("is-active"));
        return on ? norm(on.dataset[toCamel(btnAttr)]) : "badge";
      },
      set: (mode) => {
        reflect(mode);
        try {
          cachedStorageSet({ [key]: norm(mode) });
        } catch {}
      },
      // 특정 모드 버튼(예: "badge")만 비활성화한다. 그룹 전체 잠금(is-locked)은
      // 걸지 않아 나머지 버튼은 계속 고를 수 있다.
      setModeDisabled: (modeValue, disabled) => {
        const v = norm(modeValue);
        buttons.forEach((b) => {
          if (norm(b.dataset[toCamel(btnAttr)]) === v) {
            b.disabled = disabled;
            b.classList.toggle("is-disabled", disabled);
          }
        });
      },
    };
  }
  // data-* kebab → dataset camelCase 키 변환.
  function toCamel(kebab) {
    return kebab.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
  }

  const lpProgressSeg = bindLogPowerModeSeg(
    "[data-logpower-progress-mode]",
    "lp-progress-mode",
    "cheeseLogPowerProgressMode",
    () => reflectEarningColorLink(),
  );
  const lpTimerSeg = bindLogPowerModeSeg(
    "[data-logpower-timer-mode]",
    "lp-timer-mode",
    "cheeseLogPowerTimerMode",
    () => reflectLogPowerTimerAutoNote(),
  );
  document
    .querySelector('[data-feature="chatLogPowerAuto"]')
    ?.addEventListener("change", () => reflectLogPowerTimerAutoNote());

  // 1시간 타이머는 자동 획득으로 1시간 보상을 받아야 시작한다. 타이머를 보이게 해 두고 자동 획득이
  // 꺼져 있으면 왜 안 뜨는지 알린다(자동 획득 기본값이 꺼짐이라 타이머 표시를 켜 두어도 뜨지 않았다).
  // ⚠ 기능 토글 로드(load)가 끝난 뒤에도 부른다. 그 전엔 자동 획득 스위치가 기본값 상태다.
  function reflectLogPowerTimerAutoNote() {
    const note = document.querySelector("[data-logpower-timer-auto-note]");
    if (!note || !lpTimerSeg) return;
    const autoOn = document.querySelector('[data-feature="chatLogPowerAuto"]')?.checked === true;
    note.hidden = autoOn || lpTimerSeg.get() === "off";
  }

  // '적립 중 색 변경'을 켜면 배지 텍스트 색으로 적립 중을 표현하므로, '적립 중 표시
  // 위치'에서 '배지' 옵션만 비활성화한다(끔/툴팁은 계속 고를 수 있다). 현재 '배지'가
  // 선택돼 있으면 '끔'으로 옮긴다(색과 중복 방지). 색 변경을 끄면 '배지' 잠금 해제.
  function reflectEarningColorLink() {
    const colorOn = !!lpEarningColorInput?.checked;
    if (!lpProgressSeg) return;
    if (colorOn && lpProgressSeg.get() === "badge") {
      lpProgressSeg.set("off"); // 배지 → 끔(색으로 대체). 이후 툴팁 선택 가능.
    }
    lpProgressSeg.setModeDisabled("badge", colorOn);
  }
  const lpEarningColorInput = (() => {
    const input = document.querySelector("[data-logpower-earning-color]");
    if (!input) return null;
    (async () => {
      let on = false;
      try {
        const d = await cachedStorageGet("cheeseLogPowerEarningColor");
        on = d?.cheeseLogPowerEarningColor === true;
      } catch {}
      input.checked = on;
      reflectEarningColorLink();
    })();
    input.addEventListener("change", () => {
      try {
        cachedStorageSet({
          cheeseLogPowerEarningColor: input.checked,
        });
      } catch {}
      reflectEarningColorLink();
    });
    return input;
  })();

  // ── 팝업 표시 개수(5~99, 기본 5) ──────────────────────────────────────────
  const LOGPOWER_POPUP_LIMIT_KEY = "cheeseLogPowerPopupLimit";
  const logPowerPopupLimitInput = document.querySelector(
    "[data-logpower-popup-limit]",
  );
  function clampPopupLimit(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return 5;
    return Math.min(99, Math.max(5, Math.floor(n)));
  }
  if (logPowerPopupLimitInput) {
    (async () => {
      try {
        const d = await cachedStorageGet(LOGPOWER_POPUP_LIMIT_KEY);
        logPowerPopupLimitInput.value = String(
          clampPopupLimit(d?.[LOGPOWER_POPUP_LIMIT_KEY] ?? 5),
        );
      } catch {
        logPowerPopupLimitInput.value = "5";
      }
    })();
    const savePopupLimit = () => {
      const v = clampPopupLimit(logPowerPopupLimitInput.value);
      logPowerPopupLimitInput.value = String(v);
      try {
        cachedStorageSet({ [LOGPOWER_POPUP_LIMIT_KEY]: v });
      } catch {}
    };
    logPowerPopupLimitInput.addEventListener("change", savePopupLimit);
    logPowerPopupLimitInput.addEventListener("blur", savePopupLimit);
    // 팝업에서 개수를 바꾸면 이 입력도 동기화.
    chrome.storage?.onChanged?.addListener((changes, area) => {
      if (area !== "local" || !changes[LOGPOWER_POPUP_LIMIT_KEY]) return;
      logPowerPopupLimitInput.value = String(
        clampPopupLimit(changes[LOGPOWER_POPUP_LIMIT_KEY].newValue ?? 5),
      );
    });
  }

  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes[AUDIO_MIXER_PRESETS_KEY]) {
      mixerCustomPresets = Array.isArray(
        changes[AUDIO_MIXER_PRESETS_KEY].newValue,
      )
        ? changes[AUDIO_MIXER_PRESETS_KEY].newValue
        : [];
      syncGlobalDefaultUI("audio");
    }
    if (changes[AUDIO_MIXER_GLOBAL_DEFAULT_KEY]) {
      mixerGlobalDefault = normalizeGlobalDefaultConfig(
        changes[AUDIO_MIXER_GLOBAL_DEFAULT_KEY].newValue,
      );
      syncGlobalDefaultUI("audio");
    }
    if (changes[VIDEO_FILTER_PRESETS_KEY]) {
      videoFilterCustomPresets = Array.isArray(
        changes[VIDEO_FILTER_PRESETS_KEY].newValue,
      )
        ? changes[VIDEO_FILTER_PRESETS_KEY].newValue
        : [];
      syncGlobalDefaultUI("video");
    }
    if (changes[VIDEO_FILTER_GLOBAL_DEFAULT_KEY]) {
      videoFilterGlobalDefault = normalizeGlobalDefaultConfig(
        changes[VIDEO_FILTER_GLOBAL_DEFAULT_KEY].newValue,
      );
      syncGlobalDefaultUI("video");
    }
    if (changes[EMBED_CLIP_MIXER_DEFAULT_PRESET_KEY]) {
      embedClipMixerDefaultPreset = {
        enabled: true,
        preset: String(
          changes[EMBED_CLIP_MIXER_DEFAULT_PRESET_KEY].newValue || "default",
        ),
      };
      syncGlobalDefaultUI("embed");
    }
  });

  // ── 채팅 이어보기(방송별 session 버퍼) ───────────────────────────────────
  const CHAT_HISTORY_ENABLED_KEY = "cheeseChatHistory";
  const CHAT_HISTORY_LIMIT_KEY = "cheeseChatHistoryLimit";
  const CHAT_HISTORY_LIMIT_DEFAULT = 200;
  const CHAT_HISTORY_LIMIT_MIN = 50;
  const CHAT_HISTORY_LIMIT_MAX = 500;
  const chatHistoryInput = document.querySelector("[data-chat-history]");
  const chatHistoryRange = document.querySelector("[data-chat-history-limit]");
  const chatHistoryNumber = document.querySelector(
    "[data-chat-history-limit-num]",
  );
  const chatHistoryReset = document.querySelector(
    "[data-chat-history-limit-reset]",
  );

  function normalizeChatHistoryLimit(value) {
    if (value == null || value === "") return CHAT_HISTORY_LIMIT_DEFAULT;
    const number = Math.round(Number(value));
    if (!Number.isFinite(number)) return CHAT_HISTORY_LIMIT_DEFAULT;
    return Math.min(
      CHAT_HISTORY_LIMIT_MAX,
      Math.max(CHAT_HISTORY_LIMIT_MIN, number),
    );
  }

  function reflectChatHistoryLimit(value) {
    const normalized = normalizeChatHistoryLimit(value);
    if (chatHistoryRange) chatHistoryRange.value = String(normalized);
    if (chatHistoryNumber) chatHistoryNumber.value = String(normalized);
  }

  function reflectChatHistoryAvailability() {
    const disabled = chatHistoryInput?.checked !== true;
    [chatHistoryRange, chatHistoryNumber, chatHistoryReset].forEach(
      (element) => {
        if (element) element.disabled = disabled;
      },
    );
    document
      .querySelector("[data-chat-history-limit-item]")
      ?.classList.toggle("is-locked", disabled);
  }

  function saveChatHistoryLimit(value) {
    const normalized = normalizeChatHistoryLimit(value);
    reflectChatHistoryLimit(normalized);
    cachedStorageSet({ [CHAT_HISTORY_LIMIT_KEY]: normalized });
  }

  chatHistoryInput?.addEventListener("change", () => {
    cachedStorageSet({
      [CHAT_HISTORY_ENABLED_KEY]: chatHistoryInput.checked,
    });
    reflectChatHistoryAvailability();
  });
  chatHistoryRange?.addEventListener("input", () =>
    reflectChatHistoryLimit(chatHistoryRange.value),
  );
  chatHistoryRange?.addEventListener("change", () =>
    saveChatHistoryLimit(chatHistoryRange.value),
  );
  chatHistoryNumber?.addEventListener("change", () =>
    saveChatHistoryLimit(chatHistoryNumber.value),
  );
  chatHistoryReset?.addEventListener("click", () =>
    saveChatHistoryLimit(CHAT_HISTORY_LIMIT_DEFAULT),
  );
  void (async () => {
    const data = await cachedStorageGet([
      CHAT_HISTORY_ENABLED_KEY,
      CHAT_HISTORY_LIMIT_KEY,
    ]);
    if (chatHistoryInput) {
      chatHistoryInput.checked = data?.[CHAT_HISTORY_ENABLED_KEY] === true;
    }
    reflectChatHistoryLimit(data?.[CHAT_HISTORY_LIMIT_KEY]);
    reflectChatHistoryAvailability();
  })();

  // ── 비디오 필터 자동 활성화(전역) ─────────────────────────────────────────
  const VIDEO_FILTER_ALWAYS_ON_KEY = "cheeseVideoFilterAlwaysOn";
  const VIDEO_FILTER_DEFAULT_ON_KEY = "cheeseVideoFilterDefaultOn";

  setupAutoEnableMode({
    groupSelector: "[data-video-filter-auto-enable]",
    excludeItemSelector: "[data-video-filter-exclude-item]",
    alwaysOnKey: VIDEO_FILTER_ALWAYS_ON_KEY,
    defaultOnKey: VIDEO_FILTER_DEFAULT_ON_KEY,
  });

  // ── 넓은 화면 자동 적용(전역, 진입 시 viewmode 자동 켜기) ──────────────────
  const WIDE_SCREEN_AUTO_KEY = "cheeseWideScreenAuto";
  const wideScreenAutoInput = document.querySelector("[data-wide-screen-auto]");
  async function loadWideScreenAuto() {
    let on = false;
    try {
      const data = await cachedStorageGet(WIDE_SCREEN_AUTO_KEY);
      on = data?.[WIDE_SCREEN_AUTO_KEY] === true;
    } catch {}
    if (wideScreenAutoInput) wideScreenAutoInput.checked = on;
  }
  wideScreenAutoInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [WIDE_SCREEN_AUTO_KEY]: wideScreenAutoInput.checked,
      });
    } catch {}
  });
  loadWideScreenAuto();

  // ── 최대 화질 자동 고정(전역, 기본 OFF) ──────────────────────────────────
  const MAX_QUALITY_KEY = "cheeseMaxQuality";
  const MAX_QUALITY_TARGET_KEY = "cheeseMaxQualityTarget";
  const maxQualityInput = document.querySelector("[data-max-quality]");
  const maxQualityTargetPicker = document.querySelector(
    "[data-max-quality-target-picker]",
  );
  const maxQualityTargetTrigger = maxQualityTargetPicker?.querySelector(
    "[data-max-quality-target]",
  );
  const maxQualityTargetList = maxQualityTargetPicker?.querySelector(
    "[data-max-quality-target-list]",
  );
  const normalizeMaxQualityTarget = (value) =>
    value === "720" ? "720" : "highest";
  function reflectMaxQualityTarget(value) {
    const target = normalizeMaxQualityTarget(value);
    const label = maxQualityTargetPicker?.querySelector(
      "[data-max-quality-target-label]",
    );
    if (label) label.textContent = target === "720" ? "720p" : "최고 화질";
    maxQualityTargetList?.querySelectorAll("[role='option']").forEach((option) => {
      option.setAttribute(
        "aria-selected",
        String(option.dataset.value === target),
      );
    });
  }
  function closeMaxQualityTarget() {
    maxQualityTargetPicker?.classList.remove("is-open");
    maxQualityTargetTrigger?.setAttribute("aria-expanded", "false");
    if (maxQualityTargetList) maxQualityTargetList.hidden = true;
  }
  function reflectMaxQualityChildrenEnabled() {
    const enabled = !!maxQualityInput?.checked;
    if (maxQualityTargetTrigger) maxQualityTargetTrigger.disabled = !enabled;
    maxQualityTargetPicker
      ?.closest(".settings-item")
      ?.classList.toggle("is-locked", !enabled);
    if (!enabled) closeMaxQualityTarget();
    if (maxQualityRespectInput) maxQualityRespectInput.disabled = !enabled;
    maxQualityRespectInput
      ?.closest(".settings-item")
      ?.classList.toggle("is-locked", !enabled);
  }
  async function loadMaxQuality() {
    let on = false;
    try {
      const data = await cachedStorageGet(MAX_QUALITY_KEY);
      on = data?.[MAX_QUALITY_KEY] === true;
    } catch {}
    if (maxQualityInput) maxQualityInput.checked = on;
    reflectMaxQualityChildrenEnabled();
  }
  async function loadMaxQualityTarget() {
    try {
      const data = await cachedStorageGet(MAX_QUALITY_TARGET_KEY);
      reflectMaxQualityTarget(data?.[MAX_QUALITY_TARGET_KEY]);
    } catch {
      reflectMaxQualityTarget("highest");
    }
  }
  maxQualityTargetTrigger?.addEventListener("click", () => {
    if (maxQualityTargetTrigger.disabled) return;
    if (!maxQualityTargetList?.hidden) {
      closeMaxQualityTarget();
      return;
    }
    const rect = maxQualityTargetTrigger.getBoundingClientRect();
    maxQualityTargetList.style.left = `${Math.round(rect.left)}px`;
    maxQualityTargetList.style.minWidth = `${Math.round(rect.width)}px`;
    maxQualityTargetList.hidden = false;
    const listHeight = maxQualityTargetList.getBoundingClientRect().height;
    const top = rect.bottom + listHeight + 4 <= window.innerHeight
      ? rect.bottom + 4
      : Math.max(4, rect.top - listHeight - 4);
    maxQualityTargetList.style.top = `${Math.round(top)}px`;
    maxQualityTargetPicker.classList.add("is-open");
    maxQualityTargetTrigger.setAttribute("aria-expanded", "true");
  });
  maxQualityTargetList?.addEventListener("click", (event) => {
    const option = event.target.closest("[role='option'][data-value]");
    if (!option) return;
    const value = normalizeMaxQualityTarget(option.dataset.value);
    reflectMaxQualityTarget(value);
    cachedStorageSet({ [MAX_QUALITY_TARGET_KEY]: value });
    closeMaxQualityTarget();
    maxQualityTargetTrigger?.focus();
  });
  maxQualityTargetPicker?.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    closeMaxQualityTarget();
    maxQualityTargetTrigger?.focus();
  });
  document.addEventListener("click", (event) => {
    if (maxQualityTargetPicker && !maxQualityTargetPicker.contains(event.target)) {
      closeMaxQualityTarget();
    }
  });
  document.addEventListener("scroll", () => closeMaxQualityTarget(), true);
  window.addEventListener("resize", closeMaxQualityTarget);
  // 수동 화질 변경 존중(하위, 기본 ON). 위 최대 화질 고정이 꺼져 있으면 비활성화(흐림).
  const MAX_QUALITY_RESPECT_KEY = "cheeseMaxQualityRespectManual";
  const maxQualityRespectInput = document.querySelector(
    "[data-max-quality-respect]",
  );
  async function loadMaxQualityRespect() {
    let on = true;
    try {
      const data = await cachedStorageGet(MAX_QUALITY_RESPECT_KEY);
      on = data?.[MAX_QUALITY_RESPECT_KEY] !== false; // 미설정=기본 ON
    } catch {}
    if (maxQualityRespectInput) maxQualityRespectInput.checked = on;
    reflectMaxQualityChildrenEnabled();
  }
  maxQualityRespectInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [MAX_QUALITY_RESPECT_KEY]: maxQualityRespectInput.checked,
      });
    } catch {}
  });
  maxQualityInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({ [MAX_QUALITY_KEY]: maxQualityInput.checked });
    } catch {}
    reflectMaxQualityChildrenEnabled();
  });
  loadMaxQuality();
  loadMaxQualityTarget();
  loadMaxQualityRespect();

  // ── 비디오 필터 하드웨어 가속 안내(전역). false 로 저장돼 있을 때만 끈다 ───────
  // 플레이어 토스트의 '그만 보기'도 같은 키를 false 로 쓴다(content.js save-hw-notice).
  const VIDEO_FILTER_HW_NOTICE_KEY = "cheeseVideoFilterHwNotice";
  const videoFilterHwNoticeInput = document.querySelector(
    "[data-video-filter-hw-notice]",
  );
  async function loadVideoFilterHwNotice() {
    let on = true;
    try {
      const data = await cachedStorageGet(VIDEO_FILTER_HW_NOTICE_KEY);
      on = data?.[VIDEO_FILTER_HW_NOTICE_KEY] !== false;
    } catch {}
    if (videoFilterHwNoticeInput) videoFilterHwNoticeInput.checked = on;
  }
  videoFilterHwNoticeInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [VIDEO_FILTER_HW_NOTICE_KEY]: videoFilterHwNoticeInput.checked,
      });
    } catch {}
  });
  loadVideoFilterHwNotice();
  // 설정 창을 연 채 플레이어에서 '그만 보기'를 눌러도 스위치가 따라간다.
  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local" || !changes[VIDEO_FILTER_HW_NOTICE_KEY]) return;
      if (videoFilterHwNoticeInput) {
        videoFilterHwNoticeInput.checked =
          changes[VIDEO_FILTER_HW_NOTICE_KEY].newValue !== false;
      }
    });
  } catch {}

  // ── 라이브 되감기 바 표시(전역, 기본 OFF) ─────────────────────────────────
  const LIVE_SEEK_BAR_KEY = "cheeseLiveSeekBar";
  const liveSeekBarInput = document.querySelector("[data-live-seek-bar]");
  async function loadLiveSeekBar() {
    let on = false; // 미설정=기본 OFF
    try {
      const data = await cachedStorageGet(LIVE_SEEK_BAR_KEY);
      on = data?.[LIVE_SEEK_BAR_KEY] === true;
    } catch {}
    if (liveSeekBarInput) liveSeekBarInput.checked = on;
    // 체크 상태가 정해진 뒤 하위 항목(위치) 잠금을 다시 평가한다.
    reflectLsbAvailability();
  }
  liveSeekBarInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [LIVE_SEEK_BAR_KEY]: liveSeekBarInput.checked,
      });
    } catch {}
  });
  loadLiveSeekBar();

  // ── 라이브 멈춤 자동 복구(전역, 기본 OFF) ────────────────────────────────
  // 다른 탭에 오래 머물다 돌아오면 영상이 로딩 상태로 굳는 증상이 있다.
  // 실측: 재생 위치가 버퍼 끝보다 앞이라 데이터가 없고 seek 이 끝나지 않는다.
  // 원인이 우리 코드인지 치지직 플레이어인지 확정되지 않아 기본 OFF 로 둔다.
  const LIVE_STALL_RECOVERY_KEY = "cheeseLiveStallRecovery";
  const liveStallRecoveryInput = document.querySelector(
    "[data-live-stall-recovery]",
  );
  async function loadLiveStallRecovery() {
    let on = false;
    try {
      const data = await cachedStorageGet(LIVE_STALL_RECOVERY_KEY);
      on = data?.[LIVE_STALL_RECOVERY_KEY] === true;
    } catch {}
    if (liveStallRecoveryInput) liveStallRecoveryInput.checked = on;
  }
  liveStallRecoveryInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [LIVE_STALL_RECOVERY_KEY]: liveStallRecoveryInput.checked,
      });
    } catch {}
  });
  loadLiveStallRecovery();
  // ── 왼쪽 탭 순서 편집('목록 배치 순서'와 같은 UI) ───────────────────────
  // ⚠ '전체'는 순서에서 빼고 항상 맨 위에 둔다. 모든 설정을 한 번에 보는
  //   기본 화면이라 자리를 옮길 이유가 없다.
  const TAB_ORDER_KEY = "cheeseSettingsTabOrder";
  const tabOrderList = document.getElementById("settingsTabOrderList");
  const orderableTabs = () =>
    tabButtons.map((b) => b.dataset.tab).filter((t) => t && t !== "all");
  const tabLabel = (tab) => {
    const b = tabButtons.find((x) => x.dataset.tab === tab);
    if (!b) return tab;
    const copy = b.cloneNode(true);
    copy.querySelectorAll("button, .settings-tab-outline, .settings-tab-new-badge")
      .forEach((el) => el.remove());
    return (copy.textContent || tab).replace(/\s+/g, " ").trim();
  };
  let settingsTabOrder = orderableTabs();

  // 저장된 순서는 유지하고, 새 탭은 마크업에서 가장 가까운 기존 탭 옆에 넣는다.
  function normalizeTabOrder(saved) {
    const valid = orderableTabs();
    const seen = new Set();
    const out = [];
    for (const tab of Array.isArray(saved) ? saved : []) {
      if (valid.includes(tab) && !seen.has(tab)) {
        out.push(tab);
        seen.add(tab);
      }
    }
    for (const [index, tab] of valid.entries()) {
      if (seen.has(tab)) continue;
      const previous = valid.slice(0, index).reverse().find((id) => seen.has(id));
      const next = valid.slice(index + 1).find((id) => seen.has(id));
      if (previous) out.splice(out.indexOf(previous) + 1, 0, tab);
      else if (next) out.splice(out.indexOf(next), 0, tab);
      else out.push(tab);
      seen.add(tab);
    }
    return out;
  }

  function applyTabOrder() {
    const nav = document.querySelector(".settings-tabs");
    if (!nav) return;
    for (const tab of settingsTabOrder) {
      const button = tabButtons.find((b) => b.dataset.tab === tab);
      if (!button) continue;
      // 목차(아코디언)는 버튼 바로 뒤에 붙어 있으므로 함께 옮긴다.
      const outline = button.nextElementSibling?.classList.contains(
        "settings-tab-outline",
      )
        ? button.nextElementSibling
        : null;
      nav.append(button);
      if (outline) nav.append(outline);
    }
  }

  function renderTabOrder() {
    if (!tabOrderList) return;
    tabOrderList.innerHTML = settingsTabOrder
      .map((tab, i) => {
        const last = i === settingsTabOrder.length - 1;
        return (
          `<li class="cf-fav-order-item" draggable="true" data-id="${escapeHtml(tab)}">` +
          `<span class="cf-fav-order-handle" aria-hidden="true">⠿</span>` +
          `<span class="cf-fav-order-name">${escapeHtml(tabLabel(tab))}</span>` +
          `<span class="cf-fav-order-btns">` +
          `<button type="button" class="cf-fav-order-up" data-dir="up" aria-label="위로" title="위로"${i === 0 ? " disabled" : ""}>↑</button>` +
          `<button type="button" class="cf-fav-order-down" data-dir="down" aria-label="아래로" title="아래로"${last ? " disabled" : ""}>↓</button>` +
          `</span></li>`
        );
      })
      .join("");
  }

  function saveTabOrder() {
    try {
      cachedStorageSet({ [TAB_ORDER_KEY]: settingsTabOrder });
    } catch {}
  }

  function commitTabOrder(next) {
    settingsTabOrder = normalizeTabOrder(next);
    applyTabOrder();
    renderTabOrder();
    saveTabOrder();
  }

  function moveTab(tab, dir) {
    const i = settingsTabOrder.indexOf(tab);
    const j = dir === "up" ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= settingsTabOrder.length) return;
    const next = [...settingsTabOrder];
    [next[i], next[j]] = [next[j], next[i]];
    commitTabOrder(next);
  }

  if (tabOrderList) {
    tabOrderList.addEventListener("click", (e) => {
      const btn = e.target.closest?.("button[data-dir]");
      const li = btn?.closest(".cf-fav-order-item");
      if (li) moveTab(li.dataset.id, btn.dataset.dir);
    });
    // 드래그 정렬 — 목록 배치 순서와 같은 방식(실시간 insertBefore + dragend 저장).
    let dragEl = null;
    const dragAfter = (y) => {
      const items = [
        ...tabOrderList.querySelectorAll(
          ".cf-fav-order-item:not(.cf-fav-order-dragging)",
        ),
      ];
      let closest = { offset: -Infinity, el: null };
      for (const child of items) {
        const box = child.getBoundingClientRect();
        const offset = y - box.top - box.height / 2;
        if (offset < 0 && offset > closest.offset) closest = { offset, el: child };
      }
      return closest.el;
    };
    tabOrderList.addEventListener("dragstart", (e) => {
      const li = e.target.closest?.(".cf-fav-order-item");
      if (!li) return;
      dragEl = li;
      e.dataTransfer.effectAllowed = "move";
      requestAnimationFrame(() => li.classList.add("cf-fav-order-dragging"));
    });
    tabOrderList.addEventListener("dragover", (e) => {
      if (!dragEl) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      const after = dragAfter(e.clientY);
      // 자리가 그대로면 옮기지 않는다(같은 자리에 다시 넣어도 다시 그려 끌기가 버벅인다).
      if (after === dragEl || dragEl.nextElementSibling === after) return;
      if (after == null) tabOrderList.appendChild(dragEl);
      else tabOrderList.insertBefore(dragEl, after);
    });
    // ⚠ 저장은 dragend 에서 한다(목록 배치 순서와 같은 이유 — drop 은 여백에
    //   놓으면 발생하지 않아 화면과 저장값이 어긋난다).
    tabOrderList.addEventListener("dragend", () => {
      if (!dragEl) return;
      dragEl.classList.remove("cf-fav-order-dragging");
      dragEl = null;
      commitTabOrder(
        [...tabOrderList.querySelectorAll(".cf-fav-order-item")].map(
          (li) => li.dataset.id,
        ),
      );
    });
  }

  // ── '전체'에서 스크롤하면 현재 보이는 탭을 표시한다 ─────────────────────
  // ⚠ '전체'일 때만 의미가 있다. 한 탭만 볼 때는 이미 그 탭이 is-active 다.
  // ⚠ is-active 와 다른 클래스를 쓴다. 선택(클릭)과 '지금 보고 있는 위치'는
  //   다른 개념이라, 같은 클래스를 쓰면 탭을 눌렀을 때 표시가 엉킨다.
  function setupScrollSpy() {
    if (!panelsScroll) return;
    let frame = 0;
    const clear = () => {
      tabButtons.forEach((b) => b.classList.remove("is-in-view"));
    };
    const update = () => {
      frame = 0;
      if (activeTab !== "all") {
        clear();
        return;
      }
      // 패널 위쪽 기준선(1/3 지점)을 지나간 것 중 마지막 섹션이 '지금 보는 곳'.
      const line = panelsScroll.getBoundingClientRect().top +
        panelsScroll.clientHeight / 3;
      let current = "";
      for (const panel of panels) {
        if (panel.hidden) continue;
        const box = panel.getBoundingClientRect();
        if (box.top <= line) current = panel.dataset.panel || current;
        else break;
      }
      tabButtons.forEach((b) => {
        b.classList.toggle(
          "is-in-view",
          !!current && b.dataset.tab === current,
        );
      });
    };
    panelsScroll.addEventListener(
      "scroll",
      () => {
        if (frame) return;
        frame = requestAnimationFrame(update);
      },
      { passive: true },
    );
    update();
  }
  setupScrollSpy();

  // 기본 순서로 되돌린다(저장값을 지우고 마크업 순서를 다시 쓴다).
  document
    .querySelector("[data-settings-tab-order-reset]")
    ?.addEventListener("click", () => {
      commitTabOrder(orderableTabs());
    });

  (async () => {
    let saved = null;
    try {
      saved = (await cachedStorageGet(TAB_ORDER_KEY))?.[TAB_ORDER_KEY];
    } catch {}
    settingsTabOrder = normalizeTabOrder(saved);
    applyTabOrder();
    renderTabOrder();
  })();


  // ── 설정 화면: 마지막 탭 / 펼친 세부 설정 기억(둘 다 기본 꺼짐) ──────────
  // ⚠ 복원은 첫 페인트 전에 일어나야 해서 settingsUi.js 가 localStorage 사본을
  //   읽는다. 정본은 chrome.storage 이므로 두 곳에 함께 적는다(팝업 폭과 같은 방식).
  const SETTINGS_MEMORY_OPTIONS = [
    ["cheeseSettingsRememberTab", "[data-settings-remember-tab]"],
    ["cheeseSettingsRememberExpanded", "[data-settings-remember-expanded]"],
  ];
  for (const [key, selector] of SETTINGS_MEMORY_OPTIONS) {
    const input = document.querySelector(selector);
    if (!input) continue;
    (async () => {
      let on = false;
      try {
        const data = await cachedStorageGet(key);
        on = data?.[key] === true;
      } catch {}
      input.checked = on;
      // ⚠ 여기서 사본을 덮어쓰면 안 된다. chrome.storage 가 아직 비어 있는
      //   첫 실행에서 사용자가 켜 둔 사본을 "0" 으로 지워버린다(실측: 기존
      //   테스트의 복원 검사가 깨졌다). 사본은 사용자가 토글할 때만 적는다.
      //   정본(chrome.storage)에 값이 있을 때만 사본을 맞춰 둔다.
      try {
        if (localStorage.getItem(key) !== (on ? "1" : "0")) {
          const data = await cachedStorageGet(key);
          if (typeof data?.[key] === "boolean") {
            localStorage.setItem(key, on ? "1" : "0");
          }
        }
      } catch {}
    })();
    input.addEventListener("change", () => {
      const on = input.checked;
      try {
        cachedStorageSet({ [key]: on });
      } catch {}
      try {
        localStorage.setItem(key, on ? "1" : "0");
      } catch {}
      // 기억을 끄면 남아 있던 값도 지운다(다음에 열 때 확실히 초기 상태).
      if (!on) {
        try {
          localStorage.removeItem(
            key === "cheeseSettingsRememberTab"
              ? "cheeseSettingsLastTab"
              : "cheeseSettingsExpandedFeatures",
          );
        } catch {}
      }
    });
  }

  // ── 채팅 단어·정규식 필터 ─────────────────────────────────────────────────
  // 저장 형태: [{ pattern, regex }]. 정규식은 추가 시점에 컴파일해 검증한다.
  // ── 클립 보관함 개수 ──────────────────────────────────────────────────────
  const CLIP_VAULT_LIMIT_KEY = "cheeseClipVaultLimit";
  const CLIP_VAULT_KEY = "cheeseClipVault";
  const CLIP_VAULT_ACCOUNT_KEY_PREFIX = "cheeseClipVault:";
  const CLIP_VAULT_ACCOUNT_IDS_KEY = "cheeseClipVaultAccountIds";
  const CLIP_VAULT_ACTIVE_ACCOUNT_KEY = "cheeseClipVaultActiveAccount";
  const VIDEO_VAULT_ACCOUNT_KEY_PREFIX = "cheeseVideoVault:";
  const VIDEO_VAULT_ACCOUNT_IDS_KEY = "cheeseVideoVaultAccountIds";
  const VIDEO_VAULT_ACTIVE_ACCOUNT_KEY = "cheeseVideoVaultActiveAccount";
  const CV_LIMIT_DEFAULT = 500;
  const CV_LIMIT_MIN = 50;
  const CV_LIMIT_MAX = 100000;
  const CV_LARGE_LIMIT_NOTICE = 20000;
  const CV_LIMIT_CAUTION_RATIO = 0.8;
  const cvNum = document.querySelector("[data-clip-vault-limit]");
  const cvReset = document.querySelector("[data-clip-vault-limit-reset]");
  const cvUsage = document.querySelector("[data-clip-vault-limit-usage]");
  const cvWarning = document.querySelector("[data-clip-vault-limit-warning]");
  let cvCurrentVault = null;
  let cvCurrentAccountId = "";

  function normalizeCvAccountId(value) {
    const id = String(value || "")
      .trim()
      .toLowerCase();
    return /^[0-9a-f]{32}$/.test(id) ? id : "";
  }

  function cvAccountStorageKey(accountId = cvCurrentAccountId) {
    const id = normalizeCvAccountId(accountId);
    return id ? `${CLIP_VAULT_ACCOUNT_KEY_PREFIX}${id}` : "";
  }

  function normalizeCvLimit(value) {
    if (value == null || value === "") return CV_LIMIT_DEFAULT;
    const n = Math.round(Number(String(value).replaceAll(",", "").trim()));
    if (!Number.isFinite(n)) return CV_LIMIT_DEFAULT;
    return Math.min(CV_LIMIT_MAX, Math.max(CV_LIMIT_MIN, n));
  }

  function setCvLimitInputValue(value) {
    if (!cvNum) return;
    cvNum.value = formatCvCount(value);
  }

  function formatCvLimitInput(value, selectionStart) {
    const raw = String(value ?? "").replace(/[^0-9]/g, "");
    if (!raw) return { value: "", selectionStart: 0 };
    const formatted = formatCvCount(raw);
    if (!Number.isInteger(selectionStart)) {
      return { value: formatted, selectionStart: formatted.length };
    }
    const digitsBeforeCursor = String(value)
      .slice(0, selectionStart)
      .replace(/[^0-9]/g, "").length;
    let cursor = 0;
    let digitsSeen = 0;
    while (cursor < formatted.length && digitsSeen < digitsBeforeCursor) {
      if (/\d/.test(formatted[cursor])) digitsSeen += 1;
      cursor += 1;
    }
    return { value: formatted, selectionStart: cursor };
  }

  function reflectCvAvailability() {
    const off =
      document.querySelector('[data-feature="clipVault"]')?.checked !== true;
    [cvNum, cvReset].forEach((el) => {
      if (el) el.disabled = off;
    });
    cvNum?.closest(".settings-item")?.classList.toggle("is-locked", off);
  }

  function clipVaultKindCount(vault, kind) {
    return Array.isArray(vault?.[kind]) ? vault[kind].length : 0;
  }

  function formatCvCount(value) {
    return Math.max(0, Number(value) || 0).toLocaleString("ko-KR");
  }

  function updateCvLimitStatus(limit, vault) {
    const favCount = clipVaultKindCount(vault, "fav");
    const likeCount = clipVaultKindCount(vault, "like");
    const usage = `현재 사용량 · 즐겨찾기 ${formatCvCount(favCount)} / ${formatCvCount(limit)}개 · 기록된 좋아요 ${formatCvCount(likeCount)} / ${formatCvCount(limit)}개`;
    if (cvUsage) cvUsage.textContent = usage;
    if (!cvWarning) return;

    const fullKinds = [];
    const cautionKinds = [];
    [
      ["즐겨찾기", favCount],
      ["기록된 좋아요", likeCount],
    ].forEach(([label, count]) => {
      if (count >= limit) fullKinds.push(label);
      else if (count >= Math.ceil(limit * CV_LIMIT_CAUTION_RATIO)) {
        cautionKinds.push(label);
      }
    });

    let text = "";
    let level = "notice";
    if (fullKinds.length) {
      text = `${fullKinds.join("·")} 보관함이 설정한 최대 개수에 도달했습니다. 이후 추가되는 클립은 가장 오래된 항목부터 교체됩니다.`;
      level = "danger";
    } else if (cautionKinds.length) {
      text = `${cautionKinds.join("·")} 보관함이 최대 개수의 80% 이상입니다. 상한에 도달하면 새 항목을 위해 오래된 항목이 교체됩니다.`;
      level = "warning";
    } else if (limit >= CV_LARGE_LIMIT_NOTICE) {
      text = `20,000개 이상 보관하면 보관함 열기, 검색·정렬, 좋아요 가져오기와 설정 내보내기에 시간이 더 걸릴 수 있습니다.`;
    }
    cvWarning.hidden = !text;
    cvWarning.dataset.level = level;
    cvWarning.textContent = text;
  }

  function saveCvLimit(value) {
    const v = normalizeCvLimit(value);
    setCvLimitInputValue(v);
    updateCvLimitStatus(v, cvCurrentVault);
    try {
      cachedStorageSet({ [CLIP_VAULT_LIMIT_KEY]: v });
    } catch {}
  }

  cvNum?.addEventListener("input", () => {
    const next = formatCvLimitInput(cvNum.value, cvNum.selectionStart);
    cvNum.value = next.value;
    cvNum.setSelectionRange(next.selectionStart, next.selectionStart);
  });
  cvNum?.addEventListener("change", () => saveCvLimit(cvNum.value));
  cvReset?.addEventListener("click", () => saveCvLimit(CV_LIMIT_DEFAULT));
  document
    .querySelector('[data-feature="clipVault"]')
    ?.addEventListener("change", reflectCvAvailability);
  // 보관 개수는 설정 캐시(프리페치)에서 바로 채운다. 사용량은 보관함 전체(계정별 목록, 최대
  // 수만 개)를 읽어야 해서 늦게 오므로, 그동안 자리만 잡아 두고 뒤에 채운다. 예전에는 보관함을
  // 다 읽은 뒤에 개수 칸까지 함께 채워 탭을 열어도 칸이 한동안 비어 있었다.
  function showCvUsageLoading(limit) {
    if (cvUsage) {
      cvUsage.textContent = `현재 사용량 · 즐겨찾기 … / ${formatCvCount(limit)}개 · 기록된 좋아요 … / ${formatCvCount(limit)}개`;
    }
  }

  async function loadCvVaultUsage() {
    let limit = CV_LIMIT_DEFAULT;
    let vault = null;
    try {
      const data = await cachedStorageGet([
        CLIP_VAULT_LIMIT_KEY,
        CLIP_VAULT_ACTIVE_ACCOUNT_KEY,
      ]);
      limit = data?.[CLIP_VAULT_LIMIT_KEY];
      cvCurrentAccountId = normalizeCvAccountId(
        data?.[CLIP_VAULT_ACTIVE_ACCOUNT_KEY],
      );
    } catch {}
    const normalizedLimit = normalizeCvLimit(limit);
    setCvLimitInputValue(normalizedLimit);
    reflectCvAvailability();
    if (!cvCurrentVault) showCvUsageLoading(normalizedLimit);
    try {
      const accountKey = cvAccountStorageKey();
      if (accountKey) {
        const accountData = await chrome.storage.local.get(accountKey);
        vault = accountData?.[accountKey] || null;
      }
      if (!vault) {
        const legacyData = await chrome.storage.local.get(CLIP_VAULT_KEY);
        vault = legacyData?.[CLIP_VAULT_KEY] || null;
      }
    } catch {}
    cvCurrentVault = vault;
    // 보관함을 읽는 사이 개수를 바꿨으면 그 값을 쓴다.
    const latestLimit = normalizeCvLimit(
      storageCacheData?.[CLIP_VAULT_LIMIT_KEY] ?? limit,
    );
    updateCvLimitStatus(latestLimit, vault);
  }
  void loadCvVaultUsage();
  try {
    chrome.storage?.onChanged?.addListener((changes, area) => {
      const currentAccountKey = cvAccountStorageKey();
      if (
        area !== "local" ||
        (!changes[CLIP_VAULT_KEY] &&
          !changes[CLIP_VAULT_LIMIT_KEY] &&
          !changes[CLIP_VAULT_ACTIVE_ACCOUNT_KEY] &&
          !(currentAccountKey && changes[currentAccountKey]))
      ) {
        return;
      }
      if (changes[CLIP_VAULT_ACTIVE_ACCOUNT_KEY]) {
        void loadCvVaultUsage();
        return;
      }
      const limit = normalizeCvLimit(
        changes[CLIP_VAULT_LIMIT_KEY]?.newValue ??
          storageCacheData?.[CLIP_VAULT_LIMIT_KEY],
      );
      setCvLimitInputValue(limit);
      if (currentAccountKey && changes[currentAccountKey]) {
        cvCurrentVault = changes[currentAccountKey].newValue || null;
      } else if (changes[CLIP_VAULT_KEY]?.newValue !== undefined) {
        cvCurrentVault = changes[CLIP_VAULT_KEY].newValue;
      }
      updateCvLimitStatus(limit, cvCurrentVault);
    });
  } catch {}

  const CHAT_WORD_FILTER_KEY = "cheeseChatWordFilters";
  // 상한은 저장 용량이 아니라 성능 때문이다 — 채팅 1줄당 규칙 전체를 정규식 매칭하므로
  // 비용이 규칙 수에 선형으로 늘어난다. content.js 의 CHAT_WORD_FILTER_MAX 와 같은 값을
  // 유지해야 한다(한쪽만 올리면 저장은 되는데 적용은 안 되는 조용한 버그가 된다).
  const CWF_MAX = 2000;
  // 이 개수를 넘으면 채팅이 많은 방송에서 체감될 수 있다고 미리 알린다(차단은 안 함).
  const CWF_NOTICE_AT = 300;
  let chatWordFilters = [];
  const cwfInput = document.querySelector("[data-cwf-input]");
  const cwfRegex = document.querySelector("[data-cwf-regex]");
  const cwfAdd = document.querySelector("[data-cwf-add]");
  const cwfList = document.querySelector("[data-cwf-list]");
  const cwfError = document.querySelector("[data-cwf-error]");
  const cwfCount = document.querySelector("[data-cwf-count]");
  const cwfNotice = document.querySelector("[data-cwf-notice]");
  const cwfSearch = document.querySelector("[data-cwf-search]");
  const cwfSearchRow = document.querySelector("[data-cwf-search-row]");
  // 규칙이 이만큼 쌓이면 목록에서 찾기 어려워지므로 검색칸을 노출한다.
  const CWF_SEARCH_AT = 20;
  let cwfQuery = "";

  function cwfShowError(message) {
    if (!cwfError) return;
    cwfError.textContent = message || "";
    cwfError.hidden = !message;
  }

  // 규칙 개수와 성능 안내를 갱신한다. 안내는 '느려질 수 있다'는 고지일 뿐 추가를 막지
  // 않는다 — 실제 비용은 개수보다 패턴 모양(중첩 반복 등)에 더 크게 좌우된다.
  function cwfUpdateStatus() {
    const n = chatWordFilters.length;
    if (cwfCount) {
      cwfCount.textContent = `${n.toLocaleString("ko-KR")} / ${CWF_MAX.toLocaleString("ko-KR")}개`;
    }
    if (!cwfNotice) return;
    if (n >= CWF_MAX) {
      cwfNotice.textContent = `상한(${CWF_MAX.toLocaleString("ko-KR")}개)에 도달했습니다. 더 추가하려면 쓰지 않는 규칙을 먼저 지워주세요.`;
      cwfNotice.dataset.level = "danger";
      cwfNotice.hidden = false;
      return;
    }
    if (n >= CWF_NOTICE_AT) {
      cwfNotice.textContent = `규칙이 ${n.toLocaleString("ko-KR")}개입니다. 채팅 한 줄마다 규칙 전체를 검사하므로, 채팅이 빠른 방송에서는 느려질 수 있습니다. 복잡한 정규식일수록 영향이 큽니다.`;
      cwfNotice.dataset.level = "warn";
      cwfNotice.hidden = false;
      return;
    }
    cwfNotice.hidden = true;
  }

  function cwfRender() {
    cwfUpdateStatus();
    // 검색칸은 규칙이 충분히 쌓였을 때만 보인다. 숨길 때는 검색어도 비워, 다시 나타날 때
    // 예전 검색어로 걸러진 목록이 보이는 일을 막는다.
    if (cwfSearchRow) {
      const showSearch = chatWordFilters.length >= CWF_SEARCH_AT;
      cwfSearchRow.hidden = !showSearch;
      if (!showSearch && cwfQuery) {
        cwfQuery = "";
        if (cwfSearch) cwfSearch.value = "";
      }
    }
    if (!cwfList) return;
    if (!chatWordFilters.length) {
      cwfList.innerHTML = `<li class="settings-word-filter-empty">등록된 규칙이 없습니다.</li>`;
      return;
    }
    const q = cwfQuery.toLowerCase();
    // ⚠ data-cwf-remove 는 chatWordFilters 의 '원본 인덱스'다. 검색으로 걸러 그릴 때
    // 보이는 순번을 쓰면 엉뚱한 규칙이 지워지므로 원본 인덱스를 그대로 유지한다.
    const rows = chatWordFilters
      .map((f, i) => ({ f, i }))
      .filter(({ f }) => !q || f.pattern.toLowerCase().includes(q));
    if (!rows.length) {
      cwfList.innerHTML = `<li class="settings-word-filter-empty">검색 결과가 없습니다.</li>`;
      return;
    }
    cwfList.innerHTML = rows
      .map(
        ({ f, i }) =>
          `<li class="settings-word-filter-item">` +
          `<span class="settings-word-filter-kind">${f.regex ? ".*" : "가나"}</span>` +
          `<span class="settings-word-filter-pattern">${escapeHtml(f.pattern)}</span>` +
          `<button type="button" data-cwf-remove="${i}" aria-label="삭제">×</button>` +
          `</li>`,
      )
      .join("");
  }

  function cwfSave() {
    try {
      cachedStorageSet({ [CHAT_WORD_FILTER_KEY]: chatWordFilters });
    } catch {}
  }

  function cwfAddCurrent() {
    const pattern = String(cwfInput?.value || "").trim();
    if (!pattern) return;
    const isRegex = cwfRegex?.checked === true;
    if (isRegex) {
      // 잘못된 정규식은 저장하지 않는다 — 런타임에서 조용히 무시되면 원인을 알기 어렵다.
      try {
        new RegExp(pattern);
      } catch (error) {
        cwfShowError(
          `정규식이 올바르지 않습니다: ${error instanceof Error ? error.message : error}`,
        );
        return;
      }
    }
    if (chatWordFilters.length >= CWF_MAX) {
      cwfShowError(
        `규칙은 최대 ${CWF_MAX.toLocaleString("ko-KR")}개까지 등록할 수 있습니다.`,
      );
      return;
    }
    const dup = chatWordFilters.some(
      (f) => f.pattern === pattern && f.regex === isRegex,
    );
    if (dup) {
      cwfShowError("이미 등록된 규칙입니다.");
      return;
    }
    chatWordFilters.push({ pattern, regex: isRegex });
    cwfShowError("");
    if (cwfInput) cwfInput.value = "";
    cwfRender();
    cwfSave();
  }

  cwfSearch?.addEventListener("input", () => {
    cwfQuery = String(cwfSearch.value || "").trim();
    cwfRender();
  });

  cwfAdd?.addEventListener("click", cwfAddCurrent);
  cwfInput?.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    // ⚠ 한글 입력 중(조합 중)의 Enter 는 '글자 확정'이지 '추가'가 아니다. 이걸 거르지
    // 않으면 "ㅋㅋㅋ" 확정 Enter 로 한 번, 이어진 Enter 로 남은 조각이 또 추가된다.
    // keyCode 229 는 구형 브라우저·IME 폴백.
    if (e.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    cwfAddCurrent();
  });
  cwfList?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-cwf-remove]");
    if (!btn) return;
    const i = Number(btn.dataset.cwfRemove);
    if (!Number.isInteger(i)) return;
    chatWordFilters.splice(i, 1);
    cwfShowError("");
    cwfRender();
    cwfSave();
  });
  (async () => {
    try {
      const data = await cachedStorageGet(CHAT_WORD_FILTER_KEY);
      const list = data?.[CHAT_WORD_FILTER_KEY];
      chatWordFilters = Array.isArray(list)
        ? list
            .map((f) => ({
              pattern: String(f?.pattern ?? "").trim(),
              regex: f?.regex === true,
            }))
            .filter((f) => f.pattern)
        : [];
    } catch {
      chatWordFilters = [];
    }
    cwfRender();
  })();

  // ── 채팅 시간 글자 크기(메시지 글자 대비 %, 70~130, 기본 85) ─────────────────
  // 슬라이더와 숫자 입력이 같은 값을 공유한다. content.js 가 CSS 변수로 내려 채팅 폰트
  // 크기 배율과 곱한다. 채팅 시간 표시가 꺼져 있으면 잠근다(reflectChatTimeFormatAvailability).
  const CHAT_TIME_SIZE_KEY = "cheeseChatTimeSize";
  const CHAT_TIME_SIZE_DEFAULT = 85;
  const chatTimeSizeRange = document.querySelector("[data-chat-time-size]");
  const chatTimeSizeNum = document.querySelector("[data-chat-time-size-num]");
  const chatTimeSizeReset = document.querySelector("[data-chat-time-size-reset]");

  function normalizeChatTimeSize(value) {
    if (value == null || value === "") return CHAT_TIME_SIZE_DEFAULT;
    const n = Number(value);
    if (!Number.isFinite(n)) return CHAT_TIME_SIZE_DEFAULT;
    return Math.min(130, Math.max(70, Math.round(n / 5) * 5));
  }

  function reflectChatTimeSize(value) {
    const v = normalizeChatTimeSize(value);
    if (chatTimeSizeRange) chatTimeSizeRange.value = String(v);
    if (chatTimeSizeNum) chatTimeSizeNum.value = String(v);
  }

  function saveChatTimeSize(value) {
    const v = normalizeChatTimeSize(value);
    reflectChatTimeSize(v);
    try {
      cachedStorageSet({ [CHAT_TIME_SIZE_KEY]: v });
    } catch {}
  }

  chatTimeSizeRange?.addEventListener("input", () => saveChatTimeSize(chatTimeSizeRange.value));
  chatTimeSizeNum?.addEventListener("change", () => saveChatTimeSize(chatTimeSizeNum.value));
  chatTimeSizeReset?.addEventListener("click", () => saveChatTimeSize(CHAT_TIME_SIZE_DEFAULT));
  (async () => {
    let v = CHAT_TIME_SIZE_DEFAULT;
    try {
      const data = await cachedStorageGet(CHAT_TIME_SIZE_KEY);
      if (data?.[CHAT_TIME_SIZE_KEY] != null) v = data[CHAT_TIME_SIZE_KEY];
    } catch {}
    reflectChatTimeSize(v);
  })();

  // ── 되감기 바 위치(px, 기본 60) ───────────────────────────────────────────
  // 슬라이더와 숫자 입력이 같은 값을 공유한다. 되감기 바 표시가 꺼져 있으면 잠근다.
  const LIVE_SEEK_BAR_BOTTOM_KEY = "cheeseLiveSeekBarBottom";
  const LSB_BOTTOM_DEFAULT = 60;
  const LSB_BOTTOM_MIN = 35;
  const LSB_BOTTOM_MAX = 445;
  const lsbRange = document.querySelector("[data-live-seek-bar-bottom]");
  const lsbNum = document.querySelector("[data-live-seek-bar-bottom-num]");
  const lsbReset = document.querySelector("[data-live-seek-bar-bottom-reset]");
  const lsbItem = document.querySelector("[data-live-seek-bar-bottom-item]");

  function normalizeLsbBottom(value) {
    // ⚠ null/"" 은 Number() 가 0 으로 바꿔 버려 min(35)로 눌린다. 미설정은 기본값으로.
    if (value == null || value === "") return LSB_BOTTOM_DEFAULT;
    const n = Math.round(Number(value));
    if (!Number.isFinite(n)) return LSB_BOTTOM_DEFAULT;
    return Math.min(LSB_BOTTOM_MAX, Math.max(LSB_BOTTOM_MIN, n));
  }

  function reflectLsbBottom(value) {
    const v = normalizeLsbBottom(value);
    if (lsbRange) lsbRange.value = String(v);
    if (lsbNum) lsbNum.value = String(v);
  }

  // 되감기 바가 꺼져 있으면 위치를 바꿀 이유가 없다 — 채팅 시간/형식과 같은 방식.
  function reflectLsbAvailability() {
    // ⚠ loadLiveSeekBar()(위쪽)도 이 함수를 부른다. 그 시점엔 아래 const 들이 아직
    // 초기화 전일 수 있어(TDZ) 캡처 변수 대신 DOM 에서 직접 찾는다.
    const off =
      document.querySelector("[data-live-seek-bar]")?.checked !== true;
    [
      "[data-live-seek-bar-bottom]",
      "[data-live-seek-bar-bottom-num]",
      "[data-live-seek-bar-bottom-reset]",
    ].forEach((sel) => {
      const el = document.querySelector(sel);
      if (el) el.disabled = off;
    });
    document
      .querySelector("[data-live-seek-bar-bottom-item]")
      ?.classList.toggle("is-locked", off);
  }

  function saveLsbBottom(value) {
    const v = normalizeLsbBottom(value);
    reflectLsbBottom(v);
    try {
      cachedStorageSet({ [LIVE_SEEK_BAR_BOTTOM_KEY]: v });
    } catch {}
  }

  lsbRange?.addEventListener("input", () => saveLsbBottom(lsbRange.value));
  lsbNum?.addEventListener("change", () => saveLsbBottom(lsbNum.value));
  lsbReset?.addEventListener("click", () => saveLsbBottom(LSB_BOTTOM_DEFAULT));
  liveSeekBarInput?.addEventListener("change", reflectLsbAvailability);
  (async () => {
    let v = LSB_BOTTOM_DEFAULT;
    try {
      const data = await cachedStorageGet(LIVE_SEEK_BAR_BOTTOM_KEY);
      if (data?.[LIVE_SEEK_BAR_BOTTOM_KEY] != null) {
        v = data[LIVE_SEEK_BAR_BOTTOM_KEY];
      }
    } catch {}
    reflectLsbBottom(v);
    reflectLsbAvailability();
  })();

  // ── 멀티뷰 라이브 따라잡기 기준 시간(초, 2~8, 기본 8) ────────────────────
  // 시청 화면이 같은 범위로 다시 자른다(multiviewSync catchUpLimit). 따라잡기가 꺼져 있으면 잠근다.
  const MULTIVIEW_CATCH_UP_LIMIT_KEY = "cheeseMultiviewLiveCatchUpLimit";
  const CATCH_UP_LIMIT_DEFAULT = 8;
  const CATCH_UP_LIMIT_MIN = 2;
  const CATCH_UP_LIMIT_MAX = 8;
  const catchUpLimitRange = document.querySelector("[data-multiview-live-catch-up-limit]");
  const catchUpLimitNum = document.querySelector("[data-multiview-live-catch-up-limit-num]");
  const catchUpLimitReset = document.querySelector(
    "[data-multiview-live-catch-up-limit-reset]",
  );

  function normalizeCatchUpLimit(value) {
    if (value == null || value === "") return CATCH_UP_LIMIT_DEFAULT;
    const n = Math.round(Number(value));
    if (!Number.isFinite(n)) return CATCH_UP_LIMIT_DEFAULT;
    return Math.min(CATCH_UP_LIMIT_MAX, Math.max(CATCH_UP_LIMIT_MIN, n));
  }

  function reflectCatchUpLimit(value) {
    const v = normalizeCatchUpLimit(value);
    if (catchUpLimitRange) catchUpLimitRange.value = String(v);
    if (catchUpLimitNum) catchUpLimitNum.value = String(v);
  }

  function reflectCatchUpLimitAvailability() {
    const off =
      document.querySelector("[data-multiview-live-catch-up]")?.checked !== true;
    [catchUpLimitRange, catchUpLimitNum, catchUpLimitReset].forEach((el) => {
      if (el) el.disabled = off;
    });
    document
      .querySelector("[data-multiview-live-catch-up-limit-item]")
      ?.classList.toggle("is-locked", off);
  }

  function saveCatchUpLimit(value) {
    const v = normalizeCatchUpLimit(value);
    reflectCatchUpLimit(v);
    try {
      cachedStorageSet({ [MULTIVIEW_CATCH_UP_LIMIT_KEY]: v });
    } catch {}
  }

  catchUpLimitRange?.addEventListener("input", () =>
    saveCatchUpLimit(catchUpLimitRange.value));
  catchUpLimitNum?.addEventListener("change", () =>
    saveCatchUpLimit(catchUpLimitNum.value));
  catchUpLimitReset?.addEventListener("click", () =>
    saveCatchUpLimit(CATCH_UP_LIMIT_DEFAULT));
  document
    .querySelector("[data-multiview-live-catch-up]")
    ?.addEventListener("change", reflectCatchUpLimitAvailability);
  (async () => {
    let v = CATCH_UP_LIMIT_DEFAULT;
    let on = true;
    try {
      const data = await cachedStorageGet([
        MULTIVIEW_CATCH_UP_LIMIT_KEY,
        "cheeseMultiviewLiveCatchUp",
      ]);
      if (data?.[MULTIVIEW_CATCH_UP_LIMIT_KEY] != null) v = data[MULTIVIEW_CATCH_UP_LIMIT_KEY];
      on = data?.cheeseMultiviewLiveCatchUp !== false;
    } catch {}
    reflectCatchUpLimit(v);
    // 스위치 값은 아래 공용 바인딩이 비동기로 채운다. 그보다 먼저 끝나도 잠금이 맞게 저장값을 쓴다.
    [catchUpLimitRange, catchUpLimitNum, catchUpLimitReset].forEach((el) => {
      if (el) el.disabled = !on;
    });
    document
      .querySelector("[data-multiview-live-catch-up-limit-item]")
      ?.classList.toggle("is-locked", !on);
  })();

  // ── 볼륨/게인 % 표시(전역, 기본 ON) ───────────────────────────────────────
  // 체크=표시. 미설정 시 ON. 각각 독립.
  function bindPctToggle(selector, key) {
    const input = document.querySelector(selector);
    if (!input) return;
    (async () => {
      let on = true;
      try {
        const d = await cachedStorageGet(key);
        on = d?.[key] !== false;
      } catch {}
      input.checked = on;
    })();
    input.addEventListener("change", () => {
      try {
        cachedStorageSet({ [key]: input.checked });
      } catch {}
    });
  }
  bindPctToggle("[data-volume-pct]", "cheeseVolumePct");
  bindPctToggle("[data-gain-pct]", "cheeseGainPct");

  // ── 휠로 볼륨 조절(전역, 기본 OFF) ────────────────────────────────────────
  const WHEEL_VOLUME_KEY = "cheeseWheelVolume";
  const WHEEL_VOLUME_RIGHTCLICK_KEY = "cheeseWheelVolumeRightClick";
  const wheelVolumeInput = document.querySelector("[data-wheel-volume]");
  const wheelVolumeRcInput = document.querySelector(
    "[data-wheel-volume-rightclick]",
  );
  const wheelVolumeScopeGroup = document.querySelector(
    "[data-wheel-volume-scope]",
  );

  function reflectWheelVolumeDependencies() {
    const disabled = !wheelVolumeInput?.checked;
    if (wheelVolumeRcInput) {
      wheelVolumeRcInput.disabled = disabled;
      wheelVolumeRcInput
        .closest(".settings-item")
        ?.classList.toggle("is-locked", disabled);
    }
    if (wheelVolumeScopeGroup) {
      wheelVolumeScopeGroup.setAttribute("aria-disabled", String(disabled));
      wheelVolumeScopeGroup
        .closest(".settings-item")
        ?.classList.toggle("is-locked", disabled);
      wheelVolumeScopeGroup.querySelectorAll("button").forEach((button) => {
        button.disabled = disabled;
      });
    }
  }

  reflectWheelVolumeDependencies();
  if (wheelVolumeInput) {
    (async () => {
      let on = false; // 기본 꺼짐
      try {
        const d = await cachedStorageGet(WHEEL_VOLUME_KEY);
        on = d?.[WHEEL_VOLUME_KEY] === true;
      } catch {}
      wheelVolumeInput.checked = on;
      reflectWheelVolumeDependencies();
    })();
    wheelVolumeInput.addEventListener("change", () => {
      reflectWheelVolumeDependencies();
      try {
        cachedStorageSet({ [WHEEL_VOLUME_KEY]: wheelVolumeInput.checked });
      } catch {}
    });
  }
  // 우클릭 중에만 휠 볼륨 조절(기본 OFF).
  if (wheelVolumeRcInput) {
    (async () => {
      let on = false;
      try {
        const d = await cachedStorageGet(WHEEL_VOLUME_RIGHTCLICK_KEY);
        on = d?.[WHEEL_VOLUME_RIGHTCLICK_KEY] === true;
      } catch {}
      wheelVolumeRcInput.checked = on;
    })();
    wheelVolumeRcInput.addEventListener("change", () => {
      try {
        cachedStorageSet({
          [WHEEL_VOLUME_RIGHTCLICK_KEY]: wheelVolumeRcInput.checked,
        });
      } catch {}
    });
  }
  // 휠이 먹히는 곳(영상 위/버튼 위/둘 다). bindStringSegmented 는 함수 선언이라
  // 아래에 정의돼 있어도 호이스팅되어 여기서 쓸 수 있다.
  bindStringSegmented(
    wheelVolumeScopeGroup,
    "wheel-volume-scope-value",
    "cheeseWheelVolumeScope",
    ["video", "button", "both"],
    "video",
  );
  // 조작 화면 피드백 오버레이(전역, 기본 ON).
  const ACTION_OVERLAY_KEY = "cheeseActionOverlay";
  const actionOverlayInput = document.querySelector("[data-action-overlay]");
  if (actionOverlayInput) {
    (async () => {
      let on = true; // 기본 켜짐
      try {
        const d = await cachedStorageGet(ACTION_OVERLAY_KEY);
        on = d?.[ACTION_OVERLAY_KEY] !== false;
      } catch {}
      actionOverlayInput.checked = on;
    })();
    actionOverlayInput.addEventListener("change", () => {
      try {
        cachedStorageSet({ [ACTION_OVERLAY_KEY]: actionOverlayInput.checked });
      } catch {}
    });
  }

  // ── 조작 OSD 종류별 표시/위치(볼륨/되감기/앞으로) ──────────────────────────
  const ACTION_OVERLAY_POS_KEY = "cheeseActionOverlayPos";
  const OSD_POS_DEFAULT = {
    volume: { on: true, x: 50, y: 50 },
    rewind: { on: true, x: 30, y: 50 },
    forward: { on: true, x: 70, y: 50 },
  };
  const osdPos = JSON.parse(JSON.stringify(OSD_POS_DEFAULT)); // 현재 상태(로드 후 갱신)
  const clampPct = (n) =>
    Math.min(100, Math.max(0, Math.round(Number(n) || 0)));
  function saveOsdPos() {
    try {
      cachedStorageSet({ [ACTION_OVERLAY_POS_KEY]: osdPos });
    } catch {}
  }
  function reflectOsd(kind, axis) {
    const v = osdPos[kind][axis];
    const range = document.querySelector(`[data-osd="${kind}-${axis}"]`);
    const num = document.querySelector(`[data-osd-num="${kind}-${axis}"]`);
    if (range) range.value = String(v);
    if (num) num.value = String(v);
  }
  function bindOsdKind(kind) {
    // on/off 토글
    const onInput = document.querySelector(`[data-osd-on="${kind}"]`);
    if (onInput) {
      onInput.checked = osdPos[kind].on;
      onInput.addEventListener("change", () => {
        osdPos[kind].on = onInput.checked;
        saveOsdPos();
      });
    }
    // x/y 슬라이더 ↔ 숫자 동기화
    for (const axis of ["x", "y"]) {
      reflectOsd(kind, axis);
      const range = document.querySelector(`[data-osd="${kind}-${axis}"]`);
      const num = document.querySelector(`[data-osd-num="${kind}-${axis}"]`);
      const commit = (val) => {
        osdPos[kind][axis] = clampPct(val);
        reflectOsd(kind, axis);
        saveOsdPos();
      };
      range?.addEventListener("input", () => commit(range.value));
      num?.addEventListener("change", () => commit(num.value));
      num?.addEventListener("blur", () => commit(num.value));
    }
    // 초기화: 이 종류만 기본 위치(x/y)로 되돌린다(on/off 는 유지).
    const resetBtn = document.querySelector(`[data-osd-reset="${kind}"]`);
    resetBtn?.addEventListener("click", () => {
      osdPos[kind].x = OSD_POS_DEFAULT[kind].x;
      osdPos[kind].y = OSD_POS_DEFAULT[kind].y;
      reflectOsd(kind, "x");
      reflectOsd(kind, "y");
      saveOsdPos();
    });
  }
  (async () => {
    try {
      const d = await cachedStorageGet(ACTION_OVERLAY_POS_KEY);
      const saved = d?.[ACTION_OVERLAY_POS_KEY];
      if (saved && typeof saved === "object") {
        for (const kind of ["volume", "rewind", "forward"]) {
          const s = saved[kind];
          if (s && typeof s === "object") {
            if (typeof s.on === "boolean") osdPos[kind].on = s.on;
            if (Number.isFinite(Number(s.x))) osdPos[kind].x = clampPct(s.x);
            if (Number.isFinite(Number(s.y))) osdPos[kind].y = clampPct(s.y);
          }
        }
      }
    } catch {}
    ["volume", "rewind", "forward"].forEach(bindOsdKind);
  })();
  // 휠 볼륨 조절 간격(1~10%, 기본 5).
  const WHEEL_VOLUME_STEP_KEY = "cheeseWheelVolumeStep";
  const wheelVolumeStepInput = document.querySelector(
    "[data-wheel-volume-step]",
  );
  function clampWheelVolumeStep(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return 5;
    return Math.min(10, Math.max(1, Math.round(n)));
  }
  if (wheelVolumeStepInput) {
    (async () => {
      try {
        const d = await cachedStorageGet(WHEEL_VOLUME_STEP_KEY);
        wheelVolumeStepInput.value = String(
          clampWheelVolumeStep(d?.[WHEEL_VOLUME_STEP_KEY] ?? 5),
        );
      } catch {
        wheelVolumeStepInput.value = "5";
      }
    })();
    const save = () => {
      const v = clampWheelVolumeStep(wheelVolumeStepInput.value);
      wheelVolumeStepInput.value = String(v); // 범위 밖 입력 보정
      try {
        cachedStorageSet({ [WHEEL_VOLUME_STEP_KEY]: v });
      } catch {}
    };
    wheelVolumeStepInput.addEventListener("change", save);
    wheelVolumeStepInput.addEventListener("blur", save);
  }

  // ── 전역 기본값 재방문 동작(global=전역값 우선 | channel=직접 선택 우선) ─────
  const mixerGlobalDefaultModeGroup = document.querySelector(
    "[data-mixer-global-default-mode]",
  );
  if (mixerGlobalDefaultModeGroup) {
    const MODE_KEY = "cheeseMixerGlobalDefaultMode";
    const modeButtons = Array.from(
      mixerGlobalDefaultModeGroup.querySelectorAll("[data-mode-value]"),
    );
    function reflectMode(mode) {
      const v = mode === "channel" ? "channel" : "global";
      modeButtons.forEach((btn) => {
        const active = btn.dataset.modeValue === v;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-checked", String(active));
      });
    }
    (async () => {
      let mode = "global"; // 기본: 전역값 우선
      try {
        const d = await cachedStorageGet(MODE_KEY);
        if (d?.[MODE_KEY] === "channel") mode = "channel";
      } catch {}
      reflectMode(mode);
    })();
    modeButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const mode = btn.dataset.modeValue === "channel" ? "channel" : "global";
        reflectMode(mode);
        try {
          cachedStorageSet({ [MODE_KEY]: mode });
        } catch {}
      });
    });
  }

  // ── 전역 게인 기본값 재방문 동작 ─────────────────────────────────────────
  const mixerGlobalGainDefaultModeGroup = document.querySelector(
    "[data-mixer-global-gain-default-mode]",
  );
  if (mixerGlobalGainDefaultModeGroup) {
    const modeButtons = Array.from(
      mixerGlobalGainDefaultModeGroup.querySelectorAll(
        "[data-gain-mode-value]",
      ),
    );
    function reflectGlobalGainMode(mode) {
      const value = mode === "channel" ? "channel" : "global";
      modeButtons.forEach((button) => {
        const active = button.dataset.gainModeValue === value;
        button.classList.toggle("is-active", active);
        button.setAttribute("aria-checked", String(active));
      });
    }
    (async () => {
      let mode = "global";
      try {
        const data = await cachedStorageGet(
          MIXER_GLOBAL_GAIN_DEFAULT_MODE_KEY,
        );
        if (data?.[MIXER_GLOBAL_GAIN_DEFAULT_MODE_KEY] === "channel") {
          mode = "channel";
        }
      } catch {}
      reflectGlobalGainMode(mode);
    })();
    modeButtons.forEach((button) => {
      button.addEventListener("click", () => {
        const mode =
          button.dataset.gainModeValue === "channel" ? "channel" : "global";
        reflectGlobalGainMode(mode);
        try {
          cachedStorageSet({ [MIXER_GLOBAL_GAIN_DEFAULT_MODE_KEY]: mode });
        } catch {}
      });
    });
  }

  // ── 팝업 플레이어(사이드바 채널 드래그 → 떠 있는 창) ──────────────────────
  const popupPlayerInput = document.querySelector("[data-popup-player]");
  if (popupPlayerInput) {
    const KEY = "cheesePopupPlayer";
    (async () => {
      let on = false; // 기본 OFF
      try {
        const d = await cachedStorageGet(KEY);
        on = d?.[KEY] === true;
      } catch {}
      popupPlayerInput.checked = on;
    })();
    popupPlayerInput.addEventListener("change", () => {
      try {
        cachedStorageSet({ [KEY]: popupPlayerInput.checked });
      } catch {}
    });
  }

  const popupPlayerAudioGroup = document.querySelector(
    "[data-popup-player-audio]",
  );
  if (popupPlayerAudioGroup) {
    const AUDIO_KEY = "cheesePopupPlayerAudio";
    const MODES = ["mute", "first", "all"];
    const audioButtons = Array.from(
      popupPlayerAudioGroup.querySelectorAll("[data-mode-value]"),
    );
    function reflectPopupAudio(mode) {
      const v = MODES.includes(mode) ? mode : "first";
      audioButtons.forEach((btn) => {
        const active = btn.dataset.modeValue === v;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-checked", String(active));
      });
    }
    (async () => {
      let mode = "first"; // 기본: 첫 팝업만 소리
      try {
        const d = await cachedStorageGet(AUDIO_KEY);
        if (MODES.includes(d?.[AUDIO_KEY])) mode = d[AUDIO_KEY];
      } catch {}
      reflectPopupAudio(mode);
    })();
    audioButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const mode = MODES.includes(btn.dataset.modeValue)
          ? btn.dataset.modeValue
          : "first";
        reflectPopupAudio(mode);
        try {
          cachedStorageSet({ [AUDIO_KEY]: mode });
        } catch {}
      });
    });
  }

  const popupPlayerSizeGroup = document.querySelector(
    "[data-popup-player-size]",
  );
  if (popupPlayerSizeGroup) {
    const SIZE_KEY = "cheesePopupPlayerSize";
    const W_KEY = "cheesePopupPlayerSizeW";
    const H_KEY = "cheesePopupPlayerSizeH";
    const SIZES = ["400", "510", "640", "800", "custom"];
    const sizeButtons = Array.from(
      popupPlayerSizeGroup.querySelectorAll("[data-mode-value]"),
    );
    const customRow = document.querySelector("[data-popup-player-size-custom]");
    const wInput = document.querySelector("[data-popup-player-size-w]");
    const hInput = document.querySelector("[data-popup-player-size-h]");
    const clampPx = (v) => {
      const n = Math.round(Number(v));
      if (!Number.isFinite(n)) return 510;
      return Math.min(2000, Math.max(240, n));
    };
    function reflectPopupSize(size) {
      const v = SIZES.includes(String(size)) ? String(size) : "510";
      sizeButtons.forEach((btn) => {
        const active = btn.dataset.modeValue === v;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-checked", String(active));
      });
      // '직접 지정'일 때만 가로·세로 입력을 보여준다.
      if (customRow) customRow.hidden = v !== "custom";
    }
    (async () => {
      let size = "510";
      try {
        const d = await cachedStorageGet([SIZE_KEY, W_KEY, H_KEY]);
        if (SIZES.includes(String(d?.[SIZE_KEY]))) size = String(d[SIZE_KEY]);
        if (wInput) wInput.value = String(clampPx(d?.[W_KEY] ?? 510));
        if (hInput) hInput.value = String(clampPx(d?.[H_KEY] ?? 510));
      } catch {}
      reflectPopupSize(size);
    })();
    sizeButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const size = SIZES.includes(btn.dataset.modeValue)
          ? btn.dataset.modeValue
          : "510";
        reflectPopupSize(size);
        try {
          cachedStorageSet({
            [SIZE_KEY]: size === "custom" ? "custom" : Number(size),
          });
        } catch {}
      });
    });
    const commitPx = (input, key) => {
      if (!input) return;
      const save = () => {
        const px = clampPx(input.value);
        input.value = String(px);
        try {
          cachedStorageSet({ [key]: px });
        } catch {}
      };
      input.addEventListener("change", save);
      input.addEventListener("blur", save);
    };
    commitPx(wInput, W_KEY);
    commitPx(hInput, H_KEY);
  }

  const popupPlayerStartWithoutChatInput = document.querySelector(
    "[data-popup-player-start-without-chat]",
  );
  const popupPlayerStartWithoutChat16x9Input = document.querySelector(
    "[data-popup-player-start-without-chat-16-9]",
  );

  function reflectPopupPlayerStartWithoutChatDependencies() {
    const disabled = !popupPlayerStartWithoutChatInput?.checked;
    if (!popupPlayerStartWithoutChat16x9Input) return;
    popupPlayerStartWithoutChat16x9Input.disabled = disabled;
    popupPlayerStartWithoutChat16x9Input
      .closest(".settings-item")
      ?.classList.toggle("is-locked", disabled);
  }

  reflectPopupPlayerStartWithoutChatDependencies();

  // 팝업 플레이어의 나머지 체크박스들. [셀렉터, 키, 기본 ON 여부].
  // 좁은 창을 고려해 자주 쓰는 버튼만 기본 ON, 나머지는 기본 OFF.
  [
    ["[data-player-disable-hidden]", "cheesePlayerDisableHidden", true],
    ["[data-popup-player-wide]", "cheesePopupPlayerWide", true],
    [
      "[data-popup-player-start-without-chat]",
      "cheesePopupPlayerStartWithoutChat",
      false,
    ],
    [
      "[data-popup-player-start-without-chat-16-9]",
      "cheesePopupPlayerStartWithoutChat16x9",
      false,
    ],
    ["[data-popup-player-scroll]", "cheesePopupPlayerScroll", false],
    // 팝업 창이 좁아 기본으로는 오디오 믹서 하나만 둔다.
    ["[data-popup-player-btn-mixer]", "cheesePopupPlayerBtnMixer", true],
    ["[data-popup-player-btn-filter]", "cheesePopupPlayerBtnFilter", false],
    ["[data-popup-player-btn-sync]", "cheesePopupPlayerBtnSync", false],
    ["[data-popup-player-seekbar]", "cheesePopupPlayerSeekBar", false],
    ["[data-popup-player-btn-stats]", "cheesePopupPlayerBtnStats", false],
    [
      "[data-popup-player-btn-screenshot]",
      "cheesePopupPlayerBtnScreenshot",
      false,
    ],
    ["[data-popup-player-btn-rewind]", "cheesePopupPlayerBtnRewind", false],
    ["[data-popup-player-btn-forward]", "cheesePopupPlayerBtnForward", false],
    ["[data-popup-player-maxq]", "cheesePopupPlayerMaxQuality", false],
    [
      "[data-popup-player-disable-hidden]",
      "cheesePopupPlayerDisableHidden",
      false,
    ],
    // 멀티뷰 버튼. 팝업 플레이어와 키를 따로 둬 서로 영향을 주지 않는다.
    // 칸이 작아 기본은 오디오 믹서 하나만 켠다.
    ["[data-multiview-btn-mixer]", "cheeseMultiviewBtnMixer", true],
    ["[data-multiview-btn-filter]", "cheeseMultiviewBtnFilter", false],
    ["[data-multiview-btn-sync]", "cheeseMultiviewBtnSync", false],
    ["[data-multiview-seekbar]", "cheeseMultiviewSeekBar", false],
    ["[data-multiview-btn-stats]", "cheeseMultiviewBtnStats", false],
    ["[data-multiview-btn-screenshot]", "cheeseMultiviewBtnScreenshot", false],
    ["[data-multiview-btn-rewind]", "cheeseMultiviewBtnRewind", false],
    ["[data-multiview-btn-forward]", "cheeseMultiviewBtnForward", false],
    ["[data-multiview-disable-hidden]", "cheeseMultiviewDisableHidden", false],
    ["[data-multiview-vod-speed]", "cheeseMultiviewVodSpeedButton", false],
    ["[data-vod-speed-panel]", "cheeseVodSpeedPanel", true],
    ["[data-vod-speed-remember]", "cheeseVodSpeedRemember", false],
    ["[data-multiview-vod-timestamps]", "cheeseMultiviewVodTimestamps", false],
    ["[data-multiview-vod-my-chat]", "cheeseMultiviewVodMyChat", false],
    ["[data-multiview-vod-chat-graph]", "cheeseMultiviewVodChatGraph", false],
    ["[data-multiview-vod-role-chat]", "cheeseMultiviewVodRoleChat", false],
    ["[data-multiview-badge-chat-hide-empty-button]", "cheeseMultiviewBadgeChatHideEmptyButton", false],
    // 멀티뷰 채팅 하이라이트 켜기(기본 켬). 모양·대상 역할은 공용 채팅 하이라이트(cheeseChatHighlight)를 따른다.
    ["[data-multiview-chat-highlight]", "cheeseMultiviewChatHighlight", true],
    ["[data-multiview-badge-chat]", "cheeseMultiviewBadgeChat", true],
    ["[data-multiview-badge-chat-hide-popup-background]", "cheeseMultiviewBadgeChatHidePopupBackground", false],
    ["[data-multiview-badge-chat-hide-popup-border]", "cheeseMultiviewBadgeChatHidePopupBorder", false],
    ["[data-multiview-badge-chat-hide-popup-time]", "cheeseMultiviewBadgeChatHidePopupTime", false],
    ["[data-multiview-badge-chat-role-badges-only]", "cheeseMultiviewBadgeChatRoleBadgesOnly", false],
    ["[data-multiview-badge-chat-keep-popup-open]", "cheeseMultiviewBadgeChatKeepPopupOpen", false],
    ["[data-multiview-badge-chat-pill-glow]", "cheeseMultiviewBadgeChatPillGlowEnabled", true],
    ["[data-multiview-badge-chat-compact-pill]", "cheeseMultiviewBadgeChatCompactPill", false],
    // 배지 채팅 모아보기: 라이브·다시보기 본 페이지(기본 끔)·새 채팅 토스트(기본 켬). multiviewBadgeChat.js 가 읽는다.
    ["[data-badge-chat-live]", "cheeseBadgeChatLive", false],
    ["[data-badge-chat-vod]", "cheeseBadgeChatVod", false],
    ["[data-badge-chat-toast]", "cheeseBadgeChatToast", false],
    ["[data-badge-chat-hide-empty-text]", "cheeseBadgeChatHideEmptyText", false],
    // 모아보기에서 채팅봇 빼기(기본 켬). 봇 목록은 공용 cheeseVodRoleChatBots.
    ["[data-badge-chat-exclude-bots]", "cheeseBadgeChatExcludeBots", true],
    ["[data-badge-chat-keep-session]", "cheeseBadgeChatKeepSession", true],
    // 채팅 더보기 메뉴의 '배지 채팅 모아보기' 줄(기본 켬). 안내 확인 기록(cheeseBadgeChatCoachSeen)은 넣지 않는다.
    ["[data-badge-chat-menu]", "cheeseBadgeChatMenu", true],
    ["[data-multiview-remember-quick-state]", "cheeseMultiviewRememberQuickState", false],
    ["[data-multiview-main-border]", "cheeseMultiviewMainBorder", true],
    // 멀티뷰 칸을 끌어 자리를 바꿔도 메인을 그대로 둔다(기본 꺼짐 = 메인 자리로 옮기면 메인이 바뀜).
    ["[data-multiview-keep-main]", "cheeseMultiviewKeepMainOnSwap", false],
    ["[data-multiview-log-power]", "cheeseMultiviewLogPower", true],
    ["[data-multiview-remember-setup-sort]", "cheeseMultiviewRememberSetupSort", true],
    ["[data-multiview-remember-setup-tab]", "cheeseMultiviewRememberSetupTab", true],
    ["[data-multiview-remember-setup-chosen]", "cheeseMultiviewRememberSetupChosen", true],
    ["[data-multiview-setup-preview]", "cheeseMultiviewSetupPreview", true],
    ["[data-multiview-sync-diagnostics-ui]", "cheeseMultiviewSyncDiagnosticsUi", false],
    ["[data-multiview-live-catch-up]", "cheeseMultiviewLiveCatchUp", true],
    ["[data-multiview-track-resize]", "cheeseMultiviewTrackResize", true],
    ["[data-following-live-auto-expand]", "cheeseFollowingLiveAutoExpand", false],
    // 팔로잉 화면 그룹 필터 칩(기본 켬). 고른 칩(cheeseFollowingGroupFilterSelected)은 content.js 가 저장.
    ["[data-following-group-filter]", "cheeseFollowingGroupFilter", true],
    // 팔로잉 채널 탭 정렬·상태(구독·알림) 칩(기본 켬).
    ["[data-following-channel-tools]", "cheeseFollowingChannelTools", true],
    // 팔로잉 라이브 탭 그룹별로 보기(기본 끔)와 보여 줄 구역(기본 켬).
    ["[data-following-live-sections]", "cheeseFollowingLiveSections", false],
    ["[data-following-live-section-fav]", "cheeseFollowingLiveSectionFav", true],
    ["[data-following-live-section-group]", "cheeseFollowingLiveSectionGroup", true],
    ["[data-following-live-section-subscribe]", "cheeseFollowingLiveSectionSubscribe", true],
    ["[data-following-live-section-tag]", "cheeseFollowingLiveSectionTag", true],
    ["[data-following-live-section-affinity]", "cheeseFollowingLiveSectionAffinity", true],
    // 채팅 프로필 팝업 다듬기. 접힘 상태(cheeseChatProfileMenuFolded)는 팝업의 머리 버튼이 저장한다.
    ["[data-chat-profile-follow-days]", "cheeseChatProfileFollowDays", false],
    ["[data-chat-profile-menu-fold]", "cheeseChatProfileMenuFold", false],
    ["[data-chat-profile-side]", "cheeseChatProfileSide", false],
    // 자동 따라잡기. 플레이어 버튼 우클릭 메뉴와 같은 키(content.js 가 열린 치지직 탭에 전한다).
    ["[data-live-auto-sync]", "cheeseAudioMixer.autoSync", false],
    // 통나무파워 상위 보유 팝업 높이를 표시 개수(최대 10)에 맞춘다(기본 꺼짐).
    ["[data-logpower-popup-auto-height]", "cheeseLogPowerPopupAutoHeight", false],
    // 사이드바 '편성표' 호버 팝오버(기본 꺼짐).
    ["[data-sidebar-schedule-popover]", "cheeseSidebarSchedulePopover", false],
    // 편성표 미리보기의 관심 채널 강조·'관심 채널만' 칩(기본 켬).
    ["[data-sidebar-schedule-highlight]", "cheeseSidebarScheduleHighlight", true],
  ].forEach(([sel, key, defaultOn]) => {
    const input = document.querySelector(sel);
    if (!input) return;
    (async () => {
      let on = defaultOn;
      try {
        const d = await cachedStorageGet(key);
        on = defaultOn ? d?.[key] !== false : d?.[key] === true;
      } catch {}
      input.checked = on;
      // 하위 옵션 잠금은 change 때만 다시 계산된다. 저장값을 늦게 채웠으니 지금 맞춘다
      // (안 맞추면 켜 둔 상위 옵션 아래 하위 옵션이 잠긴 채 흐리게 남는다).
      settingsDisclosures?.refresh?.();
      if (input === popupPlayerStartWithoutChatInput) {
        reflectPopupPlayerStartWithoutChatDependencies();
      }
    })();
    input.addEventListener("change", () => {
      if (input === popupPlayerStartWithoutChatInput) {
        reflectPopupPlayerStartWithoutChatDependencies();
      }
      try {
        cachedStorageSet({ [key]: input.checked });
      } catch {}
    });
  });

  // '배지 알림 버튼 표시'(기본 켬). 저장은 예전 숨김 키(cheeseMultiviewBadgeChatHidePillButton)에 반대로 한다 —
  // 라이브·다시보기·멀티뷰가 이 키를 읽고, 더 옛 키(cheeseMultiviewBadgeChatButton=false)도 숨김으로 본다.
  // '항상 펼침'은 버튼을 눌러 닫는 기능이라 버튼을 끄면 같이 끈다(반대로 켜면 버튼도 켠다).
  const badgeChatKeepOpenInput = document.querySelector(
    "[data-multiview-badge-chat-keep-popup-open]",
  );
  const badgeChatShowButtonInput = document.querySelector(
    "[data-multiview-badge-chat-show-pill-button]",
  );
  if (badgeChatShowButtonInput) {
    (async () => {
      let hidden = false;
      let keepOpen = false;
      try {
        const values = await cachedStorageGet([
          "cheeseMultiviewBadgeChatKeepPopupOpen",
          "cheeseMultiviewBadgeChatHidePillButton",
          "cheeseMultiviewBadgeChatButton",
        ]);
        hidden = values?.cheeseMultiviewBadgeChatHidePillButton === undefined
          ? values?.cheeseMultiviewBadgeChatButton === false
          : values.cheeseMultiviewBadgeChatHidePillButton === true;
        keepOpen = values?.cheeseMultiviewBadgeChatKeepPopupOpen === true;
      } catch {}
      badgeChatShowButtonInput.checked = !hidden;
      if (hidden && keepOpen && badgeChatKeepOpenInput) {
        badgeChatKeepOpenInput.checked = false;
        cachedStorageSet({ cheeseMultiviewBadgeChatKeepPopupOpen: false });
      }
      settingsDisclosures?.refresh?.();
    })();
    badgeChatShowButtonInput.addEventListener("change", () => {
      const show = badgeChatShowButtonInput.checked;
      cachedStorageSet({ cheeseMultiviewBadgeChatHidePillButton: !show });
      if (!show && badgeChatKeepOpenInput?.checked) {
        badgeChatKeepOpenInput.checked = false;
        cachedStorageSet({ cheeseMultiviewBadgeChatKeepPopupOpen: false });
      }
    });
    badgeChatKeepOpenInput?.addEventListener("change", () => {
      if (!badgeChatKeepOpenInput.checked || badgeChatShowButtonInput.checked) return;
      badgeChatShowButtonInput.checked = true;
      cachedStorageSet({ cheeseMultiviewBadgeChatHidePillButton: false });
    });
  }

  // 모아보기에서 뺄 닉네임(직접 고른 사람). 모아보기 카드의 '이 사람 빼기'로도 더해진다.
  const BADGE_EXCLUDED_USERS_KEY = "cheeseBadgeChatExcludedUsers";
  const badgeExcludeList = document.querySelector("[data-badge-chat-exclude-list]");
  const badgeExcludeInput = document.querySelector("[data-badge-chat-exclude-input]");
  const badgeExcludeAdd = document.querySelector("[data-badge-chat-exclude-add]");
  const badgeExcludeClear = document.querySelector("[data-badge-chat-exclude-clear]");
  let badgeExcludedUsers = [];
  // 공백·대소문자까지 같아야 같은 사람(multiviewBadgeChat.js 의 excludedUserKey 와 같다).
  const badgeExcludeKey = (name) => String(name || "").trim();
  function renderBadgeExcludedUsers() {
    if (!badgeExcludeList) return;
    if (badgeExcludeClear) badgeExcludeClear.disabled = !badgeExcludedUsers.length;
    if (!badgeExcludedUsers.length) {
      badgeExcludeList.innerHTML = '<p class="settings-memo-empty">뺀 사람이 없습니다.</p>';
      return;
    }
    badgeExcludeList.innerHTML = badgeExcludedUsers
      .map(
        (name, index) =>
          `<span class="settings-bot-chip">${escapeHtml(name)}` +
          `<button type="button" data-badge-chat-exclude-remove="${index}" ` +
          `aria-label="${escapeHtml(name)} 다시 모으기">✕</button></span>`,
      )
      .join("");
  }
  function saveBadgeExcludedUsers() {
    try {
      cachedStorageSet({ [BADGE_EXCLUDED_USERS_KEY]: badgeExcludedUsers });
    } catch {}
  }
  function addBadgeExcludedUser() {
    const name = badgeExcludeKey(badgeExcludeInput?.value).slice(0, 40);
    if (badgeExcludeInput) badgeExcludeInput.value = "";
    if (!name || badgeExcludedUsers.some((x) => badgeExcludeKey(x) === badgeExcludeKey(name))) return;
    if (badgeExcludedUsers.length >= 200) return;
    badgeExcludedUsers.push(name);
    renderBadgeExcludedUsers();
    saveBadgeExcludedUsers();
  }
  if (badgeExcludeList) {
    (async () => {
      try {
        const data = await cachedStorageGet(BADGE_EXCLUDED_USERS_KEY);
        const stored = data?.[BADGE_EXCLUDED_USERS_KEY];
        badgeExcludedUsers = Array.isArray(stored)
          ? stored.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 200)
          : [];
      } catch {}
      renderBadgeExcludedUsers();
    })();
    badgeExcludeAdd?.addEventListener("click", addBadgeExcludedUser);
    badgeExcludeInput?.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      addBadgeExcludedUser();
    });
    badgeExcludeList.addEventListener("click", (event) => {
      const button = event.target.closest("[data-badge-chat-exclude-remove]");
      if (!button) return;
      const index = Number(button.dataset.badgeChatExcludeRemove);
      if (!Number.isInteger(index)) return;
      badgeExcludedUsers.splice(index, 1);
      renderBadgeExcludedUsers();
      saveBadgeExcludedUsers();
    });
    badgeExcludeClear?.addEventListener("click", () => {
      badgeExcludedUsers = [];
      renderBadgeExcludedUsers();
      saveBadgeExcludedUsers();
    });
    // 모아보기 카드에서 뺀 사람이 열린 설정 화면에도 바로 보이게 한다.
    chrome.storage?.onChanged?.addListener((changes, area) => {
      if (area !== "local" || !changes[BADGE_EXCLUDED_USERS_KEY]) return;
      const next = changes[BADGE_EXCLUDED_USERS_KEY].newValue;
      if (storageCacheData) storageCacheData[BADGE_EXCLUDED_USERS_KEY] = next;
      badgeExcludedUsers = Array.isArray(next) ? next.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 200) : [];
      renderBadgeExcludedUsers();
    });
  }

  // 새 채팅 토스트 모양(한줄 inline | 블록 block).
  const badgeChatToastStyleGroup = document.querySelector("[data-badge-chat-toast-style]");
  if (badgeChatToastStyleGroup) {
    const toastStyleKey = "cheeseBadgeChatToastStyle";
    const toastStyleButtons = Array.from(
      badgeChatToastStyleGroup.querySelectorAll("[data-badge-chat-toast-style-value]"),
    );
    const reflectToastStyle = (style) => {
      const value = style === "block" ? "block" : "inline";
      toastStyleButtons.forEach((button) => {
        const active = button.dataset.badgeChatToastStyleValue === value;
        button.classList.toggle("is-active", active);
        button.setAttribute("aria-checked", String(active));
      });
    };
    (async () => {
      let style = "inline";
      try {
        const stored = await cachedStorageGet(toastStyleKey);
        if (stored?.[toastStyleKey] === "block") style = "block";
      } catch {}
      reflectToastStyle(style);
    })();
    toastStyleButtons.forEach((button) => {
      button.addEventListener("click", () => {
        const style = button.dataset.badgeChatToastStyleValue === "block" ? "block" : "inline";
        reflectToastStyle(style);
        cachedStorageSet({ [toastStyleKey]: style });
      });
    });
    // 채팅 메뉴 옆 패널에서 바꾼 값도 열린 설정 화면에 보이게 한다.
    chrome.storage?.onChanged?.addListener((changes, area) => {
      if (area === "local" && changes[toastStyleKey]) reflectToastStyle(changes[toastStyleKey].newValue);
    });
  }

  // 모아보기 팝업 보기 방식(한줄보기 inline | 블록보기 block). 배지 모아 챗과 같은 두 가지.
  const multiviewBadgeChatDisplayGroup = document.querySelector(
    "[data-multiview-badge-chat-display-style]",
  );
  if (multiviewBadgeChatDisplayGroup) {
    const displayKey = "cheeseMultiviewBadgeChatDisplayStyle";
    const displayButtons = Array.from(
      multiviewBadgeChatDisplayGroup.querySelectorAll(
        "[data-mv-badge-chat-display-value]",
      ),
    );
    const reflectBadgeChatDisplayStyle = (style) => {
      const value = style === "block" ? "block" : "inline";
      displayButtons.forEach((button) => {
        const active = button.dataset.mvBadgeChatDisplayValue === value;
        button.classList.toggle("is-active", active);
        button.setAttribute("aria-checked", String(active));
      });
    };
    (async () => {
      let style = "inline";
      try {
        const stored = await cachedStorageGet(displayKey);
        if (stored?.[displayKey] === "block") style = "block";
      } catch {}
      reflectBadgeChatDisplayStyle(style);
    })();
    displayButtons.forEach((button) => {
      button.addEventListener("click", () => {
        const style =
          button.dataset.mvBadgeChatDisplayValue === "block" ? "block" : "inline";
        reflectBadgeChatDisplayStyle(style);
        cachedStorageSet({ [displayKey]: style });
      });
    });
  }

  // ── 비디오 필터 전역 기본값 재방문 동작(오디오 믹서와 동일, 별도 키) ──────────
  const vfGlobalDefaultModeGroup = document.querySelector(
    "[data-video-filter-global-default-mode]",
  );
  if (vfGlobalDefaultModeGroup) {
    const MODE_KEY = "cheeseVideoFilterGlobalDefaultMode";
    const modeButtons = Array.from(
      vfGlobalDefaultModeGroup.querySelectorAll("[data-vf-mode-value]"),
    );
    function reflectVfMode(mode) {
      const v = mode === "channel" ? "channel" : "global";
      modeButtons.forEach((btn) => {
        const active = btn.dataset.vfModeValue === v;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-checked", String(active));
      });
    }
    (async () => {
      let mode = "global"; // 기본: 전역값 우선
      try {
        const d = await cachedStorageGet(MODE_KEY);
        if (d?.[MODE_KEY] === "channel") mode = "channel";
      } catch {}
      reflectVfMode(mode);
    })();
    modeButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const mode =
          btn.dataset.vfModeValue === "channel" ? "channel" : "global";
        reflectVfMode(mode);
        try {
          cachedStorageSet({ [MODE_KEY]: mode });
        } catch {}
      });
    });
  }

  // ── 게인 슬라이더 최소/최대(숫자 세그먼티드, 배율값 저장) ─────────────────────
  // group: [data-*] 컨테이너, dataAttr: 버튼의 data-* 키(camelCase), storageKey,
  // allowed: 허용 배율 목록, def: 기본 배율.
  function bindGainRangeSegmented(group, dataAttr, storageKey, allowed, def) {
    if (!group) return;
    const buttons = Array.from(group.querySelectorAll(`[data-${dataAttr}]`));
    const toKey = dataAttr.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    function reflect(val) {
      const v = allowed.includes(val) ? val : def;
      buttons.forEach((btn) => {
        const active = Number(btn.dataset[toKey]) === v;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-checked", String(active));
      });
    }
    (async () => {
      let v = def;
      try {
        const d = await cachedStorageGet(storageKey);
        const n = Number(d?.[storageKey]);
        if (allowed.includes(n)) v = n;
      } catch {}
      reflect(v);
    })();
    buttons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const v = Number(btn.dataset[toKey]);
        const val = allowed.includes(v) ? v : def;
        reflect(val);
        try {
          cachedStorageSet({ [storageKey]: val });
        } catch {}
      });
    });
  }
  bindGainRangeSegmented(
    document.querySelector("[data-mixer-gain-min]"),
    "gain-min-value",
    "cheeseMixerGainMin",
    [0.5, 0.25, 0.1, 0],
    0.1,
  );
  bindGainRangeSegmented(
    document.querySelector("[data-mixer-gain-max]"),
    "gain-max-value",
    "cheeseMixerGainMax",
    [2, 3],
    2,
  );

  // 플레이어 빠른 게인과 믹서 패널 게인 슬라이더의 공통 조절 간격(1~10%, 기본 5).
  // 믹서 버튼 위 휠 동작(프리셋 전환/게인 조절).
  bindStringSegmented(
    document.querySelector("[data-mixer-wheel-action]"),
    "mixer-wheel-action-value",
    "cheeseMixerWheelAction",
    ["preset", "gain"],
    "preset",
  );
  // 전문가 모드 10밴드 EQ의 주파수 배치(기존 배치 / ISO 1옥타브).
  bindStringSegmented(
    document.querySelector("[data-mixer-eq-band-mode]"),
    "mixer-eq-band-mode-value",
    "cheeseMixerEqBandMode",
    ["chzzk", "iso"],
    "chzzk",
  );
  const MIXER_GAIN_STEP_KEY = "cheeseMixerGainStep";
  const mixerGainStepInput = document.querySelector("[data-mixer-gain-step]");
  function clampMixerGainStep(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return 5;
    return Math.min(10, Math.max(1, Math.round(n)));
  }
  if (mixerGainStepInput) {
    (async () => {
      try {
        const data = await cachedStorageGet(MIXER_GAIN_STEP_KEY);
        mixerGainStepInput.value = String(
          clampMixerGainStep(data?.[MIXER_GAIN_STEP_KEY] ?? 5),
        );
      } catch {
        mixerGainStepInput.value = "5";
      }
    })();
    const saveMixerGainStep = () => {
      const value = clampMixerGainStep(mixerGainStepInput.value);
      mixerGainStepInput.value = String(value);
      try {
        cachedStorageSet({ [MIXER_GAIN_STEP_KEY]: value });
      } catch {}
    };
    mixerGainStepInput.addEventListener("change", saveMixerGainStep);
    mixerGainStepInput.addEventListener("blur", saveMixerGainStep);
  }

  // ── 오디오 믹서 전역 게인 기본값 ─────────────────────────────────────────
  // 플레이어의 게인 범위/간격 설정을 그대로 공유한다. 저장값은 플레이어 상태와
  // 같은 배율(1=100%)로 두어 표시 단위와 오디오 처리 단위가 섞이지 않게 한다.
  const mixerGlobalGainDefaultRoot = document.querySelector(
    "[data-mixer-global-gain-default]",
  );
  // 스위치는 이름 줄 오른쪽에 있다(게인 조절 줄과 따로).
  const mixerGlobalGainDefaultEnabled = document.querySelector(
    "[data-mixer-global-gain-default-enabled]",
  );
  const mixerGlobalGainDefaultRange = mixerGlobalGainDefaultRoot?.querySelector(
    "[data-mixer-global-gain-default-range]",
  );
  const mixerGlobalGainDefaultInput = mixerGlobalGainDefaultRoot?.querySelector(
    "[data-mixer-global-gain-default-input]",
  );
  const mixerGlobalGainDefaultReset = mixerGlobalGainDefaultRoot?.querySelector(
    "[data-mixer-global-gain-default-reset]",
  );
  let mixerGlobalGainDefault = { enabled: false, gain: 1 };
  let mixerGlobalGainMinPct = 10;
  let mixerGlobalGainMaxPct = 200;
  let mixerGlobalGainStepPct = 5;

  function normalizeMixerGlobalGainDefault(value) {
    const config = value && typeof value === "object" ? value : {};
    const gain = Number(config.gain);
    return {
      enabled: config.enabled === true,
      gain: Number.isFinite(gain) ? Math.min(3, Math.max(0, gain)) : 1,
    };
  }

  function normalizeMixerGlobalGainBounds(min, max, step) {
    const normalizedMin = [0, 0.1, 0.25, 0.5].includes(Number(min))
      ? Number(min)
      : 0.1;
    const normalizedMax = [2, 3].includes(Number(max)) ? Number(max) : 2;
    mixerGlobalGainMinPct = Math.round(normalizedMin * 100);
    mixerGlobalGainMaxPct = Math.round(normalizedMax * 100);
    mixerGlobalGainStepPct = clampMixerGainStep(step);
  }

  function clampMixerGlobalGainPercent(value) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return 100;
    const clamped = Math.min(
      mixerGlobalGainMaxPct,
      Math.max(mixerGlobalGainMinPct, numeric),
    );
    if (
      clamped === mixerGlobalGainMinPct ||
      clamped === mixerGlobalGainMaxPct
    ) {
      return clamped;
    }
    return Math.min(
      mixerGlobalGainMaxPct,
      Math.max(
        mixerGlobalGainMinPct,
        100 +
          Math.round((clamped - 100) / mixerGlobalGainStepPct) *
            mixerGlobalGainStepPct,
      ),
    );
  }

  function reflectMixerGlobalGainDefault() {
    if (!mixerGlobalGainDefaultRoot) return;
    const percent = clampMixerGlobalGainPercent(
      mixerGlobalGainDefault.gain * 100,
    );
    mixerGlobalGainDefault.gain = percent / 100;
    mixerGlobalGainDefaultEnabled.checked = mixerGlobalGainDefault.enabled;
    [mixerGlobalGainDefaultRange, mixerGlobalGainDefaultInput].forEach(
      (control) => {
        control.min = String(mixerGlobalGainMinPct);
        control.max = String(mixerGlobalGainMaxPct);
        control.value = String(percent);
      },
    );
    // range의 native step은 min을 기준으로 계산하지만 플레이어 게인은 100%를
    // 기준으로 양자화한다. range는 1% 단위로 받고 아래 input 핸들러에서 같은
    // quantizer를 거쳐 두 UI가 항상 동일한 값에 멈추게 한다.
    mixerGlobalGainDefaultRange.step = "1";
    mixerGlobalGainDefaultInput.step = String(mixerGlobalGainStepPct);
  }

  function saveMixerGlobalGainDefault() {
    if (!mixerGlobalGainDefaultRoot) return;
    const percent = clampMixerGlobalGainPercent(
      mixerGlobalGainDefaultInput.value,
    );
    mixerGlobalGainDefault = {
      enabled: mixerGlobalGainDefaultEnabled.checked === true,
      gain: percent / 100,
    };
    reflectMixerGlobalGainDefault();
    try {
      cachedStorageSet({
        [AUDIO_MIXER_GLOBAL_GAIN_DEFAULT_KEY]: {
          ...mixerGlobalGainDefault,
        },
      });
    } catch {}
  }

  if (mixerGlobalGainDefaultRoot) {
    (async () => {
      try {
        const data = await cachedStorageGet([
          AUDIO_MIXER_GLOBAL_GAIN_DEFAULT_KEY,
          "cheeseMixerGainMin",
          "cheeseMixerGainMax",
          MIXER_GAIN_STEP_KEY,
        ]);
        normalizeMixerGlobalGainBounds(
          data?.cheeseMixerGainMin,
          data?.cheeseMixerGainMax,
          data?.[MIXER_GAIN_STEP_KEY],
        );
        mixerGlobalGainDefault = normalizeMixerGlobalGainDefault(
          data?.[AUDIO_MIXER_GLOBAL_GAIN_DEFAULT_KEY],
        );
      } catch {}
      reflectMixerGlobalGainDefault();
    })();

    mixerGlobalGainDefaultEnabled.addEventListener(
      "change",
      saveMixerGlobalGainDefault,
    );
    mixerGlobalGainDefaultRange.addEventListener("input", () => {
      const percent = clampMixerGlobalGainPercent(
        mixerGlobalGainDefaultRange.value,
      );
      mixerGlobalGainDefaultRange.value = String(percent);
      mixerGlobalGainDefaultInput.value = String(percent);
    });
    mixerGlobalGainDefaultRange.addEventListener(
      "change",
      saveMixerGlobalGainDefault,
    );
    mixerGlobalGainDefaultInput.addEventListener("input", () => {
      const value = Number(mixerGlobalGainDefaultInput.value);
      if (Number.isFinite(value)) {
        mixerGlobalGainDefaultRange.value = String(
          clampMixerGlobalGainPercent(value),
        );
      }
    });
    mixerGlobalGainDefaultInput.addEventListener(
      "change",
      saveMixerGlobalGainDefault,
    );
    mixerGlobalGainDefaultInput.addEventListener(
      "blur",
      saveMixerGlobalGainDefault,
    );
    mixerGlobalGainDefaultReset.addEventListener("click", () => {
      mixerGlobalGainDefaultInput.value = "100";
      saveMixerGlobalGainDefault();
    });

    chrome.storage?.onChanged?.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes[AUDIO_MIXER_GLOBAL_GAIN_DEFAULT_KEY]) {
        mixerGlobalGainDefault = normalizeMixerGlobalGainDefault(
          changes[AUDIO_MIXER_GLOBAL_GAIN_DEFAULT_KEY].newValue,
        );
      }
      if (
        changes.cheeseMixerGainMin ||
        changes.cheeseMixerGainMax ||
        changes[MIXER_GAIN_STEP_KEY]
      ) {
        normalizeMixerGlobalGainBounds(
          changes.cheeseMixerGainMin?.newValue ??
            storageCacheData?.cheeseMixerGainMin,
          changes.cheeseMixerGainMax?.newValue ??
            storageCacheData?.cheeseMixerGainMax,
          changes[MIXER_GAIN_STEP_KEY]?.newValue ??
            storageCacheData?.[MIXER_GAIN_STEP_KEY],
        );
        const previousGain = mixerGlobalGainDefault.gain;
        mixerGlobalGainDefault.gain =
          clampMixerGlobalGainPercent(previousGain * 100) / 100;
        if (mixerGlobalGainDefault.gain !== previousGain) {
          try {
            cachedStorageSet({
              [AUDIO_MIXER_GLOBAL_GAIN_DEFAULT_KEY]: {
                ...mixerGlobalGainDefault,
              },
            });
          } catch {}
        }
      }
      reflectMixerGlobalGainDefault();
    });
  }

  // ── 임베드 클립(embed/clip) 전용 오디오 믹서 ──────────────────────────────
  // 외부 사이트(카페·피쿠 등)에 퍼간 치지직 클립 플레이어에만 적용된다. 치지직
  // 사이트 안의 믹서와 완전히 독립된 키를 쓴다(프리셋 목록만 공유).
  const EMBED_CLIP_MIXER_HIDDEN_KEY = "cheeseEmbedClipMixerHidden";
  const EMBED_CLIP_MIXER_ALWAYS_ON_KEY = "cheeseEmbedClipMixerAlwaysOn";
  const EMBED_CLIP_MIXER_DEFAULT_ON_KEY = "cheeseEmbedClipMixerDefaultOn";
  const EMBED_CLIP_GAIN_STEP_KEY = "cheeseEmbedClipGainStep";

  // inverted는 기존 Hidden 키와 화면의 표시 스위치 극성을 맞춘다.
  function bindEmbedClipToggle(
    selector,
    key,
    defaultOn,
    inverted = false,
    onReflect,
  ) {
    const input = document.querySelector(selector);
    if (!input) return;
    const reflect = (storedValue) => {
      input.checked = inverted ? !storedValue : storedValue;
      onReflect?.(input.checked);
    };
    (async () => {
      let on = defaultOn;
      try {
        const d = await cachedStorageGet(key);
        if (typeof d?.[key] === "boolean") on = d[key];
      } catch {}
      reflect(on);
    })();
    input.addEventListener("change", () => {
      onReflect?.(input.checked);
      try {
        cachedStorageSet({
          [key]: inverted ? !input.checked : input.checked,
        });
      } catch {}
    });
  }
  bindEmbedClipToggle(
    "[data-embed-clip-mixer-hidden]",
    EMBED_CLIP_MIXER_HIDDEN_KEY,
    false,
    true,
  );
  const embedClipMixerAutoEnableInput = document.querySelector(
    "[data-embed-clip-mixer-auto-enable]",
  );
  if (embedClipMixerAutoEnableInput) {
    (async () => {
      try {
        const data = await cachedStorageGet([
          EMBED_CLIP_MIXER_ALWAYS_ON_KEY,
          EMBED_CLIP_MIXER_DEFAULT_ON_KEY,
        ]);
        embedClipMixerAutoEnableInput.checked =
          data?.[EMBED_CLIP_MIXER_ALWAYS_ON_KEY] === true ||
          data?.[EMBED_CLIP_MIXER_DEFAULT_ON_KEY] === true;
      } catch {
        embedClipMixerAutoEnableInput.checked = false;
      }
    })();
    embedClipMixerAutoEnableInput.addEventListener("change", () => {
      try {
        cachedStorageSet({
          [EMBED_CLIP_MIXER_ALWAYS_ON_KEY]:
            embedClipMixerAutoEnableInput.checked,
          [EMBED_CLIP_MIXER_DEFAULT_ON_KEY]: false,
        });
      } catch {}
    });
  }

  function reflectEmbedClipDefaultControl(selector, enabled) {
    const control = document.querySelector(selector);
    const row = control?.closest(".settings-item");
    if (!control || !row) return;
    row.classList.toggle("is-locked", !enabled);
    control
      .querySelectorAll("input, select, button, textarea")
      .forEach((element) => {
        element.disabled = !enabled;
      });
  }
  bindEmbedClipToggle(
    "[data-embed-clip-default-preset-enabled]",
    EMBED_CLIP_MIXER_DEFAULT_PRESET_ENABLED_KEY,
    true,
    false,
    (enabled) => {
      reflectEmbedClipDefaultControl(
        '[data-global-default-picker="embed"]',
        enabled,
      );
      syncGlobalDefaultUI("embed");
    },
  );
  bindEmbedClipToggle(
    "[data-embed-clip-default-gain-enabled]",
    EMBED_CLIP_MIXER_DEFAULT_GAIN_ENABLED_KEY,
    true,
    false,
    (enabled) => {
      reflectEmbedClipDefaultControl(
        "[data-embed-clip-default-gain]",
        enabled,
      );
      reflectEmbedClipDefaultGain();
    },
  );
  bindPctToggle("[data-embed-clip-gain-pct]", "cheeseEmbedClipGainPct");
  // 임베드 클립 믹서 버튼 위 휠 동작(프리셋 전환/게인 조절).
  // ⚠ 라이브 믹서(cheeseMixerWheelAction)와 별개 키다 — 따로 정할 수 있다.
  bindStringSegmented(
    document.querySelector("[data-embed-clip-mixer-wheel-action]"),
    "embed-clip-mixer-wheel-action-value",
    "cheeseEmbedClipMixerWheelAction",
    ["preset", "gain"],
    "preset",
  );

  // 다시보기 실제 시각(재생바 썸네일·등록일 툴팁) 시간대. 이 컴퓨터가 한국 시간대면 차이가 없음을 알린다.
  bindStringSegmented(
    document.querySelector("[data-vod-clock-time-zone]"),
    "vod-clock-time-zone-value",
    "cheeseVodClockTimeZone",
    ["local", "kst", "both"],
    "local",
  );
  {
    const note = document.querySelector("[data-vod-clock-time-zone-same]");
    if (note) {
      let zone = "";
      try {
        zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
      } catch {}
      note.hidden = !(zone === "Asia/Seoul" || new Date().getTimezoneOffset() === -540);
    }
  }

  // 클립 페이지 오디오 믹서 게인(라이브·임베드와 별개 키).
  bindStringSegmented(
    document.querySelector("[data-clip-audio-mixer-wheel-action]"),
    "clip-audio-mixer-wheel-action-value",
    "cheeseClipAudioMixerWheelAction",
    ["preset", "gain"],
    "preset",
  );
  bindGainRangeSegmented(
    document.querySelector("[data-clip-audio-mixer-gain-min]"),
    "clip-audio-mixer-gain-min-value",
    "cheeseClipAudioMixerGainMin",
    [0.5, 0.25, 0.1, 0],
    0.1,
  );
  bindGainRangeSegmented(
    document.querySelector("[data-clip-audio-mixer-gain-max]"),
    "clip-audio-mixer-gain-max-value",
    "cheeseClipAudioMixerGainMax",
    [2, 3],
    2,
  );
  const clipMixerGainStepInput = document.querySelector("[data-clip-audio-mixer-gain-step]");
  if (clipMixerGainStepInput) {
    (async () => {
      try {
        const data = await cachedStorageGet("cheeseClipAudioMixerGainStep");
        clipMixerGainStepInput.value = String(clampMixerGainStep(data?.cheeseClipAudioMixerGainStep ?? 5));
      } catch {
        clipMixerGainStepInput.value = "5";
      }
    })();
    const saveClipMixerGainStep = () => {
      const value = clampMixerGainStep(clipMixerGainStepInput.value);
      clipMixerGainStepInput.value = String(value);
      try {
        cachedStorageSet({ cheeseClipAudioMixerGainStep: value });
      } catch {}
    };
    clipMixerGainStepInput.addEventListener("change", saveClipMixerGainStep);
    clipMixerGainStepInput.addEventListener("blur", saveClipMixerGainStep);
  }

  bindGainRangeSegmented(
    document.querySelector("[data-embed-clip-gain-min]"),
    "embed-clip-gain-min-value",
    "cheeseEmbedClipGainMin",
    [0.5, 0.25, 0.1, 0],
    0.1,
  );
  bindGainRangeSegmented(
    document.querySelector("[data-embed-clip-gain-max]"),
    "embed-clip-gain-max-value",
    "cheeseEmbedClipGainMax",
    [2, 3],
    2,
  );

  const embedClipGainStepInput = document.querySelector(
    "[data-embed-clip-gain-step]",
  );
  if (embedClipGainStepInput) {
    (async () => {
      try {
        const data = await cachedStorageGet(EMBED_CLIP_GAIN_STEP_KEY);
        embedClipGainStepInput.value = String(
          clampMixerGainStep(data?.[EMBED_CLIP_GAIN_STEP_KEY] ?? 5),
        );
      } catch {
        embedClipGainStepInput.value = "5";
      }
    })();
    const saveEmbedClipGainStep = () => {
      const value = clampMixerGainStep(embedClipGainStepInput.value);
      embedClipGainStepInput.value = String(value);
      try {
        cachedStorageSet({ [EMBED_CLIP_GAIN_STEP_KEY]: value });
      } catch {}
    };
    embedClipGainStepInput.addEventListener("change", saveEmbedClipGainStep);
    embedClipGainStepInput.addEventListener("blur", saveEmbedClipGainStep);
  }

  // 임베드 믹서를 켤 때 적용할 게인. 저장값이 없으면 선택한 프리셋 자체의 gain을
  // 사용해 기존 사용자에게 음량 변화가 생기지 않는다.
  const embedClipDefaultGainRoot = document.querySelector(
    "[data-embed-clip-default-gain]",
  );
  const embedClipDefaultGainRange = embedClipDefaultGainRoot?.querySelector(
    "[data-embed-clip-default-gain-range]",
  );
  const embedClipDefaultGainInput = embedClipDefaultGainRoot?.querySelector(
    "[data-embed-clip-default-gain-input]",
  );
  const embedClipDefaultGainReset = embedClipDefaultGainRoot?.querySelector(
    "[data-embed-clip-default-gain-reset]",
  );
  let embedClipDefaultGain = null;
  let embedClipDefaultPresetKey = "default";
  let embedClipDefaultGainMinPct = 10;
  let embedClipDefaultGainMaxPct = 200;
  let embedClipDefaultGainStepPct = 5;

  function normalizeEmbedClipDefaultPreset(value) {
    const key = String(value || "default");
    return EMBED_CLIP_MIXER_BUILT_IN_PRESETS.some(
      ([presetKey]) => presetKey === key,
    )
      ? key
      : "default";
  }

  function embedClipPresetGain(key = embedClipDefaultPresetKey) {
    return (
      EMBED_CLIP_MIXER_BUILT_IN_PRESETS.find(
        ([presetKey]) => presetKey === key,
      )?.[2] ?? 1.08
    );
  }

  function normalizeEmbedClipDefaultGainBounds(min, max, step) {
    const normalizedMin = [0, 0.1, 0.25, 0.5].includes(Number(min))
      ? Number(min)
      : 0.1;
    const normalizedMax = [2, 3].includes(Number(max)) ? Number(max) : 2;
    embedClipDefaultGainMinPct = Math.round(normalizedMin * 100);
    embedClipDefaultGainMaxPct = Math.round(normalizedMax * 100);
    embedClipDefaultGainStepPct = clampMixerGainStep(step);
  }

  function clampEmbedClipDefaultGainPercent(value) {
    const numeric = Number(value);
    const fallback = Math.round(embedClipPresetGain() * 100);
    const clamped = Math.min(
      embedClipDefaultGainMaxPct,
      Math.max(
        embedClipDefaultGainMinPct,
        Number.isFinite(numeric) ? numeric : fallback,
      ),
    );
    if (
      clamped === embedClipDefaultGainMinPct ||
      clamped === embedClipDefaultGainMaxPct
    ) {
      return clamped;
    }
    return Math.min(
      embedClipDefaultGainMaxPct,
      Math.max(
        embedClipDefaultGainMinPct,
        100 +
          Math.round((clamped - 100) / embedClipDefaultGainStepPct) *
            embedClipDefaultGainStepPct,
      ),
    );
  }

  function reflectEmbedClipDefaultGain() {
    if (!embedClipDefaultGainRoot) return;
    const sourceGain =
      embedClipDefaultGain === null
        ? embedClipPresetGain()
        : embedClipDefaultGain;
    const percent =
      embedClipDefaultGain === null
        ? Math.min(
            embedClipDefaultGainMaxPct,
            Math.max(
              embedClipDefaultGainMinPct,
              Math.round(sourceGain * 100),
            ),
          )
        : clampEmbedClipDefaultGainPercent(sourceGain * 100);
    [embedClipDefaultGainRange, embedClipDefaultGainInput].forEach(
      (control) => {
        control.min = String(embedClipDefaultGainMinPct);
        control.max = String(embedClipDefaultGainMaxPct);
        control.value = String(percent);
      },
    );
    embedClipDefaultGainRange.step = "1";
    embedClipDefaultGainInput.step = String(embedClipDefaultGainStepPct);
    const controlsEnabled = embedClipDefaultGainEnabledInput?.checked !== false;
    embedClipDefaultGainRange.disabled = !controlsEnabled;
    embedClipDefaultGainInput.disabled = !controlsEnabled;
    embedClipDefaultGainReset.disabled =
      !controlsEnabled || embedClipDefaultGain === null;
  }

  function saveEmbedClipDefaultGain() {
    if (!embedClipDefaultGainRoot) return;
    const presetPercent = Math.min(
      embedClipDefaultGainMaxPct,
      Math.max(
        embedClipDefaultGainMinPct,
        Math.round(embedClipPresetGain() * 100),
      ),
    );
    if (
      embedClipDefaultGain === null &&
      Number(embedClipDefaultGainInput.value) === presetPercent
    ) {
      reflectEmbedClipDefaultGain();
      return;
    }
    const percent = clampEmbedClipDefaultGainPercent(
      embedClipDefaultGainInput.value,
    );
    embedClipDefaultGain = percent / 100;
    reflectEmbedClipDefaultGain();
    try {
      cachedStorageSet({
        [EMBED_CLIP_MIXER_DEFAULT_GAIN_KEY]: embedClipDefaultGain,
      });
    } catch {}
  }

  if (embedClipDefaultGainRoot) {
    (async () => {
      try {
        const data = await cachedStorageGet([
          EMBED_CLIP_MIXER_DEFAULT_PRESET_KEY,
          EMBED_CLIP_MIXER_DEFAULT_GAIN_KEY,
          "cheeseEmbedClipMixerPreset",
          "cheeseEmbedClipGainMin",
          "cheeseEmbedClipGainMax",
          EMBED_CLIP_GAIN_STEP_KEY,
        ]);
        embedClipDefaultPresetKey = normalizeEmbedClipDefaultPreset(
          data?.[EMBED_CLIP_MIXER_DEFAULT_PRESET_KEY] ||
            data?.cheeseEmbedClipMixerPreset,
        );
        const savedGain = data?.[EMBED_CLIP_MIXER_DEFAULT_GAIN_KEY];
        embedClipDefaultGain =
          typeof savedGain === "number" && Number.isFinite(savedGain)
            ? savedGain
            : null;
        normalizeEmbedClipDefaultGainBounds(
          data?.cheeseEmbedClipGainMin,
          data?.cheeseEmbedClipGainMax,
          data?.[EMBED_CLIP_GAIN_STEP_KEY],
        );
      } catch {}
      reflectEmbedClipDefaultGain();
    })();

    embedClipDefaultGainRange.addEventListener("input", () => {
      const percent = clampEmbedClipDefaultGainPercent(
        embedClipDefaultGainRange.value,
      );
      embedClipDefaultGainRange.value = String(percent);
      embedClipDefaultGainInput.value = String(percent);
    });
    embedClipDefaultGainRange.addEventListener(
      "change",
      saveEmbedClipDefaultGain,
    );
    embedClipDefaultGainInput.addEventListener("input", () => {
      const value = Number(embedClipDefaultGainInput.value);
      if (Number.isFinite(value)) {
        embedClipDefaultGainRange.value = String(
          clampEmbedClipDefaultGainPercent(value),
        );
      }
    });
    embedClipDefaultGainInput.addEventListener(
      "change",
      saveEmbedClipDefaultGain,
    );
    embedClipDefaultGainInput.addEventListener(
      "blur",
      saveEmbedClipDefaultGain,
    );
    embedClipDefaultGainReset.addEventListener("click", () => {
      embedClipDefaultGain = null;
      cachedStorageRemove(EMBED_CLIP_MIXER_DEFAULT_GAIN_KEY);
      reflectEmbedClipDefaultGain();
    });

    chrome.storage?.onChanged?.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes[EMBED_CLIP_MIXER_DEFAULT_PRESET_KEY]) {
        embedClipDefaultPresetKey = normalizeEmbedClipDefaultPreset(
          changes[EMBED_CLIP_MIXER_DEFAULT_PRESET_KEY].newValue,
        );
      }
      if (changes[EMBED_CLIP_MIXER_DEFAULT_GAIN_KEY]) {
        const value = changes[EMBED_CLIP_MIXER_DEFAULT_GAIN_KEY].newValue;
        embedClipDefaultGain =
          typeof value === "number" && Number.isFinite(value) ? value : null;
      }
      if (changes.cheeseEmbedClipGainMin) {
        embedClipDefaultGainMinPct = Math.round(
          ([0, 0.1, 0.25, 0.5].includes(
            Number(changes.cheeseEmbedClipGainMin.newValue),
          )
            ? Number(changes.cheeseEmbedClipGainMin.newValue)
            : 0.1) * 100,
        );
      }
      if (changes.cheeseEmbedClipGainMax) {
        embedClipDefaultGainMaxPct =
          (Number(changes.cheeseEmbedClipGainMax.newValue) === 3 ? 3 : 2) *
          100;
      }
      if (changes[EMBED_CLIP_GAIN_STEP_KEY]) {
        embedClipDefaultGainStepPct = clampMixerGainStep(
          changes[EMBED_CLIP_GAIN_STEP_KEY].newValue,
        );
      }
      if (
        embedClipDefaultGain !== null &&
        (changes.cheeseEmbedClipGainMin ||
          changes.cheeseEmbedClipGainMax ||
          changes[EMBED_CLIP_GAIN_STEP_KEY])
      ) {
        const previous = embedClipDefaultGain;
        embedClipDefaultGain =
          clampEmbedClipDefaultGainPercent(previous * 100) / 100;
        if (embedClipDefaultGain !== previous) {
          cachedStorageSet({
            [EMBED_CLIP_MIXER_DEFAULT_GAIN_KEY]: embedClipDefaultGain,
          });
        }
      }
      reflectEmbedClipDefaultGain();
    });
  }

  // 문자열 값 세그먼티드(정렬 기준 등). bindGainRangeSegmented의 문자열 버전.
  function bindStringSegmented(
    group,
    dataAttr,
    storageKey,
    allowed,
    def,
    onChange,
  ) {
    if (!group) return;
    const buttons = Array.from(group.querySelectorAll(`[data-${dataAttr}]`));
    const toKey = dataAttr.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    function reflect(val) {
      const v = allowed.includes(val) ? val : def;
      buttons.forEach((btn) => {
        const active = btn.dataset[toKey] === v;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-checked", String(active));
      });
      if (typeof onChange === "function") onChange(v);
    }
    (async () => {
      let v = def;
      try {
        const d = await cachedStorageGet(storageKey);
        const s = d?.[storageKey];
        if (allowed.includes(s)) v = s;
      } catch {}
      reflect(v);
    })();
    buttons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const s = btn.dataset[toKey];
        const val = allowed.includes(s) ? s : def;
        reflect(val);
        try {
          cachedStorageSet({ [storageKey]: val });
        } catch {}
      });
    });
  }
  bindStringSegmented(
    document.querySelector("[data-cf-sort]"),
    "cf-sort-value",
    "cheeseFollowCustomSort",
    ["popular", "recent", "oldest", "name-asc", "name-desc"],
    "popular",
  );
  // ── 전용 팔로잉 목록 배치 순서(그룹·즐겨찾기·팔로잉) ──────────────────────
  // 저장 형식은 기존 키(cheeseFollowGroupPlacement)의 문자열 그대로 둔다 — content.js 가
  // 그 값으로 순서를 찾는다. UI 만 '즐겨찾기 순서'와 같은 드래그 목록으로 바꾼다.
  const CF_SECTION_ORDER_KEY = "cheeseFollowGroupPlacement";
  const CF_SECTION_ORDERS = {
    "groups-first": ["groups", "favorites", "following"],
    "favorites-first": ["favorites", "groups", "following"],
    "groups-following-favorites": ["groups", "following", "favorites"],
    "favorites-following-groups": ["favorites", "following", "groups"],
    "following-first-groups": ["following", "groups", "favorites"],
    "following-first-favorites": ["following", "favorites", "groups"],
  };
  const CF_SECTION_LABELS = {
    groups: "그룹",
    favorites: "즐겨찾기",
    following: "팔로잉",
    affinity: "친밀도",
  };
  // ⚠ 저장 형식이 '이름 붙은 6조합' 이라 네 번째 섹션을 담을 수 없다(24조합이 된다).
  //   친밀도는 '몇 번째에 끼울지'만 따로 저장하고, 기존 3섹션 키는 그대로 둔다.
  const CF_AFFINITY_INDEX_KEY = "cheeseFollowAffinityIndex";
  let cfAffinityIndex = 0; // 0 = 맨 위
  let cfAffinityOn = false; // 꺼져 있으면 순서 목록에 넣지 않는다
  let cfSectionOrder = CF_SECTION_ORDERS["groups-first"];

  async function loadCfAffinityIndex() {
    try {
      const data = await cachedStorageGet(CF_AFFINITY_INDEX_KEY);
      const n = Number(data?.[CF_AFFINITY_INDEX_KEY]);
      // 0~3 만 의미가 있다(3섹션 사이 네 자리).
      cfAffinityIndex = Number.isInteger(n) && n >= 0 && n <= 3 ? n : 0;
    } catch {
      cfAffinityIndex = 0;
    }
  }
  void loadCfAffinityIndex();

  // 순서 배열 → 저장할 키. 6개 조합이 전부 정의돼 있어 항상 하나가 맞는다.
  function cfSectionOrderToKey(order) {
    const joined = order.join(",");
    return (
      Object.keys(CF_SECTION_ORDERS).find(
        (k) => CF_SECTION_ORDERS[k].join(",") === joined,
      ) || "groups-first"
    );
  }

  function renderCfSectionOrder() {
    const listEl = document.getElementById("cfSectionOrderList");
    if (!listEl) return;
    const display = cfDisplayOrder();
    listEl.innerHTML = display
      .map((key, i) => {
        const last = i === display.length - 1;
        return (
          `<li class="cf-fav-order-item" draggable="true" data-id="${key}">` +
          `<span class="cf-fav-order-handle" aria-hidden="true">⠿</span>` +
          `<span class="cf-fav-order-name">${CF_SECTION_LABELS[key]}</span>` +
          `<span class="cf-fav-order-btns">` +
          `<button type="button" class="cf-fav-order-up" data-dir="up" aria-label="위로" title="위로"${i === 0 ? " disabled" : ""}>↑</button>` +
          `<button type="button" class="cf-fav-order-down" data-dir="down" aria-label="아래로" title="아래로"${last ? " disabled" : ""}>↓</button>` +
          `</span></li>`
        );
      })
      .join("");
  }

  function saveCfSectionOrder() {
    try {
      cachedStorageSet({
        [CF_SECTION_ORDER_KEY]: cfSectionOrderToKey(cfSectionOrder),
      });
    } catch {}
  }

  // 화면에 보여 줄 순서 = 기본 3섹션에 친밀도를 cfAffinityIndex 자리에 끼운 것.
  function cfDisplayOrder() {
    if (!cfAffinityOn) return [...cfSectionOrder];
    const out = [...cfSectionOrder];
    out.splice(Math.min(cfAffinityIndex, out.length), 0, "affinity");
    return out;
  }

  // 합친 순서 → 저장. 친밀도는 위치만, 나머지는 기존 키 그대로.
  function saveCfDisplayOrder(display) {
    const base = display.filter((k) => k !== "affinity");
    const index = display.indexOf("affinity");
    cfSectionOrder = base;
    if (index >= 0) cfAffinityIndex = index;
    saveCfSectionOrder();
    if (index >= 0) {
      try {
        cachedStorageSet({ [CF_AFFINITY_INDEX_KEY]: cfAffinityIndex });
      } catch {}
    }
  }

  function moveCfSection(key, dir) {
    const display = cfDisplayOrder();
    const i = display.indexOf(key);
    const j = dir === "up" ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= display.length) return;
    [display[i], display[j]] = [display[j], display[i]];
    saveCfDisplayOrder(display);
    renderCfSectionOrder();
  }

  function setupCfSectionOrderEditor() {
    const listEl = document.getElementById("cfSectionOrderList");
    if (!listEl) return;
    listEl.addEventListener("click", (e) => {
      const btn = e.target.closest?.("button[data-dir]");
      if (!btn) return;
      const li = btn.closest(".cf-fav-order-item");
      if (li) moveCfSection(li.dataset.id, btn.dataset.dir);
    });
    // 드래그 정렬 — 즐겨찾기 순서 편집기와 같은 방식(실시간 insertBefore + drop 시 저장).
    let dragEl = null;
    const dragAfter = (y) => {
      const items = [
        ...listEl.querySelectorAll(
          ".cf-fav-order-item:not(.cf-fav-order-dragging)",
        ),
      ];
      let closest = { offset: -Infinity, el: null };
      for (const child of items) {
        const box = child.getBoundingClientRect();
        const offset = y - box.top - box.height / 2;
        if (offset < 0 && offset > closest.offset) {
          closest = { offset, el: child };
        }
      }
      return closest.el;
    };
    listEl.addEventListener("dragstart", (e) => {
      const li = e.target.closest?.(".cf-fav-order-item");
      if (!li) return;
      dragEl = li;
      e.dataTransfer.effectAllowed = "move";
      requestAnimationFrame(() => li.classList.add("cf-fav-order-dragging"));
    });
    listEl.addEventListener("dragover", (e) => {
      if (!dragEl) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      const after = dragAfter(e.clientY);
      // 자리가 그대로면 옮기지 않는다(같은 자리에 다시 넣어도 다시 그려 끌기가 버벅인다).
      if (after === dragEl || dragEl.nextElementSibling === after) return;
      if (after == null) listEl.appendChild(dragEl);
      else listEl.insertBefore(dragEl, after);
    });
    // ⚠ 저장은 drop 이 아니라 dragend 에서 한다. dragover 가 DOM 을 실시간으로 옮기므로
    // 목록은 이미 새 순서인데, 커서를 항목 사이 여백이나 목록 밖에서 놓으면 drop 이
    // 발생하지 않아 저장만 건너뛴다 → 화면과 저장값이 어긋난다.
    // dragend 는 취소(ESC)를 포함해 항상 발생하므로 여기서 현재 DOM 순서를 확정한다.
    const commitCfSectionOrder = () => {
      const next = [...listEl.querySelectorAll(".cf-fav-order-item")].map(
        (li) => li.dataset.id,
      );
      // ⚠ 친밀도가 켜져 있으면 목록이 4칸이다. 기존 3칸 기준으로 비교하면
      //   항상 길이가 안 맞아 드래그가 저장되지 않는다.
      const before = cfDisplayOrder();
      if (next.length !== before.length) return;
      const changed = next.some((k, i) => k !== before[i]);
      saveCfDisplayOrder(next);
      renderCfSectionOrder(); // 화살표 비활성 상태 갱신
      if (!changed) return;
    };
    listEl.addEventListener("drop", (e) => {
      if (!dragEl) return;
      e.preventDefault(); // 브라우저 기본 동작(링크 열기 등)만 막는다
    });
    listEl.addEventListener("dragend", () => {
      dragEl?.classList.remove("cf-fav-order-dragging");
      dragEl = null;
      commitCfSectionOrder();
    });
  }

  (async () => {
    try {
      const data = await cachedStorageGet(CF_SECTION_ORDER_KEY);
      const stored = data?.[CF_SECTION_ORDER_KEY];
      cfSectionOrder =
        CF_SECTION_ORDERS[stored] || CF_SECTION_ORDERS["groups-first"];
    } catch {}
    renderCfSectionOrder();
    setupCfSectionOrderEditor();
  })();

  const cfTagGroupInput = document.querySelector(
    '[data-feature="sbFollowGroupTags"]',
  );
  const cfTagHideOfflineInput = document.querySelector(
    "[data-cf-group-tag-hide-offline]",
  );
  const CF_TAG_HIDE_OFFLINE_KEY = "cheeseFollowGroupTagHideOffline";
  const reflectCfTagHideOfflineAvailability = () => {
    if (!cfTagHideOfflineInput) return;
    const disabled = !cfTagGroupInput?.checked;
    cfTagHideOfflineInput.disabled = disabled;
    cfTagHideOfflineInput
      .closest(".settings-item")
      ?.classList.toggle("is-locked", disabled);
  };
  if (cfTagHideOfflineInput) {
    (async () => {
      let hideOffline = true;
      try {
        const data = await cachedStorageGet(CF_TAG_HIDE_OFFLINE_KEY);
        hideOffline = data?.[CF_TAG_HIDE_OFFLINE_KEY] !== false;
      } catch {}
      cfTagHideOfflineInput.checked = hideOffline;
      reflectCfTagHideOfflineAvailability();
    })();
    cfTagHideOfflineInput.addEventListener("change", () => {
      try {
        cachedStorageSet({
          [CF_TAG_HIDE_OFFLINE_KEY]: cfTagHideOfflineInput.checked,
        });
      } catch {}
    });
  }
  cfTagGroupInput?.addEventListener(
    "change",
    reflectCfTagHideOfflineAvailability,
  );
  queueMicrotask(reflectCfTagHideOfflineAvailability);

  // 즐겨찾기 내 별도 정렬 기준 — 'custom' 이면 순서 편집 행을 노출한다.
  const cfFavOrderRow = document.getElementById("cfFavOrderRow");
  bindStringSegmented(
    document.querySelector("[data-cf-fav-sort]"),
    "cf-fav-sort-value",
    "cheeseFollowFavSortMode",
    ["popular", "recent", "oldest", "name-asc", "name-desc", "custom"],
    "popular",
    (val) => {
      if (cfFavOrderRow) cfFavOrderRow.hidden = val !== "custom";
      if (val === "custom") renderCfFavOrderList();
    },
  );
  // setupCfFavOrderEditor() 호출은 cfFavMeta/cfFavOrder(let) 선언 뒤로 옮겼다(TDZ 방지).

  // 한 줄당 방송 개수(전체 방송·팔로잉 탭·카테고리). "0" = 자동(치지직 그대로). content.js 가 숫자로 읽는다.
  bindStringSegmented(
    document.querySelector("[data-cards-per-row]"),
    "cards-per-row-value",
    "cheeseCardsPerRow",
    ["0", "2", "3", "4", "5", "6", "7"],
    "0",
  );

  // 전용 팔로잉 그룹 구분 모양(세로줄/상자/구분선). 기본은 기존 세로줄.
  bindStringSegmented(
    document.querySelector("[data-cf-group-style]"),
    "cf-group-style-value",
    "cheeseFollowGroupStyle",
    ["line", "box", "divider"],
    "line",
  );

  // 구역별 별표 버튼 표시 방식(항상/호버/숨김). 기본은 기존 동작인 호버.
  for (const section of ["favorites", "groups", "following"]) {
    bindStringSegmented(
      document.querySelector(`[data-cf-star-${section}]`),
      `cf-star-${section}-value`,
      `cheeseFollowStarMode${section[0].toUpperCase()}${section.slice(1)}`,
      ["always", "hover", "hidden"],
      "hover",
    );
  }

  // 전용 팔로잉 목록 초기/더보기 개수(숫자 입력, 1~200).
  function bindCustomFollowCount(selector, storageKey, def, max = 200) {
    const input = document.querySelector(selector);
    if (!input) return;
    const clamp = (n) => Math.min(max, Math.max(1, Math.round(n)));
    (async () => {
      let v = def;
      try {
        const d = await cachedStorageGet(storageKey);
        const n = Number(d?.[storageKey]);
        if (Number.isFinite(n)) v = clamp(n);
      } catch {}
      input.value = String(v);
    })();
    const commit = () => {
      const n = Number(input.value);
      const v = Number.isFinite(n) ? clamp(n) : def;
      input.value = String(v);
      try {
        cachedStorageSet({ [storageKey]: v });
      } catch {}
    };
    input.addEventListener("change", commit);
    input.addEventListener("blur", commit);
  }
  bindCustomFollowCount("[data-cf-initial]", "cheeseFollowCustomInitial", 10);
  bindCustomFollowCount("[data-cf-more]", "cheeseFollowCustomMore", 20);
  bindCustomFollowCount("[data-cf-fav-initial]", "cheeseFollowFavInitial", 10);
  bindCustomFollowCount("[data-cf-fav-more]", "cheeseFollowFavMore", 10);
  bindCustomFollowCount(
    "[data-cf-group-initial]",
    "cheeseFollowGroupInitial",
    5,
    30,
  );
  bindCustomFollowCount("[data-cf-group-more]", "cheeseFollowGroupMore", 5, 30);

  // '더보기·접기' 막대 위치(전용 팔로잉 모든 영역 공통). 기본 '위'(예전과 같음).
  {
    const KEY = "cheeseFollowMoreBarPosition";
    const seg = document.querySelector("[data-cf-more-bar-pos]");
    const reflect = (value) => {
      const current = ["top", "bottom", "both"].includes(value) ? value : "top";
      seg?.querySelectorAll("[data-value]").forEach((button) => {
        const active = button.dataset.value === current;
        button.classList.toggle("is-active", active);
        button.setAttribute("aria-checked", String(active));
      });
    };
    seg?.querySelectorAll("[data-value]").forEach((button) => {
      button.addEventListener("click", () => {
        reflect(button.dataset.value);
        cachedStorageSet({ [KEY]: button.dataset.value });
      });
    });
    void cachedStorageGet([KEY]).then((data) => reflect(data?.[KEY])).catch(() => reflect("top"));
  }

  // ── 즐겨찾기 커스텀 순서 편집기(설정 팝업) ──────────────────────────────
  // 저장키: cheeseFollowFavOrder(channelId 배열), cheeseFollowFavMeta({id,name,imageUrl}[]).
  // 사이드바 드래그와 같은 배열을 공유한다. 여기서 드래그/↑↓ 로 편집 → 저장 → content 반영.
  const CF_FAV_ORDER_KEY = "cheeseFollowFavOrder";
  const CF_FAV_META_KEY = "cheeseFollowFavMeta";
  let cfFavOrder = []; // channelId 순서
  let cfFavMeta = []; // {id,name,imageUrl}
  let cfFavDragId = "";

  // meta + order 를 합쳐, order 순서로 정렬된 {id,name,imageUrl} 배열을 만든다.
  function cfFavMerged() {
    const byId = new Map(cfFavMeta.map((m) => [String(m.id), m]));
    const ids = new Set(cfFavMeta.map((m) => String(m.id)));
    const ordered = cfFavOrder.filter((id) => ids.has(id));
    // order 에 없는 즐겨찾기(신규)는 뒤에 이름순으로 붙인다.
    const rest = cfFavMeta
      .map((m) => String(m.id))
      .filter((id) => !cfFavOrder.includes(id))
      .sort((a, b) =>
        (byId.get(a)?.name || "").localeCompare(byId.get(b)?.name || "", "ko"),
      );
    return [...ordered, ...rest].map((id) => byId.get(id) || { id, name: id });
  }

  function saveCfFavOrder(ids) {
    cfFavOrder = ids.slice();
    try {
      cachedStorageSet({ [CF_FAV_ORDER_KEY]: cfFavOrder });
    } catch {}
  }

  const cfEsc = (s) =>
    String(s == null ? "" : s).replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  function renderCfFavOrderList() {
    const listEl = document.getElementById("cfFavOrderList");
    if (!listEl) return;
    const merged = cfFavMerged();
    if (!merged.length) {
      listEl.innerHTML =
        '<li class="cf-fav-order-empty">즐겨찾기한 채널이 없습니다. 사이드바 목록에서 별표(★)로 지정하세요.</li>';
      return;
    }
    listEl.innerHTML = merged
      .map((m, i) => {
        const img = m.imageUrl
          ? `<img src="${cfEsc(m.imageUrl)}?type=f60_60_na" alt="" width="22" height="22">`
          : '<span class="cf-fav-order-noimg"></span>';
        return (
          `<li class="cf-fav-order-item" draggable="true" data-id="${cfEsc(m.id)}">` +
          `<span class="cf-fav-order-handle" aria-hidden="true">⠿</span>` +
          img +
          `<span class="cf-fav-order-name">${cfEsc(m.name || m.id)}</span>` +
          `<span class="cf-fav-order-btns">` +
          `<button type="button" class="cf-fav-order-up" data-dir="up" aria-label="위로" title="위로"${i === 0 ? " disabled" : ""}>↑</button>` +
          `<button type="button" class="cf-fav-order-down" data-dir="down" aria-label="아래로" title="아래로"${i === merged.length - 1 ? " disabled" : ""}>↓</button>` +
          `</span>` +
          `</li>`
        );
      })
      .join("");
  }
  function moveCfFav(id, dir) {
    const ids = cfFavMerged().map((m) => String(m.id));
    const from = ids.indexOf(id);
    if (from < 0) return;
    const to = dir === "up" ? from - 1 : from + 1;
    if (to < 0 || to >= ids.length) return;
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    saveCfFavOrder(ids);
    renderCfFavOrderList();
  }

  function setupCfFavOrderEditor() {
    const listEl = document.getElementById("cfFavOrderList");
    if (!listEl) return;
    (async () => {
      try {
        const d = await cachedStorageGet([CF_FAV_ORDER_KEY, CF_FAV_META_KEY]);
        cfFavOrder = Array.isArray(d?.[CF_FAV_ORDER_KEY])
          ? d[CF_FAV_ORDER_KEY].map(String)
          : [];
        cfFavMeta = Array.isArray(d?.[CF_FAV_META_KEY])
          ? d[CF_FAV_META_KEY]
          : [];
      } catch {}
      renderCfFavOrderList();
    })();
    // 다른 곳(사이드바 드래그/즐겨찾기 변경)에서 바뀌면 실시간 반영.
    try {
      chrome.storage?.onChanged?.addListener((changes, area) => {
        if (area !== "local") return;
        if (changes[CF_FAV_ORDER_KEY])
          cfFavOrder = (changes[CF_FAV_ORDER_KEY].newValue || []).map(String);
        if (changes[CF_FAV_META_KEY])
          cfFavMeta = changes[CF_FAV_META_KEY].newValue || [];
        if (changes[CF_FAV_ORDER_KEY] || changes[CF_FAV_META_KEY])
          renderCfFavOrderList();
      });
    } catch {}
    // ↑↓ 버튼.
    listEl.addEventListener("click", (e) => {
      const btn = e.target.closest?.("[data-dir]");
      if (!btn) return;
      const li = btn.closest(".cf-fav-order-item");
      if (li) moveCfFav(li.dataset.id, btn.dataset.dir);
    });
    // 드래그 정렬 — 플레이어 버튼 순서와 같은 방식: 드래그 중 실시간으로 DOM 을
    // insertBefore 이동(밀려나는 효과), drop 시 현재 DOM 순서를 읽어 저장한다. 상단 여백
    // 드롭도 after=null(맨 앞) 로 자연히 처리된다.
    let cfDragEl = null;
    // 커서 y 아래에 올 '기준 요소'(그 앞에 dragEl 삽입). 없으면 맨 끝(append).
    const cfDragAfter = (y) => {
      const items = [
        ...listEl.querySelectorAll(
          ".cf-fav-order-item:not(.cf-fav-order-dragging)",
        ),
      ];
      let closest = { offset: -Infinity, el: null };
      for (const child of items) {
        const box = child.getBoundingClientRect();
        const offset = y - box.top - box.height / 2;
        if (offset < 0 && offset > closest.offset)
          closest = { offset, el: child };
      }
      return closest.el;
    };
    listEl.addEventListener("dragstart", (e) => {
      const li = e.target.closest?.(".cf-fav-order-item");
      if (!li) return;
      cfDragEl = li;
      cfFavDragId = li.dataset.id || "";
      e.dataTransfer.effectAllowed = "move";
      // 클래스는 다음 프레임에(드래그 고스트 이미지가 반투명으로 캡처되지 않도록).
      requestAnimationFrame(() => li.classList.add("cf-fav-order-dragging"));
    });
    listEl.addEventListener("dragover", (e) => {
      if (!cfDragEl) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      const after = cfDragAfter(e.clientY);
      if (after == null) listEl.appendChild(cfDragEl);
      else if (after !== cfDragEl) listEl.insertBefore(cfDragEl, after);
    });
    // ⚠ 배치 순서 편집기와 같은 이유로 dragend 에서 확정한다. drop 만 믿으면 항목 사이
    // 여백이나 목록 밖에서 놓았을 때 DOM 은 바뀐 채 저장이 누락된다.
    listEl.addEventListener("drop", (e) => {
      if (!cfDragEl) return;
      e.preventDefault();
    });
    listEl.addEventListener("dragend", () => {
      const dragging = !!cfDragEl;
      cfDragEl?.classList.remove("cf-fav-order-dragging");
      cfDragEl = null;
      cfFavDragId = "";
      if (!dragging) return;
      // 현재 DOM 순서를 즐겨찾기 순서로 저장(리렌더는 onChanged/명시 호출로).
      const ids = [...listEl.querySelectorAll(".cf-fav-order-item")].map(
        (li) => li.dataset.id,
      );
      saveCfFavOrder(ids);
      renderCfFavOrderList();
    });
  }
  // 상태 변수(let) 선언 이후에 호출해야 TDZ 에러가 나지 않는다.
  setupCfFavOrderEditor();

  // 전용 팔로잉 목록 자동 갱신 주기 — 끔/30/60/커스텀 세그먼티드(기존 팔로우 갱신과 동일).
  const CF_REFRESH_KEY = "cheeseFollowCustomRefreshSec";
  const CF_REFRESH_PRESETS = [0, 30, 60];
  // ⚠ 커스텀 기본값은 프리셋(30·60)과 겹치면 안 된다. 예전 기본값 30 은 프리셋과 같아, 저장값이 끔·30·60 인 상태에서
  //   커스텀을 누르면 입력칸 30 → '30초' 버튼이 켜져 커스텀을 고를 수 없었다(입력값을 바꿔야만 골라졌다).
  const CF_REFRESH_CUSTOM_DEFAULT = 15;
  const cfRefreshButtons = Array.from(
    document.querySelectorAll("[data-cf-refresh]"),
  );
  const cfRefreshCustomRow = document.getElementById("cfRefreshCustomRow");
  const cfRefreshCustomSec = document.getElementById("cfRefreshCustomSec");
  if (cfRefreshButtons.length) {
    const clampCustom = (n, def) => {
      const v = Math.round(Number(n));
      return Number.isFinite(v) ? Math.min(600, Math.max(3, v)) : def;
    };
    function reflectCfRefresh(secRaw) {
      let sec = Number(secRaw);
      if (!Number.isFinite(sec) || sec <= 0) sec = 0;
      const activeKey =
        sec === 0
          ? "0"
          : CF_REFRESH_PRESETS.includes(sec)
            ? String(sec)
            : "custom";
      cfRefreshButtons.forEach((btn) => {
        const active = btn.dataset.cfRefresh === activeKey;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-checked", String(active));
      });
      if (cfRefreshCustomRow)
        cfRefreshCustomRow.hidden = activeKey !== "custom";
    }
    function saveCfCustom() {
      const sec = clampCustom(
        cfRefreshCustomSec?.value,
        CF_REFRESH_CUSTOM_DEFAULT,
      );
      if (cfRefreshCustomSec) cfRefreshCustomSec.value = String(sec);
      try {
        cachedStorageSet({ [CF_REFRESH_KEY]: sec });
      } catch {}
    }
    (async () => {
      let sec = 0;
      try {
        const d = await cachedStorageGet(CF_REFRESH_KEY);
        if (d?.[CF_REFRESH_KEY] != null) sec = d[CF_REFRESH_KEY];
      } catch {}
      const n = Number(sec);
      const customInit =
        Number.isFinite(n) &&
        n >= 3 &&
        n <= 600 &&
        !CF_REFRESH_PRESETS.includes(n)
          ? Math.round(n)
          : CF_REFRESH_CUSTOM_DEFAULT;
      if (cfRefreshCustomSec) cfRefreshCustomSec.value = String(customInit);
      reflectCfRefresh(sec);
    })();
    cfRefreshButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.cfRefresh;
        if (key === "custom") {
          // 입력칸이 프리셋 값(30·60)이면 커스텀이 골라지지 않으므로 커스텀 기본값으로 바꾼다.
          const typed = clampCustom(cfRefreshCustomSec?.value, CF_REFRESH_CUSTOM_DEFAULT);
          if (cfRefreshCustomSec && CF_REFRESH_PRESETS.includes(typed)) {
            cfRefreshCustomSec.value = String(CF_REFRESH_CUSTOM_DEFAULT);
          }
          reflectCfRefresh(
            Number(cfRefreshCustomSec?.value) || CF_REFRESH_CUSTOM_DEFAULT,
          );
          saveCfCustom();
        } else {
          const sec = Number(key);
          reflectCfRefresh(sec);
          try {
            cachedStorageSet({ [CF_REFRESH_KEY]: sec });
          } catch {}
        }
      });
    });
    cfRefreshCustomSec?.addEventListener("change", saveCfCustom);
  }

  // 되감기 바는 '라이브 되감기 숨김'과 독립적으로 표시할 수 있다. 되감기 숨김은
  // 되감기/앞으로 '버튼'만 숨기고, 바(드래그·방향키 seek)는 이 토글만 따른다. 그래서
  // 되감기 숨김이 켜져 있어도 이 토글을 잠그지 않는다(예전에는 잠갔던 것을 해제).

  // ── 되감기·앞으로 간격(3~60초, 기본 10) ──────────────────────────────────
  const SEEK_STEP_KEY = "cheeseSeekStepS";
  const seekStepInput = document.querySelector("[data-seek-step]");
  function clampSeekStep(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return 10;
    return Math.min(60, Math.max(3, Math.round(n)));
  }
  if (seekStepInput) {
    (async () => {
      try {
        const d = await cachedStorageGet(SEEK_STEP_KEY);
        seekStepInput.value = String(clampSeekStep(d?.[SEEK_STEP_KEY] ?? 10));
      } catch {
        seekStepInput.value = "10";
      }
    })();
    const save = () => {
      const v = clampSeekStep(seekStepInput.value);
      seekStepInput.value = String(v); // 범위 밖 입력 보정
      try {
        cachedStorageSet({ [SEEK_STEP_KEY]: v });
      } catch {}
    };
    seekStepInput.addEventListener("change", save);
    seekStepInput.addEventListener("blur", save);
  }

  // ── 다시보기 되감기·앞으로 간격(1~120초, 치지직 기본 5) ─────────────────────
  const VOD_SEEK_STEP_KEY = "cheeseVodSeekStepS";
  const VOD_SEEK_STEP_DEFAULT = 5;
  const vodSeekStepInput = document.querySelector("[data-vod-seek-step]");
  const vodSeekStepReset = document.querySelector("[data-vod-seek-step-reset]");
  function clampVodSeekStep(v) {
    const n = Number(v);
    if (v === "" || v === null || v === undefined || !Number.isFinite(n)) return VOD_SEEK_STEP_DEFAULT;
    return Math.min(120, Math.max(1, Math.round(n)));
  }
  if (vodSeekStepInput) {
    (async () => {
      try {
        const d = await cachedStorageGet(VOD_SEEK_STEP_KEY);
        vodSeekStepInput.value = String(clampVodSeekStep(d?.[VOD_SEEK_STEP_KEY]));
      } catch {
        vodSeekStepInput.value = String(VOD_SEEK_STEP_DEFAULT);
      }
    })();
    const save = () => {
      const v = clampVodSeekStep(vodSeekStepInput.value);
      vodSeekStepInput.value = String(v); // 범위 밖 입력 보정
      try {
        cachedStorageSet({ [VOD_SEEK_STEP_KEY]: v });
      } catch {}
    };
    vodSeekStepInput.addEventListener("change", save);
    vodSeekStepInput.addEventListener("blur", save);
    vodSeekStepReset?.addEventListener("click", () => {
      vodSeekStepInput.value = String(VOD_SEEK_STEP_DEFAULT);
      save();
    });
  }

  // ── 통나무파워 내역 보관 기간(7~3650일, 기본 90) ─────────────────────────
  // content.js 의 normalizeLogPowerLogDays 와 같은 범위를 쓴다. 값을 바꾸면
  // 다음 기록이 쌓일 때 그 기준으로 오래된 항목이 정리된다.
  // 0 = 제한 없음(content.js normalizeLogPowerLogDays 와 같은 약속).
  const LOG_DAYS_KEY = "cheeseLogPowerLogDays";
  const logDaysInput = document.querySelector("[data-log-days]");
  const logDaysOff = document.querySelector("[data-log-days-off]");
  const LOG_DAYS_LAST_KEY = "cheeseLogPowerLogDaysLast"; // 제한 없음 해제 시 되돌릴 값

  function clampLogDays(v) {
    // ⚠ Number("") 는 0 이라 그냥 clamp 하면 최소값(7일)이 된다. 칸을 비우고
    //   빠져나갔을 뿐인데 보관 기간이 확 줄면 기록이 대량으로 지워진다.
    if (v == null || String(v).trim() === "") return 90;
    const n = Number(v);
    if (!Number.isFinite(n)) return 90;
    return Math.min(3650, Math.max(7, Math.round(n)));
  }

  function reflectLogDays(days) {
    const off = days === 0;
    if (logDaysOff) logDaysOff.checked = off;
    if (logDaysInput) {
      // 제한 없음일 때는 숫자를 못 고치게 막는다(0 을 보여 주면 헷갈린다).
      logDaysInput.disabled = off;
      logDaysInput.closest(".settings-item")?.classList.toggle("is-off", off);
    }
  }

  if (logDaysInput || logDaysOff) {
    (async () => {
      let days = 90;
      let last = 90;
      try {
        const d = await cachedStorageGet([LOG_DAYS_KEY, LOG_DAYS_LAST_KEY]);
        const raw = d?.[LOG_DAYS_KEY];
        days = raw === 0 ? 0 : clampLogDays(raw ?? 90);
        last = clampLogDays(d?.[LOG_DAYS_LAST_KEY] ?? (days || 90));
      } catch {}
      if (logDaysInput) logDaysInput.value = String(days || last);
      reflectLogDays(days);
    })();

    const saveDays = () => {
      if (!logDaysInput || logDaysInput.disabled) return;
      const v = clampLogDays(logDaysInput.value);
      logDaysInput.value = String(v); // 범위 밖 입력 보정
      try {
        cachedStorageSet({ [LOG_DAYS_KEY]: v, [LOG_DAYS_LAST_KEY]: v });
      } catch {}
    };
    logDaysInput?.addEventListener("change", saveDays);
    logDaysInput?.addEventListener("blur", saveDays);

    logDaysOff?.addEventListener("change", () => {
      const off = logDaysOff.checked;
      // 끌 때는 마지막으로 쓰던 일수로 되돌린다(입력칸에 남아 있는 값).
      const back = clampLogDays(logDaysInput?.value ?? 90);
      reflectLogDays(off ? 0 : back);
      try {
        cachedStorageSet(
          off ? { [LOG_DAYS_KEY]: 0 } : { [LOG_DAYS_KEY]: back },
        );
      } catch {}
    });
  }


  // ── 수신함 방송 변경 탭 보관 기간(1~365일, 기본 30) ───────────────────────
  {
    const { RETENTION_KEY, normalizeRetentionDays } = CheeseLiveChange;
    const input = document.querySelector("[data-live-change-days]");
    if (input) {
      void cachedStorageGet([RETENTION_KEY]).then((data) => {
        input.value = String(normalizeRetentionDays(data?.[RETENTION_KEY]));
      }).catch(() => {
        input.value = String(normalizeRetentionDays(null));
      });
      const saveDays = () => {
        const days = normalizeRetentionDays(input.value);
        input.value = String(days); // 범위 밖·빈 칸 보정
        cachedStorageSet({ [RETENTION_KEY]: days });
      };
      input.addEventListener("change", saveDays);
      input.addEventListener("blur", saveDays);
    }
  }

  // 항목 제목 옆 (i) 버튼 → 같은 키를 가진 안내 패널 토글. 위임 1회 바인딩이라
  // 이후 다른 항목에 같은 마크업을 추가해도 그대로 동작한다.
  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-settings-info]");
    if (!button) return;
    event.preventDefault();
    const key = button.dataset.settingsInfo;
    const panel = document.querySelector(`[data-settings-info-panel="${key}"]`);
    if (!panel) return;
    const next = panel.hidden;
    panel.hidden = !next;
    button.setAttribute("aria-expanded", String(next));
  });









  // ── 카테고리 동영상 필터(전역, 기본 OFF) ──────────────────────────────────
  const CATEGORY_VIDEO_FILTER_KEY = "cheeseCategoryVideoFilter";
  const CATEGORY_VIDEO_CANDIDATE_LIMIT_KEY =
    "cheeseCategoryVideoCandidateLimit";
  const CATEGORY_VIDEO_CANDIDATE_LIMIT_DEFAULT = 2000;
  const CATEGORY_VIDEO_CANDIDATE_LIMITS = new Set([
    500, 1000, 2000, 3000, 5000,
  ]);
  const categoryVideoFilterInput = document.querySelector(
    "[data-category-video-filter]",
  );
  const categoryVideoCandidatePicker = document.querySelector(
    "[data-category-video-candidate-picker]",
  );
  const categoryVideoCandidateTrigger =
    categoryVideoCandidatePicker?.querySelector(
      "[data-category-video-candidate-trigger]",
    );
  const categoryVideoCandidateLabel =
    categoryVideoCandidatePicker?.querySelector(
      "[data-category-video-candidate-label]",
    );
  const categoryVideoCandidateList =
    categoryVideoCandidatePicker?.querySelector(
      "[data-category-video-candidate-list]",
    );
  const normalizeCategoryVideoCandidateLimit = (value) => {
    const number = Number(value);
    return CATEGORY_VIDEO_CANDIDATE_LIMITS.has(number)
      ? number
      : CATEGORY_VIDEO_CANDIDATE_LIMIT_DEFAULT;
  };
  const reflectCategoryVideoCandidateLimit = (value) => {
    const normalized = normalizeCategoryVideoCandidateLimit(value);
    if (categoryVideoCandidatePicker) {
      categoryVideoCandidatePicker.dataset.value = String(normalized);
    }
    if (categoryVideoCandidateLabel) {
      categoryVideoCandidateLabel.textContent = `${normalized.toLocaleString("ko-KR")}개`;
    }
    categoryVideoCandidateList
      ?.querySelectorAll("[role='option'][data-value]")
      .forEach((option) => {
        option.setAttribute(
          "aria-selected",
          String(Number(option.dataset.value) === normalized),
        );
      });
    return normalized;
  };
  const closeCategoryVideoCandidatePicker = () => {
    categoryVideoCandidatePicker?.classList.remove("is-open");
    categoryVideoCandidateTrigger?.setAttribute("aria-expanded", "false");
    if (categoryVideoCandidateList) categoryVideoCandidateList.hidden = true;
  };
  const positionCategoryVideoCandidateList = () => {
    if (!categoryVideoCandidateTrigger || !categoryVideoCandidateList) return;
    const rect = categoryVideoCandidateTrigger.getBoundingClientRect();
    categoryVideoCandidateList.style.left = `${Math.round(rect.left)}px`;
    categoryVideoCandidateList.style.top = `${Math.round(rect.bottom + 4)}px`;
    categoryVideoCandidateList.style.minWidth = `${Math.round(rect.width)}px`;
    categoryVideoCandidateList.style.maxHeight = `${Math.max(
      140,
      window.innerHeight - rect.bottom - 16,
    )}px`;
  };
  const openCategoryVideoCandidatePicker = () => {
    if (
      !categoryVideoCandidatePicker ||
      !categoryVideoCandidateTrigger ||
      !categoryVideoCandidateList
    ) {
      return;
    }
    categoryVideoCandidatePicker.classList.add("is-open");
    categoryVideoCandidateTrigger.setAttribute("aria-expanded", "true");
    categoryVideoCandidateList.hidden = false;
    positionCategoryVideoCandidateList();
  };
  if (categoryVideoFilterInput) {
    (async () => {
      let on = false;
      try {
        const data = await cachedStorageGet(CATEGORY_VIDEO_FILTER_KEY);
        on = data?.[CATEGORY_VIDEO_FILTER_KEY] === true;
      } catch {}
      categoryVideoFilterInput.checked = on;
    })();
    categoryVideoFilterInput.addEventListener("change", () => {
      cachedStorageSet({
        [CATEGORY_VIDEO_FILTER_KEY]: categoryVideoFilterInput.checked,
      });
    });
  }
  if (categoryVideoCandidatePicker) {
    (async () => {
      let value = CATEGORY_VIDEO_CANDIDATE_LIMIT_DEFAULT;
      try {
        const data = await cachedStorageGet(CATEGORY_VIDEO_CANDIDATE_LIMIT_KEY);
        value = normalizeCategoryVideoCandidateLimit(
          data?.[CATEGORY_VIDEO_CANDIDATE_LIMIT_KEY],
        );
      } catch {}
      reflectCategoryVideoCandidateLimit(value);
    })();
    categoryVideoCandidateTrigger?.addEventListener("click", () => {
      if (categoryVideoCandidatePicker.classList.contains("is-open")) {
        closeCategoryVideoCandidatePicker();
      } else {
        openCategoryVideoCandidatePicker();
      }
    });
    categoryVideoCandidateList?.addEventListener("click", (event) => {
      const option = event.target.closest("[role='option'][data-value]");
      if (!option) return;
      const value = reflectCategoryVideoCandidateLimit(option.dataset.value);
      cachedStorageSet({ [CATEGORY_VIDEO_CANDIDATE_LIMIT_KEY]: value });
      closeCategoryVideoCandidatePicker();
      categoryVideoCandidateTrigger?.focus();
    });
    categoryVideoCandidateList?.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      closeCategoryVideoCandidatePicker();
      categoryVideoCandidateTrigger?.focus();
    });
    document.addEventListener("click", (event) => {
      if (!categoryVideoCandidatePicker.contains(event.target)) {
        closeCategoryVideoCandidatePicker();
      }
    });
    let categoryVideoCandidatePositionFrame = 0;
    const scheduleCategoryVideoCandidatePosition = () => {
      if (!categoryVideoCandidatePicker.classList.contains("is-open")) return;
      cancelAnimationFrame(categoryVideoCandidatePositionFrame);
      categoryVideoCandidatePositionFrame = requestAnimationFrame(() => {
        categoryVideoCandidatePositionFrame = 0;
        if (!categoryVideoCandidatePicker.classList.contains("is-open")) return;
        const rect = categoryVideoCandidateTrigger?.getBoundingClientRect();
        const panelRect = panelsScroll?.getBoundingClientRect();
        if (
          !rect ||
          (panelRect &&
            (rect.bottom < panelRect.top || rect.top > panelRect.bottom))
        ) {
          closeCategoryVideoCandidatePicker();
          return;
        }
        positionCategoryVideoCandidateList();
      });
    };
    document.addEventListener(
      "scroll",
      (event) => {
        if (
          categoryVideoCandidatePicker.classList.contains("is-open") &&
          !categoryVideoCandidateList?.contains(event.target)
        ) {
          scheduleCategoryVideoCandidatePosition();
        }
      },
      true,
    );
    window.addEventListener("resize", scheduleCategoryVideoCandidatePosition);
  }

  // ── 탭 복귀 시 검색 자동 초기화(전역, 기본 OFF) ───────────────────────────
  const SEARCH_RESET_ON_RETURN_KEY = "cheeseSearchResetOnReturn";
  const searchResetInput = document.querySelector(
    "[data-search-reset-on-return]",
  );
  if (searchResetInput) {
    (async () => {
      let on = false; // 기본 꺼짐
      try {
        const d = await cachedStorageGet(SEARCH_RESET_ON_RETURN_KEY);
        on = d?.[SEARCH_RESET_ON_RETURN_KEY] === true;
      } catch {}
      searchResetInput.checked = on;
    })();
    searchResetInput.addEventListener("change", () => {
      try {
        cachedStorageSet({
          [SEARCH_RESET_ON_RETURN_KEY]: searchResetInput.checked,
        });
      } catch {}
    });
  }

  // ── 채널 라이브 바로가기 버튼(전역, 기본 ON) ──────────────────────────────
  // 체크=표시. 미설정이면 표시(true)가 기본.
  // ── 팔로워 수 정확히 보기(호버 툴팁, 기본 OFF) ────────────────────────────
  const FOLLOWER_EXACT_KEY = "cheeseFollowerExact";
  const followerExactInput = document.querySelector("[data-follower-exact]");
  async function loadFollowerExact() {
    let on = false; // 기본 OFF
    try {
      const data = await cachedStorageGet(FOLLOWER_EXACT_KEY);
      on = data?.[FOLLOWER_EXACT_KEY] === true;
    } catch {}
    if (followerExactInput) followerExactInput.checked = on;
  }
  followerExactInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({ [FOLLOWER_EXACT_KEY]: followerExactInput.checked });
    } catch {}
  });
  loadFollowerExact();

  const CHANNEL_LIVE_BUTTON_KEY = "cheeseChannelLiveButton";
  const channelLiveButtonInput = document.querySelector(
    "[data-channel-live-button]",
  );

  async function loadChannelLiveButton() {
    let on = true;
    try {
      const data = await cachedStorageGet(CHANNEL_LIVE_BUTTON_KEY);
      on = data?.[CHANNEL_LIVE_BUTTON_KEY] !== false; // 미설정/true=표시
    } catch {}
    if (channelLiveButtonInput) channelLiveButtonInput.checked = on;
  }

  channelLiveButtonInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [CHANNEL_LIVE_BUTTON_KEY]: channelLiveButtonInput.checked,
      });
    } catch {}
  });
  loadChannelLiveButton();

  // 방송 시작하면 탭 자동 열기: 스위치(미설정 = 켬)와 고른 채널 목록(채널 홈 '자동 열기' 단추로 넣는다, 여기서는 빼기만).
  const LIVE_AUTO_OPEN_KEY = "cheeseLiveAutoOpen";
  const LIVE_AUTO_OPEN_CHANNELS_KEY = "cheeseLiveAutoOpenChannels";
  const LIVE_AUTO_OPEN_MAX = 20;
  const liveAutoOpenInput = document.querySelector("[data-live-auto-open]");
  const liveAutoOpenList = document.querySelector("[data-live-auto-open-list]");
  let liveAutoOpenChannels = [];

  function renderLiveAutoOpenChannels() {
    const count = document.querySelector("[data-live-auto-open-count]");
    if (count) count.textContent = `${liveAutoOpenChannels.length} / ${LIVE_AUTO_OPEN_MAX}개`;
    if (!liveAutoOpenList) return;
    if (!liveAutoOpenChannels.length) {
      liveAutoOpenList.innerHTML =
        '<p class="settings-memo-empty">고른 채널이 없습니다. 채널 홈 탭 줄의 \'자동 열기\' 단추로 고릅니다.</p>';
      return;
    }
    liveAutoOpenList.innerHTML = liveAutoOpenChannels
      .map((item) => {
        const name = item.name || `${item.id.slice(0, 8)}…`;
        const thumb = item.image
          ? `<img class="settings-emoticon-thumb" src="${escapeHtml(item.image)}" alt="" width="20" height="20" loading="lazy">`
          : "";
        return (
          `<span class="settings-bot-chip" title="${escapeHtml(name)}">` +
          thumb +
          `<span class="settings-emoticon-name">${escapeHtml(name)}</span>` +
          `<button type="button" data-live-auto-open-remove="${escapeHtml(item.id)}" aria-label="${escapeHtml(name)} 자동 열기 끄기">✕</button></span>`
        );
      })
      .join("");
  }

  async function loadLiveAutoOpen() {
    try {
      const data = await cachedStorageGet([LIVE_AUTO_OPEN_KEY, LIVE_AUTO_OPEN_CHANNELS_KEY]);
      if (liveAutoOpenInput) liveAutoOpenInput.checked = data?.[LIVE_AUTO_OPEN_KEY] !== false;
      liveAutoOpenChannels = normalizeLiveAutoOpenChannels(data?.[LIVE_AUTO_OPEN_CHANNELS_KEY]) || [];
    } catch {}
    renderLiveAutoOpenChannels();
  }
  liveAutoOpenInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({ [LIVE_AUTO_OPEN_KEY]: liveAutoOpenInput.checked });
    } catch {}
  });
  liveAutoOpenList?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-live-auto-open-remove]");
    if (!button) return;
    liveAutoOpenChannels = liveAutoOpenChannels.filter((item) => item.id !== button.dataset.liveAutoOpenRemove);
    renderLiveAutoOpenChannels();
    try {
      cachedStorageSet({ [LIVE_AUTO_OPEN_CHANNELS_KEY]: liveAutoOpenChannels });
    } catch {}
  });
  try {
    chrome.storage?.onChanged?.addListener((changes, area) => {
      if (area !== "local" || !changes[LIVE_AUTO_OPEN_CHANNELS_KEY]) return;
      liveAutoOpenChannels = normalizeLiveAutoOpenChannels(changes[LIVE_AUTO_OPEN_CHANNELS_KEY].newValue) || [];
      renderLiveAutoOpenChannels();
    });
  } catch {}
  loadLiveAutoOpen();
  // 자동으로 연 탭으로 바로 넘어갈지(focus) 뒤에 열어 두기만 할지(background, 미설정 값). background.js 가 읽는다.
  bindStringSegmented(
    document.querySelector("[data-live-auto-open-mode]"),
    "live-auto-open-mode-value",
    "cheeseLiveAutoOpenMode",
    ["background", "focus"],
    "background",
  );

  // 중간광고 중 미니플레이어(원래 방송) 음소거 해제. 기본 OFF(광고 소리와 겹칠 수 있음).
  const AD_MINI_UNMUTE_KEY = "cheeseAdMiniplayerUnmute";
  const adMiniUnmuteInput = document.querySelector("[data-ad-mini-unmute]");
  async function loadAdMiniUnmute() {
    let on = false;
    try {
      const data = await cachedStorageGet(AD_MINI_UNMUTE_KEY);
      on = data?.[AD_MINI_UNMUTE_KEY] === true; // 미설정=기본 OFF
    } catch {}
    if (adMiniUnmuteInput) adMiniUnmuteInput.checked = on;
  }
  // '원래 음소거였으면 유지' 하위 옵션(기본 ON). 위 음소거 해제가 꺼져 있으면 의미가
  // 없으므로 비활성화(흐림)한다.
  const AD_MINI_KEEP_MUTED_KEY = "cheeseAdMiniplayerKeepMuted";
  const adMiniKeepMutedInput = document.querySelector(
    "[data-ad-mini-keep-muted]",
  );
  function reflectAdMiniKeepMutedEnabled() {
    const parentOn = !!adMiniUnmuteInput?.checked;
    if (!adMiniKeepMutedInput) return;
    adMiniKeepMutedInput.disabled = !parentOn;
    adMiniKeepMutedInput
      .closest(".settings-item")
      ?.classList.toggle("is-locked", !parentOn);
  }
  async function loadAdMiniKeepMuted() {
    let on = true;
    try {
      const data = await cachedStorageGet(AD_MINI_KEEP_MUTED_KEY);
      on = data?.[AD_MINI_KEEP_MUTED_KEY] !== false; // 미설정=기본 ON
    } catch {}
    if (adMiniKeepMutedInput) adMiniKeepMutedInput.checked = on;
    reflectAdMiniKeepMutedEnabled();
  }
  adMiniKeepMutedInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [AD_MINI_KEEP_MUTED_KEY]: adMiniKeepMutedInput.checked,
      });
    } catch {}
  });

  adMiniUnmuteInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [AD_MINI_UNMUTE_KEY]: adMiniUnmuteInput.checked,
      });
    } catch {}
    reflectAdMiniKeepMutedEnabled(); // 부모 토글 변화 시 하위 활성/비활성 갱신
  });
  loadAdMiniUnmute();
  loadAdMiniKeepMuted();

  // 스크린샷 저장 전 미리보기(저장/취소 확인). 기본 OFF(바로 저장).
  const SCREENSHOT_PREVIEW_KEY = "cheeseScreenshotPreview";
  const screenshotPreviewInput = document.querySelector(
    "[data-screenshot-preview]",
  );
  async function loadScreenshotPreview() {
    let on = false;
    try {
      const data = await cachedStorageGet(SCREENSHOT_PREVIEW_KEY);
      on = data?.[SCREENSHOT_PREVIEW_KEY] === true; // 미설정=기본 OFF
    } catch {}
    if (screenshotPreviewInput) screenshotPreviewInput.checked = on;
  }
  screenshotPreviewInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [SCREENSHOT_PREVIEW_KEY]: screenshotPreviewInput.checked,
      });
    } catch {}
  });
  loadScreenshotPreview();

  // 스크린샷 파일 이름 형식. 항목 단추로 커서 자리에 넣고, 예시 이름을 바로 보여 준다.
  // 규칙은 치지직 페이지와 같은 screenshotName.js 를 쓴다(빈 값 = 기본 형식).
  const SCREENSHOT_NAME_FORMAT_KEY = "cheeseScreenshotNameFormat";
  const screenshotNames = globalThis.CheeseScreenshotName;
  const screenshotNameInput = document.querySelector("[data-screenshot-name-format]");
  const screenshotNamePreview = document.querySelector("[data-screenshot-name-preview]");
  let screenshotNameSaveTimer = 0;
  function renderScreenshotNamePreview() {
    if (!screenshotNamePreview || !screenshotNames) return;
    const now = Date.now();
    const sample = screenshotNames.format(screenshotNameInput?.value, {
      channel: "치즈채널",
      title: "오늘의 방송",
      category: "종합 게임",
      at: now,
      broadcastAt: now - 3000,
    });
    screenshotNamePreview.textContent = `예: ${sample}.png`;
  }
  function saveScreenshotNameFormat() {
    clearTimeout(screenshotNameSaveTimer);
    const value = String(screenshotNameInput?.value || "").trim();
    try {
      cachedStorageSet({
        [SCREENSHOT_NAME_FORMAT_KEY]:
          !screenshotNames || value === screenshotNames.DEFAULT ? "" : value,
      });
    } catch {}
  }
  screenshotNameInput?.addEventListener("input", () => {
    renderScreenshotNamePreview();
    clearTimeout(screenshotNameSaveTimer);
    screenshotNameSaveTimer = setTimeout(saveScreenshotNameFormat, 400);
  });
  screenshotNameInput?.addEventListener("change", saveScreenshotNameFormat);
  document.querySelectorAll("[data-screenshot-name-token]").forEach((button) => {
    button.addEventListener("click", () => {
      if (!screenshotNameInput) return;
      const token = `{${button.dataset.screenshotNameToken}}`;
      const value = screenshotNameInput.value;
      const start = screenshotNameInput.selectionStart ?? value.length;
      const end = screenshotNameInput.selectionEnd ?? start;
      if (value.length - (end - start) + token.length > screenshotNameInput.maxLength) return;
      screenshotNameInput.value = value.slice(0, start) + token + value.slice(end);
      screenshotNameInput.focus();
      screenshotNameInput.setSelectionRange(start + token.length, start + token.length);
      renderScreenshotNamePreview();
      saveScreenshotNameFormat();
    });
  });
  document.querySelector("[data-screenshot-name-reset]")?.addEventListener("click", () => {
    if (!screenshotNameInput || !screenshotNames) return;
    screenshotNameInput.value = screenshotNames.DEFAULT;
    renderScreenshotNamePreview();
    saveScreenshotNameFormat();
  });
  void (async () => {
    let value = "";
    try {
      const data = await cachedStorageGet(SCREENSHOT_NAME_FORMAT_KEY);
      value = typeof data?.[SCREENSHOT_NAME_FORMAT_KEY] === "string" ? data[SCREENSHOT_NAME_FORMAT_KEY] : "";
    } catch {}
    if (screenshotNameInput) screenshotNameInput.value = value || screenshotNames?.DEFAULT || "";
    renderScreenshotNamePreview();
  })();

  // 멀티뷰 칸 크기 기억: layout=배치별로 기억 | session=이번 시청 동안만 | reset=배치 바꾸면 초기화(기본).
  const MULTIVIEW_TRACK_MEMORY_KEY = "cheeseMultiviewTrackMemory";
  const multiviewTrackMemoryButtons = Array.from(
    document.querySelectorAll("[data-multiview-track-memory-value]"),
  );
  const normalizeTrackMemory = (value) =>
    ["layout", "session", "reset"].includes(value) ? value : "reset";
  function reflectMultiviewTrackMemory(value) {
    const mode = normalizeTrackMemory(value);
    multiviewTrackMemoryButtons.forEach((button) => {
      const active = button.dataset.multiviewTrackMemoryValue === mode;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-checked", String(active));
    });
  }
  multiviewTrackMemoryButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const mode = normalizeTrackMemory(button.dataset.multiviewTrackMemoryValue);
      reflectMultiviewTrackMemory(mode);
      try {
        cachedStorageSet({ [MULTIVIEW_TRACK_MEMORY_KEY]: mode });
      } catch {}
    });
  });
  void (async () => {
    let mode = "reset";
    try {
      const data = await cachedStorageGet(MULTIVIEW_TRACK_MEMORY_KEY);
      mode = normalizeTrackMemory(data?.[MULTIVIEW_TRACK_MEMORY_KEY]);
    } catch {}
    reflectMultiviewTrackMemory(mode);
  })();

  // 다시보기 채팅 시간 클릭 이동 위치(채팅 시점보다 몇 초 앞). 0 | 3(기본) | 5 | 10.
  const CHAT_TIME_SEEK_OFFSET_KEY = "cheeseChatTimeSeekOffset";
  const chatTimeSeekOffsetButtons = Array.from(
    document.querySelectorAll("[data-chat-time-seek-offset-value]"),
  );
  const normalizeChatTimeSeekOffset = (value) =>
    [0, 3, 5, 10].includes(Number(value)) ? Number(value) : 3;
  function reflectChatTimeSeekOffset(value) {
    const offset = normalizeChatTimeSeekOffset(value);
    chatTimeSeekOffsetButtons.forEach((button) => {
      const active = Number(button.dataset.chatTimeSeekOffsetValue) === offset;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-checked", String(active));
    });
  }
  chatTimeSeekOffsetButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const offset = normalizeChatTimeSeekOffset(button.dataset.chatTimeSeekOffsetValue);
      reflectChatTimeSeekOffset(offset);
      try {
        cachedStorageSet({ [CHAT_TIME_SEEK_OFFSET_KEY]: offset });
      } catch {}
    });
  });
  void (async () => {
    let offset = 3;
    try {
      const data = await cachedStorageGet(CHAT_TIME_SEEK_OFFSET_KEY);
      offset = normalizeChatTimeSeekOffset(data?.[CHAT_TIME_SEEK_OFFSET_KEY]);
    } catch {}
    reflectChatTimeSeekOffset(offset);
  })();

  // 채팅 입력창 후원 도구: 모두 표시(기본) | '후원하기' 문구 숨김 | 후원 버튼 숨김 | 모두 숨김.
  const CHAT_DONATION_TOOLS_KEY = "cheeseChatDonationTools";
  const chatDonationToolsButtons = Array.from(
    document.querySelectorAll("[data-chat-donation-tools-value]"),
  );
  const normalizeChatDonationTools = (value) =>
    ["hide-text", "hide-buttons", "hide-all"].includes(value) ? value : "show";
  function reflectChatDonationTools(value) {
    const mode = normalizeChatDonationTools(value);
    chatDonationToolsButtons.forEach((button) => {
      const active = button.dataset.chatDonationToolsValue === mode;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-checked", String(active));
    });
  }
  chatDonationToolsButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const mode = normalizeChatDonationTools(button.dataset.chatDonationToolsValue);
      reflectChatDonationTools(mode);
      try {
        cachedStorageSet({ [CHAT_DONATION_TOOLS_KEY]: mode });
      } catch {}
    });
  });
  void (async () => {
    let mode = "show";
    try {
      const data = await cachedStorageGet(CHAT_DONATION_TOOLS_KEY);
      mode = normalizeChatDonationTools(data?.[CHAT_DONATION_TOOLS_KEY]);
    } catch {}
    reflectChatDonationTools(mode);
  })();

  // 스크린샷 버튼 동작: 파일 저장(기본) | 클립보드 복사.
  const SCREENSHOT_ACTION_KEY = "cheeseScreenshotAction";
  const screenshotActionButtons = Array.from(
    document.querySelectorAll("[data-screenshot-action-value]"),
  );
  const normalizeScreenshotAction = (value) => (value === "copy" ? "copy" : "save");
  function reflectScreenshotAction(value) {
    const action = normalizeScreenshotAction(value);
    screenshotActionButtons.forEach((button) => {
      const active = button.dataset.screenshotActionValue === action;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-checked", String(active));
    });
  }
  screenshotActionButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const action = normalizeScreenshotAction(button.dataset.screenshotActionValue);
      reflectScreenshotAction(action);
      try {
        cachedStorageSet({ [SCREENSHOT_ACTION_KEY]: action });
      } catch {}
    });
  });
  void (async () => {
    let action = "save";
    try {
      const data = await cachedStorageGet(SCREENSHOT_ACTION_KEY);
      action = normalizeScreenshotAction(data?.[SCREENSHOT_ACTION_KEY]);
    } catch {}
    reflectScreenshotAction(action);
  })();

  // 스크린샷 대화상자 없이 바로 저장(saveAs 반대). 기본 ON. 단 Whale은 자체 다운로드
  // 확인창이 있어 이 옵션으로 못 없애므로, Whale이면 토글을 비활성화하고 안내한다.
  const SCREENSHOT_DIRECT_SAVE_KEY = "cheeseScreenshotDirectSave";
  const screenshotDirectInput = document.querySelector(
    "[data-screenshot-direct-save]",
  );
  const isWhale = /Whale/i.test(navigator.userAgent);
  async function loadScreenshotDirectSave() {
    let on = true;
    try {
      const data = await cachedStorageGet(SCREENSHOT_DIRECT_SAVE_KEY);
      on = data?.[SCREENSHOT_DIRECT_SAVE_KEY] !== false; // 미설정=기본 ON
    } catch {}
    if (screenshotDirectInput) screenshotDirectInput.checked = on;
    if (isWhale && screenshotDirectInput) {
      // Whale: 이 옵션으로 브라우저 확인창을 없앨 수 없으므로 비활성화 + 안내.
      screenshotDirectInput.disabled = true;
      screenshotDirectInput
        .closest(".settings-item")
        ?.classList.add("is-locked");
      const desc = document.querySelector("[data-screenshot-direct-save-desc]");
      if (desc) {
        desc.textContent =
          "웨일(Whale)은 브라우저 자체 다운로드 확인창이 있어 이 옵션으로 끌 수 없습니다. 웨일 설정 > 다운로드에서 변경하세요.";
      }
    }
  }
  screenshotDirectInput?.addEventListener("change", () => {
    if (isWhale) return; // 비활성 상태
    try {
      cachedStorageSet({
        [SCREENSHOT_DIRECT_SAVE_KEY]: screenshotDirectInput.checked,
      });
    } catch {}
  });
  loadScreenshotDirectSave();

  // ── 채널 프로필 모서리(기본 OFF, 0~50%) ─────────────────────────────────
  const CHANNEL_PROFILE_RADIUS_ENABLED_KEY =
    "cheeseChannelProfileRadiusEnabled";
  const CHANNEL_PROFILE_RADIUS_KEY = "cheeseChannelProfileRadius";
  const channelProfileRadiusEnabledInput = document.querySelector(
    "[data-channel-profile-radius-enabled]",
  );
  const channelProfileRadiusControls = document.querySelector(
    "[data-channel-profile-radius-controls]",
  );
  const channelProfileRadiusSlider = document.querySelector(
    "[data-channel-profile-radius-slider]",
  );
  const channelProfileRadiusInput = document.querySelector(
    "[data-channel-profile-radius]",
  );
  const channelLiveProfilePreview = document.querySelector(
    "[data-channel-live-profile-preview]",
  );
  function clampChannelProfileRadius(value) {
    const radius = Number(value);
    if (!Number.isFinite(radius)) return 50;
    return Math.min(50, Math.max(0, Math.round(radius)));
  }
  function reflectChannelProfileRadius(value) {
    const radius = clampChannelProfileRadius(value);
    if (channelProfileRadiusSlider) {
      channelProfileRadiusSlider.value = String(radius);
    }
    if (channelProfileRadiusInput) {
      channelProfileRadiusInput.value = String(radius);
    }
    channelLiveProfilePreview?.style.setProperty(
      "--channel-profile-preview-radius",
      `${radius}%`,
    );
  }
  function reflectChannelProfileRadiusEnabled(enabled) {
    const on = enabled === true;
    if (channelProfileRadiusEnabledInput) {
      channelProfileRadiusEnabledInput.checked = on;
    }
    if (channelProfileRadiusSlider) channelProfileRadiusSlider.disabled = !on;
    if (channelProfileRadiusInput) channelProfileRadiusInput.disabled = !on;
    channelProfileRadiusControls?.classList.toggle("is-locked", !on);
    channelLiveProfilePreview?.style.setProperty(
      "--channel-profile-preview-radius",
      on
        ? `${clampChannelProfileRadius(
            channelProfileRadiusInput?.value ?? 50,
          )}%`
        : "50%",
    );
  }
  function saveChannelProfileRadius(value) {
    const radius = clampChannelProfileRadius(value);
    reflectChannelProfileRadius(radius);
    try {
      cachedStorageSet({ [CHANNEL_PROFILE_RADIUS_KEY]: radius });
    } catch {}
  }
  (async () => {
    let radius = 50;
    let enabled = false;
    try {
      const data = await cachedStorageGet([
        CHANNEL_PROFILE_RADIUS_ENABLED_KEY,
        CHANNEL_PROFILE_RADIUS_KEY,
      ]);
      const hasStoredRadius = data?.[CHANNEL_PROFILE_RADIUS_KEY] !== undefined;
      enabled =
        data?.[CHANNEL_PROFILE_RADIUS_ENABLED_KEY] === true ||
        (data?.[CHANNEL_PROFILE_RADIUS_ENABLED_KEY] == null && hasStoredRadius);
      radius = clampChannelProfileRadius(
        data?.[CHANNEL_PROFILE_RADIUS_KEY] ?? 50,
      );
      if (
        data?.[CHANNEL_PROFILE_RADIUS_ENABLED_KEY] == null &&
        hasStoredRadius
      ) {
        cachedStorageSet({ [CHANNEL_PROFILE_RADIUS_ENABLED_KEY]: true });
      }
    } catch {}
    reflectChannelProfileRadius(radius);
    reflectChannelProfileRadiusEnabled(enabled);
  })();
  channelProfileRadiusEnabledInput?.addEventListener("change", () => {
    const enabled = channelProfileRadiusEnabledInput.checked;
    reflectChannelProfileRadiusEnabled(enabled);
    try {
      cachedStorageSet({
        [CHANNEL_PROFILE_RADIUS_ENABLED_KEY]: enabled,
        [CHANNEL_PROFILE_RADIUS_KEY]: clampChannelProfileRadius(
          channelProfileRadiusInput?.value ?? 50,
        ),
      });
    } catch {}
  });
  channelProfileRadiusSlider?.addEventListener("input", () => {
    saveChannelProfileRadius(channelProfileRadiusSlider.value);
  });
  channelProfileRadiusInput?.addEventListener("change", () => {
    saveChannelProfileRadius(channelProfileRadiusInput.value);
  });
  channelProfileRadiusInput?.addEventListener("blur", () => {
    saveChannelProfileRadius(channelProfileRadiusInput.value);
  });

  // ── 라이브 프로필 테두리 그라디언트(기본 OFF) ─────────────────────────────
  const CHANNEL_LIVE_PROFILE_BACKGROUND_KEY =
    "cheeseChannelLiveProfileBackground";
  const CHANNEL_LIVE_PROFILE_BACKGROUND_DEFAULT = Object.freeze({
    enabled: false,
    angle: 180,
    start: "#00ffa3",
    startAlpha: 100,
    end: "#027f80",
    endAlpha: 100,
  });
  const channelLiveProfileCustomInput = document.querySelector(
    "[data-channel-live-profile-custom]",
  );
  const channelLiveProfileEditor = document.querySelector(
    "[data-channel-live-profile-editor]",
  );
  const channelLiveProfileStartInput = document.querySelector(
    "[data-channel-live-profile-start]",
  );
  const channelLiveProfileAngleSlider = document.querySelector(
    "[data-channel-live-profile-angle-slider]",
  );
  const channelLiveProfileAngleInput = document.querySelector(
    "[data-channel-live-profile-angle]",
  );
  const channelLiveProfileEndInput = document.querySelector(
    "[data-channel-live-profile-end]",
  );
  const channelLiveProfileReset = document.querySelector(
    "[data-channel-live-profile-reset]",
  );
  try {
    window.Coloris?.({
      el: "[data-channel-live-profile-color]",
      parent: document.body,
      theme: "default",
      themeMode:
        document.documentElement.dataset.theme === "dark" ? "dark" : "light",
      margin: 6,
      format: "hex",
      alpha: true,
      forceAlpha: true,
      selectInput: true,
      closeLabel: "색상 선택 완료",
      a11y: {
        open: "색상 선택기 열기",
        close: "색상 선택기 닫기",
        clear: "색상 지우기",
        marker: "채도: {s}. 밝기: {v}.",
        hueSlider: "색조",
        alphaSlider: "불투명도",
        input: "HEX 색상값",
        format: "색상 형식",
        swatch: "색상 견본",
        instruction: "방향키로 채도와 밝기를 조절하고 Enter 키로 선택합니다.",
      },
    });
    window.Coloris?.("[data-chat-time-color-picker]");
    window.Coloris?.wrap("[data-chat-time-color-picker]");
    window.Coloris?.setInstance("[data-chat-time-color-picker]", {
      alpha: false,
      forceAlpha: false,
      format: "hex",
      selectInput: true,
    });
    reflectChatTimeColors();
    // 미리보기 카테고리 기준 색도 같은 설정으로 Coloris 를 붙인다.
    window.Coloris?.("[data-vod-chat-graph-color]");
    window.Coloris?.wrap("[data-vod-chat-graph-color]");
    window.Coloris?.setInstance("[data-vod-chat-graph-color]", {
      alpha: false,
      forceAlpha: false,
      format: "hex",
      selectInput: true,
    });
    window.Coloris?.("[data-fp-color-picker]");
    window.Coloris?.wrap("[data-fp-color-picker]");
    window.Coloris?.setInstance("[data-fp-color-picker]", {
      alpha: false,
      forceAlpha: false,
      format: "hex",
      selectInput: true,
    });
  } catch {}
  panelsScroll?.addEventListener(
    "scroll",
    () => {
      try {
        window.Coloris?.close();
      } catch {}
    },
    { passive: true },
  );
  let channelLiveProfileBackground = {
    ...CHANNEL_LIVE_PROFILE_BACKGROUND_DEFAULT,
  };
  let channelLiveProfileSaveTimer = 0;

  function normalizeChannelLiveProfileColor(value, fallback) {
    const color = String(value || "")
      .trim()
      .toLowerCase();
    return /^#[0-9a-f]{6}$/.test(color) ? color : fallback;
  }

  function normalizeChannelLiveProfileNumber(value, min, max, fallback) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(max, Math.max(min, Math.round(number)));
  }

  function channelLiveProfileRgba(color, alphaPercent) {
    const rgb = Number.parseInt(color.slice(1), 16);
    const red = (rgb >> 16) & 255;
    const green = (rgb >> 8) & 255;
    const blue = rgb & 255;
    const alpha = normalizeChannelLiveProfileNumber(alphaPercent, 0, 100, 100);
    return `rgba(${red}, ${green}, ${blue}, ${alpha / 100})`;
  }

  function channelLiveProfileHexa(color, alphaPercent) {
    const alpha = normalizeChannelLiveProfileNumber(alphaPercent, 0, 100, 100);
    const alphaHex = Math.floor((alpha / 100) * 255)
      .toString(16)
      .padStart(2, "0");
    return `${color}${alphaHex}`.toUpperCase();
  }

  function parseChannelLiveProfileHex(value) {
    const match = String(value || "")
      .trim()
      .match(/^#([0-9a-f]{6})([0-9a-f]{2})?$/i);
    if (!match) return null;
    return {
      color: `#${match[1].toLowerCase()}`,
      alpha: match[2]
        ? Math.round((Number.parseInt(match[2], 16) / 255) * 100)
        : 100,
    };
  }

  function reflectChannelLiveProfileColorInput(input, color, alpha, enabled) {
    if (!input) return;
    const value = channelLiveProfileHexa(color, alpha);
    input.value = value;
    input.disabled = !enabled;
    const field = input.closest(".clr-field");
    if (field) {
      field.style.color = value;
      field.classList.toggle("is-disabled", !enabled);
    }
  }

  function normalizeChannelLiveProfileBackground(value) {
    const config = value && typeof value === "object" ? value : {};
    return {
      enabled: config.enabled === true,
      angle: normalizeChannelLiveProfileNumber(
        config.angle,
        0,
        360,
        CHANNEL_LIVE_PROFILE_BACKGROUND_DEFAULT.angle,
      ),
      start: normalizeChannelLiveProfileColor(
        config.start,
        CHANNEL_LIVE_PROFILE_BACKGROUND_DEFAULT.start,
      ),
      startAlpha: normalizeChannelLiveProfileNumber(
        config.startAlpha,
        0,
        100,
        CHANNEL_LIVE_PROFILE_BACKGROUND_DEFAULT.startAlpha,
      ),
      end: normalizeChannelLiveProfileColor(
        config.end,
        CHANNEL_LIVE_PROFILE_BACKGROUND_DEFAULT.end,
      ),
      endAlpha: normalizeChannelLiveProfileNumber(
        config.endAlpha,
        0,
        100,
        CHANNEL_LIVE_PROFILE_BACKGROUND_DEFAULT.endAlpha,
      ),
    };
  }

  function reflectChannelLiveProfileBackground() {
    const config = channelLiveProfileBackground;
    if (channelLiveProfileCustomInput) {
      channelLiveProfileCustomInput.checked = config.enabled;
    }
    reflectChannelLiveProfileColorInput(
      channelLiveProfileStartInput,
      config.start,
      config.startAlpha,
      config.enabled,
    );
    if (channelLiveProfileAngleSlider) {
      channelLiveProfileAngleSlider.value = String(config.angle);
      channelLiveProfileAngleSlider.disabled = !config.enabled;
    }
    if (channelLiveProfileAngleInput) {
      channelLiveProfileAngleInput.value = String(config.angle);
      channelLiveProfileAngleInput.disabled = !config.enabled;
    }
    reflectChannelLiveProfileColorInput(
      channelLiveProfileEndInput,
      config.end,
      config.endAlpha,
      config.enabled,
    );
    if (channelLiveProfileReset) {
      channelLiveProfileReset.disabled = !config.enabled;
    }
    channelLiveProfileEditor?.classList.toggle("is-disabled", !config.enabled);
    channelLiveProfileEditor?.setAttribute(
      "aria-disabled",
      String(!config.enabled),
    );
    channelLiveProfilePreview?.style.setProperty(
      "--channel-profile-preview-angle",
      `${config.angle}deg`,
    );
    channelLiveProfilePreview?.style.setProperty(
      "--channel-profile-preview-start",
      channelLiveProfileRgba(config.start, config.startAlpha),
    );
    channelLiveProfilePreview?.style.setProperty(
      "--channel-profile-preview-end",
      channelLiveProfileRgba(config.end, config.endAlpha),
    );
  }

  function updateChannelLiveProfileBackground(patch, save = true) {
    channelLiveProfileBackground = normalizeChannelLiveProfileBackground({
      ...channelLiveProfileBackground,
      ...patch,
    });
    reflectChannelLiveProfileBackground();
    if (save) {
      clearTimeout(channelLiveProfileSaveTimer);
      channelLiveProfileSaveTimer = 0;
      cachedStorageSet({
        [CHANNEL_LIVE_PROFILE_BACKGROUND_KEY]: channelLiveProfileBackground,
      });
    }
  }

  function scheduleChannelLiveProfileBackgroundSave() {
    clearTimeout(channelLiveProfileSaveTimer);
    channelLiveProfileSaveTimer = window.setTimeout(() => {
      channelLiveProfileSaveTimer = 0;
      cachedStorageSet({
        [CHANNEL_LIVE_PROFILE_BACKGROUND_KEY]: channelLiveProfileBackground,
      });
    }, 120);
  }

  channelLiveProfileCustomInput?.addEventListener("change", () => {
    updateChannelLiveProfileBackground({
      enabled: channelLiveProfileCustomInput.checked,
    });
  });
  function bindChannelLiveProfileRange(slider, input, key) {
    slider?.addEventListener("input", () => {
      updateChannelLiveProfileBackground({ [key]: slider.value }, false);
    });
    slider?.addEventListener("change", () => {
      updateChannelLiveProfileBackground({ [key]: slider.value });
    });
    input?.addEventListener("change", () => {
      updateChannelLiveProfileBackground({ [key]: input.value });
    });
    input?.addEventListener("blur", () => {
      updateChannelLiveProfileBackground({ [key]: input.value });
    });
  }
  bindChannelLiveProfileRange(
    channelLiveProfileAngleSlider,
    channelLiveProfileAngleInput,
    "angle",
  );
  function bindChannelLiveProfileColor(input, colorKey, alphaKey) {
    input?.addEventListener("input", () => {
      const parsed = parseChannelLiveProfileHex(input.value);
      if (!parsed) return;
      updateChannelLiveProfileBackground(
        {
          [colorKey]: parsed.color,
          [alphaKey]: parsed.alpha,
        },
        false,
      );
      scheduleChannelLiveProfileBackgroundSave();
    });
    input?.addEventListener("change", () => {
      const parsed = parseChannelLiveProfileHex(input.value);
      if (!parsed) {
        reflectChannelLiveProfileBackground();
        return;
      }
      updateChannelLiveProfileBackground({
        [colorKey]: parsed.color,
        [alphaKey]: parsed.alpha,
      });
    });
  }
  bindChannelLiveProfileColor(
    channelLiveProfileStartInput,
    "start",
    "startAlpha",
  );
  bindChannelLiveProfileColor(channelLiveProfileEndInput, "end", "endAlpha");
  channelLiveProfileReset?.addEventListener("click", () => {
    updateChannelLiveProfileBackground({
      angle: CHANNEL_LIVE_PROFILE_BACKGROUND_DEFAULT.angle,
      start: CHANNEL_LIVE_PROFILE_BACKGROUND_DEFAULT.start,
      startAlpha: CHANNEL_LIVE_PROFILE_BACKGROUND_DEFAULT.startAlpha,
      end: CHANNEL_LIVE_PROFILE_BACKGROUND_DEFAULT.end,
      endAlpha: CHANNEL_LIVE_PROFILE_BACKGROUND_DEFAULT.endAlpha,
    });
  });
  reflectChannelLiveProfileBackground();
  (async () => {
    try {
      const data = await cachedStorageGet(CHANNEL_LIVE_PROFILE_BACKGROUND_KEY);
      channelLiveProfileBackground = normalizeChannelLiveProfileBackground(
        data?.[CHANNEL_LIVE_PROFILE_BACKGROUND_KEY],
      );
    } catch {
      channelLiveProfileBackground = {
        ...CHANNEL_LIVE_PROFILE_BACKGROUND_DEFAULT,
      };
    }
    reflectChannelLiveProfileBackground();
  })();

  // ── 방송 시청 중 팔로잉 새 탭으로 열기(전역, 기본 OFF) ──────────────────────
  const FOLLOW_OPEN_NEW_TAB_KEY = "cheeseFollowOpenNewTab";
  const followOpenNewTabInput = document.querySelector(
    "[data-follow-open-new-tab]",
  );
  async function loadFollowOpenNewTab() {
    let on = false; // 기본 꺼짐
    try {
      const data = await cachedStorageGet(FOLLOW_OPEN_NEW_TAB_KEY);
      on = data?.[FOLLOW_OPEN_NEW_TAB_KEY] === true;
    } catch {}
    if (followOpenNewTabInput) followOpenNewTabInput.checked = on;
  }
  followOpenNewTabInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [FOLLOW_OPEN_NEW_TAB_KEY]: followOpenNewTabInput.checked,
      });
    } catch {}
  });
  loadFollowOpenNewTab();

  // ── 팔로잉 라이브 미리보기(전역, 기본 ON) ─────────────────────────────────
  const FOLLOW_PREVIEW_KEY = "cheeseFollowPreview";
  const followPreviewInput = document.querySelector("[data-follow-preview]");

  async function loadFollowPreview() {
    let on = true;
    try {
      const data = await cachedStorageGet(FOLLOW_PREVIEW_KEY);
      on = data?.[FOLLOW_PREVIEW_KEY] !== false; // 미설정/true=표시
    } catch {}
    if (followPreviewInput) followPreviewInput.checked = on;
  }

  followPreviewInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [FOLLOW_PREVIEW_KEY]: followPreviewInput.checked,
      });
    } catch {}
  });
  loadFollowPreview();

  // ── 미리보기 음소거 고정(체크=항상 음소거, 해제=항상 소리 켬) ───────────────
  const FOLLOW_PREVIEW_MUTED_KEY = "cheeseFollowPreviewMuted";
  const followPreviewMutedInput = document.querySelector(
    "[data-follow-preview-muted]",
  );
  async function loadFollowPreviewMuted() {
    let muted = true; // 기본 음소거
    try {
      const data = await cachedStorageGet(FOLLOW_PREVIEW_MUTED_KEY);
      muted = data?.[FOLLOW_PREVIEW_MUTED_KEY] !== false;
    } catch {}
    if (followPreviewMutedInput) followPreviewMutedInput.checked = muted;
  }
  followPreviewMutedInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [FOLLOW_PREVIEW_MUTED_KEY]: followPreviewMutedInput.checked,
      });
    } catch {}
  });
  loadFollowPreviewMuted();

  // ── 미리보기 볼륨(0~100%, 저장은 0~1 배율) — 슬라이더 ↔ 숫자 입력 동기화 ─────
  const FOLLOW_PREVIEW_VOLUME_KEY = "cheeseFollowPreviewVolume";
  const followVolumeSlider = document.querySelector(
    "[data-follow-preview-volume-slider]",
  );
  const followVolumeInput = document.querySelector(
    "[data-follow-preview-volume]",
  );
  function clampFollowVolumePct(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return 100;
    return Math.min(100, Math.max(0, Math.round(n)));
  }
  if (followVolumeSlider || followVolumeInput) {
    const reflect = (pct) => {
      const v = clampFollowVolumePct(pct);
      if (followVolumeSlider) followVolumeSlider.value = String(v);
      if (followVolumeInput) followVolumeInput.value = String(v);
    };
    (async () => {
      let pct = 100;
      try {
        const d = await cachedStorageGet(FOLLOW_PREVIEW_VOLUME_KEY);
        const scale = Number(d?.[FOLLOW_PREVIEW_VOLUME_KEY]);
        pct = Number.isFinite(scale) ? scale * 100 : 100;
      } catch {}
      reflect(pct);
    })();
    const save = (pct) => {
      const v = clampFollowVolumePct(pct);
      reflect(v);
      try {
        cachedStorageSet({ [FOLLOW_PREVIEW_VOLUME_KEY]: v / 100 });
      } catch {}
    };
    // 슬라이더는 드래그 중(input) 실시간 반영, 숫자는 change/blur 시 저장.
    followVolumeSlider?.addEventListener("input", () =>
      save(followVolumeSlider.value),
    );
    followVolumeInput?.addEventListener("change", () =>
      save(followVolumeInput.value),
    );
    followVolumeInput?.addEventListener("blur", () =>
      save(followVolumeInput.value),
    );
  }

  // ── 미리보기 썸네일로만 보기(체크=영상 대신 썸네일 이미지) ─────────────────
  const FOLLOW_PREVIEW_THUMB_KEY = "cheeseFollowPreviewThumbOnly";
  const followPreviewThumbInput = document.querySelector(
    "[data-follow-preview-thumb]",
  );
  async function loadFollowPreviewThumb() {
    let on = false; // 기본 영상
    try {
      const data = await cachedStorageGet(FOLLOW_PREVIEW_THUMB_KEY);
      on = data?.[FOLLOW_PREVIEW_THUMB_KEY] === true;
    } catch {}
    if (followPreviewThumbInput) followPreviewThumbInput.checked = on;
  }
  followPreviewThumbInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [FOLLOW_PREVIEW_THUMB_KEY]: followPreviewThumbInput.checked,
      });
    } catch {}
  });
  loadFollowPreviewThumb();

  // ── 미리보기 라이브 최신 재생(엣지, 기본 ON) ───────────────────────────────
  const FOLLOW_PREVIEW_LIVE_EDGE_KEY = "cheeseFollowPreviewLiveEdge";
  const followPreviewLiveEdgeInput = document.querySelector(
    "[data-follow-preview-live-edge]",
  );
  async function loadFollowPreviewLiveEdge() {
    let on = true; // 기본 최신 재생
    try {
      const data = await cachedStorageGet(FOLLOW_PREVIEW_LIVE_EDGE_KEY);
      on = data?.[FOLLOW_PREVIEW_LIVE_EDGE_KEY] !== false; // 미설정/true=ON
    } catch {}
    if (followPreviewLiveEdgeInput) followPreviewLiveEdgeInput.checked = on;
  }
  followPreviewLiveEdgeInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [FOLLOW_PREVIEW_LIVE_EDGE_KEY]: followPreviewLiveEdgeInput.checked,
      });
    } catch {}
  });
  loadFollowPreviewLiveEdge();

  // ── 미리보기 제목 전체 표시(줄바꿈, 기본 OFF) ──────────────────────────────
  const FOLLOW_PREVIEW_FULL_TITLE_KEY = "cheeseFollowPreviewFullTitle";
  const followPreviewFullTitleInput = document.querySelector(
    "[data-follow-preview-full-title]",
  );
  async function loadFollowPreviewFullTitle() {
    let on = false; // 기본 자름
    try {
      const data = await cachedStorageGet(FOLLOW_PREVIEW_FULL_TITLE_KEY);
      on = data?.[FOLLOW_PREVIEW_FULL_TITLE_KEY] === true;
    } catch {}
    if (followPreviewFullTitleInput) followPreviewFullTitleInput.checked = on;
  }
  followPreviewFullTitleInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [FOLLOW_PREVIEW_FULL_TITLE_KEY]: followPreviewFullTitleInput.checked,
      });
    } catch {}
  });
  loadFollowPreviewFullTitle();

  // ── 미리보기 헤더 바 위치(기본 OFF=영상 위, ON=영상 아래) ──────────────────
  const FOLLOW_PREVIEW_HEADER_BOTTOM_KEY = "cheeseFollowPreviewHeaderBottom";
  const followPreviewHeaderBottomInput = document.querySelector(
    "[data-follow-preview-header-bottom]",
  );
  async function loadFollowPreviewHeaderBottom() {
    let on = false; // 기본 위
    try {
      const data = await cachedStorageGet(FOLLOW_PREVIEW_HEADER_BOTTOM_KEY);
      on = data?.[FOLLOW_PREVIEW_HEADER_BOTTOM_KEY] === true;
    } catch {}
    if (followPreviewHeaderBottomInput)
      followPreviewHeaderBottomInput.checked = on;
  }
  followPreviewHeaderBottomInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [FOLLOW_PREVIEW_HEADER_BOTTOM_KEY]:
          followPreviewHeaderBottomInput.checked,
      });
    } catch {}
  });
  loadFollowPreviewHeaderBottom();

  // ── 미리보기 헤더 전체 숨김(기본 OFF) ────────────────────────────────────
  const FOLLOW_PREVIEW_HIDE_HEADER_KEY = "cheeseFollowPreviewHideHeader";
  const followPreviewHideHeaderInput = document.querySelector(
    "[data-follow-preview-hide-header]",
  );
  async function loadFollowPreviewHideHeader() {
    let on = false;
    try {
      const data = await cachedStorageGet(FOLLOW_PREVIEW_HIDE_HEADER_KEY);
      on = data?.[FOLLOW_PREVIEW_HIDE_HEADER_KEY] === true;
    } catch {}
    if (followPreviewHideHeaderInput) followPreviewHideHeaderInput.checked = on;
  }
  followPreviewHideHeaderInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [FOLLOW_PREVIEW_HIDE_HEADER_KEY]: followPreviewHideHeaderInput.checked,
      });
    } catch {}
  });
  loadFollowPreviewHideHeader();

  // ── 미리보기 라이브 카드식 헤더 배치(기본 OFF) ────────────────────────────
  const FOLLOW_PREVIEW_CARD_LAYOUT_KEY = "cheeseFollowPreviewCardLayout";
  const followPreviewCardLayoutInput = document.querySelector(
    "[data-follow-preview-card-layout]",
  );
  async function loadFollowPreviewCardLayout() {
    let on = false; // 기본 기존 배치
    try {
      const data = await cachedStorageGet(FOLLOW_PREVIEW_CARD_LAYOUT_KEY);
      on = data?.[FOLLOW_PREVIEW_CARD_LAYOUT_KEY] === true;
    } catch {}
    if (followPreviewCardLayoutInput) followPreviewCardLayoutInput.checked = on;
    // 카드식 배치 체크 상태가 정해진 뒤에 하위 항목 잠금을 다시 평가한다
    // (아래 async 로더가 먼저 끝나면 옛 상태로 잠글 수 있다).
    reflectFpCardDependents();
  }
  followPreviewCardLayoutInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [FOLLOW_PREVIEW_CARD_LAYOUT_KEY]: followPreviewCardLayoutInput.checked,
      });
    } catch {}
  });
  loadFollowPreviewCardLayout();

  // ── 카드식 배치: 시청자 배지 위치(tl|tr|bl|br, 기본 tl) ────────────────────
  const FP_BADGE_POS_KEY = "cheeseFollowPreviewBadgePos";
  const FP_BADGE_POSITIONS = ["tl", "tr", "bl", "br"];
  const fpBadgeButtons = Array.from(
    document.querySelectorAll("[data-follow-preview-badge-pos]"),
  );
  function reflectFpBadgePos(raw) {
    const pos = FP_BADGE_POSITIONS.includes(raw) ? raw : "tl";
    fpBadgeButtons.forEach((btn) => {
      const active = btn.dataset.followPreviewBadgePos === pos;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-checked", String(active));
    });
  }
  // 카드식 배치가 꺼져 있으면 배지 자체가 안 보이므로 잠근다.
  function reflectFpCardDependents() {
    // ⚠ 위쪽 loadFollowPreviewCardLayout() 도 이 함수를 부른다. 그 시점엔 아래 const
    // 들이 아직 초기화 전일 수 있어(TDZ) 캡처 변수 대신 DOM 에서 직접 찾는다.
    const input = document.querySelector("[data-follow-preview-card-layout]");
    const off = input?.checked !== true;
    document
      .querySelectorAll("[data-follow-preview-badge-pos]")
      .forEach((btn) => {
        btn.disabled = off;
      });
    document
      .querySelector("[data-follow-preview-badge-item]")
      ?.classList.toggle("is-locked", off);
  }
  fpBadgeButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const pos = btn.dataset.followPreviewBadgePos;
      reflectFpBadgePos(pos);
      try {
        cachedStorageSet({ [FP_BADGE_POS_KEY]: pos });
      } catch {}
    });
  });
  followPreviewCardLayoutInput?.addEventListener(
    "change",
    reflectFpCardDependents,
  );
  (async () => {
    let pos = "tl";
    try {
      const data = await cachedStorageGet(FP_BADGE_POS_KEY);
      if (data?.[FP_BADGE_POS_KEY]) pos = data[FP_BADGE_POS_KEY];
    } catch {}
    reflectFpBadgePos(pos);
    reflectFpCardDependents();
  })();

  // ── 미리보기 헤더 글자 색상(제목·채널명·카테고리·경과시간) ─────────────────
  // 항목별로 { enabled, light, dark } 를 하나의 키에 모아 저장한다. 카테고리는
  // content.js 가 고른 색에서 테두리·배경까지 파생하므로 여기서는 색 하나만 받는다.
  const FP_COLORS_KEY = "cheeseFollowPreviewColors";
  const FP_COLOR_DEFAULTS = Object.freeze({
    title: { light: "#FFFFFF", dark: "#FFFFFF" },
    name: { light: "#17171C", dark: "#FFFFFF" },
    category: { light: "#17171C", dark: "#FFFFFF" },
    elapsed: { light: "#17171C", dark: "#FFFFFF" },
  });
  let fpColors = {};
  function normalizeFpHex(v, fallback) {
    const s = String(v || "").trim();
    if (/^#[0-9a-f]{6}$/i.test(s)) return s.toUpperCase();
    if (/^#[0-9a-f]{3}$/i.test(s)) {
      return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`.toUpperCase();
    }
    return fallback;
  }
  function reflectFpColors() {
    for (const [part, def] of Object.entries(FP_COLOR_DEFAULTS)) {
      const cfg = fpColors[part] || { enabled: false, ...def };
      const toggle = document.querySelector(
        `[data-fp-color-enabled="${part}"]`,
      );
      if (toggle) toggle.checked = cfg.enabled === true;
      const editor = document.querySelector(`[data-fp-color-editor="${part}"]`);
      if (editor) editor.hidden = !cfg.enabled;
      const reset = document.querySelector(`[data-fp-color-reset="${part}"]`);
      if (reset) reset.disabled = !cfg.enabled;
      ["light", "dark"].forEach((mode) => {
        const input = document.querySelector(
          `[data-fp-color="${part}"][data-fp-color-mode="${mode}"]`,
        );
        if (!input) return;
        input.value = cfg[mode];
        input.disabled = !cfg.enabled;
        const field = input.closest(".clr-field");
        if (field) field.style.color = cfg[mode];
      });
    }
  }
  function saveFpColors() {
    try {
      cachedStorageSet({ [FP_COLORS_KEY]: { ...fpColors } });
    } catch {}
  }
  document.querySelectorAll("[data-fp-color-enabled]").forEach((toggle) => {
    toggle.addEventListener("change", () => {
      const part = toggle.dataset.fpColorEnabled;
      if (!fpColors[part]) fpColors[part] = { ...FP_COLOR_DEFAULTS[part] };
      fpColors[part].enabled = toggle.checked;
      reflectFpColors();
      saveFpColors();
    });
  });
  document.querySelectorAll("[data-fp-color]").forEach((input) => {
    // Coloris 는 input 이벤트로 색을 흘려보낸다(change 까지 기다리면 반영이 늦다).
    input.addEventListener("input", () => {
      const part = input.dataset.fpColor;
      const mode = input.dataset.fpColorMode;
      if (!fpColors[part]) fpColors[part] = { ...FP_COLOR_DEFAULTS[part] };
      fpColors[part][mode] = normalizeFpHex(
        input.value,
        FP_COLOR_DEFAULTS[part][mode],
      );
      const field = input.closest(".clr-field");
      if (field) field.style.color = fpColors[part][mode];
      saveFpColors();
    });
  });
  document.querySelectorAll("[data-fp-color-reset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const part = btn.dataset.fpColorReset;
      fpColors[part] = {
        ...FP_COLOR_DEFAULTS[part],
        enabled: fpColors[part]?.enabled === true,
      };
      reflectFpColors();
      saveFpColors();
    });
  });
  (async () => {
    let saved = null;
    try {
      const data = await cachedStorageGet(FP_COLORS_KEY);
      saved = data?.[FP_COLORS_KEY];
    } catch {}
    for (const [part, def] of Object.entries(FP_COLOR_DEFAULTS)) {
      const v = saved && typeof saved === "object" ? saved[part] : null;
      fpColors[part] = {
        enabled: v?.enabled === true,
        light: normalizeFpHex(v?.light, def.light),
        dark: normalizeFpHex(v?.dark, def.dark),
      };
    }
    reflectFpColors();
  })();

  // 미리보기 헤더에서 숨길 요소(개별 체크=숨김). {title,profile,name,category,viewers,
  // elapsed} 객체 한 키에 모아 저장한다.
  const FOLLOW_PREVIEW_HIDDEN_PARTS_KEY = "cheeseFollowPreviewHiddenParts";
  const followPreviewHidePartInputs = Array.from(
    document.querySelectorAll("[data-follow-preview-hide-part]"),
  );
  function saveFollowPreviewHiddenParts() {
    const parts = {};
    followPreviewHidePartInputs.forEach((el) => {
      if (el.checked) parts[el.dataset.followPreviewHidePart] = true;
    });
    try {
      cachedStorageSet({ [FOLLOW_PREVIEW_HIDDEN_PARTS_KEY]: parts });
    } catch {}
  }
  (async () => {
    let parts = {};
    try {
      const data = await cachedStorageGet(FOLLOW_PREVIEW_HIDDEN_PARTS_KEY);
      const v = data?.[FOLLOW_PREVIEW_HIDDEN_PARTS_KEY];
      if (v && typeof v === "object") parts = v;
    } catch {}
    followPreviewHidePartInputs.forEach((el) => {
      el.checked = parts[el.dataset.followPreviewHidePart] === true;
    });
  })();
  followPreviewHidePartInputs.forEach((el) =>
    el.addEventListener("change", saveFollowPreviewHiddenParts),
  );

  // 미리보기: 시청자 수/방송 시간 항상 표시(창이 좁아도). 각각 기본 OFF.
  function bindFollowPreviewAlwaysToggle(selector, key) {
    const input = document.querySelector(selector);
    if (!input) return;
    (async () => {
      let on = false;
      try {
        const d = await cachedStorageGet(key);
        on = d?.[key] === true;
      } catch {}
      input.checked = on;
    })();
    input.addEventListener("change", () => {
      try {
        cachedStorageSet({ [key]: input.checked });
      } catch {}
    });
  }
  bindFollowPreviewAlwaysToggle(
    "[data-follow-preview-always-viewers]",
    "cheeseFollowPreviewAlwaysViewers",
  );
  bindFollowPreviewAlwaysToggle(
    "[data-follow-preview-always-elapsed]",
    "cheeseFollowPreviewAlwaysElapsed",
  );

  // ── 미리보기 헤더 폰트 크기(입력 75~175%, 저장 배율 0.75~1.75) ──────────────
  const FOLLOW_PREVIEW_HEADER_FONT_KEY = "cheeseFollowPreviewHeaderFont";
  const followHeaderFontInput = document.querySelector(
    "[data-follow-header-font]",
  );
  function clampHeaderFontPct(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return 100;
    return Math.min(175, Math.max(75, Math.round(n / 5) * 5));
  }
  if (followHeaderFontInput) {
    (async () => {
      try {
        const d = await cachedStorageGet(FOLLOW_PREVIEW_HEADER_FONT_KEY);
        const scale = Number(d?.[FOLLOW_PREVIEW_HEADER_FONT_KEY]);
        const pct = Number.isFinite(scale) && scale > 0 ? scale * 100 : 100;
        followHeaderFontInput.value = String(clampHeaderFontPct(pct));
      } catch {
        followHeaderFontInput.value = "100";
      }
    })();
    const saveHeaderFont = () => {
      const pct = clampHeaderFontPct(followHeaderFontInput.value);
      followHeaderFontInput.value = String(pct);
      try {
        cachedStorageSet({
          [FOLLOW_PREVIEW_HEADER_FONT_KEY]: pct / 100,
        });
      } catch {}
    };
    followHeaderFontInput.addEventListener("change", saveHeaderFont);
    followHeaderFontInput.addEventListener("blur", saveHeaderFont);
  }

  // ── 미리보기 자동 종료 시간(30/60/120/180/300초, 상한 5분) ─────────────────
  const FOLLOW_PREVIEW_MAXLIFE_KEY = "cheeseFollowPreviewMaxLifeSec";
  const FOLLOW_PREVIEW_MAXLIFE_ALLOWED = [30, 60, 120, 180, 300];
  const FOLLOW_PREVIEW_MAXLIFE_DEFAULT = 120;
  // 3분 이상은 '장시간 시청' 소지가 있어 고지(차단은 안 함).
  const FOLLOW_PREVIEW_MAXLIFE_NOTICE_AT = 180;
  const maxLifeButtons = Array.from(
    document.querySelectorAll("[data-follow-maxlife]"),
  );
  const maxLifeGroup = document.getElementById("followPreviewMaxLife");

  function showMaxLifeNotice(sec) {
    let el = document.getElementById("followPreviewMaxLifeNotice");
    if (sec < FOLLOW_PREVIEW_MAXLIFE_NOTICE_AT) {
      el?.remove();
      return;
    }
    if (!el) {
      el = document.createElement("p");
      el.id = "followPreviewMaxLifeNotice";
      el.className = "settings-notice";
      maxLifeGroup?.insertAdjacentElement("afterend", el);
    }
    const min = Math.round(sec / 60);
    el.textContent = `미리보기는 짧은 확인용입니다. ${min}분처럼 길게 두면 본방 시청 대체가 될 수 있으니 오래 보려면 라이브 채널을 이용해 주세요.`;
  }

  function reflectMaxLife(sec) {
    const v = FOLLOW_PREVIEW_MAXLIFE_ALLOWED.includes(Number(sec))
      ? Number(sec)
      : FOLLOW_PREVIEW_MAXLIFE_DEFAULT;
    maxLifeButtons.forEach((btn) => {
      const active = Number(btn.dataset.followMaxlife) === v;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-checked", String(active));
    });
    showMaxLifeNotice(v);
  }

  async function loadMaxLife() {
    let sec = FOLLOW_PREVIEW_MAXLIFE_DEFAULT;
    try {
      const data = await cachedStorageGet(FOLLOW_PREVIEW_MAXLIFE_KEY);
      const v = Number(data?.[FOLLOW_PREVIEW_MAXLIFE_KEY]);
      if (FOLLOW_PREVIEW_MAXLIFE_ALLOWED.includes(v)) sec = v;
    } catch {}
    reflectMaxLife(sec);
  }

  maxLifeButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const sec = Number(btn.dataset.followMaxlife);
      reflectMaxLife(sec);
      try {
        cachedStorageSet({ [FOLLOW_PREVIEW_MAXLIFE_KEY]: sec });
      } catch {}
    });
  });
  loadMaxLife();

  // ── 카드 미리보기 음량(라이브 탐색 카드 호버 video, 전역 기본 ON) ──────────
  // 카드 호버 플레이어 미리보기(팔로잉 미리보기 인프라 재사용, 기본 OFF).
  const CARD_LIVE_PREVIEW_KEY = "cheeseCardLivePreview";
  const CARD_LIVE_PREVIEW_POSITION_KEY = "cheeseCardLivePreviewPosition";
  const cardLivePreviewInput = document.querySelector(
    "[data-card-live-preview]",
  );
  const cardLivePreviewPositionItem = document.querySelector(
    "[data-card-live-preview-position-item]",
  );
  const cardLivePreviewPositionButtons = Array.from(
    document.querySelectorAll("[data-card-live-preview-position]"),
  );
  function normalizeCardLivePreviewPosition(value) {
    return ["left", "right", "top", "bottom"].includes(value) ? value : "auto";
  }
  function reflectCardLivePreviewPosition(value) {
    const position = normalizeCardLivePreviewPosition(value);
    cardLivePreviewPositionButtons.forEach((button) => {
      const active = button.dataset.cardLivePreviewPosition === position;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-checked", String(active));
    });
  }
  function reflectCardLivePreviewPositionAvailability() {
    const disabled = !cardLivePreviewInput?.checked;
    cardLivePreviewPositionButtons.forEach((button) => {
      button.disabled = disabled;
    });
    cardLivePreviewPositionItem?.classList.toggle("is-locked", disabled);
  }
  async function loadCardLivePreview() {
    let on = false; // 기본 꺼짐
    let position = "auto";
    try {
      const data = await cachedStorageGet([
        CARD_LIVE_PREVIEW_KEY,
        CARD_LIVE_PREVIEW_POSITION_KEY,
      ]);
      on = data?.[CARD_LIVE_PREVIEW_KEY] === true;
      position = normalizeCardLivePreviewPosition(
        data?.[CARD_LIVE_PREVIEW_POSITION_KEY],
      );
    } catch {}
    if (cardLivePreviewInput) cardLivePreviewInput.checked = on;
    reflectCardLivePreviewPosition(position);
    reflectCardLivePreviewPositionAvailability();
  }
  cardLivePreviewInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [CARD_LIVE_PREVIEW_KEY]: cardLivePreviewInput.checked,
      });
    } catch {}
    reflectCardLivePreviewPositionAvailability();
  });
  cardLivePreviewPositionButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const position = normalizeCardLivePreviewPosition(
        button.dataset.cardLivePreviewPosition,
      );
      reflectCardLivePreviewPosition(position);
      try {
        cachedStorageSet({ [CARD_LIVE_PREVIEW_POSITION_KEY]: position });
      } catch {}
    });
  });
  loadCardLivePreview();

  // 팔로잉 채널 호버 정보 툴팁(기본 OFF).
  const FOLLOW_CHANNEL_TOOLTIP_KEY = "cheeseFollowChannelTooltip";
  const followChannelTooltipInput = document.querySelector(
    "[data-follow-channel-tooltip]",
  );
  async function loadFollowChannelTooltip() {
    let on = false; // 기본 꺼짐
    try {
      const data = await cachedStorageGet(FOLLOW_CHANNEL_TOOLTIP_KEY);
      on = data?.[FOLLOW_CHANNEL_TOOLTIP_KEY] === true;
    } catch {}
    if (followChannelTooltipInput) followChannelTooltipInput.checked = on;
  }
  followChannelTooltipInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [FOLLOW_CHANNEL_TOOLTIP_KEY]: followChannelTooltipInput.checked,
      });
    } catch {}
  });
  loadFollowChannelTooltip();

  // PIP 전환 끄기(기본 OFF).
  const PIP_DISABLE_KEY = "cheesePipDisable";
  const pipDisableInput = document.querySelector("[data-pip-disable]");
  async function loadPipDisable() {
    let on = false; // 기본 꺼짐(치지직 기본 동작 유지)
    try {
      const data = await cachedStorageGet(PIP_DISABLE_KEY);
      on = data?.[PIP_DISABLE_KEY] === true;
    } catch {}
    if (pipDisableInput) pipDisableInput.checked = on;
  }
  pipDisableInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({ [PIP_DISABLE_KEY]: pipDisableInput.checked });
    } catch {}
  });
  loadPipDisable();

  // 다시보기 채팅 활성도 그래프(기본 OFF).
  const VOD_CHAT_GRAPH_KEY = "cheeseVodChatGraph";
  const vodChatGraphInput = document.querySelector("[data-vod-chat-graph]");
  async function loadVodChatGraph() {
    let on = false; // 기본 꺼짐 — 켜도 버튼만 생기고, 눌러야 수집한다
    try {
      const data = await cachedStorageGet(VOD_CHAT_GRAPH_KEY);
      on = data?.[VOD_CHAT_GRAPH_KEY] === true;
    } catch {}
    if (vodChatGraphInput) vodChatGraphInput.checked = on;
  }
  vodChatGraphInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({ [VOD_CHAT_GRAPH_KEY]: vodChatGraphInput.checked });
    } catch {}
  });
  loadVodChatGraph();

  // 재생 속도 버튼(다시보기). 저장 키는 다른 플레이어 버튼과 같은 '숨김' 플래그
  // (cheeseFeatureHidden.speedButton)를 쓰되, 다시보기 탭에서는 '사용' 스위치로
  // 보여 준다(같은 탭의 다른 항목들과 방향을 맞춘다) → 값만 뒤집어 저장한다.
  const vodSpeedButtonInput = document.querySelector("[data-vod-speed-button]");
  async function loadVodSpeedButton() {
    let hidden = true; // 기본 숨김(content.js 의 FEATURE_DEFAULT_TRUE 와 맞춘다)
    try {
      const data = await cachedStorageGet(FEATURE_HIDDEN_KEY);
      const map = data?.[FEATURE_HIDDEN_KEY];
      if (map && typeof map === "object" && typeof map.speedButton === "boolean") {
        hidden = map.speedButton;
      }
    } catch {}
    if (vodSpeedButtonInput) vodSpeedButtonInput.checked = !hidden;
  }
  vodSpeedButtonInput?.addEventListener("change", async () => {
    try {
      const data = await cachedStorageGet(FEATURE_HIDDEN_KEY);
      const map =
        data?.[FEATURE_HIDDEN_KEY] &&
        typeof data[FEATURE_HIDDEN_KEY] === "object"
          ? { ...data[FEATURE_HIDDEN_KEY] }
          : {};
      map.speedButton = !vodSpeedButtonInput.checked;
      cachedStorageSet({ [FEATURE_HIDDEN_KEY]: map });
    } catch {}
  });
  loadVodSpeedButton();

  // 채팅 투표·추첨 리모컨을 닫을 때(cheeseChatPollCloseMode: ask | close). 리모컨 '보기 설정'에서 옮겨 왔다.
  const chatPollCloseModeInput = document.querySelector("[data-chat-poll-close-mode]");
  async function loadChatPollCloseMode() {
    try {
      const data = await cachedStorageGet("cheeseChatPollCloseMode");
      if (chatPollCloseModeInput) chatPollCloseModeInput.checked = data?.cheeseChatPollCloseMode === "close";
    } catch {}
  }
  chatPollCloseModeInput?.addEventListener("change", () => {
    cachedStorageSet({ cheeseChatPollCloseMode: chatPollCloseModeInput.checked ? "close" : "ask" });
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.cheeseChatPollCloseMode && chatPollCloseModeInput) {
      chatPollCloseModeInput.checked = changes.cheeseChatPollCloseMode.newValue === "close";
    }
  });
  loadChatPollCloseMode();

  // 대화 중에 대화 OBS 창을 닫을 때(cheeseChatTalkObsCloseMode: ask | end). 묻는 카드의 '다음부터 바로 끝내기'와 같은 값.
  const chatTalkObsCloseModeInput = document.querySelector("[data-chat-talk-obs-close-mode]");
  async function loadChatTalkObsCloseMode() {
    try {
      const data = await cachedStorageGet("cheeseChatTalkObsCloseMode");
      if (chatTalkObsCloseModeInput) chatTalkObsCloseModeInput.checked = data?.cheeseChatTalkObsCloseMode === "end";
    } catch {}
  }
  chatTalkObsCloseModeInput?.addEventListener("change", () => {
    cachedStorageSet({ cheeseChatTalkObsCloseMode: chatTalkObsCloseModeInput.checked ? "end" : "ask" });
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.cheeseChatTalkObsCloseMode && chatTalkObsCloseModeInput) {
      chatTalkObsCloseModeInput.checked = changes.cheeseChatTalkObsCloseMode.newValue === "end";
    }
  });
  loadChatTalkObsCloseMode();

  // 구간 반복 버튼(다시보기). 재생 속도 버튼과 같이 숨김 플래그(cheeseFeatureHidden.abLoopButton)를 뒤집어 저장한다.
  const vodAbLoopButtonInput = document.querySelector("[data-vod-ab-loop-button]");
  async function loadVodAbLoopButton() {
    let hidden = true; // 기본 숨김(content.js 의 FEATURE_DEFAULT_TRUE 와 맞춘다)
    try {
      const data = await cachedStorageGet(FEATURE_HIDDEN_KEY);
      const map = data?.[FEATURE_HIDDEN_KEY];
      if (map && typeof map === "object" && typeof map.abLoopButton === "boolean") hidden = map.abLoopButton;
    } catch {}
    if (vodAbLoopButtonInput) vodAbLoopButtonInput.checked = !hidden;
  }
  vodAbLoopButtonInput?.addEventListener("change", async () => {
    try {
      const data = await cachedStorageGet(FEATURE_HIDDEN_KEY);
      const map = data?.[FEATURE_HIDDEN_KEY] && typeof data[FEATURE_HIDDEN_KEY] === "object"
        ? { ...data[FEATURE_HIDDEN_KEY] }
        : {};
      map.abLoopButton = !vodAbLoopButtonInput.checked;
      cachedStorageSet({ [FEATURE_HIDDEN_KEY]: map });
    } catch {}
  });
  loadVodAbLoopButton();

  // 재생 속도 휠 조절 단위(기본: 치지직 단계).
  const VOD_SPEED_WHEEL_STEP_KEY = "cheeseVodSpeedWheelStep";
  const vodSpeedWheelStepGroup = document.querySelector("[data-vod-speed-wheel-step]");
  function reflectVodSpeedWheelStep(value) {
    vodSpeedWheelStepGroup?.querySelectorAll("[data-vod-speed-wheel-step-value]").forEach((button) => {
      const on = button.dataset.vodSpeedWheelStepValue === value;
      button.classList.toggle("is-active", on);
      button.setAttribute("aria-checked", String(on));
    });
  }
  vodSpeedWheelStepGroup?.querySelectorAll("[data-vod-speed-wheel-step-value]").forEach((button) => {
    button.addEventListener("click", () => {
      const value = button.dataset.vodSpeedWheelStepValue === "fine" ? "fine" : "preset";
      reflectVodSpeedWheelStep(value);
      cachedStorageSet({ [VOD_SPEED_WHEEL_STEP_KEY]: value });
    });
  });
  (async () => {
    try {
      const data = await cachedStorageGet(VOD_SPEED_WHEEL_STEP_KEY);
      reflectVodSpeedWheelStep(data?.[VOD_SPEED_WHEEL_STEP_KEY] === "fine" ? "fine" : "preset");
    } catch {
      reflectVodSpeedWheelStep("preset");
    }
  })();

  // 타임라인 메모(라이브·다시보기 메모 → 다시보기 댓글 붙여넣기). 기본 켜짐.
  const TIMELINE_MEMO_KEY = "cheeseTimelineMemoOn";
  const timelineMemoInput = document.querySelector("[data-timeline-memo]");
  async function loadTimelineMemo() {
    let on = true;
    try {
      const d = await cachedStorageGet(TIMELINE_MEMO_KEY);
      on = d?.[TIMELINE_MEMO_KEY] !== false;
    } catch {}
    if (timelineMemoInput) timelineMemoInput.checked = on;
  }
  timelineMemoInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({ [TIMELINE_MEMO_KEY]: timelineMemoInput.checked });
    } catch {}
  });
  loadTimelineMemo();

  // 저장된 메모 관리(채널·방송별 목록 + 선택/전체 삭제).
  const TIMELINE_MEMO_STORE_KEY = "cheeseTimelineMemoV1";
  const memoManageList = document.querySelector("[data-memo-manage-list]");
  const memoManageDelete = document.querySelector("[data-memo-manage-delete]");
  const memoManageClear = document.querySelector("[data-memo-manage-clear]");
  const memoManageSave = document.querySelector("[data-memo-manage-save]");
  const memoManageRow = document.querySelector("[data-memo-manage-row]");
  const memoTrashWrap = document.querySelector("[data-memo-trash-wrap]");
  const memoTrashList = document.querySelector("[data-memo-trash-list]");
  const TIMELINE_MEMO_TRASH_KEY = "cheeseTimelineMemoTrash";
  const TimelineMemo = globalThis.CheeseTimelineMemo;

  const memoManageLabel = (session) => {
    const d = new Date(Number(session?.startAt) || 0);
    const week = "일월화수목금토"[d.getDay()] || "";
    const p2 = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}.${p2(d.getMonth() + 1)}.${p2(d.getDate())}(${week}) ${p2(d.getHours())}:${p2(d.getMinutes())}`;
  };

  function syncMemoManageButtons() {
    if (!memoManageDelete) return;
    const checked = memoManageList
      ? memoManageList.querySelectorAll("input:checked").length
      : 0;
    memoManageDelete.disabled = checked === 0;
    memoManageDelete.textContent = checked
      ? `선택 삭제 (${checked})`
      : "선택 삭제";
    if (memoManageSave) {
      memoManageSave.disabled = checked === 0;
      memoManageSave.textContent = checked ? `선택 저장 (${checked})` : "선택 저장";
    }
  }

  async function readMemoSessions() {
    try {
      const d = await cachedStorageGet(TIMELINE_MEMO_STORE_KEY);
      const raw = d?.[TIMELINE_MEMO_STORE_KEY];
      return Array.isArray(raw) ? raw : [];
    } catch {
      return [];
    }
  }
  // ⚠ 설정 화면 캐시(storagePrefetch)는 SETTINGS_STORAGE_KEYS 만 읽어 둔다. 휴지통은 거기 없어 캐시로 읽으면
  //   늘 빈 목록이 돌아오고, 그 위에 새 기록을 쓰면 이미 있던 지운 메모가 사라진다 → 저장소에서 바로 읽는다.
  async function readMemoTrash() {
    try {
      const d = await chrome.storage.local.get(TIMELINE_MEMO_TRASH_KEY);
      return TimelineMemo ? TimelineMemo.normalizeTrash(d?.[TIMELINE_MEMO_TRASH_KEY]) : [];
    } catch {
      return [];
    }
  }
  // 지우는 방송을 먼저 휴지통에 넣고 목록에서 뺀다(메모 창과 같은 휴지통, 30일).
  async function moveMemoSessionsToTrash(keepFn, kind) {
    const sessions = await readMemoSessions();
    const gone = sessions.filter((x) => !keepFn(x));
    if (!gone.length) return;
    if (TimelineMemo) {
      const { trash } = TimelineMemo.addToTrash(await readMemoTrash(), gone, kind);
      await cachedStorageSet({ [TIMELINE_MEMO_TRASH_KEY]: trash });
    }
    await cachedStorageSet({ [TIMELINE_MEMO_STORE_KEY]: sessions.filter(keepFn) });
  }

  const memoTrashKindLabel = { one: "선택·방송 비우기", all: "전체 삭제", item: "항목 삭제" };
  async function renderMemoTrash() {
    if (!memoTrashList || !memoTrashWrap) return;
    const trash = await readMemoTrash();
    memoTrashWrap.hidden = !trash.length;
    if (!trash.length) {
      memoTrashList.innerHTML = "";
      return;
    }
    memoTrashList.innerHTML =
      "<ul>" +
      trash
        .map((entry) => {
          const x = entry.session;
          const name = x.channelName || `채널 ${x.channelId.slice(0, 8)}`;
          return (
            `<li><div class="settings-memo-trash-main">` +
            `<span><b>${escapeHtml(name)}</b> · ${escapeHtml(memoManageLabel(x))} 방송</span>` +
            `<small>${escapeHtml(memoTrashKindLabel[entry.kind] || "")} · ${escapeHtml(memoManageLabel({ startAt: entry.at }))} 지움 · 메모 ${x.items.length}개</small>` +
            `</div><button type="button" data-memo-trash-restore="${escapeHtml(entry.id)}">되살리기</button></li>`
          );
        })
        .join("") +
      "</ul>";
  }

  memoTrashList?.addEventListener("click", async (event) => {
    const button = event.target instanceof Element ? event.target.closest("[data-memo-trash-restore]") : null;
    if (!button || !TimelineMemo) return;
    button.disabled = true;
    try {
      const result = TimelineMemo.restoreFromTrash(
        await readMemoSessions(),
        await readMemoTrash(),
        [button.dataset.memoTrashRestore || ""],
      );
      await cachedStorageSet({
        [TIMELINE_MEMO_STORE_KEY]: result.sessions.filter((x) => x.items.length),
        [TIMELINE_MEMO_TRASH_KEY]: result.trash,
      });
    } catch {}
    void renderMemoManage();
  });

  memoManageSave?.addEventListener("click", async () => {
    const ids = new Set(
      [...memoManageList.querySelectorAll("input:checked")].map((i) => i.value),
    );
    if (!ids.size || !TimelineMemo) return;
    const sessions = TimelineMemo.normalizeSessions(await readMemoSessions())
      .filter((x) => ids.has(x.id))
      .sort((a, b) => a.startAt - b.startAt);
    TimelineMemo.download(sessions);
  });

  async function renderMemoManage() {
    if (!memoManageList) return;
    // 다시 그려도 고른 방송은 그대로 둔다(메모 창에서 쓰는 동안 목록이 바뀌어도).
    const checkedIds = new Set(
      [...memoManageList.querySelectorAll("input:checked")].map((i) => i.value),
    );
    let sessions = [];
    try {
      const d = await cachedStorageGet(TIMELINE_MEMO_STORE_KEY);
      const raw = d?.[TIMELINE_MEMO_STORE_KEY];
      sessions = Array.isArray(raw) ? raw : [];
    } catch {}
    // 채널별로 묶고, 채널 안에서는 최신 방송부터.
    const byChannel = new Map();
    for (const session of sessions) {
      if (!session?.channelId || !Array.isArray(session.items)) continue;
      if (!session.items.length) continue;
      if (!byChannel.has(session.channelId)) {
        byChannel.set(session.channelId, []);
      }
      byChannel.get(session.channelId).push(session);
    }
    void renderMemoTrash();
    if (!byChannel.size) {
      memoManageList.innerHTML =
        '<p class="settings-memo-empty">저장된 메모가 없습니다.</p>';
      if (memoManageClear) memoManageClear.disabled = true;
      syncMemoManageButtons();
      return;
    }
    if (memoManageClear) memoManageClear.disabled = false;
    const groups = [...byChannel.entries()].sort(
      (a, b) =>
        Math.max(...b[1].map((x) => x.startAt || 0)) -
        Math.max(...a[1].map((x) => x.startAt || 0)),
    );
    memoManageList.innerHTML = groups
      .map(([channelId, list]) => {
        const name =
          list.find((x) => x.channelName)?.channelName ||
          `채널 ${channelId.slice(0, 8)}`;
        const total = list.reduce((sum, x) => sum + x.items.length, 0);
        const rows = list
          .sort((a, b) => (b.startAt || 0) - (a.startAt || 0))
          .map(
            (x) =>
              `<li><label><input type="checkbox" value="${escapeHtml(String(x.id || ""))}"${checkedIds.has(String(x.id || "")) ? " checked" : ""}>` +
              `<span>${escapeHtml(memoManageLabel(x))}</span>` +
              `<small>${x.items.length}개</small></label></li>`,
          )
          .join("");
        return (
          `<div class="settings-memo-group">` +
          `<div class="settings-memo-channel">${escapeHtml(name)}` +
          `<small>${list.length}개 방송 · 메모 ${total}개</small></div>` +
          `<ul>${rows}</ul></div>`
        );
      })
      .join("");
    syncMemoManageButtons();
  }

  memoManageList?.addEventListener("change", syncMemoManageButtons);

  memoManageDelete?.addEventListener("click", async () => {
    const ids = new Set(
      [...memoManageList.querySelectorAll("input:checked")].map((i) => i.value),
    );
    if (!ids.size) return;
    try {
      await moveMemoSessionsToTrash((x) => !ids.has(x?.id), "one");
    } catch {}
    void renderMemoManage();
  });

  // 전체 삭제는 한 번 더 눌러야 실행한다(메모 창과 같은 방식). 지운 것은 아래 '지운 메모'에 30일 남는다.
  //   ⚠ 확인 상태가 된 직후 0.5초 안의 클릭은 받지 않는다(더블클릭 한 번으로 지워지지 않게).
  let memoManageClearArmedAt = 0;
  memoManageClear?.addEventListener("click", async () => {
    if (memoManageClear.dataset.armed !== "1") {
      memoManageClear.dataset.armed = "1";
      memoManageClearArmedAt = performance.now();
      memoManageClear.textContent = "정말 전체 삭제할까요?";
      setTimeout(() => {
        if (!memoManageClear.isConnected) return;
        delete memoManageClear.dataset.armed;
        memoManageClear.textContent = "전체 삭제";
      }, 3000);
      return;
    }
    if (performance.now() - memoManageClearArmedAt < 500) return;
    delete memoManageClear.dataset.armed;
    memoManageClear.textContent = "전체 삭제";
    try {
      await moveMemoSessionsToTrash(() => false, "all");
    } catch {}
    void renderMemoManage();
  });

  // 메모 창(치지직 탭)에서 쓰거나 지운 것을 바로 반영한다.
  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local" || !memoManageRow) return;
      if (changes[TIMELINE_MEMO_STORE_KEY] || changes[TIMELINE_MEMO_TRASH_KEY]) void renderMemoManage();
    });
  } catch {}

  if (memoManageRow) void renderMemoManage();

  // ── 저장된 채널 메모(channelMemo.js) ───────────────────────────────────────
  // ⚠ 설정 캐시(storagePrefetch)는 SETTINGS_STORAGE_KEYS 만 읽어 둔다. 채널 메모 키는 거기 없어 저장소에서 바로 읽는다.
  //   지우면 10초 동안 되돌릴 수 있다(지운 순간의 값을 들고 있다가 그대로 다시 쓴다).
  const cmemoRow = document.querySelector("[data-cmemo-manage-row]");
  const cmemoList = document.querySelector("[data-cmemo-manage-list]");
  const cmemoSearch = document.querySelector("[data-cmemo-manage-search]");
  const cmemoDelete = document.querySelector("[data-cmemo-manage-delete]");
  const cmemoUndo = document.querySelector("[data-cmemo-manage-undo]");
  const ChannelMemo = globalThis.CheeseChannelMemo;
  let cmemoUndoState = null; // { before, timer }
  let cmemoArmedAt = 0;

  async function readChannelMemo() {
    try {
      const d = await chrome.storage.local.get(ChannelMemo.KEY);
      return ChannelMemo.normalize(d?.[ChannelMemo.KEY]);
    } catch {
      return ChannelMemo.normalize(null);
    }
  }
  function syncCmemoButtons() {
    if (!cmemoDelete) return;
    const checked = cmemoList ? cmemoList.querySelectorAll("input:checked").length : 0;
    if (cmemoDelete.dataset.armed === "1" && !checked) {
      delete cmemoDelete.dataset.armed;
    }
    cmemoDelete.disabled = checked === 0;
    if (cmemoDelete.dataset.armed !== "1") {
      cmemoDelete.textContent = checked ? `선택 삭제 (${checked})` : "선택 삭제";
    }
  }
  async function renderCmemoManage() {
    if (!cmemoList || !ChannelMemo) return;
    const checkedIds = new Set([...cmemoList.querySelectorAll("input:checked")].map((i) => i.value));
    const memo = await readChannelMemo();
    const query = String(cmemoSearch?.value || "").trim().toLowerCase();
    const rows = Object.entries(memo.channels)
      .map(([id, e]) => ({ id, e, at: Math.max(e.u || 0, e.f.length ? e.f[e.f.length - 1].at : 0) }))
      .filter(({ e }) => !query || `${e.n}\n${e.text}\n${e.f.map((x) => x.via || "").join("\n")}`.toLowerCase().includes(query))
      .sort((a, b) => b.at - a.at);
    if (!rows.length) {
      cmemoList.innerHTML = `<p class="settings-memo-empty">${query ? "찾는 채널 메모가 없습니다." : "저장된 채널 메모가 없습니다."}</p>`;
      syncCmemoButtons();
      return;
    }
    cmemoList.innerHTML =
      "<ul>" +
      rows
        .map(({ id, e }) => {
          const last = e.f[e.f.length - 1];
          const text = e.text.trim().replace(/\s+/g, " ");
          return (
            `<li><label class="settings-cmemo-item">` +
            `<input type="checkbox" value="${escapeHtml(id)}"${checkedIds.has(id) ? " checked" : ""}>` +
            (e.img ? `<img src="${escapeHtml(e.img)}?type=f60_60_na" alt="" loading="lazy">` : `<span class="settings-cmemo-noimg"></span>`) +
            `<span class="settings-cmemo-main">` +
            `<a href="https://chzzk.naver.com/${escapeHtml(id)}" target="_blank" rel="noopener">${escapeHtml(e.n || `채널 ${id.slice(0, 8)}`)}</a>` +
            (text ? `<span class="settings-cmemo-text">${escapeHtml(text)}</span>` : "") +
            (last
              ? `<small class="${last.on ? "" : "is-off"}">${escapeHtml(`${ChannelMemo.dateText(last.at)} ${ChannelMemo.eventText(last)}`)}</small>`
              : "") +
            `</span></label></li>`
          );
        })
        .join("") +
      "</ul>";
    syncCmemoButtons();
  }
  function showCmemoUndo(before, count) {
    if (!cmemoUndo) return;
    clearTimeout(cmemoUndoState?.timer);
    cmemoUndoState = {
      before,
      timer: setTimeout(() => {
        cmemoUndoState = null;
        cmemoUndo.hidden = true;
      }, 10000),
    };
    cmemoUndo.querySelector("span").textContent = `채널 ${count}개의 메모를 지웠습니다.`;
    cmemoUndo.hidden = false;
  }
  cmemoList?.addEventListener("change", () => {
    if (cmemoDelete) {
      delete cmemoDelete.dataset.armed;
    }
    syncCmemoButtons();
  });
  cmemoSearch?.addEventListener("input", () => void renderCmemoManage());
  // 한 번 더 눌러야 지운다. 확인 상태 직후 0.5초 안의 클릭은 받지 않는다(더블클릭 한 번으로 지워지지 않게).
  cmemoDelete?.addEventListener("click", async () => {
    const ids = [...cmemoList.querySelectorAll("input:checked")].map((i) => i.value);
    if (!ids.length) return;
    if (cmemoDelete.dataset.armed !== "1") {
      cmemoDelete.dataset.armed = "1";
      cmemoArmedAt = performance.now();
      cmemoDelete.textContent = `정말 ${ids.length}개 지울까요?`;
      setTimeout(() => {
        if (cmemoDelete.dataset.armed !== "1") return;
        delete cmemoDelete.dataset.armed;
        syncCmemoButtons();
      }, 3000);
      return;
    }
    if (performance.now() - cmemoArmedAt < 500) return;
    delete cmemoDelete.dataset.armed;
    const memo = await readChannelMemo();
    const before = JSON.parse(JSON.stringify(memo));
    ids.forEach((id) => delete memo.channels[id]);
    try {
      await chrome.storage.local.set({ [ChannelMemo.KEY]: memo });
    } catch {}
    cmemoList.querySelectorAll("input:checked").forEach((i) => (i.checked = false));
    showCmemoUndo(before, ids.length);
    void renderCmemoManage();
  });
  cmemoUndo?.querySelector("button")?.addEventListener("click", async () => {
    if (!cmemoUndoState) return;
    // 지운 뒤 다른 채널에 새로 쓴 메모는 살리고, 지운 채널만 되돌린다.
    const now = await readChannelMemo();
    const merged = { v: 1, channels: { ...cmemoUndoState.before.channels, ...now.channels } };
    clearTimeout(cmemoUndoState.timer);
    cmemoUndoState = null;
    cmemoUndo.hidden = true;
    try {
      await chrome.storage.local.set({ [ChannelMemo.KEY]: ChannelMemo.normalize(merged) });
    } catch {}
    void renderCmemoManage();
  });
  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && cmemoRow && ChannelMemo && changes[ChannelMemo.KEY]) void renderCmemoManage();
    });
  } catch {}
  if (cmemoRow && ChannelMemo) void renderCmemoManage();

  // ── 저장된 채팅 기록 삭제(채널 단위 / 전체) ──────────────────────────────
  // ⚠ 리캡 본문은 chatRecap:<계정>:<채널>:<월>[:part:N] 로 흩어져 있고, 카탈로그
  //   (chatRecapCatalog:<계정>)와 다시보기 통계(chatRecapVodChatStatsV1:...)가
  //   같은 채널을 따로 가리킨다. 한 곳만 지우면 목록에는 남아 다시 계산되므로
  //   같은 채널의 세 갈래를 함께 지운다.
  const recapManageRow = document.querySelector("[data-recap-manage-row]");
  const recapManageList = document.querySelector("[data-recap-manage-list]");
  const recapManageDelete = document.querySelector(
    "[data-recap-manage-delete]",
  );
  const recapManageClear = document.querySelector("[data-recap-manage-clear]");
  const RECAP_ROW_RE =
    /^chatRecap:([0-9a-f]{32}):([0-9a-f]{32}):(\d{4}-\d{2})(?::part:\d+)?$/i;
  const RECAP_STATS_RE =
    /^chatRecapVodChatStatsV1:([0-9a-f]{32}):([0-9a-f]{32})$/i;

  function syncRecapManageButtons() {
    if (!recapManageDelete) return;
    const checked = recapManageList
      ? recapManageList.querySelectorAll("input:checked").length
      : 0;
    recapManageDelete.disabled = checked === 0;
    recapManageDelete.textContent = checked
      ? `선택 삭제 (${checked})`
      : "선택 삭제";
  }

  // 채팅 기록 키를 채널별로 묶어 키와 월 수를 모은다.
  // ⚠ 저장소 전체(get(null))를 읽지 않는다. 시청 시간·재생목록 등 다른 사용자 데이터까지 값으로 받아
  //   풀어야 해, 저장소가 클수록 오래 걸렸다(실측: 약 8MB 에서 106 → 230~260ms, 그동안 뒤의 읽기도 밀림).
  //   getKeys 가 있으면 채팅 기록 키만 골라 그 값만 읽고, 없는 브라우저만 전체를 읽는다.
  async function collectRecapChannels() {
    const byChannel = new Map();
    let snapshot = {};
    try {
      if (typeof chrome.storage.local.getKeys === "function") {
        const keys = (await chrome.storage.local.getKeys()).filter(
          (key) => RECAP_ROW_RE.test(key) || RECAP_STATS_RE.test(key),
        );
        snapshot = keys.length ? (await chrome.storage.local.get(keys)) || {} : {};
      } else {
        snapshot = (await chrome.storage.local.get(null)) || {};
      }
    } catch {
      return byChannel;
    }
    for (const key of Object.keys(snapshot)) {
      const row = RECAP_ROW_RE.exec(key);
      const stats = row ? null : RECAP_STATS_RE.exec(key);
      const match = row || stats;
      if (!match) continue;
      const accountId = match[1].toLowerCase();
      const channelId = match[2].toLowerCase();
      const id = `${accountId}:${channelId}`;
      if (!byChannel.has(id)) {
        byChannel.set(id, {
          accountId,
          channelId,
          keys: [],
          months: new Set(),
          rows: 0,
        });
      }
      const entry = byChannel.get(id);
      entry.keys.push(key);
      if (row) {
        entry.months.add(row[3]);
        const value = snapshot[key];
        const items = Array.isArray(value?.items) ? value.items : [];
        entry.rows += items.length;
      }
    }
    return byChannel;
  }

  let recapManageChannels = new Map();

  async function renderRecapManage() {
    if (!recapManageList) return;
    recapManageList.innerHTML =
      '<p class="settings-memo-empty">불러오는 중…</p>';
    recapManageChannels = await collectRecapChannels();
    if (!recapManageChannels.size) {
      recapManageList.innerHTML =
        '<p class="settings-memo-empty">저장된 채팅 기록이 없습니다.</p>';
      if (recapManageClear) recapManageClear.disabled = true;
      syncRecapManageButtons();
      return;
    }
    if (recapManageClear) recapManageClear.disabled = false;
    const groups = [...recapManageChannels.entries()].sort(
      (a, b) => b[1].rows - a[1].rows,
    );
    recapManageList.innerHTML = groups
      .map(([id, entry]) => {
        const name = `채널 ${entry.channelId.slice(0, 8)}`;
        const months = entry.months.size;
        const detail = months
          ? `${months}개월 · 채팅 ${entry.rows.toLocaleString("ko-KR")}개`
          : "다시보기 통계만";
        return (
          // 행을 따로 지울 수 있게 id 를 붙인다(선택 삭제는 전체를 다시 그리지 않는다).
          `<div class="settings-memo-group" data-recap-row="${escapeHtml(id)}">` +
          `<label class="settings-memo-channel">` +
          `<input type="checkbox" value="${escapeHtml(id)}">` +
          `<span>${escapeHtml(name)}</span>` +
          `<small>${escapeHtml(detail)}</small></label></div>`
        );
      })
      .join("");
    syncRecapManageButtons();
    void decorateRecapManageNames(groups);
  }

  // 채널 상세 API 가 이름을 주지 않는 채널이 있다(폐쇄·개명·비공개 등). 그때는
  // 팔로잉·구독 목록에 남아 있는 이름으로 메운다. 세 곳 모두 실패한 채널만
  // 해시 8자리로 남는다.
  const recapNameFallback = new Map();
  let recapNameFallbackLoaded = false;

  async function loadRecapNameFallback() {
    if (recapNameFallbackLoaded) return recapNameFallback;
    recapNameFallbackLoaded = true;
    const take = (rows) => {
      for (const row of Array.isArray(rows) ? rows : []) {
        // 팔로잉은 {channel:{...}}, 구독 목록은 행 자체가 채널이다.
        const channel = row?.channel || row;
        const id = String(channel?.channelId || "").toLowerCase();
        const name = String(channel?.channelName || "").trim();
        if (/^[0-9a-f]{32}$/.test(id) && name && !recapNameFallback.has(id)) {
          recapNameFallback.set(id, name);
        }
      }
    };
    const readJson = async (url) => {
      try {
        const res = await fetch(url, {
          credentials: "include",
          headers: { accept: "application/json" },
        });
        return res.ok ? (await res.json())?.content : null;
      } catch {
        return null;
      }
    };
    const followingsUrl = (page) =>
      `https://api.chzzk.naver.com/service/v1/channels/followings?page=${page}&size=505&sortType=FOLLOW`;
    await Promise.all([
      (async () => {
        const first = await readJson(followingsUrl(0));
        take(first?.followingList);
        const totalPage = Math.max(1, Number(first?.totalPage) || 1);
        // 팔로잉이 많은 계정도 있으므로 나머지 페이지도 따라간다(상한은 둔다).
        for (let page = 1; page < Math.min(totalPage, 10); page += 1) {
          take((await readJson(followingsUrl(page)))?.followingList);
        }
      })(),
      (async () => {
        take(
          await readJson(
            "https://api.chzzk.naver.com/commercial/v1/subscribe/channels",
          ),
        );
      })(),
      (async () => {
        take(
          await readJson(
            "https://api.chzzk.naver.com/commercial/v1/subscribe/channels/expired",
          ),
        );
      })(),
    ]);
    return recapNameFallback;
  }

  async function fetchRecapChannelName(channelId) {
    try {
      const res = await fetch(
        `https://api.chzzk.naver.com/service/v1/channels/${encodeURIComponent(channelId)}`,
        { credentials: "include" },
      );
      if (res.ok) {
        const name = String(
          (await res.json())?.content?.channelName || "",
        ).trim();
        if (name) return name;
      }
    } catch {}
    return "";
  }

  // ⚠ 채널마다 한 건씩 순차로 부르면 목록이 길 때 이름이 한참 뒤에 채워진다.
  //   차단 목록과 같은 방식으로 동시 6개 워커 풀을 쓴다.
  async function decorateRecapManageNames(groups) {
    const paint = (id, name) => {
      if (!name || !recapManageList?.isConnected) return;
      const input = recapManageList.querySelector(
        `input[value="${CSS.escape(id)}"]`,
      );
      const span = input?.parentElement?.querySelector("span");
      if (span) span.textContent = name;
    };
    const pending = [];
    let cursor = 0;
    const worker = async () => {
      while (cursor < groups.length) {
        const [id, entry] = groups[cursor++];
        const name = await fetchRecapChannelName(entry.channelId);
        if (name) paint(id, name);
        else pending.push([id, entry.channelId]);
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(6, groups.length) }, worker),
    );
    // 상세 API 가 비운 채널만 팔로잉·구독 목록으로 메운다.
    // ⚠ 미리 받아 두지 않는다. 모든 채널이 이름을 주는 계정에서는 팔로잉
    //   페이지까지 부르는 요청이 통째로 낭비된다.
    if (!pending.length) return;
    const fallback = await loadRecapNameFallback();
    for (const [id, channelId] of pending) {
      paint(id, fallback.get(channelId) || "");
    }
  }

  // 저장 키·카탈로그 정리는 채팅 리캡 화면과 같은 공용 처리(recordManage.js)에 맡긴다.
  // ⚠ 본문 삭제 실패는 그쪽에서 던진다. 호출부가 목록에서 행을 지울지 되돌릴지 판단한다.
  async function removeRecapChannels(ids) {
    const groups = ids.map((id) => recapManageChannels.get(id)).filter(Boolean);
    await globalThis.CheeseRecordManage.chatRecap.remove(groups);
  }

  recapManageList?.addEventListener("change", syncRecapManageButtons);

  // ⚠ 선택 삭제는 목록 전체를 다시 그리지 않는다. 전체 렌더는 저장소를 통째로
  //   다시 읽고 채널명도 다시 조회해서, 지우지 않은 행까지 잠깐 사라졌다 돌아오고
  //   스크롤 위치도 잃는다. 고른 행만 먼저 숨기고 끝나면 그 행만 없앤다.
  recapManageDelete?.addEventListener("click", async () => {
    const inputs = [...recapManageList.querySelectorAll("input:checked")];
    const ids = inputs.map((input) => input.value);
    if (!ids.length) return;
    recapManageDelete.disabled = true;
    const rows = ids
      .map((id) =>
        recapManageList.querySelector(`[data-recap-row="${CSS.escape(id)}"]`),
      )
      .filter(Boolean);
    rows.forEach((row) => row.classList.add("is-removing"));
    let failed = false;
    try {
      await removeRecapChannels(ids);
    } catch {
      failed = true;
    }
    if (failed) {
      // 지우지 못했으면 숨김을 되돌린다(목록과 저장소가 어긋나지 않게).
      rows.forEach((row) => row.classList.remove("is-removing"));
      syncRecapManageButtons();
      settingsToast("채팅 기록을 삭제하지 못했습니다.");
      return;
    }
    rows.forEach((row) => row.remove());
    ids.forEach((id) => recapManageChannels.delete(id));
    settingsToast(`${ids.length}개 채널의 채팅 기록을 삭제했습니다.`);
    if (!recapManageChannels.size) {
      recapManageList.innerHTML =
        '<p class="settings-memo-empty">저장된 채팅 기록이 없습니다.</p>';
      if (recapManageClear) recapManageClear.disabled = true;
    }
    syncRecapManageButtons();
  });

  // ⚠ 전체 삭제는 되돌릴 수 없다. 한 번 더 눌러야 실행한다(저장된 메모와 같은 방식).
  recapManageClear?.addEventListener("click", async () => {
    if (recapManageClear.dataset.armed !== "1") {
      recapManageClear.dataset.armed = "1";
      recapManageClear.textContent = "정말 전체 삭제할까요?";
      setTimeout(() => {
        if (!recapManageClear.isConnected) return;
        delete recapManageClear.dataset.armed;
        recapManageClear.textContent = "전체 삭제";
      }, 3000);
      return;
    }
    delete recapManageClear.dataset.armed;
    recapManageClear.textContent = "전체 삭제";
    recapManageClear.disabled = true;
    try {
      // 가져오기 완료 표식까지 비워 다시보기를 처음부터 다시 모을 수 있게 한다.
      await globalThis.CheeseRecordManage.chatRecap.clearAll();
    } catch {
      recapManageClear.disabled = false;
      settingsToast("채팅 기록을 삭제하지 못했습니다.");
      return;
    }
    settingsToast("저장된 채팅 기록을 모두 삭제했습니다.");
    void renderRecapManage();
  });

  // 기록 관리 목록(채팅 기록·통나무파워 내역)은 그 행이 보일 때 처음 읽는다. 팝업을 열 때마다 읽으면
  // 대부분 보지도 않는 목록 때문에 큰 사용자 데이터를 받아 풀었다. 접힌 세부 설정 안이면 펼칠 때,
  // 다른 탭이면 그 탭을 열 때, 검색으로 드러나면 그때 읽는다.
  function whenRowVisible(row, run) {
    if (!row) return;
    if (typeof IntersectionObserver !== "function") {
      run();
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      run();
    }, { rootMargin: "300px 0px" });
    observer.observe(row);
  }

  whenRowVisible(recapManageRow, () => void renderRecapManage());

  // ── 통나무파워 내역 기록 켜기/끄기(기본 켜짐) ─────────────────────────────
  // 배경(background.js lpLogEnabled)이 이 값을 보고 새 기록·보유량 비교를 멈춘다.
  const LOG_POWER_LOG_ENABLED_KEY = "cheeseLogPowerLogEnabled";
  const logPowerLogEnabledInput = document.querySelector("[data-log-power-log-enabled]");
  if (logPowerLogEnabledInput) {
    (async () => {
      let on = true;
      try {
        const data = await cachedStorageGet(LOG_POWER_LOG_ENABLED_KEY);
        on = data?.[LOG_POWER_LOG_ENABLED_KEY] !== false;
      } catch {}
      logPowerLogEnabledInput.checked = on;
    })();
    logPowerLogEnabledInput.addEventListener("change", () => {
      try {
        cachedStorageSet({ [LOG_POWER_LOG_ENABLED_KEY]: logPowerLogEnabledInput.checked });
      } catch {}
    });
  }

  // ── 통나무파워 저장된 내역: 채널별 선택 삭제·전체 삭제 ──────────────────────
  // 내 채팅 기록 '저장된 기록'과 같은 모양. 삭제는 배경의 단일 작성자에 맡긴다
  // (recordManage.js logPower — 보유량 비교 기준도 함께 초기화한다).
  const lpManageRow = document.querySelector("[data-lp-manage-row]");
  const lpManageList = document.querySelector("[data-lp-manage-list]");
  const lpManageDelete = document.querySelector("[data-lp-manage-delete]");
  const lpManageClear = document.querySelector("[data-lp-manage-clear]");
  let lpManageGroups = new Map();

  function syncLpManageButtons() {
    if (!lpManageDelete) return;
    const checked = lpManageList ? lpManageList.querySelectorAll("input:checked").length : 0;
    lpManageDelete.disabled = checked === 0;
    lpManageDelete.textContent = checked ? `선택 삭제 (${checked})` : "선택 삭제";
  }

  async function renderLpManage() {
    if (!lpManageList) return;
    lpManageList.innerHTML = '<p class="settings-memo-empty">불러오는 중…</p>';
    let groups = [];
    try {
      groups = await globalThis.CheeseRecordManage.logPower.collect();
    } catch {}
    lpManageGroups = new Map(groups.map((group) => [group.id, group]));
    if (lpManageClear) lpManageClear.disabled = !groups.length;
    lpManageList.innerHTML = groups.length
      ? groups
          .map(
            (group) =>
              `<div class="settings-memo-group" data-lp-row="${escapeHtml(group.id)}">` +
              `<label class="settings-memo-channel">` +
              `<input type="checkbox" value="${escapeHtml(group.id)}">` +
              `<span>${escapeHtml(group.name || `채널 ${group.channelId.slice(0, 8)}`)}</span>` +
              `<small>${escapeHtml(group.detail)}</small></label></div>`,
          )
          .join("")
      : '<p class="settings-memo-empty">저장된 통나무파워 내역이 없습니다.</p>';
    syncLpManageButtons();
  }

  lpManageList?.addEventListener("change", syncLpManageButtons);

  lpManageDelete?.addEventListener("click", async () => {
    const ids = [...lpManageList.querySelectorAll("input:checked")].map((input) => input.value);
    const groups = ids.map((id) => lpManageGroups.get(id)).filter(Boolean);
    if (!groups.length) return;
    lpManageDelete.disabled = true;
    try {
      await globalThis.CheeseRecordManage.logPower.remove(groups);
    } catch {
      syncLpManageButtons();
      settingsToast("통나무파워 내역을 삭제하지 못했습니다.");
      return;
    }
    settingsToast(`${groups.length}개 채널의 통나무파워 내역을 삭제했습니다.`);
    void renderLpManage();
  });

  // ⚠ 전체 삭제는 되돌릴 수 없다. 한 번 더 눌러야 실행한다(채팅 기록과 같은 방식).
  lpManageClear?.addEventListener("click", async () => {
    if (lpManageClear.dataset.armed !== "1") {
      lpManageClear.dataset.armed = "1";
      lpManageClear.textContent = "정말 전체 삭제할까요?";
      setTimeout(() => {
        if (!lpManageClear.isConnected) return;
        delete lpManageClear.dataset.armed;
        lpManageClear.textContent = "전체 삭제";
      }, 3000);
      return;
    }
    delete lpManageClear.dataset.armed;
    lpManageClear.textContent = "전체 삭제";
    lpManageClear.disabled = true;
    try {
      await globalThis.CheeseRecordManage.logPower.clearAll();
    } catch {
      lpManageClear.disabled = false;
      settingsToast("통나무파워 내역을 삭제하지 못했습니다.");
      return;
    }
    settingsToast("저장된 통나무파워 내역을 모두 삭제했습니다.");
    void renderLpManage();
  });

  whenRowVisible(lpManageRow, () => void renderLpManage());

  // 자동 표시(캐시가 있을 때) + 하위 옵션(캐시가 없어도 자동 수집).
  // 상위(채팅 활성도)가 꺼져 있으면 둘 다, 자동 표시가 꺼져 있으면 자동 수집을 잠근다.
  const VOD_CHAT_GRAPH_AUTO_KEY = "cheeseVodChatGraphAuto";
  const VOD_CHAT_GRAPH_AUTO_COLLECT_KEY = "cheeseVodChatGraphAutoCollect";
  const vodChatGraphAutoInput = document.querySelector(
    "[data-vod-chat-graph-auto]",
  );
  const vodChatGraphAutoCollectInput = document.querySelector(
    "[data-vod-chat-graph-auto-collect]",
  );

  function syncVodChatGraphAutoLock() {
    const graphOn = vodChatGraphInput?.checked === true;
    const autoOn = vodChatGraphAutoInput?.checked === true;
    if (vodChatGraphAutoInput) vodChatGraphAutoInput.disabled = !graphOn;
    if (vodChatGraphAutoCollectInput) {
      vodChatGraphAutoCollectInput.disabled = !graphOn || !autoOn;
    }
  }

  async function loadVodChatGraphAuto() {
    let auto = false;
    let autoCollect = false;
    try {
      const data = await cachedStorageGet([
        VOD_CHAT_GRAPH_AUTO_KEY,
        VOD_CHAT_GRAPH_AUTO_COLLECT_KEY,
      ]);
      auto = data?.[VOD_CHAT_GRAPH_AUTO_KEY] === true;
      autoCollect = data?.[VOD_CHAT_GRAPH_AUTO_COLLECT_KEY] === true;
    } catch {}
    if (vodChatGraphAutoInput) vodChatGraphAutoInput.checked = auto;
    if (vodChatGraphAutoCollectInput) {
      vodChatGraphAutoCollectInput.checked = autoCollect;
    }
    syncVodChatGraphAutoLock();
  }

  vodChatGraphAutoInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [VOD_CHAT_GRAPH_AUTO_KEY]: vodChatGraphAutoInput.checked,
      });
    } catch {}
    syncVodChatGraphAutoLock();
  });
  vodChatGraphAutoCollectInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [VOD_CHAT_GRAPH_AUTO_COLLECT_KEY]: vodChatGraphAutoCollectInput.checked,
      });
    } catch {}
  });
  vodChatGraphInput?.addEventListener("change", syncVodChatGraphAutoLock);
  loadVodChatGraphAuto();

  // ── 방장·매니저 채팅(기본 OFF) + 제외할 봇 목록 ────────────────────────────
  // ⚠ 예전 키(cheeseVodRoleChatOn, 기본 켜짐)에서 바꿨다. content.js 와 같은 키.
  const VOD_ROLE_CHAT_KEY = "cheeseVodRoleChatEnabled";
  const VOD_ROLE_BOTS_KEY = "cheeseVodRoleChatBots";
  // ⚠ content.js 와 같은 값을 유지해야 한다(설정을 한 번도 건드리지 않은 이용자와
  //   '기본값으로'를 누른 이용자가 같은 목록을 보게 된다).
  const DEFAULT_ROLE_BOTS = [
    "빵떡",
    "뚜봇",
    "뚜이봇",
    "뚜삼봇",
    "뚜사봇",
    "뚜오봇",
    "뚜육봇",
    "뚜칠봇",
    "뚜팔봇",
    "뚜구봇",
    "나디아 봇",
    "다람쥐 봇",
    "악몽봇",
    "쁘띠봇",
    "화릴봇",
    "스텔라이브 봇",
    "픽셀봇",
    "인챈트 봇",
    "아티 봇",
  ];
  const vodRoleChatInput = document.querySelector("[data-vod-role-chat]");
  const roleBotRow = document.querySelector("[data-role-bot-row]");
  const roleBotList = document.querySelector("[data-role-bot-list]");
  const roleBotInput = document.querySelector("[data-role-bot-input]");
  const roleBotAdd = document.querySelector("[data-role-bot-add]");
  const roleBotReset = document.querySelector("[data-role-bot-reset]");
  let roleBots = [...DEFAULT_ROLE_BOTS];

  // ⚠ 채팅 활성도와 독립이다. 예전에는 활성도 팝오버 안에 있어서 함께 잠갔지만
  //   지금은 별도 버튼·별도 저장이라 자기 토글만 본다.
  function syncRoleBotLock() {
    const on = vodRoleChatInput?.checked === true;
    if (roleBotRow) roleBotRow.classList.toggle("is-locked", !on);
    for (const el of [roleBotInput, roleBotAdd, roleBotReset]) {
      if (el) el.disabled = !on;
    }
  }

  function renderRoleBots() {
    if (!roleBotList) return;
    if (!roleBots.length) {
      roleBotList.innerHTML =
        '<p class="settings-memo-empty">제외할 봇이 없습니다.</p>';
      return;
    }
    roleBotList.innerHTML = roleBots
      .map(
        (name, index) =>
          `<span class="settings-bot-chip">${escapeHtml(name)}` +
          `<button type="button" data-role-bot-remove="${index}" ` +
          `aria-label="${escapeHtml(name)} 삭제">✕</button></span>`,
      )
      .join("");
  }

  function saveRoleBots() {
    try {
      cachedStorageSet({ [VOD_ROLE_BOTS_KEY]: roleBots });
    } catch {}
  }

  function addRoleBot() {
    const name = String(roleBotInput?.value || "").trim();
    if (!name) return;
    // 공백만 다른 이름은 같은 것으로 본다("나디아 봇" / "나디아봇").
    const key = name.replace(/\s+/g, "").toLowerCase();
    if (roleBots.some((x) => x.replace(/\s+/g, "").toLowerCase() === key)) {
      if (roleBotInput) roleBotInput.value = "";
      return;
    }
    roleBots.push(name);
    if (roleBotInput) roleBotInput.value = "";
    renderRoleBots();
    saveRoleBots();
  }

  async function loadVodRoleChat() {
    let on = false;
    try {
      const data = await cachedStorageGet([
        VOD_ROLE_CHAT_KEY,
        VOD_ROLE_BOTS_KEY,
      ]);
      on = data?.[VOD_ROLE_CHAT_KEY] === true; // 기본 OFF
      const stored = data?.[VOD_ROLE_BOTS_KEY];
      // ⚠ 빈 배열은 '전부 지웠다'는 뜻이라 기본값으로 되돌리지 않는다.
      roleBots = Array.isArray(stored)
        ? stored.map((x) => String(x || "").trim()).filter(Boolean)
        : [...DEFAULT_ROLE_BOTS];
    } catch {}
    if (vodRoleChatInput) vodRoleChatInput.checked = on;
    renderRoleBots();
    syncRoleBotLock();
  }

  vodRoleChatInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({ [VOD_ROLE_CHAT_KEY]: vodRoleChatInput.checked });
    } catch {}
    syncRoleBotLock();
  });
  roleBotAdd?.addEventListener("click", addRoleBot);
  roleBotInput?.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault(); // 설정 폼이 통째로 제출되지 않게 한다
    addRoleBot();
  });
  roleBotList?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-role-bot-remove]");
    if (!btn) return;
    const index = Number(btn.dataset.roleBotRemove);
    if (!Number.isInteger(index)) return;
    roleBots.splice(index, 1);
    renderRoleBots();
    saveRoleBots();
  });
  roleBotReset?.addEventListener("click", () => {
    roleBots = [...DEFAULT_ROLE_BOTS];
    renderRoleBots();
    saveRoleBots();
  });
  loadVodRoleChat();

  // ── 전용 팔로잉 '친밀도' 목록 ────────────────────────────────────────────
  const AFFINITY_ON_KEY = "cheeseFollowAffinityOn";
  const AFFINITY_ORDER_KEY = "cheeseFollowAffinityOrder";
  const AFFINITY_HIDE_OFFLINE_KEY = "cheeseFollowAffinityHideOffline";
  // content.js 와 같은 기본 순서를 유지해야 한다.
  const AFFINITY_METRICS = [
    ["logPower", "통나무파워"],
    ["donation", "후원 횟수"],
    ["chat", "내 채팅"],
    ["subscribe", "구독 개월"],
  ];
  const affinityOnInput = document.querySelector("[data-affinity-on]");
  const affinityHideOfflineInput = document.querySelector(
    "[data-affinity-hide-offline]",
  );
  const affinityOrderList = document.querySelector("[data-affinity-order]");
  const affinityInitialInput = document.querySelector(
    "[data-affinity-initial]",
  );
  const affinityMoreInput = document.querySelector("[data-affinity-more]");
  const AFFINITY_INITIAL_KEY = "cheeseFollowAffinityInitial";
  const AFFINITY_MORE_KEY = "cheeseFollowAffinityMore";
  const AFFINITY_COUNT_MAX = 10;
  const affinitySubRows = document.querySelectorAll("[data-affinity-sub]");
  let affinityOrder = AFFINITY_METRICS.map(([k]) => k);

  // content.js 와 같은 규칙(1~10).
  function sanitizeAffinityCount(value, fallback) {
    const n = Math.round(Number(value));
    return Number.isFinite(n) && n >= 1 && n <= AFFINITY_COUNT_MAX
      ? n
      : fallback;
  }

  function sanitizeAffinityOrder(value) {
    const known = new Set(AFFINITY_METRICS.map(([k]) => k));
    const seen = new Set();
    const out = [];
    for (const key of Array.isArray(value) ? value : []) {
      const k = String(key || "");
      if (known.has(k) && !seen.has(k)) {
        seen.add(k);
        out.push(k);
      }
    }
    // ⚠ 빠진 지표를 버리면 가중치 0 이 되어 조용히 무시된다. 뒤에 채워 넣는다.
    for (const [k] of AFFINITY_METRICS) if (!seen.has(k)) out.push(k);
    return out;
  }

  // 목록 배치 순서(cfSectionOrderList)와 같은 마크업을 쓴다.
  function renderAffinityOrder() {
    if (!affinityOrderList) return;
    const label = Object.fromEntries(AFFINITY_METRICS);
    affinityOrderList.innerHTML = affinityOrder
      .map((key, i) => {
        const last = i === affinityOrder.length - 1;
        // 가중치는 '남은 개수 - 순번'. 4개면 4·3·2·1.
        const weight = affinityOrder.length - i;
        return (
          `<li class="cf-fav-order-item" data-id="${escapeHtml(key)}">` +
          `<span class="cf-fav-order-handle" aria-hidden="true">⠿</span>` +
          `<span class="cf-fav-order-name">${escapeHtml(label[key] || key)}</span>` +
          `<small class="cf-fav-order-weight">×${weight}</small>` +
          `<span class="cf-fav-order-btns">` +
          `<button type="button" class="cf-fav-order-up" data-dir="up" aria-label="위로" title="위로"${i === 0 ? " disabled" : ""}>↑</button>` +
          `<button type="button" class="cf-fav-order-down" data-dir="down" aria-label="아래로" title="아래로"${last ? " disabled" : ""}>↓</button>` +
          `</span></li>`
        );
      })
      .join("");
  }

  function syncAffinityLock() {
    const on = affinityOnInput?.checked === true;
    affinitySubRows.forEach((row) => row.classList.toggle("is-locked", !on));
    if (affinityHideOfflineInput) affinityHideOfflineInput.disabled = !on;
    if (affinityInitialInput) affinityInitialInput.disabled = !on;
    if (affinityMoreInput) affinityMoreInput.disabled = !on;
    affinityOrderList?.querySelectorAll("button").forEach((b) => {
      if (!on) b.disabled = true;
    });
  }

  async function loadAffinity() {
    let on = false;
    let hideOffline = false;
    try {
      const data = await cachedStorageGet([
        AFFINITY_ON_KEY,
        AFFINITY_ORDER_KEY,
        AFFINITY_HIDE_OFFLINE_KEY,
        AFFINITY_INITIAL_KEY,
        AFFINITY_MORE_KEY,
      ]);
      on = data?.[AFFINITY_ON_KEY] === true;
      hideOffline = data?.[AFFINITY_HIDE_OFFLINE_KEY] === true;
      affinityOrder = sanitizeAffinityOrder(data?.[AFFINITY_ORDER_KEY]);
      if (affinityInitialInput) {
        affinityInitialInput.value = String(
          sanitizeAffinityCount(data?.[AFFINITY_INITIAL_KEY], 3),
        );
      }
      if (affinityMoreInput) {
        affinityMoreInput.value = String(
          sanitizeAffinityCount(data?.[AFFINITY_MORE_KEY], 3),
        );
      }
    } catch {}
    if (affinityOnInput) affinityOnInput.checked = on;
    if (affinityHideOfflineInput)
      affinityHideOfflineInput.checked = hideOffline;
    renderAffinityOrder();
    syncAffinityLock();
    // 순서 편집기에 '친밀도' 칸을 넣거나 뺀다.
    cfAffinityOn = on;
    renderCfSectionOrder();
  }

  affinityOnInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({ [AFFINITY_ON_KEY]: affinityOnInput.checked });
    } catch {}
    syncAffinityLock();
    cfAffinityOn = affinityOnInput.checked;
    renderCfSectionOrder();
  });
  affinityHideOfflineInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [AFFINITY_HIDE_OFFLINE_KEY]: affinityHideOfflineInput.checked,
      });
    } catch {}
  });
  affinityOrderList?.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-dir]");
    if (!btn || btn.disabled) return;
    const key = btn.closest("[data-id]")?.dataset.id;
    const i = affinityOrder.indexOf(key);
    const j = btn.dataset.dir === "up" ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= affinityOrder.length) return;
    const next = [...affinityOrder];
    [next[i], next[j]] = [next[j], next[i]];
    affinityOrder = next;
    renderAffinityOrder();
    syncAffinityLock();
    try {
      cachedStorageSet({ [AFFINITY_ORDER_KEY]: affinityOrder });
    } catch {}
  });
  // ⚠ change 에서만 저장한다. input 마다 저장하면 타이핑 중간값(예: 1 → 12 의 '1')이
  //   저장돼 목록이 깜빡인다.
  const bindAffinityCount = (input, key, fallback) => {
    input?.addEventListener("change", () => {
      const next = sanitizeAffinityCount(input.value, fallback);
      input.value = String(next); // 범위 밖 입력을 되돌려 보여 준다
      try {
        cachedStorageSet({ [key]: next });
      } catch {}
    });
  };
  bindAffinityCount(affinityInitialInput, AFFINITY_INITIAL_KEY, 3);
  bindAffinityCount(affinityMoreInput, AFFINITY_MORE_KEY, 3);

  if (affinityOnInput) void loadAffinity();

  // ── 채팅 이모티콘 차단 목록 ────────────────────────────────────────────────
  // Alt+클릭으로 추가된 목록을 여기서 확인·편집한다. 저장 키는 content.js 와 공유.
  const CHAT_BLOCKED_EMOTICONS_KEY = "cheeseChatBlockedEmoticons";
  // 채팅에서는 Set 조회라 개수와 상관없이 가볍다(chatTimestamp.js). ⚠ 예전 300개.
  const CHAT_BLOCKED_EMOTICONS_MAX = 5000;
  // 설정 화면은 처음에 최근 것부터 이만큼만 그린다(5,000개를 한꺼번에 그리면 설정 창이 늦게 뜬다). '모두 보기'로 나머지를 그린다.
  const CHAT_BLOCKED_EMOTICONS_SHOWN = 200;
  let emoBlockShowAll = false;
  const emoBlockRow = document.querySelector("[data-emoticon-block-row]");
  const emoBlockList = document.querySelector("[data-emoticon-block-list]");
  const emoBlockInput = document.querySelector("[data-emoticon-block-input]");
  const emoBlockAdd = document.querySelector("[data-emoticon-block-add]");
  const emoBlockClear = document.querySelector("[data-emoticon-block-clear]");
  let blockedEmoticons = [];

  // content.js·chatTimestamp.js 와 같은 규칙(선택자 안전).
  // 채팅 스트림 이모티콘은 alt 가 없어 "url:https://..." 형태로도 저장된다.
  const sanitizeEmoticonKey = (value) => {
    const raw = String(value || "").trim();
    if (raw.startsWith("url:")) {
      const url = raw.slice(4);
      return /^https:\/\/[\w.-]+\/[^"'\s]*$/.test(url) ? raw : "";
    }
    const key = raw.replace(/^\{:|:\}$/g, "");
    return /^[A-Za-z0-9_]{1,64}$/.test(key) ? key : "";
  };

  function renderBlockedEmoticons() {
    if (!emoBlockList) return;
    const count = document.querySelector("[data-emoticon-block-count]");
    if (count) {
      count.textContent = `${blockedEmoticons.length.toLocaleString("ko-KR")} / ${CHAT_BLOCKED_EMOTICONS_MAX.toLocaleString("ko-KR")}개`;
    }
    if (!blockedEmoticons.length) {
      emoBlockList.innerHTML =
        '<p class="settings-memo-empty">차단한 이모티콘이 없습니다.</p>';
      return;
    }
    // 최근에 차단한 것이 위로 오게 거꾸로 보이고, 지우기는 원래 자리(index)로 한다.
    const order = blockedEmoticons.map((_, index) => index).reverse();
    const shown = emoBlockShowAll ? order : order.slice(0, CHAT_BLOCKED_EMOTICONS_SHOWN);
    const rest = order.length - shown.length;
    emoBlockList.innerHTML = shown
      .map((index) => {
        const key = blockedEmoticons[index];
        // URL 항목은 그대로 두면 칩이 한 줄을 다 먹는다. 그림과 파일명만 보여 준다.
        const isUrl = key.startsWith("url:");
        const url = isUrl ? key.slice(4) : "";
        // ⚠ URL 항목의 파일명은 이모티콘 키와 다르다(d_42 → b_02.gif). 파일명을
        //   키처럼 보여 주면 그 이름으로 다시 입력했을 때 안 먹혀 혼란스럽다.
        //   그림을 보여 주는 게 목적이므로 이름은 '이미지'로만 표시한다.
        const label = isUrl
          ? decodeURIComponent(url.split("/").pop() || url).replace(
              /\.(?:gif|png|webp|jpe?g)$/i,
              "",
            )
          : key;
        // 그림이 있는 항목은 그림만 보여 준다(파일명 글자는 알아보기 어렵고 칩만 넓힌다). 이름으로 넣은 항목은
        //   설정 화면에 그림 주소가 없어 이름을 그대로 보인다.
        const thumb = isUrl
          ? `<img class="settings-emoticon-thumb is-emoticon" src="${escapeHtml(url)}" alt="" ` +
            `width="24" height="24" loading="lazy">`
          : "";
        return (
          `<span class="settings-bot-chip" title="${escapeHtml(isUrl ? url : label)}">` +
          thumb +
          (isUrl ? "" : `<span class="settings-emoticon-name">${escapeHtml(label)}</span>`) +
          `<button type="button" data-emoticon-block-remove="${index}" ` +
          `aria-label="${escapeHtml(label)} 차단 해제">✕</button></span>`
        );
      })
      .join("") +
      (rest > 0
        ? `<button type="button" class="settings-emoticon-more" data-emoticon-block-more>나머지 ${rest.toLocaleString("ko-KR")}개 모두 보기</button>`
        : "");
  }

  function saveBlockedEmoticons() {
    try {
      cachedStorageSet({ [CHAT_BLOCKED_EMOTICONS_KEY]: blockedEmoticons });
    } catch {}
  }

  function addBlockedEmoticon() {
    const key = sanitizeEmoticonKey(emoBlockInput?.value);
    if (emoBlockInput) emoBlockInput.value = "";
    if (!key || blockedEmoticons.includes(key)) return;
    if (blockedEmoticons.length >= CHAT_BLOCKED_EMOTICONS_MAX) return;
    blockedEmoticons.push(key);
    renderBlockedEmoticons();
    saveBlockedEmoticons();
  }

  async function loadBlockedEmoticons() {
    try {
      const data = await cachedStorageGet(CHAT_BLOCKED_EMOTICONS_KEY);
      const list = data?.[CHAT_BLOCKED_EMOTICONS_KEY];
      blockedEmoticons = (Array.isArray(list) ? list : [])
        .map(sanitizeEmoticonKey)
        .filter(Boolean)
        .slice(0, CHAT_BLOCKED_EMOTICONS_MAX);
    } catch {
      blockedEmoticons = [];
    }
    renderBlockedEmoticons();
  }

  emoBlockAdd?.addEventListener("click", addBlockedEmoticon);
  emoBlockInput?.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault(); // 설정 폼이 통째로 제출되지 않게
    addBlockedEmoticon();
  });
  emoBlockList?.addEventListener("click", (e) => {
    if (e.target.closest("[data-emoticon-block-more]")) {
      emoBlockShowAll = true;
      renderBlockedEmoticons();
      return;
    }
    const btn = e.target.closest("[data-emoticon-block-remove]");
    if (!btn) return;
    const index = Number(btn.dataset.emoticonBlockRemove);
    if (!Number.isInteger(index)) return;
    blockedEmoticons.splice(index, 1);
    renderBlockedEmoticons();
    saveBlockedEmoticons();
  });
  emoBlockClear?.addEventListener("click", () => {
    if (!blockedEmoticons.length) return;
    blockedEmoticons = [];
    renderBlockedEmoticons();
    saveBlockedEmoticons();
  });
  // ⚠ 설정 화면은 열 때 읽은 캐시로 그린다. Alt+클릭 차단은 치지직 탭에서
  //   일어나므로, 저장소 변화를 듣지 않으면 이 목록에 영영 안 나타난다.
  //   설정 창을 열어 둔 채 차단해도 바로 보이게 한다.
  try {
    chrome.storage?.onChanged?.addListener((changes, area) => {
      if (area !== "local" || !changes[CHAT_BLOCKED_EMOTICONS_KEY]) return;
      const list = changes[CHAT_BLOCKED_EMOTICONS_KEY].newValue;
      blockedEmoticons = (Array.isArray(list) ? list : [])
        .map(sanitizeEmoticonKey)
        .filter(Boolean)
        .slice(0, CHAT_BLOCKED_EMOTICONS_MAX);
      renderBlockedEmoticons();
    });
  } catch {}
  // '치모티콘 정리'가 설치돼 있으면 Alt+클릭은 그쪽이 처리한다. 열려 있는 치지직
  //   탭에서 그 확장이 넣는 <style> 을 찾아 안내를 띄운다.
  //   (그 확장은 켜질 때 늘 이 style 을 만든다 — 1.6.6 content.js recomputeGrid 에서 확인.)
  // ⚠ 예전에는 탭을 차례로 보다가 한 탭에서 executeScript 가 실패하면(잠든 탭·불러오는 중) 나머지를 보지 않고
  //   끝냈고, 치지직 탭이 없으면 판정을 못 했다. 그래서 그 확장을 쓰는데도 안내가 뜨지 않았다.
  //   탭마다 따로 보고, 확인한 탭이 하나도 없으면 치지직 페이지가 마지막으로 기록한 값(content.js)을 쓴다.
  const CHEEMO_SEEN_KEY = "cheeseCheemoticonSeen";
  async function detectCheemoticonCleaner() {
    const notice = document.querySelector("[data-cheemo-notice]");
    if (!notice) return;
    let checked = 0;
    let found = false;
    try {
      const tabs = await chrome.tabs.query({ url: "https://chzzk.naver.com/*" });
      const results = await Promise.all(
        (tabs || [])
          .filter((tab) => !tab.discarded)
          .map(async (tab) => {
            try {
              const [res] = await chrome.scripting.executeScript({
                target: { tabId: tab.id },
                func: () => Boolean(document.getElementById("cheemoticon-size-style")),
              });
              return typeof res?.result === "boolean" ? res.result : null;
            } catch {
              return null; // 이 탭만 건너뛴다
            }
          }),
      );
      checked = results.filter((value) => value !== null).length;
      found = results.includes(true);
    } catch {}
    if (!checked) {
      try {
        const data = await chrome.storage.local.get(CHEEMO_SEEN_KEY);
        found = data?.[CHEEMO_SEEN_KEY] === true;
      } catch {}
    }
    notice.hidden = !found;
  }

  if (emoBlockRow) {
    void loadBlockedEmoticons();
    void detectCheemoticonCleaner();
  }

  // 다시보기 채팅의 방송 제목 변경 이력 확인(기본 OFF).
  const VOD_TITLE_CHANGES_KEY = "cheeseVodTitleChanges";
  const vodTitleChangesInput = document.querySelector(
    "[data-vod-title-changes]",
  );

  async function loadVodTitleChanges() {
    let on = false;
    try {
      const data = await cachedStorageGet(VOD_TITLE_CHANGES_KEY);
      on = data?.[VOD_TITLE_CHANGES_KEY] === true;
    } catch {}
    if (vodTitleChangesInput) vodTitleChangesInput.checked = on;
  }

  vodTitleChangesInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [VOD_TITLE_CHANGES_KEY]: vodTitleChangesInput.checked,
      });
    } catch {}
  });
  loadVodTitleChanges();

  // 채팅 활성도 그래프의 후원·구독 색(Coloris). 기본값은 content.css 와 맞춘다.
  const VOD_CHAT_GRAPH_COLORS_KEY = "cheeseVodChatGraphColors";
  const VOD_CHAT_GRAPH_COLORS_DEFAULT = {
    donation: "#F5C518",
    subscription: "#8B5CF6",
  };
  const vodChatGraphColorInputs = document.querySelectorAll(
    "[data-vod-chat-graph-color]",
  );
  const vodChatGraphColorReset = document.querySelector(
    "[data-vod-chat-graph-color-reset]",
  );

  function reflectVodChatGraphColors(colors) {
    vodChatGraphColorInputs.forEach((input) => {
      const key = input.dataset.vodChatGraphColor;
      const v = colors?.[key] || VOD_CHAT_GRAPH_COLORS_DEFAULT[key];
      if (v) {
        input.value = v;
        // Coloris 는 wrap 한 부모의 배경으로 견본을 보여 준다.
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
  }

  async function loadVodChatGraphColors() {
    let colors = { ...VOD_CHAT_GRAPH_COLORS_DEFAULT };
    try {
      const data = await cachedStorageGet(VOD_CHAT_GRAPH_COLORS_KEY);
      const saved = data?.[VOD_CHAT_GRAPH_COLORS_KEY];
      if (saved && typeof saved === "object") colors = { ...colors, ...saved };
    } catch {}
    reflectVodChatGraphColors(colors);
  }

  function saveVodChatGraphColors() {
    const colors = { ...VOD_CHAT_GRAPH_COLORS_DEFAULT };
    vodChatGraphColorInputs.forEach((input) => {
      const key = input.dataset.vodChatGraphColor;
      const v = String(input.value || "").trim();
      if (key && /^#[0-9a-f]{6}$/i.test(v)) colors[key] = v.toUpperCase();
    });
    try {
      cachedStorageSet({ [VOD_CHAT_GRAPH_COLORS_KEY]: colors });
    } catch {}
  }

  vodChatGraphColorInputs.forEach((input) => {
    // Coloris 는 input 이벤트로 색을 흘려보낸다(change 까지 기다리면 반영이 늦다).
    input.addEventListener("input", saveVodChatGraphColors);
    input.addEventListener("change", saveVodChatGraphColors);
  });
  vodChatGraphColorReset?.addEventListener("click", () => {
    reflectVodChatGraphColors(VOD_CHAT_GRAPH_COLORS_DEFAULT);
    try {
      cachedStorageSet({
        [VOD_CHAT_GRAPH_COLORS_KEY]: { ...VOD_CHAT_GRAPH_COLORS_DEFAULT },
      });
    } catch {}
  });
  loadVodChatGraphColors();

  // 팔로잉 LIVE 정렬 기억(기본 ON).
  const FOLLOWING_LIVE_SORT_KEY = "cheeseFollowingLiveSortRemember";
  const followingLiveSortInput = document.querySelector(
    "[data-following-live-sort]",
  );
  async function loadFollowingLiveSort() {
    let on = false; // 미설정=기본 OFF
    try {
      const data = await cachedStorageGet(FOLLOWING_LIVE_SORT_KEY);
      on = data?.[FOLLOWING_LIVE_SORT_KEY] === true;
    } catch {}
    if (followingLiveSortInput) followingLiveSortInput.checked = on;
  }
  followingLiveSortInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [FOLLOWING_LIVE_SORT_KEY]: followingLiveSortInput.checked,
      });
    } catch {}
  });
  loadFollowingLiveSort();

  // 팔로잉 정리 버튼(기본 OFF).
  const FOLLOW_CLEANUP_KEY = "cheeseFollowCleanup";
  const followCleanupInput = document.querySelector("[data-follow-cleanup]");
  async function loadFollowCleanup() {
    let on = false; // 미설정=기본 OFF
    try {
      const data = await cachedStorageGet(FOLLOW_CLEANUP_KEY);
      on = data?.[FOLLOW_CLEANUP_KEY] === true;
    } catch {}
    if (followCleanupInput) followCleanupInput.checked = on;
  }
  followCleanupInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({ [FOLLOW_CLEANUP_KEY]: followCleanupInput.checked });
    } catch {}
  });
  loadFollowCleanup();

  // 채팅창 접힘 상태 유지(기본 OFF).
  const CHAT_FOLD_PERSIST_KEY = "cheeseChatFoldPersist";
  const chatFoldPersistInput = document.querySelector(
    "[data-chat-fold-persist]",
  );
  async function loadChatFoldPersist() {
    let on = false; // 기본 꺼짐
    try {
      const data = await cachedStorageGet(CHAT_FOLD_PERSIST_KEY);
      on = data?.[CHAT_FOLD_PERSIST_KEY] === true;
    } catch {}
    if (chatFoldPersistInput) chatFoldPersistInput.checked = on;
  }
  chatFoldPersistInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [CHAT_FOLD_PERSIST_KEY]: chatFoldPersistInput.checked,
      });
    } catch {}
  });
  loadChatFoldPersist();

  // 독립 채팅 팝업의 Document Picture-in-Picture 항상 위 버튼(기본 OFF).
  const CHAT_POPUP_PIP_KEY = "cheeseChatPopupPip";
  const chatPopupPipInput = document.querySelector("[data-chat-popup-pip]");
  async function loadChatPopupPip() {
    let on = false;
    try {
      const data = await cachedStorageGet(CHAT_POPUP_PIP_KEY);
      on = data?.[CHAT_POPUP_PIP_KEY] === true;
    } catch {}
    if (chatPopupPipInput) chatPopupPipInput.checked = on;
  }
  chatPopupPipInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [CHAT_POPUP_PIP_KEY]: chatPopupPipInput.checked,
      });
    } catch {}
  });
  loadChatPopupPip();

  const CARD_PREVIEW_AUDIO_KEY = "cheeseCardPreviewAudio";
  const cardPreviewAudioInput = document.querySelector(
    "[data-card-preview-audio]",
  );

  async function loadCardPreviewAudio() {
    let on = true;
    try {
      const data = await cachedStorageGet(CARD_PREVIEW_AUDIO_KEY);
      on = data?.[CARD_PREVIEW_AUDIO_KEY] !== false; // 미설정/true=표시
    } catch {}
    if (cardPreviewAudioInput) cardPreviewAudioInput.checked = on;
    reflectCardPreviewAudioChildrenEnabled();
  }

  // 음소거 해제 기본 음량(1~100%, 저장은 0~1 배율).
  const CARD_PREVIEW_DEFAULT_VOLUME_KEY = "cheeseCardPreviewDefaultVolume";
  const cardDefaultVolumeItem = document.querySelector(
    "[data-card-preview-default-volume-item]",
  );
  const cardDefaultVolumeSlider = document.querySelector(
    "[data-card-preview-default-volume-slider]",
  );
  const cardDefaultVolumeInput = document.querySelector(
    "[data-card-preview-default-volume]",
  );
  function clampCardDefaultVolumePct(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return 50;
    return Math.min(100, Math.max(1, Math.round(n)));
  }
  function reflectCardDefaultVolume(pct) {
    const value = clampCardDefaultVolumePct(pct);
    if (cardDefaultVolumeSlider) {
      cardDefaultVolumeSlider.value = String(value);
    }
    if (cardDefaultVolumeInput) {
      cardDefaultVolumeInput.value = String(value);
    }
  }
  async function loadCardDefaultVolume() {
    let pct = 50;
    try {
      const data = await cachedStorageGet(CARD_PREVIEW_DEFAULT_VOLUME_KEY);
      const scale = Number(data?.[CARD_PREVIEW_DEFAULT_VOLUME_KEY]);
      pct = Number.isFinite(scale) ? scale * 100 : 50;
    } catch {}
    reflectCardDefaultVolume(pct);
    reflectCardPreviewAudioChildrenEnabled();
  }
  function saveCardDefaultVolume(pct) {
    const value = clampCardDefaultVolumePct(pct);
    reflectCardDefaultVolume(value);
    try {
      cachedStorageSet({
        [CARD_PREVIEW_DEFAULT_VOLUME_KEY]: value / 100,
      });
    } catch {}
  }
  cardDefaultVolumeSlider?.addEventListener("input", () => {
    saveCardDefaultVolume(cardDefaultVolumeSlider.value);
  });
  cardDefaultVolumeInput?.addEventListener("change", () => {
    saveCardDefaultVolume(cardDefaultVolumeInput.value);
  });
  cardDefaultVolumeInput?.addEventListener("blur", () => {
    saveCardDefaultVolume(cardDefaultVolumeInput.value);
  });

  // 하위 음량 설정. 부모(카드 미리보기 음량)가 꺼져 있으면 모두 비활성화.
  const CARD_PREVIEW_WHEEL_DELAY_KEY = "cheeseCardPreviewWheelDelaySec";
  const CARD_PREVIEW_WHEEL_MODE_KEY = "cheeseCardPreviewWheelMode";
  const cardWheelDelayInput = document.querySelector(
    "[data-card-preview-wheel-delay]",
  );
  const cardWheelModeGroup = document.querySelector(
    "[data-card-preview-wheel-mode]",
  );
  // 저장값을 읽기 전에는 기본 표시를 유지하고 하위 설정의 잠금을 갱신하지 않는다.
  let cardWheelMode = null;
  function normalizeCardWheelMode(v) {
    return v === "rightclick" || v === "off" ? v : "wheel";
  }
  function reflectCardWheelMode() {
    // 아직 못 읽었으면 마크업의 기본 표시(휠)를 그대로 둔다.
    const shown = cardWheelMode ?? "wheel";
    cardWheelModeGroup
      ?.querySelectorAll("[data-card-preview-wheel-mode-value]")
      .forEach((button) => {
        const on = button.dataset.cardPreviewWheelModeValue === shown;
        button.classList.toggle("is-active", on);
        button.setAttribute("aria-checked", String(on));
      });
    reflectCardPreviewAudioChildrenEnabled();
  }
  cardWheelModeGroup
    ?.querySelectorAll("[data-card-preview-wheel-mode-value]")
    .forEach((button) => {
      button.addEventListener("click", () => {
        cardWheelMode = normalizeCardWheelMode(
          button.dataset.cardPreviewWheelModeValue,
        );
        reflectCardWheelMode();
        try {
          cachedStorageSet({ [CARD_PREVIEW_WHEEL_MODE_KEY]: cardWheelMode });
        } catch {}
      });
    });
  function clampCardWheelDelay(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return 1;
    return Math.min(5, Math.max(0, Math.round(n * 2) / 2)); // 0~5, 0.5 단위
  }
  function reflectCardPreviewAudioChildrenEnabled() {
    const parentOn = !!cardPreviewAudioInput?.checked;
    if (cardDefaultVolumeSlider) {
      cardDefaultVolumeSlider.disabled = !parentOn;
    }
    if (cardDefaultVolumeInput) {
      cardDefaultVolumeInput.disabled = !parentOn;
    }
    cardDefaultVolumeItem?.classList.toggle("is-locked", !parentOn);
    cardWheelModeGroup
      ?.querySelectorAll("[data-card-preview-wheel-mode-value]")
      .forEach((button) => {
        button.disabled = !parentOn;
      });
    cardWheelModeGroup
      ?.closest(".settings-item")
      ?.classList.toggle("is-locked", !parentOn);
    // ⚠ 활성 지연은 '휠' 방식에서만 쓰인다. 우클릭+휠은 의도가 분명해 지연을
    //   두지 않고, 사용 안 함이면 휠 자체를 안 가로챈다 → 그때는 잠근다.
    // ⚠ 방식을 아직 못 읽었으면(null) 잠금을 손대지 않는다. 여러 로드가 동시에
    //   끝나는 순서에 따라 기본값으로 계산해 잠금이 풀려 버린다.
    if (cardWheelMode === null) return;
    const delayUsed = parentOn && cardWheelMode === "wheel";
    if (cardWheelDelayInput) cardWheelDelayInput.disabled = !delayUsed;
    cardWheelDelayInput
      ?.closest(".settings-item")
      ?.classList.toggle("is-locked", !delayUsed);
  }
  async function loadCardWheelDelay() {
    let v = 1;
    try {
      const d = await cachedStorageGet([
        CARD_PREVIEW_WHEEL_DELAY_KEY,
        CARD_PREVIEW_WHEEL_MODE_KEY,
      ]);
      v = clampCardWheelDelay(d?.[CARD_PREVIEW_WHEEL_DELAY_KEY] ?? 1);
      cardWheelMode = normalizeCardWheelMode(d?.[CARD_PREVIEW_WHEEL_MODE_KEY]);
    } catch {
      // 못 읽었어도 null 로 두면 잠금 계산이 영영 멈춘다 → 기본값으로 확정한다.
      cardWheelMode = "wheel";
    }
    if (cardWheelDelayInput) cardWheelDelayInput.value = String(v);
    reflectCardWheelMode();
  }
  if (cardWheelDelayInput) {
    const saveDelay = () => {
      const v = clampCardWheelDelay(cardWheelDelayInput.value);
      cardWheelDelayInput.value = String(v);
      try {
        cachedStorageSet({ [CARD_PREVIEW_WHEEL_DELAY_KEY]: v });
      } catch {}
    };
    cardWheelDelayInput.addEventListener("change", saveDelay);
    cardWheelDelayInput.addEventListener("blur", saveDelay);
  }

  // 공통 부모 잠금 갱신이 휠 방식의 잠금을 덮어쓸 수 있어 행 상태도 함께 감시한다.
  if (cardWheelDelayInput) {
    const delayRow = cardWheelDelayInput.closest(".settings-item");
    if (delayRow) {
      let fixing = false;
      new MutationObserver(() => {
        if (fixing || cardWheelMode === null) return;
        const parentOn = !!cardPreviewAudioInput?.checked;
        const delayUsed = parentOn && cardWheelMode === "wheel";
        const locked = delayRow.classList.contains("is-locked");
        if (
          locked === !delayUsed &&
          cardWheelDelayInput.disabled === !delayUsed
        ) {
          return; // 이미 우리 기준과 같다
        }
        fixing = true;
        reflectCardPreviewAudioChildrenEnabled();
        fixing = false;
      }).observe(delayRow, { attributes: true, attributeFilter: ["class"] });
    }
  }
  cardPreviewAudioInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [CARD_PREVIEW_AUDIO_KEY]: cardPreviewAudioInput.checked,
      });
    } catch {}
    reflectCardPreviewAudioChildrenEnabled();
  });
  loadCardPreviewAudio();
  loadCardDefaultVolume();
  loadCardWheelDelay();

  // ── 다시보기 카드 날짜 툴팁(채널 다시보기 목록 카드 호버, 전역 기본 ON) ──────
  const CARD_DATE_TOOLTIP_KEY = "cheeseCardDateTooltip";
  const cardDateTooltipInput = document.querySelector(
    "[data-card-date-tooltip]",
  );

  async function loadCardDateTooltip() {
    let on = true;
    try {
      const data = await cachedStorageGet(CARD_DATE_TOOLTIP_KEY);
      on = data?.[CARD_DATE_TOOLTIP_KEY] !== false; // 미설정/true=사용
    } catch {}
    if (cardDateTooltipInput) cardDateTooltipInput.checked = on;
  }

  cardDateTooltipInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [CARD_DATE_TOOLTIP_KEY]: cardDateTooltipInput.checked,
      });
    } catch {}
  });
  loadCardDateTooltip();

  // ── 다시보기 AI 챕터 숨김(전역, 기본 OFF=표시) ───────────────────────────────
  const VOD_CHAPTER_HIDE_KEY = "cheeseVodChapterHide";
  const vodChapterHideInput = document.querySelector("[data-vod-chapter-hide]");

  async function loadVodChapterHide() {
    let on = false; // 기본 꺼짐(챕터 표시)
    try {
      const data = await cachedStorageGet(VOD_CHAPTER_HIDE_KEY);
      on = data?.[VOD_CHAPTER_HIDE_KEY] === true;
    } catch {}
    if (vodChapterHideInput) vodChapterHideInput.checked = on;
  }

  vodChapterHideInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [VOD_CHAPTER_HIDE_KEY]: vodChapterHideInput.checked,
      });
    } catch {}
  });
  loadVodChapterHide();

  // ── 차단 이용자 댓글 안내 숨김(다시보기·커뮤니티, 전역 기본 OFF) ─────────────
  const HIDE_BLOCKED_COMMENT_KEY = "cheeseHideBlockedComment";
  const hideBlockedCommentInput = document.querySelector(
    "[data-hide-blocked-comment]",
  );

  async function loadHideBlockedComment() {
    let on = false; // 기본 꺼짐(안내 표시)
    try {
      const data = await cachedStorageGet(HIDE_BLOCKED_COMMENT_KEY);
      on = data?.[HIDE_BLOCKED_COMMENT_KEY] === true;
    } catch {}
    if (hideBlockedCommentInput) hideBlockedCommentInput.checked = on;
  }

  hideBlockedCommentInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [HIDE_BLOCKED_COMMENT_KEY]: hideBlockedCommentInput.checked,
      });
    } catch {}
  });
  loadHideBlockedComment();

  // ── 채팅 프로필 팝오버의 치즈 플래터 차단 버튼(전역, 기본 OFF) ───────────────
  const CHAT_PROFILE_BLOCK_BUTTON_KEY = "cheeseChatProfileBlockButton";
  const chatProfileBlockButtonInput = document.querySelector(
    "[data-chat-profile-block-button]",
  );

  async function loadChatProfileBlockButton() {
    let on = false;
    try {
      const data = await cachedStorageGet(CHAT_PROFILE_BLOCK_BUTTON_KEY);
      on = data?.[CHAT_PROFILE_BLOCK_BUTTON_KEY] === true;
    } catch {}
    if (chatProfileBlockButtonInput) {
      chatProfileBlockButtonInput.checked = on;
    }
  }

  chatProfileBlockButtonInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [CHAT_PROFILE_BLOCK_BUTTON_KEY]: chatProfileBlockButtonInput.checked,
      });
    } catch {}
  });
  loadChatProfileBlockButton();

  // 댓글 닉네임 우클릭 → 차단 버튼. 이미 있던 동작이라 기본 ON 이다.
  const COMMENT_NICK_MENU_KEY = "cheeseCommentNickMenu";
  const commentNickMenuInput = document.querySelector(
    "[data-comment-nick-menu]",
  );

  async function loadCommentNickMenu() {
    let on = true; // 미설정 = 켜짐(content.js 와 맞춘다)
    try {
      const data = await cachedStorageGet(COMMENT_NICK_MENU_KEY);
      on = data?.[COMMENT_NICK_MENU_KEY] !== false;
    } catch {}
    if (commentNickMenuInput) commentNickMenuInput.checked = on;
  }

  commentNickMenuInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [COMMENT_NICK_MENU_KEY]: commentNickMenuInput.checked,
      });
    } catch {}
  });
  loadCommentNickMenu();

  // ── 전체 방송·팔로잉 라이브 제외 필터 ────────────────────────────────────
  const LIVE_TAG_FILTERS_KEY = "cheeseLiveTagFilters";
  // 꺼 둔 제외 항목(정규화한 키). content.js 와 같은 키.
  const LIVE_TAG_FILTERS_DISABLED_KEY = "cheeseLiveTagFiltersDisabled";
  // 위 키 = 전체 방송에서 끈 항목, 이 키 = 팔로잉에서 끈 항목(content.js 와 같다. 없으면 위 키를 옮긴다).
  const LIVE_TAG_FILTERS_FOLLOWING_DISABLED_KEY = "cheeseLiveTagFiltersFollowingDisabled";
  const LIVE_TAG_SCOPE_LABELS = { lives: "전체 방송", following: "팔로잉" };
  const LIVE_TAG_FILTER_BUTTON_KEY = "cheeseLiveTagFilterButton";
  const LIVE_VIEWER_COUNT_POSITION_KEY = "cheeseLiveViewerCountPosition";
  const LIVE_VIEWER_COUNT_INLINE_KEY = "cheeseLiveViewerCountInline";
  const LIVE_VIEWER_COUNT_HIDDEN_KEY = "cheeseLiveViewerCountHidden";
  const liveTagFilterButtonInput = document.querySelector(
    "[data-live-tag-filter-button]",
  );
  const liveViewerCountPositionButtons = Array.from(
    document.querySelectorAll("[data-live-viewer-count-position-value]"),
  );
  const liveTagForm = document.querySelector("[data-live-tag-form]");
  const liveTagInput = document.querySelector("[data-live-tag-input]");
  // 카테고리는 치지직 표시 이름과 정확히 같아야 숨겨진다. 입력 중에 이름을 골라 넣게 한다.
  globalThis.CheeseCategoryAutocomplete?.attach(liveTagInput, { mode: "filter" });
  const liveTagList = document.querySelector("[data-live-tag-list]");
  const liveTagEmpty = document.querySelector("[data-live-tag-empty]");
  const liveTagBulk = document.querySelector("[data-live-tag-bulk]");
  const liveTagSelectAll = document.querySelector("[data-live-tag-select-all]");
  const liveTagSelectedCount = document.querySelector(
    "[data-live-tag-selected-count]",
  );
  const liveTagRemoveSelected = document.querySelector(
    "[data-live-tag-remove-selected]",
  );
  const liveTagRemoveAll = document.querySelector("[data-live-tag-remove-all]");
  const liveTagColumns = document.querySelector("[data-live-tag-columns]");
  let settingsLiveTagFilters = [];
  let settingsLiveTagDisabled = new Set(); // 전체 방송에서 끈 항목
  let settingsLiveTagFollowingDisabled = new Set(); // 팔로잉에서 끈 항목
  const settingsLiveTagDisabledFor = (scope) =>
    scope === "following" ? settingsLiveTagFollowingDisabled : settingsLiveTagDisabled;
  const settingsLiveTagSelected = new Set();

  const LIVE_VIEWER_COUNT_POSITIONS = new Set([
    "native",
    "top-left",
    "top-right",
    "bottom-left",
    "bottom-right",
    "hidden",
  ]);

  function normalizeLiveViewerCountPosition(value) {
    return LIVE_VIEWER_COUNT_POSITIONS.has(value) ? value : "native";
  }

  function legacyLiveViewerCountPosition(data) {
    if (data?.[LIVE_VIEWER_COUNT_HIDDEN_KEY] === true) return "hidden";
    if (data?.[LIVE_VIEWER_COUNT_INLINE_KEY] === true) return "top-left";
    return "native";
  }

  function reflectLiveViewerCountPosition(value) {
    const position = normalizeLiveViewerCountPosition(value);
    liveViewerCountPositionButtons.forEach((button) => {
      const active = button.dataset.liveViewerCountPositionValue === position;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-checked", String(active));
    });
  }

  function normalizeLiveTagFilter(value) {
    return String(value || "")
      .normalize("NFKC")
      .replace(/[\u200b-\u200d\u2060\ufeff]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^#+\s*/, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLocaleLowerCase("ko-KR");
  }

  function sanitizeLiveTagFilters(value) {
    const result = [];
    const seen = new Set();
    for (const raw of Array.isArray(value) ? value : []) {
      const display = String(raw || "")
        .normalize("NFKC")
        .replace(/[\u200b-\u200d\u2060\ufeff]/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/^#+\s*/, "")
        .replace(/\s+/g, " ")
        .trim();
      const key = normalizeLiveTagFilter(display);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      result.push(display);
    }
    return result;
  }

  function parseLiveTagFilterInput(value) {
    return sanitizeLiveTagFilters(String(value || "").split(/[,\n]+/));
  }

  // 꺼 둔 키 중 목록에 남아 있는 것만 둔다.
  function sanitizeLiveTagFiltersDisabled(value, filters = settingsLiveTagFilters) {
    const present = new Set(filters.map(normalizeLiveTagFilter));
    return new Set(
      (Array.isArray(value) ? value : [])
        .map(normalizeLiveTagFilter)
        .filter((key) => key && present.has(key)),
    );
  }

  function renderSettingsLiveTagFilters() {
    if (!liveTagList) return;
    const existing = new Set(
      settingsLiveTagFilters.map(normalizeLiveTagFilter),
    );
    for (const key of [...settingsLiveTagSelected]) {
      if (!existing.has(key)) settingsLiveTagSelected.delete(key);
    }

    liveTagList.innerHTML = settingsLiveTagFilters
      .map((tag, index) => {
        const key = normalizeLiveTagFilter(tag);
        const onLives = !settingsLiveTagDisabled.has(key);
        const onFollowing = !settingsLiveTagFollowingDisabled.has(key);
        const toggle = (scope, on) => `
            <label class="settings-live-tag-toggle" title="${LIVE_TAG_SCOPE_LABELS[scope]} ${on ? "적용 중 · 눌러서 끄기" : "꺼 둠 · 눌러서 켜기"}">
              <input type="checkbox" role="switch" data-live-tag-toggle="${index}" data-live-tag-scope="${scope}" ${
                on ? "checked" : ""
              } aria-label="${escapeHtml(tag)} ${LIVE_TAG_SCOPE_LABELS[scope]}에서 제외">
              <i aria-hidden="true"></i>
            </label>`;
        return `
          <li class="settings-live-tag-row${onLives || onFollowing ? "" : " is-off"}">
            <label>
              <input type="checkbox" data-live-tag-select="${index}" ${
                settingsLiveTagSelected.has(key) ? "checked" : ""
              }>
              <span>${escapeHtml(tag)}</span>
            </label>${toggle("lives", onLives)}${toggle("following", onFollowing)}
            <button type="button" data-live-tag-remove="${index}" aria-label="${escapeHtml(
              tag,
            )} 제외 항목 삭제" title="삭제">
              <svg class="lucide lucide-trash-2" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M3 6h18"/>
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/>
                <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
                <path d="M10 11v6"/>
                <path d="M14 11v6"/>
              </svg>
            </button>
          </li>`;
      })
      .join("");

    const count = settingsLiveTagSelected.size;
    const hasItems = settingsLiveTagFilters.length > 0;
    if (liveTagEmpty) liveTagEmpty.hidden = hasItems;
    if (liveTagBulk) liveTagBulk.hidden = !hasItems;
    // 열 머리: 그 곳의 항목을 모두 켜고 끈다(모두 켜져 있으면 켜짐으로 보인다).
    if (liveTagColumns) {
      liveTagColumns.hidden = !hasItems;
      // 목록의 스크롤 막대 폭만큼 비워 스위치 열과 맞춘다.
      liveTagColumns.style.paddingRight = `${Math.max(0, liveTagList.offsetWidth - liveTagList.clientWidth)}px`;
      liveTagColumns.querySelectorAll("[data-live-tag-scope-all]").forEach((input) => {
        const scope = input.dataset.liveTagScopeAll;
        const disabled = settingsLiveTagDisabledFor(scope);
        const onCount = settingsLiveTagFilters.filter((tag) => !disabled.has(normalizeLiveTagFilter(tag))).length;
        const all = hasItems && onCount === settingsLiveTagFilters.length;
        input.checked = all;
        input.setAttribute("aria-checked", onCount > 0 && !all ? "mixed" : String(all));
        const label = `${LIVE_TAG_SCOPE_LABELS[scope]} 모두 ${all ? "끄기" : "켜기"}`;
        input.setAttribute("aria-label", label);
        input.closest("label")?.setAttribute("title", label);
      });
    }
    if (liveTagSelectedCount) {
      liveTagSelectedCount.textContent = count ? `${count}개 선택됨` : "";
    }
    if (liveTagRemoveSelected) liveTagRemoveSelected.disabled = count === 0;
    if (liveTagRemoveAll) liveTagRemoveAll.disabled = !hasItems;
    if (liveTagSelectAll) {
      liveTagSelectAll.checked =
        hasItems && count === settingsLiveTagFilters.length;
      liveTagSelectAll.indeterminate =
        count > 0 && count < settingsLiveTagFilters.length;
    }
  }

  function saveSettingsLiveTagFilters(next) {
    settingsLiveTagFilters = sanitizeLiveTagFilters(next);
    settingsLiveTagDisabled = sanitizeLiveTagFiltersDisabled([...settingsLiveTagDisabled]);
    settingsLiveTagFollowingDisabled = sanitizeLiveTagFiltersDisabled([...settingsLiveTagFollowingDisabled]);
    renderSettingsLiveTagFilters();
    cachedStorageSet({
      [LIVE_TAG_FILTERS_KEY]: settingsLiveTagFilters,
      [LIVE_TAG_FILTERS_DISABLED_KEY]: [...settingsLiveTagDisabled],
      [LIVE_TAG_FILTERS_FOLLOWING_DISABLED_KEY]: [...settingsLiveTagFollowingDisabled],
    });
  }

  liveTagFilterButtonInput?.addEventListener("change", () => {
    cachedStorageSet({
      [LIVE_TAG_FILTER_BUTTON_KEY]: liveTagFilterButtonInput.checked,
    });
  });
  liveViewerCountPositionButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const position = normalizeLiveViewerCountPosition(
        button.dataset.liveViewerCountPositionValue,
      );
      reflectLiveViewerCountPosition(position);
      cachedStorageSet({ [LIVE_VIEWER_COUNT_POSITION_KEY]: position });
    });
  });

  liveTagForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    const added = parseLiveTagFilterInput(liveTagInput?.value);
    if (!added.length) {
      liveTagInput?.focus();
      return;
    }
    // 꺼 둔 항목을 다시 추가하면 두 곳 모두 켠다.
    added.forEach((tag) => {
      settingsLiveTagDisabled.delete(normalizeLiveTagFilter(tag));
      settingsLiveTagFollowingDisabled.delete(normalizeLiveTagFilter(tag));
    });
    saveSettingsLiveTagFilters([...settingsLiveTagFilters, ...added]);
    if (liveTagInput) liveTagInput.value = "";
    liveTagInput?.focus();
  });

  liveTagList?.addEventListener("change", (event) => {
    // 항목을 지우지 않고 켜고 끈다.
    const toggle = event.target.closest?.("[data-live-tag-toggle]");
    if (toggle) {
      const key = normalizeLiveTagFilter(
        settingsLiveTagFilters[Number(toggle.dataset.liveTagToggle)],
      );
      if (!key) return;
      const disabled = settingsLiveTagDisabledFor(toggle.dataset.liveTagScope);
      if (toggle.checked) disabled.delete(key);
      else disabled.add(key);
      saveSettingsLiveTagFilters(settingsLiveTagFilters);
      return;
    }
    const checkbox = event.target.closest?.("[data-live-tag-select]");
    if (!checkbox) return;
    const tag = settingsLiveTagFilters[Number(checkbox.dataset.liveTagSelect)];
    const key = normalizeLiveTagFilter(tag);
    if (!key) return;
    if (checkbox.checked) settingsLiveTagSelected.add(key);
    else settingsLiveTagSelected.delete(key);
    renderSettingsLiveTagFilters();
  });

  liveTagList?.addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-live-tag-remove]");
    if (!button) return;
    const index = Number(button.dataset.liveTagRemove);
    if (!Number.isInteger(index) || !settingsLiveTagFilters[index]) return;
    const removed = settingsLiveTagFilters[index];
    settingsLiveTagSelected.delete(normalizeLiveTagFilter(removed));
    saveSettingsLiveTagFilters(
      settingsLiveTagFilters.filter((_, itemIndex) => itemIndex !== index),
    );
  });

  // 열 머리 스위치: 그 곳의 항목을 모두 켜거나 모두 끈다.
  liveTagColumns?.addEventListener("change", (event) => {
    const input = event.target.closest?.("[data-live-tag-scope-all]");
    if (!input) return;
    const disabled = settingsLiveTagDisabledFor(input.dataset.liveTagScopeAll);
    disabled.clear();
    if (!input.checked) settingsLiveTagFilters.forEach((tag) => disabled.add(normalizeLiveTagFilter(tag)));
    saveSettingsLiveTagFilters(settingsLiveTagFilters);
  });

  liveTagSelectAll?.addEventListener("change", () => {
    settingsLiveTagSelected.clear();
    if (liveTagSelectAll.checked) {
      settingsLiveTagFilters.forEach((tag) =>
        settingsLiveTagSelected.add(normalizeLiveTagFilter(tag)),
      );
    }
    renderSettingsLiveTagFilters();
  });

  liveTagRemoveSelected?.addEventListener("click", () => {
    if (!settingsLiveTagSelected.size) return;
    saveSettingsLiveTagFilters(
      settingsLiveTagFilters.filter(
        (tag) => !settingsLiveTagSelected.has(normalizeLiveTagFilter(tag)),
      ),
    );
    settingsLiveTagSelected.clear();
    renderSettingsLiveTagFilters();
  });

  liveTagRemoveAll?.addEventListener("click", () => {
    if (!settingsLiveTagFilters.length) return;
    openCbmConfirm({
      title: "제외 필터 전체 삭제",
      body: `추가한 제외 항목 ${settingsLiveTagFilters.length}개를 모두 삭제할까요?`,
      confirmLabel: "전체 삭제",
      onConfirm: () => {
        settingsLiveTagSelected.clear();
        saveSettingsLiveTagFilters([]);
      },
    });
  });

  async function loadSettingsLiveTagFilters() {
    try {
      const data = await cachedStorageGet([
        LIVE_TAG_FILTERS_KEY,
        LIVE_TAG_FILTERS_DISABLED_KEY,
        LIVE_TAG_FILTER_BUTTON_KEY,
        LIVE_VIEWER_COUNT_POSITION_KEY,
        LIVE_VIEWER_COUNT_INLINE_KEY,
        LIVE_VIEWER_COUNT_HIDDEN_KEY,
        LIVE_TAG_FILTERS_FOLLOWING_DISABLED_KEY,
      ]);
      settingsLiveTagFilters = sanitizeLiveTagFilters(
        data?.[LIVE_TAG_FILTERS_KEY],
      );
      settingsLiveTagDisabled = sanitizeLiveTagFiltersDisabled(
        data?.[LIVE_TAG_FILTERS_DISABLED_KEY],
      );
      // 팔로잉 키가 없으면 예전처럼 '꺼 둔 항목은 두 곳 모두 꺼짐'으로 옮겨 둔다.
      const hasFollowing = Array.isArray(data?.[LIVE_TAG_FILTERS_FOLLOWING_DISABLED_KEY]);
      settingsLiveTagFollowingDisabled = sanitizeLiveTagFiltersDisabled(
        hasFollowing ? data[LIVE_TAG_FILTERS_FOLLOWING_DISABLED_KEY] : [...settingsLiveTagDisabled],
      );
      if (!hasFollowing && settingsLiveTagFollowingDisabled.size) {
        cachedStorageSet({ [LIVE_TAG_FILTERS_FOLLOWING_DISABLED_KEY]: [...settingsLiveTagFollowingDisabled] });
      }
      if (liveTagFilterButtonInput) {
        liveTagFilterButtonInput.checked =
          data?.[LIVE_TAG_FILTER_BUTTON_KEY] === true;
      }
      const hasStoredPosition = LIVE_VIEWER_COUNT_POSITIONS.has(
        data?.[LIVE_VIEWER_COUNT_POSITION_KEY],
      );
      const position = hasStoredPosition
        ? data[LIVE_VIEWER_COUNT_POSITION_KEY]
        : legacyLiveViewerCountPosition(data);
      reflectLiveViewerCountPosition(position);
      if (!hasStoredPosition) {
        cachedStorageSet({ [LIVE_VIEWER_COUNT_POSITION_KEY]: position });
      }
    } catch {
      settingsLiveTagFilters = [];
      settingsLiveTagDisabled = new Set();
      settingsLiveTagFollowingDisabled = new Set();
      if (liveTagFilterButtonInput) liveTagFilterButtonInput.checked = false;
      reflectLiveViewerCountPosition("native");
    }
    renderSettingsLiveTagFilters();
  }

  if (chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes[LIVE_TAG_FILTERS_KEY] || changes[LIVE_TAG_FILTERS_DISABLED_KEY] ||
          changes[LIVE_TAG_FILTERS_FOLLOWING_DISABLED_KEY]) {
        if (changes[LIVE_TAG_FILTERS_KEY]) {
          settingsLiveTagFilters = sanitizeLiveTagFilters(
            changes[LIVE_TAG_FILTERS_KEY].newValue,
          );
        }
        settingsLiveTagDisabled = sanitizeLiveTagFiltersDisabled(
          changes[LIVE_TAG_FILTERS_DISABLED_KEY]
            ? changes[LIVE_TAG_FILTERS_DISABLED_KEY].newValue
            : [...settingsLiveTagDisabled],
        );
        settingsLiveTagFollowingDisabled = sanitizeLiveTagFiltersDisabled(
          changes[LIVE_TAG_FILTERS_FOLLOWING_DISABLED_KEY]
            ? changes[LIVE_TAG_FILTERS_FOLLOWING_DISABLED_KEY].newValue
            : [...settingsLiveTagFollowingDisabled],
        );
        renderSettingsLiveTagFilters();
      }
      if (changes[LIVE_TAG_FILTER_BUTTON_KEY] && liveTagFilterButtonInput) {
        liveTagFilterButtonInput.checked =
          changes[LIVE_TAG_FILTER_BUTTON_KEY].newValue === true;
      }
      if (changes[LIVE_VIEWER_COUNT_POSITION_KEY]) {
        reflectLiveViewerCountPosition(
          changes[LIVE_VIEWER_COUNT_POSITION_KEY].newValue,
        );
      }
    });
  }
  void loadSettingsLiveTagFilters();

  // ── 사용자 차단 관리 탭(댓글 차단 목록: 닉네임/사유/일시, 검색, 선택/일괄 해제) ──
  const COMMENT_BLOCK_KEY = "cheeseCommentBlocks";
  const cbmSearchInput = document.querySelector("[data-cbm-search]");
  const cbmViewportEl = document.querySelector("[data-cbm-viewport]");
  const cbmSizerEl = document.querySelector("[data-cbm-sizer]");
  const cbmListEl = document.querySelector("[data-cbm-list]");
  const cbmEmptyEl = document.querySelector("[data-cbm-empty]");
  const cbmBulkBar = document.querySelector("[data-cbm-bulk]");
  const cbmSelectAll = document.querySelector("[data-cbm-selectall]");
  const cbmSelCount = document.querySelector("[data-cbm-selcount]");
  const cbmRemoveSelBtn = document.querySelector("[data-cbm-remove-selected]");
  const cbmRemoveAllBtn = document.querySelector("[data-cbm-remove-all]");
  let cbmBlocks = [];
  const cbmSelected = new Set(); // 선택된 userIdHash

  // ── 설정 팝업 토스트(차단/해제 결과 안내) ─────────────────────────────────
  const settingsToastEl = document.querySelector("[data-settings-toast]");
  let settingsToastTimer = 0;
  function settingsToast(text, kind) {
    if (!settingsToastEl || !text) return;
    if (settingsToastTimer) {
      clearTimeout(settingsToastTimer);
      settingsToastTimer = 0;
    }
    settingsToastEl.textContent = text;
    settingsToastEl.dataset.kind = kind || "";
    settingsToastEl.hidden = false;
    // reflow 후 클래스 부여로 트랜지션 발동.
    void settingsToastEl.offsetHeight;
    settingsToastEl.classList.add("is-show");
    settingsToastTimer = setTimeout(() => {
      settingsToastEl.classList.remove("is-show");
      settingsToastTimer = setTimeout(() => {
        settingsToastEl.hidden = true;
        settingsToastTimer = 0;
      }, 200);
    }, 2400);
  }

  // ── 설정 JSON 내보내기·불러오기 ──────────────────────────────────────────
  const SETTINGS_TRANSFER_FORMAT = "chzzk-platter-settings";
  const SETTINGS_TRANSFER_SCHEMA_VERSION = 1;
  const MULTIVIEW_CHAT_SIZE_KEY = "cheeseMultiviewChatSize";
  // 계정별 클립 보관함을 최대치로 사용하면 백업이 수십 MB가 될 수 있다. 직접 만든
  // 전체 백업도 다시 읽을 수 있게 하되, 손상되거나 지나치게 큰 파일로 설정창이
  // 멈추는 것은 막기 위해 넉넉한 상한만 둔다.
  const SETTINGS_IMPORT_MAX_BYTES = 256 * 1024 * 1024;
  const SETTINGS_TRANSFER_KEYS = new Set(SETTINGS_STORAGE_KEYS);
  const SETTINGS_FULL_DATA_KEYS = new Set([
    "cheesePlaylists",
    "cheeseVodAbSegments", // 다시보기 저장 구간(관리 화면의 '이 구간부터 열기' 표식 cheeseVodAbPendingPlay 는 상태라 넣지 않는다)
    "cheeseClipVault", // 계정별 저장 이전의 레거시 보관함
    "cheeseTimelineMemoV1",
    "cheeseTimelineMemoTrash", // 지운 메모(30일)
    "cheeseChannelMemo", // 채널 메모·팔로우 기록
    "cheeseLogPowerLog",
    "cheeseLogPowerReadAt",
    "cheeseLogPowerStatsExplorerKnownIds",
    "cheeseLogPowerStatsExplorerUnreadIds",
    "chatRecapEmojis",
    "chatRecapLockedEmojis",
    "chatRecapImportedVideos",
    "chatRecapVerifiedVideosV2",
    "chatRecapVodEventLinksV3",
    "chatRecapHistoryRevisionV1",
    "chatRecapNewVideosV1",
    "cheeseChatRecapPodiumAchievements",
    "cheeseWatchTimeDays",
    "cheeseWatchTimeChannels",
    "cheeseChatArchiveStars", // 내 채팅 보관함 별표(사용자가 모은 것)
    // 방송 중 방제·카테고리 변경 기록(수신함 방송 변경 탭). 비교 기준(cheeseLiveChangeState)과
    // 마지막 확인(cheeseLiveChangeCheck)은 보는 동안의 상태라 넣지 않는다.
    "cheeseLiveChangeLog",
    // 채팅 투표·추첨 '지난 설정'(최근 5개, 만들기 첫 질문에서 불러옴). 만들던 입력(chrome.storage.session)은 넣지 않는다.
    "cheeseChatPollRecent",
    "cheeseChatRaffleRecent",
    // 직접 읽기 저장한 문장(스트리머가 적은 글, 300자·50개까지)
    "cheeseChatSpeakPhrases",
    // 항목 룰렛 지금 항목과 저장한 목록(20개까지)
    "cheeseChatWheel",
    "cheeseChatWheelLists",
    // 직접 적은 사다리 입력·저장한 목록. 진행 중 사다리·공개 기록은 넣지 않는다.
    "cheeseChatLadder",
    "cheeseChatLadderLists",
  ]);
  const CHAT_RECAP_FULL_DATA_KEY_PATTERN =
    /^(?:chatRecap:[0-9a-f]{32}:[0-9a-f]{32}:\d{4}-\d{2}(?::part:\d+)?|chatRecapCatalog:[0-9a-f]{32}|chatRecapVodChatStatsV1:[0-9a-f]{32}:[0-9a-f]{32}|cheeseVodTitleChangesV1:\d+|cheeseWatchTime:\d{4}-\d{2}-\d{2})$/i;
  const isSettingsFullDataKey = (key) =>
    SETTINGS_FULL_DATA_KEYS.has(key) ||
    CHAT_RECAP_FULL_DATA_KEY_PATTERN.test(key);
  const SETTINGS_MEDIA_KEY_PATTERN =
    /^(?:audioMixer|videoFilter):[0-9a-f]{32}$/i;

  function normalizeTransferMultiviewChatSize(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return null;
    }
    const size = {};
    for (const key of ["w", "h", "topH"]) {
      const number = Number(value[key]);
      if (Number.isFinite(number) && number >= (key === "topH" ? 100 : 260)) {
        size[key] = Math.min(4000, Math.round(number));
      }
    }
    return Object.keys(size).length ? size : null;
  }

  function readTransferMultiviewChatSize() {
    try {
      return normalizeTransferMultiviewChatSize(
        JSON.parse(localStorage.getItem(MULTIVIEW_CHAT_SIZE_KEY) || "null"),
      );
    } catch {
      return null;
    }
  }
  // NEW 읽음 상태는 설치별 UI 메타데이터이므로 설정 JSON으로 다른 브라우저에 옮기지 않는다.
  [
    "cheeseSettingsKnownFeatures",
    "cheeseSettingsNewFeatureBaselinePending",
    "cheeseSettingsNewFeatureUpdatePending",
    // 아래 두 값은 설치 환경에서 최근 로그인 계정과 계정별 보관함 키를 찾기 위한
    // 메타데이터다. 보관함 본문은 clipVaultAccounts로 따로 전송한다.
    CLIP_VAULT_ACCOUNT_IDS_KEY,
    CLIP_VAULT_ACTIVE_ACCOUNT_KEY,
    VIDEO_VAULT_ACCOUNT_IDS_KEY,
    VIDEO_VAULT_ACTIVE_ACCOUNT_KEY,
    // 메모 내용은 기능 설정이 아니라 사용자가 작성한 기록이므로 전체 백업으로만 옮긴다.
    "cheeseTimelineMemoV1",
  ].forEach((key) => SETTINGS_TRANSFER_KEYS.delete(key));
  const settingsExportButton = document.querySelector("[data-settings-export]");
  const settingsFullExportButton = document.querySelector(
    "[data-settings-export-full]",
  );
  const settingsImportOpenButton = document.querySelector(
    "[data-settings-import-open]",
  );
  const settingsImportFile = document.querySelector(
    "[data-settings-import-file]",
  );

  function downloadSettingsJson(payload, fullBackup = false) {
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    const date = new Date().toISOString().slice(0, 10);
    anchor.href = url;
    anchor.download = `chzzk-platter-${fullBackup ? "backup" : "settings"}-${date}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function cloneSafeTransferValue(value, depth = 0) {
    if (depth > 24) return undefined;
    if (
      value === null ||
      typeof value === "boolean" ||
      typeof value === "string"
    ) {
      return typeof value === "string" && value.length > 8 * 1024 * 1024
        ? undefined
        : value;
    }
    if (typeof value === "number") {
      return Number.isFinite(value) ? value : undefined;
    }
    if (Array.isArray(value)) {
      if (value.length > 250000) return undefined;
      const output = [];
      for (const item of value) {
        const cloned = cloneSafeTransferValue(item, depth + 1);
        if (cloned === undefined) return undefined;
        output.push(cloned);
      }
      return output;
    }
    if (!value || typeof value !== "object") return undefined;
    const entries = Object.entries(value);
    if (entries.length > 250000) return undefined;
    const output = {};
    for (const [key, item] of entries) {
      if (key === "__proto__" || key === "prototype" || key === "constructor") {
        continue;
      }
      const cloned = cloneSafeTransferValue(item, depth + 1);
      if (cloned === undefined) return undefined;
      output[key] = cloned;
    }
    return output;
  }

  function transferValueKind(value) {
    if (Array.isArray(value)) return "array";
    if (value === null) return "null";
    return typeof value;
  }

  function normalizeTransferMultiviewTrackSizes(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
    const entries = Object.entries(value);
    if (entries.length > 100) return undefined;
    const sizes = {};
    for (const [id, entry] of entries) {
      if (!/^[a-z0-9-]{1,80}$/.test(id) || id === "constructor" || id === "prototype" ||
          !entry || typeof entry !== "object" || Array.isArray(entry)) continue;
      const clean = {};
      for (const axis of ["columns", "rows"]) {
        const tracks = entry[axis];
        if (Array.isArray(tracks) && tracks.length >= 2 && tracks.length <= 12 &&
            tracks.every((size) => typeof size === "number" && Number.isFinite(size) && size > 0 && size <= 10000)) {
          clean[axis] = tracks;
        }
      }
      if (Object.keys(clean).length) sizes[id] = clean;
    }
    return entries.length && !Object.keys(sizes).length ? undefined : sizes;
  }

  // 읽어 주기 욕설 '삐' 낱말 목록(chatPollPage.js ttsBeepList 와 같게).
  function chatTtsBeepList(value) {
    const raw = Array.isArray(value) ? value : typeof value === "string" ? value.split(/[,\n]/) : [];
    const out = [];
    for (const item of raw) {
      const word = String(item ?? "").replace(/\s+/g, " ").trim().slice(0, 20);
      if (word && !out.includes(word)) out.push(word);
      if (out.length >= 100) break;
    }
    return out;
  }

  // 방송 시작하면 탭 자동 열기 채널 목록: 32자리 채널 id·이름(60자)·https 사진, 겹치지 않게 20개까지. 배열이 아니면 undefined.
  function normalizeLiveAutoOpenChannels(value) {
    if (!Array.isArray(value)) return undefined;
    const out = [];
    for (const item of value) {
      const id = String(item?.id || "");
      if (!/^[a-f0-9]{32}$/i.test(id) || out.some((x) => x.id === id)) continue;
      const image = String(item?.image || "");
      out.push({ id, name: String(item?.name || "").slice(0, 60), image: /^https:\/\//.test(image) ? image : "" });
      if (out.length >= 20) break;
    }
    return out;
  }

  function normalizeImportedSettingValue(key, value) {
    if (key === "cheeseLiveAutoOpenChannels") return normalizeLiveAutoOpenChannels(value);
    if (key === "cheeseLiveAutoOpen") return typeof value === "boolean" ? value : undefined;
    if (key === "cheeseLiveAutoOpenMode") return value === "focus" || value === "background" ? value : undefined;
    if (key === "cheeseChatLadderObsResultsWidth") {
      return typeof value === "number" && Number.isFinite(value) && Number.isInteger(value) && value >= 15 && value <= 45 ? value : undefined;
    }
    if (key === "cheeseChatPollObsLayout") {
      return value === "bars" || value === "strip" || value === "pie" ? value : undefined;
    }
    if (key === "cheeseChatPollObsBg" || key === "cheeseChatRaffleObsBg" || key === "cheeseChatTalkObsBg" || key === "cheeseChatWheelObsBg" || key === "cheeseChatLadderObsBg") {
      return value === "auto" || value === "dark" || value === "chroma" || value === "light" ? value : undefined;
    }
    if (key === "cheeseChatRaffleObsCardChats") {
      return typeof value === "boolean" ? value : undefined;
    }
    if (key === "cheeseChatPollObsScale" || key === "cheeseChatRaffleObsScale" || key === "cheeseChatTalkObsScale" || key === "cheeseChatWheelObsScale" || key === "cheeseChatLadderObsScale") {
      const n = Number(value);
      return Number.isFinite(n) && n >= 50 && n <= 200 && n % 10 === 0 ? n : undefined;
    }
    if (key === "cheeseChatPollObsSize" || key === "cheeseChatRaffleObsSize" || key === "cheeseChatTalkObsSize" || key === "cheeseChatWheelObsSize" || key === "cheeseChatLadderObsSize") {
      return value === "small" || value === "normal" || value === "large" || value === "custom" ? value : undefined;
    }
    if (key === "cheeseChatPollObsCustomSize" || key === "cheeseChatRaffleObsCustomSize" || key === "cheeseChatTalkObsCustomSize" || key === "cheeseChatWheelObsCustomSize" || key === "cheeseChatLadderObsCustomSize") {
      const width = Math.round(Number(value?.width));
      const height = Math.round(Number(value?.height));
      return width >= 240 && width <= 3840 && height >= 160 && height <= 2160 ? { width, height } : undefined;
    }
    if (key === "cheeseChatRaffleReveal") {
      return value === "slot" || value === "instant" ? value : undefined;
    }
    if (key === "cheeseChatPollCloseMode") {
      return value === "ask" || value === "close" ? value : undefined;
    }
    if (key === "cheeseChatTalkObsCloseMode") {
      return value === "ask" || value === "end" ? value : undefined;
    }
    if (key === "cheeseChatPollObsListMode") {
      return value === "shrink" || value === "scroll" ? value : undefined;
    }
    // 채팅 추첨 리모컨 참여자 목록 높이(px). chatPollPage.js ENTRANTS_HEIGHT 와 같게.
    // 읽어 주기(TTS): chatPollPage.js readTts 와 같게.
    if (key === "cheeseChatTts") {
      if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
      const sources = value.sources && typeof value.sources === "object" ? value.sources : {};
      const rate = Math.round(Number(value.rate) * 10) / 10;
      const volume = Math.round(Number(value.volume) * 100) / 100;
      const off = value.on === false;
      return {
        sources: { talk: !off && sources.talk === true, raffle: !off && sources.raffle === true, poll: !off && sources.poll === true },
        voice: typeof value.voice === "string" ? value.voice.slice(0, 200) : "",
        multi: value.multi !== false,
        rate: Number.isFinite(rate) ? Math.min(2, Math.max(0.5, rate)) : 1,
        volume: Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : 1,
        // 욕설 '삐'(chatPollPage.js ttsBeepList 와 같게: 1~20자, 겹침 없이 100개까지)
        beep: value.beep !== false,
        beepAdd: chatTtsBeepList(value.beepAdd),
        beepOff: chatTtsBeepList(value.beepOff),
      };
    }
    if (key === "cheeseChatSpeak") {
      if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
      return { order: value.order === "queue" ? "queue" : "now", voice: typeof value.voice === "string" ? value.voice.slice(0, 200) : "" };
    }
    if (key === "cheeseChatRaffleObsList") {
      return value === "all" || value === "winners" || value === "entrants" || value === "split" ? value : undefined;
    }
    if (key === "cheeseChatTalkObsLayout" || key === "cheeseChatTalkRemoteView") {
      return value === "room" || value === "cards" ? value : undefined;
    }
    if (key === "cheeseChatRaffleEntrantsHeight" || key === "cheeseChatTalkRecentHeight" || key === "cheeseChatTalkRoomHeight") {
      const height = Number(value);
      return Number.isFinite(height) ? Math.round(Math.min(1600, Math.max(80, height))) : undefined;
    }
    if (key === "cheeseChatPollObsRunner") {
      return value === "cat" || value === "dog" || value === "off" ? value : undefined;
    }
    if (key === "cheeseChatPollObsVoters") {
      // off | recent | all. 예전 저장값 true(켬)는 recent.
      if (value === true) return "recent";
      if (value === false) return "off";
      return value === "off" || value === "recent" || value === "all" ? value : undefined;
    }
    if (key === "cheeseChatPollShowTransparentNames" || key === "cheeseChatPollObsHide" || key === "cheeseChatPollObsControls" ||
        key === "cheeseChatPollHideControl" ||
        key === "cheeseChatPollObsShowTransparent" || key === "cheeseChatRaffleObsShowTransparent" ||
        key === "cheeseChatTalkObsPeopleFold" || key === "cheeseChatTalkRemotePeopleFold" || key === "cheeseChatTalkObsOnPick") {
      return typeof value === "boolean" ? value : undefined;
    }
    if (key === "cheeseFollowingGroupFilterSelected") {
      return typeof value === "string" &&
        (value === "" || value === "fav" || /^custom:[a-zA-Z0-9_-]{1,80}$/.test(value))
        ? value : undefined;
    }
    if (key === "cheesePlaylistPanelRect") {
      if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
      const { left, top, width, height } = value;
      if (![left, top, width].every((n) => typeof n === "number" && Number.isFinite(n)) ||
          width < 240 || width > 4000 || Math.abs(left) > 10000 || Math.abs(top) > 10000 ||
          (height !== null && height !== undefined &&
            (typeof height !== "number" || !Number.isFinite(height) || height < 180 || height > 4000))) {
        return undefined;
      }
      return { left, top, width, height: height ?? null };
    }
    if (key === CheeseNewsToast.SETTINGS_KEY) {
      return CheeseNewsToast.normalizeSettings(value);
    }
    if (key === "cheeseChatHighlight") {
      if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
      return CheeseChatHighlight.normalizeConfig(value);
    }
    if (key === "cheeseChzzkPlaylistPanelCollapsed" || key === "cheeseDiagPillVideoOnly" ||
        key === "cheeseMultiviewKeepMainOnSwap" || key === "cheeseSidebarScheduleHighlight" ||
        key === "cheeseVideoFilterHwNotice") {
      return typeof value === "boolean" ? value : undefined;
    }
    if (key === "cheeseBadgeChatLive" || key === "cheeseBadgeChatVod" || key === "cheeseBadgeChatToast" ||
        key === "cheeseBadgeChatHideEmptyText" || key === "cheeseBadgeChatMenu" ||
        key === "cheeseBadgeChatExcludeBots" || key === "cheeseBadgeChatKeepSession" ||
        key === "cheeseMultiviewBadgeChat") {
      return typeof value === "boolean" ? value : undefined;
    }
    if (key === "cheeseBadgeChatToastStyle") {
      return value === "block" || value === "inline" ? value : undefined;
    }
    // 모아보기에서 뺄 닉네임: 문자열 배열(이름 40자·200명까지, 공백·대소문자까지 같은 이름만 하나로).
    if (key === "cheeseBadgeChatExcludedUsers") {
      if (!Array.isArray(value)) return undefined;
      const seen = new Set();
      const out = [];
      for (const raw of value) {
        if (typeof raw !== "string") continue;
        const name = raw.trim().slice(0, 40);
        const id = name;
        if (!id || seen.has(id)) continue;
        seen.add(id);
        out.push(name);
        if (out.length >= 200) break;
      }
      return out;
    }
    // '이전 채팅' 패널 높이(px). content.js CHAT_HISTORY_PANEL_MIN_PX~MAX_PX 와 같게.
    if (key === "cheeseChatHistoryPanelHeight") {
      const height = Number(value);
      return Number.isFinite(height) ? Math.round(Math.min(1200, Math.max(160, height))) : undefined;
    }
    // 배지 채팅 패널 { docked, position: top|bottom, height(96~900), collapsed }.
    if (key === "cheeseBadgeChatPanel" || key === "cheeseMultiviewBadgeChatPanel") {
      if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
      const height = Number(value.height);
      return {
        docked: value.docked === true,
        position: value.position === "bottom" ? "bottom" : "top",
        height: Number.isFinite(height) ? Math.round(Math.min(900, Math.max(96, height))) : 220,
        collapsed: value.collapsed === true,
      };
    }
    if (key === "cheeseFeatureUserSet") {
      if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
      const out = {};
      for (const [k, v] of Object.entries(value)) {
        if (v === true && /^[A-Za-z][A-Za-z0-9]{0,63}$/.test(k)) out[k] = true;
      }
      return out;
    }
    if (key === "cheeseVodSeekStepS") {
      return typeof value === "number" && Number.isFinite(value) && value >= 1 && value <= 120
        ? Math.round(value)
        : undefined;
    }
    if (key === "cheeseLiveChangeRetentionDays") {
      return typeof value === "number" && Number.isFinite(value)
        ? CheeseLiveChange.normalizeRetentionDays(value)
        : undefined;
    }
    if (key === "cheeseChatArchiveFontScale") {
      return typeof value === "number" && Number.isFinite(value) && value >= 0.8 && value <= 1.6
        ? Math.round(value * 10) / 10
        : undefined;
    }
    if (key === "cheeseFollowMoreBarPosition") {
      return ["top", "bottom", "both"].includes(value) ? value : undefined;
    }
    if (key === "cheeseMultiviewChatHighlight") {
      return typeof value === "boolean" ? value : undefined;
    }
    if (key === MULTIVIEW_CHAT_SIZE_KEY) {
      return normalizeTransferMultiviewChatSize(value) || undefined;
    }
    if (key === "cheeseMultiviewTrackSizes") {
      return normalizeTransferMultiviewTrackSizes(value);
    }
    if (key === "cheeseMultiviewTrackMemory") {
      return ["reset", "session", "layout"].includes(value) ? value : undefined;
    }
    if (key === "cheeseChatTimeSize") {
      return typeof value === "number" && Number.isInteger(value) &&
        value >= 70 && value <= 130 && value % 5 === 0 ? value : undefined;
    }
    if (key === "cheeseChatTimeSeekOffset") {
      return [0, 3, 5, 10].includes(value) ? value : undefined;
    }
    if (key === "cheeseChatDonationTools") {
      return ["show", "hide-text", "hide-buttons", "hide-all"].includes(value)
        ? value : undefined;
    }
    if (key === "cheeseSidebarWidth") {
      return typeof value === "number" && Number.isInteger(value) &&
        value >= 240 && value <= 360 ? value : undefined;
    }
    if (key === "cheesePlayerButtonCompact") {
      return Array.isArray(value) && value.length <= PLAYER_COMPACT_KEYS.length &&
        value.every((item) => typeof item === "string")
        ? [...new Set(value.filter((item) => PLAYER_COMPACT_KEYS.includes(item)))]
        : undefined;
    }
    if (key === "cheeseScreenshotAction") {
      return value === "save" || value === "copy" ? value : undefined;
    }
    if (key === "cheeseScreenshotNameFormat") {
      return typeof value === "string" && value.length <= 200 ? value : undefined;
    }
    // 내 배치: 모양 검사는 멀티뷰가 읽을 때 한다(multiviewLayouts normalizeCustomLayout). 여기서는 크기만.
    if (key === "cheeseMultiviewCustomLayouts") {
      return Array.isArray(value) && value.length <= 30 && JSON.stringify(value).length <= 60000 &&
        value.every((item) => item && typeof item === "object" && !Array.isArray(item))
        ? cloneSafeTransferValue(value)
        : undefined;
    }
    // 기본 배치 설정: { hidden: [id], defaults: { 채널 수: id } }. 모양 검사는 멀티뷰가 읽을 때 한다.
    if (key === "cheeseMultiviewLayoutPrefs") {
      return value && typeof value === "object" && !Array.isArray(value) &&
        JSON.stringify(value).length <= 20000 ? cloneSafeTransferValue(value) : undefined;
    }
    if (key === "cheeseMultiviewChatSide") {
      return ["right", "left", "bottom", "top", "inset"].includes(value) ? value : undefined;
    }
    if (key === "cheeseMultiviewTrackResize" || key === "cheeseFollowingLiveAutoExpand") {
      return typeof value === "boolean" ? value : undefined;
    }
    if (key === "cheeseLiveTagFiltersDisabled" || key === "cheeseLiveTagFiltersFollowingDisabled") {
      return Array.isArray(value) && value.length <= 500
        ? [...new Set(value.filter((tag) => typeof tag === "string" && tag.length <= 200)
          .map(normalizeLiveTagFilter).filter(Boolean))]
        : undefined;
    }
    if (key === "cheeseMultiviewSetupOptions") {
      if (!value || typeof value !== "object" || Array.isArray(value)) {
        return undefined;
      }
      return {
        mainHighQuality: value.mainHighQuality === true,
        startWithoutChat: value.startWithoutChat === true,
        startMainMuted: value.startMainMuted === true,
        // ⚠ 빠뜨리면 설정 백업·복원 때 시작 음량이 사라진다.
        startMainVolume:
          typeof value.startMainVolume === "number" && Number.isFinite(value.startMainVolume)
            ? Math.round(Math.min(1, Math.max(0, value.startMainVolume)) * 100) / 100
            : 1,
      };
    }
    if (key === "cheeseMultiviewBadgeChatDisplayStyle") {
      return value === "block" || value === "inline" ? value : undefined;
    }
    if (key === MULTIVIEW_CATCH_UP_LIMIT_KEY) {
      return Number.isFinite(Number(value)) && value !== null && value !== ""
        ? normalizeCatchUpLimit(value)
        : undefined;
    }
    if (key === POPUP_WIDTH_KEY) {
      return Number.isFinite(Number(value))
        ? clampPopupWidth(value)
        : undefined;
    }
    if (key === LIVE_VIEWER_COUNT_POSITION_KEY) {
      return LIVE_VIEWER_COUNT_POSITIONS.has(value) ? value : undefined;
    }
    if (key === AUDIO_MIXER_GLOBAL_GAIN_DEFAULT_KEY) {
      if (!value || typeof value !== "object" || Array.isArray(value)) {
        return undefined;
      }
      const gain = Number(value.gain);
      if (!Number.isFinite(gain)) return undefined;
      return {
        enabled: value.enabled === true,
        gain: Math.min(3, Math.max(0, gain)),
      };
    }
    if (key === MIXER_GLOBAL_GAIN_DEFAULT_MODE_KEY) {
      return value === "channel" || value === "global" ? value : undefined;
    }
    if (key === EMBED_CLIP_MIXER_DEFAULT_PRESET_KEY) {
      const preset = String(value || "");
      return EMBED_CLIP_MIXER_BUILT_IN_PRESETS.some(
        ([presetKey]) => presetKey === preset,
      )
        ? preset
        : undefined;
    }
    if (
      key === EMBED_CLIP_MIXER_DEFAULT_GAIN_KEY ||
      key === EMBED_CLIP_MIXER_GAIN_KEY
    ) {
      if (typeof value !== "number") return undefined;
      const gain = Number(value);
      return Number.isFinite(gain) ? Math.min(3, Math.max(0, gain)) : undefined;
    }
    if (
      key === "cheeseAudioMixer.autoSync" ||
      key === "cheeseWatchTime" ||
      key === "cheeseMultiviewLogPower" ||
      key === "cheeseVodRoleChatEnabled" ||
      key === "cheeseVideoFilter.autoSharpen" ||
      key === EMBED_CLIP_MIXER_DEFAULT_PRESET_ENABLED_KEY ||
      key === EMBED_CLIP_MIXER_DEFAULT_GAIN_ENABLED_KEY ||
      key === "cheeseLogPowerBarEarnedOnly" ||
      key === "cheeseLogPowerLineCumulative" ||
      key === "cheeseChatRecapChannelTrendCumulative" ||
      key === "cheeseChatRecapColorsCollapsed" ||
      key === "chatRecapNewVodBadge" ||
      key.startsWith("cheeseMultiviewBadgeChat")
    ) {
      return typeof value === "boolean" ? value : undefined;
    }
    if (key === "chatRecapNewVodRecentDays") {
      // chatRecap.js 의 NEW_VOD_RECENT_DAYS_ALLOWED 와 같은 목록.
      const days = Number(value);
      return [3, 7, 0].includes(days) ? days : undefined;
    }
    if (key === "cheeseChatRecapChannelView") {
      return value === "card" || value === "list" ? value : undefined;
    }
    if (key === "cheeseChatRecapGraphSpeed") {
      // chatRecap.js 의 CHANNEL_GRAPH_SPEEDS 와 같은 목록.
      return [1, 1.5, 2, 4, 0.5].includes(value) ? value : undefined;
    }
    if (key === "cheeseChatRecapGraphPhysics") {
      if (!value || typeof value !== "object" || Array.isArray(value)) {
        return undefined;
      }
      // 기본값은 drag·loop 켜짐, play·hideIdle 꺼짐이다.
      return {
        drag: value.drag !== false,
        play: value.play === true,
        hideIdle: value.hideIdle === true,
        loop: value.loop !== false,
      };
    }
    if (key === "cheeseLogPowerStatsViewMode") {
      return value === "tree" || value === "explorer" || value === "calendar"
        ? value
        : undefined;
    }
    if (key === "cheeseLogPowerStatsGroupOrder") {
      if (!Array.isArray(value)) return undefined;
      const allowed = new Set(["streamer", "date", "type"]);
      const order = [
        ...new Set(value.map(String).filter((item) => allowed.has(item))),
      ];
      return order.length === 3 ? order : undefined;
    }
    if (key === "cheeseChatRecapPromptPicks") {
      if (!Array.isArray(value)) return undefined;
      // chatRecap.js 의 PROMPT_SECTIONS 와 같은 목록이어야 한다. 빠진 항목은
      // 불러오기에서 조용히 사라지므로 섹션을 추가하면 여기도 같이 고친다.
      const allowed = new Set([
        "basic",
        "channels",
        "time",
        "months",
        "words",
        "donation",
        "graph",
      ]);
      return [
        ...new Set(value.map(String).filter((item) => allowed.has(item))),
      ];
    }
    if (key === "cheeseLogPowerStatsGroup") {
      if (!value || typeof value !== "object" || Array.isArray(value)) {
        return undefined;
      }
      return {
        date: value.date === true,
        streamer: value.streamer === true,
        type: value.type === true,
      };
    }
    if (key === "cheeseLogPowerChartColors") {
      if (!value || typeof value !== "object" || Array.isArray(value)) {
        return undefined;
      }
      const colors = {};
      Object.entries(value)
        .slice(0, 1000)
        .forEach(([name, color]) => {
          const safeName = String(name || "")
            .trim()
            .slice(0, 100);
          const safeColor = String(color || "")
            .trim()
            .slice(0, 40);
          if (safeName && safeColor) colors[safeName] = safeColor;
        });
      return colors;
    }
    if (key === "cheeseLogPowerChartColorsCustom") {
      if (!Array.isArray(value)) return undefined;
      return [
        ...new Set(
          value
            .slice(0, 1000)
            .map((name) =>
              String(name || "")
                .trim()
                .slice(0, 100),
            )
            .filter(Boolean),
        ),
      ];
    }
    if (key === "cheeseLogPowerStatsColorsCollapsed") {
      return typeof value === "boolean" ? value : undefined;
    }
    if (key === "cheeseRecapSearchWindowSize") {
      if (!value || typeof value !== "object" || Array.isArray(value)) {
        return undefined;
      }
      const width = Number(value.width);
      const height = Number(value.height);
      if (!Number.isFinite(width) || !Number.isFinite(height)) {
        return undefined;
      }
      return {
        width: Math.min(4000, Math.max(320, Math.round(width))),
        height: Math.min(4000, Math.max(280, Math.round(height))),
      };
    }
    const cloned = cloneSafeTransferValue(value);
    if (cloned === undefined) return undefined;
    const current = storageCacheData?.[key];
    if (
      current !== undefined &&
      transferValueKind(current) !== transferValueKind(cloned)
    ) {
      return undefined;
    }
    return cloned;
  }

  // 항목 룰렛 항목 다듬기(chatWheelEngine.js normalizeItems 와 같은 규칙). named: 이름 없는 줄은 뺀다(저장한 목록).
  function normalizeChatWheelItems(value, named) {
    const out = [];
    const seen = new Set();
    for (const raw of Array.isArray(value) ? value : []) {
      if (out.length >= 30) break;
      if (!raw || typeof raw !== "object") continue;
      const text = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
      const label = text(raw.label, 30);
      if (named && !label) continue;
      let id = text(raw.id, 24).replace(/[^\w-]/g, "");
      if (!id || seen.has(id)) id = `w${out.length}${Math.random().toString(36).slice(2, 8)}`;
      seen.add(id);
      const n = Number(raw.weight);
      const weight = Number.isFinite(n) && n > 0 ? Math.min(1000000, Math.max(0.01, Math.round(n * 100) / 100)) : 1;
      out.push({ id, label, command: text(raw.command, 20), weight });
    }
    return out;
  }

  // 사다리 입력은 엔진과 같은 한도(48줄·30자), 목록 이름은 20자·20개까지 검사한다.
  function normalizeChatLadderConfig(value) {
    if (!value || typeof value !== "object" || Array.isArray(value) || !Array.isArray(value.rows)) return undefined;
    const text = (raw, max = 30) => typeof raw === "string" ? raw.replace(/\s+/g, " ").trim().slice(0, max) : "";
    const rows = value.rows.slice(0, 48).map((row) => ({ name: text(row?.name), result: text(row?.result) }));
    let preset = null;
    if (["order", "teams", "winner", "penalty"].includes(value.preset?.type)) {
      const type = value.preset.type;
      const min = type === "teams" ? 2 : 1;
      const n = Math.round(Number(value.preset.count));
      const count = type === "order" ? 1 : Math.max(min, Math.min(Math.max(min, rows.length), Number.isFinite(n) ? n : min));
      preset = { type, count };
      rows.forEach((row, i) => { row.result = type === "order" ? `${i + 1}번` : type === "teams" ? `${i % count + 1}팀` : type === "winner" ? i < count ? "당첨" : "미당첨" : i < count ? "벌칙" : "통과"; });
    }
    return rows.length ? { title: text(value.title), rows, ...(preset ? { preset } : {}) } : undefined;
  }

  function normalizeWatchTimeFullData(key, value) {
    if (key === "cheeseChatLadder") {
      const config = normalizeChatLadderConfig(value);
      if (!config) return undefined;
      const list = typeof value.list === "string" ? value.list.replace(/\s+/g, " ").trim().slice(0, 20) : "";
      return { ...config, list };
    }
    if (key === "cheeseChatLadderLists") {
      if (!Array.isArray(value)) return undefined;
      const lists = [];
      for (const raw of value) {
        const name = typeof raw?.name === "string" ? raw.name.replace(/\s+/g, " ").trim().slice(0, 20) : "";
        const config = normalizeChatLadderConfig(raw);
        if (!name || !config || config.rows.length < 2 || config.rows.some((row) => !row.name || !row.result) || lists.some((list) => list.name === name)) continue;
        lists.push({ name, ...config });
        if (lists.length >= 20) break;
      }
      return lists.length ? lists : undefined;
    }

    if (key === "cheeseChannelMemo") {
      if (!value || typeof value !== "object" || Array.isArray(value) || !globalThis.CheeseChannelMemo) return undefined;
      const memo = globalThis.CheeseChannelMemo.normalize(value);
      return Object.keys(memo.channels).length ? memo : undefined;
    }
    if (key === "cheeseTimelineMemoTrash") {
      if (!Array.isArray(value) || !globalThis.CheeseTimelineMemo) return undefined;
      const trash = globalThis.CheeseTimelineMemo.normalizeTrash(value);
      return trash.length ? trash : undefined;
    }
    // 항목 룰렛 항목: chatWheelEngine.js normalizeItems 와 같게(30줄, 이름 30자·명령어 20자·넓이 0.01~1,000,000).
    if (key === "cheeseChatWheel") {
      if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
      const items = normalizeChatWheelItems(value.items, false);
      const title = String(value.title ?? "").replace(/\s+/g, " ").trim().slice(0, 30);
      return items.length ? { items, list: String(value.list ?? "").trim().slice(0, 20), ...(title ? { title } : {}) } : undefined;
    }
    // 항목 룰렛 후원 연동 설정: chatWheelEngine.js normalizeDonationSettings 와 같게(치즈는 1,000~10,000,000 정수).
    if (key === "cheeseChatWheelDonation") {
      if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
      const cheese = (raw, fallback) => {
        const n = Math.round(Number(String(raw ?? "").replace(/,/g, "")));
        return Number.isFinite(n) && n >= 1000 ? Math.min(10000000, n) : fallback;
      };
      const text = (raw, fallback) => String(raw ?? fallback).replace(/\s+/g, " ").trim().slice(0, 20);
      const rr = value.reroll && typeof value.reroll === "object" ? value.reroll : {};
      const reg = value.register && typeof value.register === "object" ? value.register : {};
      const sub = value.subtract && typeof value.subtract === "object" ? value.subtract : {};
      const limit = Math.round(Number(rr.limit));
      const recruitSec = Math.round(Number(value.recruitSec));
      const windowSec = Math.round(Number(rr.windowSec));
      return {
        unit: cheese(value.unit, 1000),
        match: value.match === "contains" ? "contains" : "exact",
        recruitSec: [30, 60, 180, 300, 600].includes(recruitSec) ? recruitSec : 180,
        register: { on: reg.on === true, command: text(reg.command, "!등록"), amount: cheese(reg.amount, 10000) },
        subtract: { on: sub.on === true, command: text(sub.command, "!빼기") },
        reroll: {
          on: rr.on === true,
          amount: cheese(rr.amount, 10000),
          windowSec: [10, 20, 30, 60].includes(windowSec) ? windowSec : 30,
          needCommand: rr.needCommand !== false,
          command: text(rr.command, "!리롤"),
          mode: rr.mode === "manual" ? "manual" : "auto",
          limit: Number.isFinite(limit) && limit > 0 ? Math.min(99, limit) : 0,
        },
      };
    }
    // 저장한 목록: 이름(20자, 겹침 없이) + 이름 있는 항목, 20개까지.
    if (key === "cheeseChatWheelLists") {
      if (!Array.isArray(value)) return undefined;
      const lists = [];
      for (const raw of value) {
        const name = String(raw?.name ?? "").replace(/\s+/g, " ").trim().slice(0, 20);
        const items = normalizeChatWheelItems(raw?.items, true);
        if (!name || !items.length || lists.some((list) => list.name === name)) continue;
        const title = String(raw?.title ?? "").replace(/\s+/g, " ").trim().slice(0, 30);
        lists.push({ name, items, ...(title ? { title } : {}) });
        if (lists.length >= 20) break;
      }
      return lists.length ? lists : undefined;
    }
    // 직접 읽기 저장한 문장: chatPollPage.js readSpeakPhrases 와 같게(1~300자, 겹침 없이 50개까지).
    if (key === "cheeseChatSpeakPhrases") {
      if (!Array.isArray(value)) return undefined;
      const phrases = [];
      for (const item of value) {
        const text = String(item ?? "").trim().slice(0, 300);
        if (text && !phrases.includes(text)) phrases.push(text);
        if (phrases.length >= 50) break;
      }
      return phrases.length ? phrases : undefined;
    }
    // 채팅 투표·추첨 지난 설정: 객체 목록(최근 5개). 칸마다의 검사는 리모컨(chatPollPage.js normalizeRecent)이 읽을 때 한다.
    if (key === "cheeseChatPollRecent" || key === "cheeseChatRaffleRecent") {
      if (!Array.isArray(value)) return undefined;
      const list = value
        .filter((item) => item && typeof item === "object" && !Array.isArray(item) && Number.isFinite(item.at))
        .slice(0, 5)
        .map((item) => cloneSafeTransferValue(item));
      return list.length ? list : undefined;
    }
    if (key === "cheeseLiveChangeLog") {
      if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
      const log = CheeseLiveChange.normalizeLog(value);
      return Object.keys(log.accounts).length ? log : undefined;
    }
    // 구간 반복 재생 방식(abLoopStore.js 와 같은 값).
    if (key === "cheeseVodAbPlayMode") {
      return ["one", "order", "shuffle"].includes(value) ? value : undefined;
    }
    if (key === "cheeseVodAbRepeatEach") {
      return [1, 2, 3, 5].includes(value) ? value : undefined;
    }
    if (key === "cheeseVodAbListEnd") {
      return value === "restart" || value === "stop" ? value : undefined;
    }
    if (key === "cheeseVodAbSegments") {
      if (!value || typeof value !== "object" || Array.isArray(value) || value.v !== 1 ||
          !value.videos || typeof value.videos !== "object" || Array.isArray(value.videos) ||
          Object.keys(value.videos).length > 2000) return undefined;
      const normalized = globalThis.CheeseAbLoopStore?.normalize(value);
      return normalized && Object.keys(normalized.videos).length ? normalized : undefined;
    }
    if (key === "cheesePlaylists") {
      if (!value || typeof value !== "object" || Array.isArray(value) ||
          value.v !== 1 || !Array.isArray(value.lists) || value.lists.length > 200 ||
          value.lists.some((list) => !list || typeof list !== "object" ||
            !Array.isArray(list.items) || list.items.length > 1000)) return undefined;
      return globalThis.CheesePlaylistStore?.normalize(value);
    }
    if (key === "cheeseWatchTimeDays") {
      return Array.isArray(value) && value.length <= 20000 &&
        value.every((day) => typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day))
        ? [...new Set(value)].sort() : undefined;
    }
    if (key === "cheeseWatchTimeChannels") {
      if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
      const entries = Object.entries(value);
      if (entries.length > 10000) return undefined;
      const channels = {};
      for (const [id, raw] of entries) {
        if (!/^[0-9a-f]{32}$/i.test(id) || !raw || typeof raw !== "object" || Array.isArray(raw)) continue;
        channels[id] = {
          name: String(raw.name || "").slice(0, 200),
          image: String(raw.image || "").slice(0, 2000),
          verified: raw.verified === true,
          at: Number.isFinite(raw.at) && raw.at >= 0 ? raw.at : 0,
        };
      }
      return channels;
    }
    if (/^cheeseWatchTime:\d{4}-\d{2}-\d{2}$/.test(key)) {
      if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
      const entries = Object.entries(value);
      if (entries.length > 10000) return undefined;
      const shard = {};
      for (const [bucket, seconds] of entries) {
        if (/^[0-9a-z-]{1,10}\|[0-9a-f]{32}\|[lvr]$/.test(bucket) &&
            Number.isSafeInteger(seconds) && seconds >= 0) shard[bucket] = seconds;
      }
      return shard;
    }
    return cloneSafeTransferValue(value);
  }

  function normalizeTransferClipVault(vault) {
    if (!vault || typeof vault !== "object" || Array.isArray(vault))
      return null;
    const output = { fav: [], like: [] };
    for (const kind of ["fav", "like"]) {
      const source = Array.isArray(vault[kind]) ? vault[kind] : [];
      const seen = new Set();
      for (const rawItem of source.slice(0, 100000)) {
        if (!rawItem || typeof rawItem !== "object" || Array.isArray(rawItem)) {
          continue;
        }
        const uid = String(rawItem.uid || "")
          .trim()
          .slice(0, 100);
        if (!uid || seen.has(uid)) continue;
        const item = cloneSafeTransferValue(rawItem);
        if (!item || typeof item !== "object") continue;
        item.uid = uid;
        seen.add(uid);
        output[kind].push(item);
      }
    }
    return output;
  }

  function normalizeTransferClipVaultAccounts(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    const accounts = {};
    for (const [rawAccountId, vault] of Object.entries(value)) {
      const accountId = normalizeCvAccountId(rawAccountId);
      const normalizedVault = normalizeTransferClipVault(vault);
      if (!accountId || !normalizedVault) continue;
      accounts[accountId] = normalizedVault;
    }
    return accounts;
  }

  async function readTransferClipVaultAccounts(snapshot = null) {
    const metadata =
      snapshot ||
      (await chrome.storage.local.get([
        CLIP_VAULT_ACCOUNT_IDS_KEY,
        CLIP_VAULT_ACTIVE_ACCOUNT_KEY,
      ]));
    const ids = new Set(
      (Array.isArray(metadata?.[CLIP_VAULT_ACCOUNT_IDS_KEY])
        ? metadata[CLIP_VAULT_ACCOUNT_IDS_KEY]
        : []
      )
        .map(normalizeCvAccountId)
        .filter(Boolean),
    );
    const activeAccountId = normalizeCvAccountId(
      metadata?.[CLIP_VAULT_ACTIVE_ACCOUNT_KEY],
    );
    if (activeAccountId) ids.add(activeAccountId);
    if (snapshot) {
      Object.keys(snapshot).forEach((key) => {
        if (!key.startsWith(CLIP_VAULT_ACCOUNT_KEY_PREFIX)) return;
        const accountId = normalizeCvAccountId(
          key.slice(CLIP_VAULT_ACCOUNT_KEY_PREFIX.length),
        );
        if (accountId) ids.add(accountId);
      });
    }
    if (!ids.size) return {};

    const storageKeys = [...ids].map(
      (accountId) => `${CLIP_VAULT_ACCOUNT_KEY_PREFIX}${accountId}`,
    );
    const stored = snapshot || (await chrome.storage.local.get(storageKeys));
    const accounts = {};
    ids.forEach((accountId) => {
      const vault = stored?.[`${CLIP_VAULT_ACCOUNT_KEY_PREFIX}${accountId}`];
      const normalizedVault = normalizeTransferClipVault(vault);
      if (normalizedVault) accounts[accountId] = normalizedVault;
    });
    return accounts;
  }

  function normalizeTransferVideoVault(value) {
    if (!Array.isArray(value)) return null;
    const output = [];
    const seen = new Set();
    value.forEach((raw) => {
      const videoNo = String(raw?.videoNo || "").trim();
      if (!/^\d+$/.test(videoNo) || seen.has(videoNo)) return;
      seen.add(videoNo);
      const rawChannelName = String(raw?.channelName || "")
        .trim()
        .slice(0, 100);
      const channelName = /^(?:채널 정보 없음|알 수 없는 채널)$/.test(
        rawChannelName,
      )
        ? ""
        : rawChannelName;
      const adultKnown =
        raw?.adultKnown === true || typeof raw?.adult === "boolean";
      const duration = String(raw?.duration || "")
        .trim()
        .slice(0, 30);
      const durationParts = duration.split(":").map(Number);
      const parsedDuration =
        durationParts.length >= 2 &&
        durationParts.length <= 3 &&
        durationParts.every((part) => Number.isFinite(part) && part >= 0)
          ? durationParts.reduce((total, part) => total * 60 + part, 0)
          : 0;
      const tags = [
        ...new Set(
          (Array.isArray(raw?.tags) ? raw.tags : [])
            .map((tag) => String(tag || "").trim())
            .filter(Boolean),
        ),
      ]
        .slice(0, 20)
        .map((tag) => tag.slice(0, 50));
      output.push({
        videoNo,
        title: String(raw?.title || "")
          .trim()
          .slice(0, 300),
        thumb: String(raw?.thumb || "")
          .trim()
          .slice(0, 1500),
        channelName,
        channelId: normalizeCvAccountId(raw?.channelId),
        channelImageUrl: String(raw?.channelImageUrl || "")
          .trim()
          .slice(0, 1500),
        ...CheeseVerifiedMark.fields(raw),
        duration,
        durationSeconds: Math.max(
          0,
          Number(raw?.durationSeconds) || parsedDuration,
        ),
        readCount: Math.max(0, Number(raw?.readCount) || 0),
        livePv: Math.max(0, Number(raw?.livePv) || 0),
        publishDateAt: Math.max(0, Number(raw?.publishDateAt) || 0),
        badgeLabel: String(raw?.badgeLabel || "다시보기")
          .trim()
          .slice(0, 30),
        categoryType: String(raw?.categoryType || "")
          .trim()
          .slice(0, 30),
        videoCategory: String(raw?.videoCategory || "")
          .trim()
          .slice(0, 100),
        videoCategoryValue: String(raw?.videoCategoryValue || "")
          .trim()
          .slice(0, 100),
        tags,
        watchTimeline:
          raw?.watchTimeline == null
            ? null
            : Math.max(0, Number(raw.watchTimeline) || 0),
        adult: raw?.adult === true,
        adultKnown,
        metaKnown:
          raw?.metaKnown === true && Boolean(channelName) && adultKnown,
        detailFetchedAt: Math.max(0, Number(raw?.detailFetchedAt) || 0),
        at: Number(raw?.at) || Date.now(),
      });
    });
    output.sort((a, b) => b.at - a.at);
    return output.slice(0, 5000);
  }

  function normalizeTransferVideoVaultAccounts(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    const accounts = {};
    Object.entries(value).forEach(([rawAccountId, vault]) => {
      const accountId = normalizeCvAccountId(rawAccountId);
      const normalized = normalizeTransferVideoVault(vault);
      if (accountId && normalized) accounts[accountId] = normalized;
    });
    return accounts;
  }

  async function readTransferVideoVaultAccounts(snapshot = null) {
    const metadata =
      snapshot ||
      (await chrome.storage.local.get([
        VIDEO_VAULT_ACCOUNT_IDS_KEY,
        VIDEO_VAULT_ACTIVE_ACCOUNT_KEY,
      ]));
    const ids = new Set(
      (Array.isArray(metadata?.[VIDEO_VAULT_ACCOUNT_IDS_KEY])
        ? metadata[VIDEO_VAULT_ACCOUNT_IDS_KEY]
        : []
      )
        .map(normalizeCvAccountId)
        .filter(Boolean),
    );
    const active = normalizeCvAccountId(
      metadata?.[VIDEO_VAULT_ACTIVE_ACCOUNT_KEY],
    );
    if (active) ids.add(active);
    if (snapshot) {
      Object.keys(snapshot).forEach((key) => {
        if (!key.startsWith(VIDEO_VAULT_ACCOUNT_KEY_PREFIX)) return;
        const accountId = normalizeCvAccountId(
          key.slice(VIDEO_VAULT_ACCOUNT_KEY_PREFIX.length),
        );
        if (accountId) ids.add(accountId);
      });
    }
    if (!ids.size) return {};
    const keys = [...ids].map(
      (accountId) => `${VIDEO_VAULT_ACCOUNT_KEY_PREFIX}${accountId}`,
    );
    const stored = snapshot || (await chrome.storage.local.get(keys));
    const accounts = {};
    ids.forEach((accountId) => {
      const normalized = normalizeTransferVideoVault(
        stored?.[`${VIDEO_VAULT_ACCOUNT_KEY_PREFIX}${accountId}`],
      );
      if (normalized) accounts[accountId] = normalized;
    });
    return accounts;
  }

  function collectTransferMediaSettings(snapshot) {
    const mediaSettings = {};
    Object.entries(snapshot || {}).forEach(([key, value]) => {
      if (!SETTINGS_MEDIA_KEY_PATTERN.test(key)) return;
      const cloned = cloneSafeTransferValue(value);
      if (cloned && typeof cloned === "object" && !Array.isArray(cloned)) {
        mediaSettings[key] = cloned;
      }
    });
    return mediaSettings;
  }

  async function exportSettings(includeUserData, button) {
    if (button) button.disabled = true;
    try {
      const settings = await chrome.storage.local.get(
        Array.from(SETTINGS_TRANSFER_KEYS),
      );
      const chatSize = normalizeTransferMultiviewChatSize(
        settings[MULTIVIEW_CHAT_SIZE_KEY],
      ) || readTransferMultiviewChatSize();
      if (chatSize) settings[MULTIVIEW_CHAT_SIZE_KEY] = chatSize;
      else delete settings[MULTIVIEW_CHAT_SIZE_KEY];
      const payload = {
        format: SETTINGS_TRANSFER_FORMAT,
        schemaVersion: SETTINGS_TRANSFER_SCHEMA_VERSION,
        scope: includeUserData ? "full" : "settings",
        extensionVersion: chrome.runtime.getManifest().version,
        exportedAt: new Date().toISOString(),
        settings,
        appearance: {
          theme:
            localStorage.getItem(THEME_STORAGE_KEY) === "dark"
              ? "dark"
              : "light",
          multiviewChatSize: chatSize,
        },
      };
      if (includeUserData) {
        // 전체 저장소를 읽는 비용은 사용자가 명시적으로 전체 백업을 선택했을 때만
        // 지불한다. cache:* 등 런타임 캐시는 payload에 넣지 않는다.
        const snapshot = await chrome.storage.local.get(null);
        const storage = {};
        Object.entries(snapshot).forEach(([key, value]) => {
          if (!isSettingsFullDataKey(key)) return;
          const cloned = normalizeWatchTimeFullData(key, value);
          if (cloned !== undefined) storage[key] = cloned;
        });
        payload.userData = {
          storage,
          clipVaultAccounts: await readTransferClipVaultAccounts(snapshot),
          videoVaultAccounts: await readTransferVideoVaultAccounts(snapshot),
          mediaSettings: collectTransferMediaSettings(snapshot),
        };
      }
      downloadSettingsJson(payload, includeUserData);
      settingsToast(
        includeUserData
          ? "사용자 데이터를 포함한 백업을 내보냈습니다."
          : "설정 파일을 내보냈습니다.",
        "ok",
      );
    } catch {
      settingsToast(
        includeUserData
          ? "사용자 데이터 백업을 내보내지 못했습니다."
          : "설정을 내보내지 못했습니다.",
        "error",
      );
    } finally {
      if (button) button.disabled = false;
    }
  }

  settingsExportButton?.addEventListener("click", () => {
    void exportSettings(false, settingsExportButton);
  });
  settingsFullExportButton?.addEventListener("click", () => {
    void exportSettings(true, settingsFullExportButton);
  });

  settingsImportOpenButton?.addEventListener("click", () => {
    settingsImportFile?.click();
  });

  settingsImportFile?.addEventListener("change", async () => {
    const file = settingsImportFile.files?.[0];
    settingsImportFile.value = "";
    if (!file) return;
    if (file.size > SETTINGS_IMPORT_MAX_BYTES) {
      settingsToast("백업 파일은 256MB 이하만 불러올 수 있습니다.", "error");
      return;
    }

    settingsImportOpenButton.disabled = true;
    try {
      const payload = JSON.parse(await file.text());
      if (
        payload?.format !== SETTINGS_TRANSFER_FORMAT ||
        payload?.schemaVersion !== SETTINGS_TRANSFER_SCHEMA_VERSION ||
        !payload.settings ||
        typeof payload.settings !== "object" ||
        Array.isArray(payload.settings)
      ) {
        throw new Error("invalid-format");
      }

      const imported = {};
      for (const [key, value] of Object.entries(payload.settings)) {
        if (SETTINGS_FULL_DATA_KEYS.has(key)) {
          const normalized =
            key === CLIP_VAULT_KEY
              ? normalizeTransferClipVault(value)
              : normalizeWatchTimeFullData(key, value);
          if (normalized !== undefined && normalized !== null) {
            imported[key] = normalized;
          }
          continue;
        }
        if (!SETTINGS_TRANSFER_KEYS.has(key) || value === undefined) continue;
        if (key === CHAT_OS_ICONS_KEY) {
          imported[key] = normalizeChatOsCustomIcons(value);
        } else if (key === CHAT_OS_ICON_POSITION_KEY) {
          imported[key] = normalizeChatOsIconPosition(value);
        } else if (key === CHAT_TNICK_POSITION_KEY) {
          imported[key] = normalizeChatTnickPosition(value);
        } else {
          const normalized = normalizeImportedSettingValue(key, value);
          if (normalized !== undefined) imported[key] = normalized;
        }
      }
      if (
        imported.cheeseMultiviewBadgeChatHidePillButton === undefined &&
        imported.cheeseMultiviewBadgeChatButton !== undefined
      ) {
        imported.cheeseMultiviewBadgeChatHidePillButton =
          imported.cheeseMultiviewBadgeChatButton === false;
      }
      if (imported.cheeseMultiviewBadgeChatHidePillButton === true) {
        imported.cheeseMultiviewBadgeChatKeepPopupOpen = false;
      } else if (imported.cheeseMultiviewBadgeChatKeepPopupOpen === true) {
        imported.cheeseMultiviewBadgeChatHidePillButton = false;
      }
      // 예전 백업(팔로잉 키 없음)은 꺼 둔 항목이 두 곳 모두 꺼져 있던 때다 → 팔로잉에도 그대로.
      if (
        imported[LIVE_TAG_FILTERS_FOLLOWING_DISABLED_KEY] === undefined &&
        imported[LIVE_TAG_FILTERS_DISABLED_KEY] !== undefined
      ) {
        imported[LIVE_TAG_FILTERS_FOLLOWING_DISABLED_KEY] = [...imported[LIVE_TAG_FILTERS_DISABLED_KEY]];
      }
      if (
        imported[LIVE_VIEWER_COUNT_POSITION_KEY] === undefined &&
        (imported[LIVE_VIEWER_COUNT_INLINE_KEY] !== undefined ||
          imported[LIVE_VIEWER_COUNT_HIDDEN_KEY] !== undefined)
      ) {
        imported[LIVE_VIEWER_COUNT_POSITION_KEY] =
          legacyLiveViewerCountPosition(imported);
      }
      const userDataStorage = payload?.userData?.storage;
      if (
        userDataStorage &&
        typeof userDataStorage === "object" &&
        !Array.isArray(userDataStorage)
      ) {
        for (const [key, value] of Object.entries(userDataStorage)) {
          if (!isSettingsFullDataKey(key)) continue;
          const normalized =
            key === CLIP_VAULT_KEY
              ? normalizeTransferClipVault(value)
              : normalizeWatchTimeFullData(key, value);
          if (normalized !== undefined && normalized !== null) {
            imported[key] = normalized;
          }
        }
      }
      const mediaSettings = payload?.userData?.mediaSettings;
      if (
        mediaSettings &&
        typeof mediaSettings === "object" &&
        !Array.isArray(mediaSettings)
      ) {
        for (const [key, value] of Object.entries(mediaSettings)) {
          if (!SETTINGS_MEDIA_KEY_PATTERN.test(key)) continue;
          const cloned = cloneSafeTransferValue(value);
          if (cloned && typeof cloned === "object" && !Array.isArray(cloned)) {
            imported[key] = cloned;
          }
        }
      }
      const clipVaultAccounts = normalizeTransferClipVaultAccounts(
        payload?.userData?.clipVaultAccounts || payload.clipVaultAccounts,
      );
      const videoVaultAccounts = normalizeTransferVideoVaultAccounts(
        payload?.userData?.videoVaultAccounts || payload.videoVaultAccounts,
      );
      if (
        !Object.keys(imported).length &&
        !Object.keys(clipVaultAccounts).length &&
        !Object.keys(videoVaultAccounts).length
      ) {
        throw new Error("empty-settings");
      }

      if (Object.keys(clipVaultAccounts).length) {
        const existingMetadata = await chrome.storage.local.get(
          CLIP_VAULT_ACCOUNT_IDS_KEY,
        );
        const accountIds = new Set(
          (Array.isArray(existingMetadata?.[CLIP_VAULT_ACCOUNT_IDS_KEY])
            ? existingMetadata[CLIP_VAULT_ACCOUNT_IDS_KEY]
            : []
          )
            .map(normalizeCvAccountId)
            .filter(Boolean),
        );
        Object.entries(clipVaultAccounts).forEach(([accountId, vault]) => {
          accountIds.add(accountId);
          imported[`${CLIP_VAULT_ACCOUNT_KEY_PREFIX}${accountId}`] = vault;
        });
        imported[CLIP_VAULT_ACCOUNT_IDS_KEY] = [...accountIds];
      }

      if (Object.keys(videoVaultAccounts).length) {
        const existingMetadata = await chrome.storage.local.get(
          VIDEO_VAULT_ACCOUNT_IDS_KEY,
        );
        const accountIds = new Set(
          (Array.isArray(existingMetadata?.[VIDEO_VAULT_ACCOUNT_IDS_KEY])
            ? existingMetadata[VIDEO_VAULT_ACCOUNT_IDS_KEY]
            : []
          )
            .map(normalizeCvAccountId)
            .filter(Boolean),
        );
        Object.entries(videoVaultAccounts).forEach(([accountId, vault]) => {
          accountIds.add(accountId);
          imported[`${VIDEO_VAULT_ACCOUNT_KEY_PREFIX}${accountId}`] = vault;
        });
        imported[VIDEO_VAULT_ACCOUNT_IDS_KEY] = [...accountIds];
      }

      // ⚠ 통나무파워 내역은 background 가 단일 작성자다. 여기서 통째로 덮으면
      //   그때 진행 중이던 5분 묶음·예측 기록을 날린다 → 큐로 보낸다.
      const importedLog = imported.cheeseLogPowerLog;
      let logImportOk = null; // null = 불러올 내역이 없었다
      if (Array.isArray(importedLog)) {
        delete imported.cheeseLogPowerLog;
        let logOk = false;
        // 최종 안내에서 쓰려고 바깥 스코프에 남긴다.
        try {
          const res = await chrome.runtime?.sendMessage?.({
            type: "LP_WRITE",
            op: "IMPORT_LOG",
            payload: { entries: importedLog },
          });
          logOk = res?.ok === true;
          logImportOk = logOk;
        } catch {}
        // ⚠ 여기서 토스트를 띄우면 아래 성공 안내가 곧바로 덮는다.
        //   캐시에도 넣지 않는다 — 저장 안 된 내역이 화면에 보이면 안 된다.
        if (!logOk) delete imported.cheeseLogPowerLog;
      }
      const appearanceChatSize = normalizeTransferMultiviewChatSize(
        payload?.appearance?.multiviewChatSize,
      );
      if (imported[MULTIVIEW_CHAT_SIZE_KEY] || appearanceChatSize) {
        const currentChatSize = normalizeTransferMultiviewChatSize(
          (await chrome.storage.local.get(MULTIVIEW_CHAT_SIZE_KEY))?.[MULTIVIEW_CHAT_SIZE_KEY],
        ) || readTransferMultiviewChatSize() || {};
        imported[MULTIVIEW_CHAT_SIZE_KEY] = {
          ...currentChatSize,
          ...(imported[MULTIVIEW_CHAT_SIZE_KEY] || appearanceChatSize),
        };
      }
      await chrome.storage.local.set(imported);
      if (storageCacheData) {
        Object.assign(storageCacheData, imported);
        if (Array.isArray(importedLog) && logImportOk) {
          storageCacheData.cheeseLogPowerLog = importedLog;
        }
      }

      const theme = payload?.appearance?.theme;
      if (theme === "dark" || theme === "light") {
        localStorage.setItem(THEME_STORAGE_KEY, theme);
        applyTheme(theme);
      }
      const multiviewChatSize = imported[MULTIVIEW_CHAT_SIZE_KEY];
      if (multiviewChatSize) {
        localStorage.setItem(
          MULTIVIEW_CHAT_SIZE_KEY,
          JSON.stringify(multiviewChatSize),
        );
      }

      if (
        Object.prototype.hasOwnProperty.call(imported, MASTER_ENABLED_KEY) &&
        masterEnabledInput
      ) {
        masterEnabledInput.checked = imported[MASTER_ENABLED_KEY] !== false;
      }

      settingsToast(
        logImportOk === false
          ? "설정은 불러왔지만 통나무파워 내역은 저장하지 못했습니다. 다시 시도해 주세요."
          : "설정을 불러왔습니다. 열린 페이지에서 새로고침을 선택해 주세요.",
        logImportOk === false ? "error" : "ok",
      );
      try {
        chrome.runtime.sendMessage({
          type: "CHEESE_SHOW_REFRESH_NOTICE",
          reason: "settings-import",
        });
      } catch {}
    } catch {
      settingsToast("올바른 치즈 플래터 설정 파일이 아닙니다.", "error");
    } finally {
      settingsImportOpenButton.disabled = false;
    }
  });

  function cbmFormatDate(ms) {
    const n = Number(ms);
    if (!Number.isFinite(n) || n <= 0) return "";
    try {
      return new Date(n).toLocaleString("ko-KR", {
        year: "2-digit",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return "";
    }
  }

  function cbmEscape(s) {
    return String(s == null ? "" : s).replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  }

  // 검색 매칭: 닉네임·사유·UID(userIdHash)·이전 닉네임 이력 중 하나라도 포함하면 true.
  function cbmMatchesQuery(b, q) {
    if (!q) return true;
    if (
      String(b.nickname || "")
        .toLowerCase()
        .includes(q)
    )
      return true;
    if (
      String(b.reason || "")
        .toLowerCase()
        .includes(q)
    )
      return true;
    if (
      String(b.userIdHash || "")
        .toLowerCase()
        .includes(q)
    )
      return true;
    const hist = Array.isArray(b.nicknameHistory) ? b.nicknameHistory : [];
    return hist.some((h) =>
      String(h?.nickname || "")
        .toLowerCase()
        .includes(q),
    );
  }

  // 현재 화면에 보이는(검색 필터 통과) 항목 — 위임 핸들러의 selectAll 갱신용.
  let cbmVisibleItems = [];
  let cbmListDelegationBound = false;
  function cbmItemToggle(item) {
    const hash = item.dataset.hash;
    if (!hash) return;
    if (cbmSelected.has(hash)) cbmSelected.delete(hash);
    else cbmSelected.add(hash);
    item.classList.toggle("is-selected", cbmSelected.has(hash));
    item.setAttribute("aria-checked", String(cbmSelected.has(hash)));
    updateCbmSelectionUI(cbmVisibleItems);
  }
  // cbmListEl 에 위임 리스너를 '한 번만' 바인딩. 항목 수와 무관하게 리스너는 상수 개.
  function cbmBindListDelegation() {
    if (cbmListDelegationBound || !cbmListEl) return;
    cbmListDelegationBound = true;
    cbmListEl.addEventListener("click", (e) => {
      // 이력 펼침/접기.
      const histToggle = e.target.closest("[data-hist-toggle]");
      if (histToggle && cbmListEl.contains(histToggle)) {
        e.stopPropagation();
        const box = histToggle.nextElementSibling;
        if (box) box.hidden = !box.hidden;
        return;
      }
      // 해제 버튼.
      const removeBtn = e.target.closest(".settings-cbm-remove");
      if (removeBtn && cbmListEl.contains(removeBtn)) {
        e.stopPropagation();
        const hash = removeBtn.dataset.hash;
        const entry = cbmBlocks.find((b) => b.userIdHash === hash);
        if (entry?.nativeBlocked) openCbmUnblockModal([entry]);
        else removeCbmBlocks([hash], false);
        return;
      }
      // 그 외 항목 클릭 → 선택 토글.
      const item = e.target.closest(".settings-cbm-item");
      if (item && cbmListEl.contains(item)) cbmItemToggle(item);
    });
    cbmListEl.addEventListener("keydown", (e) => {
      if (e.key !== " " && e.key !== "Enter") return;
      const item = e.target.closest(".settings-cbm-item");
      if (item && cbmListEl.contains(item)) {
        e.preventDefault();
        cbmItemToggle(item);
      }
    });
  }
  cbmBindListDelegation();

  // 항목 1개의 HTML(가상 스크롤 창 렌더에 재사용).
  function cbmItemHtml(b) {
    const nick = cbmEscape(b.nickname || "(닉네임 없음)");
    const reason = b.reason
      ? `<div class="settings-cbm-reason">${cbmEscape(b.reason)}</div>`
      : "";
    const date = cbmFormatDate(b.blockedAt);
    const native = b.nativeBlocked
      ? `<div class="settings-cbm-native-row"><span class="settings-cbm-native">치지직 차단</span></div>`
      : "";
    const sel = cbmSelected.has(b.userIdHash) ? " is-selected" : "";
    const hist = Array.isArray(b.nicknameHistory) ? b.nicknameHistory : [];
    const histBlock = hist.length
      ? `<button type="button" class="settings-cbm-hist-toggle" data-hist-toggle>
           이전 닉네임 ${hist.length}개 ▾
         </button>
         <div class="settings-cbm-hist" hidden>
           ${hist
             .slice()
             .reverse()
             .map(
               (h) =>
                 `<div class="settings-cbm-hist-item">${cbmEscape(
                   h.nickname,
                 )}</div>`,
             )
             .join("")}
         </div>`
      : "";
    return `
      <div class="settings-cbm-item${sel}" data-hash="${cbmEscape(
        b.userIdHash,
      )}" role="checkbox" aria-checked="${cbmSelected.has(
        b.userIdHash,
      )}" tabindex="0">
        <div class="settings-cbm-main">
          ${native}
          <div class="settings-cbm-name">${nick}</div>
          ${reason}
          <div class="settings-cbm-date">${cbmEscape(date)}</div>
          ${histBlock}
          <div class="settings-cbm-hash" title="userIdHash">${cbmEscape(
            b.userIdHash,
          )}</div>
        </div>
        <button type="button" class="settings-cbm-remove" data-hash="${cbmEscape(
          b.userIdHash,
        )}">해제</button>
      </div>`;
  }

  // ── 가상 스크롤 상태 ────────────────────────────────────────────────────────
  // 항목 높이는 제각각(배지·사유·이력 유무)이라 '측정된 평균 높이'로 근사한다. 렌더 후
  // 실제 창 높이로 평균을 보정해 다음 렌더가 더 정확해진다. GAP 은 flex gap(8px) 반영.
  const CBM_ROW_GAP = 8;
  let cbmAvgRowH = 96; // 초기 추정(대략적인 한 항목 높이). 렌더하며 실측으로 수렴.
  const CBM_OVERSCAN = 4; // 위/아래로 더 그려둘 여유 항목 수(스크롤 시 빈 칸 방지).
  let cbmFilteredItems = []; // 현재 필터 통과 전체(정렬된) — 스크롤 시 창만 다시 그린다.

  // 스크롤 위치에 맞춰 '보이는 창'만 다시 그린다(전체 재계산 없이).
  function cbmRenderWindow() {
    if (!cbmListEl || !cbmViewportEl || !cbmSizerEl) return;
    const total = cbmFilteredItems.length;
    if (!total) return;
    const rowH = cbmAvgRowH + CBM_ROW_GAP;
    const scrollTop = cbmViewportEl.scrollTop;
    const viewH = cbmViewportEl.clientHeight || 420;
    let start = Math.floor(scrollTop / rowH) - CBM_OVERSCAN;
    if (start < 0) start = 0;
    let visibleCount = Math.ceil(viewH / rowH) + CBM_OVERSCAN * 2;
    let end = start + visibleCount;
    if (end > total) end = total;
    // 창 HTML 생성 + 위치 이동(translateY 로 sizer 안에서 내려앉힘).
    const slice = cbmFilteredItems.slice(start, end);
    cbmListEl.style.transform = `translateY(${start * rowH}px)`;
    cbmListEl.innerHTML = slice.map(cbmItemHtml).join("");
  }

  // 방금 그려진 창의 실제 높이로 평균 행 높이를 1회 보정한다(스크롤 중엔 하지 않아 창이
  // 튀지 않게 한다). 렌더 직후 rAF 로 호출. 평균이 크게 바뀌면 sizer 를 다시 맞추고 재렌더.
  function cbmCalibrateRowHeight() {
    if (!cbmListEl || !cbmSizerEl) return;
    const rows = cbmListEl.children.length;
    if (!rows) return;
    const measured = cbmListEl.offsetHeight / rows - CBM_ROW_GAP;
    if (measured > 20 && Math.abs(measured - cbmAvgRowH) > 3) {
      cbmAvgRowH = measured;
      const total = cbmFilteredItems.length;
      if (total)
        cbmSizerEl.style.height = `${total * (cbmAvgRowH + CBM_ROW_GAP)}px`;
      cbmRenderWindow(); // 새 평균으로 창 위치/개수 재계산
    }
  }

  function renderCbmList() {
    if (!cbmListEl) return;
    const q = (cbmSearchInput?.value || "").trim().toLowerCase();
    const items = cbmBlocks
      .slice()
      .sort((a, b) => Number(b.blockedAt || 0) - Number(a.blockedAt || 0))
      .filter((b) => cbmMatchesQuery(b, q));
    if (!cbmBlocks.length) {
      cbmListEl.classList.add("is-static");
      cbmListEl.innerHTML = "";
      if (cbmSizerEl) cbmSizerEl.style.height = "";
      if (cbmEmptyEl) cbmEmptyEl.hidden = false;
      if (cbmBulkBar) cbmBulkBar.hidden = true;
      cbmFilteredItems = [];
      cbmVisibleItems = [];
      cbmSelected.clear();
      updateCbmSelectionUI([]); // 전체선택 체크/개수/버튼 상태 리셋
      cbmUpdateFab();
      return;
    }
    if (cbmEmptyEl) cbmEmptyEl.hidden = true;
    if (cbmBulkBar) cbmBulkBar.hidden = false;
    // 목록에 없는(=이미 해제된) 선택 항목 정리.
    const existing = new Set(cbmBlocks.map((b) => b.userIdHash));
    [...cbmSelected].forEach((h) => {
      if (!existing.has(h)) cbmSelected.delete(h);
    });
    if (!items.length) {
      // 검색 결과 없음: 가상화 끄고(정적) 안내만.
      cbmListEl.classList.add("is-static");
      cbmListEl.style.transform = "";
      if (cbmSizerEl) cbmSizerEl.style.height = "";
      cbmListEl.innerHTML = `<p class="settings-cbm-noresult">검색 결과가 없습니다.</p>`;
      cbmFilteredItems = [];
      cbmVisibleItems = items;
      updateCbmSelectionUI(items);
      cbmUpdateFab();
      return;
    }
    // ── 가상 스크롤 렌더 ──────────────────────────────────────────────────────
    cbmListEl.classList.remove("is-static");
    cbmFilteredItems = items;
    cbmVisibleItems = items; // 위임 핸들러 selectAll 갱신용(전체 필터 결과)
    // sizer 를 전체 높이로 → 스크롤바가 실제 개수를 반영. 창은 그 안에서만 이동.
    if (cbmSizerEl)
      cbmSizerEl.style.height = `${items.length * (cbmAvgRowH + CBM_ROW_GAP)}px`;
    // 목록이 줄어 현재 스크롤이 범위를 넘으면 맨 위로(빈 화면 방지).
    if (cbmViewportEl && cbmViewportEl.scrollTop > cbmSizerEl.offsetHeight)
      cbmViewportEl.scrollTop = 0;
    cbmRenderWindow();
    // 실측 평균 보정은 렌더 다음 프레임에 1회(레이아웃 확정 후).
    requestAnimationFrame(cbmCalibrateRowHeight);
    updateCbmSelectionUI(items);
    cbmUpdateFab(); // 목록/스크롤 변화에 맞춰 FAB 표시 갱신
  }

  // 스크롤 시 창만 다시 그린다(rAF 로 스로틀 — 스크롤당 1회 렌더).
  let cbmScrollRaf = 0;
  // 최상단 이동 FAB — 일정 이상 내려가면 표시.
  const cbmFabEl = document.querySelector("[data-cbm-fab]");
  const CBM_FAB_SHOW_AT = 240; // 이만큼 스크롤되면 FAB 노출
  function cbmUpdateFab() {
    if (!cbmFabEl || !cbmViewportEl) return;
    const show = cbmViewportEl.scrollTop > CBM_FAB_SHOW_AT;
    if (show) {
      cbmFabEl.hidden = false; // display 복원(트랜지션 가능하게)
      cbmFabEl.classList.add("is-show");
    } else {
      cbmFabEl.classList.remove("is-show");
    }
  }
  cbmFabEl?.addEventListener("click", () => {
    if (!cbmViewportEl) return;
    cbmViewportEl.scrollTo({ top: 0, behavior: "smooth" });
  });

  cbmViewportEl?.addEventListener(
    "scroll",
    () => {
      cbmUpdateFab();
      if (cbmScrollRaf) return;
      cbmScrollRaf = requestAnimationFrame(() => {
        cbmScrollRaf = 0;
        if (cbmFilteredItems.length) cbmRenderWindow();
      });
    },
    { passive: true },
  );

  // 선택 개수/전체선택 체크/버튼 활성 상태 갱신.
  function updateCbmSelectionUI(visibleItems) {
    const n = cbmSelected.size;
    if (cbmSelCount) cbmSelCount.textContent = n ? `${n}명 선택됨` : "";
    if (cbmRemoveSelBtn) cbmRemoveSelBtn.disabled = n === 0;
    if (cbmSelectAll) {
      const vis = visibleItems || [];
      const allSel =
        vis.length > 0 && vis.every((b) => cbmSelected.has(b.userIdHash));
      cbmSelectAll.checked = allSel;
      cbmSelectAll.indeterminate = n > 0 && !allSel;
    }
  }

  // 여러 hash 를 한 번에 해제. alsoNative=true 면 치지직 차단도 함께 해제 요청.
  async function removeCbmBlocks(hashes, alsoNative) {
    const set = new Set(hashes);
    // 치지직 차단 해제가 필요한 대상(선택+native)만 추림(로컬 제거 전 미리).
    const nativeTargets = alsoNative
      ? cbmBlocks
          .filter((b) => set.has(b.userIdHash) && b.nativeBlocked)
          .map((b) => b.userIdHash)
      : [];
    const removedCount = cbmBlocks.filter((b) => set.has(b.userIdHash)).length;
    cbmBlocks = cbmBlocks.filter((b) => !set.has(b.userIdHash));
    hashes.forEach((h) => cbmSelected.delete(h));
    try {
      cachedStorageSet({ [COMMENT_BLOCK_KEY]: cbmBlocks });
    } catch {}
    renderCbmList();
    // 로컬 해제 결과 토스트(즉시). native 해제는 비동기라 결과를 아래에서 별도 안내.
    if (removedCount > 0) {
      settingsToast(
        removedCount === 1
          ? "차단을 해제했습니다."
          : `${removedCount}명의 차단을 해제했습니다.`,
      );
    }
    if (nativeTargets.length) {
      const anyFail = await requestNativeUnblock(nativeTargets);
      if (anyFail) {
        settingsToast(
          "일부 사용자의 치지직 차단 해제는 처리하지 못했습니다. 치지직 페이지를 연 뒤 다시 시도해주세요.",
          "error",
        );
      } else {
        settingsToast("치지직 차단도 함께 해제했습니다.");
      }
    }
  }

  // 치지직 탭(content)에 여러 hash 해제 대행 요청. 실패가 하나라도 있으면 true.
  async function requestNativeUnblock(hashes) {
    let anyFail = false;
    try {
      const tabs = await new Promise((resolve) =>
        chrome.tabs.query({ url: "https://chzzk.naver.com/*" }, resolve),
      );
      for (const hash of hashes) {
        let done = false;
        for (const tab of tabs || []) {
          const res = await new Promise((resolve) =>
            chrome.tabs.sendMessage(
              tab.id,
              { type: "CHEESE_NATIVE_UNBLOCK_USER", userHash: hash },
              (r) => resolve(chrome.runtime.lastError ? null : r),
            ),
          );
          if (res?.ok) {
            done = true;
            break;
          }
        }
        if (!done) anyFail = true;
      }
    } catch {
      anyFail = true;
    }
    return anyFail;
  }

  // 치지직 차단도 함께 해제할지 묻는 커스텀 모달. entries = 해제 대상 중 nativeBlocked
  // 인 항목들(1명이면 단건, 여러 명이면 일괄). '로컬만'/'둘 다'는 이 대상 전체에 적용하고,
  // 대상에 없던(로컬 전용) 나머지는 호출부에서 이미 함께 제거된다.
  function openCbmUnblockModal(entries, allHashes) {
    document.getElementById("cbm-unblock-modal")?.remove();
    // allHashes: 이번 해제 전체 대상(로컬전용 포함). 없으면 native 대상만.
    const all = Array.isArray(allHashes)
      ? allHashes
      : entries.map((e) => e.userIdHash);
    const nativeHashes = entries.map((e) => e.userIdHash);
    const title =
      entries.length === 1
        ? `${cbmEscape(entries[0].nickname || "이 사용자")}님 차단 해제`
        : `${all.length}명 차단 해제`;
    const body =
      entries.length === 1
        ? `이 사용자는 <b>치지직 차단</b>도 함께 되어 있습니다. 치지직 차단도 같이 해제할까요?`
        : `선택한 ${all.length}명 중 <b>${entries.length}명</b>은 치지직 차단도 되어 있습니다. 치지직 차단도 같이 해제할까요?`;
    const back = document.createElement("div");
    back.id = "cbm-unblock-modal";
    back.className = "cbm-modal-backdrop";
    back.innerHTML = `
      <div class="cbm-modal" role="dialog" aria-modal="true">
        <div class="cbm-modal-title">${title}</div>
        <p class="cbm-modal-body">${body}</p>
        <div class="cbm-modal-actions">
          <button type="button" class="cbm-modal-cancel">취소</button>
          <button type="button" class="cbm-modal-local">로컬만 해제</button>
          <button type="button" class="cbm-modal-both">둘 다 해제</button>
        </div>
      </div>`;
    document.body.appendChild(back);
    const close = () => back.remove();
    back.addEventListener("click", (e) => {
      if (e.target === back) close();
    });
    back.querySelector(".cbm-modal-cancel").addEventListener("click", close);
    back.querySelector(".cbm-modal-local").addEventListener("click", () => {
      removeCbmBlocks(all, false); // 전체 로컬만 해제(치지직 유지)
      close();
    });
    back.querySelector(".cbm-modal-both").addEventListener("click", () => {
      // 전체 로컬 해제 + native 대상은 치지직도 해제.
      removeCbmBlocks(all, true);
      void nativeHashes;
      close();
    });
  }

  // 일괄 해제 진입점: 대상 hash 목록을 받아, native 가 섞였으면 모달로 확인.
  function bulkRemove(hashes) {
    if (!hashes.length) return;
    const set = new Set(hashes);
    const nativeEntries = cbmBlocks.filter(
      (b) => set.has(b.userIdHash) && b.nativeBlocked,
    );
    if (nativeEntries.length) {
      openCbmUnblockModal(nativeEntries, hashes);
    } else {
      removeCbmBlocks(hashes, false);
    }
  }

  // 커스텀 확인 모달(title/body/확인라벨). 확인 시 onConfirm 실행.
  function openCbmConfirm({ title, body, confirmLabel, onConfirm }) {
    document.getElementById("cbm-unblock-modal")?.remove();
    const back = document.createElement("div");
    back.id = "cbm-unblock-modal";
    back.className = "cbm-modal-backdrop";
    back.innerHTML = `
      <div class="cbm-modal" role="dialog" aria-modal="true">
        <div class="cbm-modal-title">${cbmEscape(title)}</div>
        <p class="cbm-modal-body">${cbmEscape(body)}</p>
        <div class="cbm-modal-actions">
          <button type="button" class="cbm-modal-cancel">취소</button>
          <button type="button" class="cbm-modal-both">${cbmEscape(
            confirmLabel || "확인",
          )}</button>
        </div>
      </div>`;
    document.body.appendChild(back);
    const close = () => back.remove();
    back.addEventListener("click", (e) => {
      if (e.target === back) close();
    });
    back.querySelector(".cbm-modal-cancel").addEventListener("click", close);
    back.querySelector(".cbm-modal-both").addEventListener("click", () => {
      close();
      onConfirm();
    });
  }

  async function loadCbmBlocks() {
    try {
      const data = await cachedStorageGet(COMMENT_BLOCK_KEY);
      const list = data?.[COMMENT_BLOCK_KEY];
      cbmBlocks = Array.isArray(list) ? list : [];
    } catch {
      cbmBlocks = [];
    }
    renderCbmList();
    void refreshCbmNicknames(); // 백그라운드로 닉네임 최신화(변경 이력 추적)
  }

  // 차단 유저들의 현재 닉네임을 확인해 변경되었으면 이력에 남기고 저장한다.
  //  1) channels/{userIdHash} 로 각 유저 현재 닉네임(channelName) 병렬 조회.
  //  2) native 차단 유저는 privateUserBlocks 목록으로도 대조(닉네임 보강).
  // 닉네임이 이전과 다르면 nicknameHistory 에 '이전 닉네임'을 push 하고 nickname 을 갱신.
  let cbmRefreshing = false;
  async function refreshCbmNicknames() {
    if (cbmRefreshing || !cbmBlocks.length) return;
    cbmRefreshing = true;
    try {
      // 현재 닉네임 맵 구성: hash → nickname.
      const current = new Map();
      // (2) native 차단 목록 먼저(있으면 API 호출 절감).
      if (cbmBlocks.some((b) => b.nativeBlocked)) {
        try {
          const res = await fetch(
            "https://comm-api.game.naver.com/nng_main/v1/privateUserBlocks?limit=500&offset=0",
            { credentials: "include" },
          );
          if (res.ok) {
            const j = await res.json();
            (j?.content?.blockUsers || []).forEach((u) => {
              if (u?.userIdHash)
                current.set(String(u.userIdHash), String(u.nickname || ""));
            });
          }
        } catch {}
      }
      // (1) 나머지는 channels/{hash} 조회. ⚠ 차단 수가 많으면 한 번에 수백 개를 병렬
      // 발사해 네트워크·CPU 가 순간적으로 튄다 → 동시 6개씩 배치로 제한(워커 풀).
      const need = cbmBlocks.filter((b) => !current.has(b.userIdHash));
      const fetchOne = async (b) => {
        try {
          const res = await fetch(
            `https://api.chzzk.naver.com/service/v1/channels/${encodeURIComponent(
              b.userIdHash,
            )}`,
            { credentials: "include" },
          );
          if (!res.ok) return;
          const j = await res.json();
          const nn = j?.content?.channelName;
          if (nn) current.set(String(b.userIdHash), String(nn));
        } catch {}
      };
      const CBM_FETCH_CONCURRENCY = 6;
      let cursor = 0;
      const worker = async () => {
        while (cursor < need.length) {
          const idx = cursor++;
          await fetchOne(need[idx]);
        }
      };
      await Promise.all(
        Array.from(
          { length: Math.min(CBM_FETCH_CONCURRENCY, need.length) },
          worker,
        ),
      );
      // 변경 반영.
      let changed = false;
      cbmBlocks = cbmBlocks.map((b) => {
        const now = current.get(b.userIdHash);
        if (!now || now === b.nickname) return b;
        // 닉네임 변경됨 → 이전 닉네임을 이력에 남기고 현재로 갱신.
        const history = Array.isArray(b.nicknameHistory)
          ? b.nicknameHistory.slice()
          : [];
        if (b.nickname) history.push({ nickname: b.nickname, at: Date.now() });
        changed = true;
        return { ...b, nickname: now, nicknameHistory: history };
      });
      if (changed) {
        try {
          cachedStorageSet({ [COMMENT_BLOCK_KEY]: cbmBlocks });
        } catch {}
        renderCbmList();
      }
    } finally {
      cbmRefreshing = false;
    }
  }

  // 검색은 디바운스(차단 수가 많으면 키 입력마다 전체 재렌더는 무겁다). 200ms.
  let cbmSearchTimer = 0;
  cbmSearchInput?.addEventListener("input", () => {
    if (cbmSearchTimer) clearTimeout(cbmSearchTimer);
    cbmSearchTimer = setTimeout(() => {
      cbmSearchTimer = 0;
      renderCbmList();
    }, 200);
  });

  // ── UID(userIdHash) 직접 입력 차단 ──────────────────────────────────────────
  const cbmAddUidInput = document.querySelector("[data-cbm-adduid-input]");
  const cbmAddUidReason = document.querySelector("[data-cbm-adduid-reason]");
  const cbmAddUidBtn = document.querySelector("[data-cbm-adduid-btn]");
  const cbmAddUidNative = document.querySelector("[data-cbm-adduid-native]");
  const cbmAddUidHint = document.querySelector("[data-cbm-adduid-hint]");

  let cbmUidHintTimer = 0;
  function cbmShowUidHint(text, kind) {
    if (!cbmAddUidHint) return;
    if (cbmUidHintTimer) {
      clearTimeout(cbmUidHintTimer);
      cbmUidHintTimer = 0;
    }
    cbmAddUidHint.textContent = text || "";
    cbmAddUidHint.dataset.kind = kind || "";
    // 문구가 표시되면 3초 뒤 자동으로 지운다(빈 문구는 타이머 불필요).
    if (text) {
      cbmUidHintTimer = setTimeout(() => {
        cbmAddUidHint.textContent = "";
        cbmAddUidHint.dataset.kind = "";
        cbmUidHintTimer = 0;
      }, 3000);
    }
  }

  // 치지직 탭(content)에 UID 차단 대행 요청. 성공하면 true.
  async function requestNativeBlock(userHash) {
    try {
      const tabs = await new Promise((resolve) =>
        chrome.tabs.query({ url: "https://chzzk.naver.com/*" }, resolve),
      );
      for (const tab of tabs || []) {
        const res = await new Promise((resolve) =>
          chrome.tabs.sendMessage(
            tab.id,
            { type: "CHEESE_NATIVE_BLOCK_USER", userHash },
            (r) => resolve(chrome.runtime.lastError ? null : r),
          ),
        );
        if (res?.ok) return true;
      }
    } catch {}
    return false;
  }

  // 대상 유저의 현재 닉네임 조회(있으면 목록 표시가 예뻐진다). 실패해도 무방.
  async function fetchChannelNickname(userHash) {
    try {
      const res = await fetch(
        `https://api.chzzk.naver.com/service/v1/channels/${encodeURIComponent(
          userHash,
        )}`,
        { credentials: "include" },
      );
      if (!res.ok) return "";
      const j = await res.json();
      return String(j?.content?.channelName || "");
    } catch {
      return "";
    }
  }

  async function cbmAddByUid() {
    const raw = (cbmAddUidInput?.value || "").trim();
    // 입력에서 순수 32자리 hex 만 추출(URL 붙여넣기도 허용).
    const m = raw.match(/[0-9a-f]{32}/i);
    const userHash = m ? m[0].toLowerCase() : "";
    if (!userHash) {
      cbmShowUidHint("올바른 UID(32자리 hex)를 입력해주세요.", "error");
      return;
    }
    if (cbmBlocks.some((b) => b.userIdHash === userHash)) {
      cbmShowUidHint("이미 차단 목록에 있는 사용자입니다.", "error");
      return;
    }
    if (cbmAddUidBtn) cbmAddUidBtn.disabled = true;
    cbmShowUidHint("처리 중…", "");

    const reason = (cbmAddUidReason?.value || "").trim();
    const wantNative = !!cbmAddUidNative?.checked;
    let nativeOk = false;
    if (wantNative) nativeOk = await requestNativeBlock(userHash);
    const nickname = await fetchChannelNickname(userHash);

    cbmBlocks.push({
      userIdHash: userHash,
      nickname: nickname || "",
      reason: reason || "",
      blockedAt: Date.now(),
      nativeBlocked: nativeOk,
      nicknameHistory: [],
    });
    try {
      cachedStorageSet({ [COMMENT_BLOCK_KEY]: cbmBlocks });
    } catch {}
    renderCbmList();

    // 입력 폼 초기화(다음 차단을 위해). native 체크·사유는 리셋한다.
    if (cbmAddUidInput) cbmAddUidInput.value = "";
    if (cbmAddUidReason) cbmAddUidReason.value = "";
    if (cbmAddUidNative) cbmAddUidNative.checked = false;
    if (cbmAddUidBtn) cbmAddUidBtn.disabled = false;
    if (wantNative && !nativeOk) {
      cbmShowUidHint(
        "로컬 차단됨. 치지직 차단은 실패했습니다(치지직 탭을 연 뒤 다시 시도)",
        "error",
      );
    } else {
      cbmShowUidHint(
        nativeOk ? "차단했습니다(치지직 차단 포함)" : "차단했습니다(로컬)",
        "ok",
      );
    }
  }

  cbmAddUidBtn?.addEventListener("click", cbmAddByUid);
  const cbmUidEnter = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      cbmAddByUid();
    }
  };
  cbmAddUidInput?.addEventListener("keydown", cbmUidEnter);
  cbmAddUidReason?.addEventListener("keydown", cbmUidEnter);
  // 새 UID 를 입력하기 시작하면 직전 결과 안내를 지운다.
  cbmAddUidInput?.addEventListener("input", () => cbmShowUidHint("", ""));

  // ── 차단 목록 내보내기(JSON / CSV) ─────────────────────────────────────────
  function cbmDownload(filename, text, mime) {
    try {
      const blob = new Blob([text], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {}
  }

  function cbmExportStamp() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(
      d.getHours(),
    )}${p(d.getMinutes())}`;
  }

  // 내보내기 컬럼명(한글)과 각 차단 항목 → 값 매핑을 공유한다(JSON·CSV 동일 구조).
  const CBM_EXPORT_COLUMNS = [
    "UID",
    "닉네임",
    "차단 사유",
    "차단 일시",
    "차단 일시(ISO)",
    "치지직 차단",
    "이전 닉네임 이력",
  ];
  function cbmExportRow(b) {
    const at = Number(b.blockedAt || 0);
    // 변경 시각은 '감지 시점'일 뿐 실제 변경 시각이 아니라 부정확 → 닉네임만 내보낸다.
    const hist = Array.isArray(b.nicknameHistory)
      ? b.nicknameHistory.map((h) => `${h?.nickname || ""}`).join(" | ")
      : "";
    return [
      b.userIdHash || "",
      b.nickname || "",
      b.reason || "",
      at ? cbmFormatDate(at) : "",
      at ? new Date(at).toISOString() : "",
      b.nativeBlocked ? "예" : "아니오",
      hist,
    ];
  }

  document
    .querySelector("[data-cbm-export-json]")
    ?.addEventListener("click", () => {
      if (!cbmBlocks.length) {
        cbmShowUidHint("내보낼 차단 목록이 없습니다.", "error");
        return;
      }
      // 한글 키 객체 배열로 직렬화(원본 구조 대신 사람이 읽기 쉬운 컬럼명).
      const data = cbmBlocks.map((b) => {
        const row = cbmExportRow(b);
        const obj = {};
        CBM_EXPORT_COLUMNS.forEach((k, i) => {
          obj[k] = row[i];
        });
        return obj;
      });
      cbmDownload(
        `치즈플래터-차단목록-${cbmExportStamp()}.json`,
        JSON.stringify(data, null, 2),
        "application/json",
      );
    });

  document
    .querySelector("[data-cbm-export-csv]")
    ?.addEventListener("click", () => {
      if (!cbmBlocks.length) {
        cbmShowUidHint("내보낼 차단 목록이 없습니다.", "error");
        return;
      }
      const csvCell = (v) => {
        const s = String(v == null ? "" : v);
        // 따옴표는 두 번, 특수문자 포함 시 감싸기. CSV 인젝션 방지로 =,+,-,@ 선행은 앞에 '.
        const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
        return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
      };
      const rows = cbmBlocks.map((b) => cbmExportRow(b).map(csvCell).join(","));
      // Excel 한글 깨짐 방지 BOM.
      const text =
        "﻿" + [CBM_EXPORT_COLUMNS.map(csvCell).join(","), ...rows].join("\r\n");
      cbmDownload(
        `치즈플래터-차단목록-${cbmExportStamp()}.csv`,
        text,
        "text/csv;charset=utf-8",
      );
    });

  // 전체 선택(현재 검색으로 보이는 항목 기준).
  cbmSelectAll?.addEventListener("change", () => {
    const q = (cbmSearchInput?.value || "").trim().toLowerCase();
    const visible = cbmBlocks.filter((b) => cbmMatchesQuery(b, q));
    if (cbmSelectAll.checked) {
      visible.forEach((b) => cbmSelected.add(b.userIdHash));
    } else {
      visible.forEach((b) => cbmSelected.delete(b.userIdHash));
    }
    renderCbmList();
  });
  // 선택 해제.
  cbmRemoveSelBtn?.addEventListener("click", () => {
    bulkRemove([...cbmSelected]);
  });
  // 전체 해제(현재 목록 전부) — 커스텀 확인 모달 후 진행.
  cbmRemoveAllBtn?.addEventListener("click", () => {
    if (!cbmBlocks.length) return;
    openCbmConfirm({
      title: "전체 차단 해제",
      body: `차단한 사용자 ${cbmBlocks.length}명을 모두 해제할까요?`,
      confirmLabel: "전체 해제",
      onConfirm: () => bulkRemove(cbmBlocks.map((b) => b.userIdHash)),
    });
  });
  // 다른 탭/페이지에서 차단 추가·해제 시 실시간 반영.
  if (chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes[COMMENT_BLOCK_KEY]) {
        const list = changes[COMMENT_BLOCK_KEY].newValue;
        cbmBlocks = Array.isArray(list) ? list : [];
        renderCbmList();
      }
    });
  }
  loadCbmBlocks();

  // ── 구독 배지 다음 등급까지 남은 기간(구독권 관리 팝업, 전역 기본 ON) ────────
  const SUBSCRIBE_BADGE_PROGRESS_KEY = "cheeseSubscribeBadgeProgress";
  const subscribeBadgeInput = document.querySelector(
    "[data-subscribe-badge-progress]",
  );

  async function loadSubscribeBadgeProgress() {
    let on = true;
    try {
      const data = await cachedStorageGet(SUBSCRIBE_BADGE_PROGRESS_KEY);
      on = data?.[SUBSCRIBE_BADGE_PROGRESS_KEY] !== false; // 미설정/true=사용
    } catch {}
    if (subscribeBadgeInput) subscribeBadgeInput.checked = on;
  }

  subscribeBadgeInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [SUBSCRIBE_BADGE_PROGRESS_KEY]: subscribeBadgeInput.checked,
      });
    } catch {}
  });
  loadSubscribeBadgeProgress();

  // ── 오류 시 자동 새로고침(리방/네트워크·미디어 오류, 기본 OFF) ─────────────
  const AUTO_RELOAD_ON_ERROR_KEY = "cheeseAutoReloadOnError";
  const autoReloadInput = document.querySelector("[data-auto-reload-on-error]");
  async function loadAutoReloadOnError() {
    let on = false; // 기본 꺼짐
    try {
      const data = await cachedStorageGet(AUTO_RELOAD_ON_ERROR_KEY);
      on = data?.[AUTO_RELOAD_ON_ERROR_KEY] === true; // 미설정=꺼짐
    } catch {}
    if (autoReloadInput) autoReloadInput.checked = on;
  }
  autoReloadInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [AUTO_RELOAD_ON_ERROR_KEY]: autoReloadInput.checked,
      });
    } catch {}
  });
  loadAutoReloadOnError();

  // ── 방종 후 뱅온 자동 새로고침(기본 OFF) ───────────────────────────────────
  const AUTO_RELOAD_ON_RELIVE_KEY = "cheeseAutoReloadOnRelive";
  const autoReliveInput = document.querySelector(
    "[data-auto-reload-on-relive]",
  );
  async function loadAutoReloadOnRelive() {
    let on = false; // 기본 꺼짐
    try {
      const data = await cachedStorageGet(AUTO_RELOAD_ON_RELIVE_KEY);
      on = data?.[AUTO_RELOAD_ON_RELIVE_KEY] === true;
    } catch {}
    if (autoReliveInput) autoReliveInput.checked = on;
  }
  autoReliveInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [AUTO_RELOAD_ON_RELIVE_KEY]: autoReliveInput.checked,
      });
    } catch {}
  });
  loadAutoReloadOnRelive();

  // 뱅온 감시 최대 시간(6/12/24시간, 기본 6).
  const AUTO_RELIVE_MAX_HOURS_KEY = "cheeseAutoReliveMaxHours";
  const AUTO_RELIVE_MAX_HOURS_ALLOWED = [6, 12, 24];
  const reliveHoursButtons = Array.from(
    document.querySelectorAll("[data-relive-max-hours]"),
  );
  function reflectReliveHours(h) {
    const v = AUTO_RELIVE_MAX_HOURS_ALLOWED.includes(Number(h)) ? Number(h) : 6;
    reliveHoursButtons.forEach((btn) => {
      const active = Number(btn.dataset.reliveMaxHours) === v;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-checked", String(active));
    });
  }
  async function loadReliveHours() {
    let h = 6;
    try {
      const data = await cachedStorageGet(AUTO_RELIVE_MAX_HOURS_KEY);
      const v = Number(data?.[AUTO_RELIVE_MAX_HOURS_KEY]);
      if (AUTO_RELIVE_MAX_HOURS_ALLOWED.includes(v)) h = v;
    } catch {}
    reflectReliveHours(h);
  }
  reliveHoursButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const h = Number(btn.dataset.reliveMaxHours);
      reflectReliveHours(h);
      try {
        cachedStorageSet({ [AUTO_RELIVE_MAX_HOURS_KEY]: h });
      } catch {}
    });
  });
  loadReliveHours();

  // ── 댓글 타임스탬프 클릭 시 팝오버 동작(닫기/유지/지연, 기본 닫기) ──────────
  const COMMENT_TS_CLICK_ACTION_KEY = "cheeseCommentTimestampClickAction";
  const COMMENT_TS_CLICK_DELAY_KEY = "cheeseCommentTimestampClickDelay";
  const COMMENT_TS_CLICK_ACTIONS = ["close", "keep", "delay"];
  const COMMENT_TS_CLICK_DELAY_DEFAULT = 4;
  const commentTsClickButtons = Array.from(
    document.querySelectorAll("[data-comment-ts-click]"),
  );
  const commentTsDelayRow = document.querySelector(
    "[data-comment-ts-delay-row]",
  );
  const commentTsDelayInput = document.querySelector(
    "[data-comment-ts-click-delay]",
  );
  function clampCommentTsDelay(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return COMMENT_TS_CLICK_DELAY_DEFAULT;
    return Math.min(10, Math.max(1, Math.round(n)));
  }
  function reflectCommentTsClick(action) {
    const v = COMMENT_TS_CLICK_ACTIONS.includes(action) ? action : "close";
    commentTsClickButtons.forEach((btn) => {
      const active = btn.dataset.commentTsClick === v;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-checked", String(active));
    });
    // '지연 닫기'일 때만 지연 시간 입력 행을 보인다.
    if (commentTsDelayRow) commentTsDelayRow.hidden = v !== "delay";
  }
  async function loadCommentTsClick() {
    let action = "close";
    let delay = COMMENT_TS_CLICK_DELAY_DEFAULT;
    try {
      const data = await cachedStorageGet([
        COMMENT_TS_CLICK_ACTION_KEY,
        COMMENT_TS_CLICK_DELAY_KEY,
      ]);
      const a = data?.[COMMENT_TS_CLICK_ACTION_KEY];
      if (COMMENT_TS_CLICK_ACTIONS.includes(a)) action = a;
      if (data?.[COMMENT_TS_CLICK_DELAY_KEY] !== undefined) {
        delay = clampCommentTsDelay(data[COMMENT_TS_CLICK_DELAY_KEY]);
      }
    } catch {}
    reflectCommentTsClick(action);
    if (commentTsDelayInput) commentTsDelayInput.value = String(delay);
  }
  commentTsClickButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const action = btn.dataset.commentTsClick;
      reflectCommentTsClick(action);
      try {
        cachedStorageSet({ [COMMENT_TS_CLICK_ACTION_KEY]: action });
      } catch {}
    });
  });
  if (commentTsDelayInput) {
    const save = () => {
      const v = clampCommentTsDelay(commentTsDelayInput.value);
      commentTsDelayInput.value = String(v); // 범위 밖 입력 보정
      try {
        cachedStorageSet({ [COMMENT_TS_CLICK_DELAY_KEY]: v });
      } catch {}
    };
    commentTsDelayInput.addEventListener("change", save);
    commentTsDelayInput.addEventListener("blur", save);
  }
  loadCommentTsClick();

  // ── 다시보기 내 채팅 기록 클릭 시 팝오버 동작 ─────────────────────────────
  // 기존 설치에서는 댓글 타임스탬프 설정을 한 번 승계한 뒤 독립적으로 저장한다.
  const CHAT_RECAP_PLAYER_BUTTON_HIDDEN_KEY =
    "cheeseChatRecapPlayerButtonHidden";
  const CHAT_RECAP_CLICK_ACTION_KEY = "cheeseChatRecapClickAction";
  const CHAT_RECAP_CLICK_DELAY_KEY = "cheeseChatRecapClickDelay";
  const chatRecapClickButtons = Array.from(
    document.querySelectorAll("[data-chat-recap-click]"),
  );
  const chatRecapDelayRow = document.querySelector(
    "[data-chat-recap-delay-row]",
  );
  const chatRecapDelayInput = document.querySelector(
    "[data-chat-recap-click-delay]",
  );
  const chatRecapPlayerButtonHiddenInput = document.querySelector(
    "[data-chat-recap-player-button-hidden]",
  );
  function reflectChatRecapClick(action) {
    const value = COMMENT_TS_CLICK_ACTIONS.includes(action) ? action : "close";
    chatRecapClickButtons.forEach((button) => {
      const active = button.dataset.chatRecapClick === value;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-checked", String(active));
    });
    if (chatRecapDelayRow) chatRecapDelayRow.hidden = value !== "delay";
  }
  async function loadChatRecapClick() {
    let action = "close";
    let delay = COMMENT_TS_CLICK_DELAY_DEFAULT;
    try {
      const data = await cachedStorageGet([
        CHAT_RECAP_PLAYER_BUTTON_HIDDEN_KEY,
        CHAT_RECAP_CLICK_ACTION_KEY,
        CHAT_RECAP_CLICK_DELAY_KEY,
        COMMENT_TS_CLICK_ACTION_KEY,
        COMMENT_TS_CLICK_DELAY_KEY,
      ]);
      if (chatRecapPlayerButtonHiddenInput) {
        // ⚠ 저장 키는 '숨김'(true=숨김) 그대로고 화면 문구만 '표시'다.
        //   체크 = 표시 = 저장값 false.
        chatRecapPlayerButtonHiddenInput.checked =
          data?.[CHAT_RECAP_PLAYER_BUTTON_HIDDEN_KEY] !== true;
      }
      const storedAction = data?.[CHAT_RECAP_CLICK_ACTION_KEY];
      const legacyAction = data?.[COMMENT_TS_CLICK_ACTION_KEY];
      action = COMMENT_TS_CLICK_ACTIONS.includes(storedAction)
        ? storedAction
        : COMMENT_TS_CLICK_ACTIONS.includes(legacyAction)
          ? legacyAction
          : "close";
      const storedDelay = data?.[CHAT_RECAP_CLICK_DELAY_KEY];
      const legacyDelay = data?.[COMMENT_TS_CLICK_DELAY_KEY];
      delay = clampCommentTsDelay(
        storedDelay !== undefined ? storedDelay : legacyDelay,
      );
      const migration = {};
      if (storedAction === undefined) {
        migration[CHAT_RECAP_CLICK_ACTION_KEY] = action;
      }
      if (storedDelay === undefined) {
        migration[CHAT_RECAP_CLICK_DELAY_KEY] = delay;
      }
      if (Object.keys(migration).length) cachedStorageSet(migration);
    } catch {}
    reflectChatRecapClick(action);
    if (chatRecapDelayInput) chatRecapDelayInput.value = String(delay);
  }
  chatRecapClickButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const action = button.dataset.chatRecapClick;
      reflectChatRecapClick(action);
      cachedStorageSet({ [CHAT_RECAP_CLICK_ACTION_KEY]: action });
    });
  });
  chatRecapPlayerButtonHiddenInput?.addEventListener("change", () => {
    cachedStorageSet({
      // 체크 = 표시 → 저장값(숨김)은 그 반대다.
      [CHAT_RECAP_PLAYER_BUTTON_HIDDEN_KEY]:
        !chatRecapPlayerButtonHiddenInput.checked,
    });
  });
  if (chatRecapDelayInput) {
    const save = () => {
      const value = clampCommentTsDelay(chatRecapDelayInput.value);
      chatRecapDelayInput.value = String(value);
      cachedStorageSet({ [CHAT_RECAP_CLICK_DELAY_KEY]: value });
    };
    chatRecapDelayInput.addEventListener("change", save);
    chatRecapDelayInput.addEventListener("blur", save);
  }
  loadChatRecapClick();

  // ── 메인 진입 시 팔로우로 이동(기본 OFF) ──────────────────────────────────
  const ROOT_TO_FOLLOWING_KEY = "cheeseRootToFollowing";
  const rootToFollowingInput = document.querySelector(
    "[data-root-to-following]",
  );
  async function loadRootToFollowing() {
    let on = false; // 기본 꺼짐
    try {
      const data = await cachedStorageGet(ROOT_TO_FOLLOWING_KEY);
      on = data?.[ROOT_TO_FOLLOWING_KEY] === true;
    } catch {}
    if (rootToFollowingInput) rootToFollowingInput.checked = on;
  }
  rootToFollowingInput?.addEventListener("change", () => {
    try {
      cachedStorageSet({
        [ROOT_TO_FOLLOWING_KEY]: rootToFollowingInput.checked,
      });
    } catch {}
  });
  loadRootToFollowing();

  // 하위: 로고 클릭 시 이동 모드(포함/제외/단독, 기본 제외).
  const ROOT_TO_FOLLOWING_LOGO_KEY = "cheeseRootToFollowingLogoMode";
  const ROOT_LOGO_MODE_ALLOWED = ["include", "exclude", "only"];
  const rootLogoModeButtons = Array.from(
    document.querySelectorAll("[data-root-logo-mode]"),
  );
  function reflectRootLogoMode(mode) {
    const v = ROOT_LOGO_MODE_ALLOWED.includes(mode) ? mode : "exclude";
    rootLogoModeButtons.forEach((btn) => {
      const active = btn.dataset.rootLogoMode === v;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-checked", String(active));
    });
    // '단독'이면 진입 이동을 무시하므로 상위 '메인 진입 시 이동' 토글을 회색 비활성화한다.
    if (rootToFollowingInput) {
      const lock = v === "only";
      rootToFollowingInput.disabled = lock;
      rootToFollowingInput
        .closest(".settings-item")
        ?.classList.toggle("is-locked", lock);
    }
  }
  async function loadRootLogoMode() {
    let mode = "exclude";
    try {
      const data = await cachedStorageGet(ROOT_TO_FOLLOWING_LOGO_KEY);
      const v = data?.[ROOT_TO_FOLLOWING_LOGO_KEY];
      if (ROOT_LOGO_MODE_ALLOWED.includes(v)) mode = v;
    } catch {}
    reflectRootLogoMode(mode);
  }
  rootLogoModeButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const mode = btn.dataset.rootLogoMode;
      reflectRootLogoMode(mode);
      try {
        cachedStorageSet({ [ROOT_TO_FOLLOWING_LOGO_KEY]: mode });
      } catch {}
    });
  });
  loadRootLogoMode();

  // ── 플레이어 하단 버튼 좌/우 배치(버튼별 left|right, 기본 right) ────────────
  // ── 플레이어 하단 버튼 순서·위치(좌/우 그룹 + 드래그 순서) ──────────────────
  const PLAYER_BUTTON_SIDE_KEY = "cheesePlayerButtonSide";
  // 배열 순서 = 기본(초기화) 순서(content.js PLAYER_BUTTON_KEYS 와 같다): 왼쪽 되감기·재생 속도·따라잡기·
  // 앞으로, 오른쪽(샵 뒤) 탭 음소거·스크린샷·댓글 타임스탬프·내 채팅 기록·채팅 활성도·방장·매니저 채팅·
  // 화질 바꾸기·스트림 정보.
  const PLAYER_BTN_KEYS = [
    "rewind",
    "speed",
    "sync",
    "forward",
    "tabMute",
    "screenshot",
    "commentTs",
    "chatRecap",
    "chatGraph",
    "roleChat",
    "abLoop",
    "quality",
    "streamStats",
  ];
  // 오른쪽 그룹에만 놓을 수 있는 버튼. 댓글 타임스탬프·내 채팅 기록·방장·매니저 채팅·채팅 활성도는
  // content.js 가 오른쪽 컨트롤(.pzp-pc__bottom-buttons-right)에 직접 만들어서 왼쪽으로는 옮겨지지 않는다.
  const RIGHT_ONLY_BUTTON_KEYS = ["commentTs", "chatRecap", "roleChat", "chatGraph"];
  const PLAYER_BTN_LABELS = {
    streamStats: "스트림 정보",
    tabMute: "탭 음소거",
    screenshot: "스크린샷",
    speed: "재생 속도",
    commentTs: "댓글 타임스탬프",
    chatRecap: "내 채팅 기록",
    roleChat: "방장·매니저 채팅",
    chatGraph: "채팅 활성도",
    abLoop: "구간 반복",
    rewind: "되감기",
    forward: "앞으로",
    sync: "실시간 따라잡기",
    quality: "화질 바꾸기",
  };
  // 네이티브(이동 불가) 칩: [클래스, 라벨, noAnchor?]. 우리 버튼을 이 칩들 사이로 끼운다.
  // 믹서/필터는 우리 버튼이지만 볼륨 래핑·좌측 고정이라 이동 불가 칩으로만 노출.
  // 오디오 믹서는 noAnchor=true → 표시만 하고 그 뒤로는 드롭 불가(믹서·필터 사이 배치 금지).
  const PLAYER_BTN_NATIVE = {
    left: [
      ["pzp-playback-switch", "재생"],
      ["pzp-pc__volume-control", "볼륨"],
      ["cheese-audio-mixer-control", "오디오 믹서", true],
      ["cheese-video-filter-control", "비디오 필터"],
      ["live_time", "실시간"],
    ],
    right: [
      ["custom__shop-button", "샵"],
      ["custom__clip-button", "클립"],
      ["pzp-pip-button", "PIP"],
      ["pzp-setting-button", "설정"],
      ["pzp-viewmode-button", "넓은 화면"],
      ["pzp-pc__fullscreen-button", "전체 화면"],
    ],
  };
  // '좁을 때 숨김': 플레이어 하단 버튼이 한 줄에 다 들어가지 않을 때, 표시한 버튼을
  // 오른쪽 끝부터 모자란 만큼 숨긴다(content.js compactPlayerBar). 치즈 플래터 버튼만.
  // 믹서·필터는 이동할 수 없는 칩이지만 우리 버튼이라 표시할 수 있다.
  const PLAYER_BUTTON_COMPACT_KEY = "cheesePlayerButtonCompact";
  const PLAYER_COMPACT_NATIVE = {
    "cheese-audio-mixer-control": "audioMixer",
    "cheese-video-filter-control": "videoFilter",
  };
  const PLAYER_COMPACT_KEYS = [...PLAYER_BTN_KEYS, "audioMixer", "videoFilter"];
  // 눈 아이콘 = 좁을 때도 보임(기본). 끄면(눈 가림) '좁을 때 숨김'.
  const PLAYER_COMPACT_SVG = (paths) =>
    `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor"` +
    ` stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  const PLAYER_COMPACT_ICON_SHOWN = PLAYER_COMPACT_SVG(
    `<path d="M2.1 12.3a1 1 0 0 1 0-.6C3.5 7.9 7.4 5 12 5s8.5 2.9 9.9 6.7a1 1 0 0 1 0 .6C20.5 16.1 16.6 19 12 19s-8.5-2.9-9.9-6.7"/>` +
      `<circle cx="12" cy="12" r="3"/>`,
  );
  const PLAYER_COMPACT_ICON_HIDDEN = PLAYER_COMPACT_SVG(
    `<path d="M10.7 5.1A10 10 0 0 1 12 5c4.6 0 8.3 3 9.7 7a10.6 10.6 0 0 1-2.2 3.4"/>` +
      `<path d="M6.6 6.6A10.6 10.6 0 0 0 2.3 12c1.4 4 5.1 7 9.7 7a9.9 9.9 0 0 0 5.4-1.6"/>` +
      `<path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><path d="m2 2 20 20"/>`,
  );
  const buttonOrderRoot = document.querySelector("[data-player-button-order]");
  if (buttonOrderRoot) {
    let compactKeys = new Set();
    // 저장값이 없으면 실시간 따라잡기를 뺀 내 버튼이 기본으로 '좁을 때 숨김'이다(content.js 와 같은
    // 규칙). 눈 아이콘을 한 번 누르면 목록을 저장한다.
    let compactIsDefault = true;
    function defaultCompactKeys() {
      return new Set(PLAYER_BTN_KEYS.filter((k) => k !== "sync"));
    }
    // aria-pressed = '좁을 때도 표시' 가 켜져 있는가(눈 아이콘). 끄면 좁을 때 숨김.
    function compactToggleState(button, compact) {
      const label = button.dataset.compactLabel || "";
      button.setAttribute("aria-pressed", String(!compact));
      button.dataset.compact = String(compact);
      button.title = compact
        ? "좁을 때 숨김 — 누르면 좁아도 표시"
        : "좁아도 표시 — 누르면 좁을 때 숨김";
      button.setAttribute("aria-label", `${label} 좁을 때도 표시`);
      button.innerHTML = compact ? PLAYER_COMPACT_ICON_HIDDEN : PLAYER_COMPACT_ICON_SHOWN;
    }
    function compactToggle(key, label) {
      const compact = compactKeys.has(key);
      return (
        `<button type="button" class="settings-order-compact" data-compact-key="${key}"` +
        ` data-compact-label="${label}" data-compact="${compact}" draggable="false"` +
        ` aria-pressed="${!compact}" aria-label="${label} 좁을 때도 표시"` +
        ` title="${compact ? "좁을 때 숨김 — 누르면 좁아도 표시" : "좁아도 표시 — 누르면 좁을 때 숨김"}">` +
        `${compact ? PLAYER_COMPACT_ICON_HIDDEN : PLAYER_COMPACT_ICON_SHOWN}</button>`
      );
    }
    const listLeft = buttonOrderRoot.querySelector('[data-order-list="left"]');
    const listRight = buttonOrderRoot.querySelector(
      '[data-order-list="right"]',
    );
    // order: { left:[key...], right:[key...] } — 5 key 를 좌/우로 분배 + 상대순서.
    // slot: { key:{grp,after} } — 각 우리 버튼이 붙는 네이티브 앵커.
    let order = { left: [], right: [...PLAYER_BTN_KEYS] }; // 저장값을 읽기 전 자리(아래 toState(null) 로 기본을 채운다)
    let slot = {};
    for (const k of PLAYER_BTN_KEYS) slot[k] = { grp: "right", after: "START" };

    // 그룹의 '앵커로 쓸 수 있는' 네이티브 클래스 화이트리스트(noAnchor 칩 제외).
    function nativeClasses(grp) {
      return PLAYER_BTN_NATIVE[grp].filter((n) => !n[2]).map((n) => n[0]);
    }

    // 구형 seek(되감기+앞으로 통합) key 를 rewind/forward 로 확장.
    function migrateSeek(v) {
      if (!v || typeof v !== "object") return v;
      const out = { ...v };
      const clone = (obj, dup) => {
        const o = { ...obj };
        if (o.seek !== undefined) {
          if (o.rewind === undefined) o.rewind = dup(o.seek);
          if (o.forward === undefined) o.forward = dup(o.seek);
          delete o.seek;
        }
        return o;
      };
      const srcSide = v.side && typeof v.side === "object" ? v.side : null;
      out.side = srcSide ? clone(srcSide, (x) => x) : clone(v, (x) => x);
      if (v.slot && typeof v.slot === "object")
        out.slot = clone(v.slot, (x) =>
          x && typeof x === "object" ? { ...x } : x,
        );
      if (v.order && typeof v.order === "object") {
        const ord = {};
        for (const grp of ["left", "right"]) {
          const arr = Array.isArray(v.order[grp]) ? v.order[grp] : [];
          ord[grp] = arr.flatMap((k) =>
            k === "seek" ? ["rewind", "forward"] : [k],
          );
        }
        out.order = ord;
      }
      return out;
    }

    // 저장값(확장 {side,order,slot} 또는 구형 side-only)을 order/slot 으로 정규화.
    // 기본: 되감기·재생 속도·실시간 따라잡기·앞으로는 재생과 볼륨 사이, 나머지는 오른쪽(content.js 와
    // 같다). 저장값이 있으면(옮긴 적 있음) 저장값에 없는 이 넷은 예전 기본(오른쪽·샵 뒤)을 쓴다.
    const PLAYER_BTN_SEEK_KEYS = ["rewind", "speed", "sync", "forward"];
    function toState(savedRaw) {
      const saved = migrateSeek(savedRaw);
      const side = {};
      for (const k of PLAYER_BTN_KEYS) side[k] = PLAYER_BTN_SEEK_KEYS.includes(k) ? "left" : "right";
      const srcSide =
        saved && typeof saved === "object"
          ? saved.side && typeof saved.side === "object"
            ? saved.side
            : saved
          : null;
      if (srcSide) {
        for (const k of PLAYER_BTN_SEEK_KEYS) {
          if (srcSide[k] !== "left" && srcSide[k] !== "right") side[k] = "right";
        }
        for (const k of PLAYER_BTN_KEYS) {
          if (srcSide[k] === "left" || srcSide[k] === "right")
            side[k] = srcSide[k];
        }
      }
      // ⚠ 오른쪽 전용 버튼은 저장값이 left 여도 되돌린다. 예전 설정이나 불러온
      //   파일에 left 가 들어 있어도 실제 배치는 오른쪽이므로 표시를 맞춘다.
      for (const k of RIGHT_ONLY_BUTTON_KEYS) {
        if (PLAYER_BTN_KEYS.includes(k)) side[k] = "right";
      }
      const savedOrder =
        saved && typeof saved === "object" ? saved.order : null;
      const outOrder = { left: [], right: [] };
      for (const grp of ["left", "right"]) {
        const wanted = PLAYER_BTN_KEYS.filter((k) => side[k] === grp);
        const arr =
          savedOrder && Array.isArray(savedOrder[grp]) ? savedOrder[grp] : [];
        const seen = new Set();
        for (const k of arr) {
          if (wanted.includes(k) && !seen.has(k)) {
            outOrder[grp].push(k);
            seen.add(k);
          }
        }
        // 저장 뒤에 생긴 버튼은 기본 순서에서 바로 뒤 버튼 앞에 끼운다(content.js 와 같다: 구간 반복 → 화질 바꾸기 앞).
        for (const k of wanted) {
          if (seen.has(k)) continue;
          const next = arr.length ? PLAYER_BTN_KEYS.slice(PLAYER_BTN_KEYS.indexOf(k) + 1).find((key) => seen.has(key)) : null;
          if (next) outOrder[grp].splice(outOrder[grp].indexOf(next), 0, k);
          else outOrder[grp].push(k);
          seen.add(k);
        }
      }
      // slot: 저장값 우선, 없거나 앵커가 그룹 허용 밖이면 기본(우측=샵 뒤, 좌측=START).
      const savedSlot = saved && typeof saved === "object" ? saved.slot : null;
      const outSlot = {};
      for (const k of PLAYER_BTN_KEYS) {
        const grp = side[k] === "left" ? "left" : "right";
        let after = grp === "right"
          ? "custom__shop-button"
          : PLAYER_BTN_SEEK_KEYS.includes(k) && !srcSide ? "pzp-playback-switch" : "START";
        const sv =
          savedSlot && typeof savedSlot === "object" ? savedSlot[k] : null;
        if (sv && typeof sv === "object" && typeof sv.after === "string") {
          if (sv.after === "START" || nativeClasses(grp).includes(sv.after))
            after = sv.after;
        }
        if (after !== "START" && !nativeClasses(grp).includes(after))
          after = "START";
        outSlot[k] = { grp, after };
      }
      // 저장 뒤에 생긴 버튼은 끼운 자리 뒤 버튼과 같은 자리(slot)에 둔다(content.js 와 같다).
      for (const grp of ["left", "right"]) {
        const arr = savedOrder && Array.isArray(savedOrder[grp]) ? savedOrder[grp] : [];
        if (!arr.length) continue;
        outOrder[grp].forEach((k, index) => {
          if (arr.includes(k) || savedSlot?.[k]) return;
          const next = outOrder[grp].slice(index + 1).find((key) => arr.includes(key));
          if (next && outSlot[next]?.grp === grp) outSlot[k] = { ...outSlot[next] };
        });
      }
      return { order: outOrder, slot: outSlot };
    }

    // 다시보기에서만 나타나는 버튼은 라이브 버튼과 배경색을 달리한다.
    const VOD_ONLY_KEYS = new Set(["speed", "commentTs", "chatRecap", "roleChat", "chatGraph", "abLoop"]);

    function makeItem(key) {
      const li = document.createElement("li");
      li.className = "settings-order-item";
      if (VOD_ONLY_KEYS.has(key)) li.classList.add("settings-order-vod");
      li.draggable = true;
      li.dataset.btnKey = key;
      li.classList.toggle("is-compact", compactKeys.has(key));
      li.innerHTML =
        `<span class="settings-order-grip" aria-hidden="true">⠿</span>` +
        `<span class="settings-order-label">${PLAYER_BTN_LABELS[key]}</span>` +
        compactToggle(key, PLAYER_BTN_LABELS[key]);
      return li;
    }

    // 네이티브 고정 칩(이동 불가). noAnchor 면 표시만 하고 앵커로 쓰지 않는다
    // (data-native-anchor 미부여 → saveFromDom 이 앵커로 인식하지 않음).
    function makeNativeChip(cls, label, noAnchor) {
      const li = document.createElement("li");
      li.className = "settings-order-item settings-order-native";
      li.draggable = false;
      if (noAnchor) li.dataset.nativeNoanchor = cls;
      else li.dataset.nativeAnchor = cls;
      li.setAttribute("aria-disabled", "true");
      li.innerHTML = `<span class="settings-order-label">${label}</span>`;
      const compactKey = PLAYER_COMPACT_NATIVE[cls];
      if (compactKey) {
        li.classList.toggle("is-compact", compactKeys.has(compactKey));
        li.insertAdjacentHTML("beforeend", compactToggle(compactKey, label));
      }
      return li;
    }

    // 목록 구성: START 위치의 우리 버튼 → [네이티브 칩 → 그 칩 뒤의 우리 버튼]* 순서.
    // noAnchor 칩(믹서) 뒤엔 우리 버튼을 배치하지 않는다(그런 slot 은 정규화에서 배제됨).
    function renderList(ul, grp) {
      ul.innerHTML = "";
      const appendKeysAfter = (anchor) => {
        for (const k of order[grp]) {
          if (slot[k] && slot[k].after === anchor) ul.appendChild(makeItem(k));
        }
      };
      appendKeysAfter("START"); // START 앵커(그룹 맨 앞)에 붙은 우리 버튼
      for (const [cls, label, noAnchor] of PLAYER_BTN_NATIVE[grp]) {
        ul.appendChild(makeNativeChip(cls, label, noAnchor));
        if (!noAnchor) appendKeysAfter(cls);
      }
    }

    function render() {
      if (compactIsDefault) compactKeys = defaultCompactKeys();
      renderList(listLeft, "left");
      renderList(listRight, "right");
    }

    // 현재 DOM 순서를 읽어 order/slot 으로 반영 후 저장. 각 우리 버튼의 앵커 =
    // 그 위(앞)에 마지막으로 등장한 네이티브 칩(없으면 START). side 는 그룹에서 유도.
    function saveFromDom() {
      const side = {};
      const newOrder = { left: [], right: [] };
      const newSlot = {};
      for (const grp of ["left", "right"]) {
        const ul = grp === "left" ? listLeft : listRight;
        let lastAnchor = "START";
        for (const li of Array.from(ul.children)) {
          if (li.dataset.nativeAnchor) {
            lastAnchor = li.dataset.nativeAnchor;
            continue;
          }
          const key = li.dataset.btnKey;
          if (!key || !PLAYER_BTN_KEYS.includes(key)) continue;
          newOrder[grp].push(key);
          side[key] = grp;
          newSlot[key] = { grp, after: lastAnchor };
        }
      }
      // 누락 방지(이론상 없음): 5 key 를 모두 채운다.
      for (const k of PLAYER_BTN_KEYS) {
        if (!side[k]) {
          side[k] = "right";
          newOrder.right.push(k);
          newSlot[k] = { grp: "right", after: "START" };
        }
      }
      order = newOrder;
      slot = newSlot;
      try {
        cachedStorageSet({
          [PLAYER_BUTTON_SIDE_KEY]: { side, order, slot },
        });
      } catch {}
    }

    // ── HTML5 드래그: 목록 내 재정렬 + 좌↔우 이동 ──
    let dragEl = null;
    buttonOrderRoot.addEventListener("dragstart", (e) => {
      const li = e.target.closest?.(".settings-order-item");
      // 네이티브 고정 칩은 드래그 불가(우리 버튼만 이동).
      if (!li || li.dataset.nativeAnchor) {
        e.preventDefault?.();
        return;
      }
      dragEl = li;
      li.classList.add("is-dragging");
      try {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", li.dataset.btnKey);
      } catch {}
    });
    buttonOrderRoot.addEventListener("dragend", () => {
      const dragging = !!dragEl;
      dragEl?.classList.remove("is-dragging");
      dragEl = null;
      buttonOrderRoot
        .querySelectorAll(".is-drop-over")
        .forEach((el) => el.classList.remove("is-drop-over"));
      // ⚠ drop 만으로는 부족하다. dragover 가 DOM 을 실시간으로 옮기므로 목록은 이미
      // 새 순서인데, 항목 사이 여백이나 목록 밖에서 놓으면 drop 이 발생하지 않아
      // 저장만 건너뛴다(화면과 저장값 불일치). dragend 는 항상 발생한다.
      if (dragging) saveFromDom();
    });
    // 드롭 지점(항목 위/아래 또는 빈 목록) 계산해 미리 삽입 위치를 잡는다.
    // 오디오 믹서·비디오 필터는 '한 묶음'이라 그 사이에는 놓을 수 없다: 삽입 후보가
    // 묶음 사이(=필터 칩 앞)면 묶음 앞(믹서 칩 앞)으로 스냅한다.
    // 오른쪽 전용 버튼(RIGHT_ONLY_BUTTON_KEYS)은 왼쪽으로 옮겨도 실제로는 옮겨지지 않는다
    // → UI 에서 아예 막아 표시와 실제를 맞춘다.
    const RIGHT_ONLY_KEYS = new Set(RIGHT_ONLY_BUTTON_KEYS);
    const isRightOnly = (el) => RIGHT_ONLY_KEYS.has(el?.dataset?.btnKey);

    function dragOverList(ul, e) {
      e.preventDefault();
      if (!dragEl) return;
      // 왼쪽 목록에는 받지 않는다(드롭 자체를 무시 → 원래 자리에 남는다).
      if (ul === listLeft && isRightOnly(dragEl)) {
        e.dataTransfer && (e.dataTransfer.dropEffect = "none");
        return;
      }
      let after = getDragAfterElement(ul, e.clientY);
      after = snapPastMixerFilter(ul, after);
      after = snapAfterPlayback(ul, after);
      // ⚠ 자리가 그대로면 옮기지 않는다. dragover 는 끌 때마다 계속 오는데, 같은 자리에 다시 넣어도 떼었다 붙이는
      //   것이라 그때마다 다시 그려 끌기가 버벅였다.
      if (after === dragEl) return;
      if (dragEl.parentElement === ul && dragEl.nextElementSibling === after) return;
      if (after == null) ul.appendChild(dragEl);
      else ul.insertBefore(dragEl, after);
    }
    // 재생 버튼 앞에는 놓을 수 없다(재생 앞은 무한 깜빡임 위험으로 런타임에서 볼륨/필터
    // 뒤로 강제되므로, UI 도 재생 칩 위 드롭을 막아 표시와 실제 배치를 일치시킨다).
    // 삽입 후보 after 가 '재생 칩'(=재생 앞에 놓임)이면 재생 칩 다음으로 밀어낸다.
    function snapAfterPlayback(ul, after) {
      if (!after || !after.dataset) return after;
      if (after.dataset.nativeAnchor !== "pzp-playback-switch") return after;
      let next = after.nextElementSibling;
      if (next === dragEl) next = next.nextElementSibling;
      return next; // 재생 칩 '뒤'로. next 가 null 이면 append(재생 바로 뒤).
    }
    // 삽입 후보 anchor 가 '비디오 필터 칩 바로 앞'(=믹서·필터 사이)이면, 그 묶음 앞
    // (오디오 믹서 칩)으로 당겨 사이 삽입을 막는다. dragEl 자신은 건너뛰고 판정.
    function snapPastMixerFilter(ul, after) {
      if (!after || !after.dataset) return after;
      if (after.dataset.nativeAnchor !== "cheese-video-filter-control")
        return after;
      // 필터 칩의 직전 형제(드래그 중인 dragEl 은 건너뜀)가 믹서 칩이면 사이로 판정.
      let prev = after.previousElementSibling;
      if (prev === dragEl) prev = prev.previousElementSibling;
      const prevIsMixer =
        prev &&
        prev.dataset &&
        prev.dataset.nativeNoanchor === "cheese-audio-mixer-control";
      // 믹서 칩 앞으로 스냅(dragEl 이 믹서와 필터 사이면 믹서 앞으로 이동).
      return prevIsMixer ? prev : after;
    }
    function getDragAfterElement(ul, y) {
      const items = [
        ...ul.querySelectorAll(".settings-order-item:not(.is-dragging)"),
      ];
      let closest = { offset: -Infinity, el: null };
      for (const child of items) {
        const box = child.getBoundingClientRect();
        const offset = y - box.top - box.height / 2;
        if (offset < 0 && offset > closest.offset)
          closest = { offset, el: child };
      }
      return closest.el;
    }
    [listLeft, listRight].forEach((ul) => {
      ul.addEventListener("dragover", (e) => dragOverList(ul, e));
      ul.addEventListener("drop", (e) => {
        e.preventDefault(); // 저장은 dragend 에서 일괄 처리한다(위 주석 참고)
      });
    });

    // 위치 초기화: 기본값(되감기·따라잡기·앞으로는 재생 뒤, 나머지는 오른쪽 샵 뒤)으로 되돌리고 저장·재렌더.
    const resetBtn = buttonOrderRoot.parentElement?.querySelector(
      "[data-player-button-reset]",
    );
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        const st = toState(null); // 기본 order/slot
        order = st.order;
        slot = st.slot;
        const side = {};
        for (const k of PLAYER_BTN_KEYS)
          side[k] = slot[k] && slot[k].grp === "left" ? "left" : "right";
        try {
          cachedStorageSet({ [PLAYER_BUTTON_SIDE_KEY]: { side, order, slot } });
        } catch {}
        render();
      });
    }

    // 칩 안의 눈 아이콘: 끄면 '좁을 때 숨김', 다시 켜면 좁아도 표시.
    buttonOrderRoot.addEventListener("click", (e) => {
      const toggle = e.target.closest?.("[data-compact-key]");
      if (!toggle) return;
      e.preventDefault();
      const key = toggle.dataset.compactKey;
      if (!PLAYER_COMPACT_KEYS.includes(key)) return;
      compactIsDefault = false;
      if (compactKeys.has(key)) compactKeys.delete(key);
      else compactKeys.add(key);
      const compact = compactKeys.has(key);
      compactToggleState(toggle, compact);
      toggle.closest(".settings-order-item")?.classList.toggle("is-compact", compact);
      try {
        cachedStorageSet({
          [PLAYER_BUTTON_COMPACT_KEY]: PLAYER_COMPACT_KEYS.filter((k) => compactKeys.has(k)),
        });
      } catch {}
    });

    // 초기 로드.
    (async () => {
      try {
        const d = await cachedStorageGet(PLAYER_BUTTON_SIDE_KEY);
        const st = toState(d?.[PLAYER_BUTTON_SIDE_KEY]);
        order = st.order;
        slot = st.slot;
      } catch {}
      try {
        const c = await cachedStorageGet(PLAYER_BUTTON_COMPACT_KEY);
        const saved = c?.[PLAYER_BUTTON_COMPACT_KEY];
        compactIsDefault = !Array.isArray(saved);
        if (!compactIsDefault) {
          compactKeys = new Set(PLAYER_COMPACT_KEYS.filter((k) => saved.includes(k)));
        }
      } catch {}
      render();
    })();
  }

  // ── 카페 클립 인라인 재생(네이버 카페, 기본 ON) ───────────────────────────
  const CAFE_NOW_KEY = "cheeseCafeNow";
  const CAFE_NOW_AUTOPLAY_KEY = "cheeseCafeNowAutoplay";
  const CAFE_NOW_AUTOPLAY_MUTED_KEY = "cheeseCafeNowAutoplayMuted";
  const cafeNowInput = document.querySelector("[data-cafe-now]");
  const cafeNowAutoplayInput = document.querySelector(
    "[data-cafe-now-autoplay]",
  );
  const cafeNowAutoplayRow = cafeNowAutoplayInput?.closest(".settings-item");
  const cafeNowAutoplayMutedInput = document.querySelector(
    "[data-cafe-now-autoplay-muted]",
  );
  const cafeNowAutoplayMutedRow =
    cafeNowAutoplayMutedInput?.closest(".settings-item");
  const reflectCafeNowAutoplayAvailability = () => {
    const enabled = cafeNowInput?.checked === true;
    if (cafeNowAutoplayInput) cafeNowAutoplayInput.disabled = !enabled;
    cafeNowAutoplayRow?.classList.toggle("is-locked", !enabled);
    const autoplayEnabled = enabled && cafeNowAutoplayInput?.checked === true;
    if (cafeNowAutoplayMutedInput) {
      cafeNowAutoplayMutedInput.disabled = !autoplayEnabled;
    }
    cafeNowAutoplayMutedRow?.classList.toggle("is-locked", !autoplayEnabled);
  };
  if (cafeNowInput) {
    (async () => {
      let on = true; // 기본 ON
      let autoplay = false; // 소리·트래픽이 발생할 수 있어 기본 OFF
      let autoplayMuted = true;
      try {
        const d = await cachedStorageGet([
          CAFE_NOW_KEY,
          CAFE_NOW_AUTOPLAY_KEY,
          CAFE_NOW_AUTOPLAY_MUTED_KEY,
        ]);
        on = d?.[CAFE_NOW_KEY] !== false; // 미설정/true=사용
        autoplay = d?.[CAFE_NOW_AUTOPLAY_KEY] === true;
        autoplayMuted = d?.[CAFE_NOW_AUTOPLAY_MUTED_KEY] !== false;
      } catch {}
      cafeNowInput.checked = on;
      if (cafeNowAutoplayInput) cafeNowAutoplayInput.checked = autoplay;
      if (cafeNowAutoplayMutedInput) {
        cafeNowAutoplayMutedInput.checked = autoplayMuted;
      }
      reflectCafeNowAutoplayAvailability();
    })();
    cafeNowInput.addEventListener("change", () => {
      try {
        cachedStorageSet({ [CAFE_NOW_KEY]: cafeNowInput.checked });
      } catch {}
      reflectCafeNowAutoplayAvailability();
    });
    cafeNowAutoplayInput?.addEventListener("change", () => {
      try {
        cachedStorageSet({
          [CAFE_NOW_AUTOPLAY_KEY]: cafeNowAutoplayInput.checked,
        });
      } catch {}
      reflectCafeNowAutoplayAvailability();
    });
    cafeNowAutoplayMutedInput?.addEventListener("change", () => {
      try {
        cachedStorageSet({
          [CAFE_NOW_AUTOPLAY_MUTED_KEY]: cafeNowAutoplayMutedInput.checked,
        });
      } catch {}
    });
  }

  // ── 통나무 파워 지우개(game.naver.com 통나무파워 관리, 기본 ON) ───────────────
  const LOG_ERASER_KEY = "cheeseLogPowerEraser";
  const logEraserInput = document.querySelector("[data-log-eraser]");
  if (logEraserInput) {
    (async () => {
      let on = true; // 기본 ON
      try {
        const d = await cachedStorageGet(LOG_ERASER_KEY);
        on = d?.[LOG_ERASER_KEY] !== false; // 미설정/true=사용
      } catch {}
      logEraserInput.checked = on;
    })();
    logEraserInput.addEventListener("change", () => {
      try {
        cachedStorageSet({ [LOG_ERASER_KEY]: logEraserInput.checked });
      } catch {}
    });
  }

  // ── 다시보기 자동 재생 사용 설정 끄기(체크=끄기, 기본 OFF) ──────────────────
  const VOD_AUTOPLAY_OFF_KEY = "cheeseVodAutoplayOff";
  const vodAutoplayOffInput = document.querySelector("[data-vod-autoplay-off]");
  if (vodAutoplayOffInput) {
    (async () => {
      let on = false; // 기본 OFF
      try {
        const d = await cachedStorageGet(VOD_AUTOPLAY_OFF_KEY);
        on = d?.[VOD_AUTOPLAY_OFF_KEY] === true;
      } catch {}
      vodAutoplayOffInput.checked = on;
    })();
    vodAutoplayOffInput.addEventListener("change", () => {
      try {
        cachedStorageSet({
          [VOD_AUTOPLAY_OFF_KEY]: vodAutoplayOffInput.checked,
        });
      } catch {}
    });
  }

  // ── 실시간 따라잡기 민감도 프리셋(low/normal/high/custom) ──────────────────
  const SYNC_PRESET_KEY = "cheeseSyncPreset";
  const SYNC_CUSTOM_KEY = "cheeseSyncCustom"; // {enable, target}
  const SYNC_CUSTOM_DEFAULT = { enable: 3, target: 2 };
  const syncButtons = Array.from(
    document.querySelectorAll("[data-sync-preset]"),
  );
  const syncCustomRow = document.getElementById("syncCustomRow");
  const syncCustomEnable = document.getElementById("syncCustomEnable");
  const syncCustomTarget = document.getElementById("syncCustomTarget");

  const clamp = (n, min, max, fallback) => {
    const v = Number(n);
    if (!Number.isFinite(v)) return fallback;
    return Math.min(max, Math.max(min, v));
  };

  function reflectSyncPreset(value) {
    const preset =
      value === "low" ||
      value === "normal" ||
      value === "high" ||
      value === "custom"
        ? value
        : "normal";
    syncButtons.forEach((btn) => {
      const active = btn.dataset.syncPreset === preset;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-checked", String(active));
    });
    if (syncCustomRow) syncCustomRow.hidden = preset !== "custom";
  }

  // 커스텀 입력값을 정규화(목표 1~20, 시작 2~30, 시작 > 목표)하고 저장.
  function saveSyncCustom() {
    let target = clamp(
      syncCustomTarget?.value,
      1,
      20,
      SYNC_CUSTOM_DEFAULT.target,
    );
    let enable = clamp(
      syncCustomEnable?.value,
      2,
      30,
      SYNC_CUSTOM_DEFAULT.enable,
    );
    if (enable <= target) enable = Math.min(30, target + 0.5);
    if (syncCustomTarget) syncCustomTarget.value = String(target);
    if (syncCustomEnable) syncCustomEnable.value = String(enable);
    try {
      cachedStorageSet({ [SYNC_CUSTOM_KEY]: { enable, target } });
    } catch {}
  }

  async function loadSyncPreset() {
    let value = "normal";
    let custom = { ...SYNC_CUSTOM_DEFAULT };
    try {
      const data = await cachedStorageGet([SYNC_PRESET_KEY, SYNC_CUSTOM_KEY]);
      if (data?.[SYNC_PRESET_KEY]) value = data[SYNC_PRESET_KEY];
      const c = data?.[SYNC_CUSTOM_KEY];
      if (c && typeof c === "object") {
        custom = {
          enable: clamp(c.enable, 2, 30, SYNC_CUSTOM_DEFAULT.enable),
          target: clamp(c.target, 1, 20, SYNC_CUSTOM_DEFAULT.target),
        };
      }
    } catch {}
    if (syncCustomEnable) syncCustomEnable.value = String(custom.enable);
    if (syncCustomTarget) syncCustomTarget.value = String(custom.target);
    reflectSyncPreset(value);
  }

  syncButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const value = btn.dataset.syncPreset;
      reflectSyncPreset(value);
      try {
        cachedStorageSet({ [SYNC_PRESET_KEY]: value });
      } catch {}
      // 커스텀 선택 시 현재 입력값도 함께 저장(이전 값이 없으면 기본값 기록).
      if (value === "custom") saveSyncCustom();
    });
  });
  // 커스텀 입력 변경은 즉시 정규화 후 저장(blur/change 시).
  [syncCustomEnable, syncCustomTarget].forEach((el) =>
    el?.addEventListener("change", saveSyncCustom),
  );
  loadSyncPreset();

  // ── 따라잡기 배속(1.2/1.5/2/3, 기본 1.5) ──────────────────────────────────
  // ── 따라잡기 방식(배속 / 즉시 라이브로 이동) ───────────────────────────────
  // 따라잡기 방식은 배속과 라이브 엣지 즉시 이동을 지원한다.
  const SYNC_MODE_KEY = "cheeseSyncMode";
  const SYNC_MODE_ALLOWED = ["rate", "jump"];
  const syncModeButtons = Array.from(
    document.querySelectorAll("[data-sync-mode]"),
  );
  const syncRateRow = document.getElementById("syncRateRow");
  function reflectSyncMode(v) {
    const val = SYNC_MODE_ALLOWED.includes(String(v)) ? String(v) : "rate";
    syncModeButtons.forEach((btn) => {
      const active = btn.dataset.syncMode === val;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-checked", String(active));
    });
    // 즉시 이동 모드에서는 배속 값이 쓰이지 않으므로 배속 설정을 가린다.
    if (syncRateRow) syncRateRow.hidden = val === "jump";
  }
  (async () => {
    let v = "rate";
    try {
      const d = await cachedStorageGet(SYNC_MODE_KEY);
      if (SYNC_MODE_ALLOWED.includes(String(d?.[SYNC_MODE_KEY])))
        v = String(d[SYNC_MODE_KEY]);
    } catch {}
    reflectSyncMode(v);
  })();
  syncModeButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const v = btn.dataset.syncMode;
      reflectSyncMode(v);
      try {
        cachedStorageSet({ [SYNC_MODE_KEY]: v });
      } catch {}
    });
  });

  // ── 지연이 클 때: 배속 범위(끔·버튼만·버튼과 자동, 기본 끔) + 즉시 이동 기준(6~60초, 기본 12) ──
  const SYNC_LONG_RATE_KEY = "cheeseSyncLongRate";
  const SYNC_JUMP_LATENCY_KEY = "cheeseSyncJumpLatency";
  const SYNC_LONG_RATE_ALLOWED = ["off", "manual", "all"];
  const syncLongRateButtons = Array.from(
    document.querySelectorAll("[data-sync-long-rate]"),
  );
  const syncJumpLatencyInput = document.getElementById("syncJumpLatency");
  function reflectSyncLongRate(v) {
    const val = SYNC_LONG_RATE_ALLOWED.includes(v) ? v : "off";
    syncLongRateButtons.forEach((btn) => {
      const active = btn.dataset.syncLongRate === val;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-checked", String(active));
    });
  }
  const normalizeJumpLatency = (v) => Math.round(clamp(v, 6, 60, 12));
  (async () => {
    try {
      const d = await cachedStorageGet([SYNC_LONG_RATE_KEY, SYNC_JUMP_LATENCY_KEY]);
      reflectSyncLongRate(d?.[SYNC_LONG_RATE_KEY]);
      if (syncJumpLatencyInput)
        syncJumpLatencyInput.value = String(normalizeJumpLatency(d?.[SYNC_JUMP_LATENCY_KEY]));
    } catch {
      reflectSyncLongRate("off");
    }
  })();
  syncLongRateButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const v = btn.dataset.syncLongRate;
      reflectSyncLongRate(v);
      try {
        cachedStorageSet({ [SYNC_LONG_RATE_KEY]: v });
      } catch {}
    });
  });
  syncJumpLatencyInput?.addEventListener("change", () => {
    const v = normalizeJumpLatency(syncJumpLatencyInput.value);
    syncJumpLatencyInput.value = String(v);
    try {
      cachedStorageSet({ [SYNC_JUMP_LATENCY_KEY]: v });
    } catch {}
  });

  const SYNC_RATE_KEY = "cheeseSyncRate";
  const SYNC_RATE_ALLOWED = ["1.2", "1.5", "2", "3"];
  const syncRateButtons = Array.from(
    document.querySelectorAll("[data-sync-rate]"),
  );
  function reflectSyncRate(v) {
    const val = SYNC_RATE_ALLOWED.includes(String(v)) ? String(v) : "1.5";
    syncRateButtons.forEach((btn) => {
      const active = btn.dataset.syncRate === val;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-checked", String(active));
    });
  }
  (async () => {
    let v = "1.5";
    try {
      const d = await cachedStorageGet(SYNC_RATE_KEY);
      if (SYNC_RATE_ALLOWED.includes(String(d?.[SYNC_RATE_KEY])))
        v = String(d[SYNC_RATE_KEY]);
    } catch {}
    reflectSyncRate(v);
  })();
  syncRateButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const v = btn.dataset.syncRate;
      reflectSyncRate(v);
      try {
        cachedStorageSet({ [SYNC_RATE_KEY]: Number(v) });
      } catch {}
    });
  });

  // ── 자동 따라잡기 쿨다운(사용/끔 + 커스텀 base/max 초) ─────────────────────
  const SYNC_CD_ENABLED_KEY = "cheeseSyncCooldownEnabled";
  const SYNC_CD_CUSTOM_KEY = "cheeseSyncCooldownCustom";
  const SYNC_CD_DEFAULT = { base: 15, max: 120 };
  const syncCdButtons = Array.from(
    document.querySelectorAll("[data-sync-cooldown]"),
  );
  const syncCdRow = document.getElementById("syncCooldownRow");
  const syncCdBase = document.getElementById("syncCooldownBase");
  const syncCdMax = document.getElementById("syncCooldownMax");
  function reflectSyncCooldown(enabled) {
    const on = enabled !== false;
    syncCdButtons.forEach((btn) => {
      const active = (btn.dataset.syncCooldown === "on") === on;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-checked", String(active));
    });
    // 끔이면 커스텀 값 입력은 의미 없으니 흐리게(숨기지 않고 비활성).
    if (syncCdRow) syncCdRow.style.opacity = on ? "" : "0.4";
    [syncCdBase, syncCdMax].forEach((el) => {
      if (el) el.disabled = !on;
    });
  }
  function saveSyncCooldownCustom() {
    let base = clamp(syncCdBase?.value, 5, 120, SYNC_CD_DEFAULT.base);
    let max = clamp(syncCdMax?.value, 5, 600, SYNC_CD_DEFAULT.max);
    base = Math.round(base);
    max = Math.round(max);
    if (max < base) max = base;
    if (syncCdBase) syncCdBase.value = String(base);
    if (syncCdMax) syncCdMax.value = String(max);
    try {
      cachedStorageSet({ [SYNC_CD_CUSTOM_KEY]: { base, max } });
    } catch {}
  }
  (async () => {
    let enabled = true;
    let custom = { ...SYNC_CD_DEFAULT };
    try {
      const d = await cachedStorageGet([
        SYNC_CD_ENABLED_KEY,
        SYNC_CD_CUSTOM_KEY,
      ]);
      enabled = d?.[SYNC_CD_ENABLED_KEY] !== false;
      const c = d?.[SYNC_CD_CUSTOM_KEY];
      if (c && typeof c === "object") {
        custom = {
          base: Math.round(clamp(c.base, 5, 120, SYNC_CD_DEFAULT.base)),
          max: Math.round(clamp(c.max, 5, 600, SYNC_CD_DEFAULT.max)),
        };
        if (custom.max < custom.base) custom.max = custom.base;
      }
    } catch {}
    if (syncCdBase) syncCdBase.value = String(custom.base);
    if (syncCdMax) syncCdMax.value = String(custom.max);
    reflectSyncCooldown(enabled);
  })();
  syncCdButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const on = btn.dataset.syncCooldown === "on";
      reflectSyncCooldown(on);
      try {
        cachedStorageSet({ [SYNC_CD_ENABLED_KEY]: on });
      } catch {}
    });
  });
  [syncCdBase, syncCdMax].forEach((el) =>
    el?.addEventListener("change", saveSyncCooldownCustom),
  );

  // ── 사이드바 멀티뷰 바로가기 위치 + 맨 위 메뉴 순서 ───────────────────────────
  // 순서는 content.js·sidebarEarlyHide.js 와 같은 id 목록이다. 멀티뷰는 맨 위 메뉴에 둘 때만 목록에 보이고,
  // 보이지 않을 때 순서를 바꿔도 멀티뷰의 자리(앞 항목 기준)는 그대로 둔다.
  const SIDEBAR_MV_POSITION_KEY = "cheeseSidebarMultiviewPosition";
  const SIDEBAR_TOP_MENU_ORDER_KEY = "cheeseSidebarTopMenuOrder";
  const SIDEBAR_TOP_MENU = [
    ["lives", "전체 방송", "sbLives"],
    ["clips", "인기 클립", "sbClips"],
    ["category", "카테고리", "sbCategory"],
    ["schedule", "편성표", "sbSchedule"],
    ["following", "팔로잉", "sbFollowing"],
    ["cheezefarm", "치즈팜", "sbCheezefarm"],
    ["multiview", "멀티뷰", "sbMultiview"],
  ];
  const SIDEBAR_TOP_MENU_IDS = SIDEBAR_TOP_MENU.map(([id]) => id);
  const normalizeSidebarTopMenuOrder = (value) => {
    const list = Array.isArray(value)
      ? value.filter(
          (id, index) =>
            SIDEBAR_TOP_MENU_IDS.includes(id) && value.indexOf(id) === index,
        )
      : [];
    return [...list, ...SIDEBAR_TOP_MENU_IDS.filter((id) => !list.includes(id))];
  };
  const sidebarMvPositionButtons = Array.from(
    document.querySelectorAll("[data-sidebar-multiview-position-value]"),
  );
  const sidebarTopMenuList = document.querySelector(
    "[data-sidebar-top-menu-order]",
  );
  let sidebarMvPosition = "services";
  let sidebarTopMenuOrder = [...SIDEBAR_TOP_MENU_IDS];
  const featureHiddenInput = (flag) =>
    document.querySelector(`[data-feature="${flag}"]`);
  // 목록에 보일 항목(멀티뷰는 맨 위 메뉴에 둘 때만)
  const visibleTopMenuIds = () =>
    sidebarTopMenuOrder.filter(
      (id) => id !== "multiview" || sidebarMvPosition === "top",
    );
  function reflectSidebarMvPosition() {
    sidebarMvPositionButtons.forEach((btn) => {
      const active =
        btn.dataset.sidebarMultiviewPositionValue === sidebarMvPosition;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-checked", String(active));
    });
  }
  function renderSidebarTopMenuOrder() {
    if (!sidebarTopMenuList) return;
    const ids = visibleTopMenuIds();
    sidebarTopMenuList.innerHTML = ids
      .map((id, i) => {
        const [, label, flag] = SIDEBAR_TOP_MENU.find(([key]) => key === id);
        const hidden = Boolean(featureHiddenInput(flag)?.checked);
        return (
          `<li class="cf-fav-order-item${hidden ? " is-hidden" : ""}" draggable="true" data-id="${id}">` +
          `<span class="cf-fav-order-handle" aria-hidden="true">⠿</span>` +
          `<span class="cf-fav-order-name">${label}</span>` +
          (hidden ? `<span class="cf-fav-order-tag">숨김</span>` : "") +
          `<span class="cf-fav-order-btns">` +
          `<button type="button" data-dir="up" aria-label="${label} 위로" title="위로"${i === 0 ? " disabled" : ""}>↑</button>` +
          `<button type="button" data-dir="down" aria-label="${label} 아래로" title="아래로"${i === ids.length - 1 ? " disabled" : ""}>↓</button>` +
          `</span></li>`
        );
      })
      .join("");
  }
  // 보이는 항목의 새 순서를 저장 순서로 바꾼다. 목록에 없는 멀티뷰는 원래 앞에 있던 항목 바로 뒤에 둔다.
  function commitSidebarTopMenuOrder(visible) {
    let next = [...visible];
    if (!next.includes("multiview") && sidebarTopMenuOrder.includes("multiview")) {
      const at = sidebarTopMenuOrder.indexOf("multiview");
      const prev = sidebarTopMenuOrder
        .slice(0, at)
        .reverse()
        .find((id) => next.includes(id));
      next.splice(prev ? next.indexOf(prev) + 1 : 0, 0, "multiview");
    }
    sidebarTopMenuOrder = normalizeSidebarTopMenuOrder(next);
    renderSidebarTopMenuOrder();
    try {
      cachedStorageSet({ [SIDEBAR_TOP_MENU_ORDER_KEY]: sidebarTopMenuOrder });
    } catch {}
  }
  (async () => {
    try {
      const data = await cachedStorageGet([
        SIDEBAR_MV_POSITION_KEY,
        SIDEBAR_TOP_MENU_ORDER_KEY,
      ]);
      sidebarMvPosition =
        data?.[SIDEBAR_MV_POSITION_KEY] === "top" ? "top" : "services";
      sidebarTopMenuOrder = normalizeSidebarTopMenuOrder(
        data?.[SIDEBAR_TOP_MENU_ORDER_KEY],
      );
    } catch {}
    reflectSidebarMvPosition();
    renderSidebarTopMenuOrder();
  })();
  sidebarMvPositionButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      sidebarMvPosition =
        btn.dataset.sidebarMultiviewPositionValue === "top" ? "top" : "services";
      reflectSidebarMvPosition();
      renderSidebarTopMenuOrder();
      try {
        cachedStorageSet({ [SIDEBAR_MV_POSITION_KEY]: sidebarMvPosition });
      } catch {}
    });
  });
  // 숨김 스위치를 바꾸면 목록의 흐림 표시도 바꾼다.
  document.addEventListener("change", (event) => {
    const flag = event.target?.dataset?.feature;
    if (SIDEBAR_TOP_MENU.some(([, , key]) => key === flag)) {
      renderSidebarTopMenuOrder();
    }
  });
  document
    .querySelector("[data-sidebar-top-menu-order-reset]")
    ?.addEventListener("click", () => {
      // 기본 순서(멀티뷰는 맨 끝)로 — 목록에 없는 멀티뷰의 자리도 함께 되돌린다.
      sidebarTopMenuOrder = [];
      commitSidebarTopMenuOrder(SIDEBAR_TOP_MENU_IDS);
    });
  if (sidebarTopMenuList) {
    sidebarTopMenuList.addEventListener("click", (event) => {
      const btn = event.target.closest?.("button[data-dir]");
      const li = btn?.closest(".cf-fav-order-item");
      if (!li) return;
      const ids = visibleTopMenuIds();
      const i = ids.indexOf(li.dataset.id);
      const j = btn.dataset.dir === "up" ? i - 1 : i + 1;
      if (i < 0 || j < 0 || j >= ids.length) return;
      [ids[i], ids[j]] = [ids[j], ids[i]];
      commitSidebarTopMenuOrder(ids);
      sidebarTopMenuList
        .querySelector(
          `[data-id="${ids[j]}"] button[data-dir="${btn.dataset.dir}"]:not(:disabled)`,
        )
        ?.focus();
    });
    // 드래그 정렬 — 탭 순서와 같은 방식(실시간 insertBefore + dragend 저장).
    let dragEl = null;
    const dragAfter = (y) => {
      let closest = { offset: -Infinity, el: null };
      for (const child of sidebarTopMenuList.querySelectorAll(
        ".cf-fav-order-item:not(.cf-fav-order-dragging)",
      )) {
        const box = child.getBoundingClientRect();
        const offset = y - box.top - box.height / 2;
        if (offset < 0 && offset > closest.offset) {
          closest = { offset, el: child };
        }
      }
      return closest.el;
    };
    sidebarTopMenuList.addEventListener("dragstart", (event) => {
      const li = event.target.closest?.(".cf-fav-order-item");
      if (!li) return;
      dragEl = li;
      event.dataTransfer.effectAllowed = "move";
      requestAnimationFrame(() => li.classList.add("cf-fav-order-dragging"));
    });
    sidebarTopMenuList.addEventListener("dragover", (event) => {
      if (!dragEl) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      const after = dragAfter(event.clientY);
      // 자리가 그대로면 옮기지 않는다(같은 자리에 다시 넣어도 다시 그려 끌기가 버벅인다).
      if (after === dragEl || dragEl.nextElementSibling === after) return;
      if (after == null) sidebarTopMenuList.appendChild(dragEl);
      else sidebarTopMenuList.insertBefore(dragEl, after);
    });
    sidebarTopMenuList.addEventListener("dragend", () => {
      if (!dragEl) return;
      dragEl.classList.remove("cf-fav-order-dragging");
      dragEl = null;
      commitSidebarTopMenuOrder(
        [...sidebarTopMenuList.querySelectorAll(".cf-fav-order-item")].map(
          (li) => li.dataset.id,
        ),
      );
    });
  }

  // ── 버퍼링 시 기준 늦추기(사용/끔, 기본 사용) ───────────────────────────────
  const SYNC_ADAPTIVE_KEY = "cheeseSyncAdaptive";
  const syncAdaptiveButtons = Array.from(
    document.querySelectorAll("[data-sync-adaptive]"),
  );
  function reflectSyncAdaptive(enabled) {
    const on = enabled !== false;
    syncAdaptiveButtons.forEach((btn) => {
      const active = (btn.dataset.syncAdaptive === "on") === on;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-checked", String(active));
    });
  }
  (async () => {
    let enabled = true;
    try {
      const d = await cachedStorageGet(SYNC_ADAPTIVE_KEY);
      enabled = d?.[SYNC_ADAPTIVE_KEY] !== false;
    } catch {}
    reflectSyncAdaptive(enabled);
  })();
  syncAdaptiveButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const on = btn.dataset.syncAdaptive === "on";
      reflectSyncAdaptive(on);
      try {
        cachedStorageSet({ [SYNC_ADAPTIVE_KEY]: on });
      } catch {}
    });
  });

  // ── 팔로우 채널 자동 갱신(0=끔/30/60초 프리셋 + 커스텀 3~600초) ────────────
  const FOLLOW_REFRESH_KEY = "cheeseFollowRefreshSec";
  const FOLLOW_PRESETS = [0, 30, 60];
  const FOLLOW_CUSTOM_DEFAULT = 5;
  const followRefreshButtons = Array.from(
    document.querySelectorAll("[data-follow-refresh]"),
  );
  const followCustomRow = document.getElementById("followCustomRow");
  const followCustomSec = document.getElementById("followCustomSec");

  // 저장된 초 값(0 또는 3~600)을 보고 어떤 버튼이 활성인지 결정한다. 프리셋 값과
  // 정확히 같으면 그 프리셋, 아니면(끔 제외) 커스텀.
  function reflectFollowRefresh(secRaw) {
    let sec = Number(secRaw);
    if (!Number.isFinite(sec) || sec <= 0) sec = 0;
    const isPreset = FOLLOW_PRESETS.includes(sec);
    const activeKey = sec === 0 ? "0" : isPreset ? String(sec) : "custom";
    followRefreshButtons.forEach((btn) => {
      const active = btn.dataset.followRefresh === activeKey;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-checked", String(active));
    });
    if (followCustomRow) followCustomRow.hidden = activeKey !== "custom";
  }

  function saveFollowCustom() {
    let sec = clamp(followCustomSec?.value, 3, 600, FOLLOW_CUSTOM_DEFAULT);
    sec = Math.round(sec);
    if (followCustomSec) followCustomSec.value = String(sec);
    try {
      cachedStorageSet({ [FOLLOW_REFRESH_KEY]: sec });
    } catch {}
  }

  async function loadFollowRefresh() {
    let sec = 0;
    try {
      const data = await cachedStorageGet(FOLLOW_REFRESH_KEY);
      if (data?.[FOLLOW_REFRESH_KEY] != null) sec = data[FOLLOW_REFRESH_KEY];
    } catch {}
    // 커스텀 입력칸 초기값: 저장값이 커스텀 범위면 그 값, 아니면 기본.
    const n = Number(sec);
    const customInit =
      Number.isFinite(n) && n >= 3 && n <= 600 && !FOLLOW_PRESETS.includes(n)
        ? Math.round(n)
        : FOLLOW_CUSTOM_DEFAULT;
    if (followCustomSec) followCustomSec.value = String(customInit);
    reflectFollowRefresh(sec);
  }

  followRefreshButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.followRefresh;
      if (key === "custom") {
        // 입력칸이 프리셋 값(30·60)이면 커스텀이 골라지지 않으므로 커스텀 기본값으로 바꾼다.
        if (followCustomSec && FOLLOW_PRESETS.includes(Math.round(Number(followCustomSec.value)))) {
          followCustomSec.value = String(FOLLOW_CUSTOM_DEFAULT);
        }
        reflectFollowRefresh(
          Number(followCustomSec?.value) || FOLLOW_CUSTOM_DEFAULT,
        );
        saveFollowCustom();
      } else {
        const sec = Number(key);
        reflectFollowRefresh(sec);
        try {
          cachedStorageSet({ [FOLLOW_REFRESH_KEY]: sec });
        } catch {}
      }
    });
  });
  followCustomSec?.addEventListener("change", saveFollowCustom);
  loadFollowRefresh();

  // ── 라운지 소식 새 글 확인 주기(분, 기본 10) ───────────────────────────────
  const LOUNGE_REFRESH_KEY = "cheeseLoungeRefreshMin";
  // 새 소식 토스트: 값 하나에 모두 저장한다.
  {
    const { SETTINGS_KEY, TEST_KEY, TEST_OPEN_KEY, TEST_PAGE_URL, DEFAULTS, normalizeSettings, stepTimeMs, formatTimeMs, RETURN_STOPS, returnStopIndex } = CheeseNewsToast;
    // 효과 시간(커스텀)과 차례로 들어오는 간격: 같은 모양의 증감 버튼과 슬라이더.
    const timeSteppers = [...document.querySelectorAll("[data-news-toast-stepper]")];
    const stepperPatch = (key, ms) => (key === "effectMs" ? { effectMs: ms, effectCustom: true } : { [key]: ms });
    const rangeInputs = [...document.querySelectorAll("[data-news-toast-range]")];
    let newsToast = normalizeSettings(null);
    let lastMax = DEFAULTS.max;
    const maxRow = document.querySelector("[data-news-toast-max-row]");
    const enabledInput = document.querySelector("[data-news-toast-enabled]");
    const typeInputs = [...document.querySelectorAll("[data-news-toast-type]")];
    const xInput = document.querySelector("[data-news-toast-x]");
    const numberInputs = [...document.querySelectorAll("[data-news-toast-number]")];
    const segments = [...document.querySelectorAll("[data-news-toast-seg]")];
    const cornerOf = ({ vertical, x }) => `${vertical}-${x < 50 ? "left" : "right"}`;
    // 기념일 '그룹 선택': 전용 팔로잉 그룹(cheeseFollowCustomGroups)을 체크 목록으로 고른다.
    // 편성표 일정('그룹 선택')도 같은 체크 목록을 쓴다: [묶음 접두어, 대상 키, 그룹 키].
    const ANNIV_GROUPS_KEY = "cheeseFollowCustomGroups";
    const GROUP_PICKERS = [
      ["anniv", "anniversaryTarget", "anniversaryGroups"],
      ["sched", "scheduleTarget", "scheduleGroups"],
      ["live", "liveChangeTarget", "liveChangeGroups"],
    ];
    let annivGroups = [];
    const renderAnnivGroups = () => {
      for (const [prefix, targetKey, groupsKey] of GROUP_PICKERS) {
        const box = document.querySelector(`[data-news-toast-${prefix}-groups]`);
        const empty = document.querySelector(`[data-news-toast-${prefix}-groups-empty]`);
        if (!box) continue;
        const show = newsToast[targetKey] === "groups";
        box.hidden = !show || !annivGroups.length;
        if (empty) empty.hidden = !show || annivGroups.length > 0;
        const picked = new Set(newsToast[groupsKey]);
        const sig = JSON.stringify(annivGroups.map((group) => [group.id, group.name]));
        if (box.dataset.sig !== sig) {
          box.dataset.sig = sig;
          box.replaceChildren(...annivGroups.map((group) => {
            const label = document.createElement("label");
            label.className = "settings-check";
            const input = document.createElement("input");
            input.type = "checkbox";
            input.dataset.groupId = group.id;
            input.addEventListener("change", () => {
              const next = new Set(newsToast[groupsKey]);
              if (input.checked) next.add(group.id);
              else next.delete(group.id);
              save({ [groupsKey]: [...next] });
            });
            const name = document.createElement("span");
            name.textContent = group.name;
            label.append(input, name);
            return label;
          }));
        }
        box.querySelectorAll("input[data-group-id]").forEach((input) => {
          input.checked = picked.has(input.dataset.groupId);
        });
      }
    };
    const setAnnivGroups = (raw) => {
      annivGroups = (Array.isArray(raw) ? raw : [])
        .filter((group) => group && typeof group.id === "string" && group.id)
        .map((group) => ({ id: group.id, name: String(group.name || "이름 없는 그룹").slice(0, 40) }));
      renderAnnivGroups();
    };
    const reflect = () => {
      if (enabledInput) enabledInput.checked = newsToast.enabled;
      typeInputs.forEach((input) => {
        input.checked = newsToast[input.dataset.newsToastType];
      });
      if (xInput) xInput.value = String(newsToast.x);
      numberInputs.forEach((input) => {
        input.value = String(newsToast[input.dataset.newsToastNumber]);
      });
      segments.forEach((segment) => {
        const key = segment.dataset.newsToastSeg;
        const current = key === "corner"
          ? cornerOf(newsToast)
          : key === "maxMode"
            ? (newsToast.max === 0 ? "unlimited" : "limit")
            : key === "effectMs" && newsToast.effectCustom
              ? "custom"
              : String(newsToast[key]);
        segment.querySelectorAll("[data-news-toast-value]").forEach((button) => {
          const active = button.dataset.newsToastValue === current;
          button.classList.toggle("is-active", active);
          button.setAttribute("aria-checked", String(active));
        });
      });
      if (newsToast.max) lastMax = newsToast.max;
      if (maxRow) maxRow.hidden = newsToast.max === 0;
      timeSteppers.forEach((stepper) => {
        const key = stepper.dataset.newsToastStepper;
        const ms = newsToast[key];
        stepper.hidden = key === "effectMs" ? !newsToast.effectCustom : newsToast.arrival !== "sequence";
        stepper.querySelector("[data-news-toast-step-value]").textContent = formatTimeMs(ms);
        stepper.querySelector("[data-news-toast-time-range]").value = String(ms);
        stepper.querySelectorAll("[data-news-toast-step]").forEach((button) => {
          button.disabled = stepTimeMs(ms, Number(button.dataset.newsToastStep)) === ms;
        });
      });
      rangeInputs.forEach((input) => {
        const key = input.dataset.newsToastRange;
        input.value = String(key === "returnMin" ? returnStopIndex(newsToast.returnMin) : newsToast[key] || lastMax);
      });
      renderAnnivGroups();
      settingsDisclosures?.refresh?.();
    };
    const save = (patch) => {
      newsToast = normalizeSettings({ ...newsToast, ...patch });
      reflect();
      cachedStorageSet({ [SETTINGS_KEY]: newsToast });
    };
    enabledInput?.addEventListener("change", () => save({ enabled: enabledInput.checked }));
    typeInputs.forEach((input) => {
      input.addEventListener("change", () => save({ [input.dataset.newsToastType]: input.checked }));
    });
    xInput?.addEventListener("input", () => save({ x: Number(xInput.value) }));
    numberInputs.forEach((input) => {
      input.addEventListener("change", () => save({ [input.dataset.newsToastNumber]: input.value }));
    });
    segments.forEach((segment) => {
      const key = segment.dataset.newsToastSeg;
      segment.querySelectorAll("[data-news-toast-value]").forEach((button) => {
        button.addEventListener("click", () => {
          const value = button.dataset.newsToastValue;
          if (key === "corner") {
            const [vertical, side] = value.split("-");
            save({ vertical, x: side === "left" ? 0 : 100 });
          } else if (key === "maxMode") {
            save({ max: value === "unlimited" ? 0 : lastMax });
          } else if (key === "effectMs") {
            save(value === "custom" ? { effectCustom: true } : { effectMs: value, effectCustom: false });
          } else {
            save({ [key]: value });
          }
        });
      });
    });
    timeSteppers.forEach((stepper) => {
      const key = stepper.dataset.newsToastStepper;
      const range = stepper.querySelector("[data-news-toast-time-range]");
      range.addEventListener("input", () => save(stepperPatch(key, Number(range.value))));
      stepper.querySelectorAll("[data-news-toast-step]").forEach((button) => {
        button.addEventListener("click", () => {
          save(stepperPatch(key, stepTimeMs(newsToast[key], Number(button.dataset.newsToastStep))));
        });
      });
    });
    rangeInputs.forEach((input) => {
      const key = input.dataset.newsToastRange;
      input.addEventListener("input", () => {
        save({ [key]: key === "returnMin" ? RETURN_STOPS[Number(input.value)] : Number(input.value) });
      });
    });
    // 치지직 탭이 없으면 새로 열고, 보이는 탭이 없으면 있던 탭으로 옮겨 바로 테스트하게 한다.
    document.querySelector("[data-news-toast-test]")?.addEventListener("click", () => {
      chrome.tabs.query({ url: "https://chzzk.naver.com/*" }, (tabs) => {
        const list = tabs || [];
        if (!list.length) {
          cachedStorageSet({ [TEST_OPEN_KEY]: Date.now() });
          chrome.tabs.create({ url: TEST_PAGE_URL });
          return;
        }
        cachedStorageSet({ [TEST_KEY]: Date.now() });
        if (list.some((tab) => tab.active)) return;
        chrome.tabs.update(list[0].id, { active: true });
        chrome.windows?.update?.(list[0].windowId, { focused: true });
      });
    });
    // 치지직 페이지의 테스트 패널에서 적용한 값도 이 화면에 바로 보이게 한다.
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes[ANNIV_GROUPS_KEY]) setAnnivGroups(changes[ANNIV_GROUPS_KEY].newValue);
      if (area !== "local" || !changes[SETTINGS_KEY]) return;
      if (storageCacheData) storageCacheData[SETTINGS_KEY] = changes[SETTINGS_KEY].newValue;
      newsToast = normalizeSettings(changes[SETTINGS_KEY].newValue);
      reflect();
    });
    void cachedStorageGet([SETTINGS_KEY, ANNIV_GROUPS_KEY]).then((data) => {
      newsToast = normalizeSettings(data?.[SETTINGS_KEY]);
      setAnnivGroups(data?.[ANNIV_GROUPS_KEY]);
      reflect();
    }).catch(() => {});
  }

  const INBOX_COMMUNITY_OPEN_NEW_TAB_KEY = "cheeseInboxCommunityOpenNewTab";
  const LOUNGE_REFRESH_PRESETS = [3, 5, 10, 30, 60];
  const LOUNGE_REFRESH_DEFAULT = 10;
  const loungeRefreshButtons = Array.from(
    document.querySelectorAll("[data-lounge-refresh]"),
  );
  const loungeNewsInput = document.querySelector('[data-feature="loungeNews"]');
  const inboxLogPowerInput = document.querySelector(
    '[data-feature="inboxLogPower"]',
  );
  const inboxCommunityNewsInput = document.querySelector(
    '[data-feature="inboxCommunityNews"]',
  );
  const inboxCommunityNewTabInput = document.querySelector(
    "[data-inbox-community-new-tab]",
  );
  // 저장값은 숨김 플래그지만, 이 세 체크박스는 체크=표시다.
  // 각 하위 옵션은 자기 기능의 표시를 껐을 때만 잠근다.
  // '즐겨찾기 자동 펼치기'·'그룹 자동 펼치기'는 '팔로잉 목록 자동 펼치기' 옆에 두어 하위 옵션이 아니지만,
  // 즐겨찾기·그룹을 쓰지 않으면 의미가 없어 잠근다(하위 옵션 잠금과 같은 모양: is-locked + disabled).
  // ⚠ load() 가 부르므로 캡처한 변수 대신 DOM 에서 찾는다(TDZ).
  function reflectFollowAutoExpandLocks() {
    for (const [parentKey, childKey] of [
      ["sbFollowFavEnabled", "sbFollowFavAutoExpand"],
      ["sbFollowGroupEnabled", "sbFollowGroupAutoExpand"],
    ]) {
      const parent = document.querySelector(`[data-feature="${parentKey}"]`);
      const child = document.querySelector(`[data-feature="${childKey}"]`);
      if (!parent || !child) continue;
      const locked = parent.checked !== true;
      child.disabled = locked;
      child.closest(".settings-item")?.classList.toggle("is-locked", locked);
    }
  }
  ["sbFollowFavEnabled", "sbFollowGroupEnabled"].forEach((key) => {
    document
      .querySelector(`[data-feature="${key}"]`)
      ?.addEventListener("change", reflectFollowAutoExpandLocks);
  });

  function reflectLoungeRefreshAvailability() {
    // ⚠ 기능 플래그 로더(load())도 이 함수를 부른다. 그 시점에 아래쪽 const 들이 아직
    // 초기화 전일 수 있으므로(TDZ) 캡처된 변수를 쓰지 않고 DOM 에서 직접 찾는다.
    const loungeInput = document.querySelector('[data-feature="loungeNews"]');
    const communityInput = document.querySelector(
      '[data-feature="inboxCommunityNews"]',
    );
    const disabled = loungeInput?.checked !== true;
    document.querySelectorAll("[data-lounge-refresh]").forEach((btn) => {
      btn.disabled = disabled;
    });
    document
      .getElementById("loungeRefresh")
      ?.closest(".settings-item")
      ?.classList.toggle("is-locked", disabled);
    const loungeDotInput = document.querySelector(
      '[data-feature="loungeNewsDot"]',
    );
    if (loungeDotInput) {
      loungeDotInput.disabled = disabled;
      loungeDotInput
        .closest(".settings-item")
        ?.classList.toggle("is-locked", disabled);
    }
    const communityDisabled = communityInput?.checked !== true;
    const communityDotInput = document.querySelector(
      '[data-feature="inboxCommunityNewsDot"]',
    );
    if (communityDotInput) {
      communityDotInput.disabled = communityDisabled;
      communityDotInput
        .closest(".settings-item")
        ?.classList.toggle("is-locked", communityDisabled);
    }
    document
      .querySelectorAll("[data-inbox-community-refresh]")
      .forEach((btn) => {
        btn.disabled = communityDisabled;
      });
    document
      .getElementById("inboxCommunityRefresh")
      ?.closest(".settings-item")
      ?.classList.toggle("is-locked", communityDisabled);
    const newTabInput = document.querySelector(
      "[data-inbox-community-new-tab]",
    );
    if (newTabInput) {
      newTabInput.disabled = communityDisabled;
      newTabInput
        .closest(".settings-item")
        ?.classList.toggle("is-locked", communityDisabled);
    }
    const logPowerDisabled =
      document.querySelector('[data-feature="inboxLogPower"]')?.checked !==
      true;
    const logPowerDotInput = document.querySelector(
      '[data-feature="inboxLogPowerDot"]',
    );
    if (logPowerDotInput) {
      logPowerDotInput.disabled = logPowerDisabled;
      logPowerDotInput
        .closest(".settings-item")
        ?.classList.toggle("is-locked", logPowerDisabled);
    }
  }
  loungeNewsInput?.addEventListener("change", reflectLoungeRefreshAvailability);
  inboxCommunityNewsInput?.addEventListener(
    "change",
    reflectLoungeRefreshAvailability,
  );
  inboxLogPowerInput?.addEventListener(
    "change",
    reflectLoungeRefreshAvailability,
  );
  (async () => {
    let enabled = false;
    try {
      const data = await cachedStorageGet(INBOX_COMMUNITY_OPEN_NEW_TAB_KEY);
      enabled = data?.[INBOX_COMMUNITY_OPEN_NEW_TAB_KEY] === true;
    } catch {}
    if (inboxCommunityNewTabInput) {
      inboxCommunityNewTabInput.checked = enabled;
    }
  })();
  inboxCommunityNewTabInput?.addEventListener("change", () => {
    cachedStorageSet({
      [INBOX_COMMUNITY_OPEN_NEW_TAB_KEY]: inboxCommunityNewTabInput.checked,
    });
  });
  function reflectLoungeRefresh(minRaw) {
    const n = Number(minRaw);
    const min = LOUNGE_REFRESH_PRESETS.includes(n) ? n : LOUNGE_REFRESH_DEFAULT;
    loungeRefreshButtons.forEach((btn) => {
      const active = Number(btn.dataset.loungeRefresh) === min;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-checked", String(active));
    });
  }
  async function loadLoungeRefresh() {
    let min = LOUNGE_REFRESH_DEFAULT;
    try {
      const data = await cachedStorageGet(LOUNGE_REFRESH_KEY);
      if (data?.[LOUNGE_REFRESH_KEY] != null) min = data[LOUNGE_REFRESH_KEY];
    } catch {}
    reflectLoungeRefresh(min);
    reflectLoungeRefreshAvailability();
  }
  loungeRefreshButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const min = Number(btn.dataset.loungeRefresh);
      reflectLoungeRefresh(min);
      try {
        cachedStorageSet({ [LOUNGE_REFRESH_KEY]: min });
      } catch {}
    });
  });
  loadLoungeRefresh();

  // ── 커뮤니티 새 글 확인 주기(라운지와 별도) ────────────────────────────────
  // 미설정이면 라운지 값을 그대로 따른다(기존 사용자 동작 유지). 그래서 초기 표시도
  // 라운지 값을 읽어 보여 준다 — 사용자가 한 번 고르면 그때부터 독립한다.
  const INBOX_COMMUNITY_REFRESH_KEY = "cheeseInboxCommunityRefreshMin";
  const inboxCommunityRefreshButtons = Array.from(
    document.querySelectorAll("[data-inbox-community-refresh]"),
  );
  function reflectInboxCommunityRefresh(minRaw) {
    const n = Number(minRaw);
    const min = LOUNGE_REFRESH_PRESETS.includes(n) ? n : LOUNGE_REFRESH_DEFAULT;
    inboxCommunityRefreshButtons.forEach((btn) => {
      const active = Number(btn.dataset.inboxCommunityRefresh) === min;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-checked", String(active));
    });
  }
  async function loadInboxCommunityRefresh() {
    let min = LOUNGE_REFRESH_DEFAULT;
    try {
      const data = await cachedStorageGet([
        INBOX_COMMUNITY_REFRESH_KEY,
        LOUNGE_REFRESH_KEY,
      ]);
      const own = data?.[INBOX_COMMUNITY_REFRESH_KEY];
      if (own != null) min = own;
      else if (data?.[LOUNGE_REFRESH_KEY] != null)
        min = data[LOUNGE_REFRESH_KEY];
    } catch {}
    reflectInboxCommunityRefresh(min);
  }
  inboxCommunityRefreshButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const min = Number(btn.dataset.inboxCommunityRefresh);
      reflectInboxCommunityRefresh(min);
      try {
        cachedStorageSet({ [INBOX_COMMUNITY_REFRESH_KEY]: min });
      } catch {}
    });
  });
  loadInboxCommunityRefresh();

  // 인기 카테고리 / 다가오는 방송 일정도 함께 갱신(기본 OFF). 팔로우 갱신 주기에 얹힘.
  function bindSectionRefreshToggle(sel, key) {
    const input = document.querySelector(sel);
    if (!input) return;
    (async () => {
      let on = false;
      try {
        const d = await cachedStorageGet(key);
        on = d?.[key] === true;
      } catch {}
      input.checked = on;
    })();
    input.addEventListener("change", () => {
      try {
        cachedStorageSet({ [key]: input.checked });
      } catch {}
    });
  }
  bindSectionRefreshToggle(
    "[data-section-refresh-category]",
    "cheeseSectionRefreshCategory",
  );
  bindSectionRefreshToggle(
    "[data-section-refresh-schedule]",
    "cheeseSectionRefreshSchedule",
  );

  // ── 헤더 팔로우 표시 개수(사이드바+주제 탭 숨김 시 헤더 캐러셀) ────────────
  const HEADER_FOLLOW_COUNT_KEY = "cheeseHeaderFollowCount";
  const HEADER_FOLLOW_COUNT_PRESETS = [3, 5, 7];
  const HEADER_FOLLOW_COUNT_DEFAULT = 5;
  const headerFollowCountButtons = Array.from(
    document.querySelectorAll("[data-header-follow-count]"),
  );
  const headerFollowCountCustomRow = document.getElementById(
    "headerFollowCountCustomRow",
  );
  const headerFollowCountCustom = document.getElementById(
    "headerFollowCountCustom",
  );

  function reflectHeaderFollowCount(countRaw) {
    let count = clamp(countRaw, 1, 10, HEADER_FOLLOW_COUNT_DEFAULT);
    count = Math.round(count);
    const isPreset = HEADER_FOLLOW_COUNT_PRESETS.includes(count);
    const activeKey = isPreset ? String(count) : "custom";
    headerFollowCountButtons.forEach((btn) => {
      const active = btn.dataset.headerFollowCount === activeKey;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-checked", String(active));
    });
    if (headerFollowCountCustomRow) {
      headerFollowCountCustomRow.hidden = activeKey !== "custom";
    }
  }

  function saveHeaderFollowCountCustom() {
    let count = clamp(
      headerFollowCountCustom?.value,
      1,
      10,
      HEADER_FOLLOW_COUNT_DEFAULT,
    );
    count = Math.round(count);
    if (headerFollowCountCustom) headerFollowCountCustom.value = String(count);
    try {
      cachedStorageSet({ [HEADER_FOLLOW_COUNT_KEY]: count });
    } catch {}
  }

  async function loadHeaderFollowCount() {
    let count = HEADER_FOLLOW_COUNT_DEFAULT;
    try {
      const data = await cachedStorageGet(HEADER_FOLLOW_COUNT_KEY);
      if (data?.[HEADER_FOLLOW_COUNT_KEY] != null) {
        count = data[HEADER_FOLLOW_COUNT_KEY];
      }
    } catch {}
    const normalized = clamp(count, 1, 10, HEADER_FOLLOW_COUNT_DEFAULT);
    const customInit = HEADER_FOLLOW_COUNT_PRESETS.includes(normalized)
      ? HEADER_FOLLOW_COUNT_DEFAULT
      : Math.round(normalized);
    if (headerFollowCountCustom) {
      headerFollowCountCustom.value = String(customInit);
    }
    reflectHeaderFollowCount(normalized);
  }

  headerFollowCountButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.headerFollowCount;
      if (key === "custom") {
        reflectHeaderFollowCount(
          Number(headerFollowCountCustom?.value) || HEADER_FOLLOW_COUNT_DEFAULT,
        );
        saveHeaderFollowCountCustom();
      } else {
        const count = Number(key);
        reflectHeaderFollowCount(count);
        try {
          cachedStorageSet({ [HEADER_FOLLOW_COUNT_KEY]: count });
        } catch {}
      }
    });
  });
  headerFollowCountCustom?.addEventListener("change", () => {
    saveHeaderFollowCountCustom();
    reflectHeaderFollowCount(headerFollowCountCustom.value);
  });
  loadHeaderFollowCount();

  // 팝업 부트(settingsBoot.js)가 숨겨 둔 본문을 저장값을 반영한 뒤 보인다. 저장값 대부분은 미리 읽기
  // (storagePrefetch)가 끝난 뒤 마이크로태스크로 반영되므로 그다음 태스크에서 보인다.
  storagePrefetch.finally(() => setTimeout(() => globalThis.CheeseSettingsBoot?.reveal(), 0));
})();

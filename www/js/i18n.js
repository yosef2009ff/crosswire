// CROSSWIRE — Full Arabic (RTL) & English (LTR) localization.
// Clear, natural wording with special attention to step-by-step joining instructions.

const STORAGE_KEY = 'crosswire_lang';

export const STRINGS = {
  en: {
    brandSub: 'Camera laser tag for friends — no printed tags, no servers',
    callsignLabel: 'Your Name (Callsign)',
    callsignPlaceholder: 'e.g. NOMAD',
    hostBtn: 'Host New Match',
    joinBtn: 'Join a Friend’s Game',
    testSandboxBtn: 'Test Sandbox (Bots)',
    guideBtn: 'How to Play',
    perfTitle: 'Device & Speed',
    perfMeasuring: 'Checking your phone speed for smooth aiming…',
    lowPerfToggle: 'Low Performance Mode (bars near crosshair only)',
    audioSfx: 'Sound Effects',
    homePrivacyNote: 'Android 12+ APK & iPhone Safari join the same match. All scans and locations stay on match phones and are deleted when play ends.',
    enterNameToast: 'Please type your name (callsign) first.',
    // Quick how-to-join strip on Home
    quickJoinTitle: 'How to Join a Game in 3 Easy Steps',
    quickJoin1: 'Ask the host to open CROSSWIRE and tap “Host New Match”.',
    quickJoin2: 'Tap “Join a Friend’s Game” here, then scan the QR code on the host’s screen or type their 6-letter code.',
    quickJoin3: 'Allow Camera, Motion & Location, stand still while the host scans you, and wait for the countdown!',
    // Join screen
    back: 'Back',
    cancel: 'Cancel',
    joinTitle: 'Join a Game',
    joinHowTitle: 'Not sure how to join?',
    joinHowBody: 'The host phone shows a square QR code and a 6-letter Team Code (like A7K9PX). Use either option below. Tip: connect all phones to the same Wi-Fi for the fastest response.',
    roomCodeLabel: '6-Letter Team Code (from host screen)',
    scanQrBtn: 'Scan Host’s QR Code',
    relayLabel: 'Connection Method',
    relayAuto: 'Auto (Recommended — Nostr Relays + PeerJS backup)',
    relayNostr: 'Nostr Relays Only',
    relayPeerjs: 'PeerJS Public Server',
    connectBtn: 'Join Lobby Now',
    invalidCodeToast: 'Type the 6-letter code shown on the host phone, or scan its QR code.',
    connectingHost: 'Looking for the host lobby… Keep both phones online.',
    roomDetected: 'Room {code} ready! Type your name and tap Join Lobby Now.',
    qrTip: 'Point your camera straight at the QR code on the host phone.',
    // Lobby
    leave: 'Leave',
    guide: 'Guide',
    lobbyTitle: 'Lobby',
    hostLobbyTitle: 'Host Lobby',
    simLobbyTitle: 'Test Sandbox',
    roomAccess: 'Share With Friends to Join',
    teamCodeLabel: 'Team Code',
    copyLinkBtn: 'Copy Join Link',
    copyLinkOk: 'Join link copied — send it on WhatsApp or AirDrop!',
    qrHint: 'Friends open CROSSWIRE → “Join a Friend’s Game” → scan this QR or type the code.',
    matchSettingsTitle: 'Match Settings (Host)',
    refereeBadge: 'REFEREE',
    modeLabel: 'Mode',
    modeFfa: 'FFA',
    modeTeams: '2 TEAMS',
    ffLabel: 'Friendly Fire',
    livesLabel: 'Lives',
    livesRespawn: 'RESPAWN',
    livesOne: '1 LIFE',
    timerLabel: 'Timer',
    minUnit: 'MIN',
    maxPlayersLabel: 'Max Players',
    addClashBtn: '+ Add Identical Outfit Bot',
    toggleSimilarBtn: 'Similar Outfits Pack',
    playersTitle: 'Players',
    swatchesLegend: 'Top / Trousers / Case',
    scanBtn: 'Scan',
    rescanBtn: 'Re-Scan',
    scannedPill: 'SCANNED',
    waitScanPill: 'NEEDS SCAN',
    aimCheckBtn: 'Quick Aim Check',
    startMatchBtn: 'Start Match',
    lobbyReady: 'Everyone is scanned! Check outfit warnings, then press Start Match.',
    lobbyWaitHost: 'Stay on this screen until the host scans you and presses Start.',
    clashReject: 'OUTFIT TOO SIMILAR — SWAP COLOUR:',
    clashWarn: 'SIMILAR COLOURS:',
    simReadyToast: 'Test Sandbox ready! Try “Similar Outfits Pack” or press Start Match.',
    clashAddedToast: 'Added identical-outfit bot — see the clash warning!',
    similarOnToast: 'Similar Outfits Pack ON — teammates wear close colours to stress-test matching!',
    similarOffToast: 'Switched back to distinct outfit colours.',
    // Scan screen
    scanCancel: 'Cancel',
    scanGuide: 'Keep the player fully inside the dashed box, then turn slowly once.',
    scanCapture: 'Capture',
    scanRetake: 'Retake Last',
    scanSave: 'Save Scan',
    scanHeight: 'Height:',
    scanSavedToast: 'Player scan saved!',
    scanAllDone: 'All 4 angles captured! Tap Save Scan.',
    scanTurnTo: 'Ask player to turn to: {angle}',
    scanAngles: { FRONT: 'FRONT', LEFT: 'LEFT', BACK: 'BACK', RIGHT: 'RIGHT' },
    // Match HUD
    deployingIn: 'STARTING IN',
    eliminatedTitle: 'ELIMINATED',
    elimBy: 'Eliminated by {name}',
    respawnIn: 'Respawning in {sec}s… Weapon locked.',
    oneLifeWait: 'One-life round — wait until the match ends.',
    aimCheckTitle: 'AIM CHECK',
    aimCheckSub: 'Point at a scanned friend and confirm the crosshair locks red with their name.',
    backToLobby: 'Back to Lobby',
    fireBtn: 'FIRE',
    reloadBtn: 'RLD',
    exitBtn: 'EXIT',
    allyTag: 'ALLY',
    focusTag: 'FOCUS',
    jamTag: 'JAM',
    empToast: 'EMP JAMMED — lock slowed & reload interrupted!',
    outSuffix: 'OUT',
    reloadingText: 'RELOAD…',
    loadingShell: 'LOAD {cur}/{max}',
    // End screen
    matchComplete: 'MATCH COMPLETE',
    winnerFallback: 'MATCH OVER',
    reasonOnelife: 'Last player/team standing',
    reasonTime: 'Time expired',
    reasonHost: 'Ended by host',
    leaderboardTitle: 'Leaderboard',
    colPlayer: 'Player',
    rematchBtn: 'Rematch (Same Lobby)',
    leaveWipeBtn: 'Leave & Delete Match Data',
    endPrivacyNote: 'All scans, temporary frames, and location data are deleted when you leave.',
    wipedToast: 'Match data deleted from this phone.',
    // Modals
    consentTitle: 'Privacy & Safety Agreement',
    consentIntro: 'CROSSWIRE uses your camera, motion compass, and location for local laser tag with friends.',
    consent1: 'Outfit scans stay strictly on match phones (compact colour/shape numbers — no raw photos uploaded).',
    consent2: 'Location runs ONLY during play to rule out impossible targets behind you or far away.',
    consent3: 'Everything is deleted automatically when the match ends or you leave.',
    consent4: 'Play in a private area free of outsiders, mirrors, and trip hazards.',
    consentCheck: 'I agree to camera, motion, and match-only location use, and I will play safely.',
    agreeContinue: 'Agree & Continue',
    guideTitle: 'Before a Match',
    guide1: 'Install the Android APK or open the link in Safari (iPhone). Charge phones and use the same Wi-Fi if possible.',
    guide2: 'Host taps “Host New Match”, picks Free-for-All or Two Teams, friendly fire, lives, and timer.',
    guide3: 'Friends tap “Join a Friend’s Game”, enter their name, scan the QR code (or type the 6-letter code), and allow Camera, Motion, and Location.',
    guide4: 'Host scans every player (front, left, back, right). Pick different shirt colours — even on the same team!',
    guide5: 'Everyone taps “Quick Aim Check” to verify the crosshair locks cleanly.',
    guide6: 'Play in a private area with no outsiders, mirrors, or trip hazards.',
    guide7: 'Host presses “Start Match” — a 5-second countdown begins.',
    gotIt: 'Got It',
    // Latency / status badges
    pingMs: '{ms}ms',
    on: 'ON',
    off: 'OFF',
    needTwoPlayers: 'Need at least 2 players to start.',
    scanPending: 'Scan still needed for: {names}',
    weapons: {
      pistol: { name: 'M9-V PULSE', short: 'PISTOL', role: 'Quick-Draw' },
      rifle: { name: 'K-14 BURST', short: 'BURST', role: '3-Round Burst' },
      shotgun: { name: 'B-8 BREACHER', short: 'SHOTGUN', role: '6-Pellet Cone' },
      sniper: { name: 'SR-7 LONGSHOT', short: 'SNIPER', role: 'Focus Shot' },
      emp: { name: 'EMP-3 ARC', short: 'EMP', role: 'Jammer' },
    },
  },
  ar: {
    brandSub: 'ليزر تاق بكاميرا الجوال مع الأصدقاء — بدون بطاقات أو سيرفرات مدفوعة',
    callsignLabel: 'اسمك داخل اللعبة (Callsign)',
    callsignPlaceholder: 'مثال: صقر أو NOMAD',
    hostBtn: 'إنشاء مباراة جديدة (مُضيف)',
    joinBtn: 'الانضمام لمباراة صديق',
    testSandboxBtn: 'وضع التجربة (بوتات)',
    guideBtn: 'كيف تلعب',
    perfTitle: 'سرعة الجهاز والأداء',
    perfMeasuring: 'جاري قياس سرعة الجوال لضمان استجابة سريعة…',
    lowPerfToggle: 'وضع الأداء المنخفض (عرض الشريط قرب التصويب فقط)',
    audioSfx: 'المؤثرات الصوتية',
    homePrivacyNote: 'أجهزة أندرويد 12+ (APK) وآيفون (Safari) يدخلون نفس المباراة. كل الفحوصات والموقع تبقى على جوالات اللاعبين وتُمسح تلقائياً عند الانتهاء.',
    enterNameToast: 'يرجى كتابة اسمك داخل اللعبة أولاً.',
    quickJoinTitle: 'كيف تنضم لمباراة في 3 خطوات سهلة',
    quickJoin1: 'اطلب من المُضيف فتح اللعبة والضغط على «إنشاء مباراة جديدة».',
    quickJoin2: 'اضغط هنا على «الانضمام لمباراة صديق»، ثم امسح رمز QR من شاشة المُضيف أو اكتب الكود المكوّن من 6 حروف.',
    quickJoin3: 'اسمح بالكاميرا والحركة والموقع، قف بهدوء حتى يمسحك المُضيف، ثم انتظر العد التنازلي!',
    back: 'رجوع',
    cancel: 'إلغاء',
    joinTitle: 'الانضمام إلى مباراة',
    joinHowTitle: 'ما تعرف كيف تدخل؟',
    joinHowBody: 'شاشة المُضيف تعرض رمز QR مربع وكود فريق من 6 حروف وأرقام (مثل A7K9PX). استخدم أي طريقة بالأسفل. نصيحة: اشبكوا الجوالات على نفس الواي فاي لأسرع استجابة.',
    roomCodeLabel: 'كود الفريق (6 خانات من شاشة المُضيف)',
    scanQrBtn: 'مسح رمز QR من شاشة المُضيف',
    relayLabel: 'طريقة الاتصال',
    relayAuto: 'تلقائي (الأفضل — Nostr متعدد + احتياطي PeerJS)',
    relayNostr: 'Nostr فقط',
    relayPeerjs: 'سيرفر PeerJS العام',
    connectBtn: 'ادخل اللوبي الآن',
    invalidCodeToast: 'اكتب الكود المكوّن من 6 خانات من شاشة المُضيف أو امسح رمز QR.',
    connectingHost: 'جاري البحث عن لوبي المُضيف… تأكد أن كلا الجوالين متصلان بالإنترنت.',
    roomDetected: 'تم اكتشاف الغرفة {code}! اكتب اسمك واضغط «ادخل اللوبي الآن».',
    qrTip: 'وجّه الكاميرا مباشرة نحو رمز QR في شاشة المُضيف.',
    leave: 'مغادرة',
    guide: 'دليل',
    lobbyTitle: 'اللوبي',
    hostLobbyTitle: 'لوبي المُضيف',
    simLobbyTitle: 'ساحة التجربة',
    roomAccess: 'شارك الرمز مع أصدقائك للانضمام',
    teamCodeLabel: 'كود الفريق',
    copyLinkBtn: 'نسخ رابط الدعوة',
    copyLinkOk: 'تم نسخ رابط الدعوة — أرسله لأصدقائك!',
    qrHint: 'يفتح صديقك اللعبة → «الانضمام لمباراة صديق» → يمسح QR أو يكتب الكود.',
    matchSettingsTitle: 'إعدادات المباراة (المُضيف)',
    refereeBadge: 'الحَكَم',
    modeLabel: 'النظام',
    modeFfa: 'الكل ضد الكل',
    modeTeams: 'فريقين',
    ffLabel: 'نيران صديقة',
    livesLabel: 'الأرواح',
    livesRespawn: 'إعادة إحياء',
    livesOne: 'حياة واحدة',
    timerLabel: 'الوقت',
    minUnit: 'دقيقة',
    maxPlayersLabel: 'عدد اللاعبين',
    addClashBtn: '+ إضافة بوت بنفس الملابس تماماً',
    toggleSimilarBtn: 'حزمة ملابس متقاربة',
    playersTitle: 'اللاعبون',
    swatchesLegend: 'العلوي / البنطال / الكفر',
    scanBtn: 'مسح',
    rescanBtn: 'إعادة مسح',
    scannedPill: 'تم المسح',
    waitScanPill: 'بانتظار المسح',
    aimCheckBtn: 'فحص التصويب السريع',
    startMatchBtn: 'ابدأ المباراة',
    lobbyReady: 'تم مسح الجميع! راجع تنبيهات تشابه الملابس ثم اضغط ابدأ المباراة.',
    lobbyWaitHost: 'انتظر هنا حتى يمسحك المُضيف ويبدأ المباراة.',
    clashReject: 'تشابه كبير جداً — غيّر لون الملابس:',
    clashWarn: 'ألوان ملابس متقاربة:',
    simReadyToast: 'ساحة التجربة جاهزة! جرّب «حزمة ملابس متقاربة» أو اضغط ابدأ المباراة.',
    clashAddedToast: 'تمت إضافة بوت بنفس الملابس تماماً لاختبار التنبيه!',
    similarOnToast: 'تم تفعيل «حزمة ملابس متقاربة» — لاختبار دقة التمييز بين ألوان متشابهة!',
    similarOffToast: 'تمت العودة إلى ألوان ملابس مختلفة بوضوح.',
    scanCancel: 'إلغاء',
    scanGuide: 'اجعل اللاعب كاملاً داخل الإطار المتقطع، ثم دُر ببطء دورة كاملة.',
    scanCapture: 'التقاط',
    scanRetake: 'إعادة آخر زاوية',
    scanSave: 'حفظ المسح',
    scanHeight: 'الطول:',
    scanSavedToast: 'تم حفظ مسح اللاعب!',
    scanAllDone: 'تم التقاط الزوايا الأربع! اضغط حفظ المسح.',
    scanTurnTo: 'اطلب من اللاعب الالتفاف إلى: {angle}',
    scanAngles: { FRONT: 'الأمام', LEFT: 'اليسار', BACK: 'الخلف', RIGHT: 'اليمين' },
    deployingIn: 'تبدأ المباراة خلال',
    eliminatedTitle: 'تم إقصاؤك',
    elimBy: 'تم إقصاؤك بواسطة {name}',
    respawnIn: 'عودة خلال {sec} ثانية… السلاح مقفل.',
    oneLifeWait: 'جولة حياة واحدة — انتظر حتى نهاية المباراة.',
    aimCheckTitle: 'فحص التصويب',
    aimCheckSub: 'وجّه الكاميرا نحو صديق ممسوح وتأكد أن المؤشر يتحول للأحمر ويظهر اسمه.',
    backToLobby: 'العودة للوبي',
    fireBtn: 'إطلاق',
    reloadBtn: 'تلقيم',
    exitBtn: 'خروج',
    allyTag: 'حليف',
    focusTag: 'تركيز',
    jamTag: 'تشويش',
    empToast: 'تم تشويشك! إبطاء القفل وإلغاء التلقيم!',
    outSuffix: 'خارج',
    reloadingText: 'تلقيم…',
    loadingShell: 'ذخيرة {cur}/{max}',
    matchComplete: 'انتهت المباراة',
    winnerFallback: 'نهاية الجولة',
    reasonOnelife: 'آخر لاعب/فريق صامد',
    reasonTime: 'انتهى الوقت',
    reasonHost: 'أنهى المُضيف المباراة',
    leaderboardTitle: 'الترتيب النهائي',
    colPlayer: 'اللاعب',
    rematchBtn: 'جولة جديدة (نفس اللوبي)',
    leaveWipeBtn: 'مغادرة ومسح بيانات المباراة',
    endPrivacyNote: 'تُمسح كل الفحوصات والإطارات المؤقتة والموقع فور المغادرة.',
    wipedToast: 'تم مسح بيانات المباراة من هذا الجوال.',
    consentTitle: 'اتفاقية الخصوصية والسلامة',
    consentIntro: 'تستخدم CROSSWIRE الكاميرا والبوصلة والموقع لتشغيل لعبة ليزر تاق محلية مع أصدقائك.',
    consent1: 'فحوصات الملابس تبقى فقط على جوالات هذه المباراة (أرقام ألوان وشكل مختصرة بدون رفع صور).',
    consent2: 'الموقع يعمل فقط أثناء اللعب لاستبعاد الأهداف المستحيلة خلفك أو البعيدة جداً.',
    consent3: 'تُحذف جميع البيانات تلقائياً عند انتهاء المباراة أو مغادرتك.',
    consent4: 'العب في مكان خاص خالٍ من الغرباء والمرايا ومخاطر التعثر.',
    consentCheck: 'أوافق على استخدام الكاميرا والحركة والموقع أثناء اللعب فقط، وسألعب بأمان.',
    agreeContinue: 'موافق ومتابعة',
    guideTitle: 'قبل بدء المباراة',
    guide1: 'ثبّت تطبيق أندرويد (APK) أو افتح الرابط في Safari للآيفون. اشحن الجوالات واشبك على نفس الواي فاي إن أمكن.',
    guide2: 'المُضيف يضغط «إنشاء مباراة جديدة» ويختار النظام (الكل ضد الكل أو فريقين)، النيران الصديقة، الأرواح، والوقت.',
    guide3: 'الأصدقاء يضغطون «الانضمام لمباراة صديق»، يكتبون الاسم، يمسحون QR (أو يكتبون الكود)، ويسمحون بالكاميرا والحركة والموقع.',
    guide4: 'يمسح المُضيف كل لاعب (أمام، يسار، خلف، يمين). يجب أن يرتدي كل لاعب لوناً مختلفاً حتى ضمن الفريق الواحد!',
    guide5: 'الجميع يجرّب «فحص التصويب السريع» للتأكد من قفل الاسم بدقة.',
    guide6: 'العبوا في مكان خاص بدون غرباء أو مرايا أو عوائق تعثر.',
    guide7: 'يضغط المُضيف «ابدأ المباراة» ويبدأ العد التنازلي لمدة 5 ثوانٍ.',
    gotIt: 'فهمت',
    pingMs: '{ms}ms',
    on: 'مفعّل',
    off: 'إيقاف',
    needTwoPlayers: 'تحتاج لاعبين اثنين على الأقل للبدء.',
    scanPending: 'بانتظار مسح: {names}',
    weapons: {
      pistol: { name: 'M9-V نبضي', short: 'مسدس', role: 'سحب سريع' },
      rifle: { name: 'K-14 دفعات', short: 'رشاش', role: '3 طلقات' },
      shotgun: { name: 'B-8 اقتحام', short: 'شوتقن', role: '6 شظايا' },
      sniper: { name: 'SR-7 قنص', short: 'قناصة', role: 'تركيز كامل' },
      emp: { name: 'EMP-3 تشويش', short: 'EMP', role: 'معطّل' },
    },
  },
};

let currentLang = detectInitialLang();

function detectInitialLang() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'ar' || saved === 'en') return saved;
  } catch {}
  const nav = (navigator.language || '').toLowerCase();
  return nav.startsWith('ar') ? 'ar' : 'en';
}

export function getLang() {
  return currentLang;
}

export function setLang(lang) {
  currentLang = lang === 'ar' ? 'ar' : 'en';
  try { localStorage.setItem(STORAGE_KEY, currentLang); } catch {}
  applyDocumentDirection();
  return currentLang;
}

export function toggleLang() {
  return setLang(currentLang === 'ar' ? 'en' : 'ar');
}

export function applyDocumentDirection() {
  const isAr = currentLang === 'ar';
  document.documentElement.lang = isAr ? 'ar' : 'en';
  document.documentElement.dir = isAr ? 'rtl' : 'ltr';
  document.body.classList.toggle('rtl', isAr);
}

export function t(key, vars = null) {
  const parts = key.split('.');
  let cur = STRINGS[currentLang];
  for (const p of parts) {
    cur = cur?.[p];
    if (cur === undefined) break;
  }
  if (cur === undefined) {
    cur = STRINGS.en;
    for (const p of parts) cur = cur?.[p];
  }
  if (typeof cur !== 'string') return cur ?? key;
  if (!vars) return cur;
  return cur.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : `{${k}}`));
}

export function applyStaticI18n() {
  applyDocumentDirection();
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const val = t(el.dataset.i18n);
    if (typeof val === 'string') el.textContent = val;
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    const val = t(el.dataset.i18nPlaceholder);
    if (typeof val === 'string') el.placeholder = val;
  });
  document.querySelectorAll('[data-lang-toggle]').forEach((el) => {
    el.textContent = currentLang === 'ar' ? 'EN' : 'عربي';
  });
}

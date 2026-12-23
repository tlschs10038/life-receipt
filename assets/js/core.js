/*!
 * 인생 영수증 · Life Receipt — core.js
 * Pure logic: categories, presets, calculations, one-liners, receipt view model,
 * plain-text receipt, Code 39 barcode, share-link codec.
 * Works in the browser (window.LifeReceipt) and in Node (module.exports) for tests.
 * No storage, no network, no cookies. Ever.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LifeReceipt = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';
  var DAY_MINUTES = 1440;
  var MAX_ITEMS = 60;
  var MAX_LABEL = 40;
  var MAX_TITLE = 60;
  var MAX_MINUTES_ITEM = 1440;
  var MAX_AMOUNT = 99999999;

  /* ------------------------------------------------------------------ *
   * Categories
   * kind: recover (회복) | consume (소모) | neutral (중립)
   * ------------------------------------------------------------------ */
  var CATEGORIES = [
    { id: 'sleep',    ko: '수면',      en: 'Sleep',            kind: 'recover', defMinutes: 420, defAmount: 0 },
    { id: 'commute',  ko: '출퇴근',    en: 'Commute',          kind: 'consume', defMinutes: 60,  defAmount: 3000 },
    { id: 'work',     ko: '일·공부',   en: 'Work & study',     kind: 'consume', defMinutes: 480, defAmount: 0 },
    { id: 'meal',     ko: '식사',      en: 'Meals',            kind: 'recover', defMinutes: 45,  defAmount: 10000 },
    { id: 'treat',    ko: '커피·간식', en: 'Coffee & snacks',  kind: 'neutral', defMinutes: 20,  defAmount: 4000 },
    { id: 'phone',    ko: '폰·숏폼',   en: 'Phone & shorts',   kind: 'consume', defMinutes: 30,  defAmount: 0 },
    { id: 'exercise', ko: '운동',      en: 'Exercise',         kind: 'recover', defMinutes: 40,  defAmount: 0 },
    { id: 'rest',     ko: '휴식',      en: 'Rest',             kind: 'recover', defMinutes: 30,  defAmount: 0 },
    { id: 'custom',   ko: '기타',      en: 'Other',            kind: 'neutral', defMinutes: 30,  defAmount: 0 }
  ];

  var CATEGORY_MAP = {};
  CATEGORIES.forEach(function (c) { CATEGORY_MAP[c.id] = c; });

  var QUICK_ADD_IDS = ['sleep', 'commute', 'work', 'meal', 'treat', 'phone', 'exercise', 'rest'];

  /* Built-in bilingual labels used by presets (labelKey) */
  var LABEL_KEYS = {
    morningCommute: { ko: '출근', en: 'Morning commute' },
    eveningCommute: { ko: '퇴근', en: 'Evening commute' },
    lunch:          { ko: '점심', en: 'Lunch' },
    dinner:         { ko: '저녁', en: 'Dinner' },
    brunch:         { ko: '브런치', en: 'Brunch' },
    coffee:         { ko: '커피', en: 'Coffee' },
    caffeine:       { ko: '카페인 충전', en: 'Caffeine refill' },
    snack:          { ko: '간식', en: 'Snack' },
    midnightSnack:  { ko: '야식', en: 'Midnight snack' },
    scrolling:      { ko: '숏폼·피드', en: 'Scrolling' },
    messaging:      { ko: '메신저', en: 'Messaging' },
    study:          { ko: '공부', en: 'Studying' },
    overtime:       { ko: '야근', en: 'Overtime' },
    delivery:       { ko: '배달 음식', en: 'Delivery' },
    walk:           { ko: '산책', en: 'A walk' }
  };

  var THEMES = [
    { id: 'classic', ko: '클래식', en: 'Classic' },
    { id: 'cream',   ko: '크림',   en: 'Cream' },
    { id: 'night',   ko: '야간',   en: 'Night' }
  ];
  var THEME_IDS = THEMES.map(function (t) { return t.id; });

  /* Paper palettes (mirrored by CSS custom properties in style.css) */
  var PALETTES = {
    classic: { paper: '#fdfbf4', ink: '#211e18', soft: '#6c6353', line: '#c9c0ac', shade: '#f1ecdd' },
    cream:   { paper: '#f6ead2', ink: '#3b2d1c', soft: '#7d6b50', line: '#cdb894', shade: '#ecdcba' },
    night:   { paper: '#22201c', ink: '#f1e8d5', soft: '#a39985', line: '#4a443a', shade: '#2b2924' }
  };

  /* ------------------------------------------------------------------ *
   * Presets — five very different days.
   * item tuple: [categoryId, labelKey|null, minutes, amount]
   * ------------------------------------------------------------------ */
  var PRESETS = [
    {
      id: 'officeMonday', ko: '직장인 월요일', en: 'Office Monday',
      tagKo: '주말은 짧고 회의는 길다', tagEn: 'Short weekend, long meetings',
      items: [
        ['sleep', null, 390, 0],
        ['commute', 'morningCommute', 70, 3000],
        ['work', null, 540, 0],
        ['meal', 'lunch', 45, 12000],
        ['treat', 'coffee', 20, 4500],
        ['phone', 'scrolling', 60, 0],
        ['commute', 'eveningCommute', 50, 3000],
        ['meal', 'dinner', 45, 10000],
        ['rest', null, 150, 0],
        ['phone', 'scrolling', 30, 0]
      ]
    },
    {
      id: 'internDay', ko: '인턴의 하루', en: "Intern's Day",
      tagKo: '출근은 설레고 퇴근은 멀다', tagEn: 'Excited to arrive, far from leaving',
      items: [
        ['sleep', null, 420, 0],
        ['commute', 'morningCommute', 65, 3000],
        ['work', null, 480, 0],
        ['meal', 'lunch', 45, 9000],
        ['treat', 'coffee', 20, 4000],
        ['phone', 'scrolling', 100, 0],
        ['work', 'study', 50, 0],
        ['commute', 'eveningCommute', 60, 3000],
        ['meal', 'dinner', 40, 9500],
        ['rest', null, 70, 0],
        ['phone', 'scrolling', 90, 0]
      ]
    },
    {
      id: 'overtime', ko: '야근 풀코스', en: 'Overtime Special',
      tagKo: '불 꺼진 사무실에 나만 남았다', tagEn: 'Last one in the office, again',
      items: [
        ['sleep', null, 330, 0],
        ['commute', 'morningCommute', 60, 3000],
        ['work', null, 600, 0],
        ['meal', 'lunch', 40, 11000],
        ['treat', 'coffee', 20, 4800],
        ['work', 'overtime', 120, 0],
        ['meal', 'dinner', 50, 15000],
        ['treat', 'midnightSnack', 15, 3500],
        ['commute', 'eveningCommute', 45, 4500],
        ['rest', null, 60, 0],
        ['phone', 'messaging', 45, 0]
      ]
    },
    {
      id: 'examNight', ko: '시험기간 밤샘', en: 'Exam-Week All-Nighter',
      tagKo: '카페인으로 이루어진 하루', tagEn: 'A day built on caffeine',
      items: [
        ['sleep', null, 210, 0],
        ['work', 'study', 480, 0],
        ['treat', 'caffeine', 20, 3500],
        ['meal', 'lunch', 35, 9000],
        ['work', 'study', 240, 0],
        ['treat', 'caffeine', 25, 4500],
        ['treat', 'snack', 15, 3000],
        ['phone', 'scrolling', 80, 0],
        ['rest', null, 60, 0],
        ['work', 'study', 75, 0],
        ['meal', 'dinner', 30, 8500],
        ['work', 'study', 120, 0]
      ]
    },
    {
      id: 'weekendHideout', ko: '완벽한 주말 집콕', en: 'Perfect Homebody Sunday',
      tagKo: '밖은 위험해, 이불 밖은 더 위험해', tagEn: 'The world can wait. So can pants.',
      items: [
        ['sleep', null, 570, 0],
        ['meal', 'brunch', 40, 6000],
        ['rest', null, 180, 0],
        ['phone', 'scrolling', 90, 0],
        ['meal', 'delivery', 40, 15000],
        ['rest', null, 120, 0],
        ['exercise', 'walk', 60, 0],
        ['treat', 'snack', 30, 5000],
        ['phone', 'scrolling', 60, 0],
        ['rest', null, 240, 0]
      ]
    }
  ];

  var DEFAULT_PRESET_ID = 'internDay';

  /* ------------------------------------------------------------------ *
   * UI + receipt strings (ko / en). Same keys in both languages.
   * ------------------------------------------------------------------ */
  var TEXT = {
    ko: {
      docTitle: '인생 영수증 · 오늘 하루 계산해 드립니다',
      skip: '본문 바로가기',
      brandName: '인생영수증',
      brandSub: 'LIFE RECEIPT · 하루 정산서',
      langGroupAria: '언어 선택',
      langKo: '한국어',
      langEn: 'EN',
      heroTitle: '오늘 하루,\n계산해 드립니다.',
      heroSub: '쓴 시간과 쓴 돈을 영수증 한 장으로. 로그인도, 저장도, 전송도 없습니다.',
      stamp: '로그인 없음\n저장 없음\n무료',
      sec1Title: '빠른 시작',
      sec1Hint: '프리셋을 누르면 영수증이 바로 바뀝니다.',
      sec2Title: '영수증 설정',
      sec2Hint: '제목·날짜·감열지 분위기를 고르세요.',
      fieldTitle: '제목',
      titlePlaceholder: '오늘의 영수증',
      fieldDate: '날짜',
      fieldPaper: '감열지',
      themeAria: '감열지 테마',
      themeClassic: '클래식',
      themeCream: '크림',
      themeNight: '야간',
      sec3Title: '오늘 한 일',
      sec3Hint: '항목을 더하고 시간·금액을 고치면 합계와 한 줄 평이 실시간으로 다시 계산됩니다.',
      quickAddAria: '항목 추가',
      customAdd: '직접 추가',
      colItem: '항목',
      colTime: '시간',
      colAmt: '금액',
      clearAll: '전부 지우기',
      sec4Title: '소장하기',
      sec4Hint: '이미지는 2배 해상도로 저장하고, 링크에는 영수증 내용이 담겨 친구가 열면 같은 영수증이 찍힙니다.',
      btnPng: 'PNG로 저장',
      btnPngBusy: '그리는 중…',
      btnCopy: '텍스트 복사',
      btnLink: '링크 복사',
      receiptAria: '실시간 오늘의 영수증',
      receiptNote: '이 영수증은 이 브라우저에서만 계산됩니다. 어디에도 저장하거나 보내지 않습니다.',
      toastSaved: 'PNG로 저장했어요',
      toastCopied: '영수증 텍스트를 복사했어요',
      toastLink: '링크를 복사했어요',
      toastCleared: '영수증을 비웠어요',
      toastDeleted: '항목을 삭제했어요',
      toastLimit: '항목은 최대 {max}개까지 넣을 수 있어요',
      toastUndo: '되돌리기',
      toastRestored: '되돌렸어요',
      toastCopyFail: '복사가 막혔어요. 직접 선택해서 복사해 주세요.',
      labelName: '항목 이름',
      labelHours: '{name} 시간(시)',
      labelMinutes: '{name} 시간(분)',
      labelAmount: '{name} 금액',
      ariaMinus: '{name} 15분 줄이기',
      ariaPlus: '{name} 15분 늘리기',
      ariaDelete: '{name} 삭제',
      footerPrivacy: '입력한 내용은 서버로 전송되지 않으며, 브라우저 저장소나 쿠키도 쓰지 않습니다.',
      footerPrivacyLink: '개인정보',
      footerTools: '다른 도구',
      footerCopy: '© 2026 인생영수증 · 하루를 계산하는 작은 도구',
      /* receipt */
      storeName: '인생백화점',
      storeSub: 'L I F E   R E C E I P T',
      storeHours: '영업시간 24:00 · 연중무휴',
      metaNo: '영수증 No.',
      metaDate: '일시',
      metaTitle: '제목',
      defaultTitle: '오늘의 영수증',
      itemCol: '항목',
      timeCol: '시간',
      amtCol: '금액',
      unaccounted: '기록 안 된 시간 · 어디 갔지',
      over24Label: '24시간 초과',
      totalTimeLabel: '총 소요시간',
      totalAmtLabel: '지출 합계',
      valueLabel: '시간당 체감가치',
      valueNote: '* 시간당 체감가치 = 지출 합계 ÷ 깨어 있던 시간',
      balanceLabel: '회복 vs 소모',
      legendRecover: '회복',
      legendConsume: '소모',
      legendNeutral: '중립',
      verdictLabel: '오늘의 한 줄 평',
      anotherLine: '다른 한 줄',
      thanks1: '계산해 주셔서 감사합니다',
      thanks2: '내일도 정상 영업합니다',
      tagline: '교환·환불 불가 · 남은 하루는 당신 것',
      privacy1: '이 영수증은 브라우저에서만 계산되었습니다.',
      privacy2: '어디에도 저장·전송되지 않았습니다.',
      emptyReceipt1: '아직 찍힌 항목이 없습니다.',
      emptyReceipt2: '프리셋을 고르거나 항목을 추가해 보세요.',
      receiptNoDash: '—'
    },
    en: {
      docTitle: 'Life Receipt · Your day, itemized',
      skip: 'Skip to content',
      brandName: 'Life Receipt',
      brandSub: '인생영수증 · DAILY SETTLEMENT',
      langGroupAria: 'Choose language',
      langKo: '한국어',
      langEn: 'EN',
      heroTitle: 'Your day,\nitemized.',
      heroSub: 'Hours spent and money gone, printed on one crisp receipt. No login, no storage, nothing sent anywhere.',
      stamp: 'NO LOGIN\nNO STORAGE\nFREE',
      sec1Title: 'Quick start',
      sec1Hint: 'Tap a preset and the receipt reprints on the spot.',
      sec2Title: 'Receipt settings',
      sec2Hint: 'Title, date, and the paper it is printed on.',
      fieldTitle: 'Title',
      titlePlaceholder: "Today's Receipt",
      fieldDate: 'Date',
      fieldPaper: 'Paper',
      themeAria: 'Paper theme',
      themeClassic: 'Classic',
      themeCream: 'Cream',
      themeNight: 'Night',
      sec3Title: 'What happened today',
      sec3Hint: 'Add lines or tweak time and money — totals and the verdict recalculate live.',
      quickAddAria: 'Add an item',
      customAdd: 'Custom item',
      colItem: 'Item',
      colTime: 'Time',
      colAmt: 'Amount',
      clearAll: 'Clear everything',
      sec4Title: 'Keep it',
      sec4Hint: 'Images save at 2× resolution. The link carries the whole receipt, so anyone who opens it gets the same printout.',
      btnPng: 'Save PNG',
      btnPngBusy: 'Rendering…',
      btnCopy: 'Copy text',
      btnLink: 'Copy link',
      receiptAria: 'Live receipt for today',
      receiptNote: 'This receipt is computed inside your browser only. Nothing is saved or sent anywhere.',
      toastSaved: 'PNG saved',
      toastCopied: 'Receipt text copied',
      toastLink: 'Link copied',
      toastCleared: 'Receipt cleared',
      toastDeleted: 'Item removed',
      toastLimit: 'You can add up to {max} items',
      toastUndo: 'Undo',
      toastRestored: 'Restored',
      toastCopyFail: 'Copy was blocked. Please select and copy manually.',
      labelName: 'Item name',
      labelHours: '{name} hours',
      labelMinutes: '{name} minutes',
      labelAmount: '{name} amount',
      ariaMinus: '{name}: 15 minutes less',
      ariaPlus: '{name}: 15 more minutes',
      ariaDelete: 'Remove {name}',
      footerPrivacy: 'Nothing you type is sent anywhere, and we use no browser storage or cookies.',
      footerPrivacyLink: 'Privacy',
      footerTools: 'More tools',
      footerCopy: '© 2026 Life Receipt · a small tool for settling your day',
      /* receipt */
      storeName: 'LIFE RECEIPT',
      storeSub: '인생백화점 · DAILY STORE',
      storeHours: 'Open 24:00 · every day',
      metaNo: 'Receipt No.',
      metaDate: 'Date',
      metaTitle: 'Title',
      defaultTitle: "Today's Receipt",
      itemCol: 'Item',
      timeCol: 'Time',
      amtCol: 'Amount',
      unaccounted: 'Unaccounted time · where?',
      over24Label: 'Over 24 hours',
      totalTimeLabel: 'Total time',
      totalAmtLabel: 'Total spent',
      valueLabel: 'Value per waking hour',
      valueNote: '* Value per waking hour = total spent ÷ hours awake',
      balanceLabel: 'Recovery vs burn',
      legendRecover: 'Recovery',
      legendConsume: 'Burn',
      legendNeutral: 'Neutral',
      verdictLabel: "Today's one-liner",
      anotherLine: 'Another line',
      thanks1: 'Thank you for spending your day with us',
      thanks2: 'Open again tomorrow, as usual',
      tagline: 'No refunds on time · the rest of the day is yours',
      privacy1: 'Computed in your browser only.',
      privacy2: 'Nothing stored, nothing sent.',
      emptyReceipt1: 'Nothing printed yet.',
      emptyReceipt2: 'Pick a preset or add your own line.',
      receiptNoDash: '—'
    }
  };

  /* ------------------------------------------------------------------ *
   * One-liners — rule buckets, 2–3 variants each, 30+ lines per language.
   * Tokens: {sleep} {work} {phone} {over} {amount} {recover} {consume}
   * ------------------------------------------------------------------ */
  var ONE_LINERS = {
    over24: {
      ko: [
        '하루는 24시간인데 {over}을 더 쓰셨습니다. 시간 도둑이신가요?',
        '24시간을 {over} 넘겼습니다. 이 영수증은 회계 감사를 권장합니다.',
        '24시간 초과. 오늘 타임머신을 쓰셨나요?'
      ],
      en: [
        'A 24-hour day, and you spent {over} extra. Time traveler?',
        'Over budget by {over}. The receipt recommends an audit.',
        'Twenty-four hours in a day. You still found {over} more.'
      ]
    },
    empty: {
      ko: [
        '텅 빈 영수증. 아직 하루가 시작되지 않았거나, 기억에서 지우고 싶은 날입니다.',
        '오늘의 영수증이 비어 있습니다. 프리셋을 골라 첫 줄을 찍어 보세요.',
        '아무것도 찍히지 않은 영수증. 가끔은 이게 제일 깔끔합니다.'
      ],
      en: [
        "A blank receipt. Either the day hasn't started, or it's one for the memory hole.",
        'Nothing on the receipt yet. Pick a preset and print your first line.',
        'An empty receipt. Some days that is the tidiest option.'
      ]
    },
    allSleep: {
      ko: [
        '수면만 가득한 영수증. 오늘은 몸이 하루를 전부 가져갔습니다.',
        '잠 {sleep}. 이 정도면 충전이 아니라 공장 초기화입니다.',
        '{sleep}을 잤습니다. 오늘의 할 일은 잘 자는 것이었나 봅니다.'
      ],
      en: [
        'Nothing but sleep on here. Your body took the whole day and left no tip.',
        '{sleep} of sleep. That is not a nap, that is a factory reset.',
        '{sleep} asleep. Apparently today had one task.'
      ]
    },
    noSleep: {
      ko: [
        '수면 0분. 오늘은 잘 자는 일을 깜빡하셨군요.',
        '잠을 안 잤습니다. 내일의 나에게는 미리 사과해 두세요.',
        '수면이 영수증에서 빠졌습니다. 회복도 한 줄 추가해 주세요.'
      ],
      en: [
        'Zero sleep. Looks like you forgot to schedule that part.',
        "No sleep on the receipt. Consider this a formal apology to tomorrow's you.",
        'Sleep is missing from this receipt. Add that line back when you can.'
      ]
    },
    sleepVeryLow: {
      ko: [
        '수면 {sleep}으로 하루를 버텼습니다. 오늘 쓰신 커피값은 전부 정당합니다.',
        '{sleep} 수면. 오늘의 판단력은 조금 의심해 보세요.',
        '잠 {sleep}. 몸이 내일의 나에게 보낸 청구서입니다.'
      ],
      en: [
        '{sleep} of sleep and a full day on top. Every coffee on here was earned.',
        "{sleep} of sleep. Maybe don't trust your own judgment until noon.",
        '{sleep} asleep. Your body has just invoiced tomorrow.'
      ]
    },
    workHeavy: {
      ko: [
        '일·공부에 {work}. 최소한 이 영수증은 오늘 뭘 했는지 기억합니다.',
        '{work} 몰두했습니다. 어깨는 아직 회의 중이겠네요.',
        '{work}을 일과 공부에 썼습니다. 이 정도면 영수증이 아니라 근무 기록입니다.'
      ],
      en: [
        '{work} of work and study. At least the receipt remembers your day.',
        '{work} deep. Somebody send this receipt to your shoulders.',
        '{work} on work and study. That is less a receipt, more a timesheet.'
      ]
    },
    phoneHeavy: {
      ko: [
        '폰과 {phone} 함께했습니다. 스크린타임이 영수증에 찍힌 날입니다.',
        '폰 보는 데 {phone}. 세상에서 가장 얇은 책을 몇 권 읽으신 셈입니다.',
        '{phone}의 스크롤. 엄지가 오늘 제일 많이 일했을지도 모릅니다.'
      ],
      en: [
        '{phone} with your phone. Screen Time, now with a receipt.',
        '{phone} of scrolling. That is a lot of thumb cardio.',
        '{phone} on the phone. Your thumb may have outworked you today.'
      ]
    },
    sleepLow: {
      ko: [
        '잠이 조금 모자랍니다. 오늘은 저녁 일찍 영수증을 닫아 보세요.',
        '수면 {sleep}. 몸이 보낸 미납 고지서 같은 날입니다.',
        '잠 {sleep}. 커피 한 잔이 아니라 한 잔 더가 필요해 보입니다.'
      ],
      en: [
        'A bit short on sleep. Maybe close the receipt a little early tonight.',
        '{sleep} of sleep. Your body is filing a late notice.',
        '{sleep} asleep. The coffee count on here makes sense.'
      ]
    },
    recoveryHigh: {
      ko: [
        '오늘은 제대로 충전했습니다. 이런 날이 있어야 다음 주가 버텨집니다.',
        '회복이 소모를 이겼습니다. 잘 쉬는 것도 실력입니다.',
        '쉬는 데 쓴 시간이 아깝지 않은 날입니다. 영수증이 꽤 건강해 보입니다.'
      ],
      en: [
        'Well charged today. Days like this are why next week is survivable.',
        'Recovery beat burnout. Resting is a skill, and you used it.',
        'A restful one. This may be the healthiest receipt we have printed.'
      ]
    },
    consumeHigh: {
      ko: [
        '소모가 회복을 이겼습니다. 내일 영수증에는 휴식을 한 줄 추가해 보세요.',
        '오늘은 쓴 시간이 더 많았습니다. 몸값은 내일 치러야겠네요.',
        '회복이 조금 부족했습니다. 내일은 아무것도 안 하는 시간을 예약해 두세요.'
      ],
      en: [
        "Burnout outscored recovery. Add one line of rest to tomorrow's receipt.",
        'More spent than recharged today. Your body will invoice you tomorrow.',
        'Recovery came up short. Book some do-nothing time for tomorrow.'
      ]
    },
    spendHigh: {
      ko: [
        '지출 {amount}. 지갑이 오늘 하루 참 고생했습니다.',
        '{amount} 지출. 영수증이 아니라 청구서처럼 보입니다.',
        '오늘은 {amount}을 쓰셨습니다. 이 정도면 카드사에서 안부 전화가 올 만합니다.'
      ],
      en: [
        '{amount} spent. Your wallet did the heavy lifting today.',
        '{amount}. This is starting to look less like a receipt and more like an invoice.',
        '{amount} gone today. Your card issuer may check in on you.'
      ]
    },
    spendZero: {
      ko: [
        '쓴 돈 0원. 오늘의 영수증은 이상하게 뿌듯합니다.',
        '지출 없이 하루를 마쳤습니다. 오늘은 아주 경제적인 날입니다.',
        '지갑을 열지 않고 하루를 끝냈습니다. 이 영수증은 액자에 걸어 두세요.'
      ],
      en: [
        "Spent nothing today. Oddly satisfying, isn't it.",
        'Zero spent. A rare, dignified receipt.',
        'You closed the day without opening your wallet. Frame this one.'
      ]
    },
    balanced: {
      ko: [
        '회복과 소모가 적당히 맞았습니다. 오늘은 반반, 나쁘지 않은 하루입니다.',
        '잘 버텨내고 잘 쉬었습니다. 반올림하면 좋은 날입니다.',
        '쓰는 만큼 채웠습니다. 이런 날이 쌓여서 한 달이 됩니다.'
      ],
      en: [
        'A fair split between effort and rest. Solid day.',
        'Balanced enough. Rounded to a good day.',
        'You spent it and refilled it in equal measure. That is how months hold together.'
      ]
    },
    fallback: {
      ko: [
        '오늘도 무사히 계산됐습니다. 내일 영수증은 조금 더 가벼워지길.',
        '하루 정산 완료. 반올림해서 좋은 날로 칩니다.',
        '큰 일은 없었지만, 한 줄 한 줄 오늘을 썼습니다.',
        '계산 결과: 평범한 하루. 평범한 하루는 생각보다 드뭅니다.'
      ],
      en: [
        "Everything adds up. Here's to a lighter receipt tomorrow.",
        'Day settled. Rounded to a good one.',
        'Nothing dramatic, just a day spent line by line.',
        'The total: an ordinary day. Ordinary days are rarer than they look.'
      ]
    }
  };

  var RULES = [
    { id: 'over24',      test: function (m) { return m.over24 > 0; } },
    { id: 'empty',       test: function (m) { return m.itemsCount === 0; } },
    { id: 'allSleep',    test: function (m) { return m.totalMinutes > 0 && m.sleepMinutes >= 1380; } },
    { id: 'noSleep',     test: function (m) { return m.itemsCount > 0 && m.sleepMinutes === 0; } },
    { id: 'sleepVeryLow', test: function (m) { return m.sleepMinutes > 0 && m.sleepMinutes <= 240; } },
    { id: 'workHeavy',   test: function (m) { return m.workMinutes >= 600; } },
    { id: 'phoneHeavy',  test: function (m) { return m.phoneMinutes >= 180; } },
    { id: 'sleepLow',    test: function (m) { return m.sleepMinutes > 240 && m.sleepMinutes <= 390; } },
    { id: 'recoveryHigh', test: function (m) { return m.recoverRatio != null && m.recoverRatio >= 0.6; } },
    { id: 'consumeHigh', test: function (m) { return m.recoverRatio != null && m.recoverRatio <= 0.35 && m.totalMinutes > 0; } },
    { id: 'spendHigh',   test: function (m) { return m.totalAmount >= 50000; } },
    { id: 'spendZero',   test: function (m) { return m.totalAmount === 0 && m.totalMinutes > 0; } },
    { id: 'balanced',    test: function (m) { return m.recoverRatio != null && m.recoverRatio > 0.35 && m.recoverRatio < 0.6 && m.sleepMinutes >= 420; } },
    { id: 'fallback',    test: function () { return true; } }
  ];

  /* ------------------------------------------------------------------ *
   * Small helpers
   * ------------------------------------------------------------------ */
  function clampInt(v, lo, hi) {
    var n = Math.floor(Number(v));
    if (!isFinite(n)) n = 0;
    if (n < lo) n = lo;
    if (n > hi) n = hi;
    return n;
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function pad4(n) { return ('000' + n).slice(-4); }

  function hashInt(str) {
    var h = 5381;
    var s = String(str);
    for (var i = 0; i < s.length; i++) h = (((h << 5) + h) ^ s.charCodeAt(i)) | 0;
    return h >>> 0;
  }

  function getCategory(id) { return CATEGORY_MAP[id] || CATEGORY_MAP.custom; }

  function catName(id, lang) {
    var c = getCategory(id);
    return lang === 'en' ? c.en : c.ko;
  }

  function displayName(item, lang) {
    if (item && typeof item.label === 'string' && item.label.trim() !== '') return item.label.trim();
    if (item && item.labelKey && LABEL_KEYS[item.labelKey]) {
      return lang === 'en' ? LABEL_KEYS[item.labelKey].en : LABEL_KEYS[item.labelKey].ko;
    }
    return catName(item && item.cat, lang);
  }

  function fmtNum(n) {
    var v = Math.round(Number(n) || 0);
    var neg = v < 0;
    v = Math.abs(v);
    var s = String(v);
    var out = '';
    while (s.length > 3) { out = ',' + s.slice(-3) + out; s = s.slice(0, -3); }
    return (neg ? '-' : '') + s + out;
  }
  function fmtWon(n) { return '₩' + fmtNum(n); }

  /* compact receipt time: 6h 30m / 0h 05m */
  function fmtHM(minutes) {
    var m = Math.max(0, Math.round(Number(minutes) || 0));
    var h = Math.floor(m / 60);
    return h + 'h ' + pad2(m % 60) + 'm';
  }

  /* natural duration: ko 6시간 30분 / en 6h 30m */
  function fmtDur(minutes, lang) {
    var m = Math.max(0, Math.round(Number(minutes) || 0));
    var h = Math.floor(m / 60);
    var r = m % 60;
    if (lang === 'en') {
      if (h && r) return h + 'h ' + r + 'm';
      if (h) return h + 'h';
      return r + 'm';
    }
    if (h && r) return h + '시간 ' + r + '분';
    if (h) return h + '시간';
    return r + '분';
  }

  var WD_KO = ['일', '월', '화', '수', '목', '금', '토'];
  var WD_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var MO_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function parseIsoDate(iso) {
    if (typeof iso !== 'string') return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    if (y < 1900 || y > 2999) return null;
    var dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return { y: y, mo: mo, d: d, wd: dt.getUTCDay() };
  }

  function isValidIsoDate(iso) { return parseIsoDate(iso) !== null; }

  function todayIso(now) {
    var d = now instanceof Date ? now : new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function formatDate(iso, lang) {
    var p = parseIsoDate(iso);
    if (!p) return String(iso || '');
    if (lang === 'en') return MO_EN[p.mo - 1] + ' ' + p.d + ', ' + p.y + ' (' + WD_EN[p.wd] + ')';
    return p.y + '.' + pad2(p.mo) + '.' + pad2(p.d) + ' (' + WD_KO[p.wd] + ')';
  }

  /* display width: CJK / fullwidth = 2, ASCII = 1 */
  function charW(ch) {
    var cp = ch.codePointAt(0);
    if (cp === 0) return 0;
    if (cp >= 0x300 && cp <= 0x36F) return 0; /* combining marks */
    if (
      (cp >= 0x1100 && cp <= 0x115F) ||
      cp === 0x2329 || cp === 0x232A ||
      (cp >= 0x2E80 && cp <= 0xA4CF && cp !== 0x303F) ||
      (cp >= 0xAC00 && cp <= 0xD7A3) ||
      (cp >= 0xF900 && cp <= 0xFAFF) ||
      (cp >= 0xFE30 && cp <= 0xFE4F) ||
      (cp >= 0xFF00 && cp <= 0xFF60) ||
      (cp >= 0xFFE0 && cp <= 0xFFE6) ||
      (cp >= 0x20000 && cp <= 0x3FFFD)
    ) return 2;
    return 1;
  }

  function dispWidth(str) {
    var w = 0;
    for (var ch of String(str == null ? '' : str)) w += charW(ch);
    return w;
  }

  function padEndW(str, width) {
    var s = String(str == null ? '' : str);
    var w = dispWidth(s);
    return w >= width ? s : s + ' '.repeat(width - w);
  }
  function padStartW(str, width) {
    var s = String(str == null ? '' : str);
    var w = dispWidth(s);
    return w >= width ? s : ' '.repeat(width - w) + s;
  }
  function centerW(str, width) {
    var s = String(str == null ? '' : str);
    var w = dispWidth(s);
    if (w >= width) return s;
    var left = Math.floor((width - w) / 2);
    return ' '.repeat(left) + s + ' '.repeat(width - w - left);
  }
  function truncateW(str, width) {
    var s = String(str == null ? '' : str);
    if (dispWidth(s) <= width) return s;
    var out = '';
    var w = 0;
    for (var ch of s) {
      var cw = charW(ch);
      if (w + cw > width - 1) break;
      out += ch;
      w += cw;
    }
    return out + '…';
  }

  /* word/char wrap by display width */
  function wrapDisplay(text, maxWidth) {
    var lines = [];
    var paras = String(text == null ? '' : text).split('\n');
    for (var p = 0; p < paras.length; p++) {
      var para = paras[p];
      if (para === '') { lines.push(''); continue; }
      var line = '';
      var lw = 0;
      for (var ch of para) {
        var cw = charW(ch);
        if (lw + cw > maxWidth && line !== '') {
          var sp = line.lastIndexOf(' ');
          // Prefer a word/space boundary for every script (Korean included) so a
          // punctuation mark or a syllable never spills onto a line of its own.
          if (sp > 0) {
            lines.push(line.slice(0, sp));
            line = line.slice(sp + 1) + ch;
          } else {
            lines.push(line);
            line = ch === ' ' ? '' : ch;
          }
          lw = dispWidth(line);
        } else {
          line += ch;
          lw += cw;
        }
      }
      if (line !== '' || para === '') lines.push(line);
    }
    return lines;
  }

  /* ------------------------------------------------------------------ *
   * Computation
   * ------------------------------------------------------------------ */
  function compute(state) {
    var items = (state && Array.isArray(state.items)) ? state.items : [];
    var totalMinutes = 0, totalAmount = 0;
    var sleepMinutes = 0, recoverMinutes = 0, consumeMinutes = 0, neutralMinutes = 0;
    var phoneMinutes = 0, workMinutes = 0;
    var sigParts = [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i] || {};
      var cat = getCategory(it.cat);
      var m = clampInt(it.minutes, 0, MAX_MINUTES_ITEM);
      var a = clampInt(it.amount, 0, MAX_AMOUNT);
      totalMinutes += m;
      totalAmount += a;
      if (cat.kind === 'recover') recoverMinutes += m;
      else if (cat.kind === 'consume') consumeMinutes += m;
      else neutralMinutes += m;
      if (cat.id === 'sleep') sleepMinutes += m;
      if (cat.id === 'phone') phoneMinutes += m;
      if (cat.id === 'work') workMinutes += m;
      sigParts.push([cat.id, it.labelKey || '', it.label || '', m, a].join(':'));
    }
    var over24 = Math.max(0, totalMinutes - DAY_MINUTES);
    var unaccounted = Math.max(0, DAY_MINUTES - totalMinutes);
    var awakeMinutes = Math.max(0, totalMinutes - sleepMinutes);
    var base = recoverMinutes + consumeMinutes;
    var recoverRatio = base > 0 ? recoverMinutes / base : null;
    var recoverPct = recoverRatio == null ? null : Math.round(recoverRatio * 100);
    var consumePct = recoverRatio == null ? null : 100 - recoverPct;
    var valuePerHour = awakeMinutes > 0 ? Math.round(totalAmount / (awakeMinutes / 60)) : null;
    var signature = String(state && state.date ? state.date : '') + '|' + sigParts.join(';');
    var serial = pad4(hashInt(signature) % 10000);
    var datePart = (state && isValidIsoDate(state.date)) ? state.date.replace(/-/g, '') : '00000000';

    return {
      itemsCount: items.length,
      totalMinutes: totalMinutes,
      totalAmount: totalAmount,
      sleepMinutes: sleepMinutes,
      awakeMinutes: awakeMinutes,
      recoverMinutes: recoverMinutes,
      consumeMinutes: consumeMinutes,
      neutralMinutes: neutralMinutes,
      phoneMinutes: phoneMinutes,
      workMinutes: workMinutes,
      over24: over24,
      unaccounted: unaccounted,
      recoverRatio: recoverRatio,
      recoverPct: recoverPct,
      consumePct: consumePct,
      valuePerHour: valuePerHour,
      serial: serial,
      signature: signature,
      receiptNo: datePart + '-' + serial,
      barcodeCode: 'LR' + datePart + serial
    };
  }

  function fillTokens(line, m, lang) {
    var map = {
      sleep: fmtDur(m.sleepMinutes, lang),
      work: fmtDur(m.workMinutes, lang),
      phone: fmtDur(m.phoneMinutes, lang),
      over: fmtDur(m.over24, lang),
      amount: fmtWon(m.totalAmount),
      recover: fmtDur(m.recoverMinutes, lang),
      consume: fmtDur(m.consumeMinutes, lang)
    };
    return String(line).replace(/\{(\w+)\}/g, function (all, key) {
      return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : all;
    });
  }

  function oneLinerBucket(m) {
    for (var i = 0; i < RULES.length; i++) {
      if (RULES[i].test(m)) return RULES[i].id;
    }
    return 'fallback';
  }

  function pickOneLiner(m, lang, offset) {
    var bucket = oneLinerBucket(m);
    var set = ONE_LINERS[bucket][lang === 'en' ? 'en' : 'ko'];
    var base = hashInt(m.signature + '|' + bucket) % set.length;
    var idx = ((base + Math.floor(Number(offset) || 0)) % set.length + set.length) % set.length;
    return {
      bucket: bucket,
      text: fillTokens(set[idx], m, lang === 'en' ? 'en' : 'ko'),
      index: idx,
      count: set.length
    };
  }

  /* ------------------------------------------------------------------ *
   * Code 39 barcode (bars only). Pattern: 9 elements per char, '1' wide.
   * ------------------------------------------------------------------ */
  var CODE39 = {
    '0': '000110100', '1': '100100001', '2': '001100001', '3': '101100000', '4': '000110001',
    '5': '100110000', '6': '001110000', '7': '000100101', '8': '100100100', '9': '001100100',
    'A': '100001001', 'B': '001001001', 'C': '101001000', 'D': '000011001', 'E': '100011000',
    'F': '001011000', 'G': '000001101', 'H': '100001100', 'I': '001001100', 'J': '000011100',
    'K': '100000011', 'L': '001000011', 'M': '101000010', 'N': '000010011', 'O': '100010010',
    'P': '001010010', 'Q': '000000111', 'R': '100000110', 'S': '001000110', 'T': '000010110',
    'U': '110000001', 'V': '011000001', 'W': '111000000', 'X': '010010001', 'Y': '110010000',
    'Z': '011010000', '-': '010000101', '.': '110000100', ' ': '011000100', '$': '010101000',
    '/': '010100010', '+': '010001010', '%': '000101010', '*': '010010100'
  };

  /* Returns { modules: [{bar:boolean, w:1|3}], totalWidth, text } or null */
  function code39Bars(text) {
    var raw = String(text == null ? '' : text).toUpperCase();
    if (!raw) return null;
    var full = '*' + raw + '*';
    for (var i = 0; i < full.length; i++) {
      if (!Object.prototype.hasOwnProperty.call(CODE39, full.charAt(i))) return null;
    }
    var modules = [];
    for (var c = 0; c < full.length; c++) {
      var pat = CODE39[full.charAt(c)];
      for (var e = 0; e < 9; e++) {
        var w = pat.charAt(e) === '1' ? 3 : 1;
        modules.push({ bar: e % 2 === 0, w: w });
      }
      if (c < full.length - 1) modules.push({ bar: false, w: 1 });
    }
    var total = 0;
    for (var k = 0; k < modules.length; k++) total += modules[k].w;
    return { modules: modules, totalWidth: total, text: raw };
  }

  /* ------------------------------------------------------------------ *
   * View model for DOM receipt and canvas PNG
   * ------------------------------------------------------------------ */
  function safeTitle(state, lang) {
    var t = state && typeof state.title === 'string' ? state.title.trim() : '';
    if (t !== '') return t.slice(0, MAX_TITLE);
    return TEXT[lang === 'en' ? 'en' : 'ko'].defaultTitle;
  }

  function buildReceipt(state, lang, opts) {
    opts = opts || {};
    lang = lang === 'en' ? 'en' : 'ko';
    var T = TEXT[lang];
    var m = compute(state);
    var items = (state && Array.isArray(state.items)) ? state.items : [];
    var lines = items.map(function (it) {
      var cat = getCategory(it.cat);
      var mins = clampInt(it.minutes, 0, MAX_MINUTES_ITEM);
      var amt = clampInt(it.amount, 0, MAX_AMOUNT);
      return {
        name: displayName(it, lang),
        cat: cat.id,
        kind: cat.kind,
        minutes: mins,
        amount: amt,
        timeText: mins > 0 ? fmtHM(mins) : T.receiptNoDash,
        amtText: amt > 0 ? fmtNum(amt) : T.receiptNoDash
      };
    });
    var one = pickOneLiner(m, lang, opts.offset || 0);
    var barcode = code39Bars(m.barcodeCode);
    var rawDate = state && isValidIsoDate(state.date) ? state.date : todayIso(opts.now);
    var ratioShares = { recover: 0, consume: 0, neutral: 0 };
    if (m.totalMinutes > 0) {
      ratioShares.recover = m.recoverMinutes / m.totalMinutes;
      ratioShares.consume = m.consumeMinutes / m.totalMinutes;
      ratioShares.neutral = m.neutralMinutes / m.totalMinutes;
    }
    return {
      lang: lang,
      T: T,
      title: safeTitle(state, lang),
      receiptNo: m.receiptNo,
      barcodeCode: m.barcodeCode,
      barcode: barcode,
      dateText: formatDate(rawDate, lang),
      storeName: T.storeName,
      storeSub: T.storeSub,
      storeHours: T.storeHours,
      items: lines,
      empty: lines.length === 0,
      metrics: m,
      unaccounted: {
        label: T.unaccounted,
        timeText: fmtHM(m.unaccounted),
        zero: m.unaccounted === 0,
        over: m.over24 > 0,
        overLabel: T.over24Label,
        overTimeText: m.over24 > 0 ? fmtHM(m.over24) : null
      },
      summary: {
        totalTime: fmtHM(m.totalMinutes) + ' / 24h',
        totalAmount: fmtWon(m.totalAmount),
        valuePerHour: m.valuePerHour == null ? T.receiptNoDash : fmtWon(m.valuePerHour) + '/h',
        balance: m.recoverPct == null ? T.receiptNoDash : m.recoverPct + ' : ' + m.consumePct,
        valueNote: T.valueNote
      },
      ratio: {
        recoverMinutes: m.recoverMinutes,
        consumeMinutes: m.consumeMinutes,
        neutralMinutes: m.neutralMinutes,
        recoverPct: m.recoverPct,
        consumePct: m.consumePct,
        shares: ratioShares,
        legend: [
          { kind: 'recover', label: T.legendRecover, timeText: fmtHM(m.recoverMinutes) },
          { kind: 'consume', label: T.legendConsume, timeText: fmtHM(m.consumeMinutes) },
          { kind: 'neutral', label: T.legendNeutral, timeText: fmtHM(m.neutralMinutes) }
        ]
      },
      oneLiner: {
        label: T.verdictLabel,
        text: one.text,
        quoted: '“' + one.text + '”',
        bucket: one.bucket,
        index: one.index,
        count: one.count
      }
    };
  }

  /* ------------------------------------------------------------------ *
   * Plain-text receipt (32 display columns) for chat / notes / X
   * ------------------------------------------------------------------ */
  function buildTextReceipt(state, lang, opts) {
    opts = opts || {};
    var W = 38;
    var R = buildReceipt(state, lang, opts);
    var T = R.T;
    var ruleDash = '-'.repeat(W);
    var ruleDouble = '='.repeat(W);
    var out = [];
    function centered(text) {
      var wrapped = wrapDisplay(text, W);
      for (var k = 0; k < wrapped.length; k++) out.push(centerW(wrapped[k], W));
    }
    // Pack whole segments (e.g. "회복 10h 30m") into centered lines so a label
    // and its time never split across lines.
    function centeredPacked(parts, sep) {
      var line = '';
      for (var k = 0; k < parts.length; k++) {
        var candidate = line === '' ? parts[k] : line + sep + parts[k];
        if (line !== '' && dispWidth(candidate) > W) {
          centered(line);
          line = parts[k];
        } else {
          line = candidate;
        }
      }
      if (line !== '') centered(line);
    }
    out.push(ruleDouble);
    centered(T.storeName);
    centered(T.storeSub);
    centered(T.storeHours);
    out.push(ruleDash);
    out.push(padEndW(T.metaNo, 12) + padStartW(R.receiptNo, W - 12));
    out.push(padEndW(T.metaDate, 12) + padStartW(R.dateText, W - 12));
    out.push(padEndW(T.metaTitle, 12) + padStartW(truncateW(R.title, W - 12), W - 12));
    out.push(ruleDash);
    var nameW = W - 19;
    out.push(padEndW(T.itemCol, nameW) + ' ' + padStartW(T.timeCol, 7) + ' ' + padStartW(T.amtCol, 10));
    out.push(ruleDash);
    if (R.empty) {
      centered(T.emptyReceipt1);
      centered(T.emptyReceipt2);
    } else {
      for (var i = 0; i < R.items.length; i++) {
        var it = R.items[i];
        out.push(padEndW(truncateW(it.name, nameW), nameW) + ' ' + padStartW(truncateW(it.timeText, 7), 7) + ' ' + padStartW(truncateW(it.amtText, 10), 10));
      }
    }
    out.push(ruleDash);
    out.push(padEndW(truncateW(T.unaccounted, W - 8), W - 8) + padStartW(R.unaccounted.timeText, 8));
    if (R.unaccounted.over) {
      out.push(padEndW(truncateW(T.over24Label, W - 9), W - 9) + padStartW('+' + R.unaccounted.overTimeText, 9));
    }
    out.push(ruleDash);
    out.push(padEndW(truncateW(T.totalTimeLabel, W - 14), W - 14) + padStartW(R.summary.totalTime, 14));
    out.push(padEndW(truncateW(T.totalAmtLabel, W - 14), W - 14) + padStartW(R.summary.totalAmount, 14));
    out.push(padEndW(truncateW(T.valueLabel, W - 14), W - 14) + padStartW(R.summary.valuePerHour, 14));
    out.push(padEndW(truncateW(T.balanceLabel, W - 14), W - 14) + padStartW(R.summary.balance, 14));
    centered(R.summary.valueNote);
    /* ratio bar (20 cells) */
    var cells = 20;
    var recCells = R.metrics.totalMinutes > 0 ? Math.round(R.ratio.shares.recover * cells) : 0;
    var conCells = R.metrics.totalMinutes > 0 ? Math.round(R.ratio.shares.consume * cells) : 0;
    if (recCells + conCells > cells) conCells = Math.max(0, cells - recCells);
    var neuCells = Math.max(0, cells - recCells - conCells);
    out.push(centerW('[' + '#'.repeat(recCells) + '+'.repeat(conCells) + '.'.repeat(neuCells) + '] ' + (R.metrics.recoverPct == null ? '—' : R.metrics.recoverPct + ':' + R.metrics.consumePct), W));
    centeredPacked(
      [T.legendRecover + ' ' + fmtHM(R.ratio.recoverMinutes), T.legendConsume + ' ' + fmtHM(R.ratio.consumeMinutes), T.legendNeutral + ' ' + fmtHM(R.ratio.neutralMinutes)],
      ' · '
    );
    out.push(ruleDash);
    centered(T.verdictLabel);
    centered(R.oneLiner.quoted);
    out.push(ruleDash);
    if (R.barcode) {
      var bs = '';
      for (var b = 0; b < R.barcode.modules.length; b++) {
        var mod = R.barcode.modules[b];
        bs += (mod.bar ? '█' : ' ').repeat(mod.w);
      }
      var start = Math.max(0, Math.floor((dispWidth(bs) - W) / 2));
      var sliced = '';
      var pos = 0;
      for (var ch of bs) {
        var cw = charW(ch);
        if (pos >= start && dispWidth(sliced) + cw <= W) sliced += ch;
        pos += cw;
        if (dispWidth(sliced) >= W) break;
      }
      out.push(sliced || bs.slice(0, W));
      centered(R.barcodeCode.split('').join(' '));
    }
    centered(T.thanks1);
    centered(T.thanks2);
    centered(T.tagline);
    centered(T.privacy1);
    centered(T.privacy2);
    out.push(ruleDouble);
    return out.join('\n');
  }

  /* ------------------------------------------------------------------ *
   * Share link codec (base64url of compact JSON, UTF-8 safe)
   * ------------------------------------------------------------------ */
  function b64Encode(str) {
    if (typeof TextEncoder !== 'undefined' && typeof btoa === 'function') {
      var bytes = new TextEncoder().encode(str);
      var bin = '';
      for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }
    if (typeof Buffer !== 'undefined') return Buffer.from(str, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return '';
  }
  function b64Decode(code) {
    var c = String(code || '').replace(/-/g, '+').replace(/_/g, '/');
    while (c.length % 4) c += '=';
    if (typeof atob === 'function' && typeof TextDecoder !== 'undefined') {
      var bin = atob(c);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new TextDecoder().decode(bytes);
    }
    if (typeof Buffer !== 'undefined') return Buffer.from(c, 'base64').toString('utf8');
    throw new Error('no base64');
  }

  function sanitizeState(raw, now) {
    if (!raw || typeof raw !== 'object') return null;
    var lang = raw.lang === 'en' ? 'en' : 'ko';
    var theme = THEME_IDS.indexOf(raw.theme) >= 0 ? raw.theme : 'classic';
    var date = isValidIsoDate(raw.date) ? raw.date : todayIso(now);
    var title = typeof raw.title === 'string' ? raw.title.trim().slice(0, MAX_TITLE) : '';
    var srcItems = Array.isArray(raw.items) ? raw.items : [];
    var items = [];
    for (var i = 0; i < srcItems.length && items.length < MAX_ITEMS; i++) {
      var it = srcItems[i];
      if (!it || typeof it !== 'object') continue;
      var cat = (typeof it.cat === 'string' && CATEGORY_MAP[it.cat]) ? it.cat : 'custom';
      var labelKey = (typeof it.labelKey === 'string' && LABEL_KEYS[it.labelKey]) ? it.labelKey : null;
      var label = typeof it.label === 'string' ? it.label.trim().slice(0, MAX_LABEL) : '';
      items.push({
        id: 'i' + (items.length + 1),
        cat: cat,
        labelKey: labelKey,
        label: label || null,
        minutes: clampInt(it.minutes, 0, MAX_MINUTES_ITEM),
        amount: clampInt(it.amount, 0, MAX_AMOUNT)
      });
    }
    return { title: title, date: date, theme: theme, lang: lang, items: items };
  }

  function encodeShare(state) {
    var data = {
      v: 1,
      t: (state && typeof state.title === 'string') ? state.title.trim().slice(0, MAX_TITLE) : '',
      d: (state && isValidIsoDate(state.date)) ? state.date : '',
      th: (state && THEME_IDS.indexOf(state.theme) >= 0) ? state.theme : 'classic',
      l: (state && state.lang === 'en') ? 'en' : 'ko',
      i: ((state && Array.isArray(state.items)) ? state.items : []).slice(0, MAX_ITEMS).map(function (it) {
        var cat = (it && CATEGORY_MAP[it.cat]) ? it.cat : 'custom';
        return [cat, (it && it.labelKey && LABEL_KEYS[it.labelKey]) ? it.labelKey : '', (it && typeof it.label === 'string') ? it.label.trim().slice(0, MAX_LABEL) : '', clampInt(it && it.minutes, 0, MAX_MINUTES_ITEM), clampInt(it && it.amount, 0, MAX_AMOUNT)];
      })
    };
    return b64Encode(JSON.stringify(data));
  }

  function decodeShare(code, now) {
    try {
      if (typeof code !== 'string' || !/^[A-Za-z0-9_-]{1,12000}$/.test(code)) return null;
      var json = JSON.parse(b64Decode(code));
      if (!json || json.v !== 1) return null;
      return sanitizeState({
        title: json.t,
        date: json.d,
        theme: json.th,
        lang: json.l,
        items: (Array.isArray(json.i) ? json.i : []).map(function (row) {
          if (!Array.isArray(row)) return null;
          return { cat: row[0], labelKey: row[1] || null, label: row[2] || null, minutes: row[3], amount: row[4] };
        }).filter(Boolean)
      }, now);
    } catch (err) {
      return null;
    }
  }

  /* ------------------------------------------------------------------ *
   * Preset helpers
   * ------------------------------------------------------------------ */
  function getPreset(id) {
    for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].id === id) return PRESETS[i];
    return null;
  }

  function stateFromPreset(preset, base, idPrefix) {
    var prefix = idPrefix || 'p';
    var state = {
      title: base && typeof base.title === 'string' ? base.title : '',
      date: base && isValidIsoDate(base.date) ? base.date : todayIso(),
      theme: base && THEME_IDS.indexOf(base.theme) >= 0 ? base.theme : 'classic',
      lang: base && base.lang === 'en' ? 'en' : 'ko',
      items: preset.items.map(function (row, idx) {
        return { id: prefix + (idx + 1), cat: row[0], labelKey: row[1], label: null, minutes: row[2], amount: row[3] };
      })
    };
    return sanitizeState(state, base && base.now);
  }

  function presetMeta(preset) {
    var state = stateFromPreset(preset, {});
    var m = compute(state);
    return { totalMinutes: m.totalMinutes, totalAmount: m.totalAmount, itemsCount: m.itemsCount };
  }

  function makeItem(catId, id, overrides) {
    var cat = getCategory(catId);
    var item = { id: id || ('i' + Date.now().toString(36)), cat: cat.id, labelKey: null, label: null, minutes: cat.defMinutes, amount: cat.defAmount };
    if (overrides) for (var k in overrides) if (Object.prototype.hasOwnProperty.call(overrides, k)) item[k] = overrides[k];
    return item;
  }

  function t(lang, key) {
    var table = TEXT[lang === 'en' ? 'en' : 'ko'];
    return Object.prototype.hasOwnProperty.call(table, key) ? table[key] : key;
  }

  function tf(lang, key, vars) {
    var s = t(lang, key);
    if (!vars) return s;
    return s.replace(/\{(\w+)\}/g, function (all, k) { return Object.prototype.hasOwnProperty.call(vars, k) ? vars[k] : all; });
  }

  return {
    VERSION: VERSION,
    DAY_MINUTES: DAY_MINUTES,
    MAX_ITEMS: MAX_ITEMS,
    MAX_LABEL: MAX_LABEL,
    MAX_TITLE: MAX_TITLE,
    MAX_MINUTES_ITEM: MAX_MINUTES_ITEM,
    MAX_AMOUNT: MAX_AMOUNT,
    CATEGORIES: CATEGORIES,
    CATEGORY_MAP: CATEGORY_MAP,
    QUICK_ADD_IDS: QUICK_ADD_IDS,
    LABEL_KEYS: LABEL_KEYS,
    THEMES: THEMES,
    THEME_IDS: THEME_IDS,
    PALETTES: PALETTES,
    PRESETS: PRESETS,
    DEFAULT_PRESET_ID: DEFAULT_PRESET_ID,
    TEXT: TEXT,
    ONE_LINERS: ONE_LINERS,
    RULES: RULES,
    CODE39: CODE39,
    clampInt: clampInt,
    hashInt: hashInt,
    getCategory: getCategory,
    catName: catName,
    displayName: displayName,
    fmtNum: fmtNum,
    fmtWon: fmtWon,
    fmtHM: fmtHM,
    fmtDur: fmtDur,
    parseIsoDate: parseIsoDate,
    isValidIsoDate: isValidIsoDate,
    todayIso: todayIso,
    formatDate: formatDate,
    charW: charW,
    dispWidth: dispWidth,
    padEndW: padEndW,
    padStartW: padStartW,
    centerW: centerW,
    truncateW: truncateW,
    wrapDisplay: wrapDisplay,
    compute: compute,
    fillTokens: fillTokens,
    oneLinerBucket: oneLinerBucket,
    pickOneLiner: pickOneLiner,
    code39Bars: code39Bars,
    buildReceipt: buildReceipt,
    buildTextReceipt: buildTextReceipt,
    sanitizeState: sanitizeState,
    encodeShare: encodeShare,
    decodeShare: decodeShare,
    getPreset: getPreset,
    stateFromPreset: stateFromPreset,
    presetMeta: presetMeta,
    makeItem: makeItem,
    t: t,
    tf: tf
  };
});

import type { onboardingEn } from "./onboardingI18n.ts";

export const onboardingAr: Record<keyof typeof onboardingEn, string> = {
  // Navigation & Help page header
  "nav.Help": "المساعدة",
  "header.subtitle.Help": "أدلة وإجابات وجولات تفاعلية لاستخدام {app}.",

  // Recommended categories
  "recCat.button": "إضافة الفئات الموصى بها",
  "recCat.title": "الفئات الموصى بها",
  "recCat.subtitle":
    "تطابق هذه الفئات الـ 12 نموذج التصنيف المدمج في {app} حتى تصل اقتراحات رسائل البنك والاستيراد إلى الفئة الصحيحة مباشرة.",
  "recCat.alreadyHave": "موجودة لديك",
  "recCat.incomeExtraTitle": "فئة دخل اختيارية",
  "recCat.incomeExtraHint":
    "لا تملك الفئات نوع دخل أو مصروف. حدد هذه الفئة لتصنيف الراتب والإيداعات بدل بقائها غير مصنفة.",
  "recCat.selectAll": "تحديد الكل",
  "recCat.clearAll": "إلغاء الكل",
  "recCat.applyCreate": "إنشاء {count} فئات",
  "recCat.applyCreateOne": "إنشاء فئة واحدة",
  "recCat.applyLinkOnly": "ربط {count} فئات موجودة",
  "recCat.applyDone": "تم تجهيز الفئات وربطها بالاقتراحات التلقائية.",
  "recCat.creating": "جارٍ إنشاء الفئات…",
  "recCat.queueLabel": "إضافة {count} فئات موصى بها",

  // Onboarding welcome & chrome
  "tour.welcomeTitle": "مرحباً بك في {app}",
  "tour.welcomeBody":
    "يجمع {app} حساباتك ومصروفاتك وميزانياتك الشهرية في دفتر واحد هادئ. لنضبط الأساسيات ونأخذ جولة سريعة.",
  "tour.welcomeEstimate": "حوالي 3 دقائق",
  "tour.start": "ابدأ",
  "tour.later": "لاحقاً",
  "tour.skipSetup": "تخطي الإعداد",
  "tour.stepOf": "الخطوة {current} من {total}",
  "tour.chapters": "الفصول",
  "tour.back": "السابق",
  "tour.next": "التالي",
  "tour.done": "تم",
  "tour.skipChapter": "تخطي هذا الفصل",
  "tour.menu": "خيارات الجولة",
  "tour.pause": "إيقاف مؤقت",
  "tour.exit": "إنهاء الجولة",
  "tour.resume": "متابعة",
  "tour.restart": "إعادة تشغيل الجولة",
  "tour.continueWalkthrough": "متابعة الجولة",
  "tour.pickChapter": "اختر فصلاً",
  "tour.actionHint": "أكمل الخطوة المحددة للمتابعة",
  "tour.pausedPill": "الجولة متوقفة مؤقتاً — أكمل هذه الخطوة وسنواصل",
  "tour.showMe": "أرني",
  "tour.chapterTourLabel": "جولة ميزة",

  // Banners & chips
  "tour.pauseChip": "أكمل الإعداد ({done} من 3 مكتملة)",
  "tour.existingBannerText": "جديد: جولة إرشادية وصفحة مساعدة.",
  "tour.existingBannerCta": "افتح المساعدة",
  "tour.dismiss": "إغلاق",
  "tour.emptyTitle": "جاهز متى ما أردت",
  "tour.emptyBody":
    "أضف أول حساب لبدء تتبع أرصدتك، أو ابدأ الجولة الإرشادية.",
  "tour.emptyAddAccount": "إضافة حساب",
  "tour.emptyStartTour": "بدء الجولة",

  // Settings / More walkthrough section
  "tour.settingsTitle": "الجولة الإرشادية والمساعدة",
  "tour.settingsText":
    "أعد تشغيل الإعداد أو اختر جولة لميزة محددة أو تصفح دليل المساعدة.",
  "tour.openHelp": "افتح المساعدة",
  "tour.statusNotStarted": "لم تبدأ بعد",
  "tour.statusInProgress": "قيد التنفيذ",
  "tour.statusPaused": "متوقفة مؤقتاً ({done} من 3 فصول إعداد مكتملة)",
  "tour.statusSkipped": "تم التخطي",
  "tour.statusCompleted": "مكتملة",

  // Chapter names
  "tour.ch.basics": "الأساسيات",
  "tour.ch.accounts": "الحسابات",
  "tour.ch.categories-budgets": "الفئات والميزانيات",
  "tour.ch.getting-transactions": "إدخال المعاملات",
  "tour.ch.everyday-screens": "الشاشات اليومية",
  "tour.ch.planning": "التخطيط",
  "tour.ch.privacy-safety": "الخصوصية والأمان",
  "tour.ch.finish": "الختام",

  // Chapter 1: Basics
  "tour.step.basicsPrefs.title": "اضبط الأساسيات",
  "tour.step.basicsPrefs.body":
    "اختر العملة الرئيسية واللغة والمظهر. يمكنك تعديل أي منها لاحقاً من الإعدادات.",
  "tour.basics.currency": "العملة الرئيسية",
  "tour.basics.language": "اللغة",
  "tour.basics.theme": "المظهر",
  "tour.basics.themeLight": "فاتح",
  "tour.basics.themeDark": "داكن",
  "tour.basics.saveContinue": "حفظ ومتابعة",

  // Chapter 2: Accounts
  "tour.step.accountsSetup.title": "أضف حساباتك",
  "tour.step.accountsSetup.body":
    "الحساب هو أي حساب بنكي أو بطاقة ائتمان أو محفظة نقدية تتبعها. اختر الأنواع التي تستخدمها لإنشائها الآن.",
  "tour.step.accountsAddAction.title": "أضف أول حساب لك",
  "tour.step.accountsAddAction.body":
    "اضغط على إضافة حساب لفتح نموذج الحساب وإنشاء أول حساب.",
  "tour.accounts.existingNote":
    "لديك بالفعل {count} حسابات. يمكنك إضافة المزيد أو المتابعة.",
  "tour.accounts.existingNoteOne":
    "لديك بالفعل حساب واحد. يمكنك إضافة المزيد أو المتابعة.",
  "tour.accounts.pickKinds": "ما أنواع الحسابات التي لديك؟",
  "tour.accounts.kind.current": "حساب جارٍ",
  "tour.accounts.kind.savings": "توفير",
  "tour.accounts.kind.credit_card": "بطاقة ائتمان",
  "tour.accounts.kind.cash": "نقدي",
  "tour.accounts.name": "اسم الحساب",
  "tour.accounts.currency": "العملة",
  "tour.accounts.openingBalance": "الرصيد الافتتاحي",
  "tour.accounts.openingDate": "بتاريخ",
  "tour.accounts.statementDay": "يوم كشف الحساب (اختياري)",
  "tour.accounts.dueDay": "يوم الاستحقاق (اختياري)",
  "tour.accounts.creditHint": "أدخل رصيداً سالباً إذا كان عليك مبلغ مستحق حالياً.",
  "tour.accounts.addMyself": "سأضيف الحسابات بنفسي",
  "tour.accounts.needOne": "أضف حساباً واحداً على الأقل لإكمال هذا الفصل.",
  "tour.accounts.createContinue": "إنشاء الحسابات والمتابعة",
  "tour.accounts.saving": "جارٍ إنشاء الحسابات…",

  // Chapter 3: Categories & budgets
  "tour.step.categoriesSetup.title": "اختر فئاتك",
  "tour.step.categoriesSetup.body":
    "تجمع الفئات مصروفاتك وتُبنى عليها الميزانيات الشهرية. ابدأ بالمجموعة الموصى بها أو أنشئ فئاتك الخاصة.",
  "tour.categories.existingNote": "لديك بالفعل {count} فئات.",
  "tour.categories.existingNoteOne": "لديك بالفعل فئة واحدة.",
  "tour.categories.choiceRecommended": "استخدام الفئات الموصى بها",
  "tour.categories.choiceRecommendedDesc":
    "تضيف الفئات الـ 12 التي يعرفها نموذج التصنيف وتربطها مباشرة برسائل البنك والاستيراد.",
  "tour.categories.choiceCustom": "إنشاء فئاتي الخاصة",
  "tour.categories.choiceCustomDesc":
    "اكتب أسماء الفئات التي تناسبك مع رمز تعبيري ولون.",
  "tour.categories.choiceKeep": "الاحتفاظ بفئاتي الحالية",
  "tour.categories.choiceKeepDesc":
    "أبقِ فئاتك الحالية كما هي وانتقل إلى الميزانيات.",
  "tour.categories.customHint":
    "أضف 3 فئات على الأقل للبدء (يمكنك التعديل أو الإضافة لاحقاً في أي وقت).",
  "tour.categories.namePlaceholder": "اسم الفئة (مثل: البقالة)",
  "tour.categories.addAnother": "إضافة فئة أخرى",
  "tour.categories.removeRow": "حذف السطر",
  "tour.categories.backToChoices": "تغيير الخيار",
  "tour.categories.saveCustom": "إنشاء الفئات والمتابعة",

  "tour.step.budgetsSetup.title": "حدّد الميزانيات الشهرية",
  "tour.step.budgetsSetup.body":
    "أضف سقف إنفاق شهري اختياري لأي فئة بعملة {currency}. تبدأ الميزانية من هذا الشهر وتتكرر شهرياً.",
  "tour.budgets.existingNote": "لديك بالفعل {count} ميزانيات.",
  "tour.budgets.existingNoteOne": "لديك بالفعل ميزانية واحدة.",
  "tour.budgets.amountPlaceholder": "حد شهري اختياري",
  "tour.budgets.skipForNow": "تخطي الميزانيات الآن",
  "tour.budgets.saveContinue": "حفظ الميزانيات والمتابعة",
  "tour.budgets.saving": "جارٍ حفظ الميزانيات…",
  "tour.budgets.noCategories":
    "لا توجد فئات بعد. يمكنك إضافة الفئات والميزانيات في أي وقت لاحقاً.",

  // Chapter 4: Getting transactions in
  "tour.step.txQuickAdd.title": "إضافة سريعة في أي وقت",
  "tour.step.txQuickAdd.body":
    "اضغط على زر الإضافة (أو مفتاح N على الحاسوب) لتسجيل مصروف أو دخل أو تحويل في ثوانٍ.",
  "tour.step.txImports.title": "استيراد كشوف الحساب",
  "tour.step.txImports.body":
    "أدخل سجلك السابق عبر استيراد CSV مع قوالب البنوك المحفوظة، أو كشوف PDF، أو لصق رسائل البنك.",
  "tour.step.txSmsAndroid.title": "الالتقاط التلقائي لرسائل أندرويد",
  "tour.step.txSmsAndroid.body":
    "اربط مرسلي رسائل البنك بالحسابات التي أنشأتها ليقوم {app} بتجهيز المعاملات تلقائياً على هاتفك.",
  "tour.step.txSmsAndroid.cta": "اربط رسائل البنك الآن",
  "tour.step.txRecurringIntro.title": "تتبع الفواتير المتكررة",
  "tour.step.txRecurringIntro.body":
    "أضف الإيجار والراتب والاشتراكات ضمن المتكررة. لا تتغير الأرصدة حتى تؤكد الدفع.",

  // Chapter 5: Everyday screens
  "tour.step.everydayOverview.title": "ملخص وضعك بنظرة سريعة",
  "tour.step.everydayOverview.body":
    "تعرض النظرة العامة صافي رصيدك والدخل مقابل المصروفات وأكبر فئات الإنفاق بالعملة الرئيسية.",
  "tour.step.everydayPeriod.title": "بدّل بين الأشهر والفترات",
  "tour.step.everydayPeriod.body":
    "استخدم منتقي الفترة للتنقل بين الأشهر أو عرض العام حتى تاريخه أو اختيار نطاق مخصص.",
  "tour.step.everydayTransactions.title": "البحث والتصفية والتعديل الجماعي",
  "tour.step.everydayTransactions.body":
    "صفِّ المعاملات حسب الحساب أو النوع أو الفئة أو الوسم، وحدد عدة صفوف لتعديلها أو حذفها دفعة واحدة.",
  "tour.step.everydayInbox.title": "فرز العناصر الجديدة في الوارد",
  "tour.step.everydayInbox.body":
    "المعلّقة تحفظ تنبيهات البنك قبل الاعتماد، وغير المصنفة تجمع معاملات الدفتر بلا فئة، وغير المقروءة تجمع صيغ الرسائل التي يمكنك تعليمها ل{app}.",
  "tour.step.everydayReports.title": "اكتشف الاتجاهات في التقارير",
  "tour.step.everydayReports.body":
    "توضح التقارير توزيع إنفاقك حسب الفئة ومقارنة إنفاقك الفعلي بميزانياتك.",
  "tour.step.everydayBudgetsNav.title": "الوصول إلى الميزانيات",
  "tour.step.everydayBudgetsNav.body":
    "افتح الميزانيات من هنا لمتابعة الحدود الشهرية لكل فئة ومعرفة المتبقي من الشهر.",
  "tour.step.everydayBudgetsNav.apkBody":
    "افتح المزيد ثم اضغط على الميزانيات (أو تبويب الميزانيات في التحليلات) لمتابعة حدود الإنفاق الشهرية.",
  "tour.step.everydayBudgetsView.title": "الميزانية مقابل الإنفاق الفعلي",
  "tour.step.everydayBudgetsView.body":
    "يقارن كل شريط مصروفات هذا الشهر بسقفك المحدد لتلاحظ مبكراً أي فئة تتسارع.",

  // Chapter 6: Planning
  "tour.step.planningRecurring.title": "الفواتير القادمة والاقتراحات",
  "tour.step.planningRecurring.body":
    "تكتشف المتكررة الجهات الدورية تلقائياً وتتابع مواعيد الاستحقاق القادمة قبل خصمها.",
  "tour.step.planningGoals.title": "أهداف التوفير والمخصصات",
  "tour.step.planningGoals.body":
    "أنشئ أهدافاً للسفر أو الطوارئ أو الفواتير السنوية وسجّل مساهماتك بالوتيرة التي تناسبك.",
  "tour.step.planningNetWorth.title": "تتبع صافي الثروة الإجمالي",
  "tour.step.planningNetWorth.body":
    "اجمع حساباتك في {app} مع الاستثمارات والذهب والعقارات والالتزامات لمتابعة صافي ثروتك بمرور الوقت.",
  "tour.step.planningRules.title": "أتمتة التصنيف بالقواعد",
  "tour.step.planningRules.body":
    "تعين القواعد الفئات والوسوم وأسماء الجهات تلقائياً عند مطابقة شروطك.",

  // Chapter 7: Privacy & safety
  "tour.step.privacySecurity.title": "قفل التطبيق والأمان",
  "tour.step.privacySecurity.body":
    "فعّل رمز PIN على الجهاز وقفل الخمول من الإعدادات لحماية دفترك عند الابتعاد.",
  "tour.step.privacySmsLearning.title": "خصوصية الرسائل وتعلّم النموذج",
  "tour.step.privacySmsLearning.body":
    "تبقى نصوص الرسائل على هاتفك ولا تُرفع خام أبداً. وتعلّم التصنيف الشخصي اختياري تماماً من استيراد الرسائل.",
  "tour.step.privacyBackupHelp.title": "النسخ الاحتياطي والمساعدة دائماً",
  "tour.step.privacyBackupHelp.body":
    "صدّر بياناتك أو احفظ نسخة احتياطية من الإعدادات في أي وقت، وافتح المساعدة متى أردت تذكيراً أو جولة.",

  // Chapter 8: Finish
  "tour.step.finishSummary.title": "أنت جاهز للانطلاق",
  "tour.step.finishSummary.body":
    "إليك ملخص ما أعددته حتى الآن. يمكنك إعادة فتح هذه الجولة أو أي فصل من صفحة المساعدة في أي وقت.",
  "tour.finish.accountsCount": "{count} حسابات",
  "tour.finish.accountsCountOne": "حساب واحد",
  "tour.finish.categoriesCount": "{count} فئات",
  "tour.finish.categoriesCountOne": "فئة واحدة",
  "tour.finish.budgetsCount": "{count} ميزانيات",
  "tour.finish.budgetsCountOne": "ميزانية واحدة",
  "tour.finish.goOverview": "الذهاب إلى النظرة العامة",
  "tour.finish.openHelp": "افتح المساعدة",
  "tour.finish.addFirstTx": "أضف أول معاملة لي",

  // Help page UI
  "help.searchPlaceholder": "ابحث في الأدلة أو الميزات أو الأسئلة…",
  "help.clearSearch": "مسح البحث",
  "help.noResultsTitle": "لا توجد مقالات مطابقة",
  "help.noResultsBody": "جرّب كلمة أخرى أو امسح البحث لتصفح جميع المواضيع.",
  "help.relatedTitle": "مقالات ذات صلة",
  "help.backToList": "كل مواضيع المساعدة",
  "help.platform.web": "الويب",
  "help.platform.apk": "تطبيق أندرويد",
  "help.platform.both": "الويب وأندرويد",
  "help.contextButton": "مساعدة حول {topic}",
  "help.openFullPage": "فتح في صفحة المساعدة",
  "help.walkthroughCardTitle": "الجولة الإرشادية",
  "help.section.getting-started": "البداية",
  "help.section.adding-transactions": "إضافة المعاملات",
  "help.section.keeping-tidy": "تنظيم الدفتر",
  "help.section.planning": "التخطيط",
  "help.section.multi-currency": "المال بعملات أخرى",
  "help.section.privacy-security": "الخصوصية والأمان",
  "help.section.faq": "الأسئلة الشائعة",
};

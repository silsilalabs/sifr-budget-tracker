export const helpEn = {
  // Getting started
  "help.art.accounts.title": "Accounts & opening balances",
  "help.art.accounts.summary":
    "Track current accounts, savings, credit cards, and cash wallets in one ledger.",
  "help.art.accounts.b1":
    "Each account tracks its own currency (new accounts start in your main currency) and balance. Your opening balance sets the anchor balance as of the date you choose; transactions on or after that date move the balance forward.",
  "help.art.accounts.b2":
    "For credit cards, enter money you owe as a negative balance (for example, -1,000). You can also add optional credit limit, statement day, payment due day, and APR to unlock due-date badges and the debt payoff planner.",

  "help.art.categories.title": "Categories",
  "help.art.categories.summary":
    "Group transactions to see where your money goes and set monthly budgets.",
  "help.art.categories.b1":
    "Categories in {app} have no fixed income or expense kind — you can assign any category to expenses or income. Any transaction without a category shows up as Uncategorised.",
  "help.art.categories.b2":
    "Customize each category with a name, description, emoji, and colour on the Categories page.",

  "help.art.recommended-categories.title": "Recommended categories",
  "help.art.recommended-categories.summary":
    "Create the 12 categories {app}'s built-in categorisation model already knows.",
  "help.art.recommended-categories.b1":
    "Choosing Add recommended categories creates up to 12 standard categories matching {app}'s Ledger model and maps them directly so bank SMS and import suggestions land in the right category straight away.",
  "help.art.recommended-categories.b2":
    "Existing categories with the same English or Arabic name are reused automatically without duplicating. You can also tick the optional Salary & income category so deposits do not stay Uncategorised.",

  "help.art.budgets.title": "Monthly budgets",
  "help.art.budgets.summary":
    "Set monthly spending targets per category in your main currency.",
  "help.art.budgets.b1":
    "Budgets compare your actual expenses against a monthly limit in your main currency. Leave the end month empty to repeat the budget every month automatically.",
  "help.art.budgets.b2":
    "Only expense transactions count toward budgets; income and transfers between your own accounts are excluded.",

  "help.art.reporting-currency.title": "Main currency",
  "help.art.reporting-currency.summary":
    "Choose the currency used for totals, budgets, and reports across accounts.",
  "help.art.reporting-currency.b1":
    "Each account keeps its own currency, while your main currency (set in Settings) powers Overview totals, Budgets, and Reports. Totals that mix currencies convert at each day's exchange rate.",
  "help.art.reporting-currency.b2":
    "Changing your main currency updates displayed summaries using exchange rates without rewriting the original amounts stored on your accounts.",

  // Adding transactions
  "help.art.quick-add.title": "Quick add",
  "help.art.quick-add.summary":
    "Log an expense, income, or transfer in seconds from any screen.",
  "help.art.quick-add.b1":
    "On desktop web, click the floating + button or press the N key from anywhere (outside text inputs) to open Quick Add. On Android, tap the Add button in the top bar.",
  "help.art.quick-add.b2":
    "Quick Add remembers your last used account, supports foreign currencies with live rate lookup, and lets you open the full editor whenever you need splits or receipts.",

  "help.art.csv-pdf-import.title": "CSV & PDF import with presets",
  "help.art.csv-pdf-import.summary":
    "Import bank statements in bulk with reusable bank column presets.",
  "help.art.csv-pdf-import.b1":
    "Open Transactions and click Import CSV to map columns (date, payee, amount or debit/credit, currency, and category). Save your mapping as a bank preset so future statements from the same bank map automatically.",
  "help.art.csv-pdf-import.b2":
    "{app} checks for duplicates before saving and detects matching transfer legs between your accounts. You can also import text-based bank PDF statements using Import PDF.",

  "help.art.sms-import.title": "SMS import (web paste)",
  "help.art.sms-import.summary":
    "Paste UAE bank SMS alerts in your browser to parse and categorise them.",
  "help.art.sms-import.b1":
    "On the web app, click Import SMS on the Transactions page and paste one or more bank transaction alerts. {app} extracts the amount, merchant, currency, and date locally in your browser.",
  "help.art.sms-import.b2":
    "Review the suggested categories, adjust any row you like, and save them in one batch.",

  "help.art.android-sms-capture.title": "Android SMS auto-capture & Teach SMS",
  "help.art.android-sms-capture.summary":
    "Link bank SMS senders to accounts on Android and teach {app} new message formats.",
  "help.art.android-sms-capture.b1":
    "In the Android app, open More → To review → Bank Links to link each bank sender (and optional card last-4 digits) to an account, backfill past messages, and pause or resume links anytime.",
  "help.art.android-sms-capture.b2":
    "If a bank uses a wording {app} does not recognise yet, the message lands under Couldn't read in To review. Tap Teach to highlight the amount, merchant, and direction so {app} parses that format locally from then on.",

  "help.art.transfers.title": "Transfers between accounts",
  "help.art.transfers.summary":
    "Move money between two of your own accounts without skewing spending.",
  "help.art.transfers.b1":
    "Record credit card payments, savings deposits, or wallet top-ups as a Transfer from one account to another. Transfers never have a category and do not count as income or expenses.",
  "help.art.transfers.b2":
    "For cross-currency transfers (for example AED to USD), you can enter the exact amount credited to the receiving account in its own currency.",

  "help.art.splits-tags.title": "Splits & tags",
  "help.art.splits-tags.summary":
    "Divide a single receipt across categories and label transactions with tags.",
  "help.art.splits-tags.b1":
    "In the full transaction editor, add splits to divide one purchase across multiple categories (for example, groceries and household items from one store). Split totals must match the transaction amount.",
  "help.art.splits-tags.b2":
    "Tags let you group spending across categories — such as a trip name or reimbursable work expense — and filter them on the Transactions page.",

  // Keeping things tidy
  "help.art.inbox-triage.title": "Inbox triage",
  "help.art.inbox-triage.summary":
    "Sort staged alerts, uncategorised rows, and unparsed SMS grouped by merchant.",
  "help.art.inbox-triage.b1":
    "To review has four tabs: From bank messages holds captured bank alerts waiting for approval; Needs a category groups saved transactions that have no category yet; Couldn't read lists bank messages you can teach; Foreign amounts lists foreign-currency spending whose charged amount you can confirm.",
  "help.art.inbox-triage.b2":
    "Items are grouped by merchant so you can approve, categorise, convert to a transfer, or create an auto-categorisation rule for an entire group in one click.",

  "help.art.rules.title": "Auto-categorisation rules",
  "help.art.rules.summary":
    "Automatically assign categories, tags, and clean payee names.",
  "help.art.rules.b1":
    "Open Manage rules from Categories, Settings, or More. Each rule matches text in the payee or notes (contains, starts with, exact, or regex) and an optional amount range.",
  "help.art.rules.b2":
    "Rules run in priority order during imports and can also be applied on demand inside the transaction editor.",

  "help.art.bulk-edit-delete.title": "Bulk edit & delete",
  "help.art.bulk-edit-delete.summary":
    "Update or remove many transactions at once.",
  "help.art.bulk-edit-delete.b1":
    "On the Transactions page, tick the checkboxes next to the rows you want to change (or use Select all), then choose Edit selected to update their category, account, payee, notes, or tags together.",
  "help.art.bulk-edit-delete.b2":
    "Delete selected removes the chosen transactions after confirmation and cleans up any recurring occurrence links automatically.",

  "help.art.deleting-categories.title": "Deleting categories",
  "help.art.deleting-categories.summary":
    "What happens to transactions and budgets when you remove a category.",
  "help.art.deleting-categories.b1":
    "When you delete one or more categories from the Categories page, {app} asks whether to reassign existing transactions to another category or leave them Uncategorised.",
  "help.art.deleting-categories.b2":
    "Any monthly budgets linked to a deleted category are removed with it, while your account balances remain untouched.",

  "help.art.save-queue.title": "The background save queue",
  "help.art.save-queue.summary":
    "Keep navigating while imports and bulk edits finish saving.",
  "help.art.save-queue.b1":
    "Large imports, batch category creation, and bulk edits run through {app}'s background save queue, shown in the small progress dock in the corner.",
  "help.art.save-queue.b2":
    "You can move to other pages while tasks run. {app} warns before you close the browser tab if a save is still in progress.",

  // Planning
  "help.art.budgets-vs-actual.title": "Budgets vs. actual spending",
  "help.art.budgets-vs-actual.summary":
    "Track pacing during the month and spot over-budget categories early.",
  "help.art.budgets-vs-actual.b1":
    "Each budget bar compares this month's expenses in your main currency against your target, showing the remaining amount or how much you are over.",
  "help.art.budgets-vs-actual.b2":
    "If you have foreign-currency transactions with estimated rates, Budgets notes how many estimated amounts are included until you confirm them.",
  "help.art.budgets-vs-actual.b3":
    "Tick \"Carry what's left into next month\" on a budget to roll its leftovers forward. Unspent money is added to next month's limit and overspending is taken from it. The carry continues while each month has a budget with this on, and starts fresh after a gap.",

  "help.art.recurring.title": "Recurring bills & suggestions",
  "help.art.recurring.summary":
    "Track subscriptions, rent, and salary with automatic pattern detection.",
  "help.art.recurring.b1":
    "Recurring schedules track regular expenses or income (daily, weekly, monthly, quarterly, or yearly). Schedules never change account balances until you confirm an occurrence or link an actual transaction.",
  "help.art.recurring.b2":
    "{app} also scans your history to suggest recurring merchants you can accept in one tap or dismiss.",

  "help.art.goals.title": "Goals & sinking funds",
  "help.art.goals.summary":
    "Save toward milestones or set money aside for irregular annual expenses.",
  "help.art.goals.b1":
    "Create either a Savings goal (such as an emergency fund) or a Sinking fund (such as annual car insurance) with a target amount, optional target date, and optional linked account.",
  "help.art.goals.b2":
    "Log contributions directly from the Goals page to track progress and optional ledger transactions.",

  "help.art.net-worth.title": "Net worth",
  "help.art.net-worth.summary":
    "View accounts alongside manual assets and liabilities over time.",
  "help.art.net-worth.b1":
    "Net Worth combines your {app} account balances with manual items such as investments, gold, property, and loans.",
  "help.art.net-worth.b2":
    "Update valuations periodically to build a snapshot history of your total net worth.",

  "help.art.debt-tools.title": "Credit card debt tools",
  "help.art.debt-tools.summary":
    "Monitor card utilisation, due dates, and payoff timelines.",
  "help.art.debt-tools.b1":
    "When a credit card account has a limit, statement day, payment due day, or APR set, Accounts displays utilisation bars and upcoming due-date badges.",
  "help.art.debt-tools.b2":
    "Open the Debt payoff planner on the Accounts page to compare avalanche and snowball payoff timelines across your cards.",

  // Multi-currency
  "help.art.estimated-vs-confirmed.title": "Estimated vs. confirmed amounts",
  "help.art.estimated-vs-confirmed.summary":
    "Understand why foreign purchases show an ≈ estimate before settlement.",
  "help.art.estimated-vs-confirmed.b1":
    "When you spend in a currency different from your account's currency (for example GBP on an AED card), {app} stores both the original merchant charge and an estimated account-currency amount using an exchange rate.",
  "help.art.estimated-vs-confirmed.b2":
    "Estimated rows carry an ≈ badge because your bank's final posted charge may include card FX spread or fees.",

  "help.art.confirming-charged-amount.title": "Confirming the charged amount",
  "help.art.confirming-charged-amount.summary":
    "Replace an estimated FX amount with the exact figure on your statement.",
  "help.art.confirming-charged-amount.b1":
    "Once your bank posts the final charge, open To review → Foreign amounts and enter the exact account-currency amount. {app} updates the implied exchange rate and marks the transaction as confirmed.",
  "help.art.confirming-charged-amount.b2":
    "In Settings, choose whether to prompt for confirmation always, only above a threshold in your main currency, or never.",

  // Privacy & security
  "help.art.data-storage.title": "What is stored where",
  "help.art.data-storage.summary":
    "See which data syncs to your account and what stays on your device.",
  "help.art.data-storage.b1":
    "When signed in, your accounts, categories, transactions, budgets, recurring schedules, goals, net worth items, rules, and settings sync to your Supabase workspace protected by row-level security.",
  "help.art.data-storage.b2":
    "Theme, language, app lock PIN, local SMS links, unparsed SMS bodies, and your Ledger category map stay on your device. Demo workspace changes stay in browser memory only.",

  "help.art.sms-privacy.title": "SMS text stays on your phone",
  "help.art.sms-privacy.summary":
    "How {app} handles bank SMS messages privately on Android.",
  "help.art.sms-privacy.b1":
    "{app} parses bank SMS on-device using local templates and rules. Raw SMS bodies are never uploaded to the server when staging alerts or logging transactions.",
  "help.art.sms-privacy.b2":
    "If you opt in to teaching an unparsed SMS format on desktop, the sample is encrypted end-to-end with AES-256-GCM using a pairing passphrase you enter on both devices.",

  "help.art.model-learning.title": "Ledger model learning & consent",
  "help.art.model-learning.summary":
    "Opt-in personal category suggestions that improve from your corrections.",
  "help.art.model-learning.b1":
    "{app}'s built-in categoriser runs locally using rules and a lightweight model. Personal learning from your category corrections is off by default until you explicitly enable it in SMS import.",
  "help.art.model-learning.b2":
    "When enabled, only cleaned merchant text and your chosen category are recorded — never raw SMS text — and you can turn it off anytime.",

  "help.art.app-lock.title": "App lock & idle timeout",
  "help.art.app-lock.summary":
    "Protect your workspace with an on-device PIN and automatic locking.",
  "help.art.app-lock.b1":
    "In Settings → Security, set a PIN to lock {app} when reopening the app or after a period of inactivity. You can also configure an idle sign-out timer.",
  "help.art.app-lock.b2":
    "The PIN hash stays on that device only; signing out or entering too many wrong PINs signs you out cleanly.",

  "help.art.backup-export.title": "Backup, export & deleting your account",
  "help.art.backup-export.summary":
    "Download a full JSON backup, export CSVs, or delete your account permanently.",
  "help.art.backup-export.b1":
    "In Settings → Data & Backup, download a full JSON backup of your ledger or restore a backup into an empty workspace. You can also export filtered transactions to CSV on the Transactions page.",
  "help.art.backup-export.b2":
    "To leave {app} permanently, use Delete account in Settings. This removes your cloud workspace records and cannot be undone.",

  // FAQ (12 Q&As)
  "help.faq.inbox.title": "Why is a transaction in To review?",
  "help.faq.inbox.summary":
    "Captured bank alerts wait in To review until you review and approve them.",
  "help.faq.inbox.b1":
    "{app} stages captured SMS and webhook alerts in To review so you can verify the account, category, or transfer match before they change your ledger balances.",

  "help.faq.budgetTotals.title": "Why don't my budget totals match?",
  "help.faq.budgetTotals.summary":
    "Budgets include expenses only and convert foreign accounts to your main currency.",
  "help.faq.budgetTotals.b1":
    "Budgets count only expense transactions inside the selected month — transfers and income are excluded. Check also that transactions are categorised and whether any foreign-currency rows are still using estimated FX rates.",

  "help.faq.undoBulk.title": "How do I undo a bulk edit?",
  "help.faq.undoBulk.summary":
    "Re-select the rows to change them back, or restore from a backup.",
  "help.faq.undoBulk.b1":
    "Bulk edits save immediately through the background queue and do not have a one-click undo. Filter for those transactions on the Transactions page to bulk-edit them again, or restore a JSON backup from Settings if you took one beforehand.",

  "help.faq.changeCurrency.title": "How do I change my main currency?",
  "help.faq.changeCurrency.summary":
    "Update it anytime in Settings without changing individual accounts.",
  "help.faq.changeCurrency.b1":
    "Open Settings and pick a new Main currency at the top. Overview totals, Budgets, and Reports immediately recalculate in the new currency while each account keeps its own native currency.",

  "help.faq.skipSetup.title": "What happens if I skip setup?",
  "help.faq.skipSetup.summary":
    "You go straight to the app and can start or replay the walkthrough anytime.",
  "help.faq.skipSetup.b1":
    "Skipping setup hides the walkthrough and never deletes data. If you have zero accounts yet, Overview shows a single shortcut card to add an account or start the walkthrough; you can also restart any chapter from Help or Settings.",

  "help.faq.demoMode.title": "Is demo data saved to my account?",
  "help.faq.demoMode.summary":
    "No — demo changes stay in browser memory until you leave.",
  "help.faq.demoMode.b1":
    "The demo workspace uses synthetic sample data in memory with no backend calls. Sign in to create a synced personal workspace.",

  "help.faq.negativeCredit.title": "Why is my credit card balance negative?",
  "help.faq.negativeCredit.summary":
    "Negative balances represent money you owe so total net balance stays accurate.",
  "help.faq.negativeCredit.b1":
    "{app} subtracts credit card debt from your cash and bank balances to show your true net balance. A credit card payment recorded as a Transfer from your current account brings the card balance back toward zero.",

  "help.faq.offline.title": "Does {app} work offline?",
  "help.faq.offline.summary":
    "You can view cached screens offline; saving changes requires a connection.",
  "help.faq.offline.b1":
    "When offline, {app} shows an offline banner and pauses cloud saves so changes are never lost silently. Reconnect to add, edit, or sync records.",

  "help.faq.unparsedSms.title": "What happens to bank SMS that {app} can't read?",
  "help.faq.unparsedSms.summary":
    "Unrecognised messages stay on your phone under Couldn't read until you teach or dismiss them.",
  "help.faq.unparsedSms.b1":
    "OTPs and balance notices are skipped automatically. Genuine transaction SMS with an unfamiliar layout go to Couldn't read on-device where you can teach {app} the format.",

  "help.faq.householdViewer.title": "Why can't a household viewer add transactions?",
  "help.faq.householdViewer.summary":
    "Viewers have read-only access to shared household data.",
  "help.faq.householdViewer.b1":
    "Household owners can invite members as Editors (who can add and edit shared records) or Viewers (read-only). Ask the household owner to invite you as an Editor if you need write access.",

  "help.faq.duplicateImport.title": "How does {app} avoid duplicates when importing?",
  "help.faq.duplicateImport.summary":
    "CSV and SMS imports match existing transactions and hashes before creating rows.",
  "help.faq.duplicateImport.b1":
    "CSV import flags rows that match an existing date, amount, account, and payee, and skips them by default. Native Android SMS capture also tracks per-message hashes so backfills do not re-import already captured alerts.",

  "help.faq.restartTour.title": "How do I restart the walkthrough?",
  "help.faq.restartTour.summary":
    "Restart the full tour or jump to any single chapter from Help or Settings.",
  "help.faq.restartTour.b1":
    "Open Help (or Settings / More) and click Restart walkthrough or Pick a chapter. Replaying setup chapters only adds new items and never deletes or overwrites your existing data.",
} as const;

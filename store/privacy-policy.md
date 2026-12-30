# {app} privacy policy

**Last updated:** 30 December 2026

{app} is a personal budgeting app made by Silsila Labs ("we"). This policy explains what
the app stores, why, and the choices you have. It covers the Android app and the web app.

## What we store

When you create an account, {app} stores:

- **Your account details:** your email address, an account id, and the display name and
  profile picture you choose to add.
- **The money records you enter or import:** accounts and balances, transactions, notes,
  categories, budgets, recurring bills, savings goals, net worth items, gold and other metal
  holdings, loans and rules,
  and any receipt photos or PDFs you attach to a transaction.
- **Bank alerts you choose to send to {app}:** if you forward bank alert messages or emails
  to your capture address, or import an SMS backup file, we keep the alert text so {app} can
  turn it into a transaction and you can review it.
- **Transactions from bank SMS and notifications, only if you turn this on (Android):** see
  "Bank SMS and notifications" below.
- **Household data:** if you create or join a household, the household's name, its members'
  email addresses and display names, and the expenses, joint accounts and settlements you
  share in it. Members of a household can see what is shared with that household. Your
  personal accounts stay private unless you share them.
- **Learning examples, only if you turn learning on:** how you categorised past alerts, so
  {app} can suggest categories for you. These examples are used for your account only.
- **Notification settings** and the push subscription your browser or phone gives us, so we
  can send the notifications you turned on.

## What stays on your device

- PDF and CSV bank statements are read on your device. Only the transactions you choose to
  save are sent to your account.
- Unrecognised bank alert formats that you choose to sync between your devices are
  end-to-end encrypted on your device. We can't read them.
- The app lock PIN and fingerprint settings stay on your device.

## Bank SMS and notifications (Android)

The Android app can read bank alerts in two ways. Both are off until you turn them on, and
the app explains what it reads before Android asks for permission.

- **SMS:** with your permission, {app} reads text messages on your phone so your spending is
  added automatically.
- **Notifications:** with Android's notification access, {app} reads bank SMS notifications
  and alerts from the bank apps you pick.

In both cases:

- Only messages from the bank senders you link to an account, and the bank apps you pick,
  are processed. Every other message or notification is skipped and never stored.
- Messages are read on your phone and their full text stays on your phone. We save only the
  transaction details (amount, date, merchant and the last four digits of a card) to your
  account. Alerts that need your review are synced as masked previews, with card and account
  numbers removed. The exception is a sample you choose to encrypt to teach {app} a new
  format, which is end-to-end encrypted on your phone first.
- {app} never sends text messages, and message content is never shared with anyone or used
  for advertising.
- You can unlink a sender in the app, turn off notification reading in the app, or remove
  the permissions in Android settings at any time.

## Linking Zewar (optional)

If you link your Zewar jewellery portfolio, {app} keeps a private link token on our server and
asks Zewar for your holdings' totals, so they can count in your net worth. Zewar is a separate
Silsila Labs app with its own account. No {app} transactions are sent to Zewar. You can unlink
it in Settings at any time.

## Crash reports

When {app} crashes, on the web or on Android, it sends us a crash report so we can fix the
problem. A report holds the type of error, a short error message with any numbers, quoted text,
email addresses and links taken out, the places in {app}'s own code where it happened, the name
of the page you were on and the app version.

A report never holds your account, email address, amounts, payees, notes or messages. It is
sent without your sign-in, so we can't tell whose device it came from. Reports are kept for up
to 180 days after a crash last happened. You can turn crash reports off in Settings > Crash
reports.

## What we don't do

- We don't show ads and don't use advertising or analytics trackers. The crash reports above
  are our own, stored with the rest of {app}'s data.
- We don't sell your data or share it with anyone for their own use.
- We don't use your data to train models shared with other users.

## Why we use it

Only to run the app for you: to sign you in, keep your records in sync between your devices,
show your budgets and insights, share household records with the people you invite, and send
the notifications and emails you turn on.

## Who processes it for us

- **Supabase** hosts the database, sign-in and server functions. Your data is stored on its
  servers in Mumbai, India.
- **Google**, only if you choose "Continue with Google" to sign in.
- **An email delivery service** sends the emails you turn on, such as sign-in links and alerts.
- **Vercel** hosts the web app.
- **Your browser's or phone's push service** (such as Google's or Apple's) delivers push
  notifications. It sees the notification, not your records.
- **Exchange rate providers** (currency-api, served from jsdelivr.net and pages.dev, and
  frankfurter.app) give daily rates. Usually our server asks them for you. If that fails, or you
  use the demo, your device asks them directly, so they see your IP address and the currency
  pair, nothing else.
- **xaus.com** provides gold and other metal prices. If you track metal holdings, your device
  asks xaus.com for prices directly, so it sees your IP address. It gets nothing else about you.
- **Have I Been Pwned** (haveibeenpwned.com) checks a new password against passwords that have
  leaked in data breaches, when you sign up, reset or change your password. Your password never
  leaves your device: your device sends only the first 5 characters of a one-way hash of it,
  which hundreds of other passwords share, and finishes the check itself. The service sees your
  IP address and those 5 characters, nothing else.

They process data on our behalf, or only see what they need to answer a request, and may not
use it for anything else. All data travels over
encrypted connections (HTTPS).

## How long we keep it

For as long as you keep your account. When you delete your account, your records are deleted
from our database straight away. Entries you made on a household's joint accounts stay with
that household, because they are part of its shared records.

## Your choices

- **See and export your data:** export a full backup from Settings & Backup (under More on a
  phone, or Settings on the web) at any time.
- **Correct or delete records:** edit or delete any record in the app.
- **Delete your account:** choose Delete my account in Settings & Backup. This deletes your
  account and everything in it. If you no longer have the app, see
  [how to delete your account](/delete-account).
- **Turn off notifications, learning or the Zewar link** in the app's settings at any time.

## Children

{app} is for adults. It is not meant for anyone under 18, and we don't knowingly collect data
from children.

## Changes

If we change this policy, we'll update the date above and, for important changes, tell you in
the app.

## Contact

Questions about this policy or your data: {contactEmail}

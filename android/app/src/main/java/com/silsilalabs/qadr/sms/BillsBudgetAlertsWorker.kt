package com.silsilalabs.qadr.sms

import android.content.Context
import android.util.Log
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.net.URLEncoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.TimeUnit

/**
 * Phone notifications for bill and budget alerts (upcoming and overdue recurring items,
 * budgets at 80% and over 100%, the weekly summary). The scheduled-alerts edge function
 * decides what is due every hour and keeps each push alert in qadr_notification_log with
 * its text. An Android WebView has no PushManager, so this worker reads new log rows every
 * half hour and posts them.
 *
 * It follows the account's Push notifications switch (qadr_notification_prefs.channels.push).
 * The first run only records where to start, so signing in never replays old alerts.
 */
class BillsBudgetAlertsWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    private val authStore = SecureAuthStore(appContext)
    private val client = BackgroundSyncClient(appContext, authStore)
    private val cursorPrefs = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    override suspend fun doWork(): Result {
        return try {
            val session = authStore.load() ?: return Result.success()
            if (!session.isSupabase || session.userId.isBlank()) return Result.success()
            val cursorKey = "since:${session.ownerKey}"
            // "created<newline>id" of the last row seen, so rows with the same time aren't skipped.
            val cursor = cursorPrefs.getString(cursorKey, null)
            val nowCursor = isoNow() + "\n"
            if (cursor == null) {
                cursorPrefs.edit().putString(cursorKey, nowCursor).apply()
                return Result.success()
            }
            val wants = wantsPush(session.userId) ?: return Result.retry()
            if (!wants || !SmsNotificationHelper.canPostHouseholdNotifications(applicationContext)) {
                cursorPrefs.edit().putString(cursorKey, nowCursor).apply()
                return Result.success()
            }
            val sinceCreated = cursor.substringBefore("\n")
            val sinceId = cursor.substringAfter("\n", "")
            val after = if (sinceId.isBlank()) {
                "created=gt.${encode(sinceCreated)}"
            } else {
                "or=" + encode(
                    "(created.gt.\"$sinceCreated\",and(created.eq.\"$sinceCreated\",id.gt.$sinceId))",
                )
            }
            val rows = when (
                val res = client.readSupabaseRows(
                    "/rest/v1/qadr_notification_log" +
                        "?select=id,event_type,subject,body,created" +
                        "&user_id=eq.${encode(session.userId)}&channel=eq.push" +
                        "&event_type=in.(${KINDS.joinToString(",")})" +
                        "&$after&order=created.asc,id.asc&limit=$MAX_ROWS",
                )
            ) {
                is BackgroundSyncClient.ReadResult.Rows -> res.rows
                // Before the scheduled-alerts migration there is no body column yet.
                is BackgroundSyncClient.ReadResult.Missing -> return Result.success()
                is BackgroundSyncClient.ReadResult.AuthExpired -> return Result.success()
                is BackgroundSyncClient.ReadResult.Failure ->
                    return if (res.status == 0 || res.status >= 500) Result.retry() else Result.success()
            }
            var latest = cursor
            for (i in 0 until rows.length()) {
                val row = rows.optJSONObject(i) ?: continue
                val created = row.optString("created")
                if (created.isNotBlank()) latest = created + "\n" + row.optString("id")
                val body = if (row.isNull("body")) "" else row.optString("body").trim()
                if (body.isEmpty()) continue
                SmsNotificationHelper.postBillsBudgetAlertNotification(
                    context = applicationContext,
                    alertId = row.optString("id"),
                    title = if (row.isNull("subject")) "" else row.optString("subject"),
                    body = body,
                )
            }
            cursorPrefs.edit().putString(cursorKey, latest).apply()
            Result.success()
        } catch (e: Exception) {
            Log.e(TAG, "Bills and budget alerts check failed", e)
            if (runAttemptCount < 3) Result.retry() else Result.success()
        }
    }

    /** Whether the Push notifications switch is on; null when it couldn't be read. */
    private fun wantsPush(userId: String): Boolean? {
        val rows = when (
            val res = client.readSupabaseRows(
                "/rest/v1/qadr_notification_prefs?select=channels&user_id=eq.${encode(userId)}&limit=1",
            )
        ) {
            is BackgroundSyncClient.ReadResult.Rows -> res.rows
            is BackgroundSyncClient.ReadResult.Missing -> return false
            is BackgroundSyncClient.ReadResult.AuthExpired -> return false
            is BackgroundSyncClient.ReadResult.Failure -> return null
        }
        return rows.optJSONObject(0)?.optJSONObject("channels")?.optBoolean("push", false) ?: false
    }

    companion object {
        private const val TAG = "QadrAlertsWorker"
        private const val PREFS_NAME = "qadr_bills_budget_alerts"
        private const val UNIQUE_WORK = "qadr_bills_budget_alerts_check"
        private const val MAX_ROWS = 20
        private val KINDS = listOf("upcoming_bill", "overdue_bill", "budget_80", "budget_100", "weekly_digest")

        private fun encode(value: String): String = URLEncoder.encode(value, "UTF-8")

        private fun isoNow(): String {
            val fmt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
            fmt.timeZone = TimeZone.getTimeZone("UTC")
            return fmt.format(Date())
        }

        /** Checks every 30 minutes while signed in to Supabase; cancels otherwise. */
        fun schedule(context: Context, session: SecureAuthStore.AuthSession?) {
            val wm = WorkManager.getInstance(context.applicationContext)
            if (session == null || !session.isSupabase) {
                wm.cancelUniqueWork(UNIQUE_WORK)
                return
            }
            val request = PeriodicWorkRequestBuilder<BillsBudgetAlertsWorker>(30, TimeUnit.MINUTES)
                .setConstraints(
                    Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build(),
                )
                .build()
            wm.enqueueUniquePeriodicWork(UNIQUE_WORK, ExistingPeriodicWorkPolicy.KEEP, request)
        }

        fun cancel(context: Context) {
            WorkManager.getInstance(context.applicationContext).cancelUniqueWork(UNIQUE_WORK)
            context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().clear().apply()
        }
    }
}

package com.silsilalabs.qadr.widget

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.view.View
import android.widget.RemoteViews
import androidx.core.content.ContextCompat
import com.silsilalabs.qadr.MainActivity
import com.silsilalabs.qadr.R
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime

/**
 * Home screen widget with the "Until payday" daily amount. The app works the
 * figure out (it needs the whole ledger) and hands it over with
 * [PaydayWidget.save]; the widget only redraws it, and spreads the same money
 * over fewer days when a new day starts before the app is opened again.
 */
class PaydayWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        PaydayWidget.render(context, manager, ids)
    }

    override fun onEnabled(context: Context) {
        PaydayWidget.scheduleNextDay(context)
    }

    override fun onDisabled(context: Context) {
        PaydayWidget.cancelNextDay(context)
    }
}

object PaydayWidget {
    private const val PREFS = "sifr_payday_widget"
    private const val KEY = "snapshot"
    /** Same day boundary as the web app's uaeToday(). */
    private val ZONE: ZoneId = ZoneId.of("Asia/Dubai")

    fun today(): LocalDate = LocalDate.now(ZONE)

    fun save(context: Context, snapshot: PaydaySnapshot) {
        val json = snapshot.toJson()
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        if (prefs.getString(KEY, null) == json) return
        prefs.edit().putString(KEY, json).apply()
        refresh(context)
    }

    fun setHidden(context: Context, hidden: Boolean) {
        val snapshot = load(context) ?: return
        if (snapshot.hidden != hidden) save(context, snapshot.copy(hidden = hidden))
    }

    /** Signing out removes the figure, so the home screen shows nothing of the old account. */
    fun clear(context: Context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove(KEY).apply()
        refresh(context)
    }

    fun load(context: Context): PaydaySnapshot? =
        PaydaySnapshot.fromJson(context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null))

    fun refresh(context: Context) {
        val manager = AppWidgetManager.getInstance(context)
        val ids = manager.getAppWidgetIds(ComponentName(context, PaydayWidgetProvider::class.java))
        if (ids.isNotEmpty()) render(context, manager, ids)
    }

    fun render(context: Context, manager: AppWidgetManager, ids: IntArray) {
        val lines = PaydayWidgetText.lines(load(context), today(), context.getString(R.string.brand_name))
        val open = PendingIntent.getActivity(
            context,
            0,
            Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        for (id in ids) {
            val views = RemoteViews(context.packageName, R.layout.widget_payday)
            views.setTextViewText(R.id.payday_widget_title, lines.title)
            if (lines.figure != null) {
                views.setViewVisibility(R.id.payday_widget_figure_row, View.VISIBLE)
                views.setTextViewText(R.id.payday_widget_figure, lines.figure)
                views.setTextViewText(R.id.payday_widget_figure_label, lines.figureLabel)
                views.setTextColor(
                    R.id.payday_widget_figure,
                    ContextCompat.getColor(
                        context,
                        if (lines.short) R.color.payday_widget_short else R.color.payday_widget_figure,
                    ),
                )
            } else {
                views.setViewVisibility(R.id.payday_widget_figure_row, View.GONE)
            }
            views.setTextViewText(R.id.payday_widget_caption, lines.caption)
            views.setOnClickPendingIntent(R.id.payday_widget_root, open)
            manager.updateAppWidget(id, views)
        }
        scheduleNextDay(context)
    }

    /** Redraw just after midnight UAE time so the day count moves on its own. */
    fun scheduleNextDay(context: Context) {
        val alarm = context.getSystemService(AlarmManager::class.java) ?: return
        val next = ZonedDateTime.now(ZONE).toLocalDate().plusDays(1).atStartOfDay(ZONE).plusMinutes(1)
        // Inexact on purpose: no exact-alarm permission, and a few minutes late is fine.
        alarm.set(AlarmManager.RTC, next.toInstant().toEpochMilli(), nextDayIntent(context))
    }

    fun cancelNextDay(context: Context) {
        context.getSystemService(AlarmManager::class.java)?.cancel(nextDayIntent(context))
    }

    private fun nextDayIntent(context: Context): PendingIntent {
        val manager = AppWidgetManager.getInstance(context)
        val ids = manager.getAppWidgetIds(ComponentName(context, PaydayWidgetProvider::class.java))
        val intent = Intent(context, PaydayWidgetProvider::class.java)
            .setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE)
            .putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids)
        return PendingIntent.getBroadcast(
            context,
            1,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }
}

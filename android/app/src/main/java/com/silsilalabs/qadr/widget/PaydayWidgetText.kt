package com.silsilalabs.qadr.widget

import org.json.JSONObject
import java.math.BigDecimal
import java.text.NumberFormat
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.Currency
import java.util.Locale

/**
 * The last "Until payday" figure the app worked out, as the web code sends it
 * (src/UntilPayday.tsx). Amounts are minor units in the reporting currency.
 */
data class PaydaySnapshot(
    /** UAE date (yyyy-mm-dd) the app computed this on. */
    val computedOn: String,
    val payday: String,
    /** Money free to spend until payday. Negative means short. */
    val free: Long,
    val daily: Long,
    val currency: String,
    val decimals: Int,
    /** The app's "Hide amounts" switch was on. */
    val hidden: Boolean,
    /** App language, "en" or "ar". */
    val locale: String,
    /** The app's own formatting of daily (or of the shortfall), for the day it was computed. */
    val figureText: String,
) {
    fun toJson(): String = JSONObject()
        .put("computedOn", computedOn)
        .put("payday", payday)
        .put("free", free)
        .put("daily", daily)
        .put("currency", currency)
        .put("decimals", decimals)
        .put("hidden", hidden)
        .put("locale", locale)
        .put("figureText", figureText)
        .toString()

    companion object {
        fun fromJson(raw: String?): PaydaySnapshot? {
            if (raw.isNullOrBlank()) return null
            return try {
                val o = JSONObject(raw)
                PaydaySnapshot(
                    computedOn = o.getString("computedOn"),
                    payday = o.getString("payday"),
                    free = o.getLong("free"),
                    daily = o.optLong("daily", 0),
                    currency = o.getString("currency"),
                    decimals = o.optInt("decimals", 2),
                    hidden = o.optBoolean("hidden", false),
                    locale = o.optString("locale", "en"),
                    figureText = o.optString("figureText", ""),
                )
            } catch (_: Exception) {
                null
            }
        }
    }
}

/** What the widget shows, line by line. */
data class PaydayWidgetLines(
    val title: String,
    /** Main figure, or null when there is nothing to show yet. */
    val figure: String?,
    /** "a day" / "short before payday" next to the figure. */
    val figureLabel: String,
    val caption: String,
    /** True when the figure is short (shown in the warning colour). */
    val short: Boolean,
)

object PaydayWidgetText {
    private const val HIDDEN = "••••••"

    /** [app] is the brand name from R.string.brand_name (written by `npm run brand`). */
    fun lines(snapshot: PaydaySnapshot?, today: LocalDate, app: String): PaydayWidgetLines {
        val ar = snapshot?.locale == "ar"
        val title = if (ar) "حتى الراتب" else "Until payday"
        if (snapshot == null) {
            return PaydayWidgetLines(
                title, null, "",
                if (ar) "افتح $app لعرض مبلغك اليومي" else "Open $app to see your daily amount",
                false,
            )
        }
        val payday = parseDate(snapshot.payday)
        val computedOn = parseDate(snapshot.computedOn)
        if (payday == null || computedOn == null || today.isAfter(payday)) {
            // Payday has come: the old figure no longer means anything.
            return PaydayWidgetLines(
                title, null, "",
                if (ar) "افتح $app لتحديث المبلغ" else "Open $app to update",
                false,
            )
        }
        val daysLeft = maxOf(1L, ChronoUnit.DAYS.between(today, payday))
        val sameDay = !today.isAfter(computedOn)
        val short = snapshot.free <= 0
        // On a later day nothing new was spent as far as the widget knows, so the
        // same money spreads over fewer days (rounded down like src/untilPayday.ts).
        val amount = when {
            short -> -snapshot.free
            sameDay -> snapshot.daily
            else -> wholeUnits(snapshot.free / daysLeft)
        }
        val figure = when {
            snapshot.hidden -> HIDDEN
            sameDay && snapshot.figureText.isNotBlank() -> snapshot.figureText
            else -> formatMoney(amount, snapshot.currency, snapshot.decimals, ar)
        }
        val label = when {
            short && ar -> "ينقصك قبل الراتب"
            short -> "short before payday"
            ar -> "في اليوم"
            else -> "a day"
        }
        val days = daysText(daysLeft, ar)
        val caption = if (sameDay) days else "$days · ${asOf(computedOn, ar)}"
        return PaydayWidgetLines(title, figure, label, caption, short)
    }

    fun daysText(n: Long, ar: Boolean): String = when {
        ar && n == 1L -> "يوم واحد حتى الراتب"
        ar && n == 2L -> "يومان حتى الراتب"
        ar && n in 3..10 -> "$n أيام حتى الراتب"
        ar -> "$n يومًا حتى الراتب"
        n == 1L -> "1 day to payday"
        else -> "$n days to payday"
    }

    private fun asOf(date: LocalDate, ar: Boolean): String {
        val locale = if (ar) Locale.forLanguageTag("ar-AE") else Locale.ENGLISH
        val text = date.format(DateTimeFormatter.ofPattern("d MMM", locale))
        return if (ar) "حتى تاريخ $text" else "As of $text"
    }

    private fun wholeUnits(minor: Long): Long = Math.floorDiv(minor, 100L) * 100L

    fun formatMoney(minor: Long, currency: String, decimals: Int, ar: Boolean): String {
        val value = BigDecimal.valueOf(minor).movePointLeft(decimals.coerceIn(0, 4))
        val whole = value.stripTrailingZeros().scale() <= 0
        val digits = if (whole) 0 else decimals
        if (ar) {
            val f = NumberFormat.getCurrencyInstance(Locale.forLanguageTag("ar-AE"))
            try { f.currency = Currency.getInstance(currency) } catch (_: Exception) { /* keep default */ }
            f.minimumFractionDigits = digits
            f.maximumFractionDigits = digits
            return f.format(value)
        }
        val f = NumberFormat.getNumberInstance(Locale.ENGLISH)
        f.minimumFractionDigits = digits
        f.maximumFractionDigits = digits
        return "$currency ${f.format(value)}"
    }

    private fun parseDate(raw: String): LocalDate? = try {
        LocalDate.parse(raw.take(10))
    } catch (_: Exception) {
        null
    }
}

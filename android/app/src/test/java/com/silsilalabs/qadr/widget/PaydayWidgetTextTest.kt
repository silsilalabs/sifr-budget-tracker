package com.silsilalabs.qadr.widget

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

class PaydayWidgetTextTest {
    private val APP = "Brand"

    private fun snap(
        free: Long = 120_000,
        daily: Long = 12_000,
        hidden: Boolean = false,
        locale: String = "en",
    ) = PaydaySnapshot(
        computedOn = "2026-12-20",
        payday = "2026-12-30",
        free = free,
        daily = daily,
        currency = "AED",
        decimals = 2,
        hidden = hidden,
        locale = locale,
        figureText = "AED 120.00",
    )

    @Test fun sameDayUsesTheAppsOwnText() {
        val l = PaydayWidgetText.lines(snap(), LocalDate.parse("2026-12-20"), APP)
        assertEquals("AED 120.00", l.figure)
        assertEquals("a day", l.figureLabel)
        assertEquals("10 days to payday", l.caption)
    }

    @Test fun laterDaySpreadsTheSameMoneyOverFewerDays() {
        val l = PaydayWidgetText.lines(snap(), LocalDate.parse("2026-12-26"), APP)
        // 1,200.00 over 4 days = 300 a day.
        assertEquals("AED 300", l.figure)
        assertEquals("4 days to payday · As of 20 Dec", l.caption)
    }

    @Test fun roundsDownToWholeUnits() {
        val l = PaydayWidgetText.lines(snap(free = 100_000), LocalDate.parse("2026-12-27"), APP)
        // 1,000.00 / 3 = 333.33, shown as 333.
        assertEquals("AED 333", l.figure)
    }

    @Test fun shortShowsTheShortfall() {
        val l = PaydayWidgetText.lines(snap(free = -5_050, daily = 0), LocalDate.parse("2026-12-22"), APP)
        assertTrue(l.short)
        assertEquals("AED 50.50", l.figure)
        assertEquals("short before payday", l.figureLabel)
    }

    @Test fun hiddenAmountsStayHidden() {
        val l = PaydayWidgetText.lines(snap(hidden = true), LocalDate.parse("2026-12-24"), APP)
        assertEquals("••••••", l.figure)
    }

    @Test fun afterPaydayAsksToOpenTheApp() {
        val l = PaydayWidgetText.lines(snap(), LocalDate.parse("2026-12-31"), APP)
        assertNull(l.figure)
        assertEquals("Open Brand to update", l.caption)
    }

    @Test fun nothingSavedYet() {
        val l = PaydayWidgetText.lines(null, LocalDate.parse("2026-12-31"), APP)
        assertNull(l.figure)
        assertEquals("Until payday", l.title)
    }

    @Test fun arabicCountsDays() {
        assertEquals("يومان حتى الراتب", PaydayWidgetText.daysText(2, true))
        assertEquals("5 أيام حتى الراتب", PaydayWidgetText.daysText(5, true))
        assertEquals("12 يومًا حتى الراتب", PaydayWidgetText.daysText(12, true))
        val l = PaydayWidgetText.lines(snap(locale = "ar"), LocalDate.parse("2026-12-20"), APP)
        assertEquals("حتى الراتب", l.title)
        assertEquals("في اليوم", l.figureLabel)
    }
}

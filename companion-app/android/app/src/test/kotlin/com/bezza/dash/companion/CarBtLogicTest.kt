package com.bezza.dash.companion

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** 和 Dart 的 test/car_bt_test.dart 是同一批情况：两边的规矩要一样。 */
class CarBtLogicTest {
    private val addr = "AA:BB:CC:DD:EE:FF"
    private val t0 = 1_000_000L
    private val grace = CarBtLogic.GRACE_MS

    private fun ask(
        chosen: String? = addr,
        on: Boolean = false,
        offAt: Long = t0,
        alarmOffAt: Long = offAt,
        handled: Long = 0L,
        now: Long,
    ) = CarBtLogic.shouldNotify(chosen, on, offAt, alarmOffAt, handled, now)

    @Test
    fun addressIgnoresCaseAndSpaces() {
        assertTrue(CarBtLogic.sameAddress(addr, "aa:bb:cc:dd:ee:ff"))
        assertTrue(CarBtLogic.sameAddress(" $addr ", addr))
    }

    @Test
    fun differentEmptyOrMissingNeverMatch() {
        assertFalse(CarBtLogic.sameAddress(addr, "AA:BB:CC:DD:EE:00"))
        assertFalse(CarBtLogic.sameAddress("", ""))
        assertFalse(CarBtLogic.sameAddress(null, null))
        assertFalse(CarBtLogic.sameAddress(addr, null))
    }

    @Test
    fun graceIs45SecondsLikeTheHeadUnit() {
        assertEquals(45_000L, grace)
    }

    @Test
    fun stillDisconnectedAfterGraceNotifies() {
        assertTrue(ask(now = t0 + grace))
        assertTrue(ask(now = t0 + grace + 600_000L))
    }

    @Test
    fun slightlyEarlyAlarmCountsMuchTooEarlyDoesNot() {
        assertTrue(ask(now = t0 + grace - 2_000L))
        assertFalse(ask(now = t0 + 10_000L))
    }

    @Test
    fun reconnectedWithinGraceDoesNothing() {
        assertFalse(ask(on = true, now = t0 + grace))
    }

    @Test
    fun flappedOldAlarmIgnoredNewOneFires() {
        val second = t0 + 20_000L
        assertFalse(ask(offAt = second, alarmOffAt = t0, now = t0 + grace))
        assertTrue(ask(offAt = second, alarmOffAt = second, now = second + grace))
    }

    @Test
    fun oneNotificationPerDisconnect() {
        assertFalse(ask(handled = t0, now = t0 + grace))
        assertTrue(ask(offAt = t0 + 900_000L, handled = t0, now = t0 + 900_000L + grace))
    }

    @Test
    fun nothingChosenOrNeverDisconnected() {
        assertFalse(ask(chosen = "", now = t0 + grace))
        assertFalse(ask(chosen = "  ", now = t0 + grace))
        assertFalse(ask(chosen = null, now = t0 + grace))
        assertFalse(ask(offAt = 0L, now = t0 + grace))
    }

    @Test
    fun notificationText() {
        assertEquals("已停好车？点这里记录停车位置", CarBtLogic.TITLE + CarBtLogic.BODY)
    }

    @Test
    fun graceFromDartIsSanityChecked() {
        assertEquals(45_000L, CarBtLogic.cleanGrace(null))
        assertEquals(45_000L, CarBtLogic.cleanGrace(0L))
        assertEquals(45_000L, CarBtLogic.cleanGrace(86_400_000L))
        assertEquals(30_000L, CarBtLogic.cleanGrace(30_000L))
    }
}

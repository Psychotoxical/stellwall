package app.stellwall.calendar

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.click
import androidx.compose.ui.test.performScrollTo
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.verticalScroll
import androidx.compose.ui.unit.dp
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.geometry.Offset
import app.stellwall.api.ApiClient
import app.stellwall.api.ApiException
import app.stellwall.api.Contract
import app.stellwall.api.MemoryCookieStore
import app.stellwall.api.ShiftChange
import app.stellwall.api.ShiftDay
import app.stellwall.api.ShiftDays
import app.stellwall.api.ShiftType
import app.stellwall.api.ShiftsApi
import app.stellwall.api.ShiftsState
import app.stellwall.theme.StellwallTheme
import com.github.takahirom.roborazzi.captureRoboImage
import java.time.LocalDate
import kotlinx.coroutines.test.runTest
import mockwebserver3.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

private val NIGHT = ShiftType("N1", "Nachtdienst", "Nacht 20:30–6:15", "20:30", "06:15")

private val TYPES = listOf(
    ShiftType("F1", "Frühdienst", "Früh 6–13", "06:00", "13:00"),
    ShiftType("S2", "Spätdienst", "Spät 13–16", "13:00", "16:00"),
    ShiftType("hq", "Schule", "Schule", "08:15", "16:00"),
    ShiftType("fa", "Freizeitausgleich", "Freizeitausgleich"),
    ShiftType("u", "Urlaub", "Urlaub"),
)

class FakeShifts(var days: List<ShiftDay> = emptyList(), val reader: Boolean = true) : ShiftsApi {
    val saved = mutableListOf<List<ShiftChange>>()
    val savedFor = mutableListOf<String?>()
    override suspend fun members() = listOf(app.stellwall.api.Member("me", "alex", "Alex", "admin", "person-mint", "salbei"), app.stellwall.api.Member("v", "vera", "Vera", "member", "person-peach", "pink"))
    var readFails: Int? = null
    var read = listOf(ShiftDay("2026-12-01", "S2"), ShiftDay("2026-12-04", "dienst", "10:00", "18:00"))
    override suspend fun shifts(month: String, memberId: String?) = ShiftsState(TYPES, days.filter { it.date.startsWith(month) }, reader)
    override suspend fun saveShifts(days: List<ShiftChange>, memberId: String?): ShiftDays {
        saved += days
        savedFor += memberId
        for (d in days) this.days = this.days.filter { it.date != d.date } + listOfNotNull(d.code?.let { ShiftDay(d.date, it, d.start, d.end) })
        return ShiftDays(this.days)
    }
    override suspend fun readShifts(month: String, jpeg: ByteArray): ShiftDays {
        readFails?.let { throw ApiException(it, "x") }
        return ShiftDays(read)
    }
}

class ShiftsModelTest {
    private val today = LocalDate.of(2026, 11, 30)

    @Test fun `tags read like the plan`() {
        assertEquals("6–13", ShiftText.tag(ShiftDay("d", "F1"), TYPES))
        assertEquals("Nacht", ShiftText.tag(ShiftDay("d", "N1"), TYPES + NIGHT))
        assertEquals("Nacht 20:30–6:15", ShiftText.option(ShiftDay("d", "N1"), TYPES + NIGHT))
        assertEquals(ShiftKind.Night, shiftKind("N1"))
        assertEquals("Schule", ShiftText.tag(ShiftDay("d", "hq"), TYPES))
        assertEquals("Urlaub", ShiftText.tag(ShiftDay("d", "u"), TYPES))
        assertEquals("frei", ShiftText.tag(ShiftDay("d", "fa"), TYPES))
        assertEquals("10–18:30", ShiftText.tag(ShiftDay("d", "dienst", "10:00", "18:30"), TYPES))
        assertEquals("Dienst 10–18", ShiftText.option(ShiftDay("d", "dienst", "10:00", "18:00"), TYPES))
    }

    @Test fun `an empty day gets the shift at once, a day with a shift asks first`() = runTest {
        val api = FakeShifts()
        val m = ShiftsModel(api, "me", today)
        m.load()
        assertEquals("2026-12", m.state.value.month.toString())
        m.pick("S2")
        m.tap("2026-12-01")
        assertEquals("S2", m.state.value.days["2026-12-01"]?.code)
        m.tap("2026-12-01")
        assertEquals("2026-12-01", m.state.value.ask?.date)
        assertEquals(1, api.saved.size)
        m.remove()
        assertNull(m.state.value.days["2026-12-01"])
        assertEquals(listOf(ShiftChange("2026-12-01", "S2"), ShiftChange("2026-12-01", null)), api.saved.flatten())
    }

    @Test fun `a plan is filled in for the person chosen, a month emptied only after asking`() = runTest {
        val api = FakeShifts(listOf(ShiftDay("2026-12-02", "S2"), ShiftDay("2026-12-05", "u")))
        val m = ShiftsModel(api, "me", today)
        m.load()
        assertEquals(listOf("Alex", "Vera"), m.state.value.members.map { it.displayName })
        m.forWhom("v")
        m.tap("2026-12-03")
        assertEquals("v", api.savedFor.last())
        m.askClear()
        assertTrue(m.state.value.askClear)
        m.clearMonth()
        assertEquals(listOf(ShiftChange("2026-12-02", null), ShiftChange("2026-12-03", null), ShiftChange("2026-12-05", null)), api.saved.last())
    }

    @Test fun `a photo gives days to check, the kept ones are saved`() = runTest {
        val api = FakeShifts()
        val m = ShiftsModel(api, "me", today)
        m.load()
        m.read(byteArrayOf(1))
        assertEquals(2, m.state.value.found!!.size)
        m.takeFound(listOf(m.state.value.found!![1]))
        assertEquals(listOf(ShiftChange("2026-12-04", "dienst", "10:00", "18:00")), api.saved.single())
        assertNull(m.state.value.found)
    }

    @Test fun `without a reader on the server the photo says so`() = runTest {
        val api = FakeShifts().also { it.readFails = 503 }
        val m = ShiftsModel(api, "me", today)
        m.read(byteArrayOf(1))
        assertEquals(ShiftText.NO_READER, m.state.value.error)
    }
}

class ShiftsApiTest {
    private val server = MockWebServer()
    @Before fun start() = server.start()
    @After fun stop() = server.close()
    private fun api() = ApiClient(server.url("/"), MemoryCookieStore())

    @Test fun `the plan parses and saves as the server has it`() = runTest {
        server.enqueue(Contract.response("shifts"))
        val s = api().shifts("2026-12")
        assertTrue(s.types.any { it.code == "hq" })
        assertTrue(server.takeRequest().url.toString().endsWith("api/shifts?month=2026-12"))
        server.enqueue(Contract.response("shifts-saved"))
        val saved = api().saveShifts(listOf(ShiftChange("2026-12-01", "S2"), ShiftChange("2026-12-02", null)))
        assertEquals(ShiftDay("2026-12-03", "dienst", "10:00", "18:00"), saved.days[1])
        val body = server.takeRequest().body!!.utf8()
        assertEquals("""{"memberId":null,"days":[{"date":"2026-12-01","code":"S2"},{"date":"2026-12-02","code":null}]}""", body)
        server.enqueue(Contract.response("shifts-read"))
        assertEquals("hq", api().readShifts("2026-12", byteArrayOf(1, 2)).days[1].code)
        server.enqueue(Contract.response("shifts-read-off"))
        assertEquals(503, (runCatching { api().readShifts("2026-12", byteArrayOf(1)) }.exceptionOrNull() as ApiException).status)
    }
}

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "w360dp-h780dp-xxhdpi")
class ShiftsScreenTest {
    @get:Rule val compose = createComposeRule()

    @Test fun `the two marked bands are stacked, days on top`() {
        val photo = Bitmap.createBitmap(1000, 500, Bitmap.Config.ARGB_8888)
        val jpeg = stackBands(photo, listOf(Band(0.1f, 0.1f, 0.8f, 0.1f), Band(0.1f, 0.5f, 0.8f, 0.2f)))
        val out = BitmapFactory.decodeByteArray(jpeg, 0, jpeg.size)
        assertEquals(800, out.width)
        assertEquals(150, out.height)
    }

    /** A made-up plan: a header with the days, then nine rows, with printed lines between them. */
    private fun plan(): Bitmap {
        val b = Bitmap.createBitmap(1200, 600, Bitmap.Config.ARGB_8888)
        val c = android.graphics.Canvas(b)
        c.drawColor(android.graphics.Color.rgb(251, 250, 246))
        val ink = android.graphics.Paint().apply { color = android.graphics.Color.rgb(30, 30, 30); textSize = 16f; isAntiAlias = true }
        val top = 60f
        val rh = 50f
        c.drawText("Name", 20f, top + 32, ink)
        for (d in 1..31) c.drawText("$d", 140f + (d - 1) * 34, top + 32, ink)
        for (r in 0 until 9) c.drawText(if (r == 3) "Du" else "Person ${'A' + r}", 20f, top + rh * (r + 1) + 32, ink)
        for (r in 0..10) c.drawRect(10f, top + rh * r, 1190f, top + rh * r + 3, ink)
        return b
    }

    @Test fun `a tap on the photo snaps a band to the row, shown large`() {
        var sent: List<Band>? = null
        compose.setContent { StellwallTheme(world = "salbei", dark = false) { androidx.compose.foundation.layout.Column(androidx.compose.ui.Modifier.padding(16.dp).verticalScroll(androidx.compose.foundation.rememberScrollState())) { Crop(plan(), false, {}) { sent = it } } } }
        val photo = compose.onNodeWithTag("shift-photo")
        // The header lies between the lines at 60 and 110 of 600.
        photo.performTouchInput { click(Offset(width * 0.1f, height * (85f / 600))) }
        compose.onNodeWithText(ShiftText.PREVIEW_DAYS).assertExists()
        compose.onNodeWithText(ShiftText.NEXT).performScrollTo().performClick()
        photo.performScrollTo()
        // "Du" lies between 260 and 310.
        photo.performTouchInput { click(Offset(width * 0.1f, height * (285f / 600))) }
        compose.onRoot().captureRoboImage("src/test/screenshots/shifts-photo.png")
        compose.onNodeWithText(ShiftText.READ).performScrollTo().performClick()
        val bands = sent!!
        assertEquals(2, bands.size)
        assertEquals(0f, bands[0].x)
        assertEquals(1f, bands[0].w)
        assertEquals(61.5f / 600, bands[0].y, 0.004f)
        assertEquals(261.5f / 600, bands[1].y, 0.004f)
        assertEquals(50f / 600, bands[1].h, 0.004f)
    }

    @Test fun `tapping days on the plan`() {
        val api = FakeShifts(listOf(ShiftDay("2026-12-01", "S2"), ShiftDay("2026-12-02", "hq"), ShiftDay("2026-12-14", "fa"), ShiftDay("2026-12-24", "u")))
        val m = ShiftsModel(api, "me", LocalDate.of(2026, 11, 30))
        compose.setContent { StellwallTheme(world = "salbei", dark = false) { ShiftsScreen(m) {} } }
        compose.waitUntil(5_000) { compose.onAllNodes(androidx.compose.ui.test.hasText("13–16")).fetchSemanticsNodes().isNotEmpty() }
        compose.onRoot().captureRoboImage("src/test/screenshots/shifts.png")
        compose.onNodeWithText("Früh 6–13").performClick()
        compose.onNodeWithContentDescription("3. ${ShiftText.NONE}").performClick()
        compose.waitUntil(5_000) { api.saved.isNotEmpty() }
        assertEquals(listOf(ShiftChange("2026-12-03", "F1")), api.saved.single())
    }
}

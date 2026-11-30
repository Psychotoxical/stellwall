package app.stellwall.calendar

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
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

private val TYPES = listOf(
    ShiftType("F1", "Frühdienst", "Früh 6–13", "06:00", "13:00"),
    ShiftType("S2", "Spätdienst", "Spät 13–16", "13:00", "16:00"),
    ShiftType("hq", "Schule", "Schule", "08:15", "16:00"),
    ShiftType("fa", "Freizeitausgleich", "Freizeitausgleich"),
    ShiftType("u", "Urlaub", "Urlaub"),
)

class FakeShifts(var days: List<ShiftDay> = emptyList(), val reader: Boolean = true) : ShiftsApi {
    val saved = mutableListOf<List<ShiftChange>>()
    var readFails: Int? = null
    var read = listOf(ShiftDay("2026-12-01", "S2"), ShiftDay("2026-12-04", "dienst", "10:00", "18:00"))
    override suspend fun shifts(month: String) = ShiftsState(TYPES, days.filter { it.date.startsWith(month) }, reader)
    override suspend fun saveShifts(days: List<ShiftChange>): ShiftDays {
        saved += days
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
        assertEquals("Schule", ShiftText.tag(ShiftDay("d", "hq"), TYPES))
        assertEquals("Urlaub", ShiftText.tag(ShiftDay("d", "u"), TYPES))
        assertEquals("frei", ShiftText.tag(ShiftDay("d", "fa"), TYPES))
        assertEquals("10–18:30", ShiftText.tag(ShiftDay("d", "dienst", "10:00", "18:30"), TYPES))
        assertEquals("Dienst 10–18", ShiftText.option(ShiftDay("d", "dienst", "10:00", "18:00"), TYPES))
    }

    @Test fun `a tapped day gets the chosen shift, the same again takes it away`() = runTest {
        val api = FakeShifts()
        val m = ShiftsModel(api, today)
        m.load()
        assertEquals("2026-12", m.state.value.month.toString())
        m.pick("S2")
        m.tap("2026-12-01")
        assertEquals("S2", m.state.value.days["2026-12-01"]?.code)
        m.tap("2026-12-01")
        assertNull(m.state.value.days["2026-12-01"])
        assertEquals(listOf(ShiftChange("2026-12-01", "S2"), ShiftChange("2026-12-01", null)), api.saved.flatten())
    }

    @Test fun `a photo gives days to check, the kept ones are saved`() = runTest {
        val api = FakeShifts()
        val m = ShiftsModel(api, today)
        m.load()
        m.read(byteArrayOf(1))
        assertEquals(2, m.state.value.found!!.size)
        m.takeFound(listOf(m.state.value.found!![1]))
        assertEquals(listOf(ShiftChange("2026-12-04", "dienst", "10:00", "18:00")), api.saved.single())
        assertNull(m.state.value.found)
    }

    @Test fun `without a reader on the server the photo says so`() = runTest {
        val api = FakeShifts().also { it.readFails = 503 }
        val m = ShiftsModel(api, today)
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
        assertEquals("""{"days":[{"date":"2026-12-01","code":"S2"},{"date":"2026-12-02","code":null}]}""", body)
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

    @Test fun `tapping days on the plan`() {
        val api = FakeShifts(listOf(ShiftDay("2026-12-01", "S2"), ShiftDay("2026-12-02", "hq"), ShiftDay("2026-12-14", "fa"), ShiftDay("2026-12-24", "u")))
        val m = ShiftsModel(api, LocalDate.of(2026, 11, 30))
        compose.setContent { StellwallTheme(world = "salbei", dark = false) { ShiftsScreen(m) {} } }
        compose.waitUntil(5_000) { compose.onAllNodes(androidx.compose.ui.test.hasText("13–16")).fetchSemanticsNodes().isNotEmpty() }
        compose.onRoot().captureRoboImage("src/test/screenshots/shifts.png")
        compose.onNodeWithText("Früh 6–13").performClick()
        compose.onNodeWithContentDescription("3. ${ShiftText.NONE}").performClick()
        compose.waitUntil(5_000) { api.saved.isNotEmpty() }
        assertEquals(listOf(ShiftChange("2026-12-03", "F1")), api.saved.single())
    }
}

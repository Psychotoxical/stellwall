package app.stellwall.calendar

import java.io.File
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.double
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Test

/** The same cases the web checks, from `contract/bands.json`. */
class TableRowsTest {
    private val c = Json.parseToJsonElement(File("../../contract/bands.json").readText()).jsonObject
    private fun nums(k: String) = c.getValue(k).jsonArray.map { it.jsonPrimitive.double }
    private fun band(k: String) = (c.getValue(k) as JsonObject).let { RowBand(it.getValue("top").jsonPrimitive.double, it.getValue("bottom").jsonPrimitive.double) }
    private fun same(want: RowBand, got: RowBand) {
        assertEquals(want.top, got.top, 1e-9)
        assertEquals(want.bottom, got.bottom, 1e-9)
    }

    @Test fun `finds the printed lines and snaps a tap to its row`() {
        val lines = TableRows.lines(nums("profile"))
        val want = nums("lines")
        assertEquals(want.size, lines.size)
        want.zip(lines).forEach { (a, b) -> assertEquals(a, b, 1e-9) }
        val tapped = TableRows.rowAt(lines, c.getValue("tap").jsonPrimitive.double)
        same(band("band"), tapped)
        same(band("down"), TableRows.step(lines, tapped, 1))
        same(band("up"), TableRows.step(lines, tapped, -1))
    }

    @Test fun `without lines a band of a guessed height stays inside the photo`() {
        same(band("empty"), TableRows.rowAt(emptyList(), 0.99))
        same(band("nudgedUp"), TableRows.nudge(RowBand(0.5, 0.55), -1))
    }
}

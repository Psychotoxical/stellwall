package app.stellwall.calendar

import android.graphics.Bitmap
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** A band across the whole photo, from top to bottom, in shares of its height. */
data class RowBand(val top: Double, val bottom: Double)

/**
 * Finding the rows of a photographed duty plan, so a tap can snap a band to one table row.
 * The same rules as `shared/src/calendar/bands.ts`; both are checked against `contract/bands.json`.
 */
object TableRows {
    private const val MIN_ROW = 0.004
    private const val MAX_ROW = 0.2

    /** Centres of the printed table lines, top to bottom; [profile] is how dark each pixel row is, 0 white to 1 black. */
    fun lines(profile: List<Double>): List<Double> {
        val n = profile.size
        if (n < 10) return emptyList()
        val sorted = profile.sorted()
        val median = sorted[n / 2]
        val top = sorted[n - 1]
        val limit = max(0.25, median + (top - median) * 0.5)
        if (top < limit) return emptyList()
        val out = mutableListOf<Double>()
        var from = -1
        for (y in 0..n) {
            val dark = y < n && profile[y] >= limit
            if (dark && from < 0) from = y
            if (!dark && from >= 0) {
                out += (from + y - 1) / 2.0 / (n - 1)
                from = -1
            }
        }
        return out
    }

    /** The usual height of one row, or a guess when no lines were found. */
    fun rowHeight(lines: List<Double>): Double {
        val gaps = lines.zipWithNext { a, b -> b - a }.filter { it in MIN_ROW..MAX_ROW }.sorted()
        return if (gaps.isEmpty()) 0.03 else gaps[gaps.size / 2]
    }

    private fun clamp(top: Double, h: Double): RowBand {
        val t = min(max(0.0, top), 1 - h)
        return RowBand(t, t + h)
    }

    /** The row a tap at height [y] falls in: from the line above to the line below, else a band of the usual height around it. */
    fun rowAt(lines: List<Double>, y: Double): RowBand {
        val above = lines.lastOrNull { it <= y }
        val below = lines.firstOrNull { it > y }
        if (above != null && below != null && below - above in MIN_ROW..MAX_ROW) return RowBand(above, below)
        val h = rowHeight(lines)
        return clamp(y - h / 2, h)
    }

    /** The next row up ([dir] -1) or down ([dir] 1). */
    fun step(lines: List<Double>, band: RowBand, dir: Int): RowBand {
        val h = band.bottom - band.top
        val mid = (band.top + band.bottom) / 2
        val half = min(h, rowHeight(lines)) / 2
        val target = if (dir == 1) band.bottom + half else band.top - half
        if (target <= 0 || target >= 1) return band
        val next = rowAt(lines, target)
        if (kotlin.math.abs((next.top + next.bottom) / 2 - mid) < 1e-6) return clamp(band.top + dir * h, h)
        return next
    }

    /** A small shift, a fifth of the band, for photos whose lines were not found. */
    fun nudge(band: RowBand, dir: Int): RowBand {
        val h = band.bottom - band.top
        return clamp(band.top + dir * h * 0.2, h)
    }

    /** How dark each pixel row of the photo is across the middle half, scaled to at most 1600 rows. */
    fun darkness(photo: Bitmap): List<Double> {
        if (photo.width <= 0 || photo.height <= 0) return emptyList()
        val h = min(1600, photo.height)
        val w = max(1, (photo.width.toDouble() * h / photo.height).roundToInt())
        val small = if (h == photo.height) photo else Bitmap.createScaledBitmap(photo, w, h, true)
        val x0 = (small.width * 0.25).toInt()
        val x1 = max(x0 + 1, kotlin.math.ceil(small.width * 0.75).toInt())
        val row = IntArray(x1 - x0)
        return List(small.height) { y ->
            small.getPixels(row, 0, row.size, x0, y, row.size, 1)
            var sum = 0.0
            for (c in row) sum += 1 - (0.299 * ((c shr 16) and 0xff) + 0.587 * ((c shr 8) and 0xff) + 0.114 * (c and 0xff)) / 255
            sum / row.size
        }
    }
}

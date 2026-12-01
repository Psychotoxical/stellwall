import UIKit

/** A band across the whole photo, from top to bottom, in shares of its height. */
struct RowBand: Equatable {
    var top: Double
    var bottom: Double
}

/**
 * Finding the rows of a photographed duty plan, so a tap can snap a band to one table row.
 * The same rules as `shared/src/calendar/bands.ts`; both are checked against `contract/bands.json`.
 */
enum TableRows {
    private static let minRow = 0.004
    private static let maxRow = 0.2

    /** Centres of the printed table lines, top to bottom; `profile` is how dark each pixel row is, 0 white to 1 black. */
    static func lines(_ profile: [Double]) -> [Double] {
        let n = profile.count
        guard n >= 10 else { return [] }
        let sorted = profile.sorted()
        let median = sorted[n / 2]
        let top = sorted[n - 1]
        let limit = max(0.25, median + (top - median) * 0.5)
        guard top >= limit else { return [] }
        var out: [Double] = []
        var from = -1
        for y in 0...n {
            let dark = y < n && profile[y] >= limit
            if dark && from < 0 { from = y }
            if !dark && from >= 0 {
                out.append(Double(from + y - 1) / 2 / Double(n - 1))
                from = -1
            }
        }
        return out
    }

    /** The usual height of one row, or a guess when no lines were found. */
    static func rowHeight(_ lines: [Double]) -> Double {
        let gaps = zip(lines, lines.dropFirst()).map { $1 - $0 }.filter { $0 >= minRow && $0 <= maxRow }.sorted()
        return gaps.isEmpty ? 0.03 : gaps[gaps.count / 2]
    }

    private static func clamp(_ top: Double, _ h: Double) -> RowBand {
        let t = min(max(0, top), 1 - h)
        return RowBand(top: t, bottom: t + h)
    }

    /** The row a tap at height `y` falls in: from the line above to the line below, else a band of the usual height around it. */
    static func rowAt(_ lines: [Double], _ y: Double) -> RowBand {
        let above = lines.last { $0 <= y }
        let below = lines.first { $0 > y }
        if let above, let below, below - above >= minRow, below - above <= maxRow { return RowBand(top: above, bottom: below) }
        let h = rowHeight(lines)
        return clamp(y - h / 2, h)
    }

    /** The next row up (`dir` -1) or down (`dir` 1). */
    static func step(_ lines: [Double], _ band: RowBand, _ dir: Int) -> RowBand {
        let h = band.bottom - band.top
        let mid = (band.top + band.bottom) / 2
        let half = min(h, rowHeight(lines)) / 2
        let target = dir == 1 ? band.bottom + half : band.top - half
        guard target > 0, target < 1 else { return band }
        let next = rowAt(lines, target)
        if abs((next.top + next.bottom) / 2 - mid) < 1e-6 { return clamp(band.top + Double(dir) * h, h) }
        return next
    }

    /** A small shift, a fifth of the band, for photos whose lines were not found. */
    static func nudge(_ band: RowBand, _ dir: Int) -> RowBand {
        let h = band.bottom - band.top
        return clamp(band.top + Double(dir) * h * 0.2, h)
    }

    /** How dark each pixel row of the (upright) picture is across the middle half, scaled to at most 1600 rows. */
    static func darkness(_ cg: CGImage) -> [Double] {
        guard cg.width > 0, cg.height > 0 else { return [] }
        let h = min(1600, cg.height)
        let w = max(1, Int((Double(cg.width) * Double(h) / Double(cg.height)).rounded()))
        var px = [UInt8](repeating: 255, count: w * h * 4)
        let drawn = px.withUnsafeMutableBytes { buf -> Bool in
            guard let ctx = CGContext(data: buf.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
                                      space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return false }
            ctx.interpolationQuality = .medium
            ctx.draw(cg, in: CGRect(x: 0, y: 0, width: w, height: h))
            return true
        }
        guard drawn else { return [] }
        let x0 = Int(Double(w) * 0.25)
        let x1 = max(x0 + 1, Int((Double(w) * 0.75).rounded(.up)))
        // The bitmap's first row in memory is the top of the picture.
        return (0..<h).map { y in
            var sum = 0.0
            for x in x0..<x1 {
                let i = (y * w + x) * 4
                sum += 1 - (0.299 * Double(px[i]) + 0.587 * Double(px[i + 1]) + 0.114 * Double(px[i + 2])) / 255
            }
            return sum / Double(x1 - x0)
        }
    }
}

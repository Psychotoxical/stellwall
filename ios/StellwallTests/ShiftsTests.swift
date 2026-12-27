import XCTest
import SwiftUI
@testable import Stellwall

private let TYPES = [
    ShiftType(code: "F1", label: "Frühdienst", short: "Früh 6–13", start: "06:00", end: "13:00"),
    ShiftType(code: "S2", label: "Spätdienst", short: "Spät 13–16", start: "13:00", end: "16:00"),
    ShiftType(code: "hq", label: "Schule", short: "Schule", start: "08:15", end: "16:00"),
    ShiftType(code: "fa", label: "Freizeitausgleich", short: "Freizeitausgleich"),
    ShiftType(code: "u", label: "Urlaub", short: "Urlaub"),
]

final class FakeShifts: ShiftsAPI {
    var days: [ShiftDay]
    var saved: [[ShiftChange]] = []
    var readFails: Int?
    var read = [ShiftDay(date: "2026-12-01", code: "S2"), ShiftDay(date: "2026-12-04", code: "dienst", start: "10:00", end: "18:00")]
    init(_ days: [ShiftDay] = []) { self.days = days }
    var savedFor: [String?] = []
    func members() async throws -> [Member] { [alexMember, samMember] }
    func shifts(month: String, memberId: String?) async throws -> ShiftsState { ShiftsState(types: TYPES, days: days.filter { $0.date.hasPrefix(month) }, reader: true) }
    func saveShifts(_ changes: [ShiftChange], memberId: String?) async throws -> ShiftDays {
        saved.append(changes)
        savedFor.append(memberId)
        for c in changes {
            days.removeAll { $0.date == c.date }
            if let code = c.code { days.append(ShiftDay(date: c.date, code: code, start: c.start, end: c.end)) }
        }
        return ShiftDays(days: days)
    }
    func readShifts(month: String, jpeg: Data) async throws -> ShiftDays {
        if let s = readFails { throw APIError(status: s, code: "x") }
        return ShiftDays(days: read)
    }
}

@MainActor
final class ShiftsTests: XCTestCase {
    private let today = Day(2026, 11, 30)

    func testTagsReadLikeThePlan() {
        XCTAssertEqual(ShiftText.tag(ShiftDay(date: "d", code: "F1"), TYPES), "6–13")
        XCTAssertEqual(ShiftText.tag(ShiftDay(date: "d", code: "hq"), TYPES), "Schule")
        XCTAssertEqual(ShiftText.tag(ShiftDay(date: "d", code: "u"), TYPES), "Urlaub")
        XCTAssertEqual(ShiftText.tag(ShiftDay(date: "d", code: "fa"), TYPES), "frei")
        XCTAssertEqual(ShiftText.tag(ShiftDay(date: "d", code: "dienst", start: "10:00", end: "18:30"), TYPES), "10–18:30")
    }

    func testANightShiftFitsTheCellAndHasItsOwnColour() {
        let types = TYPES + [ShiftType(code: "N1", label: "Nachtdienst", short: "Nacht 20:30–6:15", start: "20:30", end: "06:15")]
        XCTAssertEqual(ShiftText.tag(ShiftDay(date: "d", code: "N1"), types), "Nacht")
        XCTAssertEqual(ShiftText.option(ShiftDay(date: "d", code: "N1"), types), "Nacht 20:30–6:15")
        XCTAssertEqual(shiftKind("N1"), .night)
    }

    func testAnEmptyDayGetsTheShiftADayWithAShiftAsksFirst() async {
        let api = FakeShifts()
        let m = ShiftsModel(api: api, meId: "me", today: today)
        await m.load()
        XCTAssertEqual(m.key, "2026-12")
        m.brush = "S2"
        await m.tap("2026-12-01")
        XCTAssertEqual(m.days["2026-12-01"]?.code, "S2")
        await m.tap("2026-12-01")
        XCTAssertEqual(m.ask?.date, "2026-12-01")
        XCTAssertEqual(api.saved.count, 1)
        await m.remove()
        XCTAssertNil(m.days["2026-12-01"])
        XCTAssertEqual(api.saved.flatMap { $0 }, [ShiftChange(date: "2026-12-01", code: "S2"), ShiftChange(date: "2026-12-01", code: nil)])
    }

    func testAPlanIsFilledInForThePersonChosenAMonthEmptiedOnlyAfterAsking() async {
        let api = FakeShifts([ShiftDay(date: "2026-12-02", code: "S2"), ShiftDay(date: "2026-12-05", code: "u")])
        let m = ShiftsModel(api: api, meId: "me", today: today)
        await m.load()
        XCTAssertEqual(m.members.map(\.displayName), ["Alex", "Sam"])
        await m.forWhom("sam")
        await m.tap("2026-12-03")
        XCTAssertEqual(api.savedFor.last, "sam")
        m.askClear = true
        await m.clearMonth()
        XCTAssertEqual(api.saved.last, [ShiftChange(date: "2026-12-02", code: nil), ShiftChange(date: "2026-12-03", code: nil), ShiftChange(date: "2026-12-05", code: nil)])
    }

    func testAPhotoGivesDaysToCheckTheKeptOnesAreSaved() async {
        let api = FakeShifts()
        let m = ShiftsModel(api: api, meId: "me", today: today)
        await m.read(Data([1]))
        XCTAssertEqual(m.found?.count, 2)
        await m.takeFound([m.found![1]])
        XCTAssertEqual(api.saved.last, [ShiftChange(date: "2026-12-04", code: "dienst", start: "10:00", end: "18:00")])
        XCTAssertNil(m.found)
        api.readFails = 503
        await m.read(Data([1]))
        XCTAssertEqual(m.error, ShiftText.noReader)
    }

    func testAClearedDayIsSentAsNull() throws {
        let data = try JSONEncoder().encode(ShiftChange(date: "2026-12-02", code: nil))
        XCTAssertEqual(String(data: data, encoding: .utf8)!.contains("\"code\":null"), true)
    }

    func testThePlanParsesAsTheServerHasIt() throws {
        let s = try APIClient.decoder.decode(ShiftsState.self, from: Contract.load("shifts").body)
        XCTAssertTrue(s.types.contains { $0.code == "hq" })
        let saved = try APIClient.decoder.decode(ShiftDays.self, from: Contract.load("shifts-saved").body)
        XCTAssertEqual(saved.days[1], ShiftDay(date: "2026-12-03", code: "dienst", start: "10:00", end: "18:00"))
        let read = try APIClient.decoder.decode(ShiftDays.self, from: Contract.load("shifts-read").body)
        XCTAssertEqual(read.days[1].code, "hq")
    }

    func testTheTwoMarkedBandsAreStackedDaysOnTop() {
        let img = UIGraphicsImageRenderer(size: CGSize(width: 1000, height: 500), format: { let f = UIGraphicsImageRendererFormat(); f.scale = 1; return f }()).image { _ in }
        let jpeg = stackBands(img, [Band(x: 0.1, y: 0.1, w: 0.8, h: 0.1), Band(x: 0.1, y: 0.5, w: 0.8, h: 0.2)])!
        let out = UIImage(data: jpeg)!
        XCTAssertEqual(out.size.width * out.scale, 800)
        XCTAssertEqual(out.size.height * out.scale, 150)
    }

    /** The same cases the web checks, from `contract/bands.json`. */
    func testTableRowsMatchTheWeb() throws {
        let data = try Data(contentsOf: Contract.dir.appendingPathComponent("bands.json"))
        let c = try JSONSerialization.jsonObject(with: data) as! [String: Any]
        func band(_ k: String) -> RowBand { let o = c[k] as! [String: Double]; return RowBand(top: o["top"]!, bottom: o["bottom"]!) }
        func same(_ want: RowBand, _ got: RowBand, line: UInt = #line) {
            XCTAssertEqual(want.top, got.top, accuracy: 1e-9, line: line)
            XCTAssertEqual(want.bottom, got.bottom, accuracy: 1e-9, line: line)
        }
        let lines = TableRows.lines(c["profile"] as! [Double])
        let want = c["lines"] as! [Double]
        XCTAssertEqual(lines.count, want.count)
        for (a, b) in zip(want, lines) { XCTAssertEqual(a, b, accuracy: 1e-9) }
        let tapped = TableRows.rowAt(lines, c["tap"] as! Double)
        same(band("band"), tapped)
        same(band("down"), TableRows.step(lines, tapped, 1))
        same(band("up"), TableRows.step(lines, tapped, -1))
        same(band("empty"), TableRows.rowAt([], 0.99))
        same(band("nudgedUp"), TableRows.nudge(RowBand(top: 0.5, bottom: 0.55), -1))
    }

    /** A made-up plan: a header with the days, then nine rows, with printed lines between them. */
    private func plan() -> UIImage {
        let f = UIGraphicsImageRendererFormat(); f.scale = 1
        return UIGraphicsImageRenderer(size: CGSize(width: 1200, height: 600), format: f).image { ctx in
            UIColor(red: 0.98, green: 0.98, blue: 0.96, alpha: 1).setFill()
            ctx.fill(CGRect(x: 0, y: 0, width: 1200, height: 600))
            let ink: [NSAttributedString.Key: Any] = [.font: UIFont.systemFont(ofSize: 16), .foregroundColor: UIColor.darkGray]
            let top: CGFloat = 60, rh: CGFloat = 50
            ("Name" as NSString).draw(at: CGPoint(x: 20, y: top + 16), withAttributes: ink)
            for d in 1...31 { ("\(d)" as NSString).draw(at: CGPoint(x: 140 + CGFloat(d - 1) * 34, y: top + 16), withAttributes: ink) }
            for r in 0..<9 { ((r == 3 ? "Du" : "Person \(Character(UnicodeScalar(65 + r)!))") as NSString).draw(at: CGPoint(x: 20, y: top + rh * CGFloat(r + 1) + 16), withAttributes: ink) }
            UIColor(white: 0.12, alpha: 1).setFill()
            for r in 0...10 { ctx.fill(CGRect(x: 10, y: top + rh * CGFloat(r), width: 1180, height: 3)) }
        }
    }

    func testTheLinesOfAPhotographedPlanAreFound() {
        let cg = plan().cgImage!
        let lines = TableRows.lines(TableRows.darkness(cg))
        XCTAssertEqual(lines.count, 11)
        // A tap on "Du" gives the band from the line above it to the line below.
        let du = TableRows.rowAt(lines, 285.0 / 600)
        XCTAssertEqual(du.top, 261.0 / 599, accuracy: 0.004)
        XCTAssertEqual(du.bottom, 311.0 / 599, accuracy: 0.004)
    }

    func testTheDutyPlanPhotoWithBothBands() {
        let cg = plan().cgImage!
        let lines = TableRows.lines(TableRows.darkness(cg))
        let view = ScrollView { CropView(photo: plan(), reading: false, onCancel: {}, onRead: { _ in }, bands: [TableRows.rowAt(lines, 85.0 / 600), TableRows.rowAt(lines, 285.0 / 600)], step: 1).padding(16) }
        snap(view, world: "salbei", named: "shifts-photo")
    }

    func testTheDutyPlanPicture() async {
        let m = ShiftsModel(api: FakeShifts([ShiftDay(date: "2026-12-01", code: "S2"), ShiftDay(date: "2026-12-02", code: "hq"), ShiftDay(date: "2026-12-14", code: "fa"), ShiftDay(date: "2026-12-24", code: "u")]), meId: "me", today: today)
        await m.load()
        snap(ShiftsView(model: m) {}, world: "salbei", named: "shifts")
    }
}

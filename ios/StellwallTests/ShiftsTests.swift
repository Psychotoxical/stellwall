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

    func testTheDutyPlanPicture() async {
        let m = ShiftsModel(api: FakeShifts([ShiftDay(date: "2026-12-01", code: "S2"), ShiftDay(date: "2026-12-02", code: "hq"), ShiftDay(date: "2026-12-14", code: "fa"), ShiftDay(date: "2026-12-24", code: "u")]), meId: "me", today: today)
        await m.load()
        snap(ShiftsView(model: m) {}, world: "salbei", named: "shifts")
    }
}

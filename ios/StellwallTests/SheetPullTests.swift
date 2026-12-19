import XCTest
@testable import Stellwall

/** When a window pulled down by its content closes. */
final class SheetPullTests: XCTestCase {
    func testACalmPullOverAQuarterOfTheHeightCloses() {
        XCTAssertTrue(SheetPull.closes(travel: 200, height: 800, velocity: 0))
        XCTAssertTrue(SheetPull.closes(travel: 376, height: 812, velocity: 200))
    }

    func testAShortPullKeepsTheWindow() {
        XCTAssertFalse(SheetPull.closes(travel: 199, height: 800, velocity: 300))
        XCTAssertFalse(SheetPull.closes(travel: 0, height: 800, velocity: 300))
    }

    func testAFingerGoingBackUpKeepsTheWindow() {
        XCTAssertFalse(SheetPull.closes(travel: 400, height: 800, velocity: -300))
        XCTAssertTrue(SheetPull.closes(travel: 400, height: 800, velocity: -20), "a finger at rest trembles a little")
    }

    func testAWindowWithoutAHeightStays() {
        XCTAssertFalse(SheetPull.closes(travel: 0, height: 0, velocity: 0))
    }
}

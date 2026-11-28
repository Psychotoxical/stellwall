import XCTest
@testable import Stellwall

/** A row swipe behaves as iPhone notifications: short opens, long runs, a flick does nothing. */
final class SwipeTests: XCTestCase {
    let width: CGFloat = 390

    func testAShortSwipeOpensTheRowAndRunsNothing() {
        XCTAssertEqual(SwipeMath.end(-110, width: width), .open)
        XCTAssertEqual(SwipeMath.end(110, width: width), .open)
    }

    func testAFlickSpringsBack() {
        XCTAssertEqual(SwipeMath.end(-40, width: width), .close)
    }

    func testOnlyALongSwipeRunsTheAction() {
        XCTAssertEqual(SwipeMath.end(-0.69 * width, width: width), .open)
        XCTAssertEqual(SwipeMath.end(-0.7 * width, width: width), .run)
        XCTAssertEqual(SwipeMath.end(0.9 * width, width: width), .run)
    }

    func testPastTheButtonTheRowBrakes() {
        XCTAssertEqual(SwipeMath.shown(-60, width: width), -60)
        XCTAssertEqual(SwipeMath.shown(-200, width: width), -(88 + 112 * 0.4), accuracy: 0.001)
        // Where a long swipe counts, the row lets go and follows the finger again.
        XCTAssertEqual(SwipeMath.shown(-300, width: width), -300)
    }
}

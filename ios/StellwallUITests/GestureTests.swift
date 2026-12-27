import XCTest

/** The real screens on sample data, worked like a person would: taps, swipes, drags. */
final class GestureTests: XCTestCase {
    private func launch() -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-ui-test-shopping"]
        app.launch()
        XCTAssertTrue(app.buttons["Milch bearbeiten"].waitForExistence(timeout: 10))
        return app
    }

    /**
     * The window closes within a second, but on a busy machine a single look at the screen can take several.
     * The long wait only gives that look its time: a window that stays open still fails.
     */
    private func assertGone(_ e: XCUIElement, file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertTrue(e.waitForNonExistence(timeout: 30), "still on screen", file: file, line: line)
    }

    func testTheEditWindowCanBeSwipedAwayFromItsMiddle() {
        let app = launch()
        app.buttons["Milch bearbeiten"].tap()
        let title = app.staticTexts["Eintrag bearbeiten"]
        XCTAssertTrue(title.waitForExistence(timeout: 5))
        // Grab the window in its middle, as people do, and pull it down.
        let window = app.windows.firstMatch
        let middle = window.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.55))
        middle.press(forDuration: 0.05, thenDragTo: window.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 1.0)), withVelocity: .fast, thenHoldForDuration: 0)
        assertGone(title)
    }

    func testTheEditWindowCanBeSwipedAwayByItsHandle() {
        let app = launch()
        app.buttons["Milch bearbeiten"].tap()
        let title = app.staticTexts["Eintrag bearbeiten"]
        XCTAssertTrue(title.waitForExistence(timeout: 5))
        let window = app.windows.firstMatch
        window.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.12)).press(forDuration: 0.05, thenDragTo: window.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 1.0)), withVelocity: .fast, thenHoldForDuration: 0)
        assertGone(title)
    }

    /** People grab the window where it is: often on a text field. */
    func testTheEditWindowCanBeSwipedAwayStartingOnATextField() {
        let app = launch()
        app.buttons["Milch bearbeiten"].tap()
        let title = app.staticTexts["Eintrag bearbeiten"]
        XCTAssertTrue(title.waitForExistence(timeout: 5))
        let field = app.textFields.firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 5))
        let window = app.windows.firstMatch
        field.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).press(forDuration: 0.05, thenDragTo: window.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 1.0)), withVelocity: .fast, thenHoldForDuration: 0)
        assertGone(title)
    }

    /** Pulls the open edit window down calmly, a finger's way from [y] (points from the top). */
    private func pullCalmly(_ app: XCUIApplication, from y: CGFloat, by way: CGFloat) {
        let window = app.windows.firstMatch
        let start = window.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: window.frame.width / 2, dy: y))
        start.press(forDuration: 0.05, thenDragTo: start.withOffset(CGVector(dx: 0, dy: way)), withVelocity: 400, thenHoldForDuration: 0)
    }

    /** From the middle the screen ends before half the window's height: a calm pull must do with less. */
    func testACalmPullFromTheMiddleClosesTheEditWindowAndItOpensAgain() {
        let app = launch()
        let title = app.staticTexts["Eintrag bearbeiten"]
        for _ in 1...2 {
            app.buttons["Milch bearbeiten"].tap()
            XCTAssertTrue(title.waitForExistence(timeout: 5))
            pullCalmly(app, from: app.windows.firstMatch.frame.height * 0.55, by: 290)
            assertGone(title)
        }
    }

    func testACalmPullFromATextFieldClosesTheEditWindow() {
        let app = launch()
        app.buttons["Milch bearbeiten"].tap()
        let title = app.staticTexts["Eintrag bearbeiten"]
        XCTAssertTrue(title.waitForExistence(timeout: 5))
        pullCalmly(app, from: app.textFields.firstMatch.frame.midY, by: 290)
        assertGone(title)
    }

    func testAShortPullKeepsTheEditWindow() {
        let app = launch()
        app.buttons["Milch bearbeiten"].tap()
        let title = app.staticTexts["Eintrag bearbeiten"]
        XCTAssertTrue(title.waitForExistence(timeout: 5))
        pullCalmly(app, from: app.windows.firstMatch.frame.height * 0.55, by: 110)
        XCTAssertFalse(title.waitForNonExistence(timeout: 3), "a short pull must not close the window")
    }

    /** Someone was typing: the keyboard is up, and the window is pulled down anyway. */
    func testTheEditWindowCanBeSwipedAwayWithTheKeyboardOpen() {
        let app = launch()
        app.buttons["Milch bearbeiten"].tap()
        let title = app.staticTexts["Eintrag bearbeiten"]
        XCTAssertTrue(title.waitForExistence(timeout: 5))
        app.textFields.firstMatch.tap()
        XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 5))
        let window = app.windows.firstMatch
        window.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.3)).press(forDuration: 0.05, thenDragTo: window.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 1.0)), withVelocity: .fast, thenHoldForDuration: 0)
        // The first pull may only take the keyboard away; a second one must close the window.
        if title.exists {
            window.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.3)).press(forDuration: 0.05, thenDragTo: window.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 1.0)), withVelocity: .fast, thenHoldForDuration: 0)
        }
        assertGone(title)
    }

    /** Drags a finger sideways along the row of [e], between two shares of the screen width; start left of the tick box. */
    private func drag(_ app: XCUIApplication, _ e: XCUIElement, from a: CGFloat, to b: CGFloat, down: CGFloat = 0, velocity: XCUIGestureVelocity = .slow) {
        let window = app.windows.firstMatch
        let w = window.frame.width
        let origin = window.coordinate(withNormalizedOffset: .zero)
        let start = origin.withOffset(CGVector(dx: w * a, dy: e.frame.midY))
        let end = origin.withOffset(CGVector(dx: w * b, dy: e.frame.midY + down))
        start.press(forDuration: 0.05, thenDragTo: end, withVelocity: velocity, thenHoldForDuration: 0.1)
    }

    /** A delete must not end in "Das hat nicht geklappt" (a second delete of the same row would). */
    private func noError(_ app: XCUIApplication) {
        sleep(1)
        XCTAssertFalse(app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH 'Das hat nicht geklappt'")).firstMatch.exists, "the delete showed an error")
    }

    func testALongSwipeLeftDeletesARow() {
        let app = launch()
        drag(app, app.buttons["Milch bearbeiten"], from: 0.8, to: 0.04)
        expectation(for: NSPredicate(format: "exists == false"), evaluatedWith: app.buttons["Milch bearbeiten"])
        waitForExpectations(timeout: 5)
        noError(app)
    }

    func testALongSwipeRightTicksARowOff() {
        let app = launch()
        drag(app, app.buttons["Bananen bearbeiten"], from: 0.08, to: 0.92)
        XCTAssertTrue(app.buttons["Bananen wieder offen"].waitForExistence(timeout: 5))
    }

    func testAShortSwipeOnlyOpensTheRowAndItsButtonDeletes() {
        let app = launch()
        let milk = app.buttons["Milch bearbeiten"]
        drag(app, milk, from: 0.7, to: 0.4)
        let delete = app.buttons["Eintrag löschen"]
        XCTAssertTrue(delete.waitForExistence(timeout: 5))
        XCTAssertTrue(milk.exists, "a short swipe must not delete")
        delete.tap()
        expectation(for: NSPredicate(format: "exists == false"), evaluatedWith: milk)
        waitForExpectations(timeout: 5)
        noError(app)
    }

    /** A thumb never moves level: a swipe that drifts a little up or down must open the row too. */
    func testASlantedSwipeOpensTheRow() {
        for down: CGFloat in [24, -24] {
            let app = launch()
            drag(app, app.buttons["Milch bearbeiten"], from: 0.7, to: 0.4, down: down)
            XCTAssertTrue(app.buttons["Eintrag löschen"].waitForExistence(timeout: 5), "drifting by \(down) points")
        }
    }

    func testAMostlyUprightDragLeavesTheRow() {
        let app = launch()
        drag(app, app.buttons["Milch bearbeiten"], from: 0.7, to: 0.4, down: 150)
        XCTAssertFalse(app.buttons["Eintrag löschen"].waitForExistence(timeout: 2), "scrolling must not open the row")
    }

    func testAQuickFlickLeavesTheRow() {
        let app = launch()
        let milk = app.buttons["Milch bearbeiten"]
        drag(app, milk, from: 0.7, to: 0.6, velocity: .fast)
        sleep(1)
        XCTAssertTrue(milk.exists, "a flick must not delete")
        XCTAssertFalse(app.buttons["Eintrag löschen"].exists, "a flick must not open the row")
    }

    /** On the phone a swipe often starts on the tick box, which moves along under the finger. */
    func testAShortSwipeStartingOnTheTickBoxOpensTheRowAndTicksNothing() {
        let app = launch()
        let milk = app.buttons["Milch bearbeiten"]
        drag(app, milk, from: 0.9, to: 0.6)
        XCTAssertTrue(app.buttons["Eintrag löschen"].waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons["Milch wieder offen"].exists, "the swipe ticked the row off")
        app.buttons["Eintrag löschen"].tap()
        expectation(for: NSPredicate(format: "exists == false"), evaluatedWith: milk)
        waitForExpectations(timeout: 5)
        noError(app)
    }

    func testALongSwipeStartingOnTheTickBoxDeletesWithoutAnError() {
        let app = launch()
        drag(app, app.buttons["Milch bearbeiten"], from: 0.92, to: 0.08)
        expectation(for: NSPredicate(format: "exists == false"), evaluatedWith: app.buttons["Milch bearbeiten"])
        waitForExpectations(timeout: 5)
        noError(app)
    }
}

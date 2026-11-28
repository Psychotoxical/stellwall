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

    func testTheEditWindowCanBeSwipedAwayFromItsMiddle() {
        let app = launch()
        app.buttons["Milch bearbeiten"].tap()
        let title = app.staticTexts["Eintrag bearbeiten"]
        XCTAssertTrue(title.waitForExistence(timeout: 5))
        // Grab the window in its middle, as people do, and pull it down.
        let window = app.windows.firstMatch
        let middle = window.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.55))
        middle.press(forDuration: 0.05, thenDragTo: window.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 1.0)), withVelocity: .fast, thenHoldForDuration: 0)
        let gone = NSPredicate(format: "exists == false")
        expectation(for: gone, evaluatedWith: title)
        waitForExpectations(timeout: 5)
    }

    func testTheEditWindowCanBeSwipedAwayByItsHandle() {
        let app = launch()
        app.buttons["Milch bearbeiten"].tap()
        let title = app.staticTexts["Eintrag bearbeiten"]
        XCTAssertTrue(title.waitForExistence(timeout: 5))
        let window = app.windows.firstMatch
        window.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.12)).press(forDuration: 0.05, thenDragTo: window.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 1.0)), withVelocity: .fast, thenHoldForDuration: 0)
        expectation(for: NSPredicate(format: "exists == false"), evaluatedWith: title)
        waitForExpectations(timeout: 5)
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
        expectation(for: NSPredicate(format: "exists == false"), evaluatedWith: title)
        waitForExpectations(timeout: 5)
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
        expectation(for: NSPredicate(format: "exists == false"), evaluatedWith: title)
        waitForExpectations(timeout: 5)
    }

    /** Drags a finger sideways along the row of [e], between two shares of the screen width; start left of the tick box. */
    private func drag(_ app: XCUIApplication, _ e: XCUIElement, from a: CGFloat, to b: CGFloat, velocity: XCUIGestureVelocity = .slow) {
        let window = app.windows.firstMatch
        let w = window.frame.width
        let origin = window.coordinate(withNormalizedOffset: .zero)
        let start = origin.withOffset(CGVector(dx: w * a, dy: e.frame.midY))
        let end = origin.withOffset(CGVector(dx: w * b, dy: e.frame.midY))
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

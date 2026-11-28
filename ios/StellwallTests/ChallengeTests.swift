import XCTest
import SwiftUI
@testable import Stellwall

final class FakeChallenge: ChallengeAPI {
    var state: ChallengeState
    var redeemedIds: [String] = []
    var loads = 0
    init(_ state: ChallengeState) { self.state = state }
    func challenge() async throws -> ChallengeState { loads += 1; return state }
    func redeemed(_ id: String) async throws { redeemedIds.append(id) }
    func members() async throws -> [Member] { [alexMember, samMember] }
}

private let announced = ChallengeState(current: ChallengeNow(id: "c1", prize: "Amazon-Gutschein 15 €", month: "2026-12", running: false, players: [Standing(id: "sam", points: 0), Standing(id: "me", points: 0)]))
private let running = ChallengeState(current: ChallengeNow(id: "c1", prize: "Amazon-Gutschein 15 €", month: "2026-12", running: true, players: [Standing(id: "sam", points: 3), Standing(id: "me", points: 1)]))
private let won = ChallengeState(
    won: [ChallengeWon(id: "c1", prize: "Amazon-Gutschein 15 €", month: "2026-12", code: "ABCD-1234", link: "https://www.amazon.de/gc/redeem", winners: ["me"])],
    last: ChallengeLast(id: "c1", prize: "Amazon-Gutschein 15 €", month: "2026-12", winners: ["me"])
)

final class TakingTodos: TodosAPI {
    var fail = false
    var taken: [String] = []
    func members() async throws -> [Member] { [alexMember] }
    func todos(view: String, mine: Bool) async throws -> [Occurrence] {
        [Occurrence(todoId: "t1", title: "Fenster putzen", date: nil, at: nil, overdue: false, done: nil, assignees: [], needsConfirm: false, everyone: true, createdBy: "sam")]
    }
    func todo(_ id: String) async throws -> TodoRule { throw OfflineError() }
    func createTodo(_ body: [String: Any]) async throws {}
    func updateTodo(_ id: String, _ body: [String: Any]) async throws {}
    func deleteTodo(_ id: String) async throws {}
    func done(_ id: String, date: String) async throws {}
    func undone(_ id: String, date: String) async throws {}
    func todoSuggestions(_ q: String) async throws -> [String] { [] }
    func take(_ id: String) async throws {
        taken.append(id)
        if fail { throw APIError(status: 409, code: "taken", until: nil) }
    }
}

@MainActor
final class ChallengeTests: XCTestCase {
    func testTextsReadLikeTheWebApp() {
        XCTAssertEqual(ChallengeText.monthName("2026-12"), "Dezember")
        XCTAssertEqual(ChallengeText.announced("Dezember"), "Neue Challenge ab 1. Dezember")
        XCTAssertEqual(ChallengeText.points(1), "1 Punkt")
        XCTAssertEqual(ChallengeText.points(3), "3 Punkte")
    }

    func testTheChallengeParsesAsTheServerSendsIt() throws {
        let none = try APIClient.decoder.decode(ChallengeState.self, from: Contract.load("challenge-none").body)
        XCTAssertNil(none.current)
        let a = try APIClient.decoder.decode(ChallengeState.self, from: Contract.load("challenge-announced").body)
        XCTAssertEqual(a.current?.month, "2026-12")
        XCTAssertEqual(a.current?.running, false)
        XCTAssertNil(a.current?.code)
        let r = try APIClient.decoder.decode(ChallengeState.self, from: Contract.load("challenge-running").body)
        XCTAssertEqual(r.current?.players.first?.points, 1)
        let w = try APIClient.decoder.decode(ChallengeState.self, from: Contract.load("challenge-won").body)
        XCTAssertEqual(w.won.first?.code, "ABCD-1234")
        XCTAssertEqual(w.won.first?.link, "https://www.amazon.de/gc/redeem")
    }

    func testTicksReloadTheStandingsRedeemedTakesTheCardAway() async {
        let api = FakeChallenge(won)
        let m = ChallengeModel(api: api)
        await m.load()
        XCTAssertEqual(m.name("me"), "Alex")
        await m.onLive(.todos)
        await m.onLive(.meals)
        XCTAssertEqual(api.loads, 2)
        api.state = ChallengeState()
        await m.redeemed("c1")
        XCTAssertEqual(api.redeemedIds, ["c1"])
        XCTAssertEqual(m.state?.won, [])
    }

    func testATodoNobodyHasIsTakenAQuickerOneIsNamed() async {
        let api = TakingTodos()
        let m = TodosModel(api: api, me: alexMember)
        await m.load()
        await m.take(m.list![0])
        XCTAssertEqual(api.taken, ["t1"])
        XCTAssertNil(m.error)
        api.fail = true
        await m.take(m.list![0])
        XCTAssertEqual(m.error, TodoText.taken)
    }

    func testTheChallengeBoxPictures() async {
        for (state, name) in [(announced, "announced"), (running, "running"), (won, "won")] {
            let m = ChallengeModel(api: FakeChallenge(state))
            await m.load()
            snap(ChallengeBox(model: m, meId: "me").padding(16), world: "salbei", named: name)
        }
        let t = TodosModel(api: TakingTodos(), me: alexMember)
        await t.load()
        snap(TodosView(model: t), world: "flieder", named: "todos-take")
    }
}

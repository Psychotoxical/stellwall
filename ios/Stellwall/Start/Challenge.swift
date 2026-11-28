import SwiftUI
import UIKit

struct Standing: Codable, Equatable {
    let id: String
    let points: Int
}

/** The challenge being announced (running false) or counted (running true). */
struct ChallengeNow: Codable, Equatable {
    let id: String
    let prize: String
    /** YYYY-MM: the month it counts. */
    let month: String
    let running: Bool
    let players: [Standing]
    var code: String? = nil
    var link: String? = nil
}

/** A prize this member has won and not marked as redeemed yet. */
struct ChallengeWon: Codable, Equatable, Identifiable {
    let id: String
    let prize: String
    let month: String
    let code: String?
    let link: String?
    let winners: [String]
}

struct ChallengeLast: Codable, Equatable {
    let id: String
    let prize: String
    let month: String
    let winners: [String]
}

struct ChallengeState: Codable, Equatable {
    var current: ChallengeNow? = nil
    var won: [ChallengeWon] = []
    var last: ChallengeLast? = nil
}

protocol ChallengeAPI {
    func challenge() async throws -> ChallengeState
    func redeemed(_ id: String) async throws
    func members() async throws -> [Member]
}

extension APIClient: ChallengeAPI {
    func challenge() async throws -> ChallengeState { try await json(ChallengeState.self, "GET", "api/challenge") }
    func redeemed(_ id: String) async throws { try await send("POST", "api/challenge/\(id)/redeemed") }
}

enum ChallengeText {
    static let page = "Challenge"
    static func announced(_ month: String) -> String { "Neue Challenge ab 1. \(month)" }
    static func running(_ month: String) -> String { "Challenge im \(month)" }
    static let lead = "Wer die meisten To-dos erledigt, gewinnt:"
    static func startsOn(_ month: String) -> String { "Gezählt wird ab dem 1. \(month). Jedes erledigte To-do bringt einen Punkt." }
    static func points(_ n: Int) -> String { n == 1 ? "1 Punkt" : "\(n) Punkte" }
    static let won = "Gewonnen!"
    static func wonLead(_ month: String) -> String { "Du hast die Challenge im \(month) gewonnen:" }
    static let code = "Code"
    static let copy = "Kopieren"
    static let copied = "Kopiert"
    static let redeem = "Einlösen"
    static let redeemed = "Eingelöst"
    static func lastWinner(_ who: String, _ month: String, _ prize: String) -> String { "\(who) hat die Challenge im \(month) gewonnen: \(prize)." }

    /** "Dezember" for 2026-12. */
    static func monthName(_ m: String) -> String {
        let parts = m.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 2, (1...12).contains(parts[1]) else { return m }
        return ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"][parts[1] - 1]
    }
}

/** The challenge box on Start; ticks elsewhere change the standings, so to-do hints reload it. */
@MainActor
@Observable
final class ChallengeModel {
    private(set) var state: ChallengeState?
    private(set) var members: [Member] = []
    private let api: ChallengeAPI

    init(api: ChallengeAPI) { self.api = api }

    func load() async {
        if members.isEmpty, let m = try? await api.members() { members = m }
        if let s = try? await api.challenge() { state = s }
    }

    func onLive(_ e: LiveEvent) async { if e == .todos || e == .connected { await load() } }

    func name(_ id: String) -> String { members.first { $0.id == id }?.displayName ?? "?" }

    /** The card goes at once; the server catches up. */
    func redeemed(_ id: String) async {
        state?.won.removeAll { $0.id == id }
        try? await api.redeemed(id)
        await load()
    }
}

/** The coloured box on the start page: a prize to win, the standings, or what one has won. */
struct ChallengeBox: View {
    let model: ChallengeModel
    let meId: String
    @Environment(\.palette) private var p

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if let s = model.state {
                ForEach(s.won) { w in WonCard(w: w) { Task { await model.redeemed(w.id) } } }
                if let c = s.current {
                    card {
                        let month = ChallengeText.monthName(c.month)
                        head(c.running ? ChallengeText.running(month) : ChallengeText.announced(month))
                        Text(ChallengeText.lead).font(.swBody)
                        prize(c.prize)
                        if c.running {
                            VStack(spacing: 0) {
                                ForEach(Array(c.players.enumerated()), id: \.element.id) { i, pl in
                                    if i > 0 { Divider().overlay(p.changeInk.color.opacity(0.18)) }
                                    HStack {
                                        Text(model.name(pl.id)).font(.swBody).fontWeight(pl.id == meId ? .heavy : .regular)
                                        Spacer()
                                        Text(ChallengeText.points(pl.points)).font(.swBody).fontWeight(.bold)
                                    }
                                    .padding(.vertical, 5)
                                }
                            }
                        } else {
                            Text(ChallengeText.startsOn(month)).font(.swSmall)
                        }
                    }
                } else if let l = s.last, !s.won.contains(where: { $0.id == l.id }) {
                    Text(ChallengeText.lastWinner(l.winners.map(model.name).joined(separator: " und "), ChallengeText.monthName(l.month), l.prize))
                        .font(.swSmall).foregroundStyle(p.inkSoft.color)
                }
            }
        }
        .padding(.top, model.state?.current != nil || model.state?.won.isEmpty == false ? 12 : 0)
        .task { await model.load() }
    }

    private func head(_ t: String) -> some View { Text(t).font(Fonts.title(21, style: .title3)).accessibilityAddTraits(.isHeader) }
    private func prize(_ t: String) -> some View { Text(t).font(Fonts.title(24, style: .title2)) }

    private func card<C: View>(@ViewBuilder _ content: () -> C) -> some View {
        VStack(alignment: .leading, spacing: 6) { content() }
            .foregroundStyle(p.changeInk.color)
            .padding(.horizontal, 16).padding(.vertical, 14)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(p.change.color, in: RoundedRectangle(cornerRadius: 14))
            .accessibilityElement(children: .contain)
    }
}

private struct WonCard: View {
    let w: ChallengeWon
    let onRedeemed: () -> Void
    @State private var copied = false
    @Environment(\.palette) private var p
    @Environment(\.openURL) private var openURL

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(ChallengeText.won).font(Fonts.title(21, style: .title3)).accessibilityAddTraits(.isHeader)
            Text(ChallengeText.wonLead(ChallengeText.monthName(w.month))).font(.swBody).fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
            Text(w.prize).font(Fonts.title(24, style: .title2))
            if let code = w.code {
                HStack(spacing: 10) {
                    Text(code).font(.system(size: 20, weight: .bold, design: .monospaced)).foregroundStyle(p.ink.color)
                        .textSelection(.enabled)
                        .fixedSize(horizontal: false, vertical: true)
                        .padding(.horizontal, 12).frame(minHeight: 48)
                        .background(p.surface.color, in: RoundedRectangle(cornerRadius: 12))
                        .accessibilityLabel("\(ChallengeText.code) \(code)")
                    pill(copied ? ChallengeText.copied : ChallengeText.copy) { UIPasteboard.general.string = code; copied = true; Haptic.tap() }
                }
            }
            HStack(spacing: 10) {
                if let link = w.link, let url = URL(string: link) {
                    Button { openURL(url) } label: {
                        Text(ChallengeText.redeem).font(.swLabel).foregroundStyle(p.primaryInk.color)
                            .padding(.horizontal, 18).frame(minHeight: 48)
                            .background(p.primary.color, in: RoundedRectangle(cornerRadius: 12))
                    }
                    .buttonStyle(.plain)
                }
                pill(ChallengeText.redeemed, action: onRedeemed)
            }
            .padding(.top, 4)
        }
        .foregroundStyle(p.changeInk.color)
        .padding(.horizontal, 16).padding(.vertical, 14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(p.change.color, in: RoundedRectangle(cornerRadius: 14))
        .accessibilityElement(children: .contain)
    }

    private func pill(_ t: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(t).font(.swLabel).foregroundStyle(p.ink.color)
                .padding(.horizontal, 16).frame(minHeight: 48)
                .background(p.surface.color, in: RoundedRectangle(cornerRadius: 12))
        }
        .buttonStyle(.plain)
    }
}

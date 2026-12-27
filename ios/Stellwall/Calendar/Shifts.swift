import SwiftUI
import PhotosUI
import VisionKit
import UIKit

struct ShiftType: Codable, Equatable, Identifiable {
    let code: String
    let label: String
    let short: String
    var start: String? = nil
    var end: String? = nil
    var id: String { code }
}

/** One day of the plan; a shift at other times ("dienst") keeps its own times. */
struct ShiftDay: Codable, Equatable, Identifiable {
    let date: String
    var code: String
    var start: String? = nil
    var end: String? = nil
    var id: String { date }
}

struct ShiftsState: Codable, Equatable {
    let types: [ShiftType]
    let days: [ShiftDay]
    var reader: Bool = false
}

struct ShiftDays: Codable, Equatable { let days: [ShiftDay] }

/** A day to save; code nil takes the shift away, and is sent as null. */
struct ShiftChange: Encodable, Equatable {
    let date: String
    let code: String?
    var start: String? = nil
    var end: String? = nil

    enum CodingKeys: String, CodingKey { case date, code, start, end }
    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(date, forKey: .date)
        try c.encode(code, forKey: .code)
        try c.encodeIfPresent(start, forKey: .start)
        try c.encodeIfPresent(end, forKey: .end)
    }
}

protocol ShiftsAPI {
    func members() async throws -> [Member]
    /** [memberId]: whose plan; nil is one's own. */
    func shifts(month: String, memberId: String?) async throws -> ShiftsState
    func saveShifts(_ days: [ShiftChange], memberId: String?) async throws -> ShiftDays
    /** [jpeg] is the two marked bands, the days above the row. */
    func readShifts(month: String, jpeg: Data) async throws -> ShiftDays
}

extension APIClient: ShiftsAPI {
    func shifts(month: String, memberId: String?) async throws -> ShiftsState { try await json(ShiftsState.self, "GET", "api/shifts", query: [("month", month), ("memberId", memberId)]) }
    func saveShifts(_ days: [ShiftChange], memberId: String?) async throws -> ShiftDays {
        struct Body: Encodable { let memberId: String?; let days: [ShiftChange] }
        return try await json(ShiftDays.self, "PUT", "api/shifts", body: Body(memberId: memberId, days: days))
    }
    func readShifts(month: String, jpeg: Data) async throws -> ShiftDays {
        struct Photo: Encodable { let data: String; let type: String }
        struct Body: Encodable { let month: String; let image: Photo }
        return try await json(ShiftDays.self, "POST", "api/shifts/read", body: Body(month: month, image: Photo(data: jpeg.base64EncodedString(), type: "image/jpeg")))
    }
}

enum ShiftText {
    static let page = "Dienstplan"
    static let lead = "Dienst wählen, dann freie Tage antippen. Ein Tag mit Dienst fragt vorher, ob er geändert oder entfernt werden soll. Alle sehen die Dienste im Kalender."
    static let forWhom = "Für wen?"
    static let remove = "Dienst entfernen"
    static let clearMonth = "Monat leeren"
    static let clearHint = "Das lässt sich nicht rückgängig machen. Die Dienste verschwinden auch aus dem Kalender."
    static let boxDays = "Tage"
    static let boxRow = "Deine Zeile"
    static let nowDays = "Tippe auf die Zeile mit 1, 2, 3 …"
    static let nowRow = "Jetzt auf deine Zeile tippen"
    static let needDays = "Als Nächstes: auf die Zeile mit den Tagen tippen."
    static let needRow = "Als Nächstes: auf deine Zeile tippen."
    static func changeTo(_ shift: String) -> String { "Ändern auf \(shift)" }
    static func clearAsk(_ who: String, _ month: String) -> String { "Alle Dienste von \(who) im \(month) löschen?" }
    static let clear = "Leeren"
    static let none = "kein Dienst"
    static let night = "Nacht"
    static let school = "Schule"
    static let holiday = "Urlaub"
    static let off = "frei"
    static let other = "Dienst"
    static let photo = "Dienstplan fotografieren"
    static let fromPhotos = "Foto aus der Mediathek"
    static let markDays = "Zeile mit den Tagen (1, 2, 3 …) antippen"
    static let markRow = "Deine Zeile antippen"
    static let markHint = "Auf die Zeile tippen, der Streifen rastet an den Linien der Tabelle ein. Mit + vergrößern. Nur die beiden Streifen werden gelesen, der Rest des Fotos bleibt auf dem iPhone."
    static let preview = "Das liest Stellwall, groß:"
    static let previewDays = "Stehen hier die Tage 1, 2, 3 …? Sonst mit ▲ ▼ verschieben oder neu tippen."
    static let previewRow = "Stehen hier dein Name und deine Dienste? Sonst mit ▲ ▼ verschieben oder neu tippen."
    static let rowUp = "▲ Eine Zeile höher"
    static let rowDown = "▼ Eine Zeile tiefer"
    static let bitUp = "Ein Stück höher"
    static let bitDown = "Ein Stück tiefer"
    static let zoomIn = "Foto vergrößern"
    static let zoomOut = "Foto verkleinern"
    static let next = "Passt, weiter"
    static let backToDays = "Zurück zu den Tagen"
    static let read = "Lesen"
    static let reading = "Wird gelesen …"
    static let found = "Erkannte Dienste"
    static let foundHint = "Bitte prüfen: Dienst ändern oder Haken entfernen, dann übernehmen."
    static let foundNone = "Auf dem Foto wurden keine Dienste erkannt. Die Streifen prüfen oder ein schärferes Foto nehmen."
    static let take = "Übernehmen"
    static let cancel = "Abbrechen"
    static let noReader = "Das Lesen von Fotos ist auf dem Server nicht eingerichtet."
    static let readFailed = "Das Foto konnte nicht gelesen werden. Bitte noch einmal versuchen."
    static let generic = "Das hat nicht geklappt. Bitte noch einmal versuchen."
    static func keep(_ day: String) -> String { "\(day) übernehmen" }
    static func shiftOf(_ day: String) -> String { "Dienst am \(day)" }

    private static func hm(_ t: String) -> String {
        let h = Int(t.prefix(2)) ?? 0
        return t.hasSuffix(":00") ? "\(h)" : "\(h):\(t.suffix(2))"
    }

    /** What a day cell shows: "6–13", "Nacht", "Schule", "frei", "Urlaub". */
    static func tag(_ d: ShiftDay, _ types: [ShiftType]) -> String {
        let t = types.first { $0.code == d.code }
        if d.code == "hq" { return school }
        // The times of a night are too long for a cell on a phone.
        if shiftKind(d.code) == .night { return night }
        if let s = t?.start ?? d.start, let e = t?.end ?? d.end { return "\(hm(s))–\(hm(e))" }
        return d.code == "u" ? holiday : off
    }

    static func option(_ d: ShiftDay, _ types: [ShiftType]) -> String { types.first { $0.code == d.code }?.short ?? "\(other) \(tag(d, types))" }
}

enum ShiftKind { case early, late, night, school, off, other }

func shiftKind(_ code: String) -> ShiftKind {
    if code.hasPrefix("F") { return .early }
    if code.hasPrefix("S") { return .late }
    if code.hasPrefix("N") { return .night }
    if code == "hq" { return .school }
    if code == "dienst" { return .other }
    return .off
}

func kindColor(_ k: ShiftKind) -> Color {
    switch k {
    case .early: PersonColors.of("person-sky").color
    case .late: PersonColors.of("person-peach").color
    case .night: Color(red: 0x9F / 255.0, green: 0xB0 / 255.0, blue: 0xE0 / 255.0)
    case .school: PersonColors.of("person-lilac").color
    case .off: PersonColors.of("person-mint").color
    case .other: Color(white: 0.9)
    }
}

/** A marked part of the photo, in shares of its width and height. */
struct Band: Equatable {
    var x, y, w, h: CGFloat
}

/** The two marked bands, one under the other, as a JPEG: the days on top, the row below. */
func stackBands(_ photo: UIImage, _ bands: [Band]) -> Data? {
    guard let cg = photo.normalized().cgImage else { return nil }
    let W = CGFloat(cg.width), H = CGFloat(cg.height)
    let parts = bands.map { CGRect(x: $0.x * W, y: $0.y * H, width: $0.w * W, height: $0.h * H).integral }
    guard let width = parts.map(\.width).max(), width > 0 else { return nil }
    let scale = min(1, 2400 / width)
    let size = CGSize(width: width * scale, height: parts.reduce(0) { $0 + $1.height } * scale)
    let format = UIGraphicsImageRendererFormat()
    format.scale = 1
    let image = UIGraphicsImageRenderer(size: size, format: format).image { ctx in
        UIColor.white.setFill()
        ctx.fill(CGRect(origin: .zero, size: size))
        var y: CGFloat = 0
        for r in parts {
            guard let piece = cg.cropping(to: r) else { continue }
            UIImage(cgImage: piece).draw(in: CGRect(x: 0, y: y, width: r.width * scale, height: r.height * scale))
            y += r.height * scale
        }
    }
    return image.jpegData(compressionQuality: 0.9)
}

extension UIImage {
    /** The picture drawn upright, so crop boxes match what the person sees. */
    func normalized() -> UIImage {
        if imageOrientation == .up { return self }
        return UIGraphicsImageRenderer(size: size, format: { let f = UIGraphicsImageRendererFormat(); f.scale = scale; return f }()).image { _ in draw(at: .zero) }
    }
}

/** The duty plan page: pick a shift, tap days; or read a photo and check what it gave. */
@MainActor
@Observable
final class ShiftsModel {
    private(set) var month: Day
    private(set) var types: [ShiftType] = []
    private(set) var days: [String: ShiftDay] = [:]
    private(set) var reader = false
    var brush = "F1"
    /** Whose plan is shown and filled in. */
    private(set) var who: String?
    private(set) var members: [Member] = []
    /** A day with a shift that was tapped: asks before it changes or goes. */
    var ask: ShiftDay?
    var askClear = false
    var error: String?
    private(set) var reading = false
    var found: [ShiftDay]?
    private let api: ShiftsAPI

    init(api: ShiftsAPI, meId: String? = nil, today: Day = Day.today()) {
        self.api = api
        who = meId
        let soon = today.plus(days: 5)
        month = Day(soon.year, soon.month, 1)
    }

    var key: String { String(format: "%04d-%02d", month.year, month.month) }

    func load() async {
        do {
            if members.isEmpty, let m = try? await api.members() { members = m }
            let s = try await api.shifts(month: key, memberId: who)
            types = s.types
            days = Dictionary(uniqueKeysWithValues: s.days.map { ($0.date, $0) })
            reader = s.reader
        } catch {
            self.error = ShiftText.generic
        }
    }

    func step(_ by: Int) async {
        let m = month.month - 1 + by
        month = Day(month.year + Int(floor(Double(m) / 12)), ((m % 12) + 12) % 12 + 1, 1)
        days = [:]
        await load()
    }

    func forWhom(_ id: String) async {
        who = id
        days = [:]
        await load()
    }

    var whoName: String { members.first { $0.id == who }?.displayName ?? "" }

    /** An empty day gets the chosen shift at once; a day with a shift asks first, so nothing goes by accident. */
    func tap(_ date: String) async {
        if let now = days[date] { ask = now } else { await put(date, brush) }
    }

    func change() async { guard let d = ask else { return }; ask = nil; await put(d.date, brush) }
    func remove() async { guard let d = ask else { return }; ask = nil; await put(d.date, nil) }
    func clearMonth() async {
        let dates = days.keys.sorted()
        askClear = false
        days = [:]
        if !dates.isEmpty { await save(dates.map { ShiftChange(date: $0, code: nil) }) }
    }

    private func put(_ date: String, _ code: String?) async {
        error = nil
        if let code { days[date] = ShiftDay(date: date, code: code) } else { days[date] = nil }
        await save([ShiftChange(date: date, code: code)])
    }

    private func save(_ changes: [ShiftChange]) async {
        do { _ = try await api.saveShifts(changes, memberId: who) } catch { self.error = ShiftText.generic }
        await load()
    }

    func read(_ jpeg: Data) async {
        reading = true
        error = nil
        defer { reading = false }
        do {
            found = try await api.readShifts(month: key, jpeg: jpeg).days
        } catch let e as APIError where e.status == 503 {
            error = ShiftText.noReader
        } catch {
            self.error = ShiftText.readFailed
        }
    }

    func takeFound(_ keep: [ShiftDay]) async {
        found = nil
        if !keep.isEmpty { await save(keep.map { ShiftChange(date: $0.date, code: $0.code, start: $0.start, end: $0.end) }) }
    }
}

struct ShiftsView: View {
    let model: ShiftsModel
    let onBack: () -> Void
    @State private var photo: UIImage?
    @State private var scanning = false
    @State private var pick: PhotosPickerItem?
    @Environment(\.palette) private var p

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                BackLink(parent: CalText.page, action: onBack)
                PageHead(title: ShiftText.page, sub: CalText.page)
                HStack {
                    Text(monthTitle).font(Fonts.title(21, style: .title3)).foregroundStyle(p.ink.color).accessibilityAddTraits(.isHeader)
                    Spacer()
                    Button { Task { await model.step(-1) } } label: { Image(systemName: "chevron.left").frame(width: 44, height: 44) }.accessibilityLabel(CalText.prev)
                    Button { Task { await model.step(1) } } label: { Image(systemName: "chevron.right").frame(width: 44, height: 44) }.accessibilityLabel(CalText.next)
                }
                .foregroundStyle(p.ink.color)
                if model.members.count > 1 {
                    Text(ShiftText.forWhom).font(.swSmall).foregroundStyle(p.inkSoft.color)
                    WrapLayout(spacing: 8) {
                        ForEach(model.members) { m in brush(m.displayName, on: model.who == m.id, color: PersonColors.of(m.color).color) { Task { await model.forWhom(m.id) } } }
                    }
                }
                Text(ShiftText.lead).font(.swSmall).foregroundStyle(p.inkSoft.color)
                WrapLayout(spacing: 8) {
                    ForEach(model.types) { t in brush(t.short, on: model.brush == t.code, color: kindColor(shiftKind(t.code))) { model.brush = t.code } }
                }
                if let e = model.error { Notice(e) }
                grid
                if let found = model.found {
                    FoundList(days: found, types: model.types, onCancel: { model.found = nil; photo = nil }) { keep in
                        photo = nil
                        Task { await model.takeFound(keep) }
                    }
                } else if let photo {
                    CropView(photo: photo, reading: model.reading, onCancel: { self.photo = nil }) { bands in
                        guard let jpeg = stackBands(photo, bands) else { return }
                        Task {
                            await model.read(jpeg)
                            if model.found == nil { self.photo = nil }
                        }
                    }
                } else {
                    VStack(spacing: 8) {
                        if model.reader, VNDocumentCameraViewController.isSupported { GhostButton(ShiftText.photo) { scanning = true } }
                        if model.reader {
                        PhotosPicker(selection: $pick, matching: .images) {
                            Text(ShiftText.fromPhotos).font(.swLabel).foregroundStyle(p.ink.color)
                                .padding(.horizontal, 16).frame(maxWidth: .infinity, minHeight: 48)
                                .overlay(RoundedRectangle(cornerRadius: 12).stroke(p.rule.color, lineWidth: 1.5))
                        }
                        }
                        if !model.days.isEmpty { GhostButton(ShiftText.clearMonth) { model.askClear = true } }
                    }
                    .padding(.top, 4)
                }
            }
            .padding(16)
        }
        .background(p.ground.color.ignoresSafeArea())
        .task { await model.load() }
        .confirmationDialog(askTitle, isPresented: Binding(get: { model.ask != nil }, set: { if !$0 { model.ask = nil } }), titleVisibility: .visible) {
            if let d = model.ask, d.code != model.brush {
                Button(ShiftText.changeTo(model.types.first { $0.code == model.brush }?.short ?? "")) { Task { await model.change() } }
            }
            Button(ShiftText.remove, role: .destructive) { Task { await model.remove() } }
            Button(ShiftText.cancel, role: .cancel) { model.ask = nil }
        }
        .confirmationDialog(ShiftText.clearAsk(model.whoName, monthTitle), isPresented: Binding(get: { model.askClear }, set: { model.askClear = $0 }), titleVisibility: .visible) {
            Button(ShiftText.clearMonth, role: .destructive) { Task { await model.clearMonth() } }
            Button(ShiftText.cancel, role: .cancel) { model.askClear = false }
        } message: { Text(ShiftText.clearHint) }
        .fullScreenCover(isPresented: $scanning) {
            PageScanner { image in scanning = false; if let image { photo = image } }.ignoresSafeArea()
        }
        .onChange(of: pick) { _, item in
            guard let item else { return }
            Task {
                if let data = try? await item.loadTransferable(type: Data.self), let img = UIImage(data: data) { photo = img }
                pick = nil
            }
        }
    }

    private var askTitle: String {
        guard let d = model.ask else { return "" }
        return "\(d.date.suffix(2).replacingOccurrences(of: "^0", with: "", options: .regularExpression)). \(monthTitle): \(ShiftText.tag(d, model.types))"
    }

    private var monthTitle: String {
        let names = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"]
        return "\(names[model.month.month - 1]) \(model.month.year)"
    }

    private func brush(_ t: String, on: Bool, color: Color, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(t).font(.swLabel).foregroundStyle(on ? p.primaryInk.color : PersonColors.ink.color)
                .padding(.horizontal, 14).frame(minHeight: 44)
                .background(on ? p.primary.color : color, in: Capsule())
                .overlay(Capsule().stroke(on ? p.primary.color : p.rule.color))
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    private var grid: some View {
        let first = model.month
        let lead = first.weekday - 1
        let count = first.days(to: first.plus(months: 1))
        let cols = Array(repeating: GridItem(.flexible(), spacing: 2), count: 7)
        return LazyVGrid(columns: cols, spacing: 2) {
            ForEach(["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"], id: \.self) { Text($0).font(.swSmall).foregroundStyle(p.inkSoft.color) }
            ForEach(0..<lead, id: \.self) { _ in Color.clear.frame(height: 56) }
            ForEach(1...count, id: \.self) { n in
                let date = String(format: "%@-%02d", model.key, n)
                let d = model.days[date]
                let tag = d.map { ShiftText.tag($0, model.types) }
                Button { Task { await model.tap(date) } } label: {
                    VStack(spacing: 3) {
                        Text("\(n)").font(Fonts.title(17, style: .headline)).foregroundStyle((d != nil ? PersonColors.ink : p.ink).color)
                        Text(tag ?? " ").font(.system(size: 10, weight: .bold)).foregroundStyle(PersonColors.ink.color).lineLimit(1).minimumScaleFactor(0.8)
                    }
                    .frame(maxWidth: .infinity, minHeight: 56)
                    .background(d.map { kindColor(shiftKind($0.code)) } ?? .clear, in: RoundedRectangle(cornerRadius: 8))
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("\(n). \(tag ?? ShiftText.none)")
            }
        }
        .padding(6)
        .background(p.surface.color, in: RoundedRectangle(cornerRadius: 14))
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(p.rule.color))
    }
}

/**
 * Two bands across the photo: the row with the days, then one's own row. A tap snaps a band to the table row under it,
 * a large copy shows what will be read. Only these bands are sent.
 */
struct CropView: View {
    let photo: UIImage
    let reading: Bool
    let onCancel: () -> Void
    let onRead: ([Band]) -> Void
    private let upright: CGImage?
    private let lines: [Double]
    @State private var bands: [RowBand?]
    @State private var step: Int
    @State private var zoom: CGFloat = 2
    @State private var width: CGFloat = 0
    @Environment(\.palette) private var p

    init(photo: UIImage, reading: Bool, onCancel: @escaping () -> Void, onRead: @escaping ([Band]) -> Void, bands: [RowBand?] = [nil, nil], step: Int = 0) {
        self.photo = photo
        self.reading = reading
        self.onCancel = onCancel
        self.onRead = onRead
        let cg = photo.normalized().cgImage
        upright = cg
        lines = cg.map { TableRows.lines(TableRows.darkness($0)) } ?? []
        _bands = State(initialValue: bands)
        _step = State(initialValue: step)
    }

    private var cur: RowBand? { bands[step] }
    private func tint(_ i: Int) -> Color { (i == 0 ? p.primary : p.change).color }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            ForEach(0..<2, id: \.self) { i in
                HStack(spacing: 10) {
                    Text(i < step ? "✓" : "\(i + 1)").font(.swLabel)
                        .foregroundStyle((i == step ? p.primaryInk : PersonColors.ink).color)
                        .frame(width: 28, height: 28)
                        .background((i == step ? p.primary.color : i < step ? PersonColors.of("person-mint").color : p.field.color), in: Circle())
                    Text(i == 0 ? ShiftText.markDays : ShiftText.markRow).font(.swLabel).foregroundStyle((i == step ? p.ink : p.inkSoft).color)
                }
            }
            Text(ShiftText.markHint).font(.swSmall).foregroundStyle(p.inkSoft.color)
            HStack(spacing: 10) {
                Spacer()
                GhostButton("−") { zoom = max(1, zoom - 1) }.frame(width: 56).accessibilityLabel(ShiftText.zoomOut)
                Text("\(Int(zoom))×").font(.swLabel)
                GhostButton("+") { zoom = min(4, zoom + 1) }.frame(width: 56).accessibilityLabel(ShiftText.zoomIn)
            }
            photoView
            if let cur {
                VStack(alignment: .leading, spacing: 8) {
                    Text(ShiftText.preview).font(.swLabel)
                    strip(cur)
                    Text(step == 0 ? ShiftText.previewDays : ShiftText.previewRow).font(.swSmall).foregroundStyle(p.inkSoft.color)
                    HStack(spacing: 8) {
                        GhostButton(ShiftText.rowUp) { bands[step] = TableRows.step(lines, cur, -1) }
                        GhostButton(ShiftText.rowDown) { bands[step] = TableRows.step(lines, cur, 1) }
                    }
                    HStack(spacing: 8) {
                        GhostButton("↑") { bands[step] = TableRows.nudge(cur, -1) }.frame(width: 56).accessibilityLabel(ShiftText.bitUp)
                        GhostButton("↓") { bands[step] = TableRows.nudge(cur, 1) }.frame(width: 56).accessibilityLabel(ShiftText.bitDown)
                        Spacer()
                    }
                }
                .padding(12)
                .background(p.surface.color, in: RoundedRectangle(cornerRadius: 14))
                .overlay(RoundedRectangle(cornerRadius: 14).stroke(tint(step), lineWidth: 2))
            } else {
                Text(step == 0 ? ShiftText.nowDays : ShiftText.nowRow).font(.swLabel)
                    .foregroundStyle((step == 0 ? p.primaryInk : p.changeInk).color)
                    .frame(maxWidth: .infinity).padding(.vertical, 10).padding(.horizontal, 12)
                    .background(tint(step), in: RoundedRectangle(cornerRadius: 10))
            }
            // One under the other at full width, so no label is squeezed.
            VStack(spacing: 8) {
                if step == 0 {
                    PrimaryButton(ShiftText.next, enabled: cur != nil) { step = 1 }
                } else {
                    PrimaryButton(reading ? ShiftText.reading : ShiftText.read, enabled: cur != nil && bands[0] != nil && !reading) {
                        let marked = bands.compactMap { $0 }
                        guard marked.count == 2 else { return }
                        onRead(marked.map { Band(x: 0, y: CGFloat($0.top), w: 1, h: CGFloat($0.bottom - $0.top)) })
                    }
                }
                if step == 1 { GhostButton(ShiftText.backToDays) { step = 0 } }
                GhostButton(ShiftText.cancel, action: onCancel)
            }
            if cur == nil { Text(step == 0 ? ShiftText.needDays : ShiftText.needRow).font(.swSmall).foregroundStyle(p.inkSoft.color) }
        }
        .padding(.top, 8)
    }

    /** The photo, enlarged by `zoom`, scrolling both ways inside a frame; a tap sets the band of the current step. */
    private var photoView: some View {
        let aspect = photo.size.width > 0 ? photo.size.height / photo.size.width : 1
        let w = max(1, width) * zoom
        let h = w * aspect
        return ScrollView([.horizontal, .vertical]) {
            Image(uiImage: photo).resizable()
                .frame(width: w, height: h)
                .overlay(alignment: .topLeading) {
                    ZStack(alignment: .topLeading) {
                        ForEach(0..<2, id: \.self) { i in
                            if let b = bands[i] {
                                let top = CGFloat(b.top) * h, bh = CGFloat(b.bottom - b.top) * h
                                Rectangle().fill(tint(i).opacity(0.2))
                                    .overlay(alignment: .top) { Rectangle().fill(tint(i)).frame(height: 3) }
                                    .overlay(alignment: .bottom) { Rectangle().fill(tint(i)).frame(height: 3) }
                                    .frame(width: w, height: bh)
                                    .offset(y: top)
                                Text(i == 0 ? ShiftText.boxDays : ShiftText.boxRow).font(.system(size: 11, weight: .heavy))
                                    .foregroundStyle((i == 0 ? p.primaryInk : p.changeInk).color)
                                    .padding(.horizontal, 6).padding(.vertical, 1)
                                    .background(tint(i))
                                    .offset(y: max(0, top - 16))
                            }
                        }
                    }
                    .frame(width: w, height: h, alignment: .topLeading)
                    .allowsHitTesting(false)
                }
                .contentShape(Rectangle())
                .onTapGesture(coordinateSpace: .local) { at in
                    guard h > 0 else { return }
                    bands[step] = TableRows.rowAt(lines, min(1, max(0, Double(at.y / h))))
                }
                .accessibilityIdentifier("shift-photo")
        }
        .frame(height: min(480, h))
        .frame(maxWidth: .infinity)
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
        .clipShape(RoundedRectangle(cornerRadius: 8))
        .overlay(RoundedRectangle(cornerRadius: 8).stroke(p.rule.color))
    }

    /** The band drawn large: a fixed height, as wide as it needs, scrolls sideways. */
    private func strip(_ b: RowBand) -> some View {
        let stripH: CGFloat = 52
        let piece: UIImage? = upright.flatMap { cg in
            let y = Int((b.top * Double(cg.height)).rounded())
            let hh = max(1, Int(((b.bottom - b.top) * Double(cg.height)).rounded()))
            return cg.cropping(to: CGRect(x: 0, y: y, width: cg.width, height: min(hh, cg.height - y))).map { UIImage(cgImage: $0) }
        }
        return ScrollView(.horizontal) {
            if let piece, piece.size.height > 0 {
                Image(uiImage: piece).resizable().frame(width: stripH * piece.size.width / piece.size.height, height: stripH)
            }
        }
        .frame(height: stripH)
        .background(Color.white, in: RoundedRectangle(cornerRadius: 6))
        .clipShape(RoundedRectangle(cornerRadius: 6))
    }
}

/** What the photo gave, to check: each day can be changed or left out before it is saved. */
struct FoundList: View {
    let onCancel: () -> Void
    let onTake: ([ShiftDay]) -> Void
    let types: [ShiftType]
    @State private var rows: [(day: ShiftDay, keep: Bool)]
    @Environment(\.palette) private var p

    init(days: [ShiftDay], types: [ShiftType], onCancel: @escaping () -> Void, onTake: @escaping ([ShiftDay]) -> Void) {
        _rows = State(initialValue: days.map { ($0, true) })
        self.types = types
        self.onCancel = onCancel
        self.onTake = onTake
    }

    private func label(_ d: String) -> String {
        let parts = d.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3 else { return d }
        let day = Day(parts[0], parts[1], parts[2])
        return "\(["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"][day.weekday - 1]) \(parts[2]).\(parts[1])."
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(ShiftText.found).font(.swLabel).foregroundStyle(p.ink.color).accessibilityAddTraits(.isHeader)
            Text(rows.isEmpty ? ShiftText.foundNone : ShiftText.foundHint).font(.swSmall).foregroundStyle(p.inkSoft.color)
            ForEach(rows.indices, id: \.self) { i in
                if i > 0 { RowDivider() }
                HStack {
                    Button { rows[i].keep.toggle() } label: {
                        Image(systemName: rows[i].keep ? "checkmark.square.fill" : "square").font(.system(size: 24)).foregroundStyle(p.primary.color).frame(width: 44, height: 44)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(ShiftText.keep(label(rows[i].day.date)))
                    Text(label(rows[i].day.date)).font(.swBody).foregroundStyle(p.ink.color)
                    Spacer()
                    Menu {
                        ForEach(types) { t in Button(t.short) { rows[i].day = ShiftDay(date: rows[i].day.date, code: t.code) } }
                    } label: {
                        Text(ShiftText.option(rows[i].day, types)).font(.swLabel).foregroundStyle(p.ink.color)
                            .padding(.horizontal, 12).frame(minHeight: 40)
                            .overlay(RoundedRectangle(cornerRadius: 10).stroke(p.rule.color, lineWidth: 1.5))
                    }
                    .accessibilityLabel(ShiftText.shiftOf(label(rows[i].day.date)))
                }
            }
            WrapLayout(spacing: 8) {
                GhostButton(ShiftText.cancel, action: onCancel)
                PrimaryButton(ShiftText.take, enabled: rows.contains { $0.keep }) { onTake(rows.filter(\.keep).map(\.day)) }
            }
        }
        .padding(.top, 8)
    }
}

/** Apple's document scanner for one page, straightened; nil when cancelled. */
struct PageScanner: UIViewControllerRepresentable {
    let done: (UIImage?) -> Void
    func makeCoordinator() -> Coordinator { Coordinator(done: done) }
    func makeUIViewController(context: Context) -> VNDocumentCameraViewController {
        let vc = VNDocumentCameraViewController()
        vc.delegate = context.coordinator
        return vc
    }
    func updateUIViewController(_ vc: VNDocumentCameraViewController, context: Context) {}

    final class Coordinator: NSObject, VNDocumentCameraViewControllerDelegate {
        let done: (UIImage?) -> Void
        init(done: @escaping (UIImage?) -> Void) { self.done = done }
        func documentCameraViewController(_ controller: VNDocumentCameraViewController, didFinishWith scan: VNDocumentCameraScan) { done(scan.pageCount > 0 ? scan.imageOfPage(at: 0) : nil) }
        func documentCameraViewControllerDidCancel(_ controller: VNDocumentCameraViewController) { done(nil) }
        func documentCameraViewController(_ controller: VNDocumentCameraViewController, didFailWithError error: Error) { done(nil) }
    }
}

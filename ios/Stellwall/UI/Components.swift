import SwiftUI

/** Page title with an optional line above it, as the web app's header. */
struct PageHead: View {
    let title: String
    var sub: String? = nil
    @Environment(\.palette) private var p

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            if let sub { Text(sub).font(.swBody).foregroundStyle(p.inkSoft.color) }
            Text(title).font(.swTitle).foregroundStyle(p.ink.color).accessibilityAddTraits(.isHeader)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.bottom, 14)
    }
}

struct SectionHead: View {
    let title: String
    var aside: String? = nil
    @Environment(\.palette) private var p

    var body: some View {
        HStack(alignment: .lastTextBaseline) {
            Text(title).font(.swHead).foregroundStyle(p.ink.color).accessibilityAddTraits(.isHeader)
            Spacer()
            if let aside { Text(aside).font(.swSmall).foregroundStyle(p.inkSoft.color) }
        }
        .padding(.top, 22).padding(.bottom, 10)
    }
}

/** A card with rows separated by thin lines. */
struct BoxCard<Content: View>: View {
    @ViewBuilder let content: Content
    @Environment(\.palette) private var p

    var body: some View {
        VStack(alignment: .leading, spacing: 0) { content }
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(p.surface.color, in: RoundedRectangle(cornerRadius: 16))
            .overlay(RoundedRectangle(cornerRadius: 16).stroke(p.rule.color, lineWidth: 1))
    }
}

struct RowDivider: View {
    @Environment(\.palette) private var p
    var body: some View { Rectangle().fill(p.rule.color).frame(height: 1) }
}

struct PrimaryButton: View {
    let text: String
    var enabled = true
    let action: () -> Void
    @Environment(\.palette) private var p

    init(_ text: String, enabled: Bool = true, action: @escaping () -> Void) {
        self.text = text
        self.enabled = enabled
        self.action = action
    }

    var body: some View {
        Button(action: action) {
            Text(text).font(Fonts.body(17, weight: 700, style: .headline))
                .frame(maxWidth: .infinity, minHeight: 52)
                .foregroundStyle(p.primaryInk.color)
                .background(p.primary.color.opacity(enabled ? 1 : 0.45), in: RoundedRectangle(cornerRadius: 14))
        }
        .buttonStyle(.plain)
        .disabled(!enabled)
    }
}

struct GhostButton: View {
    let text: String
    var danger = false
    let action: () -> Void
    @Environment(\.palette) private var p

    init(_ text: String, danger: Bool = false, action: @escaping () -> Void) {
        self.text = text
        self.danger = danger
        self.action = action
    }

    var body: some View {
        Button(action: action) {
            Text(text).font(.swLabel)
                .frame(maxWidth: .infinity, minHeight: 52)
                .foregroundStyle(p.ink.color)
                .background((danger ? p.changeSoft : p.surface).color, in: RoundedRectangle(cornerRadius: 14))
                .overlay(RoundedRectangle(cornerRadius: 14).stroke((danger ? p.changeInk : p.rule).color, lineWidth: 1.5))
        }
        .buttonStyle(.plain)
    }
}

/** "‹ Kalender": back to the page this one belongs to. */
struct BackLink: View {
    let parent: String
    let action: () -> Void
    @Environment(\.palette) private var p

    var body: some View {
        Button(action: action) { Text("‹ \(parent)").font(.swLabel).foregroundStyle(p.ink.color).frame(minHeight: 44) }
            .buttonStyle(.plain)
            .accessibilityLabel("Zurück zu \(parent)")
    }
}

/** An error note: normal ink on the soft change tone, read out when it appears. */
struct Notice: View {
    let text: String
    @Environment(\.palette) private var p

    init(_ text: String) { self.text = text }

    var body: some View {
        Text(text).font(.swBody).foregroundStyle(p.ink.color)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(14)
            .background(p.changeSoft.color, in: RoundedRectangle(cornerRadius: 12))
            .accessibilityAddTraits(.updatesFrequently)
    }
}

/** A text field in the app's look: label above, surface ground, primary border when focused. */
struct Field: View {
    let label: String
    @Binding var text: String
    var secure = false
    var keyboard: UIKeyboardType = .default
    var capitalization: TextInputAutocapitalization = .sentences
    /** Off for names, addresses and passwords. */
    var autocorrect = true
    var hint: String? = nil
    var submit: SubmitLabel = .done
    var onSubmit: () -> Void = {}
    @FocusState private var focused: Bool
    @Environment(\.palette) private var p

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(.swSmall).foregroundStyle((focused ? p.primary : p.inkSoft).color)
            Group {
                if secure { SecureField("", text: $text) } else { TextField("", text: $text) }
            }
            .font(.swBody)
            .foregroundStyle(p.ink.color)
            .keyboardType(keyboard)
            .textInputAutocapitalization(capitalization)
            .autocorrectionDisabled(secure || keyboard == .URL || !autocorrect)
            .submitLabel(submit)
            .onSubmit(onSubmit)
            .focused($focused)
            .padding(.horizontal, 14)
            .frame(minHeight: 52)
            .background(p.surface.color, in: RoundedRectangle(cornerRadius: 12))
            .overlay(RoundedRectangle(cornerRadius: 12).stroke((focused ? p.primary : p.rule).color, lineWidth: focused ? 2 : 1))
            .accessibilityLabel(label)
            if let hint { Text(hint).font(.swSmall).foregroundStyle(p.inkSoft.color) }
        }
    }
}

/** A sheet with a title; content scrolls and stays above the keyboard. */
struct SheetBody<Content: View, Footer: View>: View {
    let title: String
    @ViewBuilder let content: Content
    /** Save and cancel: they stay at the bottom while a long list scrolls behind them. */
    @ViewBuilder let footer: Footer
    @Environment(\.palette) private var p
    @Environment(\.dismiss) private var dismiss

    init(title: String, @ViewBuilder content: () -> Content, @ViewBuilder footer: () -> Footer) {
        self.title = title
        self.content = content()
        self.footer = footer()
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                Text(title).font(.swHead).foregroundStyle(p.ink.color).accessibilityAddTraits(.isHeader)
                content
            }
            .padding(20)
            .background(SheetPullWatcher { dismiss() })
        }
        .scrollDismissesKeyboard(.interactively)
        .safeAreaInset(edge: .bottom, spacing: 0) {
            if Footer.self != EmptyView.self {
                VStack(spacing: 10) { footer }
                    .padding(.horizontal, 20).padding(.top, 12).padding(.bottom, 8)
                    .background(p.ground.color.ignoresSafeArea(edges: .bottom))
                    .overlay(alignment: .top) { Rectangle().fill(p.rule.color).frame(height: 1) }
            }
        }
        .background(p.ground.color.ignoresSafeArea())
        .presentationDragIndicator(.visible)
    }
}

extension SheetBody where Footer == EmptyView {
    init(title: String, @ViewBuilder content: () -> Content) {
        self.init(title: title, content: content, footer: { EmptyView() })
    }
}


/**
 * Swipe from the left edge to go back, as on any iPhone page with a back button: the page follows the
 * finger and goes when let go past a third of the width or with a quick flick, else it springs back.
 */
struct BackSwipe: ViewModifier {
    let action: () -> Void
    @State private var offset: CGFloat = 0

    func body(content: Content) -> some View {
        GeometryReader { geo in
            content
                .offset(x: offset)
                .overlay(alignment: .leading) {
                    Color.clear
                        .frame(width: 24)
                        .contentShape(Rectangle())
                        .gesture(
                            DragGesture(minimumDistance: 10, coordinateSpace: .global)
                                .onChanged { v in offset = max(0, v.translation.width) }
                                .onEnded { v in
                                    let far = v.translation.width > geo.size.width / 3 || v.predictedEndTranslation.width > geo.size.width / 2
                                    if far {
                                        withAnimation(.easeOut(duration: 0.18)) { offset = geo.size.width }
                                        DispatchQueue.main.asyncAfter(deadline: .now() + 0.18) {
                                            Haptic.tap()
                                            action()
                                            offset = 0
                                        }
                                    } else {
                                        withAnimation(.spring(duration: 0.25)) { offset = 0 }
                                    }
                                }
                        )
                        .accessibilityHidden(true)
                }
        }
    }
}

extension View {
    /** Swipe from the left edge goes back, like the page's back link. */
    func backSwipe(_ action: @escaping () -> Void) -> some View { modifier(BackSwipe(action: action)) }
}

/** The small taps iPhones give when something is done. */
@MainActor
enum Haptic {
    /** A tick, a page left, an item added. */
    static func tap() { UIImpactFeedbackGenerator(style: .light).impactOccurred() }
    /** Something was removed. */
    static func removed() { UINotificationFeedbackGenerator().notificationOccurred(.warning) }
    /** Something worked that took a moment (saved, sent). */
    static func done() { UINotificationFeedbackGenerator().notificationOccurred(.success) }
}


/** What a swipe on a row does: its label, symbol, colour, and the action. */
struct SwipeAction {
    let label: String
    let symbol: String
    let danger: Bool
    let action: () -> Void
}

/** Where a swiped row goes when the finger lets go. */
enum SwipeEnd: Equatable { case run, open, close }

/** The numbers behind a row swipe, as iPhone notifications behave. */
enum SwipeMath {
    /** How far a short swipe opens a row: the width of its button. */
    static let reach: CGFloat = 88
    /** Share of the row a long swipe must cross to run the action at once. */
    static let full: CGFloat = 0.7
    /** How much of the finger's way the row follows past the button. */
    static let brake: CGFloat = 0.4
    /** Share of the button a short swipe must show to stay open. */
    static let openShare: CGFloat = 0.6

    /** Whether the finger moves clearly sideways, so the row may take over from scrolling. */
    static func sideways(speed: CGPoint, way: CGPoint) -> Bool {
        let d = speed == .zero ? way : speed
        return abs(d.x) > abs(d.y) * 1.6
    }

    static func armed(_ raw: CGFloat, width: CGFloat) -> Bool { width > 0 && abs(raw) >= width * full }

    /** Where the row sits for a finger moved [raw] sideways: braked past the button, free where it counts. */
    static func shown(_ raw: CGFloat, width: CGFloat) -> CGFloat {
        if armed(raw, width: width) || abs(raw) <= reach { return raw }
        return (raw > 0 ? 1 : -1) * (reach + (abs(raw) - reach) * brake)
    }

    static func end(_ raw: CGFloat, width: CGFloat) -> SwipeEnd {
        if armed(raw, width: width) { return .run }
        return abs(shown(raw, width: width)) >= reach * openShare ? .open : .close
    }
}

/**
 * Swipe a row as iPhone notifications do: to the right for the leading action (tick off), to the left
 * for the trailing one (delete). A short swipe opens the row and shows the action as a button; only a
 * long swipe across most of the row runs it at once, with a tick where it counts. A quick flick does
 * nothing. It only takes over when the finger moves clearly sideways, so scrolling stays, and then it
 * cancels taps on the row: the tick box moves along under the finger and must not tick off.
 */
struct SwipeRow: ViewModifier {
    let leading: SwipeAction?
    let trailing: SwipeAction?
    @State private var offset: CGFloat = 0
    @State private var start: CGFloat = 0
    @State private var raw: CGFloat = 0
    @State private var width: CGFloat = 0
    @State private var armed = false
    @State private var opened = false
    @Environment(\.palette) private var p

    func body(content: Content) -> some View {
        content
            .background(p.surface.color)
            .overlay {
                // An open row closes on a tap instead of opening the item.
                if opened { Color.clear.contentShape(Rectangle()).onTapGesture { close() } }
            }
            .offset(x: offset)
            .background {
                HStack(spacing: 0) {
                    if offset > 0, let leading { badge(leading, alignment: .leading) }
                    Spacer(minLength: 0)
                    if offset < 0, let trailing { badge(trailing, alignment: .trailing) }
                }
            }
            .clipped()
            .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
            .gesture(SidewaysPan(
                began: { start = offset; opened = false },
                changed: { dx in
                    var r = start + dx
                    if leading == nil { r = min(r, 0) }
                    if trailing == nil { r = max(r, 0) }
                    raw = r
                    let now = SwipeMath.armed(r, width: width)
                    if now != armed {
                        armed = now
                        if now { Haptic.tap() }
                    }
                    offset = SwipeMath.shown(r, width: width)
                },
                ended: {
                    defer { armed = false }
                    let picked = raw > 0 ? leading : trailing
                    switch SwipeMath.end(raw, width: width) {
                    case .run: if let picked { run(picked) } else { close() }
                    case .open:
                        opened = true
                        withAnimation(.spring(duration: 0.25)) { offset = (raw > 0 ? 1 : -1) * SwipeMath.reach }
                    case .close: close()
                    }
                }
            ))
            .accessibilityActions {
                if let leading { Button(leading.label, action: leading.action) }
                if let trailing { Button(trailing.label, action: trailing.action) }
            }
    }

    private func close() {
        opened = false
        withAnimation(.spring(duration: 0.25)) { offset = 0 }
    }

    private func run(_ a: SwipeAction) {
        close()
        if a.danger { Haptic.removed() } else { Haptic.tap() }
        a.action()
    }

    private func badge(_ a: SwipeAction, alignment: Alignment) -> some View {
        ZStack(alignment: alignment) {
            (a.danger ? p.changeSoft : p.field).color
            Button { run(a) } label: {
                Image(systemName: a.symbol).font(.system(size: 20, weight: .semibold))
                    .foregroundStyle((a.danger ? p.changeInk : p.primary).color)
                    .scaleEffect(armed ? 1.25 : 1)
                    .frame(width: max(abs(offset), 1))
                    .frame(maxHeight: .infinity)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .disabled(!opened)
            .accessibilityLabel(a.label)
        }
        .animation(.spring(duration: 0.2), value: armed)
    }
}

/**
 * A sideways pan from UIKit, as iPhone lists use for their rows: it starts only when the finger moves
 * clearly sideways, so the page still scrolls, and once it runs UIKit cancels the touch for the views
 * below, so the tick box under the finger is not tapped. [changed] gets the way since the start.
 */
struct SidewaysPan: UIGestureRecognizerRepresentable {
    let began: () -> Void
    let changed: (CGFloat) -> Void
    let ended: () -> Void

    func makeCoordinator(converter: CoordinateSpaceConverter) -> Coordinator { Coordinator() }

    func makeUIGestureRecognizer(context: Context) -> UIPanGestureRecognizer {
        let g = UIPanGestureRecognizer()
        g.delegate = context.coordinator
        return g
    }

    func handleUIGestureRecognizerAction(_ g: UIPanGestureRecognizer, context: Context) {
        switch g.state {
        case .began:
            began()
            changed(g.translation(in: g.view).x)
        case .changed: changed(g.translation(in: g.view).x)
        case .ended, .cancelled, .failed: ended()
        default: break
        }
    }

    @MainActor
    final class Coordinator: NSObject, UIGestureRecognizerDelegate {
        func gestureRecognizerShouldBegin(_ g: UIGestureRecognizer) -> Bool {
            guard let pan = g as? UIPanGestureRecognizer else { return true }
            // The way is often still zero here, the speed already shows where the finger is going.
            return SwipeMath.sideways(speed: pan.velocity(in: pan.view), way: pan.translation(in: pan.view))
        }
    }
}

extension View {
    /** Swipe right for [leading], left for [trailing], as in iOS lists. */
    func swipeRow(leading: SwipeAction? = nil, trailing: SwipeAction? = nil) -> some View {
        modifier(SwipeRow(leading: leading, trailing: trailing))
    }
}

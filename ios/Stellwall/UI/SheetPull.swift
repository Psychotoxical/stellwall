import SwiftUI
import UIKit

/**
 * When a window pulled down by its content closes. iOS itself asks for half the window's height or a
 * quick flick; a calm pull from the middle of a tall window never gets that far, as the screen ends first.
 */
enum SheetPull {
    /** Share of the window's height a calm pull must cover. */
    static let share: CGFloat = 0.25
    /** A finger moving back up faster than this (points per second) wants to keep the window. */
    static let back: CGFloat = -100

    static func closes(travel: CGFloat, height: CGFloat, velocity: CGFloat) -> Bool {
        height > 0 && travel >= height * share && velocity > back
    }
}

/**
 * Sits behind the content of a sheet's scroll view and closes the sheet when a pull on the content ends far
 * enough down. It only listens to the scroll view's own pan, so scrolling and iOS' own closing stay as they
 * are. Sheets with several heights are left alone: there a pull changes the height first.
 */
struct SheetPullWatcher: UIViewRepresentable {
    let close: () -> Void

    func makeUIView(context: Context) -> Listener { Listener() }
    func updateUIView(_ v: Listener, context: Context) { v.close = close }
    static func dismantleUIView(_ v: Listener, coordinator: ()) { v.stop() }

    final class Listener: UIView {
        var close: () -> Void = {}
        private weak var pan: UIPanGestureRecognizer?
        /** The pull began with the content at its top, so it moves the window and does not scroll. */
        private var fromTop = false

        override init(frame: CGRect) {
            super.init(frame: frame)
            isUserInteractionEnabled = false
        }

        required init?(coder: NSCoder) { nil }

        override func didMoveToWindow() {
            super.didMoveToWindow()
            stop()
            guard window != nil else { return }
            var v = superview
            while let s = v, !(s is UIScrollView) { v = s.superview }
            pan = (v as? UIScrollView)?.panGestureRecognizer
            pan?.addTarget(self, action: #selector(panned(_:)))
        }

        func stop() {
            pan?.removeTarget(self, action: #selector(panned(_:)))
            pan = nil
        }

        /** The sheet this view is in, nil where the content is not shown in one. */
        private var sheet: UISheetPresentationController? {
            var r: UIResponder? = self
            while let n = r {
                if let vc = n as? UIViewController, vc.presentingViewController != nil, let s = vc.sheetPresentationController { return s }
                r = n.next
            }
            return nil
        }

        @objc private func panned(_ g: UIPanGestureRecognizer) {
            guard let scroll = g.view as? UIScrollView else { return }
            switch g.state {
            case .began: fromTop = scroll.contentOffset.y <= -scroll.adjustedContentInset.top + 1
            case .ended: if fromTop { ended(g) }
            default: break
            }
        }

        private func ended(_ g: UIPanGestureRecognizer) {
            guard let sheet, sheet.detents.count == 1, !sheet.presentedViewController.isModalInPresentation,
                  let v = sheet.presentedView, let space = sheet.containerView else { return }
            // The finger's way, not the window's: on a busy phone the drawn window lags behind.
            guard SheetPull.closes(travel: g.translation(in: nil).y, height: v.bounds.height, velocity: g.velocity(in: nil).y) else { return }
            // iOS has decided before this is called: the window's place is already the one it is heading for.
            let closing = v.convert(v.bounds, to: space).minY > space.bounds.height / 2
            guard !closing else { return }
            slideAway(v, by: space.bounds.height)
            close()
        }

        /**
         * iOS is about to let the window spring back, and only closes it after that. This carries it down on top
         * of that movement, so it goes straight away from the finger. It ends by itself, should the window stay.
         */
        private func slideAway(_ v: UIView, by way: CGFloat) {
            let down = CAKeyframeAnimation(keyPath: "transform.translation.y")
            down.values = [0, way * 1.5, way * 1.5]
            down.keyTimes = [0, 0.15, 1]
            down.timingFunctions = [CAMediaTimingFunction(name: .easeOut), CAMediaTimingFunction(name: .linear)]
            down.duration = 2
            down.isAdditive = true
            v.layer.add(down, forKey: "slide-away")
        }
    }
}

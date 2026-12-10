// agartha-host: a web view that draws over the notch and, while armed, takes the keyboard and trackpad from macos.
//
// for testing on the owner's mac only (see docs/mac-window.md). the page is a normal url (the dev server by default);
// the host adds `window.agarthaHost = true` and forwards the keys and gestures macos would otherwise act on as
// `agartha-host` CustomEvents (src/lib/host.js).
//
//   build/Agartha Host.app/Contents/MacOS/agartha-host [--armed] [url]
//
// arming: start with --armed, or hold all four modifiers (control, option, command, shift) for two seconds to toggle.
// the same chord disarms. needs Input Monitoring and Accessibility for the app (System Settings → Privacy & Security);
// without them the tap cannot be created and the window only draws over the notch.

import Cocoa
import WebKit

let defaultURL = "http://localhost:5173/concepts/desktop/?state=rest"
let startArmed = CommandLine.arguments.contains("--armed")
let pageURL = CommandLine.arguments.dropFirst().first(where: { !$0.hasPrefix("--") }) ?? defaultURL
let chordHold: TimeInterval = 2.0
// the macos three- and four-finger swipes (spaces, mission control) are switched off while armed, and back on after.
// --keep-gestures leaves them alone. see gestures.sh.
let gesturesManaged = !CommandLine.arguments.contains("--keep-gestures")
let gesturesSaved = (FileManager.default.homeDirectoryForCurrentUser
    .appendingPathComponent("Library/Application Support/agartha-host/gestures.saved")).path
let trace = CommandLine.arguments.contains("--trace") // logs each forwarded event (keys included): off by default

func log(_ s: String) {
    FileHandle.standardError.write(Data((s + "\n").utf8))
}

func runGestures(_ argument: String) {
    guard gesturesManaged, let script = Bundle.main.url(forResource: "gestures", withExtension: "sh") else { return }
    let p = Process()
    p.executableURL = URL(fileURLWithPath: "/bin/sh")
    p.arguments = [script.path, argument]
    do {
        try p.run()
        p.waitUntilExit()
    } catch {
        log("gestures \(argument): \(error.localizedDescription)")
    }
}

// a window that stays where it is put: appkit normally pushes a window below the menu bar.
final class HostWindow: NSWindow {
    override var canBecomeKey: Bool { true }
    override func constrainFrameRect(_ frameRect: NSRect, to screen: NSScreen?) -> NSRect { frameRect }
}

// the tap's callback is a plain C function: it reaches the app through the refcon pointer.
let tapCallback: CGEventTapCallBack = { _, type, event, refcon in
    let app = Unmanaged<HostApp>.fromOpaque(refcon!).takeUnretainedValue()
    return app.handle(type: type, event: event)
}

final class HostApp: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKScriptMessageHandler {
    var window: HostWindow!
    var web: WKWebView!
    var tap: CFMachPort?
    var armed = false
    var chordTimer: Timer?

    // event types the tap takes while armed: key down/up, flags changed, scroll, system-defined (media keys),
    // gesture (29), magnify (30), swipe (31).
    let tapTypes: [UInt32] = [10, 11, 12, 14, 22, 29, 30, 31]

    func applicationDidFinishLaunching(_ note: Notification) {
        // a previous run that died while armed left the gestures off: put them back before anything else
        if FileManager.default.fileExists(atPath: gesturesSaved) {
            log("restoring the gestures a previous run turned off")
            runGestures("on")
        }
        // the notched panel: the one with a housing, else the main screen.
        let screen = NSScreen.screens.first(where: { $0.safeAreaInsets.top > 0 }) ?? NSScreen.main ?? NSScreen.screens[0]
        window = HostWindow(contentRect: screen.frame, styleMask: [.borderless], backing: .buffered, defer: false, screen: screen)
        window.isOpaque = true
        window.backgroundColor = .black
        window.hasShadow = false
        window.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle]

        let config = WKWebViewConfiguration()
        let flag = WKUserScript(source: "window.agarthaHost = true;", injectionTime: .atDocumentStart, forMainFrameOnly: true)
        config.userContentController.addUserScript(flag)
        // the page can ask for the host to finish (the trackpad probe does, when its last step is done): window.webkit.messageHandlers.agartha.postMessage("finish")
        config.userContentController.add(self, name: "agartha")
        web = WKWebView(frame: NSRect(origin: .zero, size: screen.frame.size), configuration: config)
        web.navigationDelegate = self
        web.autoresizingMask = [.width, .height]
        window.contentView = web
        if let url = URL(string: pageURL) { web.load(URLRequest(url: url)) }

        window.level = .normal
        window.makeKeyAndOrderFront(nil)
        NSApp.activate()

        log("screen \(Int(screen.frame.width))×\(Int(screen.frame.height)), safe-area top \(screen.safeAreaInsets.top)")
        log("input monitoring: \(CGPreflightListenEventAccess()), accessibility: \(AXIsProcessTrusted())")
        if !installTap() {
            log("no event tap: grant Input Monitoring and Accessibility to this app, then relaunch")
        }
        // a way in and out from a terminal, whatever the keyboard does: `pkill -USR1 agartha-host` toggles arming
        signal(SIGUSR1, SIG_IGN)
        let usr1 = DispatchSource.makeSignalSource(signal: SIGUSR1, queue: .main)
        usr1.setEventHandler { [weak self] in log("SIGUSR1"); self?.toggle() }
        usr1.resume()
        signalSource = usr1
        if startArmed { arm() }
    }
    var signalSource: DispatchSourceSignal?
    var escTimer: Timer?

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { log("page: \(error.localizedDescription)") }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { log("page: \(error.localizedDescription)") }

    // the arming state: window above the menu bar, macos chrome hidden, the switcher and force quit off.
    // (not blocking: the chord, the release. ctrl-cmd-q (lock) and volume/brightness stay with macos.)
    func arm() {
        armed = true
        runGestures("off")
        window.setFrame(window.screen?.frame ?? window.frame, display: true)
        // above every other app's overlays, not only the menu bar: the owner, 2026-12-10, "it seems like omniwm and my
        // taskbar still draws over it". omniwm's workspace bar sits at popup level (101), above status bar (25), and
        // its edge windows at 19; screen saver level (1000) is above them all. disarming puts the window back to normal
        window.level = .screenSaver
        NSApp.presentationOptions = [.hideDock, .hideMenuBar, .disableProcessSwitching, .disableForceQuit]
        window.makeKeyAndOrderFront(nil)
        NSApp.activate()
        log("armed: escape held 2s, or the chord (control, option, command, shift, held 2s), gives macos back")
    }

    func disarm() {
        armed = false
        runGestures("on")
        NSApp.presentationOptions = []
        window.level = .normal
        log("disarmed")
    }

    func toggle() { armed ? disarm() : arm() }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "agartha", let body = message.body as? String else { return }
        log("page asked: \(body)")
        if body == "finish" {
            if armed { disarm() }
            NSApp.terminate(nil)
        }
    }

    // quitting while armed gives macos its gestures back, whatever the way out
    func applicationWillTerminate(_ note: Notification) {
        if armed { disarm() }
    }

    func installTap() -> Bool {
        var mask: CGEventMask = 0
        for t in tapTypes { mask |= CGEventMask(1) << CGEventMask(t) }
        let refcon = Unmanaged.passUnretained(self).toOpaque()
        guard let t = CGEvent.tapCreate(tap: .cghidEventTap, place: .headInsertEventTap, options: .defaultTap,
                                        eventsOfInterest: mask, callback: tapCallback, userInfo: refcon) else { return false }
        tap = t
        let source = CFMachPortCreateRunLoopSource(kCFAllocatorDefault, t, 0)
        CFRunLoopAddSource(CFRunLoopGetMain(), source, .commonModes)
        CGEvent.tapEnable(tap: t, enable: true)
        return true
    }

    // runs on the main run loop, so appkit calls are safe here.
    func handle(type: CGEventType, event: CGEvent) -> Unmanaged<CGEvent>? {
        if type == .tapDisabledByTimeout || type == .tapDisabledByUserInput {
            if let tap { CGEvent.tapEnable(tap: tap, enable: true) } // macos turns a slow tap off; turn it back on
            return Unmanaged.passUnretained(event)
        }
        // the chord toggles, armed or not.
        // escape held two seconds disarms: a way out that no modifier remapping can break. it armed too, once, and that
        // trapped the owner (2026-12-10: "please quit the full screen on my mac I cannot"): it only ever lets go now
        if (type == .keyDown || type == .keyUp), event.getIntegerValueField(.keyboardEventKeycode) == 53 {
            if type == .keyDown, event.getIntegerValueField(.keyboardEventAutorepeat) == 0, escTimer == nil {
                escTimer = Timer.scheduledTimer(withTimeInterval: chordHold, repeats: false) { [weak self] _ in
                    self?.escTimer = nil
                    log("escape held")
                    if self?.armed == true { self?.disarm() } // out only: holding escape is how anyone tries to leave, so it never arms
                }
            } else if type == .keyUp {
                escTimer?.invalidate()
                escTimer = nil
            }
        }
        if type == .flagsChanged {
            // the modifiers only (never a character): what the keyboard sends, for the chord
            log("modifiers \(String(event.flags.rawValue & 0xff0000, radix: 16)) key \(event.getIntegerValueField(.keyboardEventKeycode))")
            // command, or fn in its place: the owner's mac swaps them (keyboard settings, modifier keys: the command keys
            // send fn, the globe key command), so the physical chord arrives with fn (2026-12-10: "doesnt grab keys")
            let f = event.flags
            let held = f.contains([.maskControl, .maskAlternate, .maskShift]) && (f.contains(.maskCommand) || f.contains(.maskSecondaryFn))
            if held, chordTimer == nil {
                log("chord held: \(chordHold)s to \(armed ? "disarm" : "arm")")
                chordTimer = Timer.scheduledTimer(withTimeInterval: chordHold, repeats: false) { [weak self] _ in
                    self?.chordTimer = nil
                    self?.toggle()
                }
            } else if !held {
                chordTimer?.invalidate()
                chordTimer = nil
            }
        }
        guard armed else { return Unmanaged.passUnretained(event) }

        // appkit logs "unrecognized type" for the gesture events it can't convert, so only convert the ones we read
        // gesture (29) events carry the swipes: appkit reads them as .swipe, with the direction. the trackpad sends 29 all the time,
        // so only the ones that are swipes get forwarded as 31; the rest carry their appkit type for the trace.
        let ns = [10, 11, 12, 22, 29, 31].contains(type.rawValue) ? NSEvent(cgEvent: event) : nil
        var payload: [String: Any] = ["type": type.rawValue, "flags": event.flags.rawValue]
        switch type.rawValue {
        case 10, 11: // key down / up
            payload["keyCode"] = event.getIntegerValueField(.keyboardEventKeycode)
            payload["characters"] = ns?.charactersIgnoringModifiers ?? ""
            payload["repeat"] = event.getIntegerValueField(.keyboardEventAutorepeat) != 0
        case 12: // modifiers
            payload["keyCode"] = event.getIntegerValueField(.keyboardEventKeycode)
        case 22: // scroll (two-finger on the trackpad)
            payload["dx"] = ns?.scrollingDeltaX ?? 0
            payload["dy"] = ns?.scrollingDeltaY ?? 0
        case 29: // gesture: a swipe (appkit's .swipe, 31) is forwarded as a swipe, with its direction
            if let ns, ns.type == .swipe {
                payload["type"] = 31
                payload["dx"] = ns.deltaX
                payload["dy"] = ns.deltaY
                payload["from"] = 29
            } else {
                payload["appkit"] = ns?.type.rawValue ?? -1
            }
        case 30: // magnify (pinch)
            payload["magnification"] = ns?.magnification ?? 0
        case 31: // swipe
            payload["dx"] = ns?.deltaX ?? 0
            payload["dy"] = ns?.deltaY ?? 0
        default: // system-defined (media keys) and the gesture phases: the type is the message
            break
        }
        forward(payload)
        return nil // taken: macos doesn't act on it
    }

    func forward(_ payload: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: payload),
              let json = String(data: data, encoding: .utf8) else { return }
        if trace { log("\(Int(Date().timeIntervalSince1970 * 1000)) forward \(json)") } // epoch ms: the probe marks the same clock
        web.evaluateJavaScript("window.dispatchEvent(new CustomEvent('agartha-host', { detail: \(json) }))")
    }
}

let app = NSApplication.shared
let delegate = HostApp()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()

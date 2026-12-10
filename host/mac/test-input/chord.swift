import Cocoa
// holds control, option, command, shift for `hold` seconds, posting real flagsChanged events to the HID tap.
let hold = Double(CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "2.5")!
let mods: [(CGKeyCode, CGEventFlags)] = [(59, .maskControl), (58, .maskAlternate), (55, .maskCommand), (56, .maskShift)]
let src = CGEventSource(stateID: .hidSystemState)
var flags = CGEventFlags()
for (code, flag) in mods {
    flags.insert(flag)
    let e = CGEvent(keyboardEventSource: src, virtualKey: code, keyDown: true)!
    e.type = .flagsChanged; e.flags = flags; e.post(tap: .cghidEventTap)
    usleep(50_000)
}
usleep(useconds_t(hold * 1_000_000))
for (code, flag) in mods.reversed() {
    flags.remove(flag)
    let e = CGEvent(keyboardEventSource: src, virtualKey: code, keyDown: false)!
    e.type = .flagsChanged; e.flags = flags; e.post(tap: .cghidEventTap)
    usleep(50_000)
}
print("chord sent, held \(hold)s")

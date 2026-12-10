import Cocoa
// posts one key press for a virtual key code to the HID tap. optional second arg: "cmd" holds command for the press.
let code = CGKeyCode(UInt16(CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "21")!) // 21 is the "4" key
let flags: CGEventFlags = CommandLine.arguments.count > 2 && CommandLine.arguments[2] == "cmd" ? .maskCommand : []
let src = CGEventSource(stateID: .hidSystemState)
for down in [true, false] {
    let e = CGEvent(keyboardEventSource: src, virtualKey: code, keyDown: down)!
    e.flags = flags; e.post(tap: .cghidEventTap)
    usleep(60_000)
}
print("key \(code) sent\(flags == [] ? "" : " with command")")

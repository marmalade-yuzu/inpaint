import AppKit

// Keep the local helper alive only while the launcher is running.
final class Launcher: NSObject, NSApplicationDelegate {
    let helper = Process()
    let input = Pipe()
    let output = Pipe()
    var address: URL?
    var quitting = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        let menu = NSMenu()
        let appMenu = NSMenu()
        menu.addItem(withTitle: "Inpaint", action: nil, keyEquivalent: "").submenu = appMenu
        let show = appMenu.addItem(withTitle: "Open Inpaint", action: #selector(reopen), keyEquivalent: "o")
        show.target = self
        appMenu.addItem(withTitle: "Quit Inpaint", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        NSApp.mainMenu = menu

        let node = ["/opt/homebrew/bin/node", "/usr/local/bin/node"].first(where: FileManager.default.isExecutableFile)
        guard let node, let script = Bundle.main.url(forResource: "server", withExtension: "mjs") else {
            fail("Inpaint needs Node.js and its local helper."); return
        }
        helper.executableURL = URL(fileURLWithPath: node)
        helper.arguments = [script.path, "--launcher"]
        helper.currentDirectoryURL = script.deletingLastPathComponent()
        helper.standardInput = input
        helper.standardOutput = output
        helper.terminationHandler = { _ in
            DispatchQueue.main.async {
                if !self.quitting { self.fail("The local helper stopped unexpectedly. Reopen Inpaint to reconnect.") }
            }
        }
        do {
            try helper.run()
            DispatchQueue.global().async {
                let bytes = self.output.fileHandleForReading.availableData
                let url = String(decoding: bytes, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
                DispatchQueue.main.async {
                    guard url.hasPrefix("http://127.0.0.1:") else { return }
                    self.address = URL(string: url)
                    self.reopen()
                }
            }
        } catch { fail(error.localizedDescription) }
    }
    @objc func reopen() {
        if let address { NSWorkspace.shared.open(address) }
    }
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        reopen()
        return true
    }
    func fail(_ detail: String) {
        let alert = NSAlert()
        alert.messageText = "Couldn’t open Inpaint"
        alert.informativeText = detail
        alert.runModal()
        NSApp.terminate(nil)
    }
    func applicationWillTerminate(_ notification: Notification) {
        quitting = true
        try? input.fileHandleForWriting.close()
    }
}

let delegate = Launcher()
let app = NSApplication.shared
app.setActivationPolicy(.regular)
app.delegate = delegate
app.run()

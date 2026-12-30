import XCTest
@testable import OSDNativeSupport

/// Real processes, no window and no sound.
final class BusyTests: XCTestCase {
    private func with(_ path: String, _ args: [String], _ body: (pid_t) throws -> Void) throws {
        let p = Process()
        p.executableURL = URL(fileURLWithPath: path); p.arguments = args
        try p.run(); defer { p.terminate(); p.waitUntilExit() }
        usleep(600_000)
        try body(p.processIdentifier)
    }
    func testNothingGoingOn() throws { try with("/bin/sleep", ["20"]) { XCTAssertNil(Busy.why(pid: $0)) } }
    func testKeepsTheMacAwake() throws { try with("/usr/bin/caffeinate", ["-i"]) { XCTAssertEqual(Busy.why(pid: $0), "it keeps the Mac awake for something that is going on") } }
    func testAHelperOfItKeepsTheMacAwake() throws {
        try with("/bin/sh", ["-c", "/usr/bin/caffeinate -i -t 20 & wait"]) { XCTAssertGreaterThan(Busy.family(of: $0).count, 1); XCTAssertNotNil(Busy.why(pid: $0)) }
    }
    func testDownloadNotFinished() throws {
        let dir = FileManager.default.temporaryDirectory.path
        try with("/bin/sh", ["-c", "exec 3> '\(dir)/busy-test.zip.crdownload'; sleep 20; :"]) { XCTAssertEqual(Busy.why(pid: $0), "a download is not finished") }
        try with("/bin/sh", ["-c", "exec 3> '\(dir)/busy-test.zip'; sleep 20; :"]) { XCTAssertNil(Busy.why(pid: $0)) }
    }
    func testNames() {
        XCTAssertTrue(Busy.isPart("/x/Film.mp4.part")); XCTAssertTrue(Busy.isPart("/x/A.zip.download/A.zip"))
        XCTAssertFalse(Busy.isPart("/x/my.download.txt")); XCTAssertFalse(Busy.isPart("/x/part"))
    }
}

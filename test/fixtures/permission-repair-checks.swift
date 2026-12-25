@main struct Checks {
    static func main() {
        func want(_ a: [String], _ b: [String], _ what: String) { precondition(a == b, "\(what): \(a), not \(b)") }
        let on = ["screen": true, "accessibility": true], off = ["screen": false, "accessibility": false]
        var s = PermissionRepair()
        want(s.plan(signature: "A", granted: off, known: false), [], "a new Mac has nothing to repair")
        want(s.plan(signature: "A", granted: on, known: true), [], "working permissions stay")
        want(s.plan(signature: "A", granted: off, known: true), [], "switched off by the person: left alone")
        want(s.plan(signature: "B", granted: ["screen": true, "accessibility": false], known: true), ["accessibility"], "only what stopped working")
        want(s.plan(signature: "B", granted: ["screen": true, "accessibility": false], known: true), [], "once per signature")
        want(s.plan(signature: "B", granted: on, known: true), [], "allowed again")
        want(s.plan(signature: "C", granted: off, known: true), ["accessibility", "screen"], "the next change is repaired too")
        var old = PermissionRepair()
        want(old.plan(signature: "B", granted: off, known: true), ["accessibility", "screen"], "entries from before the first record")
        var apps = PermissionRepair(worked: ["apps": "A"])
        want(apps.plan(signature: "B", granted: ["apps": true], known: true, remembered: ["apps"]), ["apps"], "a remembered yes of the old signature")
        want(apps.plan(signature: "B", granted: ["apps": true], known: true, remembered: ["apps"]), [], "and not twice")
        print("all checks passed")
    }
}

// Checks PointMarkDefaults.migrate on a throwaway UserDefaults suite (test/point-mark-defaults.test.js).
import Foundation

func check(_ ok: Bool, _ what: String) { if !ok { print("FAIL: \(what)"); exit(1) } }
let suite = "jarvis.test.point-mark-defaults" // one name: macOS keeps an empty file for each suite ever used
let d = UserDefaults(suiteName: suite)!
d.removePersistentDomain(forName: suite)
defer { d.removePersistentDomain(forName: suite) }

// Fresh install: nothing stored -> both off.
check(PointMarkDefaults.migrate(d), "fresh install migrates")
check(d.object(forKey: "pointShots") as? Bool == false && d.object(forKey: "pointClickMarks") as? Bool == false, "fresh install off")
// The user turns clicks on afterwards: a later launch keeps it.
d.set(true, forKey: "pointClickMarks")
check(!PointMarkDefaults.migrate(d), "second launch is a no-op")
check(d.bool(forKey: "pointClickMarks") && !d.bool(forKey: "pointShots"), "user's later pick stays")
// Upgrade from an older version that stored true.
d.removePersistentDomain(forName: suite)
d.set(true, forKey: "pointShots"); d.set(true, forKey: "pointClickMarks")
check(PointMarkDefaults.migrate(d), "upgrade migrates")
check(!d.bool(forKey: "pointShots") && !d.bool(forKey: "pointClickMarks"), "upgrade turns stored true off")
print("ok")

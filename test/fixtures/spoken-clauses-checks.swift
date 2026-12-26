// Which words go on with the sentence sent a moment ago, and which are something new (SpokenClauses.swift).
import Foundation

@main enum Checks {
    static func main() {
        let question = "What's the difference between a viaduct and an aqueduct?"
        let cases: [(String, String, Bool)] = [
            (question, "And do the Brooklyn Bridge too, please.", false),
            (question, "And open the second one.", false),
            ("Where do these puzzles come from?", "Is there a row that stays completely empty?", false),
            ("How many centimetres are in a yard, roughly?", "Leave out the Rhine.", false),
            ("How do you say good morning?", "in Italian", true),
            ("What's the weather?", "And tomorrow?", true),
            ("search the best repos that can", "edit videos", true),
            ("find me a flight to Rome", "with a window seat", true),
            ("turn the volume down", "and turn it off", false),
        ]
        for (sent, next, goesOn) in cases where SpokenClauses.goesOn(next, after: sent, seconds: 1) != goesOn { print("WRONG: “\(sent)” … “\(next)” should \(goesOn ? "" : "not ")go on") }
        for (text, most) in [("Make the numbers table with the name of each river, its length and the sea or ocean they flow into.", 1.0), ("Open the folder with the pictures and", 4.5), ("Show me the one from", 4.5)] {
            let w = VoicePause.wait(for: text, chosen: 2)
            if most == 1 ? w > 1 : w != most { print("WRONG: “\(text)” waits \(w) s") }
        }
        print("checked \(cases.count)")
    }
}

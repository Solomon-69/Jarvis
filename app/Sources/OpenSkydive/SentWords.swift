// A result of the recognizer can be on its way to the main thread at the moment the sentence is sent. It still holds the words that went out, and they
// must not come a second time ("How much money am I getting back? How much money am I getting back?"). Every result is stamped when it is made; one
// from before the last sending gives only the words that came after those sent.
import Foundation
import os

final class SentWords: Sendable {
    private let state = OSAllocatedUnfairLock(initialState: (count: 0, words: ""))

    /// On any thread, when the recognizer gives a result.
    var stamp: Int { state.withLock { $0.count } }

    /// The sentence goes out; `words`: what the result in progress held of it.
    func sent(_ words: String) { state.withLock { $0 = ($0.count + 1, words) } }

    func reset() { state.withLock { $0 = ($0.count + 1, "") } }

    /// What is new in a result with this stamp.
    func new(in text: String, stamp: Int) -> String {
        let (count, words) = state.withLock { $0 }
        return stamp == count ? text : SpokenRest.after(words, in: text)
    }
}

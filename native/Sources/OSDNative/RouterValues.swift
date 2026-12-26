import CoreGraphics
import Foundation

/// Numbers and points out of a request.
extension Router {
    func intVal(_ v: Any?) -> Int? {
        if let i = v as? Int { return i }
        if let n = v as? NSNumber, !(v is Bool) { return n.intValue }
        return nil
    }

    func doubleVal(_ v: Any?) -> Double? {
        if let d = v as? Double { return d }
        if let n = v as? NSNumber, !(v is Bool) { return n.doubleValue }
        return nil
    }

    func pointVal(_ v: Any?) -> CGPoint? {
        guard let arr = v as? [Any], arr.count == 2,
              let x = doubleVal(arr[0]), let y = doubleVal(arr[1]) else { return nil }
        return CGPoint(x: x, y: y)
    }
}

import AppKit

/// The tables of a rich text page: read as rows, changed, and put back with the look they had. All of the page around a table stays.
public enum RichTable {
    public struct Row { public var cells: [NSAttributedString]; var from: Int? }
    public struct Found { public let range: NSRange; public var rows: [Row]; let table: NSTextTable; let blocks: [[NSTextTableBlock?]] }
    public struct Failed: Error, CustomStringConvertible { public let description: String; init(_ s: String) { description = s } }

    public static func find(in page: NSAttributedString) -> [Found] {
        let text = page.string as NSString
        var out: [Found] = [], at = 0, current: NSTextTable?, start = 0, cells: [[Int]: NSMutableAttributedString] = [:], blocks: [[Int]: NSTextTableBlock] = [:]
        func close(_ end: Int) {
            guard let table = current else { return }
            let rows = (cells.keys.map { $0[0] }.max() ?? -1) + 1, columns = max(table.numberOfColumns, (cells.keys.map { $0[1] }.max() ?? -1) + 1)
            out.append(Found(range: NSRange(location: start, length: end - start),
                             rows: (0..<rows).map { r in Row(cells: (0..<columns).map { cells[[r, $0]] ?? NSAttributedString() }, from: r) },
                             table: table, blocks: (0..<rows).map { r in (0..<columns).map { blocks[[r, $0]] } }))
            (current, cells, blocks) = (nil, [:], [:])
        }
        while at < text.length {
            let line = text.paragraphRange(for: NSRange(location: at, length: 0))
            let style = page.attribute(.paragraphStyle, at: line.location, effectiveRange: nil) as? NSParagraphStyle
            let block = style?.textBlocks.compactMap { $0 as? NSTextTableBlock }.first
            if block?.table !== current { close(line.location); if let block { (current, start) = (block.table, line.location) } }
            if let block {
                let key = [block.startingRow, block.startingColumn], body = NSMutableAttributedString(attributedString: page.attributedSubstring(from: line))
                while body.string.last?.isNewline == true { body.deleteCharacters(in: NSRange(location: body.length - 1, length: 1)) }
                if let there = cells[key] { there.append(NSAttributedString(string: "\n")); there.append(body) } else { cells[key] = body }
                blocks[key] = block
            }
            at = NSMaxRange(line)
        }
        close(text.length)
        return out
    }

    public static func texts(_ rows: [Row]) -> [[String]] { rows.map { $0.cells.map(\.string) } }

    private static func plain(_ s: String, bold: Bool) -> NSAttributedString {
        NSAttributedString(string: s, attributes: [.font: NSFont(name: bold ? "Helvetica-Bold" : "Helvetica", size: 14) ?? .systemFont(ofSize: 14)])
    }

    /// Text in the look of `like`; its table block is set later.
    private static func written(_ s: String, like: NSAttributedString?) -> NSAttributedString {
        guard let like, like.length > 0 else { return plain(s, bold: false) }
        return NSAttributedString(string: s, attributes: like.attributes(at: 0, effectiveRange: nil))
    }

    public static func rows(_ values: [[String]]) -> [Row] {
        let wide = values.map(\.count).max() ?? 0
        return values.enumerated().map { r, line in Row(cells: (0..<wide).map { plain($0 < line.count ? line[$0] : "", bold: r == 0) }, from: nil) }
    }

    /// Cells first, then rows away, then new rows (above a total), then the order: every number means the table as it was read.
    public static func change(_ rows: [Row], cells: [String: String] = [:], remove: [String] = [], sortBy: String? = nil, descending: Bool = false, add: [[String]] = []) throws -> [Row] {
        var out = rows
        for (name, value) in cells {
            guard let letter = name.uppercased().unicodeScalars.first, (65...90).contains(letter.value), let row = Int(name.dropFirst()), (1...999).contains(row) else { throw Failed("\(name) is not a cell") }
            let c = Int(letter.value) - 65, r = row - 1
            while out.count <= r { out.append(Row(cells: (out.last?.cells ?? []).map { written("", like: $0) }, from: nil)) }
            if out[r].cells.count <= c { out = out.map { row in Row(cells: row.cells + (row.cells.count...c).map { _ in written("", like: row.cells.last) }, from: row.from) } }
            let old = out[r].cells[c]
            out[r].cells[c] = written(value, like: old.length > 0 ? old : out[r].cells.first { $0.length > 0 } ?? out.last?.cells.first)
        }
        for name in remove {
            let n = Int(name), hits = out.indices.filter { i in out[i].cells.first?.string.trimmingCharacters(in: .whitespaces).caseInsensitiveCompare(name) == .orderedSame }
            if hits.count == 1 { out.remove(at: hits[0]) } else if hits.count > 1 { throw Failed("\(hits.count) rows begin with “\(name)”: give the row's number") } else if let n, let i = out.firstIndex(where: { $0.from == n - 1 }) { out.remove(at: i) } else { throw Failed("no row begins with “\(name)”") }
        }
        func total(_ row: Row) -> Bool { row.cells.first?.string.lowercased().hasPrefix("total") == true }
        for line in add {
            let last = out.last.map(total) == true && line.first?.lowercased().hasPrefix("total") != true
            let at = last ? out.count - 1 : out.count, like = at > 1 ? out[at - 1] : nil, wide = max(out.first?.cells.count ?? 0, line.count)
            if let w = out.first?.cells.count, wide > w { out = out.map { row in Row(cells: row.cells + (w..<wide).map { _ in written("", like: row.cells.last) }, from: row.from) } }
            out.insert(Row(cells: (0..<wide).map { c in written(c < line.count ? line[c] : "", like: like.flatMap { c < $0.cells.count ? $0.cells[c] : $0.cells.last }) }, from: nil), at: at)
        }
        if let sortBy {
            guard let head = out.first, let c = head.cells.firstIndex(where: { $0.string.trimmingCharacters(in: .whitespaces).caseInsensitiveCompare(sortBy) == .orderedSame }) else { throw Failed("no column called “\(sortBy)”: \(rows.first.map { $0.cells.map(\.string).joined(separator: ", ") } ?? "")") }
            let sums = out.dropFirst().filter(total), body = out.dropFirst().filter { !total($0) }
            let sorted = body.enumerated().sorted { a, b in
                let x = a.element.cells[c].string, y = b.element.cells[c].string
                let order: ComparisonResult = if let n = number(x), let m = number(y) { n == m ? .orderedSame : n < m ? .orderedAscending : .orderedDescending } else { x.localizedStandardCompare(y) }
                return order == .orderedSame ? a.offset < b.offset : order == (descending ? .orderedDescending : .orderedAscending)
            }
            out = [head] + sorted.map(\.element) + sums
        }
        return out
    }

    private static let colours: [String: NSColor] = ["red": NSColor(srgbRed: 1, green: 0, blue: 0, alpha: 1), "green": NSColor(srgbRed: 0, green: 0.55, blue: 0.15, alpha: 1), "blue": NSColor(srgbRed: 0, green: 0.3, blue: 0.9, alpha: 1),
        "orange": NSColor(srgbRed: 1, green: 0.5, blue: 0, alpha: 1), "purple": NSColor(srgbRed: 0.5, green: 0.15, blue: 0.7, alpha: 1), "grey": .gray, "gray": .gray, "black": .black]

    /// How whole rows look: `{"4": {"bold": true, "color": "red"}}`. A row is named by its number as it was read, or by words that stand in it alone.
    public static func styled(_ rows: [Row], _ looks: [String: [String: Any]]) throws -> [Row] {
        var out = rows
        for (name, look) in looks {
            let hits = out.indices.filter { i in out[i].cells.contains { $0.string.localizedCaseInsensitiveContains(name) } }, n = Int(name)
            guard let at = n.flatMap({ n in out.firstIndex { $0.from == n - 1 } ?? (out.indices.contains(n - 1) && out[n - 1].from == nil ? n - 1 : nil) }) ?? (n == nil && hits.count == 1 ? hits[0] : nil) else {
                throw Failed(hits.count > 1 && n == nil ? "“\(name)” stands in \(hits.count) rows: give the row's number" : "no row “\(name)” in the table")
            }
            var colour: NSColor?
            if let word = look["color"] as? String { colour = colours[word.lowercased()]; if colour == nil { throw Failed("no colour “\(word)”: \(colours.keys.sorted().joined(separator: ", "))") } }
            out[at].cells = out[at].cells.map { cell in
                let new = NSMutableAttributedString(attributedString: cell), whole = NSRange(location: 0, length: cell.length)
                if let bold = look["bold"] as? Bool {
                    cell.enumerateAttribute(.font, in: whole) { font, range, _ in
                        let old = font as? NSFont ?? NSFont(name: "Helvetica", size: 14) ?? .systemFont(ofSize: 14)
                        new.addAttribute(.font, value: bold ? NSFontManager.shared.convert(old, toHaveTrait: .boldFontMask) : NSFontManager.shared.convert(old, toNotHaveTrait: .boldFontMask), range: range)
                    }
                }
                if let colour { new.addAttribute(.foregroundColor, value: colour, range: whole) }
                return new
            }
        }
        return out
    }

    /// "£1,250.50" -> 1250.5
    static func number(_ s: String) -> Double? {
        let bare = s.filter { !"£$€% \u{a0},".contains($0) }
        return bare.isEmpty ? nil : Double(bare)
    }

    /// The rows as a table for a page. `like`: the table they come from, whose borders and colours they keep.
    public static func build(_ rows: [Row], like: Found? = nil) -> NSAttributedString {
        let table = NSTextTable(), wide = rows.map(\.cells.count).max() ?? 0, out = NSMutableAttributedString()
        table.numberOfColumns = wide
        table.collapsesBorders = like?.table.collapsesBorders ?? true
        table.layoutAlgorithm = like?.table.layoutAlgorithm ?? .automaticLayoutAlgorithm
        for (r, row) in rows.enumerated() {
            for c in 0..<wide {
                let block = NSTextTableBlock(table: table, startingRow: r, rowSpan: 1, startingColumn: c, columnSpan: 1)
                let known = like.flatMap { f in f.blocks.isEmpty ? nil : f.blocks[min(row.from ?? f.blocks.count - 1, f.blocks.count - 1)] }
                if let old = known.flatMap({ $0.isEmpty ? nil : $0[min(c, $0.count - 1)] }) { copy(old, to: block, sameWidth: wide == like?.table.numberOfColumns) } else {
                    block.setBorderColor(.gray); block.setWidth(1, type: .absoluteValueType, for: .border); block.setWidth(6, type: .absoluteValueType, for: .padding)
                }
                let cell = NSMutableAttributedString(attributedString: c < row.cells.count ? row.cells[c] : NSAttributedString())
                cell.append(NSAttributedString(string: "\n", attributes: cell.length > 0 ? cell.attributes(at: cell.length - 1, effectiveRange: nil) : plain(" ", bold: false).attributes(at: 0, effectiveRange: nil)))
                let whole = NSRange(location: 0, length: cell.length)
                let style = ((cell.attribute(.paragraphStyle, at: 0, effectiveRange: nil) as? NSParagraphStyle) ?? .default).mutableCopy() as! NSMutableParagraphStyle
                style.textBlocks = [block]
                cell.addAttribute(.paragraphStyle, value: style, range: whole)
                out.append(cell)
            }
        }
        return out
    }

    private static func copy(_ old: NSTextTableBlock, to new: NSTextTableBlock, sameWidth: Bool) {
        for layer in [NSTextBlock.Layer.padding, .border, .margin] {
            for edge in [NSRectEdge.minX, .minY, .maxX, .maxY] { new.setWidth(old.width(for: layer, edge: edge), type: old.widthValueType(for: layer, edge: edge), for: layer, edge: edge) }
        }
        for edge in [NSRectEdge.minX, .minY, .maxX, .maxY] { new.setBorderColor(old.borderColor(for: edge), for: edge) }
        new.backgroundColor = old.backgroundColor
        new.verticalAlignment = old.verticalAlignment
        if sameWidth, old.contentWidth > 0 { new.setContentWidth(old.contentWidth, type: old.contentWidthValueType) }
    }

    /// The page with one table changed.
    public static func replaced(_ found: Found, by rows: [Row], in page: NSAttributedString) -> NSAttributedString {
        let out = NSMutableAttributedString(attributedString: page)
        out.replaceCharacters(in: found.range, with: build(rows, like: found))
        return out
    }

    /// A page with a table at its end: a heading over it when one is given.
    public static func added(_ values: [[String]], title: String?, to page: NSAttributedString = NSAttributedString()) -> NSAttributedString {
        let out = NSMutableAttributedString(attributedString: page)
        if out.length > 0, out.string.last?.isNewline != true { out.append(plain("\n", bold: false)) }
        if let title, !title.isEmpty { out.append(NSAttributedString(string: title + "\n", attributes: [.font: NSFont(name: "Helvetica-Bold", size: 20) ?? .boldSystemFont(ofSize: 20)])); out.append(plain("\n", bold: false)) }
        out.append(build(rows(values)))
        out.append(plain("\n", bold: false))
        return out
    }
}

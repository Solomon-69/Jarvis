// A zip file of these parts, which is what a presentation file is: [["ppt/slides/slide1.xml", "…"], …].
import { crc32, deflateRawSync } from "node:zlib";

export function zip(parts) {
  const out = [], index = [];
  let at = 0;
  for (const [name, body] of parts) {
    const data = Buffer.isBuffer(body) ? body : Buffer.from(body, "utf8"), stored = /\.(?:jpe?g|png)$/i.test(name), packed = stored ? data : deflateRawSync(data), n = Buffer.from(name, "utf8");
    const head = Buffer.alloc(30), entry = Buffer.alloc(46), sum = crc32(data);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x800, 6); head.writeUInt16LE(stored ? 0 : 8, 8); head.writeUInt32LE(0x5c210000, 10); // 1 January 2026
    head.writeUInt32LE(sum, 14); head.writeUInt32LE(packed.length, 18); head.writeUInt32LE(data.length, 22); head.writeUInt16LE(n.length, 26);
    entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(20, 4); head.copy(entry, 6, 4, 30); entry.writeUInt32LE(at, 42);
    out.push(head, n, packed); index.push(entry, n);
    at += head.length + n.length + packed.length;
  }
  const list = Buffer.concat(index), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(parts.length, 8); end.writeUInt16LE(parts.length, 10); end.writeUInt32LE(list.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...out, list, end]);
}

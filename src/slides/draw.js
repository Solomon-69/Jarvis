// The things a slide is drawn with, in points on a page of 960 by 540, as the XML of a presentation file. Text stands exactly at the edge of its box.
import { createHash } from "node:crypto";
const E = (pt) => Math.round(pt * 12700);
const esc = (s) => String(s ?? "").toWellFormed().replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fill = (c) => (c ? `<a:solidFill><a:srgbClr val="${c}"/></a:solidFill>` : "<a:noFill/>");
const box = (x, y, w, h) => `<a:xfrm><a:off x="${E(x)}" y="${E(y)}"/><a:ext cx="${E(w)}" cy="${E(h)}"/></a:xfrm>`;

/** One slide being drawn. `items` says where everything stands, for the check that nothing overlaps or leaves the page. */
const FIELD = "{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}"; // the number of a page counts by itself, so that it stays right when pages come and go
export class Page {
  constructor(look) { Object.assign(this, { look, xml: [], items: [], pictures: [], id: 1 }); }
  next() { return ++this.id; }

  shape(kind, x, y, w, h, { colour = null, line = null, weight = 1 } = {}) {
    const id = this.next();
    this.xml.push(`<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${kind} ${id}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${box(x, y, w, h)}<a:prstGeom prst="${kind}"><a:avLst/></a:prstGeom>${fill(colour)}<a:ln w="${E(weight)}">${fill(line)}</a:ln></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="en-GB"/></a:p></p:txBody></p:sp>`);
  }
  rule(x, y, w, colour, weight = 1) { this.shape("rect", x, y - weight / 2, w, weight, { colour }); }

  /** `text`: words, or [{ text, bold, italic, colour }, …] in one line. `title`: the name of the slide, for the outline and for screen readers. */
  text(text, x, y, w, h, { font = this.look.text, size = 12, bold = false, italic = false, colour = this.look.ink, align = "l", anchor = "t", title = false, gap = 0, name = "Text", shape = null } = {}) {
    const id = this.next(), tag = name === "Page number" ? [`a:fld id="${FIELD}" type="slidenum"`, "a:fld"] : ["a:r", "a:r"], run = (r) => `<${tag[0]}><a:rPr lang="en-GB" sz="${Math.round(size * 100)}" b="${r.bold ?? bold ? 1 : 0}" i="${r.italic ?? italic ? 1 : 0}" dirty="0">${fill(r.colour ?? colour)}<a:latin typeface="${esc(font)}"/><a:ea typeface="${esc(font)}"/><a:cs typeface="${esc(font)}"/></a:rPr><a:t>${esc(r.text)}</a:t></${tag[1]}>`;
    const paras = Array.isArray(text) ? [text] : String(text ?? "").split("\n").map((t) => [{ text: t }]);
    this.xml.push(`<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${title ? "Title" : name} ${id}"/><p:cNvSpPr${title || shape ? "" : ' txBox="1"'}/><p:nvPr>${title ? '<p:ph type="title"/>' : ""}</p:nvPr></p:nvSpPr><p:spPr>${box(x, y, w, h)}<a:prstGeom prst="${shape?.kind ?? "rect"}"><a:avLst/></a:prstGeom>${fill(shape?.colour)}${shape?.line ? `<a:ln w="${E(1.5)}">${fill(shape.line)}</a:ln>` : ""}</p:spPr><p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" anchor="${anchor}"><a:noAutofit/></a:bodyPr><a:lstStyle/>${paras.map((p, i) => `<a:p><a:pPr algn="${align}" marL="0" indent="0"><a:lnSpc><a:spcPct val="100000"/></a:lnSpc><a:spcBef><a:spcPts val="${i ? gap * 100 : 0}"/></a:spcBef><a:spcAft><a:spcPts val="0"/></a:spcAft><a:buNone/></a:pPr>${p.map(run).join("")}</a:p>`).join("")}</p:txBody></p:sp>`);
    this.items.push({ what: title ? "title" : shape ? "number" : "text", text: Array.isArray(text) ? text.map((r) => r.text).join("") : String(text ?? ""), x, y, w, h, size, font });
  }

  /** A whole picture inside this cell, never cut, never stretched. Returns where it stands. */
  picture(photo, x, y, w, h, { align = "c", anchor = "c", crop = false } = {}) {
    if (crop === true) return this.cropped(photo, x, y, w, h);
    if (crop) { // so much of the longer side may go when the photo fills its place better that way
      const have = photo.width / photo.height, want = w / h, to = have > want ? Math.max(want, have * (1 - crop)) : Math.min(want, have / (1 - crop)), cw = Math.min(w, h * to), ch = cw / to;
      return this.cropped(photo, x + (align === "l" ? 0 : align === "r" ? w - cw : (w - cw) / 2), y + (anchor === "t" ? 0 : (h - ch) / 2), cw, ch);
    }
    const k = Math.min(w / photo.width, h / photo.height), pw = photo.width * k, ph = photo.height * k;
    const px = x + (align === "l" ? 0 : align === "r" ? w - pw : (w - pw) / 2), py = y + (anchor === "t" ? 0 : (h - ph) / 2), id = this.next();
    this.pictures.push(photo);
    this.xml.push(`<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="Photo ${id}" descr="${esc(photo.alt ?? "")}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rIdP${this.pictures.length}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${box(px, py, pw, ph)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`);
    this.items.push({ what: "photo", x: px, y: py, w: pw, h: ph });
    return { x: px, y: py, w: pw, h: ph };
  }

  /** Fills its place: what stands out at the sides is cut off, never squeezed. For small pictures in a row, which look calm only at the same size. */
  cropped(photo, x, y, w, h) {
    const have = photo.width / photo.height, want = w / h, off = Math.round(50000 * (1 - (have > want ? want / have : have / want))), cut = have > want ? `l="${off}" r="${off}"` : `t="${off}" b="${off}"`;
    const before = this.xml.length, at = this.picture({ ...photo, width: w, height: h }, x, y, w, h);
    this.pictures[this.pictures.length - 1] = photo;
    this.xml[before] = this.xml[before].replace("<a:stretch>", `<a:srcRect ${cut}/><a:stretch>`);
    return at;
  }

  /** Things drawn for another page, all moved to this place of a page. */
  group(x, y, xml) {
    const id = this.next();
    this.xml.push(`<p:grpSp><p:nvGrpSpPr><p:cNvPr id="${id}" name="Slide ${id}"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="${E(x)}" y="${E(y)}"/><a:ext cx="${E(960)}" cy="${E(540)}"/><a:chOff x="0" y="0"/><a:chExt cx="${E(960)}" cy="${E(540)}"/></a:xfrm></p:grpSpPr>${xml.join("")}</p:grpSp>`);
  }

  /** A filled circle with a number in it. */
  dot(n, x, y, d, { colour = this.look.accent, on = "FFFFFF", line = null } = {}) {
    this.text(String(n), x, y, d, d, { font: this.look.text, size: Math.round(d * 0.52), bold: true, colour: on, align: "ctr", anchor: "ctr", name: "Number", shape: { kind: "ellipse", colour, line } });
  }

  /** A mark of all that is on the page but its number: the same for two pages that look the same. */
  mark() {
    const sha = (v) => createHash("sha1").update(v).digest("hex");
    return sha(this.xml.join("").replace(/<a:t>\d+<\/a:t><\/a:fld>/g, "") + this.pictures.map((p) => sha(p.data)).join()).slice(0, 16);
  }

  toXml() {
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:bg><p:bgPr>${fill(this.look.paper)}<a:effectLst/></p:bgPr></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${this.xml.join("")}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
  }
}

/** The parts of the file that are the same for every presentation. */
export function pptx(pages, { title = "", look, size = { w: 960, h: 540 } }) {
  const ns = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"', xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', T = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", CT = "application/vnd.openxmlformats-officedocument.presentationml";
  const rels = (list) => `${xml}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map(([id, type, to]) => `<Relationship Id="${id}" Type="${T}/${type}" Target="${to}"/>`).join("")}</Relationships>`;
  const c = (n, v) => `<a:${n}><a:srgbClr val="${v}"/></a:${n}>`, tree = (inner = "") => `<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${inner}</p:spTree></p:cSld>`;
  const holder = `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Title 1"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr>${box(54, 90, 852, 50)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr lIns="0" tIns="0" rIns="0" bIns="0"/><a:lstStyle/><a:p><a:r><a:rPr lang="en-GB"/><a:t>Title</a:t></a:r></a:p></p:txBody></p:sp>`;
  const photos = [...new Set(pages.flatMap((p) => p.pictures))], file = new Map(photos.map((p, i) => [p, `photo${i + 1}.${p.type}`]));
  const plain = '<a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst>';
  const face = (f) => `<a:latin typeface="${esc(f)}"/><a:ea typeface=""/><a:cs typeface=""/>`;
  return [
    ["[Content_Types].xml", `${xml}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="png" ContentType="image/png"/><Override PartName="/ppt/presentation.xml" ContentType="${CT}.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="${CT}.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="${CT}.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>${pages.map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="${CT}.slide+xml"/>`).join("")}</Types>`],
    ["_rels/.rels", `${xml}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${T}/officeDocument" Target="ppt/presentation.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`],
    ["docProps/core.xml", `${xml}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${esc(title)}</dc:title></cp:coreProperties>`],
    ["ppt/presentation.xml", `${xml}<p:presentation ${ns}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${pages.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 3}"/>`).join("")}</p:sldIdLst><p:sldSz cx="${E(size.w)}" cy="${E(size.h)}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`],
    ["ppt/_rels/presentation.xml.rels", rels([["rId1", "slideMaster", "slideMasters/slideMaster1.xml"], ["rId2", "theme", "theme/theme1.xml"], ...pages.map((_, i) => [`rId${i + 3}`, "slide", `slides/slide${i + 1}.xml`])])],
    ["ppt/theme/theme1.xml", `${xml}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Jarvis"><a:themeElements><a:clrScheme name="Jarvis">${c("dk1", look.ink)}${c("lt1", look.paper)}${c("dk2", look.soft)}${c("lt2", look.block)}${[1, 2, 3, 4, 5, 6].map((i) => c(`accent${i}`, i % 2 ? look.accent : look.soft)).join("")}${c("hlink", look.accent)}${c("folHlink", look.soft)}</a:clrScheme><a:fontScheme name="Jarvis"><a:majorFont>${face(look.title)}</a:majorFont><a:minorFont>${face(look.text)}</a:minorFont></a:fontScheme><a:fmtScheme name="Jarvis">${plain}</a:fmtScheme></a:themeElements></a:theme>`],
    ["ppt/slideMasters/slideMaster1.xml", `${xml}<p:sldMaster ${ns}>${tree(holder)}<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`],
    ["ppt/slideMasters/_rels/slideMaster1.xml.rels", rels([["rId1", "slideLayout", "../slideLayouts/slideLayout1.xml"], ["rId2", "theme", "../theme/theme1.xml"]])],
    ["ppt/slideLayouts/slideLayout1.xml", `${xml}<p:sldLayout ${ns} type="titleOnly" preserve="1">${tree(holder)}<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`],
    ["ppt/slideLayouts/_rels/slideLayout1.xml.rels", rels([["rId1", "slideMaster", "../slideMasters/slideMaster1.xml"]])],
    ...pages.flatMap((p, i) => [[`ppt/slides/slide${i + 1}.xml`, p.toXml()], [`ppt/slides/_rels/slide${i + 1}.xml.rels`, rels([["rId1", "slideLayout", "../slideLayouts/slideLayout1.xml"], ...p.pictures.map((ph, k) => [`rIdP${k + 1}`, "image", `../media/${file.get(ph)}`])])]]),
    ...photos.map((p) => [`ppt/media/${file.get(p)}`, p.data]),
  ];
}

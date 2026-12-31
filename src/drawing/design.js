// The last way when no picture that was found is good enough: Claude thinks one up, and Jarvis draws it on the same board with its own mouse.
export const DESIGN_MS = 75_000, DESIGN_MODEL = "claude-sonnet-5-6"; // a good dragon in 26 s with 9000 characters (30 Dec 2026)

export const DESIGN_PROMPT = `You design one picture that Jarvis then paints on a board. The words name the thing. Answer with one SVG and nothing else: it begins with <svg and ends with </svg>.
viewBox="0 0 1500 1000" (or "0 0 1000 1200" for something upright), with xmlns, and with width and height of the same numbers.
It must impress and look three-dimensional and real, like a film still or a rich painting, never like an icon or clip art: one large main thing that fills most of the picture, in a natural pose with right proportions; a full background (sky, landscape, room) with depth, never white; one light from one side with highlights, shaded sides and a shadow on the ground.
Shade with linearGradient and radialGradient on every larger shape, and with softly transparent shapes for light and shadow; feGaussianBlur only for glows and mist. Build bodies from smooth curved paths, not from circles and rectangles. Most detail goes to the face, above all the eyes, with a small white light in each.
No words in the picture unless they are asked for. No script, no image, no links, no style sheets, no fonts, no animation. At most about 4000 characters: it has to be there in a quarter of a minute, so choose the 20 to 28 shapes that count, short numbers without decimals, no comments, and begin at once.`;

/** The SVG out of an answer, or null: complete, and with nothing in it that could load or run something. */
export function svgOf(answer) {
  const t = String(answer ?? ""), a = t.indexOf("<svg"), z = t.lastIndexOf("</svg>");
  if (a < 0 || z < a) return null;
  const s = t.slice(a, z + 6);
  return s.length > 400 && !/<(?:script|image|foreignObject|iframe|use[^>]+href="(?!#))|\son\w+=|<!ENTITY|@import/i.test(s) ? s : null;
}

/** The picture that was thought up, as the board takes it, or null. */
export async function design(rt, subject, { signal } = {}) {
  if (!rt.designer) return null;
  const t0 = Date.now(), svg = svgOf(await rt.designer.ask(`Draw ${subject}.`, "", [], { signal }).catch((e) => { rt.log?.(`drawing: no design: ${e.message}`); return ""; }));
  rt.log?.(`drawing: ${svg ? `thought up in ${Date.now() - t0} ms, ${svg.length} characters` : `nothing thought up after ${Date.now() - t0} ms`}`);
  return svg ? { bytes: Buffer.from(svg), picture: { url: `design:${subject}`, from: "Jarvis", title: subject, own: true } } : null;
}

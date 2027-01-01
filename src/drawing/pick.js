// The one look at the pictures that were found: Claude sees small copies of the best ones and names the one to draw after, or none. The Mac's own
// recognition (Look.swift) knows a tiger, but not whether it walks, whether it is night, or whether the drawing would be a good one.
export const PICK_MS = 8000, PICK_MOST = 8;

export const PICK_PROMPT = `You choose the picture an artist will draw after. You get what was asked for and some numbered pictures with their titles. Judge each picture itself:
1. It shows the very thing that was asked for. Another animal, person or object is always wrong, and so is a picture without the second thing the request is about: "a cat riding a skateboard" needs the cat on the skateboard. Who a named person is, take from the title.
2. The action, the place, the light and the number of things fit the request.
3. Nobody and nothing else stands out: no other people, no second animal, unless asked for.
4. The thing is large, sharp, whole and easy to see, and the picture is beautiful.
5. No blood or wounds, no lettering, frame, collage, map, stamp or book page. Of a being, a thing or a place that does exist, a real photograph always goes before a painting, a watercolour, an illustration or a computer picture, unless one of these was asked for. Everyday words mean the real thing, also when a book, a film or a song happens to have that very name: for "a wolf in the snow" a page of the children's book "Wolf in the Snow" is wrong, however well its title fits. For a being or thing that does not exist, a statue, sculpture, film model, painting or illustration of it is right and welcome, also an old one, as long as the being itself is whole, large and plain to see at the first look; only a picture where it lies hurt or dead, is cut off or hides among other things is not taken.
6. When a painting or another work of art is asked for by its name ("Starry Night", "the Mona Lisa"), the work itself is the right picture: all of it, seen straight on, with as little around it as possible. Its frame is no reason to refuse; a copy on a mug or a shirt, a parody, or a room in which it only hangs somewhere is not taken.
7. For a figure, a thing or a place from a film, a series, a game, a comic or a book, a still from it, its official artwork or a faithful model of it is right and welcome. A small logo of the film or game itself in a corner does not matter; a poster full of lettering, or a page with several pictures, is not taken.
8. The request was spoken and may be misheard. When its words name no known thing, or sound like the name of a famous work, figure or thing ("starry knight" for the painting The Starry Night, "a msrek" for Shrek), judge the pictures against what was meant and write that name after the number: "3 Shrek", or "0 The Starry Night" when none shows it. Do this only when you are sure of what was meant.
Take the best one that shows the right thing; a place or light that is a little different is no reason to refuse. When one picture shows the action or the light that was asked for and another does not, the first one wins. A picture that breaks rule 1, 3 or 5 is never taken, and neither is one with a watermark: the name of a picture agency (iStock, Getty Images, Shutterstock, Alamy and the like), a web address, a photographer's name or a credit laid over it, also a faint, small or repeated one.
Answer with its number alone, or with 0 when none shows the right thing; only after rule 8 the name follows the number.`;
/** What was meant by a misheard request, as the one who looked wrote it after the number. */
const meantBy = (answer) => { const m = /^\D*\d+[\s.:,-]+["“']?([A-Za-z][^"”\n]{1,58}?)["”'.]*\s*$/.exec(String(answer ?? "")); return m ? m[1].trim() : null; };

/** The place in the list of the picture to take, -1 for "none of them", or null when nobody could look in time. */
export async function pick(rt, subject, list, small, heard = {}) {
  if (!rt?.picker) return null;
  const seen = list.map((p, i) => ({ p, i, b: small[i] })).filter((x) => x.b).slice(0, PICK_MOST);
  if (!seen.length) return null;
  const t0 = Date.now(), titles = seen.map((x, n) => `${n + 1}: ${String(x.p.title).slice(0, 90)}`).join("\n");
  const pictures = seen.map((x) => ({ mimeType: x.b[0] === 0x89 ? "image/png" : "image/jpeg", data: x.b.toString("base64") }));
  const answer = await rt.picker.ask(`Draw ${subject}. Which picture?`, titles, pictures).catch(() => null), n = /\d+/.exec(answer ?? "")?.[0];
  rt.log?.(`drawing: looked at ${seen.length} pictures in ${Date.now() - t0} ms: ${n ?? "no answer"}`);
  if (n === undefined) return null;
  const meant = meantBy(answer);
  if (meant && meant.toLowerCase() !== String(subject).toLowerCase()) { heard.meant = meant; rt.log?.(`drawing: “${subject}” was meant as “${meant}”`); }
  return Number(n) === 0 ? -1 : seen[Number(n) - 1]?.i ?? null;
}

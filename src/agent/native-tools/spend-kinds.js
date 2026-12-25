// What an amount was plainly spent on, from its own name: "dinner" is food and "train" is travel, whatever a small model calls it.
// Only everyday words that mean one thing; anything else is "" and the model's own word stands.
const KINDS = {
  travel: "train ferry flight flights plane airfare airline taxi cab uber bus metro tram subway coach parking petrol fuel toll tolls eurostar",
  food: "breakfast brunch lunch dinner supper restaurant cafe café coffee groceries supermarket bakery pizza takeaway snacks meal meals",
  accommodation: "hotel hostel airbnb",
  rent: "rent",
};
// How people ask for a kind.
const ASKED = { travel: "travel travelling traveling transport transportation tickets fares", food: "food eating meals meal groceries", accommodation: "accommodation lodging hotel hotels", rent: "rent" };
const words = (s) => String(s ?? "").toLowerCase().match(/\p{L}+/gu) ?? [];
const lookup = (table, s) => { const hits = Object.keys(table).filter((k) => words(s).some((w) => table[k].split(" ").includes(w))); return hits.length === 1 ? hits[0] : ""; };

/** The kind `what` plainly is, or "" when its name does not say. */
export const plainKind = (what) => lookup(KINDS, what);

/** Whether an item is plainly something else than the kind asked for. Hotels stay in "travel": people count them there. */
export function plainlyOther(what, want) {
  const is = plainKind(what), asked = lookup(ASKED, want);
  return !!is && !!asked && is !== asked && !(asked === "travel" && is === "accommodation");
}

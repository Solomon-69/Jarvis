/**
 * What to do so that the slides `was` become `now` (marks of what is on them): [{ after, drop, take }], from the last place to the first, so that the
 * numbers of the places before stay right. after: the slide the new ones come behind; drop: so many slides up to there go; take: numbers in the new file.
 */
export function plan(was, now) {
  const same = Array.from({ length: was.length + 1 }, () => new Array(now.length + 1).fill(0));
  for (let i = was.length - 1; i >= 0; i--) for (let j = now.length - 1; j >= 0; j--) same[i][j] = was[i] === now[j] ? same[i + 1][j + 1] + 1 : Math.max(same[i + 1][j], same[i][j + 1]);
  const steps = [], alike = (i, j) => i < was.length && j < now.length && was[i] === now[j];
  for (let i = 0, j = 0; i < was.length || j < now.length;) {
    if (alike(i, j)) { i++; j++; continue; }
    const a = i, b = j;
    while ((i < was.length || j < now.length) && !alike(i, j)) { if (j >= now.length || (i < was.length && same[i + 1][j] >= same[i][j + 1])) i++; else j++; }
    // Nothing can come in before the first slide: that one is brought in once more, behind the new ones, and the old one goes.
    if (i === 0) { i++; j++; }
    steps.push({ after: i, drop: i - a, take: Array.from({ length: j - b }, (_, k) => b + k + 1) });
  }
  return steps.reverse();
}

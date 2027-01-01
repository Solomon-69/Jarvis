// See style.h. First the picture is changed as a whole (melted, flattened, other colours), then a ground is painted the usual way, and over it lie
// the marks of the manner: each takes the picture's colour where it lies and runs the way the manner wants. Eyes and mouths come last and finest.
#include "style.h"
#include "strokes.h"
#include <algorithm>
#include <cmath>
#include <random>
using namespace painter; using std::max; using std::min; using std::vector;

namespace {
constexpr float GROUND = .14f, LINES = .12f, FACES = .07f; // shares of all strokes: under the marks, round the forms, and the places people look at
constexpr float FIELD = 120, TURN = 2.4f; // how large the whirls are, in points, and how far they turn
constexpr float DARK[3] = { .22f, .48f, .7f }, CROSS[3] = { 0, .9f, -.8f }; // hatching: from how dark on each layer lies, and how it is turned
constexpr float SAME = .16f;             // how far the shade may change along one line
constexpr float RUBBED = .5f;            // how dark the shades under the hatching are
constexpr float SHARE[3] = { .3f, .4f, .3f }; // of the three colours in an edge
constexpr float FULL = .95f;             // from here on the lines are leads: thick, and round every piece
constexpr float FAINT = 9;             // from how strong an edge on there is a line

float lum(const float *c) { return .3f * c[0] + .59f * c[1] + .11f * c[2]; }

/// Small things melt together while edges stay: each place takes the calmest of its four quarters.
void melt(vector<float> &p, int W, int H, int r) {
  const int R = W + 1; vector<double> S[3], Q(R * (H + 1)); for (auto &s : S) s.assign(R * (H + 1), 0);
  for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) {
    const int o = (y + 1) * R + x + 1; const float *c = &p[(y * W + x) * 3]; const double l = lum(c);
    for (int k = 0; k < 3; k++) S[k][o] = c[k] + S[k][o - 1] + S[k][o - R] - S[k][o - R - 1];
    Q[o] = l * l + Q[o - 1] + Q[o - R] - Q[o - R - 1];
  }
  for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) {
    double best = 1e30; float to[3] = { 0, 0, 0 };
    for (int q = 0; q < 4; q++) {
      const int a = max(0, q & 1 ? x : x - r), b = min(W, (q & 1 ? x + r : x) + 1), c = max(0, q & 2 ? y : y - r), d = min(H, (q & 2 ? y + r : y) + 1); const double n = (b - a) * (d - c);
      auto mean = [&](vector<double> &t) { return (t[d * R + b] - t[c * R + b] - t[d * R + a] + t[c * R + a]) / n; };
      const float m[3] = { (float)mean(S[0]), (float)mean(S[1]), (float)mean(S[2]) }; const double l = lum(m), var = mean(Q) - l * l;
      if (var < best) { best = var; std::copy(m, m + 3, to); }
    }
    std::copy(to, to + 3, &p[(y * W + x) * 3]);
  }
}
/// Evenly blurred, three times over a square: close to a bell.
void blur(vector<float> &v, int W, int H, int r) {
  vector<float> t(v.size());
  for (int turn = 0; turn < 3; turn++) {
    for (int y = 0; y < H; y++) { double s = 0; for (int x = -r; x < W; x++) { if (x + r < W) s += v[y * W + x + r]; if (x - r - 1 >= 0) s -= v[y * W + x - r - 1]; if (x >= 0) t[y * W + x] = s / (min(W - 1, x + r) - max(0, x - r) + 1); } }
    for (int x = 0; x < W; x++) { double s = 0; for (int y = -r; y < H; y++) { if (y + r < H) s += t[(y + r) * W + x]; if (y - r - 1 >= 0) s -= t[(y - r - 1) * W + x]; if (y >= 0) v[y * W + x] = s / (min(H - 1, y + r) - max(0, y - r) + 1); } }
  }
}

struct Work {
  const int W, H, N; const PainterStyle &style; vector<float> want, cur; vector<unsigned char> eyes; vector<PainterStroke> out; float handX = 0, handY = 0; int inks = 0, done = 0, total; std::mt19937 g{ 11 };
  int (*give)(void *, const PainterStroke *, int); void *context; const uint8_t *face = nullptr; // the places people look at, if the lines are to be finer there
  float U(float a, float b) { return a + (b - a) * (g() / 4294967296.f); }

  /// The colours and the light the manner has.
  void recolour() {
    const vector<float> sharp = face ? want : vector<float>();
    if (style.smooth > 0) melt(want, W, H, 2 + (int)lroundf(style.smooth * 10));
    if (face) { vector<float> near = sharp; melt(near, W, H, 1); for (int i = 0; i < N; i++) for (int k = 0; k < 3; k++) want[i * 3 + k] += face[i] / 255.f * (near[i * 3 + k] - want[i * 3 + k]); }
    const float pull = clip(style.pull, 0, 1);
    for (int i = 0; i < N; i++) {
      float *c = &want[i * 3]; float l = lum(c);
      const float to = clip(128 + (l * style.bright - 128) * style.contrast, 0, 255);
      for (int k = 0; k < 3; k++) c[k] = clip(to + (c[k] - l) * style.colourful, 0, 255);
      if (style.palettes > 0 && pull > 0) { // softly between the nearest ones, by their colour more than by their light, so that light and shade stay
        float a[3] = { 0, 0, 0 }, n = 0; const float now = lum(c); float w[10], far = 1e30f; const int P = min(10, (int)style.palettes);
        for (int q = 0; q < P; q++) { const float p[3] = { (float)(style.palette[q] >> 16), (float)(style.palette[q] >> 8 & 255), (float)(style.palette[q] & 255) }; const float d = lum(p) - now; float e = 1.5f * d * d; for (int k = 0; k < 3; k++) { const float u = (p[k] - lum(p)) - (c[k] - now); e += u * u; } w[q] = e; far = min(far, e); }
        for (int q = 0; q < P; q++) { const float v = expf(-(w[q] - far) / 900); n += v; a[0] += v * (style.palette[q] >> 16); a[1] += v * (style.palette[q] >> 8 & 255); a[2] += v * (style.palette[q] & 255); }
        for (int k = 0; k < 3; k++) a[k] /= n;
        const float light = (now - lum(a)) * .5f; for (int k = 0; k < 3; k++) c[k] = clip(c[k] + pull * (a[k] + light - c[k]), 0, 255);
      }
    }
    if (style.steps > 1) {
      vector<float> one(N); for (int k = 0; k < 3; k++) { for (int i = 0; i < N; i++) one[i] = want[i * 3 + k]; blur(one, W, H, 2); for (int i = 0; i < N; i++) want[i * 3 + k] = one[i]; }
      for (int i = 0; i < N; i++) { float *c = &want[i * 3]; const float now = lum(c), s = 255.f / style.steps, at = (floorf(min(254.f, now) / s) + .5f) * s; for (int k = 0; k < 3; k++) c[k] = clip(c[k] + at - now, 0, 255); }
      melt(want, W, H, 5); // single specks at the borders of the steps go to the area round them
    }
  }

  vector<float> way, edge; // the direction at each place, and how strong an edge is there
  void directions() {
    vector<float> l(N), a(N), b(N); way.resize(N); edge.assign(N, 0);
    for (int i = 0; i < N; i++) l[i] = lum(&want[i * 3]);
    blur(l, W, H, 1);
    for (int y = 1; y < H - 1; y++) for (int x = 1; x < W - 1; x++) { const int i = y * W + x; const float u = l[i + 1] - l[i - 1], v = l[i + W] - l[i - W]; a[i] = u * u - v * v; b[i] = 2 * u * v; edge[i] = hypotf(u, v); }
    vector<float> fa = a, fb = b; blur(a, W, H, 4); blur(b, W, H, 4); blur(fa, W, H, 24); blur(fb, W, H, 24); // near the forms their own way, far from them what is around
    const int cw = W / FIELD + 3, ch = H / FIELD + 3; vector<float> hill(cw * ch); for (auto &h : hill) h = U(-1, 1);
    auto height = [&](float x, float y) { x /= FIELD; y /= FIELD; const int i = x, j = y; float u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return (hill[j * cw + i] * (1 - u) + hill[j * cw + i + 1] * u) * (1 - v) + (hill[(j + 1) * cw + i] * (1 - u) + hill[(j + 1) * cw + i + 1] * u) * v; };
    const float fixed = 2 * style.angle * M_PI / 180;
    for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) {
      const int i = y * W + x; const float n = hypotf(a[i], b[i]), far = hypotf(fa[i], fb[i]), clear = n / (n + 250), some = far / (far + 60);
      float p = style.form * (3 * clear * a[i] / (n + 1e-3f) + .6f * some * fa[i] / (far + 1e-3f)), q = style.form * (3 * clear * b[i] / (n + 1e-3f) + .6f * some * fb[i] / (far + 1e-3f)); // across the forms; turned round below
      p = -p; q = -q;
      if (style.swirl > 0) { const float t = 2 * TURN * height(x, y); p += style.swirl * 1.6f * cosf(t); q += style.swirl * 1.6f * sinf(t); }
      p += style.straight * 1.6f * cosf(fixed); q += style.straight * 1.6f * sinf(fixed);
      way[i] = .5f * atan2f(q, p);
    }
  }

  bool hand() { const int now = give(context, out.data(), (int)out.size()); out.clear(); if (now >= 0) total = now; return now >= 0; }
  void put(const Stroke &s, int layer) {
    vector<Cell> px; cover(s, 1, W, H, px, nullptr); for (auto &q : px) for (int c = 0; c < 3; c++) cur[q.i * 3 + c] += q.a * (s.c[c] - cur[q.i * 3 + c]);
    out.push_back(told(s, layer)); done++;
  }
  /// What was found for one layer, few colours for all of it. Every mark stays: none is judged by how much nearer it brings the picture.
  bool lay(vector<Stroke> &kept, int colours, int layer) {
    if (kept.empty()) return true;
    for (auto &s : kept) s.gain = -1e30;
    const Map m{ W, H, want, cur, vector<float>(N, 1), vector<float>(N, 1), {} };
    for (auto &ink : inksFor(kept, colours, 1, m)) { inks++; near(ink, handX, handY); for (auto &s : ink) { s.ink = inks; s.gain = 1; put(s, layer); } }
    return hand();
  }
  /// The usual way of painting, down to strokes of the size `to`.
  bool paint(const vector<float> &what, const uint8_t *focus, const uint8_t *where, int strokes, int layers, int colours, float from, float to, int layer) {
    struct Ear { Work *w; int layer, base, first; } ear{ this, layer, inks + 1, strokes }; vector<uint8_t> rgb(N * 3), board(N * 3);
    for (int i = 0; i < N * 3; i++) { rgb[i] = clip(roundf(what[i]), 0, 255); board[i] = clip(roundf(cur[i]), 0, 255); }
    bool on = true; struct Both { Ear *e; bool *on; } both{ &ear, &on }; vector<uint8_t> after(N * 3);
    painter_change(rgb.data(), focus, nullptr, done ? board.data() : nullptr, where, W, H, strokes, layers, colours, from, to, [](void *me, const PainterStroke *s, int n) {
      auto &b = *(Both *)me; Work &w = *b.e->w; vector<PainterStroke> all(s, s + n); int top = w.inks;
      for (auto &q : all) { q.ink += b.e->base; q.layer = b.e->layer; top = max(top, (int)q.ink); }
      w.inks = top; w.done += n; const int now = w.give(w.context, all.data(), n); if (now < 0) { *b.on = false; return -1; } w.total = now; return b.e->first;
    }, &both, after.data());
    for (int i = 0; i < N * 3; i++) cur[i] = after[i];
    return on;
  }

  void colourOf(Stroke &s, const vector<Cell> &px) {
    double a[3] = { 0, 0, 0 }, n = 0; for (auto &q : px) { n += q.a; for (int c = 0; c < 3; c++) a[c] += q.a * want[q.i * 3 + c]; }
    const float light = U(-1, 1) * style.vary * 46, warm = U(-1, 1) * style.vary * 30;
    for (int c = 0; c < 3; c++) s.c[c] = clip(a[c] / n + light + (c == 0 ? warm : c == 2 ? -warm : 0), 0, 255);
  }

  /// One layer of marks. `most`: how many. `fine`: 0 for the first layer, all over the picture; then only where there is more to show.
  vector<Stroke> marks(int most, float wide, int turn, const vector<float> &busy, bool faces = false) {
    const bool fine = turn > 0 && style.mark != 'h';
    vector<Stroke> kept; vector<unsigned char> used(N, 0); vector<Cell> px; vector<double> sum;
    if (fine) { sum.resize(N); double t = 0; for (int i = 0; i < N; i++) { double e = 0; for (int c = 0; c < 3; c++) { const double d = want[i * 3 + c] - cur[i * 3 + c]; e += d * d; } t += e * busy[i]; sum[i] = t; } if (t <= 0) return kept; }
    const bool line = style.mark == 'd' || style.mark == 'h'; const float spare = style.mark == 'h' ? 3.2f - 1.6f * clip(style.cover, 0, 1) : 1.25f - .6f * clip(style.cover, 0, 1);
    for (int tries = 0; tries < most * (faces ? 200 : 14) && (int)kept.size() < most; tries++) {
      const int i = fine ? min<int>(N - 1, std::lower_bound(sum.begin(), sum.end(), U(0, 1) * sum.back()) - sum.begin()) : min(N - 1, (int)(U(0, 1) * N)); if (used[i] || (faces && !face[i])) continue;
      const float x = i % W + .5f, y = i / W + .5f; Stroke s; s.op = 1; s.wide = 0;
      if (line) {
        float t = way[i] + U(-.12f, .12f); float dark = 0; if (style.mark == 'h') { dark = 1 - lum(&want[i * 3]) / 255; if (dark < DARK[turn] + U(-.07f, .07f) - (faces ? .06f : 0)) continue; t += CROSS[turn]; }
        const float l = style.mark == 'h' ? (7 + 22 * style.length) * U(.7f, 1.3f) * (face && face[i] ? .5f : 1) : wide * (1.5f + 5 * style.length) * U(.7f, 1.3f) * (1 - .45f * min(1.f, busy[i])) + 1.5f;
        auto far = [&](float to) { // a hatching line ends where its shade ends
          if (style.mark != 'h') return l;
          for (float k = 2; k < l; k += 1.5f) { const int u = x + to * cosf(t) * k, v = y + to * sinf(t) * k; if (u < 0 || v < 0 || u >= W || v >= H) return k; const float d = 1 - lum(&want[(v * W + u) * 3]) / 255; if (d < DARK[turn] - .05f || fabsf(d - dark) > (face && face[i] ? SAME * .5f : SAME)) return k - 1; }
          return l;
        };
        const float back = far(-1), on = far(1);
        s.kind = 'l'; s.wide = wide; s.x0 = x - cosf(t) * back; s.y0 = y - sinf(t) * back; s.x1 = x + cosf(t) * on; s.y1 = y + sinf(t) * on; const float r = wide * .5f;
        s.x0 = clip(s.x0, r, W - r); s.x1 = clip(s.x1, r, W - r); s.y0 = clip(s.y0, r, H - r); s.y1 = clip(s.y1, r, H - r); if (hypotf(s.x1 - s.x0, s.y1 - s.y0) < 3) continue;
      } else if (style.mark == 'o') { const float r = wide * U(.8f, 1.15f) * .5f; s.kind = 'e'; s.x0 = x - r; s.x1 = x + r; s.y0 = y - r; s.y1 = y + r; }
      else { const float a = wide * U(.6f, 1.6f) * .5f, b = wide * U(.6f, 1.6f) * .5f; s.kind = 'r'; s.x0 = max(0.f, roundf(x - a)); s.x1 = min((float)W, roundf(x + a)); s.y0 = max(0.f, roundf(y - b)); s.y1 = min((float)H, roundf(y + b)); }
      if (!cover(s, 1, W, H, px, used.data())) continue;
      colourOf(s, px); s.area = px.size(); if (style.mark == 'h') { for (int c = 0; c < 3; c++) s.c[c] = clip(s.c[c] * ((faces ? .5f : .3f) + .35f * s.c[c] / 255), 0, 255); }
      Stroke core = s; if (line) core.wide *= spare; else { const float cx = (s.x0 + s.x1) / 2, cy = (s.y0 + s.y1) / 2; core.x0 = cx + (s.x0 - cx) * spare; core.x1 = cx + (s.x1 - cx) * spare; core.y0 = cy + (s.y0 - cy) * spare; core.y1 = cy + (s.y1 - cy) * spare; }
      if (!cover(core, 1, W, H, px, nullptr)) cover(s, 1, W, H, px, nullptr); for (auto &q : px) if (q.a > .3f) used[q.i] = 1;
      kept.push_back(s);
    }
    return kept;
  }

  /// Lines round the forms, the strongest edges first, each as long as the edge runs straight.
  vector<Stroke> outlines(int most) {
    vector<Stroke> kept; vector<int> at; vector<unsigned char> used(N, 0); vector<Cell> px; const float from = FAINT + 26 * (1 - style.outline);
    for (int y = 2; y < H - 2; y++) for (int x = 2; x < W - 2; x++) { const int i = y * W + x; const float c = cosf(edgeWay[i]), s = sinf(edgeWay[i]); const int u = lroundf(-s), v = lroundf(c); if (edge[i] > from && edge[i] >= edge[i + v * W + u] && edge[i] >= edge[i - v * W - u]) at.push_back(i); }
    auto weight = [&](int i) { return edge[i] * (face && face[i] ? 2.5f : 1); };
    std::stable_sort(at.begin(), at.end(), [&](int a, int b) { return weight(a) > weight(b); });
    const float ink[3] = { (float)(style.ink >> 16), (float)(style.ink >> 8 & 255), (float)(style.ink & 255) };
    for (int i : at) {
      if ((int)kept.size() >= most) break; if (used[i]) continue;
      auto reach = [&](float dir) { float x = i % W, y = i / W; const float t = edgeWay[i]; for (int k = 0; k < 26; k++) { const float nx = x + dir * cosf(t), ny = y + dir * sinf(t); const int j = (int)clip(roundf(ny), 0, H - 1) * W + (int)clip(roundf(nx), 0, W - 1); float turn = fabsf(edgeWay[j] - t); turn = min(turn, (float)M_PI - turn); if (edge[j] < from * .6f || turn > .3f) break; x = nx; y = ny; } return std::make_pair(x + .5f, y + .5f); };
      const auto a = reach(-1), b = reach(1); if (hypotf(a.first - b.first, a.second - b.second) < 5) continue;
      Stroke s; s.kind = 'l'; s.op = 1; s.wide = PEN * (style.outline > FULL ? edge[i] > 60 ? 4 : 2 : style.outline > .7f && edge[i] > 60 ? 2 : 1); const float r = s.wide / 2; s.x0 = clip(a.first, r, W - r); s.y0 = clip(a.second, r, H - r); s.x1 = clip(b.first, r, W - r); s.y1 = clip(b.second, r, H - r);
      if (!cover(s, 1, W, H, px, nullptr)) continue; s.area = px.size(); for (int c = 0; c < 3; c++) s.c[c] = clip(ink[c] + .15f * want[i * 3 + c], 0, 255);
      // Free again just before both ends, so that the next line joins this one.
      Stroke wide = s; wide.wide = s.wide + 5; const float len = hypotf(s.x1 - s.x0, s.y1 - s.y0), cut = min(wide.wide / 2, len * .45f) / len, du = (s.x1 - s.x0) * cut, dv = (s.y1 - s.y0) * cut; wide.x0 += du; wide.x1 -= du; wide.y0 += dv; wide.y1 -= dv; vector<Cell> round; if (cover(wide, 1, W, H, round, nullptr)) for (auto &q : round) used[q.i] = 1; for (auto &q : px) used[q.i] = 1;
      kept.push_back(s);
    }
    return kept;
  }
  vector<float> edgeWay;
  void edges() { // the way of each edge itself, whatever way the marks run
    // By colour, not by light alone: red beside green of the same light is an edge too.
    vector<float> l(N), a(N), b(N), all(N); edgeWay.resize(N);
    for (int k = 0; k < 3; k++) {
      for (int i = 0; i < N; i++) l[i] = want[i * 3 + k]; blur(l, W, H, 1);
      for (int y = 1; y < H - 1; y++) for (int x = 1; x < W - 1; x++) { const int i = y * W + x; const float u = l[i + 1] - l[i - 1], v = l[i + W] - l[i - W]; a[i] += SHARE[k] * (u * u - v * v); b[i] += SHARE[k] * 2 * u * v; all[i] += SHARE[k] * (u * u + v * v); }
    }
    for (int i = 0; i < N; i++) edge[i] = sqrtf(all[i]);
    blur(a, W, H, 1); blur(b, W, H, 1); for (int i = 0; i < N; i++) edgeWay[i] = .5f * atan2f(-b[i], -a[i]);
  }
};
}

void painter_style(const uint8_t *rgb, const uint8_t *focus, const uint8_t *last, int W, int H, const PainterStyle *style, int total, int colours, int (*give)(void *, const PainterStroke *, int), void *context, uint8_t *result) {
  const int N = W * H; Work w{ W, H, N, *style, vector<float>(rgb, rgb + N * 3), vector<float>(N * 3, 255) }; w.total = total; w.give = give; w.context = context; if (style->mark == 'h') w.face = last;
  w.recolour(); w.directions(); w.edges();
  vector<float> light(N), calm(N), busy(N); for (int i = 0; i < N; i++) light[i] = lum(&w.want[i * 3]);
  weights(light, nullptr, W, H, calm); for (int i = 0; i < N; i++) busy[i] = clip((1 - calm[i]) * .7f + (focus ? focus[i] / 255.f * .6f : 0), .03f, 1);
  const bool lined = style->outline > .05f, smooth = style->mark == 's'; const float lines = lined ? LINES * (.5f + style->outline) * (style->outline > FULL ? 1.6f : 1) : 0, faces = last ? FACES : 0;
  auto finish = [&] { if (result) for (int i = 0; i < N * 3; i++) result[i] = clip(roundf(w.cur[i]), 0, 255); };
  vector<float> smudged; // under the hatching the shades lie softly, as chalk that was rubbed
  if (style->mark == 'h') {
    const float paper[3] = { (float)(style->paper >> 16), (float)(style->paper >> 8 & 255), (float)(style->paper & 255) }; smudged = w.want; melt(smudged, W, H, 4);
    for (int i = 0; i < N; i++) { const float l = lum(&smudged[i * 3]), part = RUBBED * clip((235 - l) / 235, 0, 1); for (int c = 0; c < 3; c++) smudged[i * 3 + c] = paper[c] + part * (smudged[i * 3 + c] * .4f - paper[c]); }
    Stroke s{ 'r', 0, 0, (float)W, (float)H, 0, 1 }; s.c[0] = style->paper >> 16; s.c[1] = style->paper >> 8 & 255; s.c[2] = style->paper & 255; s.gain = 1; s.ink = 0; w.put(s, 0); if (!w.hand() || !w.paint(smudged, focus, nullptr, total * GROUND * 1.5f, 6, colours / 3, 260, 20, 1)) return;
    if (last && !w.paint(smudged, focus, last, total * faces, 3, 24, 14, 3.6f, 1)) return; // a face gets its finer shades before the lines, which then lie over it as everywhere
  } else if (!w.paint(w.want, focus, nullptr, total * (smooth ? 1 - lines - faces : GROUND), smooth ? 10 : 5, smooth ? colours : colours / 2, 260, smooth ? 5 : 34, 1)) return;
  if (!smooth) {
    // Coarse marks all over, then finer ones where they are missed. How large they are follows from how many there is time for as well.
    const float size = clip(style->size, 0, 1); float wide[3]; const bool pen = style->mark == 'd' || style->mark == 'h';
    if (pen) { const int top = size > .5f ? 2 : size > .15f ? 1 : 0; for (int k = 0; k < 3; k++) wide[k] = PEN * (style->mark == 'h' ? size > .7f && k == 2 ? 2 : 1 : 1 << max(0, top - k)); }
    else { const float big = style->mark == 'o' ? 7 + 11 * size : 14 + 50 * size; for (int k = 0; k < 3; k++) wide[k] = big * powf(.6f, k); }
    const float share[3] = { .56f, .28f, .16f };
    for (int k = 0; k < 3; k++) { const int most = max(0., (w.total * (1. - lines - (w.face ? 4 : 1) * faces - GROUND)) * share[k]); auto kept = w.marks(most, wide[k], k, busy); if (!w.lay(kept, colours, 2 + k)) return; }
  }
  if (w.face) for (int k = 0; k < 3; k++) { auto kept = w.marks(w.total * faces, PEN, k, busy, true); if (!w.lay(kept, colours / 2, 6)) return; } // once more there, closer together
  if (last && style->mark != 'h' && !w.paint(w.want, focus, last, w.total * faces, 3, 24, 14, 3.6f, 6)) return;
  if (lined) { auto kept = w.outlines(w.total * lines); if (!w.lay(kept, 10, 7)) return; }
  finish();
}

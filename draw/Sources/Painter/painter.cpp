// See painter.h. One cell is one point on the board. Strokes of one layer never touch each other, so a layer can be drawn colour by colour in any
// order. The numbers here were chosen by drawing tigers, skies and faces and keeping what came out nearest to the photo (30 Dec 2026).
#include "painter.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <map>
#include <random>
#include <thread>
#include <vector>
using std::array; using std::max; using std::min; using std::vector;

namespace {
constexpr float PEN = 1.57f;           // the thin pen of the board, in points; medium and bold are two and four times as wide
constexpr float BIGGEST = 260, SMALLEST = 5, GROWTH = 1.35f; // size of the first and the last layer's strokes; each layer has more of them
constexpr float FINEST = 5, ENDING = .35f; // the places that come at the very end: size of the strokes, and their share of a layer
constexpr float SOFT = .35f;           // how many strokes begin half see-through, for gradients
constexpr float KEEP = .2f;            // a stroke whose shared colour brings less than this part of what its own would is left out
constexpr float LOOK = 5;              // how much more a place counts that people look at
constexpr float FORMS = 60;             // strokes larger than this lay out the picture like a painter does: soft round areas, no thin lines yet
constexpr float SOFTER = .6f;          // how many of those begin half see-through
constexpr float ROUND = .8f;           // how many strokes are ellipses for sure where the picture runs no way
constexpr float VAGUE = .25f;          // from how clear a direction on there are pen lines
constexpr float EDGE = 4;              // how much an edge counts against a stroke where the picture has none
constexpr int GLAZES = 6;
constexpr int TRIES = 5, STARTS = 28, POLISH = 100, ROUNDS = 8;

struct Stroke { char kind; float x0, y0, x1, y1, wide, op, c[3]; int ink; double gain, area; };
struct Cell { int i; float a; };
struct Map { int w, h; vector<float> want, cur, weight, calm; vector<unsigned char> used; };
float clip(float v, float a, float b) { return v < a ? a : v > b ? b : v; }
double apart(const float *a, const array<double, 3> &b) { double e = 0; for (int c = 0; c < 3; c++) { double d = a[c] - b[c]; e += d * d; } return e; }

/// How much of each cell the stroke covers, at a scale of z points a cell; false when it leaves the picture or runs into another.
bool cover(const Stroke &s, float z, int w, int h, vector<Cell> &out, const unsigned char *used) {
  out.clear();
  const float ax = s.x0 / z, ay = s.y0 / z, bx = s.x1 / z, by = s.y1 / z, r = s.wide * .5f / z; const bool line = s.kind == 'l';
  float X0 = min(ax, bx), X1 = max(ax, bx), Y0 = min(ay, by), Y1 = max(ay, by);
  if (line) { X0 -= r; X1 += r; Y0 -= r; Y1 += r; }
  const float e = line ? .01f : 0;
  if (X0 < -e || Y0 < -e || X1 > w + e || Y1 > h + e) return false;
  const int x0 = max(0, (int)floorf(X0)), x1 = min(w - 1, (int)ceilf(X1)), y0 = max(0, (int)floorf(Y0)), y1 = min(h - 1, (int)ceilf(Y1));
  const float dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy, cx = (X0 + X1) * .5f, cy = (Y0 + Y1) * .5f, rx = (X1 - X0) * .5f, ry = (Y1 - Y0) * .5f;
  if (!line && (rx < .4f || ry < .4f)) return false;
  for (int y = y0; y <= y1; y++) for (int x = x0; x <= x1; x++) {
    const float px = x + .5f, py = y + .5f; float a;
    if (s.kind == 'r') a = max(0.f, min(X1, x + 1.f) - max(X0, (float)x)) * max(0.f, min(Y1, y + 1.f) - max(Y0, (float)y));
    else if (s.kind == 'e') { const float u = (px - cx) / rx, v = (py - cy) / ry, q = sqrtf(u * u + v * v), g = q < 1e-4f ? 1 : sqrtf(u * u / (rx * rx) + v * v / (ry * ry)) / q; a = clip(.5f + (1 - q) / max(g, 1e-4f), 0, 1); }
    else { const float t = len > 0 ? clip(((px - ax) * dx + (py - ay) * dy) / len, 0, 1) : 0, u = px - ax - t * dx, v = py - ay - t * dy, d = sqrtf(u * u + v * v); a = r >= .5f ? clip(.5f + r - d, 0, 1) : clip(1 - d, 0, 1) * 2 * r; }
    if (a < .02f) continue;
    const int i = y * w + x;
    if (used && used[i] && a > .15f) return false;
    out.push_back({ i, a * s.op });
  }
  return !out.empty();
}

/// Gives the stroke the colour that fits best and says how much nearer the board comes to the picture by it.
double judge(Stroke &s, float z, const Map &m, vector<Cell> &px) {
  if (!cover(s, z, m.w, m.h, px, m.used.data())) return s.gain = -1;
  double A = 0, B[3] = { 0, 0, 0 }, E = 0; const float *W = m.want.data(), *C = m.cur.data();
  for (auto &q : px) { const float w = m.weight[q.i], a = q.a; A += w * a * a; for (int c = 0; c < 3; c++) { const float d = W[q.i * 3 + c] - C[q.i * 3 + c], r = d + a * C[q.i * 3 + c]; B[c] += w * a * r; E += w * (d * d - r * r); } }
  double e = 0; for (int c = 0; c < 3; c++) { s.c[c] = clip(B[c] / A, 0, 255); e += A * s.c[c] * s.c[c] - 2 * B[c] * s.c[c]; }
  s.area = A; double k = 0, n = 0, u[3] = { 0, 0, 0 }, d = 0;
  for (auto &q : px) { k += m.calm[q.i] * q.a; n += q.a; for (int c = 0; c < 3; c++) u[c] += C[q.i * 3 + c] * q.a; }
  for (int c = 0; c < 3; c++) d += (s.c[c] - u[c] / n) * (s.c[c] - u[c] / n);
  const float w = fabsf(s.x1 - s.x0), h = fabsf(s.y1 - s.y0), round = s.kind == 'l' ? 2 * hypotf(w, h) : (s.kind == 'e' ? 1.57f : 2) * (w + h);
  return s.gain = (E - e) * z * z - EDGE * k / n * s.op * s.op * d * round;
}
/// The same for the colour it has now.
double worth(const Stroke &s, float z, const Map &m, vector<Cell> &px) {
  cover(s, z, m.w, m.h, px, nullptr); double g = 0;
  for (auto &q : px) for (int c = 0; c < 3; c++) { const float d = m.want[q.i * 3 + c] - m.cur[q.i * 3 + c], r = d - q.a * (s.c[c] - m.cur[q.i * 3 + c]); g += m.weight[q.i] * (d * d - r * r); }
  return g * z * z;
}
Map shrink(const vector<float> &want, const vector<float> &cur, const vector<float> &weight, const vector<float> &calm, int W, int H, int z) {
  Map m; m.w = W / z; m.h = H / z; const int n = m.w * m.h; m.want.resize(n * 3); m.cur.resize(n * 3); m.weight.resize(n); m.calm.resize(n); m.used.assign(n, 0); const float k = 1.f / (z * z);
  for (int y = 0; y < m.h; y++) for (int x = 0; x < m.w; x++) {
    float a[7] = { 0 }; const int o = y * m.w + x;
    for (int q = 0; q < z; q++) for (int p = 0; p < z; p++) { const int i = (y * z + q) * W + x * z + p; for (int c = 0; c < 3; c++) { a[c] += want[i * 3 + c]; a[3 + c] += cur[i * 3 + c]; } a[6] += weight[i]; }
    for (int c = 0; c < 3; c++) { m.want[o * 3 + c] = a[c] * k; m.cur[o * 3 + c] = a[3 + c] * k; } m.weight[o] = a[6] * k; m.calm[o] = calm[(y * z + z / 2) * W + x * z + z / 2];
  }
  return m;
}

/// Calm places show a wrong colour more than busy ones; places people look at count more. `calm`: 1 where the picture is quite even, near 0 at edges.
vector<float> weights(const vector<float> &light, const uint8_t *focus, int W, int H, vector<float> &calm) {
  const int R = W + 1; vector<double> S(R * (H + 1)), Q(R * (H + 1)); vector<float> out(W * H);
  for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) { const double l = light[y * W + x]; const int o = (y + 1) * R + x + 1; S[o] = l + S[o - 1] + S[o - R] - S[o - R - 1]; Q[o] = l * l + Q[o - 1] + Q[o - R] - Q[o - R - 1]; }
  for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) {
    const int a = max(0, x - 7), b = min(W, x + 8), c = max(0, y - 7), d = min(H, y + 8); const double k = (b - a) * (d - c);
    auto mean = [&](vector<double> &t) { return (t[d * R + b] - t[c * R + b] - t[d * R + a] + t[c * R + a]) / k; };
    const double m = mean(S), var = max(0., mean(Q) - m * m);
    calm[y * W + x] = 30 / (var + 30);
    out[y * W + x] = pow(60 / (var + 60), .35) * (focus ? 1 + LOOK * focus[y * W + x] / 255.f : 1);
  }
  return out;
}

/// Few colours, chosen for exactly these strokes: each stroke's own best colour, gathered into groups of the same opacity and kind of tool.
vector<vector<Stroke>> inksFor(vector<Stroke> &kept, int colours, float z, const Map &m) {
  std::map<int, vector<Stroke *>> by; for (auto &s : kept) by[(int)(s.op * 100) + (s.kind == 'l' ? 1000 : 0)].push_back(&s);
  vector<vector<Stroke>> inks; vector<Cell> px;
  for (auto &[key, list] : by) {
    const int k = min<int>(list.size(), max<int>(1, lroundf((float)colours * list.size() / kept.size())));
    vector<array<double, 3>> mid; vector<double> far(list.size(), 1e30); size_t pick = 0;
    while ((int)mid.size() < k) { // each new colour is the one that is missed most, so a small green eye keeps its green
      mid.push_back({ list[pick]->c[0], list[pick]->c[1], list[pick]->c[2] }); double best = -1;
      for (size_t i = 0; i < list.size(); i++) { far[i] = min(far[i], apart(list[i]->c, mid.back())); const double q = far[i] * sqrt(list[i]->area); if (q > best) { best = q; pick = i; } }
    }
    vector<int> of(list.size());
    for (int turn = 0; turn < 12; turn++) {
      vector<array<double, 4>> a(k, { 0, 0, 0, 0 });
      for (size_t i = 0; i < list.size(); i++) { double best = 1e30; for (int q = 0; q < k; q++) { const double e = apart(list[i]->c, mid[q]); if (e < best) { best = e; of[i] = q; } } for (int c = 0; c < 3; c++) a[of[i]][c] += list[i]->c[c] * list[i]->area; a[of[i]][3] += list[i]->area; }
      for (int q = 0; q < k; q++) if (a[q][3] > 0) for (int c = 0; c < 3; c++) mid[q][c] = a[q][c] / a[q][3];
    }
    const size_t base = inks.size(); inks.resize(base + k);
    for (size_t i = 0; i < list.size(); i++) { Stroke s = *list[i]; for (int c = 0; c < 3; c++) s.c[c] = roundf(mid[of[i]][c]); if (worth(s, z, m, px) >= KEEP * s.gain) inks[base + of[i]].push_back(s); }
  }
  inks.erase(std::remove_if(inks.begin(), inks.end(), [](auto &i) { return i.empty(); }), inks.end());
  return inks;
}

/// One tool after the other, and each stroke near the last one, so that the pointer wanders instead of jumping.
void near(vector<Stroke> &ink, float &x, float &y) {
  auto tool = [](const Stroke &s) { return std::make_pair(s.kind, s.wide); };
  std::stable_sort(ink.begin(), ink.end(), [&](auto &a, auto &b) { return tool(a) < tool(b); });
  for (size_t i = 0; i < ink.size(); i++) {
    size_t best = i; float d = 1e30f; bool turn = false;
    for (size_t j = i; j < ink.size() && tool(ink[j]) == tool(ink[i]); j++) { const float a = hypotf(ink[j].x0 - x, ink[j].y0 - y), b = hypotf(ink[j].x1 - x, ink[j].y1 - y); if (min(a, b) < d) { d = min(a, b); best = j; turn = b < a; } }
    std::swap(ink[i], ink[best]); Stroke &s = ink[i];
    if (turn) { std::swap(s.x0, s.x1); std::swap(s.y0, s.y1); }
    x = s.x1; y = s.y1;
  }
}
}

void painter_plan(const uint8_t *rgb, const uint8_t *focus, const uint8_t *last, int W, int H, int total, int layers, int colours, int (*give)(void *, const PainterStroke *, int), void *context, uint8_t *result) {
  painter_change(rgb, focus, last, nullptr, nullptr, W, H, total, layers, colours, BIGGEST, SMALLEST, give, context, result);
}
void painter_lay(uint8_t *rgb, int W, int H, const PainterStroke *p) {
  const Stroke s{ p->kind, p->x0, p->y0, p->x1, p->y1, p->kind == 'l' ? PEN * (1 << p->wide) : 0, p->opacity / 100.f }; const float to[3] = { (float)(p->rgb >> 16), (float)(p->rgb >> 8 & 255), (float)(p->rgb & 255) };
  vector<Cell> px; cover(s, 1, W, H, px, nullptr); for (auto &q : px) for (int c = 0; c < 3; c++) { uint8_t &v = rgb[q.i * 3 + c]; v = (uint8_t)clip(roundf(v + q.a * (to[c] - v)), 0, 255); }
}
void painter_change(const uint8_t *rgb, const uint8_t *focus, const uint8_t *last, const uint8_t *board, const uint8_t *where, int W, int H, int total, int layers, int colours, float biggest, float smallest, int (*give)(void *, const PainterStroke *, int), void *context, uint8_t *result) {
  const int N = W * H, T = (int)clip(std::thread::hardware_concurrency() - 2, 2, 8);
  vector<float> want(rgb, rgb + N * 3), cur(N * 3, 255), light(N);
  for (int i = 0; i < N; i++) light[i] = .3f * want[i * 3] + .59f * want[i * 3 + 1] + .11f * want[i * 3 + 2];
  if (board) cur.assign(board, board + N * 3);
  vector<float> calm(N), weight = weights(light, focus, W, H, calm), place(where ? N : 0);
  for (int i = 0; i < (int)place.size(); i++) place[i] = where[i] / 255.f;
  vector<PainterStroke> out; int done = 0, inksUsed = 0; float handX = 0, handY = 0;
  auto put = [&](const Stroke &s, int layer) {
    vector<Cell> px; cover(s, 1, W, H, px, nullptr); for (auto &q : px) for (int c = 0; c < 3; c++) cur[q.i * 3 + c] += q.a * (s.c[c] - cur[q.i * 3 + c]);
    out.push_back({ s.kind, (uint8_t)(s.kind == 'l' ? lroundf(log2f(s.wide / PEN)) : 0), (uint8_t)lroundf(s.op * 100), (uint8_t)layer, (uint32_t)s.c[0] << 16 | (uint32_t)s.c[1] << 8 | (uint32_t)s.c[2], s.ink, s.x0, s.y0, s.x1, s.y1, (float)s.gain }); done++; };
  auto hand = [&] { const int now = give(context, out.data(), (int)out.size()); out.clear(); if (now >= 0) total = now; return now >= 0; };
  if (!board) { Stroke s{ 'r', 0, 0, (float)W, (float)H, 0, 1 }; double m[3] = { 0, 0, 0 }; for (int i = 0; i < N * 3; i++) m[i % 3] += want[i]; for (int c = 0; c < 3; c++) s.c[c] = roundf(m[c] / N); s.ink = 0; s.gain = 1e30; put(s, 0); if (!hand()) return; }
  // Most of the picture has another light (night, snow, evening): glazes first, as a painter does. A few very large see-through strokes change it as a whole, and what is drawn stays.
  double share = 0; for (float v : place) share += v; if (board && share > N * .5) for (int g = 0; g < GLAZES; g++) {
    Map m = shrink(want, cur, weight, calm, W, H, 8); double before = 0; Stroke top; top.gain = 0; vector<Cell> px;
    for (int i = 0; i < m.w * m.h; i++) for (int c = 0; c < 3; c++) { const double d = m.want[i * 3 + c] - m.cur[i * 3 + c]; before += d * d * m.weight[i] * 64; }
    for (int a = 0; a < 8; a++) for (int b = a + 1; b <= 8; b++) for (float op : { .3f, .5f }) { Stroke t{ 'r', 0, (float)(H * a / 8), (float)W, (float)(H * b / 8), 0, op }; if (judge(t, 8, m, px) > top.gain) top = t; }
    if (top.gain < before * .08) break;
    for (float &c : top.c) c = roundf(c);
    top.ink = inksUsed++; put(top, 1); if (!hand()) return;
  }
  double shares = 0; for (int L = 0; L < layers; L++) shares += pow(GROWTH, L);
  if (last) shares += pow(GROWTH, layers) * ENDING;
  for (int L = 0; L < layers + (last ? 1 : 0); L++) {
    const bool ending = L == layers; if (ending) for (int i = 0; i < N; i++) weight[i] *= last[i] / 255.f;
    const float big = ending ? min(FINEST, smallest) : biggest * powf(smallest / biggest, layers > 1 ? (float)L / (layers - 1) : 1);
    const int z = big > 100 ? 8 : big > 45 ? 4 : big > 18 ? 2 : 1, quota = max(8., (total - done) * (ending ? 1 : pow(GROWTH, L) / shares)); shares -= pow(GROWTH, L);
    Map m = shrink(want, cur, weight, calm, W, H, z); const int M = m.w * m.h; vector<float> here(where ? M : 0);
    for (int i = 0; i < (int)here.size(); i++) { float a = 0; for (int q = 0; q < z; q++) for (int p = 0; p < z; p++) a += place[(i / m.w * z + q) * W + i % m.w * z + p]; here[i] = a / (z * z); m.weight[i] *= 1 + 5 * (1 - here[i]); } vector<Stroke> kept; vector<double> sum(M);
    for (int round = 0; round < ROUNDS && (int)kept.size() < quota; round++) {
      double t = 0; for (int i = 0; i < M; i++) { double e = 0; if (!m.used[i]) for (int c = 0; c < 3; c++) { const double d = m.want[i * 3 + c] - m.cur[i * 3 + c]; e += d * d; } if (where) e *= here[i]; t += e * m.weight[i]; sum[i] = t; }
      if (t <= 0) break;
      vector<vector<Stroke>> pool(T); vector<std::thread> crew; const int each = (quota - kept.size()) * TRIES / T + 8;
      for (int q = 0; q < T; q++) crew.emplace_back([&, q] {
        std::mt19937 g(L * 1009 + round * 101 + q + 7); vector<Cell> px;
        auto U = [&](float a, float b) { return a + (b - a) * (g() / 4294967296.f); }; auto snap = [](float x) { return roundf(x * 2) * .5f; };
        auto fit = [&](Stroke &s) {
          const float r = s.wide * .5f; s.x0 = clip(snap(s.x0), r, W - r); s.x1 = clip(snap(s.x1), r, W - r); s.y0 = clip(snap(s.y0), r, H - r); s.y1 = clip(snap(s.y1), r, H - r);
          if (s.kind == 'l' && hypotf(s.x1 - s.x0, s.y1 - s.y0) < 3) s.x1 = s.x0 + (s.x0 + 3 < W - r ? 3 : -3); };
        for (int j = 0; j < each; j++) {
          Stroke top; top.gain = -1; const int at = min<int>(M - 1, std::lower_bound(sum.begin(), sum.end(), U(0, 1) * t) - sum.begin());
          const float cx = (at % m.w + .5f) * z, cy = (at / m.w + .5f) * z; const int xx = clip(cx, 1, W - 2), yy = clip(cy, 1, H - 2); float along, runs; // the way the edge or the hair runs here, and how clearly: 0 in clouds, 1 along a beam
          { double a = 0, b = 0, c = 0; const int e = z * 2 + 1; for (int y = max(1, yy - e); y <= min(H - 2, yy + e); y += z) for (int x = max(1, xx - e); x <= min(W - 2, xx + e); x += z) { const double u = light[y * W + x + 1] - light[y * W + x - 1], w = light[(y + 1) * W + x] - light[(y - 1) * W + x]; a += u * u; b += w * w; c += u * w; } along = .5f * atan2f(2 * c, a - b) + 1.5708f; runs = clip((sqrt((a - b) * (a - b) + 4 * c * c) / (a + b + 1) - VAGUE) / (1 - VAGUE) * 2, 0, 1); }
          for (int k = 0; k < STARTS; k++) {
            Stroke s; s.kind = big <= FORMS && U(0, 1) < runs * .4f ? 'l' : U(0, 1) < ROUND * (1 - runs) ? 'e' : "re"[g() % 2]; s.op = U(0, 1) < (big > FORMS ? SOFTER : SOFT) ? (g() % 2 ? .5f : .3f) : 1; s.wide = 0; const float r = big * U(.15f, .6f);
            if (s.kind == 'l') { s.wide = PEN * (1 << g() % 3); const float d = along + U(-.35f, .35f), l = min(140.f, r * U(.6f, 2)), gx = cosf(d) * l, gy = sinf(d) * l, o = U(-.5f, .5f) * s.wide; s.x0 = cx - gx - sinf(d) * o; s.y0 = cy - gy + cosf(d) * o; s.x1 = cx + gx - sinf(d) * o; s.y1 = cy + gy + cosf(d) * o; }
            else { const float a = big * U(.1f, .6f); s.x0 = cx - r; s.x1 = cx + r; s.y0 = cy - a; s.y1 = cy + a; }
            fit(s); judge(s, z, m, px); if (s.gain > top.gain) top = s;
          }
          if (top.gain <= 0) continue;
          for (int k = 0, idle = 0; k < POLISH * 3 && idle < POLISH; k++, idle++) {
            Stroke s = top; const float r = max<float>(z, big * (idle < POLISH / 3 ? .15f : .04f)); const int c = g() % 10;
            if (c < 3) { s.x0 += U(-r, r); s.y0 += U(-r, r); } else if (c < 6) { s.x1 += U(-r, r); s.y1 += U(-r, r); } else if (c < 9) { const float a = U(-r, r), b = U(-r, r); s.x0 += a; s.x1 += a; s.y0 += b; s.y1 += b; }
            else if (g() % 2) s.op = s.op == 1 ? .5f : s.op == .5f ? (g() % 2 ? 1 : .3f) : .5f; else if (s.kind == 'l') s.wide = PEN * (1 << g() % 3);
            fit(s); if (judge(s, z, m, px) > top.gain) { top = s; idle = 0; }
          }
          pool[q].push_back(top);
        } });
      for (auto &x : crew) x.join();
      vector<Stroke> all; for (auto &x : pool) all.insert(all.end(), x.begin(), x.end());
      std::sort(all.begin(), all.end(), [](auto &a, auto &b) { return a.gain > b.gain; }); vector<Cell> px;
      for (size_t j = 0; j < all.size() * 2 / 3 && (int)kept.size() < quota; j++) { Stroke s = all[j]; if (judge(s, z, m, px) <= 0) continue; for (auto &q : px) if (q.a > .1f * s.op) m.used[q.i] = 1; kept.push_back(s); }
    }
    for (auto &ink : inksFor(kept, colours, z, m)) { inksUsed++; near(ink, handX, handY); for (auto &s : ink) { s.ink = inksUsed; put(s, L + 1); } }
    if (!hand()) return;
  }
  if (result) for (int i = 0; i < N * 3; i++) result[i] = clip(roundf(cur[i]), 0, 255);
}

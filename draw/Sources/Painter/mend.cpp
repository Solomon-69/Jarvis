// Fills a hole in a picture from its surroundings: small patches round the hole are taken from the places that look most like them, coarse first.
#include "painter.h"
#include <algorithm>
#include <cmath>
#include <random>
#include <vector>
using std::max; using std::min; using std::vector;

namespace {
template <class V> V clamp(V v, V a, V b) { return v < a ? a : v > b ? b : v; }
constexpr int R = 3, FINE = 320, COARSE = 28, PASSES = 5, SEARCHES = 4; // half a patch, longest side worked at, the smallest one, rounds a size
struct Pic { int w, h; vector<float> c; vector<unsigned char> hole; };
struct To { int x, y; float d; };

Pic smaller(const uint8_t *rgb, const uint8_t *hole, int W, int H, int w, int h) {
  Pic p{ w, h, vector<float>(w * h * 3), vector<unsigned char>(w * h) };
  for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) {
    const int x0 = x * W / w, x1 = max(x0 + 1, (x + 1) * W / w), y0 = y * H / h, y1 = max(y0 + 1, (y + 1) * H / h); double a[3] = { 0, 0, 0 }, n = 0; bool in = false;
    for (int v = y0; v < y1; v++) for (int u = x0; u < x1; u++) { const int i = v * W + u; if (hole[i]) { in = true; continue; } n++; for (int c = 0; c < 3; c++) a[c] += rgb[i * 3 + c]; }
    p.hole[y * w + x] = in; for (int c = 0; c < 3; c++) p.c[(y * w + x) * 3 + c] = n ? a[c] / n : 128;
  }
  return p;
}
/// Fills smoothly from the edge: the first guess.
void guess(Pic &p) {
  vector<unsigned char> open = p.hole;
  for (bool more = true; more;) {
    more = false; vector<unsigned char> next = open;
    for (int y = 0; y < p.h; y++) for (int x = 0; x < p.w; x++) if (open[y * p.w + x]) {
      float a[3] = { 0, 0, 0 }; int n = 0;
      for (int v = max(0, y - 1); v <= min(p.h - 1, y + 1); v++) for (int u = max(0, x - 1); u <= min(p.w - 1, x + 1); u++) if (!open[v * p.w + u]) { n++; for (int c = 0; c < 3; c++) a[c] += p.c[(v * p.w + u) * 3 + c]; }
      if (n) { for (int c = 0; c < 3; c++) p.c[(y * p.w + x) * 3 + c] = a[c] / n; next[y * p.w + x] = 0; more = true; }
    }
    open = next;
  }
}
}

int painter_fill(uint8_t *rgb, const uint8_t *hole, int W, int H) {
  const float k = min(1.f, (float)FINE / max(W, H)); vector<std::pair<int, int>> sizes;
  for (float s = k; ; s *= .6f) { const int w = max(8, (int)lroundf(W * s)), h = max(8, (int)lroundf(H * s)); sizes.insert(sizes.begin(), { w, h }); if (max(w, h) <= COARSE || min(w, h) <= 14) break; }
  std::mt19937 g(5); Pic p; vector<To> to; int pw = 0, ph = 0;
  for (size_t level = 0; level < sizes.size(); level++) {
    auto [w, h] = sizes[level]; Pic q = smaller(rgb, hole, W, H, w, h);
    if (!level) guess(q); else for (int i = 0; i < w * h; i++) if (q.hole[i]) for (int c = 0; c < 3; c++) q.c[i * 3 + c] = p.c[(min(ph - 1, (i / w) * ph / h) * pw + min(pw - 1, (i % w) * pw / w)) * 3 + c];
    vector<unsigned char> good(w * h, 0); vector<int> all; // the middle of a patch without any hole
    for (int y = R; y < h - R; y++) for (int x = R; x < w - R; x++) { bool ok = true; for (int v = -R; v <= R && ok; v++) for (int u = -R; u <= R; u++) if (q.hole[(y + v) * w + x + u]) { ok = false; break; } if (ok) { good[y * w + x] = 1; all.push_back(y * w + x); } }
    if (all.size() < 12) { p = q; pw = w; ph = h; to.clear(); continue; }
    vector<To> now(w * h, { -1, -1, 0 }); vector<int> need;
    for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) { bool in = false; for (int v = max(0, y - R); v <= min(h - 1, y + R) && !in; v++) for (int u = max(0, x - R); u <= min(w - 1, x + R); u++) if (q.hole[v * w + u]) { in = true; break; } if (in) need.push_back(y * w + x); }
    auto far = [&](int x, int y, int sx, int sy, float best) { float d = 0; int n = 0; for (int v = -R; v <= R; v++) { for (int u = -R; u <= R; u++) { const int a = x + u, b = y + v; if (a < 0 || b < 0 || a >= w || b >= h) continue; n++; const float *m = &q.c[(b * w + a) * 3], *o = &q.c[((sy + v) * w + sx + u) * 3]; for (int c = 0; c < 3; c++) d += (m[c] - o[c]) * (m[c] - o[c]); } if (d > best * 49) return 1e30f; } return d / n; };
    auto any = [&](int i) { const int s = all[g() % all.size()]; now[i] = { s % w, s / w, 0 }; };
    for (int i : need) { const int x = i % w, y = i / w; any(i); if (!to.empty()) { const To &o = to[min(ph - 1, y * ph / h) * pw + min(pw - 1, x * pw / w)]; if (o.x >= 0) { const int sx = min(w - 1, max(0, x + (o.x - x * pw / w) * w / pw)), sy = min(h - 1, max(0, y + (o.y - y * ph / h) * h / ph)); if (good[sy * w + sx]) now[i] = { sx, sy, 0 }; } } }
    for (int pass = 0; pass < PASSES; pass++) {
      for (int i : need) now[i].d = far(i % w, i / w, now[i].x, now[i].y, 1e20f);
      for (int s = 0; s < SEARCHES; s++) for (size_t j = 0; j < need.size(); j++) {
        const int i = s % 2 ? need[need.size() - 1 - j] : need[j], x = i % w, y = i / w, e = s % 2 ? 1 : -1; To &b = now[i];
        auto test = [&](int sx, int sy) { if (sx < 0 || sy < 0 || sx >= w || sy >= h || !good[sy * w + sx]) return; const float d = far(x, y, sx, sy, b.d); if (d < b.d) b = { sx, sy, d }; };
        if (x + e >= 0 && x + e < w && now[i + e].x >= 0) test(now[i + e].x - e, now[i + e].y);
        if (y + e >= 0 && y + e < h && now[i + e * w].x >= 0) test(now[i + e * w].x, now[i + e * w].y - e);
        for (int r = max(w, h); r >= 1; r /= 2) test(b.x + (int)(g() % (2 * r + 1)) - r, b.y + (int)(g() % (2 * r + 1)) - r);
      }
      vector<float> sum(w * h * 3, 0), n(w * h, 0);
      for (int i : need) { const To &b = now[i]; const float f = 1 / (1 + b.d); const int x = i % w, y = i / w; for (int v = -R; v <= R; v++) for (int u = -R; u <= R; u++) { const int a = x + u, c = y + v; if (a < 0 || c < 0 || a >= w || c >= h || !q.hole[c * w + a]) continue; n[c * w + a] += f; for (int t = 0; t < 3; t++) sum[(c * w + a) * 3 + t] += f * q.c[((b.y + v) * w + b.x + u) * 3 + t]; } }
      for (int i = 0; i < w * h; i++) if (q.hole[i] && n[i] > 0) for (int c = 0; c < 3; c++) q.c[i * 3 + c] = sum[i * 3 + c] / n[i];
    }
    p = q; pw = w; ph = h; to = now;
  }
  // The same patches at the picture's own size; what falls into the hole again is taken from the small picture.
  const vector<uint8_t> from(rgb, rgb + W * H * 3);
  for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) if (hole[y * W + x]) {
    const float fx = clamp((x + .5f) * pw / W - .5f, 0.f, pw - 1.f), fy = clamp((y + .5f) * ph / H - .5f, 0.f, ph - 1.f); const int ax = fx, ay = fy; float a[3] = { 0, 0, 0 };
    for (int v = 0; v < 2; v++) for (int u = 0; u < 2; u++) {
      const int sx = min(pw - 1, ax + u), sy = min(ph - 1, ay + v), o = sy * pw + sx; const float f = (u ? fx - ax : 1 - fx + ax) * (v ? fy - ay : 1 - fy + ay); const float *c = &p.c[o * 3]; float b[3] = { c[0], c[1], c[2] };
      if (!to.empty() && to[o].x >= 0) { const int X = x + (to[o].x - sx) * W / pw, Y = y + (to[o].y - sy) * H / ph; if (X >= 0 && Y >= 0 && X < W && Y < H && !hole[Y * W + X]) for (int t = 0; t < 3; t++) b[t] = .5f * b[t] + .5f * from[(Y * W + X) * 3 + t]; }
      for (int t = 0; t < 3; t++) a[t] += f * b[t];
    }
    for (int t = 0; t < 3; t++) rgb[(y * W + x) * 3 + t] = (uint8_t)clamp(a[t] + .5f, 0.f, 255.f);
  }
  return 1;
}

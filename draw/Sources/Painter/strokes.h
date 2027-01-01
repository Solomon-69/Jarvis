// What painter.cpp and style.cpp share: see painter.cpp.
#pragma once
#include "painter.h"
#include <vector>

namespace painter {
constexpr float PEN = 1.57f;           // the thin pen of the board, in points; medium and bold are two and four times as wide
struct Stroke { char kind; float x0, y0, x1, y1, wide, op, c[3]; int ink; double gain, area; };
struct Cell { int i; float a; };
struct Map { int w, h; std::vector<float> want, cur, weight, calm; std::vector<unsigned char> used; bool still = false; };
inline float clip(float v, float a, float b) { return v < a ? a : v > b ? b : v; }
bool cover(const Stroke &s, float z, int w, int h, std::vector<Cell> &out, const unsigned char *used);
Map shrink(const std::vector<float> &want, const std::vector<float> &cur, const std::vector<float> &weight, const std::vector<float> &calm, int W, int H, int z);
std::vector<float> weights(const std::vector<float> &light, const uint8_t *focus, int W, int H, std::vector<float> &calm);
std::vector<std::vector<Stroke>> inksFor(std::vector<Stroke> &kept, int colours, float z, const Map &m);
void near(std::vector<Stroke> &ink, float &x, float &y);
PainterStroke told(const Stroke &s, int layer);
}

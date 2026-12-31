// Paints a picture in another manner: not one setting for each painter, but what makes a manner, so that any can be described (src/drawing/style.js).
#pragma once
#include "painter.h"
#ifdef __cplusplus
extern "C" {
#endif

typedef struct {
  // The picture before it is painted.
  float smooth;        // 0 to 1: small things melt into larger, calm areas
  int32_t steps;       // so many steps of light, 0 for all: flat areas as in a print
  float colourful, contrast, bright; // 1 is as it is
  uint32_t palette[10]; int32_t palettes; float pull; // its colours, and how far the picture's are drawn to them, 0 to 1
  // The marks it is made of.
  char mark;           // 's' smooth shapes, 'd' dashes, 'o' dots, 'h' hatching on paper, 'b' blocks
  float size;          // 0 to 1
  float length;        // 0 to 1, for dashes and hatching
  float cover;         // 0 to 1: how much of the ground they hide
  float vary;          // 0 to 1: how different the colours of neighbours are
  float form, swirl, straight, angle; // which way they run: along the forms, in whirls, in one direction (0 to 1 each; angle in degrees, 0 is level)
  uint32_t paper;      // under the hatching
  // Lines round the forms.
  float outline;       // 0 to 1
  uint32_t ink;
} PainterStyle;

/// As painter_plan, in this manner.
void painter_style(const uint8_t *rgb, const uint8_t *focus, const uint8_t *last, int width, int height, const PainterStyle *style, int strokes, int colours,
                   int (*put)(void *context, const PainterStroke *strokes, int count), void *context, uint8_t *result);
#ifdef __cplusplus
}
#endif

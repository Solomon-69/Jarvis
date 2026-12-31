// Plans a picture as brush strokes, the way a painter works: large soft areas first, then forms, then details.
#pragma once
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif

/// One stroke, in points from the top left corner of the picture. `ink` counts the colours: strokes with the same number share one.
typedef struct {
  char kind;             // 'r' rectangle, 'e' ellipse, 'l' pen line with round ends
  uint8_t wide;          // the pen: 0 thin, 1 medium, 2 bold
  uint8_t opacity;       // 30, 50 or 100
  uint8_t layer;
  uint32_t rgb;
  int32_t ink;
  float x0, y0, x1, y1;
  float gain;            // how much nearer it brings the board to the picture
} PainterStroke;

/// `rgb`: width * height * 3 bytes. `focus` (may be null): how much people look at each place, 0 to 255. `last` (may be null): places that are
/// finished at the very end, the eyes above all. `put` gets each layer's strokes, in the order to draw them, as soon as the layer is planned; it
/// answers how many strokes the whole picture may have now, or less than 0 to end. `result` (may be null) gets what the board will show.
void painter_plan(const uint8_t *rgb, const uint8_t *focus, const uint8_t *last, int width, int height, int strokes, int layers, int colours,
                  int (*put)(void *context, const PainterStroke *strokes, int count), void *context, uint8_t *result);

/// The same for a picture that is on the board already, when something in it is changed. `board` (width * height * 3 bytes): what is there now;
/// null is an empty board. `where` (may be null): the places to paint over, 0 to 255. `biggest`, `smallest`: size of the first and the last layer's strokes.
/// `colours` is per layer, as above.
void painter_change(const uint8_t *rgb, const uint8_t *focus, const uint8_t *last, const uint8_t *board, const uint8_t *where, int width, int height, int strokes, int layers, int colours,
                    float biggest, float smallest, int (*put)(void *context, const PainterStroke *strokes, int count), void *context, uint8_t *result);
/// Puts one stroke on a picture, as the board shows it.
void painter_lay(uint8_t *rgb, int width, int height, const PainterStroke *stroke);
/// Fills the places where `hole` is not 0 from their surroundings.
int painter_fill(uint8_t *rgb, const uint8_t *hole, int width, int height);
#ifdef __cplusplus
}
#endif

#include "style.h"

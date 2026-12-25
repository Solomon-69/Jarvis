# Voice input models, measured

What Settings > Voice shows as "of 100 words right" and "s after you stop" (`words` and `delay` in `src/voice/catalog.js`) comes from this
table: words wrong per 100 (characters for Chinese) and how many times faster than speech each model ran, on a MacBook Air M3 with
16 GB, two threads, int8 files, on 2026-12-25. The 37 recordings (338 s) are phone calls by different people from PolyAI/minds14, so they
are harder than a Mac's microphone in a quiet room. The Spanish and French references leave out or respell words, which adds
errors to every model alike: compare models in those columns, do not read them as a share of words right.

| Model | English | French | Spanish | Chinese | Speed |
|---|---|---|---|---|---|
| Kroko EN | 10 |  |  |  | 64x |
| Kroko FR |  | 18 |  |  | 66x |
| Kroko ES |  |  | 32 |  | 53x |
| FastConformer en-de-es-fr | 12 | 32 | 35 |  | 85x |
| Parakeet TDT 110M | 9 |  |  |  | 82x |
| Parakeet TDT 0.6B v3 | 9 | 18 | 36 |  | 31x |
| Parakeet TDT 0.6B v2 (not offered) | 11 |  |  |  | 26x |
| Parakeet Unified EN 0.6B | 6 |  |  |  | 27x |
| Nemotron 3.5 ASR streaming 0.6B, 560 ms | 13 | 21 | 33 | 23 | 9x |
| Omnilingual 300M (not offered) | 31 | 43 | 43 | 39 | 10x |
| SenseVoice Small | 19 |  |  | 24 | 52x |
| X-ASR streaming 160 ms | 8 |  |  | 26 | 13x |
| X-ASR offline | 9 |  |  | 25 | 71x |
| Zipformer zh 14M |  |  |  | 34 | 99x |
| Whisper base | 15 | 39 | 53 | 48 | 19x |
| Whisper large-v3 turbo | 8 | 19 | 31 | 30 | 2x |
| Qwen3-ASR 0.6B | 6 |  |  | 24 | 5x |

`delay` is the time for a sentence of five seconds at that speed. Whisper always decodes a window of 30 s, so its delay is the time one
recording took. Rerun with `bench/asr/models.mjs`.

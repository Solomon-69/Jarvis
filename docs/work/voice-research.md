# Voices and hearing, research on 25 December 2026

- **Voice Studio** is most likely github.com/debpalash/VoiceStudio: AGPL-3.0, and its default voice model may not be used
  commercially. It is a whole app, not a part to build in. Not used.
- **Talking**, ranked by Artificial Analysis among small open voices: Phonon 31M 1105 (Apache-2.0, about 100 MB, English,
  streams, runs through FluidAudio in Swift), Kokoro 1060, Chatterbox 1021. Supertonic-3 speaks 31 languages and runs in
  sherpa-onnx, already in this app. Apple does not let apps use the Siri voices.
- **Hearing messy speech**, words wrong on earnings calls / meetings: Parakeet v3 11.2 / 11.4 (meetings were in its training
  data), Apple SpeechAnalyzer 12.0 / 14.3, Whisper turbo 12.35 / 21.7 (github.com/verliapp/stt-benchmark).
- **Knowing when the person has finished**: Smart Turn v3.2 (BSD-2, 8 MB) with Silero VAD (MIT, 2 MB). The LiveKit model may
  only be used with LiveKit.

---
status: done
depends_on: []
---
# The shadow and the reflection of a stage are edited

## Description
stage v0.32.0 reads and saves a stage's `[Shadow]` and `[Reflection]`. The editor does not know them: a new stage has none of their defaults (src/wasm/library-defaults.test.ts fails on the pin), and an author cannot set them. All 58 stage files of the real collection write a shadow colour and height, 55 an intensity, 53 a fade range, 55 a reflection's intensity; no other key is used.

## Acceptance Criteria
- [x] The five settings real stages use are edited for the shadow, and the intensity, colour and height for the reflection, with undo, in both languages; the others are kept as read
- [x] A new stage has the library's defaults, and its file no section it did not set
- [x] The pin is v0.32.0

## Result
Two panels, Shadow (colour, intensity, height, the two heights of its fade) and Reflection (intensity, colour, height), with undo, in English and French. A new stage carries the library's defaults and saves neither section. An untouched stage is saved byte for byte, and a changed value patches its own line, on two real files.

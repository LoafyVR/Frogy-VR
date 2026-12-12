# Frogy 19.1 targeted automated results

**18 / 21 selected files passed.** The other three are known baseline failures present in unmodified Frogy 19:
- `v17_1_no_air_pushing.test.js`: expects an older pre-18.1 floor-contact acquisition rule.
- `v17_1_reverse_short_strokes.test.js`: expects the same older floor-contact rule.
- `vr-only.test.js`: expects a specific old movement function signature.

The added `v19_1_view_camera_hotfix.test.js` passes.

Important: successful static and simulation tests do not verify the user's Quest display, webcam/microphone permissions or actual handheld phone appearance. Manual Quest steps are in `QUEST_FROGY_19_1_VISUAL_TEST.md`.

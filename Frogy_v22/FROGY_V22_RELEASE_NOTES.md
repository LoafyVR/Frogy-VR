# FROGY v22 — 46-joint Claude survivor integration

Based on the **v21 Complete** archive and its already-approved Quest locomotion, menu-open movement, blood effects, timers and eight-second last-elimination aftermath.

## Added

- The user-supplied `frogy_survivor_finger_rig.glb` is now the **default survivor frog model**, loaded by `public/game.js` and included at `public/assets/frogy_survivor_finger_rig.glb`.
- The WebGL1-native skinned avatar renderer now accepts **46 skin joints**, **12 independently skinned mesh pieces**, and the new embedded texture. Each mesh maps its used joints into a local **20-matrix palette**, avoiding a GPU shader uniform budget of 46 matrices. All rig matrices are evaluated on CPU and the relevant subset is sent per draw call.
- The two tracked VR hands are now drawn from the **real skinned GLB hand mesh**, with individually weighted finger joints; trigger gradually curls the index finger, grip gradually curls the middle/ring fingers. Thumb button input gently curls the ring as a fallback, because the supplied model has no independent thumb. This is real skeletal deformation, not the old shader-only bend approximation.
- The same controller curl values are networked and applied on **other players**, in mirrors, on the handheld camera, and the model preview.
- Existing Blink and Talk animations are retained and driven by the current blink timing and microphone amplitude. The mouth and tongue tracks are preserved.
- `/model-preview.html` has trigger and grip sliders for visual inspection on desktop.
- Preserved the **v21 first-person hiding of head/torso**, shoulder-to-hand visual arm connectors, and smaller survivor avatar scale.
- **No modifications to `public/movement.js` or the game physics, controller reaching, or contact calculations.** `handPoseFromButtons` order was corrected in `game.js` strictly for the visual finger curl mapping.

## Remaining limitations / real Quest tests needed

- The supplied GLB contains finger joints, detach sockets, and separate body pieces, but the existing world-piece system still uses its original game-physics props. The server-driven detached **survivor heads and whole arms now render with the real GLB skinned mesh pieces**, while server-driven physics, grabbing, throwing and positions remain unchanged. Torso chunks remain the old procedural pieces, and finer joint-by-joint tearing is not yet implemented. Existing monster pieces retain the old procedural visuals.
- The model has **no thumb bone**. Thumb button input is approximated with a partial ring curl until the asset is updated.
- Test Quest controller alignment, visual wrist seams, model render performance and the new finger deformation on a physical Quest; no headset is available here.
- If WebGL1's driver rejects dynamic bone indexing or runs poorly on a specific Quest, the existing procedural fallback still loads and the issues should be investigated with Quest Browser console logs.
- The legacy whole-project test suite has older failing/hanging checks. The dedicated v22 regression suite checks GLB structure, per-mesh palettes, analog bends, renderer draw calls, and unchanged movement.

## Deploy

Upload `Frogy_v22` as a full folder beside earlier versions in the existing GitHub repository, commit/push, then set Render **Root Directory** to `Frogy_v22`. Check `/health` reports `22.0.0`. On Quest, close and reopen the page to refresh cached scripts.

## Results recorded during packaging

- `node --test test/v22-finger-rig.test.js test/v21-aftermath-network.test.js`: **9/9 passed**, including live two-client final-elimination timing.
- `node --check` succeeded for updated `game.js`, `frog-model.js`, `model-preview.js`, and `server.js`.
- Local `/health`, homepage, `/pc/`, `/model-preview.html`, and `/assets/frogy_survivor_finger_rig.glb` all returned HTTP 200. `/health` reported `22.0.0`.
- Older `test/v21-release.test.js` and `test/v20-pc-homepage.test.js` contain version-specific assertions for v20/v21 shader code and strings; running the pair produced five passes and two expected failures from outdated assumptions. These tests have **not** been updated to v22. The entire legacy suite has not been claimed as passing.
- Chromium's graphics context could not initialize in this environment, so the real WebGL visual preview and real Quest headset remain unverified.

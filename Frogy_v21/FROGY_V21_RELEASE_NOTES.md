# FROGY v21 — Complete server, VR and PC game

Built on **the actual user-tested v20.4 ZIP**, not v20.2. This is a new release folder `Frogy_v21` intended to be uploaded whole to the repository. Both Play on PC and Play in VR stay on the existing Render site.

## Implemented in this release

1. **Leave approved locomotion alone.** `public/movement.js` SHA-256 is exactly `b1e2ecc4ae305bdc2564baa879f4cd16b61e060b6732a05f6e31f6cb02aefbfc`. The physical body collider, physics integrator, jump, menu-open movement, headset-floor calibration, push strength and collision reach are not altered.
2. **Prevent first-person inside-the-body view.** Hide the first-person survivor torso/head entirely, while drawing shoulder-to-elbow-to-wrist arms ending at the tracked paws. Other players, mirrors and the portable camera still see the complete Claude GLB. This is a conservative comfort fix, not a permanent solution to mesh rig skinning.
3. **Smaller survivors.** Reduce third-person survivor GLB to 82% of earlier visual size; procedural survivor fallback to roughly the same ratio. Preserve original physical collider and player position. Use a fixed visual avatar size instead of scaling the model dynamically when the user crouches. The dummy and remote avatars use the updated third-person renderer. Verify cosmetic locations in Quest.
4. **Better first-person wrist alignment.** Set visual hand basis from the controller **grip pose**, rather than the target-ray/aim orientation; have forearms finish at the tracked palm so the wrists are visually joined. Trigger/grip/thumb values continue to feed the existing approximate three-channel finger-curl shader.
5. **Round timers.** Put a synchronized timer above the lobby's physical vote board; a lone player sees “WAITING FOR MORE FROGS,” a queue shows a start countdown, and spectators waiting in the lobby during an active match see **ROUND ENDS IN mm:ss**. The VR Pond menu also displays the countdown, and both live HUD and intermission lobby use server-supplied time.
6. **Eight-second last-elimination aftermath.** After the final survivor or monster falls, the server holds the *same playing scene* for eight seconds, with a countdown, rather than teleporting everyone to the lobby instantly. At the end, the original intermission/winner logic runs. Normal time-up matches still finish on the scheduled clock.
7. **Throwable pieces.** The existing server-authoritative grabbable head and whole arms are preserved; two small stylized body pieces are spawned on elimination. Existing grip/pickup and throw/physics operations apply to all pieces. A new `chunk` mesh is rendered. These are game props, not detachable independently-rigged segments of the high-detail Claude avatar.
8. **Blood droplets instead of bouncing bubbles.** Injury drops follow gravity with drag; on ground impact they merge into the existing current-round puddle effect rather than bouncing. The engine still caps FX for Quest. Existing persistent round stains remain.
9. **Everything else preserved.** Maps, lobby, economy, cosmetics, secret code badge, name editing, friends, voice, camera, PC Pond Hop, graphical mirror, and **existing blinking**.

## Not yet fully implemented (requires new assets or headset testing)

- True individual finger joints, detailed deformable hands and properly skinned detachable limbs require a revised rigged survivor GLB (see `CLAUDE_ASSET_PROMPTS_V21.md`). The current finger motion is an approximation controlled by analog button pressure.
- The **new terrifying Mega Frog model** has not been generated or bundled, because no finished Mega Frog GLB has been supplied yet. A comprehensive Claude prompt is included in this release. Existing monster character and mechanics remain.
- Full environment art overhaul requires optimized modular GLBs, material/lighting work, and new collision validation. Existing procedural maps are preserved in this build to protect VR locomotion and performance. A Claude environment-asset prompt is included.
- “Constant body height regardless of standing/crouching” is addressed at the visual model-scale level only; no change to the movement-system collision capsule was made. This avoids risking the movement the user says feels perfect. Physical-Quest verification is required.
- No physical Quest test was possible in this environment. A real two-client WebSocket integration test validates the eight-second after-elimination delay and subsequent intermission; it cannot validate actual Quest rendering, tracking or performance.
- Focused automated tests: 19/19 passed across v20.2, v20.3, v20.4, v21, and the two-player v21 network test. The older full test runner was stopped after hanging; partial results included 19 passes and 11 failures from legacy checks that assume earlier movement behavior. These historical failures are unresolved and the full suite is **not passing**.

## Testing & installation

Run Node 22+ commands in `Frogy_v21`: `node --check server.js`, `node --check public/game.js`, `node --check public/features.js`, `node --test test/v21-release.test.js test/v21-aftermath-network.test.js`, `npm test` (legacy tests may have old assumptions). See `QUEST_V21_TEST_PLAN.md` for headset checks.

On Mac: extract `Frogy_v21_Complete.zip`, drag the **entire `Frogy_v21` folder** into your existing GitHub repository's top-level folder using Finder, GitHub Desktop → Commit to main → Push origin. Render → Frogy-VR Web Service → Settings → Root Directory = `Frogy_v21`. Confirm latest deployment is Live and `/health` reports `21.0.0`. Existing v20.4 directory is the rollback, if needed. Do not upload `data/`, `.env`, tokens or accounts.

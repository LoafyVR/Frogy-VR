# Frogy v20.4 — Quest Avatar & Menu Test Build

**Base:** User-tested v20.3 (complete server + Quest VR + PC game). **Rendering/cosmetics/UI changes only.**

## Highest-priority rule — DO NOT REGRESS MOVEMENT

- The user's v20.3 hand-push movement feels **perfect**. `public/movement.js` is completely unchanged (SHA-256 `b1e2ecc4ae305bdc2564baa879f4cd16b61e060b6732a05f6e31f6cb02aefbfc`).
- v20.4 only removes the *menu-open gates* around existing hand-contact sampling, push application, A-jump, and right-stick turning. Movement, collisions, gravity, reach, speed/velocity, jump forces and ground-contact calculations are unchanged.
- Menu remains open while moving; X toggles it, controller trigger still selects menu actions. Attacks and weapon pickups stay menu-gated to avoid accidental combat.

## Avatar visual work

- Reduced 3D survivor first-person paw scale from 2.35 to 1.34 (approximately 43% smaller; still requires Quest visual confirmation).
- First-person paw orientation uses the Quest's *aim / target-ray space* (for visible finger pointing); **tracked grip position and physics remain unchanged**.
- Adds GPU-only approximation of thumb/trigger/grip finger curling. Claude's 3D mesh does not include separately rigged finger bones, so this is a best-effort visual deformation and may not be as articulated as a dedicated finger rig.
- First-person head and face are excluded from skinned rendering, allowing wearer to look down toward the torso without seeing inside the head. Draws the connected skinned arms, hiding duplicate hand vertices because hands render separately at the tracked controllers. Torso is visually positioned a small amount behind the eye; movement and physical collider are unchanged.
- Keeps existing eyelid blink code byte-for-byte unchanged and enhances jaw rotation in proportion to real microphone amplitude *when optional voice chat microphone is enabled*. The tongue remains a cosmetic wiggle and has no physics interaction.

## Real-time wall mirror

- Replaced the 2D dancing mirror avatar with a throttle-limited 320×448 WebGL render-to-texture from a fixed wall-mounted camera pointed at the player. This shows Claude's real survivor mesh and tracked arms with the surrounding lobby, rather than generating a separate cartoon. Updated when the player is near the mirror.
- Mirror uses a separate render target; does not create a duplicate game entity or mirror reflection recursion. The frame is vertically oriented correctly for the game texture quad.
- **Limitation:** This is a live wall-camera-style mirror, not a mathematically exact optical reflection. Quest performance, camera/framing, and texture orientation require headset testing.
- Portable handheld camera orientation has **not** been changed in this release; earlier complaint requires an actual headset video/frame for a safe fix.

## Preserved

- All v20.3 server/gameplay, camera capture, maps, PC game, player profiles, Crickets/Dabloons, cosmetics, and launcher. 3D GLB bundled at `public/assets/frogy_survivor_claude.glb`.

## Validation

- Node JS parse checks passed for game renderer, controller/model scripts, bootstrap and server.
- 12 focused tests passed (v20.2/20.3/20.4), including testing the model loader and render calls against a mocked WebGL interface, menu gate checks, camera dual-draw checks, and locomotion file hash.
- Local HTTP checks returned 200 for `/health`, `/`, `/pc/`, `/model-preview.html`, model GLB, and game JS. `/health` reports `20.4.0`.
- Automated browser WebGL preview was blocked by environment network restrictions. **No physical Quest test was possible.** Full historic regression suite contains legacy failures and timed out after 28 seconds; do not consider that suite passing.

## Quest test checklist

1. In lobby, hold X to open/toggle the menu, then push along the ground and jump A while leaving the menu open. Verify trigger still clicks tabs. Do not let X become a hold-to-open menu.
2. Observe first-person hands at different controller yaw/pitch: sizes should be smaller and point with the controller ray; try trigger, grip and A/B/X/Y for visible finger curls. They must not alter movement physics or create extra paws.
3. Look straight down: see your torso, but never inside your own head; check both textured arms reach toward paws.
4. Stand in front of the wall mirror: it should show your current appearance and real-time arm positions, not a dancing 2D frog. Move away and return. Check Quest frame rate and menu responsiveness.
5. Enable optional voice chat microphone and talk; a friend or the live mirror should show jaw motion while blinking remains unchanged. Never force mic permission.
6. With two players, check avatar and camera each show one frog, not duplicates. Try a full round.

### Deployment

Upload the **entire** `Frogy_v20_4` folder to the root of your existing GitHub repository (alongside v20.3); commit and push. In Render → Frogy-VR → Settings → Root Directory set `Frogy_v20_4`, then check that the new deployment is Live. Do not change the project name, existing website, or env vars. If the Quest behaves worse, change Root Directory back to `Frogy_v20_3` and redeploy the latest commit.

**Do not commit `data/`, `.env`, user tokens, or private profiles.**

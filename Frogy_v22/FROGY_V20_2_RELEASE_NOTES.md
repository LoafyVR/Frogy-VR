# FROGY v20.2 — Claude 3D survivor, blinking, talking and tongue jiggle

Full source game, updated from Frogy v20.1. Includes both VR multiplayer and the existing PC Pond Hop mini-game on the SAME Render website. This is not an APK.

## What is implemented

- Adds the **original user-provided** `frog_vr_standard.glb` as `public/assets/frogy_survivor_claude.glb`. No AI recreation of the model and no edits to the supplied geometry.
- Adds a self-contained WebGL 1.0 glTF 2.0 rigged-model renderer in `public/frog-model.js`. No external libraries or network calls to 3D generation services.
- 20-joint skinned avatar: actual included **Blink** animation plays automatically, and **Talk** rotates the model's Jaw/Tongue1/Tongue2/Tongue3 bones according to the remotely synchronized voice mouth level.
- Tongue gets a subtle extra joint-based jiggle while at rest and a stronger one when the avatar speaks. This is visual-only and does not affect the existing tongue grapple, physics, or collision.
- Multiplayer survivors and third-person camera shots use the new rigged frog once it loads. The Mega Frog keeps its existing scary model. The wearer's first-person arms and paws stay in the existing verified procedural controller path to avoid blocking the headset or causing double hands.
- Rig shoulders track remote controller hand positions with lightweight directional posing. Existing world hitboxes, server combat rules, player color choices, cosmetics and weapons are preserved; the old procedural avatar is a fallback if loading or WebGL skinning fails.
- New `public/model-preview.html` gives a browser-viewable rotating model preview, with Front/Side/Back buttons and talking/color toggles. This is a graphics preview only, not desktop VR gameplay.
- Bumps `/health` and client asset cache versions to **20.2.0** and serves GLB as `model/gltf-binary`.

## How to deploy on your existing Render service

1. On a Mac, unzip `Frogy_v20_2_Complete.zip`.
2. In GitHub Desktop choose Repository > Show in Finder. Place the **complete** `Frogy_v20_2` folder next to `Frogy_v20_1`, *not inside it*. Do not replace your previous version.
3. Return to GitHub Desktop, select the new `Frogy_v20_2` files, Commit to main, then Push origin.
4. In Render Dashboard > Frogy-VR > Settings > Root Directory, enter exactly `Frogy_v20_2` (only after Step 3). Save changes; verify the Deploys tab says Live.
5. Open `https://frogy-vr.onrender.com/health` to verify version `20.2.0`. Open `https://frogy-vr.onrender.com/model-preview.html` on Mac and inspect the model, including the automatic blink and talking toggle.
6. Finally open the SAME website's PLAY IN VR option inside Quest Browser and test with at least two headsets or the game's spectator/camera mode. Remote player avatars are visible to others, not covering the wearer's own view.

If v20.2 fails, switch Root Directory back to `Frogy_v20_1`; your previous folder stays in GitHub.

## Verification and caveats

- Confirmed Node JavaScript syntax. Confirmed the GLB is parseable and includes 29,422 triangles, 20 joints, skin matrices, color texture, Blink and Talk animation tracks.
- Focused automated test checks the GLB's geometry, animation keyframes, skeletal matrix math, and simulated WebGL upload/draw calls. It is **not a physical Quest rendering test**.
- Headless Chromium graphics rendering was unavailable in this environment. The appearance, VR controller-arm fit, frame rate with up to eight frogs, and eyelid/mouth visibility remain to be checked on Quest.
- Legacy game regression suite has failures from v20.1-era movement test expectations; no claim of full regression success. We have not changed locomotion or collision in this version.
- Game uses WebGL1, not a generic Three.js/Unity GLB viewer. If device shaders don't support bone animation, game falls back to the older procedural frog instead of stopping VR.

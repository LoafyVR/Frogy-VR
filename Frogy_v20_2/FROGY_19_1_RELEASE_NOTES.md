# Frogy 19.1 — Quest visual hotfix (experimental)

## What the new 145-second Quest recording shows
- At approximately 10–30 seconds there are cyan pointing beams visible continuously during normal gameplay.
- At approximately 35–43 seconds, a close frog model fills almost the entire headset view.
- At approximately 130–140 seconds, Camera Lab's handheld phone appears dark and obstructs unrelated menu buttons.
- The Quest system launcher visible near the start is Meta's overlay, not a Frogy UI; the website cannot prevent that system overlay.

## Targeted fixes (visual only)
1. Keep both controller pointing beams out of the arena during ordinary gameplay. Shorter, dimmer targeting guides remain available near lobby interaction props; VR menu pointers are unaffected.
2. Do not render another frog when the player's camera is *inside its visual head/body*. Other frogs remain visible at normal combat distances. Third-person Camera Lab rendering does not cull these avatars.
3. Place the camera-phone's preview on the phone's actual front face at any yaw, instead of a fixed world-space Z offset. Follow the parked camera's original target so a dropped phone does not rotate as the player moves.
4. Hide the phone prop while any VR menu is open. Its camera-preview page remains available under X → CAMERA; grab and reposition the phone when the menu is closed.
5. Bump the deployment version to 19.1.0.

## Strict preservation
- `public/movement.js` is byte-identical to Frogy 19, SHA256 `2a7a0289f698cb0abddda6631b56993167f1d073ce38fb58bd05268a18f4957a`.
- Server game logic, weapons, tongue grapple, map layout, account saves, medals/badges and monster AI are unchanged from 19.
- These are *visual presentation* changes, not confirmed fixes for unexplained physical Quest controller tracking issues. They need headset validation.

## Testing
- 18 of 21 selected tests pass in the current build; the same three tests already fail in the unmodified Frogy 19 build because they expect older movement source patterns.
- New visual safety tests cover the four phone yaw orientations, close-camera culling thresholds, menu hiding, ray visibility and movement source hash.
- This release was not validated in a Quest headset. If the phone remains dark, capture the Camera Lab status message and a short test video.

# FROGY v20.3 — Quest body, hands, ground contact & camera hotfix

This complete source replaces v20.2 **as an additional folder**, while preserving the v20.2 frog GLB, Blink, Talk, tongue wiggle, multiplayer, both currencies, menus, maps and PC game. No new accounts, servers or deployment services required.

## Changes based on the player's actual Quest v20.2 report

1. **Duplicate self in camera:** Removed the second `frog(own,t)` rendering call from Camera Lab. The scene renderer alone owns the self avatar. Camera Lab passes the tracked headset to the renderer so it uses the correct physical X/Z offset.
2. **Body not facing headset:** The `trackedBodyPose()` routine existed but was not called! Now called every VR frame and yaw follows headset smoothly at up to 15/s. Body rotation is sent to other clients. When in first-person you see the body from the head, not a separate third-person head mesh.
3. **First-person Claude torso / actual textured hands:** The skinned GLB renderer now masks the head/shoulders/arms in first-person, rendering only the textured torso. Its original, UV-textured hand triangles are independently extracted from the existing GLB at load time and attached to each controller grip, plus existing forearm segments. Fallback to the older paws if model data/tracking is missing. First-person head never renders across the headset lenses; full frog still renders for cameras/other players.
4. **Real floor contact rather than ghost pushing:** The old movement projected an invisible hand probe up to ~1 metre under the physical controller. That is now removed; floor pushing requires the visible paw within 18cm of the actual floor/platform, while wall contact stays physical. At XR entry the **whole tracking space (headset and both controllers together)** is calibrated down once from the standing headset height so comfortable lowered paws physically match the *visible* frog floor. This calibration is not reapplied during movement (avoids per-frame vertical snapping). Normal avatar floor collision (`vrPos.y = 0`) and parkour landings stay in force. There is no teleporting paw.
5. **Matching model height:** The survivor model scale adapts to the calibrated headset/virtual body height. A validated `avatarScale` is synchronized for peers (1.25–2.65). Head, hand and body positions are derived from the same frame.
6. **Blink unchanged**: Rig Blink and Talk with tongue jiggle left unchanged, as requested.
7. Version/cache bumped to `20.3.0`; PC and VR still use the same website.

## IMPORTANT limitations

The new lower point of view and floor calibration are a significant comfort change: **Quest hardware test required.** Some real heights/Quest tracking origins may need another calibration pass. If the virtual floor feels too high or too low, do not increase movement strength at random; send the Quest model, whether standing, and a short clip of both hands at rest and during contact. Camera Lab has not been validated in a real headset. The GLB shader's head/arm masking and textured paws were checked with simulated rendering, **not live GPU/Quest rendering**. Keep v20.2 as rollback.

## Install on the same GitHub and Render service

1. Unzip `Frogy_v20_3_Complete.zip` on your Mac.
2. In GitHub Desktop, Repository → Show in Finder. Put the **whole** `Frogy_v20_3` folder beside `Frogy_v20_2` at the **repository root**, not inside v20.2.
3. GitHub Desktop → Commit to main → Push origin.
4. Render Dashboard → existing Frogy-VR service → Settings → Root Directory → `Frogy_v20_3` → Save. Confirm the new deploy says Live; verify `https://frogy-vr.onrender.com/health` says version 20.3.0.
5. On Quest, fully close old Frogy tabs and open the regular website; choose PLAY IN VR. Test floor contact first, then A jump and X menu, then camera mode. In a 2-player lobby verify one owner frog in footage, body turns with head, two matching paws, other players see the correct movement.

For rollback set Render Root Directory back to `Frogy_v20_2` without deleting either folder. Never upload `data/profiles.json`, `.env`, tokens or node_modules. Render's default filesystem may still erase accounts on restart unless persistent storage is configured.

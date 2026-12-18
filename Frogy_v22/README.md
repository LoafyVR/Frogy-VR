# Frogy v20.3 — complete VR and PC game

**Read `FROGY_V20_3_RELEASE_NOTES.md` first.** It explains the new Quest fixes, the limitations of automated testing, and how to deploy safely.

Contains the full multiplayer Render/WebXR Quest game, the PC Pond Hop game, Claude's original rigged frog GLB, the Blink/Talk/tongue animations and the Camera Lab beta. The PC game and VR game both use the same Frogy Render website.

## Upload on Mac

1. Unzip `Frogy_v20_3_Complete.zip`.
2. In GitHub Desktop choose **Repository → Show in Finder**. Copy the complete `Frogy_v20_3` folder alongside `Frogy_v20_2` at repository root.
3. In GitHub Desktop choose **Commit to main**, then **Push origin**.
4. In the existing Render Frogy-VR service open **Settings → Root Directory**, enter exactly `Frogy_v20_3`, and Save.
5. Confirm **Deploys → Live** and `https://frogy-vr.onrender.com/health` shows `20.3.0`.
6. Test inside Quest Browser. If something gets worse, set Render Root Directory back to `Frogy_v20_2` and redeploy.

## Local code checks

Node.js 22+: `npm install`, `node --test test/v20_3_vr_regressions.test.js test/v20_2_claude_model.test.js test/v20-pc-homepage.test.js`, `npm start`.

These checks do not prove that Meta Quest physical movement, rendering, or Camera Lab works. The full older test suite still contains outdated assertions and is not fully passing.

**Safety:** Never upload `data/`, `profiles.json`, `.env`, passwords or private tokens. Use Render Postgres or a persistent disk for account durability.

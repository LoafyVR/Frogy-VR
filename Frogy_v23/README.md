# Frogy v23 — full game for Render/WebXR and PC

**Read `FROGY_V23_RELEASE_NOTES.md` and `QUEST_V23_TEST_CHECKLIST.md` before deployment.**

This folder is the full Frogy Node.js/WebSocket server, Quest Browser VR game, existing PC Pond Hop game, the rigged survivor frog, and the newly integrated Mega Frog. It is **not** a partial patch kit or an installable APK.

### Deploy

Unzip the complete ZIP, copy the `Frogy_v23` folder into your existing GitHub Desktop repo, **Commit to main → Push origin**. In the pre-existing Render service enter exactly **`Frogy_v23`** under **Settings → Root Directory**. Verify Render is **Live**, then check `https://frogy-vr.onrender.com/health` reports `23.0.0`. Keep `Frogy_v22` for rollback.

### Test

Node 22+: `npm install`, `node --test test/v23-monster-model.test.js test/v23-dismemberment.test.js test/v23-integration-checks.test.js test/v23-finger-rig.test.js test/v23-network-motion.test.js test/v21-aftermath-network.test.js`, then `node server.js`. Hardware Quest testing is needed before production use.

**Do not commit secrets or persistent user data.** Use Render Postgres or an actual persistent volume. The default Render service filesystem is ephemeral.

# Frogy v20 — complete website release

This folder includes the complete original Frogy v19.1 Render/WebXR game and its existing files, with a separate 2D Pond Hop PC game added under public/pc/. Both are served on the same website/service.

## Simplest GitHub + Render deployment

1. Unzip Frogy_v20_Complete.zip on your Mac.
2. Open your EXISTING Frogy-VR GitHub repository. At the repository TOP LEVEL, use Add file → Upload files, and drag the *Frogy_v20* folder contents preserving the Frogy_v20 directory structure (GitHub web uploads of folders work by dragging the whole folder). Check the paths before committing: Frogy_v20/package.json, Frogy_v20/server.js, Frogy_v20/public/index.html, Frogy_v20/public/pc/index.html. Do not upload the ZIP as a single file.
3. Commit the new files.
4. In your EXISTING Render Frogy-VR web service, Settings → Root Directory, set to exactly Frogy_v20, and save. The root is relative to your GitHub repository root. If it was nested somewhere else, use that full relative path instead.
5. On Render, confirm the latest deploy is Live and starts the Node server. Do not create a new service.
6. On your Mac open https://frogy-vr.onrender.com/ : it should say FROGY v20 and show PLAY ON PC and PLAY IN VR. Click PLAY ON PC. Also visit https://frogy-vr.onrender.com/pc/ .
7. On Meta Quest Browser, the VR button should work as before; actual hardware movement/camera needs Quest testing.

## Recovery

The previous Frogy_19_1_Quest_Visual_Fixes GitHub folder remains intact. If v20 fails, set Render Root Directory back to Frogy_19_1_Quest_Visual_Fixes and deploy again.

## Data caution

Never upload data/profiles.json, accounts data, environment files, tokens or passwords. Existing Render DATABASE_URL and runtime data storage settings should stay unchanged.

## Technical notes

The PC game is standalone vanilla JS canvas and CSS. It doesn't replace or reconfigure the original WebXR client. The homepage retains the original #vrOnlyEnter button ID for headset bootstrap logic. Node server serves /pc/index.html and its assets as ordinary static files. No account/economy linkage between PC and VR is provided.

## Verification

New v20 homepage/PC integration test passed; local Node server served homepage, health status and PC files. Full legacy v19.1 regression suite includes older tests that fail even on unchanged v19.1-era code (for example, assertions about movement and cosmetic counts); the combined v20 build is **not certified as passing the entire suite**, nor was it tested on a Quest headset.

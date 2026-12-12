FROGY v20 — PC GAME + TWO PLAY BUTTONS
=====================================
This is an ADDITIVE UPGRADE for the existing v19.1 code, not a replacement
server and NOT a live deployment. Do not upload this ZIP as Render's root.

WHAT IS INCLUDED
- public/pc/ : a playable 3-level browser game at /pc/
- public/v20-launcher.js : visible PLAY ON PC button added beside the VR launcher
- standalone/Frogy_v20_PC_Browser_Test.html : open on your Mac to test PC game locally
- upgrade_v19_to_v20.py : safely adds these files to a local v19.1 source folder

EASIEST MANUAL DEPLOYMENT (IN GITHUB)
1. Open https://github.com/LoafyVR/Frogy-VR
2. Open the existing folder Frogy_19_1_Quest_Visual_Fixes, then public.
3. Copy the 'pc' folder and 'v20-launcher.js' into THAT public folder.
   GitHub's web uploader can upload multiple files; preserve the pc subfolder.
4. In THAT SAME public/index.html, insert BEFORE </head>:
   <script src="/v20-launcher.js?v=20" defer></script>
5. Commit the changes in GitHub. Since Render currently points at the v19.1
   folder, it should deploy the new commit automatically.
6. Verify the Render deploy is Live, then open
   https://frogy-vr.onrender.com/pc/?version=20
   in Chrome on your Mac. You should see Frogy Pond Hop. At home page, see
   PLAY ON PC and FROGY v20 • PC mode added.

OPTIONAL LOCAL AUTOMATIC UPGRADE
If you download/extract your existing v19.1 source folder, run:
  python3 upgrade_v19_to_v20.py /path/to/Frogy_19_1_Quest_Visual_Fixes
This updates your local copy and keeps index.html.bak.v19.1.

IMPORTANT
- v19.1 is not accessible to this chat, so full integration is not verified.
- A successful Render 'Live' log doesn't confirm that the Quest loaded latest JS.
- The PC game is independent, so it is a good browser deployment check.
- Do not upload any data/profiles.json, secrets, .env or node_modules.

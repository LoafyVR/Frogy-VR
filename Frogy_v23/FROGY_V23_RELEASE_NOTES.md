# Frogy v23 — Mega Frog, Dismemberment, First-Person and Multiplayer Beta

**Based on the full Frogy v22 game folder and the user-supplied `frogy_mega_monster.glb`.** This ZIP is a complete Render service and the existing PC mini-game, not a patch kit. There are no physical-Quest rendering/performance guarantees.

## Implemented

1. **New Mega Frog art:** the supplied 19,630-triangle, 45-joint textured glTF model is loaded and displayed as the monster; procedural avatar is retained as a safe fallback. The custom WebGL1 path uses per-primitive GPU palettes (at most 20 skin matrices, observed maximum 14 for the monster), including float skin weights. Its jaw/blink and independent trigger/grip/thumb clips are connected to game data. Critically, the mesh nodes repeat some *bone names*; the loader now resolves the actual skin-joint nodes so the jaw/finger animations operate correctly. The model's left/right hand/claw meshes are also used in first-person.
2. **Localized monster injuries:** server-derived shot impact zones can track head, left/right hand/arm, or torso. Repeated qualifying damage on a monster arm detaches only that arm, disables its controls and attacks, and spawns a throwable arm part. Monster arms regenerate after about **14 seconds** so an arm-loss can't leave the only hunter permanently unable to play. Ordinary damage still reduces monster HP. Shots cannot simply request a chosen hit zone from the client.
3. **Survivor dismemberment without instant full-body disappearance:** a monster's left-hand rip detaches one arm at a time while the other arm remains usable; subsequent rips can detach separate torso chunks. The removed arm cannot move, grab or attack, including during network synchronization. A monster's chomp can detach the head and eliminate the survivor; **only the head** drops rather than all arms and pieces exploding. Lethal body hits leave a corpse during the aftermath; arm loss itself does not automatically trigger a later bleed-out death. Detached parts keep the existing networked grab/drop/throw and blood-puddle behavior.
4. **First-person avatar and ground fix attempt:** restores only the front-facing torso panels and connected arms, keeps the head and interior core hidden, and uses a near-camera clip to reduce inside-the-body views. Removes an incorrect local-floor headset-height subtraction that could put the headset ~0.9m below the real tracked floor. **`public/movement.js` remains byte-for-byte identical to v22**; the reference-space correction nonetheless changes headset/hand coordinates, so it needs a new hardware test.
5. **Finger controls:** trigger, grip and face-button values remain separately sampled from both Quest controllers. Survivor rig channels were reassigned based on the player's headset feedback, and the monster has independent index/grip/thumb bones. Orientation follows tracked controller grip basis. Hand size/orientation still need a physical headset check.
6. **Microphone:** preserves a user's explicit opt-in in browser localStorage, and tries to reactivate on the next VR entry/rejoin if previously enabled. Quest Browser owns permission and may still require interaction. Your own frog's mouth is driven by local mic volume even in a solo lobby; remote mouths use their own networked values.
7. **Multiplayer appearance:** compact validated motion messages now travel between the room's larger state messages, and other frogs' tracked hands and positions are smoothed. This is a visual networking improvement, not a guarantee of zero Internet delay or optimized voice transport.
8. **Preserved:** v21/v22 lobby voting and game-end timers, the live dressing mirror, the PC game, Crickets/Dabloons, private rooms and menu movement, and the eight-second aftermath before returning to the lobby. `movement.js` SHA-256 is `b1e2ecc4ae305bdc2564baa879f4cd16b61e060b6732a05f6e31f6cb02aefbfc`.

## Limitations and important unresolved items

- No physical Quest 2/3/3S playtest was possible. **Controller-to-hand orientation, first-person torso visibility, arm animations, floor feeling, monster appearance, WebGL shader performance, and multi-Quest smoothness are NOT hardware verified.** Automated mock-WebGL and real WebSocket tests are not headset tests.
- The supplied survivor GLB is still the **original** `frogy_survivor_finger_rig.glb`, not the repaired model from Claude that was requested later. The code hides the obvious internal core and first-person back panels, but some shoulder/cap clipping can remain until a corrected GLB is received. Do not claim all red protrusions are solved.
- A complete art-directed redesign of Rotwood Swamp, Gravebell Cemetery and Hollow Creek Facility is not included; no new modular environment assets were supplied. Existing scenery stays intact so movement/collisions don't regress.
- This is prototype-level physics, not a full ragdoll/soft-body simulation. Torso chunks are discrete throwable props; dropped intact character bodies are visually persistent but not physically simulated ragdolls.
- First-time microphone use still requires the user's permission. Previously enabled mic preferences on pre-v23 versions were not persisted by those older versions, so the first enable in v23 needs a tap.
- The previous full legacy test suite contains contradictory historical expectations, including old full-body explosions, always-hidden first-person torsos and old finger mapping. Only the specific focused tests listed below were validated. Legacy full-suite success is **not** claimed.

## Local checks

```bash
node --test test/v23-monster-model.test.js test/v23-dismemberment.test.js test/v23-integration-checks.test.js test/v23-finger-rig.test.js test/v23-network-motion.test.js test/v21-aftermath-network.test.js
node --check public/frog-model.js
node --check public/game.js
node --check server.js
npm start
```

Local HTTP smoke tests verified `/health` (23.0.0), `/`, `/pc/`, `/model-preview.html`, the Mega Frog GLB and the survivor GLB all respond with 200.

## Mac deployment — existing GitHub/Render service

1. Unzip `Frogy_v23_Complete.zip`. Copy the entire `Frogy_v23` folder into the root of your EXISTING `Frogy-VR` GitHub Desktop repository alongside `Frogy_v22`.
2. **Commit to main → Push origin**. Do not discard `Frogy_v22`.
3. In **Render → Frogy-VR → Settings → Root Directory**, enter exactly `Frogy_v23`; save and wait for deployment to be **Live**.
4. Confirm `https://frogy-vr.onrender.com/health` shows `"version":"23.0.0"` and visit `/model-preview.html` to select the Mega Frog in the model picker.
5. Test on Meta Quest Browser using the checklist. If movement worsens, switch Render's Root Directory back to `Frogy_v22` and deploy that folder again.

**Account durability:** do not put `data/`, profile JSON, auth tokens or `.env` in GitHub. On Render, configure Postgres `DATABASE_URL` or a real persistent disk for retained player progress.

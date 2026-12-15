# Frogy v20.1 — implementation and testing status

Changes implemented in this build:
- Original VR and PC games live on the same website, with 20.1 identifiers.
- VR menu restores distinct visible Profile, Cosmetics, Dress Up, Inventory, Tools, Quests, Players, Friends, Codes, Room PC, Camera, Settings, Account and Help buttons.
- Code-only TUFF chest badge removed from the buyable shop listing. Existing server-side redemption and equipped badge remain.
- Handheld camera now preserves controller aim when dropped instead of following the head; phone preview uses landscape 16:9 geometry. Physical Quest orientation and capture still require validation.
- Shortened role and winner overlays to about 2 seconds; shorter quest-complete toasts.
- Remote frog positions and heading now use render-only exponential smoothing, preserving server game logic. This does not solve all network latency; check with multiple real headsets.
- Removed the exact VR visual snap: floor contact no longer rewrites visible paw Y to ground. The waist-height collision probe remains invisible; existing first-person arm rods stay enabled. Strengthened lobby parkour body cylinder hitboxes; parkour and Quest comfort still require real testing; no claim of perfect physics.
- PC mini-game improved with three VR-map-themed stages, level selection, XP progression, more platform routes, better collectible placement and different enemy archetypes.

Unverified: Real Quest headset contact and climbing, remote arms under lag, handheld camera in both eyes, account persistence after a Render restart, and multiplayer internet conditions. Do not call these fully fixed before headset testing.

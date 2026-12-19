# Frogy v21 — Quest acceptance checklist

For each check mark PASS or FAIL and note your Quest model. Do not infer success from Render “Live.”

- [ ] In Quest, movement feels **identical to the approved v20.4**. Test alternate hand-pushes on ground and wall, jump with A, push while menu is open; no new invisible-floor movement issues.
- [ ] Headset view never shows the inside of the frog torso or head while looking down. Two forearms lead to two controller-tracked hands, with no visible wrist gap.
- [ ] The hands rotate with your physical controller grip, rather than facing sideways. Trigger/grip/thumb button values change finger pose (still approximate until Claude's new articulated GLB is supplied).
- [ ] In camera and mirror: exactly one whole frog is visible; survivors and lobby dummy are noticeably smaller; frog body stays the same visual size when you squat or stand.
- [ ] Solo lobby: display says WAITING FOR MORE FROGS above voting. With 2 players: starts 20-second server timer and counts down without blocking votes.
- [ ] Player returning to waiting lobby while a match continues sees ROUND ENDS IN mm:ss above the voting board and in Pond.
- [ ] Monster defeats last survivor: scene persists **8 seconds**, the HUD timer counts down, parts stay on the ground and can be grabbed and thrown; **then** everyone returns to intermission.
- [ ] Real round with timer reaching zero (without any last elimination) finishes normally.
- [ ] Blood droplets fall, land, and form puddles without bouncy red balls. Try low/balanced graphical settings and note FPS.
- [ ] Existing blink, voice opt-in, quests, Crickets, Dabloons, friends, cosmetics, PC game and cameras are unaffected.

If the game becomes unplayable, use Render Settings → Root Directory = `Frogy_v20_4`, save and redeploy; do not delete old code or user data.

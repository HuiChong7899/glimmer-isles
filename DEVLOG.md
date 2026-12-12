# Development log

## Milestone 1: Phase 1 playable level (World 1-1 "Meadowtop Hills")

### Implemented
- **Engine**: Three.js r170 vendored locally, ES modules, no build step. Fixed 120 Hz physics step; rendering on requestAnimationFrame.
- **Collision**: custom world of yaw-rotated boxes, cylinders and ramps. Step-up, slope snapping, wall contacts (for wall jumps), ceiling hits (for crates), moving-platform carry including rotation, and analytic raycasts for camera collision.
- **Player (Pip)**: walk, run, sprint (Shift, or holding the stick at full tilt for 1.1 s on touch), acceleration and turn curves, skid on reversal. Variable-height jump, coyote time and jump buffering, 3-step jump chain, mid-air double jump, wall slide and wall jump, long jump, backflip, ground pound (hover, slam, shockwave), spin (attack and slower fall), stomp bounce, damage knockback with invulnerability.
- **Animation**: procedural squash and stretch, run cycle, arm swing, flips, long-jump dive, pound spin, wall-slide pose, skid lean, idle bob, blinking, leaf and scarf secondary motion, victory dance.
- **Camera**: lazy auto-follow behind the direction of travel, vertical anchoring (doesn't bob with every jump), look-ahead, swipe/mouse/gamepad orbit, zoom, collision pull-in, reset, screen shake, intro fly-in and victory orbit.
- **Level**: 6 connected areas: Start Meadow → Stepping Stones → Windmill Green (checkpoint) → Sky Ferry (sideways, lifting and rotating platforms) → Thornwood Hill (spinning log hazard) → Beacon Summit (goal).
- **Collectibles**: 127 glimmers in trails, arcs and rings, plus glimmers bursting out of crates and enemies (with a magnet). 3 hidden Sun Shards, 2 Life Leaves, an extra life every 50 glimmers.
- **Secrets**: hidden spring in a bush ring leading to the Cloud Garden; wall-jump chute; fading platforms leading to the Hidden Cove with a stump to pound.
- **Enemies**: Bumbleroot (patrols, avoids ledges), Grumpuff (spots you, hops with "!", charges, gives up and goes home), Buzzwing (flies loops, stomp for a big bounce). Defeat animations and respawn when you are away.
- **Objects**: breakable crates, springs, bounce flowers, moving/rotating/fading platforms, spinner hazard, checkpoint lantern, goal beacon, signs.
- **UI**: main menu over a live level backdrop, world select (5 worlds, 1 open), level select, settings, how to play, pause menu, HUD (hearts, lives, glimmers, shards, score, timer), toasts, floating score, level-complete summary with time and lives bonus, game over.
- **Settings**: music and SFX volume, mute, camera sensitivity and distance, auto camera, invert Y, joystick sensitivity, button size, touch controls auto/on/off, graphics auto/high/medium/low. Automatic quality drops a level if the frame rate stays under 40 fps.
- **Save**: localStorage holds settings, completed levels, best score and time, shards found and unlocks. Collected shards show as ghosts on replays.
- **Audio**: all synthesised: about 25 SFX plus original menu and level music.
- **Mobile**: floating joystick, multi-touch buttons, camera swipe, no page scrolling or zooming, safe-area insets, fullscreen and landscape lock attempted on start, rotate-your-phone screen in portrait, manifest and icons.

### Testing (headless Chromium, scripted, deterministic)
| Check | Result |
|---|---|
| Page loads, no JS errors or warnings from game code | Pass |
| Stands on ground, no falling through | Pass |
| Tap jump vs held jump apex | 1.8 vs 2.3–3.0 units: Pass |
| Double jump apex | 4.5 units: Pass |
| Jump chain heights (1st, 2nd, triple) | 2.7, 3.8, triple launch 18.8 vertical speed: Pass |
| Run / sprint speed | 9.0 / 12.5: Pass |
| Long jump distance | 16.1 units: Pass |
| Backflip height | 3.4 units: Pass |
| Ground pound state and landing | Pass |
| Wall-jump chute climb (top at 10) | Reached 11.8 with 3 wall jumps: Pass |
| Sideways platform carry | Player moved exactly with the platform (−5.34 / −5.34): Pass |
| Lift platform carry | +1.48 / +1.48: Pass |
| Rotating plank carry | Stayed on, radius kept at 3.0: Pass |
| Fading platform vanishes and returns | Pass |
| Crates break by ground pound and by head hit | Pass |
| Spring / bounce flower | Apex 10 / 6: Pass |
| Spring reaches Cloud Garden; shard and secret count | Pass |
| Stump pound reveals cove shard | Pass |
| Stomp enemy → bounce; side touch → damage | Pass |
| Grumpuff detects and chases | Pass |
| Buzzwing stomp bounce | Pass |
| Spinner damages | Pass |
| Fall into water → life lost → respawn | Pass |
| Checkpoint activates and moves respawn | Pass |
| Goal → victory → completion summary | Pass |
| 8 restarts: geometry count stable (159), objects not duplicated | Pass |
| Emulated Pixel 7 landscape: stick, jump while holding the stick (multi-touch), camera swipe, pause/resume, no scrolling | Pass |

### Fixes after first release
- Game over left the screen black after "Try again" or "Main menu": the death fade was never cleared. Starting a level now always clears it. Retested: both buttons show the game again.

### Known issues / limitations
- Not yet tested on a physical Android phone (needs you; see the README). The headless browser renders in software, so frame rates measured here say nothing about real devices.
- Canvas textures used for crates and signs are recreated on each restart (about 1 extra texture each time, freed when the level is disposed).
- "Continue" starts the first uncleared level; there is no mid-level save (checkpoints last only for the current attempt).
- Home-screen install as a standalone app needs HTTPS hosting; from a local IP it is a shortcut.
- Inside the claude.ai artifact viewer, fullscreen and orientation lock may be refused by the frame; the game still plays.
- World 1-2 onward and Worlds 2–5 are placeholders in the menus.

### Recommended next steps
1. Real-device feedback on movement feel, camera and button layout; then tune the constants in `js/game/player.js` (`P`) and `js/core/camera.js`.
2. Phase 2 polish: dust trails at sprint, footstep surfaces, better water edges, a short level intro banner, more animated scenery.
3. Then Phase 3: World 1-2 and onward.

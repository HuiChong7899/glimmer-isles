# Pip and the Glimmer Isles

An original 3D platform adventure for mobile browsers (Chrome on Android) and desktop.
You play Pip, a round sprout spirit with a leaf crown, crossing floating grassland islands
to reach the beacon at the summit, collecting glimmers and hunting for hidden Sun Shards.

All characters, art, music and level design are original. Everything is generated in code
(toon-shaded procedural models, Web Audio synthesised sound and music), so there are no asset files.

## Run it

It is a static site with no build step. Serve the folder over HTTP (ES modules don't load from `file://`):

```bash
cd glimmer-isles
python3 -m http.server 8080 --bind 0.0.0.0
```

- On the same computer, open <http://localhost:8080>.
- On an Android phone on the same Wi-Fi network, find the computer's local IP address
  (Windows: `ipconfig`; macOS: `ipconfig getifaddr en0`; Linux: `hostname -I`)
  and open `http://<that-ip>:8080` in Chrome. Allow port 8080 through the computer's firewall if it does not load.
- Turn the phone sideways. Tap **Start adventure** (this also starts sound and tries to go full screen).

### Install on the home screen
Chrome menu → **Add to Home screen**. Over plain `http://` on a local IP this creates a shortcut.
For a full install (standalone window, landscape lock from the manifest) the site must be served over **HTTPS**,
for example from any static host (GitHub Pages, Netlify, Cloudflare Pages): upload the folder as-is.
All paths are relative, so it works from a sub-folder.

## Controls

| Action | Touch | Keyboard | Gamepad |
|---|---|---|---|
| Move | Drag on the left half (floating stick) | WASD / arrows | Left stick |
| Run / sprint | Push the stick fully; keep running to sprint | Shift (sprint) | Full tilt |
| Jump (hold = higher) | Yellow ▲ | Space | A |
| Spin | Teal ↻ | J / F / E | X / B |
| Crouch / ground pound | Pink ▼ | K / C / Ctrl / X | Triggers / LB |
| Camera | Swipe the right half | Mouse drag, Q / V, wheel = zoom | Right stick |
| Reset camera | ⟲ | R | RB |
| Pause | ❚❚ | Esc / P | Start |

### Moves
- **Jump chain**: jump again right as you land while moving fast: higher jump, then a flip jump.
- **Double jump**: jump again in mid-air (once per jump; restored by wall jumps and bounces).
- **Wall jump**: push into a tall wall while falling to slide, then press Jump.
- **Long jump**: while running, hold Pound and press Jump.
- **Backflip**: standing still, hold Pound and press Jump.
- **Ground pound**: Pound in mid-air. Breaks crates, defeats enemies around you, wakes marked stumps.
- **Spin**: defeats nearby enemies and slows your fall (once per jump in the air).
- **Stomp**: land on enemies; hold Jump for a bigger bounce.

## Project structure

```
index.html            page, HUD, menus, touch buttons
css/style.css         all UI styling (responsive, safe-area aware)
manifest.webmanifest  home-screen install metadata
icons/                app icons
vendor/three.module.min.js   Three.js r170 (MIT), served locally
js/main.js            app shell: renderer, loop, menus, quality, progress
js/ui.js              screens, HUD, toasts, touch-control visuals
js/save.js            localStorage progress + settings
js/core/physics.js    custom collision world (boxes, cylinders, ramps), moving-platform carry, camera raycasts
js/core/input.js      keyboard, mouse, multi-touch joystick/buttons/camera swipe, gamepad
js/core/camera.js     third-person camera: lazy follow, vertical anchoring, collision, intro/victory shots
js/core/audio.js      synthesised SFX and step-sequenced original music
js/core/particles.js  pooled instanced particle effects
js/game/game.js       one level session: rules, scoring, lives, checkpoints, death, victory
js/game/player.js     player controller and procedural animation
js/game/enemies.js    Bumbleroot (patrol), Grumpuff (spot and chase), Buzzwing (flying)
js/game/objects.js    glimmers, pickups, moving/fading platforms, crates, springs, bounce flowers, spinner, checkpoint, goal, stump, trigger zones
js/game/models.js     procedural toon models and scenery builders, geometry merging
js/game/world.js      sky, sun, fog, water, clouds
js/game/level1.js     World 1-1 "Meadowtop Hills"
```

Adding a level: copy `level1.js`, change `id`, `name`, `spawn` and the `build()` contents,
then register it in `LEVELS`/`ORDER` in `js/main.js` and in `WORLDS` in `js/ui.js`.

## Debugging
`window.__app` exposes the running app in the browser console, e.g. `__app.game.player.pos`.

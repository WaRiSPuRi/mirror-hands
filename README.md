# Mirror Hands

Hand tracking for the Lululemon Mirror. A webcam on top of the Mirror watches
for hands, and the [Family Dashboard](https://github.com/WaRiSPuRi/FamilyDashboard)
runs underneath in Mirror mode.

Everything runs in the browser on the computer behind the Mirror. Camera
frames never leave it.

## What it does

| Gesture | Action |
| --- | --- |
| 👋 **Swipe left / right** | Next / previous family photo |
| 👍 **Hold a thumbs up** (about 1 s) | Tick off the top to-do |
| 👎 **Hold a thumbs down** | Undo that tick (within 5 minutes) |
| ✋ **Hold an open palm** | Play or pause the morning prayers |
| ✊ **Hold a fist** | Stop the prayers |
| 🤏 **Pinch and slide up / down** | Prayer volume |

A ring follows your hand and fills up while you hold a gesture, with a word
underneath saying what will happen.

**Wake-up:** after 90 seconds with nobody moving in front of the Mirror it
fades to a faint clock. It comes back as soon as someone walks up or raises
a hand.

**Morning prayers:** set a YouTube video or playlist link and a start time in
`config.js`. It starts by itself each morning, and with an open palm any time.

### Keys (for setup and testing)

| Key | |
| --- | --- |
| `P` | Play / pause prayers |
| `S` | Stop prayers |
| `C` | Switch camera |
| `H` | Show the hand skeleton |
| `←` `→` | Previous / next photo |

## Setup on the ThinkPad

1. Open the site with `Start Mirror.bat` (a Chrome app window with autoplay allowed).
2. Allow the camera the first time Chrome asks.
3. Type the family passcode once in the dashboard. It's remembered after that.
4. Click the tiny ⛶ in the bottom-right corner for full screen; `Esc` leaves.

If the wrong camera is used, press `C`, or change `camera.prefer` in `config.js`.

## Settings (`config.js`)

- `dashboardUrl`: the dashboard shown underneath.
- `camera.prefer`: words to look for in the camera's name (`ugreen`).
- `away.afterSeconds`: how long before the faint clock.
- `prayer.youtube`, `prayer.time`, `prayer.volume`.

Feel settings are at the top of `src/controls.js` (swipe distance, hold times)
and `src/presence.js` (how much movement wakes it).

## Project layout

```
index.html, styles.css, config.js
src/main.js        camera, tracking loop, drawing, actions
src/gestures.js    hand poses and tracking (from World in Your Hands, plus 👍 👎 ✊)
src/controls.js    swipes, holds and pinch-volume (pure logic)
src/presence.js    movement detection for wake-up (pure logic)
src/prayer.js      YouTube prayer player
src/filters.js     One Euro filter
vendor/mediapipe/  MediaPipe Tasks Vision 0.10.35 (Apache 2.0), served locally
assets/            hand_landmarker.task model
tests/             npm test, using real hand landmarks from MediaPipe sample photos
```

## Tests

```bash
npm test
```

## Credits

- Hand tracking: [MediaPipe](https://github.com/google-ai-edge/mediapipe) Hand Landmarker (Apache 2.0).
- Gesture code adapted from World in Your Hands.

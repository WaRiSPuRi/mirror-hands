// Mirror Hands: camera → hand landmarks → air controls, wake-up and prayers.
import { FilesetResolver, HandLandmarker } from '../vendor/mediapipe/vision_bundle.mjs';
import { HandTracker, HAND_CONNECTIONS } from './gestures.js';
import { AirControls } from './controls.js';
import { Presence, PRESENCE_CONFIG, toGray } from './presence.js';
import { PrayerPlayer } from './prayer.js';

const cfg = window.MIRROR_CONFIG || {};
const $ = (id) => document.getElementById(id);
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};

/* ---------------- Status line & toast ---------------- */
let statusTimer;
function status(msg, keep) {
  $('status').textContent = msg || '';
  clearTimeout(statusTimer);
  if (msg && !keep) statusTimer = setTimeout(() => ($('status').textContent = ''), 8000);
}
let toastTimer;
function toast(html, ms = 2600) {
  const t = $('toast');
  t.innerHTML = html;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ---------------- Dashboard (iframe) ---------------- */
const dash = $('dash');
const dashUrl = cfg.dashboardUrl || 'https://family-dashboard-two-eta.vercel.app/?mirror=1&embed=1';
const dashOrigin = new URL(dashUrl).origin;
dash.src = dashUrl;
function tellDashboard(cmd) {
  try { dash.contentWindow.postMessage({ source: 'mirror-hands', cmd }, dashOrigin); } catch {}
}
window.addEventListener('message', (e) => {
  if (e.origin !== dashOrigin || !e.data || e.data.source !== 'family-dashboard') return;
  if (e.data.type === 'toast') toast(e.data.html ? e.data.html : esc(e.data.text || ''));
});

/* ---------------- Away: faint clock ---------------- */
function tickClock() {
  const now = new Date();
  let h = now.getHours() % 12; if (h === 0) h = 12;
  $('away-time').textContent = `${h}:${String(now.getMinutes()).padStart(2, '0')}`;
  $('away-date').textContent = now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
}
tickClock();
setInterval(tickClock, 5000);

// Pixel shift: the faint clock and player drift a few pixels every few minutes,
// so nothing sits on exactly the same pixels for hours (avoids image retention).
{
  const R = 6, STEPS = 8;
  let step = Math.floor(Math.random() * STEPS);
  const shift = () => {
    step = (step + 1) % STEPS;
    const a = (step / STEPS) * Math.PI * 2;
    document.documentElement.style.setProperty('--sx', `${Math.round(Math.cos(a) * R)}px`);
    document.documentElement.style.setProperty('--sy', `${Math.round(Math.sin(a) * R)}px`);
  };
  shift();
  setInterval(shift, 3 * 60 * 1000);
}

const presence = new Presence({ ...PRESENCE_CONFIG, awayAfterMs: (cfg.away?.afterSeconds ?? 90) * 1000 });
presence.poke(performance.now()); // start awake so the passcode screen can be seen
function setAway(away) { document.body.classList.toggle('is-away', away); }

/* ---------------- Prayer player ---------------- */
const np = $('np');
function showVolume(v) { $('np-vol-bar').style.width = `${v}%`; }
const prayer = new PrayerPlayer($('np-video'), {
  url: cfg.prayer?.youtube,
  volume: cfg.prayer?.volume ?? 70,
  onState: (state, title) => {
    np.hidden = state === 'off';
    document.body.classList.toggle('np-paused', state === 'paused');
    if (title) $('np-title').textContent = title;
    if (state === 'playing') presence.poke(performance.now());
  },
  onError: () => status('That YouTube link could not be played. Check prayer.youtube in config.js.'),
});
showVolume(prayer.volume);

function startPrayers(reason) {
  if (!prayer.configured) {
    toast('Add the prayer YouTube link in <b>config.js</b> first');
    return;
  }
  presence.poke(performance.now());
  prayer.play().catch((e) => status(e.message));
  if (reason !== 'schedule') toast('<b>Playing</b> morning prayers');
}
setInterval(() => {
  const t = cfg.prayer?.time;
  if (!t || !prayer.configured) return;
  const now = new Date();
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  if (hhmm === t && store.get('mh_prayer_day') !== now.toDateString() && !prayer.active) {
    store.set('mh_prayer_day', now.toDateString());
    startPrayers('schedule');
  }
}, 15000);

/* ---------------- What each gesture does ---------------- */
function caption(gesture) {
  switch (gesture) {
    case 'thumbsUp': return 'Finish top task';
    case 'thumbsDown': return 'Undo';
    case 'openHand': return prayer.state === 'playing' ? 'Pause' : 'Play prayers';
    case 'fist': return prayer.active ? 'Stop' : '';
    default: return '';
  }
}
let volStart = 70;
function handle(ev) {
  presence.poke(performance.now());
  if (document.body.classList.contains('is-away')) return; // first wake up, then act
  if (ev.type === 'swipe') {
    tellDashboard(ev.dir === 'left' ? 'photo-next' : 'photo-prev');
  } else if (ev.type === 'hold') {
    if (ev.gesture === 'thumbsUp') tellDashboard('todo-done');
    else if (ev.gesture === 'thumbsDown') tellDashboard('todo-undo');
    else if (ev.gesture === 'openHand') {
      if (prayer.state === 'playing') { prayer.toggle(); toast('<b>Paused</b>'); }
      else startPrayers('hand');
    } else if (ev.gesture === 'fist' && prayer.active) { prayer.stop(); toast('<b>Stopped</b>'); }
  } else if (ev.type === 'volumeStart') {
    volStart = prayer.volume;
  } else if (ev.type === 'volume') {
    showVolume(prayer.setVolume(volStart + ev.delta * 100));
  }
}

/* ---------------- Hand cursor drawing ---------------- */
const canvas = $('hands');
const g = canvas.getContext('2d');
let debug = false;
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
}
addEventListener('resize', resize);
resize();

// Hands rarely reach the very edge of the camera view, so use the middle of it.
const toScreen = (x, y) => ({
  x: Math.min(1, Math.max(0, (x - 0.12) / 0.76)) * innerWidth,
  y: Math.min(1, Math.max(0, (y - 0.08) / 0.8)) * innerHeight,
});
let cursorAlpha = 0;
let lastCursor = null;
function draw(result, hands, frame) {
  g.clearRect(0, 0, innerWidth, innerHeight);
  const c = result.cursor;
  if (c) lastCursor = c;
  cursorAlpha += ((c ? 1 : 0) - cursorAlpha) * 0.25;
  if (cursorAlpha < 0.02 || !lastCursor || document.body.classList.contains('is-away')) return;
  const cur = lastCursor;
  const p = toScreen(cur.x, cur.y);
  const r = Math.max(18, innerWidth * 0.022);
  g.globalAlpha = cursorAlpha;
  // soft ring
  g.lineWidth = 2;
  g.strokeStyle = 'rgba(244,239,231,.55)';
  g.beginPath(); g.arc(p.x, p.y, r, 0, Math.PI * 2); g.stroke();
  if (cur.gesture === 'pinch') {
    g.fillStyle = 'rgba(233,196,126,.9)';
    g.beginPath(); g.arc(p.x, p.y, r * 0.35, 0, Math.PI * 2); g.fill();
  }
  // hold progress
  const label = caption(cur.holding || cur.gesture);
  if (cur.progress > 0 && label) {
    g.strokeStyle = '#e9c47e'; g.lineWidth = 4; g.lineCap = 'round';
    g.beginPath(); g.arc(p.x, p.y, r, -Math.PI / 2, -Math.PI / 2 + cur.progress * Math.PI * 2); g.stroke();
    g.font = `500 ${Math.round(innerWidth * 0.02)}px "Segoe UI", system-ui, sans-serif`;
    g.textAlign = 'center'; g.fillStyle = 'rgba(244,239,231,.9)';
    g.fillText(label, p.x, p.y + r + innerWidth * 0.03);
  }
  if (debug) {
    g.globalAlpha = 0.6; g.strokeStyle = '#e9c47e'; g.lineWidth = 1.5;
    for (const h of hands) {
      if (!h.fresh || !h.points) continue;
      const pts = h.points.map((q) => toScreen(q.x / frame.width, q.y / frame.height));
      for (const [a, b] of HAND_CONNECTIONS) { g.beginPath(); g.moveTo(pts[a].x, pts[a].y); g.lineTo(pts[b].x, pts[b].y); g.stroke(); }
    }
  }
  g.globalAlpha = 1;
}

/* ---------------- Camera ---------------- */
const video = $('cam');
let stream = null;
async function openCamera(deviceId) {
  if (stream) stream.getTracks().forEach((t) => t.stop());
  const { width = 1280, height = 720 } = cfg.camera || {};
  stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: deviceId ? { deviceId: { exact: deviceId }, width: { ideal: width }, height: { ideal: height } }
      : { width: { ideal: width }, height: { ideal: height } },
  });
  video.srcObject = stream;
  await video.play();
  const label = stream.getVideoTracks()[0]?.label || 'camera';
  status(`Camera: ${label}`);
  return label;
}
async function cameras() {
  return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
}
async function startCamera() {
  const saved = store.get('mh_camera');
  try {
    if (saved) {
      try { await openCamera(saved); return; } catch { /* unplugged: fall through */ }
    }
    const label = (await openCamera()).toLowerCase();
    // Labels are only readable after permission: now pick the preferred camera.
    const prefer = (cfg.camera?.prefer || []).map((s) => s.toLowerCase());
    const list = await cameras();
    const best = list.find((d) => prefer.some((p) => d.label.toLowerCase().includes(p)));
    if (best && !prefer.some((p) => label.includes(p))) {
      await openCamera(best.deviceId);
      store.set('mh_camera', best.deviceId);
    }
  } catch (e) {
    const msg = e && e.name === 'NotAllowedError'
      ? 'Camera blocked. Click the camera icon in the address bar, allow it, then reload.'
      : e && e.name === 'NotFoundError' ? 'No camera found. Plug in the USB camera and reload.'
      : e && e.name === 'NotReadableError' ? 'The camera is busy in another app. Close it and reload.'
      : `Camera problem: ${e && e.message}`;
    status(msg, true);
    throw e;
  }
}
async function nextCamera() {
  const list = await cameras();
  if (list.length < 2) return status('Only one camera found.');
  const cur = stream?.getVideoTracks()[0]?.getSettings().deviceId;
  const i = list.findIndex((d) => d.deviceId === cur);
  const next = list[(i + 1) % list.length];
  await openCamera(next.deviceId);
  store.set('mh_camera', next.deviceId);
}

/* ---------------- Main loop ---------------- */
const tracker = new HandTracker();
const controls = new AirControls();
const small = document.createElement('canvas');
small.width = 64; small.height = 36;
const sg = small.getContext('2d', { willReadFrequently: true });
let landmarker = null;
let lastDetect = 0, lastMotion = 0, lastVideoTime = -1;
let motionScore = 0;
let lastResult = { cursor: null, events: [] };

function loop() {
  requestAnimationFrame(loop);
  const now = performance.now();
  if (!video.videoWidth) return;
  const away = document.body.classList.contains('is-away');
  const frame = { width: video.videoWidth, height: video.videoHeight };

  // Movement check, 5 times a second.
  if (now - lastMotion > 200) {
    lastMotion = now;
    sg.drawImage(video, 0, 0, 64, 36);
    motionScore = presence.motion(toGray(sg.getImageData(0, 0, 64, 36).data));
  }

  // Hand tracking: every frame when awake, 4×/s when away.
  let hands = tracker.hands;
  if (landmarker && video.currentTime !== lastVideoTime && now - lastDetect > (away ? 250 : 30)) {
    lastDetect = now;
    lastVideoTime = video.currentTime;
    let res = null;
    try { res = landmarker.detectForVideo(video, now); } catch (e) { console.warn(e); }
    const dets = (res?.landmarks || []).map((lm, i) => ({
      // Flip left↔right so the camera matches the reflection.
      points: lm.map((q) => ({ x: (1 - q.x) * frame.width, y: q.y * frame.height, z: q.z * frame.width })),
      label: res.handednesses?.[i]?.[0]?.categoryName || '',
    }));
    hands = tracker.update(dets, now, Math.hypot(frame.width, frame.height));
    lastResult = controls.update(hands, now, frame, { audio: prayer.active });
    lastResult.events.forEach(handle);
  }
  draw(lastResult, hands, frame);

  const { state, changed } = presence.update(now, {
    motion: motionScore,
    hands: hands.filter((h) => h.fresh).length,
  });
  if (changed || document.body.classList.contains('is-away') !== (state === 'away')) setAway(state === 'away');
}

async function initTracking() {
  status('Loading hand tracking…', true);
  const fileset = await FilesetResolver.forVisionTasks(new URL('../vendor/mediapipe/wasm', import.meta.url).href);
  const options = (delegate) => ({
    baseOptions: { modelAssetPath: new URL('../assets/hand_landmarker.task', import.meta.url).href, delegate },
    runningMode: 'VIDEO',
    numHands: 2,
    minHandDetectionConfidence: 0.6,
    minHandPresenceConfidence: 0.6,
    minTrackingConfidence: 0.5,
  });
  try {
    landmarker = await HandLandmarker.createFromOptions(fileset, options('GPU'));
  } catch (e) {
    console.warn('GPU hand tracking unavailable, using CPU.', e);
    landmarker = await HandLandmarker.createFromOptions(fileset, options('CPU'));
  }
  status('');
}

/* ---------------- Keys, mouse, full screen ---------------- */
let pointerTimer;
addEventListener('mousemove', () => {
  document.body.classList.add('pointer-awake');
  presence.poke(performance.now());
  clearTimeout(pointerTimer);
  pointerTimer = setTimeout(() => document.body.classList.remove('pointer-awake'), 3000);
}, { passive: true });
addEventListener('keydown', (e) => {
  presence.poke(performance.now());
  if (e.target !== document.body) return;
  const k = e.key.toLowerCase();
  if (k === 'p') prayer.active ? (prayer.state === 'playing' ? prayer.toggle() : prayer.play()) : startPrayers('key');
  else if (k === 's') prayer.stop();
  else if (k === 'c') nextCamera().catch((err) => status(err.message));
  else if (k === 'h') { debug = !debug; status(debug ? 'Hand skeleton on (H to hide)' : ''); }
  else if (k === 'arrowright') tellDashboard('photo-next');
  else if (k === 'arrowleft') tellDashboard('photo-prev');
});
$('fs').onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => {});
};

// For testing from the browser console: mirrorHands.handle({ type: 'swipe', dir: 'left' })
window.mirrorHands = { handle, presence, setAway, prayer };

/* ---------------- Start ---------------- */
(async () => {
  try {
    await startCamera();
    await initTracking();
  } catch (e) {
    console.warn(e);
    if (!$('status').textContent) status(`Hand tracking could not start: ${e.message}`, true);
  }
  requestAnimationFrame(loop);
  // A clean reload each night keeps a weeks-long session healthy.
  const booted = Date.now();
  setInterval(() => {
    if (new Date().getHours() === 3 && Date.now() - booted > 2 * 3600 * 1000 && !prayer.active) location.reload();
  }, 60 * 1000);
})();

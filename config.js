// ── Mirror Hands settings ───────────────────────────────────────
window.MIRROR_CONFIG = {
  // The Family Dashboard shown behind the hand controls.
  dashboardUrl: "https://family-dashboard-two-eta.vercel.app/?mirror=1&embed=1",

  // Camera: the first camera whose name contains one of these wins.
  // Press C on the Mirror to switch cameras.
  camera: { prefer: ["ugreen", "usb"], width: 1280, height: 720 },

  // Show only a faint clock after this long with nobody in front.
  away: { afterSeconds: 90 },

  // Morning prayers (YouTube video or playlist link).
  prayer: {
    youtube: "https://www.youtube.com/watch?v=3sCYDqIRm80",
    time: "06:30",        // starts by itself at this time (24 h); "" to turn off
    volume: 70,           // 0–100
  },
};

// Morning prayer player: a small YouTube player in the corner of the Mirror.
// Starts by itself at the set time each morning, and by hand (✋ hold).

let apiReady = null;
function loadYouTubeApi() {
  if (apiReady) return apiReady;
  apiReady = new Promise((resolve, reject) => {
    if (window.YT && window.YT.Player) return resolve(window.YT);
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { prev && prev(); resolve(window.YT); };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { apiReady = null; reject(new Error('YouTube could not be reached')); };
    document.head.appendChild(s);
  });
  return apiReady;
}

/** Pull a video id and/or playlist id out of any YouTube link. */
export function parseYouTube(url) {
  if (!url) return null;
  try {
    const u = new URL(url.trim());
    const list = u.searchParams.get('list');
    let video = u.searchParams.get('v');
    if (!video && u.hostname.endsWith('youtu.be')) video = u.pathname.slice(1).split('/')[0];
    if (!video) {
      const m = u.pathname.match(/\/(?:embed|shorts|live)\/([\w-]{6,})/);
      if (m) video = m[1];
    }
    if (!video && !list) return null;
    return { video: video || null, list: list || null };
  } catch {
    return null;
  }
}

export class PrayerPlayer {
  /**
   * @param el      element that holds the player
   * @param opts    { url, volume (0-100), onState(state, title) }
   */
  constructor(el, opts) {
    this.el = el;
    this.opts = opts;
    this.src = parseYouTube(opts.url);
    this.player = null;
    this.state = 'off';      // off | loading | playing | paused
    this.volume = opts.volume ?? 70;
  }

  get configured() { return !!this.src; }
  get active() { return this.state === 'playing' || this.state === 'paused' || this.state === 'loading'; }

  _set(state) {
    this.state = state;
    let title = '';
    try { title = this.player?.getVideoData?.().title || ''; } catch {}
    this.opts.onState && this.opts.onState(state, title);
  }

  async play() {
    if (!this.src) throw new Error('No prayer link set yet');
    if (this.player && this.state !== 'off') {
      this.player.playVideo();
      return;
    }
    this._set('loading');
    const YT = await loadYouTubeApi();
    const host = document.createElement('div');
    this.el.replaceChildren(host);
    const playerVars = { autoplay: 1, controls: 0, disablekb: 1, modestbranding: 1, rel: 0, playsinline: 1 };
    if (this.src.list) { playerVars.listType = 'playlist'; playerVars.list = this.src.list; }
    this.player = new YT.Player(host, {
      width: '100%', height: '100%',
      videoId: this.src.video || undefined,
      playerVars,
      events: {
        onReady: (e) => { e.target.setVolume(this.volume); e.target.unMute(); e.target.playVideo(); },
        onStateChange: (e) => {
          const S = YT.PlayerState;
          if (e.data === S.PLAYING) this._set('playing');
          else if (e.data === S.PAUSED) this._set('paused');
          else if (e.data === S.ENDED) {
            // A playlist moves on by itself; a single video ends the session.
            if (!this.src.list) this.stop();
          }
        },
        onError: () => { this.stop(); this.opts.onError && this.opts.onError(); },
      },
    });
  }

  toggle() {
    if (this.state === 'playing') { this.player.pauseVideo(); return 'paused'; }
    this.play();
    return 'playing';
  }

  stop() {
    try { this.player && this.player.destroy(); } catch {}
    this.player = null;
    this.el.replaceChildren();
    this._set('off');
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(100, Math.round(v)));
    try { this.player && this.player.setVolume(this.volume); } catch {}
    return this.volume;
  }
}

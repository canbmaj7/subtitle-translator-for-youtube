// MAIN world: oynatıcının kendi altyazı isteklerini yakalar ve altyazıyı gerekirse açtırır.
(() => {
  const TAG = 'yt-tr-ext';
  const isTT = (u) => typeof u === 'string' && u.includes('/api/timedtext');
  const readMeta = (v) => {
    if (!v) return null;
    try {
      const p = document.getElementById('movie_player');
      const pr = p && p.getPlayerResponse && p.getPlayerResponse();
      const vd = pr && pr.videoDetails;
      if (!vd || !vd.videoId || vd.videoId !== v) return null;
      return {
        videoId: vd.videoId,
        title: typeof vd.title === 'string' ? vd.title : '',
        channel: typeof vd.author === 'string' ? vd.author : '',
        description: typeof vd.shortDescription === 'string' ? vd.shortDescription.slice(0, 400) : '',
      };
    } catch (_) {
      return null;
    }
  };
  const report = (u, body) => {
    try {
      const parsed = new URL(u, location.href);
      const meta = readMeta(parsed.searchParams.get('v'));
      window.postMessage({ source: TAG, type: 'timedtext', url: parsed.href, body: body || null, meta }, '*');
    } catch (_) {}
  };

  const origFetch = window.fetch;
  window.fetch = function (input) {
    const p = origFetch.apply(this, arguments);
    try {
      const u = typeof input === 'string' ? input : input && input.url;
      if (isTT(u)) {
        p.then((res) => res.clone().text().then((t) => report(u, t), () => report(u))).catch(() => report(u));
      }
    } catch (_) {}
    return p;
  };
  const origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (m, u) {
    try {
      if (isTT(String(u))) {
        const url = String(u);
        this.addEventListener('load', () => {
          let body = null;
          try {
            if (this.responseType === '' || this.responseType === 'text') body = this.responseText;
            else if (this.responseType === 'arraybuffer') body = new TextDecoder().decode(this.response);
            else if (this.responseType === 'json') body = JSON.stringify(this.response);
          } catch (_) {}
          report(url, body);
        });
      }
    } catch (_) {}
    return origOpen.apply(this, arguments);
  };

  // content.js'ten gelen komutlar
  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.source !== TAG + '-cmd') return;
    const p = document.getElementById('movie_player');
    if (!p) return;
    if (e.data.type === 'ensureCaptions') {
      try {
        const pr = p.getPlayerResponse && p.getPlayerResponse();
        const fromResp = (pr && pr.captions && pr.captions.playerCaptionsTracklistRenderer && pr.captions.playerCaptionsTracklistRenderer.captionTracks) || [];
        const fromOpt = (p.getOption && p.getOption('captions', 'tracklist')) || [];
        const tracks = Math.max(fromResp.length, fromOpt.length);
        if (tracks) {
          if (p.loadModule) p.loadModule('captions');
          if (p.toggleSubtitlesOn) p.toggleSubtitlesOn();
        }
        window.postMessage({ source: TAG, type: 'ensureResult', tracks }, '*');
      } catch (_) {}
    }
  });
})();

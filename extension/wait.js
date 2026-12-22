// Çeviri gelene kadar videoyu geçici duraklatma mantığı.
(() => {
  const ns = (globalThis.YTR = globalThis.YTR || {});

  ns.createWaitController = ({ getVideo, isEnabled, getProgress, onWaitingChange }) => {
    let autoPaused = false;
    let wePaused = false;
    let wePlayed = false;
    let timer = 0;
    let pausedCue = null;
    let attachedVideo = null;

    const notify = (val) => {
      if (onWaitingChange) {
        try { onWaitingChange(val); } catch (_) {}
      }
    };

    const onPause = () => {
      if (wePaused) {
        wePaused = false;
      } else {
        // Kullanıcı kendisi duraklattı
        clearTimeout(timer);
        timer = 0;
        autoPaused = false;
        notify(false);
      }
    };

    const onPlay = () => {
      if (wePlayed) {
        wePlayed = false;
      } else {
        // Kullanıcı kendisi oynattı
        clearTimeout(timer);
        timer = 0;
        autoPaused = false;
        notify(false);
      }
    };

    const attach = (v) => {
      if (attachedVideo === v) return;
      if (attachedVideo) {
        attachedVideo.removeEventListener('pause', onPause);
        attachedVideo.removeEventListener('play', onPlay);
      }
      attachedVideo = v;
      if (v) {
        v.addEventListener('pause', onPause);
        v.addEventListener('play', onPlay);
      }
    };

    const playVideo = (v) => {
      if (v && v.paused) {
        wePlayed = true;
        const p = v.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
    };

    const resume = () => {
      clearTimeout(timer);
      timer = 0;
      if (!autoPaused) return;
      autoPaused = false;
      const v = getVideo ? getVideo() : null;
      playVideo(v);
      notify(false);
    };

    const check = (cue) => {
      const v = getVideo ? getVideo() : null;
      attach(v);

      if (!isEnabled()) {
        if (autoPaused) resume();
        return { waiting: false };
      }

      if (!cue || cue.tr) {
        if (autoPaused && cue && cue.tr) resume();
        return { waiting: false };
      }

      if (autoPaused) return { waiting: true };

      // Kullanıcı videoyu zaten duraklatmışsa otomatik beklemeye girme
      if (v && v.paused) return { waiting: false };

      // Aynı cue için yalnızca bir kez duraklat
      if (pausedCue === cue) return { waiting: false };

      const prog = getProgress ? getProgress() : null;
      if (!prog || !prog.active || prog.failed > 0) return { waiting: false };

      // Çeviri bekleniyor: duraklat
      autoPaused = true;
      pausedCue = cue;
      if (v && !v.paused) {
        wePaused = true;
        v.pause();
      }

      clearTimeout(timer);
      timer = setTimeout(resume, 10000);
      notify(true);
      return { waiting: true };
    };

    const onChunkDone = () => {
      if (autoPaused && pausedCue && pausedCue.tr) {
        resume();
      }
    };

    const reset = (resumePlayback) => {
      const wasAutoPaused = autoPaused;
      clearTimeout(timer);
      timer = 0;
      autoPaused = false;
      pausedCue = null;
      if (resumePlayback) {
        if (wasAutoPaused) {
          const v = getVideo ? getVideo() : null;
          playVideo(v);
        }
      } else {
        wePaused = false;
        wePlayed = false;
      }
      notify(false);
    };

    return {
      check,
      onChunkDone,
      resume,
      reset,
      isWaiting: () => autoPaused,
    };
  };
})();

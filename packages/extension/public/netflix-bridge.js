/**
 * Runs in the page's MAIN world on netflix.com only.
 * Uses Netflix's internal Cadmium videoPlayer API so Watch Party seeking
 * never triggers Netflix error M7375.
 */
(function () {
  if (window.__pgNetflixBridgeLoaded) return;
  window.__pgNetflixBridgeLoaded = true;

  function getNetflixPlayer() {
    try {
      const vp =
        window.netflix &&
        window.netflix.appContext &&
        window.netflix.appContext.state &&
        window.netflix.appContext.state.playerApp &&
        window.netflix.appContext.state.playerApp.getAPI &&
        window.netflix.appContext.state.playerApp.getAPI().videoPlayer;
      if (!vp || !vp.getAllPlayerSessionIds || !vp.getVideoPlayerBySessionId) return null;
      const ids = vp.getAllPlayerSessionIds();
      if (!ids || ids.length === 0) return null;
      const watchId = ids.find((id) => String(id).startsWith('watch-')) || ids[ids.length - 1];
      return vp.getVideoPlayerBySessionId(watchId) || null;
    } catch {
      return null;
    }
  }

  window.addEventListener('message', function (event) {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || data.source !== 'pg-content' || data.target !== 'pg-netflix-main') return;

    const player = getNetflixPlayer();
    let handled = false;

    if (player) {
      try {
        if (data.action === 'SEEK' && typeof data.timeMs === 'number' && player.seek) {
          player.seek(Math.max(0, Math.round(data.timeMs)));
          handled = true;
        } else if (data.action === 'PLAY' && player.play) {
          player.play();
          handled = true;
        } else if (data.action === 'PAUSE' && player.pause) {
          player.pause();
          handled = true;
        }
      } catch {
        handled = false;
      }
    }

    if (data.requestId) {
      window.postMessage(
        {
          source: 'pg-netflix-main',
          target: 'pg-content',
          requestId: data.requestId,
          handled,
        },
        '*',
      );
    }
  });
})();

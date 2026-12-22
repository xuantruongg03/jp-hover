// Page world. Expose only the advertised ja/vi caption tracks for this video.
// No player changes, account data, or interception of the page's network calls.
(() => {
  document.addEventListener('zyno:read-tracks', event => {
    const video = event.target;
    if (!(video instanceof HTMLVideoElement) || location.pathname !== '/watch') return;
    const player = video.closest('#movie_player');
    const id = new URL(location.href).searchParams.get('v');
    if (!id || !player || player.classList.contains('ad-showing')) return;
    let response;
    try { response = player.getPlayerResponse?.(); } catch (_) {}
    if (!response?.videoDetails) response = window.ytInitialPlayerResponse;
    if (response?.videoDetails?.videoId !== id || response.videoDetails.isLive ||
        response.playabilityStatus?.status && response.playabilityStatus.status !== 'OK') return;
    const renderer = response.captions?.playerCaptionsTracklistRenderer;
    const list = renderer?.captionTracks;
    if (!Array.isArray(list)) return;
    const hasVietnamese = Array.isArray(renderer.translationLanguages) &&
      renderer.translationLanguages.some(t => t?.languageCode === 'vi');
    const tracks = [];
    for (const track of list) {
      const lang = track?.languageCode?.split('-')[0];
      if (!['ja', 'vi'].includes(lang) || typeof track.baseUrl !== 'string' || track.baseUrl.length > 8192) continue;
      tracks.push({ lang, automatic: track.kind === 'asr', url: track.baseUrl,
        canTranslate: lang === 'ja' && track.isTranslatable === true && hasVietnamese });
      if (tracks.length >= 12) break;
    }
    video.dispatchEvent(new CustomEvent('zyno:tracks', { detail: JSON.stringify(tracks) }));
  }, true);
})();

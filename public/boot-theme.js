/*
 * First-paint shell (no FOUC).
 *
 * Applies the persisted theme, text scale, language and direction before Angular boots, so a
 * returning Urdu + dark-theme user never sees a flash of English/LTR. This lives in its own
 * file rather than inline in index.html so the Content-Security-Policy can forbid inline
 * script entirely (script-src 'self'); it is deliberately tiny, same-origin and blocking.
 *
 * Storage is read defensively: private mode or a blocked storage API must never stop the app
 * from booting.
 */
  /*
   * First-paint shell (no FOUC):
   * applies the persisted theme, text scale, language and direction before Angular
   * boots, so a returning Urdu + dark-theme user never sees a flash of English/LTR.
   */
  (function () {
    var LANGS = ['en', 'hi', 'mr', 'bn', 'te', 'ta', 'gu', 'kn', 'ml', 'pa', 'ur'];
    var RTL = ['ur'];
    var root = document.documentElement;
    try {
      var mode = localStorage.getItem('hds.theme') || 'system';
      var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      var theme = mode === 'system' ? (prefersDark ? 'dark' : 'light') : mode;
      root.setAttribute('data-theme', theme);

      var scale = localStorage.getItem('hds.text-scale') || 'default';
      root.setAttribute('data-text-scale', scale);

      var lang = localStorage.getItem('hds.lang');
      if (LANGS.indexOf(lang) === -1) {
        var candidates = navigator.languages || [navigator.language || 'en'];
        lang = 'en';
        for (var i = 0; i < candidates.length; i++) {
          var code = String(candidates[i]).toLowerCase().split('-')[0];
          if (LANGS.indexOf(code) !== -1) {
            lang = code;
            break;
          }
        }
      }
      root.setAttribute('lang', lang);
      root.setAttribute('dir', RTL.indexOf(lang) !== -1 ? 'rtl' : 'ltr');
    } catch (e) {
      root.setAttribute('lang', 'en');
      root.setAttribute('dir', 'ltr');
    }
  })();

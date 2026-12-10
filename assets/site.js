// The Fusion Center — language toggle and highlighter animation
(function () {
  var root = document.documentElement;
  function getSaved() { try { return localStorage.getItem('fc-lang'); } catch (e) { return null; } }
  function save(l) { try { localStorage.setItem('fc-lang', l); } catch (e) {} }

  var lang = getSaved() || ((navigator.language || '').toLowerCase().indexOf('th') === 0 ? 'th' : 'en');
  function apply(l) {
    lang = l;
    root.setAttribute('data-lang', l);
    root.setAttribute('lang', l);
    document.querySelectorAll('.lang-btn').forEach(function (b) {
      b.textContent = l === 'en' ? 'ไทย' : 'EN';
      b.setAttribute('aria-label', l === 'en' ? 'เปลี่ยนเป็นภาษาไทย' : 'Switch to English');
    });
    document.dispatchEvent(new CustomEvent('fc:lang', { detail: l }));
  }
  window.fcLang = function () { return lang; };
  apply(lang);

  document.addEventListener('click', function (e) {
    var b = e.target.closest('.lang-btn');
    if (b) { var next = lang === 'en' ? 'th' : 'en'; save(next); apply(next); }
  });

  // Sweep the yellow highlighter when a highlighted word scrolls into view
  var hls = document.querySelectorAll('.hl');
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('on'); io.unobserve(en.target); } });
    }, { threshold: 0.6 });
    hls.forEach(function (h) { io.observe(h); });
  } else {
    hls.forEach(function (h) { h.classList.add('on'); });
  }
})();

// Red Panda signature menu showcase: carousel, color per item, and a "build yours" summary.
(function () {
  var sec = document.getElementById('signature');
  if (!sec) return;
  var items = [].slice.call(sec.querySelectorAll('.sig-item'));
  var thumbs = [].slice.call(sec.querySelectorAll('.sig-thumb'));
  var word = sec.querySelector('.sig-word');
  var cur = 0;
  var lang = function () { return document.documentElement.getAttribute('data-lang') === 'th' ? 'th' : 'en'; };

  function summary(item) {
    var L = lang();
    var parts = [item.getAttribute('data-name-' + L)];
    item.querySelectorAll('.sig-group').forEach(function (g) {
      g.querySelectorAll('input:checked').forEach(function (inp) {
        var t = inp.getAttribute('data-' + L);
        if (g.getAttribute('data-group') === 'sweet') t = t + (L === 'th' ? ' หวาน' : ' sweet');
        parts.push(t);
      });
    });
    item.querySelector('.sig-sum-t').textContent = parts.join(' · ');
  }

  var drip = document.querySelector('.fullmenu .drips');
  var prog = sec.querySelector('.sig-prog i');
  function paint() {
    if (drip) drip.style.fill = items[cur].getAttribute('data-bg');
    sec.classList.toggle('on-dark', items[cur].getAttribute('data-fg') !== '#1A1410');
    if (prog) prog.style.width = ((cur + 1) / items.length * 100) + '%';
  }
  function go(i) {
    i = (i + items.length) % items.length;
    if (i === cur) return;
    var it = items[i];
    items[cur].classList.remove('on'); items[cur].setAttribute('aria-hidden', 'true');
    thumbs[cur].classList.remove('on');
    it.classList.add('on'); it.setAttribute('aria-hidden', 'false');
    thumbs[i].classList.add('on');
    var strip = thumbs[i].parentNode;
    strip.scrollTo({ left: thumbs[i].offsetLeft - strip.offsetLeft - strip.clientWidth / 2 + thumbs[i].offsetWidth / 2, behavior: 'smooth' });
    sec.style.setProperty('--sig-bg', it.getAttribute('data-bg'));
    sec.style.setProperty('--sig-fg', it.getAttribute('data-fg'));
    word.classList.remove('in'); void word.offsetWidth;
    word.textContent = it.getAttribute('data-word'); word.classList.add('in');
    cur = i;
    paint();
    summary(it);
  }

  sec.addEventListener('click', function (e) {
    var a = e.target.closest('.sig-arrow'); if (a) go(cur + Number(a.getAttribute('data-dir')));
    var t = e.target.closest('.sig-thumb'); if (t) go(Number(t.getAttribute('data-go')));
  });
  sec.addEventListener('change', function (e) {
    var item = e.target.closest('.sig-item'); if (item) summary(item);
  });
  // drag or swipe on the photo and text
  var x0 = null;
  sec.addEventListener('pointerdown', function (e) { if (e.target.closest('.sig-stage, .sig-info')) x0 = e.clientX; });
  window.addEventListener('pointerup', function (e) {
    if (x0 === null) return;
    var dx = e.clientX - x0; x0 = null;
    if (Math.abs(dx) > 45) go(cur + (dx < 0 ? 1 : -1));
  });
  window.addEventListener('pointercancel', function () { x0 = null; });
  sec.addEventListener('keydown', function (e) {
    if (e.target.matches('input')) return;
    if (e.key === 'ArrowRight') go(cur + 1);
    if (e.key === 'ArrowLeft') go(cur - 1);
  });
  // keep the summary in the right language when the toggle is used
  new MutationObserver(function () { items.forEach(summary); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-lang'] });
  items.forEach(summary);
  paint();
  word.classList.add('in');
})();
// Full menu filter tabs
(function () {
  var tabs = [].slice.call(document.querySelectorAll('.mtab'));
  if (!tabs.length) return;
  var cards = [].slice.call(document.querySelectorAll('.mgrid [data-cat], .mphotos [data-cat]'));
  tabs.forEach(function (t) {
    t.addEventListener('click', function () {
      var c = t.getAttribute('data-cat');
      tabs.forEach(function (x) { x.classList.toggle('on', x === t); });
      cards.forEach(function (k) { k.hidden = !(c === 'all' || k.getAttribute('data-cat') === c); });
    });
  });
})();

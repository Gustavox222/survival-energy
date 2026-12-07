/* Survival Energy · interface da página (fora o 3D, que está em favela3d.min.js, e a linha do tempo,
   que é o momento photo-chapters em assets/moments).
   GSAP + SplitText: a entrada do hero, uma vez, no carregamento.
   Motion: menu, microinterações (botões sobem 2px no hover e afundam no clique) e o diálogo das peças. */
(function () {
  'use strict';
  var root = document.documentElement;
  var reduce = root.classList.contains('reduce');
  var gsap = window.gsap;
  var M = window.Motion;
  var SE = window.SE || {};
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };
  var fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  if (gsap && window.SplitText) gsap.registerPlugin(window.SplitText);

  /* ---------------------------------------------------------- menu do celular e do tablet */
  var menu = $('[data-menu]');
  var openBtn = $('[data-menu-open]');
  function setMenu(open) {
    menu.hidden = !open;
    root.classList.toggle('menu-open', open);
    openBtn.setAttribute('aria-expanded', String(open));
    if (open) {
      $('[data-menu-close]').focus();
      if (M && !reduce) M.animate($$('nav a, .btn', menu), { opacity: [0, 1], y: [24, 0] }, { delay: M.stagger(0.04), duration: 0.45, ease: [0.22, 1, 0.36, 1] });
    } else openBtn.focus();
  }
  if (menu && openBtn) {
    openBtn.addEventListener('click', function () { setMenu(true); });
    $('[data-menu-close]').addEventListener('click', function () { setMenu(false); });
    $$('[data-menu-link]').forEach(function (a) { a.addEventListener('click', function () { setMenu(false); }); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !menu.hidden) setMenu(false); });
  }

  /* ---------------------------------------------------------- entrada do hero (data-enter) */
  function heroIn() {
    var hero = $('[data-enter]');
    if (!hero) return;
    var title = $('[data-split]', hero);
    if (!gsap || reduce) { root.classList.add('ready'); return; }
    var split = null;
    var tl = gsap.timeline({ defaults: { ease: 'power3.out' }, onComplete: function () { if (split) split.revert(); } });
    var words = null;
    if (window.SplitText && title) {
      split = new window.SplitText(title, { type: 'lines,words', linesClass: 'line', mask: 'lines' });
      words = split.words;
    }
    root.classList.add('ready');
    tl.from('.hero__copy .kicker', { y: 18, opacity: 0, duration: 0.6 }, 0.15);
    if (words) tl.from(words, { yPercent: 110, duration: 0.9, stagger: 0.045 }, 0.25);
    tl.from('.hero__lead, .hero__actions, .hero__note', { y: 22, opacity: 0, duration: 0.7, stagger: 0.08 }, 0.6);
  }

  /* ---------------------------------------------------------- microinterações (Motion) */
  function micro() {
    if (!M || reduce) return;
    $$('.btn').forEach(function (b) {
      if (fine) M.hover(b, function () { M.animate(b, { y: -2 }, { duration: 0.18 }); return function () { M.animate(b, { y: 0 }, { duration: 0.22 }); }; });
      M.press(b, function () { M.animate(b, { scale: 0.96 }, { duration: 0.1 }); return function () { M.animate(b, { scale: 1 }, { type: 'spring', stiffness: 500, damping: 18 }); }; });
    });
  }

  /* ---------------------------------------------------------- diálogo de peça / cartaz */
  var dlg = $('[data-dialog]');
  var lastFocus = null;
  function openPiece(kind, id) {
    var d = null;
    if (kind === 'poster') d = (SE.posters || {})[id];
    else if (kind === 'brand') d = (SE.brand || {})[id];
    else d = (SE.pieces || {})[id];
    if (!d || !dlg) return;
    lastFocus = document.activeElement;
    var img = $('[data-piece-img]', dlg);
    img.src = d.img; img.alt = d.alt || '';
    $('[data-piece-kicker]', dlg).textContent = d.kicker || (kind === 'poster' ? 'Lookbook Survival Dez' : 'Survival Energy');
    $('[data-piece-title]', dlg).textContent = d.name || '';
    var price = $('[data-piece-price]', dlg);
    price.textContent = d.price || ''; price.hidden = !d.price;
    var text = $('[data-piece-text]', dlg);
    text.textContent = d.text || ''; text.hidden = !d.text;
    var link = $('[data-piece-link]', dlg);
    link.href = d.link || 'https://www.survivalenergy.com.br';
    link.textContent = d.linkLabel || 'Abrir a loja';
    dlg.dataset.kind = kind;
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
    if (M && !reduce) M.animate($('.piece__in', dlg), { opacity: [0, 1], y: [30, 0], scale: [0.98, 1] }, { duration: 0.4, ease: [0.22, 1, 0.36, 1] });
  }
  function closePiece() {
    if (!dlg || !dlg.open) return;
    dlg.close();
  }
  if (dlg) {
    dlg.addEventListener('close', function () { if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true }); });
    dlg.addEventListener('click', function (e) { if (e.target === dlg) closePiece(); });
    $$('[data-dialog-close]', dlg).forEach(function (b) { b.addEventListener('click', closePiece); });
  }
  $$('[data-open-piece]').forEach(function (b) { b.addEventListener('click', function () { openPiece('garment', b.getAttribute('data-open-piece')); }); });
  $$('[data-open-poster]').forEach(function (b) { b.addEventListener('click', function () { openPiece('poster', b.getAttribute('data-open-poster')); }); });
  window.addEventListener('se:piece', function (e) {
    var d = e.detail || {};
    if (d.kind === 'poster') openPiece('poster', d.ref);
    else if (d.kind === 'brand') openPiece('brand', d.id);
    else openPiece('garment', d.id);
  });

  /* ---------------------------------------------------------- menu: marca o link da seção que está no meio da tela */
  (function navCurrent() {
    if (!('IntersectionObserver' in window)) return;
    var links = $$('.nav__links a[href^="#"], .menu nav a[href^="#"]');
    var mark = function (id) {
      links.forEach(function (a) {
        if (a.getAttribute('href') === '#' + id) a.setAttribute('aria-current', 'true');
        else a.removeAttribute('aria-current');
      });
    };
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) mark(en.target.id); });
    }, { rootMargin: '-50% 0px -50% 0px', threshold: 0 });
    $$('main > section[id], footer.closing[id]').forEach(function (s) { io.observe(s); });
  })();

  /* ---------------------------------------------------------- início */
  function start() {
    heroIn();
    micro();
  }
  if (document.fonts && document.fonts.status !== 'loaded' && gsap && !reduce) {
    // SplitText mede as linhas: espera as fontes (no máximo 1,2 s)
    var done = false;
    var go = function () { if (done) return; done = true; start(); };
    document.fonts.ready.then(go);
    setTimeout(go, 1200);
  } else start();
})();

/* Survival Energy · roda no <head>, antes de pintar a página.
   1) anti-clickjacking: o GitHub Pages não deixa enviar X-Frame-Options / frame-ancestors,
      então, se outro site tentar exibir a página dentro de um <iframe>, ela sai da moldura ou fica em branco.
   2) classes de estado para as animações (js, m-enter, reduce, ready). */
(function (d) {
  if (window.self !== window.top) {
    d.style.display = 'none';
    try { window.top.location.replace(window.location.href); } catch (e) { /* moldura com sandbox: continua em branco */ }
    return;
  }
  d.classList.add('js', 'm-enter');
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) d.classList.add('reduce');
  setTimeout(function () { d.classList.add('ready'); }, 3500);
})(document.documentElement);

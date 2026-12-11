// Okunan bölümü menüde işaretler. Script çalışmazsa menü yine bağlantı listesidir.
const links = [...document.querySelectorAll('.toc a')];
const headings = links.flatMap((link) => {
  const heading = document.getElementById(decodeURIComponent(link.hash.slice(1)));
  return heading ? [{ heading, link }] : [];
});

/** Başlık ekranın üst çeyreğine girince bölüm başlamış sayılır. */
const START = 0.25;

function update() {
  const current = headings.findLast(
    ({ heading }) => heading.getBoundingClientRect().top <= innerHeight * START,
  );
  for (const { link } of headings) {
    if (link === (current ?? headings[0]).link) link.setAttribute('aria-current', 'true');
    else link.removeAttribute('aria-current');
  }
}

if (headings.length > 0) {
  let waiting = false;
  addEventListener(
    'scroll',
    () => {
      if (waiting) return;
      waiting = true;
      requestAnimationFrame(() => {
        waiting = false;
        update();
      });
    },
    { passive: true },
  );
  update();

  // Dar ekranda menü açılır kutudur; seçim yapılınca kapanır.
  const menu = document.querySelector('details.toc');
  menu.addEventListener('click', ({ target }) => {
    if (target.closest('a') && matchMedia('(max-width: 63.99rem)').matches) menu.open = false;
  });
}

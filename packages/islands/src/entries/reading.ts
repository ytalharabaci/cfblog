import type { Mount } from '../island.ts';

export const mount: Mount = (element) => {
  const bar = element.querySelector<HTMLElement>('.reading-bar');
  const toTop = element.querySelector<HTMLElement>('.to-top');
  // Yorumlar okunacak bölümden sayılmaz.
  const article = element.closest('article');
  if (!bar || !toTop || !article) return;

  const update = () => {
    const { top, height } = article.getBoundingClientRect();
    const distance = height + top + scrollY - innerHeight;
    const read = distance > 0 ? Math.min(1, Math.max(0, scrollY / distance)) : 1;
    bar.style.transform = `scaleX(${read})`;
    toTop.hidden = scrollY < innerHeight;
  };
  let waiting = false;
  const schedule = () => {
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(() => {
      waiting = false;
      update();
    });
  };
  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', schedule, { passive: true });
  update();
};

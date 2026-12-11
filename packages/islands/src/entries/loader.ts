import type { Labels, Mount } from '../island.ts';

// Adresler yalnızca <head>'den okunur: yazının içine konan HTML buraya script sokamaz.
const links = new Map(
  Array.from(
    document.head.querySelectorAll<HTMLLinkElement>('link[data-island]'),
    (link) => [link.dataset['island'], link] as const,
  ),
);

const observer = new IntersectionObserver(
  (entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      observer.unobserve(target);
      void start(target as HTMLElement);
    }
  },
  { rootMargin: '200px' },
);

for (const element of document.querySelectorAll<HTMLElement>('body [data-island]')) {
  const link = links.get(element.dataset['island']);
  if (link?.rel === 'modulepreload') observer.observe(element);
  else if (link) startOnFocus(element);
}

function startOnFocus(element: HTMLElement): void {
  // Script yüklenmeden kutuya girilmiş olabilir.
  if (element.contains(document.activeElement)) void start(element);
  else element.addEventListener('focusin', () => void start(element), { once: true });
}

async function start(element: HTMLElement): Promise<void> {
  const link = links.get(element.dataset['island']);
  if (!link) return;
  const { mount } = (await import(link.href)) as { mount: Mount };
  mount(element, JSON.parse(link.dataset['labels'] ?? '{}') as Labels);
}

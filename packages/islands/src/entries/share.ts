import { createButton, type Mount } from '../island.ts';

export const mount: Mount = (element, labels) => {
  const { url = '', title = '' } = element.dataset;
  const list = element.querySelector('ul');
  const status = element.querySelector('.share-status');
  if (!list || !status) return;
  const add = (label: string, onClick: () => Promise<void>) => {
    const item = document.createElement('li');
    item.append(createButton(label, () => void onClick().catch(() => undefined)));
    list.append(item);
  };

  add(labels['copy'] ?? '', async () => {
    await navigator.clipboard.writeText(url);
    status.textContent = labels['copied'] ?? '';
  });
  // Masaüstünde sistemin paylaşım penceresi çoğunlukla boştur; telefonda bütün uygulamaları gösterir.
  if ('share' in navigator && matchMedia('(pointer: coarse)').matches) {
    add(labels['native'] ?? '', () => navigator.share({ title, url }));
  }
};

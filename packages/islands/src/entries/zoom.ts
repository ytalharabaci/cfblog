import { createButton, type Mount } from '../island.ts';

export const mount: Mount = (element, labels) => {
  const open = createButton(labels['zoom'] ?? '', () => {
    const dialog = document.createElement('dialog');
    dialog.className = 'zoom-dialog';
    const scroller = document.createElement('div');
    scroller.className = 'zoom-content';
    scroller.tabIndex = 0;
    for (const image of element.querySelectorAll('img')) {
      const copy = image.cloneNode() as HTMLImageElement;
      copy.loading = 'eager';
      scroller.append(copy);
    }
    dialog.append(
      createButton(labels['close'] ?? '', () => dialog.close()),
      scroller,
    );
    dialog.setAttribute('aria-label', element.querySelector('img')?.alt ?? '');
    dialog.addEventListener('close', () => dialog.remove());
    element.append(dialog);
    dialog.showModal();
  });
  open.className = 'zoom-button';
  element.append(open);
};

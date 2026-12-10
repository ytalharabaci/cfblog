import { createButton, type Mount } from '../island.ts';

const COPIED_MS = 2000;

export const mount: Mount = (element, labels) => {
  const pre = element.querySelector('pre');
  if (!pre) return;
  const tools = document.createElement('div');
  tools.className = 'code-tools';

  const copy = createButton(labels['copy'] ?? '', (button) => {
    void navigator.clipboard.writeText(pre.textContent.replace(/\n$/, '')).then(() => {
      button.textContent = labels['copied'] ?? '';
      setTimeout(() => (button.textContent = labels['copy'] ?? ''), COPIED_MS);
    });
  });
  copy.setAttribute('aria-live', 'polite');

  // Satırlar sığıyorsa kaydırma düğmesinin işi yoktur.
  if (pre.scrollWidth > pre.clientWidth) {
    const wrap = createButton(labels['wrap'] ?? '', (button) => {
      const wrapped = element.classList.toggle('code-wrapped');
      button.setAttribute('aria-pressed', String(wrapped));
    });
    wrap.setAttribute('aria-pressed', 'false');
    tools.append(wrap);
  }
  tools.append(copy);
  element.append(tools);
};

import { createButton, type Mount } from '../island.ts';

let count = 0;

export const mount: Mount = (element) => {
  const panels = [...element.querySelectorAll<HTMLElement>(':scope > .tab')];
  const list = document.createElement('div');
  list.className = 'tab-list';
  list.setAttribute('role', 'tablist');

  const tabs = panels.map((panel, index) => {
    count += 1;
    const title = panel.querySelector<HTMLElement>(':scope > .tab-title');
    const tab = createButton(title?.textContent ?? '', () => select(index));
    if (title) title.hidden = true;
    tab.id = `tab-${count}`;
    panel.id ||= `tab-panel-${count}`;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', panel.id);
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', tab.id);
    panel.tabIndex = 0;
    return tab;
  });

  function select(selected: number) {
    for (const [index, tab] of tabs.entries()) {
      const isSelected = index === selected;
      tab.setAttribute('aria-selected', String(isSelected));
      tab.tabIndex = isSelected ? 0 : -1;
      const panel = panels[index];
      if (panel) panel.hidden = !isSelected;
    }
  }

  list.addEventListener('keydown', (event) => {
    const current = tabs.findIndex((tab) => tab === document.activeElement);
    const last = tabs.length - 1;
    const targets: Record<string, number> = {
      ArrowRight: current === last ? 0 : current + 1,
      ArrowLeft: current === 0 ? last : current - 1,
      Home: 0,
      End: last,
    };
    const next = targets[event.key];
    if (next === undefined) return;
    event.preventDefault();
    select(next);
    tabs[next]?.focus();
  });

  list.append(...tabs);
  element.prepend(list);
  element.classList.add('tabs-ready');
  select(0);
};

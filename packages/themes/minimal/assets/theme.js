const root = document.documentElement;
const settings = document.querySelector('.reader-settings');

/** Gizli sekmede veya depolama kapalıyken tercih yalnızca bu sayfada geçerli olur. */
function remember(key, value, defaultValue) {
  try {
    if (value === defaultValue) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {}
}

function setUpFontButtons(buttons) {
  const show = () => {
    const current = root.dataset.font ?? 'normal';
    for (const button of buttons) {
      button.setAttribute('aria-pressed', String(button.dataset.font === current));
    }
  };
  for (const button of buttons) {
    button.addEventListener('click', () => {
      const size = button.dataset.font;
      if (size === 'normal') delete root.dataset.font;
      else root.dataset.font = size;
      remember('cfblog:font', size, 'normal');
      show();
    });
  }
  show();
}

function setUpThemeToggle(button) {
  const modes = ['system', 'light', 'dark'];
  const icons = { system: '◐', light: '☀', dark: '☾' };
  const current = () => root.dataset.theme ?? 'system';
  const show = () => {
    const label = button.getAttribute(`data-label-${current()}`);
    button.textContent = icons[current()];
    button.setAttribute('aria-label', label);
    button.title = label;
  };
  button.addEventListener('click', () => {
    const next = modes[(modes.indexOf(current()) + 1) % modes.length];
    if (next === 'system') delete root.dataset.theme;
    else root.dataset.theme = next;
    remember('cfblog:theme', next, 'system');
    show();
  });
  show();
}

if (settings) {
  setUpFontButtons(settings.querySelectorAll('[data-font]'));
  setUpThemeToggle(settings.querySelector('[data-theme-toggle]'));
  settings.hidden = false;
  const fonts = settings.querySelector('details');
  if (fonts) {
    document.addEventListener('pointerdown', ({ target }) => {
      if (!fonts.contains(target)) fonts.open = false;
    });
    fonts.addEventListener('keydown', ({ key }) => {
      if (key !== 'Escape') return;
      fonts.open = false;
      fonts.querySelector('summary').focus();
    });
  }
}

// Dar ekranda açık içindekiler yazıyı aşağı iter.
const toc = document.querySelector('details.toc');
if (toc && matchMedia('(max-width: 63.99rem)').matches) toc.open = false;

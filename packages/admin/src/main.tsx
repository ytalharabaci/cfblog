import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app.tsx';
import { restoreColorMode } from './ui/color-mode.tsx';
import { restoreSiteColors } from './ui/site-colors.ts';
import './styles/base.css';
import './styles/editor.css';

restoreColorMode();
restoreSiteColors();

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

import type { Diagram, DiagramRenderer } from '@cfblog/blocks';

const FONT = 'Arial, Helvetica, sans-serif';

// Hazır temaların koyu hali bazı diyagramlarda okunmuyor; renkler burada belirlenir.
const series = (colors: readonly string[], text: string): Record<string, string> =>
  Object.fromEntries(
    // Mermaid bir diyagramda en çok 12 renk kullanır.
    Array.from({ length: 12 }, (_, i) => [i, colors[i % colors.length] ?? ''] as const).flatMap(
      ([i, color]) => [
        [`cScale${i}`, color],
        [`cScaleLabel${i}`, text],
        [`git${i}`, color],
        [`gitBranchLabel${i}`, text],
        [`pie${i + 1}`, color],
      ],
    ),
  );

const THEMES = {
  light: {
    darkMode: false,
    background: '#ffffff',
    primaryColor: '#e3ebfb',
    primaryTextColor: '#1c2024',
    primaryBorderColor: '#0b57d0',
    secondaryColor: '#e4f4e8',
    secondaryTextColor: '#1c2024',
    tertiaryColor: '#f4f5f7',
    tertiaryTextColor: '#1c2024',
    lineColor: '#59616b',
    textColor: '#1c2024',
    critBkgColor: '#fbd5d5',
    ...series(['#b9d0f7', '#b5e0c2', '#f3d9a4', '#e3c8f5', '#f6c3c9', '#b7e1e4'], '#1c2024'),
  },
  dark: {
    darkMode: true,
    background: '#14171b',
    primaryColor: '#263349',
    primaryTextColor: '#e3e6ea',
    primaryBorderColor: '#8ab4f8',
    secondaryColor: '#1d3a29',
    secondaryTextColor: '#e3e6ea',
    tertiaryColor: '#1e2228',
    tertiaryTextColor: '#e3e6ea',
    lineColor: '#a3abb6',
    textColor: '#e3e6ea',
    noteBkgColor: '#4a3c14',
    noteTextColor: '#e3e6ea',
    noteBorderColor: '#f2bd6b',
    critBkgColor: '#6b2630',
    sectionBkgColor: '#1e2228',
    sectionBkgColor2: '#1e2228',
    altSectionBkgColor: '#14171b',
    ...series(['#2f4a78', '#25573a', '#6a4d12', '#553275', '#702f3a', '#1f5559'], '#e3e6ea'),
  },
};

type Drawing = Awaited<ReturnType<DiagramRenderer>>;

const cache = new Map<string, Promise<Drawing>>();
let last: Promise<unknown> = Promise.resolve();
let count = 0;

/** Mermaid'in ayarları geneldir; çizimler birbirini etkilemesin diye sırayla yapılır. */
export const drawDiagram: DiagramRenderer = (source) => {
  let drawing = cache.get(source);
  if (!drawing) {
    drawing = last.then(() => drawBoth(source));
    last = drawing.catch(() => undefined);
    cache.set(source, drawing);
    drawing.catch(() => cache.delete(source));
  }
  return drawing;
};

async function drawBoth(source: string): Promise<Drawing> {
  return { light: await draw(source, 'light'), dark: await draw(source, 'dark') };
}

async function draw(source: string, theme: 'light' | 'dark'): Promise<Diagram> {
  const { default: mermaid } = await import('mermaid');
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    // Görsel olarak gösterilen SVG'nin içinde HTML çizilmez.
    htmlLabels: false,
    suppressErrorRendering: true,
    deterministicIds: true,
    theme: 'base',
    themeVariables: THEMES[theme],
    fontFamily: FONT,
  });
  // Mermaid ölçüm için sayfaya öğe ekler; hata olsa bile geride kalmasın.
  const container = document.createElement('div');
  container.className = 'diagram-workspace';
  container.setAttribute('aria-hidden', 'true');
  document.body.append(container);
  try {
    count += 1;
    const { svg } = await mermaid.render(`diagram-${count}`, source, container);
    return toImage(svg);
  } finally {
    container.remove();
  }
}

/** `<img>` ile gösterilebilmesi için boyutları belli, tek başına geçerli bir SVG üretir. */
function toImage(svg: string): Diagram {
  const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
  const viewBox =
    root
      .getAttribute('viewBox')
      ?.split(/[\s,]+/)
      .map(Number) ?? [];
  const width = Math.ceil(viewBox[2] ?? 0);
  const height = Math.ceil(viewBox[3] ?? 0);
  if (root.localName !== 'svg' || !(width > 0) || !(height > 0)) {
    throw new Error('Diyagram boş veya bozuk.');
  }
  root.removeAttribute('style');
  // Kimlik yazının içeriğine göre değişmesin, yoksa dosya her yayında yeniden yüklenir.
  const id = root.id;
  root.setAttribute('width', String(width));
  root.setAttribute('height', String(height));
  const text = new XMLSerializer().serializeToString(root);
  return { svg: id ? text.replaceAll(id, 'diagram') : text, width, height };
}

import { z } from 'zod';

/** Panelin rengi → temanın rengi; ilk bulunan kullanılır. */
const SOURCES = {
  '--bg': ['--color-bg'],
  '--surface': ['--color-card', '--color-surface'],
  '--text': ['--color-text'],
  '--muted': ['--color-muted'],
  '--border': ['--color-border'],
  '--accent': ['--color-accent'],
  '--on-accent': ['--color-on-accent'],
} as const;
type Token = keyof typeof SOURCES;
const TOKENS = Object.keys(SOURCES) as Token[];

const hexSchema = z.string().regex(/^#(?:[\da-f]{3}|[\da-f]{6})$/i);
const modeSchema = z.record(z.enum(TOKENS), hexSchema);
export const panelColorsSchema = z.object({ light: modeSchema, dark: modeSchema });
export type PanelColors = z.infer<typeof panelColorsSchema>;
type ModeColors = PanelColors['light'];

/** WCAG AA, normal metin. */
const MIN_CONTRAST = 4.5;
const PAIRS: readonly (readonly [Token, Token])[] = [
  ...(['--text', '--muted', '--accent'] as const).flatMap((ink) => [
    [ink, '--bg'] as const,
    [ink, '--surface'] as const,
  ]),
  ['--on-accent', '--accent'],
];

/**
 * Temanın stilindeki renkleri panel için okur. Eksik veya okunması zor renklerde `null` döner:
 * kötü bir tema, onu değiştireceğiniz ekranı kullanılmaz hale getirmemeli.
 */
export function panelColorsOf(css: string): PanelColors | null {
  const light = new Map<string, string>();
  const dark = new Map<string, string>();
  const flat = css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
  for (const [, selector = '', body = ''] of flat.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const name = selector.trim();
    const isDark = /^:root\[data-theme=['"]?dark['"]?\]$/.test(name);
    if (!isDark && name !== ':root') continue;
    for (const [, property = '', value = ''] of body.matchAll(/(--[\w-]+)\s*:([^;]+)/g)) {
      (isDark ? dark : light).set(property, value.trim());
    }
  }
  const parsed = panelColorsSchema.safeParse({
    light: pick(light),
    dark: pick(new Map([...light, ...dark])),
  });
  return parsed.success && [parsed.data.light, parsed.data.dark].every(isReadable)
    ? parsed.data
    : null;
}

export function applyPanelColors(colors: PanelColors | null): void {
  const { style } = document.documentElement;
  for (const token of TOKENS) {
    if (colors)
      style.setProperty(token, `light-dark(${colors.light[token]}, ${colors.dark[token]})`);
    else style.removeProperty(token);
  }
}

function pick(properties: ReadonlyMap<string, string>): Record<string, string | undefined> {
  return Object.fromEntries(
    TOKENS.map((token) => {
      const source = SOURCES[token].find((name) => properties.has(name));
      return [token, source && resolve(properties, source)];
    }),
  );
}

/** `var(--theme-accent, #0b57d0)` gibi tek değişkenli değerleri çözer. */
function resolve(properties: ReadonlyMap<string, string>, name: string): string | undefined {
  const value = properties.get(name);
  const [, variable, fallback] = /^var\((--[\w-]+)(?:,\s*([^()]+))?\)$/.exec(value ?? '') ?? [];
  return variable === undefined ? value : (properties.get(variable) ?? fallback?.trim());
}

function isReadable(colors: ModeColors): boolean {
  return PAIRS.every(([ink, paper]) => {
    const [a, b] = [luminance(colors[ink]), luminance(colors[paper])];
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= MIN_CONTRAST;
  });
}

function luminance(hex: string): number {
  const digits = hex.length === 4 ? hex.replace(/[\da-f]/gi, '$&$&') : hex;
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
    const channel = parseInt(digits.slice(at, at + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

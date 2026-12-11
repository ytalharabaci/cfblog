import { describe, expect, it } from 'vitest';
import { panelColorsOf } from '../src/ui/panel-colors.ts';

const files = import.meta.glob<string>('../../themes/*/assets/*.css', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const css = (path: string) => files[`../../themes/${path}`] ?? '';
const minimal = css('minimal/assets/theme.css');
const themeCss = (name: string) => `${minimal}\n${css(`${name}/assets/extend.css`)}`;

describe('panelin renkleri', () => {
  it.each(['dergi', 'dokumantasyon', 'vitrin'])('%s temasının renkleri okunaklı', (name) => {
    expect(panelColorsOf(themeCss(name))).not.toBeNull();
  });

  it('temanın son rengini ve tema ayarını kullanır', () => {
    const colors = panelColorsOf(`${minimal}\n:root { --theme-accent: #7a0000; }`);
    expect(colors?.light['--accent']).toBe('#7a0000');
    expect(colors?.dark['--accent']).toBe('#8ab4f8');
    expect(panelColorsOf(themeCss('vitrin'))?.light['--surface']).toBe('#fdfcf9');
  });

  it('medya sorgusundaki renkleri açık mod sanmaz', () => {
    const media = '@media (prefers-color-scheme: dark) { :root { --color-bg: #000; } }';
    expect(panelColorsOf(minimal + media)?.light['--bg']).toBe('#ffffff');
  });

  it('okunmayan, eksik veya renk olmayan değerde paneli değiştirmez', () => {
    expect(panelColorsOf(`${minimal}:root { --color-text: #eeeeee; }`)).toBeNull();
    expect(panelColorsOf(`${minimal}:root { --color-bg: url(https://kotu.example); }`)).toBeNull();
    expect(panelColorsOf(':root { --color-bg: #fff; }')).toBeNull();
  });
});

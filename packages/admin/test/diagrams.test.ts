// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { drawDiagram } from '../src/publish/diagrams.ts';

const SOURCES = {
  akış: 'flowchart LR\n A[Yaz] -- evet --> B[(Yayın)]',
  sıra: 'sequenceDiagram\n Panel->>Worker: Yayınla',
  pasta: 'pie title Ülkeler\n "TR" : 60\n "DE" : 40',
};

describe('diyagramlar', () => {
  // Tanımsız bir değişken SVG'de siyah görünür.
  it.each(Object.entries(SOURCES))(
    '%s: iki modun renklerini SVG içinde taşır',
    async (_, source) => {
      const { light, dark } = await drawDiagram(source);
      for (const { svg, width, height } of [light, dark]) {
        const used = [...svg.matchAll(/var\((--[\w-]+)\)/g)].map(([, name]) => `${name}:`);
        expect(used.filter((name) => !svg.includes(name))).toEqual([]);
        expect(used.length).toBeGreaterThan(0);
        // `<img>` içindeki SVG'de HTML çizilmez.
        expect(svg).not.toContain('foreignObject');
        expect(svg).not.toContain('max-width');
        expect(Math.min(width, height)).toBeGreaterThan(0);
      }
      expect(dark.svg).not.toBe(light.svg);
    },
  );

  it('hatalı diyagramı reddeder', async () => {
    await expect(drawDiagram('bu bir diyagram değil')).rejects.toThrow();
  });
});

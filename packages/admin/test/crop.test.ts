import { describe, expect, it } from 'vitest';
import {
  canCrop,
  COVER_CROP,
  cropRect,
  INITIAL_CROP,
  maxZoom,
  moveCrop,
} from '../src/media/crop.ts';

const RATIO = 1200 / 630;
const shapes = [
  { width: 1200, height: 630 },
  { width: 4000, height: 3000 },
  { width: 1300, height: 4000 },
  { width: 5000, height: 640 },
];

describe('kapak kırpma', () => {
  it.each(shapes)('$width × $height: oran hep 1.91:1, parça görselin içindedir', (image) => {
    for (const zoom of [0, 1, 1.5, 99]) {
      for (const position of [-1, 0, 0.3, 1, 2]) {
        const rect = cropRect(image, COVER_CROP, { zoom, x: position, y: position });
        expect(rect.width / rect.height).toBeCloseTo(RATIO, 5);
        // Büyütme yapılmaz.
        expect(rect.width).toBeGreaterThanOrEqual(1200 - 1e-6);
        expect(rect.x).toBeGreaterThanOrEqual(0);
        expect(rect.y).toBeGreaterThanOrEqual(0);
        expect(rect.x + rect.width).toBeLessThanOrEqual(image.width + 1e-6);
        expect(rect.y + rect.height).toBeLessThanOrEqual(image.height + 1e-6);
      }
    }
  });

  it('küçük görseli kabul etmez', () => {
    expect(canCrop({ width: 1199, height: 2000 }, COVER_CROP)).toBe(false);
    expect(canCrop({ width: 2000, height: 629 }, COVER_CROP)).toBe(false);
    expect(canCrop({ width: 1200, height: 630 }, COVER_CROP)).toBe(true);
    expect(maxZoom({ width: 1200, height: 630 }, COVER_CROP)).toBe(1);
  });

  it('sürükleme kenarda durur', () => {
    const image = { width: 1200, height: 1260 };
    const moved = moveCrop(image, COVER_CROP, INITIAL_CROP, 500, -315);
    expect(moved).toEqual({ zoom: 1, x: 0.5, y: 1 });
    expect(moveCrop(image, COVER_CROP, moved, 0, 10_000).y).toBe(0);
  });
});

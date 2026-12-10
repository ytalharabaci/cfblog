import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { hasScripts, readPackage } from '../src/packages/read-package.ts';

const manifest = JSON.stringify({ name: 'x', version: '1.0.0', engine: '*', type: 'theme' });
const zip = (files: Record<string, string | Uint8Array>) =>
  zipSync(
    Object.fromEntries(
      Object.entries(files).map(([name, data]) => [
        name,
        typeof data === 'string' ? strToU8(data) : data,
      ]),
    ),
  );

describe('paket zip dosyası', () => {
  it('klasörün içinde veya dışında açılır, sistem dosyalarını atlar', () => {
    const files = { 'theme.json': manifest, 'assets/ı.css': 'a' };
    expect(() => readPackage(zip(files))).toThrow('izin verilmeyen');
    const pkg = readPackage(
      zip({
        'tema/theme.json': manifest,
        'tema/assets/a.js': 'ğ',
        '__MACOSX/tema/._a': 'x',
        'tema/.DS_Store': 'x',
      }),
    );
    expect(pkg.assets.get('a.js')).toBe('ğ');
    expect(hasScripts(pkg)).toBe(true);
    expect(hasScripts(readPackage(zip({ 'theme.json': manifest })))).toBe(false);
  });

  it.each(['../a.css', 'assets/../../a.css', '/a.css', 'assets/a.php', 'assets/a.html'])(
    '%s dosyasını reddeder',
    (name) => {
      expect(() => readPackage(zip({ 'theme.json': manifest, [name]: 'x' }))).toThrow(
        'izin verilmeyen',
      );
    },
  );

  it('açılınca çok büyüyen paketi açmadan reddeder', () => {
    const bomb = zip({ 'theme.json': manifest, 'assets/a.css': new Uint8Array(6 * 1024 * 1024) });
    expect(bomb.length).toBeLessThan(100_000);
    expect(() => readPackage(bomb)).toThrow('çok büyük');
  });

  it('zip olmayanı reddeder', () => {
    expect(() => readPackage(strToU8('merhaba'))).toThrow('geçerli bir .zip değil');
  });
});

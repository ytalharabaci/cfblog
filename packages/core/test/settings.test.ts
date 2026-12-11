import { describe, expect, it } from 'vitest';
import { siteSettingsSchema } from '../src/index.ts';

const accepts = (value: object) => siteSettingsSchema.safeParse(value).success;

describe('site ayarları', () => {
  it('boş girdide varsayılanları verir', () => {
    expect(siteSettingsSchema.parse({})).toMatchObject({ language: 'tr', postsPerPage: 10 });
  });

  it('adresi kökene indirger', () => {
    expect(siteSettingsSchema.parse({ baseUrl: 'https://ornek.com/yol/' }).baseUrl).toBe(
      'https://ornek.com',
    );
  });

  it('geçersiz değerleri reddeder', () => {
    expect(accepts({ timeZone: 'Mars/Olympus' })).toBe(false);
    expect(siteSettingsSchema.parse({ language: 'en' }).language).toBe('tr');
    expect(accepts({ baseUrl: 'ftp://ornek.com' })).toBe(false);
  });

  it.each(['javascript:alert(1)', '//kotu.com', '/\\kotu.com', 'data:x'])(
    'menüde %s bağlantısını reddeder',
    (url) => {
      expect(accepts({ menus: { header: [{ label: 'x', url }] } })).toBe(false);
    },
  );
});

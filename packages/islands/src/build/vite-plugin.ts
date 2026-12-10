import { bundleIslands } from './bundle.ts';

const ID = 'virtual:cfblog-islands';
const RESOLVED = `\0${ID}`;

/** Island'ları panele metin olarak gömer; siteyi derleyen panel onları yayına yazar. */
export function islandsPlugin() {
  return {
    name: 'cfblog-islands',
    resolveId: (id: string) => (id === ID ? RESOLVED : undefined),
    async load(id: string) {
      if (id !== RESOLVED) return undefined;
      return `export default ${JSON.stringify(await bundleIslands())}`;
    },
  };
}

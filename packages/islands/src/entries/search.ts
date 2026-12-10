import { normalizeForSearch } from '@cfblog/core/text';
import MiniSearch from 'minisearch';
import type { Mount } from '../island.ts';

interface SearchDocument {
  readonly url: string;
  readonly title: string;
  readonly excerpt: string;
  readonly terms: readonly string[];
  readonly text: string;
}

const MAX_RESULTS = 30;
const TYPING_PAUSE_MS = 200;
const FUZZY_MIN_LENGTH = 5;

export const mount: Mount = (element, labels) => {
  const form = element.querySelector('form');
  const input = element.querySelector<HTMLInputElement>('input[type="search"]');
  const status = element.querySelector<HTMLElement>('.search-status');
  const list = element.querySelector<HTMLElement>('.search-results');
  if (!form || !input || !status || !list) return;

  let index: Promise<MiniSearch<SearchDocument>> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const search = async () => {
    const query = input.value.trim();
    const url = new URL(location.href);
    if (query) url.searchParams.set('q', query);
    else url.searchParams.delete('q');
    history.replaceState(null, '', url);
    if (!query) {
      status.textContent = '';
      list.replaceChildren();
      return;
    }
    try {
      index ??= loadIndex();
      const found = (await index).search(query);
      // Yanıt beklerken yazmaya devam edildiyse sıradaki arama zaten yolda.
      if (query !== input.value.trim()) return;
      status.textContent =
        found.length > 0
          ? (labels['found'] ?? '').replace('{n}', String(found.length))
          : (labels['none'] ?? '');
      list.replaceChildren(
        ...found.slice(0, MAX_RESULTS).map((result) => resultItem(result as never)),
      );
    } catch {
      index = null;
      status.textContent = labels['failed'] ?? '';
    }
  };

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void search();
  });
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => void search(), TYPING_PAUSE_MS);
  });

  // Script yüklenene kadar yazılmış olanı silmez.
  input.value ||= new URL(location.href).searchParams.get('q') ?? '';
  if (input.value) void search();
  else input.focus();
};

async function loadIndex(): Promise<MiniSearch<SearchDocument>> {
  const response = await fetch('/search-index.json');
  if (!response.ok) throw new Error(`Arama dizini okunamadı: ${response.status}`);
  const { documents } = (await response.json()) as { documents: SearchDocument[] };
  const index = new MiniSearch<SearchDocument>({
    idField: 'url',
    fields: ['title', 'terms', 'excerpt', 'text'],
    storeFields: ['url', 'title', 'excerpt'],
    extractField: (document, field) => {
      const value = document[field as keyof SearchDocument];
      return typeof value === 'string' ? value : value.join(' ');
    },
    // Dizin ve sorgu aynı sadeleştirmeden geçer: "Işık" yazan "isik"i de bulur.
    processTerm: (term) => normalizeForSearch(term) || null,
    searchOptions: {
      prefix: true,
      fuzzy: (term) => (term.length >= FUZZY_MIN_LENGTH ? 0.2 : false),
      combineWith: 'AND',
      boost: { title: 4, terms: 2, excerpt: 1.5 },
    },
  });
  index.addAll(documents);
  return index;
}

function resultItem({ url, title, excerpt }: SearchDocument): HTMLElement {
  const item = document.createElement('li');
  const link = document.createElement('a');
  link.href = url;
  link.textContent = title;
  const text = document.createElement('p');
  text.textContent = excerpt;
  item.append(link, text);
  return item;
}

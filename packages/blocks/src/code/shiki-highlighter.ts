import type { LanguageInput } from 'shiki/core';
import type { Highlighter } from './highlighter.ts';

/** Yalnızca kullanılan dil indirilir. */
const LANGUAGES: Readonly<Record<string, LanguageInput>> = {
  bash: () => import('shiki/langs/bash.mjs'),
  c: () => import('shiki/langs/c.mjs'),
  cpp: () => import('shiki/langs/cpp.mjs'),
  csharp: () => import('shiki/langs/csharp.mjs'),
  css: () => import('shiki/langs/css.mjs'),
  diff: () => import('shiki/langs/diff.mjs'),
  docker: () => import('shiki/langs/docker.mjs'),
  go: () => import('shiki/langs/go.mjs'),
  html: () => import('shiki/langs/html.mjs'),
  ini: () => import('shiki/langs/ini.mjs'),
  java: () => import('shiki/langs/java.mjs'),
  javascript: () => import('shiki/langs/javascript.mjs'),
  json: () => import('shiki/langs/json.mjs'),
  jsx: () => import('shiki/langs/jsx.mjs'),
  kotlin: () => import('shiki/langs/kotlin.mjs'),
  markdown: () => import('shiki/langs/markdown.mjs'),
  php: () => import('shiki/langs/php.mjs'),
  powershell: () => import('shiki/langs/powershell.mjs'),
  python: () => import('shiki/langs/python.mjs'),
  ruby: () => import('shiki/langs/ruby.mjs'),
  rust: () => import('shiki/langs/rust.mjs'),
  sql: () => import('shiki/langs/sql.mjs'),
  swift: () => import('shiki/langs/swift.mjs'),
  toml: () => import('shiki/langs/toml.mjs'),
  tsx: () => import('shiki/langs/tsx.mjs'),
  typescript: () => import('shiki/langs/typescript.mjs'),
  xml: () => import('shiki/langs/xml.mjs'),
  yaml: () => import('shiki/langs/yaml.mjs'),
};

const ALIASES: Readonly<Record<string, string>> = {
  'c#': 'csharp',
  'c++': 'cpp',
  cs: 'csharp',
  dockerfile: 'docker',
  golang: 'go',
  htm: 'html',
  js: 'javascript',
  jsonc: 'json',
  kt: 'kotlin',
  md: 'markdown',
  mjs: 'javascript',
  ps1: 'powershell',
  py: 'python',
  rb: 'ruby',
  rs: 'rust',
  sh: 'bash',
  shell: 'bash',
  svg: 'xml',
  ts: 'typescript',
  yml: 'yaml',
  zsh: 'bash',
};

/** Bundan uzun kod renklendirilmez; tarayıcıyı uzun süre meşgul ederdi. */
const MAX_LENGTH = 60_000;

async function load() {
  const [{ createHighlighterCore, createCssVariablesTheme }, { createJavaScriptRegexEngine }] =
    await Promise.all([import('shiki/core'), import('shiki/engine/javascript')]);
  return createHighlighterCore({
    themes: [createCssVariablesTheme({ name: 'cfblog', variablePrefix: '--tk-' })],
    // WASM motoru panelin CSP'sinde çalışamaz.
    engine: createJavaScriptRegexEngine({ forgiving: true }),
  });
}

export function createShikiHighlighter(): Highlighter {
  let core: ReturnType<typeof load> | null = null;
  const cache = new Map<string, ReturnType<Highlighter>>();

  const highlight: Highlighter = async (code, language) => {
    const name = Object.hasOwn(ALIASES, language) ? (ALIASES[language] ?? '') : language;
    const loader = Object.hasOwn(LANGUAGES, name) ? LANGUAGES[name] : undefined;
    if (!loader || code.length > MAX_LENGTH) return null;
    core ??= load();
    const shiki = await core;
    await shiki.loadLanguage(loader);
    return shiki
      .codeToTokensBase(code, { lang: name, theme: 'cfblog' })
      .map((line) =>
        line.map(({ content, color }) => ({ text: content, className: tokenClass(color) })),
      );
  };

  return (code, language) => {
    const key = `${language}\n${code}`;
    let result = cache.get(key);
    if (!result) {
      result = highlight(code, language);
      cache.set(key, result);
      // Geçici bir indirme hatası oturum boyunca kalıcı olmasın.
      result.catch(() => {
        cache.delete(key);
        core = null;
      });
    }
    return result;
  };
}

/** `var(--tk-token-keyword)` → `tk-keyword` */
function tokenClass(color: string | undefined): string | null {
  const name = /^var\(--tk-token-([a-z-]+)\)$/.exec(color ?? '')?.[1];
  return name === undefined ? null : `tk-${name}`;
}

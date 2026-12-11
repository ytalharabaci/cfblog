import { Registry } from '@cfblog/core';
import type { Importer } from './importer.ts';
import { markdownImporter } from './markdown-importer.ts';

export function createImporters(): Registry<Importer> {
  return new Registry([markdownImporter]);
}

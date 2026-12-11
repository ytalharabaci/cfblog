import type { CreatePostInput, Media, Term } from '@cfblog/core';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client.ts';
import type { AdminApi } from '../src/api/admin-api.ts';
import type { ImportedPost } from '../src/import/importer.ts';
import { importPosts } from '../src/import/import-posts.ts';
import { markdownImages, replaceImages } from '../src/import/markdown-images.ts';
import { markdownImporter } from '../src/import/markdown-importer.ts';
import type { ProcessedImage } from '../src/media/image-processing.ts';

const NOW = new Date('2026-01-01T00:00:00.000Z');

async function read(files: Readonly<Record<string, string>>) {
  const list = Object.entries(files).map(([path, text]) => ({ path, file: new Blob([text]) }));
  return markdownImporter.read(list);
}
async function readOne(files: Readonly<Record<string, string>>): Promise<ImportedPost> {
  const { posts, errors } = await read(files);
  expect(errors).toEqual([]);
  if (!posts[0]) throw new Error('yazı yok');
  return posts[0];
}

describe('Markdown yazısı okuma', () => {
  it('baştaki bilgileri, kapağı ve yanındaki görselleri alır', async () => {
    const post = await readOne({
      'blog/guvenlik/index.tr.md': `---
title: "Güvenlik: Giriş"
date: 2024-05-06
description: Kısa özet
categories: [Güvenlik]
tags: ["Ağ", SIEM]
series: [Ağ Dersleri]
series_order: 3
image: featured.webp
featuredImageAlt: Kapak
draft: true
---
Metin ![A](./a%20b.png "Başlık") ![B](https://example.com/b.png) ![C](yok.png)
`,
      'blog/guvenlik/a b.png': 'a',
      'blog/guvenlik/featured.webp': 'k',
    });
    expect(post).toMatchObject({
      title: 'Güvenlik: Giriş',
      slug: 'guvenlik',
      excerpt: 'Kısa özet',
      publishedAt: '2024-05-06T00:00:00.000Z',
      isDraft: true,
      categories: ['Güvenlik'],
      tags: ['Ağ', 'SIEM'],
      series: { name: 'Ağ Dersleri', part: 3 },
      coverAlt: 'Kapak',
      warnings: ['Görsel bulunamadı: yok.png'],
    });
    expect(post.cover?.path).toBe('blog/guvenlik/featured.webp');
    expect([...post.images.keys()]).toEqual(['./a%20b.png']);
  });

  it('bilgi yoksa adı dosyadan, başlığı metinden alır', async () => {
    const post = await readOne({ 'x/2023-01-02-ilk-yazi.md': '﻿# İlk yazı\r\n\r\nMetin' });
    expect(post).toMatchObject({
      title: 'İlk yazı',
      slug: 'ilk-yazi',
      publishedAt: '2023-01-02T00:00:00.000Z',
      contentMd: 'Metin',
      series: null,
    });
  });

  it('site kökünden verilen görsel yolunu bulur', async () => {
    const post = await readOne({ 'b/a.md': '![x](/img/x.png)', 'b/static/img/x.png': 'x' });
    expect(post.images.get('/img/x.png')?.path).toBe('b/static/img/x.png');
  });

  it('bozuk dosya diğerlerini engellemez', async () => {
    const { posts, errors } = await read({
      'a.md': '---\ntitle: [\n---\nx',
      'b.md': '+++\ntitle = "x"\n+++\n',
      'c.md': 'Sağlam',
      'd.txt': 'yazı değil',
    });
    expect(posts.map(({ slug }) => slug)).toEqual(['c']);
    expect(errors).toHaveLength(2);
  });
});

describe('Markdown görselleri', () => {
  it('kod örneklerine dokunmaz', () => {
    const md = '![a](a.png)\n\n```md\n![kod](k.png)\n```\n\n`![satır](s.png)` ![b](<b c.png> "t")';
    expect(markdownImages(md).map(({ href }) => href)).toEqual(['a.png', 'b c.png']);
    expect(replaceImages(md, ({ href }) => (href === 'a.png' ? 'media:1' : null))).toBe(
      md.replace('a.png', 'media:1'),
    );
  });

  it('parantezli adresi ve başlığı korur', () => {
    expect(replaceImages('![a](w(1).png "t")', () => 'media:1')).toBe('![a](media:1 "t")');
  });
});

describe('yazıları ekleme', () => {
  const processed: ProcessedImage = {
    input: { baseKey: 'media/x', variants: [], alt: '', fallback: null },
    files: new Map(),
  };
  const draft: ImportedPost = {
    title: 'Yazı',
    slug: 'yazi',
    excerpt: '',
    contentMd: '![a](a.png)',
    publishedAt: '2025-01-01T00:00:00.000Z',
    isDraft: false,
    categories: ['Ağ'],
    tags: ['ağ', 'Yeni'],
    series: { name: 'Ağ', part: 2 },
    cover: null,
    coverAlt: '',
    images: new Map([['a.png', { path: 'a.png', file: new Blob() }]]),
    warnings: [],
  };

  function setup(failure: Error | null = null) {
    const created: CreatePostInput[] = [];
    const createTerm = vi.fn(({ name }: { name: string }) => Promise.resolve({ id: name } as Term));
    const api = {
      siteData: () =>
        Promise.resolve({ terms: [{ id: 'k1', taxonomy: 'category', slug: 'ag', name: 'Ağ' }] }),
      createTerm,
      createMedia: () => Promise.resolve({ id: 'm1' } as Media),
      createPost: (input: CreatePostInput) => {
        if (failure && input.title === 'Bozuk') return Promise.reject(failure);
        created.push(input);
        return Promise.resolve(input);
      },
    } as unknown as AdminApi;
    const images = {
      image: () => Promise.resolve(processed),
      cover: () => Promise.reject(new Error('küçük')),
    };
    const add = (posts: readonly ImportedPost[], publish = true) =>
      importPosts(api, images, posts, { publish, now: NOW, onProgress: () => undefined });
    return { add, created, createTerm };
  }

  it('görseli ve etiketi bağlar, var olan kategoriyi yeniden açmaz', async () => {
    const { add, created, createTerm } = setup();
    const report = await add([draft, { ...draft, slug: 'iki' }]);
    expect(report).toEqual({ added: 2, problems: [] });
    expect(created[0]).toMatchObject({
      contentMd: '![a](media:m1)',
      status: 'published',
      termIds: ['k1', 'ağ', 'Yeni'],
    });
    expect(createTerm).toHaveBeenCalledTimes(2);
  });

  it('taslağı ve ileri tarihli yazıyı yayına almaz', async () => {
    const { add, created } = setup();
    await add([
      { ...draft, isDraft: true },
      { ...draft, publishedAt: '2026-02-01T00:00:00.000Z' },
    ]);
    await add([draft], false);
    expect(created.map(({ status }) => status)).toEqual(['draft', 'draft', 'draft']);
  });

  it('bir yazının sorunu diğerlerini durdurmaz', async () => {
    const { add } = setup(new Error('olmadı'));
    const cover = { path: 'k.png', file: new Blob() };
    const report = await add([
      { ...draft, title: 'Bozuk' },
      { ...draft, cover },
    ]);
    expect(report).toEqual({ added: 1, problems: ['Bozuk: olmadı', 'Yazı: k.png: küçük'] });
  });

  it('oturum bitince durur', async () => {
    const { add, created } = setup(new ApiError('Oturum bitti.', 'unauthorized'));
    await expect(add([{ ...draft, title: 'Bozuk' }, draft])).rejects.toThrow('Oturum bitti.');
    expect(created).toEqual([]);
  });
});

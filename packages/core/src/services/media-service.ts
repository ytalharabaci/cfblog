import { type CreateMediaInput, type Media, MEDIA_MIME, mediaFileKey } from '../entities/media.ts';
import { NotFoundError, ValidationError } from '../errors/domain-error.ts';
import type { MediaFileStore, MediaReader, MediaWriter } from '../ports/media.ts';
import type { Clock, IdGenerator } from '../ports/system.ts';

export interface MediaServiceDeps {
  readonly reader: MediaReader;
  readonly writer: MediaWriter;
  readonly files: MediaFileStore;
  readonly clock: Clock;
  readonly ids: IdGenerator;
}

export class MediaService {
  readonly #deps: MediaServiceDeps;

  constructor(deps: MediaServiceDeps) {
    this.#deps = deps;
  }

  /** Dosyalar önceden yüklenmiş olmalıdır; böylece kırık görsel kaydı oluşmaz. */
  async create({ baseKey, variants, alt }: CreateMediaInput): Promise<Media> {
    const found = await Promise.all(
      variants.map(({ width }) => this.#deps.files.exists(mediaFileKey(baseKey, width))),
    );
    const largest = variants.at(-1);
    if (!largest || found.includes(false)) {
      throw new ValidationError('Görselin dosyaları yüklenmemiş.');
    }
    const media: Media = {
      id: this.#deps.ids.next(),
      baseKey,
      mime: MEDIA_MIME,
      width: largest.width,
      height: largest.height,
      variants,
      alt,
      createdAt: this.#deps.clock.now().toISOString(),
    };
    await this.#deps.writer.insert(media);
    return media;
  }

  async updateAlt(id: string, alt: string): Promise<Media> {
    const media = await this.#get(id);
    await this.#deps.writer.updateAlt(id, alt);
    return { ...media, alt };
  }

  async delete(id: string): Promise<void> {
    const { baseKey, variants } = await this.#get(id);
    await this.#deps.writer.delete(id);
    await this.#deps.files.delete(variants.map(({ width }) => mediaFileKey(baseKey, width)));
  }

  async #get(id: string): Promise<Media> {
    const media = await this.#deps.reader.getById(id);
    if (!media) throw new NotFoundError('Görsel bulunamadı.');
    return media;
  }
}

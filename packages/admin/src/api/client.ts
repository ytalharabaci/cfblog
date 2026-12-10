import { z } from 'zod';

const errorBodySchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    issues: z.array(z.object({ path: z.string(), message: z.string() })).default([]),
  }),
});

export class ApiError extends Error {
  override readonly name = 'ApiError';
  readonly code: string;

  constructor(message: string, code: string, cause?: unknown) {
    super(message, { cause });
    this.code = code;
  }
}

export interface RequestOptions {
  readonly method?: string;
  readonly json?: unknown;
  readonly body?: BodyInit;
  readonly headers?: Readonly<Record<string, string>>;
}

/** Yönetim API'sine giden tek yol. Her yanıt şemayla doğrulanır. */
export class ApiClient {
  async get<T>(path: string, schema: z.ZodType<T>): Promise<T> {
    return schema.parse(await (await this.send(path)).json());
  }

  async post<T>(path: string, json: unknown, schema: z.ZodType<T>): Promise<T> {
    return schema.parse(await (await this.send(path, { method: 'POST', json })).json());
  }

  async put<T>(path: string, json: unknown, schema: z.ZodType<T>): Promise<T> {
    return schema.parse(await (await this.send(path, { method: 'PUT', json })).json());
  }

  async send(path: string, options: RequestOptions = {}): Promise<Response> {
    const { method = 'GET', json, body, headers } = options;
    let response: Response;
    try {
      response = await fetch(`/admin/api${path}`, {
        method,
        // Oturum bitince Access giriş sayfasına yönlendirir; onu izlemek anlaşılmaz bir hata verir.
        redirect: 'manual',
        headers: { ...(json !== undefined && { 'Content-Type': 'application/json' }), ...headers },
        ...(json !== undefined ? { body: JSON.stringify(json) } : body !== undefined && { body }),
      });
    } catch (error) {
      throw new ApiError('Sunucuya ulaşılamadı. Bağlantınızı denetleyin.', 'network', error);
    }
    if (response.ok) return response;
    if (response.type === 'opaqueredirect' || response.status === 401) {
      throw new ApiError('Oturumunuz sona erdi. Sayfayı yenileyip yeniden girin.', 'unauthorized');
    }
    const parsed = errorBodySchema.safeParse(await response.json().catch(() => null));
    if (!parsed.success) {
      throw new ApiError(`Sunucu hatası (HTTP ${response.status}).`, 'internal');
    }
    const { code, message, issues } = parsed.data.error;
    const details = issues.map(({ message: detail }) => detail).join(' ');
    throw new ApiError(details ? `${message} ${details}` : message, code);
  }
}

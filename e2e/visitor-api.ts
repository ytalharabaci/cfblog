const text = (example: string) => ({ type: 'string', example });

const body = (properties: Readonly<Record<string, unknown>>) => ({
  required: true,
  content: {
    'application/json': {
      schema: { type: 'object', required: Object.keys(properties), properties },
    },
  },
});

const responses = { default: { description: 'Yanıt' } };

/** Ziyaretçi uçlarının OpenAPI tarifi. Tarayıcının hangi alanları deneyeceğini belirler. */
export function visitorApi(site: string, postId: string) {
  const edit = {
    parameters: [
      { name: 'id', in: 'path', required: true, schema: text('yorum') },
      { name: 'X-Edit-Key', in: 'header', required: true, schema: text('anahtar') },
    ],
    responses,
  };
  return {
    openapi: '3.0.3',
    info: { title: 'cfblog ziyaretçi API', version: '1' },
    servers: [{ url: site }],
    paths: {
      '/api/hit': {
        post: {
          requestBody: body({ postId: text(postId), since: text(''), referrer: text('ornek.com') }),
          responses,
        },
      },
      '/api/like': {
        post: {
          requestBody: body({ postId: text(postId), turnstileToken: text('jeton') }),
          responses,
        },
      },
      '/api/comments': {
        post: {
          requestBody: body({
            postId: text(postId),
            authorName: text('Ziyaretçi'),
            content: text('Merhaba'),
            turnstileToken: text('jeton'),
          }),
          responses,
        },
      },
      '/api/comments/{id}': {
        patch: { ...edit, requestBody: body({ content: text('Merhaba') }) },
        delete: edit,
      },
    },
  };
}

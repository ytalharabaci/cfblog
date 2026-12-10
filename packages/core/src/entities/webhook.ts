import { z } from 'zod';

export const MAX_WEBHOOKS = 5;

export const createWebhookInputSchema = z.object({
  url: z
    .url({ protocol: /^https$/, error: 'Adres https:// ile başlamalı.' })
    .max(1000)
    .regex(/^https:\/\/[^/?#@]+(?:[/?#]|$)/, 'Adres kullanıcı adı veya şifre içeremez.'),
});

export const webhookSchema = z.object({ id: z.string(), url: z.string() });
export type Webhook = z.infer<typeof webhookSchema>;

/** İmza anahtarı yalnızca oluşturulurken gösterilir. */
export const createdWebhookSchema = webhookSchema.extend({ secret: z.string() });
export type CreatedWebhook = z.infer<typeof createdWebhookSchema>;

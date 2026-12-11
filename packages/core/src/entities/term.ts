import { z } from 'zod';
import { slugSchema } from './post.ts';

export const taxonomySchema = z.enum(['category', 'tag']);
export const termSchema = z.object({
  id: z.string().min(1),
  taxonomy: taxonomySchema,
  slug: slugSchema,
  name: z.string().min(1),
  parentId: z.string().nullable(),
  description: z.string(),
});

export type Taxonomy = z.infer<typeof taxonomySchema>;
export type Term = z.infer<typeof termSchema>;

const termFields = {
  name: z.string().trim().min(1).max(100),
  slug: slugSchema.optional(),
  parentId: z.string().min(1).nullable().optional(),
  description: z.string().max(1000).optional(),
};
export const createTermInputSchema = z.object({ ...termFields, taxonomy: taxonomySchema });
export const updateTermInputSchema = z.object({
  ...termFields,
  name: termFields.name.optional(),
});
/** Kategorilerin veya etiketlerin yeni sırası. */
export const termOrderSchema = z.object({ ids: z.array(z.string().min(1)).min(1).max(500) });
export type CreateTermInput = z.infer<typeof createTermInputSchema>;
export type UpdateTermInput = z.infer<typeof updateTermInputSchema>;

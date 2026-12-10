import { z } from 'zod';

export const redirectSchema = z.object({
  fromPath: z.string(),
  toPath: z.string(),
  code: z.union([z.literal(301), z.literal(302)]),
});
export type Redirect = Readonly<z.infer<typeof redirectSchema>>;

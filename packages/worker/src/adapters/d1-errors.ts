import { ConflictError, ValidationError } from '@cfblog/core';

/** D1 kısıt hatalarını alan hatalarına çevirir. */
export async function runBatch(
  db: D1Database,
  statements: D1PreparedStatement[],
): Promise<D1Result[]> {
  try {
    return await db.batch(statements);
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message.includes('UNIQUE constraint failed')) {
      throw new ConflictError('Bu adres veya kimlik zaten kullanılıyor.', { cause: error });
    }
    if (message.includes('FOREIGN KEY constraint failed')) {
      throw new ValidationError('Var olmayan bir kayda bağlantı verilmiş.', [], { cause: error });
    }
    throw error;
  }
}

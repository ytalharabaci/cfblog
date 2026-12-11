// Tarayıcıların panelin bir script parçasını indiremeyince verdiği hatalar; ortak bir kodları yok.
const PATTERN =
  /dynamically imported module|importing a module script failed|unable to preload css/i;

export function isModuleError(error: unknown): error is Error {
  return error instanceof Error && PATTERN.test(error.message);
}

/** Hatanın adını verdiği dosya; Safari ad vermez. */
export function missingFile(error: Error): string | null {
  return /(?:https?:\/\/|\/)\S+$/.exec(error.message)?.[0] ?? null;
}

/** Hatalıysa sunucunun mesajıyla hata verir. */
export async function send(
  method: string,
  path: string,
  body?: unknown,
  editKey?: string,
): Promise<Response> {
  const response = await fetch(`/api${path}`, {
    method,
    headers: {
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
      ...(editKey !== undefined && { 'X-Edit-Key': editKey }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response;
}

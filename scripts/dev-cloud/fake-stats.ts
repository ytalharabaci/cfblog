const DAY_MS = 24 * 60 * 60 * 1000;

/** İstatistik sorgularına örnek yanıt verir; yerelde gerçek okunma kaydı tutulmaz. */
export function fakeStats(sql: string): Response {
  const rows = sql.includes('formatDateTime')
    ? Array.from({ length: 30 }, (_, i) => ({
        name: new Date(Date.now() - i * DAY_MS).toISOString().slice(0, 10),
        views: 40 + Math.round(30 * Math.sin(i / 3)),
      }))
    : sql.includes('blob2')
      ? [row('', 300), row('www.google.com', 120), row('news.ycombinator.com', 45)]
      : sql.includes('blob3')
        ? [row('TR', 320), row('DE', 80), row('US', 65)]
        : sql.includes('blob4')
          ? [row('mobile', 280), row('desktop', 170), row('tablet', 15)]
          : [];
  return Response.json({ data: rows.map(({ name, views }) => ({ name, views: String(views) })) });
}

function row(name: string, views: number) {
  return { name, views };
}

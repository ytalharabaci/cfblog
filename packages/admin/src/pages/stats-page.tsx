import { type SiteStats, STATS_DAYS, type ViewCount } from '@cfblog/core';
import { type ReactNode, useState } from 'react';
import { container } from '../container.ts';
import { formatDate } from '../ui/format.ts';
import { LoadView } from '../ui/load-view.tsx';

const DAY_MS = 24 * 60 * 60 * 1000;
const DAY = new Intl.DateTimeFormat('tr', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const NUMBER = new Intl.NumberFormat('tr');
const COUNTRY = new Intl.DisplayNames('tr', { type: 'region' });
const DEVICES: Readonly<Record<string, string>> = {
  mobile: 'Telefon',
  tablet: 'Tablet',
  desktop: 'Bilgisayar',
};

const load = () => container.api.stats();

export function StatsPage() {
  return (
    <>
      <div className="page-title">
        <h1>İstatistik</h1>
      </div>
      <LoadView load={load}>
        {({ configured, stats }) =>
          stats ? (
            <Stats stats={stats} />
          ) : (
            <p className="notice">
              {configured
                ? 'Henüz veri yok. İlk özet bir saat içinde hazırlanır.'
                : 'İstatistik için ayrı bir API anahtarı gerekir: "Account Analytics: Read" izinli bir token oluşturup CF_ANALYTICS_TOKEN adıyla kaydedin.'}
            </p>
          )
        }
      </LoadView>
    </>
  );
}

function Stats({ stats }: { readonly stats: SiteStats }) {
  const days = lastDays(stats);
  const total = days.reduce((sum, { views }) => sum + views, 0);
  return (
    <>
      <section className="card" aria-labelledby="stats-days">
        <h2 id="stats-days">Son {STATS_DAYS} gün</h2>
        <p>
          <strong className="stat-total">{NUMBER.format(total)}</strong> okunma
        </p>
        <DayChart days={days} />
        <p className="hint">
          Son güncelleme: {formatDate(stats.generatedAt)}. Günler UTC&apos;dir.
        </p>
      </section>
      <div className="stat-columns">
        <Ranking
          title="En çok okunanlar"
          items={stats.posts}
          label={({ path, name }) => <a href={path}>{name}</a>}
        />
        <Ranking
          title="Nereden geldiler"
          items={stats.referrers}
          label={({ name }) => name || 'Doğrudan'}
        />
        <Ranking title="Ülkeler" items={stats.countries} label={({ name }) => countryName(name)} />
        <Ranking
          title="Cihazlar"
          items={stats.devices}
          label={({ name }) => DEVICES[name] ?? name}
        />
      </div>
    </>
  );
}

/** Okunma olmayan günler veride yoktur; grafikte sıfır olarak görünmelidir. */
function lastDays({ days, generatedAt }: SiteStats): readonly ViewCount[] {
  const views = new Map(days.map((day) => [day.name, day.views]));
  return Array.from({ length: STATS_DAYS }, (_, i) => {
    const time = Date.parse(generatedAt) - (STATS_DAYS - 1 - i) * DAY_MS;
    const name = new Date(time).toISOString().slice(0, 10);
    return { name, views: views.get(name) ?? 0 };
  });
}

function dayLabel({ name }: ViewCount): string {
  return DAY.format(new Date(name));
}

function DayChart({ days }: { readonly days: readonly ViewCount[] }) {
  const [active, setActive] = useState<ViewCount | null>(null);
  const max = Math.max(...days.map(({ views }) => views), 1);
  const first = days[0];
  const last = days.at(-1);
  return (
    <>
      <div className="day-chart" aria-hidden="true" onPointerLeave={() => setActive(null)}>
        <span className="day-chart-max">{NUMBER.format(max)}</span>
        {days.map((day) => (
          <span
            key={day.name}
            className="day-column"
            onPointerEnter={() => setActive(day)}
            onPointerDown={() => setActive(day)}
          >
            <span style={{ blockSize: `${(day.views / max) * 100}%` }} />
          </span>
        ))}
        {active && (
          <span className="day-tooltip">
            {dayLabel(active)} · <strong>{NUMBER.format(active.views)}</strong>
          </span>
        )}
      </div>
      <p className="day-axis hint" aria-hidden="true">
        <span>{first && dayLabel(first)}</span>
        <span>{last && dayLabel(last)}</span>
      </p>
      <details>
        <summary>Tablo olarak göster</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">Gün</th>
              <th scope="col">Okunma</th>
            </tr>
          </thead>
          <tbody>
            {days.toReversed().map((day) => (
              <tr key={day.name}>
                <td>{dayLabel(day)}</td>
                <td>{NUMBER.format(day.views)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}

interface RankingProps<T extends ViewCount> {
  readonly title: string;
  readonly items: readonly T[];
  readonly label: (item: T) => ReactNode;
}

const VISIBLE_ROWS = 10;

function Ranking<T extends ViewCount>({ title, items, label }: RankingProps<T>) {
  const max = Math.max(...items.map(({ views }) => views), 1);
  return (
    <section className="card">
      <h2>{title}</h2>
      {items.length === 0 && <p className="empty">Henüz veri yok.</p>}
      <ol className="ranking">
        {items.slice(0, VISIBLE_ROWS).map((item) => (
          <li key={item.name}>
            <span>{label(item)}</span>
            <span>{NUMBER.format(item.views)}</span>
            <span
              className="ranking-bar"
              style={{ inlineSize: `${(item.views / max) * 100}%` }}
              aria-hidden="true"
            />
          </li>
        ))}
      </ol>
    </section>
  );
}

function countryName(code: string): string {
  try {
    return (code && COUNTRY.of(code)) || 'Bilinmiyor';
  } catch {
    return code;
  }
}

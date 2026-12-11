import { type MenuItem, SOCIAL_NETWORKS, type SocialNetwork, socialNetworkOf } from '@cfblog/core';
import { useState } from 'react';
import { Field } from '../ui/field.tsx';
import { MenuEditor } from './menu-editor.tsx';

interface SocialFieldsProps {
  readonly links: readonly MenuItem[];
  readonly onChange: (links: readonly MenuItem[]) => void;
}

type Drafts = Readonly<Partial<Record<SocialNetwork['id'], string>>>;

/** Bilinen ağlar için birer adres kutusu, diğer bağlantılar için serbest liste. */
export function SocialFields({ links, onChange }: SocialFieldsProps) {
  const known = (link: MenuItem) => socialNetworkOf(link.url) !== null;
  const others = links.filter((link) => !known(link));
  const [drafts, setDrafts] = useState<Drafts>(() =>
    Object.fromEntries(links.flatMap(({ url }) => [[socialNetworkOf(url)?.id ?? '', url]])),
  );
  // Yazılırken yarım kalan adres kaydedilmez, kutuda kalır.
  const accounts = (from: Drafts): MenuItem[] =>
    SOCIAL_NETWORKS.flatMap(({ id, name }) => {
      const url = from[id]?.trim() ?? '';
      return socialNetworkOf(url)?.id === id ? [{ label: name, url }] : [];
    });
  const edit = (id: SocialNetwork['id'], url: string) => {
    const next = { ...drafts, [id]: url };
    setDrafts(next);
    onChange([...accounts(next), ...others]);
  };
  return (
    <>
      <section className="card">
        <h2>Sosyal hesaplar</h2>
        <p className="hint">Sitenin altında ve yazar kutusunda simgeleriyle görünür.</p>
        {SOCIAL_NETWORKS.map((network) => {
          const value = drafts[network.id] ?? '';
          const isWrong = value.trim() !== '' && socialNetworkOf(value.trim())?.id !== network.id;
          return (
            <Field
              key={network.id}
              label={network.name}
              {...(isWrong && {
                hint: `Bir ${network.name} adresi yazın, örneğin ${network.example}`,
              })}
            >
              {(props) => (
                <input
                  {...props}
                  type="url"
                  inputMode="url"
                  placeholder={network.example}
                  aria-invalid={isWrong}
                  value={value}
                  onChange={({ target }) => edit(network.id, target.value)}
                />
              )}
            </Field>
          );
        })}
      </section>
      <MenuEditor
        title="Diğer bağlantılar"
        items={others}
        onChange={(items) => onChange([...accounts(drafts), ...items])}
      />
    </>
  );
}

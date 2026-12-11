import { usePublishing } from '../publish/publish-context.ts';
import { findNewRelease } from '../update/new-release.ts';
import { useLoad } from './use-load.ts';

/** Denetlenemezse görünmez; güncelleme haberi paneli engellememeli. */
export function UpdateNotice() {
  const { state } = useLoad(findNewRelease);
  const { busy, update } = usePublishing();
  if (state.status !== 'ready' || state.data === null) return null;
  const release = state.data;
  const notes = release.releaseNotes.flatMap((entry) => entry.notes);
  return (
    <div className="notice update-notice">
      <div className="update-summary">
        <p>
          <strong>cfblog {release.version} çıktı.</strong>
        </p>
        {notes.length > 0 && (
          <>
            <p>Neler değişti:</p>
            <ul>
              {notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </>
        )}
        <p className="hint">
          Güncelleme bitene kadar bu sekmeyi kapatmayın. Siteniz açık kalır, yazılarınız ve
          ayarlarınız değişmez.
        </p>
      </div>
      <button
        type="button"
        className="primary"
        disabled={busy}
        onClick={() => void update(release)}
      >
        Güncelle
      </button>
    </div>
  );
}

import { usePublishing } from '../publish/publish-context.ts';
import { findNewRelease } from '../update/new-release.ts';
import { useLoad } from './use-load.ts';

/** Denetlenemezse görünmez; güncelleme haberi paneli engellememeli. */
export function UpdateNotice() {
  const { state } = useLoad(findNewRelease);
  const { busy, update } = usePublishing();
  if (state.status !== 'ready' || state.data === null) return null;
  const release = state.data;
  return (
    <div className="notice update-notice">
      <p>cfblog {release.version} çıktı. Yazılarınız ve ayarlarınız korunur.</p>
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

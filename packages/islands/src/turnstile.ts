interface Turnstile {
  render(
    container: HTMLElement,
    options: {
      sitekey: string;
      appearance: 'interaction-only';
      callback: (token: string) => void;
      'error-callback': () => void;
    },
  ): string;
  remove(id: string): void;
}

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

const URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

/** Bot koruması ancak ziyaretçi bir şey yapmak isteyince indirilir. */
export function loadTurnstile(): Promise<Turnstile> {
  return new Promise((resolve, reject) => {
    if (window.turnstile) {
      resolve(window.turnstile);
      return;
    }
    let script = document.querySelector<HTMLScriptElement>(`script[src="${URL}"]`);
    if (!script) {
      script = document.createElement('script');
      script.src = URL;
      document.head.append(script);
    }
    const failed = script;
    script.addEventListener('load', () => {
      if (window.turnstile) resolve(window.turnstile);
      else reject(new Error('Turnstile yüklenemedi.'));
    });
    script.addEventListener('error', () => {
      // Sonraki deneme baştan indirebilsin.
      failed.remove();
      reject(new Error('Turnstile yüklenemedi.'));
    });
  });
}

/** Her gönderim için yeni bir jeton alır. Gerekirse `container` içinde soru gösterir. */
export async function humanToken(container: HTMLElement, sitekey: string): Promise<string> {
  const turnstile = await loadTurnstile();
  let id = '';
  try {
    return await new Promise<string>((resolve, reject) => {
      id = turnstile.render(container, {
        sitekey,
        appearance: 'interaction-only',
        callback: resolve,
        'error-callback': () => reject(new Error('Doğrulanamadı.')),
      });
    });
  } finally {
    // `callback` render sırasında da çağrılabilir; kimlik o anda henüz yoktur.
    setTimeout(() => turnstile.remove(id));
  }
}

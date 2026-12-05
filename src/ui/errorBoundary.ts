/**
 * Hata sınırı: beklenmeyen bir hata (yakalanmamış istisna ya da reddedilmiş söz) olursa oyuncuya
 * "Bir şeyler ters gitti — yeniden yükle" bandı gösterilir ve hata konsola yazılır. Bant bir kez
 * çıkar; dokununca sayfa yenilenir. Kayıt (`localStorage`) bozulmaz, yenileme ilerlemeyi korur.
 */

export const ERROR_BANNER_TEXT = 'Bir şeyler ters gitti — yeniden yükle';

/** Zararsız tarayıcı gürültüsü: oyunu bozmayan hatalar banda yol açmaz. */
export function isIgnorableError(message: string): boolean {
  return /ResizeObserver loop/i.test(message);
}

export interface ErrorBoundary {
  /** Bant gösterildi mi? */
  readonly shown: boolean;
  dispose(): void;
}

export function installErrorBoundary(
  uiRoot: HTMLElement,
  reload: () => void = () => window.location.reload(),
): ErrorBoundary {
  let banner: HTMLButtonElement | null = null;

  const show = (): void => {
    if (banner) return;
    banner = document.createElement('button');
    banner.type = 'button';
    banner.className = 'status-banner error-banner';
    banner.textContent = ERROR_BANNER_TEXT;
    banner.addEventListener('click', reload);
    uiRoot.appendChild(banner);
  };

  const onError = (event: ErrorEvent): void => {
    if (isIgnorableError(event.message)) return;
    console.error('Beklenmeyen hata:', event.error ?? event.message);
    show();
  };
  const onRejection = (event: PromiseRejectionEvent): void => {
    console.error('Beklenmeyen hata (söz reddi):', event.reason);
    show();
  };

  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);

  return {
    get shown() {
      return banner !== null;
    },
    dispose(): void {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
      banner?.remove();
      banner = null;
    },
  };
}

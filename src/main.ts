import './ui/styles.css';
import { startGame } from './game/game';

function bootstrap(): void {
  const canvas = document.getElementById('game-canvas');
  const uiRoot = document.getElementById('ui-root');

  if (!(canvas instanceof HTMLCanvasElement) || !(uiRoot instanceof HTMLElement)) {
    throw new Error('Oyun kök elemanları bulunamadı.');
  }

  const host = startGame(canvas, uiRoot);

  // Bölüm editörü yalnızca `npm run dev` ile ve `?editor` varken yüklenir. `import.meta.env.DEV`
  // prod derlemede `false`'a çevrildiği için bu blok ve dinamik import pakete hiç girmez.
  if (import.meta.env.DEV && host && new URLSearchParams(window.location.search).has('editor')) {
    void import('./editor/editor').then(({ startEditor }) => {
      startEditor(host, uiRoot);
    });
  }
}

bootstrap();

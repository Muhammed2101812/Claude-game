import './ui/styles.css';
import { startGame } from './game/game';

function bootstrap(): void {
  const canvas = document.getElementById('game-canvas');
  const uiRoot = document.getElementById('ui-root');

  if (!(canvas instanceof HTMLCanvasElement) || !(uiRoot instanceof HTMLElement)) {
    throw new Error('Oyun kök elemanları bulunamadı.');
  }

  startGame(canvas, uiRoot);
}

bootstrap();

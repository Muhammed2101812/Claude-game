import * as THREE from 'three';
import type { Vec3 } from '../sim/vec3';
import {
  buildViewProjectionMatrix,
  equatorialAngleToDir,
  equatorialDirToAngle,
  OrbitDialPicker,
  type OrbitPickParams,
} from './orbitPick';

export type DragMode = 'none' | 'moon' | 'camera' | 'pinch';

export interface InputCallbacks {
  getMoonWorldPos: () => THREE.Vector3;
  getMoonTargetDir: () => Vec3;
  onMoonTarget: (dir: Vec3) => void;
  onMoonDragChange: (dragging: boolean) => void;
  onCameraOrbit: (dx: number, dy: number, viewportMinDim: number) => void;
  onCameraZoom: (factor: number) => void;
  onCameraReset: () => void;
  /**
   * Boş alana (Ay'a değil) basıldığında çağrılır; dokunuş bir hedefe (ör. açıktaki inci)
   * isabet ettiyse `true` döner ve kamera sürüklemesi başlatılmaz. Sıra: Ay → hedef → kamera.
   */
  onTapTarget?: (clientX: number, clientY: number) => boolean;
}

export interface InputOptions {
  canvas: HTMLCanvasElement;
  camera: THREE.PerspectiveCamera;
  orbitRadius: number;
  moonHitRadius: number;
  callbacks: InputCallbacks;
}

export interface InputController {
  /** Ay sürüklemesini aç/kapat (ör. kazanma kartı açıkken kapalı); kamera hareketi etkilenmez. */
  setMoonDragEnabled(enabled: boolean): void;
  readonly mode: DragMode;
  readonly isDraggingCamera: boolean;
  readonly isDraggingMoon: boolean;
  dispose(): void;
}

interface PointerPos {
  x: number;
  y: number;
}

/**
 * Yalnızca Pointer Events kullanan mobil-öncelikli girdi yöneticisi.
 * - Ay dokunma alanı genişletilmiştir (>= 2.5x görsel yarıçap).
 * - Sürükleme başında mod kilitlenir ('moon' veya 'camera'), ortada değişmez.
 * - Ay sürüklemesi kadran (dial) eşlemesi + göreli mod kullanır (ilk dokunuşta zıplamaz).
 * - İki parmak pinch ve fare tekerleği zoom yapar; çift dokunma kamerayı sıfırlar.
 */
export function createInputController(options: InputOptions): InputController {
  const { canvas, camera, orbitRadius, moonHitRadius, callbacks } = options;

  const pointers = new Map<number, PointerPos>();
  let mode: DragMode = 'none';
  let activeMoonPointerId: number | null = null;
  let activeCameraPointerId: number | null = null;
  let lastPinchDist = 0;
  let moonDragEnabled = true;

  let lastTapTime = 0;
  let lastTapX = 0;
  let lastTapY = 0;

  // Event handler içinde nesne oluşturmamak için ön-tahsisli nesneler
  const ndc = new THREE.Vector2();
  const raycaster = new THREE.Raycaster();
  const moonHitSphere = new THREE.Sphere(new THREE.Vector3(), moonHitRadius);
  const vpMatrix = new THREE.Matrix4();
  const dialPicker = new OrbitDialPicker();
  const pickParams: {
    viewProjectionMatrix: THREE.Matrix4;
    viewportWidth: number;
    viewportHeight: number;
    orbitRadius: number;
  } = {
    viewProjectionMatrix: vpMatrix,
    viewportWidth: 1,
    viewportHeight: 1,
    orbitRadius,
  };

  const refreshPickParams = (rect: DOMRect): OrbitPickParams => {
    buildViewProjectionMatrix(camera, vpMatrix);
    pickParams.viewportWidth = Math.max(1, rect.width);
    pickParams.viewportHeight = Math.max(1, rect.height);
    return pickParams;
  };

  const hitTestMoon = (clientX: number, clientY: number, rect: DOMRect): boolean => {
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    ndc.set(((clientX - rect.left) / w) * 2 - 1, -((clientY - rect.top) / h) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    moonHitSphere.center.copy(callbacks.getMoonWorldPos());
    moonHitSphere.radius = moonHitRadius;
    return raycaster.ray.intersectsSphere(moonHitSphere);
  };

  const computePinchDistance = (): number => {
    const it = pointers.values();
    const first = it.next().value as PointerPos | undefined;
    const second = it.next().value as PointerPos | undefined;
    if (!first || !second) {
      return 0;
    }
    return Math.hypot(second.x - first.x, second.y - first.y);
  };

  const onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 && e.pointerType === 'mouse') {
      return;
    }
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.size === 1) {
      const rect = canvas.getBoundingClientRect();
      if (moonDragEnabled && hitTestMoon(e.clientX, e.clientY, rect)) {
        mode = 'moon';
        activeMoonPointerId = e.pointerId;
        callbacks.onMoonDragChange(true);

        const params = refreshPickParams(rect);
        const moonAngle = equatorialDirToAngle(callbacks.getMoonTargetDir());
        dialPicker.beginRelativeDrag(
          e.clientX - rect.left,
          e.clientY - rect.top,
          moonAngle,
          params,
        );
      } else if (callbacks.onTapTarget?.(e.clientX, e.clientY)) {
        // Dokunuş bir hedefi (inci) topladı: kamera sürüklemesi başlamaz; işaretçi serbest bırakılır
        canvas.releasePointerCapture(e.pointerId);
        pointers.delete(e.pointerId);
      } else {
        // Çift dokunma kontrolü (boş alanda)
        const now = performance.now();
        const distFromLastTap = Math.hypot(e.clientX - lastTapX, e.clientY - lastTapY);
        if (now - lastTapTime < 320 && distFromLastTap < 28) {
          lastTapTime = 0;
          callbacks.onCameraReset();
        } else {
          lastTapTime = now;
          lastTapX = e.clientX;
          lastTapY = e.clientY;
        }

        mode = 'camera';
        activeCameraPointerId = e.pointerId;
      }
    } else if (pointers.size === 2 && mode !== 'moon') {
      // Sürükleme ortasında Ay modu asla bozulmaz; yalnızca kamera modunda pinch'e geçilir
      mode = 'pinch';
      activeCameraPointerId = null;
      lastPinchDist = computePinchDistance();
    }
  };

  const onPointerMove = (e: PointerEvent): void => {
    const prev = pointers.get(e.pointerId);
    if (!prev) {
      return;
    }

    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    prev.x = e.clientX;
    prev.y = e.clientY;

    if (mode === 'moon' && e.pointerId === activeMoonPointerId) {
      const rect = canvas.getBoundingClientRect();
      const params = refreshPickParams(rect);
      const nextAngle = dialPicker.updateRelativeDrag(
        e.clientX - rect.left,
        e.clientY - rect.top,
        params,
      );
      if (nextAngle !== null) {
        callbacks.onMoonTarget(equatorialAngleToDir(nextAngle));
      }
    } else if (mode === 'camera' && e.pointerId === activeCameraPointerId) {
      const minDim = Math.min(window.innerWidth, window.innerHeight);
      callbacks.onCameraOrbit(dx, dy, minDim);
    } else if (mode === 'pinch' && pointers.size >= 2) {
      const dist = computePinchDistance();
      if (lastPinchDist > 8 && dist > 8) {
        callbacks.onCameraZoom(lastPinchDist / dist);
      }
      lastPinchDist = dist;
    }
  };

  const releasePointer = (e: PointerEvent): void => {
    if (canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    pointers.delete(e.pointerId);

    if (mode === 'moon' && e.pointerId === activeMoonPointerId) {
      activeMoonPointerId = null;
      mode = 'none';
      dialPicker.endRelativeDrag();
      callbacks.onMoonDragChange(false);
    } else if (mode === 'pinch') {
      if (pointers.size < 2) {
        mode = 'none';
        lastPinchDist = 0;
      }
    } else if (mode === 'camera' && e.pointerId === activeCameraPointerId) {
      activeCameraPointerId = null;
      mode = 'none';
    }

    if (pointers.size === 0 && mode !== 'none') {
      if (mode === 'moon') {
        dialPicker.endRelativeDrag();
        callbacks.onMoonDragChange(false);
      }
      mode = 'none';
      activeMoonPointerId = null;
      activeCameraPointerId = null;
    }
  };

  const onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const factor = Math.exp(e.deltaY * 0.0012);
    callbacks.onCameraZoom(factor);
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', releasePointer);
  canvas.addEventListener('pointercancel', releasePointer);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  return {
    setMoonDragEnabled(enabled: boolean): void {
      moonDragEnabled = enabled;
    },
    get mode(): DragMode {
      return mode;
    },
    get isDraggingCamera(): boolean {
      return mode === 'camera' || mode === 'pinch';
    },
    get isDraggingMoon(): boolean {
      return mode === 'moon';
    },
    dispose(): void {
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', releasePointer);
      canvas.removeEventListener('pointercancel', releasePointer);
      canvas.removeEventListener('wheel', onWheel);
    },
  };
}

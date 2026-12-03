import * as THREE from 'three';
import type { Vec3 } from '../sim/vec3';

export type DragMode = 'none' | 'moon' | 'camera' | 'pinch';

export interface InputCallbacks {
  getMoonWorldPos: () => THREE.Vector3;
  onMoonTarget: (dir: Vec3) => void;
  onMoonDragChange: (dragging: boolean) => void;
  onCameraOrbit: (dx: number, dy: number, viewportMinDim: number) => void;
  onCameraZoom: (factor: number) => void;
  onCameraReset: () => void;
}

export interface InputOptions {
  canvas: HTMLCanvasElement;
  camera: THREE.PerspectiveCamera;
  orbitRadius: number;
  moonHitRadius: number;
  callbacks: InputCallbacks;
}

export interface InputController {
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
 * - İki parmak pinch ve fare tekerleği zoom yapar; çift dokunma kamerayı sıfırlar.
 */
export function createInputController(options: InputOptions): InputController {
  const { canvas, camera, orbitRadius, moonHitRadius, callbacks } = options;

  const pointers = new Map<number, PointerPos>();
  let mode: DragMode = 'none';
  let activeMoonPointerId: number | null = null;
  let activeCameraPointerId: number | null = null;
  let lastPinchDist = 0;

  let lastTapTime = 0;
  let lastTapX = 0;
  let lastTapY = 0;

  // Döngü / event içinde nesne oluşturmamak için ön-tahsisli vektörler
  const ndc = new THREE.Vector2();
  const raycaster = new THREE.Raycaster();
  const moonHitSphere = new THREE.Sphere(new THREE.Vector3(), moonHitRadius);
  const orbitSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), orbitRadius);
  const equatorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hitPoint = new THREE.Vector3();

  const updateRay = (clientX: number, clientY: number): void => {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    ndc.set(((clientX - rect.left) / w) * 2 - 1, -((clientY - rect.top) / h) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
  };

  const hitTestMoon = (clientX: number, clientY: number): boolean => {
    updateRay(clientX, clientY);
    moonHitSphere.center.copy(callbacks.getMoonWorldPos());
    moonHitSphere.radius = moonHitRadius;
    return raycaster.ray.intersectsSphere(moonHitSphere);
  };

  const projectPointerToEquatorialDir = (clientX: number, clientY: number): Vec3 | null => {
    updateRay(clientX, clientY);

    // Önce yörünge küresiyle kesişimi dene (kameraya bakan ön yarımküre)
    let hit = raycaster.ray.intersectSphere(orbitSphere, hitPoint);
    if (!hit) {
      // Ekran kenarlarında küre dışına taşılırsa ekvator düzlemiyle kesiştir
      hit = raycaster.ray.intersectPlane(equatorPlane, hitPoint);
    }
    if (!hit) {
      return null;
    }

    // Ekvator kilidi: y = 0 düzlemine izdüşürüp birimleştir
    const len = Math.hypot(hitPoint.x, hitPoint.z);
    if (len < 1e-5) {
      return null;
    }
    return { x: hitPoint.x / len, y: 0, z: hitPoint.z / len };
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
      if (hitTestMoon(e.clientX, e.clientY)) {
        mode = 'moon';
        activeMoonPointerId = e.pointerId;
        callbacks.onMoonDragChange(true);
        const dir = projectPointerToEquatorialDir(e.clientX, e.clientY);
        if (dir) {
          callbacks.onMoonTarget(dir);
        }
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
      const dir = projectPointerToEquatorialDir(e.clientX, e.clientY);
      if (dir) {
        callbacks.onMoonTarget(dir);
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

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const PREFERS_REDUCED_MOTION =
  typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;

function shadowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(128, 128, 4, 128, 128, 126);
  gradient.addColorStop(0, 'rgba(10,12,16,0.42)');
  gradient.addColorStop(0.5, 'rgba(10,12,16,0.18)');
  gradient.addColorStop(1, 'rgba(10,12,16,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function addLights(scene) {
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8f959d, 0.5));

  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(3.4, 5, 4);
  scene.add(key);

  const fill = new THREE.DirectionalLight(0xdfe8ff, 0.9);
  fill.position.set(-4.5, 2, 3);
  scene.add(fill);

  const rim = new THREE.DirectionalLight(0xffffff, 1.6);
  rim.position.set(-2.5, 3.5, -4.5);
  scene.add(rim);
}

function environmentFor(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(new RoomEnvironment(), 0.04);
  pmrem.dispose();
  return target;
}

function frameCamera(camera, object, margin = 1.55) {
  const box = new THREE.Box3().setFromObject(object);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const extent = Math.max(size.x, size.y, size.z * 1.2);
  const fov = THREE.MathUtils.degToRad(camera.fov);
  const distance = (extent / 2 / Math.tan(fov / 2)) * margin;

  const direction = new THREE.Vector3(0.32, 0.2, 1).normalize();
  camera.position.copy(center).addScaledVector(direction, distance);
  camera.lookAt(center);
  camera.near = Math.max(distance * 0.01, 0.01);
  camera.far = distance * 20;
  camera.updateProjectionMatrix();

  return { box, size, center };
}

export class Viewer {
  /**
   * @param {HTMLElement} container
   * @param {() => Promise<THREE.Object3D>} load
   */
  constructor(container, load, options = {}) {
    this.container = container;
    this.autoRotate = options.autoRotate !== false && !PREFERS_REDUCED_MOTION;
    this.lastInteraction = performance.now();
    this.targetTilt = 0;
    this.disposed = false;

    const canvas = document.createElement('canvas');
    canvas.className = 'viewer-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    container.insertBefore(canvas, container.firstChild);
    this.canvas = canvas;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;

    this.scene = new THREE.Scene();
    this.envTarget = environmentFor(this.renderer);
    this.scene.environment = this.envTarget.texture;
    if ('environmentIntensity' in this.scene) this.scene.environmentIntensity = 0.85;
    addLights(this.scene);

    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    this.root = new THREE.Group();
    this.root.rotation.y = -0.5;
    this.scene.add(this.root);

    this.clockStart = performance.now();
    this.lastFrame = performance.now();
    this.resize = this.resize.bind(this);
    this.tick = this.tick.bind(this);
    this.onPointerDown = this.onPointerDown.bind(this);
    this.onPointerMove = this.onPointerMove.bind(this);
    this.onPointerUp = this.onPointerUp.bind(this);

    this.observer = new ResizeObserver(this.resize);
    this.observer.observe(container);
    this.resize();

    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerUp);

    this.raf = requestAnimationFrame(this.tick);

    this.ready = Promise.resolve()
      .then(load)
      .then((model) => {
        if (this.disposed) return;
        this.model = model;
        this.root.add(model);
        const { box } = frameCamera(this.camera, model);
        if (options.shadow !== false) this.addShadow(box);
      })
      .catch((error) => {
        console.warn('Modello 3D non caricato:', error);
      });
  }

  addShadow(box) {
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(3, 3),
      new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = box.min.y - 0.01;
    this.scene.add(shadow);
    this.shadow = shadow;
  }

  resize() {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (!width || !height) return;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  onPointerDown(event) {
    this.dragging = true;
    this.lastX = event.clientX;
    this.lastY = event.clientY;
    this.lastInteraction = performance.now();
    this.canvas.setPointerCapture?.(event.pointerId);
  }

  onPointerMove(event) {
    if (!this.dragging) return;
    const dx = event.clientX - this.lastX;
    const dy = event.clientY - this.lastY;
    this.root.rotation.y += dx * 0.009;
    this.targetTilt = THREE.MathUtils.clamp(this.targetTilt + dy * 0.004, -0.32, 0.32);
    this.lastX = event.clientX;
    this.lastY = event.clientY;
    this.lastInteraction = performance.now();
  }

  onPointerUp() {
    this.dragging = false;
    this.lastInteraction = performance.now();
  }

  tick() {
    this.raf = requestAnimationFrame(this.tick);
    const now = performance.now();
    const delta = Math.min((now - this.lastFrame) / 1000, 0.05);
    this.lastFrame = now;

    if (!this.dragging) {
      if (this.autoRotate && now - this.lastInteraction > 2400) {
        this.root.rotation.y += delta * 0.42;
      }
      this.root.rotation.x += (this.targetTilt - this.root.rotation.x) * 0.09;
    } else {
      this.root.rotation.x += (this.targetTilt - this.root.rotation.x) * 0.2;
    }

    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.observer.disconnect();

    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointercancel', this.onPointerUp);

    if (this.shadow) {
      this.shadow.geometry.dispose();
      this.shadow.material.map?.dispose();
      this.shadow.material.dispose();
    }

    this.envTarget.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss?.();
    this.canvas.remove();
  }
}

/**
 * Renderizza un'anteprima per ogni prodotto e restituisce una mappa id -> dataURL PNG.
 * I modelli sono condivisi con i viewer: non vanno distrutti qui.
 */
export async function makeThumbnails(items, size = 540) {
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true
  });
  renderer.setPixelRatio(1);
  renderer.setSize(size, size);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;

  const scene = new THREE.Scene();
  const envTarget = environmentFor(renderer);
  scene.environment = envTarget.texture;
  if ('environmentIntensity' in scene) scene.environmentIntensity = 0.9;
  addLights(scene);

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
  const map = new Map();

  for (const item of items) {
    let model;
    try {
      model = await item.load();
    } catch (error) {
      console.warn('Anteprima non disponibile per', item.id, error);
      continue;
    }
    model.rotation.y = -0.5;
    scene.add(model);
    frameCamera(camera, model, 1.42);
    renderer.render(scene, camera);
    map.set(item.id, renderer.domElement.toDataURL('image/png'));
    scene.remove(model);
  }

  envTarget.dispose();
  renderer.dispose();
  renderer.forceContextLoss?.();

  return map;
}

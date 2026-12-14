// The realistic 3D car for the damage picker. Loaded only in the browser, on
// demand (DamagePicker imports this file when the damage step opens).
//
// Model: "A Red Mid-sized Four-door Sedan, 1990s To Early 2000s" by TopoSphere,
// generated with Sloyd, CC BY 4.0 (credit shown under the car). Texture resized.
// File: public/models/sedan.glb.
//
// The model is a single mesh with its windows painted into the texture, so on
// load each triangle is sorted into a piece of glass by where it is, which way
// it faces and its colour (window glass is dark grey). Each piece gets a see-through
// overlay that turns red when chosen. The car has no sunroof, so "Sunroof" marks
// the middle of the roof.
//
// Car axes after loading: front is +Z, up is +Y, the driver's side (US, left) is +X.
import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Raycaster,
  Shape,
  ShapeGeometry,
  Scene,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export const MODEL_URL = '/models/sedan.glb';
export const MODEL_CREDIT = {
  title: 'A Red Mid-sized Four-door Sedan, 1990s To Early 2000s',
  author: 'TopoSphere',
  url: 'https://www.sloyd.ai/free-3d-models/model/a-red-mid-sized-four-door-sedan-1990s-to-early-2000s-04dtwkw5',
  license: 'CC BY 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
};
const LENGTH = 4.6; // the car is scaled to this length (scene units)

// Camera positions for the quick views (relative to the car's middle).
export const VIEWS = {
  angle: [3.7, 1.9, 4.2],
  front: [0, 1.3, 5.6],
  driver: [5.8, 1.0, 0],
  back: [0, 1.4, -5.6],
  passenger: [-5.8, 1.0, 0],
  top: [0.01, 8.8, 0.3],
};

/** True when this browser can draw WebGL (otherwise the flat drawing is shown). */
export function canDraw3d() {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(window.WebGLRenderingContext && (canvas.getContext('webgl2') || canvas.getContext('webgl')));
  } catch {
    return false;
  }
}

/**
 * Which piece of glass a triangle belongs to, or null. Positions are relative:
 * x and z from -1 to 1 across the width and length, y from 0 (ground) to 1 (roof).
 * The thresholds were measured on this model (side view with a grid).
 */
function partOf({ x, y, z, nx, ny, glassy }) {
  const side = x > 0 ? 'driver' : 'passenger';
  // Mirrors stick out past the body near the front of the cabin.
  if (Math.abs(x) > 0.85 && y > 0.62 && z > 0.18 && z < 0.45) return `${side}_mirror`;
  // The roof's middle stands in for a sunroof.
  if (ny > 0.8 && y > 0.93 && Math.abs(x) < 0.38 && z > -0.14 && z < 0.1) return 'sunroof';
  if (!glassy || y < 0.6) return null;
  if (Math.abs(nx) >= 0.55) {
    if (z > 0.3 || z < -0.5) return null;
    if (z > -0.12) return `${side}_front`;
    if (z > -0.37) return `${side}_rear`;
    return `${side}_quarter`;
  }
  if (z > 0.05 && z < 0.6) return 'windshield';
  if (z < -0.3 && z > -0.8) return 'back_glass';
  return null;
}

/** Reads the texture's pixels so each triangle's colour can be checked. */
function texturePixels(texture) {
  const img = texture?.image;
  if (!img) return null;
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  return { data: ctx.getImageData(0, 0, img.width, img.height).data, w: img.width, h: img.height, flipY: texture.flipY };
}

/** Splits the car's triangles into one overlay geometry per piece of glass. */
function glassOverlays(geometry, pixels) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.computeBoundingBox();
  const box = g.boundingBox;
  const half = new Vector3().subVectors(box.max, box.min).multiplyScalar(0.5);
  const mid = box.getCenter(new Vector3());
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const n = new Vector3();
  const e = new Vector3();
  const buckets = {};
  for (let t = 0; t < pos.count / 3; t += 1) {
    a.fromBufferAttribute(pos, t * 3);
    b.fromBufferAttribute(pos, t * 3 + 1);
    c.fromBufferAttribute(pos, t * 3 + 2);
    n.subVectors(c, b).cross(e.subVectors(a, b)).normalize();
    let glassy = false;
    if (pixels && uv) {
      const u = (uv.getX(t * 3) + uv.getX(t * 3 + 1) + uv.getX(t * 3 + 2)) / 3;
      const v = (uv.getY(t * 3) + uv.getY(t * 3 + 1) + uv.getY(t * 3 + 2)) / 3;
      const px = Math.min(pixels.w - 1, Math.max(0, Math.floor(u * pixels.w)));
      const py = Math.min(pixels.h - 1, Math.max(0, Math.floor((pixels.flipY ? 1 - v : v) * pixels.h)));
      const k = (py * pixels.w + px) * 4;
      const r = pixels.data[k] / 255;
      const gr = pixels.data[k + 1] / 255;
      const bl = pixels.data[k + 2] / 255;
      const max = Math.max(r, gr, bl);
      glassy = (r + gr + bl) / 3 < 0.6 && (max ? (max - Math.min(r, gr, bl)) / max : 0) < 0.35;
    }
    const part = partOf({
      x: ((a.x + b.x + c.x) / 3 - mid.x) / half.x,
      y: ((a.y + b.y + c.y) / 3 - box.min.y) / (half.y * 2),
      z: ((a.z + b.z + c.z) / 3 - mid.z) / half.z,
      nx: n.x,
      ny: n.y,
      glassy,
    });
    if (!part) continue;
    (buckets[part] ||= []).push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  }
  const parts = Object.fromEntries(
    Object.entries(buckets).map(([part, list]) => {
      const geo = new BufferGeometry();
      geo.setAttribute('position', new BufferAttribute(new Float32Array(list), 3));
      return [part, geo];
    }),
  );
  // This car has no sunroof: mark a clean rounded panel on top of the roof instead.
  if (parts.sunroof) {
    parts.sunroof.computeBoundingBox();
    const roof = parts.sunroof.boundingBox;
    const w = (roof.max.x - roof.min.x) * 0.82;
    const l = (roof.max.z - roof.min.z) * 0.85;
    const rad = Math.min(w, l) * 0.12;
    const panel = new Shape();
    panel.moveTo(-w / 2 + rad, -l / 2);
    panel.lineTo(w / 2 - rad, -l / 2);
    panel.quadraticCurveTo(w / 2, -l / 2, w / 2, -l / 2 + rad);
    panel.lineTo(w / 2, l / 2 - rad);
    panel.quadraticCurveTo(w / 2, l / 2, w / 2 - rad, l / 2);
    panel.lineTo(-w / 2 + rad, l / 2);
    panel.quadraticCurveTo(-w / 2, l / 2, -w / 2, l / 2 - rad);
    panel.lineTo(-w / 2, -l / 2 + rad);
    panel.quadraticCurveTo(-w / 2, -l / 2, -w / 2 + rad, -l / 2);
    const geo = new ShapeGeometry(panel, 6);
    geo.rotateX(-Math.PI / 2);
    geo.translate((roof.min.x + roof.max.x) / 2, roof.max.y + half.y * 0.004, (roof.min.z + roof.max.z) / 2);
    parts.sunroof.dispose();
    parts.sunroof = geo;
  }
  return parts;
}

/**
 * Draws the car into `host`. Resolves to { select(parts), view(name),
 * screenPoint(part), dispose() }. onToggle(part) runs when glass is tapped;
 * onHover(part|null) as the mouse moves over it.
 */
export async function createDamageCar(host, { onToggle, onHover, modelUrl = MODEL_URL } = {}) {
  const gltf = await new GLTFLoader().loadAsync(modelUrl);
  let body = null;
  gltf.scene.traverse((o) => {
    if (o.isMesh && !body) body = o;
  });
  if (!body) throw new Error('No car in the model file.');

  // Scale the car to a known size, standing on the ground, centred.
  gltf.scene.updateMatrixWorld(true);
  const box = new Box3().setFromObject(gltf.scene);
  const size = box.getSize(new Vector3());
  const scale = LENGTH / size.z;
  gltf.scene.scale.setScalar(scale);
  gltf.scene.position.set(-((box.min.x + box.max.x) / 2) * scale, -box.min.y * scale, -((box.min.z + box.max.z) / 2) * scale);
  gltf.scene.updateMatrixWorld(true);
  const height = size.y * scale;

  const width = host.clientWidth || 320;
  const heightPx = host.clientHeight || 280;
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, heightPx);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.domElement.setAttribute('aria-hidden', 'true');
  host.appendChild(renderer.domElement);

  const scene = new Scene();
  scene.add(gltf.scene);
  scene.add(new HemisphereLight('#ffffff', '#aab3c8', 2.3));
  const sun = new DirectionalLight('#ffffff', 1.6);
  sun.position.set(4, 8, 6);
  scene.add(sun);
  const fill = new DirectionalLight('#ffffff', 0.7);
  fill.position.set(-5, 3, -4);
  scene.add(fill);

  // Glass overlays, built in the car's own (unscaled) coordinates and placed with it.
  const glass = {};
  const overlays = glassOverlays(body.geometry, texturePixels(body.material.map));
  for (const [part, geometry] of Object.entries(overlays)) {
    const material = new MeshBasicMaterial({
      color: '#d30103',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    const mesh = new Mesh(geometry, material);
    mesh.name = part;
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(body.matrixWorld);
    mesh.matrixWorld.copy(body.matrixWorld);
    glass[part] = mesh;
    scene.add(mesh);
  }

  const camera = new PerspectiveCamera(30, width / heightPx, 0.1, 100);
  const target = new Vector3(0, height * 0.45, 0);
  // Narrow boxes (phones) need the camera further back so the whole car fits.
  let viewName = 'angle';
  const place = (name) => {
    const at = VIEWS[name];
    const fit = Math.max(1, 1.75 / camera.aspect);
    camera.position.set(at[0] * fit, target.y + (at[1] - target.y) * fit, at[2] * fit);
    viewName = name;
  };
  place('angle');
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(target);
  controls.enableZoom = false;
  controls.enablePan = false;
  controls.rotateSpeed = 0.8;
  controls.minPolarAngle = 0.05;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.update();

  let selected = new Set();
  let hover = null;
  const paint = () => {
    for (const [part, mesh] of Object.entries(glass)) {
      const on = selected.has(part);
      mesh.material.color = new Color(on ? '#d30103' : '#5aa2ff');
      mesh.material.opacity = on ? 0.72 : part === hover ? 0.38 : 0;
    }
    renderer.render(scene, camera);
  };
  controls.addEventListener('change', () => renderer.render(scene, camera));

  // A tap (not a drag) toggles the glass under the finger. The body is tested
  // too, so a tap on paint never reaches glass on the far side of the car.
  const raycaster = new Raycaster();
  const pointer = new Vector2();
  const pick = (event) => {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects([body, ...Object.values(glass)], false);
    if (!hits.length) return null;
    const near = hits[0].distance + 0.02;
    const onGlass = hits.find((h) => h.object !== body && h.distance <= near);
    return onGlass ? onGlass.object.name : null;
  };
  let down = null;
  const onDown = (e) => {
    down = { x: e.clientX, y: e.clientY };
  };
  const onUp = (e) => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    down = null;
    if (moved > 6) return;
    const part = pick(e);
    if (part) onToggle?.(part);
  };
  const onMove = (e) => {
    if (e.pointerType !== 'mouse' || down) return;
    const part = pick(e);
    if (part === hover) return;
    hover = part;
    renderer.domElement.style.cursor = part ? 'pointer' : 'grab';
    onHover?.(part);
    paint();
  };
  const onLeave = () => {
    if (!hover) return;
    hover = null;
    onHover?.(null);
    paint();
  };
  const el = renderer.domElement;
  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerleave', onLeave);
  el.style.cursor = 'grab';

  const resize = new ResizeObserver(() => {
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    place(viewName);
    controls.update();
    renderer.render(scene, camera);
  });
  resize.observe(host);
  paint();

  return {
    parts: Object.keys(glass),
    select(parts) {
      selected = new Set(parts);
      paint();
    },
    view(name) {
      if (!VIEWS[name]) return;
      place(name);
      controls.update();
      renderer.render(scene, camera);
    },
    /** Where a piece of glass appears on screen (used by the browser tests). */
    screenPoint(part) {
      const mesh = glass[part];
      if (!mesh) return null;
      mesh.geometry.computeBoundingBox();
      const point = mesh.geometry.boundingBox.getCenter(new Vector3()).applyMatrix4(mesh.matrixWorld).project(camera);
      const rect = el.getBoundingClientRect();
      return { x: rect.left + ((point.x + 1) / 2) * rect.width, y: rect.top + ((1 - point.y) / 2) * rect.height };
    },
    dispose() {
      resize.disconnect();
      controls.dispose();
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', onLeave);
      scene.traverse((obj) => {
        obj.geometry?.dispose?.();
        if (obj.material) for (const m of [].concat(obj.material)) {
          m.map?.dispose?.();
          m.dispose?.();
        }
      });
      renderer.dispose();
      el.remove();
    },
  };
}

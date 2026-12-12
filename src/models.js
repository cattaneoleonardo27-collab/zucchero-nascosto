import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const loader = new GLTFLoader();
const templates = new Map();
const BASE = `${import.meta.env.BASE_URL}models/`;

/* ------------------------------------------------------------------ */
/* modelli 3D dei prodotti (public/models/brand)                       */
/* ------------------------------------------------------------------ */

const fileUrl = (file) => (/^https?:\/\//i.test(file) ? file : `${BASE}${file}`);

function templateFor(product) {
  if (!templates.has(product.id)) {
    const promise = loader
      .loadAsync(fileUrl(product.file))
      .then((gltf) => {
        const root = gltf.scene;
        if (product.rot) root.rotation.set(...product.rot);
        normalize(root);
        return root;
      })
      .catch((error) => {
        templates.delete(product.id);
        throw error;
      });
    templates.set(product.id, promise);
  }
  return templates.get(product.id);
}

/** Centra il modello nell'origine e lo scala a un'altezza uniforme. */
function normalize(root) {
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const largest = Math.max(size.x, size.y, size.z) || 1;
  root.scale.setScalar(2 / largest);
  root.updateMatrixWorld(true);

  const scaled = new THREE.Box3().setFromObject(root);
  const center = scaled.getCenter(new THREE.Vector3());
  root.position.x -= center.x;
  root.position.y -= center.y;
  root.position.z -= center.z;
  root.updateMatrixWorld(true);
}

/* ------------------------------------------------------------------ */
/* API                                                                 */
/* ------------------------------------------------------------------ */

export async function buildModel(product) {
  const template = await templateFor(product);
  const wrapper = new THREE.Group();
  wrapper.add(template.clone(true));
  if (product.spin) wrapper.rotation.z = product.spin;
  return wrapper;
}

export function preloadModels(products) {
  return Promise.allSettled(products.map((product) => templateFor(product)));
}

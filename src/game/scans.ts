import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

/**
 * Real photo scans (CC0; list in public/assets/scans/CREDITS.md). The drawn textures show
 * first, and stay when a scan does not load.
 */
const BASE = `${import.meta.env.BASE_URL}assets/scans/`;
const images = new Map<string, Promise<HTMLImageElement>>();

function load(name: string): Promise<HTMLImageElement> {
  let p = images.get(name);
  if (!p) {
    p = (async () => {
      const img = new Image();
      img.src = `${BASE}${name}.webp`;
      await img.decode();
      return img;
    })();
    images.set(name, p);
    p.catch(() => images.delete(name));
  }
  return p;
}

/** Lays real wear over a drawn texture. The scan is grey, so the drawn colors and lines stay. */
export function weather<T extends THREE.Texture>(tex: T, scan: 'steel' | 'concrete', strength = 0.8, tiles = 1): T {
  load(scan)
    .then((img) => {
      const canvas = tex.image as HTMLCanvasElement;
      const g = canvas.getContext('2d')!;
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalCompositeOperation = 'overlay';
      g.globalAlpha = strength;
      const w = canvas.width / tiles;
      const h = canvas.height / tiles;
      for (let x = 0; x < tiles; x++) for (let y = 0; y < tiles; y++) g.drawImage(img, x * w, y * h, w, h);
      g.restore();
      tex.needsUpdate = true;
    })
    .catch(() => undefined);
  return tex;
}

/** Reflections from a real workshop. Calls back only when it is ready. */
export function loadWorkshopEnv(renderer: THREE.WebGLRenderer, done: (env: THREE.Texture) => void): void {
  new HDRLoader().load(
    `${BASE}workshop.hdr`,
    (hdr) => {
      try {
        hdr.mapping = THREE.EquirectangularReflectionMapping;
        const pmrem = new THREE.PMREMGenerator(renderer);
        done(pmrem.fromEquirectangular(hdr).texture);
        pmrem.dispose();
      } catch {
        // The view closed first: keep the studio light
      }
      hdr.dispose();
    },
    undefined,
    () => undefined,
  );
}

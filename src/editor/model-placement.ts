// Where a model goes when it is given to a stage: the [Model] offset and scale
// worked out from the model's own size, so that it is seen at once.
//
// Ikemen GO draws the model with a camera at the origin looking down -z. The
// fighters walk in the plane z = offset.z; the model's own origin, scaled and
// moved by offset, is where their feet stand: the ground line on the screen is
//   localHeight / 2 - offset.y / posMul        (src/stage.go:1523-1525 @ 54d4148a)
// with posMul = tan(fov / 2) * -offset.z / (localHeight / 2), the world units
// that a pixel of the stage covers at the fighters' plane.

/** The largest flat area of a model: the floor the fighters stand on, and how far it reaches. */
export interface FloorPatch {
  y: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface ModelBounds {
  min: [number, number, number];
  max: [number, number, number];
  /** Where the floor is, when the model has a flat area. */
  floor?: FloorPatch;
}

export interface PlacementView {
  localWidth: number;
  localHeight: number;
  /** The camera's field of view in degrees (Ikemen GO's default is 40). */
  fov: number;
  /** How far the camera travels, in stage pixels: `cameraBounds.right - cameraBounds.left`. */
  cameraTravel: number;
}

export interface ModelPlacement {
  offset: [number, number, number];
  scale: [number, number, number];
}

/**
 * What the authors of the 30 stages with a model of the collection chose
 * (~/workspace/ikemen-quick-versus/stages, each model measured, its scale, offset
 * and fov read): a fighter, about 100 of 240 of the view tall, stands this share
 * of the width of the model's largest flat area, in the model's units. The median
 * over the thirty; the scale it gives is within a factor 2 of the author's for 16
 * of them, within 3 for 21, and 0.0157 for London where the author chose 0.0141.
 */
export const FIGHTER_OF_FLOOR_WIDTH = 0.022;
/** A fighter's height as a share of the view's height. */
export const FIGHTER_SHARE = 100 / 240;

/** The fighters stand this far down the picture, as a share of its height. */
export const FEET_AT = 0.9;
/** The distance of the fighters' plane from the camera, in the model's world units. */
const DISTANCE = 1;

/**
 * The scale that makes a fighter the size the collection's authors gave it
 * beside the model's floor (see FIGHTER_OF_FLOOR_WIDTH), or, for a model with no
 * flat area, as wide as the camera sees with its whole travel; the floor centred
 * across when it does not hold the origin; the model's origin plane (where the
 * floor is, in 25 of the 30) at the fighters' feet.
 */
export function placementFromBounds(
  bounds: ModelBounds,
  view: PlacementView,
): ModelPlacement {
  const width = bounds.max[0] - bounds.min[0];
  if (!(width > 0)) return { offset: [0, 0, -DISTANCE], scale: [1, 1, 1] };
  const halfHeight = view.localHeight / 2;
  const tanHalf = Math.tan((view.fov * Math.PI) / 360);
  const posMul = (tanHalf * DISTANCE) / halfHeight;
  const floorWidth = bounds.floor ? bounds.floor.maxX - bounds.floor.minX : 0;
  let scale: number;
  let centreX: number;
  if (floorWidth > 0 && bounds.floor) {
    const fighter = FIGHTER_SHARE * 2 * tanHalf * DISTANCE;
    scale = fighter / (FIGHTER_OF_FLOOR_WIDTH * floorWidth);
    const holdsOrigin = bounds.floor.minX <= 0 && bounds.floor.maxX >= 0;
    centreX = holdsOrigin ? 0 : (bounds.floor.minX + bounds.floor.maxX) / 2;
  } else {
    // No flat area: as wide as the camera sees with its whole travel.
    const seen = (view.localWidth + Math.max(0, view.cameraTravel)) * posMul;
    scale = seen / width;
    centreX = (bounds.min[0] + bounds.max[0]) / 2;
  }
  const feetY = view.localHeight * FEET_AT;
  return {
    offset: [
      round(-centreX * scale),
      round((halfHeight - feetY) * posMul),
      -DISTANCE,
    ],
    scale: [round(scale), round(scale), round(scale)],
  };
}

function round(value: number): number {
  return Math.round(value * 1e6) / 1e6 + 0;
}

/**
 * The level with the most flat area in a list of triangles (9 numbers each, in
 * world space), with the extent of that area. A triangle is flat when its normal
 * is within about 14 degrees of vertical; levels are 1% of the model's height.
 */
export function findFloor(triangles: Float32Array): FloorPatch | null {
  const count = Math.floor(triangles.length / 9);
  if (count === 0) return null;
  let low = Number.POSITIVE_INFINITY;
  let high = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < count; i++) {
    for (let v = 0; v < 3; v++) {
      const y = triangles[i * 9 + v * 3 + 1] ?? 0;
      low = Math.min(low, y);
      high = Math.max(high, y);
    }
  }
  const step = Math.max((high - low) * 0.01, 1e-9);
  const areaAt = new Map<number, number>();
  const flat: { bin: number; i: number }[] = [];
  for (let i = 0; i < count; i++) {
    const t = (n: number): number => triangles[i * 9 + n] ?? 0;
    const e1 = [t(3) - t(0), t(4) - t(1), t(5) - t(2)] as const;
    const e2 = [t(6) - t(0), t(7) - t(1), t(8) - t(2)] as const;
    const nx = e1[1] * e2[2] - e1[2] * e2[1];
    const ny = e1[2] * e2[0] - e1[0] * e2[2];
    const nz = e1[0] * e2[1] - e1[1] * e2[0];
    const length = Math.hypot(nx, ny, nz);
    if (length === 0 || Math.abs(ny) / length < 0.97) continue;
    const bin = Math.floor(((t(1) + t(4) + t(7)) / 3 - low) / step);
    areaAt.set(bin, (areaAt.get(bin) ?? 0) + length / 2);
    flat.push({ bin, i });
  }
  let best = -1;
  let bestArea = 0;
  for (const [bin, area] of areaAt) {
    if (area > bestArea) {
      best = bin;
      bestArea = area;
    }
  }
  if (best < 0) return null;
  const patch: FloorPatch = {
    y: low + (best + 0.5) * step,
    minX: Number.POSITIVE_INFINITY,
    maxX: Number.NEGATIVE_INFINITY,
    minZ: Number.POSITIVE_INFINITY,
    maxZ: Number.NEGATIVE_INFINITY,
  };
  for (const { bin, i } of flat) {
    if (bin !== best) continue;
    for (let v = 0; v < 3; v++) {
      const x = triangles[i * 9 + v * 3] ?? 0;
      const z = triangles[i * 9 + v * 3 + 2] ?? 0;
      patch.minX = Math.min(patch.minX, x);
      patch.maxX = Math.max(patch.maxX, x);
      patch.minZ = Math.min(patch.minZ, z);
      patch.maxZ = Math.max(patch.maxZ, z);
    }
  }
  return patch;
}

/** The bounds of a loaded model's scene, in the model's own units. */
export function boundsOfScene(box: {
  min: { x: number; y: number; z: number };
  max: { x: number; y: number; z: number };
}): ModelBounds {
  return {
    min: [box.min.x, box.min.y, box.min.z],
    max: [box.max.x, box.max.y, box.max.z],
  };
}

/**
 * Reads the model with three.js and measures its scene; `null` for a file that
 * does not decode (the stage then takes Ikemen GO's own numbers).
 */
export async function defaultMeasureModel(
  bytes: Uint8Array,
): Promise<ModelBounds | null> {
  try {
    const THREE = await import("three");
    const { GLTFLoader } = await import(
      "three/examples/jsm/loaders/GLTFLoader.js"
    );
    const copy = new Uint8Array(bytes);
    const gltf = await new GLTFLoader().parseAsync(copy.buffer, "");
    const box = new THREE.Box3().setFromObject(gltf.scene);
    if (box.isEmpty()) return null;
    const bounds = boundsOfScene(box);
    const floor = findFloor(worldTriangles(THREE, gltf.scene));
    return floor === null ? bounds : { ...bounds, floor };
  } catch {
    return null;
  }
}

/** Every triangle of the scene's meshes in world space, 9 numbers each. */
function worldTriangles(
  THREE: typeof import("three"),
  scene: import("three").Object3D,
): Float32Array {
  scene.updateMatrixWorld(true);
  const chunks: Float32Array[] = [];
  const corner = new THREE.Vector3();
  scene.traverse((object) => {
    const mesh = object as import("three").Mesh;
    if (!mesh.isMesh) return;
    const position = mesh.geometry.getAttribute("position");
    if (!position) return;
    const index = mesh.geometry.getIndex();
    const count = index ? index.count : position.count;
    const out = new Float32Array(count * 3);
    for (let n = 0; n < count; n++) {
      corner.fromBufferAttribute(position, index ? index.getX(n) : n);
      corner.applyMatrix4(mesh.matrixWorld);
      out.set([corner.x, corner.y, corner.z], n * 3);
    }
    chunks.push(out);
  });
  const all = new Float32Array(chunks.reduce((sum, c) => sum + c.length, 0));
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.length;
  }
  return all;
}

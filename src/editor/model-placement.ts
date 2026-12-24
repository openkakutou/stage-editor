// Where a model goes when it is given to a stage: the [Model] offset and scale
// worked out from the model's own size, so that it is seen at once.
//
// Ikemen GO draws the model with a camera at the origin looking down -z. The
// fighters walk in the plane z = offset.z; the model's own origin, scaled and
// moved by offset, is where their feet stand: the ground line on the screen is
//   localHeight / 2 - offset.y / posMul        (src/stage.go:1523-1525 @ 54d4148a)
// with posMul = tan(fov / 2) * -offset.z / (localHeight / 2), the world units
// that a pixel of the stage covers at the fighters' plane.

export interface ModelBounds {
  min: [number, number, number];
  max: [number, number, number];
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

/** The fighters stand this far down the picture, as a share of its height. */
export const FEET_AT = 0.9;
/** The distance of the fighters' plane from the camera, in the model's world units. */
const DISTANCE = 1;

/**
 * The scale that makes the model as wide as the camera can see at the
 * fighters' plane, with its whole travel; the model centred across; the
 * model's origin plane (where its floor is, for a model built on it) at the
 * fighters' feet.
 */
export function placementFromBounds(
  bounds: ModelBounds,
  view: PlacementView,
): ModelPlacement {
  const width = bounds.max[0] - bounds.min[0];
  if (!(width > 0)) return { offset: [0, 0, -DISTANCE], scale: [1, 1, 1] };
  const halfHeight = view.localHeight / 2;
  const posMul = (Math.tan((view.fov * Math.PI) / 360) * DISTANCE) / halfHeight;
  const seen = (view.localWidth + Math.max(0, view.cameraTravel)) * posMul;
  const scale = seen / width;
  const centreX = (bounds.min[0] + bounds.max[0]) / 2;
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
  return Math.round(value * 1e6) / 1e6;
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
    return boundsOfScene(box);
  } catch {
    return null;
  }
}

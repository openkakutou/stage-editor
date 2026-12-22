// Typed mirror of the JSON contract published by the `stage` WASM module
// (`OpenKakutouStage.load`/`OpenKakutouStage.save` — this app is write mode,
// unlike `stage-viewer-web`'s read-only bridge). Field names and shapes
// match the Go-side `json:"..."` tags exactly — see `stage`'s
// docs/data-model.md and docs/wasm.md. These are pure data types: no
// parsing/decoding logic lives here, mirroring `stage-viewer-web`'s own
// `src/wasm/types.ts` shape (itself mirroring `character-viewer-web`'s).

/** A BG element's rendering behavior (`.def` BG element `type` key). */
export type BGElementType = "normal" | "parallax" | "anim";

/** A sprite reference within the stage's sprite sheet (`.def` `spriteno`). */
export interface SpriteRef {
  group: number;
  image: number;
}

/** Stage-level settings (`[BGDef]`, `[StageInfo]`, `[Camera]` sections). */
export interface BGdef {
  spriteFile: string;
  localCoordWidth: number;
  localCoordHeight: number;
  zOffset: number;
  zoomOut: number;
  zoomIn: number;
  /** Path to a 3D model file — Ikemen GO extension, empty for a 2D stage. */
  modelFile: string;
  near: number;
  far: number;
  fov: number;
  yShift: number;
  /** `[Camera]` `tension`: Ikemen GO's default is 50, which the library reads when the key is absent. */
  tension: number;
}

/** A single `[BG element_name]` section — one layer of the stage's background. */
export interface BGElement {
  name: string;
  type: BGElementType;
  /** Static sprite reference, used by "normal"/"parallax", zero-value for "anim". */
  sprite: SpriteRef;
  /**
   * True when the element was read without `spriteno`: the library then saves
   * none for sprite 0,0. Absent on an element built in the editor. Choosing a
   * sprite clears it.
   */
  noSprite?: boolean;
  /** `.air` action number this element plays, used only by "anim". */
  actionNumber: number;
  /** Draw order relative to characters: 0 behind, 1 in front. */
  layerNo: number;
  startX: number;
  startY: number;
  deltaX: number;
  deltaY: number;
  tileX: number;
  tileY: number;
  tileSpacingX: number;
  tileSpacingY: number;
  /** `scalestart`: 1,1 when the key is absent, never 0 (a layer of no size). */
  scaleStartX: number;
  scaleStartY: number;
  /** `xscale`, the parallax top and bottom scale: 1,1 when absent. */
  xScaleTop: number;
  xScaleBottom: number;
}

/** The box the camera's own position is clamped to (`[Camera]` bounds). */
export interface CameraBounds {
  left: number;
  right: number;
  high: number;
  low: number;
}

/**
 * Where characters may move (`[PlayerInfo]` bounds): x-axis always, plus a
 * z-axis (depth) extension for a model-based stage.
 */
export interface StageBoundaries {
  left: number;
  right: number;
  topBound: number;
  bottomBound: number;
}

/** 3D model placement and lighting (`[Model]` section, Ikemen GO extension). */
export interface Model {
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  environment: string;
  environmentIntensity: number;
}

/**
 * 3D perspective scaling (`[Scaling]` section, Ikemen GO extension): how a
 * character's on-screen size/vertical offset changes with depth (Z).
 */
export interface Scaling {
  depthToScreen: number;
  topZ: number;
  bottomZ: number;
  topScale: number;
  bottomScale: number;
}

/** Each player's starting depth (Z) position (Ikemen GO extension). */
export interface PlayerStartZ {
  p1: number;
  p2: number;
  p3: number;
  p4: number;
  p5: number;
  p6: number;
  p7: number;
  p8: number;
}

/** A colour, each channel 0 to 255. */
export interface RGB {
  r: number;
  g: number;
  b: number;
}

/** A texture a shader reads: an animation, a sprite, or both -1 when absent. */
export interface ShaderTexture {
  anim: number;
  sprite: SpriteRef;
}

/** The custom shader a stage applies to its shadows or reflections. */
export interface StageShader {
  name: string;
  params: number[];
  textures: ShaderTexture[];
}

/**
 * What `[Shadow]` or `[Reflection]` says of the image drawn for each fighter,
 * with Ikemen GO's default for every key the file leaves out. Lengths are in
 * the stage's localcoord units, angles in degrees. The editor changes
 * `intensity`, `color`, `yScale`, `fadeEnd` and `fadeBegin`; the others are
 * kept as read.
 */
export interface FighterImage {
  /** 0 to 255: the shadow's opacity, the reflection's brightness. Default 128 / 0 (0 turns a reflection off). */
  intensity: number;
  /** Default black for a shadow, white for a reflection. */
  color: RGB;
  xScale: number;
  /** Default 0.4 for a shadow, 1 for a reflection. Negative flips the image. */
  yScale: number;
  /** `fade.range`, first value: height at which the image is no longer drawn (fighter's y, negative above the ground). */
  fadeEnd: number;
  /** `fade.range`, second value: height up to which the image is at full strength. No fade unless greater than `fadeEnd`. */
  fadeBegin: number;
  xShear: number;
  angle: number;
  xAngle: number;
  yAngle: number;
  focalLength: number;
  projection: "orthographic" | "perspective" | "perspective2";
  offsetX: number;
  offsetY: number;
  window: number[];
  yDelta: number;
  shader: StageShader;
}

/** `[Reflection]`: a fighter image and the layer it is drawn in. */
export interface Reflection extends FighterImage {
  /** -1 draws before the fighters, 0 with the shadows. */
  layerNo: number;
}

/** The full stage graph returned by `OpenKakutouStage.load`. */
export interface StageData {
  /** `[Info]` `name` — empty string when the stage's `.def` doesn't set it. */
  name: string;
  /** `[Info]` `author` — empty string when the stage's `.def` doesn't set it. */
  author: string;
  bgDef: BGdef;
  /**
   * `null` (not `[]`) when the stage has no BG elements — mirrors `stage`'s
   * own zero-value `Elements` being a nil slice, which Go's `encoding/json`
   * marshals as `null` rather than an empty array (see `stage`'s
   * `docs/data-model.md`, "A zero-value `Stage` is valid").
   */
  elements: BGElement[] | null;
  cameraBounds: CameraBounds;
  stageBoundaries: StageBoundaries;
  model: Model;
  scaling: Scaling;
  playerStartZ: PlayerStartZ;
  shadow: FighterImage;
  reflection: Reflection;
}

/**
 * Result of the typed bridge wrapper: exactly one of `stage`/`error` is
 * ever meaningful, mirroring the WASM module's own `{stage, error}`
 * contract one level up in TypeScript, as a discriminated union instead of
 * a thrown exception.
 */
export type StageResult =
  | { ok: true; stage: StageData }
  | { ok: false; error: string };

/**
 * Result of the typed bridge wrapper around `OpenKakutouStage.save`: exactly
 * one of `bytes`/`error` is ever meaningful. `bytes` is the serialized
 * `.def` file — byte-exact to the original when the edited stage describes
 * no real change, freshly generated text otherwise.
 */
export type SaveResult =
  | { ok: true; bytes: Uint8Array }
  | { ok: false; error: string };

/** One sprite's metadata within a sprite sheet — position, size, palette reference. */
export interface Sprite {
  group: number;
  image: number;
  width: number;
  height: number;
  axisX: number;
  axisY: number;
  palette: number;
}

/** All sprites sharing the same group index, as `sff` groups them. */
export interface SpriteGroup {
  index: number;
  sprites: Sprite[];
}

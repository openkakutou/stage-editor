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
/** The camera `drawStage` places the layers for (stage's `BGCamera`): Ikemen GO's `Pos[0]`, `Pos[1]` (height times the zoom, down positive) and zoom, in view pixels. */
export interface BGCamera {
  x: number;
  y: number;
  zoom: number;
}

/** The view the layers are placed on (stage's `BGView`): the game's width and height, 320 by 240. */
export interface BGView {
  width: number;
  height: number;
}

/**
 * Where and how one element's sprite is drawn, in view pixels (stage's
 * `BGPlacement`, see stage's `docs/api.md`): the quad of one copy, its tiles
 * and its clip rectangle.
 */
export interface BGPlacement {
  drawn: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  bottomX: number;
  bottomWidth: number;
  firstX: number;
  countX: number;
  stepX: number;
  bottomStepX: number;
  firstY: number;
  countY: number;
  stepY: number;
  clipX: number;
  clipY: number;
  clipW: number;
  clipH: number;
}

/**
 * One layer `drawStage` says to draw (stage v0.30+), back to front: `index` is
 * the element's index in the stage; `group` and `image` name the sprite to take
 * from the sheet (its frame, offset and flips already chosen by the module);
 * `placeholder` is true when the sheet's table lacks the sprite (draw a 32 by 32
 * box at `placement`); `blend` is how it is combined with what is behind it.
 */
export interface DrawnLayer {
  index: number;
  group: number;
  image: number;
  placeholder: boolean;
  placement: BGPlacement;
  blend: BGBlend;
}

/** A sine movement: `radius` times the sine of an angle that goes round every `loopTime` ticks, from `phase` degrees. */
export interface BGSine {
  radius: number;
  loopTime: number;
  phase: number;
}

/** One displayed frame within a `BGAnimation`: which sprite to show and how long (in ticks) to hold it. */
export interface BGAnimFrame {
  sprite: SpriteRef;
  time: number;
  /** The frame's transparency field as written (`A`, `AS128D64`, `SS`...); empty when absent (stage v0.26+). */
  blend?: string;
  /** The frame's `x` and `y` and its `H`/`V` flips (stage v0.28+). */
  offsetX?: number;
  offsetY?: number;
  flipH?: boolean;
  flipV?: boolean;
}

/**
 * One `[Begin Action N]` block: an animated BG element's ordered frame
 * sequence plus its loop point. Keyed by action number in `StageData.animations`.
 */
export interface BGAnimation {
  frames: BGAnimFrame[];
  loopStart: number;
}

/**
 * The transparency a layer is drawn with, as `OpenKakutouStage.resolveBGBlends`
 * returns it (stage's `ResolveBGBlend`): `src` weighs the sprite and `dst` what
 * is behind it, both 0 to 255; `masked` is whether palette index 0 is transparent.
 */
export interface BGBlend {
  mode: "none" | "add" | "sub" | "subadd";
  src: number;
  dst: number;
  masked: boolean;
}

/** One `[BGCtrl <n>]` block: a timed effect on the BG elements its `ctrlIds` name. */
export interface BGCtrl {
  /** Lowercased controller type (`visible`, `posset`, `anim`, ...). */
  type: string;
  /** `ctrlID` list; `null` when absent or empty (the group's own list then applies). */
  ctrlIds: number[] | null;
  /** `time` when it is one whole number; `0` when absent or written as a list (`start, end, loop`, kept raw in `params` under `time`). */
  time: number;
  /** Every other key of the block, in file order, as the file wrote it (lowercased key, raw value). `null` when none. */
  params?: BGCtrlParam[] | null;
}

/** One raw `key = value` pair of a `[BGCtrl]` block other than `type`, `time` and `ctrlID`. */
export interface BGCtrlParam {
  key: string;
  value: string;
}

/** One `[BGCtrlDef <name>]` group and the `[BGCtrl <n>]` blocks following it. */
export interface BGCtrlDef {
  name: string;
  ctrlIds: number[] | null;
  /** Ticks after which the group's own tick wraps; `0` for no loop. */
  loopTime: number;
  /** `looptime = 0` written explicitly: in Ikemen GO the group's controllers then never fire, where an absent `looptime` means no loop. Only meaningful while `loopTime` is 0. */
  zeroLoopTime?: boolean;
  controllers: BGCtrl[] | null;
}

export interface BGdef {
  spriteFile: string;
  /** `bgclearcolor`: the colour the game fills the view with before it draws the layers; black when absent (stage v0.41+). */
  clearColor?: RGB;
  /** `debugbg`: the game then fills the view with magenta, whatever `clearColor` says (stage v0.41+). */
  debugBG?: boolean;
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
  /**
   * Horizontal/vertical factor applied when drawing this stage's 2D BG
   * element sprites (`.def` `[StageInfo]` `xscale`/`yscale`, backlog item
   * 009) — lets a stage author sprite art at a resolution other than
   * `localCoordWidth`/`localCoordHeight` and scale it down (or up) at draw
   * time. `stage` defaults both to `1` (no scaling) when `[StageInfo]` is
   * present but omits them; a `.def` with no `[StageInfo]` section at all
   * leaves both at the Go zero value `0` instead (see `stage`'s
   * `.vibe/decisions/009`) — consumers apply `resolveBgScale` (see
   * `background-composition.ts`) rather than this raw value directly.
   */
  xScale?: number;
  yScale?: number;
  /** Camera start and zoom range (`[Camera]`), as the module gives them; read by `viewer/background-camera.ts`. */
  cameraStartX?: number;
  cameraStartY?: number;
  startZoom?: number | null;
  zoomInDelay?: number | null;
  /** What the module resolved for the ground (`zoffsetlink` applied), in stage units; read by `viewer/background-camera.ts`. */
  resolvedZOffset?: number;
  hires?: boolean;
  /** Whether the layers floor the camera position, as Ikemen GO does for a stage with no version (`mugenversion` 1.0/1.1 or `ikemenversion` turn it off). */
  roundPos?: boolean;
  /** Whether `xscale` and `yscale` were written: Ikemen GO doubles a written scale of a hires stage. */
  xScaleWritten?: boolean;
  yScaleWritten?: boolean;
  autoZoom?: boolean;
  zoomAnchorBottom?: boolean | null;
  overdrawLow?: number;
  cutHigh?: number;
  cutLow?: number | null;
  /** `[Camera]` keys the module gives with Ikemen GO's defaults applied (stage v0.34.0): `verticalFollow` and `boundHighZoomDelta` are `null` when absent (Ikemen GO's 0.2, and 0 or, with autozoom, 1). */
  verticalFollow?: number | null;
  boundHighZoomDelta?: number | null;
}

/** A single `[BG element_name]` section — one layer of the stage's background. */
export interface BGElement {
  name: string;
  type: BGElementType;
  /** Whether this layer floors the camera position (its `roundpos` key, else the stage's). */
  roundPos?: boolean;
  /** `positionlink`: the layer follows the nearest one before it that does not (stage v0.41+); the module applies it when it places the layers. */
  positionLink?: boolean;
  /** `maskwindow`: x1, y1, x2, y2 of the rectangle the layer is cut to, x counted from the middle of the view and the far corner left out; `null` when absent (stage v0.41+). */
  maskWindow?: [number, number, number, number] | null;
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
  /** `id` key: the identifier BG controllers target; 0 when absent. */
  id?: number;
  /** True when the `.def` gave no `actionno` this element's type reads (stage v0.21+). */
  noAction?: boolean;
  /** `trans` as written; `null` when absent (stage v0.26+). Use `resolveBGBlends` for the factors in effect. */
  trans?: string | null;
  /** `alpha` as written; `null` when absent (stage v0.26+). */
  alpha?: [number, number] | null;
  /** `mask` as written; `null` when absent (stage v0.26+). */
  mask?: number | null;
  /** `zoomdelta`: how much of the camera's zoom the layer follows, per axis; `null` when the file has none (1, 1). */
  zoomDelta?: [number, number] | null;
  /** The element's own movement: a start velocity per tick and a sine on each axis (`velocity`, `sin.x`, `sin.y`). */
  velocityX?: number;
  velocityY?: number;
  sinX?: BGSine | null;
  sinY?: BGSine | null;
  /** The keys of a video element (`type = video`), as written: none of them absent is a `null` (stage v0.36). */
  video?: {
    path: string;
    volume: number | null;
    scaleMode: string | null;
    scaleFilter: string | null;
    loop: boolean | null;
  } | null;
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

/**
 * Which 3D keys and sections the `.def` wrote (stage library v0.34+). `near`,
 * `far`, `fov`, `yShift` and the model's offset and scale hold the value in
 * effect, Ikemen GO's default when the key is absent, so a written key cannot
 * be told from an absent one by its value: an editor that sets one of them sets
 * its flag with it, or `saveStage` refuses ("Written3D.Near = true, not false").
 */
export interface Written3DKeys {
  /** The `.def` has a `[Model]` section. */
  modelSection: boolean;
  /** `[Model]` has `offset` and `scale`. */
  modelOffset: boolean;
  modelScale: boolean;
  /** `[Camera]` has `near`, `far`, `fov` and `yshift`. */
  near: boolean;
  far: boolean;
  fov: boolean;
  yShift: boolean;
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

/** Where one fighter starts a round and which way it faces (`[PlayerInfo]` `pNstartx`, `pNstarty`, `pNfacing`). */
export interface PlayerStart {
  x: number;
  y: number;
  /** 1 faces right, -1 faces left; 0, which Ikemen GO gives players 1 and 2 when the key is absent, draws no fighter. */
  facing: number;
}

/** The fighters' starts, with Ikemen GO's defaults applied: players 1 to 8, then the spacing of a partner from its leader. */
export interface PlayerStarts {
  partnerSpacing: number;
  players: PlayerStart[];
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
  /** The background music file the stage names (`[Music] bgmusic`), "" for none. */
  musicFile?: string;
  /** `[Info]` `name` — empty string when the stage's `.def` doesn't set it. */
  name: string;
  /** `[Info]` `author` — empty string when the stage's `.def` doesn't set it. */
  author: string;
  /** `[Info]` `displayname`, the name the stage select shows in the place of `name`; empty when absent (stage v0.41+). */
  displayName?: string;
  /** `[Info]` `mugenversion` and `ikemenversion` as written; empty when absent (stage v0.41+). */
  mugenVersion?: string;
  ikemenVersion?: string;
  bgDef: BGdef;
  /**
   * `null` (not `[]`) when the stage has no BG elements — mirrors `stage`'s
   * own zero-value `Elements` being a nil slice, which Go's `encoding/json`
   * marshals as `null` rather than an empty array (see `stage`'s
   * `docs/data-model.md`, "A zero-value `Stage` is valid").
   */
  elements: BGElement[] | null;
  /** `[Begin Action N]` blocks by action number; absent on a stage built by the new-stage wizard. */
  animations?: Record<string, BGAnimation> | null;
  bgCtrlDefs?: BGCtrlDef[] | null;
  cameraBounds: CameraBounds;
  stageBoundaries: StageBoundaries;
  model: Model;
  /** Which of the 3D keys the source wrote; see `Written3DKeys`. */
  written3D: Written3DKeys;
  scaling: Scaling;
  playerStartZ: PlayerStartZ;
  /** Where the fighters start and which way they face; the library gives every file the defaults. */
  playerStarts?: PlayerStarts;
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

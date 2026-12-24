// Pure data builders for the New Stage Wizard (backlog item 005) — no DOM,
// no WASM, no document-store dependency, so every default/template is
// independently unit-testable. See
// .vibe/decisions/003-new-stage-defaults-and-unsaved-changes-guard.md for
// the reasoning behind the specific default values and the "unset sprite
// reference" choice for template elements.
import { blankElement } from "../editor/elements-editor.ts";
import type {
  BGElement,
  FighterImage,
  Reflection,
  StageData,
} from "../wasm/types.ts";

/** Standard MUGEN/Ikemen GO local coordinate space (width × height), used by the large majority of real stages. */
const LOCAL_COORD_WIDTH = 320;
const LOCAL_COORD_HEIGHT = 240;

/** Ikemen GO's shadow, which the library reads when `[Shadow]` is absent. */
export function defaultShadow(): FighterImage {
  return {
    intensity: 128,
    color: { r: 0, g: 0, b: 0 },
    xScale: 1,
    yScale: 0.4,
    fadeEnd: 0,
    fadeBegin: 0,
    xShear: 0,
    angle: 0,
    xAngle: 0,
    yAngle: 0,
    focalLength: 0,
    projection: "orthographic",
    offsetX: 0,
    offsetY: 0,
    window: [0, 0, 0, 0],
    yDelta: 1,
    shader: absentShader(),
  };
}

/** Ikemen GO's reflection: intensity 0, so none is drawn until the author sets one. */
export function defaultReflection(): Reflection {
  return {
    ...defaultShadow(),
    intensity: 0,
    color: { r: 255, g: 255, b: 255 },
    yScale: 1,
    layerNo: 0,
  };
}

function absentShader(): FighterImage["shader"] {
  const absent = { anim: -1, sprite: { group: -1, image: -1 } };
  return {
    name: "",
    params: new Array(16).fill(0),
    textures: [
      { anim: absent.anim, sprite: { ...absent.sprite } },
      { anim: absent.anim, sprite: { ...absent.sprite } },
    ],
  };
}

function baseStage(name: string): StageData {
  return {
    name,
    author: "",
    bgDef: {
      spriteFile: "",
      localCoordWidth: LOCAL_COORD_WIDTH,
      localCoordHeight: LOCAL_COORD_HEIGHT,
      // Ground level at the bottom of the local coordinate space — the
      // common convention for a stage with no special vertical offset.
      zOffset: LOCAL_COORD_HEIGHT,
      // 1 on both ends: no camera zoom range configured yet, rather than an
      // arbitrary in/out pair that would imply an intentional zoom effect.
      zoomOut: 1,
      zoomIn: 1,
      modelFile: "",
      near: 0,
      far: 0,
      fov: 0,
      yShift: 0,
      // Ikemen GO's default camera tension, which the library reads when
      // the key is absent and writes as given.
      tension: 50,
    },
    elements: [],
    // A generous, symmetric default range — wide enough that a first-time
    // user placing elements/characters won't immediately hit the edge,
    // narrow enough to still be a meaningful clamp rather than "no bounds
    // at all". Mirrors the range real-world stage fixtures commonly use
    // for stageBoundaries (see stage-viewer-web's own test corpus).
    cameraBounds: { left: -160, right: 160, high: -100, low: 0 },
    stageBoundaries: { left: -1000, right: 1000, topBound: 0, bottomBound: 0 },
    model: {
      offsetX: 0,
      offsetY: 0,
      offsetZ: 0,
      scaleX: 0,
      scaleY: 0,
      scaleZ: 0,
      environment: "",
      environmentIntensity: 0,
    },
    written3D: {
      modelSection: false,
      modelOffset: false,
      modelScale: false,
      near: false,
      far: false,
      fov: false,
      yShift: false,
    },
    scaling: {
      depthToScreen: 0,
      topZ: 0,
      bottomZ: 0,
      topScale: 0,
      bottomScale: 0,
    },
    playerStartZ: { p1: 0, p2: 0, p3: 0, p4: 0, p5: 0, p6: 0, p7: 0, p8: 0 },
    shadow: defaultShadow(),
    reflection: defaultReflection(),
  };
}

/**
 * A brand-new stage from scratch: a minimal valid `BGdef` plus sensible
 * default camera bounds and boundaries, and zero BG elements — the user
 * adds their own from the BG element editor.
 */
export function createBlankStage(): StageData {
  return baseStage("New Stage");
}

function unassignedElement(overrides: Partial<BGElement>): BGElement {
  // `blankElement` carries the library's defaults and the established "not
  // yet assigned" sprite sentinel (see elements-editor.ts's own
  // `resolveSpriteRefStatus`) — never a fabricated reference like {0, 0},
  // which would incorrectly render as an "invalid reference" error the moment
  // the editor shows it, since a from-scratch stage has no real sprite sheet
  // attached yet.
  return { ...blankElement(), ...overrides };
}

export interface StageTemplate {
  id: string;
  label: string;
  /** Builds a fresh, independently-mutable stage every call. */
  build: () => StageData;
}

export const STAGE_TEMPLATES: readonly StageTemplate[] = [
  {
    id: "simple-room",
    label: "Simple Room",
    build: () => {
      const stage = baseStage("Simple Room");
      stage.elements = [
        unassignedElement({
          name: "background",
          type: "normal",
          layerNo: 0,
          startX: 0,
          startY: 0,
        }),
        unassignedElement({
          name: "foreground",
          type: "parallax",
          layerNo: 1,
          startX: 0,
          startY: 0,
          deltaX: 1.2,
          deltaY: 1,
        }),
      ];
      return stage;
    },
  },
];

// Where each piece of the floating workspace may go. The pieces come apart into
// an even grid held between two long bars, and each one drifts only inside its
// own gap, so the window keeps its shape however it moves.

type Box = { left: number; top: number; width: number; height: number };
export type Flight = {
  /** Offset from the piece's place in the closed window. */
  x: number;
  y: number;
  z: number;
  /** The furthest it may drift from there, in pixels. It is never passed. */
  roamX: number;
  roamY: number;
  /** How far it leans while drifting, in degrees. */
  turn: number;
  /** How far it comes forward when held. */
  lift: number;
  /** Heavier pieces answer a ripple less. */
  weight: number;
  /** Sets where in its drift a piece starts, so no two move alike. */
  order: number;
  /** When it leaves: the bars make room, the outer panels follow, the statement goes last. It comes back in reverse. */
  leave: number;
};
export type Motion = { time: number; air: number; held: number; kick: number; px: number; py: number };

/** The closed window, in the same numbers as LiveWorkspace.module.css. */
export const BOXES = {
  bar: { left: 0, top: 0, width: 1160, height: 53 },
  rail: { left: 0, top: 52, width: 178, height: 511 },
  camera: { left: 0, top: 562, width: 178, height: 132 },
  statement: { left: 177, top: 52, width: 407, height: 642 },
  editor: { left: 583, top: 52, width: 577, height: 466 },
  results: { left: 583, top: 517, width: 577, height: 177 },
  status: { left: 0, top: 693, width: 1160, height: 33 },
} satisfies Record<string, Box>;
export type PieceId = keyof typeof BOXES;

/** The viewer: how far away, and the point they look at. Also used in the CSS. */
export const EYE = { distance: 2200, x: 580, y: 295 };
export const GAP = 14;
/** The gap above and below, wider because a tilt shows most there. */
const ROW = 17;
/** How far the whole workspace turns to face the pointer, in degrees. */
export const TILT = { x: 0.9, y: 1.8 };
/** Room kept between the resting side pieces and the ends of the bars. */
const INSET = 5;

const DEPTH = { rail: 24, camera: 34, statement: 40, editor: 14, results: 30 };
const near = (z: number) => EYE.distance / (EYE.distance - z);
const seen = (id: keyof typeof DEPTH) => ({
  width: BOXES[id].width * near(DEPTH[id]),
  height: BOXES[id].height * near(DEPTH[id]),
});

const side = Math.max(seen("rail").width, seen("camera").width);
const right = Math.max(seen("editor").width, seen("results").width);
const span = INSET * 2 + side + seen("statement").width + right + GAP * 2;
// The bars come forward until they are exactly as long as the whole spread.
// Nothing is laid out again: perspective alone makes them longer.
const BAR_DEPTH = EYE.distance * (1 - BOXES.bar.width / span);
const barHeight = BOXES.bar.height * near(BAR_DEPTH);
const statusHeight = BOXES.status.height * near(BAR_DEPTH);
const middle = Math.max(
  seen("rail").height + ROW + seen("camera").height,
  seen("editor").height + ROW + seen("results").height,
);
const tall = barHeight + ROW + middle + ROW + statusHeight;

/** The frame that no piece ever leaves, around the closed window. */
export const LIMIT: Box = { left: EYE.x - span / 2, top: 363 - tall / 2, width: span, height: tall };

const top = LIMIT.top + barHeight + ROW;
const low = top + middle;

/** The offset that makes a piece at this depth appear with its corner at left, top. */
function at(id: PieceId, z: number, left: number, from: number) {
  const box = BOXES[id];
  return {
    x: (left - EYE.x) / near(z) + EYE.x - box.left,
    y: (from - EYE.y) / near(z) + EYE.y - box.top,
    z,
  };
}
const column = LIMIT.left + INSET + side + GAP;
const edge = LIMIT.left + span - INSET;

export const FLIGHTS: Record<PieceId, Flight> = {
  bar: { ...at("bar", BAR_DEPTH, LIMIT.left, LIMIT.top), roamX: 0, roamY: 0.8, turn: 0, lift: 0, weight: 5, order: 0, leave: 0 },
  rail: { ...at("rail", DEPTH.rail, LIMIT.left + INSET, top), roamX: 4, roamY: 4.5, turn: 0.5, lift: 10, weight: 1.1, order: 1, leave: 1 },
  statement: {
    ...at("statement", DEPTH.statement, column, top + (middle - seen("statement").height) / 2),
    roamX: 3.5, roamY: 4, turn: 0.3, lift: 8, weight: 1.6, order: 2, leave: 2,
  },
  editor: { ...at("editor", DEPTH.editor, edge - seen("editor").width, top), roamX: 3.5, roamY: 4, turn: 0.3, lift: 8, weight: 1.8, order: 3, leave: 1 },
  camera: {
    ...at("camera", DEPTH.camera, LIMIT.left + INSET, low - seen("camera").height),
    roamX: 4, roamY: 4.5, turn: 0.6, lift: 12, weight: 0.85, order: 4, leave: 1,
  },
  results: {
    ...at("results", DEPTH.results, edge - seen("results").width, low - seen("results").height),
    roamX: 3.5, roamY: 4.5, turn: 0.4, lift: 8, weight: 1.2, order: 5, leave: 1,
  },
  status: { ...at("status", BAR_DEPTH, LIMIT.left, LIMIT.top + tall - statusHeight), roamX: 0, roamY: 0.8, turn: 0, lift: 0, weight: 5, order: 6, leave: 0 },
};

/** Eases towards the limit instead of stopping at it, so there is no edge to feel. */
const within = (value: number, limit: number) => limit * Math.tanh(value);

export function pose(flight: Flight, { time, air, held, kick, px, py }: Motion) {
  const phase = flight.order * 1.7;
  const drift = 1 - Math.min(1, Math.max(0, held));
  return {
    x: (flight.x + within(Math.cos(time * 0.43 + phase) * 0.8 * drift + px * 0.7, flight.roamX)) * air,
    y: (flight.y + within(Math.sin(time * 0.61 + phase) * drift + py * 0.5, flight.roamY)) * air,
    // A ripple pushes pieces away from the viewer. The way back is not overshot.
    z: (flight.z + held * flight.lift + Math.min(kick, 0)) * air,
    rx: Math.sin(time * 0.5 + phase * 1.3) * flight.turn * drift * air,
    ry: Math.cos(time * 0.37 + phase) * flight.turn * drift * air,
  };
}

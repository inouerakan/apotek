/**
 * Centralized lightweight Motion presets for Apotek v2.
 * GPU-friendly only (`opacity`, `scale`, `x`, `y`, `layoutId`) — zero SVG filters.
 */

export const TACTILE_SPRING = {
  type: "spring",
  stiffness: 460,
  damping: 36,
  mass: 0.8,
  restDelta: 0.01,
  restSpeed: 0.1,
};

export const LIQUID_SPRING = {
  type: "spring",
  stiffness: 400,
  damping: 34,
  mass: 0.85,
  restDelta: 0.01,
  restSpeed: 0.1,
};

export const POPOVER_ENTER = {
  duration: 0.15,
  ease: [0.22, 1, 0.36, 1],
};

export const FAST_EASE = {
  duration: 0.16,
  ease: [0.22, 1, 0.36, 1],
};

export const EXIT_EASE = {
  duration: 0.12,
  ease: [0.4, 0, 1, 1],
};

export const SHAKE_KEYFRAMES = [0, -6, 6, -4, 4, 0];

export const SHAKE_TRANSITION = {
  duration: 0.28,
  ease: "easeInOut",
};

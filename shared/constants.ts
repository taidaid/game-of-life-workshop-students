/**
 * Shared constants used across all stages
 */

// Conway's Game of Life rules
export const SURVIVE_COUNTS = [2, 3]; // Cell survives if it has 2 or 3 neighbors
export const BIRTH_COUNT = 3; // Dead cell becomes alive if it has exactly 3 neighbors

// Default configurations
export const DEFAULT_GRID_WIDTH = 50;
export const DEFAULT_GRID_HEIGHT = 50;
export const DEFAULT_CELL_SIZE = 10;
export const DEFAULT_SPEED = 100; // milliseconds

// Performance thresholds
export const TARGET_FPS = 60;
export const MAX_GRID_SIZE_FOR_BASIC = 100; // Grid size where basic implementation starts struggling
export const LARGE_GRID_THRESHOLD = 500; // Considered a "large" grid
export const VERY_LARGE_GRID_THRESHOLD = 1000; // Considered a "very large" grid

// Neighbor offsets for 8-directional neighbors
export const NEIGHBOR_OFFSETS: Array<[number, number]> = [
  [-1, -1], [0, -1], [1, -1],
  [-1,  0],          [1,  0],
  [-1,  1], [0,  1], [1,  1],
];

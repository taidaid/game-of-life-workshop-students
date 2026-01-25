/**
 * Shared utility functions used across all stages
 */

import { Cell, Coordinate } from './types.js';
import { NEIGHBOR_OFFSETS } from './constants.js';

/**
 * Convert cell coordinates to a string key for use in Sets/Maps
 */
export function cellToKey(cell: Cell | Coordinate): string {
  const [x, y] = Array.isArray(cell) ? cell : [cell.x, cell.y];
  return `${x},${y}`;
}

/**
 * Convert a string key back to cell coordinates
 */
export function keyToCell(key: string): Cell {
  const [x, y] = key.split(',').map(Number);
  return { x, y };
}

/**
 * Get all neighbors of a cell
 */
export function getNeighbors(cell: Cell | Coordinate): Cell[] {
  const [x, y] = Array.isArray(cell) ? cell : [cell.x, cell.y];
  return NEIGHBOR_OFFSETS.map(([dx, dy]) => ({
    x: x + dx,
    y: y + dy,
  }));
}

/**
 * Check if a coordinate is within grid bounds
 */
export function isInBounds(x: number, y: number, width: number, height: number): boolean {
  return x >= 0 && x < width && y >= 0 && y < height;
}

/**
 * Create an empty 2D grid
 */
export function createEmptyGrid(width: number, height: number): boolean[][] {
  return new Array(height)
    .fill(null)
    .map(() => new Array(width).fill(false));
}

/**
 * Deep clone a 2D grid
 */
export function cloneGrid(grid: boolean[][]): boolean[][] {
  return grid.map(row => [...row]);
}

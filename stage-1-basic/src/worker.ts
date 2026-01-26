/**
 * Web Worker for Game of Life computation
 * Offloads game logic to a separate thread to keep the main thread responsive
 * Works with 2D array grid representation
 */

import { SURVIVE_COUNTS, BIRTH_COUNT } from '../../shared/constants.js';
import { createEmptyGrid, isInBounds } from '../../shared/utils.js';

export interface WorkerMessage {
  type: 'calculate' | 'reset';
  data?: any;
  id?: number; // Message ID for matching responses
}

export interface CalculateMessage {
  grid: boolean[][];
  width: number;
  height: number;
}

export interface WorkerResponse {
  type: 'result' | 'error';
  data?: {
    grid?: boolean[][];
    calculationTime?: number;
  };
  error?: string;
  id?: number; // Message ID for matching responses
}

/**
 * Check if coordinates are in bounds
 */
function isInBoundsLocal(x: number, y: number, width: number, height: number): boolean {
  return x >= 0 && x < width && y >= 0 && y < height;
}

/**
 * Count living neighbors for a cell
 */
function countNeighbors(grid: boolean[][], x: number, y: number, width: number, height: number): number {
  let count = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue; // Skip the cell itself

      const nx = x + dx;
      const ny = y + dy;

      if (isInBoundsLocal(nx, ny, width, height)) {
        if (grid[ny][nx]) {
          count++;
        }
      }
    }
  }
  return count;
}

/**
 * Calculate the next generation
 */
function calculateNextGeneration(grid: boolean[][], width: number, height: number): boolean[][] {
  const newGrid = createEmptyGrid(width, height);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const neighbors = countNeighbors(grid, x, y, width, height);
      const isAlive = grid[y][x];

      if (isAlive) {
        // Survival: A live cell survives if it has 2 or 3 neighbors
        newGrid[y][x] = SURVIVE_COUNTS.includes(neighbors);
      } else {
        // Birth: A dead cell becomes alive if it has exactly 3 neighbors
        newGrid[y][x] = neighbors === BIRTH_COUNT;
      }
    }
  }

  return newGrid;
}

/**
 * Handle messages from the main thread
 */
self.addEventListener('message', (event: MessageEvent<WorkerMessage>) => {
  try {
    const { type, data, id } = event.data;

    switch (type) {
      case 'calculate': {
        const { grid, width, height } = data as CalculateMessage;

        const startTime = performance.now();
        const nextGrid = calculateNextGeneration(grid, width, height);
        const calculationTime = performance.now() - startTime;

        const response: WorkerResponse = {
          type: 'result',
          data: {
            grid: nextGrid,
            calculationTime,
          },
          id,
        };

        self.postMessage(response);
        break;
      }

      case 'reset': {
        const response: WorkerResponse = {
          type: 'result',
          data: {},
          id,
        };
        self.postMessage(response);
        break;
      }

      default:
        throw new Error(`Unknown message type: ${type}`);
    }
  } catch (error) {
    const response: WorkerResponse = {
      type: 'error',
      error: error instanceof Error ? error.message : 'Unknown error',
      id: event.data.id,
    };
    self.postMessage(response);
  }
});

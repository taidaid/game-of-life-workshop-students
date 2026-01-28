/**
 * Optimized Game of Life engine
 * Uses sparse data structures (Set of live cell coordinates) for better performance
 * Only processes cells that are alive or have live neighbors
 * 
 * TODO: Understand sparse optimization
 * Instead of storing the entire grid as a 2D array, this implementation uses a Set<string>
 * to store only the coordinates of live cells (as "x,y" keys). This is much more memory-efficient
 * when the grid is sparse (has few live cells), and allows us to only process cells that matter.
 */

import { Cell, GameConfig } from '../../shared/types.js';
import { SURVIVE_COUNTS, BIRTH_COUNT, DEFAULT_GRID_WIDTH, DEFAULT_GRID_HEIGHT } from '../../shared/constants.js';
import { cellToKey, keyToCell, getNeighbors, isInBounds } from '../../shared/utils.js';

export interface OptimizedGameState {
  // TODO: Understand the sparse data structure
  // Instead of storing a 2D boolean array representing the entire grid,
  // we store only the coordinates of live cells in a Set<string>.
  // Each string is a key in the format "x,y" (e.g., "5,10").
  // This is much more memory-efficient when the grid is sparse (few live cells).
  // For example, a 1000x1000 grid with only 100 live cells would use:
  // - 2D array: 1,000,000 booleans = ~1MB
  // - Sparse Set: 100 strings = ~1KB
  liveCells: Set<string>; // Set of cell keys (e.g., "x,y")
  generation: number;
  isRunning: boolean;
  width: number;
  height: number;
}

export class GameOfLife {
  private state: OptimizedGameState;
  private config: GameConfig;

  constructor(config?: Partial<GameConfig>) {
    const width = config?.width ?? DEFAULT_GRID_WIDTH;
    const height = config?.height ?? DEFAULT_GRID_HEIGHT;

    this.config = {
      width,
      height,
      cellSize: config?.cellSize ?? 10,
      speed: config?.speed ?? 100,
    };

    this.state = {
      liveCells: new Set<string>(),
      generation: 0,
      isRunning: false,
      width,
      height,
    };
  }

  /**
   * Get the current game state
   */
  getState(): OptimizedGameState {
    return {
      ...this.state,
      liveCells: new Set(this.state.liveCells),
    };
  }

  /**
   * Get the current configuration
   */
  getConfig(): GameConfig {
    return { ...this.config };
  }

  /**
   * Check if a cell is alive
   */
  isCellAlive(x: number, y: number): boolean {
    return this.state.liveCells.has(cellToKey({ x, y }));
  }

  /**
   * Toggle a cell's state at the given coordinates
   */
  toggleCell(x: number, y: number): void {
    if (!this.isInBounds(x, y)) return;

    const key = cellToKey({ x, y });
    if (this.state.liveCells.has(key)) {
      this.state.liveCells.delete(key);
    } else {
      this.state.liveCells.add(key);
    }
  }

  /**
   * Set a cell's state directly
   */
  setCell(x: number, y: number, alive: boolean): void {
    if (!this.isInBounds(x, y)) return;

    const key = cellToKey({ x, y });
    if (alive) {
      this.state.liveCells.add(key);
    } else {
      this.state.liveCells.delete(key);
    }
  }

  /**
   * Get the state of a cell
   */
  getCell(x: number, y: number): boolean {
    return this.isCellAlive(x, y);
  }

  /**
   * Check if coordinates are in bounds
   */
  private isInBounds(x: number, y: number): boolean {
    return x >= 0 && x < this.state.width && y >= 0 && y < this.state.height;
  }

  /**
   * Count living neighbors for a cell (only checks cells that could be neighbors)
   * 
   * TODO: Understand how neighbor counting works with sparse data
   * With a sparse data structure, we can't just check grid[y-1][x-1], etc.
   * Instead, we:
   * 1. Get all 8 neighbor coordinates using getNeighbors()
   * 2. Check if each neighbor is in bounds
   * 3. Check if each neighbor is alive by looking it up in the liveCells Set
   *    (using cellToKey() to convert coordinates to a string key)
   */
  private countNeighbors(x: number, y: number): number {
    let count = 0;
    const neighbors = getNeighbors({ x, y });

    for (const neighbor of neighbors) {
      if (this.isInBounds(neighbor.x, neighbor.y) && this.isCellAlive(neighbor.x, neighbor.y)) {
        count++;
      }
    }

    return count;
  }

  /**
   * Calculate the next generation using sparse data structure
   * Only processes cells that are alive or have live neighbors
   */
  calculateNextGeneration(): void {
    const newLiveCells = new Set<string>();
    const cellsToCheck = new Set<string>();

    // TODO: Implement sparse optimization for calculating next generation
    //
    // The key insight of sparse optimization is that we don't need to check every cell in the grid.
    // We only need to check:
    // 1. Cells that are currently alive (they might die)
    // 2. Dead cells that have at least one live neighbor (they might be born)
    //
    // Step 1: Collect all cells that need to be checked
    // - Loop through all live cells in this.state.liveCells
    // - For each live cell, add it to cellsToCheck
    // - For each live cell, also add all of its neighbors to cellsToCheck
    //   (use getNeighbors() to get neighbors, and cellToKey() to convert to string keys)
    // - Make sure to check bounds using isInBounds() before adding neighbors
    //
    // Step 2: Process only the cells we collected
    // - Loop through cellsToCheck
    // - For each cell, count its live neighbors using countNeighbors()
    // - Check if the cell is currently alive using this.state.liveCells.has(key)
    // - Apply Conway's rules:
    //   - If alive: survives if it has 2 or 3 neighbors (SURVIVE_COUNTS.includes(neighbors))
    //   - If dead: becomes alive if it has exactly 3 neighbors (neighbors === BIRTH_COUNT)
    // - Add cells that will be alive in the next generation to newLiveCells
    //
    // Step 3: Update state
    // - Replace this.state.liveCells with newLiveCells
    // - Increment this.state.generation

    // TODO: Collect all cells that need to be checked (live cells + their neighbors)
    
    // TODO: Process only the collected cells and apply Conway's rules
    
    // TODO: Update state with new live cells and increment generation
  }

  /**
   * Start the simulation
   */
  start(): void {
    this.state.isRunning = true;
  }

  /**
   * Pause the simulation
   */
  pause(): void {
    this.state.isRunning = false;
  }

  /**
   * Toggle running state
   */
  toggleRunning(): void {
    this.state.isRunning = !this.state.isRunning;
  }

  /**
   * Reset the game to initial state
   */
  reset(): void {
    this.state.liveCells.clear();
    this.state.generation = 0;
    this.state.isRunning = false;
  }

  /**
   * Clear the grid but keep generation count
   */
  clear(): void {
    this.state.liveCells.clear();
  }

  /**
   * Set the speed (milliseconds between generations)
   */
  setSpeed(speed: number): void {
    this.config.speed = Math.max(10, Math.min(1000, speed)); // Clamp between 10ms and 1000ms
  }

  /**
   * Check if the game is currently running
   */
  isRunning(): boolean {
    return this.state.isRunning;
  }

  /**
   * Get the current generation number
   */
  getGeneration(): number {
    return this.state.generation;
  }

  /**
   * Set a pattern on the grid (useful for presets)
   */
  setPattern(pattern: boolean[][], offsetX: number = 0, offsetY: number = 0): void {
    for (let y = 0; y < pattern.length; y++) {
      for (let x = 0; x < pattern[y].length; x++) {
        const targetX = offsetX + x;
        const targetY = offsetY + y;
        if (this.isInBounds(targetX, targetY)) {
          if (pattern[y][x]) {
            this.state.liveCells.add(cellToKey({ x: targetX, y: targetY }));
          } else {
            this.state.liveCells.delete(cellToKey({ x: targetX, y: targetY }));
          }
        }
      }
    }
  }

  /**
   * Resize the grid to new dimensions
   * @param width New grid width
   * @param height New grid height
   * @param preserveCells If true, try to preserve existing cells (cells outside bounds are removed)
   */
  resizeGrid(width: number, height: number, preserveCells: boolean = false): void {
    const newWidth = Math.max(10, Math.min(1000, width)); // Clamp between 10 and 1000
    const newHeight = Math.max(10, Math.min(1000, height)); // Clamp between 10 and 1000

    if (preserveCells && newWidth === this.state.width && newHeight === this.state.height) {
      return; // No change needed
    }

    // Filter out cells that are outside the new bounds
    const newLiveCells = new Set<string>();
    if (preserveCells) {
      for (const key of this.state.liveCells) {
        const cell = keyToCell(key);
        if (cell.x < newWidth && cell.y < newHeight) {
          newLiveCells.add(key);
        }
      }
    }

    this.state.liveCells = newLiveCells;
    this.state.width = newWidth;
    this.state.height = newHeight;
    this.config.width = newWidth;
    this.config.height = newHeight;
  }

  /**
   * Convert sparse representation to 2D array (for compatibility)
   */
  toGridArray(): boolean[][] {
    const grid: boolean[][] = Array(this.state.height)
      .fill(null)
      .map(() => Array(this.state.width).fill(false));

    for (const key of this.state.liveCells) {
      const cell = keyToCell(key);
      if (this.isInBounds(cell.x, cell.y)) {
        grid[cell.y][cell.x] = true;
      }
    }

    return grid;
  }
}

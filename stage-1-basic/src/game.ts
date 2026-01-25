/**
 * Core Game of Life engine for Stage 1
 * Student skeleton: Conway's rules are intentionally left as TODOs.
 */

import { GameState, GameConfig } from '../../shared/types.js';
import { DEFAULT_GRID_WIDTH, DEFAULT_GRID_HEIGHT } from '../../shared/constants.js';
import { createEmptyGrid, cloneGrid, isInBounds } from '../../shared/utils.js';

export class GameOfLife {
  private state: GameState;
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
      grid: createEmptyGrid(width, height),
      generation: 0,
      isRunning: false,
      width,
      height,
    };
  }

  /**
   * Get the current game state
   */
  getState(): GameState {
    return {
      ...this.state,
      grid: cloneGrid(this.state.grid),
    };
  }

  /**
   * Get the current configuration
   */
  getConfig(): GameConfig {
    return { ...this.config };
  }

  /**
   * Toggle a cell's state at the given coordinates
   */
  toggleCell(x: number, y: number): void {
    if (isInBounds(x, y, this.state.width, this.state.height)) {
      this.state.grid[y][x] = !this.state.grid[y][x];
    }
  }

  /**
   * Set a cell's state directly
   */
  setCell(x: number, y: number, alive: boolean): void {
    if (isInBounds(x, y, this.state.width, this.state.height)) {
      this.state.grid[y][x] = alive;
    }
  }

  /**
   * Get the state of a cell
   */
  getCell(x: number, y: number): boolean {
    if (isInBounds(x, y, this.state.width, this.state.height)) {
      return this.state.grid[y][x];
    }
    return false;
  }

  /**
   * Count the number of living neighbors for a cell
   */
  private countNeighbors(x: number, y: number): number {
    // TODO (students): Implement neighbor counting (8-way adjacency).
    // Rules reminder: check the 8 surrounding cells around (x, y).
    // - Make sure you do NOT count the cell itself.
    // - Use `isInBounds(nx, ny, width, height)` to avoid out-of-range reads.
    //
    // Tip: iterate dx/dy in [-1..1] and skip (0, 0).
    console.log('countNeighbors', x, y);
    return 0;
  }

  /**
   * Calculate the next generation based on Conway's rules
   */
  calculateNextGeneration(): void {
    // TODO (students): Implement Conway's Game of Life step.
    //
    // Requirements:
    // - Compute a NEW grid (do not mutate the existing grid while reading from it)
    // - For each cell, use `countNeighbors(x, y)`
    // - Apply Conway's rules:
    //   - Survival: live cell survives with 2 or 3 neighbors
    //   - Birth: dead cell becomes alive with exactly 3 neighbors
    // - Replace `this.state.grid` and increment `this.state.generation`
    //
    // Placeholder behavior (so the UI keeps running):
    // - call countNeighbors() so the method is used (keeps TypeScript strictness happy)
    // - increment generation, keep grid unchanged
    console.log('calculateNextGeneration', this.countNeighbors(0, 0));
    this.state.generation++;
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
    this.state.grid = createEmptyGrid(this.state.width, this.state.height);
    this.state.generation = 0;
    this.state.isRunning = false;
  }

  /**
   * Clear the grid but keep generation count
   */
  clear(): void {
    this.state.grid = createEmptyGrid(this.state.width, this.state.height);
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
        if (isInBounds(targetX, targetY, this.state.width, this.state.height)) {
          this.state.grid[targetY][targetX] = pattern[y][x];
        }
      }
    }
  }

  /**
   * Resize the grid to new dimensions
   * @param width New grid width
   * @param height New grid height
   * @param preserveCells If true, try to preserve existing cells (cells outside bounds are lost)
   */
  resizeGrid(width: number, height: number, preserveCells: boolean = false): void {
    const newWidth = Math.max(10, Math.min(1000, width)); // Clamp between 10 and 1000
    const newHeight = Math.max(10, Math.min(1000, height)); // Clamp between 10 and 1000

    if (preserveCells && newWidth === this.state.width && newHeight === this.state.height) {
      return; // No change needed
    }

    const newGrid = createEmptyGrid(newWidth, newHeight);

    // Optionally preserve existing cells that fit in the new grid
    if (preserveCells) {
      const minWidth = Math.min(this.state.width, newWidth);
      const minHeight = Math.min(this.state.height, newHeight);
      for (let y = 0; y < minHeight; y++) {
        for (let x = 0; x < minWidth; x++) {
          newGrid[y][x] = this.state.grid[y][x];
        }
      }
    }

    this.state.grid = newGrid;
    this.state.width = newWidth;
    this.state.height = newHeight;
    this.config.width = newWidth;
    this.config.height = newHeight;
  }
}

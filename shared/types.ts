/**
 * Shared TypeScript types used across all stages
 */

export interface Cell {
  x: number;
  y: number;
}

export interface GameState {
  grid: boolean[][];
  generation: number;
  isRunning: boolean;
  width: number;
  height: number;
}

export interface GameConfig {
  width: number;
  height: number;
  cellSize: number;
  speed: number; // milliseconds between generations
}

export interface PerformanceMetrics {
  fps: number;
  generationTime: number;
  memoryUsage?: number;
  gridSize: number;
}

export type Coordinate = [number, number];

export interface RenderBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Canvas-based renderer for Game of Life
 * Works with sparse data structures (Set of live cell coordinates)
 */

import { OptimizedGameState } from './game.js';
import { keyToCell } from '../../shared/utils.js';

export class Renderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private cellSize: number;
  private aliveColor: string = '#000000';
  private deadColor: string = '#ffffff';
  private gridColor: string = '#e0e0e0';
  private showGrid: boolean = true;
  private minCellSize: number = 2;
  private maxCellSize: number = 10;
  private minCanvasWidth: number = 500; // Minimum canvas width in pixels
  private minCanvasHeight: number = 500; // Minimum canvas height in pixels

  constructor(canvas: HTMLCanvasElement, cellSize: number = 10) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not get 2D rendering context from canvas');
    }
    this.ctx = context;
    this.cellSize = cellSize;

    // Set up canvas for crisp rendering
    this.setupCanvas();
  }

  /**
   * Set up canvas for high-DPI displays
   */
  private setupCanvas(): void {
    //TODO: understand why this is needed
    const dpr = window.devicePixelRatio || 1;
    const rect = this.canvas.getBoundingClientRect();

    // Set actual size in memory (scaled for DPR)
    this.canvas.width = rect.width * dpr;
    this.canvas.height = rect.height * dpr;

    // Scale the context back down using CSS
    this.canvas.style.width = `${rect.width}px`;
    this.canvas.style.height = `${rect.height}px`;

    // Scale the drawing context so everything draws at the correct size
    this.ctx.scale(dpr, dpr);
  }

  /**
   * Set the cell size
   */
  setCellSize(cellSize: number): void {
    this.cellSize = cellSize;
  }

  /**
   * Set colors for rendering
   */
  setColors(alive: string, dead: string, grid?: string): void {
    this.aliveColor = alive;
    this.deadColor = dead;
    if (grid) {
      this.gridColor = grid;
    }
  }

  /**
   * Set whether to show grid lines
   */
  setShowGrid(show: boolean): void {
    this.showGrid = show;
  }

  /**
   * Clear the entire canvas
   */
  clear(): void {
    const width = this.canvas.width / (window.devicePixelRatio || 1);
    const height = this.canvas.height / (window.devicePixelRatio || 1);
    this.ctx.clearRect(0, 0, width, height);
  }

  /**
   * Render the game state
   * Works with sparse data structure - only draws live cells
   * 
   * TODO: Understand why sparse rendering is efficient
   * With a sparse data structure, we only need to draw the cells that are alive,
   * rather than looping through the entire grid. For a sparse grid (few live cells),
   * this is much faster. For example, a 1000x1000 grid with 100 live cells:
   * - 2D array approach: 1,000,000 iterations (check every cell)
   * - Sparse approach: 100 iterations (only draw live cells)
   */
  render(state: OptimizedGameState): void {
    this.clear();

    // TODO: Render only live cells from the sparse data structure
    // Loop through state.liveCells (which is a Set<string> of cell keys)
    // For each key, convert it to coordinates using keyToCell(key)
    // Then call this.drawCell(cell.x, cell.y, true) to draw the live cell
    // 
    // This is much more efficient than checking every cell in a 2D array!
  }

  /**
   * Draw a single cell
   */
  private drawCell(x: number, y: number, isAlive: boolean): void {
    const pixelX = x * this.cellSize;
    const pixelY = y * this.cellSize;

    // Fill cell
    this.ctx.fillStyle = isAlive ? this.aliveColor : this.deadColor;
    this.ctx.fillRect(pixelX, pixelY, this.cellSize, this.cellSize);

    // Draw grid lines if enabled
    if (this.showGrid) {
      this.ctx.strokeStyle = this.gridColor;
      this.ctx.lineWidth = 0.5;
      this.ctx.strokeRect(pixelX, pixelY, this.cellSize, this.cellSize);
    }
  }

  //TODO: understand how this works
  /**
   * Convert canvas coordinates to grid coordinates
   */
  canvasToGrid(x: number, y: number): { gridX: number; gridY: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = rect.width / (this.canvas.width / (window.devicePixelRatio || 1));
    const scaleY = rect.height / (this.canvas.height / (window.devicePixelRatio || 1));

    const canvasX = (x - rect.left) / scaleX;
    const canvasY = (y - rect.top) / scaleY;

    const gridX = Math.floor(canvasX / this.cellSize);
    const gridY = Math.floor(canvasY / this.cellSize);

    return { gridX, gridY };
  }

  /**
   * Calculate optimal cell size to fit within viewport
   * @param gridWidth Width of the grid in cells
   * @param gridHeight Height of the grid in cells
   * @returns Optimal cell size (between minCellSize and maxCellSize)
   */
  calculateOptimalCellSize(gridWidth: number, gridHeight: number): number {
    // Get the canvas container to measure actual available space
    const container = this.canvas.parentElement;
    let maxCanvasWidth: number;
    let maxCanvasHeight: number;

    if (container) {
      // Use actual container dimensions for more accurate calculation
      const containerRect = container.getBoundingClientRect();
      maxCanvasWidth = containerRect.width;
      // Account for CSS max-height constraint: calc(100vh - 400px)
      const cssMaxHeight = window.innerHeight - 400;
      maxCanvasHeight = Math.min(containerRect.height, cssMaxHeight);
    } else {
      // Fallback to viewport-based calculation
      const containerPadding = 60; // 30px on each side
      const controlsHeight = 300; // Approximate height of controls and info
      const margin = 40; // Top and bottom margins

      maxCanvasWidth = window.innerWidth - containerPadding;
      // Use the CSS constraint value for consistency
      maxCanvasHeight = Math.min(
        window.innerHeight - controlsHeight - margin,
        window.innerHeight - 400 // CSS max-height constraint
      );
    }

    // Ensure we have valid dimensions
    maxCanvasWidth = Math.max(100, maxCanvasWidth);
    maxCanvasHeight = Math.max(100, maxCanvasHeight);

    // Calculate cell size that fits both dimensions
    const cellSizeByWidth = maxCanvasWidth / gridWidth;
    const cellSizeByHeight = maxCanvasHeight / gridHeight;

    // Use the smaller value to ensure it fits both dimensions
    let optimalCellSize = Math.min(cellSizeByWidth, cellSizeByHeight);

    // For small grids, ensure minimum canvas size
    // This prevents small grids from being too tiny
    const minCellSizeForMinCanvas = Math.min(
      this.minCanvasWidth / gridWidth,
      this.minCanvasHeight / gridHeight
    );
    
    // Use the larger of: calculated size or minimum canvas size requirement
    // This ensures small grids maintain a reasonable size
    optimalCellSize = Math.max(optimalCellSize, minCellSizeForMinCanvas);

    // For very small grids, prefer maximum cell size if it fits
    // This makes small grids more visible and easier to interact with
    if (gridWidth <= 100 && gridHeight <= 100) {
      const maxCellSizeThatFits = Math.min(
        maxCanvasWidth / gridWidth,
        maxCanvasHeight / gridHeight
      );
      // If max cell size fits, use it (or close to it)
      if (maxCellSizeThatFits >= this.maxCellSize) {
        optimalCellSize = Math.max(optimalCellSize, this.maxCellSize);
      }
    }

    // Clamp between min and max cell sizes
    optimalCellSize = Math.max(this.minCellSize, Math.min(this.maxCellSize, optimalCellSize));

    return Math.floor(optimalCellSize); // Use integer for cleaner rendering
  }

  /**
   * Resize the canvas to fit the grid with responsive cell sizing
   */
  resize(width: number, height: number): void {
    // Calculate optimal cell size based on viewport
    const optimalCellSize = this.calculateOptimalCellSize(width, height);
    this.cellSize = optimalCellSize;

    const pixelWidth = width * this.cellSize;
    const pixelHeight = height * this.cellSize;

    this.canvas.style.width = `${pixelWidth}px`;
    this.canvas.style.height = `${pixelHeight}px`;

    this.setupCanvas();
  }

  /**
   * Get the current cell size
   */
  getCellSize(): number {
    return this.cellSize;
  }

  /**
   * Get the canvas element (for UI event handling)
   */
  getCanvas(): HTMLCanvasElement {
    return this.canvas;
  }
}


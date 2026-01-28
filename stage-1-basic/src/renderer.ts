/**
 * Canvas-based renderer for Game of Life with dirty tracking
 * Only redraws cells that have changed for better performance
 */

import { GameState } from '../../shared/types.js';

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

  // TODO: Dirty tracking implementation
  // You need to store the previous grid state so you can compare it with the current grid
  // and only redraw cells that have changed. This dramatically improves performance by
  // avoiding unnecessary redraws of unchanged cells.
  // 
  // Hint: Store a 2D array (boolean[][]) that represents the previous grid state.
  // Initialize it to null to indicate no previous state exists yet.
  private previousGrid: boolean[][] | null = null;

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
    // TODO: Reset dirty tracking when clearing the canvas
    // When the canvas is cleared, you should reset the previousGrid to null
    // so that the next render will be a full render (since there's no previous state to compare against)
    this.previousGrid = null; // Reset tracking
  }

  /**
   * Render the game state with dirty tracking
   * Only redraws cells that have changed
   */
  render(state: GameState, forceFullRender: boolean = false): void {
    const { grid, width, height } = state;

    if (forceFullRender || this.previousGrid === null) {
      // Full render for initial render or when forced
      this.fullRender(state);
      return;
    }

    // TODO: Implement dirty tracking to only render changed cells
    // 
    // The goal of dirty tracking is to improve performance by only redrawing cells
    // that have actually changed between renders, rather than redrawing the entire grid.
    //
    // Here's what you need to do:
    // 1. Loop through all cells in the grid (nested loops for x and y)
    // 2. For each cell, compare its current state (grid[y][x]) with its previous state (previousGrid[y][x])
    // 3. If the states are different, call this.drawCell(x, y, currentState) to redraw only that cell
    // 4. After checking all cells, update previousGrid to store a deep copy of the current grid
    //    (use grid.map(row => [...row]) to create a copy, not a reference)
    //
    // This way, on the next render call, you'll be able to compare against this updated previousGrid
    // and only redraw cells that changed again.
    
    // TODO: Loop through all cells and compare current vs previous state
    // TODO: Only call drawCell() for cells that have changed
    // TODO: After the loop, update previousGrid with a deep copy of the current grid
  }

  /**
   * Full render of all cells (used for initial render or when forced)
   */
  private fullRender(state: GameState): void {
    this.clear();

    const { grid, width, height } = state;

    // Draw all cells
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const isAlive = grid[y][x];
        this.drawCell(x, y, isAlive);
      }
    }

    // TODO: Store current state for dirty tracking after full render
    // After doing a full render, you need to store the current grid state in previousGrid
    // so that future incremental renders can compare against it.
    // Make sure to create a deep copy using grid.map(row => [...row]) to avoid reference issues.
    // TODO: Update previousGrid here with a deep copy of the current grid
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


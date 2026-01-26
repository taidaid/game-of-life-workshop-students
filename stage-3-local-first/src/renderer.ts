/**
 * Optimized renderer with dirty rectangle tracking and viewport culling
 * Only redraws cells that have changed or are visible
 */

export interface RenderState {
  liveCells: Set<string>;
  width: number;
  height: number;
}

export class OptimizedRenderer {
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

  // Dirty tracking
  private previousLiveCells: Set<string> = new Set();
  private changedCells: Set<string> = new Set();

  // Viewport culling
  private viewportX: number = 0;
  private viewportY: number = 0;
  private viewportWidth: number = 0;
  private viewportHeight: number = 0;

  constructor(canvas: HTMLCanvasElement, cellSize: number = 10) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not get 2D rendering context from canvas');
    }
    this.ctx = context;
    this.cellSize = cellSize;

    this.setupCanvas();
    this.updateViewport();
  }

  /**
   * Set up canvas for high-DPI displays
   */
  private setupCanvas(): void {
    const dpr = window.devicePixelRatio || 1;
    const rect = this.canvas.getBoundingClientRect();

    this.canvas.width = rect.width * dpr;
    this.canvas.height = rect.height * dpr;

    this.canvas.style.width = `${rect.width}px`;
    this.canvas.style.height = `${rect.height}px`;

    this.ctx.scale(dpr, dpr);
  }

  /**
   * Update viewport bounds for culling
   */
  private updateViewport(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.viewportWidth = rect.width;
    this.viewportHeight = rect.height;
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
    this.previousLiveCells.clear();
    this.changedCells.clear();
  }

  /**
   * Check if a cell is visible in the viewport
   */
  private isCellVisible(x: number, y: number): boolean {
    const pixelX = x * this.cellSize;
    const pixelY = y * this.cellSize;

    return (
      pixelX + this.cellSize >= this.viewportX &&
      pixelX <= this.viewportX + this.viewportWidth &&
      pixelY + this.cellSize >= this.viewportY &&
      pixelY <= this.viewportY + this.viewportHeight
    );
  }

  /**
   * Render with dirty rectangle tracking - only redraws changed cells
   */
  render(state: RenderState, forceFullRender: boolean = false): void {
    this.updateViewport();

    if (forceFullRender) {
      this.fullRender(state);
      return;
    }

    // Find changed cells
    this.changedCells.clear();

    // Cells that were alive but are now dead
    for (const key of this.previousLiveCells) {
      if (!state.liveCells.has(key)) {
        this.changedCells.add(key);
      }
    }

    // Cells that are now alive (were dead or new)
    for (const key of state.liveCells) {
      if (!this.previousLiveCells.has(key)) {
        this.changedCells.add(key);
      }
    }

    // Render only changed cells
    for (const key of this.changedCells) {
      const cell = this.parseCellKey(key);
      if (cell && this.isCellVisible(cell.x, cell.y)) {
        const isAlive = state.liveCells.has(key);
        this.drawCell(cell.x, cell.y, isAlive);
      }
    }

    // Update previous state
    this.previousLiveCells = new Set(state.liveCells);
  }

  /**
   * Full render of all cells (used for initial render or when forced)
   */
  private fullRender(state: RenderState): void {
    console.log('[DEBUG Renderer] fullRender called with:', {
      liveCellsCount: state.liveCells.size,
      width: state.width,
      height: state.height,
      cellSize: this.cellSize,
      canvasSize: `${this.canvas.width}x${this.canvas.height}`
    });
    
    this.clear();
    console.log('[DEBUG Renderer] Canvas cleared');

    // Draw all visible cells (both alive and dead) to show the grid
    // This ensures the grid is visible even when there are no live cells
    const startX = Math.max(0, Math.floor(this.viewportX / this.cellSize));
    const endX = Math.min(state.width, Math.ceil((this.viewportX + this.viewportWidth) / this.cellSize));
    const startY = Math.max(0, Math.floor(this.viewportY / this.cellSize));
    const endY = Math.min(state.height, Math.ceil((this.viewportY + this.viewportHeight) / this.cellSize));

    console.log('[DEBUG Renderer] Drawing cells from', { startX, endX, startY, endY });
    let cellsDrawn = 0;
    
    for (let y = startY; y < endY; y++) {
      for (let x = startX; x < endX; x++) {
        const key = `${x},${y}`;
        const isAlive = state.liveCells.has(key);
        this.drawCell(x, y, isAlive);
        cellsDrawn++;
      }
    }

    console.log('[DEBUG Renderer] Drawn', cellsDrawn, 'cells');
    this.previousLiveCells = new Set(state.liveCells);
    console.log('[DEBUG Renderer] fullRender completed');
  }

  /**
   * Parse cell key to coordinates
   */
  private parseCellKey(key: string): { x: number; y: number } | null {
    const parts = key.split(',');
    if (parts.length !== 2) return null;
    const x = parseInt(parts[0], 10);
    const y = parseInt(parts[1], 10);
    if (isNaN(x) || isNaN(y)) return null;
    return { x, y };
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
    this.updateViewport();
    this.clear();
  }

  /**
   * Get the current cell size
   */
  getCellSize(): number {
    return this.cellSize;
  }
}

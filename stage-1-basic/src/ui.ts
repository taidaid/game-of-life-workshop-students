/**
 * UI controls and event handling for Game of Life
 */

import { GameOfLife } from './game.js';
import { Renderer } from './renderer.js';
import { WebGLRenderer } from './webgl-renderer.js';

export class UIController {
  private game: GameOfLife;
  private canvasRenderer: Renderer;
  private webglRenderer: WebGLRenderer | undefined;
  private useWebGL: boolean = false;
  private animationFrameId: number | null = null;
  private lastUpdateTime: number = 0;
  private isMouseDown: boolean = false;
  private lastCellX: number = -1;
  private lastCellY: number = -1;

  // UI Elements
  private startPauseButton: HTMLButtonElement;
  private resetButton: HTMLButtonElement;
  private clearButton: HTMLButtonElement;
  private speedSlider: HTMLInputElement;
  private speedDisplay: HTMLElement;
  private generationDisplay: HTMLElement;
  private canvas: HTMLCanvasElement;
  private gridToggle: HTMLInputElement;
  private gridSizeInput: HTMLInputElement;
  private gridSizeDisplay: HTMLElement;
  private rendererToggle: HTMLInputElement;

  constructor(game: GameOfLife, canvasRenderer: Renderer, webglRenderer?: WebGLRenderer) {
    this.game = game;
    this.canvasRenderer = canvasRenderer;
    this.webglRenderer = webglRenderer;
    this.canvas = canvasRenderer.getCanvas();

    // Get UI elements (will be set by initialize)
    this.startPauseButton = document.createElement('button');
    this.resetButton = document.createElement('button');
    this.clearButton = document.createElement('button');
    this.speedSlider = document.createElement('input');
    this.speedDisplay = document.createElement('span');
    this.generationDisplay = document.createElement('span');
    this.gridToggle = document.createElement('input');
    this.gridSizeInput = document.createElement('input');
    this.gridSizeDisplay = document.createElement('span');
    this.rendererToggle = document.createElement('input');
  }

  /**
   * Initialize UI elements and event listeners
   */
  initialize(): void {
    this.setupControls();
    this.setupCanvasEvents();
    this.setupWindowResize();
    this.updateUI();
    this.startRenderLoop();
  }

  /**
   * Set up control panel elements
   */
  private setupControls(): void {
    // Start/Pause button
    this.startPauseButton.textContent = 'Start';
    this.startPauseButton.addEventListener('click', () => {
      this.game.toggleRunning();
      this.updateUI();
    });

    // Reset button
    this.resetButton.textContent = 'Reset';
    this.resetButton.addEventListener('click', () => {
      this.game.reset();
      this.updateUI();
      this.render();
    });

    // Clear button
    this.clearButton.textContent = 'Clear';
    this.clearButton.addEventListener('click', () => {
      this.game.clear();
      this.updateUI();
      this.render();
    });

    // Speed slider
    this.speedSlider.type = 'range';
    this.speedSlider.min = '10';
    this.speedSlider.max = '1000';
    this.speedSlider.value = this.game.getConfig().speed.toString();
    this.speedSlider.addEventListener('input', (e) => {
      const speed = parseInt((e.target as HTMLInputElement).value, 10);
      this.game.setSpeed(speed);
      this.updateSpeedDisplay();
    });

    // Grid toggle
    this.gridToggle.type = 'checkbox';
    this.gridToggle.checked = true;
    this.gridToggle.addEventListener('change', () => {
      this.getActiveRenderer().setShowGrid(this.gridToggle.checked);
      this.render();
    });

    // Renderer toggle (only if WebGL is available)
    if (this.webglRenderer) {
      this.rendererToggle.type = 'checkbox';
      this.rendererToggle.checked = false;
      this.rendererToggle.addEventListener('change', () => {
        this.useWebGL = this.rendererToggle.checked;
        this.switchRenderer();
      });
    }

    // Grid size input
    this.gridSizeInput.type = 'number';
    this.gridSizeInput.min = '10';
    this.gridSizeInput.max = '1000';
    this.gridSizeInput.step = '10';
    this.gridSizeInput.value = this.game.getConfig().width.toString();
    this.gridSizeInput.style.width = '80px';
    this.gridSizeInput.addEventListener('change', (e) => {
      const size = parseInt((e.target as HTMLInputElement).value, 10);
      if (size >= 10 && size <= 1000) {
        this.game.resizeGrid(size, size, false); // Clear grid on resize
        this.resizeCanvasToFit(size, size);
        this.updateGridSizeDisplay();
        this.render();
        this.updateUI();
      } else {
        // Reset to current size if invalid
        this.gridSizeInput.value = this.game.getConfig().width.toString();
      }
    });
  }

  /**
   * Set up window resize handler to recalculate cell size
   */
  private setupWindowResize(): void {
    let resizeTimeout: number | null = null;
    window.addEventListener('resize', () => {
      // Debounce resize events
      if (resizeTimeout !== null) {
        clearTimeout(resizeTimeout);
      }
      resizeTimeout = window.setTimeout(() => {
        const config = this.game.getConfig();
        this.resizeCanvasToFit(config.width, config.height);
        this.render();
      }, 250); // Wait 250ms after last resize event
    });
  }

  /**
   * Resize canvas to fit viewport with responsive cell sizing
   */
  private resizeCanvasToFit(gridWidth: number, gridHeight: number): void {
    this.canvasRenderer.resize(gridWidth, gridHeight);
    if (this.webglRenderer) {
      this.webglRenderer.resize(gridWidth, gridHeight);
    }
  }

  // Store event handlers so we can remove them later
  private mouseDownHandler: ((e: MouseEvent) => void) | null = null;
  private mouseMoveHandler: ((e: MouseEvent) => void) | null = null;
  private mouseUpHandler: (() => void) | null = null;
  private mouseLeaveHandler: (() => void) | null = null;
  private touchStartHandler: ((e: TouchEvent) => void) | null = null;
  private touchMoveHandler: ((e: TouchEvent) => void) | null = null;
  private touchEndHandler: ((e: TouchEvent) => void) | null = null;

  /**
   * Remove canvas event listeners
   */
  private removeCanvasEvents(): void {
    if (!this.canvas) return;

    if (this.mouseDownHandler) {
      this.canvas.removeEventListener('mousedown', this.mouseDownHandler);
    }
    if (this.mouseMoveHandler) {
      this.canvas.removeEventListener('mousemove', this.mouseMoveHandler);
    }
    if (this.mouseUpHandler) {
      this.canvas.removeEventListener('mouseup', this.mouseUpHandler);
    }
    if (this.mouseLeaveHandler) {
      this.canvas.removeEventListener('mouseleave', this.mouseLeaveHandler);
    }
    if (this.touchStartHandler) {
      this.canvas.removeEventListener('touchstart', this.touchStartHandler);
    }
    if (this.touchMoveHandler) {
      this.canvas.removeEventListener('touchmove', this.touchMoveHandler);
    }
    if (this.touchEndHandler) {
      this.canvas.removeEventListener('touchend', this.touchEndHandler);
    }

    // Clear handlers
    this.mouseDownHandler = null;
    this.mouseMoveHandler = null;
    this.mouseUpHandler = null;
    this.mouseLeaveHandler = null;
    this.touchStartHandler = null;
    this.touchMoveHandler = null;
    this.touchEndHandler = null;
  }

  /**
   * Set up canvas event listeners for cell interaction
   */
  private setupCanvasEvents(): void {
    // Mouse events for drawing cells
    this.mouseDownHandler = (e) => {
      this.isMouseDown = true;
      this.handleCellClick(e);
    };
    this.canvas.addEventListener('mousedown', this.mouseDownHandler);

    this.mouseMoveHandler = (e) => {
      if (this.isMouseDown) {
        this.handleCellClick(e);
      }
    };
    this.canvas.addEventListener('mousemove', this.mouseMoveHandler);

    this.mouseUpHandler = () => {
      this.isMouseDown = false;
      this.lastCellX = -1;
      this.lastCellY = -1;
    };
    this.canvas.addEventListener('mouseup', this.mouseUpHandler);

    this.mouseLeaveHandler = () => {
      this.isMouseDown = false;
      this.lastCellX = -1;
      this.lastCellY = -1;
    };
    this.canvas.addEventListener('mouseleave', this.mouseLeaveHandler);

    // Touch events for mobile
    this.touchStartHandler = (e) => {
      e.preventDefault();
      this.isMouseDown = true;
      const touch = e.touches[0];
      this.handleCellClick(touch);
    };
    this.canvas.addEventListener('touchstart', this.touchStartHandler);

    this.touchMoveHandler = (e) => {
      e.preventDefault();
      if (this.isMouseDown) {
        const touch = e.touches[0];
        this.handleCellClick(touch);
      }
    };
    this.canvas.addEventListener('touchmove', this.touchMoveHandler);

    this.touchEndHandler = (e) => {
      e.preventDefault();
      this.isMouseDown = false;
      this.lastCellX = -1;
      this.lastCellY = -1;
    };
    this.canvas.addEventListener('touchend', this.touchEndHandler);
  }

  /**
   * Handle cell click/touch interaction
   */
  private handleCellClick(e: MouseEvent | Touch): void {
    const coords = this.getActiveRenderer().canvasToGrid(e.clientX, e.clientY);
    if (!coords) return;

    const { gridX, gridY } = coords;

    // Prevent toggling the same cell multiple times during drag
    if (gridX === this.lastCellX && gridY === this.lastCellY) {
      return;
    }

    this.lastCellX = gridX;
    this.lastCellY = gridY;

    // Toggle cell
    this.game.toggleCell(gridX, gridY);
    this.updateUI();
    this.render();
  }

  /**
   * Update UI elements to reflect current game state
   */
  private updateUI(): void {
    this.startPauseButton.textContent = this.game.isRunning() ? 'Pause' : 'Start';
    this.generationDisplay.textContent = `Generation: ${this.game.getGeneration()}`;
    this.updateSpeedDisplay();
    this.updateGridSizeDisplay();
  }

  /**
   * Update speed display
   */
  private updateSpeedDisplay(): void {
    const speed = this.game.getConfig().speed;
    this.speedDisplay.textContent = `${speed}ms`;
  }

  /**
   * Update grid size display
   */
  private updateGridSizeDisplay(): void {
    const width = this.game.getConfig().width;
    const height = this.game.getConfig().height;
    this.gridSizeDisplay.textContent = `${width}x${height}`;
  }

  /**
   * Start the render and game loop
   */
  private startRenderLoop(): void {
    const loop = (currentTime: number) => {
      //TODO: understand why this line is needed
      // I think it's to ensure that the loop is called again
      // without this, the loop would only be called once
      this.animationFrameId = requestAnimationFrame(loop);

      if (this.game.isRunning()) {
        const elapsed = currentTime - this.lastUpdateTime;
        const speed = this.game.getConfig().speed;

        if (elapsed >= speed) {
          this.game.calculateNextGeneration();
          this.lastUpdateTime = currentTime;
          this.updateUI();
        }
      }

      // Always render (handles cell toggling when paused)
      this.render();
    };

    this.lastUpdateTime = performance.now();
    this.animationFrameId = requestAnimationFrame(loop);
  }

  /**
   * Get the currently active renderer
   */
  private getActiveRenderer(): Renderer | WebGLRenderer {
    return this.useWebGL && this.webglRenderer ? this.webglRenderer : this.canvasRenderer;
  }

  /**
   * Switch between renderers
   */
  private switchRenderer(): void {
    const state = this.game.getState();
    const showGrid = this.gridToggle.checked;

    // Remove event listeners from current canvas
    this.removeCanvasEvents();

    if (this.useWebGL && this.webglRenderer) {
      // Switch to WebGL
      // Make canvas visible first so getBoundingClientRect() works correctly
      this.canvasRenderer.getCanvas().style.display = 'none';
      this.webglRenderer.getCanvas().style.display = 'block';
      
      // Sync cell size and ensure WebGL canvas is properly sized
      const canvasCellSize = this.canvasRenderer.getCellSize();
      this.webglRenderer.setCellSize(canvasCellSize);
      const config = this.game.getConfig();
      this.webglRenderer.resize(config.width, config.height);
      
      this.canvas = this.webglRenderer.getCanvas();
      this.webglRenderer.setShowGrid(showGrid);
      this.webglRenderer.render(state, showGrid);
    } else {
      // Switch to Canvas 2D
      if (this.webglRenderer) {
        this.webglRenderer.getCanvas().style.display = 'none';
      }
      this.canvasRenderer.getCanvas().style.display = 'block';
      this.canvas = this.canvasRenderer.getCanvas();
      this.canvasRenderer.render(state, showGrid);
    }

    // Re-attach event listeners to the new canvas
    this.setupCanvasEvents();
  }

  /**
   * Render using the active renderer
   */
  private render(): void {
    const state = this.game.getState();
    const showGrid = this.gridToggle.checked;
    const renderer = this.getActiveRenderer();
    renderer.render(state, showGrid);
  }

  /**
   * Get UI elements for mounting in the DOM
   */
  getElements(): {
    startPauseButton: HTMLButtonElement;
    resetButton: HTMLButtonElement;
    clearButton: HTMLButtonElement;
    speedSlider: HTMLInputElement;
    speedDisplay: HTMLElement;
    generationDisplay: HTMLElement;
    gridToggle: HTMLInputElement;
    gridSizeInput: HTMLInputElement;
    gridSizeDisplay: HTMLElement;
    rendererToggle: HTMLInputElement;
    canvas: HTMLCanvasElement;
  } {
    return {
      startPauseButton: this.startPauseButton,
      resetButton: this.resetButton,
      clearButton: this.clearButton,
      speedSlider: this.speedSlider,
      speedDisplay: this.speedDisplay,
      generationDisplay: this.generationDisplay,
      gridToggle: this.gridToggle,
      gridSizeInput: this.gridSizeInput,
      gridSizeDisplay: this.gridSizeDisplay,
      rendererToggle: this.rendererToggle,
      canvas: this.canvas,
    };
  }

  /**
   * Cleanup
   */
  destroy(): void {
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
    }
  }
}


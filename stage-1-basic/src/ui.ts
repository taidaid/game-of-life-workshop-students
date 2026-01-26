/**
 * UI controls and event handling for Game of Life
 */

import { GameOfLife } from './game.js';
import { Renderer } from './renderer.js';

export class UIController {
  private game: GameOfLife;
  private renderer: Renderer;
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

  constructor(game: GameOfLife, renderer: Renderer) {
    this.game = game;
    this.renderer = renderer;
    this.canvas = renderer.getCanvas();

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
      this.renderer.render(this.game.getState(), true);
    });

    // Clear button
    this.clearButton.textContent = 'Clear';
    this.clearButton.addEventListener('click', () => {
      this.game.clear();
      this.updateUI();
      this.renderer.render(this.game.getState(), true);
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
    this.renderer.setShowGrid(this.gridToggle.checked);
    this.gridToggle.addEventListener('change', () => {
      this.renderer.setShowGrid(this.gridToggle.checked);
      this.renderer.render(this.game.getState(), true);
    });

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
        this.renderer.render(this.game.getState(), true);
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
        this.renderer.render(this.game.getState(), true);
      }, 250); // Wait 250ms after last resize event
    });
  }

  /**
   * Resize canvas to fit viewport with responsive cell sizing
   */
  private resizeCanvasToFit(gridWidth: number, gridHeight: number): void {
    this.renderer.resize(gridWidth, gridHeight);
  }

  /**
   * Set up canvas event listeners for cell interaction
   */
  private setupCanvasEvents(): void {
    // Mouse events for drawing cells
    this.canvas.addEventListener('mousedown', (e) => {
      this.isMouseDown = true;
      this.handleCellClick(e);
    });

    this.canvas.addEventListener('mousemove', (e) => {
      if (this.isMouseDown) {
        this.handleCellClick(e);
      }
    });

    this.canvas.addEventListener('mouseup', () => {
      this.isMouseDown = false;
      this.lastCellX = -1;
      this.lastCellY = -1;
    });

    this.canvas.addEventListener('mouseleave', () => {
      this.isMouseDown = false;
      this.lastCellX = -1;
      this.lastCellY = -1;
    });

    // Touch events for mobile
    this.canvas.addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.isMouseDown = true;
      const touch = e.touches[0];
      this.handleCellClick(touch);
    });

    this.canvas.addEventListener('touchmove', (e) => {
      e.preventDefault();
      if (this.isMouseDown) {
        const touch = e.touches[0];
        this.handleCellClick(touch);
      }
    });

    this.canvas.addEventListener('touchend', (e) => {
      e.preventDefault();
      this.isMouseDown = false;
      this.lastCellX = -1;
      this.lastCellY = -1;
    });
  }

  /**
   * Handle cell click/touch interaction
   */
  private handleCellClick(e: MouseEvent | Touch): void {
    const coords = this.renderer.canvasToGrid(e.clientX, e.clientY);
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
    this.renderer.render(this.game.getState(), false);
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
      // Use incremental render (false) for better performance
      this.renderer.render(this.game.getState(), false);
    };

    this.lastUpdateTime = performance.now();
    this.animationFrameId = requestAnimationFrame(loop);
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


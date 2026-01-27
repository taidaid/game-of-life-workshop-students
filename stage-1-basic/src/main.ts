/**
 * Main application entry point for Stage 1
 * Initializes the game, renderer, and UI
 * Includes optional WebGL renderer for GPU-accelerated rendering
 */

import { GameOfLife } from './game.js';
import { Renderer } from './renderer.js';
import { WebGLRenderer } from './webgl-renderer.js';
import { UIController } from './ui.js';
import { DEFAULT_GRID_WIDTH, DEFAULT_GRID_HEIGHT, DEFAULT_CELL_SIZE } from '../../shared/constants.js';

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  // Get canvas element container
  const canvasContainer = document.getElementById('gameCanvas')?.parentElement;
  const canvasElement = document.getElementById('gameCanvas') as HTMLCanvasElement;
  if (!canvasElement) {
    throw new Error('Canvas element with id "gameCanvas" not found');
  }

  // Create game instance
  const game = new GameOfLife({
    width: DEFAULT_GRID_WIDTH,
    height: DEFAULT_GRID_HEIGHT,
    cellSize: DEFAULT_CELL_SIZE,
    speed: 100,
  });

  // Create Canvas 2D renderer (use the original canvas)
  const canvasRenderer = new Renderer(canvasElement, DEFAULT_CELL_SIZE);
  canvasRenderer.resize(DEFAULT_GRID_WIDTH, DEFAULT_GRID_HEIGHT);

  // Try to create WebGL renderer on a separate canvas
  // Note: A canvas can only have one context type (2D or WebGL), so we need separate canvases
  let webglRenderer: WebGLRenderer | undefined;
  let webglCanvas: HTMLCanvasElement | undefined;
  
  if (canvasContainer) {
    try {
      // Create a separate canvas for WebGL (initially hidden)
      webglCanvas = document.createElement('canvas');
      webglCanvas.id = 'gameCanvasWebGL';
      webglCanvas.style.display = 'none';
      webglCanvas.style.width = canvasElement.style.width;
      webglCanvas.style.height = canvasElement.style.height;
      
      // Apply the same styling as the original canvas for consistent positioning
      webglCanvas.style.margin = '0 auto';
      webglCanvas.style.border = '2px solid #ddd';
      webglCanvas.style.borderRadius = '8px';
      webglCanvas.style.cursor = 'crosshair';
      webglCanvas.style.background = '#fff';
      
      canvasContainer.appendChild(webglCanvas);
      
      webglRenderer = new WebGLRenderer(webglCanvas, DEFAULT_CELL_SIZE);
      webglRenderer.resize(DEFAULT_GRID_WIDTH, DEFAULT_GRID_HEIGHT);
    } catch (error) {
      console.warn('WebGL renderer not available:', error);
      if (webglCanvas && webglCanvas.parentElement) {
        webglCanvas.parentElement.removeChild(webglCanvas);
      }
      webglRenderer = undefined;
      webglCanvas = undefined;
    }
  }

  // Create UI controller
  const ui = new UIController(game, canvasRenderer, webglRenderer);
  ui.initialize();

  // Mount UI elements
  const elements = ui.getElements();
  const controlsPanel = document.getElementById('controls');
  const infoPanel = document.getElementById('info');

  if (controlsPanel) {
    controlsPanel.appendChild(elements.startPauseButton);
    controlsPanel.appendChild(elements.resetButton);
    controlsPanel.appendChild(elements.clearButton);

    const speedContainer = document.createElement('div');
    speedContainer.style.display = 'flex';
    speedContainer.style.alignItems = 'center';
    speedContainer.style.gap = '10px';
    speedContainer.appendChild(document.createTextNode('Speed:'));
    speedContainer.appendChild(elements.speedSlider);
    speedContainer.appendChild(elements.speedDisplay);
    controlsPanel.appendChild(speedContainer);

    const gridContainer = document.createElement('div');
    gridContainer.style.display = 'flex';
    gridContainer.style.alignItems = 'center';
    gridContainer.style.gap = '10px';
    gridContainer.appendChild(elements.gridToggle);
    gridContainer.appendChild(document.createTextNode('Show Grid'));
    controlsPanel.appendChild(gridContainer);

    const gridSizeContainer = document.createElement('div');
    gridSizeContainer.style.display = 'flex';
    gridSizeContainer.style.alignItems = 'center';
    gridSizeContainer.style.gap = '10px';
    gridSizeContainer.appendChild(document.createTextNode('Grid Size:'));
    gridSizeContainer.appendChild(elements.gridSizeInput);
    gridSizeContainer.appendChild(elements.gridSizeDisplay);
    controlsPanel.appendChild(gridSizeContainer);

    // Renderer toggle (only if WebGL is available)
    if (webglRenderer) {
      const rendererContainer = document.createElement('div');
      rendererContainer.style.display = 'flex';
      rendererContainer.style.alignItems = 'center';
      rendererContainer.style.gap = '10px';
      rendererContainer.appendChild(elements.rendererToggle);
      rendererContainer.appendChild(document.createTextNode('Use WebGL'));
      controlsPanel.appendChild(rendererContainer);
    }
  }

  if (infoPanel) {
    infoPanel.appendChild(elements.generationDisplay);
  }

  // Initial render
  canvasRenderer.render(game.getState(), true);

  // Add some example patterns (optional)
  setupExamplePatterns(game, canvasRenderer, ui);
});

/**
 * Set up example pattern buttons for quick testing
 */
function setupExamplePatterns(
  game: GameOfLife,
  canvasRenderer: Renderer,
  ui: UIController
): void {
  const patternsPanel = document.getElementById('patterns');
  if (!patternsPanel) return;

  // Helper to render after pattern is set
  const renderPattern = () => {
    const state = game.getState();
    const showGrid = ui.getElements().gridToggle.checked;
    // Use the canvas renderer directly for pattern setup (UI will handle switching)
    canvasRenderer.render(state, showGrid);
    // Access private method for UI update
    (ui as any)['updateUI']();
  };

  // Glider pattern
  const gliderButton = document.createElement('button');
  gliderButton.textContent = 'Glider';
  gliderButton.addEventListener('click', () => {
    game.reset();
    game.setPattern(
      [
        [false, true, false],
        [false, false, true],
        [true, true, true],
      ],
      10,
      10
    );
    renderPattern();
  });

  // Blinker pattern
  const blinkerButton = document.createElement('button');
  blinkerButton.textContent = 'Blinker';
  blinkerButton.addEventListener('click', () => {
    game.reset();
    game.setPattern([[true, true, true]], 10, 10);
    renderPattern();
  });

  // Block pattern
  const blockButton = document.createElement('button');
  blockButton.textContent = 'Block';
  blockButton.addEventListener('click', () => {
    game.reset();
    game.setPattern(
      [
        [true, true],
        [true, true],
      ],
      10,
      10
    );
    renderPattern();
  });

  patternsPanel.appendChild(gliderButton);
  patternsPanel.appendChild(blinkerButton);
  patternsPanel.appendChild(blockButton);
}


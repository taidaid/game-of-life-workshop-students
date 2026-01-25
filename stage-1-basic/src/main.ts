/**
 * Main application entry point for Stage 1
 * Initializes the game, renderer, and UI
 */

import { GameOfLife } from './game.js';
import { Renderer } from './renderer.js';
import { UIController } from './ui.js';
import { DEFAULT_GRID_WIDTH, DEFAULT_GRID_HEIGHT, DEFAULT_CELL_SIZE } from '../../shared/constants.js';

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  // Get canvas element
  const canvas = document.getElementById('gameCanvas') as HTMLCanvasElement;
  if (!canvas) {
    throw new Error('Canvas element with id "gameCanvas" not found');
  }

  // Create game instance
  const game = new GameOfLife({
    width: DEFAULT_GRID_WIDTH,
    height: DEFAULT_GRID_HEIGHT,
    cellSize: DEFAULT_CELL_SIZE,
    speed: 100,
  });

  // Create renderer
  const renderer = new Renderer(canvas, DEFAULT_CELL_SIZE);
  renderer.resize(DEFAULT_GRID_WIDTH, DEFAULT_GRID_HEIGHT);

  // Create UI controller
  const ui = new UIController(game, renderer);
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
  }

  if (infoPanel) {
    infoPanel.appendChild(elements.generationDisplay);
  }

  // Initial render
  renderer.render(game.getState(), true);

  // Add some example patterns (optional)
  setupExamplePatterns(game, renderer, ui);
});

/**
 * Set up example pattern buttons for quick testing
 */
function setupExamplePatterns(
  game: GameOfLife,
  renderer: Renderer,
  ui: UIController
): void {
  const patternsPanel = document.getElementById('patterns');
  if (!patternsPanel) return;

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
    renderer.render(game.getState(), ui.getElements().gridToggle.checked);
    ui['updateUI']();
  });

  // Blinker pattern
  const blinkerButton = document.createElement('button');
  blinkerButton.textContent = 'Blinker';
  blinkerButton.addEventListener('click', () => {
    game.reset();
    game.setPattern([[true, true, true]], 10, 10);
    renderer.render(game.getState(), ui.getElements().gridToggle.checked);
    ui['updateUI']();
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
    renderer.render(game.getState(), ui.getElements().gridToggle.checked);
    ui['updateUI']();
  });

  patternsPanel.appendChild(gliderButton);
  patternsPanel.appendChild(blinkerButton);
  patternsPanel.appendChild(blockButton);
}


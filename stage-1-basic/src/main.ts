/**
 * Main application entry point for Stage 1
 * Initializes the game, renderer, and UI
 * Includes optional Web Worker support for performance
 */

import { GameOfLife } from './game.js';
import { Renderer } from './renderer.js';
import { UIController } from './ui.js';
import { WorkerManager } from './worker-manager.js';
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

  // Create worker manager
  const workerManager = new WorkerManager();
  // Default to false - user must opt-in via UI toggle
  // This allows users to compare performance with/without workers
  let useWorkers = false;
  let pendingWorkerCalculation: Promise<void> | null = null;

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

  // Add worker toggle to UI
  const workerToggle = document.createElement('input');
  workerToggle.type = 'checkbox';
  workerToggle.id = 'useWorker';
  workerToggle.checked = false;
  workerToggle.disabled = !workerManager.isAvailable();

  const workerLabel = document.createElement('label');
  workerLabel.htmlFor = 'useWorker';
  workerLabel.textContent = workerManager.isAvailable() 
    ? 'Use Web Worker' 
    : 'Use Web Worker (not available)';
  if (!workerManager.isAvailable()) {
    workerLabel.style.color = '#999';
    workerLabel.style.cursor = 'not-allowed';
  }

  const workerContainer = document.createElement('div');
  workerContainer.style.display = 'flex';
  workerContainer.style.alignItems = 'center';
  workerContainer.style.gap = '10px';
  workerContainer.appendChild(workerToggle);
  workerContainer.appendChild(workerLabel);

  if (controlsPanel) {
    controlsPanel.appendChild(workerContainer);
  }

  // Worker toggle handler
  workerToggle.addEventListener('change', () => {
    useWorkers = workerToggle.checked && workerManager.isAvailable();
    // Cancel any pending worker calculation
    pendingWorkerCalculation = null;
    
    // Log the change for debugging
    console.log(`Web Workers ${useWorkers ? 'enabled' : 'disabled'}`);
  });

  // Game loop with optional worker support
  let lastUpdateTime = performance.now();
  const gameLoop = () => {
    requestAnimationFrame(gameLoop);

    if (game.isRunning()) {
      const currentTime = performance.now();
      const elapsed = currentTime - lastUpdateTime;
      const speed = game.getConfig().speed;

      if (elapsed >= speed) {
        // Check if we're waiting for a worker calculation
        if (pendingWorkerCalculation) {
          // Still waiting for async worker calculation, skip this frame
        } else if (useWorkers && workerManager.isAvailable()) {
          // Use worker for async calculation
          const state = game.getState();
          
          pendingWorkerCalculation = workerManager
            .calculateNextGeneration(state)
            .then((result) => {
              // Update game state with worker result
              game.updateStateFromWorker(result.grid);
              
              lastUpdateTime = performance.now();
              ui['updateUI']();
              pendingWorkerCalculation = null;
            })
            .catch((error) => {
              console.error('Worker calculation failed, falling back to sync:', error);
              // Fallback to synchronous calculation
              game.calculateNextGeneration();
              
              lastUpdateTime = performance.now();
              ui['updateUI']();
              pendingWorkerCalculation = null;
            });
        } else {
          // Synchronous calculation (fallback or workers disabled)
          game.calculateNextGeneration();
          lastUpdateTime = currentTime;
          ui['updateUI']();
        }
      }
    }

    // Render
    renderer.render(game.getState(), ui.getElements().gridToggle.checked);
  };

  // Initial render
  renderer.render(game.getState(), true);

  // Start game loop
  requestAnimationFrame(gameLoop);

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


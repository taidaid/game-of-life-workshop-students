/**
 * Main application entry point for Stage 3
 * Local-first functionality with Automerge
 * 
 * LOCAL-FIRST PRINCIPLES:
 * =======================
 * 1. Offline-First: Works completely without internet connection
 * 2. Instant Updates: Changes happen immediately, no waiting for server
 * 3. Data Ownership: User's data stays on their device (IndexedDB)
 * 4. Seamless Sync: Changes merge automatically when online
 * 
 * AUTOMERGE CONCEPTS:
 * ===================
 * - CRDT (Conflict-Free Replicated Data Type): Automatically merges concurrent changes
 * - Repository: Manages multiple Automerge documents
 * - Document: A CRDT that can be edited and synced
 * - Handle: A reference to a document that emits change events
 * - IndexedDB Storage: Browser database for persistent storage
 * 
 * SYNC STRATEGY:
 * ==============
 * When game is RUNNING:
 *   - Before calculating each generation, sync FROM Automerge to get latest state
 *   - Calculate next generation from the synced state
 *   - Sync TO Automerge after each generation to share with other devices
 *   - This ensures all devices evolve from the same state, preventing desync
 *   - Generation conflicts are resolved by taking maximum (preserves progress)
 * 
 * When game is NOT RUNNING:
 *   - Full bidirectional sync (local ↔ Automerge)
 *   - User actions (cell toggles, config changes) sync immediately
 *   - Changes from other devices sync in real-time
 */

console.log('[DEBUG] main.ts script loaded');

import { OptimizedGameOfLife } from './game.js';
import { OptimizedRenderer } from './renderer.js';
import { DEFAULT_GRID_WIDTH, DEFAULT_GRID_HEIGHT, DEFAULT_CELL_SIZE } from '../../shared/constants.js';
import { AutomergeGameAdapter } from './automerge-adapter.js';
import type { OptimizedGameState, OptimizedGameConfig } from './game.js';

console.log('[DEBUG] Imports completed');

// Initialize when DOM is ready
// We check document.readyState because the script might load after DOM is already ready
if (document.readyState === 'loading') {
  console.log('[DEBUG] Document still loading, waiting for DOMContentLoaded');
  document.addEventListener('DOMContentLoaded', async () => {
    console.log('[DEBUG] DOMContentLoaded fired');
    await initializeApp();
  });
} else {
  console.log('[DEBUG] Document already ready, initializing immediately');
  initializeApp();
}

/**
 * Main initialization function
 * Sets up Automerge, game engine, renderer, and UI
 */
async function initializeApp() {
  console.log('[DEBUG] initializeApp() called');
  
  // Get canvas element
  const canvas = document.getElementById('gameCanvas') as HTMLCanvasElement;
  if (!canvas) {
    throw new Error('Canvas element with id "gameCanvas" not found');
  }
  console.log('[DEBUG] Canvas element found:', canvas.width, 'x', canvas.height);

  // ============================================================================
  // STEP 1: Initialize Automerge Repository
  // ============================================================================
  // The repository manages Automerge documents and handles storage/sync
  // IndexedDBStorageAdapter persists documents to browser's IndexedDB
  // This means data survives page reloads and works offline
  console.log('[DEBUG] Initializing Automerge adapter...');
  const automergeAdapter = new AutomergeGameAdapter();
  await automergeAdapter.initRepository();
  console.log('[DEBUG] Automerge repository initialized');
  
  // ============================================================================
  // STEP 2: Load or Create Game Document
  // ============================================================================
  // Documents can be loaded by:
  // 1. URL parameter: ?docId=xxx (for sharing/collaboration)
  // 2. Document identifier: "default" (stored in localStorage)
  // 
  // If a docId URL parameter is present, load that document directly.
  // Otherwise, use the default identifier.
  const urlParams = new URLSearchParams(window.location.search);
  const docIdParam = urlParams.get('docId');
  
  if (docIdParam) {
    console.log('[DEBUG] Loading document from URL parameter:', docIdParam);
    await automergeAdapter.loadGameDocumentById(docIdParam);
    // Update URL to include docId for sharing
    const newUrl = new URL(window.location.href);
    newUrl.searchParams.set('docId', docIdParam);
    window.history.replaceState({}, '', newUrl.toString());
  } else {
    console.log('[DEBUG] Loading default document');
    await automergeAdapter.loadGameDocument('default');
    // After loading, update URL with the document ID for sharing
    const docId = automergeAdapter.getDocumentId();
    if (docId) {
      const newUrl = new URL(window.location.href);
      newUrl.searchParams.set('docId', docId);
      window.history.replaceState({}, '', newUrl.toString());
    }
  }
  console.log('[DEBUG] Game document loaded');

  // ============================================================================
  // STEP 3: Track Local Game State
  // ============================================================================
  // Note: We now check state.isRunning from Automerge instead of a local flag
  // This ensures all devices stay synchronized when the game is running

  // ============================================================================
  // STEP 4: Create Game Engine
  // ============================================================================
  // Game engine manages the actual game logic (cell states, generations, etc.)
  // Initial state will be synced from Automerge document
  console.log('[DEBUG] Creating game instance with defaults:', {
    width: DEFAULT_GRID_WIDTH,
    height: DEFAULT_GRID_HEIGHT,
    cellSize: DEFAULT_CELL_SIZE
  });
  const game: OptimizedGameOfLife = new OptimizedGameOfLife({
    width: DEFAULT_GRID_WIDTH,
    height: DEFAULT_GRID_HEIGHT,
    cellSize: DEFAULT_CELL_SIZE,
    speed: 100,
  });
  const defaultGameState = game.getState();
  console.log('[DEBUG] Initial game state:', {
    liveCellsCount: defaultGameState.liveCells.size,
    width: defaultGameState.width,
    height: defaultGameState.height,
    generation: defaultGameState.generation
  });

  // ============================================================================
  // STEP 5: Create Renderer
  // ============================================================================
  // Renderer draws the game state to the canvas
  console.log('[DEBUG] Creating renderer...');
  const renderer: OptimizedRenderer = new OptimizedRenderer(canvas, DEFAULT_CELL_SIZE);
  renderer.resize(DEFAULT_GRID_WIDTH, DEFAULT_GRID_HEIGHT);
  console.log('[DEBUG] Renderer created and resized. Canvas size:', canvas.width, 'x', canvas.height);
  
  // Initial render to show the grid (even if empty)
  console.log('[DEBUG] Performing very initial render with default state');
  renderer.render(
    {
      liveCells: defaultGameState.liveCells,
      width: defaultGameState.width,
      height: defaultGameState.height,
    },
    true  // forceFullRender = true to draw entire grid
  );
  console.log('[DEBUG] Very initial render completed');

  // Declare updateUI function early so it can be referenced in syncFromAutomerge
  let updateUI: (() => void) | null = null;

  // ============================================================================
  // STEP 6: Set Up Automerge Sync Callback
  // ============================================================================
  // This function is called whenever the Automerge document changes
  // It syncs the document state to our game engine
  // 
  // IMPORTANT: When game is running, we IGNORE these syncs to prevent
  // Automerge from overwriting our independently evolving game state
  const syncFromAutomerge = (state: OptimizedGameState, config: OptimizedGameConfig) => {
    console.log('[DEBUG] syncFromAutomerge called with state:', {
      liveCellsCount: state.liveCells.size,
      width: state.width,
      height: state.height,
      generation: state.generation,
      isRunning: state.isRunning,
      config,
      localGameRunning: game.isRunning()
    });
    
    // ========================================================================
    // CRITICAL: Check Synced Running State, Not Local Flag
    // ========================================================================
    // We check state.isRunning (from Automerge) instead of a local flag.
    // This ensures all devices stay synchronized:
    // - If ANY device starts the game, all devices see isRunning=true
    // - All devices sync state to stay in sync
    // - When game is running, we still sync FROM Automerge to get updates from other devices
    // 
    // However, we need to be careful: if the local game is running and we receive
    // a sync, we should only sync if the generation is newer or equal to avoid
    // overwriting our own progress with stale data.
    const localIsRunning = game.isRunning();
    const remoteIsRunning = state.isRunning;
    
    // If remote says game is running but local doesn't, sync to start local game
    if (remoteIsRunning && !localIsRunning) {
      console.log('[DEBUG] Remote game is running, syncing state and starting local game');
      game.setState(state, config);
      game.start(); // Start the local game to match remote
      return;
    }
    
    // If both are running, sync only if remote generation is >= local generation
    // This prevents overwriting newer local state with older remote state
    if (remoteIsRunning && localIsRunning) {
      const localGeneration = game.getGeneration();
      const remoteGeneration = state.generation;
      
      if (remoteGeneration >= localGeneration) {
        console.log('[DEBUG] Both running, remote gen >= local, syncing state');
        // Sync state but keep local running state
        game.setState({
          liveCells: state.liveCells,
          generation: state.generation,
          width: state.width,
          height: state.height
        }, config);
      } else {
        console.log('[DEBUG] Both running, local gen > remote, ignoring sync to preserve local progress');
        // Only update config if changed
        const currentConfig = game.getConfig();
        if (config.width !== currentConfig.width || 
            config.height !== currentConfig.height ||
            config.cellSize !== currentConfig.cellSize ||
            config.speed !== currentConfig.speed) {
          console.log('[DEBUG] Config changed, updating config only');
          game.setState({}, config);
        }
        return;
      }
      return;
    }
    
    // ========================================================================
    // Full Sync When Game is Not Running
    // ========================================================================
    // When game is paused, we allow full bidirectional sync
    // This means:
    // - User actions sync immediately (cell toggles, config changes)
    // - Changes from other devices sync in real-time
    // - We can load saved game states
    console.log('[DEBUG] Full sync (game not running)');
    game.setState(state, config);
  };

  // Set up the callback - this will be called whenever Automerge document changes
  console.log('[DEBUG] Setting up Automerge change listener');
  automergeAdapter.onStateChange(syncFromAutomerge);

  // ============================================================================
  // STEP 7: Initial Sync from Automerge
  // ============================================================================
  // Load the initial state from Automerge document
  // This will populate the game with any previously saved state
  console.log('[DEBUG] Calling initial syncFromAutomerge...');
  automergeAdapter.syncFromAutomerge();
  
  // Wait a bit for the sync to complete and document to be ready
  console.log('[DEBUG] Waiting 150ms for sync...');
  await new Promise((resolve) => setTimeout(resolve, 150));
  
  // Ensure initial render happens after sync
  // This ensures the canvas is rendered even if Automerge document is empty
  const initialState = game.getState();
  console.log('[DEBUG] After wait, game state:', {
    liveCellsCount: initialState.liveCells.size,
    width: initialState.width,
    height: initialState.height
  });
  
  if (renderer) {
    console.log('[DEBUG] Performing initial render...');
    renderer.render(
      {
        liveCells: initialState.liveCells,
        width: initialState.width,
        height: initialState.height,
      },
      true  // forceFullRender = true
    );
    console.log('[DEBUG] Initial render completed');
  } else {
    console.error('[DEBUG] ERROR: Renderer is null during initial render!');
  }

  // ============================================================================
  // STEP 8: Game Loop
  // ============================================================================
  // The game loop runs continuously, checking if the game should evolve
  // When a generation is calculated, we sync the new state TO Automerge
  let lastUpdateTime = performance.now();

  /**
   * Main game loop - runs every frame via requestAnimationFrame
   * Checks if enough time has passed, then calculates next generation
   */
  function gameLoop(currentTime: number): void {
    requestAnimationFrame(gameLoop);

    // Check if game is running
    if (game.isRunning()) {
      const elapsed = currentTime - lastUpdateTime;
      const speed = game.getConfig().speed;

      // If enough time has passed, calculate next generation
      if (elapsed >= speed) {
        // ====================================================================
        // Sync FROM Automerge Before Calculating Next Generation
        // ====================================================================
        // This ensures we're working from the latest state from all devices
        // This prevents desync by ensuring all devices evolve from the same state
        automergeAdapter.syncFromAutomerge();
        
        // Calculate next generation locally
        game.calculateNextGeneration();
        lastUpdateTime = currentTime;

        // ====================================================================
        // Sync TO Automerge After Each Generation
        // ====================================================================
        // We sync the new state TO Automerge (one-way: local → Automerge)
        // This persists the evolution to IndexedDB and shares with other devices
        const currentState = game.getState();
        automergeAdapter.syncToAutomerge(currentState, game.getConfig());

        // Update UI to show new generation count
        if (updateUI) {
          updateUI();
        }
      }
    }

    // Render the current state every frame
    // This ensures smooth animation and responsiveness
    const state = game.getState();
    renderer.render(
      {
        liveCells: state.liveCells,
        width: state.width,
        height: state.height,
      },
      false  // Incremental render (only changed cells)
    );
  }

  // ============================================================================
  // STEP 9: UI Setup
  // ============================================================================
  // Set up all the UI controls and event handlers
  const startPauseButton = document.getElementById('startPause') as HTMLButtonElement;
  const resetButton = document.getElementById('reset') as HTMLButtonElement;
  const clearButton = document.getElementById('clear') as HTMLButtonElement;
  const saveButton = document.getElementById('save') as HTMLButtonElement;
  const loadButton = document.getElementById('load') as HTMLButtonElement;
  const speedSlider = document.getElementById('speed') as HTMLInputElement;
  const speedDisplay = document.getElementById('speedDisplay') as HTMLElement;
  const generationDisplay = document.getElementById('generation') as HTMLElement;
  const gridToggle = document.getElementById('showGrid') as HTMLInputElement;

  // Create grid size controls dynamically
  const controlsPanel = document.getElementById('controls');
  const gridSizeInput = document.createElement('input');
  gridSizeInput.type = 'number';
  gridSizeInput.min = '10';
  gridSizeInput.max = '1000';
  gridSizeInput.step = '10';
  gridSizeInput.value = game.getConfig().width.toString();
  gridSizeInput.style.width = '80px';

  const gridSizeDisplay = document.createElement('span');

  const gridSizeContainer = document.createElement('div');
  gridSizeContainer.style.display = 'flex';
  gridSizeContainer.style.alignItems = 'center';
  gridSizeContainer.style.gap = '10px';
  gridSizeContainer.appendChild(document.createTextNode('Grid Size:'));
  gridSizeContainer.appendChild(gridSizeInput);
  gridSizeContainer.appendChild(gridSizeDisplay);

  if (controlsPanel) {
    controlsPanel.appendChild(gridSizeContainer);
  }

  // ============================================================================
  // Document Sharing UI
  // ============================================================================
  // Add UI for sharing documents across devices
  const docIdContainer = document.createElement('div');
  docIdContainer.style.display = 'flex';
  docIdContainer.style.alignItems = 'center';
  docIdContainer.style.gap = '10px';
  docIdContainer.style.flexWrap = 'wrap';
  docIdContainer.style.marginTop = '10px';
  docIdContainer.style.padding = '10px';
  docIdContainer.style.background = '#e8f4f8';
  docIdContainer.style.borderRadius = '6px';
  docIdContainer.style.fontSize = '14px';

  const docIdLabel = document.createElement('span');
  docIdLabel.textContent = 'Document ID:';
  docIdLabel.style.fontWeight = '600';
  docIdLabel.style.color = '#333';

  const docIdDisplay = document.createElement('code');
  docIdDisplay.id = 'docIdDisplay';
  docIdDisplay.style.background = '#fff';
  docIdDisplay.style.padding = '4px 8px';
  docIdDisplay.style.borderRadius = '4px';
  docIdDisplay.style.fontSize = '12px';
  docIdDisplay.style.fontFamily = 'monospace';
  docIdDisplay.style.color = '#667eea';
  docIdDisplay.style.maxWidth = '200px';
  docIdDisplay.style.overflow = 'hidden';
  docIdDisplay.style.textOverflow = 'ellipsis';
  docIdDisplay.style.whiteSpace = 'nowrap';
  docIdDisplay.title = 'Click to copy';

  const copyDocIdButton = document.createElement('button');
  copyDocIdButton.textContent = 'Copy URL';
  copyDocIdButton.className = 'secondary';
  copyDocIdButton.style.fontSize = '14px';
  copyDocIdButton.style.padding = '6px 12px';

  const loadDocIdInput = document.createElement('input');
  loadDocIdInput.type = 'text';
  loadDocIdInput.placeholder = 'Enter document ID to join...';
  loadDocIdInput.style.padding = '6px 10px';
  loadDocIdInput.style.border = '1px solid #ddd';
  loadDocIdInput.style.borderRadius = '4px';
  loadDocIdInput.style.fontSize = '14px';
  loadDocIdInput.style.width = '200px';

  const loadDocIdButton = document.createElement('button');
  loadDocIdButton.textContent = 'Join Document';
  loadDocIdButton.className = 'secondary';
  loadDocIdButton.style.fontSize = '14px';
  loadDocIdButton.style.padding = '6px 12px';

  // Update document ID display
  function updateDocIdDisplay() {
    const docId = automergeAdapter.getDocumentId();
    if (docId) {
      docIdDisplay.textContent = docId.substring(0, 20) + '...';
      docIdDisplay.title = docId;
    } else {
      docIdDisplay.textContent = 'Not loaded';
    }
  }

  // Copy current URL (which includes docId parameter) to clipboard
  copyDocIdButton.addEventListener('click', async () => {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      const originalText = copyDocIdButton.textContent || 'Copy URL';
      copyDocIdButton.textContent = 'Copied!';
      setTimeout(() => {
        copyDocIdButton.textContent = originalText;
      }, 2000);
    } catch (error) {
      console.error('Failed to copy URL:', error);
      alert('Failed to copy URL. Please copy it manually:\n' + url);
    }
  });

  // Load document by ID
  loadDocIdButton.addEventListener('click', async () => {
    const docId = loadDocIdInput.value.trim();
    if (!docId) {
      alert('Please enter a document ID');
      return;
    }

    try {
      // Stop game if running so we can sync
      if (game.isRunning()) {
        game.toggleRunning();
        automergeAdapter.setRunning(false);
      }

      await automergeAdapter.loadGameDocumentById(docId);
      
      // Update URL with the new document ID
      const newUrl = new URL(window.location.href);
      newUrl.searchParams.set('docId', docId);
      window.history.pushState({}, '', newUrl.toString());
      
      // Update display
      updateDocIdDisplay();
      loadDocIdInput.value = '';
      
      // Sync the loaded document
      automergeAdapter.syncFromAutomerge();
      
      // Update UI
      if (updateUI) {
        updateUI();
      }
      
      // Render the loaded state
      const state = game.getState();
      renderer.render(
        {
          liveCells: state.liveCells,
          width: state.width,
          height: state.height,
        },
        true  // Force full render
      );

      alert('Document loaded successfully!');
    } catch (error) {
      console.error('Failed to load document:', error);
      alert('Failed to load document. Please check the document ID and try again.');
    }
  });

  // Allow Enter key to trigger load
  loadDocIdInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
      loadDocIdButton.click();
    }
  });

  // Allow clicking on docIdDisplay to copy
  docIdDisplay.style.cursor = 'pointer';
  docIdDisplay.addEventListener('click', async () => {
    const docId = automergeAdapter.getDocumentId();
    if (docId) {
      try {
        await navigator.clipboard.writeText(docId);
        const originalText = docIdDisplay.textContent;
        docIdDisplay.textContent = 'Copied!';
        setTimeout(() => {
          updateDocIdDisplay();
        }, 2000);
      } catch (error) {
        console.error('Failed to copy document ID:', error);
      }
    }
  });

  docIdContainer.appendChild(docIdLabel);
  docIdContainer.appendChild(docIdDisplay);
  docIdContainer.appendChild(copyDocIdButton);
  docIdContainer.appendChild(document.createTextNode(' | '));
  docIdContainer.appendChild(loadDocIdInput);
  docIdContainer.appendChild(loadDocIdButton);

  if (controlsPanel) {
    controlsPanel.appendChild(docIdContainer);
  }

  // Initialize document ID display
  updateDocIdDisplay();

  /**
   * Update UI elements to reflect current game state
   */
  updateUI = function updateUI(): void {
    startPauseButton.textContent = game.isRunning() ? 'Pause' : 'Start';
    generationDisplay.textContent = `Generation: ${game.getGeneration()}`;
    const speed = game.getConfig().speed;
    speedDisplay.textContent = `${speed}ms`;
    const config = game.getConfig();
    gridSizeDisplay.textContent = `${config.width}x${config.height}`;
    // Update document ID display
    updateDocIdDisplay();
  };

  function resizeCanvasToFit(gridWidth: number, gridHeight: number): void {
    renderer.resize(gridWidth, gridHeight);
  }

  // Window resize handler - recalculates canvas size when window is resized
  let resizeTimeout: ReturnType<typeof setTimeout> | null = null;
  globalThis.addEventListener('resize', () => {
    if (resizeTimeout !== null) {
      clearTimeout(resizeTimeout);
    }
    resizeTimeout = setTimeout(() => {
      const config = game.getConfig();
      resizeCanvasToFit(config.width, config.height);
      const state = game.getState();
      renderer.render(
        {
          liveCells: state.liveCells,
          width: state.width,
          height: state.height,
        },
        true  // Force full render after resize
      );
    }, 250);
  });

  // ============================================================================
  // UI Event Handlers
  // ============================================================================

  // Grid size change handler
  gridSizeInput.addEventListener('change', (e) => {
    const size = Number.parseInt((e.target as HTMLInputElement).value, 10);
    if (size >= 10 && size <= 1000) {
      game.resizeGrid(size, size, false); // Clear grid on resize
      resizeCanvasToFit(size, size);

      // Sync config change to Automerge
      // This persists the grid size change
      automergeAdapter.updateConfig({ width: size, height: size });

      updateUI();
      const state = game.getState();
      renderer.render(
        {
          liveCells: state.liveCells,
          width: state.width,
          height: state.height,
        },
        true  // Force full render after resize
      );
    } else {
      // Reset to current size if invalid
      gridSizeInput.value = game.getConfig().width.toString();
    }
  });

  // Start/Pause button handler
  startPauseButton.addEventListener('click', () => {
    // Toggle game running state
    game.toggleRunning();

    // Sync running state to Automerge
    // This allows other devices to see if the game is running
    automergeAdapter.setRunning(game.isRunning());

    updateUI();
  });

  // Reset button handler
  resetButton.addEventListener('click', () => {
    // Reset in Automerge - this will trigger syncFromAutomerge
    // which will reset the game state
    automergeAdapter.reset();

    updateUI();
    renderer.clear();
  });

  // Clear button handler
  clearButton.addEventListener('click', () => {
    // Clear cells in Automerge - this will trigger syncFromAutomerge
    // which will clear the game state
    automergeAdapter.clearCells();

    updateUI();
    renderer.clear();
  });

  // Save button handler
  // Automerge automatically persists to IndexedDB, but we can export as backup
  saveButton.addEventListener('click', async () => {
    try {
      // Export document as JSON for backup
      const exported = automergeAdapter.exportDocument();
      if (exported) {
        // Create download link
        const blob = new Blob([exported], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `game-of-life-${Date.now()}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);

        alert('Game state exported successfully!');
      } else {
        alert('Save functionality is automatic - your game is already saved!');
      }
    } catch (error) {
      console.error('Save error:', error);
      alert('Error saving game state');
    }
  });

  // Load button handler
  // Import a previously exported game state
  loadButton.addEventListener('click', async () => {
    try {
      // Create file input for user to select JSON file
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'application/json';
      input.onchange = async (e) => {
        const file = (e.target as HTMLInputElement).files?.[0];
        if (!file) return;

        try {
          const text = await file.text();
          const url = prompt('Enter a name for this game document:', 'imported');
          if (url) {
            await automergeAdapter.importDocument(text, url);
            await automergeAdapter.loadGameDocument(url);
            alert('Game loaded successfully!');
          }
        } catch (error) {
          console.error('Load error:', error);
          alert('Error loading game state');
        }
      };
      input.click();
    } catch (error) {
      console.error('Load error:', error);
      alert('Error loading game state');
    }
  });

  // Speed slider handler
  speedSlider.addEventListener('input', (e) => {
    const speed = Number.parseInt((e.target as HTMLInputElement).value, 10);
    game.setSpeed(speed);

    // Sync speed change to Automerge
    automergeAdapter.updateConfig({ speed });

    updateUI();
  });

  // Grid toggle handler
  gridToggle.addEventListener('change', () => {
    renderer.setShowGrid(gridToggle.checked);
    const state = game.getState();
    renderer.render(
      {
        liveCells: state.liveCells,
        width: state.width,
        height: state.height,
      },
      true  // Force full render to show/hide grid lines
    );
  });

  // ============================================================================
  // Canvas Interaction Handlers
  // ============================================================================
  // Handle mouse clicks to toggle cells
  let isMouseDown = false;
  let lastCellX = -1;
  let lastCellY = -1;

  canvas.addEventListener('mousedown', (e) => {
    isMouseDown = true;
    handleCellClick(e);
  });

  canvas.addEventListener('mousemove', (e) => {
    if (isMouseDown) {
      handleCellClick(e);
    }
  });

  canvas.addEventListener('mouseup', () => {
    isMouseDown = false;
    lastCellX = -1;
    lastCellY = -1;
  });

  /**
   * Handle cell click/toggle
   * Updates both the game engine (for immediate feedback) and Automerge (for persistence)
   */
  function handleCellClick(e: MouseEvent): void {
    const coords = renderer.canvasToGrid(e.clientX, e.clientY);
    if (!coords) return;

    const { gridX, gridY } = coords;
    // Prevent toggling the same cell multiple times during drag
    if (gridX === lastCellX && gridY === lastCellY) return;

    lastCellX = gridX;
    lastCellY = gridY;

    // ========================================================================
    // Update Automerge First (Source of Truth)
    // ========================================================================
    // Toggle cell in Automerge document
    // This will trigger syncFromAutomerge, which will update the game engine
    // But we also update immediately for responsive UI
    automergeAdapter.toggleCell(gridX, gridY);

    // ========================================================================
    // Update Game Engine Immediately (Optimistic Update)
    // ========================================================================
    // This provides instant feedback while Automerge processes the change
    // The syncFromAutomerge callback will ensure consistency
    game.toggleCell(gridX, gridY);

    // Update UI and render
    if (updateUI) {
      updateUI();
    }
    const state = game.getState();
    renderer.render(
      {
        liveCells: state.liveCells,
        width: state.width,
        height: state.height,
      },
      false  // Incremental render
    );
  }

  // ============================================================================
  // Final Initialization
  // ============================================================================
  // Perform final render and start the game loop
  console.log('[DEBUG] Final initial render (after UI setup)');
  const state = game.getState();
  console.log('[DEBUG] Final render state:', {
    liveCellsCount: state.liveCells.size,
    width: state.width,
    height: state.height
  });
  
  if (renderer) {
    renderer.render(
      {
        liveCells: state.liveCells,
        width: state.width,
        height: state.height,
      },
      true  // Force full render
    );
    console.log('[DEBUG] Final render completed');
  } else {
    console.error('[DEBUG] ERROR: Renderer is null in final render!');
  }

  if (updateUI) {
    updateUI();
  }
  console.log('[DEBUG] Starting game loop');
  requestAnimationFrame(gameLoop);
}

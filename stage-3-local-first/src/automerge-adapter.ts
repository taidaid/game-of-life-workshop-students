/**
 * Automerge adapter for Game of Life
 * Bridges between the game engine and Automerge document storage
 * 
 * ============================================================================
 * EXERCISE: Implementing Local-First Sync with Automerge
 * ============================================================================
 * 
 * In this exercise, you'll complete the Automerge integration for the Game of Life.
 * The goal is to understand how CRDTs (Conflict-Free Replicated Data Types) work
 * and how to build local-first applications that sync automatically.
 * 
 * WHAT IS AUTOMERGE?
 * ==================
 * Automerge is a CRDT (Conflict-Free Replicated Data Type) library.
 * CRDTs are data structures that can be edited concurrently by multiple devices
 * and automatically merge without conflicts - no server required!
 * 
 * KEY CONCEPTS:
 * =============
 * 
 * 1. Repository (Repo)
 *    - Manages multiple Automerge documents
 *    - Handles storage (IndexedDB in our case)
 *    - Syncs documents over network via WebSocket (wss://sync.automerge.org)
 * 
 * 2. Document
 *    - A CRDT that stores your data
 *    - Can be edited concurrently without conflicts
 *    - Automatically merges changes from different sources
 * 
 * 3. Handle
 *    - A reference to a document
 *    - Emits 'change' events when document is modified
 *    - Provides methods to read/write document data
 * 
 * 4. IndexedDB Storage
 *    - Browser's built-in database
 *    - Persists data across page reloads
 *    - Works offline (no internet required)
 * 
 * HOW IT WORKS:
 * =============
 * 
 * 1. User action (e.g., toggle cell) → Update Automerge document
 * 2. Document change triggers 'change' event
 * 3. Event handler calls syncFromAutomerge()
 * 4. syncFromAutomerge() updates game engine with new state
 * 5. Game engine updates UI
 * 
 * CONFLICT RESOLUTION:
 * ===================
 * 
 * Automerge handles conflicts automatically:
 * - Cell states: Last-write-wins (if two devices toggle same cell, last one wins)
 * - Generation: Maximum value (preserves highest generation when merging)
 * - Config: Last-write-wins per field (most recent setting wins)
 * 
 * This is why CRDTs are powerful - conflicts are resolved deterministically
 * without needing a central server or manual conflict resolution!
 * 
 * ============================================================================
 * TASKS TO COMPLETE (marked with TODO):
 * ============================================================================
 * 
 * 1. initRepository() - Initialize the Automerge repository with storage adapters
 * 2. loadGameDocument() - Load or create a game document by identifier
 * 3. syncFromAutomerge() - Sync state FROM Automerge TO the game engine
 * 4. syncToAutomerge() - Sync state TO Automerge FROM the game engine
 * 5. toggleCell() - Toggle a single cell in the Automerge document
 * 
 * ============================================================================
 * HINTS:
 * ============================================================================
 * 
 * - Use handle.change((doc) => { ... }) to modify Automerge documents
 * - Use handle.docSync() to get the current document state synchronously
 * - Document changes are reactive - they trigger 'change' events automatically
 * - The isSyncing flag prevents circular updates (explained below)
 * 
 * ============================================================================
 */

import { Repo, DocHandle } from '@automerge/automerge-repo';
import { IndexedDBStorageAdapter } from '@automerge/automerge-repo-storage-indexeddb';
import { WebSocketClientAdapter } from '@automerge/automerge-repo-network-websocket';
import { OptimizedGameState, OptimizedGameConfig } from './game.js';
import { cellToKey } from '../../shared/utils.js';

/**
 * GameDocument interface
 * 
 * This defines the structure of our Automerge document.
 * Automerge documents are just JavaScript objects, but they're special:
 * - They're immutable (changes create new versions)
 * - They maintain full change history
 * - They can merge changes from multiple sources
 * 
 * liveCells: Record<string, boolean>
 *   - Key: "x,y" (e.g., "5,10")
 *   - Value: true if cell is alive, undefined/false if dead
 *   - Using Record instead of Set because Automerge works with plain objects
 * 
 * generation: number
 *   - Current generation count
 *   - Increments each time game evolves
 * 
 * isRunning: boolean
 *   - Whether the simulation is currently running
 * 
 * config: object
 *   - Game configuration (grid size, speed, etc.)
 *   - Persisted so settings survive page reloads
 * 
 * lastModified: number
 *   - Timestamp of last modification
 *   - Useful for conflict resolution and debugging
 */
export interface GameDocument {
  liveCells: Record<string, boolean>; // Key: "x,y", Value: true (alive)
  generation: number;
  isRunning: boolean;
  config: {
    width: number;
    height: number;
    cellSize: number;
    speed: number;
  };
  lastModified: number; // timestamp
}

/**
 * AutomergeGameAdapter
 * 
 * This class bridges between our game engine and Automerge.
 * It handles:
 * - Repository initialization
 * - Document creation/loading
 * - State synchronization (bidirectional)
 * - Conflict resolution
 * 
 * The adapter pattern allows us to:
 * - Keep game engine code simple (doesn't need to know about Automerge)
 * - Centralize Automerge logic in one place
 * - Easily swap storage backends if needed
 */
export class AutomergeGameAdapter {
  private repo: Repo | null = null;
  private handle: DocHandle<GameDocument> | null = null;
  private onStateChangeCallback: ((state: OptimizedGameState, config: OptimizedGameConfig) => void) | null = null;
  
  /**
   * isSyncing flag prevents circular updates
   * 
   * When we update Automerge, it triggers a 'change' event.
   * Without this flag, we'd sync back to Automerge, triggering another event,
   * creating an infinite loop.
   * 
   * By setting isSyncing = true during updates, we can ignore the change event
   * that we ourselves triggered.
   */
  private isSyncing = false;

  /**
   * ============================================================================
   * TODO #1: Initialize the Automerge repository
   * ============================================================================
   * 
   * The repository is the central manager for all Automerge documents.
   * You need to configure it with:
   * 
   * 1. IndexedDBStorageAdapter - Stores documents in browser's IndexedDB
   *    - Persists data across page reloads
   *    - Works completely offline
   * 
   * 2. WebSocketClientAdapter - Syncs documents over the network (optional)
   *    - Connect to: 'wss://sync.automerge.org' (public sync server)
   *    - Enables real-time collaboration across devices
   *    - Automatically syncs when online, works offline when disconnected
   * 
   * STEPS:
   * 1. Check if repo already exists (return early if so)
   * 2. Create a new IndexedDBStorageAdapter
   * 3. Create a new WebSocketClientAdapter with the sync server URL
   * 4. Create a new Repo with { storage: ..., network: [...] }
   * 5. Store the repo in this.repo
   * 
   * EXAMPLE CODE:
   * ```typescript
   * const storageAdapter = new IndexedDBStorageAdapter();
   * const networkAdapter = new WebSocketClientAdapter('wss://sync.automerge.org');
   * this.repo = new Repo({
   *   storage: storageAdapter,
   *   network: [networkAdapter],
   * });
   * ```
   */
  async initRepository(): Promise<void> {
    if (this.repo) {
      return; // Already initialized
    }

    // TODO: Create IndexedDB storage adapter
    // HINT: const storageAdapter = new IndexedDBStorageAdapter();
    
    // TODO: Create WebSocket network adapter for syncing
    // HINT: const networkAdapter = new WebSocketClientAdapter('wss://sync.automerge.org');
    
    // TODO: Create repository with storage and network adapters
    // HINT: this.repo = new Repo({ storage: ..., network: [...] });
    
    console.log('[DEBUG Automerge] Repository initialized with IndexedDB storage and WebSocket network sync');
  }

  /**
   * ============================================================================
   * TODO #2: Load or create a game document by identifier
   * ============================================================================
   * 
   * Documents are identified by a string (like "default").
   * We use localStorage to map identifiers to Automerge document IDs.
   * 
   * FLOW:
   * 1. Check localStorage for existing document ID using key: `automerge-doc-id-${url}`
   * 2. If found, load that document using repo.find()
   * 3. If not found, create new document using repo.create()
   * 4. Store document ID in localStorage for next time
   * 5. Initialize empty documents with default values
   * 6. Set up change listener with handle.on('change', ...)
   * 
   * LOADING AN EXISTING DOCUMENT:
   * ```typescript
   * const docUrl = `automerge:${docId}` as any;
   * this.handle = await this.repo.find<GameDocument>(docUrl);
   * await this.handle.whenReady();
   * ```
   * 
   * CREATING A NEW DOCUMENT:
   * ```typescript
   * this.handle = this.repo.create<GameDocument>();
   * await this.handle.whenReady();
   * docId = this.handle.documentId;
   * localStorage.setItem(storageKey, docId);
   * ```
   * 
   * INITIALIZING DOCUMENT (using handle.change):
   * ```typescript
   * this.handle.change((doc: GameDocument) => {
   *   doc.liveCells = {};
   *   doc.generation = 0;
   *   doc.isRunning = false;
   *   doc.config = { width: 100, height: 100, cellSize: 10, speed: 100 };
   *   doc.lastModified = Date.now();
   * });
   * ```
   * 
   * SETTING UP CHANGE LISTENER:
   * ```typescript
   * this.handle.on('change', () => {
   *   this.syncFromAutomerge();
   * });
   * ```
   * 
   * @param url Document identifier (e.g., "default", "my-game", etc.)
   */
  async loadGameDocument(url: string): Promise<void> {
    if (!this.repo) {
      await this.initRepository();
    }

    if (!this.repo) {
      throw new Error('Repository not initialized');
    }

    console.log('[DEBUG Automerge] Loading document with identifier:', url);

    // ========================================================================
    // STEP 1: Check localStorage for existing document ID
    // ========================================================================
    const storageKey = `automerge-doc-id-${url}`;
    let docId: string | null = localStorage.getItem(storageKey);

    if (docId) {
      console.log('[DEBUG Automerge] Found existing document ID:', docId);
      // TODO: Load existing document by ID
      // HINT: Use repo.find() with the docUrl format: `automerge:${docId}`
      // HINT: Wait for document to be ready with await this.handle.whenReady()
      try {
        // TODO: Load the document
        // const docUrl = `automerge:${docId}` as any;
        // this.handle = await this.repo.find<GameDocument>(docUrl);
        // await this.handle.whenReady();
        console.log('[DEBUG Automerge] Existing document loaded');
      } catch (error) {
        console.log('[DEBUG Automerge] Failed to load existing document, creating new one:', error);
        docId = null;
      }
    }

    // ========================================================================
    // STEP 2: Create New Document if Needed
    // ========================================================================
    if (!this.handle || !docId) {
      console.log('[DEBUG Automerge] Creating new document');
      // TODO: Create a new document
      // HINT: this.handle = this.repo.create<GameDocument>();
      // HINT: await this.handle.whenReady();
      
      // TODO: Store the document ID in localStorage
      // HINT: docId = this.handle.documentId;
      // HINT: localStorage.setItem(storageKey, docId);
      console.log('[DEBUG Automerge] New document created with ID:', docId);

      // ====================================================================
      // STEP 3: Initialize Document with Default Values
      // ====================================================================
      // TODO: Initialize the document with default game state
      // HINT: Use this.handle.change((doc: GameDocument) => { ... })
      // HINT: Set: doc.liveCells = {}, doc.generation = 0, doc.isRunning = false
      // HINT: Set: doc.config = { width: 100, height: 100, cellSize: 10, speed: 100 }
      // HINT: Set: doc.lastModified = Date.now()
      
      console.log('[DEBUG Automerge] Document initialized');
    } else {
      // Document exists, but check if it needs initialization
      const currentDoc = this.handle.docSync();
      if (!currentDoc || Object.keys(currentDoc).length === 0) {
        console.log('[DEBUG Automerge] Document exists but is empty, initializing');
        // TODO: Initialize empty document (same as above)
      }
    }

    // ========================================================================
    // STEP 4: Set Up Change Listener
    // ========================================================================
    // TODO: Set up change listener to sync when document changes
    // HINT: this.handle.on('change', () => { this.syncFromAutomerge(); });
    if (this.handle) {
      // TODO: Add change listener here
      console.log('[DEBUG Automerge] Change listener attached');
    }
  }

  /**
   * Set callback for when state changes from Automerge
   * 
   * This callback is called whenever the Automerge document changes.
   * It receives the new state and config, which we then sync to the game engine.
   * 
   * @param callback Function to call when document changes
   */
  onStateChange(callback: (state: OptimizedGameState, config: OptimizedGameConfig) => void): void {
    this.onStateChangeCallback = callback;
  }

  /**
   * ============================================================================
   * TODO #3: Sync game state FROM Automerge document TO game engine
   * ============================================================================
   * 
   * This is called whenever the Automerge document changes.
   * It reads the current document state and calls the callback to update the game engine.
   * 
   * CONFLICT RESOLUTION:
   * - Automerge automatically handles conflicts using CRDT semantics
   * - Cell states: Last-write-wins (deterministic)
   * - Generation: We use the document's generation
   * - Config: Last-write-wins per field
   * 
   * STEPS:
   * 1. Early return if no handle, is syncing, or no callback
   * 2. Get current document with handle.docSync()
   * 3. Convert liveCells from Record<string, boolean> to Set<string>
   * 4. Build OptimizedGameState object
   * 5. Build OptimizedGameConfig object  
   * 6. Call the callback with state and config
   * 
   * CONVERTING LIVE CELLS:
   * Automerge stores cells as: { "5,10": true, "6,11": true, ... }
   * Game engine uses Set<string>: Set("5,10", "6,11", ...)
   * 
   * ```typescript
   * const liveCells = new Set<string>();
   * if (doc.liveCells) {
   *   for (const [key, value] of Object.entries(doc.liveCells)) {
   *     if (value === true) {
   *       liveCells.add(key);
   *     }
   *   }
   * }
   * ```
   * 
   * BUILDING GAME STATE:
   * ```typescript
   * const state: OptimizedGameState = {
   *   liveCells,
   *   generation: doc.generation ?? 0,
   *   isRunning: doc.isRunning ?? false,
   *   width: doc.config?.width ?? 100,
   *   height: doc.config?.height ?? 100,
   * };
   * ```
   */
  syncFromAutomerge(): void {
    console.log('[DEBUG Automerge] syncFromAutomerge called');
    console.log('[DEBUG Automerge] handle exists?', !!this.handle);
    console.log('[DEBUG Automerge] isSyncing?', this.isSyncing);
    
    // Early return if no handle or we're currently syncing (prevent loops)
    if (!this.handle || this.isSyncing) {
      console.log('[DEBUG Automerge] Early return - handle:', !!this.handle, 'isSyncing:', this.isSyncing);
      return;
    }

    // TODO: Get current document state using docSync()
    // HINT: const doc = this.handle.docSync();
    const doc = null as unknown as GameDocument; // Replace with actual implementation
    
    console.log('[DEBUG Automerge] Document:', doc ? 'exists' : 'null');
    console.log('[DEBUG Automerge] Callback exists?', !!this.onStateChangeCallback);
    
    if (!doc || !this.onStateChangeCallback) {
      console.log('[DEBUG Automerge] Early return - doc:', !!doc, 'callback:', !!this.onStateChangeCallback);
      return;
    }
    
    console.log('[DEBUG Automerge] Document content:', {
      hasLiveCells: !!doc.liveCells,
      liveCellsKeys: doc.liveCells ? Object.keys(doc.liveCells).length : 0,
      generation: doc.generation,
      isRunning: doc.isRunning,
      config: doc.config
    });

    // ========================================================================
    // TODO: Convert Automerge Document to Game State
    // ========================================================================
    // STEP 1: Convert liveCells from Record<string, boolean> to Set<string>
    // HINT: Create a new Set<string>() and add keys where value === true
    
    const liveCells = new Set<string>();
    // TODO: Populate liveCells from doc.liveCells
    // for (const [key, value] of Object.entries(doc.liveCells)) {
    //   if (value === true) {
    //     liveCells.add(key);
    //   }
    // }

    // STEP 2: Build game state object from document
    // TODO: Create the state object
    const state: OptimizedGameState = {
      liveCells,
      generation: 0, // TODO: Use doc.generation ?? 0
      isRunning: false, // TODO: Use doc.isRunning ?? false
      width: 100, // TODO: Use doc.config?.width ?? 100
      height: 100, // TODO: Use doc.config?.height ?? 100
    };

    // STEP 3: Build config object
    // TODO: Create the config object
    const config: OptimizedGameConfig = {
      width: 100, // TODO: Use doc.config?.width ?? 100
      height: 100, // TODO: Use doc.config?.height ?? 100
      cellSize: 10, // TODO: Use doc.config?.cellSize ?? 10
      speed: 100, // TODO: Use doc.config?.speed ?? 100
    };

    console.log('[DEBUG Automerge] Calling callback with:', {
      liveCellsCount: state.liveCells.size,
      state,
      config
    });
    
    // Call the callback to sync state to game engine
    this.onStateChangeCallback(state, config);
    console.log('[DEBUG Automerge] Callback completed');
  }

  /**
   * ============================================================================
   * TODO #4: Sync game state TO Automerge document FROM game engine
   * ============================================================================
   * 
   * This is called when we want to persist game state to Automerge.
   * It updates the Automerge document with the current game state.
   * 
   * CONFLICT RESOLUTION STRATEGY:
   * - Cell states: Last-write-wins (we overwrite with current state)
   * - Generation: Maximum value (preserve highest generation when merging)
   * - Config: Last-write-wins per field
   * 
   * STEPS:
   * 1. Early return if no handle or is syncing
   * 2. Set isSyncing = true to prevent circular updates
   * 3. Use handle.change() to modify the document
   * 4. Inside change callback:
   *    a. Update live cells (remove dead cells, add live cells)
   *    b. Update generation using Math.max for conflict resolution
   *    c. Update isRunning
   *    d. Update config
   *    e. Update lastModified timestamp
   * 5. Set isSyncing = false in finally block
   * 
   * UPDATING LIVE CELLS:
   * ```typescript
   * // Get current cells in document
   * const currentCells = new Set<string>();
   * if (doc.liveCells) {
   *   for (const key of Object.keys(doc.liveCells)) {
   *     currentCells.add(key);
   *   }
   * } else {
   *   doc.liveCells = {};
   * }
   * 
   * // Remove cells that are no longer alive
   * for (const key of currentCells) {
   *   if (!state.liveCells.has(key)) {
   *     delete doc.liveCells[key];
   *   }
   * }
   * 
   * // Add new live cells
   * for (const key of state.liveCells) {
   *   if (!currentCells.has(key)) {
   *     doc.liveCells[key] = true;
   *   }
   * }
   * ```
   * 
   * @param state Current game state from game engine
   * @param config Current game config from game engine
   */
  syncToAutomerge(state: OptimizedGameState, config: OptimizedGameConfig): void {
    if (!this.handle || this.isSyncing) {
      return;
    }

    // Set flag to prevent this update from triggering syncFromAutomerge
    this.isSyncing = true;
    try {
      // TODO: Modify the Automerge document using handle.change()
      // HINT: this.handle.change((doc: GameDocument) => { ... });
      
      // Inside the change callback, you need to:
      
      // 1. Update live cells
      // TODO: Get current cells, remove dead cells, add new live cells
      
      // 2. Update generation with conflict resolution (use maximum)
      // HINT: doc.generation = Math.max(doc.generation ?? 0, state.generation);
      
      // 3. Update running state
      // HINT: doc.isRunning = state.isRunning;
      
      // 4. Update config
      // HINT: Initialize doc.config if needed, then update each field
      
      // 5. Update timestamp
      // HINT: doc.lastModified = Date.now();
      
    } finally {
      // Always clear the flag, even if there's an error
      this.isSyncing = false;
    }
  }

  /**
   * ============================================================================
   * TODO #5: Toggle a cell in the Automerge document
   * ============================================================================
   * 
   * This is called when user clicks on a cell.
   * It updates the Automerge document, which triggers a change event,
   * which syncs back to the game engine.
   * 
   * STEPS:
   * 1. Early return if no handle
   * 2. Convert coordinates to cell key using cellToKey()
   * 3. Use handle.change() to modify the document
   * 4. Inside change callback:
   *    a. Ensure doc.liveCells exists
   *    b. If cell is alive (doc.liveCells[key] === true), delete it
   *    c. If cell is dead, set doc.liveCells[key] = true
   *    d. Update lastModified timestamp
   * 
   * EXAMPLE:
   * ```typescript
   * const key = cellToKey({ x, y });  // e.g., "5,10"
   * 
   * this.handle.change((doc: GameDocument) => {
   *   if (!doc.liveCells) {
   *     doc.liveCells = {};
   *   }
   *   
   *   if (doc.liveCells[key] === true) {
   *     delete doc.liveCells[key];  // Cell was alive, now dead
   *   } else {
   *     doc.liveCells[key] = true;  // Cell was dead, now alive
   *   }
   *   doc.lastModified = Date.now();
   * });
   * ```
   * 
   * @param x Cell X coordinate
   * @param y Cell Y coordinate
   */
  toggleCell(x: number, y: number): void {
    if (!this.handle) {
      return;
    }

    // TODO: Convert coordinates to cell key
    // HINT: const key = cellToKey({ x, y });
    
    // TODO: Update document using handle.change()
    // HINT: Toggle the cell state and update lastModified
  }

  /**
   * Update configuration in the Automerge document
   * 
   * Called when user changes grid size, speed, etc.
   * 
   * @param config Partial config object (only specified fields are updated)
   */
  updateConfig(config: Partial<OptimizedGameConfig>): void {
    if (!this.handle) {
      return;
    }

    this.handle.change((doc: GameDocument) => {
      // Ensure config exists
      if (!doc.config) {
        doc.config = { width: 100, height: 100, cellSize: 10, speed: 100 };
      }
      
      // Update only specified fields
      if (config.width !== undefined) doc.config.width = config.width;
      if (config.height !== undefined) doc.config.height = config.height;
      if (config.cellSize !== undefined) doc.config.cellSize = config.cellSize;
      if (config.speed !== undefined) doc.config.speed = config.speed;
      doc.lastModified = Date.now();
    });
  }

  /**
   * Increment generation count in the document
   * 
   * Called after each generation is calculated.
   * Note: This is a simple increment. For conflict resolution,
   * we use syncToAutomerge() which uses maximum generation.
   * 
   * This method is kept for backwards compatibility but syncToAutomerge
   * is preferred as it handles conflicts better.
   */
  incrementGeneration(): void {
    if (!this.handle) {
      return;
    }

    this.handle.change((doc: GameDocument) => {
      doc.generation += 1;
      doc.lastModified = Date.now();
    });
  }

  /**
   * Update running state in the document
   * 
   * Called when user starts/pauses the game.
   * 
   * @param isRunning Whether the game is running
   */
  setRunning(isRunning: boolean): void {
    if (!this.handle) {
      return;
    }

    this.handle.change((doc: GameDocument) => {
      doc.isRunning = isRunning;
      doc.lastModified = Date.now();
    });
  }

  /**
   * Clear all cells in the document
   * 
   * Called when user clicks "Clear" button.
   * This removes all live cells but keeps generation count.
   */
  clearCells(): void {
    if (!this.handle) {
      return;
    }

    this.handle.change((doc: GameDocument) => {
      // Clear all cells
      if (doc.liveCells) {
        const keys = Object.keys(doc.liveCells);
        for (const key of keys) {
          delete doc.liveCells[key];
        }
      } else {
        doc.liveCells = {};
      }
      doc.lastModified = Date.now();
    });
  }

  /**
   * Reset the game (clear cells and reset generation)
   * 
   * Called when user clicks "Reset" button.
   * This clears cells and resets generation to 0.
   */
  reset(): void {
    if (!this.handle) {
      return;
    }

    this.handle.change((doc: GameDocument) => {
      // Clear all cells
      if (doc.liveCells) {
        const keys = Object.keys(doc.liveCells);
        for (const key of keys) {
          delete doc.liveCells[key];
        }
      } else {
        doc.liveCells = {};
      }
      
      // Reset generation and running state
      doc.generation = 0;
      doc.isRunning = false;
      doc.lastModified = Date.now();
    });
  }

  /**
   * Get the current document URL
   * 
   * @returns Document URL or null if no document loaded
   */
  getDocumentUrl(): string | null {
    if (!this.handle) {
      return null;
    }
    return this.handle.url;
  }

  /**
   * Get the current document ID
   * 
   * The document ID is a unique identifier that can be shared with other devices
   * to collaborate on the same document.
   * 
   * @returns Document ID or null if no document loaded
   */
  getDocumentId(): string | null {
    if (!this.handle) {
      return null;
    }
    return this.handle.documentId;
  }

  /**
   * Load a document by its document ID
   * 
   * This allows you to join an existing document by its ID.
   * Useful for sharing documents across devices.
   * 
   * @param documentId The Automerge document ID to load
   */
  async loadGameDocumentById(documentId: string): Promise<void> {
    if (!this.repo) {
      await this.initRepository();
    }

    if (!this.repo) {
      throw new Error('Repository not initialized');
    }

    console.log('[DEBUG Automerge] Loading document by ID:', documentId);

    try {
      // Automerge document URLs follow the format: "automerge:{documentId}"
      const docUrl = `automerge:${documentId}` as any;
      this.handle = await this.repo.find<GameDocument>(docUrl);
      await this.handle.whenReady();
      console.log('[DEBUG Automerge] Document loaded by ID');

      // Set up change listener
      if (this.handle) {
        this.handle.on('change', () => {
          this.syncFromAutomerge();
        });
        console.log('[DEBUG Automerge] Change listener attached');
      }
    } catch (error) {
      console.error('[DEBUG Automerge] Failed to load document by ID:', error);
      throw new Error(`Failed to load document with ID: ${documentId}`);
    }
  }

  /**
   * Export document as JSON for backup
   * 
   * This converts the Automerge document to plain JSON.
   * Useful for:
   * - Creating backups
   * - Sharing game states
   * - Debugging
   * 
   * Note: This exports the current state, not the full change history.
   * 
   * @returns JSON string or null if no document loaded
   */
  exportDocument(): string | null {
    if (!this.handle) {
      return null;
    }

    const doc = this.handle.docSync();
    if (!doc) {
      return null;
    }

    // Convert to plain object (not an Automerge document)
    const plainDoc: any = {
      generation: doc.generation,
      isRunning: doc.isRunning,
      config: { ...doc.config },
      lastModified: doc.lastModified,
      liveCells: {} as Record<string, boolean>,
    };

    // Convert Record to plain object
    for (const [key, value] of Object.entries(doc.liveCells)) {
      plainDoc.liveCells[key] = value;
    }

    return JSON.stringify(plainDoc, null, 2);
  }

  /**
   * Import document from JSON backup
   * 
   * This loads a previously exported game state.
   * Creates a new document with the imported data.
   * 
   * @param jsonData JSON string from exportDocument()
   * @param url Document identifier for the imported document
   */
  async importDocument(jsonData: string, url: string): Promise<void> {
    // Parse JSON
    const data = JSON.parse(jsonData);
    
    // Load or create document
    await this.loadGameDocument(url);

    if (!this.handle) {
      throw new Error('Failed to load document');
    }

    // Import data into document
    this.handle.change((doc: GameDocument) => {
      // Initialize liveCells if needed
      if (!doc.liveCells) {
        doc.liveCells = {};
      }
      
      // Clear existing cells
      const keys = Object.keys(doc.liveCells);
      for (const key of keys) {
        delete doc.liveCells[key];
      }

      // Import cells from JSON
      if (data.liveCells) {
        for (const [key, value] of Object.entries(data.liveCells)) {
          if (value === true) {
            doc.liveCells[key] = true;
          }
        }
      }

      // Import other fields
      if (data.generation !== undefined) doc.generation = data.generation;
      if (data.isRunning !== undefined) doc.isRunning = data.isRunning;
      if (!doc.config) {
        doc.config = { width: 100, height: 100, cellSize: 10, speed: 100 };
      }
      if (data.config) {
        if (data.config.width !== undefined) doc.config.width = data.config.width;
        if (data.config.height !== undefined) doc.config.height = data.config.height;
        if (data.config.cellSize !== undefined) doc.config.cellSize = data.config.cellSize;
        if (data.config.speed !== undefined) doc.config.speed = data.config.speed;
      }
      doc.lastModified = Date.now();
    });
  }
}

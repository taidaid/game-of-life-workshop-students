/**
 * Automerge adapter for Game of Life
 * Bridges between the game engine and Automerge document storage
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
   * Initialize the Automerge repository with IndexedDB storage and network sync
   * 
   * The repository is the central manager for all Automerge documents.
   * We configure it to use:
   * - IndexedDBStorageAdapter: Stores documents in browser's IndexedDB
   *   - Persists data across page reloads
   *   - Works completely offline
   * - WebSocketClientAdapter: Syncs documents over the network
   *   - Connects to public sync server at wss://sync.automerge.org
   *   - Enables real-time collaboration across devices
   *   - Automatically syncs when online, works offline when disconnected
   * 
   * This is called once at app startup.
   */
  async initRepository(): Promise<void> {
    if (this.repo) {
      return; // Already initialized
    }

    // Create IndexedDB storage adapter
    // This handles all the low-level IndexedDB operations
    const storageAdapter = new IndexedDBStorageAdapter();
    
    // Create WebSocket network adapter for syncing over the internet
    // This connects to the public Automerge sync server
    // Note: For production, you should run your own sync server
    const networkAdapter = new WebSocketClientAdapter('wss://sync.automerge.org');
    
    // Create repository with storage and network adapters
    // The repo will automatically:
    // - Save/load documents from IndexedDB (local persistence)
    // - Sync changes over WebSocket (network collaboration)
    this.repo = new Repo({
      storage: storageAdapter,
      network: [networkAdapter],
    });
    
    console.log('[DEBUG Automerge] Repository initialized with IndexedDB storage and WebSocket network sync');
  }

  /**
   * Load or create a game document by identifier
   * 
   * Documents are identified by a string (like "default").
   * We use localStorage to map identifiers to Automerge document IDs.
   * 
   * Flow:
   * 1. Check localStorage for existing document ID
   * 2. If found, load that document
   * 3. If not found, create new document
   * 4. Store document ID in localStorage for next time
   * 5. Initialize document if empty
   * 6. Set up change listener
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
    // Document ID Management
    // ========================================================================
    // Automerge documents have unique IDs (like UUIDs).
    // We store the mapping from user-friendly names ("default") to document IDs
    // in localStorage so we can find the document again later.
    const storageKey = `automerge-doc-id-${url}`;
    let docId: string | null = localStorage.getItem(storageKey);

    if (docId) {
      console.log('[DEBUG Automerge] Found existing document ID:', docId);
      // Try to find existing document by ID
      try {
        // Automerge document URLs follow the format: "automerge:{documentId}"
        const docUrl = `automerge:${docId}` as any;
        this.handle = await this.repo.find<GameDocument>(docUrl);
        await this.handle.whenReady();
        console.log('[DEBUG Automerge] Existing document loaded');
      } catch (error) {
        // Document might have been deleted or ID is invalid
        console.log('[DEBUG Automerge] Failed to load existing document, creating new one:', error);
        docId = null;
      }
    }

    // ========================================================================
    // Create New Document if Needed
    // ========================================================================
    // If no existing document found, create a new one
    // repo.create() returns a handle to a new, empty document
    if (!this.handle || !docId) {
      console.log('[DEBUG Automerge] Creating new document');
      this.handle = this.repo.create<GameDocument>();
      await this.handle.whenReady();
      
      // Store the document ID for future use
      docId = this.handle.documentId;
      localStorage.setItem(storageKey, docId);
      console.log('[DEBUG Automerge] New document created with ID:', docId);

      // ====================================================================
      // Initialize Document with Default Values
      // ====================================================================
      // New documents are empty, so we initialize them with default game state
      // handle.change() is how we modify Automerge documents
      // The function receives the current document and we modify it
      this.handle.change((doc: GameDocument) => {
        doc.liveCells = {};  // Empty grid
        doc.generation = 0;
        doc.isRunning = false;
        doc.config = {
          width: 100,
          height: 100,
          cellSize: 10,
          speed: 100,
        };
        doc.lastModified = Date.now();
      });
      console.log('[DEBUG Automerge] Document initialized');
    } else {
      // Document exists, but check if it needs initialization
      const currentDoc = this.handle.docSync();
      if (!currentDoc || Object.keys(currentDoc).length === 0) {
        console.log('[DEBUG Automerge] Document exists but is empty, initializing');
        this.handle.change((doc: GameDocument) => {
          doc.liveCells = {};
          doc.generation = 0;
          doc.isRunning = false;
          doc.config = {
            width: 100,
            height: 100,
            cellSize: 10,
            speed: 100,
          };
          doc.lastModified = Date.now();
        });
      }
    }

    // ========================================================================
    // Set Up Change Listener
    // ========================================================================
    // Whenever the document changes (from any source), this event fires
    // We use this to sync changes back to the game engine
    if (this.handle) {
      this.handle.on('change', () => {
        // When document changes, sync the new state to game engine
        this.syncFromAutomerge();
      });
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
   * Sync game state FROM Automerge document TO game engine
   * 
   * This is called whenever the Automerge document changes.
   * It reads the current document state and calls the callback to update the game engine.
   * 
   * CONFLICT RESOLUTION:
   * - Automerge automatically handles conflicts using CRDT semantics
   * - Cell states: Last-write-wins (deterministic)
   * - Generation: Maximum value preserved
   * - Config: Last-write-wins per field
   * 
   * This is one-way sync: Automerge → Game Engine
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

    // Get current document state
    // docSync() returns the current state synchronously
    const doc = this.handle.docSync();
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
    // Convert Automerge Document to Game State
    // ========================================================================
    // Automerge stores cells as Record<string, boolean>
    // Game engine uses Set<string> for efficient lookups
    // We convert between these formats here
    
    const liveCells = new Set<string>();
    if (doc.liveCells) {
      // Iterate over all entries in the Record
      // Only include cells where value === true (alive)
      for (const [key, value] of Object.entries(doc.liveCells)) {
        if (value === true) {
          liveCells.add(key);
        }
      }
    }

    // Build game state object from document
    // Use nullish coalescing (??) to provide defaults if fields are missing
    const state: OptimizedGameState = {
      liveCells,
      generation: doc.generation ?? 0,
      isRunning: doc.isRunning ?? false,
      width: doc.config?.width ?? 100,
      height: doc.config?.height ?? 100,
    };

    // Build config object
    const config: OptimizedGameConfig = {
      width: doc.config?.width ?? 100,
      height: doc.config?.height ?? 100,
      cellSize: doc.config?.cellSize ?? 10,
      speed: doc.config?.speed ?? 100,
    };

    console.log('[DEBUG Automerge] Calling callback with:', {
      liveCellsCount: state.liveCells.size,
      state,
      config
    });
    
    // Call the callback to sync state to game engine
    // This will update the game engine with the new state from Automerge
    this.onStateChangeCallback(state, config);
    console.log('[DEBUG Automerge] Callback completed');
  }

  /**
   * Sync game state TO Automerge document FROM game engine
   * 
   * This is called when we want to persist game state to Automerge.
   * It updates the Automerge document with the current game state.
   * 
   * CONFLICT RESOLUTION STRATEGY:
   * - Cell states: Last-write-wins (we overwrite with current state)
   * - Generation: Maximum value (preserve highest generation when merging)
   * - Config: Last-write-wins per field
   * 
   * This is one-way sync: Game Engine → Automerge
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
      // Modify the Automerge document
      // handle.change() receives the current document and we modify it
      this.handle.change((doc: GameDocument) => {
        // ====================================================================
        // Update Live Cells
        // ====================================================================
        // We need to sync the Set<string> from game engine to Record<string, boolean> in Automerge
        
        // Get current cells in document
        const currentCells = new Set<string>();
        if (doc.liveCells) {
          for (const key of Object.keys(doc.liveCells)) {
            currentCells.add(key);
          }
        } else {
          doc.liveCells = {};
        }

        // Remove cells that are no longer alive
        // (cells that exist in document but not in game state)
        for (const key of currentCells) {
          if (!state.liveCells.has(key)) {
            delete doc.liveCells[key];
          }
        }

        // Add new live cells
        // (cells that exist in game state but not in document)
        for (const key of state.liveCells) {
          if (!currentCells.has(key)) {
            doc.liveCells[key] = true;
          }
        }

        // ====================================================================
        // Update Generation (Conflict Resolution)
        // ====================================================================
        // Use maximum generation to preserve progress when merging
        // This ensures if two devices evolve independently, we keep the highest generation
        const currentGeneration = doc.generation ?? 0;
        doc.generation = Math.max(currentGeneration, state.generation);

        // ====================================================================
        // Update Running State
        // ====================================================================
        // Last-write-wins: most recent running state wins
        doc.isRunning = state.isRunning;

        // ====================================================================
        // Update Config
        // ====================================================================
        // Last-write-wins per field: most recent config values win
        if (!doc.config) {
          doc.config = { width: 100, height: 100, cellSize: 10, speed: 100 };
        }
        doc.config.width = config.width;
        doc.config.height = config.height;
        doc.config.cellSize = config.cellSize;
        doc.config.speed = config.speed;
        
        // Update timestamp
        doc.lastModified = Date.now();
      });
    } finally {
      // Always clear the flag, even if there's an error
      this.isSyncing = false;
    }
  }

  /**
   * Toggle a cell in the Automerge document
   * 
   * This is called when user clicks on a cell.
   * It updates the Automerge document, which triggers a change event,
   * which syncs back to the game engine.
   * 
   * @param x Cell X coordinate
   * @param y Cell Y coordinate
   */
  toggleCell(x: number, y: number): void {
    if (!this.handle) {
      return;
    }

    // Convert coordinates to cell key (e.g., "5,10")
    const key = cellToKey({ x, y });
    
    // Update document
    this.handle.change((doc: GameDocument) => {
      // Ensure liveCells exists
      if (!doc.liveCells) {
        doc.liveCells = {};
      }
      
      // Toggle cell: if alive, delete; if dead, set to true
      if (doc.liveCells[key] === true) {
        delete doc.liveCells[key];
      } else {
        doc.liveCells[key] = true;
      }
      doc.lastModified = Date.now();
    });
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

# Stage 3: Local-First with Automerge

This stage implements local-first functionality for Conway's Game of Life using Automerge, a CRDT (Conflict-Free Replicated Data Type) library that enables automatic synchronization and offline-first capabilities.

## What is Automerge?

Automerge is a library for building local-first applications that:
- **Work offline** - All data is stored locally in IndexedDB
- **Sync automatically** - Changes merge seamlessly when devices reconnect
- **Handle conflicts** - CRDTs ensure no data loss, even with concurrent edits
- **No server required** - Works completely client-side (network sync is optional)

Learn more at [automerge.org](https://automerge.org)

## Setup Instructions

### Prerequisites

1. **Install Dependencies**
   ```bash
   npm install
   ```

2. **No Server Required!**
   - Unlike traditional sync solutions, Automerge works entirely client-side
   - Data is stored in browser IndexedDB
   - No backend setup needed for local-first functionality

### Running the Application

1. **Start Development Server**
   ```bash
   npm run dev:stage3
   ```

2. **Open in Browser**
   Navigate to `http://localhost:8002`

3. **Build for Production**
   ```bash
   npm run build:stage3
   ```

## Features

### Local-First Capabilities

- **Automatic Persistence**: Game state is automatically saved to IndexedDB
- **Offline Support**: Works completely offline - no internet connection required
- **Instant Updates**: Changes are saved immediately, no save button needed
- **Conflict Resolution**: Multiple devices can edit simultaneously without conflicts

### Game Features

- **Game Controls**: Start, pause, reset, and clear the game
- **Grid Customization**: Adjust grid size and speed
- **Save/Load**: Export game state as JSON for backup
- **Import**: Load previously exported game states
- **Document Sharing**: Share document IDs to collaborate across devices

## Architecture

### Components

- **`main.ts`**: Main application entry point with Automerge integration
- **`automerge-adapter.ts`**: Adapter layer bridging game engine and Automerge documents
- **`game.ts`**: Optimized game engine using sparse data structures
- **`renderer.ts`**: Optimized renderer with dirty rectangle tracking

### Data Flow

```
User Action → Game Engine → Automerge Adapter → Automerge Document → IndexedDB
                                                      ↓
                                              Change Event → Game Engine → UI Update
```

### Document Structure

Game state is stored in an Automerge document with the following structure:

```typescript
interface GameDocument {
  liveCells: Record<string, boolean>;  // Key: "x,y", Value: true (alive)
  generation: number;
  isRunning: boolean;
  config: {
    width: number;
    height: number;
    cellSize: number;
    speed: number;
  };
  lastModified: number;  // timestamp
}
```

## Usage

### Basic Usage

1. **Start the app** - Game state loads automatically from IndexedDB
2. **Edit cells** - Click on the canvas to toggle cells (saved automatically)
3. **Adjust settings** - Change grid size or speed (persisted automatically)
4. **Close and reopen** - Your game state is preserved!

### Export/Import

**Export Game State:**
1. Click the "Save" button
2. A JSON file will be downloaded
3. Keep this file as a backup

**Import Game State:**
1. Click the "Load" button
2. Select a previously exported JSON file
3. Enter a name for the document
4. Your game state will be restored

### Document Sharing

You can share your game document with others by:
1. Copying the document ID from the UI
2. Sharing the URL (which includes the document ID)
3. Others can join by entering the document ID or opening the shared URL

## How It Works

### Initialization

1. **Repository Setup**: Automerge Repo is initialized with IndexedDB storage
2. **Document Loading**: Game document is loaded or created if it doesn't exist
3. **State Sync**: Initial state is synced from Automerge to the game engine
4. **Event Listeners**: Document change listeners are set up for reactive updates

### Synchronization Strategy

- **User Actions** (cell toggles, config changes): Update Automerge document immediately
- **Generation Evolution**: Generation count is updated, but each device can evolve independently
- **Conflict Resolution**: 
  - Cell states: Last-write-wins (handled automatically by Automerge)
  - Generation: Maximum generation is preserved when merging

### Offline Behavior

- All operations work offline
- Changes are queued locally in IndexedDB
- When devices reconnect, changes merge automatically
- No data loss, even with concurrent edits

## Technical Details

### Dependencies

- `@automerge/automerge`: Core CRDT library
- `@automerge/automerge-repo`: Document repository management
- `@automerge/automerge-repo-storage-indexeddb`: IndexedDB storage adapter
- `@automerge/automerge-repo-network-websocket`: WebSocket network adapter for syncing
- `vite-plugin-wasm`: Required for Automerge's WebAssembly support

### Storage

- **Location**: Browser IndexedDB
- **Database Name**: Managed by Automerge Repo
- **Persistence**: Survives browser restarts
- **Size**: Efficient storage of sparse cell data

### Performance

- **Large Grids**: Automerge handles large documents efficiently
- **Rapid Changes**: Updates are batched and optimized
- **Memory**: Efficient CRDT representation

## Troubleshooting

### WebAssembly Errors

If you see WASM-related errors, ensure `vite-plugin-wasm` is installed and configured in `vite.config.ts`.

### Data Not Persisting

1. Check browser console for errors
2. Verify IndexedDB is enabled in your browser
3. Check browser storage limits

### Import/Export Issues

- Ensure JSON files are valid
- Check that the document structure matches the expected format
- Verify file permissions

## Resources

- [Automerge Documentation](https://automerge.org/docs/)
- [Automerge Tutorial](https://automerge.org/docs/tutorial/)
- [CRDTs Explained](https://automerge.org/docs/concepts/)
- [Local-First Principles](https://www.inkandswitch.com/local-first/)

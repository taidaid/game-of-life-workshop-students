# Stage 3: Local-First with Automerge - Exercise

This is an **incomplete implementation** of the local-first Game of Life using Automerge. Your task is to complete the missing parts to make the application work.

## Learning Objectives

By completing this exercise, you will learn:

1. **What CRDTs are** - Conflict-Free Replicated Data Types that merge automatically
2. **How Automerge works** - Document-based CRDT library for local-first apps
3. **Local-first principles** - Offline-first, instant updates, seamless sync
4. **Bidirectional sync patterns** - Syncing state between app and data layer

## Time Estimate

This exercise should take approximately **45-60 minutes** to complete.

## Prerequisites

1. Basic TypeScript knowledge
2. Understanding of async/await
3. Familiarity with browser APIs (localStorage, IndexedDB concept)

## Setup Instructions

### 1. Install Dependencies

```bash
npm install
```

### 2. Start Development Server

```bash
npm run dev:stage3
```

### 3. Open in Browser

Navigate to `http://localhost:8002`

You'll see the game UI, but it won't work properly until you complete the TODOs!

## Exercise Overview

The incomplete code is in `src/automerge-adapter.ts`. There are **5 TODO sections** to complete:

### TODO #1: Initialize Repository (~5 min)

**File:** `automerge-adapter.ts` - `initRepository()` method

Create the Automerge repository with:
- `IndexedDBStorageAdapter` - For local persistence
- `WebSocketClientAdapter` - For network sync (optional)

```typescript
// What you need to add:
const storageAdapter = new IndexedDBStorageAdapter();
const networkAdapter = new WebSocketClientAdapter('wss://sync.automerge.org');
this.repo = new Repo({
  storage: storageAdapter,
  network: [networkAdapter],
});
```

### TODO #2: Load/Create Document (~15 min)

**File:** `automerge-adapter.ts` - `loadGameDocument()` method

Implement document loading:
1. Check localStorage for existing document ID
2. Load existing document OR create new one
3. Initialize document with default values
4. Set up change listener

Key APIs:
- `this.repo.find<GameDocument>(docUrl)` - Find existing document
- `this.repo.create<GameDocument>()` - Create new document
- `handle.whenReady()` - Wait for document to be ready
- `handle.change((doc) => { ... })` - Modify document
- `handle.on('change', callback)` - Listen for changes

### TODO #3: Sync FROM Automerge (~10 min)

**File:** `automerge-adapter.ts` - `syncFromAutomerge()` method

Convert Automerge document to game state:
1. Get document with `handle.docSync()`
2. Convert `Record<string, boolean>` to `Set<string>`
3. Build `OptimizedGameState` and `OptimizedGameConfig`
4. Call the callback

### TODO #4: Sync TO Automerge (~10 min)

**File:** `automerge-adapter.ts` - `syncToAutomerge()` method

Save game state to Automerge document:
1. Use `handle.change()` to modify document
2. Update live cells (add new, remove dead)
3. Update generation with conflict resolution (`Math.max`)
4. Update config and timestamp

### TODO #5: Toggle Cell (~5 min)

**File:** `automerge-adapter.ts` - `toggleCell()` method

Toggle a single cell:
1. Convert coordinates to key with `cellToKey({ x, y })`
2. Use `handle.change()` to toggle the cell state

## Testing Your Implementation

After completing each TODO, test your changes:

1. **TODO #1:** Check browser console for "Repository initialized" message
2. **TODO #2:** Check console for "Document loaded" or "Document created" messages
3. **TODO #3:** The game grid should render any saved state from previous sessions
4. **TODO #4:** Start the game, let it run a few generations, refresh the page - state should persist
5. **TODO #5:** Click on cells - they should toggle and persist after refresh

## Hints

### Understanding handle.change()

```typescript
// This is how you modify Automerge documents
this.handle.change((doc: GameDocument) => {
  // Inside this function, 'doc' is mutable
  // Changes are tracked automatically
  doc.generation = 5;
  doc.liveCells["5,10"] = true;
  delete doc.liveCells["3,4"];
});
```

### Understanding handle.docSync()

```typescript
// This gets the current document state (read-only)
const doc = this.handle.docSync();
console.log(doc.generation);  // Read values
// doc.generation = 5;  // ERROR: Can't modify, use handle.change() instead
```

### The isSyncing Flag

```typescript
// This prevents infinite loops:
// 1. We change document
// 2. Change triggers 'change' event
// 3. Event calls syncFromAutomerge()
// 4. Without isSyncing check, we'd sync back, triggering another event...

this.isSyncing = true;
try {
  this.handle.change((doc) => { ... });
} finally {
  this.isSyncing = false;
}
```

## Solution Reference

If you get stuck, the complete implementation is available in the `stage-3-local-first` branch:

```bash
git checkout stage-3-local-first
```

Compare your solution with the reference to see different approaches.

## Key Concepts

### Local-First Principles

1. **Offline-First**: Works completely without internet
2. **Instant Updates**: Changes happen immediately, no server round-trip
3. **Data Ownership**: User's data stays on their device
4. **Seamless Sync**: Changes merge automatically when online

### CRDT (Conflict-Free Replicated Data Type)

CRDTs are data structures that can be edited concurrently and merge automatically:
- No central server needed for conflict resolution
- All replicas converge to the same state
- Perfect for collaborative and offline-first apps

### Automerge Document Model

- Documents are immutable (changes create new versions)
- Full change history is maintained
- Changes from any source merge automatically
- Use `handle.change()` to make modifications

## Architecture

```
User Action → Game Engine → Automerge Adapter → Automerge Document → IndexedDB
                                                       ↓
                                               Change Event
                                                       ↓
                                            syncFromAutomerge()
                                                       ↓
                                               Game Engine → UI
```

## Troubleshooting

### "Repository not initialized" Error

Make sure TODO #1 is complete and `this.repo` is being set.

### Cells Not Toggling

Check TODO #5 - make sure `cellToKey` is called and `handle.change()` is used.

### State Not Persisting

Check TODOs #2 and #4 - document needs to be saved and synced properly.

### Infinite Loop / Browser Freezing

Make sure `isSyncing` flag is being checked in `syncFromAutomerge()`.

## Resources

- [Automerge Documentation](https://automerge.org/docs/)
- [Automerge Tutorial](https://automerge.org/docs/tutorial/)
- [CRDTs Explained](https://automerge.org/docs/concepts/)
- [Local-First Software](https://www.inkandswitch.com/local-first/)

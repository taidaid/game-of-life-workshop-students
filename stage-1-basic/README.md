# Stage 1: Basic Implementation (Student Skeleton)

> **Status**: 🧩 Skeleton (students implement Conway's rules)

## Overview

This folder contains a working UI + renderer + app wiring for Conway's Game of Life.

The **core simulation logic is intentionally incomplete** so students can implement the Game of Life rules themselves.

## What students should implement

Edit `src/game.ts` (and if you’re running directly from `index.html`, the browser loads `dist/stage-1-basic/src/game.js`).

Implement:

- Neighbor counting (8 neighbors: N, NE, E, SE, S, SW, W, NW)
- Conway’s rules:
  - **Survival**: a live cell survives with 2 or 3 neighbors
  - **Birth**: a dead cell becomes alive with exactly 3 neighbors
- Updating the grid each tick (compute into a new grid; don’t mutate while reading)
- Incrementing the generation counter

## Files

- `src/` — TypeScript source students should edit
- `dist/` — Javaby `index.html`
- `index.html` — runs the app (loads `dist/stage-1-basic/src/main.js`)

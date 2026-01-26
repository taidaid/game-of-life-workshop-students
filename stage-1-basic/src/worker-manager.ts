/**
 * Manager for Web Worker communication
 * Handles message passing between main thread and worker
 */

import { GameState } from '../../shared/types.js';

export interface WorkerResponse {
  type: 'result' | 'error';
  data?: {
    grid?: boolean[][];
    calculationTime?: number;
  };
  error?: string;
  id?: number; // Message ID for matching responses
}

export class WorkerManager {
  private worker: Worker | null = null;
  private pendingCallbacks: Map<number, (response: WorkerResponse) => void> = new Map();
  private messageId: number = 0;

  constructor() {
    try {
      // Workers need to reference the compiled .js file, not the .ts source
      // The path is relative to the compiled output location
      // import.meta.url will be something like: http://localhost:8001/dist/stage-1-basic/src/main.js
      // So ./worker.js resolves to: http://localhost:8001/dist/stage-1-basic/src/worker.js
      const currentScriptUrl = new URL(import.meta.url);
      const workerUrl = new URL('./worker.js', currentScriptUrl);
      
      console.log('Creating worker from URL:', workerUrl.href);
      console.log('Current script URL:', currentScriptUrl.href);
      
      this.worker = new Worker(workerUrl, {
        type: 'module',
      });
      this.worker.addEventListener('message', this.handleWorkerMessage.bind(this));
      this.worker.addEventListener('error', this.handleWorkerError.bind(this));
      
      console.log('Worker created successfully');
    } catch (error) {
      console.warn('Worker not available, falling back to main thread:', error);
      this.worker = null;
    }
  }

  /**
   * Handle messages from worker
   */
  private handleWorkerMessage(event: MessageEvent<WorkerResponse>): void {
    const response = event.data;
    const id = response.id;
    
    if (id === undefined) {
      console.warn('Worker response missing ID');
      return;
    }

    const callback = this.pendingCallbacks.get(id);
    if (callback) {
      callback(response);
    } else {
      console.warn(`No callback found for message ID: ${id}`);
    }
  }

  /**
   * Handle worker errors
   */
  private handleWorkerError(error: ErrorEvent): void {
    console.error('Worker error:', error.message || error);
    console.error('Worker error details:', {
      filename: error.filename,
      lineno: error.lineno,
      colno: error.colno,
    });
    // If worker fails to load, disable it
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
  }

  /**
   * Check if worker is available
   */
  isAvailable(): boolean {
    return this.worker !== null;
  }

  /**
   * Calculate next generation using worker
   */
  async calculateNextGeneration(
    state: GameState
  ): Promise<{ grid: boolean[][]; calculationTime: number }> {
    if (!this.worker) {
      throw new Error('Worker not available');
    }

    return new Promise((resolve, reject) => {
      const id = this.messageId++;
      this.pendingCallbacks.set(id, (response) => {
        this.pendingCallbacks.delete(id);
        if (response.type === 'error') {
          reject(new Error(response.error));
        } else {
          resolve({
            grid: response.data?.grid ?? [],
            calculationTime: response.data?.calculationTime ?? 0,
          });
        }
      });

      this.worker!.postMessage({
        type: 'calculate',
        data: {
          grid: state.grid,
          width: state.width,
          height: state.height,
        },
        id,
      });
    });
  }

  /**
   * Cleanup
   */
  destroy(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.pendingCallbacks.clear();
  }
}

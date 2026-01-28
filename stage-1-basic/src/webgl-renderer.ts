/**
 * WebGL-based renderer for Game of Life
 * Uses texture-based rendering for efficient GPU-accelerated display
 * 
 * =============================================================================
 * WEBGL OVERVIEW
 * =============================================================================
 * 
 * WebGL renders graphics using the GPU. The pipeline works like this:
 * 
 *   1. JavaScript sends vertex positions and textures to the GPU
 *   2. VERTEX SHADER: Processes each vertex, outputs screen position
 *   3. FRAGMENT SHADER: Runs per-pixel, outputs the final color
 * 
 * For Game of Life, we:
 *   - Draw a full-screen quad (rectangle) covering the canvas
 *   - Upload the grid as a texture (each cell = one pixel in the texture)
 *   - The fragment shader reads the texture and colors each cell
 * 
 * =============================================================================
 */

import { GameState } from '../../shared/types.js';

// =============================================================================
// SHADERS
// =============================================================================
// 
// Shaders are programs that run on the GPU, written in GLSL (similar to C).
// We have two shaders that work together:
//
// VERTEX SHADER: Runs once per vertex (corner of our rectangle).
//   - Input: vertex position from our buffer
//   - Output: gl_Position (where to draw) and v_texCoord (passed to fragment shader)
//
// FRAGMENT SHADER: Runs once per pixel.
//   - Input: v_texCoord (interpolated from vertices), uniforms (shared values)
//   - Output: gl_FragColor (the pixel's final RGBA color)
// =============================================================================

const VERTEX_SHADER_SOURCE = `
attribute vec2 a_position;
varying vec2 v_texCoord;

void main() {
  // Convert position [-1,1] to texture coordinates [0,1]
  v_texCoord = (a_position + 1.0) * 0.5;
  // Flip Y (WebGL Y=0 is bottom, texture Y=0 is top)
  v_texCoord.y = 1.0 - v_texCoord.y;
  
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER_SOURCE = `
precision mediump float;

uniform sampler2D u_texture;
uniform vec2 u_gridSize;
uniform float u_cellSize;
uniform vec3 u_aliveColor;
uniform vec3 u_deadColor;
uniform vec3 u_gridColor;
uniform bool u_showGrid;

varying vec2 v_texCoord;

void main() {
  // Calculate which cell this pixel belongs to
  vec2 cellCoord = floor(v_texCoord * u_gridSize);
  
  // Sample the texture at the cell's center
  vec2 texCoord = (cellCoord + 0.5) / u_gridSize;
  vec4 texel = texture2D(u_texture, texCoord);
  
  // =========================================================================
  // TODO 1: Determine the cell color based on alive/dead state
  // =========================================================================
  // The texture stores alive cells as R=255 (1.0) and dead cells as R=0 (0.0).
  // Check if texel.r > 0.5 to determine if the cell is alive.
  // Set 'color' to u_aliveColor if alive, otherwise u_deadColor.
  // 
  // Hint: You can use a ternary operator like in JavaScript:
  //       vec3 color = condition ? valueIfTrue : valueIfFalse;
  // =========================================================================
  vec3 color = u_deadColor; // Replace this line
  
  // Grid line drawing (provided for you)
  if (u_showGrid) {
    vec2 cellPos = fract(v_texCoord * u_gridSize);
    float gridLineWidth = clamp(max(0.5 / u_cellSize, 0.02), 0.02, 0.25);
    float distToEdge = min(min(cellPos.x, 1.0 - cellPos.x), min(cellPos.y, 1.0 - cellPos.y));
    float gridLineFactor = 1.0 - smoothstep(0.0, gridLineWidth, distToEdge);
    color = mix(color, u_gridColor, gridLineFactor);
  }
  
  gl_FragColor = vec4(color, 1.0);
}
`;

export class WebGLRenderer {
  private canvas: HTMLCanvasElement;
  private gl: WebGLRenderingContext;
  private cellSize: number;
  private aliveColor: string = '#000000';
  private deadColor: string = '#ffffff';
  private gridColor: string = '#e0e0e0';
  private showGrid: boolean = true;
  private minCellSize: number = 2;
  private maxCellSize: number = 10;
  private minCanvasWidth: number = 500;
  private minCanvasHeight: number = 500;

  // WebGL resources
  private program: WebGLProgram | null = null;
  private texture: WebGLTexture | null = null;
  private positionBuffer: WebGLBuffer | null = null;
  private indexBuffer: WebGLBuffer | null = null;
  private gridWidth: number = 0;
  private gridHeight: number = 0;

  // Uniform locations (pointers to shader variables)
  private uTextureLocation: WebGLUniformLocation | null = null;
  private uGridSizeLocation: WebGLUniformLocation | null = null;
  private uCellSizeLocation: WebGLUniformLocation | null = null;
  private uAliveColorLocation: WebGLUniformLocation | null = null;
  private uDeadColorLocation: WebGLUniformLocation | null = null;
  private uGridColorLocation: WebGLUniformLocation | null = null;
  private uShowGridLocation: WebGLUniformLocation | null = null;

  constructor(canvas: HTMLCanvasElement, cellSize: number = 10) {
    this.canvas = canvas;
    this.cellSize = cellSize;

    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (!gl) {
      throw new Error('WebGL is not supported in this browser');
    }
    this.gl = gl as WebGLRenderingContext;

    this.initWebGL();
    this.setupCanvas();
  }

  /**
   * Initialize all WebGL resources
   */
  private initWebGL(): void {
    const gl = this.gl;

    // Compile and link shaders into a program
    const vertexShader = this.compileShader(gl.VERTEX_SHADER, VERTEX_SHADER_SOURCE);
    const fragmentShader = this.compileShader(gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SOURCE);
    this.program = this.createProgram(vertexShader, fragmentShader);
    gl.useProgram(this.program);

    // Get locations for attributes and uniforms
    const positionLocation = gl.getAttribLocation(this.program, 'a_position');
    this.uTextureLocation = gl.getUniformLocation(this.program, 'u_texture');
    this.uGridSizeLocation = gl.getUniformLocation(this.program, 'u_gridSize');
    this.uCellSizeLocation = gl.getUniformLocation(this.program, 'u_cellSize');
    this.uAliveColorLocation = gl.getUniformLocation(this.program, 'u_aliveColor');
    this.uDeadColorLocation = gl.getUniformLocation(this.program, 'u_deadColor');
    this.uGridColorLocation = gl.getUniformLocation(this.program, 'u_gridColor');
    this.uShowGridLocation = gl.getUniformLocation(this.program, 'u_showGrid');

    // Create geometry buffers
    this.createQuadBuffers(positionLocation);
  }

  /**
   * Compile a GLSL shader
   */
  private compileShader(type: number, source: string): WebGLShader {
    const gl = this.gl;
    const shader = gl.createShader(type);
    if (!shader) throw new Error('Failed to create shader');

    gl.shaderSource(shader, source);
    gl.compileShader(shader);

    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const info = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(`Shader compilation failed: ${info}`);
    }
    return shader;
  }

  /**
   * Link vertex and fragment shaders into a program
   */
  private createProgram(vertexShader: WebGLShader, fragmentShader: WebGLShader): WebGLProgram {
    const gl = this.gl;
    const program = gl.createProgram();
    if (!program) throw new Error('Failed to create program');

    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const info = gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      throw new Error(`Program linking failed: ${info}`);
    }
    return program;
  }

  /**
   * Create vertex and index buffers for a full-screen quad
   * 
   * The quad covers clip space from (-1,-1) to (1,1):
   *   Vertex 2 (-1,1) -------- Vertex 3 (1,1)
   *        |                        |
   *        |                        |
   *   Vertex 0 (-1,-1) ------ Vertex 1 (1,-1)
   */
  private createQuadBuffers(positionLocation: number): void {
    const gl = this.gl;

    // Vertex positions for 4 corners
    const positions = new Float32Array([
      -1, -1,  // Vertex 0: bottom-left
       1, -1,  // Vertex 1: bottom-right
      -1,  1,  // Vertex 2: top-left
       1,  1,  // Vertex 3: top-right
    ]);

    this.positionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(positionLocation);
    gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);

    // Indices define two triangles: [0,1,2] and [2,1,3]
    const indices = new Uint16Array([0, 1, 2, 2, 1, 3]);

    this.indexBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  }

  /**
   * Set up canvas for high-DPI displays
   */
  private setupCanvas(): void {
    const dpr = window.devicePixelRatio || 1;
    let rect = this.canvas.getBoundingClientRect();
    
    if (rect.width === 0 || rect.height === 0) {
      const cssWidth = Number.parseFloat(this.canvas.style.width) || this.canvas.width / dpr;
      const cssHeight = Number.parseFloat(this.canvas.style.height) || this.canvas.height / dpr;
      rect = { width: cssWidth, height: cssHeight, left: 0, top: 0, right: cssWidth, bottom: cssHeight } as DOMRect;
    }

    this.canvas.width = rect.width * dpr;
    this.canvas.height = rect.height * dpr;
    this.canvas.style.width = `${rect.width}px`;
    this.canvas.style.height = `${rect.height}px`;
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }

  /**
   * Convert hex color to RGB values (0-1 range)
   */
  private hexToRgb(hex: string): [number, number, number] {
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    if (!result) return [0, 0, 0];
    return [
      Number.parseInt(result[1], 16) / 255,
      Number.parseInt(result[2], 16) / 255,
      Number.parseInt(result[3], 16) / 255,
    ];
  }

  // ===========================================================================
  // TEXTURE UPDATE
  // ===========================================================================
  // This method converts the Game of Life grid (2D array of booleans) into
  // a texture that the GPU can read. Each cell becomes one pixel in the texture.
  // ===========================================================================
  private updateTexture(grid: boolean[][]): void {
    const gl = this.gl;
    const width = grid[0]?.length || 0;
    const height = grid.length;
    if (width === 0 || height === 0) return;

    // Create new texture if needed
    if (!this.texture || this.gridWidth !== width || this.gridHeight !== height) {
      if (this.texture) gl.deleteTexture(this.texture);
      this.texture = gl.createTexture();
      this.gridWidth = width;
      this.gridHeight = height;
    }

    // =========================================================================
    // TODO 2: Convert the grid to texture data
    // =========================================================================
    // Create a Uint8Array with 4 bytes per cell (RGBA format).
    // For each cell in the grid:
    //   - If alive: set R=255, G=0, B=0, A=255
    //   - If dead:  set R=0,   G=0, B=0, A=255
    // 
    // The array should be: width * height * 4 bytes total
    // Index formula: (y * width + x) * 4 gives you the R byte for cell (x,y)
    // =========================================================================
    const data = new Uint8Array(width * height * 4);
    
    // Your code here: loop through grid and fill the data array
    // for (let y = 0; y < height; y++) {
    //   for (let x = 0; x < width; x++) {
    //     const index = ...
    //     const isAlive = grid[y][x];
    //     data[index] = ...     // R
    //     data[index + 1] = ... // G
    //     data[index + 2] = ... // B
    //     data[index + 3] = ... // A
    //   }
    // }

    // Upload texture to GPU
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  setCellSize(cellSize: number): void {
    this.cellSize = cellSize;
  }

  setColors(alive: string, dead: string, grid?: string): void {
    this.aliveColor = alive;
    this.deadColor = dead;
    if (grid) this.gridColor = grid;
  }

  setShowGrid(show: boolean): void {
    this.showGrid = show;
  }

  clear(): void {
    this.gl.clearColor(1, 1, 1, 1);
    this.gl.clear(this.gl.COLOR_BUFFER_BIT);
  }

  // ===========================================================================
  // RENDER
  // ===========================================================================
  // This method draws one frame. It:
  //   1. Updates the texture with current grid state
  //   2. Sets uniform values (data passed to shaders)
  //   3. Issues a draw call to render the quad
  // ===========================================================================
  render(state: GameState, showGrid: boolean = true): void {
    const gl = this.gl;
    this.showGrid = showGrid;

    this.updateTexture(state.grid);
    gl.useProgram(this.program);
    gl.clearColor(1, 1, 1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);

    // Bind texture to texture unit 0
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.uniform1i(this.uTextureLocation, 0);

    // =========================================================================
    // TODO 3: Set the uniform values
    // =========================================================================
    // Uniforms are values passed from JavaScript to the shaders.
    // Use these WebGL functions to set them:
    //   gl.uniform2f(location, x, y)     - for vec2 (two floats)
    //   gl.uniform1f(location, value)    - for float (one float)
    //   gl.uniform3f(location, r, g, b)  - for vec3 (three floats)
    //   gl.uniform1i(location, value)    - for int/bool (one integer)
    //
    // Set these uniforms:
    //   - u_gridSize: state.width, state.height
    //   - u_cellSize: this.cellSize
    //   - u_aliveColor: use this.hexToRgb(this.aliveColor)
    //   - u_deadColor: use this.hexToRgb(this.deadColor)
    //   - u_gridColor: use this.hexToRgb(this.gridColor)
    //   - u_showGrid: this.showGrid ? 1 : 0
    // =========================================================================
    const aliveRgb = this.hexToRgb(this.aliveColor);
    const deadRgb = this.hexToRgb(this.deadColor);
    const gridRgb = this.hexToRgb(this.gridColor);

    // Your code here: set the uniforms using the locations (this.uGridSizeLocation, etc.)
    // gl.uniform2f(this.uGridSizeLocation, ..., ...);
    // gl.uniform1f(this.uCellSizeLocation, ...);
    // gl.uniform3f(this.uAliveColorLocation, ..., ..., ...);
    // ... etc

    // Suppress unused variable warnings (remove these lines after implementing)
    void aliveRgb;
    void deadRgb;
    void gridRgb;

    // =========================================================================
    // TODO 4: Issue the draw call
    // =========================================================================
    // Draw the quad using indexed drawing:
    //   gl.drawElements(mode, count, type, offset)
    //   - mode: gl.TRIANGLES
    //   - count: 6 (we have 6 indices for 2 triangles)
    //   - type: gl.UNSIGNED_SHORT (our indices are Uint16)
    //   - offset: 0
    // =========================================================================
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indexBuffer);
    // Your code here: gl.drawElements(...)
  }

  canvasToGrid(x: number, y: number): { gridX: number; gridY: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const scaleX = rect.width / (this.canvas.width / dpr);
    const scaleY = rect.height / (this.canvas.height / dpr);
    const canvasX = (x - rect.left) / scaleX;
    const canvasY = (y - rect.top) / scaleY;
    return { gridX: Math.floor(canvasX / this.cellSize), gridY: Math.floor(canvasY / this.cellSize) };
  }

  calculateOptimalCellSize(gridWidth: number, gridHeight: number): number {
    const container = this.canvas.parentElement;
    let maxCanvasWidth: number;
    let maxCanvasHeight: number;

    if (container) {
      const containerRect = container.getBoundingClientRect();
      maxCanvasWidth = containerRect.width;
      maxCanvasHeight = Math.min(containerRect.height, window.innerHeight - 400);
    } else {
      maxCanvasWidth = window.innerWidth - 60;
      maxCanvasHeight = window.innerHeight - 400;
    }

    maxCanvasWidth = Math.max(100, maxCanvasWidth);
    maxCanvasHeight = Math.max(100, maxCanvasHeight);

    let optimalCellSize = Math.min(maxCanvasWidth / gridWidth, maxCanvasHeight / gridHeight);
    const minCellSizeForMinCanvas = Math.min(this.minCanvasWidth / gridWidth, this.minCanvasHeight / gridHeight);
    optimalCellSize = Math.max(optimalCellSize, minCellSizeForMinCanvas);

    if (gridWidth <= 100 && gridHeight <= 100) {
      const maxCellSizeThatFits = Math.min(maxCanvasWidth / gridWidth, maxCanvasHeight / gridHeight);
      if (maxCellSizeThatFits >= this.maxCellSize) {
        optimalCellSize = Math.max(optimalCellSize, this.maxCellSize);
      }
    }

    return Math.floor(Math.max(this.minCellSize, Math.min(this.maxCellSize, optimalCellSize)));
  }

  resize(width: number, height: number): void {
    this.cellSize = this.calculateOptimalCellSize(width, height);
    this.canvas.style.width = `${width * this.cellSize}px`;
    this.canvas.style.height = `${height * this.cellSize}px`;
    this.setupCanvas();
  }

  getCellSize(): number {
    return this.cellSize;
  }

  getCanvas(): HTMLCanvasElement {
    return this.canvas;
  }
}

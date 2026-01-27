/**
 * WebGL-based renderer for Game of Life
 * Uses texture-based rendering for efficient GPU-accelerated display
 */

import { GameState } from '../../shared/types.js';

// Vertex shader source
const VERTEX_SHADER_SOURCE = `
attribute vec2 a_position;

varying vec2 v_texCoord;

void main() {
  // Map position from [-1, 1] to [0, 1] for texture coordinates
  v_texCoord = (a_position + 1.0) * 0.5;
  // Flip Y coordinate (WebGL has Y=0 at bottom, textures have Y=0 at top)
  v_texCoord.y = 1.0 - v_texCoord.y;
  
  // Pass position directly (already in clip space)
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

// Fragment shader source
const FRAGMENT_SHADER_SOURCE = `
precision mediump float;

uniform sampler2D u_texture;
uniform vec2 u_gridSize;      // Grid dimensions (width, height)
uniform vec2 u_canvasSize;     // Canvas dimensions in pixels
uniform float u_cellSize;      // Cell size in CSS pixels
uniform vec3 u_aliveColor;     // RGB color for alive cells
uniform vec3 u_deadColor;      // RGB color for dead cells
uniform vec3 u_gridColor;      // RGB color for grid lines
uniform bool u_showGrid;       // Whether to show grid lines

varying vec2 v_texCoord;

void main() {
  // Calculate which cell this fragment belongs to
  vec2 cellCoord = floor(v_texCoord * u_gridSize);
  
  // Sample texture at cell center (add 0.5 to get center of pixel)
  vec2 texCoord = (cellCoord + 0.5) / u_gridSize;
  vec4 texel = texture2D(u_texture, texCoord);
  
  // Check if cell is alive (R channel > 0.5)
  bool isAlive = texel.r > 0.5;
  
  // Determine base color
  vec3 color = isAlive ? u_aliveColor : u_deadColor;
  
  // Draw grid lines if enabled
  if (u_showGrid) {
    // Calculate position within the cell (0.0 to 1.0 in texture space)
    vec2 cellPos = fract(v_texCoord * u_gridSize);
    
    // Check if we're on the outermost border (edge of the entire grid)
    bool isLeftEdge = cellCoord.x < 0.5;
    bool isRightEdge = cellCoord.x >= (u_gridSize.x - 0.5);
    bool isTopEdge = cellCoord.y < 0.5;
    bool isBottomEdge = cellCoord.y >= (u_gridSize.y - 0.5);
    bool isOuterBorder = (isLeftEdge && cellPos.x < 0.15) || 
                         (isRightEdge && cellPos.x > 0.85) ||
                         (isTopEdge && cellPos.y < 0.15) || 
                         (isBottomEdge && cellPos.y > 0.85);
    
    // Calculate grid line width in texture space
    // Grid line should be approximately 0.5 CSS pixels wide
    // Convert CSS pixels to texture space: 0.5 / u_cellSize
    float gridLineWidth = 0.5 / u_cellSize;
    
    // Ensure minimum visibility - don't let grid lines get too thin
    gridLineWidth = max(gridLineWidth, 0.02);
    
    // Make outer border thicker for better visibility
    float outerBorderWidth = isOuterBorder ? max(gridLineWidth * 2.0, 0.05) : gridLineWidth;
    
    // Clamp to reasonable bounds
    gridLineWidth = clamp(gridLineWidth, 0.02, 0.25);
    outerBorderWidth = clamp(outerBorderWidth, 0.05, 0.3);
    
    // Calculate distance to nearest cell edge
    float distToEdgeX = min(cellPos.x, 1.0 - cellPos.x);
    float distToEdgeY = min(cellPos.y, 1.0 - cellPos.y);
    float distToEdge = min(distToEdgeX, distToEdgeY);
    
    // Use appropriate width for outer border vs internal grid lines
    float effectiveWidth = isOuterBorder ? outerBorderWidth : gridLineWidth;
    
    // Use smoothstep for anti-aliased grid lines
    // This creates smoother, less janky grid lines that blend nicely
    float gridLineFactor = 1.0 - smoothstep(0.0, effectiveWidth, distToEdge);
    
    // Ensure minimum visibility for all grid lines
    // This prevents grid lines from becoming completely invisible
    if (distToEdge < effectiveWidth * 1.5) {
      gridLineFactor = max(gridLineFactor, 0.3);
    }
    
    // Ensure outer border is always clearly visible
    if (isOuterBorder) {
      gridLineFactor = max(gridLineFactor, 0.9);
    }
    
    // Blend grid color with cell color based on grid line factor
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

  // Uniform locations
  private uTextureLocation: WebGLUniformLocation | null = null;
  private uGridSizeLocation: WebGLUniformLocation | null = null;
  private uCanvasSizeLocation: WebGLUniformLocation | null = null;
  private uCellSizeLocation: WebGLUniformLocation | null = null;
  private uAliveColorLocation: WebGLUniformLocation | null = null;
  private uDeadColorLocation: WebGLUniformLocation | null = null;
  private uGridColorLocation: WebGLUniformLocation | null = null;
  private uShowGridLocation: WebGLUniformLocation | null = null;

  constructor(canvas: HTMLCanvasElement, cellSize: number = 10) {
    this.canvas = canvas;
    this.cellSize = cellSize;

    // Get WebGL context
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (!gl) {
      throw new Error('WebGL is not supported in this browser');
    }
    this.gl = gl as WebGLRenderingContext;

    // Initialize WebGL
    this.initWebGL();
    this.setupCanvas();
  }

  /**
   * Initialize WebGL resources
   */
  private initWebGL(): void {
    const gl = this.gl;

    // Compile shaders
    const vertexShader = this.compileShader(gl.VERTEX_SHADER, VERTEX_SHADER_SOURCE);
    const fragmentShader = this.compileShader(gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SOURCE);

    // Create program
    this.program = this.createProgram(vertexShader, fragmentShader);
    gl.useProgram(this.program);

    // Get attribute and uniform locations
    const positionLocation = gl.getAttribLocation(this.program, 'a_position');
    this.uTextureLocation = gl.getUniformLocation(this.program, 'u_texture');
    this.uGridSizeLocation = gl.getUniformLocation(this.program, 'u_gridSize');
    this.uCanvasSizeLocation = gl.getUniformLocation(this.program, 'u_canvasSize');
    this.uCellSizeLocation = gl.getUniformLocation(this.program, 'u_cellSize');
    this.uAliveColorLocation = gl.getUniformLocation(this.program, 'u_aliveColor');
    this.uDeadColorLocation = gl.getUniformLocation(this.program, 'u_deadColor');
    this.uGridColorLocation = gl.getUniformLocation(this.program, 'u_gridColor');
    this.uShowGridLocation = gl.getUniformLocation(this.program, 'u_showGrid');

    // Create full-screen quad buffers
    this.createQuadBuffers(positionLocation);
  }

  /**
   * Compile a shader
   */
  private compileShader(type: number, source: string): WebGLShader {
    const gl = this.gl;
    const shader = gl.createShader(type);
    if (!shader) {
      throw new Error('Failed to create shader');
    }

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
   * Create a shader program
   */
  private createProgram(vertexShader: WebGLShader, fragmentShader: WebGLShader): WebGLProgram {
    const gl = this.gl;
    const program = gl.createProgram();
    if (!program) {
      throw new Error('Failed to create program');
    }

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
   * Create buffers for full-screen quad
   */
  private createQuadBuffers(positionLocation: number): void {
    const gl = this.gl;

    // Create position buffer (full-screen quad in clip space)
    this.positionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.positionBuffer);
    const positions = new Float32Array([
      -1, -1,  // Bottom left
       1, -1,  // Bottom right
      -1,  1,  // Top left
       1,  1,  // Top right
    ]);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);

    // Enable and set up position attribute
    gl.enableVertexAttribArray(positionLocation);
    gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);

    // Create index buffer for triangles
    this.indexBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indexBuffer);
    const indices = new Uint16Array([
      0, 1, 2,  // First triangle
      2, 1, 3,  // Second triangle
    ]);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  }

  /**
   * Set up canvas for high-DPI displays
   */
  private setupCanvas(): void {
    const dpr = window.devicePixelRatio || 1;
    let rect = this.canvas.getBoundingClientRect();
    
    // If canvas is hidden (display: none), use CSS dimensions instead
    if (rect.width === 0 || rect.height === 0) {
      const cssWidth = Number.parseFloat(this.canvas.style.width) || this.canvas.width / dpr;
      const cssHeight = Number.parseFloat(this.canvas.style.height) || this.canvas.height / dpr;
      rect = {
        width: cssWidth,
        height: cssHeight,
        left: 0,
        top: 0,
        right: cssWidth,
        bottom: cssHeight,
      } as DOMRect;
    }

    // Set actual size in memory (scaled for DPR)
    this.canvas.width = rect.width * dpr;
    this.canvas.height = rect.height * dpr;

    // Scale the context back down using CSS
    this.canvas.style.width = `${rect.width}px`;
    this.canvas.style.height = `${rect.height}px`;

    // Set viewport to match canvas actual size
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }

  /**
   * Convert hex color to RGB array
   */
  private hexToRgb(hex: string): [number, number, number] {
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    if (!result) {
      return [0, 0, 0]; // Default to black
    }
    return [
      parseInt(result[1], 16) / 255,
      parseInt(result[2], 16) / 255,
      parseInt(result[3], 16) / 255,
    ];
  }

  /**
   * Create or update texture from grid data
   */
  private updateTexture(grid: boolean[][]): void {
    const gl = this.gl;
    const width = grid[0]?.length || 0;
    const height = grid.length;

    if (width === 0 || height === 0) {
      return;
    }

    // Create texture if it doesn't exist or if size changed
    if (!this.texture || this.gridWidth !== width || this.gridHeight !== height) {
      if (this.texture) {
        gl.deleteTexture(this.texture);
      }
      this.texture = gl.createTexture();
      this.gridWidth = width;
      this.gridHeight = height;
    }

    // Convert grid to texture data (RGBA format)
    const data = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const index = (y * width + x) * 4;
        const isAlive = grid[y][x];
        data[index] = isAlive ? 255 : 0;     // R
        data[index + 1] = 0;                  // G
        data[index + 2] = 0;                  // B
        data[index + 3] = 255;                // A
      }
    }

    // Upload texture data
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);

    // Set texture parameters
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  /**
   * Set the cell size
   */
  setCellSize(cellSize: number): void {
    this.cellSize = cellSize;
  }

  /**
   * Set colors for rendering
   */
  setColors(alive: string, dead: string, grid?: string): void {
    this.aliveColor = alive;
    this.deadColor = dead;
    if (grid) {
      this.gridColor = grid;
    }
  }

  /**
   * Set whether to show grid lines
   */
  setShowGrid(show: boolean): void {
    this.showGrid = show;
  }

  /**
   * Clear the entire canvas
   */
  clear(): void {
    const gl = this.gl;
    gl.clearColor(1, 1, 1, 1); // White background
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  /**
   * Render the entire game state
   */
  render(state: GameState, showGrid: boolean = true): void {
    const gl = this.gl;
    // Update stored value (used by setShowGrid method)
    this.showGrid = showGrid;

    // Update texture with grid data
    this.updateTexture(state.grid);

    // Use our shader program
    gl.useProgram(this.program);

    // Clear canvas
    gl.clearColor(1, 1, 1, 1); // White background
    gl.clear(gl.COLOR_BUFFER_BIT);

    // Bind texture
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.uniform1i(this.uTextureLocation, 0);

    // Set uniforms
    gl.uniform2f(this.uGridSizeLocation, state.width, state.height);
    gl.uniform2f(this.uCanvasSizeLocation, this.canvas.width, this.canvas.height);
    gl.uniform1f(this.uCellSizeLocation, this.cellSize);

    const aliveRgb = this.hexToRgb(this.aliveColor);
    const deadRgb = this.hexToRgb(this.deadColor);
    const gridRgb = this.hexToRgb(this.gridColor);

    gl.uniform3f(this.uAliveColorLocation, aliveRgb[0], aliveRgb[1], aliveRgb[2]);
    gl.uniform3f(this.uDeadColorLocation, deadRgb[0], deadRgb[1], deadRgb[2]);
    gl.uniform3f(this.uGridColorLocation, gridRgb[0], gridRgb[1], gridRgb[2]);
    gl.uniform1i(this.uShowGridLocation, this.showGrid ? 1 : 0);

    // Draw full-screen quad
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indexBuffer);
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
  }

  /**
   * Convert canvas coordinates to grid coordinates
   */
  canvasToGrid(x: number, y: number): { gridX: number; gridY: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    // Match the Canvas renderer's coordinate calculation
    const scaleX = rect.width / (this.canvas.width / dpr);
    const scaleY = rect.height / (this.canvas.height / dpr);

    const canvasX = (x - rect.left) / scaleX;
    const canvasY = (y - rect.top) / scaleY;

    const gridX = Math.floor(canvasX / this.cellSize);
    const gridY = Math.floor(canvasY / this.cellSize);

    return { gridX, gridY };
  }

  /**
   * Calculate optimal cell size to fit within viewport
   */
  calculateOptimalCellSize(gridWidth: number, gridHeight: number): number {
    const container = this.canvas.parentElement;
    let maxCanvasWidth: number;
    let maxCanvasHeight: number;

    if (container) {
      const containerRect = container.getBoundingClientRect();
      maxCanvasWidth = containerRect.width;
      const cssMaxHeight = window.innerHeight - 400;
      maxCanvasHeight = Math.min(containerRect.height, cssMaxHeight);
    } else {
      const containerPadding = 60;
      const controlsHeight = 300;
      const margin = 40;

      maxCanvasWidth = window.innerWidth - containerPadding;
      maxCanvasHeight = Math.min(
        window.innerHeight - controlsHeight - margin,
        window.innerHeight - 400
      );
    }

    maxCanvasWidth = Math.max(100, maxCanvasWidth);
    maxCanvasHeight = Math.max(100, maxCanvasHeight);

    const cellSizeByWidth = maxCanvasWidth / gridWidth;
    const cellSizeByHeight = maxCanvasHeight / gridHeight;

    let optimalCellSize = Math.min(cellSizeByWidth, cellSizeByHeight);

    const minCellSizeForMinCanvas = Math.min(
      this.minCanvasWidth / gridWidth,
      this.minCanvasHeight / gridHeight
    );

    optimalCellSize = Math.max(optimalCellSize, minCellSizeForMinCanvas);

    if (gridWidth <= 100 && gridHeight <= 100) {
      const maxCellSizeThatFits = Math.min(
        maxCanvasWidth / gridWidth,
        maxCanvasHeight / gridHeight
      );
      if (maxCellSizeThatFits >= this.maxCellSize) {
        optimalCellSize = Math.max(optimalCellSize, this.maxCellSize);
      }
    }

    optimalCellSize = Math.max(this.minCellSize, Math.min(this.maxCellSize, optimalCellSize));

    return Math.floor(optimalCellSize);
  }

  /**
   * Resize the canvas to fit the grid with responsive cell sizing
   */
  resize(width: number, height: number): void {
    const optimalCellSize = this.calculateOptimalCellSize(width, height);
    this.cellSize = optimalCellSize;

    const pixelWidth = width * this.cellSize;
    const pixelHeight = height * this.cellSize;

    this.canvas.style.width = `${pixelWidth}px`;
    this.canvas.style.height = `${pixelHeight}px`;

    this.setupCanvas();
  }

  /**
   * Get the current cell size
   */
  getCellSize(): number {
    return this.cellSize;
  }

  /**
   * Get the canvas element (for UI controller access)
   */
  getCanvas(): HTMLCanvasElement {
    return this.canvas;
  }
}

// PROTOTYPE — what two million small triangles cost a browser without three.js, by WebGL 2 and by WebGPU, each with the same corners and the same few
// lines of shader: webgpu-triangles.html?bench=webgl|webgpu&told=URL. Tells whether what the world costs more is the browser's or the library's.

const params = new URLSearchParams(location.search), kind = params.get("bench"), SIDE = 317, TIMES = Number(params.get("times") ?? 11), W = 1920, H = 1080, SECONDS = Number(params.get("seconds") ?? 3);
const canvas = document.createElement("canvas");
Object.assign(canvas, { width: W, height: H }); document.body.append(canvas);

const position = new Float32Array(SIDE * SIDE * 3), normal = new Float32Array(SIDE * SIDE * 3), uv = new Float32Array(SIDE * SIDE * 2), index = new Uint32Array((SIDE - 1) ** 2 * 6);
for (let j = 0, n = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) {
  const k = j * SIDE + i, x = i / (SIDE - 1), y = j / (SIDE - 1);
  position.set([x * 2 - 1, y * 2 - 1, 0.1 * Math.sin(i * 0.3) * Math.cos(j * 0.2)], 3 * k); normal.set([Math.sin(i), Math.cos(j), 1], 3 * k); uv.set([x, y], 2 * k);
  if (i < SIDE - 1 && j < SIDE - 1) { index.set([k, k + 1, k + SIDE, k + SIDE, k + 1, k + SIDE + 1], n); n += 6; }
}
/** Each copy a little further off than the last is drawn, so that all but the first are hidden. */
const matrix = (i: number) => new Float32Array([0.9, 0, 0, 0, 0, 0.9, 0, 0, 0, 0, 0.1, 0, 0.001 * i, 0, 0.3 + 0.03 * i, 1]);

async function webgl(): Promise<() => void> {
  const gl = canvas.getContext("webgl2", { antialias: true, powerPreference: "high-performance" })!, program = gl.createProgram()!;
  for (const [type, text] of [[gl.VERTEX_SHADER, `#version 300 es
    layout(location=0) in vec3 position; layout(location=1) in vec3 normal; layout(location=2) in vec2 uv; uniform mat4 m; out vec3 n; out vec2 t;
    void main() { gl_Position = m * vec4(position, 1.0); n = normal; t = uv; }`], [gl.FRAGMENT_SHADER, `#version 300 es
    precision highp float; in vec3 n; in vec2 t; out vec4 c; void main() { c = vec4(vec3(0.5 + 0.5 * dot(normalize(n), vec3(0.3, 0.5, 0.8))) * vec3(t, 1.0), 1.0); }`]] as const) { const s = gl.createShader(type)!; gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(program, s); }
  gl.linkProgram(program); gl.useProgram(program);
  [[position, 3], [normal, 3], [uv, 2]].forEach(([data, size], i) => { gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data as Float32Array<ArrayBuffer>, gl.STATIC_DRAW); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size as number, gl.FLOAT, false, 0, 0); });
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
  gl.enable(gl.DEPTH_TEST);
  const at = gl.getUniformLocation(program, "m"), all = Array.from({ length: TIMES }, (_, i) => matrix(i));
  return () => { gl.viewport(0, 0, W, H); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); for (const m of all) { gl.uniformMatrix4fv(at, false, m); gl.drawElements(gl.TRIANGLES, index.length, gl.UNSIGNED_INT, 0); } };
}

async function webgpu(): Promise<() => void> {
  const gpu = (navigator as any).gpu, device = await (await gpu.requestAdapter({ powerPreference: "high-performance" })).requestDevice(), context = canvas.getContext("webgpu") as any, format = gpu.getPreferredCanvasFormat();
  context.configure({ device, format });
  const module = device.createShaderModule({ code: `
    struct Out { @builtin(position) at: vec4f, @location(0) n: vec3f, @location(1) t: vec2f }
    @group(0) @binding(0) var<uniform> m: mat4x4f;
    @vertex fn corner(@location(0) position: vec3f, @location(1) normal: vec3f, @location(2) uv: vec2f) -> Out { return Out(m * vec4f(position, 1.0), normal, uv); }
    @fragment fn colour(i: Out) -> @location(0) vec4f { return vec4f(vec3f(0.5 + 0.5 * dot(normalize(i.n), vec3f(0.3, 0.5, 0.8))) * vec3f(i.t, 1.0), 1.0); }` });
  const pipeline = device.createRenderPipeline({
    layout: "auto", multisample: { count: 4 }, depthStencil: { format: "depth24plus", depthCompare: "less", depthWriteEnabled: true },
    vertex: { module, buffers: [[12, "float32x3"], [12, "float32x3"], [8, "float32x2"]].map(([arrayStride, f], shaderLocation) => ({ arrayStride, attributes: [{ shaderLocation, offset: 0, format: f }] })) }, fragment: { module, targets: [{ format }] },
  });
  const made = (data: ArrayBufferView, usage: number) => { const b = device.createBuffer({ size: data.byteLength, usage: usage | 8 }); device.queue.writeBuffer(b, 0, data); return b; };
  const buffers = [position, normal, uv].map((d) => made(d, 0x20)), indices = made(index, 0x10), groups = Array.from({ length: TIMES }, (_, i) => device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: made(matrix(i), 0x40) } }] }));
  const [smooth, depth] = [format, "depth24plus"].map((f) => device.createTexture({ size: [W, H], sampleCount: 4, format: f, usage: 0x10 }).createView());
  return () => {
    const encoder = device.createCommandEncoder(), pass = encoder.beginRenderPass({ colorAttachments: [{ view: smooth, resolveTarget: context.getCurrentTexture().createView(), loadOp: "clear", storeOp: "discard" }], depthStencilAttachment: { view: depth, depthClearValue: 1, depthLoadOp: "clear", depthStoreOp: "discard" } });
    pass.setPipeline(pipeline); buffers.forEach((b, i) => pass.setVertexBuffer(i, b)); pass.setIndexBuffer(indices, "uint32");
    for (const g of groups) { pass.setBindGroup(0, g); pass.drawIndexed(index.length); }
    pass.end(); device.queue.submit([encoder.finish()]);
  };
}

const draw = await (kind === "webgpu" ? webgpu() : webgl()), gaps: number[] = [];
await new Promise<void>((over) => { const from = performance.now(); let last = 0; const next = (): void => { const now = performance.now(); if (now - from > 1000) gaps.push(now - last); last = now; draw(); if (now - from < 1000 + 1000 * SECONDS) requestAnimationFrame(next); else over(); }; requestAnimationFrame(next); });
await fetch(params.get("told")!, { method: "POST", mode: "no-cors", body: JSON.stringify({ kind, backend: kind, draws: TIMES, triangles: (TIMES * index.length) / 3, shown: gaps.reduce((a, b) => a + b, 0) / gaps.length, shown99: gaps.sort((a, b) => a - b)[Math.floor(gaps.length * 0.99)] }) });
export {};

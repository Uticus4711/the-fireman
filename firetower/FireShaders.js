// ===== firetower/FireShaders.js =====
// Custom per-window GLSL fire (see §11). The engine's main render pass binds a single
// program for all objects, so a per-object custom shader is done as a dedicated pass
// that runs AFTER renderer3D.render(): we register the program via
// ProgramManager.createShaderProgram (as the design specifies) and draw one additive,
// camera-billboarded quad per on-fire window with per-window uniforms (uTime, uIntensity).
//
// If the program fails to compile/link on this GPU, Game falls back to box-overlay fire
// (FIRE_USE_SHADER stays false), so fire is always visible.

let FIRE_USE_SHADER = false; // set true by FireRenderer once the program is live

const FIRE_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aQuad;     // [-1,1] quad corners
uniform mat4 uVP;
uniform vec3 uCenter;
uniform vec3 uRight;
uniform vec3 uUp;
uniform vec2 uSize;
out vec2 vUV;
out float vFragDepth;   // MUST match the engine's logarithmic depth buffer
void main() {
    vUV = aQuad * 0.5 + 0.5;
    vec3 world = uCenter + uRight * (aQuad.x * uSize.x) + uUp * (aQuad.y * uSize.y);
    gl_Position = uVP * vec4(world, 1.0);
    vFragDepth = 1.0 + gl_Position.w;
}`;

const FIRE_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUV;
in float vFragDepth;          // matches the engine's logarithmic depth buffer
uniform float uTime;
uniform float uIntensity;
out vec4 fragColor;
const float FAR_PLANE = 10000.0; // must equal the engine's uFarPlane

// cheap value noise
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){
    vec2 i = floor(p), f = fract(p);
    vec2 u = f*f*(3.0-2.0*f);
    return mix(mix(hash(i+vec2(0,0)), hash(i+vec2(1,0)), u.x),
               mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), u.x), u.y);
}
float fbm(vec2 p){
    float v = 0.0, a = 0.5;
    for(int i=0;i<4;i++){ v += a*noise(p); p *= 2.0; a *= 0.5; }
    return v;
}

void main() {
    vec2 uv = vUV;                 // (0,0)=bottom-left, (1,1)=top
    float t = uTime;
    float n  = fbm(vec2(uv.x*3.0, uv.y*3.0 - t*2.2));
    float n2 = fbm(vec2(uv.x*6.0 + 5.0, uv.y*5.0 - t*3.0));

    // A burning WINDOW (like the 2D game): solid orange filling the lower cell,
    // with flame tongues licking up through the top — NOT a centered fireball.
    float fill    = smoothstep(1.05, 0.30, uv.y);                    // 1 at bottom → 0 near top
    float tongues = smoothstep(0.30, 0.78, n) * smoothstep(1.05, 0.40, uv.y);
    float flame   = clamp(fill + tongues * 0.85, 0.0, 1.0);

    // Keep the flame INSIDE the window: fade on all four edges so the additive glow
    // can't spill over the frame into the pilasters or the cells above/below.
    float edgeX = smoothstep(0.0, 0.11, uv.x) * smoothstep(1.0, 0.89, uv.x);
    float edgeTop = smoothstep(1.0, 0.80, uv.y);   // flames die before the top edge
    float edgeBot = smoothstep(0.0, 0.06, uv.y);   // meet the sill cleanly
    flame *= edgeX * edgeTop * edgeBot;
    flame *= 0.82 + 0.30 * n2;                  // flicker
    flame *= 0.6 + 0.6 * uIntensity;
    if (flame < 0.04) discard;

    // color: deep red → orange → yellow (NO white core, so it can't blow out)
    vec3 col = mix(vec3(0.55,0.06,0.0), vec3(1.0,0.42,0.04), smoothstep(0.0,0.5,flame));
    col = mix(col, vec3(1.0,0.78,0.18), smoothstep(0.55,0.95,flame));
    // modest additive so it reads as filled fire, not a glowing bulb
    fragColor = vec4(col * (0.65 + 0.45*flame), clamp(flame, 0.0, 1.0));
    // Write the SAME logarithmic depth the engine writes, so depth sorting is valid.
    gl_FragDepth = log2(vFragDepth) / log2(FAR_PLANE + 1.0);
}`;

class FireRenderer {
    constructor(renderer3D) {
        this.ok = false;
        try {
            this.gl = renderer3D.gl;
            // Drive GL state through the engine's manager so its state CACHE stays truthful
            // (raw gl.* calls desync it and corrupt the engine's later passes).
            this.gsm = renderer3D.glStateManager;
            this.program = renderer3D.programManager.createShaderProgram(
                FIRE_VERTEX, FIRE_FRAGMENT, "fireShader");
            const gl = this.gl;

            // Unit quad (two triangles).
            this.vao = gl.createVertexArray();
            gl.bindVertexArray(this.vao);
            this.vbo = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
                -1, -1, 1, -1, 1, 1,
                -1, -1, 1, 1, -1, 1,
            ]), gl.STATIC_DRAW);
            gl.enableVertexAttribArray(0);
            gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
            gl.bindVertexArray(null);

            this.u = {
                vp: gl.getUniformLocation(this.program, "uVP"),
                center: gl.getUniformLocation(this.program, "uCenter"),
                right: gl.getUniformLocation(this.program, "uRight"),
                up: gl.getUniformLocation(this.program, "uUp"),
                size: gl.getUniformLocation(this.program, "uSize"),
                time: gl.getUniformLocation(this.program, "uTime"),
                intensity: gl.getUniformLocation(this.program, "uIntensity"),
            };

            this._vp = Matrix4.create();
            this._view = Matrix4.create();
            this._proj = Matrix4.create();
            this.ok = true;
            FIRE_USE_SHADER = true;
        } catch (e) {
            console.warn("[FireRenderer] custom fire shader unavailable, using box fallback:", e);
            this.ok = false;
            FIRE_USE_SHADER = false;
        }
    }

    // fires: array of { x, y, z, intensity, phase }
    render(camera, fires, time) {
        if (!this.ok || !fires.length) return;
        const gl = this.gl;

        // EXACTLY match the main object pass (objectrenderer3D): aspect = Game.WIDTH/HEIGHT,
        // near 0.1, far 10000 — so fire fragments share the scene's depth values.
        const aspect = Game.WIDTH / Game.HEIGHT;
        const p = camera.position, t = camera.target, u = camera.up;
        // Matrix4.lookAt indexes its vectors as arrays ([0],[1],[2]).
        Matrix4.lookAt(this._view, [p.x, p.y, p.z], [t.x, t.y, t.z], [u.x, u.y, u.z]);
        Matrix4.perspective(this._proj, camera.fov, aspect, 0.1, 10000.0);
        Matrix4.multiply(this._vp, this._proj, this._view);

        // Camera-facing billboard basis.
        const fwd = camera.target.sub(camera.position).normalize();
        const right = fwd.cross(camera.up).normalize();
        const up = right.cross(fwd);

        // State via the engine's GLStateManager (keeps its cache truthful → no corruption):
        // transparent = blend on, depthTest LEQUAL (people occlude fire), back-cull.
        const gsm = this.gsm;
        gsm.setupState("transparent");
        gsm.setBlendFunc("SRC_ALPHA", "ONE");      // override to ADDITIVE (cache-tracked)
        gsm._setCapability("cullFace", false);     // billboard is double-sided (cache-tracked)

        gl.useProgram(this.program);
        gl.bindVertexArray(this.vao);
        gl.uniformMatrix4fv(this.u.vp, false, this._vp);
        gl.uniform3f(this.u.right, right.x, right.y, right.z);
        gl.uniform3f(this.u.up, up.x, up.y, up.z);

        const halfW = WINDOW_WIDTH * 0.51;   // fill more of the window width (still inside the frame)
        for (const f of fires) {
            const inten = Math.max(0.35, f.intensity);
            const halfH = WINDOW_HEIGHT * 0.47;   // bounded by the window; never taller than it
            // z=1.5: BEHIND the people (z=1.0), in FRONT of the dark interior (2.0).
            gl.uniform3f(this.u.center, f.x, f.y - WINDOW_HEIGHT * 0.02, 1.5);
            gl.uniform2f(this.u.size, halfW, halfH);
            gl.uniform1f(this.u.time, time + (f.phase || 0));
            gl.uniform1f(this.u.intensity, inten);
            gl.drawArrays(gl.TRIANGLES, 0, 6);
        }

        gl.bindVertexArray(null);
        // No raw state restore: the GLStateManager cache now reflects reality, so the engine's
        // next-frame setupState() calls correctly switch back from additive to its own state.
    }
}

// ===== firetower/CharacterBuilder.js =====
// Procedural humanoids built with GeometryBuilder (per spec) to translate the 2D game's
// drawn characters into 3D: each character is ONE mesh assembled from box parts, so it's
// a single positionable object. Reference for the art: game.js drawFirefighter / drawWindows.
//
// Returns a CharMesh: { setPosition(x,y,z), setVisible(bool), remove() }.

function _hexRGB(hex) {
    let h = (hex || "#ffffff").replace("#", "");
    if (h.length === 3) h = h.split("").map(c => c + c).join("");
    return [parseInt(h.substr(0, 2), 16) / 255, parseInt(h.substr(2, 2), 16) / 255, parseInt(h.substr(4, 2), 16) / 255];
}

// Accumulates box geometry into flat arrays for one GeometryBuilder mesh.
class _Body {
    constructor() {
        this.builder = new GeometryBuilder();
        this.vertices = [];
        this.normals = [];
        this.colors = [];
        this.indices = [];
    }
    // Axis-aligned box centered at (cx,cy,cz), size w×h×d, single color.
    box(cx, cy, cz, w, h, d, color) {
        const rgb = _hexRGB(color);
        const hw = w / 2, hh = h / 2, hd = d / 2;
        const b = this.vertices.length / 3;
        const corners = [
            [cx - hw, cy - hh, cz - hd], [cx + hw, cy - hh, cz - hd], [cx + hw, cy + hh, cz - hd], [cx - hw, cy + hh, cz - hd], // back  (z-)
            [cx - hw, cy - hh, cz + hd], [cx + hw, cy - hh, cz + hd], [cx + hw, cy + hh, cz + hd], [cx - hw, cy + hh, cz + hd], // front (z+)
        ];
        for (const c of corners) { this.vertices.push(c[0], c[1], c[2]); this.normals.push(0, 1, 0); this.colors.push(rgb[0], rgb[1], rgb[2]); }
        // Reference point at box center → GeometryBuilder winds each face outward.
        this.builder.setReferencePoint({ x: cx, y: cy, z: cz });
        const q = (a, b2, c2, d2) => this.builder.createQuad(this.indices, this.vertices, a, b2, c2, d2);
        q(b + 0, b + 1, b + 2, b + 3); // back
        q(b + 4, b + 5, b + 6, b + 7); // front
        q(b + 0, b + 4, b + 7, b + 3); // left
        q(b + 1, b + 5, b + 6, b + 2); // right
        q(b + 3, b + 2, b + 6, b + 7); // top
        q(b + 0, b + 1, b + 5, b + 4); // bottom
        return this;
    }
    build(world) {
        const obj = this.builder.createPhysicsObject(
            world, this.vertices, this.normals, this.colors, this.indices, 0, new Vector3(0, 0, 0));
        return new CharMesh(world, obj);
    }
}

class CharMesh {
    constructor(world, obj) {
        this.world = world;
        this.obj = obj;
        this._in = true;
        obj.transform.position.set(0, 0, 0); // render transform must be set explicitly
    }
    setPosition(x, y, z) { this.obj.transform.position.set(x, y, z); }
    setVisible(v) {
        if (v === this._in) return;
        this._in = v;
        if (v) this.world.addObject(this.obj); else this.world.removeObject(this.obj);
    }
    remove() { if (this._in) { this.world.removeObject(this.obj); this._in = false; } }
}

const SKIN_TONES = ["#d4a574", "#c4956a", "#e8c49a", "#b8845a", "#f0d4b0", "#a07050"];
const HAIR_COLORS = ["#2a1a0a", "#4a3020", "#6a4030", "#c8a030", "#1a0a00", "#8a3020", "#3a3a4a"];

const CharacterBuilder = {
    // Hero firefighter (~5 units tall). Gold helmet, blue-grey turnout, suspenders, boots.
    buildFirefighter(world) {
        const B = new _Body();
        // legs + boots
        B.box(-0.5, 0.9, 0, 0.85, 1.8, 0.85, "#1e3042");
        B.box(0.5, 0.9, 0, 0.85, 1.8, 0.85, "#1e3042");
        B.box(-0.5, 0.25, 0.15, 0.95, 0.55, 1.05, "#181820");
        B.box(0.5, 0.25, 0.15, 0.95, 0.55, 1.05, "#181820");
        // belt + buckle
        B.box(0, 1.75, 0, 2.25, 0.45, 1.15, "#1a1a22");
        B.box(0, 1.75, -0.6, 0.45, 0.45, 0.1, "#c8a830");
        // torso (turnout jacket)
        B.box(0, 2.8, 0, 2.3, 2.1, 1.15, "#2d4452");
        // gold suspenders (front)
        B.box(-0.55, 2.8, -0.58, 0.28, 2.0, 0.12, "#c8a830");
        B.box(0.55, 2.8, -0.58, 0.28, 2.0, 0.12, "#c8a830");
        // collar
        B.box(0, 3.9, -0.2, 0.9, 0.4, 0.9, "#ccdde0");
        // arms
        B.box(-1.35, 2.7, 0, 0.65, 1.9, 0.7, "#2d4452");
        B.box(1.35, 2.7, 0, 0.65, 1.9, 0.7, "#2d4452");
        B.box(-1.35, 1.65, 0, 0.6, 0.5, 0.7, "#2a3040"); // gloves
        B.box(1.35, 1.65, 0, 0.6, 0.5, 0.7, "#2a3040");
        // head
        B.box(0, 4.35, 0, 1.15, 1.15, 1.1, "#d4b896");
        // mustache + eyes
        B.box(0, 4.15, -0.56, 0.7, 0.18, 0.08, "#6a3020");
        B.box(-0.3, 4.5, -0.56, 0.18, 0.18, 0.06, "#1a1a22");
        B.box(0.3, 4.5, -0.56, 0.18, 0.18, 0.06, "#1a1a22");
        // helmet (dome + brim + badge)
        B.box(0, 5.1, 0.05, 1.55, 0.7, 1.5, "#c8a830");
        B.box(0, 4.85, 0, 1.85, 0.22, 1.7, "#b89820");
        B.box(0, 5.15, -0.78, 0.4, 0.4, 0.12, "#ffcc00");
        return B.build(world);
    },

    // Civilian seen in a window: arms thrown UP, waving (the distress pose).
    buildCivilian(world, clothingColor, skinTone, opts) {
        opts = opts || {};
        const skin = skinTone || SKIN_TONES[0];
        const hair = opts.hair || HAIR_COLORS[1];
        const female = opts.female != null ? opts.female : false;
        const B = new _Body();
        // legs
        B.box(-0.42, 0.7, 0, 0.6, 1.4, 0.6, "#2a2a38");
        B.box(0.42, 0.7, 0, 0.6, 1.4, 0.6, "#2a2a38");
        // torso (clothes)
        B.box(0, 2.2, 0, 1.7, 1.8, 0.9, clothingColor || "#446688");
        // Arms — pose varies per occupant so the windows don't all look identical.
        const pose = opts.pose || "both";
        const armUp = (s) => { B.box(s * 0.95, 3.0, 0, 0.4, 1.0, 0.5, skin); B.box(s * 1.2, 3.9, 0, 0.4, 1.1, 0.45, skin); };
        const armDown = (s) => { B.box(s * 1.0, 2.25, 0, 0.4, 1.5, 0.5, skin); };          // hanging at side
        const armFace = (s) => { B.box(s * 0.85, 2.9, -0.15, 0.4, 1.0, 0.5, skin); B.box(s * 0.5, 3.55, -0.3, 0.4, 0.5, 0.5, skin); }; // hands to face
        if (pose === "both") { armUp(-1); armUp(1); }
        else if (pose === "wave") { armUp(1); armDown(-1); }
        else { armFace(-1); armFace(1); }                                                  // "panic"
        // head
        B.box(0, 3.45, 0, 1.0, 1.0, 0.95, skin);
        // face
        B.box(-0.25, 3.55, -0.5, 0.16, 0.18, 0.05, "#1a1a22");
        B.box(0.25, 3.55, -0.5, 0.16, 0.18, 0.05, "#1a1a22");
        B.box(0, 3.25, -0.5, 0.3, 0.18, 0.05, "#5a2020"); // open mouth
        // hair
        B.box(0, 4.05, 0, 1.1, 0.5, 1.0, hair);
        if (female) { B.box(-0.55, 3.5, 0.1, 0.3, 1.1, 0.8, hair); B.box(0.55, 3.5, 0.1, 0.3, 1.1, 0.8, hair); }
        return B.build(world);
    },

    // Princess: dress + gold crown with jewels.
    buildPrincess(world, dressColor) {
        const B = new _Body();
        // dress (wider at the base)
        B.box(0, 1.0, 0, 2.0, 2.0, 1.0, dressColor || PRINCESS_DRESS_COLOR);
        B.box(0, 2.5, 0, 1.5, 1.2, 0.9, dressColor || PRINCESS_DRESS_COLOR);
        // raised arms
        B.box(-0.9, 3.1, 0, 0.38, 1.5, 0.45, "#e8c49a");
        B.box(0.9, 3.1, 0, 0.38, 1.5, 0.45, "#e8c49a");
        // head + face
        B.box(0, 3.7, 0, 1.0, 1.0, 0.95, "#e8c49a");
        B.box(-0.25, 3.8, -0.5, 0.15, 0.17, 0.05, "#1a1a22");
        B.box(0.25, 3.8, -0.5, 0.15, 0.17, 0.05, "#1a1a22");
        // long hair
        B.box(0, 4.3, 0, 1.1, 0.5, 1.0, "#6a4a2a");
        B.box(-0.55, 3.7, 0.1, 0.3, 1.2, 0.8, "#6a4a2a");
        B.box(0.55, 3.7, 0.1, 0.3, 1.2, 0.8, "#6a4a2a");
        // gold crown with jewels
        B.box(0, 4.75, 0, 1.15, 0.45, 1.05, CROWN_COLOR);
        B.box(-0.35, 5.0, 0, 0.18, 0.3, 0.18, CROWN_COLOR);
        B.box(0, 5.05, 0, 0.18, 0.4, 0.18, CROWN_COLOR);
        B.box(0.35, 5.0, 0, 0.18, 0.3, 0.18, CROWN_COLOR);
        B.box(0, 4.78, -0.54, 0.16, 0.16, 0.06, "#ff4488"); // jewel
        return B.build(world);
    },

    // Bikini beer vendor with blonde ponytail.
    buildVendor(world) {
        const B = new _Body();
        B.box(-0.45, 0.9, 0, 0.55, 1.8, 0.55, "#d4a87a");   // legs
        B.box(0.45, 0.9, 0, 0.55, 1.8, 0.55, "#d4a87a");
        B.box(0, 2.4, 0, 1.5, 1.9, 0.85, "#d4a87a");          // torso (skin)
        B.box(0, 3.0, -0.42, 1.55, 0.55, 0.1, "#39ff14");     // bikini top (neon green)
        B.box(0, 1.7, -0.42, 1.55, 0.5, 0.1, "#ff69b4");      // bikini bottom (pink)
        B.box(-1.0, 2.4, 0, 0.4, 1.7, 0.45, "#d4a87a");       // arms
        B.box(1.0, 2.4, 0, 0.4, 1.7, 0.45, "#d4a87a");
        B.box(0, 3.7, 0, 1.0, 1.0, 0.95, "#e8c49a");          // head
        B.box(0, 4.2, 0, 1.05, 0.5, 1.0, "#f0d060");          // blonde hair
        B.box(0, 3.7, 0.7, 0.45, 1.2, 0.45, "#f0d060");       // ponytail (behind)
        return B.build(world);
    },

    // Charred, soaked evacuee that walks out.
    buildEvacuee(world) {
        const B = new _Body();
        B.box(-0.42, 0.7, 0, 0.6, 1.4, 0.6, "#3a3030");
        B.box(0.42, 0.7, 0, 0.6, 1.4, 0.6, "#3a3030");
        B.box(0, 2.2, 0, 1.7, 1.8, 0.9, "#5a4a4a");
        B.box(-1.1, 2.2, 0, 0.4, 1.6, 0.45, "#c9a98f");
        B.box(1.1, 2.2, 0, 0.4, 1.6, 0.45, "#c9a98f");
        B.box(0, 3.45, 0, 1.0, 1.0, 0.95, "#c9a98f");
        B.box(0, 4.0, 0, 1.05, 0.45, 1.0, "#2a2020");
        return B.build(world);
    },
};

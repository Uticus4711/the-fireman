// ===== firetower/BuildingGenerator.js =====
// Procedural building: floors of front-facing windows on a grid (see §5/§6).
// We model the playable front facade (floors × columns of windows), matching the
// original game's 2D window grid. Each window is a frame + glass box; fire is an
// additive-looking colored box overlay; occupants render as box humanoids.

// Small deterministic RNG so a seed reproduces a building (host/guest parity).
class SeededRandom {
    constructor(seed) { this.s = (seed >>> 0) || 1; }
    random() {
        // xorshift32
        let x = this.s;
        x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
        this.s = x >>> 0;
        return this.s / 4294967296;
    }
    int(n) { return Math.floor(this.random() * n); }
    pick(arr) { return arr[this.int(arr.length)]; }
}

// Create a static decorative box and place it by setting transform.position DIRECTLY.
// (ActionPhysicsBox3D stores the constructor position on the physics body, which only
// syncs to the render transform when the world steps — these static boxes never step,
// so we must set the render transform ourselves, exactly like MeshGroup does for people.)
function makeStaticBox(world, w, h, d, x, y, z, color) {
    const o = new ActionPhysicsBox3D(w, h, d, 0, new Vector3(x, y, z), color);
    o.transform.position.set(x, y, z);
    world.addObject(o);
    return o;
}

class GridCell {
    constructor(col, floorNumber) {
        this.x = col;
        this.floorNumber = floorNumber;
        this.state = 'available';   // 'available' | 'occupied' | 'burned' | 'renovating'
        this.occupant = null;       // TenantActor-like { type, princess, group }
        this.window = null;         // BuildingWindow
    }
    get isOnFire() { return this.window && this.window.state === 'on_fire'; }
    get isOccupied() { return this.state === 'occupied'; }
}

class BuildingWindow {
    constructor(world, cell, x, y) {
        this.world = world;
        this.gridCell = cell;
        this.x = x;     // world X of window center
        this.y = y;     // world Y of window center
        this.z = 0;     // facade plane
        this.state = 'intact';      // 'intact' | 'on_fire' | 'extinguished' | 'destroyed'
        this.fireIntensity = 0;
        this.firePhase = Math.random() * 10; // per-window uTime offset for the GLSL fire

        // Frame border (z=2.15) + dark interior recess (z=2.0), BOTH behind the occupant
        // (z=1.0) and the fire (z<1), so windows read as openings with a person inside.
        this.frame = makeStaticBox(world, WINDOW_WIDTH + 1.0, WINDOW_HEIGHT + 1.0, 0.3, x, y, 2.15, WINDOW_FRAME_COLOR);
        this.glass = makeStaticBox(world, WINDOW_WIDTH, WINDOW_HEIGHT, 0.3, x, y, 2.0, WINDOW_INTACT_COLOR);
        // Sill in FRONT of the occupant (z<1.0) so only their upper body shows, like the 2D game.
        this.sill = makeStaticBox(world, WINDOW_WIDTH + 1.0, 1.5, 0.8, x, y - WINDOW_HEIGHT / 2 + 0.45, 0.8, WINDOW_FRAME_COLOR);

        this.fireMesh = null;   // added when on fire
        this.npc = null;        // MeshGroup occupant
    }

    setOccupant(npcGroup) {
        this.npc = npcGroup;
        // Stand the person in the opening, in front of the dark recess so they're visible.
        if (npcGroup) npcGroup.setPosition(this.x, this.y - WINDOW_HEIGHT / 2, 1.0);
    }

    setOnFire() {
        if (this.state !== 'intact') return;
        this.state = 'on_fire';
        this.fireIntensity = 0.15;
        this._ensureFireMesh();
        // Keep the trapped person VISIBLE in the flames (the emotional core of the game).
    }

    _ensureFireMesh() {
        // The animated GLSL fire pass draws the flames — no box needed when it's active.
        if (FIRE_USE_SHADER || this.fireMesh) return;
        // Fallback only (shader unavailable): a box at z=1.5 (behind person 1.0, front of wall 6).
        this.fireMesh = makeStaticBox(this.world, WINDOW_WIDTH, WINDOW_HEIGHT, 0.5,
            this.x, this.y, 1.5, FIRE_COLOR_LOW);
    }

    _removeFireMesh() {
        if (this.fireMesh) {
            this.world.removeObject(this.fireMesh);
            this.fireMesh = null;
        }
    }

    // Hose drains intensity only. SimulationManager owns the lifecycle transitions.
    extinguish(dt) {
        if (this.state === 'on_fire') {
            this.fireIntensity = Math.max(0, this.fireIntensity - FIRE_EXTINGUISH_RATE * dt);
        }
    }

    // Called by sim each tick to reflect intensity visually.
    refreshFireVisual() {
        if (this.state === 'on_fire' && this.fireMesh) {
            // Grow the fire box a touch with intensity for feedback.
            const s = 1 + this.fireIntensity * 0.6;
            this.fireMesh.transform.scale && this.fireMesh.transform.scale.set(s, s, 1);
        }
    }

    markExtinguished() {
        this.state = 'extinguished';
        this._removeFireMesh();
        this.glass.transform.position.set(this.x, this.y, 2.0);
    }

    setDestroyed() {
        this.state = 'destroyed';
        this.fireIntensity = 0;
        this._removeFireMesh();
        if (this.npc) { this.npc.remove(); this.npc = null; }
        // Recolor by swapping the glass for a charred pane.
        this.world.removeObject(this.glass);
        this.glass = makeStaticBox(this.world, WINDOW_WIDTH, WINDOW_HEIGHT, 0.3, this.x, this.y, 2.0, WINDOW_DESTROYED_COLOR);
    }

    reset() {
        // Renovation finished: window is intact again.
        this.state = 'intact';
        this.fireIntensity = 0;
        this._removeFireMesh();
        this.world.removeObject(this.glass);
        this.glass = makeStaticBox(this.world, WINDOW_WIDTH, WINDOW_HEIGHT, 0.3, this.x, this.y, 2.0, WINDOW_INTACT_COLOR);
    }
}

class Building {
    constructor(world) {
        this.world = world;
        this.floors = [];     // { floorNumber, cells: GridCell[] }
        this.staticParts = []; // walls/slabs
        this.topY = 0;
        this.rng = null;       // SeededRandom, set by the generator (deterministic growth)
        this.generator = null; // BuildingGenerator (for appending floors)
        this.backWall = null;
    }

    get width() { return BUILDING_WIDTH; }

    // Phase 6: grow the building one floor (up to MAX_FLOORS). Deterministic via rng.
    grow() {
        if (this.floors.length >= MAX_FLOORS) return false;
        this.generator._buildFloor(this.world, this, this.rng, this.floors.length);
        this.topY = this.floors.length * FLOOR_HEIGHT;
        this._resizeBackWall();
        return true;
    }

    // The solid building body: a slate facade panel (windows are dark insets on it),
    // vertical edge pilasters, and a roof cap — all just behind the window recesses so
    // the front light hits them and the tower reads as a real mass, not floating frames.
    _resizeBackWall() {
        for (const p of (this._shell || [])) this.world.removeObject(p);
        this._shell = [];
        const cx = BUILDING_WIDTH / 2;
        const h = this.floors.length * FLOOR_HEIGHT;     // facade top (roofline)
        const w = BUILDING_WIDTH;
        // Facade panel: ground (y=0) up to the roofline, full width, lit slate.
        this._shell.push(makeStaticBox(this.world, w + 1.5, h + 1.0, 1.0, cx, h / 2 - 0.5, FACADE_Z, FACADE_COLOR));
        // Edge pilasters (slightly proud of the facade).
        this._shell.push(makeStaticBox(this.world, 2.2, h + 1.0, 1.4, -0.5, h / 2 - 0.5, FACADE_Z - 0.3, COLUMN_COLOR));
        this._shell.push(makeStaticBox(this.world, 2.2, h + 1.0, 1.4, w + 0.5, h / 2 - 0.5, FACADE_Z - 0.3, COLUMN_COLOR));
        // Roof cap with a small overhang.
        this._shell.push(makeStaticBox(this.world, w + 5, 2.2, 2.0, cx, h + 1.0, FACADE_Z - 0.3, ROOF_COLOR));
        // keep a handle for back-compat (first piece)
        this.backWall = this._shell[0];
    }

    // Static night environment behind/around the tower: ground, sky-gradient bands,
    // distant skyline silhouettes, and stars. Built once (does not grow with floors).
    // Signature reminder: makeStaticBox(world, w, h, d, x, y, z, color).
    buildEnvironment(world, rng) {
        const cx = BUILDING_WIDTH / 2;

        // --- Sky gradient: stacked horizontal bands far behind everything (z deep+) ---
        for (const b of SKY_BANDS) {
            const h = b.y1 - b.y0;
            makeStaticBox(world, 420, h, 1.0, cx, (b.y0 + b.y1) / 2, 46, b.color);
        }

        // --- Stars: tiny bright specks just in front of the sky bands ---
        for (let i = 0; i < 70; i++) {
            const sx = -150 + rng.random() * 360;
            const sy = 20 + rng.random() * 95;
            const s = 0.35 + rng.random() * 0.4;
            makeStaticBox(world, s, s, 0.5, sx, sy, 44, STAR_COLOR);
        }

        // --- Distant skyline silhouettes flanking the tower (behind the facade) ---
        const placeSkyline = (x0, x1) => {
            let x = x0;
            while (x < x1) {
                const bw = 6 + rng.random() * 8;
                const bh = 9 + rng.random() * 24;
                makeStaticBox(world, bw, bh, 4, x + bw / 2, bh / 2, 9, SKYLINE_COLOR);
                // a few lit windows on the silhouette
                for (let r = 0; r < bh - 4; r += 4) {
                    for (let c = 0; c < bw - 3; c += 3) {
                        if (rng.random() < 0.35) {
                            makeStaticBox(world, 0.9, 0.9, 0.4, x + 1.5 + c, 2 + r, 8.6, SKYLINE_WINDOW_COLOR);
                        }
                    }
                }
                x += bw + 1 + rng.random() * 3;
            }
        };
        placeSkyline(-78, -4);
        placeSkyline(BUILDING_WIDTH + 4, BUILDING_WIDTH + 78);

        // --- Ground: wide dark street, top surface at y=0 (building + firefighter stand here) ---
        makeStaticBox(world, 420, 34, 40, cx, -17, -8, GROUND_COLOR);
    }

    allCells() {
        const out = [];
        for (const f of this.floors) for (const c of f.cells) out.push(c);
        return out;
    }

    adjacentCells(cell) {
        const out = [];
        const floor = this.floors[cell.floorNumber];
        if (!floor) return out;
        if (cell.x > 0) out.push(floor.cells[cell.x - 1]);
        if (cell.x < GRID_COLS - 1) out.push(floor.cells[cell.x + 1]);
        const up = this.floors[cell.floorNumber + 1];
        const down = this.floors[cell.floorNumber - 1];
        if (up) out.push(up.cells[cell.x]);
        if (down) out.push(down.cells[cell.x]);
        return out;
    }

    cellWorldPos(cell) {
        const x = cell.x * GRID_CELL_SIZE + GRID_CELL_SIZE / 2;
        const y = cell.floorNumber * FLOOR_HEIGHT + WINDOW_OFFSET_Y + WINDOW_HEIGHT / 2;
        return { x, y };
    }
}

const TENANT_TYPES = [
    { id: 1, name: "Coffee Shop", color: "#8B4513" },
    { id: 2, name: "Restaurant", color: "#DC143C" },
    { id: 3, name: "Office Space", color: "#4169E1" },
    { id: 4, name: "Gym", color: "#FF4500" },
    { id: 5, name: "Library", color: "#DEB887" },
    { id: 6, name: "Apartment", color: "#FFD700" },
    { id: 7, name: "Retail Store", color: "#FF69B4" },
    { id: 8, name: "Daycare", color: "#00CED1" },
    { id: 9, name: "Clinic", color: "#FFFFFF" },
    { id: 10, name: "Bar", color: "#9932CC" },
    { id: 11, name: "Laundromat", color: "#87CEEB" },
    { id: 12, name: "Tech Startup", color: "#00FF7F" },
    { id: 13, name: "Hotel", color: "#B22222" },
    { id: 14, name: "Bank", color: "#F5DEB3" },
    { id: 15, name: "Pharmacy", color: "#228B22" },
    { id: 16, name: "Bakery", color: "#D2691E" },
    { id: 17, name: "Art Gallery", color: "#FFE4E1" },
    { id: 18, name: "Arcade", color: "#FF1493" },
    { id: 19, name: "Hair Salon", color: "#FFB6C1" },
    { id: 20, name: "Warehouse", color: "#808080" },
];

class BuildingGenerator {
    constructor() {}

    // generate(seed, floorCount) -> Building
    generate(world, seed, floorCount) {
        const rng = new SeededRandom(seed);
        const building = new Building(world);
        building.rng = rng;
        building.generator = this;
        building.topY = floorCount * FLOOR_HEIGHT;

        building.buildEnvironment(world, rng);   // sky / stars / skyline / ground (behind the tower)

        for (let f = 0; f < floorCount; f++) {
            this._buildFloor(world, building, rng, f);
        }
        building._resizeBackWall();

        // Place 3 princesses in distinct occupied cells across random floors.
        PrincessManager.place(world, building, rng);

        return building;
    }

    _buildFloor(world, building, rng, f) {
        const floor = { floorNumber: f, cells: [] };

        // Thin floor divider flush with the facade (not a deep slab that protrudes/angles).
        const slab = makeStaticBox(world, BUILDING_WIDTH + 3, 0.5, 1.0,
            BUILDING_WIDTH / 2, f * FLOOR_HEIGHT, 2.4, FLOOR_SLAB_COLOR);
        building.staticParts.push(slab);

        for (let c = 0; c < GRID_COLS; c++) {
            const cell = new GridCell(c, f);
            const pos = building.cellWorldPos(cell);
            cell.window = new BuildingWindow(world, cell, pos.x, pos.y);

            // ~60% of cells start occupied.
            if (rng.random() < 0.6) {
                const type = rng.pick(TENANT_TYPES);
                const npc = CharacterBuilder.buildCivilian(world, type.color, rng.pick(SKIN_TONES), {
                    pose: rng.pick(["both", "both", "wave", "panic"]),  // mostly arms-up, some variety
                    female: rng.random() < 0.5,
                    hair: rng.pick(HAIR_COLORS),
                });
                cell.occupant = { type, princess: false, group: npc };
                cell.window.setOccupant(npc);
                cell.state = 'occupied';
            }
            floor.cells.push(cell);
        }
        building.floors.push(floor);
    }
}

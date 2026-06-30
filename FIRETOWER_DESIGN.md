# THE HARD WAY: FIRETOWER — Implementation Document

## 0. GAME OVERVIEW

**The Hard Way: FireTower** is a 3D firefighting + tower-sim game built on **ActionEngineJS**. The player controls a firefighter who uses his "natural source" (urine stream) to extinguish fires in a procedurally generated high-rise building. A SimTower-style simulation runs in the background — tenants move in, fires start, cells burn, renovations happen. The player's only job: hose down fires for a high score before the building falls.

**Key technologies used:**
- `ActionRenderer3D` — all 3D rendering
- `ActionPhysicsWorld3D` — building collision, debris
- `GeometryBuilder` — procedural building mesh generation
- `ActionSprite3D` — effects only (fire, smoke, particles, text labels)
- Custom GLSL shader via `ProgramManager` — per-window fire
- `ActionNetManagerP2P` — P2P room joining
- `ActionSim*` (Client/Server/Transports) — authoritative 2-player co-op
- `SyncSystem` — background sim state (building fires, tenants)
- Custom `ActionFirefighterController` — 1-axis movement controller

---

## 1. FILE STRUCTURE

```
C:\git copy folder\the fireman\
├── index.html                             ← add new script loads
│
├── firetower/
│   ├── Constants.js                       ← ALL shared game constants
│   ├── Game.js                            ← main game class (orchestrator)
│   ├── FirefighterController.js           ← custom 1-axis controller
│   ├── BuildingGenerator.js               ← procedural building + mesh
│   ├── FloorGrid.js                       ← grid data structure per floor
│   ├── BuildingWindow.js                  ← window mesh + fire state
│   ├── SimulationManager.js               ← background sim (fires + tenants)
│   ├── HoseVisual.js                      ← parabolic stream mesh
│   ├── DebrisSpawner.js                   ← falling debris in 3D
│   ├── BirdActor.js                       ← burning birds (Sprite3D)
│   ├── BeerVendor.js                      ← vendor NPC (3D mesh + AI)
│   ├── TenantActor.js                     ← tenant data (minimal)
│   ├── TenantTypes.js                     ← 20 type definitions
│   ├── PrincessManager.js                 ← 3 princess spawn/rescue logic
│   ├── CharacterBuilder.js                ← procedural 3D humanoids
│   ├── FireShaders.js                     ← custom GLSL fire shaders
│   ├── FireSession.js                     ← networking composition
│   ├── FireContext.js                      ← offline/networked seam
│   └── PlayerEntity.js                    ← ActionSim entity wrapper
```

All constants go in `Constants.js` (shared across files) OR at the top of each file as `const` blocks.

---

## 2. CONSTANTS (Constants.js)

```javascript
// ===== BUILDING =====
export const INITIAL_FLOORS = 5;
export const MAX_FLOORS = 10;
export const FLOOR_HEIGHT = 8;            // world units per floor
export const BUILDING_WIDTH = 60;          // total building width
export const BUILDING_DEPTH = 30;          // building depth (Z axis)
export const GRID_CELL_SIZE = 6;           // width of one grid cell
export const GRID_COLS = 10;               // cells per row
export const GRID_ROWS = 5;                // cells per column (depth)
export const WINDOW_WIDTH = 4.5;
export const WINDOW_HEIGHT = 5;
export const WINDOW_OFFSET_Y = 1.5;        // window start above floor

// ===== CHARACTER =====
export const MOVEMENT_SPEED = 25;          // units/sec
export const HP_MAX = 100;
export const PE_MAX = 100;
export const HOSE_COST_PER_SEC = 5;        // PE/sec while firing
export const DOWNED_BLEEDOUT_TIME = 30;    // seconds
export const DOWNED_REVIVE_TIME = 3;       // seconds to revive teammate
export const DOWNED_REVIVE_HP = 25;        // HP restored on revive
export const DOWNED_REVIVE_RADIUS = 4;     // interaction range

// ===== HOSE =====
export const HOSE_GRAVITY = 9.8;
export const HOSE_MAX_DISTANCE = 40;
export const AIM_SPEED = 1.5;              // rad/s
export const AIM_MIN_ANGLE = 0;            // radians
export const AIM_MAX_ANGLE = Math.PI / 2;

// ===== FIRE SIMULATION =====
export const FIRE_START_CHANCE_BASE = 0.003;   // per occupied cell per physics tick (escalates)
export const FIRE_START_CHANCE_MAX = 0.015;    // max after full difficulty ramp
export const FIRE_DIFFICULTY_RAMP_TIME = 300;  // seconds of game time to reach max difficulty
export const FIRE_SPREAD_INTERVAL = 3;         // sim-seconds between spread
export const FIRE_SPREAD_CHANCE = 0.3;         // per adjacent cell
export const FIRE_GROWTH_RATE = 0.05;          // intensity/sec
export const FIRE_EXTINGUISH_RATE = 0.5;       // intensity reduction per dt while hosing
export const RENOVATION_TIME = 8;              // sim-seconds
export const SIM_TICK_RATE = 2;                // sim ticks per real second

// ===== DEBRIS =====
export const DEBRIS_SPAWN_INTERVAL_BASE = 3;           // seconds between debris (escalates)
export const DEBRIS_SPAWN_INTERVAL_MIN = 0.8;          // fastest debris rate
export const DEBRIS_DAMAGE = 10;                        // HP lost on hit
export const DEBRIS_STUN_DURATION = 1.5;               // seconds stunned
export const DEBRIS_SCORE_PENALTY = -50;                // score penalty on hit
export const DEBRIS_FALL_SPEED = 15;

// ===== BEER VENDOR =====
export const VENDOR_SPAWN_INTERVAL = 30;     // seconds between vendor visits
export const VENDOR_WALK_SPEED = 8;
export const BEER_COST = 100;                // score cost
export const BEER_PE_RESTORE = 100;          // PE restored

// ===== BIRDS =====
export const BIRD_SPAWN_INTERVAL = 8;        // seconds between birds
export const BIRD_FLY_SPEED = 12;
export const BIRD_ALTITUDE_VARIANCE = 10;    // random height offset

// ===== LOSS CONDITIONS (exact same as original game) =====
export const LOSS_GROUND_FLOOR_THRESHOLD = 0.85;
export const LOSS_MAX_WINDOWS_ON_FIRE = 0.75;

// ===== SCORING (same as original) =====
export const SCORE_EXTINGUISH = 100;
export const SCORE_CIVILIAN_SAVED = 150;
export const SCORE_PRINCESS_RESCUED = 500;
export const SCORE_BIRD_SAVED = 50;
export const SCORE_BEER_CAN = 200;
export const COMBO_BONUS_INTERVAL = 3;

// ===== CAMERA =====
export const CAMERA_BASE_DISTANCE = 100;
export const CAMERA_DISTANCE_PER_FLOOR = 8;
export const CAMERA_YAW = 0.4;
export const CAMERA_PITCH = -0.6;
export const CAMERA_HEIGHT_OFFSET = 20;

// ===== CHARACTER APPEARANCE =====
export const FIREFIGHTER_COLOR = "#E63946";
export const SKIN_COLOR = "#FFD0B0";
export const PANTS_COLOR = "#1D3557";
export const HELMET_COLOR = "#FFC300";
```

---

## 3. GAME STATES

```
MENU → GAME (single-player)
MENU → LOBBY → GAME (multiplayer, via ActionNetManagerGUI)
GAME → OVER (building fell)
OVER → MENU
```

Implemented as string state machine in Game's `action_update()`.

---

## 4. CHARACTER CONTROLLER (FirefighterController.js)

Implements the **ActionSim entity interface**: `beginStep(cmd, dt)` / `endStep(dt)` / `getState()` / `setState()` / `captureRenderState()` / `renderEye(alpha)`.

### Movement
- **X axis only**: left/right along building front
- **Floor selection**: Up/Down arrow or mouse wheel. Instantly changes `currentFloor`.
- Position Y is computed as `currentFloor * FLOOR_HEIGHT`
- Z is fixed at a constant distance from the building

### Hose Aiming
- **Mouse vertical movement** adjusts `aimAngle` (angle above horizontal, 0° to 90°)
- Aim is decoupled from movement direction (firefighter faces building, aims up/down)

### Downed State
- `hp <= 0` → sets `downed = true`, starts bleedout timer
- Single-player: bleedout timer reaches 0 → game over
- Multiplayer: teammate within `DOWNED_REVIVE_RADIUS` holding E → revives after `DOWNED_REVIVE_TIME`

### Command Struct
```javascript
{
    seq: number,
    left: boolean,
    right: boolean,
    floorUp: boolean,
    floorDown: boolean,
    fire: boolean,          // hose trigger (hold)
    aimDelta: number,       // mouse delta Y for aim adjustment
    pickup: boolean,        // E key — interact
    reviveTarget: string | null,  // peerId of downed teammate
    userData: {}
}
```

### Hose Raycast (`endStep`)
Each physics tick while firing:
1. Compute parabolic arc from firefighter origin (groin-level) at `aimAngle`
2. Sample points along arc with `HOSE_GRAVITY` applied each step
3. At each sample point, check if any `BuildingWindow` at that (x, y) is within hit radius
4. On hit: call `window.extinguish(dt)` — reduce fire intensity
5. Drain PE: `pe -= HOSE_COST_PER_SEC * dt`

---

## 5. BUILDING GENERATOR (BuildingGenerator.js)

### Seed-Based Generation
- Accept a seed (random or derived from date)
- Generates a deterministic building layout
- Same seed = same building for both players in multiplayer (host generates, sends seed via SyncSystem)

### Generation Algorithm

```javascript
generate(seed, floorCount) {
    const rng = new SeededRandom(seed);
    const builder = new GeometryBuilder();
    
    for (let f = 0; f < floorCount; f++) {
        const grid = new FloorGrid(GRID_COLS, GRID_ROWS);
        
        // Carve structural elements (elevator shaft, stairwell)
        // Positions vary per seed
        this._addElevator(grid, rng);
        this._addStairwell(grid, rng);
        
        // Mark remaining cells as available
        grid.markAvailable();
        
        // Spawn initial tenants in ~60% of available cells
        for (const cell of grid.availableCells) {
            if (rng.random() < 0.6) {
                const type = this._randomType(rng);
                cell.occupant = new TenantActor(type, rng);
                cell.state = 'occupied';
            }
        }
        
        // Create floor slab mesh via GeometryBuilder
        this._buildFloor(f, grid, builder);
    }
    
    // Build exterior facade (walls + window frames)
    this._buildExterior(floorCount, builder);
    
    // Create physics mesh (static collider)
    return builder.createPhysicsObject(physicsWorld, ...);
}
```

### FloorGrid
```javascript
class FloorGrid {
    constructor(cols, rows, floorNumber) {
        this.cells = []; // GridCell[cols][rows]
        this.floorNumber = floorNumber;
    }
    
    get occupiedCells() { /* all cells with occupant !== null && !burned */ }
    get availableCells() { /* all cells with occupant === null && state === 'available' */ }
    get exteriorCells() { /* cells on the front face (z === 0) */ }
    
    adjacentCells(cell) { /* returns up/down/left/right neighbors */ }
}
```

### GridCell
```javascript
class GridCell {
    constructor(x, z) {
        this.x = x;           // col index
        this.z = z;           // row index
        this.state = 'available'; // 'available' | 'occupied' | 'burned' | 'renovating'
        this.occupant = null; // TenantActor or null
        this.window = null;   // BuildingWindow (exterior cells only)
        this.isStructural = false;
    }
    
    get isOnFire() { return this.window && this.window.state === 'on_fire'; }
    get isOccupied() { return this.state === 'occupied'; }
}
```

---

## 6. BUILDING WINDOW (BuildingWindow.js)

```javascript
class BuildingWindow {
    constructor(config) {
        this.x = config.x;
        this.y = config.y;
        this.z = config.z;
        this.width = WINDOW_WIDTH;
        this.height = WINDOW_HEIGHT;
        this.floor = config.floor;
        this.gridCell = config.cell;
        
        // State
        this.state = 'intact';   // 'intact' | 'on_fire' | 'extinguished' | 'destroyed'
        this.fireIntensity = 0;
        
        // 3D meshes
        this.mesh = null;         // GeometryBuilder mesh: frame + glass
        this.fireMesh = null;     // Custom shader quad (additive blend)
        this.npcMesh = null;      // GeometryBuilder humanoid visible through window (if occupied)
    }
    
    extinguish(dt) {
        if (this.state === 'on_fire') {
            this.fireIntensity = Math.max(0, this.fireIntensity - FIRE_EXTINGUISH_RATE * dt);
            if (this.fireIntensity <= 0) {
                this.state = 'extinguished';
                // Mark cell for renovation
                this.gridCell.state = 'burned';
            }
        }
    }
    
    setOnFire() {
        if (this.state !== 'intact') return;
        this.state = 'on_fire';
        this.fireIntensity = 0.15; // start low
    }
    
    setDestroyed() {
        this.state = 'destroyed';
        this.fireIntensity = 0;
        // Change mesh to destroyed version (black hole, debris)
    }
    
    getRenderObjects() {
        const objs = [this.mesh];
        if (this.state === 'on_fire') objs.push(this.fireMesh);
        if (this.state === 'intact' && this.gridCell.occupant) objs.push(this.npcMesh);
        return objs;
    }
}
```

---

## 7. TENANT TYPES (TenantTypes.js)

```javascript
const TENANT_TYPES = [
    { id: 1,  name: "Coffee Shop",        spaces: 2, color: "#8B4513", employees: 2 },
    { id: 2,  name: "Restaurant",         spaces: 3, color: "#DC143C", employees: 4 },
    { id: 3,  name: "Office Space",       spaces: 4, color: "#4169E1", employees: 8 },
    { id: 4,  name: "Gym",                spaces: 3, color: "#FF4500", employees: 2 },
    { id: 5,  name: "Library",            spaces: 2, color: "#DEB887", employees: 3 },
    { id: 6,  name: "Apartment",          spaces: 1, color: "#FFD700", employees: 0 },
    { id: 7,  name: "Retail Store",       spaces: 2, color: "#FF69B4", employees: 2 },
    { id: 8,  name: "Daycare",            spaces: 2, color: "#00CED1", employees: 3 },
    { id: 9,  name: "Clinic",             spaces: 3, color: "#FFFFFF", employees: 4 },
    { id: 10, name: "Bar",                spaces: 2, color: "#9932CC", employees: 2 },
    { id: 11, name: "Laundromat",         spaces: 1, color: "#87CEEB", employees: 1 },
    { id: 12, name: "Tech Startup",       spaces: 3, color: "#00FF7F", employees: 5 },
    { id: 13, name: "Hotel",              spaces: 4, color: "#B22222", employees: 6 },
    { id: 14, name: "Bank",               spaces: 2, color: "#F5DEB3", employees: 3 },
    { id: 15, name: "Pharmacy",           spaces: 1, color: "#228B22", employees: 2 },
    { id: 16, name: "Bakery",             spaces: 2, color: "#D2691E", employees: 2 },
    { id: 17, name: "Art Gallery",        spaces: 3, color: "#FFE4E1", employees: 1 },
    { id: 18, name: "Arcade",             spaces: 2, color: "#FF1493", employees: 1 },
    { id: 19, name: "Hair Salon",         spaces: 1, color: "#FFB6C1", employees: 2 },
    { id: 20, name: "Warehouse",          spaces: 4, color: "#808080", employees: 2 },
];
```

Spaces = number of contiguous grid cells the tenant occupies. `employees` = number of NPC humanoid meshes to display in windows.

---

### 7.5. PRINCESSES (PrincessManager.js)

Three princesses are placed in fixed random windows at game start (deterministic per seed). They match the original game — a unique 3D character wearing a crown (small gold ring mesh on head). Appearance: white dress (box) + skin tone + crown.

### Spawn Rules
- Building generation picks 3 distinct occupied cells across random floors
- Those cells get a `princess = true` flag on the occupant
- The window gets a special princess NPC mesh (3D humanoid + crown)

### Interaction
- Player must use the hose to extinguish the fire around the princess's window
- Once the window is extinguished (state → 'extinguished'), the princess is "rescued"
- The rescued princess NPC walks out of the building entrance (same evacuation path as other NPCs)
- Score: +500 per princess (via `ScoreManager.addPrincessRescued()`)

### Visual
- Princess mesh: `CharacterBuilder.buildPrincess(builder)` — dress box (white), head sphere (skin tone), crown (small gold torus), hair (colored sphere on top). Distinguishable from regular civilian NPCs by crown and dress color.
- Crown mesh: small GeometryBuilder torus at golden color (#FFD700).

---

## 8. SIMULATION MANAGER (SimulationManager.js) — SIMPLIFIED

No economy, no happiness, no rent. Pure fire + tenant rotation.

```javascript
class SimulationManager {
    constructor(building) {
        this.building = building;
        this.activeFires = [];     // { cell, intensity, spreadTimer }
        this.renovations = [];     // { cell, timer }
        this.gameTime = 0;         // seconds of game time elapsed (for difficulty ramp)
        this.movingTruck = null;   // TruckActor — visual only
    }
    
    tick(dt) {
        this.gameTime += dt;
        
        // Compute difficulty multiplier (0→1 over FIRE_DIFFICULTY_RAMP_TIME seconds)
        const difficultyT = Math.min(1, this.gameTime / FIRE_DIFFICULTY_RAMP_TIME);
        const fireChance = FIRE_START_CHANCE_BASE + (FIRE_START_CHANCE_MAX - FIRE_START_CHANCE_BASE) * difficultyT;
        
        // 1. Start new fires (difficulty-ramped)
        for (const cell of this._randomizedOccupiedCells()) {
            if (!cell.isOnFire && Math.random() < fireChance) {
                this._startFire(cell);
                break;
            }
        }
        
        // 2. Grow and spread existing fires
        for (const fire of this.activeFires) {
            fire.intensity = Math.min(1, fire.intensity + FIRE_GROWTH_RATE * dt);
            fire.spreadTimer += dt;
            
            if (fire.spreadTimer >= FIRE_SPREAD_INTERVAL) {
                for (const adj of this.building.adjacentCells(fire.cell)) {
                    if (!adj.isOnFire && adj.isOccupied && Math.random() < FIRE_SPREAD_CHANCE) {
                        this._startFire(adj);
                    }
                }
                fire.spreadTimer = 0;
            }
            
            if (fire.intensity >= 1.0) {
                this._destroyCell(fire.cell);
            }
        }
        this.activeFires = this.activeFires.filter(f => !f.cell.destroyed);
        
        // 3. Process renovations
        for (const r of this.renovations) {
            r.timer -= dt;
            if (r.timer <= 0) {
                r.cell.state = 'available';
                // Spawn moving truck animation: truck drives in from left side,
                // stops at loading dock, NPCs walk from truck into building
                this._spawnMovingTruck(r.cell.floorNumber);
                const type = this._randomType();
                r.cell.occupant = new TenantActor(type);
                r.cell.state = 'occupied';
            }
        }
        this.renovations = this.renovations.filter(r => r.timer > 0);
        
        // 3b. Update moving truck animation
        if (this.movingTruck) {
            this.movingTruck.tick(dt);
            if (this.movingTruck.done) this.movingTruck = null;
        }
    }
    
    _startFire(cell) {
        this.activeFires.push({ cell, intensity: 0.15, spreadTimer: 0 });
        cell.window?.setOnFire();
    }
    
    _destroyCell(cell) {
        cell.state = 'burned';
        cell.window?.setDestroyed();
        
        // Spawn evacuated NPC visuals at building entrance
        // These NPCs have a frizzy/dripping appearance to show they
        // were just saved from the fire:
        //   - Mesh: CharacterBuilder.buildEvacuee(builder) — same as civilian but
        //     with charred/dark patches on clothing (dark discolored boxes),
        //     slightly tilted pose, and partially transparent/white-tinted
        //     (soaked appearance)
        //   - Text label: ActionSprite3D text "Thank You!" floating above head
        //     (white, bold, fades after 3 seconds)
        //   - They walk out from the building entrance and despawn after 5s
        cell.occupant = null;
        this.renovations.push({ cell, timer: RENOVATION_TIME });
    }
    
    _spawnMovingTruck(floorNumber) {
        // Visual-only: a box truck mesh drives in from the left (negative X),
        // stops at a loading dock on the left side of the building,
        // NPC humanoid meshes walk from truck into the building entrance.
        // Truck is a GeometryBuilder box (truck body) + 2 wheel spheres.
        // Duration: ~4 seconds to drive in, stop, unload, drive away.
        // Position: left side of building at ground level.
    }
    
    getSnapshot() {
        return {
            fires: this.activeFires.map(f => ({
                floor: f.cell.floorNumber, cellX: f.cell.x, cellZ: f.cell.z, intensity: f.intensity
            })),
            buildingState: this.building.floors.map(f => ({
                floor: f.floorNumber,
                cells: f.grid.cells.flat().map(c => ({
                    x: c.x, z: c.z, state: c.state, type: c.occupant?.type?.id || null
                }))
            }))
        };
    }
}
```

---

## 9. NETWORKING (FireSession.js + FireContext.js)

Follows the exact pattern from `C:\ActionEngineJS\demos\fpsexample\authoritativesim\`.

### FireContext.js

```javascript
class OfflineContext {
    get isNetworked() { return false; }
    get isHost() { return false; }
    get world() { return this.game.world; }
    get localController() { return this.game.controller; }
    get localDead() { return this.game.controller.downed; }
    get localHealth() { return this.game.controller.hp; }
    get netClient() { return null; }
    
    fixedTick(dt) {
        this.game.controller.beginStep(this.game.buildCommand(), dt);
        this.game.world.fixed_update(dt);
        this.game.controller.endStep(dt);
        this.game.simulation.tick(dt); // run sim locally
    }
    update(dt) { /* nothing between fixed ticks offline */ }
}

class NetworkedContext {
    get isNetworked() { return true; }
    get isHost() { return this.session.isHost; }
    // delegates to FireSession
}
```

### FireSession.js (Multiplayer Composition)

Two players. Host runs server + client. Guest runs client only.

```javascript
class FireSession {
    constructor(game, gui, isHost) {
        this.localId = gui.getNetManager().peerId;
        this.isHost = isHost;
        
        // Client prediction world
        this.clientWorld = new ActionPhysicsWorld3D();
        game.buildArenaGeometry(this.clientWorld);   // static building mesh
        this.localController = new ActionFirefighterController(this.clientWorld, spawnPos);
        
        const p2p = new ActionSimP2PTransport(gui.getNetManager());
        
        if (isHost) {
            // Server world (authoritative)
            this.serverWorld = new ActionPhysicsWorld3D();
            game.buildArenaGeometry(this.serverWorld);
            this.hostController = new ActionFirefighterController(this.serverWorld, SPAWN);
            
            // Host's simulation (authoritative sim source)
            this.simulation = new SimulationManager(this.serverWorld.building);
            
            // Loopback for host's own client
            const [srvEnd, cliEnd] = ActionSimLoopbackTransport.pair('__server__', this.localId);
            this.serverTransport = new ActionSimCompositeTransport([p2p, srvEnd]);
            
            this.server = new ActionSimServer({
                transport: this.serverTransport,
                stepWorld: (dt) => { this.simulation.tick(dt); this.serverWorld.fixed_update(dt); },
                onCommand: (id, cmd) => this._onCommand(id, cmd),
                replayTicks: 0
            });
            this.server.addPlayer(this.localId, new PlayerEntity(this.hostController));
            // Add guest's player when they join
            
            // SyncSystem for building state
            this.simSync = new SyncSystem({
                send: (msg) => p2p.broadcast(msg),
                broadcastInterval: 1000, // 1Hz
            });
            this.simSync.register('building', { getFields: () => this.simulation.getSnapshot() });
            this.simSync.start();
            
            this.clientTransport = cliEnd;
        } else {
            this.clientTransport = p2p;
        }
        
        this.client = new ActionSimClient({
            transport: this.clientTransport,
            localId: this.localId,
            localEntity: this.localController,
            stepWorld: (dt) => this.clientWorld.fixed_update(dt),
            sampleCommand: () => game.buildCommand(),
            onRemoteState: (id, s) => this._applyRemote(id, s),
            onLocalState: (s) => this._onLocalState(s),
            renderPolicy: 'latest',
            runahead: { margin: 2, min: 5, max: 16 }
        });
        
        // Guest receives sim state
        if (!isHost) {
            this.simSync = new SyncSystem({ send: () => {}, staleThreshold: 5000 });
            p2p.on('syncUpdate', (msg) => this.simSync.handleSyncUpdate(msg));
        }
    }
    
    fixedTick(dt) {
        this.client.tick(dt);
        if (this.isHost) this.server.tick(dt);
    }
    
    update(dt) {
        this.client.sampleRemotes();
        // Apply sim state to visual building
        const buildingData = this.simSync.getRemote('building');
        if (buildingData) this.game.applySimState(buildingData);
    }
}
```

---

## 10. HOSE VISUAL (HoseVisual.js)

Transparent blue spheres arranged along the parabolic arc:

```javascript
class HoseVisual {
    constructor() {
        this.segments = [];
        for (let i = 0; i < 20; i++) {
            const s = new ActionPhysicsSphere3D(0.3, 0, new Vector3(0,0,0), "#4FC3F7");
            s.alpha = 0.6;
            this.segments.push(s);
        }
    }
    
    update(origin, aimAngle, active) {
        for (let i = 0; i < this.segments.length; i++) {
            const t = i / this.segments.length * HOSE_MAX_DISTANCE;
            const px = origin.x;
            const py = origin.y + Math.sin(aimAngle) * t - 0.5 * HOSE_GRAVITY * t * t;
            const pz = origin.z + Math.cos(aimAngle) * t;
            this.segments[i].transform.position.set(px, py, pz);
            this.segments[i].alpha = active ? 0.6 - i * 0.03 : 0;
        }
    }
    
    getRenderObjects() { return this.segments; }
}
```

---

## 11. FIRE SHADER (FireShaders.js)

Custom per-window GLSL shader registered via `ProgramManager`:

- Vertex shader: pass-through with UVs
- Fragment shader: multi-octave simplex noise for flame shape, color ramp white→yellow→orange→red, additive blending
- Each window gets `{ uTime: offset, uIntensity: fireIntensity }`
- Applied to a flat quad covering the window opening

Register via:
```javascript
const fireProgram = this.renderer3D.programManager.createShaderProgram(
    FIRE_VERTEX, FIRE_FRAGMENT, 'fireShader'
);
```

Each `BuildingWindow.fireMesh` is a simple quad using this program, with uniforms updated per frame.

---

## 12. DEBRIS (DebrisSpawner.js)

Debris falls from the top of the building while fires are active. Matches the original game's arcade hazard.

### Spawn Logic
- `DEBRIS_SPAWN_INTERVAL_BASE` seconds between debris (escalates with difficulty)
- Each active fire on the top 3 floors has a chance per tick to trigger debris
- Debris spawns at `(randomX, buildingTopY + 5)` and falls via physics gravity

### Debris Visual
- ActionPhysicsBox3D with debris texture (dark brown/gray, randomized rotation)
- Size: `1.5 x 1.5 x 1.5` (randomly varied ±0.5)

### On Hit (Firefighter collision)
1. Deal `DEBRIS_DAMAGE` HP damage
2. Apply **stun**: `controller.stunned = true` for `DEBRIS_STUN_DURATION` seconds
   - While stunned: movement input ignored, hose deactivated, camera briefly shakes
   - Stun visual: screen flash (white overlay) + controller character wobbles (small Z rotation oscillation)
3. Score penalty: `DEBRIS_SCORE_PENALTY` (bad combo break, -50)
4. Combo resets to 0 (`ScoreManager.resetCombo()`)
5. Debris object despawns on ground impact (y < 0)

---

## 13. BIRDS (BirdActor.js)

Burning birds fly across the screen horizontally at random altitudes. Same as original game.

### Spawn Logic
- Every `BIRD_SPAWN_INTERVAL` seconds (if fires exist)
- Bird spawns at X = -50 (off-screen left), flies right at `BIRD_FLY_SPEED`
- Y = random between floor 2 and current top floor
- Despawns when X > building width + 50

### Visual
- ActionSprite3D with a small bird texture (or a simple GeometryBuilder cross-shape)
- On fire: the bird itself has a small fire shader quad attached (tiny flame)
- Flapping animation: 2-frame sprite swap (wings up / wings down)

### Interaction
- Player can hose the bird (hose raycast hits bird hitbox sphere)
- On hose hit: fire on bird extinguishes, bird drops a beer can pickup
- Score: `SCORE_BIRD_SAVED`

### Beer Can Pickup
- When bird is saved, a beer can pickup spawns at the bird's current position
- Beer Can Visual: small cylinder (GeometryBuilder cylinder), gold/orange color, lying on ground
- The can falls with gravity, settles on ground (z = 0 plane)
- Player walks over it → auto-pickup when within 2 units
- On pickup: score += SCORE_BEER_CAN, PE = min(PE_MAX, PE + BEER_PE_RESTORE)
- Despawns after 10 seconds if not collected

---

## 14. BEER VENDOR (BeerVendor.js)

A bikini-clad NPC walks across the screen periodically, following the original game's vendor mechanic.

### Spawn Logic
- Every `VENDOR_SPAWN_INTERVAL` seconds
- Vendor spawns at X = -40 (off-screen left), walks right at `VENDOR_WALK_SPEED`
- Stays on ground floor (y = 0)
- Despawns when X > building width + 40

### Visual
- 3D mesh via `CharacterBuilder.buildVendor()`
- Bikini: small colored boxes (top: neon green, bottom: pink)
- Ponytail: small sphere on back of head (hair color)
- Arms swing in a simple walk cycle (two pose variants: left-forward/right-back and vice versa, alternated)

### Interaction
- When vendor is on screen and player is within interaction range (8 units horizontally, same floor):
  - HUD shows "Press E to buy beer (100 pts)"
  - On E press: score -= BEER_COST, PE = min(PE_MAX, PE + BEER_PE_RESTORE)
  - Vendor says "Thanks, honey!" — floating text label (white, 2s duration)
- Only one vendor at a time

---

## 15. CHARACTER BUILDER (CharacterBuilder.js)

Procedural 3D humanoids via GeometryBuilder:

```javascript
class CharacterBuilder {
    static buildFirefighter(builder, position) {
        // Torso: box 2.5 x 3 x 1.5, color FIREFIGHTER_COLOR
        // Head: sphere radius 1 at top of torso, color SKIN_COLOR
        // Helmet: half-sphere on head, color HELMET_COLOR
        // Arms: thin boxes 0.5 x 2 x 0.5, color SKIN_COLOR
        // Legs: boxes 1 x 2 x 1, color PANTS_COLOR
        // Belt: thin strip, brown
        // Suspenders: thin strips over shoulders
        // Boots: dark brown boxes at feet
    }
    
    static buildCivilian(builder, position, skinTone, clothingColor) {
        // Simpler: torso box + head sphere + legs
        // Scale slightly smaller than firefighter
    }
    
    static buildVendor(builder, position) {
        // Bikini-clad beer vendor with ponytail
        // Walking animation: alternating leg positions
    }
}
```

All characters are static-posed meshes. No skeletal animation — use multiple mesh variants for different poses (idle, walking, waving, evacuating).

---

## 16. SCORING SYSTEM (identically ported from original game.js)

```javascript
class ScoreManager {
    constructor() {
        this.score = 0;
        this.combo = 0;
        this.peopleSaved = 0;
        this.peopleLost = 0;
        this.princessesRescued = 0;
    }
    
    addExtinguish() {
        this.combo++;
        this.score += SCORE_EXTINGUISH;
        if (this.combo % COMBO_BONUS_INTERVAL === 0) {
            this.score += SCORE_EXTINGUISH * (this.combo / COMBO_BONUS_INTERVAL);
        }
    }
    
    addCivilianSaved() {
        this.peopleSaved++;
        this.score += SCORE_CIVILIAN_SAVED;
    }
    
    addPrincessRescued() {
        this.princessesRescued++;
        this.score += SCORE_PRINCESS_RESCUED;
        // +500 bonus per princess
        this.score += 500;
    }
    
    addBirdSaved() {
        this.score += SCORE_BIRD_SAVED;
    }
    
    addBeerCan() {
        this.score += SCORE_BEER_CAN;
    }
    
    resetCombo() { this.combo = 0; }
    
    getRank() {
        if (this.score >= 5000) return "LEGENDARY HERO";
        if (this.score >= 3000) return "FIRE HERO";
        if (this.score >= 2000) return "VALIANT";
        if (this.score >= 1000) return "BRAVE";
        if (this.score >= 500)  return "GALLANT";
        if (this.score >= 100)  return "ASPIRING";
        return "DISGRACEFUL";
    }
}
```

---

## 17. GAME CLASS (Game.js) — Main Loop

```javascript
class Game {
    static WIDTH = 800;
    static HEIGHT = 600;
    
    constructor(canvases, input, audio) {
        // Standard ActionEngine setup
        this.input = input;
        this.audio = audio;
        this.renderer3D = new ActionRenderer3D(canvases.gameCanvas);
        this.camera = new ActionCamera();
        
        // State
        this.state = 'menu';   // menu | lobby | game | paused | over
        this.controller = null;
        this.world = null;
        this.building = null;
        this.simulation = null;
        this.session = null;
        this.context = null;
        this.score = new ScoreManager();
        
        // Apply lighting profile
        this.renderer3D.applyLightingProfile(new ActionLightingProfile({
            autoFit: true,
            sun: { direction: [-0.9, -1.0, -0.6], intensity: 2.5 },
            range: 250,
            ambient: { intensity: 0.35, sky: [0.55, 0.65, 0.85], ground: [0.35, 0.3, 0.25] },
            output: { exposure: 1.0, tonemap: true }
        }));
        
        this._setupMenu();
    }
    
    action_update(dt) {
        switch (this.state) {
            case 'menu': this._updateMenu(); break;
            case 'game': this._updateGame(dt); break;
            case 'paused': this._updatePaused(); break;
            case 'over': this._updateOver(); break;
        }
    }
    
    _updateGame(dt) {
        // Input capture (keyboard, mouse, gamepad)
        this._handleGameInput();
        
        // Fixed tick via context (handles offline OR networked)
        this.context.fixedTick(dt);
        
        // Firefighter hose logic
        if (this.controller.hoseActive) {
            // Raycast against windows
            const hit = this._hoseRaycast();
            if (hit && hit.window && hit.window.state === 'on_fire') {
                hit.window.extinguish(dt);
                if (hit.window.state === 'extinguished') {
                    this.score.addExtinguish();
                    // Bonus if civilian was in that cell
                    if (hit.cell.occupant) {
                        this.score.addCivilianSaved();
                    }
                }
            }
        }
        
        // Check loss conditions
        if (this._checkLossConditions()) {
            this.state = 'over';
        }
        
        // Spawn debris, birds, vendor (same timers as original game)
        this._spawnTimedEvents(dt);
    }
    
    action_draw(alpha) {
        // Update camera position based on building height
        this._updateCamera();
        
        // Render the scene
        const renderObjects = this._collectRenderObjects();
        this.renderer3D.render({
            camera: this.camera,
            renderableObjects: renderObjects
        });
        
        // HUD overlay on guiCanvas
        this._drawHUD();
        
        // State overlays
        if (this.state === 'paused') this._drawPaused();
        if (this.state === 'over') this._drawGameOver();
    }
    
    _checkLossConditions() {
        // Ground floor fire check
        const groundFloor = this.building.floors[0];
        for (const fire of this.simulation.activeFires) {
            if (fire.cell.floor.floorNumber === 0 && fire.intensity >= LOSS_GROUND_FLOOR_THRESHOLD) {
                return true;
            }
        }
        
        // Total windows on fire check
        let totalWindows = 0;
        let burningWindows = 0;
        for (const floor of this.building.floors) {
            for (const cell of floor.grid.cells.flat()) {
                if (cell.window) {
                    totalWindows++;
                    if (cell.window.state === 'on_fire') burningWindows++;
                }
            }
        }
        return (burningWindows / totalWindows) >= LOSS_MAX_WINDOWS_ON_FIRE;
    }
    
    enterSinglePlayer() {
        this.state = 'game';
        this.world = new ActionPhysicsWorld3D();
        
        // Generate building
        const seed = Date.now(); // unique each game
        this.building = new BuildingGenerator(seed).generate(INITIAL_FLOORS);
        this.building.buildMeshes(this.world); // static collision + visuals
        
        // Create firefighter
        this.controller = new ActionFirefighterController(this.world, spawnPos);
        
        // Create simulation
        this.simulation = new SimulationManager(this.building);
        
        // Set context
        this.context = new OfflineContext(this);
    }
    
    enterMultiplayer(isHost) {
        // Via ActionNetManagerGUI lobby → FireSession
        this.state = 'game';
        this.session = new FireSession(this, this.gui, isHost);
        this.context = new NetworkedContext(this, this.session);
        this.world = this.context.world;
        this.controller = this.context.localController;
        this.simulation = this.session.simulation; // null on client
        this.building = this.world.building;
    }
}
```

---

## 18. ENGINE CLASSES USED — FULL LIST

| Engine Class | File | What We Use It For |
|-------------|------|-------------------|
| `ActionRenderer3D` | `rendering/.../ActionRenderer3D.js` | Main render method, lighting pipeline |
| `ActionCamera` | `camera/actioncamera.js` | Fixed isometric camera |
| `ActionPhysicsWorld3D` | `physics/3D/actionphysicsworld3D.js` | Collision + physics simulation |
| `ActionPhysicsBox3D` | `physics/3D/shapes/actionphysicsbox3D.js` | Character collider, debris |
| `ActionPhysicsSphere3D` | `physics/3D/shapes/actionphysicssphere3D.js` | Hose stream segments |
| `ActionPhysicsMesh3D` | `physics/3D/shapes/actionphysicsmesh3D.js` | Building static collider |
| `ActionPhysicsPlane3D` | `physics/3D/shapes/actionphysicsplane3D.js` | Ground plane |
| `GeometryBuilder` | `geometry/geometrybuilder.js` | Building mesh + character meshes |
| `ActionSprite3D` | `rendering/actionsprite3D.js` | Fire overlay, smoke, particles, text labels ONLY |
| `ProgramManager` | `gl/programmanager.js` | Register custom fire shader |
| `ActionLightingProfile` | `rendering/lighting/actionlightingprofiles.js` | Scene lighting config |
| `ActionNetManagerP2P` | `network/client/ActionNetManagerP2P.js` | P2P room joining |
| `ActionNetManagerGUI` | `network/client/ActionNetManagerGUI.js` | Lobby UI |
| `ActionSimServer` | `network/simulation/ActionSimServer.js` | Authoritative host |
| `ActionSimClient` | `network/simulation/ActionSimClient.js` | Prediction + reconciliation |
| `ActionSimP2PTransport` | `network/simulation/ActionSimP2PTransport.js` | P2P transport |
| `ActionSimLoopbackTransport` | `network/simulation/ActionSimLoopbackTransport.js` | Host loopback |
| `ActionSimCompositeTransport` | `network/simulation/ActionSimCompositeTransport.js` | Combined transport |
| `SyncSystem` | `network/client/SyncSystem.js` | Building state sync (1Hz) |
| `ActionInputHandler` | `input/inputhandler.js` | Input capture |
| `ActionAudioManager` | `sound/audiomanager.js` | Sound effects |
| `ActionUI*` | `ui/*.js` | Menu buttons, lobby |

**Classes we explicitly do NOT use:**
- `ActionFPSController3D` → replaced by `ActionFirefighterController`
- `ActionFPSWeapon` / `ActionFPSWeaponSystem` → replaced by `HoseVisual`
- `ActionFPSCombat` → simpler damage model in controller
- `ActionFPSGrabber` → simpler interaction (press E near vendor/NPC)
- `ActionFPSBodyModel` / `ActionFPSCharacterModel` → custom `CharacterBuilder`
- `ActionCharacter3D` / `ActionCharacter` → custom controller
- Old WebGL2 fire shader → replaced by new per-window GLSL shader

---

## 19. CONTROLS

| Input | Action |
|-------|--------|
| Arrow Left / A | Move firefighter left |
| Arrow Right / D | Move firefighter right |
| Arrow Up / Mouse Wheel Up | Go up one floor |
| Arrow Down / Mouse Wheel Down | Go down one floor |
| Mouse move up/down | Adjust hose aim angle |
| Mouse click (hold) | Fire hose |
| E | Interact (buy beer, save NPC, revive teammate) |
| P | Pause |
| F9 | Toggle debug overlay |

---

## 20. IMPLEMENTATION ORDER

1. **Phase 1 — Core:** `Constants.js` → `Game.js` (skeleton) → `FirefighterController.js` → `BuildingGenerator.js` → `FloorGrid.js` → `BuildingWindow.js` → camera setup → verify: firefighter moves on 1 axis in front of a rendered building

2. **Phase 2 — Fire:** `SimulationManager.js` → fire shader in `FireShaders.js` → `HoseVisual.js` → hose raycast → verify: fires start, player can extinguish them

3. **Phase 3 — Polish:** `CharacterBuilder.js` → civilian NPCs in windows → evacuation animations → `DebrisSpawner.js` → `BirdActor.js` → `BeerVendor.js` → verify: full original game mechanics in 3D

4. **Phase 4 — Scoring:** `ScoreManager` → HUD → game over screen → hero rank → high score persistence

5. **Phase 5 — Multiplayer:** `PlayerEntity.js` → `FireSession.js` → `FireContext.js` → lobby via `ActionNetManagerGUI` → verify: 2 players can join, see each other, extinguish fires together, revive

6. **Phase 6 — Building Growth:** Auto-add floors as player progresses (5 → 10) → camera auto-zoom

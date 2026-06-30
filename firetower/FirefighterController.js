// ===== firetower/FirefighterController.js =====
// Single-axis firefighter (see §4). Split into:
//   buildCommand(input)   — sample input into a command struct (client/offline)
//   applyCommand(cmd, dt)  — DETERMINISTIC integration (used by predict + resim + server)
//   getState()/setState()  — ActionSim entity state for networking
// Offline simply does applyCommand(buildCommand(input), dt) each fixed tick.

class FirefighterController {
    constructor(world, building, spawnX) {
        this.world = world;
        this.building = building;

        this.x = (spawnX != null) ? spawnX : BUILDING_WIDTH / 2;
        this.currentFloor = 0;
        this.aimAngle = Math.PI / 4;

        this.hp = HP_MAX;
        this.pe = PE_MAX;

        this.hoseCd = 0;
        this.hoseActive = false;   // pulse on frames a shot fires
        this.firingHeld = false;

        this.stunTimer = 0;
        this.downed = false;
        this.bleedout = DOWNED_BLEEDOUT_TIME;
        this.reviving = 0;         // progress reviving a teammate
        this.wobble = 0;

        this.mesh = CharacterBuilder.buildFirefighter(world);
        this._syncMesh();
    }

    get y() { return this.currentFloor * FLOOR_HEIGHT; }
    get maxFloor() { return this.building ? this.building.floors.length - 1 : 0; }
    get stunned() { return this.stunTimer > 0; }

    // Groin-level nozzle origin (the "natural source").
    getOrigin() { return new Vector3(this.x, this.y + 2.5, BUILDING_FRONT_Z); }

    hit(damage) {
        if (this.downed) return;
        this.hp = Math.max(0, this.hp - damage);
        this.stunTimer = DEBRIS_STUN_DURATION;
        if (this.hp <= 0) { this.downed = true; this.bleedout = DOWNED_BLEEDOUT_TIME; }
    }

    revive() {
        this.downed = false;
        this.hp = DOWNED_REVIVE_HP;
        this.stunTimer = 0;
        this.bleedout = DOWNED_BLEEDOUT_TIME;
    }

    // --- command sampling (input → struct) ---
    buildCommand(input) {
        let floor = 0;
        if (input.isKeyJustPressed("Action4")) floor += 1; // Q up
        if (input.isKeyJustPressed("Action5")) floor -= 1; // Z down
        if (typeof input.consumeWheelSteps === "function") {
            const steps = input.consumeWheelSteps();
            if (steps && steps.y) floor -= steps.y;
        }
        return {
            left: input.isKeyPressed("DirLeft"),
            right: input.isKeyPressed("DirRight"),
            aimUp: input.isKeyPressed("DirUp"),
            aimDown: input.isKeyPressed("DirDown"),
            floor: floor,
            fire: input.isKeyPressed("Action1") ||
                (typeof input.isLeftMouseButtonDown === "function" && input.isLeftMouseButtonDown()),
            pickup: input.isKeyJustPressed("Action3"),  // E tap — buy beer / pickup
            interactHeld: input.isKeyPressed("Action3"), // E held — revive teammate
        };
    }

    // --- deterministic application (predict / resim / server authoritative) ---
    // Returns true on frames a shot actually fires.
    applyCommand(cmd, dt) {
        cmd = cmd || {};
        this.hoseActive = false;
        this.lastInteractHeld = !!cmd.interactHeld;
        this.lastPickup = !!cmd.pickup;

        // Bleedout while downed.
        if (this.downed) {
            this.bleedout -= dt;
            this._syncMesh();
            return false;
        }

        if (this.stunTimer > 0) {
            this.stunTimer -= dt;
            this.wobble += dt * 18;
            this._syncMesh();
            return false;
        }
        this.wobble = 0;

        // Movement.
        let dx = 0;
        if (cmd.left) dx -= 1;
        if (cmd.right) dx += 1;
        this.x = Math.max(2, Math.min(BUILDING_WIDTH - 2, this.x + dx * MOVEMENT_SPEED * dt));

        // Aim.
        let da = 0;
        if (cmd.aimUp) da += 1;
        if (cmd.aimDown) da -= 1;
        this.aimAngle = Math.max(AIM_MIN_ANGLE, Math.min(AIM_MAX_ANGLE, this.aimAngle + da * AIM_SPEED * dt));

        // Floor.
        if (cmd.floor) {
            this.currentFloor = Math.max(0, Math.min(this.maxFloor, this.currentFloor + cmd.floor));
        }

        // Hose.
        this.firingHeld = !!cmd.fire;
        let fired = false;
        if (this.hoseCd > 0) this.hoseCd -= dt;
        if (this.firingHeld && this.hoseCd <= 0 && this.pe >= HOSE_COST_PER_SHOT) {
            this.pe -= HOSE_COST_PER_SHOT;
            this.hoseCd = HOSE_COOLDOWN;
            this.hoseActive = true;
            fired = true;
        }

        this._syncMesh();
        return fired;
    }

    // Offline convenience.
    step(input, dt) { return this.applyCommand(this.buildCommand(input), dt); }

    // --- ActionSim entity state ---
    getState() {
        return {
            x: this.x,
            floor: this.currentFloor,
            aim: this.aimAngle,
            hp: this.hp,
            pe: this.pe,
            hoseCd: this.hoseCd,
            firing: this.firingHeld,
            downed: this.downed,
            stun: this.stunTimer,
        };
    }

    setState(s) {
        if (!s) return;
        if (s.x != null) this.x = s.x;
        if (s.floor != null) this.currentFloor = s.floor;
        if (s.aim != null) this.aimAngle = s.aim;
        if (s.hp != null) this.hp = s.hp;
        if (s.pe != null) this.pe = s.pe;
        if (s.hoseCd != null) this.hoseCd = s.hoseCd;
        if (s.firing != null) this.firingHeld = s.firing;
        if (s.downed != null) this.downed = s.downed;
        if (s.stun != null) this.stunTimer = s.stun;
        this._syncMesh();
    }

    _syncMesh() {
        if (this.mesh) this.mesh.setPosition(this.x, this.y, BUILDING_FRONT_Z);
    }

    remove() {
        if (this.mesh) { this.mesh.remove(); this.mesh = null; }
    }
}

// ===== firetower/SimulationManager.js =====
// Background fire sim (see §8). window.fireIntensity is the single source of truth;
// this tick is the only place that resolves a fire (extinguished/destroyed/spread).

class SimulationManager {
    constructor(building) {
        this.building = building;
        this.activeFires = [];   // { cell, spreadTimer, resolved }
        this.renovations = [];   // { cell, timer }
        this.gameTime = 0;

        // Hooks wired by Game.
        this.onExtinguished = null;   // (cell) => {}
        this.onPersonLost = null;     // (cell) => {}
        this.onDestroyed = null;      // (cell) => {}  (for evacuee spawn etc.)
    }

    _randomizedOccupiedCells() {
        const cells = this.building.allCells().filter(c => c.isOccupied && !c.isOnFire);
        // Fisher-Yates-ish shuffle using Math.random (sim is host-authoritative anyway).
        for (let i = cells.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [cells[i], cells[j]] = [cells[j], cells[i]];
        }
        return cells;
    }

    tick(dt) {
        this.gameTime += dt;

        const difficultyT = Math.min(1, this.gameTime / FIRE_DIFFICULTY_RAMP_TIME);
        const fireChance = FIRE_START_CHANCE_BASE +
            (FIRE_START_CHANCE_MAX - FIRE_START_CHANCE_BASE) * difficultyT;

        // 1. Start new fires.
        for (const cell of this._randomizedOccupiedCells()) {
            if (Math.random() < fireChance) {
                this._startFire(cell);
                break; // at most one new ignition per tick
            }
        }

        // 2. Grow / spread / resolve.
        for (const fire of this.activeFires) {
            const win = fire.cell.window;
            win.fireIntensity = Math.min(1, win.fireIntensity + FIRE_GROWTH_RATE * dt);
            win.refreshFireVisual();
            fire.spreadTimer += dt;

            if (win.fireIntensity <= 0) {
                // Player extinguished it.
                win.markExtinguished();
                fire.resolved = true;
                if (this.onExtinguished) this.onExtinguished(fire.cell);
                this._renovate(fire.cell);
                continue;
            }
            if (win.fireIntensity >= 1.0) {
                this._destroyCell(fire.cell);
                fire.resolved = true;
                continue;
            }
            if (fire.spreadTimer >= FIRE_SPREAD_INTERVAL) {
                for (const adj of this.building.adjacentCells(fire.cell)) {
                    if (!adj.isOnFire && adj.isOccupied && Math.random() < FIRE_SPREAD_CHANCE) {
                        this._startFire(adj);
                    }
                }
                fire.spreadTimer = 0;
            }
        }
        this.activeFires = this.activeFires.filter(f => !f.resolved);

        // 3. Renovations.
        for (const r of this.renovations) {
            r.timer -= dt;
            if (r.timer <= 0) {
                this._finishRenovation(r.cell);
            }
        }
        this.renovations = this.renovations.filter(r => r.timer > 0);
    }

    _startFire(cell) {
        if (cell.isOnFire || cell.state === 'burned' || cell.state === 'renovating') return;
        this.activeFires.push({ cell, spreadTimer: 0, resolved: false });
        cell.window.setOnFire();
    }

    _renovate(cell) {
        cell.state = 'renovating';
        if (cell.occupant && cell.occupant.group) { cell.occupant.group.remove(); cell.occupant = null; }
        this.renovations.push({ cell, timer: RENOVATION_TIME });
    }

    _destroyCell(cell) {
        const hadPerson = !!cell.occupant;
        cell.window.setDestroyed();
        if (hadPerson && this.onPersonLost) this.onPersonLost(cell);
        if (this.onDestroyed) this.onDestroyed(cell);
        cell.occupant = null;
        cell.state = 'renovating';
        this.renovations.push({ cell, timer: RENOVATION_TIME });
    }

    _finishRenovation(cell) {
        cell.window.reset();
        // Re-tenant ~60% of the time.
        if (Math.random() < 0.6) {
            const type = TENANT_TYPES[Math.floor(Math.random() * TENANT_TYPES.length)];
            const npc = CharacterBuilder.buildCivilian(this.building.world, type.color, SKIN_COLOR);
            cell.occupant = { type, princess: false, group: npc };
            cell.window.setOccupant(npc);
            cell.state = 'occupied';
        } else {
            cell.state = 'available';
        }
    }
}

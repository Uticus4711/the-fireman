// ===== firetower/Hazards.js =====
// Arcade hazards/pickups: falling debris (§12), burning birds + beer cans (§13),
// and the bikini beer vendor (§14). All are kinematic (manually integrated) and
// use distance checks rather than physics collisions, to stay simple and robust.

// Pool of box renderables used to mirror host-authoritative hazards on the guest.
class GhostPool {
    constructor(world, w, h, d, color) {
        this.world = world;
        this.dims = [w, h, d];
        this.color = color;
        this.pool = [];
    }
    _ensure(n) {
        while (this.pool.length < n) {
            const [w, h, d] = this.dims;
            const o = new ActionPhysicsBox3D(w, h, d, 0, new Vector3(0, -1000, 0), this.color);
            this.world.addObject(o);
            this.pool.push(o);
        }
    }
    sync(list) {
        this._ensure(list.length);
        for (let i = 0; i < this.pool.length; i++) {
            if (i < list.length) this.pool[i].transform.position.set(list[i].x, list[i].y, list[i].z);
            else this.pool[i].transform.position.set(0, -1000, 0);
        }
    }
    clear() {
        for (const o of this.pool) this.world.removeObject(o);
        this.pool.length = 0;
    }
}

class DebrisSpawner {
    constructor(world) {
        this.world = world;
        this.pieces = [];     // { obj, x, y, z }
        this.timer = 0;
        this.interval = DEBRIS_SPAWN_INTERVAL_BASE;
    }

    update(dt, ctx) {
        const { building, score, simulation } = ctx;
        const firesActive = simulation.activeFires.length > 0;

        // Escalate spawn rate with difficulty.
        const t = Math.min(1, simulation.gameTime / FIRE_DIFFICULTY_RAMP_TIME);
        this.interval = DEBRIS_SPAWN_INTERVAL_BASE +
            (DEBRIS_SPAWN_INTERVAL_MIN - DEBRIS_SPAWN_INTERVAL_BASE) * t;

        if (firesActive) {
            this.timer += dt;
            if (this.timer >= this.interval) {
                this.timer = 0;
                this._spawn(building);
            }
        }

        for (const p of this.pieces) {
            p.y -= DEBRIS_FALL_SPEED * dt;
            p.obj.transform.position.set(p.x, p.y, p.z);

            // Hit any firefighter?
            for (const ff of ctx.firefighters) {
                if (!ff.downed && !ff.stunned &&
                    Math.abs(p.x - ff.x) < 2.5 &&
                    Math.abs(p.y - (ff.y + 2.5)) < 2.5) {
                    ff.hit(DEBRIS_DAMAGE);
                    score.addPenalty(DEBRIS_SCORE_PENALTY);
                    score.resetCombo();
                    ctx.addText("OW!", p.x, p.y, "#FF5555");
                    p.dead = true;
                    break;
                }
            }
            if (p.y < 0) p.dead = true;
        }
        this._cull();
    }

    _spawn(building) {
        const x = 4 + Math.random() * (BUILDING_WIDTH - 8);
        const y = building.topY + 5;
        const z = BUILDING_FRONT_Z + (Math.random() - 0.5) * 2;
        const sz = 1.5 + (Math.random() - 0.5);
        const obj = new ActionPhysicsBox3D(sz, sz, sz, 0, new Vector3(x, y, z), "#5A4632");
        this.world.addObject(obj);
        this.pieces.push({ obj, x, y, z, dead: false });
    }

    _cull() {
        this.pieces = this.pieces.filter(p => {
            if (p.dead) { this.world.removeObject(p.obj); return false; }
            return true;
        });
    }
}

class BeerCan {
    constructor(world, x, y) {
        this.world = world;
        this.x = x; this.y = y; this.z = BUILDING_FRONT_Z;
        this.life = BEER_CAN_LIFE;
        this.obj = new ActionPhysicsBox3D(0.7, 1.1, 0.7, 0, new Vector3(x, y, this.z), "#FFB300");
        world.addObject(this.obj);
        this.dead = false;
    }
    update(dt, firefighters) {
        // Fall to ground.
        if (this.y > 0.6) { this.y = Math.max(0.6, this.y - 18 * dt); }
        this.obj.transform.position.set(this.x, this.y, this.z);
        this.life -= dt;
        if (this.life <= 0) this.dead = true;
        // Auto-pickup by any firefighter.
        for (const ff of firefighters) {
            if (!ff.downed && Math.abs(this.x - ff.x) < BEER_CAN_PICKUP_RANGE && ff.currentFloor === 0) {
                this.dead = true;
                return ff; // collected by ff
            }
        }
        return null;
    }
    remove() { this.world.removeObject(this.obj); }
}

class BirdManager {
    constructor(world) {
        this.world = world;
        this.birds = [];     // { obj, fire, x, y, z, dead, saved }
        this.cans = [];
        this.timer = 0;
        this.nextIn = BIRD_SPAWN_INTERVAL_MIN;
    }

    update(dt, ctx) {
        const { score, simulation } = ctx;

        if (simulation.activeFires.length > 0) {
            this.timer += dt;
            if (this.timer >= this.nextIn) {
                this.timer = 0;
                this.nextIn = BIRD_SPAWN_INTERVAL_MIN + Math.random() * BIRD_SPAWN_INTERVAL_RAND;
                this._spawn(ctx.building);
            }
        }

        for (const b of this.birds) {
            b.x += BIRD_FLY_SPEED * dt;
            b.obj.transform.position.set(b.x, b.y, b.z);
            if (b.fire) b.fire.transform.position.set(b.x, b.y + 0.8, b.z);

            // Hose hit (any firefighter's stream)?
            if (!b.saved && ctx.hoseArcs) {
                for (const arc of ctx.hoseArcs) {
                    if (!arc) continue;
                    for (const pt of arc) {
                        const dx = pt.x - b.x, dy = pt.y - b.y, dz = pt.z - b.z;
                        if (dx * dx + dy * dy + dz * dz < BIRD_HIT_RADIUS * BIRD_HIT_RADIUS) {
                            this._save(b, score, ctx);
                            break;
                        }
                    }
                    if (b.saved) break;
                }
            }
            if (b.x > BUILDING_WIDTH + 50) b.dead = true;
        }
        this.birds = this.birds.filter(b => {
            if (b.dead) { this._despawn(b); return false; }
            return true;
        });

        // Beer cans.
        for (const can of this.cans) {
            const ff = can.update(dt, ctx.firefighters);
            if (ff) {
                score.addBeerCan();
                ff.pe = Math.min(PE_MAX, ff.pe + BEER_PE_RESTORE);
                ctx.addText("+BEER", can.x, can.y + 2, "#FFD700");
            }
        }
        this.cans = this.cans.filter(c => {
            if (c.dead) { c.remove(); return false; }
            return true;
        });
    }

    _spawn(building) {
        const y = FLOOR_HEIGHT * (2 + Math.random() * Math.max(1, building.floors.length - 2));
        const z = BUILDING_FRONT_Z + 2;
        const x = -50;
        const obj = new ActionPhysicsBox3D(1.4, 0.6, 1.4, 0, new Vector3(x, y, z), "#3A3A3A");
        this.world.addObject(obj);
        const fire = new ActionPhysicsBox3D(0.9, 0.9, 0.5, 0, new Vector3(x, y + 0.8, z), FIRE_COLOR_HIGH);
        this.world.addObject(fire);
        this.birds.push({ obj, fire, x, y, z, dead: false, saved: false });
    }

    _save(b, score, ctx) {
        b.saved = true;
        if (b.fire) { this.world.removeObject(b.fire); b.fire = null; }
        score.addBirdSaved();
        ctx.addText("SAVED!", b.x, b.y + 2, "#7CFC00");
        this.cans.push(new BeerCan(this.world, b.x, b.y));
        b.dead = true;
    }

    _despawn(b) {
        this.world.removeObject(b.obj);
        if (b.fire) this.world.removeObject(b.fire);
    }
}

class BeerVendor {
    constructor(world) {
        this.world = world;
        this.active = null;   // { mesh, x }
        this.timer = 0;
        this.nextIn = 10 + Math.random() * 10;
        this.walkPhase = 0;
    }

    update(dt, ctx) {
        const { score } = ctx;
        if (!this.active) {
            this.timer += dt;
            if (this.timer >= this.nextIn) {
                this.timer = 0;
                this.nextIn = VENDOR_SPAWN_INTERVAL_MIN + Math.random() * VENDOR_SPAWN_INTERVAL_RAND;
                this._spawn();
            }
            return;
        }

        const v = this.active;
        v.x += VENDOR_WALK_SPEED * dt;
        this.walkPhase += dt * 6;
        v.mesh.setPosition(v.x, 0, BUILDING_FRONT_Z + 4);

        // Prompt is for the LOCAL firefighter; purchase can be by any firefighter.
        const local = ctx.localController;
        ctx.vendorPrompt = !!(local && local.currentFloor === 0 &&
            Math.abs(v.x - local.x) < VENDOR_INTERACT_RANGE);

        for (const ff of ctx.firefighters) {
            const inRange = ff.currentFloor === 0 && Math.abs(v.x - ff.x) < VENDOR_INTERACT_RANGE;
            if (inRange && ff.lastPickup && score.score >= BEER_COST) {
                score.addPenalty(-BEER_COST);
                ff.pe = Math.min(PE_MAX, ff.pe + BEER_PE_RESTORE);
                ctx.addText("Thanks, honey!", v.x, 6, "#FFFFFF");
                this._despawn();
                return;
            }
        }

        if (v.x > BUILDING_WIDTH + 40) this._despawn();
    }

    _spawn() {
        const mesh = CharacterBuilder.buildVendor(this.world);
        this.active = { mesh, x: -40 };
        mesh.setPosition(-40, 0, BUILDING_FRONT_Z + 4);
    }

    _despawn() {
        if (this.active) { this.active.mesh.remove(); this.active = null; }
    }
}

// ===== firetower/Game.js =====
// THE HARD WAY: FIRETOWER — main game class / ActionEngine entry point.
// Engine auto-constructs `new Game(canvases, input, audio)` and drives the hooks
// (app.js): action_fixed_update(dt) — gameplay; action_update(dt) — variable-rate input
// & UI; action_draw(alpha) — render + HUD. See FIRETOWER_DESIGN.md §17.
//
// Modes: single-player (OfflineContext, always authoritative) and 2-player P2P co-op
// (NetworkedContext + FireSession; host authoritative for sim/hazards/scoring/hose).

class Game {
    static WIDTH = 800;   // match the original 2D game's fixed coordinate space (game.js)
    static HEIGHT = 600;  // 4:3 — so camera framing and the fire pass aspect match the source

    constructor(canvases, input, audio) {
        this.input = input;
        this.audio = audio;
        this.canvases = canvases;
        this.gameCanvas = canvases.gameCanvas;
        this.guiCanvas = canvases.guiCanvas;
        this.guiCtx = canvases.guiCtx;

        this.renderer3D = new ActionRenderer3D(this.gameCanvas);
        // Night sky — replace the engine's default sky-blue clear so fire/windows read.
        try { this.renderer3D.glStateManager.setClearColor(0.03, 0.04, 0.09, 1.0); } catch (e) {}
        this.camera = new ActionCamera();
        this.camera.isDetached = true;
        // Real animated GLSL fire (separate additive pass after the main render).
        this.fireRenderer = new FireRenderer(this.renderer3D);

        // Night fire scene — keep it DARK so emissive fire and windows read.
        this.renderer3D.applyLightingProfile(new ActionLightingProfile({
            autoFit: false,
            // Shine FROM the camera INTO the building (+z) so the front facade is lit head-on.
            // (Camera sits at -z looking toward +z; the facade normals face -z, so the light
            // must travel +z to hit them. A slight downward/side tilt gives gentle modeling.)
            sun: { direction: [0.18, -0.35, 0.92], intensity: 0.85 },
            range: 250,
            ambient: { intensity: 0.22, sky: [0.10, 0.13, 0.24], ground: [0.08, 0.06, 0.08] },
            output: { exposure: 1.0, tonemap: true },
        }));

        this.state = 'menu';   // menu | lobby | game | paused | over
        this.world = null;
        this.building = null;
        this.simulation = null;
        this.controller = null;      // local firefighter (offline) — MP uses context.localController
        this.score = null;
        this.context = null;
        this.session = null;
        this.gui = null;
        this.pendingHost = false;

        this.debris = null;
        this.birds = null;
        this.vendor = null;
        this.evacuees = [];          // { mesh, x, y, vx, life }
        this.hoses = new Map();      // controller -> HoseVisual
        this.guestGhosts = null;     // { debris, birds, fire, cans, vendor } pools (guest)
        this.guestFires = [];        // fires derived from snapshot (guest)
        this.guestScore = null;      // synced score display (guest)

        this.time = 0;               // shader clock
        this.events = [];
        this.vendorPrompt = false;
        this.reviveProgress = 0;
    }

    // ===================== lifecycle =====================

    action_fixed_update(dt) {
        if (this.state !== 'game') return;
        this.time += dt;
        this._updateGame(dt);
    }

    action_update(dt) {
        if (this.state === 'menu') {
            if (this.input.isKeyJustPressed("Action1")) this.enterSinglePlayer();
            else if (this.input.isKeyJustPressed("Hotbar1")) this._enterLobby(true);   // 1 = host
            else if (this.input.isKeyJustPressed("Hotbar2")) this._enterLobby(false);  // 2 = join
        } else if (this.state === 'lobby') {
            if (this.gui) this.gui.action_update(dt);
            this._checkLobbyHandoff();
        } else if (this.state === 'over') {
            if (this.input.isKeyJustPressed("Action1")) { this._teardown(); this.state = 'menu'; }
        } else if (this.state === 'game' || this.state === 'paused') {
            if (this.input.isKeyJustPressed("Action8")) { // F = pause
                this.state = this.state === 'game' ? 'paused' : 'game';
            }
            if (this.context) this.context.update(dt);
        }

        for (const e of this.events) e.life -= dt;
        this.events = this.events.filter(e => e.life > 0);
    }

    action_draw(alpha) {
        const ctx = this.guiCtx;
        if (this.state === 'menu') { ctx.clearRect(0, 0, Game.WIDTH, Game.HEIGHT); this._drawMenu(ctx); return; }
        if (this.state === 'lobby') { if (this.gui) this.gui.action_draw(); return; }

        ctx.clearRect(0, 0, Game.WIDTH, Game.HEIGHT);
        if (!this.world) { this._drawCenterOverlay(ctx, "Connecting…", "Waiting for host"); return; }

        this._updateCamera();
        this.renderer3D.render({
            camera: this.camera,
            renderableObjects: Array.from(this.world.objects),
            clearColor: { r: 0.03, g: 0.04, b: 0.09, a: 1.0 }, // night sky (engine defaults to sky-blue)
        });
        // (Fire is in-scene geometry now; no separate pass.)
        if (this.fireRenderer) this.fireRenderer.render(this.camera, this._collectFires(), this.time);

        this._drawHUD(ctx);
        if (this.state === 'paused') this._drawCenterOverlay(ctx, "PAUSED", "Press F to resume");
        if (this.state === 'over') this._drawGameOver(ctx);
    }

    // ===================== core game step =====================

    _updateGame(dt) {
        // 1) Integrate the local firefighter (and, on host, the server tick).
        this.context.fixedTick(dt);

        const local = this.context.localController;
        if (!local) return; // guest still waiting for world

        const rendered = [local, ...this.context.remoteAvatars()];
        const authoritative = this.context.authoritativeFirefighters();

        // 2) Hose visuals for everyone we render; collect arcs.
        const hoseArcs = [];
        for (const ff of rendered) {
            const streaming = ff.firingHeld && !ff.stunned && !ff.downed && ff.pe > 0;
            const arc = streaming ? this._hose(ff).sampleArc(ff.getOrigin(), ff.aimAngle) : null;
            this._hose(ff).update(ff.getOrigin(), ff.aimAngle, streaming);
            if (streaming) hoseArcs.push(arc);
        }

        // Guest is purely visual beyond its own prediction — host owns the sim.
        if (!this.context.isHost) return;

        // 3) Authoritative hose extinguish (host/offline) for every owned firefighter.
        for (const ff of authoritative) {
            const streaming = ff.firingHeld && !ff.stunned && !ff.downed && ff.pe > 0;
            if (!streaming) continue;
            const arc = this._hose(ff).sampleArc(ff.getOrigin(), ff.aimAngle);
            this._hoseExtinguish(arc, dt);
        }

        // 4) Fire sim.
        this.simulation.tick(dt);

        // 5) Hazards.
        const hctx = {
            world: this.world, building: this.building, simulation: this.simulation,
            score: this.score, firefighters: authoritative, localController: local,
            hoseArcs, addText: (t, x, y, c) => this._pushEvent(t, c), vendorPrompt: false,
        };
        this.debris.update(dt, hctx);
        this.birds.update(dt, hctx);
        this.vendor.update(dt, hctx);
        this.vendorPrompt = hctx.vendorPrompt;

        // 6) Revive downed teammates (co-op).
        this._updateRevive(dt, authoritative);

        // 7) Building growth (Phase 6): grow toward MAX as score climbs.
        const target = Math.min(MAX_FLOORS, INITIAL_FLOORS + Math.floor(this.score.score / 1500));
        while (this.building.floors.length < target) {
            this.building.grow();
            this._pushEvent("The building grew taller!", "#9FD3FF");
        }

        // 8) Evacuees walking out.
        this._updateEvacuees(dt);

        // 9) Loss / downed checks.
        if (this._allDowned(authoritative)) { this.state = 'over'; return; }
        if (this._checkLossConditions()) this.state = 'over';
    }

    _hose(ff) {
        let h = this.hoses.get(ff);
        if (!h) { h = new HoseVisual(this.world); this.hoses.set(ff, h); }
        return h;
    }

    _hoseExtinguish(arc, dt) {
        let best = null, bestD = HOSE_HIT_RADIUS * HOSE_HIT_RADIUS;
        for (const fire of this.simulation.activeFires) {
            const w = fire.cell.window;
            for (const pt of arc) {
                const dx = pt.x - w.x, dy = pt.y - w.y, dz = pt.z - w.z;
                const d = dx * dx + dy * dy + dz * dz;
                if (d < bestD) { bestD = d; best = w; }
            }
        }
        if (best) best.extinguish(dt);
    }

    _updateRevive(dt, firefighters) {
        this.reviveProgress = 0;
        for (const downed of firefighters) {
            if (!downed.downed) continue;
            // Lost if bleedout expires before revive.
            if (downed.bleedout <= 0) { downed.downed = false; downed.hp = 0; downed._lost = true; continue; }
            for (const rescuer of firefighters) {
                if (rescuer === downed || rescuer.downed) continue;
                const near = Math.abs(rescuer.x - downed.x) < DOWNED_REVIVE_RADIUS &&
                    rescuer.currentFloor === downed.currentFloor;
                if (near && rescuer.lastInteractHeld) {
                    downed.reviving += dt;
                    this.reviveProgress = downed.reviving / DOWNED_REVIVE_TIME;
                    if (downed.reviving >= DOWNED_REVIVE_TIME) {
                        downed.revive();
                        downed.reviving = 0;
                        this._pushEvent("Teammate revived!", "#7CFC00");
                    }
                } else {
                    downed.reviving = Math.max(0, downed.reviving - dt);
                }
            }
        }
    }

    _allDowned(firefighters) {
        return firefighters.length > 0 && firefighters.every(f => f.downed || f._lost);
    }

    _checkLossConditions() {
        for (const fire of this.simulation.activeFires) {
            if (fire.cell.floorNumber === 0 &&
                fire.cell.window.fireIntensity >= LOSS_GROUND_FLOOR_THRESHOLD) return true;
        }
        let total = 0, burning = 0;
        for (const c of this.building.allCells()) { total++; if (c.isOnFire) burning++; }
        if (total === 0) return false;
        return (burning / total) >= LOSS_MAX_WINDOWS_ON_FIRE;
    }

    // Evacuees: charred, soaked NPCs that walk out and despawn.
    _spawnEvacuee(x) {
        const mesh = CharacterBuilder.buildEvacuee(this.world);
        const ev = { mesh, x, y: 0, vx: -6 - Math.random() * 3, life: 5 };
        mesh.setPosition(x, 0, BUILDING_FRONT_Z + 3);
        this.evacuees.push(ev);
    }

    _updateEvacuees(dt) {
        for (const ev of this.evacuees) {
            ev.x += ev.vx * dt;
            ev.life -= dt;
            ev.mesh.setPosition(ev.x, 0, BUILDING_FRONT_Z + 3);
        }
        this.evacuees = this.evacuees.filter(ev => {
            if (ev.life <= 0) { ev.mesh.remove(); return false; }
            return true;
        });
    }

    _collectFires() {
        if (!this.context || this.context.isHost) {
            if (!this.simulation) return [];
            return this.simulation.activeFires.map(f => ({
                x: f.cell.window.x, y: f.cell.window.y, z: f.cell.window.z,
                intensity: f.cell.window.fireIntensity, phase: f.cell.window.firePhase,
            }));
        }
        return this.guestFires;
    }

    // ===================== single-player setup =====================

    enterSinglePlayer() {
        this._buildWorld((Date.now() & 0x7fffffff) || 12345, INITIAL_FLOORS);
        this.controller = new FirefighterController(this.world, this.building, BUILDING_WIDTH / 2);
        this._wireSimHooks();
        this.context = new OfflineContext(this);
        this.events = [];
        this.state = 'game';
    }

    _buildWorld(seed, floors) {
        this.world = new ActionPhysicsWorld3D();
        this.building = new BuildingGenerator().generate(this.world, seed, floors);
        this.simulation = new SimulationManager(this.building);
        this.score = new ScoreManager();
        this.debris = new DebrisSpawner(this.world);
        this.birds = new BirdManager(this.world);
        this.vendor = new BeerVendor(this.world);
        this.hoses = new Map();
        this.evacuees = [];
        this.seed = seed;
    }

    _wireSimHooks() {
        this.simulation.onExtinguished = (cell) => {
            this.score.addExtinguish();
            if (cell.occupant) {
                if (cell.occupant.princess) {
                    this.score.addPrincessRescued();
                    this._pushEvent("PRINCESS RESCUED! +500", "#FFD700");
                } else {
                    this.score.addCivilianSaved();
                    this._pushEvent("Civilian saved! +150", "#7CFC00");
                }
                this._spawnEvacuee(cell.x * GRID_CELL_SIZE + GRID_CELL_SIZE / 2);
            }
        };
        this.simulation.onPersonLost = (cell) => {
            this.score.personLost();
            this._pushEvent("Someone was lost...", "#FF5555");
        };
    }

    // ===================== multiplayer setup =====================

    _enterLobby(asHost) {
        this.pendingHost = asHost;
        try {
            this.gui = new ActionNetManagerGUI(this.canvases, this.input, this.audio, { mode: 'p2p' });
            this.state = 'lobby';
        } catch (e) {
            console.error("[FireTower] lobby init failed:", e);
            this._pushEvent("Multiplayer unavailable", "#FF5555");
            this.state = 'menu';
        }
        if (this.gui && this.gui.on) {
            this.gui.on('joinedRoom', () => this._onJoinedRoom());
        }
    }

    _checkLobbyHandoff() {
        // Fallback for GUIs that don't emit 'joinedRoom': poll isInRoom().
        if (this.gui && !this.session && typeof this.gui.isInRoom === 'function' && this.gui.isInRoom()) {
            this._onJoinedRoom();
        }
    }

    _onJoinedRoom() {
        if (this.session) return;
        const net = this.gui.getNetManager();
        const isHost = (typeof net.isCurrentUserHost === 'function') ? net.isCurrentUserHost() : this.pendingHost;

        if (isHost) {
            this._buildWorld((Date.now() & 0x7fffffff) || 12345, INITIAL_FLOORS);
            this._wireSimHooks();
        } else {
            // Guest builds its world from the host snapshot (see buildGuestWorld).
            this.world = null; this.building = null; this.simulation = null;
            this.score = new ScoreManager();
            this.guestFires = [];
        }
        this.session = new FireSession(this, this.gui, isHost);
        this.context = new NetworkedContext(this, this.session);
        this.controller = this.session.localController;
        this.events = [];
        this.state = 'game';
    }

    // Guest: build a world from the host's seed (deterministic → same layout).
    buildGuestWorld(seed, floors) {
        this._buildWorld(seed, floors || INITIAL_FLOORS);
        this.guestGhosts = {
            debris: new GhostPool(this.world, 1.5, 1.5, 1.5, "#5A4632"),
            cans: new GhostPool(this.world, 0.7, 1.1, 0.7, "#FFB300"),
            birds: new GhostPool(this.world, 1.4, 0.6, 1.4, "#3A3A3A"),
        };
    }

    // Host: assemble the full state snapshot for the guest.
    buildHostSnapshot() {
        const fires = this.simulation.activeFires.map(f => ({
            f: f.cell.floorNumber, x: f.cell.x, i: f.cell.window.fireIntensity, p: f.cell.window.firePhase,
        }));
        const s = this.score;
        return {
            seed: this.seed,
            floors: this.building.floors.length,
            fires,
            score: { score: s.score, combo: s.combo, saved: s.peopleSaved, lost: s.peopleLost, princesses: s.princessesRescued },
            hazards: {
                debris: this.debris.pieces.map(p => ({ x: p.x, y: p.y, z: p.z })),
                cans: this.birds.cans.map(c => ({ x: c.x, y: c.y, z: c.z })),
                birds: this.birds.birds.map(b => ({ x: b.x, y: b.y, z: b.z })),
                vendor: this.vendor.active ? { x: this.vendor.active.x } : null,
            },
        };
    }

    // Guest: apply a host snapshot.
    applyGuestSnapshot(snap) {
        if (!this.building) return;
        // Grow guest building to match.
        while (this.building.floors.length < snap.floors) this.building.grow();

        // Fires → derive render list + reflect window state for the facade glass.
        this.guestFires = [];
        const lit = new Set();
        for (const fr of snap.fires) {
            const floor = this.building.floors[fr.f];
            if (!floor) continue;
            const cell = floor.cells[fr.x];
            if (!cell || !cell.window) continue;
            cell.window.fireIntensity = fr.i;
            if (cell.window.state !== 'on_fire') cell.window.setOnFire();
            lit.add(cell);
            this.guestFires.push({ x: cell.window.x, y: cell.window.y, z: cell.window.z, intensity: fr.i, phase: fr.p });
        }
        // Extinguish windows no longer lit.
        for (const c of this.building.allCells()) {
            if (c.window && c.window.state === 'on_fire' && !lit.has(c)) c.window.markExtinguished();
        }

        // Score display.
        if (snap.score) {
            this.score.score = snap.score.score;
            this.score.combo = snap.score.combo;
            this.score.peopleSaved = snap.score.saved;
            this.score.peopleLost = snap.score.lost;
            this.score.princessesRescued = snap.score.princesses;
        }

        // Hazard ghosts.
        if (this.guestGhosts && snap.hazards) {
            this.guestGhosts.debris.sync(snap.hazards.debris || []);
            this.guestGhosts.cans.sync(snap.hazards.cans || []);
            this.guestGhosts.birds.sync(snap.hazards.birds || []);
        }
    }

    // ===================== teardown =====================

    _teardown() {
        if (this.session) { try { this.session.teardown(); } catch (e) {} this.session = null; }
        if (this.world && this.world.clear) { try { this.world.clear(); } catch (e) {} }
        this.world = null; this.building = null; this.simulation = null;
        this.controller = null; this.context = null; this.gui = null;
        this.hoses = new Map(); this.evacuees = []; this.guestGhosts = null; this.guestFires = [];
    }

    _pushEvent(text, color) {
        this.events.unshift({ text, color: color || "#FFFFFF", life: 2.5 });
        if (this.events.length > 6) this.events.length = 6;
    }

    // ===================== camera =====================

    // Head-on framing of the facade, like the original's flat front view.
    _updateCamera() {
        const floors = this.building.floors.length;
        const cx = BUILDING_WIDTH / 2;
        const buildingH = floors * FLOOR_HEIGHT;
        const midY = buildingH / 2;
        // Head-on, tight: distance fits the building height snugly in the vertical FOV.
        const halfFov = (this.camera.fov || Math.PI * 0.35) / 2;
        const dist = (buildingH * 0.62) / Math.tan(halfFov) + 8;
        const focusY = midY * 0.9; // sit a touch low so the ground/firefighter are in frame
        this.camera.target = new Vector3(cx, focusY, 0);
        this.camera.position = new Vector3(cx, focusY, -dist);
    }

    // ===================== HUD / screens =====================

    _drawMenu(ctx) {
        ctx.fillStyle = "#0a0a2a";
        ctx.fillRect(0, 0, Game.WIDTH, Game.HEIGHT);
        ctx.textAlign = "center";
        ctx.fillStyle = "#FF6B35";
        ctx.font = "bold 56px sans-serif";
        ctx.fillText("THE HARD WAY", Game.WIDTH / 2, 170);
        ctx.fillStyle = "#FFC300";
        ctx.font = "bold 42px sans-serif";
        ctx.fillText("FIRETOWER", Game.WIDTH / 2, 222);
        ctx.fillStyle = "#FFFFFF";
        ctx.font = "20px sans-serif";
        ctx.fillText("Hose down the fires. Save the people. Be a hero.", Game.WIDTH / 2, 290);
        ctx.fillStyle = "#7CFC00";
        ctx.font = "bold 26px sans-serif";
        ctx.fillText("SPACE — Single Player", Game.WIDTH / 2, 350);
        ctx.fillStyle = "#9FD3FF";
        ctx.font = "bold 22px sans-serif";
        ctx.fillText("1 — Host Co-op     2 — Join Co-op", Game.WIDTH / 2, 388);
        ctx.fillStyle = "#AAAAAA";
        ctx.font = "16px sans-serif";
        const controls = [
            "A / D — move     W / S — aim     Q / Z or wheel — change floor",
            "SPACE or LMB — fire hose     E — buy beer / revive (hold)     F — pause",
        ];
        controls.forEach((c, i) => ctx.fillText(c, Game.WIDTH / 2, 450 + i * 26));
        ctx.textAlign = "left";
    }

    _drawHUD(ctx) {
        const local = this.context ? this.context.localController : this.controller;
        const s = this.score;
        ctx.textAlign = "left";
        ctx.fillStyle = "#FFFFFF";
        ctx.font = "bold 24px sans-serif";
        ctx.fillText(`SCORE ${s.score}`, 20, 34);
        ctx.font = "16px sans-serif";
        ctx.fillStyle = "#FFC300";
        ctx.fillText(`Combo x${s.combo}   Saved ${s.peopleSaved}   Lost ${s.peopleLost}   Princesses ${s.princessesRescued}/3`, 20, 58);

        if (local) {
            this._bar(ctx, 20, 76, 200, 16, local.hp / HP_MAX, "#E63946", `HP ${Math.ceil(local.hp)}`);
            this._bar(ctx, 20, 98, 200, 16, local.pe / PE_MAX, "#4FC3F7", `PE ${Math.ceil(local.pe)}`);
            ctx.fillStyle = "#FFFFFF";
            ctx.font = "16px sans-serif";
            ctx.fillText(`Floor ${local.currentFloor + 1}/${this.building.floors.length}`, 20, 134);
            if (local.downed) {
                ctx.fillStyle = "#FF5555";
                ctx.font = "bold 18px sans-serif";
                ctx.fillText(`DOWNED — bleeding out ${Math.ceil(local.bleedout)}s`, 20, 158);
            }
        }

        if (this.reviveProgress > 0) {
            this._bar(ctx, Game.WIDTH / 2 - 100, Game.HEIGHT - 80, 200, 14, this.reviveProgress, "#7CFC00", "Reviving…");
        }
        if (this.vendorPrompt) {
            ctx.textAlign = "center";
            ctx.fillStyle = "#FFD700";
            ctx.font = "bold 20px sans-serif";
            ctx.fillText("Press E to buy beer (100 pts)", Game.WIDTH / 2, Game.HEIGHT - 40);
            ctx.textAlign = "left";
        }
        if (this.session) {
            ctx.fillStyle = this.session.isHost ? "#7CFC00" : "#9FD3FF";
            ctx.font = "14px sans-serif";
            ctx.fillText(this.session.isHost ? "CO-OP — HOST" : "CO-OP — GUEST", 20, 180);
        }

        ctx.textAlign = "right";
        this.events.forEach((e, i) => {
            ctx.globalAlpha = Math.min(1, e.life / 2.5);
            ctx.fillStyle = e.color;
            ctx.font = "bold 18px sans-serif";
            ctx.fillText(e.text, Game.WIDTH - 20, 36 + i * 24);
        });
        ctx.globalAlpha = 1;
        ctx.textAlign = "left";
    }

    _bar(ctx, x, y, w, h, frac, color, label) {
        frac = Math.max(0, Math.min(1, frac));
        ctx.fillStyle = "rgba(0,0,0,0.5)";
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = color;
        ctx.fillRect(x, y, w * frac, h);
        ctx.strokeStyle = "#FFFFFF";
        ctx.strokeRect(x, y, w, h);
        ctx.fillStyle = "#FFFFFF";
        ctx.font = "12px sans-serif";
        ctx.fillText(label, x + 6, y + 12);
    }

    _drawCenterOverlay(ctx, title, sub) {
        ctx.fillStyle = "rgba(0,0,0,0.55)";
        ctx.fillRect(0, 0, Game.WIDTH, Game.HEIGHT);
        ctx.textAlign = "center";
        ctx.fillStyle = "#FFFFFF";
        ctx.font = "bold 48px sans-serif";
        ctx.fillText(title, Game.WIDTH / 2, Game.HEIGHT / 2 - 10);
        if (sub) { ctx.font = "20px sans-serif"; ctx.fillText(sub, Game.WIDTH / 2, Game.HEIGHT / 2 + 30); }
        ctx.textAlign = "left";
    }

    _drawGameOver(ctx) {
        ctx.fillStyle = "rgba(0,0,0,0.7)";
        ctx.fillRect(0, 0, Game.WIDTH, Game.HEIGHT);
        ctx.textAlign = "center";
        ctx.fillStyle = "#FF6B35";
        ctx.font = "bold 52px sans-serif";
        ctx.fillText("THE BUILDING FELL", Game.WIDTH / 2, 200);
        ctx.fillStyle = "#FFFFFF";
        ctx.font = "bold 30px sans-serif";
        ctx.fillText(`Final Score: ${this.score.getFinalScore()}`, Game.WIDTH / 2, 270);
        ctx.fillStyle = "#FFC300";
        ctx.font = "bold 40px sans-serif";
        ctx.fillText(this.score.getRank(), Game.WIDTH / 2, 330);
        ctx.fillStyle = "#FFFFFF";
        ctx.font = "18px sans-serif";
        ctx.fillText(`Saved ${this.score.peopleSaved}   Lost ${this.score.peopleLost}   Princesses ${this.score.princessesRescued}/3`, Game.WIDTH / 2, 380);
        ctx.fillStyle = "#7CFC00";
        ctx.font = "bold 24px sans-serif";
        ctx.fillText("Press SPACE for menu", Game.WIDTH / 2, 450);
        ctx.textAlign = "left";
    }
}

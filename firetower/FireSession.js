// ===== firetower/FireSession.js =====
// 2-player P2P co-op composition (see §9), built on the ActionSim stack:
//   - Host runs an authoritative ActionSimServer (its own client via loopback + the
//     guest via P2P) PLUS the fire sim, hazards, scoring, and hose resolution for BOTH
//     firefighters (it owns every player's authoritative controller).
//   - Guest runs an ActionSimClient only: it predicts its own firefighter and renders
//     the host's firefighter via interpolation. Building/fire/hazard/score state arrive
//     from the host through SyncSystem ("snapshot" source), and the guest builds its
//     world from the snapshot's seed on first receipt.
//
// Game provides three callbacks so this file stays networking-only:
//   game.buildGuestWorld(seed, floors)  game.applyGuestSnapshot(snap)  game.buildHostSnapshot()

class FireSession {
    constructor(game, gui, isHost) {
        this.game = game;
        this.gui = gui;
        this.isHost = isHost;
        this.net = gui.getNetManager();
        this.localId = this.net.peerId;
        this.sync = gui.syncSystem;

        this.server = null;
        this.client = null;
        this.localController = null;
        this.localEntity = null;
        this.remotes = new Map();   // id -> { controller }
        this.guestEntities = new Map(); // host: id -> PlayerEntity
        this.ready = false;         // guest: world built yet?

        const p2p = new ActionSimP2PTransport(this.net);
        this.p2p = p2p;

        if (isHost) {
            this._initHost(p2p);
        } else {
            this._initGuest(p2p);
        }
    }

    // ---------- host ----------
    _initHost(p2p) {
        // Host's world/building already created by Game before the session.
        const spawnX = BUILDING_WIDTH * 0.35;
        this.localController = new FirefighterController(this.game.world, this.game.building, spawnX);
        this.localEntity = new PlayerEntity(this.localController);

        const [srvEnd, cliEnd] = ActionSimLoopbackTransport.pair("__server__:" + this.localId, this.localId);
        const composite = new ActionSimCompositeTransport([p2p, srvEnd]);

        this.server = new ActionSimServer({
            transport: composite,
            stepWorld: () => {},          // firefighters are kinematic; sim runs in Game
            historyTicks: 64,
            replayTicks: 0,
        });
        this.server.addPlayer(this.localId, this.localEntity);

        this.client = new ActionSimClient({
            transport: cliEnd,
            localId: this.localId,
            localEntity: this.localEntity,
            stepWorld: () => {},
            sampleCommand: () => this.localController.buildCommand(this.game.input),
            onRemoteState: (id, s) => this._applyRemote(id, s),
            renderPolicy: "latest",
        });

        // Guest joins/leaves.
        this.net.on("userJoined", (user) => this._addGuest(user && user.peerId));
        this.net.on("guestLeft", (info) => this._removeGuest(info && info.peerId));
        this.net.on("userLeft", (info) => this._removeGuest(info && info.peerId));

        // SyncSystem: broadcast the full host snapshot to the guest.
        this.sync.setSendFunction((msg) => {
            const ch = this.net.getDataChannel && this.net.getDataChannel();
            if (ch && ch.readyState === "open") ch.send(JSON.stringify(msg));
            else this.net.send(msg);
        });
        this.sync.register("snapshot", { getFields: () => this.game.buildHostSnapshot() });
        this.sync.start();

        this.ready = true;
    }

    _addGuest(id) {
        if (!id || id === this.localId || this.guestEntities.has(id)) return;
        const spawnX = BUILDING_WIDTH * 0.65;
        const controller = new FirefighterController(this.game.world, this.game.building, spawnX);
        const entity = new PlayerEntity(controller);
        this.guestEntities.set(id, entity);
        this.server.addPlayer(id, entity);
    }

    _removeGuest(id) {
        if (!id) return;
        if (this.server && this.server.hasPlayer(id)) this.server.removePlayer(id);
        const e = this.guestEntities.get(id);
        if (e) { e.controller.remove(); this.guestEntities.delete(id); }
        this._removeRemote(id);
    }

    // ---------- guest ----------
    _initGuest(p2p) {
        // World/building are built lazily from the first snapshot (needs the seed).
        // Until then we hold a placeholder controller at a default spawn; it is rebound
        // once the building exists.
        this.localController = null;
        this.localEntity = null;

        // Receive host snapshots.
        this.sync.setSendFunction((msg) => {
            const ch = this.net.getDataChannel && this.net.getDataChannel();
            if (ch && ch.readyState === "open") ch.send(JSON.stringify(msg));
            else this.net.send(msg);
        });
        this.sync.on && this.sync.on("remoteUpdated", () => this._consumeSnapshot());
        this.sync.start();

        // Some transports surface sync over the generic message event.
        this.net.on("message", (msg) => {
            if (msg && msg.type === "syncUpdate") this.sync.handleSyncUpdate(msg);
        });
    }

    _ensureGuestWorld(snap) {
        if (this.ready || !snap || snap.seed == null) return;
        this.game.buildGuestWorld(snap.seed, snap.floors);
        const spawnX = BUILDING_WIDTH * 0.65;
        this.localController = new FirefighterController(this.game.world, this.game.building, spawnX);
        this.localEntity = new PlayerEntity(this.localController);
        this.client = new ActionSimClient({
            transport: this.p2p,
            localId: this.localId,
            localEntity: this.localEntity,
            stepWorld: () => {},
            sampleCommand: () => this.localController.buildCommand(this.game.input),
            onRemoteState: (id, s) => this._applyRemote(id, s),
            renderPolicy: "latest",
        });
        this.ready = true;
    }

    _consumeSnapshot() {
        const snap = this.sync.getRemote("snapshot");
        if (!snap) return;
        this._ensureGuestWorld(snap);
        if (this.ready) this.game.applyGuestSnapshot(snap);
    }

    // ---------- shared ----------
    fixedTick(dt) {
        if (this.client) this.client.tick(dt);
        if (this.isHost && this.server) this.server.tick(dt);
    }

    update(dt) {
        if (this.client) this.client.sampleRemotes();
        if (!this.isHost) this._consumeSnapshot();
    }

    _applyRemote(id, state) {
        if (id === this.localId) return;
        // Host already renders guests via their authoritative server-entity controllers —
        // don't also create an interpolated avatar for them (would double-render).
        if (this.isHost && this.guestEntities.has(id)) return;
        let r = this.remotes.get(id);
        if (!r) {
            const controller = new FirefighterController(this.game.world, this.game.building, BUILDING_WIDTH / 2);
            r = { controller };
            this.remotes.set(id, r);
        }
        r.controller.setState(state);
    }

    _removeRemote(id) {
        const r = this.remotes.get(id);
        if (r) { r.controller.remove(); this.remotes.delete(id); }
    }

    // Host resolves hose for its own + every guest's authoritative controller.
    authoritativeFirefighters() {
        if (!this.isHost) return [];
        const list = [this.localController];
        for (const e of this.guestEntities.values()) list.push(e.controller);
        return list;
    }

    remoteAvatars() {
        const out = [];
        // Host renders guests via their authoritative controllers; guest renders the
        // host via the interpolated remote avatar.
        if (this.isHost) {
            for (const e of this.guestEntities.values()) out.push(e.controller);
        } else {
            for (const r of this.remotes.values()) out.push(r.controller);
        }
        return out;
    }

    teardown() {
        try { this.sync.stop && this.sync.stop(); } catch (e) {}
        try { this.sync.unregister && this.sync.unregister("snapshot"); } catch (e) {}
        try { this.p2p.destroy && this.p2p.destroy(); } catch (e) {}
    }
}

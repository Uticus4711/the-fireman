// ===== firetower/FireContext.js =====
// Offline / networked seam (see §9). Game talks only to a context: the context owns
// how the LOCAL firefighter is integrated and who is authoritative. Offline is its own
// host. Networked delegates to a FireSession (ActionSim server/client).

class OfflineContext {
    constructor(game) { this.game = game; }

    get isNetworked() { return false; }
    get isHost() { return true; }
    get localController() { return this.game.controller; }

    // Integrate the local firefighter for one fixed tick.
    fixedTick(dt) {
        const c = this.game.controller;
        c.applyCommand(c.buildCommand(this.game.input), dt);
    }

    update(dt) {}

    // Firefighters whose hose the host should resolve authoritatively.
    authoritativeFirefighters() { return [this.game.controller]; }

    // Remote avatars to render (none offline).
    remoteAvatars() { return []; }
}

class NetworkedContext {
    constructor(game, session) {
        this.game = game;
        this.session = session;
    }

    get isNetworked() { return true; }
    get isHost() { return this.session.isHost; }
    get localController() { return this.session.localController; }

    fixedTick(dt) { this.session.fixedTick(dt); }
    update(dt) { this.session.update(dt); }

    authoritativeFirefighters() { return this.session.authoritativeFirefighters(); }
    remoteAvatars() { return this.session.remoteAvatars(); }
}

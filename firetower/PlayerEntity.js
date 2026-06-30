// ===== firetower/PlayerEntity.js =====
// ActionSim entity wrapper around a FirefighterController (see §4 command struct, §9).
// The sim framework calls beginStep(cmd, dt) → stepWorld(dt) → endStep(dt), then getState().
// On the client it also calls setState(authState) during reconcile, and optional
// beginResim/endResim around command replay. The firefighter is kinematic, so all of
// its integration happens in beginStep; endStep is a no-op.

class PlayerEntity {
    constructor(controller) {
        this.controller = controller;
        this.lastFired = false;
    }

    beginStep(cmd, dt) {
        this.lastFired = this.controller.applyCommand(cmd, dt);
    }

    endStep(dt) {
        // Firefighter is kinematic — nothing to finalize after the world step.
    }

    getState() { return this.controller.getState(); }

    setState(s) { this.controller.setState(s); }

    // Optional resim hooks: nothing render-only to suppress here.
    beginResim() {}
    endResim() {}
}

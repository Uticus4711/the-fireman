// ===== firetower/HoseVisual.js =====
// Blue spheres along a real projectile arc (see §10). Parameterized by FLIGHT TIME,
// not raw distance. Transparency isn't a real engine property, so we toggle the
// spheres in/out of the render world instead of fading alpha.

const HOSE_SEGMENTS = 16;

class HoseVisual {
    constructor(world) {
        this.world = world;
        this.segments = [];
        for (let i = 0; i < HOSE_SEGMENTS; i++) {
            const s = new ActionPhysicsSphere3D(0.55, 0, new Vector3(0, -1000, 0), "#FFE14D");
            this.segments.push(s);
        }
        this.active = false;
    }

    _setActive(on) {
        if (on === this.active) return;
        this.active = on;
        for (const s of this.segments) {
            if (on) this.world.addObject(s);
            else this.world.removeObject(s);
        }
    }

    // Returns the world-space arc points for hit testing.
    sampleArc(origin, aimAngle) {
        const vy = Math.sin(aimAngle) * HOSE_SPEED;
        const vz = Math.cos(aimAngle) * HOSE_SPEED;
        const flightTime = (2 * vy) / HOSE_GRAVITY || 0;
        const pts = [];
        for (let i = 0; i < HOSE_SEGMENTS; i++) {
            const tau = (i / (HOSE_SEGMENTS - 1)) * flightTime;
            const px = origin.x;
            const py = origin.y + vy * tau - 0.5 * HOSE_GRAVITY * tau * tau;
            const pz = origin.z + vz * tau;
            pts.push(new Vector3(px, py, pz));
        }
        return pts;
    }

    update(origin, aimAngle, active) {
        this._setActive(active);
        if (!active) return;
        const pts = this.sampleArc(origin, aimAngle);
        for (let i = 0; i < HOSE_SEGMENTS; i++) {
            this.segments[i].transform.position.set(pts[i].x, pts[i].y, pts[i].z);
        }
    }
}

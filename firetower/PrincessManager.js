// ===== firetower/PrincessManager.js =====
// Princess spawn + rescue rules (see §7.5). Three princesses are placed in distinct
// occupied cells across random floors (deterministic per seed). Rescue happens when
// the princess's window fire is extinguished — handled by SimulationManager.onExtinguished
// (Game wires the +500 score there). This module owns placement and rescue bookkeeping.

const PrincessManager = {
    PRINCESS_COUNT: 3,

    // Place princesses into occupied cells, swapping their civilian occupant for a
    // crowned princess. Returns the list of princess cells.
    place(world, building, rng) {
        const occupied = building.allCells().filter(c => c.isOccupied && c.occupant && !c.occupant.princess);
        const cells = [];
        let guard = 0;
        while (cells.length < this.PRINCESS_COUNT && occupied.length > 0 && guard++ < 500) {
            const idx = rng.int(occupied.length);
            const cell = occupied.splice(idx, 1)[0];
            if (cell.occupant && cell.occupant.group) cell.occupant.group.remove();
            const princess = CharacterBuilder.buildPrincess(world);
            cell.occupant = {
                type: { name: "Princess", color: PRINCESS_DRESS_COLOR },
                princess: true,
                group: princess,
            };
            cell.window.setOccupant(princess);
            cells.push(cell);
        }
        return cells;
    },
};

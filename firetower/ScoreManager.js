// ===== firetower/ScoreManager.js =====
// Ported from the original game.js scoring (see FIRETOWER_DESIGN.md §16).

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
        // Original: each extinguish = 100 + floor(combo/3)*25 (flat 25 per tier).
        this.score += SCORE_EXTINGUISH + Math.floor(this.combo / COMBO_BONUS_INTERVAL) * COMBO_TIER_BONUS;
    }

    addCivilianSaved() {
        this.peopleSaved++;
        this.score += SCORE_CIVILIAN_SAVED;
    }

    addPrincessRescued() {
        this.princessesRescued++;
        this.peopleSaved++;
        this.score += SCORE_PRINCESS_RESCUED; // 500 per princess
    }

    addBirdSaved() {
        this.score += SCORE_BIRD_SAVED;
    }

    addBeerCan() {
        this.score += SCORE_BEER_CAN;
    }

    addPenalty(amount) {
        this.score += amount; // amount is negative for penalties
        if (this.score < 0) this.score = 0;
    }

    personLost() {
        this.peopleLost++;
    }

    resetCombo() {
        this.combo = 0;
    }

    // Original ranks on a bonus-augmented score, not raw score.
    getFinalScore() {
        return this.score + this.peopleSaved * 50 + this.princessesRescued * 200;
    }

    // Thresholds/names match game.js HERO_RANKS exactly.
    getRank() {
        const s = this.getFinalScore();
        if (s >= 5000) return "LEGENDARY HERO";
        if (s >= 3500) return "TRUE HERO";
        if (s >= 2000) return "BRAVE";
        if (s >= 1000) return "TRYING";
        return "DISGRACEFUL";
    }
}

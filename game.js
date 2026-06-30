/****************** THE HARD WAY — ActionEngineJS ******************
 * A firefighting game about rising to the occasion.
 * The trucks are dead. The water's gone. The building is burning
 * floor by floor with 47 people trapped inside, including three
 * princesses from the royal visit. There is only one thing left
 * to do. One thing this city can count on. You.
 *
 * Controls:
 *   ← →      Sidestep (dodge falling debris!)
 *   Mouse     Aim
 *   Click/Space  Unleash
 *   P         Pause
 *
 * This Game class slots into the ActionEngine ecosystem:
 *   constructor(canvases, input, audio)
 *   action_update(dt)
 *   action_draw(alpha)
 *
 * Uses:
 *   input.isKeyPressed('DirLeft/DirRight/Action1')
 *   input.isPointerJustDown() / getPointerPosition()
 *   input.registerElement / isElementHovered / isElementJustPressed
 *   audio.createSweepSound / createComplexSound / play
 *   gameCanvas.getContext('2d') + guiCtx + debugCtx
 *   Fixed 800x600 coordinate space
 ******************************************************************/

// ===================== CUTSCENE DATA =====================
const INTRO_PANELS = [
    {
        lines: [
            'CITY CENTER — 3:47 AM',
            '━━━━━━━━━━━━━━━━━━━━━',
            '',
            'The fire alarm screams across the night.',
            '47 people are trapped on the upper floors.',
            'Three princesses from the royal visit',
            'are somewhere in the inferno.',
        ],
        duration: 0,
    },
    {
        lines: [
            'FIRST RESPONSE — COLLAPSED',
            '━━━━━━━━━━━━━━━━━━━━━━━━━',
            '',
            'Engine 7: radiator blown. Engine 12: seized.',
            'The transmission fluid pools under the cabs.',
            'The water reserves? Bone dry.',
            'The citys entire fleet is dead in the station.',
        ],
        duration: 0,
    },
    {
        lines: [
            'THE CHIEFS WORDS',
            '━━━━━━━━━━━━━━━━━━',
            '',
            '"The rigs are gone. The hoses are empty.',
            'There isnt a drop of water in this city',
            'that can reach those flames."',
            '',
            'He looks at you. His voice drops.',
        ],
        duration: 0,
    },
    {
        lines: [
            'THE CHIEFS WORDS (cont.)',
            '━━━━━━━━━━━━━━━━━━━━━━━━',
            '',
            '"Son... there is NOTHING left.',
            'Nothing except what you were born with.',
            '',
            'If those people are gonna make it,',
            'YOU are the only hope theyve got.',
            'Now get out there and do what God intended."',
        ],
        duration: 0,
    },
    {
        lines: [
            'THE MOMENT OF TRUTH',
            '━━━━━━━━━━━━━━━━━━━',
            '',
            'You step out of the station.',
            'The heat hits you like a wall.',
            '47 lives. Three princesses. One shot.',
            'The trucks are dead.',
            'The water is gone.',
            '',
            'But you? YOU are just getting started.',
        ],
        duration: 0,
    },
    {
        lines: [
            '',
            '★ THE HARD WAY ★',
            '━━━━━━━━━━━━━━━━',
            '',
            'When nothing else works...',
            'you work with what youve got.',
        ],
        duration: 0,
        isTitle: true,
    },
];

const CIVILIAN_NAMES = [
    'Martha', 'James', 'Elena', 'Tom', 'Rosa',
    'Carlos', 'Lily', 'Omar', 'Suki', 'Frank',
    'Diana', 'Hank', 'Iris', 'Milo', 'Nina',
];

const PRINCESSES = [
    { name: 'Princess Penelope', color: '#ff69b4', crownColor: '#ffd700', bonus: 500, rank: 0 },
    { name: 'Princess Aurelia', color: '#c084fc', crownColor: '#ffd700', bonus: 500, rank: 1 },
    { name: 'Princess Seraphina', color: '#60a5fa', crownColor: '#ffd700', bonus: 500, rank: 2 },
];

const DISTRESS_LINES = [
    'HELP!',
    'OVER HERE!',
    'PLEASE!',
    'SAVE US!',
    'THE FIRE!',
    'WERE TRAPPED!',
    'SOMEBODY!',
    'I CANT BREATHE!',
    'THIS WAY!',
    'HURRY!',
];

const DEBRIS_TYPES = [
    { name: 'brick', w: 14, h: 10, color: '#8b4513', border: '#5a2d0a', icon: '▬' },
    { name: 'couch', w: 30, h: 18, color: '#cc4444', border: '#882222', icon: '█' },
    { name: 'beam', w: 36, h: 8, color: '#6a6a7a', border: '#444455', icon: '═' },
    { name: 'microwave', w: 20, h: 14, color: '#cccccc', border: '#888888', icon: '▀' },
    { name: 'bathtub', w: 32, h: 18, color: '#eeeedd', border: '#aaaacc', icon: '▆' },
];

const HERO_RANKS = [
    { minScore: 5000, title: 'LEGENDARY HERO', emblem: '★★★', color: '#ffd700' },
    { minScore: 3500, title: 'TRUE HERO',      emblem: '★★',  color: '#c084fc' },
    { minScore: 2000, title: 'BRAVE',          emblem: '★',   color: '#60a5fa' },
    { minScore: 1000, title: 'TRYING',         emblem: '-',   color: '#fbbf24' },
    { minScore: 0,    title: 'DISGRACEFUL',    emblem: '✗',   color: '#ef4444' },
];

class Game {
    static WIDTH = 800;
    static HEIGHT = 600;

    constructor(canvases, input, audio) {
        this.input = input;
        this.audio = audio;
        this.guiCtx = canvases.guiCtx;
        this.debugCtx = canvases.debugCtx;
        this.W = Game.WIDTH;
        this.H = Game.HEIGHT;

        // WebGL2 fire shader system — OVERLAY on top of everything
        this.gl = null;
        this._fireProg = null;
        const gl = canvases.gameCanvas.getContext('webgl2', { alpha: true, premultipliedAlpha: false, antialias: false });
        if (gl) {
            this.gl = gl;
            canvases.gameCanvas.style.zIndex = '4';
            canvases.gameCanvas.style.pointerEvents = 'none';
            this._initFireShader(gl);
        }

        // ----- LAYOUT CONSTANTS -----
        this.FLOORS = 7;
        this.WINDS = 7;
        this.WIN_W = 64;
        this.WIN_H = 48;
        this.WIN_GAP = 10;
        this.WALL = 14;
        this.ROOF = 56;
        this.totalBuildW = this.WINDS * (this.WIN_W + this.WIN_GAP) - this.WIN_GAP + this.WALL * 2;
        this.buildingX = (this.W - this.totalBuildW) / 2;
        this.buildingW = this.totalBuildW;
        this.buildingTop = 52;
        this.buildingH = this.FLOORS * (this.WIN_H + this.WIN_GAP) - this.WIN_GAP + this.ROOF + this.WALL;
        this.groundY = this.buildingTop + this.buildingH;

        // ----- INTRO CUTSCENE -----
        this.introPanel = 0;
        this._introHold = 0;

        // ----- FIREFIGHTER -----
        this.ff = {
            x: this.W / 2,
            y: this.groundY + 30,
            aimX: this.W / 2,
            aimY: this.groundY - 100,
            side: 1,
            stride: 0,
            pulse: 0,
            stunTimer: 0,
            health: 100,
            maxHealth: 100,
            pe: 100,
            maxPe: 100,
            grounded: false,
        };

        // ----- WINDOWS -----
        this.windows = [];
        for (let r = 0; r < this.FLOORS; r++) {
            this.windows[r] = [];
            for (let c = 0; c < this.WINDS; c++) {
                const wx = this.buildingX + this.WALL + c * (this.WIN_W + this.WIN_GAP);
                const wy = this.buildingTop + this.ROOF + r * (this.WIN_H + this.WIN_GAP);
                this.windows[r][c] = {
                    x: wx, y: wy,
                    fire: 0,
                    hitFlash: 0,
                    person: null,
                    breakTimer: 0,
                };
            }
        }

        // ----- PEOPLE / PRINCESS STATE -----
        this.civiliansSaved = 0;
        this.civiliansLost = 0;
        this.totalCivilians = 0;
        this.princesses = [];    // { rank, name, color, saved, window: {r,c} }

        // ----- DEBRIS -----
        this.debris = [];
        this.debrisTimer = 1.5;
        this.debrisInterval = 2.5;

        // ----- PARTICLES -----
        this.particles = [];

        // ----- BIRDS (on fire) -----
        this.birds = [];
        this._birdTimer = 3;

        // ----- BEER CANS (from saved birds) -----
        this.beerCans = [];

        // ----- BEER VENDOR (bikini concession lady) -----
        this.vendor = null;
        this._vendorTimer = 10 + Math.random() * 10;

        // ----- GAME STATE -----
        this.state = 'intro';   // intro | menu | playing | paused | over
        this.score = 0;
        this.best = 0;
        this.combo = 0;
        this.maxCombo = 0;
        this.firesOut = 0;
        this._hoseCd = 0;
        this._hoseActive = false;
        this._hoseDur = 0;
        this.spawnTimer = 0;
        this.spawnInterval = 2.8;
        this.diffTimer = 0;
        this._t = 0;
        this._popups = [];
        this._shakeMag = 0;
        this._overTimer = 0;
        this._lastFireCount = 0;

        // ----- STARS -----
        this._stars = [];
        for (let i = 0; i < 50; i++) this._stars.push({
            x: Math.random() * this.W, y: Math.random() * this.buildingTop * 0.8,
            r: 0.5 + Math.random() * 1.5, a: 0.3 + Math.random() * 0.7, sp: 0.3 + Math.random() * 0.7,
        });

        // ----- SMOKE PLUMES (background decorative) -----
        this._smokePlumes = [];
        for (let i = 0; i < 8; i++) this._smokePlumes.push({
            x: this.buildingX + Math.random() * this.buildingW,
            y: this.buildingTop - 20 - Math.random() * 40,
            w: 20 + Math.random() * 40,
            spd: 10 + Math.random() * 20,
            ph: Math.random() * 6.28,
        });

        this.setupAudio();
        this.registerElements();
        this.loadBest();
    }

    // ===================== AUDIO =====================
    setupAudio() {
        this.audio.createSweepSound('hose', { startFreq: 200, endFreq: 80, type: 'sawtooth', duration: 0.3, envelope: { attack: 0.01, decay: 0.08, sustain: 0.2, release: 0.2 } });
        this.audio.createSweepSound('extinguish', { startFreq: 400, endFreq: 1200, type: 'sine', duration: 0.15, envelope: { attack: 0.005, decay: 0.08, sustain: 0, release: 0.05 } });
        this.audio.createComplexSound('sizzle', { frequencies: [2000, 1500, 1000], types: ['square', 'sawtooth', 'sine'], mix: [0.3, 0.3, 0.4], duration: 0.3, envelope: { attack: 0.01, decay: 0.15, sustain: 0.1, release: 0.1 } });
        this.audio.createComplexSound('alarm', { frequencies: [440, 550], types: ['square', 'sawtooth'], mix: [0.5, 0.5], duration: 0.2, envelope: { attack: 0.02, decay: 0.05, sustain: 0.1, release: 0.05 } });
        this.audio.createSweepSound('menuhit', { startFreq: 300, endFreq: 600, type: 'triangle', duration: 0.08, envelope: { attack: 0.005, decay: 0.06, sustain: 0, release: 0.015 } });
        this.audio.createSweepSound('gameover', { startFreq: 400, endFreq: 80, type: 'sawtooth', duration: 1.0, envelope: { attack: 0.02, decay: 0.3, sustain: 0.3, release: 0.4 } });
        this.audio.createComplexSound('combo', { frequencies: [523, 659, 784], types: ['triangle', 'sine', 'triangle'], mix: [0.3, 0.4, 0.3], duration: 0.2, envelope: { attack: 0.01, decay: 0.08, sustain: 0.05, release: 0.06 } });
        this.audio.createComplexSound('saved', { frequencies: [660, 880, 1100], types: ['sine', 'triangle', 'sine'], mix: [0.4, 0.3, 0.3], duration: 0.3, envelope: { attack: 0.01, decay: 0.1, sustain: 0.1, release: 0.09 } });
        this.audio.createComplexSound('princess', { frequencies: [523, 659, 784, 1047], types: ['sine', 'triangle', 'sine', 'sine'], mix: [0.3, 0.3, 0.2, 0.2], duration: 0.5, envelope: { attack: 0.01, decay: 0.15, sustain: 0.2, release: 0.2 } });
        this.audio.createComplexSound('lost', { frequencies: [300, 200, 100], types: ['sawtooth', 'sawtooth', 'sine'], mix: [0.4, 0.4, 0.2], duration: 0.6, envelope: { attack: 0.02, decay: 0.2, sustain: 0.2, release: 0.2 } });
        this.audio.createComplexSound('introhit', { frequencies: [220, 440, 660], types: ['sine', 'triangle', 'sine'], mix: [0.5, 0.3, 0.2], duration: 0.5, envelope: { attack: 0.02, decay: 0.15, sustain: 0.1, release: 0.2 } });
        this.audio.createComplexSound('hype', { frequencies: [440, 554, 659, 880], types: ['sine', 'triangle', 'sine', 'triangle'], mix: [0.3, 0.3, 0.2, 0.2], duration: 0.8, envelope: { attack: 0.01, decay: 0.2, sustain: 0.3, release: 0.3 } });
        this.audio.createSweepSound('debris_hit', { startFreq: 100, endFreq: 30, type: 'sawtooth', duration: 0.4, envelope: { attack: 0.01, decay: 0.1, sustain: 0.1, release: 0.2 } });
        this.audio.setVolume(0.5);
    }

    sfx(name, vol) { try { this.audio.play(name, { volume: vol || 0.35 }); } catch (e) {} }

    // ===================== INPUT ELEMENTS =====================
    registerElements() {
        const W = this.W;
        const H = this.H;
        this.input.registerElement('menu_play', { bounds: () => ({ x: (W - 280) / 2, y: 360, width: 280, height: 58 }) }, 'gui');
        this.input.registerElement('over_retry', { bounds: () => ({ x: (W - 260) / 2, y: 420, width: 260, height: 50 }) }, 'gui');
        this.input.registerElement('over_menu', { bounds: () => ({ x: (W - 260) / 2, y: 478, width: 260, height: 44 }) }, 'gui');
        this.input.registerElement('intro_skip', { bounds: () => ({ x: W - 75, y: H - 22, width: 60, height: 16 }) }, 'gui');
    }

    // ===================== PERSISTENCE =====================
    loadBest() { try { const r = localStorage.getItem('hardway.best'); if (r) this.best = parseInt(r) || 0; } catch (e) {} }
    saveBest() { if (this.score > this.best) { this.best = this.score; try { localStorage.setItem('hardway.best', String(this.best)); } catch (e) {} } }

    // ===================== STATE MACHINE =====================
    go(state) {
        this.state = state;
        if (state === 'playing') this.resetGame();
    }

    skipIntro() {
        this.introPanel = INTRO_PANELS.length;
        this.state = 'menu';
        this._introHold = 0;
        this.sfx('hype', 0.5);
    }

    resetGame() {
        for (let r = 0; r < this.FLOORS; r++)
            for (let c = 0; c < this.WINDS; c++) {
                const w = this.windows[r][c];
                w.fire = 0;
                w.hitFlash = 0;
                w.person = null;
                w.breakTimer = 0;
            }

        this.debris = [];
        this.debrisTimer = 1.5;
        this.debrisInterval = 2.5;
        this.birds = [];
        this._birdTimer = 3;
        this.beerCans = [];
        this.vendor = null;
        this._vendorTimer = 10 + Math.random() * 10;
        this.ff.stunTimer = 0;
        this.ff.health = this.ff.maxHealth;
        this.ff.pe = this.ff.maxPe;
        this.ff.grounded = false;
        this.particles = [];
        this._popups = [];
        this.score = 0;
        this.combo = 0;
        this.maxCombo = 0;
        this.firesOut = 0;
        this.civiliansSaved = 0;
        this.civiliansLost = 0;
        this.totalCivilians = 0;
        this._hoseCd = 0;
        this._hoseActive = false;
        this.spawnTimer = 0;
        this.spawnInterval = 2.8;
        this.diffTimer = 0;
        this._shakeMag = 0;
        this._overTimer = 0;
        this._lastFireCount = 0;
        this.ff.x = this.W / 2;

        // Place princesses in specific windows
        this.princesses = [];
        const used = new Set();
        for (let p = 0; p < PRINCESSES.length; p++) {
            let r, c, key;
            do { r = 0 | (Math.random() * (this.FLOORS - 1)); c = 0 | (Math.random() * this.WINDS); key = r + ',' + c; }
            while (used.has(key));
            used.add(key);
            const win = this.windows[r][c];
            win.person = { type: 'princess', rank: p, name: PRINCESSES[p].name, color: PRINCESSES[p].color, crownColor: PRINCESSES[p].crownColor, saved: false, lost: false, distress: 0, waveT: Math.random() * 6.28 };
            this.princesses.push({ rank: p, name: PRINCESSES[p].name, color: PRINCESSES[p].color, saved: false, lost: false, window: { r, c } });
        }

        // Place civilians in random windows
        const SKIN_TONES = ['#d4a574','#c4956a','#e8c49a','#b8845a','#f0d4b0','#a07050'];
        const HAIR_COLORS = ['#2a1a0a','#4a3020','#6a4030','#c8a030','#1a0a00','#8a3020','#3a3a4a','#a05030'];
        const CLOTHES = ['#446688','#884466','#668844','#556677','#774455','#667755','#885566','#556688'];
        for (let r = 0; r < this.FLOORS; r++) {
            for (let c = 0; c < this.WINDS; c++) {
                if (this.windows[r][c].person) continue;
                if (Math.random() < 0.4) {
                    this.windows[r][c].person = {
                        type: 'civilian',
                        name: CIVILIAN_NAMES[0 | (Math.random() * CIVILIAN_NAMES.length)],
                        saved: false,
                        lost: false,
                        distress: 0,
                        waveT: Math.random() * 6.28,
                        calloutTimer: 2 + Math.random() * 3,
                        callout: DISTRESS_LINES[0 | (Math.random() * DISTRESS_LINES.length)],
                        skin: SKIN_TONES[0 | (Math.random() * SKIN_TONES.length)],
                        hair: HAIR_COLORS[0 | (Math.random() * HAIR_COLORS.length)],
                        clothes: CLOTHES[0 | (Math.random() * CLOTHES.length)],
                        gender: Math.random() < 0.5 ? 'm' : 'f',
                    };
                    this.totalCivilians++;
                }
            }
        }
    }

    // ===================== GAME MECHANICS =====================
    getWindowAt(px, py) {
        for (let r = 0; r < this.FLOORS; r++)
            for (let c = 0; c < this.WINDS; c++) {
                const w = this.windows[r][c];
                if (px >= w.x && px <= w.x + this.WIN_W && py >= w.y && py <= w.y + this.WIN_H) return w;
            }
        return null;
    }

    tryExtinguish(w) {
        if (!w || w.fire <= 0) return;
        const intensity = w.fire;
        const reduction = 0.28 + Math.random() * 0.12;
        w.fire = Math.max(0, w.fire - reduction);
        w.hitFlash = 1;
        this._shakeMag = 2 + intensity * 3;
        this.sfx('sizzle', 0.2 + intensity * 0.2);

        const wx = w.x + this.WIN_W / 2, wy = w.y + this.WIN_H / 2;
        for (let i = 0; i < 6 + intensity * 6; i++) {
            const ang = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.2;
            const spd = 60 + Math.random() * 140;
            this.particles.push({ x: wx + (Math.random() - 0.5) * this.WIN_W * 0.5, y: wy + (Math.random() - 0.5) * this.WIN_H * 0.5, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, life: 0.4 + Math.random() * 0.4, maxLife: 0.8, r: 1.5 + Math.random() * 2.5, color: '#ffffff', type: 'steam', decay: 1 });
        }

        if (w.fire <= 0) {
            this.firesOut++;
            this.combo++;
            if (this.combo > this.maxCombo) this.maxCombo = this.combo;
            const bonus = Math.floor(this.combo / 3) * 25;
            let pts = 100 + bonus;

            // Person saved?
            if (w.person && !w.person.saved && !w.person.lost) {
                w.person.saved = true;
                if (w.person.type === 'princess') {
                    pts += PRINCESSES[w.person.rank].bonus;
                    this.sfx('princess', 0.4);
                    this._popups.push({ x: wx, y: wy, text: 'PRINCESS RESCUED! +' + pts, life: 2, vy: -50, color: '#ffd700', big: true });
                    const pr = this.princesses.find(p => p.rank === w.person.rank);
                    if (pr) pr.saved = true;
                } else {
                    this.civiliansSaved++;
                    pts += 150;
                    this.sfx('saved', 0.3);
                    this._popups.push({ x: wx, y: wy, text: 'SAVED! +' + pts + ' ' + w.person.name, life: 1.6, vy: -55, color: '#6ee7b7', big: false });
                }
            } else {
                this.sfx('extinguish', 0.3);
            }

            this.score += pts;
            this._popups.push({
                x: wx, y: wy, text: '+' + pts + (this.combo > 2 ? ' x' + this.combo : ''), life: 1.2, vy: -60,
                color: this.combo > 5 ? '#ffd700' : '#ffee88', big: false,
            });

            if (this.combo > 0 && this.combo % 3 === 0) this.sfx('combo', 0.25);
        }
    }

    spawnFire() {
        const candidates = [];
        for (let r = 0; r < this.FLOORS; r++)
            for (let c = 0; c < this.WINDS; c++)
                if (this.windows[r][c].fire <= 0) candidates.push(this.windows[r][c]);
        if (!candidates.length) return;
        const w = candidates[0 | (Math.random() * candidates.length)];
        w.fire = 0.15 + Math.random() * 0.2;
        w.breakTimer = 0.5;
        const wx = w.x + this.WIN_W / 2, wy = w.y + this.WIN_H / 2;
        for (let i = 0; i < 5; i++) {
            this.particles.push({ x: wx + (Math.random() - 0.5) * this.WIN_W * 0.6, y: wy + (Math.random() - 0.5) * this.WIN_H * 0.6, vx: (Math.random() - 0.5) * 120, vy: -40 - Math.random() * 80, life: 0.5 + Math.random() * 0.3, maxLife: 0.8, r: 2 + Math.random() * 2, color: '#aaeeff', type: 'glass', decay: 1 });
        }
        if (Math.random() < 0.3) this.sfx('alarm', 0.15);
    }

    spreadFires(dt) {
        for (let r = this.FLOORS - 1; r >= 0; r--)
            for (let c = 0; c < this.WINDS; c++) {
                const w = this.windows[r][c];
                if (w.fire <= 0.01) continue;
                w.fire = Math.min(1, w.fire + dt * 0.045);

                // Person distress increases with fire
                if (w.person && !w.person.saved && !w.person.lost) {
                    w.person.distress = Math.min(1, w.fire * 1.3);
                    w.person.waveT += dt * (3 + w.fire * 4);

                    // Person lost if fire maxes out
                    if (w.fire >= 0.95) {
                        w.person.lost = true;
                        if (w.person.type === 'princess') {
                            const pr = this.princesses.find(p => p.rank === w.person.rank);
                            if (pr) pr.lost = true;
                            this._popups.push({ x: w.x + this.WIN_W / 2, y: w.y - 10, text: w.person.name + ' LOST...', life: 2.5, vy: -30, color: '#ff4444', big: true });
                        } else {
                            this.civiliansLost++;
                            this._popups.push({ x: w.x + this.WIN_W / 2, y: w.y - 10, text: w.person.name + ' lost...', life: 2, vy: -30, color: '#ff6644', big: false });
                        }
                        this.sfx('lost', 0.4);
                    }
                }

                if (w.fire > 0.5 && Math.random() < dt * 0.3) {
                    const dirs = [];
                    if (r > 0) dirs.push({ dr: -1, dc: 0 });
                    if (r < this.FLOORS - 1) dirs.push({ dr: 1, dc: 0 });
                    if (c > 0) dirs.push({ dr: 0, dc: -1 });
                    if (c < this.WINDS - 1) dirs.push({ dr: 0, dc: 1 });
                    const d = dirs[0 | (Math.random() * dirs.length)];
                    const t = this.windows[r + d.dr][c + d.dc];
                    if (t.fire <= 0) { t.fire = 0.08; t.breakTimer = 0.3; }
                }
            }
    }

    checkLossCondition() {
        for (let c = 0; c < this.WINDS; c++) {
            const w = this.windows[this.FLOORS - 1][c];
            if (w.fire > 0.85) return true;
        }
        let count = 0, total = 0;
        for (let r = 0; r < this.FLOORS; r++)
            for (let c = 0; c < this.WINDS; c++) { total++; if (this.windows[r][c].fire > 0) count++; }
        if (count / total > 0.75) return true;
        return false;
    }

    getHeroRank() {
        const s = this.score + this.civiliansSaved * 50 + this.princesses.filter(p => p.saved).length * 200;
        for (const r of HERO_RANKS) if (s >= r.minScore) return r;
        return HERO_RANKS[HERO_RANKS.length - 1];
    }

    // ===================== PARTICLES =====================
    updateParticles(dt) {
        for (let i = this.particles.length - 1; i >= 0; i--) {
            const p = this.particles[i];
            p.life -= dt;
            if (p.life <= 0) { this.particles.splice(i, 1); continue; }
            p.x += p.vx * dt; p.y += p.vy * dt;
            if (p.type === 'steam') { p.vy -= 60 * dt; p.vx *= 0.98; }
            if (p.type === 'fire') { p.vx += (Math.random() - 0.5) * 40 * dt; p.vy -= 20 * dt; }
            p.decay = p.life / p.maxLife;
        }
        for (let i = this._popups.length - 1; i >= 0; i--) {
            const sp = this._popups[i];
            sp.life -= dt; sp.y += sp.vy * dt;
            if (sp.life <= 0) this._popups.splice(i, 1);
        }
    }

    // ===================== LIFECYCLE: UPDATE =====================
    action_update(dt) {
        dt = Math.min(dt || 0, 0.05);
        this._t += dt;
        this._shakeMag = Math.max(0, this._shakeMag - dt * 16);

        if (this.state === 'intro') { this.updateIntro(dt); return; }
        if (this.state === 'menu') { this.updateMenu(dt); return; }
        if (this.state === 'over') { this.updateOver(dt); return; }
        if (this.state === 'paused') return;

        // === PLAYING ===
        if (this.input.isRawKeyJustPressed('KeyP')) { this.state = 'paused'; return; }

        // Stun from debris / grounded
        if (this.ff.stunTimer > 0) {
            this.ff.stunTimer -= dt;
            this.ff.pulse += dt * 2.5;
        } else if (!this.ff.grounded) {
            const stepSpd = 240 * dt;
            if (this.input.isKeyPressed('DirLeft')) this.ff.x -= stepSpd;
            if (this.input.isKeyPressed('DirRight')) this.ff.x += stepSpd;
            this.ff.x = Math.max(this.buildingX + 20, Math.min(this.buildingX + this.buildingW - 20, this.ff.x));

            if (this.input.isKeyPressed('DirLeft') || this.input.isKeyPressed('DirRight')) this.ff.stride += dt * 6;
            else this.ff.stride *= 0.85;

            const ptr = this.input.getPointerPosition();
            this.ff.aimX = Math.max(this.buildingX + 10, Math.min(this.buildingX + this.buildingW - 10, ptr.x));
            this.ff.aimY = Math.max(this.buildingTop + 10, Math.min(this.groundY - 10, ptr.y));
            this.ff.side = this.ff.aimX > this.ff.x ? 1 : -1;
            this.ff.pulse += dt * 2.5;
        }

        if (this._hoseCd > 0) this._hoseCd -= dt;
        if (this._hoseActive) { this._hoseDur -= dt; if (this._hoseDur <= 0) this._hoseActive = false; }

        const tapped = (this.ff.stunTimer <= 0 && !this.ff.grounded) && this.ff.pe >= 5 && (this.input.isKeyJustPressed('Action1') || this.input.isPointerJustDown());
        if (tapped && this._hoseCd <= 0) {
            this.ff.pe = Math.max(0, this.ff.pe - 5);
            this._hoseActive = true;
            this._hoseDur = 0.15;
            this._hoseCd = 0.25;
            this.sfx('hose', 0.25);

            const aimW = this.getWindowAt(this.ff.aimX, this.ff.aimY);
            if (aimW && aimW.fire > 0) this.tryExtinguish(aimW);
            else if (aimW && aimW.fire <= 0) {
                const wx = aimW.x + this.WIN_W / 2, wy = aimW.y + this.WIN_H / 2;
                for (let i = 0; i < 5; i++) this.particles.push({ x: wx + (Math.random() - 0.5) * this.WIN_W, y: wy, vx: (Math.random() - 0.5) * 80, vy: -30 - Math.random() * 60, life: 0.3 + Math.random() * 0.3, maxLife: 0.6, r: 2 + Math.random() * 3, color: '#ffdd44', type: 'steam', decay: 1 });
            }

            const fx = this.ff.x + this.ff.side * 10, fy = this.ff.y - 26;
            const tx = this.ff.aimX, ty = this.ff.aimY;
            const dist = Math.hypot(tx - fx, ty - fy);
            const steps = Math.min(16, Math.floor(dist / 16));
            for (let i = 0; i < steps * 2; i++) {
                const t = Math.random();
                const spray = (Math.random() - 0.5) * (8 + t * 14);
                this.particles.push({ x: fx + (tx - fx) * t + spray, y: fy + (ty - fy) * t + spray * 0.3 - 2, vx: (tx - fx) / dist * 30 + (Math.random() - 0.5) * 20, vy: (ty - fy) / dist * 30 + (Math.random() - 0.5) * 20 - 10, life: 0.25 + Math.random() * 0.3, maxLife: 0.5, r: 2 + Math.random() * 4, color: Math.random() < 0.2 ? '#ffee88' : '#ffcc33', type: 'steam', decay: 1 });
            }

            // Princess proximity alert - if aiming near a princess in danger
            for (const pr of this.princesses) {
                if (pr.saved || pr.lost) continue;
                const pw = this.windows[pr.window.r][pr.window.c];
                if (pw.fire > 0.3) {
                    const distToP = Math.hypot(this.ff.aimX - (pw.x + this.WIN_W / 2), this.ff.aimY - (pw.y + this.WIN_H / 2));
                    if (distToP < this.WIN_W * 2 && Math.random() < 0.3) {
                        // Hint that a princess is near
                    }
                }
            }

            // Bird extinguish check (only within building bounds)
            for (const b of this.birds) {
                if (!b.onFire) continue;
                if (b.x < this.buildingX + 10 || b.x > this.buildingX + this.buildingW - 10) continue;
                const dx = tx - fx, dy = ty - fy;
                const len2 = dx * dx + dy * dy;
                if (len2 < 1) continue;
                const t = Math.max(0, Math.min(1, ((b.x - fx) * dx + (b.y - fy) * dy) / len2));
                const d = Math.hypot(b.x - (fx + t * dx), b.y - (fy + t * dy));
                if (d < 28) {
                    b.onFire = false;
                    this.score += 50;
                    this.sfx('sizzle', 0.3);
                    this._popups.push({ x: b.x, y: b.y - 20, text: 'BIRD SAVED! +50', life: 1.5, vy: -40, color: '#88ddff', big: false });
                    // Spawn beer can that falls to ground
                    this.beerCans.push({
                        x: b.x, y: b.y, vy: 40, onGround: false, life: 10,
                    });
                    for (let i = 0; i < 8; i++) {
                        const ang = Math.random() * Math.PI * 2;
                        const spd = 30 + Math.random() * 60;
                        this.particles.push({ x: b.x, y: b.y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, life: 0.3 + Math.random() * 0.3, maxLife: 0.6, r: 2 + Math.random() * 2, color: '#88ddff', type: 'steam', decay: 1 });
                    }
                }
            }
        }

        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0) { this.spawnTimer = this.spawnInterval; this.spawnFire(); }
        this.diffTimer += dt;
        if (this.diffTimer > 8) { this.diffTimer = 0; this.spawnInterval = Math.max(0.6, this.spawnInterval - 0.15); }
        this.spreadFires(dt);

        // ---- DEBRIS SPAWN & UPDATE ----
        this.debrisTimer -= dt;
        if (this.debrisTimer <= 0) {
            this.debrisTimer = this.debrisInterval;
            const dtp = DEBRIS_TYPES[0 | (Math.random() * DEBRIS_TYPES.length)];
            this.debris.push({
                x: this.buildingX + 20 + Math.random() * (this.buildingW - 40),
                y: this.buildingTop - 20,
                w: dtp.w, h: dtp.h,
                vy: 120 + Math.random() * 100,
                rot: 0, rotSpd: (Math.random() - 0.5) * 4,
                type: dtp,
            });
        }
        if (this.diffTimer === 0) this.debrisInterval = Math.max(1.0, this.debrisInterval - 0.15);
        // Update + collision
        for (let i = this.debris.length - 1; i >= 0; i--) {
            const d = this.debris[i];
            d.y += d.vy * dt;
            d.rot += d.rotSpd * dt;
            if (d.y > this.groundY + 40) { this.debris.splice(i, 1); continue; }
            // Check collision with firefighter
            if (this.ff.stunTimer <= 0) {
                const ffLeft = this.ff.x - 16, ffRight = this.ff.x + 16;
                const ffTop = this.ff.y - 50, ffBot = this.ff.y;
                const dLeft = d.x - d.w / 2, dRight = d.x + d.w / 2;
                const dTop = d.y - d.h / 2, dBot = d.y + d.h / 2;
                if (ffLeft < dRight && ffRight > dLeft && ffTop < dBot && ffBot > dTop) {
                    this.ff.stunTimer = 1.0;
                    this.ff.health = Math.max(0, this.ff.health - 20);
                    this._shakeMag = 14;
                    this.sfx('debris_hit', 0.4);
                    this.debris.splice(i, 1);
                    this.score = Math.max(0, this.score - 50);
                    this._popups.push({ x: this.ff.x, y: this.ff.y - 60, text: 'HIT! -50', life: 1.2, vy: -40, color: '#ff4444', big: false });
                    this.combo = 0;
                    for (let p = 0; p < 12; p++) {
                        const ang = Math.random() * Math.PI * 2;
                        const spd = 40 + Math.random() * 80;
                        this.particles.push({ x: this.ff.x, y: this.ff.y - 25, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, life: 0.3 + Math.random() * 0.3, maxLife: 0.6, r: 2 + Math.random() * 3, color: '#ff8844', type: 'steam', decay: 1 });
                    }
                    continue;
                }
            }
        }

        // ---- BIRDS (on fire) ----
        if (this.birds.length === 0) {
            this._birdTimer -= dt;
            if (this._birdTimer <= 0) {
                this._birdTimer = 3 + Math.random() * 5;
                const dir = Math.random() < 0.5 ? 1 : -1;
                this.birds.push({
                    x: dir > 0 ? -50 : this.W + 50,
                    y: 20 + Math.random() * (this.H / 2 - 40),
                    vx: (70 + Math.random() * 40) * dir,
                    wing: Math.random() * Math.PI * 2,
                    onFire: true,
                });
            }
        }
        for (let i = this.birds.length - 1; i >= 0; i--) {
            const b = this.birds[i];
            b.x += b.vx * dt;
            b.wing += dt * 5;
            if (b.x < -80 || b.x > this.W + 80) { this.birds.splice(i, 1); continue; }
            // Fire trail
            if (Math.random() < dt * 10) {
                this.particles.push({
                    x: b.x + (b.vx > 0 ? -12 : 12),
                    y: b.y + (Math.random() - 0.5) * 6,
                    vx: (Math.random() - 0.5) * 15 - b.vx * 0.1,
                    vy: -5 - Math.random() * 15,
                    life: 0.3 + Math.random() * 0.3,
                    maxLife: 0.6, r: 1.5 + Math.random() * 2,
                    color: Math.random() < 0.4 ? '#ff8800' : '#ff4400',
                    type: 'fire', decay: 1,
                });
            }
        }

        // Fire count warning
        const fireCount = this.windows.flat().filter(w => w.fire > 0).length;
        if (fireCount > this._lastFireCount + 3) this.sfx('alarm', 0.1);
        this._lastFireCount = fireCount;

        // Health check → grounded
        if (this.ff.health <= 0 && !this.ff.grounded) {
            this.ff.grounded = true;
            this.ff.stunTimer = 0;
            this._shakeMag = 16;
            this.sfx('debris_hit', 0.5);
            for (let i = 0; i < 16; i++) {
                const ang = Math.random() * Math.PI * 2;
                const spd = 30 + Math.random() * 80;
                this.particles.push({ x: this.ff.x, y: this.ff.y - 25, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 20, life: 0.5 + Math.random() * 0.5, maxLife: 1, r: 2 + Math.random() * 3, color: '#ff8844', type: 'steam', decay: 1 });
            }
        }

        if (this.checkLossCondition()) {
            this.state = 'over';
            this.saveBest();
            this._overTimer = 0;
            this.sfx('gameover', 0.5);
            for (let i = 0; i < 30; i++) {
                this.particles.push({ x: this.buildingX + Math.random() * this.buildingW, y: this.groundY - 20 - Math.random() * 100, vx: (Math.random() - 0.5) * 200, vy: -50 - Math.random() * 150, life: 1 + Math.random() * 1.5, maxLife: 2.5, r: 3 + Math.random() * 5, color: Math.random() < 0.5 ? '#ff4400' : '#ffaa00', type: 'fire', decay: 1 });
            }
            this._shakeMag = 12;
        }

        // ---- BEER CANS (from saved birds) ----
        for (let i = this.beerCans.length - 1; i >= 0; i--) {
            const bc = this.beerCans[i];
            bc.life -= dt;
            if (bc.life <= 0) { this.beerCans.splice(i, 1); continue; }
            if (!bc.onGround) {
                bc.vy += 320 * dt;
                bc.y += bc.vy * dt;
                if (bc.y >= this.groundY + 35) {
                    bc.y = this.groundY + 35;
                    bc.onGround = true;
                    for (let p = 0; p < 4; p++)
                        this.particles.push({ x: bc.x + (Math.random() - 0.5) * 10, y: bc.y, vx: (Math.random() - 0.5) * 40, vy: -Math.random() * 30, life: 0.3 + Math.random() * 0.2, maxLife: 0.5, r: 1.5, color: '#ccbbaa', type: 'steam', decay: 1 });
                    this.sfx('debris_hit', 0.1);
                }
            }
            if (bc.onGround && this.ff.stunTimer <= 0) {
                const dx = bc.x - this.ff.x;
                const dy = bc.y - (this.ff.y - 25);
                if (Math.abs(dx) < 22 && Math.abs(dy) < 36) {
                    this.ff.pe = Math.min(this.ff.maxPe, this.ff.pe + 100);
                    this.score += 200;
                    this.sfx('saved', 0.3);
                    this._popups.push({ x: bc.x, y: bc.y - 30, text: 'ICE COLD BEER! +PE', life: 1.8, vy: -50, color: '#ffcc44', big: true });
                    for (let p = 0; p < 10; p++) {
                        const ang = Math.random() * Math.PI * 2;
                        const spd = 30 + Math.random() * 60;
                        this.particles.push({ x: bc.x, y: bc.y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 10, life: 0.4 + Math.random() * 0.4, maxLife: 0.8, r: 2 + Math.random() * 2, color: '#ffcc44', type: 'steam', decay: 1 });
                    }
                    this.beerCans.splice(i, 1);
                }
            }
        }

        // ---- BEER VENDOR (bikini concession) ----
        if (this.vendor) {
            const v = this.vendor;
            if (v.phase === 'entering') {
                v.walk += dt * 4;
                v.x += v.speed * v.dir * dt;
                if ((v.dir > 0 && v.x >= v.targetX) || (v.dir < 0 && v.x <= v.targetX)) {
                    v.x = v.targetX;
                    v.phase = 'idle';
                    v.timer = 18 + Math.random() * 6;
                    v.sway = 0;
                }
            } else if (v.phase === 'idle') {
                v.sway += dt * 2;
                v.timer -= dt;
                if (v.timer <= 0) v.phase = 'leaving';
            } else if (v.phase === 'leaving') {
                v.walk += dt * 4;
                v.x -= v.speed * v.dir * dt * 1.2;
                const limit = v.side < 0 ? -250 : this.W + 250;
                if ((v.side < 0 && v.x < limit) || (v.side > 0 && v.x > limit))
                    this.vendor = null;
            }
            // Purchase with E key when within range
            if (v.phase !== 'leaving' && this.ff.stunTimer <= 0 && this.input.isRawKeyJustPressed('KeyE') && this.score >= 100) {
                const dx = Math.abs(this.ff.x - v.x);
                if (dx < 65) {
                    this.score -= 100;
                    this.ff.pe = Math.min(this.ff.maxPe, this.ff.pe + 100);
                    this.sfx('saved', 0.35);
                    this._popups.push({ x: v.x, y: v.y - 60, text: 'BEERS FROM BABE! +PE', life: 1.8, vy: -50, color: '#ff88cc', big: true });
                    for (let p = 0; p < 12; p++) {
                        const ang = Math.random() * Math.PI * 2;
                        const spd = 25 + Math.random() * 50;
                        this.particles.push({ x: v.x, y: v.y - 20, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 10, life: 0.4 + Math.random() * 0.4, maxLife: 0.8, r: 2 + Math.random() * 2, color: '#ff88cc', type: 'steam', decay: 1 });
                    }
                }
            }
        } else {
            this._vendorTimer -= dt;
            if (this._vendorTimer <= 0) {
                this._vendorTimer = 25 + Math.random() * 20;
                const side = Math.random() < 0.5 ? -1 : 1;
                this.vendor = {
                    side: side,
                    x: side < 0 ? -200 : this.W + 200,
                    y: this.groundY + 30,
                    targetX: side < 0 ? this.buildingX - 35 : this.buildingX + this.buildingW + 35,
                    speed: 70 + Math.random() * 30,
                    dir: side < 0 ? 1 : -1,
                    phase: 'entering',
                    walk: 0,
                    sway: 0,
                    timer: 0,
                };
            }
        }

        this.updateParticles(dt);
    }

    updateIntro(dt) {
        this._introHold += dt;
        // Skip entire intro
        if ((this.input.isRawKeyJustPressed('KeyS') || this.input.isElementJustPressed('intro_skip', 'gui')) && this._introHold > 0.4) {
            this.skipIntro();
            return;
        }
        const adv = this.input.isKeyJustPressed('Action1') || this.input.isPointerJustDown() || this.input.isRawKeyJustPressed('Enter') || this.input.isRawKeyJustPressed('Space');
        if (adv && this._introHold > 0.4) {
            this._introHold = 0;
            this.introPanel++;
            if (this.introPanel >= INTRO_PANELS.length) {
                this.state = 'menu';
                this.sfx('hype', 0.5);
            } else {
                this.sfx('introhit', 0.3);
            }
        }
        // Decorative particles during intro
        if (Math.random() < dt * 8) {
            this.particles.push({ x: this.buildingX + Math.random() * this.buildingW, y: this.buildingTop + Math.random() * (this.buildingH - this.ROOF), vx: (Math.random() - 0.5) * 15, vy: -10 - Math.random() * 15, life: 0.8 + Math.random() * 0.8, maxLife: 1.6, r: 2 + Math.random() * 3, color: '#ff6600', type: 'fire', decay: 1 });
        }
        this.updateParticles(dt);
    }

    updateMenu(dt) {
        this.updateParticles(dt);
        if (Math.random() < dt * 4) {
            this.particles.push({ x: this.buildingX + Math.random() * this.buildingW, y: this.buildingTop + Math.random() * (this.buildingH - this.ROOF), vx: (Math.random() - 0.5) * 20, vy: -15 - Math.random() * 20, life: 0.5 + Math.random() * 0.5, maxLife: 1, r: 2 + Math.random() * 2, color: '#ff6600', type: 'fire', decay: 1 });
        }
        if (this.input.isElementJustPressed('menu_play', 'gui') || this.input.isKeyJustPressed('Action1')) {
            this.sfx('menuhit', 0.3);
            this.go('playing');
        }
    }

    updateOver(dt) {
        this._overTimer += dt;
        this.updateParticles(dt);
        if (Math.random() < dt * 5) {
            this.particles.push({ x: this.buildingX + Math.random() * this.buildingW, y: this.groundY - 20 - Math.random() * 60, vx: (Math.random() - 0.5) * 10, vy: -30 - Math.random() * 40, life: 0.8 + Math.random() * 0.6, maxLife: 1.4, r: 1.5 + Math.random() * 2, color: '#aa4400', type: 'fire', decay: 1 });
        }
        if (this._overTimer > 0.5) {
            if (this.input.isElementJustPressed('over_retry', 'gui') || this.input.isKeyJustPressed('Action1')) { this.sfx('menuhit', 0.3); this.go('playing'); }
            if (this.input.isElementJustPressed('over_menu', 'gui')) { this.sfx('menuhit', 0.3); this.state = 'menu'; }
        }
    }

    // ===================== DRAW HELPERS =====================
    roundRect(ctx, x, y, w, h, r) {
        r = Math.min(r, w / 2, h / 2);
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
    }

    shade(hex, amt) {
        let h = (hex || '#fff').replace('#', '');
        if (h.length === 3) h = h.split('').map(c => c + c).join('');
        const cl = v => Math.max(0, Math.min(255, v + amt)) | 0;
        return `rgb(${cl(parseInt(h.substr(0, 2), 16))},${cl(parseInt(h.substr(2, 2), 16))},${cl(parseInt(h.substr(4, 2), 16))})`;
    }

    // ===================== LIFECYCLE: DRAW =====================
    action_draw() {
        // ---- LAYER 4 (top): WebGL2 fire shader overlay (additive blend) ----
        if (this.gl) this._renderFireShader();

        // ---- LAYER 2 (middle): Game world + overlays ----
        const g = this.guiCtx;
        g.clearRect(0, 0, this.W, this.H);
        g.save();
        if (this._shakeMag > 0.5) g.translate((Math.random() - 0.5) * this._shakeMag, (Math.random() - 0.5) * this._shakeMag);
        this.drawBackground(g);
        this.drawBuilding(g);
        this.drawWindows(g);
        this.drawFirefighter(g);
        this.drawVendor(g);
        this.drawHoseStream(g);
        this.drawDebris(g);
        this.drawBeerCans(g);
        this.drawBirds(g);
        this.drawParticles(g);
        this.drawPopups(g);
        g.restore();

        if (this.state === 'intro') this.drawIntro(g);
        else if (this.state === 'menu') this.drawMenu(g);
        else if (this.state === 'paused') this.drawPaused(g);
        else if (this.state === 'over') this.drawOver(g);

        // ---- LAYER 3 (top): HUD ----
        const d = this.debugCtx;
        d.clearRect(0, 0, this.W, this.H);
        if (this.state === 'playing') this.drawHUD(d);
    }

    // ===================== WEBGL2 FIRE SHADER SYSTEM =====================
    _initFireShader(gl) {
        const vs = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

        const fs = `#version 300 es
precision highp float;
uniform float uTime, uIntensity;
uniform vec2 uRes, uBPos, uBSz;
out vec4 c;

float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float nz(vec2 p){
    vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
}

void main(){
    vec2 uv=gl_FragCoord.xy/uRes;
    vec2 bp=uBPos/uRes,bs=uBSz/uRes;
    float t=uTime;
    float wr=14./uRes.x;
    vec3 col=vec3(0);
    float fi=clamp(uIntensity*2.,0.3,1.);

    // Two flame columns (left + right wall)
    for(int s=0;s<2;s++){
        float side=float(s);
        // Wall center x
        float cx=mix(bp.x+wr*0.5,bp.x+bs.x-wr*0.5,side);
        float dx=abs(uv.x-cx)/(wr*0.7);
        if(dx>1.2||uv.y<bp.y-0.02||uv.y>bp.y+bs.y+0.02)continue;

        // Vertical position: 0 at base, 1 at top
        float ly=(uv.y-bp.y)/bs.y;
        if(ly<0.||ly>1.)continue;

        // Flame shape: wider at bottom, narrow at top, animated
        float flicker=0.7+0.3*sin(t*8.+side*3.+ly*20.);
        float taper=smoothstep(0.,1.,1.-ly)*0.9+0.1;
        float flameW=wr*0.6*taper;
        float dist=abs(uv.x-cx)/max(flameW,0.001);
        float flameBody=smoothstep(1.,0.,dist);

        // Noise for texture
        float nn=nz(vec2(ly*12.+t*0.6+side*4.,dist*8.+t*0.3));
        float texture=0.5+0.5*nn;

        // Core intensity: brighter in center, dimmer at edges
        float core=smoothstep(1.,0.,dist*1.5);
        float intensity=flameBody*texture*fi*flicker;

        // Color: white/yellow core, orange body, red edges
        vec3 inner=mix(vec3(2.0,1.0,0.4),vec3(1.0,0.5,0.1),core);
        vec3 outer=vec3(0.8,0.15,0.02);
        vec3 fc=mix(outer,inner,smoothstep(1.,0.4,dist));

        col+=fc*intensity*1.5;
    }

    // Ambient building glow
    float gd=length(uv-vec2(bp.x+bs.x*0.5,bp.y+bs.y*0.4));
    col+=vec3(1.,0.35,0.05)*max(0.,1.-gd/(length(bs)*0.5))*fi*0.2;

    float al=clamp(length(col)*1.8,0.,1.);
    c=vec4(col*1.2,al);
}`;

        const p = gl.createProgram();
        const addShader = (type, src) => {
            const s = gl.createShader(type);
            gl.shaderSource(s, src);
            gl.compileShader(s);
            if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn('Fire shader compile:', gl.getShaderInfoLog(s)); return null; }
            gl.attachShader(p, s);
            return s;
        };
        const vsObj = addShader(gl.VERTEX_SHADER, vs);
        const fsObj = addShader(gl.FRAGMENT_SHADER, fs);
        if (!vsObj || !fsObj) { this.gl = null; return; }
        gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn('Fire shader link:', gl.getProgramInfoLog(p)); this.gl = null; return; }

        this._fireProg = p;
        this._fireLocs = {
            aPos: gl.getAttribLocation(p, 'aPos'),
            uTime: gl.getUniformLocation(p, 'uTime'),
            uIntensity: gl.getUniformLocation(p, 'uIntensity'),
            uRes: gl.getUniformLocation(p, 'uRes'),
            uBPos: gl.getUniformLocation(p, 'uBPos'),
            uBSz: gl.getUniformLocation(p, 'uBSz'),
        };

        const verts = new Float32Array([-1,-1, 1,-1, 1,1, -1,1]);
        const idx = new Uint16Array([0,1,2, 0,2,3]);
        this._fireVAO = gl.createVertexArray();
        gl.bindVertexArray(this._fireVAO);
        const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(this._fireLocs.aPos);
        gl.vertexAttribPointer(this._fireLocs.aPos, 2, gl.FLOAT, false, 0, 0);
        const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
        gl.bindVertexArray(null);
        this._fireIdxCount = 6;

        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    }

    _renderFireShader() {
        const gl = this.gl;
        if (!gl || !this._fireProg) return;
        gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(this._fireProg);
        gl.uniform1f(this._fireLocs.uTime, this._t);
        gl.uniform2f(this._fireLocs.uRes, this.W, this.H);
        gl.uniform2f(this._fireLocs.uBPos, this.buildingX, this.buildingTop);
        gl.uniform2f(this._fireLocs.uBSz, this.buildingW, this.buildingH);
        gl.uniform1f(this._fireLocs.uIntensity, Math.min(1, this.windows.flat().filter(w => w.fire > 0).length / 49));
        gl.bindVertexArray(this._fireVAO);
        gl.drawElements(gl.TRIANGLES, this._fireIdxCount, gl.UNSIGNED_SHORT, 0);
        gl.bindVertexArray(null);
    }


    // ===================== BACKGROUND =====================
    drawBackground(ctx) {
        const grad = ctx.createLinearGradient(0, 0, 0, this.H);
        grad.addColorStop(0, '#080b18');
        grad.addColorStop(0.25, '#0e1a30');
        grad.addColorStop(0.5, '#14203a');
        grad.addColorStop(0.7, '#1a1a20');
        grad.addColorStop(1, '#2a1818');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, this.W, this.H);

        // Fire glow on the sky from the burning building
        const fireCount = this.windows.flat().filter(w => w.fire > 0).length;
        const glowIntensity = Math.min(0.3, fireCount / this.windows.flat().length * 0.5);
        if (glowIntensity > 0.02) {
            const skyGlow = ctx.createRadialGradient(this.W / 2, this.buildingTop, 10, this.W / 2, this.buildingTop, this.W * 0.6);
            skyGlow.addColorStop(0, `rgba(255,150,50,${(glowIntensity * 0.6).toFixed(3)})`);
            skyGlow.addColorStop(1, 'rgba(255,100,0,0)');
            ctx.fillStyle = skyGlow;
            ctx.fillRect(0, 0, this.W, this.buildingTop + 100);
        }

        // Stars
        for (const s of this._stars) {
            const tw = 0.6 + 0.4 * Math.sin(this._t * s.sp + s.a * 10);
            ctx.fillStyle = `rgba(255,255,255,${tw.toFixed(2)})`;
            ctx.fillRect(s.x, s.y, s.r, s.r);
        }

        // City silhouette
        ctx.fillStyle = '#080c14';
        for (let i = 0; i < 14; i++) {
            const bx = i * 60 - 10;
            const bw = 45 + Math.sin(i * 2.3) * 12;
            const bh = 30 + Math.sin(i * 1.7) * 45 + Math.sin(i * 3.1) * 20;
            ctx.fillRect(bx, this.groundY - bh, bw, bh);
            ctx.fillStyle = 'rgba(255,200,100,0.10)';
            for (let wy = 0; wy < bh - 10; wy += 12)
                for (let wx = 4; wx < bw - 4; wx += 10)
                    if (Math.sin(i * 7 + wx + wy) > 0.3) ctx.fillRect(bx + wx, this.groundY - bh + 5 + wy, 4, 5);
            ctx.fillStyle = '#080c14';
        }
    }

    // ===================== BUILDING =====================
    drawBuilding(ctx) {
        const bx = this.buildingX, by = this.buildingTop, bw = this.buildingW, bh = this.buildingH;

        ctx.fillStyle = '#1a1e2a';
        this.roundRect(ctx, bx, by, bw, bh, 4);
        ctx.fill();

        // Brick lines
        ctx.strokeStyle = 'rgba(255,255,255,0.035)';
        ctx.lineWidth = 1;
        for (let y = by + 12; y < by + bh; y += 13) { ctx.beginPath(); ctx.moveTo(bx + 4, y); ctx.lineTo(bx + bw - 4, y); ctx.stroke(); }

        // Building outline
        ctx.strokeStyle = 'rgba(255,255,255,0.10)';
        ctx.lineWidth = 2;
        this.roundRect(ctx, bx, by, bw, bh, 4);
        ctx.stroke();

        // Roof
        ctx.fillStyle = '#121620';
        ctx.fillRect(bx + 10, by - 14, bw - 20, 18);
        ctx.fillStyle = '#181c2a';
        ctx.fillRect(bx + 8, by - 16, bw - 16, 5);

        // Smoke plumes from roof
        for (const sm of this._smokePlumes) {
            sm.y -= sm.spd * 0.016;
            sm.w += 0.3;
            if (sm.y < -60) { sm.y = this.buildingTop - 10; sm.x = this.buildingX + Math.random() * this.buildingW; sm.w = 20 + Math.random() * 30; }
            const alpha = 0.06 + 0.04 * Math.sin(this._t * 0.5 + sm.ph);
            ctx.fillStyle = `rgba(150,160,180,${alpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.ellipse(sm.x + Math.sin(this._t * 0.3 + sm.ph) * 10, sm.y, sm.w, sm.w * 0.5, 0, 0, Math.PI * 2);
            ctx.fill();
        }

        // Ground
        ctx.fillStyle = '#181412';
        ctx.fillRect(0, this.groundY, this.W, this.H - this.groundY);
        ctx.fillStyle = '#2a1e18';
        ctx.fillRect(0, this.groundY, this.W, 3);
    }

    // ===================== WINDOWS + PEOPLE =====================
    drawWindows(ctx) {
        const fireCount = this.windows.flat().filter(w => w.fire > 0).length;
        for (let r = 0; r < this.FLOORS; r++)
            for (let c = 0; c < this.WINDS; c++) {
                const w = this.windows[r][c];
                const x = w.x, y = w.y;

                if (w.fire > 0) {
                    const intensity = w.fire;
                    // Glow
                    const glow = ctx.createRadialGradient(x + this.WIN_W / 2, y + this.WIN_H / 2, 0, x + this.WIN_W / 2, y + this.WIN_H / 2, this.WIN_W * (0.5 + intensity * 0.5));
                    glow.addColorStop(0, `rgba(${Math.round(200 + 55 * intensity)},${Math.round(80 * intensity)},0,${(0.3 + intensity * 0.4).toFixed(2)})`);
                    glow.addColorStop(1, 'rgba(200,80,0,0)');
                    ctx.fillStyle = glow;
                    ctx.fillRect(x - 20, y - 15, this.WIN_W + 40, this.WIN_H + 30);

                    // Fire fill
                    const bright = 0.7 + 0.3 * Math.sin(this._t * 4 + r * 2.3 + c * 1.7);
                    const fi = intensity * bright;
                    ctx.fillStyle = `rgb(${Math.round(180 + 75 * fi)},${Math.round(60 + 100 * fi)},0)`;
                    ctx.fillRect(x, y, this.WIN_W, this.WIN_H);

                    // Flame tongues
                    for (let i = 0; i < 2 + Math.floor(intensity * 4); i++) {
                        const fx = x + 4 + Math.sin(this._t * 6 + i * 2.1 + r * 1.3) * (this.WIN_W * 0.35) + this.WIN_W * 0.15;
                        const fy = y + this.WIN_H - 6 + Math.sin(this._t * 5 + i * 1.7 + c * 0.9) * 4;
                        const fh = (6 + Math.random() * 10) * intensity;
                        const fw = (4 + Math.random() * 6) * intensity;
                        const flAlpha = 0.6 + 0.4 * Math.sin(this._t * 12 + i * 3.7);
                        ctx.fillStyle = `rgba(255,${Math.round(120 + 80 * intensity * flAlpha)},0,${(0.5 + 0.5 * flAlpha).toFixed(2)})`;
                        ctx.beginPath(); ctx.ellipse(fx, fy - fh / 2, fw / 2, fh / 2, 0, 0, Math.PI * 2); ctx.fill();
                        ctx.fillStyle = `rgba(255,255,200,${(0.2 + 0.3 * flAlpha).toFixed(2)})`;
                        ctx.beginPath(); ctx.ellipse(fx, fy - fh / 2 + 2, fw / 4, fh / 4, 0, 0, Math.PI * 2); ctx.fill();
                    }

                    // Embers
                    if (Math.random() < intensity * 0.08) {
                        this.particles.push({ x: x + Math.random() * this.WIN_W, y: y + Math.random() * this.WIN_H * 0.5, vx: (Math.random() - 0.5) * 30, vy: -10 - Math.random() * 30, life: 0.6 + Math.random() * 0.4, maxLife: 1, r: 1.5 + Math.random() * 2, color: '#ff8800', type: 'fire', decay: 1 });
                    }
                } else {
                    // Dark window
                    ctx.fillStyle = '#080a12';
                    ctx.fillRect(x, y, this.WIN_W, this.WIN_H);
                    ctx.fillStyle = 'rgba(200,220,255,0.03)';
                    ctx.fillRect(x + 4, y + 3, this.WIN_W - 8, 3);
                    ctx.fillRect(x + 4, y + this.WIN_H - 8, this.WIN_W - 8, 3);
                }

                // === PERSON IN WINDOW ===
                if (w.fire > 0 && w.person && !w.person.saved && !w.person.lost) {
                    const p = w.person;
                    const isPrincess = p.type === 'princess';
                    const cx = x + this.WIN_W / 2;
                    const baseY = y + this.WIN_H + 15;
                    const wiggle = Math.sin(p.waveT) * 2;
                    const distress = p.distress || 0;
                    const armFlail = 0.4 + distress * 0.6;

                    ctx.save();

                    const skinColor = isPrincess ? '#e8c49a' : p.skin;
                    const hairColor = isPrincess ? (p.hair || '#c8a030') : p.hair;
                    const clothesColor = isPrincess ? p.color : p.clothes;

                    // === TORSO ===
                    ctx.fillStyle = clothesColor;
                    ctx.beginPath();
                    ctx.moveTo(cx - 8, baseY - 14);
                    ctx.quadraticCurveTo(cx - 9, baseY - 22, cx - 5, baseY - 26);
                    ctx.lineTo(cx + 5, baseY - 26);
                    ctx.quadraticCurveTo(cx + 9, baseY - 22, cx + 8, baseY - 14);
                    ctx.closePath();
                    ctx.fill();

                    // === NECK ===
                    ctx.fillStyle = skinColor;
                    ctx.fillRect(cx - 2, baseY - 29, 4, 4);

                    // === HEAD ===
                    ctx.fillStyle = skinColor;
                    ctx.beginPath();
                    ctx.arc(cx, baseY - 33, 6, 0, Math.PI * 2);
                    ctx.fill();

                    // === HAIR ===
                    ctx.fillStyle = hairColor;
                    if (isPrincess || p.gender === 'f') {
                        // Longer hair with style
                        ctx.beginPath();
                        ctx.arc(cx, baseY - 35, 6.5, Math.PI, 0);
                        ctx.fill();
                        // Hair sides
                        ctx.fillRect(cx - 7, baseY - 35, 3, 8);
                        ctx.fillRect(cx + 4, baseY - 35, 3, 8);
                        // Hair bottom
                        ctx.beginPath();
                        ctx.arc(cx - 5, baseY - 27, 4, 0, Math.PI * 2);
                        ctx.fill();
                        ctx.beginPath();
                        ctx.arc(cx + 5, baseY - 27, 4, 0, Math.PI * 2);
                        ctx.fill();
                    } else {
                        // Short hair
                        ctx.beginPath();
                        ctx.arc(cx, baseY - 35, 6, Math.PI * 1.1, -Math.PI * 0.1);
                        ctx.fill();
                        ctx.fillRect(cx - 6, baseY - 35, 12, 3);
                    }

                    // === FACE ===
                    // Eyes
                    const eyeY = baseY - 34;
                    ctx.fillStyle = '#1a1a22';
                    if (distress > 0.3) {
                        // Wide scared eyes
                        ctx.fillRect(cx - 4, eyeY, 3, 3);
                        ctx.fillRect(cx + 1, eyeY, 3, 3);
                        // Pupils
                        ctx.fillStyle = '#fff';
                        ctx.fillRect(cx - 3, eyeY, 1, 1);
                        ctx.fillRect(cx + 2, eyeY, 1, 1);
                    } else {
                        // Normal eyes
                        ctx.fillRect(cx - 4, eyeY + 0.5, 2.5, 2);
                        ctx.fillRect(cx + 1.5, eyeY + 0.5, 2.5, 2);
                    }
                    // Eyebrows
                    const browY = eyeY - 2;
                    ctx.strokeStyle = hairColor;
                    ctx.lineWidth = 1;
                    if (distress > 0.4) {
                        // Raised scared brows
                        ctx.beginPath(); ctx.moveTo(cx - 5, browY - 1); ctx.lineTo(cx - 2, browY); ctx.stroke();
                        ctx.beginPath(); ctx.moveTo(cx + 2, browY); ctx.lineTo(cx + 5, browY - 1); ctx.stroke();
                    } else {
                        ctx.beginPath(); ctx.moveTo(cx - 5, browY + 1); ctx.lineTo(cx - 2, browY); ctx.stroke();
                        ctx.beginPath(); ctx.moveTo(cx + 2, browY); ctx.lineTo(cx + 5, browY + 1); ctx.stroke();
                    }
                    // Mouth
                    if (distress > 0.5) {
                        // Open screaming mouth
                        ctx.fillStyle = '#3a1010';
                        ctx.fillRect(cx - 2, baseY - 29, 4, 3);
                        ctx.fillStyle = '#ddd';
                        ctx.fillRect(cx - 2, baseY - 29, 4, 1);
                    } else {
                        ctx.fillStyle = '#5a2020';
                        ctx.fillRect(cx - 2, baseY - 29, 4, 1.5);
                    }

                    // === ARMS (waving) ===
                    const armLen = 7 + distress * 3;
                    ctx.strokeStyle = skinColor;
                    ctx.lineWidth = 3;
                    ctx.lineCap = 'round';
                    // Left arm
                    const la = Math.sin(p.waveT) * armFlail;
                    ctx.beginPath();
                    ctx.moveTo(cx - 6, baseY - 22);
                    const lElbowX = cx - 6 - Math.cos(la) * 5;
                    const lElbowY = baseY - 22 - Math.sin(la) * 5;
                    const lHandX = cx - 6 - Math.cos(la + 0.5) * armLen;
                    const lHandY = baseY - 26 - Math.sin(la + 0.5) * armLen;
                    ctx.quadraticCurveTo(lElbowX, lElbowY, lHandX, lHandY);
                    ctx.stroke();
                    // Right arm
                    const ra = Math.sin(p.waveT + 2) * armFlail;
                    ctx.beginPath();
                    ctx.moveTo(cx + 6, baseY - 22);
                    const rElbowX = cx + 6 + Math.cos(ra) * 5;
                    const rElbowY = baseY - 22 + Math.sin(ra) * 5;
                    const rHandX = cx + 6 + Math.cos(ra + 0.5) * armLen;
                    const rHandY = baseY - 26 - Math.sin(ra + 0.5) * armLen;
                    ctx.quadraticCurveTo(rElbowX, rElbowY, rHandX, rHandY);
                    ctx.stroke();

                    // === PRINCESS DETAILS ===
                    if (isPrincess) {
                        const princessData = PRINCESSES[p.rank];
                        // Crown
                        ctx.fillStyle = p.crownColor;
                        ctx.beginPath();
                        ctx.moveTo(cx - 6, baseY - 40);
                        ctx.lineTo(cx - 6, baseY - 46);
                        ctx.lineTo(cx - 3, baseY - 43);
                        ctx.lineTo(cx, baseY - 47);
                        ctx.lineTo(cx + 3, baseY - 43);
                        ctx.lineTo(cx + 6, baseY - 46);
                        ctx.lineTo(cx + 6, baseY - 40);
                        ctx.closePath();
                        ctx.fill();
                        // Crown jewels
                        ctx.fillStyle = '#ff4488';
                        ctx.fillRect(cx - 1, baseY - 42, 2, 2);
                        ctx.fillStyle = '#44ffff';
                        ctx.fillRect(cx - 4, baseY - 43, 1.5, 1.5);
                        ctx.fillRect(cx + 3, baseY - 43, 1.5, 1.5);
                        // Name
                        ctx.shadowBlur = 0;
                        ctx.fillStyle = '#ffd700';
                        ctx.font = '7px monospace';
                        ctx.textAlign = 'center';
                        ctx.fillText(princessData.name.split(' ')[0], cx, baseY + 8);
                    }

                    // Distress callout text
                    if (fireCount > 0 && distress > 0.2) {
                        const bobY = Math.sin(this._t * 3 + c * 1.2) * 2;
                        ctx.fillStyle = `rgba(255,255,255,${(0.3 + distress * 0.5).toFixed(2)})`;
                        ctx.font = `${6 + distress * 4}px monospace`;
                        ctx.textAlign = 'center';
                        ctx.fillText(p.callout || 'HELP!', cx, baseY - 52 + bobY);
                        if (distress > 0.5) {
                            ctx.fillStyle = `rgba(255,100,100,${(0.2 + Math.sin(this._t * 5) * 0.15).toFixed(2)})`;
                            ctx.fillRect(cx - 3, baseY - 58 + bobY, 6, 3);
                        }
                    }

                    ctx.restore();
                } else if (w.person && w.person.saved) {
                    const cx = x + this.WIN_W / 2, cy = y + this.WIN_H / 2;
                    ctx.fillStyle = 'rgba(100,255,150,0.4)';
                    ctx.font = '18px monospace';
                    ctx.textAlign = 'center';
                    ctx.fillText('★', cx, cy + 6);
                    ctx.fillStyle = 'rgba(100,255,150,0.15)';
                    ctx.font = '10px monospace';
                    ctx.fillText('SAVED', cx, cy + 18);
                } else if (w.person && w.person.lost) {
                    const cx = x + this.WIN_W / 2, cy = y + this.WIN_H / 2;
                    ctx.fillStyle = 'rgba(255,50,50,0.3)';
                    ctx.font = '18px monospace';
                    ctx.textAlign = 'center';
                    ctx.fillText('✗', cx, cy + 6);
                    ctx.fillStyle = 'rgba(255,50,50,0.15)';
                    ctx.font = '10px monospace';
                    ctx.fillText('LOST', cx, cy + 18);
                }

                // === WINDOW FRAME ===
                const frameColor = w.fire > 0 ? 'rgba(255,200,100,0.3)' : 'rgba(255,255,255,0.06)';
                ctx.strokeStyle = frameColor;
                ctx.lineWidth = 1.5;
                ctx.strokeRect(x, y, this.WIN_W, this.WIN_H);

                // Cross
                ctx.strokeStyle = w.fire > 0 ? 'rgba(255,150,50,0.2)' : 'rgba(255,255,255,0.04)';
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(x + this.WIN_W / 2, y); ctx.lineTo(x + this.WIN_W / 2, y + this.WIN_H);
                ctx.moveTo(x, y + this.WIN_H / 2); ctx.lineTo(x + this.WIN_W, y + this.WIN_H / 2);
                ctx.stroke();

                // Hit flash
                if (w.hitFlash > 0) {
                    ctx.fillStyle = `rgba(255,255,255,${(w.hitFlash * 0.3).toFixed(2)})`;
                    ctx.fillRect(x, y, this.WIN_W, this.WIN_H);
                    w.hitFlash = Math.max(0, w.hitFlash - 0.06);
                }
            }
    }

    // ===================== FIREFIGHTER (full detail) =====================
    drawFirefighter(ctx) {
        const ff = this.ff;
        const x = ff.x, y = ff.y;
        const s = ff.side;
        const wb = Math.sin(ff.stride);
        const walkBob = wb * 2.5;
        const breath = Math.sin(ff.pulse) * 1.2;

        ctx.save();
        ctx.translate(x, y);
        ctx.scale(s, 1);

        // Grounded — same character, lying flat
        if (ff.grounded) {
            // Shadow
            ctx.fillStyle = 'rgba(0,0,0,0.25)';
            ctx.beginPath(); ctx.ellipse(2, 4, 44, 6, 0, 0, Math.PI * 2); ctx.fill();
            // Boots (far end)
            ctx.fillStyle = '#181820';
            ctx.fillRect(30, -8, 10, 11);
            ctx.fillRect(30, 2, 10, 11);
            ctx.fillStyle = '#282838';
            ctx.fillRect(32, -6, 6, 7);
            ctx.fillRect(32, 4, 6, 7);
            // Legs
            ctx.fillStyle = '#1e3042';
            ctx.fillRect(14, -7, 18, 8);
            ctx.fillRect(14, 1, 18, 8);
            ctx.fillStyle = '#14222e';
            ctx.fillRect(20, -8, 12, 9);
            ctx.fillRect(20, 1, 12, 9);
            // Crotch
            ctx.fillStyle = '#14222e';
            ctx.fillRect(8, -6, 10, 14);
            // Torso
            ctx.fillStyle = '#2d4452';
            this.roundRect(ctx, -6, -9, 18, 22, 3); ctx.fill();
            ctx.fillStyle = '#1e3442';
            ctx.fillRect(-4, -7, 14, 8);
            // Suspenders
            ctx.strokeStyle = '#c8a830'; ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(-3, -8); ctx.lineTo(0, 6);
            ctx.moveTo(7, -8); ctx.lineTo(5, 6);
            ctx.stroke();
            // Belt
            ctx.fillStyle = '#1a1a22';
            ctx.fillRect(-4, 8, 14, 4);
            ctx.fillStyle = '#c8a830';
            ctx.fillRect(2, 8, 4, 4);
            // Helmet (head end)
            ctx.fillStyle = '#cc8833';
            this.roundRect(ctx, -14, -8, 10, 20, 3); ctx.fill();
            ctx.fillStyle = '#ffd700';
            ctx.font = '8px monospace';
            ctx.textAlign = 'center';
            ctx.fillText('★', -9, 3);
            // Face
            ctx.fillStyle = '#d4a574';
            ctx.fillRect(-12, -4, 4, 10);
            ctx.fillStyle = '#ff4444';
            ctx.font = '6px monospace';
            ctx.fillText('✖', -10, 5);
            ctx.restore();
            return;
        }

        // Flash red when stunned by debris
        if (ff.stunTimer > 0) {
            ctx.globalAlpha = 0.3 + Math.sin(ff.stunTimer * 30) * 0.2;
            ctx.fillStyle = '#ff0000';
            ctx.fillRect(-20, -54, 40, 58);
            ctx.globalAlpha = 1;
        }

        // Hero shadow with dramatic perspective (lengthens with fire intensity)
        const fi = this.windows.flat().filter(w => w.fire > 0).length / 49;
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.beginPath(); ctx.ellipse(4, 4, 18 + fi * 22, 6, 0.2, 0, Math.PI * 2); ctx.fill();

        const bob = walkBob + breath;

        // === LEGS — tree-trunk thighs, diamond calves, monster boots ===
        const spread = 10 + wb * 6;
        const pc = '#1e3042', pd = '#14222e', bc = '#181820', bs = '#282838';

        [1, -1].forEach(side => {
            ctx.save();
            ctx.translate(side * spread, -48 + bob);
            ctx.rotate(side * wb * 0.15);
            // Thigh — thick and long
            ctx.fillStyle = pc;
            ctx.beginPath();
            ctx.moveTo(-7, 0); ctx.lineTo(-8, 10); ctx.lineTo(-6, 20);
            ctx.lineTo(6, 20); ctx.lineTo(8, 10); ctx.lineTo(7, 0);
            ctx.closePath(); ctx.fill();
            // Thigh highlight (muscle curve)
            ctx.fillStyle = 'rgba(200,220,240,0.05)';
            ctx.beginPath();
            ctx.moveTo(-4, 0); ctx.lineTo(-6, 10); ctx.lineTo(-4, 18);
            ctx.lineTo(-1, 18); ctx.lineTo(-3, 10); ctx.lineTo(-2, 0);
            ctx.closePath(); ctx.fill();
            // Knee
            ctx.fillStyle = 'rgba(180,200,220,0.07)';
            ctx.fillRect(-5, 17, 10, 4);
            // Calf — bulging
            ctx.fillStyle = pd;
            ctx.beginPath();
            ctx.moveTo(-5, 20); ctx.lineTo(-6, 30);
            ctx.lineTo(-4, 38);
            ctx.lineTo(4, 38); ctx.lineTo(6, 30);
            ctx.lineTo(5, 20);
            ctx.closePath(); ctx.fill();
            // Calf muscle highlight
            ctx.fillStyle = 'rgba(200,220,240,0.04)';
            ctx.beginPath();
            ctx.moveTo(-3, 22); ctx.lineTo(-4, 30); ctx.lineTo(-2, 36);
            ctx.lineTo(0, 36); ctx.lineTo(-1, 30); ctx.lineTo(0, 22);
            ctx.closePath(); ctx.fill();
            // Pant crease down the side
            ctx.strokeStyle = 'rgba(0,0,0,0.12)';
            ctx.lineWidth = 0.8;
            ctx.beginPath(); ctx.moveTo(3, 2); ctx.lineTo(4, 36); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(-3, 2); ctx.lineTo(-4, 36); ctx.stroke();
            // Boot — heavy firefighter boot
            ctx.fillStyle = bc;
            ctx.beginPath();
            ctx.moveTo(-6, 34); ctx.lineTo(-5, 34);
            ctx.lineTo(-5.5, 42);
            ctx.lineTo(-2, 44); ctx.lineTo(4, 44);
            ctx.lineTo(6, 40); ctx.lineTo(5.5, 34);
            ctx.closePath(); ctx.fill();
            ctx.fillStyle = bs;
            ctx.fillRect(-4, 36, 8, 3);
            ctx.fillRect(-3, 40, 6, 2);
            ctx.restore();
        });

        // === CROTCH + HERO PACKAGE ===
        ctx.fillStyle = pd;
        ctx.beginPath();
        ctx.moveTo(-7, -48 + bob + 4);
        ctx.quadraticCurveTo(0, -48 + bob - 4, 7, -48 + bob + 4);
        ctx.lineTo(spread - 2, -48 + bob + 10);
        ctx.lineTo(-spread + 2, -48 + bob + 10);
        ctx.closePath(); ctx.fill();

        const bulgeY = -45 + bob;
        ctx.fillStyle = '#14222e';
        ctx.beginPath(); ctx.ellipse(0, bulgeY, 7, 4.5, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#111a24';
        ctx.fillRect(-3, bulgeY - 1, 6, 10);
        ctx.fillStyle = 'rgba(200,220,240,0.10)';
        ctx.beginPath(); ctx.ellipse(1, bulgeY - 1, 4, 2.5, 0.2, 0, Math.PI * 2); ctx.fill();
        if (this._hoseActive) {
            ctx.shadowColor = '#ffcc44'; ctx.shadowBlur = 14;
            ctx.fillStyle = 'rgba(255,200,50,0.10)';
            ctx.beginPath(); ctx.ellipse(0, bulgeY + 2, 12, 8, 0, 0, Math.PI * 2); ctx.fill();
            ctx.shadowBlur = 0;
        }

        // === TORSO — barrel chest, v-taper ===
        const torsoY = -54 + bob;
        ctx.fillStyle = '#2d4452';
        this.roundRect(ctx, -17, torsoY, 34, 26, 5); ctx.fill();
        // Pectoral plate
        ctx.fillStyle = '#1e3442';
        ctx.beginPath();
        ctx.moveTo(-8, torsoY); ctx.lineTo(-11, torsoY + 10);
        ctx.lineTo(-3, torsoY + 13); ctx.lineTo(3, torsoY + 13);
        ctx.lineTo(11, torsoY + 10); ctx.lineTo(8, torsoY);
        ctx.closePath(); ctx.fill();
        // Suspenders
        ctx.strokeStyle = '#c8a830'; ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-11, torsoY + 1); ctx.lineTo(-8, torsoY + 22);
        ctx.moveTo(11, torsoY + 1); ctx.lineTo(8, torsoY + 22);
        ctx.stroke();
        // Collar
        ctx.fillStyle = '#ccdde0';
        ctx.fillRect(-4, torsoY - 2, 8, 5);
        // Belt
        ctx.fillStyle = '#1a1a22';
        ctx.fillRect(-14, torsoY + 19, 28, 6);
        ctx.fillStyle = '#c8a830';
        ctx.fillRect(-3, torsoY + 19, 6, 6);
        ctx.fillStyle = '#b89820';
        ctx.fillRect(-1, torsoY + 20, 2, 4);
        ctx.strokeStyle = 'rgba(0,0,0,0.15)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(0, torsoY + 13); ctx.lineTo(0, torsoY + 19); ctx.stroke();

        // === ARMS — thick firehouse guns ===
        // Left arm (at side, bulging bicep)
        ctx.save();
        ctx.translate(-19, torsoY + 3); ctx.rotate(0.18);
        ctx.fillStyle = '#2d4452';
        ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill(); // shoulder
        ctx.fillStyle = '#2d4452'; ctx.fillRect(-4, 0, 8, 14); // bicep
        ctx.fillStyle = '#253a46'; ctx.fillRect(-3, 12, 7, 10); // forearm
        ctx.fillStyle = '#2a3040'; ctx.fillRect(-4, 20, 8, 5); // glove
        ctx.restore();

        // Right arm (extended, gripping the weapon)
        const armAng = Math.min(0.9, Math.abs(x - this.ff.aimX) / 300 * 0.7 + 0.1);
        ctx.save();
        ctx.translate(16, torsoY + 2); ctx.rotate(-armAng);
        ctx.fillStyle = '#2d4452'; ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.fill(); // shoulder
        ctx.fillStyle = '#2d4452'; ctx.fillRect(-2, -5, 18, 10); // arm
        ctx.fillStyle = '#253a46'; ctx.fillRect(10, -4, 12, 8); // forearm
        ctx.fillStyle = '#2a3040'; ctx.fillRect(20, -5, 7, 9); // glove
        ctx.restore();

        // === HEAD ===
        const headY = torsoY - 10;
        ctx.fillStyle = '#d4b896'; ctx.beginPath(); ctx.arc(0, headY, 10, 0, Math.PI * 2); ctx.fill();

        // === HELMET ===
        ctx.fillStyle = '#c8a830';
        this.roundRect(ctx, -14, headY - 13, 28, 12, 3); ctx.fill();
        ctx.fillStyle = '#b89820';
        ctx.beginPath();
        ctx.moveTo(-16, headY - 5); ctx.lineTo(16, headY - 5);
        ctx.lineTo(18, headY - 2); ctx.lineTo(-18, headY - 2);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#b89820'; ctx.fillRect(-1, headY - 14, 2, 6);
        ctx.fillStyle = '#ffcc00'; this.roundRect(ctx, -5, headY - 10, 10, 6, 2); ctx.fill();
        ctx.fillStyle = '#cc9900'; ctx.fillRect(-3, headY - 9, 6, 4);
        ctx.fillStyle = '#fff'; ctx.fillRect(-1, headY - 8, 2, 2);
        ctx.fillStyle = 'rgba(0,0,0,0.15)'; ctx.fillRect(-14, headY - 1, 28, 2);

        // === FACE ===
        ctx.fillStyle = '#1a1a22';
        ctx.fillRect(3, headY - 1.5, 4, 2.5);
        ctx.fillRect(-7, headY - 1.5, 4, 2.5);
        ctx.fillStyle = 'rgba(255,255,255,0.3)';
        ctx.fillRect(4.5, headY - 1, 1.5, 1);
        ctx.fillRect(-5.5, headY - 1, 1.5, 1);
        ctx.strokeStyle = '#8a7050'; ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-9, headY - 5.5); ctx.lineTo(-3, headY - 4);
        ctx.moveTo(3, headY - 4); ctx.lineTo(9, headY - 5.5);
        ctx.stroke();
        ctx.fillStyle = 'rgba(0,0,0,0.08)';
        ctx.beginPath(); ctx.ellipse(0, headY + 5, 8, 4, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#6a3020'; ctx.fillRect(-4, headY + 5, 8, 2.5);
        ctx.fillStyle = '#ddd'; ctx.fillRect(-3, headY + 5, 6, 1);

        ctx.restore();
    }

    // ===================== FALLING DEBRIS =====================
    drawDebris(ctx) {
        for (const d of this.debris) {
            ctx.save();
            ctx.translate(d.x, d.y);
            ctx.rotate(d.rot);
            const hw = d.w / 2, hh = d.h / 2;
            // Shadow
            ctx.fillStyle = 'rgba(0,0,0,0.3)';
            ctx.fillRect(-hw + 2, -hh + 2, d.w, d.h);
            // Body
            ctx.fillStyle = d.type.color;
            ctx.fillRect(-hw, -hh, d.w, d.h);
            ctx.strokeStyle = d.type.border;
            ctx.lineWidth = 1.5;
            ctx.strokeRect(-hw, -hh, d.w, d.h);
            // Detail lines per type
            ctx.strokeStyle = 'rgba(0,0,0,0.25)';
            ctx.lineWidth = 1;
            const n = d.type.name;
            if (n === 'brick') {
                ctx.fillStyle = '#6a3a1a';
                ctx.fillRect(-hw + 2, -2, d.w - 4, 1.5);
            } else if (n === 'couch') {
                ctx.fillStyle = d.type.border;
                ctx.fillRect(-hw + 3, -hh + 3, d.w - 6, 4);
                ctx.fillStyle = '#aa6666';
                ctx.fillRect(-hw + 4, -hh + 8, d.w - 8, 3);
            } else if (n === 'beam') {
                ctx.fillStyle = '#555566';
                ctx.fillRect(-hw + 2, -2, d.w - 4, 1.5);
                ctx.fillRect(-hw + 2, 1, d.w - 4, 1.5);
            } else if (n === 'microwave') {
                ctx.fillStyle = '#888888';
                ctx.fillRect(-hw + 3, -hh + 3, d.w - 6, d.h - 6);
                ctx.fillStyle = '#222222';
                ctx.fillRect(-hw + 5, -hh + 5, d.w - 10, d.h - 10);
                ctx.fillStyle = '#44ff44';
                ctx.fillRect(-hw + 6, -hh + 6, 2, 2);
            } else if (n === 'bathtub') {
                ctx.fillStyle = '#aaaacc';
                ctx.strokeRect(-hw + 2, -hh + 2, d.w - 4, d.h - 4);
                ctx.fillStyle = '#8888aa';
                ctx.fillRect(-hw + 3, -hh + 3, d.w - 6, 3);
            }
            ctx.restore();
        }
    }

    // ===================== BEER VENDOR (Bikini Babe) =====================
    drawVendor(ctx) {
        const v = this.vendor;
        if (!v) return;
        ctx.save();
        ctx.translate(v.x, v.y);

        const walking = v.phase !== 'idle';
        const wb = Math.sin(walking ? v.walk : 0);
        const bob = walking ? Math.abs(wb) * 1.5 : Math.sin(v.sway * 1.5) * 0.6;
        const breath = Math.sin(v.sway * 1.5) * 0.8;

        const sk = '#d4a87a';
        const sk2 = '#c09070';
        const sk3 = '#b08060';

        if (walking) {
            // ==================== PROFILE VIEW (facing direction of travel) ====================
            const dir = v.phase === 'leaving' ? -v.dir : v.dir;
            ctx.scale(dir, 1);

            ctx.fillStyle = 'rgba(0,0,0,0.2)';
            ctx.beginPath(); ctx.ellipse(2, 4, 12, 3.5, 0, 0, Math.PI * 2); ctx.fill();

            // Walk animation: front leg, back leg, arms swing opposite
            const fLeg = wb * 0.15;
            const bLeg = -wb * 0.15;
            const fArm = -wb * 0.2;
            const bArm = wb * 0.15;

            // === BACK ARM ===
            ctx.save();
            ctx.translate(-4, -48 + bob);
            ctx.rotate(bArm);
            ctx.fillStyle = sk;
            ctx.beginPath(); ctx.ellipse(0, 8, 2, 9, 0.2, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = sk;
            ctx.beginPath(); ctx.ellipse(0, 20, 1.5, 7, 0.2, 0, Math.PI * 2); ctx.fill();
            ctx.restore();

            // === BACK LEG ===
            ctx.save();
            ctx.translate(-1, -32 + bob);
            ctx.rotate(bLeg);
            ctx.fillStyle = sk;
            ctx.beginPath();
            ctx.moveTo(-4, 0); ctx.lineTo(-5, 14); ctx.lineTo(-4, 22);
            ctx.lineTo(4, 22); ctx.lineTo(5, 14); ctx.lineTo(4, 0);
            ctx.closePath(); ctx.fill();
            ctx.fillStyle = sk2;
            ctx.fillRect(-1, 2, 3, 18);
            ctx.fillStyle = sk;
            ctx.beginPath();
            ctx.moveTo(-4, 22); ctx.lineTo(-4, 32); ctx.lineTo(-3, 38);
            ctx.lineTo(3, 38); ctx.lineTo(4, 32); ctx.lineTo(4, 22);
            ctx.closePath(); ctx.fill();
            // High heel (back, simpler)
            ctx.fillStyle = '#7a1515';
            ctx.beginPath();
            ctx.moveTo(-3, 38); ctx.lineTo(-1, 37);
            ctx.lineTo(2, 39); ctx.lineTo(3, 40);
            ctx.lineTo(0, 41); ctx.lineTo(-2, 40);
            ctx.closePath(); ctx.fill();
            ctx.fillStyle = '#4a0a0a';
            ctx.fillRect(-2, 40, 2, 3);
            ctx.restore();

            // === BODY (side view — S-curve) ===
            ctx.fillStyle = sk;
            ctx.beginPath();
            ctx.moveTo(-3, -52 + bob);
            ctx.quadraticCurveTo(-6, -44 + bob, -6, -36 + bob);
            ctx.quadraticCurveTo(-6, -30 + bob, -1, -26 + bob);
            ctx.lineTo(3, -26 + bob);
            ctx.quadraticCurveTo(4, -30 + bob, 2, -34 + bob);
            ctx.quadraticCurveTo(1, -40 + bob, 4, -46 + bob);
            ctx.quadraticCurveTo(4, -50 + bob, 2, -52 + bob);
            ctx.closePath(); ctx.fill();
            ctx.fillStyle = sk2;
            ctx.beginPath();
            ctx.moveTo(-2, -50 + bob);
            ctx.quadraticCurveTo(-4, -44 + bob, -4, -38 + bob);
            ctx.quadraticCurveTo(-4, -33 + bob, -1, -28 + bob);
            ctx.strokeStyle = 'rgba(0,0,0,0.04)';
            ctx.lineWidth = 1.5;
            ctx.stroke();

            // === BREAST (side) ===
            const jg = Math.sin(v.sway * 2.5 + v.walk * 0.5);
            const bx = 5 + Math.abs(jg) * 0.15;
            const by = -39 + bob + Math.abs(jg) * 0.15;
            ctx.fillStyle = sk3;
            ctx.beginPath(); ctx.ellipse(bx, by + 1.5, 5, 6, -0.2, 0, Math.PI * 2); ctx.fill();
            const bg = ctx.createRadialGradient(bx - 1, by - 2, 1.5, bx, by, 7);
            bg.addColorStop(0, '#e8c8a8');
            bg.addColorStop(0.4, sk);
            bg.addColorStop(0.8, sk2);
            bg.addColorStop(1, sk3);
            ctx.fillStyle = bg;
            ctx.beginPath(); ctx.ellipse(bx, by, 6, 8, -0.2, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#b08060';
            ctx.beginPath(); ctx.arc(bx + 3.5, by - 0.5, 1.2, 0, Math.PI * 2); ctx.fill();

            // === BIKINI TOP (side) ===
            ctx.strokeStyle = '#ff4488';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(-1, -53 + bob);
            ctx.lineTo(bx - 1, by - 3);
            ctx.moveTo(-1, -53 + bob);
            ctx.lineTo(-5, -50 + bob);
            ctx.stroke();
            ctx.fillStyle = 'rgba(255,68,136,0.3)';
            ctx.beginPath();
            ctx.moveTo(bx - 1, by - 3);
            ctx.lineTo(bx + 2, by + 4);
            ctx.lineTo(bx - 5, by + 2);
            ctx.closePath(); ctx.fill();

            // === BIKINI BOTTOM (side) ===
            ctx.strokeStyle = '#ff4488';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(-1, -31 + bob);
            ctx.quadraticCurveTo(1, -28 + bob, -1, -25 + bob);
            ctx.stroke();
            ctx.fillStyle = 'rgba(255,68,136,0.25)';
            ctx.beginPath();
            ctx.moveTo(-2, -31 + bob);
            ctx.quadraticCurveTo(2, -29 + bob, -1, -25 + bob);
            ctx.quadraticCurveTo(-3, -29 + bob, -2, -31 + bob);
            ctx.closePath(); ctx.fill();

            // === FRONT LEG ===
            ctx.save();
            ctx.translate(2, -32 + bob);
            ctx.rotate(fLeg);
            ctx.fillStyle = sk;
            ctx.beginPath();
            ctx.moveTo(-4, 0); ctx.lineTo(-5, 14); ctx.lineTo(-4, 22);
            ctx.lineTo(4, 22); ctx.lineTo(5, 14); ctx.lineTo(4, 0);
            ctx.closePath(); ctx.fill();
            ctx.fillStyle = sk2;
            ctx.fillRect(-1, 2, 3, 18);
            ctx.fillStyle = sk;
            ctx.beginPath();
            ctx.moveTo(-4, 22); ctx.lineTo(-4, 32); ctx.lineTo(-3, 38);
            ctx.lineTo(3, 38); ctx.lineTo(4, 32); ctx.lineTo(4, 22);
            ctx.closePath(); ctx.fill();
            // High heel (front)
            ctx.fillStyle = '#7a1515';
            ctx.beginPath();
            ctx.moveTo(-2, 38); ctx.lineTo(0, 37);
            ctx.lineTo(4, 37); ctx.lineTo(6, 40);
            ctx.lineTo(2, 41); ctx.lineTo(-1, 40);
            ctx.closePath(); ctx.fill();
            ctx.fillStyle = '#4a0a0a';
            ctx.fillRect(-2, 40, 2.5, 3.5);
            ctx.restore();

            // === FRONT ARM ===
            ctx.save();
            ctx.translate(3, -48 + bob);
            ctx.rotate(fArm);
            ctx.fillStyle = sk;
            ctx.beginPath(); ctx.ellipse(0, 8, 2.5, 10, -0.1, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = sk;
            ctx.beginPath(); ctx.ellipse(0, 20, 1.8, 7.5, -0.1, 0, Math.PI * 2); ctx.fill();
            ctx.restore();

            // === NECK ===
            ctx.fillStyle = sk;
            ctx.fillRect(-2, -58 + bob, 4, 6);

            // === HEAD (profile) ===
            ctx.fillStyle = sk;
            ctx.beginPath(); ctx.arc(1, -64 + bob, 8, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = sk2;
            ctx.beginPath(); ctx.arc(1, -62 + bob, 7, 0.3, Math.PI - 0.3); ctx.fill();
            ctx.fillStyle = sk3;
            ctx.beginPath(); ctx.arc(7, -64 + bob, 2, 0, Math.PI * 2); ctx.fill();

            ctx.fillStyle = '#111';
            ctx.beginPath(); ctx.ellipse(5, -66 + bob, 1.5, 1.2, 0, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#4488cc';
            ctx.beginPath(); ctx.arc(5, -66 + bob, 0.8, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#111';
            ctx.beginPath(); ctx.arc(5, -66 + bob, 0.4, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#fff';
            ctx.beginPath(); ctx.arc(5.5, -66.8 + bob, 0.3, 0, Math.PI * 2); ctx.fill();

            ctx.strokeStyle = '#bb7060';
            ctx.lineWidth = 1;
            ctx.beginPath(); ctx.arc(6, -60 + bob, 2, 0, Math.PI); ctx.stroke();

            // === HAIR (blond ponytail) ===
            ctx.fillStyle = '#f0d060';
            ctx.beginPath();
            ctx.moveTo(-4, -71 + bob);
            ctx.quadraticCurveTo(-10, -72 + bob, -11, -66 + bob);
            ctx.quadraticCurveTo(-12, -62 + bob, -8, -58 + bob);
            ctx.quadraticCurveTo(-7, -62 + bob, -8, -65 + bob);
            ctx.quadraticCurveTo(-9, -69 + bob, -4, -69 + bob);
            ctx.closePath(); ctx.fill();
            const ponytailSway = Math.sin(v.walk * 2) * 2;
            ctx.fillStyle = '#e8c050';
            ctx.beginPath();
            ctx.moveTo(-8, -67 + bob);
            ctx.quadraticCurveTo(-15, -64 + bob + ponytailSway, -12, -56 + bob + ponytailSway);
            ctx.quadraticCurveTo(-10, -58 + bob, -7, -60 + bob);
            ctx.closePath(); ctx.fill();
        } else {
            // ==================== FRONT VIEW (facing audience) ====================

            ctx.fillStyle = 'rgba(0,0,0,0.2)';
            ctx.beginPath(); ctx.ellipse(2, 4, 18, 4, 0, 0, Math.PI * 2); ctx.fill();

            // === LEGS ===
            [-1, 1].forEach(sd => {
                ctx.save();
                ctx.translate(sd * 8, -38 + bob);
                ctx.fillStyle = sk;
                ctx.beginPath();
                ctx.moveTo(-5, 0); ctx.lineTo(-6, 14); ctx.lineTo(-4, 22);
                ctx.lineTo(4, 22); ctx.lineTo(6, 14); ctx.lineTo(5, 0);
                ctx.closePath(); ctx.fill();
                ctx.fillStyle = sk2;
                ctx.fillRect(sd * (-1), 2, 3, 18);
                ctx.fillStyle = sk;
                ctx.beginPath();
                ctx.moveTo(-4, 22); ctx.lineTo(-5, 32);
                ctx.lineTo(-3, 38);
                ctx.lineTo(3, 38); ctx.lineTo(5, 32);
                ctx.lineTo(4, 22);
                ctx.closePath(); ctx.fill();
                // High heel (front view)
                ctx.fillStyle = '#7a1515';
                ctx.beginPath();
                ctx.moveTo(-4, 37); ctx.lineTo(-5, 38);
                ctx.lineTo(-4, 42); ctx.lineTo(4, 42);
                ctx.lineTo(5, 38); ctx.lineTo(4, 37);
                ctx.closePath(); ctx.fill();
                ctx.fillStyle = '#4a0a0a';
                ctx.fillRect(-1, 42, 3, 3);
                ctx.restore();
            });

            // === HAIR (blond ponytail behind) ===
            ctx.fillStyle = '#f0d060';
            ctx.beginPath(); ctx.arc(0, -74 + bob, 6, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#e8c050';
            ctx.beginPath(); ctx.ellipse(0, -58 + bob, 3.5, 10, 0, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#ff6699';
            ctx.fillRect(-3, -71 + bob, 6, 2);

            // === TORSO ===
            ctx.fillStyle = sk;
            ctx.beginPath();
            ctx.moveTo(-10, -26 + bob);
            ctx.quadraticCurveTo(-7, -44 + bob, -8, -52 + bob);
            ctx.lineTo(8, -52 + bob);
            ctx.quadraticCurveTo(7, -44 + bob, 10, -26 + bob);
            ctx.quadraticCurveTo(4, -32 + bob, 0, -33 + bob);
            ctx.quadraticCurveTo(-4, -32 + bob, -10, -26 + bob);
            ctx.closePath(); ctx.fill();
            ctx.fillStyle = sk2;
            ctx.fillRect(-7, -30 + bob, 2, 6);
            ctx.fillRect(5, -30 + bob, 2, 6);
            ctx.fillStyle = sk3;
            ctx.beginPath(); ctx.arc(0, -27 + bob, 0.8, 0, Math.PI * 2); ctx.fill();

            // === HIPS (extends from torso) ===
            ctx.fillStyle = sk;
            ctx.beginPath();
            ctx.moveTo(-15, -36 + bob);
            ctx.quadraticCurveTo(-17, -30 + bob, -10, -26 + bob);
            ctx.lineTo(10, -26 + bob);
            ctx.quadraticCurveTo(17, -30 + bob, 15, -36 + bob);
            ctx.quadraticCurveTo(8, -32 + bob, 0, -33 + bob);
            ctx.quadraticCurveTo(-8, -32 + bob, -15, -36 + bob);
            ctx.closePath(); ctx.fill();

            // === ARMS (at rest, behind torso) ===
            [-1, 1].forEach(sd => {
                ctx.save();
                const armSway = breath * 0.1 * sd;
                ctx.translate(sd * 11, -48 + bob);
                ctx.rotate(armSway);
                ctx.fillStyle = sk;
                ctx.beginPath();
                ctx.moveTo(-2.5, 0); ctx.lineTo(-3, 10); ctx.lineTo(-2, 16);
                ctx.lineTo(2, 16); ctx.lineTo(3, 10); ctx.lineTo(2.5, 0);
                ctx.closePath(); ctx.fill();
                ctx.fillStyle = sk;
                ctx.beginPath();
                ctx.moveTo(-2, 16); ctx.lineTo(-2, 24); ctx.lineTo(-1, 28);
                ctx.lineTo(1, 28); ctx.lineTo(2, 24); ctx.lineTo(2, 16);
                ctx.closePath(); ctx.fill();
                ctx.fillStyle = sk;
                ctx.beginPath(); ctx.arc(0, 0, 3, 0, Math.PI * 2); ctx.fill();
                ctx.restore();
            });

            // === BREASTS ===
            const jg = Math.sin(v.sway * 2.5);
            const bw = 6, bh = 7;
            [-1, 1].forEach(sd => {
                const bx = sd * 6 + jg * 0.3;
                const by = -42 + bob + Math.abs(jg) * 0.3;
                ctx.fillStyle = sk3;
                ctx.beginPath(); ctx.ellipse(bx, by + 1.5, bw - 0.5, bh - 2, sd * 0.15, 0, Math.PI * 2); ctx.fill();
                const bg = ctx.createRadialGradient(bx - sd, by - 2, 1.5, bx, by, bh + 0.5);
                bg.addColorStop(0, '#e8c8a8');
                bg.addColorStop(0.4, sk);
                bg.addColorStop(0.8, sk2);
                bg.addColorStop(1, sk3);
                ctx.fillStyle = bg;
                ctx.beginPath(); ctx.ellipse(bx, by, bw, bh, sd * 0.15, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = '#b08060';
                ctx.beginPath(); ctx.arc(bx + sd * 2, by - 0.5, 1.2, 0, Math.PI * 2); ctx.fill();
            });
            ctx.fillStyle = sk3;
            ctx.beginPath();
            ctx.moveTo(-1.5, -53 + bob); ctx.lineTo(0, -40 + bob); ctx.lineTo(1.5, -53 + bob);
            ctx.closePath(); ctx.fill();

            // === NECK ===
            ctx.fillStyle = sk;
            ctx.fillRect(-3, -58 + bob, 6, 6);

            // === HEAD ===
            ctx.fillStyle = sk;
            ctx.beginPath(); ctx.arc(0, -64 + bob, 9, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = sk2;
            ctx.beginPath();
            ctx.arc(0, -62 + bob, 8, 0.3, Math.PI - 0.3);
            ctx.fill();

            // === BANGS (short, above eyes) ===
            ctx.fillStyle = '#f0d060';
            ctx.beginPath(); ctx.arc(-4.5, -69 + bob, 5.5, 0.2, Math.PI * 1.3); ctx.fill();
            ctx.beginPath(); ctx.arc(4.5, -69 + bob, 5.5, -0.3, Math.PI * 0.8); ctx.fill();
            ctx.beginPath(); ctx.arc(0, -70 + bob, 4, 0, Math.PI); ctx.fill();

            // === EYES ===
            ctx.fillStyle = '#111';
            ctx.beginPath(); ctx.ellipse(-3, -65 + bob, 1.8, 1.5, 0, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.ellipse(3, -65 + bob, 1.8, 1.5, 0, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#4488cc';
            ctx.beginPath(); ctx.arc(-3, -65 + bob, 1, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.arc(3, -65 + bob, 1, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#111';
            ctx.beginPath(); ctx.arc(-3, -65 + bob, 0.5, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.arc(3, -65 + bob, 0.5, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#fff';
            ctx.beginPath(); ctx.arc(-2.5, -65.8 + bob, 0.3, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.arc(3.5, -65.8 + bob, 0.3, 0, Math.PI * 2); ctx.fill();

            // === MOUTH ===
            ctx.fillStyle = '#bb7060';
            ctx.beginPath();
            ctx.arc(0, -60 + bob, 2.5, 0.1, Math.PI - 0.1);
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.fillStyle = '#dd4488';
            ctx.beginPath();
            ctx.ellipse(-2, -61 + bob, 1.8, 1, 0, 0, Math.PI * 2);
            ctx.ellipse(2, -61 + bob, 1.8, 1, 0, 0, Math.PI * 2);
            ctx.fill();

            // Purchase prompt
            const dx = Math.abs(this.ff.x - v.x);
            if (dx < 65) {
                const blink = 0.5 + 0.5 * Math.sin(this._t * 4);
                ctx.fillStyle = `rgba(255,255,255,${(0.5 + blink * 0.5).toFixed(2)})`;
                ctx.font = 'bold 8px monospace';
                ctx.textAlign = 'center';
                ctx.fillText('[E] $100', 0, 14);
                ctx.fillStyle = '#ff88cc';
                ctx.font = '6px monospace';
                ctx.fillText('ICE COLD BEER', 0, 22);
            }
        }

        ctx.restore();
    }

    // ===================== BEER CANS =====================
    drawBeerCans(ctx) {
        for (const bc of this.beerCans) {
            ctx.save();
            ctx.translate(bc.x, bc.y);
            const w = 8, h = 14;

            // Shadow on ground
            ctx.fillStyle = 'rgba(0,0,0,0.25)';
            ctx.beginPath();
            ctx.ellipse(0, bc.onGround ? 1 : 4, w * 0.7, 2.5, 0, 0, Math.PI * 2);
            ctx.fill();

            // Body gradient (metallic silver)
            const bodyGrad = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
            bodyGrad.addColorStop(0, '#4a4a52');
            bodyGrad.addColorStop(0.2, '#c0c0c8');
            bodyGrad.addColorStop(0.4, '#e8e8f0');
            bodyGrad.addColorStop(0.6, '#d0d0d8');
            bodyGrad.addColorStop(0.8, '#b0b0b8');
            bodyGrad.addColorStop(1, '#3a3a42');
            ctx.fillStyle = bodyGrad;
            ctx.beginPath();
            this.roundRect(ctx, -w / 2, -h / 2, w, h, 1.2);
            ctx.fill();

            // Top rim
            ctx.fillStyle = '#888890';
            ctx.beginPath();
            this.roundRect(ctx, -w / 2 + 1, -h / 2 - 0.5, w - 2, 2.5, 0.8);
            ctx.fill();
            ctx.fillStyle = '#b0b0b8';
            ctx.fillRect(-w / 2 + 2, -h / 2 - 0.3, w - 4, 1);

            // Bottom rim
            ctx.fillStyle = '#888890';
            ctx.beginPath();
            this.roundRect(ctx, -w / 2 + 1, h / 2 - 2, w - 2, 2.5, 0.8);
            ctx.fill();
            ctx.fillStyle = '#666670';
            ctx.fillRect(-w / 2 + 2, h / 2 - 1, w - 4, 1);

            // Red label band
            ctx.fillStyle = '#cc2222';
            ctx.fillRect(-w / 2 + 1, -h / 2 + 4.5, w - 2, 5.5);
            ctx.fillStyle = '#aa1111';
            ctx.fillRect(-w / 2 + 1, -h / 2 + 4.5, w - 2, 1);

            // Gold star on label
            ctx.fillStyle = '#ffd700';
            ctx.shadowColor = '#ffcc00';
            ctx.shadowBlur = 3;
            ctx.beginPath();
            const cx = 0, cy = -h / 2 + 7.5, sr = 2.2, sAng = -Math.PI / 2;
            for (let i = 0; i < 5; i++) {
                const a = sAng + (i * 2 * Math.PI) / 5;
                const px = cx + Math.cos(a) * sr;
                const py = cy + Math.sin(a) * sr;
                i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
                const a2 = a + Math.PI / 5;
                ctx.lineTo(cx + Math.cos(a2) * sr * 0.45, cy + Math.sin(a2) * sr * 0.45);
            }
            ctx.closePath();
            ctx.fill();
            ctx.shadowBlur = 0;

            // Shine highlight streak
            ctx.fillStyle = 'rgba(255,255,255,0.25)';
            ctx.beginPath();
            this.roundRect(ctx, -w / 2 + 2, -h / 2 + 3, 2.5, h - 6, 0.6);
            ctx.fill();
            ctx.fillStyle = 'rgba(255,255,255,0.08)';
            ctx.beginPath();
            this.roundRect(ctx, -w / 2 + 5, -h / 2 + 5, 1.2, h - 10, 0.4);
            ctx.fill();

            // Rim highlight
            ctx.strokeStyle = 'rgba(255,255,255,0.15)';
            ctx.lineWidth = 0.5;
            ctx.beginPath();
            this.roundRect(ctx, -w / 2 + 1, -h / 2 - 0.5, w - 2, h + 1, 1.2);
            ctx.stroke();

            ctx.restore();
        }
    }

    // ===================== BIRDS (ON FIRE) =====================
    drawBirds(ctx) {
        for (const b of this.birds) {
            ctx.save();
            ctx.translate(b.x, b.y);
            const s = b.vx > 0 ? 1 : -1;
            ctx.scale(s, 1);
            const w = b.wing;
            const t = this._t;

            // Palette
            const pal = b.onFire
                ? { body: '#12121a', wing: '#16161e', wing2: '#14141c', head: '#181820', tail: '#0a0a0e', beak: '#2a2a2a', beakHi: '#3a3a44', feather: 'rgba(30,30,40,0.4)' }
                : { body: '#1a2230', wing: '#1e2840', wing2: '#1c2638', head: '#222e42', tail: '#141c28', beak: '#3a4a5a', beakHi: '#4a5a6a', feather: 'rgba(40,60,80,0.3)' };

            // Fire aura (only when on fire)
            if (b.onFire) {
                const glow = ctx.createRadialGradient(0, -4, 0, 0, -4, 36);
                glow.addColorStop(0, 'rgba(255,160,0,0.25)');
                glow.addColorStop(0.4, 'rgba(255,80,0,0.12)');
                glow.addColorStop(1, 'rgba(255,40,0,0)');
                ctx.fillStyle = glow;
                ctx.beginPath(); ctx.arc(0, -4, 36, 0, Math.PI * 2); ctx.fill();
            }

            // Flame plumes off back (only when on fire)
            if (b.onFire) {
                for (let i = 0; i < 4; i++) {
                    const fx = -14 - i * 6 + Math.sin(t * 4 + i * 1.5) * 3;
                    const fy = -6 + Math.sin(t * 5 + i * 2) * 4;
                    const fs = 4 + i * 2 + Math.sin(t * 6 + i) * 1.5;
                    const fAl = 0.3 + 0.2 * Math.sin(t * 7 + i * 3);
                    ctx.fillStyle = `rgba(255,${Math.round(100 + 80 * Math.sin(t + i))},0,${fAl.toFixed(2)})`;
                    ctx.beginPath();
                    ctx.ellipse(fx, fy, fs * 0.4, fs, 0.3, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.fillStyle = `rgba(255,255,200,${(fAl * 0.4).toFixed(2)})`;
                    ctx.beginPath();
                    ctx.ellipse(fx - 1, fy - 2, fs * 0.15, fs * 0.4, 0.3, 0, Math.PI * 2);
                    ctx.fill();
                }
            }

            // Tail feathers
            ctx.fillStyle = pal.tail;
            ctx.beginPath();
            ctx.moveTo(-12, -2);
            ctx.lineTo(-28, -10 + Math.sin(w) * 2);
            ctx.lineTo(-22, -4);
            ctx.lineTo(-30, -2 + Math.sin(w * 0.7) * 2);
            ctx.lineTo(-22, 0);
            ctx.lineTo(-28, 6 + Math.cos(w) * 2);
            ctx.lineTo(-12, 2);
            ctx.closePath();
            ctx.fill();

            // Body
            ctx.fillStyle = pal.body;
            ctx.beginPath();
            ctx.moveTo(6, -6);
            ctx.quadraticCurveTo(0, -10, -6, -8);
            ctx.quadraticCurveTo(-10, -6, -14, -3);
            ctx.lineTo(-14, 3);
            ctx.quadraticCurveTo(-10, 6, -6, 8);
            ctx.quadraticCurveTo(0, 10, 6, 6);
            ctx.quadraticCurveTo(10, 4, 12, 0);
            ctx.quadraticCurveTo(10, -4, 6, -6);
            ctx.closePath();
            ctx.fill();

            // Wing (top)
            ctx.fillStyle = pal.wing;
            ctx.beginPath();
            ctx.moveTo(-2, -6);
            ctx.quadraticCurveTo(-4, -12 - Math.sin(w) * 6, -8, -18 - Math.sin(w) * 4);
            ctx.lineTo(-16, -22 - Math.sin(w) * 3);
            ctx.lineTo(-14, -16 - Math.sin(w) * 2);
            ctx.lineTo(-18, -14 - Math.sin(w) * 2);
            ctx.lineTo(-12, -10);
            ctx.quadraticCurveTo(-8, -8, -2, -6);
            ctx.closePath();
            ctx.fill();
            // Wing feather lines
            ctx.strokeStyle = pal.feather;
            ctx.lineWidth = 0.5;
            for (let i = 0; i < 4; i++) {
                const wx = -6 - i * 3;
                const wy = -12 - Math.sin(w) * 4 - i * 2;
                ctx.beginPath(); ctx.moveTo(wx, wy); ctx.lineTo(wx - 6, wy - 4 - Math.sin(w + i)); ctx.stroke();
            }

            // Wing (bottom)
            ctx.fillStyle = pal.wing2;
            ctx.beginPath();
            ctx.moveTo(-2, 6);
            ctx.quadraticCurveTo(-4, 12 + Math.cos(w) * 5, -8, 16 + Math.cos(w) * 4);
            ctx.lineTo(-16, 20 + Math.cos(w) * 3);
            ctx.lineTo(-14, 14 + Math.cos(w) * 2);
            ctx.lineTo(-18, 12 + Math.cos(w) * 2);
            ctx.lineTo(-12, 8);
            ctx.quadraticCurveTo(-8, 6, -2, 6);
            ctx.closePath();
            ctx.fill();

            // Head + neck
            ctx.fillStyle = pal.head;
            ctx.beginPath();
            ctx.moveTo(6, -6);
            ctx.lineTo(12, -8);
            ctx.quadraticCurveTo(16, -10, 20, -8);
            ctx.quadraticCurveTo(24, -6, 26, -4);
            ctx.lineTo(28, -3);
            ctx.lineTo(26, -1);
            ctx.lineTo(22, -1);
            ctx.lineTo(18, 0);
            ctx.quadraticCurveTo(14, 2, 12, 2);
            ctx.lineTo(6, 6);
            ctx.closePath();
            ctx.fill();

            // Beak
            ctx.fillStyle = pal.beak;
            ctx.beginPath();
            ctx.moveTo(26, -4);
            ctx.lineTo(32, -3);
            ctx.lineTo(34, -2);
            ctx.lineTo(32, -1);
            ctx.lineTo(28, -1);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = pal.beakHi;
            ctx.fillRect(30, -3, 2, 1.5);

            // Eye
            if (b.onFire) {
                ctx.fillStyle = '#ff2200';
                ctx.shadowColor = '#ff4400';
                ctx.shadowBlur = 6;
                ctx.beginPath(); ctx.arc(22, -5, 1.5, 0, Math.PI * 2); ctx.fill();
                ctx.shadowBlur = 0;
                ctx.fillStyle = 'rgba(255,200,100,0.6)';
                ctx.beginPath(); ctx.arc(22, -5, 0.6, 0, Math.PI * 2); ctx.fill();
            } else {
                ctx.fillStyle = '#1a1a2a';
                ctx.beginPath(); ctx.arc(22, -5, 1.3, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = '#eeeef0';
                ctx.beginPath(); ctx.arc(21.5, -5.5, 0.4, 0, Math.PI * 2); ctx.fill();
            }

            // Fire on body surface (only when on fire)
            if (b.onFire) {
                for (let i = 0; i < 3; i++) {
                    const bx = -6 + i * 4 + Math.sin(t * 3 + i * 2) * 2;
                    const by = -2 + Math.sin(t * 4 + i * 3) * 3;
                    const bAl = 0.2 + 0.2 * Math.sin(t * 5 + i * 4);
                    ctx.fillStyle = `rgba(255,${Math.round(120 + 80 * Math.sin(t + i * 2))},0,${bAl.toFixed(2)})`;
                    ctx.beginPath(); ctx.arc(bx, by, 1.5 + Math.sin(t * 3 + i) * 0.5, 0, Math.PI * 2); ctx.fill();
                }
            }

            // Wing-tip flames (only when on fire)
            if (b.onFire) {
                for (let side = -1; side <= 1; side += 2) {
                    const wx = -18 + Math.sin(t * 3) * 2;
                    const wy = side * (-14 - Math.sin(w) * 3) + Math.sin(t * 4) * 3;
                    ctx.fillStyle = `rgba(255,${Math.round(100 + 100 * Math.sin(t * 2))},0,${(0.25 + 0.2 * Math.sin(t * 5 + side)).toFixed(2)})`;
                    ctx.beginPath(); ctx.ellipse(wx - 2, wy, 2, 4 + Math.sin(t * 4) * 2, 0.3 * side, 0, Math.PI * 2); ctx.fill();
                }
            }

            ctx.restore();
        }
    }

    // ===================== HOSE STREAM =====================
    drawHoseStream(ctx) {
        if (!this._hoseActive && this._hoseCd <= 0.1) return;
        const ff = this.ff;
        // Stream originates from the natural source — waist level
        const sx = ff.x + ff.side * 10;
        const sy = ff.y - 26;
        const ex = ff.aimX, ey = ff.aimY;
        const alpha = this._hoseActive ? 0.85 : 0.2;
        ctx.save();

        // Natural parabolic arc: control point rises above the straight-line midpoint.
        // The further the target, the higher the arc (gravity works).
        const dist = Math.hypot(ex - sx, ey - sy);
        const midX = (sx + ex) / 2 + ff.side * -8;
        const arcHeight = Math.min(120, dist * 0.22 + 20);
        const midY = Math.min(sy, ey) - arcHeight;

        // Outer glow (wide, diffuse)
        ctx.strokeStyle = `rgba(255,200,50,${(alpha * 0.25).toFixed(2)})`;
        ctx.lineWidth = this._hoseActive ? 22 : 6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo(midX, midY, ex, ey);
        ctx.stroke();

        // Main stream body
        ctx.strokeStyle = `rgba(255,220,80,${alpha.toFixed(2)})`;
        ctx.lineWidth = this._hoseActive ? 8 : 3;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo(midX, midY, ex, ey);
        ctx.stroke();

        // Bright core
        ctx.strokeStyle = `rgba(255,255,200,${(alpha * 0.6).toFixed(2)})`;
        ctx.lineWidth = this._hoseActive ? 3 : 1;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo(midX, midY, ex, ey);
        ctx.stroke();

        ctx.restore();
    }

    // ===================== PARTICLES / POPUPS =====================
    drawParticles(ctx) {
        for (const p of this.particles) {
            ctx.globalAlpha = Math.max(0, p.decay);
            ctx.fillStyle = p.color;
            ctx.beginPath(); ctx.arc(p.x, p.y, p.r * p.decay, 0, Math.PI * 2); ctx.fill();
        }
        ctx.globalAlpha = 1;
    }

    drawPopups(ctx) {
        for (const sp of this._popups) {
            ctx.globalAlpha = Math.max(0, sp.life / (sp.big ? 2 : 1.2));
            ctx.fillStyle = sp.color;
            ctx.font = sp.big ? 'bold 22px monospace' : 'bold 16px monospace';
            ctx.textAlign = 'center';
            ctx.fillText(sp.text, sp.x, sp.y);
        }
        ctx.globalAlpha = 1;
    }

    // ===================== INTRO CUTSCENE =====================
    drawIntro(g) {
        g.fillStyle = 'rgba(2,4,10,0.85)';
        g.fillRect(0, 0, this.W, this.H);

        // Vignette
        const vignette = ctx => {
            const vg = ctx.createRadialGradient(this.W / 2, this.H / 2, this.H * 0.2, this.W / 2, this.H / 2, this.H * 0.8);
            vg.addColorStop(0, 'rgba(0,0,0,0)');
            vg.addColorStop(1, 'rgba(0,0,0,0.6)');
            ctx.fillStyle = vg;
            ctx.fillRect(0, 0, this.W, this.H);
        };
        vignette(g);

        const panel = INTRO_PANELS[Math.min(this.introPanel, INTRO_PANELS.length - 1)];
        g.textAlign = 'center';

        if (panel.isTitle) {
            // Dramatic title card
            g.shadowColor = '#ff6633';
            g.shadowBlur = 40;
            g.fillStyle = '#eaf2ff';
            g.font = 'bold 64px monospace';
            g.fillText(panel.lines[1], this.W / 2, 220);
            g.shadowBlur = 0;
            g.fillStyle = '#cc8855';
            g.font = '18px monospace';
            g.fillText(panel.lines[4], this.W / 2, 310);
            g.font = '20px monospace';
            g.fillStyle = '#aa7744';
            g.fillText(panel.lines[5], this.W / 2, 350);
        } else {
            g.fillStyle = '#ff6633';
            g.font = 'bold 20px monospace';
            g.fillText(panel.lines[0], this.W / 2, 100);
            g.fillStyle = 'rgba(200,180,160,0.3)';
            g.font = '14px monospace';
            g.fillText(panel.lines[1], this.W / 2, 126);

            g.fillStyle = '#ccbbaa';
            g.font = '15px monospace';
            let ly = 190;
            for (let i = 2; i < panel.lines.length; i++) {
                const line = panel.lines[i];
                if (line === '') { ly += 14; continue; }
                if (line.startsWith('"')) {
                    g.fillStyle = '#eecc88';
                    g.font = 'bold 16px monospace';
                } else {
                    g.fillStyle = '#ccbbaa';
                    g.font = '15px monospace';
                }
                g.fillText(line, this.W / 2, ly);
                ly += 30;
            }
        }

        // Fire glow at bottom
        const fg = g.createLinearGradient(0, this.H - 60, 0, this.H);
        fg.addColorStop(0, 'rgba(255,100,0,0)');
        fg.addColorStop(1, 'rgba(255,80,0,0.12)');
        g.fillStyle = fg;
        g.fillRect(0, this.H - 60, this.W, 60);

        // Continue hint
        const blink = 0.5 + 0.5 * Math.sin(this._t * 3);
        g.fillStyle = `rgba(200,180,160,${(0.3 + 0.3 * blink).toFixed(2)})`;
        g.font = '14px monospace';
        const hint = this.introPanel < INTRO_PANELS.length - 1 ? 'Click or press Space to continue' : 'Click or press Space to begin';
        g.fillText(hint, this.W / 2, this.H - 28);
        // Skip
        const skipHover = this.input.isElementHovered('intro_skip', 'gui');
        if (skipHover) {
            g.fillStyle = `rgba(140,130,120,${(0.35).toFixed(2)})`;
            this.roundRect(g, this.W - 75, this.H - 22, 62, 18, 3);
            g.fill();
        }
        g.fillStyle = `rgba(200,190,180,${(0.25 + 0.2 * blink).toFixed(2)})`;
        g.font = '11px monospace';
        g.textAlign = 'right';
        g.fillText('[S] Skip', this.W - 16, this.H - 10);
        g.textAlign = 'center';
    }

    // ===================== MENU =====================
    drawMenu(g) {
        g.fillStyle = 'rgba(4,6,12,0.45)';
        g.fillRect(0, 0, this.W, this.H);

        g.textAlign = 'center';

        // Title with fire glow
        g.shadowColor = '#ff4400';
        g.shadowBlur = 40;
        g.fillStyle = '#eaf2ff';
        g.font = 'bold 58px monospace';
        g.fillText('THE HARD WAY', this.W / 2, 190);
        g.shadowBlur = 0;

        // Subtitle
        g.fillStyle = '#cc8855';
        g.font = '17px monospace';
        g.fillText('When the trucks break down, real heroes step up.', this.W / 2, 228);
        g.fillStyle = '#887766';
        g.font = '14px monospace';
        g.fillText('47 trapped. Three princesses. Zero water. One chance.', this.W / 2, 256);

        // Stats
        if (this.best > 0) {
            g.fillStyle = '#aa8866';
            g.font = '14px monospace';
            g.fillText('Best Score: ' + this.best, this.W / 2, 290);
        }

        // PLAY button
        const hov = this.input.isElementHovered('menu_play', 'gui');
        const pr = this.input.isElementPressed('menu_play', 'gui');
        const bx = (this.W - 280) / 2;
        g.fillStyle = pr ? '#cc4422' : hov ? '#ee6644' : '#cc5533';
        this.roundRect(g, bx, 360, 280, 58, 10);
        g.fill();
        g.strokeStyle = hov ? '#ffaa88' : '#aa5533';
        g.lineWidth = 2;
        this.roundRect(g, bx + 1, 361, 278, 56, 10);
        g.stroke();
        g.fillStyle = '#fff';
        g.font = 'bold 28px monospace';
        g.fillText('DEPLOY', this.W / 2, 400);

        // Mission briefing
        g.fillStyle = 'rgba(8,10,18,0.6)';
        this.roundRect(g, this.W / 2 - 180, 440, 360, 120, 10);
        g.fill();
        g.fillStyle = '#9a8a7a';
        g.font = '13px monospace';
        g.fillText('← →  Move into position', this.W / 2, 465);
        g.fillText('Mouse  Aim your weapon', this.W / 2, 486);
        g.fillText('Click / Space  Fire', this.W / 2, 507);
        g.fillStyle = '#665544';
        g.font = '12px monospace';
        g.fillText('Extinguish every window. Save every life. Rescue the princesses.', this.W / 2, 540);
        g.fillText('The building burns fast. Dont let the fire reach the ground floor.', this.W / 2, 556);
    }

    // ===================== PAUSED =====================
    drawPaused(g) {
        g.fillStyle = 'rgba(2,4,10,0.7)';
        g.fillRect(0, 0, this.W, this.H);
        g.textAlign = 'center';
        g.fillStyle = '#eaf2ff';
        g.font = 'bold 44px monospace';
        g.fillText('PAUSED', this.W / 2, 260);
        g.fillStyle = '#8a9ab0';
        g.font = '16px monospace';
        g.fillText('Press P to resume', this.W / 2, 300);
        g.fillStyle = '#665544';
        g.font = '14px monospace';
        g.fillText('Every second counts. Dont take too long.', this.W / 2, 334);
    }

    // ===================== HUD =====================
    drawHUD(g) {
        const fireCount = this.windows.flat().filter(w => w.fire > 0).length;

        // Top-left: SCORE + people saved
        g.textAlign = 'left';
        g.fillStyle = 'rgba(8,10,18,0.75)';
        this.roundRect(g, 8, 8, 200, 46, 8);
        g.fill();
        g.fillStyle = '#aac8ff';
        g.font = '12px monospace';
        g.fillText('SCORE', 18, 24);
        g.fillStyle = '#eaf2ff';
        g.font = 'bold 24px monospace';
        g.fillText(String(this.score), 18, 48);

        // People counter
        const peopleX = 216;
        g.fillStyle = 'rgba(8,10,18,0.75)';
        this.roundRect(g, peopleX, 8, 170, 46, 8);
        g.fill();
        g.fillStyle = '#6ee7b7';
        g.font = '12px monospace';
        g.fillText('SAVED', peopleX + 10, 24);
        g.fillStyle = '#ff6644';
        g.font = '12px monospace';
        g.fillText('LOST', peopleX + 100, 24);
        g.fillStyle = '#eaf2ff';
        g.font = 'bold 20px monospace';
        g.fillText(String(this.civiliansSaved + this.princesses.filter(p => p.saved).length), peopleX + 10, 48);
        g.fillStyle = '#ff6644';
        g.fillText(String(this.civiliansLost + this.princesses.filter(p => p.lost).length), peopleX + 100, 48);

        // Health bar
        const hpRatio = this.ff.health / this.ff.maxHealth;
        const hpW = 140, hpH = 10;
        const hpX = this.W - hpW - 130, hpY = 60;
        g.fillStyle = 'rgba(8,10,18,0.65)';
        this.roundRect(g, hpX - 2, hpY - 2, hpW + 4, hpH + 4, 4);
        g.fill();
        g.fillStyle = hpRatio > 0.5 ? '#44cc66' : hpRatio > 0.25 ? '#ffaa44' : '#ff4444';
        this.roundRect(g, hpX, hpY, hpW * hpRatio, hpH, 3);
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.2)';
        g.fillRect(hpX + 2, hpY + 1, Math.max(0, hpW * hpRatio - 4), 3);
        g.fillStyle = '#aac8ff';
        g.font = '9px monospace';
        g.textAlign = 'left';
        g.fillText('HP', hpX - 16, hpY + 9);

        // Pee bar (fills proportionally)
        const peeY = hpY + hpH + 5;
        const peRatio = this.ff.pe / this.ff.maxPe;
        g.fillStyle = 'rgba(8,10,18,0.65)';
        this.roundRect(g, hpX - 2, peeY - 2, hpW + 4, hpH + 4, 4);
        g.fill();
        const peCol = peRatio > 0.5 ? '#eebb44' : peRatio > 0.25 ? '#dd8833' : '#cc4422';
        g.fillStyle = peCol;
        this.roundRect(g, hpX, peeY, Math.max(0, hpW * peRatio), hpH, 3);
        g.fill();
        g.fillStyle = 'rgba(255,255,200,0.25)';
        g.fillRect(hpX + 2, peeY + 1, Math.max(0, hpW * peRatio - 4), 3);
        g.fillStyle = '#aac8ff';
        g.font = '9px monospace';
        g.fillText('PE', hpX - 16, peeY + 9);

        // Fire count (right side)
        g.fillStyle = fireCount > 12 ? 'rgba(60,10,10,0.8)' : 'rgba(20,10,10,0.75)';
        this.roundRect(g, this.W - 120, 8, 112, 46, 8);
        g.fill();
        g.fillStyle = fireCount > 12 ? '#ff4444' : '#ff8855';
        g.font = '12px monospace';
        g.textAlign = 'right';
        g.fillText('FIRES', this.W - 18, 24);
        g.font = 'bold 22px monospace';
        g.fillText(String(fireCount), this.W - 18, 48);

        // Combo
        if (this.combo > 1) {
            g.fillStyle = 'rgba(8,10,18,0.7)';
            this.roundRect(g, this.W / 2 - 70, 8, 140, 38, 8);
            g.fill();
            g.fillStyle = this.combo > 5 ? '#ffd700' : '#88ddff';
            g.font = 'bold 18px monospace';
            g.textAlign = 'center';
            g.fillText('x' + this.combo + ' COMBO', this.W / 2, 34);
        }

        // Princess indicator (if any still need saving)
        const unsavedPrincesses = this.princesses.filter(p => !p.saved && !p.lost);
        if (unsavedPrincesses.length > 0) {
            g.fillStyle = 'rgba(60,20,40,0.75)';
            this.roundRect(g, this.W / 2 + 78, 8, 140, 38, 8);
            g.fill();
            g.fillStyle = '#ff69b4';
            g.font = 'bold 12px monospace';
            g.textAlign = 'center';
            g.fillText('PRINCESSES: ' + unsavedPrincesses.length, this.W / 2 + 148, 28);
            g.font = '16px monospace';
            g.fillText('👑', this.W / 2 + 148, 42);
        }

        // Danger warning
        if (fireCount > 14) {
            const warnAlpha = 0.5 + 0.5 * Math.sin(this._t * 3);
            g.fillStyle = `rgba(255,50,50,${warnAlpha.toFixed(2)})`;
            g.font = 'bold 20px monospace';
            g.textAlign = 'center';
            g.fillText('⚠ STRUCTURAL DAMAGE IMMINENT ⚠', this.W / 2, 74);
        }

        // Bottom hint
        g.fillStyle = 'rgba(8,10,18,0.45)';
        this.roundRect(g, this.W / 2 - 150, this.H - 28, 300, 22, 6);
        g.fill();
        g.fillStyle = 'rgba(170,200,255,0.4)';
        g.font = '11px monospace';
        g.textAlign = 'center';
        g.fillText('← → Move  ·  Mouse Aim  ·  Click/Space Fire  ·  P Pause', this.W / 2, this.H - 13);
    }

    // ===================== GAME OVER =====================
    drawOver(g) {
        g.fillStyle = 'rgba(2,2,6,0.7)';
        g.fillRect(0, 0, this.W, this.H);

        g.textAlign = 'center';

        // Dramatic title
        g.shadowColor = '#ff2200';
        g.shadowBlur = 30;
        g.fillStyle = '#ff5544';
        g.font = 'bold 56px monospace';
        g.fillText('THE BUILDING FELL', this.W / 2, 140);
        g.shadowBlur = 0;

        g.fillStyle = '#cc8866';
        g.font = '16px monospace';
        g.fillText('The flames won this time. But the city remembers what you did.', this.W / 2, 172);

        // Hero Rank (BIG)
        const rank = this.getHeroRank();
        g.fillStyle = rank.color;
        g.font = 'bold 14px monospace';
        g.fillText(rank.emblem + '  ' + rank.title + '  ' + rank.emblem, this.W / 2, 206);

        // Score panel
        g.fillStyle = 'rgba(8,10,18,0.7)';
        this.roundRect(g, this.W / 2 - 140, 220, 280, 60, 10);
        g.fill();
        g.fillStyle = '#aac8ff';
        g.font = '14px monospace';
        g.fillText('FINAL SCORE', this.W / 2, 246);
        g.fillStyle = '#eaf2ff';
        g.font = 'bold 34px monospace';
        g.fillText(String(this.score), this.W / 2, 276);

        // Stats panel
        const statsY = 296;
        g.fillStyle = 'rgba(8,10,18,0.6)';
        this.roundRect(g, this.W / 2 - 150, statsY, 300, 108, 10);
        g.fill();
        g.fillStyle = '#9a8a7a';
        g.font = '13px monospace';
        g.textAlign = 'left';
        g.fillText('Fires extinguished:    ' + this.firesOut, this.W / 2 - 130, statsY + 22);
        g.fillText('Civilians saved:       ' + this.civiliansSaved + (this.civiliansLost ? '  (' + this.civiliansLost + ' lost)' : ''), this.W / 2 - 130, statsY + 44);
        const savedP = this.princesses.filter(p => p.saved).length;
        const lostP = this.princesses.filter(p => p.lost).length;
        const pText = savedP > 0 ? this.princesses.filter(p => p.saved).map(p => p.name).join(', ') : 'none';
        g.fillText('Princesses rescued:    ' + savedP + (savedP ? ' — ' + pText : ''), this.W / 2 - 130, statsY + 66);
        g.fillText('Max combo:             ' + this.maxCombo, this.W / 2 - 130, statsY + 88);

        if (this.score >= this.best && this.score > 0) {
            g.fillStyle = '#ffd700';
            g.font = 'bold 18px monospace';
            g.textAlign = 'center';
            const starPulse = 0.7 + 0.3 * Math.sin(this._t * 3);
            g.fillStyle = `rgba(255,215,0,${starPulse.toFixed(2)})`;
            g.fillText('★  NEW PERSONAL BEST  ★', this.W / 2, 420);
        }

        // Buttons
        g.textAlign = 'center';
        if (this._overTimer > 0.6) {
            const retryHov = this.input.isElementHovered('over_retry', 'gui');
            const retryPr = this.input.isElementPressed('over_retry', 'gui');
            const bx = (this.W - 260) / 2;
            g.fillStyle = retryPr ? '#33aa55' : retryHov ? '#44cc66' : '#339955';
            this.roundRect(g, bx, 452, 260, 50, 8);
            g.fill();
            g.strokeStyle = retryHov ? '#88eeaa' : '#55aa77';
            g.lineWidth = 2;
            this.roundRect(g, bx + 1, 453, 258, 48, 8);
            g.stroke();
            g.fillStyle = '#fff';
            g.font = 'bold 20px monospace';
            g.fillText('TRY AGAIN', this.W / 2, 485);

            const menuHov = this.input.isElementHovered('over_menu', 'gui');
            const menuPr = this.input.isElementPressed('over_menu', 'gui');
            g.fillStyle = menuPr ? '#445566' : menuHov ? '#556677' : '#3a4a5a';
            this.roundRect(g, bx, 512, 260, 44, 8);
            g.fill();
            g.strokeStyle = menuHov ? '#8899aa' : '#556677';
            g.lineWidth = 1;
            this.roundRect(g, bx + 1, 513, 258, 42, 8);
            g.stroke();
            g.fillStyle = '#bbccdd';
            g.font = '16px monospace';
            g.fillText('MAIN MENU', this.W / 2, 540);
        }
    }
}

// Export for ActionEngine
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { Game };
}

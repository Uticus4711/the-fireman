// ===== firetower/Constants.js =====
// ActionEngineJS loads as plain global scripts (no ES modules), so these are
// declared as plain `const` globals — NOT `export const`. See FIRETOWER_DESIGN.md §2.

// ===== BUILDING =====
// Geometry mirrors the original 2D game (game.js): a FIXED 7×7 grid of LANDSCAPE
// windows on a near-square facade. World units map the 2D px at FLOOR_HEIGHT=8 (=58px
// cell pitch): horizontal pitch 74px→10.2, window 64×48px→8.8×6.6 (wider than tall).
const INITIAL_FLOORS = 7;          // original is a fixed 7-story tower
const MAX_FLOORS = 12;             // growth layer (added ambition) can extend past 7
const FLOOR_HEIGHT = 8;            // vertical cell pitch (2D 58px)
const GRID_COLS = 7;               // windows per row (original WINDS=7)
const GRID_CELL_SIZE = 10.2;       // horizontal cell pitch (2D 74px)
const WINDOW_WIDTH = 8.8;          // landscape window (2D 64px)
const WINDOW_HEIGHT = 6.6;         // (2D 48px) — WIDER than tall, like the original
const WINDOW_OFFSET_Y = 0.7;       // window centered in its cell ((58-48)/2 px)
const BUILDING_WIDTH = GRID_COLS * GRID_CELL_SIZE; // 71.4 — near-square with 7 floors
const BUILDING_DEPTH = 6;          // shallow: the facade reads flat, head-on
const GRID_ROWS = 1;               // single front facade plane (no depth grid)
const BUILDING_FRONT_Z = -12;      // fixed Z the firefighter stands at (in front of facade)

// ===== CHARACTER =====
const MOVEMENT_SPEED = 25;         // units/sec
const HP_MAX = 100;
const PE_MAX = 100;
const HOSE_COST_PER_SHOT = 5;      // PE per shot (original: flat 5 per tap)
const HOSE_COOLDOWN = 0.25;        // seconds between shots
const DOWNED_BLEEDOUT_TIME = 30;   // seconds before a downed firefighter is lost (MP)
const DOWNED_REVIVE_TIME = 3;      // seconds of holding E to revive a teammate
const DOWNED_REVIVE_HP = 25;       // HP restored on revive
const DOWNED_REVIVE_RADIUS = 6;    // interaction range for revive

// ===== HOSE =====
const HOSE_GRAVITY = 9.8;
const HOSE_SPEED = 28;             // nozzle exit speed (units/sec)
const HOSE_MAX_DISTANCE = 40;      // max horizontal reach (hit gating)
const HOSE_HIT_RADIUS = 3.5;       // distance from arc sample to window center to count as a hit
const AIM_SPEED = 1.5;             // rad/s (keyboard aim)
const AIM_MIN_ANGLE = 0.05;        // radians
const AIM_MAX_ANGLE = Math.PI / 2;

// ===== FIRE SIMULATION =====
const FIRE_START_CHANCE_BASE = 0.003;   // per occupied cell per sim tick (escalates)
const FIRE_START_CHANCE_MAX = 0.015;    // max after full difficulty ramp
const FIRE_DIFFICULTY_RAMP_TIME = 300;  // seconds to reach max difficulty
const FIRE_SPREAD_INTERVAL = 3;         // sim-seconds between spread
const FIRE_SPREAD_CHANCE = 0.3;         // per adjacent cell
const FIRE_GROWTH_RATE = 0.05;          // intensity/sec
const FIRE_EXTINGUISH_RATE = 0.6;       // intensity reduction per second while hosing
const RENOVATION_TIME = 8;              // sim-seconds

// ===== DEBRIS =====
const DEBRIS_SPAWN_INTERVAL_BASE = 2.5;
const DEBRIS_SPAWN_INTERVAL_MIN = 1.0;
const DEBRIS_DAMAGE = 20;               // HP lost on hit (matches original)
const DEBRIS_STUN_DURATION = 1.0;       // seconds stunned (matches original)
const DEBRIS_SCORE_PENALTY = -50;
const DEBRIS_FALL_SPEED = 15;

// ===== BEER VENDOR =====
const VENDOR_SPAWN_INTERVAL_MIN = 25;   // original respawn is 25 + rand*20
const VENDOR_SPAWN_INTERVAL_RAND = 20;
const VENDOR_WALK_SPEED = 8;
const BEER_COST = 100;                  // score cost
const BEER_PE_RESTORE = 100;            // PE restored
const VENDOR_INTERACT_RANGE = 8;

// ===== BIRDS =====
const BIRD_SPAWN_INTERVAL_MIN = 3;      // original is 3 + rand*5
const BIRD_SPAWN_INTERVAL_RAND = 5;
const BIRD_FLY_SPEED = 12;
const BIRD_HIT_RADIUS = 3;
const BEER_CAN_LIFE = 10;               // seconds before despawn
const BEER_CAN_PICKUP_RANGE = 3;

// ===== LOSS CONDITIONS (match original game) =====
const LOSS_GROUND_FLOOR_THRESHOLD = 0.85;
const LOSS_MAX_WINDOWS_ON_FIRE = 0.75;

// ===== SCORING (match original) =====
const SCORE_EXTINGUISH = 100;
const SCORE_CIVILIAN_SAVED = 150;
const SCORE_PRINCESS_RESCUED = 500;
const SCORE_BIRD_SAVED = 50;
const SCORE_BEER_CAN = 200;
const COMBO_BONUS_INTERVAL = 3;
const COMBO_TIER_BONUS = 25;            // flat bonus per combo tier: floor(combo/3)*25

// ===== CAMERA =====
const CAMERA_BASE_DISTANCE = 70;
const CAMERA_DISTANCE_PER_FLOOR = 6;
const CAMERA_YAW = 0.0;
const CAMERA_PITCH = -0.35;
const CAMERA_HEIGHT_OFFSET = 16;

// ===== CHARACTER APPEARANCE =====
const FIREFIGHTER_COLOR = "#E63946";
const SKIN_COLOR = "#FFD0B0";
const PANTS_COLOR = "#1D3557";
const HELMET_COLOR = "#FFC300";
const PRINCESS_DRESS_COLOR = "#FFFFFF";
const CROWN_COLOR = "#FFD700";

// ===== FIRE / WINDOW COLORS =====
const WINDOW_INTACT_COLOR = "#0e1019";   // dark interior recess (see a lit room, not a bright pane)
const WINDOW_FRAME_COLOR = "#2b2f3c";
const WINDOW_DESTROYED_COLOR = "#0a0a0e";
const FIRE_COLOR_LOW = "#FF8C00";
const FIRE_COLOR_HIGH = "#FF2200";
const WALL_COLOR = "#3a4566";        // visible building facade (slate, reads against night sky)
const FLOOR_SLAB_COLOR = "#2a3148";  // floor divider, a touch darker than the facade

// ===== ENVIRONMENT (match the 2D night scene) =====
const FACADE_Z = 2.6;                // solid building front, just behind the window recesses
const FACADE_COLOR = "#3c4866";      // lit slate building body (windows are dark insets on it)
const COLUMN_COLOR = "#323d57";      // vertical edge pilasters
const ROOF_COLOR = "#2a3147";        // roof cap
const GROUND_COLOR = "#1b1610";      // dark street the firefighter stands on
const SKYLINE_COLOR = "#0c1120";     // distant city silhouettes flanking the tower
const SKYLINE_WINDOW_COLOR = "#caa64a"; // tiny lit windows on the distant skyline
const STAR_COLOR = "#c8d0ff";        // night-sky stars
// Night-sky gradient bands, top(dark) → horizon(warm purple)
const SKY_BANDS = [
    { y0: 56, y1: 130, color: "#070a14" },
    { y0: 36, y1: 56, color: "#0d1124" },
    { y0: 16, y1: 36, color: "#1a1736" },
    { y0: -24, y1: 16, color: "#2c2547" },
];

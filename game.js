const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const screens = {
    start: document.getElementById('start-screen'),
    hud: document.getElementById('hud'),
    gameOver: document.getElementById('game-over-screen')
};

const usernameInput = document.getElementById('username-input');
const hitInstruction = document.getElementById('hit-instruction');
const btnStart = document.getElementById('start-btn');
const btnRestart = document.getElementById('restart-btn');
const btnHome = document.getElementById('home-btn');

const STATE = { START: 0, READY: 1, FLYING: 2, GAMEOVER: 3 };
let gameState = STATE.START;
let animationId;

let distance = 0;
let runCoins = 0;
let runGems = 0;
let currentZoom = 1.0;
let currentCamY = 0;
let lastSpawnX = 0;

const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
const audioManager = {
    playTone(freq, type, duration, vol=0.1) {
        if (audioCtx.state === 'suspended') audioCtx.resume();
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
        gain.gain.setValueAtTime(vol, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + duration);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + duration);
    },
    drop() { 
        this.playTone(600, 'sine', 0.4, 0.1);
        setTimeout(() => this.playTone(400, 'sine', 0.3, 0.1), 100);
    },
    hit() { 
        this.playTone(150, 'square', 0.2, 0.2);
        this.playTone(300, 'sawtooth', 0.1, 0.2);
    },
    fastFly() { 
        if (audioCtx.currentTime - (this.lastFlyTime || 0) > 0.1) {
            this.playTone(100 + Math.random()*50, 'triangle', 0.1, 0.05);
            this.lastFlyTime = audioCtx.currentTime;
        }
    },
    crash() { 
        this.playTone(80, 'sawtooth', 0.3, 0.2);
    },
    drag() { 
        if (Math.random() < 0.3) {
            this.playTone(50, 'sawtooth', 0.1, 0.05);
        }
    },
    bounce() { 
        if (audioCtx.state === 'suspended') audioCtx.resume();
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(200, audioCtx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(800, audioCtx.currentTime + 0.3);
        gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.3);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.3);
    },
    dance() { 
        if (Math.random() < 0.1) {
            this.playTone(400 + Math.random()*200, 'square', 0.1, 0.05);
        }
    },
    // ---- BGM MANAGER ----
    bgmInterval: null,
    isPlayingBGM: false,
    bgmStep: 0,
    currentTheme: 'snow',
    snowMelody: [440, 493, 523, 587, 659, 587, 523, 493], // Am vibe
    desertMelody: [392, 415, 493, 523, 587, 523, 493, 415], // G harmonic minor vibe
    lakeMelody: [440, 523, 659, 783, 880, 783, 659, 523], // Magical Lake vibe
    playBGMNote(freq, type='sine', dur=0.2) {
        if (audioCtx.state === 'suspended') return;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
        // keep BGM very quiet
        let vol = type === 'square' ? 0.015 : 0.025;
        gain.gain.setValueAtTime(vol, audioCtx.currentTime); 
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + dur);
    },
    updateTheme(dist) {
        let isLake = dist > 10000;
        let isDesert = !isLake && dist > 5000;
        this.currentTheme = isLake ? 'lake' : (isDesert ? 'desert' : 'snow');
    },
    startBGM() {
        if (audioCtx.state === 'suspended') audioCtx.resume();
        if (this.isPlayingBGM) return;
        this.isPlayingBGM = true;
        this.bgmStep = 0;
        
        this.bgmInterval = setInterval(() => {
            let melody = this.currentTheme === 'lake' ? this.lakeMelody : (this.currentTheme === 'desert' ? this.desertMelody : this.snowMelody);
            let note = melody[this.bgmStep % melody.length];
            // play bass
            this.playBGMNote(note / 2, 'square', 0.3);
            // play arp
            if (this.bgmStep % 2 === 0) {
                this.playBGMNote(note, 'sine', 0.2);
            } else {
                this.playBGMNote(note * 1.5, 'triangle', 0.2);
            }
            this.bgmStep++;
        }, 220); // roughly 136 BPM (4 notes per beat)
    },
    stopBGM() {
        this.isPlayingBGM = false;
        if (this.bgmInterval) {
            clearInterval(this.bgmInterval);
            this.bgmInterval = null;
        }
    }
};

let LOGICAL_WIDTH = 400;
let LOGICAL_HEIGHT = 700;
const GROUND_Y_OFFSET = 120; 

function resize() {
    const container = document.getElementById('game-container');
    canvas.width = container.clientWidth;
    canvas.height = container.clientHeight;
    
    // Scale responsively depending on screen orientation
    const ratio = canvas.width / canvas.height;
    if (ratio > 1) { // Landscape (Zoom in significantly to make objects larger)
        LOGICAL_HEIGHT = 500;
        LOGICAL_WIDTH = LOGICAL_HEIGHT * ratio;
    } else { // Portrait
        LOGICAL_WIDTH = 400;
        LOGICAL_HEIGHT = LOGICAL_WIDTH / ratio;
    }
}
window.addEventListener('resize', resize);
resize();

let profile = loadProfile("Pilot"); 

function loadProfile(name) {
    try {
        let saved = localStorage.getItem('bm_profile_' + name);
        if (saved) return JSON.parse(saved);
    } catch(e) {}
    return { name, score: 0, coins: 0, gems: 0, up: { power: 1, speed: 1, friction: 1, bounce: 1 } };
}

function saveProfile() {
    if (!profile.name) return;
    localStorage.setItem('bm_profile_' + profile.name, JSON.stringify(profile));
    updateLeaderboardGlobal();
}

function updateLeaderboardGlobal() {
    try {
        let lb = JSON.parse(localStorage.getItem('bm_leaderboard')) || [];
        lb = lb.filter(p => p.name !== profile.name); 
        lb.push({ name: profile.name, score: profile.score });
        lb.sort((a,b) => b.score - a.score);
        localStorage.setItem('bm_leaderboard', JSON.stringify(lb.slice(0, 5)));
    } catch(e) {}
}

function getLeaderboard() {
    return JSON.parse(localStorage.getItem('bm_leaderboard')) || [];
}

const U_COST = (lvl) => Math.floor(50 * Math.pow(1.5, lvl - 1));

function updateShopUI() {
    document.getElementById('start-coins-val').innerText = profile.coins;
    document.getElementById('start-gems-val').innerText = profile.gems;
    
    ['power', 'speed', 'friction', 'bounce'].forEach(type => {
        const lvl = profile.up[type];
        const cost = U_COST(lvl);
        document.getElementById(`lvl-${type}`).innerText = lvl;
        document.getElementById(`cost-${type}`).innerText = cost;
        
        const btn = document.querySelector(`.upgrade-btn[data-type="${type}"]`);
        if (profile.coins >= cost) {
            btn.removeAttribute('disabled');
        } else {
            btn.setAttribute('disabled', 'true');
        }
    });
}

document.querySelectorAll('.upgrade-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
        const type = e.currentTarget.getAttribute('data-type');
        const cost = U_COST(profile.up[type]);
        if (profile.coins >= cost) {
            profile.coins -= cost;
            profile.up[type]++;
            saveProfile();
            updateShopUI();
        }
    });
});

let penguin = null;
let bear = null;
let elements = [];
let particles = [];

class Penguin {
    constructor() {
        this.reset();
        this.width = 60;
        this.height = 60;
        this.history = [];
    }
    reset() {
        this.x = 100;
        this.y = LOGICAL_HEIGHT - GROUND_Y_OFFSET - 450; // Dropping from higher in the sky
        this.vx = 0;
        this.vy = 0;
        this.isHit = false;
        this.isSlamming = false;
        this.isFalling = false;
        this.angle = 0;
        this.history = [];
    }
    update() {
        if (gameState === STATE.GAMEOVER) {
            this.danceTime = (this.danceTime || 0) + 1;
            audioManager.dance();
            return;
        }

        if (gameState === STATE.FLYING) {
            if (this.vx > 15 || this.vy > 10 || this.vy < -10) audioManager.fastFly();
            this.history.push({x: this.x, y: this.y});
            if (this.history.length > 20) this.history.shift(); // Keep last 20 positions for trail
        }
        if (gameState === STATE.READY && this.isFalling) {
            this.vy += 0.2; 
            this.y += this.vy;
            if (this.y > LOGICAL_HEIGHT - GROUND_Y_OFFSET - this.height/2) {
                this.y = LOGICAL_HEIGHT - GROUND_Y_OFFSET - this.height/2;
                gameOver();
            }
        } else if (gameState === STATE.FLYING) {
            let grav = 0.22;
            this.vy += grav;
            
            let frictionDrag = 0.999;
            if (this.isSlamming) {
                this.vy += grav * 5; 
                this.vx *= frictionDrag;
            }

            this.x += this.vx;
            this.y += this.vy;
            
            // Replaced spinning with a true directional aerodynamic tilt
            let targetAngle = Math.atan2(this.vy, this.vx);
            // Angle interpolation for smooth turning
            let diff = targetAngle - this.angle;
            // Normalize diff to -PI to PI
            while (diff < -Math.PI) diff += Math.PI * 2;
            while (diff > Math.PI) diff -= Math.PI * 2;
            this.angle += diff * 0.3;

            distance = Math.max(distance, Math.floor((this.x - 100) / 10));
            audioManager.updateTheme(distance);

            if (this.y > LOGICAL_HEIGHT - GROUND_Y_OFFSET - this.height/2) {
                this.y = LOGICAL_HEIGHT - GROUND_Y_OFFSET - this.height/2;
                
                // Active Snow Particle Slide Emitter
                if (this.vx > 2 && Math.random() < 0.6) {
                    audioManager.drag();
                    for(let i = 0; i < 3; i++) {
                        particles.push({
                            x: this.x + (Math.random() * 30 - 15),
                            y: this.y + this.height/2,
                            vx: (Math.random() - 0.5) * 3,
                            vy: (Math.random() * -3) - 1,
                            life: 1.0,
                            snow: true
                        });
                    }
                }
                
                if (this.vy > 10 && !this.isSlamming) {
                    this.vy = -this.vy * 0.3;
                    this.vx *= 0.9;
                } else {
                    let upgradeBonus = profile.up.friction * 0.005; 
                    let dynamicFriction;
                    
                    // High speed = extremely low friction (slides very far)
                    // Low speed = high friction (stops quickly)
                    if (this.vx > 15) {
                        dynamicFriction = 0.994 + upgradeBonus;
                    } else if (this.vx > 5) {
                        dynamicFriction = 0.97 + upgradeBonus;
                    } else {
                        dynamicFriction = 0.90 + upgradeBonus;
                    }
                    
                    dynamicFriction = Math.min(0.998, dynamicFriction);
                    this.vx *= dynamicFriction; 
                    
                    if (this.vx < 1) {
                        this.vx = 0;
                        this.vy = 0;
                        this.angle = 0; // Snap upright instantly for landing
                        gameOver();
                    }
                }
            }
        }
    }
    draw(ctx) {
        // Draw flight trail
        if (this.history.length > 2) {
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(this.history[0].x, this.history[0].y);
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            for (let i = 1; i < this.history.length; i++) {
                ctx.lineTo(this.history[i].x, this.history[i].y);
            }
            ctx.lineTo(this.x, this.y);
            
            ctx.lineWidth = this.width * 0.7;
            if (this.isSlamming || this.vx > 22) {
                ctx.strokeStyle = 'rgba(255, 200, 0, 0.4)';
                ctx.shadowColor = 'rgba(255, 100, 0, 0.8)';
            } else {
                ctx.strokeStyle = 'rgba(0, 255, 255, 0.3)';
                ctx.shadowColor = 'rgba(0, 150, 255, 0.8)';
            }
            ctx.shadowBlur = 20;
            ctx.stroke();
            
            ctx.lineWidth = this.width * 0.3;
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
            ctx.shadowBlur = 0;
            ctx.stroke();
            ctx.restore();
        }

        ctx.save();
        ctx.translate(this.x, this.y);

        let isCapybara = (this.x / 10) > 10000;
        if (isCapybara) {
            if (gameState === STATE.GAMEOVER) {
                let danceBounce = Math.abs(Math.sin(this.danceTime * 0.2)) * -20;
                let danceTilt = Math.sin(this.danceTime * 0.1) * 0.3;
                let armFlap = Math.sin(this.danceTime * 0.4) * 0.5;
                ctx.translate(0, danceBounce);
                ctx.rotate(danceTilt);
                ctx.fillStyle = '#9c6644'; ctx.beginPath(); ctx.roundRect(-25, -30, 50, 60, 20); ctx.fill();
                ctx.fillStyle = '#b07d62'; ctx.beginPath(); ctx.arc(0, 10, 18, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = '#5c3a21'; ctx.beginPath(); ctx.arc(-20, -25, 8, 0, Math.PI*2); ctx.fill(); ctx.beginPath(); ctx.arc(20, -25, 8, 0, Math.PI*2); ctx.fill();
                ctx.fillStyle = '#7a4e32'; ctx.beginPath(); ctx.ellipse(0, -5, 15, 10, 0, 0, Math.PI*2); ctx.fill();
                ctx.fillStyle = '#1c120c'; ctx.beginPath(); ctx.ellipse(-5, -8, 3, 4, 0, 0, Math.PI*2); ctx.fill(); ctx.beginPath(); ctx.ellipse(5, -8, 3, 4, 0, 0, Math.PI*2); ctx.fill();
                ctx.save(); ctx.translate(-25, 0); ctx.rotate(-armFlap - 0.5); ctx.fillStyle = '#6b462c'; ctx.beginPath(); ctx.ellipse(0, 10, 6, 12, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
                ctx.save(); ctx.translate(25, 0); ctx.rotate(armFlap + 0.5); ctx.fillStyle = '#4a301f'; ctx.beginPath(); ctx.ellipse(0, 10, 6, 12, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
                let footTap = (this.danceTime % 20 < 10) ? 0 : -10;
                ctx.fillStyle = '#5c3a21'; ctx.beginPath(); ctx.ellipse(-10, 30 + footTap, 10, 5, 0, 0, Math.PI*2); ctx.fill(); ctx.beginPath(); ctx.ellipse(12, 30, 10, 5, 0, 0, Math.PI*2); ctx.fill();
                ctx.strokeStyle = '#1c120c'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(-12, -15, 5, Math.PI*1.1, Math.PI*1.9); ctx.stroke(); ctx.beginPath(); ctx.arc(12, -15, 5, Math.PI*1.1, Math.PI*1.9); ctx.stroke();
            } else {
                ctx.save();
                ctx.rotate(this.angle);
                if (this.isHit) {
                    ctx.fillStyle = '#6b462c'; ctx.beginPath(); ctx.ellipse(-20, 8, 8, 4, 0, 0, Math.PI*2); ctx.fill();
                    ctx.fillStyle = '#9c6644'; ctx.beginPath(); ctx.roundRect(-25, -18, 50, 36, 18); ctx.fill();
                    ctx.fillStyle = '#5c3a21'; ctx.beginPath(); ctx.arc(-2, -18, 6, 0, Math.PI*2); ctx.fill(); ctx.beginPath(); ctx.arc(10, -18, 6, 0, Math.PI*2); ctx.fill();
                    ctx.fillStyle = '#7a4e32'; ctx.beginPath(); ctx.ellipse(25, -5, 12, 10, 0, 0, Math.PI*2); ctx.fill();
                    ctx.fillStyle = '#1c120c'; ctx.beginPath(); ctx.ellipse(32, -8, 4, 3, 0, 0, Math.PI*2); ctx.fill();
                    ctx.strokeStyle = '#1c120c'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(15, -12); ctx.lineTo(22, -12); ctx.stroke();
                    ctx.fillStyle = '#4a301f'; ctx.beginPath(); ctx.ellipse(0, 15, 10, 5, 0.2, 0, Math.PI*2); ctx.fill();
                } else {
                    ctx.fillStyle = '#9c6644'; ctx.beginPath(); ctx.roundRect(-25, -30, 50, 60, 20); ctx.fill();
                }
                ctx.restore();
            }
            if (this.isSlamming) {
                ctx.fillStyle = 'rgba(255,255,255,0.7)';
                ctx.beginPath(); ctx.moveTo(0, -this.height); ctx.lineTo(15, -this.height * 2.5); ctx.lineTo(-15, -this.height * 2.5); ctx.fill();
            }
            ctx.restore();
            return;
        }

        if (gameState === STATE.GAMEOVER) {
            // --- DANCING POSE ---
            let danceBounce = Math.abs(Math.sin(this.danceTime * 0.2)) * -20;
            let danceTilt = Math.sin(this.danceTime * 0.1) * 0.3;
            let flap = Math.sin(this.danceTime * 0.4) * 0.8;
            
            ctx.translate(0, danceBounce);
            ctx.rotate(danceTilt);

            // Main Body (Vertical)
            ctx.fillStyle = '#3c2b5c';
            ctx.beginPath(); ctx.roundRect(-22, -30, 44, 60, 22); ctx.fill();

            // Belly
            ctx.fillStyle = '#fdf0d5';
            ctx.beginPath(); ctx.arc(-2, 8, 18, 0, Math.PI * 2); ctx.fill();

            // Left Flipper (Background, flapping)
            ctx.save();
            ctx.translate(-18, -10);
            ctx.rotate(-flap - 1.0); // Raise arm
            ctx.fillStyle = '#1e1030';
            ctx.beginPath(); ctx.ellipse(0, 10, 6, 15, 0, 0, Math.PI * 2); ctx.fill();
            ctx.restore();

            // Right Flipper (Foreground, flapping)
            ctx.save();
            ctx.translate(18, -10); // Shoulder pivot
            ctx.rotate(flap + 1.0);
            ctx.fillStyle = '#22153b';
            ctx.beginPath(); ctx.ellipse(0, 10, 6, 15, 0, 0, Math.PI * 2); ctx.fill();
            ctx.restore();

            // Feet (Dance tapping)
            let footTap = (this.danceTime % 20 < 10) ? 0 : -10;
            ctx.fillStyle = '#f77f00';
            ctx.beginPath(); ctx.ellipse(-10, 30 + footTap, 10, 5, 0, 0, Math.PI*2); ctx.fill();
            ctx.beginPath(); ctx.ellipse(12, 30, 10, 5, 0, 0, Math.PI*2); ctx.fill();

            // Eyes (Happy)
            ctx.fillStyle = '#ffffff';
            ctx.beginPath(); ctx.arc(-16, -14, 11, 0, Math.PI*2); ctx.fill();
            ctx.beginPath(); ctx.arc(6, -16, 8, 0, Math.PI*2); ctx.fill();
            
            // Happy closed pupils (^ ^)
            ctx.strokeStyle = '#0b0c10';
            ctx.lineCap = 'round';
            ctx.lineWidth = 3;
            ctx.beginPath(); ctx.arc(-16, -12, 6, Math.PI*1.1, Math.PI*1.9); ctx.stroke();
            ctx.beginPath(); ctx.arc(6, -14, 5, Math.PI*1.1, Math.PI*1.9); ctx.stroke();

            // Beak (Open singing)
            ctx.fillStyle = '#f77f00';
            ctx.beginPath(); ctx.moveTo(-6, -12); ctx.lineTo(12, -8); ctx.lineTo(0, -2); ctx.fill();  
            ctx.fillStyle = '#780000'; // Inner mouth
            ctx.beginPath(); ctx.moveTo(-2, -10); ctx.lineTo(8, -7); ctx.lineTo(0, -3); ctx.fill();
            
        } else {
            // Tilt for flying physics
            ctx.save();
            ctx.rotate(this.angle);
            
            if (this.isHit) {
                // --- FLYING POSE (Aerodynamic, horizontal, determined) ---
            
            // Back Wing (Left-ish, slightly darker)
            ctx.fillStyle = '#22153b';
            ctx.beginPath(); ctx.ellipse(-5, -5, 14, 6, -0.2, 0, Math.PI*2); ctx.fill();

            // Feet (Trailing behind on the left)
            ctx.fillStyle = '#f77f00';
            ctx.beginPath(); ctx.ellipse(-25, -2, 8, 4, -0.1, 0, Math.PI*2); ctx.fill();
            ctx.beginPath(); ctx.ellipse(-24, 6, 8, 4, 0.1, 0, Math.PI*2); ctx.fill();

            // Main Body (Horizontal Pill)
            ctx.fillStyle = '#3c2b5c';
            ctx.beginPath(); ctx.roundRect(-25, -18, 50, 36, 18); ctx.fill();

            // Belly (Cream)
            ctx.fillStyle = '#fdf0d5';
            ctx.beginPath(); ctx.ellipse(0, 8, 18, 10, 0, 0, Math.PI * 2); ctx.fill();

            // Front Wing (Swept back tightly)
            ctx.fillStyle = '#1e1030';
            ctx.beginPath(); ctx.ellipse(-2, 4, 16, 5, -0.1, 0, Math.PI * 2); ctx.fill();

            // Beak (Pointing right, closed)
            ctx.fillStyle = '#f77f00';
            ctx.beginPath();
            ctx.moveTo(15, -5);
            ctx.lineTo(32, -2);
            ctx.lineTo(15, 5);
            ctx.fill();

            // Front Eye
            ctx.fillStyle = '#ffffff';
            ctx.beginPath(); ctx.arc(12, -8, 8, 0, Math.PI*2); ctx.fill();
            // Pupil
            ctx.fillStyle = '#0b0c10';
            ctx.beginPath(); ctx.arc(15, -8, 3, 0, Math.PI*2); ctx.fill();
            // Angry/Determined Eyelid
            ctx.fillStyle = '#3c2b5c';
            ctx.fillRect(4, -18, 16, 8); 

            // Back Eye (Smaller)
            ctx.fillStyle = '#ffffff';
            ctx.beginPath(); ctx.arc(3, -12, 5, 0, Math.PI*2); ctx.fill();
            ctx.fillStyle = '#0b0c10';
            ctx.beginPath(); ctx.arc(4, -12, 1.5, 0, Math.PI*2); ctx.fill();
            ctx.fillStyle = '#3c2b5c';
            ctx.fillRect(-2, -18, 10, 6);

        } else {
            // --- FALLING/STANDING POSE ---
            ctx.fillStyle = '#3c2b5c';
            ctx.beginPath();
            ctx.roundRect(-22, -30, 44, 60, 22);
            ctx.fill();

            ctx.fillStyle = '#fdf0d5';
            ctx.beginPath();
            ctx.arc(-2, 8, 18, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#22153b';
            ctx.beginPath();
            ctx.ellipse(18, 5, 7, 20, -0.2, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#f77f00';
            ctx.beginPath(); ctx.ellipse(-10, 30, 10, 5, 0, 0, Math.PI*2); ctx.fill();
            ctx.beginPath(); ctx.ellipse(12, 30, 10, 5, 0, 0, Math.PI*2); ctx.fill();

            ctx.fillStyle = '#ffffff';
            ctx.beginPath(); ctx.arc(-16, -14, 11, 0, Math.PI*2); ctx.fill();
            ctx.beginPath(); ctx.arc(6, -16, 8, 0, Math.PI*2); ctx.fill();

            ctx.fillStyle = '#f77f00';
            ctx.beginPath();
            ctx.moveTo(-6, -12);
            ctx.lineTo(12, -8);
            ctx.lineTo(-4, -4);
            ctx.fill();

            ctx.fillStyle = '#0b0c10';
            ctx.beginPath(); ctx.arc(-13, -14, 3, 0, Math.PI*2); ctx.fill();
            ctx.beginPath(); ctx.arc(8, -15, 2.5, 0, Math.PI*2); ctx.fill();
            
            // --- Telescope (while waiting on cliff) ---
            if (!this.isFalling && (gameState === STATE.START || gameState === STATE.READY)) {
                ctx.save();
                ctx.translate(12, -14); // Next to right eye
                
                // Telescope Body (Purple)
                ctx.fillStyle = '#5c357a';
                ctx.fillRect(0, -6, 25, 12);
                // Lens edge (Orange)
                ctx.fillStyle = '#f77f00';
                ctx.fillRect(25, -8, 10, 16);
                
                // Hand holding it
                ctx.fillStyle = '#fdf0d5';
                ctx.beginPath(); ctx.arc(10, 5, 5, 0, Math.PI*2); ctx.fill();
                
                ctx.restore();
            }
        }

        // Restore rotation
        ctx.restore();
        }
        
        // --- 8. Slamming Impact Visuals ---
        if (this.isSlamming) {
            ctx.fillStyle = 'rgba(255,255,255,0.7)';
            ctx.beginPath();
            ctx.moveTo(0, -this.height);
            ctx.lineTo(15, -this.height * 2.5);
            ctx.lineTo(-15, -this.height * 2.5);
            ctx.fill();
        }

        ctx.restore(); // Restore global translate
    }
}

class Bear {
    constructor() {
        this.x = 80; 
        this.y = LOGICAL_HEIGHT - GROUND_Y_OFFSET - 90; 
        this.width = 80;
        this.height = 80;
        this.isSwinging = false;
        this.swingProgress = 0;
        // Bat pointing backwards and up
        this.batAngle = -Math.PI / 6; 
        this.handX = 0;
        this.handY = 10;
    }
    swing() {
        if (!this.isSwinging) {
            this.isSwinging = true;
            this.swingProgress = 0;
        }
    }
    update() {
        if (this.isSwinging) {
            this.swingProgress += 1/15; // 15 frames for smoother visual 
            if (this.swingProgress >= 1) {
                this.swingProgress = 1;
                this.isSwinging = false;
            }
            
            // True 2D Baseball Kinematics
            let swing = this.swingProgress;
            if (swing < 0.5) {
                // Swing Forward
                let p = swing * 2; 
                p = 1 - Math.pow(1 - p, 2); // quadratic ease out
                this.handX = 0 + p * 35; // Hands push forward to hit
                this.handY = 10 - p * 10; // Hands raise slightly
                this.batAngle = -Math.PI/6 + p * (Math.PI/2 + Math.PI/6); // sweeps to 90 deg directly right
            } else {
                // Follow Through
                let p = (swing - 0.5) * 2;
                p = Math.pow(p, 2); // ease in
                this.handX = 35 - p * 50;  // Hands pull all the way back across waist
                this.handY = 0 + p * 15;   
                this.batAngle = Math.PI/2 + p * (Math.PI*0.6); // Follows through point down-right
            }

            if (!penguin.isHit && gameState === STATE.READY && penguin.y > -200) {
                // Check physics collision between Bat Line and Penguin Circle
                let pivotX = this.x + this.handX;
                let pivotY = this.y + this.handY;
                
                let Ax = pivotX + 30 * Math.sin(this.batAngle);
                let Ay = pivotY - 30 * Math.cos(this.batAngle);
                let Bx = pivotX + 90 * Math.sin(this.batAngle);
                let By = pivotY - 90 * Math.cos(this.batAngle);
                
                let Px = penguin.x;
                let Py = penguin.y;
                
                let ABx = Bx - Ax;
                let ABy = By - Ay;
                let APx = Px - Ax;
                let APy = Py - Ay;
                
                let t = (APx * ABx + APy * ABy) / (ABx * ABx + ABy * ABy);
                t = Math.max(0, Math.min(1, t)); // Clamp to bat segment
                
                let Cx = Ax + t * ABx;
                let Cy = Ay + t * ABy;
                
                let dist = Math.hypot(Px - Cx, Py - Cy);
                if (dist < 38) { // Hit confirmed! (30 radius + 8 bat width)
                    penguin.isHit = true;
                    audioManager.hit();
                    gameState = STATE.FLYING;
                    
                    let powerMult = 1 + (profile.up.power * 0.1); 
                    let speedMult = 1 + (profile.up.speed * 0.1);
                    
                    // Sweet spot multiplier: t=0.75 is the best spot
                    let sweetness = 1 - Math.abs(t - 0.75) * 1.5;
                    sweetness = Math.max(0.3, sweetness); 
                    
                    // Directional offset based on hit height relative to bat
                    let hitDy = Py - Cy; // + => bat hit TOP of penguin. - => bat hit BOTTOM.
                    let angleMod = hitDy * 0.4; 
                    
                    // Launch!
                    penguin.vx = (8 + sweetness * 18) * speedMult;
                    penguin.vy = (-8 - sweetness * 12 + angleMod) * powerMult;
                    
                    // Minimum launch to prevent instantly drilling floor
                    if (penguin.vy > -3) penguin.vy = -3;
                    
                    // Starter Pack Elements (Pushed outward to account for massive Walrus size)
                    elements.push(new Element(penguin.x + 450, LOGICAL_HEIGHT - GROUND_Y_OFFSET - 50, 'seal'));
                    elements.push(new Element(penguin.x + 750, LOGICAL_HEIGHT - GROUND_Y_OFFSET - 60, 'coin'));
                    elements.push(new Element(penguin.x + 1050, LOGICAL_HEIGHT - GROUND_Y_OFFSET - 50, 'seal'));
                    elements.push(new Element(penguin.x + 1350, LOGICAL_HEIGHT - GROUND_Y_OFFSET - 80, 'coin'));
                    elements.push(new Element(penguin.x + 1700, LOGICAL_HEIGHT - GROUND_Y_OFFSET - 50, 'seal'));
                }
            }
        }
    }
    draw(ctx) {
        ctx.save();
        ctx.translate(this.x, this.y);
        
        // --- Giant Ice Cliff Behind Bear ---
        ctx.fillStyle = '#90e0ef';
        ctx.beginPath();
        ctx.moveTo(-160, 90);      // ground base left
        ctx.lineTo(-40, -320);     // back wall top left
        ctx.lineTo(140, -320);     // overhang top right
        ctx.lineTo(140, -270);     // lip bottom right
        ctx.lineTo(50, -270);      // lip bottom left
        ctx.lineTo(80, 90);        // ground base right
        ctx.fill();
        
        ctx.fillStyle = '#48cae4'; // shadow dimension side
        ctx.beginPath();          
        ctx.moveTo(20, 90);
        ctx.lineTo(-10, -270);
        ctx.lineTo(50, -270);
        ctx.lineTo(80, 90);
        ctx.fill();
        
        ctx.fillStyle = '#ffffff'; // snow cap (penguin stands exactly at local Y: -330!)
        ctx.beginPath();
        ctx.roundRect(-50, -330, 200, 15, 8);
        ctx.fill();
        
        // Adjust bear body center
        ctx.translate(0, 15); 

        // Legs
        ctx.fillStyle = '#f8f9fa';
        ctx.beginPath(); ctx.roundRect(-15, 20, 16, 35, 8); ctx.fill();  
        ctx.beginPath(); ctx.roundRect(15, 20, 16, 35, 8); ctx.fill();

        // Back Arm (drawn behind body)
        ctx.save();
        ctx.translate(-5, -5); // Left shoulder
        let backDx = this.handX - (-5);
        let backDy = this.handY - (-5);
        ctx.rotate(Math.atan2(backDy, backDx) - Math.PI/2);
        ctx.fillStyle = '#fdf0d5';
        let backLen = Math.max(16, Math.hypot(backDx, backDy));
        ctx.beginPath(); ctx.roundRect(-8, 0, 16, backLen, 8); ctx.fill();
        ctx.restore();

        // Red Varsity Jacket Body
        ctx.fillStyle = '#c1121f';
        ctx.beginPath(); ctx.roundRect(-30, -20, 65, 50, 15); ctx.fill();
        
        // Jacket Trim
        ctx.fillStyle = '#fdf0d5';
        ctx.fillRect(-28, 20, 61, 10); 
        
        // Native Vector Bear Head
        ctx.save();
        ctx.translate(2, -38);
        
        // Ears
        ctx.fillStyle = '#f8f9fa';
        ctx.beginPath(); ctx.arc(-20, -15, 10, 0, Math.PI*2); ctx.fill();
        ctx.beginPath(); ctx.arc(20, -15, 10, 0, Math.PI*2); ctx.fill();
        // Inner ears
        ctx.fillStyle = '#e9ecef';
        ctx.beginPath(); ctx.arc(-20, -15, 5, 0, Math.PI*2); ctx.fill();
        ctx.beginPath(); ctx.arc(20, -15, 5, 0, Math.PI*2); ctx.fill();

        // Main Head
        ctx.fillStyle = '#f8f9fa';
        ctx.beginPath(); ctx.ellipse(0, 0, 32, 28, 0, 0, Math.PI*2); ctx.fill();

        // Snout
        ctx.fillStyle = '#e9ecef';
        ctx.beginPath(); ctx.ellipse(0, 8, 18, 12, 0, 0, Math.PI*2); ctx.fill();
        
        // Nose
        ctx.fillStyle = '#212529';
        ctx.beginPath(); ctx.ellipse(0, 3, 7, 5, 0, 0, Math.PI*2); ctx.fill();
        
        // Eyes
        ctx.fillStyle = '#212529';
        ctx.beginPath(); ctx.arc(-12, -5, 3, 0, Math.PI*2); ctx.fill();
        ctx.beginPath(); ctx.arc(12, -5, 3, 0, Math.PI*2); ctx.fill();
        
        // Angry Eyebrows
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#212529';
        ctx.beginPath(); ctx.moveTo(-20, -12); ctx.lineTo(-8, -8); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(20, -12); ctx.lineTo(8, -8); ctx.stroke();
        ctx.restore();
        
        // --- Bat and Hands ---
        ctx.save();
        ctx.translate(this.handX, this.handY); 
        ctx.rotate(this.batAngle);
        
        // Wooden Bat
        ctx.fillStyle = '#8b5a2b'; 
        ctx.beginPath(); ctx.roundRect(-8, -80, 16, 100, 8); ctx.fill();
        
        // Red Handle Wrap
        ctx.fillStyle = '#c1121f';
        ctx.fillRect(-9, -15, 18, 25);
        ctx.restore();

        // Front Arm (drawn over body and bat base)
        ctx.save();
        ctx.translate(15, -5); // Right shoulder
        let frontDx = this.handX - 15;
        let frontDy = this.handY - (-5);
        ctx.rotate(Math.atan2(frontDy, frontDx) - Math.PI/2);
        
        ctx.fillStyle = '#fdf0d5'; 
        ctx.beginPath();
        let frontLen = Math.max(20, Math.hypot(frontDx, frontDy));
        ctx.roundRect(-12, 0, 24, frontLen, 8);
        ctx.fill();
        
        ctx.fillStyle = '#780000'; // Sleeve Patch
        ctx.beginPath(); ctx.arc(0, 10, 8, 0, Math.PI*2); ctx.fill();
        ctx.restore();

        // Paw connecting the hands on bat
        ctx.fillStyle = '#f8f9fa';
        ctx.beginPath();
        ctx.arc(this.handX, this.handY, 10, 0, Math.PI*2);
        ctx.fill();

        ctx.restore();
    }
}

class Element {
    constructor(x, y, type) {
        this.x = x;
        this.y = y;
        this.type = type; 
        
        // Increased hitbox radius globally
        if (type === 'seal') { 
            this.icon = ''; 
            this.r = 90; 
            this.pose = ['prone', 'supine', 'sitting'][Math.floor(Math.random() * 3)];
        } // Giant Walrus
        if (type === 'coin') { this.icon = '🐾'; this.r = 12; } // Small coin
        if (type === 'gem')  { this.icon = '💎'; this.r = 15; }
        if (type === 'tree') { this.icon = '🌲'; this.r = 45; }
        if (type === 'ice')  { this.icon = '🧊'; this.r = 45; }
        
        this.active = true;
        this.isHit = false;
    }
    draw(ctx) {
        if (!this.active) return;
        ctx.save();
        ctx.translate(this.x, this.y);
        
        if (this.type === 'coin') {
            ctx.fillStyle = '#ffca3a';
            ctx.beginPath();
            ctx.arc(0, 0, this.r * 1.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#fb8500';
            ctx.lineWidth = Math.max(2, this.r * 0.2); // Proportional border
            ctx.stroke();
            
            ctx.font = (this.r * 1.4) + 'px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(this.icon, 0, 1);
        } else if (this.type === 'seal') {
            let isDesert = (this.x / 10) > 5000;
            if (isDesert) {
                // Draw Desert Camel
                ctx.save();
                ctx.translate(0, 60); // Sink into sand
                
                // Body
                ctx.fillStyle = '#d4a373';
                ctx.beginPath(); ctx.ellipse(0, 0, 90, 45, 0, 0, Math.PI*2); ctx.fill();
                
                // Humps
                ctx.beginPath(); ctx.arc(-30, -30, 35, Math.PI, 0); ctx.fill();
                ctx.beginPath(); ctx.arc(30, -30, 35, Math.PI, 0); ctx.fill();
                
                // Neck & Head
                ctx.save();
                if (this.isHit) {
                    ctx.translate(5, -15); // Startled head twitch backwards
                }
                ctx.beginPath();
                ctx.moveTo(-70, 20); ctx.lineTo(-110, -45); ctx.lineTo(-80, -55); ctx.lineTo(-40, 0);
                ctx.fill();
                
                // Head
                ctx.beginPath(); ctx.ellipse(-100, -50, 25, 18, -0.2, 0, Math.PI*2); ctx.fill();
                
                if (this.isHit) {
                    // Shocked Eyes
                    ctx.fillStyle = '#ffffff';
                    ctx.beginPath(); ctx.arc(-105, -55, 6, 0, Math.PI*2); ctx.fill();
                    ctx.fillStyle = '#0b0c10';
                    ctx.beginPath(); ctx.arc(-105, -55, 2, 0, Math.PI*2); ctx.fill();
                    // Shocked Mouth
                    ctx.fillStyle = '#0b0c10';
                    ctx.beginPath(); ctx.ellipse(-120, -45, 8, 4, 0, 0, Math.PI*2); ctx.fill();
                } else {
                    // Sleeping Eye
                    ctx.strokeStyle = '#0b0c10'; ctx.lineWidth = 3;
                    ctx.beginPath(); ctx.arc(-100, -55, 6, 0, Math.PI); ctx.stroke();
                }
                ctx.restore();
                ctx.restore();
            } else {
                // Draw Custom Giant Purple Walrus
                ctx.save();
                ctx.translate(0, 65); // Sinks the massive 70-tall body fully into the snow ground baseline
                
                if (this.pose === 'sitting') {
                    // Body (vertical)
                    ctx.fillStyle = '#8250a6'; 
                    ctx.beginPath(); ctx.ellipse(0, -20, 70, 90, 0, Math.PI, Math.PI * 2); ctx.fill();
                    
                    // Front flippers
                    ctx.fillStyle = '#5c357a';
                    ctx.beginPath(); ctx.ellipse(-50, -30, 15, 30, -0.5, 0, Math.PI*2); ctx.fill();
                    ctx.beginPath(); ctx.ellipse(50, -30, 15, 30, 0.5, 0, Math.PI*2); ctx.fill();

                    // Head
                    ctx.save();
                    if (this.isHit) {
                        ctx.translate(0, -30); // Head bounces up
                    }
                    
                    ctx.fillStyle = '#8250a6'; 
                    ctx.beginPath(); ctx.arc(0, -90, 40, 0, Math.PI*2); ctx.fill();
                    
                    // Muzzle/cheeks
                    ctx.fillStyle = '#9b6bbf';
                    ctx.beginPath(); ctx.arc(-12, -80, 12, 0, Math.PI*2); ctx.fill();
                    ctx.beginPath(); ctx.arc(12, -80, 12, 0, Math.PI*2); ctx.fill();
                    
                    // Nose
                    ctx.fillStyle = '#0b0c10'; 
                    ctx.beginPath(); ctx.ellipse(0, -85, 10, 6, 0, 0, Math.PI*2); ctx.fill();
                    
                    // Tusks
                    ctx.fillStyle = '#ffffff'; 
                    ctx.beginPath(); ctx.roundRect(-15, -75, 6, 25, 3); ctx.fill();
                    ctx.beginPath(); ctx.roundRect(9, -75, 6, 25, 3); ctx.fill();

                    if (this.isHit) {
                        ctx.fillStyle = '#ffffff';
                        ctx.beginPath(); ctx.arc(-15, -105, 10, 0, Math.PI*2); ctx.fill();
                        ctx.beginPath(); ctx.arc(15, -105, 10, 0, Math.PI*2); ctx.fill();
                        ctx.fillStyle = '#0b0c10';
                        ctx.beginPath(); ctx.arc(-15, -105, 3, 0, Math.PI*2); ctx.fill();
                        ctx.beginPath(); ctx.arc(15, -105, 3, 0, Math.PI*2); ctx.fill();
                        ctx.fillStyle = '#0b0c10';
                        ctx.beginPath(); ctx.ellipse(0, -65, 8, 12, 0, 0, Math.PI*2); ctx.fill();
                    } else {
                        ctx.strokeStyle = '#0b0c10'; ctx.lineWidth = 4; ctx.lineCap = 'round';
                        ctx.beginPath(); ctx.arc(-15, -100, 8, Math.PI*1.1, Math.PI*1.9); ctx.stroke();
                        ctx.beginPath(); ctx.arc(15, -100, 8, Math.PI*1.1, Math.PI*1.9); ctx.stroke();
                        ctx.fillStyle = '#c1121f'; 
                        ctx.beginPath(); ctx.arc(0, -70, 6, 0, Math.PI*2); ctx.fill();
                    }
                    ctx.restore();
                    
                } else {
                    // Prone or Supine
                    ctx.fillStyle = '#8250a6';
                    ctx.beginPath();
                    
                    if (this.pose === 'supine' && this.isHit) {
                        // Belly bounce up
                        ctx.ellipse(0, -20, 100, 90, 0, Math.PI, Math.PI * 2); 
                        ctx.fill();
                    } else {
                        ctx.ellipse(0, 0, 110, 70, 0, Math.PI, Math.PI * 2); 
                        ctx.fill();
                    }

                    if (this.pose === 'supine') {
                        ctx.fillStyle = '#9b6bbf';
                        ctx.beginPath();
                        if (this.isHit) {
                            ctx.ellipse(0, -40, 70, 60, 0, Math.PI, Math.PI * 2); 
                        } else {
                            ctx.ellipse(0, -10, 80, 40, 0, Math.PI, Math.PI * 2); 
                        }
                        ctx.fill();
                        ctx.fillStyle = '#8250a6';
                    }

                    // Tail flipper
                    ctx.save();
                    if (this.pose === 'prone' && this.isHit) {
                        ctx.translate(-20, -40); // Tail spikes up 
                        ctx.rotate(-0.3);
                    }
                    ctx.beginPath();
                    ctx.ellipse(105, -10, 20, 10, -0.5, 0, Math.PI*2);
                    ctx.ellipse(115, -3, 15, 8, 0.5, 0, Math.PI*2);
                    ctx.fill();
                    ctx.restore();

                    // Front flipper
                    ctx.fillStyle = '#5c357a';
                    ctx.beginPath(); 
                    if (this.pose === 'supine') {
                        ctx.ellipse(20, -45, 18, 40, -0.2, 0, Math.PI*2); 
                    } else {
                        ctx.ellipse(20, -25, 18, 45, 0.5, 0, Math.PI*2); 
                    }
                    ctx.fill();

                    // Head/face area
                    ctx.save();
                    if (this.pose === 'supine') {
                        ctx.translate(-10, 10); // Head laying back
                        ctx.rotate(-0.2);
                    }
                    if (this.pose === 'prone' && this.isHit) {
                        ctx.translate(5, -10); // Startled head twitch backwards
                    }

                    ctx.fillStyle = '#8250a6'; 
                    ctx.beginPath(); ctx.arc(-80, -20, 30, 0, Math.PI*2); ctx.fill();

                    // Muzzle
                    ctx.fillStyle = '#9b6bbf';
                    ctx.beginPath(); ctx.arc(-92, -8, 10, 0, Math.PI*2); ctx.fill();
                    ctx.beginPath(); ctx.arc(-75, -8, 10, 0, Math.PI*2); ctx.fill();
                    
                    // Nose
                    ctx.fillStyle = '#0b0c10'; 
                    ctx.beginPath(); ctx.ellipse(-83.5, -12, 8, 5, 0, 0, Math.PI*2); ctx.fill();

                    // Tusks
                    ctx.fillStyle = '#ffffff'; 
                    if (this.pose === 'supine') {
                        ctx.beginPath(); ctx.roundRect(-95, -15, 6, 22, 1); ctx.fill();
                        ctx.beginPath(); ctx.roundRect(-78, -15, 6, 22, 1); ctx.fill();
                    } else {
                        ctx.beginPath(); ctx.roundRect(-95, -5, 6, 22, 3); ctx.fill();
                        ctx.beginPath(); ctx.roundRect(-78, -5, 6, 22, 3); ctx.fill();
                    }

                    if (this.isHit) {
                        ctx.fillStyle = '#ffffff';
                        ctx.beginPath(); ctx.arc(-95, -28, 9, 0, Math.PI*2); ctx.fill();
                        ctx.beginPath(); ctx.arc(-72, -28, 9, 0, Math.PI*2); ctx.fill();
                        ctx.fillStyle = '#0b0c10';
                        ctx.beginPath(); ctx.arc(-95, -28, 2, 0, Math.PI*2); ctx.fill();
                        ctx.beginPath(); ctx.arc(-72, -28, 2, 0, Math.PI*2); ctx.fill();
                        ctx.fillStyle = '#0b0c10';
                        ctx.beginPath(); ctx.ellipse(-83.5, 0, 7, 12, 0, 0, Math.PI*2); ctx.fill();
                        ctx.fillStyle = '#c1121f';
                        ctx.beginPath(); ctx.ellipse(-83.5, 5, 4, 4, 0, 0, Math.PI*2); ctx.fill();
                    } else {
                        ctx.strokeStyle = '#0b0c10';
                        ctx.lineWidth = 4; ctx.lineCap = 'round';
                        ctx.beginPath(); ctx.arc(-95, -25, 6, Math.PI*1.1, Math.PI*1.9); ctx.stroke();
                        ctx.beginPath(); ctx.arc(-72, -25, 6, Math.PI*1.1, Math.PI*1.9); ctx.stroke();
                        ctx.fillStyle = '#c1121f'; 
                        ctx.beginPath(); ctx.arc(-83.5, 3, 5, 0, Math.PI*2); ctx.fill();
                    }
                    ctx.restore();

                    // Purple spots
                    if (this.pose === 'prone') {
                        ctx.fillStyle = '#5c357a';
                        ctx.beginPath(); ctx.arc(10, -50, 12, 0, Math.PI*2); ctx.fill();
                        ctx.beginPath(); ctx.arc(-30, -45, 8, 0, Math.PI*2); ctx.fill();
                        ctx.beginPath(); ctx.arc(40, -40, 14, 0, Math.PI*2); ctx.fill();
                        ctx.beginPath(); ctx.arc(65, -25, 10, 0, Math.PI*2); ctx.fill();
                        ctx.beginPath(); ctx.arc(85, -45, 7, 0, Math.PI*2); ctx.fill();
                    }
                }
                ctx.restore();
            }
        } else {
            let isDesert = (this.x / 10) > 5000;
            if (this.type === 'tree' && isDesert) {
                // Cactus
                ctx.fillStyle = '#2d6a4f';
                ctx.beginPath(); ctx.roundRect(-10, -80, 20, 80, 10); ctx.fill(); // Trunk
                ctx.beginPath(); ctx.roundRect(-30, -50, 20, 10, 5); ctx.fill(); // Left branch
                ctx.beginPath(); ctx.roundRect(-30, -60, 10, 20, 5); ctx.fill(); 
                ctx.beginPath(); ctx.roundRect(10, -40, 20, 10, 5); ctx.fill();  // Right branch
                ctx.beginPath(); ctx.roundRect(20, -55, 10, 25, 5); ctx.fill();  
                
                ctx.fillStyle = '#081c15'; // Needles
                ctx.fillRect(0, -70, 2, 2); ctx.fillRect(-5, -30, 2, 2); ctx.fillRect(5, -50, 2, 2);
                ctx.fillRect(-35, -55, 2, 2); ctx.fillRect(25, -45, 2, 2); ctx.fillRect(-15, -45, 2, 2);
            } else if (this.type === 'ice' && isDesert) {
                // Tumbleweed
                ctx.strokeStyle = '#a68a64'; ctx.lineWidth = 2;
                ctx.beginPath();
                for(let i=0; i<15; i++) {
                    ctx.ellipse((Math.sin(this.x*i)-0.5)*10, (Math.cos(this.y*i)-0.5)*10, 20+Math.abs(Math.sin(i))*15, 20+Math.abs(Math.cos(i))*15, Math.sin(i)*Math.PI, 0, Math.PI*2);
                }
                ctx.stroke();
            } else {
                ctx.font = (this.r * 2) + 'px sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(this.icon, 0, 0);
            }
        }
        ctx.restore();
    }
}

function initGame() {
    penguin = new Penguin();
    bear = new Bear();
    elements = [];
    particles = [];
    distance = 0;
    runCoins = 0;
    runGems = 0;
    currentZoom = 1.0;
    currentCamY = 0;
    lastSpawnX = 0;
    updateHUD();
}

function update() {
    let targetZoom = 1.0;
    let targetCamY = 0;
    
    // Evaluate unconditionally to naturally frame the dropping penguin
    let pTop = penguin.y - 250; 
    let gBottom = LOGICAL_HEIGHT - GROUND_Y_OFFSET;
    let reqH = gBottom - pTop;
    
    // Height-based zoom out limit
    if (reqH > LOGICAL_HEIGHT) {
        targetZoom = LOGICAL_HEIGHT / reqH;
    }
    
    // Speed-based zoom out limit to prevent motion blur and nausea
    if (typeof penguin !== 'undefined' && (gameState === STATE.FLYING || gameState === STATE.GAMEOVER)) {
        let speedZoom = 1.0 - (penguin.vx * 0.010);
        if (speedZoom < targetZoom) {
            targetZoom = speedZoom;
        }
    }
    
    // Cap minimum zoom to prevent exposing unrendered screen edges
    if (targetZoom < 0.35) {
        targetZoom = 0.35; 
    }
    
    // Determine targetCamY based on the new computed targetZoom
    let visH = LOGICAL_HEIGHT / targetZoom;
    let visTop = gBottom - visH;
    if (pTop < visTop) {
        targetCamY = visTop - pTop; 
    }
    
    currentZoom += (targetZoom - currentZoom) * 0.05;
    currentCamY += (targetCamY - currentCamY) * 0.1;

    // Sub updates
    if (bear) bear.update();

    if (gameState === STATE.READY || gameState === STATE.FLYING || gameState === STATE.GAMEOVER) {
        penguin.update();
        if (gameState === STATE.FLYING) {
            spawnElements();
            checkCollisions();
        }
    }
    
    // Ensure objects are removed based on currently scaled perspective size
    let viewWidth = LOGICAL_WIDTH / currentZoom;
    elements = elements.filter(e => e.x > penguin.x - viewWidth - 500 && e.active);
}

function spawnElements() {
    // Objects spawn dynamically off-screen based on current zoom limit
    let currentViewWidth = LOGICAL_WIDTH / currentZoom;
    const spawnX = penguin.x + currentViewWidth + 100; 
    
    if (spawnX < lastSpawnX + 80) return; // Prevent dense overlapping
    
    // Increased base spawn rate twice over so wide screens don't feel empty
    if (Math.random() < 0.10 + (distance * 0.00002)) { 
        const rand = Math.random();
        
        if (rand < 0.20) { // Increased to 20% for massive walrus seal
            elements.push(new Element(spawnX, LOGICAL_HEIGHT - GROUND_Y_OFFSET - 50, 'seal'));
            lastSpawnX = spawnX + 220; // Block spawning until giant seal passes
        } else if (rand < 0.35) { // 15% Obstacles
            const obsType = Math.random() < 0.5 ? 'tree' : 'ice';
            elements.push(new Element(spawnX, LOGICAL_HEIGHT - GROUND_Y_OFFSET - 30, obsType));
            lastSpawnX = spawnX + 100;
        } else if (rand < 0.85) { // 50% Coins
            const hVar = Math.random() * (LOGICAL_HEIGHT / 1.5);
            const patY = LOGICAL_HEIGHT - GROUND_Y_OFFSET - 100 - hVar;
            
            const pType = Math.random();
            if (pType < 0.35) { // HEART PATTERN
                const heart = [
                    " 00 00 ",
                    "0000000",
                    "0000000",
                    " 00000 ",
                    "  000  ",
                    "   0   "
                ];
                for(let r=0; r<heart.length; r++) {
                    for(let c=0; c<heart[r].length; c++) {
                        if (heart[r][c] === '0') {
                            elements.push(new Element(spawnX + c*26, patY + r*26, 'coin'));
                        }
                    }
                }
                lastSpawnX = spawnX + 7*26;
            } else if (pType < 0.65) { // ARC PATTERN
                for(let i=0; i<6; i++) {
                    let yOff = -Math.sin((i/5)*Math.PI) * 60;
                    elements.push(new Element(spawnX + i*26, patY + yOff, 'coin'));
                }
                lastSpawnX = spawnX + 6*26;
            } else if (pType < 0.85) { // LINE PATTERN
                for(let i=0; i<6; i++) {
                    elements.push(new Element(spawnX + i*26, patY, 'coin'));
                }
                lastSpawnX = spawnX + 6*26;
            } else { // SINGLE COIN
                elements.push(new Element(spawnX, patY, 'coin'));
                lastSpawnX = spawnX;
            }
        } else { // 15% Gem
            const hVar = Math.random() * (LOGICAL_HEIGHT / 1.5);
            elements.push(new Element(spawnX, LOGICAL_HEIGHT - GROUND_Y_OFFSET - 100 - hVar, 'gem'));
            lastSpawnX = spawnX;
        }
    }
}

function checkCollisions() {
    let bounceMult = 1 + (profile.up.bounce * 0.15); 
    
    elements.forEach(el => {
        if (!el.active) return;
        const dist = Math.hypot(penguin.x - el.x, penguin.y - el.y);
        
        if (dist < (penguin.width/2 + el.r)) {
            if (el.type === 'seal') {
                if (!el.isHit) {
                    audioManager.bounce();
                    penguin.vy = -12 * bounceMult; 
                    penguin.vx += 4 * bounceMult; 
                    penguin.isSlamming = false;
                    el.isHit = true; 
                }
            } else if (el.type === 'tree' || el.type === 'ice') {
                audioManager.crash();
                penguin.vx *= 0.6; 
                penguin.vy = -5; 
                penguin.isSlamming = false;
                el.active = false;
            } else if (el.type === 'coin') {
                runCoins += 1;
                el.active = false;
                updateHUD();
            } else if (el.type === 'gem') {
                runGems += 1;
                el.active = false;
                updateHUD();
            }
        }
    });
}

function showScreen(screenEl) {
    Object.values(screens).forEach(s => s.classList.remove('active'));
    screenEl.classList.add('active');
}

function updateHUD() {
    document.getElementById('distance-val').innerText = distance;
    document.getElementById('best-val').innerText = profile.score;
    
    // Dynamic Gauge Calculation
    // Total bar length represents 105% of the maximum known distance (either all-time best or current record-breaking run)
    let maxKnown = Math.max(500, profile.score, distance);
    let barMax = maxKnown * 1.05; 
    
    let currentPct = Math.min(100, (distance / barMax) * 100);
    // Best score marker scales backwards smoothly when the current distance breaks the record and pushes barMax up!
    let bestPct = Math.min(100, (profile.score / barMax) * 100);
    
    document.getElementById('gauge-fill').style.width = `${currentPct}%`;
    document.getElementById('tooltip-current').style.left = `${currentPct}%`;
    document.getElementById('tooltip-best').style.left = `${bestPct}%`;

    document.getElementById('coins-val').innerText = runCoins;
    document.getElementById('gems-val').innerText = runGems;
}

function renderLeaderboard(elementId, data) {
    const ul = document.getElementById(elementId);
    if (!ul) return;
    ul.innerHTML = '';
    if (data.length === 0) {
        ul.innerHTML = `<li><span>No flights yet!</span></li>`;
    }
    data.forEach((entry, idx) => {
        const li = document.createElement('li');
        li.innerHTML = `<span>#${idx+1} ${entry.name}</span><span>${entry.score} ft</span>`;
        ul.appendChild(li);
    });
}

function renderUserOptions() {
    const data = getLeaderboard();
    const uniqueNames = [...new Set(data.map(entry => entry.name))];
    const datalist = document.getElementById('previous-users');
    if (datalist) {
        datalist.innerHTML = '';
        uniqueNames.forEach(name => {
            const option = document.createElement('option');
            option.value = name;
            datalist.appendChild(option);
        });
    }
}

function showResultsScreen() {
    document.getElementById('final-distance').innerText = distance;
    document.getElementById('earned-coins').innerText = runCoins;
    document.getElementById('earned-gems').innerText = runGems;
    
    profile.coins += runCoins;
    profile.gems += runGems;
    if (distance > profile.score) profile.score = distance;
    saveProfile();
    
    renderLeaderboard('leaderboard-list-end', getLeaderboard());
    showScreen(screens.gameOver);
}

function gameOver() {
    gameState = STATE.GAMEOVER;
    // Don't show results yet, let the user watch the dancing penguin
    hitInstruction.innerText = "TAP TO VIEW RESULTS";
    hitInstruction.style.display = 'block';
}

// Duplicate update function removed to prevent override and logic bugs

function drawBackground(camX) {
    let groundY = LOGICAL_HEIGHT - GROUND_Y_OFFSET;
    let logicalTop = groundY - (LOGICAL_HEIGHT / currentZoom) - currentCamY;
    
    let isLake = camX > 99000;
    let isDesert = !isLake && camX > 49000; // >= ~5000 distance
    
    let skyTop = -4000;
    let skyGradient = ctx.createLinearGradient(0, skyTop, 0, LOGICAL_HEIGHT);
    if (isLake) {
        skyGradient.addColorStop(0, '#023e8a'); 
        skyGradient.addColorStop(0.4, '#0077b6'); 
        skyGradient.addColorStop(0.7, '#0096c7'); 
        skyGradient.addColorStop(1, '#48cae4'); 
    } else if (isDesert) {
        skyGradient.addColorStop(0, '#000000'); // Deep space
        skyGradient.addColorStop(0.4, '#370617'); // Dark red space
        skyGradient.addColorStop(0.7, '#dc2f02'); // Orange sunset
        skyGradient.addColorStop(1, '#ffba08'); // Yellow horizon
    } else {
        skyGradient.addColorStop(0, '#000000'); // Deep space
        skyGradient.addColorStop(0.4, '#10002b'); // Night sky
        skyGradient.addColorStop(0.7, '#48cae4'); // Lower atmosphere
        skyGradient.addColorStop(1, '#ade8f4'); // Ground horizon
    }
    
    ctx.fillStyle = skyGradient;
    ctx.fillRect(camX - 500, skyTop, (LOGICAL_WIDTH / currentZoom) + 1500, LOGICAL_HEIGHT - skyTop + 500); 

    // Space Planets at High Altitude (Lowered threshold)
    if (logicalTop < -600) {
        ctx.save();
        let moonY = -1500; let moonX = camX + 150 - (penguin.x * 0.01);
        ctx.fillStyle = '#e0e1dd';
        ctx.beginPath(); ctx.arc(moonX, moonY, 120, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = '#adb5bd';
        ctx.beginPath(); ctx.arc(moonX-30, moonY-40, 20, 0, Math.PI*2); ctx.fill();
        ctx.beginPath(); ctx.arc(moonX+40, moonY+20, 30, 0, Math.PI*2); ctx.fill();
        
        let marsY = -2600; let marsX = camX + 400 - (penguin.x * 0.02);
        ctx.fillStyle = '#d62828';
        ctx.beginPath(); ctx.arc(marsX, marsY, 180, 0, Math.PI*2); ctx.fill();
        
        let satY = -3800; let satX = camX + 100 - (penguin.x * 0.015);
        ctx.fillStyle = '#ffb703';
        ctx.beginPath(); ctx.arc(satX, satY, 140, 0, Math.PI*2); ctx.fill();
        ctx.strokeStyle = 'rgba(251, 133, 0, 0.7)'; ctx.lineWidth = 25;
        ctx.beginPath(); ctx.ellipse(satX, satY, 280, 60, Math.PI/8, 0, Math.PI*2); ctx.stroke();
        ctx.restore();
    }

    if (logicalTop < -200) {
        ctx.fillStyle = `rgba(255,255,255, ${Math.min(1, (-logicalTop-200)/1000)})`;
        for(let i=0; i<50; i++) {
            let sx = camX - 200 + ((i * 123 + penguin.x * 0.05) % ((LOGICAL_WIDTH / currentZoom) + 1500));
            let sy = skyTop + (i * 387 % (-skyTop + LOGICAL_HEIGHT)); 
            ctx.beginPath(); ctx.arc(sx, sy, i%3 === 0 ? 4 : 2, 0, Math.PI*2); ctx.fill();
        }
    }
    
    // Mountains / Sand Dunes / Distant Trees
    if (isLake) ctx.fillStyle = '#2d6a4f';
    else if (isDesert) ctx.fillStyle = '#e76f51';
    else ctx.fillStyle = '#caf0f8';

    for(let i=0; i<5; i++) {
        let mx = camX - 200 + ((i * 400 - penguin.x * 0.15) % ((LOGICAL_WIDTH / currentZoom) + 1000));
        ctx.beginPath();
        ctx.arc(mx + 200, LOGICAL_HEIGHT - GROUND_Y_OFFSET + 80, 200, Math.PI, 0); 
        ctx.fill();
    }
    
    // Background Props
    for(let i=0; i<8; i++) {
        let bx = camX - 100 + ((i * 250 - penguin.x * 0.25) % ((LOGICAL_WIDTH / currentZoom) + 800));
        let by = LOGICAL_HEIGHT - GROUND_Y_OFFSET;
        
        ctx.save();
        ctx.translate(bx, by);
        if (i % 4 === 0) { 
            // Igloo (Snow) -> Pyramid (Desert) -> Small Dock (Lake)
            if (isLake) {
                ctx.fillStyle = '#5c4033'; // dock
                ctx.fillRect(-20, -10, 40, 10);
                ctx.fillRect(-15, -5, 5, 20); ctx.fillRect(10, -5, 5, 20);
            } else if (isDesert) {
                ctx.fillStyle = '#e9c46a';
                ctx.beginPath(); ctx.moveTo(-60, 0); ctx.lineTo(0, -60); ctx.lineTo(60, 0); ctx.fill();
                ctx.fillStyle = '#2a9d8f'; // background oasis palm
                ctx.fillRect(50, -20, 5, 20);
            } else {
                ctx.fillStyle = '#ade8f4';
                ctx.beginPath(); ctx.arc(0, 0, 50, Math.PI, 0); ctx.fill();
                ctx.fillStyle = '#90e0ef';
                ctx.beginPath(); ctx.arc(0, 0, 20, Math.PI, 0); ctx.fill();
            }
        } else { 
            // Trees (Snow) -> Dead Trees (Desert) -> Cattails (Lake)
            if (isLake) {
                ctx.fillStyle = '#52b788';
                ctx.fillRect(-2, -30, 4, 30); ctx.fillRect(10, -25, 4, 25);
                ctx.fillStyle = '#7f4f24';
                ctx.beginPath(); ctx.roundRect(-4, -25, 8, 15, 4); ctx.fill();
                ctx.beginPath(); ctx.roundRect(8, -20, 8, 12, 4); ctx.fill();
            } else if (isDesert) {
                ctx.strokeStyle = '#a68a64'; ctx.lineWidth = 4;
                ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -30); ctx.stroke();
                ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(-15, -30); ctx.stroke();
                ctx.beginPath(); ctx.moveTo(0, -15); ctx.lineTo(15, -25); ctx.stroke();
            } else {
                ctx.fillStyle = '#d4a373';
                ctx.fillRect(-6, -20, 12, 20); 
                ctx.fillStyle = '#2d6a4f';
                ctx.beginPath(); ctx.moveTo(-30, -20); ctx.lineTo(30, -20); ctx.lineTo(0, -70); ctx.fill();
                ctx.beginPath(); ctx.moveTo(-25, -45); ctx.lineTo(25, -45); ctx.lineTo(0, -95); ctx.fill();
            }
        }
        ctx.restore();
    }
}

function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    
    const scale = canvas.width / LOGICAL_WIDTH;
    ctx.scale(scale, scale);
    
    let camX = 0;
    if (gameState === STATE.FLYING || gameState === STATE.GAMEOVER) {
        camX = Math.max(0, penguin.x - 100);
    }
    ctx.translate(-camX, 0);

    const groundY = LOGICAL_HEIGHT - GROUND_Y_OFFSET;
    ctx.translate(camX, groundY);
    ctx.scale(currentZoom, currentZoom);
    ctx.translate(-camX, -groundY);
    
    ctx.translate(0, currentCamY);

    drawBackground(camX);

    let isLake = camX > 99000;
    let isDesert = !isLake && camX > 49000;
    
    let viewW = (LOGICAL_WIDTH / currentZoom) + 2000;

    // Ground
    if (isLake) ctx.fillStyle = '#00b4d8'; // Water
    else if (isDesert) ctx.fillStyle = '#e9c46a'; // Sand
    else ctx.fillStyle = '#f0f8ff'; // Snow
    ctx.fillRect(camX - 500, LOGICAL_HEIGHT - GROUND_Y_OFFSET, viewW, GROUND_Y_OFFSET + 500); 
    
    if (isLake) ctx.fillStyle = '#90e0ef'; // Water foam
    else if (isDesert) ctx.fillStyle = '#f4a261';
    else ctx.fillStyle = '#ffffff';
    ctx.fillRect(camX - 500, LOGICAL_HEIGHT - GROUND_Y_OFFSET, viewW, 20);
    
    if (isLake) ctx.fillStyle = '#0096c7';
    else if (isDesert) ctx.fillStyle = '#e76f51';
    else ctx.fillStyle = '#ade8f4';
    for (let i = 0; i < 25; i++) {
        let px = camX - 200 + ((i * 137 + camX * 0.1) % viewW);
        let py = LOGICAL_HEIGHT - GROUND_Y_OFFSET + 35 + (i * 27 % (GROUND_Y_OFFSET - 50));
        let pw = 30 + (i * 17 % 50);
        ctx.fillRect(px, py, pw, 8); 
    }
    
    // Start Ledge
    if (camX < 400) {
        ctx.fillStyle = '#90e0ef';
        ctx.fillRect(camX - 500, LOGICAL_HEIGHT - GROUND_Y_OFFSET - 90, 920 - camX, 100);
    }

    elements.forEach(el => el.draw(ctx));
    if (bear) bear.draw(ctx);
    if (penguin) penguin.draw(ctx);
    
    // Render Snow Particles
    particles.forEach((p, idx) => {
        p.x += p.vx;
        p.y += p.vy;
        p.life -= 0.05;
        if (p.life <= 0) {
            particles[idx] = null;
        } else {
            ctx.fillStyle = `rgba(255, 255, 255, ${p.life})`;
            ctx.beginPath(); ctx.arc(p.x, p.y, p.snow ? 4 : 2, 0, Math.PI*2); ctx.fill();
        }
    });
    particles = particles.filter(p => p !== null);
    
    ctx.restore();
}

let lastTime = 0;
function gameLoop(timestamp) {
    const time = timestamp || performance.now();
    if (!lastTime) lastTime = time;
    const elapsed = time - lastTime;
    
    if (elapsed >= 16) {
        lastTime = time;
        update();
        draw();
    }
    
    if (gameState !== STATE.START) {
        animationId = requestAnimationFrame(gameLoop);
    }
}

function handleInput() {
    if (gameState === STATE.START) return;
    if (gameState === STATE.READY) {
        if (!penguin.isFalling) {
            penguin.isFalling = true;
            audioManager.drop();
            penguin.vy = -3; // Dynamic hop up 
            penguin.vx = 0.5; // Slight forward tilt towards hit zone
            hitInstruction.innerText = "TAP TO SWAT!";
            return;
        }
        
        if (!bear.isSwinging && !penguin.isHit) {
            bear.swing();
            hitInstruction.style.display = 'none';
        }
    } else if (gameState === STATE.FLYING) {
        if (!penguin.isSlamming && penguin.y < LOGICAL_HEIGHT - GROUND_Y_OFFSET - 80) {
            penguin.isSlamming = true;
            penguin.vy = 12 + (profile.up.friction * 0.5); 
        }
    } else if (gameState === STATE.GAMEOVER) {
        if (!screens.gameOver.classList.contains('active')) {
            hitInstruction.style.display = 'none';
            showResultsScreen();
        }
    }
}

canvas.addEventListener('mousedown', handleInput);
canvas.addEventListener('touchstart', (e) => { 
    if (e.target === canvas) { e.preventDefault(); handleInput(); }
}, {passive: false});

window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && document.activeElement.tagName !== 'INPUT') {
        if (gameState !== STATE.START) e.preventDefault();
        handleInput();
    }
});

function startGame() {
    let name = usernameInput.value.trim() || "Pilot";
    profile = loadProfile(name);
    updateShopUI();
    
    initGame();
    gameState = STATE.READY;
    showScreen(screens.hud);
    hitInstruction.style.display = 'block';
    hitInstruction.innerText = "TAP TO START";
    audioManager.startBGM();
    if (!animationId) gameLoop();
}

btnStart.addEventListener('click', startGame);

btnRestart.addEventListener('click', () => {
    startGame();
});

btnHome.addEventListener('click', () => {
    gameState = STATE.START;
    usernameInput.value = profile.name;
    updateShopUI();
    renderUserOptions();
    showScreen(screens.start);
    audioManager.stopBGM();
    draw(); 
});

usernameInput.addEventListener('change', () => {
    let name = usernameInput.value.trim() || "Pilot";
    profile = loadProfile(name);
    updateShopUI();
});

// Boot render
usernameInput.value = profile.name;
initGame();
updateShopUI();
renderUserOptions();
setTimeout(draw, 100); 

// Blobby Volley - Game Logic
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = canvas.width;
const H = canvas.height;

// Game constants
const GRAVITY = 0.5;
const GROUND_Y = H - 50;
const NET_HEIGHT = 120;
const NET_WIDTH = 10;
const BLOB_RADIUS = 40;
const BALL_RADIUS = 20;
const JUMP_FORCE = -12;
const MOVE_SPEED = 6;
const WINNING_SCORE = 15;

// Game state
let gameMode = null; // 'local', 'online', or 'cpu'
let socket = null;
let mySide = null; // 'left' or 'right' for online
let gameRunning = false;

// AI settings
const AI_REACTION_DELAY = 100; // ms
const AI_SKILL = 0.85; // 0-1, higher = better
let lastAIUpdate = 0;

// Network interpolation
const LERP_SPEED = 0.3; // Smoothing factor (0-1, higher = faster)
let opponentTarget = { x: 0, y: 0 };

let score = { p1: 0, p2: 0 };

// Players
const player1 = {
    x: 150,
    y: GROUND_Y,
    vx: 0,
    vy: 0,
    color: '#ff6b6b',
    onGround: true
};

const player2 = {
    x: W - 150,
    y: GROUND_Y,
    vx: 0,
    vy: 0,
    color: '#4ecdc4',
    onGround: true
};

// Ball
const ball = {
    x: W / 4,
    y: 100,
    vx: 2,
    vy: 0,
    lastTouch: null
};

// Input state
const keys = {};

// Event listeners
document.addEventListener('keydown', (e) => {
    keys[e.key] = true;
    if (['w', 'W', 'ArrowUp', 'a', 'A', 'ArrowLeft', 'd', 'D', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
    }
});
document.addEventListener('keyup', (e) => keys[e.key] = false);

// Start functions
function startLocal() {
    gameMode = 'local';
    document.getElementById('menu').classList.add('hidden');
    document.getElementById('game-container').classList.remove('hidden');
    document.getElementById('controls').innerHTML = '<p>Player 1: W A D | Player 2: Arrow Keys</p>';
    resetGame();
    gameRunning = true;
    gameLoop();
}

function startVsCPU() {
    gameMode = 'cpu';
    document.getElementById('menu').classList.add('hidden');
    document.getElementById('game-container').classList.remove('hidden');
    document.getElementById('controls').innerHTML = '<p>Controls: W A D or Arrow Keys</p>';
    document.getElementById('status').textContent = 'You vs CPU';
    resetGame();
    gameRunning = true;
    gameLoop();
}

function startOnline() {
    gameMode = 'online';
    document.getElementById('menu').classList.add('hidden');
    document.getElementById('game-container').classList.remove('hidden');
    document.getElementById('status').textContent = 'Connecting...';
    document.getElementById('controls').innerHTML = '<p>Controls: W A D or Arrow Keys</p>';

    socket = io();

    socket.on('connect', () => {
        document.getElementById('status').textContent = 'Waiting for opponent...';
        socket.emit('find_match');
    });

    socket.on('game_start', (data) => {
        mySide = data.side;
        document.getElementById('status').textContent = `You are ${mySide === 'left' ? 'RED' : 'CYAN'} player`;
        resetGame();
        if (mySide === 'right') {
            ball.x = W * 3/4;
        }
        // Initialize opponent target position
        const opponent = mySide === 'left' ? player2 : player1;
        opponentTarget.x = opponent.x;
        opponentTarget.y = opponent.y;
        gameRunning = true;
        gameLoop();
    });

    socket.on('opponent_update', (data) => {
        // Store target position for interpolation
        opponentTarget.x = data.x;
        opponentTarget.y = data.y;
    });

    socket.on('ball_update', (data) => {
        // Only accept ball updates from the authoritative side
        if (data.authority !== mySide) {
            ball.x = data.x;
            ball.y = data.y;
            ball.vx = data.vx;
            ball.vy = data.vy;
        }
    });

    socket.on('score_update', (data) => {
        score = data;
        updateScoreDisplay();
    });

    socket.on('opponent_left', () => {
        document.getElementById('status').textContent = 'Opponent disconnected';
        gameRunning = false;
    });
}

function resetGame() {
    player1.x = 150;
    player1.y = GROUND_Y;
    player1.vx = 0;
    player1.vy = 0;
    player1.onGround = true;

    player2.x = W - 150;
    player2.y = GROUND_Y;
    player2.vx = 0;
    player2.vy = 0;
    player2.onGround = true;

    resetBall();
    score = { p1: 0, p2: 0 };
    updateScoreDisplay();
}

function resetBall(scorer = null) {
    // Ball goes to the side that was scored against
    if (scorer === 'p1') {
        ball.x = W * 3/4;
    } else if (scorer === 'p2') {
        ball.x = W / 4;
    } else {
        ball.x = W / 4;
    }
    ball.y = 100;
    ball.vx = 0;
    ball.vy = 0;
    ball.lastTouch = null;
}

function updateScoreDisplay() {
    document.getElementById('p1-score').textContent = score.p1;
    document.getElementById('p2-score').textContent = score.p2;
}

function updateAI() {
    const now = Date.now();
    if (now - lastAIUpdate < AI_REACTION_DELAY) return;
    lastAIUpdate = now;

    // Predict ball position
    let predictedX = ball.x;
    let predictedY = ball.y;
    let bvx = ball.vx;
    let bvy = ball.vy;

    // Simulate ball trajectory
    for (let i = 0; i < 60; i++) {
        bvy += GRAVITY * 0.8;
        predictedX += bvx;
        predictedY += bvy;

        // Wall bounce
        if (predictedX > W - BALL_RADIUS) {
            predictedX = W - BALL_RADIUS;
            bvx *= -0.8;
        }

        // Net bounce
        if (predictedY > H - NET_HEIGHT - BALL_RADIUS && Math.abs(predictedX - W/2) < NET_WIDTH/2 + BALL_RADIUS) {
            if (predictedX > W/2) {
                predictedX = W/2 + NET_WIDTH/2 + BALL_RADIUS;
            }
            bvx *= -0.8;
        }

        // Stop if ball would hit ground on AI side
        if (predictedY > GROUND_Y - BALL_RADIUS && predictedX > W/2) break;
    }

    // Add some randomness based on skill
    if (Math.random() > AI_SKILL) {
        predictedX += (Math.random() - 0.5) * 100;
    }

    // Move towards predicted position (only on right side)
    const targetX = Math.max(W/2 + NET_WIDTH/2 + BLOB_RADIUS, Math.min(predictedX, W - BLOB_RADIUS));

    if (ball.x > W/2 - 50 || ball.vx > 0) {
        // Ball is coming to AI side
        if (player2.x < targetX - 10) {
            player2.vx = MOVE_SPEED;
        } else if (player2.x > targetX + 10) {
            player2.vx = -MOVE_SPEED;
        } else {
            player2.vx = 0;
        }

        // Jump to hit the ball
        const distToBall = Math.sqrt((ball.x - player2.x)**2 + (ball.y - player2.y)**2);
        if (distToBall < 150 && ball.y < player2.y && player2.onGround && ball.vy < 5) {
            player2.vy = JUMP_FORCE;
            player2.onGround = false;
        }
    } else {
        // Return to center when ball is away
        const centerX = W * 3/4;
        if (player2.x < centerX - 30) {
            player2.vx = MOVE_SPEED * 0.5;
        } else if (player2.x > centerX + 30) {
            player2.vx = -MOVE_SPEED * 0.5;
        } else {
            player2.vx = 0;
        }
    }
}

function interpolateOpponent() {
    if (gameMode !== 'online') return;

    const opponent = mySide === 'left' ? player2 : player1;

    // Smooth interpolation to target position
    opponent.x += (opponentTarget.x - opponent.x) * LERP_SPEED;
    opponent.y += (opponentTarget.y - opponent.y) * LERP_SPEED;
}

function handleInput() {
    if (gameMode === 'local') {
        // Player 1 controls (WAD)
        if (keys['a'] || keys['A']) player1.vx = -MOVE_SPEED;
        else if (keys['d'] || keys['D']) player1.vx = MOVE_SPEED;
        else player1.vx = 0;

        if ((keys['w'] || keys['W']) && player1.onGround) {
            player1.vy = JUMP_FORCE;
            player1.onGround = false;
        }

        // Player 2 controls (Arrow keys)
        if (keys['ArrowLeft']) player2.vx = -MOVE_SPEED;
        else if (keys['ArrowRight']) player2.vx = MOVE_SPEED;
        else player2.vx = 0;

        if (keys['ArrowUp'] && player2.onGround) {
            player2.vy = JUMP_FORCE;
            player2.onGround = false;
        }
    } else if (gameMode === 'cpu') {
        // Player 1 controls (both schemes)
        if (keys['a'] || keys['A'] || keys['ArrowLeft']) player1.vx = -MOVE_SPEED;
        else if (keys['d'] || keys['D'] || keys['ArrowRight']) player1.vx = MOVE_SPEED;
        else player1.vx = 0;

        if ((keys['w'] || keys['W'] || keys['ArrowUp']) && player1.onGround) {
            player1.vy = JUMP_FORCE;
            player1.onGround = false;
        }

        // AI controls player 2
        updateAI();
    } else if (gameMode === 'online') {
        const myPlayer = mySide === 'left' ? player1 : player2;

        // Use both control schemes for online
        if (keys['a'] || keys['A'] || keys['ArrowLeft']) myPlayer.vx = -MOVE_SPEED;
        else if (keys['d'] || keys['D'] || keys['ArrowRight']) myPlayer.vx = MOVE_SPEED;
        else myPlayer.vx = 0;

        if ((keys['w'] || keys['W'] || keys['ArrowUp']) && myPlayer.onGround) {
            myPlayer.vy = JUMP_FORCE;
            myPlayer.onGround = false;
        }

        // Send position to server
        socket.emit('player_update', { x: myPlayer.x, y: myPlayer.y });
    }
}

function updatePhysics() {
    // Update players
    [player1, player2].forEach((p, i) => {
        // Apply gravity
        p.vy += GRAVITY;

        // Update position
        p.x += p.vx;
        p.y += p.vy;

        // Ground collision
        if (p.y >= GROUND_Y) {
            p.y = GROUND_Y;
            p.vy = 0;
            p.onGround = true;
        }

        // Wall collision
        const minX = i === 0 ? BLOB_RADIUS : W/2 + NET_WIDTH/2 + BLOB_RADIUS;
        const maxX = i === 0 ? W/2 - NET_WIDTH/2 - BLOB_RADIUS : W - BLOB_RADIUS;

        if (p.x < minX) p.x = minX;
        if (p.x > maxX) p.x = maxX;
    });

    // Update ball
    ball.vy += GRAVITY * 0.8;
    ball.x += ball.vx;
    ball.y += ball.vy;

    // Ball-wall collision
    if (ball.x < BALL_RADIUS) {
        ball.x = BALL_RADIUS;
        ball.vx *= -0.8;
    }
    if (ball.x > W - BALL_RADIUS) {
        ball.x = W - BALL_RADIUS;
        ball.vx *= -0.8;
    }
    if (ball.y < BALL_RADIUS) {
        ball.y = BALL_RADIUS;
        ball.vy *= -0.8;
    }

    // Ball-net collision
    if (ball.y > H - NET_HEIGHT - BALL_RADIUS) {
        if (Math.abs(ball.x - W/2) < NET_WIDTH/2 + BALL_RADIUS) {
            if (ball.x < W/2) {
                ball.x = W/2 - NET_WIDTH/2 - BALL_RADIUS;
            } else {
                ball.x = W/2 + NET_WIDTH/2 + BALL_RADIUS;
            }
            ball.vx *= -0.8;
        }
    }

    // Ball-player collision
    [player1, player2].forEach((p, i) => {
        const dx = ball.x - p.x;
        const dy = ball.y - (p.y - BLOB_RADIUS/2);
        const dist = Math.sqrt(dx*dx + dy*dy);

        if (dist < BLOB_RADIUS + BALL_RADIUS) {
            // Collision response
            const angle = Math.atan2(dy, dx);
            const speed = Math.sqrt(ball.vx*ball.vx + ball.vy*ball.vy);
            const newSpeed = Math.max(speed, 8);

            ball.vx = Math.cos(angle) * newSpeed + p.vx * 0.5;
            ball.vy = Math.sin(angle) * newSpeed - 3;

            // Separate
            ball.x = p.x + Math.cos(angle) * (BLOB_RADIUS + BALL_RADIUS + 1);
            ball.y = p.y - BLOB_RADIUS/2 + Math.sin(angle) * (BLOB_RADIUS + BALL_RADIUS + 1);

            ball.lastTouch = i === 0 ? 'p1' : 'p2';
        }
    });

    // Ball touches ground - score!
    if (ball.y > GROUND_Y - BALL_RADIUS) {
        if (ball.x < W/2) {
            // P2 scores
            score.p2++;
            updateScoreDisplay();
            if (gameMode === 'online') {
                socket.emit('score', { p1: score.p1, p2: score.p2 });
            }
            checkWin();
            resetBall('p2');
        } else {
            // P1 scores
            score.p1++;
            updateScoreDisplay();
            if (gameMode === 'online') {
                socket.emit('score', { p1: score.p1, p2: score.p2 });
            }
            checkWin();
            resetBall('p1');
        }
    }

    // Send ball update if we have authority
    if (gameMode === 'online') {
        const authority = ball.x < W/2 ? 'left' : 'right';
        if (authority === mySide) {
            socket.emit('ball_update', {
                x: ball.x,
                y: ball.y,
                vx: ball.vx,
                vy: ball.vy,
                authority: mySide
            });
        }
    }
}

function checkWin() {
    if (score.p1 >= WINNING_SCORE) {
        document.getElementById('status').textContent = 'RED WINS!';
        gameRunning = false;
    } else if (score.p2 >= WINNING_SCORE) {
        document.getElementById('status').textContent = 'CYAN WINS!';
        gameRunning = false;
    }
}

function draw() {
    // Clear
    ctx.fillStyle = '#0f3460';
    ctx.fillRect(0, 0, W, H);

    // Draw sky gradient
    const gradient = ctx.createLinearGradient(0, 0, 0, H);
    gradient.addColorStop(0, '#1a1a2e');
    gradient.addColorStop(1, '#0f3460');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, W, H);

    // Draw ground
    ctx.fillStyle = '#e94560';
    ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y);

    // Draw net
    ctx.fillStyle = '#fff';
    ctx.fillRect(W/2 - NET_WIDTH/2, GROUND_Y - NET_HEIGHT, NET_WIDTH, NET_HEIGHT);

    // Draw players (as blobs - half circles)
    [player1, player2].forEach(p => {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, BLOB_RADIUS, Math.PI, 0);
        ctx.fill();

        // Eyes
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(p.x - 12, p.y - 20, 8, 0, Math.PI * 2);
        ctx.arc(p.x + 12, p.y - 20, 8, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#000';
        ctx.beginPath();
        ctx.arc(p.x - 10, p.y - 18, 4, 0, Math.PI * 2);
        ctx.arc(p.x + 14, p.y - 18, 4, 0, Math.PI * 2);
        ctx.fill();
    });

    // Draw ball
    ctx.fillStyle = '#ffd93d';
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, BALL_RADIUS, 0, Math.PI * 2);
    ctx.fill();

    // Ball shadow/highlight
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.beginPath();
    ctx.arc(ball.x - 5, ball.y - 5, BALL_RADIUS * 0.4, 0, Math.PI * 2);
    ctx.fill();
}

function gameLoop() {
    if (!gameRunning) return;

    handleInput();
    interpolateOpponent();
    updatePhysics();
    draw();

    requestAnimationFrame(gameLoop);
}

// Expose start functions globally
window.startLocal = startLocal;
window.startOnline = startOnline;
window.startVsCPU = startVsCPU;

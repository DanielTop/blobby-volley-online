const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;

// Serve static files
app.use(express.static(__dirname));

// Matchmaking queue
let waitingPlayer = null;
const games = new Map();

io.on('connection', (socket) => {
    console.log(`Player connected: ${socket.id}`);

    socket.on('find_match', () => {
        if (waitingPlayer && waitingPlayer.id !== socket.id) {
            // Match found!
            const player1 = waitingPlayer;
            const player2 = socket;
            waitingPlayer = null;

            const gameId = `game_${Date.now()}`;

            // Join room
            player1.join(gameId);
            player2.join(gameId);

            // Store game info
            games.set(player1.id, { gameId, opponent: player2.id, side: 'left' });
            games.set(player2.id, { gameId, opponent: player1.id, side: 'right' });

            // Notify players
            player1.emit('game_start', { side: 'left' });
            player2.emit('game_start', { side: 'right' });

            console.log(`Match started: ${player1.id} vs ${player2.id}`);
        } else {
            // Wait for opponent
            waitingPlayer = socket;
            console.log(`Player ${socket.id} waiting for match...`);
        }
    });

    socket.on('player_update', (data) => {
        const game = games.get(socket.id);
        if (game) {
            socket.to(game.opponent).emit('opponent_update', data);
        }
    });

    socket.on('ball_update', (data) => {
        const game = games.get(socket.id);
        if (game) {
            socket.to(game.opponent).emit('ball_update', data);
        }
    });

    socket.on('score', (data) => {
        const game = games.get(socket.id);
        if (game) {
            io.to(game.gameId).emit('score_update', data);
        }
    });

    socket.on('disconnect', () => {
        console.log(`Player disconnected: ${socket.id}`);

        // Remove from waiting queue
        if (waitingPlayer?.id === socket.id) {
            waitingPlayer = null;
        }

        // Notify opponent
        const game = games.get(socket.id);
        if (game) {
            io.to(game.opponent).emit('opponent_left');
            games.delete(game.opponent);
            games.delete(socket.id);
        }
    });
});

server.listen(PORT, () => {
    console.log(`Blobby Volley server running on http://localhost:${PORT}`);
});

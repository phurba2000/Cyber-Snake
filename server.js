const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static('public'));

const WORLD_SIZE = 2500; 
let players = {};
let foods = [];

function spawnFood() {
    return {
        id: Math.random(),
        x: Math.random() * (WORLD_SIZE - 60) + 30,
        y: Math.random() * (WORLD_SIZE - 60) + 30,
        color: '#00ffcc'
    };
}

function getSafeSpawn() {
    const margin = 500; 
    return {
        x: margin + Math.random() * (WORLD_SIZE - margin * 2),
        y: margin + Math.random() * (WORLD_SIZE - margin * 2)
    };
}

// Initial food and AI
for (let i = 0; i < 150; i++) foods.push(spawnFood());
for (let i = 0; i < 10; i++) {
    const id = 'bot_' + i;
    const pos = getSafeSpawn();
    players[id] = {
        id, name: "BOT_" + i, x: pos.x, y: pos.y,
        angle: Math.random() * Math.PI * 2, color: '#ff0044', segments: [], length: 15, 
        targetAngle: Math.random() * Math.PI * 2, isBot: true
    };
}

io.on('connection', (socket) => {
    socket.on('spawn', (name) => {
        const pos = getSafeSpawn();
        players[socket.id] = { 
            id: socket.id, name: name || "PILOT", x: pos.x, y: pos.y, 
            angle: 0, color: '#00ffcc', segments: [], length: 15, targetAngle: 0 
        };
    });
    socket.on('move', (angle) => { if (players[socket.id]) players[socket.id].targetAngle = angle; });
    socket.on('disconnect', () => { if(!players[socket.id]?.isBot) delete players[socket.id]; });
});

function updateGame() {
    const allPlayers = Object.values(players);
    allPlayers.forEach(p => {
        if (!p) return;
        if (p.isBot && Math.random() < 0.03) p.targetAngle += (Math.random() - 0.5) * 2;
        let diff = p.targetAngle - p.angle;
        while (diff < -Math.PI) diff += Math.PI * 2;
        while (diff > Math.PI) diff -= Math.PI * 2;
        p.angle += diff * 0.12;
        p.x += Math.cos(p.angle) * (p.isBot ? 3.2 : 4.5);
        p.y += Math.sin(p.angle) * (p.isBot ? 3.2 : 4.5);
        p.x = Math.max(0, Math.min(WORLD_SIZE, p.x));
        p.y = Math.max(0, Math.min(WORLD_SIZE, p.y));
        p.segments.unshift({ x: p.x, y: p.y });
        if (p.segments.length > p.length) p.segments.pop();

        foods.forEach((f, i) => {
            if (Math.hypot(p.x - f.x, p.y - f.y) < 22) {
                p.length += 0.8;
                foods[i] = spawnFood();
            }
        });

        allPlayers.forEach(other => {
            if (p.id === other.id) return; 
            for (let i = 6; i < other.segments.length; i++) {
                const seg = other.segments[i];
                if (Math.hypot(p.x - seg.x, p.y - seg.y) < 16) {
                    if (!p.isBot) {
                        io.to(p.id).emit('died');
                        delete players[p.id];
                    } else {
                        const pos = getSafeSpawn();
                        p.x = pos.x; p.y = pos.y; p.length = 15; p.segments = [];
                    }
                    other.length += 6;
                    break;
                }
            }
        });
    });
}

setInterval(() => { 
    updateGame(); 
    const lb = Object.values(players)
        .map(p => ({ name: p.name, score: Math.floor((p.length - 15) * 10) }))
        .sort((a, b) => b.score - a.score).slice(0, 5);
    io.emit('update', { players, foods, leaderboard: lb }); 
}, 1000 / 60);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Server running on port ${PORT}`));
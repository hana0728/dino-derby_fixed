const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');
const {
    TRACK_LENGTH,
    TICK_MS,
    DINO_TEMPLATES,
    createFreshRace,
    advanceTick,
    queueCheer,
    queueBoo,
    pushFeed,
} = require('./raceEngine');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;
const CHEER_COOLDOWN_MS = 3500;
const BOO_COOLDOWN_MS = 5000;

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));
app.get('/host', (req, res) => res.sendFile(path.join(__dirname, 'host.html')));
app.get('/api/health', (req, res) => res.json({ ok: true }));

let race = createFreshRace();
let tickInterval = null;
let countdownInterval = null;

function serializeRace() {
    return {
        phase: race.phase,
        countdown: race.countdown,
        trackLength: TRACK_LENGTH,
        dinos: race.dinos.map((d) => ({
            id: d.id,
            name: d.name,
            emoji: d.emoji,
            personality: d.personality,
            position: Math.round(d.position * 10) / 10,
            finished: d.finished,
            status: d.status,
        })),
        feed: race.feed.slice(0, 15),
        commentary: race.commentary.slice(0, 10),
        results: race.results,
        playerCount: Object.keys(race.players).length,
        roster: Object.values(race.players).map((p) => ({ name: p.name, dinoId: p.dinoId })),
    };
}

function broadcast() {
    io.emit('state', serializeRace());
}

function stopTimers() {
    if (tickInterval) clearInterval(tickInterval);
    if (countdownInterval) clearInterval(countdownInterval);
    tickInterval = null;
    countdownInterval = null;
}

function startBettingPhase() {
    stopTimers();
    race.phase = 'betting';
    race.countdown = 5;
    pushFeed(race, '🏁 베팅 마감까지 카운트다운을 시작합니다!');
    broadcast();

    countdownInterval = setInterval(() => {
        race.countdown -= 1;
        broadcast();
        if (race.countdown <= 0) {
            clearInterval(countdownInterval);
            countdownInterval = null;
            startRacePhase();
        }
    }, 1000);
}

function startRacePhase() {
    stopTimers();
    const keepPlayers = race.players;
    race = createFreshRace();
    race.players = keepPlayers;
    race.phase = 'racing';
    pushFeed(race, '🚦 출발!!');
    broadcast();

    tickInterval = setInterval(() => {
        if (race.phase !== 'racing') {
            clearInterval(tickInterval);
            tickInterval = null;
            return;
        }
        advanceTick(race);
        broadcast();
        if (race.phase === 'finished') {
            clearInterval(tickInterval);
            tickInterval = null;
        }
    }, TICK_MS);
}

function resetToLobby() {
    stopTimers();
    const keepPlayers = {};
    for (const [sid, p] of Object.entries(race.players)) {
        keepPlayers[sid] = { ...p, dinoId: null, lastCheerAt: 0, lastBooAt: 0 };
    }
    race = createFreshRace();
    race.players = keepPlayers;
    broadcast();
}

io.on('connection', (socket) => {
    socket.emit('dinoRoster', DINO_TEMPLATES.map((d) => ({ id: d.id, name: d.name, emoji: d.emoji, personality: d.personality })));
    socket.emit('state', serializeRace());

    socket.on('join', ({ name }) => {
        const cleanName = String(name || '').trim().slice(0, 12) || `손님${Math.floor(Math.random() * 1000)}`;
        race.players[socket.id] = { name: cleanName, dinoId: null, lastCheerAt: 0, lastBooAt: 0 };
        pushFeed(race, `👋 ${cleanName}님이 입장했습니다.`);
        broadcast();
    });

    socket.on('chooseDino', ({ dinoId }) => {
        const player = race.players[socket.id];
        if (!player) return;
        if (race.phase !== 'lobby' && race.phase !== 'betting') return;
        const validDino = race.dinos.find((d) => d.id === dinoId);
        if (!validDino) return;
        player.dinoId = dinoId;
        pushFeed(race, `🎯 ${player.name}님이 ${validDino.emoji} ${validDino.name}에게 배팅했습니다!`);
        broadcast();
    });

    socket.on('cheer', () => {
        const player = race.players[socket.id];
        if (!player || !player.dinoId || race.phase !== 'racing') return;
        const now = Date.now();
        if (now - player.lastCheerAt < CHEER_COOLDOWN_MS) return;
        player.lastCheerAt = now;
        queueCheer(race, player.dinoId, player.name);
        broadcast();
    });

    socket.on('boo', ({ targetDinoId }) => {
        const player = race.players[socket.id];
        if (!player || race.phase !== 'racing') return;
        if (targetDinoId === player.dinoId) return;
        const now = Date.now();
        if (now - player.lastBooAt < BOO_COOLDOWN_MS) return;
        const validDino = race.dinos.find((d) => d.id === targetDinoId);
        if (!validDino) return;
        player.lastBooAt = now;
        queueBoo(race, targetDinoId, player.name);
        broadcast();
    });

    socket.on('hostStartBetting', () => {
        if (race.phase === 'lobby' || race.phase === 'finished') startBettingPhase();
    });
    socket.on('hostReset', () => {
        resetToLobby();
    });

    socket.on('disconnect', () => {
        const player = race.players[socket.id];
        if (player) {
            delete race.players[socket.id];
            broadcast();
        }
    });
});

server.listen(PORT, () => {
    console.log(`[Dino Derby] 서버 구동중 - port ${PORT}`);
});

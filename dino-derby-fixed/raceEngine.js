// ==========================================================
// 🦖 Dino Derby - 레이스 시뮬레이션 엔진
// 서버가 모든 위치/이벤트/승패를 계산 (클라이언트는 화면만 그림)
// ==========================================================

const TRACK_LENGTH = 100; // m
const TICK_MS = 350;

const DINO_TEMPLATES = [
    {
        id: 'brachio',
        name: '브라키오',
        emoji: '🦕',
        personality: ['느림', '체력 최고', '넘어져도 다시 일어남'],
        baseSpeed: 1.9,
        variance: 0.5,
        fallRecovery: true, // 슬립 당해도 다음 틱에 회복 보너스
    },
    {
        id: 'trex',
        name: '티라노',
        emoji: '🦖',
        personality: ['직선 속도 ★★★★★', '장애물 회피 ★★☆☆☆', '화산 만나면 울음'],
        baseSpeed: 3.3,
        variance: 0.35,
        volcanoPanic: true, // 화산 이벤트 시 패닉으로 크게 손해
    },
    {
        id: 'raptor',
        name: '랩터',
        emoji: '🦴',
        personality: ['엄청 빠름', '자주 미끄러짐'],
        baseSpeed: 3.6,
        variance: 0.9,
        slipChance: 0.20, // 매 틱 자체 미끄러짐 확률 (성격)
    },
    {
        id: 'spino',
        name: '스피노',
        emoji: '🐊',
        personality: ['물 웅덩이 나오면 버프', '평지에서는 평범'],
        baseSpeed: 2.5,
        variance: 0.55,
        waterBuff: true, // 물웅덩이 이벤트 시 큰 보너스
    },
];

function createFreshRace() {
    return {
        phase: 'lobby', // lobby -> betting -> racing -> finished
        countdown: 0,
        tick: 0,
        meteorUsed: false,
        dinos: DINO_TEMPLATES.map((t) => ({
            ...t,
            position: 0,
            finished: false,
            finishTick: null,
            status: null, // 'slip' | 'panic' | 'buff' | 'stunned' | null (이번 틱 상태 표시용)
        })),
        players: {}, // socketId -> { name, dinoId, lastCheerAt, lastBooAt }
        feed: [], // 최근 이벤트/응원/야유 로그 (최신이 앞)
        commentary: [], // 최근 해설 로그 (최신이 앞)
        results: null,
        pendingBoosts: {}, // dinoId -> accumulated meter boost queued by cheers (applied next tick)
        pendingSlips: {}, // dinoId -> true (야유로 인한 슬립 예약)
    };
}

function pushFeed(race, text) {
    race.feed.unshift({ text, t: Date.now() });
    race.feed = race.feed.slice(0, 30);
}

function pushCommentary(race, text) {
    race.commentary.unshift({ text, t: Date.now() });
    race.commentary = race.commentary.slice(0, 20);
}

// --- 응원/야유 접수 (틱 사이에 큐잉, 다음 틱에서 일괄 반영) ---
function queueCheer(race, dinoId, playerName) {
    race.pendingBoosts[dinoId] = (race.pendingBoosts[dinoId] || 0) + 5;
    pushFeed(race, `📣 ${playerName}님이 응원합니다! "뛰어!!" ➡️ +5m`);
}

function queueBoo(race, dinoId, playerName) {
    race.pendingSlips[dinoId] = true;
    pushFeed(race, `😈 ${playerName}님이 야유합니다. "넘어져라!!" (미끄러짐 확률 20%)`);
}

const randRange = (min, max) => min + Math.random() * (max - min);

// --- 매 틱마다 호출되는 레이스 진행 함수 ---
function advanceTick(race) {
    race.tick += 1;
    const activeDinos = race.dinos.filter((d) => !d.finished);
    if (activeDinos.length === 0) return;

    // 레전드 이벤트: 운석 낙하 (레이스 중반 이후, 딱 1번만, 아주 낮은 확률)
    if (!race.meteorUsed && race.tick > 12 && Math.random() < 0.022) {
        race.meteorUsed = true;
        race.dinos.forEach((d) => {
            d.status = 'stunned';
        });
        pushFeed(race, '☄️☄️☄️☄️☄️ 운석 낙하!! 전원 기절...');
        pushCommentary(race, '🎙️ "이, 이럴 수가! 하늘에서 운석이 떨어졌습니다?! 전원 기절! 알에서 다시 시작합니다!!"');
        race.dinos.forEach((d) => {
            d.position = 0;
        });
        return; // 이번 틱은 이동 없이 리셋만 처리
    }

    let biggestMoveDinoId = null;
    let biggestMoveAmount = -Infinity;
    let tickEventText = null;

    // 이번 틱에 전체 이벤트(화산/물웅덩이) 발생 여부 (30% 랜덤 이벤트 파트)
    const globalEventRoll = Math.random();
    let globalEvent = null;
    if (globalEventRoll < 0.18) globalEvent = 'volcano';
    else if (globalEventRoll < 0.32) globalEvent = 'waterhole';
    else if (globalEventRoll < 0.45) globalEvent = 'dinopoop'; // 코믹 이벤트 (랩터가 잘 밟음)

    if (globalEvent === 'volcano') {
        pushFeed(race, '🌋 화산 분화!');
    } else if (globalEvent === 'waterhole') {
        pushFeed(race, '💧 물웅덩이 등장!');
    } else if (globalEvent === 'dinopoop') {
        pushFeed(race, '💩 트랙 위에 수상한 물체 발견...');
    }

    for (const d of race.dinos) {
        if (d.finished) continue;
        d.status = null;

        // 기본 이동량 (70% 스탯 기반)
        let move = d.baseSpeed + randRange(-d.variance, d.variance);

        // 성격 기반 자체 확률 이벤트 (랩터의 미끄러짐 등, 30% 랜덤 파트 일부)
        if (d.slipChance && Math.random() < d.slipChance) {
            move *= 0.2;
            d.status = 'slip';
            pushCommentary(race, `🎙️ "${d.emoji} ${d.name}, 또 미끄러졌습니다! 특기가 실기가 되는 순간!"`);
        }

        // 전역 이벤트 반영
        if (globalEvent === 'volcano') {
            if (d.volcanoPanic) {
                move -= randRange(2.5, 4);
                d.status = 'panic';
                tickEventText = `${d.emoji} ${d.name} : 패닉으로 크게 지체 (화산이 무서워요 ㅠㅠ)`;
            } else {
                const dodge = Math.random() < 0.55;
                if (dodge) {
                    tickEventText = tickEventText || `${d.emoji} ${d.name} : 회피 성공`;
                } else {
                    move -= randRange(1, 2.2);
                    d.status = 'slip';
                    tickEventText = tickEventText || `${d.emoji} ${d.name} : 화산 파편에 맞아 지체`;
                }
            }
        } else if (globalEvent === 'waterhole') {
            if (d.waterBuff) {
                move += randRange(2, 3.5);
                d.status = 'buff';
                tickEventText = `${d.emoji} ${d.name} : 물 만난 물고기! 대폭 가속 (+버프)`;
            }
        } else if (globalEvent === 'dinopoop') {
            if (d.id === 'raptor' && Math.random() < 0.6) {
                move -= randRange(1.5, 3);
                d.status = 'slip';
                tickEventText = `${d.emoji} ${d.name} : 그것을 밟고 미끄러짐... (코를 막는다)`;
            }
        }

        // 관중 응원(+5m) / 야유(20% 슬립) 큐 반영
        if (race.pendingBoosts[d.id]) {
            move += race.pendingBoosts[d.id];
            delete race.pendingBoosts[d.id];
        }
        if (race.pendingSlips[d.id]) {
            delete race.pendingSlips[d.id];
            if (Math.random() < 0.2) {
                move = Math.min(move, 0.3);
                d.status = 'slip';
            }
        }

        // 브라키오 회복력: 직전 틱에 슬립했다면 이번엔 약간의 보너스
        if (d.fallRecovery && d._wasSlipped) {
            move += 1.2;
        }
        d._wasSlipped = d.status === 'slip';

        move = Math.max(move, 0); // 뒤로 가지는 않음
        d.position = Math.min(TRACK_LENGTH, d.position + move);

        if (move > biggestMoveAmount) {
            biggestMoveAmount = move;
            biggestMoveDinoId = d.id;
        }

        if (d.position >= TRACK_LENGTH && !d.finished) {
            d.finished = true;
            d.finishTick = race.tick;
        }
    }

    if (tickEventText) pushFeed(race, tickEventText);

    // 일반 해설 생성 (이벤트 텍스트 없을 때 상황 기반 코멘트)
    generateCommentary(race, { globalEvent, biggestMoveDinoId });

    // 결승 체크
    const finishedDinos = race.dinos.filter((d) => d.finished).sort((a, b) => a.finishTick - b.finishTick);
    if (finishedDinos.length > 0 && !race.results) {
        race.phase = 'finished';
        race.results = race.dinos
            .slice()
            .sort((a, b) => (b.finished === a.finished ? b.position - a.position : (a.finished ? -1 : 1)))
            .sort((a, b) => {
                if (a.finished && b.finished) return a.finishTick - b.finishTick;
                if (a.finished) return -1;
                if (b.finished) return 1;
                return b.position - a.position;
            })
            .map((d) => ({ id: d.id, name: d.name, emoji: d.emoji, position: Math.round(d.position) }));
        pushCommentary(race, `🎙️ "결승선 통과! 우승은 바로... ${finishedDinos[0].emoji} ${finishedDinos[0].name}입니다!! 축하합니다!!"`);
        pushFeed(race, `🏆 ${finishedDinos[0].emoji} ${finishedDinos[0].name} 우승!`);
    }
}

function generateCommentary(race, { globalEvent, biggestMoveDinoId }) {
    const sorted = race.dinos.slice().sort((a, b) => b.position - a.position);
    const leader = sorted[0];
    const second = sorted[1];
    const gap = leader.position - second.position;

    const pools = [];

    if (globalEvent === 'volcano') {
        pools.push(`🎙️ "화산이 터졌습니다! 트랙 위가 아수라장이 되었어요!"`);
    }
    if (globalEvent === 'waterhole') {
        pools.push(`🎙️ "오, 물웅덩이가 나타났습니다! 누군가에게는 기회입니다!"`);
    }

    if (leader.position >= 85 && leader.position < 100) {
        pools.push(`🎙️ "${leader.emoji} ${leader.name}! 마지막 스퍼트! 이건 기적입니까?!"`);
        pools.push(`🎙️ "결승선이 코앞입니다! ${leader.emoji} ${leader.name}, 이대로 골인하나요?!"`);
    } else if (gap < 3) {
        pools.push(`🎙️ "이거 완전 초박빙입니다! ${leader.emoji}와 ${second.emoji} 차이가 거의 없어요!"`);
    } else if (biggestMoveDinoId) {
        const d = race.dinos.find((x) => x.id === biggestMoveDinoId);
        if (d) {
            pools.push(`🎙️ "${d.emoji} ${d.name}가 선두를 향해 무섭게 치고 나갑니다!"`);
        }
    }

    pools.push(`🎙️ "${leader.emoji} ${leader.name}가 선두를 질주합니다! 나머지 셋은 묵묵히 뒤를 쫓고 있네요."`);
    pools.push(`🎙️ "레이스는 계속됩니다! 아직 아무도 모릅니다, 이 승부의 결말은!"`);

    // 20% 확률로만 코멘트 추가 (매 틱마다 뜨면 정신없으니 적당히)
    if (Math.random() < 0.35 && pools.length > 0) {
        const line = pools[Math.floor(Math.random() * pools.length)];
        pushCommentary(race, line);
    }
}

module.exports = { TRACK_LENGTH, TICK_MS, DINO_TEMPLATES, createFreshRace, advanceTick, queueCheer, queueBoo, pushFeed, pushCommentary };

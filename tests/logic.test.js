const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../logic.js');

test('modes: normal 4x4/8 pairs, hard 6x5/15 pairs, 15 symbols', () => {
    assert.deepEqual(L.MODES.normal, { cols: 4, rows: 4, pairs: 8 });
    assert.deepEqual(L.MODES.hard, { cols: 6, rows: 5, pairs: 15 });
    assert.equal(L.SYMBOLS.length, 15);
    assert.equal(new Set(L.SYMBOLS.map(s => s.glyph)).size, 15);
    assert.equal(new Set(L.SYMBOLS.map(s => s.color)).size, 15);
});

test('fairness: 1,000 deals per mode, each symbol exactly twice', () => {
    for (const mode of ['normal', 'hard']) {
        const spec = L.MODES[mode];
        const rng = L.mulberry32(1234);
        const positionCounts = new Array(spec.cols * spec.rows).fill(0);
        for (let deal = 0; deal < 1000; deal++) {
            const deck = L.dealDeck(mode, rng);
            assert.equal(deck.length, spec.cols * spec.rows);
            const counts = new Array(spec.pairs).fill(0);
            deck.forEach((id, i) => { counts[id] += 1; if (id === 0) positionCounts[i] += 1; });
            assert.deepEqual(counts, new Array(spec.pairs).fill(2));
        }
        // Shuffle uniformity sanity: symbol 0 should land everywhere roughly
        // evenly (expected 2000/size per cell; allow a wide band).
        const expected = 2000 / (spec.cols * spec.rows);
        for (const count of positionCounts) {
            assert.ok(count > expected * 0.55 && count < expected * 1.45,
                `${mode} position count ${count} vs expected ${expected}`);
        }
    }
});

test('fairness: perfect-memory move distribution is tight per mode', () => {
    const expected = { normal: [10, 12, 14], hard: [21, 24, 26] }; // min, median, max band
    for (const mode of ['normal', 'hard']) {
        const rng = L.mulberry32(42);
        const moves = [];
        for (let i = 0; i < 1000; i++) moves.push(L.perfectMemoryMoves(L.dealDeck(mode, rng)));
        moves.sort((a, b) => a - b);
        const [min, median, max] = [moves[0], moves[500], moves[999]];
        assert.ok(min >= expected[mode][0] && median === expected[mode][1] && max <= expected[mode][2],
            `${mode}: min ${min} median ${median} max ${max}`);
        assert.ok(min >= L.MODES[mode].pairs, 'never below pair count');
    }
});

test('flip flow: first, mismatch (third tap ignored), resolve, match, win', () => {
    // deck: pairs at (0,2)=0, (1,3)=1 ... build a known normal deck
    const deck = [0, 1, 0, 1, 2, 3, 2, 3, 4, 5, 4, 5, 6, 7, 6, 7];
    let state = L.newState('normal', deck);
    let r = L.flipCard(state, 0);
    assert.equal(r.event, 'first'); state = r.state;
    assert.equal(state.moves, 0, 'move counts on second flip');
    r = L.flipCard(state, 0);
    assert.equal(r.event, 'ignored', 'same card twice');
    r = L.flipCard(state, 1);
    assert.equal(r.event, 'mismatch'); state = r.state;
    assert.equal(state.moves, 1);
    r = L.flipCard(state, 2);
    assert.equal(r.event, 'ignored', 'third tap while mismatch shows');
    state = L.resolveMismatch(state);
    assert.deepEqual(state.open, []);
    r = L.flipCard(state, 0); state = r.state;
    r = L.flipCard(state, 2);
    assert.equal(r.event, 'match'); state = r.state;
    assert.equal(L.pairsFound(state), 1);
    r = L.flipCard(state, 0);
    assert.equal(r.event, 'ignored', 'matched card');
    // Finish the rest perfectly.
    for (const [a, b] of [[1, 3], [4, 6], [5, 7], [8, 10], [9, 11], [12, 14], [13, 15]]) {
        state = L.flipCard(state, a).state;
        r = L.flipCard(state, b); state = r.state;
    }
    assert.equal(r.event, 'won');
    assert.equal(state.status, 'won');
    assert.equal(state.moves, 9);
    assert.equal(L.flipCard(state, 5).event, 'ignored', 'game over');
});

test('flipCard rejects out-of-board cells', () => {
    const state = L.newState('normal', L.dealDeck('normal', L.mulberry32(1)));
    for (const bad of [-1, 16, 1.5, '3', null]) {
        assert.equal(L.flipCard(state, bad).event, 'ignored');
    }
});

test('leaderboard: moves asc, then seconds asc, per mode, limit 20', () => {
    const entry = (name, mode, moves, seconds, timestamp) =>
        ({ name, mode, moves, seconds, timestamp, date: new Date(timestamp).toISOString() });
    const entries = L.normalizeEntries([
        entry('a', 'normal', 12, 60, 1),
        entry('b', 'normal', 11, 90, 2),
        entry('c', 'normal', 12, 45, 3),
        entry('d', 'normal', 12, 45, 4),
        entry('h', 'hard', 24, 120, 5),
        entry('bad', 'normal', 7, 10, 6), // below pair count
        entry('bad2', 'easy', 10, 10, 7)
    ]);
    assert.deepEqual(L.entriesForMode(entries, 'normal').map(e => e.name), ['b', 'd', 'c', 'a']);
    assert.deepEqual(L.entriesForMode(entries, 'hard').map(e => e.name), ['h']);
    let many = [];
    for (let i = 0; i < 30; i++) many = L.addLeaderboardEntry(many, entry(`p${i}`, 'normal', 40 - i, 60, i + 1));
    assert.equal(L.entriesForMode(many, 'normal').length, 20);
    assert.equal(L.entriesForMode(many, 'normal')[0].name, 'p29');
});

test('saved game validation', () => {
    const deck = [0, 1, 0, 1, 2, 3, 2, 3, 4, 5, 4, 5, 6, 7, 6, 7];
    const good = { mode: 'normal', deck, matched: [0, 2], open: [1], moves: 2, status: 'playing', elapsed: 30 };
    assert.ok(L.isValidSavedGame(good));
    assert.ok(L.isValidSavedGame({ ...good, matched: deck.map((_, i) => i), open: [], moves: 9, status: 'won' }));
    assert.ok(!L.isValidSavedGame({ ...good, deck: deck.slice(1) }));
    assert.ok(!L.isValidSavedGame({ ...good, matched: [0, 1] }), 'matched must be pairs');
    assert.ok(!L.isValidSavedGame({ ...good, open: [0] }), 'open cannot be matched');
    assert.ok(!L.isValidSavedGame({ ...good, open: [1, 3] }), 'open pair would have matched');
    assert.ok(!L.isValidSavedGame({ ...good, moves: 0 }), 'moves below matched pairs');
    assert.ok(!L.isValidSavedGame({ ...good, status: 'won' }));
    assert.ok(!L.isValidSavedGame(null));
});

test('formatSeconds and name sanitizing', () => {
    assert.equal(L.formatSeconds(0), '0:00');
    assert.equal(L.formatSeconds(65), '1:05');
    assert.equal(L.formatSeconds(600), '10:00');
    assert.equal(L.sanitizePlayerName('  a  b '), 'a b');
    assert.equal(L.sanitizePlayerName('x'.repeat(40)).length, 12);
    assert.equal(L.sanitizePlayerName(42), '');
});

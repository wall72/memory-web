// Memory logic: pure functions shared by the browser game and the node tests.
// Board cells are flat indices (row * cols + col). A deck is an array of symbol
// ids, each id appearing exactly twice. One move = flipping a pair of cards
// (two taps); the move counter increments on the second flip.
(function (root, factory) {
    const api = factory();
    root.MemoryLogic = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis, function () {
    const MODES = {
        normal: { cols: 4, rows: 4, pairs: 8 },
        hard: { cols: 6, rows: 5, pairs: 15 }
    };
    const SYMBOLS = [
        { glyph: '★', color: '#e65100' }, { glyph: '♥', color: '#c62828' },
        { glyph: '♣', color: '#2e7d32' }, { glyph: '◆', color: '#1565c0' },
        { glyph: '●', color: '#6a1b9a' }, { glyph: '▲', color: '#00838f' },
        { glyph: '■', color: '#ad1457' }, { glyph: '✿', color: '#d81b60' },
        { glyph: '☀', color: '#f57f17' }, { glyph: '☾', color: '#283593' },
        { glyph: '⚑', color: '#37474f' }, { glyph: '✚', color: '#00695c' },
        { glyph: '♠', color: '#212121' }, { glyph: '☂', color: '#4527a0' },
        { glyph: '♞', color: '#4e342e' }
    ];
    const DEFAULT_PLAYER_NAME = '익명';
    const NAME_MAX = 12;
    const LEADERBOARD_LIMIT = 20;
    const MAX_SECONDS = 86400;
    const MAX_MOVES = 10000;
    const MISMATCH_MS = 700;
    const rowOf = (cols, i) => Math.floor(i / cols);
    const colOf = (cols, i) => i % cols;
    function mulberry32(seed) {
        let a = seed >>> 0;
        return function () {
            a |= 0; a = (a + 0x6D2B79F5) | 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }
    function dealDeck(mode, rng = Math.random) {
        const spec = MODES[mode];
        if (!spec) throw new Error(`unknown mode: ${mode}`);
        const deck = [];
        for (let id = 0; id < spec.pairs; id++) deck.push(id, id);
        for (let i = deck.length - 1; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1));
            [deck[i], deck[j]] = [deck[j], deck[i]];
        }
        return deck;
    }
    function newState(mode, deck) {
        return { mode, deck: deck.slice(), matched: new Set(), open: [], moves: 0, status: 'playing' };
    }
    // Flip one card; state applies immediately, animation is cosmetic.
    // event: 'ignored' (matched/open/over, or third tap while a mismatched pair
    // shows — documented rule: ignored, pair flips back after MISMATCH_MS),
    // 'first', 'match', 'mismatch', 'won'.
    function flipCard(state, cell) {
        const spec = MODES[state.mode];
        if (state.status !== 'playing'
            || !Number.isInteger(cell) || cell < 0 || cell >= spec.cols * spec.rows
            || state.matched.has(cell) || state.open.includes(cell)
            || state.open.length >= 2) {
            return { state, event: 'ignored' };
        }
        const next = { mode: state.mode, deck: state.deck, matched: new Set(state.matched),
            open: [...state.open, cell], moves: state.moves, status: state.status };
        if (next.open.length === 1) return { state: next, event: 'first' };
        next.moves += 1;
        const [a, b] = next.open;
        if (next.deck[a] === next.deck[b]) {
            next.matched.add(a); next.matched.add(b); next.open = [];
            if (next.matched.size === spec.cols * spec.rows) {
                next.status = 'won';
                return { state: next, event: 'won' };
            }
            return { state: next, event: 'match' };
        }
        return { state: next, event: 'mismatch' };
    }
    function resolveMismatch(state) {
        if (state.open.length !== 2) return state;
        return { ...state, matched: new Set(state.matched), open: [] };
    }
    function pairsFound(state) { return state.matched.size / 2; }
    // Moves a perfect-memory player needs (fairness simulation).
    function perfectMemoryMoves(deck) {
        const known = new Map(), seen = new Set(), matched = new Set();
        let moves = 0;
        const unseen = () => {
            for (let i = 0; i < deck.length; i++) if (!seen.has(i) && !matched.has(i)) return i;
            return -1;
        };
        while (matched.size < deck.length) {
            moves += 1;
            let pair = null;
            for (const indices of known.values()) if (indices.length === 2) { pair = indices; break; }
            if (pair) { pair.forEach(i => matched.add(i)); known.delete(deck[pair[0]]); continue; }
            const first = unseen(); seen.add(first);
            const mates = known.get(deck[first]) || [];
            if (mates.length === 1) {
                matched.add(first); matched.add(mates[0]); known.delete(deck[first]); continue;
            }
            known.set(deck[first], [first]);
            const second = unseen(); seen.add(second);
            if (deck[second] === deck[first]) {
                matched.add(first); matched.add(second); known.delete(deck[first]);
            } else {
                const list = known.get(deck[second]) || [];
                list.push(second); known.set(deck[second], list);
            }
        }
        return moves;
    }
    function sanitizePlayerName(raw) {
        if (typeof raw !== 'string') return '';
        return raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).trim();
    }
    function isValidEntry(entry) {
        return Boolean(entry) && typeof entry === 'object'
            && Object.prototype.hasOwnProperty.call(MODES, entry.mode)
            && Number.isInteger(entry.moves) && entry.moves >= MODES[entry.mode].pairs && entry.moves <= MAX_MOVES
            && Number.isInteger(entry.seconds) && entry.seconds >= 0 && entry.seconds <= MAX_SECONDS
            && Number.isFinite(entry.timestamp) && entry.timestamp > 0;
    }
    function compareEntries(a, b) {
        return (a.moves - b.moves) || (a.seconds - b.seconds) || (b.timestamp - a.timestamp);
    }
    function normalizeEntries(entries) {
        const clean = (Array.isArray(entries) ? entries : []).filter(isValidEntry)
            .map(entry => ({ name: sanitizePlayerName(entry.name) || DEFAULT_PLAYER_NAME,
                mode: entry.mode, moves: entry.moves, seconds: entry.seconds,
                date: typeof entry.date === 'string' ? entry.date : new Date(entry.timestamp).toISOString(),
                timestamp: entry.timestamp })).sort(compareEntries);
        const result = [];
        for (const mode of Object.keys(MODES)) {
            result.push(...clean.filter(entry => entry.mode === mode).slice(0, LEADERBOARD_LIMIT));
        }
        return result;
    }
    function entriesForMode(entries, mode) {
        return normalizeEntries(entries).filter(entry => entry.mode === mode);
    }
    function addLeaderboardEntry(entries, entry) {
        return normalizeEntries([...(Array.isArray(entries) ? entries : []), entry]);
    }
    // Saved game: { mode, deck, matched:[], open:[], moves, status, elapsed }
    function isValidSavedGame(save) {
        if (!save || typeof save !== 'object') return false;
        const spec = MODES[save.mode];
        if (!spec) return false;
        const size = spec.cols * spec.rows;
        if (!Array.isArray(save.deck) || save.deck.length !== size) return false;
        const counts = new Array(spec.pairs).fill(0);
        for (const id of save.deck) {
            if (!Number.isInteger(id) || id < 0 || id >= spec.pairs) return false;
            counts[id] += 1;
        }
        if (counts.some(c => c !== 2)) return false;
        const cellList = list => Array.isArray(list)
            && list.every(i => Number.isInteger(i) && i >= 0 && i < size)
            && new Set(list).size === list.length;
        if (!cellList(save.matched) || !cellList(save.open)) return false;
        if (save.matched.length % 2 !== 0) return false;
        const bySymbol = new Map();
        for (const i of save.matched) bySymbol.set(save.deck[i], (bySymbol.get(save.deck[i]) || 0) + 1);
        if ([...bySymbol.values()].some(c => c !== 2)) return false;
        if (save.open.length > 2 || save.open.some(i => save.matched.includes(i))) return false;
        if (save.open.length === 2 && save.deck[save.open[0]] === save.deck[save.open[1]]) return false;
        if (!Number.isInteger(save.moves) || save.moves < save.matched.length / 2 || save.moves > MAX_MOVES) return false;
        if (!['playing', 'won'].includes(save.status)) return false;
        if ((save.status === 'won') !== (save.matched.length === size)) return false;
        return Number.isFinite(save.elapsed) && save.elapsed >= 0 && save.elapsed <= MAX_SECONDS;
    }
    function formatSeconds(totalSeconds) {
        const sec = Math.max(0, Math.floor(totalSeconds));
        return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    }
    return { MODES, SYMBOLS, DEFAULT_PLAYER_NAME, NAME_MAX, LEADERBOARD_LIMIT,
        MAX_SECONDS, MAX_MOVES, MISMATCH_MS, rowOf, colOf, mulberry32, dealDeck,
        newState, flipCard, resolveMismatch, pairsFound, perfectMemoryMoves,
        sanitizePlayerName, isValidEntry, compareEntries, normalizeEntries,
        entriesForMode, addLeaderboardEntry, isValidSavedGame, formatSeconds };
});

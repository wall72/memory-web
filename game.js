const {
    MODES, SYMBOLS, rowOf, colOf, dealDeck, newState, flipCard, resolveMismatch,
    pairsFound, isValidSavedGame, MISMATCH_MS,
    DEFAULT_PLAYER_NAME, sanitizePlayerName, normalizeEntries, entriesForMode,
    addLeaderboardEntry, formatSeconds
} = MemoryLogic;

const REMOTE_TIMEOUT_MS = 10000;
const DEFAULT_MODE = 'normal';

// localStorage keys are prefixed: GitHub Pages serves every wall72 game from one origin,
// so unprefixed keys would collide with sibling game saves.
const STORAGE_PREFIX = 'memory-';

const I18N = {
    en: {
        moves: 'Moves', pairs: 'Pairs', time: 'Time',
        mode: 'Mode', modeNormal: 'Normal', modeHard: 'Hard',
        newGame: 'New Game',
        records: 'Records', leaderboard: 'Leaderboard',
        nameLabel: 'Enter your name to save your record',
        namePlaceholder: 'Name (max 12 characters)',
        saveRecord: 'Save Record', saveAnon: 'Save as Anonymous',
        topRecords: modeName => `Top Records — ${modeName}`,
        continue: 'Continue', close: 'Close', language: 'Language',
        howToPlay: 'How to Play', boardLabel: 'Memory board',
        ready: 'Tap a card to flip it. Find all the pairs!',
        cleared: 'Cleared!', inProgress: 'In Progress', noRecords: 'No records yet.',
        confirmNewGame: 'Discard the current game and start a new one?',
        confirmMode: 'Switching mode discards the current game. Continue?',
        status: (found, total, moves) => `${found} of ${total} pairs found, ${moves} moves.`,
        recordLine: (moves, time) => `${moves} moves · ${time}`,
        htpMoveTitle: 'Flip —',
        htpMove: 'Tap a card to flip it, then tap a second card. Flipping two cards counts as one move.',
        htpClearTitle: 'Match —',
        htpClear: 'If the two symbols match, the pair stays face up. If not, both cards flip back after a moment — remember where they were!',
        htpGoalTitle: 'Goal —',
        htpGoal: 'Find every pair in as few moves as you can. Records rank by moves, then by time.',
        htpModeTitle: 'Modes —',
        htpMode: 'Normal: 4x4, 8 pairs. Hard: 6x5, 15 pairs.',
        htpAssistTitle: 'Note —',
        htpAssist: 'While a mismatched pair is showing, extra taps are ignored until the cards flip back. Your game is saved automatically.',
        loading: 'Loading server records…', submitting: 'Saving your record…',
        offline: 'Cannot reach the server. Showing records from this device.',
        saveFailed: 'Could not save to the server. Saved on this device only.',
        saved: 'Record saved.'
    },
    ko: {
        moves: '이동', pairs: '쌍', time: '시간',
        mode: '모드', modeNormal: '보통', modeHard: '어려움',
        newGame: '새 게임',
        records: '기록 보기', leaderboard: '리더보드',
        nameLabel: '이름을 입력해 기록을 저장하세요',
        namePlaceholder: '이름 (최대 12자)',
        saveRecord: '기록 저장', saveAnon: '익명으로 저장',
        topRecords: modeName => `상위 기록 — ${modeName}`,
        continue: '계속하기', close: '닫기', language: '언어',
        howToPlay: '게임 방법', boardLabel: '메모리 보드',
        ready: '카드를 눌러 뒤집어보세요. 모든 쌍을 찾으세요!',
        cleared: '클리어!', inProgress: '진행 중', noRecords: '기록이 없습니다.',
        confirmNewGame: '진행 중인 게임을 버리고 새 게임을 시작할까요?',
        confirmMode: '모드를 바꾸면 진행 중인 게임이 사라집니다. 계속할까요?',
        status: (found, total, moves) => `${total}쌍 중 ${found}쌍 찾음, ${moves}수.`,
        recordLine: (moves, time) => `${moves}수 · ${time}`,
        htpMoveTitle: '뒤집기 —',
        htpMove: '카드를 눌러 뒤집고, 두 번째 카드를 누르세요. 카드 두 장을 뒤집으면 1수입니다.',
        htpClearTitle: '짝 맞추기 —',
        htpClear: '두 기호가 같으면 쌍이 열린 채로 남습니다. 다르면 잠시 뒤 두 카드가 다시 뒤집히니 위치를 기억하세요!',
        htpGoalTitle: '목표 —',
        htpGoal: '모든 쌍을 최대한 적은 수로 찾으세요. 기록은 이동 수, 그다음 시간 순입니다.',
        htpModeTitle: '모드 —',
        htpMode: '보통: 4x4, 8쌍. 어려움: 6x5, 15쌍.',
        htpAssistTitle: '참고 —',
        htpAssist: '틀린 쌍이 보이는 동안의 추가 탭은 카드가 뒤집힐 때까지 무시됩니다. 게임은 자동 저장됩니다.',
        loading: '서버 기록을 불러오는 중…', submitting: '기록을 저장하는 중…',
        offline: '서버에 연결할 수 없어 이 기기의 기록을 표시합니다.',
        saveFailed: '서버에 저장하지 못해 이 기기에만 기록했습니다.',
        saved: '기록을 저장했습니다.'
    }
};
const DEFAULT_LANGUAGE = 'en';
const MODE_KEYS = { normal: 'modeNormal', hard: 'modeHard' };
let language = DEFAULT_LANGUAGE;
const t = (key, ...args) => {
    const value = I18N[language][key];
    return typeof value === 'function' ? value(...args) : value;
};
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

function readStorage(key) {
    try {
        const data = localStorage.getItem(STORAGE_PREFIX + key);
        return data ? JSON.parse(data) : null;
    } catch (error) {
        console.warn(`Failed to read "${key}". Resetting saved data.`, error);
        try { localStorage.removeItem(STORAGE_PREFIX + key); } catch (e) { /* unavailable */ }
        return null;
    }
}
function writeStorage(key, value) {
    try {
        localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
    } catch (error) {
        console.warn(`Failed to save "${key}".`, error);
    }
}

// Talks to the Google Apps Script web app (server/apps-script). Disabled when no URL is configured.
class RemoteLeaderboard {
    constructor(url) {
        this.url = typeof url === 'string' ? url.trim() : '';
    }
    get enabled() { return this.url !== ''; }

    async request(url, options = {}) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), REMOTE_TIMEOUT_MS);
        try {
            const response = await fetch(url, { ...options, signal: controller.signal, redirect: 'follow' });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const data = await response.json();
            if (!data || data.ok !== true) throw new Error('Unexpected leaderboard response');
            return normalizeEntries(data.entries);
        } finally {
            clearTimeout(timer);
        }
    }

    list() {
        const url = new URL(this.url);
        url.searchParams.set('action', 'list');
        return this.request(url.toString());
    }

    // Sent as text/plain so the browser does not make a CORS preflight request (Apps Script cannot answer one).
    submit({ name, mode, moves, seconds }) {
        return this.request(this.url, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({ action: 'submit', name, mode, moves, seconds })
        });
    }
}

// Local records are always kept (offline fallback); server records, when loaded, are shown instead.
class LeaderboardManager {
    constructor() {
        this.entries = this.load();
        this.remoteEntries = null;
    }
    load() { return normalizeEntries(readStorage('leaderboard')); }
    addEntry(name, mode, moves, seconds) {
        const entry = {
            name: sanitizePlayerName(name) || DEFAULT_PLAYER_NAME,
            mode, moves, seconds,
            date: new Date().toISOString(),
            timestamp: Date.now()
        };
        // Re-read first so records saved by another tab are not overwritten.
        this.entries = addLeaderboardEntry(this.load(), entry);
        writeStorage('leaderboard', this.entries);
    }
    getTopEntries(mode, count = 10) {
        return entriesForMode(this.remoteEntries || this.entries, mode).slice(0, count);
    }
}

class MemoryGame {
    constructor() {
        this.mode = DEFAULT_MODE;
        this.state = null;
        this.submitted = true;
        this.generation = 0;
        this.elapsedBase = 0;
        this.startedAt = null; // timer runs from the first flip
        this.timerId = null;
        this.mismatchTimer = null;
        this.tiles = [];
        this.boardSignature = '';
        this.leaderboard = new LeaderboardManager();
        this.remote = new RemoteLeaderboard((window.MEMORY_CONFIG || {}).leaderboardApiUrl);
        this.remoteToken = 0;
        this.leaderboardStatusKey = '';
        this.initElements();
        this.initLanguage();
        const save = readStorage('save');
        if (isValidSavedGame(save)) this.restore(save);
        else this.deal(DEFAULT_MODE);
        this.syncModeButtons();
        this.render();
        this.loadRemoteLeaderboard();
    }

    get spec() { return MODES[this.mode]; }
    get status() { return this.state ? this.state.status : 'playing'; }

    initElements() {
        const $ = id => document.getElementById(id);
        this.gameScreen = $('gameScreen');
        this.leaderboardScreen = $('leaderboardScreen');
        this.boardElement = $('board');
        this.movesElement = $('movesCount');
        this.pairsElement = $('pairsCount');
        this.timeElement = $('time');
        this.statusElement = $('status');
        this.noticeElement = $('notice');
        this.modeButtons = [...document.querySelectorAll('.mode-btn')];
        this.resultTitle = $('resultTitle');
        this.finalMode = $('finalMode');
        this.finalMoves = $('finalMoves');
        this.finalTime = $('finalTime');
        this.topRecordsTitle = $('topRecordsTitle');
        this.leaderboardEntries = $('leaderboardEntries');
        this.leaderboardStatus = $('leaderboardStatus');
        this.nameForm = $('nameForm');
        this.playerNameInput = $('playerName');
        this.newGameBtn = $('newGameBtn');
        this.continueBtn = $('continueBtn');

        $('newGameBtn2').addEventListener('click', () => this.confirmNewGame());
        $('recordsBtn').addEventListener('click', () => this.showResult());
        this.newGameBtn.addEventListener('click', () => this.deal(this.mode));
        this.continueBtn.addEventListener('click', () => this.showGameScreen());
        this.modeButtons.forEach(button => {
            button.addEventListener('click', () => this.changeMode(button.dataset.mode));
        });
        this.nameForm.addEventListener('submit', event => {
            event.preventDefault();
            this.submitRecord(this.playerNameInput.value);
        });
        $('skipScoreBtn').addEventListener('click', () => this.submitRecord(''));

        this.boardElement.addEventListener('pointerdown', event => {
            if (event.button !== undefined && event.button !== 0) return;
            const cell = this.cellFromEvent(event);
            if (cell !== null) this.tapCell(cell);
        });
        this.boardElement.addEventListener('contextmenu', event => event.preventDefault());

        document.addEventListener('keydown', event => {
            if (this.gameScreen.classList.contains('hidden')) return;
            if (event.target && (event.target.tagName === 'INPUT' || event.target.tagName === 'TEXTAREA')) return;
            if (event.key === 'n' || event.key === 'N') this.confirmNewGame();
        });

        this.howToPlayDialog = $('howToPlayDialog');
        document.addEventListener('click', event => {
            const trigger = event.target.closest('[data-action="howToPlay"]');
            if (trigger) this.howToPlayDialog.showModal();
        });
        $('howToPlayClose').addEventListener('click', () => this.howToPlayDialog.close());
        this.howToPlayDialog.addEventListener('click', event => {
            if (event.target === this.howToPlayDialog) this.howToPlayDialog.close();
        });
    }

    cellFromEvent(event) {
        const rect = this.boardElement.getBoundingClientRect();
        const c = Math.floor((event.clientX - rect.left) / rect.width * this.spec.cols);
        const r = Math.floor((event.clientY - rect.top) / rect.height * this.spec.rows);
        return r >= 0 && r < this.spec.rows && c >= 0 && c < this.spec.cols
            ? r * this.spec.cols + c : null;
    }

    initLanguage() {
        const saved = readStorage('language');
        language = saved === 'ko' ? 'ko' : DEFAULT_LANGUAGE;
        document.querySelectorAll('.lang-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                language = btn.dataset.lang;
                writeStorage('language', language);
                this.applyLanguage();
            });
        });
        this.applyLanguage();
    }

    applyLanguage() {
        document.documentElement.lang = language;
        document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
        document.querySelectorAll('[data-i18n-placeholder]').forEach(el => { el.placeholder = t(el.dataset.i18nPlaceholder); });
        document.querySelectorAll('[data-i18n-aria]').forEach(el => { el.setAttribute('aria-label', t(el.dataset.i18nAria)); });
        document.querySelectorAll('.lang-btn').forEach(btn => {
            btn.setAttribute('aria-pressed', String(btn.dataset.lang === language));
        });
        if (this.state && this.state.moves === 0 && this.status === 'playing') {
            this.noticeElement.textContent = t('ready');
        }
        this.renderLeaderboard();
        this.setLeaderboardStatus(this.leaderboardStatusKey);
        this.render();
    }

    deal(mode) {
        this.mode = mode;
        this.resetProgress();
        this.state = newState(mode, dealDeck(mode));
        this.save();
        this.syncModeButtons();
        this.showGameScreen();
        this.noticeElement.textContent = t('ready');
        this.render();
        this.loadRemoteLeaderboard();
    }

    restore(save) {
        this.mode = save.mode;
        this.resetProgress();
        this.state = {
            mode: save.mode, deck: save.deck.slice(),
            matched: new Set(save.matched), open: save.open.slice(),
            moves: save.moves, status: save.status
        };
        this.elapsedBase = save.elapsed;
        this.noticeElement.textContent = save.moves === 0 ? t('ready') : '';
        if (this.state.open.length === 2) this.scheduleMismatchResolve();
    }

    resetProgress() {
        this.generation++;
        this.submitted = true;
        this.elapsedBase = 0;
        this.startedAt = null;
        this.stopTimer();
        if (this.mismatchTimer) clearTimeout(this.mismatchTimer);
        this.mismatchTimer = null;
        this.boardSignature = '';
    }

    save() {
        if (!this.state) return;
        writeStorage('save', {
            version: 1,
            mode: this.mode,
            deck: this.state.deck,
            matched: [...this.state.matched],
            open: this.state.open.slice(),
            moves: this.state.moves,
            status: this.state.status,
            elapsed: Math.floor(this.elapsedSeconds())
        });
    }

    elapsedSeconds() {
        return this.elapsedBase + (this.startedAt ? (Date.now() - this.startedAt) / 1000 : 0);
    }

    startTimerIfNeeded() {
        if (this.startedAt || this.status !== 'playing') return;
        this.startedAt = Date.now();
        this.stopTimer();
        this.timerId = setInterval(() => this.renderTime(), 250);
    }

    stopTimer() {
        if (this.timerId) clearInterval(this.timerId);
        this.timerId = null;
    }

    freezeTimer() {
        this.elapsedBase = this.elapsedSeconds();
        this.startedAt = null;
        this.stopTimer();
    }

    isInProgress() {
        return this.status === 'playing' && this.state
            && (this.state.moves > 0 || this.state.open.length > 0);
    }
    confirmNewGame() {
        if (this.isInProgress() && !window.confirm(t('confirmNewGame'))) return;
        this.deal(this.mode);
    }
    changeMode(mode) {
        if (mode === this.mode) return;
        if (this.isInProgress() && !window.confirm(t('confirmMode'))) return;
        this.deal(mode);
    }
    syncModeButtons() {
        this.modeButtons.forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.mode === this.mode)));
    }

    scheduleMismatchResolve() {
        const gen = this.generation;
        if (this.mismatchTimer) clearTimeout(this.mismatchTimer);
        this.mismatchTimer = setTimeout(() => {
            if (gen !== this.generation) return;
            this.state = resolveMismatch(this.state);
            this.save();
            this.render();
        }, MISMATCH_MS);
    }

    tapCell(cell) {
        const { state, event } = flipCard(this.state, cell);
        if (event === 'ignored') return;
        this.state = state;
        this.startTimerIfNeeded();
        this.noticeElement.textContent = '';
        if (event === 'mismatch') this.scheduleMismatchResolve();
        if (event === 'won') {
            this.submitted = false;
            this.freezeTimer();
            this.noticeElement.textContent = t('cleared');
            this.save();
            this.render();
            const gen = this.generation;
            delay(900).then(() => { if (gen === this.generation) this.showResult(); });
            return;
        }
        this.save();
        this.render();
    }

    async loadRemoteLeaderboard() {
        if (!this.remote.enabled) { this.renderLeaderboard(); return; }
        const token = ++this.remoteToken;
        this.setLeaderboardStatus('loading');
        try {
            const entries = await this.remote.list();
            if (token !== this.remoteToken) return;
            this.leaderboard.remoteEntries = entries;
            this.setLeaderboardStatus('');
        } catch (error) {
            if (token !== this.remoteToken) return;
            console.warn('Failed to load the server leaderboard.', error);
            this.leaderboard.remoteEntries = null;
            this.setLeaderboardStatus('offline');
        }
        this.renderLeaderboard();
    }

    showResult() {
        this.resultTitle.textContent = t(this.status === 'won' ? 'cleared' : 'inProgress');
        this.finalMode.textContent = t(MODE_KEYS[this.mode]);
        this.finalMoves.textContent = this.state ? this.state.moves : 0;
        this.finalTime.textContent = formatSeconds(this.elapsedSeconds());
        this.renderLeaderboard();

        const awaitingName = this.status === 'won' && !this.submitted;
        this.nameForm.classList.toggle('hidden', !awaitingName);
        if (awaitingName) {
            const remembered = readStorage('playerName');
            this.playerNameInput.value = typeof remembered === 'string' ? remembered : '';
        }
        this.gameScreen.classList.add('hidden');
        this.leaderboardScreen.classList.remove('hidden');
        this.continueBtn.classList.toggle('hidden', this.status === 'won');
        if (awaitingName) this.playerNameInput.focus();
        else (this.status === 'won' ? this.newGameBtn : this.continueBtn).focus();
        this.loadRemoteLeaderboard();
    }

    setLeaderboardStatus(key) {
        this.leaderboardStatusKey = key;
        const text = key ? t(key) : '';
        if (this.leaderboardStatus.textContent !== text) this.leaderboardStatus.textContent = text;
    }

    async submitRecord(rawName) {
        if (this.status !== 'won' || this.submitted) return;
        const name = sanitizePlayerName(rawName) || DEFAULT_PLAYER_NAME;
        const result = {
            name, mode: this.mode, moves: this.state.moves,
            seconds: Math.floor(this.elapsedSeconds())
        };
        if (name !== DEFAULT_PLAYER_NAME) writeStorage('playerName', name);

        this.submitted = true;
        this.leaderboard.addEntry(result.name, result.mode, result.moves, result.seconds);
        this.nameForm.classList.add('hidden');
        this.newGameBtn.focus();
        this.renderLeaderboard();

        if (!this.remote.enabled) return;
        const token = ++this.remoteToken;
        this.setLeaderboardStatus('submitting');
        try {
            const entries = await this.remote.submit(result);
            if (token === this.remoteToken) {
                this.leaderboard.remoteEntries = entries;
                this.setLeaderboardStatus('saved');
            }
        } catch (error) {
            if (token === this.remoteToken) {
                console.warn('Failed to submit to the server leaderboard.', error);
                this.leaderboard.remoteEntries = null;
                this.setLeaderboardStatus('saveFailed');
            }
        }
        if (token === this.remoteToken) this.renderLeaderboard();
    }

    renderLeaderboard() {
        if (!this.leaderboardEntries) return;
        const entries = this.leaderboard.getTopEntries(this.mode);
        this.topRecordsTitle.textContent = t('topRecords', t(MODE_KEYS[this.mode]));
        this.leaderboardEntries.replaceChildren();
        if (entries.length === 0) {
            const empty = document.createElement('p');
            empty.className = 'entries-empty';
            empty.textContent = t('noRecords');
            this.leaderboardEntries.appendChild(empty);
            return;
        }
        entries.forEach((entry, index) => {
            const date = new Date(entry.date);
            const dateStr = `${date.getMonth() + 1}/${date.getDate()}`;
            const item = document.createElement('div');
            item.className = `entry rank-${index + 1}`;
            const rank = document.createElement('div');
            rank.className = 'entry-rank';
            rank.textContent = index + 1;
            const details = document.createElement('div');
            details.className = 'entry-details';
            const name = document.createElement('div');
            name.className = 'entry-name';
            name.textContent = entry.name;
            const score = document.createElement('div');
            score.className = 'entry-score';
            score.textContent = t('recordLine', entry.moves, formatSeconds(entry.seconds));
            const info = document.createElement('div');
            info.className = 'entry-info';
            info.textContent = dateStr;
            details.append(name, score, info);
            item.append(rank, details);
            this.leaderboardEntries.appendChild(item);
        });
    }

    showGameScreen() {
        this.gameScreen.classList.remove('hidden');
        this.leaderboardScreen.classList.add('hidden');
    }

    renderTime() {
        this.timeElement.textContent = formatSeconds(this.elapsedSeconds());
    }

    // Tiles persist across renders so the CSS flip transition can animate;
    // they are rebuilt only when the deck (mode + layout) changes.
    buildTiles() {
        const { cols, rows } = this.spec;
        const pctW = 100 / cols;
        const pctH = 100 / rows;
        const frag = document.createDocumentFragment();
        this.tiles = [];
        for (let i = 0; i < cols * rows; i++) {
            const cell = document.createElement('div');
            cell.className = 'cell' + ((rowOf(cols, i) + colOf(cols, i)) % 2 ? ' alt' : '');
            cell.style.left = colOf(cols, i) * pctW + '%';
            cell.style.top = rowOf(cols, i) * pctH + '%';
            cell.style.width = pctW + '%';
            cell.style.height = pctH + '%';
            frag.appendChild(cell);
        }
        for (let i = 0; i < cols * rows; i++) {
            const tile = document.createElement('div');
            tile.dataset.index = i;
            tile.style.left = colOf(cols, i) * pctW + '%';
            tile.style.top = rowOf(cols, i) * pctH + '%';
            tile.style.width = pctW + '%';
            tile.style.height = pctH + '%';
            const inner = document.createElement('div');
            inner.className = 'card-inner';
            const back = document.createElement('div');
            back.className = 'face card-back';
            back.textContent = '?';
            const front = document.createElement('div');
            const symbol = SYMBOLS[this.state.deck[i]];
            front.className = `face card-front sym-${this.state.deck[i]}`;
            front.textContent = symbol.glyph;
            front.style.color = symbol.color;
            inner.append(back, front);
            tile.appendChild(inner);
            tile.className = 'tile card';
            frag.appendChild(tile);
            this.tiles.push(tile);
        }
        this.boardElement.replaceChildren(frag);
    }

    render() {
        if (!this.state) return; // language init renders before the first deal
        const { cols, rows, pairs } = this.spec;
        this.boardElement.style.setProperty('--cols', cols);
        this.boardElement.style.setProperty('--rows', rows);
        const signature = `${this.mode}:${this.state.deck.join(',')}`;
        if (signature !== this.boardSignature) {
            this.boardSignature = signature;
            this.buildTiles();
        }
        for (let i = 0; i < cols * rows; i++) {
            const faceUp = this.state.matched.has(i) || this.state.open.includes(i);
            this.tiles[i].className = 'tile card'
                + (faceUp ? ' face-up' : '')
                + (this.state.matched.has(i) ? ' matched' : '');
        }
        this.movesElement.textContent = this.state.moves;
        this.pairsElement.textContent = `${pairsFound(this.state)}/${pairs}`;
        this.renderTime();
        this.statusElement.textContent = t('status', pairsFound(this.state), pairs, this.state.moves);
    }
}

let game;
if (document.getElementById('board')) {
    document.addEventListener('DOMContentLoaded', () => {
        game = new MemoryGame();
    });
}

if ('serviceWorker' in navigator && /^https:|^http:\/\/localhost/.test(location.href)) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js').catch(error => console.warn('Service worker failed.', error));
    });
}

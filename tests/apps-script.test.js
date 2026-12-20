const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Code.gs is a plain script; load its pure helpers into a sandbox (Apps Script globals are not needed for them).
const source = fs.readFileSync(path.join(__dirname, '..', 'server', 'apps-script', 'Code.gs'), 'utf8');
const sandbox = {};
vm.runInNewContext(source, sandbox);

const valid = { name: ' 민수 ', mode: 'normal', moves: 12, seconds: 95 };

test('validateSubmission_ accepts a good record and cleans the name', () => {
    assert.deepEqual({ ...sandbox.validateSubmission_(valid) },
        { name: '민수', mode: 'normal', moves: 12, seconds: 95 });
    assert.equal(sandbox.validateSubmission_({ ...valid, name: '' }).name, '익명');
    assert.equal(sandbox.validateSubmission_({ ...valid, name: 'x'.repeat(40) }).name.length, 12);
    assert.ok(sandbox.validateSubmission_({ ...valid, mode: 'hard', moves: 15 }));
    assert.ok(sandbox.validateSubmission_({ ...valid, moves: 8, seconds: 0 }));
    assert.ok(sandbox.validateSubmission_({ ...valid, seconds: 86400 }));
});

test('validateSubmission_ rejects bad modes, moves and seconds', () => {
    for (const bad of [{ mode: 'easy' }, { mode: undefined },
        { moves: 7 }, { moves: 10001 }, { moves: 12.5 }, { moves: '12' }, { moves: undefined },
        { mode: 'hard', moves: 14 },
        { seconds: -1 }, { seconds: 86401 }, { seconds: 1.5 }, { seconds: '95' }, { seconds: undefined }]) {
        assert.equal(sandbox.validateSubmission_({ ...valid, ...bad }), null, JSON.stringify(bad));
    }
});

test('topEntries_ orders by moves asc, seconds asc, newest first, per mode, keeps 20', () => {
    const row = (timestamp, name, mode, moves, seconds) => [timestamp, name, mode, moves, seconds];
    const rows = [row(1, 'a', 'normal', 12, 60), row(2, 'b', 'normal', 11, 90),
        row(3, 'c', 'normal', 12, 45), row(4, 'd', 'normal', 12, 45),
        row(5, 'h', 'hard', 24, 120), row(6, 'x', 'easy', 1, 1),
        row(7, 'y', 'normal', 7, 10), ['bad']];
    const result = sandbox.topEntries_(rows);
    assert.deepEqual(Array.from(result, e => e.name), ['b', 'd', 'c', 'a', 'h']);
    assert.equal(result[0].moves, 11);

    const many = Array.from({ length: 30 }, (_, i) => row(i + 1, `p${i}`, 'normal', 40 - i, 60));
    const top = sandbox.topEntries_(many);
    assert.equal(top.length, 20);
    assert.equal(top[0].name, 'p29', 'fewest moves first');
});

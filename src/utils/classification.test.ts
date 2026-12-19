import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyMove,
  cpToWinProbability,
  evalToBarPercent,
  evalToGraphValue,
  formatEval,
  parseUciInfoLine,
  skillLevelToElo,
  summarizeGameAnalysis,
} from './classification';
import {
  buildGamePgn,
  computeMaterialBalance,
  extractGameTimeline,
  formatClockTime,
  validateAndParseImport,
} from './pgnParser';
import type { MoveAnalysis } from '../types/chess';

test('cpToWinProbability is symmetric around 50% at 0cp', () => {
  assert.equal(Math.round(cpToWinProbability(0)), 50);
  const plus300 = cpToWinProbability(300);
  const minus300 = cpToWinProbability(-300);
  assert.ok(plus300 > 70 && plus300 < 85);
  assert.ok(Math.abs(plus300 + minus300 - 100) < 0.001);
});

test('formatEval handles centipawns, equality, and mates', () => {
  assert.equal(formatEval(0, null), '0.0');
  assert.equal(formatEval(145, null), '+1.4');
  assert.equal(formatEval(-230, null), '-2.3');
  assert.equal(formatEval(null, 3), 'M3');
  assert.equal(formatEval(null, -2), '-M2');
});

test('evalToBarPercent maps forced mates to 100 and 0', () => {
  assert.equal(evalToBarPercent(null, 2), 100);
  assert.equal(evalToBarPercent(null, -1), 0);
  assert.equal(evalToBarPercent(0, null), 50);
});

test('classifyMove grades White and Black moves accurately', () => {
  // Exact engine best move is always best
  assert.equal(
    classifyMove(
      { evalScore: 50, mateIn: null },
      { evalScore: 40, mateIn: null },
      'w',
      'e2e4',
      'e2e4'
    ),
    'best'
  );

  // Large drop for White (+200 to -300) is a blunder
  assert.equal(
    classifyMove(
      { evalScore: 200, mateIn: null },
      { evalScore: -300, mateIn: null },
      'w',
      'a2a3',
      'd2d4'
    ),
    'blunder'
  );

  // Large drop for Black (-200 to +300) is also a blunder for Black
  assert.equal(
    classifyMove(
      { evalScore: -200, mateIn: null },
      { evalScore: 300, mateIn: null },
      'b',
      'h7h6',
      'd7d5'
    ),
    'blunder'
  );

  // Moderate drop (~100cp from equal) is inaccuracy/mistake
  const cls = classifyMove(
    { evalScore: 0, mateIn: null },
    { evalScore: -110, mateIn: null },
    'w',
    'h2h3',
    'e2e4'
  );
  assert.ok(cls === 'inaccuracy' || cls === 'mistake');
});

test('parseUciInfoLine flips sign for Black side to move', () => {
  const whiteLine =
    'info depth 14 seldepth 19 multipv 1 score cp 125 nodes 40000 pv e2e4 e7e5 g1f3';
  const parsedWhite = parseUciInfoLine(whiteLine, 'w');
  assert.ok(parsedWhite);
  assert.equal(parsedWhite.evalScore, 125);
  assert.equal(parsedWhite.bestMoveUci, 'e2e4');
  assert.equal(parsedWhite.depth, 14);

  const blackLine =
    'info depth 12 score cp 180 pv d7d5 e4d5';
  const parsedBlack = parseUciInfoLine(blackLine, 'b');
  assert.ok(parsedBlack);
  assert.equal(parsedBlack.evalScore, -180);
  assert.equal(parsedBlack.bestMoveUci, 'd7d5');

  const mateLine = 'info depth 15 score mate 3 pv d8h4 g2g3 h4e4';
  const parsedMateBlack = parseUciInfoLine(mateLine, 'b');
  assert.ok(parsedMateBlack);
  assert.equal(parsedMateBlack.mateIn, -3);
});

test('skillLevelToElo maps 1..20 cleanly to 800..3000', () => {
  assert.equal(skillLevelToElo(1), 800);
  assert.equal(skillLevelToElo(20), 3000);
  assert.ok(skillLevelToElo(10) > 1700 && skillLevelToElo(10) < 2000);
});

test('evalToGraphValue clamps values to [-10, 10]', () => {
  assert.equal(evalToGraphValue(2500, null), 10);
  assert.equal(evalToGraphValue(-1800, null), -10);
  assert.equal(evalToGraphValue(null, 2), 10);
  assert.equal(evalToGraphValue(null, -4), -10);
});

test('summarizeGameAnalysis aggregates White and Black accuracy and counts', () => {
  const analyses: MoveAnalysis[] = [
    { ply: 0, fen: 'start', moveSan: 'Start', moveUci: '', evalScore: 20, mateIn: null, bestMoveUci: 'e2e4' },
    { ply: 1, fen: 'f1', moveSan: 'e4', moveUci: 'e2e4', evalScore: 25, mateIn: null, bestMoveUci: 'e7e5', classification: 'best' },
    { ply: 2, fen: 'f2', moveSan: 'f6', moveUci: 'f7f6', evalScore: 350, mateIn: null, bestMoveUci: 'd2d4', classification: 'blunder' },
  ];
  const summary = summarizeGameAnalysis(analyses);
  assert.equal(summary.white.counts.best, 1);
  assert.equal(summary.black.counts.blunder, 1);
  assert.ok(summary.white.accuracy > 95);
  assert.ok(summary.black.accuracy < 60);
});

test('validateAndParseImport strictly validates PGN and FEN inputs', () => {
  const emptyRes = validateAndParseImport('   ');
  assert.equal(emptyRes.ok, false);

  const junkRes = validateAndParseImport('hello world not chess');
  assert.equal(junkRes.ok, false);

  const badFen = validateAndParseImport('8/8/8/8/8/8/8 w - - 0 1');
  assert.equal(badFen.ok, false);

  const validFen = validateAndParseImport(
    'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3'
  );
  assert.equal(validFen.ok, true);
  if (validFen.ok) {
    assert.equal(validFen.kind, 'fen');
    assert.equal(validFen.plies.length, 1);
  }

  const validPgn = validateAndParseImport('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6');
  assert.equal(validPgn.ok, true);
  if (validPgn.ok) {
    assert.equal(validPgn.kind, 'pgn');
    assert.equal(validPgn.plies.length, 7); // ply 0 + 6 moves
    assert.equal(validPgn.plies[1].moveSan, 'e4');
    assert.equal(validPgn.plies[6].moveSan, 'a6');
    assert.equal(validPgn.whitePlayer, 'White');
    assert.equal(validPgn.blackPlayer, 'Black');
  }

  const scholarsMate = validateAndParseImport(
    '1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7#'
  );
  assert.equal(scholarsMate.ok, true);
  if (scholarsMate.ok) {
    assert.equal(scholarsMate.whitePlayer, 'White');
    assert.equal(scholarsMate.blackPlayer, 'Black');
    assert.equal(scholarsMate.result, '1-0');
  }
});

test('buildGamePgn and extractGameTimeline round-trip cleanly', () => {
  const pgn = buildGamePgn(['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#'], {
    Event: 'Test',
    White: 'Alice',
    Black: 'Bob',
    Result: '1-0',
  });
  const timeline = extractGameTimeline(pgn);
  assert.equal(timeline.plies.length, 8);
  assert.equal(timeline.plies[7].moveSan, 'Qxf7#');
  assert.equal(timeline.headers.White, 'Alice');
});

test('computeMaterialBalance tracks captures and score accurately', () => {
  // White has an extra queen
  const bal = computeMaterialBalance('4k3/8/8/8/8/8/8/3QK3 w - - 0 1');
  assert.equal(bal.whiteAdvantage, 9);
  assert.ok(bal.capturedByWhite.includes('q'));
});

test('formatClockTime formats standard and low-time displays', () => {
  assert.equal(formatClockTime(300), '5:00');
  assert.equal(formatClockTime(65), '1:05');
  assert.equal(formatClockTime(4.3), '0:04.3');
  assert.equal(formatClockTime(0), '0:00');
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getQuestionsByUnits, getUnitMeta, SOCIAL_QUESTIONS, SOCIAL_UNITS } from '../src/learning/questions.ts';
import {
  applySessionToSave,
  createBusStopSession,
  createLessonSession,
  createRescueSession,
  submitAnswer,
} from '../src/learning/session.ts';
import type { BusStopZone, SaveData, StudySessionState } from '../src/types/game.ts';

const stop: BusStopZone = {
  id: 'history-stop',
  name: '歴史資料館前',
  landmark: '歴史資料館',
  themeUnitId: 'S02',
  x: 0,
  z: 0,
  heading: 0,
  length: 18,
  width: 4,
  order: 1,
};

function answerCurrent(session: StudySessionState, correct = true, usedHint = false) {
  const question = session.questions[session.currentIndex];
  const index = correct ? question.answerIndex : (question.answerIndex + 1) % 4;
  return submitAnswer(session, index, usedHint);
}

function makeSave(): SaveData {
  return {
    version: 1,
    coins: 100,
    totalCoinsEarned: 140,
    unlockedBuses: ['community'],
    selectedBusId: 'community',
    totalDistanceKm: 5,
    totalStopsServed: 2,
    questionsAnswered: 12,
    questionsCorrect: 8,
    wrongQuestionIds: ['S01-01', 'S02-01', 'S04-25'],
    masteredQuestionIds: ['S03-01'],
    unitCorrectCounts: { S01: 3, S02: 2, S03: 2, S04: 1 },
    settings: {
      controlStyle: 'wheel',
      defaultTransmission: 'AT',
      textScale: 1,
      reduceMotion: false,
      soundEnabled: true,
      volume: 0.5,
      guestMode: false,
    },
    updatedAt: '2025-01-01T00:00:00.000Z',
  };
}

test('question bank covers all four units and has balanced answer slots', () => {
  assert.deepEqual(SOCIAL_UNITS.map((unit) => unit.id), ['S01', 'S02', 'S03', 'S04']);
  assert.equal(SOCIAL_QUESTIONS.length, 100);
  assert.equal(new Set(SOCIAL_QUESTIONS.map(({ id }) => id)).size, 100);
  const distribution = [0, 0, 0, 0];

  for (const unit of SOCIAL_UNITS) {
    assert.deepEqual(getUnitMeta(unit.id), unit);
    assert.equal(unit.code, unit.id);
    const questions = getQuestionsByUnits([unit.id]);
    const expectedIds = Array.from({ length: 25 }, (_, index) =>
      `${unit.id}-${String(index + 1).padStart(2, '0')}`);
    assert.deepEqual(questions.map(({ id }) => id).sort(), expectedIds);
    const unitDistribution = [0, 0, 0, 0];
    const difficultyCounts = { basic: 0, standard: 0, challenge: 0 };

    for (const question of questions) {
      const { id, choices, answerIndex, prompt, hint, explanation, keyword, difficulty } = question;
      assert.equal(choices.length, 4, id);
      assert.equal(new Set(choices.map((text) => text.trim())).size, 4, id);
      for (const text of [...choices, prompt, hint, explanation, keyword]) {
        assert.ok(text.trim().length > 0, id);
      }
      assert.ok(Number.isInteger(answerIndex) && answerIndex >= 0 && answerIndex < 4, id);
      distribution[answerIndex]++;
      unitDistribution[answerIndex]++;
      difficultyCounts[difficulty]++;
    }

    assert.ok(unitDistribution.every((count) => count === 6 || count === 7));
    assert.deepEqual(difficultyCounts, { basic: 10, standard: 10, challenge: 5 });
  }

  assert.deepEqual(distribution, [25, 25, 25, 25]);
  assert.deepEqual(getQuestionsByUnits([]), []);
  assert.equal(getQuestionsByUnits(['S01', 'S03', 'S01']).length, 50);
});

test('lesson sessions prioritize wrong, then unmastered, then mastered questions', () => {
  const reviewIds = ['S01-03', 'S01-06'];
  const unmasteredId = 'S01-08';
  const masteredIds = getQuestionsByUnits(['S01'])
    .map(({ id }) => id)
    .filter((id) => id !== unmasteredId);
  const session = createLessonSession(['S01', 'S01'], [...reviewIds, 'S02-01'], masteredIds);
  const ids = session.questions.map(({ id }) => id);

  assert.equal(session.mode, 'lesson');
  assert.deepEqual(session.unitIds, ['S01']);
  assert.equal(ids.length, 5);
  assert.equal(new Set(ids).size, 5);
  assert.deepEqual(new Set(ids.slice(0, 2)), new Set(reviewIds));
  assert.equal(ids[2], unmasteredId);
  assert.ok(ids.slice(3).every((id) => masteredIds.includes(id)));
  assert.equal(session.currentIndex, 0);
  assert.deepEqual(session.answers, []);
  assert.equal(session.completed, false);
  assert.equal(session.coinsEarned, 0);
  assert.equal(session.fuelRestored, 0);

  assert.equal(createLessonSession(['S01'], reviewIds, [], 1).questions.length, 1);
  assert.equal(createLessonSession(['S01'], [], [], 100).questions.length, 25);
  assert.equal(createLessonSession(['S01'], [], [], 0).completed, true);
  assert.equal(createLessonSession([], [], []).completed, true);
});

test('bus-stop session matches the unit, prioritizes its missed question, and keeps stop details', () => {
  const session = createBusStopSession(stop, ['S01-01', 'S02-02'], 'perfect', 1.5);

  assert.equal(session.mode, 'bus-stop');
  assert.deepEqual(session.unitIds, ['S02']);
  assert.deepEqual(session.questions.map(({ id }) => id), ['S02-02']);
  assert.equal(session.busStopId, stop.id);
  assert.equal(session.busStopName, stop.name);
  assert.equal(session.parkingQuality, 'perfect');
  assert.equal(session.fareMultiplier, 1.5);
  assert.equal(session.completed, false);
  assert.equal(createBusStopSession(stop, ['S01-01'], 'good', 1).questions[0].unitId, 'S02');
});

test('rescue session picks one basic or standard question and can review any unit', () => {
  for (const { id } of SOCIAL_UNITS) {
    const reviewId = `${id}-11`;
    const session = createRescueSession([`${id}-25`, reviewId]);
    assert.equal(session.mode, 'rescue');
    assert.deepEqual(session.questions.map((question) => question.id), [reviewId]);
    assert.deepEqual(session.unitIds, SOCIAL_UNITS.map((unit) => unit.id));
    assert.equal(session.completed, false);
  }

  const fallback = createRescueSession(['S03-25']);
  assert.equal(fallback.questions.length, 1);
  assert.notEqual(fallback.questions[0].difficulty, 'challenge');
});

test('lesson rewards include hint reduction, escalating streaks, and the full-clear bonus', () => {
  const initial = createLessonSession(['S01'], [], [], 3);
  const first = answerCurrent(initial);
  const second = answerCurrent(first, true, true);
  const completed = answerCurrent(second);

  assert.equal(initial.currentIndex, 0);
  assert.deepEqual(initial.answers, []);
  assert.equal(first.currentIndex, 1);
  assert.equal(first.completed, false);
  assert.deepEqual(first.answers[0], {
    questionId: initial.questions[0].id,
    unitId: 'S01',
    selectedIndex: initial.questions[0].answerIndex,
    correctIndex: initial.questions[0].answerIndex,
    correct: true,
    usedHint: false,
    coinsAwarded: 18,
  });
  assert.equal(second.answers[1].usedHint, true);
  assert.deepEqual(completed.answers.map(({ coinsAwarded }) => coinsAwarded), [18, 16, 51]);
  assert.equal(completed.coinsEarned, 85);
  assert.equal(completed.fuelRestored, 0);
  assert.equal(completed.streak, 3);
  assert.equal(completed.maxStreak, 3);
  assert.equal(completed.currentIndex, 3);
  assert.equal(completed.completed, true);
  assert.equal(submitAnswer(completed, 0, false), completed);
});

test('a missed lesson answer resets the current streak and prevents a full-clear bonus', () => {
  const initial = createLessonSession(['S01'], [], [], 4);
  const streak = answerCurrent(answerCurrent(initial));
  const missed = answerCurrent(streak, false, true);
  const completed = answerCurrent(missed);

  assert.equal(missed.streak, 0);
  assert.equal(missed.maxStreak, 2);
  assert.equal(missed.answers[2].correct, false);
  assert.equal(missed.answers[2].usedHint, true);
  assert.equal(completed.streak, 1);
  assert.equal(completed.maxStreak, 2);
  assert.deepEqual(completed.answers.map(({ coinsAwarded }) => coinsAwarded), [18, 22, 0, 18]);
  assert.equal(completed.coinsEarned, 58);
  assert.equal(completed.fuelRestored, 0);
  assert.equal(completed.completed, true);
});

test('an invalid choice does not consume a question', () => {
  const session = createLessonSession(['S01'], [], []);
  for (const index of [-1, 4, 1.5, NaN]) {
    assert.equal(submitAnswer(session, index, false), session);
  }
});

test('bus-stop rewards round fare and parking bonuses, and restore fuel after either outcome', () => {
  const good = answerCurrent(createBusStopSession(stop, [], 'good', 1.5));
  assert.equal(good.coinsEarned, 33);
  assert.equal(good.fuelRestored, 45);

  const perfect = answerCurrent(createBusStopSession(stop, [], 'perfect', 1.5));
  assert.equal(perfect.coinsEarned, 45);
  assert.equal(perfect.fuelRestored, 45);

  const hinted = answerCurrent(createBusStopSession(stop, [], 'perfect', 1.5), true, true);
  assert.equal(hinted.coinsEarned, 32);
  assert.equal(hinted.fuelRestored, 45);

  const defaultFare = answerCurrent({ ...createBusStopSession(stop, [], 'good', 2), fareMultiplier: undefined });
  assert.equal(defaultFare.coinsEarned, 22);

  const missed = answerCurrent(createBusStopSession(stop, [], 'perfect', 2), false);
  assert.equal(missed.coinsEarned, 0);
  assert.equal(missed.fuelRestored, 15);
  assert.ok([good, perfect, hinted, defaultFare, missed].every((session) => session.completed));
});

test('rescue rewards restore fuel even when the answer is wrong', () => {
  const session = createRescueSession([]);
  const correct = answerCurrent(session, true, true);
  const wrong = answerCurrent(session, false);

  assert.equal(correct.coinsEarned, 10);
  assert.equal(correct.fuelRestored, 45);
  assert.equal(correct.completed, true);
  assert.equal(wrong.coinsEarned, 0);
  assert.equal(wrong.fuelRestored, 20);
  assert.equal(wrong.completed, true);
});

test('applying a lesson updates totals, review, and mastery without mutating inputs', () => {
  const save = makeSave();
  const originalSave = structuredClone(save);
  let session = createLessonSession(['S01', 'S02', 'S03'], ['S01-01', 'S02-01', 'S03-01'], [], 3);
  for (const question of session.questions) {
    session = answerCurrent(session, question.id !== 'S03-01', question.id === 'S02-01');
  }

  const originalSession = structuredClone(session);
  const before = Date.now();
  const updated = applySessionToSave(save, session);

  assert.equal(updated.coins, 100 + session.coinsEarned);
  assert.equal(updated.totalCoinsEarned, 140 + session.coinsEarned);
  assert.equal(updated.questionsAnswered, 15);
  assert.equal(updated.questionsCorrect, 10);
  assert.deepEqual(updated.wrongQuestionIds, ['S04-25', 'S03-01']);
  assert.deepEqual(updated.masteredQuestionIds, ['S03-01', 'S01-01']);
  assert.deepEqual(updated.unitCorrectCounts, { S01: 4, S02: 3, S03: 2, S04: 1 });
  assert.equal(updated.totalStopsServed, 2);
  assert.ok(Date.parse(updated.updatedAt) >= before);
  assert.deepEqual(save, originalSave);
  assert.deepEqual(session, originalSession);
  assert.equal(updated.totalDistanceKm, save.totalDistanceKm);
  assert.deepEqual(updated.settings, save.settings);
});

test('applying a missed bus-stop answer serves a stop and does not duplicate a missed question', () => {
  const save = makeSave();
  const missed = answerCurrent(createBusStopSession(stop, ['S02-01'], 'good', 1), false);
  const updated = applySessionToSave(save, missed);

  assert.equal(updated.totalStopsServed, 3);
  assert.equal(updated.questionsAnswered, 13);
  assert.equal(updated.questionsCorrect, 8);
  assert.deepEqual(updated.wrongQuestionIds, save.wrongQuestionIds);
  assert.equal(updated.coins, save.coins);
});

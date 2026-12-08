import type {
  BusStopZone,
  SaveData,
  SocialQuestion,
  SocialUnitId,
  StudyAnswerRecord,
  StudyMode,
  StudySessionState,
} from '../types/game.ts';
import { getQuestionsByUnits, SOCIAL_QUESTIONS, SOCIAL_UNITS } from './questions.ts';

function shuffle<T>(items: T[]): T[] {
  const shuffled = [...items];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const other = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[other]] = [shuffled[other], shuffled[i]];
  }
  return shuffled;
}

function selectQuestions(
  questions: SocialQuestion[],
  wrongIds: string[],
  masteredIds: string[],
  count: number,
): SocialQuestion[] {
  const wrong = new Set(wrongIds);
  const mastered = new Set(masteredIds);
  const review: SocialQuestion[] = [];
  const unmastered: SocialQuestion[] = [];
  const remaining: SocialQuestion[] = [];

  for (const question of questions) {
    if (wrong.has(question.id)) {
      review.push(question);
    } else if (mastered.has(question.id)) {
      remaining.push(question);
    } else {
      unmastered.push(question);
    }
  }

  return [...shuffle(review), ...shuffle(unmastered), ...shuffle(remaining)]
    .slice(0, Math.max(0, count));
}

function createSession(
  mode: StudyMode,
  unitIds: SocialUnitId[],
  questions: SocialQuestion[],
): StudySessionState {
  return {
    id: globalThis.crypto.randomUUID(),
    mode,
    unitIds: [...new Set(unitIds)],
    questions,
    currentIndex: 0,
    answers: [],
    streak: 0,
    maxStreak: 0,
    coinsEarned: 0,
    fuelRestored: 0,
    completed: questions.length === 0,
  };
}

export function createLessonSession(
  unitIds: SocialUnitId[],
  wrongIds: string[],
  masteredIds: string[],
  count = 5,
): StudySessionState {
  const questions = selectQuestions(getQuestionsByUnits(unitIds), wrongIds, masteredIds, count);
  return createSession('lesson', unitIds, questions);
}

export function createBusStopSession(
  stop: BusStopZone,
  wrongIds: string[],
  parkingQuality: 'good' | 'perfect',
  fareMultiplier: number,
): StudySessionState {
  const unitIds = [stop.themeUnitId];
  const questions = selectQuestions(getQuestionsByUnits(unitIds), wrongIds, [], 1);
  return {
    ...createSession('bus-stop', unitIds, questions),
    busStopId: stop.id,
    busStopName: stop.name,
    parkingQuality,
    fareMultiplier,
  };
}

export function createRescueSession(wrongIds: string[]): StudySessionState {
  const unitIds = SOCIAL_UNITS.map((unit) => unit.id);
  const eligible = SOCIAL_QUESTIONS.filter((question) => question.difficulty !== 'challenge');
  return createSession('rescue', unitIds, selectQuestions(eligible, wrongIds, [], 1));
}

export function submitAnswer(
  session: StudySessionState,
  selectedIndex: number,
  usedHint: boolean,
): StudySessionState {
  const question = session.questions[session.currentIndex];
  if (session.completed || !question || !Number.isInteger(selectedIndex)
    || selectedIndex < 0 || selectedIndex >= question.choices.length) {
    return session;
  }

  const correct = selectedIndex === question.answerIndex;
  const streak = correct ? session.streak + 1 : 0;
  const currentIndex = session.currentIndex + 1;
  const completed = currentIndex === session.questions.length;
  let coinsAwarded = 0;
  let fuelRestored = 0;

  switch (session.mode) {
    case 'lesson':
      if (correct) {
        coinsAwarded = (usedHint ? 12 : 18) + 4 * (streak - 1);
        if (completed && streak === session.questions.length) {
          coinsAwarded += 25;
        }
      }
      break;
    case 'bus-stop':
      if (correct) {
        const parkingMultiplier = session.parkingQuality === 'perfect' ? 1.35 : 1;
        coinsAwarded = Math.round((usedHint ? 16 : 22) * (session.fareMultiplier ?? 1) * parkingMultiplier);
      }
      fuelRestored = correct ? 45 : 15;
      break;
    case 'rescue':
      coinsAwarded = correct ? 10 : 0;
      fuelRestored = correct ? 45 : 20;
      break;
  }

  const answer: StudyAnswerRecord = {
    questionId: question.id,
    unitId: question.unitId,
    selectedIndex,
    correctIndex: question.answerIndex,
    correct,
    usedHint,
    coinsAwarded,
  };

  return {
    ...session,
    currentIndex,
    answers: [...session.answers, answer],
    streak,
    maxStreak: Math.max(streak, session.maxStreak),
    coinsEarned: session.coinsEarned + coinsAwarded,
    fuelRestored: session.fuelRestored + fuelRestored,
    completed,
  };
}

export function applySessionToSave(save: SaveData, session: StudySessionState): SaveData {
  const wrong = new Set(save.wrongQuestionIds);
  const mastered = new Set(save.masteredQuestionIds);
  const unitCorrectCounts = { ...save.unitCorrectCounts };
  let questionsCorrect = save.questionsCorrect;

  for (const answer of session.answers) {
    if (answer.correct) {
      wrong.delete(answer.questionId);
      if (!answer.usedHint) {
        mastered.add(answer.questionId);
      }
      unitCorrectCounts[answer.unitId] = (unitCorrectCounts[answer.unitId] ?? 0) + 1;
      questionsCorrect++;
    } else {
      wrong.add(answer.questionId);
    }
  }

  return {
    ...save,
    coins: save.coins + session.coinsEarned,
    totalCoinsEarned: save.totalCoinsEarned + session.coinsEarned,
    questionsAnswered: save.questionsAnswered + session.answers.length,
    questionsCorrect,
    wrongQuestionIds: [...wrong],
    masteredQuestionIds: [...mastered],
    unitCorrectCounts,
    totalStopsServed: save.totalStopsServed + (session.mode === 'bus-stop' ? 1 : 0),
    updatedAt: new Date().toISOString(),
  };
}

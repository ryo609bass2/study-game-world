import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  Difficulty,
  SaveData,
  SocialQuestion,
  SocialUnitId,
  SocialUnitMeta,
  StudyAnswerRecord,
  StudyMode,
  StudySessionState,
} from '../types/game.ts';

export interface StudyModalProps {
  units: SocialUnitMeta[];
  session: StudySessionState | null;
  save: SaveData;
  onStartLesson: (unitIds: SocialUnitId[]) => void;
  onAnswer: (selectedIndex: number, usedHint: boolean) => void;
  onCompleteAndClose: () => void;
  onClose: () => void;
}

const DIFFICULTY_META: Record<Difficulty, { label: string; className: string }> = {
  basic: { label: '基礎', className: 'is-basic' },
  standard: { label: '標準', className: 'is-standard' },
  challenge: { label: '発展', className: 'is-challenge' },
};

function getModeTitle(mode: StudyMode, busStopName?: string): string {
  switch (mode) {
    case 'bus-stop':
      return busStopName ? `バス停クイズ: ${busStopName}` : 'バス停クイズ';
    case 'rescue':
      return 'レスキュー給油クイズ';
    case 'lesson':
    default:
      return '社会科教習 5問セット';
  }
}

function countWrongForUnit(wrongIds: string[], unitId: SocialUnitId): number {
  const prefix = unitId.toUpperCase();
  return wrongIds.filter((qid) => qid.toUpperCase().startsWith(prefix)).length;
}

export function StudyModal(props: StudyModalProps) {
  const {
    units,
    session,
    save,
    onStartLesson,
    onAnswer,
    onCompleteAndClose,
    onClose,
  } = props;

  const allUnitIds = useMemo(() => units.map((u) => u.id), [units]);
  const [selectedUnits, setSelectedUnits] = useState<SocialUnitId[]>(() =>
    units.map((u) => u.id),
  );

  // Local feedback gate so students always read the explanation before advancing or viewing summary
  const sessionId = session?.id ?? null;
  const [trackedSessionId, setTrackedSessionId] = useState<string | null>(sessionId);
  const [acknowledgedCount, setAcknowledgedCount] = useState(0);
  const [showHint, setShowHint] = useState(false);

  if (sessionId !== trackedSessionId) {
    setTrackedSessionId(sessionId);
    setAcknowledgedCount(0);
    setShowHint(false);
  }

  // Keep selectedUnits valid if units list arrives/changes
  useEffect(() => {
    setSelectedUnits((prev) => {
      const valid = prev.filter((id) => allUnitIds.includes(id));
      return valid.length > 0 ? valid : allUnitIds;
    });
  }, [allUnitIds]);

  const unitMap = useMemo(() => {
    const map = new Map<SocialUnitId, SocialUnitMeta>();
    for (const unit of units) {
      map.set(unit.id, unit);
    }
    return map;
  }, [units]);

  const effectiveAck = session ? Math.min(acknowledgedCount, session.answers.length) : 0;
  const isShowingFeedback = session !== null && session.answers.length > effectiveAck;
  const isShowingSummary =
    session !== null &&
    session.completed &&
    !isShowingFeedback &&
    effectiveAck >= session.questions.length;
  const isAnswering =
    session !== null &&
    !isShowingFeedback &&
    !isShowingSummary &&
    effectiveAck < session.questions.length;

  const activeQuestion: SocialQuestion | null =
    session && (isShowingFeedback || isAnswering)
      ? session.questions[effectiveAck] ?? null
      : null;
  const activeAnswer =
    session && isShowingFeedback ? session.answers[effectiveAck] ?? null : null;

  const handleSelectChoice = useCallback(
    (index: number) => {
      if (!isAnswering || !activeQuestion) return;
      onAnswer(index, showHint);
    },
    [isAnswering, activeQuestion, onAnswer, showHint],
  );

  const handleAdvance = useCallback(() => {
    if (!isShowingFeedback) return;
    setAcknowledgedCount((prev) => prev + 1);
    setShowHint(false);
  }, [isShowingFeedback]);

  // Keyboard shortcuts: 1-4 to answer, Enter to advance, Escape to close setup/summary
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }

      if (isAnswering && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        handleSelectChoice(Number(e.key) - 1);
        return;
      }

      if (isShowingFeedback && e.key === 'Enter') {
        e.preventDefault();
        handleAdvance();
        return;
      }

      if (e.key === 'Escape') {
        if (session === null) {
          e.preventDefault();
          onClose();
        } else if (isShowingSummary) {
          e.preventDefault();
          onCompleteAndClose();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isAnswering,
    isShowingFeedback,
    isShowingSummary,
    session,
    handleSelectChoice,
    handleAdvance,
    onClose,
    onCompleteAndClose,
  ]);

  const toggleUnit = (unitId: SocialUnitId) => {
    setSelectedUnits((prev) => {
      if (prev.includes(unitId)) {
        if (prev.length === 1) return prev; // Keep at least 1 unit selected
        return prev.filter((id) => id !== unitId);
      }
      return [...prev, unitId];
    });
  };

  const selectAllUnits = () => {
    setSelectedUnits(allUnitIds);
  };

  const isAllSelected =
    allUnitIds.length > 0 && selectedUnits.length === allUnitIds.length;

  // --- View 1: Lesson Setup (session === null) ---
  if (session === null) {
    const totalWrong = save.wrongQuestionIds.length;
    return (
      <div
        className="sb-modal-backdrop"
        role="presentation"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          className="sb-modal sb-study-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sb-study-setup-title"
        >
          <header className="sb-modal-header">
            <div>
              <span className="sb-modal-kicker">社会科教習モード</span>
              <h2 id="sb-study-setup-title" className="sb-modal-title">
                学習する単元をえらぼう
              </h2>
            </div>
            <div className="sb-modal-header-right">
              <div className="sb-coin-pill">
                <span aria-hidden="true">🪙</span>
                <span>{save.coins.toLocaleString('ja-JP')} コイン</span>
              </div>
              <button
                type="button"
                className="sb-modal-close"
                aria-label="閉じる"
                onClick={onClose}
              >
                ×
              </button>
            </div>
          </header>

          <div className="sb-modal-body">
            <div className="sb-study-setup-bar">
              <p className="sb-study-setup-lead">
                5問セットに挑戦してコインを貯めよう！まちがえた問題（現在{' '}
                <strong>{totalWrong}問</strong>）は優先してふくしゅうできます。
              </p>
              <button
                type="button"
                className={`sb-btn sb-btn-pill ${isAllSelected ? 'is-selected' : ''}`}
                onClick={selectAllUnits}
              >
                全単元ミックス
              </button>
            </div>

            <div className="sb-unit-grid">
              {units.map((unit) => {
                const checked = selectedUnits.includes(unit.id);
                const correctCount = save.unitCorrectCounts[unit.id] ?? 0;
                const wrongCount = countWrongForUnit(save.wrongQuestionIds, unit.id);
                return (
                  <button
                    key={unit.id}
                    type="button"
                    className={`sb-unit-card ${checked ? 'is-selected' : ''}`}
                    style={{ borderLeftColor: unit.color }}
                    aria-pressed={checked}
                    onClick={() => toggleUnit(unit.id)}
                  >
                    <div className="sb-unit-card-top">
                      <span
                        className="sb-unit-code"
                        style={{ backgroundColor: unit.color }}
                      >
                        {unit.code}
                      </span>
                      <span className="sb-unit-check" aria-hidden="true">
                        {checked ? '✓ 選択中' : '選択する'}
                      </span>
                    </div>
                    <strong className="sb-unit-name">{unit.name}</strong>
                    <p className="sb-unit-desc">{unit.description}</p>
                    <div className="sb-unit-stats">
                      <span className="sb-unit-stat">正解 {correctCount}問</span>
                      <span
                        className={`sb-unit-stat ${wrongCount > 0 ? 'is-review' : ''}`}
                      >
                        ふくしゅう {wrongCount}問
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <footer className="sb-modal-footer">
            <button type="button" className="sb-btn sb-btn-ghost" onClick={onClose}>
              運転にもどる
            </button>
            <button
              type="button"
              className="sb-btn sb-btn-gold sb-btn-lg"
              disabled={selectedUnits.length === 0}
              onClick={() => onStartLesson(selectedUnits)}
            >
              5問チャレンジをはじめる
            </button>
          </footer>
        </div>
      </div>
    );
  }

  // --- View 2: Summary (after user acknowledged final explanation) ---
  if (isShowingSummary) {
    const totalQuestions = session.questions.length;
    const correctCount = session.answers.filter((a) => a.correct).length;
    const missedItems = session.answers
      .map((answer, idx) => ({
        answer,
        question: session.questions[idx],
      }))
      .filter(
        (entry): entry is { answer: StudyAnswerRecord; question: SocialQuestion } =>
          !entry.answer.correct && entry.question !== undefined,
      );

    return (
      <div className="sb-modal-backdrop" role="presentation">
        <div
          className="sb-modal sb-study-modal sb-study-summary"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sb-study-summary-title"
        >
          <header className="sb-modal-header">
            <div>
              <span className="sb-mode-badge is-summary">
                {getModeTitle(session.mode, session.busStopName)}
              </span>
              <h2 id="sb-study-summary-title" className="sb-modal-title">
                {correctCount === totalQuestions
                  ? 'パーフェクト！すばらしい結果です！'
                  : correctCount > 0
                    ? 'おつかれさま！学習おわり！'
                    : 'つぎのチャレンジでリベンジしよう！'}
              </h2>
            </div>
            <button
              type="button"
              className="sb-modal-close"
              aria-label="閉じる"
              onClick={onCompleteAndClose}
            >
              ×
            </button>
          </header>

          <div className="sb-modal-body">
            <div className="sb-summary-grid">
              <div className="sb-summary-card">
                <span className="sb-summary-label">スコア</span>
                <strong className="sb-summary-value">
                  {correctCount} / {totalQuestions} 問正解
                </strong>
              </div>
              <div className="sb-summary-card">
                <span className="sb-summary-label">最大連続正解</span>
                <strong className="sb-summary-value">{session.maxStreak} 連続</strong>
              </div>
              <div className="sb-summary-card is-gold">
                <span className="sb-summary-label">獲得コイン</span>
                <strong className="sb-summary-value">
                  +{session.coinsEarned.toLocaleString('ja-JP')} コイン
                </strong>
              </div>
              {session.fuelRestored > 0 ? (
                <div className="sb-summary-card is-fuel">
                  <span className="sb-summary-label">燃料回復</span>
                  <strong className="sb-summary-value">
                    +{Math.round(session.fuelRestored)}%
                  </strong>
                </div>
              ) : null}
            </div>

            {missedItems.length > 0 ? (
              <section className="sb-review-section" aria-label="まちがえた問題のふりかえり">
                <h3 className="sb-review-heading">
                  ふりかえりメモ（{missedItems.length}問）
                </h3>
                <ul className="sb-review-list">
                  {missedItems.map(({ question }) => (
                    <li key={question.id} className="sb-review-item">
                      <p className="sb-review-prompt">{question.prompt}</p>
                      <div className="sb-review-answer-row">
                        <span className="sb-review-correct">
                          正解: {question.choices[question.answerIndex]}
                        </span>
                        <span className="sb-keyword-pill">{question.keyword}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ) : (
              <div className="sb-perfect-note">
                全問せいかい！まちがえた問題はありませんでした。
              </div>
            )}
          </div>

          <footer className="sb-modal-footer">
            {session.mode === 'lesson' ? (
              <button
                type="button"
                className="sb-btn sb-btn-secondary"
                onClick={() => onStartLesson(session.unitIds)}
              >
                もう1セット学ぶ
              </button>
            ) : null}
            <button
              type="button"
              className="sb-btn sb-btn-gold sb-btn-lg"
              onClick={onCompleteAndClose}
            >
              運転にもどる
            </button>
          </footer>
        </div>
      </div>
    );
  }

  // --- View 3: Question Answering & Immediate Feedback ---
  if (!activeQuestion) return null;

  const totalQuestions = session.questions.length;
  const questionNumber = effectiveAck + 1;
  const progressPct = Math.round(
    ((effectiveAck + (isShowingFeedback ? 1 : 0)) / Math.max(1, totalQuestions)) * 100,
  );
  const unitMeta = unitMap.get(activeQuestion.unitId);
  const diffMeta = DIFFICULTY_META[activeQuestion.difficulty];
  const isFinalQuestion = questionNumber >= totalQuestions;

  return (
    <div className="sb-modal-backdrop" role="presentation">
      <div
        className="sb-modal sb-study-modal sb-study-active"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sb-question-prompt"
      >
        <header className="sb-modal-header sb-study-header">
          <div className="sb-study-header-top">
            <span className={`sb-mode-badge is-${session.mode}`}>
              {getModeTitle(session.mode, session.busStopName)}
            </span>
            <div className="sb-study-meta-pills">
              <span className="sb-progress-label">
                第 {questionNumber} / {totalQuestions} 問
              </span>
              {session.streak > 0 ? (
                <span className="sb-streak-pill">🔥 {session.streak} 連続正解</span>
              ) : null}
            </div>
            <button
              type="button"
              className="sb-modal-close"
              aria-label="閉じる"
              onClick={onClose}
            >
              ×
            </button>
          </div>

          <div
            className="sb-progress-track"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progressPct}
          >
            <div className="sb-progress-fill" style={{ width: `${progressPct}%` }} />
          </div>
        </header>

        <div className="sb-modal-body">
          <div className="sb-question-tags">
            {unitMeta ? (
              <span
                className="sb-unit-pill"
                style={{ backgroundColor: unitMeta.color }}
              >
                {unitMeta.shortName}
              </span>
            ) : (
              <span className="sb-unit-pill">{activeQuestion.unitId}</span>
            )}
            <span className={`sb-diff-pill ${diffMeta.className}`}>
              {diffMeta.label}
            </span>
            {session.parkingQuality === 'perfect' ? (
              <span className="sb-bonus-pill">パーフェクト停車ボーナス</span>
            ) : null}
          </div>

          <h2 id="sb-question-prompt" className="sb-question-prompt">
            {activeQuestion.prompt}
          </h2>

          {!isShowingFeedback ? (
            <div className="sb-hint-area">
              {!showHint ? (
                <button
                  type="button"
                  className="sb-hint-toggle"
                  onClick={() => setShowHint(true)}
                >
                  💡 ヒントを見る
                </button>
              ) : (
                <div className="sb-hint-box" role="note">
                  <strong>ヒント:</strong> {activeQuestion.hint}
                </div>
              )}
            </div>
          ) : null}

          <div className="sb-choices-grid" role="group" aria-label="選択肢">
            {activeQuestion.choices.map((choice, idx) => {
              let stateClass = '';
              if (activeAnswer) {
                if (idx === activeAnswer.correctIndex) {
                  stateClass = 'is-correct';
                } else if (
                  !activeAnswer.correct &&
                  idx === activeAnswer.selectedIndex
                ) {
                  stateClass = 'is-wrong';
                } else {
                  stateClass = 'is-dimmed';
                }
              }

              return (
                <button
                  key={idx}
                  type="button"
                  className={`sb-choice-btn ${stateClass}`}
                  disabled={isShowingFeedback}
                  onClick={() => handleSelectChoice(idx)}
                >
                  <span className="sb-choice-num">{idx + 1}</span>
                  <span className="sb-choice-text">{choice}</span>
                </button>
              );
            })}
          </div>

          {isShowingFeedback && activeAnswer ? (
            <section
              className={`sb-feedback-card ${
                activeAnswer.correct ? 'is-correct' : 'is-wrong'
              }`}
              aria-live="polite"
            >
              <div className="sb-feedback-header">
                <strong className="sb-feedback-headline">
                  {activeAnswer.correct
                    ? `正解！ +${activeAnswer.coinsAwarded}コイン`
                    : 'おしい！'}
                </strong>
                <span className="sb-keyword-pill">
                  キーワード: {activeQuestion.keyword}
                </span>
              </div>
              <p className="sb-feedback-explanation">{activeQuestion.explanation}</p>
              <div className="sb-feedback-actions">
                <button
                  type="button"
                  className="sb-btn sb-btn-gold sb-btn-lg"
                  onClick={handleAdvance}
                >
                  {isFinalQuestion ? '結果を見る' : 'つぎの問題へ'}
                </button>
              </div>
            </section>
          ) : (
            <p className="sb-key-hint">キーボードの 1〜4 でも回答できます</p>
          )}
        </div>
      </div>
    </div>
  );
}

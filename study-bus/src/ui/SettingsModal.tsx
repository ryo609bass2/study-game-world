import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import type {
  ControlStyle,
  GameSettings,
  SaveData,
  TransmissionMode,
} from '../types/game.ts';

export interface SettingsModalProps {
  save: SaveData;
  audioReady?: boolean;
  onTestSound?: () => void;
  onUpdateSettings: (partial: Partial<GameSettings>) => void;
  onExportJson: () => void;
  onImportJson: (raw: string) => { ok: boolean; error?: string };
  onResetSave: () => void;
  onClose: () => void;
}

const TEXT_SCALE_OPTIONS: Array<{ value: 1 | 1.15 | 1.3; label: string }> = [
  { value: 1, label: '標準 1.0x' },
  { value: 1.15, label: '大きめ 1.15x' },
  { value: 1.3, label: '特大 1.3x' },
];

export function SettingsModal(props: SettingsModalProps) {
  const {
    save,
    audioReady = false,
    onTestSound,
    onUpdateSettings,
    onExportJson,
    onImportJson,
    onResetSave,
    onClose,
  } = props;

  const { settings } = save;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pasteText, setPasteText] = useState('');
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [importStatus, setImportStatus] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const accuracyPct =
    save.questionsAnswered > 0
      ? Math.round((save.questionsCorrect / save.questionsAnswered) * 100)
      : 0;
  const volumePct = Math.round(Math.max(0, Math.min(1, settings.volume)) * 100);

  const runImport = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      setImportStatus({
        kind: 'error',
        message: 'JSONデータを入力またはファイル選択してください。',
      });
      return;
    }
    const result = onImportJson(trimmed);
    if (result.ok) {
      setImportStatus({
        kind: 'success',
        message: 'セーブデータを読み込みました。',
      });
      setPasteText('');
      setShowPasteBox(false);
    } else {
      setImportStatus({
        kind: 'error',
        message: result.error ?? 'セーブデータの読み込みに失敗しました。',
      });
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      runImport(content);
    };
    reader.onerror = () => {
      setImportStatus({
        kind: 'error',
        message: 'ファイルの読み込みに失敗しました。',
      });
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleConfirmReset = () => {
    onResetSave();
    setConfirmReset(false);
    setImportStatus({
      kind: 'success',
      message: 'セーブデータを初期化しました。',
    });
  };

  const setControlStyle = (controlStyle: ControlStyle) => {
    onUpdateSettings({ controlStyle });
  };

  const setTransmission = (defaultTransmission: TransmissionMode) => {
    onUpdateSettings({ defaultTransmission });
  };

  return (
    <div
      className="sb-modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="sb-modal sb-settings-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sb-settings-title"
      >
        <header className="sb-modal-header">
          <div>
            <span className="sb-modal-kicker">環境設定・データ管理</span>
            <h2 id="sb-settings-title" className="sb-modal-title">
              設定
            </h2>
          </div>
          <button
            type="button"
            className="sb-modal-close"
            aria-label="閉じる"
            onClick={onClose}
          >
            ×
          </button>
        </header>

        <div className="sb-modal-body sb-settings-body">
          {/* Driving & Controls */}
          <section className="sb-settings-section" aria-labelledby="sb-sec-drive">
            <h3 id="sb-sec-drive" className="sb-settings-heading">
              運転・操作
            </h3>

            <div className="sb-setting-row">
              <div className="sb-setting-info">
                <span className="sb-setting-label">ステアリング操作</span>
                <span className="sb-setting-help">
                  画面上のハンドル操作か、シンプルな左右ボタンを選べます
                </span>
              </div>
              <div className="sb-segmented" role="group" aria-label="ステアリング操作">
                <button
                  type="button"
                  className={`sb-seg-btn ${
                    settings.controlStyle === 'wheel' ? 'is-active' : ''
                  }`}
                  aria-pressed={settings.controlStyle === 'wheel'}
                  onClick={() => setControlStyle('wheel')}
                >
                  ハンドル操作
                </button>
                <button
                  type="button"
                  className={`sb-seg-btn ${
                    settings.controlStyle === 'buttons' ? 'is-active' : ''
                  }`}
                  aria-pressed={settings.controlStyle === 'buttons'}
                  onClick={() => setControlStyle('buttons')}
                >
                  左右ボタン
                </button>
              </div>
            </div>

            <div className="sb-setting-row">
              <div className="sb-setting-info">
                <span className="sb-setting-label">標準トランスミッション</span>
                <span className="sb-setting-help">
                  運転中でもシフトパネルからいつでも切り替えられます
                </span>
              </div>
              <div
                className="sb-segmented"
                role="group"
                aria-label="標準トランスミッション"
              >
                <button
                  type="button"
                  className={`sb-seg-btn ${
                    settings.defaultTransmission === 'AT' ? 'is-active' : ''
                  }`}
                  aria-pressed={settings.defaultTransmission === 'AT'}
                  onClick={() => setTransmission('AT')}
                >
                  AT（オートマ）
                </button>
                <button
                  type="button"
                  className={`sb-seg-btn ${
                    settings.defaultTransmission === 'MT' ? 'is-active' : ''
                  }`}
                  aria-pressed={settings.defaultTransmission === 'MT'}
                  onClick={() => setTransmission('MT')}
                >
                  MT（マニュアル5速）
                </button>
              </div>
            </div>
          </section>

          {/* Display & Audio */}
          <section className="sb-settings-section" aria-labelledby="sb-sec-display">
            <h3 id="sb-sec-display" className="sb-settings-heading">
              表示・サウンド
            </h3>

            <div className="sb-setting-row">
              <div className="sb-setting-info">
                <span className="sb-setting-label">文字サイズ</span>
                <span className="sb-setting-help">
                  問題文やボタンの読みやすさを調整します
                </span>
              </div>
              <div className="sb-segmented" role="group" aria-label="文字サイズ">
                {TEXT_SCALE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className={`sb-seg-btn ${
                      settings.textScale === opt.value ? 'is-active' : ''
                    }`}
                    aria-pressed={settings.textScale === opt.value}
                    onClick={() => onUpdateSettings({ textScale: opt.value })}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="sb-setting-row">
              <label className="sb-setting-info" htmlFor="sb-reduce-motion">
                <span className="sb-setting-label">動きを控えめにする</span>
                <span className="sb-setting-help">
                  点滅や画面アニメーションを抑えて目にやさしくします
                </span>
              </label>
              <input
                id="sb-reduce-motion"
                type="checkbox"
                className="sb-toggle-checkbox"
                checked={settings.reduceMotion}
                onChange={(e) =>
                  onUpdateSettings({ reduceMotion: e.target.checked })
                }
              />
            </div>

            <div className="sb-setting-row">
              <label className="sb-setting-info" htmlFor="sb-sound-enabled">
                <span className="sb-setting-label">サウンド効果音</span>
                <span className="sb-setting-help">
                  エンジン音・ドア音・クラクション・クイズ効果音
                </span>
              </label>
              <input
                id="sb-sound-enabled"
                type="checkbox"
                className="sb-toggle-checkbox"
                checked={settings.soundEnabled}
                onChange={(e) =>
                  onUpdateSettings({ soundEnabled: e.target.checked })
                }
              />
            </div>

            <div className="sb-setting-row">
              <label className="sb-setting-info" htmlFor="sb-volume-slider">
                <span className="sb-setting-label">音量 ({volumePct}%)</span>
                <span className="sb-setting-help">
                  教室やご家庭の環境に合わせて音量を調整します
                </span>
              </label>
              <div className="sb-volume-control">
                <input
                  id="sb-volume-slider"
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={volumePct}
                  disabled={!settings.soundEnabled}
                  className="sb-range-slider"
                  onChange={(e) =>
                    onUpdateSettings({ volume: Number(e.target.value) / 100 })
                  }
                />
                <span className="sb-volume-value">{volumePct}%</span>
              </div>
            </div>

            {onTestSound ? (
              <div className="sb-setting-row">
                <div className="sb-setting-info">
                  <span className="sb-setting-label">
                    サウンド確認（状態: {!settings.soundEnabled ? '消音中' : audioReady ? '再生中' : 'タップ待機中'}）
                  </span>
                  <span className="sb-setting-help">
                    iPad・iPhoneで音が出ないときは本体の音量を上げて下のボタンを押してください
                  </span>
                </div>
                <button
                  type="button"
                  className="sb-btn sb-btn-primary"
                  onClick={onTestSound}
                >
                  🔊 テスト音を鳴らす
                </button>
              </div>
            ) : null}
          </section>

          {/* School Shared Device / Guest Mode */}
          <section className="sb-settings-section" aria-labelledby="sb-sec-guest">
            <h3 id="sb-sec-guest" className="sb-settings-heading">
              共有端末モード
            </h3>

            <div className="sb-setting-row">
              <label className="sb-setting-info" htmlFor="sb-guest-mode">
                <span className="sb-setting-label">ゲストモード</span>
                <span className="sb-setting-help">
                  学校の共有Chromebook・iPadなどで使うときにONにすると、この端末のブラウザに記録を保存せず一時的にプレイできます。
                </span>
              </label>
              <input
                id="sb-guest-mode"
                type="checkbox"
                className="sb-toggle-checkbox"
                checked={settings.guestMode}
                onChange={(e) =>
                  onUpdateSettings({ guestMode: e.target.checked })
                }
              />
            </div>
          </section>

          {/* Save Statistics Summary */}
          <section className="sb-settings-section" aria-labelledby="sb-sec-stats">
            <h3 id="sb-sec-stats" className="sb-settings-heading">
              運転・学習の記録
            </h3>
            <div className="sb-stats-summary">
              <div className="sb-stat-tile">
                <span className="sb-stat-tile-label">総走行距離</span>
                <strong className="sb-stat-tile-value">
                  {save.totalDistanceKm.toFixed(1)} km
                </strong>
              </div>
              <div className="sb-stat-tile">
                <span className="sb-stat-tile-label">バス停停車回数</span>
                <strong className="sb-stat-tile-value">
                  {save.totalStopsServed} 回
                </strong>
              </div>
              <div className="sb-stat-tile">
                <span className="sb-stat-tile-label">クイズ正答率</span>
                <strong className="sb-stat-tile-value">
                  {accuracyPct}%{' '}
                  <small>
                    ({save.questionsCorrect}/{save.questionsAnswered})
                  </small>
                </strong>
              </div>
              <div className="sb-stat-tile">
                <span className="sb-stat-tile-label">累計コイン</span>
                <strong className="sb-stat-tile-value">
                  {save.totalCoinsEarned.toLocaleString('ja-JP')}
                </strong>
              </div>
            </div>
          </section>

          {/* Save Data Import/Export & Reset */}
          <section className="sb-settings-section" aria-labelledby="sb-sec-data">
            <h3 id="sb-sec-data" className="sb-settings-heading">
              セーブデータの管理
            </h3>

            <div className="sb-data-actions">
              <button
                type="button"
                className="sb-btn sb-btn-secondary"
                onClick={onExportJson}
              >
                JSONを書き出す
              </button>

              <button
                type="button"
                className="sb-btn sb-btn-secondary"
                onClick={() => fileInputRef.current?.click()}
              >
                JSONファイルから読み込む
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                className="sb-visually-hidden"
                aria-label="セーブデータJSONファイルを選択"
                onChange={handleFileChange}
              />

              <button
                type="button"
                className="sb-btn sb-btn-ghost"
                onClick={() => setShowPasteBox((prev) => !prev)}
              >
                {showPasteBox ? '貼り付け欄を閉じる' : 'JSONを貼り付けて読み込む'}
              </button>
            </div>

            {showPasteBox ? (
              <div className="sb-import-paste">
                <textarea
                  className="sb-textarea"
                  rows={4}
                  value={pasteText}
                  placeholder='ここにセーブデータの JSON テキストを貼り付けてください...'
                  aria-label="セーブデータJSONテキスト"
                  onChange={(e) => setPasteText(e.target.value)}
                />
                <div className="sb-import-paste-actions">
                  <button
                    type="button"
                    className="sb-btn sb-btn-primary"
                    onClick={() => runImport(pasteText)}
                  >
                    テキストから読み込む
                  </button>
                </div>
              </div>
            ) : null}

            {importStatus ? (
              <p
                className={`sb-import-status is-${importStatus.kind}`}
                role="status"
                aria-live="polite"
              >
                {importStatus.message}
              </p>
            ) : null}

            <div className="sb-reset-area">
              {!confirmReset ? (
                <button
                  type="button"
                  className="sb-btn sb-btn-danger-outline"
                  onClick={() => setConfirmReset(true)}
                >
                  セーブデータを初期化
                </button>
              ) : (
                <div className="sb-reset-confirm" role="alert">
                  <p className="sb-reset-warning">
                    本当に初期化しますか？所持コイン・解放したバス・学習履歴がすべて最初の状態にもどります。
                  </p>
                  <div className="sb-reset-confirm-actions">
                    <button
                      type="button"
                      className="sb-btn sb-btn-ghost"
                      onClick={() => setConfirmReset(false)}
                    >
                      キャンセル
                    </button>
                    <button
                      type="button"
                      className="sb-btn sb-btn-danger"
                      onClick={handleConfirmReset}
                    >
                      はい、完全に初期化する
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>

        <footer className="sb-modal-footer">
          <button
            type="button"
            className="sb-btn sb-btn-primary"
            onClick={onClose}
          >
            閉じる
          </button>
        </footer>
      </div>
    </div>
  );
}

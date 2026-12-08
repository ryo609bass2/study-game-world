import { useEffect } from 'react';
import type { BusId, BusSpec, SaveData } from '../types/game.ts';

export interface GarageModalProps {
  buses: BusSpec[];
  save: SaveData;
  onSelectBus: (id: BusId) => void;
  onBuyBus: (id: BusId) => void;
  onOpenStudy: () => void;
  onClose: () => void;
}

function clampPct(value: number): number {
  return Math.max(8, Math.min(100, Math.round(value)));
}

function BusSidePreview({ bus }: { bus: BusSpec }) {
  const isDoubleDecker = bus.style === 'double-decker';
  const isCompact = bus.style === 'community';
  const isCoach = bus.style === 'highway' || bus.style === 'tour';

  const bodyX = isCompact ? 34 : 14;
  const bodyW = isCompact ? 172 : 212;
  const bodyY = isDoubleDecker ? 12 : isCoach ? 18 : 24;
  const bodyH = isDoubleDecker ? 66 : isCoach ? 60 : 54;
  const frontWheelX = bodyX + bodyW - 36;
  const rearWheelX = bodyX + 42;

  return (
    <div className="sb-bus-preview">
      <svg
        className="sb-bus-silhouette"
        viewBox="0 0 240 94"
        role="img"
        aria-label={`${bus.name}の側面プレビュー`}
      >
        {/* Ground shadow */}
        <ellipse cx="120" cy="86" rx={bodyW * 0.48} ry="4" fill="rgba(15, 23, 42, 0.35)" />

        {/* Roof cap */}
        <rect
          x={bodyX + 4}
          y={bodyY - 3}
          width={bodyW - 8}
          height="6"
          rx="3"
          fill={bus.roofColor}
        />

        {/* Main body */}
        <rect
          x={bodyX}
          y={bodyY}
          width={bodyW}
          height={bodyH}
          rx="8"
          fill={bus.primaryColor}
          stroke="rgba(15, 23, 42, 0.28)"
          strokeWidth="1.5"
        />

        {/* Lower livery band */}
        <rect
          x={bodyX + 1}
          y={bodyY + bodyH * 0.58}
          width={bodyW - 2}
          height={bodyH * 0.4}
          rx="4"
          fill={bus.secondaryColor}
        />

        {/* Accent stripe */}
        <rect
          x={bodyX + 1}
          y={bodyY + bodyH * 0.54}
          width={bodyW - 2}
          height="4.5"
          fill={bus.accentColor}
        />

        {/* Windows */}
        {isDoubleDecker ? (
          <>
            {/* Upper deck windows */}
            <rect
              x={bodyX + 10}
              y={bodyY + 6}
              width={bodyW - 20}
              height="16"
              rx="3"
              fill="#1e293b"
            />
            {/* Lower deck windows */}
            <rect
              x={bodyX + 10}
              y={bodyY + 28}
              width={bodyW - 28}
              height="14"
              rx="2.5"
              fill="#1e293b"
            />
          </>
        ) : (
          <rect
            x={bodyX + 10}
            y={bodyY + 8}
            width={bodyW - 22}
            height={isCoach ? 22 : 20}
            rx="3.5"
            fill="#1e293b"
          />
        )}

        {/* Front windshield & headlight */}
        <path
          d={`M ${bodyX + bodyW - 14} ${bodyY + 7} L ${bodyX + bodyW - 2} ${bodyY + 11} L ${bodyX + bodyW - 2} ${bodyY + 34} L ${bodyX + bodyW - 14} ${bodyY + 34} Z`}
          fill="#0f172a"
        />
        <rect
          x={bodyX + bodyW - 6}
          y={bodyY + bodyH - 13}
          width="5"
          height="5"
          rx="1.5"
          fill="#fef08a"
        />

        {/* Wheels */}
        {[rearWheelX, frontWheelX].map((wx) => (
          <g key={wx}>
            <circle cx={wx} cy="78" r="11" fill="#0f172a" />
            <circle cx={wx} cy="78" r="5.5" fill="#cbd5e1" />
            <circle cx={wx} cy="78" r="2" fill="#475569" />
          </g>
        ))}
      </svg>

      <div className="sb-bus-preview-meta">
        <div className="sb-livery-swatches" aria-label="車体カラー">
          <span
            className="sb-swatch"
            style={{ backgroundColor: bus.primaryColor }}
            title="ベースカラー"
          />
          <span
            className="sb-swatch"
            style={{ backgroundColor: bus.secondaryColor }}
            title="ラインカラー"
          />
          <span
            className="sb-swatch"
            style={{ backgroundColor: bus.accentColor }}
            title="アクセントカラー"
          />
        </div>
        <div className="sb-led-sign" title={`行き先表示: ${bus.destinationText}`}>
          {bus.destinationText}
        </div>
      </div>
    </div>
  );
}

export function GarageModal(props: GarageModalProps) {
  const { buses, save, onSelectBus, onBuyBus, onOpenStudy, onClose } = props;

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

  const unlockedCount = buses.filter((b) => save.unlockedBuses.includes(b.id)).length;

  return (
    <div
      className="sb-modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="sb-modal sb-garage-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sb-garage-title"
      >
        <header className="sb-modal-header">
          <div>
            <span className="sb-modal-kicker">車両コレクション</span>
            <h2 id="sb-garage-title" className="sb-modal-title">
              バスガレージ
            </h2>
          </div>

          <div className="sb-modal-header-right">
            <span className="sb-unlock-pill">
              {unlockedCount} / {buses.length} 台解放
            </span>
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
          <div className="sb-garage-grid">
            {buses.map((bus) => {
              const isUnlocked = save.unlockedBuses.includes(bus.id);
              const isSelected = save.selectedBusId === bus.id;
              const canAfford = save.coins >= bus.price;
              const shortage = Math.max(0, bus.price - save.coins);

              const stats = [
                {
                  label: '全長',
                  value: `${bus.length.toFixed(1)} m`,
                  pct: clampPct((bus.length / 12.5) * 100),
                },
                {
                  label: '定員',
                  value: `${bus.capacity} 名`,
                  pct: clampPct((bus.capacity / 80) * 100),
                },
                {
                  label: '最高速度',
                  value: `${bus.maxSpeedKmh} km/h`,
                  pct: clampPct((bus.maxSpeedKmh / 95) * 100),
                },
                {
                  label: '最小回転半径',
                  value: `${bus.turnRadiusMeters.toFixed(1)} m`,
                  pct: clampPct((bus.turnRadiusMeters / 12) * 100),
                },
                {
                  label: '運賃倍率',
                  value: `x${bus.fareMultiplier}`,
                  pct: clampPct((bus.fareMultiplier / 4) * 100),
                },
              ];

              return (
                <article
                  key={bus.id}
                  className={`sb-bus-card ${
                    isSelected
                      ? 'is-selected'
                      : isUnlocked
                        ? 'is-unlocked'
                        : 'is-locked'
                  }`}
                >
                  <div className="sb-bus-card-head">
                    <div className="sb-bus-card-badges">
                      <span className="sb-tier-pill">Lv.{bus.tier}</span>
                      <span className="sb-category-pill">{bus.category}</span>
                    </div>
                    {isSelected ? (
                      <span className="sb-status-chip is-active">乗務中</span>
                    ) : isUnlocked ? (
                      <span className="sb-status-chip is-owned">所有済</span>
                    ) : (
                      <span className="sb-status-chip is-locked">
                        {bus.price.toLocaleString('ja-JP')} コイン
                      </span>
                    )}
                  </div>

                  <h3 className="sb-bus-card-name">{bus.name}</h3>

                  <BusSidePreview bus={bus} />

                  <dl className="sb-stat-list">
                    {stats.map((stat) => (
                      <div key={stat.label} className="sb-stat-row">
                        <dt className="sb-stat-label">{stat.label}</dt>
                        <dd className="sb-stat-bar-wrap">
                          <div className="sb-stat-track">
                            <div
                              className="sb-stat-fill"
                              style={{ width: `${stat.pct}%` }}
                            />
                          </div>
                          <span className="sb-stat-value">{stat.value}</span>
                        </dd>
                      </div>
                    ))}
                  </dl>

                  <p className="sb-bus-desc">{bus.description}</p>
                  <p className="sb-bus-tip">{bus.unlockTip}</p>

                  <div className="sb-bus-actions">
                    {isSelected ? (
                      <button
                        type="button"
                        className="sb-btn sb-btn-active"
                        disabled
                      >
                        乗務中
                      </button>
                    ) : isUnlocked ? (
                      <button
                        type="button"
                        className="sb-btn sb-btn-primary"
                        onClick={() => onSelectBus(bus.id)}
                      >
                        このバスに乗り換える
                      </button>
                    ) : canAfford ? (
                      <button
                        type="button"
                        className="sb-btn sb-btn-gold"
                        onClick={() => onBuyBus(bus.id)}
                      >
                        {bus.price.toLocaleString('ja-JP')} コインで購入
                      </button>
                    ) : (
                      <div className="sb-bus-locked-actions">
                        <span className="sb-shortage-pill">
                          あと {shortage.toLocaleString('ja-JP')} コイン
                        </span>
                        <button
                          type="button"
                          className="sb-btn sb-btn-secondary"
                          onClick={onOpenStudy}
                        >
                          学習でコインを貯める
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </div>

        <footer className="sb-modal-footer">
          <button type="button" className="sb-btn sb-btn-ghost" onClick={onClose}>
            運転にもどる
          </button>
        </footer>
      </div>
    </div>
  );
}

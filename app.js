(() => {
  'use strict';

  const config = window.PORTAL_CONFIG || {};
  const games = Array.isArray(window.LEARNING_GAMES) ? window.LEARNING_GAMES : [];

  const STORAGE_KEYS = {
    textScale: 'study-portal-text-scale',
    reduceMotion: 'study-portal-reduce-motion',
  };

  const state = {
    query: '',
    subject: 'all',
    grade: 'all',
  };

  const els = {
    siteTitle: document.getElementById('site-title'),
    siteEyebrow: document.getElementById('site-eyebrow'),
    heroHeading: document.getElementById('hero-heading'),
    heroLead: document.getElementById('hero-lead'),
    heroMetrics: document.getElementById('hero-metrics'),
    heroFeaturedDetail: document.getElementById('hero-featured-detail'),
    stageCaptionText: document.getElementById('stage-caption-text'),
    featuredContainer: document.getElementById('featured-container'),
    searchInput: document.getElementById('search-input'),
    subjectFilters: document.getElementById('subject-filters'),
    gradeFilter: document.getElementById('grade-filter'),
    gameGrid: document.getElementById('game-grid'),
    resultCount: document.getElementById('result-count'),
    emptyState: document.getElementById('empty-state'),
    resetFiltersBtn: document.getElementById('reset-filters-btn'),
    reduceMotionBtn: document.getElementById('reduce-motion-btn'),
    dialog: document.getElementById('game-dialog'),
    dialogEyebrow: document.getElementById('dialog-eyebrow'),
    dialogTitle: document.getElementById('dialog-title'),
    dialogBody: document.getElementById('dialog-body'),
    dialogClose: document.getElementById('dialog-close'),
  };

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function isLocalFileProtocol() {
    return window.location.protocol === 'file:';
  }

  function getLaunchUrl(game) {
    if (!game) return '#';
    if (!isLocalFileProtocol() && game.deployUrl) {
      return game.deployUrl;
    }
    return game.playUrl || game.deployUrl || '#';
  }

  function getStatusClass(game) {
    return game.status === 'playable' ? 'badge-status is-playable' : 'badge-status';
  }

  /* -------------------------------------------------------
     Accessibility Preferences
     ------------------------------------------------------- */
  function applyTextScale(scale) {
    const valid = ['1', '1.15', '1.3'].includes(String(scale)) ? String(scale) : '1';
    document.documentElement.style.setProperty('--text-scale', valid);
    document.querySelectorAll('[data-text-scale]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.textScale === valid));
    });
    try {
      localStorage.setItem(STORAGE_KEYS.textScale, valid);
    } catch {
      // ignore storage errors
    }
  }

  function applyReduceMotion(enabled) {
    document.documentElement.classList.toggle('reduce-motion', Boolean(enabled));
    if (els.reduceMotionBtn) {
      els.reduceMotionBtn.setAttribute('aria-pressed', String(Boolean(enabled)));
    }
    try {
      localStorage.setItem(STORAGE_KEYS.reduceMotion, enabled ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  }

  function initA11yToolbar() {
    let savedScale = '1';
    let savedMotion = false;
    try {
      savedScale = localStorage.getItem(STORAGE_KEYS.textScale) || '1';
      savedMotion = localStorage.getItem(STORAGE_KEYS.reduceMotion) === '1';
    } catch {
      // ignore storage errors
    }
    applyTextScale(savedScale);
    applyReduceMotion(savedMotion);

    document.querySelectorAll('[data-text-scale]').forEach((btn) => {
      btn.addEventListener('click', () => applyTextScale(btn.dataset.textScale));
    });

    if (els.reduceMotionBtn) {
      els.reduceMotionBtn.addEventListener('click', () => {
        const next = els.reduceMotionBtn.getAttribute('aria-pressed') !== 'true';
        applyReduceMotion(next);
      });
    }
  }

  /* -------------------------------------------------------
     Header & Hero
     ------------------------------------------------------- */
  function renderHero() {
    if (config.siteTitle && els.siteTitle) els.siteTitle.textContent = config.siteTitle;
    if (config.siteEyebrow && els.siteEyebrow) els.siteEyebrow.textContent = config.siteEyebrow;
    if (config.heroHeading && els.heroHeading) {
      const lines = String(config.heroHeading).split('\n');
      els.heroHeading.innerHTML = lines.length > 1
        ? `${escapeHtml(lines[0])}<br><em>${escapeHtml(lines.slice(1).join(' '))}</em>`
        : escapeHtml(lines[0]);
    }
    if (config.heroLead && els.heroLead) els.heroLead.textContent = config.heroLead;

    const uniqueGrades = new Set(games.map((g) => g.gradeGroup || g.grade).filter(Boolean));
    const totalUnits = games.reduce((sum, g) => sum + (Array.isArray(g.units) ? g.units.length : 0), 0);

    if (els.heroMetrics) {
      els.heroMetrics.innerHTML = `
        <div>
          <dt>公開ゲーム</dt>
          <dd>${games.length} 作品</dd>
        </div>
        <div>
          <dt>対象学年</dt>
          <dd>${Array.from(uniqueGrades).join('・') || '小学生'}</dd>
        </div>
        <div>
          <dt>学習単元</dt>
          <dd>${totalUnits} 単元</dd>
        </div>
      `;
    }

    const featured = games.find((g) => g.featured) || games[0];
    if (els.stageCaptionText) {
      els.stageCaptionText.textContent = `全${games.length}作品 公開中・すぐ遊べます`;
    }
    if (els.heroFeaturedDetail && featured) {
      els.heroFeaturedDetail.textContent = `${featured.title} の遊び方`;
      els.heroFeaturedDetail.addEventListener('click', () => openGameDialog(featured.id));
    } else if (els.heroFeaturedDetail) {
      els.heroFeaturedDetail.hidden = true;
    }
  }

  /* -------------------------------------------------------
     Featured Spotlight
     ------------------------------------------------------- */
  function renderFeatured() {
    if (!els.featuredContainer) return;
    const featured = games.find((g) => g.featured) || games[0];
    if (!featured) {
      els.featuredContainer.innerHTML = '<p>まだゲームが登録されていません。<code>games.js</code> に追加してください。</p>';
      return;
    }

    const unitsHtml = (featured.units || [])
      .map((u) => `<li><strong>${escapeHtml(u.code)}</strong>${escapeHtml(u.name)}</li>`)
      .join('');

    const statsHtml = (featured.stats || [])
      .map((s) => `<div class="stat-box"><small>${escapeHtml(s.label)}</small><strong>${escapeHtml(s.value)}</strong></div>`)
      .join('');

    const worldsHtml = (featured.worlds || [])
      .map((w) => `<li><span><strong>${escapeHtml(w.name)}</strong>：${escapeHtml(w.description)}</span></li>`)
      .join('');

    const launchUrl = getLaunchUrl(featured);
    const launchLabel = featured.requiresBuild && isLocalFileProtocol()
      ? 'ビルド版を開く →'
      : 'ゲームをひらく →';

    els.featuredContainer.innerHTML = `
      <article class="spotlight-card">
        <div>
          <div class="badge-row">
            <span class="badge">${escapeHtml(featured.subject)}</span>
            <span class="badge badge-grade">${escapeHtml(featured.grade)}</span>
            <span class="badge ${getStatusClass(featured)}">${escapeHtml(featured.statusLabel || '')}</span>
          </div>
          <h3 class="spotlight-title">${escapeHtml(featured.title)}</h3>
          <p class="spotlight-sub">${escapeHtml(featured.subtitle || '')}</p>
          <p class="spotlight-desc">${escapeHtml(featured.tagline || '')}</p>

          ${unitsHtml ? `<ul class="unit-chips" aria-label="対応単元">${unitsHtml}</ul>` : ''}

          <div class="card-actions">
            <a class="btn btn-primary" href="${escapeHtml(launchUrl)}" target="_blank" rel="noopener">
              ${escapeHtml(launchLabel)}
            </a>
            <button type="button" class="btn btn-secondary" data-open-detail="${escapeHtml(featured.id)}">
              遊び方・単元を見る
            </button>
          </div>
        </div>

        <div class="spotlight-side">
          ${statsHtml ? `<div class="stat-grid">${statsHtml}</div>` : ''}
          ${worldsHtml ? `
            <ul class="world-mini-list">
              <h3>収録ワールド</h3>
              ${worldsHtml}
            </ul>
          ` : ''}
        </div>
      </article>
    `;
  }

  /* -------------------------------------------------------
     Filters
     ------------------------------------------------------- */
  function initFilters() {
    const subjects = Array.from(new Set(games.map((g) => g.subject).filter(Boolean)));
    const grades = Array.from(new Set(games.map((g) => g.gradeGroup || g.grade).filter(Boolean)));

    if (els.subjectFilters) {
      const pills = [
        `<button type="button" class="filter-pill" data-subject="all" aria-pressed="true">すべて</button>`,
        ...subjects.map(
          (subj) => `<button type="button" class="filter-pill" data-subject="${escapeHtml(subj)}" aria-pressed="false">${escapeHtml(subj)}</button>`
        ),
      ];
      els.subjectFilters.innerHTML = pills.join('');

      els.subjectFilters.addEventListener('click', (event) => {
        const btn = event.target.closest('[data-subject]');
        if (!btn) return;
        state.subject = btn.dataset.subject;
        els.subjectFilters.querySelectorAll('[data-subject]').forEach((item) => {
          item.setAttribute('aria-pressed', String(item.dataset.subject === state.subject));
        });
        renderCatalog();
      });
    }

    if (els.gradeFilter) {
      grades.forEach((grade) => {
        const opt = document.createElement('option');
        opt.value = grade;
        opt.textContent = grade;
        els.gradeFilter.appendChild(opt);
      });
      els.gradeFilter.addEventListener('change', () => {
        state.grade = els.gradeFilter.value;
        renderCatalog();
      });
    }

    if (els.searchInput) {
      els.searchInput.addEventListener('input', () => {
        state.query = els.searchInput.value.trim().toLowerCase();
        renderCatalog();
      });
    }

    if (els.resetFiltersBtn) {
      els.resetFiltersBtn.addEventListener('click', resetFilters);
    }
  }

  function resetFilters() {
    state.query = '';
    state.subject = 'all';
    state.grade = 'all';
    if (els.searchInput) els.searchInput.value = '';
    if (els.gradeFilter) els.gradeFilter.value = 'all';
    if (els.subjectFilters) {
      els.subjectFilters.querySelectorAll('[data-subject]').forEach((item) => {
        item.setAttribute('aria-pressed', String(item.dataset.subject === 'all'));
      });
    }
    renderCatalog();
  }

  function matchesFilters(game) {
    if (state.subject !== 'all' && game.subject !== state.subject) {
      return false;
    }
    const gradeKey = game.gradeGroup || game.grade;
    if (state.grade !== 'all' && gradeKey !== state.grade) {
      return false;
    }
    if (!state.query) return true;

    const haystack = [
      game.title,
      game.subtitle,
      game.tagline,
      game.subject,
      game.grade,
      game.genre,
      game.origin,
      ...(game.techStack || []),
      ...(game.buildings || []),
      ...(game.units || []).map((u) => `${u.code} ${u.name}`),
      ...(game.worlds || []).map((w) => `${w.name} ${w.description}`),
    ]
      .join(' ')
      .toLowerCase();

    return haystack.includes(state.query);
  }

  function buildThumbDecor(game) {
    if (game.art === 'study-world') {
      return `
        <svg class="thumb-decor-island" viewBox="0 0 180 130" aria-hidden="true">
          <circle cx="132" cy="28" r="22" fill="#f0d083" opacity="0.78" />
          <polygon points="18,74 90,34 162,74 90,114" fill="#91b36f" />
          <polygon points="18,74 90,114 90,128 18,90" fill="#987151" />
          <polygon points="90,114 162,74 162,90 90,128" fill="#6f5141" />
          <polygon points="74,48 98,58 98,84 74,74" fill="#e9ce9d" />
          <polygon points="98,58 122,48 122,74 98,84" fill="#c2a477" />
          <polygon points="69,50 98,28 127,50 98,62" fill="#be6c56" />
          <rect x="46" y="56" width="5" height="18" fill="#8f6749" />
          <polygon points="48,34 60,48 56,62 40,62 36,48" fill="#4f835c" />
          <rect x="128" y="72" width="12" height="9" rx="1.5" fill="#e4af5b" stroke="#72513f" stroke-width="2" />
        </svg>
      `;
    }
    if (game.art === 'study-trigger') {
      return `
        <svg class="thumb-decor-island" viewBox="0 0 180 130" aria-hidden="true">
          <circle cx="116" cy="64" r="42" fill="none" stroke="#6ee7f9" stroke-width="2" opacity="0.45" />
          <circle cx="116" cy="64" r="26" fill="none" stroke="#f3cf82" stroke-width="2.5" opacity="0.8" />
          <circle cx="116" cy="64" r="9" fill="#f3cf82" />
          <line x1="116" y1="14" x2="116" y2="34" stroke="#6ee7f9" stroke-width="2.5" />
          <line x1="116" y1="94" x2="116" y2="114" stroke="#6ee7f9" stroke-width="2.5" />
          <line x1="66" y1="64" x2="86" y2="64" stroke="#6ee7f9" stroke-width="2.5" />
          <line x1="146" y1="64" x2="166" y2="64" stroke="#6ee7f9" stroke-width="2.5" />
          <line x1="22" y1="106" x2="94" y2="72" stroke="#9bf6ff" stroke-width="3" stroke-linecap="round" opacity="0.85" />
          <circle cx="48" cy="34" r="3" fill="#fff9e9" opacity="0.7" />
          <circle cx="72" cy="22" r="2" fill="#6ee7f9" opacity="0.8" />
        </svg>
      `;
    }
    if (game.art === 'study-racers') {
      return `
        <svg class="thumb-decor-island" viewBox="0 0 180 130" aria-hidden="true">
          <path d="M 18 104 C 48 92, 54 44, 96 42 C 138 40, 148 76, 174 64" fill="none" stroke="#364f5a" stroke-width="24" stroke-linecap="round" />
          <path d="M 18 104 C 48 92, 54 44, 96 42 C 138 40, 148 76, 174 64" fill="none" stroke="#f3cf82" stroke-width="2.5" stroke-dasharray="8 8" stroke-linecap="round" />
          <g transform="translate(88 30) rotate(-6)">
            <rect x="0" y="5" width="32" height="16" rx="6" fill="#e65c4f" />
            <rect x="8" y="8" width="12" height="10" rx="3" fill="#fff9e9" />
            <rect x="4" y="2" width="7" height="4" rx="1" fill="#183642" />
            <rect x="21" y="2" width="7" height="4" rx="1" fill="#183642" />
            <rect x="4" y="20" width="7" height="4" rx="1" fill="#183642" />
            <rect x="21" y="20" width="7" height="4" rx="1" fill="#183642" />
          </g>
          <rect x="138" y="16" width="7" height="7" fill="#fff9e9" opacity="0.85" />
          <rect x="145" y="23" width="7" height="7" fill="#fff9e9" opacity="0.85" />
          <rect x="152" y="16" width="7" height="7" fill="#fff9e9" opacity="0.85" />
        </svg>
      `;
    }
    if (game.art === 'study-bus') {
      return `
        <svg class="thumb-decor-island" viewBox="0 0 180 130" aria-hidden="true">
          <rect x="8" y="96" width="164" height="22" rx="4" fill="#1e2d3b" opacity="0.82" />
          <line x1="16" y1="107" x2="164" y2="107" stroke="#f3cf82" stroke-width="2.5" stroke-dasharray="10 8" />
          <g transform="translate(24 34)">
            <rect x="4" y="4" width="124" height="58" rx="9" fill="#f8fafc" stroke="#183642" stroke-width="2" />
            <rect x="4" y="40" width="124" height="22" rx="4" fill="#1d4ed8" />
            <rect x="4" y="36" width="124" height="5" fill="#f59e0b" />
            <rect x="12" y="12" width="24" height="18" rx="3" fill="#0f2940" />
            <rect x="40" y="12" width="26" height="18" rx="3" fill="#0f2940" />
            <rect x="70" y="12" width="26" height="18" rx="3" fill="#0f2940" />
            <rect x="100" y="12" width="22" height="22" rx="3" fill="#0f2940" />
            <rect x="104" y="7" width="16" height="4" rx="1.5" fill="#fbbf24" />
            <circle cx="122" cy="52" r="3.5" fill="#fef08a" />
            <circle cx="32" cy="64" r="11" fill="#0f172a" />
            <circle cx="32" cy="64" r="5" fill="#cbd5e1" />
            <circle cx="102" cy="64" r="11" fill="#0f172a" />
            <circle cx="102" cy="64" r="5" fill="#cbd5e1" />
          </g>
          <rect x="156" y="48" width="4" height="48" fill="#cbd5e1" />
          <circle cx="158" cy="44" r="9" fill="#0284c7" stroke="#fff9e9" stroke-width="2" />
        </svg>
      `;
    }
    return '';
  }

  function renderCatalog() {
    if (!els.gameGrid) return;
    const filtered = games.filter(matchesFilters);
    const hasActiveFilter = Boolean(state.query || state.subject !== 'all' || state.grade !== 'all');

    if (els.resultCount) {
      els.resultCount.textContent = `${filtered.length} / ${games.length} 件を表示中`;
    }

    if (filtered.length === 0) {
      els.gameGrid.innerHTML = '';
      if (els.emptyState) els.emptyState.hidden = false;
      return;
    }

    if (els.emptyState) els.emptyState.hidden = true;

    const cardsHtml = filtered
      .map((game) => {
        const launchUrl = getLaunchUrl(game);
        const playLabel = game.requiresBuild && isLocalFileProtocol() ? 'ビルド版を開く' : 'あそぶ';
        const unitCount = Array.isArray(game.units) ? `${game.units.length}単元` : '';
        const techBadge = Array.isArray(game.techStack) ? game.techStack.slice(0, 3).join(' · ') : '';

        const artClass = game.art ? `art-${game.art}` : 'art-default';
        return `
          <article class="game-card">
            <div class="card-thumb ${escapeHtml(artClass)}">
              <div class="card-thumb-top">
                <span class="thumb-tag">${escapeHtml(game.subject)} · ${escapeHtml(game.grade)}</span>
                <span class="thumb-tag">${escapeHtml(game.genre || '学習ゲーム')}</span>
              </div>
              <div class="thumb-title">${escapeHtml(game.title)}</div>
              ${buildThumbDecor(game)}
            </div>

            <div class="card-body">
              <div class="badge-row">
                <span class="badge ${getStatusClass(game)}">${escapeHtml(game.statusLabel || '')}</span>
                ${game.origin ? `<span class="badge badge-grade">${escapeHtml(game.origin)}</span>` : ''}
              </div>
              <h3>${escapeHtml(game.title)}</h3>
              <p class="card-tagline">${escapeHtml(game.tagline || '')}</p>

              <div class="card-meta">
                ${unitCount ? `<span class="meta-pill">${escapeHtml(unitCount)}</span>` : ''}
                ${game.updatedAt ? `<span class="meta-pill">更新 ${escapeHtml(game.updatedAt)}</span>` : ''}
                ${techBadge ? `<span class="meta-pill">${escapeHtml(techBadge)}</span>` : ''}
              </div>

              <div class="card-footer-actions">
                <a class="btn btn-primary" href="${escapeHtml(launchUrl)}" target="_blank" rel="noopener">
                  ${escapeHtml(playLabel)} →
                </a>
                <button type="button" class="btn btn-secondary" data-open-detail="${escapeHtml(game.id)}">
                  遊び方を見る
                </button>
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    const placeholderHtml = !hasActiveFilter
      ? `
        <article class="game-card game-card-placeholder" aria-label="新しい学習ゲームの追加枠">
          <div class="placeholder-icon" aria-hidden="true">＋</div>
          <h3>次の学習ゲームを追加</h3>
          <p>
            これまでに ChatGPT で作った別のゲームや、これから作る新作フォルダをこのプロジェクトに追加し、
            <code>games.js</code> に1件追記するとここにカードが増えます。
          </p>
          <a class="btn btn-secondary" href="#how-to-add">追加方法を見る</a>
        </article>
      `
      : '';

    els.gameGrid.innerHTML = cardsHtml + placeholderHtml;
  }

  /* -------------------------------------------------------
     Detail Dialog
     ------------------------------------------------------- */
  function openGameDialog(gameId) {
    const game = games.find((g) => g.id === gameId);
    if (!game || !els.dialog) return;

    els.dialogEyebrow.textContent = `${game.subject || ''} · ${game.grade || ''} · ${game.genre || ''}`;
    els.dialogTitle.textContent = game.title;

    const launchUrl = getLaunchUrl(game);
    const unitsHtml = (game.units || [])
      .map((u) => `<li><strong>${escapeHtml(u.code)}</strong>${escapeHtml(u.name)}</li>`)
      .join('');

    const worldsHtml = (game.worlds || [])
      .map(
        (w) => `
          <div class="world-item">
            <strong>${escapeHtml(w.name)}</strong>
            <p>${escapeHtml(w.description)}</p>
          </div>
        `
      )
      .join('');

    const highlightsHtml = (game.highlights || [])
      .map((item) => `<li>${escapeHtml(item)}</li>`)
      .join('');

    const a11yHtml = (game.accessibility || [])
      .map((item) => `<span class="badge">${escapeHtml(item)}</span>`)
      .join('');

    const controlsHtml = (game.controls || [])
      .map(
        (row) => `
          <tr>
            <td><strong>${escapeHtml(row.action)}</strong></td>
            <td>${escapeHtml(row.pc)}</td>
            <td>${escapeHtml(row.touch)}</td>
          </tr>
        `
      )
      .join('');

    const buildCommandsText = Array.isArray(game.buildCommands) ? game.buildCommands.join('\n') : '';

    els.dialogBody.innerHTML = `
      <div class="dialog-section">
        <div class="badge-row">
          <span class="badge ${getStatusClass(game)}">${escapeHtml(game.statusLabel || '')}</span>
          ${game.origin ? `<span class="badge badge-grade">${escapeHtml(game.origin)}</span>` : ''}
          ${game.sourceDir ? `<span class="badge">フォルダ: ${escapeHtml(game.sourceDir)}/</span>` : ''}
        </div>
        <p style="margin: 0 0 12px; font-weight: 700; color: var(--teal);">${escapeHtml(game.subtitle || '')}</p>
        <p style="margin: 0 0 16px;">${escapeHtml(game.tagline || '')}</p>

        <div class="dialog-actions">
          <a class="btn btn-primary" href="${escapeHtml(launchUrl)}" target="_blank" rel="noopener">
            ${game.requiresBuild && isLocalFileProtocol() ? 'ビルド版（dist）を開く ↗' : 'このゲームであそぶ ↗'}
          </a>
          ${game.repoUrl ? `<a class="btn btn-secondary" href="${escapeHtml(game.repoUrl)}" target="_blank" rel="noopener">GitHub リポジトリ</a>` : ''}
          ${buildCommandsText ? `<button type="button" class="btn btn-secondary" id="copy-build-cmd">起動コマンドをコピー</button>` : ''}
        </div>

        ${game.requiresBuild ? `
          <div class="notice-box" style="margin-top: 14px;">
            <strong>ローカルで初めて遊ぶ場合：</strong>
            このゲームは Vite / React プロジェクトのため、Node.js（24 LTS）環境で以下を実行して起動・ビルドしてください。
            <pre class="command-block">${escapeHtml(buildCommandsText)}</pre>
          </div>
        ` : ''}
      </div>

      ${unitsHtml ? `
        <div class="dialog-section">
          <h3>学習できる単元</h3>
          <ul class="unit-chips" style="margin-bottom: 0;">${unitsHtml}</ul>
        </div>
      ` : ''}

      ${worldsHtml ? `
        <div class="dialog-section">
          <h3>ワールド・ステージ構成</h3>
          <div class="worlds-grid">${worldsHtml}</div>
          ${Array.isArray(game.buildings) && game.buildings.length ? `
            <p style="margin: 12px 0 0; font-size: 0.88rem; color: var(--ink-muted);">
              <strong>配置できる建物：</strong>${escapeHtml(game.buildings.join(' / '))}
            </p>
          ` : ''}
        </div>
      ` : ''}

      ${highlightsHtml ? `
        <div class="dialog-section">
          <h3>特徴・見どころ</h3>
          <ul class="dialog-list">${highlightsHtml}</ul>
        </div>
      ` : ''}

      ${controlsHtml ? `
        <div class="dialog-section">
          <h3>操作方法</h3>
          <div class="controls-table-wrap">
            <table class="controls-table">
              <thead>
                <tr>
                  <th>操作</th>
                  <th>PC / Chromebook</th>
                  <th>タッチ端末</th>
                </tr>
              </thead>
              <tbody>${controlsHtml}</tbody>
            </table>
          </div>
        </div>
      ` : ''}

      ${a11yHtml ? `
        <div class="dialog-section">
          <h3>あんしん設計・アクセシビリティ</h3>
          <div class="badge-row" style="margin-bottom: 0;">${a11yHtml}</div>
        </div>
      ` : ''}

      ${game.verification ? `
        <div class="dialog-section">
          <h3>実装・検証メモ</h3>
          <p style="margin: 0; font-size: 0.9rem; color: var(--ink-muted);">${escapeHtml(game.verification)}</p>
          ${Array.isArray(game.techStack) ? `
            <div class="card-meta" style="margin: 12px 0 0;">
              ${game.techStack.map((t) => `<span class="meta-pill">${escapeHtml(t)}</span>`).join('')}
            </div>
          ` : ''}
        </div>
      ` : ''}
    `;

    const copyBtn = document.getElementById('copy-build-cmd');
    if (copyBtn && buildCommandsText) {
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(buildCommandsText);
          copyBtn.textContent = 'コピーしました！';
          setTimeout(() => {
            copyBtn.textContent = '起動コマンドをコピー';
          }, 1800);
        } catch {
          copyBtn.textContent = '手動で選択してコピーしてください';
        }
      });
    }

    if (typeof els.dialog.showModal === 'function') {
      els.dialog.showModal();
    } else {
      els.dialog.setAttribute('open', 'open');
    }
  }

  function closeGameDialog() {
    if (!els.dialog) return;
    if (typeof els.dialog.close === 'function') {
      els.dialog.close();
    } else {
      els.dialog.removeAttribute('open');
    }
  }

  function initDialogEvents() {
    document.addEventListener('click', (event) => {
      const trigger = event.target.closest('[data-open-detail]');
      if (trigger) {
        openGameDialog(trigger.dataset.openDetail);
      }
    });

    if (els.dialogClose) {
      els.dialogClose.addEventListener('click', closeGameDialog);
    }

    if (els.dialog) {
      els.dialog.addEventListener('click', (event) => {
        if (event.target === els.dialog) {
          closeGameDialog();
        }
      });
    }
  }

  /* -------------------------------------------------------
     Boot
     ------------------------------------------------------- */
  initA11yToolbar();
  renderHero();
  renderFeatured();
  initFilters();
  renderCatalog();
  initDialogEvents();
})();

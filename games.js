/**
 * 学習用ゲーム カタログデータ（STUDY GAME WORLD）
 * ---------------------------------------------------------
 * 新しい学習ゲームを追加するときは、下の LEARNING_GAMES 配列に
 * オブジェクトを1件追加するだけでホームページに自動反映されます。
 */
window.PORTAL_CONFIG = {
  siteTitle: 'STUDY GAME WORLD',
  siteEyebrow: '学習用ゲーム ポータル',
  heroHeading: 'あそびながら、\n学びが広がる。',
  heroLead:
    '算数などの学びをゲームで楽しく体験できる学習ゲーム集です。ログイン不要・ブラウザだけで、パソコンやタブレットからすぐに遊べます。',
};

window.LEARNING_GAMES = [
  {
    id: 'study-world',
    title: 'STUDY WORLD',
    subtitle: '学ぶたび、世界が広がる。',
    tagline:
      '島を歩き回り、算数の問題で資源やコインを集めて、マイアイランドに建物を建てたり家の中を家具で模様替えしたりできる小学5年生向けの学習型3Dサンドボックス。',
    subject: '算数',
    grade: '小学5年生',
    gradeGroup: '小学5年',
    genre: '3Dサンドボックス・建築',
    status: 'playable',
    statusLabel: '公開中・すぐ遊べる',
    featured: true,
    art: 'study-world',
    updatedAt: '2026-12-07',
    origin: 'ChatGPT で制作',
    sourceDir: 'study-world',
    repoUrl: 'https://github.com/ryo609bass2/study-world',
    playUrl: 'https://ryo609bass2.github.io/study-world/',
    deployUrl: 'https://ryo609bass2.github.io/study-world/',
    requiresBuild: false,
    techStack: ['React 19', 'Three.js', 'TypeScript', 'Vite', 'IndexedDB'],
    stats: [
      { label: '対応単元', value: '5単元 / 8技能' },
      { label: 'ワールド数', value: '4つの島' },
      { label: '難易度', value: '基礎・標準・発展' },
      { label: 'セーブ', value: '端末内保存 + JSON' },
    ],
    units: [
      { code: 'M01', name: '整数のたし算・ひき算' },
      { code: 'M02', name: '整数のかけ算・わり算' },
      { code: 'M03', name: '小数のたし算・ひき算' },
      { code: 'M04', name: '小数のかけ算' },
      { code: 'M05', name: '小数のわり算' },
    ],
    worlds: [
      {
        name: 'マイアイランド',
        description: 'はじまりの宝箱や作業台があり、集めた資源で建物を配置可能。建てた「小さな家」の中に入って、買った家具で自由に模様替えできます。',
      },
      {
        name: '中央広場',
        description: '案内係・ショップ・掲示板が集まる拠点。ショップでは建物・素材に加えて家具も購入でき、各エリアへのポータルがつながっています。',
      },
      {
        name: '森林・鉱山',
        description: '木材・石材の採集、遺跡の宝箱、橋の修復ミッション、採掘クエストや発見スポットを探索します。',
      },
      {
        name: '挑戦の島',
        description: '足場を渡って3・5・10ゲートに挑むオビーチャレンジ。チェックポイントや安全パネルも完備。',
      },
    ],
    buildings: ['小さな家', '倉庫', '花壇', 'ベンチ', '石畳'],
    highlights: [
      '建てた「小さな家」の中に入って歩けるハウジング機能を搭載。コインで10種類の家具を購入し、回転・重ね置き（ラグ対応）・移動・収納・取り消しで自由に模様替え可能。',
      '3Dの島探索と「学習クイックスタート」の両対応。採掘クエストは時間制限がなく、WebGL非対応端末でも利用可能。',
      '全8技能×3難易度の問題生成と、段階的なヒント・手順ガイドを内蔵。',
      '匿名プロフィールで端末内（IndexedDB）に保存。外部送信なしで、JSON書き出し・復元にも対応。',
      '文字サイズ拡大、シンプルHUD、左利き用タッチ配置、動き軽減など学校・家庭で使いやすい個別設定。',
    ],
    accessibility: [
      'ログイン不要・外部送信なし',
      '文字拡大（1.0〜1.5倍）',
      'シンプルHUD・サポートモード',
      '学習とオビーの難易度分離',
      '左利きタッチ操作対応',
      'PC / Chromebook / タブレット対応',
    ],
    controls: [
      { action: '移動', pc: 'WASD・方向キー', touch: '移動スティック' },
      { action: '走る・ジャンプ', pc: 'Shift・Space', touch: '走る切替・ジャンプ' },
      { action: '調べる・採集', pc: 'E または F', touch: '近くに出るボタン' },
      { action: 'カメラ・拡大縮小', pc: '右ドラッグ・ホイール', touch: 'スワイプ・ピンチ' },
      { action: '建築・持ち物', pc: 'B / I', touch: '建築・持ち物ボタン' },
      { action: '学習・マップ・戻る', pc: 'L・M・Esc', touch: '画面内メニュー' },
    ],
  },
  {
    id: 'study-trigger',
    title: 'STUDY TRIGGER',
    subtitle: '分数のかけ算 × SFシューティング！',
    tagline:
      '小学校6年生向けの「分数のかけ算」を、学習フェーズと30秒間のSF射撃フェーズで交互に攻略するブラウザゲーム。',
    subject: '算数',
    grade: '小学6年生',
    gradeGroup: '小学6年',
    genre: 'SFシューティング',
    status: 'playable',
    statusLabel: '公開中・すぐ遊べる',
    featured: false,
    art: 'study-trigger',
    updatedAt: '2026-11-25',
    origin: 'ChatGPT で制作',
    repoUrl: 'https://github.com/ryo609bass2/study-trigger',
    playUrl: 'https://ryo609bass2.github.io/study-trigger/',
    deployUrl: 'https://ryo609bass2.github.io/study-trigger/',
    requiresBuild: false,
    techStack: ['HTML', 'CSS', 'ES Modules', 'Canvas 2D'],
    stats: [
      { label: '収録問題数', value: '60問' },
      { label: '1ミッション', value: '学習10問＋ボス3問' },
      { label: '学習時間', value: '時間無制限' },
      { label: '共用端末', value: 'ゲストモード対応' },
    ],
    units: [
      { code: 'F01', name: '分数のかけ算（全60問バンク）' },
      { code: 'F02', name: '約分・計算のくふう' },
    ],
    worlds: [
      {
        name: '学習フェーズ（5問 × 2回）',
        description: '時間無制限でじっくり解答。ヒント・解説・一時保留を使って確実に理解を深めます。',
      },
      {
        name: 'SF射撃フェーズ（30秒 × 2回）',
        description: 'マウスやタッチで的を狙って撃つアクションパート。装填や特殊能力も活用できます。',
      },
      {
        name: 'ボス認証フェーズ（3問）',
        description: 'ミッションの仕上げに3問の認証チャレンジ！補助射撃なら中央コアを時間無制限で狙えます。',
      },
    ],
    highlights: [
      '「学習5問 → 射撃30秒 → 学習5問 → 射撃30秒 → ボス認証3問」のテンポよい構成で集中力が続きます。',
      '学習パートは時間無制限で、ヒント・解説・保留に対応。',
      'ボス戦で時間切れになってもダメージが残る安心設計＋補助射撃モードを用意。',
      '共用端末では記録を残さないゲストモードが選べ、設定から記録の書き出し・読み込み・初期化も可能。',
    ],
    accessibility: [
      'ログイン不要・外部送信なし',
      '学習パート時間無制限',
      'ヒント・解説・補助射撃あり',
      '共用端末向けゲストモード',
      '横向き画面推奨（960×540以上）',
    ],
    controls: [
      { action: '学習の解答', pc: 'クリック / 数字キー 1〜4', touch: '選択肢をタップ' },
      { action: '的をねらって射撃', pc: 'マウス移動・クリック', touch: '画面をタップ' },
      { action: 'リロード（装填）', pc: 'R キー', touch: '画面内ボタン' },
      { action: '特殊能力', pc: 'Space キー', touch: '画面内ボタン' },
      { action: '一時停止', pc: 'Esc キー', touch: '一時停止ボタン' },
    ],
  },
  {
    id: 'study-racers',
    title: 'スタディレーサーズ',
    subtitle: '算数ブーストでサーキットを駆け抜けろ！',
    tagline:
      '小学6年生の算数（分数の乗除・比・比例）を解いてブースト＆アイテムを獲得し、CPU3台と3周レースを競う見下ろし2Dレーシングゲーム。',
    subject: '算数',
    grade: '小学6年生',
    gradeGroup: '小学6年',
    genre: '2Dレーシング',
    status: 'playable',
    statusLabel: '公開中・すぐ遊べる',
    featured: false,
    art: 'study-racers',
    updatedAt: '2026-11-24',
    origin: 'ChatGPT で制作',
    repoUrl: 'https://github.com/ryo609bass2/study-racers',
    playUrl: 'https://ryo609bass2.github.io/study-racers/',
    deployUrl: 'https://ryo609bass2.github.io/study-racers/',
    requiresBuild: false,
    techStack: ['HTML', 'CSS', 'JavaScript', 'Canvas 2D'],
    stats: [
      { label: '収録問題数', value: '45問' },
      { label: 'レース構成', value: '3周 / 算数5問' },
      { label: 'コース・マシン', value: '3コース × 3台' },
      { label: '解答中', value: '全車停止・時間無制限' },
    ],
    units: [
      { code: 'R01', name: '分数のかけ算・わり算' },
      { code: 'R02', name: '比と比の値' },
      { code: 'R03', name: '比例と反比例' },
    ],
    worlds: [
      {
        name: '3つのサーキット',
        description: '直線・S字・折り返しなど特徴の異なる3コースから選んでレースに挑戦できます。',
      },
      {
        name: '3台のマシン選択',
        description: '走り方の特徴が異なる3台のマシンから自分に合ったマシンを選べます。',
      },
      {
        name: '算数チェックポイント（5問）',
        description: '正解するとブーストエネルギーを獲得！第2・第4問ではレースを有利にするアイテムも手に入ります。',
      },
    ],
    highlights: [
      '問題を考える間は全車が停止し、時間制限なしで落ち着いて計算できます。',
      '学習難易度・CPU難易度・運転アシスト（自動アクセル）をそれぞれ個別に設定可能。',
      'ヒント・サポート用の図・レース後の復習機能に加え、直近20レースの履歴を端末内に保存。',
      '単一HTMLで軽快に動作し、キーボードでもタブレットのタッチ操作でも快適に遊べます。',
    ],
    accessibility: [
      'ログイン不要・外部送信なし',
      '解答中は全車停止＆時間無制限',
      'ヒント・サポート図・復習つき',
      '運転アシスト（オートアクセル）',
      '学習・CPU難易度の個別設定',
      'PC / タッチ端末両対応',
    ],
    controls: [
      { action: 'ハンドル（左右）', pc: '← → または A・D', touch: '画面下の左右ボタン' },
      { action: 'アクセル / ブレーキ', pc: '↑↓ または W・S', touch: 'アクセル・ブレーキボタン' },
      { action: 'ブースト（エネルギー40）', pc: 'Space キー', touch: 'ブーストボタン' },
      { action: 'アイテム使用', pc: 'E キー', touch: 'アイテムボタン' },
      { action: 'コースに戻る / 一時停止', pc: 'R / Esc', touch: '画面内ボタン' },
      { action: '答えを選択', pc: '1・2・3 キー / クリック', touch: '選択肢をタップ' },
    ],
  },
];

/*
 * 【新しいゲームの追加テンプレート】
 * 上の LEARNING_GAMES 配列の末尾に以下のように追加できます：
 *
 * {
 *   id: 'kanji-quest',
 *   title: '漢字クエスト',
 *   subtitle: '読み書きで冒険しよう',
 *   tagline: '部首や熟語の問題を解いてステージを進む漢字学習ゲーム。',
 *   subject: '国語',
 *   grade: '小学4〜5年生',
 *   gradeGroup: '小学5年',
 *   genre: 'クイズ・RPG',
 *   status: 'playable',
 *   statusLabel: '公開中・すぐ遊べる',
 *   featured: false,
 *   art: 'default',
 *   updatedAt: '2026-12-06',
 *   origin: 'ChatGPT で制作',
 *   playUrl: 'https://ryo609bass2.github.io/kanji-quest/',
 *   deployUrl: 'https://ryo609bass2.github.io/kanji-quest/',
 *   requiresBuild: false,
 *   techStack: ['HTML', 'CSS', 'JavaScript'],
 *   stats: [{ label: '問題数', value: '120問' }],
 *   units: [{ code: 'K01', name: '小学5年の漢字' }],
 *   highlights: ['ブラウザだけでそのまま遊べます。'],
 *   accessibility: ['キーボード・タッチ対応'],
 * }
 */

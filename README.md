<img src="assets/icon.svg" width="64" height="64" alt="">

# STUDY GAME WORLD（学習用ゲーム ポータル）

これまで制作してきた学習用ゲームを教科・学年別にまとめて、児童がブラウザからすぐに参加できるホームページです。

- **公開URL**: https://ryo609bass2.github.io/study-game-world/

## 収録中の学習ゲーム

| ゲーム | 教科・対象 | 公開URL | 概要 |
| --- | --- | --- | --- |
| **STUDY WORLD** | 算数（小学5年生） | [あそぶ](https://ryo609bass2.github.io/study-world/) | 島を歩き、算数（M01〜M05）で資源を集めてマイアイランドをつくる学習型3Dサンドボックス |
| **STUDY TRIGGER** | 算数（小学6年生） | [あそぶ](https://ryo609bass2.github.io/study-trigger/) | 分数のかけ算（60問）を学習フェーズと30秒SF射撃で練習するブラウザゲーム |
| **スタディレーサーズ** | 算数（小学6年生） | [あそぶ](https://ryo609bass2.github.io/study-racers/) | 分数の乗除・比・比例（45問）でブーストして競う見下ろし2Dレーシングゲーム |
| **STUDY BUS** | 社会（小学6年生） | [あそぶ](https://ryo609bass2.github.io/study-bus/) | 小学6年社会（全4単元・100問）でコインを集め、小型〜大型・2階建てバスを多段シフトで運転する3Dシミュレーター |

## 新しい学習ゲームを追加する方法

1. [games.js](games.js) の `window.LEARNING_GAMES` 配列に 1 件オブジェクトを追記します（ファイル末尾にテンプレートがあります）。
2. `main` ブランチへ push すると、`.github/workflows/pages.yml` が自動で GitHub Pages を更新します。

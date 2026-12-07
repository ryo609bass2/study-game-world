import { test, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

async function setup(page: Page, entry: 'island' | 'quick') {
  await page.goto('./');
  await page.getByRole('button', { name: entry === 'quick' ? '学習クイックスタート' : '島の冒険をはじめる' }).click();
  await page.getByRole('button', { name: 'プロフィールを作る' }).click();
}

async function readAnswer(page: Page) {
  const expression = (await page.locator('.equation').innerText()).split('＝')[0].trim().replace(/−/g, '-');
  const [rawA, op, rawB, , extra] = expression.split(' ');
  const a = Number(rawA), b = Number(rawB);
  const result = op === '+' ? a + b : op === '-' ? a - b : op === '÷' ? a / b : a * b;
  return String(Number((result + Number(extra ?? 0)).toFixed(6)));
}

async function correct(page: Page) {
  const submit = page.getByRole('button', { name: '答える', exact: true });
  await expect(submit).toBeVisible();
  await expect(submit).toBeEnabled();
  const answer = await readAnswer(page);
  const options = page.getByRole('group', { name: '答えの選択肢' });
  if (await options.count()) await options.locator('button').filter({ hasText: new RegExp('^[1-4]' + answer.replace('.', '\\.') + '$') }).click();
  else await page.getByRole('textbox', { name: '答え', exact: true }).fill(answer);
  await submit.click();
  await expect(page.getByText('正解！', { exact: false })).toBeVisible();
}

async function moveUntil(page: Page, key: string, target: Locator) {
  await page.keyboard.down(key);
  try {
    await expect(target).toBeVisible();
  } finally {
    await page.keyboard.up(key);
  }
}

test('T01/T05/T17 島で宝箱を開け、3問で家を作り、サブパスを再読込して復元', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await setup(page, 'island');
  await expect(page.locator('[data-world=home] canvas')).toBeVisible();
  const chest = page.getByRole('button', { name: /はじまりの宝箱/ });
  await moveUntil(page, 'a', chest);
  await chest.click();
  await page.getByRole('button', { name: 'はじめての3問' }).click();
  for (let i = 0; i < 3; i++) {
    await correct(page);
    await page.getByRole('button', { name: i < 2 ? '次の問題へ' : '結果を見る' }).click();
  }
  await expect(page.getByRole('dialog')).toContainText('40');
  await page.getByRole('button', { name: '家を作る' }).click();
  await page.getByRole('button', { name: '作る 小さな家' }).click();
  await page.getByRole('button', { name: 'ここに配置' }).click();
  await expect(page.getByText('中央広場に行こう')).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: '島の冒険を続ける' }).click();
  await page.getByRole('button', { name: /^プロフィール [A-Z0-9]/ }).click();
  await page.getByRole('button', { name: '建築・持ち物' }).click();
  await expect(page.getByRole('dialog')).toContainText('配置済み');
  expect(errors).toEqual([]);
});

test('T02/T04/T06 中断したクイックを復元し、ヒント後も同額の報酬', async ({ page }) => {
  await setup(page, 'quick');
  await page.getByLabel('問題数').selectOption('5');
  await page.getByLabel('答え方').selectOption('number');
  await page.getByRole('button', { name: 'ミッションをはじめる' }).click();
  await page.getByRole('button', { name: 'ヒント', exact: true }).click();
  await correct(page);
  await page.getByRole('button', { name: 'セーブして中断' }).click();
  await page.reload();
  await page.getByRole('button', { name: '学習クイックスタート' }).click();
  await page.getByRole('button', { name: /^プロフィール [A-Z0-9]/ }).click();
  await page.getByRole('button', { name: '採掘クエストを再開' }).last().click();
  await expect(page.getByText('正解！', { exact: false })).toBeVisible();
  for (let i = 1; i < 5; i++) {
    await page.getByRole('button', { name: '次の問題へ' }).click();
    await correct(page);
  }
  await page.getByRole('button', { name: '結果を見る' }).click();
  await expect(page.getByRole('dialog')).toContainText('+90');
  await expect(page.getByRole('dialog')).toContainText('+15');
  await expect(page.getByRole('dialog')).toContainText('+70 XP');
});

test('T11/T12 発展の算数とアシスト足場を組み合わせ、落下後にゲートをクリア', async ({ page }) => {
  await setup(page, 'quick');
  await page.getByRole('button', { name: /^オビーチャレンジ/ }).click();
  await page.getByLabel('学習の難しさ').selectOption('advanced');
  await page.getByLabel('操作の難しさ').selectOption('assist');
  await page.getByLabel('答え方').selectOption('number');
  await page.getByRole('button', { name: 'ミッションをはじめる' }).click();
  await expect(page.locator('[data-world^=obby] canvas')).toBeVisible();
  await moveUntil(page, 'd', page.getByText('チェックポイントに戻ったよ。'));
  const gate = page.getByRole('button', { name: /算数ゲートをひらく/ });
  await moveUntil(page, 'w', gate);
  await gate.click();
  await correct(page);
  await page.getByRole('button', { name: '次の足場へ' }).click();
  await expect(page.getByText('チェックポイント 2 / 3')).toBeVisible();
});

test('T13 800×600タッチ環境・1.5倍で学習画面のボタンが利用できる', async ({ browser }) => {
  const context = await browser.newContext({
    baseURL: 'http://127.0.0.1:4173/study-world/',
    viewport: { width: 800, height: 600 }, hasTouch: true,
  });
  const page = await context.newPage();
  try {
    await setup(page, 'quick');
    await page.getByLabel('答え方').selectOption('number');
    await page.getByRole('button', { name: 'ミッションをはじめる' }).tap();
    await page.getByRole('button', { name: 'セーブして中断' }).tap();
    await page.getByRole('button', { name: '設定', exact: true }).tap();
    await page.getByLabel('文字の大きさ').selectOption('1.5');
    await page.getByRole('button', { name: '設定を保存' }).tap();
    await page.setViewportSize({ width: 600, height: 800 });
    await page.getByRole('button', { name: '採掘クエストを再開' }).tap();
    const flow = page.getByRole('dialog');
    expect(await flow.evaluate(el => el.scrollWidth <= el.clientWidth + 2)).toBe(true);
    await expect(page.getByRole('button', { name: 'ヒント', exact: true })).toBeEnabled();
  } finally { await context.close(); }
});

test('T16 WebGLを無効にしても採掘で保存できる', async ({ page }) => {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    Reflect.set(HTMLCanvasElement.prototype, 'getContext',
      function (this: HTMLCanvasElement, type: string, ...args: unknown[]) {
        return type.startsWith('webgl') ? null : Reflect.apply(getContext, this, [type, ...args]);
      });
  });
  await setup(page, 'island');
  await expect(page.getByRole('heading', { name: '3Dを表示できません' })).toBeVisible();
  await page.getByRole('button', { name: '採掘クエストへ' }).click();
  await page.getByLabel('問題数').selectOption('1');
  await page.getByRole('button', { name: 'ミッションをはじめる' }).click();
  await correct(page);
  await page.getByRole('button', { name: '結果を見る' }).click();
  await expect(page.getByRole('dialog')).toContainText('+30');
});

test('T18 ハウジング：家に入り、家具を買って室内に配置・回転し、退室後に再読込して復元確認', async ({ page }) => {
  test.slow();
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    const url = message.location().url;
    // テストサーバーの配信範囲外に対するブラウザ標準のアイコン要求は除く。
    if (message.type() === 'error' && !url.endsWith('/favicon.ico')) errors.push(`${message.text()} ${url}`.trim());
  });
  const home = page.locator('[data-world=home] canvas');
  const room = page.locator('[data-world^=house-] canvas');
  const enter = page.getByRole('button', { name: '家に入る', exact: true });
  const hud = page.locator('.hud-top');
  const nav = page.getByRole('navigation', { name: '家の操作' });
  const inventory = page.getByRole('dialog', { name: '模様替え' });
  const plant = inventory.getByRole('listitem').filter({ hasText: '観葉植物' });

  async function walkToDoor() {
    await expect(home).toBeVisible();
    // 初期ヨー角 .45 を右ドラッグで 0 にし、W を初期の家の玄関へ向ける。
    const bounds = await home.boundingBox();
    if (!bounds) throw new Error('マイアイランドの3D画面が見つかりません。');
    const x = bounds.x + bounds.width / 2, y = bounds.y + bounds.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(x + 90, y);
    await page.mouse.up({ button: 'right' });
    await moveUntil(page, 'w', enter);
    await enter.click();
    await expect(room).toBeVisible();
    await expect(hud.getByText('小さな家', { exact: true })).toBeVisible();
  }

  await setup(page, 'island');
  await expect(home).toBeVisible();
  const chest = page.getByRole('button', { name: /はじまりの宝箱/ });
  await moveUntil(page, 'a', chest);
  await chest.click();
  await page.getByRole('button', { name: 'はじめての3問' }).click();
  for (let i = 0; i < 3; i++) {
    await correct(page);
    await page.getByRole('button', { name: i < 2 ? '次の問題へ' : '結果を見る' }).click();
  }
  await page.getByRole('button', { name: '家を作る' }).click();
  await page.getByRole('button', { name: '作る 小さな家' }).click();
  await page.getByRole('button', { name: 'ここに配置' }).click();
  await expect(page.getByText('中央広場に行こう')).toBeVisible();

  // 宝箱への横移動による位置の差を、ホームの通常操作でリセットする。
  const oldCanvas = await home.elementHandle();
  if (!oldCanvas) throw new Error('マイアイランドの3D画面が見つかりません。');
  await page.getByRole('button', { name: 'ホーム', exact: true }).click();
  await oldCanvas.waitForElementState('hidden');
  await walkToDoor();
  await expect(hud.locator('.coin b')).toHaveText('10');

  await nav.getByRole('button', { name: '家具ショップ', exact: true }).click();
  const shop = page.getByRole('dialog', { name: '家具ショップ' });
  await shop.getByRole('button', { name: '買う 観葉植物', exact: true }).click();
  const confirmation = page.getByRole('dialog', { name: '確認' });
  await expect(confirmation).toContainText('観葉植物を 10コインで買う？');
  await confirmation.getByRole('button', { name: '進む' }).click();
  await expect(shop.getByText('観葉植物を買ったよ！')).toBeVisible();
  await expect(hud.locator('.coin b')).toHaveText('0');
  await shop.getByRole('button', { name: '模様替えへ' }).click();
  await plant.getByRole('button', { name: '配置する 観葉植物' }).click();

  const controls = page.getByRole('complementary', { name: '模様替え操作' });
  await controls.getByRole('button', { name: '回転' }).click();
  await expect(controls.getByRole('status')).toContainText('90°');
  await controls.getByRole('button', { name: 'ここに配置' }).click();
  await nav.getByRole('button', { name: '模様替え', exact: true }).click();
  await expect(plant).toContainText('この部屋に配置済み');
  await inventory.getByRole('button', { name: '閉じる', exact: true }).click();
  await hud.getByRole('button', { name: '外に出る', exact: true }).click();
  await expect(home).toBeVisible();
  await expect(enter).toBeVisible();

  await page.reload();
  await page.getByRole('button', { name: '島の冒険を続ける' }).click();
  await page.getByRole('button', { name: /^プロフィール [A-Z0-9]/ }).click();
  await walkToDoor();
  await nav.getByRole('button', { name: '模様替え', exact: true }).click();
  await expect(plant).toContainText('この部屋に配置済み');
  await plant.getByRole('button', { name: '移動する 観葉植物' }).click();
  await expect(controls.getByRole('status')).toContainText('90°');
  expect(errors).toEqual([]);
});

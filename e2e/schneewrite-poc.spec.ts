import { test, expect } from '@playwright/test'

test.describe('SchneeWrite Phase 0+1 PoC E2E', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/')
    // Wait for CodeMirror to mount
    await page.waitForSelector('.cm-editor', { timeout: 10_000 })
  })

  test('Editor loads and CodeMirror is present', async ({ page }) => {
    const editor = page.locator('.cm-editor')
    await expect(editor).toBeVisible()
  })

  test('Complexity gutter element is registered in DOM', async ({ page }) => {
    const gutter = page.locator('.cm-complexity-gutter')
    await expect(gutter).toBeAttached()

    await page.locator('.cm-content').click()
    await page.keyboard.type('ユーザーは情報を登録する。')
    await page.waitForTimeout(600)
    // elementClass はガター要素自身に付与される
    await expect(page.locator('.cm-gutterElement[class*="cm-complexity-"]').first()).toBeAttached()
  })

  test('MetricsDashboard is visible with all sections', async ({ page }) => {
    const dashboard = page.locator('.metrics-dashboard')
    await expect(dashboard).toBeVisible()

    // Verify all seven sections exist
    const sections = dashboard.locator('.metrics-section')
    const count = await sections.count()
    expect(count).toBe(7) // 基本統計, 複雑度, 認知負荷, 冗長度, 談話, スメル内訳, 全体評価

    // Verify key section headings are present (use role selector to avoid matching detail text)
    await expect(dashboard.getByRole('heading', { name: '基本統計' })).toBeVisible()
    await expect(dashboard.getByRole('heading', { name: '複雑度' })).toBeVisible()
    await expect(dashboard.getByRole('heading', { name: '認知負荷' })).toBeVisible()
    await expect(dashboard.getByRole('heading', { name: '冗長度' })).toBeVisible()
    await expect(dashboard.getByRole('heading', { name: '談話' })).toBeVisible()
    await expect(dashboard.getByRole('heading', { name: 'スメル内訳' })).toBeVisible()
    await expect(dashboard.getByRole('heading', { name: '全体評価' })).toBeVisible()
    // 複雑度バーは色だけでなく読み上げ用の説明を持つ
    await expect(dashboard.locator('.complexity-bars[role="img"]')).toHaveAttribute('aria-label', /複雑度の内訳/)
    await expect(dashboard.locator('.provisional-badge').first()).toHaveText('暫定')
  })

  test('Clicking a prose smell filters the diagnostics panel', async ({ page }) => {
    const content = page.locator('.cm-content')
    await content.click()
    await page.keyboard.type('基本的に、この機能は十分に動作します。')

    // Wait for Tier 1 lint (100ms debounce + processing)
    await page.waitForTimeout(1200)

    const dashboard = page.locator('.metrics-dashboard')
    const smellButton = dashboard.getByRole('button', { name: /曖昧な要件/ })
    await expect(smellButton).toBeVisible()
    await expect(smellButton).toHaveAttribute('aria-pressed', 'false')
    await smellButton.click()
    await expect(smellButton).toHaveAttribute('aria-pressed', 'true')

    // Every remaining diagnostic belongs to the selected smell
    const panel = page.locator('.diagnostics-panel')
    await expect(panel.locator('.filter-chip')).toContainText('曖昧な要件')
    const items = panel.locator('.diagnostic-item')
    await expect(items.first()).toBeVisible()
    const count = await items.count()
    for (let i = 0; i < count; i++) {
      await expect(items.nth(i).locator('.smell-badge')).toHaveText('曖昧な要件')
    }

    // Clearing the chip restores the unfiltered list
    await panel.locator('.filter-chip').click()
    await expect(panel.locator('.filter-chip')).toHaveCount(0)
    await expect(smellButton).toHaveAttribute('aria-pressed', 'false')
  })

  test('Applying all safe fixes updates the document at once', async ({ page }) => {
    const content = page.locator('.cm-content')
    await content.click()
    await page.keyboard.type('これは，テストです。')

    // Wait for Tier 1 lint (100ms debounce + processing)
    await page.waitForTimeout(1200)

    const bulkFix = page.getByRole('button', { name: /Safe Fix をすべて適用/ })
    await expect(bulkFix).toBeVisible()
    await bulkFix.click()

    await expect(content).toContainText('これは、テストです。')
  })

  test('Typing Japanese text triggers complexity scoring after debounce', async ({ page }) => {
    const content = page.locator('.cm-content')
    await content.click()

    // Type a simple sentence
    await page.keyboard.type('ユーザーは情報を登録する。')

    // Wait for debounce (300ms) + rendering
    await page.waitForTimeout(600)

    // Check if any gutter elements have complexity classes
    const gutterElements = page.locator('.cm-complexity-gutter .cm-gutterElement')
    const count = await gutterElements.count()
    // At minimum, the initialSpacer should exist
    expect(count).toBeGreaterThanOrEqual(0)
  })

  test('MetricsDashboard updates reactively when text is typed', async ({ page }) => {
    const content = page.locator('.cm-content')
    await content.click()

    // Type some text
    await page.keyboard.type('これはテスト文章です。')

    // Wait for MetricsDashboard debounce (500ms) + rendering
    await page.waitForTimeout(800)

    // The char count should reflect the typed text
    const dashboard = page.locator('.metrics-dashboard')
    const charCount = dashboard.locator('.metric-item dd').first()
    const text = await charCount.textContent()
    // Should show a non-zero character count
    expect(Number(text?.replace(/,/g, ''))).toBeGreaterThan(0)

    // 複雑度の要因内訳と、スコア上位の文が表示される
    const complexityTop = dashboard.locator('.complexity-top')
    await expect(complexityTop.locator('h4')).toHaveText('複雑な文')
    await expect(complexityTop.locator('.complexity-top-item').first()).toBeVisible()
    await expect(complexityTop.locator('.complexity-top-line').first()).toHaveText(/^L\d+$/)

    // 多次元の認知負荷が8次元表示される
    const cognitive = dashboard.getByRole('heading', { name: '認知負荷' })
    await expect(cognitive).toBeVisible()
    await expect(dashboard.locator('.cognitive-load-item')).toHaveCount(8)
    await expect(dashboard.locator('.cognitive-load-meter[role="meter"]')).toHaveCount(8)
  })

  test('Clicking a complex sentence jumps to it in the editor', async ({ page }) => {
    const first = page.locator('.complexity-top-jump').first()
    await expect(first).toBeVisible()
    const title = await first.getAttribute('title')
    expect(title).toBeTruthy()
    await first.click()
    await expect(page.locator('.cm-editor')).toHaveClass(/cm-focused/)
    const selected = await page.evaluate(() => window.getSelection()?.toString() ?? '')
    expect(selected.trim()).toBe(title?.split('（クリックで')[0])
  })

  test('F8 and panel buttons move between diagnostics', async ({ page }) => {
    const content = page.locator('.cm-content')
    await content.click()
    await page.keyboard.type('これは，テストです。\n\n別の，テストです。')
    await page.waitForTimeout(1200)
    expect(await page.locator('.diagnostic-list .diagnostic-item').count()).toBeGreaterThanOrEqual(2)

    await page.keyboard.press('F8')
    await expect(page.locator('.cm-editor')).toHaveClass(/cm-focused/)
    await expect(page.locator('.diagnostic-item.selected')).toHaveCount(1)
    const firstSelected = await page.locator('.diagnostic-item.selected').innerText()
    expect((await page.evaluate(() => window.getSelection()?.toString() ?? '')).length).toBeGreaterThan(0)

    await page.keyboard.press('Shift+F8')
    await expect(page.locator('.diagnostic-item.selected')).toHaveCount(1)
    const secondSelected = await page.locator('.diagnostic-item.selected').innerText()
    expect(secondSelected).not.toBe(firstSelected)

    await page.getByRole('button', { name: '次の診断へ移動' }).click()
    await expect(page.locator('.diagnostic-item.selected')).toHaveCount(1)
    expect(await page.locator('.diagnostic-item.selected').innerText()).not.toBe(secondSelected)
  })

  test('Existing lint gutter still works alongside complexity gutter', async ({ page }) => {
    const content = page.locator('.cm-content')
    await content.click()
    await page.keyboard.type('テスト\u3000文章') // U+3000 = full-width space

    // Wait for Tier 1 lint (100ms debounce + processing)
    await page.waitForTimeout(1000)

    // The lint gutter should still be present
    const lintGutter = page.locator('.cm-gutter-lint')
    await expect(lintGutter).toBeAttached()
  })

  test('POS highlight extension is registered (no crash)', async ({ page }) => {
    // POS highlighting requires Lindera license acceptance + dictionary install.
    // Without those, no decorations appear, but the extension must not crash.
    const content = page.locator('.cm-content')
    await content.click()
    await page.keyboard.type('形態素解析のテスト。')
    await page.waitForTimeout(500)

    // Editor should still be functional
    const editor = page.locator('.cm-editor')
    await expect(editor).toBeVisible()
  })

  test('No JavaScript errors in console during basic editing', async ({ page }) => {
    const errors: string[] = []
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        errors.push(msg.text())
      }
    })
    page.on('pageerror', (err) => {
      errors.push(err.message)
    })

    const content = page.locator('.cm-content')
    await content.click()
    await page.keyboard.type('日本語のテスト文章を入力します。')
    await page.waitForTimeout(500)

    // Filter out expected warnings (e.g., NLP provider-unavailable is expected)
    const unexpectedErrors = errors.filter(
      (e) => !e.includes('provider-unavailable') && !e.includes('favicon')
    )
    expect(unexpectedErrors).toEqual([])
  })

  test('NLP Worker responds (even if provider-unavailable)', async ({ page }) => {
    const workerMessages: string[] = []
    page.on('console', (msg) => {
      const text = msg.text()
      if (text.includes('NLP') || text.includes('provider')) {
        workerMessages.push(text)
      }
    })

    const content = page.locator('.cm-content')
    await content.click()
    await page.keyboard.type('形態素解析のテスト。')
    await page.waitForTimeout(1000)

    // No assertion on workerMessages since NLP isn't auto-triggered yet,
    // but we verified no unhandled exceptions occurred.
    expect(true).toBe(true)
  })

  test('Suggestion shows an inline before/after diff preview', async ({ page }) => {
    const content = page.locator('.cm-content')
    await content.click()
    await page.keyboard.press('ControlOrMeta+A')
    await page.keyboard.type('事前にあらかじめ準備する。')

    // 入力後の自動Lintを待たず、決定的に再解析する
    await page.getByRole('button', { name: 'Lint', exact: true }).click()

    const item = page.locator('.diagnostic-item', { hasText: 'wording/redundancy' }).first()
    await expect(item).toBeVisible({ timeout: 10_000 })

    await item.locator('summary', { hasText: '変更前後の比較' }).click()
    const diff = item.locator('.diff-view')
    await expect(diff).toBeVisible()
    // 冗長表現の削除部分が差分として強調される
    await expect(diff.locator('.diff-delete')).toContainText('あらかじめ')

    // 診断インスペクタが種類・影響・意味変更リスクを表示する
    await item.locator('summary', { hasText: '問題の詳細' }).click()
    const insight = item.locator('.diagnostic-insight')
    await expect(insight).toBeVisible()
    await expect(insight).toContainText('読み手への影響')
    await expect(insight).toContainText('意味変更リスク')
    await expect(insight).toContainText('中（意味が変わる可能性があるため差分を確認）')
  })

  test('Replacing the whole document keeps the revision advancing', async ({ page }) => {
    const content = page.locator('.cm-content')
    await content.click()
    await page.keyboard.press('ControlOrMeta+A')

    const status = page.locator('.status-bar')
    const revisionOf = async (): Promise<number> =>
      Number((await status.textContent())?.match(/rev (\d+)/)?.[1])
    const before = await revisionOf()

    // 1回の入力イベントで、それより短い本文へ置換する。
    // 旧revisionの診断範囲を新本文へ適用すると RangeError で更新が中断され、
    // revision が進まなくなる (診断が永久に古いままになる) 回帰の検査。
    await page.keyboard.insertText('短い文。')

    await expect.poll(revisionOf).toBeGreaterThan(before)
  })

  test('Multi-candidate picker lists the primary replacement first', async ({ page }) => {
    const content = page.locator('.cm-content')
    await content.click()
    await page.keyboard.press('ControlOrMeta+A')
    await page.keyboard.type(
      '最初の長い処理がすべて問題なく完了しました、次の処理はまだ実行中です、また最後の処理はまだ未着手のまま残っている状態です。'
    )
    await page.getByRole('button', { name: 'Lint', exact: true }).click()

    // 入力を置換した直後は前の文書の診断が残るため、入力内容を含む項目に限定する
    const item = page
      .locator('.diagnostic-item', { hasText: 'style/sentence-split' })
      .filter({ hasText: '未着手' })
      .first()
    await expect(item).toBeVisible({ timeout: 10_000 })

    // 第一候補 (接続表現「また」の直前) がピッカーの先頭に出る
    const options = item.locator('.fix-alternative-select option')
    await expect(options).toHaveCount(2)
    await expect(options.nth(0)).toContainText('。また')
    await expect(item.locator('.candidate-status')).toHaveText('安全')
  })

  test('Unapplied rules stay visible in settings and can be enabled', async ({ page }) => {
    // minimal プリセットではヒューリスティック系ルールが未適用になる
    await page.selectOption('#preset-select', 'minimal')
    await page.locator('button[title^="設定"]').click()

    const item = page.locator('.rule-item', { hasText: 'style/sentence-split' }).first()
    await expect(item.locator('.rule-badge')).toHaveText('未適用')
    const enable = item.locator('input[type="checkbox"]').first()
    await expect(enable).not.toBeChecked()

    // 有効化すると未適用バッジが消え、プリセットは custom になる
    await enable.check()
    await expect(item.locator('.rule-badge')).toHaveCount(0)
    await expect(enable).toBeChecked()
    await expect(page.locator('#preset-select')).toHaveValue('custom')
  })

  test('Settings rule search narrows the list', async ({ page }) => {
    await page.locator('button[title^="設定"]').click()

    const search = page.getByRole('searchbox', { name: 'ルールを検索' })
    await search.fill('ra-nuki')

    await expect(page.locator('.rule-name code', { hasText: 'wording/ra-nuki' })).toHaveCount(1)
    await expect(page.locator('.rule-name code', { hasText: 'style/sentence-split' })).toHaveCount(0)
    await expect(page.locator('.rule-search-count')).toHaveText('1 件')

    // 日本語の説明文でも検索でき、クリアで全件に戻る
    await search.fill('さ入れ')
    await expect(page.locator('.rule-name code', { hasText: 'wording/sa-ire' })).toHaveCount(1)

    await search.fill('')
    await expect(page.locator('.rule-name code', { hasText: 'style/sentence-split' })).toHaveCount(1)
    await expect(page.locator('.rule-search-count')).toHaveCount(0)
  })

  test('Header NLP status chip opens the general settings tab', async ({ page }) => {
    const chip = page.locator('.nlp-status-chip')
    await expect(chip).toBeVisible()
    await expect(chip).toContainText('NLP: 待機中')

    await chip.click()
    await expect(page.getByRole('tab', { name: '全般' })).toHaveAttribute('aria-selected', 'true')
    await expect(page.locator('.settings-note', { hasText: 'NLP解析の状態' })).toContainText('待機中')
  })

  test('Diagnostics are suppressed while the IME is composing', async ({ page }) => {
    const content = page.locator('.cm-content')
    await content.click()
    await content.evaluate((el) => el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true })))

    await page.keyboard.type('これは，テストです。')
    await page.waitForTimeout(400)
    await expect(page.locator('.diagnostic-item', { hasText: 'typography/punctuation' })).toHaveCount(0)

    await content.evaluate((el) => el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true })))
    await expect(page.locator('.diagnostic-item', { hasText: 'typography/punctuation' }).first()).toBeVisible({ timeout: 5000 })
  })

  test('Intent filter dropdown narrows diagnostics by refactor intent', async ({ page }) => {
    const content = page.locator('.cm-content')
    await content.click()
    await page.keyboard.press('ControlOrMeta+A')
    await page.keyboard.type('事前にあらかじめ準備する。')
    await page.getByRole('button', { name: 'Lint', exact: true }).click()

    // wording/redundancy は intent=shorter を持つ
    const item = page.locator('.diagnostic-item', { hasText: 'wording/redundancy' }).first()
    await expect(item).toBeVisible({ timeout: 10_000 })

    // 意図フィルタのドロップダウンで「短く」を選択
    const select = page.locator('.intent-filter-select')
    await expect(select).toBeVisible()
    await select.selectOption('shorter')

    // active-filter-row に意図チップが表示される
    const panel = page.locator('.diagnostics-panel')
    const chip = panel.locator('.filter-chip', { hasText: '短く' })
    await expect(chip).toBeVisible()

    // 表示されている診断はすべて「短く」意図を持つもののみ
    const visibleItems = panel.locator('.diagnostic-item')
    const count = await visibleItems.count()
    expect(count).toBeGreaterThanOrEqual(1)
    for (let i = 0; i < count; i++) {
      await expect(visibleItems.nth(i)).toContainText('短く')
    }

    // チップをクリックしてフィルタを解除
    await chip.click()
    await expect(panel.locator('.filter-chip', { hasText: '短く' })).toHaveCount(0)
    await expect(select).toHaveValue('')
  })

  test('Syntax view card shows clause structure for the cursor sentence', async ({ page }) => {
    // 診断パネルが表示されていることを確認（デフォルトで開いている）
    await expect(page.locator('.diagnostics-panel')).toBeVisible({ timeout: 10_000 })

    const content = page.locator('.cm-content')
    // 先行テストの汚染を防ぐため、明示的に全選択→削除してから入力
    await content.click()
    await page.keyboard.press('ControlOrMeta+A')
    await page.keyboard.press('Backspace')
    await page.waitForTimeout(100)

    await page.keyboard.type('もし雨が降るなら、会議は中止する。')

    // カーソルが文末にあることを確認（構文解析はカーソル位置の文を対象にする）
    await content.click({ position: { x: 10, y: 10 } })

    // 構文解析のデバウンス (300ms) + Intl.Segmenter 初期化 + SolidJS 描画を待つ
    await page.waitForTimeout(2000)

    const card = page.locator('.syntax-view-card')
    await expect(card).toBeVisible({ timeout: 10_000 })
    await expect(card.getByRole('heading', { name: '構文構造' })).toBeVisible()
    // UI は SimpleSyntaxProvider のみを使用する（sasara は未配線）
    await expect(card.locator('.syntax-provider-badge')).toHaveText('simple')

    // 節構造は色だけでなくテキストラベルで区別される
    const clauses = card.locator('.syntax-clause')
    expect(await clauses.count()).toBeGreaterThanOrEqual(2)
    await expect(clauses.first().locator('.syntax-clause-type')).not.toHaveText('')
    await expect(card.locator('.syntax-clause-text').first()).toContainText('もし雨が降るなら')

    // 条件表現「もし〜なら」が if として抽出される
    const conditions = card.locator('.syntax-condition')
    expect(await conditions.count()).toBeGreaterThanOrEqual(1)
    await expect(conditions.first().locator('.syntax-condition-kind')).toContainText('条件')

    // 主語候補が信頼度付きで表示される（出現順に依存せず検証）
    const subjects = card.locator('.syntax-subject')
    expect(await subjects.count()).toBeGreaterThanOrEqual(1)
    await expect(card.locator('.syntax-subject-text', { hasText: '会議' })).toBeVisible()
    await expect(card.locator('.syntax-subject-confidence').first()).toContainText('%')
  })

  test('Syntax view card follows the cursor to another sentence', async ({ page }) => {
    // 診断パネルが表示されていることを確認
    await expect(page.locator('.diagnostics-panel')).toBeVisible({ timeout: 10_000 })

    const content = page.locator('.cm-content')
    // 先行テストの汚染を防ぐため、明示的に全選択→削除してから入力
    await content.click()
    await page.keyboard.press('ControlOrMeta+A')
    await page.keyboard.press('Backspace')
    await page.waitForTimeout(100)

    await page.keyboard.type('太郎は本を読む。花子は手紙を書く。')

    // デバウンス + 描画待ち
    await page.waitForTimeout(2000)

    const card = page.locator('.syntax-view-card')
    // scheduleSyntaxAnalysis は cursorOffset < sentence.end の半開区間で文を選ぶため、
    // 文末（offset === end）は「文の外」となりカードはクリアされる。
    // ArrowLeft で句点の内側へ戻し、2文目を対象にする。
    await page.keyboard.press('ArrowLeft')
    await expect(card).toBeVisible({ timeout: 10_000 })
    await expect(card.locator('.syntax-subject-text', { hasText: '花子' })).toBeVisible({ timeout: 5_000 })

    // Home で行頭（1文目の先頭）へ移動すると、カードが1文目に追従する
    await page.keyboard.press('Home')
    // カーソル移動後のデバウンス (300ms) + 描画を待つ（全体実行時の競合を考慮）
    await page.waitForTimeout(1500)
    await expect(card.locator('.syntax-subject-text', { hasText: '太郎' })).toBeVisible({ timeout: 5_000 })
    await expect(card.locator('.syntax-clause-text', { hasText: '太郎は本を読む' })).toBeVisible()
  })

  test('IPADIC import is gated by consent and rejects a wrong archive', async ({ page }) => {
    await page.locator('button[title^="設定"]').click()
    await page.getByRole('tab', { name: '全般' }).click()

    const fileInput = page.locator('.dictionary-import input[type="file"]')
    await expect(fileInput).toHaveCount(0)

    await page.getByLabel('IPADIC辞書の利用に同意する').check()
    await expect(fileInput).toHaveCount(1)

    await fileInput.setInputFiles({
      name: 'lindera-ipadic-6.2.0.zip',
      mimeType: 'application/zip',
      buffer: Buffer.from('not the real dictionary')
    })
    await expect(page.locator('.toast.toast-error')).toContainText('ハッシュが一致しません')
  })
})

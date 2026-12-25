import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import type { Article, LibraryFile } from '../src/types'

const library = JSON.parse(
  readFileSync(resolve(import.meta.dirname, '../public/data/library.json'), 'utf8')
) as LibraryFile
const longArticle = library.articles.find((article) => article.wordCount >= 650)!
const readableFullArticle =
  library.articles.find(
    (article) =>
      article.kind === 'full' &&
      article.paragraphs.length >= 6 &&
      article.paragraphs.length <= 16
  ) ?? library.articles.find((article) => article.kind === 'full')!

async function installSpeechMock(page: Page) {
  await page.addInitScript(() => {
    const voices = [
      {
        name: 'Reader Test Voice',
        lang: 'en-US',
        voiceURI: 'reader-test-voice',
        default: true,
        localService: true
      }
    ]
    const synth = {
      speak(utterance: SpeechSynthesisUtterance) {
        ;(window as unknown as { __lastUtterance: SpeechSynthesisUtterance }).__lastUtterance =
          utterance
        window.setTimeout(() => utterance.onstart?.(new Event('start')), 0)
      },
      cancel() {},
      pause() {},
      resume() {},
      getVoices() {
        return voices
      },
      addEventListener() {},
      removeEventListener() {}
    }
    class UtteranceMock {
      text: string
      lang = 'en-US'
      rate = 1
      pitch = 1
      voice: SpeechSynthesisVoice | null = null
      onstart: ((event: Event) => void) | null = null
      onend: ((event: Event) => void) | null = null
      onerror: ((event: Event) => void) | null = null
      constructor(text: string) {
        this.text = text
      }
    }
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: synth
    })
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      configurable: true,
      value: UtteranceMock
    })
  })
}

test.beforeEach(async ({ page }) => {
  await installSpeechMock(page)
})

test('home shows short and long reading filters without horizontal overflow', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: /在真实世界里/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^长篇/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^短篇/ })).toBeVisible()

  await page.getByRole('button', { name: /^长篇/ }).click()
  const cards = page.locator('.article-section .article-card')
  await expect(cards.first()).toBeVisible()
  expect(await cards.count()).toBeGreaterThan(0)
  for (let index = 0; index < (await cards.count()); index += 1) {
    await expect(cards.nth(index)).toContainText('长篇')
  }

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth
  )
  expect(overflow).toBeLessThanOrEqual(1)
})

test('library explains source authority and filters by source type and region', async ({
  page
}) => {
  await page.goto('/#/library')
  await expect(page.getByRole('heading', { name: '文章库' })).toBeVisible()
  await page.getByLabel('来源类型').selectOption('official')
  await page.getByLabel('来源地区').selectOption('north-america')
  const cards = page.locator('.article-card')
  await expect(cards.first()).toBeVisible()
  expect(await cards.count()).toBeGreaterThan(0)
  for (let index = 0; index < (await cards.count()); index += 1) {
    await expect(cards.nth(index).locator('.source-type-badge')).toContainText('官方')
  }

  await cards.first().locator('.article-card__title-link').click()
  const sourceCard = page.locator('.reader-source-card')
  await expect(sourceCard).toContainText('来源属性：官方机构')
  await expect(sourceCard).toContainText('机构所在地区：北美')
})

test('legacy literal translation cache is flagged for a natural-Chinese refresh', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: /在真实世界里/ })).toBeVisible()
  await page.evaluate(
    async ({ articleId, paragraphs }) => {
      await new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('english-reader')
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const transaction = request.result.transaction(
            'translations',
            'readwrite'
          )
          paragraphs.forEach((text, paragraphIndex) => {
            transaction.objectStore('translations').put({
              articleId,
              paragraphIndex,
              sourceHash: `legacy-${paragraphIndex}`,
              textZh: `旧版直译第 ${paragraphIndex + 1} 段。`,
              model: 'deepseek-flash',
              createdAt: '2026-12-22T03:00:00.000Z'
            })
          })
          transaction.oncomplete = () => resolve()
          transaction.onerror = () => reject(transaction.error)
        }
      })
    },
    {
      articleId: readableFullArticle.id,
      paragraphs: readableFullArticle.paragraphs
    }
  )

  await page.goto(`/#/read/${readableFullArticle.id}`)
  await page.getByRole('button', { name: '双语', exact: true }).click()
  await expect(page.getByText('旧版直译可更新为自然中文')).toBeVisible()
  await expect(page.getByRole('button', { name: '更新译文' })).toBeVisible()
})

test('grammar mode explains a sentence, expands source segments and reuses its local cache', async ({
  page
}) => {
  let grammarRequests = 0
  await page.route('https://relay.example.test/api/grammar', async (route) => {
    grammarRequests += 1
    const body = route.request().postDataJSON() as { sentence?: string }
    const sentence = body.sentence ?? ''
    const splitAt = sentence.indexOf(' ')
    const segments =
      splitAt > 0
        ? [
            { text: sentence.slice(0, splitAt), role: 'core', function: '主语' },
            { text: sentence.slice(splitAt), role: 'modifier', function: '修饰说明' }
          ]
        : [{ text: sentence, role: 'core', function: '主干' }]
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        analysis: {
          gistZh: '这句英文在说明一个核心事件。',
          skeleton: [{ label: '句子主干', text: sentence }],
          segments,
          notes: [
            {
              title: '修饰部分',
              quote: segments.at(-1)?.text ?? sentence,
              explanationZh: '它补充说明主干事件的时间或方式。'
            }
          ],
          ambiguities: ['另一种理解需要结合前后句判断。']
        },
        model: 'deepseek-flash',
        styleVersion: 'grammar-zh-v1'
      })
    })
  })

  await page.goto('/#/settings')
  await page.getByPlaceholder(/workers\.dev/).fill('https://relay.example.test')
  await page.getByPlaceholder(/本人访问口令/).fill('test-passcode')
  await page.getByRole('button', { name: '保存翻译服务设置' }).click()
  await page.goto(`/#/read/${readableFullArticle.id}`)
  await expect(page.getByRole('heading', { name: readableFullArticle.title })).toBeVisible()

  await page.getByRole('button', { name: '语法解析', exact: true }).click()
  const sentence = page.locator('.reader-sentence').first()
  await sentence.click()
  const panel = page.getByRole('dialog', { name: '语法解析' })
  await expect(panel).toBeVisible()
  await expect(panel.locator('.grammar-skeleton')).toContainText('句子主干')
  await expect(panel.locator('.grammar-gist')).toContainText('核心事件')
  await expect(panel.locator('.grammar-details')).toHaveCount(0)

  await panel.getByRole('button', { name: '展开详解' }).click()
  await expect(panel.locator('.grammar-details')).toBeVisible()
  await expect(panel.locator('.grammar-segment[data-layer="core"]')).toBeVisible()
  await expect(panel.locator('.grammar-segment[data-layer="modifier"]')).toBeVisible()
  await expect(panel).toContainText('它补充说明主干事件的时间或方式')
  await expect(panel).toContainText('另一种理解需要结合前后句判断')
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth
  )
  expect(overflow).toBeLessThanOrEqual(1)

  await panel.getByRole('button', { name: '关闭语法解析面板' }).click()
  await expect(panel).toHaveCount(0)
  await sentence.click()
  await expect(panel).toBeVisible()
  await expect(panel).toContainText('本机缓存')
  await expect.poll(() => grammarRequests).toBe(1)

  await panel.getByRole('button', { name: '关闭语法解析面板' }).click()
  await page.getByRole('button', { name: '语法解析', exact: true }).click()
  await expect(panel).toHaveCount(0)
  await page.locator('.word-token').first().click()
  await expect(page.getByRole('dialog')).toBeVisible()
})

test('reader supports dictionary lookup, notes, bilingual translation, speech and reload persistence', async ({
  page
}) => {
  await page.route('https://relay.example.test/**', async (route) => {
    const body = route.request().postDataJSON() as {
      task: string
      paragraphs?: Array<{ index: number; text: string }>
      word?: string
      sentence?: string
    }
    if (route.request().url().endsWith('/api/translate')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          translations: (body.paragraphs ?? []).map((paragraph) => ({
            index: paragraph.index,
            textZh: `【参考译文】${paragraph.text.slice(0, 36)}`
          })),
          model: 'deepseek-flash',
          styleVersion: 'natural-zh-v2'
        })
      })
      return
    }
    if (route.request().url().endsWith('/api/grammar')) {
      const sentence = body.sentence ?? ''
      const splitAt = sentence.indexOf(' ')
      const segments =
        splitAt > 0
          ? [
              {
                text: sentence.slice(0, splitAt),
                role: 'core',
                function: '主语'
              },
              {
                text: sentence.slice(splitAt),
                role: 'modifier',
                function: '展开说明事件'
              }
            ]
          : [{ text: sentence, role: 'core', function: '整句主干' }]
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          analysis: {
            gistZh: '这是一句用于测试的平实中文直解。',
            skeleton: [{ label: '句子主干', text: sentence }],
            segments,
            notes: [
              {
                title: '修饰关系',
                quote: segments.at(-1)?.text ?? sentence,
                explanationZh: '后半部分补充说明核心事件。'
              }
            ],
            ambiguities: ['另一种理解需要结合上下文判断。']
          },
          model: 'deepseek-flash',
          styleVersion: 'grammar-zh-v1'
        })
      })
      return
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        explanation: {
          word: body.word ?? 'word',
          contextualMeaning: '结合本文语境的清晰释义',
          partOfSpeech: '名词 / 动词（按语境）',
          collocation: 'in context',
          explanation: '这里说明该词在句中的具体含义。',
          example: 'The word makes sense in this context.'
        },
        model: 'deepseek-flash'
      })
    })
  })

  await page.goto('/#/settings')
  await page.getByPlaceholder(/workers\.dev/).fill('https://relay.example.test')
  await page.getByPlaceholder(/本人访问口令/).fill('test-passcode')
  await page.getByRole('button', { name: '保存翻译服务设置' }).click()
  await expect(page.getByRole('status')).toContainText('已保存在本机')

  await page.goto(`/#/read/${readableFullArticle.id}`)
  await expect(page.getByRole('heading', { name: readableFullArticle.title })).toBeVisible()

  const firstWord = page.locator('.word-token').first()
  const selectedWord = await firstWord.innerText()
  await firstWord.click()
  await expect(firstWord).toHaveClass(/is-selected/)
  const wordPanel = page.getByRole('dialog', { name: new RegExp(selectedWord, 'i') })
  await expect(wordPanel).toBeVisible()
  await expect(wordPanel.locator('.meaning-card__translation')).toBeVisible()

  await wordPanel.getByRole('button', { name: /记笔记/ }).click()
  const notesDrawer = page.getByRole('dialog', { name: '文章笔记' })
  await expect(notesDrawer).toBeVisible()
  await notesDrawer.getByRole('textbox', { name: '笔记内容' }).fill('这是我针对上下文写下的测试笔记。')
  await notesDrawer.getByRole('button', { name: '保存笔记' }).click()
  await expect(notesDrawer).toContainText('这是我针对上下文写下的测试笔记。')
  await notesDrawer.getByRole('button', { name: '关闭笔记面板' }).click()

  await page.getByRole('button', { name: '双语', exact: true }).click()
  await page.getByRole('button', { name: '生成译文' }).click()
  await expect(page.getByText('参考译文已保存在本机')).toBeVisible()
  await expect(page.locator('.reader-translation')).toHaveCount(
    readableFullArticle.paragraphs.length
  )
  await expect(page.locator('.reader-translation').first()).toContainText('【参考译文】')

  await page.locator('.paragraph-play').first().click()
  const player = page.getByRole('region', { name: '语音朗读控制' })
  await expect(player).toBeVisible()
  await expect(player).toContainText('正在朗读')
  await player.getByRole('button', { name: '暂停朗读' }).click()
  await expect(player).toContainText('已暂停')
  const rateSlider = player.locator('input[type="range"]')
  await rateSlider.focus()
  await rateSlider.press('ArrowRight')
  await expect
    .poll(async () => Number(await rateSlider.inputValue()))
    .toBeGreaterThan(0.9)
  await expect(player).not.toContainText('0.9×')

  await page.reload()
  await expect(page.getByRole('heading', { name: readableFullArticle.title })).toBeVisible()
  await expect(page.locator('.reader-translation').first()).toContainText('【参考译文】')
  await page.getByRole('button', { name: /笔记/ }).click()
  await expect(page.getByRole('dialog', { name: '文章笔记' })).toContainText(
    '这是我针对上下文写下的测试笔记。'
  )

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth
  )
  expect(overflow).toBeLessThanOrEqual(1)
})

test('pasted personal article is saved locally and remains available in the offline library', async ({
  page
}) => {
  const title = `Personal Reading ${Date.now()}`
  await page.goto('/#/import')
  await page.getByPlaceholder(/Why Cities Need More Trees/).fill(title)
  await page
    .getByPlaceholder(/Paste the English article here/)
    .fill(
      'Cities are redesigning public spaces around shade, walking and clean air. The change is practical and popular.\n\nResearchers say trees and water features can make dense neighbourhoods noticeably cooler in summer. Residents are also rediscovering streets that were once designed mainly for cars.'
    )
  await page.getByRole('button', { name: '保存并开始阅读' }).click()
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
  await expect(page.locator('.imported-badge')).toBeVisible()
  await page.goto('/#/offline')
  await expect(page.getByText(title)).toBeVisible()
})

test('Apple Pencil can draw one continuous article-wide stroke, use gestures, add sticky text and keep annotations after reload', async ({
  page
}) => {
  await page.goto(`/#/read/${readableFullArticle.id}`)
  await expect(page.getByRole('heading', { name: readableFullArticle.title })).toBeVisible()

  await page.getByRole('button', { name: '圈画标注' }).click()
  const toolbar = page.getByRole('region', { name: '圈画与标注工具' })
  await expect(toolbar).toBeVisible()

  const surface = page.locator('.article-annotation-surface')
  await expect(surface).toBeVisible()
  await expect(surface).toHaveCSS('touch-action', 'pan-y')
  await expect(surface).toHaveAttribute('data-input-revision', 'v7')
  const widthSlider = toolbar.getByRole('slider', { name: '画笔粗细' })
  await expect(widthSlider).toHaveValue('3.5')
  await expect(toolbar.locator('.annotation-width-value')).toHaveText(
    '3.5px'
  )
  await expect(page.locator('.annotation-input-status')).toContainText('手写 v7')
  await expect(page.locator('.annotation-input-status')).toContainText('等待落笔')
  expect(
    await page.evaluate(() =>
      document.documentElement.classList.contains('is-annotation-drawing')
    )
  ).toBe(false)
  const firstText = page.locator('.reader-paragraph__text').first()
  await firstText.scrollIntoViewIfNeeded()

  const scrollBeforeTouchPan = await page.evaluate(() => window.scrollY)
  const touchClient = await page.context().newCDPSession(page)
  await touchClient.send('Emulation.setTouchEmulationEnabled', {
    enabled: true,
    maxTouchPoints: 1
  })
  const touchStart = await page.evaluate(() => ({
    x: Math.round(window.innerWidth / 2),
    y: Math.round(window.innerHeight - 160)
  }))
  await touchClient.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ ...touchStart, id: 1 }]
  })
  for (let step = 1; step <= 8; step += 1) {
    await touchClient.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ ...touchStart, y: touchStart.y - step * 16, id: 1 }]
    })
    await page.waitForTimeout(16)
  }
  await touchClient.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: []
  })
  await page.waitForTimeout(240)
  await expect
    .poll(async () => page.evaluate(() => window.scrollY))
    .toBeGreaterThan(scrollBeforeTouchPan + 60)
  await expect(page.locator('.annotation-stroke')).toHaveCount(0)
  await expect(page.locator('.annotation-input-status')).toContainText('手指原生滚动')

  await page.evaluate(() => {
    const svg = document.querySelector<SVGSVGElement>('.article-annotation-surface')!
    const start = document
      .querySelector<HTMLElement>('[data-paragraph-index="0"] .reader-paragraph__text')!
      .getBoundingClientRect()
    const end = document
      .querySelector<HTMLElement>('[data-paragraph-index="1"] .reader-paragraph__text')!
      .getBoundingClientRect()
    const points = [
      { x: start.left + start.width * 0.12, y: start.top + start.height * 0.72 },
      { x: start.left + start.width * 0.46, y: start.top + start.height * 0.86 },
      { x: start.left + start.width * 0.82, y: start.top + start.height * 0.76 },
      { x: (start.left + end.right) / 2, y: (start.bottom + end.top) / 2 },
      { x: end.left + end.width * 0.2, y: end.top + end.height * 0.78 },
      { x: end.left + end.width * 0.58, y: end.top + end.height * 0.42 },
      { x: end.left + end.width * 0.86, y: end.top + end.height * 0.18 }
    ]
    const fire = (type: string, point: { x: number; y: number }, buttons: number) => {
      svg.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          composed: true,
          pointerId: 91,
          pointerType: 'pen',
          pointerIsPrimary: true,
          buttons,
          pressure: buttons ? 0.7 : 0,
          clientX: point.x,
          clientY: point.y
        })
      )
    }
    fire('pointerdown', points[0], 1)
    for (const point of points.slice(1)) fire('pointermove', point, 1)
    fire('pointerup', points.at(-1)!, 0)
  })
  await expect(page.locator('.annotation-stroke')).toHaveCount(1)
  await expect(page.locator('.annotation-input-status')).toContainText('笔迹完成')
  await expect(
    page.locator(
      '.annotation-stroke[data-tool="pen"] .annotation-stroke__visible'
    )
  ).toHaveAttribute('stroke-width', '3.5')
  await expect(page.locator('.annotation-stroke')).toHaveAttribute(
    'data-coordinate-space',
    'article'
  )
  const storedStroke = await page.evaluate(async () => {
    const records = await new Promise<
      Array<{
        articleId: string
        coordinateSpace?: string
        points?: Array<{ anchorIndex?: number }>
      }>
    >((resolve, reject) => {
      const request = indexedDB.open('english-reader')
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const getAll = request.result
          .transaction('annotations')
          .objectStore('annotations')
          .getAll()
        getAll.onerror = () => reject(getAll.error)
        getAll.onsuccess = () => resolve(getAll.result)
      }
    })
    return records.findLast((record) => record.coordinateSpace === 'article')
  })
  expect(storedStroke?.coordinateSpace).toBe('article')
  expect(new Set(storedStroke?.points?.map((point) => point.anchorIndex)).size).toBeGreaterThanOrEqual(2)

  await page.evaluate(() => {
    const tap = (fingers: number) => {
      for (let index = 0; index < fingers; index += 1) {
        window.dispatchEvent(
          new PointerEvent('pointerdown', {
            bubbles: true,
            pointerId: 300 + index,
            pointerType: 'touch',
            clientX: 180 + index * 42,
            clientY: 260
          })
        )
      }
      for (let index = 0; index < fingers; index += 1) {
        window.dispatchEvent(
          new PointerEvent('pointerup', {
            bubbles: true,
            pointerId: 300 + index,
            pointerType: 'touch',
            clientX: 180 + index * 42,
            clientY: 260
          })
        )
      }
    }
    tap(2)
  })
  await expect(page.locator('.annotation-stroke')).toHaveCount(0)
  await expect(page.getByRole('status')).toContainText('已撤销上一步')

  await page.evaluate(() => {
    for (let index = 0; index < 3; index += 1) {
      window.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          pointerId: 340 + index,
          pointerType: 'touch',
          clientX: 190 + index * 42,
          clientY: 300
        })
      )
    }
    for (let index = 0; index < 3; index += 1) {
      window.dispatchEvent(
        new PointerEvent('pointerup', {
          bubbles: true,
          pointerId: 340 + index,
          pointerType: 'touch',
          clientX: 190 + index * 42,
          clientY: 300
        })
      )
    }
  })
  await expect(page.locator('.annotation-stroke')).toHaveCount(1)
  await expect(page.getByRole('status')).toContainText('已重做一步')

  await widthSlider.fill('7')
  await expect(widthSlider).toHaveValue('7')
  await expect(toolbar.locator('.annotation-width-value')).toHaveText(
    '7px'
  )
  expect(
    await page.evaluate(() =>
      window.localStorage.getItem('english-reader:annotation-brush-width')
    )
  ).toBe('7')
  await toolbar.getByRole('button', { name: '自动画圈' }).click()
  await page.evaluate(() => {
    const svg = document.querySelector<SVGSVGElement>('.article-annotation-surface')!
    const start = document
      .querySelector<HTMLElement>('[data-paragraph-index="0"] .reader-paragraph__text')!
      .getBoundingClientRect()
    const end = document
      .querySelector<HTMLElement>('[data-paragraph-index="1"] .reader-paragraph__text')!
      .getBoundingClientRect()
    const from = { x: start.left + start.width * 0.22, y: start.top + start.height * 0.22 }
    const to = { x: end.left + end.width * 0.74, y: end.top + end.height * 0.62 }
    svg.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        pointerId: 95,
        pointerType: 'pen',
        buttons: 1,
        clientX: from.x,
        clientY: from.y
      })
    )
    svg.dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        pointerId: 95,
        pointerType: 'pen',
        buttons: 1,
        clientX: to.x,
        clientY: to.y
      })
    )
    svg.dispatchEvent(
      new PointerEvent('pointerup', {
        bubbles: true,
        pointerId: 95,
        pointerType: 'pen',
        clientX: to.x,
        clientY: to.y
      })
    )
  })
  await expect(page.locator('.annotation-stroke')).toHaveCount(2)
  await expect(page.locator('.annotation-stroke[data-tool="circle"]')).toHaveCount(1)
  await expect(
    page
      .locator(
        '.annotation-stroke[data-tool="circle"] .annotation-stroke__visible'
      )
      .first()
  ).toHaveAttribute('stroke-width', '7')

  await toolbar.getByRole('button', { name: '文字标注' }).click()
  await firstText.evaluate((element) =>
    element.scrollIntoView({ block: 'center', behavior: 'instant' })
  )
  const stickyPoint = await firstText.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    const visibleTop = Math.max(rect.top, 150)
    const visibleBottom = Math.min(rect.bottom, window.innerHeight - 110)
    return {
      x: rect.left + rect.width * 0.68,
      y: (visibleTop + visibleBottom) / 2,
      visible: visibleBottom - visibleTop > 20
    }
  })
  expect(stickyPoint.visible).toBe(true)
  await page.mouse.click(stickyPoint.x, stickyPoint.y)
  const composer = page.getByRole('dialog', { name: '添加阅读标注' })
  await expect(composer).toBeVisible()
  await composer.getByRole('textbox', { name: '标注内容' }).fill('这里的转折是全文关键，注意作者态度。')
  await composer.getByRole('button', { name: '保存标注' }).click()
  await expect(page.locator('.annotation-pin')).toHaveCount(1)
  await expect(page.locator('.annotation-pin')).toHaveAttribute(
    'aria-label',
    /这里的转折是全文关键/
  )

  await toolbar.getByRole('button', { name: '完成圈画' }).click()
  await expect(toolbar).toBeHidden()

  await page.reload()
  await expect(page.locator('.annotation-stroke')).toHaveCount(2)
  await expect(page.locator('.annotation-stroke[data-tool="circle"]')).toHaveCount(1)
  await expect(
    page
      .locator(
        '.annotation-stroke[data-tool="circle"] .annotation-stroke__visible'
      )
      .first()
  ).toHaveAttribute('stroke-width', '7')
  await expect(page.locator('.annotation-pin')).toHaveCount(1)

  await page.getByRole('button', { name: '原文', exact: true }).click()
  await expect(page.locator('.annotation-stroke')).toHaveCount(2)
  await page.locator('.word-token').first().click()
  await expect(page.getByRole('dialog')).toBeVisible()
})

test('paragraph-local strokes from the previous annotation format remain visible', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: /在真实世界里/ })).toBeVisible()
  await page.evaluate(async (articleId) => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('english-reader')
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const transaction = request.result.transaction('annotations', 'readwrite')
        transaction.objectStore('annotations').put({
          id: 'legacy-paragraph-stroke',
          articleId,
          paragraphIndex: 0,
          type: 'stroke',
          tool: 'pen',
          color: 'blue',
          points: [
            { x: 0.18, y: 0.72 },
            { x: 0.5, y: 0.82 },
            { x: 0.84, y: 0.68 }
          ],
          createdAt: '2026-12-22T03:30:00.000Z',
          updatedAt: '2026-12-22T03:30:00.000Z'
        })
        transaction.oncomplete = () => resolve()
        transaction.onerror = () => reject(transaction.error)
      }
    })
  }, readableFullArticle.id)

  await page.goto(`/#/read/${readableFullArticle.id}`)
  await expect(page.getByRole('heading', { name: readableFullArticle.title })).toBeVisible()
  const legacyStroke = page.locator('.annotation-stroke[data-coordinate-space="paragraph"]')
  await expect(legacyStroke).toHaveCount(1)
  await expect(legacyStroke.locator('.annotation-stroke__visible')).toBeVisible()
})

test('desktop left navigation can be hidden, revealed and remembers its state', async ({
  page
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Only the desktop layout has the expandable left sidebar')
  await page.setViewportSize({ width: 1180, height: 820 })
  await page.goto('/')
  const frame = page.locator('.app-frame')
  const main = page.locator('.main-content')
  const sidebar = page.locator('#primary-sidebar')
  await expect(sidebar).toBeVisible()
  await expect(sidebar).toHaveAttribute('aria-hidden', 'false')
  const expandedWidth = await main.evaluate((element) => element.getBoundingClientRect().width)

  await page.getByRole('button', { name: '收起左侧选择栏' }).click()
  await expect(frame).toHaveClass(/app-frame--sidebar-collapsed/)
  await expect(sidebar).toHaveAttribute('aria-hidden', 'true')
  const reveal = page.getByRole('button', { name: '显示左侧选择栏' })
  await expect(reveal).toBeVisible()
  await expect.poll(async () => main.evaluate((element) => element.getBoundingClientRect().x)).toBe(0)
  const collapsedWidth = await main.evaluate((element) => element.getBoundingClientRect().width)
  expect(collapsedWidth).toBeGreaterThan(expandedWidth + 180)

  await page.reload()
  await expect(frame).toHaveClass(/app-frame--sidebar-collapsed/)
  await expect(reveal).toBeVisible()

  await page.goto(`/#/read/${readableFullArticle.id}`)
  await expect(page.getByRole('heading', { name: readableFullArticle.title })).toBeVisible()
  const revealBox = await reveal.boundingBox()
  const backBox = await page.getByRole('button', { name: /返回/ }).boundingBox()
  expect(revealBox).not.toBeNull()
  expect(backBox).not.toBeNull()
  expect(backBox!.x).toBeGreaterThan(revealBox!.x + revealBox!.width + 8)

  await reveal.click()
  await expect(frame).not.toHaveClass(/app-frame--sidebar-collapsed/)
  await expect(sidebar).toHaveAttribute('aria-hidden', 'false')
  await expect(reveal).toHaveCount(0)
  await expect.poll(async () => main.evaluate((element) => element.getBoundingClientRect().x)).toBe(236)
})

test('installed app shell and article library reopen after going offline', async ({
  page,
  context
}) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: /在真实世界里/ })).toBeVisible()
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.reload()
  await expect(page.getByRole('heading', { name: /在真实世界里/ })).toBeVisible()
  await context.setOffline(true)
  try {
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('heading', { name: /在真实世界里/ })).toBeVisible()
    await page.goto(`/#/read/${longArticle.id}`)
    await expect(page.getByRole('heading', { name: longArticle.title })).toBeVisible()
    await page.locator('.word-token').first().click()
    await expect(page.getByRole('dialog')).toBeVisible()
  } finally {
    await context.setOffline(false)
  }
})

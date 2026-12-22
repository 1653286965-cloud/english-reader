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

test('reader supports dictionary lookup, notes, bilingual translation, speech and reload persistence', async ({
  page
}) => {
  await page.route('https://relay.example.test/**', async (route) => {
    const body = route.request().postDataJSON() as {
      task: string
      paragraphs?: Array<{ index: number; text: string }>
      word?: string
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
          model: 'deepseek-flash'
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

test('reader annotations support freehand circles, sticky text, persistence and normal lookup after closing', async ({
  page
}) => {
  await page.goto(`/#/read/${readableFullArticle.id}`)
  await expect(page.getByRole('heading', { name: readableFullArticle.title })).toBeVisible()

  await page.getByRole('button', { name: '圈画标注' }).click()
  const toolbar = page.getByRole('region', { name: '圈画与标注工具' })
  await expect(toolbar).toBeVisible()

  const surface = page.locator('.annotation-surface').first()
  await surface.scrollIntoViewIfNeeded()
  const box = await surface.boundingBox()
  expect(box).not.toBeNull()

  await page.evaluate(() => {
    const svg = document.querySelector<SVGSVGElement>('.annotation-surface')!
    const rect = svg.getBoundingClientRect()
    const options = {
      bubbles: true,
      pointerId: 91,
      pointerType: 'touch',
      clientX: rect.left + rect.width * 0.35,
      clientY: rect.top + rect.height * 0.35
    }
    svg.dispatchEvent(new PointerEvent('pointerdown', options))
    svg.dispatchEvent(
      new PointerEvent('pointermove', {
        ...options,
        clientX: rect.left + rect.width * 0.65,
        clientY: rect.top + rect.height * 0.4
      })
    )
    svg.dispatchEvent(new PointerEvent('pointerup', options))
  })
  await expect(page.locator('.annotation-stroke')).toHaveCount(0)

  await page.mouse.move(box!.x + box!.width * 0.18, box!.y + box!.height * 0.25)
  await page.mouse.down()
  await page.mouse.move(box!.x + box!.width * 0.42, box!.y + box!.height * 0.15, { steps: 4 })
  await page.mouse.move(box!.x + box!.width * 0.72, box!.y + box!.height * 0.3, { steps: 4 })
  await page.mouse.up()
  await expect(page.locator('.annotation-stroke')).toHaveCount(1)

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

  await toolbar.getByRole('button', { name: '自动画圈' }).click()
  await page.mouse.move(box!.x + box!.width * 0.22, box!.y + box!.height * 0.2)
  await page.mouse.down()
  await page.mouse.move(box!.x + box!.width * 0.72, box!.y + box!.height * 0.62, {
    steps: 8
  })
  await page.mouse.up()
  await expect(page.locator('.annotation-stroke')).toHaveCount(2)
  await expect(page.locator('.annotation-stroke[data-tool="circle"]')).toHaveCount(1)

  await toolbar.getByRole('button', { name: '文字标注' }).click()
  await surface.click({
    position: { x: box!.width * 0.68, y: box!.height * 0.52 }
  })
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
  await expect(page.locator('.annotation-pin')).toHaveCount(1)

  await page.getByRole('button', { name: '原文', exact: true }).click()
  await expect(page.locator('.annotation-stroke')).toHaveCount(2)
  await page.locator('.word-token').first().click()
  await expect(page.getByRole('dialog')).toBeVisible()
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

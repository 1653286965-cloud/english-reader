import { createReadStream } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'csv-parse'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SOURCE = resolve(ROOT, 'scripts-cache/ecdict.csv')
const LIBRARY = resolve(ROOT, 'public/data/library.json')
const TARGET = resolve(ROOT, 'public/data/dictionary.json')
const MAX_FREQUENCY_RANK = 18_000
const MODERN_OVERRIDES = {
  resilient: 'adj. 有韧性的；受冲击后能迅速恢复的；有适应力的',
  resilience: 'n. 韧性；恢复力；适应能力',
  disinformation: 'n. 蓄意散播的虚假信息',
  misinformation: 'n. 不准确或误导性的信息',
  stakeholder: 'n. 利益相关方；利益相关者',
  stakeholders: 'n. 利益相关方（stakeholder 的复数）',
  biodiversity: 'n. 生物多样性',
  sustainable: 'adj. 可持续的；不破坏生态平衡的',
  misinformation: 'n. 错误信息；误导性信息',
  "misinformation's": 'n. 错误信息的',
  newsletter: 'n. 简报；新闻通讯；邮件通讯',
  podcast: 'n. 播客',
  startup: 'n. 初创公司；新创办的企业',
  "startup's": 'n. 初创公司的',
  remote: 'adj. 远程的；偏远的 n. 遥控器',
  algorithm: 'n. 算法',
  algorithmic: 'adj. 算法的',
  chipmaker: 'n. 芯片制造商',
  semiconductor: 'n. 半导体；半导体芯片',
  ceasefire: 'n. 停火；停火协议',
  "ceasefire's": 'n. 停火协议的',
  climate: 'n. 气候；气候环境',
  emissions: 'n. 排放物；排放量（emission 的复数）',
  emission: 'n. 排放；排放物',
  misinformation: 'n. 错误信息；不实信息'
}

function simpleCandidates(rawWord) {
  const word = rawWord.toLowerCase().replaceAll('’', "'")
  const candidates = new Set([word])
  if (word.endsWith("'s")) candidates.add(word.slice(0, -2))
  if (word.endsWith('ies')) candidates.add(`${word.slice(0, -3)}y`)
  if (word.endsWith('ied')) candidates.add(`${word.slice(0, -3)}y`)
  if (word.endsWith('es')) candidates.add(word.slice(0, -2))
  if (word.endsWith('s') && !word.endsWith('ss')) candidates.add(word.slice(0, -1))
  if (word.endsWith('ed')) {
    const stem = word.slice(0, -2)
    candidates.add(stem)
    candidates.add(`${stem}e`)
    if (stem.at(-1) === stem.at(-2)) candidates.add(stem.slice(0, -1))
  }
  if (word.endsWith('ing')) {
    const stem = word.slice(0, -3)
    candidates.add(stem)
    candidates.add(`${stem}e`)
    if (stem.at(-1) === stem.at(-2)) candidates.add(stem.slice(0, -1))
  }
  return candidates
}

async function articleWords() {
  try {
    const library = JSON.parse(await readFile(LIBRARY, 'utf8'))
    const words = new Set()
    for (const article of library.articles ?? []) {
      const text = `${article.title} ${(article.paragraphs ?? []).join(' ')}`
      for (const match of text.matchAll(/[A-Za-z]+(?:['’\-][A-Za-z]+)*/g)) {
        for (const candidate of simpleCandidates(match[0])) {
          if (candidate.length >= 2 && candidate.length <= 36) words.add(candidate)
        }
      }
    }
    return words
  } catch {
    return new Set()
  }
}

function definitionText(value) {
  return value
    .replaceAll('\\n', '；')
    .replace(/\s+/g, ' ')
    .replace(/；+/g, '；')
    .replace(/^；|；$/g, '')
    .trim()
}

async function main() {
  const needed = await articleWords()
  const selected = new Map()
  const parser = createReadStream(SOURCE).pipe(
    parse({
      columns: true,
      bom: true,
      relax_quotes: true,
      relax_column_count: true,
      skip_records_with_error: true
    })
  )

  for await (const record of parser) {
    const word = String(record.word ?? '').trim().toLowerCase()
    const translation = definitionText(String(record.translation ?? ''))
    if (
      !translation ||
      !/^[a-z][a-z'\-]{0,35}$/.test(word) ||
      selected.has(word)
    ) {
      continue
    }
    const bnc = Number(record.bnc) || 0
    const frq = Number(record.frq) || 0
    const ranks = [bnc, frq].filter((rank) => rank > 0)
    const bestRank = ranks.length ? Math.min(...ranks) : Number.POSITIVE_INFINITY
    const dictionaryPriority =
      record.oxford === '1' || Number(record.collins) >= 3 || bestRank <= MAX_FREQUENCY_RANK

    if (!dictionaryPriority && !needed.has(word)) continue
    selected.set(word, {
      word,
      phonetic: String(record.phonetic ?? '').trim() || undefined,
      translation: translation.slice(0, 600),
      exchange: String(record.exchange ?? '').trim() || undefined,
      rank: Number.isFinite(bestRank) ? bestRank : 999_999
    })
  }

  const entries = Array.from(selected.values())
    .sort((a, b) => a.rank - b.rank || a.word.localeCompare(b.word))
    .map(({ rank: ignored, ...entry }) => ({
      ...entry,
      translation: MODERN_OVERRIDES[entry.word] ?? entry.translation
    }))

  for (const [word, translation] of Object.entries(MODERN_OVERRIDES)) {
    if (!entries.some((entry) => entry.word === word)) {
      entries.push({ word, translation })
    }
  }

  const output = {
    schemaVersion: 1,
    source: 'ECDICT (https://github.com/skywind3000/ECDICT)',
    sourceCommitBlob: '0e527e22e0e0d22f012b0ed251a8dddd5891773b',
    license: 'MIT',
    entryCount: entries.length,
    entries
  }

  await mkdir(dirname(TARGET), { recursive: true })
  await writeFile(TARGET, JSON.stringify(output), 'utf8')
  console.log(
    `Built dictionary with ${entries.length} entries (${(Buffer.byteLength(JSON.stringify(output)) / 1024 / 1024).toFixed(2)} MiB).`
  )
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})

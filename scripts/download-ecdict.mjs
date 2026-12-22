import { mkdir, open, stat } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// ECDICT is MIT licensed. The blob and byte size are pinned so generated
// dictionary data is reproducible even if the upstream branch later changes.
const BLOB_SHA = '0e527e22e0e0d22f012b0ed251a8dddd5891773b'
const TOTAL_BYTES = 66_009_548
const CHUNK_BYTES = 2 * 1024 * 1024
const CONCURRENCY = 16
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const TARGET = resolve(ROOT, 'scripts-cache/ecdict.csv')
const URL = `https://api.github.com/repos/skywind3000/ECDICT/git/blobs/${BLOB_SHA}`

async function main() {
  try {
    if ((await stat(TARGET)).size === TOTAL_BYTES) {
      console.log('ECDICT cache is already complete.')
      return
    }
  } catch {
    // Download below.
  }

  await mkdir(dirname(TARGET), { recursive: true })
  const file = await open(TARGET, 'w+')
  const ranges = []
  for (let start = 0; start < TOTAL_BYTES; start += CHUNK_BYTES) {
    ranges.push([start, Math.min(start + CHUNK_BYTES - 1, TOTAL_BYTES - 1)])
  }

  let cursor = 0
  let completed = 0
  async function worker() {
    while (cursor < ranges.length) {
      const task = ranges[cursor]
      cursor += 1
      const [start, end] = task
      let lastError
      for (let attempt = 1; attempt <= 4; attempt += 1) {
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), 120_000)
        try {
          const response = await fetch(URL, {
            headers: {
              Accept: 'application/vnd.github.raw+json',
              'User-Agent': 'english-reader-dictionary-builder',
              Range: `bytes=${start}-${end}`
            },
            signal: controller.signal
          })
          if (response.status !== 206 && response.status !== 200) {
            throw new Error(`HTTP ${response.status}`)
          }
          const buffer = Buffer.from(await response.arrayBuffer())
          if (buffer.length !== end - start + 1) {
            throw new Error(`range size ${buffer.length}, expected ${end - start + 1}`)
          }
          await file.write(buffer, 0, buffer.length, start)
          completed += 1
          console.log(`[dictionary] ${completed}/${ranges.length} chunks`)
          lastError = null
          break
        } catch (error) {
          lastError = error
          await new Promise((resolveDelay) => setTimeout(resolveDelay, attempt * 1000))
        } finally {
          clearTimeout(timer)
        }
      }
      if (lastError) throw lastError
    }
  }

  try {
    await Promise.all(Array.from({ length: CONCURRENCY }, worker))
  } finally {
    await file.close()
  }

  const result = await stat(TARGET)
  if (result.size !== TOTAL_BYTES) {
    throw new Error(`ECDICT size mismatch: ${result.size} != ${TOTAL_BYTES}`)
  }
  console.log(`Saved ${TARGET} (${result.size} bytes).`)
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})

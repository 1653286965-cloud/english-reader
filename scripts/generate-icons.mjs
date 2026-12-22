import { mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ICON_DIR = resolve(ROOT, 'public/icons')

function iconSvg({ maskable = false } = {}) {
  const scale = maskable ? 0.78 : 1
  const offset = (512 - 512 * scale) / 2
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
    <rect width="512" height="512" rx="${maskable ? 0 : 112}" fill="#15324a"/>
    <g transform="translate(${offset} ${offset}) scale(${scale})">
      <circle cx="382" cy="120" r="58" fill="#f2b84b"/>
      <path d="M92 168c68-18 121 2 164 48 43-46 96-66 164-48v210c-68-17-121 3-164 48-43-45-96-65-164-48V168Z" fill="#fff8e8"/>
      <path d="M256 216v210" stroke="#15324a" stroke-width="20"/>
      <path d="M132 230c34-5 62-1 88 15M132 282c34-5 62-1 88 15M132 334c34-5 62-1 88 15M292 245c26-16 54-20 88-15M292 297c26-16 54-20 88-15M292 349c26-16 54-20 88-15" fill="none" stroke="#28657a" stroke-width="16" stroke-linecap="round"/>
      <path d="M312 180l22 22 42-48" fill="none" stroke="#f2b84b" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/>
    </g>
  </svg>`
}

async function render(size, filename, options = {}) {
  await sharp(Buffer.from(iconSvg(options)))
    .resize(size, size)
    .png({ compressionLevel: 9 })
    .toFile(resolve(ICON_DIR, filename))
}

await mkdir(ICON_DIR, { recursive: true })
await Promise.all([
  render(192, 'pwa-192x192.png'),
  render(512, 'pwa-512x512.png'),
  render(512, 'pwa-maskable-512x512.png', { maskable: true }),
  render(180, 'apple-touch-icon.png', { maskable: true })
])
console.log('Generated PWA, maskable and Apple touch icons.')

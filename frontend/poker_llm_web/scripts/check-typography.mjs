import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(scriptDir, '..')

const fontPath = path.join(rootDir, 'public/fonts/inter-latin-wght-normal.woff2')
assert.ok(fs.existsSync(fontPath), 'Missing self-hosted InterVariable woff2 font')
const fontStat = fs.statSync(fontPath)
assert.ok(fontStat.size > 10_000 && fontStat.size < 100_000, `Unexpected InterVariable font size: ${fontStat.size} bytes`)
const fontBytes = fs.readFileSync(fontPath)
assert.equal(fontBytes.subarray(0, 4).toString('ascii'), 'wOF2', 'inter-latin-wght-normal.woff2 must be valid WOFF2')
assert.ok(fs.existsSync(path.join(rootDir, 'public/fonts/OFL-Inter.txt')), 'Missing OFL license file for Inter')

const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8')
assert.ok(
  indexHtml.includes('rel="preload" as="font" type="font/woff2" href="/fonts/inter-latin-wght-normal.woff2" crossorigin'),
  'index.html must preload inter-latin-wght-normal.woff2'
)

const vercel = JSON.parse(fs.readFileSync(path.join(rootDir, 'vercel.json'), 'utf8'))
assert.ok(
  vercel.rewrites.some((rule) => rule.source.includes('fonts/')),
  'vercel.json catch-all rewrite must exclude /fonts/'
)
assert.ok(
  vercel.headers.some((rule) => rule.source === '/fonts/:path*'),
  'vercel.json must configure immutable caching for /fonts/:path*'
)

const styleCss = fs.readFileSync(path.join(rootDir, 'src/style.css'), 'utf8')
for (const token of ['--text-xs', '--text-sm', '--text-base', '--text-lg', '--text-xl', '--text-2xl', '--text-display']) {
  assert.ok(styleCss.includes(`${token}:`), `style.css missing modular scale token ${token}`)
}
assert.ok(/html\s*\{[^}]*font-size:\s*100%/.test(styleCss), 'html root font-size must be 100% (16px default)')
assert.ok(!/@media[^{]+\{\s*html\s*\{\s*font-size:\s*14px/.test(styleCss), 'mobile media queries must not shrink html font-size below 16px')
assert.ok(styleCss.includes('text-wrap: balance'), 'style.css must enable text-wrap: balance on headings')
assert.ok(styleCss.includes('text-wrap: pretty'), 'style.css must enable text-wrap: pretty on body elements')
assert.ok(styleCss.includes('input, textarea, select'), 'style.css must style input floor')
assert.ok(/input,\s*textarea,\s*select\s*\{[^}]*font-size:\s*var\(--text-base\)/.test(styleCss), 'inputs must stay at 16px (--text-base) to avoid iOS zoom')
assert.ok(styleCss.includes('.skip-link'), 'style.css must define skip-link styles')

const hexLuminance = (hex) => {
  const clean = hex.replace('#', '')
  const [r, g, b] = [0, 2, 4].map((idx) => parseInt(clean.slice(idx, idx + 2), 16) / 255)
  const channel = (v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}
const contrastRatio = (fg, bg) => {
  const [l1, l2] = [hexLuminance(fg), hexLuminance(bg)].sort((a, b) => b - a)
  return (l1 + 0.05) / (l2 + 0.05)
}

const tertiaryMatch = styleCss.match(/--text-tertiary:\s*(#[0-9a-fA-F]{6})/)
assert.ok(tertiaryMatch, 'style.css missing --text-tertiary hex token')
const tertiaryHex = tertiaryMatch[1]
for (const bg of ['#070504', '#17110f', '#211713']) {
  const ratio = contrastRatio(tertiaryHex, bg)
  assert.ok(ratio >= 4.5, `--text-tertiary (${tertiaryHex}) fails WCAG AA on ${bg}: ${ratio.toFixed(2)}:1`)
}

// Walk src/ Vue + CSS files for banned patterns
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const full = path.join(dir, entry.name)
  if (entry.isDirectory()) return walk(full)
  return /\.(vue|css)$/.test(entry.name) ? [full] : []
})

const transitionAllHits = []
const erraticWeightHits = []
for (const file of walk(path.join(rootDir, 'src'))) {
  const rel = path.relative(rootDir, file)
  const content = fs.readFileSync(file, 'utf8')
  if (/transition:\s*all\b/.test(content)) transitionAllHits.push(rel)
  if (/font-weight:\s*(650|720|750|760|780|800|820|850|900)\b/.test(content)) erraticWeightHits.push(rel)
}
assert.deepEqual(transitionAllHits, [], `Found banned transition: all in: ${transitionAllHits.join(', ')}`)
assert.deepEqual(erraticWeightHits, [], `Found erratic font weights in: ${erraticWeightHits.join(', ')}`)

console.log(
  `Typography guardrail passed: InterVariable (${Math.round(fontStat.size / 1024)} KB), ` +
  `--text-tertiary AA (${contrastRatio(tertiaryHex, '#211713').toFixed(2)}:1 on raised panel), ` +
  'zero transition: all, zero erratic weights.'
)

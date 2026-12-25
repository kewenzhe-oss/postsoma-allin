import { spawnSync } from 'node:child_process'
import { readdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const scripts = new URL('./', import.meta.url)
const checks = (await readdir(scripts)).filter(name => /^check-.*\.mjs$/.test(name)).sort()

for (const check of checks) {
  console.log(`\n${check}`)
  const result = spawnSync(process.execPath, [fileURLToPath(new URL(check, scripts))], { stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}

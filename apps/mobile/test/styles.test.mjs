import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const mobile = path.join(import.meta.dirname, '..')

test('no style uses absoluteFillObject: React Native dropped it, and covers like the private lock stop covering', () => {
  const files = fs.readdirSync(path.join(mobile, 'src'), { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => path.join(mobile, 'src', f))
  for (const f of [path.join(mobile, 'App.js'), ...files]) assert.ok(!fs.readFileSync(f, 'utf8').includes('absoluteFillObject'), f)
})

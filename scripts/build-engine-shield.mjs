// The request matcher in Android's Shields extension is packages/shields-core's
// own, as a plain script. Run after changing matcher.js (a test checks it).
import fs from 'node:fs'

const from = new URL('../packages/shields-core/src/matcher.js', import.meta.url)
export const target = new URL('../apps/mobile/modules/bit-shields/android/src/main/assets/bitshield/matcher.js', import.meta.url)
export const built = () => `// Made by scripts/build-engine-shield.mjs from packages/shields-core/src/matcher.js. Don't edit.\n${fs.readFileSync(from, 'utf8').replace(/^export /gm, '')}`
if (process.argv[1]?.endsWith('build-engine-shield.mjs')) fs.writeFileSync(target, built())

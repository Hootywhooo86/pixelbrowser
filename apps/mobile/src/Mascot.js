// Bitter, the pixel robot (drawn by scripts/pixel-art/bitter.py).
// state: idle | thinking | talking | happy | error | sleep
import { useEffect, useState } from 'react'
import PixelImage from './pixel/PixelImage'
import { useCanAnimate } from './pixel/motion'
import { isDungeon } from './theme'

const FRAMES = {
  idle: ['idle', 'blink'],
  thinking: ['thinking', 'thinking2'],
  talking: ['idle', 'talk'],
  happy: ['happy'],
  error: ['error'],
  sleep: ['sleep'],
}
// Idle mostly holds still and blinks now and then; the others loop quickly.
const TIMING = { idle: [3200, 160], thinking: [480, 480], talking: [180, 180] }
const WORDS = { thinking: 'Bitter is thinking', talking: 'Bitter is answering', error: 'Bitter looks worried', sleep: 'Bitter is asleep' }

/** size in dp: up to 48 is the small drawing, up to 96 the 64dp one, above that double size (128). */
export default function Mascot({ state = 'idle', size = 32, style, paused = false }) {
  const frames = FRAMES[state] || FRAMES.idle
  const [i, setI] = useState(0)
  const moving = useCanAnimate(!paused && frames.length > 1)
  useEffect(() => {
    setI(0)
    if (!moving) return
    const timing = TIMING[state] || TIMING.idle
    let n = 0
    let t
    const tick = () => {
      t = setTimeout(() => {
        n = (n + 1) % frames.length
        setI(n)
        tick()
      }, timing[n])
    }
    tick()
    return () => clearTimeout(t)
  }, [state, moving])
  const set = size <= 48 ? 'b32' : 'b64'
  const face = frames[i] || frames[0]
  return <PixelImage name={isDungeon() ? `dungeon/${set}-${face}` : `${set}/${face}`} unit={size > 96 ? 2 : 1} style={style} accessibilityLabel={WORDS[state] || 'Bitter'} />
}

// about what fits in two lines next to a name
const maxChars = () => (window.innerWidth <= 720 ? 28 : 40)
const LAST_MS = 3000
// skip old ones if it falls behind
const MAX_PARTS = 12

// shows long captions a piece at a time
export class CaptionQueue {
  private parts: string[] = []
  private timer = 0
  // it's the last part, so a new one can replace it right away
  private lingering = false
  private show: (text: string) => void

  constructor(show: (text: string) => void) {
    this.show = show
  }

  add(text: string) {
    this.parts = [...this.parts, ...split(text)].slice(-MAX_PARTS)
    if (!this.timer || this.lingering) this.next()
  }

  clear() {
    clearTimeout(this.timer)
    this.timer = 0
    this.lingering = false
    this.parts = []
    this.show('')
  }

  private next() {
    clearTimeout(this.timer)
    const text = this.parts.shift()
    if (!text) return this.clear()
    this.show(text)
    const reading = Math.max(1200, text.length * 45)
    this.timer = window.setTimeout(() => {
      if (this.parts.length) return this.next()
      this.lingering = true
      this.timer = window.setTimeout(() => this.clear(), LAST_MS)
    }, reading)
  }
}

function split(text: string): string[] {
  const max = maxChars()
  const parts: string[] = []
  let part = ''
  for (const word of text.split(/\s+/)) {
    if (part && part.length + 1 + word.length > max) {
      parts.push(part)
      part = ''
    }
    part = part ? `${part} ${word}` : word
  }
  if (part) parts.push(part)
  return parts
}

// The desktop gives the focus back, after each drawing, to the element of the key that held it, and a focused button is
// scrolled back into view as the wheel moves: on a long tab the window was pulled back up after a tab, fold or setting
// had been pressed. The button pressed last is drawn under another key (a `~` added or taken off at each press), so the
// focus finds nothing to go back to.

let pressed: { base: string; tilde: boolean } | null = null

export function notePress(key: string | undefined) {
  if (!key) return
  const tilde = key.endsWith('~')
  pressed = { base: tilde ? key.slice(0, -1) : key, tilde: !tilde }
}

export function resetPress() {
  pressed = null
}

export function unfocus(n: any): any {
  if (!pressed) return n
  return walk(n, pressed.base, pressed.base + (pressed.tilde ? '~' : ''))
}

function walk(n: any, base: string, key: string): any {
  if (n == null || typeof n !== 'object') return n
  if (Array.isArray(n)) {
    let changed = false
    const out = n.map(c => {
      const d = walk(c, base, key)
      if (d !== c) changed = true
      return d
    })
    return changed ? out : n
  }
  if (n.type === 'Button' && (n.props?.key ?? n.key) === base) {
    if (key === base) return n
    return { ...n, ...(n.key != null ? { key } : {}), props: { ...n.props, key } }
  }
  const children = n.children ? walk(n.children, base, key) : n.children
  return children === n.children ? n : { ...n, children }
}

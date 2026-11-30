// One reading of a shell command line (Bash or PowerShell), shared by everything that asks what a command runs. Steps
// split at `&&`, `||`, `;`, `|` and line ends outside quotes. Each has its words (quotes taken off: a URL is often
// quoted), its program (`prog`: no folder, no `.exe`), the variables set for it alone (`env`, `X=1 cmd`), its folder
// (`cwd`, from `cd` before it), its text and its `&&`/`;` segment's (`segment`, a pipeline's `| tee file` still in it),
// variables set along the way (`p=x; ... $p`, `export p=x`) read in. Heredoc bodies are left out.

export type ShellStep = {
  words: string[]
  prog: string
  env: Record<string, string>
  text: string
  segment: string
  cwd: string
}

// The program a word names: `/usr/bin/glab` → `glab`, `C:\x\gh.exe` → `gh`.
export const progOf = (w: string) => (w.split(/[\\/]/).pop() ?? '').replace(/\.exe$/i, '').toLowerCase()

// A heredoc starts `<<WORD` / `<<'WORD'` / `<<-WORD` (not `<<<` or an arithmetic shift like `$((1<<2))`).
// The rest of the opening line stays (`cat <<EOF | kubectl apply -f -` still pipes into kubectl); the body and its
// closing word go.
const HEREDOC = /(?<![<\d])<<-?\s*['"]?([A-Za-z_]\w*)['"]?([^\n]*)\n[\s\S]*?\n\s*\1\b/g
export function stripHeredocs(command: string): string {
  return command.replace(HEREDOC, (_m, _w, rest: string) => rest)
}

// A script body Hexa cannot cut out of the command: a heredoc with no closing word, or a PowerShell here-string.
// Readers that would rather miss a use than misread a script stop here. A heredoc that closes is no reason to: its
// body is cut out (stripHeredocs, which shellSteps applies) and the commands around it are read as any others, so
// `git commit -m "$(cat <<'EOF' … EOF)" && git push --force` still names its push.
export const mayHoldScript = (command: string) => /(?<![<\d])<<-?\s*['"]?[A-Za-z_]/.test(stripHeredocs(command)) || /@['"]\s*$/m.test(command)

export const isAbs = (p: string) => /^([a-zA-Z]:)?[\\/]/.test(p)
// `p` under `cwd`, as the shell would join them (no drive letters rewritten).
export function underCwd(cwd: string, p: string): string {
  if (isAbs(p) || !cwd) return p
  return `${cwd.replace(/[\\/]+$/, '')}/${p.replace(/^\.\//, '')}`
}

// Where a quote that opens at `i` closes, or -1 when it never does (then it is an ordinary character). Inside double
// quotes `\"` is an escaped quote, not the end.
function closing(s: string, i: number): number {
  let j = s.indexOf(s[i]!, i + 1)
  if (s[i] === '"') while (j > 0 && s[j - 1] === '\\') j = s.indexOf('"', j + 1)
  return j
}

// The top-level pieces of `s`: segments at `&&`, `||`, `;` and line ends, each split into pipeline steps at `|`.
function pieces(s: string): string[][] {
  const segs: string[][] = []
  let steps: string[] = []
  let cur = ''
  const endStep = () => {
    steps.push(cur)
    cur = ''
  }
  const endSeg = () => {
    endStep()
    segs.push(steps)
    steps = []
  }
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!
    if (ch === '"' || ch === "'") {
      const j = closing(s, i)
      if (j > 0) {
        cur += s.slice(i, j + 1)
        i = j
        continue
      }
      cur += ch
      continue
    }
    const two = s.slice(i, i + 2)
    if (two === '&&' || two === '||') {
      endSeg()
      i++
    } else if (ch === ';' || ch === '\n') endSeg()
    else if (ch === '|') endStep()
    else cur += ch
  }
  endSeg()
  return segs
}

// The words of one step: whitespace apart, quoted parts joined to what touches them, quotes taken off.
function wordsOf(s: string): string[] {
  const out: string[] = []
  let cur = ''
  let has = false
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!
    if (ch === '"' || ch === "'") {
      const j = closing(s, i)
      if (j > 0) {
        cur += s.slice(i + 1, j)
        has = true
        i = j
        continue
      }
    }
    if (/\s/.test(ch)) {
      if (has) out.push(cur)
      cur = ''
      has = false
      continue
    }
    cur += ch
    has = true
  }
  if (has) out.push(cur)
  return out
}

export function shellSteps(command: string): ShellStep[] {
  const vars: Record<string, string> = {}
  const sub = (t: string) => t.replace(/\$\{?(\w+)\}?/g, (m, n: string) => vars[n] ?? m)
  let cwd = ''
  const out: ShellStep[] = []
  for (const seg of pieces(stripHeredocs(command))) {
    // The segment's text as it reads with the variables known when it starts.
    const segment = sub(seg.join('|').trim())
    for (const raw of seg) {
      const words = wordsOf(raw.trim()).map(sub)
      const env: Record<string, string> = {}
      while (words.length && /^\w+=/.test(words[0]!)) {
        const [n, ...v] = words.shift()!.split('=')
        env[n!] = v.join('=')
      }
      // A step that only sets variables sets them for the rest of the line.
      if (!words.length) {
        Object.assign(vars, env)
        continue
      }
      const prog = progOf(words[0]!)
      if (prog === 'export')
        for (const w of words.slice(1)) {
          const m = /^(\w+)=(.*)$/.exec(w)
          if (m) vars[m[1]!] = m[2]!
        }
      if (prog === 'cd' && words.length === 2) cwd = underCwd(cwd, words[1]!)
      out.push({ words, prog, env, text: sub(raw.trim()), segment, cwd })
    }
  }
  return out
}

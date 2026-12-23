// Hexa's own upkeep outside: its processes (claude, git remote) and files, through `$`. Reading a service goes through
// a Reader (exec.ts), which refuses anything but a read.

// A program named bare that will not start is looked for where Homebrew puts it: an app started from the Dock on macOS
// gets no shell PATH, so Homebrew's glab, gh and kubectl would read as not installed. Once per program per load.
// Exit 127: the program is not there. Exit 124: it started and ran out of time (a slow host, not a missing program).
const FALLBACK = ['/opt/homebrew/bin', '/usr/local/bin']
const found = new Map<string, string>()
const message = (err: unknown) => String((err as Error)?.message ?? err)
// `process.run` rejects both when the program cannot start and when it is still running at the timeout.
const late = (err: unknown) => /time|still running/i.test(message(err))
export async function run($: any, argv: string[], timeoutMs = 10_000, env?: Record<string, string>) {
  const opts = { timeoutMs, ...(env && Object.keys(env).length ? { env } : {}) }
  const [name, ...rest] = argv
  try {
    return await $.process.run([found.get(name!) ?? name!, ...rest], opts)
  } catch (err) {
    // Only a program that could not start is looked for elsewhere (a slow `glab api` or `claude plugin update` must
    // not run twice).
    if (late(err)) return { exitCode: 124, stdout: '', stderr: message(err) }
    if (!found.has(name!) && !/[\\/]/.test(name!)) {
      found.set(name!, name!)
      for (const dir of FALLBACK) {
        try {
          const ran = await $.process.run([`${dir}/${name}`, ...rest], opts)
          found.set(name!, `${dir}/${name}`)
          return ran
        } catch (e) {
          // It started there: that is where it lives, however slow this read was.
          if (late(e)) {
            found.set(name!, `${dir}/${name}`)
            return { exitCode: 124, stdout: '', stderr: message(e) }
          }
        }
      }
    }
    return { exitCode: 127, stdout: '', stderr: message(err) }
  }
}

// `p`, or `err()` once `ms` passed: a read that never answers does not hold its task (the engine's fetch and MCP
// calls take no timeout of their own; a mod has no setTimeout, so the engine's clock gives up for them).
export function budget<T>($: any, p: Promise<T>, ms: number, err: () => Error): Promise<T> {
  const late: Promise<never> = Promise.resolve()
    .then(() => $.clock.sleep(ms))
    .then(
      (): Promise<never> => Promise.reject(err()),
      () => new Promise<never>(() => {}),
    )
  return Promise.race([p, late])
}

// `length` bytes of a file from `offset`, and the same as text (a piece cut inside a character decodes it as U+FFFD).
// The engine reads at most FS_READ_MAX bytes a call (a larger `length` is refused): a longer read goes in pieces.
const FS_READ_MAX = 4 * 1024 * 1024
export async function readBytes($: any, path: string, offset: number, length: number): Promise<Uint8Array> {
  const one = async (at: number, n: number): Promise<Uint8Array> => (Uint8Array as any).fromBase64((await $.fs.read(path, { as: 'bytes', offset: at, length: n })).base64)
  if (length <= FS_READ_MAX) return one(offset, length)
  const parts: Uint8Array[] = []
  let total = 0
  for (let at = offset; at < offset + length; at += FS_READ_MAX) {
    const part = await one(at, Math.min(FS_READ_MAX, offset + length - at))
    parts.push(part)
    total += part.length
    if (part.length < Math.min(FS_READ_MAX, offset + length - at)) break
  }
  const out = new Uint8Array(total)
  let pos = 0
  for (const p of parts) {
    out.set(p, pos)
    pos += p.length
  }
  return out
}
export async function readText($: any, path: string, offset: number, length: number): Promise<string> {
  return new TextDecoder().decode(await readBytes($, path, offset, length))
}

// The whole lines of a file `size` long from `offset`, at most `max` bytes, and where the next read starts. A piece with
// no line end at all is one huge line (an image, a long output) that can name nothing read here: passed over, or the
// reader would stall on it for good.
export async function readLines($: any, path: string, offset: number, size: number, max: number): Promise<{ text: string; offset: number }> {
  const length = Math.min(size - offset, max)
  const text = await readText($, path, offset, length)
  const cut = text.lastIndexOf('\n')
  if (cut < 0) return { text: '', offset: length < size - offset ? offset + length : offset }
  const whole = text.slice(0, cut + 1)
  return { text: whole, offset: offset + new TextEncoder().encode(whole).length }
}

export async function readTail($: any, path: string, maxBytes: number): Promise<string> {
  const size = (await $.fs.stat(path).catch(() => null))?.size ?? 0
  const length = Math.min(size, maxBytes)
  return length ? readText($, path, size - length, length) : ''
}

// The public build's demo module: the same exports as the internal one, with no scenarios. The demo is never on,
// `/hexa demo` is not a command and its hint is not named, so the pane always draws the session's own World.
import type { DemoScene } from './demo-types'
export type { DemoScene, DemoWorld } from './demo-types'

export const DEMO_SCENE_MS = 8_000
export const DEMO_MOOD_MS = 3_000
export const demoQuiet = false
export const DEMO_HINT = ''
export const demoOn = () => false
export function setDemo(_$: any, _on: boolean) {}
export function demoScenes(): DemoScene[] { return [] }
export function demoMoods(): DemoScene[] { return [] }
export function nextVersion(v: string): string {
  const m = /^(\d+)\.(\d+)/.exec(v)
  return m ? `${m[1]}.${Number(m[2]) + 1}.0` : '1.0.0'
}
export function demoScene(): (DemoScene & { index: number; count: number; held: boolean; since: number }) | null { return null }
export async function demoTick(_$: any) {}
export async function demoCommand(_$: any, _arg: string, _running: boolean): Promise<string | null> { return null }

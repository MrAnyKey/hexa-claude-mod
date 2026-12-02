// Themes Hexa ships as examples: `/hexa themes add <name>` writes `~/.hexa/themes/<name>.json` to start from (one
// already there is kept).
import type { PaneTheme } from './themes'

export const THEME_EXAMPLES: Record<string, Omit<PaneTheme, 'id'>> = {
  // Dusk: the pane in Hexa's own lavender. Plates, lines and tracks are see-through, so they read on a light and a dark
  // scheme alike (Hexa cannot tell which one the app shows); the states are mid-tones that keep their contrast on white
  // and on near-black.
  dusk: {
    label: 'Dusk',
    colors: {
      plate: 'rgba(150,110,200,0.10)',
      line: 'rgba(150,110,200,0.30)',
      track: 'rgba(150,110,200,0.30)',
      tip: '#2d2838',
      tipText: '#f1ebf7',
      tipDim: '#c6bad6',
      accent: '#8a6fd6',
      success: '#3a9474',
      warning: '#b07f22',
      error: '#d05a58',
      merged: '#9a6ad0',
      claude: '#c46a48',
    },
  },
}

export const themeExampleText = (name: string): string | null => {
  const ex = THEME_EXAMPLES[name]
  return ex ? `${JSON.stringify({ label: ex.label, colors: ex.colors }, null, 2)}\n` : null
}

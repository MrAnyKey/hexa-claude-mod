import { svg } from '../../logo'
import type { Ext } from '../../types'

// Creative apps: Blender and DaVinci Resolve through their MCP servers, Blender, HyperFrames and ffmpeg from the
// shell. Their files, scenes, timelines and renders are read in renders.ts.
export const creative: Ext = {
  id: 'creative',
  mcpBadge: tool => (/^mcp__.*(blender|resolve|hyperframes)/i.test(tool) ? 'Creative' : undefined),
  shellBadge: steps =>
    steps.some(s => /^(blender|hyperframes|ffmpeg|ffprobe)$/.test(s.prog)) || steps.some(s => s.prog === 'npx' && s.words.slice(1).some(w => /^hyperframes(@[\w.-]+)?$/.test(w))) ? 'Creative' : undefined,
  logos: {
    Blender: svg('<path fill="#E87D0D" d="M3 7.5h7.2L4.6 3.4a1 1 0 0 1 1.2-1.6l9.6 6.9A7.7 7.7 0 1 1 6.4 15L2.5 9.1A1 1 0 0 1 3 7.5Z"/><circle cx="14.3" cy="14.4" r="4.3" fill="#fff"/><circle cx="14.3" cy="14.4" r="2.6" fill="#265787"/>'),
    Resolve: svg('<circle cx="12" cy="8" r="5" fill="#E64B3C" opacity=".9"/><circle cx="8" cy="15" r="5" fill="#3DAE5B" opacity=".9"/><circle cx="16" cy="15" r="5" fill="#2F7BE3" opacity=".9"/>'),
    // HyperFrames' own mark (its two gradient halves, from its docs' symbol), without the black plate.
    HyperFrames: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="6 5 90 90"><defs><linearGradient id="hfa" x1="48.57" y1="25" x2="44.78" y2="71.94" gradientUnits="userSpaceOnUse"><stop stop-color="#06E3FA"/><stop offset="1" stop-color="#4FDB5E"/></linearGradient><linearGradient id="hfb" x1="54.83" y1="73.84" x2="72.1" y2="32.89" gradientUnits="userSpaceOnUse"><stop stop-color="#06E3FA"/><stop offset="1" stop-color="#4FDB5E"/></linearGradient></defs><path d="M10.1851 57.8021L33.1145 73.8313C36.2202 75.9978 41.5173 73.5433 42.4816 69.4984L51.7611 30.4271C52.7253 26.3822 48.5802 23.9277 44.4602 26.0942L13.917 42.1235C6.96677 45.7676 4.97564 54.1579 10.1851 57.8021Z" fill="url(#hfa)"/><path d="M87.5129 57.5141L56.9696 73.5433C52.8371 75.7098 48.7046 73.2553 49.6688 69.2104L58.9483 30.1391C59.9125 26.0942 65.2097 23.6397 68.3154 25.8062L91.2447 41.8354C96.4668 45.4796 94.4631 53.8699 87.5129 57.5141Z" fill="url(#hfb)"/></svg>`,
    Creative: svg('<g fill="none" stroke="#c9c3d1" stroke-width="2" stroke-linejoin="round"><rect x="3" y="10" width="18" height="11" rx="1.5"/><path d="M3.4 9.8 19.5 5.2l-.9-3L2.5 6.8Z"/><path d="m7.8 5.4 2.4 3.1M12.9 3.9l2.4 3.1"/></g>'),
  },
}

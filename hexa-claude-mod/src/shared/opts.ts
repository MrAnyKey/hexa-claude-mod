// What this account turned on, as every module reads it (settings.ts keeps it in step). A leaf, so the avatar
// can read it without importing the settings.
export const OPT = { showAvatar: false, avatarSpeech: true, progressBand: false, paneButton: false, autoUpdate: false, nerdFont: false, cliAvatar: 'auto', paneTheme: '', avatarArt: '', hideMeetingTitles: 'meetings', layoutChoice: 'custom' }
// When meeting titles read "Meeting": while one runs, always, or never.
export const HIDE_TITLES = ['meetings', 'always', 'never']
// Her picture's size in a terminal (the setting cliAvatar): auto, large, small, or face (a kaomoji only).
export const CLI_AVATAR = ['auto', 'large', 'small', 'face']

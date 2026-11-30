// Logos are small square SVGs drawn as images on the desktop.
export const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${body}</svg>`
// A brand mark from simple-icons (CC0): one path, filled in a tint that reads on light and dark.
export const mark = (fill: string, d: string) => svg(`<path fill="${fill}" d="${d}"/>`)

// Colour grades. Owner: head-design (first version by head-eng). The host reads this file through post.js.
// contrast 1 = off (up to 1.5) | saturation 1 = off | temp -1 cold .. 1 warm | tint -1 green .. 1 magenta
// lift / gamma / gain = [r, g, b], neutral is [0,0,0] / [1,1,1] / [1,1,1]
// shadows, highlights = the tints for split toning, split = how strong (0 = off) | vignette 0..1 | grain about .01 to .04 (more turns into blocks on YouTube)
// Optional per grade as well: exposure (1), bloom, threshold. A film's look(t) wins over all of them.
export const GRADES = {
  clean:    { contrast: 1.05, saturation: 1.06, temp: 0,    tint: 0,   lift: [0, 0, 0],         gamma: [1, 1, 1],         gain: [1, 1, 1],          shadows: '#808080', highlights: '#808080', split: 0,   vignette: .14, grain: .015 },
  sunny:    { contrast: 1.15, saturation: 1.09, temp: .03,  tint: 0,   lift: [0, 0, 0],         gamma: [1, 1, 1],         gain: [1.005, 1, 1],      shadows: '#1f5a9e', highlights: '#ffe6b8', split: .16, vignette: .16, grain: .015 },
  golden:   { contrast: 1.13, saturation: 1.11, temp: .16,  tint: .02, lift: [0, 0, .005],      gamma: [1.06, 1.04, 1.02], gain: [.99, .99, .98],    shadows: '#3a3488', highlights: '#ffb868', split: .28, vignette: .28, grain: .025 },
  gameshow: { contrast: 1.12, saturation: 1.13, temp: .01,  tint: 0,   lift: [0, 0, 0],         gamma: [1, 1, 1],         gain: [1, 1, 1],          shadows: '#8a2a4a', highlights: '#fff0c8', split: .12, vignette: .10, grain: .01 },
  neon:     { contrast: 1.12, saturation: 1.16, temp: -.06, tint: .03, lift: [0, .002, .014],   gamma: [1.06, 1.06, 1.09], gain: [.985, .985, .985], shadows: '#1c2c9a', highlights: '#ffa6ea', split: .20, vignette: .30, grain: .025 },
  case:     { contrast: 1.12, saturation: 1.05, temp: .07,  tint: 0,   lift: [0, .002, .006],   gamma: [1.07, 1.07, 1.06], gain: [.98, .975, .955],  shadows: '#0b3a4a', highlights: '#ffc68a', split: .34, vignette: .32, grain: .03 },
  cool:     { contrast: 1.12, saturation: .95,  temp: -.13, tint: 0,   lift: [0, .002, .006],   gamma: [1, 1, 1.01],      gain: [1, 1, 1],          shadows: '#24405a', highlights: '#e4eef5', split: .24, vignette: .22, grain: .02 },
};

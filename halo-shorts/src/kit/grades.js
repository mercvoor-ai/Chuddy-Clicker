// Colour grades. First version by head-eng; owner is head-design. The host reads this file through post.js.
// contrast 1 = off (up to 1.5) | saturation 1 = off | temp -1 cold .. 1 warm | tint -1 green .. 1 magenta
// lift / gamma / gain = [r, g, b], neutral is [0,0,0] / [1,1,1] / [1,1,1]
// shadows, highlights = the tints for split toning, split = how strong (0 = off) | vignette 0..1 | grain about .02 to .08
// Optional per grade as well: exposure (1), bloom, threshold. A film's look(t) wins over all of them.
export const GRADES = {
  clean:    { contrast: 1.03, saturation: 1.05, temp: 0,    tint: 0,   lift: [0, 0, 0],         gamma: [1, 1, 1],       gain: [1, 1, 1],          shadows: '#808080', highlights: '#808080', split: 0,   vignette: .18, grain: .03 },
  sunny:    { contrast: 1.10, saturation: 1.16, temp: .06,  tint: 0,   lift: [0, 0, 0],         gamma: [1, 1, 1],       gain: [1.02, 1.01, 1],    shadows: '#2a5f9e', highlights: '#ffdf9e', split: .22, vignette: .22, grain: .03 },
  golden:   { contrast: 1.08, saturation: 1.10, temp: .22,  tint: .03, lift: [0, 0, .004],      gamma: [1.02, 1, .97],  gain: [1.02, 1, .98],     shadows: '#3a3a7a', highlights: '#ffb35c', split: .34, vignette: .34, grain: .045 },
  gameshow: { contrast: 1.08, saturation: 1.20, temp: .02,  tint: 0,   lift: [0, 0, 0],         gamma: [1, 1, 1],       gain: [1.03, 1.03, 1.03], shadows: '#7a2a6a', highlights: '#fff0c0', split: .12, vignette: .14, grain: .015 },
  neon:     { contrast: 1.14, saturation: 1.22, temp: -.10, tint: .06, lift: [0, -.002, .012],  gamma: [1, 1, 1.02],    gain: [1, 1, 1.03],       shadows: '#1a2a8a', highlights: '#ff7ae0', split: .30, vignette: .40, grain: .05 },
  case:     { contrast: 1.16, saturation: .96,  temp: .08,  tint: 0,   lift: [-.004, 0, .004],  gamma: [1, 1, 1],       gain: [1.02, 1, .97],     shadows: '#0b3a4a', highlights: '#ffc68a', split: .42, vignette: .50, grain: .07 },
  cool:     { contrast: 1.06, saturation: .90,  temp: -.16, tint: 0,   lift: [0, .002, .006],   gamma: [1, 1, 1.01],    gain: [.99, 1, 1.02],     shadows: '#24405a', highlights: '#dfeaf2', split: .26, vignette: .30, grain: .045 },
};

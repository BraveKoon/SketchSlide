// Shape outlines as SVG path strings (same drawing on desktop canvas via Path2D and on iOS via react-native-svg).
export const SHAPES = [
  { id: 'rect', label: '네모' },
  { id: 'round', label: '둥근 네모' },
  { id: 'ellipse', label: '동그라미' },
  { id: 'triangle', label: '세모' },
  { id: 'arrow', label: '화살표' },
  { id: 'star', label: '별' },
  { id: 'line', label: '선' },
];

const f = (n) => Math.round(n * 100) / 100;

/** Path for a shape that fills a w×h box. `radius` only matters for 'round'. */
export function shapePath(shape, w, h, radius = 24) {
  switch (shape) {
    case 'round': {
      const r = f(Math.max(0, Math.min(radius, w / 2, h / 2)));
      return `M${r} 0H${f(w - r)}A${r} ${r} 0 0 1 ${f(w)} ${r}V${f(h - r)}A${r} ${r} 0 0 1 ${f(w - r)} ${f(h)}H${r}A${r} ${r} 0 0 1 0 ${f(h - r)}V${r}A${r} ${r} 0 0 1 ${r} 0Z`;
    }
    case 'ellipse': {
      const rx = w / 2, ry = h / 2;
      return `M0 ${f(ry)}A${f(rx)} ${f(ry)} 0 1 0 ${f(w)} ${f(ry)}A${f(rx)} ${f(ry)} 0 1 0 0 ${f(ry)}Z`;
    }
    case 'triangle':
      return `M${f(w / 2)} 0L${f(w)} ${f(h)}L0 ${f(h)}Z`;
    case 'arrow': { // right arrow block
      const shaft = h * 0.5, y0 = (h - shaft) / 2, head = Math.min(w * 0.45, h * 0.9);
      return `M0 ${f(y0)}H${f(w - head)}V0L${f(w)} ${f(h / 2)}L${f(w - head)} ${f(h)}V${f(y0 + shaft)}H0Z`;
    }
    case 'star': {
      const cx = w / 2, cy = h / 2, pts = [];
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5, k = i % 2 ? 0.4 : 1;
        pts.push(`${f(cx + Math.cos(a) * (w / 2) * k)} ${f(cy + Math.sin(a) * (h / 2) * k)}`);
      }
      return `M${pts.join('L')}Z`;
    }
    case 'line':
      return `M0 ${f(h / 2)}H${f(w)}`;
    case 'rect':
    default:
      return `M0 0H${f(w)}V${f(h)}H0Z`;
  }
}

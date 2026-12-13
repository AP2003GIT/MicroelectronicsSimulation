export const diagramWidth = 560;
export const diagramHeight = 230;
export const tone = {
  wire: '#8791b4', grid: '#332544', ink: '#eadff6', purple: '#cc97ef', blue: '#8bc8fc',
  pink: '#efa4c9', green: '#a7efd3', amber: '#f7c18a', silicon: '#526daf', metal: '#b0bbce',
};

export type XY = readonly [number, number];
export const fraction = (value: number) => Math.max(0, Math.min(1, value));

export class Diagram {
  constructor(readonly ctx: CanvasRenderingContext2D) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }

  box(x: number, y: number, width: number, height: number, fill: string, radius = 0) {
    if (width <= 0 || height <= 0) return;
    this.ctx.fillStyle = fill;
    this.ctx.beginPath();
    this.ctx.roundRect(x, y, width, height, radius);
    this.ctx.fill();
  }

  path(points: readonly XY[], color: string, width = 2, fill?: string, dash: number[] = []) {
    if (points.length < 2) return;
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (const point of points.slice(1)) ctx.lineTo(...point);
    if (fill) {
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  circle(x: number, y: number, radius: number, color: string, outline = false) {
    this.ctx.beginPath();
    this.ctx.arc(x, y, radius, 0, Math.PI * 2);
    if (outline) {
      this.ctx.strokeStyle = color;
      this.ctx.lineWidth = 2;
      this.ctx.stroke();
    } else {
      this.ctx.fillStyle = color;
      this.ctx.fill();
    }
  }

  arrow(from: XY, to: XY, color: string, width = 2) {
    const angle = Math.atan2(to[1] - from[1], to[0] - from[0]);
    const wing = (offset: number): XY =>
      [to[0] - 9 * Math.cos(angle + offset), to[1] - 9 * Math.sin(angle + offset)];
    this.path([from, to], color, width);
    this.path([wing(-0.48), to, wing(0.48)], color, width);
  }

  label(value: string, x: number, y: number, color = tone.ink) {
    this.ctx.font = '600 14px "Segoe UI", sans-serif';
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillStyle = color;
    this.ctx.fillText(value, x, y);
  }

  particles(from: XY, to: XY, color: string, strength: number, phase: number) {
    const intensity = fraction(strength);
    const count = Math.ceil(13 * intensity);
    for (let index = 0; index < count; index++) {
      const position = ((phase + index / count) % 1 + 1) % 1;
      this.circle(from[0] + (to[0] - from[0]) * position, from[1] + (to[1] - from[1]) * position,
        2.5 + intensity, color);
    }
  }
}

export function spectralColor(wavelength: number, opacity = 1) {
  const hue = wavelength > 700 ? 328 : 255 * (700 - Math.max(395, wavelength)) / 305;
  return `hsl(${hue} 90% 70% / ${opacity})`;
}

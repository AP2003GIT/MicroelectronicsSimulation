export function captureModel(pane: HTMLElement): HTMLCanvasElement | undefined {
  const canvas = pane.querySelector<HTMLCanvasElement>('canvas[role="img"]');
  if (canvas?.clientWidth && canvas.clientHeight) {
    // WebGL clears its drawing buffer after composition. Render into it in this frame.
    if (canvas.closest('device-model-3d') && canvas.dispatchEvent(new Event('capturemodel', { cancelable: true }))) return;
    const copy = document.createElement('canvas');
    copy.width = canvas.width;
    copy.height = canvas.height;
    copy.getContext('2d')!.drawImage(canvas, 0, 0);
    return copy;
  }

  const stage = pane.querySelector<HTMLElement>('.device-stage[role="img"]');
  if (!stage?.clientWidth) return;
  return drawCrossSection(stage);
}

function drawCrossSection(stage: HTMLElement): HTMLCanvasElement {
  const bounds = stage.getBoundingClientRect();
  const image = document.createElement('canvas');
  image.width = Math.ceil(bounds.width * 2);
  image.height = Math.ceil(bounds.height * 2);
  const ctx = image.getContext('2d')!;
  ctx.scale(2, 2);

  const elements = [stage, ...Array.from(stage.querySelectorAll<HTMLElement>('*'))].map(element => {
    const r = element.getBoundingClientRect();
    return { element, x: r.x - bounds.x, y: r.y - bounds.y, width: r.width, height: r.height, style: getComputedStyle(element) };
  });

  for (const { x, y, width, height, style } of elements) {
    const polygon = /^polygon\((.+)\)$/.exec(style.clipPath);
    ctx.fillStyle = style.backgroundColor;
    if (polygon) {
      ctx.beginPath();
      polygon[1].split(',').forEach((vertex, index) => {
        const [px, py] = vertex.trim().split(/\s+/).map(Number.parseFloat);
        const vx = x + px * width / 100;
        const vy = y + py * height / 100;
        if (index === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      });
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillRect(x, y, width, height);
    }
    for (const [side, offsetX, offsetY, length] of [
      ['left', x, y, height], ['right', x + width, y, height],
      ['top', x, y, width], ['bottom', x, y + height, width],
    ] as const) {
      const weight = Number.parseFloat(style.getPropertyValue(`border-${side}-width`));
      if (!weight) continue;
      const vertical = side === 'left' || side === 'right';
      ctx.strokeStyle = style.getPropertyValue(`border-${side}-color`);
      ctx.lineWidth = weight;
      ctx.setLineDash(style.getPropertyValue(`border-${side}-style`) === 'dashed' ? [3, 3] : []);
      ctx.beginPath();
      ctx.moveTo(offsetX, offsetY);
      ctx.lineTo(offsetX + (vertical ? 0 : length), offsetY + (vertical ? length : 0));
      ctx.stroke();
    }
  }

  for (const { element, style } of elements) {
    for (const node of Array.from(element.childNodes)) {
      if (!(node instanceof Text) || !node.data.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const rect = range.getBoundingClientRect();
      if (!rect.width) continue;
      ctx.fillStyle = style.color;
      ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      ctx.textBaseline = 'middle';
      ctx.fillText(node.data.trim(), rect.left - bounds.left, rect.top - bounds.top + rect.height / 2, rect.width);
    }
  }
  return image;
}

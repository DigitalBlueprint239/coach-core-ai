import { CanvasTexture } from 'three';
import { shirtPositions } from './uniform';

// The cut corners, bridge width and counters share a 60 × 100 block grid.
// Drawing an original alphabet keeps the jersey art consistent offline.
const glyphs = [
  'M12 0H48L60 12V88L48 100H12L0 88V12Z M20 17V83H40V17Z',
  'M9 13L28 0H43V83H56V100H6V83H22V24L9 31Z',
  'M0 12L12 0H48L60 12V42L20 73V82H41V73H60V100H0V64L40 32V18H20V31H0Z',
  'M0 12L12 0H48L60 12V41L51 50L60 59V88L48 100H12L0 88V72H20V82H40V59H16V41H40V18H20V28H0Z',
  'M0 54L24 0H53V57H60V74H53V100H34V74H0Z M16 57H34V18Z',
  'M0 0H60V18H20V38H48L60 50V88L48 100H12L0 88V73H20V82H40V56H0Z',
  'M0 12L12 0H48L60 12V27H40V17H20V40H48L60 52V88L48 100H12L0 88Z M20 57V83H40V57Z',
  'M0 0H60V20L31 100H10L40 18H19V32H0Z',
  'M12 0H48L60 12V41L51 50L60 59V88L48 100H12L0 88V59L9 50L0 41V12Z M20 17V41H40V17Z M20 59V83H40V59Z',
  'M0 12L12 0H48L60 12V88L48 100H12L0 88V73H20V83H40V60H12L0 48Z M20 17V43H40V17Z',
];

export function jerseyAtlas() {
  const surface = document.createElement('canvas');
  surface.width = 2048;
  surface.height = 1024;
  const ctx = surface.getContext('2d');
  if (!ctx) throw new Error('Cannot draw jersey artwork');
  ctx.fillStyle = '#000';
  ctx.fillRect(0,0,surface.width,surface.height);
  const digits = glyphs.map(path => new Path2D(path));
  // Coverage, gold thread and the outside keyline share a single atlas.
  // Masks are disjoint, so filtered edges still sum to a valid coverage.
  shirtPositions.forEach(([role, number], cell) => {
    ctx.save();
    ctx.translate((cell%8)*256, Math.floor(cell/8)*256);
    ctx.fillStyle = '#f00';
    ctx.font = '900 26px Arial, sans-serif';
    ctx.textAlign = 'center';
    const label = role.split('-')[0];
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0f0';
    ctx.lineWidth = 2.4;
    ctx.strokeText(label,128,42);
    ctx.fillText(label,128,42);
    for (const [index, char] of String(number).split('').entries()) {
      ctx.save();
      ctx.translate(index ? 137 : 29,59);
      ctx.scale(1.5,1.62);
      const path = digits[Number(char)];
      ctx.lineJoin = 'bevel';
      ctx.strokeStyle = '#00f';
      ctx.lineWidth = 9;
      ctx.stroke(path);
      ctx.strokeStyle = '#0f0';
      ctx.lineWidth = 6.5;
      ctx.stroke(path);
      ctx.strokeStyle = '#00f';
      ctx.lineWidth = 1.8;
      ctx.stroke(path);
      ctx.fill(path,'evenodd');
      // One sub-pixel dashed pass reads as individual stitches up close
      // and filters to a narrow edging at the sideline camera.
      ctx.setLineDash([.7,1.4]);
      ctx.strokeStyle = 'rgba(0,255,0,.42)';
      ctx.lineWidth = .72;
      ctx.stroke(path);
      ctx.restore();
    }
    ctx.restore();
  });
  const texture = new CanvasTexture(surface);
  texture.flipY = false;
  texture.anisotropy = 4;
  texture.name = 'Practice numbers and position plates';
  return texture;
}

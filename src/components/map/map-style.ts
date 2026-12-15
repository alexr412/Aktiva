import type { StyleSpecification } from 'maplibre-gl';

export const DEFAULT_MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';

/** Local, high-density map sprite shared by place and activity clusters. */
export function createClusterStackImage(): ImageData | null {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 40;
  const context = canvas.getContext('2d');
  if (!context) return null;

  context.scale(2, 2);
  context.lineWidth = 1.65;
  context.lineJoin = 'round';
  context.lineCap = 'round';
  context.strokeStyle = '#ffffff';
  context.beginPath();
  context.moveTo(10, 4);
  context.lineTo(17, 7.7);
  context.lineTo(10, 11.4);
  context.lineTo(3, 7.7);
  context.closePath();
  context.moveTo(3, 12);
  context.lineTo(10, 15.7);
  context.lineTo(17, 12);
  context.stroke();
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

function guardRoadRefLength(expression: unknown): unknown {
  if (!Array.isArray(expression)) return expression;
  const [operator, value, limit] = expression;
  if (operator === '<=' && Array.isArray(value) && value.length === 2
    && value[0] === 'get' && value[1] === 'ref_length' && typeof limit === 'number') {
    // Missing or malformed lengths must not be evaluated as numbers or display a shield.
    return ['<=', ['number', value, limit + 1], limit];
  }
  return expression.map(guardRoadRefLength);
}

/** Repair the provider's optional shield filters before MapLibre parses any tiles. */
export function prepareMapStyle(style: StyleSpecification): StyleSpecification {
  return {
    ...style,
    layers: style.layers.map(layer => {
      if (layer.type !== 'symbol' || !/shield/i.test(layer.id) || !layer.filter) return layer;
      return { ...layer, filter: guardRoadRefLength(layer.filter) as typeof layer.filter };
    }),
  };
}

import type { StyleSpecification } from 'maplibre-gl';

export const DEFAULT_MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';

/** Use a font stack already requested by the basemap's own labels. */
export function getClusterLabelFontStack(style: StyleSpecification): string[] {
  for (const layer of style.layers) {
    if (layer.type !== 'symbol') continue;
    const fonts = layer.layout?.['text-font'];
    if (Array.isArray(fonts) && fonts.every(font => typeof font === 'string')
      && /regular|book|roman/i.test(fonts[0])) {
      return [...fonts] as string[];
    }
  }
  return ['Noto Sans Regular'];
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

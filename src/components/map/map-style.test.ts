import assert from 'node:assert/strict';
import test from 'node:test';
import { createExpression } from '@maplibre/maplibre-gl-style-spec';
import type { StyleSpecification, SymbolLayerSpecification } from 'maplibre-gl';
import { getClusterLabelFontStack, prepareMapStyle } from './map-style';

function fixture(): StyleSpecification {
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {},
    layers: [
      { id: 'water-name', type: 'symbol', source: 'basemap', layout: { 'text-font': ['Noto Sans Italic'] } },
      { id: 'road-name', type: 'symbol', source: 'basemap', layout: { 'text-font': ['Noto Sans Regular'] } },
      {
        id: 'highway-shield-non-us', type: 'symbol', source: 'basemap',
        filter: ['all', ['<=', ['get', 'ref_length'], 6], ['!=', ['get', 'network'], 'us-interstate']],
      },
      { id: 'poi', type: 'symbol', source: 'basemap', filter: ['<=', ['get', 'ref_length'], 6] },
    ],
  };
}

test('cluster counts use the basemap font stack instead of an unavailable combined font', () => {
  assert.deepEqual(getClusterLabelFontStack(fixture()), ['Noto Sans Regular']);
  const customStyle = fixture();
  (customStyle.layers[1] as SymbolLayerSpecification).layout!['text-font'] = ['Other Regular'];
  assert.deepEqual(getClusterLabelFontStack(customStyle), ['Other Regular']);
  assert.deepEqual(getClusterLabelFontStack({ version: 8, sources: {}, layers: [] }), ['Noto Sans Regular']);
});

test('provider style is not mutated and unrelated filters are preserved', () => {
  const original = fixture();
  const snapshot = structuredClone(original);
  const prepared = prepareMapStyle(original);
  assert.deepEqual(original, snapshot);
  assert.equal(prepared.layers[0], original.layers[0]);
  assert.equal(prepared.layers[3], original.layers[3]);
  assert.equal(prepared.glyphs, original.glyphs);
  assert.deepEqual(prepareMapStyle(prepared), prepared);
});

test('MapLibre evaluates missing or malformed road lengths without runtime warnings', () => {
  const shield = prepareMapStyle(fixture()).layers[2] as SymbolLayerSpecification;
  const compiled = createExpression(shield.filter!, 'filter');
  assert.equal(compiled.result, 'success');
  if (compiled.result !== 'success') return;
  for (const properties of [{}, { ref_length: null }, { ref_length: '3' }, { ref_length: {} }]) {
    assert.equal(compiled.value.evaluateWithoutErrorHandling({ zoom: 13 }, { type: 'LineString', properties }), false);
  }
  for (const [ref_length, expected] of [[1, true], [6, true], [7, false]] as const) {
    assert.equal(compiled.value.evaluateWithoutErrorHandling({ zoom: 13 }, { type: 'LineString', properties: { ref_length } }), expected);
  }
  assert.equal(compiled.value.evaluateWithoutErrorHandling({ zoom: 13 }, { type: 'LineString', properties: { ref_length: 3, network: 'us-interstate' } }), false);
});

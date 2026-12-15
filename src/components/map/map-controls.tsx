'use client';

import React from 'react';
import { Button } from '@/components/ui/button';
import { Plus, Minus, LocateFixed, MapPin } from 'lucide-react';
import { MapLayerToggle, type SpotCategoryFilter } from './map-layer-toggle';
import type { MapLayerVisibility } from './map-types';
import { cn } from '@/lib/utils';

interface MapControlsProps {
  layers: MapLayerVisibility;
  onToggleLayer: (layerKey: keyof MapLayerVisibility) => void;
  selectedSpotCategory?: SpotCategoryFilter;
  onSelectSpotCategory?: (cat: SpotCategoryFilter) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onRecenter: () => void;
  onRecenterDestination?: () => void;
  language?: 'de' | 'en';
  hasDeviceLocation: boolean;
  hasSearchLocation: boolean;
  hasRadarAccess: boolean;
  className?: string;
}

export function MapControls({
  layers,
  onToggleLayer,
  selectedSpotCategory,
  onSelectSpotCategory,
  onZoomIn,
  onZoomOut,
  onRecenter,
  onRecenterDestination,
  language = 'de',
  hasDeviceLocation,
  hasSearchLocation,
  hasRadarAccess,
  className,
}: MapControlsProps) {
  const useLocationIcon = hasDeviceLocation || !hasSearchLocation;
  const recenterLabel = hasDeviceLocation
    ? (language === 'de' ? 'Meinen Standort anzeigen' : 'Show my location')
    : hasSearchLocation
      ? (language === 'de' ? 'Auf Suchgebiet zentrieren' : 'Center on search area')
      : (language === 'de' ? 'Standort auswählen' : 'Choose location');
  const destinationLabel = language === 'de' ? 'Auf Zielort zentrieren' : 'Center on destination';
  const recenterClassName = 'h-10 w-10 rounded-full bg-white/90 dark:bg-neutral-900/90 backdrop-blur-md shadow-lg border border-slate-200/80 dark:border-neutral-800 text-slate-700 dark:text-neutral-200 hover:bg-white dark:hover:bg-neutral-800 transition-transform active:scale-95';

  return (
    <div className={cn('absolute inset-0 pointer-events-none z-20 flex flex-col justify-between p-4', className)}>
      {/* Top Controls: Layer Visibility Toggles & Spot Category Filters */}
      <div className="flex justify-center pointer-events-auto">
        <MapLayerToggle
          layers={layers}
          onToggleLayer={onToggleLayer}
          selectedSpotCategory={selectedSpotCategory}
          onSelectSpotCategory={onSelectSpotCategory}
          language={language}
          hasRadarAccess={hasRadarAccess}
        />
      </div>

      {/* Right Controls: Zoom & Location Recenter */}
      <div className="flex flex-col items-end gap-2 pointer-events-auto self-end mt-auto mb-bottom-nav-safe lg:mb-20">
        {/* Recenter button */}
        <Button
          type="button"
          variant="secondary"
          size="icon"
          onClick={onRecenter}
          aria-label={recenterLabel}
          title={recenterLabel}
          className={recenterClassName}
        >
          {useLocationIcon
            ? <LocateFixed className={cn('h-4 w-4', hasDeviceLocation && 'text-blue-600 dark:text-blue-400')} aria-hidden="true" />
            : <MapPin className="h-4 w-4" aria-hidden="true" />}
        </Button>
        {onRecenterDestination && (
          <Button type="button" variant="secondary" size="icon" onClick={onRecenterDestination}
            aria-label={destinationLabel} title={destinationLabel} className={recenterClassName}>
            <MapPin className="h-4 w-4" aria-hidden="true" />
          </Button>
        )}

        {/* Zoom controls cluster */}
        <div className="flex flex-col rounded-2xl bg-white/90 dark:bg-neutral-900/90 backdrop-blur-md shadow-lg border border-slate-200/80 dark:border-neutral-800 overflow-hidden">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onZoomIn}
            aria-label={language === 'de' ? 'Karte vergrößern' : 'Zoom in'}
            className="h-10 w-10 rounded-none text-slate-700 dark:text-neutral-200 hover:bg-slate-100 dark:hover:bg-neutral-800 border-b border-slate-100 dark:border-neutral-800"
          >
            <Plus className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onZoomOut}
            aria-label={language === 'de' ? 'Karte verkleinern' : 'Zoom out'}
            className="h-10 w-10 rounded-none text-slate-700 dark:text-neutral-200 hover:bg-slate-100 dark:hover:bg-neutral-800"
          >
            <Minus className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}

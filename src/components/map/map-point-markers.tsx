import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronRight, X } from 'lucide-react';
import { Marker, type Map as MapLibreMap } from 'maplibre-gl';
import { Dialog, DialogClose, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { getPrimaryIconData } from '@/lib/tag-config';
import { cn } from '@/lib/utils';
import type { MapMarkerItem, SelectedMapEntity } from './map-types';

const OVERLAP_DISTANCE = 24;

function MarkerBadge({
  item,
  language,
  selected = false,
}: {
  item: MapMarkerItem;
  language: 'de' | 'en';
  selected?: boolean;
}) {
  const isActivity = item.type === 'activity';
  const Icon = isActivity ? Calendar : getPrimaryIconData(item.rawItem, language).icon;

  return (
    <span
      aria-hidden="true"
      className={cn(
        'grid size-8 shrink-0 place-items-center rounded-[10px] border-2 border-white text-white shadow-[0_1px_4px_#0f172a4d]',
        isActivity ? 'bg-violet-700' : 'bg-[#14564b]',
        selected && 'ring-2 ring-slate-900 ring-offset-1',
      )}
    >
      <Icon className="size-[17px] object-contain" />
    </span>
  );
}

function PointMarker({
  map,
  item,
  label,
  language,
  selected,
  onChoose,
}: {
  map: MapLibreMap;
  item: MapMarkerItem;
  label: string;
  language: 'de' | 'en';
  selected: boolean;
  onChoose: (item: MapMarkerItem, button: HTMLButtonElement) => void;
}) {
  const [element] = useState(() => document.createElement('div'));
  const { lat, lon } = item;

  useEffect(() => {
    const marker = new Marker({ element }).setLngLat([lon, lat]).addTo(map);
    return () => { marker.remove(); };
  }, [element, lat, lon, map]);

  useEffect(() => {
    element.style.zIndex = selected ? '2' : item.type === 'activity' ? '1' : '';
  }, [element, item.type, selected]);

  return createPortal(
    <button
      type="button"
      className="grid size-10 cursor-pointer place-items-center rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-slate-900"
      aria-label={label}
      aria-pressed={selected}
      title={label}
      onClick={(event) => {
        event.stopPropagation();
        onChoose(item, event.currentTarget);
      }}
    >
      <MarkerBadge item={item} language={language} selected={selected} />
    </button>,
    element,
  );
}

export function MapPointMarkers({
  map,
  items,
  language,
  selectedEntity,
  onChoose,
}: {
  map: MapLibreMap;
  items: MapMarkerItem[];
  language: 'de' | 'en';
  selectedEntity: SelectedMapEntity;
  onChoose: (item: MapMarkerItem) => void;
}) {
  const [overlappingKeys, setOverlappingKeys] = useState<string[]>([]);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const byKey = useMemo(() => new Map(items.map(item => [`${item.type}:${item.id}`, item])), [items]);
  const overlappingItems = overlappingKeys.flatMap((key) => {
    const item = byKey.get(key);
    return item ? [item] : [];
  });
  const isDe = language === 'de';

  function getLabel(item: MapMarkerItem) {
    const category = item.type === 'place' ? getPrimaryIconData(item.rawItem, language).label : (isDe ? 'Aktivität' : 'Activity');
    return `${item.title} · ${category}`;
  }

  function chooseMarker(item: MapMarkerItem, button: HTMLButtonElement) {
    const center = map.project([item.lon, item.lat]);
    const choices = [...byKey].filter(([, candidate]) => (
      map.project([candidate.lon, candidate.lat]).dist(center) < OVERLAP_DISTANCE
    ));

    if (choices.length > 1) {
      triggerRef.current = button;
      setOverlappingKeys(choices.map(([key]) => key));
      return;
    }

    onChoose(item);
  }

  return (
    <>
      {[...byKey].map(([key, item]) => (
        <PointMarker
          key={key}
          map={map}
          item={item}
          label={getLabel(item)}
          language={language}
          selected={selectedEntity?.type === item.type && selectedEntity.id === item.id}
          onChoose={chooseMarker}
        />
      ))}
      <Dialog open={overlappingItems.length > 0} onOpenChange={(open) => { if (!open) setOverlappingKeys([]); }}>
        <DialogContent
          aria-describedby={undefined}
          hideCloseButton
          className="max-w-sm gap-4 rounded-2xl p-4 sm:p-5"
          overlayClassName="bg-black/40"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            triggerRef.current?.focus();
          }}
        >
          <div className="flex items-center justify-between gap-3">
            <DialogTitle className="text-base">{isDe ? 'An dieser Stelle' : 'At this location'}</DialogTitle>
            <DialogClose aria-label={isDe ? 'Schließen' : 'Close'} className="grid size-10 shrink-0 place-items-center rounded-xl hover:bg-accent">
              <X className="size-4" aria-hidden="true" />
            </DialogClose>
          </div>
          <ul className="max-h-[55dvh] space-y-1 overflow-y-auto p-0.5">
            {overlappingItems.map((item) => (
              <li key={`${item.type}:${item.id}`}>
                <button
                  type="button"
                  aria-label={getLabel(item)}
                  className="flex min-h-11 w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                  onClick={() => {
                    setOverlappingKeys([]);
                    onChoose(item);
                  }}
                >
                  <MarkerBadge item={item} language={language} />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{item.title}</span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}

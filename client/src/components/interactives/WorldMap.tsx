import { useEffect, useMemo, useState } from "react";
import { geoCentroid, geoNaturalEarth1, geoPath, type GeoPermissibleObjects } from "d3-geo";
import type { FeatureCollection, Geometry } from "geojson";
import type { MapWidget } from "@shared/interactives";
import { fmt, Frame, useWidth } from "./parts";

// A real map from Natural Earth (1:110m), via world-atlas. The writer only names countries and
// gives coordinates; the shapes and positions are the map data's. Loaded on first use.

type Countries = FeatureCollection<Geometry, { name: string }>;
let atlas: Promise<Countries> | undefined;
function loadAtlas(): Promise<Countries> {
  atlas ??= Promise.all([import("topojson-client"), import("world-atlas/countries-110m.json")]).then(([topo, world]) => {
    const data = (world as any).default ?? world;
    return topo.feature(data, data.objects.countries) as unknown as Countries;
  });
  return atlas;
}

export default function WorldMapWidget({ spec }: { spec: MapWidget }) {
  const [countries, setCountries] = useState<Countries | null>(null);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [ref, width] = useWidth<HTMLDivElement>();
  useEffect(() => {
    loadAtlas().then(setCountries, () => setFailed(true));
  }, []);

  const named = useMemo(() => new Set(spec.countries.map((c) => c.name)), [spec]);
  const height = Math.round(Math.min(420, Math.max(220, width * 0.6)));
  const { path, project } = useMemo(() => {
    if (!countries || !width) return { path: null, project: null };
    // Fit the view to what the lesson names, with room around it; the whole world if it names a lot.
    const focus: GeoPermissibleObjects = {
      type: "FeatureCollection",
      features: [
        ...countries.features.filter((f) => named.has(f.properties.name)),
        ...spec.places.map((p) => ({ type: "Feature" as const, properties: {}, geometry: { type: "Point" as const, coordinates: [p.lon, p.lat] } })),
      ],
    } as any;
    const projection = geoNaturalEarth1();
    projection.fitExtent([[24, 24], [width - 24, height - 24]], focus);
    // One place, or a small country, would zoom in too far: keep at least a region in view,
    // centred on what the lesson names.
    const maxScale = width * 1.6;
    if (!Number.isFinite(projection.scale()) || projection.scale() > maxScale) {
      const [lon, lat] = geoCentroid(focus as any);
      projection.rotate([-lon, 0]).center([0, lat]).scale(maxScale).translate([width / 2, height / 2]);
    }
    return { path: geoPath(projection), project: projection };
  }, [countries, width, height, named, spec]);

  const notes = [
    ...spec.countries.map((c) => ({ key: `c:${c.name}`, name: c.name, note: c.note })),
    ...spec.places.map((p) => ({
      key: `p:${p.name}`,
      name: p.name,
      note: [p.note, `${fmt(Math.abs(p.lat), 2)}°${p.lat >= 0 ? "N" : "S"}, ${fmt(Math.abs(p.lon), 2)}°${p.lon >= 0 ? "E" : "W"}`].filter(Boolean).join(". "),
    })),
  ];
  const current = notes.find((n) => n.key === selected) ?? null;

  return (
    <Frame title={spec.title} prompt={spec.prompt} note="Today's borders, from Natural Earth (public domain), simplified at this scale." testId="interactive-map">
      <div ref={ref} className="relative bg-muted/40 border border-border overflow-hidden" style={{ height }}>
        {failed && <p className="p-4 text-sm text-muted-foreground">The map couldn't load. The places are listed below.</p>}
        {path && project && countries && (
          <svg width={width} height={height} className="block text-foreground" role="img" aria-label={`Map showing ${notes.map((n) => n.name).join(", ")}`}>
            {countries.features.map((f, i) => {
              const on = named.has(f.properties.name);
              const key = `c:${f.properties.name}`;
              return (
                <path
                  key={i}
                  d={path(f) ?? undefined}
                  onClick={on ? () => setSelected(key) : undefined}
                  className={on ? `cursor-pointer ${selected === key ? "fill-foreground" : "fill-foreground/70 hover:fill-foreground/85"}` : "fill-card"}
                  stroke="currentColor"
                  strokeOpacity={on ? 0.9 : 0.25}
                  strokeWidth={0.6}
                />
              );
            })}
            {spec.places.map((p) => {
              const xy = project([p.lon, p.lat]);
              if (!xy) return null;
              const key = `p:${p.name}`;
              return (
                <g key={key} className="cursor-pointer" onClick={() => setSelected(key)}>
                  <rect x={xy[0] - 5} y={xy[1] - 5} width={10} height={10} className={selected === key ? "fill-foreground" : "fill-card"} stroke="currentColor" strokeWidth={2} />
                  <text x={xy[0] + 9} y={xy[1] + 4} className="fill-foreground text-[12px] font-medium" paintOrder="stroke" stroke="var(--color-card)" strokeWidth={3}>
                    {p.name}
                  </text>
                </g>
              );
            })}
          </svg>
        )}
      </div>
      <ul className="mt-3 flex flex-wrap gap-2" aria-label="On this map">
        {notes.map((n) => (
          <li key={n.key}>
            <button
              type="button"
              onClick={() => setSelected(n.key === selected ? null : n.key)}
              aria-pressed={n.key === selected}
              className={`px-2.5 py-1 text-xs font-medium border transition-colors ${n.key === selected ? "bg-foreground text-background border-foreground" : "border-border hover:bg-muted"}`}
            >
              {n.name}
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-3 min-h-5 text-sm leading-relaxed" aria-live="polite">
        {current ? (
          <>
            <span className="font-medium">{current.name}</span>
            {current.note && <span className="text-muted-foreground">: {current.note}</span>}
          </>
        ) : (
          <span className="text-muted-foreground">Choose a place to read about it.</span>
        )}
      </p>
    </Frame>
  );
}

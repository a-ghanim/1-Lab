import type { ReactNode } from "react";

// Cut-paper palette for the landing page. Flat fields and shapes, laid on the app's paper and ink.
export const PAPER = {
  sheet: "#f7f4ec",
  ink: "#1d1d1b",
  vermilion: "#ff5b2e",
  cobalt: "#2f6bff",
  marigold: "#ffd23f",
} as const;

const { sheet, ink, vermilion, cobalt, marigold } = PAPER;

/** A soft lift so each paper piece reads as laid on top, not printed flat. */
function PaperDefs({ id }: { id: string }) {
  return (
    <defs>
      <filter id={`lift-${id}`} x="-20%" y="-20%" width="140%" height="140%">
        <feDropShadow dx="0" dy="3" stdDeviation="2.5" floodColor="#000" floodOpacity="0.22" />
      </filter>
    </defs>
  );
}

function Frame({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <svg viewBox="0 0 400 400" role="img" aria-label={label} className="w-full h-full">
      <PaperDefs id={id} />
      <g filter={`url(#lift-${id})`}>{children}</g>
    </svg>
  );
}

export function CraneCollage() {
  return (
    <Frame id="crane" label="Cut-paper origami crane">
      <g transform="rotate(-4 200 210)">
        {/* wings */}
        <polygon points="200,196 140,240 92,92" fill={marigold} />
        <polygon points="200,196 262,240 322,104" fill={vermilion} />
        {/* body */}
        <polygon points="140,240 200,196 262,240 200,276" fill={sheet} />
        <line x1="200" y1="196" x2="200" y2="276" stroke={ink} strokeWidth="2" opacity="0.2" />
        {/* neck, head and tail */}
        <polygon points="140,238 172,248 92,140 76,146" fill={sheet} />
        <polygon points="76,146 92,140 50,174" fill={ink} />
        <polygon points="240,232 262,252 346,166 336,160" fill={sheet} />
      </g>
      {/* a square of unfolded paper waiting below */}
      <rect x="236" y="300" width="64" height="64" transform="rotate(12 268 332)" fill={marigold} />
    </Frame>
  );
}

export function ElephantCollage() {
  return (
    <Frame id="elephant" label="Cut-paper elephant">
      <g transform="rotate(2 200 220)">
        {/* legs */}
        {[132, 176, 240, 284].map((x) => (
          <rect key={x} x={x} y="262" width="32" height="76" fill={cobalt} />
        ))}
        {/* tail */}
        <path d="M318,214 C342,226 344,252 334,268" stroke={ink} strokeWidth="5" fill="none" strokeLinecap="round" />
        {/* body */}
        <ellipse cx="226" cy="226" rx="104" ry="70" fill={cobalt} />
        {/* head + trunk */}
        <circle cx="124" cy="190" r="58" fill={cobalt} />
        <path d="M86,214 C58,256 66,300 98,306" stroke={cobalt} strokeWidth="28" fill="none" strokeLinecap="round" />
        {/* ear */}
        <path d="M150,138 C214,140 220,236 160,244 C140,226 136,170 150,138 Z" fill={vermilion} />
        {/* tusk and eye */}
        <path d="M96,226 C92,250 104,262 122,262" stroke={sheet} strokeWidth="8" fill="none" strokeLinecap="round" />
        <circle cx="104" cy="178" r="6" fill={ink} />
      </g>
      {/* a paper moon */}
      <circle cx="332" cy="86" r="26" fill={sheet} />
    </Frame>
  );
}

export function MusicCollage() {
  return (
    <Frame id="music" label="Cut-paper musical staff with notes">
      <g transform="rotate(-4 200 200)">
        {[140, 166, 192, 218, 244].map((y) => (
          <rect key={y} x="36" y={y} width="328" height="5" fill={sheet} />
        ))}
        {/* beamed pair */}
        <ellipse cx="146" cy="262" rx="24" ry="17" transform="rotate(-22 146 262)" fill={ink} />
        <ellipse cx="246" cy="236" rx="24" ry="17" transform="rotate(-22 246 236)" fill={ink} />
        <rect x="163" y="128" width="8" height="132" fill={ink} />
        <rect x="263" y="102" width="8" height="132" fill={ink} />
        <polygon points="163,128 271,102 271,124 163,150" fill={ink} />
        {/* a marigold whole note */}
        <ellipse cx="320" cy="296" rx="28" ry="19" transform="rotate(-18 320 296)" fill={marigold} />
        <ellipse cx="320" cy="296" rx="12" ry="9" transform="rotate(40 320 296)" fill={vermilion} />
      </g>
    </Frame>
  );
}

export function BlackHoleCollage() {
  return (
    <Frame id="blackhole" label="Cut-paper black hole with a glowing ring">
      {[
        [64, 70, 4],
        [330, 64, 3],
        [92, 322, 3],
        [340, 300, 5],
        [300, 150, 2.5],
        [60, 190, 2.5],
      ].map(([cx, cy, r]) => (
        <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} fill={sheet} />
      ))}
      <path d="M318,96 l6,14 l14,6 l-14,6 l-6,14 l-6,-14 l-14,-6 l14,-6 Z" fill={marigold} />
      <g transform="rotate(-14 200 210)">
        <ellipse cx="200" cy="210" rx="160" ry="44" fill="none" stroke={marigold} strokeWidth="18" />
        <ellipse cx="200" cy="210" rx="124" ry="30" fill="none" stroke={vermilion} strokeWidth="7" />
        <circle cx="200" cy="200" r="66" fill="#0a0a09" stroke={sheet} strokeWidth="4" />
        {/* the near side of the disc crosses in front of the hole */}
        <path d="M40,210 A160,44 0 0 0 360,210" fill="none" stroke={marigold} strokeWidth="18" />
        <path d="M76,210 A124,30 0 0 0 324,210" fill="none" stroke={vermilion} strokeWidth="7" />
      </g>
    </Frame>
  );
}

function Antibody({ x, y, angle }: { x: number; y: number; angle: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${angle})`}>
      <path d="M0,40 V0 M0,0 L-24,-30 M0,0 L24,-30" stroke={cobalt} strokeWidth="13" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}

export function VaccineCollage() {
  const spikes = Array.from({ length: 10 }, (_, i) => (i / 10) * Math.PI * 2);
  return (
    <Frame id="vaccine" label="Cut-paper virus surrounded by antibodies">
      <g>
        {spikes.map((a) => (
          <g key={a}>
            <line
              x1={160 + Math.cos(a) * 58}
              y1={176 + Math.sin(a) * 58}
              x2={160 + Math.cos(a) * 84}
              y2={176 + Math.sin(a) * 84}
              stroke={vermilion}
              strokeWidth="6"
            />
            <circle cx={160 + Math.cos(a) * 88} cy={176 + Math.sin(a) * 88} r="10" fill={vermilion} />
          </g>
        ))}
        <circle cx="160" cy="176" r="64" fill={vermilion} />
        <circle cx="140" cy="160" r="12" fill={sheet} />
        <circle cx="182" cy="196" r="8" fill={sheet} />
        <circle cx="168" cy="146" r="5" fill={ink} />
      </g>
      <Antibody x={300} y={248} angle={-38} />
      <Antibody x={250} y={326} angle={-12} />
      <Antibody x={322} y={120} angle={-70} />
    </Frame>
  );
}

export function SourdoughCollage() {
  return (
    <Frame id="sourdough" label="Cut-paper sourdough loaf and a wheat stalk">
      {/* wheat */}
      <g transform="rotate(18 316 160)">
        <rect x="313" y="70" width="6" height="200" fill={ink} />
        {[0, 1, 2, 3, 4].map((i) => (
          <g key={i}>
            <ellipse cx="304" cy={92 + i * 22} rx="9" ry="16" transform={`rotate(-30 304 ${92 + i * 22})`} fill={marigold} />
            <ellipse cx="328" cy={92 + i * 22} rx="9" ry="16" transform={`rotate(30 328 ${92 + i * 22})`} fill={marigold} />
          </g>
        ))}
      </g>
      {/* loaf */}
      <g transform="rotate(-6 190 250)">
        <ellipse cx="186" cy="254" rx="138" ry="86" fill={marigold} />
        <path d="M110,226 C150,202 214,198 262,214" stroke={sheet} strokeWidth="10" fill="none" strokeLinecap="round" />
        <path d="M96,262 C150,240 226,238 282,252" stroke={sheet} strokeWidth="10" fill="none" strokeLinecap="round" />
        <path d="M112,298 C158,282 214,282 256,292" stroke={sheet} strokeWidth="10" fill="none" strokeLinecap="round" />
        {[[140, 190], [230, 186], [290, 232], [80, 250]].map(([cx, cy]) => (
          <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="3.5" fill={sheet} />
        ))}
      </g>
    </Frame>
  );
}

function Hex({ cx, cy, r, fill }: { cx: number; cy: number; r: number; fill: string }) {
  const pts = Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i;
    return `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`;
  }).join(" ");
  return <polygon points={pts} fill={fill} />;
}

export function BeeCollage() {
  return (
    <Frame id="bee" label="Cut-paper bee above a honeycomb">
      <g>
        <Hex cx={250} cy={300} r={42} fill={marigold} />
        <Hex cx={313} cy={264} r={42} fill={marigold} />
        <Hex cx={313} cy={337} r={42} fill={sheet} />
        <Hex cx={187} cy={337} r={42} fill={marigold} />
      </g>
      <path
        d="M60,250 C90,210 70,170 120,150 C160,134 170,170 196,150"
        stroke={sheet}
        strokeWidth="4"
        strokeDasharray="2 12"
        strokeLinecap="round"
        fill="none"
      />
      <g transform="rotate(-16 240 150)">
        <ellipse cx="226" cy="112" rx="30" ry="40" transform="rotate(-30 226 112)" fill={sheet} opacity="0.92" />
        <ellipse cx="258" cy="108" rx="26" ry="36" transform="rotate(24 258 108)" fill={sheet} opacity="0.92" />
        <ellipse cx="240" cy="156" rx="56" ry="38" fill={marigold} />
        <rect x="222" y="118" width="12" height="76" fill={ink} />
        <rect x="248" y="118" width="12" height="76" fill={ink} />
        <polygon points="294,154 314,160 294,166" fill={ink} />
        <circle cx="194" cy="148" r="20" fill={ink} />
        <circle cx="188" cy="143" r="5" fill={sheet} />
      </g>
    </Frame>
  );
}

/** Shown while the visitor types their own topic: a blank sheet with their words on it. */
export function BlankSheet({ text }: { text: string }) {
  return (
    <svg viewBox="0 0 400 400" role="img" aria-label="A blank sheet waiting for your topic" className="w-full h-full">
      <PaperDefs id="sheet" />
      <g filter="url(#lift-sheet)" transform="rotate(-3 200 200)">
        <rect x="70" y="56" width="260" height="300" fill={sheet} />
        {[150, 178, 206, 234, 262, 290].map((y) => (
          <rect key={y} x="98" y={y} width="204" height="2" fill={ink} opacity="0.12" />
        ))}
        <foreignObject x="96" y="78" width="210" height="64">
          <div
            style={{
              fontFamily: "'Bricolage Grotesque', sans-serif",
              fontWeight: 700,
              fontSize: 22,
              lineHeight: 1.05,
              color: ink,
              overflow: "hidden",
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              wordBreak: "break-word",
            }}
          >
            {text}
          </div>
        </foreignObject>
      </g>
      <g filter="url(#lift-sheet)" transform="rotate(-38 300 300)">
        <rect x="236" y="290" width="120" height="20" fill={marigold} />
        <rect x="236" y="290" width="16" height="20" fill={vermilion} />
        <polygon points="356,290 380,300 356,310" fill={sheet} />
        <polygon points="372,297 380,300 372,303" fill={ink} />
      </g>
    </svg>
  );
}

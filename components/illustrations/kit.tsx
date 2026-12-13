/**
 * Building blocks for Bahi's illustrations.
 *
 * Style (from the brand screenshot): white paper, near-black outlines, a hard
 * offset shadow under every object, electric blue + lime accents, faint grid,
 * "+" marks and dotted fields in the background.
 *
 * Every illustration is plain SVG (no images, no fonts to download), so it is
 * sharp at any size and can be exported to .svg for Figma or a designer.
 * Animations are CSS classes (ill-*) defined in globals.css; without that CSS
 * (e.g. an exported file) the drawing is simply static.
 */

/** Colours are CSS variables (set per theme in app/globals.css); the hex after the comma
 *  is the white-theme fallback, used when an SVG is opened on its own. */
const cv = (name: string, fallback: string) => `var(--ill-${name}, ${fallback})`;
export const C = {
  ink: cv("ink", "#0B0F1A"),        // text
  edge: cv("edge", "#0B0F1A"),      // outlines
  line: cv("line", "#0B0F1A"),      // connectors
  shadow: cv("shadow", "#0B0F1A"),  // hard offset shadow
  deco: cv("deco", "#C9D0DC"),      // grid, dots, plus marks
  paper: cv("paper", "#FFFFFF"),
  bar: cv("bar", "#D9DEE8"),        // grey placeholder text lines
  bar2: cv("bar-2", "#E8ECF3"),
  grid: cv("grid", "#E3E7EF"),
  blue: cv("blue", "#3651D4"),
  blueSoft: cv("blue-soft", "#E3E8FB"),
  lime: cv("lime", "#9DCB3B"),
  limeSoft: cv("lime-soft", "#E6F4C7"),
  limeInk: cv("lime-ink", "#3F5F12"),
  red: cv("red", "#E5484D"),
  redSoft: cv("red-soft", "#FDE4E4"),
  muted: cv("muted", "#5B6475"),
  ok: cv("ok", "#4E8A12"),
  onAccent: cv("on-accent", "#FFFFFF"), // text on blue/emerald headers
};
export const FONT = "Inter, 'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', Arial, sans-serif";

/** Illustrations follow the site theme through CSS variables, so no per-theme code is needed.
 *  (Tone/ToneProvider are kept so older code keeps compiling; they no longer change anything.) */
export type Tone = "light" | "dark";
export const ToneProvider = ({ children }: { value?: Tone; children: React.ReactNode }) => <>{children}</>;
export const useShadow = () => C.shadow;
export const useDeco = () => C.deco;

/** A rounded rectangle with outline and hard offset shadow. */
export function Card({ x, y, w, h, r = 10, fill = C.paper, off = 5, sw = 2.2, children, className, rotate }: {
  x: number; y: number; w: number; h: number; r?: number; fill?: string; off?: number; sw?: number;
  children?: React.ReactNode; className?: string; rotate?: number;
}) {
  const shadow = useShadow();
  return (
    <g className={className} transform={rotate ? `rotate(${rotate} ${x + w / 2} ${y + h / 2})` : undefined}>
      <rect x={x + off} y={y + off} width={w} height={h} rx={r} fill={shadow} />
      <rect x={x} y={y} width={w} height={h} rx={r} fill={fill} stroke={C.edge} strokeWidth={sw} />
      {children}
    </g>
  );
}

/** Grey "text" line. */
export function Bar({ x, y, w, h = 6, fill = C.bar }: { x: number; y: number; w: number; h?: number; fill?: string }) {
  return <rect x={x} y={y} width={w} height={h} rx={h / 2} fill={fill} />;
}

export function T({ x, y, children, size = 11, weight = 500, fill = C.ink, anchor = "start", mono = false, ls }: {
  x: number; y: number; children: React.ReactNode; size?: number; weight?: number; fill?: string;
  anchor?: "start" | "middle" | "end"; mono?: boolean; ls?: number;
}) {
  return (
    <text x={x} y={y} fontSize={size} fontWeight={mono ? Math.max(weight, 600) : weight} fill={fill} textAnchor={anchor} letterSpacing={ls}
      fontFamily={FONT} style={mono ? { fontVariantNumeric: "tabular-nums" } : undefined}>
      {children}
    </text>
  );
}

export function Line({ x1, y1, x2, y2, w = 1.5, color = C.line, dash }: {
  x1: number; y1: number; x2: number; y2: number; w?: number; color?: string; dash?: string;
}) {
  return <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth={w} strokeDasharray={dash} strokeLinecap="round" />;
}

/** "+" registration mark. */
export function Plus({ x, y, s = 9 }: { x: number; y: number; s?: number }) {
  const c = useDeco();
  return (
    <g stroke={c} strokeWidth={1.6} strokeLinecap="round">
      <line x1={x - s} y1={y} x2={x + s} y2={y} />
      <line x1={x} y1={y - s} x2={x} y2={y + s} />
    </g>
  );
}

/** Field of small dots. */
export function Dots({ x, y, cols, rows, gap = 12 }: { x: number; y: number; cols: number; rows: number; gap?: number }) {
  const c = useDeco();
  const out = [];
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) out.push(<circle key={`${i}-${j}`} cx={x + i * gap} cy={y + j * gap} r={1.4} fill={c} />);
  return <g opacity={0.8}>{out}</g>;
}

/** Faint drafting grid. */
export function Grid({ x, y, w, h, step = 34 }: { x: number; y: number; w: number; h: number; step?: number }) {
  const c = useDeco();
  const lines = [];
  for (let gx = x; gx <= x + w; gx += step) lines.push(<line key={`v${gx}`} x1={gx} y1={y} x2={gx} y2={y + h} />);
  for (let gy = y; gy <= y + h; gy += step) lines.push(<line key={`h${gy}`} x1={x} y1={gy} x2={x + w} y2={gy} />);
  return <g stroke={c} strokeWidth={0.8} opacity={0.45}>{lines}</g>;
}

/** Ruler with ticks. */
export function Ruler({ x, y, w }: { x: number; y: number; w: number }) {
  const c = useDeco();
  const ticks = [];
  for (let i = 0; i <= w; i += 8) ticks.push(<line key={i} x1={x + i} y1={y} x2={x + i} y2={y + (i % 40 === 0 ? 14 : 8)} />);
  return <g stroke={c} strokeWidth={1.3}><line x1={x} y1={y} x2={x + w} y2={y} />{ticks}</g>;
}

/** Green check in a circle. */
export function Check({ cx, cy, r = 9, fill = C.lime }: { cx: number; cy: number; r?: number; fill?: string }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill={fill} stroke={C.edge} strokeWidth={1.8} />
      <path d={`M${cx - r * 0.45} ${cy + r * 0.02} l${r * 0.32} ${r * 0.32} l${r * 0.6} -${r * 0.66}`} fill="none" stroke="#0B0F1A" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}

/** Red cross in a circle. */
export function Cross({ cx, cy, r = 9 }: { cx: number; cy: number; r?: number }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill={C.red} stroke={C.edge} strokeWidth={1.8} />
      <path d={`M${cx - r * 0.38} ${cy - r * 0.38} L${cx + r * 0.38} ${cy + r * 0.38} M${cx + r * 0.38} ${cy - r * 0.38} L${cx - r * 0.38} ${cy + r * 0.38}`} stroke="#fff" strokeWidth={2} strokeLinecap="round" />
    </g>
  );
}

/** Luggage-tag label with a hole, like in the brand art. */
export function Tag({ x, y, w = 86, h = 34, rotate = 0, className }: { x: number; y: number; w?: number; h?: number; rotate?: number; className?: string }) {
  const shadow = useShadow();
  const d = `M${x + 16} ${y} H${x + w - 6} a6 6 0 0 1 6 6 V${y + h - 6} a6 6 0 0 1 -6 6 H${x + 16} L${x} ${y + h / 2} Z`;
  return (
    <g className={className} transform={`rotate(${rotate} ${x} ${y + h / 2})`}>
      <path d={d} fill={shadow} transform="translate(4 4)" />
      <path d={d} fill={C.paper} stroke={C.edge} strokeWidth={2} strokeLinejoin="round" />
      <circle cx={x + 17} cy={y + h / 2} r={3.5} fill={C.paper} stroke={C.edge} strokeWidth={1.8} />
      <Bar x={x + 28} y={y + 10} w={w - 42} h={5} />
      <Bar x={x + 28} y={y + 19} w={w - 56} h={5} />
    </g>
  );
}

/** Connector node. */
export function Node({ cx, cy, fill = C.lime, r = 5.5 }: { cx: number; cy: number; fill?: string; r?: number }) {
  return <circle cx={cx} cy={cy} r={r} fill={fill} stroke={C.edge} strokeWidth={1.8} />;
}

/** Wrapper: <svg> with title for accessibility. */
export function Svg({ w, h, title, children, className }: { w: number; h: number; title: string; children: React.ReactNode; className?: string }) {
  return (
    <svg viewBox={`0 0 ${w} ${h}`} xmlns="http://www.w3.org/2000/svg" role="img" aria-label={title} className={className}
      style={{ width: "100%", height: "auto", overflow: "visible" }}>
      <title>{title}</title>
      {children}
    </svg>
  );
}

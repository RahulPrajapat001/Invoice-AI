import { Bar, C, Card, Check, Dots, Grid, Line, Node, Plus, Ruler, Svg, T, Tag } from "./kit";

/** 1. Hero: a verified tax invoice, a second one behind it, tags and check badges. 560 × 470 */
export function HeroIllustration() {
  return (
    <Svg w={560} h={470} title="A tax invoice verified by Bahi, with an arithmetic check passed">
      <Grid x={20} y={40} w={520} h={400} />
      <Dots x={36} y={70} cols={6} rows={10} />
      <Ruler x={300} y={26} w={180} />
      <Plus x={520} y={36} />
      <Plus x={34} y={440} />
      <Plus x={520} y={444} />

      {/* Dark theme only: golden orbit rings, emerald glow and sparks (like the dark brand art) */}
      <g className="ill-dark-only">
        <defs>
          <radialGradient id="hero-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#4FBF8A" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#4FBF8A" stopOpacity="0" />
          </radialGradient>
          <filter id="hero-blur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.2" /></filter>
        </defs>
        <ellipse cx={300} cy={250} rx={260} ry={200} fill="url(#hero-glow)" />
        <g transform="rotate(-20 300 250)" fill="none">
          <ellipse cx={300} cy={250} rx={265} ry={110} stroke="#E2B04A" strokeWidth={4} opacity={0.35} filter="url(#hero-blur)" />
          <ellipse cx={300} cy={250} rx={265} ry={110} stroke="#F0C766" strokeWidth={1.4} opacity={0.85} />
        </g>
        <g transform="rotate(14 300 250)" fill="none">
          <ellipse cx={300} cy={250} rx={230} ry={150} stroke="#4FBF8A" strokeWidth={1} opacity={0.35} strokeDasharray="2 7" />
        </g>
        {[[70, 120], [520, 300], [110, 400], [480, 90], [250, 30], [40, 260]].map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={i % 2 ? 2.2 : 1.6} fill="#F0C766" className="ill-pulse" style={{ animationDelay: `${i * 0.4}s` }} />
        ))}
        <path d="M512 400 l5 12 l12 5 l-12 5 l-5 12 l-5 -12 l-12 -5 l12 -5 z" fill="#8B958F" opacity={0.6} />
      </g>

      {/* Back invoices (stack) */}
      <g className="ill-float-slow">
        <Card x={318} y={196} w={196} h={250} rotate={9} off={4} />
        <Card x={300} y={184} w={200} h={256} rotate={6}>
          <g transform="rotate(6 400 312)">
            <T x={318} y={218} size={15} weight={800}>INVOICE</T>
            <Bar x={318} y={232} w={70} />
            <Bar x={420} y={232} w={60} />
            <T x={410} y={268} size={9} fill={C.muted}>Qty</T>
            <T x={484} y={268} size={9} fill={C.muted} anchor="end">Amount</T>
            <Line x1={318} y1={276} x2={484} y2={276} w={1.2} />
            <Bar x={318} y={288} w={80} h={5} /><T x={414} y={293} size={9}>1</T><T x={484} y={293} size={9} anchor="end" mono>₹1,479.20</T>
            <Bar x={318} y={306} w={64} h={5} /><T x={414} y={311} size={9}>1</T><T x={484} y={311} size={9} anchor="end" mono>₹189.00</T>
            <T x={392} y={334} size={9} fill={C.muted}>GST</T><T x={484} y={334} size={9} anchor="end" mono>₹1,479.20</T>
            <Line x1={318} y1={346} x2={484} y2={346} w={1.2} />
            <T x={318} y={378} size={13} weight={800}>Total</T>
            <T x={484} y={410} size={15} weight={800} anchor="end" mono>₹24,119.20</T>
          </g>
        </Card>
      </g>

      {/* Front invoice */}
      <g className="ill-float">
        <Card x={130} y={60} w={240} h={300} r={8}>
          <T x={150} y={94} size={17} weight={800}>TAX INVOICE</T>
          <Bar x={150} y={110} w={84} />
          <Bar x={150} y={122} w={58} />
          <Bar x={292} y={110} w={60} />
          <Bar x={306} y={122} w={46} />
          <Line x1={150} y1={146} x2={352} y2={146} w={1.2} />
          <T x={150} y={162} size={9} weight={600}>Item</T>
          <T x={290} y={162} size={9} weight={600}>Qty</T>
          <T x={352} y={162} size={9} weight={600} anchor="end">Amount</T>
          <Line x1={150} y1={170} x2={352} y2={170} w={1.2} />
          {[["Western Packaging", "₹14,499.20"], ["Corrugated Box 5-ply", "₹1,440.00"], ["BOPP Tape", "₹380.00"]].map(([d, a], i) => (
            <g key={d}>
              <T x={150} y={190 + i * 21} size={9.5}>{d}</T>
              <T x={296} y={190 + i * 21} size={9.5}>1</T>
              <T x={352} y={190 + i * 21} size={9.5} anchor="end" mono>{a}</T>
            </g>
          ))}
          <Line x1={150} y1={246} x2={352} y2={246} w={1.2} />
          <T x={252} y={262} size={9.5} fill={C.muted}>GST</T>
          <T x={352} y={262} size={9.5} anchor="end" mono>₹1,479.20</T>
          <T x={252} y={282} size={10} weight={700}>Total</T>
          <T x={352} y={282} size={10} weight={700} anchor="end" mono>₹24,119.20</T>
          <Line x1={150} y1={300} x2={352} y2={300} w={1.2} />
          <T x={352} y={336} size={19} weight={800} anchor="end" mono>₹24,119.20</T>
        </Card>
      </g>

      {/* Verified chip */}
      <g className="ill-pop" style={{ animationDelay: "0.5s" }}>
        <Card x={300} y={44} w={150} h={26} r={5} fill={C.limeSoft} off={3} sw={1.8}>
          <path d="M312 57 l4 4 l8 -8" fill="none" stroke={C.limeInk} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
          <T x={330} y={61} size={9.5} weight={800} fill={C.limeInk} ls={0.3}>VERIFIED 100% MATCH</T>
        </Card>
      </g>

      {/* Connector tag (right) */}
      <g className="ill-swing">
        <Line x1={370} y1={172} x2={424} y2={148} w={1.8} />
        <Node cx={370} cy={172} />
        <Tag x={420} y={124} w={90} h={36} rotate={-14} />
      </g>

      {/* Blue linked nodes between invoices */}
      <g className="ill-draw-in">
        <Line x1={444} y1={204} x2={444} y2={252} w={2} color={C.blue} />
        <Node cx={444} cy={204} fill={C.blue} />
        <Node cx={444} cy={252} fill={C.blue} />
      </g>

      {/* Arithmetic check card */}
      <g className="ill-pop" style={{ animationDelay: "0.9s" }}>
        <Card x={86} y={262} w={150} h={66} r={6} off={4}>
          <rect x={87.1} y={263.1} width={147.8} height={10} rx={4} fill={C.blue} />
          <T x={100} y={296} size={9.5} weight={800} ls={0.3}>ARITHMETIC CHECK:</T>
          <T x={100} y={314} size={11} weight={800} fill={C.ok} ls={0.5}>PASSED</T>
          <Check cx={212} cy={304} r={9} />
        </Card>
      </g>

      {/* Bottom tag with lime node */}
      <g className="ill-swing-slow">
        <Line x1={290} y1={408} x2={326} y2={400} w={1.8} />
        <Node cx={326} cy={400} />
        <Tag x={196} y={384} w={92} h={36} rotate={-8} />
      </g>
    </Svg>
  );
}

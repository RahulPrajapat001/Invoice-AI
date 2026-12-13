import { Bar, C, Card, Check, Cross, Dots, Grid, Line, Node, Plus, Svg, T } from "./kit";

/** 2. Read: the invoice is scanned and its fields lift off as verified chips. 400 × 300 */
export function ReadIllustration() {
  const chips: [string, string][] = [["VENDOR", "Shree Balaji"], ["GSTIN", "29AAKFS4821M1ZM"], ["TOTAL", "₹67,260.00"]];
  return (
    <Svg w={400} h={300} title="An invoice being read: vendor, GSTIN and total extracted">
      <Grid x={10} y={14} w={380} h={272} />
      <Dots x={300} y={232} cols={7} rows={4} />
      <Plus x={24} y={24} /><Plus x={378} y={30} />

      <g className="ill-float">
        <Card x={40} y={44} w={150} h={212} r={8}>
          <rect x={41.1} y={45.1} width={147.8} height={26} rx={7} fill={C.blue} />
          <T x={54} y={63} size={11} weight={800} fill={C.onAccent}>TAX INVOICE</T>
          <Bar x={54} y={86} w={88} /><Bar x={54} y={98} w={60} />
          <Bar x={54} y={120} w={120} h={5} /><Bar x={54} y={132} w={104} h={5} /><Bar x={54} y={144} w={114} h={5} />
          <Line x1={54} y1={162} x2={176} y2={162} w={1.2} />
          <Bar x={54} y={174} w={70} h={5} /><Bar x={136} y={174} w={40} h={5} />
          <Bar x={54} y={186} w={60} h={5} /><Bar x={136} y={186} w={40} h={5} />
          <T x={54} y={226} size={10} weight={800}>Total</T>
          <T x={176} y={226} size={10} weight={800} anchor="end" mono>₹67,260</T>
          {/* scanner beam */}
          <g className="ill-scan">
            <rect x={42} y={92} width={146} height={22} fill={C.blue} opacity={0.12} />
            <line x1={42} y1={103} x2={188} y2={103} stroke={C.blue} strokeWidth={2} />
          </g>
        </Card>
      </g>

      {chips.map(([label, value], i) => {
        const y = 66 + i * 64;
        return (
          <g key={label} className="ill-pop" style={{ animationDelay: `${0.3 + i * 0.25}s` }}>
            <Line x1={196} y1={y + 18} x2={226} y2={y + 18} w={1.6} dash="4 4" />
            <Node cx={196} cy={y + 18} r={4.5} fill={i === 2 ? C.blue : C.lime} />
            <Card x={230} y={y} w={146} h={38} r={8} off={4}>
              <T x={244} y={y + 15} size={8.5} weight={800} fill={C.muted} ls={0.6}>{label}</T>
              <T x={244} y={y + 29} size={i === 1 ? 9 : 10.5} weight={700} mono={i > 0}>{value}</T>
              <Check cx={358} cy={y + 19} r={8} />
            </Card>
          </g>
        );
      })}
    </Svg>
  );
}

/** 3. Check: arithmetic re-checks every line; one total doesn't add up. 400 × 300 */
export function CheckIllustration() {
  return (
    <Svg w={400} h={300} title="Arithmetic checks: a line that adds up and a subtotal that does not">
      <Grid x={10} y={14} w={380} h={272} />
      <Dots x={26} y={210} cols={5} rows={6} />
      <Plus x={376} y={24} /><Plus x={30} y={28} />

      <g className="ill-float">
        <Card x={60} y={48} w={260} h={74} r={10}>
          <T x={78} y={72} size={9} weight={800} fill={C.muted} ls={0.6}>LINE 2</T>
          <T x={78} y={102} size={18} weight={800} mono>30 × ₹245</T>
          <T x={174} y={102} size={18} weight={800}>=</T>
          <T x={194} y={102} size={18} weight={800} mono>₹7,350</T>
          <Check cx={298} cy={86} r={11} />
        </Card>
      </g>

      <g className="ill-float-slow">
        <Card x={60} y={140} w={260} h={74} r={10} fill={C.redSoft}>
          <T x={78} y={164} size={9} weight={800} fill={C.red} ls={0.6}>ITEMS VS SUBTOTAL</T>
          <T x={78} y={194} size={16} weight={800} mono>₹11,375</T>
          <T x={168} y={194} size={18} weight={800} fill={C.red}>≠</T>
          <T x={190} y={194} size={16} weight={800} mono>₹11,500</T>
          <Cross cx={298} cy={178} r={11} />
        </Card>
      </g>

      {/* magnifier over the mismatch */}
      <g className="ill-swing">
        <circle cx={228} cy={238} r={26} fill={C.paper} fillOpacity={0.35} stroke={C.edge} strokeWidth={3} />
        <circle cx={228} cy={238} r={20} fill="none" stroke={C.blue} strokeWidth={1.5} opacity={0.6} />
        <line x1={247} y1={257} x2={272} y2={282} stroke={C.edge} strokeWidth={7} strokeLinecap="round" />
      </g>

      {/* calculator */}
      <g className="ill-pop" style={{ animationDelay: "0.4s" }}>
        <Card x={300} y={196} w={66} h={86} r={8} fill={C.blueSoft} off={4}>
          <rect x={309} y={205} width={48} height={16} rx={3} fill={C.paper} stroke={C.edge} strokeWidth={1.5} />
          <T x={352} y={217} size={8} weight={700} anchor="end" mono>7350</T>
          {[0, 1, 2].map((r) => [0, 1, 2].map((c) => (
            <rect key={`${r}${c}`} x={309 + c * 17} y={228 + r * 16} width={13} height={11} rx={2.5}
              fill={r === 2 && c === 2 ? C.lime : C.paper} stroke={C.edge} strokeWidth={1.3} />
          )))}
        </Card>
      </g>
    </Svg>
  );
}

/** 4. Match: your books vs GSTR-2B, matched line by line, one missing. 440 × 300 */
export function MatchIllustration() {
  const rows = [true, true, false, true];
  return (
    <Svg w={440} h={300} title="Your books matched against GSTR-2B: three lines match, one is missing">
      <Grid x={10} y={14} w={420} h={272} />
      <Plus x={26} y={26} /><Plus x={414} y={278} />
      <Dots x={190} y={248} cols={6} rows={3} />

      <g className="ill-float">
        <Card x={30} y={40} w={150} h={200} r={8}>
          <rect x={31.1} y={41.1} width={147.8} height={30} rx={7} fill={C.blue} />
          <T x={44} y={61} size={10.5} weight={800} fill={C.onAccent} ls={0.4}>YOUR BOOKS</T>
          {rows.map((_, i) => (
            <g key={i}>
              <Bar x={44} y={92 + i * 36} w={66} h={6} />
              <Bar x={44} y={104 + i * 36} w={40} h={5} fill={C.bar2} />
              <T x={166} y={102 + i * 36} size={9} weight={700} anchor="end" mono>₹{[67, 24, 38, 58][i]}K</T>
            </g>
          ))}
        </Card>
      </g>

      <g className="ill-float-slow">
        <Card x={260} y={40} w={150} h={200} r={8}>
          <rect x={261.1} y={41.1} width={147.8} height={30} rx={7} fill={C.lime} />
          <T x={274} y={61} size={10.5} weight={800} fill={C.limeInk} ls={0.4}>GSTR-2B</T>
          {rows.map((ok, i) => ok ? (
            <g key={i}>
              <Bar x={274} y={92 + i * 36} w={66} h={6} />
              <Bar x={274} y={104 + i * 36} w={40} h={5} fill={C.bar2} />
              <T x={396} y={102 + i * 36} size={9} weight={700} anchor="end" mono>₹{[67, 24, 38, 58][i]}K</T>
            </g>
          ) : (
            <rect key={i} x={274} y={88 + i * 36} width={122} height={22} rx={5} fill="none" stroke={C.red} strokeWidth={1.6} strokeDasharray="5 4" />
          ))}
        </Card>
      </g>

      {rows.map((ok, i) => {
        const y = 97 + i * 36;
        return (
          <g key={i} className="ill-pop" style={{ animationDelay: `${0.2 + i * 0.18}s` }}>
            <Line x1={180} y1={y} x2={260} y2={y} w={1.8} color={ok ? C.ink : C.red} dash={ok ? undefined : "5 5"} />
            {ok ? <Check cx={220} cy={y} r={9} /> : <Cross cx={220} cy={y} r={9} />}
          </g>
        );
      })}

      <g className="ill-pop" style={{ animationDelay: "1s" }}>
        <Card x={140} y={252} w={160} h={30} r={6} fill={C.redSoft} off={3} sw={1.8}>
          <T x={220} y={271} size={9.5} weight={800} fill={C.red} anchor="middle" ls={0.3}>ITC AT RISK: ₹8,206</T>
        </Card>
      </g>
    </Svg>
  );
}

/** 5. File: clean entries land in the ledger (Tally) and you can ask questions about them. 400 × 300 */
export function LedgerIllustration() {
  return (
    <Svg w={400} h={300} title="Verified invoices filed into a ledger, with a question answered as a chart">
      <Grid x={10} y={14} w={380} h={272} />
      <Plus x={24} y={274} /><Plus x={378} y={24} />
      <Dots x={24} y={140} cols={4} rows={6} />

      {/* open ledger book */}
      <g className="ill-float-slow">
        <Card x={70} y={124} w={260} h={150} r={10}>
          <line x1={200} y1={126} x2={200} y2={272} stroke={C.edge} strokeWidth={2} />
          <T x={88} y={148} size={10} weight={800}>Dr</T>
          <T x={218} y={148} size={10} weight={800}>Cr</T>
          {[0, 1, 2, 3].map((i) => (
            <g key={i}>
              <line x1={86} y1={160 + i * 24} x2={186} y2={160 + i * 24} stroke={C.grid} strokeWidth={1.4} />
              <line x1={214} y1={160 + i * 24} x2={314} y2={160 + i * 24} stroke={C.grid} strokeWidth={1.4} />
              {i < 3 && <Bar x={88} y={168 + i * 24} w={[60, 44, 50][i]} h={5} />}
              {i < 3 && <T x={184} y={174 + i * 24} size={8.5} weight={700} anchor="end" mono>{["57,000", "5,130", "5,130"][i]}</T>}
            </g>
          ))}
          <Bar x={216} y={168} w={64} h={5} />
          <T x={312} y={174} size={8.5} weight={700} anchor="end" mono fill={C.ok}>67,260</T>
          <Check cx={300} cy={244} r={10} />
        </Card>
      </g>

      {/* invoice flying in */}
      <g className="ill-fly">
        <Card x={70} y={22} w={70} h={86} r={6} off={4} rotate={-10}>
          <g transform="rotate(-10 105 65)">
            <rect x={71} y={23} width={68} height={13} rx={5} fill={C.blue} />
            <Bar x={80} y={45} w={42} h={5} /><Bar x={80} y={57} w={50} h={5} /><Bar x={80} y={69} w={34} h={5} />
            <T x={130} y={97} size={8} weight={800} anchor="end" mono>₹67K</T>
          </g>
        </Card>
      </g>
      <path d="M148 74 C 170 78, 178 94, 182 112" fill="none" stroke={C.edge} strokeWidth={1.8} strokeDasharray="4 4" />
      <path d="M176 108 l6 7 l3 -9" fill="none" stroke={C.edge} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />

      {/* ask bubble with bars */}
      <g className="ill-pop" style={{ animationDelay: "0.5s" }}>
        <g>
          <path d="M226 36 h128 a10 10 0 0 1 10 10 v56 a10 10 0 0 1 -10 10 h-96 l-16 14 v-14 h-16 a10 10 0 0 1 -10 -10 v-56 a10 10 0 0 1 10 -10z"
            fill={C.shadow} transform="translate(4 4)" />
          <path d="M226 36 h128 a10 10 0 0 1 10 10 v56 a10 10 0 0 1 -10 10 h-96 l-16 14 v-14 h-16 a10 10 0 0 1 -10 -10 v-56 a10 10 0 0 1 10 -10z"
            fill={C.paper} stroke={C.edge} strokeWidth={2.2} strokeLinejoin="round" />
          <T x={230} y={52} size={8.5} weight={800} fill={C.muted} ls={0.5}>GST THIS QUARTER</T>
          {[26, 38, 30, 46].map((h, i) => (
            <rect key={i} x={234 + i * 28} y={104 - h * 0.85} width={18} height={h * 0.85} rx={3} fill={i === 3 ? C.blue : C.blueSoft} stroke={C.edge} strokeWidth={1.5} />
          ))}
        </g>
      </g>
    </Svg>
  );
}

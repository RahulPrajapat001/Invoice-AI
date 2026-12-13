import { Bar, C, Card, Check, Dots, Line, Node, Plus, Svg, T, ToneProvider, type Tone } from "./kit";

/** Small "spot" illustrations for empty states in the app. 240 × 170. Default tone: dark (app screens). */

export function EmptyInboxSpot({ tone = "dark" }: { tone?: Tone }) {
  return (
    <ToneProvider value={tone}>
      <Svg w={240} h={170} title="No invoices yet: drop PDFs into the tray">
        <Dots x={22} y={24} cols={4} rows={4} gap={10} />
        <Plus x={218} y={22} s={7} />
        <g className="ill-fly">
          <Card x={92} y={10} w={56} h={70} r={5} off={3} rotate={-8}>
            <g transform="rotate(-8 120 45)">
              <rect x={93} y={11} width={54} height={11} rx={4} fill={C.blue} />
              <Bar x={100} y={30} w={34} h={4} /><Bar x={100} y={40} w={40} h={4} /><Bar x={100} y={50} w={26} h={4} />
            </g>
          </Card>
        </g>
        <path d="M120 86 v22 m-8 -8 l8 8 l8 -8" fill="none" stroke={C.blue} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" className="ill-bob" />
        {/* tray */}
        <Card x={40} y={112} w={160} h={46} r={10} fill={C.blueSoft}>
          <path d="M40 126 h44 l8 12 h56 l8 -12 h44" fill="none" stroke={C.edge} strokeWidth={2.2} strokeLinejoin="round" />
        </Card>
      </Svg>
    </ToneProvider>
  );
}

export function EmptyVendorsSpot({ tone = "dark" }: { tone?: Tone }) {
  return (
    <ToneProvider value={tone}>
      <Svg w={240} h={170} title="No vendors yet">
        <Dots x={180} y={110} cols={4} rows={4} gap={10} />
        <Plus x={24} y={26} s={7} />
        {/* shop */}
        <g className="ill-float">
          <Card x={56} y={56} w={128} h={96} r={8}>
            <rect x={98} y={100} width={34} height={51} rx={3} fill={C.blueSoft} stroke={C.edge} strokeWidth={2} />
            <rect x={68} y={100} width={22} height={20} rx={3} fill={C.paper} stroke={C.edge} strokeWidth={1.8} />
            <rect x={142} y={100} width={30} height={20} rx={3} fill={C.paper} stroke={C.edge} strokeWidth={1.8} />
          </Card>
          {/* awning */}
          {[0, 1, 2, 3, 4].map((i) => (
            <path key={i} d={`M${50 + i * 28} 52 h28 v14 a14 14 0 0 1 -28 0 z`} fill={i % 2 ? C.paper : C.blue} stroke={C.edge} strokeWidth={2} strokeLinejoin="round" />
          ))}
          <rect x={48} y={38} width={144} height={16} rx={4} fill={C.lime} stroke={C.edge} strokeWidth={2} />
        </g>
        <g className="ill-pop" style={{ animationDelay: "0.4s" }}>
          <Card x={170} y={20} w={52} h={26} r={6} off={3} fill={C.limeSoft} sw={1.8}>
            <T x={196} y={37} size={9} weight={800} anchor="middle" fill={C.limeInk}>GSTIN</T>
          </Card>
        </g>
      </Svg>
    </ToneProvider>
  );
}

export function EmptyReconSpot({ tone = "dark" }: { tone?: Tone }) {
  return (
    <ToneProvider value={tone}>
      <Svg w={240} h={170} title="Upload GSTR-2B to compare">
        <Plus x={22} y={150} s={7} /><Plus x={220} y={20} s={7} />
        <g className="ill-float">
          <Card x={20} y={34} w={76} h={100} r={6}>
            <rect x={21} y={35} width={74} height={16} rx={5} fill={C.blue} />
            <Bar x={30} y={62} w={46} h={5} /><Bar x={30} y={76} w={54} h={5} /><Bar x={30} y={90} w={38} h={5} /><Bar x={30} y={104} w={50} h={5} />
          </Card>
        </g>
        <g className="ill-float-slow">
          <Card x={144} y={34} w={76} h={100} r={6}>
            <rect x={145} y={35} width={74} height={16} rx={5} fill={C.lime} />
            <T x={182} y={47} size={8} weight={800} anchor="middle" fill={C.limeInk}>2B</T>
            <rect x={154} y={60} width={56} height={56} rx={6} fill="none" stroke={C.muted} strokeWidth={1.6} strokeDasharray="5 4" />
            <T x={182} y={96} size={24} weight={800} anchor="middle" fill={C.muted}>?</T>
          </Card>
        </g>
        <g className="ill-pop" style={{ animationDelay: "0.3s" }}>
          <Line x1={98} y1={84} x2={142} y2={84} w={2} color={C.blue} dash="5 5" />
          <Node cx={120} cy={84} fill={C.blue} />
        </g>
      </Svg>
    </ToneProvider>
  );
}

export function EmptyAskSpot({ tone = "dark" }: { tone?: Tone }) {
  return (
    <ToneProvider value={tone}>
      <Svg w={240} h={170} title="Ask a question about your invoices">
        <Dots x={22} y={110} cols={4} rows={4} gap={10} />
        <Plus x={218} y={150} s={7} />
        <g className="ill-pop">
          <Card x={30} y={22} w={130} h={40} r={12} off={3} fill={C.blue}>
            <Bar x={44} y={36} w={84} h={5} fill={C.onAccent}  /><Bar x={44} y={46} w={56} h={5} fill={C.onAccent}  />
          </Card>
        </g>
        <g className="ill-pop" style={{ animationDelay: "0.35s" }}>
          <Card x={80} y={76} w={140} h={70} r={12} off={4}>
            {[18, 30, 22, 38].map((h, i) => (
              <rect key={i} x={96 + i * 22} y={130 - h} width={14} height={h} rx={3} fill={i === 3 ? C.lime : C.blueSoft} stroke={C.edge} strokeWidth={1.5} />
            ))}
            <Check cx={202} cy={96} r={9} />
          </Card>
        </g>
        <path d="M196 30 l3 7 l7 3 l-7 3 l-3 7 l-3 -7 l-7 -3 l7 -3 z" fill={C.lime} stroke={C.edge} strokeWidth={1.6} strokeLinejoin="round" className="ill-pulse" />
      </Svg>
    </ToneProvider>
  );
}

"use client";
/**
 * The 3D hero: an invoice floats in, a light scans it, the data lifts off as
 * glowing chips, and a stamp lands on it. Then the next invoice arrives.
 *
 * Built with react-three-fiber (React for three.js). Every frame, useFrame
 * reads the clock and moves things based on which "phase" of the 7-second
 * loop we're in. The whole scene leans gently toward the mouse.
 */
import { Float, RoundedBox, Sparkles } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { beamTexture, chipTexture, HERO_INVOICES, invoiceTexture, stampTexture } from "./textures";

const LOOP = 7; // seconds per invoice
const STAMP_OK = [true, true, false];
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const phase = (t: number, start: number, end: number) => clamp01((t - start) / (end - start));

function Scene() {
  const root = useRef<THREE.Group>(null);
  const card = useRef<THREE.Group>(null);
  const cardMat = useRef<THREE.MeshBasicMaterial>(null);
  const beam = useRef<THREE.Mesh>(null);
  const stamp = useRef<THREE.Mesh>(null);
  const stampMat = useRef<THREE.MeshBasicMaterial>(null);
  const chips = useRef<(THREE.Mesh | null)[]>([]);
  const ring1 = useRef<THREE.Mesh>(null);
  const ring2 = useRef<THREE.Mesh>(null);
  const [index, setIndex] = useState(0);
  const lastLoop = useRef(0);

  const tex = useMemo(() => ({
    invoices: HERO_INVOICES.map(invoiceTexture),
    beam: beamTexture(),
    stampOk: stampTexture(true),
    stampBad: stampTexture(false),
    chips: [
      chipTexture("Vendor GSTIN", "Valid", "green"),
      chipTexture("Items", "Add up", "blue"),
      chipTexture("Total", "Matches", "violet"),
    ],
    chipsBad: [
      chipTexture("Vendor GSTIN", "Valid", "green"),
      chipTexture("Items", "Add up", "blue"),
      chipTexture("Total", "Off ₹213", "violet"),
    ],
  }), []);

  useEffect(() => () => {
    tex.invoices.forEach((t) => t.dispose());
    [tex.beam, tex.stampOk, tex.stampBad, ...tex.chips, ...tex.chipsBad].forEach((t) => t.dispose());
  }, [tex]);

  const chipTargets = useMemo(() => [
    new THREE.Vector3(1.25, 1.05, 0.7),
    new THREE.Vector3(1.5, 0.05, 1.0),
    new THREE.Vector3(1.2, -0.95, 0.7),
  ], []);

  useFrame((state, delta) => {
    const elapsed = state.clock.elapsedTime;
    const loop = Math.floor(elapsed / LOOP);
    if (loop !== lastLoop.current) {
      lastLoop.current = loop;
      setIndex(loop % HERO_INVOICES.length);
    }
    const t = elapsed % LOOP;
    const ok = STAMP_OK[loop % HERO_INVOICES.length];

    // Lean toward the mouse
    if (root.current) {
      root.current.rotation.y = THREE.MathUtils.damp(root.current.rotation.y, state.pointer.x * 0.35 - 0.18, 3, delta);
      root.current.rotation.x = THREE.MathUtils.damp(root.current.rotation.x, -state.pointer.y * 0.2, 3, delta);
    }

    // 1. Arrive (0 - 1s) ... 6. Leave (6.2 - 7s)
    const arrive = ease(phase(t, 0, 1.1));
    const leave = ease(phase(t, 6.2, 7));
    if (card.current) {
      card.current.position.set(-0.8 - leave * 1.2, 3.2 * (1 - arrive) - leave * 0.4, -leave * 2);
      card.current.rotation.set(0.25 * (1 - arrive), -0.35 * (1 - arrive) - 0.12 + leave * 0.6, 0.12 * (1 - arrive) - leave * 0.2);
    }
    if (cardMat.current) cardMat.current.opacity = arrive * (1 - leave);

    // 2. Scan (1.2 - 2.9s): the beam sweeps top to bottom
    const scan = phase(t, 1.2, 2.9);
    if (beam.current) {
      beam.current.position.y = 1.55 - scan * 3.1;
      (beam.current.material as THREE.MeshBasicMaterial).opacity = scan > 0 && scan < 1 ? Math.sin(scan * Math.PI) : 0;
    }

    // 3. Data chips lift off (2.9 - 4.4s, staggered) and float
    chips.current.forEach((chip, i) => {
      if (!chip) return;
      const p = ease(phase(t, 2.9 + i * 0.25, 3.9 + i * 0.25));
      const gone = phase(t, 6, 6.6);
      const target = chipTargets[i];
      chip.position.set(
        THREE.MathUtils.lerp(-0.8, target.x, p),
        THREE.MathUtils.lerp(0.6 - i * 0.6, target.y, p) + Math.sin(elapsed * 1.6 + i) * 0.04 * p,
        THREE.MathUtils.lerp(0.05, target.z, p),
      );
      chip.scale.setScalar(0.4 + 0.6 * p);
      chip.rotation.y = -0.25 * p;
      const m = chip.material as THREE.MeshBasicMaterial;
      m.map = ok ? tex.chips[i] : tex.chipsBad[i];
      m.opacity = p * (1 - gone);
    });

    // 4. Stamp lands (4.4 - 4.9s) with a little overshoot
    const s = phase(t, 4.4, 4.9);
    const out = phase(t, 6.2, 6.8);
    if (stamp.current && stampMat.current) {
      const overshoot = s < 1 ? 2.2 - 1.2 * ease(s) : 1;
      stamp.current.scale.setScalar(s > 0 ? overshoot * 0.95 : 0.001);
      stamp.current.rotation.z = -0.25 - (1 - s) * 0.5;
      stampMat.current.map = ok ? tex.stampOk : tex.stampBad;
      stampMat.current.opacity = s * (1 - out) * 0.92;
    }

    // Rings spin slowly; pulse brighter when the stamp lands
    const pulse = s > 0 && s < 1 ? 1 : Math.max(0, 1 - phase(t, 4.9, 5.8));
    if (ring1.current) {
      ring1.current.rotation.z += delta * 0.25;
      (ring1.current.material as THREE.MeshBasicMaterial).opacity = 0.22 + pulse * 0.35;
    }
    if (ring2.current) {
      ring2.current.rotation.z -= delta * 0.15;
      ring2.current.rotation.x = 1.15 + Math.sin(elapsed * 0.3) * 0.08;
    }
  });

  return (
    <group ref={root}>
      {/* Background stack of invoices waiting their turn */}
      {[0, 1].map((i) => (
        <Float key={i} speed={1.2 + i * 0.3} rotationIntensity={0.25} floatIntensity={0.6}>
          <mesh position={[0.55 + i * 0.7, 0.35 - i * 0.55, -1.4 - i * 0.9]} rotation={[0.08, -0.45, 0.08 - i * 0.05]}>
            <planeGeometry args={[2.15, 2.9]} />
            <meshBasicMaterial map={tex.invoices[(index + i + 1) % 3]} transparent opacity={0.35 - i * 0.12} toneMapped={false} />
          </mesh>
        </Float>
      ))}

      {/* Rings */}
      <mesh ref={ring1} position={[-0.6, 0, -0.3]}>
        <torusGeometry args={[2.25, 0.012, 16, 160]} />
        <meshBasicMaterial color="#5B8CFF" transparent opacity={0.25} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>
      <mesh ref={ring2} position={[-0.6, -0.1, -0.2]} rotation={[1.15, 0.2, 0]}>
        <torusGeometry args={[2.75, 0.008, 16, 200]} />
        <meshBasicMaterial color="#7C6CFF" transparent opacity={0.35} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>

      {/* The main invoice */}
      <group ref={card}>
        <RoundedBox args={[2.2, 2.95, 0.05]} radius={0.06} smoothness={4} position={[0, 0, -0.03]}>
          <meshStandardMaterial color="#CBD5F5" roughness={0.4} metalness={0.1} />
        </RoundedBox>
        <mesh>
          <planeGeometry args={[2.15, 2.9]} />
          <meshBasicMaterial ref={cardMat} map={tex.invoices[index]} transparent toneMapped={false} />
        </mesh>
        <mesh ref={beam} position={[0, 1.5, 0.03]}>
          <planeGeometry args={[2.5, 0.55]} />
          <meshBasicMaterial map={tex.beam} transparent opacity={0} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
        </mesh>
        <mesh ref={stamp} position={[0.55, -0.55, 0.06]} scale={0.001}>
          <planeGeometry args={[1.05, 1.05]} />
          <meshBasicMaterial ref={stampMat} map={tex.stampOk} transparent opacity={0} depthWrite={false} toneMapped={false} />
        </mesh>
      </group>

      {/* Data chips */}
      {[0, 1, 2].map((i) => (
        <mesh key={i} ref={(m) => { chips.current[i] = m; }}>
          <planeGeometry args={[1.45, 0.42]} />
          <meshBasicMaterial map={tex.chips[i]} transparent opacity={0} depthWrite={false} toneMapped={false} />
        </mesh>
      ))}

      <Sparkles count={70} scale={[7, 5, 4]} size={2.2} speed={0.35} color="#8FB0FF" opacity={0.7} />
    </group>
  );
}

export default function HeroScene() {
  const [fontsReady, setFontsReady] = useState(false);
  useEffect(() => {
    // Canvas textures need the fonts loaded first, or they'd draw in a fallback font
    document.fonts.ready.then(() => setFontsReady(true));
  }, []);
  if (!fontsReady) return null;

  return (
    <Canvas
      dpr={[1, 2]}
      camera={{ position: [0, 0, 6.6], fov: 42 }}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      style={{ background: "transparent" }}
    >
      <ambientLight intensity={0.9} />
      <directionalLight position={[3, 4, 5]} intensity={1.2} color="#C7D6FF" />
      <pointLight position={[-3, -2, 2]} intensity={8} color="#5B8CFF" />
      <Scene />
    </Canvas>
  );
}

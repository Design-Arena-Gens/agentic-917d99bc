"use client";

import dynamic from 'next/dynamic';
import { useMemo } from 'react';

const Generator = dynamic(() => import("../components/Generator"), { ssr: false });

export default function Page() {
  const example = useMemo(() => `Title: How to Brew the Perfect Cup of Coffee\n\nIntro: Brewing great coffee is both art and science. In this video, you'll learn the essential steps to make caf?-quality coffee at home.\n\nStep 1: Choose freshly roasted beans and grind them just before brewing.\nStep 2: Use filtered water heated to about 96?C (205?F).\nStep 3: Measure your coffee and water at a 1:16 ratio.\nStep 4: Bloom the grounds for 30 seconds to release CO?.\nStep 5: Pour slowly in circles for even extraction.\n\nOutro: Enjoy your perfect cup and experiment with grind size and ratios!`, []);

  return (
    <main>
      <section style={{ background: 'linear-gradient(180deg, rgba(124,58,237,0.12), rgba(34,211,238,0.08))', border: '1px solid #1f2937', borderRadius: 16, padding: 16, marginBottom: 24 }}>
        <h1 style={{ fontSize: 28, margin: 0, marginBottom: 6 }}>From script to published YouTube video</h1>
        <p style={{ color: '#9ca3af', margin: 0 }}>Paste your script, then generate visuals, AI voice-over, music, SEO, and upload.</p>
      </section>
      <Generator example={example} />
    </main>
  );
}

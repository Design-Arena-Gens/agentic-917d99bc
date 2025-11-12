export const metadata = {
  title: "Agentic YouTube Creator",
  description: "Automate YouTube videos from a script"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: 'ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto', background: '#0b0f1a', color: '#e6e6e6', margin: 0 }}>
        <div style={{ maxWidth: 980, margin: '0 auto', padding: '24px 16px' }}>
          <header style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
            <div style={{ width: 36, height: 36, borderRadius: 8, background: 'linear-gradient(135deg, #7c3aed, #22d3ee)' }} />
            <div>
              <div style={{ fontWeight: 700, fontSize: 20 }}>Agentic YouTube Creator</div>
              <div style={{ color: '#9ca3af', fontSize: 13 }}>Script ? Voice-over ? Visuals ? Music ? SEO ? Upload</div>
            </div>
          </header>
          {children}
          <footer style={{ marginTop: 40, color: '#6b7280', fontSize: 12 }}>
            Built for automated content creation. Ensure you have rights to assets you upload.
          </footer>
        </div>
      </body>
    </html>
  );
}

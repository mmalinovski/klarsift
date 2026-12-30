import { ImageResponse } from "next/og";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Klarsift — EU CRA Reachability, BSI SBOM & OpenVEX Autopilot";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          height: "100%",
          width: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#090b10",
          color: "#f1f5f9",
          padding: "64px",
          fontFamily: "sans-serif",
          border: "2px solid #1e293b",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
            <div
              style={{
                width: "48px",
                height: "48px",
                borderRadius: "12px",
                background: "linear-gradient(135deg, #0f172a 0%, #090d16 100%)",
                border: "2px solid rgba(56, 189, 248, 0.55)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <svg width="34" height="34" viewBox="0 0 32 32" fill="none">
                <circle cx="23.5" cy="9.5" r="1.2" fill="#64748b" />
                <circle cx="19.5" cy="8.5" r="0.95" fill="#475569" />
                <path d="M10.25 8.25V23.75" stroke="#38bdf8" strokeWidth="3.2" strokeLinecap="round" />
                <path d="M22.25 10.25L14.25 16" stroke="#7dd3fc" strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M14.25 16L22.5 23.5" stroke="#34d399" strokeWidth="3.1" strokeLinecap="round" strokeLinejoin="round" />
                <circle cx="14.25" cy="16" r="2.35" fill="#34d399" />
              </svg>
            </div>
            <span style={{ fontSize: "30px", fontWeight: 700, letterSpacing: "-0.02em" }}>
              Klarsift
            </span>
            <span
              style={{
                fontSize: "18px",
                color: "#64748b",
                marginLeft: "4px",
              }}
            >
              klarsift.com
            </span>
          </div>
          <div
            style={{
              padding: "8px 18px",
              borderRadius: "999px",
              border: "1px solid rgba(251, 191, 36, 0.4)",
              backgroundColor: "rgba(251, 191, 36, 0.1)",
              color: "#fcd34d",
              fontSize: "18px",
            }}
          >
            EU CRA Full Deadline: Dec 11, 2027
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
          <div style={{ display: "flex", flexDirection: "column", fontSize: "56px", fontWeight: 800, lineHeight: 1.1, letterSpacing: "-0.03em" }}>
            <span>Docker cleans your base OS.</span>
            <span style={{ color: "#38bdf8" }}>Klarsift handles your app code.</span>
          </div>
          <div style={{ fontSize: "26px", color: "#94a3b8", lineHeight: 1.4 }}>
            Zero-install JS/TS, Python, Go, Rust &amp; Java reachability, BSI CycloneDX 1.7 SBOMs,
            OpenVEX v0.2.0 drafts, and 24h ENISA KEV alerts in 15 seconds.
          </div>
        </div>

        <div style={{ display: "flex", gap: "24px" }}>
          {[
            { label: "KEV False Alarms Cut", value: "89% Pruned", color: "#34d399" },
            { label: "Languages Supported", value: "5 Stacks · 0 Install", color: "#38bdf8" },
            { label: "EU CRA Artifacts", value: "SBOM + OpenVEX + ENISA", color: "#f8fafc" },
          ].map((stat) => (
            <div
              key={stat.label}
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                backgroundColor: "#10131b",
                border: "1px solid #232a3b",
                borderRadius: "14px",
                padding: "20px 24px",
              }}
            >
              <span style={{ fontSize: "16px", color: "#94a3b8" }}>{stat.label}</span>
              <span style={{ fontSize: "28px", fontWeight: 700, color: stat.color, marginTop: "6px" }}>
                {stat.value}
              </span>
            </div>
          ))}
        </div>
      </div>
    ),
    { ...size }
  );
}

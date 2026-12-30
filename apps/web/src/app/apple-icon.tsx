import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "linear-gradient(135deg, #0f172a 0%, #090d16 100%)",
          borderRadius: "38px",
        }}
      >
        <svg width="144" height="144" viewBox="0 0 32 32" fill="none">
          <circle cx="23.5" cy="9.5" r="1.2" fill="#64748b" />
          <circle cx="19.5" cy="8.5" r="0.95" fill="#475569" />
          <path d="M10.25 8.25V23.75" stroke="#38bdf8" strokeWidth="3.2" strokeLinecap="round" />
          <path
            d="M22.25 10.25L14.25 16"
            stroke="#7dd3fc"
            strokeWidth="2.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M14.25 16L22.5 23.5"
            stroke="#34d399"
            strokeWidth="3.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="14.25" cy="16" r="2.35" fill="#34d399" />
        </svg>
      </div>
    ),
    { ...size }
  );
}

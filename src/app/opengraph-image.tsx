import { ImageResponse } from "next/og";

export const alt = "Cutsroom — Long footage in. Sharp clips out.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 80px",
          background: "linear-gradient(135deg, #090b0f 0%, #141821 58%, #2a1410 100%)",
          color: "#f3f5fa",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div
            style={{
              width: 54,
              height: 54,
              borderRadius: 16,
              background: "#ff5a3c",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 30,
              fontWeight: 800,
              color: "#1a0703",
            }}
          >
            C
          </div>
          <div style={{ fontSize: 34, fontWeight: 700, letterSpacing: "-0.02em" }}>Cutsroom</div>
        </div>

        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 48 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 22, maxWidth: 760 }}>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                fontSize: 74,
                fontWeight: 800,
                lineHeight: 1.02,
                letterSpacing: "-0.04em",
              }}
            >
              <span>Long footage in.</span>
              <span>Sharp clips out.</span>
            </div>
            <div style={{ fontSize: 28, color: "#b7c0d2", lineHeight: 1.35 }}>
              Vertical 1080×1920 clips with captions, a content calendar and direct scheduling.
            </div>
          </div>
          <div
            style={{
              width: 250,
              height: 440,
              borderRadius: 32,
              border: "3px solid rgba(255,255,255,0.16)",
              background: "linear-gradient(180deg, #242b39, #141821)",
              display: "flex",
              flexDirection: "column",
              justifyContent: "flex-end",
              padding: 22,
              gap: 10,
            }}
          >
            <div style={{ height: 14, width: "82%", borderRadius: 99, background: "#ff5a3c" }} />
            <div style={{ height: 12, width: "64%", borderRadius: 99, background: "rgba(255,255,255,0.45)" }} />
            <div style={{ height: 12, width: "48%", borderRadius: 99, background: "rgba(255,255,255,0.25)" }} />
          </div>
        </div>

        <div style={{ display: "flex", gap: 28, fontSize: 24, color: "#ff8a70", fontWeight: 600 }}>
          <span>Upload once</span>
          <span>·</span>
          <span>Auto-cut vertical clips</span>
          <span>·</span>
          <span>Schedule &amp; publish</span>
        </div>
      </div>
    ),
    size,
  );
}

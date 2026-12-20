import type { CSSProperties } from "react";
import { Play } from "lucide-react";

const wave = [30, 54, 38, 72, 46, 88, 60, 34, 78, 52, 96, 44, 68, 36, 82, 58, 92, 48, 70, 40, 86, 62, 50, 76, 42, 64, 34, 56, 80, 46, 60, 36];

const clips = [
  { time: "0:00–0:15", label: "01", caption: "The hook", position: "22% 48%" },
  { time: "0:06–0:21", label: "02", caption: "The turn", position: "50% 42%" },
  { time: "0:12–0:24", label: "03", caption: "The payoff", position: "80% 50%" },
];

export function HeroCutStage() {
  return (
    <div
      className="cut-stage"
      role="img"
      aria-label="Animated preview of Cutsroom: a filmmaker's footage is scanned, three moments are marked on the timeline, and three vertical clips appear in the outbox."
    >
      <div className="cut-stage__glow" aria-hidden="true" />
      <div className="cut-stage__bar" aria-hidden="true">
        <div className="cut-stage__file">
          <span className="cut-stage__dot" />
          behind_the_scenes.mp4
          <span className="cut-stage__meta">00:24:08</span>
        </div>
        <span className="cut-stage__live">
          <span />
          Scanning
        </span>
      </div>

      <div className="cut-stage__source" aria-hidden="true">
        <img
          src="/stock/behind-camera.jpg"
          alt=""
          width={1280}
          height={854}
          loading="eager"
          decoding="async"
        />
        <div className="cut-stage__shade" />
        <span className="cut-stage__tag cut-stage__tag--a">Strong moment</span>
        <span className="cut-stage__tag cut-stage__tag--b">Strong moment</span>
        <span className="cut-stage__scan" />
        <span className="cut-stage__focus" />
        <span className="cut-stage__tc">
          <Play size={10} fill="currentColor" />
          00:12:07 / 00:24:08
        </span>
      </div>

      <div className="cut-stage__wave" aria-hidden="true">
        {wave.map((height, index) => (
          <span key={index} style={{ "--h": `${height}%`, "--i": index } as CSSProperties} />
        ))}
      </div>

      <div className="cut-stage__track" aria-hidden="true">
        <span className="cut-stage__range" />
        <span className="cut-stage__marker cut-stage__marker--a" />
        <span className="cut-stage__marker cut-stage__marker--b" />
        <span className="cut-stage__marker cut-stage__marker--c" />
        <span className="cut-stage__playhead" />
      </div>

      <div className="cut-stage__out" aria-hidden="true">
        <div className="cut-stage__out-head">
          <span>Outbox</span>
          <span className="cut-stage__count">3 clips ready</span>
        </div>
        <div className="cut-stage__clips">
          {clips.map((clip, index) => (
            <div key={clip.label} className="cut-stage__clip" style={{ "--n": index } as CSSProperties}>
              <div className="cut-stage__thumb">
                <img
                  src="/stock/behind-camera.jpg"
                  alt=""
                  width={1280}
                  height={854}
                  loading="eager"
                  decoding="async"
                  style={{ objectPosition: clip.position }}
                />
                <span className="cut-stage__clip-no">{clip.label}</span>
                <span className="cut-stage__clip-time">{clip.time}</span>
              </div>
              <p>{clip.caption}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

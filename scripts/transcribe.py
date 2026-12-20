"""Transcribe an audio file with faster-whisper and write JSON segments.

Usage: python3 scripts/transcribe.py --audio in.wav --out out.json [--model base] [--language en]
"""

import argparse
import json
import os
import sys


def main() -> int:
    # Some networks block the Hugging Face xet bridge; the regular download endpoint works there.
    os.environ.setdefault("HF_HUB_DISABLE_XET", "1")
    parser = argparse.ArgumentParser()
    parser.add_argument("--audio", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--model", default=os.environ.get("WHISPER_MODEL", "base"))
    parser.add_argument("--language", default=None)
    parser.add_argument("--threads", type=int, default=max(1, min(8, os.cpu_count() or 4)))
    parser.add_argument("--cache", default=None)
    args = parser.parse_args()

    from faster_whisper import WhisperModel

    model = WhisperModel(
        args.model,
        device="cpu",
        compute_type="int8",
        cpu_threads=args.threads,
        download_root=args.cache,
    )

    segments, info = model.transcribe(
        args.audio,
        language=args.language or None,
        vad_filter=True,
        vad_parameters={"min_silence_duration_ms": 400},
        beam_size=1,
        condition_on_previous_text=False,
        word_timestamps=False,
    )

    collected = []
    for segment in segments:
        text = segment.text.strip()
        if not text:
            continue
        collected.append(
            {
                "start": round(float(segment.start), 2),
                "end": round(float(segment.end), 2),
                "text": text,
            }
        )

    payload = {
        "language": getattr(info, "language", None),
        "language_probability": round(float(getattr(info, "language_probability", 0) or 0), 3),
        "segments": collected,
    }
    with open(args.out, "w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False)
    print(f"transcribed {len(collected)} segments", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

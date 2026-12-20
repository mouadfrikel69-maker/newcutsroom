import { Scissors } from "lucide-react";

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <a href="/" className={`brand${light ? " brand--light" : ""}`} aria-label="Cutsroom home">
      <span className="brand__mark" aria-hidden="true">
        <Scissors size={18} strokeWidth={2.5} />
      </span>
      <span className="brand__word">Cutsroom</span>
    </a>
  );
}

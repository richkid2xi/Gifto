import type { CSSProperties } from "react";

export default function Confetti() {
  return (
    <div className="claim-confetti" aria-hidden="true">
      {Array.from({ length: 18 }, (_, index) => (
        <i key={index} style={{ "--i": index } as CSSProperties} />
      ))}
    </div>
  );
}

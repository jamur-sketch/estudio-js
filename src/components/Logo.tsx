/** Cubo da marca Estúdio JS: topo verde-limão e camadas de impressão nas laterais. */
export function Cube({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="8 8 84 92" aria-hidden="true">
      <path d="M50 10 90 30 50 50 10 30Z" fill="#c6f22e" />
      <path d="M10 30 50 50v48L10 78Z" fill="#f4f4f4" />
      <path d="M50 50 90 30v48L50 98Z" fill="#6e6e6e" />
      <path d="M10 40 50 60M10 50 50 70M10 60 50 80M10 70 50 90" stroke="#bdbdbd" strokeWidth="1.6" />
      <path d="M50 60 90 40M50 70 90 50M50 80 90 60M50 90 90 70" stroke="#5a5a5a" strokeWidth="1.6" />
      <path d="M50 50v48M10 30 50 50 90 30" stroke="#121212" strokeWidth="2.2" fill="none" />
    </svg>
  );
}

export function Logo({ size = "md" }: { size?: "md" | "lg" }) {
  const lg = size === "lg";
  return (
    <div className={`flex items-center ${lg ? "flex-col gap-4 text-center" : "gap-3"}`}>
      <Cube size={lg ? 72 : 30} />
      <div className="leading-tight">
        <p className={`font-bold tracking-tight text-slate-900 ${lg ? "text-3xl" : "text-lg"}`}>
          Estúdio <span className="text-brand-600">JS</span>
        </p>
        <p className={`font-medium uppercase text-slate-400 ${lg ? "mt-2 text-xs tracking-[0.35em]" : "text-[10px] tracking-[0.25em]"}`}>Impressão 3D</p>
      </div>
    </div>
  );
}

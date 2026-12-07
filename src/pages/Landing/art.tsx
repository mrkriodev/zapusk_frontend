// Графика лендинга: собственные SVG без растров и внешних библиотек (редизайн 07.12).
// Всё декоративное — aria-hidden; цвета берутся из currentColor и переменных landing.css (светлая и тёмная тема),
// движение — только CSS-анимации, которые выключаются при prefers-reduced-motion.
// id внутри SVG фиксированные: каждая иллюстрация встречается на странице один раз.

const CX = 340;

/** Профиль камеры и сопла ЖРД: радиус по высоте y (камера → сужение → критика → колокол) */
function radius(y: number) {
  if (y <= 170) return 78;
  if (y <= 240) {
    const t = (y - 170) / 70;
    return 30 + (78 - 30) * (1 + Math.cos(Math.PI * t)) / 2;
  }
  const t = Math.min(1, (y - 240) / 260);
  return 30 + (150 - 30) * (1 - Math.pow(1 - t, 1.8));
}

const TOP = 60;
const EXIT = 500;
const f1 = (n: number) => Math.round(n * 10) / 10;

function profilePath(side: 1 | -1) {
  const pts: string[] = [];
  for (let y = TOP; y <= EXIT; y += 5) pts.push(`${f1(CX + side * radius(y))} ${y}`);
  return "M" + pts.join(" L");
}

/** Меридианы оболочки: θ от −80° до 80°, проекция x = cx + r·sinθ */
const MERIDIANS = Array.from({ length: 9 }, (_, i) => {
  const th = ((i - 4) * 20 * Math.PI) / 180;
  const pts: string[] = [];
  for (let y = TOP; y <= EXIT; y += 5) pts.push(`${f1(CX + radius(y) * Math.sin(th))} ${f1(y + radius(y) * 0.16 * Math.cos(th))}`);
  return { d: "M" + pts.join(" L"), o: 0.25 + 0.55 * Math.cos(th) };
});

/** Кольца (изолинии) — эллипсы с переменным шагом: гуще у критического сечения */
const RINGS = [64, 90, 120, 150, 170, 190, 210, 228, 240, 256, 280, 310, 345, 385, 430, 470, 500].map((y) => ({ y, r: radius(y) }));

/** Воксели левой половины: геометрия «собирается» из данных. Псевдослучайная, но детерминированная заливка. */
const VOX = 12;
const VOXELS = (() => {
  const out: { x: number; y: number; o: number }[] = [];
  for (let y = TOP + 4; y < EXIT - VOX; y += VOX) {
    const r = Math.min(radius(y), radius(y + VOX));
    for (let x = CX - VOX; x > CX - r; x -= VOX) {
      const h = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      const v = h - Math.floor(h);
      if (v < 0.18) continue;
      out.push({ x: x + 1, y: y + 1, o: 0.12 + v * 0.5 });
    }
  }
  return out;
})();

const FLOWS = [96, 150, 214, 300, 380, 450];

/** Первый экран: камера и сопло ЖРД — слева воксели и входящий поток данных, справа каркас оболочки, снизу свечение */
export function HeroArt() {
  return (
    <svg viewBox="0 0 600 560" className="lp-art-svg block h-auto w-full" aria-hidden="true" focusable="false">
      <defs>
        <pattern id="lp-hero-grid" width="20" height="20" patternUnits="userSpaceOnUse">
          <path d="M20 0H0V20" fill="none" stroke="currentColor" strokeWidth="0.6" />
        </pattern>
        <radialGradient id="lp-hero-fade" cx="55%" cy="50%" r="60%">
          <stop offset="0" stopColor="#fff" stopOpacity="1" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <mask id="lp-hero-mask"><rect width="600" height="560" fill="url(#lp-hero-fade)" /></mask>
        <linearGradient id="lp-hero-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="currentColor" stopOpacity="0.16" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0.02" />
        </linearGradient>
        <radialGradient id="lp-hero-plume" cx="50%" cy="0%" r="100%">
          <stop offset="0" stopColor="currentColor" stopOpacity="0.55" />
          <stop offset="0.45" stopColor="currentColor" stopOpacity="0.14" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="lp-hero-flow" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="currentColor" stopOpacity="0" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0.9" />
        </linearGradient>
        <filter id="lp-hero-glow" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="2.4" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
        <clipPath id="lp-hero-left"><rect x="0" y="0" width={CX} height="560" /></clipPath>
      </defs>

      <rect width="600" height="560" fill="url(#lp-hero-grid)" mask="url(#lp-hero-mask)" className="lp-grid" />

      {/* Поток данных: описание задачи втекает в геометрию */}
      <g className="lp-flow">
        {FLOWS.map((y) => {
          const end = CX - radius(y) - 14;
          return (
            <g key={y}>
              <path d={`M0 ${y} H${f1(end)}`} stroke="url(#lp-hero-flow)" strokeWidth="1" fill="none" opacity="0.55" />
              <path d={`M0 ${y} H${f1(end)}`} stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round"
                className="lp-dash" />
              <circle cx={f1(end)} cy={y} r="2.6" fill="currentColor" className="lp-node" />
            </g>
          );
        })}
      </g>

      {/* Свечение выхода сопла */}
      <ellipse cx={CX} cy={EXIT + 6} rx="170" ry="58" fill="url(#lp-hero-plume)" className="lp-plume" />

      {/* Тело: заливка профиля */}
      <path d={`${profilePath(-1)} L${f1(CX + radius(EXIT))} ${EXIT} ${profilePath(1).slice(1).split(" L").reverse().join(" L")} Z`}
        fill="url(#lp-hero-body)" />

      {/* Воксели слева */}
      <g clipPath="url(#lp-hero-left)" className="lp-voxels">
        {VOXELS.map((v) => (
          <rect key={`${v.x}-${v.y}`} x={v.x} y={v.y} width={VOX - 2} height={VOX - 2} rx="1.5" fill="currentColor" opacity={f1(v.o * 10) / 10} />
        ))}
      </g>

      {/* Каркас справа: меридианы и кольца */}
      <g filter="url(#lp-hero-glow)" fill="none" stroke="currentColor">
        {MERIDIANS.slice(4).map((m, i) => <path key={i} d={m.d} strokeWidth="1" opacity={f1(m.o)} />)}
        {RINGS.map(({ y, r }) => (
          <path key={y} d={`M${f1(CX)} ${f1(y + r * 0.16)} A${f1(r)} ${f1(r * 0.16)} 0 0 0 ${f1(CX + r)} ${y}`} strokeWidth="1" opacity="0.7" />
        ))}
        {RINGS.map(({ y, r }) => (
          <path key={`b${y}`} d={`M${f1(CX + r)} ${y} A${f1(r)} ${f1(r * 0.16)} 0 0 0 ${f1(CX)} ${f1(y - r * 0.16)}`} strokeWidth="0.8" opacity="0.28" strokeDasharray="3 4" />
        ))}
        <path d={profilePath(1)} strokeWidth="1.8" />
        <path d={profilePath(-1)} strokeWidth="1.4" opacity="0.6" />
        <path d={`M${CX - 78} ${TOP} H${CX + 78}`} strokeWidth="1.8" />
        {/* Смесительная головка и подводы компонентов */}
        <path d={`M${CX - 78} ${TOP} C${CX - 78} ${TOP - 30} ${CX + 78} ${TOP - 30} ${CX + 78} ${TOP}`} strokeWidth="1.4" />
        <path d={`M${CX - 40} ${TOP - 20} V22 H${CX - 110} M${CX + 40} ${TOP - 20} V30 H${CX + 120}`} strokeWidth="1.2" opacity="0.7" />
        <path d={`M${CX - 70} ${170} H${CX - 104} V${118} M${CX + 70} ${170} H${CX + 104} V${118}`} strokeWidth="1" opacity="0.45" />
        <path d={`M${CX - 150} ${EXIT} A150 24 0 0 0 ${CX + 150} ${EXIT}`} strokeWidth="1.6" />
        <path d={`M${CX - 150} ${EXIT} A150 24 0 0 1 ${CX + 150} ${EXIT}`} strokeWidth="0.9" opacity="0.4" />
      </g>

      {/* Ось и сканирующий слой (как лазер SLM) */}
      <path d={`M${CX} 30 V540`} stroke="currentColor" strokeWidth="0.8" strokeDasharray="10 4 2 4" opacity="0.45" />
      <g className="lp-scan">
        <path d={`M${CX - 190} 120 H${CX + 190}`} stroke="currentColor" strokeWidth="1.2" opacity="0.8" />
        <rect x={CX - 190} y="112" width="380" height="16" fill="currentColor" opacity="0.07" />
      </g>

      {/* Размерные линии без чисел: критическое сечение и выход */}
      <g stroke="currentColor" fill="none" strokeWidth="0.9" opacity="0.75">
        <path d={`M${CX - 30} 240 H${CX + 30}`} />
        <path d={`M${CX - 30} 235 V245 M${CX + 30} 235 V245`} />
        <path d={`M${CX + 30} 240 L${CX + 70} 214 H${CX + 140}`} />
        <circle cx={CX + 150} cy="214" r="9" />
        <path d={`M${CX + 144} 220 L${CX + 156} 208`} />
        <path d={`M${CX - 150} 532 H${CX + 150} M${CX - 150} 526 V538 M${CX + 150} 526 V538`} />
      </g>

      {/* HUD: уголки рамки и оси */}
      <g stroke="currentColor" strokeWidth="1.4" fill="none" opacity="0.8">
        <path d="M14 40 V14 H40" /><path d="M560 14 H586 V40" /><path d="M14 520 V546 H40" /><path d="M586 520 V546 H560" />
      </g>
      <g stroke="currentColor" strokeWidth="1.2" fill="none" opacity="0.7" transform="translate(40 470)">
        <path d="M0 40 H34" /><path d="M0 40 V6" /><path d="M0 40 L-16 54" />
        <circle cx="0" cy="40" r="2.5" fill="currentColor" />
      </g>
      <g fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace" fontSize="11" fill="currentColor" letterSpacing="1">
        <g className="lp-chip" transform="translate(470 300)">
          <rect width="64" height="24" rx="12" fill="none" stroke="currentColor" opacity="0.7" />
          <text x="32" y="16" textAnchor="middle">STEP</text>
        </g>
        <g className="lp-chip" transform="translate(480 336)">
          <rect width="52" height="24" rx="12" fill="none" stroke="currentColor" opacity="0.7" />
          <text x="26" y="16" textAnchor="middle">STL</text>
        </g>
      </g>
    </svg>
  );
}

const glyph = "h-12 w-12 shrink-0";

/** Значки шагов «Как это работает»: описание → уточнение → модель → изготовление */
export function StepGlyph({ step }: { step: number }) {
  const common = { viewBox: "0 0 48 48", className: glyph, fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true, focusable: false };
  if (step === 0) return (
    <svg {...common}><rect x="6" y="9" width="36" height="30" rx="6" opacity="0.5" /><path d="M13 19h18M13 25h12" /><path d="M30 25v6" className="lp-caret" /></svg>
  );
  if (step === 1) return (
    <svg {...common}><circle cx="12" cy="14" r="3.5" /><circle cx="36" cy="24" r="3.5" /><circle cx="16" cy="35" r="3.5" /><path d="M15.5 14H26l6.5 8M19.5 35H26l7-8.5" opacity="0.6" /><path d="M8 24h20" opacity="0.4" strokeDasharray="2 3" /></svg>
  );
  if (step === 2) return (
    <svg {...common}><path d="M24 6 40 15v18L24 42 8 33V15z" /><path d="M8 15l16 9 16-9M24 24v18" opacity="0.6" /><path d="M16 10.5 32 19.5M32 10.5 16 19.5" opacity="0.3" /></svg>
  );
  return (
    <svg {...common}><path d="M24 4v14" className="lp-beam" /><path d="M10 26l14-7 14 7-14 7z" /><path d="M10 32l14 7 14-7M10 38l14 7 14-7" opacity="0.55" /></svg>
  );
}

/** «Производителям»: стол SLM-принтера — решётчатая деталь растёт слоями, сверху лазер */
export function SlmArt() {
  const rows = 6;
  const cells = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < 5; c++) {
      const x = 70 + c * 32 + r * 0;
      const y = 196 - r * 22;
      cells.push(<path key={`${r}-${c}`} d={`M${x} ${y} l16 -11 l16 11 l-16 11z`} opacity={0.18 + r * 0.1} />);
    }
  }
  return (
    <svg viewBox="0 0 300 260" className="lp-art-svg block h-auto w-full" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="lp-slm-spot" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="currentColor" stopOpacity="0.8" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g fill="none" stroke="currentColor" strokeWidth="1.1">
        {/* стол и порошковая платформа */}
        <path d="M30 214 150 154 270 214 150 274z" opacity="0.35" />
        <path d="M30 214v10l120 60 120-60v-10" opacity="0.25" />
        {/* решётка детали */}
        <g>{cells}</g>
        <path d="M70 196V86M230 196V86M150 240V130" opacity="0.35" strokeDasharray="2 4" />
        {/* лазер и сканирующий луч */}
        <path d="M150 0V64" strokeWidth="1.6" className="lp-beam" />
        <path d="M150 64 196 86" strokeWidth="1.2" opacity="0.7" className="lp-beam" />
      </g>
      <circle cx="196" cy="86" r="18" fill="url(#lp-slm-spot)" className="lp-plume" />
      <circle cx="196" cy="86" r="2.5" fill="currentColor" />
    </svg>
  );
}

/** Финальный блок: орбитальные контуры и сетка на тёмном фоне */
export function OrbitArt() {
  return (
    <svg viewBox="0 0 1200 400" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" aria-hidden="true" focusable="false">
      <defs>
        <pattern id="lp-final-grid" width="32" height="32" patternUnits="userSpaceOnUse">
          <path d="M32 0H0V32" fill="none" stroke="#7cc2ff" strokeWidth="0.5" opacity="0.22" />
        </pattern>
        <radialGradient id="lp-final-glow" cx="50%" cy="100%" r="70%">
          <stop offset="0" stopColor="#1493ff" stopOpacity="0.45" />
          <stop offset="1" stopColor="#1493ff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="1200" height="400" fill="url(#lp-final-grid)" />
      <rect width="1200" height="400" fill="url(#lp-final-glow)" />
      <g fill="none" stroke="#7cc2ff" strokeWidth="1">
        <ellipse cx="600" cy="430" rx="560" ry="170" opacity="0.28" />
        <ellipse cx="600" cy="430" rx="420" ry="120" opacity="0.38" strokeDasharray="4 6" />
        <ellipse cx="600" cy="430" rx="280" ry="78" opacity="0.5" />
      </g>
      {/* Точка на орбите: SMIL без скриптов; при prefers-reduced-motion скрыта (landing.css) */}
      <circle r="3.5" fill="#bfe2ff" className="lp-orbit">
        <animateMotion dur="18s" repeatCount="indefinite" path="M40 430a560 170 0 1 1 1120 0a560 170 0 1 1 -1120 0" />
      </circle>
    </svg>
  );
}

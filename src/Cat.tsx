import type { Mood } from './report';

export type CatPose = Mood | 'waiting';

const FUR = '#4a5262';
const FUR_DARK = '#353b48';
const CREAM = '#f7ecd9';
const PINK = '#f29a9a';
const EYE = '#3fc1b0';
const INK = '#1d2230';

const LABELS: Record<CatPose, string> = {
  sunny: 'Whisker the cat in sunglasses, soaking up the sun',
  cloudy: 'Whisker the cat sitting calmly under the clouds',
  rainy: 'Whisker the cat in a yellow raincoat with the hood up',
  snowy: 'Whisker the cat in a striped scarf, catching snowflakes',
  cold: 'Whisker the cat bundled in a striped scarf, shivering',
  night: 'Whisker the cat asleep in a nightcap under the moon',
  waiting: 'Whisker the cat looking up, waiting for a forecast',
};

function OpenEyes({ lookUp = false }: { lookUp?: boolean }) {
  const dy = lookUp ? -3 : 0;
  return (
    <g className="cat-eyes">
      {[86, 134].map((cx) => (
        <g key={cx}>
          <ellipse cx={cx} cy={94} rx={9} ry={11} fill={EYE} />
          <ellipse cx={cx} cy={95 + dy} rx={3.4} ry={8} fill={INK} />
          <circle cx={cx + 3} cy={89 + dy} r={2.4} fill="#fff" />
        </g>
      ))}
    </g>
  );
}

function HalfLidEyes() {
  return (
    <g>
      <OpenEyes />
      {[86, 134].map((cx) => (
        <path key={cx} d={`M${cx - 11} 82 h22 v12 q-11 -4 -22 0 z`} fill={FUR} />
      ))}
    </g>
  );
}

function SleepyEyes() {
  return (
    <g stroke={INK} strokeWidth={3.5} strokeLinecap="round" fill="none">
      <path d="M77 95 q9 7 18 0" />
      <path d="M125 95 q9 7 18 0" />
    </g>
  );
}

function SquintEyes() {
  return (
    <g stroke={INK} strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" fill="none">
      <path d="M78 89 l12 6 l-12 6" />
      <path d="M142 89 l-12 6 l12 6" />
    </g>
  );
}

function Sunglasses() {
  return (
    <g>
      <path d="M97 92 q13 -6 26 0" stroke={INK} strokeWidth={4} fill="none" />
      <rect x={68} y={83} width={34} height={22} rx={9} fill={INK} />
      <rect x={118} y={83} width={34} height={22} rx={9} fill={INK} />
      <path d="M74 89 l9 -2" stroke="#8b93a7" strokeWidth={3} strokeLinecap="round" />
      <path d="M124 89 l9 -2" stroke="#8b93a7" strokeWidth={3} strokeLinecap="round" />
    </g>
  );
}

function Scarf() {
  return (
    <g>
      <path d="M62 126 Q110 150 158 126 L160 142 Q110 168 60 142 Z" fill="#d9483b" />
      <path d="M128 140 l18 -4 l6 50 l-18 4 z" fill="#d9483b" />
      <g stroke={CREAM} strokeWidth={4}>
        <path d="M80 136 l-2 12" />
        <path d="M100 141 l-1 12" />
        <path d="M120 141 l1 12" />
        <path d="M131 160 l17 -4" />
        <path d="M133 174 l17 -4" />
      </g>
      <g stroke="#d9483b" strokeWidth={3} strokeLinecap="round">
        <path d="M136 190 l-1 7" />
        <path d="M143 189 l0 7" />
        <path d="M150 187 l1 7" />
      </g>
    </g>
  );
}

function RaincoatBody() {
  return (
    <g>
      <path d="M60 160 Q58 120 110 118 Q162 120 160 160 Q160 196 110 198 Q60 196 60 160 Z" fill="#f4c430" />
      <path d="M110 122 V196" stroke="#d9a514" strokeWidth={3} />
      <circle cx={118} cy={140} r={3.5} fill="#d9a514" />
      <circle cx={118} cy={160} r={3.5} fill="#d9a514" />
      <circle cx={118} cy={180} r={3.5} fill="#d9a514" />
    </g>
  );
}

function Hood() {
  return (
    <path
      d="M50 110 C44 34, 176 34, 170 110 L158 108 C160 60, 60 60, 62 108 Z"
      fill="#f4c430"
      stroke="#d9a514"
      strokeWidth={2}
    />
  );
}

function Nightcap() {
  return (
    <g>
      <path d="M66 66 Q92 20 176 24 Q150 40 156 64 Q110 50 66 66 Z" fill="#6f7fd8" />
      <path d="M64 66 Q110 48 158 64 L160 74 Q110 58 62 76 Z" fill={CREAM} />
      <circle cx={180} cy={26} r={9} fill={CREAM} />
    </g>
  );
}

function Drops() {
  return (
    <g className="cat-fx cat-drops" fill="#5f8fd8">
      {[
        [22, 30],
        [196, 50],
        [30, 120],
        [200, 140],
        [14, 190],
        [186, 205],
      ].map(([x, y], i) => (
        <path key={i} d={`M${x} ${y} q-5 8 0 11 q5 -3 0 -11 z`} style={{ animationDelay: `${i * 0.25}s` }} />
      ))}
    </g>
  );
}

function Flakes() {
  return (
    <g className="cat-fx cat-flakes" stroke="#9fc3e6" strokeWidth={2.5} strokeLinecap="round">
      {[
        [24, 34],
        [198, 46],
        [16, 130],
        [204, 120],
        [30, 196],
        [192, 196],
      ].map(([x, y], i) => (
        <g key={i} style={{ animationDelay: `${i * 0.3}s` }}>
          <path d={`M${x - 6} ${y} h12 M${x} ${y - 6} v12 M${x - 4} ${y - 4} l8 8 M${x + 4} ${y - 4} l-8 8`} />
        </g>
      ))}
    </g>
  );
}

function SunBurst() {
  return (
    <g className="cat-fx cat-sun">
      <circle cx={190} cy={30} r={16} fill="#ffb627" />
      <g stroke="#ffb627" strokeWidth={4} strokeLinecap="round">
        {Array.from({ length: 8 }, (_, i) => {
          const a = (i * Math.PI) / 4;
          return (
            <path
              key={i}
              d={`M${190 + Math.cos(a) * 22} ${30 + Math.sin(a) * 22} L${190 + Math.cos(a) * 29} ${30 + Math.sin(a) * 29}`}
            />
          );
        })}
      </g>
    </g>
  );
}

function MoonAndZs() {
  return (
    <g>
      <path d="M30 22 a20 20 0 1 0 22 28 a16 16 0 1 1 -22 -28 z" fill="#f7e27a" />
      <g className="cat-fx cat-z" fill={CREAM} fontFamily="Fraunces, serif" fontWeight={900}>
        <text x={168} y={64} fontSize={18}>z</text>
        <text x={182} y={46} fontSize={13}>z</text>
      </g>
      <circle cx={196} cy={100} r={2} fill={CREAM} />
      <circle cx={22} cy={120} r={1.6} fill={CREAM} />
      <circle cx={60} cy={14} r={1.6} fill={CREAM} />
    </g>
  );
}

function CloudPuff() {
  return (
    <g className="cat-fx cat-cloud" fill="#ffffff" opacity={0.9}>
      <path d="M160 46 a14 14 0 0 1 26 -6 a11 11 0 0 1 16 12 a9 9 0 0 1 -2 18 h-40 a12 12 0 0 1 0 -24 z" />
    </g>
  );
}

export function Cat({ pose }: { pose: CatPose }) {
  const bundled = pose === 'cold' || pose === 'snowy';
  return (
    <svg className={`cat cat--${pose}`} viewBox="0 0 220 220" role="img" aria-label={LABELS[pose]}>
      {pose === 'sunny' && <SunBurst />}
      {pose === 'cloudy' && <CloudPuff />}
      {pose === 'night' && <MoonAndZs />}

      <g className="cat-body">
        {/* tail */}
        <path
          className="cat-tail"
          d="M150 182 C196 176 204 126 178 110 C168 104 160 114 170 120 C186 130 182 164 146 168"
          fill={FUR}
        />
        <path d="M184 128 l10 -3 M186 146 l10 1 M180 162 l8 5" stroke={FUR_DARK} strokeWidth={4} strokeLinecap="round" />

        {/* body */}
        <ellipse cx={110} cy={160} rx={52} ry={42} fill={FUR} />
        <ellipse cx={110} cy={166} rx={25} ry={30} fill={CREAM} />
        {pose === 'rainy' && <RaincoatBody />}
        <ellipse cx={88} cy={199} rx={15} ry={8} fill={CREAM} />
        <ellipse cx={132} cy={199} rx={15} ry={8} fill={CREAM} />

        {/* head */}
        <g className="cat-head">
          {pose === 'rainy' && <Hood />}
          <path d="M60 78 L66 26 L102 54 Z" fill={FUR} />
          <path d="M70 66 L72 40 L92 56 Z" fill={PINK} />
          {/* right ear has Whisker's signature notch */}
          <path d="M160 78 L154 26 L147 36 L152 41 L118 54 Z" fill={FUR} />
          <path d="M150 66 L148 44 L130 56 Z" fill={PINK} />
          <ellipse cx={110} cy={98} rx={56} ry={46} fill={FUR} />
          {/* tabby forehead stripes */}
          <g stroke={FUR_DARK} strokeWidth={5} strokeLinecap="round">
            <path d="M110 56 v14" />
            <path d="M96 58 l3 11" />
            <path d="M124 58 l-3 11" />
          </g>
          <path d="M54 100 h12 M54 110 h10 M166 100 h-12 M166 110 h-10" stroke={FUR_DARK} strokeWidth={4} strokeLinecap="round" />

          {pose === 'night' && <Nightcap />}

          <ellipse cx={110} cy={116} rx={22} ry={14} fill={CREAM} />

          {pose === 'sunny' && <Sunglasses />}
          {pose === 'cloudy' && <OpenEyes />}
          {pose === 'waiting' && <OpenEyes lookUp />}
          {pose === 'rainy' && <HalfLidEyes />}
          {bundled && <SquintEyes />}
          {pose === 'night' && <SleepyEyes />}

          {bundled && (
            <g fill={PINK} opacity={0.7}>
              <ellipse cx={74} cy={112} rx={8} ry={5} />
              <ellipse cx={146} cy={112} rx={8} ry={5} />
            </g>
          )}

          <path d="M104 107 h12 l-6 6 z" fill={PINK} />
          <path
            d={pose === 'sunny' ? 'M110 113 q-6 10 -13 3 M110 113 q6 10 13 3' : 'M110 113 q-5 6 -10 3 M110 113 q5 6 10 3'}
            stroke={INK}
            strokeWidth={2.5}
            fill="none"
            strokeLinecap="round"
          />
          <g stroke={CREAM} strokeWidth={1.8} strokeLinecap="round" opacity={0.9}>
            <path d="M90 114 l-30 -4 M90 119 l-30 3" />
            <path d="M130 114 l30 -4 M130 119 l30 3" />
          </g>
        </g>
        {bundled && <Scarf />}
      </g>

      {pose === 'rainy' && <Drops />}
      {pose === 'snowy' && <Flakes />}
      {pose === 'cold' && (
        <g stroke={INK} strokeWidth={2.5} strokeLinecap="round" opacity={0.5} className="cat-fx cat-shiver">
          <path d="M40 140 q-6 6 0 12 q6 6 0 12" fill="none" />
          <path d="M180 140 q6 6 0 12 q-6 6 0 12" fill="none" />
        </g>
      )}
    </svg>
  );
}

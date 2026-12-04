// Стикеры в стиле Grove Street: плоские векторные рисунки в палитре приложения.
// Каждый стикер — SVG 120×120, поэтому одинаково чётко выглядит и в списке, и в сообщении.
import StreetSign from './StreetSign';

const INK = '#111510';
const CREAM = '#E5E5D5';
const GREEN = '#4D8B43';
const DEEP = '#243D27';
const SOFT = '#86C176';
const OLIVE = '#777D43';
const SKIN = '#D9A983';
const SKIN_LIGHT = '#E6B896';
const DISPLAY = 'var(--font-display)';
const OUTLINE = { stroke: INK, strokeWidth: 3, strokeLinejoin: 'round' };
const DOTS = [[44, 40], [76, 40], [60, 58], [40, 66], [80, 66], [50, 84], [70, 84]];

function define(id, label, draw) {
  function Sticker(props) {
    return (
      <svg viewBox="0 0 120 120" role="img" aria-label={label} {...props}>
        {draw()}
      </svg>
    );
  }
  return { id, label, Sticker };
}

export const STICKERS = [
  define('bandana', 'Зелёная бандана', () => (
    <>
      <path d="M20 28 Q60 14 100 28 L86 94 Q60 108 34 94 Z" fill={GREEN} {...OUTLINE} />
      <path d="M20 28 Q60 14 100 28 L96 46 Q60 58 24 46 Z" fill={SOFT} opacity="0.45" />
      <path d="M98 26 L116 18 L106 40 Z" fill={GREEN} {...OUTLINE} />
      {DOTS.map(([cx, cy]) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="4" fill={CREAM} />)}
    </>
  )),
  define('spray', 'Баллончик с краской', () => (
    <>
      <rect x="42" y="44" width="36" height="66" rx="7" fill="#293129" {...OUTLINE} />
      <rect x="45" y="64" width="30" height="28" fill={GREEN} />
      <text x="60" y="81" textAnchor="middle" fontFamily={DISPLAY} fontWeight="600" fontSize="9" fill={CREAM} letterSpacing="1">GROVE</text>
      <rect x="52" y="33" width="16" height="11" rx="2" fill={CREAM} {...OUTLINE} />
      <rect x="50" y="18" width="20" height="16" rx="4" fill={OLIVE} {...OUTLINE} />
      <g fill={SOFT}>
        <circle cx="88" cy="24" r="3.5" />
        <circle cx="100" cy="18" r="3" />
        <circle cx="107" cy="28" r="3" />
        <circle cx="97" cy="34" r="2.5" />
        <circle cx="110" cy="42" r="2" />
      </g>
    </>
  )),
  define('sign', 'Указатель Grove Street', () => <StreetSign />),
  define('house', 'Дом на Grove Street', () => (
    <>
      <rect x="16" y="54" width="88" height="52" fill="#C7B18A" {...OUTLINE} />
      <path d="M8 56 L60 22 L112 56 Z" fill={DEEP} {...OUTLINE} />
      <rect x="24" y="66" width="20" height="18" fill={INK} stroke={CREAM} strokeWidth="2" />
      <path d="M34 66 V84 M24 75 H44" stroke={CREAM} strokeWidth="1.5" />
      <rect x="76" y="66" width="20" height="18" fill={INK} stroke={CREAM} strokeWidth="2" />
      <path d="M86 66 V84 M76 75 H96" stroke={CREAM} strokeWidth="1.5" />
      <rect x="50" y="72" width="20" height="32" fill={GREEN} {...OUTLINE} />
      <circle cx="65" cy="90" r="2" fill={CREAM} />
      <rect x="10" y="104" width="100" height="7" rx="2" fill="#8E948A" />
    </>
  )),
  define('crown', 'Корона', () => (
    <>
      <path d="M18 92 L16 40 L40 58 L60 26 L80 58 L104 40 L102 92 Z" fill="#E2C98F" {...OUTLINE} />
      <rect x="18" y="80" width="84" height="12" fill="#D6B063" stroke={INK} strokeWidth="2.5" />
      <circle cx="60" cy="70" r="5" fill={GREEN} stroke={INK} strokeWidth="2" />
      <circle cx="36" cy="73" r="4" fill={GREEN} stroke={INK} strokeWidth="2" />
      <circle cx="84" cy="73" r="4" fill={GREEN} stroke={INK} strokeWidth="2" />
      <circle cx="16" cy="40" r="4" fill={CREAM} stroke={INK} strokeWidth="2.5" />
      <circle cx="60" cy="26" r="4.5" fill={CREAM} stroke={INK} strokeWidth="2.5" />
      <circle cx="104" cy="40" r="4" fill={CREAM} stroke={INK} strokeWidth="2.5" />
    </>
  )),
  define('fist', 'Поднятый кулак', () => (
    <>
      <rect x="42" y="84" width="36" height="26" rx="4" fill={DEEP} {...OUTLINE} />
      {[0, 1, 2, 3].map((i) => (
        <rect key={i} x={34 + i * 14.5} y="30" width="14.5" height="32" rx="7" fill={SKIN_LIGHT} {...OUTLINE} />
      ))}
      <rect x="33" y="48" width="60" height="42" rx="9" fill={SKIN} {...OUTLINE} />
      <rect x="29" y="55" width="30" height="17" rx="8.5" fill={SKIN_LIGHT} {...OUTLINE} transform="rotate(12 44 63)" />
    </>
  )),
  define('lowrider', 'Лоурайдер', () => (
    <>
      <ellipse cx="60" cy="104" rx="52" ry="4.5" fill={INK} opacity="0.4" />
      <path d="M8 80 L10 68 Q11 62 18 61 L34 59 L50 42 Q53 39 58 39 L82 39 Q87 39 90 43 L102 58 L110 61 Q116 63 116 69 L116 78 Q116 82 112 82 L12 82 Q8 82 8 80 Z" fill={GREEN} {...OUTLINE} />
      <path d="M38 58 L52 44 L61 44 L61 58 Z" fill={INK} stroke={CREAM} strokeWidth="2" />
      <path d="M66 44 L81 44 Q84 44 86 47 L94 58 L66 58 Z" fill={INK} stroke={CREAM} strokeWidth="2" />
      <rect x="11" y="68" width="104" height="5" fill={CREAM} />
      <rect x="8.5" y="63" width="7" height="6" rx="1.5" fill={CREAM} />
      <circle cx="32" cy="88" r="13" fill={INK} stroke={CREAM} strokeWidth="4" />
      <circle cx="32" cy="88" r="4.5" fill={CREAM} />
      <circle cx="92" cy="88" r="13" fill={INK} stroke={CREAM} strokeWidth="4" />
      <circle cx="92" cy="88" r="4.5" fill={CREAM} />
    </>
  )),
  define('boombox', 'Бумбокс', () => (
    <>
      <path d="M38 40 L38 34 Q38 22 50 22 L70 22 Q82 22 82 34 L82 40" fill="none" stroke="#929B8D" strokeWidth="5" strokeLinecap="round" />
      <rect x="8" y="40" width="104" height="58" rx="8" fill="#293129" {...OUTLINE} />
      <circle cx="34" cy="70" r="17" fill={INK} stroke="#929B8D" strokeWidth="3" />
      <circle cx="34" cy="70" r="6" fill={GREEN} />
      <circle cx="86" cy="70" r="17" fill={INK} stroke="#929B8D" strokeWidth="3" />
      <circle cx="86" cy="70" r="6" fill={GREEN} />
      <rect x="52" y="50" width="16" height="12" rx="2" fill={GREEN} stroke={INK} strokeWidth="2" />
      <rect x="54" y="70" width="12" height="5" rx="2.5" fill={CREAM} />
      <rect x="54" y="80" width="12" height="5" rx="2.5" fill={CREAM} />
    </>
  )),
  define('dollar', 'Доллар', () => (
    <>
      <rect x="10" y="34" width="100" height="52" rx="7" fill={GREEN} {...OUTLINE} />
      <rect x="17" y="41" width="86" height="38" rx="4" fill="none" stroke={CREAM} strokeWidth="1.5" strokeDasharray="4 3" opacity="0.7" />
      <circle cx="60" cy="60" r="18" fill={DEEP} stroke={INK} strokeWidth="2" />
      <text x="60" y="70" textAnchor="middle" fontFamily={DISPLAY} fontWeight="600" fontSize="30" fill={SOFT}>$</text>
      <circle cx="29" cy="60" r="3" fill={CREAM} />
      <circle cx="91" cy="60" r="3" fill={CREAM} />
    </>
  )),
  define('heart', 'Зелёное сердце', () => (
    <>
      <path d="M60 102 C22 76 10 50 26 32 C38 18 56 24 60 38 C64 24 82 18 94 32 C110 50 98 76 60 102 Z" fill={GREEN} {...OUTLINE} />
      <path d="M32 42 Q34 31 45 30" fill="none" stroke={CREAM} strokeWidth="4" strokeLinecap="round" opacity="0.85" />
    </>
  )),
  define('peace', 'Знак мира', () => (
    <>
      <circle cx="60" cy="60" r="44" fill={DEEP} stroke={SOFT} strokeWidth="6" />
      <path d="M60 16 V104 M60 60 L29 91 M60 60 L91 91" stroke={SOFT} strokeWidth="6" strokeLinecap="round" />
    </>
  )),
  define('skull', 'Череп', () => (
    <>
      <path d="M60 12 C34 12 22 30 22 54 C22 66 28 74 34 78 L34 94 Q34 102 42 102 L78 102 Q86 102 86 94 L86 78 C92 74 98 66 98 54 C98 30 86 12 60 12 Z" fill={CREAM} {...OUTLINE} />
      <ellipse cx="46" cy="56" rx="9" ry="11" fill={INK} />
      <ellipse cx="74" cy="56" rx="9" ry="11" fill={INK} />
      <path d="M60 66 L54 78 L66 78 Z" fill={INK} />
      <path d="M40 90 H80 M50 90 V102 M60 90 V102 M70 90 V102" stroke={INK} strokeWidth="3" strokeLinecap="round" fill="none" />
    </>
  )),
];

export const EMOJI = [
  '👍', '👎', '❤️', '🔥', '😂', '😮', '😢', '🤔', '🙏', '👏', '💪', '🙌',
  '🤝', '😎', '🫡', '👀', '🎉', '💯', '✌️', '🤙', '☘️', '☮️', '⚡', '🏎️',
];

/** Быстрые реакции: тот же набор в действии у сообщения и в меню долгого нажатия. */
export const QUICK_REACTIONS = ['👍', '❤️', '😂', '🔥', '🙏', '👎'];

/** Стикер по идентификатору, сохранённому в сообщении. */
export function Sticker({ id, ...props }) {
  const item = STICKERS.find((s) => s.id === id);
  return item ? <item.Sticker {...props} /> : null;
}

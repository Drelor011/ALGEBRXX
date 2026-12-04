// Указатель «Grove Street» — фирменный знак приложения на экране входа и в стикерах.
const INK = '#111510';
const CREAM = '#E5E5D5';
const DEEP = '#243D27';
const SOFT = '#86C176';

export default function StreetSign(props) {
  return (
    <svg viewBox="0 0 120 120" role="img" aria-label="Указатель Grove Street" {...props}>
      <rect x="56" y="70" width="8" height="46" rx="2" fill="#8E948A" stroke={INK} strokeWidth="3" />
      <rect x="8" y="20" width="104" height="54" rx="7" fill={DEEP} stroke={CREAM} strokeWidth="3" />
      <rect x="13" y="25" width="94" height="44" rx="4" fill="none" stroke={CREAM} strokeWidth="1.5" opacity="0.55" />
      <text x="60" y="48" textAnchor="middle" fontFamily="var(--font-display)" fontWeight="600" fontSize="22" fill={CREAM} letterSpacing="1.5">GROVE</text>
      <text x="60" y="65" textAnchor="middle" fontFamily="var(--font-mono)" fontWeight="500" fontSize="12" fill={SOFT} letterSpacing="4">STREET</text>
    </svg>
  );
}

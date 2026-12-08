import type { AvatarId } from '../../engine/Persona';

interface Look {
  skin: string;
  hair: string;
  outfit: string;
  /** Hair that sits behind the face and shoulders. */
  back?: 'long' | 'bob';
  /** Hair or hat on top of the head. */
  top: 'short' | 'bun' | 'fringe' | 'cap' | 'wave';
  extra?: 'glasses' | 'beard' | 'earrings';
}

/** The five characters. Plain shapes, so there is nothing to download and it looks the same everywhere. */
const LOOKS: Record<AvatarId, Look> = {
  jessica: { skin: '#b9774a', hair: '#2b1b12', outfit: '#2f6fd1', top: 'bun', extra: 'earrings' },
  josh: { skin: '#f0c7a0', hair: '#4a2f1f', outfit: '#1b7f4b', top: 'short', extra: 'glasses' },
  maya: { skin: '#dba074', hair: '#1c1613', outfit: '#7b3fb0', back: 'long', top: 'fringe' },
  omar: { skin: '#a56b45', hair: '#1c1613', outfit: '#d97a16', top: 'cap', extra: 'beard' },
  linda: { skin: '#f1cfae', hair: '#3a2a22', outfit: '#ba0c2f', back: 'bob', top: 'wave', extra: 'earrings' },
};

export function Avatar({ avatar, size = 96, label }: { avatar: AvatarId; size?: number; label?: string }) {
  const look = LOOKS[avatar];
  return (
    <svg className="avatar" width={size} height={size} viewBox="0 0 96 96" role="img" aria-label={label ?? `Character ${avatar}`}>
      <defs>
        <clipPath id={`avatar-clip-${avatar}`}>
          <circle cx="48" cy="48" r="46" />
        </clipPath>
      </defs>
      <circle cx="48" cy="48" r="46" className="avatar__bg" />
      <g clipPath={`url(#avatar-clip-${avatar})`}>
        {look.back === 'long' && <path d="M26 44 C24 20 36 14 48 14 C60 14 72 20 70 44 L72 84 L24 84 Z" fill={look.hair} />}
        {look.back === 'bob' && <path d="M25 46 C23 22 36 15 48 15 C60 15 73 22 71 46 L70 66 C64 70 32 70 26 66 Z" fill={look.hair} />}
        <path d="M12 98 C12 74 28 68 48 68 C68 68 84 74 84 98 Z" fill={look.outfit} />
        <rect x="41" y="56" width="14" height="16" rx="5" fill={look.skin} />
        <circle cx="30" cy="47" r="4" fill={look.skin} />
        <circle cx="66" cy="47" r="4" fill={look.skin} />
        <ellipse cx="48" cy="44" rx="18" ry="21" fill={look.skin} />

        {look.top === 'short' && <path d="M29 42 C26 21 40 16 49 16 C60 16 70 23 67 42 C65 33 58 29 48 29 C38 29 31 33 29 42 Z" fill={look.hair} />}
        {look.top === 'bun' && (
          <g fill={look.hair}>
            <circle cx="48" cy="15" r="8" />
            <path d="M29 42 C27 24 38 19 48 19 C59 19 69 24 67 42 C64 32 58 28 48 28 C38 28 32 32 29 42 Z" />
          </g>
        )}
        {look.top === 'fringe' && <path d="M29 44 C27 22 38 17 48 17 C59 17 70 22 67 44 C64 32 56 27 46 28 C37 29 31 34 29 44 Z" fill={look.hair} />}
        {look.top === 'wave' && <path d="M28 44 C26 20 38 16 49 16 C61 16 71 22 68 44 C66 33 60 26 49 26 C40 26 32 32 28 44 Z" fill={look.hair} />}
        {look.top === 'cap' && (
          <g>
            <path d="M28 40 C28 17 68 17 68 40 Z" fill={look.outfit} />
            <rect x="26" y="37" width="46" height="5" rx="2.5" fill="#2a2a2a" />
          </g>
        )}

        <ellipse cx="41" cy="46" rx="2.2" ry="2.6" fill="#222" />
        <ellipse cx="55" cy="46" rx="2.2" ry="2.6" fill="#222" />
        {look.extra === 'glasses' && (
          <g fill="none" stroke="#222" strokeWidth="1.8">
            <circle cx="41" cy="46" r="6" />
            <circle cx="55" cy="46" r="6" />
            <line x1="47" y1="46" x2="49" y2="46" />
          </g>
        )}
        {look.extra === 'beard' && <path d="M31 48 C32 66 40 70 48 70 C56 70 64 66 65 48 C60 56 56 58 48 58 C40 58 36 56 31 48 Z" fill={look.hair} />}
        {look.extra === 'earrings' && (
          <g fill="#f5b800">
            <circle cx="30" cy="53" r="2" />
            <circle cx="66" cy="53" r="2" />
          </g>
        )}
        <path d="M42 56 q6 5 12 0" fill="none" stroke={look.extra === 'beard' ? '#f4e6d8' : '#222'} strokeWidth="2" strokeLinecap="round" />
      </g>
    </svg>
  );
}

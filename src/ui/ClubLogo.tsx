import React, { useId } from 'react';
import type { ClubLogoConfig } from '../engine/types';

interface ClubLogoProps {
  name: string;
  shortName: string;
  color: string;
  accent?: string;
  logo?: ClubLogoConfig;
  size?: number;
}

export const ClubLogo: React.FC<ClubLogoProps> = ({
  name,
  shortName,
  color,
  accent = '#f8fafc',
  logo = { shape: 'shield', pattern: 'solid', icon: 'star' },
  size = 64,
}) => {
  const clipId = useId();
  const abbr = (shortName || 'FC').slice(0, 3);

  const renderShape = () => {
    if (logo.shape === 'circle') return <circle cx="50" cy="50" r="44" />;
    if (logo.shape === 'diamond') return <polygon points="50,4 94,50 50,96 6,50" />;
    if (logo.shape === 'crest') {
      return <path d="M14,12 L50,5 L86,12 L84,54 C84,74 68,88 50,95 C32,88 16,74 16,54 Z" />;
    }
    return <path d="M14,10 H86 V52 C86,74 69,87 50,95 C31,87 14,74 14,52 Z" />;
  };

  const renderPattern = () => {
    if (logo.pattern === 'stripes') {
      return (
        <>
          <rect x="24" y="0" width="14" height="100" fill={accent} opacity="0.28" />
          <rect x="52" y="0" width="14" height="100" fill={accent} opacity="0.28" />
          <rect x="80" y="0" width="14" height="100" fill={accent} opacity="0.28" />
        </>
      );
    }
    if (logo.pattern === 'halves') return <rect x="50" y="0" width="50" height="100" fill={accent} opacity="0.25" />;
    if (logo.pattern === 'sash') {
      return <polygon points="0,78 78,0 100,0 100,22 22,100 0,100" fill={accent} opacity="0.3" />;
    }
    if (logo.pattern === 'hoops') {
      return (
        <>
          <rect x="0" y="22" width="100" height="14" fill={accent} opacity="0.26" />
          <rect x="0" y="54" width="100" height="14" fill={accent} opacity="0.26" />
        </>
      );
    }
    return null;
  };

  const renderIcon = () => {
    switch (logo.icon) {
      case 'crown':
        return <path d="M27,54 L31,34 L41,44 L50,29 L59,44 L69,34 L73,54 Z" fill={accent} stroke="#0f172a" strokeOpacity="0.25" strokeWidth="1.5" />;
      case 'lion':
        return (
          <>
            <circle cx="50" cy="40" r="13" fill="none" stroke={accent} strokeWidth="4" />
            <path d="M40,48 L50,33 L60,48 M43,43 H57" stroke={accent} strokeWidth="3" fill="none" strokeLinecap="round" />
          </>
        );
      case 'anchor':
        return (
          <>
            <path d="M50,27 V56 M42,35 H58 M34,47 C34,56 42,59 50,59 C58,59 66,56 66,47" fill="none" stroke={accent} strokeWidth="4" strokeLinecap="round" />
            <circle cx="50" cy="25" r="4" fill="none" stroke={accent} strokeWidth="3" />
          </>
        );
      case 'rose':
        return (
          <>
            <circle cx="50" cy="43" r="6" fill={accent} />
            <circle cx="50" cy="31" r="6" fill={accent} opacity="0.9" />
            <circle cx="61" cy="39" r="6" fill={accent} opacity="0.9" />
            <circle cx="57" cy="52" r="6" fill={accent} opacity="0.9" />
            <circle cx="43" cy="52" r="6" fill={accent} opacity="0.9" />
            <circle cx="39" cy="39" r="6" fill={accent} opacity="0.9" />
          </>
        );
      case 'dragon':
        return <path d="M33,54 C32,39 42,29 56,29 C64,29 69,34 65,40 C60,42 54,41 52,46 C59,46 66,49 67,56 L53,53 L47,58 Z" fill={accent} />;
      case 'bridge':
        return <path d="M26,54 H74 M33,31 V54 M67,31 V54 M26,45 Q33,31 50,45 Q67,31 74,45" fill="none" stroke={accent} strokeWidth="3.5" strokeLinecap="round" />;
      case 'anvil':
        return <path d="M28,36 H70 L64,46 H56 L62,56 H38 L44,46 H34 Z" fill={accent} />;
      case 'hawk':
        return <path d="M25,38 L44,42 L50,29 L56,42 L75,38 L60,52 L50,58 L40,52 Z" fill={accent} />;
      case 'wave':
        return (
          <>
            <path d="M26,46 Q35,34 44,46 T62,46 T74,40" fill="none" stroke={accent} strokeWidth="4.5" strokeLinecap="round" />
            <path d="M28,55 Q37,45 46,55 T64,55" fill="none" stroke={accent} strokeWidth="3.5" strokeLinecap="round" opacity="0.85" />
          </>
        );
      case 'oak':
        return (
          <>
            <circle cx="50" cy="36" r="11" fill={accent} />
            <circle cx="40" cy="42" r="8" fill={accent} />
            <circle cx="60" cy="42" r="8" fill={accent} />
            <rect x="47" y="46" width="6" height="13" fill={accent} />
          </>
        );
      case 'book':
        return (
          <>
            <path d="M29,34 Q40,30 50,36 Q60,30 71,34 V55 Q60,51 50,56 Q40,51 29,55 Z" fill="none" stroke={accent} strokeWidth="3.5" />
            <line x1="50" y1="36" x2="50" y2="56" stroke={accent} strokeWidth="3" />
          </>
        );
      case 'skull':
        return (
          <>
            <circle cx="50" cy="40" r="13" fill={accent} />
            <rect x="43" y="49" width="14" height="8" rx="2" fill={accent} />
            <circle cx="45" cy="39" r="3" fill={color} />
            <circle cx="55" cy="39" r="3" fill={color} />
          </>
        );
      case 'bolt':
        return <polygon points="54,24 35,46 48,46 44,61 65,39 52,39" fill={accent} />;
      case 'castle':
        return (
          <>
            <path d="M32,57 V34 H38 V40 H44 V34 H56 V40 H62 V34 H68 V57 Z" fill={accent} />
            <rect x="46" y="47" width="8" height="10" rx="4" fill={color} />
          </>
        );
      case 'star':
      default:
        return <polygon points="50,24 56,38 71,38 59,47 63,61 50,52 37,61 41,47 29,38 44,38" fill={accent} />;
    }
  };

  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className="shrink-0 drop-shadow-md" aria-label={`${name} ロゴ`}>
      <defs>
        <clipPath id={clipId}>{renderShape()}</clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <rect x="0" y="0" width="100" height="100" fill={color} />
        {renderPattern()}
        <rect x="0" y="62" width="100" height="38" fill="#0f172a" opacity="0.28" />
        {renderIcon()}
        <text x="50" y="79" textAnchor="middle" fontFamily="ui-monospace,monospace" fontWeight="900" fontSize="15" fill="#ffffff" letterSpacing="1">
          {abbr}
        </text>
      </g>
      <g fill="none" stroke="#ffffff" strokeOpacity="0.85" strokeWidth="3">
        {renderShape()}
      </g>
    </svg>
  );
};

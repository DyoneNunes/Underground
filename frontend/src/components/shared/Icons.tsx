import React from 'react';

export interface IconProps extends React.SVGProps<SVGSVGElement> {
  size?: number;
}

function createIcon(
  paths: React.ReactNode,
  defaultViewBox = '0 0 24 24',
  filled = false
) {
  return function SvgIcon({ size = 18, className, ...props }: IconProps) {
    return (
      <svg
        width={size}
        height={size}
        viewBox={defaultViewBox}
        fill={filled ? 'currentColor' : 'none'}
        stroke={filled ? 'none' : 'currentColor'}
        strokeWidth={filled ? undefined : 1.6}
        strokeLinecap={filled ? undefined : 'round'}
        strokeLinejoin={filled ? undefined : 'round'}
        aria-hidden="true"
        className={className}
        {...props}
      >
        {paths}
      </svg>
    );
  };
}

/**
 * Bespoke architectural SVG monogram for Underground 027.
 */
export function BrandMark({
  size = 28,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M3 3H25L29 7V29H7L3 25V3Z"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <path
        d="M10.5 9.5V17.5C10.5 20.2614 12.7386 22.5 15.5 22.5H16.5C19.2614 22.5 21.5 20.2614 21.5 17.5V9.5"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <path
        d="M16 7V15.5"
        stroke="var(--site-accent, #C41E3A)"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <rect
        x="23.5"
        y="23.5"
        width="3"
        height="3"
        fill="var(--site-accent, #C41E3A)"
      />
    </svg>
  );
}

export const ArrowRightIcon = createIcon(
  <>
    <path d="M4 12H20" />
    <path d="M14 6L20 12L14 18" />
  </>
);

export const ArrowUpRightIcon = createIcon(
  <>
    <path d="M7 17L17 7" />
    <path d="M8 7H17V16" />
  </>
);

export const ChevronLeftIcon = createIcon(<path d="M15 18L9 12L15 6" />);

export const ChevronRightIcon = createIcon(<path d="M9 18L15 12L9 6" />);

export const ChevronUpIcon = createIcon(<path d="M18 15L12 9L6 15" />);

export const ChevronDownIcon = createIcon(<path d="M6 9L12 15L18 9" />);

export const PlayIcon = createIcon(
  <polygon points="7,4 20,12 7,20" />,
  '0 0 24 24',
  true
);

export const PauseIcon = createIcon(
  <>
    <rect x="6" y="4" width="4.5" height="16" />
    <rect x="13.5" y="4" width="4.5" height="16" />
  </>,
  '0 0 24 24',
  true
);

export const SkipBackIcon = createIcon(
  <>
    <rect x="5" y="5" width="2.2" height="14" />
    <polygon points="19,5 9,12 19,19" />
  </>,
  '0 0 24 24',
  true
);

export const SkipForwardIcon = createIcon(
  <>
    <polygon points="5,5 15,12 5,19" />
    <rect x="16.8" y="5" width="2.2" height="14" />
  </>,
  '0 0 24 24',
  true
);

export const VolumeIcon = createIcon(
  <>
    <path d="M11 5L6 9H3V15H6L11 19V5Z" />
    <path d="M15.5 8.5C16.5 9.6 17 10.75 17 12C17 13.25 16.5 14.4 15.5 15.5" />
    <path d="M18.5 6C20.1 7.7 21 9.8 21 12C21 14.2 20.1 16.3 18.5 18" />
  </>
);

export const VolumeMuteIcon = createIcon(
  <>
    <path d="M11 5L6 9H3V15H6L11 19V5Z" />
    <path d="M16 9L21 15" />
    <path d="M21 9L16 15" />
  </>
);

export const RadioIcon = createIcon(
  <>
    <circle cx="12" cy="12" r="2" />
    <path d="M16.2 7.8C17.3 8.9 18 10.4 18 12C18 13.6 17.3 15.1 16.2 16.2" />
    <path d="M7.8 16.2C6.7 15.1 6 13.6 6 12C6 10.4 6.7 8.9 7.8 7.8" />
    <path d="M19.1 4.9C20.9 6.8 22 9.3 22 12C22 14.7 20.9 17.2 19.1 19.1" />
    <path d="M4.9 19.1C3.1 17.2 2 14.7 2 12C2 9.3 3.1 6.8 4.9 4.9" />
  </>
);

export const CalendarIcon = createIcon(
  <>
    <rect x="3" y="4" width="18" height="17" />
    <path d="M8 2V6" />
    <path d="M16 2V6" />
    <path d="M3 10H21" />
  </>
);

export const ClockIcon = createIcon(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7V12L15.5 14" />
  </>
);

export const MapPinIcon = createIcon(
  <>
    <path d="M12 21C12 21 18.5 14.8 18.5 10C18.5 6.41015 15.5899 3.5 12 3.5C8.41015 3.5 5.5 6.41015 5.5 10C5.5 14.8 12 21 12 21Z" />
    <circle cx="12" cy="10" r="2.2" />
  </>
);

export const PhoneIcon = createIcon(
  <path d="M22 16.9V19.9C22 20.5 21.5 21 20.9 21C10.9 20.4 3.6 13.1 3 3.1C3 2.5 3.5 2 4.1 2H7.1C7.6 2 8.1 2.4 8.2 2.9L8.9 6.4C9 6.9 8.8 7.4 8.4 7.7L6.8 9C8.2 11.9 10.6 14.3 13.5 15.7L14.8 14.1C15.1 13.7 15.6 13.5 16.1 13.6L19.6 14.3C20.1 14.4 22 16.4 22 16.9Z" />
);

export const MailIcon = createIcon(
  <>
    <rect x="3" y="5" width="18" height="14" />
    <path d="M3 6L12 13L21 6" />
  </>
);

export const InstagramIcon = createIcon(
  <>
    <rect x="3" y="3" width="18" height="18" rx="4" />
    <circle cx="12" cy="12" r="4" />
    <circle cx="17.5" cy="6.5" r="0.8" fill="currentColor" stroke="none" />
  </>
);

export const MessageCircleIcon = createIcon(
  <path d="M21 11.5C21 16.1944 16.9706 20 12 20C10.35 20 8.8 19.58 7.47 18.85L3 20L4.23 15.93C3.45 14.63 3 13.12 3 11.5C3 6.80558 7.02944 3 12 3C16.9706 3 21 6.80558 21 11.5Z" />
);

export const MusicIcon = createIcon(
  <>
    <path d="M9 18V5L21 3V16" />
    <circle cx="6" cy="18" r="3" />
    <circle cx="18" cy="16" r="3" />
  </>
);

export const DiscIcon = createIcon(
  <>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="2.5" />
  </>
);

export const LayersIcon = createIcon(
  <>
    <polygon points="12 3 21 8 12 13 3 8 12 3" />
    <path d="M3 13L12 18L21 13" />
    <path d="M3 17.5L12 22L21 17.5" />
  </>
);

export const UsersIcon = createIcon(
  <>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M3 20C3 16.8 5.7 14.5 9 14.5C12.3 14.5 15 16.8 15 20" />
    <circle cx="17" cy="9" r="2.5" />
    <path d="M16.5 14.5C19 14.8 21 16.8 21 19.5" />
  </>
);

export const SlidersIcon = createIcon(
  <>
    <path d="M4 6H20" />
    <path d="M4 12H20" />
    <path d="M4 18H20" />
    <rect x="8" y="4" width="3" height="4" fill="currentColor" stroke="none" />
    <rect x="14" y="10" width="3" height="4" fill="currentColor" stroke="none" />
    <rect x="7" y="16" width="3" height="4" fill="currentColor" stroke="none" />
  </>
);

export const ImageIcon = createIcon(
  <>
    <rect x="3" y="4" width="18" height="16" />
    <circle cx="8.5" cy="9.5" r="1.5" />
    <path d="M21 15L16 10L6 20" />
  </>
);

export const InboxIcon = createIcon(
  <>
    <path d="M4 4H20L22 14V20H2V14L4 4Z" />
    <path d="M2 14H8L10 17H14L16 14H22" />
  </>
);

export const BookIcon = createIcon(
  <>
    <path d="M12 6.5C10 5 7 4.5 3 4.5V18.5C7 18.5 10 19 12 20.5C14 19 17 18.5 21 18.5V4.5C17 4.5 14 5 12 6.5Z" />
    <path d="M12 6.5V20.5" />
  </>
);

export const PlusIcon = createIcon(
  <>
    <path d="M12 5V19" />
    <path d="M5 12H19" />
  </>
);

export const EditIcon = createIcon(
  <>
    <path d="M12 20H21" />
    <path d="M16.5 3.5L20.5 7.5L8 20H4V16L16.5 3.5Z" />
  </>
);

export const MinusIcon = createIcon(<path d="M5 12H19" />);

export const TrashIcon = createIcon(
  <>
    <path d="M4 6H20" />
    <path d="M9 6V3.5H15V6" />
    <path d="M6 6L7 20.5H17L18 6" />
    <path d="M10 10.5V16.5" />
    <path d="M14 10.5V16.5" />
  </>
);

export const CheckIcon = createIcon(<path d="M5 12.5L10 17.5L19.5 7" />);

export const XIcon = createIcon(
  <>
    <path d="M6 6L18 18" />
    <path d="M18 6L6 18" />
  </>
);

export const ExternalLinkIcon = createIcon(
  <>
    <path d="M14 4H20V10" />
    <path d="M10 14L20 4" />
    <path d="M19 14V20H4V5H10" />
  </>
);

export const LogOutIcon = createIcon(
  <>
    <path d="M9 21H4V3H9" />
    <path d="M16 17L21 12L16 7" />
    <path d="M21 12H9" />
  </>
);

export const MenuIcon = createIcon(
  <>
    <path d="M3 6H21" />
    <path d="M3 12H21" />
    <path d="M3 18H21" />
  </>
);

export const EyeIcon = createIcon(
  <>
    <path d="M2 12C4.5 7.5 8 5.5 12 5.5C16 5.5 19.5 7.5 22 12C19.5 16.5 16 18.5 12 18.5C8 18.5 4.5 16.5 2 12Z" />
    <circle cx="12" cy="12" r="3" />
  </>
);

export const EyeOffIcon = createIcon(
  <>
    <path d="M3 3L21 21" />
    <path d="M10.6 6.2C11.06 6.07 11.52 6 12 6C16 6 19.5 8 22 12C21.1 13.6 19.9 14.9 18.6 15.9" />
    <path d="M6.6 6.6C4.8 7.9 3.3 9.7 2 12C4.5 16.5 8 18.5 12 18.5C13.6 18.5 15.1 18.1 16.4 17.4" />
  </>
);

export const RefreshIcon = createIcon(
  <>
    <path d="M21 12C21 16.9706 16.9706 21 12 21C7.8 21 4.3 18.1 3.3 14.2" />
    <path d="M3 12C3 7.02944 7.02944 3 12 3C15.5 3 18.6 5 20.1 8" />
    <path d="M21 3V8H16" />
  </>
);

export const AlertCircleIcon = createIcon(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 8V12.5" />
    <circle cx="12" cy="16" r="0.8" fill="currentColor" stroke="none" />
  </>
);

export const ShieldIcon = createIcon(
  <>
    <path d="M12 3L4.5 6.5V12C4.5 16.8 7.7 20.5 12 22C16.3 20.5 19.5 16.8 19.5 12V6.5L12 3Z" />
    <path d="M9.5 12.2L11.3 14L15 10" />
  </>
);

export const KeyIcon = createIcon(
  <>
    <circle cx="8" cy="14.5" r="4" />
    <path d="M11 11.5L19.5 3" />
    <path d="M16.5 6L19.5 9" />
    <path d="M14.5 8L16.8 10.3" />
  </>
);

export const ShoppingBagIcon = createIcon(
  <>
    <path d="M6 7H18L19.5 21H4.5L6 7Z" />
    <path d="M9 7V5.5C9 3.8 10.3 2.5 12 2.5C13.7 2.5 15 3.8 15 5.5V7" />
  </>
);

export const CameraIcon = createIcon(
  <>
    <path d="M3 8H7L9 5H15L17 8H21V19H3V8Z" />
    <circle cx="12" cy="13.5" r="3.5" />
  </>
);

export const UploadIcon = createIcon(
  <>
    <path d="M12 16V4" />
    <path d="M7 9L12 4L17 9" />
    <path d="M4 17V20H20V17" />
  </>
);

export const Cube3DIcon = createIcon(
  <>
    <polygon points="12 2.5 20.5 7.2 20.5 16.8 12 21.5 3.5 16.8 3.5 7.2 12 2.5" />
    <path d="M3.5 7.2L12 12L20.5 7.2" />
    <path d="M12 12V21.5" />
  </>
);

export const DownloadIcon = createIcon(
  <>
    <path d="M12 4V15" />
    <path d="M7 10L12 15L17 10" />
    <path d="M4 18V20H20V18" />
  </>
);

export const SparklesIcon = createIcon(
  <>
    <path d="M12 3L13.8 8.2L19 10L13.8 11.8L12 17L10.2 11.8L5 10L10.2 8.2L12 3Z" />
    <path d="M19 3V6" />
    <path d="M17.5 4.5H20.5" />
  </>
);

export const TagIcon = createIcon(
  <>
    <path d="M3 12V4H11L20.5 13.5L13.5 20.5L3 12Z" />
    <circle cx="7.5" cy="8.5" r="1.2" fill="currentColor" stroke="none" />
  </>
);

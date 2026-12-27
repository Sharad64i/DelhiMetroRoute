import type { ReactNode, SVGProps } from 'react';

type IconProps = Omit<SVGProps<SVGSVGElement>, 'children'> & {
  size?: number;
  children?: ReactNode;
};

function Icon({ size = 20, children, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  );
}

export function MetroIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="6" y="3.5" width="12" height="14" rx="3" />
      <path d="M9 17.5 7.5 20.5" />
      <path d="M15 17.5 16.5 20.5" />
      <path d="M8.5 12h7" />
      <circle cx="9.2" cy="14.2" r="0.8" fill="currentColor" stroke="none" />
      <circle cx="14.8" cy="14.2" r="0.8" fill="currentColor" stroke="none" />
      <path d="M9 7h6" />
    </Icon>
  );
}

export function SwapIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M7 7h11l-3-3" />
      <path d="m15 7 3 3" />
      <path d="M17 17H6l3-3" />
      <path d="m9 17-3 3" />
    </Icon>
  );
}

export function SearchIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16.2 16.2 3.8 3.8" />
    </Icon>
  );
}

export function ChevronDownIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="m6 9 6 6 6-6" />
    </Icon>
  );
}

export function InfoIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 10.8v5" />
      <circle cx="12" cy="7.8" r="0.7" fill="currentColor" stroke="none" />
    </Icon>
  );
}

export function WalkIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12.5" cy="5" r="1.5" />
      <path d="m9.5 20 2-5.2-2.2-2 .9-3.8 3.2-1.4 2 2.6 2.4 1.1" />
      <path d="m13.2 9.4-1 4.7 2.6 1.9.7 4" />
    </Icon>
  );
}

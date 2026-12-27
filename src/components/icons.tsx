import { ArrowLeftRight, Bookmark, Info, Search, Settings, TrainFront } from 'lucide-react';
import type { LucideProps } from 'lucide-react';

type IconProps = LucideProps;

export function MetroIcon(props: IconProps) {
  return <TrainFront aria-hidden="true" strokeWidth={1.8} {...props} />;
}

export function SwapIcon(props: IconProps) {
  return <ArrowLeftRight aria-hidden="true" strokeWidth={1.8} {...props} />;
}

export function SearchIcon(props: IconProps) {
  return <Search aria-hidden="true" strokeWidth={1.8} {...props} />;
}

export function InfoIcon(props: IconProps) {
  return <Info aria-hidden="true" strokeWidth={1.8} {...props} />;
}

export function SettingsIcon(props: IconProps) {
  return <Settings aria-hidden="true" strokeWidth={1.8} {...props} />;
}

export function BookmarkIcon(props: IconProps) {
  return <Bookmark aria-hidden="true" strokeWidth={1.8} {...props} />;
}

export function GitHubIcon({ size = 20, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false" {...props}>
      <path d="M12 2C6.477 2 2 6.59 2 12.253c0 4.515 2.865 8.342 6.839 9.693.5.095.682-.221.682-.492 0-.242-.009-.885-.014-1.737-2.782.62-3.369-1.37-3.369-1.37-.455-1.185-1.11-1.5-1.11-1.5-.908-.637.069-.624.069-.624 1.003.072 1.531 1.056 1.531 1.056.892 1.566 2.341 1.114 2.91.852.091-.662.35-1.114.636-1.37-2.22-.259-4.555-1.139-4.555-5.07 0-1.12.39-2.036 1.03-2.753-.103-.26-.447-1.303.098-2.716 0 0 .84-.275 2.75 1.052A9.38 9.38 0 0 1 12 7.96c.85.004 1.705.118 2.504.346 1.909-1.327 2.748-1.052 2.748-1.052.546 1.413.202 2.456.1 2.716.64.717 1.028 1.633 1.028 2.753 0 3.941-2.339 4.809-4.566 5.062.359.318.678.946.678 1.907 0 1.377-.012 2.487-.012 2.825 0 .273.18.59.687.49C19.138 20.592 22 16.767 22 12.253 22 6.59 17.523 2 12 2Z" />
    </svg>
  );
}

export function XIcon({ size = 20, ...props }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false" {...props}>
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

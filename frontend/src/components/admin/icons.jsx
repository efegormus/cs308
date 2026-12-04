// The admin panel's icons (SCRUM-172): inline SVG on a 24 viewBox, drawn with strokes in currentColor. They are
// decoration only (aria-hidden), so the text next to them, or the button's aria-label, names the thing.
function Icon({ size = 20, className, children }) {
  return <svg className={className} viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{children}</svg>;
}

export const TrendUpIcon = props => <Icon {...props}><path d="M3 17l6-6 4 4 8-8" /><path d="M14 7h7v7" /></Icon>;
export const RotateCcwIcon = props => <Icon {...props}><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /></Icon>;
export const WalletIcon = props => <Icon {...props}><rect x="3" y="6" width="18" height="14" rx="2" /><path d="M3 10h18" /><path d="M16 15h2" /></Icon>;
export const CoinIcon = props => <Icon {...props}>
  <circle cx="12" cy="12" r="9" /><path d="M12 7v10" />
  <path d="M15 9.5c0-1.4-1.3-2.5-3-2.5s-3 1-3 2.3 1.3 2 3 2.2 3 1 3 2.3-1.3 2.7-3 2.7-3-1.1-3-2.5" />
</Icon>;
export const FileTextIcon = props => <Icon {...props}>
  <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" /><path d="M14 3v6h6" /><path d="M8 13h8M8 17h5" />
</Icon>;
export const PercentIcon = props => <Icon {...props}><path d="M19 5L5 19" /><circle cx="7" cy="7" r="2.5" /><circle cx="17" cy="17" r="2.5" /></Icon>;
export const ClockIcon = props => <Icon {...props}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></Icon>;
export const BoxIcon = props => <Icon {...props}>
  <path d="M21 8l-9-5-9 5v8l9 5 9-5z" /><path d="M3 8l9 5 9-5" /><path d="M12 13v8" />
</Icon>;
export const PencilIcon = props => <Icon {...props}><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13.5 6.5l4 4" /></Icon>;
export const XIcon = props => <Icon {...props}><path d="M6 6l12 12M18 6L6 18" /></Icon>;
export const PlusIcon = props => <Icon {...props}><path d="M12 5v14M5 12h14" /></Icon>;
export const DownloadIcon = props => <Icon {...props}><path d="M12 3v12" /><path d="M7 10l5 5 5-5" /><path d="M5 21h14" /></Icon>;

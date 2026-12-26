interface CameraHudSlotProps {
  visible: boolean;
}

/**
 * RDR2-inspired weathered charcoal & bone-ivory engraved camera slot shown outside camera mode,
 * with a crisp dark-ink RMB prompt chip and our custom 3D field camera silhouette.
 */
export function CameraHudSlot({ visible }: CameraHudSlotProps) {
  if (!visible) return null;

  return (
    <div className="pointer-events-none fixed bottom-6 right-6 z-10 select-none">
      {/* Engraved soot-black & bone-ivory notched camera medallion */}
      <div className="relative h-[68px] w-[68px]">
        {/* Irregular subtle soot-black ink backing matching RDR2 core HUD */}
        <svg
          className="absolute inset-0 h-full w-full drop-shadow-[0_4px_14px_rgba(0,0,0,0.75)]"
          viewBox="0 0 80 80"
          fill="none"
          aria-hidden="true"
        >
          {/* Outer notched plaque */}
          <path
            d="M11 4 H69 L76 11 V69 L69 76 H11 L4 69 V11 Z"
            fill="#0d0b09"
            fillOpacity="0.84"
            stroke="#cfc0a3"
            strokeOpacity="0.62"
            strokeWidth="1.5"
          />
          {/* Inner engraved hairline border */}
          <path
            d="M13.5 9 H66.5 L71 13.5 V66.5 L66.5 71 H13.5 L9 66.5 V13.5 Z"
            stroke="#d8ccb4"
            strokeOpacity="0.28"
            strokeWidth="0.9"
          />
          {/* Subtle corner ornament pips */}
          <rect x="11" y="11" width="2.2" height="2.2" fill="#d8ccb4" fillOpacity="0.55" />
          <rect x="66.8" y="11" width="2.2" height="2.2" fill="#d8ccb4" fillOpacity="0.55" />
          <rect x="11" y="66.8" width="2.2" height="2.2" fill="#d8ccb4" fillOpacity="0.55" />
          <rect x="66.8" y="66.8" width="2.2" height="2.2" fill="#d8ccb4" fillOpacity="0.55" />
        </svg>

        {/* Engraved monochrome ivory silhouette matching our 3D field SLR camera */}
        <svg
          className="absolute inset-0 h-full w-full p-[12px] text-[#ebe2cf]"
          viewBox="0 0 64 64"
          fill="none"
          aria-hidden="true"
        >
          {/* Hot-shoe flash head */}
          <rect x="23" y="9" width="18" height="6.8" rx="1" fill="currentColor" />
          <rect x="27" y="11" width="10" height="2.8" fill="#0d0b09" opacity="0.72" />
          <rect x="28.5" y="15.8" width="7" height="3" fill="currentColor" />
          {/* Pentaprism hump */}
          <path d="M21 24 L25 18 H39 L43 24 Z" fill="currentColor" />
          {/* Rewind turret & brass shutter button */}
          <rect x="11.5" y="21" width="7" height="3" fill="currentColor" />
          <rect x="46.5" y="20.4" width="5.5" height="3.6" fill="currentColor" />
          {/* Main chassis body */}
          <rect x="7" y="24" width="50" height="27.5" rx="2.8" fill="currentColor" />
          {/* Right sculpted grip recess */}
          <rect x="48.5" y="26.8" width="5.2" height="22" rx="1" fill="#0d0b09" opacity="0.34" />
          {/* Engraved top deck beltline */}
          <line x1="7" y1="30.2" x2="57" y2="30.2" stroke="#0d0b09" strokeWidth="1.2" opacity="0.45" />
          {/* Crimson enamel lens alignment dot */}
          <circle cx="31" cy="27.2" r="1.45" fill="#b52d25" />
          {/* Multi-element prime lens barrel */}
          <circle cx="31" cy="39.2" r="11" fill="#0d0b09" />
          <circle cx="31" cy="39.2" r="8.6" stroke="currentColor" strokeWidth="1.4" opacity="0.92" />
          <circle cx="31" cy="39.2" r="5.3" fill="currentColor" opacity="0.92" />
          <circle cx="31" cy="39.2" r="2.6" fill="#0d0b09" />
          <circle cx="29.3" cy="37.5" r="1.05" fill="#ebe2cf" opacity="0.88" />
          {/* Self-timer lever */}
          <rect x="13" y="34" width="2.4" height="8" rx="0.6" fill="#0d0b09" opacity="0.48" />
        </svg>

        {/* RMB mouse prompt chip docked directly onto the top-left corner */}
        <div
          className="absolute -left-[9px] -top-[9px] flex h-[28px] w-[22px] items-center justify-center border border-[#d6c8ad]/75 bg-[#0e0c0a]/92 shadow-[0_3px_8px_rgba(0,0,0,0.7)]"
          aria-hidden="true"
        >
          <svg
            className="h-[18px] w-[13px]"
            viewBox="0 0 18 24"
            fill="none"
          >
            {/* Outer mouse shell */}
            <rect
              x="1.5"
              y="1.5"
              width="15"
              height="21"
              rx="7.5"
              fill="#191512"
              stroke="#ebe2cf"
              strokeWidth="1.5"
            />
            {/* Highlighted right mouse button (muted crimson) */}
            <path
              d="M9 2.25 H10.5 C13.54 2.25 16 4.71 16 7.75 V11 H9 V2.25 Z"
              fill="#b52d25"
            />
            {/* Button divider lines */}
            <line x1="9" y1="2.2" x2="9" y2="11.2" stroke="#ebe2cf" strokeWidth="1.2" />
            <line x1="1.8" y1="11.2" x2="16.2" y2="11.2" stroke="#ebe2cf" strokeWidth="1.2" />
            {/* Scroll wheel pip */}
            <rect x="8.15" y="4.9" width="1.7" height="3.8" rx="0.85" fill="#ebe2cf" />
          </svg>
        </div>
      </div>
    </div>
  );
}

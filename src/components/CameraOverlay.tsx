import type { CameraTelemetry } from '../scene/engine';

export type ShutterPhase = 'idle' | 'lag' | 'blackout' | 'freeze' | 'flash';

interface CameraOverlayProps {
  visible: boolean;
  shutterPhase: ShutterPhase;
  frozenPhotoUrl: string | null;
  telemetry: CameraTelemetry;
}

export function CameraOverlay({
  visible,
  shutterPhase,
  frozenPhotoUrl,
  telemetry,
}: CameraOverlayProps) {
  if (!visible) return null;

  const isTooFar = telemetry.focusDistance === null || telemetry.focusDistance > 14;
  const statusText = isTooFar ? 'TOO FAR' : `${telemetry.focusDistance!.toFixed(1)}M`;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-10 overflow-hidden select-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Centered square optical viewfinder with semi-transparent soot-black outer bars */}
      <div className="absolute inset-0 flex items-center justify-center">
        <div className="relative h-[82%] max-h-[820px] aspect-square max-w-[92vw]">
          {/* Transparent dark matte surround (world stays subtly visible through the sides) */}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              boxShadow: '0 0 0 100vmax rgba(6, 5, 4, 0.58)',
            }}
          />

          {/* Top-left RDR2-inspired MODE ledger plaque beside the viewfinder */}
          <div className="pointer-events-none absolute right-[calc(100%+20px)] top-0 hidden w-[166px] border border-[#cfc0a3]/55 bg-[#0d0b09]/82 px-3 pb-3 pt-2.5 shadow-[0_6px_18px_rgba(0,0,0,0.65)] sm:block">
            {/* Inner subtle hairline border */}
            <div className="pointer-events-none absolute inset-[3px] border border-[#d8ccb4]/18" />

            <div className="relative mb-2 flex items-center justify-between border-b border-[#d8ccb4]/22 pb-1.5">
              <span className="font-frontier text-[12px] font-semibold tracking-[0.14em] text-[#ebe2cf]">
                MODE
              </span>
              {/* Flat RDR2 dark-ink key prompt */}
              <span className="inline-flex h-[20px] min-w-[20px] items-center justify-center border border-[#d6c8ad]/70 bg-[#191612] px-1 font-frontier text-[11px] font-semibold leading-none text-[#ebe2cf]">
                Q
              </span>
            </div>

            <div className="relative flex flex-col gap-1">
              {/* FLASH row */}
              <div
                className={`flex items-center gap-2.5 px-2 py-1 transition-colors ${
                  telemetry.flashEnabled
                    ? 'border border-[#b52d25]/45 bg-[#ebe2cf]/[0.1]'
                    : 'border border-transparent'
                }`}
              >
                <span
                  className={`h-2 w-2 shrink-0 rotate-45 ${
                    telemetry.flashEnabled
                      ? 'bg-[#c9362c] shadow-[0_0_6px_rgba(201,54,44,0.55)]'
                      : 'border border-[#d8ccb4]/40 bg-transparent'
                  }`}
                />
                <span
                  className={`font-frontier text-[11px] tracking-[0.1em] ${
                    telemetry.flashEnabled ? 'text-[#f2e9d8]' : 'text-[#cfc4ae]/55'
                  }`}
                >
                  FLASH
                </span>
              </div>

              {/* NO FLASH row */}
              <div
                className={`flex items-center gap-2.5 px-2 py-1 transition-colors ${
                  !telemetry.flashEnabled
                    ? 'border border-[#b52d25]/45 bg-[#ebe2cf]/[0.1]'
                    : 'border border-transparent'
                }`}
              >
                <span
                  className={`h-2 w-2 shrink-0 rotate-45 ${
                    !telemetry.flashEnabled
                      ? 'bg-[#c9362c] shadow-[0_0_6px_rgba(201,54,44,0.55)]'
                      : 'border border-[#d8ccb4]/40 bg-transparent'
                  }`}
                />
                <span
                  className={`font-frontier text-[11px] tracking-[0.1em] ${
                    !telemetry.flashEnabled ? 'text-[#f2e9d8]' : 'text-[#cfc4ae]/55'
                  }`}
                >
                  NO FLASH
                </span>
              </div>
            </div>
          </div>

          {/* Frozen captured square photo held right inside the frame during shutter lag */}
          {frozenPhotoUrl && (shutterPhase === 'freeze' || shutterPhase === 'flash') && (
            <img
              src={frozenPhotoUrl}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover"
            />
          )}

          {/* Shutter lag dim, blackout curtain & flash decay strictly inside the viewfinder */}
          <div
            className={`pointer-events-none absolute inset-0 transition-opacity ${
              shutterPhase === 'lag'
                ? 'bg-[#080706] opacity-35 duration-75'
                : shutterPhase === 'blackout'
                  ? 'bg-[#080706] opacity-95 duration-75'
                  : shutterPhase === 'flash'
                    ? 'bg-[#fff7e6] opacity-40 duration-100'
                    : 'bg-transparent opacity-0 duration-150'
            }`}
          />

          {/* Crisp double-hairline bone-ivory viewfinder frame */}
          <div className="pointer-events-none absolute inset-0 border border-[#ebe2cf]/78" />
          <div className="pointer-events-none absolute inset-[4px] border border-[#ebe2cf]/20" />

          {/* Subtle warm ivory rule-of-thirds grid */}
          <div className="pointer-events-none absolute inset-y-0 left-1/3 w-px bg-[#ebe2cf]/20" />
          <div className="pointer-events-none absolute inset-y-0 left-2/3 w-px bg-[#ebe2cf]/20" />
          <div className="pointer-events-none absolute inset-x-0 top-1/3 h-px bg-[#ebe2cf]/20" />
          <div className="pointer-events-none absolute inset-x-0 top-2/3 h-px bg-[#ebe2cf]/20" />

          {/* Muted RDR2 crimson center focus L-brackets flush on the center 1/3 x 1/3 grid cell */}
          <div className="pointer-events-none absolute left-1/3 right-1/3 top-1/3 bottom-1/3">
            <span className="absolute -left-px -top-px h-5 w-5 border-l-[2.5px] border-t-[2.5px] border-[#c9362c]" />
            <span className="absolute -right-px -top-px h-5 w-5 border-r-[2.5px] border-t-[2.5px] border-[#c9362c]" />
            <span className="absolute -bottom-px -left-px h-5 w-5 border-b-[2.5px] border-l-[2.5px] border-[#c9362c]" />
            <span className="absolute -bottom-px -right-px h-5 w-5 border-b-[2.5px] border-r-[2.5px] border-[#c9362c]" />
          </div>

          {/* Top-left REC readout */}
          <div className="pointer-events-none absolute left-5 top-4 flex items-center gap-2 font-frontier text-[15px] font-semibold leading-none tracking-[0.16em] text-[#ebe2cf] drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)] sm:left-6 sm:top-5 sm:text-[17px]">
            <span className="h-2 w-2 rotate-45 bg-[#c9362c]" aria-hidden="true" />
            <span>REC</span>
          </div>

          {/* Top-right 3-bar bone-ivory battery glyph */}
          <div
            className="pointer-events-none absolute right-5 top-4 flex items-center sm:right-6 sm:top-5"
            aria-hidden="true"
          >
            <div className="flex h-[18px] w-[36px] items-center gap-[2px] border-[1.5px] border-[#ebe2cf]/90 p-[2px] drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
              <span className="h-full flex-1 bg-[#ebe2cf]/92" />
              <span className="h-full flex-1 bg-[#ebe2cf]/92" />
              <span className="h-full flex-1 bg-[#ebe2cf]/92" />
            </div>
            <span className="h-[8px] w-[2.5px] bg-[#ebe2cf]/90" />
          </div>

          {/* Bottom-left fixed zoom label */}
          <div className="pointer-events-none absolute bottom-4 left-5 font-frontier text-[13px] font-semibold leading-none tracking-[0.1em] text-[#ebe2cf] drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)] sm:bottom-5 sm:left-6 sm:text-[15px]">
            x1.0
          </div>

          {/* Bottom-center focus warning / distance */}
          <div
            className={`pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 whitespace-nowrap font-frontier text-[13px] font-semibold leading-none tracking-[0.14em] drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] sm:bottom-5 sm:text-[15px] ${
              isTooFar ? 'text-[#d44439]' : 'text-[#ebe2cf]'
            }`}
          >
            {statusText}
          </div>

          {/* Bottom-right infinite shots indicator */}
          <div className="pointer-events-none absolute bottom-4 right-5 flex items-center font-frontier text-[13px] font-semibold leading-none tracking-[0.06em] text-[#ebe2cf] drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)] sm:bottom-5 sm:right-6 sm:text-[15px]">
            <span>[</span>
            <span className="mx-[2px] font-mono-key text-[16px] font-normal leading-none sm:text-[18px]">∞</span>
            <span>]</span>
          </div>
        </div>
      </div>
    </div>
  );
}

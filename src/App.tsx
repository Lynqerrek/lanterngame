/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import {
  createFirstPersonEngine,
  type CameraTelemetry,
  type EngineController,
} from './scene/engine';
import { CameraOverlay, type ShutterPhase } from './components/CameraOverlay';
import { CameraHudSlot } from './components/CameraHudSlot';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<EngineController | null>(null);
  const shutterTimersRef = useRef<number[]>([]);

  const [contextLost, setContextLost] = useState(false);
  const [photoMode, setPhotoMode] = useState(false);
  const [viewfinderVisible, setViewfinderVisible] = useState(false);
  const [shutterPhase, setShutterPhase] = useState<ShutterPhase>('idle');
  const [frozenPhotoUrl, setFrozenPhotoUrl] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<CameraTelemetry>({
    focalLength: 50,
    focusDistance: null,
    shutterSpeed: '1/60',
    aperture: 'f/2.0',
    iso: 400,
    flashEnabled: false,
    mood: 'night',
    rollDeg: 0,
  });

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = createFirstPersonEngine(container, {
      onContextLost: (lost) => setContextLost(lost),
      onPhotoModeChange: (active) => {
        setPhotoMode(active);
        if (!active) {
          setShutterPhase('idle');
          setFrozenPhotoUrl(null);
        }
      },
      onViewfinderVisibleChange: (visible) => setViewfinderVisible(visible),
      onCameraTelemetry: (data) => setTelemetry(data),
      onShutterPress: () => {
        for (const t of shutterTimersRef.current) window.clearTimeout(t);
        shutterTimersRef.current = [];
        setFrozenPhotoUrl(null);
        setShutterPhase('lag');
      },
      onShutterRelease: () => {
        for (const t of shutterTimersRef.current) window.clearTimeout(t);
        shutterTimersRef.current = [];
        setShutterPhase('blackout');
        const t1 = window.setTimeout(() => setShutterPhase('flash'), 90);
        const t2 = window.setTimeout(() => setShutterPhase('freeze'), 180);
        const t3 = window.setTimeout(() => {
          setShutterPhase('idle');
          setFrozenPhotoUrl(null);
        }, 580);
        shutterTimersRef.current.push(t1, t2, t3);
      },
      onPhotoCaptured: (photo) => {
        setFrozenPhotoUrl(photo.dataUrl);
      },
    });
    engineRef.current = engine;

    return () => {
      for (const t of shutterTimersRef.current) window.clearTimeout(t);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  return (
    <div className="relative h-full w-full overflow-hidden select-none bg-[#141923]">
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      <CameraHudSlot visible={!photoMode && !viewfinderVisible} />

      <CameraOverlay
        visible={viewfinderVisible}
        shutterPhase={shutterPhase}
        frozenPhotoUrl={frozenPhotoUrl}
        telemetry={telemetry}
      />

      {contextLost && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-[#141923]/95 text-center">
          <p className="text-sm text-[#e6ebf2]">
            Graphics context lost. Reload the page to continue.
          </p>
        </div>
      )}
    </div>
  );
}

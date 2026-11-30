import { Camera, CameraOff, Compass, Hand, Lock, Sparkles, Trees } from 'lucide-react';
import { useHandLandmarker } from '../../hooks/useHandLandmarker';
import { useTreeStore } from '../../stores/useTreeStore';

/**
 * Editorial Cinema Luxury HUD:
 *  - Top-Left: Maison Monogram Title & Live Formation Telemetry
 *  - Top-Right: Camera Lock Status Pill (STRICTLY reflects interactionStrength >= 0.5 lock)
 *  - Bottom-Left: MediaPipe Gesture Vision Dock + Golden Hand Skeleton PiP + Mode Toggle
 */
export function LuxuryHUD() {
  const { videoRef, overlayCanvasRef } = useHandLandmarker();

  const interactionStrength = useTreeStore((s) => s.interactionStrength);
  const targetInteractionStrength = useTreeStore((s) => s.targetInteractionStrength);
  const toggleFormation = useTreeStore((s) => s.toggleFormation);
  const setTargetInteractionStrength = useTreeStore((s) => s.setTargetInteractionStrength);

  const gestureEnabled = useTreeStore((s) => s.gestureEnabled);
  const setGestureEnabled = useTreeStore((s) => s.setGestureEnabled);
  const handStatus = useTreeStore((s) => s.handStatus);
  const handGesture = useTreeStore((s) => s.handGesture);
  const handDetected = useTreeStore((s) => s.handDetected);
  const handError = useTreeStore((s) => s.handError);

  const isCameraLocked = interactionStrength >= 0.5;
  const isTargetChaos = targetInteractionStrength < 0.5;
  const formedPct = Math.round(interactionStrength * 100);

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none">
      {/* Top-Left: Editorial Luxury Maison Title */}
      <header
        className="fixed top-6 left-6 sm:top-8 sm:left-8 max-w-sm"
        style={{ textShadow: '0 2px 18px rgba(2, 6, 5, 0.92), 0 0 32px rgba(2, 6, 5, 0.85)' }}
      >
        <div className="flex items-center gap-2.5 mb-1.5">
          <span className="w-6 h-[1px] bg-gradient-to-r from-[#e8c15a] to-transparent" />
          <span className="font-sans text-[10px] tracking-[0.34em] uppercase text-[#e8c15a]/90">
            Haute Noël · Interactive WebGL
          </span>
        </div>
        <h1 className="font-display text-2xl sm:text-3xl tracking-[0.14em] uppercase gold-shimmer-text leading-tight drop-shadow-[0_2px_14px_rgba(0,0,0,0.9)]">
          L&apos;Arbre d&apos;Or
        </h1>
        <p className="font-serif italic text-sm sm:text-base text-[#efe0bc]/85 mt-0.5 tracking-wide">
          Grand Luxury Interactive Christmas Tree
        </p>
      </header>

      {/* Top-Right: Strict Camera Lock & Formation State Indicator */}
      <div className="fixed top-6 right-6 sm:top-8 sm:right-8 flex flex-col items-end gap-2">
        <div className="luxury-glass rounded-full px-4 py-2 flex items-center gap-2.5 shadow-goldGlow">
          {isCameraLocked ? (
            <>
              <Lock className="w-3.5 h-3.5 text-[#38d698]" />
              <span className="font-display text-[10px] tracking-[0.2em] uppercase text-[#e7f7ee]">
                Imperial Front · Locked
              </span>
            </>
          ) : (
            <>
              <Compass className="w-3.5 h-3.5 text-[#ffd873] animate-spin" style={{ animationDuration: '9s' }} />
              <span className="font-display text-[10px] tracking-[0.2em] uppercase text-[#ffe7a8]">
                Parallax Orbit · Unlocked
              </span>
            </>
          )}
        </div>

        <div
          className="text-[10px] tracking-[0.22em] uppercase text-[#e4d2a6]/80 pr-2"
          style={{ textShadow: '0 1px 12px rgba(2, 6, 5, 0.95)' }}
        >
          {isCameraLocked
            ? 'Form: Orderly Spruce · 95K Particles'
            : 'Move Hand or Cursor to Orbit Nebula'}
        </div>
      </div>

      {/* Bottom-Left: Gesture Vision PiP + Hybrid Controls */}
      <div className="fixed bottom-6 left-6 sm:left-8 flex flex-col items-start gap-3 pointer-events-auto">
        {/* Live Webcam + Golden Hand Skeleton PiP (visible when Gesture Control is active) */}
        {gestureEnabled && (
          <div className="luxury-glass rounded-2xl overflow-hidden w-[216px] shadow-goldGlow">
            <div className="relative w-full h-[132px] bg-[#030b08]">
              <video
                ref={videoRef}
                playsInline
                muted
                className="w-full h-full object-cover -scale-x-100 opacity-55"
              />
              <canvas
                ref={overlayCanvasRef}
                width={216}
                height={132}
                className="absolute inset-0 w-full h-full"
              />

              {/* Vision status pill overlay */}
              <div className="absolute top-2 left-2 right-2 flex items-center justify-between">
                <span className="px-2 py-0.5 rounded-full text-[9px] tracking-[0.16em] uppercase bg-[#020806]/75 border border-[#e8c15a]/35 text-[#f7df9d]">
                  {handStatus === 'loading'
                    ? 'Loading AI Vision...'
                    : handStatus === 'active'
                      ? handDetected
                        ? handGesture === 'open'
                          ? 'Open Palm · Chaos'
                          : handGesture === 'closed'
                            ? 'Closed Fist · Formed'
                            : 'Hand Tracked'
                        : 'Show Palm to Camera'
                      : 'Vision Offline'}
                </span>
              </div>
            </div>

            {handError ? (
              <p className="px-3 py-2 text-[10px] leading-relaxed text-[#f7b2a8] bg-[#2a090e]/60">
                {handError}
              </p>
            ) : (
              <div className="px-3 py-2 flex items-center justify-between text-[10px] text-[#d6c59c]/80 border-t border-[#e8c15a]/15">
                <span>🖐 Open: Explode</span>
                <span>✊ Fist: Reform</span>
              </div>
            )}
          </div>
        )}

        {/* Formation Strength Telemetry & Direct Controls */}
        <div className="luxury-glass rounded-2xl p-3.5 w-[278px] sm:w-[306px] shadow-goldGlow">
          {/* Interactive Formation / Chaos State Bar */}
          <div className="flex items-center justify-between text-[10px] tracking-[0.18em] uppercase mb-2">
            <span className="text-[#f7de9c] flex items-center gap-1.5">
              {isCameraLocked ? (
                <Trees className="w-3.5 h-3.5 text-[#38d698]" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 text-[#ffd873]" />
              )}
              {isCameraLocked ? 'Tree Formed' : 'Chaos Unleashed'}
            </span>
            <span className="font-mono text-[#e8c15a]">{(interactionStrength).toFixed(2)}</span>
          </div>

          {/* Clickable / Scrubbable Luxury Gold Gradient Bar */}
          <div className="relative h-2 rounded-full bg-[#091c15] border border-[#e8c15a]/25 overflow-hidden mb-3">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#b88628] via-[#f5d378] to-[#29b87e] transition-[width] duration-100"
              style={{ width: `${formedPct}%` }}
            />
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={targetInteractionStrength}
              onChange={(e) => setTargetInteractionStrength(parseFloat(e.target.value))}
              aria-label="Tree formation strength"
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
          </div>

          {/* Primary Action Row */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleFormation}
              className="flex-1 rounded-xl px-3.5 py-2.5 flex items-center justify-center gap-2 text-[11px] font-display tracking-[0.15em] uppercase transition-all duration-300 border border-[#e8c15a]/45 bg-[#e8c15a]/14 hover:bg-[#e8c15a]/24 text-[#fff1c9] hover:shadow-goldGlow"
            >
              {isTargetChaos ? (
                <>
                  <Trees className="w-3.5 h-3.5 text-[#38d698]" />
                  <span>Reform Tree</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5 text-[#ffd873]" />
                  <span>Unleash Chaos</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setGestureEnabled(!gestureEnabled)}
              title={gestureEnabled ? 'Disable Hand Tracking' : 'Enable MediaPipe Hand Gestures'}
              className={`rounded-xl px-3.5 py-2.5 flex items-center gap-1.5 text-[11px] font-display tracking-[0.12em] uppercase transition-all duration-300 border ${
                gestureEnabled
                  ? 'border-[#38d698]/60 bg-[#0d4d35]/55 text-[#c8ffe6]'
                  : 'border-[#e8c15a]/30 bg-[#081913]/70 text-[#e8c15a] hover:border-[#e8c15a]/60'
              }`}
            >
              {gestureEnabled ? (
                <>
                  <CameraOff className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Stop</span>
                </>
              ) : (
                <>
                  <Camera className="w-3.5 h-3.5" />
                  <Hand className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>

          <p className="mt-2.5 text-[10px] text-[#b9a882]/65 tracking-wide flex items-center justify-between">
            <span>Press Space to toggle</span>
            <span>Camera Gesture Ready</span>
          </p>
        </div>
      </div>
    </div>
  );
}
export default LuxuryHUD;

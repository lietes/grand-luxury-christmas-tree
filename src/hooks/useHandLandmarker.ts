import { useEffect, useRef } from 'react';
import type { HandLandmarker, NormalizedLandmark } from '@mediapipe/tasks-vision';
import { treeRuntime, useTreeStore, type HandGesture } from '../stores/useTreeStore';

const HAND_CONNECTIONS: ReadonlyArray<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const WASM_BASE_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm';
const HAND_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

function dist2D(a: NormalizedLandmark, b: NormalizedLandmark): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

/**
 * Scale-invariant Open Palm vs. Closed Fist classifier.
 * Returns continuous openness in [0, 1] and smoothed palm center coordinates.
 */
function analyzeHandLandmarks(landmarks: NormalizedLandmark[]): {
  openness: number;
  palmX: number;
  palmY: number;
} {
  const wrist = landmarks[0];
  const indexMcp = landmarks[5];
  const middleMcp = landmarks[9];
  const ringMcp = landmarks[13];
  const pinkyMcp = landmarks[17];

  // Stable scale reference: distance from wrist to middle-finger knuckle
  const palmScale = Math.max(0.04, dist2D(wrist, middleMcp));

  // Four fingers: compare fingertip distance from wrist vs PIP joint distance
  const fingerTriplets: ReadonlyArray<[number, number, number]> = [
    [8, 6, 5],   // Index
    [12, 10, 9], // Middle
    [16, 14, 13], // Ring
    [20, 18, 17], // Pinky
  ];

  let scoreSum = 0;

  for (const [tipIdx, pipIdx, mcpIdx] of fingerTriplets) {
    const tip = landmarks[tipIdx];
    const pip = landmarks[pipIdx];
    const mcp = landmarks[mcpIdx];

    const tipWristRatio = dist2D(tip, wrist) / Math.max(0.001, dist2D(pip, wrist));
    const tipMcpNorm = dist2D(tip, mcp) / palmScale;

    // Smooth finger extension score in [0, 1]
    const extByWrist = Math.max(0, Math.min(1, (tipWristRatio - 0.96) / 0.42));
    const extByMcp = Math.max(0, Math.min(1, (tipMcpNorm - 0.36) / 0.48));
    scoreSum += extByWrist * 0.6 + extByMcp * 0.4;
  }

  // Thumb extension relative to opposite palm edge & index knuckle
  const thumbTip = landmarks[4];
  const thumbAcross = dist2D(thumbTip, pinkyMcp) / palmScale;
  const thumbSpread = dist2D(thumbTip, indexMcp) / palmScale;
  const thumbScore = Math.max(
    0,
    Math.min(1, ((thumbAcross - 0.65) / 0.65) * 0.6 + ((thumbSpread - 0.28) / 0.48) * 0.4)
  );

  const openness = Math.max(0, Math.min(1, (scoreSum + thumbScore) / 5.0));

  // Stable palm centroid across wrist + all 4 MCP joints
  const palmX = (wrist.x + indexMcp.x + middleMcp.x + ringMcp.x + pinkyMcp.x) / 5;
  const palmY = (wrist.y + indexMcp.y + middleMcp.y + ringMcp.y + pinkyMcp.y) / 5;

  return { openness, palmX, palmY };
}

function drawGoldenHandSkeleton(
  canvas: HTMLCanvasElement,
  landmarks: NormalizedLandmark[],
  gesture: HandGesture
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const strokeColor =
    gesture === 'open'
      ? 'rgba(255, 224, 130, 0.92)'
      : gesture === 'closed'
        ? 'rgba(56, 214, 152, 0.92)'
        : 'rgba(232, 193, 90, 0.65)';

  // Mirror X to match natural mirrored webcam preview
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 1.8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const [a, b] of HAND_CONNECTIONS) {
    const la = landmarks[a];
    const lb = landmarks[b];
    ctx.moveTo((1 - la.x) * w, la.y * h);
    ctx.lineTo((1 - lb.x) * w, lb.y * h);
  }
  ctx.stroke();

  // Landmarks as glowing golden jewel points
  for (let i = 0; i < landmarks.length; i++) {
    const pt = landmarks[i];
    const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
    ctx.fillStyle = isTip ? '#fff7d6' : strokeColor;
    ctx.beginPath();
    ctx.arc((1 - pt.x) * w, pt.y * h, isTip ? 3.2 : 2.0, 0, Math.PI * 2);
    ctx.fill();
  }
}

export interface UseHandLandmarkerResult {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  overlayCanvasRef: React.RefObject<HTMLCanvasElement | null>;
}

/**
 * MediaPipe HandLandmarker integration hook.
 *
 * Gesture Mapping (Strict):
 *  - Open Hand (openness >= 0.62)   -> targetInteractionStrength = 0.0 (Chaos Unleashed)
 *  - Closed Fist (openness <= 0.36) -> targetInteractionStrength = 1.0 (Tree Formed)
 *  - Palm XY                        -> feeds treeRuntime.pointerX/Y (CameraRig enforces
 *                                      strict lock when interactionStrength >= 0.5)
 */
export function useHandLandmarker(): UseHandLandmarkerResult {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const gestureEnabled = useTreeStore((s) => s.gestureEnabled);
  const setTargetInteractionStrength = useTreeStore((s) => s.setTargetInteractionStrength);
  const setHandTelemetry = useTreeStore((s) => s.setHandTelemetry);

  useEffect(() => {
    if (!gestureEnabled) {
      treeRuntime.handControllingPointer = false;
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let stream: MediaStream | null = null;
    let landmarker: HandLandmarker | null = null;

    let smoothOpenness = 0.2;
    let smoothX = 0;
    let smoothY = 0;
    let currentGesture: HandGesture = 'none';
    let lastVideoTime = -1;
    let lastUiSync = 0;

    async function startVisionPipeline() {
      setHandTelemetry({
        handStatus: 'loading',
        handError: null,
        handDetected: false,
        handGesture: 'none',
      });

      if (!navigator.mediaDevices?.getUserMedia) {
        setHandTelemetry({
          handStatus: 'error',
          handError: 'Camera API unavailable in this browser context.',
        });
        return;
      }

      // 1. Request webcam stream
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: 640 },
            height: { ideal: 480 },
            facingMode: 'user',
          },
          audio: false,
        });
      } catch (err) {
        if (cancelled) return;
        const message =
          err instanceof DOMException && err.name === 'NotAllowedError'
            ? 'Camera permission denied. Use Space or HUD toggle anytime.'
            : 'No webcam detected. Interactive mouse & Space controls remain active.';
        setHandTelemetry({
          handStatus: err instanceof DOMException && err.name === 'NotAllowedError' ? 'denied' : 'error',
          handError: message,
        });
        return;
      }

      if (cancelled) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play().catch(() => {});
      }

      // 2. Initialize MediaPipe HandLandmarker (GPU delegate with CPU fallback)
      try {
        const visionModule = await import('@mediapipe/tasks-vision');
        const filesetResolver = await visionModule.FilesetResolver.forVisionTasks(WASM_BASE_URL);

        try {
          landmarker = await visionModule.HandLandmarker.createFromOptions(filesetResolver, {
            baseOptions: {
              modelAssetPath: HAND_MODEL_URL,
              delegate: 'GPU',
            },
            runningMode: 'VIDEO',
            numHands: 1,
            minHandDetectionConfidence: 0.55,
            minHandPresenceConfidence: 0.55,
            minTrackingConfidence: 0.55,
          });
        } catch {
          // Graceful fallback to CPU delegate if WebGL vision delegate is unsupported
          landmarker = await visionModule.HandLandmarker.createFromOptions(filesetResolver, {
            baseOptions: {
              modelAssetPath: HAND_MODEL_URL,
              delegate: 'CPU',
            },
            runningMode: 'VIDEO',
            numHands: 1,
            minHandDetectionConfidence: 0.55,
            minHandPresenceConfidence: 0.55,
            minTrackingConfidence: 0.55,
          });
        }
      } catch {
        if (cancelled) return;
        setHandTelemetry({
          handStatus: 'error',
          handError: 'Could not load MediaPipe vision model (check network access).',
        });
        return;
      }

      if (cancelled) {
        landmarker.close();
        return;
      }

      setHandTelemetry({ handStatus: 'active', handError: null });

      // 3. Detection loop
      const detectFrame = () => {
        if (cancelled) return;

        const vid = videoRef.current;
        const overlay = overlayCanvasRef.current;

        if (vid && landmarker && vid.readyState >= 2 && vid.currentTime !== lastVideoTime) {
          lastVideoTime = vid.currentTime;
          const nowMs = performance.now();
          const result = landmarker.detectForVideo(vid, nowMs);

          if (result.landmarks && result.landmarks.length > 0) {
            const hand = result.landmarks[0];
            const { openness, palmX, palmY } = analyzeHandLandmarks(hand);

            // Smooth openness & palm coordinates with exponential moving average
            smoothOpenness = smoothOpenness * 0.72 + openness * 0.28;

            // Mirror X for natural control; map [0, 1] -> [-1, 1]
            const targetX = Math.max(-1, Math.min(1, (0.5 - palmX) * 2.2));
            const targetY = Math.max(-1, Math.min(1, (0.5 - palmY) * 2.0));
            smoothX = smoothX * 0.8 + targetX * 0.2;
            smoothY = smoothY * 0.8 + targetY * 0.2;

            treeRuntime.handControllingPointer = true;
            treeRuntime.pointerX = smoothX;
            treeRuntime.pointerY = smoothY;

            // Hysteresis band eliminates jitter between Open and Closed gestures
            if (smoothOpenness >= 0.62) {
              currentGesture = 'open';
              setTargetInteractionStrength(0.0); // Chaos Unleashed
            } else if (smoothOpenness <= 0.36) {
              currentGesture = 'closed';
              setTargetInteractionStrength(1.0); // Tree Formed
            }

            if (overlay) {
              drawGoldenHandSkeleton(overlay, hand, currentGesture);
            }

            if (nowMs - lastUiSync > 90) {
              lastUiSync = nowMs;
              setHandTelemetry({
                handDetected: true,
                handGesture: currentGesture,
                handOpenness: smoothOpenness,
              });
            }
          } else {
            treeRuntime.handControllingPointer = false;
            if (overlay) {
              const ctx = overlay.getContext('2d');
              ctx?.clearRect(0, 0, overlay.width, overlay.height);
            }
            if (nowMs - lastUiSync > 140) {
              lastUiSync = nowMs;
              setHandTelemetry({
                handDetected: false,
                handGesture: 'none',
              });
            }
          }
        }

        rafId = requestAnimationFrame(detectFrame);
      };

      rafId = requestAnimationFrame(detectFrame);
    }

    startVisionPipeline();

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      treeRuntime.handControllingPointer = false;
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
      if (landmarker) {
        landmarker.close();
      }
    };
  }, [gestureEnabled, setTargetInteractionStrength, setHandTelemetry]);

  return { videoRef, overlayCanvasRef };
}

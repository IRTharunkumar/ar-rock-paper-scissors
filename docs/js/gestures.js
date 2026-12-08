import { FilesetResolver, GestureRecognizer } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";

const WASM_ROOT = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task";

const GESTURE_MAP = {
    Closed_Fist: "ROCK",
    Open_Palm: "PAPER",
    Victory: "SCISSORS"
};

const HAND_CONNECTIONS = [
    [0, 1], [1, 2], [2, 3], [3, 4],
    [0, 5], [5, 6], [6, 7], [7, 8],
    [5, 9], [9, 10], [10, 11], [11, 12],
    [9, 13], [13, 14], [14, 15], [15, 16],
    [13, 17], [0, 17], [17, 18], [18, 19], [19, 20]
];

/**
 * MediaPipe GestureRecognizer controller.
 * Maps Closed_Fist -> ROCK, Open_Palm -> PAPER, Victory -> SCISSORS,
 * applies confidence filtering + multi-frame stability, draws AR hand landmarks,
 * and outputs mirrored normalized hand coordinates for 3D AR tracking.
 */
export class GestureTracker {
    constructor({ videoEl, canvasEl, onDetection, onLoadingChange, onError }) {
        this.videoEl = videoEl;
        this.canvasEl = canvasEl;
        this.ctx = canvasEl.getContext("2d");
        this.onDetection = onDetection || (() => {});
        this.onLoadingChange = onLoadingChange || (() => {});
        this.onError = onError || (() => {});

        this.recognizer = null;
        this.loading = false;
        this.running = false;
        this.rafId = null;
        this.lastVideoTime = -1;

        this.confidenceThreshold = 0.62;
        this.stabilityBuffer = [];
        this.requiredStableFrames = 4;
        this.lastStableGesture = "NONE";
        this.lastStableConfidence = 0;
    }

    setConfidenceThreshold(value) {
        this.confidenceThreshold = Math.max(0.4, Math.min(0.95, Number(value) || 0.62));
    }

    async ensureModelLoaded() {
        if (this.recognizer) {
            return true;
        }
        if (this.loading) {
            return false;
        }

        this.loading = true;
        this.onLoadingChange(true);

        try {
            const vision = await FilesetResolver.forVisionTasks(WASM_ROOT);
            this.recognizer = await GestureRecognizer.createFromOptions(vision, {
                baseOptions: {
                    modelAssetPath: MODEL_URL,
                    delegate: "GPU"
                },
                runningMode: "VIDEO",
                numHands: 1
            });
            return true;
        } catch (gpuError) {
            // Fallback to CPU delegate if WebGL/GPU delegate is unavailable on older Windows drivers
            try {
                const vision = await FilesetResolver.forVisionTasks(WASM_ROOT);
                this.recognizer = await GestureRecognizer.createFromOptions(vision, {
                    baseOptions: {
                        modelAssetPath: MODEL_URL,
                        delegate: "CPU"
                    },
                    runningMode: "VIDEO",
                    numHands: 1
                });
                return true;
            } catch (err) {
                this.onError("Failed to load MediaPipe GestureRecognizer model: " + (err?.message || err));
                return false;
            }
        } finally {
            this.loading = false;
            this.onLoadingChange(false);
        }
    }

    async startLoop() {
        const ready = await this.ensureModelLoaded();
        if (!ready) {
            return false;
        }
        if (this.running) {
            return true;
        }
        this.running = true;
        this.lastVideoTime = -1;
        this.stabilityBuffer = [];
        this.loop();
        return true;
    }

    stopLoop() {
        this.running = false;
        if (this.rafId) {
            cancelAnimationFrame(this.rafId);
            this.rafId = null;
        }
        this.stabilityBuffer = [];
        this.lastStableGesture = "NONE";
        this.lastStableConfidence = 0;
        this.clearCanvas();
        this.onDetection({
            gesture: "NONE",
            rawCategory: "--",
            confidence: 0,
            stable: false,
            handDetected: false,
            handPosition: null
        });
    }

    loop() {
        if (!this.running) {
            return;
        }

        if (this.videoEl.readyState >= 2 && this.recognizer) {
            if (this.canvasEl.width !== this.videoEl.videoWidth || this.canvasEl.height !== this.videoEl.videoHeight) {
                this.canvasEl.width = this.videoEl.videoWidth || 640;
                this.canvasEl.height = this.videoEl.videoHeight || 480;
            }

            const nowMs = performance.now();
            if (this.videoEl.currentTime !== this.lastVideoTime) {
                this.lastVideoTime = this.videoEl.currentTime;
                try {
                    const result = this.recognizer.recognizeForVideo(this.videoEl, nowMs);
                    this.processResult(result);
                } catch (err) {
                    console.warn("GestureRecognizer frame error:", err);
                }
            }
        }

        this.rafId = requestAnimationFrame(() => this.loop());
    }

    processResult(result) {
        this.clearCanvas();

        const landmarks = result?.landmarks?.[0];
        const topGesture = result?.gestures?.[0]?.[0];

        if (!landmarks) {
            this.stabilityBuffer = [];
            this.lastStableGesture = "NONE";
            this.lastStableConfidence = 0;
            this.onDetection({
                gesture: "NONE",
                rawCategory: "--",
                confidence: 0,
                stable: false,
                handDetected: false,
                handPosition: null
            });
            return;
        }

        const rawCategory = topGesture?.categoryName || "None";
        const score = topGesture?.score || 0;
        const mapped = GESTURE_MAP[rawCategory] || "NONE";
        const accepted = mapped !== "NONE" && score >= this.confidenceThreshold;

        // Draw neon skeleton & hand halo
        this.drawHandOverlay(landmarks, accepted ? mapped : "NONE");

        // Update stability buffer
        this.stabilityBuffer.push({
            gesture: accepted ? mapped : "NONE",
            confidence: accepted ? score : 0
        });
        if (this.stabilityBuffer.length > 6) {
            this.stabilityBuffer.shift();
        }

        const counts = { ROCK: 0, PAPER: 0, SCISSORS: 0, NONE: 0 };
        const confSums = { ROCK: 0, PAPER: 0, SCISSORS: 0, NONE: 0 };
        for (const item of this.stabilityBuffer) {
            counts[item.gesture]++;
            confSums[item.gesture] += item.confidence;
        }

        let stableGesture = "NONE";
        let stableCount = 0;
        for (const key of ["ROCK", "PAPER", "SCISSORS"]) {
            if (counts[key] > stableCount) {
                stableCount = counts[key];
                stableGesture = key;
            }
        }

        const isStable = stableCount >= this.requiredStableFrames;
        const avgConfidence = isStable ? confSums[stableGesture] / stableCount : score;

        if (isStable) {
            this.lastStableGesture = stableGesture;
            this.lastStableConfidence = avgConfidence;
        } else {
            this.lastStableGesture = "NONE";
            this.lastStableConfidence = 0;
        }

        // Palm center (landmark 9), mirrored on X to match selfie camera display
        const palm = landmarks[9];
        const mirroredPos = {
            x: 1 - palm.x,
            y: palm.y,
            z: palm.z || 0
        };

        this.onDetection({
            gesture: isStable ? stableGesture : (accepted ? mapped : "NONE"),
            rawCategory,
            confidence: accepted ? avgConfidence : score,
            stable: isStable,
            handDetected: true,
            handPosition: mirroredPos
        });
    }

    getStableSnapshot() {
        if (this.lastStableGesture !== "NONE" && this.lastStableConfidence >= this.confidenceThreshold) {
            return {
                gesture: this.lastStableGesture,
                confidence: this.lastStableConfidence
            };
        }
        return null;
    }

    clearCanvas() {
        if (this.ctx && this.canvasEl) {
            this.ctx.clearRect(0, 0, this.canvasEl.width, this.canvasEl.height);
        }
    }

    drawHandOverlay(landmarks, activeGesture) {
        const w = this.canvasEl.width;
        const h = this.canvasEl.height;
        const ctx = this.ctx;
        const palm = landmarks[9];

        ctx.save();

        // Glowing aura around palm center
        const auraColor = activeGesture === "NONE" ? "rgba(0, 240, 255, 0.32)" : "rgba(0, 255, 157, 0.48)";
        const gradient = ctx.createRadialGradient(
            palm.x * w, palm.y * h, 6,
            palm.x * w, palm.y * h, 68
        );
        gradient.addColorStop(0, auraColor);
        gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(palm.x * w, palm.y * h, 68, 0, Math.PI * 2);
        ctx.fill();

        // Hand bones
        ctx.strokeStyle = activeGesture === "NONE" ? "#00f0ff" : "#00ff9d";
        ctx.lineWidth = 3;
        ctx.shadowColor = ctx.strokeStyle;
        ctx.shadowBlur = 10;
        for (const [aIdx, bIdx] of HAND_CONNECTIONS) {
            const a = landmarks[aIdx];
            const b = landmarks[bIdx];
            ctx.beginPath();
            ctx.moveTo(a.x * w, a.y * h);
            ctx.lineTo(b.x * w, b.y * h);
            ctx.stroke();
        }

        // Landmarks
        for (let i = 0; i < landmarks.length; i++) {
            const pt = landmarks[i];
            const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
            ctx.beginPath();
            ctx.arc(pt.x * w, pt.y * h, isTip ? 5.5 : 3.2, 0, Math.PI * 2);
            ctx.fillStyle = isTip ? "#b44cff" : "#ffffff";
            ctx.fill();
        }

        ctx.restore();
    }
}

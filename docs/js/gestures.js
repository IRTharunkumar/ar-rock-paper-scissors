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
 * Hybrid MediaPipe GestureRecognizer + 21-landmark geometric classifier.
 * Reliable across front-facing, tilted, and relaxed hands for ROCK, PAPER, and SCISSORS.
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
        this.loadPromise = null;
        this.running = false;
        this.rafId = null;
        this.lastVideoTime = -1;
        this.lastTimestampMs = 0;

        this.confidenceThreshold = 0.50;
        this.stabilityBuffer = [];
        this.requiredStableFrames = 2;
        this.lastStableGesture = "NONE";
        this.lastStableConfidence = 0;
        this.lastStableTimestamp = 0;
    }

    setConfidenceThreshold(value) {
        this.confidenceThreshold = Math.max(0.4, Math.min(0.95, Number(value) || 0.50));
    }

    async ensureModelLoaded() {
        if (this.recognizer) {
            return true;
        }
        if (this.loadPromise) {
            return this.loadPromise;
        }

        this.onLoadingChange(true);
        this.loadPromise = (async () => {
            try {
                const vision = await FilesetResolver.forVisionTasks(WASM_ROOT);
                try {
                    this.recognizer = await GestureRecognizer.createFromOptions(vision, {
                        baseOptions: {
                            modelAssetPath: MODEL_URL,
                            delegate: "GPU"
                        },
                        runningMode: "VIDEO",
                        numHands: 1
                    });
                    return true;
                } catch {
                    this.recognizer = await GestureRecognizer.createFromOptions(vision, {
                        baseOptions: {
                            modelAssetPath: MODEL_URL,
                            delegate: "CPU"
                        },
                        runningMode: "VIDEO",
                        numHands: 1
                    });
                    return true;
                }
            } catch (err) {
                this.onError("Failed to load MediaPipe GestureRecognizer model: " + (err?.message || err));
                this.loadPromise = null;
                return false;
            } finally {
                this.onLoadingChange(false);
            }
        })();

        return this.loadPromise;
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

        if (this.videoEl.readyState >= 2 && this.videoEl.videoWidth > 0 && this.recognizer) {
            if (this.canvasEl.width !== this.videoEl.videoWidth || this.canvasEl.height !== this.videoEl.videoHeight) {
                this.canvasEl.width = this.videoEl.videoWidth;
                this.canvasEl.height = this.videoEl.videoHeight;
            }

            if (this.videoEl.currentTime !== this.lastVideoTime) {
                this.lastVideoTime = this.videoEl.currentTime;
                const nowMs = Math.max(this.lastTimestampMs + 1, Math.round(performance.now()));
                this.lastTimestampMs = nowMs;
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
        const categories = result?.gestures?.[0] || [];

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

        // 1. Check MediaPipe GestureRecognizer categories
        let detectedGesture = "NONE";
        let detectedScore = 0;
        let rawCategory = categories[0]?.categoryName || "Hand";

        for (const cat of categories) {
            const mapped = GESTURE_MAP[cat.categoryName];
            if (mapped && cat.score >= this.confidenceThreshold && cat.score > detectedScore) {
                detectedGesture = mapped;
                detectedScore = cat.score;
                rawCategory = cat.categoryName;
            }
        }

        // 2. Always verify / fall back to 21-landmark geometry if MediaPipe returned None, Thumb_Up, or low score
        if (detectedGesture === "NONE") {
            const geom = this.classifyFromLandmarks(landmarks);
            if (geom.gesture !== "NONE" && geom.confidence >= this.confidenceThreshold) {
                detectedGesture = geom.gesture;
                detectedScore = geom.confidence;
                rawCategory = `${geom.label} (Landmark)`;
            }
        }

        this.drawHandOverlay(landmarks, detectedGesture);

        // 3. Stability buffer (2 of last 4 frames for fast, glitch-free lock)
        this.stabilityBuffer.push({
            gesture: detectedGesture,
            confidence: detectedGesture === "NONE" ? 0 : detectedScore
        });
        if (this.stabilityBuffer.length > 4) {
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
        const avgConfidence = isStable ? confSums[stableGesture] / stableCount : detectedScore;

        if (isStable) {
            this.lastStableGesture = stableGesture;
            this.lastStableConfidence = avgConfidence;
            this.lastStableTimestamp = Date.now();
        }

        const palm = landmarks[9];
        const mirroredPos = {
            x: 1 - palm.x,
            y: palm.y,
            z: palm.z || 0
        };

        this.onDetection({
            gesture: isStable ? stableGesture : detectedGesture,
            rawCategory,
            confidence: avgConfidence,
            stable: isStable,
            handDetected: true,
            handPosition: mirroredPos
        });
    }

    classifyFromLandmarks(lm) {
        const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
        const wrist = lm[0];
        const palmScale = Math.max(0.04, dist(wrist, lm[9]));

        const isExtended = (mcpIdx, pipIdx, tipIdx) => {
            const wristToTip = dist(wrist, lm[tipIdx]);
            const wristToPip = dist(wrist, lm[pipIdx]);
            const mcpToTip = dist(lm[mcpIdx], lm[tipIdx]);
            return wristToTip > wristToPip * 1.08 && mcpToTip > palmScale * 0.62;
        };

        const isCurled = (mcpIdx, pipIdx, tipIdx) => {
            const wristToTip = dist(wrist, lm[tipIdx]);
            const wristToPip = dist(wrist, lm[pipIdx]);
            const mcpToTip = dist(lm[mcpIdx], lm[tipIdx]);
            return wristToTip <= wristToPip * 1.12 || mcpToTip < palmScale * 0.58;
        };

        const indexExt = isExtended(5, 6, 8);
        const middleExt = isExtended(9, 10, 12);
        const ringExt = isExtended(13, 14, 16);
        const pinkyExt = isExtended(17, 18, 20);

        const curledCount =
            (isCurled(5, 6, 8) ? 1 : 0) +
            (isCurled(9, 10, 12) ? 1 : 0) +
            (isCurled(13, 14, 16) ? 1 : 0) +
            (isCurled(17, 18, 20) ? 1 : 0);

        const extendedCount =
            (indexExt ? 1 : 0) +
            (middleExt ? 1 : 0) +
            (ringExt ? 1 : 0) +
            (pinkyExt ? 1 : 0);

        // ROCK: closed fist (3 or 4 fingers curled, and index+middle not extended as Scissors)
        if (curledCount >= 3 && !(indexExt && middleExt)) {
            return { gesture: "ROCK", label: "Closed_Fist", confidence: curledCount === 4 ? 0.92 : 0.84 };
        }

        // SCISSORS: index + middle extended, ring + pinky not extended
        if (indexExt && middleExt && !ringExt && !pinkyExt) {
            return { gesture: "SCISSORS", label: "Victory", confidence: 0.90 };
        }

        // PAPER: open palm (at least 3 fingers extended including index, middle, ring)
        if (extendedCount >= 3 && indexExt && middleExt && ringExt) {
            return { gesture: "PAPER", label: "Open_Palm", confidence: extendedCount === 4 ? 0.92 : 0.84 };
        }

        return { gesture: "NONE", label: "Hand", confidence: 0 };
    }

    getStableSnapshot(maxAgeMs = 800) {
        if (
            this.lastStableGesture !== "NONE" &&
            this.lastStableConfidence >= this.confidenceThreshold &&
            Date.now() - this.lastStableTimestamp <= maxAgeMs
        ) {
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

        const auraColor = activeGesture === "NONE" ? "rgba(0, 240, 255, 0.32)" : "rgba(0, 255, 157, 0.50)";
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

/**
 * Real-time webcam capture and MediaPipe Hands gesture recognizer.
 * Detects ROCK (closed fist), PAPER (open palm), and SCISSORS (two fingers extended)
 * and renders glowing AR skeletal landmarks onto the overlay canvas.
 */
class HandTracker {
    constructor({ videoEl, backdropVideoEl, canvasEl, onGesture, onStatusChange }) {
        this.videoEl = videoEl;
        this.backdropVideoEl = backdropVideoEl;
        this.canvasEl = canvasEl;
        this.ctx = canvasEl.getContext("2d");
        this.onGesture = onGesture || (() => {});
        this.onStatusChange = onStatusChange || (() => {});

        this.stream = null;
        this.hands = null;
        this.running = false;
        this.busy = false;
        this.rafId = null;

        this.recentFrames = [];
        this.currentGesture = "NONE";
        this.currentConfidence = 0;
        this.lastValidGesture = null;
        this.lastValidTimestamp = 0;
    }

    static get HAND_CONNECTIONS() {
        return [
            [0, 1], [1, 2], [2, 3], [3, 4],
            [0, 5], [5, 6], [6, 7], [7, 8],
            [5, 9], [9, 10], [10, 11], [11, 12],
            [9, 13], [13, 14], [14, 15], [15, 16],
            [13, 17], [0, 17], [17, 18], [18, 19], [19, 20]
        ];
    }

    async start() {
        if (this.running) {
            return true;
        }

        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            this.reportUnavailable("WEBCAM UNSUPPORTED", "This browser does not support webcam capture. Switched to Manual Mode.");
            return false;
        }

        try {
            this.stream = await navigator.mediaDevices.getUserMedia({
                video: {
                    facingMode: "user",
                    width: { ideal: 640 },
                    height: { ideal: 480 }
                },
                audio: false
            });

            this.videoEl.srcObject = this.stream;
            if (this.backdropVideoEl) {
                this.backdropVideoEl.srcObject = this.stream;
            }
            await this.videoEl.play();

            this.canvasEl.width = this.videoEl.videoWidth || 640;
            this.canvasEl.height = this.videoEl.videoHeight || 480;

            if (typeof window.Hands !== "function") {
                this.reportUnavailable(
                    "MEDIAPIPE UNAVAILABLE",
                    "Hand-tracking library could not load (check internet access). Switched to Manual Mode."
                );
                return false;
            }

            this.hands = new window.Hands({
                locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/${file}`
            });
            this.hands.setOptions({
                maxNumHands: 1,
                modelComplexity: 1,
                minDetectionConfidence: 0.68,
                minTrackingConfidence: 0.65
            });
            this.hands.onResults((results) => this.handleResults(results));

            this.running = true;
            this.onStatusChange({ available: true, title: "CAMERA ACTIVE", message: "MediaPipe Hands tracking live." });
            this.processLoop();
            return true;
        } catch (error) {
            const { title, message } = this.describeMediaError(error);
            this.stop();
            this.reportUnavailable(title, message);
            return false;
        }
    }

    stop() {
        this.running = false;
        if (this.rafId) {
            cancelAnimationFrame(this.rafId);
            this.rafId = null;
        }
        if (this.stream) {
            this.stream.getTracks().forEach((track) => track.stop());
            this.stream = null;
        }
        if (this.videoEl) {
            this.videoEl.srcObject = null;
        }
        if (this.backdropVideoEl) {
            this.backdropVideoEl.srcObject = null;
        }
        this.clearCanvas();
    }

    reportUnavailable(title, message) {
        this.onStatusChange({ available: false, title, message });
    }

    describeMediaError(error) {
        const name = error?.name || "";
        if (name === "NotAllowedError" || name === "PermissionDeniedError") {
            return {
                title: "CAMERA PERMISSION DENIED",
                message: "Webcam permission was blocked. Allow camera access in your browser or play using Manual Mode."
            };
        }
        if (name === "NotFoundError" || name === "DevicesNotFoundError") {
            return {
                title: "NO WEBCAM DETECTED",
                message: "No camera hardware was found on this PC. Switched automatically to Manual Mode."
            };
        }
        if (name === "NotReadableError" || name === "TrackStartError") {
            return {
                title: "CAMERA IN USE",
                message: "Another app is using your webcam. Close it and click Enable Camera, or use Manual Mode."
            };
        }
        return {
            title: "CAMERA ERROR",
            message: error?.message || "Could not start webcam. Switched to Manual Mode."
        };
    }

    async processLoop() {
        if (!this.running) {
            return;
        }
        if (this.videoEl.readyState >= 2 && !this.busy && this.hands) {
            this.busy = true;
            try {
                await this.hands.send({ image: this.videoEl });
            } catch (err) {
                console.warn("MediaPipe frame error:", err);
            } finally {
                this.busy = false;
            }
        }
        this.rafId = requestAnimationFrame(() => this.processLoop());
    }

    handleResults(results) {
        this.clearCanvas();
        const landmarksList = results?.multiHandLandmarks;
        if (!landmarksList || landmarksList.length === 0) {
            this.pushFrame("NONE", 0);
            return;
        }

        const landmarks = landmarksList[0];
        this.drawHandOverlay(landmarks);

        const classified = this.classifyGesture(landmarks);
        this.pushFrame(classified.gesture, classified.confidence);
    }

    pushFrame(gesture, confidence) {
        this.recentFrames.push({ gesture, confidence });
        if (this.recentFrames.length > 7) {
            this.recentFrames.shift();
        }

        const counts = { ROCK: 0, PAPER: 0, SCISSORS: 0, NONE: 0 };
        const confSums = { ROCK: 0, PAPER: 0, SCISSORS: 0, NONE: 0 };

        for (const frame of this.recentFrames) {
            counts[frame.gesture] = (counts[frame.gesture] || 0) + 1;
            confSums[frame.gesture] = (confSums[frame.gesture] || 0) + frame.confidence;
        }

        let bestGesture = "NONE";
        let bestCount = 0;
        for (const [key, count] of Object.entries(counts)) {
            if (count > bestCount) {
                bestCount = count;
                bestGesture = key;
            }
        }

        const avgConf = bestCount > 0 ? confSums[bestGesture] / bestCount : 0;
        const stability = bestCount / this.recentFrames.length;
        const finalConfidence = bestGesture === "NONE" ? 0 : Math.min(0.99, avgConf * (0.7 + 0.3 * stability));

        this.currentGesture = bestGesture;
        this.currentConfidence = finalConfidence;

        if (bestGesture !== "NONE" && finalConfidence >= 0.62) {
            this.lastValidGesture = bestGesture;
            this.lastValidTimestamp = Date.now();
        }

        this.onGesture({
            gesture: this.currentGesture,
            confidence: this.currentConfidence
        });
    }

    /**
     * Returns the current stabilized gesture, or a very recent valid gesture within maxAgeMs.
     */
    getBestRecentGesture(maxAgeMs = 650) {
        if (this.currentGesture !== "NONE" && this.currentConfidence >= 0.6) {
            return { gesture: this.currentGesture, confidence: this.currentConfidence };
        }
        if (this.lastValidGesture && Date.now() - this.lastValidTimestamp <= maxAgeMs) {
            return { gesture: this.lastValidGesture, confidence: Math.max(0.75, this.currentConfidence) };
        }
        return null;
    }

    classifyGesture(lm) {
        const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));

        const wrist = lm[0];
        const palmScale = Math.max(0.05, dist(wrist, lm[9]));

        const isFingerExtended = (mcpIdx, pipIdx, tipIdx) => {
            const wristToTip = dist(wrist, lm[tipIdx]);
            const wristToPip = dist(wrist, lm[pipIdx]);
            const mcpToTip = dist(lm[mcpIdx], lm[tipIdx]);
            const mcpToPip = dist(lm[mcpIdx], lm[pipIdx]);
            return wristToTip > wristToPip * 1.09 && mcpToTip > mcpToPip * 1.15;
        };

        const indexOpen = isFingerExtended(5, 6, 8);
        const middleOpen = isFingerExtended(9, 10, 12);
        const ringOpen = isFingerExtended(13, 14, 16);
        const pinkyOpen = isFingerExtended(17, 18, 20);
        const thumbOpen = dist(lm[17], lm[4]) > dist(lm[17], lm[3]) * 1.1 && dist(lm[5], lm[4]) > palmScale * 0.42;

        // ROCK: Closed fist (all four fingers curled)
        if (!indexOpen && !middleOpen && !ringOpen && !pinkyOpen) {
            const curledBonus = thumbOpen ? 0.86 : 0.96;
            return { gesture: "ROCK", confidence: curledBonus };
        }

        // SCISSORS: Index & Middle extended, Ring & Pinky curled
        if (indexOpen && middleOpen && !ringOpen && !pinkyOpen) {
            const spread = dist(lm[8], lm[12]) / palmScale;
            const confidence = spread > 0.25 ? 0.96 : 0.86;
            return { gesture: "SCISSORS", confidence };
        }

        // PAPER: All four fingers extended (open palm)
        if (indexOpen && middleOpen && ringOpen && pinkyOpen) {
            const confidence = thumbOpen ? 0.97 : 0.89;
            return { gesture: "PAPER", confidence };
        }

        return { gesture: "NONE", confidence: 0 };
    }

    clearCanvas() {
        if (this.ctx && this.canvasEl) {
            this.ctx.clearRect(0, 0, this.canvasEl.width, this.canvasEl.height);
        }
    }

    drawHandOverlay(landmarks) {
        const w = this.canvasEl.width;
        const h = this.canvasEl.height;
        const ctx = this.ctx;

        ctx.save();
        ctx.lineCap = "round";
        ctx.lineJoin = "round";

        // Draw neon skeleton bones
        ctx.strokeStyle = "rgba(0, 240, 255, 0.88)";
        ctx.shadowColor = "#00f0ff";
        ctx.shadowBlur = 10;
        ctx.lineWidth = 3;

        for (const [startIdx, endIdx] of HandTracker.HAND_CONNECTIONS) {
            const a = landmarks[startIdx];
            const b = landmarks[endIdx];
            ctx.beginPath();
            ctx.moveTo(a.x * w, a.y * h);
            ctx.lineTo(b.x * w, b.y * h);
            ctx.stroke();
        }

        // Draw glowing landmark joints
        for (let i = 0; i < landmarks.length; i++) {
            const pt = landmarks[i];
            const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
            ctx.beginPath();
            ctx.arc(pt.x * w, pt.y * h, isTip ? 5.5 : 3.5, 0, Math.PI * 2);
            ctx.fillStyle = isTip ? "#b44cff" : "#ffffff";
            ctx.shadowColor = isTip ? "#b44cff" : "#00f0ff";
            ctx.shadowBlur = 12;
            ctx.fill();
        }

        ctx.restore();
    }
}

window.HandTracker = HandTracker;

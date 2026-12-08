/**
 * Real webcam controller using navigator.mediaDevices.getUserMedia.
 * Supports start, stop, restart, configurable resolution, selfie mirroring,
 * and strict error reporting (never produces fake camera footage).
 */
export class WebcamManager {
    constructor({ previewVideo, arBackgroundVideo, onStatusChange }) {
        this.previewVideo = previewVideo;
        this.arBackgroundVideo = arBackgroundVideo;
        this.onStatusChange = onStatusChange || (() => {});

        this.stream = null;
        this.status = "OFFLINE";
        this.resolution = { width: 640, height: 480 };
        this.arBackgroundEnabled = true;
    }

    setResolution(resString) {
        const [w, h] = String(resString).split("x").map(Number);
        if (w > 0 && h > 0) {
            this.resolution = { width: w, height: h };
        }
    }

    setArBackgroundEnabled(enabled) {
        this.arBackgroundEnabled = Boolean(enabled);
        this.syncArBackgroundVisibility();
    }

    syncArBackgroundVisibility() {
        if (!this.arBackgroundVideo) {
            return;
        }
        const shouldShow = this.status === "ACTIVE" && this.arBackgroundEnabled;
        this.arBackgroundVideo.classList.toggle("hidden", !shouldShow);
    }

    isActive() {
        return this.status === "ACTIVE" && Boolean(this.stream);
    }

    async start() {
        if (this.isActive()) {
            return true;
        }

        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            this.emitStatus("UNAVAILABLE", "WEBCAM UNSUPPORTED", "This browser does not support navigator.mediaDevices.getUserMedia.");
            return false;
        }

        this.emitStatus("INITIALIZING", "REQUESTING CAMERA", "Requesting webcam permission...");

        try {
            this.stream = await navigator.mediaDevices.getUserMedia({
                video: {
                    facingMode: "user",
                    width: { ideal: this.resolution.width },
                    height: { ideal: this.resolution.height }
                },
                audio: false
            });

            this.previewVideo.srcObject = this.stream;
            if (this.arBackgroundVideo) {
                this.arBackgroundVideo.srcObject = this.stream;
            }

            await this.previewVideo.play();
            if (this.arBackgroundVideo) {
                await this.arBackgroundVideo.play().catch(() => {});
            }

            this.emitStatus("ACTIVE", "CAMERA ACTIVE", "Live mirrored webcam feed active.");
            this.syncArBackgroundVisibility();
            return true;
        } catch (error) {
            this.stop();
            const parsed = this.parseError(error);
            this.emitStatus(parsed.status, parsed.title, parsed.message);
            return false;
        }
    }

    stop() {
        if (this.stream) {
            this.stream.getTracks().forEach((track) => track.stop());
            this.stream = null;
        }
        if (this.previewVideo) {
            this.previewVideo.srcObject = null;
        }
        if (this.arBackgroundVideo) {
            this.arBackgroundVideo.srcObject = null;
        }
        this.emitStatus("OFFLINE", "CAMERA STOPPED", "Click Start Camera to enable hand tracking, or use Manual Backup.");
        this.syncArBackgroundVisibility();
    }

    async restart() {
        this.stop();
        return this.start();
    }

    emitStatus(status, title, message) {
        this.status = status;
        this.onStatusChange({ status, title, message });
    }

    parseError(error) {
        const name = error?.name || "";
        if (name === "NotAllowedError" || name === "PermissionDeniedError") {
            return {
                status: "PERMISSION_DENIED",
                title: "CAMERA PERMISSION DENIED",
                message: "Webcam access was denied. Enable camera permissions in your browser address bar, then click Restart."
            };
        }
        if (name === "NotFoundError" || name === "DevicesNotFoundError") {
            return {
                status: "UNAVAILABLE",
                title: "NO WEBCAM FOUND",
                message: "No camera hardware was detected on this PC. Use the Manual Backup buttons below."
            };
        }
        if (name === "NotReadableError" || name === "TrackStartError") {
            return {
                status: "ERROR",
                title: "CAMERA BUSY",
                message: "Your webcam is being used by another application. Close it and click Restart."
            };
        }
        return {
            status: "ERROR",
            title: "CAMERA ERROR",
            message: error?.message || "Unable to access webcam. Use Manual Backup below."
        };
    }
}

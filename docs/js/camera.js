/**
 * Real webcam controller using navigator.mediaDevices.getUserMedia.
 * Automatically tries physical cameras when a virtual camera (e.g. Broadcast/OBS)
 * is busy or fails, supports camera switching, configurable resolution,
 * selfie mirroring, and strict error reporting.
 */
export class WebcamManager {
    constructor({ previewVideo, arBackgroundVideo, onStatusChange, onDevicesChanged }) {
        this.previewVideo = previewVideo;
        this.arBackgroundVideo = arBackgroundVideo;
        this.onStatusChange = onStatusChange || (() => {});
        this.onDevicesChanged = onDevicesChanged || (() => {});

        this.stream = null;
        this.status = "OFFLINE";
        this.resolution = { width: 640, height: 480 };
        this.arBackgroundEnabled = true;
        this.selectedDeviceId = "";
        this.devices = [];
    }

    setResolution(resString) {
        const [w, h] = String(resString).split("x").map(Number);
        if (w > 0 && h > 0) {
            this.resolution = { width: w, height: h };
        }
    }

    setSelectedDeviceId(deviceId) {
        this.selectedDeviceId = deviceId || "";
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

    async acquireStream() {
        const attempts = [];
        if (this.selectedDeviceId) {
            attempts.push({
                video: {
                    deviceId: { exact: this.selectedDeviceId },
                    width: { ideal: this.resolution.width },
                    height: { ideal: this.resolution.height }
                },
                audio: false
            });
            attempts.push({
                video: { deviceId: { exact: this.selectedDeviceId } },
                audio: false
            });
        } else {
            attempts.push({
                video: {
                    facingMode: "user",
                    width: { ideal: this.resolution.width },
                    height: { ideal: this.resolution.height }
                },
                audio: false
            });
            attempts.push({ video: true, audio: false });
        }

        let lastError = null;
        for (const constraints of attempts) {
            try {
                return await navigator.mediaDevices.getUserMedia(constraints);
            } catch (err) {
                lastError = err;
                if (err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError") {
                    throw err;
                }
            }
        }

        // If default camera failed (e.g., virtual camera NotReadableError), probe all available cameras
        if (!this.selectedDeviceId && typeof navigator.mediaDevices.enumerateDevices === "function") {
            const allDevices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
            const videoDevices = allDevices.filter((d) => d.kind === "videoinput" && d.deviceId);
            // Prefer physical cameras before virtual/broadcast cameras
            videoDevices.sort((a, b) => {
                const aVirt = /virtual|broadcast|obs|snap|manycam/i.test(a.label || "") ? 1 : 0;
                const bVirt = /virtual|broadcast|obs|snap|manycam/i.test(b.label || "") ? 1 : 0;
                return aVirt - bVirt;
            });

            for (const dev of videoDevices) {
                try {
                    const stream = await navigator.mediaDevices.getUserMedia({
                        video: { deviceId: { exact: dev.deviceId } },
                        audio: false
                    });
                    this.selectedDeviceId = dev.deviceId;
                    return stream;
                } catch (err) {
                    lastError = err;
                }
            }
        }

        throw lastError || new Error("Unable to access webcam.");
    }

    async refreshDeviceList() {
        if (!navigator.mediaDevices || typeof navigator.mediaDevices.enumerateDevices !== "function") {
            return;
        }
        try {
            const all = await navigator.mediaDevices.enumerateDevices();
            this.devices = all.filter((d) => d.kind === "videoinput");
            this.onDevicesChanged(this.devices, this.selectedDeviceId);
        } catch {
            // Ignore enumeration errors
        }
    }

    async start() {
        if (this.isActive()) {
            return true;
        }

        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            this.emitStatus("UNAVAILABLE", "WEBCAM UNSUPPORTED", "Open over HTTPS (github.io) or localhost in Chrome/Edge to use your webcam.");
            return false;
        }

        this.emitStatus("INITIALIZING", "REQUESTING CAMERA", "Requesting webcam permission...");

        try {
            this.stream = await this.acquireStream();
            const track = this.stream.getVideoTracks()[0];
            const activeDeviceId = track?.getSettings?.().deviceId;
            if (activeDeviceId) {
                this.selectedDeviceId = activeDeviceId;
            }

            this.previewVideo.srcObject = this.stream;
            if (this.arBackgroundVideo) {
                this.arBackgroundVideo.srcObject = this.stream;
            }

            await this.previewVideo.play();
            if (this.arBackgroundVideo) {
                await this.arBackgroundVideo.play().catch(() => {});
            }

            await this.refreshDeviceList();
            this.emitStatus("ACTIVE", "CAMERA ACTIVE", "Live mirrored webcam feed active.");
            this.syncArBackgroundVisibility();
            return true;
        } catch (error) {
            this.stopStreamOnly();
            const parsed = this.parseError(error);
            this.emitStatus(parsed.status, parsed.title, parsed.message);
            await this.refreshDeviceList();
            return false;
        }
    }

    stopStreamOnly() {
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
    }

    stop() {
        this.stopStreamOnly();
        this.emitStatus("OFFLINE", "CAMERA STOPPED", "Click Start Camera to enable hand tracking, or use Manual Backup.");
        this.syncArBackgroundVisibility();
    }

    async restart() {
        this.stopStreamOnly();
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
                message: "Webcam access was blocked. Allow Camera in your browser address bar, then click Restart."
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
                message: "Your webcam is in use by another app or virtual camera. Select another camera below or close the other app and click Restart."
            };
        }
        return {
            status: "ERROR",
            title: "CAMERA ERROR",
            message: error?.message || "Unable to access webcam. Use Manual Backup below."
        };
    }
}

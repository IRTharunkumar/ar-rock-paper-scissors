/**
 * REST client communicating with the Java 17+ backend (GameController).
 */
class ApiClient {
    constructor(baseUrl = "") {
        this.baseUrl = baseUrl;
    }

    async request(path, options = {}) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), options.timeoutMs || 5000);

        try {
            const response = await fetch(`${this.baseUrl}${path}`, {
                method: options.method || "GET",
                headers: {
                    "Content-Type": "application/json",
                    "Accept": "application/json"
                },
                body: options.body ? JSON.stringify(options.body) : undefined,
                signal: controller.signal
            });

            const text = await response.text();
            let data = null;
            if (text) {
                try {
                    data = JSON.parse(text);
                } catch {
                    data = { message: text };
                }
            }

            if (!response.ok) {
                const err = new Error(data?.message || `Backend error (${response.status})`);
                err.status = response.status;
                err.code = data?.error || "BACKEND_ERROR";
                throw err;
            }
            return data;
        } catch (error) {
            if (error.name === "AbortError") {
                throw new Error("Java backend request timed out.");
            }
            throw error;
        } finally {
            clearTimeout(timeoutId);
        }
    }

    checkHealth() {
        return this.request("/api/health");
    }

    getState() {
        return this.request("/api/state");
    }

    startGame() {
        return this.request("/api/game/start", { method: "POST" });
    }

    pauseGame() {
        return this.request("/api/game/pause", { method: "POST" });
    }

    resumeGame() {
        return this.request("/api/game/resume", { method: "POST" });
    }

    restartGame() {
        return this.request("/api/game/restart", { method: "POST" });
    }

    playGesture(gesture, confidence = 1.0, source = "WEBCAM") {
        return this.request("/api/game/play", {
            method: "POST",
            body: { gesture, confidence, source }
        });
    }

    getHistory() {
        return this.request("/api/history");
    }
}

window.ApiClient = ApiClient;

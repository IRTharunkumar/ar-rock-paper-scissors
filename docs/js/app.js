import { WebcamManager } from "./camera.js";
import { GestureTracker } from "./gestures.js";
import { Arena3D } from "./arena3d.js";
import { GameManager } from "./game.js";

/**
 * Procedural Web Audio controller for SFX and ambient cyberpunk synth background music.
 */
class AudioEngine {
    constructor() {
        this.ctx = null;
        this.sfxEnabled = true;
        this.musicEnabled = true;
        this.musicTimer = null;
        this.musicStep = 0;
    }

    ensureContext() {
        if (!this.ctx) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) {
                return null;
            }
            this.ctx = new AudioCtx();
        }
        if (this.ctx.state === "suspended") {
            this.ctx.resume().catch(() => {});
        }
        return this.ctx;
    }

    playTone({ freq = 440, endFreq = null, duration = 0.14, type = "sine", gain = 0.1, delay = 0 }) {
        const ctx = this.ensureContext();
        if (!ctx) {
            return;
        }
        const t = ctx.currentTime + delay;
        const osc = ctx.createOscillator();
        const amp = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, t);
        if (endFreq !== null) {
            osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + duration);
        }
        amp.gain.setValueAtTime(0.0001, t);
        amp.gain.exponentialRampToValueAtTime(gain, t + 0.015);
        amp.gain.exponentialRampToValueAtTime(0.0001, t + duration);
        osc.connect(amp);
        amp.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + duration + 0.02);
    }

    playClick() {
        if (this.sfxEnabled) {
            this.playTone({ freq: 680, endFreq: 920, duration: 0.06, type: "triangle", gain: 0.07 });
        }
    }

    playTick(n) {
        if (this.sfxEnabled) {
            const map = { 3: 440, 2: 523.25, 1: 659.25 };
            this.playTone({ freq: map[n] || 480, duration: 0.15, type: "sawtooth", gain: 0.07 });
        }
    }

    playGo() {
        if (this.sfxEnabled) {
            this.playTone({ freq: 523.25, endFreq: 1046.5, duration: 0.24, type: "triangle", gain: 0.14 });
        }
    }

    playWin() {
        if (this.sfxEnabled) {
            [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
                this.playTone({ freq: f, duration: 0.16, type: "triangle", gain: 0.1, delay: idx * 0.065 });
            });
        }
    }

    playLose() {
        if (this.sfxEnabled) {
            this.playTone({ freq: 320, endFreq: 130, duration: 0.34, type: "sawtooth", gain: 0.09 });
        }
    }

    playDraw() {
        if (this.sfxEnabled) {
            this.playTone({ freq: 440, duration: 0.12, type: "sine", gain: 0.08 });
            this.playTone({ freq: 440, duration: 0.14, type: "sine", gain: 0.08, delay: 0.14 });
        }
    }

    startMusic() {
        if (!this.musicEnabled || this.musicTimer) {
            return;
        }
        const bassPattern = [110, 110, 130.81, 146.83, 110, 110, 164.81, 146.83];
        this.musicTimer = setInterval(() => {
            if (!this.musicEnabled) {
                return;
            }
            const freq = bassPattern[this.musicStep % bassPattern.length];
            this.musicStep++;
            this.playTone({ freq, duration: 0.32, type: "triangle", gain: 0.025 });
        }, 420);
    }

    stopMusic() {
        if (this.musicTimer) {
            clearInterval(this.musicTimer);
            this.musicTimer = null;
        }
    }

    setMusicEnabled(enabled) {
        this.musicEnabled = Boolean(enabled);
        if (this.musicEnabled) {
            this.startMusic();
        } else {
            this.stopMusic();
        }
    }

    setSfxEnabled(enabled) {
        this.sfxEnabled = Boolean(enabled);
    }
}

document.addEventListener("DOMContentLoaded", async () => {
    const els = {
        homeScreen: document.getElementById("homeScreen"),
        gameScreen: document.getElementById("gameScreen"),
        resultScreen: document.getElementById("resultScreen"),

        arBackgroundVideo: document.getElementById("arBackgroundVideo"),
        arenaCanvas: document.getElementById("arenaCanvas"),
        webcamPreview: document.getElementById("webcamPreview"),
        landmarkCanvas: document.getElementById("landmarkCanvas"),

        homeFormatGroup: document.getElementById("homeFormatGroup"),
        homeDifficultyGroup: document.getElementById("homeDifficultyGroup"),
        homeStartBtn: document.getElementById("homeStartBtn"),
        homeHowToBtn: document.getElementById("homeHowToBtn"),
        homeSettingsBtn: document.getElementById("homeSettingsBtn"),
        homeBackendPill: document.getElementById("homeBackendPill"),
        homeWebxrPill: document.getElementById("homeWebxrPill"),

        playerScoreText: document.getElementById("playerScoreText"),
        aiScoreText: document.getElementById("aiScoreText"),
        playerStreakTag: document.getElementById("playerStreakTag"),
        aiStreakTag: document.getElementById("aiStreakTag"),
        playerWinPips: document.getElementById("playerWinPips"),
        aiWinPips: document.getElementById("aiWinPips"),
        roundInfoPill: document.getElementById("roundInfoPill"),
        difficultyPill: document.getElementById("difficultyPill"),
        backendStatusBadge: document.getElementById("backendStatusBadge"),
        globalAlertBanner: document.getElementById("globalAlertBanner"),
        globalAlertText: document.getElementById("globalAlertText"),
        retryBackendBtn: document.getElementById("retryBackendBtn"),

        cameraStatusBadge: document.getElementById("cameraStatusBadge"),
        modelLoadingOverlay: document.getElementById("modelLoadingOverlay"),
        cameraErrorOverlay: document.getElementById("cameraErrorOverlay"),
        cameraErrorTitle: document.getElementById("cameraErrorTitle"),
        cameraErrorMessage: document.getElementById("cameraErrorMessage"),
        recognizedGestureText: document.getElementById("recognizedGestureText"),
        rawCategoryText: document.getElementById("rawCategoryText"),
        confidenceValueText: document.getElementById("confidenceValueText"),
        confidenceBarFill: document.getElementById("confidenceBarFill"),
        startCameraBtn: document.getElementById("startCameraBtn"),
        stopCameraBtn: document.getElementById("stopCameraBtn"),
        restartCameraBtn: document.getElementById("restartCameraBtn"),
        cameraSelect: document.getElementById("cameraSelect"),
        manualMoveButtons: Array.from(document.querySelectorAll(".manual-move-btn")),

        playerMoveReadout: document.getElementById("playerMoveReadout"),
        aiMoveReadout: document.getElementById("aiMoveReadout"),
        arCapabilityText: document.getElementById("arCapabilityText"),
        countdownBox: document.getElementById("countdownBox"),
        countdownNumber: document.getElementById("countdownNumber"),
        countdownHint: document.getElementById("countdownHint"),
        roundVerdictCard: document.getElementById("roundVerdictCard"),
        roundVerdictTitle: document.getElementById("roundVerdictTitle"),
        roundVerdictRule: document.getElementById("roundVerdictRule"),
        roundVerdictMoves: document.getElementById("roundVerdictMoves"),
        playRoundBtn: document.getElementById("playRoundBtn"),
        enterWebXrBtn: document.getElementById("enterWebXrBtn"),

        drawsBadge: document.getElementById("drawsBadge"),
        historyList: document.getElementById("historyList"),
        resetMatchBtn: document.getElementById("resetMatchBtn"),
        gameSettingsBtn: document.getElementById("gameSettingsBtn"),
        musicToggleBtn: document.getElementById("musicToggleBtn"),
        sfxToggleBtn: document.getElementById("sfxToggleBtn"),
        fullscreenBtn: document.getElementById("fullscreenBtn"),
        backHomeBtn: document.getElementById("backHomeBtn"),

        resultFormatLabel: document.getElementById("resultFormatLabel"),
        resultHeadline: document.getElementById("resultHeadline"),
        resultSummaryText: document.getElementById("resultSummaryText"),
        finalPlayerScore: document.getElementById("finalPlayerScore"),
        finalAiScore: document.getElementById("finalAiScore"),
        finalDrawsText: document.getElementById("finalDrawsText"),
        finalRoundsText: document.getElementById("finalRoundsText"),
        finalStreakText: document.getElementById("finalStreakText"),
        playAgainBtn: document.getElementById("playAgainBtn"),
        resultMainMenuBtn: document.getElementById("resultMainMenuBtn"),

        howToModal: document.getElementById("howToModal"),
        closeHowToBtn: document.getElementById("closeHowToBtn"),
        settingsModal: document.getElementById("settingsModal"),
        closeSettingsBtn: document.getElementById("closeSettingsBtn"),
        settingFormat: document.getElementById("settingFormat"),
        settingDifficulty: document.getElementById("settingDifficulty"),
        settingResolution: document.getElementById("settingResolution"),
        settingConfidence: document.getElementById("settingConfidence"),
        confidenceThresholdLabel: document.getElementById("confidenceThresholdLabel"),
        settingArPassthrough: document.getElementById("settingArPassthrough"),
        settingLowGraphics: document.getElementById("settingLowGraphics"),
        settingMusic: document.getElementById("settingMusic"),
        settingSfx: document.getElementById("settingSfx"),
        settingApiUrl: document.getElementById("settingApiUrl")
    };

    const audio = new AudioEngine();
    const arena = new Arena3D(els.arenaCanvas);

    let gameManager = null;

    const gestures = new GestureTracker({
        videoEl: els.webcamPreview,
        canvasEl: els.landmarkCanvas,
        onDetection: (detection) => {
            if (gameManager) {
                gameManager.handleGestureUpdate(detection);
            }
        },
        onLoadingChange: (loading) => {
            els.modelLoadingOverlay.classList.toggle("hidden", !loading);
        },
        onError: (msg) => {
            els.cameraErrorOverlay.classList.remove("hidden");
            els.cameraErrorTitle.textContent = "GESTURE AI ERROR";
            els.cameraErrorMessage.textContent = msg;
        }
    });

    const camera = new WebcamManager({
        previewVideo: els.webcamPreview,
        arBackgroundVideo: els.arBackgroundVideo,
        onDevicesChanged: (devices, selectedId) => {
            if (!els.cameraSelect) {
                return;
            }
            if (!devices || devices.length <= 1) {
                els.cameraSelect.classList.add("hidden");
                return;
            }
            els.cameraSelect.classList.remove("hidden");
            els.cameraSelect.innerHTML = devices
                .map((d, i) => {
                    const label = d.label || `Camera ${i + 1}`;
                    const selected = d.deviceId === selectedId ? "selected" : "";
                    return `<option value="${d.deviceId}" ${selected}>${label}</option>`;
                })
                .join("");
        },
        onStatusChange: async ({ status, title, message }) => {
            els.cameraStatusBadge.textContent = status;
            els.cameraStatusBadge.classList.remove("active", "error");

            if (status === "ACTIVE") {
                els.cameraStatusBadge.classList.add("active");
                els.cameraErrorOverlay.classList.add("hidden");
                els.startCameraBtn.disabled = true;
                els.stopCameraBtn.disabled = false;
                await gestures.startLoop();
            } else {
                gestures.stopLoop();
                els.startCameraBtn.disabled = status === "INITIALIZING";
                els.stopCameraBtn.disabled = true;
                if (status === "PERMISSION_DENIED" || status === "UNAVAILABLE" || status === "ERROR" || status === "OFFLINE") {
                    if (status !== "OFFLINE") {
                        els.cameraStatusBadge.classList.add("error");
                    }
                    els.cameraErrorOverlay.classList.remove("hidden");
                    els.cameraErrorTitle.textContent = title;
                    els.cameraErrorMessage.textContent = message;
                }
            }
        }
    });

    gameManager = new GameManager({
        arena,
        gestures,
        camera,
        audio,
        elements: els,
        onBackendStatus: (online, modeOrMessage) => {
            const isStatic = online && modeOrMessage === "STATIC";
            els.homeBackendPill.textContent = !online
                ? "JAVA API: OFFLINE"
                : (isStatic ? "ENGINE: GITHUB PAGES" : "JAVA API: ONLINE");
            els.homeBackendPill.classList.toggle("online", online);
            els.backendStatusBadge.textContent = !online
                ? "JAVA: OFFLINE"
                : (isStatic ? "MODE: GITHUB.IO" : "JAVA: ONLINE");
            els.backendStatusBadge.classList.toggle("online", online);
            els.backendStatusBadge.classList.toggle("offline", !online);
            els.globalAlertBanner.classList.toggle("hidden", online);
            if (!online && modeOrMessage) {
                els.globalAlertText.textContent = "Backend connection error: " + modeOrMessage;
            }
        },
        onMatchOver: (response) => {
            const playerWon = response.matchWinner === "PLAYER";
            els.resultFormatLabel.textContent =
                "MATCH COMPLETE • " + (response.matchFormat === "BEST_OF_3" ? "BEST OF 3" : "BEST OF 5");
            els.resultHeadline.textContent = playerWon ? "PLAYER WINS!" : "NEXUS AI WINS!";
            els.resultHeadline.className = "result-headline " + (playerWon ? "win" : "lose");
            els.resultSummaryText.textContent = playerWon
                ? `Victory! You defeated NEXUS AI ${response.playerScore} to ${response.computerScore}.`
                : `Defeat! NEXUS AI won ${response.computerScore} to ${response.playerScore}.`;
            els.finalPlayerScore.textContent = response.playerScore;
            els.finalAiScore.textContent = response.computerScore;
            els.finalDrawsText.textContent = `Draws: ${response.draws}`;
            els.finalRoundsText.textContent = `Rounds: ${response.roundNumber}`;
            els.finalStreakText.textContent = `Best Streak: ${response.playerBestStreak}`;
            showScreen("result");
        }
    });

    function showScreen(name) {
        els.homeScreen.classList.toggle("hidden", name !== "home");
        els.gameScreen.classList.toggle("hidden", name !== "game");
        els.resultScreen.classList.toggle("hidden", name !== "result");
    }

    function readSettingsFromDom() {
        return {
            matchFormat: els.settingFormat.value,
            difficulty: els.settingDifficulty.value,
            resolution: els.settingResolution.value,
            confidenceThreshold: Number(els.settingConfidence.value) / 100,
            arPassthrough: els.settingArPassthrough.checked,
            lowGraphics: els.settingLowGraphics.checked,
            music: els.settingMusic.checked,
            sfx: els.settingSfx.checked,
            apiUrl: els.settingApiUrl ? els.settingApiUrl.value.trim() : ""
        };
    }

    function syncQuickButtons() {
        const format = els.settingFormat.value;
        const difficulty = els.settingDifficulty.value;
        els.homeFormatGroup.querySelectorAll(".seg-btn").forEach((b) => {
            b.classList.toggle("active", b.dataset.format === format);
        });
        els.homeDifficultyGroup.querySelectorAll(".seg-btn").forEach((b) => {
            b.classList.toggle("active", b.dataset.difficulty === difficulty);
        });
    }

    async function applySettings() {
        const s = readSettingsFromDom();
        els.confidenceThresholdLabel.textContent = `${Math.round(s.confidenceThreshold * 100)}%`;
        gestures.setConfidenceThreshold(s.confidenceThreshold);
        camera.setResolution(s.resolution);
        camera.setArBackgroundEnabled(s.arPassthrough);
        arena.setLowGraphicsMode(s.lowGraphics);
        audio.setMusicEnabled(s.music);
        audio.setSfxEnabled(s.sfx);

        if (els.settingApiUrl) {
            try {
                localStorage.setItem("arArenaApiUrl", s.apiUrl);
            } catch {}
            gameManager.setApiBaseUrl(s.apiUrl);
        }

        els.musicToggleBtn.classList.toggle("active", s.music);
        els.musicToggleBtn.textContent = s.music ? "MUSIC: ON" : "MUSIC: OFF";
        els.sfxToggleBtn.classList.toggle("active", s.sfx);
        els.sfxToggleBtn.textContent = s.sfx ? "SFX: ON" : "SFX: OFF";

        gameManager.updateSettings({ matchFormat: s.matchFormat, difficulty: s.difficulty });
        syncQuickButtons();
    }

    async function launchGameSession() {
        audio.playClick();
        audio.startMusic();
        showScreen("game");
        await applySettings();
        await gameManager.resetMatch();
        // Preload MediaPipe model in parallel with camera startup
        gestures.ensureModelLoaded();
        await camera.start();
    }

    // Event bindings
    els.homeFormatGroup.querySelectorAll(".seg-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            audio.playClick();
            els.settingFormat.value = btn.dataset.format;
            syncQuickButtons();
        });
    });

    els.homeDifficultyGroup.querySelectorAll(".seg-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            audio.playClick();
            els.settingDifficulty.value = btn.dataset.difficulty;
            syncQuickButtons();
        });
    });

    els.homeStartBtn.addEventListener("click", launchGameSession);
    els.homeHowToBtn.addEventListener("click", () => {
        audio.playClick();
        els.howToModal.classList.remove("hidden");
    });
    els.closeHowToBtn.addEventListener("click", () => {
        audio.playClick();
        els.howToModal.classList.add("hidden");
    });

    els.homeSettingsBtn.addEventListener("click", () => {
        audio.playClick();
        els.settingsModal.classList.remove("hidden");
    });
    els.gameSettingsBtn.addEventListener("click", () => {
        audio.playClick();
        els.settingsModal.classList.remove("hidden");
    });
    els.closeSettingsBtn.addEventListener("click", async () => {
        audio.playClick();
        els.settingsModal.classList.add("hidden");
        const prevRes = `${camera.resolution.width}x${camera.resolution.height}`;
        await applySettings();
        if (camera.isActive() && prevRes !== els.settingResolution.value) {
            await camera.restart();
        }
        if (gameManager.currentState?.roundNumber === 0) {
            await gameManager.resetMatch();
        }
    });

    els.settingConfidence.addEventListener("input", () => {
        els.confidenceThresholdLabel.textContent = `${els.settingConfidence.value}%`;
    });

    els.startCameraBtn.addEventListener("click", async () => {
        audio.playClick();
        await camera.start();
    });
    els.stopCameraBtn.addEventListener("click", () => {
        audio.playClick();
        camera.stop();
    });
    els.restartCameraBtn.addEventListener("click", async () => {
        audio.playClick();
        await camera.restart();
    });
    if (els.cameraSelect) {
        els.cameraSelect.addEventListener("change", async () => {
            camera.setSelectedDeviceId(els.cameraSelect.value);
            await camera.restart();
        });
    }

    els.playRoundBtn.addEventListener("click", () => {
        audio.playClick();
        audio.startMusic();
        gameManager.startCountdownRound();
    });

    els.manualMoveButtons.forEach((btn) => {
        btn.addEventListener("click", () => gameManager.handleManualMove(btn.dataset.move));
    });

    els.resetMatchBtn.addEventListener("click", async () => {
        audio.playClick();
        await gameManager.resetMatch();
    });

    els.playAgainBtn.addEventListener("click", async () => {
        audio.playClick();
        showScreen("game");
        await gameManager.resetMatch();
    });

    els.resultMainMenuBtn.addEventListener("click", () => {
        audio.playClick();
        camera.stop();
        arena.resetArena();
        showScreen("home");
    });

    els.backHomeBtn.addEventListener("click", () => {
        audio.playClick();
        gameManager.cancelRound();
        camera.stop();
        arena.resetArena();
        showScreen("home");
    });

    els.musicToggleBtn.addEventListener("click", () => {
        els.settingMusic.checked = !els.settingMusic.checked;
        applySettings();
    });

    els.sfxToggleBtn.addEventListener("click", () => {
        els.settingSfx.checked = !els.settingSfx.checked;
        applySettings();
    });

    els.fullscreenBtn.addEventListener("click", () => {
        audio.playClick();
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen().catch(() => {});
        } else {
            document.exitFullscreen().catch(() => {});
        }
    });

    els.enterWebXrBtn.addEventListener("click", async () => {
        try {
            await arena.enterWebXR();
        } catch (err) {
            els.arCapabilityText.textContent = err.message;
        }
    });

    els.retryBackendBtn.addEventListener("click", () => gameManager.syncState());

    // Keyboard shortcuts
    window.addEventListener("keydown", (e) => {
        if (e.target && ["INPUT", "SELECT", "TEXTAREA"].includes(e.target.tagName)) {
            return;
        }
        if (els.gameScreen.classList.contains("hidden")) {
            return;
        }
        const key = e.key.toUpperCase();
        if (key === "1" || key === "R") {
            gameManager.handleManualMove("ROCK");
        } else if (key === "2" || key === "P") {
            gameManager.handleManualMove("PAPER");
        } else if (key === "3" || key === "S") {
            gameManager.handleManualMove("SCISSORS");
        } else if (e.code === "Space") {
            e.preventDefault();
            gameManager.startCountdownRound();
        } else if (key === "F") {
            els.fullscreenBtn.click();
        } else if (key === "M") {
            els.musicToggleBtn.click();
        }
    });

    // Startup checks (supports ?api=https://... or saved Java Backend URL)
    if (els.settingApiUrl) {
        const params = new URLSearchParams(window.location.search);
        const queryApi = params.get("api") || "";
        let savedApi = "";
        try {
            savedApi = localStorage.getItem("arArenaApiUrl") || "";
        } catch {}
        els.settingApiUrl.value = queryApi || savedApi;
    }

    const webxrInfo = await arena.detectWebXRSupport();
    els.homeWebxrPill.textContent = webxrInfo.supported ? "AR MODE: WEBXR SUPPORTED" : "AR MODE: WEBCAM PASSTHROUGH";
    els.arCapabilityText.textContent = webxrInfo.label;
    els.enterWebXrBtn.classList.toggle("hidden", !webxrInfo.supported);

    await applySettings();
    await gameManager.syncState().catch(() => {});
});

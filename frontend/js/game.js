/**
 * Main AR Rock Paper Scissors Arena controller.
 * Synchronizes countdowns, webcam/manual input, 3D animations, audio FX,
 * and all game state transitions with the Java backend.
 */
(() => {
    const api = new window.ApiClient();
    const sound = new window.SoundFX();

    const els = {
        arBackdropVideo: document.getElementById("arBackdropVideo"),
        arenaCanvas: document.getElementById("arenaCanvas"),
        playerScore: document.getElementById("playerScore"),
        aiScore: document.getElementById("aiScore"),
        playerEnergyBars: document.getElementById("playerEnergyBars"),
        aiEnergyBars: document.getElementById("aiEnergyBars"),
        playerStreakPill: document.getElementById("playerStreakPill"),
        aiStreakPill: document.getElementById("aiStreakPill"),
        roundBadge: document.getElementById("roundBadge"),
        backendStatusPill: document.getElementById("backendStatusPill"),
        backendStatusText: document.getElementById("backendStatusText"),
        backendErrorBanner: document.getElementById("backendErrorBanner"),
        backendErrorMessage: document.getElementById("backendErrorMessage"),
        retryBackendBtn: document.getElementById("retryBackendBtn"),

        inputModeBadge: document.getElementById("inputModeBadge"),
        webcamVideo: document.getElementById("webcamVideo"),
        landmarkCanvas: document.getElementById("landmarkCanvas"),
        webcamFallbackOverlay: document.getElementById("webcamFallbackOverlay"),
        webcamErrorTitle: document.getElementById("webcamErrorTitle"),
        webcamErrorDesc: document.getElementById("webcamErrorDesc"),
        retryCameraBtn: document.getElementById("retryCameraBtn"),
        detectedGestureText: document.getElementById("detectedGestureText"),
        confidencePercent: document.getElementById("confidencePercent"),
        confidenceFill: document.getElementById("confidenceFill"),
        manualControlsSection: document.getElementById("manualControlsSection"),
        manualHintLabel: document.getElementById("manualHintLabel"),
        manualButtons: Array.from(document.querySelectorAll(".move-btn")),

        playerMoveDisplay: document.getElementById("playerMoveDisplay"),
        aiMoveDisplay: document.getElementById("aiMoveDisplay"),
        countdownOverlay: document.getElementById("countdownOverlay"),
        countdownText: document.getElementById("countdownText"),
        countdownSubText: document.getElementById("countdownSubText"),
        resultBanner: document.getElementById("resultBanner"),
        resultVerdict: document.getElementById("resultVerdict"),
        resultRule: document.getElementById("resultRule"),
        resultMoves: document.getElementById("resultMoves"),
        pausedOverlay: document.getElementById("pausedOverlay"),
        resumeOverlayBtn: document.getElementById("resumeOverlayBtn"),
        idlePrompt: document.getElementById("idlePrompt"),

        aiStateBadge: document.getElementById("aiStateBadge"),
        drawsCount: document.getElementById("drawsCount"),
        playerBestStreak: document.getElementById("playerBestStreak"),
        aiBestStreak: document.getElementById("aiBestStreak"),
        historyCount: document.getElementById("historyCount"),
        historyList: document.getElementById("historyList"),

        startGameBtn: document.getElementById("startGameBtn"),
        startGameBtnLabel: document.getElementById("startGameBtnLabel"),
        pauseResumeBtn: document.getElementById("pauseResumeBtn"),
        pauseResumeLabel: document.getElementById("pauseResumeLabel"),
        restartGameBtn: document.getElementById("restartGameBtn"),
        soundToggleBtn: document.getElementById("soundToggleBtn"),
        soundToggleLabel: document.getElementById("soundToggleLabel"),
        arBackdropBtn: document.getElementById("arBackdropBtn"),
        arBackdropLabel: document.getElementById("arBackdropLabel"),
        manualModeBtn: document.getElementById("manualModeBtn"),
        manualModeLabel: document.getElementById("manualModeLabel"),
        autoNextBtn: document.getElementById("autoNextBtn"),
        autoNextLabel: document.getElementById("autoNextLabel"),

        matchOverModal: document.getElementById("matchOverModal"),
        matchWinnerTitle: document.getElementById("matchWinnerTitle"),
        matchWinnerSubtitle: document.getElementById("matchWinnerSubtitle"),
        finalPlayerScore: document.getElementById("finalPlayerScore"),
        finalAiScore: document.getElementById("finalAiScore"),
        playAgainBtn: document.getElementById("playAgainBtn"),
        closeModalBtn: document.getElementById("closeModalBtn")
    };

    const arena = new window.Arena3D(els.arenaCanvas);

    const appState = {
        backendOnline: false,
        matchState: "READY", // READY | IN_PROGRESS | PAUSED | MATCH_OVER
        cameraAvailable: false,
        forceManualMode: false,
        arBackdropEnabled: false,
        autoNextRound: true,
        roundPhase: "IDLE", // IDLE | COUNTDOWN | AWAITING_GESTURE | RESOLVING | SHOW_RESULT
        countdownTimerId: null,
        nextRoundTimerId: null,
        gestureGraceTimerId: null,
        lastState: null
    };

    const tracker = new window.HandTracker({
        videoEl: els.webcamVideo,
        backdropVideoEl: els.arBackdropVideo,
        canvasEl: els.landmarkCanvas,
        onGesture: ({ gesture, confidence }) => handleLiveGesture(gesture, confidence),
        onStatusChange: ({ available, title, message }) => handleCameraStatus(available, title, message)
    });

    function isManualModeActive() {
        return appState.forceManualMode || !appState.cameraAvailable;
    }

    function clearTimers() {
        if (appState.countdownTimerId) {
            clearTimeout(appState.countdownTimerId);
            appState.countdownTimerId = null;
        }
        if (appState.nextRoundTimerId) {
            clearTimeout(appState.nextRoundTimerId);
            appState.nextRoundTimerId = null;
        }
        if (appState.gestureGraceTimerId) {
            clearTimeout(appState.gestureGraceTimerId);
            appState.gestureGraceTimerId = null;
        }
    }

    function handleCameraStatus(available, title, message) {
        appState.cameraAvailable = available;
        if (available) {
            els.webcamFallbackOverlay.classList.add("hidden");
            els.manualControlsSection.classList.toggle("highlighted", appState.forceManualMode);
        } else {
            els.webcamFallbackOverlay.classList.remove("hidden");
            els.webcamErrorTitle.textContent = title || "CAMERA UNAVAILABLE";
            els.webcamErrorDesc.textContent = message || "Use Manual Mode buttons below.";
            els.manualControlsSection.classList.add("highlighted");
            if (appState.arBackdropEnabled) {
                toggleArBackdrop(false);
            }
        }
        updateInputModeUi();
    }

    function updateInputModeUi() {
        const manual = isManualModeActive();
        els.inputModeBadge.textContent = manual ? "MANUAL" : "WEBCAM AR";
        els.manualHintLabel.textContent = manual
            ? "MANUAL MODE ACTIVE — SELECT MOVE"
            : "MANUAL OVERRIDE / FALLBACK";

        if (appState.forceManualMode) {
            els.manualModeBtn.classList.add("active");
            els.manualModeLabel.textContent = "MODE: MANUAL";
        } else {
            els.manualModeBtn.classList.remove("active");
            els.manualModeLabel.textContent = appState.cameraAvailable ? "MODE: CAMERA" : "MODE: AUTO (MANUAL)";
        }
    }

    function handleLiveGesture(gesture, confidence) {
        const pct = Math.round((confidence || 0) * 100);
        els.detectedGestureText.textContent = gesture || "NONE";
        els.confidencePercent.textContent = `${pct}%`;
        els.confidenceFill.style.width = `${pct}%`;

        if (gesture !== "NONE" && appState.roundPhase === "COUNTDOWN") {
            arena.setCharging(true, gesture);
            els.playerMoveDisplay.textContent = gesture;
        }

        // If waiting for player to raise hand right after SHOOT!
        if (
            appState.roundPhase === "AWAITING_GESTURE" &&
            !isManualModeActive() &&
            gesture !== "NONE" &&
            confidence >= 0.7
        ) {
            clearTimeout(appState.gestureGraceTimerId);
            appState.gestureGraceTimerId = null;
            submitMoveToJava(gesture, confidence, "WEBCAM");
        }
    }

    async function syncBackendHealthAndState() {
        try {
            await api.checkHealth();
            const state = await api.getState();
            setBackendOnline(true);
            applyBackendState(state);
        } catch (err) {
            setBackendOnline(false, err.message);
        }
    }

    function setBackendOnline(online, errorMessage = "") {
        appState.backendOnline = online;
        els.backendStatusPill.classList.toggle("online", online);
        els.backendStatusPill.classList.toggle("offline", !online);
        els.backendStatusText.textContent = online ? "JAVA BACKEND: ONLINE" : "JAVA BACKEND: OFFLINE";

        if (online) {
            els.backendErrorBanner.classList.add("hidden");
        } else {
            els.backendErrorBanner.classList.remove("hidden");
            els.backendErrorMessage.textContent =
                errorMessage || "Cannot reach Java backend. Ensure the Java server is running on this port.";
        }
    }

    function applyBackendState(state) {
        if (!state) {
            return;
        }
        appState.lastState = state;
        appState.matchState = state.matchState;

        const target = state.targetScore || 5;
        const pScore = state.player?.score ?? 0;
        const aScore = state.computer?.score ?? 0;

        els.playerScore.textContent = pScore;
        els.aiScore.textContent = aScore;
        els.playerStreakPill.textContent = `STREAK: ${state.player?.currentStreak ?? 0}`;
        els.aiStreakPill.textContent = `STREAK: ${state.computer?.currentStreak ?? 0}`;
        els.roundBadge.textContent = `ROUND ${state.roundNumber} • FIRST TO ${target}`;
        els.drawsCount.textContent = state.draws ?? 0;
        els.playerBestStreak.textContent = state.player?.bestStreak ?? 0;
        els.aiBestStreak.textContent = state.computer?.bestStreak ?? 0;

        renderEnergyPips(els.playerEnergyBars, pScore);
        renderEnergyPips(els.aiEnergyBars, aScore);
        renderHistory(state.history || []);
        updateControlsForMatchState();
    }

    function renderEnergyPips(container, score) {
        const pips = container.querySelectorAll(".energy-pip");
        pips.forEach((pip, idx) => {
            pip.classList.toggle("active", idx < score);
        });
    }

    function renderHistory(history) {
        els.historyCount.textContent = `${history.length} ROUND${history.length === 1 ? "" : "S"}`;
        if (history.length === 0) {
            els.historyList.innerHTML =
                '<div class="history-empty">No rounds recorded yet. Start a match to log battle telemetry.</div>';
            return;
        }

        els.historyList.innerHTML = history
            .map((entry) => {
                const time = entry.timestamp ? new Date(entry.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "";
                return `
                    <div class="history-item ${entry.outcome}">
                        <div class="hist-round">#${entry.roundNumber}</div>
                        <div>
                            <div class="hist-moves">${entry.playerMove} vs ${entry.computerMove}</div>
                            <div class="hist-sub">${entry.inputSource} &bull; ${time}</div>
                        </div>
                        <div class="hist-outcome ${entry.outcome}">${entry.outcome}</div>
                    </div>
                `;
            })
            .join("");
    }

    function updateControlsForMatchState() {
        const ms = appState.matchState;
        const inCountdownOrResolving = appState.roundPhase === "COUNTDOWN" || appState.roundPhase === "RESOLVING";

        els.pausedOverlay.classList.toggle("hidden", ms !== "PAUSED");
        els.idlePrompt.classList.toggle("hidden", ms !== "READY" || appState.roundPhase !== "IDLE");

        if (ms === "READY") {
            els.startGameBtnLabel.textContent = "START GAME";
            els.startGameBtn.disabled = false;
            els.pauseResumeBtn.disabled = true;
            els.pauseResumeLabel.textContent = "PAUSE";
            els.aiStateBadge.textContent = "STANDBY";
        } else if (ms === "IN_PROGRESS") {
            els.startGameBtnLabel.textContent = appState.roundPhase === "IDLE" || appState.roundPhase === "SHOW_RESULT"
                ? "PLAY ROUND"
                : "IN ROUND...";
            els.startGameBtn.disabled = inCountdownOrResolving || appState.roundPhase === "AWAITING_GESTURE";
            els.pauseResumeBtn.disabled = false;
            els.pauseResumeLabel.textContent = "PAUSE";
        } else if (ms === "PAUSED") {
            els.startGameBtn.disabled = true;
            els.pauseResumeBtn.disabled = false;
            els.pauseResumeLabel.textContent = "RESUME";
            els.aiStateBadge.textContent = "PAUSED";
        } else if (ms === "MATCH_OVER") {
            els.startGameBtnLabel.textContent = "NEW MATCH";
            els.startGameBtn.disabled = false;
            els.pauseResumeBtn.disabled = true;
            els.aiStateBadge.textContent = "COMPLETE";
        }

        const allowManualClick = ms !== "PAUSED" && ms !== "MATCH_OVER" && appState.roundPhase !== "RESOLVING";
        els.manualButtons.forEach((btn) => {
            btn.disabled = !allowManualClick;
        });
    }

    async function handleStartOrPlayRound() {
        sound.playClick();
        if (!appState.backendOnline) {
            await syncBackendHealthAndState();
            if (!appState.backendOnline) {
                return;
            }
        }

        // Start webcam if not running and not forced manual
        if (!appState.forceManualMode && !tracker.running) {
            await tracker.start();
        }

        try {
            const state = await api.startGame();
            setBackendOnline(true);
            applyBackendState(state);
            els.matchOverModal.classList.add("hidden");
            beginCountdownRound();
        } catch (err) {
            setBackendOnline(false, err.message);
        }
    }

    function beginCountdownRound() {
        clearTimers();
        if (appState.matchState === "PAUSED" || appState.matchState === "MATCH_OVER") {
            return;
        }

        appState.roundPhase = "COUNTDOWN";
        els.resultBanner.classList.add("hidden");
        els.idlePrompt.classList.add("hidden");
        els.countdownOverlay.classList.remove("hidden");
        els.aiStateBadge.textContent = "COMPUTING";
        els.aiMoveDisplay.textContent = "LOCKING...";
        arena.setCharging(true);
        updateControlsForMatchState();

        const steps = [
            { label: "3", sub: isManualModeActive() ? "PREPARE SELECTION" : "SHOW HAND TO CAMERA", tick: 3 },
            { label: "2", sub: "CALIBRATING ARENA", tick: 2 },
            { label: "1", sub: "HOLD YOUR GESTURE", tick: 1 },
            { label: "SHOOT!", sub: isManualModeActive() ? "CLICK ROCK / PAPER / SCISSORS" : "CAPTURING GESTURE", shoot: true }
        ];

        let idx = 0;
        const runStep = () => {
            if (appState.matchState !== "IN_PROGRESS") {
                return;
            }
            const step = steps[idx];
            els.countdownText.textContent = step.label;
            els.countdownText.classList.toggle("shoot", Boolean(step.shoot));
            els.countdownSubText.textContent = step.sub;

            // Retrigger pop animation
            els.countdownText.style.animation = "none";
            void els.countdownText.offsetWidth;
            els.countdownText.style.animation = "";

            if (step.shoot) {
                sound.playShoot();
                handleShootMoment();
                return;
            }

            sound.playCountdownTick(step.tick);
            idx++;
            appState.countdownTimerId = setTimeout(runStep, 720);
        };

        runStep();
    }

    function handleShootMoment() {
        if (isManualModeActive()) {
            appState.roundPhase = "AWAITING_GESTURE";
            els.countdownSubText.textContent = "CHOOSE ROCK, PAPER, OR SCISSORS NOW";
            updateControlsForMatchState();
            return;
        }

        const detected = tracker.getBestRecentGesture(750);
        if (detected) {
            submitMoveToJava(detected.gesture, detected.confidence, "WEBCAM");
            return;
        }

        // Give the player a brief 2.8s window after SHOOT! to present a steady gesture
        appState.roundPhase = "AWAITING_GESTURE";
        els.countdownSubText.textContent = "NO HAND LOCKED — SHOW FIST, PALM, OR 2 FINGERS (OR CLICK MANUAL)";
        updateControlsForMatchState();

        appState.gestureGraceTimerId = setTimeout(() => {
            if (appState.roundPhase === "AWAITING_GESTURE") {
                els.countdownSubText.textContent = "HOLD HAND STEADY IN FRAME OR CLICK A MANUAL BUTTON";
            }
        }, 2800);
    }

    async function submitMoveToJava(gesture, confidence, source) {
        if (appState.roundPhase === "RESOLVING" || appState.matchState === "PAUSED" || appState.matchState === "MATCH_OVER") {
            return;
        }

        clearTimers();
        appState.roundPhase = "RESOLVING";
        els.countdownOverlay.classList.add("hidden");
        updateControlsForMatchState();

        try {
            const response = await api.playGesture(gesture, confidence, source);
            setBackendOnline(true);
            const result = response.result;
            applyBackendState(response.state);
            presentRoundResult(result);
        } catch (err) {
            appState.roundPhase = "IDLE";
            updateControlsForMatchState();
            if (err.status === 409) {
                await syncBackendHealthAndState();
            } else {
                setBackendOnline(false, err.message);
            }
        }
    }

    function presentRoundResult(result) {
        appState.roundPhase = "SHOW_RESULT";
        els.playerMoveDisplay.textContent = result.playerMove;
        els.aiMoveDisplay.textContent = result.computerMove;
        els.aiStateBadge.textContent = result.outcome === "LOSE" ? "DOMINANT" : "LOCKED";

        arena.triggerClash(result.playerMove, result.computerMove, result.outcome);

        els.resultBanner.classList.remove("hidden", "win", "lose", "draw");
        els.resultBanner.classList.add(result.outcome.toLowerCase());
        els.resultVerdict.textContent = result.outcome;
        els.resultRule.textContent = result.ruleDescription;
        els.resultMoves.textContent = `YOU: ${result.playerMove}  |  NEXUS AI: ${result.computerMove}`;

        if (result.outcome === "WIN") {
            sound.playWin();
        } else if (result.outcome === "LOSE") {
            sound.playLose();
        } else {
            sound.playDraw();
        }

        updateControlsForMatchState();

        if (result.matchOver) {
            setTimeout(() => showMatchOverModal(result), 1100);
            return;
        }

        if (appState.autoNextRound) {
            appState.nextRoundTimerId = setTimeout(() => {
                if (appState.matchState === "IN_PROGRESS") {
                    beginCountdownRound();
                }
            }, 2500);
        } else {
            appState.roundPhase = "IDLE";
            updateControlsForMatchState();
        }
    }

    function showMatchOverModal(result) {
        const playerWon = result.matchWinner === "PLAYER";
        els.matchWinnerTitle.textContent = playerWon ? "VICTORY" : "DEFEAT";
        els.matchWinnerTitle.className = `modal-title ${playerWon ? "victory" : "defeat"}`;
        els.matchWinnerSubtitle.textContent = playerWon
            ? `You defeated NEXUS AI ${result.playerScore} - ${result.computerScore}!`
            : `NEXUS AI claimed the arena ${result.computerScore} - ${result.playerScore}.`;
        els.finalPlayerScore.textContent = result.playerScore;
        els.finalAiScore.textContent = result.computerScore;
        els.matchOverModal.classList.remove("hidden");

        if (playerWon) {
            sound.playMatchVictory();
        } else {
            sound.playLose();
        }
    }

    async function handlePauseResume() {
        sound.playClick();
        if (!appState.backendOnline) {
            return;
        }
        try {
            if (appState.matchState === "IN_PROGRESS") {
                clearTimers();
                els.countdownOverlay.classList.add("hidden");
                arena.resetToIdle();
                appState.roundPhase = "IDLE";
                const state = await api.pauseGame();
                applyBackendState(state);
            } else if (appState.matchState === "PAUSED") {
                const state = await api.resumeGame();
                applyBackendState(state);
                beginCountdownRound();
            }
        } catch (err) {
            setBackendOnline(false, err.message);
        }
    }

    async function handleRestart() {
        sound.playClick();
        clearTimers();
        els.countdownOverlay.classList.add("hidden");
        els.resultBanner.classList.add("hidden");
        els.matchOverModal.classList.add("hidden");
        els.playerMoveDisplay.textContent = "READY";
        els.aiMoveDisplay.textContent = "STANDBY";
        arena.resetToIdle();
        appState.roundPhase = "IDLE";

        try {
            const state = await api.restartGame();
            setBackendOnline(true);
            applyBackendState(state);
            beginCountdownRound();
        } catch (err) {
            setBackendOnline(false, err.message);
        }
    }

    function toggleSound() {
        const nextMuted = !sound.isMuted();
        sound.setMuted(nextMuted);
        els.soundToggleBtn.classList.toggle("active", !nextMuted);
        els.soundToggleLabel.textContent = nextMuted ? "SOUND: OFF" : "SOUND: ON";
        if (!nextMuted) {
            sound.playClick();
        }
    }

    async function toggleArBackdrop(forceState = null) {
        const target = forceState !== null ? forceState : !appState.arBackdropEnabled;
        if (target && !tracker.running) {
            const ok = await tracker.start();
            if (!ok) {
                return;
            }
        }
        appState.arBackdropEnabled = target;
        els.arBackdropVideo.classList.toggle("hidden", !target);
        els.arBackdropBtn.classList.toggle("active", target);
        els.arBackdropLabel.textContent = target ? "AR BACKDROP: ON" : "AR BACKDROP: OFF";
    }

    async function toggleManualMode() {
        sound.playClick();
        appState.forceManualMode = !appState.forceManualMode;
        if (!appState.forceManualMode && !tracker.running) {
            await tracker.start();
        }
        updateInputModeUi();
    }

    function toggleAutoNext() {
        sound.playClick();
        appState.autoNextRound = !appState.autoNextRound;
        els.autoNextBtn.classList.toggle("active", appState.autoNextRound);
        els.autoNextLabel.textContent = appState.autoNextRound ? "AUTO-ROUND: ON" : "AUTO-ROUND: OFF";
    }

    function handleManualMoveClick(move) {
        sound.playClick();
        if (appState.matchState === "PAUSED" || appState.matchState === "MATCH_OVER" || appState.roundPhase === "RESOLVING") {
            return;
        }
        if (appState.matchState === "READY") {
            api.startGame()
                .then((state) => {
                    applyBackendState(state);
                    submitMoveToJava(move, 1.0, "MANUAL");
                })
                .catch((err) => setBackendOnline(false, err.message));
            return;
        }
        submitMoveToJava(move, 1.0, "MANUAL");
    }

    function bindEvents() {
        els.startGameBtn.addEventListener("click", handleStartOrPlayRound);
        els.pauseResumeBtn.addEventListener("click", handlePauseResume);
        els.resumeOverlayBtn.addEventListener("click", handlePauseResume);
        els.restartGameBtn.addEventListener("click", handleRestart);
        els.playAgainBtn.addEventListener("click", handleRestart);
        els.closeModalBtn.addEventListener("click", () => els.matchOverModal.classList.add("hidden"));

        els.soundToggleBtn.addEventListener("click", toggleSound);
        els.arBackdropBtn.addEventListener("click", () => {
            sound.playClick();
            toggleArBackdrop();
        });
        els.manualModeBtn.addEventListener("click", toggleManualMode);
        els.autoNextBtn.addEventListener("click", toggleAutoNext);
        els.retryBackendBtn.addEventListener("click", syncBackendHealthAndState);
        els.retryCameraBtn.addEventListener("click", async () => {
            sound.playClick();
            appState.forceManualMode = false;
            await tracker.start();
        });

        els.manualButtons.forEach((btn) => {
            btn.addEventListener("click", () => handleManualMoveClick(btn.dataset.move));
        });

        window.addEventListener("keydown", (e) => {
            if (e.target && ["INPUT", "TEXTAREA"].includes(e.target.tagName)) {
                return;
            }
            const key = e.key.toUpperCase();
            if (key === "1" || key === "R") {
                handleManualMoveClick("ROCK");
            } else if (key === "2" || key === "P") {
                handleManualMoveClick("PAPER");
            } else if (key === "3" || key === "S") {
                handleManualMoveClick("SCISSORS");
            } else if (e.code === "Space") {
                e.preventDefault();
                if (appState.matchState === "IN_PROGRESS" || appState.matchState === "PAUSED") {
                    handlePauseResume();
                } else {
                    handleStartOrPlayRound();
                }
            }
        });
    }

    async function init() {
        bindEvents();
        updateInputModeUi();
        await syncBackendHealthAndState();
        // Attempt webcam initialization on load; automatically falls back to Manual Mode if unavailable
        await tracker.start();
    }

    init();
})();

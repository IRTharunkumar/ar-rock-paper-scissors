/**
 * Game state machine with hybrid Spring Boot REST API + GitHub Pages Static Engine.
 * Uses the Java backend when available (or configured via ?api= / Settings),
 * and runs seamlessly client-side when hosted statically on github.io.
 */
class LocalStaticEngine {
    constructor() {
        this.reset("BEST_OF_5", "NORMAL");
    }

    reset(matchFormat = "BEST_OF_5", difficulty = "NORMAL") {
        this.matchFormat = matchFormat === "BEST_OF_3" ? "BEST_OF_3" : "BEST_OF_5";
        this.difficulty = ["EASY", "NORMAL", "HARD"].includes(difficulty) ? difficulty : "NORMAL";
        this.targetScore = this.matchFormat === "BEST_OF_3" ? 2 : 3;
        this.roundNumber = 0;
        this.playerScore = 0;
        this.computerScore = 0;
        this.draws = 0;
        this.playerStreak = 0;
        this.computerStreak = 0;
        this.playerBestStreak = 0;
        this.computerBestStreak = 0;
        this.matchOver = false;
        this.matchWinner = null;
        this.history = [];
        return this.snapshot("Match reset successfully.", null);
    }

    configureIfFresh(matchFormat, difficulty) {
        if (this.roundNumber === 0) {
            if (matchFormat) {
                this.matchFormat = matchFormat === "BEST_OF_3" ? "BEST_OF_3" : "BEST_OF_5";
                this.targetScore = this.matchFormat === "BEST_OF_3" ? 2 : 3;
            }
            if (difficulty && ["EASY", "NORMAL", "HARD"].includes(difficulty)) {
                this.difficulty = difficulty;
            }
        }
    }

    chooseAiMove() {
        const moves = ["ROCK", "PAPER", "SCISSORS"];
        const counter = { ROCK: "PAPER", PAPER: "SCISSORS", SCISSORS: "ROCK" };
        const losing = { ROCK: "SCISSORS", PAPER: "ROCK", SCISSORS: "PAPER" };

        if (this.difficulty === "NORMAL" || this.history.length === 0) {
            return moves[Math.floor(Math.random() * moves.length)];
        }
        if (this.difficulty === "EASY") {
            if (this.history.length >= 2 && Math.random() < 0.35) {
                return losing[this.history[0].playerMove];
            }
            return moves[Math.floor(Math.random() * moves.length)];
        }
        // HARD: counter most frequent recent move 55% of the time
        if (Math.random() < 0.55) {
            const counts = { ROCK: 0, PAPER: 0, SCISSORS: 0 };
            this.history.slice(0, 8).forEach((r) => {
                counts[r.playerMove] = (counts[r.playerMove] || 0) + 1;
            });
            let topMove = this.history[0].playerMove;
            let topCount = -1;
            for (const m of moves) {
                if (counts[m] > topCount) {
                    topCount = counts[m];
                    topMove = m;
                }
            }
            return counter[topMove];
        }
        return moves[Math.floor(Math.random() * moves.length)];
    }

    playRound({ move, confidence = 1.0, inputSource = "WEBCAM", matchFormat, difficulty }) {
        this.configureIfFresh(matchFormat, difficulty);
        if (this.matchOver) {
            throw new Error("Match is already finished. Reset to play again.");
        }
        const playerMove = String(move || "").toUpperCase();
        if (!["ROCK", "PAPER", "SCISSORS"].includes(playerMove)) {
            throw new Error(`Invalid move: ${move}`);
        }

        const computerMove = this.chooseAiMove();
        let outcome = "DRAW";
        if (playerMove !== computerMove) {
            const wins =
                (playerMove === "ROCK" && computerMove === "SCISSORS") ||
                (playerMove === "PAPER" && computerMove === "ROCK") ||
                (playerMove === "SCISSORS" && computerMove === "PAPER");
            outcome = wins ? "WIN" : "LOSE";
        }

        const ruleExplanation = this.describeOutcome(playerMove, computerMove, outcome);
        this.roundNumber++;

        if (outcome === "WIN") {
            this.playerScore++;
            this.playerStreak++;
            this.computerStreak = 0;
            this.playerBestStreak = Math.max(this.playerBestStreak, this.playerStreak);
        } else if (outcome === "LOSE") {
            this.computerScore++;
            this.computerStreak++;
            this.playerStreak = 0;
            this.computerBestStreak = Math.max(this.computerBestStreak, this.computerStreak);
        } else {
            this.draws++;
            this.playerStreak = 0;
            this.computerStreak = 0;
        }

        if (this.playerScore >= this.targetScore) {
            this.matchOver = true;
            this.matchWinner = "PLAYER";
        } else if (this.computerScore >= this.targetScore) {
            this.matchOver = true;
            this.matchWinner = "COMPUTER";
        }

        const result = {
            roundNumber: this.roundNumber,
            playerMove,
            computerMove,
            outcome,
            ruleExplanation,
            confidence,
            inputSource: (inputSource || "WEBCAM").toUpperCase(),
            playerScore: this.playerScore,
            computerScore: this.computerScore,
            draws: this.draws,
            targetScore: this.targetScore,
            matchFormat: this.matchFormat,
            difficulty: this.difficulty,
            matchOver: this.matchOver,
            matchWinner: this.matchWinner,
            timestamp: new Date().toISOString()
        };

        this.history.unshift(result);
        return this.snapshot(ruleExplanation, result);
    }

    describeOutcome(p, c, outcome) {
        const cap = (s) => s.charAt(0) + s.slice(1).toLowerCase();
        if (outcome === "DRAW") {
            return `Both selected ${cap(p)} — Draw!`;
        }
        const winner = outcome === "WIN" ? p : c;
        const loser = outcome === "WIN" ? c : p;
        const verb = winner === "ROCK" ? "crushes" : winner === "PAPER" ? "covers" : "cuts";
        return `${cap(winner)} ${verb} ${cap(loser)}`;
    }

    snapshot(message, lastResult = null) {
        return {
            status: "OK",
            message,
            roundNumber: this.roundNumber,
            playerScore: this.playerScore,
            computerScore: this.computerScore,
            draws: this.draws,
            targetScore: this.targetScore,
            matchFormat: this.matchFormat,
            difficulty: this.difficulty,
            matchOver: this.matchOver,
            matchWinner: this.matchWinner,
            playerStreak: this.playerStreak,
            computerStreak: this.computerStreak,
            playerBestStreak: this.playerBestStreak,
            computerBestStreak: this.computerBestStreak,
            lastResult: lastResult || this.history[0] || null,
            history: [...this.history]
        };
    }
}

export class GameManager {
    constructor({ arena, gestures, camera, audio, elements, onMatchOver, onBackendStatus }) {
        this.arena = arena;
        this.gestures = gestures;
        this.camera = camera;
        this.audio = audio;
        this.els = elements;
        this.onMatchOver = onMatchOver || (() => {});
        this.onBackendStatus = onBackendStatus || (() => {});

        this.localEngine = new LocalStaticEngine();
        this.apiBaseUrl = "";
        this.staticMode = false;

        this.settings = {
            matchFormat: "BEST_OF_5",
            difficulty: "NORMAL"
        };

        this.roundPhase = "IDLE"; // IDLE | COUNTDOWN | AWAITING_GESTURE | SUBMITTING | SHOWING_RESULT
        this.acceptingGesture = false;
        this.countdownTimer = null;
        this.currentState = null;
    }

    setApiBaseUrl(url) {
        const normalized = String(url || "").trim().replace(/\/+$/, "");
        if (normalized !== this.apiBaseUrl) {
            this.apiBaseUrl = normalized;
            this.staticMode = false;
        }
        const isGithubPages =
            window.location.hostname.endsWith(".github.io") ||
            window.location.protocol === "file:";
        if (isGithubPages && !this.apiBaseUrl) {
            this.staticMode = true;
        }
    }

    async apiCall(path, method = "GET", body = null) {
        if (this.staticMode) {
            return this.handleStaticRoute(path, body);
        }

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 3500);
        try {
            const response = await fetch(`${this.apiBaseUrl}${path}`, {
                method,
                headers: {
                    "Content-Type": "application/json",
                    "Accept": "application/json"
                },
                body: body ? JSON.stringify(body) : undefined,
                signal: controller.signal
            });
            const text = await response.text();
            const data = text ? JSON.parse(text) : null;
            if (!response.ok) {
                throw new Error(data?.message || `HTTP ${response.status}`);
            }
            this.onBackendStatus(true, "JAVA");
            return data;
        } catch (err) {
            // If no explicit remote API URL was given, seamlessly switch to Static Mode
            if (!this.apiBaseUrl) {
                this.staticMode = true;
                this.onBackendStatus(true, "STATIC");
                return this.handleStaticRoute(path, body);
            }
            this.onBackendStatus(false, err.name === "AbortError" ? "Java backend timed out." : err.message);
            throw err;
        } finally {
            clearTimeout(timeout);
        }
    }

    handleStaticRoute(path, body) {
        this.onBackendStatus(true, "STATIC");
        if (path === "/api/game/state") {
            return this.localEngine.snapshot("GitHub Pages static engine ready.");
        }
        if (path === "/api/game/history") {
            return [...this.localEngine.history];
        }
        if (path === "/api/game/reset") {
            return this.localEngine.reset(
                body?.matchFormat || this.settings.matchFormat,
                body?.difficulty || this.settings.difficulty
            );
        }
        if (path === "/api/game/play") {
            return this.localEngine.playRound(body || {});
        }
        throw new Error("Unsupported route: " + path);
    }

    async syncState() {
        const state = await this.apiCall("/api/game/state", "GET");
        this.applyState(state);
        return state;
    }

    async fetchHistory() {
        const history = await this.apiCall("/api/game/history", "GET");
        this.renderHistory(history);
        return history;
    }

    async resetMatch(customSettings = null) {
        this.cancelRound();
        if (customSettings) {
            this.settings = { ...this.settings, ...customSettings };
        }
        this.arena.resetArena();
        this.els.roundVerdictCard.classList.add("hidden");
        this.els.playerMoveReadout.textContent = "READY";
        this.els.aiMoveReadout.textContent = "STANDBY";

        const state = await this.apiCall("/api/game/reset", "POST", {
            matchFormat: this.settings.matchFormat,
            difficulty: this.settings.difficulty
        });
        this.applyState(state);
        return state;
    }

    updateSettings(newSettings) {
        this.settings = { ...this.settings, ...newSettings };
    }

    startCountdownRound() {
        if (this.currentState?.matchOver) {
            return;
        }
        if (this.roundPhase === "COUNTDOWN" || this.roundPhase === "SUBMITTING") {
            return;
        }

        this.cancelRound();
        this.roundPhase = "COUNTDOWN";
        this.acceptingGesture = false;

        this.els.roundVerdictCard.classList.add("hidden");
        this.els.countdownBox.classList.remove("hidden");
        this.els.aiMoveReadout.textContent = "COMPUTING...";
        this.els.playRoundBtn.disabled = true;
        this.arena.setCountdownMode(true);

        const steps = [
            { label: "3", hint: "PREPARE YOUR HAND", go: false, tick: 3 },
            { label: "2", hint: "STEADY...", go: false, tick: 2 },
            { label: "1", hint: "ALMOST READY...", go: false, tick: 1 },
            { label: "GO!", hint: "SHOW ROCK, PAPER, OR SCISSORS!", go: true }
        ];

        let idx = 0;
        const advance = () => {
            if (this.roundPhase !== "COUNTDOWN") {
                return;
            }
            const step = steps[idx];
            this.els.countdownNumber.textContent = step.label;
            this.els.countdownNumber.classList.toggle("go", step.go);
            this.els.countdownHint.textContent = step.hint;

            if (step.go) {
                this.audio.playGo();
                this.roundPhase = "AWAITING_GESTURE";
                this.acceptingGesture = true;

                if (!this.camera.isActive()) {
                    this.els.countdownHint.textContent = "CAMERA OFFLINE — CLICK ROCK / PAPER / SCISSORS BELOW";
                    this.els.playRoundBtn.disabled = false;
                    return;
                }

                const snapshot = this.gestures.getStableSnapshot(650);
                if (snapshot) {
                    this.submitMove(snapshot.gesture, snapshot.confidence, "WEBCAM");
                }
                return;
            }

            this.audio.playTick(step.tick);
            idx++;
            this.countdownTimer = setTimeout(advance, 720);
        };

        advance();
    }

    handleGestureUpdate(detection) {
        this.arena.updateHandTracking(detection);

        this.els.recognizedGestureText.textContent = detection.gesture || "NONE";
        this.els.rawCategoryText.textContent = detection.rawCategory || "--";
        const pct = Math.round((detection.confidence || 0) * 100);
        this.els.confidenceValueText.textContent = `${pct}%`;
        this.els.confidenceBarFill.style.width = `${pct}%`;

        if (this.roundPhase === "COUNTDOWN" || this.roundPhase === "IDLE" || this.roundPhase === "AWAITING_GESTURE") {
            if (detection.gesture !== "NONE") {
                this.els.playerMoveReadout.textContent = detection.gesture;
                this.arena.setPlayerLiveGesture(detection.gesture);
            } else if (this.roundPhase !== "AWAITING_GESTURE") {
                this.els.playerMoveReadout.textContent = "READY";
                this.arena.setPlayerLiveGesture(null);
            }
        }

        if (
            this.acceptingGesture &&
            this.roundPhase === "AWAITING_GESTURE" &&
            detection.gesture !== "NONE" &&
            (detection.stable || detection.confidence >= this.gestures.confidenceThreshold)
        ) {
            this.submitMove(detection.gesture, detection.confidence, "WEBCAM");
        }
    }

    handleManualMove(move) {
        if (this.currentState?.matchOver || this.roundPhase === "SUBMITTING") {
            return;
        }
        this.audio.playClick();
        this.submitMove(move, 1.0, "MANUAL");
    }

    async submitMove(move, confidence, inputSource) {
        if (this.roundPhase === "SUBMITTING" || this.currentState?.matchOver) {
            return;
        }
        this.acceptingGesture = false;
        this.roundPhase = "SUBMITTING";
        clearTimeout(this.countdownTimer);
        this.els.countdownBox.classList.add("hidden");

        try {
            const response = await this.apiCall("/api/game/play", "POST", {
                move,
                confidence,
                inputSource,
                matchFormat: this.settings.matchFormat,
                difficulty: this.settings.difficulty
            });
            this.applyState(response);
            this.presentRoundResult(response);
        } catch (err) {
            this.roundPhase = "IDLE";
            this.els.playRoundBtn.disabled = false;
            this.arena.resetArena();
        }
    }

    presentRoundResult(response) {
        const res = response.lastResult;
        if (!res) {
            this.roundPhase = "IDLE";
            this.els.playRoundBtn.disabled = false;
            return;
        }

        this.roundPhase = "SHOWING_RESULT";
        this.els.playerMoveReadout.textContent = res.playerMove;
        this.els.aiMoveReadout.textContent = res.computerMove;

        this.arena.triggerClash(res.playerMove, res.computerMove, res.outcome);

        const card = this.els.roundVerdictCard;
        card.classList.remove("hidden", "win", "lose", "draw");
        card.classList.add(res.outcome.toLowerCase());
        this.els.roundVerdictTitle.textContent = res.outcome;
        this.els.roundVerdictRule.textContent = res.ruleExplanation;
        this.els.roundVerdictMoves.textContent = `YOU: ${res.playerMove}  |  AI: ${res.computerMove}`;

        if (res.outcome === "WIN") {
            this.audio.playWin();
        } else if (res.outcome === "LOSE") {
            this.audio.playLose();
        } else {
            this.audio.playDraw();
        }

        if (response.matchOver) {
            this.arena.triggerVictory(response.matchWinner);
            setTimeout(() => this.onMatchOver(response), 1300);
        } else {
            this.els.playRoundBtn.disabled = false;
            this.roundPhase = "IDLE";
        }
    }

    applyState(state) {
        if (!state) {
            return;
        }
        this.currentState = state;
        this.els.playerScoreText.textContent = state.playerScore;
        this.els.aiScoreText.textContent = state.computerScore;
        this.els.playerStreakTag.textContent = `STREAK ${state.playerStreak}`;
        this.els.aiStreakTag.textContent = `STREAK ${state.computerStreak}`;
        this.els.drawsBadge.textContent = `DRAWS: ${state.draws}`;

        const formatText = state.matchFormat === "BEST_OF_3" ? "BEST OF 3" : "BEST OF 5";
        this.els.roundInfoPill.textContent = `ROUND ${state.roundNumber} • ${formatText}`;
        this.els.difficultyPill.textContent = `AI: ${state.difficulty}`;
        this.els.playRoundBtn.disabled = Boolean(state.matchOver);

        this.renderWinPips(this.els.playerWinPips, state.playerScore, state.targetScore);
        this.renderWinPips(this.els.aiWinPips, state.computerScore, state.targetScore);
        this.renderHistory(state.history || []);
    }

    renderWinPips(container, score, targetScore) {
        const count = targetScore || 3;
        container.innerHTML = "";
        for (let i = 0; i < count; i++) {
            const pip = document.createElement("span");
            pip.className = "win-pip" + (i < score ? " filled" : "");
            container.appendChild(pip);
        }
    }

    renderHistory(history) {
        if (!history || history.length === 0) {
            this.els.historyList.innerHTML =
                '<div class="history-placeholder">No rounds played yet. Press Start Round to begin!</div>';
            return;
        }

        this.els.historyList.innerHTML = history
            .map((entry) => `
                <div class="history-row ${entry.outcome}">
                    <span class="rec-label">#${entry.roundNumber}</span>
                    <div>
                        <div><strong>${entry.playerMove}</strong> vs <strong>${entry.computerMove}</strong></div>
                        <div class="rec-label">${entry.inputSource}</div>
                    </div>
                    <span class="history-badge ${entry.outcome}">${entry.outcome}</span>
                </div>
            `)
            .join("");
    }

    cancelRound() {
        clearTimeout(this.countdownTimer);
        this.countdownTimer = null;
        this.acceptingGesture = false;
        this.roundPhase = "IDLE";
        this.els.countdownBox.classList.add("hidden");
        this.els.playRoundBtn.disabled = false;
    }
}

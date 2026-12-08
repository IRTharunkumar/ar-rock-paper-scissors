package com.arrps;

import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Coordinates game lifecycle, gesture processing, score updates, and HTTP REST endpoints.
 */
public class GameController implements HttpHandler {

    private static final Pattern JSON_STRING_FIELD = Pattern.compile("\"([a-zA-Z0-9_]+)\"\\s*:\\s*\"((?:\\\\.|[^\"\\\\])*)\"");
    private static final Pattern JSON_NUMBER_FIELD = Pattern.compile("\"([a-zA-Z0-9_]+)\"\\s*:\\s*(-?\\d+(?:\\.\\d+)?)");

    private final GameLogic gameLogic;
    private final ScoreManager scoreManager;
    private final MatchHistory matchHistory;
    private final Object stateLock = new Object();

    public GameController() {
        this(new GameLogic(), new ScoreManager(), new MatchHistory());
    }

    public GameController(GameLogic gameLogic, ScoreManager scoreManager, MatchHistory matchHistory) {
        this.gameLogic = gameLogic;
        this.scoreManager = scoreManager;
        this.matchHistory = matchHistory;
    }

    @Override
    public void handle(HttpExchange exchange) throws IOException {
        addCorsHeaders(exchange.getResponseHeaders());
        String method = exchange.getRequestMethod().toUpperCase();
        String path = exchange.getRequestURI().getPath();

        if ("OPTIONS".equals(method)) {
            sendEmpty(exchange, 204);
            return;
        }

        try {
            switch (path) {
                case "/api/health" -> handleHealth(exchange, method);
                case "/api/state" -> handleState(exchange, method);
                case "/api/game/start" -> handleStart(exchange, method);
                case "/api/game/pause" -> handlePause(exchange, method);
                case "/api/game/resume" -> handleResume(exchange, method);
                case "/api/game/restart" -> handleRestart(exchange, method);
                case "/api/game/play" -> handlePlay(exchange, method);
                case "/api/history" -> handleHistory(exchange, method);
                default -> sendJson(exchange, 404, errorJson("NOT_FOUND", "Unknown API endpoint: " + path));
            }
        } catch (IllegalArgumentException ex) {
            sendJson(exchange, 400, errorJson("INVALID_INPUT", ex.getMessage()));
        } catch (IllegalStateException ex) {
            sendJson(exchange, 409, errorJson("INVALID_STATE", ex.getMessage()));
        } catch (Exception ex) {
            sendJson(exchange, 500, errorJson("INTERNAL_ERROR", "Server error: " + ex.getMessage()));
        }
    }

    private void handleHealth(HttpExchange exchange, String method) throws IOException {
        if (!"GET".equals(method)) {
            sendMethodNotAllowed(exchange, "GET");
            return;
        }
        String payload = "{\"status\":\"UP\",\"service\":\"AR-RPS-Arena-Java-Backend\",\"javaVersion\":\""
                + escapeJson(System.getProperty("java.version", "unknown"))
                + "\",\"timestamp\":\"" + Instant.now() + "\"}";
        sendJson(exchange, 200, payload);
    }

    private void handleState(HttpExchange exchange, String method) throws IOException {
        if (!"GET".equals(method)) {
            sendMethodNotAllowed(exchange, "GET");
            return;
        }
        sendJson(exchange, 200, getStateJson());
    }

    private void handleStart(HttpExchange exchange, String method) throws IOException {
        if (!"POST".equals(method)) {
            sendMethodNotAllowed(exchange, "POST");
            return;
        }
        startGame();
        sendJson(exchange, 200, getStateJson());
    }

    private void handlePause(HttpExchange exchange, String method) throws IOException {
        if (!"POST".equals(method)) {
            sendMethodNotAllowed(exchange, "POST");
            return;
        }
        pauseGame();
        sendJson(exchange, 200, getStateJson());
    }

    private void handleResume(HttpExchange exchange, String method) throws IOException {
        if (!"POST".equals(method)) {
            sendMethodNotAllowed(exchange, "POST");
            return;
        }
        resumeGame();
        sendJson(exchange, 200, getStateJson());
    }

    private void handleRestart(HttpExchange exchange, String method) throws IOException {
        if (!"POST".equals(method)) {
            sendMethodNotAllowed(exchange, "POST");
            return;
        }
        restartGame();
        sendJson(exchange, 200, getStateJson());
    }

    private void handlePlay(HttpExchange exchange, String method) throws IOException {
        if (!"POST".equals(method)) {
            sendMethodNotAllowed(exchange, "POST");
            return;
        }
        String body = readBody(exchange.getRequestBody());
        Map<String, String> fields = parseFlatJson(body);
        String gesture = fields.get("gesture");
        String source = fields.getOrDefault("source", "WEBCAM");
        double confidence = 1.0;
        if (fields.containsKey("confidence")) {
            try {
                confidence = Double.parseDouble(fields.get("confidence"));
            } catch (NumberFormatException ignored) {
                confidence = 1.0;
            }
        }

        GestureResult result = playGesture(gesture, confidence, source);
        String payload = "{\"result\":" + result.toJson() + ",\"state\":" + getStateJson() + "}";
        sendJson(exchange, 200, payload);
    }

    private void handleHistory(HttpExchange exchange, String method) throws IOException {
        if ("GET".equals(method)) {
            sendJson(exchange, 200, "{\"history\":" + getHistoryJson() + "}");
            return;
        }
        if ("DELETE".equals(method)) {
            synchronized (stateLock) {
                matchHistory.clear();
            }
            sendJson(exchange, 200, "{\"history\":[]}");
            return;
        }
        sendMethodNotAllowed(exchange, "GET, DELETE");
    }

    public void startGame() {
        synchronized (stateLock) {
            if (scoreManager.getMatchState() == ScoreManager.MatchState.MATCH_OVER) {
                matchHistory.clear();
            }
            scoreManager.startMatch();
        }
    }

    public void pauseGame() {
        synchronized (stateLock) {
            if (scoreManager.getMatchState() != ScoreManager.MatchState.IN_PROGRESS) {
                throw new IllegalStateException("Can only pause an active match.");
            }
            scoreManager.pauseMatch();
        }
    }

    public void resumeGame() {
        synchronized (stateLock) {
            if (scoreManager.getMatchState() != ScoreManager.MatchState.PAUSED) {
                throw new IllegalStateException("Game is not paused.");
            }
            scoreManager.resumeMatch();
        }
    }

    public void restartGame() {
        synchronized (stateLock) {
            scoreManager.restartMatch();
            matchHistory.clear();
        }
    }

    /**
     * Validates the player's detected gesture, selects the AI move, evaluates the winner,
     * updates First-to-5 scores, and records match history.
     */
    public GestureResult playGesture(String rawGesture, double confidence, String source) {
        synchronized (stateLock) {
            GameLogic.Move playerMove = gameLogic.validateMove(rawGesture);
            GameLogic.Move computerMove = gameLogic.generateComputerMove();
            GameLogic.Outcome outcome = gameLogic.determineOutcome(playerMove, computerMove);
            String ruleDescription = gameLogic.describeOutcome(playerMove, computerMove, outcome);

            scoreManager.recordRound(playerMove, computerMove, outcome);

            GestureResult result = new GestureResult(
                    scoreManager.getRoundNumber(),
                    playerMove,
                    computerMove,
                    outcome,
                    ruleDescription,
                    confidence,
                    source,
                    scoreManager.getHumanPlayer().getScore(),
                    scoreManager.getAiPlayer().getScore(),
                    scoreManager.getTargetScore(),
                    scoreManager.isMatchOver(),
                    scoreManager.getMatchWinner(),
                    Instant.now());

            matchHistory.addEntry(result);
            return result;
        }
    }

    public String getHistoryJson() {
        synchronized (stateLock) {
            return matchHistory.toJsonArray();
        }
    }

    public String getStateJson() {
        synchronized (stateLock) {
            String winnerJson = scoreManager.getMatchWinner() == null
                    ? "null"
                    : "\"" + escapeJson(scoreManager.getMatchWinner()) + "\"";
            return "{"
                    + "\"matchState\":\"" + scoreManager.getMatchState().name() + "\","
                    + "\"roundNumber\":" + scoreManager.getRoundNumber() + ","
                    + "\"targetScore\":" + scoreManager.getTargetScore() + ","
                    + "\"draws\":" + scoreManager.getDraws() + ","
                    + "\"matchOver\":" + scoreManager.isMatchOver() + ","
                    + "\"matchWinner\":" + winnerJson + ","
                    + "\"player\":" + scoreManager.getHumanPlayer().toJson() + ","
                    + "\"computer\":" + scoreManager.getAiPlayer().toJson() + ","
                    + "\"history\":" + matchHistory.toJsonArray()
                    + "}";
        }
    }

    private static Map<String, String> parseFlatJson(String json) {
        if (json == null || json.isBlank()) {
            throw new IllegalArgumentException("Request body must be a JSON object.");
        }
        Map<String, String> result = new HashMap<>();
        Matcher stringMatcher = JSON_STRING_FIELD.matcher(json);
        while (stringMatcher.find()) {
            String key = stringMatcher.group(1);
            String val = unescapeJson(stringMatcher.group(2));
            result.put(key, val);
        }
        Matcher numberMatcher = JSON_NUMBER_FIELD.matcher(json);
        while (numberMatcher.find()) {
            result.putIfAbsent(numberMatcher.group(1), numberMatcher.group(2));
        }
        return result;
    }

    private static String unescapeJson(String raw) {
        return raw.replace("\\\"", "\"").replace("\\\\", "\\");
    }

    private static String readBody(InputStream stream) throws IOException {
        return new String(stream.readAllBytes(), StandardCharsets.UTF_8);
    }

    private static void addCorsHeaders(Headers headers) {
        headers.set("Access-Control-Allow-Origin", "*");
        headers.set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
        headers.set("Access-Control-Allow-Headers", "Content-Type, Accept");
        headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
    }

    private static void sendMethodNotAllowed(HttpExchange exchange, String allowed) throws IOException {
        exchange.getResponseHeaders().set("Allow", allowed);
        sendJson(exchange, 405, errorJson("METHOD_NOT_ALLOWED", "Use " + allowed + " for this endpoint."));
    }

    private static void sendEmpty(HttpExchange exchange, int status) throws IOException {
        exchange.sendResponseHeaders(status, -1);
        exchange.close();
    }

    private static void sendJson(HttpExchange exchange, int status, String json) throws IOException {
        byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
        exchange.sendResponseHeaders(status, bytes.length);
        try (OutputStream out = exchange.getResponseBody()) {
            out.write(bytes);
        }
    }

    private static String errorJson(String code, String message) {
        return "{\"error\":\"" + escapeJson(code) + "\",\"message\":\"" + escapeJson(message) + "\"}";
    }

    private static String escapeJson(String value) {
        if (value == null) {
            return "";
        }
        return value.replace("\\", "\\\\").replace("\"", "\\\"");
    }
}

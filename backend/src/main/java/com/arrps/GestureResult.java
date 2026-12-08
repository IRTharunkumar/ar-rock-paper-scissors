package com.arrps;

import java.time.Instant;
import java.util.Locale;

/**
 * Immutable data transfer object representing a single processed gesture / round result.
 */
public class GestureResult {
    private final int roundNumber;
    private final GameLogic.Move playerMove;
    private final GameLogic.Move computerMove;
    private final GameLogic.Outcome outcome;
    private final String ruleDescription;
    private final double confidence;
    private final String inputSource;
    private final int playerScore;
    private final int computerScore;
    private final int targetScore;
    private final boolean matchOver;
    private final String matchWinner;
    private final Instant timestamp;

    public GestureResult(
            int roundNumber,
            GameLogic.Move playerMove,
            GameLogic.Move computerMove,
            GameLogic.Outcome outcome,
            String ruleDescription,
            double confidence,
            String inputSource,
            int playerScore,
            int computerScore,
            int targetScore,
            boolean matchOver,
            String matchWinner,
            Instant timestamp) {
        this.roundNumber = roundNumber;
        this.playerMove = playerMove;
        this.computerMove = computerMove;
        this.outcome = outcome;
        this.ruleDescription = ruleDescription;
        this.confidence = Math.max(0.0, Math.min(1.0, confidence));
        this.inputSource = (inputSource == null || inputSource.isBlank()) ? "WEBCAM" : inputSource.trim().toUpperCase(Locale.ROOT);
        this.playerScore = playerScore;
        this.computerScore = computerScore;
        this.targetScore = targetScore;
        this.matchOver = matchOver;
        this.matchWinner = matchWinner;
        this.timestamp = timestamp != null ? timestamp : Instant.now();
    }

    public int getRoundNumber() {
        return roundNumber;
    }

    public GameLogic.Move getPlayerMove() {
        return playerMove;
    }

    public GameLogic.Move getComputerMove() {
        return computerMove;
    }

    public GameLogic.Outcome getOutcome() {
        return outcome;
    }

    public String getRuleDescription() {
        return ruleDescription;
    }

    public double getConfidence() {
        return confidence;
    }

    public String getInputSource() {
        return inputSource;
    }

    public int getPlayerScore() {
        return playerScore;
    }

    public int getComputerScore() {
        return computerScore;
    }

    public int getTargetScore() {
        return targetScore;
    }

    public boolean isMatchOver() {
        return matchOver;
    }

    public String getMatchWinner() {
        return matchWinner;
    }

    public Instant getTimestamp() {
        return timestamp;
    }

    public String toJson() {
        String winnerJson = matchWinner == null ? "null" : "\"" + escapeJson(matchWinner) + "\"";
        String formattedConfidence = String.format(Locale.US, "%.2f", confidence);
        return "{"
                + "\"roundNumber\":" + roundNumber + ","
                + "\"playerMove\":\"" + playerMove.name() + "\","
                + "\"computerMove\":\"" + computerMove.name() + "\","
                + "\"outcome\":\"" + outcome.name() + "\","
                + "\"ruleDescription\":\"" + escapeJson(ruleDescription) + "\","
                + "\"confidence\":" + formattedConfidence + ","
                + "\"inputSource\":\"" + escapeJson(inputSource) + "\","
                + "\"playerScore\":" + playerScore + ","
                + "\"computerScore\":" + computerScore + ","
                + "\"targetScore\":" + targetScore + ","
                + "\"matchOver\":" + matchOver + ","
                + "\"matchWinner\":" + winnerJson + ","
                + "\"timestamp\":\"" + timestamp.toString() + "\""
                + "}";
    }

    private static String escapeJson(String value) {
        return value.replace("\\", "\\\\").replace("\"", "\\\"");
    }
}

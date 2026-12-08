package com.arrps;

/**
 * Represents a participant (human player or AI opponent) in the AR Rock Paper Scissors Arena.
 */
public class Player {
    private final String name;
    private final boolean ai;
    private int score;
    private int currentStreak;
    private int bestStreak;
    private GameLogic.Move lastMove;

    public Player(String name, boolean ai) {
        if (name == null || name.isBlank()) {
            throw new IllegalArgumentException("Player name must not be blank.");
        }
        this.name = name.trim();
        this.ai = ai;
        this.score = 0;
        this.currentStreak = 0;
        this.bestStreak = 0;
        this.lastMove = null;
    }

    public String getName() {
        return name;
    }

    public boolean isAi() {
        return ai;
    }

    public int getScore() {
        return score;
    }

    public int getCurrentStreak() {
        return currentStreak;
    }

    public int getBestStreak() {
        return bestStreak;
    }

    public GameLogic.Move getLastMove() {
        return lastMove;
    }

    public void setLastMove(GameLogic.Move move) {
        this.lastMove = move;
    }

    public void recordWin() {
        this.score++;
        this.currentStreak++;
        if (this.currentStreak > this.bestStreak) {
            this.bestStreak = this.currentStreak;
        }
    }

    public void resetStreak() {
        this.currentStreak = 0;
    }

    public void reset() {
        this.score = 0;
        this.currentStreak = 0;
        this.bestStreak = 0;
        this.lastMove = null;
    }

    public String toJson() {
        String moveJson = lastMove == null ? "null" : "\"" + lastMove.name() + "\"";
        return "{"
                + "\"name\":\"" + escapeJson(name) + "\","
                + "\"ai\":" + ai + ","
                + "\"score\":" + score + ","
                + "\"currentStreak\":" + currentStreak + ","
                + "\"bestStreak\":" + bestStreak + ","
                + "\"lastMove\":" + moveJson
                + "}";
    }

    private static String escapeJson(String value) {
        return value.replace("\\", "\\\\").replace("\"", "\\\"");
    }
}

package com.arrps;

/**
 * Manages First-to-5 scoring, round progression, and match lifecycle states.
 */
public class ScoreManager {

    public static final int DEFAULT_TARGET_SCORE = 5;

    public enum MatchState {
        READY,
        IN_PROGRESS,
        PAUSED,
        MATCH_OVER
    }

    private final Player humanPlayer;
    private final Player aiPlayer;
    private final int targetScore;
    private int draws;
    private int roundNumber;
    private MatchState matchState;
    private String matchWinner;

    public ScoreManager() {
        this(DEFAULT_TARGET_SCORE);
    }

    public ScoreManager(int targetScore) {
        if (targetScore <= 0) {
            throw new IllegalArgumentException("targetScore must be positive.");
        }
        this.humanPlayer = new Player("PLAYER", false);
        this.aiPlayer = new Player("NEXUS AI", true);
        this.targetScore = targetScore;
        this.draws = 0;
        this.roundNumber = 0;
        this.matchState = MatchState.READY;
        this.matchWinner = null;
    }

    public Player getHumanPlayer() {
        return humanPlayer;
    }

    public Player getAiPlayer() {
        return aiPlayer;
    }

    public int getTargetScore() {
        return targetScore;
    }

    public int getDraws() {
        return draws;
    }

    public int getRoundNumber() {
        return roundNumber;
    }

    public MatchState getMatchState() {
        return matchState;
    }

    public String getMatchWinner() {
        return matchWinner;
    }

    public boolean isMatchOver() {
        return matchState == MatchState.MATCH_OVER;
    }

    public void startMatch() {
        if (matchState == MatchState.MATCH_OVER) {
            reset();
        }
        this.matchState = MatchState.IN_PROGRESS;
    }

    public void pauseMatch() {
        if (matchState == MatchState.IN_PROGRESS) {
            this.matchState = MatchState.PAUSED;
        }
    }

    public void resumeMatch() {
        if (matchState == MatchState.PAUSED) {
            this.matchState = MatchState.IN_PROGRESS;
        }
    }

    public void restartMatch() {
        reset();
        this.matchState = MatchState.IN_PROGRESS;
    }

    public void reset() {
        humanPlayer.reset();
        aiPlayer.reset();
        this.draws = 0;
        this.roundNumber = 0;
        this.matchWinner = null;
        this.matchState = MatchState.READY;
    }

    /**
     * Records a validated round outcome and updates First-to-5 scores.
     */
    public void recordRound(GameLogic.Move playerMove, GameLogic.Move computerMove, GameLogic.Outcome outcome) {
        if (matchState == MatchState.PAUSED) {
            throw new IllegalStateException("Game is paused. Resume the match before playing a round.");
        }
        if (matchState == MatchState.MATCH_OVER) {
            throw new IllegalStateException("Match is already over. Restart the game to play again.");
        }
        if (matchState == MatchState.READY) {
            this.matchState = MatchState.IN_PROGRESS;
        }

        this.roundNumber++;
        humanPlayer.setLastMove(playerMove);
        aiPlayer.setLastMove(computerMove);

        switch (outcome) {
            case WIN -> {
                humanPlayer.recordWin();
                aiPlayer.resetStreak();
            }
            case LOSE -> {
                aiPlayer.recordWin();
                humanPlayer.resetStreak();
            }
            case DRAW -> {
                this.draws++;
                humanPlayer.resetStreak();
                aiPlayer.resetStreak();
            }
        }

        if (humanPlayer.getScore() >= targetScore) {
            this.matchState = MatchState.MATCH_OVER;
            this.matchWinner = humanPlayer.getName();
        } else if (aiPlayer.getScore() >= targetScore) {
            this.matchState = MatchState.MATCH_OVER;
            this.matchWinner = aiPlayer.getName();
        }
    }
}

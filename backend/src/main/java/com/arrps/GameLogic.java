package com.arrps;

import java.security.SecureRandom;
import java.util.Locale;

/**
 * Core Rock-Paper-Scissors game rules, move validation, AI move generation,
 * and winner calculation.
 */
public class GameLogic {

    public enum Move {
        ROCK,
        PAPER,
        SCISSORS;

        public static Move fromString(String raw) {
            if (raw == null || raw.isBlank()) {
                throw new IllegalArgumentException("Gesture must not be empty. Expected ROCK, PAPER, or SCISSORS.");
            }
            String normalized = raw.trim().toUpperCase(Locale.ROOT);
            return switch (normalized) {
                case "ROCK" -> ROCK;
                case "PAPER" -> PAPER;
                case "SCISSORS", "SCISSOR" -> SCISSORS;
                default -> throw new IllegalArgumentException(
                        "Invalid gesture '" + raw + "'. Allowed moves: ROCK, PAPER, SCISSORS.");
            };
        }
    }

    public enum Outcome {
        WIN,
        LOSE,
        DRAW
    }

    private final SecureRandom random;

    public GameLogic() {
        this.random = new SecureRandom();
    }

    /**
     * Validates and parses a raw gesture string into a canonical {@link Move}.
     */
    public Move validateMove(String rawMove) {
        return Move.fromString(rawMove);
    }

    /**
     * Generates a cryptographically strong uniform random move for the AI opponent.
     */
    public Move generateComputerMove() {
        Move[] moves = Move.values();
        return moves[random.nextInt(moves.length)];
    }

    /**
     * Evaluates the round from the human player's perspective.
     */
    public Outcome determineOutcome(Move playerMove, Move computerMove) {
        if (playerMove == null || computerMove == null) {
            throw new IllegalArgumentException("Both playerMove and computerMove must be non-null.");
        }
        if (playerMove == computerMove) {
            return Outcome.DRAW;
        }
        return switch (playerMove) {
            case ROCK -> (computerMove == Move.SCISSORS) ? Outcome.WIN : Outcome.LOSE;
            case PAPER -> (computerMove == Move.ROCK) ? Outcome.WIN : Outcome.LOSE;
            case SCISSORS -> (computerMove == Move.PAPER) ? Outcome.WIN : Outcome.LOSE;
        };
    }

    /**
     * Produces a concise human-readable explanation of the rule outcome.
     */
    public String describeOutcome(Move playerMove, Move computerMove, Outcome outcome) {
        if (outcome == Outcome.DRAW) {
            return "Both chose " + formatMove(playerMove) + " — Stalemate!";
        }
        Move winner = (outcome == Outcome.WIN) ? playerMove : computerMove;
        Move loser = (outcome == Outcome.WIN) ? computerMove : playerMove;
        String verb = switch (winner) {
            case ROCK -> "crushes";
            case PAPER -> "wraps";
            case SCISSORS -> "cuts";
        };
        return formatMove(winner) + " " + verb + " " + formatMove(loser);
    }

    private static String formatMove(Move move) {
        String lower = move.name().toLowerCase(Locale.ROOT);
        return Character.toUpperCase(lower.charAt(0)) + lower.substring(1);
    }
}

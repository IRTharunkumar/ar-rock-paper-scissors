package com.arrps;

import java.util.EnumSet;
import java.util.Set;

/**
 * Self-contained verification test suite for the Java backend classes.
 * Run with: java -cp build/classes;build/test-classes com.arrps.GameBackendTest
 */
public class GameBackendTest {

    public static void main(String[] args) {
        testMoveValidationAndRules();
        testAiRandomCoverage();
        testScoreManagerFirstToFive();
        testPauseAndResumeValidation();
        testMatchHistoryAndController();
        System.out.println("ALL JAVA BACKEND TESTS PASSED!");
    }

    private static void testMoveValidationAndRules() {
        GameLogic logic = new GameLogic();
        assertEquals(GameLogic.Move.ROCK, logic.validateMove("rock"), "lowercase rock");
        assertEquals(GameLogic.Move.PAPER, logic.validateMove("  Paper "), "trimmed paper");
        assertEquals(GameLogic.Move.SCISSORS, logic.validateMove("SCISSORS"), "uppercase scissors");

        assertThrows(IllegalArgumentException.class, () -> logic.validateMove("LIZARD"), "invalid move");
        assertThrows(IllegalArgumentException.class, () -> logic.validateMove(""), "empty move");

        assertEquals(GameLogic.Outcome.WIN, logic.determineOutcome(GameLogic.Move.ROCK, GameLogic.Move.SCISSORS), "Rock beats Scissors");
        assertEquals(GameLogic.Outcome.WIN, logic.determineOutcome(GameLogic.Move.SCISSORS, GameLogic.Move.PAPER), "Scissors beats Paper");
        assertEquals(GameLogic.Outcome.WIN, logic.determineOutcome(GameLogic.Move.PAPER, GameLogic.Move.ROCK), "Paper beats Rock");
        assertEquals(GameLogic.Outcome.LOSE, logic.determineOutcome(GameLogic.Move.ROCK, GameLogic.Move.PAPER), "Rock loses to Paper");
        assertEquals(GameLogic.Outcome.DRAW, logic.determineOutcome(GameLogic.Move.PAPER, GameLogic.Move.PAPER), "Draw");
    }

    private static void testAiRandomCoverage() {
        GameLogic logic = new GameLogic();
        Set<GameLogic.Move> seen = EnumSet.noneOf(GameLogic.Move.class);
        for (int i = 0; i < 200; i++) {
            seen.add(logic.generateComputerMove());
        }
        assertEquals(3, seen.size(), "AI should generate all 3 moves across 200 trials");
    }

    private static void testScoreManagerFirstToFive() {
        ScoreManager sm = new ScoreManager();
        sm.startMatch();
        for (int i = 0; i < 4; i++) {
            sm.recordRound(GameLogic.Move.ROCK, GameLogic.Move.SCISSORS, GameLogic.Outcome.WIN);
            assertTrue(!sm.isMatchOver(), "Match should continue before 5 wins");
        }
        sm.recordRound(GameLogic.Move.ROCK, GameLogic.Move.SCISSORS, GameLogic.Outcome.WIN);
        assertTrue(sm.isMatchOver(), "Match should end at 5 wins");
        assertEquals("PLAYER", sm.getMatchWinner(), "Human should win at 5");
        assertEquals(5, sm.getHumanPlayer().getScore(), "Player score 5");

        assertThrows(IllegalStateException.class,
                () -> sm.recordRound(GameLogic.Move.ROCK, GameLogic.Move.PAPER, GameLogic.Outcome.LOSE),
                "Cannot play after match over");
    }

    private static void testPauseAndResumeValidation() {
        GameController controller = new GameController();
        controller.startGame();
        controller.pauseGame();
        assertThrows(IllegalStateException.class,
                () -> controller.playGesture("ROCK", 0.95, "WEBCAM"),
                "Cannot play while paused");
        controller.resumeGame();
        GestureResult result = controller.playGesture("PAPER", 0.92, "MANUAL");
        assertEquals(1, result.getRoundNumber(), "Round number after resume");
    }

    private static void testMatchHistoryAndController() {
        GameController controller = new GameController();
        controller.startGame();
        GestureResult r1 = controller.playGesture("ROCK", 0.97, "WEBCAM");
        assertTrue(r1.getRoundNumber() == 1, "Round 1 recorded");
        String stateJson = controller.getStateJson();
        assertTrue(stateJson.contains("\"roundNumber\":1"), "State JSON has roundNumber");
        assertTrue(controller.getHistoryJson().contains("\"playerMove\":\"ROCK\""), "History JSON has ROCK");

        controller.restartGame();
        assertTrue(controller.getStateJson().contains("\"roundNumber\":0"), "Restart resets roundNumber");
        assertEquals("[]", controller.getHistoryJson(), "Restart clears history");
    }

    private static void assertEquals(Object expected, Object actual, String message) {
        if (expected == null ? actual != null : !expected.equals(actual)) {
            throw new AssertionError(message + " — expected: " + expected + ", actual: " + actual);
        }
    }

    private static void assertTrue(boolean condition, String message) {
        if (!condition) {
            throw new AssertionError("Assertion failed: " + message);
        }
    }

    private static void assertThrows(Class<? extends Throwable> expected, Runnable action, String message) {
        try {
            action.run();
        } catch (Throwable t) {
            if (expected.isInstance(t)) {
                return;
            }
            throw new AssertionError(message + " — unexpected exception: " + t);
        }
        throw new AssertionError(message + " — expected " + expected.getSimpleName() + " to be thrown");
    }
}

package com.arrps;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Thread-safe history log of played rounds within the arena.
 */
public class MatchHistory {
    private static final int DEFAULT_MAX_ENTRIES = 100;

    private final List<GestureResult> entries;
    private final int maxEntries;

    public MatchHistory() {
        this(DEFAULT_MAX_ENTRIES);
    }

    public MatchHistory(int maxEntries) {
        if (maxEntries <= 0) {
            throw new IllegalArgumentException("maxEntries must be positive.");
        }
        this.maxEntries = maxEntries;
        this.entries = new ArrayList<>();
    }

    public synchronized void addEntry(GestureResult result) {
        if (result == null) {
            return;
        }
        entries.add(0, result); // Newest first
        if (entries.size() > maxEntries) {
            entries.remove(entries.size() - 1);
        }
    }

    public synchronized List<GestureResult> getEntries() {
        return Collections.unmodifiableList(new ArrayList<>(entries));
    }

    public synchronized int size() {
        return entries.size();
    }

    public synchronized void clear() {
        entries.clear();
    }

    public synchronized String toJsonArray() {
        StringBuilder sb = new StringBuilder("[");
        for (int i = 0; i < entries.size(); i++) {
            if (i > 0) {
                sb.append(',');
            }
            sb.append(entries.get(i).toJson());
        }
        sb.append(']');
        return sb.toString();
    }
}

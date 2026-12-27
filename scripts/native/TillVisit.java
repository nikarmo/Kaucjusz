package pl.kaucjusz.app;

/**
 * Follows a visit in a shop's app: when to remind first, and which app still awaits the second
 * reminder, given at most once per visit. Free of Android classes.
 */
final class TillVisit {

    /** Safety net for phones on which leaving the app goes unnoticed */
    private static final long FORGOTTEN_MS = 10 * 60 * 1000;
    /** The home screen may still report itself while the app is opening */
    private static final long OPENING_MS = 1000;

    private String current;
    private String awaiting;
    private boolean inShop;
    private boolean inKaucjusz;
    private long remindedAt;
    private long lastSeen;

    /** Every screen of the app reports itself; true only when the app was opened anew. */
    boolean isNew(String app, long now) {
        boolean same = app.equals(current) && now - lastSeen < FORGOTTEN_MS;
        lastSeen = now;
        inShop = true;
        return !same;
    }

    void reminded(String app, long now) {
        current = app;
        awaiting = app;
        remindedAt = now;
    }

    /** Home screen shown or screen turned off; returns the app awaiting the second reminder, if any. */
    String left(long now) {
        // Kaucjusz reports by itself when it is closed
        if (inKaucjusz || inShop && now - remindedAt < OPENING_MS) return null;
        current = null;
        inShop = false;
        return awaiting;
    }

    void kaucjuszOpened() {
        inKaucjusz = true;
        inShop = false;
    }

    /** Returns the app awaiting the second reminder, unless Kaucjusz gave way to a shop's app. */
    String kaucjuszClosed() {
        inKaucjusz = false;
        if (inShop) return null;
        current = null;
        return awaiting;
    }

    /** The second reminder was given or is not wanted. */
    void finished(String app) {
        if (app.equals(awaiting)) awaiting = null;
    }
}

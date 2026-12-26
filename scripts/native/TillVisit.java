package pl.kaucjusz.app;

/**
 * Tells opening a shop's app from moving around in it, as every screen reports itself.
 * Free of Android classes.
 */
final class TillVisit {

    /** Safety net for phones on which leaving the app goes unnoticed */
    private static final long FORGOTTEN_MS = 10 * 60 * 1000;

    private String remindedApp;
    private long lastSeen;

    boolean isNew(String app, long now) {
        boolean same = app.equals(remindedApp) && now - lastSeen < FORGOTTEN_MS;
        lastSeen = now;
        return !same;
    }

    void reminded(String app) {
        remindedApp = app;
    }

    /** The user went to the home screen or turned the screen off. */
    void ended() {
        remindedApp = null;
    }
}

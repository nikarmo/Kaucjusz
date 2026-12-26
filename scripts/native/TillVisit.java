package pl.kaucjusz.app;

/**
 * Tells opening a shop's app from moving around in it, as every screen reports itself.
 * Free of Android classes.
 */
final class TillVisit {

    /** Safety net for phones on which leaving the app goes unnoticed */
    private static final long FORGOTTEN_MS = 10 * 60 * 1000;

    /** The home screen may still report itself while the app is opening */
    private static final long OPENING_MS = 1000;

    private String remindedApp;
    private long remindedAt;
    private boolean vouchersSeen;
    private long lastSeen;

    boolean isNew(String app, long now) {
        boolean same = app.equals(remindedApp) && now - lastSeen < FORGOTTEN_MS;
        lastSeen = now;
        return !same;
    }

    void reminded(String app, long now) {
        remindedApp = app;
        remindedAt = now;
        vouchersSeen = false;
    }

    /** Kaucjusz was opened during the visit, so leaving needs no reminder. */
    void sawVouchers() {
        vouchersSeen = true;
    }

    /** The user went to the home screen or turned the screen off; returns the app to remind about, if any. */
    String ended(long now) {
        if (remindedApp == null || now - remindedAt < OPENING_MS) return null;
        String left = remindedApp;
        remindedApp = null;
        return vouchersSeen ? null : left;
    }
}

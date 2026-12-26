package pl.kaucjusz.app;

/** Wording of the reminder, short because some phones cut it to one narrow line. */
final class TillReminderText {

    private TillReminderText() {}

    static String title(int count, long grosze) {
        String amount = String.format(java.util.Locale.ROOT, "%d,%02d zł", grosze / 100, grosze % 100);
        if (count == 1) return "Kupon " + amount;
        int lastTwo = count % 100;
        int last = count % 10;
        boolean few = last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14);
        return count + (few ? " kupony, " : " kuponów, ") + amount;
    }

    static String bodyOnLeave(String store, int count) {
        return store + (count == 1 ? ", jeszcze nieużyty" : ", jeszcze nieużyte");
    }

    static String body(String store, int count) {
        return store + ", pokaż " + (count == 1 ? "kod" : "listę");
    }
}

package pl.kaucjusz.app;

/** Wording of the reminder; free of Android classes. */
final class TillReminderText {

    private TillReminderText() {}

    static String title(String store, int count, long grosze) {
        String amount = String.format(java.util.Locale.ROOT, "%d,%02d zł", grosze / 100, grosze % 100);
        if (count == 1) return store + ": masz kupon na " + amount;
        int lastTwo = count % 100;
        int last = count % 10;
        boolean few = last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14);
        return store + ": masz " + count + (few ? " kupony" : " kuponów") + ", razem " + amount;
    }
}

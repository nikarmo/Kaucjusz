package pl.kaucjusz.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.media.AudioAttributes;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;

/** Vibration chosen for the reminder. Android fixes it per channel, so each choice has its own. */
enum TillVibration {
    NORMAL("till", null),
    SHORT("till_short", new long[] { 0, 200 }),
    LONG("till_long", new long[] { 0, 600, 200, 600 }),
    // Without any pattern Android adds its own one when the phone is in vibration mode
    OFF("till_off", new long[] { 0, 1 });

    final String channel;
    final long[] pattern;

    TillVibration(String channel, long[] pattern) {
        this.channel = channel;
        this.pattern = pattern;
    }

    static TillVibration of(String name) {
        for (TillVibration choice : values()) {
            if (choice.name().equalsIgnoreCase(name)) return choice;
        }
        return NORMAL;
    }

    /** Leaves only the channel in use, so the phone settings show a single entry. */
    void prepareChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        for (TillVibration other : values()) {
            if (other != this) manager.deleteNotificationChannel(other.channel);
        }
        NotificationChannel created = new NotificationChannel(
            channel, "Kupony przy kasie", NotificationManager.IMPORTANCE_HIGH);
        if (pattern != null) {
            created.enableVibration(true);
            created.setVibrationPattern(pattern);
        }
        manager.createNotificationChannel(created);
    }

    /** Lets the user feel the choice; follows the phone's settings for notifications. */
    void preview(Context context) {
        Vibrator vibrator = (Vibrator) context.getSystemService(Context.VIBRATOR_SERVICE);
        if (vibrator == null || pattern == null || this == OFF) return;
        AudioAttributes notification = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION)
            .build();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            vibrator.vibrate(VibrationEffect.createWaveform(pattern, -1), notification);
        } else {
            vibrator.vibrate(pattern, -1, notification);
        }
    }
}

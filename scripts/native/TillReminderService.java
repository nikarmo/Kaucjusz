package pl.kaucjusz.app;

import android.accessibilityservice.AccessibilityService;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.SystemClock;
import android.view.accessibility.AccessibilityEvent;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Reminds about a voucher when a shop's loyalty app is opened, which people do at the till.
 * The configuration limits it to those apps and gives no access to what they show.
 */
public class TillReminderService extends AccessibilityService {

    private static final String CHANNEL = "till";
    /** Every screen of the other app reports itself, so one visit must not remind repeatedly */
    private static final long QUIET_MS = 10 * 60 * 1000;

    private final Map<String, Long> remindedAt = new HashMap<>();

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        if (event.getEventType() != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED || event.getPackageName() == null) return;
        String app = event.getPackageName().toString();
        Long last = remindedAt.get(app);
        long now = SystemClock.elapsedRealtime();
        if (last != null && now - last < QUIET_MS) return;
        try {
            if (remind(app)) remindedAt.put(app, now);
        } catch (JSONException | SecurityException e) {
            // Without readable data or the notification permission there is nothing to show
        }
    }

    @Override
    public void onInterrupt() {}

    private boolean remind(String app) throws JSONException {
        JSONArray shops = new JSONArray(TillReminderPlugin.savedShops(this));
        for (int i = 0; i < shops.length(); i++) {
            JSONObject shop = shops.getJSONObject(i);
            if (app.equals(shop.getString("app"))) return remindAbout(shop, i);
        }
        return false;
    }

    private boolean remindAbout(JSONObject shop, int index) throws JSONException {
        String today = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
        JSONArray vouchers = shop.getJSONArray("vouchers");
        int count = 0;
        long grosze = 0;
        for (int i = 0; i < vouchers.length(); i++) {
            JSONObject voucher = vouchers.getJSONObject(i);
            // The list may be days old; an empty date means no expiry
            String expires = voucher.getString("expires");
            if (!expires.isEmpty() && expires.compareTo(today) < 0) continue;
            count++;
            grosze += voucher.getLong("grosze");
        }
        NotificationManagerCompat notifications = NotificationManagerCompat.from(this);
        if (count == 0 || !notifications.areNotificationsEnabled()) return false;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL, "Kupony przy kasie", NotificationManager.IMPORTANCE_HIGH);
            ((NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE)).createNotificationChannel(channel);
        }
        String store = shop.getString("store");
        Uri target = new Uri.Builder().scheme("kaucjusz").authority("kasa").appendQueryParameter("sklep", store).build();
        Intent open = new Intent(Intent.ACTION_VIEW, target, this, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent tap = PendingIntent.getActivity(
            this, index, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);

        // Ids of the expiry reminders are small numbers
        notifications.notify(900_000 + index, new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_till_reminder)
            .setContentTitle(TillReminderText.title(store, count, grosze))
            .setContentText("Dotknij, aby pokazać przy kasie.")
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setContentIntent(tap)
            .setAutoCancel(true)
            .setTimeoutAfter(QUIET_MS)
            .build());
        return true;
    }
}

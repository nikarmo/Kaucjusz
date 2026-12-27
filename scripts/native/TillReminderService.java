package pl.kaucjusz.app;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.AccessibilityServiceInfo;
import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.accessibility.AccessibilityEvent;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import java.text.SimpleDateFormat;
import java.util.Arrays;
import java.util.Date;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Reminds about a voucher when a shop's loyalty app is opened, which people do at the till.
 * The configuration limits it to those apps and gives no access to what they show;
 * the home screen is added only to notice that the app was left.
 */
public class TillReminderService extends AccessibilityService {

    private static final long VISIBLE_MS = 10 * 60 * 1000;

    private static TillReminderService running;

    private final TillVisit visit = new TillVisit();
    private String homeApp;
    /** App left a moment ago, waiting for its second reminder */
    private String waitingApp;
    private final AlarmManager.OnAlarmListener waitOver = () -> {
        String app = waitingApp;
        waitingApp = null;
        if (app != null) remindAgain(app);
    };
    private final BroadcastReceiver screenOff = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            startWaiting(visit.left(SystemClock.elapsedRealtime()));
        }
    };

    /** Whoever has Kaucjusz open remembers about the voucher; the wait starts again after closing it. */
    static void onKaucjuszOpened() {
        if (running == null) return;
        running.visit.kaucjuszOpened();
        running.stopWaiting();
    }

    static void onKaucjuszClosed() {
        if (running != null) running.startWaiting(running.visit.kaucjuszClosed());
    }

    @Override
    public void onCreate() {
        super.onCreate();
        running = this;
        registerReceiver(screenOff, new IntentFilter(Intent.ACTION_SCREEN_OFF));
    }

    @Override
    public void onDestroy() {
        running = null;
        unregisterReceiver(screenOff);
        stopWaiting();
        super.onDestroy();
    }

    @Override
    protected void onServiceConnected() {
        ResolveInfo home = getPackageManager().resolveActivity(
            new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), PackageManager.MATCH_DEFAULT_ONLY);
        AccessibilityServiceInfo info = getServiceInfo();
        if (home == null || info == null || info.packageNames == null) return;
        homeApp = home.activityInfo.packageName;
        if (Arrays.asList(info.packageNames).contains(homeApp)) return;
        String[] apps = Arrays.copyOf(info.packageNames, info.packageNames.length + 1);
        apps[apps.length - 1] = homeApp;
        info.packageNames = apps;
        setServiceInfo(info);
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        if (event.getEventType() != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED || event.getPackageName() == null) return;
        String app = event.getPackageName().toString();
        if (app.equals(homeApp)) {
            startWaiting(visit.left(SystemClock.elapsedRealtime()));
            return;
        }
        if (app.equals(waitingApp)) stopWaiting();
        long now = SystemClock.elapsedRealtime();
        if (visit.isNew(app, now) && remind(app, false)) visit.reminded(app, now);
    }

    private void startWaiting(String app) {
        // Leaving is reported several times: by the home screen, the screen turned off and Kaucjusz
        if (app == null || app.equals(waitingApp)) return;
        if (!TillReminderPlugin.savedOnLeave(this)) {
            visit.finished(app);
            return;
        }
        long delay = TillReminderPlugin.savedLeaveDelay(this) * 1000L;
        if (delay <= 0) {
            remindAgain(app);
            return;
        }
        stopWaiting();
        waitingApp = app;
        // An alarm, as an ordinary timer stands still while the phone sleeps with the screen off
        AlarmManager alarms = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
        long at = SystemClock.elapsedRealtime() + delay;
        Handler handler = new Handler(Looper.getMainLooper());
        try {
            alarms.setExact(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, "till-leave", waitOver, handler);
        } catch (SecurityException e) {
            // Some Android versions want a separate permission for exact alarms; this one may be late
            alarms.set(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, "till-leave", waitOver, handler);
        }
    }

    /** A voucher marked as redeemed in the meantime is no longer on the saved list. */
    private void remindAgain(String app) {
        visit.finished(app);
        remind(app, true);
    }

    private void stopWaiting() {
        waitingApp = null;
        ((AlarmManager) getSystemService(Context.ALARM_SERVICE)).cancel(waitOver);
    }

    @Override
    public void onInterrupt() {}

    private boolean remind(String app, boolean leaving) {
        try {
            JSONArray shops = new JSONArray(TillReminderPlugin.savedShops(this));
            for (int i = 0; i < shops.length(); i++) {
                JSONObject shop = shops.getJSONObject(i);
                if (app.equals(shop.getString("app"))) return remindAbout(shop, i, leaving);
            }
        } catch (JSONException | SecurityException e) {
            // Without readable data or the notification permission there is nothing to show
        }
        return false;
    }

    private boolean remindAbout(JSONObject shop, int index, boolean leaving) throws JSONException {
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

        TillVibration vibration = TillReminderPlugin.savedVibration(this);
        vibration.prepareChannel(this);
        String store = shop.getString("store");
        Uri target = new Uri.Builder().scheme("kaucjusz").authority("kasa").appendQueryParameter("sklep", store).build();
        Intent open = new Intent(Intent.ACTION_VIEW, target, this, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent tap = PendingIntent.getActivity(
            this, index, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);

        // Ids of the expiry reminders are small numbers
        notifications.notify(900_000 + index, new NotificationCompat.Builder(this, vibration.channel)
            .setSmallIcon(R.drawable.ic_till_reminder)
            .setContentTitle(TillReminderText.title(count, grosze))
            .setContentText(leaving ? TillReminderText.bodyOnLeave(store, count) : TillReminderText.body(store, count))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setVibrate(vibration.pattern)
            .setContentIntent(tap)
            .setAutoCancel(true)
            .setTimeoutAfter(VISIBLE_MS)
            .build());
        return true;
    }
}

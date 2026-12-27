package pl.kaucjusz.app;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONException;

/** Gives TillReminderService its data and leads the user to the system switch. */
@CapacitorPlugin(name = "TillReminder")
public class TillReminderPlugin extends Plugin {

    private static final String PREFS = "till_reminder";
    private static final String SHOPS = "shops";
    private static final String VIBRATION = "vibration";
    private static final String ON_LEAVE = "onLeave";
    private static final String LEAVE_DELAY = "leaveDelay";

    static String savedShops(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(SHOPS, "[]");
    }

    static TillVibration savedVibration(Context context) {
        return TillVibration.of(context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(VIBRATION, null));
    }

    static boolean savedOnLeave(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(ON_LEAVE, false);
    }

    @Override
    protected void handleOnStart() {
        super.handleOnStart();
        TillReminderService.onKaucjuszOpened();
    }

    @Override
    protected void handleOnStop() {
        super.handleOnStop();
        TillReminderService.onKaucjuszClosed();
    }

    /** Seconds */
    static int savedLeaveDelay(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getInt(LEAVE_DELAY, 0);
    }

    /** { vibration, onLeave, leaveDelay, shops: [{ app, store, vouchers: [{ grosze, expires }] }] }; an empty list means turned off. */
    @PluginMethod
    public void sync(PluginCall call) {
        JSArray shops = call.getArray(SHOPS, new JSArray());
        getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString(SHOPS, shops.toString())
            .putString(VIBRATION, call.getString(VIBRATION))
            .putBoolean(ON_LEAVE, Boolean.TRUE.equals(call.getBoolean(ON_LEAVE, false)))
            .putInt(LEAVE_DELAY, call.getInt(LEAVE_DELAY, 0))
            .apply();
        call.resolve();
    }

    /** { vibration } */
    @PluginMethod
    public void previewVibration(PluginCall call) {
        TillVibration.of(call.getString(VIBRATION)).preview(getContext());
        call.resolve();
    }

    /** { apps: string[] } -> { allowed: boolean, installed: string[], samsung: boolean } */
    @PluginMethod
    public void status(PluginCall call) {
        JSArray installed = new JSArray();
        JSArray apps = call.getArray("apps", new JSArray());
        for (int i = 0; i < apps.length(); i++) {
            try {
                String app = apps.getString(i);
                getContext().getPackageManager().getPackageInfo(app, 0);
                installed.put(app);
            } catch (PackageManager.NameNotFoundException | JSONException e) {
                // Not on this phone
            }
        }
        call.resolve(new JSObject()
            .put("allowed", isAllowed())
            .put("installed", installed)
            .put("samsung", "samsung".equalsIgnoreCase(Build.MANUFACTURER)));
    }

    @PluginMethod
    public void openAccessibilitySettings(PluginCall call) {
        getActivity().startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS));
        call.resolve();
    }

    /** Holds "Allow restricted settings", which Android requires for apps from outside a store. */
    @PluginMethod
    public void openAppInfo(PluginCall call) {
        Uri app = Uri.parse("package:" + getContext().getPackageName());
        getActivity().startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app));
        call.resolve();
    }

    private boolean isAllowed() {
        String enabled = Settings.Secure.getString(
            getContext().getContentResolver(), Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
        if (enabled == null) return false;
        ComponentName service = new ComponentName(getContext(), TillReminderService.class);
        for (String name : enabled.split(":")) {
            if (service.equals(ComponentName.unflattenFromString(name))) return true;
        }
        return false;
    }
}

package pub.ditto.app;

import android.app.ForegroundServiceStartNotAllowedException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.util.Log;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONException;

import java.util.ArrayList;
import java.util.List;

/**
 * Capacitor plugin that makes the app a napp push host: the JS layer hands it
 * the same subscriptions Tenna and the nostr-push service take, and it keeps
 * them watched while Ditto is closed.
 *
 * Supports two notification styles:
 * - "push" (default): no foreground service, relies on push notifications
 * - "persistent": starts NotificationRelayService as a foreground service
 *   that holds live WebSocket subscriptions for instant notifications
 *
 * Also carries share intents from {@link MainActivity} to the JS layer as
 * structured data (the {@code "share"} event), so navigation is driven by
 * React Router rather than by building a JavaScript string on the native side.
 */
@CapacitorPlugin(name = "DittoNotification")
public class DittoNotificationPlugin extends Plugin {

    private static final String TAG = "DittoNotificationPlugin";
    private static final String PREFS_NAME = "ditto_notification_config";

    /**
     * Live plugin instance, set once the bridge loads the plugin. Shares that
     * arrive before the WebView/bridge is ready (cold start) are stashed in
     * {@link #pendingShares} and flushed here.
     */
    private static DittoNotificationPlugin instance;

    /** Shares emitted before the plugin instance existed, awaiting a flush. */
    private static final List<String[]> pendingShares = new ArrayList<>();

    @Override
    public void load() {
        super.load();
        instance = this;
        flushPendingShares();
    }

    @Override
    protected void handleOnDestroy() {
        super.handleOnDestroy();
        if (instance == this) {
            instance = null;
        }
    }

    /**
     * Forward a share into the JS layer as structured data.
     *
     * Called from {@link MainActivity#handleSendIntent}. The {@code mode} and
     * {@code text} cross the Capacitor bridge as a JSON object — never
     * concatenated into a code string — so there is no {@code evaluateJavascript}
     * sink to escape. The event is retained until a listener consumes it, which
     * covers the cold-start race where the intent arrives before the JS layer
     * has mounted its listener.
     */
    static void emitShare(String mode, String text) {
        synchronized (pendingShares) {
            pendingShares.add(new String[]{ mode, text });
        }
        if (instance != null) {
            instance.flushPendingShares();
        }
    }

    private void flushPendingShares() {
        List<String[]> toSend;
        synchronized (pendingShares) {
            if (pendingShares.isEmpty()) return;
            toSend = new ArrayList<>(pendingShares);
            pendingShares.clear();
        }
        for (String[] share : toSend) {
            JSObject data = new JSObject();
            data.put("mode", share[0]);
            data.put("text", share[1]);
            notifyListeners("share", data, true);
        }
    }

    /**
     * Replace the watched subscriptions — napp's {@code NappSubscription[]},
     * built by the JS layer ({@code src/lib/push/subscriptions.ts}) exactly as
     * it is for Tenna and the nostr-push service. An empty list stops watching.
     *
     * Also carries what the renderer needs beside the filters: the user (whose
     * own events are never shown), the follow set (the "only from people I
     * follow" re-check, and the spam detectors' trust exemption), the mute
     * list, the user's zapper pubkeys (the only signers whose zap receipts are
     * shown, see {@link ZapReceiptGate}), and the delivery style.
     */
    @PluginMethod
    public void setSubscriptions(PluginCall call) {
        String userPubkey = call.getString("userPubkey");
        String notificationStyle = call.getString("notificationStyle", "push");
        boolean onlyFollowing = Boolean.TRUE.equals(call.getBoolean("onlyFollowing", false));

        JSObject mutes = call.getObject("mutes");
        JSONArray subscriptions = null;
        JSONArray follows = null;
        JSONArray zappers = null;
        try {
            subscriptions = call.getArray("subscriptions");
            follows = call.getArray("follows");
            zappers = call.getArray("zappers");
        } catch (Exception e) {
            Log.w(TAG, "Failed to read subscriptions", e);
        }

        SharedPreferences prefs = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        boolean hasConfig = userPubkey != null && subscriptions != null && subscriptions.length() > 0;

        if (hasConfig) {
            prefs.edit()
                    .clear() // drops the pre-subscriptions keys (relayUrls, enabledKinds, authors)
                    .putString("userPubkey", userPubkey)
                    .putString("subscriptions", subscriptions.toString())
                    .putString("follows", follows != null ? follows.toString() : "[]")
                    .putString("zappers", zappers != null ? zappers.toString() : "[]")
                    .putBoolean("onlyFollowing", onlyFollowing)
                    .putString("mutes", mutes != null ? mutes.toString() : null)
                    .putString("notificationStyle", notificationStyle)
                    .apply();
            Log.d(TAG, "Subscriptions set: pubkey=" + userPubkey.substring(0, 8) + "..., style=" + notificationStyle
                    + ", subscriptions=" + subscriptions.length());
        } else {
            // Nothing to watch: push switched off, or the user logged out.
            prefs.edit().clear().apply();
            Log.d(TAG, "Subscriptions cleared");
        }

        // Start or stop the foreground service based on style
        manageService(notificationStyle, hasConfig);

        call.resolve();
    }

    /** The subscriptions as stored. */
    @PluginMethod
    public void getSubscriptions(PluginCall call) {
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        JSArray subscriptions;
        try {
            subscriptions = new JSArray(prefs.getString("subscriptions", "[]"));
        } catch (JSONException e) {
            subscriptions = new JSArray();
        }
        JSObject ret = new JSObject();
        ret.put("subscriptions", subscriptions);
        call.resolve(ret);
    }

    /**
     * Check whether the app is exempt from battery optimizations (Doze).
     *
     * Battery optimization can cut the background relay connection that
     * drives "persistent" mode, and on Android 15+ an exemption is also what
     * permits restarting the foreground service from the boot-retry alarm.
     * The settings UI uses this to decide whether to show the exemption
     * prompt.
     */
    @PluginMethod
    public void isIgnoringBatteryOptimizations(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("ignoring", ignoringBatteryOptimizations());
        call.resolve(ret);
    }

    /**
     * Show the system dialog asking the user to exempt Ditto from battery
     * optimizations (one tap: "Allow"). Falls back to the battery
     * optimization settings list on OEM builds that don't handle the direct
     * request intent.
     *
     * Launched for a result so the plugin call only resolves once the dialog
     * (or settings screen) closes, carrying the fresh exemption state — the
     * dialog overlays the WebView without hiding it, so the JS layer gets no
     * visibilitychange event to re-check on.
     */
    @PluginMethod
    public void requestIgnoreBatteryOptimizations(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
            intent.setData(Uri.parse("package:" + getContext().getPackageName()));
            startActivityForResult(call, intent, "batteryOptimizationResult");
        } catch (Exception e) {
            Log.w(TAG, "Direct battery optimization request failed, opening settings list", e);
            try {
                Intent fallback = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                startActivityForResult(call, fallback, "batteryOptimizationResult");
            } catch (Exception e2) {
                call.reject("Unable to open battery optimization settings", e2);
            }
        }
    }

    /**
     * The user closed the exemption dialog (or returned from the settings
     * list). Resolve with the current exemption state so the UI can update
     * immediately.
     */
    @ActivityCallback
    private void batteryOptimizationResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject ret = new JSObject();
        ret.put("ignoring", ignoringBatteryOptimizations());
        call.resolve(ret);
    }

    private boolean ignoringBatteryOptimizations() {
        PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
        return pm != null && pm.isIgnoringBatteryOptimizations(getContext().getPackageName());
    }

    /**
     * Start the foreground service when style is "persistent" and config is valid.
     * Stop it otherwise.
     */
    private void manageService(String style, boolean hasConfig) {
        Context ctx = getContext();
        Intent serviceIntent = new Intent(ctx, NotificationRelayService.class);

        if ("persistent".equals(style) && hasConfig) {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    ctx.startForegroundService(serviceIntent);
                } else {
                    ctx.startService(serviceIntent);
                }
                Log.d(TAG, "Started NotificationRelayService (persistent mode)");
            } catch (Exception e) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
                        && e instanceof ForegroundServiceStartNotAllowedException) {
                    Log.w(TAG, "Could not start foreground service: " + e.getMessage());
                } else {
                    Log.w(TAG, "Failed to start service", e);
                }
            }
        } else {
            ctx.stopService(serviceIntent);
            Log.d(TAG, "Stopped NotificationRelayService (push mode or no config)");
        }
    }
}

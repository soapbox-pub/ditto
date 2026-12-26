package pub.ditto.app;

import android.app.ForegroundServiceStartNotAllowedException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;

import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.RouteProcessorInstaller;

public class MainActivity extends BridgeActivity {

    private static final String PREFS_NAME = "ditto_notification_config";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Register native plugins before super.onCreate.
        registerPlugin(DittoNotificationPlugin.class);
        registerPlugin(DittoDownloadPlugin.class);

        super.onCreate(savedInstanceState);

        // Replace Capacitor's chrome client with one that honours HTML
        // fullscreen (video players, embeds). Must happen in onCreate: the
        // client registers activity-result launchers, which can't be
        // registered once the activity has started.
        getBridge().getWebView().setWebChromeClient(new FullscreenChromeClient(getBridge()));

        // The Android WebView draws its own native overlay scrollbar on the
        // document scroller, independent of the page's CSS (which already hides
        // all web scrollbars). Disable it at the View level so long feeds don't
        // show a scrollbar.
        getBridge().getWebView().setVerticalScrollBarEnabled(false);
        getBridge().getWebView().setHorizontalScrollBarEnabled(false);

        // Capacitor's SystemBars plugin pads the DecorView by the keyboard
        // height but still passes the IME inset down the view tree. On
        // Android 11-14 (no enforced edge-to-edge) the platform folds that IME
        // inset into the legacy system-window insets, so the fitsSystemWindows
        // layout under the DecorView pads for the keyboard a second time,
        // leaving a keyboard-height blank band above the keyboard. The
        // DecorView has already made room, so nothing below it should see the
        // IME inset.
        View decorChild = ((ViewGroup) getWindow().getDecorView()).getChildAt(0);
        if (decorChild != null) {
            ViewCompat.setOnApplyWindowInsetsListener(decorChild, (v, insets) -> {
                WindowInsetsCompat withoutIme = new WindowInsetsCompat.Builder(insets)
                    .setInsets(WindowInsetsCompat.Type.ime(), Insets.NONE)
                    .build();
                return ViewCompat.onApplyWindowInsets(v, withoutIme);
            });
        }

        // Route SPA paths (e.g. /alex@gleasonator.com) back to index.html. Without
        // this, Capacitor treats any path with a dotted final segment as a static
        // file request and the WebView fails with net::ERR_INVALID_RESPONSE instead
        // of letting React Router render the page.
        RouteProcessorInstaller.install(getBridge(), new SpaRouteProcessor(this));

        // Only start the foreground service if the user has opted into
        // "persistent" notification style. Default is "push" (no service).
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String style = prefs.getString("notificationStyle", "push");

        if ("persistent".equals(style)) {
            try {
                Intent serviceIntent = new Intent(this, NotificationRelayService.class);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    startForegroundService(serviceIntent);
                } else {
                    startService(serviceIntent);
                }
            } catch (Exception e) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
                        && e instanceof ForegroundServiceStartNotAllowedException) {
                    Log.w("MainActivity", "Could not start NotificationRelayService: " + e.getMessage());
                } else {
                    throw e;
                }
            }
        }

        // Handle content shared from another app's Share button.
        // Notification taps are ACTION_VIEW intents with a ditto.pub data URI;
        // those are handled by Capacitor's App plugin (appUrlOpen) and routed
        // by DeepLinkHandler.tsx, so no native handler is needed for them.
        handleSendIntent(getIntent());
    }

    @Override
    public void onResume() {
        super.onResume();
        // Coming forward re-arms any relay the notification service gave up on.
        NotificationRelayService.onAppForegrounded();
    }

    /**
     * Launching a Nostr signer app must never crash Ditto. The signer plugin
     * doesn't catch a failed launch (the app was uninstalled or disabled, or
     * the request is too big for an Intent), and Capacitor rethrows it as a
     * fatal error. Ditto asks the signer to decrypt settings at startup, so
     * that crashed every launch. Report it as a cancelled request instead,
     * which the plugin rejects. Other launches still throw: their callers
     * have their own fallbacks.
     */
    @Override
    @SuppressWarnings("deprecation")
    public void startActivityForResult(Intent intent, int requestCode, Bundle options) {
        try {
            super.startActivityForResult(intent, requestCode, options);
        } catch (RuntimeException e) {
            if (intent == null || !"nostrsigner".equals(intent.getScheme())) throw e;
            Log.w("MainActivity", "Could not open signer app " + intent.getPackage(), e);
            // Posted: the result must arrive after the launch call returns.
            getWindow().getDecorView().post(() -> onActivityResult(requestCode, RESULT_CANCELED, null));
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        // Handle a share that arrives while the app is already running
        handleSendIntent(intent);
    }

    /**
     * Handle content shared into Ditto from another app's Share button.
     *
     * Two share targets are registered as activity-aliases in the manifest:
     *   - {@code .ShareViewAlias}  → "View in Ditto"  → mode "view"
     *   - {@code .SharePostAlias}  → "Post on Ditto"  → mode "post"
     *
     * The mode and the raw shared text are handed to the JS layer as
     * structured data via {@link DittoNotificationPlugin#emitShare} — never
     * concatenated into a navigation string — and the web app's /share route
     * extracts a URL (view) or prefills the composer (post). Passing the text
     * as a JSON value across the bridge means there is no {@code evaluateJavascript}
     * sink for a hostile share payload to break out of.
     */
    private void handleSendIntent(Intent intent) {
        if (intent == null) return;
        if (!Intent.ACTION_SEND.equals(intent.getAction())) return;

        String text = intent.getStringExtra(Intent.EXTRA_TEXT);
        if (text == null || text.isEmpty()) return;

        // Determine which share entry the user tapped from the launched component.
        String mode = "post";
        if (intent.getComponent() != null) {
            String cls = intent.getComponent().getClassName();
            if (cls != null && cls.endsWith("ShareViewAlias")) {
                mode = "view";
            }
        }

        DittoNotificationPlugin.emitShare(mode, text);
    }
}

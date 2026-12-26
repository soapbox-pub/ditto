package pub.ditto.app;

import android.app.ForegroundServiceStartNotAllowedException;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.SystemClock;
import android.os.HandlerThread;
import android.util.Log;

import androidx.core.app.NotificationCompat;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.net.ConnectException;
import java.net.UnknownHostException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.TimeUnit;

import javax.net.ssl.SSLHandshakeException;
import javax.net.ssl.SSLPeerUnverifiedException;

import pub.ditto.app.relayfleet.Keepalive;
import pub.ditto.app.relayfleet.NetworkSettle;

import okhttp3.HttpUrl;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;

/**
 * Foreground service that holds persistent WebSocket subscriptions to the
 * user's relays and turns incoming Nostr events into rich Android
 * notifications in real time.
 *
 * Architecture (modeled on Armada's NotificationRelayService):
 * - The filters are napp subscriptions handed over by the JS layer through
 *   {@link DittoNotificationPlugin#setSubscriptions} — the same ones Tenna and
 *   the nostr-push service watch. One always-open WebSocket per relay any
 *   subscription names, each with one live REQ carrying every filter aimed at
 *   that relay (plus {@code since}). Events arrive the moment a relay accepts
 *   them — no polling latency.
 * - A keepalive on one shared clock (see {@link Keepalive}) keeps sockets
 *   alive through NATs and detects silent drops, probing each relay inside
 *   the idle timeout it was seen to apply; failures reconnect with
 *   exponential backoff (1s → 5 min cap). A
 *   circuit breaker quarantines a relay after three failures in a row, over
 *   at least ten minutes, that retrying can't fix (DNS, refused/TLS, HTTP
 *   error, auth wall) until the network returns, the config changes, or the
 *   app comes forward.
 * - A network callback reconnects when connectivity returns, once the
 *   network has been quiet for {@link NetworkSettle#SETTLE_MS} (a burst of
 *   changes at the edge of Wi-Fi costs one reconnect, not one per change)
 *   and the default network has validated (or a grace period has passed).
 * - Config changes (login/logout/relay or preference changes) reach the
 *   service via a SharedPreferences listener. Open sockets are kept and
 *   re-REQ'd only if their filters changed; an account switch starts over.
 * - Rich text needs context: the referenced event (for "reacted to your
 *   post: …" snippets and ownership checks) and the author's kind-0 profile
 *   (for the sender's name + avatar). Both resolve through one-shot REQs
 *   broadcast across all open relay sockets, with in-memory caches and
 *   in-flight de-duplication, capped by a 4s timeout so a notification is
 *   never blocked on a slow relay.
 * - Backfill after (re)connect is buffered until EOSE: small batches show
 *   individual rich notifications, large ones collapse into one summary.
 * - All of that state is confined to one dedicated thread, not the main one
 *   (see {@code handler}).
 *
 * Android 15+ limits dataSync foreground services to ~6h/day in the
 * background. onTimeout() stops the service cleanly (avoiding the ANR) and
 * schedules a retry via BootReceiver; opening the app also restarts it.
 */
public class NotificationRelayService extends Service {

    private static final String TAG = "NotificationRelaySvc";
    // _v2 is IMPORTANCE_MIN (no status bar icon), which users are less likely
    // to switch off and so break the service. Channel settings are fixed once
    // created, so the new id is what applies it — and re-enables the channel
    // on installs that had turned the old one off. Ported from Armada.
    private static final String CHANNEL_ID = "ditto_background_service_v2";
    private static final String CHANNEL_ID_LEGACY = "ditto_background_service";
    private static final int NOTIFICATION_ID = 1;
    private static final String PREFS_NAME = "ditto_notification_config";

    // Reconnect backoff bounds for relay connection failures.
    private static final long INITIAL_BACKOFF_MS = 1_000;
    private static final long MAX_BACKOFF_MS = 5 * 60 * 1_000;

    // A connection must survive this long before a subsequent failure resets
    // the backoff. Resetting in onOpen instead (the old behavior) meant a
    // relay that accepts the handshake but drops the socket right after
    // (auth-walled, overloaded, misbehaving proxy) reconnected every 1s
    // forever — a battery-melting hot loop while the phone sleeps.
    private static final long STABLE_CONNECTION_MS = 60_000;

    // A relay is quarantined only after this many permanent-looking failures
    // in a row (see classifyFailure) that have also kept failing for at least
    // QUARANTINE_AFTER_MS. The count alone isn't enough: with the backoff
    // starting at 1s, three strikes land within ~7s, so a relay refusing
    // connections through a restart would be written off until the app next
    // came forward. Ten minutes of failing is several retries at the growing
    // backoff, well past any restart.
    private static final int PERMANENT_FAILURE_THRESHOLD = 3;
    private static final long QUARANTINE_AFTER_MS = 10 * 60 * 1_000;

    // The keepalive probe (see Keepalive): a REQ no event can match, which the
    // relay answers with EOSE. One fixed sub id, so a repeat replaces it.
    static final String KEEPALIVE_SUB = "dk-keepalive";
    static final String KEEPALIVE_PROBE = "[\"REQ\",\"" + KEEPALIVE_SUB
            + "\",{\"ids\":[\"0000000000000000000000000000000000000000000000000000000000000000\"],\"limit\":1}]";
    private static final String KEEPALIVE_CLOSE = "[\"CLOSE\",\"" + KEEPALIVE_SUB + "\"]";
    // Persisted per-relay quiet limits (see Keepalive.learn), or every launch
    // re-learns each relay's idle timeout by being dropped once.
    private static final String KEEPALIVE_PREFS = "ditto_keepalive";
    // A socket that ends this soon after a network change was dropped by the
    // change, not by its relay's idle timeout.
    private static final long NETWORK_DROP_GRACE_MS = 60_000;

    // Referenced-event / profile lookups resolve with whatever arrived once
    // this timeout expires, so a slow relay can't hold a notification hostage.
    private static final long LOOKUP_TIMEOUT_MS = 4_000;

    // Backfill batches larger than this collapse into one summary notification.
    private static final int MAX_INDIVIDUAL_NOTIFICATIONS = 5;

    // Cap on backfill: newest N events when the service was offline for a while.
    private static final int BACKFILL_LIMIT = 50;

    // Memory caps for the long-lived dedupe/cache sets — the service can run
    // for days. When exceeded they reset; the persisted last-seen timestamp
    // still prevents old events from re-notifying.
    private static final int MAX_NOTIFIED_IDS = 2_000;
    private static final int MAX_CACHED_EVENTS = 500;

    // Rolling window of recent events fed to the flood detector. Big enough to
    // hold a burst's worth of copies (ECHO needs 3+, DENSITY 4+) so a live
    // singleton is judged against the crowd it arrived with, small enough that
    // the O(n) shape/merge pass stays cheap on every event.
    private static final int FLOOD_WINDOW = 300;

    // Live events arrive one at a time, so a crowd-based detector can only
    // confirm a flood retrospectively — by which point the burst's leading edge
    // (the first SWARM_MIN_AUTHORS-1 events, before the crowd is visible) has
    // already fired, and a native notification can't be un-fired. So candidate
    // events from senders the reader does NOT follow are held this long before
    // firing; as the rest of the burst arrives the buffer is re-checked (and
    // again at flush), so the whole wall folds before any of it alerts. Followed
    // senders skip the hold and fire instantly — they're trust-exempt anyway. A
    // backfill batch (reconnect) already arrives as a crowd, so it skips the
    // hold; iOS polls a batch and has no leading edge, so this is Android-only.
    private static final long STASIS_MS = 12_000;

    // The running service, for the app-foreground edge (see onAppForegrounded).
    private static volatile NotificationRelayService instance;

    private OkHttpClient httpClient;
    private NostrPoller poller;

    /**
     * The thread all of the service's state is confined to, and deliberately
     * not the main one.
     *
     * The service shares a process with the Activity and the WebView, so a
     * main-looper handler made every relay frame UI-thread work: a JSON parse
     * per frame (one per relay for every event), the flood detectors' pass over
     * {@link #FLOOD_WINDOW} events, and notification building. A backfill burst
     * on resume landed exactly when the user was looking at the app.
     *
     * The single-threaded model is unchanged. Socket and HTTP callbacks already
     * hop here with {@code handler.post}; the lifecycle callbacks, which the
     * framework delivers on the main thread, post too. Ported from Armada.
     */
    private final HandlerThread handlerThread = startHandlerThread();
    private final Handler handler = new Handler(handlerThread.getLooper());

    private static HandlerThread startHandlerThread() {
        HandlerThread thread = new HandlerThread("DittoNotifSvc");
        thread.start();
        return thread;
    }

    private final List<RelayConnection> connections = new ArrayList<>();

    // Frames posted to the handler and not yet handled (profiling builds only).
    private final java.util.concurrent.atomic.AtomicInteger pendingFrames =
            new java.util.concurrent.atomic.AtomicInteger();

    // Config (from SharedPreferences, written by DittoNotificationPlugin).
    private String userPubkey;
    // Relay URL → the filters to REQ there, from every subscription naming it.
    private final Map<String, List<JSONObject>> relayFilters = new java.util.LinkedHashMap<>();
    // Full follow set — the flood detector's trust exemption (a followed
    // author's copy of a pitch is never folded), and the "only from people I
    // follow" re-check for when the filters had to go without `authors`.
    private final Set<String> follows = new HashSet<>();
    private boolean onlyFollowing = false;
    // The user's lightning providers' zapper pubkeys: the only signers whose
    // kind 9735 receipts become notifications (ZapReceiptGate).
    private final Set<String> zappers = new HashSet<>();
    // The user's mute list: notifications the in-app list would hide are never shown.
    private MuteFilter mutes = MuteFilter.EMPTY;

    // Event ids already notified — dedupes across relays and reconnects.
    // Insertion-ordered so that at the cap the OLDEST ids are evicted one at a
    // time (rememberBoundedId), rather than the whole set being flushed — a
    // wholesale clear briefly reopens the door to re-notifying anything still
    // inside the `since` window whose id was just dropped.
    private final LinkedHashSet<String> notifiedIds = new LinkedHashSet<>();

    // Rolling window of recent events (any kind, pre-notification) so the
    // crowd-based flood detectors can see a burst even though live events
    // arrive one at a time. Raw events are kept so both detectors can read the
    // fields they need (reply flood reads content; mention swarm reads
    // created_at + p tags). Newest-appended; capped at FLOOD_WINDOW.
    private final java.util.ArrayDeque<JSONObject> recentEvents = new java.util.ArrayDeque<>();

    // Live candidate events from non-followed senders, held for STASIS_MS so the
    // crowd forms before any of them fires (see STASIS_MS). Flushed as one batch
    // through processBatch on a fixed cadence: the timer is armed by the FIRST
    // held event and NOT reset by later ones, so an unbroken stream still flushes
    // (and folds) instead of deferring forever, and any held event alerts within
    // STASIS_MS of arriving.
    private final List<JSONObject> stasisBuffer = new ArrayList<>();
    // Ids currently staged in stasisBuffer → the relays that delivered them. A
    // duplicate cross-relay delivery is dropped before it splits one burst
    // across two flush windows, but its relay is remembered so that relay's
    // cursor moves past the event when it flushes.
    private final Map<String, List<String>> stasisHeldBy = new HashMap<>();

    // Per relay, the newest created_at (unix seconds) that relay has delivered
    // and the service has handled; its main REQ asks for events after it.
    // Persisted per account in RELAY_CURSOR_PREFS. One shared cursor let relay
    // A's events move it past what relay B had and hadn't sent yet, so B's
    // reconnect skipped them. Handler thread.
    private final Map<String, Long> relayCursors = new HashMap<>();
    private static final String RELAY_CURSOR_PREFS = "ditto_relay_cursors";
    private boolean stasisScheduled = false;
    private final Runnable flushStasisRunnable = this::flushStasis;

    // Referenced-event cache: id → event (the user's own posts, typically).
    private final Map<String, JSONObject> eventCache = new HashMap<>();
    private final List<EventLookup> pendingEventLookups = new ArrayList<>();

    // Profile cache: pubkey → parsed kind-0. `pendingProfiles` coalesces
    // concurrent lookups for the same author; `bestProfile` keeps the newest
    // kind-0 seen across relays while a lookup is in flight.
    private final Map<String, Profile> profileCache = new HashMap<>();
    private final Map<String, List<ProfileCallback>> pendingProfiles = new HashMap<>();
    private final Map<String, Profile> bestProfile = new HashMap<>();

    private ConnectivityManager.NetworkCallback networkCallback;
    // When the network last changed (elapsedRealtime, handler thread). Connects
    // wait for NetworkSettle.SETTLE_MS of quiet after it, so a burst of changes
    // costs one reconnect per relay instead of one per change.
    private long lastNetworkChangeAt = 0;
    // Registration replays onAvailable for networks already up; only one after
    // a loss is a change.
    private boolean sawNetworkLoss = false;
    // When the default network was first seen unvalidated (elapsedRealtime), 0
    // while it is validated.
    private long unvalidatedSince = 0;

    // Minimum spacing between connectivity-driven re-arms of a quarantined
    // relay. A flapping network fires an edge every few seconds, and each
    // re-arm is another round of doomed handshakes; an edge inside the spacing
    // defers the re-arm to its end rather than dropping it. Ported from Armada.
    private static final long CONNECTIVITY_REARM_SPACING_MS = 2 * 60 * 1_000;
    private SharedPreferences.OnSharedPreferenceChangeListener configListener;
    private final Runnable reloadConfigRunnable = this::loadConfigAndReconnect;

    // Per relay, how long its sockets may stay quiet before a probe. Outlives
    // the connection objects a config change rebuilds. Handler thread.
    private final Map<String, Long> quietLimitByUrl = new HashMap<>();
    private boolean quietLimitsLoaded = false;

    private long quietLimitFor(String relayUrl) {
        if (!quietLimitsLoaded) {
            quietLimitsLoaded = true;
            for (Map.Entry<String, ?> e : getSharedPreferences(KEEPALIVE_PREFS, Context.MODE_PRIVATE).getAll().entrySet()) {
                if (e.getValue() instanceof Long) {
                    quietLimitByUrl.put(e.getKey(), Math.max(Keepalive.MIN_QUIET_MS, (Long) e.getValue()));
                }
            }
        }
        Long limit = quietLimitByUrl.get(relayUrl);
        return limit != null ? limit : Keepalive.DEFAULT_QUIET_MS;
    }

    // After a tick's probes had time to answer: a silent socket is dead.
    private final Runnable keepaliveCheck = () -> {
        long now = SystemClock.elapsedRealtime();
        for (RelayConnection rc : connections) rc.checkProbe(now);
    };

    // The shared keepalive clock: every socket is judged on the same tick, so
    // the probes that go out leave together, and a tick with nothing due
    // sends nothing.
    private final Runnable keepaliveTick = new Runnable() {
        @Override
        public void run() {
            long now = SystemClock.elapsedRealtime();
            boolean probed = false;
            for (RelayConnection rc : connections) probed |= rc.keepalive(now);
            if (probed) {
                handler.removeCallbacks(keepaliveCheck);
                handler.postDelayed(keepaliveCheck, Keepalive.PROBE_TIMEOUT_MS);
            }
            handler.postDelayed(this, Keepalive.TICK_MS);
        }
    };

    // ── Small types ───────────────────────────────────────────────────────────

    private static final class Profile {
        final String name;    // display_name > name, possibly null
        final String picture; // possibly null
        final String text;    // what profile word mutes match against
        final long ts;        // created_at, newest wins across relays

        Profile(String name, String picture, String text, long ts) {
            this.name = name;
            this.picture = picture;
            this.text = text;
            this.ts = ts;
        }
    }

    private interface ProfileCallback {
        /** Always invoked on the handler thread; profile may be null. */
        void onProfile(Profile profile);
    }

    /** One in-flight batch lookup of referenced events by id. */
    private static final class EventLookup {
        final Set<String> waiting;
        final Runnable done;
        boolean completed = false;

        EventLookup(Set<String> waiting, Runnable done) {
            this.waiting = waiting;
            this.done = done;
        }
    }

    // ── Lifecycle ─────────────────────────────────────────────────────────────

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannel();

        // Android 15+ enforces time limits on dataSync foreground services. If
        // the budget is already exhausted when we try to startForeground(),
        // the system throws and we stop gracefully; opening the app resets the
        // budget and restarts the service.
        try {
            startForeground(NOTIFICATION_ID, buildForegroundNotification());
        } catch (Exception e) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
                    && e instanceof ForegroundServiceStartNotAllowedException) {
                Log.w(TAG, "Foreground service start not allowed (time limit exhausted), stopping.");
                stopSelf();
                return;
            }
            throw e; // re-throw unexpected exceptions
        }

        httpClient = new OkHttpClient.Builder()
                .connectTimeout(10, TimeUnit.SECONDS)
                // No per-socket pings: each runs its own timer, waking the
                // radio once per relay per interval. The service keeps sockets
                // alive on one shared clock instead (keepaliveTick).
                .pingInterval(0, TimeUnit.SECONDS)
                .build();
        handler.postDelayed(keepaliveTick, Keepalive.TICK_MS);

        poller = new NostrPoller(this, handler);

        registerNetworkCallback();
        registerConfigListener();
        instance = this;
    }

    /**
     * The app came to the foreground: give every quarantined relay one fresh
     * look. Called from {@link MainActivity#onResume}; only the transition
     * re-arms, so quarantine still holds for as long as the app stays away.
     */
    static void onAppForegrounded() {
        NotificationRelayService svc = instance;
        if (svc == null) return;
        svc.handler.post(() -> {
            for (RelayConnection rc : svc.connections) {
                if (rc.quarantined) rc.onFleetEdge(false);
            }
        });
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        // onCreate gave up (dataSync budget exhausted) and already called
        // stopSelf, but onStartCommand still runs. Connecting here would
        // dereference the never-built httpClient and crash; a sticky restart
        // would then crash again on every retry.
        if (httpClient == null) {
            stopSelf();
            return START_NOT_STICKY;
        }
        handler.post(this::loadConfigAndReconnect);
        return START_STICKY;
    }

    /**
     * Android 15+ calls this when the dataSync foreground-service time budget
     * runs out. We must stop promptly or the system crashes the process with
     * ForegroundServiceDidNotStopInTimeException. Schedule a retry through
     * BootReceiver — it succeeds once the budget resets (the user opens the
     * app) when the app is exempt from battery optimizations.
     */
    @Override
    public void onTimeout(int startId, int fgsType) {
        handleTimeout();
    }

    /**
     * The API 34 form. The system never calls it for dataSync (only the
     * two-argument one above, on Android 15+); overriding only this one is
     * what let the budget timeout crash the app.
     */
    @Override
    public void onTimeout(int startId) {
        handleTimeout();
    }

    private void handleTimeout() {
        Log.w(TAG, "dataSync time budget exhausted; stopping and scheduling retry");
        BootReceiver.scheduleRetry(this, 15 * 60 * 1_000);
        stopSelf();
    }

    @Override
    public void onDestroy() {
        super.onDestroy();
        if (instance == this) instance = null;
        unregisterNetworkCallback();
        unregisterConfigListener();
        // Cut the queue first, so the teardown doesn't wait behind a burst,
        // then post the teardown: it touches the confined state. quitSafely
        // lets it run and stops the looper after it.
        handler.removeCallbacksAndMessages(null);
        handler.post(() -> {
            closeAllConnections();
            if (httpClient != null) {
                httpClient.dispatcher().executorService().shutdownNow();
            }
        });
        handlerThread.quitSafely();
    }

    @Override
    public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        // Avatars are re-fetched on demand; the service's own state is small.
        if (level >= TRIM_MEMORY_RUNNING_LOW && poller != null) poller.trimMemory();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    // ── Config ────────────────────────────────────────────────────────────────

    private void loadConfigAndReconnect() {
        long t = ServiceProfiler.begin("config.reload");
        try {
            loadConfigAndReconnectInner();
        } finally {
            ServiceProfiler.end("config.reload", t);
        }
    }

    private void loadConfigAndReconnectInner() {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String previousPubkey = userPubkey;
        userPubkey = prefs.getString("userPubkey", null);

        follows.clear();
        follows.addAll(parseStringArray(prefs.getString("follows", null)));
        onlyFollowing = prefs.getBoolean("onlyFollowing", false);
        zappers.clear();
        zappers.addAll(parseStringArray(prefs.getString("zappers", null)));
        mutes = MuteFilter.parse(prefs.getString("mutes", null));

        relayFilters.clear();
        String subscriptions = prefs.getString("subscriptions", null);
        if (subscriptions != null) {
            loadSubscriptions(subscriptions);
        } else {
            loadLegacyConfig(prefs);
        }

        if (userPubkey == null || relayFilters.isEmpty()) {
            Log.d(TAG, "No config (pubkey/subscriptions); disconnecting.");
            closeAllConnections();
            return;
        }

        // A different account starts over: nothing held for the last one
        // (sockets, held events, lookups) may carry across.
        if (previousPubkey != null && !previousPubkey.equals(userPubkey)) {
            ServiceProfiler.count("config.reload account switch");
            closeAllConnections();
            relayCursors.clear();
        }

        // Otherwise reuse what's already there. Tearing every socket down on
        // each config change (a follow, a relay or preference edit) cost a TLS
        // handshake and a full backfill REQ per relay, and redialed relays
        // that were down straight out of their retry wait. Now an open socket
        // keeps going and gets a fresh REQ only if its filters changed; one
        // waiting out a backoff keeps its wait and picks the new filters up
        // when it connects; a quarantined one gets one fresh look, since the
        // change may be what fixes it.
        Map<String, RelayConnection> existing = new HashMap<>();
        for (RelayConnection rc : connections) existing.put(rc.relayUrl, rc);
        connections.clear();
        for (String url : relayFilters.keySet()) {
            RelayConnection rc = existing.remove(url);
            if (rc == null || rc.closed) {
                ServiceProfiler.count("config.reload new relay");
                rc = new RelayConnection(url);
                connections.add(rc);
                rc.connect();
                continue;
            }
            connections.add(rc);
            if (rc.quarantined) {
                ServiceProfiler.count("config.reload unquarantine");
                rc.onFleetEdge(false);
            } else if (rc.socketOpen && rc.ws != null
                    && !filterSignature(relayFilters.get(url)).equals(rc.reqSignature)) {
                ServiceProfiler.count("config.reload re-REQ");
                rc.sendMainReq(rc.ws);
            } else if (rc.ws == null && !rc.retryPending) {
                rc.connect();
            } else {
                ServiceProfiler.count("config.reload kept");
            }
        }
        // Relays the new config no longer names.
        for (RelayConnection gone : existing.values()) {
            ServiceProfiler.count("config.reload dropped relay");
            gone.close();
        }
    }

    /** Group the subscriptions' filters by the relays they name. */
    private void loadSubscriptions(String raw) {
        try {
            JSONArray subs = new JSONArray(raw);
            for (int i = 0; i < subs.length(); i++) {
                JSONObject sub = subs.optJSONObject(i);
                if (sub == null) continue;
                JSONArray filters = sub.optJSONArray("filters");
                JSONArray relays = sub.optJSONArray("relays");
                if (filters == null || relays == null) continue;
                for (int r = 0; r < relays.length(); r++) {
                    String url = relays.optString(r);
                    if (!isRelayUrl(url)) continue;
                    List<JSONObject> list = relayFilters.get(url);
                    if (list == null) {
                        list = new ArrayList<>();
                        relayFilters.put(url, list);
                    }
                    for (int f = 0; f < filters.length(); f++) {
                        JSONObject filter = filters.optJSONObject(f);
                        if (filter != null) list.add(filter);
                    }
                }
            }
        } catch (JSONException e) {
            Log.w(TAG, "Unreadable subscriptions", e);
            relayFilters.clear();
        }
    }

    /**
     * The config an older build wrote — relays, kinds, and an optional authors
     * list — as the one filter it stood for. Lets persistent mode survive an
     * app update that restarts this service before the app is next opened and
     * hands over real subscriptions.
     */
    private void loadLegacyConfig(SharedPreferences prefs) {
        List<String> relays = parseStringArray(prefs.getString("relayUrls", null));
        List<Integer> kinds = parseIntArray(prefs.getString("enabledKinds", null));
        List<String> authors = parseStringArray(prefs.getString("authors", null));
        if (userPubkey == null || relays.isEmpty() || kinds.isEmpty()) return;
        try {
            JSONObject filter = new JSONObject();
            filter.put("kinds", new JSONArray(kinds));
            filter.put("#p", new JSONArray().put(userPubkey));
            if (!authors.isEmpty()) filter.put("authors", new JSONArray(authors));
            for (String url : new LinkedHashSet<>(relays)) {
                if (!isRelayUrl(url)) continue;
                List<JSONObject> list = new ArrayList<>();
                list.add(filter);
                relayFilters.put(url, list);
            }
        } catch (JSONException e) {
            Log.w(TAG, "Unreadable legacy config", e);
        }
    }

    /** Sizes worth watching over a long-running window (profiling builds). */
    private Map<String, Long> profileGauges() {
        Map<String, Long> g = new java.util.LinkedHashMap<>();
        long open = 0, quarantined = 0, retrying = 0;
        for (RelayConnection rc : connections) {
            if (rc.socketOpen) open++;
            if (rc.quarantined) quarantined++;
            if (rc.retryPending) retrying++;
        }
        g.put("connections", (long) connections.size());
        g.put("openSockets", open);
        g.put("quarantined", quarantined);
        g.put("retryPending", retrying);
        g.put("notifiedIds", (long) notifiedIds.size());
        g.put("eventCache", (long) eventCache.size());
        g.put("profileCache", (long) profileCache.size());
        g.put("recentEvents", (long) recentEvents.size());
        g.put("stasisBuffer", (long) stasisBuffer.size());
        g.put("follows", (long) follows.size());
        g.put("handlerQueue", (long) pendingFrames.get());
        return g;
    }

    /**
     * Profiling builds answer {@code adb shell dumpsys activity service
     * pub.ditto.app.profile/pub.ditto.app.NotificationRelayService [reset]}
     * with the profile — readable with the app UI dead, which is the state
     * being measured. Gauges are read from the binder thread without the
     * handler's ordering; they are sizes, so a torn read is harmless.
     */
    @Override
    protected void dump(java.io.FileDescriptor fd, java.io.PrintWriter writer, String[] args) {
        if (!ServiceProfiler.ON) {
            super.dump(fd, writer, args);
            return;
        }
        if (args != null && java.util.Arrays.asList(args).contains("reset")) {
            ServiceProfiler.reset();
            writer.println("{\"reset\":true}");
            return;
        }
        try {
            writer.println(ServiceProfiler.snapshot(profileGauges()).toString(2));
        } catch (Exception e) {
            writer.println("{\"error\":\"" + e.getMessage() + "\"}");
        }
    }

    private void closeAllConnections() {
        if (ServiceProfiler.ON) ServiceProfiler.units("socket.closeAll", connections.size());
        for (RelayConnection rc : connections) {
            rc.close();
        }
        connections.clear();
        // Drop any held events: their cursor never advanced (they're only added
        // to the window at flush), so a fresh connection re-fetches them. This
        // also prevents a held event from a prior account firing after a switch.
        handler.removeCallbacks(flushStasisRunnable);
        stasisScheduled = false;
        stasisBuffer.clear();
        stasisHeldBy.clear();
        // Fail any in-flight lookups so their notifications still fire.
        for (EventLookup lookup : new ArrayList<>(pendingEventLookups)) {
            completeEventLookup(lookup);
        }
        for (String pubkey : new ArrayList<>(pendingProfiles.keySet())) {
            resolveProfile(pubkey, bestProfile.get(pubkey));
        }
    }

    // ── Per-relay connection ──────────────────────────────────────────────────

    private class RelayConnection {
        final String relayUrl;
        WebSocket ws;
        long backoffMs = INITIAL_BACKOFF_MS;
        boolean closed = false;
        // The current socket finished its handshake (handler thread only).
        boolean socketOpen = false;

        // When the current connection attempt started (handler thread only).
        // Used by endSession to distinguish "stable connection finally
        // died" (reset backoff) from "relay drops us right away" (keep growing).
        long connectAttemptAt = 0;

        // Circuit breaker (see endSession). Consecutive sessions that ended
        // permanent-given-conditions, and whether that tally tripped: a
        // quarantined relay holds no socket and schedules no retry until
        // onFleetEdge re-arms it. firstPermanentAt is when the current run of
        // permanent failures began (0 when there is none).
        int consecutivePermanent = 0;
        long firstPermanentAt = 0;
        boolean quarantined = false;
        // A reconnect is scheduled after a backoff delay; a config reload keeps
        // the wait instead of redialing (see loadConfigAndReconnect).
        boolean retryPending = false;

        // This session's main REQ came back CLOSED auth-required. The service
        // has no signer to answer NIP-42, so the socket can deliver nothing.
        boolean mainWalled = false;
        // This session delivered at least one event on the main subscription.
        boolean deliveredAnything = false;
        // The filters the main REQ was last sent with, to tell on a config
        // reload whether this socket needs a fresh REQ.
        String reqSignature = null;

        // Keepalive (see Keepalive): when a frame last arrived, and when the
        // outstanding probe went out (0 if none), in elapsedRealtime. Written
        // from the socket thread, read on the keepalive tick. Not uptimeMillis:
        // uptime stops in deep sleep, so a socket whose NAT mapping expired
        // overnight would read as just used and go unprobed.
        volatile long lastInboundAt = 0;
        volatile long probeSentAt = 0;
        // This session was ended by our own keepalive, not by the relay.
        boolean killedByKeepalive = false;
        // This session ended with the relay closing it (a close frame or EOF),
        // the only ending that can be its idle timeout.
        boolean closedByPeer = false;

        // Single pending reconnect, cancellable — prevents a queued reconnect
        // and the network callback from racing to open duplicate sockets.
        final Runnable reconnectRunnable = this::connect;
        // Re-sends the main REQ after the relay CLOSED it (see scheduleResubscribe).
        final Runnable resubscribeRunnable = () -> {
            if (!closed && socketOpen && ws != null) {
                ServiceProfiler.count("sub.resubscribe");
                sendMainReq(ws);
            }
        };
        // Delay before the next resubscribe; doubles per CLOSED, reset per session.
        long subRetryBackoffMs = INITIAL_BACKOFF_MS;
        // A connectivity re-arm deferred to the end of its spacing (see onFleetEdge).
        final Runnable rearmRunnable = () -> onFleetEdge(false);
        // Earliest a connectivity edge may re-arm this relay again (elapsedRealtime).
        long nextRearmAt = 0;

        // Live notification subscription.
        final String subMain = "dn-" + Long.toHexString(System.nanoTime());
        // Prefix for one-shot kind-0 profile lookups (see profileSubId).
        final String profilePrefix = "dp-" + Long.toHexString(System.nanoTime() + 1) + "-";
        // Prefix for one-shot referenced-event lookups (sub id = prefix + nonce).
        final String eventPrefix = "de-" + Long.toHexString(System.nanoTime() + 2) + "-";

        // Backfill buffering: events streamed before EOSE on subMain are
        // batched so a reconnect after hours offline doesn't buzz N times.
        final List<JSONObject> backfill = new ArrayList<>();
        boolean mainEosed = false;
        // Newest created_at among backfill copies dropped as already handled
        // (see dropSeenEventFrame); applied to the cursor at EOSE with the rest.
        long backfillHigh = -1;

        RelayConnection(String relayUrl) {
            this.relayUrl = relayUrl;
        }

        void connect() {
            // ws != null guard: a socket is already open (or opening). Without
            // it, a stale queued reconnect firing after the network callback
            // already reconnected would open a second socket and orphan the
            // first — leaked sockets keep pinging and re-failing forever.
            retryPending = false;
            if (closed || quarantined || ws != null || !isNetworkAvailable()) return;
            long settle = Math.max(
                    NetworkSettle.delayMs(SystemClock.elapsedRealtime(), lastNetworkChangeAt, NetworkSettle.SETTLE_MS),
                    unvalidatedDelayMs());
            if (settle > 0) {
                if (ServiceProfiler.ON) ServiceProfiler.units("socket.connect held ms", settle);
                handler.removeCallbacks(reconnectRunnable);
                handler.postDelayed(reconnectRunnable, settle);
                retryPending = true;
                return;
            }
            connectAttemptAt = System.currentTimeMillis();
            if (ServiceProfiler.ON) {
                ServiceProfiler.count("socket.connect");
                ServiceProfiler.count("socket.connect " + ServiceProfiler.host(relayUrl));
            }
            socketOpen = false;
            mainEosed = false;
            mainWalled = false;
            deliveredAnything = false;
            backfill.clear();
            backfillHigh = -1;
            Request request = new Request.Builder().url(relayUrl).build();
            ws = httpClient.newWebSocket(request, new WebSocketListener() {
                @Override
                public void onOpen(WebSocket webSocket, Response response) {
                    Log.d(TAG, "WS open: " + relayUrl);
                    ServiceProfiler.count("socket.open");
                    lastInboundAt = SystemClock.elapsedRealtime();
                    probeSentAt = 0;
                    handler.post(() -> {
                        if (closed || webSocket != ws) return;
                        socketOpen = true;
                        subRetryBackoffMs = INITIAL_BACKOFF_MS;
                        sendMainReq(webSocket);
                    });
                }

                @Override
                public void onMessage(WebSocket webSocket, String text) {
                    lastInboundAt = SystemClock.elapsedRealtime();
                    if (ServiceProfiler.ON) {
                        String family = ServiceProfiler.frameFamily(text);
                        ServiceProfiler.units("frame.in " + family, text.length());
                        ServiceProfiler.units("frame.in " + family + " " + ServiceProfiler.host(relayUrl), text.length());
                        ServiceProfiler.units("frame.in bytes", text.length());
                        ServiceProfiler.peak("handler.queue", pendingFrames.incrementAndGet());
                        long posted = ServiceProfiler.now();
                        handler.post(() -> {
                            pendingFrames.decrementAndGet();
                            // How long the frame sat behind other main-looper work.
                            ServiceProfiler.elapsed("frame.wait", posted);
                            long t = ServiceProfiler.begin("frame.handle");
                            try {
                                onRelayMessage(text, RelayConnection.this);
                            } finally {
                                ServiceProfiler.end("frame.handle", t);
                            }
                        });
                        return;
                    }
                    handler.post(() -> onRelayMessage(text, RelayConnection.this));
                }

                @Override
                public void onFailure(WebSocket webSocket, Throwable t, Response response) {
                    // A non-101 upgrade carries its HTTP status in `response`; a
                    // real socket failure has none (code 0).
                    int httpCode = response != null ? response.code() : 0;
                    Log.w(TAG, "WS failure (" + relayUrl + "): " + t.getMessage()
                            + (httpCode != 0 ? " [HTTP " + httpCode + "]" : ""));
                    if (ServiceProfiler.ON) {
                        ServiceProfiler.count("socket.failure");
                        ServiceProfiler.count("socket.failure " + ServiceProfiler.host(relayUrl)
                                + " " + classifyFailure(t, httpCode));
                    }
                    handler.post(() -> {
                        if (webSocket == ws) closedByPeer = Keepalive.isPeerClose(t);
                        endSession(webSocket, classifyFailure(t, httpCode));
                    });
                }

                @Override
                public void onClosed(WebSocket webSocket, int code, String reason) {
                    ServiceProfiler.count("socket.closed");
                    handler.post(() -> {
                        if (webSocket == ws) closedByPeer = true;
                        endSession(webSocket, null);
                    });
                }
            });
        }

        void sendMainReq(WebSocket webSocket) {
            try {
                // Fresh main subscription (a REQ reusing the id replaces the old
                // one): its backfill buffers again until the new EOSE.
                mainEosed = false;
                backfill.clear();
                backfillHigh = -1;
                long lastSeen = relayCursor(relayUrl);

                List<JSONObject> filters = relayFilters.get(relayUrl);
                if (filters == null || filters.isEmpty()) return;
                reqSignature = filterSignature(filters);

                JSONArray req = new JSONArray();
                req.put("REQ");
                req.put(subMain);
                for (JSONObject source : filters) {
                    // Copy: the stored filter is shared across reconnects.
                    JSONObject filter = new JSONObject(source.toString());
                    // A filter's own `since` is honoured when it is later, as napp does.
                    filter.put("since", Math.max(lastSeen + 1, source.optLong("since", 0)));
                    filter.put("limit", BACKFILL_LIMIT);
                    req.put(filter);
                }

                String text = req.toString();
                if (ServiceProfiler.ON) {
                    ServiceProfiler.units("frame.out REQ dn", text.length());
                    ServiceProfiler.units("frame.out REQ dn " + ServiceProfiler.host(relayUrl), text.length());
                }
                webSocket.send(text);
            } catch (JSONException e) {
                Log.w(TAG, "Failed to build REQ", e);
            }
        }

        /**
         * The sub id of a kind-0 lookup for {@code pubkey}. Only a prefix of
         * the pubkey fits: NIP-01 caps sub ids at 64 characters, and relays
         * that enforce it (primal.net) refused the whole pubkey with
         * "invalid subscription id length", so lookups there never answered.
         */
        String profileSubId(String pubkey) {
            return profilePrefix + pubkey.substring(0, Math.min(16, pubkey.length()));
        }

        /** Fire a one-shot kind-0 REQ for {@code pubkey}. */
        void fetchProfile(String pubkey) {
            if (closed || ws == null) return;
            try {
                JSONObject f = new JSONObject();
                f.put("kinds", new JSONArray().put(0));
                f.put("authors", new JSONArray().put(pubkey));
                f.put("limit", 1);
                ServiceProfiler.count("frame.out REQ dp");
                ws.send(reqMessage(profileSubId(pubkey), f));
            } catch (JSONException ignored) {}
        }

        /** Fire a one-shot REQ for a set of event ids. */
        void fetchEvents(Set<String> ids) {
            if (closed || ws == null || ids.isEmpty()) return;
            try {
                JSONArray idsArr = new JSONArray();
                for (String id : ids) idsArr.put(id);
                JSONObject f = new JSONObject();
                f.put("ids", idsArr);
                f.put("limit", ids.size());
                ServiceProfiler.count("frame.out REQ de");
                ws.send(reqMessage(eventPrefix + Long.toHexString(System.nanoTime()), f));
            } catch (JSONException ignored) {}
        }

        void closeSub(String subId) {
            if (ws == null) return;
            try {
                JSONArray close = new JSONArray();
                close.put("CLOSE");
                close.put(subId);
                ServiceProfiler.count("frame.out CLOSE");
                ws.send(close.toString());
            } catch (Exception ignored) {}
        }

        /**
         * The main REQ was closed auth-required. Nothing here can answer
         * NIP-42, so the socket would sit open delivering nothing while it
         * pings; end the session now and let the circuit breaker count it.
         */
        void onMainWalled() {
            mainWalled = true;
            WebSocket socket = ws;
            if (socket == null) return;
            try { socket.close(1000, "auth-required"); } catch (Exception ignored) {}
            endSession(socket, null);
        }

        /**
         * {@code socket} is gone (failed to open, or opened then died). Retry
         * after a growing delay, or — once {@link #PERMANENT_FAILURE_THRESHOLD}
         * sessions in a row, spanning at least {@link #QUARANTINE_AFTER_MS},
         * ended in a way retrying can't fix (host doesn't resolve,
         * connection/TLS refused, an HTTP error instead of an upgrade, or
         * auth-walled with nothing delivered) — quarantine the relay: no
         * socket and no retry until {@link #onFleetEdge} re-arms it. Without
         * this a dead relay was redialed every five minutes forever, and from
         * one second again on every network change. {@code failure} is the
         * transport's classification of an onFailure, or null for a close.
         * Callbacks from a socket that is no longer current are ignored, so an
         * old socket's late onClosed can't schedule a second reconnect.
         */
        void endSession(WebSocket socket, FailureKind failure) {
            if (closed || socket == null || socket != ws) return;
            boolean wasOpen = socketOpen;
            socketOpen = false;
            ws = null;
            // A resubscribe belonged to the session that just ended.
            handler.removeCallbacks(resubscribeRunnable);
            learnIdleDrop(wasOpen);
            long uptime = wasOpen && connectAttemptAt > 0
                    ? System.currentTimeMillis() - connectAttemptAt : 0;
            boolean permanent = failure == FailureKind.PERMANENT
                    || (wasOpen && mainWalled && !deliveredAnything);

            handler.removeCallbacks(reconnectRunnable);
            retryPending = false;
            if (permanent) {
                long now = System.currentTimeMillis();
                if (consecutivePermanent == 0) firstPermanentAt = now;
                consecutivePermanent++;
                if (consecutivePermanent >= PERMANENT_FAILURE_THRESHOLD
                        && now - firstPermanentAt >= QUARANTINE_AFTER_MS) {
                    quarantined = true;
                    ServiceProfiler.count("socket.quarantine");
                    Log.w(TAG, "Quarantined " + relayUrl
                            + "; no retry until a network, config or foreground change");
                    return;
                }
            } else {
                // Anything retrying might fix breaks the run.
                consecutivePermanent = 0;
                firstPermanentAt = 0;
                if (wasOpen && uptime >= STABLE_CONNECTION_MS) {
                    // Only a connection that stayed up for a while earns a
                    // backoff reset; instant drops keep doubling toward the
                    // 5-minute cap.
                    backoffMs = INITIAL_BACKOFF_MS;
                }
            }
            long delay = backoffMs;
            if (ServiceProfiler.ON) ServiceProfiler.units("socket.retry scheduled ms", delay);
            backoffMs = Math.min(backoffMs * 2, MAX_BACKOFF_MS);
            handler.postDelayed(reconnectRunnable, delay);
            retryPending = true;
        }

        /**
         * The relay CLOSED the main subscription for a reason other than
         * auth-required (a restart, a rate limit, an error). The socket stays
         * open, so nothing would ever re-send it: notifications from this relay
         * just stopped until the socket happened to reconnect. Re-send it after
         * a delay that doubles per CLOSED (1s → 5 min), so a relay that keeps
         * refusing it is never hammered. Ported from Armada.
         */
        void scheduleResubscribe() {
            if (closed || ws == null) return;
            handler.removeCallbacks(resubscribeRunnable);
            handler.postDelayed(resubscribeRunnable, subRetryBackoffMs);
            subRetryBackoffMs = Math.min(subRetryBackoffMs * 2, MAX_BACKOFF_MS);
        }

        /**
         * A relay that dropped an open socket while it was quiet has an idle
         * timeout: probe its sockets inside it from now on. Not when we killed
         * the socket ourselves, or the network just changed under it.
         */
        private void learnIdleDrop(boolean wasOpen) {
            boolean ours = killedByKeepalive;
            boolean byPeer = closedByPeer;
            killedByKeepalive = false;
            closedByPeer = false;
            if (!wasOpen || ours || !byPeer || lastInboundAt == 0) return;
            if (SystemClock.elapsedRealtime() - lastNetworkChangeAt < NETWORK_DROP_GRACE_MS) return;
            long current = quietLimitFor(relayUrl);
            long learned = Keepalive.learn(current, SystemClock.elapsedRealtime() - lastInboundAt);
            if (learned < current) {
                quietLimitByUrl.put(relayUrl, learned);
                getSharedPreferences(KEEPALIVE_PREFS, Context.MODE_PRIVATE).edit().putLong(relayUrl, learned).apply();
                if (ServiceProfiler.ON) {
                    ServiceProfiler.count("keepalive.learned " + ServiceProfiler.host(relayUrl) + " " + learned / 1000 + "s");
                }
            }
        }

        /** One keepalive tick: probe a quiet socket, drop a dead one. Whether it probed. */
        boolean keepalive(long now) {
            WebSocket socket = ws;
            if (closed || socket == null || !socketOpen) return false;
            switch (Keepalive.onTick(lastInboundAt, probeSentAt, quietLimitFor(relayUrl), now)) {
                case PROBE:
                    probeSentAt = now;
                    ServiceProfiler.count("keepalive.probe");
                    socket.send(KEEPALIVE_PROBE);
                    return true;
                case KILL:
                    killUnanswered(socket);
                    return false;
                default:
                    return false;
            }
        }

        /** After a tick's probes had time to answer: a silent socket is dead. */
        void checkProbe(long now) {
            WebSocket socket = ws;
            if (closed || socket == null) return;
            if (Keepalive.probeExpired(lastInboundAt, probeSentAt, now)) killUnanswered(socket);
        }

        private void killUnanswered(WebSocket socket) {
            probeSentAt = 0;
            killedByKeepalive = true;
            if (ServiceProfiler.ON) ServiceProfiler.count("keepalive.dead " + ServiceProfiler.host(relayUrl));
            Log.w(TAG, "Keepalive unanswered, dropping " + relayUrl);
            // cancel() fails the socket, so onFailure → endSession reconnects it.
            socket.cancel();
        }

        void close() {
            closed = true;
            retryPending = false;
            socketOpen = false;
            handler.removeCallbacks(reconnectRunnable);
            handler.removeCallbacks(rearmRunnable);
            handler.removeCallbacks(resubscribeRunnable);
            if (ws != null) {
                try { ws.close(1000, "service reconfigured"); } catch (Exception ignored) {}
                ws = null;
            }
        }

        /**
         * Something changed that could change the outcome — connectivity
         * returned, the config was rebuilt, or the app came forward. Clear any
         * quarantine and backoff, and connect if there's no socket (after the
         * network settles; see connect). A connectivity edge re-arms a
         * quarantined relay at most once per
         * {@link #CONNECTIVITY_REARM_SPACING_MS}; one inside the spacing is
         * deferred to its end.
         */
        void onFleetEdge(boolean connectivity) {
            if (closed) return;
            long now = SystemClock.elapsedRealtime();
            handler.removeCallbacks(rearmRunnable);
            if (quarantined && connectivity && now < nextRearmAt) {
                handler.postDelayed(rearmRunnable, nextRearmAt - now);
                return;
            }
            nextRearmAt = now + CONNECTIVITY_REARM_SPACING_MS;
            quarantined = false;
            consecutivePermanent = 0;
            firstPermanentAt = 0;
            backoffMs = INITIAL_BACKOFF_MS;
            handler.removeCallbacks(reconnectRunnable);
            retryPending = false;
            if (ws == null) connect();
        }
    }

    /** How a socket failure bears on the circuit breaker. */
    enum FailureKind { PERMANENT, TRANSIENT }

    /**
     * Classify a socket failure. Deliberately conservative: only a host that
     * doesn't resolve, a connection refused or failing TLS, and a WebSocket
     * upgrade answered with an HTTP error are permanent — everything else
     * (timeouts, protocol errors, a mid-session drop) is retried on the
     * bounded backoff. {@code httpCode} is the status of a failed upgrade, or 0
     * when no HTTP response arrived. 408 and 429 mean "try later", so they
     * stay transient; a relay 503ing or refusing through a restart still
     * recovers, since quarantine also needs {@link #QUARANTINE_AFTER_MS} of
     * failing. Ported from Armada.
     */
    static FailureKind classifyFailure(Throwable t, int httpCode) {
        if (httpCode >= 400 && httpCode != 408 && httpCode != 429) {
            return FailureKind.PERMANENT;
        }
        int hops = 0;
        for (Throwable c = t; c != null && hops < 8; c = c.getCause(), hops++) {
            if (c instanceof UnknownHostException
                    || c instanceof ConnectException
                    || c instanceof SSLHandshakeException
                    || c instanceof SSLPeerUnverifiedException) {
                return FailureKind.PERMANENT;
            }
        }
        return FailureKind.TRANSIENT;
    }

    /**
     * Whether {@code url} is a ws(s) URL OkHttp can dial. Its URL builder
     * throws on anything else, and it runs on the service's thread inside
     * connect(), so one malformed entry would take down every relay. Ported
     * from Armada.
     */
    static boolean isRelayUrl(String url) {
        if (url == null) return false;
        if (url.regionMatches(true, 0, "wss://", 0, 6)) return HttpUrl.parse("https://" + url.substring(6)) != null;
        if (url.regionMatches(true, 0, "ws://", 0, 5)) return HttpUrl.parse("http://" + url.substring(5)) != null;
        return false;
    }

    /** A stable string for a relay's filter list, to detect a changed REQ. */
    private static String filterSignature(List<JSONObject> filters) {
        if (filters == null) return "";
        return new JSONArray(filters).toString();
    }

    private static String reqMessage(String subId, JSONObject filter) throws JSONException {
        JSONArray req = new JSONArray();
        req.put("REQ");
        req.put(subId);
        req.put(filter);
        return req.toString();
    }

    // ── Relay message routing ─────────────────────────────────────────────────

    /**
     * The main subscription re-delivering an event the service already
     * handled or is holding is dropped before its frame is parsed. Every event
     * arrives once per relay, so with N relays all but one copy was a full
     * parse for nothing. The bookkeeping a delivery implies still happens: the
     * relay counts as delivering, and its cursor moves past the event.
     */
    private boolean dropSeenEventFrame(String text, RelayConnection rc) {
        FrameHead head = FrameHead.of(text);
        if (head == null || !rc.subMain.equals(head.sub)) return false;
        List<String> heldBy = stasisHeldBy.get(head.id);
        if (heldBy == null && !notifiedIds.contains(head.id)) return false;
        rc.deliveredAnything = true;
        if (heldBy != null) {
            if (!heldBy.contains(rc.relayUrl)) heldBy.add(rc.relayUrl);
        } else if (!rc.mainEosed) {
            rc.backfillHigh = Math.max(rc.backfillHigh, head.createdAt);
        } else {
            advanceRelayCursor(rc.relayUrl, head.createdAt);
        }
        ServiceProfiler.count("event.drop seen before parse");
        return true;
    }

    /**
     * The subscription id, event id and created_at of an
     * {@code ["EVENT", sub, {…}]} frame, read without parsing it; null for any
     * other frame or anything unexpected. The event's own {@code "id":"} and
     * {@code "created_at":} are the first occurrences of those sequences: a
     * quote inside any JSON string is escaped, so none can spell them.
     * Ported from Armada.
     */
    static final class FrameHead {
        final String sub;
        final String id;
        /** -1 when the frame doesn't carry a readable one. */
        final long createdAt;

        private FrameHead(String sub, String id, long createdAt) {
            this.sub = sub;
            this.id = id;
            this.createdAt = createdAt;
        }

        static FrameHead of(String text) {
            if (!text.startsWith("[\"EVENT\"")) return null;
            int s0 = text.indexOf('"', 8);
            if (s0 < 0) return null;
            int s1 = text.indexOf('"', s0 + 1);
            if (s1 < 0) return null;
            int at = text.indexOf("\"id\":\"", s1 + 1);
            if (at < 0 || at + 70 >= text.length()) return null;
            String id = text.substring(at + 6, at + 70);
            if (text.charAt(at + 70) != '"' || !id.matches("[0-9a-f]{64}")) return null;
            return new FrameHead(text.substring(s0 + 1, s1), id, createdAt(text, s1 + 1));
        }

        private static long createdAt(String text, int from) {
            int at = text.indexOf("\"created_at\":", from);
            if (at < 0) return -1;
            int i = at + 13;
            int end = i;
            while (end < text.length() && end - i < 12 && text.charAt(end) >= '0' && text.charAt(end) <= '9') end++;
            if (end == i) return -1;
            return Long.parseLong(text.substring(i, end));
        }
    }

    private void onRelayMessage(String text, RelayConnection rc) {
        if (dropSeenEventFrame(text, rc)) return;
        try {
            JSONArray msg = new JSONArray(text);
            String type = msg.optString(0);

            // A keepalive answer did its job by arriving (onMessage stamped it).
            // Its CLOSED (some relays refuse a kind-less filter) must not reach
            // the main subscription's handling below.
            if (KEEPALIVE_SUB.equals(msg.optString(1))) {
                rc.probeSentAt = 0;
                if ("EOSE".equals(type)) rc.closeSub(KEEPALIVE_SUB);
                return;
            }

            if ("EOSE".equals(type)) {
                String sub = msg.optString(1);
                if (rc.subMain.equals(sub)) {
                    rc.mainEosed = true;
                    if (rc.backfillHigh >= 0) {
                        advanceRelayCursor(rc.relayUrl, rc.backfillHigh);
                        rc.backfillHigh = -1;
                    }
                    if (!rc.backfill.isEmpty()) {
                        List<JSONObject> batch = new ArrayList<>(rc.backfill);
                        rc.backfill.clear();
                        // The replay arrives newest first, so the cursor moves
                        // only now: a socket dropped mid-replay must not
                        // reconnect past the older half it never delivered.
                        for (JSONObject event : batch) {
                            advanceRelayCursor(rc.relayUrl, event.optLong("created_at", -1));
                        }
                        processBatch(batch);
                    }
                } else if (sub.startsWith(rc.profilePrefix)) {
                    // No kind-0 on this relay; resolve if it was the last hope
                    // is handled by the lookup timeout — just close the sub.
                    rc.closeSub(sub);
                } else if (sub.startsWith(rc.eventPrefix)) {
                    rc.closeSub(sub);
                }
                return;
            }

            if ("CLOSED".equals(type)) {
                String sub = msg.optString(1);
                String reason = msg.optString(2);
                Log.w(TAG, "CLOSED from " + rc.relayUrl + " sub=" + sub + " reason=" + reason);
                if (!rc.subMain.equals(sub)) return;
                if (reason.startsWith("auth-required")) {
                    rc.onMainWalled();
                } else {
                    rc.scheduleResubscribe();
                }
                return;
            }

            if (!"EVENT".equals(type)) return;

            String sub = msg.optString(1);
            JSONObject event = msg.optJSONObject(2);
            if (event == null) return;

            // Kind-0 from a profile lookup: newest across relays wins.
            if (sub.startsWith(rc.profilePrefix)) {
                rc.closeSub(sub);
                // The sub id carries only a prefix of the pubkey; the event's
                // own author is the full one, and must match it.
                String pubkey = event.optString("pubkey");
                if (pubkey.length() != 64 || !sub.equals(rc.profileSubId(pubkey))) return;
                Profile parsed = parseProfile(event);
                Profile prev = bestProfile.get(pubkey);
                if (prev == null || parsed.ts >= prev.ts) {
                    bestProfile.put(pubkey, parsed);
                }
                resolveProfile(pubkey, bestProfile.get(pubkey));
                return;
            }

            // Referenced event from a lookup: cache it + advance pending batches.
            if (sub.startsWith(rc.eventPrefix)) {
                String id = event.optString("id");
                if (!id.isEmpty()) {
                    eventCache.put(id, event);
                    onReferencedEventArrived(id);
                }
                return;
            }

            if (rc.subMain.equals(sub)) {
                rc.deliveredAnything = true;
                if (rc.mainEosed) {
                    // Live singleton: hold non-followed senders in stasis so the
                    // crowd forms before any of the burst fires. Backfill (below)
                    // already arrives as a crowd, so it skips the hold.
                    enqueueLiveEvent(event, rc.relayUrl);
                } else {
                    rc.backfill.add(event);
                }
            }
        } catch (Exception e) {
            // Ignore non-JSON / unexpected frames.
        }
    }

    // ── Event processing ──────────────────────────────────────────────────────

    /**
     * Route one live event. A followed (or self) sender is trust-exempt — never
     * folded — so it fires immediately with no delay. Every other sender is held
     * in the stasis buffer for {@link #STASIS_MS} so the crowd forms before any
     * of the burst fires; the timer is armed by the FIRST held event and not
     * reset by later ones, so an unbroken stream still flushes on cadence.
     */
    private void enqueueLiveEvent(JSONObject event, String relayUrl) {
        String id = event.optString("id");
        if (id.isEmpty()) return;
        long createdAt = event.optLong("created_at", -1);
        // Dedup before buffering: the same event is redelivered across relay
        // sockets, and holding N copies both wastes the flush and — worse — lets
        // a burst's copies straddle the flush boundary, splitting one crowd into
        // two sub-threshold windows that each fire unfolded. `notifiedIds` only
        // dedups at processBatch (too late), so guard on both it and the buffer.
        if (notifiedIds.contains(id)) {
            advanceRelayCursor(relayUrl, createdAt);
            return;
        }
        List<String> heldBy = stasisHeldBy.get(id);
        if (heldBy != null) {
            if (!heldBy.contains(relayUrl)) heldBy.add(relayUrl);
            return;
        }
        String sender = NostrPoller.getSenderPubkey(event);
        if (sender.equals(userPubkey) || follows.contains(sender)) {
            advanceRelayCursor(relayUrl, createdAt);
            processBatch(java.util.Collections.singletonList(event));
            return;
        }
        stasisBuffer.add(event);
        heldBy = new ArrayList<>();
        heldBy.add(relayUrl);
        stasisHeldBy.put(id, heldBy);
        if (!stasisScheduled) {
            stasisScheduled = true;
            handler.postDelayed(flushStasisRunnable, STASIS_MS);
        }
    }

    /** Flush all held events through {@link #processBatch} as one crowd. */
    private void flushStasis() {
        stasisScheduled = false;
        if (stasisBuffer.isEmpty()) return;
        if (ServiceProfiler.ON) ServiceProfiler.units("stasis.flush", stasisBuffer.size());
        List<JSONObject> batch = new ArrayList<>(stasisBuffer);
        // Held events move their relays' cursors only now, so a service killed
        // during the hold re-fetches them rather than skipping them.
        for (JSONObject event : batch) {
            List<String> heldBy = stasisHeldBy.get(event.optString("id"));
            if (heldBy == null) continue;
            long createdAt = event.optLong("created_at", -1);
            for (String url : heldBy) advanceRelayCursor(url, createdAt);
        }
        stasisBuffer.clear();
        stasisHeldBy.clear();
        processBatch(batch);
    }

    /**
     * Process a batch of notification events (held live events flushed from the
     * stasis buffer, or the buffered backfill after EOSE). Resolves referenced
     * events first (for ownership checks + body snippets), then either shows one
     * summary (large batch) or per-event rich notifications with resolved author
     * profiles.
     */
    private void processBatch(List<JSONObject> events) {
        long t = ServiceProfiler.begin("batch.process");
        try {
            processBatchInner(events);
        } finally {
            ServiceProfiler.end("batch.process", t);
        }
    }

    private void processBatchInner(List<JSONObject> events) {
        if (userPubkey == null) return;
        if (ServiceProfiler.ON) ServiceProfiler.units("batch.events", events.size());

        if (eventCache.size() > MAX_CACHED_EVENTS) eventCache.clear();

        List<JSONObject> candidates = new ArrayList<>();

        for (JSONObject event : events) {
            String id = event.optString("id");
            if (id.isEmpty() || notifiedIds.contains(id)) continue;
            // Anyone can sign a zap receipt; only the user's zappers' count.
            if (!ZapReceiptGate.allows(event, zappers)) continue;
            String sender = NostrPoller.getSenderPubkey(event);
            if (sender.equals(userPubkey)) continue; // skip self-interactions
            // "Only from people I follow", re-checked here for when the follow
            // set was too big to send as the filters' `authors`.
            if (onlyFollowing && !follows.isEmpty() && !follows.contains(sender)) continue;
            if (mutes.isMuted(event, sender, follows.contains(sender))) continue;
            // Bounded LRU insert: at the cap the oldest id is evicted, never the
            // whole set. `id` is known-new here (contains() rejected dupes above).
            rememberBoundedId(notifiedIds, id, MAX_NOTIFIED_IDS);
            candidates.add(event);
        }

        if (candidates.isEmpty()) return;
        if (ServiceProfiler.ON) ServiceProfiler.units("batch.candidates", candidates.size());

        // Flood suppression: fold this batch into a rolling window of recent
        // events so the crowd-based detectors can see a burst even though live
        // events arrive one at a time, then drop any candidate that belongs to
        // a likely-spam flood. Two orthogonal detectors run and their verdicts
        // are unioned, mirroring the web client's useNotificationFlood:
        //   - FloodDetector (reply flood) reads CONTENT — one pitch echoed
        //     across a crowd, or hammered by a single key.
        //   - MentionSwarmDetector reads the ENVELOPE — a burst of one-shot
        //     strangers all naming the same co-victims, which catches a
        //     mad-libs generator that writes a unique message every time
        //     (content clustering has nothing to hold onto).
        // The reader's own events and events from people they follow are never
        // suppressed by either.
        for (JSONObject event : candidates) {
            recentEvents.addLast(event);
            while (recentEvents.size() > FLOOD_WINDOW) recentEvents.removeFirst();
        }
        List<FloodDetector.Event> floodWindow = new ArrayList<>();
        List<MentionSwarmDetector.Event> swarmWindow = new ArrayList<>();
        for (JSONObject event : recentEvents) {
            String windowId = event.optString("id");
            String windowSender = NostrPoller.getSenderPubkey(event);
            floodWindow.add(new FloodDetector.Event(
                    windowId, windowSender, event.optString("content")));
            swarmWindow.add(new MentionSwarmDetector.Event(
                    windowId, windowSender, event.optLong("created_at", 0), pTagsOf(event)));
        }
        // floodIds returns a fresh set, so the swarm ids can merge into it.
        long tFlood = ServiceProfiler.begin("flood.detect");
        Set<String> flooded = FloodDetector.floodIds(floodWindow, userPubkey, follows);
        flooded.addAll(MentionSwarmDetector.swarmIds(swarmWindow, userPubkey, follows));
        ServiceProfiler.end("flood.detect", tFlood);
        if (!flooded.isEmpty()) {
            if (ServiceProfiler.ON) ServiceProfiler.units("flood.folded", flooded.size());
            candidates.removeIf(event -> flooded.contains(event.optString("id")));
            if (candidates.isEmpty()) return;
        }

        // Collect referenced-event ids for kinds whose notification depends on
        // the user's own post (ownership check + snippet).
        Set<String> refIds = new LinkedHashSet<>();
        for (JSONObject event : candidates) {
            String refId = referencedIdFor(event);
            if (refId != null && !eventCache.containsKey(refId)) {
                refIds.add(refId);
            }
        }

        resolveReferencedEvents(refIds, () -> {
            // Ownership filter: reactions/reposts/highlights on posts the user
            // didn't author (they were merely tagged) are not notifications,
            // unless a highlight's comment mentions them.
            // Nor is acting on a post that sits in a muted thread.
            // When the referenced event couldn't be fetched, keep the event —
            // better a notification with less context than a silently missing one.
            List<JSONObject> notifiable = new ArrayList<>();
            for (JSONObject event : candidates) {
                int kind = event.optInt("kind");
                String refId = referencedIdFor(event);
                JSONObject ref = refId != null ? eventCache.get(refId) : null;
                if (kind == 7 || kind == 6 || kind == 16 || kind == 9802) {
                    if (ref != null && !userPubkey.equals(ref.optString("pubkey"))
                            && !NostrPoller.isHighlightMention(event, userPubkey)) continue;
                }
                // Acting on any post inside a muted thread, not only its root.
                if (ref != null && mutes.isInMutedThread(ref)) continue;
                notifiable.add(event);
            }

            if (notifiable.isEmpty()) return;

            if (notifiable.size() > MAX_INDIVIDUAL_NOTIFICATIONS) {
                ServiceProfiler.count("notify.summary");
                poller.showSummaryNotification(notifiable.size());
                return;
            }

            for (JSONObject event : notifiable) {
                String refId = NostrPoller.getReferencedEventId(event);
                JSONObject ref = refId != null ? eventCache.get(refId) : null;
                String sender = NostrPoller.getSenderPubkey(event);
                resolveAuthor(sender, profile -> {
                    if (profile != null && mutes.isProfileMuted(profile.text, follows.contains(sender))) return;
                    poller.showEventNotification(
                            event,
                            profile != null ? profile.name : null,
                            profile != null ? profile.picture : null,
                            ref,
                            NostrPoller.isHighlightMention(event, userPubkey),
                            this::mentionName,
                            httpClient
                    );
                });
            }
        });
    }

    /**
     * Referenced-event id for kinds that act on one of the user's posts.
     * Kind 1 replies/mentions, comments, voice messages, and letters ARE the
     * content — no lookup needed for them (the comment kind still benefits
     * from the parent's noun, but it isn't worth a blocking fetch).
     */
    private String referencedIdFor(JSONObject event) {
        int kind = event.optInt("kind");
        if (kind == 7 || kind == 6 || kind == 16 || kind == 9735 || kind == 9802) {
            return NostrPoller.getReferencedEventId(event);
        }
        return null;
    }

    /**
     * Every {@code p} tag value on an event, for mention-swarm cohorts. The
     * reader is kept in the list here; {@link MentionSwarmDetector} strips it.
     */
    private static List<String> pTagsOf(JSONObject event) {
        List<String> pTags = new ArrayList<>();
        JSONArray tags = event.optJSONArray("tags");
        if (tags == null) return pTags;
        for (int i = 0; i < tags.length(); i++) {
            JSONArray tag = tags.optJSONArray(i);
            if (tag != null && tag.length() >= 2 && "p".equals(tag.optString(0))) {
                String value = tag.optString(1);
                if (!value.isEmpty()) pTags.add(value);
            }
        }
        return pTags;
    }

    // ── Referenced-event resolution ───────────────────────────────────────────

    /**
     * Fetch the given event ids (skipping cached ones) by broadcasting a
     * one-shot REQ to every open relay, then run {@code done}. Completes early
     * when every id has arrived, otherwise on the lookup timeout.
     */
    private void resolveReferencedEvents(Set<String> ids, Runnable done) {
        Set<String> waiting = new HashSet<>();
        for (String id : ids) {
            if (!eventCache.containsKey(id)) waiting.add(id);
        }
        if (waiting.isEmpty()) {
            done.run();
            return;
        }

        if (ServiceProfiler.ON) ServiceProfiler.units("lookup.events", waiting.size());
        EventLookup lookup = new EventLookup(waiting, done);
        pendingEventLookups.add(lookup);

        boolean sentAny = false;
        for (RelayConnection rc : connections) {
            if (rc.ws != null && !rc.closed) {
                rc.fetchEvents(waiting);
                sentAny = true;
            }
        }
        if (!sentAny) {
            completeEventLookup(lookup);
            return;
        }

        handler.postDelayed(() -> completeEventLookup(lookup), LOOKUP_TIMEOUT_MS);
    }

    /** An event arrived from a lookup sub — advance every pending batch. */
    private void onReferencedEventArrived(String id) {
        List<EventLookup> completed = null;
        for (EventLookup lookup : pendingEventLookups) {
            lookup.waiting.remove(id);
            if (lookup.waiting.isEmpty()) {
                if (completed == null) completed = new ArrayList<>();
                completed.add(lookup);
            }
        }
        if (completed != null) {
            for (EventLookup lookup : completed) {
                completeEventLookup(lookup);
            }
        }
    }

    private void completeEventLookup(EventLookup lookup) {
        if (lookup.completed) return;
        lookup.completed = true;
        pendingEventLookups.remove(lookup);
        lookup.done.run();
    }

    // ── Profile (kind 0) resolution ───────────────────────────────────────────

    /**
     * Display name for a MENTIONED pubkey, resolved best-effort from the
     * in-memory profile cache ONLY — never the network, so resolving a mention
     * in a notification body can't delay or block the notification. Returns null
     * when the author isn't cached, so {@link NotificationContent} keeps the raw
     * {@code nostr:npub…} token rather than inventing a wrong name.
     */
    private String mentionName(String pubkeyHex) {
        Profile held = profileCache.get(pubkeyHex);
        if (held != null && held.name != null && !held.name.isEmpty()) {
            return held.name;
        }
        return null;
    }

    /**
     * Resolve {@code pubkey} to a profile, then invoke {@code cb}. Serves from
     * cache when present, otherwise issues a kind-0 REQ on EVERY open relay (a
     * user's kind-0 may live on a different relay than the one the event came
     * from). Waits up to {@link #LOOKUP_TIMEOUT_MS}, keeping the newest kind-0
     * seen across relays. Concurrent lookups for the same author coalesce.
     */
    private void resolveAuthor(String pubkey, ProfileCallback cb) {
        Profile cached = profileCache.get(pubkey);
        if (cached != null) {
            ServiceProfiler.count("lookup.profile cache hit");
            cb.onProfile(cached);
            return;
        }
        List<ProfileCallback> waiters = pendingProfiles.get(pubkey);
        if (waiters != null) {
            ServiceProfiler.count("lookup.profile coalesced");
            waiters.add(cb); // a fetch is already in flight; piggyback on it
            return;
        }
        waiters = new ArrayList<>();
        waiters.add(cb);
        pendingProfiles.put(pubkey, waiters);
        ServiceProfiler.count("lookup.profile fetch");

        boolean sentAny = false;
        for (RelayConnection rc : connections) {
            if (rc.ws != null && !rc.closed) {
                rc.fetchProfile(pubkey);
                sentAny = true;
            }
        }
        if (!sentAny) {
            resolveProfile(pubkey, null);
            return;
        }

        // Fallback if no relay answers in time: resolve with the best profile
        // gathered so far (possibly null) — the notification fires name-less
        // rather than hanging.
        handler.postDelayed(() -> {
            if (pendingProfiles.containsKey(pubkey)) {
                resolveProfile(pubkey, bestProfile.get(pubkey));
            }
        }, LOOKUP_TIMEOUT_MS);
    }

    /** Cache the result (if any) and flush all pending waiters for this pubkey. */
    private void resolveProfile(String pubkey, Profile profile) {
        if (profile != null) {
            profileCache.put(pubkey, profile);
        }
        bestProfile.remove(pubkey);
        // Close any profile subs still open for this pubkey on other relays.
        for (RelayConnection rc : connections) {
            rc.closeSub(rc.profileSubId(pubkey));
        }
        List<ProfileCallback> waiters = pendingProfiles.remove(pubkey);
        if (waiters == null) return;
        for (ProfileCallback cb : waiters) {
            cb.onProfile(profile);
        }
    }

    /** Parse a kind-0 event's content into a {@link Profile}. */
    private static Profile parseProfile(JSONObject event) {
        long ts = event.optLong("created_at", 0);
        String text = MuteFilter.profileText(event.optString("content", ""));
        try {
            JSONObject meta = new JSONObject(event.optString("content", "{}"));
            String name = meta.optString("display_name", "");
            if (name.isEmpty()) name = meta.optString("name", "");
            String picture = meta.optString("picture", "");
            return new Profile(
                    name.isEmpty() ? null : name,
                    picture.isEmpty() ? null : picture,
                    text,
                    ts
            );
        } catch (JSONException e) {
            return new Profile(null, null, text, ts);
        }
    }

    // ── Network monitoring ────────────────────────────────────────────────────

    private void registerNetworkCallback() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return;

        NetworkRequest request = new NetworkRequest.Builder()
                .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                .build();

        networkCallback = new ConnectivityManager.NetworkCallback() {
            @Override
            public void onAvailable(Network network) {
                Log.d(TAG, "Network available, reconnecting");
                ServiceProfiler.count("network.available");
                handler.post(() -> {
                    if (sawNetworkLoss) lastNetworkChangeAt = SystemClock.elapsedRealtime();
                    for (RelayConnection rc : connections) {
                        rc.onFleetEdge(true);
                    }
                });
            }

            @Override
            public void onCapabilitiesChanged(Network network, NetworkCapabilities caps) {
                if (!caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)) return;
                if (!network.equals(cm.getActiveNetwork())) return;
                handler.post(() -> {
                    // The default network just validated: connects held for it go now.
                    if (unvalidatedSince == 0) return;
                    unvalidatedSince = 0;
                    ServiceProfiler.count("network.validated");
                    for (RelayConnection rc : connections) {
                        rc.onFleetEdge(true);
                    }
                });
            }

            @Override
            public void onLost(Network network) {
                Log.d(TAG, "Network lost");
                ServiceProfiler.count("network.lost");
                handler.post(() -> {
                    sawNetworkLoss = true;
                    lastNetworkChangeAt = SystemClock.elapsedRealtime();
                });
            }
        };

        cm.registerNetworkCallback(request, networkCallback);
    }

    private void unregisterNetworkCallback() {
        if (networkCallback == null) return;
        ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm != null) {
            try { cm.unregisterNetworkCallback(networkCallback); } catch (Exception ignored) {}
        }
    }

    /**
     * How long a connect must wait for the default network to validate, or 0.
     * See {@link NetworkSettle#UNVALIDATED_GRACE_MS}; handler thread.
     */
    private long unvalidatedDelayMs() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return 0;
        NetworkCapabilities caps = cm.getNetworkCapabilities(cm.getActiveNetwork());
        boolean validated = caps == null || caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
        long now = SystemClock.elapsedRealtime();
        if (validated) {
            unvalidatedSince = 0;
            return 0;
        }
        if (unvalidatedSince == 0) unvalidatedSince = now;
        return NetworkSettle.unvalidatedDelayMs(false, now, unvalidatedSince, NetworkSettle.UNVALIDATED_GRACE_MS);
    }

    private boolean isNetworkAvailable() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return false;
        Network network = cm.getActiveNetwork();
        if (network == null) return false;
        NetworkCapabilities caps = cm.getNetworkCapabilities(network);
        return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
    }

    // ── Config change listener ────────────────────────────────────────────────

    private void registerConfigListener() {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        // The plugin writes several keys in one commit, which fires this once
        // per key — debounce so we rebuild the connections only once.
        configListener = (sharedPreferences, key) -> {
            ServiceProfiler.count("config.prefs change");
            handler.removeCallbacks(reloadConfigRunnable);
            handler.postDelayed(reloadConfigRunnable, 500);
        };
        prefs.registerOnSharedPreferenceChangeListener(configListener);
    }

    private void unregisterConfigListener() {
        if (configListener == null) return;
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.unregisterOnSharedPreferenceChangeListener(configListener);
    }

    // ── Relay cursors ─────────────────────────────────────────────────────────

    private String relayCursorKey(String relayUrl) {
        return userPubkey + "|" + relayUrl;
    }

    /**
     * The newest created_at {@code relayUrl} has delivered and the service has
     * handled (see {@link #relayCursors}). A relay with no cursor of its own
     * starts from the newest any relay has delivered (the cursor every relay
     * shared before cursors were per relay), else from now: a fresh service
     * must never dump pre-launch history the user has already seen in-app.
     */
    private long relayCursor(String relayUrl) {
        Long cached = relayCursors.get(relayUrl);
        if (cached != null) return cached;
        long since = getSharedPreferences(RELAY_CURSOR_PREFS, Context.MODE_PRIVATE)
                .getLong(relayCursorKey(relayUrl), 0);
        if (since == 0) since = poller.getLastSeenTimestamp();
        if (since == 0) since = System.currentTimeMillis() / 1000;
        relayCursors.put(relayUrl, since);
        return since;
    }

    /** {@code relayUrl} delivered an event the service has now handled. */
    private void advanceRelayCursor(String relayUrl, long createdAtSec) {
        long current = relayCursor(relayUrl);
        long next = advanceInclusiveSince(current, createdAtSec, System.currentTimeMillis() / 1000);
        if (next == current) return;
        relayCursors.put(relayUrl, next);
        getSharedPreferences(RELAY_CURSOR_PREFS, Context.MODE_PRIVATE).edit()
                .putLong(relayCursorKey(relayUrl), next).apply();
        // The shared cursor is where a relay new to the config starts.
        if (next > poller.getLastSeenTimestamp()) poller.setLastSeenTimestamp(next);
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    /**
     * Advance the last-seen cursor to the newest observed second without
     * letting a far-future timestamp move it past `now`. `since` is inclusive,
     * so the maximum observed second (not +1) is kept to preserve later
     * same-second / out-of-order delivery; notifiedIds absorbs the overlap.
     * Pure and Android-free for JVM regression coverage. Ported from Armada.
     */
    static long advanceInclusiveSince(long currentSinceSec, long eventCreatedAtSec, long nowSec) {
        if (nowSec < 0L) return currentSinceSec;
        // Recover too if the wall clock moved backwards after a prior sample:
        // replaying a little is safe, a cursor stuck in the future is not.
        long safeCurrent = Math.min(currentSinceSec, nowSec);
        if (eventCreatedAtSec < 0L) return safeCurrent;
        long safeEvent = Math.min(eventCreatedAtSec, nowSec);
        return Math.max(safeCurrent, safeEvent);
    }

    /**
     * Bounded insertion-order set update: append `id`, evicting the OLDEST ids
     * one at a time once the set exceeds `maximum` — never a wholesale flush.
     * Pure and Android-free for JVM regression coverage. Ported from Armada.
     */
    static void rememberBoundedId(LinkedHashSet<String> ids, String id, int maximum) {
        if (ids == null || id == null || id.isEmpty() || maximum <= 0) return;
        // Refresh an explicitly re-added id to the newest end. Ordinary relay
        // duplicates are rejected by contains() before here and stay cheap.
        ids.remove(id);
        ids.add(id);
        while (ids.size() > maximum) {
            java.util.Iterator<String> iterator = ids.iterator();
            if (!iterator.hasNext()) break;
            iterator.next();
            iterator.remove();
        }
    }

    private List<String> parseStringArray(String json) {
        List<String> values = new ArrayList<>();
        if (json != null) {
            try {
                JSONArray arr = new JSONArray(json);
                for (int i = 0; i < arr.length(); i++) {
                    values.add(arr.getString(i));
                }
            } catch (JSONException e) {
                Log.w(TAG, "Failed to parse string array", e);
            }
        }
        return values;
    }

    private List<Integer> parseIntArray(String json) {
        List<Integer> values = new ArrayList<>();
        if (json != null) {
            try {
                JSONArray arr = new JSONArray(json);
                for (int i = 0; i < arr.length(); i++) {
                    values.add(arr.getInt(i));
                }
            } catch (JSONException e) {
                Log.w(TAG, "Failed to parse int array", e);
            }
        }
        return values;
    }

    private Notification buildForegroundNotification() {
        Intent notificationIntent = new Intent(this, MainActivity.class);
        PendingIntent pendingIntent = PendingIntent.getActivity(
                this, 0, notificationIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        return new NotificationCompat.Builder(this, CHANNEL_ID)
                .setContentTitle("Ditto")
                .setContentText("Connected for instant notifications")
                .setSmallIcon(R.drawable.ic_stat_ditto)
                .setContentIntent(pendingIntent)
                .setPriority(NotificationCompat.PRIORITY_MIN)
                .setOngoing(true)
                .setSilent(true)
                .build();
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    "Background Connection",
                    NotificationManager.IMPORTANCE_MIN
            );
            channel.setDescription("Keeps Ditto connected for instant notifications");
            channel.setShowBadge(false);

            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) {
                manager.createNotificationChannel(channel);
                manager.deleteNotificationChannel(CHANNEL_ID_LEGACY);
            }
        }
    }
}

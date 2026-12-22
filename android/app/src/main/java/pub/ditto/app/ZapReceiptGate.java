package pub.ditto.app;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Set;

/**
 * Decides whether a kind 9735 zap receipt may become a notification.
 *
 * Anyone can sign a kind 9735, so a receipt counts only when it's signed by
 * one of the user's lightning providers' zappers (the NIP-57 {@code nostrPubkey}
 * their LNURL endpoint advertises). The web app resolves those and hands them
 * over with the subscriptions ({@code zappers}); with none known, no receipt
 * can be told from a forgery and none is shown. The receipt must also embed a
 * kind 9734 zap request that names the same recipient and zapped event, as
 * the in-app check ({@code isValidZapReceipt} in {@code src/lib/zapReceipt.ts})
 * requires. With no zapper known the web app judges a receipt
 * {@code unverified}: it may be listed with a label but never notifies or
 * counts, which is why none passes here. (The web app also rejects a receipt
 * dated before the event it zaps; the service doesn't fetch that event, and
 * only receipts from the user's own zappers reach this far.)
 *
 * Everything that isn't a kind 9735 passes.
 */
final class ZapReceiptGate {

    private ZapReceiptGate() {}

    static boolean allows(JSONObject event, Set<String> zappers) {
        if (event.optInt("kind") != 9735) return true;
        if (zappers == null || zappers.isEmpty()) return false;
        if (!zappers.contains(event.optString("pubkey"))) return false;

        String recipient = tagValue(event.optJSONArray("tags"), "p");
        if (recipient == null || recipient.isEmpty()) return false;

        String description = tagValue(event.optJSONArray("tags"), "description");
        if (description == null) return false;
        JSONObject request;
        try {
            request = new JSONObject(description);
        } catch (Exception e) {
            return false;
        }
        if (request.optInt("kind") != 9734) return false;
        if (!recipient.equals(tagValue(request.optJSONArray("tags"), "p"))) return false;

        String target = tagValue(request.optJSONArray("tags"), "e");
        if (target != null && !target.equals(tagValue(event.optJSONArray("tags"), "e"))) return false;

        String sender = tagValue(event.optJSONArray("tags"), "P");
        return sender == null || sender.equals(request.optString("pubkey"));
    }

    private static String tagValue(JSONArray tags, String name) {
        if (tags == null) return null;
        for (int i = 0; i < tags.length(); i++) {
            JSONArray tag = tags.optJSONArray(i);
            if (tag != null && tag.length() > 1 && name.equals(tag.optString(0))) return tag.optString(1);
        }
        return null;
    }
}

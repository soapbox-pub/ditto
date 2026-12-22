package pub.ditto.app;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

import java.util.Collections;
import java.util.HashSet;
import java.util.Set;

/** {@code ZapReceiptGate}: only receipts signed by the user's zapper become notifications. */
public class ZapReceiptGateTest {

    private static final String USER = "a".repeat(64);
    private static final String SENDER = "b".repeat(64);
    private static final String ZAPPER = "c".repeat(64);
    private static final String ATTACKER = "d".repeat(64);

    private static final Set<String> ZAPPERS = new HashSet<>(Collections.singletonList(ZAPPER));

    private static JSONObject receipt(String signer, String recipient, String requestRecipient) throws Exception {
        JSONObject request = new JSONObject()
                .put("kind", 9734)
                .put("pubkey", SENDER)
                .put("tags", new JSONArray().put(new JSONArray().put("p").put(requestRecipient)));
        return new JSONObject()
                .put("kind", 9735)
                .put("pubkey", signer)
                .put("tags", new JSONArray()
                        .put(new JSONArray().put("p").put(recipient))
                        .put(new JSONArray().put("P").put(SENDER))
                        .put(new JSONArray().put("description").put(request.toString())));
    }

    @Test
    public void allowsReceiptFromTheUsersZapper() throws Exception {
        assertTrue(ZapReceiptGate.allows(receipt(ZAPPER, USER, USER), ZAPPERS));
    }

    @Test
    public void dropsReceiptSignedByAnyoneElse() throws Exception {
        assertFalse(ZapReceiptGate.allows(receipt(ATTACKER, USER, USER), ZAPPERS));
    }

    @Test
    public void dropsEveryReceiptWhenNoZapperIsKnown() throws Exception {
        assertFalse(ZapReceiptGate.allows(receipt(ZAPPER, USER, USER), Collections.emptySet()));
    }

    @Test
    public void dropsReceiptWhoseRequestNamesSomeoneElse() throws Exception {
        assertFalse(ZapReceiptGate.allows(receipt(ZAPPER, USER, ATTACKER), ZAPPERS));
    }

    @Test
    public void dropsReceiptWhoseRequestZapsAnotherEvent() throws Exception {
        JSONObject event = receipt(ZAPPER, USER, USER);
        JSONArray tags = event.getJSONArray("tags");
        JSONObject request = new JSONObject(tags.getJSONArray(2).getString(1));
        request.getJSONArray("tags").put(new JSONArray().put("e").put("1".repeat(64)));
        tags.put(2, new JSONArray().put("description").put(request.toString()));
        tags.put(new JSONArray().put("e").put("2".repeat(64)));
        assertFalse(ZapReceiptGate.allows(event, ZAPPERS));

        tags.put(tags.length() - 1, new JSONArray().put("e").put("1".repeat(64)));
        assertTrue(ZapReceiptGate.allows(event, ZAPPERS));
    }

    @Test
    public void dropsReceiptWithoutARequest() throws Exception {
        JSONObject event = new JSONObject()
                .put("kind", 9735)
                .put("pubkey", ZAPPER)
                .put("tags", new JSONArray().put(new JSONArray().put("p").put(USER)));
        assertFalse(ZapReceiptGate.allows(event, ZAPPERS));
    }

    @Test
    public void passesOtherKinds() throws Exception {
        assertTrue(ZapReceiptGate.allows(new JSONObject().put("kind", 7).put("pubkey", ATTACKER), Collections.emptySet()));
    }
}

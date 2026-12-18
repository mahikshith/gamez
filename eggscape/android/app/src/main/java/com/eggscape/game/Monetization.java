package com.eggscape.game;

import android.app.Activity;
import android.webkit.WebView;

import androidx.annotation.NonNull;

import com.android.billingclient.api.AcknowledgePurchaseParams;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.ConsumeParams;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;
import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.RequestConfiguration;
import com.google.android.gms.ads.interstitial.InterstitialAd;
import com.google.android.gms.ads.interstitial.InterstitialAdLoadCallback;
import com.google.android.gms.ads.rewarded.RewardedAd;
import com.google.android.gms.ads.rewarded.RewardedAdLoadCallback;
import com.google.android.gms.ads.rewardedinterstitial.RewardedInterstitialAd;
import com.google.android.gms.ads.rewardedinterstitial.RewardedInterstitialAdLoadCallback;
import com.google.android.ump.ConsentInformation;
import com.google.android.ump.ConsentRequestParameters;
import com.google.android.ump.UserMessagingPlatform;

import org.json.JSONArray;
import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;
import java.util.ArrayList;

import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Ads (AdMob) and in-app products (Play Billing) for the web game. The game's policy and the product table live in
 * src/ads.js and src/economy.js; this class only shows and sells what it is asked to, and answers through
 * window.__eggAd(id, ok) / window.__eggBuy(id, ok, state) / window.__eggGrant(sku, token) / window.__eggPrice(sku, price) /
 * window.__eggStore(json list of the one-time products Play lists now; refunds, see src/guard.js).
 *
 * Money safety: every PURCHASED purchase is handed to window.__eggGrant first. Only when that returns true (the game
 * saved it; it is idempotent per purchase token) is a consumable consumed or a non-consumable acknowledged. A purchase
 * the page could not take (not loaded yet, a crash) stays unconsumed and is granted by the next restore(), which runs
 * on every billing connect and every game start. PENDING purchases are never granted until Play reports them PURCHASED.
 *
 * Ad ids come from app/build.gradle: Google's public TEST ids (always fill, never pay) in every tester APK, the real
 * Okey Yolkey ids only in the store build (gradle -PstoreAds). Before a store release also
 * create every product in CONSUMABLE / ONE_TIME in the Play Console (one-time products, the ids exactly as below).
 */
public class Monetization {
    static final String REWARDED_UNIT = BuildConfig.AD_REWARDED; // real only with -PstoreAds
    // 2026-12-15 (mykee 13:46): the bonus break, a rewarded interstitial (the game shows its own intro card with No thanks first)
    static final String REWARDED_INTER_UNIT = "ca-app-pub-3940256099942544/5354046379"; // TEST id
    static final String INTERSTITIAL_UNIT = BuildConfig.AD_INTERSTITIAL; // real only with -PstoreAds; test = Google's VIDEO interstitial (2026-12-15: the still-picture test id 1033173712 made every break look like a banner; the real unit: AdMob ad type Video)
    static final String PREMIUM_SKU = "eggscape_premium";
    /** bought again and again: consumed after the grant (keep in sync with IAP in src/economy.js) */
    static final Set<String> CONSUMABLE = new HashSet<>(Arrays.asList(
            "coins_250", "coins_850", "coins_1500", "coins_3300", "bundle_helper", "egg_bank"));
    /** bought once: acknowledged after the grant, given back by restore() */
    static final Set<String> ONE_TIME = new HashSet<>(Arrays.asList(
            "starter_nest", PREMIUM_SKU, "eggscape_collector"));
    /**
     * Security: the app's licence key (Play Console > Monetize with Play > Monetization setup > Licensing, the base64 RSA
     * public key). When set, a purchase is granted only if Google's signature over it checks out, which stops fake-billing
     * apps from minting coins. There is no game server, so this is the strongest check available on the device.
     * 0.8.17: while it is empty, only a debuggable build (the proof / test APK) treats purchases as verified; a release
     * build refuses every purchase (nothing is granted, nothing acknowledged) until the key is pasted here.
     */
    static final String PLAY_LICENSE_KEY = "";
    private static final String PREFS = "egg_money", PREF_CHILD = "childSafe";

    private final Activity act;
    private final WebView web;
    private volatile RewardedAd rewarded; // read from the JS bridge thread too (adReady)
    private InterstitialAd interstitial;
    private RewardedInterstitialAd bonus;
    private boolean loadingBonus;
    private volatile boolean loadingRewarded;
    private boolean loadingInterstitial;
    private long lastRewardedTry;
    /** a debuggable build (the proof APK): test purchases count as verified while PLAY_LICENSE_KEY is empty */
    private final boolean debug;
    private BillingClient billing;
    /** start() has run; the ads SDK has answered (no ad is asked for before that) */
    private volatile boolean started, adsUp;
    private final Map<String, ProductDetails> products = new HashMap<>();
    private String buyId, buySku;
    /** the ad on screen now (its JS id) and its answer so far: the watchdog in onHostResume() answers for it if the ad's
     *  screen went away without a dismiss callback */
    private String showingId;
    private boolean[] showingOk;

    Monetization(Activity act, WebView web) {
        this.act = act;
        this.web = web;
        this.debug = (act.getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0;
    }

    /**
     * 0.8.21 (mykee: the opening "stutters for 5 to 6 seconds"): ads and billing used to start here in the constructor, in
     * the app's first second, on the main thread, while the page was loading and its opening was playing. They start now
     * when the page says its opening is over (Bridge.booted), or a few seconds after the page has loaded if it never says
     * so. The ads SDK is initialized on its own thread (Google's advice); its callbacks come back to the main thread.
     * Call on the main thread; safe to call more than once.
     */
    void start() {
        if (started) return;
        started = true;
        final boolean child = act.getSharedPreferences(PREFS, Activity.MODE_PRIVATE).getBoolean(PREF_CHILD, false);
        // 2026-12-08 (the ads plan: consent): Google's consent message (UMP) first, where the law asks for one (the EEA, the
        // UK, Switzerland). Its text and look are set in the AdMob console (Privacy & messaging). Ads start once consent
        // allows them, or at once where no message is needed; a failed check never blocks the game (ads start anyway in
        // the non-personalised way the SDK picks). A child-safe player is tagged under the age of consent.
        try {
            consent = UserMessagingPlatform.getConsentInformation(act);
            ConsentRequestParameters params = new ConsentRequestParameters.Builder().setTagForUnderAgeOfConsent(child).build();
            consent.requestConsentInfoUpdate(act, params,
                    () -> UserMessagingPlatform.loadAndShowConsentFormIfRequired(act, err -> initAds(child)),
                    err -> initAds(child));
            if (consent.canRequestAds()) initAds(child); // (consent given on an earlier day: no wait)
        } catch (Throwable t) { initAds(child); }
        try {
            billing = BillingClient.newBuilder(act)
                    .setListener(this::onPurchases)
                    .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
                    .build();
            connectBilling();
        } catch (Throwable t) { billing = null; }
    }

    private ConsentInformation consent;
    private boolean adsInit;
    private synchronized void initAds(final boolean child) {
        if (adsInit) return;
        adsInit = true;
        new Thread(() -> {
            try {
                // a child-safe player (the game's age question) keeps child-directed ad requests from the very first ad
                applyChildSafe(child);
                MobileAds.initialize(act, status -> act.runOnUiThread(() -> { adsUp = true; loadRewarded(); loadInterstitial(); loadBonus(); }));
            } catch (Throwable t) { /* ads are optional: the game still runs */ }
        }, "egg-ads-init").start();
    }
    /** the player may change their ad consent (Settings > Ad privacy) where the law asks for that choice */
    boolean privacyRequired() {
        try { return consent != null && consent.getPrivacyOptionsRequirementStatus() == ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED; } catch (Throwable t) { return false; }
    }
    void privacyOptions() {
        act.runOnUiThread(() -> { try { UserMessagingPlatform.showPrivacyOptionsForm(act, err -> { }); } catch (Throwable t) { /* optional */ } });
    }

    static boolean known(String sku) { return CONSUMABLE.contains(sku) || ONE_TIME.contains(sku); }

    // ------------------------------------------------------------------ JS answers
    private void js(String code) { act.runOnUiThread(() -> web.evaluateJavascript("(function(){try{" + code + "}catch(e){}})()", null)); }
    /** a JS string literal: JSONObject.quote escapes quotes, backslashes, newlines and U+2028/2029 (no injection, no syntax break) */
    private static String q(String s) { return JSONObject.quote(s == null ? "" : s); }
    private void adResult(String id, boolean ok) { js("window.__eggAd&&window.__eggAd(" + q(id) + "," + ok + ")"); }
    private void buyResult(String id, boolean ok, String state) { js("window.__eggBuy&&window.__eggBuy(" + q(id) + "," + ok + "," + q(state) + ")"); }

    /** asks the page to grant one product; then(true) only once the game saved it */
    private interface Done { void run(boolean ok); }
    private void grantJs(String sku, String token, boolean again, Done then) {
        // again: a one-time product Play says we already acknowledged (a reinstall, a cleared save): give the unlock back,
        // but never pay its coins and boosts a second time
        String code = "(function(){try{return !!(window.__eggGrant&&window.__eggGrant(" + q(sku) + "," + q(token) + "," + again + "))}catch(e){return false}})()";
        act.runOnUiThread(() -> web.evaluateJavascript(code, v -> then.run("true".equals(v))));
    }

    // ------------------------------------------------------------------ child-safe ads (src/offers.js age question)
    void setChildSafe(boolean on) {
        act.getSharedPreferences(PREFS, Activity.MODE_PRIVATE).edit().putBoolean(PREF_CHILD, on).apply();
        if (!started) return; // start() reads the saved answer
        act.runOnUiThread(() -> {
            try {
                applyChildSafe(on);
                // ads already loaded were requested without the tag: drop them and load new ones
                rewarded = null; interstitial = null;
                loadRewarded(); loadInterstitial(); loadBonus();
            } catch (Throwable t) { /* ads are optional */ }
        });
    }

    private static void applyChildSafe(boolean on) {
        RequestConfiguration.Builder b = MobileAds.getRequestConfiguration().toBuilder()
                .setTagForChildDirectedTreatment(on ? RequestConfiguration.TAG_FOR_CHILD_DIRECTED_TREATMENT_TRUE
                        : RequestConfiguration.TAG_FOR_CHILD_DIRECTED_TREATMENT_UNSPECIFIED);
        if (on) b.setMaxAdContentRating(RequestConfiguration.MAX_AD_CONTENT_RATING_G);
        MobileAds.setRequestConfiguration(b.build());
    }

    // ------------------------------------------------------------------ ads
    /**
     * 0.8.17: is a rewarded ad loaded right now? The page shows its video buttons in their offline state while not (no
     * signal, no fill). A load that failed is tried again here, at most every 20 s (offline it fails at once).
     */
    boolean adReady() {
        if (!adsUp) return false;
        if (rewarded == null && !loadingRewarded && System.currentTimeMillis() - lastRewardedTry > 20000) loadRewarded();
        return rewarded != null;
    }

    /** 2026-12-08 an ad break is loaded (the game shows its short "Ad break" card only when one is) */
    boolean interReady() {
        if (!adsUp) return false;
        if (interstitial == null && !loadingInterstitial) loadInterstitial();
        return interstitial != null;
    }

    /** 2026-12-15 a bonus break (rewarded interstitial) is loaded */
    boolean bonusReady() {
        if (!adsUp) return false;
        if (bonus == null && !loadingBonus) loadBonus();
        return bonus != null;
    }

    private void loadBonus() {
        if (!adsUp || bonus != null || loadingBonus) return;
        loadingBonus = true;
        act.runOnUiThread(() -> RewardedInterstitialAd.load(act, REWARDED_INTER_UNIT, new AdRequest.Builder().build(), new RewardedInterstitialAdLoadCallback() {
            @Override public void onAdLoaded(@NonNull RewardedInterstitialAd ad) { bonus = ad; loadingBonus = false; }
            @Override public void onAdFailedToLoad(@NonNull LoadAdError e) { bonus = null; loadingBonus = false; }
        }));
    }

    /** the bonus break: answers true only when Google reported the reward (watched to the end) */
    void showBonusBreak(String id) {
        act.runOnUiThread(() -> {
            RewardedInterstitialAd ad = bonus;
            if (ad == null) { adResult(id, false); loadBonus(); return; }
            bonus = null;
            final boolean[] earned = { false };
            showingId = id; showingOk = earned;
            ad.setFullScreenContentCallback(new FullScreenContentCallback() {
                @Override public void onAdDismissedFullScreenContent() { adDone(id, earned[0]); loadBonus(); }
                @Override public void onAdFailedToShowFullScreenContent(@NonNull AdError e) { adDone(id, false); loadBonus(); }
            });
            ad.show(act, reward -> earned[0] = true);
        });
    }

    private void loadRewarded() {
        if (!adsUp || rewarded != null || loadingRewarded) return;
        loadingRewarded = true;
        lastRewardedTry = System.currentTimeMillis();
        act.runOnUiThread(() -> RewardedAd.load(act, REWARDED_UNIT, new AdRequest.Builder().build(), new RewardedAdLoadCallback() {
            @Override public void onAdLoaded(@NonNull RewardedAd ad) { rewarded = ad; loadingRewarded = false; }
            @Override public void onAdFailedToLoad(@NonNull LoadAdError e) { rewarded = null; loadingRewarded = false; }
        }));
    }

    private void loadInterstitial() {
        if (!adsUp || interstitial != null || loadingInterstitial) return;
        loadingInterstitial = true;
        act.runOnUiThread(() -> InterstitialAd.load(act, INTERSTITIAL_UNIT, new AdRequest.Builder().build(), new InterstitialAdLoadCallback() {
            @Override public void onAdLoaded(@NonNull InterstitialAd ad) { interstitial = ad; loadingInterstitial = false; }
            @Override public void onAdFailedToLoad(@NonNull LoadAdError e) { interstitial = null; loadingInterstitial = false; }
        }));
    }

    /** an ad is over: answer the page once (the dismiss callback and the watchdog may both try) */
    private void adDone(String id, boolean ok) {
        if (id.equals(showingId)) { showingId = null; showingOk = null; }
        adResult(id, ok);
    }

    /**
     * 0.8.1 (mykee: a test ad left "no option to go back"): the game came back to the front. If an ad was showing and its
     * dismiss callback has not come within 1.5 s, its screen was dropped (the app reopened from its icon, the system
     * cleaned it up): answer for it so the game never waits on an ad that is gone. A rewarded ad pays only if Google
     * already reported the reward.
     */
    /** a full-screen ad is up (MainActivity must not freeze WebView timers: that would freeze the ad too) */
    boolean adShowing() { return showingId != null; }

    void onHostResume() {
        final String id = showingId;
        if (id == null) { if (started) restore(); return; } // Play's guide: query purchases on every resume (pending ones, refunds)
        web.postDelayed(() -> {
            if (!id.equals(showingId)) return;
            boolean ok = showingOk != null && showingOk[0];
            adDone(id, ok);
            loadRewarded(); loadInterstitial(); loadBonus();
        }, 1500);
    }

    void showRewarded(String tag, String id) {
        act.runOnUiThread(() -> {
            RewardedAd ad = rewarded;
            if (ad == null) { adResult(id, false); loadRewarded(); return; }
            rewarded = null;
            final boolean[] earned = { false };
            showingId = id; showingOk = earned;
            ad.setFullScreenContentCallback(new FullScreenContentCallback() {
                @Override public void onAdDismissedFullScreenContent() { adDone(id, earned[0]); loadRewarded(); }
                @Override public void onAdFailedToShowFullScreenContent(@NonNull AdError e) { adDone(id, false); loadRewarded(); }
            });
            ad.show(act, reward -> earned[0] = true);
        });
    }

    void showInterstitial(String id) {
        act.runOnUiThread(() -> {
            InterstitialAd ad = interstitial;
            if (ad == null) { adResult(id, false); loadInterstitial(); return; }
            interstitial = null;
            showingId = id; showingOk = new boolean[] { true };
            ad.setFullScreenContentCallback(new FullScreenContentCallback() {
                @Override public void onAdDismissedFullScreenContent() { adDone(id, true); loadInterstitial(); }
                @Override public void onAdFailedToShowFullScreenContent(@NonNull AdError e) { adDone(id, false); loadInterstitial(); }
            });
            ad.show(act);
        });
    }

    // ------------------------------------------------------------------ in-app products (Play Billing)
    private void connectBilling() {
        if (billing == null) return;
        billing.startConnection(new BillingClientStateListener() {
            @Override public void onBillingSetupFinished(@NonNull BillingResult r) {
                if (r.getResponseCode() != BillingClient.BillingResponseCode.OK) return;
                queryProducts();
                restore();
            }
            @Override public void onBillingServiceDisconnected() { /* reconnect on the next call */ }
        });
    }

    /** every product's details (needed to launch a purchase) and its localized price, sent to the page */
    private void queryProducts() {
        if (billing == null) return;
        List<QueryProductDetailsParams.Product> list = new ArrayList<>();
        for (Set<String> set : Arrays.asList(CONSUMABLE, ONE_TIME))
            for (String sku : set) list.add(QueryProductDetailsParams.Product.newBuilder().setProductId(sku).setProductType(BillingClient.ProductType.INAPP).build());
        // Billing Library 8 (Play requires 8+ from 2026-08-31): the answer comes as a QueryProductDetailsResult
        billing.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder().setProductList(list).build(), (r, res) -> {
            List<ProductDetails> details = res == null ? null : res.getProductDetailsList();
            if (r.getResponseCode() != BillingClient.BillingResponseCode.OK || details == null) return;
            for (ProductDetails d : details) {
                synchronized (products) { products.put(d.getProductId(), d); }
                ProductDetails.OneTimePurchaseOfferDetails o = d.getOneTimePurchaseOfferDetails();
                // 2026-12-18 regional prices: the amount (micros) and the currency too, for the "Only X more" lines and the spend log
                if (o != null) js("window.__eggPrice&&window.__eggPrice(" + q(d.getProductId()) + "," + q(o.getFormattedPrice()) + "," + o.getPriceAmountMicros() + "," + q(o.getPriceCurrencyCode()) + ")");
            }
            if (!details.isEmpty()) restore(); // the products are known now: the store's list can be sent (sendOwned)
        });
    }

    void restore() { restore(null); }

    /**
     * Every purchase Play still knows: non-consumables are granted again (their entitlement; the game pays coins only
     * for a token it has not seen), and consumables left unconsumed (an app killed mid-grant) are granted and consumed.
     */
    private void restore(Runnable after) {
        if (!started) { if (after != null) after.run(); return; } // start() connects and restores
        if (billing == null || !billing.isReady()) { connectBilling(); if (after != null) after.run(); return; }
        billing.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build(), (r, list) -> {
            if (r.getResponseCode() == BillingClient.BillingResponseCode.OK && list != null) {
                for (Purchase p : list) handle(p, null);
                sendOwned(list);
            }
            if (after != null) after.run();
        });
    }

    /**
     * 0.8.17 refunds: the full set of one-time products Play lists for this account, sent to the page after a SUCCESSFUL
     * query only (the caller checked OK). Not sent while Play does not know this app's products (a proof build without
     * them: a test unlock must never be taken away by an empty list), nor from a release build without the licence key
     * (nothing there can be verified). The page takes a purchase back only after two such lists an hour apart.
     */
    private void sendOwned(List<Purchase> list) {
        if (PLAY_LICENSE_KEY.isEmpty() && !debug) return;
        synchronized (products) { if (products.isEmpty()) return; }
        Set<String> owned = new HashSet<>();
        for (Purchase p : list) {
            if (!verified(p)) continue;
            for (String s : p.getProducts()) if (ONE_TIME.contains(s)) owned.add(s);
        }
        JSONArray a = new JSONArray();
        for (String s : owned) a.put(s);
        js("window.__eggStore&&window.__eggStore(" + q(a.toString()) + ")");
    }

    void buy(String sku, String id) {
        act.runOnUiThread(() -> {
            if (!started) start();
            ProductDetails d;
            synchronized (products) { d = products.get(sku); }
            if (billing == null || !billing.isReady() || d == null || !known(sku) || buyId != null) {
                buyResult(id, false, "");
                if (billing == null || !billing.isReady()) connectBilling(); else if (d == null) queryProducts();
                return;
            }
            buyId = id; buySku = sku;
            BillingFlowParams f = BillingFlowParams.newBuilder().setProductDetailsParamsList(java.util.Collections.singletonList(
                    BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(d).build())).build();
            BillingResult r = billing.launchBillingFlow(act, f);
            if (r.getResponseCode() != BillingClient.BillingResponseCode.OK) answerBuy(false, "");
        });
    }

    private void answerBuy(boolean ok, String state) {
        act.runOnUiThread(() -> {
            if (buyId == null) return;
            String id = buyId;
            buyId = null; buySku = null;
            buyResult(id, ok, state);
        });
    }

    private void onPurchases(@NonNull BillingResult r, List<Purchase> list) {
        int code = r.getResponseCode();
        final String sku = buySku;
        if (code == BillingClient.BillingResponseCode.OK && list != null) {
            boolean mine = false;
            for (Purchase p : list) {
                boolean forBuy = sku != null && p.getProducts().contains(sku);
                if (p.getPurchaseState() == Purchase.PurchaseState.PENDING) { if (forBuy) { mine = true; answerBuy(false, "pending"); } continue; }
                if (forBuy) { mine = true; handle(p, ok -> answerBuy(ok, ok ? "" : "error")); }
                else handle(p, null);
            }
            if (!mine) answerBuy(false, "");
        } else if (code == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED) {
            // owned already (a one-time product, or a consumable whose grant never finished): restore grants it again
            restore(() -> answerBuy(true, ""));
        } else answerBuy(false, code == BillingClient.BillingResponseCode.USER_CANCELED ? "cancel" : "");
    }

    /** grant one PURCHASED purchase through the page, then consume / acknowledge it once the page saved it */
    private void handle(Purchase p, Done then) {
        if (p.getPurchaseState() != Purchase.PurchaseState.PURCHASED) { if (then != null) then.run(false); return; }
        List<String> skus = new ArrayList<>();
        for (String s : p.getProducts()) if (known(s)) skus.add(s);
        if (skus.isEmpty() || !verified(p)) { if (then != null) then.run(false); return; } // a forged purchase is never granted nor acknowledged
        final int[] left = { skus.size() };
        final boolean[] all = { true };
        for (String sku : skus) grantJs(sku, p.getPurchaseToken(), ONE_TIME.contains(sku) && p.isAcknowledged(), ok -> {
            if (!ok) all[0] = false;
            if (--left[0] > 0) return;
            if (all[0]) settle(p, skus);
            if (then != null) then.run(all[0]);
        });
    }

    private void settle(Purchase p, List<String> skus) {
        if (billing == null) return;
        boolean consumable = false;
        for (String s : skus) if (CONSUMABLE.contains(s)) consumable = true;
        if (consumable) billing.consumeAsync(ConsumeParams.newBuilder().setPurchaseToken(p.getPurchaseToken()).build(), (r, token) -> { });
        else if (!p.isAcknowledged())
            billing.acknowledgePurchase(AcknowledgePurchaseParams.newBuilder().setPurchaseToken(p.getPurchaseToken()).build(), r -> { });
    }

    /** Google's RSA signature over the purchase JSON, checked with the app's licence key. Key empty: only a debuggable
     *  (proof / test) build accepts purchases; a release build refuses them all. */
    private boolean verified(Purchase p) {
        if (PLAY_LICENSE_KEY.isEmpty()) return debug;
        try {
            PublicKey key = KeyFactory.getInstance("RSA").generatePublic(new X509EncodedKeySpec(android.util.Base64.decode(PLAY_LICENSE_KEY, android.util.Base64.DEFAULT)));
            Signature sig = Signature.getInstance("SHA1withRSA");
            sig.initVerify(key);
            sig.update(p.getOriginalJson().getBytes(StandardCharsets.UTF_8));
            return sig.verify(android.util.Base64.decode(p.getSignature(), android.util.Base64.DEFAULT));
        } catch (Exception e) { return false; }
    }
}

package com.blockz.arena.survival;

import android.app.Activity;
import android.content.res.Configuration;
import android.os.Bundle;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.ValueCallback;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.TextView;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;

/** An offline host for the same Vite entry point used on Windows and the web. */
public final class MainActivity extends Activity {
    private static final String ASSET_HOST = "appassets.androidplatform.net";
    private static final String START_URL = "https://" + ASSET_HOST + "/";
    private static final String PAUSE_JS =
        "(function(){const g=window.__game;if(g&&g.state==='playing')g.togglePause()})()";
    private static final String BACK_JS =
        "(function(){const g=window.__game;" +
        "if(!g||g.state==='title'||g.state==='gameover'||" +
        "(g.state==='profile'&&!g.profiles.current))return false;" +
        "window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape'}));" +
        "window.dispatchEvent(new KeyboardEvent('keyup',{key:'Escape',code:'Escape'}));" +
        "return true})()";
    private WebView web;
    private boolean backgrounded;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(0xFF080C16);
        web.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        // No Java JavaScript bridge, no file:// origin, and no outbound network.
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setBlockNetworkLoads(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setBuiltInZoomControls(false);
        settings.setSupportZoom(false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return true; // this single-screen game never navigates the WebView
            }

            @Override public void onPageFinished(WebView view, String url) {
                if (backgrounded) view.evaluateJavascript(PAUSE_JS, null);
                applyFullscreen();
            }
        });
        setContentView(web);
        applyFullscreen();
        try (InputStream input = getAssets().open("game/index.html");
             ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            int count;
            while ((count = input.read(buffer)) != -1) bytes.write(buffer, 0, count);
            // The HTTPS origin provides dependable DOM storage for local profiles.
            // Unlike loadUrl(), this never requests the origin over a network.
            // All JS and CSS are bundled in the document (no module downloads).
            web.loadDataWithBaseURL(START_URL, bytes.toString(StandardCharsets.UTF_8.name()),
                "text/html", "UTF-8", START_URL);
        } catch (IOException missingBuild) {
            TextView error = new TextView(this);
            error.setText("BlockZ Blackout Campaign: game files could not be opened.");
            error.setPadding(24, 24, 24, 24);
            setContentView(error);
        }
    }

    private void applyFullscreen() {
        WindowInsetsController c = getWindow().getInsetsController();
        if (c != null) {
            c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            c.hide(WindowInsets.Type.systemBars());
        }
    }

    @Override public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) applyFullscreen();
    }

    @Override public void onConfigurationChanged(Configuration configuration) {
        super.onConfigurationChanged(configuration);
        applyFullscreen();
    }

    @Override public void onBackPressed() {
        if (web == null) { super.onBackPressed(); return; }
        web.evaluateJavascript(BACK_JS, new ValueCallback<String>() {
            @Override public void onReceiveValue(String handled) {
                if (!"true".equals(handled) && !isFinishing()) moveTaskToBack(true);
                else applyFullscreen();
            }
        });
    }

    @Override protected void onPause() {
        backgrounded = true;
        if (web != null) {
            web.evaluateJavascript(PAUSE_JS, null);
            // Android posts the JS frame before calling onPause on the web view.
            web.post(new Runnable() {
                @Override public void run() { if (backgrounded && web != null) web.onPause(); }
            });
        }
        super.onPause();
    }

    @Override protected void onResume() {
        super.onResume();
        backgrounded = false;
        if (web != null) web.onResume();
        applyFullscreen();
    }

    @Override protected void onDestroy() {
        if (web != null) {
            android.view.ViewParent parent = web.getParent();
            if (parent instanceof android.view.ViewGroup) ((android.view.ViewGroup) parent).removeView(web);
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}

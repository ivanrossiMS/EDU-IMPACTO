package br.com.impactoedu.agenda;

import android.content.Intent;
import android.content.res.ColorStateList;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.DownloadListener;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import androidx.activity.EdgeToEdge;
import androidx.activity.SystemBarStyle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final String TAG = "ImpactoEdu";
    private static final int DARK_SYSTEM_BAR_COLOR = 0xFF0A0F24;
    private static final String OFFLINE_RETRY_URL = "file:///android_asset/public/offline-retry.html";

    private final Handler startupHandler = new Handler(Looper.getMainLooper());
    private boolean initialLoadCompleted = false;
    private View startupOverlayView = null;
    private Runnable startupPollRunnable = null;
    private Runnable startupShowOverlayRunnable = null;
    private Runnable startupTimeoutRunnable = null;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        EdgeToEdge.enable(
            this,
            SystemBarStyle.dark(DARK_SYSTEM_BAR_COLOR),
            SystemBarStyle.dark(DARK_SYSTEM_BAR_COLOR)
        );
        CrashHandler.init(this);

        try {
            registerPlugin(NativeSettingsPlugin.class);
        } catch (Throwable t) {
            Log.e(TAG, "Falha ao registrar NativeSettingsPlugin: " + t.getMessage(), t);
        }

        try {
            super.onCreate(savedInstanceState);
            if (this.bridge != null && this.bridge.getWebView() != null) {
                this.bridge.getWebView().setBackgroundColor(0xFF0A0F24);
                this.bridge.getWebView().setDownloadListener(new DownloadListener() {
                    @Override
                    public void onDownloadStart(
                        String url,
                        String userAgent,
                        String contentDisposition,
                        String mimetype,
                        long contentLength
                    ) {
                        try {
                            if (url != null && (url.startsWith("http://") || url.startsWith("https://"))) {
                                Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                                startActivity(intent);
                            }
                        } catch (Throwable dlErr) {
                            Log.e(TAG, "Falha ao abrir download externo: " + dlErr.getMessage(), dlErr);
                        }
                    }
                });
                attachStartupWatchdog(this.bridge.getWebView());
            }
        } catch (Throwable t) {
            Log.e(TAG, "FATAL EXCEPTION no super.onCreate: " + t.getMessage(), t);
            CrashHandler.showCrash(this, t);
        }
    }

    private void attachStartupWatchdog(final WebView webView) {
        startupPollRunnable = new Runnable() {
            @Override
            public void run() {
                if (initialLoadCompleted || isFinishing() || isDestroyed()) return;
                String currentUrl = webView.getUrl();
                int progress = webView.getProgress();
                if (progress >= 100 && currentUrl != null && !currentUrl.isEmpty()) {
                    completeInitialStartup();
                    return;
                }
                startupHandler.postDelayed(this, 400);
            }
        };
        startupHandler.postDelayed(startupPollRunnable, 400);

        startupShowOverlayRunnable = new Runnable() {
            @Override
            public void run() {
                if (initialLoadCompleted || isFinishing() || isDestroyed()) return;
                if (webView.getProgress() < 100) {
                    presentStartupOverlay();
                }
            }
        };
        startupHandler.postDelayed(startupShowOverlayRunnable, 2500);

        startupTimeoutRunnable = new Runnable() {
            @Override
            public void run() {
                if (initialLoadCompleted || isFinishing() || isDestroyed()) return;
                String currentUrl = webView.getUrl();
                if (currentUrl != null && currentUrl.contains("offline-retry.html")) {
                    completeInitialStartup();
                    return;
                }
                if (webView.getProgress() < 100 || currentUrl == null || currentUrl.isEmpty()) {
                    Log.w(TAG, "Watchdog Android (12s): carregamento inicial travado, abrindo offline-retry.html");
                    webView.stopLoading();
                    webView.loadUrl(OFFLINE_RETRY_URL);
                    completeInitialStartup();
                }
            }
        };
        startupHandler.postDelayed(startupTimeoutRunnable, 12000);
    }

    private void presentStartupOverlay() {
        if (startupOverlayView != null) return;
        ViewGroup root = findViewById(android.R.id.content);
        if (root == null) return;

        FrameLayout overlay = new FrameLayout(this);
        overlay.setBackgroundColor(DARK_SYSTEM_BAR_COLOR);
        overlay.setAlpha(0f);

        LinearLayout container = new LinearLayout(this);
        container.setOrientation(LinearLayout.VERTICAL);
        container.setGravity(Gravity.CENTER_HORIZONTAL);

        ProgressBar progressBar = new ProgressBar(this);
        progressBar.setIndeterminateTintList(ColorStateList.valueOf(0xFF60A5FA));

        TextView label = new TextView(this);
        label.setText("Conectando ao Impacto Edu...");
        label.setTextColor(0xFF94A3B8);
        label.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        label.setPadding(0, 24, 0, 0);

        container.addView(progressBar, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        ));
        container.addView(label, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        ));

        FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            Gravity.CENTER
        );
        overlay.addView(container, params);
        root.addView(overlay, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));

        startupOverlayView = overlay;
        overlay.animate().alpha(1f).setDuration(250).start();
    }

    private void completeInitialStartup() {
        if (initialLoadCompleted) return;
        initialLoadCompleted = true;
        if (startupPollRunnable != null) startupHandler.removeCallbacks(startupPollRunnable);
        if (startupShowOverlayRunnable != null) startupHandler.removeCallbacks(startupShowOverlayRunnable);
        if (startupTimeoutRunnable != null) startupHandler.removeCallbacks(startupTimeoutRunnable);

        if (startupOverlayView != null) {
            final View overlay = startupOverlayView;
            startupOverlayView = null;
            overlay.animate().alpha(0f).setDuration(250).withEndAction(new Runnable() {
                @Override
                public void run() {
                    if (overlay.getParent() instanceof ViewGroup) {
                        ((ViewGroup) overlay.getParent()).removeView(overlay);
                    }
                }
            }).start();
        }
    }

    @Override
    public void onDestroy() {
        if (startupPollRunnable != null) startupHandler.removeCallbacks(startupPollRunnable);
        if (startupShowOverlayRunnable != null) startupHandler.removeCallbacks(startupShowOverlayRunnable);
        if (startupTimeoutRunnable != null) startupHandler.removeCallbacks(startupTimeoutRunnable);
        super.onDestroy();
    }
}

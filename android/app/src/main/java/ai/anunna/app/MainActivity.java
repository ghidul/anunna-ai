package ai.anunna.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

public class MainActivity extends Activity {

    private static final String PREFS = "anunna";
    private static final String KEY_URL = "server_url";
    private static final String DEFAULT_URL = "https://anunna-ai.onrender.com";
    private static final String APP_VERSION = "1.6";
    private static final int FILE_REQUEST = 41;

    private WebView web;
    private Button reset;
    private ProgressBar bar;
    private TextView status;
    private ValueCallback<Uri[]> pendingFiles;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private boolean loaded;
    private String webViewVersion = "?";
    private final java.util.ArrayList<String> log = new java.util.ArrayList<>();
    private String lastHttpError = "";
    private int attempt;
    private final Runnable watchdog = () -> {
        if (!loaded) retry();
    };

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.parseColor("#0b0b12"));

        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setBackgroundColor(Color.parseColor("#15151f"));
        header.setPadding(dp(12), dp(4), dp(4), dp(4));

        TextView title = new TextView(this);
        title.setText("Anunna AI  ·  1.5");
        title.setTextColor(Color.parseColor("#f2f2f7"));
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        header.addView(title, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        Button info = new Button(this);
        info.setText("i");
        info.setAllCaps(false);
        info.setOnClickListener(v -> showDiagnostics());
        header.addView(info);

        Button server = new Button(this);
        server.setText("Server");
        server.setAllCaps(false);
        server.setOnClickListener(v -> askServer());
        header.addView(server);

        bar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        bar.setMax(100);

        reset = new Button(this);
        reset.setText("Server implicit");
        reset.setAllCaps(false);
        reset.setVisibility(View.GONE);
        reset.setOnClickListener(v -> {
            prefs().edit().remove(KEY_URL).apply();
            reset.setVisibility(View.GONE);
            open(DEFAULT_URL);
        });

        status = new TextView(this);
        status.setTextColor(Color.parseColor("#9aa0b4"));
        status.setPadding(dp(14), dp(14), dp(14), dp(14));
        status.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        status.setText("Se conectează… dacă serverul dormea, pornirea durează până la 30 de secunde.");
        status.setOnClickListener(v -> {
            status.setVisibility(View.GONE);
            web.setVisibility(View.VISIBLE);
            bar.setVisibility(View.VISIBLE);
            web.reload();
        });

        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#0b0b12"));

        root.addView(header, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        root.addView(bar, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(3)));
        root.addView(reset, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        root.addView(status, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        root.addView(web, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        setContentView(root);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setUserAgentString(s.getUserAgentString() + " AnunnaApp/1.6");
        java.util.regex.Matcher m = java.util.regex.Pattern
                .compile("Chrome/([0-9]+)").matcher(s.getUserAgentString());
        if (m.find()) webViewVersion = m.group(1);
        title.setText("Anunna AI  ·  wv" + webViewVersion);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri target = request.getUrl();
                String appHost = Uri.parse(serverUrl()).getHost();
                if (target.getHost() != null && target.getHost().equals(appHost)) return false;
                startActivity(new Intent(Intent.ACTION_VIEW, target));
                return true;
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request,
                                            android.webkit.WebResourceResponse response) {
                if (request != null && request.isForMainFrame()) {
                    lastHttpError = "HTTP " + response.getStatusCode() + " " + request.getUrl();
                }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                loaded = true;
                handler.removeCallbacks(watchdog);
                bar.setVisibility(View.GONE);
                reset.setVisibility(View.GONE);
                status.setVisibility(View.GONE);
                web.setVisibility(View.VISIBLE);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && !request.isForMainFrame()) return;
                lastHttpError = error != null ? String.valueOf(error.getDescription()) : "eroare de rețea";
                retry();
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(android.webkit.ConsoleMessage message) {
                if (message != null && message.messageLevel() != android.webkit.ConsoleMessage.MessageLevel.LOG) {
                    log.add(message.messageLevel() + ": " + message.message().substring(
                            0, Math.min(160, message.message().length())));
                    while (log.size() > 8) log.remove(0);
                }
                return false;
            }

            @Override
            public void onProgressChanged(WebView view, int progress) {
                bar.setProgress(progress);
                if (progress >= 100) bar.setVisibility(View.GONE);
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                pendingFiles = callback;
                Intent pick = new Intent(Intent.ACTION_GET_CONTENT);
                pick.addCategory(Intent.CATEGORY_OPENABLE);
                pick.setType("*/*");
                pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                try {
                    startActivityForResult(Intent.createChooser(pick, "Attach file"), FILE_REQUEST);
                    return true;
                } catch (Exception e) {
                    pendingFiles = null;
                    return false;
                }
            }
        });

        open(serverUrl());
        handleIncoming(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIncoming(intent);
    }

    private void handleIncoming(Intent intent) {
        Uri data = intent != null ? intent.getData() : null;
        String raw = data != null ? data.toString() : null;
        if (raw == null && intent != null) raw = intent.getStringExtra(Intent.EXTRA_TEXT);
        if (raw == null) return;
        String candidate = raw.trim();
        if (!candidate.startsWith("http")) {
            int start = candidate.indexOf("http");
            if (start < 0) return;
            candidate = candidate.substring(start).trim();
        }
        prefs().edit().putString(KEY_URL, candidate).apply();
        open(candidate);
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private SharedPreferences prefs() {
        return getSharedPreferences(PREFS, MODE_PRIVATE);
    }

    private String serverUrl() {
        String saved = prefs().getString(KEY_URL, "");
        return saved.isEmpty() ? DEFAULT_URL : saved;
    }

    private void open(String url) {
        attempt = 0;
        load(url);
    }

    /** A sleeping free instance takes up to a minute to wake, so a slow load is retried, not failed. */
    private void load(String url) {
        loaded = false;
        attempt++;
        handler.removeCallbacks(watchdog);
        status.setVisibility(View.VISIBLE);
        status.setText(attempt == 1
                ? "Se conectează la " + url + " … dacă serverul dormea, pornirea durează până la un minut."
                : "Serverul pornește. Se reîncearcă (" + attempt + " din 3) …");
        bar.setVisibility(View.VISIBLE);
        web.setVisibility(View.GONE);
        web.loadUrl(url);
        handler.postDelayed(watchdog, 40_000);
    }

    private void retry() {
        handler.removeCallbacks(watchdog);
        if (attempt < 3) {
            load(serverUrl());
            return;
        }
        showFailure("Serverul nu a răspuns după " + attempt + " încercări.");
    }

    private void showDiagnostics() {
        StringBuilder sb = new StringBuilder();
        sb.append("Adresă: ").append(web.getUrl() != null ? web.getUrl() : serverUrl()).append('\n');
        sb.append("Aplicație: ").append(APP_VERSION).append('\n');
        sb.append("WebView: Chrome ").append(webViewVersion).append('\n');
        sb.append("Server salvat: ").append(serverUrl()).append('\n');
        sb.append("Încărcat: ").append(loaded ? "da" : "nu").append('\n');
        sb.append("Eroare HTTP: ").append(lastHttpError.isEmpty() ? "niciuna" : lastHttpError).append('\n');
        sb.append("Consolă: ").append(log.isEmpty() ? "gol" : "\n· " + String.join("\n· ", log));
        new AlertDialog.Builder(this)
                .setTitle("Diagnostic")
                .setMessage(sb.toString())
                .setPositiveButton("Închide", null)
                .setNeutralButton("Deschide în Chrome", (d, w) ->
                        startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(serverUrl()))))
                .show();
    }

    private void showFailure(String reason) {
        bar.setVisibility(View.GONE);
        web.setVisibility(View.GONE);
        status.setVisibility(View.VISIBLE);
        reset.setVisibility(View.VISIBLE);
        status.setText("Pagina nu s-a încărcat.\n\n" + reason
                + (lastHttpError.isEmpty() ? "" : "\n" + lastHttpError)
                + "\n\nServer: " + serverUrl()
                + "\nWebView: Chrome " + webViewVersion
                + "\n\nAtinge aici pentru reîncercare, butonul Server pentru altă adresă,"
                + " sau «Server implicit» ca să revii la adresa standard.");
    }

    private void askServer() {
        EditText input = new EditText(this);
        input.setSingleLine(true);
        input.setText(serverUrl());

        AlertDialog dialog = new AlertDialog.Builder(this)
                .setTitle("Server URL")
                .setMessage("Adresa instanței Anunna AI")
                .setView(input)
                .setPositiveButton("Conectează", null)
                .setNegativeButton("Anulează", null)
                .create();

        dialog.setOnShowListener(d -> dialog.getButton(AlertDialog.BUTTON_POSITIVE)
                .setOnClickListener(v -> {
                    String value = input.getText().toString().trim();
                    if (value.isEmpty()) return;
                    if (!value.startsWith("http")) value = "https://" + value;
                    prefs().edit().putString(KEY_URL, value).apply();
                    dialog.dismiss();
                    open(value);
                }));
        dialog.show();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == FILE_REQUEST && pendingFiles != null) {
            Uri[] result = null;
            if (resultCode == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    int count = data.getClipData().getItemCount();
                    result = new Uri[count];
                    for (int i = 0; i < count; i++) {
                        result[i] = data.getClipData().getItemAt(i).getUri();
                    }
                } else if (data.getData() != null) {
                    result = new Uri[]{data.getData()};
                }
            }
            pendingFiles.onReceiveValue(result);
            pendingFiles = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.getVisibility() == View.VISIBLE && web.canGoBack()) {
            web.goBack();
            return;
        }
        super.onBackPressed();
    }
}

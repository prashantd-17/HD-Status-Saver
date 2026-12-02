package app.hdstatussaver;

import android.app.AlertDialog;
import android.content.Intent;
import android.os.Bundle;
import android.text.method.ScrollingMovementMethod;
import android.widget.TextView;

import com.getcapacitor.BridgeActivity;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStreamReader;
import java.io.PrintWriter;
import java.util.Date;

import app.hdstatussaver.plugins.statussaver.StatusSaverPlugin;

/**
 * Capacitor host activity.
 *
 * The status engine is a first-party Kotlin plugin, registered before the bridge starts so
 * the web layer can call it as soon as the app boots.
 *
 * There is no crash-reporting service and there never will be: the crash log below is
 * written to app-private storage and shown to the user, on this device, exactly once. It
 * is the only way a tester without a PC and `adb` can tell us why a build died — which is
 * precisely what happened when the first APK closed on launch (SEC-12).
 */
public class MainActivity extends BridgeActivity {

    private static final String CRASH_FILE = "crash-last.txt";
    private static final String CRASH_TAG = "crash-";

    private boolean crashDialogShown = false;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        installCrashLog();
        registerPlugin(StatusSaverPlugin.class);
        super.onCreate(savedInstanceState);
    }

    @Override
    protected void onPostCreate(Bundle savedInstanceState) {
        super.onPostCreate(savedInstanceState);
        showLastCrash();
    }

    /**
     * Records the last uncaught exception in app-private storage.
     *
     * The previous handler is always invoked, so the normal force-close behaviour — and any
     * Play Console stack trace — is unchanged.
     */
    private void installCrashLog() {
        final Thread.UncaughtExceptionHandler previous =
            Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler(
            new Thread.UncaughtExceptionHandler() {
                @Override
                public void uncaughtException(Thread thread, Throwable error) {
                    try {
                        File file = new File(getFilesDir(), CRASH_FILE);
                        PrintWriter writer = new PrintWriter(file, "UTF-8");
                        writer.println(new Date().toString());
                        writer.println("Android " + android.os.Build.VERSION.RELEASE
                            + " (API " + android.os.Build.VERSION.SDK_INT + "), "
                            + android.os.Build.MANUFACTURER + " " + android.os.Build.MODEL);
                        error.printStackTrace(writer);
                        writer.close();
                    } catch (Throwable ignored) {
                        // Never mask the original crash with a logging failure.
                    }
                    if (previous != null) {
                        previous.uncaughtException(thread, error);
                    }
                }
            }
        );
    }

    /**
     * Shows the previous run's crash, once, with a way to share it. Everything is wrapped in
     * a catch-all: a diagnostic must never be the reason the app fails to start.
     */
    private void showLastCrash() {
        if (crashDialogShown) {
            return;
        }
        crashDialogShown = true;
        try {
            final File file = new File(getFilesDir(), CRASH_FILE);
            if (!file.exists()) {
                return;
            }
            final String trace = readFully(file);
            if (trace == null || trace.trim().isEmpty()) {
                return;
            }
            // Keep the trace on disk for later inspection, but show it only once.
            file.renameTo(new File(getFilesDir(), CRASH_TAG + System.currentTimeMillis() + ".txt"));

            final String report =
                "The app stopped unexpectedly last time. The reason is below and exists only"
                    + " on this device — nothing is uploaded anywhere.\n\n"
                    + trace;

            final TextView body = new TextView(this);
            body.setText(report);
            body.setTextIsSelectable(true);
            body.setMovementMethod(new ScrollingMovementMethod());
            final int padding = (int) (16 * getResources().getDisplayMetrics().density);
            body.setPadding(padding, padding, padding, padding);

            new AlertDialog.Builder(this)
                .setTitle("Previous crash")
                .setView(body)
                .setPositiveButton("Share", (dialog, which) -> shareReport(report))
                .setNegativeButton("Dismiss", null)
                .show();
        } catch (Throwable ignored) {
            // Diagnostics are best-effort.
        }
    }

    private void shareReport(String report) {
        try {
            Intent intent = new Intent(Intent.ACTION_SEND);
            intent.setType("text/plain");
            intent.putExtra(Intent.EXTRA_SUBJECT, "HD Status Saver crash report");
            intent.putExtra(Intent.EXTRA_TEXT, report);
            startActivity(Intent.createChooser(intent, "Share crash report"));
        } catch (Throwable ignored) {
            // No share target installed: the text is still on screen and selectable.
        }
    }

    private String readFully(File file) throws Exception {
        FileInputStream stream = new FileInputStream(file);
        try {
            BufferedReader reader = new BufferedReader(new InputStreamReader(stream, "UTF-8"));
            StringBuilder builder = new StringBuilder();
            String line;
            while ((line = reader.readLine()) != null) {
                builder.append(line).append('\n');
            }
            return builder.toString();
        } finally {
            stream.close();
        }
    }
}

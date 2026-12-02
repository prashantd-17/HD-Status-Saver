package app.hdstatussaver;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

import java.io.File;
import java.io.PrintWriter;
import java.util.Date;

import app.hdstatussaver.plugins.statussaver.StatusSaverPlugin;

/**
 * Capacitor host activity.
 *
 * The status engine is a first-party Kotlin plugin, registered before the bridge starts
 * so the web layer can call it as soon as the app boots.
 */
public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        installCrashLog();
        registerPlugin(StatusSaverPlugin.class);
        super.onCreate(savedInstanceState);
    }

    /**
     * Records the last uncaught exception in app-private storage.
     *
     * There is no crash-reporting service: the file never leaves the device, it is only
     * there so a user (or a tester) can read what happened. The previous handler is always
     * invoked, so the normal force-close behaviour is unchanged.
     */
    private void installCrashLog() {
        final Thread.UncaughtExceptionHandler previous =
            Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler(
            new Thread.UncaughtExceptionHandler() {
                @Override
                public void uncaughtException(Thread thread, Throwable error) {
                    try {
                        File file = new File(getFilesDir(), "crash-last.txt");
                        PrintWriter writer = new PrintWriter(file, "UTF-8");
                        writer.println(new Date().toString());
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
}

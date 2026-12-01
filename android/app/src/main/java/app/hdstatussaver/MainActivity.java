package app.hdstatussaver;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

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
        registerPlugin(StatusSaverPlugin.class);
        super.onCreate(savedInstanceState);
    }
}

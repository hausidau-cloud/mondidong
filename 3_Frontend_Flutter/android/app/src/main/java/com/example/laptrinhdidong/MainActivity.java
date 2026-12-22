package com.example.laptrinhdidong;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.speech.tts.TextToSpeech;

import androidx.annotation.NonNull;

import java.util.Locale;

import io.flutter.embedding.android.FlutterFragmentActivity;
import io.flutter.embedding.engine.FlutterEngine;
import io.flutter.plugin.common.MethodChannel;

public class MainActivity extends FlutterFragmentActivity {
    private static final String CHANNEL = "thermoguard/native";
    private TextToSpeech tts;
    private boolean ttsReady = false;

    @Override
    public void configureFlutterEngine(@NonNull FlutterEngine flutterEngine) {
        super.configureFlutterEngine(flutterEngine);

        tts = new TextToSpeech(this, status -> {
            if (status == TextToSpeech.SUCCESS) {
                int res = tts.setLanguage(new Locale("vi", "VN"));
                ttsReady = (res != TextToSpeech.LANG_MISSING_DATA && res != TextToSpeech.LANG_NOT_SUPPORTED);
                if (!ttsReady) {
                    tts.setLanguage(Locale.getDefault());
                    ttsReady = true;
                }
            }
        });

        new MethodChannel(flutterEngine.getDartExecutor().getBinaryMessenger(), CHANNEL)
                .setMethodCallHandler((call, result) -> {
                    switch (call.method) {
                        case "speakVi": {
                            String text = call.argument("text");
                            if (text != null && !text.isEmpty() && tts != null && ttsReady) {
                                tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "tg_alert_tts");
                            }
                            result.success(true);
                            break;
                        }
                        case "vibrateSos": {
                            triggerSosVibration();
                            result.success(true);
                            break;
                        }
                        case "updateWidget": {
                            String station = call.argument("station");
                            String temp = call.argument("temp");
                            String hum = call.argument("hum");
                            String tds = call.argument("tds");
                            String relay = call.argument("relay");
                            String status = call.argument("status");
                            String updatedAt = call.argument("updatedAt");
                            saveAndRefreshWidget(station, temp, hum, tds, relay, status, updatedAt);
                            result.success(true);
                            break;
                        }
                        default:
                            result.notImplemented();
                    }
                });
    }

    private void triggerSosVibration() {
        // Morse SOS pattern: ... --- ...
        long[] pattern = new long[]{0, 140, 90, 140, 90, 140, 220, 360, 110, 360, 110, 360, 220, 140, 90, 140, 90, 140};
        try {
            Vibrator vibrator;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                VibratorManager vm = (VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                vibrator = vm != null ? vm.getDefaultVibrator() : null;
            } else {
                vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            }
            if (vibrator != null && vibrator.hasVibrator()) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vibrator.vibrate(VibrationEffect.createWaveform(pattern, -1));
                } else {
                    vibrator.vibrate(pattern, -1);
                }
            }
        } catch (Exception ignored) {
        }
    }

    private void saveAndRefreshWidget(
            String station, String temp, String hum, String tds,
            String relay, String status, String updatedAt
    ) {
        SharedPreferences sp = getSharedPreferences("ThermoGuardWidgetPrefs", Context.MODE_PRIVATE);
        sp.edit()
                .putString("station", station != null ? station : "Trạm 1")
                .putString("temp", temp != null ? temp : "--°C")
                .putString("hum", hum != null ? hum : "--%")
                .putString("tds", tds != null ? tds : "--")
                .putString("relay", relay != null ? relay : "TẮT")
                .putString("status", status != null ? status : "ỔN ĐỊNH")
                .putString("updatedAt", updatedAt != null ? updatedAt : "--:--")
                .apply();

        AppWidgetManager mgr = AppWidgetManager.getInstance(this);
        ComponentName cn = new ComponentName(this, ThermoGuardWidgetProvider.class);
        int[] ids = mgr.getAppWidgetIds(cn);
        if (ids != null && ids.length > 0) {
            for (int id : ids) {
                ThermoGuardWidgetProvider.updateAppWidget(this, mgr, id);
            }
        }
    }

    @Override
    protected void onDestroy() {
        if (tts != null) {
            tts.stop();
            tts.shutdown();
        }
        super.onDestroy();
    }
}

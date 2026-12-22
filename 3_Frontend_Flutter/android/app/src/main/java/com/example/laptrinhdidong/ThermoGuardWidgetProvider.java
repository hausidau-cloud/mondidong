package com.example.laptrinhdidong;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;

public class ThermoGuardWidgetProvider extends AppWidgetProvider {

    public static void updateAppWidget(Context context, AppWidgetManager appWidgetManager, int appWidgetId) {
        SharedPreferences sp = context.getSharedPreferences("ThermoGuardWidgetPrefs", Context.MODE_PRIVATE);
        String station = sp.getString("station", "Trạm 1 (Pico 2 W)");
        String temp = sp.getString("temp", "--°C");
        String hum = sp.getString("hum", "--%");
        String tds = sp.getString("tds", "-- ppm");
        String relay = sp.getString("relay", "AUTO");
        String status = sp.getString("status", "ỔN ĐỊNH");
        String updatedAt = sp.getString("updatedAt", "--:--");

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.thermoguard_widget);
        views.setTextViewText(R.id.tg_widget_title, "ThermoGuard · " + station);
        views.setTextViewText(R.id.tg_widget_status, status + " · " + updatedAt);
        views.setTextViewText(R.id.tg_widget_temp, temp);
        views.setTextViewText(R.id.tg_widget_hum, hum);
        views.setTextViewText(R.id.tg_widget_tds, tds);
        views.setTextViewText(R.id.tg_widget_relay, "Rơ-le: " + relay);

        Intent intent = new Intent(context, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pendingIntent = PendingIntent.getActivity(
                context,
                0,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.tg_widget_root, pendingIntent);

        appWidgetManager.updateAppWidget(appWidgetId, views);
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            updateAppWidget(context, appWidgetManager, appWidgetId);
        }
    }
}

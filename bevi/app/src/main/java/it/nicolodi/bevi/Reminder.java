package it.nicolodi.bevi;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

final class Reminder {

    static final String CHANNEL = "bevi-promemoria";
    static final int ID = 1001;

    private Reminder() {
    }

    @SuppressWarnings("deprecation")
    static void ensureChannel(Context c) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return;
        }
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null || nm.getNotificationChannel(CHANNEL) != null) {
            return;
        }
        NotificationChannel ch = new NotificationChannel(
                CHANNEL, "Promemoria acqua", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("Promemoria per bere durante la giornata");
        ch.enableVibration(true);
        ch.setVibrationPattern(new long[]{0, 250, 150, 250});
        nm.createNotificationChannel(ch);
    }

    @SuppressWarnings("deprecation")
    static void notifyNow(Context c) {
        ensureChannel(c);
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null) {
            return;
        }

        int drunk = Store.countToday(c);
        int goal = Store.getInt(c, "goal", Store.DEF_GOAL);

        PendingIntent open = PendingIntent.getActivity(
                c, 0, new Intent(c, MainActivity.class),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        PendingIntent drink = PendingIntent.getBroadcast(
                c, 1, new Intent(c, DrinkActionReceiver.class),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(c, CHANNEL)
                : new Notification.Builder(c);

        b.setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle("Bevi un bicchiere d'acqua")
                .setContentText(drunk + " di " + goal + " bicchieri oggi")
                .setContentIntent(open)
                .setAutoCancel(true)
                .setShowWhen(true)
                .setVibrate(new long[]{0, 250, 150, 250})
                .addAction(android.R.drawable.ic_input_add, "Ho bevuto", drink);

        nm.notify(ID, b.build());
    }

    static void cancelNotification(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm != null) {
            nm.cancel(ID);
        }
    }
}

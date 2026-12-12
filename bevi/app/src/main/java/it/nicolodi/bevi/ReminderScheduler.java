package it.nicolodi.bevi;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;

final class ReminderScheduler {

    private ReminderScheduler() {
    }

    private static PendingIntent pending(Context c) {
        Intent intent = new Intent(c, ReminderReceiver.class);
        return PendingIntent.getBroadcast(
                c, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void scheduleNext(Context c) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        if (am == null) {
            return;
        }
        if (!Store.getFlag(c, "enabled", false)) {
            am.cancel(pending(c));
            return;
        }
        int minutes = Math.max(5, Store.getInt(c, "interval", Store.DEF_INTERVAL));
        long triggerAt = System.currentTimeMillis() + minutes * 60_000L;
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pending(c));
    }

    static void cancel(Context c) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        if (am != null) {
            am.cancel(pending(c));
        }
        Reminder.cancelNotification(c);
    }
}

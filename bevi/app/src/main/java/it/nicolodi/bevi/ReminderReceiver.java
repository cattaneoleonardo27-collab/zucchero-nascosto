package it.nicolodi.bevi;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import java.util.Calendar;

public class ReminderReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (!Store.getFlag(context, "enabled", false)) {
            return;
        }
        if (duringQuietHours(context)) {
            ReminderScheduler.scheduleNext(context);
            return;
        }
        Reminder.notifyNow(context);
        ReminderScheduler.scheduleNext(context);
    }

    private boolean duringQuietHours(Context context) {
        if (!Store.getFlag(context, "dayOnly", true)) {
            return false;
        }
        int hour = Calendar.getInstance().get(Calendar.HOUR_OF_DAY);
        return hour < 8 || hour >= 22;
    }
}

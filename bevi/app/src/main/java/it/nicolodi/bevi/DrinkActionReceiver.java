package it.nicolodi.bevi;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class DrinkActionReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        Store.addGlass(context);
        Reminder.cancelNotification(context);
    }
}

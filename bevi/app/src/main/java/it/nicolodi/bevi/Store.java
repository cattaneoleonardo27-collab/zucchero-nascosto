package it.nicolodi.bevi;

import android.content.Context;
import android.content.SharedPreferences;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

final class Store {

    static final int DEF_GOAL = 8;
    static final int DEF_INTERVAL = 45;

    private static final String FILE = "bevi";

    private Store() {
    }

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(FILE, Context.MODE_PRIVATE);
    }

    static String today() {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.ITALY).format(new Date());
    }

    static int getInt(Context c, String key, int def) {
        return prefs(c).getInt(key, def);
    }

    static void setInt(Context c, String key, int value) {
        prefs(c).edit().putInt(key, value).apply();
    }

    static boolean getFlag(Context c, String key, boolean def) {
        return prefs(c).getBoolean(key, def);
    }

    static void setFlag(Context c, String key, boolean value) {
        prefs(c).edit().putBoolean(key, value).apply();
    }

    static int countToday(Context c) {
        if (!today().equals(prefs(c).getString("day", ""))) {
            return 0;
        }
        return getInt(c, "count", 0);
    }

    static int addGlass(Context c) {
        int n = countToday(c) + 1;
        prefs(c).edit().putString("day", today()).putInt("count", n).apply();
        return n;
    }

    static void resetCount(Context c) {
        prefs(c).edit().putString("day", today()).putInt("count", 0).apply();
    }
}

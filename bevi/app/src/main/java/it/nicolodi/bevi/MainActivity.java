package it.nicolodi.bevi;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.AdapterView;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.Spinner;
import android.widget.Switch;
import android.widget.TextView;

public class MainActivity extends Activity {

    private static final int[] INTERVALS = {30, 45, 60, 90, 120};
    private static final String[] INTERVAL_LABELS = {"30 minuti", "45 minuti", "60 minuti", "90 minuti", "120 minuti"};
    private static final int[] GOALS = {6, 8, 10, 12};
    private static final String[] GOAL_LABELS = {"6 bicchieri", "8 bicchieri", "10 bicchieri", "12 bicchieri"};

    private TextView counter;
    private ProgressBar progress;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Reminder.ensureChannel(this);

        float density = getResources().getDisplayMetrics().density;
        int pad = (int) (20 * density);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(pad, pad, pad, pad);
        root.setGravity(Gravity.CENTER_HORIZONTAL);

        TextView title = new TextView(this);
        title.setText("Bevi");
        title.setTextSize(30);
        title.setGravity(Gravity.CENTER);
        root.addView(title);

        counter = new TextView(this);
        counter.setTextSize(52);
        counter.setGravity(Gravity.CENTER);
        root.addView(counter);

        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setMax(Store.DEF_GOAL);
        LinearLayout.LayoutParams progressParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        progressParams.topMargin = pad / 2;
        root.addView(progress, progressParams);

        Button drink = new Button(this);
        drink.setText("Ho bevuto");
        root.addView(drink);

        Button reset = new Button(this);
        reset.setText("Azzera oggi");
        root.addView(reset);

        root.addView(label("Obiettivo"));
        root.addView(spinner(GOAL_LABELS, indexOf(GOALS, Store.getInt(this, "goal", Store.DEF_GOAL)),
                position -> {
                    Store.setInt(this, "goal", GOALS[position]);
                    refresh();
                }));

        Switch reminders = new Switch(this);
        reminders.setText("Promemoria attivo");
        reminders.setChecked(Store.getFlag(this, "enabled", false));
        root.addView(reminders);

        Switch dayOnly = new Switch(this);
        dayOnly.setText("Solo tra le 8 e le 22");
        dayOnly.setChecked(Store.getFlag(this, "dayOnly", true));
        root.addView(dayOnly);

        root.addView(label("Ogni"));
        root.addView(spinner(INTERVAL_LABELS, indexOf(INTERVALS, Store.getInt(this, "interval", Store.DEF_INTERVAL)),
                position -> {
                    Store.setInt(this, "interval", INTERVALS[position]);
                    if (Store.getFlag(this, "enabled", false)) {
                        ReminderScheduler.scheduleNext(this);
                    }
                }));

        TextView hint = new TextView(this);
        hint.setText("Le notifiche compaiono anche sul Watch Fit 3 se in Huawei Health sono attive le notifiche di questa app.");
        hint.setTextSize(13);
        hint.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams hintParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        hintParams.topMargin = pad;
        root.addView(hint, hintParams);

        setContentView(root);

        drink.setOnClickListener(v -> {
            Store.addGlass(this);
            refresh();
        });

        reset.setOnClickListener(v -> {
            Store.resetCount(this);
            refresh();
        });

        reminders.setOnCheckedChangeListener((buttonView, checked) -> {
            Store.setFlag(this, "enabled", checked);
            if (checked) {
                askNotificationPermission();
                ReminderScheduler.scheduleNext(this);
            } else {
                ReminderScheduler.cancel(this);
            }
        });

        dayOnly.setOnCheckedChangeListener((buttonView, checked) -> {
            Store.setFlag(this, "dayOnly", checked);
            if (Store.getFlag(this, "enabled", false)) {
                ReminderScheduler.scheduleNext(this);
            }
        });

        refresh();
    }

    private TextView label(String text) {
        TextView view = new TextView(this);
        view.setText(text);
        view.setTextSize(15);
        return view;
    }

    private interface OnPick {
        void onPick(int position);
    }

    private Spinner spinner(String[] labels, int selected, OnPick onPick) {
        Spinner spinner = new Spinner(this);
        ArrayAdapter<String> adapter = new ArrayAdapter<>(
                this, android.R.layout.simple_spinner_item, labels);
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        spinner.setAdapter(adapter);
        spinner.setSelection(Math.max(0, selected));
        spinner.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            @Override
            public void onItemSelected(AdapterView<?> parent, View view, int position, long id) {
                onPick.onPick(position);
            }

            @Override
            public void onNothingSelected(AdapterView<?> parent) {
            }
        });
        return spinner;
    }

    private static int indexOf(int[] values, int value) {
        for (int i = 0; i < values.length; i++) {
            if (values[i] == value) {
                return i;
            }
        }
        return 1;
    }

    private void refresh() {
        int goal = Store.getInt(this, "goal", Store.DEF_GOAL);
        int drunk = Store.countToday(this);
        counter.setText(drunk + " / " + goal);
        progress.setMax(goal);
        progress.setProgress(Math.min(drunk, goal));
    }

    private void askNotificationPermission() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            return;
        }
        if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 42);
        }
    }
}

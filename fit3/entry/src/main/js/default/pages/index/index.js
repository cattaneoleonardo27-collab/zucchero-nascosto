import storage from '@system.storage';
import vibrator from '@system.vibrator';

var KEY_DAY = 'bevi_day';
var KEY_COUNT = 'bevi_count';
var KEY_GOAL = 'bevi_goal';
var GOALS = [6, 8, 10, 12];

function todayKey() {
  var d = new Date();
  var m = d.getMonth() + 1;
  var day = d.getDate();
  return d.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day);
}

function goalIndex(goal) {
  for (var i = 0; i < GOALS.length; i++) {
    if (GOALS[i] === goal) {
      return i;
    }
  }
  return 1;
}

export default {
  data: {
    count: 0,
    goal: 8,
    percent: 0,
    label: '0 / 8',
    message: 'Tocca +1 quando bevi'
  },

  onInit: function () {
    var page = this;
    storage.get({
      key: KEY_GOAL,
      success: function (value) {
        var goal = parseInt(value, 10);
        if (goal > 0) {
          page.goal = goal;
          page.refresh();
        }
      },
      fail: function () {
      }
    });
    storage.get({
      key: KEY_DAY,
      success: function (value) {
        if (value === todayKey()) {
          storage.get({
            key: KEY_COUNT,
            success: function (value2) {
              page.count = parseInt(value2, 10) || 0;
              page.refresh();
            },
            fail: function () {
            }
          });
        } else {
          page.count = 0;
          page.refresh();
          page.save();
        }
      },
      fail: function () {
        page.refresh();
      }
    });
  },

  refresh: function () {
    var percent = this.goal > 0 ? Math.round((this.count / this.goal) * 100) : 0;
    if (percent > 100) {
      percent = 100;
    }
    this.percent = percent;
    this.label = this.count + ' / ' + this.goal;
    if (this.count === 0) {
      this.message = 'Tocca +1 quando bevi';
    } else if (this.count >= this.goal) {
      this.message = 'Obiettivo raggiunto, bravo!';
    } else {
      this.message = 'Ancora ' + (this.goal - this.count) + ' bicchieri';
    }
  },

  save: function () {
    storage.set({ key: KEY_DAY, value: todayKey(), fail: function () { } });
    storage.set({ key: KEY_COUNT, value: String(this.count), fail: function () { } });
  },

  drink: function () {
    this.count = this.count + 1;
    this.refresh();
    this.save();
    vibrator.vibrate({
      mode: 'short',
      fail: function () {
      }
    });
  },

  reset: function () {
    this.count = 0;
    this.refresh();
    this.save();
    vibrator.vibrate({
      mode: 'long',
      fail: function () {
      }
    });
  },

  cycleGoal: function () {
    var next = GOALS[(goalIndex(this.goal) + 1) % GOALS.length];
    this.goal = next;
    storage.set({ key: KEY_GOAL, value: String(next), fail: function () { } });
    this.refresh();
  },

  onShow: function () {
    storage.get({
      key: KEY_DAY,
      success: function (value) {
        if (value !== todayKey()) {
          this.count = 0;
          this.refresh();
          this.save();
        }
      }.bind(this),
      fail: function () {
      }
    });
  },

  onDestroy: function () {
  }
};

package com.anonyoumss.gatver.reminder

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import com.anonyoumss.gatver.MainActivity
import com.anonyoumss.gatver.R
import com.anonyoumss.gatver.data.Store
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.util.Calendar

/** Daily study reminder — motivational nudge based on current app state. */
object Reminder {
    const val CHANNEL_ID = "gatver_reminders"
    const val REQUEST_CODE = 4101
    private const val PREFS = "gatver_reminder"
    private const val KEY_LAST_SENT = "last_sent"

    private val MOTIVATION = listOf(
        "Consistency beats intensity. One module today keeps the streak alive.",
        "Your future self is built by what you do when no one is watching.",
        "Small steps every day. That is how masters are made.",
        "The GAT does not care about your mood — it cares about your reps.",
        "Discipline is choosing what you want most over what you want now.",
        "Ten focused minutes beats an hour of distracted scrolling.",
        "You do not rise to the level of your goals. You fall to the level of your systems.",
        "Every question you skip today is a question that beats you tomorrow.",
    )

    fun ensureChannel(context: Context) {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.createNotificationChannel(
            NotificationChannel(
                CHANNEL_ID,
                "Study Reminders",
                NotificationManager.IMPORTANCE_DEFAULT,
            ).apply { description = "Daily motivational study nudges" }
        )
    }

    /** Next 19:00 local (or tomorrow if already past). */
    private fun nextTrigger(): Long {
        val now = LocalDateTime.now()
        var trigger = LocalDateTime.of(now.toLocalDate(), LocalTime.of(19, 0))
        if (!trigger.isAfter(now)) trigger = trigger.plusDays(1)
        return trigger.atZone(java.time.ZoneId.systemDefault()).toInstant().toEpochMilli()
    }

    fun schedule(context: Context) {
        ensureChannel(context)
        val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val pi = pendingIntent(context)
        try {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, nextTrigger(), pi)
        } catch (_: Exception) {
            am.set(AlarmManager.RTC_WAKEUP, nextTrigger(), pi)
        }
    }

    fun cancel(context: Context) {
        val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        am.cancel(pendingIntent(context))
    }

    private fun pendingIntent(context: Context): PendingIntent {
        val intent = Intent(context, ReminderReceiver::class.java)
        return PendingIntent.getBroadcast(
            context, REQUEST_CODE, intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    /** Pick a random relevant reminder for the user's current state. */
    fun messageFor(store: Store): Pair<String, String> {
        val today = LocalDate.now().toString()
        val paused = store.pausedQuizzes.size
        if (paused > 0) {
            // A paused test always wins — it is the most actionable reminder.
            return "Paused test waiting" to
                "You have $paused paused test${if (paused == 1) "" else "s"} unfinished. " +
                "Your future depends on this — this is your only chance. Resume it now."
        }
        val candidates = mutableListOf<Pair<String, String>>()
        val profile = store.profile
        val attemptedToday = store.attempts.any { it.completedAt.take(10) == today }
        if (profile != null && profile.streakDays > 0 && !attemptedToday) {
            candidates += "Keep your ${profile.streakDays}-day streak alive" to
                "One quiz today extends your streak to ${profile.streakDays + 1} days. Do not break the chain."
        }
        val plan = store.plan
        if (plan != null) {
            val dueToday = plan.tasks.count { !it.completed && it.dateISO.take(10) <= today }
            if (dueToday > 0) {
                candidates += "Your study plan is waiting" to
                    "$dueToday task${if (dueToday == 1) "" else "s"} due or overdue. " +
                    "Your exam date is ${plan.examDate} — every rep counts."
            }
        }
        val dayOfYear = LocalDate.now().dayOfYear
        candidates += "QuaVer" to MOTIVATION[dayOfYear % MOTIVATION.size]
        candidates += "QuaVer" to MOTIVATION[(dayOfYear * 7 + 3) % MOTIVATION.size]

        return candidates.random()
    }

    fun post(context: Context, store: Store) {
        ensureChannel(context)
        val (title, body) = messageFor(store)
        val launch = PendingIntent.getActivity(
            context, 0,
            Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val notif = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_gatver)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setAutoCancel(true)
            .setContentIntent(launch)
            .build()
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.notify(System.currentTimeMillis().toInt(), notif)
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putString(KEY_LAST_SENT, LocalDate.now().toString()).apply()
    }
}

class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val store = Store(context)
        if (store.settings.remindersEnabled) {
            Reminder.post(context, store)
        }
        // Reschedule for the next day regardless.
        Reminder.schedule(context)
    }
}

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED ||
            intent.action == "android.intent.action.QUICKBOOT_POWERON"
        ) {
            val store = Store(context)
            if (store.settings.remindersEnabled) Reminder.schedule(context)
        }
    }
}

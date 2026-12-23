package com.anonyoumss.gatver.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

private var materialSymbolsFont: FontFamily? = null

private fun materialSymbols(context: android.content.Context): FontFamily {
    return materialSymbolsFont ?: FontFamily(
        Font("material-symbols-rounded.ttf", context.assets, FontWeight.Normal)
    ).also { materialSymbolsFont = it }
}

private val codepoints = mapOf(
    "ac_unit" to 60219,
    "add" to 57669,
    "add_task" to 62010,
    "alarm" to 57744,
    "analytics" to 61246,
    "arrow_back" to 58820,
    "assignment_turned_in" to 59490,
    "auto_awesome" to 58975,
    "bar_chart" to 57963,
    "brightness_auto" to 57771,
    "calendar_month" to 60364,
    "calendar_view_month" to 61415,
    "check" to 58826,
    "check_circle" to 59500,
    "checklist" to 59057,
    "chevron_left" to 58376,
    "chevron_right" to 58377,
    "circle" to 61258,
    "close" to 57676,
    "dark_mode" to 58652,
    "date_range" to 59670,
    "delete" to 59506,
    "download" to 57713,
    "drag_indicator" to 59717,
    "edit" to 57680,
    "edit_note" to 59205,
    "ink_eraser" to 59088,
    "edit_calendar" to 59202,
    "error" to 57344,
    "event" to 57935,
    "event_available" to 58900,
    "event_note" to 58902,
    "flag" to 57683,
    "graphic_eq" to 57784,
    "group" to 59375,
    "group_off" to 59207,
    "groups" to 62003,
    "help" to 59527,
    "history_edu" to 59966,
    "hourglass_top" to 59995,
    "info" to 59534,
    "keyboard" to 58130,
    "keyboard_arrow_down" to 58131,
    "keyboard_arrow_up" to 58134,
    "language" to 59540,
    "light_mode" to 58648,
    "lightbulb" to 57584,
    "list" to 59542,
    "local_fire_department" to 59909,
    "lock" to 59533,
    "menu" to 58834,
    "menu_book" to 59929,
    "menu_open" to 59837,
    "military_tech" to 59967,
    "monetization_on" to 57955,
    "more_horiz" to 58835,
    "more_time" to 59997,
    "more_vert" to 58836,
    "notification_important" to 57348,
    "notifications" to 59380,
    "open_in_new" to 59541,
    "palette" to 58295,
    "pause" to 57396,
    "pending_actions" to 61883,
    "pie_chart" to 59076,
    "play_arrow" to 57399,
    "playlist_add" to 57403,
    "print" to 58709,
    "psychology" to 59978,
    "radio_button_unchecked" to 59446,
    "refresh" to 58837,
    "rocket_launch" to 60315,
    "schedule" to 57746,
    "school" to 59404,
    "science" to 59979,
    "search" to 59574,
    "self_improvement" to 60024,
    "send" to 57699,
    "settings" to 59576,
    "shopping_bag" to 61900,
    "show_chart" to 59105,
    "skip_next" to 57412,
    "sports_score" to 61550,
    "summarize" to 61553,
    "sync" to 58919,
    "table_chart" to 57957,
    "tag" to 59887,
    "target" to 59161,
    "task" to 61557,
    "task_alt" to 58086,
    "timer" to 58405,
    "today" to 59615,
    "trending_up" to 59621,
    "troubleshoot" to 57810,
    "tune" to 58409,
    "upcoming" to 61566,
    "upload" to 58054,
    "verified" to 57393,
    "volume_up" to 57424,
    "warning" to 57346,
    "work" to 59641,
    "article" to 61250,
    "auto_stories" to 58982,
    "bedtime" to 57849,
    "cancel" to 58825,
    "lock_open" to 59544,
    "quiz" to 61516,
    "rate_review" to 58720,
    "visibility" to 58391,
    "visibility_off" to 59637,
    "vpn_key" to 57562,
    "draw" to 59206,
    "biotech" to 59962,
    "style" to 58397,
    "animation" to 59164,
    "timeline" to 59682,
    "undo" to 57702,
    "delete_sweep" to 57708,
    "text_fields" to 57954,
    "horizontal_rule" to 61704,
    "crop_square" to 58305,
    "border_color" to 57899,
    "zoom_in" to 59647,
    "panorama" to 58379,
    "calculate" to 59999,
    "functions" to 57930,
    "insights" to 61586,
    "polyline" to 60347,
    "pen_size_2" to 63316,
    "line_weight" to 59674,
    "format_shapes" to 57950,
    "gesture" to 57685,
    "sticky_note_2" to 61948,
    "fact_check" to 61637,
    "neurology" to 57614,
    "emoji_objects" to 59940,
    "donut_large" to 59671,
)

object Icons {
    val AcUnit get() = codepoints.getValue("ac_unit")
    val Add get() = codepoints.getValue("add")
    val AddTask get() = codepoints.getValue("add_task")
    val Alarm get() = codepoints.getValue("alarm")
    val Analytics get() = codepoints.getValue("analytics")
    val ArrowBack get() = codepoints.getValue("arrow_back")
    val AssignmentTurnedIn get() = codepoints.getValue("assignment_turned_in")
    val AutoAwesome get() = codepoints.getValue("auto_awesome")
    val BarChart get() = codepoints.getValue("bar_chart")
    val BrightnessAuto get() = codepoints.getValue("brightness_auto")
    val CalendarMonth get() = codepoints.getValue("calendar_month")
    val CalendarViewMonth get() = codepoints.getValue("calendar_view_month")
    val Check get() = codepoints.getValue("check")
    val CheckCircle get() = codepoints.getValue("check_circle")
    val Checklist get() = codepoints.getValue("checklist")
    val ChevronLeft get() = codepoints.getValue("chevron_left")
    val ChevronRight get() = codepoints.getValue("chevron_right")
    val Circle get() = codepoints.getValue("circle")
    val Close get() = codepoints.getValue("close")
    val DarkMode get() = codepoints.getValue("dark_mode")
    val DateRange get() = codepoints.getValue("date_range")
    val Delete get() = codepoints.getValue("delete")
    val Download get() = codepoints.getValue("download")
    val DragIndicator get() = codepoints.getValue("drag_indicator")
    val Edit get() = codepoints.getValue("edit")
    val EditCalendar get() = codepoints.getValue("edit_calendar")
    val Error get() = codepoints.getValue("error")
    val Event get() = codepoints.getValue("event")
    val EventAvailable get() = codepoints.getValue("event_available")
    val EventNote get() = codepoints.getValue("event_note")
    val Flag get() = codepoints.getValue("flag")
    val GraphicEq get() = codepoints.getValue("graphic_eq")
    val Group get() = codepoints.getValue("group")
    val GroupOff get() = codepoints.getValue("group_off")
    val Groups get() = codepoints.getValue("groups")
    val Help get() = codepoints.getValue("help")
    val HistoryEdu get() = codepoints.getValue("history_edu")
    val HourglassTop get() = codepoints.getValue("hourglass_top")
    val Info get() = codepoints.getValue("info")
    val Keyboard get() = codepoints.getValue("keyboard")
    val KeyboardArrowDown get() = codepoints.getValue("keyboard_arrow_down")
    val KeyboardArrowUp get() = codepoints.getValue("keyboard_arrow_up")
    val Language get() = codepoints.getValue("language")
    val LightMode get() = codepoints.getValue("light_mode")
    val Lightbulb get() = codepoints.getValue("lightbulb")
    val List get() = codepoints.getValue("list")
    val LocalFireDepartment get() = codepoints.getValue("local_fire_department")
    val Lock get() = codepoints.getValue("lock")
    val Menu get() = codepoints.getValue("menu")
    val MenuBook get() = codepoints.getValue("menu_book")
    val MenuOpen get() = codepoints.getValue("menu_open")
    val MilitaryTech get() = codepoints.getValue("military_tech")
    val MonetizationOn get() = codepoints.getValue("monetization_on")
    val MoreHoriz get() = codepoints.getValue("more_horiz")
    val MoreTime get() = codepoints.getValue("more_time")
    val MoreVert get() = codepoints.getValue("more_vert")
    val NotificationImportant get() = codepoints.getValue("notification_important")
    val Notifications get() = codepoints.getValue("notifications")
    val OpenInNew get() = codepoints.getValue("open_in_new")
    val Palette get() = codepoints.getValue("palette")
    val Pause get() = codepoints.getValue("pause")
    val PendingActions get() = codepoints.getValue("pending_actions")
    val PieChart get() = codepoints.getValue("pie_chart")
    val PlayArrow get() = codepoints.getValue("play_arrow")
    val PlaylistAdd get() = codepoints.getValue("playlist_add")
    val Print get() = codepoints.getValue("print")
    val Psychology get() = codepoints.getValue("psychology")
    val RadioButtonUnchecked get() = codepoints.getValue("radio_button_unchecked")
    val Refresh get() = codepoints.getValue("refresh")
    val RocketLaunch get() = codepoints.getValue("rocket_launch")
    val Schedule get() = codepoints.getValue("schedule")
    val School get() = codepoints.getValue("school")
    val Science get() = codepoints.getValue("science")
    val Search get() = codepoints.getValue("search")
    val SelfImprovement get() = codepoints.getValue("self_improvement")
    val Send get() = codepoints.getValue("send")
    val Settings get() = codepoints.getValue("settings")
    val ShoppingBag get() = codepoints.getValue("shopping_bag")
    val ShowChart get() = codepoints.getValue("show_chart")
    val SkipNext get() = codepoints.getValue("skip_next")
    val SportsScore get() = codepoints.getValue("sports_score")
    val Summarize get() = codepoints.getValue("summarize")
    val Sync get() = codepoints.getValue("sync")
    val TableChart get() = codepoints.getValue("table_chart")
    val Tag get() = codepoints.getValue("tag")
    val Target get() = codepoints.getValue("target")
    val Task get() = codepoints.getValue("task")
    val TaskAlt get() = codepoints.getValue("task_alt")
    val Timer get() = codepoints.getValue("timer")
    val Today get() = codepoints.getValue("today")
    val TrendingUp get() = codepoints.getValue("trending_up")
    val Troubleshoot get() = codepoints.getValue("troubleshoot")
    val Tune get() = codepoints.getValue("tune")
    val Upcoming get() = codepoints.getValue("upcoming")
    val Upload get() = codepoints.getValue("upload")
    val Verified get() = codepoints.getValue("verified")
    val VolumeUp get() = codepoints.getValue("volume_up")
    val Warning get() = codepoints.getValue("warning")
    val Work get() = codepoints.getValue("work")
    val Article get() = codepoints.getValue("article")
    val AutoStories get() = codepoints.getValue("auto_stories")
    val Bedtime get() = codepoints.getValue("bedtime")
    val Cancel get() = codepoints.getValue("cancel")
    val LockOpen get() = codepoints.getValue("lock_open")
    val Quiz get() = codepoints.getValue("quiz")
    val RateReview get() = codepoints.getValue("rate_review")
    val Visibility get() = codepoints.getValue("visibility")
    val VisibilityOff get() = codepoints.getValue("visibility_off")
    val VpnKey get() = codepoints.getValue("vpn_key")
    fun byName(name: String): Int? = codepoints[name]
}

@Composable
fun MaterialIcon(
    code: Int,
    modifier: Modifier = Modifier,
    tint: Color = Color.Unspecified,
    sizeSp: Int = 24,
) {
    val family = materialSymbols(LocalContext.current)
    androidx.compose.material3.Text(
        text = String(Character.toChars(code)),
        modifier = modifier,
        color = tint,
        style = TextStyle(
            fontFamily = family,
            fontSize = sizeSp.sp,
            lineHeight = sizeSp.sp,
        ),
    )
}

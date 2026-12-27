package app.stellwall.calendar

import app.stellwall.api.ApiException
import app.stellwall.api.ShiftChange
import app.stellwall.api.ShiftDay
import app.stellwall.api.ShiftType
import app.stellwall.api.ShiftsApi
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import java.time.LocalDate
import java.time.YearMonth

object ShiftText {
    const val PAGE = "Dienstplan"
    const val LEAD = "Dienst wählen, dann freie Tage antippen. Ein Tag mit Dienst fragt vorher, ob er geändert oder entfernt werden soll. Alle sehen die Dienste im Kalender."
    const val FOR_WHOM = "Für wen?"
    const val REMOVE = "Dienst entfernen"
    const val CLEAR_MONTH = "Monat leeren"
    const val CLEAR_HINT = "Das lässt sich nicht rückgängig machen. Die Dienste verschwinden auch aus dem Kalender."
    const val BOX_DAYS = "Tage"
    const val BOX_ROW = "Deine Zeile"
    const val NOW_DAYS = "Tippe auf die Zeile mit 1, 2, 3 …"
    const val NOW_ROW = "Jetzt auf deine Zeile tippen"
    const val NEED_DAYS = "Als Nächstes: auf die Zeile mit den Tagen tippen."
    const val NEED_ROW = "Als Nächstes: auf deine Zeile tippen."
    fun changeTo(shift: String) = "Ändern auf $shift"
    fun clearAsk(who: String, month: String) = "Alle Dienste von $who im $month löschen?"
    const val CLEAR = "Leeren"
    const val NONE = "kein Dienst"
    const val NIGHT = "Nacht"
    const val SCHOOL = "Schule"
    const val HOLIDAY = "Urlaub"
    const val OFF = "frei"
    const val OTHER = "Dienst"
    const val PHOTO = "Dienstplan fotografieren"
    const val MARK_DAYS = "Zeile mit den Tagen (1, 2, 3 …) antippen"
    const val MARK_ROW = "Deine Zeile antippen"
    const val MARK_HINT = "Auf die Zeile tippen, der Streifen rastet an den Linien der Tabelle ein. Mit + vergrößern. Nur die beiden Streifen werden gelesen, der Rest des Fotos bleibt auf dem Handy."
    const val PREVIEW = "Das liest Stellwall, groß:"
    const val PREVIEW_DAYS = "Stehen hier die Tage 1, 2, 3 …? Sonst mit ▲ ▼ verschieben oder neu tippen."
    const val PREVIEW_ROW = "Stehen hier dein Name und deine Dienste? Sonst mit ▲ ▼ verschieben oder neu tippen."
    const val ROW_UP = "▲ Eine Zeile höher"
    const val ROW_DOWN = "▼ Eine Zeile tiefer"
    const val BIT_UP = "Ein Stück höher"
    const val BIT_DOWN = "Ein Stück tiefer"
    const val ZOOM_IN = "Foto vergrößern"
    const val ZOOM_OUT = "Foto verkleinern"
    const val NEXT = "Passt, weiter"
    const val BACK_TO_DAYS = "Zurück zu den Tagen"
    const val READ = "Lesen"
    const val READING = "Wird gelesen …"
    const val FOUND = "Erkannte Dienste"
    const val FOUND_HINT = "Bitte prüfen: Dienst ändern oder Haken entfernen, dann übernehmen."
    const val FOUND_NONE = "Auf dem Foto wurden keine Dienste erkannt. Die Streifen prüfen oder ein schärferes Foto nehmen."
    const val TAKE = "Übernehmen"
    const val CANCEL = "Abbrechen"
    const val NO_READER = "Das Lesen von Fotos ist auf dem Server nicht eingerichtet."
    const val READ_FAILED = "Das Foto konnte nicht gelesen werden. Bitte noch einmal versuchen."
    const val GENERIC = "Das hat nicht geklappt. Bitte noch einmal versuchen."
    fun keep(day: String) = "$day übernehmen"
    fun shiftOf(day: String) = "Dienst am $day"

    private fun hm(t: String) = if (t.endsWith(":00")) t.take(2).toInt().toString() else "${t.take(2).toInt()}:${t.drop(3)}"

    /** What a day cell shows: "6–13", "Nacht", "Schule", "frei", "Urlaub". */
    fun tag(d: ShiftDay, types: List<ShiftType>): String {
        val t = types.firstOrNull { it.code == d.code }
        val start = t?.start ?: d.start
        val end = t?.end ?: d.end
        return when {
            d.code == "hq" -> SCHOOL
            // The times of a night are too long for a cell on a phone.
            shiftKind(d.code) == ShiftKind.Night -> NIGHT
            start != null && end != null -> "${hm(start)}–${hm(end)}"
            d.code == "u" -> HOLIDAY
            else -> OFF
        }
    }

    /** The label in the list of found days: the type's short name, or "Dienst 10–18". */
    fun option(d: ShiftDay, types: List<ShiftType>) = types.firstOrNull { it.code == d.code }?.short ?: "$OTHER ${tag(d, types)}"
}

/** The colour family of a shift: early, late, night, school or a day off. */
enum class ShiftKind { Early, Late, Night, School, Off, Other }

fun shiftKind(code: String) = when {
    code.startsWith("F") -> ShiftKind.Early
    code.startsWith("S") -> ShiftKind.Late
    code.startsWith("N") -> ShiftKind.Night
    code == "hq" -> ShiftKind.School
    code == "dienst" -> ShiftKind.Other
    else -> ShiftKind.Off
}

data class ShiftsUi(
    val month: YearMonth,
    val types: List<ShiftType> = emptyList(),
    val days: Map<String, ShiftDay> = emptyMap(),
    val reader: Boolean = false,
    val brush: String = "F1",
    /** Whose plan is shown and filled in. */
    val who: String? = null,
    val members: List<app.stellwall.api.Member> = emptyList(),
    /** A day with a shift that was tapped: asks before it changes or goes. */
    val ask: ShiftDay? = null,
    val askClear: Boolean = false,
    val error: String? = null,
    val reading: Boolean = false,
    /** Days read from a photo, to check before they are saved. */
    val found: List<ShiftDay>? = null,
)

/** The duty plan page: pick a shift, tap days; or read a photo and check what it gave. */
class ShiftsModel(private val api: ShiftsApi, meId: String? = null, today: LocalDate = LocalDate.now()) {
    private val _state = MutableStateFlow(ShiftsUi(YearMonth.from(today.plusDays(5)), who = meId))
    val state: StateFlow<ShiftsUi> = _state

    suspend fun load() {
        val m = _state.value.month
        try {
            val s = api.shifts(m.toString(), _state.value.who)
            val people = _state.value.members.ifEmpty { runCatching { api.members() }.getOrDefault(emptyList()) }
            _state.update { it.copy(types = s.types, days = s.days.associateBy { d -> d.date }, reader = s.reader, members = people) }
        } catch (e: Exception) {
            if (e is CancellationException) throw e
            _state.update { it.copy(error = ShiftText.GENERIC) }
        }
    }

    suspend fun step(by: Long) { _state.update { it.copy(month = it.month.plusMonths(by), days = emptyMap()) }; load() }

    fun pick(code: String) = _state.update { it.copy(brush = code) }

    suspend fun forWhom(id: String) { _state.update { it.copy(who = id, days = emptyMap()) }; load() }

    /** An empty day gets the chosen shift at once; a day with a shift asks first, so nothing goes by accident. */
    suspend fun tap(date: String) {
        val now = _state.value.days[date]
        if (now != null) _state.update { it.copy(ask = now) } else put(date, _state.value.brush)
    }

    fun dismiss() = _state.update { it.copy(ask = null, askClear = false) }
    suspend fun change() { val d = _state.value.ask ?: return; dismiss(); put(d.date, _state.value.brush) }
    suspend fun remove() { val d = _state.value.ask ?: return; dismiss(); put(d.date, null) }
    fun askClear() = _state.update { it.copy(askClear = true) }
    suspend fun clearMonth() {
        val dates = _state.value.days.keys.sorted()
        dismiss()
        _state.update { it.copy(days = emptyMap()) }
        if (dates.isNotEmpty()) save(dates.map { ShiftChange(it, null) })
    }

    private suspend fun put(date: String, code: String?) {
        _state.update { st -> st.copy(error = null, days = if (code == null) st.days - date else st.days + (date to ShiftDay(date, code))) }
        save(listOf(ShiftChange(date, code)))
    }

    private suspend fun save(days: List<ShiftChange>) {
        try {
            api.saveShifts(days, _state.value.who)
        } catch (e: Exception) {
            if (e is CancellationException) throw e
            _state.update { it.copy(error = ShiftText.GENERIC) }
        }
        load()
    }

    suspend fun read(jpeg: ByteArray) {
        _state.update { it.copy(reading = true, error = null) }
        try {
            val r = api.readShifts(_state.value.month.toString(), jpeg)
            _state.update { it.copy(reading = false, found = r.days) }
        } catch (e: Exception) {
            if (e is CancellationException) throw e
            _state.update { it.copy(reading = false, error = if (e is ApiException && e.status == 503) ShiftText.NO_READER else ShiftText.READ_FAILED) }
        }
    }

    fun dropFound() = _state.update { it.copy(found = null) }

    suspend fun takeFound(days: List<ShiftDay>) {
        _state.update { it.copy(found = null) }
        if (days.isNotEmpty()) save(days.map { ShiftChange(it.date, it.code, it.start, it.end) })
    }
}

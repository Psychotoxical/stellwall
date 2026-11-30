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
    const val LEAD = "Dienst oben wählen, dann die Tage antippen. Nochmal tippen nimmt ihn wieder weg. Alle sehen die Dienste im Kalender."
    const val CLEAR = "Leeren"
    const val NONE = "kein Dienst"
    const val SCHOOL = "Schule"
    const val HOLIDAY = "Urlaub"
    const val OFF = "frei"
    const val OTHER = "Dienst"
    const val PHOTO = "Dienstplan fotografieren"
    const val MARK_DAYS = "1. Zeile mit den Tagen markieren"
    const val MARK_ROW = "2. Deine Zeile markieren"
    const val MARKED = "Beide Zeilen markiert"
    const val MARK_HINT = "Mit dem Finger einen Rahmen ziehen, von Tag 1 bis zum letzten Tag. Namen links nicht mit einrahmen."
    const val MARKED_HINT = "Nur diese beiden Streifen werden gelesen, der Rest des Fotos bleibt auf dem Handy."
    const val AGAIN = "Letzten Rahmen neu"
    const val READ = "Lesen"
    const val READING = "Wird gelesen …"
    const val FOUND = "Erkannte Dienste"
    const val FOUND_HINT = "Bitte prüfen: Dienst ändern oder Haken entfernen, dann übernehmen."
    const val FOUND_NONE = "Auf dem Foto wurden keine Dienste erkannt. Rahmen enger ziehen oder ein schärferes Foto nehmen."
    const val TAKE = "Übernehmen"
    const val CANCEL = "Abbrechen"
    const val NO_READER = "Das Lesen von Fotos ist auf dem Server nicht eingerichtet."
    const val READ_FAILED = "Das Foto konnte nicht gelesen werden. Bitte noch einmal versuchen."
    const val GENERIC = "Das hat nicht geklappt. Bitte noch einmal versuchen."
    fun keep(day: String) = "$day übernehmen"
    fun shiftOf(day: String) = "Dienst am $day"

    private fun hm(t: String) = if (t.endsWith(":00")) t.take(2).toInt().toString() else "${t.take(2).toInt()}:${t.drop(3)}"

    /** What a day cell shows: "6–13", "Schule", "frei", "Urlaub". */
    fun tag(d: ShiftDay, types: List<ShiftType>): String {
        val t = types.firstOrNull { it.code == d.code }
        val start = t?.start ?: d.start
        val end = t?.end ?: d.end
        return when {
            d.code == "hq" -> SCHOOL
            start != null && end != null -> "${hm(start)}–${hm(end)}"
            d.code == "u" -> HOLIDAY
            else -> OFF
        }
    }

    /** The label in the list of found days: the type's short name, or "Dienst 10–18". */
    fun option(d: ShiftDay, types: List<ShiftType>) = types.firstOrNull { it.code == d.code }?.short ?: "$OTHER ${tag(d, types)}"
}

/** The colour family of a shift: early, late, school or a day off. */
enum class ShiftKind { Early, Late, School, Off, Other }

fun shiftKind(code: String) = when {
    code.startsWith("F") -> ShiftKind.Early
    code.startsWith("S") -> ShiftKind.Late
    code == "hq" -> ShiftKind.School
    code == "dienst" -> ShiftKind.Other
    else -> ShiftKind.Off
}

data class ShiftsUi(
    val month: YearMonth,
    val types: List<ShiftType> = emptyList(),
    val days: Map<String, ShiftDay> = emptyMap(),
    val reader: Boolean = false,
    val brush: String? = "F1",
    val error: String? = null,
    val reading: Boolean = false,
    /** Days read from a photo, to check before they are saved. */
    val found: List<ShiftDay>? = null,
)

/** The duty plan page: pick a shift, tap days; or read a photo and check what it gave. */
class ShiftsModel(private val api: ShiftsApi, today: LocalDate = LocalDate.now()) {
    private val _state = MutableStateFlow(ShiftsUi(YearMonth.from(today.plusDays(5))))
    val state: StateFlow<ShiftsUi> = _state

    suspend fun load() {
        val m = _state.value.month
        try {
            val s = api.shifts(m.toString())
            _state.update { it.copy(types = s.types, days = s.days.associateBy { d -> d.date }, reader = s.reader) }
        } catch (e: Exception) {
            if (e is CancellationException) throw e
            _state.update { it.copy(error = ShiftText.GENERIC) }
        }
    }

    suspend fun step(by: Long) { _state.update { it.copy(month = it.month.plusMonths(by), days = emptyMap()) }; load() }

    fun pick(code: String?) = _state.update { it.copy(brush = code) }

    /** The chosen shift on the day; the same one again, or "Leeren", takes it away. Shown at once. */
    suspend fun tap(date: String) {
        val s = _state.value
        val code = if (s.brush == null || s.days[date]?.code == s.brush) null else s.brush
        _state.update { st -> st.copy(error = null, days = if (code == null) st.days - date else st.days + (date to ShiftDay(date, code))) }
        save(listOf(ShiftChange(date, code)))
    }

    private suspend fun save(days: List<ShiftChange>) {
        try {
            api.saveShifts(days)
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

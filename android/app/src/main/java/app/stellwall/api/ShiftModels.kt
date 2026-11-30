package app.stellwall.api

import kotlinx.serialization.Serializable

/** A kind of shift: times, or none for a day off or away. */
@Serializable
data class ShiftType(val code: String, val label: String, val short: String, val start: String? = null, val end: String? = null)

/** One day of the plan; a shift at other times ("dienst") keeps its own times. */
@Serializable
data class ShiftDay(val date: String, val code: String, val start: String? = null, val end: String? = null)

@Serializable
data class ShiftsState(val types: List<ShiftType>, val days: List<ShiftDay>, val reader: Boolean = false)

/** A day to save; code null takes the shift away. */
@Serializable
data class ShiftChange(val date: String, val code: String?, val start: String? = null, val end: String? = null)

@Serializable
internal data class ShiftChanges(val memberId: String?, val days: List<ShiftChange>)

@Serializable
data class ShiftDays(val days: List<ShiftDay>)

@Serializable
internal data class ShiftPhoto(val data: String, val type: String)

@Serializable
internal data class ShiftReadRequest(val month: String, val image: ShiftPhoto)

/** The duty plan: one's own shifts per month, and reading a photo of the printed plan. */
interface ShiftsApi {
    suspend fun members(): List<Member>
    /** [memberId]: whose plan; null is one's own. */
    suspend fun shifts(month: String, memberId: String? = null): ShiftsState
    suspend fun saveShifts(days: List<ShiftChange>, memberId: String? = null): ShiftDays
    /** [jpeg] is the two marked bands, the days above the row. */
    suspend fun readShifts(month: String, jpeg: ByteArray): ShiftDays
}

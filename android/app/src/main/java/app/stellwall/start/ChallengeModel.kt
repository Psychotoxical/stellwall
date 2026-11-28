package app.stellwall.start

import app.stellwall.api.ChallengeApi
import app.stellwall.api.ChallengeState
import app.stellwall.api.LiveEvent
import app.stellwall.api.Member
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import java.time.YearMonth
import java.time.format.TextStyle
import java.util.Locale

object ChallengeText {
    const val PAGE = "Challenge"
    fun announced(month: String) = "Neue Challenge ab 1. $month"
    fun running(month: String) = "Challenge im $month"
    const val LEAD = "Wer die meisten To-dos erledigt, gewinnt:"
    fun startsOn(month: String) = "Gezählt wird ab dem 1. $month. Jedes erledigte To-do bringt einen Punkt."
    fun points(n: Int) = if (n == 1) "1 Punkt" else "$n Punkte"
    const val WON = "Gewonnen!"
    fun wonLead(month: String) = "Du hast die Challenge im $month gewonnen:"
    const val CODE = "Code"
    const val COPY = "Kopieren"
    const val COPIED = "Kopiert"
    const val REDEEM = "Einlösen"
    const val REDEEMED = "Eingelöst"
    fun lastWinner(who: String, month: String, prize: String) = "$who hat die Challenge im $month gewonnen: $prize."

    /** "Dezember" for 2026-12. */
    fun monthName(m: String): String = runCatching { YearMonth.parse(m).month.getDisplayName(TextStyle.FULL_STANDALONE, Locale.GERMAN) }.getOrDefault(m)
}

data class ChallengeView(val state: ChallengeState, val members: List<Member>) {
    fun name(id: String) = members.firstOrNull { it.id == id }?.displayName ?: "?"
}

/** The challenge box on the start page; ticks elsewhere change the standings, so to-do hints reload it. */
class ChallengeModel(private val api: ChallengeApi) {
    private val _view = MutableStateFlow<ChallengeView?>(null)
    val view: StateFlow<ChallengeView?> = _view

    suspend fun load() {
        try {
            _view.value = ChallengeView(api.challenge(), _view.value?.members?.takeIf { it.isNotEmpty() } ?: api.members())
        } catch (e: Exception) {
            if (e is CancellationException) throw e
        }
    }

    suspend fun onLive(e: LiveEvent) { if (e == LiveEvent.Todos || e == LiveEvent.Connected) load() }

    /** The card goes at once; the server catches up. */
    suspend fun redeemed(id: String) {
        _view.update { v -> v?.copy(state = v.state.copy(won = v.state.won.filter { it.id != id })) }
        try {
            api.redeemed(id)
        } catch (e: Exception) {
            if (e is CancellationException) throw e
        }
        load()
    }
}

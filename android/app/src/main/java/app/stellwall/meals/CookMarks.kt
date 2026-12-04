package app.stellwall.meals

import app.stellwall.api.CookMark
import app.stellwall.api.CookState
import app.stellwall.api.MealsApi
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

enum class Part(val code: String) { Ingredient("i"), Step("s") }

/**
 * The ticks of the cooking view, shared with everyone cooking the same recipe that day (as the web app),
 * and who has the view open right now. A tick shows at once; the server's answer keeps all in step.
 */
class CookModel(private val api: MealsApi, private val slug: String, private val day: String) {
    private val _state = MutableStateFlow(CookState())
    val state: StateFlow<CookState> = _state.asStateFlow()

    fun by(part: Part, idx: Int): String? = _state.value.marks.firstOrNull { it.part == part.code && it.idx == idx }?.by

    suspend fun load() = quietly { _state.value = api.cook(slug, day) }

    /** Says the view is open; the screen repeats this while it stays open. */
    suspend fun here() = quietly { _state.value = api.cookHere(slug, day) }

    suspend fun leave() = quietly { api.cookLeave(slug, day) }

    suspend fun flip(part: Part, idx: Int, me: String) {
        val on = by(part, idx) == null
        val before = _state.value
        val marks = before.marks.filterNot { it.part == part.code && it.idx == idx }
        _state.value = before.copy(marks = if (on) marks + CookMark(part.code, idx, me) else marks)
        try {
            _state.value = api.cookMark(slug, day, part.code, idx, on)
        } catch (e: Exception) {
            if (e is CancellationException) throw e
            _state.value = before
        }
    }

    suspend fun reset() = quietly { _state.value = api.cookReset(slug, day) }

    private suspend fun quietly(block: suspend () -> Unit) {
        try {
            block()
        } catch (e: Exception) {
            if (e is CancellationException) throw e
        }
    }

    companion object {
        /** The server forgets an open view after 45 seconds without word. */
        const val HERE_EVERY_MS = 20_000L
    }
}

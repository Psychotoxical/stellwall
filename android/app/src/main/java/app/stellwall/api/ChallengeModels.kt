package app.stellwall.api

import kotlinx.serialization.Serializable

/** A player's ticks in the month counted so far. */
@Serializable
data class Standing(val id: String, val points: Int)

/** The challenge being announced (running = false) or counted (running = true). */
@Serializable
data class ChallengeNow(
    val id: String,
    val prize: String,
    /** YYYY-MM: the month it counts. */
    val month: String,
    val running: Boolean,
    val players: List<Standing>,
    val code: String? = null,
    val link: String? = null,
)

/** A prize this member has won and not marked as redeemed yet. */
@Serializable
data class ChallengeWon(val id: String, val prize: String, val month: String, val code: String? = null, val link: String? = null, val winners: List<String>)

@Serializable
data class ChallengeLast(val id: String, val prize: String, val month: String, val winners: List<String>)

@Serializable
data class ChallengeState(val current: ChallengeNow? = null, val won: List<ChallengeWon> = emptyList(), val last: ChallengeLast? = null)

/** What the start page needs for the challenge box. */
interface ChallengeApi {
    suspend fun challenge(): ChallengeState
    suspend fun redeemed(id: String)
    suspend fun members(): List<Member>
}

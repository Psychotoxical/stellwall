package app.stellwall.start

import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import app.stellwall.api.ApiClient
import app.stellwall.api.ApiException
import app.stellwall.api.ChallengeApi
import app.stellwall.api.ChallengeLast
import app.stellwall.api.ChallengeNow
import app.stellwall.api.ChallengeState
import app.stellwall.api.ChallengeWon
import app.stellwall.api.Contract
import app.stellwall.api.LiveEvent
import app.stellwall.api.Member
import app.stellwall.api.MemoryCookieStore
import app.stellwall.api.Standing
import app.stellwall.theme.StellwallTheme
import com.github.takahirom.roborazzi.captureRoboImage
import kotlinx.coroutines.test.runTest
import mockwebserver3.MockWebServer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

private val sam = Member("s1", "sam", "Sam", "member", "person-lilac", "flieder")
private val alex = Member("a1", "alex", "Alex", "admin", "person-mint", "salbei")

private class FakeChallenge(var state: ChallengeState) : ChallengeApi {
    val redeemed = mutableListOf<String>()
    var loads = 0
    override suspend fun challenge() = state.also { loads++ }
    override suspend fun redeemed(id: String) { redeemed += id }
    override suspend fun members() = listOf(alex, sam)
}

private val announced = ChallengeState(current = ChallengeNow("c1", "Amazon-Gutschein 15 €", "2026-12", false, listOf(Standing("s1", 0), Standing("a1", 0))))
private val running = ChallengeState(current = ChallengeNow("c1", "Amazon-Gutschein 15 €", "2026-12", true, listOf(Standing("s1", 3), Standing("a1", 1))))
private val won = ChallengeState(
    won = listOf(ChallengeWon("c1", "Amazon-Gutschein 15 €", "2026-12", "ABCD-1234", "https://www.amazon.de/gc/redeem", listOf("s1"))),
    last = ChallengeLast("c1", "Amazon-Gutschein 15 €", "2026-12", listOf("s1")),
)

class ChallengeModelTest {
    @Test fun `texts read like the web app`() {
        assertEquals("Dezember", ChallengeText.monthName("2026-12"))
        assertEquals("Neue Challenge ab 1. Dezember", ChallengeText.announced("Dezember"))
        assertEquals("1 Punkt", ChallengeText.points(1))
        assertEquals("3 Punkte", ChallengeText.points(3))
    }

    @Test fun `ticks reload the standings, redeemed takes the card away`() = runTest {
        val api = FakeChallenge(won)
        val m = ChallengeModel(api)
        m.load()
        assertEquals("Sam", m.view.value!!.name("s1"))
        m.onLive(LiveEvent.Todos)
        m.onLive(LiveEvent.Meals)
        assertEquals(2, api.loads)
        api.state = ChallengeState()
        m.redeemed("c1")
        assertEquals(listOf("c1"), api.redeemed)
        assertTrue(m.view.value!!.state.won.isEmpty())
    }
}

class ChallengeApiTest {
    private val server = MockWebServer()
    private fun api() = ApiClient(server.url("/"), MemoryCookieStore())

    @org.junit.Before fun start() = server.start()
    @org.junit.After fun stop() = server.close()

    @Test fun `the challenge parses as the server sends it`() = runTest {
        server.enqueue(Contract.response("challenge-none"))
        assertNull(api().challenge().current)
        server.enqueue(Contract.response("challenge-announced"))
        val a = api().challenge().current!!
        assertEquals("2026-12", a.month)
        assertEquals(false, a.running)
        assertNull(a.code)
        server.enqueue(Contract.response("challenge-running"))
        assertEquals(1, api().challenge().current!!.players.first().points)
        server.enqueue(Contract.response("challenge-won"))
        val w = api().challenge().won.single()
        assertEquals("ABCD-1234", w.code)
        assertEquals("https://www.amazon.de/gc/redeem", w.link)
        server.enqueue(Contract.response("challenge-redeemed"))
        api().redeemed(w.id)
        repeat(4) { server.takeRequest() }
        assertTrue(server.takeRequest().url.encodedPath.endsWith("/redeemed"))
    }

    @Test fun `taking a to-do posts, a 409 says someone was quicker`() = runTest {
        server.enqueue(Contract.response("todo-taken"))
        api().take("t1")
        assertTrue(server.takeRequest().url.encodedPath.endsWith("/api/todos/t1/take"))
        server.enqueue(Contract.response("todo-take-taken"))
        val e = runCatching { api().take("t1") }.exceptionOrNull()
        assertEquals(409, (e as ApiException).status)
    }
}

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "w360dp-h780dp-xxhdpi")
class ChallengeBoxTest {
    @get:Rule val compose = createComposeRule()

    private fun show(state: ChallengeState, name: String): FakeChallenge {
        val api = FakeChallenge(state)
        val m = ChallengeModel(api)
        compose.setContent { StellwallTheme(world = "salbei", dark = false) { Column(Modifier.padding(16.dp)) { ChallengeBox(m, "s1") } } }
        kotlinx.coroutines.runBlocking { m.load() }
        compose.waitForIdle()
        compose.onRoot().captureRoboImage("src/test/screenshots/challenge-$name.png")
        return api
    }

    @Test fun `announced before the month`() {
        show(announced, "announced")
        compose.onNodeWithText("Neue Challenge ab 1. Dezember").assertExists()
        compose.onNodeWithText(ChallengeText.startsOn("Dezember")).assertExists()
    }

    @Test fun `standings while it runs`() {
        show(running, "running")
        compose.onNodeWithText("Challenge im Dezember").assertExists()
        compose.onNodeWithText("3 Punkte").assertExists()
    }

    @Test fun `the winner sees the code and marks it redeemed`() {
        val api = show(won, "won")
        compose.onNodeWithText("ABCD-1234").assertExists()
        compose.onNodeWithText(ChallengeText.REDEEMED).performClick()
        compose.waitUntil(5_000) { api.redeemed.isNotEmpty() }
    }
}

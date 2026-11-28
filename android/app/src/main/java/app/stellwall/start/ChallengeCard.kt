package app.stellwall.start

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.stellwall.api.ChallengeWon
import app.stellwall.theme.LocalPalette
import app.stellwall.ui.GhostButton
import app.stellwall.ui.PrimaryButton
import app.stellwall.ui.RadiusMd
import app.stellwall.ui.RadiusSm
import kotlinx.coroutines.launch

/** The coloured box on the start page: a prize to win, the standings, or what one has won. */
@Composable
fun ChallengeBox(model: ChallengeModel, meId: String) {
    val v by model.view.collectAsStateWithLifecycle()
    val view = v ?: return
    val scope = rememberCoroutineScope()
    val s = view.state
    for (w in s.won) WonCard(w) { scope.launch { model.redeemed(w.id) } }
    val c = s.current
    if (c != null) {
        Box {
            val month = ChallengeText.monthName(c.month)
            Head(if (c.running) ChallengeText.running(month) else ChallengeText.announced(month))
            Line(ChallengeText.LEAD)
            Prize(c.prize)
            if (c.running) {
                val p = LocalPalette.current
                Column(Modifier.padding(top = 4.dp)) {
                    c.players.forEachIndexed { i, pl ->
                        if (i > 0) HorizontalDivider(color = p.changeInk.copy(alpha = 0.18f))
                        Row(Modifier.fillMaxWidth().padding(vertical = 5.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text(view.name(pl.id), style = MaterialTheme.typography.bodyLarge.copy(fontWeight = if (pl.id == meId) FontWeight.ExtraBold else FontWeight.Normal), color = p.changeInk)
                            Text(ChallengeText.points(pl.points), style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.Bold), color = p.changeInk)
                        }
                    }
                }
            } else {
                Line(ChallengeText.startsOn(month), small = true)
            }
        }
    } else {
        val l = s.last
        if (l != null && s.won.none { it.id == l.id }) {
            Text(
                ChallengeText.lastWinner(l.winners.joinToString(" und ") { view.name(it) }, ChallengeText.monthName(l.month), l.prize),
                style = MaterialTheme.typography.bodyMedium, color = LocalPalette.current.inkSoft, modifier = Modifier.padding(top = 12.dp),
            )
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun WonCard(w: ChallengeWon, onRedeemed: () -> Unit) {
    val p = LocalPalette.current
    val clip = LocalClipboardManager.current
    val uri = LocalUriHandler.current
    var copied by remember { mutableStateOf(false) }
    Box {
        Head(ChallengeText.WON)
        Line(ChallengeText.wonLead(ChallengeText.monthName(w.month)))
        Prize(w.prize)
        w.code?.let { code ->
            FlowRow(Modifier.padding(top = 4.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(8.dp), itemVerticalAlignment = Alignment.CenterVertically) {
                Text(
                    code, style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.Bold, letterSpacing = 1.sp), color = p.ink,
                    modifier = Modifier.clip(RadiusSm).background(p.surface).padding(horizontal = 12.dp, vertical = 6.dp).semantics { contentDescription = "${ChallengeText.CODE} $code" },
                )
                GhostButton(if (copied) ChallengeText.COPIED else ChallengeText.COPY, { clip.setText(AnnotatedString(code)); copied = true })
            }
        }
        Row(Modifier.padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            w.link?.let { link -> PrimaryButton(ChallengeText.REDEEM, { runCatching { uri.openUri(link) } }) }
            GhostButton(ChallengeText.REDEEMED, onRedeemed)
        }
    }
}

@Composable
private fun Box(content: @Composable () -> Unit) {
    val p = LocalPalette.current
    Column(
        Modifier.fillMaxWidth().padding(top = 12.dp).clip(RadiusMd).background(p.change).padding(horizontal = 16.dp, vertical = 14.dp).heightIn(min = 48.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) { content() }
}

@Composable
private fun Head(text: String) =
    Text(text, style = MaterialTheme.typography.titleLarge, color = LocalPalette.current.changeInk, modifier = Modifier.semantics { heading() })

@Composable
private fun Line(text: String, small: Boolean = false) =
    Text(text, style = if (small) MaterialTheme.typography.bodyMedium else MaterialTheme.typography.bodyLarge, color = LocalPalette.current.changeInk)

@Composable
private fun Prize(text: String) =
    Text(text, style = MaterialTheme.typography.headlineSmall.copy(fontWeight = FontWeight.ExtraBold), color = LocalPalette.current.changeInk)

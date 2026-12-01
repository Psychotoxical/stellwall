package app.stellwall.calendar

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Rect as ARect
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Checkbox
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.stellwall.api.ShiftDay
import app.stellwall.api.ShiftType
import app.stellwall.theme.LocalPalette
import app.stellwall.ui.BackLink
import app.stellwall.ui.GhostButton
import app.stellwall.ui.Notice
import app.stellwall.ui.PageHead
import app.stellwall.ui.PersonColors
import app.stellwall.ui.PrimaryButton
import com.google.mlkit.vision.documentscanner.GmsDocumentScannerOptions
import com.google.mlkit.vision.documentscanner.GmsDocumentScanning
import com.google.mlkit.vision.documentscanner.GmsDocumentScanningResult
import java.io.ByteArrayOutputStream
import java.time.format.TextStyle
import java.util.Locale
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** A marked box on the photo, in shares of its width and height. */
data class Band(val x: Float, val y: Float, val w: Float, val h: Float)

fun kindColor(k: ShiftKind): Color = when (k) {
    ShiftKind.Early -> PersonColors.of("person-sky")
    ShiftKind.Late -> PersonColors.of("person-peach")
    ShiftKind.School -> PersonColors.of("person-lilac")
    ShiftKind.Off -> PersonColors.of("person-mint")
    ShiftKind.Other -> Color(0xFFE3E7EC)
}

/** The two marked bands, one under the other, as a JPEG: the days on top, the row below. */
fun stackBands(photo: Bitmap, bands: List<Band>): ByteArray {
    val parts = bands.map { b ->
        ARect((b.x * photo.width).roundToInt(), (b.y * photo.height).roundToInt(), ((b.x + b.w) * photo.width).roundToInt(), ((b.y + b.h) * photo.height).roundToInt())
    }
    val width = parts.maxOf { it.width() }
    val scale = min(1f, 2400f / width)
    val out = Bitmap.createBitmap((width * scale).roundToInt().coerceAtLeast(1), (parts.sumOf { it.height() } * scale).roundToInt().coerceAtLeast(1), Bitmap.Config.ARGB_8888)
    val c = android.graphics.Canvas(out)
    c.drawColor(android.graphics.Color.WHITE)
    var y = 0f
    for (r in parts) {
        val h = r.height() * scale
        c.drawBitmap(photo, r, android.graphics.RectF(0f, y, r.width() * scale, y + h), null)
        y += h
    }
    return ByteArrayOutputStream().also { out.compress(Bitmap.CompressFormat.JPEG, 90, it) }.toByteArray()
}

/** Loads a photo at most about 3000 px wide, so a big camera picture does not fill the memory. */
fun loadPhoto(context: Context, uri: Uri): Bitmap? = runCatching {
    val cr = context.contentResolver
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    cr.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
    var sample = 1
    while (bounds.outWidth / (sample * 2) >= 3000) sample *= 2
    cr.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = sample }) }
}.getOrNull()

private tailrec fun Context.activity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.activity()
    else -> null
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ShiftsScreen(model: ShiftsModel, onBack: () -> Unit) {
    val s by model.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val p = LocalPalette.current
    var photo by remember { mutableStateOf<Bitmap?>(null) }
    LaunchedEffect(model) { model.load() }
    BackHandler { if (photo != null || s.found != null) { photo = null; model.dropFound() } else onBack() }

    val open = { uri: Uri? -> if (uri != null) scope.launch { photo = withContext(Dispatchers.IO) { loadPhoto(context, uri) } } }
    val gallery = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { open(it) }
    val scanned = rememberLauncherForActivityResult(ActivityResultContracts.StartIntentSenderForResult()) { r ->
        open(if (r.resultCode == Activity.RESULT_OK) GmsDocumentScanningResult.fromActivityResultIntent(r.data)?.pages?.firstOrNull()?.imageUri else null)
    }
    // Google's document scanner straightens the page; without it the gallery picker does.
    val takePhoto = {
        val a = context.activity()
        val fallback = { gallery.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }
        if (a == null) fallback()
        else runCatching {
            GmsDocumentScanning.getClient(
                GmsDocumentScannerOptions.Builder().setGalleryImportAllowed(true).setPageLimit(1)
                    .setResultFormats(GmsDocumentScannerOptions.RESULT_FORMAT_JPEG).setScannerMode(GmsDocumentScannerOptions.SCANNER_MODE_FULL).build(),
            ).getStartScanIntent(a)
        }.onFailure { fallback() }.getOrNull()
            ?.addOnSuccessListener { scanned.launch(IntentSenderRequest.Builder(it).build()) }
            ?.addOnFailureListener { fallback() }
        Unit
    }

    Column(Modifier.fillMaxSize().background(p.ground).verticalScroll(rememberScrollState()).padding(16.dp)) {
        BackLink(CalText.PAGE, onBack)
        PageHead(title = ShiftText.PAGE, sub = CalText.PAGE)
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(
                "${s.month.month.getDisplayName(TextStyle.FULL_STANDALONE, Locale.GERMAN)} ${s.month.year}",
                style = MaterialTheme.typography.titleLarge, color = p.ink, modifier = Modifier.weight(1f).semantics { heading() },
            )
            Chevron(left = true, CalText.PREV) { scope.launch { model.step(-1) } }
            Chevron(left = false, CalText.NEXT) { scope.launch { model.step(1) } }
        }
        if (s.members.size > 1) {
            Text(ShiftText.FOR_WHOM, style = MaterialTheme.typography.labelLarge, color = p.inkSoft, modifier = Modifier.padding(top = 10.dp, bottom = 6.dp))
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                for (m in s.members) Brush(m.displayName, s.who == m.id, PersonColors.of(m.color)) { scope.launch { model.forWhom(m.id) } }
            }
        }
        Text(ShiftText.LEAD, style = MaterialTheme.typography.bodyMedium, color = p.inkSoft, modifier = Modifier.padding(vertical = 10.dp))
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            for (t in s.types) Brush(t.short, s.brush == t.code, kindColor(shiftKind(t.code))) { model.pick(t.code) }
        }
        s.error?.let { Notice(it, Modifier.padding(top = 10.dp)) }
        Month(s.month, s.days, s.types) { d -> scope.launch { model.tap(d) } }

        val found = s.found
        val pic = photo
        when {
            found != null -> Found(found, s.types, onCancel = { photo = null; model.dropFound() }) { days -> photo = null; scope.launch { model.takeFound(days) } }
            pic != null -> Crop(pic, s.reading, onCancel = { photo = null }) { bands ->
                scope.launch { model.read(withContext(Dispatchers.Default) { stackBands(pic, bands) }); if (model.state.value.found == null) photo = null }
            }
            else -> FlowRow(Modifier.padding(top = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (s.reader) GhostButton(ShiftText.PHOTO, takePhoto)
                if (s.days.isNotEmpty()) GhostButton(ShiftText.CLEAR_MONTH, { model.askClear() })
            }
        }
    }

    val monthName = "${s.month.month.getDisplayName(TextStyle.FULL_STANDALONE, Locale.GERMAN)} ${s.month.year}"
    s.ask?.let { d ->
        val day = java.time.LocalDate.parse(d.date).let { "${it.dayOfWeek.getDisplayName(TextStyle.FULL, Locale.GERMAN)}, ${it.dayOfMonth}. ${it.month.getDisplayName(TextStyle.FULL, Locale.GERMAN)}" }
        app.stellwall.ui.Sheet("$day: ${ShiftText.tag(d, s.types)}", { model.dismiss() }) {
            if (d.code != s.brush) PrimaryButton(ShiftText.changeTo(s.types.firstOrNull { it.code == s.brush }?.short.orEmpty()), { scope.launch { model.change() } }, Modifier.fillMaxWidth())
            GhostButton(ShiftText.REMOVE, { scope.launch { model.remove() } }, Modifier.fillMaxWidth(), danger = true)
            GhostButton(ShiftText.CANCEL, { model.dismiss() }, Modifier.fillMaxWidth())
        }
    }
    if (s.askClear) {
        val name = s.members.firstOrNull { it.id == s.who }?.displayName.orEmpty()
        app.stellwall.ui.Sheet(ShiftText.clearAsk(name, monthName), { model.dismiss() }) {
            Text(ShiftText.CLEAR_HINT, style = MaterialTheme.typography.bodyMedium, color = p.inkSoft)
            GhostButton(ShiftText.CLEAR_MONTH, { scope.launch { model.clearMonth() } }, Modifier.fillMaxWidth(), danger = true)
            GhostButton(ShiftText.CANCEL, { model.dismiss() }, Modifier.fillMaxWidth())
        }
    }
}

@Composable
private fun Brush(text: String, on: Boolean, color: Color, onClick: () -> Unit) {
    val p = LocalPalette.current
    Box(
        Modifier.heightIn(min = 44.dp).clip(RoundedCornerShape(50)).background(if (on) p.primary else color)
            .border(1.dp, if (on) p.primary else p.rule, RoundedCornerShape(50))
            .selectable(selected = on, role = Role.RadioButton, onClick = onClick).padding(horizontal = 14.dp),
        contentAlignment = Alignment.Center,
    ) { Text(text, style = MaterialTheme.typography.labelLarge, color = if (on) p.primaryInk else PersonColors.INK) }
}

@Composable
private fun Month(month: java.time.YearMonth, days: Map<String, ShiftDay>, types: List<ShiftType>, onTap: (String) -> Unit) {
    val p = LocalPalette.current
    val lead = month.atDay(1).dayOfWeek.value - 1
    val cells = lead + month.lengthOfMonth()
    Column(Modifier.padding(top = 14.dp).fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(p.surface).border(1.dp, p.rule, RoundedCornerShape(14.dp)).padding(6.dp)) {
        Row {
            for (w in listOf("Mo", "Di", "Mi", "Do", "Fr", "Sa", "So")) Text(w, Modifier.weight(1f).padding(vertical = 4.dp), textAlign = TextAlign.Center, style = MaterialTheme.typography.labelSmall, color = p.inkSoft)
        }
        for (row in 0 until (cells + 6) / 7) {
            Row {
                for (col in 0 until 7) {
                    val n = row * 7 + col - lead + 1
                    if (n < 1 || n > month.lengthOfMonth()) { Spacer(Modifier.weight(1f)); continue }
                    val date = month.atDay(n).toString()
                    val d = days[date]
                    val label = d?.let { ShiftText.tag(it, types) }
                    Column(
                        Modifier.weight(1f).padding(1.dp).heightIn(min = 56.dp).clip(RoundedCornerShape(8.dp))
                            .background(d?.let { kindColor(shiftKind(it.code)) } ?: Color.Transparent)
                            .clickable(role = Role.Button) { onTap(date) }
                            .semantics { contentDescription = "$n. ${label ?: ShiftText.NONE}" }
                            .padding(vertical = 5.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(3.dp),
                    ) {
                        Text("$n", style = MaterialTheme.typography.titleMedium, color = if (d != null) PersonColors.INK else p.ink)
                        Text(label.orEmpty(), style = MaterialTheme.typography.labelSmall.copy(fontSize = 10.sp, fontWeight = FontWeight.Bold), color = PersonColors.INK, maxLines = 1, softWrap = false)
                    }
                }
            }
        }
    }
}

/** Two boxes on the photo: the row with the days, then one's own row. Only these are sent. */
@Composable
private fun Crop(photo: Bitmap, reading: Boolean, onCancel: () -> Unit, onRead: (List<Band>) -> Unit) {
    val p = LocalPalette.current
    val bands = remember(photo) { mutableStateListOf<Band>() }
    var draft by remember { mutableStateOf<Band?>(null) }
    val step = bands.size
    Column(Modifier.padding(top = 18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        listOf(ShiftText.MARK_DAYS, ShiftText.MARK_ROW).forEachIndexed { i, t ->
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                val done = i < step
                val now = i == step
                Box(Modifier.padding(0.dp).clip(RoundedCornerShape(50)).background(if (now) p.primary else if (done) PersonColors.of("person-mint") else p.field).padding(horizontal = 9.dp, vertical = 3.dp)) {
                    Text(if (done) "✓" else "${i + 1}", style = MaterialTheme.typography.labelLarge, color = if (now) p.primaryInk else PersonColors.INK)
                }
                Text(t, style = MaterialTheme.typography.titleSmall, color = if (now) p.ink else p.inkSoft, modifier = if (now) Modifier.semantics { heading() } else Modifier)
            }
        }
        Text(if (step < 2) ShiftText.MARK_HINT else ShiftText.MARKED_HINT, style = MaterialTheme.typography.bodyMedium, color = p.inkSoft)
        Box(Modifier.fillMaxWidth().aspectRatio(photo.width.toFloat() / photo.height).clip(RoundedCornerShape(8.dp)).border(1.dp, p.rule, RoundedCornerShape(8.dp))) {
            Image(photo.asImageBitmap(), contentDescription = null, contentScale = ContentScale.FillBounds, modifier = Modifier.fillMaxSize())
            Canvas(
                Modifier.fillMaxSize().pointerInput(photo) {
                    var start = Offset.Zero
                    detectDragGestures(
                        onDragStart = { o -> start = o },
                        onDrag = { change, _ ->
                            if (bands.size < 2) {
                                val e = change.position
                                draft = Band(min(start.x, e.x) / size.width, min(start.y, e.y) / size.height, abs(e.x - start.x) / size.width, abs(e.y - start.y) / size.height)
                            }
                        },
                        onDragEnd = {
                            draft?.let { d -> if (d.w > 0.02f && d.h > 0.005f && bands.size < 2) bands.add(d.clamped()) }
                            draft = null
                        },
                        onDragCancel = { draft = null },
                    )
                },
            ) {
                val draw = { b: Band, c: Color ->
                    drawRect(c.copy(alpha = 0.18f), Offset(b.x * size.width, b.y * size.height), Size(b.w * size.width, b.h * size.height))
                    drawRect(c, Offset(b.x * size.width, b.y * size.height), Size(b.w * size.width, b.h * size.height), style = Stroke(3.dp.toPx()))
                }
                bands.forEachIndexed { i, b -> draw(b, if (i == 0) p.primary else p.change) }
                draft?.let { draw(it, if (bands.isEmpty()) p.primary else p.change) }
            }
            androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxSize()) {
                bands.forEachIndexed { i, b ->
                    Text(
                        if (i == 0) ShiftText.BOX_DAYS else ShiftText.BOX_ROW,
                        style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.ExtraBold),
                        color = if (i == 0) p.primaryInk else p.changeInk,
                        modifier = Modifier.padding(start = maxWidth * b.x, top = (maxHeight * b.y - 16.dp).coerceAtLeast(0.dp))
                            .background(if (i == 0) p.primary else p.change, RoundedCornerShape(topStart = 4.dp, topEnd = 4.dp)).padding(horizontal = 6.dp, vertical = 1.dp),
                    )
                }
            }
            if (step < 2) {
                Text(
                    if (step == 0) ShiftText.NOW_DAYS else ShiftText.NOW_ROW,
                    style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.ExtraBold), textAlign = TextAlign.Center,
                    color = if (step == 0) p.primaryInk else p.changeInk,
                    modifier = Modifier.align(Alignment.BottomCenter).fillMaxWidth().padding(8.dp).clip(RoundedCornerShape(10.dp))
                        .background(if (step == 0) p.primary else p.change).padding(horizontal = 12.dp, vertical = 8.dp),
                )
            }
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (step > 0) GhostButton(ShiftText.AGAIN, { bands.removeAt(bands.lastIndex) })
            GhostButton(ShiftText.CANCEL, onCancel)
            PrimaryButton(if (reading) ShiftText.READING else ShiftText.READ, { onRead(bands.toList()) }, enabled = step == 2 && !reading)
        }
        if (step < 2) Text(if (step == 0) ShiftText.NEED_DAYS else ShiftText.NEED_ROW, style = MaterialTheme.typography.bodySmall, color = p.inkSoft)
    }
}

private fun Band.clamped(): Band {
    val x0 = max(0f, x)
    val y0 = max(0f, y)
    return Band(x0, y0, min(1f - x0, w), min(1f - y0, h))
}

/** What the photo gave, to check: each day can be changed or left out before it is saved. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Found(days: List<ShiftDay>, types: List<ShiftType>, onCancel: () -> Unit, onTake: (List<ShiftDay>) -> Unit) {
    val p = LocalPalette.current
    val rows = remember(days) { mutableStateListOf(*days.map { it to true }.toTypedArray()) }
    val label = { d: String -> java.time.LocalDate.parse(d).let { "${it.dayOfWeek.getDisplayName(TextStyle.SHORT, Locale.GERMAN)} ${it.dayOfMonth}.${it.monthValue}." } }
    Column(Modifier.padding(top = 18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(ShiftText.FOUND, style = MaterialTheme.typography.titleMedium, color = p.ink, modifier = Modifier.semantics { heading() })
        Text(if (rows.isEmpty()) ShiftText.FOUND_NONE else ShiftText.FOUND_HINT, style = MaterialTheme.typography.bodyMedium, color = p.inkSoft)
        rows.forEachIndexed { i, (d, keep) ->
            if (i > 0) HorizontalDivider(color = p.rule)
            var menu by remember { mutableStateOf(false) }
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Checkbox(keep, { rows[i] = d to it }, modifier = Modifier.semantics { contentDescription = ShiftText.keep(label(d.date)) })
                Text(label(d.date), style = MaterialTheme.typography.bodyLarge, color = p.ink, modifier = Modifier.weight(1f))
                Box {
                    GhostButton(ShiftText.option(d, types), { menu = true }, Modifier.semantics { contentDescription = ShiftText.shiftOf(label(d.date)) })
                    DropdownMenu(menu, { menu = false }) {
                        for (t in types) DropdownMenuItem(text = { Text(t.short) }, onClick = { rows[i] = ShiftDay(d.date, t.code) to keep; menu = false })
                    }
                }
            }
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            GhostButton(ShiftText.CANCEL, onCancel)
            PrimaryButton(ShiftText.TAKE, { onTake(rows.filter { it.second }.map { it.first }) }, enabled = rows.any { it.second })
        }
    }
}

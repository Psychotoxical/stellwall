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
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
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
import androidx.compose.ui.platform.testTag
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
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** A marked part of the photo, in shares of its width and height. */
data class Band(val x: Float, val y: Float, val w: Float, val h: Float)

fun kindColor(k: ShiftKind): Color = when (k) {
    ShiftKind.Early -> PersonColors.of("person-sky")
    ShiftKind.Late -> PersonColors.of("person-peach")
    ShiftKind.Night -> Color(0xFF9FB0E0)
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

/**
 * Two bands across the photo: the row with the days, then one's own row. A tap snaps a band to the table row under it,
 * a large copy shows what will be read. Only these bands are sent.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun Crop(photo: Bitmap, reading: Boolean, onCancel: () -> Unit, onRead: (List<Band>) -> Unit) {
    val p = LocalPalette.current
    val lines = remember(photo) { TableRows.lines(TableRows.darkness(photo)) }
    val bands = remember(photo) { mutableStateListOf<RowBand?>(null, null) }
    var step by remember(photo) { mutableStateOf(0) }
    var zoom by remember(photo) { mutableStateOf(2) }
    val cur = bands[step]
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
        Text(ShiftText.MARK_HINT, style = MaterialTheme.typography.bodyMedium, color = p.inkSoft)
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End, verticalAlignment = Alignment.CenterVertically) {
            GhostButton("−", { zoom = max(1, zoom - 1) }, Modifier.semantics { contentDescription = ShiftText.ZOOM_OUT })
            Text("$zoom×", style = MaterialTheme.typography.titleSmall, modifier = Modifier.padding(horizontal = 10.dp))
            GhostButton("+", { zoom = min(4, zoom + 1) }, Modifier.semantics { contentDescription = ShiftText.ZOOM_IN })
        }
        androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxWidth().clip(RoundedCornerShape(8.dp)).border(1.dp, p.rule, RoundedCornerShape(8.dp))) {
            val w = maxWidth * zoom
            val h = w * (photo.height.toFloat() / photo.width)
            Box(Modifier.fillMaxWidth().heightIn(max = 480.dp).verticalScroll(rememberScrollState()).horizontalScroll(rememberScrollState())) {
                Box(Modifier.width(w).height(h)) {
                    Image(photo.asImageBitmap(), contentDescription = null, contentScale = ContentScale.FillBounds, modifier = Modifier.fillMaxSize())
                    Canvas(
                        Modifier.fillMaxSize().testTag("shift-photo").pointerInput(photo, step) {
                            detectTapGestures { o -> bands[step] = TableRows.rowAt(lines, (o.y / size.height).toDouble().coerceIn(0.0, 1.0)) }
                        },
                    ) {
                        bands.forEachIndexed { i, b ->
                            if (b == null) return@forEachIndexed
                            val c = if (i == 0) p.primary else p.change
                            val top = (b.top * size.height).toFloat()
                            val bh = ((b.bottom - b.top) * size.height).toFloat()
                            drawRect(c.copy(alpha = 0.2f), Offset(0f, top), Size(size.width, bh))
                            drawRect(c, Offset(0f, top), Size(size.width, 3.dp.toPx()))
                            drawRect(c, Offset(0f, top + bh - 3.dp.toPx()), Size(size.width, 3.dp.toPx()))
                        }
                    }
                    bands.forEachIndexed { i, b ->
                        if (b == null) return@forEachIndexed
                        Text(
                            if (i == 0) ShiftText.BOX_DAYS else ShiftText.BOX_ROW,
                            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.ExtraBold),
                            color = if (i == 0) p.primaryInk else p.changeInk,
                            modifier = Modifier.padding(top = (h * b.top.toFloat() - 16.dp).coerceAtLeast(0.dp))
                                .background(if (i == 0) p.primary else p.change, RoundedCornerShape(topStart = 4.dp, topEnd = 4.dp)).padding(horizontal = 6.dp, vertical = 1.dp),
                        )
                    }
                }
            }
        }
        if (cur == null) {
            Text(
                if (step == 0) ShiftText.NOW_DAYS else ShiftText.NOW_ROW,
                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.ExtraBold), textAlign = TextAlign.Center,
                color = if (step == 0) p.primaryInk else p.changeInk,
                modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(if (step == 0) p.primary else p.change).padding(horizontal = 12.dp, vertical = 10.dp),
            )
        } else {
            val tint = if (step == 0) p.primary else p.change
            Column(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(p.surface).border(2.dp, tint, RoundedCornerShape(14.dp)).padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(ShiftText.PREVIEW, style = MaterialTheme.typography.titleSmall)
                val strip = remember(photo, cur) { bandBitmap(photo, cur) }
                val stripH = 52.dp
                Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(6.dp)).background(Color.White).horizontalScroll(rememberScrollState())) {
                    Image(strip.asImageBitmap(), contentDescription = null, contentScale = ContentScale.FillBounds, modifier = Modifier.height(stripH).width(stripH * (strip.width.toFloat() / strip.height)))
                }
                Text(if (step == 0) ShiftText.PREVIEW_DAYS else ShiftText.PREVIEW_ROW, style = MaterialTheme.typography.bodySmall, color = p.inkSoft)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    GhostButton(ShiftText.ROW_UP, { bands[step] = TableRows.step(lines, cur, -1) })
                    GhostButton(ShiftText.ROW_DOWN, { bands[step] = TableRows.step(lines, cur, 1) })
                    GhostButton("↑", { bands[step] = TableRows.nudge(cur, -1) }, Modifier.semantics { contentDescription = ShiftText.BIT_UP })
                    GhostButton("↓", { bands[step] = TableRows.nudge(cur, 1) }, Modifier.semantics { contentDescription = ShiftText.BIT_DOWN })
                }
            }
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (step == 1) GhostButton(ShiftText.BACK_TO_DAYS, { step = 0 })
            GhostButton(ShiftText.CANCEL, onCancel)
            if (step == 0) {
                PrimaryButton(ShiftText.NEXT, { step = 1 }, enabled = cur != null)
            } else {
                PrimaryButton(if (reading) ShiftText.READING else ShiftText.READ, {
                    val (d, r) = bands[0] to bands[1]
                    if (d != null && r != null) onRead(listOf(d, r).map { Band(0f, it.top.toFloat(), 1f, (it.bottom - it.top).toFloat()) })
                }, enabled = cur != null && bands[0] != null && !reading)
            }
        }
        if (cur == null) Text(if (step == 0) ShiftText.NEED_DAYS else ShiftText.NEED_ROW, style = MaterialTheme.typography.bodySmall, color = p.inkSoft)
    }
}

/** The band of the photo as its own picture, at most 2400 px wide, for the large preview. */
private fun bandBitmap(photo: Bitmap, b: RowBand): Bitmap {
    val y = (b.top * photo.height).roundToInt().coerceIn(0, photo.height - 1)
    val h = ((b.bottom - b.top) * photo.height).roundToInt().coerceIn(1, photo.height - y)
    val cut = Bitmap.createBitmap(photo, 0, y, photo.width, h)
    val scale = min(1f, 2400f / cut.width)
    return if (scale < 1f) Bitmap.createScaledBitmap(cut, 2400, max(1, (h * scale).roundToInt()), true) else cut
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

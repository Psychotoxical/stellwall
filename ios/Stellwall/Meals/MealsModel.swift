import Foundation
import Observation

struct RecipeRef: Codable, Equatable, Hashable { let id: String; let slug: String; let name: String }
/** servingsKnown false: Mealie has no servings (a baking sheet); the amounts are as written. */
struct RecipeSummary: Codable, Equatable, Identifiable { let id: String; let slug: String; let name: String; let servings: Int; let hasImage: Bool; var servingsKnown: Bool? = nil; var categories: [RecipeCategory]? = nil }
/** A Mealie category ("Backen", "Indisch"). */
struct RecipeCategory: Codable, Equatable, Hashable, Identifiable { let id: String; let slug: String; let name: String }
struct Ingredient: Codable, Equatable, Hashable { let quantity: Double?; let unit: String?; let food: String; let note: String }
struct Recipe: Codable, Equatable { let id: String; let slug: String; let name: String; let servings: Int; let hasImage: Bool; let ingredients: [Ingredient]; let steps: [String]; var servingsKnown: Bool? = nil; var categories: [RecipeCategory]? = nil }

/** Lunch on one day: a recipe from Mealie or a free text. */
struct Meal: Codable, Equatable { let date: String; let recipe: RecipeRef?; let text: String?; let cookId: String?; let servings: Int; let updatedBy: String }
/** A meal taken to another day: `swapped` when the meal planned there took its place. */
struct MealMove: Codable, Equatable { let swapped: Bool; let meals: [Meal] }
/** The last move, to put back from the note below the week. */
struct MoveNote: Equatable { let text: String; let from: Day; let to: Day }

struct ShopLine: Codable, Equatable, Hashable {
    let food: String
    let quantity: String
    var display: String = ""

    init(food: String, quantity: String, display: String = "") {
        self.food = food
        self.quantity = quantity
        self.display = display
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        food = try c.decode(String.self, forKey: .food)
        quantity = try c.decode(String.self, forKey: .quantity)
        display = (try? c.decode(String.self, forKey: .display)) ?? ""
    }
}

struct ShopPreview: Codable, Equatable { let listId: String; let listName: String; let special: [ShopLine]; let pantry: [ShopLine]; let missing: [String] }
struct CommitResult: Codable, Equatable { let added: Int; let listId: String; let listName: String }
struct Staple: Codable, Equatable, Identifiable { let id: String; let name: String; let variants: [String] }

protocol MealsAPI {
    func members() async throws -> [Member]
    func meals(week: String) async throws -> [Meal]
    func saveMeal(date: String, recipe: RecipeRef?, text: String?, cookId: String?, servings: Int) async throws
    func deleteMeal(date: String) async throws
    func moveMeal(from: String, to: String) async throws -> MealMove
    func recipes(_ q: String) async throws -> [RecipeSummary]
    func recipe(_ slug: String) async throws -> Recipe
    func recipeImage(_ id: String) async throws -> Data
    func shopPreview(dates: [String], servings: Int?) async throws -> ShopPreview
    func shopCommit(_ lines: [ShopLine]) async throws -> CommitResult
    func pantry() async throws -> [Staple]
    func addStaple(_ name: String) async throws
    func deleteStaple(_ id: String) async throws
    func shopRecipe(slug: String, servings: Int) async throws -> ShopPreview
    func importRecipe(url: String?, text: String?, images: [Data]) async throws -> RecipeSummary
    func categories() async throws -> [RecipeCategory]
    func setCategories(slug: String, ids: [String]) async throws -> Recipe
    /** Who is signed in; the cooking view marks the own ticks. */
    func me() async throws -> Member?
    func cook(slug: String, day: String) async throws -> CookState
    func cookMark(slug: String, day: String, part: String, idx: Int, on: Bool) async throws -> CookState
    func cookReset(slug: String, day: String) async throws -> CookState
    func cookHere(slug: String, day: String) async throws -> CookState
    func cookLeave(slug: String, day: String) async throws
}

/** A tick in the cooking view: part "i" an ingredient, "s" a step; by: who ticked it. */
struct CookMark: Codable, Equatable { let part: String; let idx: Int; let by: String }

/** The shared ticks of a recipe on a day, and who has the cooking view open right now. */
struct CookState: Codable, Equatable {
    var marks: [CookMark] = []
    var with: [String] = []
}

/** Stand-ins for test doubles that do not need the recipe book; the server client has its own. */
extension MealsAPI {
    func shopRecipe(slug: String, servings: Int) async throws -> ShopPreview { throw APIError(status: 500, code: "unsupported") }
    func importRecipe(url: String?, text: String?, images: [Data]) async throws -> RecipeSummary { throw APIError(status: 500, code: "unsupported") }
    func categories() async throws -> [RecipeCategory] { [] }
    func moveMeal(from: String, to: String) async throws -> MealMove { throw APIError(status: 500, code: "unsupported") }
    func setCategories(slug: String, ids: [String]) async throws -> Recipe { throw APIError(status: 500, code: "unsupported") }
    func me() async throws -> Member? { nil }
    func cook(slug: String, day: String) async throws -> CookState { CookState() }
    func cookMark(slug: String, day: String, part: String, idx: Int, on: Bool) async throws -> CookState { CookState() }
    func cookReset(slug: String, day: String) async throws -> CookState { CookState() }
    func cookHere(slug: String, day: String) async throws -> CookState { CookState() }
    func cookLeave(slug: String, day: String) async throws {}
}

extension APIClient: MealsAPI {
    private func cookPath(_ slug: String, _ day: String) -> String { "api/cook/\(slug)/\(day)" }
    func cook(slug: String, day: String) async throws -> CookState { try await json(CookState.self, "GET", cookPath(slug, day)) }
    func cookMark(slug: String, day: String, part: String, idx: Int, on: Bool) async throws -> CookState {
        try await json(CookState.self, "PUT", cookPath(slug, day) + "/marks", body: CookMarkBody(part: part, idx: idx, on: on))
    }
    func cookReset(slug: String, day: String) async throws -> CookState { try await json(CookState.self, "DELETE", cookPath(slug, day) + "/marks") }
    func cookHere(slug: String, day: String) async throws -> CookState { try await json(CookState.self, "POST", cookPath(slug, day) + "/here") }
    func cookLeave(slug: String, day: String) async throws { _ = try await send("DELETE", cookPath(slug, day) + "/here") }
    func meals(week: String) async throws -> [Meal] { try await json([Meal].self, "GET", "api/meals", query: [("week", week)]) }

    /** Both keys must be there, one of them null. */
    func saveMeal(date: String, recipe: RecipeRef?, text: String?, cookId: String?, servings: Int) async throws {
        let r: Any = orNull(recipe.map { ["id": $0.id, "slug": $0.slug, "name": $0.name] })
        let body: [String: Any] = ["recipe": r, "text": orNull(text), "cookId": orNull(cookId), "servings": servings]
        try await send("PUT", "api/meals/\(date)", body: try JSONSerialization.data(withJSONObject: body))
    }

    func deleteMeal(date: String) async throws { try await send("DELETE", "api/meals/\(date)") }
    func moveMeal(from: String, to: String) async throws -> MealMove {
        try APIClient.decoder.decode(MealMove.self, from: try await send("POST", "api/meals/move", body: try APIClient.encoder.encode(["from": from, "to": to])))
    }
    func recipes(_ q: String) async throws -> [RecipeSummary] { try await json([RecipeSummary].self, "GET", "api/recipes", query: [("q", q)]) }
    func recipe(_ slug: String) async throws -> Recipe { try await json(Recipe.self, "GET", "api/recipes/\(slug)") }
    func recipeImage(_ id: String) async throws -> Data { try await send("GET", "api/recipes/\(id)/image") }

    func shopPreview(dates: [String], servings: Int?) async throws -> ShopPreview {
        var b: [String: Any] = ["dates": dates]
        if let servings { b["servings"] = servings }
        return try APIClient.decoder.decode(ShopPreview.self, from: try await send("POST", "api/meals/shopping/preview", body: try JSONSerialization.data(withJSONObject: b)))
    }

    func shopRecipe(slug: String, servings: Int) async throws -> ShopPreview {
        let b: [String: Any] = ["recipe": ["slug": slug, "servings": servings]]
        return try APIClient.decoder.decode(ShopPreview.self, from: try await send("POST", "api/meals/shopping/preview", body: try JSONSerialization.data(withJSONObject: b)))
    }

    /** A link, or typed text and/or photographed pages for Mealie's AI. */
    func importRecipe(url: String?, text: String?, images: [Data]) async throws -> RecipeSummary {
        var b: [String: Any] = [:]
        if let url { b["url"] = url }
        if let text { b["text"] = text }
        if !images.isEmpty { b["images"] = images.map { ["data": $0.base64EncodedString(), "type": "image/jpeg"] } }
        return try APIClient.decoder.decode(RecipeSummary.self, from: try await send("POST", "api/recipes/import", body: try JSONSerialization.data(withJSONObject: b), timeout: 200))
    }

    func categories() async throws -> [RecipeCategory] { try await json([RecipeCategory].self, "GET", "api/recipe-categories") }

    func setCategories(slug: String, ids: [String]) async throws -> Recipe {
        try APIClient.decoder.decode(Recipe.self, from: try await send("PUT", "api/recipes/\(slug)/categories", body: try APIClient.encoder.encode(["ids": ids])))
    }

    func shopCommit(_ lines: [ShopLine]) async throws -> CommitResult {
        let b = ["lines": lines.map { ["food": $0.food, "quantity": $0.quantity] }]
        return try APIClient.decoder.decode(CommitResult.self, from: try await send("POST", "api/meals/shopping/commit", body: try JSONSerialization.data(withJSONObject: b)))
    }

    func pantry() async throws -> [Staple] { try await json([Staple].self, "GET", "api/pantry") }
    func addStaple(_ name: String) async throws { try await send("POST", "api/pantry", body: try APIClient.encoder.encode(["name": name])) }
    func deleteStaple(_ id: String) async throws { try await send("DELETE", "api/pantry/\(id)") }
}

/** Amounts as a cook reads them, as in shared/src/meals/ingredients.ts. */
enum Amounts {
    private static let glyphs: [(Double, String)] = [(0.25, "¼"), (1.0 / 3, "⅓"), (0.5, "½"), (2.0 / 3, "⅔"), (0.75, "¾")]

    static func format(_ q: Double) -> String {
        if q >= 100 { return "\(Int(q.rounded()))" }
        let whole = Int(q.rounded(.down))
        let frac = q - Double(whole)
        if frac < 0.02 { return "\(whole)" }
        if frac > 0.98 { return "\(whole + 1)" }
        if let g = glyphs.first(where: { abs($0.0 - frac) < 0.02 }) { return whole != 0 ? "\(whole) \(g.1)" : g.1 }
        let r = (q * 100).rounded() / 100
        let s = r == r.rounded(.down) ? "\(Int(r))" : "\(r)"
        return s.replacingOccurrences(of: ".", with: ",")
    }

    /** "100 g" for the given servings factor; nothing when the recipe gives no amount. */
    static func line(_ i: Ingredient, factor: Double) -> String { [i.quantity.map { format($0 * factor) }, i.unit].compactMap { $0 }.joined(separator: " ") }
}

/** The web app's meal wording. */
/** The recipe book's category chips: categories with recipes, fullest first; combined they narrow the list. */
enum CategoryFilter {
    static let without = "(ohne)"

    static func chips(_ list: [RecipeSummary]) -> [RecipeCategory] {
        var count: [String: (RecipeCategory, Int)] = [:]
        for r in list { for c in r.categories ?? [] { count[c.slug] = (c, (count[c.slug]?.1 ?? 0) + 1) } }
        return count.values.sorted { $0.1 != $1.1 ? $0.1 > $1.1 : $0.0.name.localizedCompare($1.0.name) == .orderedAscending }.map(\.0)
    }

    /** "Ohne Kategorie" stands alone; any other chip turns it off. */
    static func flip(_ picked: [String], _ slug: String) -> [String] {
        if slug == without { return picked.contains(without) ? [] : [without] }
        return picked.contains(slug) ? picked.filter { $0 != slug } : picked.filter { $0 != without } + [slug]
    }

    static func shown(_ list: [RecipeSummary], _ picked: [String]) -> [RecipeSummary] {
        if picked.contains(without) { return list.filter { $0.categories?.isEmpty ?? true } }
        return list.filter { r in picked.allSatisfy { s in r.categories?.contains { $0.slug == s } ?? false } }
    }
}

enum MealText {
    /** Food and note in one line; "und Mehl zum Arbeiten" follows without a comma. */
    static func foodLine(_ i: Ingredient) -> String {
        if i.note.isEmpty { return i.food }
        let joins = ["und ", "oder ", "plus "].contains { i.note.lowercased().hasPrefix($0) }
        return i.food + (joins ? " " : ", ") + i.note
    }
    static let categories = "Kategorien"
    static let categoryFilter = "Nach Kategorie zeigen"
    static let noCategory = "Ohne Kategorie"
    static let categoriesHint = "Antippen, was passt. Ohne Kategorie steht das Rezept unter „Ohne Kategorie“."
    static let categoriesNone = "In Mealie gibt es noch keine Kategorien."
    static let categoryEmpty = "Keine Rezepte in dieser Auswahl."
    /** A step as Mealie writes it: **bold** and *italic* shown, the stars not; plain text where it is no Markdown. */
    static func step(_ s: String) -> AttributedString {
        (try? AttributedString(markdown: s, options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace))) ?? AttributedString(s)
    }
    static let page = "Essensplan"
    static let title = "Was gibt es mittags?"
    static let lunch = "Mittag"
    static let nothing = "Noch nichts geplant"
    static let thisWeek = "Diese Woche"
    static let prev = "Woche davor"
    static let next = "Woche danach"
    static func plan(_ day: String) -> String { "Mittag am \(day)" }
    static let recipe = "Rezept"
    static let freeText = "Freier Text"
    static let search = "Rezept suchen"
    static let searchEmpty = "Kein Rezept gefunden."
    static let text = "Was gibt es?"
    static let textHint = "Zum Beispiel „Pizza bestellen“ oder „Reste“."
    static let cook = "Wer kocht?"
    static let nobody = "Noch offen"
    static let servings = "Portionen"
    static let fewer = "Eine Portion weniger"
    static let more = "Eine Portion mehr"
    static let showRecipe = "Rezept ansehen"
    static let remove = "Aus dem Plan nehmen"
    static func cooks(_ name: String) -> String { "\(name) kocht" }
    static let shopWeek = "Zutaten der Woche einkaufen"
    static let shopRecipe = "Zutaten auf die Einkaufsliste"
    static let shopTitle = "Zutaten einkaufen"
    static let special = "Das wird gebraucht"
    static let pantry = "Habt ihr das da?"
    static let pantryHint = "Grundvorrat, nur anhaken, was fehlt."
    static func putOn(_ n: Int, _ list: String) -> String { n == 1 ? "1 Sache auf „\(list)“ setzen" : "\(n) Sachen auf „\(list)“ setzen" }
    static func done(_ n: Int, _ list: String) -> String { n == 1 ? "1 Sache steht jetzt auf „\(list)“." : "\(n) Sachen stehen jetzt auf „\(list)“." }
    static let toList = "Zur Einkaufsliste"
    static let finished = "Fertig"
    static let nothingToBuy = "Für diese Tage sind keine Rezepte mit Zutaten geplant."
    static func missing(_ names: String) -> String { "Nicht gefunden in Mealie: \(names)" }
    static let ingredients = "Zutaten"
    static let steps = "So geht es"
    static let awake = "Der Bildschirm bleibt an, solange das Rezept offen ist. Erledigtes einfach antippen, wer mitkocht, sieht es sofort."
    static let resetTicks = "Haken zurücksetzen"
    static func cookingWith(_ names: [String]) -> String { "Kocht mit: " + names.joined(separator: ", ") }
    static func tickedBy(_ name: String) -> String { "abgehakt von \(name)" }
    static let staples = "Grundvorrat"
    static let recipes = "Rezepte"
    static let noRecipes = "In Mealie sind noch keine Rezepte."
    static let addRecipe = "Rezept hinzufügen"
    static let ways = [("photo", "Foto"), ("link", "Link"), ("text", "Eintippen")]
    static let scan = "Rezept fotografieren"
    static let photosHint = "Bis zu vier Seiten, zum Beispiel aus einem Kochbuch. Mealie liest sie mit seiner KI."
    static let link = "Link zum Rezept"
    static let recipeText = "Rezept"
    static let recipeTextHint = "Zutaten und Schritte, so wie sie im Rezept stehen. Mealie macht daraus ein Rezept."
    static let importing = "Mealie liest das Rezept. Das kann bis zu einer Minute dauern."
    static let importButton = "Rezept anlegen"
    static let asWritten = "Mengen wie im Rezept"
    static let planRecipe = "Einplanen"
    static let planFor = "Für welchen Tag?"
    static func planned(_ day: String) -> String { "Für \(day) eingeplant." }
    static func pages(_ n: Int) -> String { n == 1 ? "1 Seite fotografiert" : "\(n) Seiten fotografiert" }
    static let staplesLead = "Was bei euch meistens da ist. Diese Zutaten fragt Stellwall beim Einkaufen nach, statt sie gleich auf die Liste zu setzen."
    static let stapleAdd = "Zum Grundvorrat"
    static let stapleName = "Neue Grundzutat"
    static func stapleRemove(_ n: String) -> String { "\(n) entfernen" }
    static let stapleExists = "Das steht schon im Grundvorrat."
    static func todayLunch(_ what: String) -> String { "Heute Mittag: \(what)" }
    static let invalid = "Bitte die Eingaben prüfen."
    static let generic = "Das hat nicht geklappt. Bitte noch einmal versuchen."
    static let save = "Speichern"
    static let cancel = "Abbrechen"
    static let errors = [
        "mealie_not_configured": "Mealie ist noch nicht verbunden. Die Verwaltung richtet das unter Mehr → Mealie ein. Freier Text geht trotzdem.",
        "mealie_auth": "Mealie hat den Schlüssel abgelehnt. Die Verwaltung muss ihn unter Mehr → Mealie erneuern.",
        "mealie_unreachable": "Mealie antwortet gerade nicht. Freier Text geht trotzdem.",
        "mealie_bad": "Mealie hat eine unerwartete Antwort geschickt.",
        "mealie_import_failed": "Mealie konnte daraus kein Rezept machen. Ein schärferes Foto oder ein anderer Link hilft oft.",
        "meal_list_hidden": "Du siehst die Einkaufsliste für den Essensplan nicht. Die Verwaltung kann sie freigeben.",
    ]

    static func error(_ e: Error) -> String { (e as? APIError).flatMap { errors[$0.code] } ?? generic }
    static func dayName(_ d: Day) -> String { d.format("EEEE, d.M.") }
    static func shortDay(_ d: Day) -> String { "\(Days.weekdayShort(d)), \(d.day).\(d.format("M"))." }
    static func chipDay(_ d: Day) -> String { "\(Days.weekdayShort(d)) \(d.day)." }
    static let moveTo = "Verschieben auf"
    static let tomorrow = "Morgen"
    static let toTomorrow = "Auf morgen verschieben"
    static let nextWeek = "Nächste Woche …"
    static let moveHint = "Ist der Tag belegt, tauschen die beiden Essen."
    static let dragHint = "Gedrückt halten und auf einen anderen Tag ziehen."
    static let undo = "Rückgängig"
    static func moved(_ what: String, _ day: String) -> String { "\(what) jetzt am \(day)" }
    static func swapped(_ a: String, _ b: String) -> String { "Getauscht: \(a) und \(b)" }
}

/** What the meal sheet holds. */
struct MealDraft: Equatable { var useText: Bool; var recipe: RecipeRef?; var text: String; var cookId: String?; var servings: Int }

@MainActor
@Observable
final class MealsModel {
    private(set) var week: Day
    private(set) var today: Day
    private(set) var meals: [Day: Meal] = [:]
    private(set) var members: [Member] = []
    var error: String?
    private(set) var undo: MoveNote?
    let api: MealsAPI
    private let todayFn: () -> Day

    init(api: MealsAPI, today: @escaping () -> Day = { Day.today() }) {
        self.api = api
        self.todayFn = today
        self.today = today()
        self.week = today().weekStart
    }

    var days: [Day] { (0..<7).map { week.plus(days: $0) } }
    var range: String { Days.weekTitle(week) }

    func load() async {
        today = todayFn()
        do {
            if members.isEmpty { members = try await api.members() }
            let list = try await api.meals(week: week.description)
            meals = Dictionary(list.compactMap { m in Day(m.date).map { ($0, m) } }, uniquingKeysWith: { a, _ in a })
            error = nil
        } catch is CancellationError {
        } catch {
            self.error = MealText.generic
        }
    }

    func step(_ n: Int) async { week = week.plus(days: 7 * n); await load() }
    func thisWeek() async { week = todayFn().weekStart; await load() }
    /** Counts live notices for the cooking view; the open recipe fetches its ticks again. */
    var cookPing = 0
    var cookChanged: String?

    func onLive(_ e: LiveEvent) async {
        if case let .cook(slug, day) = e {
            cookChanged = "\(slug)|\(day)"
            cookPing += 1
            return
        }
        if e == .connected { cookChanged = nil; cookPing += 1 }
        if e == .meals || e == .connected { await load() }
    }

    func draft(_ meal: Meal?) -> MealDraft {
        MealDraft(useText: meal != nil && meal?.recipe == nil, recipe: meal?.recipe, text: meal?.text ?? "", cookId: meal?.cookId, servings: meal?.servings ?? 4)
    }

    /** A tap on a recipe plans it right away; the recipe's own servings count unless they were set by hand. */
    func pick(_ date: Day, _ d: MealDraft, _ r: RecipeSummary, planned: Meal?, servingsTouched: Bool) async -> String? {
        var x = d
        x.useText = false
        x.recipe = RecipeRef(id: r.id, slug: r.slug, name: r.name)
        x.servings = servingsTouched || planned?.recipe?.id == r.id ? d.servings : r.servings
        return await save(date, x)
    }

    /** Error to show, or nil when saved. A recipe wins unless free text is chosen. */
    func save(_ date: Day, _ d: MealDraft) async -> String? {
        let useRecipe = !d.useText && d.recipe != nil
        let text = d.text.trimmingCharacters(in: .whitespaces)
        if !useRecipe && text.isEmpty { return MealText.invalid }
        return await run { try await api.saveMeal(date: date.description, recipe: useRecipe ? d.recipe : nil, text: useRecipe ? nil : text, cookId: d.cookId, servings: d.servings) }
    }

    func remove(_ date: Day) async -> String? { await run { try await api.deleteMeal(date: date.description) } }

    /** The meal of `from` to `to`; a meal planned there swaps places with it. The note offers to put it back. */
    @discardableResult
    func move(_ from: Day, _ to: Day) async -> String? {
        guard from != to else { return nil }
        var note: MoveNote?
        let err = await run {
            let r = try await api.moveMeal(from: from.description, to: to.description)
            let a = r.meals.first { $0.date == to.description }
            let b = r.meals.first { $0.date == from.description }
            let name = { (m: Meal) in m.recipe?.name ?? m.text ?? "" }
            if r.swapped, let a, let b { note = MoveNote(text: MealText.swapped(name(a), name(b)), from: from, to: to) }
            else { note = MoveNote(text: MealText.moved(a.map(name) ?? "", MealText.shortDay(to)), from: from, to: to) }
        }
        undo = note
        return err
    }

    /** Puts the last move back. */
    @discardableResult
    func undoMove() async -> String? {
        guard let n = undo else { return nil }
        undo = nil
        return await run { _ = try await api.moveMeal(from: n.to.description, to: n.from.description) }
    }

    func dismissUndo() { undo = nil }

    func search(_ q: String) async -> (recipes: [RecipeSummary], error: String?) {
        do { return (try await api.recipes(q.trimmingCharacters(in: .whitespaces)), nil) } catch { return ([], MealText.error(error)) }
    }

    private func run(_ block: () async throws -> Void) async -> String? {
        do {
            try await block()
            await load()
            return nil
        } catch {
            return MealText.generic
        }
    }
}

/** Ingredients for chosen days: what is needed ticked, the pantry asked about. */
@MainActor
@Observable
final class ShopModel {
    private(set) var preview: ShopPreview?
    var picked: Set<String> = []
    private(set) var error: String?
    private(set) var done: String?
    private(set) var doneListId: String?
    private(set) var busy = false
    private let api: MealsAPI

    init(api: MealsAPI) { self.api = api }

    static func key(_ prefix: String, _ l: ShopLine) -> String { "\(prefix)\(l.food)|\(l.quantity)" }

    /** The ticked lines, needed ones first; the same food in two units stays two lines. */
    var lines: [ShopLine] {
        guard let p = preview else { return [] }
        return p.special.filter { picked.contains(Self.key("s:", $0)) } + p.pantry.filter { picked.contains(Self.key("p:", $0)) }
    }

    /** The planned [dates], or one recipe from the recipe book at its servings. */
    func load(_ dates: [Day], servings: Int?, recipe: (slug: String, servings: Int)? = nil) async {
        do {
            let p: ShopPreview
            if let recipe {
                p = try await api.shopRecipe(slug: recipe.slug, servings: recipe.servings)
            } else {
                p = try await api.shopPreview(dates: dates.map(\.description), servings: servings)
            }
            preview = p
            picked = Set(p.special.map { Self.key("s:", $0) })
            error = nil
        } catch {
            self.error = MealText.error(error)
        }
    }

    func toggle(_ key: String) { if picked.contains(key) { picked.remove(key) } else { picked.insert(key) } }

    func commit() async {
        let l = lines
        if l.isEmpty { return }
        busy = true
        error = nil
        do {
            let r = try await api.shopCommit(l)
            done = MealText.done(r.added, r.listName)
            doneListId = r.listId
        } catch {
            self.error = MealText.error(error)
        }
        busy = false
    }
}

@MainActor
@Observable
final class PantryModel {
    private(set) var list: [Staple]?
    private let api: MealsAPI

    init(api: MealsAPI) { self.api = api }

    func load() async { if let l = try? await api.pantry() { list = l } }

    /** Error to show, or nil when added. */
    func add(_ name: String) async -> String? {
        let n = name.trimmingCharacters(in: .whitespaces)
        if n.isEmpty { return MealText.invalid }
        do {
            try await api.addStaple(n)
            await load()
            return nil
        } catch let e as APIError where e.code == "exists" {
            return MealText.stapleExists
        } catch {
            return MealText.generic
        }
    }

    func remove(_ s: Staple) async {
        try? await api.deleteStaple(s.id)
        await load()
    }
}

private struct CookMarkBody: Encodable { let part: String; let idx: Int; let on: Bool }

/**
 * The ticks of the cooking view, shared with everyone cooking the same recipe that day (as the web app),
 * and who has the view open right now. A tick shows at once; the server's answer keeps all in step.
 */
@Observable
final class CookModel {
    let api: MealsAPI
    let slug: String
    let day: String
    var state = CookState()
    /** The server forgets an open view after 45 seconds without word. */
    static let hereEvery: Duration = .seconds(20)

    init(api: MealsAPI, slug: String, day: String) {
        self.api = api
        self.slug = slug
        self.day = day
    }

    func by(_ part: String, _ idx: Int) -> String? { state.marks.first { $0.part == part && $0.idx == idx }?.by }

    func load() async { if let s = try? await api.cook(slug: slug, day: day) { state = s } }
    func here() async { if let s = try? await api.cookHere(slug: slug, day: day) { state = s } }
    func leave() async { try? await api.cookLeave(slug: slug, day: day) }
    func reset() async { if let s = try? await api.cookReset(slug: slug, day: day) { state = s } }

    func flip(_ part: String, _ idx: Int, me: String) async {
        let on = by(part, idx) == nil
        let before = state
        var marks = state.marks.filter { !($0.part == part && $0.idx == idx) }
        if on { marks.append(CookMark(part: part, idx: idx, by: me)) }
        state.marks = marks
        do {
            state = try await api.cookMark(slug: slug, day: day, part: part, idx: idx, on: on)
        } catch {
            state = before
        }
    }
}

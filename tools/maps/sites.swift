// Learns the layout of public web pages for src/maps/sites.json: the name of the search box, the links of the main menu, the buttons in
// the header, what a cookie question calls its "no", and how a result page is sorted. It only looks. Each page is opened once, in a web
// view that is never shown, with no cookies kept, no sound, no sign-in, no clicks; one page per site at a time, a pause between them. A page that asks whether
// a person is there is left alone.
//   swiftc -O -o sites tools/maps/sites.swift && ./sites jobs.json out.jsonl [views]
// jobs.json: [{"host", "url", "search"?}]. out.jsonl grows a line per site, so a stopped run goes on where it was.
import AppKit
import WebKit

struct Job: Decodable { let host: String; let url: String; let search: String? }

let LOOK = #"""
(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 4 && r.height > 4 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.05; };
  const clean = (t) => (t || '').replace(/\s+/g, ' ').trim();
  const name = (e) => { const by = e.getAttribute('aria-labelledby'); const l = by && clean(by.split(/\s+/).map((i) => document.getElementById(i)?.innerText || '').join(' '));
    return clean(e.getAttribute('aria-label')) || l || clean(e.labels?.[0]?.innerText) || clean(e.innerText) || clean(e.getAttribute('placeholder')) || clean(e.getAttribute('title')) || clean(e.querySelector?.('img[alt]')?.alt); };
  const ok = (t) => t && t.length <= 30 && t.split(' ').length <= 5 && !/[@{}<>]|\d{3,}/.test(t);
  const base = (h) => h.replace(/^www\./, '').split('.').slice(-2).join('.');
  const text = document.body ? document.body.innerText.slice(0, 1500) : '';
  if (/verify (?:you are|that you're) (?:a )?human|are you a robot|unusual traffic|press (?:&|and) hold|checking your browser|just a moment|access (?:is |to this page has been )?denied/i.test(text + document.title)) return JSON.stringify({ blocked: true });
  const boxes = [...document.querySelectorAll('input,textarea,[role=searchbox],[role=combobox]')].filter((e) => {
    const t = (e.getAttribute('type') || 'text').toLowerCase(); if (!/^(text|search|)$/.test(t)) return false;
    const s = [e.type, e.name, e.id, e.className, e.placeholder, e.getAttribute('aria-label'), e.getAttribute('role'), e.form?.action, e.form?.getAttribute('role')].join(' ');
    return /search|recherch|such|busca|cerca|query|\bq\b|\bkeyword|find/i.test(s); });
  const box = boxes.find(vis) || boxes[0];
  const opener = [...document.querySelectorAll('button,a,[role=button]')].find((e) => vis(e) && /^(?:open |show |ouvrir la )?(?:search|rechercher?|recherche)\b/i.test(name(e)));
  const scope = [...document.querySelectorAll('header,nav,[role=navigation],[role=banner],#header,#nav,.header,.navbar')];
  const seen = new Set(), links = [], buttons = [];
  for (const s of scope) for (const a of s.querySelectorAll('a[href]')) {
    const t = name(a); let u; try { u = new URL(a.href); } catch { continue; }
    if (!ok(t) || !/^https?:$/.test(u.protocol) || base(u.hostname) !== base(location.hostname) || seen.has(t.toLowerCase())) continue;
    const p = u.pathname; if (p.length > 70 || (p === '/' && u.hostname === location.hostname)) continue;
    seen.add(t.toLowerCase()); links.push([t, (u.hostname === location.hostname ? '' : u.origin) + p, vis(a) ? 1 : 0]);
  }
  for (const s of scope) for (const b of s.querySelectorAll('button,[role=button]')) { const t = name(b); if (vis(b) && ok(t) && !seen.has(t.toLowerCase())) { seen.add(t.toLowerCase()); buttons.push(t); } }
  links.sort((a, b) => b[2] - a[2]);
  const no = [...document.querySelectorAll('button,a,[role=button]')].filter(vis).map(name).find((t) => /^(?:reject|refuse|decline|deny|only necessary|necessary only|essential only|continue without|tout refuser|refuser|continuer sans|rechazar|alle ablehnen|ablehnen)/i.test(t) && t.length < 45);
  const sorts = [...document.querySelectorAll('select')].filter((s) => s.options.length > 1 && s.options.length < 16 && /sort|order|tri|orden/i.test([s.name, s.id, name(s), s.className].join(' ')))
    .slice(0, 1).map((s) => ({ name: name(s).slice(0, 30), param: s.name, options: [...s.options].slice(0, 9).map((o) => [clean(o.text).slice(0, 40), o.value.slice(0, 60)]) }))[0];
  const filters = [...document.querySelectorAll('button,[role=button],[role=tab],[role=chip]')].filter(vis).map(name).filter((t) => ok(t) && /filter|sort|filtre|trier/i.test(t)).slice(0, 4);
  return JSON.stringify({ title: clean(document.title).slice(0, 60), lang: document.documentElement.lang || '', at: location.origin + location.pathname,
    box: box ? { name: name(box).slice(0, 60), role: box.getAttribute('role') || box.type, shown: vis(box) } : null, opener: opener ? name(opener) : null,
    links: links.slice(0, 16).map((l) => l.slice(0, 2)), buttons: buttons.slice(0, 8), no: no || null, sort: sorts || null, filters });
})()
"""#

@MainActor final class Reader: NSObject, WKNavigationDelegate {
    let view: WKWebView, window: NSWindow
    private var done: ((Bool) -> Void)?

    override init() {
        let c = WKWebViewConfiguration()
        c.websiteDataStore = .nonPersistent()
        c.mediaTypesRequiringUserActionForPlayback = .all
        c.preferences.javaScriptCanOpenWindowsAutomatically = false
        c.applicationNameForUserAgent = "Version/26.0 Safari/605.1.15"
        view = WKWebView(frame: NSRect(x: 0, y: 0, width: 1280, height: 900), configuration: c)
        window = NSWindow(contentRect: view.frame, styleMask: .borderless, backing: .buffered, defer: true) // never ordered in
        super.init()
        window.contentView = view
        view.navigationDelegate = self
    }

    func open(_ url: URL) async -> Bool {
        await withCheckedContinuation { k in
            var open = true
            let end: (Bool) -> Void = { ok in if open { open = false; k.resume(returning: ok) } }
            done = end
            view.load(URLRequest(url: url, timeoutInterval: 14))
            DispatchQueue.main.asyncAfter(deadline: .now() + 9) { end(true) } // slow pages are read as far as they are
        }
    }

    func webView(_ w: WKWebView, didFinish n: WKNavigation!) { done?(true) }
    func webView(_ w: WKWebView, didFail n: WKNavigation!, withError e: Error) { done?(false) }
    func webView(_ w: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) { done?(false) }
    func webView(_ w: WKWebView, decidePolicyFor r: WKNavigationResponse) async -> WKNavigationResponsePolicy { r.canShowMIMEType ? .allow : .cancel }

    func look() async -> Any? {
        try? await Task.sleep(for: .seconds(1.6)) // menus and cookie questions come after the page
        guard let s = try? await view.evaluateJavaScript(LOOK) as? String, let d = s.data(using: .utf8) else { return nil }
        return try? JSONSerialization.jsonObject(with: d)
    }

    func blank() { view.stopLoading(); view.loadHTMLString("", baseURL: nil) }
}

@MainActor func run() async {
    let a = CommandLine.arguments, out = URL(fileURLWithPath: a[2]), views = a.count > 3 ? Int(a[3])! : 3
    let jobs = try! JSONDecoder().decode([Job].self, from: Data(contentsOf: URL(fileURLWithPath: a[1])))
    if !FileManager.default.fileExists(atPath: out.path) { FileManager.default.createFile(atPath: out.path, contents: nil) }
    let had = Set((try! String(contentsOf: out, encoding: .utf8)).split(separator: "\n").compactMap { l in ((try? JSONSerialization.jsonObject(with: Data(l.utf8))) as? [String: Any])?["host"] as? String })
    let file = try! FileHandle(forWritingTo: out)
    file.seekToEndOfFile()
    var left = jobs.filter { !had.contains($0.host) }
    await withTaskGroup(of: Void.self) { g in
        for _ in 0..<views { g.addTask { @MainActor in
            var reader = Reader(), n = 0
            while !left.isEmpty {
                let j = left.removeFirst()
                n += 1
                if n % 40 == 0 { reader = Reader() } // a fresh view now and then keeps the memory small
                var row: [String: Any] = ["host": j.host]
                if let u = URL(string: j.url), await reader.open(u), let l = await reader.look() { row["home"] = l }
                if let s = j.search, let u = URL(string: s), (row["home"] as? [String: Any])?["blocked"] == nil {
                    try? await Task.sleep(for: .seconds(0.7))
                    if await reader.open(u), let l = await reader.look() { row["results"] = l }
                }
                reader.blank()
                if let d = try? JSONSerialization.data(withJSONObject: row, options: [.withoutEscapingSlashes, .sortedKeys]) { file.write(d + Data("\n".utf8)) }
            }
        } }
    }
    exit(0)
}

NSApplication.shared.setActivationPolicy(.prohibited)
Task { await run() }
NSApplication.shared.run()

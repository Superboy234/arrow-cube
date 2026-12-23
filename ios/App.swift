// iOS 外殼：全螢幕的 WKWebView，載入包在 App 裡的離線版 HTML。
import AVFoundation
import UIKit
import WebKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
  func application(_ app: UIApplication, didFinishLaunchingWithOptions o: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
    // 跟著靜音鍵，也不打斷玩家自己在聽的音樂
    try? AVAudioSession.sharedInstance().setCategory(.ambient)
    return true
  }
  func application(_ app: UIApplication, configurationForConnecting s: UISceneSession, options: UIScene.ConnectionOptions) -> UISceneConfiguration {
    let c = UISceneConfiguration(name: nil, sessionRole: s.role); c.delegateClass = SceneDelegate.self; return c
  }
}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?
  func scene(_ scene: UIScene, willConnectTo s: UISceneSession, options: UIScene.ConnectionOptions) {
    guard let ws = scene as? UIWindowScene else { return }
    let w = UIWindow(windowScene: ws); w.rootViewController = GameController(); w.makeKeyAndVisible(); window = w
  }
}

final class GameController: UIViewController, WKNavigationDelegate, WKScriptMessageHandler {
  private var web: WKWebView!
  private let page = Bundle.main.url(forResource: "index", withExtension: "html")!
  private let testing = ProcessInfo.processInfo.environment["ARROW_TEST"] != nil

  override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }
  override var prefersHomeIndicatorAutoHidden: Bool { true }

  override func viewDidLoad() {
    super.viewDidLoad()
    let c = WKWebViewConfiguration()
    c.allowsInlineMediaPlayback = true
    c.mediaTypesRequiringUserActionForPlayback = []
    c.userContentController.add(self, name: "haptic")
    c.userContentController.add(self, name: "share")
    let bg = UIColor(red: 0.09, green: 0.255, blue: 0.302, alpha: 1)
    web = WKWebView(frame: view.bounds, configuration: c)
    web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    web.scrollView.contentInsetAdjustmentBehavior = .never
    web.scrollView.isScrollEnabled = false
    web.isOpaque = false; web.backgroundColor = bg; view.backgroundColor = bg
    web.navigationDelegate = self
    view.addSubview(web)
    load()
  }

  private func load() {
    var u = URLComponents(url: page, resolvingAgainstBaseURL: false)!
    if testing { u.query = "debug" }
    web.loadFileURL(u.url!, allowingReadAccessTo: page.deletingLastPathComponent())
  }

  // 在背景放太久，系統會收掉網頁行程；回來時重新載入，進度存在本機
  func webViewWebContentProcessDidTerminate(_ w: WKWebView) { load() }

  // 頁面裡沒有外部連結，其他網址一律不開
  func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler done: @escaping (WKNavigationActionPolicy) -> Void) {
    done(a.request.url?.isFileURL == true ? .allow : .cancel)
  }

  func userContentController(_ u: WKUserContentController, didReceive m: WKScriptMessage) {
    if m.name == "haptic", let p = m.body as? [Double] { buzz(p) }
    if m.name == "share", let s = m.body as? String {
      let v = UIActivityViewController(activityItems: [s], applicationActivities: nil)
      v.popoverPresentationController?.sourceView = view
      v.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.maxY - 40, width: 1, height: 1)
      present(v, animated: true)
    }
  }

  /// 網頁送來「震、停、震…」的毫秒數；越長的一下用越重的觸感
  private func buzz(_ p: [Double]) {
    var at = 0.0
    for (i, ms) in p.enumerated() {
      if i % 2 == 0 {
        let style: UIImpactFeedbackGenerator.FeedbackStyle = ms < 12 ? .light : ms < 30 ? .medium : .heavy
        DispatchQueue.main.asyncAfter(deadline: .now() + at / 1000) { UIImpactFeedbackGenerator(style: style).impactOccurred() }
      }
      at += ms
    }
  }

  // 自動測試：模擬器裡開一局、放幾支箭，把結果寫進檔案
  func webView(_ w: WKWebView, didFinish n: WKNavigation!) {
    guard testing else { return }
    let js = """
      const wait = ms => new Promise(r => setTimeout(r, ms)); await wait(2500);
      const before = localStorage.getItem('arrow-cube') !== null, home = !!document.querySelector('.home');
      game.data.seen.mboss = 1; game.start(game.freeRef('cube', 1, 0, 77), true); await wait(2500);
      const total = game.data.total; for (let k = 0; k < 5; k++) game.tap(game.bestFree()); await wait(1500);
      return JSON.stringify({ before, home, sent: game.data.total - total, total: game.data.total, native: !!window.webkit?.messageHandlers?.haptic, saved: localStorage.getItem('arrow-cube') !== null, gl: !!document.querySelector('#c').getContext('webgl2'), font: document.fonts.size, ua: navigator.userAgent });
      """
    w.callAsyncJavaScript(js, arguments: [:], in: nil, in: .page) { r in
      let s: String
      switch r { case .success(let v): s = "\(v)"; case .failure(let e): s = "ERROR \(e)" }
      try? s.write(to: FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("test.json"), atomically: true, encoding: .utf8)
    }
  }
}

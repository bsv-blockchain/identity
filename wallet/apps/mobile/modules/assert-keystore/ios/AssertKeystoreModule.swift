import ExpoModulesCore
import LocalAuthentication
import Security
import UIKit
import UniformTypeIdentifiers

private let service = "assert-keystore"

final class KeystoreCancelled: Exception {
  override var code: String { "cancelled" }
  override var reason: String { "The user check was cancelled" }
}

final class KeystoreUnavailable: Exception {
  let status: OSStatus
  init(_ status: OSStatus) {
    self.status = status
    super.init()
  }
  override var code: String { "unavailable" }
  override var reason: String { "Keychain error \(status)" }
}

// Retain the original security-scoped URL until the bookmark is created.
// Passing a stringified path back from JavaScript loses the picker grant.
private final class BackupFolderPicker: NSObject, UIDocumentPickerDelegate, UIAdaptivePresentationControllerDelegate {
  private var result: Promise?

  func present(from controller: UIViewController, promise: Promise) {
    guard result == nil else { promise.reject(KeystoreUnavailable(errSecNotAvailable)); return }
    result = promise
    let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.folder], asCopy: false)
    picker.delegate = self
    picker.presentationController?.delegate = self
    controller.present(picker, animated: true)
  }

  func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
    defer { result = nil }
    guard let url = urls.first, url.startAccessingSecurityScopedResource() else {
      result?.reject(KeystoreUnavailable(errSecAuthFailed))
      return
    }
    defer { url.stopAccessingSecurityScopedResource() }
    do {
      let bookmark = try url.bookmarkData(options: .minimalBookmark, includingResourceValuesForKeys: nil, relativeTo: nil)
      result?.resolve(bookmark.base64EncodedString())
    } catch { result?.reject(KeystoreUnavailable(errSecIO)) }
  }

  func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { cancel() }
  func presentationControllerDidDismiss(_ presentationController: UIPresentationController) { cancel() }
  private func cancel() {
    result?.reject(KeystoreCancelled())
    result = nil
  }
}

public class AssertKeystoreModule: Module {
  private let backupPicker = BackupFolderPicker()
  public func definition() -> ModuleDefinition {
    Name("AssertKeystore")

    // A folder selected in Files is security scoped. A URL string alone
    // cannot grant access after relaunch. Only encrypted exports enter here.
    AsyncFunction("bookmarkFolder") { (promise: Promise) in
      guard let controller = self.appContext?.utilities?.currentViewController() else {
        promise.reject(KeystoreUnavailable(errSecNotAvailable))
        return
      }
      self.backupPicker.present(from: controller, promise: promise)
    }.runOnQueue(.main)

    AsyncFunction("saveBackup") { (bookmark: String, name: String, raw: String) in
      guard let data = Data(base64Encoded: bookmark), raw.hasPrefix("ASSERT-IDENTITY-"),
            name.range(of: #"^Assert-[0-9-]+-[a-f0-9]+[.]assert$"#, options: .regularExpression) != nil
        else { throw KeystoreUnavailable(errSecParam) }
      var stale = false
      let folder = try URL(resolvingBookmarkData: data, options: [.withoutUI],
                           relativeTo: nil, bookmarkDataIsStale: &stale)
      guard !stale, folder.startAccessingSecurityScopedResource() else { throw KeystoreUnavailable(errSecAuthFailed) }
      defer { folder.stopAccessingSecurityScopedResource() }
      let file = folder.appendingPathComponent(name)
      let bytes = Data(raw.utf8)
      var error: NSError?
      var verified = false
      NSFileCoordinator().coordinate(writingItemAt: file, options: [], error: &error) { url in
        do {
          try bytes.write(to: url, options: .withoutOverwriting)
          verified = try Data(contentsOf: url) == bytes
        } catch { verified = false }
      }
      guard error == nil, verified else { throw KeystoreUnavailable(errSecIO) }
    }

    AsyncFunction("recoveryDirectory") { () -> String in
      let files = FileManager.default
      let base = try files.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
      var directory = base.appendingPathComponent("AssertRecovery", isDirectory: true)
      try files.createDirectory(at: directory, withIntermediateDirectories: true)
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      try directory.setResourceValues(values)
      return directory.absoluteString
    }

    // iOS can always gate a keychain item on biometrics-or-passcode once a passcode is set.
    AsyncFunction("capability") { () -> String in
      var error: NSError?
      return LAContext().canEvaluatePolicy(.deviceOwnerAuthentication, error: &error) ? "protected" : "none"
    }

    AsyncFunction("putSecret") { (alias: String, hex: String, level: String, _: String) in
      SecItemDelete(baseQuery(alias) as CFDictionary)
      var query = baseQuery(alias)
      query[kSecValueData as String] = Data(hex.utf8)
      if level == "protected" {
        var error: Unmanaged<CFError>?
        // .userPresence: Face ID / Touch ID or the device passcode; survives re-enrolment.
        guard let access = SecAccessControlCreateWithFlags(nil, kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly, .userPresence, &error) else {
          throw KeystoreUnavailable(errSecParam)
        }
        query[kSecAttrAccessControl as String] = access
      } else {
        query[kSecAttrAccessible as String] = kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly
      }
      let status = SecItemAdd(query as CFDictionary, nil)
      guard status == errSecSuccess else { throw KeystoreUnavailable(status) }
    }

    AsyncFunction("getSecret") { (alias: String, prompt: String) -> String? in
      // A fresh context each read, with no reuse window: every read is its own user check.
      let context = LAContext()
      context.localizedReason = prompt
      context.touchIDAuthenticationAllowableReuseDuration = 0
      var query = baseQuery(alias)
      query[kSecReturnData as String] = true
      query[kSecMatchLimit as String] = kSecMatchLimitOne
      query[kSecUseAuthenticationContext as String] = context
      var out: AnyObject?
      let status = SecItemCopyMatching(query as CFDictionary, &out)
      switch status {
      case errSecSuccess:
        guard let data = out as? Data, let hex = String(data: data, encoding: .utf8) else { throw KeystoreUnavailable(status) }
        return hex
      case errSecItemNotFound:
        return nil
      case errSecUserCanceled:
        throw KeystoreCancelled()
      default:
        throw KeystoreUnavailable(status)
      }
    }

    AsyncFunction("deleteSecret") { (alias: String) in
      let status = SecItemDelete(baseQuery(alias) as CFDictionary)
      guard status == errSecSuccess || status == errSecItemNotFound else { throw KeystoreUnavailable(status) }
    }
  }
}

private func baseQuery(_ alias: String) -> [String: Any] {
  [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: alias]
}

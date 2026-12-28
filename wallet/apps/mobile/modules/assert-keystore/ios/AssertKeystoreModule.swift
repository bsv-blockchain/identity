import ExpoModulesCore
import LocalAuthentication
import Security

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

public class AssertKeystoreModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AssertKeystore")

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
